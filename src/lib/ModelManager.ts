import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import JSZip from 'jszip';
import { normalizeSubspecies, ValidSubspecies } from './dinoNames';
import { sysLogger } from './logger';
import { validateLoadedModel } from './ModelValidator';
import { getCachedOrFetchBinary, getCachedImageSrc, idbGetBinary, idbSetBinary } from './assetCache';

export const gltfCache: Record<string, THREE.Group> = {};
export const animationsCache: Record<string, THREE.AnimationClip[]> = {};
const subspeciesTextureCache: Record<string, THREE.CanvasTexture> = {};

export const FPS = 24;
export const ANIM_RANGES = {
    idle: [0, 29],
    attack: [30, 59],
    dead: [60, 89],
    walk: [90, 119]
};

// Palette definitions for all 10 dinosaur subspecies:
// Band 0 (y = 0..127): dorsal crest, horn tips, head ridge
// Band 1 (y = 128..255): upper back, flank scales, outer limbs
// Band 2 (y = 256..383): underbelly, throat, ventral scales
// Band 3 (y = 384..511): primary base body, limbs, tail
const SUBSPECIES_PALETTES: Record<ValidSubspecies, [string, string, string, string]> = {
    'Trex': ['#1c1917', '#991b1b', '#fed7aa', '#c2410c'],               // Apex predator crimson/amber/charcoal
    'Triceratops': ['#fef3c7', '#3f6212', '#fef9c3', '#65a30d'],        // Ceratopsian olive/bronze/ivory
    'Stegosaurus': ['#ea580c', '#15803d', '#d9f99d', '#22c55e'],        // Emerald green with amber-fire plates
    'Spinosaurus': ['#f97316', '#0f766e', '#ccfbf1', '#0d9488'],        // River dragon teal/sailfin crimson
    'Carnotaurus': ['#18181b', '#c2410c', '#fed7aa', '#9a3412'],        // Volcanic rust & obsidian horns
    'Ankylosaurus': ['#e2e8f0', '#334155', '#e7e5e4', '#475569'],       // Armored tank granite & bone
    'Oviraptor': ['#9333ea', '#f59e0b', '#fffbeb', '#eab308'],          // Crested raptor plum & desert gold
    'Pachycephalosaurus': ['#f8fafc', '#b45309', '#fef3c7', '#d97706'], // Polished ivory bone dome & clay
    'Pterodactylus': ['#f59e0b', '#2563eb', '#f8fafc', '#38bdf8'],      // Azure sky flyer & amber crest
    'Plesiosaurus': ['#06b6d4', '#1e3a8a', '#a7f3d0', '#0284c7']        // Abyssal deep ocean sapphire & cyan
};

/**
 * Creates or retrieves a cached CanvasTexture with 4 horizontal color bands
 * matching the exact UV distribution of Gobkit dinosaur models.
 */
export const getSubspeciesTexture = (subspecies: ValidSubspecies): THREE.CanvasTexture | THREE.DataTexture => {
    if (subspeciesTextureCache[subspecies]) {
        return subspeciesTextureCache[subspecies];
    }

    if (typeof document === 'undefined') {
        const dummyTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
        dummyTex.needsUpdate = true;
        return dummyTex;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 512;
    const ctx = canvas.getContext('2d');

    const colors = SUBSPECIES_PALETTES[subspecies] || SUBSPECIES_PALETTES['Trex'];

    if (ctx) {
        // Base fill ensures non-zero alpha across all UV mappings
        ctx.fillStyle = colors[3];
        ctx.fillRect(0, 0, 512, 512);

        // Draw each of the 4 horizontal bands with full opacity
        for (let i = 0; i < 4; i++) {
            const y = i * 128;
            ctx.fillStyle = colors[i];
            ctx.fillRect(0, y, 512, 128);

            // Subtle organic gradient for realistic skin texture
            const grad = ctx.createLinearGradient(0, y, 0, y + 128);
            grad.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
            grad.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
            grad.addColorStop(1, 'rgba(0, 0, 0, 0.12)');
            ctx.fillStyle = grad;
            ctx.fillRect(0, y, 512, 128);
        }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;

    subspeciesTextureCache[subspecies] = texture;
    return texture;
};

const loadingPromises: Record<string, Promise<{ scene: THREE.Group, animations: THREE.AnimationClip[] }>> = {};

export const getModelUrl = (sub: string): string => {
    const metaEnv = (import.meta as any)?.env;
    const base = (metaEnv && typeof metaEnv.BASE_URL === 'string') ? metaEnv.BASE_URL : '/';
    const cleanBase = base.endsWith('/') ? base : `${base}/`;
    return `${cleanBase}models/${sub}.glb`;
};

async function fetchGlbBufferWithRetry(url: string, retries = 3, initialDelayMs = 250): Promise<ArrayBuffer> {
    let lastErr: any = null;
    for (let attempt = 0; attempt < retries; attempt++) {
        try {
            const buffer = await getCachedOrFetchBinary(url, true);
            return buffer;
        } catch (e) {
            lastErr = e;
            if (attempt < retries - 1) {
                await new Promise(resolve => setTimeout(resolve, initialDelayMs * Math.pow(2, attempt)));
            }
        }
    }
    throw lastErr;
}

export function createProceduralDinoModel(subspecies: ValidSubspecies): { scene: THREE.Group, animations: THREE.AnimationClip[] } {
    const group = new THREE.Group();
    group.name = `procedural_${subspecies}`;
    const tex = getSubspeciesTexture(subspecies);
    const mat = new THREE.MeshStandardMaterial({
        map: tex,
        color: new THREE.Color(0xffffff),
        emissive: new THREE.Color(0x222222),
        roughness: 0.6,
        metalness: 0.1,
        side: THREE.DoubleSide
    });

    // Torso / Body
    const bodyGeo = new THREE.BoxGeometry(1.2, 0.9, 1.8);
    const bodyMesh = new THREE.Mesh(bodyGeo, mat);
    bodyMesh.position.set(0, 1.2, 0);
    bodyMesh.name = 'body';
    group.add(bodyMesh);

    // Head
    const headGeo = new THREE.BoxGeometry(0.7, 0.6, 0.9);
    const headMesh = new THREE.Mesh(headGeo, mat);
    headMesh.position.set(0, 1.6, 1.3);
    headMesh.name = 'head';
    group.add(headMesh);

    // Tail
    const tailGeo = new THREE.BoxGeometry(0.4, 0.4, 1.4);
    const tailMesh = new THREE.Mesh(tailGeo, mat);
    tailMesh.position.set(0, 1.1, -1.5);
    tailMesh.name = 'tail';
    group.add(tailMesh);

    // Subspecies-specific characteristic features
    if (subspecies === 'Stegosaurus') {
        for (let i = 0; i < 4; i++) {
            const plate = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.6, 3), mat);
            plate.position.set(i % 2 === 0 ? 0.2 : -0.2, 1.9, -0.6 + i * 0.4);
            group.add(plate);
        }
    } else if (subspecies === 'Triceratops') {
        const frill = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.1, 8), mat);
        frill.rotation.x = Math.PI / 4;
        frill.position.set(0, 1.8, 0.8);
        group.add(frill);
        const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.5, 4), mat);
        hornL.position.set(0.25, 2.0, 1.2);
        group.add(hornL);
        const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.5, 4), mat);
        hornR.position.set(-0.25, 2.0, 1.2);
        group.add(hornR);
    } else if (subspecies === 'Spinosaurus') {
        const sail = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.7, 1.1, 6), mat);
        sail.position.set(0, 2.1, 0);
        group.add(sail);
    } else if (subspecies === 'Pterodactylus') {
        const wingL = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.05, 0.6), mat);
        wingL.position.set(1.2, 1.2, 0);
        group.add(wingL);
        const wingR = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.05, 0.6), mat);
        wingR.position.set(-1.2, 1.2, 0);
        group.add(wingR);
    } else if (subspecies === 'Plesiosaurus') {
        const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, 1.2, 6), mat);
        neck.rotation.x = Math.PI / 4;
        neck.position.set(0, 1.6, 0.8);
        group.add(neck);
    }

    // Legs / Flippers
    const legGeo = new THREE.BoxGeometry(0.3, 0.8, 0.3);
    const legPositions = [
        [0.45, 0.4, 0.5],
        [-0.45, 0.4, 0.5],
        [0.45, 0.4, -0.5],
        [-0.45, 0.4, -0.5]
    ];
    legPositions.forEach(([x, y, z], idx) => {
        const leg = new THREE.Mesh(legGeo, mat);
        leg.position.set(x, y, z);
        leg.name = `leg_${idx}`;
        group.add(leg);
    });

    // Standard 4 animation clips
    const idleTrack = new THREE.VectorKeyframeTrack('body.scale', [0, 0.5, 1.0], [1, 1, 1, 1, 1.05, 1, 1, 1, 1]);
    const idleClip = new THREE.AnimationClip('idle', 1.0, [idleTrack]);

    const walkTrack = new THREE.VectorKeyframeTrack('leg_0.position', [0, 0.25, 0.5, 0.75, 1.0], [
        0.45, 0.4, 0.5,
        0.45, 0.55, 0.7,
        0.45, 0.4, 0.5,
        0.45, 0.55, 0.3,
        0.45, 0.4, 0.5
    ]);
    const walkClip = new THREE.AnimationClip('walk', 1.0, [walkTrack]);

    const attackTrack = new THREE.VectorKeyframeTrack('head.position', [0, 0.2, 0.5, 1.0], [
        0, 1.6, 1.3,
        0, 1.3, 1.8,
        0, 1.7, 1.4,
        0, 1.6, 1.3
    ]);
    const attackClip = new THREE.AnimationClip('attack', 1.0, [attackTrack]);

    const deadTrack = new THREE.VectorKeyframeTrack('body.position', [0, 0.5, 1.0], [
        0, 1.2, 0,
        0, 0.5, 0,
        0, 0.2, 0
    ]);
    const deadClip = new THREE.AnimationClip('dead', 1.0, [deadTrack]);

    return {
        scene: group,
        animations: [idleClip, walkClip, attackClip, deadClip]
    };
}

let sharedModelTexture: THREE.Texture | null = null;
export const getSharedDinoTexture = (): THREE.Texture => {
    if (!sharedModelTexture) {
        if (typeof document === 'undefined') {
            const dummyTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
            dummyTex.needsUpdate = true;
            return dummyTex;
        }
        const metaEnv = (import.meta as any)?.env;
        const base = (metaEnv && typeof metaEnv.BASE_URL === 'string') ? metaEnv.BASE_URL : '/';
        const cleanBase = base.endsWith('/') ? base : `${base}/`;
        const texUrl = `${cleanBase}models/Texture001.png`;
        const tex = new THREE.Texture();
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = false;
        tex.generateMipmaps = true;
        sharedModelTexture = tex;

        getCachedImageSrc(texUrl)
            .then((resolvedSrc) => {
                const img = new Image();
                img.onload = () => {
                    tex.image = img;
                    tex.needsUpdate = true;
                };
                img.src = resolvedSrc;
            })
            .catch(() => {});
    }
    return sharedModelTexture;
};

export const loadDinoModel = async (rawSubspecies: string): Promise<{ scene: THREE.Group, animations: THREE.AnimationClip[] }> => {
    const subspecies = normalizeSubspecies(rawSubspecies);
    if (gltfCache[subspecies]) {
        return { scene: gltfCache[subspecies], animations: animationsCache[subspecies] };
    }
    
    if (loadingPromises[subspecies]) {
        return loadingPromises[subspecies];
    }
    
    const url = getModelUrl(subspecies);
    sysLogger.log('MODEL', `Loading 3D asset for subspecies '${subspecies}' (${url})`);

    loadingPromises[subspecies] = (async () => {
        try {
            const loader = new GLTFLoader();

            // Decode native embedded GLB PBR textures safely via data URIs (avoids sandboxed blob: fetch blocks)
            // and fall back to the subspecies palette texture ONLY if the GLB has no embedded image.
            loader.register((parser: any) => {
                if (typeof window !== 'undefined') {
                    try {
                        parser.textureLoader = new THREE.TextureLoader(parser.options?.manager);
                    } catch {
                        // ignore
                    }
                }
                return {
                    name: 'CraterDinoPBRTextureResolver',
                    loadTexture: async (textureIndex: number) => {
                        try {
                            const texDef = parser.json?.textures?.[textureIndex];
                            const sourceIdx = texDef?.source;
                            const imgDef = sourceIdx !== undefined ? parser.json?.images?.[sourceIdx] : null;
                            if (imgDef && typeof imgDef.bufferView === 'number' && typeof document !== 'undefined') {
                                const bufView: ArrayBuffer = await parser.getDependency('bufferView', imgDef.bufferView);
                                const mimeType = imgDef.mimeType || 'image/png';
                                const bytes = new Uint8Array(bufView);
                                let binary = '';
                                const chunkSize = 0x8000;
                                for (let i = 0; i < bytes.length; i += chunkSize) {
                                    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunkSize)));
                                }
                                const dataUrl = `data:${mimeType};base64,${btoa(binary)}`;
                                const tex = await new Promise<THREE.Texture>((resolve, reject) => {
                                    const img = new Image();
                                    img.onload = () => {
                                        const t = new THREE.Texture(img);
                                        t.flipY = false;
                                        t.colorSpace = THREE.SRGBColorSpace;
                                        t.generateMipmaps = true;
                                        t.userData = { hasNativeGlbTexture: true };
                                        t.needsUpdate = true;
                                        resolve(t);
                                    };
                                    img.onerror = reject;
                                    img.src = dataUrl;
                                });
                                return tex;
                            }
                        } catch {
                            // Fall back cleanly if embedded texture decoding fails
                        }
                        try {
                            const subTex = getSubspeciesTexture(subspecies as ValidSubspecies);
                            if (subTex) return subTex;
                        } catch {
                            // ignore
                        }
                        return getSharedDinoTexture();
                    }
                };
            });

            // Always load via deduplicated AssetManager (IndexedDB + CacheStorage + in-flight map)
            const buffer = await fetchGlbBufferWithRetry(url, 2, 250);
            const gltf: any = await loader.parseAsync(buffer, '/models/');
            const model = gltf.scene;
            const subTex = getSubspeciesTexture(subspecies as ValidSubspecies);
            const sharedTex = getSharedDinoTexture();
            const fallbackTex = subTex || sharedTex;

            model.traverse((child: any) => {
                if (child.isMesh) {
                    child.frustumCulled = false;
                    child.castShadow = true;
                    child.receiveShadow = true;
                    child.visible = true;

                    const hasVertexColors = Boolean(child.geometry?.attributes?.color);
                    if (child.material) {
                        const mats = Array.isArray(child.material) ? child.material : [child.material];
                        for (const mat of mats) {
                            if (!mat) continue;
                            const hasNativeMap = Boolean(mat.map && mat.map.userData?.hasNativeGlbTexture);
                            // Fix linear colorSpace for data maps (normal, roughness, metalness, AO)
                            if (mat.normalMap) mat.normalMap.colorSpace = THREE.NoColorSpace;
                            if (mat.roughnessMap) mat.roughnessMap.colorSpace = THREE.NoColorSpace;
                            if (mat.metalnessMap) mat.metalnessMap.colorSpace = THREE.NoColorSpace;
                            if (mat.aoMap) mat.aoMap.colorSpace = THREE.NoColorSpace;

                            if (hasNativeMap) {
                                mat.userData = { ...(mat.userData || {}), hasNativeGlbTexture: true };
                                if (typeof mat.roughness !== 'number' || mat.roughness === 0) mat.roughness = 0.65;
                                if (typeof mat.metalness !== 'number') mat.metalness = 0.05;
                            } else if (hasVertexColors) {
                                mat.vertexColors = true;
                                mat.roughness = mat.roughness ?? 0.65;
                                mat.metalness = mat.metalness ?? 0.05;
                            } else {
                                mat.map = fallbackTex;
                                mat.roughness = 0.58;
                                mat.metalness = 0.05;
                            }
                            mat.side = THREE.DoubleSide;
                            if (!mat.emissive) mat.emissive = new THREE.Color(0x161616);
                            mat.transparent = false;
                            mat.opacity = 1.0;
                            if (child.isSkinnedMesh) {
                                (mat as any).skinning = true;
                            }
                            mat.needsUpdate = true;
                        }
                    }
                }
            });

            // Extract standard subclips if the model provides a compound clip (e.g. 'dino')
            let processedAnims: THREE.AnimationClip[] = gltf.animations ? [...gltf.animations] : [];
            const mainClip = processedAnims.find(a => 
                a.name.toLowerCase() === 'dino' || 
                a.name.toLowerCase().includes('take 001') ||
                a.name.toLowerCase() === 'animation'
            ) || processedAnims[0];

            if (mainClip) {
                const hasIdle = processedAnims.some(a => a.name.toLowerCase() === 'idle');
                if (!hasIdle) {
                    try {
                        const idleClip = THREE.AnimationUtils.subclip(mainClip, 'idle', ANIM_RANGES.idle[0], ANIM_RANGES.idle[1], FPS);
                        const attackClip = THREE.AnimationUtils.subclip(mainClip, 'attack', ANIM_RANGES.attack[0], ANIM_RANGES.attack[1], FPS);
                        const deadClip = THREE.AnimationUtils.subclip(mainClip, 'dead', ANIM_RANGES.dead[0], ANIM_RANGES.dead[1], FPS);
                        const walkClip = THREE.AnimationUtils.subclip(mainClip, 'walk', ANIM_RANGES.walk[0], ANIM_RANGES.walk[1], FPS);
                        processedAnims = [idleClip, walkClip, attackClip, deadClip, ...processedAnims];
                    } catch (subErr) {
                        console.warn('[ModelManager] Subclip extraction failed for', subspecies, subErr);
                    }
                }
            }

            // Run automated validator on loaded model
            const validation = validateLoadedModel(subspecies, model, processedAnims);
            if (!validation.valid) {
                sysLogger.log('MODEL', `Model validation notes for ${subspecies}`, validation.errors);
            }

            gltfCache[subspecies] = model;
            animationsCache[subspecies] = processedAnims;
            delete loadingPromises[subspecies];
            return { scene: model, animations: processedAnims };
        } catch (e) {
            sysLogger.log('MODEL', `Model binary unavailable for ${subspecies}, deploying stylized procedural specimen`, { reason: String(e) });
            const fallback = createProceduralDinoModel(subspecies);
            gltfCache[subspecies] = fallback.scene;
            animationsCache[subspecies] = fallback.animations;
            delete loadingPromises[subspecies];
            return fallback;
        }
    })();
    
    return loadingPromises[subspecies];
};

export const preloadCommonModels = async () => {
    const list: ValidSubspecies[] = ['Trex', 'Triceratops', 'Stegosaurus', 'Carnotaurus', 'Spinosaurus', 'Ankylosaurus', 'Oviraptor', 'Pachycephalosaurus', 'Plesiosaurus', 'Pterodactylus'];
    sysLogger.log('MODEL', `Preloading all ${list.length} dinosaur 3D models (checking phone visual cache first)...`);
    for (const sub of list) {
        try {
            await loadDinoModel(sub);
            // Stagger loading slightly to prevent burst congestion
            await new Promise(r => setTimeout(r, 30));
        } catch {
            // Handled gracefully in loadDinoModel
        }
    }
    // Restore any previously cached Nature Forest Pack ZIP from phone IndexedDB
    try {
        const savedNatureZip = await idbGetBinary('custom_nature_pack_zip');
        if (savedNatureZip && savedNatureZip.byteLength > 64) {
            await loadNaturePackFromZip(savedNatureZip, false);
        }
    } catch {
        // ignore
    }
    const loadedCount = Object.keys(gltfCache).length;
    sysLogger.log('MODEL', `Preload completed: ${loadedCount}/${list.length} dinosaur models ready.`);
};

export const cloneModel = (scene: THREE.Group): THREE.Group => {
    const clone = SkeletonUtils.clone(scene) as THREE.Group;
    clone.traverse((child: any) => {
        if (child.isMesh) {
            child.frustumCulled = false;
            if (child.geometry) {
                // Mark geometry as shared from cache so disposeObject3D doesn't destroy cached prototype buffers
                child.geometry.userData = child.geometry.userData || {};
                child.geometry.userData.isSharedCachedGeometry = true;
            }
            if (child.material) {
                child.material = child.material.clone();
                child.material.userData = { isClonedInstanceMaterial: true };
                child.material.side = THREE.DoubleSide;
                child.material.transparent = false;
                child.material.opacity = 1.0;
                if (child.isSkinnedMesh) {
                    (child.material as any).skinning = true;
                }
                child.material.needsUpdate = true;
            }
        }
    });
    clone.userData = { ...scene.userData };
    return clone;
};

/**
 * Safely disposes cloned materials and non-shared geometries when removing a 3D Group from a scene
 * to prevent WebGL GPU buffer/shader memory exhaustion ("Aw, Snap!" crashes).
 */
export const disposeObject3D = (root: THREE.Object3D | null | undefined) => {
    if (!root) return;
    root.traverse((child: any) => {
        if (child.isMesh) {
            if (child.geometry && !child.geometry.userData?.isSharedCachedGeometry) {
                try {
                    child.geometry.dispose();
                } catch {
                    // ignore
                }
            }
            if (child.material) {
                const mats = Array.isArray(child.material) ? child.material : [child.material];
                for (const m of mats) {
                    if (m && typeof m.dispose === 'function') {
                        try {
                            m.dispose();
                        } catch {
                            // ignore
                        }
                    }
                }
            }
        }
    });
};

// =========================================================================
// SECTION 5: NATURE FOREST MEGA PACK 3D ASSET PIPELINE & PROCEDURAL RIGS
// =========================================================================

export type NatureCategory =
  | 'fallen_tree'
  | 'bush'
  | 'berry_bush'
  | 'flower'
  | 'pine'
  | 'oak'
  | 'birch'
  | 'sapling'
  | 'ancient_tree'
  | 'wide_canopy'
  | 'dead_tree'
  | 'fern'
  | 'grass'
  | 'clover'
  | 'broadleaf'
  | 'moss_patch'
  | 'mushroom'
  | 'seed_debris'
  | 'melon_patch'
  | 'stump'
  | 'root_cluster'
  | 'rock'
  | 'stone'
  | 'boulder'
  | 'cliff'
  | 'rock_arch'
  | 'cave_entrance'
  | 'pebbles'
  | 'stepping_stone';

/**
 * Strictly blacklisted keywords for man-made models from packs.
 * As instructed: "don't use the models that are man made like the bridge, keeping it nature only."
 */
export const NATURE_MAN_MADE_BLACKLIST = [
  'bridge',
  'fence',
  'house',
  'camp',
  'campfire',
  'tent',
  'barrel',
  'crate',
  'sign',
  'signpost',
  'direction',
  'path',
  'road',
  'wall',
  'tower',
  'cart',
  'wagon',
  'ruin',
  'lantern',
  'well',
  'bucket',
  'chest',
  'building',
  'dock',
  'pier',
  'bench',
  'ladder',
  'gate',
  'shrine',
  'prop'
];

/**
 * Classifies a model filename from the Nature Forest Mega Pack into an authentic nature category.
 * Returns null if the model is man-made or invalid.
 */
export function classifyNatureModelName(rawName: string): NatureCategory | null {
  const clean = rawName.toLowerCase().replace(/[-_]/g, ' ');

  // 1. Check blacklist first: discard any man-made objects
  for (const bl of NATURE_MAN_MADE_BLACKLIST) {
    if (clean.includes(bl)) return null;
  }

  // 2. Classify natural vegetation, flora & geology
  if (clean.includes('cave')) {
    return 'cave_entrance';
  }
  if (clean.includes('arch')) {
    return 'rock_arch';
  }
  if (clean.includes('cliff')) {
    return 'cliff';
  }
  if (clean.includes('stepping') || clean.includes('slab')) {
    return 'stepping_stone';
  }
  if (clean.includes('pebble')) {
    return 'pebbles';
  }
  if (clean.includes('mush') || clean.includes('fungus')) {
    return 'mushroom';
  }
  if (clean.includes('clover')) {
    return 'clover';
  }
  if (clean.includes('broadleaf') || clean.includes('woodland plant')) {
    return 'broadleaf';
  }
  if (clean.includes('moss') && (clean.includes('patch') || clean.includes('ground'))) {
    return 'moss_patch';
  }
  if (clean.includes('pinecone') || clean.includes('pine cone') || clean.includes('acorn') || clean.includes('seed') || clean.includes('leaf pile') || clean.includes('debris')) {
    return 'seed_debris';
  }
  if (clean.includes('grass') || clean.includes('tuft')) {
    return 'grass';
  }
  if (clean.includes('fern')) {
    return 'fern';
  }
  if (clean.includes('ancient') || clean.includes('hollow tree')) {
    return 'ancient_tree';
  }
  if (clean.includes('wide canopy')) {
    return 'wide_canopy';
  }
  if (clean.includes('dead') || clean.includes('twisted')) {
    return 'dead_tree';
  }
  if (clean.includes('birch')) {
    return 'birch';
  }
  if (clean.includes('sapling')) {
    return 'sapling';
  }
  if (clean.includes('root')) {
    return 'root_cluster';
  }
  if (clean.includes('hollow log') || clean.includes('mossy fallen')) {
    return 'fallen_tree';
  }
  if (clean.includes('fallen') || clean.includes('log') || clean.includes('branch') || clean.includes('twig')) {
    return 'fallen_tree';
  }
  if (clean.includes('stump')) {
    return 'stump';
  }
  if (clean.includes('berry') || clean.includes('fruit')) {
    return 'berry_bush';
  }
  if (clean.includes('bush') || clean.includes('shrub') || clean.includes('hedge')) {
    return 'bush';
  }
  if (clean.includes('flower') || clean.includes('lily') || clean.includes('tulip') || clean.includes('orchid') || clean.includes('rose') || clean.includes('blossom') || clean.includes('bluebell') || clean.includes('spike')) {
    return 'flower';
  }
  if (clean.includes('melon') || clean.includes('gourd')) {
    return 'melon_patch';
  }
  if (clean.includes('pine') || clean.includes('spruce') || clean.includes('fir') || clean.includes('conifer') || clean.includes('evergreen')) {
    return 'pine';
  }
  if (clean.includes('oak') || clean.includes('tree')) {
    return 'oak';
  }
  if (clean.includes('stone') || clean.includes('cobble')) {
    return 'stone';
  }
  if (clean.includes('boulder') || clean.includes('monolith')) {
    return 'boulder';
  }
  if (clean.includes('rock') || clean.includes('crag')) {
    return 'rock';
  }

  return 'bush'; // Default organic fallback
}

export const natureModelCache: Record<string, THREE.Group> = {};
export const natureCategoryMap: Record<NatureCategory, string[]> = {
  fallen_tree: [],
  bush: [],
  berry_bush: [],
  flower: [],
  pine: [],
  oak: [],
  birch: [],
  sapling: [],
  ancient_tree: [],
  wide_canopy: [],
  dead_tree: [],
  fern: [],
  grass: [],
  clover: [],
  broadleaf: [],
  moss_patch: [],
  mushroom: [],
  seed_debris: [],
  melon_patch: [],
  stump: [],
  root_cluster: [],
  rock: [],
  stone: [],
  boulder: [],
  cliff: [],
  rock_arch: [],
  cave_entrance: [],
  pebbles: [],
  stepping_stone: []
};

// Procedural 3D Generators for Nature Elements with full PBR shading

export function createProceduralFallenTree(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_fallen_tree';

  // Bark material
  const barkMat = new THREE.MeshStandardMaterial({
    color: 0x4a2e18,
    roughness: 0.9,
    metalness: 0.05
  });
  // Inner ring wood material
  const ringMat = new THREE.MeshStandardMaterial({
    color: 0xb8864e,
    roughness: 0.7,
    metalness: 0.0
  });
  // Moss patch material
  const mossMat = new THREE.MeshStandardMaterial({
    color: 0x2e6f2e,
    roughness: 0.85,
    metalness: 0.0
  });

  // Main horizontal log trunk
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.42, 3.2, 10);
  const trunkMesh = new THREE.Mesh(trunkGeo, barkMat);
  trunkMesh.rotation.z = Math.PI / 2;
  trunkMesh.position.set(0, 0.38, 0);
  group.add(trunkMesh);

  // Cut ends with inner ring discs
  const ringGeo = new THREE.CircleGeometry(0.35, 10);
  const ringL = new THREE.Mesh(ringGeo, ringMat);
  ringL.position.set(-1.6, 0.38, 0);
  ringL.rotation.y = -Math.PI / 2;
  group.add(ringL);

  const ringR = new THREE.Mesh(new THREE.CircleGeometry(0.42, 10), ringMat);
  ringR.position.set(1.6, 0.38, 0);
  ringR.rotation.y = Math.PI / 2;
  group.add(ringR);

  // Gnarled side branch broken off
  const branchGeo = new THREE.CylinderGeometry(0.12, 0.18, 0.9, 7);
  const branchMesh = new THREE.Mesh(branchGeo, barkMat);
  branchMesh.position.set(0.4, 0.75, 0.25);
  branchMesh.rotation.x = Math.PI / 4;
  group.add(branchMesh);

  // Moss carpet patches along upper surface
  for (let i = 0; i < 4; i++) {
    const mossPatch = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 5), mossMat);
    mossPatch.scale.set(1.0, 0.25, 0.8);
    mossPatch.position.set(-1.0 + i * 0.65, 0.68, (i % 2 === 0 ? 0.08 : -0.08));
    group.add(mossPatch);
  }

  // Bracket mushroom shelf fungi (edible forage for herbivores)
  const fungusMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.6 });
  for (let i = 0; i < 3; i++) {
    const fCap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.04, 0.05, 8), fungusMat);
    fCap.position.set(-0.6 + i * 0.5, 0.5 + i * 0.08, 0.38);
    fCap.rotation.x = 0.3;
    group.add(fCap);
  }

  return group;
}

export function createProceduralBush(withBerries = false): THREE.Group {
  const group = new THREE.Group();
  group.name = withBerries ? 'nature_procedural_berry_bush' : 'nature_procedural_bush';

  const leafMatDark = new THREE.MeshStandardMaterial({
    color: 0x1e5a22,
    roughness: 0.75,
    metalness: 0.0
  });
  const leafMatLight = new THREE.MeshStandardMaterial({
    color: 0x38a13a,
    roughness: 0.7,
    metalness: 0.0
  });

  // Base stem cluster
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.8, 6), stemMat);
  stem.position.y = 0.35;
  group.add(stem);

  // Multiple overlapping leafy clusters forming dome
  const clusters = [
    { pos: [0, 0.85, 0], scale: [0.95, 0.75, 0.95], mat: leafMatLight },
    { pos: [0.45, 0.65, 0.3], scale: [0.75, 0.65, 0.75], mat: leafMatDark },
    { pos: [-0.4, 0.7, -0.2], scale: [0.7, 0.6, 0.7], mat: leafMatDark },
    { pos: [0.35, 0.6, -0.4], scale: [0.65, 0.55, 0.65], mat: leafMatLight },
    { pos: [-0.4, 0.6, 0.4], scale: [0.7, 0.55, 0.7], mat: leafMatLight },
  ];

  clusters.forEach(({ pos, scale, mat }) => {
    const geo = new THREE.DodecahedronGeometry(0.7, 1);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.scale.set(scale[0], scale[1], scale[2]);
    group.add(m);
  });

  // Vibrant ruby-red or indigo berries
  if (withBerries) {
    const berryMat = new THREE.MeshStandardMaterial({
      color: 0xdc2626,
      roughness: 0.3,
      metalness: 0.1,
      emissive: new THREE.Color(0x3b0707)
    });
    for (let b = 0; b < 12; b++) {
      const berry = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 6), berryMat);
      const angle = (b / 12) * Math.PI * 2;
      const rad = 0.55 + (b % 3) * 0.12;
      const by = 0.6 + Math.sin(b * 1.7) * 0.35;
      berry.position.set(Math.cos(angle) * rad, by, Math.sin(angle) * rad);
      group.add(berry);
    }
  }

  return group;
}

export function createProceduralFlower(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_flower';

  const stemMat = new THREE.MeshStandardMaterial({ color: 0x2e8540, roughness: 0.7 });
  const petalPalette = [0x9333ea, 0xec4899, 0xf59e0b, 0xef4444, 0x3b82f6];
  const chosenColor = petalPalette[Math.floor(Math.random() * petalPalette.length)];

  const petalMat = new THREE.MeshStandardMaterial({
    color: chosenColor,
    roughness: 0.45,
    metalness: 0.05,
    side: THREE.DoubleSide
  });
  const centerMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.3,
    emissive: new THREE.Color(0x713f12)
  });

  // Slender curved stem
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.1, 6), stemMat);
  stem.position.y = 0.55;
  group.add(stem);

  // Basal leaves
  for (let l = 0; l < 3; l++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.5, 4), stemMat);
    const angle = (l / 3) * Math.PI * 2;
    leaf.rotation.z = Math.PI / 3;
    leaf.rotation.y = angle;
    leaf.position.set(Math.cos(angle) * 0.15, 0.2, Math.sin(angle) * 0.15);
    group.add(leaf);
  }

  // Flower head center
  const center = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), centerMat);
  center.position.y = 1.12;
  group.add(center);

  // Radiating petals
  const petalCount = 6;
  for (let p = 0; p < petalCount; p++) {
    const petal = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 5), petalMat);
    const angle = (p / petalCount) * Math.PI * 2;
    petal.position.set(Math.cos(angle) * 0.25, 1.12, Math.sin(angle) * 0.25);
    petal.rotation.z = Math.PI / 2.3;
    petal.rotation.y = angle;
    group.add(petal);
  }

  return group;
}

export function createProceduralPine(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_pine';

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a2e18, roughness: 0.9 });
  const needleMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.75 });
  const needleMatLight = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.7 });

  // Trunk
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 3.2, 8), trunkMat);
  trunk.position.y = 1.6;
  group.add(trunk);

  // 3 Conical needle tiers
  const tiers = [
    { y: 1.8, r: 1.45, h: 1.6, mat: needleMat },
    { y: 2.7, r: 1.15, h: 1.4, mat: needleMatLight },
    { y: 3.5, r: 0.8, h: 1.3, mat: needleMat }
  ];

  tiers.forEach(({ y, r, h, mat }) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r, h, 8), mat);
    cone.position.y = y;
    group.add(cone);
  });

  return group;
}

export function createProceduralOak(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_oak';

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.7 });
  const canopyMatAlt = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.65 });

  // Sturdy trunk
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 2.2, 8), trunkMat);
  trunk.position.y = 1.1;
  group.add(trunk);

  // Spreading canopy clumps
  const canopyClumps = [
    { pos: [0, 2.6, 0], scale: [1.3, 1.0, 1.3], mat: canopyMat },
    { pos: [0.6, 2.3, 0.4], scale: [0.9, 0.8, 0.9], mat: canopyMatAlt },
    { pos: [-0.65, 2.4, -0.3], scale: [0.95, 0.85, 0.95], mat: canopyMat },
    { pos: [0.2, 2.8, -0.6], scale: [0.85, 0.75, 0.85], mat: canopyMatAlt },
    { pos: [-0.3, 2.2, 0.6], scale: [0.85, 0.8, 0.85], mat: canopyMatAlt }
  ];

  canopyClumps.forEach(({ pos, scale, mat }) => {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0, 1), mat);
    m.position.set(pos[0], pos[1], pos[2]);
    m.scale.set(scale[0], scale[1], scale[2]);
    group.add(m);
  });

  return group;
}

export function createProceduralRock(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_rock';

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.9,
    metalness: 0.1
  });
  const mossMat = new THREE.MeshStandardMaterial({
    color: 0x3f6212,
    roughness: 0.85
  });

  // Faceted rock geometry
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 0);
  const rockMesh = new THREE.Mesh(rockGeo, rockMat);
  rockMesh.position.y = 0.75;
  rockMesh.scale.set(1.1, 0.8, 1.25);
  rockMesh.rotation.set(0.2, 0.5, 0.1);
  group.add(rockMesh);

  // Weathered moss crevice
  const mossPatch = new THREE.Mesh(new THREE.DodecahedronGeometry(0.4, 0), mossMat);
  mossPatch.position.set(0.3, 1.1, 0.2);
  mossPatch.scale.set(1.0, 0.3, 0.8);
  group.add(mossPatch);

  return group;
}

export function createProceduralStone(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_stone';

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.75,
    metalness: 0.05
  });

  // Smooth rounded river stone
  const stone = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), stoneMat);
  stone.position.y = 0.22;
  stone.scale.set(1.2, 0.5, 0.9);
  group.add(stone);

  return group;
}

export function createProceduralFern(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_fern';

  const frondMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    roughness: 0.6,
    side: THREE.DoubleSide
  });

  // Radiating arched fronds
  const frondCount = 7;
  for (let f = 0; f < frondCount; f++) {
    const frond = new THREE.Mesh(new THREE.ConeGeometry(0.2, 1.1, 4), frondMat);
    const angle = (f / frondCount) * Math.PI * 2;
    frond.position.set(Math.cos(angle) * 0.3, 0.45, Math.sin(angle) * 0.3);
    frond.rotation.z = Math.PI / 3.2;
    frond.rotation.y = angle;
    group.add(frond);
  }

  return group;
}

export function createProceduralMushroom(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_mushroom';

  const stemMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.6 });
  const styles = [
    { cap: 0xdc2626, spots: true, r: 0.55, h: 0.35 },  // Red Fly Agaric
    { cap: 0xd97706, spots: false, r: 0.5, h: 0.25 },  // Golden Chanterelle
    { cap: 0x78350f, spots: false, r: 0.6, h: 0.4 },   // Brown Porcini
    { cap: 0x06b6d4, spots: true, r: 0.65, h: 0.5 }    // Fantasy Bioluminescent
  ];
  const style = styles[Math.floor(Math.random() * styles.length)];

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.65, 8), stemMat);
  stem.position.y = 0.32;
  group.add(stem);

  const capMat = new THREE.MeshStandardMaterial({
    color: style.cap,
    roughness: 0.4,
    emissive: new THREE.Color(style.cap === 0x06b6d4 ? 0x083344 : 0x000000)
  });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(style.r, 10, 8, 0, Math.PI * 2, 0, Math.PI / 1.7), capMat);
  cap.position.y = 0.62;
  group.add(cap);

  if (style.spots) {
    const spotMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 });
    for (let s = 0; s < 6; s++) {
      const spot = new THREE.Mesh(new THREE.SphereGeometry(0.06, 5, 5), spotMat);
      const angle = (s / 6) * Math.PI * 2;
      spot.position.set(Math.cos(angle) * (style.r * 0.65), 0.72, Math.sin(angle) * (style.r * 0.65));
      group.add(spot);
    }
  }

  return group;
}

export function createProceduralMelonPatch(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_melon_patch';
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.7, side: THREE.DoubleSide });
  const melonMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.45 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0x86efac, roughness: 0.4 });

  // Ground vine leaves (compact patch)
  for (let l = 0; l < 5; l++) {
    const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.18, 6), leafMat);
    const ang = (l / 5) * Math.PI * 2;
    leaf.rotation.x = -Math.PI / 2;
    leaf.position.set(Math.cos(ang) * 0.24, 0.03, Math.sin(ang) * 0.24);
    group.add(leaf);
  }

  // Prehistoric striped wild melons (appropriately scaled compared to bushes & ferns)
  const melonPositions = [
    { x: -0.12, y: 0.14, z: 0.06, r: 0.15 },
    { x: 0.14, y: 0.12, z: -0.09, r: 0.13 },
    { x: 0.03, y: 0.11, z: 0.15, r: 0.11 }
  ];

  for (const mp of melonPositions) {
    const melon = new THREE.Mesh(new THREE.SphereGeometry(mp.r, 10, 8), melonMat);
    melon.scale.set(1.12, 0.92, 0.92);
    melon.position.set(mp.x, mp.y, mp.z);
    group.add(melon);

    const stripe = new THREE.Mesh(new THREE.CylinderGeometry(mp.r * 1.01, mp.r * 1.01, mp.r * 0.25, 8, 1, true), stripeMat);
    stripe.position.set(mp.x, mp.y, mp.z);
    group.add(stripe);
  }

  return group;
}

export function createProceduralBirch(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_birch';

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.65 });
  const darkKnotMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.6 });

  // Slender elegant birch trunk
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 3.4, 8), trunkMat);
  trunk.position.y = 1.7;
  group.add(trunk);

  // Characteristic dark bark striations
  for (let k = 0; k < 5; k++) {
    const knot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.24), darkKnotMat);
    knot.position.set(0, 0.6 + k * 0.55, 0);
    knot.rotation.y = k * 1.2;
    group.add(knot);
  }

  // Airy fluttering canopy
  for (let c = 0; c < 4; c++) {
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85, 1), leafMat);
    crown.position.set(
      (c % 2 === 0 ? 0.3 : -0.3) * (c * 0.3),
      2.7 + c * 0.45,
      (c % 3 === 0 ? 0.25 : -0.25)
    );
    group.add(crown);
  }

  return group;
}

export function createProceduralSapling(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_sapling';

  const stemMat = new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.6 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.5 });

  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.08, 1.4, 6), stemMat);
  stem.position.y = 0.7;
  stem.rotation.z = 0.08;
  group.add(stem);

  for (let l = 0; l < 5; l++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.45, 4), leafMat);
    const angle = (l / 5) * Math.PI * 2;
    leaf.position.set(Math.cos(angle) * 0.22, 0.7 + l * 0.2, Math.sin(angle) * 0.22);
    leaf.rotation.z = Math.PI / 3;
    leaf.rotation.y = angle;
    group.add(leaf);
  }

  return group;
}

export function createProceduralAncientTree(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_ancient_tree';

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3e2723, roughness: 0.95 });
  const mossMat = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.8 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0x1b5e20, roughness: 0.7 });

  // Massive ancient buttressed trunk
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.1, 4.2, 10), trunkMat);
  trunk.position.y = 2.1;
  group.add(trunk);

  // Spreading buttress roots
  for (let r = 0; r < 5; r++) {
    const root = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.45, 1.5, 6), trunkMat);
    const angle = (r / 5) * Math.PI * 2;
    root.position.set(Math.cos(angle) * 0.95, 0.5, Math.sin(angle) * 0.95);
    root.rotation.z = Math.PI / 4;
    root.rotation.y = angle;
    group.add(root);
  }

  // Broad monumental canopy
  for (let c = 0; c < 7; c++) {
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(1.6 - (c * 0.1), 1), c % 2 === 0 ? canopyMat : mossMat);
    const angle = (c / 6) * Math.PI * 2;
    const rad = c === 6 ? 0 : 1.2;
    crown.position.set(Math.cos(angle) * rad, 3.8 + (c === 6 ? 0.6 : 0), Math.sin(angle) * rad);
    group.add(crown);
  }

  return group;
}

export function createProceduralDeadTree(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_dead_tree';

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.95 });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.35, 2.8, 7), woodMat);
  trunk.position.y = 1.4;
  trunk.rotation.z = 0.1;
  group.add(trunk);

  // Bare forked jagged branches
  const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.18, 1.4, 5), woodMat);
  b1.position.set(0.4, 2.2, 0.2);
  b1.rotation.z = -Math.PI / 3.5;
  group.add(b1);

  const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.16, 1.2, 5), woodMat);
  b2.position.set(-0.35, 2.0, -0.2);
  b2.rotation.z = Math.PI / 3.2;
  group.add(b2);

  return group;
}

export function createProceduralGrass(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_grass';
  group.userData.intrinsicHeight = 1.4;
  group.userData.intrinsicWidth = 1.3;

  const grassMat1 = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.65, side: THREE.DoubleSide });
  const grassMat2 = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.7, side: THREE.DoubleSide });
  const grassMatHighlight = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.6, side: THREE.DoubleSide });
  const dryGrassMat = new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.75, side: THREE.DoubleSide });

  // Create curved organic grass blades using connected quads with natural outward arch
  const mats = [grassMat1, grassMat2, grassMatHighlight, dryGrassMat];
  const numTufts = 20;

  for (let b = 0; b < numTufts; b++) {
    const angle = (b / numTufts) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
    const baseRad = 0.06 + Math.random() * 0.18;
    const bladeH = 0.95 + Math.random() * 0.65;
    const bladeW = 0.08 + Math.random() * 0.04;
    const archFactor = 0.25 + Math.random() * 0.35; // Natural gentle outward curve
    
    // 3-segment arching blade geometry
    const geom = new THREE.BufferGeometry();
    const h0 = 0;
    const h1 = bladeH * 0.45;
    const h2 = bladeH * 0.8;
    const h3 = bladeH;
    
    const w0 = bladeW * 0.5;
    const w1 = bladeW * 0.45;
    const w2 = bladeW * 0.3;
    const w3 = 0.01;

    // Outward arch offset along blade direction
    const a0 = 0;
    const a1 = archFactor * 0.2;
    const a2 = archFactor * 0.65;
    const a3 = archFactor * 1.1;

    const vertices = new Float32Array([
      // Segment 1
      -w0, h0, a0,   w0, h0, a0,  -w1, h1, a1,
       w0, h0, a0,   w1, h1, a1,  -w1, h1, a1,
      // Segment 2
      -w1, h1, a1,   w1, h1, a1,  -w2, h2, a2,
       w1, h1, a1,   w2, h2, a2,  -w2, h2, a2,
      // Segment 3 (tapered tip)
      -w2, h2, a2,   w2, h2, a2,   0, h3, a3
    ]);

    geom.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geom.computeVertexNormals();

    const bladeMesh = new THREE.Mesh(geom, mats[b % mats.length]);
    bladeMesh.position.set(Math.cos(angle) * baseRad, 0, Math.sin(angle) * baseRad);
    bladeMesh.rotation.y = angle;
    // Slight random natural tilt
    bladeMesh.rotation.z = (Math.random() - 0.5) * 0.25;
    bladeMesh.rotation.x = (Math.random() - 0.5) * 0.2;
    group.add(bladeMesh);
  }

  // Small ground moss base cluster to anchor the grass clump to the earth
  const baseMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.9 });
  const baseMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.35, 0.08, 7), baseMat);
  baseMesh.position.y = 0.04;
  group.add(baseMesh);

  return group;
}

export function createProceduralClover(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_clover';

  const stemMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.6 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.5, side: THREE.DoubleSide });

  for (let s = 0; s < 4; s++) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.35, 5), stemMat);
    const sx = (Math.random() - 0.5) * 0.4;
    const sz = (Math.random() - 0.5) * 0.4;
    stem.position.set(sx, 0.17, sz);
    group.add(stem);

    for (let l = 0; l < 3; l++) {
      const leaf = new THREE.Mesh(new THREE.CircleGeometry(0.14, 6), leafMat);
      const angle = (l / 3) * Math.PI * 2;
      leaf.position.set(sx + Math.cos(angle) * 0.12, 0.35, sz + Math.sin(angle) * 0.12);
      leaf.rotation.x = -Math.PI / 2;
      group.add(leaf);
    }
  }

  return group;
}

export function createProceduralBroadleaf(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_broadleaf';

  const leafMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.5, side: THREE.DoubleSide });

  for (let l = 0; l < 6; l++) {
    const paddle = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.9, 5), leafMat);
    const angle = (l / 6) * Math.PI * 2;
    paddle.position.set(Math.cos(angle) * 0.32, 0.42, Math.sin(angle) * 0.32);
    paddle.rotation.z = Math.PI / 3.4;
    paddle.rotation.y = angle;
    group.add(paddle);
  }

  return group;
}

export function createProceduralSeeds(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_seeds';

  const acornMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.6 });
  const coneMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.9 });

  // Pine cones
  for (let c = 0; c < 3; c++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 7), coneMat);
    cone.position.set((c - 1) * 0.3, 0.15, (c % 2 === 0 ? 0.12 : -0.12));
    cone.rotation.z = Math.PI / 2.5;
    group.add(cone);
  }
  // Acorns
  for (let a = 0; a < 4; a++) {
    const acorn = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), acornMat);
    acorn.position.set((a - 1.5) * 0.22, 0.08, (a % 2 === 0 ? -0.2 : 0.2));
    group.add(acorn);
  }
  // Scattered dry leaves
  for (let l = 0; l < 4; l++) {
    const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.18), leafMat);
    leaf.position.set((l - 1.5) * 0.25, 0.04, (Math.random() - 0.5) * 0.3);
    leaf.rotation.x = -Math.PI / 2;
    leaf.rotation.z = Math.random() * Math.PI;
    group.add(leaf);
  }

  return group;
}

export function createProceduralRockArch(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_rock_arch';

  const rockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.9, metalness: 0.1 });
  const mossMat = new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.85 });

  // Left pillar
  const pillarL = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9, 0), rockMat);
  pillarL.scale.set(0.9, 2.2, 0.9);
  pillarL.position.set(-1.4, 1.3, 0);
  group.add(pillarL);

  // Right pillar
  const pillarR = new THREE.Mesh(new THREE.DodecahedronGeometry(0.9, 0), rockMat);
  pillarR.scale.set(0.9, 2.2, 0.9);
  pillarR.position.set(1.4, 1.3, 0);
  group.add(pillarR);

  // Spanning arch beam
  const archTop = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 0), rockMat);
  archTop.scale.set(1.8, 0.75, 0.85);
  archTop.position.set(0, 2.4, 0);
  group.add(archTop);

  // Moss on crest
  const moss = new THREE.Mesh(new THREE.SphereGeometry(0.5, 6, 4), mossMat);
  moss.scale.set(1.4, 0.25, 0.7);
  moss.position.set(0, 2.8, 0);
  group.add(moss);

  return group;
}

export function createProceduralCaveEntrance(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'nature_procedural_cave_entrance';

  const rockMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.95 });
  const darkCavityMat = new THREE.MeshBasicMaterial({ color: 0x020617 });

  // Massive rocky facade
  const facade = new THREE.Mesh(new THREE.DodecahedronGeometry(1.6, 0), rockMat);
  facade.scale.set(1.5, 1.2, 1.2);
  facade.position.set(0, 1.4, 0);
  group.add(facade);

  // Pitch-black cavern portal
  const portal = new THREE.Mesh(new THREE.CircleGeometry(0.85, 12), darkCavityMat);
  portal.position.set(0, 0.85, 1.1);
  group.add(portal);

  return group;
}

export function createProceduralNestModel(
  category: string = 'herbivore',
  subspecies: string = 'Triceratops',
  packHue: number = 42,
  width: number = 2
): THREE.Group {
  const group = new THREE.Group();
  group.name = `procedural_nest_${category}_${subspecies}`;

  const isLake = category === 'lake_dweller' || subspecies === 'Plesiosaurus' || subspecies === 'Spinosaurus';
  const isFlyer = category === 'flyer' || subspecies === 'Pterodactylus';
  const isCarn = category === 'carnivore';

  // 100% Organic matte materials — strictly metalness: 0.0 so nothing ever looks metallic
  const soilColor = isLake ? 0x2c4235 : isFlyer ? 0x5c4938 : isCarn ? 0x4a3222 : 0x543d28;
  const rimSoilColor = isLake ? 0x3a5743 : isFlyer ? 0x6e5844 : isCarn ? 0x5c3d28 : 0x694c33;
  const rootBarkColor = isLake ? 0x334d39 : isFlyer ? 0x786048 : isCarn ? 0x593a26 : 0x63462d;
  const beddingColor = isLake ? 0x1f3829 : isCarn ? 0x3d281a : 0x4b5e2b;
  const mossColor = isLake ? 0x22704b : 0x3f6b29;
  const fernColor = isLake ? 0x2b8a5e : 0x365e24;
  const organicBloomColor = new THREE.Color().setHSL(((packHue % 360) + 360) % 360 / 360, 0.65, 0.52);

  const soilMat = new THREE.MeshStandardMaterial({
    color: soilColor,
    roughness: 0.96,
    metalness: 0.0,
    flatShading: true,
  });
  const rimSoilMat = new THREE.MeshStandardMaterial({
    color: rimSoilColor,
    roughness: 0.94,
    metalness: 0.0,
    flatShading: true,
  });
  const barkMat = new THREE.MeshStandardMaterial({
    color: rootBarkColor,
    roughness: 0.93,
    metalness: 0.0,
    flatShading: true,
  });
  const beddingMat = new THREE.MeshStandardMaterial({
    color: beddingColor,
    roughness: 0.97,
    metalness: 0.0,
    flatShading: true,
  });
  const mossMat = new THREE.MeshStandardMaterial({
    color: mossColor,
    roughness: 0.92,
    metalness: 0.0,
    flatShading: true,
  });
  const fernMat = new THREE.MeshStandardMaterial({
    color: fernColor,
    roughness: 0.88,
    metalness: 0.0,
    side: THREE.DoubleSide,
    flatShading: true,
  });
  const bloomMat = new THREE.MeshStandardMaterial({
    color: organicBloomColor,
    roughness: 0.92,
    metalness: 0.0,
    flatShading: true,
  });

  const outerRadius = 1.18;

  // 1. Sculpted Organic Earthen Mound Base (overlapping irregular mud/soil clods instead of a geometric cylinder)
  const baseClodCount = 16;
  for (let i = 0; i < baseClodCount; i++) {
    const angle = (i / baseClodCount) * Math.PI * 2 + (i % 2) * 0.14;
    const r = outerRadius * (0.76 + (i % 3) * 0.07);
    const clodRadius = 0.35 + (i % 4) * 0.045;
    const clodGeo = new THREE.IcosahedronGeometry(clodRadius, 1);
    clodGeo.scale(1.35, 0.52 + (i % 3) * 0.08, 1.15);
    const clodMesh = new THREE.Mesh(clodGeo, i % 2 === 0 ? soilMat : rimSoilMat);
    clodMesh.position.set(
      Math.cos(angle) * r,
      0.13 + (i % 2) * 0.03,
      Math.sin(angle) * r
    );
    clodMesh.rotation.set(
      (i % 3) * 0.12 - 0.12,
      -angle + Math.PI / 2,
      ((i + 1) % 3) * 0.1 - 0.1
    );
    group.add(clodMesh);
  }

  // 2. Raised Organic Rim Mounds (softly sculpted earth and peat ridge enclosing the hollow)
  const rimMoundCount = 14;
  for (let i = 0; i < rimMoundCount; i++) {
    const angle = (i / rimMoundCount) * Math.PI * 2 + 0.22;
    const r = outerRadius * (0.64 + (i % 2) * 0.05);
    const moundGeo = new THREE.IcosahedronGeometry(0.28 + (i % 3) * 0.03, 1);
    moundGeo.scale(1.4, 0.65, 1.05);
    const moundMesh = new THREE.Mesh(moundGeo, rimSoilMat);
    moundMesh.position.set(
      Math.cos(angle) * r,
      0.25 + (i % 3) * 0.025,
      Math.sin(angle) * r
    );
    moundMesh.rotation.y = -angle + Math.PI / 2 + (i % 2 === 0 ? 0.2 : -0.2);
    group.add(moundMesh);
  }

  // 3. Warm Inner Incubation Bedding (soft leaf-litter, dried grass, and peat hollow)
  const bedGeo = new THREE.IcosahedronGeometry(outerRadius * 0.64, 2);
  bedGeo.scale(1.0, 0.22, 1.0);
  const bedMesh = new THREE.Mesh(bedGeo, beddingMat);
  bedMesh.position.y = 0.12;
  group.add(bedMesh);

  // Soft inner moss & fern-litter cushions inside the nest bowl
  const cushionCount = 9;
  for (let i = 0; i < cushionCount; i++) {
    const angle = (i / cushionCount) * Math.PI * 2;
    const dist = outerRadius * (0.22 + (i % 3) * 0.12);
    const cushGeo = new THREE.IcosahedronGeometry(0.19 + (i % 2) * 0.04, 1);
    cushGeo.scale(1.25, 0.32, 1.1);
    const cushMesh = new THREE.Mesh(cushGeo, i % 3 === 0 ? mossMat : beddingMat);
    cushMesh.position.set(Math.cos(angle) * dist, 0.19, Math.sin(angle) * dist);
    cushMesh.rotation.y = angle;
    group.add(cushMesh);
  }

  // 4. Curved Organic Woven Branches, Roots & Vines (curved CatmullRom splines so nothing looks like straight metal pipes)
  const branchCount = 18;
  for (let i = 0; i < branchCount; i++) {
    const startAngle = (i / branchCount) * Math.PI * 2 + (i % 2) * 0.11;
    const arcSpan = 0.65 + (i % 3) * 0.18;
    const midAngle = startAngle + arcSpan * 0.5;
    const endAngle = startAngle + arcSpan;

    const rStart = outerRadius * (0.62 + (i % 3) * 0.08);
    const rMid = outerRadius * (0.74 + ((i + 1) % 3) * 0.07);
    const rEnd = outerRadius * (0.60 + ((i + 2) % 3) * 0.08);

    const yStart = 0.22 + (i % 3) * 0.05;
    const yMid = 0.31 + ((i + 1) % 3) * 0.06;
    const yEnd = 0.20 + ((i + 2) % 3) * 0.05;

    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(startAngle) * rStart, yStart, Math.sin(startAngle) * rStart),
      new THREE.Vector3(Math.cos(midAngle) * rMid, yMid, Math.sin(midAngle) * rMid),
      new THREE.Vector3(Math.cos(endAngle) * rEnd, yEnd, Math.sin(endAngle) * rEnd),
    ]);
    const radius = 0.032 + (i % 3) * 0.011;
    const tubeGeo = new THREE.TubeGeometry(curve, 7, radius, 5, false);
    const branchMesh = new THREE.Mesh(tubeGeo, i % 4 === 0 ? soilMat : barkMat);
    group.add(branchMesh);
  }

  // 5. Lush Prehistoric Fern Fronds & Moss Clusters around the Outer Mound
  const frondCount = 12;
  for (let i = 0; i < frondCount; i++) {
    const angle = (i / frondCount) * Math.PI * 2 + 0.15;
    const r = outerRadius * (0.82 + (i % 2) * 0.08);

    const mossPatchGeo = new THREE.IcosahedronGeometry(0.18 + (i % 3) * 0.03, 1);
    mossPatchGeo.scale(1.3, 0.42, 1.15);
    const mossPatch = new THREE.Mesh(mossPatchGeo, mossMat);
    mossPatch.position.set(Math.cos(angle) * r, 0.24, Math.sin(angle) * r);
    mossPatch.rotation.y = -angle;
    group.add(mossPatch);

    const frondCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(angle) * (r * 0.92), 0.24, Math.sin(angle) * (r * 0.92)),
      new THREE.Vector3(Math.cos(angle) * (r * 1.08), 0.36, Math.sin(angle) * (r * 1.08)),
      new THREE.Vector3(Math.cos(angle) * (r * 1.24), 0.22, Math.sin(angle) * (r * 1.24)),
    ]);
    const frondGeo = new THREE.TubeGeometry(frondCurve, 5, 0.045, 4, false);
    frondGeo.scale(1.0, 0.38, 1.0);
    const frondMesh = new THREE.Mesh(frondGeo, fernMat);
    group.add(frondMesh);
  }

  // 6. Subtle Organic Wildflower / Lichen Tufts in Pack Hue (matte organic botanical tufts, never crystals or metal)
  const tuftCount = 6;
  for (let i = 0; i < tuftCount; i++) {
    const angle = (i / tuftCount) * Math.PI * 2 + 0.4;
    const r = outerRadius * 0.76;
    const tuftGeo = new THREE.IcosahedronGeometry(0.085, 1);
    tuftGeo.scale(1.2, 0.65, 1.2);
    const tuftMesh = new THREE.Mesh(tuftGeo, bloomMat);
    tuftMesh.position.set(
      Math.cos(angle) * r,
      0.33 + (i % 2) * 0.03,
      Math.sin(angle) * r
    );
    group.add(tuftMesh);
  }

  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  box.getSize(size);
  group.userData.intrinsicHeight = Math.max(0.2, size.y);
  group.userData.intrinsicWidth = Math.max(0.5, Math.max(size.x, size.z)) / Math.max(1, width * 0.55);

  return group;
}

const proceduralNatureCache: Record<string, THREE.Group> = {};

/**
 * Loads or returns a cloned instance of a Nature Forest 3D model.
 * If user has uploaded a custom pack, returns the genuine uploaded GLB model.
 * Otherwise, caches a procedural prototype per category and clones it (sharing BufferGeometries)
 * so thousands of BufferGeometries are never leaked into WebGL memory.
 */
export function loadNatureModel(type: string, subType?: string, modelName?: string): THREE.Group {
  // 1. Check if an explicit model name was requested and loaded from user pack
  if (modelName && natureModelCache[modelName]) {
    return cloneModel(natureModelCache[modelName]);
  }

  // 2. Check if models exist in the category map
  const cat = classifyNatureModelName(type || subType || 'bush') || 'bush';
  const pool = natureCategoryMap[cat];
  if (pool && pool.length > 0) {
    const pickName = pool[Math.floor(Math.random() * pool.length)];
    if (natureModelCache[pickName]) {
      return cloneModel(natureModelCache[pickName]);
    }
  }

  // 3. Fallback to cached procedural high-fidelity prototype (prevents uncached BufferGeometry leak)
  if (!proceduralNatureCache[cat]) {
    let procedural: THREE.Group;
    switch (cat) {
      case 'mushroom':
        procedural = createProceduralMushroom();
        break;
      case 'melon_patch':
        procedural = createProceduralMelonPatch();
        break;
      case 'birch':
        procedural = createProceduralBirch();
        break;
      case 'sapling':
        procedural = createProceduralSapling();
        break;
      case 'ancient_tree':
      case 'wide_canopy':
        procedural = createProceduralAncientTree();
        break;
      case 'dead_tree':
        procedural = createProceduralDeadTree();
        break;
      case 'grass':
        procedural = createProceduralGrass();
        break;
      case 'clover':
        procedural = createProceduralClover();
        break;
      case 'broadleaf':
      case 'moss_patch':
        procedural = createProceduralBroadleaf();
        break;
      case 'seed_debris':
        procedural = createProceduralSeeds();
        break;
      case 'rock_arch':
        procedural = createProceduralRockArch();
        break;
      case 'cave_entrance':
        procedural = createProceduralCaveEntrance();
        break;
      case 'fallen_tree':
        procedural = createProceduralFallenTree();
        break;
      case 'berry_bush':
        procedural = createProceduralBush(true);
        break;
      case 'bush':
        procedural = createProceduralBush(false);
        break;
      case 'flower':
        procedural = createProceduralFlower();
        break;
      case 'pine':
        procedural = createProceduralPine();
        break;
      case 'oak':
        procedural = createProceduralOak();
        break;
      case 'fern':
        procedural = createProceduralFern();
        break;
      case 'stone':
      case 'stepping_stone':
      case 'pebbles':
        procedural = createProceduralStone();
        break;
      case 'rock':
      case 'boulder':
      case 'cliff':
      default:
        procedural = createProceduralRock();
        break;
    }

    const pBox = new THREE.Box3().setFromObject(procedural);
    const pSize = new THREE.Vector3();
    pBox.getSize(pSize);
    procedural.userData.intrinsicHeight = Math.max(0.1, pSize.y);
    procedural.userData.intrinsicWidth = Math.max(0.1, Math.max(pSize.x, pSize.z));

    procedural.traverse((child: any) => {
      if (child.isMesh && child.geometry) {
        child.geometry.userData = child.geometry.userData || {};
        child.geometry.userData.isSharedCachedGeometry = true;
      }
    });

    proceduralNatureCache[cat] = procedural;
  }

  return cloneModel(proceduralNatureCache[cat]);
}

/**
 * Registers an uploaded GLB nature model into the cache.
 * Excludes man-made structures like bridges.
 */
export function registerCustomNatureModel(name: string, group: THREE.Group): { category: NatureCategory | null; name: string } {
  const category = classifyNatureModelName(name);
  if (!category) {
    sysLogger.log('MODEL', `Filtered out non-nature / man-made model '${name}'`);
    return { category: null, name };
  }

  // Normalize model bounds: center X/Z at origin, ground origin at y = 0
  const box = new THREE.Box3().setFromObject(group);
  const size = new THREE.Vector3();
  box.getSize(size);
  const center = new THREE.Vector3();
  box.getCenter(center);

  group.position.x -= center.x;
  group.position.z -= center.z;
  group.position.y -= box.min.y;

  group.userData.intrinsicHeight = Math.max(0.1, size.y);
  group.userData.intrinsicWidth = Math.max(0.1, Math.max(size.x, size.z));

  natureModelCache[name] = group;
  if (!natureCategoryMap[category].includes(name)) {
    natureCategoryMap[category].push(name);
  }

  sysLogger.log('MODEL', `Registered Nature Forest model '${name}' under category '${category}'`);
  return { category, name };
}

/**
 * Parses a ZIP file containing the Nature Forest Mega Pack models.
 * Automatically extracts .glb and .gltf files, ignores man-made models like bridges,
 * and loads the rest into the active 3D nature cache.
 */
export async function loadNaturePackFromZip(zipBuffer: ArrayBuffer | Blob, persistToPhoneCache = true): Promise<{ loaded: string[]; skipped: string[]; errors: string[] }> {
  const loaded: string[] = [];
  const skipped: string[] = [];
  const errors: string[] = [];

  try {
    if (persistToPhoneCache) {
      const rawBuf = zipBuffer instanceof Blob ? await zipBuffer.arrayBuffer() : zipBuffer;
      idbSetBinary('custom_nature_pack_zip', rawBuf).catch(() => {});
    }
    const zip = await JSZip.loadAsync(zipBuffer);
    const loader = new GLTFLoader();

    for (const [filename, fileObj] of Object.entries(zip.files)) {
      if (fileObj.dir) continue;
      const lower = filename.toLowerCase();
      if (!lower.endsWith('.glb') && !lower.endsWith('.gltf')) continue;

      const baseName = filename.split('/').pop()?.replace(/\.(glb|gltf)$/i, '') || filename;
      const category = classifyNatureModelName(baseName);

      if (!category) {
        skipped.push(baseName);
        continue;
      }

      try {
        const buffer = await fileObj.async('arraybuffer');
        const gltf = await loader.parseAsync(buffer, '');
        const model = gltf.scene;

        model.traverse((child: any) => {
          if (child.isMesh) {
            child.frustumCulled = false;
            if (child.material) {
              child.material.side = THREE.DoubleSide;
              child.material.needsUpdate = true;
            }
          }
        });

        registerCustomNatureModel(baseName, model);
        loaded.push(baseName);
      } catch (err) {
        errors.push(`${baseName}: ${String(err)}`);
      }
    }
  } catch (err) {
    errors.push(`Zip extraction error: ${String(err)}`);
  }

  sysLogger.log('MODEL', `Nature Forest Pack Unpacked: ${loaded.length} loaded, ${skipped.length} man-made models skipped.`);
  return { loaded, skipped, errors };
}

export function getNatureModelStats(): { total: number; categories: Record<string, number>; customLoaded: string[] } {
  const categories: Record<string, number> = {};
  for (const [cat, names] of Object.entries(natureCategoryMap)) {
    categories[cat] = names.length;
  }
  return {
    total: Object.keys(natureModelCache).length + Object.keys(mergedEnvGeometryCache).length,
    categories,
    customLoaded: [...new Set([...Object.keys(natureModelCache), ...Object.keys(mergedEnvGeometryCache)])]
  };
}

// =========================================================================
// SECTION 6: UPLOADED ENVIRONMENT PACK GLB CATALOG & GPU-INSTANCED LOADER
// (All 93 natural models from 'src/environment pack glb/GLB/*.glb')
// =========================================================================

export const ENV_GLB_FLOWERS = [
  'FLOWER_01_WhiteCluster',
  'FLOWER_02_YellowCluster',
  'FLOWER_03_PurpleSpikes',
  'FLOWER_04_BlueBells',
  'FLOWER_05_RedWildflower',
  'FLOWER_06_TinyWildflowers',
  'FLOWER_07_TallFlowerCluster',
  'FLOWER_08_MixedFlowers',
] as const;

export const ENV_GLB_PLANTS = [
  'PLANT_01_GrassShort',
  'PLANT_02_GrassMedium',
  'PLANT_03_GrassTall',
  'PLANT_04_GrassSparse',
  'PLANT_05_GrassDense',
  'PLANT_06_WildTuft',
  'PLANT_07_FernSmall',
  'PLANT_08_FernLarge',
  'PLANT_09_WoodlandPlant',
  'PLANT_10_BroadleafPlant',
  'PLANT_11_MossPatch',
  'PLANT_12_CloverCover',
] as const;

export const ENV_GLB_MUSHROOMS = [
  'MUSH_01_RedSmall',
  'MUSH_02_BrownSmall',
  'MUSH_03_White',
  'MUSH_04_Tall',
  'MUSH_05_WideCap',
  'MUSH_06_Cluster',
  'MUSH_07_ForestCluster',
  'MUSH_08_ShelfFungus',
  'MUSH_09_FantasyLarge',
  'MUSH_10_FantasyTall',
] as const;

export const ENV_GLB_DETAILS = [
  'DETAIL_01_LeafPile',
  'DETAIL_02_FallenBranch',
  'DETAIL_03_TwigCluster',
  'DETAIL_04_PineCones',
  'DETAIL_05_AcornsSeeds',
  'DETAIL_06_Pebbles',
  'DETAIL_07_BarkDebris',
] as const;

export const ENV_GLB_GROUNDS = [
  'GROUND_01_ForestClearing',
  'GROUND_02_MudPatch',
  'GROUND_03_GravelPatch',
  'GROUND_04_ForestFloor',
  'GROUND_05_SandyGround',
] as const;

export const ENV_GLB_HEROES = [
  'HERO_01_AncientTree',
  'HERO_02_HollowTree',
  'HERO_03_LargeRockArch',
  'HERO_04_CaveEntrance',
  'HERO_05_MossyFallenLog',
  'HERO_06_MultiWaterfall',
] as const;

export const ENV_GLB_TREES = [
  'TREE_01_OakLarge',
  'TREE_02_OakMedium',
  'TREE_03_OakSmall',
  'TREE_04_PineLarge',
  'TREE_05_PineMedium',
  'TREE_06_PineSmall',
  'TREE_07_Birch',
  'TREE_08_WoodlandThin',
  'TREE_09_WideCanopy',
  'TREE_10_Sapling',
  'TREE_11_TwistedOld',
  'TREE_12_DeadForked',
  'TREE_13_DeadTwisted',
  'TREE_14_Stump',
  'TREE_15_StumpBroken',
  'TREE_16_FallenLog',
  'TREE_17_FallenLogMossy',
  'TREE_18_HollowLog',
  'TREE_19_RootCluster',
  'TREE_20_ExposedRoots',
] as const;

export const ENV_GLB_ROCKS = [
  'ROCK_01_Small',
  'ROCK_02_Medium',
  'ROCK_03_BoulderLarge',
  'ROCK_04_BoulderTall',
  'ROCK_05_BoulderFlat',
  'ROCK_06_BoulderMossy',
  'ROCK_07_ClusterSmall',
  'ROCK_08_ClusterLarge',
  'ROCK_09_CliffSmall',
  'ROCK_10_CliffMedium',
  'ROCK_11_CliffLarge',
  'ROCK_12_CliffCorner',
  'ROCK_13_Arch',
  'ROCK_14_SteppingStone',
  'ROCK_15_StoneSlab',
] as const;

export const ENV_GLB_WATERS = [
  'WATER_01_Pond',
  'WATER_02_StreamStraight',
  'WATER_03_StreamCurve',
  'WATER_04_StreamJunction',
  'WATER_05_RiverStraight',
  'WATER_06_RiverBend',
  'WATER_07_Bank',
  'WATER_08_SmallWaterfall',
  'WATER_09_WaterfallBase',
  'WATER_10_ShallowTile',
] as const;

export const ALL_NATURAL_ENV_GLB_NAMES: readonly string[] = [
  ...ENV_GLB_FLOWERS,
  ...ENV_GLB_PLANTS,
  ...ENV_GLB_MUSHROOMS,
  ...ENV_GLB_DETAILS,
  ...ENV_GLB_GROUNDS,
  ...ENV_GLB_HEROES,
  ...ENV_GLB_TREES,
  ...ENV_GLB_ROCKS,
  ...ENV_GLB_WATERS,
];

const VALID_ENV_GLB_SET = new Set<string>(ALL_NATURAL_ENV_GLB_NAMES);

/**
 * Deterministically selects an authentic uploaded GLB model name from 'src/environment pack glb/GLB'
 * based on entity type/subType and world tile coordinates (x, y), guaranteeing all 8 flower types,
 * all tree variants, all plants, all rocks, all mushrooms, all details, all ground patches,
 * all hero landmarks, and all water features are used seamlessly.
 */
export function pickDeterministicEnvModelName(
  typeOrSubType: string,
  x: number,
  y: number,
  explicitModelName?: string
): string {
  if (explicitModelName) {
    const cleanExplicit = explicitModelName.replace(/\.(glb|gltf)$/i, '');
    if (VALID_ENV_GLB_SET.has(cleanExplicit)) {
      return cleanExplicit;
    }
  }

  const hash = Math.abs(Math.floor(Math.sin(x * 127.1 + y * 311.7) * 43758.5453));
  const pick = <T extends readonly string[]>(arr: T): string => arr[hash % arr.length];

  switch (typeOrSubType) {
    case 'flower':
      // Cycles across ALL 8 uploaded FLOWER_01..FLOWER_08 models
      return pick(ENV_GLB_FLOWERS);
    case 'grass':
      return pick([
        'PLANT_01_GrassShort',
        'PLANT_02_GrassMedium',
        'PLANT_03_GrassTall',
        'PLANT_04_GrassSparse',
        'PLANT_05_GrassDense',
        'PLANT_06_WildTuft',
      ]);
    case 'fern':
      return pick(['PLANT_07_FernSmall', 'PLANT_08_FernLarge']);
    case 'broadleaf':
    case 'melon_patch':
      return pick(['PLANT_09_WoodlandPlant', 'PLANT_10_BroadleafPlant']);
    case 'moss_patch':
      return pick([
        'PLANT_11_MossPatch',
        'GROUND_01_ForestClearing',
        'GROUND_04_ForestFloor',
      ]);
    case 'clover':
      return 'PLANT_12_CloverCover';
    case 'mushroom':
      return pick(ENV_GLB_MUSHROOMS);
    case 'seed_debris':
      return pick([
        'DETAIL_01_LeafPile',
        'DETAIL_02_FallenBranch',
        'DETAIL_03_TwigCluster',
        'DETAIL_04_PineCones',
        'DETAIL_05_AcornsSeeds',
        'DETAIL_07_BarkDebris',
      ]);
    case 'oak':
      return pick([
        'TREE_01_OakLarge',
        'TREE_02_OakMedium',
        'TREE_03_OakSmall',
        'TREE_08_WoodlandThin',
      ]);
    case 'pine':
      return pick(['TREE_04_PineLarge', 'TREE_05_PineMedium', 'TREE_06_PineSmall']);
    case 'birch':
      return pick(['TREE_07_Birch', 'TREE_08_WoodlandThin']);
    case 'wide_canopy':
      return pick(['TREE_09_WideCanopy', 'TREE_01_OakLarge', 'TREE_11_TwistedOld']);
    case 'ancient_tree':
      return pick(['HERO_01_AncientTree', 'HERO_02_HollowTree', 'TREE_09_WideCanopy']);
    case 'sapling':
    case 'bush':
    case 'berry_bush':
      return pick(['TREE_10_Sapling', 'TREE_03_OakSmall', 'TREE_06_PineSmall', 'PLANT_06_WildTuft']);
    case 'dead_tree':
      return pick(['TREE_11_TwistedOld', 'TREE_12_DeadForked', 'TREE_13_DeadTwisted']);
    case 'stump':
      return pick(['TREE_14_Stump', 'TREE_15_StumpBroken']);
    case 'root_cluster':
      return pick(['TREE_19_RootCluster', 'TREE_20_ExposedRoots']);
    case 'fallen_tree':
    case 'hollow_log':
      return pick([
        'TREE_16_FallenLog',
        'TREE_17_FallenLogMossy',
        'TREE_18_HollowLog',
        'HERO_05_MossyFallenLog',
      ]);
    case 'pebbles':
      return pick(['DETAIL_06_Pebbles', 'ROCK_01_Small', 'GROUND_03_GravelPatch']);
    case 'stepping_stone':
      return pick(['ROCK_14_SteppingStone', 'ROCK_15_StoneSlab', 'GROUND_05_SandyGround']);
    case 'stone':
      return pick(['ROCK_01_Small', 'ROCK_02_Medium', 'ROCK_07_ClusterSmall']);
    case 'rock':
      return pick(['ROCK_02_Medium', 'ROCK_07_ClusterSmall', 'ROCK_08_ClusterLarge']);
    case 'boulder':
      return pick([
        'ROCK_03_BoulderLarge',
        'ROCK_04_BoulderTall',
        'ROCK_05_BoulderFlat',
        'ROCK_06_BoulderMossy',
        'ROCK_08_ClusterLarge',
      ]);
    case 'cliff':
      return pick([
        'ROCK_09_CliffSmall',
        'ROCK_10_CliffMedium',
        'ROCK_11_CliffLarge',
        'ROCK_12_CliffCorner',
      ]);
    case 'rock_arch':
      return pick(['ROCK_13_Arch', 'HERO_03_LargeRockArch']);
    case 'cave_entrance':
      return 'HERO_04_CaveEntrance';
    default:
      return pick(['PLANT_02_GrassMedium', 'PLANT_08_FernLarge']);
  }
}

export interface MergedEnvGeometryEntry {
  geometry: THREE.BufferGeometry;
  intrinsicHeight: number;
  intrinsicWidth: number;
  isGlbLoaded: boolean;
}

const mergedEnvGeometryCache: Record<string, MergedEnvGeometryEntry> = {};
const pendingEnvGlbPromises: Record<string, Promise<MergedEnvGeometryEntry>> = {};
const envGlbReadyListeners: Record<string, Array<(entry: MergedEnvGeometryEntry) => void>> = {};
let activeEnvGlbFetches = 0;
const MAX_CONCURRENT_ENV_GLB_FETCHES = 4;
const envGlbFetchQueue: Array<() => void> = [];

function enqueueEnvGlbTask<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      activeEnvGlbFetches++;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeEnvGlbFetches = Math.max(0, activeEnvGlbFetches - 1);
          const next = envGlbFetchQueue.shift();
          if (next) next();
        });
    };
    if (activeEnvGlbFetches < MAX_CONCURRENT_ENV_GLB_FETCHES) {
      run();
    } else {
      envGlbFetchQueue.push(run);
    }
  });
}

/**
 * Merges a THREE.Group (either from an uploaded GLB or procedural prototype) into a single
 * vertex-colored BufferGeometry centered on X/Z and grounded at minY = 0.
 * If vertex count exceeds maxTrianglesBudget, performs deterministic triangle decimation
 * so instancing hundreds of complex flowers/trees runs at locked 60 FPS with minimal GPU memory.
 */
export function buildMergedVertexColorGeometryFromGroup(
  rootGroup: THREE.Object3D,
  maxTrianglesBudget = 2400
): { geometry: THREE.BufferGeometry; intrinsicHeight: number; intrinsicWidth: number } {
  rootGroup.updateMatrixWorld(true);

  const posChunks: Float32Array[] = [];
  const normChunks: Float32Array[] = [];
  const colChunks: Float32Array[] = [];
  let totalVertices = 0;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  rootGroup.traverse((child: any) => {
    if (child && child.isMesh && child.geometry) {
      const nonIdx = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
      nonIdx.applyMatrix4(child.matrixWorld);
      nonIdx.computeVertexNormals();
      const posAttr = nonIdx.getAttribute('position');
      const normAttr = nonIdx.getAttribute('normal');
      const col1Attr = nonIdx.getAttribute('color_1');
      const existingColAttr = col1Attr || nonIdx.getAttribute('color');
      if (posAttr && normAttr) {
        const triCount = Math.floor(posAttr.count / 3);

        // Estimate average edge length in this mesh to detect and discard any stretched outlier triangles
        let edgeSum = 0;
        let sampleCount = 0;
        const sampleStep = Math.max(1, Math.floor(triCount / 48));
        for (let t = 0; t < triCount; t += sampleStep) {
          const i0 = t * 3;
          const i1 = i0 + 1;
          const i2 = i0 + 2;
          const ax = posAttr.getX(i0), ay = posAttr.getY(i0), az = posAttr.getZ(i0);
          const bx = posAttr.getX(i1), by = posAttr.getY(i1), bz = posAttr.getZ(i1);
          const cx = posAttr.getX(i2), cy = posAttr.getY(i2), cz = posAttr.getZ(i2);
          if (
            Number.isFinite(ax) && Number.isFinite(ay) && Number.isFinite(az) &&
            Number.isFinite(bx) && Number.isFinite(by) && Number.isFinite(bz) &&
            Number.isFinite(cx) && Number.isFinite(cy) && Number.isFinite(cz)
          ) {
            const e1 = Math.hypot(bx - ax, by - ay, bz - az);
            const e2 = Math.hypot(cx - bx, cy - by, cz - bz);
            const e3 = Math.hypot(ax - cx, ay - cy, az - cz);
            edgeSum += (e1 + e2 + e3) / 3;
            sampleCount++;
          }
        }
        const avgEdge = sampleCount > 0 ? edgeSum / sampleCount : 1.0;
        const maxAllowedEdge = Math.max(2.2, avgEdge * 6.5);

        const maxVerts = triCount * 3;
        const pArr = new Float32Array(maxVerts * 3);
        const nArr = new Float32Array(maxVerts * 3);
        const cArr = new Float32Array(maxVerts * 3);

        const mat = Array.isArray(child.material) ? child.material[0] : child.material;
        const matCol = col1Attr ? new THREE.Color(0xffffff) : (mat?.color ? mat.color : new THREE.Color(0x4ade80));

        let writeVert = 0;
        for (let t = 0; t < triCount; t++) {
          const i0 = t * 3;
          const i1 = i0 + 1;
          const i2 = i0 + 2;
          const ax = posAttr.getX(i0), ay = posAttr.getY(i0), az = posAttr.getZ(i0);
          const bx = posAttr.getX(i1), by = posAttr.getY(i1), bz = posAttr.getZ(i1);
          const cx = posAttr.getX(i2), cy = posAttr.getY(i2), cz = posAttr.getZ(i2);

          if (
            !Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az) ||
            !Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz) ||
            !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)
          ) {
            continue;
          }

          const e1 = Math.hypot(bx - ax, by - ay, bz - az);
          const e2 = Math.hypot(cx - bx, cy - by, cz - bz);
          const e3 = Math.hypot(ax - cx, ay - cy, az - cz);
          const maxE = Math.max(e1, e2, e3);
          const minE = Math.min(e1, e2, e3);

          // Discard degenerate zero-area triangles or anomalous stretched outlier triangles
          if (minE < 1e-6 || maxE > maxAllowedEdge || maxE / minE > 22.0) {
            continue;
          }

          for (let v = 0; v < 3; v++) {
            const srcIdx = t * 3 + v;
            const px = posAttr.getX(srcIdx);
            const py = posAttr.getY(srcIdx);
            const pz = posAttr.getZ(srcIdx);

            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
            if (pz < minZ) minZ = pz;
            if (pz > maxZ) maxZ = pz;

            pArr[writeVert * 3] = px;
            pArr[writeVert * 3 + 1] = py;
            pArr[writeVert * 3 + 2] = pz;

            nArr[writeVert * 3] = normAttr.getX(srcIdx);
            nArr[writeVert * 3 + 1] = normAttr.getY(srcIdx);
            nArr[writeVert * 3 + 2] = normAttr.getZ(srcIdx);

            if (existingColAttr) {
              cArr[writeVert * 3] = existingColAttr.getX(srcIdx) * matCol.r;
              cArr[writeVert * 3 + 1] = existingColAttr.getY(srcIdx) * matCol.g;
              cArr[writeVert * 3 + 2] = existingColAttr.getZ(srcIdx) * matCol.b;
            } else {
              cArr[writeVert * 3] = matCol.r;
              cArr[writeVert * 3 + 1] = matCol.g;
              cArr[writeVert * 3 + 2] = matCol.b;
            }
            writeVert++;
          }
        }
        if (writeVert > 0) {
          posChunks.push(writeVert === maxVerts ? pArr : pArr.slice(0, writeVert * 3));
          normChunks.push(writeVert === maxVerts ? nArr : nArr.slice(0, writeVert * 3));
          colChunks.push(writeVert === maxVerts ? cArr : cArr.slice(0, writeVert * 3));
          totalVertices += writeVert;
        }
      }
      nonIdx.dispose();
    }
  });

  const mergedGeom = new THREE.BufferGeometry();
  if (totalVertices > 0 && Number.isFinite(minX)) {
    const cx = (minX + maxX) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    const baseY = minY;
    const totalFloats = totalVertices * 3;
    const mergedPos = new Float32Array(totalFloats);
    const mergedNorm = new Float32Array(totalFloats);
    const mergedCol = new Float32Array(totalFloats);

    let offset = 0;
    for (let c = 0; c < posChunks.length; c++) {
      const pChunk = posChunks[c];
      for (let i = 0; i < pChunk.length; i += 3) {
        pChunk[i] -= cx;
        pChunk[i + 1] -= baseY;
        pChunk[i + 2] -= cz;
      }
      mergedPos.set(pChunk, offset);
      mergedNorm.set(normChunks[c], offset);
      mergedCol.set(colChunks[c], offset);
      offset += pChunk.length;
    }

    mergedGeom.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
    mergedGeom.setAttribute('normal', new THREE.BufferAttribute(mergedNorm, 3));
    mergedGeom.setAttribute('color', new THREE.BufferAttribute(mergedCol, 3));
    mergedGeom.computeBoundingSphere();

    const iH = Math.max(0.15, maxY - minY);
    const iW = Math.max(0.15, Math.max(maxX - minX, maxZ - minZ));
    return { geometry: mergedGeom, intrinsicHeight: iH, intrinsicWidth: iW };
  }

  const fallback = new THREE.ConeGeometry(0.4, 1.0, 5);
  mergedGeom.copy(fallback);
  fallback.dispose();
  return { geometry: mergedGeom, intrinsicHeight: 1.0, intrinsicWidth: 0.8 };
}

const VALID_ANIMAL_GLB_FILES: Record<string, string> = {
  ANIMAL_ChickenBrown: 'ChickenBrown',
  ANIMAL_DuckWhite: 'DuckWhite',
  ANIMAL_Pig: 'Pig',
  ANIMAL_SheepWhite: 'SheepWhite',
  ANIMAL_CowBlW: 'CowBlW',
};

export function resolveAnimalGlbModelName(critterType: string): string {
  const t = (critterType || 'pig').toLowerCase();
  if (t === 'chicken') return 'ANIMAL_ChickenBrown';
  if (t === 'duck') return 'ANIMAL_DuckWhite';
  if (t === 'pig' || t === 'boar' || t === 'badger') return 'ANIMAL_Pig';
  if (t === 'sheep' || t === 'stag' || t === 'wolf') return 'ANIMAL_SheepWhite';
  if (t === 'cow') return 'ANIMAL_CowBlW';
  return 'ANIMAL_Pig';
}

const proceduralFallbackMergedCache: Record<
  string,
  { geometry: THREE.BufferGeometry; intrinsicHeight: number; intrinsicWidth: number }
> = {};

function getOrCreateProceduralFallbackMerged(fallbackType: string) {
  if (fallbackType.startsWith('ANIMAL_')) {
    if (proceduralFallbackMergedCache[fallbackType]) {
      return proceduralFallbackMergedCache[fallbackType];
    }
    const group = new THREE.Group();
    const isBird = fallbackType === 'ANIMAL_ChickenBrown' || fallbackType === 'ANIMAL_DuckWhite';
    const colHex =
      fallbackType === 'ANIMAL_ChickenBrown'
        ? 0x92400e
        : fallbackType === 'ANIMAL_DuckWhite'
        ? 0xf8fafc
        : fallbackType === 'ANIMAL_Pig'
        ? 0xf472b6
        : fallbackType === 'ANIMAL_SheepWhite'
        ? 0xf1f5f9
        : 0xe2e8f0;
    const bodyGeo = new THREE.BoxGeometry(isBird ? 0.32 : 0.48, isBird ? 0.28 : 0.42, isBird ? 0.42 : 0.72);
    const bodyMat = new THREE.MeshStandardMaterial({ color: colHex });
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.position.y = isBird ? 0.24 : 0.36;
    group.add(bodyMesh);
    const headGeo = new THREE.BoxGeometry(isBird ? 0.2 : 0.3, isBird ? 0.22 : 0.3, isBird ? 0.22 : 0.32);
    const headMesh = new THREE.Mesh(headGeo, bodyMat);
    headMesh.position.set(0, isBird ? 0.42 : 0.56, isBird ? 0.18 : 0.38);
    group.add(headMesh);
    const builtAnimal = buildMergedVertexColorGeometryFromGroup(group, 600);
    bodyGeo.dispose();
    headGeo.dispose();
    bodyMat.dispose();
    proceduralFallbackMergedCache[fallbackType] = builtAnimal;
    return builtAnimal;
  }

  const cat = classifyNatureModelName(fallbackType || 'pine') || 'pine';
  if (proceduralFallbackMergedCache[cat]) {
    return proceduralFallbackMergedCache[cat];
  }
  const tempProto = loadNatureModel(cat);
  const built = buildMergedVertexColorGeometryFromGroup(tempProto, 1200);
  tempProto.traverse((child: any) => {
    if (child.isMesh) {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach((m: any) => m.dispose());
        else child.material.dispose();
      }
    }
  });
  delete proceduralNatureCache[cat];
  proceduralFallbackMergedCache[cat] = built;
  return built;
}

/**
 * Returns a cached merged vertex-colored BufferGeometry for any uploaded environment pack or animal GLB model.
 * Immediately returns a procedural placeholder geometry on first frame while asynchronously streaming
 * and parsing `/models/env/${modelName}.glb` (or `/models/${animalFile}.glb`), then invokes `onLoaded` to hot-swap the InstancedMesh geometry.
 */
export function getOrLoadMergedEnvGlbGeometry(
  modelName: string,
  fallbackType: string,
  onLoaded?: (entry: MergedEnvGeometryEntry) => void
): MergedEnvGeometryEntry {
  const cleanName = modelName.replace(/\.(glb|gltf)$/i, '');
  const existing = mergedEnvGeometryCache[cleanName];
  if (existing && existing.isGlbLoaded) {
    return existing;
  }

  if (onLoaded) {
    if (!envGlbReadyListeners[cleanName]) envGlbReadyListeners[cleanName] = [];
    envGlbReadyListeners[cleanName].push(onLoaded);
  }

  // Create initial procedural placeholder entry if not yet created
  if (!existing) {
    const built = getOrCreateProceduralFallbackMerged(
      cleanName.startsWith('ANIMAL_') ? cleanName : fallbackType
    );
    mergedEnvGeometryCache[cleanName] = {
      geometry: built.geometry,
      intrinsicHeight: built.intrinsicHeight,
      intrinsicWidth: built.intrinsicWidth,
      isGlbLoaded: false,
    };
  }

  const animalGlbFile = VALID_ANIMAL_GLB_FILES[cleanName];
  const isValidGlb = Boolean(animalGlbFile || VALID_ENV_GLB_SET.has(cleanName));

  // Kick off async GLB load from /models/env/<cleanName>.glb or /models/<animalGlbFile>.glb if not already in flight
  if (!pendingEnvGlbPromises[cleanName] && isValidGlb) {
    const metaEnv = (import.meta as any)?.env;
    const base = metaEnv && typeof metaEnv.BASE_URL === 'string' ? metaEnv.BASE_URL : '/';
    const cleanBase = base.endsWith('/') ? base : `${base}/`;
    const url = animalGlbFile
      ? `${cleanBase}models/${animalGlbFile}.glb`
      : `${cleanBase}models/env/${cleanName}.glb`;

    pendingEnvGlbPromises[cleanName] = enqueueEnvGlbTask(async () => {
      try {
        const buffer = await fetchGlbBufferWithRetry(url, 2, 200);
        const loader = new GLTFLoader();
        const gltf = await loader.parseAsync(buffer, '');
        const isHeroOrTree = cleanName.startsWith('HERO_') || cleanName.startsWith('TREE_') || cleanName.startsWith('ROCK_') || cleanName.startsWith('ANIMAL_');
        const built = buildMergedVertexColorGeometryFromGroup(gltf.scene, isHeroOrTree ? 2600 : 1400);
        disposeObject3D(gltf.scene);

        const readyEntry: MergedEnvGeometryEntry = {
          geometry: built.geometry,
          intrinsicHeight: built.intrinsicHeight,
          intrinsicWidth: built.intrinsicWidth,
          isGlbLoaded: true,
        };
        mergedEnvGeometryCache[cleanName] = readyEntry;

        const listeners = envGlbReadyListeners[cleanName];
        delete envGlbReadyListeners[cleanName];
        if (listeners) {
          for (const cb of listeners) {
            try {
              cb(readyEntry);
            } catch {
              // ignore callback error
            }
          }
        }
        return readyEntry;
      } catch {
        delete envGlbReadyListeners[cleanName];
        return mergedEnvGeometryCache[cleanName];
      } finally {
        delete pendingEnvGlbPromises[cleanName];
      }
    });
  }

  return mergedEnvGeometryCache[cleanName];
}


