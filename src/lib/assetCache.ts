import { sysLogger } from './logger';

export const VISUAL_CACHE_NAME = 'crater-visual-assets-v1';
const IDB_NAME = 'CraterPhoneVisualCacheDB';
const IDB_STORE = 'visual_binaries';
const IDB_VERSION = 1;

export interface PhoneVisualCacheStatus {
  supported: boolean;
  persisted: boolean;
  cachedCount: number;
  totalAssets: number;
  cachedBytes: number;
  isCaching: boolean;
  lastUpdated: number;
}

const DINO_MODEL_URLS = [
  '/models/Trex.glb',
  '/models/Triceratops.glb',
  '/models/Stegosaurus.glb',
  '/models/Carnotaurus.glb',
  '/models/Spinosaurus.glb',
  '/models/Ankylosaurus.glb',
  '/models/Oviraptor.glb',
  '/models/Pachycephalosaurus.glb',
  '/models/Plesiosaurus.glb',
  '/models/Pterodactylus.glb',
  '/models/Texture001.png',
];

export function getAllVisualAssetUrls(): string[] {
  const urls: string[] = [...DINO_MODEL_URLS, '/assets/images/nest_graphic.png'];

  // All 115 isometric terrain tiles
  for (let i = 0; i <= 114; i++) {
    const pad = String(i).padStart(3, '0');
    urls.push(`/assets/images/tile_${pad}.png`);
  }

  // All directional critter sprites
  const dirs = ['NE', 'NW', 'SE', 'SW'] as const;
  for (const d of dirs) {
    urls.push(
      `/assets/images/critter_stag_${d}_idle.png`,
      `/assets/images/critter_stag_${d}_run.png`,
      `/assets/images/critter_stag_${d}_walk.png`,
      `/assets/images/critter_badger_${d}_idle.png`,
      `/assets/images/critter_badger_${d}_walk.png`,
      `/assets/images/critter_badger_${d}_burrow.png`,
      `/assets/images/critter_badger_${d}_unburrow.png`,
      `/assets/images/critter_badger_${d}_tunnel.png`
    );
    for (let f = 0; f <= 6; f++) {
      urls.push(`/assets/images/boar_${d}_idle_${f}.png`);
    }
    for (let f = 0; f <= 3; f++) {
      urls.push(`/assets/images/boar_${d}_run_${f}.png`);
    }
    urls.push(
      `/assets/images/boar_${d}_idle_strip.png`,
      `/assets/images/boar_${d}_run_strip.png`,
      `/assets/images/boar_${d}_idle_sheet.png`,
      `/assets/images/boar_${d}_run_sheet.png`
    );
  }

  urls.push(
    '/assets/images/wolf-idle.png',
    '/assets/images/wolf-run.png',
    '/assets/images/wolf-bite.png',
    '/assets/images/wolf-howl.png',
    '/assets/images/wolf-death.png',
    '/assets/images/wolf-all.png'
  );

  return urls;
}

const ALL_VISUAL_URLS = getAllVisualAssetUrls();

/**
 * Production Singleton AssetManager
 * - Deduplicates all concurrent in-flight downloads via shared Promise maps
 * - Persists all binary assets (.glb, .png, .zip, audio, JSON) in IndexedDB (primary) + CacheStorage (secondary)
 * - Caches decoded ArrayBuffers & ObjectURLs in RAM so repeated requests resolve in 0ms with zero network I/O
 * - Enforces a bounded concurrency queue (max 4 simultaneous network fetches) to prevent mobile radio saturation
 */
export class AssetManager {
  private static _instance: AssetManager | null = null;

  public static get instance(): AssetManager {
    if (!AssetManager._instance) {
      AssetManager._instance = new AssetManager();
    }
    return AssetManager._instance;
  }

  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private memoryBufferCache = new Map<string, ArrayBuffer>();
  private objectUrlCache = new Map<string, string>();
  private decodedImageCache = new Map<string, HTMLImageElement>();

  // Shared in-flight Promise maps prevent duplicate concurrent network/IDB loads
  private inFlightBinary = new Map<string, Promise<ArrayBuffer>>();
  private inFlightObjectUrl = new Map<string, Promise<string>>();
  private inFlightImage = new Map<string, Promise<HTMLImageElement>>();

  // Bounded concurrency queue for network fetches
  private readonly maxConcurrentNetworkFetches = 4;
  private activeNetworkFetches = 0;
  private fetchQueue: Array<() => void> = [];

  private constructor() {}

  public normalizeKey(url: string): string {
    if (!url) return '';
    try {
      if (url.startsWith('http://') || url.startsWith('https://')) {
        const parsed = new URL(url);
        return parsed.pathname;
      }
      // Strip any accidental dynamic query string (?t=...) for deterministic storage keys
      const qIdx = url.indexOf('?');
      return qIdx >= 0 ? url.slice(0, qIdx) : url;
    } catch {
      return url;
    }
  }

  private inferMimeType(key: string): string {
    const lower = key.toLowerCase();
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.svg')) return 'image/svg+xml';
    if (lower.endsWith('.glb')) return 'model/gltf-binary';
    if (lower.endsWith('.json')) return 'application/json';
    return 'application/octet-stream';
  }

  private validateBinarySignature(
    buffer: ArrayBuffer,
    key: string,
    requireGlbMagic = false
  ): boolean {
    if (!buffer || buffer.byteLength < 8) return false;
    const view = new DataView(buffer);
    if (requireGlbMagic || key.toLowerCase().endsWith('.glb')) {
      if (buffer.byteLength < 12) return false;
      // glTF binary magic header: 0x46546C67 ("glTF")
      return view.getUint32(0, true) === 0x46546c67;
    }
    if (key.toLowerCase().endsWith('.png')) {
      // PNG magic header: 0x89504E47
      return view.getUint32(0, false) === 0x89504e47;
    }
    return buffer.byteLength > 0;
  }

  /**
   * Opens and reuses a single persistent IndexedDB connection across the entire session.
   */
  public getDatabase(): Promise<IDBDatabase | null> {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      return Promise.resolve(null);
    }
    if (this.dbPromise) {
      return this.dbPromise;
    }
    this.dbPromise = new Promise((resolve) => {
      try {
        const req = window.indexedDB.open(IDB_NAME, IDB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onclose = () => {
            this.dbPromise = null;
          };
          db.onversionchange = () => {
            db.close();
            this.dbPromise = null;
          };
          resolve(db);
        };
        req.onerror = () => {
          this.dbPromise = null;
          resolve(null);
        };
      } catch {
        this.dbPromise = null;
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  public async getFromIndexedDB(rawKey: string): Promise<ArrayBuffer | null> {
    const key = this.normalizeKey(rawKey);
    const mem = this.memoryBufferCache.get(key);
    if (mem && mem.byteLength > 0) return mem;

    const db = await this.getDatabase();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.get(key);
        req.onsuccess = () => {
          const res = req.result;
          if (res instanceof ArrayBuffer && res.byteLength > 0) {
            resolve(res);
          } else if (res && res.buffer instanceof ArrayBuffer && res.buffer.byteLength > 0) {
            resolve(res.buffer);
          } else if (res instanceof Blob && res.size > 0) {
            res
              .arrayBuffer()
              .then((buf) => resolve(buf))
              .catch(() => resolve(null));
          } else {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  public async setInIndexedDB(rawKey: string, buffer: ArrayBuffer): Promise<void> {
    if (!buffer || buffer.byteLength === 0) return;
    const key = this.normalizeKey(rawKey);
    this.memoryBufferCache.set(key, buffer);

    const db = await this.getDatabase();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        const store = tx.objectStore(IDB_STORE);
        store.put(buffer, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }

  public async countIndexedDBKeys(): Promise<{ count: number; bytes: number }> {
    const db = await this.getDatabase();
    if (!db) return { count: 0, bytes: 0 };
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const store = tx.objectStore(IDB_STORE);
        const req = store.getAllKeys();
        req.onsuccess = () => {
          const keys = req.result || [];
          let estBytes = 0;
          for (const k of keys) {
            const keyStr = String(k);
            if (keyStr.endsWith('.glb')) estBytes += 1450000;
            else if (keyStr.includes('zip')) estBytes += 2500000;
            else estBytes += 28000;
          }
          resolve({ count: keys.length, bytes: estBytes });
        };
        req.onerror = () => resolve({ count: 0, bytes: 0 });
      } catch {
        resolve({ count: 0, bytes: 0 });
      }
    });
  }

  private async runWithNetworkConcurrency<T>(task: () => Promise<T>): Promise<T> {
    if (this.activeNetworkFetches >= this.maxConcurrentNetworkFetches) {
      await new Promise<void>((resolve) => this.fetchQueue.push(resolve));
    }
    this.activeNetworkFetches++;
    try {
      return await task();
    } finally {
      this.activeNetworkFetches--;
      const next = this.fetchQueue.shift();
      if (next) next();
    }
  }

  /**
   * Deduplicated binary asset resolver (.glb, .png, .json, etc.):
   * 1. Checks in-memory ArrayBuffer cache
   * 2. Coalesces concurrent requests via inFlightBinary Promise map
   * 3. Checks IndexedDB persistent binary store
   * 4. Checks CacheStorage API fallback
   * 5. Fetches from network (using 'force-cache') at most once and writes to IndexedDB + CacheStorage + RAM
   */
  public async getBinary(url: string, validateGlbHeader = false): Promise<ArrayBuffer> {
    const key = this.normalizeKey(url);

    // 1. Synchronous RAM hit
    const memHit = this.memoryBufferCache.get(key);
    if (memHit && this.validateBinarySignature(memHit, key, validateGlbHeader)) {
      return memHit;
    }

    // 2. In-flight Promise deduplication
    const existingPromise = this.inFlightBinary.get(key);
    if (existingPromise) {
      return existingPromise;
    }

    const promise = (async (): Promise<ArrayBuffer> => {
      try {
        // 3. Check IndexedDB persistent binary store first (works even in sandboxed mobile webviews)
        const idbBuf = await this.getFromIndexedDB(key);
        if (idbBuf && this.validateBinarySignature(idbBuf, key, validateGlbHeader)) {
          this.memoryBufferCache.set(key, idbBuf);
          return idbBuf;
        }

        // 4. Check browser CacheStorage second
        if (typeof window !== 'undefined' && 'caches' in window) {
          try {
            const cache = await caches.open(VISUAL_CACHE_NAME);
            const cachedResp = await cache.match(key, { ignoreSearch: true, ignoreVary: true });
            if (cachedResp && cachedResp.ok) {
              const buf = await cachedResp.arrayBuffer();
              if (this.validateBinarySignature(buf, key, validateGlbHeader)) {
                this.memoryBufferCache.set(key, buf);
                // Backfill IndexedDB so future loads work even if CacheStorage is evicted
                this.setInIndexedDB(key, buf).catch(() => {});
                return buf;
              }
            }
          } catch {
            // Fall through to network
          }
        }

        // 5. Network download (concurrency-limited & browser cache allowed)
        const buffer = await this.runWithNetworkConcurrency(async () => {
          const resp = await fetch(key, { cache: 'force-cache' });
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status}: ${resp.statusText}`);
          }
          const contentType = (resp.headers.get('content-type') || '').toLowerCase();
          if (contentType.includes('text/html')) {
            throw new Error(`Server returned HTML fallback for ${key}`);
          }
          const cloneForCache = resp.clone();
          const netBuf = await resp.arrayBuffer();

          if (!this.validateBinarySignature(netBuf, key, validateGlbHeader)) {
            throw new Error(`Invalid binary header or truncated file for ${key} (${netBuf.byteLength} bytes)`);
          }

          // Persist to both IndexedDB and CacheStorage
          this.memoryBufferCache.set(key, netBuf);
          await this.setInIndexedDB(key, netBuf);

          if (typeof window !== 'undefined' && 'caches' in window) {
            caches
              .open(VISUAL_CACHE_NAME)
              .then((cache) => cache.put(key, cloneForCache))
              .catch(() => {});
          }
          return netBuf;
        });

        return buffer;
      } finally {
        this.inFlightBinary.delete(key);
      }
    })();

    this.inFlightBinary.set(key, promise);
    return promise;
  }

  /**
   * Deduplicated ObjectURL resolver for sprites, textures, and 2D tiles.
   * Ensures every image binary is stored in IndexedDB and converted to at most ONE ObjectURL per session.
   */
  public async getObjectUrl(url: string): Promise<string> {
    const key = this.normalizeKey(url);

    const existingUrl = this.objectUrlCache.get(key);
    if (existingUrl) {
      return existingUrl;
    }

    const inFlight = this.inFlightObjectUrl.get(key);
    if (inFlight) {
      return inFlight;
    }

    const promise = (async (): Promise<string> => {
      try {
        const buffer = await this.getBinary(key, false);
        // Re-check in case another path populated objectUrlCache
        const racedUrl = this.objectUrlCache.get(key);
        if (racedUrl) return racedUrl;

        const mime = this.inferMimeType(key);
        const blob = new Blob([buffer], { type: mime });
        const objUrl = URL.createObjectURL(blob);
        this.objectUrlCache.set(key, objUrl);
        return objUrl;
      } catch {
        // Fallback to normalized URL if offline/missing
        return key;
      } finally {
        this.inFlightObjectUrl.delete(key);
      }
    })();

    this.inFlightObjectUrl.set(key, promise);
    return promise;
  }

  /**
   * Deduplicated HTMLImageElement loader & decoder.
   */
  public async getDecodedImage(url: string): Promise<HTMLImageElement> {
    const key = this.normalizeKey(url);
    const cachedImg = this.decodedImageCache.get(key);
    if (cachedImg && cachedImg.complete && cachedImg.naturalWidth > 0) {
      return cachedImg;
    }

    const inFlight = this.inFlightImage.get(key);
    if (inFlight) return inFlight;

    const promise = (async (): Promise<HTMLImageElement> => {
      try {
        const objUrl = await this.getObjectUrl(key);
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = (err) => reject(err);
          el.src = objUrl;
        });
        this.decodedImageCache.set(key, img);
        return img;
      } finally {
        this.inFlightImage.delete(key);
      }
    })();

    this.inFlightImage.set(key, promise);
    return promise;
  }

  /**
   * Revokes all generated Blob ObjectURLs to free browser memory on teardown/reset.
   */
  public revokeAllObjectUrls(): void {
    for (const objUrl of this.objectUrlCache.values()) {
      try {
        URL.revokeObjectURL(objUrl);
      } catch {
        // ignore
      }
    }
    this.objectUrlCache.clear();
    this.decodedImageCache.clear();
  }

  public clearMemoryCaches(): void {
    this.revokeAllObjectUrls();
    this.memoryBufferCache.clear();
  }
}

export const assetManager = AssetManager.instance;

let currentStatus: PhoneVisualCacheStatus = {
  supported: typeof window !== 'undefined' && ('caches' in window || 'indexedDB' in window),
  persisted: false,
  cachedCount: 0,
  totalAssets: ALL_VISUAL_URLS.length,
  cachedBytes: 0,
  isCaching: false,
  lastUpdated: Date.now(),
};

const listeners = new Set<(status: PhoneVisualCacheStatus) => void>();

function notifyListeners() {
  currentStatus = { ...currentStatus, lastUpdated: Date.now() };
  for (const listener of listeners) {
    try {
      listener(currentStatus);
    } catch {
      // ignore listener errors
    }
  }
}

export function subscribePhoneVisualCache(
  listener: (status: PhoneVisualCacheStatus) => void
): () => void {
  listeners.add(listener);
  listener(currentStatus);
  return () => {
    listeners.delete(listener);
  };
}

export function getPhoneVisualCacheStatus(): PhoneVisualCacheStatus {
  return currentStatus;
}

export async function idbGetBinary(key: string): Promise<ArrayBuffer | null> {
  return assetManager.getFromIndexedDB(key);
}

export async function idbSetBinary(key: string, buffer: ArrayBuffer): Promise<void> {
  return assetManager.setInIndexedDB(key, buffer);
}

export async function getCachedOrFetchBinary(
  url: string,
  validateGlbHeader = false
): Promise<ArrayBuffer> {
  return assetManager.getBinary(url, validateGlbHeader);
}

export async function getCachedImageSrc(url: string): Promise<string> {
  return assetManager.getObjectUrl(url);
}

/**
 * Audits how many visual files are currently stored in the phone's persistent cache
 * (checking both IndexedDB and CacheStorage) without reading all binary bodies into memory.
 */
export async function refreshPhoneCacheMetrics(): Promise<PhoneVisualCacheStatus> {
  if (typeof window === 'undefined') {
    return currentStatus;
  }
  try {
    let cachedCount = 0;
    let totalBytes = 0;

    // 1. Check IndexedDB count first (authoritative cross-platform store)
    const idbMetrics = await assetManager.countIndexedDBKeys();
    cachedCount = idbMetrics.count;
    totalBytes = idbMetrics.bytes;

    // 2. Also check CacheStorage if it has more entries
    if ('caches' in window) {
      try {
        const cache = await caches.open(VISUAL_CACHE_NAME);
        const keys = await cache.keys();
        if (keys.length > cachedCount) {
          let csBytes = 0;
          for (const req of keys) {
            const urlPath = req.url || '';
            if (urlPath.endsWith('.glb')) {
              csBytes += 1450000;
            } else {
              csBytes += 28000;
            }
          }
          cachedCount = keys.length;
          totalBytes = Math.max(totalBytes, csBytes);
        }
      } catch {
        // ignore CacheStorage errors in restricted webviews
      }
    }

    currentStatus.cachedCount = cachedCount;
    currentStatus.totalAssets = Math.max(ALL_VISUAL_URLS.length, cachedCount);
    currentStatus.cachedBytes = totalBytes;
    notifyListeners();
  } catch {
    // ignore
  }
  return currentStatus;
}

/**
 * Downloads and stores all 3D models (.glb), textures, terrain tiles, and critter sprites
 * into the phone's persistent IndexedDB + CacheStorage via the deduplicated AssetManager.
 */
export async function cacheAllVisualAssetsToPhone(forceRefresh = false): Promise<PhoneVisualCacheStatus> {
  if (typeof window === 'undefined') {
    return currentStatus;
  }
  if (currentStatus.isCaching) return currentStatus;

  currentStatus.isCaching = true;
  notifyListeners();

  try {
    if (navigator.storage && typeof navigator.storage.persist === 'function') {
      try {
        const granted = await navigator.storage.persist();
        currentStatus.persisted = granted;
      } catch {
        // ignore
      }
    }

    if (forceRefresh && 'caches' in window) {
      try {
        await caches.delete(VISUAL_CACHE_NAME);
      } catch {
        // ignore
      }
      assetManager.clearMemoryCaches();
    }

    let completed = 0;
    const batchSize = 4;
    for (let i = 0; i < ALL_VISUAL_URLS.length; i += batchSize) {
      const batch = ALL_VISUAL_URLS.slice(i, i + batchSize);
      await Promise.all(
        batch.map(async (url) => {
          try {
            await assetManager.getBinary(url, url.endsWith('.glb'));
            completed++;
          } catch {
            // Optional sprite/model may not exist on server; continue gracefully
          }
        })
      );
      currentStatus.cachedCount = completed;
      notifyListeners();
    }

    await refreshPhoneCacheMetrics();
    sysLogger.log(
      'MODEL',
      `Phone Visual Cache ready: ${currentStatus.cachedCount} visual files (${(
        currentStatus.cachedBytes /
        (1024 * 1024)
      ).toFixed(1)} MB) saved in persistent IndexedDB.`
    );
  } finally {
    currentStatus.isCaching = false;
    notifyListeners();
  }

  return currentStatus;
}

let initialized = false;
export function initPhoneVisualCache() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => {
        for (const reg of registrations) {
          reg.unregister().catch(() => {});
        }
      })
      .catch(() => {});
  }

  if (navigator.storage && typeof navigator.storage.persisted === 'function') {
    navigator.storage
      .persisted()
      .then((persisted) => {
        currentStatus.persisted = persisted;
        notifyListeners();
      })
      .catch(() => {});
  }

  setTimeout(() => {
    refreshPhoneCacheMetrics().catch(() => {});
  }, 1500);
}
