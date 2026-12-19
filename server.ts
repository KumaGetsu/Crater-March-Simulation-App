import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { Worker } from 'node:worker_threads';
import { encode as msgpackEncode, decode as msgpackDecode } from '@msgpack/msgpack';
import { TikTokLiveConnection, WebcastEvent, ControlEvent } from 'tiktok-live-connector';
import {
  type GameState,
  initializeBoard,
  updateEcosystem,
  archivePackGroup,
  computeDinoOntogeneticSize,
  applyActionToSimulation,
  executeIntervention,
  dispatchSurvivalCharacterAction,
  type InterventionType,
  type TikTokBroadcastState,
  INITIAL_TIKTOK_BROADCAST_STATE,
  processIncomingTikTokEvent,
  createPaleoDataObject,
  findPaleoEntry,
  MutationSystem,
  CombatEngine,
  SkeletalLagHistoryBuffer,
  clampDinoToMaxSpeed,
  GRID_SIZE,
} from './serverSimDeps.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR_PATH = path.resolve(__dirname, '.data');
const SPONSOR_PROFILES_PATH = path.resolve(DATA_DIR_PATH, 'sponsor-profiles.json');
const LEGACY_SPONSOR_PROFILES_PATH = path.resolve(__dirname, 'sponsor_profiles.json');
const AUTHORITATIVE_SNAPSHOT_PATH = path.resolve(DATA_DIR_PATH, 'authoritative-world-state.json');
const SERVER_DIAGNOSTICS_LOG_PATH = path.resolve(DATA_DIR_PATH, 'server-diagnostics.log');

export const AUTHORIZED_HOST_EMAIL = 'midd.chris@gmail.com';
export const PUBLISHED_APP_URL =
  'https://ais-pre-i4njkevzzrkhok2yk67bge-4948711892.us-east1.run.app';
export const CANONICAL_SIM_ID = 'live_host';

export interface ServerDiagnosticEntry {
  id: string;
  timestamp: number;
  isoTime: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  phase: string;
  message: string;
  stack?: string;
  extra?: Record<string, any>;
}

const serverDiagnosticsRingBuffer: ServerDiagnosticEntry[] = [];
const MAX_SERVER_DIAGNOSTICS = 250;

function recordServerDiagnostic(
  phase: string,
  errOrMsg: any,
  level: 'INFO' | 'WARN' | 'ERROR' = 'ERROR',
  extra?: Record<string, any>
): ServerDiagnosticEntry {
  const now = Date.now();
  const isErr = errOrMsg instanceof Error || (errOrMsg && typeof errOrMsg === 'object' && 'message' in errOrMsg);
  const message = isErr ? String(errOrMsg.message || errOrMsg) : String(errOrMsg || 'Unknown diagnostic event');
  const stack = isErr && typeof errOrMsg.stack === 'string' ? errOrMsg.stack : undefined;
  const entry: ServerDiagnosticEntry = {
    id: `diag_${now}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now,
    isoTime: new Date(now).toISOString(),
    level,
    phase,
    message,
    stack,
    extra,
  };
  serverDiagnosticsRingBuffer.unshift(entry);
  if (serverDiagnosticsRingBuffer.length > MAX_SERVER_DIAGNOSTICS) {
    serverDiagnosticsRingBuffer.length = MAX_SERVER_DIAGNOSTICS;
  }
  const logLine = `[${entry.isoTime}] [${level}] [${phase}] ${message}${stack ? `\n${stack}` : ''}${extra ? ` | extra=${JSON.stringify(extra)}` : ''}\n`;
  if (level === 'ERROR') {
    console.error(logLine.trim());
  } else if (level === 'WARN') {
    console.warn(logLine.trim());
  } else {
    console.log(logLine.trim());
  }
  try {
    if (!fs.existsSync(DATA_DIR_PATH)) {
      fs.mkdirSync(DATA_DIR_PATH, { recursive: true });
    }
    fs.promises.appendFile(SERVER_DIAGNOSTICS_LOG_PATH, logLine, 'utf-8').catch(() => {});
  } catch {
    // ignore file append errors
  }
  return entry;
}

process.on('uncaughtException', (err) => {
  recordServerDiagnostic('process.uncaughtException', err, 'ERROR');
});

process.on('unhandledRejection', (reason) => {
  recordServerDiagnostic('process.unhandledRejection', reason, 'ERROR');
});

let sponsorProfilesMemoryCache: Record<string, any> | null = null;
let sponsorSaveTimer: ReturnType<typeof setTimeout> | null = null;
let worldSnapshotSaveTimer: ReturnType<typeof setTimeout> | null = null;
let isPersistingWorldToDisk = false;

function readSponsorProfilesStore(): Record<string, any> {
  if (sponsorProfilesMemoryCache) return sponsorProfilesMemoryCache;
  try {
    if (fs.existsSync(SPONSOR_PROFILES_PATH)) {
      sponsorProfilesMemoryCache = JSON.parse(fs.readFileSync(SPONSOR_PROFILES_PATH, 'utf-8')) || {};
      return sponsorProfilesMemoryCache!;
    }
    if (fs.existsSync(LEGACY_SPONSOR_PROFILES_PATH)) {
      sponsorProfilesMemoryCache = JSON.parse(fs.readFileSync(LEGACY_SPONSOR_PROFILES_PATH, 'utf-8')) || {};
      writeSponsorProfilesStore(sponsorProfilesMemoryCache!);
      return sponsorProfilesMemoryCache!;
    }
  } catch {
    // ignore
  }
  sponsorProfilesMemoryCache = {};
  return sponsorProfilesMemoryCache;
}

function flushSponsorProfilesToDisk(): void {
  if (!sponsorProfilesMemoryCache) return;
  try {
    if (!fs.existsSync(DATA_DIR_PATH)) {
      fs.mkdirSync(DATA_DIR_PATH, { recursive: true });
    }
    const tmpPath = `${SPONSOR_PROFILES_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(sponsorProfilesMemoryCache, null, 2), 'utf-8');
    fs.renameSync(tmpPath, SPONSOR_PROFILES_PATH);
  } catch {
    // ignore
  }
}

function writeSponsorProfilesStore(store: Record<string, any>): void {
  sponsorProfilesMemoryCache = store;
  if (sponsorSaveTimer) clearTimeout(sponsorSaveTimer);
  sponsorSaveTimer = setTimeout(() => {
    sponsorSaveTimer = null;
    flushSponsorProfilesToDisk();
  }, 250);
}

export interface TikTokLiveEvent {
  id: string;
  type:
    | 'gift'
    | 'follow'
    | 'like'
    | 'chat'
    | 'share'
    | 'member'
    | 'subscribe'
    | 'emote'
    | 'envelope'
    | 'question'
    | 'pk_battle'
    | 'status'
    | 'sponsor_action';
  username: string;
  nickname: string;
  avatarUrl?: string;
  giftName?: string;
  giftId?: number;
  diamondCount?: number;
  repeatCount?: number;
  likeCount?: number;
  totalLikes?: number;
  comment?: string;
  emoteName?: string;
  questionText?: string;
  battleDetails?: any;
  sponsorAction?: any;
  status?: {
    connected: boolean;
    username: string;
    roomId?: string;
    viewerCount: number;
    connectionMode: 'direct' | 'webhook' | 'disconnected';
    error?: string;
  };
  timestamp: number;
}

interface StreamStatus {
  connected: boolean;
  username: string;
  roomId?: string;
  viewerCount: number;
  connectionMode: 'direct' | 'webhook' | 'disconnected';
  error?: string;
  publishedUrl?: string;
  authorizedHostEmail?: string;
}

let activeTikTokConnection: any = null;
let streamStatus: StreamStatus = {
  connected: false,
  username: '',
  roomId: undefined,
  viewerCount: 0,
  connectionMode: 'disconnected',
  publishedUrl: PUBLISHED_APP_URL,
  authorizedHostEmail: AUTHORIZED_HOST_EMAIL,
};

const sseClients = new Set<express.Response>();
const sseClientMeta = new Map<
  express.Response,
  { role: 'host' | 'controller' | 'viewer'; connectedAt: number }
>();
const wsClients = new Set<WebSocket>();
interface WsClientMeta {
  role: 'host' | 'controller' | 'viewer';
  handle?: string;
  dinoId?: string;
  lowDataMode?: boolean;
  prefersJson?: boolean;
  knownDinoMeta?: Map<string, string>;
  knownRemoteDinoState?: Map<string, string>;
  knownDeceasedIds?: Set<string>;
  knownNestSigs?: Map<string, string>;
  knownTreeSigs?: Map<string, string>;
  knownEggSigs?: Map<string, string>;
  knownPreySigs?: Map<string, string>;
  knownTileSigs?: Map<string, string>;
  sentEffectIds?: Set<string>;
  lastResetId?: number;
  connectedAt: number;
  lastSeenMs: number;
}
const wsClientMeta = new Map<WebSocket, WsClientMeta>();
let onSseClientConnectedHook: ((role: 'host' | 'controller' | 'viewer') => void) | null = null;
let filterMessageForClientHook:
  | ((
      message: Record<string, any>,
      meta: WsClientMeta
    ) => Record<string, any> | '__SKIP__' | null)
  | null = null;
const recentBroadcastEvents: TikTokLiveEvent[] = [];
const activeStreamViewers = new Map<
  string,
  { handle: string; displayName: string; avatarUrl?: string; lastSeen: number }
>();

function makeEventId(prefix = 'tt'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
}

function formatHandle(raw?: string): string {
  if (!raw || !raw.trim()) return '@tiktok_viewer';
  const cleaned = raw.trim().replace(/^@+/, '');
  return `@${cleaned}`;
}

function recordStreamViewerActivity(handleRaw?: string, nicknameRaw?: string, avatarUrl?: string) {
  const displayHandle = formatHandle(handleRaw || nicknameRaw);
  const normHandle = displayHandle.toLowerCase();
  if (normHandle === '@tiktok_viewer' || normHandle === '@system') return displayHandle;
  const displayName = (nicknameRaw || displayHandle.replace(/^@/, '')).trim();
  const now = Date.now();
  activeStreamViewers.set(normHandle, {
    handle: displayHandle,
    displayName,
    avatarUrl,
    lastSeen: now,
  });
  if (activeStreamViewers.size > 120) {
    const oldestKey = activeStreamViewers.keys().next().value;
    if (oldestKey) activeStreamViewers.delete(oldestKey);
  }
  const store = readSponsorProfilesStore();
  if (!store[normHandle]) {
    store[normHandle] = {
      handle: normHandle,
      displayHandle,
      displayName,
      avatarUrl,
      currentStreak: 1,
      bestStreak: 1,
      extractionStreak: 0,
      bestExtractionStreak: 0,
      sessionStreak: 1,
      expMultiplier: 1.05,
      streakGrowthMultiplier: 1.05,
      lastLoginDate: new Date().toISOString().slice(0, 10),
      totalLogins: 1,
      totalDnaShards: 6,
      totalExtractions: 0,
      savedDinos: [],
      updatedAt: now,
    };
    writeSponsorProfilesStore(store);
  } else if (avatarUrl && !store[normHandle].avatarUrl) {
    store[normHandle].avatarUrl = avatarUrl;
    writeSponsorProfilesStore(store);
  }
  return displayHandle;
}

function parseCookies(req: express.Request): Record<string, string> {
  const raw = req.headers.cookie || '';
  const out: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      out[k] = v;
    }
  }
  return out;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let onAuthoritativeTikTokEvent: ((event: TikTokLiveEvent) => void) | null = null;

function safeBroadcastJsonStringify(obj: any, contextPhase: string): string | null {
  try {
    return JSON.stringify(obj);
  } catch (err) {
    recordServerDiagnostic(contextPhase, err, 'ERROR', { fallback: 'circular_safe_replacer' });
    try {
      const seen = new WeakSet();
      return JSON.stringify(obj, (key, val) => {
        if (
          key === 'exploredGrid' ||
          key === 'currentSenses' ||
          key === 'paleoData' ||
          key === 'paleoEntry' ||
          key === 'mutationLog' ||
          key === 'matriarchMemoryPool' ||
          key === 'targetFood' ||
          key === 'brain'
        ) {
          return undefined;
        }
        if (val && typeof val === 'object') {
          if (seen.has(val)) return undefined;
          seen.add(val);
        }
        return val;
      });
    } catch (innerErr) {
      recordServerDiagnostic(`${contextPhase}.fallbackFailed`, innerErr, 'ERROR');
      return null;
    }
  }
}

// --- Server Upstream Network Bandwidth Telemetry Counters (Server -> Clients) ---
let diagUpstreamBytesInWindow = 0;
let diagUpstreamPacketsInWindow = 0;
let diagCharUpstreamBytesInWindow = 0;
let diagFoodUpstreamBytesInWindow = 0;
let totalServerUpstreamBytes = 0;

function recordOutboundPacketTelemetry(byteLen: number, messageType?: string) {
  if (byteLen <= 0) return;
  diagUpstreamBytesInWindow += byteLen;
  diagUpstreamPacketsInWindow += 1;
  totalServerUpstreamBytes += byteLen;
  if (messageType === 'sim_tick_characters') {
    diagCharUpstreamBytesInWindow += byteLen;
  } else if (messageType === 'sim_tick_food' || messageType === 'sim_tick_critters') {
    diagFoodUpstreamBytesInWindow += byteLen;
  }
}

function broadcastTikTokEvent(event: TikTokLiveEvent) {
  if (onAuthoritativeTikTokEvent) {
    try {
      onAuthoritativeTikTokEvent(event);
    } catch (err) {
      recordServerDiagnostic('broadcastTikTokEvent.onAuthoritativeTikTokEvent', err, 'ERROR', {
        eventType: event?.type,
      });
    }
  }
  if (event.type !== 'status') {
    recentBroadcastEvents.push(event);
    const cutoff = Date.now() - 8000;
    while (recentBroadcastEvents.length > 0 && recentBroadcastEvents[0].timestamp < cutoff) {
      recentBroadcastEvents.shift();
    }
    if (recentBroadcastEvents.length > 80) {
      recentBroadcastEvents.splice(0, recentBroadcastEvents.length - 80);
    }
  }
  const rawJson = safeBroadcastJsonStringify(event, 'broadcastTikTokEvent');
  if (!rawJson) return;
  const jsonByteLen = Buffer.byteLength(rawJson, 'utf8');
  for (const ws of wsClients) {
    if (ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(rawJson);
        recordOutboundPacketTelemetry(jsonByteLen, event?.type);
      } catch {
        wsClients.delete(ws);
        wsClientMeta.delete(ws);
      }
    } else if (ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
      wsClients.delete(ws);
      wsClientMeta.delete(ws);
    }
  }
  if (sseClients.size > 0) {
    const payload = `data: ${rawJson}\n\n`;
    const sseByteLen = Buffer.byteLength(payload, 'utf8');
    for (const client of sseClients) {
      try {
        client.write(payload);
        recordOutboundPacketTelemetry(sseByteLen, event?.type);
      } catch {
        sseClients.delete(client);
        sseClientMeta.delete(client);
      }
    }
  }
}

function safeEncodeMsgpack(obj: any, contextPhase: string): Uint8Array | null {
  try {
    return msgpackEncode(obj);
  } catch (err) {
    recordServerDiagnostic(contextPhase, err, 'WARN', { fallback: 'json_then_msgpack' });
    const rawJson = safeBroadcastJsonStringify(obj, `${contextPhase}.jsonFallback`);
    if (!rawJson) return null;
    try {
      return msgpackEncode(JSON.parse(rawJson));
    } catch {
      return null;
    }
  }
}

function sendWsPayload(ws: WebSocket, obj: any, meta?: WsClientMeta, prebuiltBin?: Uint8Array | null, prebuiltJson?: string | null) {
  if (ws.readyState !== WebSocket.OPEN) return;
  const msgType = typeof obj?.type === 'string' ? obj.type : undefined;
  if (meta?.prefersJson) {
    const jsonStr = prebuiltJson ?? safeBroadcastJsonStringify(obj, 'sendWsPayload.json');
    if (jsonStr) {
      ws.send(jsonStr);
      recordOutboundPacketTelemetry(Buffer.byteLength(jsonStr, 'utf8'), msgType);
    }
    return;
  }
  const bin = prebuiltBin ?? safeEncodeMsgpack(obj, 'sendWsPayload.msgpack');
  if (bin) {
    ws.send(bin);
    recordOutboundPacketTelemetry(bin.byteLength, msgType);
    return;
  }
  const fallbackJson = prebuiltJson ?? safeBroadcastJsonStringify(obj, 'sendWsPayload.fallback');
  if (fallbackJson) {
    ws.send(fallbackJson);
    recordOutboundPacketTelemetry(Buffer.byteLength(fallbackJson, 'utf8'), msgType);
  }
}

function broadcastDirectSse(message: Record<string, any>) {
  if (wsClients.size === 0 && sseClients.size === 0) return;
  const isHighFreqTick =
    message.type === 'sim_tick_characters' ||
    message.type === 'sim_tick_food' ||
    message.type === 'sim_tick_critters';

  let sharedBin: Uint8Array | null | undefined;
  let sharedJson: string | null | undefined;
  const getSharedBin = () => {
    if (sharedBin === undefined) {
      sharedBin = safeEncodeMsgpack(message, `broadcastDirectSse.msgpack.${message?.type || 'unknown'}`);
    }
    return sharedBin;
  };
  const getSharedJson = () => {
    if (sharedJson === undefined) {
      sharedJson = safeBroadcastJsonStringify(message, `broadcastDirectSse.json.${message?.type || 'unknown'}`);
    }
    return sharedJson;
  };

  // Broadcast to all connected WebSocket clients (with View-Cone AOI culling + Binary MessagePack for Live Controllers & Viewers)
  for (const ws of wsClients) {
    if (ws.readyState === WebSocket.OPEN) {
      if (isHighFreqTick && ws.bufferedAmount > 98304) {
        continue;
      }
      try {
        const meta = wsClientMeta.get(ws);
        if (isHighFreqTick && filterMessageForClientHook && meta) {
          const culledObj = filterMessageForClientHook(message, meta);
          if (culledObj === '__SKIP__') continue;
          if (culledObj) {
            sendWsPayload(ws, culledObj, meta);
          } else {
            sendWsPayload(ws, message, meta, getSharedBin(), getSharedJson());
          }
        } else {
          sendWsPayload(ws, message, meta, getSharedBin(), getSharedJson());
        }
      } catch {
        wsClients.delete(ws);
        wsClientMeta.delete(ws);
      }
    } else if (ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
      wsClients.delete(ws);
      wsClientMeta.delete(ws);
    }
  }
  if (sseClients.size > 0) {
    const rawJson = getSharedJson();
    if (!rawJson) return;
    const payload = `data: ${rawJson}\n\n`;
    const sseByteLen = Buffer.byteLength(payload, 'utf8');
    const msgType = typeof message?.type === 'string' ? message.type : undefined;
    for (const client of sseClients) {
      try {
        if (client.writableEnded || client.destroyed) {
          sseClients.delete(client);
          sseClientMeta.delete(client);
          continue;
        }
        client.write(payload);
        recordOutboundPacketTelemetry(sseByteLen, msgType);
      } catch {
        sseClients.delete(client);
        sseClientMeta.delete(client);
      }
    }
  }
}

function broadcastStatus() {
  broadcastTikTokEvent({
    id: makeEventId('status'),
    type: 'status',
    username: streamStatus.username || '@system',
    nickname: 'System',
    status: { ...streamStatus },
    timestamp: Date.now(),
  });
}

function cleanupTikTokConnection() {
  if (activeTikTokConnection) {
    try {
      activeTikTokConnection.disconnect();
    } catch {
      // ignore disconnect errors
    }
    activeTikTokConnection = null;
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '50mb' }));

  // --- Real-Time SSE Stream for TikTok LIVE Events & Authoritative Tiered Ticks ---
  app.get('/api/tiktok/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const rawRole = String(req.query.role || 'viewer').toLowerCase();
    const role: 'host' | 'controller' | 'viewer' =
      rawRole === 'host' ? 'host' : rawRole === 'controller' ? 'controller' : 'viewer';

    sseClients.add(res);
    sseClientMeta.set(res, { role, connectedAt: Date.now() });
    if (onSseClientConnectedHook) {
      try {
        onSseClientConnectedHook(role);
      } catch {
        // ignore
      }
    }

    // Immediately push current status to newly connected browser client
    const initialStatusEvent: TikTokLiveEvent = {
      id: makeEventId('init'),
      type: 'status',
      username: streamStatus.username || '@system',
      nickname: 'System',
      status: { ...streamStatus },
      timestamp: Date.now(),
    };
    res.write(`data: ${JSON.stringify(initialStatusEvent)}\n\n`);

    const heartbeat = setInterval(() => {
      try {
        res.write(': heartbeat\n\n');
      } catch {
        clearInterval(heartbeat);
        sseClients.delete(res);
        sseClientMeta.delete(res);
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
      sseClientMeta.delete(res);
    });
  });

  // --- Get Current TikTok Connection Status ---
  app.get('/api/tiktok/status', (_req, res) => {
    res.json({
      ...streamStatus,
      publishedUrl: PUBLISHED_APP_URL,
      authorizedHostEmail: AUTHORIZED_HOST_EMAIL,
      activeViewersCount: activeStreamViewers.size,
    });
  });

  // --- TikTok OAuth & Verified Account Session Endpoints ---
  app.get('/api/tiktok/auth/session', (req, res) => {
    const cookies = parseCookies(req);
    const cookieHandle = cookies['tt_sponsor_handle'];
    const cookieToken = cookies['tt_sponsor_token'];
    const headerToken = String(req.headers['x-tiktok-session-token'] || req.query.token || '').trim();
    const activeToken = headerToken || cookieToken || '';

    const store = readSponsorProfilesStore();
    const recentViewers = Array.from(activeStreamViewers.values())
      .sort((a, b) => b.lastSeen - a.lastSeen)
      .slice(0, 15);

    let verifiedProfile: any = null;
    if (activeToken) {
      for (const prof of Object.values(store)) {
        if (prof && prof.tiktokVerified && prof.sessionToken === activeToken) {
          verifiedProfile = prof;
          break;
        }
      }
    }

    if (!verifiedProfile && cookieHandle && cookieToken) {
      const displayHandle = formatHandle(cookieHandle);
      const normHandle = displayHandle.toLowerCase();
      const candidate = store[normHandle];
      if (candidate && candidate.tiktokVerified && candidate.sessionToken === cookieToken) {
        verifiedProfile = candidate;
      }
    }

    if (verifiedProfile) {
      const displayHandle = formatHandle(verifiedProfile.displayHandle || verifiedProfile.handle);
      res.json({
        authenticated: true,
        verified: true,
        sessionToken: verifiedProfile.sessionToken,
        handle: displayHandle,
        displayName: verifiedProfile.displayName || displayHandle.replace(/^@/, ''),
        avatarUrl: verifiedProfile.avatarUrl,
        profile: verifiedProfile,
        streamConnected: streamStatus.connected,
        streamUsername: streamStatus.username || null,
        activeViewers: recentViewers,
      });
      return;
    }

    res.json({
      authenticated: false,
      verified: false,
      streamConnected: streamStatus.connected,
      streamUsername: streamStatus.username || null,
      activeViewers: recentViewers,
    });
  });

  app.get('/api/tiktok/auth/url', (req, res) => {
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'localhost:3000';
    const baseOrigin = host.includes('localhost') ? PUBLISHED_APP_URL : `${proto}://${host}`;
    const redirectUri = `${baseOrigin}/auth/tiktok/callback`;
    const preferredHandle = String(req.query.handle || '').trim();
    const clientKey = (process.env.TIKTOK_CLIENT_KEY || '').trim();

    if (clientKey) {
      const state = Buffer.from(
        JSON.stringify({ ts: Date.now(), handle: preferredHandle })
      ).toString('base64url');
      const params = new URLSearchParams({
        client_key: clientKey,
        scope: 'user.info.basic,user.info.profile',
        response_type: 'code',
        redirect_uri: redirectUri,
        state,
      });
      res.json({
        url: `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`,
        mode: 'tiktok_oauth_v2',
        redirectUri,
      });
      return;
    }

    const qs = preferredHandle ? `?handle=${encodeURIComponent(preferredHandle)}` : '';
    res.json({
      url: `/auth/tiktok/authorize${qs}`,
      mode: 'tiktok_oauth_consent',
      redirectUri,
    });
  });

  app.post('/api/tiktok/auth/logout', (req, res) => {
    const cookies = parseCookies(req);
    const cookieToken = cookies['tt_sponsor_token'];
    const headerToken = String(req.headers['x-tiktok-session-token'] || req.body?.token || '').trim();
    const activeToken = headerToken || cookieToken || '';
    if (activeToken) {
      const store = readSponsorProfilesStore();
      for (const prof of Object.values(store)) {
        if (prof && prof.sessionToken === activeToken) {
          prof.tiktokVerified = false;
          prof.sessionToken = undefined;
        }
      }
      writeSponsorProfilesStore(store);
    }
    res.setHeader('Set-Cookie', [
      'tt_sponsor_handle=; Path=/; Max-Age=0; SameSite=None; Secure; HttpOnly',
      'tt_sponsor_token=; Path=/; Max-Age=0; SameSite=None; Secure; HttpOnly',
    ]);
    res.json({ success: true });
  });

  // Official-Style TikTok OAuth Consent Screen (Used when TIKTOK_CLIENT_KEY is not yet configured in Secrets)
  app.get('/auth/tiktok/authorize', (req, res) => {
    const prefilled = String(req.query.handle || '').trim().replace(/^@+/, '');
    const recentViewers = Array.from(activeStreamViewers.values())
      .sort((a, b) => b.lastSeen - a.lastSeen)
      .slice(0, 12);
    const store = readSponsorProfilesStore();
    const knownProfiles = Object.values(store)
      .filter((p: any) => p && p.displayHandle && p.displayHandle !== '@sponsor')
      .sort((a: any, b: any) => (b.updatedAt || 0) - (a.updatedAt || 0))
      .slice(0, 8);

    const viewerButtonsHtml =
      recentViewers.length > 0
        ? `<div style="margin-bottom:16px;">
            <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#25f4ee;margin-bottom:8px;">
              Active in Live Stream (${escapeHtml(streamStatus.username || 'LIVE')}) — Select Your TikTok Account:
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px;">
              ${recentViewers
                .map(
                  (v) =>
                    `<a href="/auth/tiktok/callback?handle=${encodeURIComponent(v.handle)}&oauth_consent=1" style="display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border-radius:10px;background:rgba(37,244,238,0.12);border:1px solid rgba(37,244,238,0.45);color:#f8fafc;text-decoration:none;font-size:13px;font-weight:700;">
                      <span>🎵</span>
                      <span>${escapeHtml(v.handle)}</span>
                    </a>`
                )
                .join('')}
            </div>
          </div>`
        : knownProfiles.length > 0
          ? `<div style="margin-bottom:16px;">
              <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.08em;color:#94a3b8;margin-bottom:8px;">
                Previously Linked TikTok Accounts:
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:8px;">
                ${knownProfiles
                  .map(
                    (p: any) =>
                      `<a href="/auth/tiktok/callback?handle=${encodeURIComponent(p.displayHandle || p.handle)}&oauth_consent=1" style="display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border-radius:10px;background:rgba(254,44,85,0.14);border:1px solid rgba(254,44,85,0.45);color:#f8fafc;text-decoration:none;font-size:13px;font-weight:700;">
                        <span>🦖</span>
                        <span>${escapeHtml(p.displayHandle || p.handle)}</span>
                      </a>`
                  )
                  .join('')}
              </div>
            </div>`
          : '';

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>Authorize TikTok — Crater March</title>
  <style>
    * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body {
      margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
      background: radial-gradient(circle at top, #121629 0%, #05070e 75%); color: #f8fafc; padding: 16px;
    }
    .card {
      width: 100%; max-width: 430px; background: rgba(15, 23, 42, 0.97);
      border: 1px solid rgba(255, 255, 255, 0.14); border-radius: 22px; padding: 26px;
      box-shadow: 0 24px 65px rgba(0,0,0,0.75);
    }
    .header { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; }
    .tt-logo {
      width: 44px; height: 44px; border-radius: 12px; background: #000000;
      border: 1px solid rgba(255,255,255,0.2); display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    .badge {
      display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px;
      background: rgba(254, 44, 85, 0.16); border: 1px solid rgba(254, 44, 85, 0.4);
      color: #ff6b8b; font-size: 10.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em;
    }
    h1 { font-size: 19px; font-weight: 900; margin: 4px 0 0; color: #ffffff; }
    p { font-size: 13px; color: #94a3b8; margin: 0 0 16px; line-height: 1.45; }
    .perms {
      background: rgba(2, 6, 23, 0.75); border: 1px solid rgba(255,255,255,0.08);
      border-radius: 14px; padding: 12px 14px; margin-bottom: 16px; font-size: 12px; color: #cbd5e1;
    }
    .perms div { display: flex; align-items: center; gap: 8px; margin: 5px 0; }
    .dot { width: 6px; height: 6px; border-radius: 999px; background: #25f4ee; flex-shrink: 0; }
    label { display: block; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: #94a3b8; margin-bottom: 6px; }
    input {
      width: 100%; padding: 13px 14px; border-radius: 12px; border: 1px solid #334155;
      background: #020617; color: #ffffff; font-size: 15px; font-weight: 700; margin-bottom: 14px; outline: none;
    }
    input:focus { border-color: #25f4ee; box-shadow: 0 0 0 2px rgba(37, 244, 238, 0.2); }
    button {
      width: 100%; padding: 14px; border-radius: 12px; border: none; cursor: pointer;
      background: #fe2c55; color: #ffffff; font-size: 14px; font-weight: 900;
      text-transform: uppercase; letter-spacing: 0.06em; display: flex; align-items: center; justify-content: center; gap: 8px;
      box-shadow: 0 8px 25px rgba(254, 44, 85, 0.35);
    }
    button:hover { background: #e0244a; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div class="tt-logo">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1Z" fill="#ffffff"/>
        </svg>
      </div>
      <div>
        <div class="badge">TikTok Login Kit</div>
        <h1>Authorize Crater March</h1>
      </div>
    </div>
    <p>Link your TikTok account to save your Dinosaur DNA Roster, Extraction Streaks, and Live Stream Gifts on the authoritative Crater March server.</p>
    <div class="perms">
      <div><span class="dot"></span><span>Read your public TikTok @username &amp; display profile</span></div>
      <div><span class="dot"></span><span>Save &amp; auto-load your Crater March dinosaurs on the server</span></div>
      <div><span class="dot"></span><span>Sync your Live Stream Gifts, Likes &amp; Commands to your character</span></div>
    </div>
    ${viewerButtonsHtml}
    <form action="/auth/tiktok/callback" method="GET">
      <input type="hidden" name="oauth_consent" value="1" />
      <label for="tt_handle_input">TikTok Account (@username)</label>
      <input id="tt_handle_input" type="text" name="handle" value="${escapeHtml(prefilled)}" placeholder="@your_tiktok_username" required autocomplete="username" autofocus />
      <button type="submit">
        <span>Authorize &amp; Link TikTok Account</span>
      </button>
    </form>
  </div>
</body>
</html>`);
  });

  app.get(['/auth/tiktok/callback', '/auth/tiktok/callback/'], async (req, res) => {
    try {
      let rawHandle = String(req.query.handle || '').trim();
      let displayName = '';
      let avatarUrl = '';
      let openId = '';

      const code = String(req.query.code || '').trim();
      const clientKey = (process.env.TIKTOK_CLIENT_KEY || '').trim();
      const clientSecret = (process.env.TIKTOK_CLIENT_SECRET || '').trim();

      if (code && clientKey && clientSecret) {
        try {
          const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
          const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || 'localhost:3000';
          const baseOrigin = host.includes('localhost') ? PUBLISHED_APP_URL : `${proto}://${host}`;
          const redirectUri = `${baseOrigin}/auth/tiktok/callback`;

          const tokenResp = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              client_key: clientKey,
              client_secret: clientSecret,
              code,
              grant_type: 'authorization_code',
              redirect_uri: redirectUri,
            }).toString(),
          });
          const tokenData: any = await tokenResp.json();
          const accessToken = tokenData?.access_token;
          openId = tokenData?.open_id || '';
          if (accessToken) {
            const userResp = await fetch(
              'https://open.tiktokapis.com/v2/user/info/?fields=open_id,union_id,avatar_url,display_name,username',
              {
                headers: { Authorization: `Bearer ${accessToken}` },
              }
            );
            const userData: any = await userResp.json();
            const u = userData?.data?.user;
            if (u) {
              rawHandle = u.username || u.display_name || u.open_id || rawHandle;
              displayName = u.display_name || u.username || '';
              avatarUrl = u.avatar_url || '';
              openId = u.open_id || openId;
            }
          }
        } catch {
          // fallback if token exchange fails
        }
      }

      if (!rawHandle) {
        rawHandle = `tiktok_${Math.random().toString(36).slice(2, 7)}`;
      }

      const displayHandle = recordStreamViewerActivity(rawHandle, displayName || rawHandle, avatarUrl || undefined);
      const normHandle = displayHandle.toLowerCase();
      const store = readSponsorProfilesStore();
      const sessionToken = `tt_ver_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

      const profile = store[normHandle] || {
        handle: normHandle,
        displayHandle,
        displayName: displayName || displayHandle.replace(/^@/, ''),
        avatarUrl: avatarUrl || undefined,
        currentStreak: 1,
        bestStreak: 1,
        extractionStreak: 0,
        bestExtractionStreak: 0,
        sessionStreak: 1,
        expMultiplier: 1.05,
        streakGrowthMultiplier: 1.05,
        totalDnaShards: 6,
        totalExtractions: 0,
        savedDinos: [],
        updatedAt: Date.now(),
      };
      profile.displayHandle = displayHandle;
      if (displayName) profile.displayName = displayName;
      if (avatarUrl) profile.avatarUrl = avatarUrl;
      if (openId) profile.openId = openId;
      profile.tiktokVerified = true;
      profile.sessionToken = sessionToken;
      profile.updatedAt = Date.now();
      store[normHandle] = profile;
      writeSponsorProfilesStore(store);

      res.setHeader('Set-Cookie', [
        `tt_sponsor_handle=${encodeURIComponent(displayHandle)}; Path=/; Max-Age=2592000; SameSite=None; Secure; HttpOnly`,
        `tt_sponsor_token=${encodeURIComponent(sessionToken)}; Path=/; Max-Age=2592000; SameSite=None; Secure; HttpOnly`,
      ]);

      const payloadJson = JSON.stringify({
        type: 'TIKTOK_OAUTH_SUCCESS',
        verified: true,
        sessionToken,
        handle: displayHandle,
        displayName: profile.displayName || displayHandle.replace(/^@/, ''),
        avatarUrl: profile.avatarUrl || avatarUrl || undefined,
        profile,
      });

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(`<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><title>TikTok Account Linked</title></head>
<body style="background:#090d16;color:#f8fafc;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
  <script>
    (function() {
      var msg = ${payloadJson};
      try {
        localStorage.setItem('crater_tiktok_session_token', msg.sessionToken);
        localStorage.setItem('crater_active_sponsor_handle', msg.handle.toLowerCase());
        localStorage.setItem('crater_active_sponsor_display_handle', msg.handle);
        localStorage.setItem('tiktok_supporter_name', msg.handle);
      } catch (e) {}
      if (window.opener && !window.opener.closed) {
        window.opener.postMessage(msg, '*');
        window.close();
      } else {
        window.location.replace('/?join=1&sim=${CANONICAL_SIM_ID}&tt_handle=' + encodeURIComponent(msg.handle) + '&tt_token=' + encodeURIComponent(msg.sessionToken));
      }
    })();
  </script>
  <div style="text-align:center;">
    <p style="font-weight:800;color:#25f4ee;">TikTok Linked as ${escapeHtml(displayHandle)}!</p>
    <p style="font-size:12px;color:#94a3b8;">Returning to Crater March...</p>
  </div>
</body>
</html>`);
    } catch (err: any) {
      res.status(500).send(`TikTok authentication error: ${escapeHtml(err?.message || 'Unknown error')}`);
    }
  });

  // --- Connect Directly to a TikTok LIVE Room by @username ---
  app.post('/api/tiktok/connect', async (req, res) => {
    const rawUsername = String(req.body?.username || '').trim().replace(/^@+/, '');
    if (!rawUsername) {
      res.status(400).json({ error: 'Please provide a valid TikTok username.' });
      return;
    }

    cleanupTikTokConnection();

    streamStatus = {
      connected: false,
      username: `@${rawUsername}`,
      roomId: undefined,
      viewerCount: 0,
      connectionMode: 'direct',
      error: undefined,
      publishedUrl: PUBLISHED_APP_URL,
      authorizedHostEmail: AUTHORIZED_HOST_EMAIL,
    };
    broadcastStatus();

    try {
      const signApiKey = (process.env.TIKTOK_SIGN_API_KEY || '').trim();
      const tiktokLive = new TikTokLiveConnection(rawUsername, {
        processInitialData: true,
        enableExtendedGiftInfo: true,
        ...(signApiKey ? { signApiKey } : {}),
      });

      activeTikTokConnection = tiktokLive;

      const state: any = await tiktokLive.connect();

      streamStatus = {
        connected: true,
        username: `@${rawUsername}`,
        roomId: state?.roomId ? String(state.roomId) : undefined,
        viewerCount: Number(state?.viewerCount || state?.roomInfo?.user_count || 0),
        connectionMode: 'direct',
        error: undefined,
        publishedUrl: PUBLISHED_APP_URL,
        authorizedHostEmail: AUTHORIZED_HOST_EMAIL,
      };
      broadcastStatus();

      // 1. Live Chat Comments & Commands
      tiktokLive.on(WebcastEvent.CHAT, (data: any) => {
        const nick = data?.user?.nickname || data?.nickname || '';
        const avatar = data?.user?.profilePictureUrl || data?.profilePictureUrl;
        const handle = recordStreamViewerActivity(
          data?.user?.uniqueId || data?.uniqueId || nick,
          nick,
          avatar
        );
        broadcastTikTokEvent({
          id: makeEventId('chat'),
          type: 'chat',
          username: handle,
          nickname: nick || handle,
          avatarUrl: avatar,
          comment: String(data?.comment || ''),
          timestamp: Date.now(),
        });
      });

      // 2. Live Gifts
      tiktokLive.on(WebcastEvent.GIFT, (data: any) => {
        if (data?.giftType === 1 && !data?.repeatEnd) {
          return;
        }
        const nick = data?.user?.nickname || data?.nickname || '';
        const avatar = data?.user?.profilePictureUrl || data?.profilePictureUrl;
        const handle = recordStreamViewerActivity(
          data?.user?.uniqueId || data?.uniqueId || nick,
          nick,
          avatar
        );
        broadcastTikTokEvent({
          id: makeEventId('gift'),
          type: 'gift',
          username: handle,
          nickname: nick || handle,
          avatarUrl: avatar,
          giftName: data?.giftDetails?.giftName || data?.giftName || data?.extendedGiftInfo?.name || 'TikTok Gift',
          giftId: Number(data?.giftId || 0),
          diamondCount: Math.max(1, Number(data?.giftDetails?.diamondCount || data?.diamondCount || 1)),
          repeatCount: Math.max(1, Number(data?.repeatCount || 1)),
          timestamp: Date.now(),
        });
      });

      // 3. Live Likes
      tiktokLive.on(WebcastEvent.LIKE, (data: any) => {
        const nick = data?.user?.nickname || data?.nickname || '';
        const avatar = data?.user?.profilePictureUrl || data?.profilePictureUrl;
        const handle = recordStreamViewerActivity(
          data?.user?.uniqueId || data?.uniqueId || nick,
          nick,
          avatar
        );
        broadcastTikTokEvent({
          id: makeEventId('like'),
          type: 'like',
          username: handle,
          nickname: nick || handle,
          avatarUrl: avatar,
          likeCount: Math.max(1, Number(data?.likeCount || 15)),
          totalLikes: Number(data?.totalLikeCount || 0),
          timestamp: Date.now(),
        });
      });

      // 4. Follows & Shares
      tiktokLive.on(WebcastEvent.FOLLOW, (data: any) => {
        const nick = data?.user?.nickname || data?.nickname || '';
        const avatar = data?.user?.profilePictureUrl || data?.profilePictureUrl;
        const handle = recordStreamViewerActivity(
          data?.user?.uniqueId || data?.uniqueId || nick,
          nick,
          avatar
        );
        broadcastTikTokEvent({
          id: makeEventId('follow'),
          type: 'follow',
          username: handle,
          nickname: nick || handle,
          avatarUrl: avatar,
          timestamp: Date.now(),
        });
      });

      tiktokLive.on(WebcastEvent.SHARE, (data: any) => {
        const nick = data?.user?.nickname || data?.nickname || '';
        const avatar = data?.user?.profilePictureUrl || data?.profilePictureUrl;
        const handle = recordStreamViewerActivity(
          data?.user?.uniqueId || data?.uniqueId || nick,
          nick,
          avatar
        );
        broadcastTikTokEvent({
          id: makeEventId('share'),
          type: 'share',
          username: handle,
          nickname: nick || handle,
          avatarUrl: avatar,
          timestamp: Date.now(),
        });
      });

      // 5. Member Join (Viewer enters the LIVE stream)
      if (WebcastEvent.MEMBER) {
        tiktokLive.on(WebcastEvent.MEMBER, (data: any) => {
          const nick = data?.user?.nickname || data?.nickname || '';
          const avatar = data?.user?.profilePictureUrl || data?.profilePictureUrl;
          const handle = recordStreamViewerActivity(
            data?.user?.uniqueId || data?.uniqueId || nick,
            nick,
            avatar
          );
          broadcastTikTokEvent({
            id: makeEventId('member'),
            type: 'member',
            username: handle,
            nickname: nick || handle,
            avatarUrl: avatar,
            timestamp: Date.now(),
          });
        });
      }

      // 6. Super Fan / Subscription
      const subEventName = (WebcastEvent as any).SUPER_FAN || (WebcastEvent as any).SUBSCRIBE;
      if (subEventName) {
        tiktokLive.on(subEventName, (data: any) => {
          const nick = data?.user?.nickname || data?.nickname || '';
          const avatar = data?.user?.profilePictureUrl || data?.profilePictureUrl;
          const handle = recordStreamViewerActivity(
            data?.user?.uniqueId || data?.uniqueId || nick,
            nick,
            avatar
          );
          broadcastTikTokEvent({
            id: makeEventId('sub'),
            type: 'subscribe',
            username: handle,
            nickname: nick || handle,
            avatarUrl: avatar,
            timestamp: Date.now(),
          });
        });
      }

      // 7. Subscriber Emotes
      if (WebcastEvent.EMOTE) {
        tiktokLive.on(WebcastEvent.EMOTE, (data: any) => {
          const nick = data?.user?.nickname || data?.nickname || '';
          const avatar = data?.user?.profilePictureUrl || data?.profilePictureUrl;
          const handle = recordStreamViewerActivity(
            data?.user?.uniqueId || data?.uniqueId || nick,
            nick,
            avatar
          );
          broadcastTikTokEvent({
            id: makeEventId('emote'),
            type: 'emote',
            username: handle,
            nickname: nick || handle,
            avatarUrl: avatar,
            emoteName: data?.emote?.emoteId ? `Emote #${data.emote.emoteId}` : 'Subscriber Emote',
            timestamp: Date.now(),
          });
        });
      }

      // 8. Treasure Chest / Envelope Drop
      if (WebcastEvent.ENVELOPE) {
        tiktokLive.on(WebcastEvent.ENVELOPE, (data: any) => {
          const nick = data?.user?.nickname || data?.nickname || 'Treasure Chest';
          const avatar = data?.user?.profilePictureUrl || data?.profilePictureUrl;
          const handle = recordStreamViewerActivity(
            data?.user?.uniqueId || data?.uniqueId || nick,
            nick,
            avatar
          );
          broadcastTikTokEvent({
            id: makeEventId('env'),
            type: 'envelope',
            username: handle,
            nickname: nick || handle,
            avatarUrl: avatar,
            diamondCount: Math.max(10, Number(data?.coins || data?.diamondCount || 25)),
            timestamp: Date.now(),
          });
        });
      }

      // 9. Live Q&A Question
      if (WebcastEvent.QUESTION_NEW) {
        tiktokLive.on(WebcastEvent.QUESTION_NEW, (data: any) => {
          const nick = data?.user?.nickname || data?.nickname || '';
          const avatar = data?.user?.profilePictureUrl || data?.profilePictureUrl;
          const handle = recordStreamViewerActivity(
            data?.user?.uniqueId || data?.uniqueId || nick,
            nick,
            avatar
          );
          broadcastTikTokEvent({
            id: makeEventId('qa'),
            type: 'question',
            username: handle,
            nickname: nick || handle,
            avatarUrl: avatar,
            questionText: String(data?.questionText || data?.content || ''),
            comment: String(data?.questionText || data?.content || ''),
            timestamp: Date.now(),
          });
        });
      }

      // 10. Link Mic PK Battle Events
      if (WebcastEvent.LINK_MIC_BATTLE) {
        tiktokLive.on(WebcastEvent.LINK_MIC_BATTLE, (data: any) => {
          broadcastTikTokEvent({
            id: makeEventId('pk'),
            type: 'pk_battle',
            username: streamStatus.username || '@live_host',
            nickname: 'PK Battle',
            battleDetails: data,
            timestamp: Date.now(),
          });
        });
      }

      // 11. Room Viewer Count Updates
      tiktokLive.on(WebcastEvent.ROOM_USER, (data: any) => {
        if (typeof data?.viewerCount === 'number') {
          streamStatus.viewerCount = data.viewerCount;
          broadcastStatus();
        }
      });

      // 12. Stream End / Disconnection
      tiktokLive.on(WebcastEvent.STREAM_END, () => {
        streamStatus.connected = false;
        streamStatus.connectionMode = 'disconnected';
        streamStatus.error = 'TikTok LIVE stream ended.';
        broadcastStatus();
      });

      tiktokLive.on(ControlEvent.DISCONNECTED, () => {
        streamStatus.connected = false;
        broadcastStatus();
      });

      res.json({ success: true, status: streamStatus });
    } catch (err: any) {
      cleanupTikTokConnection();
      const friendlyError =
        err?.message ||
        `Could not connect to @${rawUsername}. Make sure the account is currently LIVE on TikTok, or use the Webhook / Simulator controls.`;
      streamStatus = {
        connected: false,
        username: `@${rawUsername}`,
        roomId: undefined,
        viewerCount: 0,
        connectionMode: 'disconnected',
        error: friendlyError,
      };
      broadcastStatus();
      res.status(200).json({ success: false, error: friendlyError, status: streamStatus });
    }
  });

  // --- Disconnect Active TikTok LIVE Session ---
  app.post('/api/tiktok/disconnect', (_req, res) => {
    cleanupTikTokConnection();
    streamStatus = {
      connected: false,
      username: '',
      roomId: undefined,
      viewerCount: 0,
      connectionMode: 'disconnected',
      error: undefined,
    };
    broadcastStatus();
    res.json({ success: true, status: streamStatus });
  });

  // --- Universal Webhook Receiver (TikFinity, StreamElements, Custom Relay) ---
  app.post('/api/tiktok/webhook', (req, res) => {
    const body = req.body || {};
    const rawType = String(body.type || body.event || 'chat').toLowerCase();
    const handle = recordStreamViewerActivity(
      body.username || body.uniqueId || body.user || 'tiktok_viewer',
      body.nickname || body.displayName,
      body.avatarUrl || body.profilePictureUrl
    );
    const nickname = String(body.nickname || body.displayName || handle.replace(/^@/, ''));

    if (!streamStatus.connected) {
      streamStatus = {
        connected: true,
        username: streamStatus.username || '@webhook_relay',
        roomId: 'webhook',
        viewerCount: Math.max(1, streamStatus.viewerCount),
        connectionMode: 'webhook',
        error: undefined,
        publishedUrl: PUBLISHED_APP_URL,
        authorizedHostEmail: AUTHORIZED_HOST_EMAIL,
      };
      broadcastStatus();
    }

    let eventType: TikTokLiveEvent['type'] = 'chat';
    if (rawType.includes('gift')) eventType = 'gift';
    else if (rawType.includes('follow')) eventType = 'follow';
    else if (rawType.includes('share')) eventType = 'share';
    else if (rawType.includes('like')) eventType = 'like';
    else if (rawType.includes('member') || rawType.includes('join')) eventType = 'member';
    else if (rawType.includes('sub') || rawType.includes('fan')) eventType = 'subscribe';
    else if (rawType.includes('emote')) eventType = 'emote';
    else if (rawType.includes('envelope') || rawType.includes('chest')) eventType = 'envelope';
    else if (rawType.includes('question')) eventType = 'question';
    else if (rawType.includes('battle')) eventType = 'pk_battle';

    const event: TikTokLiveEvent = {
      id: String(body.id || makeEventId('wh')),
      type: eventType,
      username: handle,
      nickname,
      avatarUrl: body.avatarUrl || body.profilePictureUrl,
      giftName: body.giftName || body.gift || 'Rose',
      diamondCount: Number(body.diamondCount ?? body.coins ?? body.value ?? 1),
      repeatCount: Number(body.repeatCount ?? body.count ?? 1),
      likeCount: Number(body.likeCount ?? body.likes ?? 25),
      comment: String(body.comment ?? body.message ?? body.text ?? ''),
      timestamp: Date.now(),
    };

    broadcastTikTokEvent(event);
    res.json({ success: true, eventId: event.id });
  });

  // --- Streamer Live Event Simulator (For Testing & Offline Previews) ---
  app.post('/api/tiktok/simulate', (req, res) => {
    const {
      preset,
      username = '@jurassic_patron',
      nickname = 'Jurassic Patron',
      giftName,
      diamondCount,
      likeCount,
      comment,
    } = req.body || {};

    const handle = formatHandle(username);
    let event: TikTokLiveEvent;

    switch (preset) {
      case 'rose':
        event = {
          id: makeEventId('sim_gift'),
          type: 'gift',
          username: handle,
          nickname,
          giftName: giftName || 'Rose',
          diamondCount: diamondCount || 1,
          repeatCount: 1,
          timestamp: Date.now(),
        };
        break;
      case 'doughnut':
        event = {
          id: makeEventId('sim_gift'),
          type: 'gift',
          username: handle,
          nickname,
          giftName: giftName || 'Doughnut',
          diamondCount: diamondCount || 30,
          repeatCount: 1,
          timestamp: Date.now(),
        };
        break;
      case 'evolution':
        event = {
          id: makeEventId('sim_gift'),
          type: 'gift',
          username: handle,
          nickname,
          giftName: giftName || 'Hand Hearts',
          diamondCount: diamondCount || 150,
          repeatCount: 1,
          timestamp: Date.now(),
        };
        break;
      case 'galaxy':
        event = {
          id: makeEventId('sim_gift'),
          type: 'gift',
          username: handle,
          nickname,
          giftName: giftName || 'Galaxy',
          diamondCount: diamondCount || 1000,
          repeatCount: 1,
          timestamp: Date.now(),
        };
        break;
      case 'follow':
        event = {
          id: makeEventId('sim_follow'),
          type: 'follow',
          username: handle,
          nickname,
          timestamp: Date.now(),
        };
        break;
      case 'likes':
        event = {
          id: makeEventId('sim_like'),
          type: 'like',
          username: handle,
          nickname,
          likeCount: likeCount || 250,
          timestamp: Date.now(),
        };
        break;
      case 'chat':
      default:
        event = {
          id: makeEventId('sim_chat'),
          type: 'chat',
          username: handle,
          nickname,
          comment: comment || '!feed',
          timestamp: Date.now(),
        };
        break;
    }

    broadcastTikTokEvent(event);
    res.json({ success: true, event });
  });

  // --- Sponsor Daily Login Streaks, Survivor Vault & Live Controller Relay Endpoints ---
  app.get('/api/sponsors/:handle', (req, res, next) => {
    const param = (req.params.handle || '').toLowerCase();
    if (param === 'leaderboard' || param === 'snapshot' || param === 'clock' || param === 'action') {
      next();
      return;
    }
    const handle = formatHandle(req.params.handle).toLowerCase();
    const store = readSponsorProfilesStore();
    res.json({ success: true, profile: store[handle] || null });
  });

  app.post('/api/sponsors/login', (req, res) => {
    try {
      const incoming = req.body?.profile || {};
      const handle = formatHandle(incoming.handle || req.body?.handle || 'sponsor').toLowerCase();
      const store = readSponsorProfilesStore();
      const existing = store[handle];

      const mergedSavedDinosMap = new Map<string, any>();
      if (existing && Array.isArray(existing.savedDinos)) {
        for (const d of existing.savedDinos) {
          if (d && d.id) mergedSavedDinosMap.set(d.id, d);
        }
      }
      if (Array.isArray(incoming.savedDinos)) {
        for (const d of incoming.savedDinos) {
          if (d && d.id) {
            const prev = mergedSavedDinosMap.get(d.id);
            if (!prev || (d.savedAt || 0) >= (prev.savedAt || 0)) {
              mergedSavedDinosMap.set(d.id, d);
            }
          }
        }
      }

      const currentStreak = Math.max(incoming.currentStreak || 1, existing?.currentStreak || 1);
      const bestStreak = Math.max(incoming.bestStreak || 1, existing?.bestStreak || 1, currentStreak);
      const totalLogins = Math.max(incoming.totalLogins || 1, existing?.totalLogins || 1);

      const updatedProfile = {
        ...existing,
        ...incoming,
        handle,
        currentStreak,
        bestStreak,
        totalLogins,
        savedDinos: Array.from(mergedSavedDinosMap.values()).sort(
          (a, b) => (b.savedAt || 0) - (a.savedAt || 0)
        ),
        updatedAt: Date.now(),
      };

      store[handle] = updatedProfile;
      writeSponsorProfilesStore(store);
      res.json({ success: true, profile: updatedProfile });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Login sync error' });
    }
  });

  app.post('/api/sponsors/save-dino', (req, res) => {
    try {
      const displayHandle = formatHandle(req.body?.handle || req.body?.profile?.displayHandle || 'sponsor');
      const handle = displayHandle.toLowerCase();
      const incomingProfile = req.body?.profile || {};
      const savedDinos = Array.isArray(req.body?.savedDinos)
        ? req.body.savedDinos
        : Array.isArray(incomingProfile.savedDinos)
          ? incomingProfile.savedDinos
          : [];
      const store = readSponsorProfilesStore();
      const existing = store[handle] || { handle, displayHandle, currentStreak: 1, bestStreak: 1 };
      const updated = {
        ...existing,
        ...incomingProfile,
        handle,
        displayHandle: incomingProfile.displayHandle || existing.displayHandle || displayHandle,
        savedDinos,
        tiktokVerified: existing.tiktokVerified ?? incomingProfile.tiktokVerified ?? true,
        sessionToken: existing.sessionToken || incomingProfile.sessionToken,
        updatedAt: Date.now(),
      };
      store[handle] = updated;
      writeSponsorProfilesStore(store);

      // Broadcast logout extraction to live host stream
      broadcastTikTokEvent({
        id: makeEventId('sp_save'),
        type: 'sponsor_action',
        username: handle,
        nickname: displayHandle.replace(/^@/, ''),
        sponsorAction: {
          type: 'saveLogoutSponsorDino',
          viewerName: displayHandle.replace(/^@/, ''),
          createdAt: Date.now(),
        },
        timestamp: Date.now(),
      });

      res.json({ success: true, profile: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Save dino error' });
    }
  });

  app.post('/api/sponsors/deploy-dino', (req, res) => {
    try {
      const displayHandle = formatHandle(req.body?.handle || req.body?.profile?.displayHandle || 'sponsor');
      const handle = displayHandle.toLowerCase();
      const incomingProfile = req.body?.profile || {};
      const store = readSponsorProfilesStore();
      const existing = store[handle] || { handle, displayHandle, currentStreak: 1 };
      const updated = {
        ...existing,
        ...incomingProfile,
        handle,
        displayHandle: incomingProfile.displayHandle || existing.displayHandle || displayHandle,
        savedDinos: Array.isArray(incomingProfile.savedDinos)
          ? incomingProfile.savedDinos
          : existing.savedDinos || [],
        tiktokVerified: existing.tiktokVerified ?? incomingProfile.tiktokVerified ?? true,
        sessionToken: existing.sessionToken || incomingProfile.sessionToken,
        updatedAt: Date.now(),
      };
      store[handle] = updated;
      writeSponsorProfilesStore(store);
      res.json({ success: true, profile: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Deploy dino error' });
    }
  });

  // --- 24/7 Authoritative Server Simulation Engine & 4-Tier Priority Queue Coordinator ---
  // Priority 1 (Fastest): Live Control Players (60Hz / 16.6ms)
  // Priority 2 (2nd Fastest): AI Controlled Characters (30Hz)
  // Priority 3 (2nd Slowest): Critters, Fish & Bugs (15Hz)
  // Priority 4 (Slowest): Food Sources — Vegetation, Carcasses, Eggs & Tiles (5Hz)
  const SERVER_BOOT_TIME = Date.now();
  let serverLastTickMs = Date.now();
  let serverTotalTicks = 0;
  let lastDiskPersistMs = 0;
  const serverPriorityCounters = {
    p1_livePlayers: 0,
    p2_aiCharacters: 0,
    p3_critters: 0,
    p4_foodSources: 0,
  };

  const PRIORITY_QUEUE_CONFIG = [
    { tier: 1, name: 'live_control_players', stride: 1, targetHz: 60, intervalMs: 16.67 },
    { tier: 2, name: 'ai_controlled_characters', stride: 2, targetHz: 30, intervalMs: 33.33 },
    { tier: 3, name: 'critters', stride: 4, targetHz: 15, intervalMs: 66.67 },
    { tier: 4, name: 'food_sources', stride: 12, targetHz: 5, intervalMs: 200.0 },
  ];

  function createFreshServerGameState(): GameState {
    return {
      uvVisionMode: 'OFF',
      activeSenses: { sight: false, smell: false, hearing: false },
      grid: [],
      eggs: [],
      dinos: [],
      prey: [],
      critters: [],
      burrows: [],
      bugs: [],
      deceasedDinos: [],
      fishes: [],
      combatTexts: [],
      tiktokSupporterQueue: ['@jurassic_fan', '@dino_explorer', '@fossil_hunter', '@cretaceous_king'],
      hazards: [],
      shockwaves: [],
      vocals: [],
      footprints: [],
      scentMarks: [],
      waterPools: [],
      trails: [],
      nests: [],
      logs: [],
      history: [],
      focusedId: '',
      focusTimer: 900,
      focusLocked: false,
      historyTimer: 300,
      initialized: false,
      weather: 'CLEAR',
      temperature: 18,
      humidity: 45,
      weatherTimer: 9600,
      speedMultiplier: 1.0,
      isHeadless: false,
      generation: 1,
      topMatriarchLineage: 'Gen 1 Alpha',
      fitnessGraph: [],
      ticks: 0,
      season: 'SPRING',
      seasonTimer: 18000,
      timeOfDay: 8,
      trees: [],
      rocks: [],
      clouds: [],
      isRecording: false,
      recordingTime: 0,
      zoom: 1.0,
      manualZoom: null,
      cameraX: GRID_SIZE / 2,
      cameraY: GRID_SIZE / 2,
      isManualCamera: false,
      baseTw: 24,
      CANVAS_W: 1280,
      CANVAS_H: 720,
      migrationPath: [],
      serverClockOffsetMs: 0,
    };
  }

  let serverGameState: GameState = createFreshServerGameState();
  let serverTikTokBroadcastState: TikTokBroadcastState = { ...INITIAL_TIKTOK_BROADCAST_STATE };
  let currentEcosystemResetId: number = Date.now();

  const serverCallbacks = {
    playSound: (_type: string, _x: number, _y: number) => {},
    addLog: (msg: string, type: 'info' | 'warn' | 'alert' | 'success' = 'info', eventData?: any) => {
      if (!msg) return;
      if (!serverGameState.logs) serverGameState.logs = [];
      const nowMs = Date.now();
      serverGameState.logs.unshift({
        id: `srv_log_${nowMs}_${Math.random().toString(36).slice(2, 7)}`,
        message: msg,
        msg,
        type,
        time: new Date().toLocaleTimeString(),
        timestamp: nowMs,
        createdAt: nowMs,
        eventData,
      });
      if (serverGameState.logs.length > 60) {
        serverGameState.logs.length = 60;
      }
    },
  };

  onAuthoritativeTikTokEvent = (event: TikTokLiveEvent) => {
    if (
      event &&
      event.type !== 'status' &&
      event.type !== 'sponsor_action' &&
      (event as any).type !== 'ecosystem_reset'
    ) {
      serverTikTokBroadcastState = processIncomingTikTokEvent(
        event,
        serverGameState,
        serverTikTokBroadcastState,
        serverCallbacks
      );
    }
  };

  function hydrateDinoObjects(dinos: any[]) {
    if (!Array.isArray(dinos)) return;
    for (const d of dinos) {
      if (!d) continue;
      const sub = d.subspecies || d.species || 'Trex';
      if (!d.paleoData) d.paleoData = createPaleoDataObject(sub);
      if (!d.paleoEntry) d.paleoEntry = findPaleoEntry(sub);
      if (!Array.isArray(d.mutationLog) || d.mutationLog.length === 0) {
        d.mutationLog = MutationSystem.generateInitialHistory({
          tier: d.tier || 'hatchling',
          age: d.age || 0,
          subspecies: d.subspecies,
          species: d.species,
          traits: d.traits || [],
        });
      }
      CombatEngine.ensureAnatomicalState(d);
      if (typeof computeDinoOntogeneticSize === 'function') {
        const onto = computeDinoOntogeneticSize(d);
        d.size = onto.size;
      }
      if (!Number.isFinite(d.heading)) d.heading = 0;
      if (!Number.isFinite(d.vx)) d.vx = 0;
      if (!Number.isFinite(d.vy)) d.vy = 0;
    }
  }

  function isSavedWorldValid(data: any): boolean {
    if (!data || typeof data !== 'object') return false;
    if (!Array.isArray(data.grid) || data.grid.length !== GRID_SIZE) return false;
    if (!Array.isArray(data.grid[0]) || data.grid[0].length !== GRID_SIZE) return false;
    if (!Array.isArray(data.waterPools) || data.waterPools.length === 0) return false;
    if (!Array.isArray(data.nests) || data.nests.length === 0) return false;
    if (!Array.isArray(data.trees) || data.trees.length < 11000) return false;
    // Ensure saved world nests respect minimum separation between non-cohabitating land species
    for (let i = 0; i < data.nests.length; i++) {
      const n1 = data.nests[i];
      if (!n1 || n1.category === 'flyer' || n1.category === 'lake_dweller') continue;
      for (let j = i + 1; j < data.nests.length; j++) {
        const n2 = data.nests[j];
        if (!n2 || n2.category === 'flyer' || n2.category === 'lake_dweller') continue;
        const bothHerbivores = n1.species === 'herbivore' && n2.species === 'herbivore';
        if (!bothHerbivores && Math.hypot(n1.x - n2.x, n1.y - n2.y) < 15) {
          return false;
        }
      }
    }
    const hasDinos = Array.isArray(data.dinos) && data.dinos.length > 0;
    const hasEggs = Array.isArray(data.eggs) && data.eggs.length > 0;
    return hasDinos || hasEggs;
  }

  function sanitizeDinoForTransport(d: any) {
    if (!d || typeof d !== 'object') return d;
    const {
      exploredGrid,
      currentSenses,
      paleoData,
      paleoEntry,
      mutationLog,
      matriarchMemoryPool,
      activeHuntTarget,
      targetFood,
      target,
      brain,
      ...rest
    } = d;

    const cleanTarget =
      target && typeof target.x === 'number' && typeof target.y === 'number'
        ? { x: Number(target.x.toFixed(2)), y: Number(target.y.toFixed(2)) }
        : null;

    const cleanHuntTarget =
      activeHuntTarget && typeof activeHuntTarget === 'object'
        ? {
            type: activeHuntTarget.type,
            id: activeHuntTarget.id,
            name: activeHuntTarget.name,
            x:
              typeof activeHuntTarget.target?.x === 'number'
                ? Number(activeHuntTarget.target.x.toFixed(2))
                : undefined,
            y:
              typeof activeHuntTarget.target?.y === 'number'
                ? Number(activeHuntTarget.target.y.toFixed(2))
                : undefined,
          }
        : null;

    return {
      ...rest,
      x: Number((d.x || 0).toFixed(3)),
      y: Number((d.y || 0).toFixed(3)),
      vx: Number.isFinite(d.vx) ? Number(d.vx.toFixed(4)) : 0,
      vy: Number.isFinite(d.vy) ? Number(d.vy.toFixed(4)) : 0,
      heading: Number.isFinite(d.heading) ? Number(d.heading.toFixed(4)) : 0,
      grabTargetId: d.grabTargetId || null,
      grabbedById: d.grabbedById || null,
      grappleStage: d.grappleStage || null,
      carriedCorpse: d.carriedCorpse || null,
      bleedStacks: Number(d.bleedStacks || 0),
      bleedTimer: Number(d.bleedTimer || 0),
      isCrouchWalking: Boolean(d.isCrouchWalking),
      isLowerCoG: Boolean(d.isCrouchWalking),
      isNapping: Boolean(d.isNapping),
      isRotationLocked: Boolean(d.isRotationLocked),
      mudCoatTimer: Number(d.mudCoatTimer || 0),
      stampedeTimer: Number(d.stampedeTimer || 0),
      growthSurgeTimer: Number(d.growthSurgeTimer || 0),
      target: cleanTarget,
      activeHuntTarget: cleanHuntTarget,
    };
  }

  function safeStringifyWorldState(value: any): string {
    const seen = new WeakSet();
    return JSON.stringify(value, (key, val) => {
      if (
        key === 'exploredGrid' ||
        key === 'currentSenses' ||
        key === 'paleoData' ||
        key === 'paleoEntry' ||
        key === 'mutationLog' ||
        key === 'matriarchMemoryPool' ||
        key === 'targetFood' ||
        key === 'brain'
      ) {
        return undefined;
      }
      if (val && typeof val === 'object') {
        if (seen.has(val)) return undefined;
        seen.add(val);
      }
      return val;
    });
  }

  let cachedCompactedGridResetId = 0;
  let cachedCompactedGrid: any[][] | null = null;

  function getCachedCompactedGrid(grid: any[][]) {
    if (
      cachedCompactedGrid &&
      cachedCompactedGridResetId === currentEcosystemResetId &&
      cachedCompactedGrid.length === grid?.length
    ) {
      return cachedCompactedGrid;
    }
    if (!Array.isArray(grid)) return [];
    cachedCompactedGrid = grid.map((col) =>
      Array.isArray(col)
        ? col.map((t) => ({
            x: t.x,
            y: t.y,
            z: Number((t.z || 0).toFixed(2)),
            type: t.type,
            isSpire: t.isSpire ? true : undefined,
            grassStage: t.grassStage,
            grassCalories: t.grassCalories ? Math.round(t.grassCalories) : undefined,
            trampleWear: t.trampleWear ? Number(t.trampleWear.toFixed(2)) : undefined,
          }))
        : []
    );
    cachedCompactedGridResetId = currentEcosystemResetId;
    return cachedCompactedGrid;
  }

  function persistAuthoritativeWorldStateToDisk() {
    if (worldSnapshotSaveTimer) clearTimeout(worldSnapshotSaveTimer);
    worldSnapshotSaveTimer = setTimeout(async () => {
      worldSnapshotSaveTimer = null;
      if (isPersistingWorldToDisk) return;
      isPersistingWorldToDisk = true;
      try {
        if (!fs.existsSync(DATA_DIR_PATH)) {
          fs.mkdirSync(DATA_DIR_PATH, { recursive: true });
        }
        // Use pre-sanitized dinos and cached compacted grid without custom WeakSet replacer so JSON.stringify takes <15ms instead of blocking the event loop
        const stateToSave = {
          savedAt: Date.now(),
          serverTick: serverTotalTicks,
          resetId: currentEcosystemResetId,
          worldState: {
            initialized: true,
            generation: serverGameState.generation || 1,
            topMatriarchLineage: serverGameState.topMatriarchLineage || 'Gen 1 Alpha',
            ticks: serverGameState.ticks || serverTotalTicks,
            season: serverGameState.season || 'SPRING',
            seasonTimer: serverGameState.seasonTimer || 18000,
            timeOfDay: serverGameState.timeOfDay ?? 8,
            weather: serverGameState.weather || 'CLEAR',
            weatherTimer: serverGameState.weatherTimer || 1800,
            temperature: serverGameState.temperature ?? 24,
            humidity: serverGameState.humidity ?? 60,
            grid: getCachedCompactedGrid(serverGameState.grid),
            rocks: serverGameState.rocks || [],
            trees: serverGameState.trees || [],
            waterPools: serverGameState.waterPools || [],
            nests: serverGameState.nests || [],
            burrows: serverGameState.burrows || [],
            eggs: serverGameState.eggs || [],
            prey: serverGameState.prey || [],
            critters: serverGameState.critters || [],
            fishes: serverGameState.fishes || [],
            dinos: (serverGameState.dinos || []).map(sanitizeDinoForTransport),
            deceasedDinos: (serverGameState.deceasedDinos || []).slice(-40).map(sanitizeDinoForTransport),
            archivedGroups: (serverGameState.archivedGroups || []).slice(0, 30),
          },
        };
        const tmpPath = `${AUTHORITATIVE_SNAPSHOT_PATH}.tmp`;
        const jsonPayload = JSON.stringify(stateToSave);
        await fs.promises.writeFile(tmpPath, jsonPayload, 'utf-8');
        await fs.promises.rename(tmpPath, AUTHORITATIVE_SNAPSHOT_PATH);
      } catch (err) {
        recordServerDiagnostic('persistAuthoritativeWorldStateToDisk', err, 'WARN');
      } finally {
        isPersistingWorldToDisk = false;
      }
    }, 500);
  }

  // Initialize or restore the 24/7 authoritative ecosystem on boot
  let restoredFromDisk = false;
  try {
    if (fs.existsSync(AUTHORITATIVE_SNAPSHOT_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(AUTHORITATIVE_SNAPSHOT_PATH, 'utf-8'));
      const candidate = parsed?.worldState || parsed?.payload;
      if (isSavedWorldValid(candidate)) {
        serverGameState = {
          ...createFreshServerGameState(),
          ...candidate,
          initialized: true,
        };
        hydrateDinoObjects(serverGameState.dinos);
        currentEcosystemResetId = Number(parsed?.resetId || candidate?.resetId || Date.now());
        serverTotalTicks = Number(parsed?.serverTick || serverGameState.ticks || 0);
        restoredFromDisk = true;
        console.log(
          `[Crater March Server] Restored authoritative 64x64 world from disk (${serverGameState.dinos.length} dinos, ${serverGameState.trees.length} trees, resetId=${currentEcosystemResetId})`
        );
      }
    }
  } catch {
    // ignore corrupt disk state and initialize fresh
  }

  if (!restoredFromDisk) {
    serverGameState = createFreshServerGameState();
    initializeBoard(serverGameState, serverCallbacks);
    hydrateDinoObjects(serverGameState.dinos);
    currentEcosystemResetId = Date.now();
    (serverGameState as any).resetId = currentEcosystemResetId;
    persistAuthoritativeWorldStateToDisk();
    console.log(
      `[Crater March Server] Initialized fresh authoritative 64x64 caldera ecosystem (${serverGameState.dinos.length} dinos, ${serverGameState.eggs.length} eggs, ${serverGameState.trees.length} trees)`
    );
  }

  // Start the authoritative simulation server BY DEFAULT on boot/publish.
  // Automatically enters Sleep Mode (isServerSleeping = true) when nobody is logged into the server and there are no live controllers.
  let isServerSimulationOnline = true;
  let isServerSleeping = false;
  let manuallyStoppedByHost = false;
  let lastHostActivityMs = Date.now();
  let lastControllerActivityMs = 0;
  let lastServerWakeMs = Date.now();
  let lastFoodTreesSentMs = 0;

  // --- Unreal Engine-Style Server-Authoritative PlayerController & Pawn Possession Subsystem ---
  // Supports up to 20 concurrent authenticated TikTok Live Controllers with authoritative sequence validation
  const MAX_LIVE_CONTROLLERS = 20;
  const CONTROLLER_TIMEOUT_MS = 65000;
  const IDLE_SLEEP_GRACE_MS = 18000;

  interface ServerPlayerController {
    slotIndex: number; // 1..20
    handle: string; // normalized lowercase @handle
    displayHandle: string; // exact capitalization @Handle
    sessionToken: string;
    simId: string;
    possessedDinoId: string | null;
    subspecies: string | null;
    lastSequence: number;
    lastProcessedSeq?: number;
    inputQueue?: Array<{
      seq: number;
      vx: number;
      vy: number;
      isRunning: boolean;
      isLowerCoG?: boolean;
      isRotationLocked?: boolean;
      lockedHeadingRad?: number;
      heading?: number;
      clientX?: number;
      clientY?: number;
      receivedAt: number;
    }>;
    inputState: {
      vx: number;
      vy: number;
      isRunning: boolean;
      isCrouching: boolean;
      isChargingHeavy: boolean;
      heavyChargeRatio: number;
    };
    connectedAt: number;
    lastHeartbeatMs: number;
    lastMoveInputMs?: number;
    pawnSnapshot?: any;
    spawnedAtMs?: number;
  }

  const activeLiveControllers = new Map<string, ServerPlayerController>();

  // --- Background 10 Hz Priority 3 AI Worker Thread (Vision Raycasting, 15x8x4 Neural Forward Pass, Scent Steering) ---
  let aiWorker: Worker | null = null;
  let aiWorkerBusy = false;
  try {
    const workerPath = path.resolve(__dirname, 'src', 'lib', 'aiWorker.mjs');
    if (fs.existsSync(workerPath)) {
      aiWorker = new Worker(workerPath);
      aiWorker.on('message', (msg: any) => {
        aiWorkerBusy = false;
        if (msg && msg.type === 'ai_batch_result' && msg.results && Array.isArray(serverGameState?.dinos)) {
          const tick = Number(msg.tick || serverTotalTicks);
          for (const d of serverGameState.dinos) {
            if (!d || !d.id) continue;
            const res = msg.results[d.id];
            if (res) {
              (d as any)._workerRayDistances = res.rayDistances;
              if (res.brainOutputs) (d as any)._workerBrainOutputs = res.brainOutputs;
              (d as any)._workerScentYaw = res.scentYaw;
              (d as any)._workerAvoidYaw = typeof res.avoidYaw === 'number' ? res.avoidYaw : 0;
              (d as any)._workerIsStuck = Boolean(res.isStuck);
              (d as any)._workerUnstuckYaw = typeof res.unstuckYaw === 'number' ? res.unstuckYaw : 0;
              (d as any)._workerAiTick = tick;
            }
          }
        }
      });
      aiWorker.on('error', () => {
        aiWorkerBusy = false;
      });
      aiWorker.on('exit', () => {
        aiWorker = null;
        aiWorkerBusy = false;
      });
    }
  } catch {
    aiWorker = null;
  }

  function hasActiveServerPresence(now = Date.now()): boolean {
    if (activeLiveControllers.size > 0) return true;
    for (const [ws] of wsClientMeta.entries()) {
      if (ws.readyState !== WebSocket.OPEN && ws.readyState !== WebSocket.CONNECTING) {
        wsClients.delete(ws);
        wsClientMeta.delete(ws);
        continue;
      }
      return true;
    }
    for (const [client] of sseClientMeta.entries()) {
      if (client.writableEnded || client.destroyed) {
        sseClients.delete(client);
        sseClientMeta.delete(client);
        continue;
      }
      return true;
    }
    if (now - lastHostActivityMs < IDLE_SLEEP_GRACE_MS) return true;
    if (now - lastControllerActivityMs < IDLE_SLEEP_GRACE_MS) return true;
    if (now - lastServerWakeMs < 15000) return true;
    return false;
  }

  function wakeServerActivity(source: 'host' | 'controller' | 'viewer' = 'viewer') {
    const now = Date.now();
    lastServerWakeMs = now;
    if (source === 'host') {
      lastHostActivityMs = now;
    } else if (source === 'controller') {
      lastControllerActivityMs = now;
    }
    if (!manuallyStoppedByHost && !isServerSimulationOnline) {
      isServerSimulationOnline = true;
    }
    if (isServerSleeping) {
      isServerSleeping = false;
      serverLastTickMs = now;
      broadcastDirectSse({
        type: 'server_status',
        serverOnline: isServerSimulationOnline,
        serverSleeping: false,
        action: 'wake',
        resetId: currentEcosystemResetId,
        serverTick: serverTotalTicks,
        serverNow: now,
      });
    }
  }

  onSseClientConnectedHook = (role) => {
    if (role === 'host' || role === 'controller') {
      wakeServerActivity(role);
    }
  };

  // --- View-Cone Area-of-Interest (AOI) Server Culling for Live Controller Clients ---
  // Only sends tiles, models, flora, critters, fishes, carcasses, and FX within the Live Controller's view cone
  // (plus immediate 360° awareness radius and same-pack members for HUD/Group Spirit sync) to save mobile data.
  function bindControllerWsMeta(handle?: string, dinoId?: string, lowDataMode?: boolean) {
    const cleanKey = (handle || '').trim().toLowerCase().replace(/^@+/, '');
    if (!cleanKey && !dinoId && typeof lowDataMode !== 'boolean') return;
    for (const [, meta] of wsClientMeta.entries()) {
      if (meta.role !== 'controller') continue;
      const metaKey = (meta.handle || '').trim().toLowerCase().replace(/^@+/, '');
      if (!metaKey || (cleanKey && metaKey === cleanKey) || (dinoId && meta.dinoId === dinoId)) {
        if (cleanKey) meta.handle = cleanKey;
        if (dinoId) meta.dinoId = dinoId;
        if (typeof lowDataMode === 'boolean') meta.lowDataMode = lowDataMode;
      }
    }
  }

  function resolveControllerPossessedPawn(meta: {
    handle?: string;
    dinoId?: string;
    lowDataMode?: boolean;
  }): any | null {
    const dinos = serverGameState.dinos || [];
    if (meta.dinoId) {
      const byId = dinos.find((d) => d && !d.dead && d.health > 0 && d.id === meta.dinoId);
      if (byId) return byId;
    }
    if (meta.handle) {
      const cleanKey = meta.handle.toLowerCase().replace(/^@+/, '');
      const ctrl = activeLiveControllers.get(cleanKey);
      if (ctrl?.possessedDinoId) {
        const byCtrlId = dinos.find((d) => d && !d.dead && d.health > 0 && d.id === ctrl.possessedDinoId);
        if (byCtrlId) {
          meta.dinoId = byCtrlId.id;
          return byCtrlId;
        }
      }
      const byHandle = dinos.find(
        (d) =>
          d &&
          !d.dead &&
          d.health > 0 &&
          ((d.possessedByControllerId && d.possessedByControllerId.toLowerCase().replace(/^@+/, '') === cleanKey) ||
            (d.supporter && d.supporter.toLowerCase().replace(/^@+/, '') === cleanKey))
      );
      if (byHandle) {
        meta.dinoId = byHandle.id;
        return byHandle;
      }
    }
    // Fallback: if this controller WebSocket connected before the user entered their handle or possessed via HTTP RPC,
    // check activeLiveControllers and live-controlled dinosaurs so an active player is never misclassified as lobby-only.
    let newestCtrl: ServerPlayerController | null = null;
    for (const ctrl of activeLiveControllers.values()) {
      if (ctrl.possessedDinoId && (!newestCtrl || ctrl.lastHeartbeatMs > newestCtrl.lastHeartbeatMs)) {
        newestCtrl = ctrl;
      }
    }
    if (newestCtrl?.possessedDinoId) {
      const byActiveCtrl = dinos.find(
        (d) => d && !d.dead && d.health > 0 && d.id === newestCtrl!.possessedDinoId
      );
      if (byActiveCtrl) {
        if (!meta.handle) meta.handle = newestCtrl.handle;
        meta.dinoId = byActiveCtrl.id;
        return byActiveCtrl;
      }
    }
    const anyLiveControlled = dinos.find((d) => d && !d.dead && d.health > 0 && d.isLiveControlled);
    if (anyLiveControlled) {
      meta.dinoId = anyLiveControlled.id;
      if (!meta.handle && anyLiveControlled.possessedByControllerId) {
        meta.handle = anyLiveControlled.possessedByControllerId;
      }
      return anyLiveControlled;
    }
    return null;
  }

  function isPointInControllerViewCone(
    px: number,
    py: number,
    pawn: any,
    lowDataMode = false,
    strictVisual = false
  ): boolean {
    if (!Number.isFinite(px) || !Number.isFinite(py) || !pawn) return true;
    const dx = px - (pawn.x || 0);
    const dy = py - (pawn.y || 0);
    const dist = Math.hypot(dx, dy);

    // Eyes closed while napping/sleeping: only tiny immediate body-awareness radius (zero forward cone!)
    const isSleepingOrNapping = Boolean(pawn.isNapping || pawn.state === 'sleeping');
    if (isSleepingOrNapping) {
      const sleepRadius = strictVisual
        ? Math.max(1.5, (pawn.size || 0.8) * 1.45)
        : Math.max(2.6, (pawn.size || 0.8) * 1.85);
      return dist <= sleepRadius;
    }

    // Immediate 360-degree peripheral awareness closely matched to visionSystem.ts
    // (small latency buffer for physical entities; exact tight radius for floating status texts/effects)
    const pawnSize = Math.max(0.5, Number(pawn.size) || 0.85);
    const peripheralRadius = strictVisual
      ? Math.max(2.5, pawnSize * 1.95)
      : lowDataMode
        ? Math.max(3.2, pawnSize * 2.0 + 0.8)
        : Math.max(3.8, pawnSize * 2.1 + 1.2);
    if (dist <= peripheralRadius) return true;

    // Speed-scaled forward view distance matching getCharacterVisionCone (~8.5..19.6 tiles)
    const curSpeed = Math.hypot(pawn.vx || 0, pawn.vy || 0);
    const speedNorm = Math.min(1.0, curSpeed / 0.068);
    const baseRange =
      pawn.subspecies === 'Pterodactylus'
        ? 9.4
        : pawn.species === 'carnivore'
          ? 8.6
          : pawn.species === 'piscivore'
            ? 8.2
            : 7.8;
    const speedBonus = speedNorm * 9.4;
    const maxRadius = strictVisual
      ? Math.min(20.2, baseRange + speedBonus + 0.8)
      : lowDataMode
        ? Math.min(18.5, baseRange + speedBonus + 1.8)
        : Math.min(22.8, baseRange + speedBonus + 3.0);
    if (dist > maxRadius) return false;

    const viewHeading = Number.isFinite(pawn.gazeHeading)
      ? pawn.gazeHeading
      : Number.isFinite(pawn.heading)
        ? pawn.heading
        : 0;
    let angleDiff = Math.atan2(dy, dx) - viewHeading;
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

    // Dynamic FOV half-angle: wider when standing still (~95°-106°), narrows smoothly when sprinting (~48°-55°)
    const stillHalfRad = pawn.species === 'herbivore' ? 1.85 : pawn.species === 'piscivore' ? 1.75 : 1.65;
    const sprintHalfRad = 0.86;
    const baseHalfConeRad = stillHalfRad + (sprintHalfRad - stillHalfRad) * speedNorm;
    const marginRad = strictVisual ? 0.04 : lowDataMode ? 0.14 : 0.22;
    return Math.abs(angleDiff) <= Math.min(Math.PI * 0.68, baseHalfConeRad + marginRad);
  }

  function isPawnActivelySniffing(pawn: any): boolean {
    return Boolean(pawn && pawn.sniffActiveUntil && pawn.sniffActiveUntil > Date.now());
  }

  function isHomeNestForPawn(pawn: any, nest: any): boolean {
    if (!pawn || !nest) return false;
    if (pawn.packId && nest.packId) return pawn.packId === nest.packId;
    if (!pawn.packId && !nest.packId && pawn.homeNest) {
      return Math.hypot((pawn.homeNest.x ?? -999) - nest.x, (pawn.homeNest.y ?? -999) - nest.y) <= 2.5;
    }
    return false;
  }

  function serializeCompactDeceasedDino(d: any) {
    if (!d || typeof d !== 'object') return d;
    return {
      id: d.id,
      name: d.name,
      species: d.species,
      subspecies: d.subspecies,
      packId: d.packId,
      packHue: d.packHue,
      tier: d.tier,
      age: Math.round(d.age || 0),
      maxAge: Math.round(d.maxAge || 20000),
      kills: d.kills || 0,
      causeOfDeath: d.causeOfDeath || 'Perished in Crater March',
      killedBy: d.killedBy || undefined,
      supporter: d.supporter || undefined,
      dead: true,
      health: 0,
    };
  }

  function filterDeceasedForClient(deceasedList: any[], meta: WsClientMeta, bSeq: number): any[] | undefined {
    if (!Array.isArray(deceasedList) || deceasedList.length === 0) {
      return bSeq === 0 ? [] : undefined;
    }
    if (!meta.knownDeceasedIds) {
      meta.knownDeceasedIds = new Set<string>();
    }
    const isKeyframe = bSeq === 0 || bSeq % 24 === 0;
    let hasNewDeath = false;
    for (const dec of deceasedList) {
      if (dec && dec.id && !meta.knownDeceasedIds.has(dec.id)) {
        hasNewDeath = true;
        meta.knownDeceasedIds.add(dec.id);
      }
    }
    if (meta.knownDeceasedIds.size > 120) {
      meta.knownDeceasedIds.clear();
      for (const dec of deceasedList) {
        if (dec && dec.id) meta.knownDeceasedIds.add(dec.id);
      }
    }
    if (hasNewDeath || isKeyframe) {
      return deceasedList.map(serializeCompactDeceasedDino);
    }
    return undefined;
  }

  let charBroadcastSeq = 0;
  let foodBroadcastSeq = 0;
  let charTickAccumulator = 0;

  function ensureClientCacheResetId(meta: WsClientMeta, resetId?: number): void {
    const rid = resetId ?? currentEcosystemResetId;
    if (meta.lastResetId !== rid) {
      meta.lastResetId = rid;
      meta.knownDinoMeta?.clear();
      meta.knownRemoteDinoState?.clear();
      meta.knownDeceasedIds?.clear();
      meta.knownNestSigs?.clear();
      meta.knownTreeSigs?.clear();
      meta.knownEggSigs?.clear();
      meta.knownPreySigs?.clear();
      meta.knownTileSigs?.clear();
      meta.sentEffectIds?.clear();
      // Pre-populate knownTreeSigs with the current trees already delivered by /api/world-snapshot
      // so the 60s full-tree validation pass only sends actual tree deltas instead of dumping 236KB
      if (Array.isArray(serverGameState?.trees) && serverGameState.trees.length > 0) {
        if (!meta.knownTreeSigs) meta.knownTreeSigs = new Map<string, string>();
        for (const t of serverGameState.trees) {
          if (!t || !t.id) continue;
          const tSig = `${Math.round((t.x || 0) * 10)},${Math.round((t.y || 0) * 10)}|${t.type || ''}|${Math.round((t.calories || 0) / 4)}|${t.growthStage ?? 2}|${t.isTrampled ? 1 : 0}|${t.isBroken ? 1 : 0}|${t.isSpoiled ? 1 : 0}|${t.trampleMode || ''}`;
          meta.knownTreeSigs.set(t.id, tSig);
        }
      }
    }
  }

  function filterOneShotEffectsForClient(items: any[], prefix: string, meta: WsClientMeta): any[] {
    if (!Array.isArray(items) || items.length === 0) return [];
    if (!meta.sentEffectIds) {
      meta.sentEffectIds = new Set<string>();
    }
    if (meta.sentEffectIds.size > 600) {
      const keep = Array.from(meta.sentEffectIds).slice(-250);
      meta.sentEffectIds = new Set(keep);
    }
    const out: any[] = [];
    for (const it of items) {
      if (!it || typeof it !== 'object') continue;
      const key = `${prefix}:${it.id || `${Math.round((it.x || 0) * 10)}_${Math.round((it.y || 0) * 10)}_${it.text || it.type || ''}`}`;
      if (meta.sentEffectIds.has(key)) continue;
      meta.sentEffectIds.add(key);
      out.push(it);
    }
    return out;
  }

  function stripStaticDinoMetaForClient(
    dinos: any[],
    meta: WsClientMeta,
    bSeq: number,
    possessedPawnId?: string
  ): { dinos: any[]; dinosPartial: boolean; visibleDinoIds: string[] } {
    if (!meta.knownDinoMeta) {
      meta.knownDinoMeta = new Map<string, string>();
    }
    if (!meta.knownRemoteDinoState) {
      meta.knownRemoteDinoState = new Map<string, string>();
    }
    const knownMap = meta.knownDinoMeta;
    const remoteStateMap = meta.knownRemoteDinoState;
    // Refresh static metadata periodically on keyframe ticks (every 36th broadcast ~3s) or when empty
    const isKeyframe = bSeq === 0 || bSeq % 36 === 0;
    if (knownMap.size > 240) {
      knownMap.clear();
      remoteStateMap.clear();
    }
    const visibleDinoIds: string[] = [];
    const currentIds = new Set<string>();
    const result: any[] = [];
    let omittedAnyStationary = false;

    for (const d of dinos) {
      if (!d || typeof d !== 'object' || !d.id) continue;
      currentIds.add(d.id);
      visibleDinoIds.push(d.id);
      const isOwnPawn = possessedPawnId && d.id === possessedPawnId;

      const sig = `${d.name || ''}|${d.species || ''}|${d.subspecies || ''}|${d.packId || ''}|${d.packHue ?? ''}|${d.ringTraitsBitmask ?? 0}|${d.evolvedSubspecies || ''}|${d.role || ''}|${d.tier || ''}`;
      const prevSig = knownMap.get(d.id);
      const staticChanged = isKeyframe || prevSig !== sig;

      if (!isOwnPawn) {
        const isStationary = Math.abs(d.vx || 0) < 0.0005 && Math.abs(d.vy || 0) < 0.0005;
        const moveSig = `${Math.round((d.x || 0) * 40)},${Math.round((d.y || 0) * 40)},${Math.round((d.heading || 0) * 40)},${Math.round((d.size || 0.7) * 100)}|${d.state || ''}|${d.actionState || ''}|${Math.round((d.health || 0) * 2)}|${d.isNapping ? 1 : 0}|${d.isCrouchWalking ? 1 : 0}|${d.isFlying ? 1 : 0}|${d.bleedStacks || 0}:${Math.round((d.bleedTimer || 0) / 6)}|${d.grabTargetId || ''}|${d.grabbedById || ''}|${d.carriedCorpse?.id || ''}`;
        const prevMoveSig = remoteStateMap.get(d.id);

        if (!staticChanged && isStationary && prevMoveSig === moveSig) {
          // Stationary remote character whose gameplay state hasn't changed — skip resending!
          omittedAnyStationary = true;
          continue;
        }
        remoteStateMap.set(d.id, moveSig);
      }

      // For remote dinosaurs, strip heavy/internal stats that are only needed for own HUD or on-demand inspection
      let workingDino = d;
      if (!isOwnPawn) {
        const {
          stamina: _st,
          maxStamina: _mst,
          hunger: _hu,
          thirst: _th,
          age: _ag,
          kills: _ki,
          thought: _tho,
          lastProcessedInputSeq: _seq,
          dietQuality: _dq,
          nestCoopScore: _ncs,
          groupSpirit: _gs,
          isEatingUntilFull: _ef,
          isDrinkingUntilFull: _df,
          ...basicGameplayDino
        } = d;
        workingDino = basicGameplayDino;
      }

      if (staticChanged) {
        knownMap.set(d.id, sig);
        result.push(workingDino);
        continue;
      }

      // Static metadata already cached on this client — omit unchanged static fields from intermediate movement ticks
      const {
        name: _n,
        species: _sp,
        subspecies: _sub,
        packId: _pid,
        packHue: _ph,
        packPattern: _pp,
        supporter: _sup,
        ringTraitsBitmask: _dna,
        thought: _th,
        ...deltaDino
      } = workingDino;
      result.push(deltaDino);
    }

    // Prune any dino IDs that were not in this visible payload so if they re-enter later, full metadata is guaranteed to be sent
    for (const existingId of Array.from(knownMap.keys())) {
      if (!currentIds.has(existingId)) {
        knownMap.delete(existingId);
        remoteStateMap.delete(existingId);
      }
    }
    return { dinos: result, dinosPartial: omittedAnyStationary, visibleDinoIds };
  }

  function filterStaticFoodObjectsForClient(
    snap: Record<string, any>,
    meta: WsClientMeta,
    pawn?: any,
    isLowData?: boolean
  ) {
    if (!meta.knownNestSigs) meta.knownNestSigs = new Map<string, string>();
    if (!meta.knownTreeSigs) meta.knownTreeSigs = new Map<string, string>();
    if (!meta.knownEggSigs) meta.knownEggSigs = new Map<string, string>();
    if (!meta.knownPreySigs) meta.knownPreySigs = new Map<string, string>();
    if (!meta.knownTileSigs) meta.knownTileSigs = new Map<string, string>();

    const isPawnSniffing = Boolean(pawn && isPawnActivelySniffing(pawn));
    const isInNormalCone = (x: number, y: number) =>
      !pawn || isPointInControllerViewCone(x, y, pawn, Boolean(isLowData), false);
    const isInSniffRange = (x: number, y: number, radius = 42) =>
      Boolean(pawn && isPawnSniffing && Math.hypot(x - (pawn.x || 0), y - (pawn.y || 0)) <= radius);

    // 1. Nests: always sync the controller's own Home Nest (for HUD EXP & Matriarch alerts), gate other nests to view cone (or active sniff)
    const allNests: any[] = Array.isArray(snap.nests) ? snap.nests : [];
    const deltaNests: any[] = [];
    const currentNestKeys = new Set<string>();
    for (const n of allNests) {
      if (!n) continue;
      const isHome = Boolean(pawn && isHomeNestForPawn(pawn, n));
      if (pawn && !isHome && !isInNormalCone(n.x || 0, n.y || 0) && !isInSniffRange(n.x || 0, n.y || 0, 44)) {
        continue;
      }
      const nKey = String(n.packId || `${n.x}_${n.y}`);
      currentNestKeys.add(nKey);
      const nSig = `${n.x},${n.y}|${n.subspecies || ''}|${n.packHue ?? ''}|${Math.round(n.nestExp || 0)}|${n.nestLevel || 1}|${n.foodDeliveredCount || 0}|${n.eggsHatchedCount || 0}|${n.matriarchDied ? 1 : 0}|${Math.round(n.critterDestroyProgress || 0)}`;
      if (meta.knownNestSigs.get(nKey) !== nSig) {
        meta.knownNestSigs.set(nKey, nSig);
        deltaNests.push(n);
      }
    }
    for (const k of Array.from(meta.knownNestSigs.keys())) {
      if (!currentNestKeys.has(k)) meta.knownNestSigs.delete(k);
    }
    const activeNestKeys = Array.from(currentNestKeys);

    // 2. Eggs: gate strictly to view cone for Live Controllers (never stream out-of-cone eggs)
    const allEggs: any[] = Array.isArray(snap.eggs) ? snap.eggs : [];
    const deltaEggs: any[] = [];
    const currentEggIds = new Set<string>();
    for (const e of allEggs) {
      if (!e || !e.id) continue;
      if (pawn && !isInNormalCone(e.x || 0, e.y || 0)) {
        continue;
      }
      currentEggIds.add(e.id);
      const eSig = `${Math.round((e.x || 0) * 20)},${Math.round((e.y || 0) * 20)}|${e.subspecies || ''}|${e.packId || ''}|${e.packHue ?? ''}|${e.supporter || ''}`;
      if (meta.knownEggSigs.get(e.id) !== eSig) {
        meta.knownEggSigs.set(e.id, eSig);
        deltaEggs.push(e);
      }
    }
    const removedEggIds: string[] = [];
    for (const oldId of Array.from(meta.knownEggSigs.keys())) {
      if (!currentEggIds.has(oldId)) {
        meta.knownEggSigs.delete(oldId);
        removedEggIds.push(oldId);
      }
    }
    const activeEggIds = Array.from(currentEggIds);

    // 3. Ground Carcasses / Nest Food (prey): gate to view cone (plus sniff range when actively sniffing for matching diets)
    const allPrey: any[] = Array.isArray(snap.prey) ? snap.prey : [];
    const deltaPrey: any[] = [];
    const currentPreyIds = new Set<string>();
    const canSniffPrey = Boolean(
      pawn && isPawnSniffing && (pawn.species === 'carnivore' || pawn.species === 'piscivore' || pawn.subspecies === 'Spinosaurus')
    );
    for (const p of allPrey) {
      if (!p || !p.id) continue;
      if ((p.calories ?? 0) <= 0.8) continue;
      if (pawn && !isInNormalCone(p.x || 0, p.y || 0) && !(canSniffPrey && isInSniffRange(p.x || 0, p.y || 0, 42))) {
        continue;
      }
      currentPreyIds.add(p.id);
      const pSig = `${Math.round((p.x || 0) * 20)},${Math.round((p.y || 0) * 20)}|${Math.round((p.calories || 0) / 3)}|${p.isRotten ? 1 : 0}|${p.isSpoiled ? 1 : 0}|${p.hasFlies ? 1 : 0}`;
      if (meta.knownPreySigs.get(p.id) !== pSig) {
        meta.knownPreySigs.set(p.id, pSig);
        deltaPrey.push(p);
      }
    }
    const removedPreyIds: string[] = [];
    for (const oldId of Array.from(meta.knownPreySigs.keys())) {
      if (!currentPreyIds.has(oldId)) {
        meta.knownPreySigs.delete(oldId);
        removedPreyIds.push(oldId);
      }
    }
    const activePreyIds = Array.from(currentPreyIds);

    // 4. Trees & Flora: strictly gate updates (and new spawns) to the controller's view cone (or herbivore sniff range)
    const allTrees: any[] = Array.isArray(snap.trees) ? snap.trees : [];
    const deltaTrees: any[] = [];
    const canSniffFlora = Boolean(pawn && isPawnSniffing && pawn.species === 'herbivore');
    for (const t of allTrees) {
      if (!t || !t.id) continue;
      if (pawn) {
        if (!isInNormalCone(t.x || 0, t.y || 0) && !(canSniffFlora && isInSniffRange(t.x || 0, t.y || 0, 42))) {
          continue;
        }
      }
      const tSig = `${Math.round((t.x || 0) * 10)},${Math.round((t.y || 0) * 10)}|${t.type || ''}|${Math.round((t.calories || 0) / 4)}|${t.growthStage ?? 2}|${t.isTrampled ? 1 : 0}|${t.isBroken ? 1 : 0}|${t.isSpoiled ? 1 : 0}|${t.trampleMode || ''}`;
      if (meta.knownTreeSigs.get(t.id) !== tSig) {
        meta.knownTreeSigs.set(t.id, tSig);
        deltaTrees.push(t);
      }
    }
    const removedTreeIds: string[] = [];
    if (Array.isArray(serverGameState.trees) && meta.knownTreeSigs.size > 0) {
      if (!snap._liveTreeIds) {
        snap._liveTreeIds = new Set(serverGameState.trees.map((t: any) => t?.id).filter(Boolean));
      }
      const liveTreeIds: Set<string> = snap._liveTreeIds;
      for (const oldId of Array.from(meta.knownTreeSigs.keys())) {
        if (!liveTreeIds.has(oldId)) {
          meta.knownTreeSigs.delete(oldId);
          removedTreeIds.push(oldId);
        }
      }
    }

    // 5. Tile Updates: strictly gate to the controller's view cone
    const allTiles: any[] = Array.isArray(snap.tileUpdates) ? snap.tileUpdates : [];
    const deltaTiles: any[] = [];
    for (const tu of allTiles) {
      if (!tu) continue;
      const tKey = `${tu.x}_${tu.y}`;
      if (pawn && !isInNormalCone(tu.x || 0, tu.y || 0)) {
        continue;
      }
      const tSig = `${tu.type || ''}|${tu.z ?? 0}|${tu.grassStage ?? 0}`;
      if (meta.knownTileSigs.get(tKey) !== tSig) {
        meta.knownTileSigs.set(tKey, tSig);
        deltaTiles.push(tu);
      }
    }
    if (meta.knownTileSigs.size > 1500) {
      meta.knownTileSigs.clear();
    }

    return {
      deltaNests,
      activeNestKeys,
      deltaEggs,
      removedEggIds,
      activeEggIds,
      deltaPrey,
      removedPreyIds,
      activePreyIds,
      deltaTrees,
      removedTreeIds,
      deltaTiles,
    };
  }

  filterMessageForClientHook = (message, meta) => {
    const snap = message?.snapshot;
    if (!snap || typeof snap !== 'object') return null;
    const bSeq = Number(message.broadcastSeq || 0);
    ensureClientCacheResetId(meta, snap.resetId);

    // For Host & Viewer clients, keep full map visibility while stripping redundant static metadata, one-shot effects, and delta-filtering non-moving objects
    if (meta.role !== 'controller') {
      if (message.type === 'sim_tick_characters' && Array.isArray(snap.dinos)) {
        const { dinos: deltaDinos, dinosPartial, visibleDinoIds } = stripStaticDinoMetaForClient(
          snap.dinos,
          meta,
          bSeq
        );
        const deltaDeceased = filterDeceasedForClient(
          snap.deceasedDinos || (serverGameState.deceasedDinos || []).slice(-12),
          meta,
          bSeq
        );
        const nextSnap: Record<string, any> = {
          ...snap,
          dinos: deltaDinos,
          dinosPartial,
          visibleDinoIds,
          vocals: filterOneShotEffectsForClient(snap.vocals || [], 'v', meta),
          shockwaves: filterOneShotEffectsForClient(snap.shockwaves || [], 'sw', meta),
          combatTexts: filterOneShotEffectsForClient(snap.combatTexts || [], 'ct', meta),
        };
        if (deltaDeceased !== undefined) {
          nextSnap.deceasedDinos = deltaDeceased;
        } else {
          delete nextSnap.deceasedDinos;
        }
        return {
          ...message,
          snapshot: nextSnap,
        };
      }
      if (message.type === 'sim_tick_food') {
        const {
          deltaNests,
          activeNestKeys,
          deltaEggs,
          removedEggIds,
          activeEggIds,
          deltaPrey,
          removedPreyIds,
          activePreyIds,
          deltaTrees,
          removedTreeIds,
          deltaTiles,
        } = filterStaticFoodObjectsForClient(snap, meta);
        return {
          ...message,
          snapshot: {
            ...snap,
            nestsPartial: true,
            nests: deltaNests,
            activeNestKeys,
            eggsPartial: true,
            eggs: deltaEggs,
            activeEggIds,
            ...(removedEggIds.length > 0 ? { removedEggIds } : {}),
            preyPartial: true,
            prey: deltaPrey,
            activePreyIds,
            ...(removedPreyIds.length > 0 ? { removedPreyIds } : {}),
            treesPartial: true,
            trees: deltaTrees,
            ...(removedTreeIds.length > 0 ? { removedTreeIds } : {}),
            ...(deltaTiles.length > 0 ? { tileUpdates: deltaTiles } : { tileUpdates: [] }),
          },
        };
      }
      return null;
    }

    const pawn = resolveControllerPossessedPawn(meta);
    const isLowData = Boolean(meta.lowDataMode);

    if (message.type === 'sim_tick_characters') {
      const deltaDeceased = filterDeceasedForClient(
        snap.deceasedDinos || (serverGameState.deceasedDinos || []).slice(-12),
        meta,
        bSeq
      );
      if (!pawn) {
        // In Character Select lobby: throttle character updates to ~2 Hz (every 6th character broadcast)
        if (bSeq > 0 && bSeq % 6 !== 0 && !deltaDeceased) {
          return '__SKIP__';
        }
        const allDinos: any[] = Array.isArray(snap.dinos) ? snap.dinos : [];
        const { dinos: deltaLobbyDinos, dinosPartial, visibleDinoIds } = stripStaticDinoMetaForClient(
          allDinos,
          meta,
          bSeq
        );
        const lobbySnap: Record<string, any> = {
          ...snap,
          dinos: deltaLobbyDinos,
          dinosPartial,
          visibleDinoIds,
          vocals: [],
          shockwaves: [],
          combatTexts: [],
        };
        if (deltaDeceased !== undefined) {
          lobbySnap.deceasedDinos = deltaDeceased;
        } else {
          delete lobbySnap.deceasedDinos;
        }
        return {
          ...message,
          viewConeCulledPct: 85,
          snapshot: lobbySnap,
        };
      }

      // Ultra-Low 5 KB/s Data Saver Mode: throttle adaptive 12-20 Hz character broadcast to 2 Hz
      const baseFpsTier = Number(message.fpsTier || 12);
      const saverDiv = baseFpsTier >= 20 ? 10 : 6;
      if (isLowData && bSeq > 0 && bSeq % saverDiv !== 0 && !deltaDeceased) {
        return '__SKIP__';
      }

      const allDinos: any[] = Array.isArray(snap.dinos) ? snap.dinos : [];
      const allVocals: any[] = Array.isArray(snap.vocals) ? snap.vocals : [];
      const allShockwaves: any[] = Array.isArray(snap.shockwaves) ? snap.shockwaves : [];
      const allCombatTexts: any[] = Array.isArray(snap.combatTexts) ? snap.combatTexts : [];

      // Strict View-Cone Culling for Live Controller:
      // Never stream visual updates or remote character statuses outside the view cone!
      // Only include own pawn, active grapple partner, and characters inside the true view cone.
      const culledDinos = allDinos.filter(
        (d) =>
          d &&
          (d.id === pawn.id ||
            d.grabTargetId === pawn.id ||
            d.grabbedById === pawn.id ||
            isPointInControllerViewCone(d.x || 0, d.y || 0, pawn, isLowData, false))
      );
      const {
        dinos: deltaCulledDinos,
        dinosPartial,
        visibleDinoIds,
      } = stripStaticDinoMetaForClient(culledDinos, meta, bSeq, pawn.id);

      // While actively sniffing, include minimal coordinate-only stubs (ZERO visual status fields!) for non-mud-masked
      // characters within sniff range so the sniff icon compass can point toward them without leaking visual states.
      if (isPawnActivelySniffing(pawn)) {
        const visibleSet = new Set<string>(visibleDinoIds);
        for (const d of allDinos) {
          if (!d || !d.id || visibleSet.has(d.id) || d.dead || (d.health ?? 0) <= 0) continue;
          if ((d.mudCoatTimer || 0) > 0) continue;
          if (Math.hypot((d.x || 0) - (pawn.x || 0), (d.y || 0) - (pawn.y || 0)) <= 42) {
            visibleDinoIds.push(d.id);
            visibleSet.add(d.id);
            deltaCulledDinos.push({
              id: d.id,
              x: d.x,
              y: d.y,
              species: d.species,
              subspecies: d.subspecies,
              packId: d.packId,
              health: d.health,
              maxHealth: d.maxHealth,
              dead: false,
              mudCoatTimer: 0,
            });
          }
        }
      }

      const dinoPosById = new Map<string, { x: number; y: number }>();
      for (const d of allDinos) {
        if (d && d.id) dinoPosById.set(d.id, { x: d.x || 0, y: d.y || 0 });
      }

      // Filter visual effects & floating status texts STRICTLY to the view cone (no 360-degree far bubble!)
      const culledVocals = filterOneShotEffectsForClient(
        allVocals.filter(
          (v) =>
            v &&
            (v.sourceId === pawn.id ||
              isPointInControllerViewCone(v.x || 0, v.y || 0, pawn, isLowData, true))
        ),
        'v',
        meta
      );
      const culledShockwaves = filterOneShotEffectsForClient(
        allShockwaves.filter((s) => s && isPointInControllerViewCone(s.x || 0, s.y || 0, pawn, isLowData, true)),
        'sw',
        meta
      );
      const culledCombatTexts = filterOneShotEffectsForClient(
        allCombatTexts.filter((c) => {
          if (!c) return false;
          if (c.targetDinoId && c.targetDinoId === pawn.id) return true;
          const pos = c.targetDinoId ? dinoPosById.get(c.targetDinoId) : undefined;
          const tx = pos ? pos.x : (c.x || 0);
          const ty = pos ? pos.y : (c.y || 0);
          return isPointInControllerViewCone(tx, ty, pawn, isLowData, true);
        }),
        'ct',
        meta
      );

      const totalCount = Math.max(
        1,
        allDinos.length + allVocals.length + allShockwaves.length + allCombatTexts.length
      );
      const keptCount =
        deltaCulledDinos.length + culledVocals.length + culledShockwaves.length + culledCombatTexts.length;
      const viewConeCulledPct = Math.max(
        0,
        Math.min(98, Math.round(((totalCount - keptCount) / totalCount) * 100))
      );

      const controllerSnap: Record<string, any> = {
        ...snap,
        fpsTier: isLowData ? 2 : baseFpsTier,
        dinos: deltaCulledDinos,
        dinosPartial: Boolean(dinosPartial || culledDinos.length < allDinos.length),
        visibleDinoIds,
        vocals: culledVocals,
        shockwaves: culledShockwaves,
        combatTexts: culledCombatTexts,
      };
      if (deltaDeceased !== undefined) {
        controllerSnap.deceasedDinos = deltaDeceased;
      } else {
        delete controllerSnap.deceasedDinos;
      }

      return {
        ...message,
        fpsTier: isLowData ? 2 : baseFpsTier,
        lowDataMode: isLowData,
        viewConeCulledPct,
        snapshot: controllerSnap,
      };
    }

    if (message.type === 'sim_tick_food') {
      const {
        deltaNests,
        activeNestKeys,
        deltaEggs,
        removedEggIds,
        activeEggIds,
        deltaPrey,
        removedPreyIds,
        activePreyIds,
        deltaTrees,
        removedTreeIds,
        deltaTiles,
      } = filterStaticFoodObjectsForClient(snap, meta, pawn, isLowData);

      if (!pawn) {
        if (bSeq > 0 && bSeq % 2 !== 0) {
          return '__SKIP__';
        }
        return {
          ...message,
          viewConeCulledPct: 95,
          snapshot: {
            tier: 'food',
            serverOnline: snap.serverOnline,
            serverSleeping: snap.serverSleeping,
            resetId: snap.resetId,
            weather: snap.weather,
            season: snap.season,
            timeOfDay: snap.timeOfDay,
            eggsPartial: true,
            eggs: deltaEggs,
            activeEggIds,
            ...(removedEggIds.length > 0 ? { removedEggIds } : {}),
            nestsPartial: true,
            nests: deltaNests,
            activeNestKeys,
            preyPartial: true,
            prey: deltaPrey,
            activePreyIds,
            ...(removedPreyIds.length > 0 ? { removedPreyIds } : {}),
            critters: [],
            fishes: [],
            bugs: [],
            hazards: [],
            treesPartial: true,
            trees: deltaTrees,
            ...(removedTreeIds.length > 0 ? { removedTreeIds } : {}),
            tileUpdates: [],
          },
        };
      }

      // Ultra-Low 5 KB/s Data Saver Mode: throttle food/flora updates to ~0.4 Hz (every 6th food broadcast)
      if (isLowData && bSeq > 0 && bSeq % 6 !== 0) {
        return '__SKIP__';
      }

      const allCritters: any[] = Array.isArray(snap.critters) ? snap.critters : [];
      const allFishes: any[] = Array.isArray(snap.fishes) ? snap.fishes : [];
      const allBugs: any[] = Array.isArray(snap.bugs) ? snap.bugs : [];
      const allHazards: any[] = Array.isArray(snap.hazards) ? snap.hazards : [];

      // Moving wildlife (critters, fishes, bugs, hazards) are streamed ONLY inside the view cone
      // (plus sniff range for fishes while a piscivore/Spinosaurus is actively sniffing)
      const canSniffFish = Boolean(
        isPawnActivelySniffing(pawn) && (pawn.species === 'piscivore' || pawn.subspecies === 'Spinosaurus')
      );
      const culledCritters = allCritters.filter(
        (c) => c && isPointInControllerViewCone(c.x || 0, c.y || 0, pawn, isLowData, false)
      );
      const culledFishes = allFishes.filter(
        (f) =>
          f &&
          (isPointInControllerViewCone(f.x || 0, f.y || 0, pawn, isLowData, false) ||
            (canSniffFish && Math.hypot((f.x || 0) - (pawn.x || 0), (f.y || 0) - (pawn.y || 0)) <= 40))
      );
      const culledBugs = allBugs.filter(
        (b) => b && isPointInControllerViewCone(b.x || 0, b.y || 0, pawn, isLowData, false)
      );
      const culledHazards = allHazards.filter(
        (h) => h && isPointInControllerViewCone(h.x || 0, h.y || 0, pawn, isLowData, false)
      );
      const culledTiles = isLowData ? [] : deltaTiles;

      const deltaDeceased = filterDeceasedForClient(
        (serverGameState.deceasedDinos || []).slice(-12),
        meta,
        bSeq
      );

      return {
        ...message,
        viewConeCulledPct: 95,
        snapshot: {
          tier: 'food',
          serverOnline: snap.serverOnline,
          serverSleeping: snap.serverSleeping,
          resetId: snap.resetId,
          weather: snap.weather,
          season: snap.season,
          timeOfDay: snap.timeOfDay,
          temperature: snap.temperature,
          humidity: snap.humidity,
          windSpeed: snap.windSpeed,
          windGust: snap.windGust,
          windDirection: snap.windDirection,
          eggsPartial: true,
          eggs: deltaEggs,
          activeEggIds,
          ...(removedEggIds.length > 0 ? { removedEggIds } : {}),
          nestsPartial: true,
          nests: deltaNests,
          activeNestKeys,
          treesPartial: true,
          trees: deltaTrees,
          ...(removedTreeIds.length > 0 ? { removedTreeIds } : {}),
          preyPartial: true,
          prey: deltaPrey,
          activePreyIds,
          ...(removedPreyIds.length > 0 ? { removedPreyIds } : {}),
          critters: culledCritters,
          fishes: culledFishes,
          bugs: culledBugs,
          hazards: culledHazards,
          ...(deltaDeceased !== undefined ? { deceasedDinos: deltaDeceased } : {}),
          ...(culledTiles.length > 0 ? { tileUpdates: culledTiles } : {}),
        },
      };
    }

    return null;
  };

  function allocateControllerSlot(normHandle: string): number {
    const existing = activeLiveControllers.get(normHandle);
    if (existing) return existing.slotIndex;
    const usedSlots = new Set<number>();
    for (const ctrl of activeLiveControllers.values()) {
      usedSlots.add(ctrl.slotIndex);
    }
    for (let s = 1; s <= MAX_LIVE_CONTROLLERS; s++) {
      if (!usedSlots.has(s)) return s;
    }
    return -1;
  }

  function serializeActiveControllers() {
    return Array.from(activeLiveControllers.values()).map((c) => ({
      slotIndex: c.slotIndex,
      handle: c.handle,
      displayHandle: c.displayHandle,
      possessedDinoId: c.possessedDinoId,
      subspecies: c.subspecies,
      lastSequence: c.lastSequence,
      lastProcessedSeq: c.lastProcessedSeq || c.lastSequence,
      vx: Number((c.inputState.vx || 0).toFixed(2)),
      vy: Number((c.inputState.vy || 0).toFixed(2)),
      isRunning: c.inputState.isRunning,
      lastHeartbeatMs: c.lastHeartbeatMs,
    }));
  }

  function serializeDinoForSnapshot(d: any) {
    return sanitizeDinoForTransport(d);
  }

  const r2 = (v: any) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
  const r1 = (v: any) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 10) / 10 : 0);

  // Ultra-compact fast-tick serializer (~280 bytes/AI dino vs 3,257 bytes/dino — 91% smaller per AI entity!)
  // For Live-Controlled player pawns (d.isLiveControlled), preserves 100% of gameplay, Nest Objective, egg incubation,
  // combat, stance, status effects, and Spirit gauge fields (omitting only the static 152-float genome array).
  function serializeDinoFastTick(d: any) {
    if (!d || typeof d !== 'object') return d;
    const out: Record<string, any> = {
      id: d.id,
      name: d.name,
      species: d.species,
      subspecies: d.subspecies,
      tier: d.tier,
      growthStage: d.growthStage || (d.isEggStage ? 'egg' : d.tier || 'hatchling'),
      isEggStage: Boolean(d.isEggStage),
      role: d.role,
      state: d.state || 'idle',
      actionState: d.actionState || 'idle',
      actionTimer: Math.round(d.actionTimer || 0),
      x: r2(d.x),
      y: r2(d.y),
      vx: r2(d.vx),
      vy: r2(d.vy),
      heading: r2(d.heading),
      facing: d.facing,
      size: r2(d.size || 1),
      age: Math.round(d.age || 0),
      maxAge: Math.round(d.maxAge || 20000),
      growthProgress: r2(d.growthProgress || 0),
      overallProgress: r2(d.overallProgress || 0),
      health: r1(d.health ?? 100),
      maxHealth: Math.round(d.maxHealth || 100),
      stamina: Math.round(d.stamina ?? 100),
      maxStamina: Math.round(d.maxStamina || 100),
      hunger: Math.round(d.hunger ?? 100),
      thirst: Math.round(d.thirst ?? 100),
      packId: d.packId,
      packHue: d.packHue,
      ringTraitsBitmask: d.ringTraitsBitmask || 0,
      isCrouchWalking: Boolean(d.isCrouchWalking),
      isNapping: Boolean(d.isNapping),
    };
    if (d.isInGrassCover) out.isInGrassCover = true;
    if (d.isBackingUp) out.isBackingUp = true;
    if (d.isMatriarch) {
      out.isMatriarch = true;
      if (typeof d.gestation === 'number') out.gestation = r1(d.gestation);
    }
    if (d.supporter) out.supporter = d.supporter;
    if (d.isLiveControlled) {
      out.isLiveControlled = true;
      out.possessedByControllerId = d.possessedByControllerId;
      out.controllerSlot = d.controllerSlot;
      out.lastProcessedSeq = d.lastProcessedSeq || d.lastRpcSequence || 0;
      out.lastProcessedActionSeq = d.lastProcessedActionSeq || 0;
      out.isPlayerRunning = Boolean(d.isPlayerRunning);
      out.ambushCharge = r2(d.ambushCharge || 0);
      out.ambushSprintTimer = Math.round(d.ambushSprintTimer || 0);
      out.ambushStaminaDiscount = r2(d.ambushStaminaDiscount || 0);
      out.eggIncubationTicks = d.isEggStage ? Math.round(d.eggIncubationTicks || 0) : 0;
      out.eggMaxTicks = Math.round(d.eggMaxTicks || 3600);
      if (d.eggWriggleAttempts) out.eggWriggleAttempts = d.eggWriggleAttempts;
      out.attackCooldown = Math.round(d.attackCooldown || 0);
      out.dazedTimer = Math.round(d.dazedTimer || 0);
      out.attackAnimTimer = Math.round(d.attackAnimTimer || 0);
      out.napDurationTicks = Math.round(d.napDurationTicks || 0);
      out.timeOutOfCombat = Math.round(d.timeOutOfCombat ?? 600);
      if (d.lastCombatTime) out.lastCombatTime = d.lastCombatTime;
      if (d.dietQuality !== undefined) out.dietQuality = r2(d.dietQuality);
      if (d.nestCoopScore !== undefined) out.nestCoopScore = r1(d.nestCoopScore);
      if (d.extractionReady) out.extractionReady = true;
      if (d.waterSourcesReportedCount) out.waterSourcesReportedCount = d.waterSourcesReportedCount;
      if (Array.isArray(d.reportedWaterIds) && d.reportedWaterIds.length > 0) out.reportedWaterIds = d.reportedWaterIds;
      if (d.foodSourcesReportedCount) out.foodSourcesReportedCount = d.foodSourcesReportedCount;
      if (Array.isArray(d.reportedFoodIds) && d.reportedFoodIds.length > 0) out.reportedFoodIds = d.reportedFoodIds;
      if (d.nestFeedCount) out.nestFeedCount = d.nestFeedCount;
      if (d.packCallsCount) out.packCallsCount = d.packCallsCount;
      if (d.nestDefendCount) out.nestDefendCount = d.nestDefendCount;
      if (d.homeNest) out.homeNest = d.homeNest;
      out.sniffActiveUntil = d.sniffActiveUntil && d.sniffActiveUntil > Date.now() ? d.sniffActiveUntil : 0;
      out.discoveredWaterPos = d.discoveredWaterPos || null;
      out.discoveredFoodPos = d.discoveredFoodPos || null;
      if (d.thought) out.thought = d.thought;
      if (d.groupSpiritLevel) out.groupSpiritLevel = d.groupSpiritLevel;
      out.bleedStacks = Math.round(d.bleedStacks || 0);
      out.bleedTimer = Math.round(d.bleedTimer || 0);
    } else if (d.isEggStage) {
      out.eggIncubationTicks = Math.round(d.eggIncubationTicks || 0);
      out.eggMaxTicks = Math.round(d.eggMaxTicks || 3600);
    }
    if (d.isNapping || d.napDurationTicks) {
      out.napDurationTicks = Math.round(d.napDurationTicks || 0);
    }
    if (d.vocalState) out.vocalState = d.vocalState;
    if (d.vocalTimer) out.vocalTimer = Math.round(d.vocalTimer);
    if (d.kills) out.kills = d.kills;
    if (d.dead) out.dead = true;
    if (d.isFlying !== undefined) out.isFlying = Boolean(d.isFlying);
    if (d.flightAltitude) out.flightAltitude = r1(d.flightAltitude);
    if (d.isRotationLocked) {
      out.isRotationLocked = true;
      out.lockedHeadingRad = r2(d.lockedHeadingRad);
    }
    if (d.grabTargetId) out.grabTargetId = d.grabTargetId;
    if (d.grabbedById) out.grabbedById = d.grabbedById;
    if (d.grappleStage) out.grappleStage = d.grappleStage;
    if (d.carriedCorpse) out.carriedCorpse = d.carriedCorpse;
    if (d.bleed) out.bleed = r1(d.bleed);
    if (d.bleedStacks && d.bleedStacks > 0) {
      out.bleedStacks = Math.round(d.bleedStacks);
      out.bleedTimer = Math.round(d.bleedTimer || 0);
    }
    if (d.dazedTimer && d.dazedTimer > 0) out.dazedTimer = Math.round(d.dazedTimer);
    if (d.mudCoatTimer && d.mudCoatTimer > 0) out.mudCoatTimer = Math.round(d.mudCoatTimer);
    if (d.stampedeTimer && d.stampedeTimer > 0) out.stampedeTimer = Math.round(d.stampedeTimer);
    if (d.growthSurgeTimer && d.growthSurgeTimer > 0) out.growthSurgeTimer = Math.round(d.growthSurgeTimer);
    if (d.dashBoostTimer && d.dashBoostTimer > 0) out.dashBoostTimer = Math.round(d.dashBoostTimer);
    if (d.attackAnimTimer && d.attackAnimTimer > 0) {
      out.attackAnimTimer = Math.round(d.attackAnimTimer);
      out.attackAnimType = d.attackAnimType;
    }
    if (
      d.anatomicalDamage &&
      (d.isLiveControlled ||
        d.anatomicalDamage.limbFractured ||
        d.anatomicalDamage.organHemorrhage ||
        d.anatomicalDamage.tailLacerated ||
        d.anatomicalDamage.headConcussed ||
        d.anatomicalDamage.structuralBroken ||
        (d.anatomicalDamage.limbIntegrity ?? 100) < 100 ||
        (d.anatomicalDamage.organIntegrity ?? 100) < 100 ||
        (d.anatomicalDamage.tailIntegrity ?? 100) < 100)
    ) {
      out.anatomicalDamage = {
        headIntegrity: Math.round(d.anatomicalDamage.headIntegrity ?? 100),
        organIntegrity: Math.round(d.anatomicalDamage.organIntegrity ?? 100),
        limbIntegrity: Math.round(d.anatomicalDamage.limbIntegrity ?? 100),
        tailIntegrity: Math.round(d.anatomicalDamage.tailIntegrity ?? 100),
        structuralIntegrity: Math.round(d.anatomicalDamage.structuralIntegrity ?? 100),
        headConcussed: Boolean(d.anatomicalDamage.headConcussed),
        organHemorrhage: Boolean(d.anatomicalDamage.organHemorrhage),
        limbFractured: Boolean(d.anatomicalDamage.limbFractured),
        tailLacerated: Boolean(d.anatomicalDamage.tailLacerated),
        structuralBroken: Boolean(d.anatomicalDamage.structuralBroken),
      };
    } else if (d.isLiveControlled) {
      out.anatomicalDamage = null;
    }
    if (d.groupSpirit !== undefined) out.groupSpirit = r1(d.groupSpirit);
    if (d.groupSpiritMax !== undefined) out.groupSpiritMax = Math.round(d.groupSpiritMax);
    if (d.groupSpiritLevel !== undefined) out.groupSpiritLevel = d.groupSpiritLevel;
    if (d.spiritEvolutionReady) out.spiritEvolutionReady = true;
    if (d.isAncientOne) out.isAncientOne = true;
    if (d.spiritSubspecies) out.spiritSubspecies = d.spiritSubspecies;
    if (d.targetSpiritSubspecies) {
      out.targetSpiritSubspecies = d.targetSpiritSubspecies;
      out.spiritEvolutionProgress = r2(d.spiritEvolutionProgress || 0);
    }
    if (d.evolvedSubspeciesId) {
      out.evolvedSubspeciesId = d.evolvedSubspeciesId;
      out.evolvedSubspeciesName = d.evolvedSubspeciesName;
      out.evolvedSubspeciesTitle = d.evolvedSubspeciesTitle;
      out.spiritEvolutionProgress = r1(d.spiritEvolutionProgress ?? 100);
    }
    if (d.spiritPopupPending) out.spiritPopupPending = true;
    if (d.packSpirit) out.packSpirit = r1(d.packSpirit);
    if (d.packSpiritMax) out.packSpiritMax = Math.round(d.packSpiritMax);
    if (d.spiritContribution) out.spiritContribution = r1(d.spiritContribution);
    if (d.evolvedSubspecies) {
      out.evolvedSubspecies = d.evolvedSubspecies;
      out.evolvedSubspeciesName = d.evolvedSubspeciesName;
      out.subspeciesGrowthProgress = r1(d.subspeciesGrowthProgress || 0);
    }
    if (d.spiritUnlockPending) out.spiritUnlockPending = true;
    if (Array.isArray(d.unlockedAncientSkills) && d.unlockedAncientSkills.length > 0) {
      out.unlockedAncientSkills = d.unlockedAncientSkills;
    }
    if (d.ancientSkillPoints !== undefined) {
      out.ancientSkillPoints = Math.round(d.ancientSkillPoints);
    }
    if (d.ancientEvolutionPath) {
      out.ancientEvolutionPath = d.ancientEvolutionPath;
    }
    if (d.skillObjectiveProgress && Object.keys(d.skillObjectiveProgress).length > 0) {
      out.skillObjectiveProgress = d.skillObjectiveProgress;
    }
    if (Array.isArray(d.completedSkillObjectives) && d.completedSkillObjectives.length > 0) {
      out.completedSkillObjectives = d.completedSkillObjectives;
    }
    if (d.frenzyBuffTimer && d.frenzyBuffTimer > 0) {
      out.frenzyBuffTimer = Math.round(d.frenzyBuffTimer);
    }
    if (d.sanctuaryWardTimer && d.sanctuaryWardTimer > 0) {
      out.sanctuaryWardTimer = Math.round(d.sanctuaryWardTimer);
    }
    return out;
  }

  function collectDynamicTileUpdates() {
    const updates: any[] = [];
    const grid = serverGameState.grid;
    const dinos = serverGameState.dinos;
    if (!Array.isArray(grid) || !Array.isArray(dinos)) return updates;
    const checkedKeys = new Set<number>();
    const gridLen = grid.length;
    for (let di = 0; di < dinos.length; di++) {
      const d = dinos[di];
      if (!d || d.dead) continue;
      const cx = Math.floor(d.x || 0);
      const cy = Math.floor(d.y || 0);
      for (let ox = -4; ox <= 4; ox++) {
        const x = cx + ox;
        if (x < 0 || x >= gridLen) continue;
        const col = grid[x];
        if (!Array.isArray(col)) continue;
        for (let oy = -4; oy <= 4; oy++) {
          const y = cy + oy;
          if (y < 0 || y >= col.length) continue;
          const tileKey = (x << 10) | y;
          if (checkedKeys.has(tileKey)) continue;
          checkedKeys.add(tileKey);
          const t = col[y];
          if (!t || !t.trampledTimer || t.trampledTimer <= 0) continue;
          const hasSubTileWear =
            Array.isArray(t.subTileWear) && t.subTileWear.some((w: number) => w > 0.08);
          const hasSubTileTypes =
            Array.isArray(t.subTileTypes) && t.subTileTypes.some((st: any) => st != null);
          if (hasSubTileWear || hasSubTileTypes || (t.trampleWear && t.trampleWear > 0.08)) {
            updates.push({
              x,
              y,
              type: t.type,
              z: r2(t.z),
              grassStage: t.grassStage,
              grassCalories: t.grassCalories ? Math.round(t.grassCalories) : 0,
              trampleWear: t.trampleWear ? r2(t.trampleWear) : 0,
              ...(hasSubTileWear
                ? { subTileWear: t.subTileWear!.map((w: number) => r2(w || 0)) }
                : {}),
              ...(hasSubTileTypes ? { subTileTypes: t.subTileTypes } : {}),
            });
            if (updates.length >= 32) return updates;
          }
        }
      }
    }
    return updates;
  }

  function buildTieredCharactersPayload(fpsTier = 12) {
    return {
      tier: 'characters',
      fpsTier,
      serverOnline: isServerSimulationOnline,
      serverSleeping: isServerSleeping,
      resetId: currentEcosystemResetId,
      ticks: serverGameState.ticks,
      speedMultiplier: serverGameState.speedMultiplier,
      windSpeed: r2((serverGameState as any).windSpeed ?? 0.45),
      windGust: r2((serverGameState as any).windGust ?? 0.15),
      windDirection: r2((serverGameState as any).windDirection ?? 0.35),
      dinos: (serverGameState.dinos || []).map(serializeDinoFastTick),
      vocals: serverGameState.vocals || [],
      shockwaves: serverGameState.shockwaves || [],
      combatTexts: serverGameState.combatTexts || [],
      deceasedDinos: (serverGameState.deceasedDinos || []).slice(-12).map(serializeCompactDeceasedDino),
    };
  }

  function serializeCompactEgg(e: any) {
    if (!e || typeof e !== 'object') return e;
    return {
      id: e.id,
      x: r2(e.x),
      y: r2(e.y),
      size: r2(e.size || 0.3),
      species: e.species,
      subspecies: e.subspecies,
      packId: e.packId,
      packHue: e.packHue,
      packPattern: e.packPattern,
      timer: Math.round(e.timer || 0),
      maxTimer: Math.round(e.maxTimer || 3600),
      supporter: e.supporter,
      quality: r2(e.quality || 0.5),
      boneDensity: r2(e.boneDensity ?? 0.5),
      olfactoryReceptor: r2(e.olfactoryReceptor ?? 0.5),
      metabolicEfficiency: r2(e.metabolicEfficiency ?? 0.5),
      staminaDecayRate: r2(e.staminaDecayRate ?? 0.5),
      maxSprintSpeed: r2(e.maxSprintSpeed ?? 0.5),
      jawTensionThreshold: r2(e.jawTensionThreshold ?? 0.5),
      turningAgility: r2(e.turningAgility ?? 0.5),
      packCohesionAffinity: r2(e.packCohesionAffinity ?? 0.5),
    };
  }

  function serializeCompactEntity(ent: any) {
    if (!ent || typeof ent !== 'object') return ent;
    const out: Record<string, any> = {
      id: ent.id,
      x: r2(ent.x),
      y: r2(ent.y),
      type: ent.type,
    };
    if (typeof ent.vx === 'number') out.vx = r2(ent.vx);
    if (typeof ent.vy === 'number') out.vy = r2(ent.vy);
    if (typeof ent.heading === 'number') out.heading = r2(ent.heading);
    if (typeof ent.size === 'number') out.size = r2(ent.size);
    if (typeof ent.calories === 'number') out.calories = Math.round(ent.calories);
    if (typeof ent.maxCalories === 'number') out.maxCalories = Math.round(ent.maxCalories);
    if (typeof ent.health === 'number') out.health = r1(ent.health);
    if (typeof ent.maxHealth === 'number') out.maxHealth = Math.round(ent.maxHealth);
    if (ent.foodCategory) out.foodCategory = ent.foodCategory;
    if (ent.corpseType) out.corpseType = ent.corpseType;
    if (ent.dinoName) out.dinoName = ent.dinoName;
    if (ent.tier) out.tier = ent.tier;
    if (ent.isRotten) out.isRotten = true;
    if (ent.isSpoiled) out.isSpoiled = true;
    if (ent.isBile) out.isBile = true;
    if (ent.isHighQuality) out.isHighQuality = true;
    if (ent.hasSpiritPower) {
      out.hasSpiritPower = true;
      out.spiritValue = r1(ent.spiritValue || 12);
    }
    if (ent.hasSpiritPressure) {
      out.hasSpiritPressure = true;
      out.spiritValue = r1(ent.spiritValue || 28);
    }
    if (ent.fromAncientOne) {
      out.fromAncientOne = true;
      out.spiritValue = r1(ent.spiritValue || 28);
    }
    if (ent.subspecies) out.subspecies = ent.subspecies;
    if (ent.species) out.species = ent.species;
    if (ent.state) out.state = ent.state;
    if (ent.poolId) out.poolId = ent.poolId;
    if (ent.color) out.color = ent.color;
    if (typeof ent.wiggle === 'number') out.wiggle = r2(ent.wiggle);
    if (typeof ent.depth === 'number') out.depth = r2(ent.depth);
    if (ent.targetEggId) out.targetEggId = ent.targetEggId;
    return out;
  }

  // Tier 4 (2.5 Hz delta / 0.1 Hz full): Critters, Fishes, Bugs, Prey, Eggs, Nests, Delta Trees
  function serializeCompactTreeCached(t: any) {
    const cal = Math.round(t.calories || 0);
    const maxCal = Math.round(t.maxCalories || 0);
    const gs = t.growthStage ?? 2;
    const tramp = t.isTrampled ? 1 : 0;
    const brk = t.isBroken ? 1 : 0;
    const sp = t.isSpoiled ? 1 : 0;
    const tm = t.trampleMode || '';
    const cool = t.eatenCooldownUntil ? Math.round(t.eatenCooldownUntil) : 0;
    const spir = t.hasSpiritPower ? 1 : 0;
    const sig = `${cal}|${gs}|${tramp}|${brk}|${sp}|${tm}|${cool}|${spir}`;
    if (t._netCompact && t._netCompactSig === sig) {
      return t._netCompact;
    }
    const compact = {
      id: t.id,
      x: r2(t.x),
      y: r2(t.y),
      size: r2(t.size),
      type: t.type,
      calories: cal,
      maxCalories: maxCal,
      isHighQuality: t.isHighQuality ? true : undefined,
      quality: t.quality ? r2(t.quality) : undefined,
      hasSpiritPower: t.hasSpiritPower ? true : undefined,
      spiritValue: t.spiritValue ? r1(t.spiritValue) : undefined,
      growthStage: t.growthStage,
      isTrampled: Boolean(t.isTrampled),
      isBroken: t.isBroken ? true : undefined,
      isSpoiled: t.isSpoiled ? true : undefined,
      trampleMode: t.trampleMode || undefined,
      fallAngle: t.fallAngle ? r2(t.fallAngle) : undefined,
      fallenDirection: t.fallenDirection !== undefined ? r2(t.fallenDirection) : undefined,
      trampleWear: t.trampleWear ? r2(t.trampleWear) : undefined,
      eatenCooldownUntil: cool || undefined,
    };
    t._netCompact = compact;
    t._netCompactSig = sig;
    return compact;
  }

  function buildTieredFoodPayload(includeAllTrees = false) {
    const allTrees = serverGameState.trees || [];
    const nowMs = Date.now();
    const treesToSend = includeAllTrees
      ? allTrees
      : allTrees.filter(
          (t) =>
            t &&
            (t.isTrampled ||
              t.isBroken ||
              t.isSpoiled ||
              (t.calories !== undefined && t.maxCalories !== undefined && t.calories < t.maxCalories) ||
              t.isHighQuality ||
              ((t as any).lastTrampleMs && (t as any).lastTrampleMs > nowMs - 8000) ||
              (t.eatenCooldownUntil && t.eatenCooldownUntil > nowMs - 8000))
        );
    return {
      tier: 'food',
      serverOnline: isServerSimulationOnline,
      serverSleeping: isServerSleeping,
      resetId: currentEcosystemResetId,
      weather: serverGameState.weather,
      season: serverGameState.season,
      timeOfDay: r2(serverGameState.timeOfDay),
      temperature: r1(serverGameState.temperature),
      humidity: r1(serverGameState.humidity),
      windSpeed: r2((serverGameState as any).windSpeed ?? 0.45),
      windGust: r2((serverGameState as any).windGust ?? 0.15),
      windDirection: r2((serverGameState as any).windDirection ?? 0.35),
      weatherTimer: serverGameState.weatherTimer,
      seasonTimer: serverGameState.seasonTimer,
      generation: serverGameState.generation,
      topMatriarchLineage: serverGameState.topMatriarchLineage,
      census: serverGameState.census,
      eggs: (serverGameState.eggs || []).map(serializeCompactEgg),
      nests: serverGameState.nests || [],
      critters: (serverGameState.critters || []).map(serializeCompactEntity),
      fishes: (serverGameState.fishes || []).map(serializeCompactEntity),
      bugs: (serverGameState.bugs || []).slice(0, 16).map(serializeCompactEntity),
      prey: (serverGameState.prey || []).map(serializeCompactEntity),
      hazards: serverGameState.hazards || [],
      treesPartial: !includeAllTrees,
      trees: treesToSend.map(serializeCompactTreeCached),
      ...(includeAllTrees
        ? {
            deceasedDinos: (serverGameState.deceasedDinos || []).slice(-15),
            logs: (serverGameState.logs || []).slice(0, 12),
            tileUpdates: collectDynamicTileUpdates(),
          }
        : {}),
    };
  }

  function buildAuthoritativeSnapshotPayload() {
    return {
      tier: 'full',
      serverOnline: isServerSimulationOnline,
      serverSleeping: isServerSleeping,
      resetId: currentEcosystemResetId,
      weather: serverGameState.weather,
      season: serverGameState.season,
      timeOfDay: serverGameState.timeOfDay,
      temperature: serverGameState.temperature,
      humidity: serverGameState.humidity,
      weatherTimer: serverGameState.weatherTimer,
      seasonTimer: serverGameState.seasonTimer,
      generation: serverGameState.generation,
      topMatriarchLineage: serverGameState.topMatriarchLineage,
      speedMultiplier: serverGameState.speedMultiplier,
      ticks: serverGameState.ticks,
      census: serverGameState.census,
      dinos: (serverGameState.dinos || []).map(serializeDinoForSnapshot),
      eggs: serverGameState.eggs || [],
      waterPools: serverGameState.waterPools || [],
      nests: serverGameState.nests || [],
      burrows: serverGameState.burrows || [],
      prey: serverGameState.prey || [],
      critters: serverGameState.critters || [],
      fishes: serverGameState.fishes || [],
      bugs: serverGameState.bugs || [],
      trees: (serverGameState.trees || []).map((t) => ({
        id: t.id,
        x: Number(t.x.toFixed(2)),
        y: Number(t.y.toFixed(2)),
        size: t.size,
        type: t.type,
        calories: t.calories,
        maxCalories: t.maxCalories,
        isHighQuality: t.isHighQuality,
        quality: t.quality,
        hasSpiritPower: t.hasSpiritPower,
        spiritValue: t.spiritValue,
        growthStage: t.growthStage,
        isTrampled: t.isTrampled,
        trampleWear: t.trampleWear,
        eatenCooldownUntil: t.eatenCooldownUntil,
      })),
      hazards: serverGameState.hazards || [],
      shockwaves: serverGameState.shockwaves || [],
      vocals: serverGameState.vocals || [],
      combatTexts: serverGameState.combatTexts || [],
      deceasedDinos: (serverGameState.deceasedDinos || []).slice(-40),
      archivedGroups: (serverGameState.archivedGroups || []).slice(0, 30),
      logs: (serverGameState.logs || []).slice(0, 25),
      tileUpdates: collectDynamicTileUpdates(),
    };
  }

  function compactGridForInit(grid: any[][]) {
    return getCachedCompactedGrid(grid);
  }

  function buildWorldInitPayload(cachedResetId = 0) {
    const hasValidClientCache =
      cachedResetId > 0 && cachedResetId === currentEcosystemResetId;
    const snap = buildAuthoritativeSnapshotPayload();

    if (hasValidClientCache) {
      return {
        ok: true,
        success: true,
        mapCached: true,
        serverOnline: isServerSimulationOnline,
        serverSleeping: isServerSleeping,
        manuallyStoppedByHost,
        resetId: currentEcosystemResetId,
        serverNow: Date.now(),
        serverTick: serverTotalTicks,
        snapshot: snap,
      };
    }

    return {
      ok: true,
      success: true,
      mapCached: false,
      serverOnline: isServerSimulationOnline,
      serverSleeping: isServerSleeping,
      manuallyStoppedByHost,
      resetId: currentEcosystemResetId,
      serverNow: Date.now(),
      serverTick: serverTotalTicks,
      grid: compactGridForInit(serverGameState.grid),
      rocks: serverGameState.rocks || [],
      waterPools: serverGameState.waterPools || [],
      nests: serverGameState.nests || [],
      burrows: serverGameState.burrows || [],
      migrationPath: serverGameState.migrationPath || [],
      trails: serverGameState.trails || [],
      clouds: serverGameState.clouds || [],
      snapshot: snap,
    };
  }

  // Full Authoritative World Init Endpoint (supports cachedResetId so cached clients only download live server settings & entities)
  app.get('/api/world/init', (req, res) => {
    try {
      const role = String(req.query.role || 'viewer').toLowerCase();
      if (role === 'host' || role === 'controller') {
        wakeServerActivity(role);
      }
      const cachedResetId = Number(req.query.cachedResetId || 0);
      const payloadObj = buildWorldInitPayload(cachedResetId);
      const jsonStr = safeStringifyWorldState(payloadObj);
      const byteLen = Buffer.byteLength(jsonStr, 'utf-8');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('X-Uncompressed-Bytes', String(byteLen));
      res.setHeader('Content-Length', String(byteLen));
      res.send(jsonStr);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'World init fetch failed' });
    }
  });

  // On-Demand Character Details Endpoint (fetches full genome, traits, mutation log, thought, and stats when inspecting a character in UI)
  app.get('/api/dino/:id', (req, res) => {
    try {
      const targetId = String(req.params.id || '').trim();
      if (!targetId) {
        res.status(400).json({ success: false, error: 'Missing dino id' });
        return;
      }
      const dino: any =
        (serverGameState.dinos || []).find((d: any) => d && d.id === targetId) ||
        (serverGameState.deceasedDinos || []).find((d: any) => d && d.id === targetId);
      if (!dino) {
        res.status(404).json({ success: false, error: 'Dinosaur not found' });
        return;
      }
      res.json({
        success: true,
        dino: {
          id: dino.id,
          name: dino.name,
          species: dino.species,
          subspecies: dino.subspecies,
          evolvedSubspecies: dino.evolvedSubspecies,
          tier: dino.tier,
          role: dino.role,
          isMatriarch: dino.isMatriarch,
          packId: dino.packId,
          packHue: dino.packHue,
          packPattern: dino.packPattern,
          health: dino.health,
          maxHealth: dino.maxHealth,
          stamina: dino.stamina,
          maxStamina: dino.maxStamina,
          hunger: dino.hunger,
          thirst: dino.thirst,
          age: dino.age,
          maxAge: dino.maxAge,
          size: dino.size,
          kills: dino.kills,
          thought: dino.thought,
          traits: dino.traits,
          genome: dino.genome,
          boneDensity: dino.boneDensity,
          olfactoryReceptor: dino.olfactoryReceptor,
          metabolicEfficiency: dino.metabolicEfficiency,
          staminaDecayRate: dino.staminaDecayRate,
          maxSprintSpeed: dino.maxSprintSpeed,
          jawTensionThreshold: dino.jawTensionThreshold,
          turningAgility: dino.turningAgility,
          packCohesionAffinity: dino.packCohesionAffinity,
          mutationLog: dino.mutationLog,
          paleoData: dino.paleoData,
          anatomicalDamage: dino.anatomicalDamage,
          dietQuality: dino.dietQuality,
          nestCoopScore: dino.nestCoopScore,
          groupSpirit: dino.groupSpirit,
          evolvedSubspeciesId: dino.evolvedSubspeciesId,
          evolvedSubspeciesName: dino.evolvedSubspeciesName,
          evolvedSubspeciesTitle: dino.evolvedSubspeciesTitle,
          spiritEvolutionProgress: dino.spiritEvolutionProgress,
          unlockedAncientSkills: dino.unlockedAncientSkills,
          ancientSkillPoints: dino.ancientSkillPoints,
          ancientEvolutionPath: dino.ancientEvolutionPath,
          skillObjectiveProgress: dino.skillObjectiveProgress,
          completedSkillObjectives: dino.completedSkillObjectives,
          skills: dino.skills,
          mass: dino.mass,
          strikePower: dino.strikePower,
          armorDensity: dino.armorDensity,
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to inspect dinosaur' });
    }
  });

  app.post('/api/sponsors/action', (req, res) => {
    try {
      wakeServerActivity('controller');
      const action = req.body?.action;
      if (!action) {
        res.status(400).json({ success: false, error: 'Missing action' });
        return;
      }
      const handle = formatHandle(action.viewerName || 'sponsor');
      // Execute directly on authoritative serverGameState
      applyActionToSimulation(action, serverGameState, serverCallbacks);
      hydrateDinoObjects(serverGameState.dinos);

      const enrichedAction = {
        ...action,
        details: {
          ...(action.details || {}),
          isRemoteEcho: true,
        },
      };
      broadcastTikTokEvent({
        id: action.id || makeEventId('sp_act'),
        type: 'sponsor_action',
        username: handle,
        nickname: handle.replace(/^@/, ''),
        sponsorAction: enrichedAction,
        timestamp: Date.now(),
      });
      res.json({ success: true, serverNow: Date.now(), serverTick: serverTotalTicks });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Action relay error' });
    }
  });

  // Live Sponsor Leaderboard & Hall of Fame Endpoint
  app.get('/api/sponsors/leaderboard', (_req, res) => {
    try {
      const now = Date.now();
      for (const [key, ctrl] of activeLiveControllers.entries()) {
        if (now - ctrl.lastHeartbeatMs > CONTROLLER_TIMEOUT_MS) {
          activeLiveControllers.delete(key);
        }
      }

      const dinoById = new Map<string, any>();
      for (const d of serverGameState.dinos || []) {
        if (d && d.id) dinoById.set(d.id, d);
      }

      const activeControllers = Array.from(activeLiveControllers.values())
        .sort((a, b) => a.slotIndex - b.slotIndex)
        .map((c) => {
          const pawn = c.possessedDinoId ? dinoById.get(c.possessedDinoId) : null;
          return {
            slotIndex: c.slotIndex,
            handle: c.handle,
            displayHandle: c.displayHandle,
            possessedDinoId: c.possessedDinoId,
            dinoName: pawn?.name || null,
            subspecies: pawn?.subspecies || c.subspecies || null,
            tier: pawn?.tier || 'juvenile',
            healthPct: pawn ? Math.round(((pawn.health || 0) / Math.max(1, pawn.maxHealth || 100)) * 100) : 100,
            kills: pawn?.kills || (pawn?.experiences as any)?.kills || 0,
            isRunning: c.inputState.isRunning,
            lastHeartbeatMs: c.lastHeartbeatMs,
          };
        });

      const store = readSponsorProfilesStore();
      const topSponsors: any[] = [];
      const hallOfFame: any[] = [];

      for (const [handleKey, profile] of Object.entries(store)) {
        if (!profile || typeof profile !== 'object') continue;
        const savedDinos: any[] = Array.isArray(profile.savedDinos) ? profile.savedDinos : [];
        let sponsorKills = 0;
        let sponsorExtractions = Number(profile.totalExtractions || 0);
        for (const sd of savedDinos) {
          const dKills = Number(sd?.kills || sd?.dino?.experiences?.kills || 0);
          const dExtractions = Number(sd?.extractionsCompleted || 1);
          sponsorKills += dKills;
          hallOfFame.push({
            id: sd.id,
            sponsorHandle: profile.displayHandle || profile.handle || handleKey,
            name: sd.name || sd?.dino?.name || 'Survivor',
            subspecies: sd.subspecies || sd?.dino?.subspecies || 'Trex',
            species: sd.species || sd?.dino?.species || 'carnivore',
            tier: sd.tier || sd?.dino?.tier || 'adult',
            kills: dKills,
            extractionsCompleted: dExtractions,
            dnaQualityBonus: Number(sd.dnaQualityBonus || 0),
            mutationTier: Number(sd.mutationTier || 0),
            savedAt: Number(sd.savedAt || profile.updatedAt || now),
          });
        }
        if (savedDinos.length > sponsorExtractions) {
          sponsorExtractions = savedDinos.length;
        }
        topSponsors.push({
          handle: handleKey,
          displayHandle: profile.displayHandle || profile.handle || handleKey,
          currentStreak: Number(profile.currentStreak || 1),
          bestStreak: Number(profile.bestStreak || 1),
          extractionStreak: Number(profile.extractionStreak || 0),
          bestExtractionStreak: Number(profile.bestExtractionStreak || profile.extractionStreak || 0),
          totalExtractions: sponsorExtractions,
          totalKills: sponsorKills,
          totalDnaShards: Number(profile.totalDnaShards || 0),
          expMultiplier: Number(profile.expMultiplier || profile.streakGrowthMultiplier || 1.0),
          savedDinosCount: savedDinos.length,
          updatedAt: Number(profile.updatedAt || 0),
        });
      }

      topSponsors.sort((a, b) => {
        if (b.bestExtractionStreak !== a.bestExtractionStreak) return b.bestExtractionStreak - a.bestExtractionStreak;
        if (b.totalExtractions !== a.totalExtractions) return b.totalExtractions - a.totalExtractions;
        if (b.totalKills !== a.totalKills) return b.totalKills - a.totalKills;
        return b.totalDnaShards - a.totalDnaShards;
      });

      hallOfFame.sort((a, b) => {
        if (b.extractionsCompleted !== a.extractionsCompleted) return b.extractionsCompleted - a.extractionsCompleted;
        if (b.kills !== a.kills) return b.kills - a.kills;
        return b.dnaQualityBonus - a.dnaQualityBonus;
      });

      res.json({
        success: true,
        maxControllers: MAX_LIVE_CONTROLLERS,
        activeControllers,
        topSponsors: topSponsors.slice(0, 30),
        hallOfFame: hallOfFame.slice(0, 30),
        serverNow: now,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Leaderboard query failed' });
    }
  });

  // Shared Authoritative RPC Processors (invoked by both WebSocket /ws frames and HTTP /api/rpc/* endpoints)
  function executeRpcConnect(params: {
    handle?: string;
    simId?: string;
    displayName?: string;
    avatarUrl?: string;
    savedDinos?: any[];
    profile?: any;
    handshakeId?: string;
  }) {
    wakeServerActivity('controller');
    const rawHandle = String(params.handle || '').trim();
    const simId = String(params.simId || 'live_host');
    const incomingDisplayName = String(params.displayName || '').trim();
    const incomingAvatarUrl = String(params.avatarUrl || '').trim();
    const incomingSavedDinos = Array.isArray(params.savedDinos)
      ? params.savedDinos
      : Array.isArray(params.profile?.savedDinos)
        ? params.profile.savedDinos
        : [];
    if (!rawHandle) {
      return {
        statusCode: 400,
        body: { ok: false, success: false, error: 'TikTok @handle is required to join Live Control.' },
      };
    }
    const displayHandle = formatHandle(rawHandle);
    const normHandle = displayHandle.toLowerCase();
    const cleanKey = normHandle.replace(/^@+/, '');
    const now = Date.now();

    for (const [key, ctrl] of activeLiveControllers.entries()) {
      if (now - ctrl.lastHeartbeatMs > CONTROLLER_TIMEOUT_MS) {
        activeLiveControllers.delete(key);
      }
    }

    const slotIndex = allocateControllerSlot(cleanKey);
    if (slotIndex === -1) {
      return {
        statusCode: 429,
        body: {
          ok: false,
          success: false,
          error: `All ${MAX_LIVE_CONTROLLERS} Live Controller slots are currently full. Please wait for a slot to open.`,
          maxControllers: MAX_LIVE_CONTROLLERS,
        },
      };
    }

    const existingCtrl = activeLiveControllers.get(cleanKey);
    const store = readSponsorProfilesStore();
    const existingProf = store[normHandle];
    const sessionToken =
      existingProf?.sessionToken ||
      existingCtrl?.sessionToken ||
      `tt_ver_${now.toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

    // Check if this sponsor already has an active LIVE-CONTROLLED dinosaur on the authoritative server
    // (Never hijack wild AI hatchlings that merely share a TikTok supporter tag!)
    let activePawn: any = null;
    if (existingCtrl?.possessedDinoId) {
      activePawn = (serverGameState.dinos || []).find(
        (d) => d && !d.dead && d.health > 0 && d.isLiveControlled && d.id === existingCtrl.possessedDinoId
      );
    }
    if (!activePawn) {
      activePawn = (serverGameState.dinos || []).find(
        (d) =>
          d &&
          !d.dead &&
          d.health > 0 &&
          d.isLiveControlled &&
          d.possessedByControllerId &&
          d.possessedByControllerId.toLowerCase().replace(/^@+/, '') === cleanKey
      );
    }

    if (activePawn) {
      activePawn.name = displayHandle;
      activePawn.supporter = displayHandle;
      activePawn.isLiveControlled = true;
      activePawn.possessedByControllerId = cleanKey;
      activePawn.playerControlledUntil = now + 65000;
      activePawn.lastControllerHeartbeatMs = now;
      activePawn.target = null;
      activePawn.activeHuntTarget = undefined;
      activePawn.targetFood = undefined;
    }
    bindControllerWsMeta(cleanKey, activePawn?.id);

    if (activePawn) {
      activePawn.lastRpcSequence = 0;
      (activePawn as any).lastProcessedSeq = 0;
    }

    const controller: ServerPlayerController = {
      slotIndex,
      handle: cleanKey,
      displayHandle,
      sessionToken,
      simId,
      possessedDinoId: activePawn ? activePawn.id : null,
      subspecies: activePawn?.subspecies || existingCtrl?.subspecies || null,
      lastSequence: 0,
      lastProcessedSeq: 0,
      inputState: existingCtrl?.inputState || {
        vx: 0,
        vy: 0,
        isRunning: false,
        isCrouching: false,
        isChargingHeavy: false,
        heavyChargeRatio: 0,
      },
      connectedAt: existingCtrl?.connectedAt || now,
      lastHeartbeatMs: now,
      lastMoveInputMs: now,
      pawnSnapshot: activePawn ? sanitizeDinoForTransport(activePawn) : existingCtrl?.pawnSnapshot,
    };
    activeLiveControllers.set(cleanKey, controller);

    const todayDate = new Date(now);
    const todayStr = `${todayDate.getFullYear()}-${String(todayDate.getMonth() + 1).padStart(2, '0')}-${String(todayDate.getDate()).padStart(2, '0')}`;
    const yestDate = new Date(now - 86400000);
    const yesterdayStr = `${yestDate.getFullYear()}-${String(yestDate.getMonth() + 1).padStart(2, '0')}-${String(yestDate.getDate()).padStart(2, '0')}`;

    // Merge server savedDinos with any client-provided savedDinos so DNA saves are never lost on reconnect
    const dinoMap = new Map<string, any>();
    for (const sd of existingProf?.savedDinos || []) {
      if (sd && sd.id) dinoMap.set(sd.id, { ...sd, name: displayHandle });
    }
    for (const sd of incomingSavedDinos) {
      if (sd && sd.id) {
        const prev = dinoMap.get(sd.id);
        if (!prev || Number(sd.savedAt || 0) >= Number(prev.savedAt || 0)) {
          dinoMap.set(sd.id, { ...sd, name: displayHandle });
        }
      }
    }
    const mergedSavedDinos = Array.from(dinoMap.values())
      .sort((a: any, b: any) => Number(b.savedAt || 0) - Number(a.savedAt || 0))
      .slice(0, 12);

    let streakIncreased = false;
    let profile: any;
    if (!existingProf) {
      profile = {
        handle: normHandle,
        displayHandle,
        displayName: incomingDisplayName || displayHandle.replace(/^@/, ''),
        avatarUrl: incomingAvatarUrl || undefined,
        currentStreak: Math.max(1, Number(params.profile?.currentStreak || 1)),
        bestStreak: Math.max(1, Number(params.profile?.bestStreak || 1)),
        extractionStreak: Math.max(0, Number(params.profile?.extractionStreak || 0)),
        bestExtractionStreak: Math.max(0, Number(params.profile?.bestExtractionStreak || 0)),
        sessionStreak: Math.max(1, Number(params.profile?.sessionStreak || 1)),
        expMultiplier: Number(params.profile?.expMultiplier || 1.05),
        streakGrowthMultiplier: Number(params.profile?.streakGrowthMultiplier || 1.05),
        lastLoginDate: todayStr,
        totalLogins: Math.max(1, Number(params.profile?.totalLogins || 1)),
        totalDnaShards: Math.max(6, Number(params.profile?.totalDnaShards ?? 6)),
        totalExtractions: Math.max(mergedSavedDinos.length, Number(params.profile?.totalExtractions || 0)),
        savedDinos: mergedSavedDinos,
        tiktokVerified: true,
        sessionToken,
        updatedAt: now,
      };
    } else {
      let currentStreak = Math.max(Number(existingProf.currentStreak || 1), Number(params.profile?.currentStreak || 1));
      let totalLogins = Math.max(Number(existingProf.totalLogins || 1), Number(params.profile?.totalLogins || 1));
      let bonusShards = 0;
      if (existingProf.lastLoginDate === todayStr) {
        // already logged in today
      } else if (existingProf.lastLoginDate === yesterdayStr) {
        currentStreak += 1;
        totalLogins += 1;
        streakIncreased = true;
        bonusShards = 2;
      } else if (existingProf.lastLoginDate) {
        currentStreak = 1;
        totalLogins += 1;
        bonusShards = 1;
      }
      const bestStreak = Math.max(Number(existingProf.bestStreak || 1), currentStreak);
      const extractionStreak = Math.max(
        Number(existingProf.extractionStreak || 0),
        Number(params.profile?.extractionStreak || 0)
      );
      const sessionStreak = Math.max(
        Number(existingProf.sessionStreak || 1),
        Number(params.profile?.sessionStreak || 1)
      );
      const mult = Number(
        Math.min(
          3.5,
          1.05 + (Math.max(1, currentStreak) - 1) * 0.08 + extractionStreak * 0.22 + Math.max(0, sessionStreak - 1) * 0.12
        ).toFixed(2)
      );
      profile = {
        ...existingProf,
        handle: normHandle,
        displayHandle,
        displayName: incomingDisplayName || existingProf.displayName || displayHandle.replace(/^@/, ''),
        avatarUrl: incomingAvatarUrl || existingProf.avatarUrl,
        currentStreak,
        bestStreak,
        extractionStreak,
        bestExtractionStreak: Math.max(
          Number(existingProf.bestExtractionStreak || 0),
          Number(params.profile?.bestExtractionStreak || 0),
          extractionStreak
        ),
        sessionStreak,
        expMultiplier: mult,
        streakGrowthMultiplier: mult,
        lastLoginDate: todayStr,
        totalLogins,
        totalDnaShards:
          Math.max(Number(existingProf.totalDnaShards ?? 6), Number(params.profile?.totalDnaShards ?? 6)) +
          bonusShards,
        totalExtractions: Math.max(
          mergedSavedDinos.length,
          Number(existingProf.totalExtractions || 0),
          Number(params.profile?.totalExtractions || 0)
        ),
        savedDinos: mergedSavedDinos,
        tiktokVerified: true,
        sessionToken,
        updatedAt: now,
      };
    }

    store[normHandle] = profile;
    writeSponsorProfilesStore(store);

    return {
      statusCode: 200,
      displayHandle,
      sessionToken,
      body: {
        ok: true,
        success: true,
        handshakeConfirmed: true,
        handshakeId: params.handshakeId || `hs_conn_${now}`,
        controllerSlot: slotIndex,
        maxControllers: MAX_LIVE_CONTROLLERS,
        sessionToken,
        displayHandle,
        streakIncreased,
        controller: {
          controllerId: sessionToken,
          handle: displayHandle,
          slotIndex,
          maxControllers: MAX_LIVE_CONTROLLERS,
          possessedDinoId: controller.possessedDinoId,
          lastSequence: controller.lastSequence,
        },
        activePawn: activePawn ? serializeDinoForSnapshot(activePawn) : null,
        profile,
        activeControllers: serializeActiveControllers(),
        snapshot: buildAuthoritativeSnapshotPayload(),
        serverNow: now,
        serverTick: serverTotalTicks,
      },
    };
  }

  function executeRpcPossess(params: {
    handle?: string;
    simId?: string;
    dinoId?: string;
    incomingDino?: any;
    subspecies?: string;
    handshakeId?: string;
  }) {
    wakeServerActivity('controller');
    const rawHandle = String(params.handle || '').trim();
    const simId = String(params.simId || 'live_host');
    const dinoId = String(params.dinoId || '');
    const incomingDino = params.incomingDino || null;
    if (!rawHandle || (!dinoId && !incomingDino?.id)) {
      return {
        statusCode: 400,
        body: { ok: false, success: false, error: 'Missing handle or target dinoId for Pawn Possession.' },
      };
    }

    const displayHandle = formatHandle(rawHandle);
    const normHandle = displayHandle.toLowerCase();
    const cleanKey = normHandle.replace(/^@+/, '');
    const now = Date.now();
    const resolvedDinoId = dinoId || incomingDino.id;

    // Never allow a client resync RPC to resurrect an already-deceased dinosaur unless intentionally hatching a new egg
    const alreadyDeceased = (serverGameState.deceasedDinos || []).find(
      (dec) => dec && dec.id === resolvedDinoId
    );
    if (alreadyDeceased && (!incomingDino || !incomingDino.isEggStage)) {
      return {
        statusCode: 200,
        body: {
          ok: false,
          success: false,
          dead: true,
          deceasedRecord: alreadyDeceased,
          deceasedDinos: (serverGameState.deceasedDinos || []).slice(-12),
          serverNow: now,
          serverTick: serverTotalTicks,
        },
      };
    }

    let ctrl = activeLiveControllers.get(cleanKey);
    if (!ctrl) {
      const slotIndex = allocateControllerSlot(cleanKey);
      if (slotIndex === -1) {
        return {
          statusCode: 429,
          body: { ok: false, success: false, error: 'All 20 Live Controller slots are full.' },
        };
      }
      ctrl = {
        slotIndex,
        handle: cleanKey,
        displayHandle,
        sessionToken: `rpc_tok_${now.toString(36)}`,
        simId,
        possessedDinoId: resolvedDinoId,
        subspecies: incomingDino?.subspecies || params.subspecies || null,
        lastSequence: 0,
        lastProcessedSeq: 0,
        inputState: { vx: 0, vy: 0, isRunning: false, isCrouching: false, isChargingHeavy: false, heavyChargeRatio: 0 },
        connectedAt: now,
        lastHeartbeatMs: now,
        lastMoveInputMs: now,
        pawnSnapshot: incomingDino || undefined,
        spawnedAtMs: incomingDino ? now : undefined,
      };
      activeLiveControllers.set(cleanKey, ctrl);
    } else {
      ctrl.possessedDinoId = resolvedDinoId;
      ctrl.subspecies = incomingDino?.subspecies || params.subspecies || ctrl.subspecies;
      ctrl.lastSequence = 0;
      ctrl.lastProcessedSeq = 0;
      ctrl.lastHeartbeatMs = now;
      ctrl.lastMoveInputMs = now;
      if (incomingDino) {
        ctrl.pawnSnapshot = incomingDino;
        ctrl.spawnedAtMs = now;
      }
    }

    if (incomingDino) {
      incomingDino.id = resolvedDinoId;
      incomingDino.name = displayHandle;
      incomingDino.supporter = displayHandle;
      incomingDino.isLiveControlled = true;
      incomingDino.possessedByControllerId = cleanKey;
      incomingDino.playerControlledUntil = now + 65000;
      incomingDino.lastControllerHeartbeatMs = now;
      incomingDino.sessionSpawnTime = now;
      incomingDino.dead = false;
      incomingDino.health = Math.max(50, Number(incomingDino.health || incomingDino.maxHealth || 145));

      if (Array.isArray(serverGameState.deceasedDinos)) {
        serverGameState.deceasedDinos = serverGameState.deceasedDinos.filter(
          (dec) => dec.id !== resolvedDinoId
        );
      }
      serverGameState.dinos = (serverGameState.dinos || []).filter((d) => {
        const dPoss = (d.possessedByControllerId || '').toLowerCase().replace(/^@+/, '');
        const dSupp = (d.supporter || '').toLowerCase().replace(/^@+/, '');
        if (dPoss === cleanKey && d.id !== resolvedDinoId) {
          return false;
        }
        if (dSupp === cleanKey && d.isLiveControlled && d.id !== resolvedDinoId) {
          return false;
        }
        return true;
      });
    } else {
      for (const d of serverGameState.dinos) {
        const dPossessed = (d.possessedByControllerId || '').toLowerCase().replace(/^@+/, '');
        if (dPossessed === cleanKey && d.id !== resolvedDinoId) {
          d.isLiveControlled = false;
          d.possessedByControllerId = undefined;
          d.playerControlledUntil = 0;
        }
      }
    }

    const existingIslandPawn = serverGameState.dinos.find(
      (d) => d && d.id === resolvedDinoId && !d.dead && d.health > 0
    );

    if (incomingDino && !existingIslandPawn) {
      const targetSub = incomingDino.subspecies || 'Trex';
      const targetSpecies = incomingDino.species || 'carnivore';
      const targetPack = incomingDino.packId;
      let eggIdx = serverGameState.eggs.findIndex(
        (e) =>
          (e.subspecies === targetSub || (targetPack && e.packId === targetPack)) &&
          e.supporter &&
          e.supporter.toLowerCase().replace(/^@+/, '') === cleanKey
      );
      if (eggIdx === -1) {
        eggIdx = serverGameState.eggs.findIndex(
          (e) => e.subspecies === targetSub || (targetPack && e.packId === targetPack)
        );
      }
      if (eggIdx === -1) {
        eggIdx = serverGameState.eggs.findIndex((e) => e.species === targetSpecies);
      }
      if (eggIdx !== -1) {
        const consumedEgg = serverGameState.eggs[eggIdx];
        incomingDino.x = consumedEgg.x;
        incomingDino.y = consumedEgg.y;
        incomingDino.packId = consumedEgg.packId || incomingDino.packId;
        incomingDino.packHue = consumedEgg.packHue ?? incomingDino.packHue;
        incomingDino.packPattern = consumedEgg.packPattern || incomingDino.packPattern;
        incomingDino.isEggStage = true;
        incomingDino.growthStage = 'egg';
        incomingDino.tier = 'hatchling';
        incomingDino.size = 0.28;
        incomingDino.vx = 0;
        incomingDino.vy = 0;
        incomingDino.eggIncubationTicks = Math.min(2400, Math.max(900, consumedEgg.timer || 1800));
        incomingDino.eggMaxTicks = Math.max(incomingDino.eggIncubationTicks, consumedEgg.maxTimer || 2400);
        incomingDino.eggWriggleAttempts = 0;
        const packNest = serverGameState.nests.find(
          (n) => n.packId === consumedEgg.packId || n.subspecies === targetSub || n.species === targetSpecies
        );
        if (packNest) {
          incomingDino.homeNest = { x: packNest.x, y: packNest.y };
        } else if (!incomingDino.homeNest) {
          incomingDino.homeNest = { x: consumedEgg.x, y: consumedEgg.y };
        }
        serverGameState.eggs.splice(eggIdx, 1);
      } else {
        const fallbackNest =
          serverGameState.nests.find(
            (n) => n.subspecies === targetSub || (targetPack && n.packId === targetPack)
          ) ||
          serverGameState.nests.find((n) => n.species === targetSpecies) ||
          serverGameState.nests[0];
        const matriarchAnchor = serverGameState.dinos.find(
          (d) => !d.dead && d.health > 0 && d.subspecies === targetSub && d.isMatriarch
        ) || serverGameState.dinos.find((d) => !d.dead && d.health > 0 && d.subspecies === targetSub);
        if (fallbackNest) {
          const nx = fallbackNest.x + (fallbackNest.width ? fallbackNest.width * 0.5 : 0.5);
          const ny = fallbackNest.y + (fallbackNest.height ? fallbackNest.height * 0.5 : 0.5);
          incomingDino.homeNest = { x: nx, y: ny };
          incomingDino.x = nx;
          incomingDino.y = ny;
          incomingDino.packId = fallbackNest.packId || incomingDino.packId;
          incomingDino.packHue = fallbackNest.packHue ?? incomingDino.packHue;
        } else if (matriarchAnchor) {
          const anchorPos = matriarchAnchor.homeNest || { x: matriarchAnchor.x, y: matriarchAnchor.y };
          incomingDino.homeNest = { x: anchorPos.x, y: anchorPos.y };
          incomingDino.x = anchorPos.x;
          incomingDino.y = anchorPos.y;
          incomingDino.packId = matriarchAnchor.packId || incomingDino.packId;
          incomingDino.packHue = matriarchAnchor.packHue ?? incomingDino.packHue;
        }
        incomingDino.isEggStage = true;
        incomingDino.growthStage = 'egg';
        incomingDino.tier = 'hatchling';
        incomingDino.size = 0.28;
        incomingDino.vx = 0;
        incomingDino.vy = 0;
        incomingDino.eggIncubationTicks = Math.min(2400, Math.max(900, incomingDino.eggIncubationTicks || 1800));
        incomingDino.eggMaxTicks = Math.max(incomingDino.eggIncubationTicks, incomingDino.eggMaxTicks || 2400);
        incomingDino.eggWriggleAttempts = 0;
      }

      applyActionToSimulation(
        {
          type: 'deploySponsorDino',
          viewerName: displayHandle,
          targetDinoId: resolvedDinoId,
          details: { dino: incomingDino, controllerSlot: ctrl.slotIndex },
          createdAt: now,
        },
        serverGameState,
        serverCallbacks
      );

      let verifyPawn = serverGameState.dinos.find((d) => d.id === resolvedDinoId);
      if (!verifyPawn) {
        serverGameState.dinos.push(incomingDino);
        verifyPawn = incomingDino;
      }
      verifyPawn.x = incomingDino.x;
      verifyPawn.y = incomingDino.y;
      verifyPawn.isEggStage = true;
      verifyPawn.growthStage = 'egg';
      verifyPawn.size = 0.28;
      verifyPawn.vx = 0;
      verifyPawn.vy = 0;
      verifyPawn.eggIncubationTicks = incomingDino.eggIncubationTicks;
      verifyPawn.eggMaxTicks = incomingDino.eggMaxTicks;
      verifyPawn.isLiveControlled = true;
      verifyPawn.possessedByControllerId = cleanKey;
      verifyPawn.playerControlledUntil = now + 65000;
      verifyPawn.lastControllerHeartbeatMs = now;
      verifyPawn.lastRpcSequence = 0;
      (verifyPawn as any).lastProcessedSeq = 0;
      ctrl.pawnSnapshot = sanitizeDinoForTransport(verifyPawn);
    } else {
      applyActionToSimulation(
        {
          type: 'possessPawn',
          viewerName: displayHandle,
          targetDinoId: resolvedDinoId,
          details: { controllerSlot: ctrl.slotIndex },
          createdAt: now,
        },
        serverGameState,
        serverCallbacks
      );
      const existingPawn = serverGameState.dinos.find((d) => d.id === resolvedDinoId);
      if (existingPawn) {
        existingPawn.isLiveControlled = true;
        existingPawn.possessedByControllerId = cleanKey;
        existingPawn.playerControlledUntil = now + 65000;
        existingPawn.lastControllerHeartbeatMs = now;
        existingPawn.lastRpcSequence = 0;
        (existingPawn as any).lastProcessedSeq = 0;
        ctrl.pawnSnapshot = sanitizeDinoForTransport(existingPawn);
      }
    }

    hydrateDinoObjects(serverGameState.dinos);
    persistAuthoritativeWorldStateToDisk();

    const store = readSponsorProfilesStore();
    const profile = store[normHandle];
    if (profile && incomingDino) {
      profile.sessionStreak = Number(profile.sessionStreak || 1) + 1;
      profile.expMultiplier = incomingDino.expMultiplier || profile.expMultiplier || 1.05;
      profile.streakGrowthMultiplier = profile.expMultiplier;
      profile.updatedAt = now;
      store[normHandle] = profile;
      writeSponsorProfilesStore(store);
    }

    const possessedPawn = serverGameState.dinos.find((d) => d.id === resolvedDinoId);
    bindControllerWsMeta(cleanKey, resolvedDinoId);
    const compactCharactersSnap = {
      ...buildTieredCharactersPayload(),
      eggs: (serverGameState.eggs || []).map(serializeCompactEgg),
      nests: serverGameState.nests || [],
    };

    broadcastDirectSse({
      type: 'sim_tick_characters',
      serverOnline: isServerSimulationOnline,
      serverSleeping: isServerSleeping,
      serverNow: now,
      serverTick: serverTotalTicks,
      resetId: currentEcosystemResetId,
      activeControllers: serializeActiveControllers(),
      snapshot: compactCharactersSnap,
    });

    return {
      statusCode: 200,
      body: {
        ok: true,
        success: true,
        handshakeConfirmed: true,
        handshakeId: params.handshakeId || `hs_possess_${now}`,
        possessedDinoId: resolvedDinoId,
        controllerSlot: ctrl.slotIndex,
        controller: {
          controllerId: ctrl.sessionToken,
          handle: displayHandle,
          slotIndex: ctrl.slotIndex,
          maxControllers: MAX_LIVE_CONTROLLERS,
          possessedDinoId: resolvedDinoId,
          lastSequence: ctrl.lastSequence,
        },
        pawn: possessedPawn ? serializeDinoForSnapshot(possessedPawn) : null,
        profile: profile || null,
        snapshot: compactCharactersSnap,
        activeControllers: serializeActiveControllers(),
        serverNow: now,
        serverTick: serverTotalTicks,
      },
    };
  }

  function executeRpcMove(params: {
    handle?: string;
    dinoId?: string;
    seq?: number;
    vx?: number;
    vy?: number;
    isRunning?: boolean;
    isLowerCoG?: boolean;
    isRotationLocked?: boolean;
    isBackingUp?: boolean;
    lockedHeadingRad?: number;
    clientX?: number;
    clientY?: number;
    heading?: number;
    gazeHeading?: number;
  }) {
    wakeServerActivity('controller');
    const rawHandle = String(params.handle || 'sponsor');
    const displayHandle = formatHandle(rawHandle);
    const cleanKey = displayHandle.toLowerCase().replace(/^@+/, '');
    const dinoId = String(params.dinoId || '');
    const seq = Number(params.seq || 0);
    const rawVx = Number(params.vx || 0);
    const rawVy = Number(params.vy || 0);
    const isRunning = Boolean(params.isRunning);
    const isLowerCoG = params.isLowerCoG !== undefined ? Boolean(params.isLowerCoG) : undefined;
    const isRotationLocked =
      typeof params.isRotationLocked === 'boolean' ? params.isRotationLocked : undefined;
    const isBackingUp =
      typeof params.isBackingUp === 'boolean' ? params.isBackingUp : undefined;
    const lockedHeadingRad =
      typeof params.lockedHeadingRad === 'number' ? params.lockedHeadingRad : undefined;
    const clientX = typeof params.clientX === 'number' ? params.clientX : undefined;
    const clientY = typeof params.clientY === 'number' ? params.clientY : undefined;
    const heading = typeof params.heading === 'number' ? params.heading : undefined;
    const gazeHeading = typeof params.gazeHeading === 'number' ? params.gazeHeading : undefined;
    const now = Date.now();

    const mag = Math.hypot(rawVx, rawVy);
    const isStopCommand = mag <= 0.04;
    const clampScale = mag > 1.0 ? 1.0 / mag : 1.0;
    const vx = isStopCommand ? 0 : Number((rawVx * clampScale).toFixed(4));
    const vy = isStopCommand ? 0 : Number((rawVy * clampScale).toFixed(4));
    const effectiveRun = isStopCommand ? false : isRunning;

    let ctrl = activeLiveControllers.get(cleanKey);
    const matchedPawn = (serverGameState.dinos || []).find(
      (d) =>
        d &&
        !d.dead &&
        d.health > 0 &&
        ((dinoId && d.id === dinoId) ||
          (d.possessedByControllerId && d.possessedByControllerId.toLowerCase().replace(/^@+/, '') === cleanKey) ||
          (d.supporter && d.supporter.toLowerCase().replace(/^@+/, '') === cleanKey))
    );

    if (!ctrl && matchedPawn) {
      const slotIndex = allocateControllerSlot(cleanKey);
      if (slotIndex !== -1) {
        ctrl = {
          slotIndex,
          handle: cleanKey,
          displayHandle,
          sessionToken: `rpc_tok_${now.toString(36)}`,
          simId: 'live_host',
          possessedDinoId: matchedPawn.id,
          subspecies: matchedPawn.subspecies || null,
          lastSequence: seq,
          inputState: {
            vx,
            vy,
            isRunning: effectiveRun,
            isCrouching: Boolean(matchedPawn.isCrouchWalking),
            isChargingHeavy: false,
            heavyChargeRatio: 0,
          },
          connectedAt: now,
          lastHeartbeatMs: now,
          lastMoveInputMs: now,
        };
        activeLiveControllers.set(cleanKey, ctrl);
      }
    }

    // Drop late in-flight non-zero move packets arriving right after nap_start so they never cancel a freshly started nap
    if (
      !isStopCommand &&
      matchedPawn &&
      (matchedPawn.isNapping || matchedPawn.state === 'sleeping') &&
      typeof (matchedPawn as any).lastNapStartedMs === 'number' &&
      now - (matchedPawn as any).lastNapStartedMs < 650
    ) {
      if (ctrl) {
        ctrl.inputState.vx = 0;
        ctrl.inputState.vy = 0;
        ctrl.inputState.isRunning = false;
      }
      return {
        statusCode: 200,
        body: { ok: true, success: true, droppedStale: true, ackSeq: ctrl?.lastSequence || seq, serverNow: now },
      };
    }

    if (ctrl) {
      if (!isStopCommand && seq > 0 && seq < ctrl.lastSequence && ctrl.lastSequence - seq < 50) {
        return {
          statusCode: 200,
          body: { ok: true, success: true, droppedStale: true, ackSeq: ctrl.lastSequence, serverNow: now },
        };
      }
      if (seq > 0) {
        if (ctrl.lastSequence > seq && ctrl.lastSequence - seq >= 50) {
          ctrl.lastSequence = seq;
          ctrl.lastProcessedSeq = seq;
        } else {
          ctrl.lastSequence = Math.max(ctrl.lastSequence, seq);
          ctrl.lastProcessedSeq = Math.max(ctrl.lastProcessedSeq || 0, seq);
        }
      }
      ctrl.lastHeartbeatMs = now;
      ctrl.lastMoveInputMs = now;
      (ctrl as any).lastMovePacketDrainedAt = now;
      if (!ctrl.inputQueue) ctrl.inputQueue = [];
      ctrl.inputQueue.length = 0;
      if (matchedPawn) {
        ctrl.possessedDinoId = matchedPawn.id;
        matchedPawn.isLiveControlled = true;
        matchedPawn.possessedByControllerId = cleanKey;
        matchedPawn.playerControlledUntil = now + 65000;
        matchedPawn.lastControllerHeartbeatMs = now;
        matchedPawn.lastRpcSequence = ctrl.lastSequence;
        (matchedPawn as any).lastProcessedSeq = ctrl.lastProcessedSeq || seq;
      }
      ctrl.inputState.vx = isStopCommand ? 0 : vx;
      ctrl.inputState.vy = isStopCommand ? 0 : vy;
      ctrl.inputState.isRunning = isStopCommand ? false : effectiveRun;
    }
    bindControllerWsMeta(cleanKey, dinoId || ctrl?.possessedDinoId || matchedPawn?.id);

    applyActionToSimulation(
      {
        type: 'playerMove',
        viewerName: displayHandle,
        targetDinoId: dinoId || ctrl?.possessedDinoId || matchedPawn?.id || '',
        details: {
          vx,
          vy,
          isRunning: effectiveRun,
          isLowerCoG,
          isRotationLocked,
          isBackingUp,
          lockedHeadingRad,
          clientX,
          clientY,
          heading,
          gazeHeading,
          seq,
        },
        createdAt: now,
      },
      serverGameState,
      serverCallbacks
    );

    const ackPawn =
      matchedPawn ||
      (serverGameState.dinos || []).find(
        (d) => d && d.id === (dinoId || ctrl?.possessedDinoId)
      );

    return {
      statusCode: 200,
      body: {
        ok: true,
        success: true,
        ackSeq: seq,
        lastProcessedSeq: ctrl?.lastProcessedSeq || seq,
        serverX: ackPawn ? Number(ackPawn.x.toFixed(3)) : undefined,
        serverY: ackPawn ? Number(ackPawn.y.toFixed(3)) : undefined,
        serverHeading: ackPawn ? Number((ackPawn.heading || 0).toFixed(4)) : undefined,
        serverNow: now,
        serverTick: serverTotalTicks,
      },
    };
  }

  function executeRpcAction(params: {
    handle?: string;
    dinoId?: string;
    actionId?: string;
    mode?: 'tap' | 'hold';
    seq?: number;
    actionKey?: string;
    details?: any;
  }) {
    wakeServerActivity('controller');
    const rawHandle = String(params.handle || 'sponsor');
    const displayHandle = formatHandle(rawHandle);
    const cleanKey = displayHandle.toLowerCase().replace(/^@+/, '');
    const dinoId = String(params.dinoId || '');
    const actionId = String(params.actionId || '');
    const mode = String(params.mode || 'tap') as 'tap' | 'hold';
    const seq = Number(params.seq || 0);
    const now = Date.now();

    let ctrl = activeLiveControllers.get(cleanKey);
    const matchedPawn = (serverGameState.dinos || []).find(
      (d) =>
        d &&
        !d.dead &&
        d.health > 0 &&
        ((dinoId && d.id === dinoId) ||
          (d.possessedByControllerId && d.possessedByControllerId.toLowerCase().replace(/^@+/, '') === cleanKey) ||
          (d.supporter && d.supporter.toLowerCase().replace(/^@+/, '') === cleanKey))
    );

    if (!ctrl && matchedPawn) {
      const slotIndex = allocateControllerSlot(cleanKey);
      if (slotIndex !== -1) {
        ctrl = {
          slotIndex,
          handle: cleanKey,
          displayHandle,
          sessionToken: `rpc_tok_${now.toString(36)}`,
          simId: 'live_host',
          possessedDinoId: matchedPawn.id,
          subspecies: matchedPawn.subspecies || null,
          lastSequence: seq,
          lastProcessedSeq: seq,
          inputState: {
            vx: matchedPawn.playerInputVx || 0,
            vy: matchedPawn.playerInputVy || 0,
            isRunning: Boolean(matchedPawn.isPlayerRunning),
            isCrouching: Boolean(matchedPawn.isCrouchWalking),
            isChargingHeavy: false,
            heavyChargeRatio: 0,
          },
          connectedAt: now,
          lastHeartbeatMs: now,
          lastMoveInputMs: now,
        };
        activeLiveControllers.set(cleanKey, ctrl);
      }
    }

    if (ctrl) {
      ctrl.lastHeartbeatMs = now;
      if (seq > 0) {
        if (ctrl.lastSequence > seq && ctrl.lastSequence - seq >= 50) {
          ctrl.lastSequence = seq;
          ctrl.lastProcessedSeq = seq;
        } else {
          ctrl.lastSequence = Math.max(ctrl.lastSequence, seq);
          ctrl.lastProcessedSeq = Math.max(ctrl.lastProcessedSeq || 0, seq);
        }
      }
      if (matchedPawn) {
        ctrl.possessedDinoId = matchedPawn.id;
        matchedPawn.isLiveControlled = true;
        matchedPawn.possessedByControllerId = cleanKey;
        matchedPawn.playerControlledUntil = now + 65000;
        matchedPawn.lastControllerHeartbeatMs = now;
        matchedPawn.lastRpcSequence = ctrl.lastSequence;
        (matchedPawn as any).lastProcessedSeq = ctrl.lastProcessedSeq;
        if (seq > 0) {
          (matchedPawn as any).lastProcessedActionSeq = Math.max(
            Number((matchedPawn as any).lastProcessedActionSeq || 0),
            seq
          );
        }
      }
      if (actionId === 'charge_heavy_start') {
        ctrl.inputState.isChargingHeavy = true;
      } else if (
        actionId === 'charge_heavy_cancel' ||
        actionId === 'attack_heavy' ||
        actionId === 'attack_light'
      ) {
        ctrl.inputState.isChargingHeavy = false;
      } else if (actionId === 'nap_start') {
        ctrl.inputState.vx = 0;
        ctrl.inputState.vy = 0;
        ctrl.inputState.isRunning = false;
        ctrl.inputState.isChargingHeavy = false;
        if (ctrl.inputQueue) {
          ctrl.inputQueue.length = 0;
        }
      }
    }

    const actionKey = params.actionKey || params.details?.actionKey;
    const resolvedActionDinoId = dinoId || matchedPawn?.id || ctrl?.possessedDinoId || '';
    bindControllerWsMeta(cleanKey, resolvedActionDinoId);

    applyActionToSimulation(
      {
        id: actionKey,
        type: 'playerAction',
        viewerName: displayHandle,
        targetDinoId: resolvedActionDinoId,
        details: {
          actionId: actionId as any,
          mode,
          seq,
          ...(params.details || {}),
          actionKey,
        },
        createdAt: now,
      },
      serverGameState,
      serverCallbacks
    );

    const updatedActionPawn = (serverGameState.dinos || []).find(
      (d) => d && !d.dead && d.health > 0 && d.id === resolvedActionDinoId
    );
    if (updatedActionPawn && seq > 0) {
      (updatedActionPawn as any).lastProcessedActionSeq = Math.max(
        Number((updatedActionPawn as any).lastProcessedActionSeq || 0),
        seq
      );
    }
    const compactSnapAfterAction = buildTieredCharactersPayload();

    return {
      statusCode: 200,
      body: {
        ok: true,
        success: true,
        handshakeConfirmed: true,
        handshakeId: params.actionKey || `hs_act_${seq}_${now}`,
        ackSeq: seq,
        actionId,
        pawn: updatedActionPawn ? serializeDinoFastTick(updatedActionPawn) : null,
        snapshot: compactSnapAfterAction,
        serverNow: now,
        serverTick: serverTotalTicks,
      },
    };
  }

  function executeRpcRelease(params: {
    handle?: string;
    dinoId?: string;
    removeDino?: boolean;
    disconnect?: boolean;
    extract?: boolean;
    savedDino?: any;
    savedDinos?: any[];
    profile?: any;
    handshakeId?: string;
  }) {
    const rawHandle = String(params.handle || 'sponsor');
    const displayHandle = formatHandle(rawHandle);
    const normHandle = displayHandle.toLowerCase();
    const cleanKey = normHandle.replace(/^@+/, '');
    const dinoId = String(params.dinoId || '');
    const removeDino = Boolean(params.removeDino || params.disconnect || params.extract);
    const removeController = Boolean(params.disconnect);
    const now = Date.now();

    const ctrl = activeLiveControllers.get(cleanKey);
    if (ctrl) {
      ctrl.possessedDinoId = null;
      ctrl.pawnSnapshot = undefined;
      ctrl.inputState = { vx: 0, vy: 0, isRunning: false, isCrouching: false, isChargingHeavy: false, heavyChargeRatio: 0 };
      ctrl.lastHeartbeatMs = now;
      if (removeController) {
        activeLiveControllers.delete(cleanKey);
      }
    }

    if (removeDino && dinoId) {
      serverGameState.dinos = (serverGameState.dinos || []).filter((d) => d.id !== dinoId);
    }

    // If releasing due to Home Nest DNA Extraction (or with savedDinos payload), atomically persist DNA to server store!
    let updatedProfile: any = null;
    const incomingSavedList = Array.isArray(params.savedDinos)
      ? params.savedDinos
      : Array.isArray(params.profile?.savedDinos)
        ? params.profile.savedDinos
        : params.savedDino
          ? [params.savedDino]
          : [];

    if (params.extract || incomingSavedList.length > 0 || params.profile) {
      const store = readSponsorProfilesStore();
      const existing = store[normHandle] || {
        handle: normHandle,
        displayHandle,
        displayName: displayHandle.replace(/^@/, ''),
        currentStreak: 1,
        bestStreak: 1,
        extractionStreak: 0,
        bestExtractionStreak: 0,
        sessionStreak: 1,
        expMultiplier: 1.05,
        streakGrowthMultiplier: 1.05,
        totalLogins: 1,
        totalDnaShards: 6,
        totalExtractions: 0,
        savedDinos: [],
        tiktokVerified: true,
        updatedAt: now,
      };
      const dinoMap = new Map<string, any>();
      for (const sd of existing.savedDinos || []) {
        if (sd && sd.id) dinoMap.set(sd.id, { ...sd, name: displayHandle });
      }
      for (const sd of incomingSavedList) {
        if (sd && sd.id) {
          const prev = dinoMap.get(sd.id);
          if (!prev || Number(sd.savedAt || 0) >= Number(prev.savedAt || 0)) {
            dinoMap.set(sd.id, { ...sd, name: displayHandle });
          }
        }
      }
      if (params.savedDino && params.savedDino.id) {
        dinoMap.set(params.savedDino.id, { ...params.savedDino, name: displayHandle });
      }
      const mergedList = Array.from(dinoMap.values())
        .sort((a: any, b: any) => Number(b.savedAt || 0) - Number(a.savedAt || 0))
        .slice(0, 12);

      updatedProfile = {
        ...existing,
        ...(params.profile || {}),
        handle: normHandle,
        displayHandle,
        displayName: displayHandle.replace(/^@/, ''),
        savedDinos: mergedList,
        totalExtractions: Math.max(
          mergedList.length,
          Number(existing.totalExtractions || 0),
          Number(params.profile?.totalExtractions || 0)
        ),
        totalDnaShards: Math.max(
          Number(existing.totalDnaShards ?? 6),
          Number(params.profile?.totalDnaShards ?? 6)
        ),
        extractionStreak: Math.max(
          Number(existing.extractionStreak || 0),
          Number(params.profile?.extractionStreak || 0)
        ),
        bestExtractionStreak: Math.max(
          Number(existing.bestExtractionStreak || 0),
          Number(params.profile?.bestExtractionStreak || 0)
        ),
        updatedAt: now,
      };
      store[normHandle] = updatedProfile;
      writeSponsorProfilesStore(store);
    }

    applyActionToSimulation(
      {
        type: 'saveLogoutSponsorDino',
        viewerName: displayHandle,
        targetDinoId: dinoId,
        details: { removeDino },
        createdAt: now,
      },
      serverGameState,
      serverCallbacks
    );

    persistAuthoritativeWorldStateToDisk();

    return {
      statusCode: 200,
      body: {
        ok: true,
        success: true,
        handshakeConfirmed: true,
        handshakeId: params.handshakeId || `hs_rel_${now}`,
        profile: updatedProfile,
        activeControllers: serializeActiveControllers(),
        snapshot: buildAuthoritativeSnapshotPayload(),
        serverNow: now,
        serverTick: serverTotalTicks,
      },
    };
  }

  // 1. ServerConnectAccountRPC (HTTP Endpoint)
  app.post('/api/rpc/connect', (req, res) => {
    try {
      const out = executeRpcConnect({
        handle: req.body?.handle,
        simId: req.body?.simId,
        displayName: req.body?.displayName,
        avatarUrl: req.body?.avatarUrl,
        savedDinos: req.body?.savedDinos,
        profile: req.body?.profile,
        handshakeId: req.body?.handshakeId,
      });
      if (out.statusCode === 200 && out.displayHandle && out.sessionToken) {
        res.setHeader('Set-Cookie', [
          `tt_sponsor_handle=${encodeURIComponent(out.displayHandle)}; Path=/; Max-Age=2592000; SameSite=None; Secure; HttpOnly`,
          `tt_sponsor_token=${encodeURIComponent(out.sessionToken)}; Path=/; Max-Age=2592000; SameSite=None; Secure; HttpOnly`,
        ]);
      }
      res.status(out.statusCode).json(out.body);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'RPC connect error' });
    }
  });

  // 2. ServerPossessPawnRPC (HTTP Endpoint)
  app.post('/api/rpc/possess', (req, res) => {
    try {
      const out = executeRpcPossess({
        handle: req.body?.handle,
        simId: req.body?.simId,
        dinoId: req.body?.dinoId,
        incomingDino: req.body?.spawnedDino || req.body?.dino || null,
        subspecies: req.body?.subspecies,
        handshakeId: req.body?.handshakeId,
      });
      res.status(out.statusCode).json(out.body);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'RPC possess error' });
    }
  });

  // 3. ServerMoveRPC (HTTP Endpoint — includes compact character & egg snapshot for HTTP fallback clients)
  app.post('/api/rpc/move', (req, res) => {
    try {
      const out = executeRpcMove({
        handle: req.body?.handle,
        dinoId: req.body?.dinoId,
        seq: req.body?.seq,
        vx: req.body?.vx,
        vy: req.body?.vy,
        isRunning: req.body?.isRunning,
        isLowerCoG: req.body?.isLowerCoG,
        isRotationLocked: req.body?.isRotationLocked,
        isBackingUp: req.body?.isBackingUp,
        lockedHeadingRad: req.body?.lockedHeadingRad,
        clientX: req.body?.clientX,
        clientY: req.body?.clientY,
        heading: req.body?.heading,
        gazeHeading: req.body?.gazeHeading,
      });
      res.status(out.statusCode).json({
        ...out.body,
        resetId: currentEcosystemResetId,
        serverOnline: isServerSimulationOnline,
        serverSleeping: isServerSleeping,
        snapshot: buildTieredCharactersPayload(),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'RPC move error' });
    }
  });

  // 4. ServerActionRPC (HTTP Endpoint)
  app.post('/api/rpc/action', (req, res) => {
    try {
      const out = executeRpcAction({
        handle: req.body?.handle,
        dinoId: req.body?.dinoId,
        actionId: req.body?.actionId,
        mode: req.body?.mode,
        seq: req.body?.seq,
        actionKey: req.body?.actionKey || req.body?.details?.actionKey || req.body?.handshakeId,
        details: req.body?.details,
      });
      res.status(out.statusCode).json(out.body);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'RPC action error' });
    }
  });

  // 5. ServerUnPossessPawnRPC (HTTP Endpoint)
  app.post('/api/rpc/release', (req, res) => {
    try {
      const out = executeRpcRelease({
        handle: req.body?.handle,
        dinoId: req.body?.dinoId,
        removeDino: req.body?.removeDino,
        disconnect: req.body?.disconnect,
        extract: req.body?.extract,
        savedDino: req.body?.savedDino,
        savedDinos: req.body?.savedDinos,
        profile: req.body?.profile,
        handshakeId: req.body?.handshakeId,
      });
      res.status(out.statusCode).json(out.body);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'RPC release error' });
    }
  });

  // 5b. AI-to-Player Seamless Takeover RPC (lets TikTok viewers take over an AI packmate when eggs have already hatched)
  app.post('/api/rpc/takeover-ai', (req, res) => {
    try {
      const handle = String(req.body?.handle || '').trim();
      const subspecies = String(req.body?.subspecies || '').trim();
      const packId = req.body?.packId ? String(req.body.packId) : undefined;
      if (!handle) {
        return res.status(400).json({ ok: false, success: false, error: 'Missing player handle.' });
      }
      const candidates = (serverGameState.dinos || []).filter((d) => {
        if (!d || d.dead || d.health <= 0 || d.isEggStage) return false;
        if (d.isLiveControlled || d.possessedByControllerId || d.isMatriarch) return false;
        if (packId && d.packId !== packId) return false;
        if (subspecies && (d.subspecies || '').toLowerCase() !== subspecies.toLowerCase()) return false;
        return true;
      });
      // Prefer youngest AI packmate (hatchling -> juvenile -> sub-adult -> adult) so progression feels natural
      const tierPriority: Record<string, number> = {
        hatchling: 0,
        juvenile: 1,
        'sub-adult': 2,
        adult: 3,
        elder: 4,
        ancient: 5,
      };
      candidates.sort((a, b) => (tierPriority[a.tier || 'adult'] ?? 3) - (tierPriority[b.tier || 'adult'] ?? 3));
      const chosen = candidates[0];
      if (!chosen) {
        return res.status(404).json({
          ok: false,
          success: false,
          error: 'No available AI packmate found for takeover.',
        });
      }
      const out = executeRpcPossess({
        handle,
        simId: req.body?.simId || 'live_host',
        dinoId: chosen.id,
        subspecies: chosen.subspecies,
        handshakeId: req.body?.handshakeId,
      });
      res.status(out.statusCode).json({
        ...out.body,
        takenOverDinoId: chosen.id,
        takenOverSubspecies: chosen.subspecies,
        takenOverTier: chosen.tier,
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, success: false, error: err?.message || 'AI takeover error' });
    }
  });

  app.get('/api/rpc/status', (_req, res) => {
    res.json({
      success: true,
      serverOnline: isServerSimulationOnline,
      activeCount: activeLiveControllers.size,
      maxControllers: MAX_LIVE_CONTROLLERS,
      activeControllers: serializeActiveControllers(),
      serverNow: Date.now(),
      serverTick: serverTotalTicks,
    });
  });

  // Authoritative Server Lifecycle Status Endpoint
  app.get('/api/server/status', (req, res) => {
    const role = String(req.query.role || '').toLowerCase();
    if (role === 'host' || role === 'controller') {
      wakeServerActivity(role);
    }
    const store = readSponsorProfilesStore();
    res.json({
      ok: true,
      success: true,
      online: isServerSimulationOnline,
      serverOnline: isServerSimulationOnline,
      sleeping: isServerSleeping,
      serverSleeping: isServerSleeping,
      manuallyStoppedByHost,
      serverTick: serverTotalTicks,
      resetId: currentEcosystemResetId,
      activeControllersCount: activeLiveControllers.size,
      savedProfilesCount: Object.keys(store).length,
      dinosCount: serverGameState.dinos?.length || 0,
      serverNow: Date.now(),
    });
  });

  function executeServerControlAction(rawAction: string) {
    const action = String(rawAction || '').trim().toLowerCase();
    const now = Date.now();
    let alreadyRunning = false;

    if (action === 'start' || action === 'ensure_running') {
      if (action === 'ensure_running' && manuallyStoppedByHost) {
        return {
          statusCode: 200,
          body: {
            ok: true,
            success: true,
            alreadyRunning: false,
            manuallyStoppedByHost: true,
            online: isServerSimulationOnline,
            serverOnline: isServerSimulationOnline,
            sleeping: isServerSleeping,
            serverSleeping: isServerSleeping,
            action,
            resetId: currentEcosystemResetId,
            serverTick: serverTotalTicks,
            serverNow: now,
          },
        };
      }

      if (
        isServerSimulationOnline &&
        serverGameState.initialized &&
        Array.isArray(serverGameState.dinos) &&
        serverGameState.dinos.length > 0
      ) {
        alreadyRunning = true;
        manuallyStoppedByHost = false;
        isServerSleeping = false;
        serverLastTickMs = now;
        wakeServerActivity('host');
      } else {
        if (!serverGameState.initialized || !Array.isArray(serverGameState.dinos) || serverGameState.dinos.length === 0) {
          serverGameState = createFreshServerGameState();
          initializeBoard(serverGameState, serverCallbacks);
          hydrateDinoObjects(serverGameState.dinos);
          currentEcosystemResetId = now;
          (serverGameState as any).resetId = currentEcosystemResetId;
        }
        manuallyStoppedByHost = false;
        isServerSimulationOnline = true;
        isServerSleeping = false;
        lastHostActivityMs = now;
        lastServerWakeMs = now;
        serverLastTickMs = now;
        serverPhysicsAccumulatorMs = 0;
        serverCallbacks.addLog('Authoritative Simulation Server STARTED (ONLINE).', 'success');
      }
    } else if (action === 'stop') {
      manuallyStoppedByHost = true;
      isServerSimulationOnline = false;
      isServerSleeping = false;
      for (const ctrl of activeLiveControllers.values()) {
        ctrl.inputState.vx = 0;
        ctrl.inputState.vy = 0;
        ctrl.inputState.isRunning = false;
        ctrl.inputState.isChargingHeavy = false;
      }
      for (const d of serverGameState.dinos || []) {
        if (d) {
          d.vx = 0;
          d.vy = 0;
          d.playerInputVx = 0;
          d.playerInputVy = 0;
          d.isPlayerRunning = false;
          (d as any).isChargingHeavyAttack = false;
        }
      }
      persistAuthoritativeWorldStateToDisk();
      serverCallbacks.addLog('Authoritative Simulation Server STOPPED (OFFLINE).', 'warn');
    } else if (action === 'restart') {
      manuallyStoppedByHost = false;
      isServerSimulationOnline = true;
      isServerSleeping = false;
      lastHostActivityMs = now;
      lastServerWakeMs = now;
      serverLastTickMs = now;
      serverPhysicsAccumulatorMs = 0;
      handleServerEcosystemReset(now);
      serverCallbacks.addLog('Authoritative Simulation Server RESTARTED with fresh ecosystem.', 'alert');
    } else {
      return {
        statusCode: 400,
        body: { ok: false, success: false, error: `Unknown server action: ${action}` },
      };
    }

    const fullSnapshot = buildAuthoritativeSnapshotPayload();

    if (!alreadyRunning) {
      broadcastTikTokEvent({
        id: makeEventId('srv_ctrl'),
        type: 'server_status' as any,
        username: '@server',
        nickname: 'Server',
        serverOnline: isServerSimulationOnline,
        serverSleeping: isServerSleeping,
        action,
        resetId: currentEcosystemResetId,
        serverTick: serverTotalTicks,
        serverNow: now,
        snapshot: fullSnapshot,
        timestamp: now,
      } as any);
    }

    return {
      statusCode: 200,
      body: {
        ok: true,
        success: true,
        alreadyRunning,
        online: isServerSimulationOnline,
        serverOnline: isServerSimulationOnline,
        sleeping: isServerSleeping,
        serverSleeping: isServerSleeping,
        action,
        resetId: currentEcosystemResetId,
        serverTick: serverTotalTicks,
        serverNow: now,
        ...(action === 'restart' ? { world: buildWorldInitPayload() } : {}),
        snapshot: fullSnapshot,
      },
    };
  }

  // Authoritative Server Lifecycle Control Endpoint (Start, Ensure-Running, Stop, Restart)
  app.post('/api/server/control', (req, res) => {
    try {
      const out = executeServerControlAction(req.body?.action);
      res.status(out.statusCode).json(out.body);
    } catch (err: any) {
      res.status(500).json({ ok: false, success: false, error: err?.message || 'Server control failed' });
    }
  });

  // Authoritative Reset Saved Data Endpoint (Wipes live controller characters, sponsor profiles/rosters, and saved world data)
  app.post('/api/server/reset-data', (_req, res) => {
    try {
      const now = Date.now();
      wakeServerActivity('host');
      activeLiveControllers.clear();
      activeStreamViewers.clear();
      sponsorProfilesMemoryCache = {};
      try {
        if (!fs.existsSync(DATA_DIR_PATH)) {
          fs.mkdirSync(DATA_DIR_PATH, { recursive: true });
        }
        fs.writeFileSync(SPONSOR_PROFILES_PATH, '{}', 'utf-8');
      } catch {
        // ignore
      }
      try {
        if (fs.existsSync(LEGACY_SPONSOR_PROFILES_PATH)) {
          fs.writeFileSync(LEGACY_SPONSOR_PROFILES_PATH, '{}', 'utf-8');
        }
      } catch {
        // ignore
      }
      try {
        if (fs.existsSync(AUTHORITATIVE_SNAPSHOT_PATH)) {
          fs.unlinkSync(AUTHORITATIVE_SNAPSHOT_PATH);
        }
      } catch {
        // ignore
      }

      handleServerEcosystemReset(now);
      serverCallbacks.addLog('All saved live controller characters, sponsor profiles, and world data reset!', 'alert');

      broadcastTikTokEvent({
        id: makeEventId('srv_data_reset'),
        type: 'server_data_reset' as any,
        username: '@server',
        nickname: 'Server',
        serverOnline: isServerSimulationOnline,
        serverSleeping: isServerSleeping,
        resetId: currentEcosystemResetId,
        serverTick: serverTotalTicks,
        timestamp: now,
      } as any);

      res.json({
        ok: true,
        success: true,
        online: isServerSimulationOnline,
        serverOnline: isServerSimulationOnline,
        sleeping: isServerSleeping,
        serverSleeping: isServerSleeping,
        resetId: currentEcosystemResetId,
        serverTick: serverTotalTicks,
        serverNow: now,
        world: buildWorldInitPayload(),
      });
    } catch (err: any) {
      res.status(500).json({ ok: false, success: false, error: err?.message || 'Reset saved data failed' });
    }
  });

  // --- Server Diagnostics & Health Telemetry State & Endpoints ---
  interface ServerHealthSample {
    ts: number;
    isoTime: string;
    actualTickRateHz: number;
    targetTickRateHz: number;
    avgTickDurationMs: number;
    maxTickDurationMs: number;
    rssMB: number;
    heapUsedMB: number;
    heapTotalMB: number;
    dinosCount: number;
    aiMovingCount: number;
    eggsCount: number;
    treesCount: number;
    preyCount: number;
    fishesCount: number;
    footprintsCount: number;
    trailsCount: number;
    scentMarksCount: number;
    wsClientsCount: number;
    sseClientsCount: number;
    activeControllersCount: number;
    upstreamKbps: number;
    upstreamPerClientKbps: number;
    upstreamPacketsPerSec: number;
    charStreamKbps: number;
    foodStreamKbps: number;
    avgPacketBytes: number;
    serverOnline: boolean;
    serverSleeping: boolean;
  }

  let serverDiagnosticsEnabled = true;
  const serverStartTimeMs = Date.now();
  const MAX_HEALTH_HISTORY_SAMPLES = 90; // 90 seconds of 1Hz telemetry
  const serverHealthHistory: ServerHealthSample[] = [];
  let diagWindowStartMs = Date.now();
  let diagTicksInWindow = 0;
  let diagTotalTickExecMsInWindow = 0;
  let diagMaxTickExecMsInWindow = 0;
  let currentActualTickRateHz = 60;
  let currentAvgTickDurationMs = 1.2;
  let currentMaxTickDurationMs = 2.4;
  let currentUpstreamKbps = 0;
  let currentUpstreamPerClientKbps = 0;
  let currentUpstreamPacketsPerSec = 0;
  let currentCharStreamKbps = 0;
  let currentFoodStreamKbps = 0;
  let currentAvgPacketBytes = 0;
  let lastLowTickRateWarnMs = 0;

  function sampleServerHealthWindow(now: number) {
    const elapsedSec = Math.max(0.25, (now - diagWindowStartMs) / 1000);
    const hz =
      !isServerSimulationOnline || isServerSleeping
        ? 0
        : Math.min(120, Math.round((diagTicksInWindow / elapsedSec) * 10) / 10);
    const avgMs =
      diagTicksInWindow > 0
        ? Math.round((diagTotalTickExecMsInWindow / diagTicksInWindow) * 100) / 100
        : 0;
    const maxMs = Math.round(diagMaxTickExecMsInWindow * 100) / 100;

    const totalConnectedClients = Math.max(1, wsClients.size + sseClients.size);
    const upstreamKbps = Math.round(((diagUpstreamBytesInWindow / 1024) / elapsedSec) * 100) / 100;
    const upstreamPerClientKbps =
      wsClients.size + sseClients.size > 0
        ? Math.round((upstreamKbps / totalConnectedClients) * 100) / 100
        : 0;
    const upstreamPacketsPerSec = Math.round((diagUpstreamPacketsInWindow / elapsedSec) * 10) / 10;
    const charStreamKbps = Math.round(((diagCharUpstreamBytesInWindow / 1024) / elapsedSec) * 100) / 100;
    const foodStreamKbps = Math.round(((diagFoodUpstreamBytesInWindow / 1024) / elapsedSec) * 100) / 100;
    const avgPacketBytes =
      diagUpstreamPacketsInWindow > 0
        ? Math.round(diagUpstreamBytesInWindow / diagUpstreamPacketsInWindow)
        : 0;

    currentActualTickRateHz = hz;
    currentAvgTickDurationMs = avgMs;
    currentMaxTickDurationMs = maxMs;
    currentUpstreamKbps = upstreamKbps;
    currentUpstreamPerClientKbps = upstreamPerClientKbps;
    currentUpstreamPacketsPerSec = upstreamPacketsPerSec;
    currentCharStreamKbps = charStreamKbps;
    currentFoodStreamKbps = foodStreamKbps;
    currentAvgPacketBytes = avgPacketBytes;

    diagWindowStartMs = now;
    diagTicksInWindow = 0;
    diagTotalTickExecMsInWindow = 0;
    diagMaxTickExecMsInWindow = 0;
    diagUpstreamBytesInWindow = 0;
    diagUpstreamPacketsInWindow = 0;
    diagCharUpstreamBytesInWindow = 0;
    diagFoodUpstreamBytesInWindow = 0;

    if (!serverDiagnosticsEnabled) return;

    const mem = process.memoryUsage();
    const rssMB = Math.round((mem.rss / 1024 / 1024) * 10) / 10;
    const heapUsedMB = Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10;
    const heapTotalMB = Math.round((mem.heapTotal / 1024 / 1024) * 10) / 10;
    const dinos = Array.isArray(serverGameState.dinos) ? serverGameState.dinos : [];
    let aiMovingCount = 0;
    for (const d of dinos) {
      if (d && !d.dead && d.health > 0 && Math.hypot(d.vx || 0, d.vy || 0) > 0.002) {
        aiMovingCount++;
      }
    }

    const footprintsCount = Array.isArray(serverGameState.footprints) ? serverGameState.footprints.length : 0;
    const trailsCount = Array.isArray(serverGameState.trails) ? serverGameState.trails.length : 0;
    const scentMarksCount = Array.isArray(serverGameState.scentMarks) ? serverGameState.scentMarks.length : 0;

    const sample: ServerHealthSample = {
      ts: now,
      isoTime: new Date(now).toISOString(),
      actualTickRateHz: hz,
      targetTickRateHz: 60,
      avgTickDurationMs: avgMs,
      maxTickDurationMs: maxMs,
      rssMB,
      heapUsedMB,
      heapTotalMB,
      dinosCount: dinos.length,
      aiMovingCount,
      eggsCount: Array.isArray(serverGameState.eggs) ? serverGameState.eggs.length : 0,
      treesCount: Array.isArray(serverGameState.trees) ? serverGameState.trees.length : 0,
      preyCount: Array.isArray(serverGameState.prey) ? serverGameState.prey.length : 0,
      fishesCount: Array.isArray(serverGameState.fishes) ? serverGameState.fishes.length : 0,
      footprintsCount,
      trailsCount,
      scentMarksCount,
      wsClientsCount: wsClients.size,
      sseClientsCount: sseClients.size,
      activeControllersCount: activeLiveControllers.size,
      upstreamKbps,
      upstreamPerClientKbps,
      upstreamPacketsPerSec,
      charStreamKbps,
      foodStreamKbps,
      avgPacketBytes,
      serverOnline: isServerSimulationOnline,
      serverSleeping: isServerSleeping,
    };

    serverHealthHistory.push(sample);
    if (serverHealthHistory.length > MAX_HEALTH_HISTORY_SAMPLES) {
      serverHealthHistory.shift();
    }

    if (
      isServerSimulationOnline &&
      !isServerSleeping &&
      now - lastLowTickRateWarnMs > 30000 &&
      ((hz > 0 && hz < 45) || avgMs > 18 || maxMs > 55)
    ) {
      lastLowTickRateWarnMs = now;
      recordServerDiagnostic(
        'server.tickBudgetWarning',
        hz < 45
          ? `Server tickrate dipped to ${hz} Hz (target 60 Hz, avgTick=${avgMs}ms, maxTick=${maxMs}ms)`
          : `Tick frame budget spike detected: maxTick=${maxMs}ms (budget 16.67ms, tickrate=${hz} Hz)`,
        'WARN',
        { actualTickRateHz: hz, avgTickDurationMs: avgMs, maxTickDurationMs: maxMs, dinosCount: dinos.length, treesCount: sample.treesCount }
      );
    }
  }

  function buildServerDiagnosticsPayload(includeLogFile = false) {
    const now = Date.now();
    const mem = process.memoryUsage();
    let rawLogFileTail = '';
    if (includeLogFile) {
      try {
        if (fs.existsSync(SERVER_DIAGNOSTICS_LOG_PATH)) {
          const content = fs.readFileSync(SERVER_DIAGNOSTICS_LOG_PATH, 'utf-8');
          const lines = content.trim().split('\n');
          rawLogFileTail = lines.slice(-250).join('\n');
        }
      } catch {
        // ignore read error
      }
    }

    const dinos = Array.isArray(serverGameState.dinos) ? serverGameState.dinos : [];
    let aiMovingCount = 0;
    let liveControlledCount = 0;
    let incubatingEggDinosCount = 0;
    for (const d of dinos) {
      if (!d || d.dead || d.health <= 0) continue;
      if (d.isLiveControlled) liveControlledCount++;
      if (d.isEggStage) incubatingEggDinosCount++;
      if (Math.hypot(d.vx || 0, d.vy || 0) > 0.002) aiMovingCount++;
    }

    let warnCount = 0;
    let errorCount = 0;
    for (const entry of serverDiagnosticsRingBuffer) {
      if (entry.level === 'WARN') warnCount++;
      else if (entry.level === 'ERROR') errorCount++;
    }

    return {
      ok: true,
      diagnosticsEnabled: serverDiagnosticsEnabled,
      serverOnline: isServerSimulationOnline,
      serverSleeping: isServerSleeping,
      manuallyStoppedByHost,
      uptimeSeconds: Math.round((now - serverStartTimeMs) / 1000),
      serverTick: serverTotalTicks,
      masterTickPhase: serverGameState.masterTickPhase ?? 0,
      speedMultiplier: serverGameState.speedMultiplier ?? 1,
      weather: serverGameState.weather ?? 'CLEAR',
      season: serverGameState.season ?? 'SPRING',
      generation: serverGameState.generation ?? 1,
      actualTickRateHz: !isServerSimulationOnline || isServerSleeping ? 0 : currentActualTickRateHz,
      targetTickRateHz: 60,
      avgTickDurationMs: currentAvgTickDurationMs,
      maxTickDurationMs: currentMaxTickDurationMs,
      frameBudgetMs: 16.67,
      lastTickMs: serverLastTickMs,
      timeSinceLastTickMs: now - serverLastTickMs,
      resetId: currentEcosystemResetId,
      wsClientsCount: wsClients.size,
      sseClientsCount: sseClients.size,
      activeControllersCount: activeLiveControllers.size,
      activeControllers: serializeActiveControllers(),
      upstreamNetwork: {
        upstreamKbps: !isServerSimulationOnline || isServerSleeping ? 0 : currentUpstreamKbps,
        upstreamPerClientKbps: !isServerSimulationOnline || isServerSleeping ? 0 : currentUpstreamPerClientKbps,
        upstreamPacketsPerSec: !isServerSimulationOnline || isServerSleeping ? 0 : currentUpstreamPacketsPerSec,
        charStreamKbps: !isServerSimulationOnline || isServerSleeping ? 0 : currentCharStreamKbps,
        foodStreamKbps: !isServerSimulationOnline || isServerSleeping ? 0 : currentFoodStreamKbps,
        avgPacketBytes: currentAvgPacketBytes,
        totalUpstreamMB: Math.round((totalServerUpstreamBytes / (1024 * 1024)) * 100) / 100,
      },
      dinosCount: dinos.length,
      aiMovingCount,
      liveControlledCount,
      incubatingEggDinosCount,
      eggsCount: Array.isArray(serverGameState.eggs) ? serverGameState.eggs.length : 0,
      treesCount: Array.isArray(serverGameState.trees) ? serverGameState.trees.length : 0,
      preyCount: Array.isArray(serverGameState.prey) ? serverGameState.prey.length : 0,
      fishesCount: Array.isArray(serverGameState.fishes) ? serverGameState.fishes.length : 0,
      crittersCount: Array.isArray(serverGameState.critters) ? serverGameState.critters.length : 0,
      nestsCount: Array.isArray(serverGameState.nests) ? serverGameState.nests.length : 0,
      footprintsCount: Array.isArray(serverGameState.footprints) ? serverGameState.footprints.length : 0,
      trailsCount: Array.isArray(serverGameState.trails) ? serverGameState.trails.length : 0,
      scentMarksCount: Array.isArray(serverGameState.scentMarks) ? serverGameState.scentMarks.length : 0,
      memoryMB: {
        rss: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
        heapUsed: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
        heapTotal: Math.round((mem.heapTotal / 1024 / 1024) * 10) / 10,
      },
      logSummary: {
        totalEntries: serverDiagnosticsRingBuffer.length,
        warnCount,
        errorCount,
      },
      healthHistory: serverHealthHistory,
      diagnosticsLog: serverDiagnosticsRingBuffer.slice(0, 120),
      ...(includeLogFile ? { rawLogFileTail } : {}),
    };
  }

  app.get('/api/server/diagnostics', (req, res) => {
    const includeLogFile = req.query.includeLogFile === '1';
    res.json(buildServerDiagnosticsPayload(includeLogFile));
  });

  app.post('/api/server/diagnostics/toggle', (req, res) => {
    try {
      const enabled =
        typeof req.body?.enabled === 'boolean' ? Boolean(req.body.enabled) : !serverDiagnosticsEnabled;
      serverDiagnosticsEnabled = enabled;
      recordServerDiagnostic(
        'server.diagnosticsToggle',
        `Server diagnostics capture ${enabled ? 'ENABLED' : 'PAUSED'} by server controller`,
        'INFO',
        { diagnosticsEnabled: enabled }
      );
      res.json({ ok: true, diagnosticsEnabled: serverDiagnosticsEnabled });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Failed to toggle diagnostics' });
    }
  });

  app.post('/api/server/diagnostics/clear', (_req, res) => {
    try {
      serverDiagnosticsRingBuffer.length = 0;
      serverHealthHistory.length = 0;
      recordServerDiagnostic(
        'server.diagnosticsCleared',
        'Server diagnostics buffer and health history cleared by server controller',
        'INFO'
      );
      res.json({ ok: true, diagnosticsLog: serverDiagnosticsRingBuffer });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Failed to clear diagnostics' });
    }
  });

  app.post('/api/server/diagnostics/client-report', (req, res) => {
    try {
      const { phase, message, level, extra } = req.body || {};
      const entry = recordServerDiagnostic(
        `client.${String(phase || 'report')}`,
        String(message || 'Client diagnostic report'),
        level === 'INFO' || level === 'WARN' ? level : 'ERROR',
        extra && typeof extra === 'object' ? extra : undefined
      );
      res.json({ ok: true, entry });
    } catch (err: any) {
      res.status(500).json({ ok: false, error: err?.message || 'Failed to record client diagnostic' });
    }
  });

  // Authoritative 60Hz (16.6667ms) Simulation Tick Loop on the Node.js Server
  // Matches the clients' 60 FPS target:
  // - 60 FPS (every tick / 16.67ms): Broadcasts all Live Players, AI Dinosaurs, Critters & Combat FX to all clients
  // - 20 FPS (every 3rd tick / 50ms): Broadcasts Vegetation (Trees), Eggs, Nests, Water Pools & Static World updates
  let serverPhysicsAccumulatorMs = 0;
  let foodBroadcastTickCounter = 0;

  setInterval(() => {
    try {
      const tickExecStartPerf = performance.now();
      const now = Date.now();
      const dtMs = Math.max(1, Math.min(100, now - serverLastTickMs));
      serverLastTickMs = now;

      if (now - diagWindowStartMs >= 1000) {
        sampleServerHealthWindow(now);
      }

      if (!isServerSimulationOnline) {
        serverPhysicsAccumulatorMs = 0;
        return;
      }

      // Expire disconnected live controllers (> 65s without heartbeat) and release their possessed pawns to AI
      for (const [cleanKey, ctrl] of activeLiveControllers.entries()) {
        if (now - ctrl.lastHeartbeatMs > CONTROLLER_TIMEOUT_MS) {
          recordServerDiagnostic(
            'controller.heartbeatExpired',
            `Controller ${ctrl.displayHandle} expired after ${Math.round((now - ctrl.lastHeartbeatMs) / 1000)}s without heartbeat`,
            'WARN',
            { handle: ctrl.displayHandle, possessedDinoId: ctrl.possessedDinoId }
          );
          if (ctrl.possessedDinoId) {
            applyActionToSimulation(
              {
                type: 'saveLogoutSponsorDino',
                viewerName: ctrl.displayHandle,
                targetDinoId: ctrl.possessedDinoId,
                details: { removeDino: false },
                createdAt: now,
              },
              serverGameState,
              serverCallbacks
            );
          }
          activeLiveControllers.delete(cleanKey);
          continue;
        }

        // Dead-man's stop switch: if a controller had non-zero movement input but hasn't sent a move update in > 1200ms,
        // automatically zero its movement input so a dropped stop packet or focus loss never leaves the character running
        const lastMoveMs = ctrl.lastMoveInputMs || ctrl.lastHeartbeatMs;
        if (
          (Math.hypot(ctrl.inputState.vx || 0, ctrl.inputState.vy || 0) > 0.01 || ctrl.inputState.isRunning) &&
          now - lastMoveMs > 1200
        ) {
          ctrl.inputState.vx = 0;
          ctrl.inputState.vy = 0;
          ctrl.inputState.isRunning = false;
        }
      }

      // Automatic Sleep Mode check: pause simulation while nobody is logged into the server and there are no live controllers
      const hasPresence = hasActiveServerPresence(now);
      if (!hasPresence) {
        if (!isServerSleeping) {
          isServerSleeping = true;
          serverPhysicsAccumulatorMs = 0;
          recordServerDiagnostic('server.sleepMode', 'Server entering automatic sleep mode (no active host/controllers)', 'INFO', {
            wsClients: wsClients.size,
            sseClients: sseClients.size,
            activeControllers: activeLiveControllers.size,
          });
          persistAuthoritativeWorldStateToDisk();
          broadcastDirectSse({
            type: 'server_status',
            serverOnline: isServerSimulationOnline,
            serverSleeping: true,
            action: 'sleep',
            resetId: currentEcosystemResetId,
            serverTick: serverTotalTicks,
            serverNow: now,
          });
        }
        return;
      } else if (isServerSleeping) {
        isServerSleeping = false;
        serverPhysicsAccumulatorMs = 0;
        recordServerDiagnostic('server.wakeMode', 'Server woke from sleep mode', 'INFO', {
          wsClients: wsClients.size,
          sseClients: sseClients.size,
          activeControllers: activeLiveControllers.size,
        });
      }

      // Always sync live controller inputs onto their possessed dinosaurs immediately at 60Hz
      const validPossessedIds = new Set<string>();
      for (const ctrl of activeLiveControllers.values()) {
        if (!ctrl.possessedDinoId || now - ctrl.lastHeartbeatMs > CONTROLLER_TIMEOUT_MS) continue;
        const isDeceasedOnServer = (serverGameState.deceasedDinos || []).some(
          (dec) => dec && dec.id === ctrl.possessedDinoId
        );
        let pawn = serverGameState.dinos.find((d) => d.id === ctrl.possessedDinoId);

        // Self-healing pawn guarantee: if a live controller's pawn is not in deceasedDinos and was transiently dropped, restore from pawnSnapshot
        if (!pawn && !isDeceasedOnServer && ctrl.pawnSnapshot && ctrl.pawnSnapshot.id === ctrl.possessedDinoId) {
          recordServerDiagnostic(
            'controller.selfHealPawn',
            `Restored transiently missing pawn ${ctrl.possessedDinoId} for ${ctrl.displayHandle}`,
            'WARN'
          );
          const restoredPawn = {
            ...ctrl.pawnSnapshot,
            isLiveControlled: true,
            possessedByControllerId: ctrl.handle,
            playerControlledUntil: now + 65000,
            lastControllerHeartbeatMs: now,
            dead: false,
            health: Math.max(25, Number(ctrl.pawnSnapshot.health || ctrl.pawnSnapshot.maxHealth || 100)),
          };
          hydrateDinoObjects([restoredPawn]);
          serverGameState.dinos.push(restoredPawn);
          pawn = restoredPawn;
        }

        if (pawn && !pawn.dead && pawn.health > 0 && !isDeceasedOnServer) {
          validPossessedIds.add(pawn.id);
          // Drain 1 sequenced input per 60 Hz physics tick from the controller's input ring buffer
          if (Array.isArray(ctrl.inputQueue) && ctrl.inputQueue.length > 0) {
            const drained = ctrl.inputQueue.shift()!;
            ctrl.inputState.vx = drained.vx;
            ctrl.inputState.vy = drained.vy;
            ctrl.inputState.isRunning = drained.isRunning;
            (ctrl as any).lastMovePacketDrainedAt = now;
            ctrl.lastProcessedSeq = Math.max(ctrl.lastProcessedSeq || 0, drained.seq);
            if (typeof drained.isRotationLocked === 'boolean') {
              pawn.isRotationLocked = drained.isRotationLocked;
            }
            if (typeof drained.lockedHeadingRad === 'number') {
              pawn.lockedHeadingRad = drained.lockedHeadingRad;
            }
          } else {
            ctrl.lastProcessedSeq = Math.max(ctrl.lastProcessedSeq || 0, ctrl.lastSequence || 0);
            const lastMoveAt = Number((ctrl as any).lastMovePacketDrainedAt || ctrl.lastMoveInputMs || 0);
            if (lastMoveAt > 0 && now - lastMoveAt > 1200) {
              ctrl.inputState.vx = 0;
              ctrl.inputState.vy = 0;
              ctrl.inputState.isRunning = false;
            }
          }
          pawn.isLiveControlled = true;
          pawn.possessedByControllerId = ctrl.handle;
          pawn.playerControlledUntil = now + 65000;
          pawn.lastControllerHeartbeatMs = ctrl.lastHeartbeatMs;
          pawn.playerInputVx = ctrl.inputState.vx;
          pawn.playerInputVy = ctrl.inputState.vy;
          pawn.isPlayerRunning = ctrl.inputState.isRunning;
          if (!(pawn as any).isChargingHeavyAttack) {
            ctrl.inputState.isChargingHeavy = false;
          }
          pawn.lastRpcSequence = ctrl.lastSequence;
          (pawn as any).lastProcessedSeq = ctrl.lastProcessedSeq || ctrl.lastSequence || 0;
          ctrl.pawnSnapshot = sanitizeDinoForTransport(pawn);

          if (
            Math.hypot(ctrl.inputState.vx || 0, ctrl.inputState.vy || 0) <= 0.04 &&
            !ctrl.inputState.isChargingHeavy &&
            !(((pawn as any).dashBoostTimer || 0) > 0)
          ) {
            pawn.playerInputVx = 0;
            pawn.playerInputVy = 0;
            pawn.isPlayerRunning = false;
            pawn.runMomentum = 0;
            pawn.vx = 0;
            pawn.vy = 0;
            pawn.angularVelocity = 0;
            if (
              !pawn.isNapping &&
              pawn.state !== 'sleeping' &&
              pawn.state !== 'attacking' &&
              pawn.state !== 'roaring' &&
              pawn.state !== 'eating' &&
              pawn.state !== 'drinking'
            ) {
              pawn.state = 'idle';
            }
          }
        } else if (isDeceasedOnServer || (pawn && (pawn.dead || pawn.health <= 0))) {
          ctrl.possessedDinoId = null;
          ctrl.pawnSnapshot = undefined;
        }
      }

      // Ensure no AI dinosaur is ever left with a stale possessedByControllerId or isLiveControlled flag
      for (const d of serverGameState.dinos || []) {
        if (!d) continue;
        if ((d.isLiveControlled || d.possessedByControllerId) && !validPossessedIds.has(d.id)) {
          d.isLiveControlled = false;
          d.possessedByControllerId = undefined;
          d.playerControlledUntil = 0;
          d.playerInputVx = 0;
          d.playerInputVy = 0;
          d.isPlayerRunning = false;
        }
      }

      const speedMult = serverGameState.speedMultiplier ?? 1.0;
      if (speedMult <= 0) {
        return;
      }

      // Fixed 60Hz (16.6667ms) physics accumulator locked to 60 ticks/sec (prevents multi-step frame spirals)
      serverPhysicsAccumulatorMs += dtMs * speedMult;
      const maxCatchupSteps = currentAvgTickDurationMs > 10 ? 1 : 2;
      let ticksToStep = 0;
      while (serverPhysicsAccumulatorMs >= 16.6667 && ticksToStep < maxCatchupSteps) {
        serverPhysicsAccumulatorMs -= 16.6667;
        ticksToStep++;
      }
      if (ticksToStep === 0 && speedMult >= 1.0) {
        ticksToStep = 1;
        serverPhysicsAccumulatorMs = 0;
      } else if (serverPhysicsAccumulatorMs > 25) {
        serverPhysicsAccumulatorMs = 0;
      }

      const isMonsoon =
        serverGameState.weather === 'FLOOD' ||
        serverGameState.weather === 'MONSOON' ||
        serverGameState.weather === 'STORM';

      for (let step = 0; step < ticksToStep; step++) {
        const stepNow = now + step * 16;
        serverGameState.serverNowMs = stepNow;

        try {
          updateEcosystem(serverGameState, serverCallbacks);
        } catch (err: any) {
          const diag = recordServerDiagnostic('updateEcosystem', err, 'ERROR', {
            masterTickPhase: serverGameState.masterTickPhase,
            serverTick: serverTotalTicks,
            dinosCount: serverGameState.dinos?.length || 0,
          });
          broadcastDirectSse({
            type: 'server_diagnostic_error',
            diagnostic: diag,
            serverNow: now,
            serverTick: serverTotalTicks,
          });
        }
        serverTotalTicks++;

        // Offload 10 Hz Priority 3 AI (vision-cone raycasting, 15x8x4 neural forward pass, scent steering) to Worker Thread every 6th tick
        if (aiWorker && !aiWorkerBusy && serverTotalTicks % 6 === 0 && Array.isArray(serverGameState.dinos)) {
          aiWorkerBusy = true;
          try {
            const workerDinos = serverGameState.dinos
              .filter((d) => d && !d.dead && d.health > 0 && !d.isLiveControlled && !d.isEggStage)
              .map((d) => ({
                id: d.id,
                x: d.x,
                y: d.y,
                vx: d.vx || 0,
                vy: d.vy || 0,
                heading: d.heading || 0,
                size: d.size || 1,
                species: d.species,
                subspecies: d.subspecies,
                role: d.role,
                packId: d.packId,
                hunger: d.hunger ?? 100,
                thirst: d.thirst ?? 100,
                health: d.health ?? 100,
                maxHealth: d.maxHealth || 100,
                stamina: d.stamina ?? 100,
                maxStamina: d.maxStamina || 100,
                age: d.age || 0,
                isMatriarch: Boolean(d.isMatriarch),
                gestation: d.gestation || 0,
                olfactoryReceptor: d.olfactoryReceptor || 1.0,
                brainWeights:
                  d.brain && d.brain.weightsIH && d.brain.weightsHO
                    ? {
                        weightsIH: d.brain.weightsIH,
                        biasH: d.brain.biasH,
                        weightsHO: d.brain.weightsHO,
                        biasO: d.brain.biasO,
                      }
                    : null,
              }));
            const workerTrees: Array<{ x: number; y: number; calories: number }> = [];
            const rawTrees = serverGameState.trees || [];
            for (let ti = 0; ti < rawTrees.length && workerTrees.length < 140; ti++) {
              const t = rawTrees[ti];
              if (t && !t.isBroken && (t.calories === undefined || t.calories > 0)) {
                workerTrees.push({ x: t.x, y: t.y, calories: t.calories ?? 50 });
              }
            }
            const workerPools = (serverGameState.waterPools || []).map((w: any) => ({
              x: w.x,
              y: w.y,
              amount: w.amount ?? w.volume ?? 100,
            }));
            const workerPrey = (serverGameState.prey || []).slice(0, 60).map((p) => ({
              x: p.x,
              y: p.y,
              calories: p.calories ?? 100,
              isRotten: Boolean(p.isRotten),
            }));
            const workerEggs = (serverGameState.eggs || []).slice(0, 40).map((e) => ({
              x: e.x,
              y: e.y,
              subspecies: e.subspecies,
              packId: e.packId,
            }));
            aiWorker.postMessage({
              type: 'ai_batch',
              tick: serverTotalTicks,
              timeOfDay: serverGameState.timeOfDay ?? 12,
              weather: serverGameState.weather ?? 'CLEAR',
              windDirection: (serverGameState as any).windDirection ?? 0,
              windSpeed: (serverGameState as any).windSpeed ?? 0.45,
              dinos: workerDinos,
              trees: workerTrees,
              waterPools: workerPools,
              prey: workerPrey,
              eggs: workerEggs,
            });
          } catch {
            aiWorkerBusy = false;
          }
        }
      }

      // Strict Server-Side Max Speed Enforcement & Lag-Rewind Pose History Recording (550ms ring buffer)
      if (
        !(serverGameState as any)._lagHistoryBuffer ||
        typeof (serverGameState as any)._lagHistoryBuffer.recordTick !== 'function'
      ) {
        (serverGameState as any)._lagHistoryBuffer = new SkeletalLagHistoryBuffer();
      }
      if (Array.isArray(serverGameState.dinos)) {
        for (const d of serverGameState.dinos) {
          if (!d || d.dead || d.health <= 0) continue;
          const tType = serverGameState.grid?.[Math.floor(d.x)]?.[Math.floor(d.y)]?.type;
          clampDinoToMaxSpeed(d, tType, isMonsoon);
        }
        (serverGameState as any)._lagHistoryBuffer.recordTick(serverGameState.dinos, Date.now());
      }

      serverPriorityCounters.p1_livePlayers = serverTotalTicks;
      serverPriorityCounters.p2_aiCharacters = serverTotalTicks;
      serverPriorityCounters.p3_critters = serverTotalTicks;
      serverPriorityCounters.p4_foodSources = Math.floor(serverTotalTicks / 3);

      // Adaptive 12–20 Hz (Standard) / 2 Hz (Saver Mode) Binary MessagePack Character Broadcast:
      // Steps at 20 Hz (every 3rd tick) when any controller is actively steering or in combat, and 12 Hz (every 5th tick) when calm.
      if (wsClients.size > 0 || sseClients.size > 0) {
        let hasActiveMotionOrCombat = false;
        for (const ctrl of activeLiveControllers.values()) {
          if (
            Math.hypot(ctrl.inputState.vx || 0, ctrl.inputState.vy || 0) > 0.04 ||
            ctrl.inputState.isChargingHeavy ||
            (Array.isArray(ctrl.inputQueue) && ctrl.inputQueue.length > 0)
          ) {
            hasActiveMotionOrCombat = true;
            break;
          }
        }
        if (!hasActiveMotionOrCombat && Array.isArray(serverGameState.dinos)) {
          for (const d of serverGameState.dinos) {
            if (d && d.isLiveControlled && (d.state === 'attacking' || (d.attackAnimTimer && d.attackAnimTimer > 0))) {
              hasActiveMotionOrCombat = true;
              break;
            }
          }
        }
        const targetCharTickInterval = hasActiveMotionOrCombat ? 3 : 5;
        const activeFpsTier = hasActiveMotionOrCombat ? 20 : 12;

        charTickAccumulator++;
        if (charTickAccumulator >= targetCharTickInterval) {
          charTickAccumulator = 0;
          charBroadcastSeq++;
          broadcastDirectSse({
            type: 'sim_tick_characters',
            fpsTier: activeFpsTier,
            broadcastSeq: charBroadcastSeq,
            serverOnline: isServerSimulationOnline,
            serverSleeping: isServerSleeping,
            serverNow: now,
            serverTick: serverTotalTicks,
            resetId: currentEcosystemResetId,
            activeControllers: serializeActiveControllers(),
            snapshot: buildTieredCharactersPayload(activeFpsTier),
          });
        }

        // 2. Environment Broadcast (Every 24th loop / ~400ms = 2.5 Hz): Delta trees & dynamic entities; full tree/tile sync every 60s
        foodBroadcastTickCounter++;
        if (foodBroadcastTickCounter >= 24) {
          foodBroadcastTickCounter = 0;
          foodBroadcastSeq++;
          const sendFullTrees = now - lastFoodTreesSentMs >= 60000;
          if (sendFullTrees) {
            lastFoodTreesSentMs = now;
          }
          broadcastDirectSse({
            type: 'sim_tick_food',
            fpsTier: 3,
            broadcastSeq: foodBroadcastSeq,
            serverOnline: isServerSimulationOnline,
            serverSleeping: isServerSleeping,
            serverNow: now,
            serverTick: serverTotalTicks,
            resetId: currentEcosystemResetId,
            snapshot: buildTieredFoodPayload(sendFullTrees),
          });
        }
      }

      // Persist authoritative world state to disk asynchronously every 120 seconds
      if (now - lastDiskPersistMs > 120000) {
        lastDiskPersistMs = now;
        persistAuthoritativeWorldStateToDisk();
      }

      const tickExecElapsedMs = Math.max(0, performance.now() - tickExecStartPerf);
      const steppedCount = Math.max(1, ticksToStep);
      const perStepElapsedMs = tickExecElapsedMs / steppedCount;
      diagTicksInWindow += steppedCount;
      diagTotalTickExecMsInWindow += tickExecElapsedMs;
      if (perStepElapsedMs > diagMaxTickExecMsInWindow) {
        diagMaxTickExecMsInWindow = perStepElapsedMs;
      }
    } catch (outerTickErr: any) {
      const diag = recordServerDiagnostic('server_60hz_tick_outer', outerTickErr, 'ERROR', {
        serverTick: serverTotalTicks,
        masterTickPhase: serverGameState?.masterTickPhase,
      });
      broadcastDirectSse({
        type: 'server_diagnostic_error',
        diagnostic: diag,
        serverNow: Date.now(),
        serverTick: serverTotalTicks,
      });
    }
  }, 16);

  // Server Liveness & Reverse-Proxy Keepalive Watchdog (every 5 seconds)
  setInterval(() => {
    try {
      const now = Date.now();
      const stallMs = now - serverLastTickMs;
      if (stallMs > 2000 && isServerSimulationOnline) {
        recordServerDiagnostic(
          'server.tickWatchdogStall',
          `Server tick loop delayed by ${stallMs}ms (last phase=${serverGameState.masterTickPhase})`,
          'WARN',
          { stallMs, serverTick: serverTotalTicks }
        );
      }
      // Send protocol-level WebSocket ping frames every 5s to keep Cloud Run / reverse-proxy tunnels open
      wsClients.forEach((ws) => {
        if (ws.readyState === WebSocket.OPEN) {
          try {
            ws.ping();
          } catch {
            // ignore ping error
          }
        }
      });
      // Periodic server memory & entity array telemetry every 30s to detect any memory leaks
      if (!(serverGameState as any)._lastServerMemLogMs || now - (serverGameState as any)._lastServerMemLogMs >= 30000) {
        (serverGameState as any)._lastServerMemLogMs = now;
        const mem = process.memoryUsage();
        const rssMB = Math.round((mem.rss / 1024 / 1024) * 10) / 10;
        const heapUsedMB = Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10;
        const heapTotalMB = Math.round((mem.heapTotal / 1024 / 1024) * 10) / 10;
        recordServerDiagnostic(
          'server.memoryTelemetry',
          `[MEMORY_TELEMETRY] RSS=${rssMB}MB Heap=${heapUsedMB}MB/${heapTotalMB}MB | Dinos=${serverGameState.dinos?.length || 0} Trees=${serverGameState.trees?.length || 0} Prey=${serverGameState.prey?.length || 0} Fish=${serverGameState.fishes?.length || 0}`,
          'INFO',
          {
            rssMB,
            heapUsedMB,
            heapTotalMB,
            dinos: serverGameState.dinos?.length || 0,
            deceasedDinos: serverGameState.deceasedDinos?.length || 0,
            trees: serverGameState.trees?.length || 0,
            prey: serverGameState.prey?.length || 0,
            fishes: serverGameState.fishes?.length || 0,
            critters: serverGameState.critters?.length || 0,
            footprints: serverGameState.footprints?.length || 0,
            trails: serverGameState.trails?.length || 0,
            scentMarks: serverGameState.scentMarks?.length || 0,
            vocals: serverGameState.vocals?.length || 0,
            combatTexts: serverGameState.combatTexts?.length || 0,
            wsClients: wsClients.size,
            sseClients: sseClients.size,
            activeControllers: activeLiveControllers.size,
          }
        );
      }

      // Periodic TikTok LIVE Chat Commands & Gift Helper Notification every 3 minutes (180,000ms)
      if (!(serverGameState as any)._lastTikTokCommandsLogMs || now - (serverGameState as any)._lastTikTokCommandsLogMs >= 180000) {
        (serverGameState as any)._lastTikTokCommandsLogMs = now;
        serverCallbacks.addLog(
          '💬 TikTok LIVE Commands: !join !spawn !roar !attack !eat !drink !mud | 🎁 Gifts feed weakest group & boost pack cap!',
          'info'
        );
      }

      // Send lightweight server heartbeat frame to keep reverse-proxy WebSockets and SSE streams alive past 4.5-5 min
      if (wsClients.size > 0 || sseClients.size > 0) {
        broadcastDirectSse({
          type: 'server_heartbeat',
          serverOnline: isServerSimulationOnline,
          serverSleeping: isServerSleeping,
          serverNow: now,
          serverTick: serverTotalTicks,
          resetId: currentEcosystemResetId,
        });
      }
    } catch (err) {
      recordServerDiagnostic('server.watchdogInterval', err, 'WARN');
    }
  }, 5000);

  function handleServerEcosystemReset(newResetId?: number) {
    const resetNow = Date.now();
    currentEcosystemResetId = newResetId || resetNow;
    recentBroadcastEvents.length = 0;
    serverPhysicsAccumulatorMs = 0;
    serverTotalTicks = 0;
    charBroadcastSeq = 0;
    foodBroadcastSeq = 0;
    charTickAccumulator = 0;
    foodBroadcastTickCounter = 0;
    lastFoodTreesSentMs = 0;
    lastDiskPersistMs = resetNow;
    serverLastTickMs = resetNow;

    for (const meta of wsClientMeta.values()) {
      meta.knownDinoMeta?.clear();
    }
    for (const ctrl of activeLiveControllers.values()) {
      ctrl.possessedDinoId = null;
      ctrl.pawnSnapshot = undefined;
      ctrl.spawnedAtMs = undefined;
      ctrl.lastSequence = 0;
      ctrl.lastProcessedSeq = 0;
      if (ctrl.inputQueue) ctrl.inputQueue.length = 0;
      ctrl.inputState = {
        vx: 0,
        vy: 0,
        isRunning: false,
        isCrouching: false,
        isChargingHeavy: false,
        heavyChargeRatio: 0,
      };
    }
    if (aiWorker) {
      aiWorkerBusy = false;
      try {
        aiWorker.postMessage({ type: 'reset' });
      } catch {
        // ignore
      }
    }

    const prevSpeed = serverGameState.speedMultiplier || 1.0;
    serverGameState = createFreshServerGameState();
    initializeBoard(serverGameState, serverCallbacks);
    hydrateDinoObjects(serverGameState.dinos);
    serverGameState.speedMultiplier = prevSpeed;
    (serverGameState as any).resetId = currentEcosystemResetId;
    persistAuthoritativeWorldStateToDisk();

    broadcastTikTokEvent({
      id: makeEventId('eco_reset'),
      type: 'ecosystem_reset' as any,
      username: '@server',
      nickname: 'Server',
      resetId: currentEcosystemResetId,
      timestamp: resetNow,
    } as any);
  }

  // Host Admin: Reset Ecosystem on the Authoritative Server
  app.post('/api/sim/reset', (req, res) => {
    try {
      const hostEmail = String(req.body?.hostEmail || req.body?.adminEmail || '')
        .trim()
        .toLowerCase();
      if (hostEmail !== AUTHORIZED_HOST_EMAIL) {
        res.status(403).json({
          success: false,
          error: `Unauthorized: Only ${AUTHORIZED_HOST_EMAIL} may reset the ecosystem.`,
        });
        return;
      }
      wakeServerActivity('host');
      const nextResetId = Number(req.body?.resetId) || Date.now();
      handleServerEcosystemReset(nextResetId);
      const payloadObj = buildWorldInitPayload();
      const jsonStr = safeStringifyWorldState(payloadObj);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.send(jsonStr);
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Reset error' });
    }
  });

  // Host Admin Commands: Interventions, Disasters, Speed Multiplier, Weather, Headless Evolution
  app.post('/api/sim/admin', (req, res) => {
    try {
      const hostEmail = String(req.body?.hostEmail || req.body?.adminEmail || '')
        .trim()
        .toLowerCase();
      if (hostEmail !== AUTHORIZED_HOST_EMAIL) {
        res.status(403).json({
          success: false,
          error: `Unauthorized: Only ${AUTHORIZED_HOST_EMAIL} may execute host admin commands.`,
        });
        return;
      }
      wakeServerActivity('host');

      const command = String(req.body?.command || '');
      if (command === 'intervention') {
        const interventionType = String(req.body?.type || req.body?.interventionType || 'rose') as InterventionType;
        const coins = typeof req.body?.coins === 'number' ? req.body.coins : undefined;
        const sponsorHandle = req.body?.sponsorHandle ? String(req.body.sponsorHandle) : 'ServerController';
        const giftName = req.body?.giftName ? String(req.body.giftName) : undefined;
        if (typeof req.body?.cameraX === 'number') serverGameState.cameraX = req.body.cameraX;
        if (typeof req.body?.cameraY === 'number') serverGameState.cameraY = req.body.cameraY;
        if (typeof req.body?.focusedId === 'string' && req.body.focusedId) {
          serverGameState.focusedId = req.body.focusedId;
        }
        executeIntervention(
          interventionType,
          serverGameState,
          {
            ...serverCallbacks,
            showFeedback: () => {},
          },
          { coins, sponsorHandle, giftName }
        );
        hydrateDinoObjects(serverGameState.dinos);
      } else if (command === 'setSpeed') {
        const mult = Number(req.body?.speedMultiplier);
        if (Number.isFinite(mult) && mult >= 0.5 && mult <= 20) {
          serverGameState.speedMultiplier = mult;
          serverCallbacks.addLog(`Simulation speed set to ${mult}x by Host`, 'info');
        }
      } else if (command === 'setWeather') {
        const nextWeather = String(req.body?.weather || 'CLEAR') as GameState['weather'];
        serverGameState.weather = nextWeather;
        serverGameState.weatherTimer = nextWeather === 'CLEAR' ? 9600 : 3600;
        serverCallbacks.addLog(`Weather set to ${nextWeather} by Host`, 'info');
      } else if (command === 'applyHeadlessState') {
        const payload = req.body?.payload || req.body;
        const evolvedDinos = payload?.dinos || payload?.evolvedDinos;
        if (Array.isArray(evolvedDinos) && evolvedDinos.length > 0) {
          serverGameState.dinos = evolvedDinos;
          hydrateDinoObjects(serverGameState.dinos);
          if (Array.isArray(payload?.eggs)) serverGameState.eggs = payload.eggs;
          if (typeof payload?.generation === 'number') {
            serverGameState.generation = payload.generation;
          } else {
            const generationsRun = Number(payload?.generationsRun || 1);
            serverGameState.generation = (serverGameState.generation || 1) + generationsRun;
          }
          if (payload?.topMatriarchLineage) {
            serverGameState.topMatriarchLineage = payload.topMatriarchLineage;
          }
          if (Array.isArray(payload?.fitnessGraph)) {
            serverGameState.fitnessGraph = payload.fitnessGraph;
          }
          serverGameState.ticks = 0;
          serverCallbacks.addLog(
            `Applied Generation ${serverGameState.generation} headless evolution state on server!`,
            'success'
          );
        }
      } else if (command === 'tiktokEvent') {
        const ev = req.body?.event;
        if (ev) {
          serverTikTokBroadcastState = processIncomingTikTokEvent(
            ev,
            serverGameState,
            serverTikTokBroadcastState,
            serverCallbacks
          );
          hydrateDinoObjects(serverGameState.dinos);
        }
      } else if (command === 'archiveGroup') {
        const packId = String(req.body?.packId || '').trim();
        if (packId && typeof archivePackGroup === 'function') {
          const archived = archivePackGroup(serverGameState, packId);
          if (archived) {
            serverCallbacks.addLog(
              `📜 Archived ${archived.subspecies} lineage (${archived.accolade.badge} ${archived.accolade.title} • ${archived.accolade.nestExp}% Nest EXP).`,
              'info'
            );
          }
        }
      }

      persistAuthoritativeWorldStateToDisk();
      res.json({
        ok: true,
        success: true,
        serverNow: Date.now(),
        serverTick: serverTotalTicks,
        resetId: currentEcosystemResetId,
        snapshot: buildAuthoritativeSnapshotPayload(),
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Admin command failed' });
    }
  });

  app.post('/api/ecosystem/archive-group', (req, res) => {
    try {
      const packId = String(req.body?.packId || '').trim();
      if (!packId) {
        res.status(400).json({ success: false, error: 'Missing packId' });
        return;
      }
      wakeServerActivity('host');
      const archived = typeof archivePackGroup === 'function'
        ? archivePackGroup(serverGameState, packId)
        : null;
      if (archived) {
        serverCallbacks.addLog(
          `📜 Archived ${archived.subspecies} lineage (${archived.accolade.badge} ${archived.accolade.title} • ${archived.accolade.nestExp}% Nest EXP).`,
          'info'
        );
        persistAuthoritativeWorldStateToDisk();
      }
      res.json({
        success: true,
        archived,
        archivedGroups: serverGameState.archivedGroups || [],
        deceasedDinos: serverGameState.deceasedDinos || [],
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Archive group error' });
    }
  });

  app.get('/api/sim/clock', (_req, res) => {
    res.json({
      success: true,
      serverOnline: isServerSimulationOnline,
      serverSleeping: isServerSleeping,
      serverNow: Date.now(),
      uptimeMs: Date.now() - SERVER_BOOT_TIME,
      serverTick: serverTotalTicks,
      resetId: currentEcosystemResetId,
      priorityCounters: serverPriorityCounters,
      priorityQueue: PRIORITY_QUEUE_CONFIG,
      activeControllersCount: activeLiveControllers.size,
      maxControllers: MAX_LIVE_CONTROLLERS,
      publishedUrl: PUBLISHED_APP_URL,
      authorizedHostEmail: AUTHORIZED_HOST_EMAIL,
      canonicalSimId: CANONICAL_SIM_ID,
    });
  });

  // Legacy POST /api/sponsors/snapshot kept as a safe read-only ack so clients never overwrite the authoritative server
  app.post('/api/sponsors/snapshot', (_req, res) => {
    const now = Date.now();
    const cutoff = Math.max(now - 6000, currentEcosystemResetId);
    const recentEvents = recentBroadcastEvents.filter((e) => e.timestamp >= cutoff);
    res.json({
      success: true,
      authoritativeServer: true,
      serverOnline: isServerSimulationOnline,
      serverSleeping: isServerSleeping,
      serverNow: now,
      serverTick: serverTotalTicks,
      resetId: currentEcosystemResetId,
      priorityCounters: serverPriorityCounters,
      priorityQueue: PRIORITY_QUEUE_CONFIG,
      activeControllers: serializeActiveControllers(),
      recentEvents,
    });
  });

  app.get('/api/sponsors/snapshot', (req, res) => {
    try {
      const now = Date.now();
      const role = String(req.query.role || '').toLowerCase();
      if (role === 'host' || role === 'controller') {
        wakeServerActivity(role);
      }
      const includeMap = req.query.includeMap === '1' || req.query.includeMap === 'true';
      const tierParam = String(req.query.tier || 'full').toLowerCase();
      let payload: any;
      if (tierParam === 'characters' || tierParam === 'critters') {
        payload = buildTieredCharactersPayload();
      } else if (tierParam === 'food') {
        payload = buildTieredFoodPayload(true);
      } else {
        payload = buildAuthoritativeSnapshotPayload();
      }
      res.json({
        success: true,
        serverOnline: isServerSimulationOnline,
        serverSleeping: isServerSleeping,
        serverNow: now,
        serverTick: serverTotalTicks,
        resetId: currentEcosystemResetId,
        priorityCounters: serverPriorityCounters,
        priorityQueue: PRIORITY_QUEUE_CONFIG,
        activeControllers: serializeActiveControllers(),
        snapshot: {
          timestamp: now,
          serverTick: serverTotalTicks,
          resetId: currentEcosystemResetId,
          payload: includeMap
            ? {
                ...payload,
                grid: serverGameState.grid,
                rocks: serverGameState.rocks,
                migrationPath: serverGameState.migrationPath,
                trails: serverGameState.trails,
                clouds: serverGameState.clouds,
              }
            : payload,
        },
        publishedUrl: PUBLISHED_APP_URL,
        canonicalSimId: CANONICAL_SIM_ID,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Snapshot fetch error' });
    }
  });

  // ============================================================================
  // PERSISTENT QA & BUG REPORT SYSTEM (.data/qa_reports.json)
  // ============================================================================
  interface QaFeedbackEntry {
    handle: string;
    vote: 'pass' | 'fail';
    comment: string;
    timestamp: number;
  }

  interface QaReportItem {
    id: string;
    category: 'bug' | 'mechanic' | 'user_submitted';
    title: string;
    expectedBehavior: string;
    attemptedFix: string;
    status: 'testing' | 'verified' | 'needs_work';
    passCount: number;
    failCount: number;
    feedback: QaFeedbackEntry[];
    createdAt: number;
    updatedAt: number;
  }

  const QA_REPORTS_FILE_PATH = path.join(DATA_DIR_PATH, 'qa_reports.json');

  const DEFAULT_SEEDED_QA_REPORTS: QaReportItem[] = [
    // ON GOING BUGS
    {
      id: 'bug-joystick-sync',
      category: 'bug',
      title: 'Joystick Movement & Server Velocity Reconciliation',
      expectedBehavior:
        'Moving the virtual joystick should smoothly move and rotate your dinosaur at 60 FPS while holding the stick, without waiting until you release it or snapping back.',
      attemptedFix:
        'Added velocity-projected client dead-reckoning + exponential error decay in liveEventProcessor.ts, preserved local vx/vy/angularVelocity in App.tsx snapshots, and removed duplicate pointermove RPC spam.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'bug-possession-drop',
      category: 'bug',
      title: 'Live Controller Possession & AI Takeover Desync',
      expectedBehavior:
        'Your spawned dinosaur should stay under your direct control without randomly reverting to AI or losing joystick responsiveness.',
      attemptedFix:
        'Unified @handle resolution across all controller RPCs and added auto-healing possession in server.ts executeRpcMove & executeRpcAction so serverTickLoop never strips isLiveControlled.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'bug-crouch-stuck',
      category: 'bug',
      title: 'Crouch Stance Toggle & Waking From Nap',
      expectedBehavior:
        'Tapping CROUCH cleanly toggles stealth crouch on and off, and waking up from a Nap returns your dinosaur to a normal standing posture.',
      attemptedFix:
        'Synchronized isCrouchWalking with isLowerCoG, cleared crouch when waking from a nap, and added an optimistic 650ms client stance lock so 60 FPS snapshots never overwrite your toggle.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'bug-bleed-permanent',
      category: 'bug',
      title: 'Bleed Stacks & Organ Hemorrhage Clotting',
      expectedBehavior:
        'Bleed stacks and Organ Hemorrhage should clot and mend over time—faster while Crouching or Napping—instead of permanently draining health until death.',
      attemptedFix:
        'Capped bleedStacks at 5 in combat.ts, tuned passive clotting timers (2.0s walking / 1.25s crouching / 0.67s napping), and added out-of-combat soft-tissue mending for organHemorrhage and tailLacerated.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'bug-nametag-blackout',
      category: 'bug',
      title: 'Name Tag Blackout & Overlapping Labels',
      expectedBehavior:
        'Dinosaur name tags should remain crisp and readable at all times without being blacked out by dark rectangles or covered by scent/carcass labels.',
      attemptedFix:
        'Added ctx.beginPath() inside drawSafeRoundRect, moved dinosaur name badges to render after all scent plumes and vocal rings, and added vertical anti-overlap spacing.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'bug-heavy-spam-cd',
      category: 'bug',
      title: 'Heavy Attack Auto-Spam & 100s+ Cooldown Glitch',
      expectedBehavior:
        'Holding ATTACK charges a single Heavy Attack impact without rapid-fire spamming on release, and action cooldowns stay within 0.5s–4.5s.',
      attemptedFix:
        'Added holdConsumedByImpactRef guard so auto-impact strikes never re-trigger on pointer release, and switched all cooldown timers to monotonic local Date.now().',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'bug-egg-lobby-timer',
      category: 'bug',
      title: 'Live Nest Egg Gestation Countdown in Lobby',
      expectedBehavior:
        'While in the Character Select lobby, egg gestation timers and nest egg counts should count down smoothly in real time.',
      attemptedFix:
        'Included active nests and eggs in the 20 FPS food/world WebSocket tier and synced serverTick so the lobby countdown updates continuously.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'bug-tiktok-login',
      category: 'bug',
      title: 'Direct Manual TikTok @Handle Login',
      expectedBehavior:
        'Entering your TikTok @handle logs in directly inside the lobby bar without opening a broken external OAuth popup.',
      attemptedFix:
        'Replaced the OAuth popup trigger with inline manual @handle login and removed the unused fetchTikTokAuthUrl helper.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    // NEW MECHANICS TO TEST
    {
      id: 'mech-joystick-fov',
      category: 'mechanic',
      title: '360° Analog Joystick & Directional Vision Cone',
      expectedBehavior:
        'Dragging the left joystick steers your dinosaur in isometric space with turn-rate physics and aligns your forward FOV cone with your heading.',
      attemptedFix:
        'Implemented 60 FPS client-side steering physics prediction paired with 60 Hz WebSocket server velocity reconciliation.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'mech-bite-attack',
      category: 'mechanic',
      title: 'Tap ATTACK: Fast Directional Bite / Strike',
      expectedBehavior:
        'Quickly tapping the red ATTACK circle performs a fast bite or strike aimed at the nearest target bone zone without locking into a grapple.',
      attemptedFix:
        'Bound quick pointer taps (<200ms) on the primary right-hand circle to attack_light with dynamic bone-zone targeting.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'mech-heavy-charge',
      category: 'mechanic',
      title: 'Hold ATTACK: Charge Heavy Bite & Jaw Grapple',
      expectedBehavior:
        'Holding ATTACK fills the overhead charge bar and initiates a high-damage Heavy Strike or Jaw Grapple (unlocking SHAKE, RIP FLESH, ANCHOR, RELEASE).',
      attemptedFix:
        'Added overhead character charge bar renderer and automatic grapple morph buttons when grabTargetId is active.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'mech-dash-sprint',
      category: 'mechanic',
      title: 'Tap / Hold RUN: Ambush Dash & Continuous Sprint',
      expectedBehavior:
        'Tapping RUN triggers a burst ambush dash; holding RUN sprints continuously while draining stamina and boosting impact momentum.',
      attemptedFix:
        'Wired tap (<240ms) to dash_boost impulse and hold (>=240ms) to continuous isPlayerRunning state.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'mech-crouch-stealth',
      category: 'mechanic',
      title: 'Tap CROUCH: Low-Profile Stealth & Ambush',
      expectedBehavior:
        'Tapping CROUCH lowers your center of gravity, reduces movement noise/detection radius, and prepares an ambush lunge.',
      attemptedFix:
        'Added optimistic client stance lock and server-synced isCrouchWalking + isLowerCoG toggle.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'mech-nap-mend',
      category: 'mechanic',
      title: 'Hold CROUCH: Deep Nap & Anatomical Healing',
      expectedBehavior:
        'Holding CROUCH out of combat enters a sleep state that rapidly regenerates Stamina, clots Bleed stacks, and heals Bone Fractures & Organ Bleed.',
      attemptedFix:
        'Connected hold action nap_start to accelerated bleed clotting (3x speed) and anatomical fracture/hemorrhage repair.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'mech-sniff-scent',
      category: 'mechanic',
      title: 'Tap / Hold SNIFF: Olfactory Plumes & Tracking',
      expectedBehavior:
        'Tapping or holding SNIFF reveals directional windborne scent ribbons leading to water, carcasses, prey, and threats.',
      attemptedFix:
        'Rendered wind-advected scent particles underneath UI name badges so trails are clear without obscuring labels.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'mech-vocal-roar',
      category: 'mechanic',
      title: 'Tap / Hold ROAR: Social Call & Intimidation Broadcast',
      expectedBehavior:
        'Tapping ROAR calls packmates; holding ROAR emits a heavy acoustic shockwave that intimidates nearby competitors.',
      attemptedFix:
        'Wired roar_light and roar_heavy to acoustic ring shaders and AI intimidation checks.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'mech-contextual-interact',
      category: 'mechanic',
      title: 'Contextual INTERACT Circle (Eat / Drink / Feed Nest)',
      expectedBehavior:
        'The INTERACT circle only appears when within 1 tile of water, food, or your Home Nest, allowing you to Drink, Eat, Grab chunks, or Feed your nest.',
      attemptedFix:
        'Added proximity-gated rendering to the left of the action arc with dynamic Drink/Eat/Feed Nest icons.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'mech-extract-nest',
      category: 'mechanic',
      title: 'Home Nest Compass & DNA Extraction',
      expectedBehavior:
        'The top-right bar shows your Home Nest compass and timer, revealing the Extract button only when the timer hits 0:00 or you reach your Home Nest.',
      attemptedFix:
        'Minimized top-right HUD bar to show compass + countdown and gated the Extract button on timer completion or Home Nest proximity.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'mech-paleo-ai',
      category: 'mechanic',
      title: 'Paleobiological Dinosaur AI Behaviours',
      expectedBehavior:
        'AI dinosaurs seek shade/water during midday heat, T. rex intimidates smaller carnivores off carcasses, Pterodactylus thermal-soars, and small theropods hunt at dusk/night.',
      attemptedFix:
        'Removed 410 lines of duplicate survival code in ecosystem.ts and added scientific thermoregulation, kleptoparasitism, thermal soaring, and nocturnal acuity.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'mech-egg-wriggle-shell',
      category: 'mechanic',
      title: 'Egg Stage Possession & 50%+ Strength Wriggle Shell',
      expectedBehavior:
        'Joining an egg spawns you inside the incubating egg on the Home Nest (1-min window). At 50% incubation, tapping WRIGGLE SHELL rolls a strength-based chance to shatter the shell early, adding +18% break chance per failed attempt.',
      attemptedFix:
        'Spawned live players with isEggStage=true, rendered the rocking nest egg on canvas, and added wriggle_shell action with cumulative break probability.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'mech-nest-objective-vocal-relay',
      category: 'mechanic',
      title: 'Top-Right Nest Objective Board, Nest EXP & Matriarch Vocal Chorus',
      expectedBehavior:
        'Below the Extract panel on the top right, the Nest Objective Board shows Overall Nest EXP (unlocking early extraction at 100%) and the Top 3 Matriarch Tasks. Spotting water/food and returning to Vocalize makes the Matriarch and entire group echo the call!',
      attemptedFix:
        'Added Nest Objective Board below Extract panel, auto-discovery of water/food within 6 tiles, and vocal_relay_report / Roar chorus echo across all pack members.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'mech-rotation-lock-strafe-pivot',
      category: 'mechanic',
      title: 'Above-Joystick Rotation Lock (Strafe / Walk Backwards & Drag-Aim)',
      expectedBehavior:
        'Tapping the button above the joystick locks rotation with slower 0.42x movement so you can strafe and walk backwards; holding and dragging left/right smoothly adjusts your locked aim heading.',
      attemptedFix:
        'Added Rotation Lock control above the virtual joystick and decoupled moveAngleRad from lockedHeadingRad in PhysicsEngine.updateDinoPhysics.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      id: 'mech-herbivore-phalanx-mud-wallow',
      category: 'mechanic',
      title: 'Triceratops Horn Ring, Stego/Ankylo Tail Bastion & Mud Wallowing',
      expectedBehavior:
        'Under threat, AI Triceratops form a defensive arc with horns locked outward while Stegosaurus/Ankylosaurus aim their tail weapons outward. Interacting on MUD coats your dinosaur to cool down and mask scent.',
      attemptedFix:
        'Implemented paleobiological defensive phalanx formations in ecosystem.ts and added 30s Mud Wallow coating via interact/mud_wallow.',
      status: 'testing',
      passCount: 0,
      failCount: 0,
      feedback: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
  ];

  function loadQaReportsFromDisk(): QaReportItem[] {
    try {
      if (fs.existsSync(QA_REPORTS_FILE_PATH)) {
        const raw = fs.readFileSync(QA_REPORTS_FILE_PATH, 'utf8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          // Merge any newly added seeded items while preserving existing votes & user-submitted bugs
          const byId = new Map<string, QaReportItem>();
          for (const item of parsed) {
            if (item && item.id) byId.set(item.id, item);
          }
          for (const seeded of DEFAULT_SEEDED_QA_REPORTS) {
            const existing = byId.get(seeded.id);
            if (existing) {
              existing.title = seeded.title;
              existing.expectedBehavior = seeded.expectedBehavior;
              existing.attemptedFix = seeded.attemptedFix;
            } else {
              byId.set(seeded.id, { ...seeded });
            }
          }
          return Array.from(byId.values());
        }
      }
    } catch (e) {
      console.warn('[QA Reports] Failed to read qa_reports.json, using defaults:', e);
    }
    return DEFAULT_SEEDED_QA_REPORTS.map((item) => ({ ...item, feedback: [...item.feedback] }));
  }

  let qaReportsState: QaReportItem[] = loadQaReportsFromDisk();

  function saveQaReportsToDisk() {
    try {
      fs.writeFileSync(QA_REPORTS_FILE_PATH, JSON.stringify(qaReportsState, null, 2), 'utf8');
    } catch (e) {
      console.warn('[QA Reports] Failed to save qa_reports.json:', e);
    }
  }
  saveQaReportsToDisk();

  app.get('/api/reports', (_req, res) => {
    res.json({
      success: true,
      reports: qaReportsState,
      updatedAt: Date.now(),
    });
  });

  app.post('/api/reports/vote', (req, res) => {
    try {
      const { id, handle, vote, comment } = req.body || {};
      const item = qaReportsState.find((r) => r.id === String(id || ''));
      if (!item) {
        return res.status(404).json({ success: false, error: 'Report item not found' });
      }
      const cleanVote: 'pass' | 'fail' = vote === 'fail' ? 'fail' : 'pass';
      const displayHandle = formatHandle(String(handle || '@Sponsor'));
      const cleanComment = String(comment || '').trim().slice(0, 500);
      const now = Date.now();

      // Replace previous vote from the same handle on this item or append
      const existingIdx = item.feedback.findIndex(
        (f) => f.handle.toLowerCase() === displayHandle.toLowerCase()
      );
      const entry: QaFeedbackEntry = {
        handle: displayHandle,
        vote: cleanVote,
        comment: cleanComment,
        timestamp: now,
      };
      if (existingIdx >= 0) {
        item.feedback[existingIdx] = entry;
      } else {
        item.feedback.unshift(entry);
      }
      item.passCount = item.feedback.filter((f) => f.vote === 'pass').length;
      item.failCount = item.feedback.filter((f) => f.vote === 'fail').length;
      item.status =
        item.failCount > 0 ? 'needs_work' : item.passCount > 0 ? 'verified' : 'testing';
      item.updatedAt = now;

      saveQaReportsToDisk();
      broadcastDirectSse({
        type: 'qa_reports_updated',
        reports: qaReportsState,
        updatedAt: now,
      });

      res.json({
        success: true,
        item,
        reports: qaReportsState,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Vote failed' });
    }
  });

  app.post('/api/reports/submit', (req, res) => {
    try {
      const { handle, title, expectedBehavior, actualBehavior } = req.body || {};
      const cleanTitle = String(title || '').trim().slice(0, 140);
      if (!cleanTitle) {
        return res.status(400).json({ success: false, error: 'Bug title is required' });
      }
      const displayHandle = formatHandle(String(handle || '@Sponsor'));
      const cleanExpected = String(expectedBehavior || '').trim().slice(0, 600);
      const cleanActual = String(actualBehavior || '').trim().slice(0, 600);
      const now = Date.now();

      const newReport: QaReportItem = {
        id: `user-bug-${now}-${Math.random().toString(36).slice(2, 6)}`,
        category: 'bug',
        title: cleanTitle,
        expectedBehavior:
          cleanExpected || 'Should function smoothly as expected by the player.',
        attemptedFix: cleanActual
          ? `Player Report (${displayHandle}): ${cleanActual} — Queued for AI review & fix on next update.`
          : `Submitted by ${displayHandle} — Queued for AI review & fix on next update.`,
        status: 'needs_work',
        passCount: 0,
        failCount: 1,
        feedback: [
          {
            handle: displayHandle,
            vote: 'fail',
            comment: cleanActual || cleanTitle,
            timestamp: now,
          },
        ],
        createdAt: now,
        updatedAt: now,
      };

      qaReportsState.unshift(newReport);
      saveQaReportsToDisk();
      broadcastDirectSse({
        type: 'qa_reports_updated',
        reports: qaReportsState,
        updatedAt: now,
      });

      res.json({
        success: true,
        item: newReport,
        reports: qaReportsState,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Submit failed' });
    }
  });

  // Serve the updated Master Design Document for direct download or programmatic inspection
  app.get('/api/design-doc', (_req, res) => {
    try {
      const docPath = path.join(__dirname, 'CRATER_MARCH_DESIGN_DOCUMENT.md');
      const content = fs.readFileSync(docPath, 'utf8');
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="CRATER_MARCH_DESIGN_DOCUMENT.md"');
      res.send(content);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || 'Failed to read CRATER_MARCH_DESIGN_DOCUMENT.md' });
    }
  });

  // Serve self-unregistering /sw.js with no-store headers so any browser with an old Service Worker immediately unregisters it
  app.get('/sw.js', (_req, res) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0');
    res.send(
      `self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil(
    self.registration.unregister().then(() => self.clients.matchAll()).then((clients) => {
      for (const client of clients) {
        if (client.url && 'navigate' in client) {
          client.navigate(client.url).catch(() => {});
        }
      }
    })
  );
});`
    );
  });

  // Serve static 3D models and visual assets with long-lived HTTP cache headers for phone caching
  app.use(
    '/models',
    express.static(path.join(__dirname, 'public', 'models'), {
      maxAge: '365d',
      immutable: true,
    })
  );
  app.use(
    '/assets',
    express.static(path.join(__dirname, 'public', 'assets'), {
      maxAge: '365d',
      immutable: true,
    })
  );

  // --- Vite Middleware (Development) or Static Serving (Production) ---
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  // Configure HTTP keep-alive above Cloud Run's 60s load balancer idle timeout to prevent premature socket resets
  httpServer.keepAliveTimeout = 65000;
  httpServer.headersTimeout = 66000;

  // Full-Duplex WebSocket Server (/ws) on Port 3000 with perMessageDeflate compression
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    perMessageDeflate: {
      zlibDeflateOptions: {
        chunkSize: 1024,
        memLevel: 7,
        level: 3,
      },
      zlibInflateOptions: {
        chunkSize: 10 * 1024,
      },
      clientNoContextTakeover: true,
      serverNoContextTakeover: true,
      serverMaxWindowBits: 10,
      concurrencyLimit: 10,
      threshold: 512,
    },
  });

  wss.on('connection', (ws, req) => {
    const reqUrl = new URL(req.url || '/ws', 'http://localhost:3000');
    const rawRole = String(reqUrl.searchParams.get('role') || 'viewer').toLowerCase();
    const prefersJsonParam = String(reqUrl.searchParams.get('format') || '').toLowerCase() === 'json';
    const role: 'host' | 'controller' | 'viewer' =
      rawRole === 'host' ? 'host' : rawRole === 'controller' ? 'controller' : 'viewer';
    const now = Date.now();

    wsClients.add(ws);
    wsClientMeta.set(ws, {
      role,
      prefersJson: prefersJsonParam,
      knownDinoMeta: new Map<string, string>(),
      connectedAt: now,
      lastSeenMs: now,
    });

    if (role === 'host' || role === 'controller') {
      wakeServerActivity(role);
    }

    // Immediately push status + initial character & delta environment frames to the newly connected socket
    try {
      const connMeta = wsClientMeta.get(ws);
      sendWsPayload(
        ws,
        {
          id: makeEventId('init'),
          type: 'status',
          username: streamStatus.username || '@system',
          nickname: 'System',
          status: { ...streamStatus },
          timestamp: now,
        },
        connMeta
      );
      const initCharMsg = {
        type: 'sim_tick_characters',
        fpsTier: 12,
        serverOnline: isServerSimulationOnline,
        serverSleeping: isServerSleeping,
        serverNow: now,
        serverTick: 0,
        resetId: currentEcosystemResetId,
        activeControllers: serializeActiveControllers(),
        snapshot: buildTieredCharactersPayload(),
      };
      if (connMeta && filterMessageForClientHook) {
        const culledChar = filterMessageForClientHook(initCharMsg, connMeta);
        if (culledChar && culledChar !== '__SKIP__') {
          sendWsPayload(ws, culledChar, connMeta);
        }
      } else {
        sendWsPayload(ws, initCharMsg, connMeta);
      }

      const initFoodMsg = {
        type: 'sim_tick_food',
        fpsTier: 3,
        serverOnline: isServerSimulationOnline,
        serverSleeping: isServerSleeping,
        serverNow: now,
        serverTick: 0,
        resetId: currentEcosystemResetId,
        snapshot: buildTieredFoodPayload(role !== 'controller'),
      };
      if (connMeta && filterMessageForClientHook) {
        const culledFood = filterMessageForClientHook(initFoodMsg, connMeta);
        if (culledFood && culledFood !== '__SKIP__') {
          sendWsPayload(ws, culledFood, connMeta);
        }
      } else {
        sendWsPayload(ws, initFoodMsg, connMeta);
      }
    } catch {
      // ignore initial send error
    }

    ws.on('message', (rawData, isBinary) => {
      try {
        let msg: any = null;
        if (isBinary && (rawData instanceof Buffer || rawData instanceof ArrayBuffer || ArrayBuffer.isView(rawData))) {
          const u8 =
            rawData instanceof ArrayBuffer
              ? new Uint8Array(rawData)
              : new Uint8Array((rawData as ArrayBufferView).buffer, (rawData as ArrayBufferView).byteOffset, (rawData as ArrayBufferView).byteLength);
          msg = msgpackDecode(u8);
        } else {
          msg = JSON.parse(String(rawData));
        }
        if (!msg || typeof msg !== 'object') return;
        const msgType = String(msg.type || '');
        const reqId = msg.reqId;
        const meta = wsClientMeta.get(ws);
        if (meta) {
          meta.lastSeenMs = Date.now();
          if (msg.preferText === true || msg.format === 'json') {
            meta.prefersJson = true;
          } else if (isBinary || msg.binarySupported === true) {
            meta.prefersJson = false;
          }
          if (msg.role === 'host' || msg.role === 'controller') {
            meta.role = msg.role;
          }
          if (msg.handle) {
            meta.handle = String(msg.handle);
          }
          if (msg.dinoId) {
            meta.dinoId = String(msg.dinoId);
          }
          if (typeof msg.lowDataMode === 'boolean') {
            meta.lowDataMode = msg.lowDataMode;
          }
        }

        if (msgType === 'ws_ping') {
          wakeServerActivity(meta?.role || 'viewer');
          const pingNow = Date.now();
          if (meta?.handle) {
            const cleanKey = meta.handle.trim().toLowerCase().replace(/^@+/, '');
            const ctrl = activeLiveControllers.get(cleanKey);
            if (ctrl) ctrl.lastHeartbeatMs = pingNow;
          } else if (meta?.dinoId) {
            for (const ctrl of activeLiveControllers.values()) {
              if (ctrl.possessedDinoId === meta.dinoId) {
                ctrl.lastHeartbeatMs = pingNow;
              }
            }
          }
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ws_pong',
                reqId,
                serverNow: pingNow,
                serverTick: serverTotalTicks,
                serverOnline: isServerSimulationOnline,
                serverSleeping: isServerSleeping,
                resetId: currentEcosystemResetId,
              })
            );
          }
          return;
        }

        if (msgType === 'ws_connect') {
          if (meta) {
            meta.role = 'controller';
            if (msg.handle) meta.handle = String(msg.handle);
          }
          const out = executeRpcConnect({
            handle: msg.handle,
            simId: msg.simId,
            displayName: msg.displayName,
            avatarUrl: msg.avatarUrl,
            savedDinos: msg.savedDinos,
            profile: msg.profile,
            handshakeId: msg.handshakeId || reqId,
          });
          if (meta && out.body?.controller?.possessedDinoId) {
            meta.dinoId = String(out.body.controller.possessedDinoId);
          }
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ws_rpc_response',
                rpcType: 'ws_connect',
                reqId,
                statusCode: out.statusCode,
                ...out.body,
              })
            );
          }
          return;
        }

        if (msgType === 'ws_possess') {
          if (meta) {
            meta.role = 'controller';
            if (msg.handle) meta.handle = String(msg.handle);
            if (msg.dinoId) meta.dinoId = String(msg.dinoId);
          }
          const out = executeRpcPossess({
            handle: msg.handle,
            simId: msg.simId,
            dinoId: msg.dinoId,
            incomingDino: msg.spawnedDino || msg.dino || null,
            subspecies: msg.subspecies,
            handshakeId: msg.handshakeId || reqId,
          });
          if (meta && (out.body?.possessedDinoId || out.body?.controller?.possessedDinoId)) {
            meta.dinoId = String(out.body?.possessedDinoId || out.body?.controller?.possessedDinoId);
          }
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ws_rpc_response',
                rpcType: 'ws_possess',
                reqId,
                statusCode: out.statusCode,
                ...out.body,
              })
            );
          }
          return;
        }

        if (msgType === 'ws_move') {
          if (meta) {
            meta.role = 'controller';
            if (msg.handle) meta.handle = String(msg.handle);
            if (msg.dinoId) meta.dinoId = String(msg.dinoId);
          }
          const out = executeRpcMove({
            handle: msg.handle,
            dinoId: msg.dinoId,
            seq: msg.seq,
            vx: msg.vx,
            vy: msg.vy,
            isRunning: msg.isRunning,
            isLowerCoG: msg.isLowerCoG,
            isRotationLocked: msg.isRotationLocked,
            isBackingUp: msg.isBackingUp,
            lockedHeadingRad: msg.lockedHeadingRad,
            clientX: msg.clientX,
            clientY: msg.clientY,
            heading: msg.heading,
            gazeHeading: msg.gazeHeading,
          });
          if (reqId && ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ws_rpc_response',
                rpcType: 'ws_move',
                reqId,
                statusCode: out.statusCode,
                ...out.body,
              })
            );
          }
          return;
        }

        if (msgType === 'ws_action') {
          if (meta) {
            meta.role = 'controller';
            if (msg.handle) meta.handle = String(msg.handle);
            if (msg.dinoId) meta.dinoId = String(msg.dinoId);
          }
          const out = executeRpcAction({
            handle: msg.handle,
            dinoId: msg.dinoId,
            actionId: msg.actionId,
            mode: msg.mode,
            seq: msg.seq,
            actionKey: msg.actionKey || msg.details?.actionKey || msg.handshakeId || reqId,
            details: msg.details,
          });
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ws_rpc_response',
                rpcType: 'ws_action',
                reqId,
                statusCode: out.statusCode,
                ...out.body,
              })
            );
          }
          return;
        }

        if (msgType === 'ws_release') {
          const out = executeRpcRelease({
            handle: msg.handle,
            dinoId: msg.dinoId,
            removeDino: msg.removeDino,
            disconnect: msg.disconnect,
            extract: msg.extract,
            savedDino: msg.savedDino,
            savedDinos: msg.savedDinos,
            profile: msg.profile,
            handshakeId: msg.handshakeId || reqId,
          });
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ws_rpc_response',
                rpcType: 'ws_release',
                reqId,
                statusCode: out.statusCode,
                ...out.body,
              })
            );
          }
          return;
        }

        if (msgType === 'ws_server_control') {
          const out = executeServerControlAction(msg.action);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ws_rpc_response',
                rpcType: 'ws_server_control',
                reqId,
                statusCode: out.statusCode,
                ...out.body,
              })
            );
          }
          return;
        }

        if (msgType === 'ws_diagnostics') {
          const diagPayload = buildServerDiagnosticsPayload(Boolean(msg.includeLogFile));
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ws_rpc_response',
                rpcType: 'ws_diagnostics',
                reqId,
                statusCode: 200,
                ...diagPayload,
              })
            );
          }
          return;
        }

        if (msgType === 'ws_diagnostics_toggle') {
          const enabled =
            typeof msg.enabled === 'boolean' ? Boolean(msg.enabled) : !serverDiagnosticsEnabled;
          serverDiagnosticsEnabled = enabled;
          recordServerDiagnostic(
            'server.diagnosticsToggle',
            `Server diagnostics capture ${enabled ? 'ENABLED' : 'PAUSED'} by server controller`,
            'INFO',
            { diagnosticsEnabled: enabled }
          );
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ws_rpc_response',
                rpcType: 'ws_diagnostics_toggle',
                reqId,
                statusCode: 200,
                ok: true,
                diagnosticsEnabled: serverDiagnosticsEnabled,
              })
            );
          }
          return;
        }

        if (msgType === 'ws_diagnostics_clear') {
          serverDiagnosticsRingBuffer.length = 0;
          serverHealthHistory.length = 0;
          recordServerDiagnostic(
            'server.diagnosticsCleared',
            'Server diagnostics buffer and health history cleared by server controller',
            'INFO'
          );
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'ws_rpc_response',
                rpcType: 'ws_diagnostics_clear',
                reqId,
                statusCode: 200,
                ok: true,
                diagnosticsLog: serverDiagnosticsRingBuffer,
              })
            );
          }
          return;
        }
      } catch {
        // ignore malformed client frame
      }
    });

    ws.on('close', () => {
      wsClients.delete(ws);
      wsClientMeta.delete(ws);
    });

    ws.on('error', () => {
      wsClients.delete(ws);
      wsClientMeta.delete(ws);
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[Crater March Server] Listening on http://0.0.0.0:${PORT} (WebSocket /ws active @ 60Hz)`);
  });
}

startServer();
