import { Dino, PackPattern, Tier } from '../types';
import { GameState, computeDinoOntogeneticSize } from './ecosystem';
import { GRID_SIZE, generateId } from '../constants';
import { auth, db } from './firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';

export const AUTHORIZED_HOST_EMAIL = 'midd.chris@gmail.com';
export function isCurrentAuthHost(): boolean {
  return Boolean(
    auth.currentUser?.email &&
      auth.currentUser.email.toLowerCase() === AUTHORIZED_HOST_EMAIL
  );
}
import { CombatEngine } from './combat';
import { ALL_32_DREAMCATCHER_LOCI, DreamcatcherDNASystem } from './dreamcatcherDNA';
import { cleanDinoName, hasMatching3DModel, normalizeSubspecies } from './dinoNames';

export interface SavedSponsorDino {
  id: string;
  name: string;
  supporter: string;
  species: 'carnivore' | 'herbivore' | 'piscivore';
  subspecies: string;
  tier: Tier;
  size: number;
  digestedGrowthMass: number;
  mealsDigested: number;
  age: number;
  maxAge: number;
  health: number;
  maxHealth: number;
  stamina: number;
  maxStamina: number;
  damage: number;
  speed: number;
  kills: number;
  packId: string;
  packHue: number;
  packPattern: PackPattern;
  isMatriarch?: boolean;
  dietQuality?: number;
  growthHormone?: number;
  boneDensity?: number;
  muscleMass?: number;
  maxSprintSpeed?: number;
  cellularRegeneration?: number;
  olfactoryReceptor?: number;
  metabolicEfficiency?: number;
  ringTraitsBitmask?: string;
  lociValues?: Record<string, number>;
  dnaQualityBonus?: number;
  extractionStreakAtSave?: number;
  // Crater March GDD Persistent DNA Matrix Upgrades
  boneDensityLevel?: number;     // 0..10 (Cortical thickness & fracture resistance)
  olfactoryLevel?: number;       // 0..10 (Scent plume & prey/water tracking range)
  metabolicLevel?: number;       // 0..10 (Digestion growth burst & stamina recovery)
  extractionsCompleted?: number; // Number of successful 20-30 min Home Nest extractions
  traits?: any[];
  genome?: number[];
  savedAt: number;
}

export interface SponsorProfile {
  handle: string; // Always starts with @, lowercase normalized key for storage lookup
  displayHandle?: string; // Exact capitalization as entered by the user, e.g. @ChrisMidd
  displayName: string;
  avatarUrl?: string;
  currentStreak: number;
  bestStreak: number;
  extractionStreak?: number;      // Consecutive successful extraction sessions without dying
  bestExtractionStreak?: number;
  sessionStreak?: number;         // Consecutive sessions played in streak
  expMultiplier?: number;         // Combined streak EXP multiplier
  lastLoginDate: string; // YYYY-MM-DD
  totalLogins: number;
  streakGrowthMultiplier: number; // e.g., 1.05, 1.15, 1.25...
  totalDnaShards: number;         // Banked genetic material from 20-30 min extractions
  totalExtractions: number;
  savedDinos: SavedSponsorDino[];
  updatedAt: number;
}

const LOCAL_STORAGE_KEY = 'crater_sponsor_profiles_v1';
const ACTIVE_SPONSOR_KEY = 'crater_active_sponsor_handle';
const ACTIVE_SPONSOR_DISPLAY_KEY = 'crater_active_sponsor_display_handle';

export function normalizeHandle(raw: string): string {
  const cleaned = cleanDinoName(raw || '').trim().replace(/^@+/, '').toLowerCase();
  return cleaned ? `@${cleaned}` : '@sponsor';
}

/**
 * Formats a sponsor handle preserving the exact user-specified capitalization,
 * prefixed with a single `@` and stripped of any trailing dinosaur species suffixes.
 */
export function formatDisplayHandle(raw: string): string {
  const cleaned = cleanDinoName(raw || '').trim().replace(/^@+/, '');
  return cleaned ? `@${cleaned}` : '@Sponsor';
}

export function getTodayDateString(timestamp = Date.now()): string {
  const d = new Date(timestamp);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getYesterdayDateString(timestamp = Date.now()): string {
  return getTodayDateString(timestamp - 86400000);
}

export function computeStreakMultiplier(
  dailyStreak: number,
  extractionStreak = 0,
  sessionStreak = 1
): number {
  const safeDaily = Math.max(1, dailyStreak || 1);
  const safeExtract = Math.max(0, extractionStreak || 0);
  const safeSession = Math.max(1, sessionStreak || 1);
  const mult =
    1.05 +
    (safeDaily - 1) * 0.08 +
    safeExtract * 0.22 +
    Math.max(0, safeSession - 1) * 0.12;
  return Number(Math.min(3.5, mult).toFixed(2));
}

function readLocalProfiles(): Record<string, SponsorProfile> {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) || {};
  } catch {
    return {};
  }
}

function writeLocalProfiles(profiles: Record<string, SponsorProfile>): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(profiles));
  } catch {
    // ignore storage quota errors
  }
}

export function cacheAuthoritativeSponsorProfile(serverProfile: SponsorProfile): SponsorProfile {
  if (!serverProfile || !serverProfile.handle) return serverProfile;
  const norm = normalizeHandle(serverProfile.handle);
  const display = formatDisplayHandle(
    serverProfile.displayHandle || serverProfile.displayName || serverProfile.handle
  );
  const mult = computeStreakMultiplier(
    serverProfile.currentStreak || 1,
    serverProfile.extractionStreak || 0,
    serverProfile.sessionStreak || 1
  );
  const normalizedProfile: SponsorProfile = {
    ...serverProfile,
    handle: norm,
    displayHandle: display,
    displayName: serverProfile.displayName || display.replace(/^@/, ''),
    currentStreak: serverProfile.currentStreak || 1,
    bestStreak: Math.max(serverProfile.bestStreak || 1, serverProfile.currentStreak || 1),
    extractionStreak: serverProfile.extractionStreak || 0,
    bestExtractionStreak: Math.max(
      serverProfile.bestExtractionStreak || 0,
      serverProfile.extractionStreak || 0
    ),
    sessionStreak: serverProfile.sessionStreak || 1,
    expMultiplier: serverProfile.expMultiplier || mult,
    streakGrowthMultiplier: serverProfile.streakGrowthMultiplier || serverProfile.expMultiplier || mult,
    lastLoginDate: serverProfile.lastLoginDate || getTodayDateString(),
    totalLogins: serverProfile.totalLogins || 1,
    totalDnaShards: serverProfile.totalDnaShards ?? 6,
    totalExtractions: serverProfile.totalExtractions || 0,
    savedDinos: Array.isArray(serverProfile.savedDinos) ? serverProfile.savedDinos : [],
    updatedAt: serverProfile.updatedAt || Date.now(),
  };
  const all = readLocalProfiles();
  all[norm] = normalizedProfile;
  writeLocalProfiles(all);
  return normalizedProfile;
}

export function getActiveSponsorHandle(): string {
  try {
    const direct =
      localStorage.getItem(ACTIVE_SPONSOR_DISPLAY_KEY) ||
      localStorage.getItem(ACTIVE_SPONSOR_KEY) ||
      localStorage.getItem('tiktok_supporter_name') ||
      '';
    if (direct && direct.trim()) {
      return direct.trim();
    }
    const profiles = readLocalProfiles();
    const sorted = Object.values(profiles).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    if (sorted.length > 0) {
      const recovered = sorted[0].displayHandle || sorted[0].handle || '';
      if (recovered) {
        localStorage.setItem(ACTIVE_SPONSOR_DISPLAY_KEY, recovered);
        localStorage.setItem(ACTIVE_SPONSOR_KEY, normalizeHandle(recovered));
        return recovered;
      }
    }
    return '';
  } catch {
    return '';
  }
}

export function setActiveSponsorHandle(handle: string): void {
  try {
    if (!handle) {
      localStorage.removeItem(ACTIVE_SPONSOR_KEY);
      localStorage.removeItem(ACTIVE_SPONSOR_DISPLAY_KEY);
      return;
    }
    const norm = normalizeHandle(handle);
    const display = formatDisplayHandle(handle);
    localStorage.setItem(ACTIVE_SPONSOR_KEY, norm);
    localStorage.setItem(ACTIVE_SPONSOR_DISPLAY_KEY, display);
    localStorage.setItem('tiktok_supporter_name', display);
  } catch {
    // ignore
  }
}

export function getLocalSponsorProfile(handle: string): SponsorProfile {
  const norm = normalizeHandle(handle);
  const display = formatDisplayHandle(handle);
  const all = readLocalProfiles();
  if (all[norm]) {
    const p = all[norm];
    if (p.totalDnaShards === undefined) p.totalDnaShards = 6;
    if (p.totalExtractions === undefined) p.totalExtractions = 0;
    if (p.extractionStreak === undefined) p.extractionStreak = 0;
    if (p.bestExtractionStreak === undefined) p.bestExtractionStreak = 0;
    if (p.sessionStreak === undefined) p.sessionStreak = 1;
    if (!p.displayHandle || p.displayHandle === p.handle) {
      if (handle && handle.trim().replace(/^@+/, '') !== norm.replace(/^@+/, '')) {
        p.displayHandle = display;
        p.displayName = display.replace(/^@/, '');
      } else {
        p.displayHandle = p.displayName ? `@${cleanDinoName(p.displayName).replace(/^@+/, '')}` : display;
      }
    }
    p.expMultiplier = computeStreakMultiplier(p.currentStreak, p.extractionStreak, p.sessionStreak);
    p.streakGrowthMultiplier = p.expMultiplier;
    return p;
  }
  const today = getTodayDateString();
  const baseMult = computeStreakMultiplier(1, 0, 1);
  return {
    handle: norm,
    displayHandle: display,
    displayName: display.replace(/^@/, ''),
    currentStreak: 1,
    bestStreak: 1,
    extractionStreak: 0,
    bestExtractionStreak: 0,
    sessionStreak: 1,
    expMultiplier: baseMult,
    lastLoginDate: today,
    totalLogins: 1,
    streakGrowthMultiplier: baseMult,
    totalDnaShards: 6, // Starter genetic shards for Persistent DNA Matrix customization
    totalExtractions: 0,
    savedDinos: [],
    updatedAt: Date.now(),
  };
}

/**
 * Records a sponsor activity or login for today, updating their Daily Login Streak
 * and syncing with LocalStorage, Backend Server, and Firestore.
 */
export function recordSponsorDailyStreakSync(
  handle: string,
  displayName?: string,
  avatarUrl?: string
): { profile: SponsorProfile; streakIncreased: boolean; isNewSponsor: boolean } {
  const norm = normalizeHandle(handle);
  const exactDisplay = formatDisplayHandle(displayName || handle);
  const all = readLocalProfiles();
  const today = getTodayDateString();
  const yesterday = getYesterdayDateString();

  const existing = all[norm];
  let streakIncreased = false;
  let isNewSponsor = false;

  let nextProfile: SponsorProfile;

  if (!existing) {
    isNewSponsor = true;
    const mult = computeStreakMultiplier(1, 0, 1);
    nextProfile = {
      handle: norm,
      displayHandle: exactDisplay,
      displayName: exactDisplay.replace(/^@/, ''),
      avatarUrl,
      currentStreak: 1,
      bestStreak: 1,
      extractionStreak: 0,
      bestExtractionStreak: 0,
      sessionStreak: 1,
      expMultiplier: mult,
      lastLoginDate: today,
      totalLogins: 1,
      streakGrowthMultiplier: mult,
      totalDnaShards: 6,
      totalExtractions: 0,
      savedDinos: [],
      updatedAt: Date.now(),
    };
  } else {
    let currentStreak = existing.currentStreak || 1;
    let totalLogins = existing.totalLogins || 1;
    let bonusShards = 0;

    if (existing.lastLoginDate === today) {
      // Already logged in today — preserve streak
    } else if (existing.lastLoginDate === yesterday) {
      currentStreak += 1;
      totalLogins += 1;
      streakIncreased = true;
      bonusShards = 2; // Daily streak return grants +2 DNA Shards
    } else {
      currentStreak = 1;
      totalLogins += 1;
      bonusShards = 1;
    }

    const bestStreak = Math.max(existing.bestStreak || 1, currentStreak);
    const extractionStreak = existing.extractionStreak || 0;
    const sessionStreak = existing.sessionStreak || 1;
    const mult = computeStreakMultiplier(currentStreak, extractionStreak, sessionStreak);
    // Preserve exact user capitalization if they typed mixed case
    const hasMixedCase = /[A-Z]/.test(handle || displayName || '');
    const resolvedDisplayHandle = hasMixedCase
      ? exactDisplay
      : existing.displayHandle || exactDisplay;

    nextProfile = {
      ...existing,
      displayHandle: resolvedDisplayHandle,
      displayName: resolvedDisplayHandle.replace(/^@/, ''),
      avatarUrl: avatarUrl || existing.avatarUrl,
      currentStreak,
      bestStreak,
      extractionStreak,
      bestExtractionStreak: Math.max(existing.bestExtractionStreak || 0, extractionStreak),
      sessionStreak,
      expMultiplier: mult,
      lastLoginDate: today,
      totalLogins,
      streakGrowthMultiplier: mult,
      totalDnaShards: (existing.totalDnaShards ?? 6) + bonusShards,
      totalExtractions: existing.totalExtractions || 0,
      savedDinos: Array.isArray(existing.savedDinos)
        ? existing.savedDinos.map((sd) => ({
            ...sd,
            name: resolvedDisplayHandle,
          }))
        : [],
      updatedAt: Date.now(),
    };
  }

  all[norm] = nextProfile;
  writeLocalProfiles(all);

  syncSponsorProfileRemote(nextProfile).catch(() => {});

  return { profile: nextProfile, streakIncreased, isNewSponsor };
}

export async function syncSponsorProfileRemote(profile: SponsorProfile): Promise<SponsorProfile> {
  const norm = normalizeHandle(profile.handle);

  try {
    const resp = await fetch('/api/sponsors/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ profile }),
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data?.profile) {
        const merged = mergeSponsorProfiles(profile, data.profile);
        const all = readLocalProfiles();
        all[norm] = merged;
        writeLocalProfiles(all);
        profile = merged;
      }
    }
  } catch {
    // ignore offline/network errors
  }

  try {
    const docId = norm.replace(/^@/, '');
    const docRef = doc(db, 'sponsorProfiles', docId);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const remoteData = snap.data() as SponsorProfile;
      profile = mergeSponsorProfiles(profile, remoteData);
      const all = readLocalProfiles();
      all[norm] = profile;
      writeLocalProfiles(all);
    }
    if (isCurrentAuthHost()) {
      const cleanProfile = JSON.parse(JSON.stringify(profile));
      await setDoc(docRef, cleanProfile, { merge: true });
    }
  } catch {
    // ignore quota or permission fallback
  }

  return profile;
}

export function mergeSponsorProfiles(a: SponsorProfile, b: SponsorProfile): SponsorProfile {
  const currentStreak = Math.max(a.currentStreak || 1, b.currentStreak || 1);
  const bestStreak = Math.max(a.bestStreak || 1, b.bestStreak || 1, currentStreak);
  const extractionStreak = (a.updatedAt || 0) >= (b.updatedAt || 0)
    ? (a.extractionStreak ?? b.extractionStreak ?? 0)
    : (b.extractionStreak ?? a.extractionStreak ?? 0);
  const bestExtractionStreak = Math.max(
    a.bestExtractionStreak || 0,
    b.bestExtractionStreak || 0,
    extractionStreak
  );
  const sessionStreak = Math.max(a.sessionStreak || 1, b.sessionStreak || 1);
  const totalLogins = Math.max(a.totalLogins || 1, b.totalLogins || 1);
  const totalDnaShards = Math.max(a.totalDnaShards ?? 6, b.totalDnaShards ?? 6);
  const totalExtractions = Math.max(a.totalExtractions || 0, b.totalExtractions || 0);
  const displayHandle =
    (a.displayHandle && /[A-Z]/.test(a.displayHandle) ? a.displayHandle : undefined) ||
    (b.displayHandle && /[A-Z]/.test(b.displayHandle) ? b.displayHandle : undefined) ||
    a.displayHandle ||
    b.displayHandle ||
    formatDisplayHandle(a.displayName || b.displayName || a.handle || b.handle);

  const dinoMap = new Map<string, SavedSponsorDino>();
  for (const d of b.savedDinos || []) {
    if (d && d.id) dinoMap.set(d.id, { ...d, name: displayHandle });
  }
  for (const d of a.savedDinos || []) {
    if (d && d.id) {
      const existing = dinoMap.get(d.id);
      if (!existing || (d.savedAt || 0) >= (existing.savedAt || 0)) {
        dinoMap.set(d.id, { ...d, name: displayHandle });
      }
    }
  }

  const mult = computeStreakMultiplier(currentStreak, extractionStreak, sessionStreak);

  return {
    handle: a.handle || b.handle,
    displayHandle,
    displayName: displayHandle.replace(/^@/, ''),
    avatarUrl: a.avatarUrl || b.avatarUrl,
    currentStreak,
    bestStreak,
    extractionStreak,
    bestExtractionStreak,
    sessionStreak,
    expMultiplier: mult,
    lastLoginDate: a.lastLoginDate >= b.lastLoginDate ? a.lastLoginDate : b.lastLoginDate,
    totalLogins,
    streakGrowthMultiplier: mult,
    totalDnaShards,
    totalExtractions,
    savedDinos: Array.from(dinoMap.values()).sort((x, y) => (y.savedAt || 0) - (x.savedAt || 0)),
    updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0),
  };
}

/**
 * Serialize a living hatched dinosaur into a SavedSponsorDino record
 */
export function serializeDinoForVault(
  dino: Dino,
  handle: string,
  prevSaved?: SavedSponsorDino,
  extractionStreak = 0
): SavedSponsorDino {
  const norm = normalizeHandle(handle);
  const profile = getLocalSponsorProfile(handle);
  const displayHandle = profile.displayHandle || formatDisplayHandle(dino.name || handle);

  // Increase DNA point quality based on consecutive extraction streak
  const streakQualityBoost = Number((Math.min(0.28, extractionStreak * 0.035)).toFixed(3));
  const lociValues: Record<string, number> = { ...(prevSaved?.lociValues || {}) };
  for (const locus of ALL_32_DREAMCATCHER_LOCI) {
    const rawVal = (dino as any)[locus.key] ?? lociValues[locus.key] ?? locus.defaultVal;
    const boosted = Math.max(
      locus.min,
      Math.min(locus.max, Number((rawVal + streakQualityBoost * 0.45).toFixed(3)))
    );
    lociValues[locus.key] = boosted;
    (dino as any)[locus.key] = boosted;
  }

  const boneDensity = Number(
    Math.min(1.95, (dino.boneDensity || prevSaved?.boneDensity || 1.08) + streakQualityBoost * 0.35).toFixed(2)
  );
  const olfactoryReceptor = Number(
    Math.min(1.95, (dino.olfactoryReceptor || prevSaved?.olfactoryReceptor || 1.08) + streakQualityBoost * 0.35).toFixed(2)
  );
  const metabolicEfficiency = Number(
    Math.min(1.95, (dino.metabolicEfficiency || prevSaved?.metabolicEfficiency || 1.08) + streakQualityBoost * 0.35).toFixed(2)
  );

  return {
    id: dino.sourceSavedDinoId || prevSaved?.id || dino.id,
    name: displayHandle,
    supporter: displayHandle,
    species: dino.species,
    subspecies: dino.subspecies || (dino.species === 'carnivore' ? 'Ceratosaurus' : 'Triceratops'),
    tier: dino.tier || 'juvenile',
    size: Number((dino.size || 1.0).toFixed(2)),
    digestedGrowthMass: Number((dino.digestedGrowthMass || 0).toFixed(3)),
    mealsDigested: (dino.mealsDigested || 0) + (prevSaved?.mealsDigested || 0),
    age: dino.age || 100,
    maxAge: dino.maxAge && dino.maxAge >= 10000 ? dino.maxAge : 20000,
    health: Math.max(40, Math.round(dino.health || dino.maxHealth || 100)),
    maxHealth: Math.round(dino.maxHealth || 100),
    stamina: Math.round(dino.stamina || dino.maxStamina || 100),
    maxStamina: Math.round(dino.maxStamina || 100),
    damage: Math.round((dino.damage || 18) * (1 + streakQualityBoost * 0.25)),
    speed: dino.speed || 1.0,
    kills: (dino.kills || 0) + (prevSaved?.kills || 0),
    packId: dino.packId || `pack_${norm.replace(/^@/, '')}`,
    packHue: dino.packHue ?? 160,
    packPattern: dino.packPattern || 'striped',
    isMatriarch: dino.isMatriarch,
    dietQuality: dino.dietQuality || 1.5,
    growthHormone: Number(Math.min(1.85, (dino.growthHormone || 1.1) + streakQualityBoost * 0.25).toFixed(2)),
    boneDensity,
    muscleMass: Number(Math.min(1.9, (dino.muscleMass || 1.08) + streakQualityBoost * 0.3).toFixed(2)),
    maxSprintSpeed: Number(Math.min(1.75, (dino.maxSprintSpeed || 1.08) + streakQualityBoost * 0.25).toFixed(2)),
    cellularRegeneration: Number(Math.min(1.9, (dino.cellularRegeneration || 1.08) + streakQualityBoost * 0.3).toFixed(2)),
    olfactoryReceptor,
    metabolicEfficiency,
    ringTraitsBitmask: DreamcatcherDNASystem.serializeToBitmask(dino),
    lociValues,
    dnaQualityBonus: Number(((prevSaved?.dnaQualityBonus || 0) + streakQualityBoost).toFixed(2)),
    extractionStreakAtSave: extractionStreak,
    boneDensityLevel: prevSaved?.boneDensityLevel ?? Math.max(1, Math.round((boneDensity - 1.0) * 10)),
    olfactoryLevel: prevSaved?.olfactoryLevel ?? Math.max(1, Math.round((olfactoryReceptor - 1.0) * 10)),
    metabolicLevel: prevSaved?.metabolicLevel ?? Math.max(1, Math.round((metabolicEfficiency - 1.0) * 10)),
    extractionsCompleted: (prevSaved?.extractionsCompleted || 0) + 1,
    traits: Array.isArray(dino.traits) ? dino.traits : [],
    genome: Array.isArray(dino.genome) ? dino.genome.slice(0, 160) : undefined,
    savedAt: Date.now(),
  };
}

/**
 * Find or assign the best Home Nest for a dinosaur so sponsors work directly with their nest/herd
 */
export function resolveHomeNestForSpecies(
  state: GameState,
  species: 'carnivore' | 'herbivore' | 'piscivore',
  subspecies: string,
  _packHue?: number,
  preferredPackId?: string,
  preferredHomeNest?: { x: number; y: number }
): { x: number; y: number; packId?: string; packHue?: number; nestId?: string } {
  const nests = state.nests || [];
  // 1. Always match by exact packId first so rival groups of the same species never cross-reference each other's nest!
  if (preferredPackId) {
    const packNest = nests.find((n) => n && n.packId === preferredPackId);
    const packMatriarch =
      state.dinos.find((d) => d.health > 0 && !d.dead && d.packId === preferredPackId && d.isMatriarch) ||
      state.dinos.find((d) => d.health > 0 && !d.dead && d.packId === preferredPackId);
    if (packNest) {
      const resolvedHue =
        typeof (packNest as any).packHue === 'number'
          ? (packNest as any).packHue
          : typeof packMatriarch?.packHue === 'number'
            ? packMatriarch.packHue
            : _packHue;
      return {
        x: packNest.x,
        y: packNest.y,
        packId: preferredPackId,
        packHue: resolvedHue,
        nestId: packNest.id,
      };
    }
    if (packMatriarch) {
      const nestPos = packMatriarch.homeNest || preferredHomeNest || { x: packMatriarch.x, y: packMatriarch.y };
      return {
        x: nestPos.x,
        y: nestPos.y,
        packId: preferredPackId,
        packHue: typeof packMatriarch.packHue === 'number' ? packMatriarch.packHue : _packHue,
      };
    }
  }

  // 2. Match by explicit homeNest coordinates or packHue if provided (only for the SAME subspecies so another species' nest never gets set as Home Nest!)
  if (preferredHomeNest && typeof preferredHomeNest.x === 'number' && typeof preferredHomeNest.y === 'number') {
    const coordNest = nests.find(
      (n) =>
        n &&
        (!n.subspecies || n.subspecies === subspecies) &&
        Math.hypot(n.x - preferredHomeNest.x, n.y - preferredHomeNest.y) <= 3.5
    );
    if (coordNest) {
      return {
        x: coordNest.x,
        y: coordNest.y,
        packId: coordNest.packId || preferredPackId,
        packHue: typeof (coordNest as any).packHue === 'number' ? (coordNest as any).packHue : _packHue,
        nestId: coordNest.id,
      };
    }
    return {
      x: preferredHomeNest.x,
      y: preferredHomeNest.y,
      packId: preferredPackId || `pack_${subspecies.toLowerCase()}`,
      packHue: _packHue,
    };
  }

  const hueNest =
    typeof _packHue === 'number'
      ? nests.find((n) => n.subspecies === subspecies && (n as any).packHue === _packHue)
      : undefined;
  const exactNest = hueNest || nests.find((n) => n.subspecies === subspecies);
  if (exactNest) {
    const nestPackMember = exactNest.packId
      ? state.dinos.find((d) => d.health > 0 && !d.dead && d.packId === exactNest.packId && d.isMatriarch) ||
        state.dinos.find((d) => d.health > 0 && !d.dead && d.packId === exactNest.packId)
      : state.dinos.find((d) => d.health > 0 && !d.dead && d.subspecies === subspecies && d.isMatriarch && d.packId) ||
        state.dinos.find((d) => d.health > 0 && !d.dead && d.subspecies === subspecies && d.packId);
    const resolvedPackId = exactNest.packId || nestPackMember?.packId;
    const resolvedPackHue =
      typeof (exactNest as any).packHue === 'number'
        ? (exactNest as any).packHue
        : typeof nestPackMember?.packHue === 'number'
          ? nestPackMember.packHue
          : _packHue;
    if (resolvedPackId && !exactNest.packId) exactNest.packId = resolvedPackId;
    return {
      x: exactNest.x,
      y: exactNest.y,
      packId: resolvedPackId,
      packHue: resolvedPackHue,
      nestId: exactNest.id,
    };
  }

  const sameSubMatriarch =
    state.dinos.find((d) => d.health > 0 && !d.dead && d.subspecies === subspecies && d.isMatriarch && d.packId) ||
    state.dinos.find((d) => d.health > 0 && !d.dead && d.subspecies === subspecies && d.packId);
  if (sameSubMatriarch) {
    const nestPos = sameSubMatriarch.homeNest || { x: sameSubMatriarch.x, y: sameSubMatriarch.y };
    return {
      x: nestPos.x,
      y: nestPos.y,
      packId: sameSubMatriarch.packId,
      packHue: sameSubMatriarch.packHue,
    };
  }
  return {
    x: Math.max(10, Math.min(GRID_SIZE - 10, state.cameraX || GRID_SIZE / 2)),
    y: Math.max(10, Math.min(GRID_SIZE - 10, state.cameraY || GRID_SIZE / 2)),
    packId: preferredPackId || `pack_${subspecies.toLowerCase()}`,
    packHue: _packHue,
  };
}

/**
 * Records that the sponsor's active dinosaur died during the session:
 * - Unextracted session progress is lost (not saved to DNA Roster).
 * - Consecutive extraction streak resets to 0.
 */
export function recordSponsorSessionDeath(
  handle: string,
  deadDinoId?: string,
  state?: GameState
): SponsorProfile {
  const norm = normalizeHandle(handle);
  const all = readLocalProfiles();
  const profile = all[norm] || getLocalSponsorProfile(handle);

  profile.extractionStreak = 0;
  profile.sessionStreak = 1;
  profile.expMultiplier = computeStreakMultiplier(profile.currentStreak || 1, 0, 1);
  profile.streakGrowthMultiplier = profile.expMultiplier;
  profile.updatedAt = Date.now();

  all[norm] = profile;
  writeLocalProfiles(all);

  if (state && deadDinoId) {
    state.dinos = state.dinos.filter((d) => d.id !== deadDinoId);
  }

  syncSponsorProfileRemote(profile).catch(() => {});
  return profile;
}

/**
 * Complete a 20-30 minute Home Nest Extraction (or Nest Objective Completion Extraction),
 * banking harvested DNA Shards, upgrading DNA point quality based on consecutive extraction streak,
 * saving the dinosaur in the DNA Roster, and resetting the session characters.
 */
export async function extractSponsorDinoAtNest(
  handle: string,
  dinoOrId: Dino | string,
  state: GameState,
  onResetSession?: () => void
): Promise<{
  extracted: boolean;
  extractedDino: SavedSponsorDino | null;
  shardsEarned: number;
  shardsAwarded: number;
  extractionStreak: number;
  dnaQualityBoostPct: number;
  profile: SponsorProfile;
}> {
  const norm = normalizeHandle(handle);
  const clean = norm.replace(/^@/, '');
  const all = readLocalProfiles();
  let profile = all[norm] || getLocalSponsorProfile(handle);

  const dino =
    typeof dinoOrId === 'string'
      ? state.dinos.find((d) => d.id === dinoOrId)
      : dinoOrId;

  if (!dino || dino.health <= 0 || dino.dead) {
    return {
      extracted: false,
      extractedDino: null,
      shardsEarned: 0,
      shardsAwarded: 0,
      extractionStreak: profile.extractionStreak || 0,
      dnaQualityBoostPct: 0,
      profile,
    };
  }

  // Increment consecutive extraction streak!
  const nextExtractionStreak = (profile.extractionStreak || 0) + 1;
  profile.extractionStreak = nextExtractionStreak;
  profile.bestExtractionStreak = Math.max(
    profile.bestExtractionStreak || 0,
    nextExtractionStreak
  );
  profile.sessionStreak = (profile.sessionStreak || 1) + 1;
  profile.expMultiplier = computeStreakMultiplier(
    profile.currentStreak || 1,
    profile.extractionStreak,
    profile.sessionStreak
  );
  profile.streakGrowthMultiplier = profile.expMultiplier;

  const lookupId = dino.sourceSavedDinoId || dino.id;
  const prevSaved =
    (profile.savedDinos || []).find((d) => d.id === lookupId) ||
    (profile.savedDinos || []).find((d) => d.subspecies === dino.subspecies);
  const serialized = serializeDinoForVault(dino, handle, prevSaved, nextExtractionStreak);

  // Calculate DNA Shards earned from survival duration, nest cooperation, kills, and extraction streak
  const elapsedMinutes = dino.sessionSpawnTime
    ? Math.max(1, (Date.now() - dino.sessionSpawnTime) / 60000)
    : 5;
  const durationShards = elapsedMinutes >= 20 ? 6 : elapsedMinutes >= 10 ? 4 : 2;
  const coopShards = Math.floor((dino.nestCoopScore || 0) / 30);
  const combatShards = (dino.dnaShardsHarvested || 0) + (dino.kills || 0);
  const streakBonusShards = Math.min(8, nextExtractionStreak * 2);
  const shardsEarned = Math.max(3, durationShards + coopShards + combatShards + streakBonusShards);

  serialized.health = serialized.maxHealth; // Full rehabilitation in DNA Vault

  const existingVaultMap = new Map<string, SavedSponsorDino>();
  for (const sd of profile.savedDinos || []) {
    // Keep only the latest save per subspecies so each species automatically upgrades its own DNA save
    if (sd.subspecies !== serialized.subspecies && sd.id !== serialized.id) {
      existingVaultMap.set(sd.id, sd);
    }
  }
  existingVaultMap.set(serialized.id, serialized);

  profile.savedDinos = Array.from(existingVaultMap.values())
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(0, 14);
  profile.totalDnaShards = (profile.totalDnaShards || 0) + shardsEarned;
  profile.totalExtractions = (profile.totalExtractions || 0) + 1;
  profile.updatedAt = Date.now();

  all[norm] = profile;
  writeLocalProfiles(all);

  // Remove extracted dinosaur from active battlefield
  state.dinos = state.dinos.filter((d) => d.id !== dino.id);

  // Persist extracted DNA to authoritative server BEFORE invoking onResetSession so reconnects see the new DNA immediately
  try {
    const resp = await fetch('/api/sponsors/save-dino', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        handle: norm,
        savedDinos: profile.savedDinos,
        profile,
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      if (data?.profile) {
        profile = mergeSponsorProfiles(profile, data.profile);
        const latestAll = readLocalProfiles();
        latestAll[norm] = profile;
        writeLocalProfiles(latestAll);
      }
    }
  } catch {
    // ignore network error; local storage already holds the extracted DNA
  }

  if (isCurrentAuthHost()) {
    try {
      const docRef = doc(db, 'sponsorProfiles', clean);
      await setDoc(docRef, JSON.parse(JSON.stringify(profile)), { merge: true });
    } catch {
      // ignore
    }
  }

  if (onResetSession) {
    onResetSession();
  }

  const dnaQualityBoostPct = Math.round(Math.min(28, nextExtractionStreak * 3.5));

  return {
    extracted: true,
    extractedDino: serialized,
    shardsEarned,
    shardsAwarded: shardsEarned,
    extractionStreak: nextExtractionStreak,
    dnaQualityBoostPct,
    profile,
  };
}

/**
 * Safely merges a remote/server SponsorProfile with local storage and writes the merged result back,
 * ensuring extracted DNA in `savedDinos` is never lost across ecosystem resets or reconnects.
 */
export function saveAndMergeSponsorProfileLocal(incoming: SponsorProfile): SponsorProfile {
  const norm = normalizeHandle(incoming.handle || incoming.displayHandle || 'sponsor');
  const all = readLocalProfiles();
  const existing = all[norm];
  const merged = existing ? mergeSponsorProfiles(existing, incoming) : incoming;
  all[norm] = merged;
  writeLocalProfiles(all);
  return merged;
}

/**
 * Spend banked DNA Shards to upgrade a dinosaur's Persistent DNA Matrix in the Roster
 * (Bone Density Mutations, Olfactory Receptor Upgrades, or Metabolic Adaptations).
 */
export function upgradeSavedDinoMutation(
  handle: string,
  savedDinoId: string,
  branch: 'bone' | 'olfactory' | 'metabolic'
): { success: boolean; profile: SponsorProfile; message: string } {
  const norm = normalizeHandle(handle);
  const all = readLocalProfiles();
  const profile = all[norm] || getLocalSponsorProfile(handle);

  const dino = (profile.savedDinos || []).find((d) => d.id === savedDinoId);
  if (!dino) {
    return { success: false, profile, message: 'Select a saved dinosaur in your DNA Roster first.' };
  }

  const cost = 1;
  if ((profile.totalDnaShards || 0) < cost) {
    return {
      success: false,
      profile,
      message: `Need ${cost} DNA Shards (Extract at Home Nest or deliver food to your nest to earn more).`,
    };
  }

  if (branch === 'bone') {
    const lvl = dino.boneDensityLevel || 1;
    if (lvl >= 10) return { success: false, profile, message: 'Bone Density Mutation is at maximum tier (Lv.10).' };
    dino.boneDensityLevel = lvl + 1;
    dino.boneDensity = Number(Math.min(1.95, (dino.boneDensity || 1.08) + 0.08).toFixed(2));
    dino.maxHealth = Math.round((dino.maxHealth || 140) + 16);
    dino.health = dino.maxHealth;
  } else if (branch === 'olfactory') {
    const lvl = dino.olfactoryLevel || 1;
    if (lvl >= 10) return { success: false, profile, message: 'Olfactory Receptor Upgrade is at maximum tier (Lv.10).' };
    dino.olfactoryLevel = lvl + 1;
    dino.olfactoryReceptor = Number(Math.min(1.95, (dino.olfactoryReceptor || 1.08) + 0.09).toFixed(2));
    dino.damage = Math.round((dino.damage || 22) + 3);
  } else {
    const lvl = dino.metabolicLevel || 1;
    if (lvl >= 10) return { success: false, profile, message: 'Metabolic Adaptation is at maximum tier (Lv.10).' };
    dino.metabolicLevel = lvl + 1;
    dino.metabolicEfficiency = Number(Math.min(1.95, (dino.metabolicEfficiency || 1.08) + 0.08).toFixed(2));
    dino.maxStamina = Math.round((dino.maxStamina || 110) + 14);
    dino.stamina = dino.maxStamina;
    dino.maxSprintSpeed = Number(Math.min(1.6, (dino.maxSprintSpeed || 1.1) + 0.05).toFixed(2));
  }

  profile.totalDnaShards = Math.max(0, (profile.totalDnaShards || 0) - cost);
  dino.savedAt = Date.now();
  profile.updatedAt = Date.now();

  all[norm] = profile;
  writeLocalProfiles(all);
  syncSponsorProfileRemote(profile).catch(() => {});

  const branchLabel =
    branch === 'bone'
      ? 'Cortical Bone Density'
      : branch === 'olfactory'
        ? 'Olfactory Receptor Acuity'
        : 'Hyper-Metabolic Adaptation';

  return {
    success: true,
    profile,
    message: `Upgraded ${dino.name}'s ${branchLabel}!`,
  };
}

/**
 * Disconnect / leave live control without extracting:
 * Per session-extraction rules, unextracted session progress is NOT automatically saved on disconnect;
 * the dinosaur remains in the session (controlled by AI while disconnected) until extracted at the Home Nest.
 */
export async function saveSurvivorDinosOnLogout(
  handle: string,
  state: GameState,
  _extractFromSession = false
): Promise<{ savedCount: number; profile: SponsorProfile }> {
  const norm = normalizeHandle(handle);
  const clean = norm.replace(/^@/, '');
  const all = readLocalProfiles();
  const profile = all[norm] || getLocalSponsorProfile(handle);

  // Release live player control lock so AI takes over while disconnected
  for (const d of state.dinos) {
    if (
      (d.supporter && d.supporter.toLowerCase().replace(/^@+/, '') === clean) ||
      (d.name && d.name.toLowerCase().replace(/^@+/, '') === clean) ||
      (d.possessedByControllerId && d.possessedByControllerId.toLowerCase().replace(/^@+/, '') === clean)
    ) {
      d.isLiveControlled = false;
      d.possessedByControllerId = undefined;
      d.playerControlledUntil = 0;
      d.playerInputVx = 0;
      d.playerInputVy = 0;
      d.isPlayerRunning = false;
      (d as any).isChargingHeavyAttack = false;
      (d as any).heavyAttackCharge = 0;
    }
  }

  return { savedCount: 0, profile };
}

/**
 * Deploy a saved DNA from a sponsor's Persistent DNA Matrix Roster into a new session:
 * Joining a session ALWAYS starts by hatching and growing from an egg/hatchling at the Home Nest,
 * inheriting the saved DNA's genetic loci and streak EXP multiplier!
 * Note: The saved DNA remains in the roster as baseline; if the player survives and extracts,
 * its stats and DNA point quality are upgraded; if they die, only this session's progress is lost.
 */
export async function deploySavedDinoToSession(
  handle: string,
  savedDinoId: string,
  state: GameState,
  targetSubspecies?: string
): Promise<{ dino: Dino | null; profile: SponsorProfile }> {
  const norm = normalizeHandle(handle);
  const clean = norm.replace(/^@/, '');
  const all = readLocalProfiles();
  const profile = all[norm] || getLocalSponsorProfile(handle);
  const displayHandle = profile.displayHandle || formatDisplayHandle(handle);

  const saved = profile.savedDinos.find((d) => d.id === savedDinoId);
  if (!saved) {
    return { dino: null, profile };
  }

  const rawChosenSubspecies = targetSubspecies || saved.subspecies;
  const herbSubs = ['Triceratops', 'Stegosaurus', 'Ankylosaurus', 'Brachiosaurus', 'Parasaurolophus', 'Pachycephalosaurus', 'Iguanodon'];
  const piscSubs = ['Spinosaurus', 'Pterodactylus', 'Pternodon', 'Pteranodon', 'Plesiosaurus'];
  const chosenSpecies: 'carnivore' | 'herbivore' | 'piscivore' = herbSubs.includes(rawChosenSubspecies)
    ? 'herbivore'
    : piscSubs.includes(rawChosenSubspecies)
      ? 'piscivore'
      : 'carnivore';
  const chosenSubspecies = hasMatching3DModel(rawChosenSubspecies)
    ? rawChosenSubspecies
    : normalizeSubspecies(rawChosenSubspecies, chosenSpecies);

  // Remove any previous active session instance of this sponsor's dino so there is only 1 active avatar
  state.dinos = state.dinos.filter(
    (d) =>
      !(
        (d.supporter && d.supporter.toLowerCase().replace(/^@+/, '') === clean) ||
        d.sourceSavedDinoId === saved.id
      )
  );

  // Increment session streak and compute EXP multiplier
  profile.sessionStreak = (profile.sessionStreak || 1) + 1;
  const expMult = computeStreakMultiplier(
    profile.currentStreak || 1,
    profile.extractionStreak || 0,
    profile.sessionStreak
  );
  profile.expMultiplier = expMult;
  profile.streakGrowthMultiplier = expMult;
  profile.updatedAt = Date.now();
  all[norm] = profile;
  writeLocalProfiles(all);

  const homeNestInfo = resolveHomeNestForSpecies(state, chosenSpecies, chosenSubspecies);
  let spawnX = Math.max(6, Math.min(GRID_SIZE - 6, homeNestInfo.x));
  let spawnY = Math.max(6, Math.min(GRID_SIZE - 6, homeNestInfo.y));
  let packHue = homeNestInfo.packHue ?? saved.packHue ?? 160;
  let packPattern = saved.packPattern || 'striped';
  let packId = homeNestInfo.packId || saved.packId || `pack_${chosenSubspecies.toLowerCase()}`;

  // Consume an available egg belonging to this species / nest when hatching saved DNA!
  let targetEggIdx = state.eggs.findIndex(
    (e) =>
      (e.subspecies === chosenSubspecies || (homeNestInfo.packId && e.packId === homeNestInfo.packId)) &&
      e.supporter &&
      e.supporter.toLowerCase().replace(/^@+/, '') === clean
  );
  if (targetEggIdx === -1) {
    targetEggIdx = state.eggs.findIndex(
      (e) => e.subspecies === chosenSubspecies || (homeNestInfo.packId && e.packId === homeNestInfo.packId)
    );
  }
  let initialEggTicks = 1800; // 30s default if no nest egg was consumed locally (server will consume authoritative nest egg)
  let initialEggMaxTicks = 2400;
  let consumedEggRef: any = null;
  if (targetEggIdx !== -1) {
    const egg = state.eggs[targetEggIdx];
    consumedEggRef = egg;
    spawnX = egg.x;
    spawnY = egg.y;
    packHue = egg.packHue ?? packHue;
    packPattern = egg.packPattern || packPattern;
    packId = egg.packId || packId;
    initialEggTicks = Math.min(2400, Math.max(900, egg.timer || 1800));
    initialEggMaxTicks = Math.max(initialEggTicks, egg.maxTimer || 2400);
    state.eggs.splice(targetEggIdx, 1);
  }

  // Ensure group alignment with the consumed egg's exact pack first (so rival groups of the same species never mix colors/nests)
  const activeGroupMember =
    (packId &&
      (state.dinos.find((d) => d.health > 0 && !d.dead && d.packId === packId && d.isMatriarch) ||
        state.dinos.find((d) => d.health > 0 && !d.dead && d.packId === packId))) ||
    state.dinos.find((d) => d.health > 0 && !d.dead && d.subspecies === chosenSubspecies && d.isMatriarch && d.packId) ||
    state.dinos.find((d) => d.health > 0 && !d.dead && d.subspecies === chosenSubspecies && d.packId);
  if (activeGroupMember && activeGroupMember.packId && !packId) {
    packId = activeGroupMember.packId;
  }
  const matchingPackNest = packId ? (state.nests || []).find((n) => n && n.packId === packId) : undefined;
  if (typeof (matchingPackNest as any)?.packHue === 'number') {
    packHue = (matchingPackNest as any).packHue;
  } else if (activeGroupMember && activeGroupMember.packId === packId && typeof activeGroupMember.packHue === 'number') {
    packHue = activeGroupMember.packHue;
  }

  // Sample the Nest Egg / Matriarch's DNA so we can compare Saved DNA vs Egg DNA
  const matriarchGenomeSample = activeGroupMember
    ? DreamcatcherDNASystem.sampleClutchGenome(activeGroupMember)
    : {};
  const consecExtractions = Math.max(
    1,
    profile.extractionStreak || saved.extractionsCompleted || 1
  );
  // Consecutive extractions increase the probability of selecting the HIGHER gene between Saved DNA and Egg DNA during growth!
  const higherGeneChance = Math.min(0.95, 0.50 + consecExtractions * 0.12);
  const pickHigherOrLower = (savedVal: number, eggVal: number) => {
    const hi = Math.max(savedVal, eggVal);
    const lo = Math.min(savedVal, eggVal);
    return Math.random() < higherGeneChance ? hi : Number(((hi + lo) * 0.5).toFixed(3));
  };

  const eggBone = Number(
    consumedEggRef?.boneDensity ?? (matriarchGenomeSample as any).boneDensity ?? activeGroupMember?.boneDensity ?? 1.08
  );
  const eggMuscle = Number(
    consumedEggRef?.muscleMass ?? (matriarchGenomeSample as any).muscleMass ?? activeGroupMember?.muscleMass ?? 1.08
  );
  const eggHormone = Number(
    consumedEggRef?.growthHormone ?? (matriarchGenomeSample as any).growthHormone ?? activeGroupMember?.growthHormone ?? 1.12
  );
  const eggSprint = Number(
    (matriarchGenomeSample as any).maxSprintSpeed ?? activeGroupMember?.maxSprintSpeed ?? 1.10
  );
  const eggRegen = Number(
    (matriarchGenomeSample as any).cellularRegeneration ?? activeGroupMember?.cellularRegeneration ?? 1.10
  );
  const eggOlfactory = Number(
    (matriarchGenomeSample as any).olfactoryReceptor ?? activeGroupMember?.olfactoryReceptor ?? 1.10
  );
  const eggMetabolic = Number(
    (matriarchGenomeSample as any).metabolicEfficiency ?? activeGroupMember?.metabolicEfficiency ?? 1.10
  );

  const dino: Dino = {
    id: generateId(),
    sourceSavedDinoId: saved.id,
    name: displayHandle,
    supporter: displayHandle,
    species: chosenSpecies,
    subspecies: chosenSubspecies,
    // Spawn inside the incubating Egg at Home Nest; becomes walking Hatchling upon hatching!
    tier: 'hatchling',
    growthStage: 'egg',
    isEggStage: true,
    eggIncubationTicks: initialEggTicks,
    eggMaxTicks: initialEggMaxTicks,
    eggWriggleAttempts: 0,
    size: 0.28,
    digestedGrowthMass: 0,
    mealsDigested: 0,
    sponsorStreak: profile.currentStreak || 1,
    extractionStreak: profile.extractionStreak || 0,
    expMultiplier: expMult,
    x: spawnX,
    y: spawnY,
    homeNest: { x: homeNestInfo.x, y: homeNestInfo.y },
    vx: 0,
    vy: 0,
    heading: 0,
    facing: 1,
    age: 20,
    maxAge: 20000,
    growthProgress: 0.05,
    overallProgress: 0.05,
    health: saved.maxHealth || 150,
    maxHealth: saved.maxHealth || 150,
    stamina: saved.maxStamina || 115,
    maxStamina: saved.maxStamina || 115,
    hunger: 88,
    thirst: 90,
    damage: saved.damage || 22,
    speed: saved.speed || 1.15,
    kills: 0,
    vocalTimer: 0,
    skills: { hunting: 5, communication: 5, survival: 5 },
    state: 'idle',
    actionTimer: 35,
    thought: `Incubating Hybrid Saved + Egg DNA (${Math.round(higherGeneChance * 100)}% Higher-DNA Inheritance)!`,
    packId,
    packHue,
    packPattern,
    role: 'leader',
    isMatriarch: false,
    dietQuality: Math.max(saved.dietQuality || 1.8, activeGroupMember?.dietQuality || 1.5),
    growthHormone: pickHigherOrLower(saved.growthHormone || 1.15, eggHormone),
    boneDensity: pickHigherOrLower(saved.boneDensity || 1.12, eggBone),
    muscleMass: pickHigherOrLower(saved.muscleMass || 1.12, eggMuscle),
    maxSprintSpeed: pickHigherOrLower(saved.maxSprintSpeed || 1.12, eggSprint),
    cellularRegeneration: pickHigherOrLower(saved.cellularRegeneration || 1.12, eggRegen),
    olfactoryReceptor: pickHigherOrLower(saved.olfactoryReceptor || 1.12, eggOlfactory),
    metabolicEfficiency: pickHigherOrLower(saved.metabolicEfficiency || 1.12, eggMetabolic),
    ringTraitsBitmask: saved.ringTraitsBitmask,
    traits: saved.traits || [],
    genome: saved.genome,
    growthSurgeTimer: 0,
    sessionSpawnTime: Date.now(),
    nestCoopScore: 0,
    dnaShardsHarvested: 0,
    extractionReady: false,
    isLiveControlled: true,
    possessedByControllerId: clean,
    playerControlledUntil: Date.now() + 65000,
    lastControllerHeartbeatMs: Date.now(),
  };

  (dino as any).higherDnaSelectionChancePct = Math.round(higherGeneChance * 100);

  // Hybridize all 32 Dreamcatcher genetic loci between Saved DNA and Egg DNA using consecutive extraction chance
  for (const locus of ALL_32_DREAMCATCHER_LOCI) {
    const savedLocusVal = Number(
      saved.lociValues?.[locus.key] ?? (saved as any)[locus.key] ?? locus.defaultVal
    );
    const eggLocusVal = Number(
      (consumedEggRef && typeof (consumedEggRef as any)[locus.key] === 'number'
        ? (consumedEggRef as any)[locus.key]
        : undefined) ??
        (typeof (matriarchGenomeSample as any)[locus.key] === 'number'
          ? (matriarchGenomeSample as any)[locus.key]
          : locus.defaultVal)
    );
    const chosenVal = pickHigherOrLower(savedLocusVal, eggLocusVal);
    (dino as any)[locus.key] = Number(
      Math.max(locus.min, Math.min(locus.max, chosenVal)).toFixed(3)
    );
  }

  dino.ringTraitsBitmask = DreamcatcherDNASystem.serializeToBitmask(dino);
  computeDinoOntogeneticSize(dino);
  dino.size = 0.28;
  dino.isEggStage = true;
  dino.growthStage = 'egg';
  CombatEngine.ensureAnatomicalState(dino);
  state.dinos.push(dino);

  state.focusedId = dino.id;
  state.focusLocked = true;
  state.cameraX = dino.x;
  state.cameraY = dino.y;

  try {
    await fetch('/api/sponsors/deploy-dino', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        handle: norm,
        savedDino: saved,
        profile,
      }),
    });
  } catch {
    // ignore
  }

  return { dino, profile };
}

/**
 * Checks whether a species currently has an active Nest AND at least 1 unhatched Egg available,
 * and returns its live gestation progress (0-100%), ETA in seconds, group count, Matriarch info, and Egg DNA potential.
 */
export function getSpeciesNestAndEggAvailability(
  state: GameState | null | undefined,
  subspecies: string
): {
  hasNest: boolean;
  hasMatriarch: boolean;
  waitingToLayEgg: boolean;
  availableEggs: number;
  canSelect: boolean;
  comingSoon: boolean;
  gestationProgress: number;
  gestationEtaSeconds: number;
  nestX?: number;
  nestY?: number;
  groupCount: number;
  matriarchName: string;
  matriarchTier: string;
  matriarchHpPct: number;
  matriarchSize: number;
  eggDnaPotential: {
    avgMultiplier: number;
    potentialPct: number;
    boneDensity: number;
    muscleMass: number;
    olfactoryReceptor: number;
    metabolicEfficiency: number;
    growthHormone: number;
    cellularRegeneration: number;
    packHue: number;
  };
} {
  const defaultPotential = {
    avgMultiplier: 1.08,
    potentialPct: 54,
    boneDensity: 1.08,
    muscleMass: 1.08,
    olfactoryReceptor: 1.08,
    metabolicEfficiency: 1.08,
    growthHormone: 1.1,
    cellularRegeneration: 1.08,
    packHue: 145,
  };

  const normSub = subspecies === 'Pteranodon' ? 'Pterodactylus' : subspecies;
  const comingSoon = !hasMatching3DModel(normSub);

  if (!state || comingSoon) {
    return {
      hasNest: false,
      hasMatriarch: false,
      waitingToLayEgg: false,
      availableEggs: 0,
      canSelect: false,
      comingSoon,
      gestationProgress: 0,
      gestationEtaSeconds: 0,
      groupCount: 0,
      matriarchName: '',
      matriarchTier: 'adult',
      matriarchHpPct: 0,
      matriarchSize: 1.0,
      eggDnaPotential: defaultPotential,
    };
  }

  const nests = state.nests || [];
  const matchingNests = nests.filter(
    (n) => !n.matriarchDied && (n.subspecies === normSub || n.subspecies === subspecies)
  );

  // Require an actively living Matriarch of this subspecies to gestate and lay new eggs
  const matriarch = (state.dinos || []).find(
    (d) =>
      d.health > 0 &&
      !d.dead &&
      d.isMatriarch &&
      (d.subspecies === normSub || d.subspecies === subspecies)
  );
  const fallbackNestHolder =
    matriarch ||
    (state.dinos || []).find(
      (d) =>
        d.health > 0 &&
        !d.dead &&
        (d.subspecies === normSub || d.subspecies === subspecies) &&
        Boolean(d.homeNest)
    );

  const hasMatriarch = Boolean(matriarch);
  const hasNest = matchingNests.length > 0 || Boolean(fallbackNestHolder?.homeNest);
  const nestPackIds = new Set<string>();
  for (const n of matchingNests) {
    if (n.packId) nestPackIds.add(n.packId);
  }
  if (matriarch?.packId) nestPackIds.add(matriarch.packId);
  if (fallbackNestHolder?.packId) nestPackIds.add(fallbackNestHolder.packId);

  const groupMembers = (state.dinos || []).filter(
    (d) =>
      d.health > 0 &&
      !d.dead &&
      (d.subspecies === normSub ||
        d.subspecies === subspecies ||
        (d.packId && nestPackIds.has(d.packId)))
  );
  const groupCount = groupMembers.length;

  const matchingEggs = (state.eggs || []).filter(
    (e) =>
      e.subspecies === normSub ||
      e.subspecies === subspecies ||
      (e.packId && nestPackIds.has(e.packId))
  );

  const availableEggs = matchingEggs.length;
  const canSelect = hasNest && availableEggs > 0;

  // Determine gestation progress (0..100), countdown seconds, and waitingToLayEgg status
  let gestationProgress = 0;
  let gestationEtaSeconds = 0;
  let waitingToLayEgg = false;

  const primaryNest = matchingNests[0] as any;
  if (matriarch) {
    const rawGest = Math.min(
      100,
      Math.max(0, Number(matriarch.gestation ?? primaryNest?.gestationProgress ?? 0) || 0)
    );
    waitingToLayEgg =
      availableEggs === 0 &&
      (rawGest >= 99.5 ||
        Boolean((matriarch as any).waitingToLayEgg) ||
        Boolean(primaryNest?.waitingToLayEgg));

    if (waitingToLayEgg) {
      gestationProgress = 100;
      gestationEtaSeconds = 0;
    } else if (availableEggs === 0) {
      gestationProgress = Math.min(99, Math.round(rawGest));
      const speedPerTick =
        matriarch.species === 'carnivore' ? 0.036 : matriarch.species === 'piscivore' ? 0.040 : 0.046;
      const dietBonus = 1 + Math.min(4, matriarch.dietQuality || 0) * 0.18;
      const ratePerSec = Math.max(0.5, speedPerTick * dietBonus * 60);
      gestationEtaSeconds = Math.max(1, Math.ceil(Math.max(0, 100 - rawGest) / ratePerSec));
    }
  } else {
    gestationProgress = 0;
    gestationEtaSeconds = 0;
    waitingToLayEgg = false;
  }

  // Compute Egg DNA Potential from the first available egg or the living Matriarch
  const sampleEgg = matchingEggs[0] as any;
  const refSource = sampleEgg || matriarch || fallbackNestHolder;
  const boneDensity = Number((refSource?.boneDensity ?? matriarch?.boneDensity ?? 1.1).toFixed(2));
  const muscleMass = Number((refSource?.muscleMass ?? matriarch?.muscleMass ?? 1.1).toFixed(2));
  const olfactoryReceptor = Number(
    (refSource?.olfactoryReceptor ?? matriarch?.olfactoryReceptor ?? 1.09).toFixed(2)
  );
  const metabolicEfficiency = Number(
    (refSource?.metabolicEfficiency ?? matriarch?.metabolicEfficiency ?? 1.1).toFixed(2)
  );
  const growthHormone = Number((refSource?.growthHormone ?? matriarch?.growthHormone ?? 1.12).toFixed(2));
  const cellularRegeneration = Number(
    (refSource?.cellularRegeneration ?? matriarch?.cellularRegeneration ?? 1.09).toFixed(2)
  );
  const avgMultiplier = Number(
    (
      (boneDensity +
        muscleMass +
        olfactoryReceptor +
        metabolicEfficiency +
        growthHormone +
        cellularRegeneration) /
      6
    ).toFixed(2)
  );
  const potentialPct = Math.max(
    35,
    Math.min(99, Math.round(((avgMultiplier - 0.85) / 0.65) * 100))
  );
  let hashHue = 0;
  for (let i = 0; i < normSub.length; i++) {
    hashHue = normSub.charCodeAt(i) + ((hashHue << 5) - hashHue);
  }
  const packHue =
    sampleEgg?.packHue ??
    matriarch?.packHue ??
    primaryNest?.packHue ??
    Math.abs(hashHue) % 360;

  return {
    hasNest,
    hasMatriarch,
    waitingToLayEgg,
    availableEggs,
    canSelect,
    comingSoon: false,
    gestationProgress,
    gestationEtaSeconds,
    nestX: primaryNest?.x ?? fallbackNestHolder?.homeNest?.x,
    nestY: primaryNest?.y ?? fallbackNestHolder?.homeNest?.y,
    groupCount,
    matriarchName: matriarch ? cleanDinoName(matriarch.name) : '',
    matriarchTier: matriarch?.tier || 'adult',
    matriarchHpPct: matriarch
      ? Math.max(1, Math.min(100, Math.round((matriarch.health / Math.max(1, matriarch.maxHealth || 100)) * 100)))
      : 0,
    matriarchSize: Number((matriarch?.size || 1.0).toFixed(2)),
    eggDnaPotential: {
      avgMultiplier,
      potentialPct,
      boneDensity,
      muscleMass,
      olfactoryReceptor,
      metabolicEfficiency,
      growthHormone,
      cellularRegeneration,
      packHue,
    },
  };
}

/**
 * Hatch an existing available egg at the species Home Nest.
 * Starts at Egg / Hatchling stage (`tier: 'hatchling'`) and must survive
 * and extract at the Home Nest to become permanently saved in the DNA Roster!
 */
export function hatchOrSpawnSponsorDino(
  handle: string,
  preferredSubspecies: string,
  state: GameState
): Dino {
  const norm = normalizeHandle(handle);
  const clean = norm.replace(/^@/, '');
  const all = readLocalProfiles();
  const profile = all[norm] || getLocalSponsorProfile(handle);
  const displayHandle = profile.displayHandle || formatDisplayHandle(handle);

  // Remove any old session dinosaur for this sponsor so they cleanly start fresh from an egg
  state.dinos = state.dinos.filter(
    (d) => !(d.supporter && d.supporter.toLowerCase().replace(/^@+/, '') === clean)
  );

  // Increment session streak and compute EXP multiplier
  profile.sessionStreak = (profile.sessionStreak || 1) + 1;
  const expMult = computeStreakMultiplier(
    profile.currentStreak || 1,
    profile.extractionStreak || 0,
    profile.sessionStreak
  );
  profile.expMultiplier = expMult;
  profile.streakGrowthMultiplier = expMult;
  profile.updatedAt = Date.now();
  all[norm] = profile;
  writeLocalProfiles(all);

  let species: 'carnivore' | 'herbivore' | 'piscivore' = 'carnivore';
  let rawSubspecies = preferredSubspecies === 'Pteranodon' ? 'Pterodactylus' : (preferredSubspecies || 'Trex');
  const herbSubs = ['Triceratops', 'Stegosaurus', 'Ankylosaurus', 'Brachiosaurus', 'Parasaurolophus', 'Pachycephalosaurus', 'Iguanodon'];
  const piscSubs = ['Spinosaurus', 'Pterodactylus', 'Pternodon', 'Pteranodon', 'Plesiosaurus'];
  if (herbSubs.includes(rawSubspecies)) species = 'herbivore';
  else if (piscSubs.includes(rawSubspecies)) species = 'piscivore';
  else species = 'carnivore';
  let subspecies: string = hasMatching3DModel(rawSubspecies)
    ? rawSubspecies
    : normalizeSubspecies(rawSubspecies, species);

  const homeNestInfo = resolveHomeNestForSpecies(state, species, subspecies);
  let spawnX = Math.max(6, Math.min(GRID_SIZE - 6, homeNestInfo.x));
  let spawnY = Math.max(6, Math.min(GRID_SIZE - 6, homeNestInfo.y));
  let packHue = homeNestInfo.packHue ?? Math.floor(Math.random() * 360);
  let packPattern: PackPattern = 'striped';
  let packId = homeNestInfo.packId || `pack_${subspecies.toLowerCase()}`;

  // Find and consume an available egg belonging to this species / nest!
  let targetEggIdx = state.eggs.findIndex(
    (e) =>
      (e.subspecies === subspecies || (homeNestInfo.packId && e.packId === homeNestInfo.packId)) &&
      e.supporter &&
      e.supporter.toLowerCase().replace(/^@+/, '') === clean
  );
  if (targetEggIdx === -1) {
    targetEggIdx = state.eggs.findIndex(
      (e) => e.subspecies === subspecies || (homeNestInfo.packId && e.packId === homeNestInfo.packId)
    );
  }

  let initialEggTicks = 1800; // 30s default if no nest egg was consumed locally (server will consume authoritative nest egg)
  let initialEggMaxTicks = 2400;
  let consumedEggRef: any = null;
  if (targetEggIdx !== -1) {
    const egg = state.eggs[targetEggIdx];
    consumedEggRef = egg;
    spawnX = egg.x;
    spawnY = egg.y;
    species = egg.species;
    subspecies = egg.subspecies || subspecies;
    packHue = egg.packHue ?? packHue;
    packPattern = egg.packPattern || packPattern;
    packId = egg.packId || packId;
    initialEggTicks = Math.min(2400, Math.max(900, egg.timer || 1800));
    initialEggMaxTicks = Math.max(initialEggTicks, egg.maxTimer || 2400);
    state.eggs.splice(targetEggIdx, 1);
  }

  // Ensure group alignment with the consumed egg's exact pack first (so rival groups of the same species never mix colors/nests)
  const activeGroupMember =
    (packId &&
      (state.dinos.find((d) => d.health > 0 && !d.dead && d.packId === packId && d.isMatriarch) ||
        state.dinos.find((d) => d.health > 0 && !d.dead && d.packId === packId))) ||
    state.dinos.find((d) => d.health > 0 && !d.dead && d.subspecies === subspecies && d.isMatriarch && d.packId) ||
    state.dinos.find((d) => d.health > 0 && !d.dead && d.subspecies === subspecies && d.packId);
  if (activeGroupMember && activeGroupMember.packId && !packId) {
    packId = activeGroupMember.packId;
  }
  const matchingPackNest = packId ? (state.nests || []).find((n) => n && n.packId === packId) : undefined;
  if (typeof (matchingPackNest as any)?.packHue === 'number') {
    packHue = (matchingPackNest as any).packHue;
  } else if (activeGroupMember && activeGroupMember.packId === packId && typeof activeGroupMember.packHue === 'number') {
    packHue = activeGroupMember.packHue;
  }

  // Inherit Matriarch DNA from the consumed egg or sample directly from the group's living Matriarch
  const matriarchGenomeSample = activeGroupMember
    ? DreamcatcherDNASystem.sampleClutchGenome(activeGroupMember)
    : {};
  const inheritedBone = Number(
    consumedEggRef?.boneDensity ??
      (matriarchGenomeSample as any).boneDensity ??
      activeGroupMember?.boneDensity ??
      1.08
  );
  const inheritedMuscle = Number(
    consumedEggRef?.muscleMass ??
      (matriarchGenomeSample as any).muscleMass ??
      activeGroupMember?.muscleMass ??
      1.08
  );
  const inheritedHormone = Number(
    consumedEggRef?.growthHormone ??
      (matriarchGenomeSample as any).growthHormone ??
      activeGroupMember?.growthHormone ??
      1.12
  );

  const extractStreak = profile.extractionStreak || 0;
  const streakQualityBonus = Math.min(0.3, extractStreak * 0.04);
  const baseMaxHp = Math.round(145 * (1 + streakQualityBonus));

  const newDino: Dino = {
    id: generateId(),
    name: displayHandle,
    supporter: displayHandle,
    species,
    subspecies,
    tier: 'hatchling',
    growthStage: 'egg',
    isEggStage: true,
    eggIncubationTicks: initialEggTicks,
    eggMaxTicks: initialEggMaxTicks,
    eggWriggleAttempts: 0,
    size: 0.28,
    digestedGrowthMass: 0,
    mealsDigested: 0,
    sponsorStreak: profile.currentStreak || 1,
    extractionStreak: extractStreak,
    expMultiplier: expMult,
    x: spawnX,
    y: spawnY,
    homeNest: { x: homeNestInfo.x, y: homeNestInfo.y },
    vx: 0,
    vy: 0,
    heading: 0,
    facing: 1,
    age: 20,
    maxAge: 20000,
    growthProgress: 0.05,
    overallProgress: 0.05,
    health: baseMaxHp,
    maxHealth: baseMaxHp,
    stamina: 115,
    maxStamina: 115,
    hunger: 85,
    thirst: 90,
    damage: Math.round(22 * (1 + streakQualityBonus)),
    speed: 1.15,
    kills: 0,
    vocalTimer: 0,
    skills: { hunting: 5, communication: 5, survival: 5 },
    state: 'idle',
    actionTimer: 35,
    thought: `Incubating inside Egg at Home Nest! At 50% incubation, Wriggle Shell to crack open early!`,
    packId,
    packHue,
    packPattern,
    role: 'leader',
    isMatriarch: false,
    dietQuality: 1.5,
    growthHormone: Number((inheritedHormone + streakQualityBonus * 0.25).toFixed(2)),
    boneDensity: Number((inheritedBone + streakQualityBonus * 0.2).toFixed(2)),
    muscleMass: Number((inheritedMuscle + streakQualityBonus * 0.2).toFixed(2)),
    maxSprintSpeed: Number((1.10 + streakQualityBonus * 0.25).toFixed(2)),
    cellularRegeneration: Number((1.10 + streakQualityBonus * 0.35).toFixed(2)),
    olfactoryReceptor: Number((1.10 + streakQualityBonus * 0.35).toFixed(2)),
    metabolicEfficiency: Number((1.10 + streakQualityBonus * 0.35).toFixed(2)),
    traits: consumedEggRef?.traits ? [...consumedEggRef.traits] : [],
    genome: consumedEggRef?.genome
      ? [...consumedEggRef.genome]
      : activeGroupMember?.genome
        ? [...activeGroupMember.genome]
        : undefined,
    growthSurgeTimer: 0,
    sessionSpawnTime: Date.now(),
    nestCoopScore: 0,
    dnaShardsHarvested: 0,
    extractionReady: false,
    isLiveControlled: true,
    possessedByControllerId: clean,
    playerControlledUntil: Date.now() + 65000,
    lastControllerHeartbeatMs: Date.now(),
  };

  // Seed 32 Dreamcatcher DNA loci from the Matriarch's clutch genome + sponsor extraction streak bonus
  for (const locus of ALL_32_DREAMCATCHER_LOCI) {
    const fromEggOrMatriarch =
      (consumedEggRef && typeof (consumedEggRef as any)[locus.key] === 'number'
        ? (consumedEggRef as any)[locus.key]
        : undefined) ??
      (typeof (matriarchGenomeSample as any)[locus.key] === 'number'
        ? (matriarchGenomeSample as any)[locus.key]
        : undefined);
    const baseVal =
      fromEggOrMatriarch !== undefined
        ? fromEggOrMatriarch
        : locus.defaultVal + (Math.random() - 0.42) * 0.14;
    const raw = baseVal + streakQualityBonus * 0.22;
    (newDino as any)[locus.key] = Number(
      Math.max(locus.min, Math.min(locus.max, raw)).toFixed(3)
    );
  }

  newDino.ringTraitsBitmask = DreamcatcherDNASystem.serializeToBitmask(newDino);
  computeDinoOntogeneticSize(newDino);
  newDino.size = 0.28;
  newDino.isEggStage = true;
  newDino.growthStage = 'egg';
  CombatEngine.ensureAnatomicalState(newDino);

  state.dinos.push(newDino);
  state.focusedId = newDino.id;
  state.focusLocked = true;
  state.cameraX = newDino.x;
  state.cameraY = newDino.y;

  return newDino;
}

