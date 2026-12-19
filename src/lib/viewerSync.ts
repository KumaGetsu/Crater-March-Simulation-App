import {
  GameState,
  triggerExplosiveDigestionGrowth,
  processDinoDeath,
  executeCombatStrike,
  getWildAnimalProfile,
  spawnWildAnimalGroup,
  computeNestOuterRimFoodDropPosition,
} from './ecosystem';
import { Dino } from '../types';
import { GRID_SIZE, generateId } from '../constants';
import { CombatEngine, areDinosInSameGroup } from './combat';
import { PhysicsEngine } from './physics';
import { formatDisplayHandle, getLocalSponsorProfile } from './sponsorSystem';
import { sysLogger } from './logger';
import {
  addGroupSpirit,
  selectEvolvedSubspecies,
  hasAncientSkill,
  unlockAncientSkill,
  advanceAncientSkillObjective,
} from './spiritEvolution';
import { decode as msgpackDecode } from '@msgpack/msgpack';

// --- Real-Time Session Network Bandwidth & View-Cone Culling Telemetry ---
let sessionRxBytes = 0;
let sessionTxBytes = 0;
let sessionPacketsCount = 0;
let latestViewConeCulledPct = 0;
let latestViewConeActive = false;
let latestBinaryProtocolActive = false;
const rollingBandwidthSamples: Array<{ ts: number; bytes: number; rxBytes: number; txBytes: number }> = [];
const clientStaticDinoMetaCache = new Map<string, Record<string, any>>();

export function hydrateIncomingSnapshotStaticMeta(snapshot: any) {
  if (!snapshot || typeof snapshot !== 'object') return;
  const dinos = Array.isArray(snapshot.dinos) ? snapshot.dinos : null;
  if (!dinos) return;
  if (clientStaticDinoMetaCache.size > 260) {
    clientStaticDinoMetaCache.clear();
  }
  for (let i = 0; i < dinos.length; i++) {
    const d = dinos[i];
    if (!d || typeof d !== 'object' || !d.id) continue;
    const cached = clientStaticDinoMetaCache.get(d.id);
    if (
      d.name !== undefined ||
      d.subspecies !== undefined ||
      d.species !== undefined ||
      d.packId !== undefined ||
      d.ringTraitsBitmask !== undefined
    ) {
      const nextMeta: Record<string, any> = cached ? { ...cached } : {};
      if (d.name !== undefined) nextMeta.name = d.name;
      if (d.species !== undefined) nextMeta.species = d.species;
      if (d.subspecies !== undefined) nextMeta.subspecies = d.subspecies;
      if (d.packId !== undefined) nextMeta.packId = d.packId;
      if (d.packHue !== undefined) nextMeta.packHue = d.packHue;
      if (d.packPattern !== undefined) nextMeta.packPattern = d.packPattern;
      if (d.supporter !== undefined) nextMeta.supporter = d.supporter;
      if (d.ringTraitsBitmask !== undefined) nextMeta.ringTraitsBitmask = d.ringTraitsBitmask;
      if (d.thought !== undefined) nextMeta.thought = d.thought;
      clientStaticDinoMetaCache.set(d.id, nextMeta);
    } else if (cached) {
      if (d.name === undefined && cached.name !== undefined) d.name = cached.name;
      if (d.species === undefined && cached.species !== undefined) d.species = cached.species;
      if (d.subspecies === undefined && cached.subspecies !== undefined) d.subspecies = cached.subspecies;
      if (d.packId === undefined && cached.packId !== undefined) d.packId = cached.packId;
      if (d.packHue === undefined && cached.packHue !== undefined) d.packHue = cached.packHue;
      if (d.packPattern === undefined && cached.packPattern !== undefined) d.packPattern = cached.packPattern;
      if (d.supporter === undefined && cached.supporter !== undefined) d.supporter = cached.supporter;
      if (d.ringTraitsBitmask === undefined && cached.ringTraitsBitmask !== undefined) {
        d.ringTraitsBitmask = cached.ringTraitsBitmask;
      }
      if (d.thought === undefined && cached.thought !== undefined) d.thought = cached.thought;
    }
  }
}

export function recordNetworkBytes(rx = 0, tx = 0, culledPct?: number) {
  const now = Date.now();
  if (rx > 0) {
    sessionRxBytes += rx;
    sessionPacketsCount++;
  }
  if (tx > 0) {
    sessionTxBytes += tx;
  }
  if (typeof culledPct === 'number' && Number.isFinite(culledPct)) {
    latestViewConeCulledPct = Math.max(0, Math.min(99, Math.round(culledPct)));
    latestViewConeActive = true;
  }
  const totalDelta = rx + tx;
  if (totalDelta > 0) {
    rollingBandwidthSamples.push({ ts: now, bytes: totalDelta, rxBytes: rx, txBytes: tx });
  }
  const cutoff = now - 3000;
  while (rollingBandwidthSamples.length > 0 && rollingBandwidthSamples[0].ts < cutoff) {
    rollingBandwidthSamples.shift();
  }
}

let lowDataSaverMode =
  typeof localStorage !== 'undefined' && localStorage.getItem('crater_low_data_mode_v1') === 'true';

export function getLiveControllerLowDataMode(): boolean {
  return lowDataSaverMode;
}

export function setLiveControllerLowDataMode(enabled: boolean) {
  lowDataSaverMode = Boolean(enabled);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem('crater_low_data_mode_v1', lowDataSaverMode ? 'true' : 'false');
    } catch {
      // ignore
    }
  }
  if (activeWs && activeWs.readyState === WebSocket.OPEN) {
    try {
      const savedHandle =
        typeof localStorage !== 'undefined' ? localStorage.getItem('tiktok_active_sponsor_handle') || undefined : undefined;
      const syncMsg = JSON.stringify({
        type: 'ws_ping',
        role: activeWsRole,
        handle: savedHandle,
        lowDataMode: lowDataSaverMode,
        reqId: `lowdata_${Date.now()}`,
      });
      recordNetworkBytes(0, syncMsg.length);
      activeWs.send(syncMsg);
    } catch {
      // ignore
    }
  }
}

export function getLiveControllerNetworkStats() {
  const now = Date.now();
  const cutoff = now - 3000;
  while (rollingBandwidthSamples.length > 0 && rollingBandwidthSamples[0].ts < cutoff) {
    rollingBandwidthSamples.shift();
  }
  let recentBytes = 0;
  let recentRxBytes = 0;
  let recentTxBytes = 0;
  for (const s of rollingBandwidthSamples) {
    recentBytes += s.bytes;
    recentRxBytes += s.rxBytes || 0;
    recentTxBytes += s.txBytes || 0;
  }
  const kbps = Number(((recentBytes / 3) / 1024).toFixed(1));
  const rxKbps = Number(((recentRxBytes / 3) / 1024).toFixed(1));
  const txKbps = Number(((recentTxBytes / 3) / 1024).toFixed(1));
  const totalBytes = sessionRxBytes + sessionTxBytes;
  const totalKB = Number((totalBytes / 1024).toFixed(1));
  const totalMB = Number((totalBytes / (1024 * 1024)).toFixed(2));
  return {
    rxBytes: sessionRxBytes,
    txBytes: sessionTxBytes,
    totalBytes,
    totalKB,
    totalMB,
    kbps,
    rxKbps,
    txKbps,
    packetsCount: sessionPacketsCount,
    viewConeActive: latestViewConeActive,
    viewConeCulledPct: latestViewConeCulledPct,
    lowDataMode: lowDataSaverMode,
    binaryMsgpackActive: latestBinaryProtocolActive,
  };
}

export function resetLiveControllerNetworkStats() {
  sessionRxBytes = 0;
  sessionTxBytes = 0;
  sessionPacketsCount = 0;
  rollingBandwidthSamples.length = 0;
  clientStaticDinoMetaCache.clear();
}

export interface SponsorTargetContext {
  interactMode: 'drink' | 'eat' | 'feed_nest' | 'eat_held' | 'interact';
  interactLabel: 'DRINK' | 'EAT' | 'FEED NEST' | 'PLACE AT NEST' | 'GRAB FOOD' | 'CARRYING' | 'INTERACT';
  interactSubLabel: string;
  interactDisabled?: boolean;
  attackButtonTitle: string;
  attackTapLabel: string;
  attackHoldLabel: string;
  attackBoneName: string;
  attackBoneType: 'head' | 'tail';
  nearWater: boolean;
  nearFood: boolean;
  foodTargetName?: string;
  nearEnemy: boolean;
  enemyTargetName?: string;
  isAtHomeNest: boolean;
  nearMudWallow?: boolean;
}

/**
 * Shared check for whether a terrain tile is an explicit water/reef/puddle tile OR sits physically
 * below the 3D water surface plane (WATER_SURFACE_WORLD_Y = -1.15, ELEVATION_WORLD_SCALE = 5.4 -> z <= -0.213).
 */
export function isTileSubmergedOrWater(tile: { type?: string; z?: number } | null | undefined): boolean {
  if (!tile) return false;
  return (
    tile.type === 'WATER' ||
    tile.type === 'REEF' ||
    tile.type === 'PUDDLE' ||
    (typeof tile.z === 'number' && tile.z <= -0.21)
  );
}

/**
 * Unified client + server water proximity evaluator.
 * Strictly respects the max interaction distance (`baseReach`, ~1.05 tiles) from the actual water shoreline
 * and detects whether the dinosaur can wallow in mud (standing on MUD/PUDDLE or at a shoreline where dirt touches water).
 */
export function detectDinoWaterProximity(
  dino: Dino,
  state: GameState,
  baseReach = 1.05
): {
  nearWater: boolean;
  nearestWaterDist: number;
  nearestWaterPos: { x: number; y: number; dist: number } | null;
  standingInWater: boolean;
  nearMudWallow: boolean;
} {
  const headBonePos = CombatEngine.getDinoBoneWorldPosition(dino, 'head');
  const bodyRadius = (dino.size || 0.7) * 0.25;
  const distFromHeadOrBody = (tx: number, ty: number, targetRadius = 0.15) => {
    const dHead = Math.max(0, Math.hypot(tx - headBonePos.x, ty - headBonePos.y) - targetRadius);
    const dBody = Math.max(0, Math.hypot(tx - dino.x, ty - dino.y) - (bodyRadius + targetRadius));
    return Math.min(dHead, dBody);
  };

  let nearestWaterDist = 999;
  let nearestWaterPos: { x: number; y: number; dist: number } | null = null;
  let standingInWater = false;
  let onMudTile = false;
  const waterDetectReach = Math.min(1.10, Math.max(0.85, baseReach));

  for (const pool of state.waterPools || []) {
    const basinRadius = pool.isLake
      ? (pool.radius || 4.55)
      : (pool.radius || 1.85);
    const centerDistBody = Math.hypot(pool.x - dino.x, pool.y - dino.y);
    const centerDistHead = Math.hypot(pool.x - headBonePos.x, pool.y - headBonePos.y);
    if (centerDistBody <= basinRadius || centerDistHead <= basinRadius) {
      standingInWater = true;
    }
    const edgeDist = distFromHeadOrBody(pool.x, pool.y, basinRadius);
    if (edgeDist < nearestWaterDist) {
      nearestWaterDist = edgeDist;
      nearestWaterPos = { x: pool.x, y: pool.y, dist: edgeDist };
    }
  }

  if (state.grid) {
    const bodyTile = state.grid[Math.floor(dino.x)]?.[Math.floor(dino.y)];
    const headTile = state.grid[Math.floor(headBonePos.x)]?.[Math.floor(headBonePos.y)];
    if (
      bodyTile?.type === 'MUD' ||
      headTile?.type === 'MUD' ||
      bodyTile?.type === 'PUDDLE' ||
      headTile?.type === 'PUDDLE' ||
      (Array.isArray(bodyTile?.subTileTypes) && bodyTile.subTileTypes.includes('MUD'))
    ) {
      onMudTile = true;
    }
    if (isTileSubmergedOrWater(bodyTile) || isTileSubmergedOrWater(headTile)) {
      standingInWater = true;
      nearestWaterDist = 0;
      nearestWaterPos = { x: headBonePos.x, y: headBonePos.y, dist: 0 };
    }

    const sampleOrigins = [
      { gx: Math.floor(headBonePos.x), gy: Math.floor(headBonePos.y) },
      { gx: Math.floor(dino.x), gy: Math.floor(dino.y) },
    ];
    for (const origin of sampleOrigins) {
      for (let dx = -2; dx <= 2; dx++) {
        for (let dy = -2; dy <= 2; dy++) {
          const tx = origin.gx + dx;
          const ty = origin.gy + dy;
          const tile = state.grid[tx]?.[ty];
          if (tile?.type === 'MUD' && distFromHeadOrBody(tx + 0.5, ty + 0.5, 0.5) <= 1.15) {
            onMudTile = true;
          }
          if (isTileSubmergedOrWater(tile)) {
            const td = distFromHeadOrBody(tx + 0.5, ty + 0.5, 0.5);
            if (td < nearestWaterDist) {
              nearestWaterDist = td;
              nearestWaterPos = { x: tx + 0.5, y: ty + 0.5, dist: td };
            }
          }
        }
      }
    }
  }

  const nearWater = standingInWater || nearestWaterDist <= waterDetectReach;
  const nearMudWallow = onMudTile || nearWater || nearestWaterDist <= 1.45;

  return {
    nearWater,
    nearestWaterDist,
    nearestWaterPos,
    standingInWater,
    nearMudWallow,
  };
}

/**
 * Inspects what is currently targeted or within 1 ground tile of `dino`'s active bone
 * so the Live Control HUD dynamically updates the INTERACT button ("DRINK", "EAT", "FEED NEST")
 * and the species-specific ATTACK button ("BITE ATTACK [Head]", "TAIL ATTACK [Tail]", "HORN ATTACK [Head]", etc.).
 */
export function detectSponsorTargetContext(dino: Dino | null | undefined, state: GameState): SponsorTargetContext {
  const attackProfile = CombatEngine.getAttackBoneProfile(dino);
  if (!dino || dino.health <= 0) {
    return {
      interactMode: 'interact',
      interactLabel: 'INTERACT',
      interactSubLabel: 'Within 1 Tile of Water / Food',
      interactDisabled: false,
      attackButtonTitle: attackProfile.buttonTitle,
      attackTapLabel: attackProfile.tapLabel,
      attackHoldLabel: attackProfile.holdLabel,
      attackBoneName: attackProfile.resolvedBoneName,
      attackBoneType: attackProfile.boneType,
      nearWater: false,
      nearFood: false,
      nearEnemy: false,
      isAtHomeNest: false,
    };
  }

  // Strict 1 ground tile distance check (1.0 world tile unit from the active bone / character edge)
  const reach = 1.0;
  const headBonePos = CombatEngine.getDinoBoneWorldPosition(dino, 'head');
  const attackBoneOrigin = CombatEngine.getAttackOriginWorldPosition(dino);
  const dinoHeading =
    typeof dino.heading === 'number' && !Number.isNaN(dino.heading)
      ? dino.heading
      : dino.facing === -1
        ? Math.PI
        : 0;
  const attackFacingAngle =
    attackProfile.boneType === 'tail'
      ? Math.atan2(Math.sin(dinoHeading + Math.PI), Math.cos(dinoHeading + Math.PI))
      : dinoHeading;

  const isInAttackDirection = (tx: number, ty: number) => {
    const dx = tx - dino.x;
    const dy = ty - dino.y;
    if (Math.hypot(dx, dy) < 0.05) return true;
    const angleTo = Math.atan2(dy, dx);
    const diff = Math.atan2(Math.sin(angleTo - attackFacingAngle), Math.cos(angleTo - attackFacingAngle));
    return Math.abs(diff) <= Math.PI * 0.48;
  };

  const distFromHeadOrBody = (tx: number, ty: number, targetRadius = 0.15) => {
    const dHead = Math.max(0, Math.hypot(tx - headBonePos.x, ty - headBonePos.y) - targetRadius);
    const dBody = Math.max(0, Math.hypot(tx - dino.x, ty - dino.y) - ((dino.size || 0.7) * 0.25 + targetRadius));
    return Math.min(dHead, dBody);
  };

  const distFromAttackBone = (tx: number, ty: number, targetRadius = 0.2) => {
    const dBone = Math.max(0, Math.hypot(tx - attackBoneOrigin.x, ty - attackBoneOrigin.y) - targetRadius);
    const dBody = Math.max(0, Math.hypot(tx - dino.x, ty - dino.y) - ((dino.size || 0.7) * 0.25 + targetRadius));
    return Math.min(dBone, dBody);
  };

  // Match active pack/subspecies nest first so stale dino.homeNest coordinates never miscalculate distance
  const activePackNest =
    (dino.packId && state.nests?.find((n) => n && n.packId === dino.packId)) ||
    state.nests?.find((n) => n && (!n.subspecies || n.subspecies === dino.subspecies || n.species === dino.species)) ||
    dino.homeNest;
  const distToNest = activePackNest
    ? Math.min(
        Math.hypot(activePackNest.x - dino.x, activePackNest.y - dino.y),
        Math.hypot(activePackNest.x - headBonePos.x, activePackNest.y - headBonePos.y)
      )
    : 999;
  const isAtHomeNest = distToNest <= 5.5;
  const isFullGut = (dino.hunger || 0) >= 99;
  const isFullH2O = (dino.thirst || 0) >= 99;

  // 1. Check nearby live enemy within 1 ground tile in the facing direction of the active attack bone
  let nearestEnemyDist = 999;
  let enemyTargetName: string | undefined;
  for (const other of state.dinos || []) {
    if (
      other.id !== dino.id &&
      other.health > 0 &&
      !areDinosInSameGroup(dino, other) &&
      isInAttackDirection(other.x, other.y)
    ) {
      const d = distFromAttackBone(other.x, other.y, (other.size || 0.7) * 0.25);
      if (d <= reach && d < nearestEnemyDist) {
        nearestEnemyDist = d;
        enemyTargetName = other.subspecies || other.name;
      }
    }
  }
  if (!enemyTargetName && (dino.species === 'carnivore' || dino.subspecies === 'Spinosaurus')) {
    for (const c of state.critters || []) {
      if (c.health > 0 && isInAttackDirection(c.x, c.y)) {
        const d = distFromAttackBone(c.x, c.y, 0.15);
        if (d <= reach && d < nearestEnemyDist) {
          nearestEnemyDist = d;
          enemyTargetName = c.type;
        }
      }
    }
  }
  const nearEnemy = Boolean(enemyTargetName);

  // 2. Check nearby water source within shoreline or swimming reach of head bone or body
  const waterProximity = detectDinoWaterProximity(dino, state, reach);
  const nearWater = waterProximity.nearWater;
  const nearMudWallow = waterProximity.nearMudWallow;

  // 3. Check nearby diet-appropriate food source within 1 ground tile of head bone
  // Note: Live wild animals (state.critters) are NOT food sources until attacked and killed!
  let nearestFoodDist = 999;
  let foodTargetName: string | undefined;

  if (dino.species === 'herbivore') {
    const herbGrabReach = Math.max(reach, 1.15);
    for (const t of state.trees || []) {
      const availCal = t.calories ?? 55;
      if (availCal > 0 && !t.isBroken && !t.isSpoiled && t.type !== 'dead_tree' && t.type !== 'stump' && t.type !== 'poop') {
        const d = distFromHeadOrBody(t.x, t.y, 0.25);
        if (d <= herbGrabReach && d < nearestFoodDist) {
          nearestFoodDist = d;
          foodTargetName = t.type === 'grass' ? 'Lush Grass' : t.type.replace(/_/g, ' ');
        }
      }
    }
  } else if (dino.species === 'piscivore') {
    const isSpino = dino.subspecies === 'Spinosaurus';
    for (const p of state.prey || []) {
      const isMeat = !p.foodCategory || p.foodCategory === 'meat';
      const canEatPrey = p.foodCategory === 'fish' || (isSpino && isMeat);
      const isDecayed = Boolean(p.isRotten || p.isSpoiled || (p.decayTicks || 0) >= 10800);
      if (p.calories >= 1 && canEatPrey && !isDecayed) {
        const d = distFromHeadOrBody(p.x, p.y, 0.2);
        if (d <= reach && d < nearestFoodDist) {
          nearestFoodDist = d;
          foodTargetName = p.dinoName || (p.foodCategory === 'fish' ? 'Caught Fish' : 'Meat Carcass');
        }
      }
    }
    for (const f of state.fishes || []) {
      const d = distFromHeadOrBody(f.x, f.y, 0.2);
      if (d <= reach && d < nearestFoodDist) {
        nearestFoodDist = d;
        foodTargetName = `Live ${f.species || 'Fish'}`;
      }
    }
    for (const pool of state.waterPools || []) {
      if ((pool.fishCount || 0) > 0) {
        const edgeDist = Math.max(0, Math.hypot(pool.x - headBonePos.x, pool.y - headBonePos.y) - (pool.radius || 2));
        if (edgeDist <= reach && edgeDist < nearestFoodDist) {
          nearestFoodDist = edgeDist;
          foodTargetName = 'Lake Fish';
        }
      }
    }
  } else {
    for (const p of state.prey || []) {
      const isMeat = !p.foodCategory || p.foodCategory === 'meat';
      const isDecayed = Boolean(p.isRotten || p.isSpoiled || (p.decayTicks || 0) >= 10800);
      if (p.calories >= 1 && isMeat && !isDecayed) {
        const d = distFromHeadOrBody(p.x, p.y, 0.2);
        if (d <= reach && d < nearestFoodDist) {
          nearestFoodDist = d;
          foodTargetName = p.dinoName || 'Meat Carcass';
        }
      }
    }
  }

  const nearFood = Boolean(foodTargetName);

  // Determine Attack Hold (Grab / Heavy Bone Strike) label
  let attackHoldLabel = attackProfile.holdLabel;
  if (dino.carriedCorpse) {
    attackHoldLabel = isAtHomeNest ? 'Hold: Feed Nest' : 'Hold: Drop Food';
  } else if (nearEnemy && (!nearFood || nearestEnemyDist <= nearestFoodDist)) {
    attackHoldLabel =
      attackProfile.boneType === 'tail'
        ? `Hold: Heavy ${attackProfile.buttonTitle} (${enemyTargetName})`
        : `Hold: Grab ${enemyTargetName} [${attackProfile.resolvedBoneName}]`;
  } else if (nearFood && foodTargetName) {
    attackHoldLabel = `Hold: Grab ${foodTargetName} [Head]`;
  }

  const baseAttackMeta = {
    attackButtonTitle: attackProfile.buttonTitle,
    attackTapLabel: attackProfile.tapLabel,
    attackHoldLabel,
    attackBoneName: attackProfile.resolvedBoneName,
    attackBoneType: attackProfile.boneType,
    nearMudWallow,
  };

  // Determine Interact button mode & label:
  // When carrying food at Home Nest, ALWAYS prioritize 'feed_nest' on Tap & Hold so players can deliver food regardless of minor hunger decay during the walk back!
  if (dino.carriedCorpse && dino.carriedCorpse.calories > 0) {
    if (isAtHomeNest) {
      if (dino.carriedCorpse.deliveredToNest && !isFullGut) {
        return {
          interactMode: 'eat_held',
          interactLabel: 'EAT',
          interactSubLabel: `Tap: Eat Held (${Math.round(dino.carriedCorpse.calories)} cal) · Hold: Place at Nest`,
          interactDisabled: false,
          ...baseAttackMeta,
          nearWater,
          nearFood,
          foodTargetName,
          nearEnemy,
          enemyTargetName,
          isAtHomeNest,
        };
      }
      return {
        interactMode: 'feed_nest',
        interactLabel: dino.carriedCorpse.deliveredToNest ? 'PLACE AT NEST' : 'FEED NEST',
        interactSubLabel: dino.carriedCorpse.deliveredToNest
          ? 'Tap / Hold: Place at Nest (Already Counted for Nest EXP)'
          : 'Tap / Hold: Deliver to Nest (+EXP & +2 Shards)',
        interactDisabled: false,
        ...baseAttackMeta,
        nearWater,
        nearFood,
        foodTargetName,
        nearEnemy,
        enemyTargetName,
        isAtHomeNest,
      };
    }
    if (!isFullGut) {
      return {
        interactMode: 'eat_held',
        interactLabel: 'EAT',
        interactSubLabel: `Tap: Eat Held (${Math.round(dino.carriedCorpse.calories)} cal) · Walk to Nest to Deliver`,
        interactDisabled: false,
        ...baseAttackMeta,
        nearWater,
        nearFood,
        foodTargetName,
        nearEnemy,
        enemyTargetName,
        isAtHomeNest,
      };
    }
    return {
      interactMode: 'eat_held',
      interactLabel: 'CARRYING',
      interactSubLabel: 'Deliver to Home Nest (+EXP & +2 Shards)',
      interactDisabled: true,
      ...baseAttackMeta,
      nearWater,
      nearFood,
      foodTargetName,
      nearEnemy,
      enemyTargetName,
      isAtHomeNest,
    };
  }

  if (nearWater && nearFood) {
    const thirstPct = dino.thirst ?? 50;
    const hungerPct = dino.hunger ?? 50;
    // Prioritize whichever vital is lower between Hunger and Thirst
    if (!isFullH2O && (isFullGut || thirstPct <= hungerPct)) {
      return {
        interactMode: 'drink',
        interactLabel: 'DRINK',
        interactSubLabel: 'Tap: Drink Fresh Water',
        interactDisabled: false,
        ...baseAttackMeta,
        nearWater,
        nearFood,
        foodTargetName,
        nearEnemy,
        enemyTargetName,
        isAtHomeNest,
      };
    }
    if (!isFullGut) {
      return {
        interactMode: 'eat',
        interactLabel: 'EAT',
        interactSubLabel: `Tap: Eat ${foodTargetName} · Hold: Grab`,
        interactDisabled: false,
        ...baseAttackMeta,
        nearWater,
        nearFood,
        foodTargetName,
        nearEnemy,
        enemyTargetName,
        isAtHomeNest,
      };
    }
    if (!isFullH2O) {
      return {
        interactMode: 'drink',
        interactLabel: 'DRINK',
        interactSubLabel: 'Tap: Drink Fresh Water',
        interactDisabled: false,
        ...baseAttackMeta,
        nearWater,
        nearFood,
        foodTargetName,
        nearEnemy,
        enemyTargetName,
        isAtHomeNest,
      };
    }
    return {
      interactMode: 'eat',
      interactLabel: 'GRAB FOOD',
      interactSubLabel: `Tap / Hold: Grab ${foodTargetName} for Nest`,
      interactDisabled: false,
      ...baseAttackMeta,
      nearWater,
      nearFood,
      foodTargetName,
      nearEnemy,
      enemyTargetName,
      isAtHomeNest,
    };
  }

  if (nearWater) {
    return {
      interactMode: 'drink',
      interactLabel: 'DRINK',
      interactSubLabel: isFullH2O ? 'Thirst Full (100%)' : 'Tap: Drink Water',
      interactDisabled: isFullH2O,
      ...baseAttackMeta,
      nearWater,
      nearFood,
      foodTargetName,
      nearEnemy,
      enemyTargetName,
      isAtHomeNest,
    };
  }

  if (nearFood) {
    return {
      interactMode: 'eat',
      interactLabel: isFullGut ? 'GRAB FOOD' : 'EAT',
      interactSubLabel: isFullGut
        ? `Tap / Hold: Grab ${foodTargetName} for Nest`
        : `Tap: Eat ${foodTargetName} · Hold: Grab`,
      interactDisabled: false,
      ...baseAttackMeta,
      nearWater,
      nearFood,
      foodTargetName,
      nearEnemy,
      enemyTargetName,
      isAtHomeNest,
    };
  }

  return {
    interactMode: 'interact',
    interactLabel: 'INTERACT',
    interactSubLabel: 'Move Within 1 Tile',
    interactDisabled: false,
    ...baseAttackMeta,
    nearWater,
    nearFood,
    foodTargetName,
    nearEnemy,
    enemyTargetName,
    isAtHomeNest,
  };
}

export type ViewerActionType =
  | 'feed'
  | 'drink'
  | 'pet'
  | 'play'
  | 'alert'
  | 'sponsorEgg'
  | 'stockFish'
  | 'rally'
  | 'meteor'
  | 'playerMove'
  | 'playerAction'
  | 'possessPawn'
  | 'deploySponsorDino'
  | 'saveLogoutSponsorDino';

export interface ViewerAction {
  id?: string;
  type: ViewerActionType;
  viewerName: string;
  targetDinoId?: string;
  targetEggId?: string;
  details?: any;
  createdAt: number;
}

export interface RpcControllerConnectResult {
  ok: boolean;
  error?: string;
  sessionToken?: string;
  streakIncreased?: boolean;
  controller?: {
    controllerId: string;
    handle: string;
    slotIndex: number;
    maxControllers: number;
    possessedDinoId: string | null;
    lastSequence: number;
  };
  activePawn?: Dino | null;
  profile?: any;
  snapshot?: any;
  serverNow?: number;
  serverTick?: number;
  activeControllersCount?: number;
  maxControllers?: number;
}

export const PUBLISHED_SERVER_ORIGIN =
  'https://ais-pre-i4njkevzzrkhok2yk67bge-4948711892.us-east1.run.app';
export const CANONICAL_SIM_ID = 'live_host';

export function getPublicShareOrigin(): string {
  if (typeof window === 'undefined') return PUBLISHED_SERVER_ORIGIN;
  const origin = window.location.origin;
  if (origin.includes('//ais-dev-')) {
    return origin.replace('//ais-dev-', '//ais-pre-');
  }
  if (origin.includes('localhost') || origin.includes('127.0.0.1')) {
    return PUBLISHED_SERVER_ORIGIN;
  }
  return origin || PUBLISHED_SERVER_ORIGIN;
}

export function getPublicJoinLink(_simId = CANONICAL_SIM_ID): string {
  const origin = getPublicShareOrigin();
  const path = typeof window !== 'undefined' ? window.location.pathname || '/' : '/';
  return `${origin}${path}?join=1&sim=${CANONICAL_SIM_ID}`;
}

export function getQrCodeImageUrl(targetUrl: string, size = 180): string {
  const cleanUrl = targetUrl || getPublicJoinLink(CANONICAL_SIM_ID);
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=8&color=0f172a&bgcolor=ffffff&data=${encodeURIComponent(cleanUrl)}`;
}

export interface TikTokAuthSessionInfo {
  authenticated: boolean;
  verified?: boolean;
  sessionToken?: string;
  handle?: string;
  displayName?: string;
  avatarUrl?: string;
  profile?: any;
  streamConnected?: boolean;
  streamUsername?: string | null;
  activeViewers?: { handle: string; displayName: string; avatarUrl?: string; lastSeen: number }[];
}

export async function fetchTikTokAuthSession(overrideToken?: string): Promise<TikTokAuthSessionInfo> {
  try {
    let savedToken = overrideToken || '';
    if (!savedToken && typeof window !== 'undefined') {
      try {
        savedToken = localStorage.getItem('crater_tiktok_session_token') || '';
      } catch {
        // ignore storage errors
      }
    }
    const qs = savedToken ? `?token=${encodeURIComponent(savedToken)}` : '';
    const res = await fetch(`/api/tiktok/auth/session${qs}`, {
      credentials: 'include',
      headers: savedToken ? { 'x-tiktok-session-token': savedToken } : undefined,
    });
    if (!res.ok) return { authenticated: false };
    const data = await res.json();
    if (data?.authenticated && data?.sessionToken && typeof window !== 'undefined') {
      try {
        localStorage.setItem('crater_tiktok_session_token', data.sessionToken);
      } catch {
        // ignore
      }
    }
    return data;
  } catch {
    return { authenticated: false };
  }
}

export async function logoutTikTokSession(): Promise<void> {
  let savedToken = '';
  if (typeof window !== 'undefined') {
    try {
      savedToken = localStorage.getItem('crater_tiktok_session_token') || '';
      localStorage.removeItem('crater_tiktok_session_token');
      localStorage.removeItem('crater_active_sponsor_handle');
      localStorage.removeItem('crater_active_sponsor_display_handle');
    } catch {
      // ignore
    }
  }
  try {
    await fetch('/api/tiktok/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(savedToken ? { 'x-tiktok-session-token': savedToken } : {}),
      },
      body: JSON.stringify({ token: savedToken }),
    });
  } catch {
    // ignore
  }
}

export interface QaReportFeedbackEntry {
  handle: string;
  vote: 'pass' | 'fail';
  comment?: string;
  timestamp: number;
}

export interface QaReportItem {
  id: string;
  category: 'bug' | 'mechanic' | 'user_submitted';
  title: string;
  expectedBehavior: string;
  attemptedFix: string;
  status: 'testing' | 'verified' | 'needs_work';
  passCount: number;
  failCount: number;
  feedback: QaReportFeedbackEntry[];
  createdAt?: number;
  updatedAt: number;
}

export async function fetchQaReports(): Promise<QaReportItem[]> {
  try {
    const res = await fetch('/api/reports', { credentials: 'include' });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.reports)
      ? data.reports
      : Array.isArray(data?.items)
        ? data.items
        : [];
  } catch {
    return [];
  }
}

export async function submitQaReportVote(
  id: string,
  handle: string,
  vote: 'pass' | 'fail',
  comment = ''
): Promise<QaReportItem[] | null> {
  try {
    const res = await fetch('/api/reports/vote', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, handle, vote, comment }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.reports) ? data.reports : null;
  } catch {
    return null;
  }
}

export async function submitNewQaBug(
  handle: string,
  title: string,
  expectedBehavior = '',
  actualBehavior = ''
): Promise<QaReportItem[] | null> {
  try {
    const res = await fetch('/api/reports/submit', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ handle, title, expectedBehavior, actualBehavior }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return Array.isArray(data?.reports) ? data.reports : null;
  } catch {
    return null;
  }
}

// ============================================================================
// FULL-DUPLEX WEBSOCKET CLIENT MANAGER (60Hz Server-Authoritative Multiplayer)
// ============================================================================
let activeWs: WebSocket | null = null;
let activeFallbackSse: EventSource | null = null;
let activeWsRole = 'controller';
let lastWsFrameReceivedMs = 0;
let lastSseFallbackFrameMs = 0;
let lastWsPingSentMs = 0;
let lastZombieStallLogMs = 0;
let wsMessageListeners = new Set<(event: any) => void>();
let wsPendingRpcMap = new Map<string, { resolve: (val: any) => void; timer: ReturnType<typeof setTimeout> }>();
let wsReqIdCounter = 0;
let wsReconnectTimer: ReturnType<typeof setTimeout> | null = null;
let wsWatchdogTimer: ReturnType<typeof setInterval> | null = null;

let inFlightDiagnosticsPromise: Promise<any | null> | null = null;
let latestCachedDiagnosticsData: any | null = null;

export async function fetchServerDiagnostics(includeLogFile = false): Promise<any | null> {
  if (inFlightDiagnosticsPromise && !includeLogFile) {
    return inFlightDiagnosticsPromise;
  }
  const runFetch = (async () => {
    try {
      // 1. Prefer existing open WebSocket to avoid consuming Cloud Run HTTP request rate limits
      if (activeWs && activeWs.readyState === WebSocket.OPEN) {
        const wsData = await sendWsRpcRequest('ws_diagnostics', { includeLogFile }, 1800);
        if (wsData && wsData.ok) {
          latestCachedDiagnosticsData = wsData;
          return wsData;
        }
      }
      // 2. Fallback to HTTP GET if WebSocket is not open
      const res = await fetch(
        `/api/server/diagnostics${includeLogFile ? '?includeLogFile=1' : ''}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return latestCachedDiagnosticsData;
      const json = await res.json();
      if (json && json.ok) {
        latestCachedDiagnosticsData = json;
      }
      return json || latestCachedDiagnosticsData;
    } catch {
      return latestCachedDiagnosticsData;
    } finally {
      if (!includeLogFile) {
        inFlightDiagnosticsPromise = null;
      }
    }
  })();
  if (!includeLogFile) {
    inFlightDiagnosticsPromise = runFetch;
  }
  return runFetch;
}

export async function toggleServerDiagnosticsViaWsOrHttp(enabled: boolean): Promise<any | null> {
  try {
    if (activeWs && activeWs.readyState === WebSocket.OPEN) {
      const wsRes = await sendWsRpcRequest('ws_diagnostics_toggle', { enabled }, 1800);
      if (wsRes && wsRes.ok) return wsRes;
    }
    const res = await fetch('/api/server/diagnostics/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled }),
    });
    if (res.ok) return await res.json();
  } catch {
    // ignore
  }
  return null;
}

export async function clearServerDiagnosticsViaWsOrHttp(): Promise<any | null> {
  try {
    if (activeWs && activeWs.readyState === WebSocket.OPEN) {
      const wsRes = await sendWsRpcRequest('ws_diagnostics_clear', {}, 1800);
      if (wsRes && wsRes.ok) return wsRes;
    }
    const res = await fetch('/api/server/diagnostics/clear', { method: 'POST' });
    if (res.ok) return await res.json();
  } catch {
    // ignore
  }
  return null;
}

export async function sendServerControlViaWsOrHttp(
  action: 'start' | 'stop' | 'restart' | 'ensure_running',
  simId = CANONICAL_SIM_ID
): Promise<any | null> {
  try {
    if (!activeWs || activeWs.readyState === WebSocket.CLOSED) {
      wsConsecutiveFailures = 0;
      lastWsConnectAttemptMs = 0;
      ensureModuleWsConnected();
    }
    if (activeWs && activeWs.readyState === WebSocket.OPEN) {
      const wsRes = await sendWsRpcRequest('ws_server_control', { action, simId }, 2500);
      if (wsRes && (wsRes.ok || wsRes.success)) {
        return wsRes;
      }
    }
    const res = await fetch('/api/server/control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, simId }),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch {
    // ignore
  }
  return null;
}

let lastDiagnosticReportSentMs = 0;

export function reportClientDiagnosticToServer(
  phase: string,
  message: string,
  level: 'INFO' | 'WARN' | 'ERROR' = 'WARN',
  extra?: Record<string, any>
): void {
  if (level === 'ERROR') {
    sysLogger.error('VIEWER', `[${phase}] ${message}`, extra);
  } else if (level === 'WARN') {
    sysLogger.warn('VIEWER', `[${phase}] ${message}`, extra);
  } else {
    sysLogger.info('VIEWER', `[${phase}] ${message}`, extra);
  }
  const now = Date.now();
  if (now - lastDiagnosticReportSentMs < 15000) return;
  lastDiagnosticReportSentMs = now;
  fetch('/api/server/diagnostics/client-report', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phase, message, level, extra }),
  }).catch(() => {});
}

// --- Throttled & Coalesced TikTok Live Event Queue ---
// Prevents burst spikes of TikTok gifts/likes/comments from flooding the render loop or audio engine
const tiktokEventQueue: any[] = [];
const MAX_TIKTOK_QUEUE_SIZE = 120;
const MAX_TIKTOK_EVENTS_PER_FLUSH = 8;
let tiktokQueueFlushTimer: any = null;

function flushTikTokEventQueue() {
  tiktokQueueFlushTimer = null;
  if (tiktokEventQueue.length === 0) return;

  const batch = tiktokEventQueue.splice(0, MAX_TIKTOK_EVENTS_PER_FLUSH);
  for (const evt of batch) {
    wsMessageListeners.forEach((listener) => {
      try {
        listener(evt);
      } catch (err: any) {
        sysLogger.error('VIEWER', `wsMessageListener error: ${err?.message || err}`);
      }
    });
  }

  if (tiktokEventQueue.length > 0 && typeof window !== 'undefined') {
    tiktokQueueFlushTimer = setTimeout(flushTikTokEventQueue, 50);
  }
}

function enqueueTikTokLiveEvent(data: any) {
  // Coalesce rapid 'like' bursts from the same viewer into a single aggregated event
  const evType = data?.event?.type || data?.type;
  if (evType === 'like' && tiktokEventQueue.length > 0) {
    const uid = data?.event?.uniqueId || data?.uniqueId;
    if (uid) {
      const existing = tiktokEventQueue.find(
        (q) => (q?.event?.type || q?.type) === 'like' && (q?.event?.uniqueId || q?.uniqueId) === uid
      );
      if (existing) {
        if (existing.event) {
          existing.event.likeCount = (existing.event.likeCount || 1) + (data.event?.likeCount || 1);
        } else {
          existing.likeCount = (existing.likeCount || 1) + (data.likeCount || 1);
        }
        return;
      }
    }
  }

  if (tiktokEventQueue.length >= MAX_TIKTOK_QUEUE_SIZE) {
    // Drop oldest non-gift event under extreme spike load to preserve memory
    const dropIdx = tiktokEventQueue.findIndex(
      (q) => (q?.event?.type || q?.type) !== 'gift'
    );
    if (dropIdx >= 0) {
      tiktokEventQueue.splice(dropIdx, 1);
    } else {
      tiktokEventQueue.shift();
    }
  }

  tiktokEventQueue.push(data);
  if (!tiktokQueueFlushTimer && typeof window !== 'undefined') {
    tiktokQueueFlushTimer = setTimeout(flushTikTokEventQueue, 32);
  }
}

function dispatchIncomingMultiplayerEvent(data: any) {
  if (!data) return;
  if (
    data.type === 'ecosystem_reset' ||
    data.type === 'server_data_reset' ||
    (data.type === 'server_status' && data.action === 'restart')
  ) {
    resetLiveControllerNetworkStats();
  }
  if (data.snapshot) {
    hydrateIncomingSnapshotStaticMeta(data.snapshot);
  }
  if (data.type === 'tiktok_event' || data.type === 'tiktok_gift' || data.type === 'tiktok_like') {
    enqueueTikTokLiveEvent(data);
    return;
  }
  wsMessageListeners.forEach((listener) => {
    try {
      listener(data);
    } catch (err: any) {
      sysLogger.error('VIEWER', `wsMessageListener error: ${err?.message || err}`);
    }
  });
}

let lastWsConnectAttemptMs = 0;
let wsConsecutiveFailures = 0;
let lastWsDisconnectedAtMs = 0;
let sseConsecutiveFailures = 0;

function computeExponentialBackoffWithJitter(attempt: number, baseMs = 800, maxMs = 30000): number {
  const exp = Math.min(maxMs, baseMs * Math.pow(2, Math.min(8, Math.max(0, attempt))));
  const jitter = Math.floor(Math.random() * 450);
  return Math.min(maxMs, Math.round(exp + jitter));
}

function closeFallbackSse() {
  if (activeFallbackSse) {
    try {
      activeFallbackSse.close();
    } catch {
      // ignore
    }
    activeFallbackSse = null;
  }
}

let lastSseConnectAttemptMs = 0;

function ensureFallbackSse() {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;
  if (activeFallbackSse && activeFallbackSse.readyState !== EventSource.CLOSED) return;
  const now = Date.now();
  // Never open SSE fallback while WebSocket is open or actively connecting
  if (
    activeWs &&
    (activeWs.readyState === WebSocket.OPEN || activeWs.readyState === WebSocket.CONNECTING) &&
    now - lastWsFrameReceivedMs < 5000
  ) {
    return;
  }
  const sseCooldownMs = computeExponentialBackoffWithJitter(sseConsecutiveFailures, 5000, 30000);
  if (now - lastSseConnectAttemptMs < sseCooldownMs) {
    return;
  }
  lastSseConnectAttemptMs = now;
  try {
    // Deterministic URL without cache-busting timestamp query string
    const es = new EventSource(`/api/tiktok/stream?role=${encodeURIComponent(activeWsRole)}`);
    activeFallbackSse = es;
    lastSseFallbackFrameMs = now;
    es.onopen = () => {
      sseConsecutiveFailures = 0;
      lastSseFallbackFrameMs = Date.now();
    };
    es.onmessage = (evt) => {
      lastSseFallbackFrameMs = Date.now();
      sseConsecutiveFailures = 0;
      if (activeWs && activeWs.readyState === WebSocket.OPEN && Date.now() - lastWsFrameReceivedMs < 1000) {
        closeFallbackSse();
        return;
      }
      try {
        const rawStr = typeof evt.data === 'string' ? evt.data : '';
        const data = JSON.parse(rawStr);
        recordNetworkBytes(rawStr.length, 0, data?.viewConeCulledPct ?? data?.snapshot?.viewConeCulledPct);
        dispatchIncomingMultiplayerEvent(data);
      } catch {
        // ignore
      }
    };
    es.onerror = () => {
      sseConsecutiveFailures++;
      try {
        es.close();
      } catch {
        // ignore
      }
      if (activeFallbackSse === es) {
        activeFallbackSse = null;
      }
    };
  } catch {
    sseConsecutiveFailures++;
  }
}

function ensureModuleWsConnected() {
  if (typeof window === 'undefined') return;
  if (wsMessageListeners.size === 0) return;

  if (
    activeWs &&
    (activeWs.readyState === WebSocket.OPEN || activeWs.readyState === WebSocket.CONNECTING)
  ) {
    return;
  }

  // Exponential backoff with jitter (800ms -> 1.6s -> 3.2s -> 6.4s -> 12.8s -> 30s cap)
  const now = Date.now();
  const minCooldownMs =
    wsConsecutiveFailures > 0
      ? computeExponentialBackoffWithJitter(wsConsecutiveFailures - 1, 800, 30000)
      : 400;
  if (now - lastWsConnectAttemptMs < minCooldownMs) {
    return;
  }

  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const wsUrl = `${proto}//${window.location.host}/ws?role=${encodeURIComponent(activeWsRole)}`;
  try {
    lastWsConnectAttemptMs = now;
    const ws = new WebSocket(wsUrl);
    ws.binaryType = 'arraybuffer';
    activeWs = ws;
    ws.onopen = () => {
      const openedAt = Date.now();
      lastWsFrameReceivedMs = openedAt;
      lastWsPingSentMs = openedAt;
      lastWsConnectAttemptMs = openedAt;
      wsConsecutiveFailures = 0;
      sseConsecutiveFailures = 0;
      lastWsDisconnectedAtMs = 0;
      if (activeFallbackSse) {
        closeFallbackSse();
      }
      try {
        const savedHandle =
          typeof localStorage !== 'undefined' ? localStorage.getItem('tiktok_active_sponsor_handle') || undefined : undefined;
        const initPing = JSON.stringify({
          type: 'ws_ping',
          role: activeWsRole,
          handle: savedHandle,
          lowDataMode: lowDataSaverMode,
          binarySupported: true,
          reqId: `ping_init_${openedAt}`,
        });
        recordNetworkBytes(0, initPing.length);
        ws.send(initPing);
      } catch {
        // ignore
      }
    };
    ws.onmessage = (evt) => {
      lastWsFrameReceivedMs = Date.now();
      wsConsecutiveFailures = 0;
      if (activeFallbackSse) {
        closeFallbackSse();
      }
      try {
        let data: any = null;
        let byteLen = 0;
        if (evt.data instanceof ArrayBuffer) {
          latestBinaryProtocolActive = true;
          byteLen = evt.data.byteLength;
          data = msgpackDecode(new Uint8Array(evt.data));
        } else if (ArrayBuffer.isView(evt.data)) {
          latestBinaryProtocolActive = true;
          byteLen = evt.data.byteLength;
          data = msgpackDecode(new Uint8Array(evt.data.buffer, evt.data.byteOffset, evt.data.byteLength));
        } else if (typeof evt.data === 'string') {
          byteLen = evt.data.length;
          data = JSON.parse(evt.data);
        } else {
          return;
        }
        recordNetworkBytes(byteLen, 0, data?.viewConeCulledPct ?? data?.snapshot?.viewConeCulledPct);
        if (data?.snapshot) {
          hydrateIncomingSnapshotStaticMeta(data.snapshot);
        }
        if (data?.type === 'ws_rpc_response' && data.reqId) {
          const pending = wsPendingRpcMap.get(String(data.reqId));
          if (pending) {
            clearTimeout(pending.timer);
            wsPendingRpcMap.delete(String(data.reqId));
            pending.resolve(data);
          }
          return;
        }
        dispatchIncomingMultiplayerEvent(data);
      } catch {
        // ignore malformed frame
      }
    };
    ws.onclose = (ev) => {
      if (activeWs !== ws && activeWs !== null) {
        return;
      }
      activeWs = null;
      const closedAt = Date.now();
      if (!lastWsDisconnectedAtMs) {
        lastWsDisconnectedAtMs = closedAt;
      }
      wsConsecutiveFailures++;
      // Immediately fail any pending RPC requests on disconnect so callers can fall back to HTTP
      wsPendingRpcMap.forEach((pending) => {
        clearTimeout(pending.timer);
        pending.resolve(null);
      });
      wsPendingRpcMap.clear();
      if (ev && ev.code !== 1000 && wsConsecutiveFailures >= 2) {
        sysLogger.warn(
          'VIEWER',
          `WebSocket closed (code=${ev.code}, reason=${ev.reason || 'none'}, attempt=${wsConsecutiveFailures}) — backing off`
        );
      }
      if (wsMessageListeners.size > 0) {
        if (wsConsecutiveFailures >= 3 || (lastWsDisconnectedAtMs > 0 && closedAt - lastWsDisconnectedAtMs > 5000)) {
          ensureFallbackSse();
        }
        if (!wsReconnectTimer) {
          const delayMs = computeExponentialBackoffWithJitter(wsConsecutiveFailures - 1, 800, 10000);
          wsReconnectTimer = setTimeout(() => {
            wsReconnectTimer = null;
            ensureModuleWsConnected();
          }, delayMs);
        }
      }
    };
    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        // ignore
      }
    };
  } catch {
    wsConsecutiveFailures++;
    if (wsConsecutiveFailures >= 3) {
      ensureFallbackSse();
    }
    if (wsMessageListeners.size > 0 && !wsReconnectTimer) {
      const delayMs = computeExponentialBackoffWithJitter(wsConsecutiveFailures - 1, 1000, 10000);
      wsReconnectTimer = setTimeout(() => {
        wsReconnectTimer = null;
        ensureModuleWsConnected();
      }, delayMs);
    }
  }
}

export function connectMultiplayerWebSocket(
  role: 'host' | 'controller' | 'viewer',
  onMessage: (event: any) => void
): () => void {
  wsMessageListeners.add(onMessage);

  const roleChanged = activeWsRole !== role;
  activeWsRole = role;

  if (roleChanged && activeWs && activeWs.readyState === WebSocket.OPEN) {
    try {
      const savedHandle =
        typeof localStorage !== 'undefined' ? localStorage.getItem('tiktok_active_sponsor_handle') || undefined : undefined;
      const rolePing = JSON.stringify({
        type: 'ws_ping',
        role: activeWsRole,
        handle: savedHandle,
        reqId: `role_sync_${Date.now()}`,
      });
      recordNetworkBytes(0, rolePing.length);
      activeWs.send(rolePing);
    } catch {
      // ignore
    }
  } else {
    ensureModuleWsConnected();
  }

  if (!wsWatchdogTimer && typeof window !== 'undefined') {
    wsWatchdogTimer = setInterval(() => {
      if (wsMessageListeners.size === 0) return;
      const now = Date.now();

      // Send periodic ws_ping every 4.0 seconds to keep reverse proxies and controller heartbeat alive without excess frames
      if (activeWs && activeWs.readyState === WebSocket.OPEN && now - lastWsPingSentMs >= 4000) {
        lastWsPingSentMs = now;
        try {
          const savedHandle =
            typeof localStorage !== 'undefined' ? localStorage.getItem('tiktok_active_sponsor_handle') || undefined : undefined;
          const pingPayload = JSON.stringify({
            type: 'ws_ping',
            role: activeWsRole,
            handle: savedHandle,
            lowDataMode: lowDataSaverMode,
            reqId: `ping_${now}`,
          });
          recordNetworkBytes(0, pingPayload.length);
          activeWs.send(pingPayload);
        } catch {
          // ignore send error
        }
      }

      // Detect zombie half-open WebSocket (open with no frame for > 9000ms, or stuck connecting for > 9000ms)
      const isOpenSilent =
        activeWs &&
        activeWs.readyState === WebSocket.OPEN &&
        lastWsFrameReceivedMs > 0 &&
        now - lastWsFrameReceivedMs > 9000;
      const isConnectingStuck =
        activeWs &&
        activeWs.readyState === WebSocket.CONNECTING &&
        lastWsConnectAttemptMs > 0 &&
        now - lastWsConnectAttemptMs > 9000;

      if (activeWs && (isOpenSilent || isConnectingStuck)) {
        const silentMs = isOpenSilent ? now - lastWsFrameReceivedMs : now - lastWsConnectAttemptMs;
        if (now - lastZombieStallLogMs > 30000) {
          lastZombieStallLogMs = now;
          reportClientDiagnosticToServer(
            'ws_zombie_socket_reconnect',
            `WebSocket silent for ${silentMs}ms (readyState=${activeWs.readyState}, role=${activeWsRole}). Reconnecting with backoff.`,
            'WARN',
            { silentMs, role: activeWsRole }
          );
        }
        lastWsFrameReceivedMs = now;
        lastWsConnectAttemptMs = 0;
        const staleWs = activeWs;
        activeWs = null;
        try {
          staleWs.close();
        } catch {
          // ignore
        }
        ensureModuleWsConnected();
        return;
      }

      if (!activeWs || activeWs.readyState === WebSocket.CLOSED) {
        ensureModuleWsConnected();
      }
      if (now - lastWsFrameReceivedMs > 6000 && wsConsecutiveFailures >= 2) {
        ensureFallbackSse();
      }
    }, 1500);
  }

  return () => {
    wsMessageListeners.delete(onMessage);
    if (wsMessageListeners.size === 0) {
      closeFallbackSse();
    }
  };
}

function sendWsRpcRequest(type: string, payload: Record<string, any>, timeoutMs = 2500): Promise<any | null> {
  if (!activeWs || activeWs.readyState !== WebSocket.OPEN) {
    return Promise.resolve(null);
  }
  const reqId = `rpc_${++wsReqIdCounter}_${Date.now()}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      wsPendingRpcMap.delete(reqId);
      resolve(null);
    }, timeoutMs);
    wsPendingRpcMap.set(reqId, { resolve, timer });
    try {
      const outJson = JSON.stringify({ ...payload, type, reqId });
      recordNetworkBytes(0, outJson.length);
      activeWs!.send(outJson);
    } catch {
      clearTimeout(timer);
      wsPendingRpcMap.delete(reqId);
      resolve(null);
    }
  });
}

/**
 * Unreal Engine-Style ServerConnectAccountRPC:
 * Authenticates the TikTok handle, allocates 1 of 20 controller slots on the server,
 * and returns the sponsor profile + authoritative world snapshot.
 */
export async function rpcConnectController(
  _simId: string,
  handle: string,
  displayName?: string,
  avatarUrl?: string
): Promise<RpcControllerConnectResult> {
  const simId = CANONICAL_SIM_ID;
  const localProfile = getLocalSponsorProfile(handle);
  const savedDinos = Array.isArray(localProfile?.savedDinos) ? localProfile.savedDinos : [];
  try {
    let data = await sendWsRpcRequest('ws_connect', {
      simId,
      handle,
      displayName,
      avatarUrl,
      savedDinos,
      profile: localProfile,
    });
    if (!data) {
      const res = await fetch('/api/rpc/connect', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          simId,
          handle,
          displayName,
          avatarUrl,
          savedDinos,
          profile: localProfile,
        }),
      });
      data = await res.json();
    }
    if (data?.sessionToken && typeof window !== 'undefined') {
      try {
        localStorage.setItem('crater_tiktok_session_token', data.sessionToken);
      } catch {
        // ignore
      }
    }
    const snapPayload = data?.snapshot?.payload || data?.snapshot || null;
    return {
      ok: Boolean(data?.ok || data?.success),
      error: data?.error,
      sessionToken: data?.sessionToken,
      streakIncreased: Boolean(data?.streakIncreased),
      controller: data?.controller || {
        controllerId: data?.sessionToken || handle,
        handle: data?.displayHandle || handle,
        slotIndex: data?.controllerSlot ?? 1,
        maxControllers: data?.maxControllers ?? 20,
        possessedDinoId: data?.activePawn?.id || null,
        lastSequence: 0,
      },
      activePawn: data?.activePawn || null,
      profile: data?.profile,
      snapshot: snapPayload,
      serverNow: data?.serverNow,
      serverTick: data?.serverTick,
      activeControllersCount: Array.isArray(data?.activeControllers) ? data.activeControllers.length : 1,
      maxControllers: data?.maxControllers ?? 20,
    };
  } catch (err: any) {
    return { ok: false, error: err?.message || 'Failed to connect RPC controller' };
  }
}

export const CLIENT_INSTANCE_ID = `cli_${generateId()}_${Date.now().toString(36)}`;
const processedActionKeys = new Map<string, number>();
const recentDinoActionMap = new Map<string, number>();

export function markActionKeyProcessed(key?: string | null) {
  if (!key) return;
  const now = Date.now();
  processedActionKeys.set(key, now);
  if (processedActionKeys.size > 600) {
    const oldest = processedActionKeys.keys().next().value;
    if (oldest) processedActionKeys.delete(oldest);
  }
}

export function buildDeterministicActionKey(
  handle: string,
  type: string,
  subAction: string,
  seqOrId: number | string
): string {
  const norm = (handle || 'sponsor').toLowerCase().replace(/^@+/, '');
  return `${norm}:${CLIENT_INSTANCE_ID}:${type}:${subAction}:${seqOrId}:${Date.now().toString(36)}`;
}

/**
 * Unreal Engine-Style ServerPossessPawnRPC:
 * Binds an authenticated TikTok PlayerController to a specific Dinosaur Pawn,
 * immediately disabling AI on that pawn across server and host.
 */
export async function rpcPossessPawn(
  _simId: string,
  handle: string,
  dinoId: string,
  dino?: Dino
): Promise<{
  ok: boolean;
  slotIndex?: number;
  maxControllers?: number;
  possessedDinoId?: string;
  pawn?: Dino | null;
  profile?: any;
  snapshot?: any;
  serverNow?: number;
  serverTick?: number;
}> {
  const simId = CANONICAL_SIM_ID;
  const actionKey = buildDeterministicActionKey(
    handle,
    dino ? 'deploySponsorDino' : 'possessPawn',
    dinoId,
    Date.now()
  );
  markActionKeyProcessed(actionKey);

  let cleanDinoPayload: any = undefined;
  if (dino && typeof dino === 'object') {
    const {
      exploredGrid: _eg,
      currentSenses: _cs,
      paleoData: _pd,
      paleoEntry: _pe,
      mutationLog: _ml,
      activeHuntTarget: _aht,
      targetFood: _tf,
      target: _tgt,
      brain: _br,
      ...restDino
    } = dino as any;
    cleanDinoPayload = {
      ...restDino,
      id: dinoId || dino.id,
      isLiveControlled: true,
      possessedByControllerId: handle.toLowerCase().replace(/^@+/, ''),
      playerControlledUntil: Date.now() + 65000,
    };
  }

  try {
    const wsData = await sendWsRpcRequest('ws_possess', {
      simId,
      handle,
      dinoId,
      dino: cleanDinoPayload,
      originClientId: CLIENT_INSTANCE_ID,
      actionKey,
    });
    if (wsData && (wsData.ok || wsData.success)) {
      return {
        ...wsData,
        ok: true,
        snapshot: wsData?.snapshot?.payload || wsData?.snapshot || null,
      };
    }

    const res = await fetch('/api/rpc/possess', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        simId,
        handle,
        dinoId,
        dino: cleanDinoPayload,
        originClientId: CLIENT_INSTANCE_ID,
        actionKey,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      return {
        ...data,
        ok: Boolean(data?.ok || data?.success),
        snapshot: data?.snapshot?.payload || data?.snapshot || null,
      };
    }
  } catch {
    // Fallback to sendViewerAction if offline
  }
  await sendViewerAction(simId, {
    id: actionKey,
    type: cleanDinoPayload ? 'deploySponsorDino' : 'possessPawn',
    viewerName: handle,
    targetDinoId: dinoId,
    details: cleanDinoPayload
      ? { dino: cleanDinoPayload, originClientId: CLIENT_INSTANCE_ID, actionKey }
      : { possessed: true, originClientId: CLIENT_INSTANCE_ID, actionKey },
  });
  return { ok: true };
}

let moveHttpInFlight = false;
let pendingMoveHttpPayload: Record<string, any> | null = null;
let lastHttpMoveSentMs = 0;
let moveHttpCooldownTimer: ReturnType<typeof setTimeout> | null = null;
const MIN_HTTP_MOVE_INTERVAL_MS = 650; // Cap HTTP fallback moves at ~1.5 req/sec to prevent Cloud Run reverse-proxy 429 rate limits

function flushPendingHttpMove() {
  if (moveHttpInFlight || !pendingMoveHttpPayload) return;
  const now = Date.now();
  const elapsed = now - lastHttpMoveSentMs;
  if (elapsed < MIN_HTTP_MOVE_INTERVAL_MS) {
    if (!moveHttpCooldownTimer) {
      moveHttpCooldownTimer = setTimeout(() => {
        moveHttpCooldownTimer = null;
        flushPendingHttpMove();
      }, MIN_HTTP_MOVE_INTERVAL_MS - elapsed);
    }
    return;
  }
  const payload = pendingMoveHttpPayload;
  pendingMoveHttpPayload = null;
  moveHttpInFlight = true;
  lastHttpMoveSentMs = now;
  fetch('/api/rpc/move', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data?.snapshot && Date.now() - lastWsFrameReceivedMs > 120) {
        dispatchIncomingMultiplayerEvent({
          type: 'sim_tick_characters',
          fpsTier: 60,
          serverOnline: data.serverOnline ?? true,
          serverSleeping: data.serverSleeping ?? false,
          serverNow: data.serverNow || Date.now(),
          serverTick: data.serverTick,
          resetId: data.resetId,
          snapshot: data.snapshot,
        });
      }
    })
    .catch(() => {})
    .finally(() => {
      moveHttpInFlight = false;
      if (pendingMoveHttpPayload) {
        flushPendingHttpMove();
      }
    });
}

/**
 * Unreal Engine-Style ServerMoveRPC:
 * Sends sequenced 2D movement input (vx, vy, isRunning, seq) to the authoritative server
 * over the persistent full-duplex WebSocket connection at 60Hz with coalesced HTTP fallback.
 */
let lastWsMoveSentMs = 0;

export async function rpcSendServerMove(
  _simId: string,
  handle: string,
  dinoId: string,
  vx: number,
  vy: number,
  isRunning: boolean,
  seq: number,
  extra?: {
    isRotationLocked?: boolean;
    isBackingUp?: boolean;
    lockedHeadingRad?: number;
    clientX?: number;
    clientY?: number;
    heading?: number;
    gazeHeading?: number;
  }
): Promise<boolean> {
  const simId = CANONICAL_SIM_ID;
  const now = Date.now();
  const isStop = Math.hypot(vx || 0, vy || 0) <= 0.04;
  if (isStop) {
    pendingMoveHttpPayload = null;
    if (moveHttpCooldownTimer) {
      clearTimeout(moveHttpCooldownTimer);
      moveHttpCooldownTimer = null;
    }
  }
  // SponsorLiveController already throttles move dispatch at moveSendIntervalMs; never drop a sequenced packet here
  lastWsMoveSentMs = now;
  try {
    const wsHealthy =
      activeWs &&
      activeWs.readyState === WebSocket.OPEN &&
      activeWs.bufferedAmount < 65536 &&
      (lastWsFrameReceivedMs === 0 || now - lastWsFrameReceivedMs < 7500);
    if (wsHealthy) {
      pendingMoveHttpPayload = null;
      if (moveHttpCooldownTimer) {
        clearTimeout(moveHttpCooldownTimer);
        moveHttpCooldownTimer = null;
      }
      const moveJson = JSON.stringify({
        type: 'ws_move',
        simId,
        handle,
        dinoId,
        vx,
        vy,
        isRunning,
        seq,
        lowDataMode: lowDataSaverMode,
        isRotationLocked: extra?.isRotationLocked,
        isBackingUp: extra?.isBackingUp,
        lockedHeadingRad: extra?.lockedHeadingRad,
        clientX: extra?.clientX,
        clientY: extra?.clientY,
        heading: extra?.heading,
        gazeHeading: extra?.gazeHeading,
        originClientId: CLIENT_INSTANCE_ID,
      });
      recordNetworkBytes(0, moveJson.length);
      activeWs!.send(moveJson);
      return true;
    }
    pendingMoveHttpPayload = {
      simId,
      handle,
      dinoId,
      vx,
      vy,
      isRunning,
      seq,
      lowDataMode: lowDataSaverMode,
      isRotationLocked: extra?.isRotationLocked,
      isBackingUp: extra?.isBackingUp,
      lockedHeadingRad: extra?.lockedHeadingRad,
      clientX: extra?.clientX,
      clientY: extra?.clientY,
      heading: extra?.heading,
      gazeHeading: extra?.gazeHeading,
      originClientId: CLIENT_INSTANCE_ID,
    };
    flushPendingHttpMove();
    return true;
  } catch {
    return false;
  }
}

/**
 * Unreal Engine-Style ServerActionRPC:
 * Sends sequenced discrete or hold action input to the authoritative server over WebSocket.
 */
export async function rpcSendServerAction(
  _simId: string,
  handle: string,
  dinoId: string,
  actionId: string,
  mode: 'tap' | 'hold',
  seq: number,
  details?: any
): Promise<boolean> {
  const simId = CANONICAL_SIM_ID;
  if (actionId === 'nap_start') {
    pendingMoveHttpPayload = null;
    if (moveHttpCooldownTimer) {
      clearTimeout(moveHttpCooldownTimer);
      moveHttpCooldownTimer = null;
    }
  }
  const actionKey =
    details?.actionKey || buildDeterministicActionKey(handle, 'playerAction', actionId, seq);
  markActionKeyProcessed(actionKey);
  const handshakeId = details?.handshakeId || actionKey;
  try {
    const wsWasOpen = Boolean(activeWs && activeWs.readyState === WebSocket.OPEN);
    if (wsWasOpen) {
      const wsRes = await sendWsRpcRequest(
        'ws_action',
        {
          simId,
          handle,
          dinoId,
          actionId,
          mode,
          seq,
          lowDataMode: lowDataSaverMode,
          handshakeId,
          originClientId: CLIENT_INSTANCE_ID,
          actionKey,
          details: { ...(details || {}), handshakeId, originClientId: CLIENT_INSTANCE_ID, actionKey },
        },
        1800
      );
      if (wsRes && (wsRes.ok || wsRes.handshakeConfirmed)) {
        if (wsRes.snapshot && Date.now() - lastWsFrameReceivedMs > 220) {
          dispatchIncomingMultiplayerEvent({
            type: 'sim_tick_characters',
            fpsTier: lowDataSaverMode ? 3 : 12,
            serverOnline: wsRes.serverOnline ?? true,
            serverSleeping: wsRes.serverSleeping ?? false,
            serverNow: wsRes.serverNow || Date.now(),
            serverTick: wsRes.serverTick,
            snapshot: wsRes.snapshot,
          });
        }
        return true;
      }
      // If ws_action timed out without acknowledgement, fall through to HTTP /api/rpc/action
      // (Server actionKey idempotency guarantees no duplicate execution if both arrive)
    }
    const res = await fetch('/api/rpc/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        simId,
        handle,
        dinoId,
        actionId,
        mode,
        seq,
        handshakeId,
        originClientId: CLIENT_INSTANCE_ID,
        actionKey,
        details: { ...(details || {}), handshakeId, originClientId: CLIENT_INSTANCE_ID, actionKey },
      }),
    });
    if (res.ok) {
      const data = await res.json().catch(() => null);
      if (data?.snapshot && Date.now() - lastWsFrameReceivedMs > 120) {
        dispatchIncomingMultiplayerEvent({
          type: 'sim_tick_characters',
          fpsTier: 60,
          serverOnline: data.serverOnline ?? true,
          serverSleeping: data.serverSleeping ?? false,
          serverNow: data.serverNow || Date.now(),
          serverTick: data.serverTick,
          resetId: data.resetId,
          snapshot: data.snapshot,
        });
      }
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Unreal Engine-Style ServerUnPossessPawnRPC:
 * Releases pawn possession when returning to the lobby or disconnecting.
 */
export async function rpcReleasePawn(
  _simId: string,
  handle: string,
  dinoId?: string,
  disconnect = false,
  extra?: {
    extract?: boolean;
    savedDino?: any;
    savedDinos?: any[];
    profile?: any;
  }
): Promise<boolean> {
  const simId = CANONICAL_SIM_ID;
  const actionKey = buildDeterministicActionKey(
    handle,
    'saveLogoutSponsorDino',
    dinoId || 'none',
    Date.now()
  );
  markActionKeyProcessed(actionKey);
  try {
    const wsRes = await sendWsRpcRequest('ws_release', {
      simId,
      handle,
      dinoId,
      disconnect,
      extract: extra?.extract ?? disconnect,
      savedDino: extra?.savedDino,
      savedDinos: extra?.savedDinos,
      profile: extra?.profile,
      originClientId: CLIENT_INSTANCE_ID,
      actionKey,
    });
    if (wsRes) return true;
    await fetch('/api/rpc/release', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        simId,
        handle,
        dinoId,
        disconnect,
        extract: extra?.extract ?? disconnect,
        savedDino: extra?.savedDino,
        savedDinos: extra?.savedDinos,
        profile: extra?.profile,
        originClientId: CLIENT_INSTANCE_ID,
        actionKey,
      }),
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Send a direct companion / sponsor controller interaction to the host simulation.
 */
let localRpcActionSeq = 0;

export async function sendViewerAction(_simId: string, action: Omit<ViewerAction, 'createdAt'>): Promise<boolean> {
  const simId = CANONICAL_SIM_ID;
  const seq = action.details?.seq ?? ++localRpcActionSeq;
  const actionKey =
    action.id ||
    action.details?.actionKey ||
    buildDeterministicActionKey(
      action.viewerName || 'sponsor',
      action.type,
      action.details?.actionId || action.targetDinoId || 'act',
      seq
    );
  markActionKeyProcessed(actionKey);

  const payload: ViewerAction = {
    ...action,
    id: actionKey,
    details: {
      ...(action.details || {}),
      seq,
      actionKey,
      originClientId: CLIENT_INSTANCE_ID,
    },
    createdAt: Date.now(),
  };

  if (payload.type === 'playerAction' && payload.targetDinoId && payload.details?.actionId) {
    return rpcSendServerAction(
      simId,
      payload.viewerName || 'sponsor',
      payload.targetDinoId,
      payload.details.actionId,
      payload.details.mode || 'tap',
      seq,
      payload.details
    );
  }

  try {
    const res = await fetch('/api/sponsors/action', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ simId, action: payload }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function pushCombatText(
  state: GameState,
  dino: Dino,
  text: string,
  color = '#34d399',
  isCrit = false
) {
  if (!state.combatTexts) state.combatTexts = [];
  // Longer display duration (~2.5 seconds at 60 FPS) with slow vertical drift so crouch, eating, and combat dialogues are easy to read
  const displayTicks = isCrit ? 165 : 145;
  const existing = state.combatTexts.find(
    (ct) =>
      ct.targetDinoId === dino.id &&
      (ct.text === text || ct.maxTimer - ct.timer <= 8)
  );
  if (existing) {
    existing.text = text;
    existing.color = color;
    existing.isCrit = isCrit;
    existing.x = dino.x;
    existing.y = dino.y - 0.35;
    existing.timer = displayTicks;
    existing.maxTimer = displayTicks;
    return;
  }
  state.combatTexts.push({
    id: generateId(),
    targetDinoId: dino.id,
    x: dino.x,
    y: dino.y - 0.35,
    text,
    color,
    timer: displayTicks,
    maxTimer: displayTicks,
    vy: 0.26,
    offsetY: 0,
    isCrit,
  });
}

/**
 * Shared helper to grab or drop a food source or provision the Home Nest
 */
function executeFoodGrabOrDrop(
  target: Dino,
  state: GameState,
  viewerTag: string,
  callbacks: {
    addLog: (text: string, type?: any, meta?: any) => void;
    playSound?: (sound: string, x?: number, y?: number) => void;
  }
): boolean {
  const heading = target.heading || 0;
  // Strict 1 ground tile grab reach measured from the dinosaur's Head Bone (jaws/beak/snout)
  const grabReach = 1.0;
  const headOrigin = CombatEngine.getDinoBoneWorldPosition(target, 'head');
  const distFromJaws = (tx: number, ty: number, radius = 0.2) => {
    const dHead = Math.max(0, Math.hypot(tx - headOrigin.x, ty - headOrigin.y) - radius);
    const dBody = Math.max(0, Math.hypot(tx - target.x, ty - target.y) - ((target.size || 0.7) * 0.25 + radius));
    return Math.min(dHead, dBody);
  };

  if (target.carriedCorpse) {
    const homeNest =
      (target.packId && state.nests?.find((n) => n && n.packId === target.packId)) ||
      state.nests?.find((n) => n && (!n.subspecies || n.subspecies === target.subspecies || n.species === target.species)) ||
      target.homeNest;
    const distToNest = homeNest
      ? Math.min(
          Math.hypot(homeNest.x - target.x, homeNest.y - target.y),
          Math.hypot(homeNest.x - headOrigin.x, homeNest.y - headOrigin.y)
        )
      : 999;
    const isAtHomeNest = distToNest <= 5.5;

    const rimDropPos =
      isAtHomeNest && homeNest
        ? computeNestOuterRimFoodDropPosition(state, homeNest.x, homeNest.y, target.x, target.y)
        : null;
    const dropX = rimDropPos
      ? rimDropPos.x
      : Math.max(2, Math.min(GRID_SIZE - 2, headOrigin.x + Math.cos(heading) * 0.45));
    const dropY = rimDropPos
      ? rimDropPos.y
      : Math.max(2, Math.min(GRID_SIZE - 2, headOrigin.y + Math.sin(heading) * 0.45));
    const cat =
      target.carriedCorpse.foodCategory ||
      (target.species === 'herbivore' ? 'vegetation' : target.species === 'piscivore' ? 'fish' : 'meat');
    const foodName = target.carriedCorpse.dinoName || 'Food Source';
    const remCal = Math.max(15, Math.round(target.carriedCorpse.calories));

    const foodId = target.carriedCorpse.id || generateId();
    const packNest =
      (target.packId && state.nests?.find((n) => n && n.packId === target.packId)) ||
      state.nests?.find((n) => n && (!n.subspecies || n.subspecies === target.subspecies || n.species === target.species));
    const alreadyCountedForNest =
      Boolean(target.carriedCorpse.deliveredToNest) ||
      Boolean(foodId && Array.isArray(packNest?.deliveredFoodIds) && packNest!.deliveredFoodIds!.includes(foodId));
    const markDelivered = Boolean(isAtHomeNest || target.carriedCorpse.deliveredToNest);

    if (cat === 'vegetation') {
      const existingVeg = (state.trees || []).find(
        (tr) => !tr.isSpoiled && tr.isHighQuality && (tr.calories || 0) > 5 && Math.hypot(tr.x - dropX, tr.y - dropY) <= 1.5
      );
      if (existingVeg) {
        existingVeg.calories = Math.min(75, (existingVeg.calories || 0) + remCal);
        existingVeg.maxCalories = Math.max(existingVeg.maxCalories || 0, existingVeg.calories);
        existingVeg.eatenCooldownUntil = Date.now() + 2500;
        if (markDelivered) {
          existingVeg.deliveredToNest = true;
        }
        if (isAtHomeNest && homeNest) {
          existingVeg.x = dropX;
          existingVeg.y = dropY;
        }
      } else {
        state.trees.push({
          id: foodId,
          x: dropX,
          y: dropY,
          type: (target.carriedCorpse.floraType as any) || 'berry_bush',
          size: 0.95,
          calories: remCal,
          maxCalories: target.carriedCorpse.maxCalories || remCal,
          growthStage: 2,
          isHighQuality: true,
          quality: target.carriedCorpse.quality || 1.4,
          eatenCooldownUntil: Date.now() + 2500,
          hasSpiritPower: target.carriedCorpse.hasSpiritPower,
          spiritValue: target.carriedCorpse.spiritValue,
          deliveredToNest: markDelivered,
        });
      }
    } else {
      const targetFoodCat = cat === 'fish' ? 'fish' : 'meat';
      const existingPrey = (state.prey || []).find(
        (p) =>
          !p.isRotten &&
          !p.isSpoiled &&
          (p.calories || 0) > 5 &&
          (p.decayTicks || 0) < 9600 &&
          (p.foodCategory || 'meat') === targetFoodCat &&
          Math.hypot(p.x - dropX, p.y - dropY) <= 1.5
      );
      if (existingPrey) {
        existingPrey.calories = Math.min(600, (existingPrey.calories || 0) + remCal);
        existingPrey.maxCalories = Math.max(existingPrey.maxCalories || 0, existingPrey.calories);
        existingPrey.decayTicks = 0;
        if (markDelivered) {
          existingPrey.deliveredToNest = true;
        }
        if (isAtHomeNest && homeNest) {
          existingPrey.x = dropX;
          existingPrey.y = dropY;
        }
        if (target.carriedCorpse.hasSpiritPressure) {
          existingPrey.hasSpiritPressure = true;
          existingPrey.spiritValue = Math.max(existingPrey.spiritValue || 25, target.carriedCorpse.spiritValue || 25);
        }
      } else {
        state.prey.push({
          id: foodId,
          x: dropX,
          y: dropY,
          calories: remCal,
          maxCalories: target.carriedCorpse.maxCalories || remCal,
          health: 0,
          state: 'idle',
          corpseType: cat === 'fish' ? 'fish' : 'carnivore',
          foodCategory: targetFoodCat,
          subspecies: target.carriedCorpse.subspecies,
          dinoName: cat === 'fish' ? (foodName || 'Fresh Caught Fish') : foodName,
          tier: target.carriedCorpse.tier,
          size: target.carriedCorpse.size || (cat === 'fish' ? 0.7 : 0.85),
          heading: target.heading || 0,
          decayTicks: 0,
          quality: target.carriedCorpse.quality || 1.4,
          hasSpiritPressure: target.carriedCorpse.hasSpiritPressure,
          spiritValue: target.carriedCorpse.spiritValue,
          deliveredToNest: markDelivered,
        });
      }
    }
    target.carriedCorpse = undefined;

    if (isAtHomeNest) {
      if (alreadyCountedForNest) {
        pushCombatText(
          state,
          target,
          `📥 PLACED AT NEST (ALREADY COUNTED FOR NEST EXP)`,
          '#38bdf8',
          true
        );
      } else {
        const nowMs = Date.now();
        let gainedExp = 5;
        const hasBrooding = hasAncientSkill(target, 'nest_thermal_brooding');
        const hasRegurgitation = hasAncientSkill(target, 'nest_regurgitation_feast');
        const hasAncestralImprint = hasAncientSkill(target, 'nest_ancestral_imprint');
        const hasSpiritConduit = hasAncientSkill(target, 'nest_spirit_conduit');

        if (hasRegurgitation) {
          // Boost calories of delivered food by +50% and feed nearby pack young
          const deliveredTree = state.trees.find((t) => t.id === foodId);
          if (deliveredTree) {
            deliveredTree.calories = Math.min(750, Math.round((deliveredTree.calories || 50) * 1.5));
            deliveredTree.maxCalories = Math.max(deliveredTree.maxCalories || 0, deliveredTree.calories);
          }
          const deliveredPrey = state.prey.find((p) => p.id === foodId);
          if (deliveredPrey) {
            deliveredPrey.calories = Math.min(850, Math.round((deliveredPrey.calories || 50) * 1.5));
            deliveredPrey.maxCalories = Math.max(deliveredPrey.maxCalories || 0, deliveredPrey.calories);
          }
          for (const young of state.dinos) {
            if (
              young.packId === target.packId &&
              young.health > 0 &&
              !young.dead &&
              (young.tier === 'hatchling' || young.tier === 'juvenile')
            ) {
              young.hunger = Math.min(100, (young.hunger || 40) + 45);
            }
          }
          advanceAncientSkillObjective(state, target, 'nest_regurgitation_feast', 1, (txt, col) =>
            pushCombatText(state, target, txt, col, true)
          );
        }

        if (hasBrooding) {
          advanceAncientSkillObjective(state, target, 'nest_thermal_brooding', 1, (txt, col) =>
            pushCombatText(state, target, txt, col, true)
          );
        }

        if (packNest) {
          if (!packNest.deliveredFoodIds) {
            packNest.deliveredFoodIds = [];
          }
          if (!packNest.deliveredFoodIds.includes(foodId)) {
            packNest.deliveredFoodIds.push(foodId);
            if (packNest.deliveredFoodIds.length > 200) {
              packNest.deliveredFoodIds.shift();
            }
          }
          if (!packNest.nestCreatedAtMs) {
            packNest.nestCreatedAtMs = nowMs - 30000;
          }
          const elapsedNestSec = Math.max(30, (nowMs - packNest.nestCreatedAtMs) / 1000);
          // 20-min extraction: requires minimum 10 minutes (600s) of active group participation to reach 100% Nest EXP
          const maxAllowedExpByTime = Math.min(100, Math.max(5, Math.floor((elapsedNestSec / 600) * 100)));
          const rawExpDelta = hasBrooding ? 6 : 5;
          const rawNextExp = Math.min(100, (packNest.nestExp || 0) + rawExpDelta);
          const clampedNextExp = Math.max(packNest.nestExp || 0, Math.min(rawNextExp, maxAllowedExpByTime));
          gainedExp = Math.max(1, clampedNextExp - (packNest.nestExp || 0));
          packNest.nestExp = clampedNextExp;
          packNest.foodDeliveredCount = (packNest.foodDeliveredCount || 0) + 1;
          if (packNest.nestExp >= 100 && elapsedNestSec >= 600) {
            for (const d of state.dinos) {
              if (d.packId === target.packId || d.subspecies === target.subspecies) {
                d.extractionReady = true;
              }
            }
          }
        }
        target.nestCoopScore = Math.min(100, (target.nestCoopScore || 0) + gainedExp);
        (target as any).nestFeedCount = ((target as any).nestFeedCount || 0) + 1;
        target.dnaShardsHarvested = (target.dnaShardsHarvested || 0) + (hasAncestralImprint ? 4 : 2);
        if (hasAncestralImprint) {
          advanceAncientSkillObjective(state, target, 'nest_ancestral_imprint', 1, (txt, col) =>
            pushCombatText(state, target, txt, col, true)
          );
        }
        if (hasSpiritConduit) {
          addGroupSpirit(state, target, 18, 'Totemic Spirit Conduit');
          advanceAncientSkillObjective(state, target, 'nest_spirit_conduit', 1, (txt, col) =>
            pushCombatText(state, target, txt, col, true)
          );
        }
        if ((packNest?.nestExp || 0) >= 100) {
          target.extractionReady = true;
        }
        for (const mate of state.dinos) {
          if (
            mate.id !== target.id &&
            mate.health > 0 &&
            (mate.packId === target.packId || mate.subspecies === target.subspecies)
          ) {
            if (Math.hypot(mate.x - target.x, mate.y - target.y) <= 9.0) {
              const mateMissing = Math.max(0, 100 - (mate.hunger || 50));
              if (mateMissing > 0) {
                mate.hunger = Math.min(100, (mate.hunger || 50) + Math.min(30, mateMissing));
              }
              mate.dietQuality = Math.min(4, (mate.dietQuality || 1) + 0.25);
            }
          }
        }
        pushCombatText(
          state,
          target,
          `🪺 NEST FED! +${gainedExp}% NEST EXP & +2 DNA SHARDS`,
          '#10b981',
          true
        );
        callbacks.addLog(
          `🪺 NEST CO-OP: ${viewerTag} delivered ${foodName} to their Home Nest (+${gainedExp}% Nest EXP, +2 DNA Shards)!`,
          'success'
        );
      }
    } else {
      pushCombatText(state, target, `📥 DROPPED ${foodName.toUpperCase()} (${remCal} CAL)`, '#38bdf8', true);
    }
    callbacks.playSound?.('eat_soft', target.x, target.y);
    return true;
  }

  // Not carrying food: strictly grab ONLY diet-matching food source within reach of Head Bone or Body!
  if (target.species === 'herbivore') {
    const herbGrabReach = Math.max(grabReach, 1.55);
    let bestTreeIdx = -1;
    let minTreeDist = 999;
    for (let i = 0; i < (state.trees || []).length; i++) {
      const t = state.trees[i];
      const availCal = t.calories ?? 55;
      if (availCal >= 8 && !t.isBroken && !t.isSpoiled && t.type !== 'dead_tree' && t.type !== 'stump' && t.type !== 'poop') {
        const d = Math.min(distFromJaws(t.x, t.y, 0.25), Math.hypot(t.x - target.x, t.y - target.y));
        if (d <= herbGrabReach && d < minTreeDist) {
          minTreeDist = d;
          bestTreeIdx = i;
        }
      }
    }
    if (bestTreeIdx !== -1) {
      const t = state.trees[bestTreeIdx];
      const availCal = t.calories ?? 30;
      const grabbedCal = Math.round(Math.min(availCal, 35));
      t.calories = Math.max(0, Math.round(availCal - grabbedCal));
      t.eatenCooldownUntil = Date.now() + 5000;
      const wasDelivered = Boolean(t.deliveredToNest);
      const preservedId = t.calories <= 0 && t.id ? t.id : generateId();
      if (t.calories <= 0) {
        t.growthStage = 0;
        state.trees.splice(bestTreeIdx, 1);
      }
      const label = t.type === 'grass' ? 'Lush Grass' : t.type.replace(/_/g, ' ');
      target.carriedCorpse = {
        id: preservedId,
        calories: grabbedCal,
        maxCalories: grabbedCal,
        species: 'herbivore',
        subspecies: target.subspecies,
        dinoName: `${label} Bundle`,
        size: 0.8,
        foodCategory: 'vegetation',
        floraType: t.type,
        quality: t.quality || 1.4,
        hasSpiritPower: t.hasSpiritPower,
        spiritValue: t.spiritValue,
        deliveredToNest: wasDelivered,
      };
      pushCombatText(state, target, `🌿 GRABBED ${label.toUpperCase()} [HEAD] (${Math.round(grabbedCal)} CAL)`, '#34d399', true);
      callbacks.playSound?.('eat_soft', target.x, target.y);
      return true;
    }
    return false;
  } else if (target.species === 'piscivore') {
    // 1. Check live swimming fish in state.fishes within 1 ground tile of Head Bone
    let bestFishIdx = -1;
    let minFishDist = 999;
    for (let i = 0; i < (state.fishes || []).length; i++) {
      const f = state.fishes[i];
      const d = distFromJaws(f.x, f.y, 0.25);
      if (d <= grabReach && d < minFishDist) {
        minFishDist = d;
        bestFishIdx = i;
      }
    }
    if (bestFishIdx !== -1 && state.fishes) {
      const caughtFish = state.fishes.splice(bestFishIdx, 1)[0];
      const isHQ = Boolean(caughtFish.isHighQuality || (caughtFish.quality && caughtFish.quality > 1));
      const fishCal = isHQ ? 65 : 50;
      const speciesLabel = caughtFish.species
        ? caughtFish.species.charAt(0).toUpperCase() + caughtFish.species.slice(1)
        : 'Salmon';
      target.carriedCorpse = {
        id: generateId(),
        calories: fishCal,
        maxCalories: fishCal,
        species: 'piscivore',
        subspecies: speciesLabel,
        dinoName: `Fresh Caught ${speciesLabel}`,
        size: 0.72,
        foodCategory: 'fish',
        quality: isHQ ? 2.0 : 1.5,
        hasSpiritPower: caughtFish.hasSpiritPower,
        spiritValue: caughtFish.spiritValue,
      };
      pushCombatText(
        state,
        target,
        `🐟 CAUGHT & GRABBED ${speciesLabel.toUpperCase()} [HEAD] (${fishCal} CAL)`,
        '#38bdf8',
        true
      );
      callbacks.playSound?.('splash', target.x, target.y);
      return true;
    }

    // 2. Check water pools with fishCount > 0 within 1 ground tile of Head Bone
    const pool = (state.waterPools || []).find(
      (p) =>
        (p.fishCount || 0) > 0 &&
        Math.max(0, Math.hypot(p.x - headOrigin.x, p.y - headOrigin.y) - (p.radius || 2)) <= grabReach
    );
    if (pool) {
      pool.fishCount = Math.max(0, (pool.fishCount || 1) - 1);
      target.carriedCorpse = {
        id: generateId(),
        calories: 55,
        maxCalories: 55,
        species: 'piscivore',
        subspecies: 'Salmon',
        dinoName: 'Fresh Caught Fish',
        size: 0.75,
        foodCategory: 'fish',
        quality: 1.5,
      };
      pushCombatText(state, target, `🐟 GRABBED FRESH LAKE FISH [HEAD] (55 CAL)`, '#38bdf8', true);
      callbacks.playSound?.('splash', target.x, target.y);
      return true;
    }

    // 3. Check existing dead fish in state.prey (if not rotten/spoiled) within 1 ground tile
    const fishPreyIdx = (state.prey || []).findIndex(
      (p) =>
        p.calories >= 1 &&
        p.foodCategory === 'fish' &&
        !p.isRotten &&
        !p.isSpoiled &&
        (p.decayTicks || 0) < 10800 &&
        distFromJaws(p.x, p.y, 0.2) <= grabReach
    );
    if (fishPreyIdx !== -1) {
      const p = state.prey[fishPreyIdx];
      target.carriedCorpse = {
        id: p.id,
        calories: p.calories,
        maxCalories: p.maxCalories || p.calories,
        species: 'piscivore',
        subspecies: p.subspecies || 'Salmon',
        dinoName: p.dinoName || 'Caught Fish',
        size: p.size || 0.72,
        foodCategory: 'fish',
        quality: p.quality || 1.4,
        deliveredToNest: Boolean(p.deliveredToNest),
      };
      state.prey.splice(fishPreyIdx, 1);
      pushCombatText(state, target, `🐟 GRABBED ${target.carriedCorpse.dinoName?.toUpperCase()} [HEAD] (${Math.round(p.calories)} CAL)`, '#38bdf8', true);
      callbacks.playSound?.('eat_soft', target.x, target.y);
      return true;
    }

    // 4. Spinosaurus is both Piscivore and Carnivore: also grab meat carcasses & live critters!
    if (target.subspecies === 'Spinosaurus') {
      let bestMeatIdx = -1;
      let minMeatDist = 999;
      for (let i = 0; i < (state.prey || []).length; i++) {
        const p = state.prey[i];
        const isMeat = !p.foodCategory || p.foodCategory === 'meat';
        const isDecayed = Boolean(p.isRotten || p.isSpoiled || (p.decayTicks || 0) >= 10800);
        if (p.calories >= 1 && isMeat && !isDecayed) {
          const d = distFromJaws(p.x, p.y, 0.2);
          if (d <= grabReach && d < minMeatDist) {
            minMeatDist = d;
            bestMeatIdx = i;
          }
        }
      }
      if (bestMeatIdx !== -1) {
        const p = state.prey[bestMeatIdx];
        target.carriedCorpse = {
          id: p.id,
          calories: p.calories,
          maxCalories: p.maxCalories || p.calories,
          species: (p.corpseType === 'fish' ? 'carnivore' : p.corpseType) || 'carnivore',
          subspecies: p.subspecies,
          dinoName: p.dinoName || 'Meat Carcass',
          tier: p.tier,
          size: p.size || 0.85,
          foodCategory: 'meat',
          quality: p.quality || 1.5,
          hasSpiritPressure: p.hasSpiritPressure,
          spiritValue: p.spiritValue,
          deliveredToNest: Boolean(p.deliveredToNest),
        };
        state.prey.splice(bestMeatIdx, 1);
        pushCombatText(
          state,
          target,
          `🦷 GRABBED ${(target.carriedCorpse.dinoName || 'CARCASS').toUpperCase()} [HEAD] (${Math.round(target.carriedCorpse.calories)} CAL)`,
          '#f43f5e',
          true
        );
        callbacks.playSound?.('eat', target.x, target.y);
        return true;
      }
    }
    return false;
  } else {
    // Carnivores: strictly grab ONLY meat carcasses within 1 ground tile of Head Bone (live wild animals must be attacked & killed first!)
    let bestPreyIdx = -1;
    let minPreyDist = 999;
    for (let i = 0; i < (state.prey || []).length; i++) {
      const p = state.prey[i];
      const isMeat = !p.foodCategory || p.foodCategory === 'meat';
      const isDecayed = Boolean(p.isRotten || p.isSpoiled || (p.decayTicks || 0) >= 10800);
      if (p.calories >= 1 && isMeat && !isDecayed) {
        const d = distFromJaws(p.x, p.y, 0.2);
        if (d <= grabReach && d < minPreyDist) {
          minPreyDist = d;
          bestPreyIdx = i;
        }
      }
    }
    if (bestPreyIdx !== -1) {
      const p = state.prey[bestPreyIdx];
      target.carriedCorpse = {
        id: p.id,
        calories: p.calories,
        maxCalories: p.maxCalories || p.calories,
        species: (p.corpseType === 'fish' ? 'carnivore' : p.corpseType) || 'carnivore',
        subspecies: p.subspecies,
        dinoName: p.dinoName || 'Meat Carcass',
        tier: p.tier,
        size: p.size || 0.85,
        foodCategory: 'meat',
        quality: p.quality || 1.5,
        hasSpiritPressure: p.hasSpiritPressure,
        spiritValue: p.spiritValue,
        deliveredToNest: Boolean(p.deliveredToNest),
      };
      state.prey.splice(bestPreyIdx, 1);
      pushCombatText(
        state,
        target,
        `🦷 GRABBED ${(target.carriedCorpse.dinoName || 'CARCASS').toUpperCase()} [HEAD] (${Math.round(target.carriedCorpse.calories)} CAL)`,
        '#f43f5e',
        true
      );
      callbacks.playSound?.('eat', target.x, target.y);
      return true;
    }
    return false;
  }
}

/**
 * Apply any incoming viewer or sponsor controller action to the simulation state in memory
 */
export function applyActionToSimulation(
  action: ViewerAction,
  state: GameState,
  callbacks: {
    addLog: (text: string, type?: any, meta?: any) => void;
    playSound?: (sound: string, x?: number, y?: number) => void;
  }
) {
  // 1. Suppress remote SSE/snapshot echoes of actions that originated on this exact client instance
  if (action.details?.originClientId === CLIENT_INSTANCE_ID && action.details?.isRemoteEcho) {
    return;
  }

  const viewerTag = formatDisplayHandle(action.viewerName || 'Viewer');
  const rawName = viewerTag.replace(/^@+/, '');
  const normHandle = rawName.toLowerCase();

  // 2. Deterministic idempotency & debounce guard for discrete combat/utility actions
  if (
    action.type !== 'playerMove' &&
    action.type !== 'possessPawn' &&
    action.type !== 'deploySponsorDino' &&
    action.type !== 'saveLogoutSponsorDino'
  ) {
    const nowMs = Date.now();
    const subAction = action.details?.actionId || action.targetDinoId || 'act';
    const explicitKey = action.id || action.details?.actionKey || null;

    if (explicitKey) {
      const prevProcessedAt = processedActionKeys.get(explicitKey);
      if (prevProcessedAt && nowMs - prevProcessedAt < 4000) {
        return; // Already executed this exact in-flight action within 4s!
      }
      markActionKeyProcessed(explicitKey);
    }

    // Short time-window debounce guard (prevents duplicate execution within 60ms on the same pawn/action)
    const debounceId = `${normHandle}:${action.targetDinoId || ''}:${action.type}:${subAction}`;
    const lastExecutedMs = recentDinoActionMap.get(debounceId) || 0;
    if (nowMs - lastExecutedMs < 60) {
      return;
    }
    recentDinoActionMap.set(debounceId, nowMs);
    if (recentDinoActionMap.size > 400) {
      const firstKey = recentDinoActionMap.keys().next().value;
      if (firstKey) recentDinoActionMap.delete(firstKey);
    }
  }

  // Handle Unreal Engine-style Pawn Possession of an existing dinosaur
  if (action.type === 'possessPawn' && action.targetDinoId) {
    for (const d of state.dinos) {
      if (d.possessedByControllerId === normHandle && d.id !== action.targetDinoId) {
        d.isLiveControlled = false;
        d.possessedByControllerId = undefined;
        d.playerControlledUntil = 0;
        d.playerInputVx = 0;
        d.playerInputVy = 0;
      }
    }
    const targetPawn = state.dinos.find((d) => d.id === action.targetDinoId && d.health > 0);
    if (targetPawn) {
      targetPawn.name = viewerTag;
      targetPawn.supporter = viewerTag;
      targetPawn.isLiveControlled = true;
      targetPawn.possessedByControllerId = normHandle;
      targetPawn.playerControlledUntil = Date.now() + 65000;
      targetPawn.lastControllerHeartbeatMs = Date.now();
      targetPawn.target = null;
      targetPawn.activeHuntTarget = undefined;
      targetPawn.targetFood = undefined;
      state.focusedId = targetPawn.id;
      state.focusLocked = true;
      callbacks.addLog(
        `🎮 LIVE POSSESSION: ${viewerTag} assumed direct live control of ${targetPawn.subspecies}!`,
        'success'
      );
    }
    return;
  }

  // Handle deploying a returning sponsor's saved dinosaur into the live session
  if (action.type === 'deploySponsorDino' && action.details?.dino) {
    const incoming = action.details.dino as Dino;
    incoming.name = formatDisplayHandle(incoming.name || viewerTag);
    incoming.supporter = incoming.name;
    incoming.isLiveControlled = true;
    incoming.possessedByControllerId = normHandle;
    incoming.playerControlledUntil = Date.now() + 65000;
    incoming.lastControllerHeartbeatMs = Date.now();
    incoming.isEggStage = Boolean(incoming.isEggStage ?? true);
    incoming.growthStage = incoming.isEggStage ? 'egg' : (incoming.growthStage || 'hatchling');
    if (incoming.isEggStage) {
      incoming.eggIncubationTicks = Math.max(600, Number(incoming.eggIncubationTicks || 1800));
      incoming.eggMaxTicks = Math.max(incoming.eggIncubationTicks, Number(incoming.eggMaxTicks || 2400));
      incoming.size = 0.28;
      incoming.vx = 0;
      incoming.vy = 0;
    }

    for (const d of state.dinos) {
      if (d.possessedByControllerId === normHandle && d.id !== incoming.id) {
        d.isLiveControlled = false;
        d.possessedByControllerId = undefined;
        d.playerControlledUntil = 0;
      }
    }

    const exists = state.dinos.find((d) => d.id === incoming.id && d.health > 0 && !d.dead);
    if (!exists) {
      state.dinos.push(incoming);
      state.focusedId = incoming.id;
      state.focusLocked = true;
      callbacks.addLog(
        `🥚 SPONSOR EGG INCUBATING: ${incoming.name} spawned inside a ${incoming.subspecies} Egg at the Home Nest!`,
        'success'
      );
      callbacks.playSound?.('roar', incoming.x, incoming.y);
    } else {
      exists.name = incoming.name;
      exists.supporter = incoming.name;
      exists.isLiveControlled = true;
      exists.possessedByControllerId = normHandle;
      exists.playerControlledUntil = Date.now() + 65000;
      exists.lastControllerHeartbeatMs = Date.now();
      // Only overwrite egg/nest coordinates if the existing dinosaur is actually still in the egg stage!
      if (exists.isEggStage || exists.growthStage === 'egg') {
        exists.x = incoming.x;
        exists.y = incoming.y;
        exists.isEggStage = incoming.isEggStage;
        exists.growthStage = incoming.growthStage;
        exists.eggIncubationTicks = incoming.eggIncubationTicks;
        exists.eggMaxTicks = incoming.eggMaxTicks;
        exists.size = 0.28;
        exists.vx = 0;
        exists.vy = 0;
      }
    }
    return;
  }

  // Handle releasing live control on disconnect/logout (or removing extracted dino)
  if (action.type === 'saveLogoutSponsorDino') {
    const clean = rawName.toLowerCase();
    if (action.details?.removeDino && action.targetDinoId) {
      state.dinos = state.dinos.filter((d) => d.id !== action.targetDinoId);
      return;
    }
    for (const d of state.dinos) {
      if (
        d.possessedByControllerId === clean ||
        (d.supporter && d.supporter.toLowerCase().replace(/^@+/, '') === clean) ||
        (action.targetDinoId && d.id === action.targetDinoId)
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
    return;
  }

  // Find target dinosaur or egg if referenced
  const isDirectControllerAction =
    action.type === 'playerMove' || action.type === 'playerAction';
  let target: Dino | undefined;
  if (action.targetDinoId) {
    target = state.dinos.find((d) => d.id === action.targetDinoId && d.health > 0 && !d.dead);
  }
  if (!target && rawName) {
    const clean = rawName.toLowerCase();
    if (isDirectControllerAction) {
      // For direct live controller move/action, match a dinosaur explicitly possessed or owned by this controller!
      target = state.dinos.find(
        (d) =>
          d.health > 0 &&
          !d.dead &&
          ((d.possessedByControllerId &&
            d.possessedByControllerId.toLowerCase().replace(/^@+/, '') === clean) ||
            (d.supporter && d.supporter.toLowerCase().replace(/^@+/, '') === clean))
      );
    } else {
      target = state.dinos.find(
        (d) =>
          d.health > 0 &&
          !d.dead &&
          ((d.possessedByControllerId &&
            d.possessedByControllerId.toLowerCase().replace(/^@+/, '') === clean) ||
            (d.supporter && d.supporter.toLowerCase().replace(/^@+/, '') === clean) ||
            (d.name && d.name.toLowerCase().replace(/^@+/, '') === clean))
      );
    }
  }
  if (!isDirectControllerAction) {
    if (!target && state.focusedId) {
      target = state.dinos.find((d) => d.id === state.focusedId && d.health > 0);
    }
    if (!target && state.dinos.length > 0) {
      target = state.dinos.find((d) => d.health > 0);
    }
  }

  // Handle global or egg actions
  if (action.type === 'sponsorEgg') {
    const supporterName = formatDisplayHandle(action.details?.supporterName || viewerTag);

    const egg = action.targetEggId
      ? state.eggs.find((e) => e.id === action.targetEggId)
      : state.eggs.find((e) => !e.supporter || e.supporter === 'Wild');

    if (egg) {
      egg.supporter = supporterName;
      callbacks.addLog(
        `🥚 ${viewerTag} sponsored an unhatched ${egg.species} egg! (Supporter: ${supporterName})`,
        'success',
        {
          type: 'egg',
          x: egg.x,
          y: egg.y,
          major: true,
        }
      );
      callbacks.playSound?.('egg', egg.x, egg.y);
    } else if (target) {
      state.eggs.push({
        id: generateId(),
        x: target.x + (Math.random() - 0.5) * 1.5,
        y: target.y + (Math.random() - 0.5) * 1.5,
        supporter: supporterName,
        timer: 600,
        species: target.species,
        subspecies: target.subspecies,
        packId: target.packId,
        packHue: target.packHue,
        packPattern: target.packPattern,
      });
      callbacks.addLog(
        `🥚 ${viewerTag} laid a new sponsored egg for ${supporterName}!`,
        'success'
      );
      callbacks.playSound?.('egg', target.x, target.y);
    }
    return;
  }

  if (action.type === 'stockFish') {
    if (state.waterPools && state.waterPools.length > 0) {
      const pool = state.waterPools[Math.floor(Math.random() * state.waterPools.length)];
      if (!state.fishes) state.fishes = [];
      const fishTypes: ('salmon' | 'coelacanth' | 'trout')[] = ['salmon', 'coelacanth', 'trout'];
      for (let i = 0; i < 5; i++) {
        const chosenType = fishTypes[Math.floor(Math.random() * fishTypes.length)];
        const fSize = 0.75 + Math.random() * 0.45;
        const baseHp = chosenType === 'coelacanth' ? 32 : chosenType === 'salmon' ? 20 : 12;
        const fHp = Math.max(8, Math.round(baseHp * fSize));
        state.fishes.push({
          id: generateId(),
          x: pool.x + (Math.random() - 0.5) * (pool.radius * 0.8),
          y: pool.y + (Math.random() - 0.5) * (pool.radius * 0.8),
          vx: (Math.random() - 0.5) * 0.04,
          vy: (Math.random() - 0.5) * 0.04,
          poolId: pool.id,
          size: fSize,
          heading: Math.random() * Math.PI * 2,
          species: chosenType,
          color:
            chosenType === 'coelacanth'
              ? '#6366f1'
              : chosenType === 'salmon'
              ? '#f43f5e'
              : '#06b6d4',
          wiggle: 0,
          depth: 0.5,
          health: fHp,
          maxHealth: fHp,
          isHighQuality: chosenType === 'coelacanth',
          quality: chosenType === 'coelacanth' ? 2 : 1,
        });
      }
      callbacks.addLog(
        `🐟 ${viewerTag} restocked Lake ${pool.id.slice(-3)} with swimming fish!`,
        'info'
      );
      callbacks.playSound?.('splash', pool.x, pool.y);
    }
    return;
  }

  if (!target) return;

  // Handle Live Sponsor Joystick Movement + Hold-to-Run + Weight Pivot + Slide-Braking
  if (action.type === 'playerMove') {
    const seq = Number(action.details?.seq || 0);
    const vx = Number(action.details?.vx || 0);
    const vy = Number(action.details?.vy || 0);
    const wantsRun = Boolean(action.details?.isRunning);
    const inputMag = Math.hypot(vx, vy);

    // Never drop a stop packet (inputMag <= 0.04) even if seq arrives out of order over HTTP.
    // Allow sequence resets (e.g. client remount/reconnect where seq restarts from 1) so movement never desyncs.
    if (
      inputMag > 0.04 &&
      seq > 0 &&
      target.lastRpcSequence &&
      seq < target.lastRpcSequence &&
      target.lastRpcSequence - seq < 50
    ) {
      return; // Ignore duplicate or slightly out-of-order movement packet
    }
    if (seq > 0) {
      target.lastRpcSequence =
        target.lastRpcSequence && target.lastRpcSequence - seq >= 50
          ? seq
          : Math.max(target.lastRpcSequence || 0, seq);
    }

    if (action.details?.pivotDir !== undefined) {
      target.pivotDir = action.details.pivotDir;
    }
    if (action.details?.isLowerCoG !== undefined) {
      target.isLowerCoG = Boolean(action.details.isLowerCoG);
    }

    target.isRotationLocked = false;
    if (typeof action.details?.isBackingUp === 'boolean') {
      target.isBackingUp = action.details.isBackingUp && inputMag > 0.04;
    } else if (inputMag <= 0.04) {
      target.isBackingUp = false;
    }

    // Reconcile smooth client position & heading when within valid anti-cheat tolerance so stopping never snaps back
    // Do not let an in-flight pre-dash/pre-lunge client packet overwrite an authoritative dash/attack impulse!
    const clientX = Number(action.details?.clientX);
    const clientY = Number(action.details?.clientY);
    const clientHeading = Number(action.details?.heading);
    const clientGazeHeading = Number(action.details?.gazeHeading);
    if (!target.isEggStage && Number.isFinite(clientX) && Number.isFinite(clientY)) {
      const clampedClientX = Math.max(0.5, Math.min(GRID_SIZE - 0.5, clientX));
      const clampedClientY = Math.max(0.5, Math.min(GRID_SIZE - 0.5, clientY));
      target.x = clampedClientX;
      target.y = clampedClientY;
      PhysicsEngine.resolveTerrainAndTreeCollisions(target, state.grid, state.trees, state.rocks);
      (target as any).serverTargetX = target.x;
      (target as any).serverTargetY = target.y;
    }
    if (!target.isEggStage && Number.isFinite(clientHeading)) {
      target.heading = clientHeading;
    }
    if (Number.isFinite(clientGazeHeading)) {
      target.gazeHeading = clientGazeHeading;
    }

    // While incubating inside an Egg, the player cannot walk around until hatched!
    if (target.isEggStage) {
      target.playerInputVx = 0;
      target.playerInputVy = 0;
      target.isPlayerRunning = false;
      target.runMomentum = 0;
      target.vx = 0;
      target.vy = 0;
      target.angularVelocity = 0;
      target.isLiveControlled = true;
      target.possessedByControllerId = normHandle;
      target.playerControlledUntil = Date.now() + 65000;
      target.lastControllerHeartbeatMs = Date.now();
      return;
    }

    // Hold-to-Run state: requires stamina > 6, not exhausted, not rotation-locked, not backing up, and no broken leg bones
    // Running automatically takes the dinosaur out of crouch and converts any built-up ambushCharge into reduced running stamina usage!
    const hasStaminaToRun = (target.stamina ?? 100) > 6 && !target.isExhausted;
    const hasBrokenBone = Boolean(target.anatomicalDamage?.limbFractured);
    if (wantsRun && inputMag > 0.04 && hasStaminaToRun && !hasBrokenBone && !target.isRotationLocked && !target.isBackingUp) {
      target.isPlayerRunning = true;
      if (target.isCrouchWalking || target.isLowerCoG) {
        target.isCrouchWalking = false;
        target.isLowerCoG = false;
      }
      if ((target.ambushCharge || 0) >= 0.08) {
        const charge = Math.min(1.0, target.ambushCharge || 0);
        target.ambushStaminaDiscount = Math.max(target.ambushStaminaDiscount || 0, Number((charge * 0.80).toFixed(3)));
        target.ambushSprintTimer = Math.max(target.ambushSprintTimer || 0, Math.round(180 + charge * 300));
        target.ambushCharge = 0;
      }
    } else {
      target.isPlayerRunning = false;
    }

    // Detect high-momentum reversal for GDD Slide-Braking
    const prevSpeed = Math.hypot(target.vx || 0, target.vy || 0);
    if (!target.isRotationLocked && prevSpeed > 0.45 && inputMag > 0.55 && target.heading !== undefined) {
      const inputAngle = Math.atan2(vy, vx);
      const diff = Math.abs(Math.atan2(Math.sin(inputAngle - target.heading), Math.cos(inputAngle - target.heading)));
      if (diff > 2.35 && (!target.slideBrakeTimer || target.slideBrakeTimer <= 0)) {
        target.slideBrakeTimer = 22;
        pushCombatText(state, target, `💨 SLIDE BRAKE!`, '#94a3b8', false);
      }
    }

    target.playerInputVx = inputMag > 0.04 ? vx : 0;
    target.playerInputVy = inputMag > 0.04 ? vy : 0;
    // Mark pawn as possessed and extend playerControlledUntil so AI is 100% disabled
    target.isLiveControlled = true;
    target.possessedByControllerId = normHandle;
    target.playerControlledUntil = Date.now() + 65000;
    target.lastControllerHeartbeatMs = Date.now();
    target.target = null;
    target.activeHuntTarget = undefined;
    target.targetFood = undefined;

    if (inputMag > 0.04) {
      // Moving while napping wakes the character cleanly into standing stride!
      if (target.isNapping || target.state === 'sleeping') {
        target.isNapping = false;
        target.napDurationTicks = 0;
        target.sleepTimer = 0;
        target.isCrouchWalking = false;
        target.isLowerCoG = false;
        target.isPlayerRunning = false;
        target.runMomentum = 0;
        target.state = 'walking';
        pushCombatText(state, target, `🦖 WOKE UP FROM NAP`, '#38bdf8', false);
      }
      if (target.isRotationLocked) {
        const locked = typeof target.lockedHeadingRad === 'number' ? target.lockedHeadingRad : (target.heading || 0);
        target.lockedHeadingRad = locked;
        target.heading = locked;
        target.moveAngleRad = Math.atan2(vy, vx);
        target.facing = Math.cos(locked) >= 0 ? 1 : -1;
      } else {
        target.moveAngleRad = Math.atan2(vy, vx);
        if (target.heading === undefined) {
          target.heading = Math.atan2(vy, vx);
        }
        target.facing = vx >= 0 ? 1 : -1;
      }
    } else if (!Boolean((target as any).isChargingHeavyAttack)) {
      // Explicit STOP command: immediately halt input vector; only zero velocity if not mid-dash burst
      target.playerInputVx = 0;
      target.playerInputVy = 0;
      target.isPlayerRunning = false;
      if (!(((target as any).dashBoostTimer || 0) > 0)) {
        target.runMomentum = 0;
        target.vx = 0;
        target.vy = 0;
        target.angularVelocity = 0;
        if (target.isRotationLocked && typeof target.lockedHeadingRad === 'number') {
          target.heading = target.lockedHeadingRad;
          target.facing = Math.cos(target.lockedHeadingRad) >= 0 ? 1 : -1;
        }
        if (
          !target.isNapping &&
          target.state !== 'sleeping' &&
          target.state !== 'attacking' &&
          target.state !== 'roaring' &&
          target.state !== 'eating' &&
          target.state !== 'drinking'
        ) {
          target.state = 'idle';
        }
      }
    }
    return;
  }

  // Handle Live Sponsor Tap & Hold Action Buttons (including Context-Morphing Grapple, Crouch/Nap & Universal Hold-Attack Grab)
  if (action.type === 'playerAction') {
    const subAction = action.details?.actionId as string;
    const reqClientX = Number(action.details?.clientX);
    const reqClientY = Number(action.details?.clientY);
    const reqHeading = Number(action.details?.heading);
    if (
      subAction !== 'dash_light' &&
      Number.isFinite(reqClientX) &&
      Number.isFinite(reqClientY) &&
      !target.isEggStage &&
      Math.hypot(reqClientX - target.x, reqClientY - target.y) <= 3.0
    ) {
      target.x = Math.max(0.5, Math.min(GRID_SIZE - 0.5, reqClientX));
      target.y = Math.max(0.5, Math.min(GRID_SIZE - 0.5, reqClientY));
    }
    if (!target.isRotationLocked && Number.isFinite(reqHeading)) {
      target.heading = reqHeading;
      target.facing = Math.cos(reqHeading) >= 0 ? 1 : -1;
    }
    const heading = target.heading || 0;
    const currentStm = target.stamina ?? 100;
    const serverNow = Date.now();
    target.isLiveControlled = true;
    target.possessedByControllerId = normHandle;
    target.playerControlledUntil = Date.now() + 65000;
    target.lastControllerHeartbeatMs = Date.now();
    if (!target.actionCooldowns) target.actionCooldowns = {};

    if (subAction === 'charge_heavy_cancel') {
      (target as any).isChargingHeavyAttack = false;
      (target as any).heavyAttackCharge = 0;
      return;
    }

    // =========================================================================
    // EGG STAGE WRIGGLE SHELL MECHANIC (50%+ INCUBATION, STRENGTH + CUMULATIVE CHANCE)
    // =========================================================================
    if (subAction === 'wriggle_shell') {
      if (!target.isEggStage) {
        return;
      }
      if (
        target.actionCooldowns.wriggle &&
        target.actionCooldowns.wriggle > serverNow &&
        target.actionCooldowns.wriggle - serverNow < 5000
      ) {
        return;
      }
      const maxTicks = Math.max(1, target.eggMaxTicks || 3600);
      const remTicks = Math.max(0, target.eggIncubationTicks ?? 1800);
      const incPct = 1 - remTicks / maxTicks;
      if (incPct < 0.5) {
        pushCombatText(
          state,
          target,
          `🥚 SHELL TOO THICK (${Math.round(incPct * 100)}% / 50% NEEDED TO WRIGGLE)`,
          '#94a3b8',
          false
        );
        return;
      }
      target.actionCooldowns.wriggle = serverNow + 2200;
      target.lastWriggleMs = serverNow;
      const strengthFactor =
        (target.boneDensity || 1.1) * 0.4 +
        (target.strikePower || 1.1) * 0.4 +
        (target.muscleMass || 1.1) * 0.2;
      const attempts = target.eggWriggleAttempts || 0;
      const breakChance = Math.min(0.96, 0.22 * strengthFactor + attempts * 0.18);

      if (Math.random() < breakChance || remTicks <= 150) {
        target.isEggStage = false;
        target.growthStage = 'hatchling';
        target.tier = 'hatchling';
        target.eggIncubationTicks = 0;
        target.growthSurgeTimer = 85;
        target.state = 'roaring';
        target.vocalTimer = 45;
        target.nestCoopScore = Math.min(100, (target.nestCoopScore || 0) + 4);
        target.thought = `Shattered shell early with ${Math.round(strengthFactor * 100)}% genetic strength! Explore and report food/water to the Matriarch!`;

        const packNest = state.nests?.find(
          (n) => n.packId === target.packId || n.subspecies === target.subspecies
        );
        if (packNest) {
          if (!packNest.nestCreatedAtMs) packNest.nestCreatedAtMs = serverNow - 30000;
          const elapsedNestSec = Math.max(30, (serverNow - packNest.nestCreatedAtMs) / 1000);
          const maxAllowedExpByTime = Math.min(100, Math.max(4, Math.floor((elapsedNestSec / 600) * 100)));
          packNest.nestExp = Math.max(
            packNest.nestExp || 0,
            Math.min(100, Math.min((packNest.nestExp || 0) + 4, maxAllowedExpByTime))
          );
          if (packNest.nestExp >= 100 && elapsedNestSec >= 600) {
            target.extractionReady = true;
          }
        }
        pushCombatText(
          state,
          target,
          `🐣 SHELL SHATTERED EARLY! (+4% NEST EXP · ${Math.round(breakChance * 100)}% ROLL)`,
          '#34d399',
          true
        );
        callbacks.addLog(
          `🐣 ${target.name} wriggled free and shattered their ${target.subspecies} egg early!`,
          'success'
        );
        callbacks.playSound?.('egg', target.x, target.y);
      } else {
        target.eggWriggleAttempts = attempts + 1;
        target.eggIncubationTicks = Math.max(60, remTicks - 240);
        const nextChancePct = Math.min(
          96,
          Math.round((0.22 * strengthFactor + target.eggWriggleAttempts * 0.18) * 100)
        );
        pushCombatText(
          state,
          target,
          `🥚 SHELL CRACKED! (+18% CHANCE → ${nextChancePct}% NEXT WRIGGLE)`,
          '#fbbf24',
          false
        );
        callbacks.playSound?.('hit', target.x, target.y);
      }
      return;
    }

    // Block standard walking/combat actions while still inside the unhatched egg
    if (target.isEggStage) {
      pushCombatText(
        state,
        target,
        `🥚 INCUBATING IN SHELL — USE WRIGGLE SHELL AT 50% TO HATCH!`,
        '#fbbf24',
        false
      );
      return;
    }

    // =========================================================================
    // ROTATION LOCK (STRAFE & BACKWARD WALK + DRAG-PIVOT HEADING ADJUSTMENT)
    // =========================================================================
    if (subAction === 'rotation_lock_toggle') {
      const nextLocked =
        typeof action.details?.isRotationLocked === 'boolean'
          ? action.details.isRotationLocked
          : !Boolean(target.isRotationLocked);
      target.isRotationLocked = nextLocked;
      if (nextLocked) {
        target.lockedHeadingRad =
          typeof action.details?.lockedHeadingRad === 'number'
            ? action.details.lockedHeadingRad
            : target.heading || 0;
        target.heading = target.lockedHeadingRad;
        target.isPlayerRunning = false;
        target.runMomentum = 0;
        pushCombatText(
          state,
          target,
          `🛡️ ROTATION LOCKED (STRAFE & BACKWARD FOOTWORK ACTIVE)`,
          '#38bdf8',
          false
        );
      } else {
        pushCombatText(state, target, `🦖 FREE ROTATION RESTORED`, '#e2e8f0', false);
      }
      return;
    }

    // =========================================================================
    // MUD WALLOWING (THERMOREGULATION + ZERO SCENT MASKING + SHORELINE MUD CREATION)
    // =========================================================================
    if (subAction === 'mud_wallow') {
      const waterProx = detectDinoWaterProximity(target, state, 1.45);
      if (!waterProx.nearMudWallow) {
        pushCombatText(
          state,
          target,
          `🟫 MOVE NEAR WATER SHORELINE OR MUD TO WALLOW!`,
          '#fbbf24',
          false
        );
        return;
      }
      // Create mud on the shoreline dirt tile where the dinosaur wallows!
      const gx = Math.floor(target.x);
      const gy = Math.floor(target.y);
      const curTile = state.grid?.[gx]?.[gy];
      if (curTile && curTile.type !== 'WATER' && curTile.type !== 'REEF' && curTile.type !== 'ROCK') {
        if (!Array.isArray(curTile.subTileTypes)) {
          curTile.subTileTypes = [null, null, null, null];
        }
        if (!Array.isArray(curTile.subTileWear)) {
          curTile.subTileWear = [0, 0, 0, 0];
        }
        const subX = target.x - gx >= 0.5 ? 1 : 0;
        const subY = target.y - gy >= 0.5 ? 1 : 0;
        const subIdx = subY * 2 + subX;
        curTile.subTileTypes[subIdx] = 'MUD';
        curTile.subTileWear[subIdx] = 1.0;
        curTile.trampledTimer = 1800;
        curTile.mudTrenchDepth = Math.max(curTile.mudTrenchDepth || 0, 0.35);
      }
      target.mudCoatTimer = 1800; // 30 seconds at 60 FPS — 0% Scent!
      target.thermalLoad = Math.max(0, (target.thermalLoad || 35) - 25);
      if (target.homeostasis) {
        target.homeostasis.thermalLoad = Math.max(0, (target.homeostasis.thermalLoad || 35) - 25);
      }
      if (Array.isArray(state.scentMarks)) {
        state.scentMarks = state.scentMarks.filter(
          (s) => s.packId !== target.packId || Math.hypot(s.x - target.x, s.y - target.y) > 25
        );
      }
      for (const pred of state.dinos) {
        if (pred.packHuntTargetId === target.id) {
          pred.packHuntTargetId = undefined;
          pred.isPackHunting = false;
        }
        if (pred.activeHuntTarget?.id === target.id) {
          pred.activeHuntTarget = undefined;
        }
      }
      pushCombatText(
        state,
        target,
        `🟫 WALLOWED IN SHORELINE MUD! (0% SCENT — UNDETECTABLE BY SMELL FOR 30s)`,
        '#d97706',
        true
      );
      callbacks.playSound?.('splash', target.x, target.y);
      return;
    }

    if (subAction === 'charge_heavy_start') {
      if (
        target.grabTargetId ||
        (target.attackCooldown && target.attackCooldown > 10) ||
        (target.actionCooldowns.attack &&
          target.actionCooldowns.attack > serverNow &&
          target.actionCooldowns.attack - serverNow < 5000)
      ) {
        (target as any).isChargingHeavyAttack = false;
        (target as any).heavyAttackCharge = 0;
        return;
      }
      (target as any).isChargingHeavyAttack = true;
      (target as any).heavyAttackCharge = Math.max(0.18, (target as any).heavyAttackCharge || 0.18);
      pushCombatText(state, target, `⚡ CHARGING HEAVY LUNGE...`, '#fbbf24', false);
      return;
    }

    // =========================================================================
    // CROUCH (TAP = TOGGLE CROUCH / STANDING) & NAP (HOLD = LAY DOWN & NAP)
    // =========================================================================
    if (subAction === 'crouch_toggle' || subAction === 'posture_light') {
      if (
        target.actionCooldowns.crouch &&
        target.actionCooldowns.crouch > serverNow &&
        target.actionCooldowns.crouch - serverNow < 5000
      ) {
        return;
      }
      target.actionCooldowns.crouch = serverNow + 220;
      const explicitState = action.details?.forceCrouchState;
      const explicitFlyState = action.details?.forceFlyState;

      if (target.subspecies === 'Pterodactylus') {
        const flightCdUntil = Number((target as any).flightCooldownUntil || 0);
        if (serverNow < flightCdUntil && flightCdUntil - serverNow < 6000) {
          const remSec = Math.max(0.5, (flightCdUntil - serverNow) / 1000).toFixed(1);
          pushCombatText(state, target, `🦅 WING COOLDOWN (${remSec}s BEFORE NEXT TAKEOFF/LAND)`, '#fbbf24', false);
          return;
        }
        const isCurrentlyFlying = Boolean(
          (target as any).isFlying ?? (!target.isCrouchWalking && (target.flightAltitude || 0) > 6)
        );
        if (target.isNapping || target.state === 'sleeping') {
          target.isNapping = false;
          target.napDurationTicks = 0;
          target.sleepTimer = 0;
          (target as any).isFlying = false;
          target.isCrouchWalking = true;
          target.isLowerCoG = true;
          target.flightAltitude = 0;
          target.isPlayerRunning = false;
          target.runMomentum = 0;
          target.state = 'idle';
          pushCombatText(state, target, `🦅 WOKE UP (GROUNDED WALK)`, '#e2e8f0', false);
          return;
        }

        const wantToFly =
          typeof explicitFlyState === 'boolean'
            ? explicitFlyState
            : typeof explicitState === 'boolean'
              ? !explicitState
              : !isCurrentlyFlying;

        if (wantToFly) {
          if ((target.stamina ?? 100) < 12 || target.isExhausted) {
            (target as any).isFlying = false;
            target.isCrouchWalking = true;
            target.isLowerCoG = true;
            pushCombatText(state, target, `⚠️ NEED STAMINA TO TAKE OFF!`, '#f87171', false);
            return;
          }
          target.stamina = Math.max(0, (target.stamina ?? 100) - 10);
          (target as any).isFlying = true;
          (target as any).takeoffGraceUntil = serverNow + 2600;
          (target as any).flightCooldownUntil = serverNow + 2200;
          target.isCrouchWalking = false;
          target.isLowerCoG = false;
          const launchSpd = Math.max(0.025, Math.hypot(target.vx || 0, target.vy || 0));
          target.vx = Math.cos(target.heading || 0) * launchSpd;
          target.vy = Math.sin(target.heading || 0) * launchSpd;
          target.flightAltitude = Math.max(12, target.flightAltitude || 12);
          pushCombatText(state, target, `🦅 TAKING OFF! (KEEP MOVING TO STAY ALOFT)`, '#38bdf8', false);
        } else {
          (target as any).isFlying = false;
          (target as any).takeoffGraceUntil = 0;
          (target as any).flightCooldownUntil = serverNow + 2200;
          target.isCrouchWalking = true;
          target.isLowerCoG = true;
          target.isPlayerRunning = false;
          target.runMomentum = 0;
          pushCombatText(state, target, `🦅 LANDING — WALKING ON GROUND`, '#e2e8f0', false);
        }
        return;
      }

      if (target.isNapping || target.state === 'sleeping') {
        // Waking from nap via Crouch tap transitions cleanly to standing
        target.isNapping = false;
        target.napDurationTicks = 0;
        target.sleepTimer = 0;
        target.isCrouchWalking = false;
        target.isLowerCoG = false;
        target.isPlayerRunning = false;
        target.runMomentum = 0;
        target.state = 'idle';
        pushCombatText(state, target, `🦖 STANDING STANCE (WOKE FROM NAP)`, '#e2e8f0', false);
      } else {
        target.isCrouchWalking =
          typeof explicitState === 'boolean' ? explicitState : !Boolean(target.isCrouchWalking);
        target.isLowerCoG = Boolean(target.isCrouchWalking);
        if (target.isCrouchWalking) {
          target.isPlayerRunning = false;
          target.runMomentum = 0;
        }
        pushCombatText(
          state,
          target,
          target.isCrouchWalking ? `🦎 CROUCH STANCE (+25% BRACE & STEALTH)` : `🦖 STANDING STANCE (FULL STRIDE)`,
          target.isCrouchWalking ? '#38bdf8' : '#e2e8f0',
          false
        );
      }
      return;
    }

    if (subAction === 'nap_start') {
      const requestedNap =
        typeof action.details?.forceNapState === 'boolean'
          ? action.details.forceNapState
          : !(target.isNapping || target.state === 'sleeping');
      if (!requestedNap) {
        target.isNapping = false;
        target.napDurationTicks = 0;
        target.sleepTimer = 0;
        target.isCrouchWalking = false;
        target.isLowerCoG = false;
        target.state = 'idle';
        pushCombatText(state, target, `🦖 WOKE UP FROM NAP`, '#e2e8f0', false);
        return;
      }
      const recentlyInCombat =
        target.lastCombatTime !== undefined && (serverNow || Date.now()) - target.lastCombatTime < 3000;
      if (recentlyInCombat) {
        pushCombatText(state, target, `⚔️ CANNOT NAP WHILE IN COMBAT!`, '#f87171', false);
        return;
      }
      const napTileType = state.grid?.[Math.floor(target.x)]?.[Math.floor(target.y)]?.type;
      const canSleepInWater =
        target.subspecies === 'Plesiosaurus' ||
        target.subspecies === 'Spinosaurus' ||
        target.species === 'piscivore';
      if ((napTileType === 'WATER' || napTileType === 'REEF') && !canSleepInWater) {
        pushCombatText(state, target, `🌊 CANNOT NAP WHILE SWIMMING IN DEEP WATER!`, '#38bdf8', false);
        return;
      }
      target.actionCooldowns.crouch = serverNow + 600;
      target.timeOutOfCombat = Math.max(target.timeOutOfCombat ?? 600, 600);
      (target as any).lastNapStartedMs = serverNow || Date.now();
      target.isNapping = true;
      target.napDurationTicks = Math.max(1, target.napDurationTicks || 1);
      if (target.bleedStacks && target.bleedStacks > 0 && (!target.bleedTimer || target.bleedTimer <= 0)) {
        target.bleedTimer = 180;
      }
      target.isCrouchWalking = false;
      target.isLowerCoG = false;
      target.isPlayerRunning = false;
      target.runMomentum = 0;
      target.playerInputVx = 0;
      target.playerInputVy = 0;
      (target as any).dashBoostTimer = 0;
      (target as any).isChargingHeavyAttack = false;
      (target as any).heavyAttackCharge = 0;
      target.vx = 0;
      target.vy = 0;
      target.angularVelocity = 0;
      target.state = 'sleeping';
      pushCombatText(
        state,
        target,
        target.anatomicalDamage?.limbFractured
          ? `🛌 NAPPING — KNITTING BROKEN BONES & CLOTTING BLEED`
          : `🛌 NAPPING — RAMPING HEALTH, STAMINA & BLEED RECOVERY`,
        '#34d399',
        true
      );
      return;
    }

    // Any other active combat/dash action wakes the dinosaur into full standing stance if napping
    if (target.isNapping || target.state === 'sleeping') {
      target.isNapping = false;
      target.napDurationTicks = 0;
      target.sleepTimer = 0;
      target.isCrouchWalking = false;
      target.isLowerCoG = false;
      target.state = 'idle';
    }

    // =========================================================================
    // GRAPPLE MORPH ACTIONS: SHAKE (Stage 2), RIP (Stage 3), RELEASE
    // =========================================================================
    if (subAction === 'grapple_shake') {
      if (
        target.actionCooldowns.grapple_shake &&
        target.actionCooldowns.grapple_shake > serverNow &&
        target.actionCooldowns.grapple_shake - serverNow < 5000
      ) {
        return;
      }
      if (currentStm < 10) {
        pushCombatText(state, target, `⚠️ STAMINA TOO LOW FOR NECK SHAKE!`, '#f59e0b', false);
        return;
      }
      target.actionCooldowns.grapple_shake = serverNow + 750;
      const heldPrey = state.dinos.find((d) => d.id === target.grabTargetId && d.health > 0);
      if (heldPrey) {
        const res = CombatEngine.executeGrappleShake(target, heldPrey);
        if (hasAncientSkill(target, 'combat_serrated_evisceration')) {
          advanceAncientSkillObjective(state, target, 'combat_serrated_evisceration', 1, (txt, col) =>
            pushCombatText(state, target, txt, col, true)
          );
        }
        pushCombatText(
          state,
          heldPrey,
          res.traumaTriggered
            ? `🩸 ${res.traumaTriggered}`
            : `🦷 NECK SHAKE x${res.shakeCount}`,
          '#f43f5e',
          true
        );
        if (heldPrey.health <= 0) {
          target.kills = (target.kills || 0) + 1;
          target.dnaShardsHarvested = (target.dnaShardsHarvested || 0) + 2;
          triggerExplosiveDigestionGrowth(target, state, callbacks, 65, 2.4, true);
          processDinoDeath(heldPrey, state, { addLog: callbacks.addLog, playSound: callbacks.playSound || (() => {}) }, target.name, `violent neck shake from ${target.name}`);
        }
        callbacks.playSound?.('hit', heldPrey.x, heldPrey.y);
      } else {
        target.grabTargetId = undefined;
      }
      return;
    }

    if (subAction === 'grapple_rip') {
      if (
        target.actionCooldowns.grapple_rip &&
        target.actionCooldowns.grapple_rip > serverNow &&
        target.actionCooldowns.grapple_rip - serverNow < 5000
      ) {
        return;
      }
      if (currentStm < 14) {
        pushCombatText(state, target, `⚠️ STAMINA TOO LOW FOR FLESH RIP!`, '#f59e0b', false);
        return;
      }
      target.actionCooldowns.grapple_rip = serverNow + 2200;
      const heldPrey = state.dinos.find((d) => d.id === target.grabTargetId && d.health > 0);
      if (heldPrey) {
        const res = CombatEngine.executeGrappleRip(target, heldPrey);
        if (hasAncientSkill(target, 'combat_serrated_evisceration')) {
          advanceAncientSkillObjective(state, target, 'combat_serrated_evisceration', 1, (txt, col) =>
            pushCombatText(state, target, txt, col, true)
          );
        }
        pushCombatText(
          state,
          heldPrey,
          `🥩 TISSUE RIP! (+${res.bleed} BLEED · +1 DNA SHARD)`,
          '#ef4444',
          true
        );
        if (heldPrey.health <= 0) {
          target.kills = (target.kills || 0) + 1;
          target.dnaShardsHarvested = (target.dnaShardsHarvested || 0) + 2;
          triggerExplosiveDigestionGrowth(target, state, callbacks, 75, 2.6, true);
          processDinoDeath(heldPrey, state, { addLog: callbacks.addLog, playSound: callbacks.playSound || (() => {}) }, target.name, `flesh rip from ${target.name}`);
        }
        callbacks.playSound?.('eat', target.x, target.y);
      } else {
        target.grabTargetId = undefined;
      }
      return;
    }

    if (subAction === 'grapple_release') {
      target.actionCooldowns.grapple_release = serverNow + 500;
      const heldPrey = state.dinos.find((d) => d.id === target.grabTargetId);
      if (heldPrey) heldPrey.grabbedById = undefined;
      target.grabTargetId = undefined;
      target.grappleStage = undefined;
      target.grappleShakeCount = 0;
      pushCombatText(state, target, `RELEASED JAW LOCK`, '#94a3b8', false);
      return;
    }

    if (subAction === 'attack_light') {
      if (
        target.actionCooldowns.attack &&
        target.actionCooldowns.attack > serverNow &&
        target.actionCooldowns.attack - serverNow < 5000
      ) {
        return;
      }
      if (currentStm < 6) {
        pushCombatText(state, target, `⚠️ STAMINA TOO LOW TO STRIKE! (NAP TO RECOVER)`, '#f59e0b', false);
        return;
      }
      // TAP ATTACK: Fast Strike / Bite ONLY (NEVER initiates a grab!)
      target.attackCooldown = 20;
      target.actionCooldowns.attack = serverNow + 350;
      target.state = 'attacking';
      (target as any).isChargingHeavyAttack = false;
      (target as any).heavyAttackCharge = 0;
      target.stamina = Math.max(0, currentStm - 6);

      const curSpeed = Math.hypot(target.vx || 0, target.vy || 0);
      const attackOrigin = CombatEngine.getAttackOriginWorldPosition(target);
      const attackProfile = attackOrigin.profile;
      const hasNeckReach = hasAncientSkill(target, 'combat_neck_reach');
      const reach = 1.0 + (hasNeckReach ? 0.65 : 0); // Strictly within 1 ground tile (or +0.65 for Plesiosaurus 40-vertebrae neck dart!)
      let hitSomething = false;

      const dinoHeading =
        typeof target.heading === 'number' && !Number.isNaN(target.heading)
          ? target.heading
          : target.facing === -1
            ? Math.PI
            : 0;
      const baseBackAngle = Math.atan2(Math.sin(dinoHeading + Math.PI), Math.cos(dinoHeading + Math.PI));
      const rawSideInput =
        typeof action.details?.joyScreenDx === 'number' && Number.isFinite(action.details.joyScreenDx)
          ? Math.max(-1, Math.min(1, action.details.joyScreenDx))
          : (() => {
              const pVx = Number(action.details?.joyVx ?? target.playerInputVx ?? 0);
              const pVy = Number(action.details?.joyVy ?? target.playerInputVy ?? 0);
              const pMag = Math.hypot(pVx, pVy);
              if (pMag < 0.05) return 0;
              return Math.max(
                -1,
                Math.min(1, (-Math.sin(dinoHeading) * pVx + Math.cos(dinoHeading) * pVy) / pMag)
              );
            })();
      const tailSteeredAngle = Math.atan2(
        Math.sin(baseBackAngle - rawSideInput * (Math.PI * 0.52)),
        Math.cos(baseBackAngle - rawSideInput * (Math.PI * 0.52))
      );
      const attackFacingAngle =
        attackProfile.boneType === 'tail' ? tailSteeredAngle : dinoHeading;
      const hasRevolvingThagomizer =
        attackProfile.boneType === 'tail' && hasAncientSkill(target, 'combat_revolving_thagomizer');
      const hasHeadCleave =
        attackProfile.boneType === 'head' && hasAncientSkill(target, 'combat_head_cleave');
      const attackConeFov =
        (attackProfile.boneType === 'tail' ? Math.PI * 0.72 : Math.PI * 0.66) *
        (hasRevolvingThagomizer ? 1.65 : hasHeadCleave ? 1.55 : 1.0);
      target.attackAimAngle = attackFacingAngle;
      target.lastAttackCone = {
        originX: attackOrigin.x,
        originY: attackOrigin.y,
        angle: attackFacingAngle,
        fovRad: attackConeFov,
        reachTiles: reach,
        boneType: attackProfile.boneType,
        isHeavy: false,
        startedAt: serverNow,
        expiresAt: serverNow + 480,
      };

      const isInAttackDirection = (tx: number, ty: number) => {
        const dx = tx - attackOrigin.x;
        const dy = ty - attackOrigin.y;
        if (Math.hypot(dx, dy) < 0.12) return true;
        const angleTo = Math.atan2(dy, dx);
        const diff = Math.atan2(Math.sin(angleTo - attackFacingAngle), Math.cos(angleTo - attackFacingAngle));
        return Math.abs(diff) <= attackConeFov * 0.55;
      };

      const getDistFromAttackBone = (tx: number, ty: number, defenderSize = 0.7) => {
        const defenderRadius = Math.min(0.28, defenderSize * 0.25);
        const boneDist = Math.max(0, Math.hypot(tx - attackOrigin.x, ty - attackOrigin.y) - defenderRadius);
        const bodyEdgeDist = Math.max(
          0,
          Math.hypot(tx - target.x, ty - target.y) - ((target.size || 0.7) * 0.25 + defenderRadius)
        );
        return Math.min(boneDist, bodyEdgeDist);
      };

      const attackerIsAirborne = target.subspecies === 'Pterodactylus' && (target.flightAltitude || 0) > 4;
      const attackerIsHighFlying = target.subspecies === 'Pterodactylus' && (target.flightAltitude || 0) > 18;
      const canHitTargetAtAltitude = (other: Dino) => {
        const otherIsAirborne = other.subspecies === 'Pterodactylus' && (other.flightAltitude || 0) > 4;
        const otherIsHighFlying = other.subspecies === 'Pterodactylus' && (other.flightAltitude || 0) > 18;
        // High-flying flyers can only hit other airborne flyers
        if (attackerIsHighFlying && !otherIsAirborne) return false;
        // Grounded units cannot hit high-flying flyers (can only hit low-flying <= 18 or grounded)
        if (!attackerIsAirborne && otherIsHighFlying) return false;
        return true;
      };

      // Exclude group mates and check strictly in the facing direction of the attack!
      const candidates = state.dinos
        .filter(
          (other) =>
            other.id !== target.id &&
            other.health > 0 &&
            !other.dead &&
            !areDinosInSameGroup(target, other) &&
            canHitTargetAtAltitude(other) &&
            isInAttackDirection(other.x, other.y)
        )
        .sort(
          (a, b) =>
            getDistFromAttackBone(a.x, a.y, a.size || 0.7) -
            getDistFromAttackBone(b.x, b.y, b.size || 0.7)
        );

      for (const other of candidates) {
        if (getDistFromAttackBone(other.x, other.y, other.size || 0.7) <= reach) {
          const nowMs = Date.now();
          const lagBuffer = (state as any)._lagHistoryBuffer;
          const clientActionMs =
            typeof (action.details as any)?.clientTimeMs === 'number'
              ? Number((action.details as any).clientTimeMs)
              : nowMs;
          const historicalPose =
            lagBuffer && typeof lagBuffer.samplePoseAt === 'function'
              ? lagBuffer.samplePoseAt(other.id, clientActionMs, nowMs)
              : null;
          const hitRes = CombatEngine.resolveHit(target, other, target.damage || 22, {
            allowGrab: false,
            isHeavyChargeImpact: false,
            impactVelocity: curSpeed,
            defenderHistoricalPose: historicalPose,
          });
          other.health = hitRes.defenderRemainingHp;
          other.lastDamageTaken = hitRes.damage;
          other.timeOutOfCombat = 0;
          other.lastCombatTime = nowMs;
          other.lastAttacker = {
            id: target.id,
            name: target.name,
            subspecies: target.subspecies,
            species: target.species,
            time: nowMs,
          };
          const impactFeedback = {
            atMs: nowMs,
            attackerId: target.id,
            defenderId: other.id,
            damage: hitRes.damage,
            isCrit: Boolean(hitRes.isCritical),
            skeletalZone: hitRes.skeletalZone || 'torso',
            impactPoint3D: hitRes.impactPoint3D || { x: other.x, y: 1.0, z: other.y },
            hitStopMs: hitRes.hitStopMs || 38,
            cameraShake: hitRes.cameraShake || 0.28,
          };
          (other as any).lastHitFeedback = impactFeedback;
          (target as any).lastHitFeedback = impactFeedback;
          target.timeOutOfCombat = 0;
          target.lastCombatTime = nowMs;
          if (other.isNapping || other.state === 'sleeping') {
            other.isNapping = false;
            other.napDurationTicks = 0;
            other.sleepTimer = 0;
            other.isCrouchWalking = false;
            other.isLowerCoG = false;
            other.state = 'walking';
          }
          hitSomething = true;

          const zoneLabel = hitRes.anatomicalZoneHit ? ` → ${hitRes.anatomicalZoneHit.toUpperCase()}` : '';
          pushCombatText(
            state,
            other,
            hitRes.anatomicalTraumaTriggered
              ? `🦴 ${hitRes.anatomicalTraumaTriggered} (${attackProfile.lightAttackTitle})`
              : `${attackProfile.floatingIcon} ${attackProfile.lightAttackTitle}${zoneLabel}`,
            hitRes.anatomicalTraumaTriggered ? '#f59e0b' : '#f43f5e',
            hitRes.isCritical || Boolean(hitRes.anatomicalTraumaTriggered)
          );
          if (other.packId !== target.packId) {
            const packMat = state.dinos.find((d) => d.packId === target.packId && d.isMatriarch && d.health > 0);
            const nestPt = target.homeNest || state.nests?.find((n) => n.packId === target.packId);
            const distToNestOrMat = Math.min(
              nestPt ? Math.hypot(other.x - nestPt.x, other.y - nestPt.y) : 999,
              packMat ? Math.hypot(other.x - packMat.x, other.y - packMat.y) : 999
            );
            if (distToNestOrMat <= 22) {
              (target as any).nestDefendCount = ((target as any).nestDefendCount || 0) + 1;
              target.nestCoopScore = Math.min(100, (target.nestCoopScore || 0) + 5);
              pushCombatText(state, target, `🛡️ DEFENDED NEST! (+5% NEST EXP)`, '#38bdf8', true);
              if (hasAncientSkill(target, 'nest_ancestral_imprint')) {
                advanceAncientSkillObjective(state, target, 'nest_ancestral_imprint', 1, (txt, col) =>
                  pushCombatText(state, target, txt, col, true)
                );
              }
            }
          }
          if (hasRevolvingThagomizer) {
            advanceAncientSkillObjective(state, target, 'combat_revolving_thagomizer', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (hasHeadCleave) {
            advanceAncientSkillObjective(state, target, 'combat_head_cleave', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (hasNeckReach) {
            advanceAncientSkillObjective(state, target, 'combat_neck_reach', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (hasAncientSkill(target, 'combat_horn_organ_gore')) {
            advanceAncientSkillObjective(state, target, 'combat_horn_organ_gore', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (hasAncientSkill(target, 'combat_serrated_evisceration')) {
            advanceAncientSkillObjective(state, target, 'combat_serrated_evisceration', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (hasAncientSkill(target, 'combat_unstoppable_juggernaut') && curSpeed > 0.08) {
            advanceAncientSkillObjective(state, target, 'combat_unstoppable_juggernaut', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (
            hasAncientSkill(target, 'combat_sky_abyss_ambush') &&
            (attackerIsAirborne || Boolean((target as any).isSwimming || (target as any).inWater) || (target.ambushCharge || 0) >= 0.45)
          ) {
            advanceAncientSkillObjective(state, target, 'combat_sky_abyss_ambush', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (hasAncientSkill(target, 'evo_titan_osteoderms')) {
            advanceAncientSkillObjective(state, target, 'evo_titan_osteoderms', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (other.health <= 0) {
            target.kills = (target.kills || 0) + 1;
            target.dnaShardsHarvested = (target.dnaShardsHarvested || 0) + 2;
            triggerExplosiveDigestionGrowth(target, state, callbacks, 60, 2.2, true);
            processDinoDeath(other, state, { addLog: callbacks.addLog, playSound: callbacks.playSound || (() => {}) }, target.name, `${attackProfile.lightAttackTitle} from ${target.name}`);
          }
          if (!hasRevolvingThagomizer && !hasHeadCleave) {
            break;
          }
        }
      }

      // Check critters within 1 ground tile in the facing direction of active attack bone if no dinosaur was hit (and not high-flying)
      if (!hitSomething && !attackerIsHighFlying && state.critters) {
        for (let ci = state.critters.length - 1; ci >= 0; ci--) {
          const c = state.critters[ci];
          if (c.health > 0 && isInAttackDirection(c.x, c.y) && getDistFromAttackBone(c.x, c.y, 0.35) <= reach) {
            executeCombatStrike(target, c, state, { addLog: callbacks.addLog, playSound: callbacks.playSound || (() => {}) }, undefined, {
              allowGrab: false,
              isHeavyChargeImpact: false,
              impactVelocity: curSpeed,
            });
            hitSomething = true;
            break;
          }
        }
      }

      // Allow combat attacks on trees and vegetation to damage and destroy them depending on attack damage
      if (!hitSomething && !attackerIsHighFlying && Array.isArray(state.trees)) {
        const baseDmg = Math.max(18, Number(target.damage) || Number(target.strikePower || 1.1) * 26);
        const tierMult =
          target.tier === 'hatchling'
            ? 0.45
            : target.tier === 'juvenile'
              ? 0.80
              : target.tier === 'sub-adult'
                ? 1.15
                : target.tier === 'adult'
                  ? 1.65
                  : target.tier === 'elder'
                    ? 2.25
                    : 2.85;
        const sizeMult = Math.max(0.5, Number(target.size) || 0.75);
        const structDamage = Math.round(baseDmg * tierMult * sizeMult * 2.1);

        let felledTrees = 0;
        let clearedFlora = 0;
        let damagedTreePct = -1;

        for (let ti = 0; ti < state.trees.length; ti++) {
          const tr = state.trees[ti];
          if (!tr || tr.isBroken) continue;
          const dx = tr.x - target.x;
          const dy = tr.y - target.y;
          if (Math.abs(dx) > reach + 0.85 || Math.abs(dy) > reach + 0.85) continue;
          if (!isInAttackDirection(tr.x, tr.y)) continue;
          const trDist = Math.min(
            Math.hypot(tr.x - attackOrigin.x, tr.y - attackOrigin.y),
            Math.hypot(dx, dy)
          );
          if (trDist > reach + 0.65) continue;

          const stats = PhysicsEngine.getTreeStructuralStats(tr);
          tr.rustleTimer = 24;
          tr.rustleAmount = 1.05;

          if (!stats.isSolidTrunk || target.isCrouchWalking || target.isLowerCoG) {
            // Smaller vegetation (grass, flowers, shrubs, ferns, saplings) or attacks while crouching flatten instead of breaking so they recover!
            tr.isTrampled = true;
            tr.trampleTimer = Math.max(tr.trampleTimer || 0, 320);
            tr.lastTrampleMs = Date.now();
            continue;
          }

          tr.health = Math.max(0, (tr.health ?? stats.maxHealth) - structDamage);

          if (tr.health <= 0) {
            tr.isBroken = true;
            tr.fallAngle = Math.atan2(dy, dx);
            tr.brokenAt = Date.now();
            felledTrees++;
          } else {
            damagedTreePct = Math.round((tr.health / Math.max(1, stats.maxHealth)) * 100);
          }

          if (felledTrees + clearedFlora >= 3) break;
        }

        if (felledTrees > 0 || clearedFlora > 0 || damagedTreePct >= 0) {
          hitSomething = true;
          const msg =
            felledTrees > 0
              ? `🪵 FELLED TREE! (-${structDamage} DMG)`
              : damagedTreePct >= 0
                ? `🪵 STRUCK TREE (-${structDamage} DMG | ${damagedTreePct}% HP)`
                : `🌿 DESTROYED VEGETATION! (-${structDamage} DMG)`;
          pushCombatText(state, target, msg, felledTrees > 0 ? '#f59e0b' : '#34d399', felledTrees > 0);
        }
      }

      if (!hitSomething) {
        const nearbyGroupMate = state.dinos.find(
          (other) =>
            other.id !== target.id &&
            other.health > 0 &&
            !other.dead &&
            areDinosInSameGroup(target, other) &&
            isInAttackDirection(other.x, other.y) &&
            getDistFromAttackBone(other.x, other.y, other.size || 0.7) <= reach
        );
        pushCombatText(
          state,
          target,
          attackerIsHighFlying
            ? `🦅 FLYING TOO HIGH TO HIT GROUND UNITS! (FLY LOW OR LAND)`
            : nearbyGroupMate
              ? `🛡️ SAME GROUP — NO FRIENDLY FIRE (${nearbyGroupMate.name})`
              : `${attackProfile.floatingIcon} ${attackProfile.lightAttackTitle} (1 TILE RANGE)`,
          nearbyGroupMate ? '#38bdf8' : '#f87171',
          false
        );
      }
      callbacks.playSound?.('hit', attackOrigin.x, attackOrigin.y);
    } else if (subAction === 'attack_heavy') {
      // HEAVY CHARGED BONE ATTACK / GRAB:
      // 1. Prioritize impacting any live dinosaur within 1 ground tile in the facing direction of the active attack bone (Head or Tail)!
      // 2. Only if no live dinosaur is within 1 tile in the attack direction, grab/drop food source with the Head Bone!
      const wasChargingHeavy = Boolean((target as any).isChargingHeavyAttack || action.details?.heavyAttackCharge !== undefined);
      const rawChargeRatio = Number(action.details?.heavyAttackCharge ?? (target as any).heavyAttackCharge ?? 0.75);
      const chargeRatio = Math.max(0.25, Math.min(1.0, Number.isFinite(rawChargeRatio) ? rawChargeRatio : 0.75));
      (target as any).isChargingHeavyAttack = false;
      (target as any).heavyAttackCharge = 0;

      // Enforce attack cooldown so heavy attack can never spam or double-fire after auto-impact!
      if (
        target.actionCooldowns.attack &&
        target.actionCooldowns.attack > serverNow &&
        target.actionCooldowns.attack - serverNow < 5000
      ) {
        return;
      }

      // If already grappling a live target when releasing heavy attack, do not overwrite or drop the existing grab!
      if (target.grabTargetId) {
        const alreadyHeld = state.dinos.find((d) => d.id === target.grabTargetId && d.health > 0 && !d.dead);
        if (alreadyHeld) {
          return;
        }
      }

      const attackOrigin = CombatEngine.getAttackOriginWorldPosition(target);
      const attackProfile = attackOrigin.profile;
      const hasNeckReach = hasAncientSkill(target, 'combat_neck_reach');
      const hasRevolvingThagomizer =
        attackProfile.boneType === 'tail' && hasAncientSkill(target, 'combat_revolving_thagomizer');
      const hasHeadCleave =
        attackProfile.boneType === 'head' && hasAncientSkill(target, 'combat_head_cleave');
      const hasCataclysmicOvercharge =
        hasAncientSkill(target, 'combat_cataclysmic_overcharge') && chargeRatio >= 0.85;
      const baseReach = (hasCataclysmicOvercharge ? 1.8 : 1.0) + (hasNeckReach ? 0.65 : 0);

      const dinoHeading =
        typeof target.heading === 'number' && !Number.isNaN(target.heading)
          ? target.heading
          : target.facing === -1
            ? Math.PI
            : 0;
      const baseBackAngle = Math.atan2(Math.sin(dinoHeading + Math.PI), Math.cos(dinoHeading + Math.PI));
      const rawSideInput =
        typeof action.details?.joyScreenDx === 'number' && Number.isFinite(action.details.joyScreenDx)
          ? Math.max(-1, Math.min(1, action.details.joyScreenDx))
          : (() => {
              const pVx = Number(action.details?.joyVx ?? target.playerInputVx ?? 0);
              const pVy = Number(action.details?.joyVy ?? target.playerInputVy ?? 0);
              const pMag = Math.hypot(pVx, pVy);
              if (pMag < 0.05) return 0;
              return Math.max(
                -1,
                Math.min(1, (-Math.sin(dinoHeading) * pVx + Math.cos(dinoHeading) * pVy) / pMag)
              );
            })();
      const tailSteeredAngle = Math.atan2(
        Math.sin(baseBackAngle - rawSideInput * (Math.PI * 0.52)),
        Math.cos(baseBackAngle - rawSideInput * (Math.PI * 0.52))
      );
      const attackFacingAngle =
        attackProfile.boneType === 'tail' ? tailSteeredAngle : dinoHeading;
      const attackConeFov =
        (attackProfile.boneType === 'tail' ? Math.PI * 0.80 : Math.PI * 0.72) *
        (hasRevolvingThagomizer || hasCataclysmicOvercharge ? 1.65 : hasHeadCleave ? 1.55 : 1.0);
      target.attackAimAngle = attackFacingAngle;
      target.lastAttackCone = {
        originX: attackOrigin.x,
        originY: attackOrigin.y,
        angle: attackFacingAngle,
        fovRad: attackConeFov,
        reachTiles: baseReach,
        boneType: attackProfile.boneType,
        isHeavy: true,
        startedAt: serverNow,
        expiresAt: serverNow + 680,
      };

      const isInAttackDirection = (tx: number, ty: number) => {
        if (hasCataclysmicOvercharge) return true;
        const dx = tx - attackOrigin.x;
        const dy = ty - attackOrigin.y;
        if (Math.hypot(dx, dy) < 0.12) return true;
        const angleTo = Math.atan2(dy, dx);
        const diff = Math.atan2(Math.sin(angleTo - attackFacingAngle), Math.cos(angleTo - attackFacingAngle));
        return Math.abs(diff) <= attackConeFov * 0.55;
      };

      const getDistFromAttackBone = (tx: number, ty: number, defenderSize = 0.7) => {
        const defenderRadius = Math.min(0.28, defenderSize * 0.25);
        const boneDist = Math.max(0, Math.hypot(tx - attackOrigin.x, ty - attackOrigin.y) - defenderRadius);
        const bodyEdgeDist = Math.max(
          0,
          Math.hypot(tx - target.x, ty - target.y) - ((target.size || 0.7) * 0.25 + defenderRadius)
        );
        return Math.min(boneDist, bodyEdgeDist);
      };

      const attackerIsAirborne = target.subspecies === 'Pterodactylus' && (target.flightAltitude || 0) > 4;
      const attackerIsHighFlying = target.subspecies === 'Pterodactylus' && (target.flightAltitude || 0) > 18;
      const canHitTargetAtAltitude = (other: Dino) => {
        const otherIsAirborne = other.subspecies === 'Pterodactylus' && (other.flightAltitude || 0) > 4;
        const otherIsHighFlying = other.subspecies === 'Pterodactylus' && (other.flightAltitude || 0) > 18;
        if (attackerIsHighFlying && !otherIsAirborne) return false;
        if (!attackerIsAirborne && otherIsHighFlying) return false;
        return true;
      };

      // Exclude group mates and check strictly in the facing direction of the attack!
      const liveCandidates = state.dinos
        .filter(
          (other) =>
            other.id !== target.id &&
            other.health > 0 &&
            !other.dead &&
            !areDinosInSameGroup(target, other) &&
            canHitTargetAtAltitude(other) &&
            isInAttackDirection(other.x, other.y)
        )
        .sort(
          (a, b) =>
            getDistFromAttackBone(a.x, a.y, a.size || 0.7) -
            getDistFromAttackBone(b.x, b.y, b.size || 0.7)
        );

      const nearestLiveTarget = liveCandidates.find(
        (other) => getDistFromAttackBone(other.x, other.y, other.size || 0.7) <= baseReach
      );
      const nearestLiveCritter = !nearestLiveTarget && !attackerIsHighFlying && state.critters
        ? state.critters.find((c) => c.health > 0 && isInAttackDirection(c.x, c.y) && getDistFromAttackBone(c.x, c.y, c.size || 0.35) <= baseReach)
        : undefined;

      if (!nearestLiveTarget && !nearestLiveCritter && !wasChargingHeavy) {
        const grabbedOrDroppedFood = executeFoodGrabOrDrop(target, state, viewerTag, callbacks);
        if (grabbedOrDroppedFood) {
          target.actionCooldowns.attack = serverNow + 700;
          return;
        }
      }

      if (!wasChargingHeavy && currentStm < 10) {
        pushCombatText(state, target, `⚠️ STAMINA TOO LOW FOR HEAVY ATTACK!`, '#f59e0b', false);
        return;
      }

      target.attackCooldown = 70;
      target.actionCooldowns.attack = serverNow + 1800;
      target.state = 'attacking';
      const hasSkyAbyssAmbush =
        hasAncientSkill(target, 'combat_sky_abyss_ambush') &&
        (attackerIsAirborne || Boolean((target as any).isSwimming || (target as any).inWater) || (target.ambushCharge || 0) >= 0.45);
      if (!hasSkyAbyssAmbush) {
        target.stamina = Math.max(0, currentStm - (wasChargingHeavy ? Math.min(currentStm, 6) : 10));
      }
      const curVelocity = Math.hypot(target.vx || 0, target.vy || 0);
      const refreshedOrigin = CombatEngine.getAttackOriginWorldPosition(target);

      if (!state.shockwaves) state.shockwaves = [];
      state.shockwaves.push({
        id: generateId(),
        x: refreshedOrigin.x,
        y: refreshedOrigin.y,
        r: 0.25,
        maxR: hasCataclysmicOvercharge ? 1.85 : hasRevolvingThagomizer ? 1.45 : 1.0,
        color: hasCataclysmicOvercharge ? 'rgba(192, 132, 252, 0.95)' : 'rgba(244, 63, 94, 0.9)',
      });
      if (hasCataclysmicOvercharge) {
        advanceAncientSkillObjective(state, target, 'combat_cataclysmic_overcharge', 1, (txt, col) =>
          pushCombatText(state, target, txt, col, true)
        );
      }

      let hits = 0;
      let lockedTargetName = '';
      for (const other of liveCandidates) {
        const postLungeDist = Math.min(
          Math.max(0, Math.hypot(other.x - refreshedOrigin.x, other.y - refreshedOrigin.y) - (other.size || 0.7) * 0.25),
          getDistFromAttackBone(other.x, other.y, other.size || 0.7)
        );
        if (postLungeDist <= baseReach) {
          const subLower = (target.subspecies || '').toLowerCase();
          const isNonGrapplerHead = target.species === 'herbivore' || subLower.includes('carno');
          const canGrabWithHead = attackProfile.boneType === 'head' && !isNonGrapplerHead && hits === 0;
          const overchargeDmgMult = hasCataclysmicOvercharge ? 1.35 : 1.0;
          const nowMs = Date.now();
          const lagBuffer = (state as any)._lagHistoryBuffer;
          const clientActionMs =
            typeof (action.details as any)?.clientTimeMs === 'number'
              ? Number((action.details as any).clientTimeMs)
              : nowMs;
          const historicalPose =
            lagBuffer && typeof lagBuffer.samplePoseAt === 'function'
              ? lagBuffer.samplePoseAt(other.id, clientActionMs, nowMs)
              : null;
          const hitRes = CombatEngine.resolveHit(
            target,
            other,
            (target.damage || 24) * (1.25 + chargeRatio * 0.55) * overchargeDmgMult,
            {
              allowGrab: canGrabWithHead,
              isHeavyChargeImpact: true,
              chargeRatio,
              impactVelocity: curVelocity,
              defenderHistoricalPose: historicalPose,
            }
          );
          other.health = hitRes.defenderRemainingHp;
          other.lastDamageTaken = hitRes.damage;
          other.timeOutOfCombat = 0;
          other.lastCombatTime = nowMs;
          other.lastAttacker = {
            id: target.id,
            name: target.name,
            subspecies: target.subspecies,
            species: target.species,
            time: nowMs,
          };
          const impactFeedback = {
            atMs: nowMs,
            attackerId: target.id,
            defenderId: other.id,
            damage: hitRes.damage,
            isCrit: Boolean(hitRes.isCritical),
            skeletalZone: hitRes.skeletalZone || 'torso',
            impactPoint3D: hitRes.impactPoint3D || { x: other.x, y: 1.0, z: other.y },
            hitStopMs: hitRes.hitStopMs || 68,
            cameraShake: hitRes.cameraShake || 0.58,
          };
          (other as any).lastHitFeedback = impactFeedback;
          (target as any).lastHitFeedback = impactFeedback;
          target.timeOutOfCombat = 0;
          target.lastCombatTime = nowMs;
          if (other.isNapping || other.state === 'sleeping') {
            other.isNapping = false;
            other.napDurationTicks = 0;
            other.sleepTimer = 0;
            other.isCrouchWalking = false;
            other.isLowerCoG = false;
            other.state = 'walking';
          }
          hits++;

          const hasCrushingLock = hasAncientSkill(target, 'combat_crushing_lock');
          if (other.health > 0 && canGrabWithHead) {
            target.grabTargetId = other.id;
            target.grappleStage = 'locked';
            target.grappleShakeCount = 0;
            target.grabTimer = hasCrushingLock ? 324 : 240;
            other.grabbedById = target.id;
            lockedTargetName = other.name;
          }
          if (hasCrushingLock) {
            advanceAncientSkillObjective(state, target, 'combat_crushing_lock', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }

          if (hasRevolvingThagomizer) {
            advanceAncientSkillObjective(state, target, 'combat_revolving_thagomizer', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (hasHeadCleave) {
            advanceAncientSkillObjective(state, target, 'combat_head_cleave', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (hasNeckReach) {
            advanceAncientSkillObjective(state, target, 'combat_neck_reach', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (hasAncientSkill(target, 'combat_horn_organ_gore')) {
            advanceAncientSkillObjective(state, target, 'combat_horn_organ_gore', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (hasAncientSkill(target, 'combat_dome_concussion')) {
            advanceAncientSkillObjective(state, target, 'combat_dome_concussion', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (hasAncientSkill(target, 'combat_serrated_evisceration')) {
            advanceAncientSkillObjective(state, target, 'combat_serrated_evisceration', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (hasAncientSkill(target, 'combat_unstoppable_juggernaut') && curVelocity > 0.08) {
            advanceAncientSkillObjective(state, target, 'combat_unstoppable_juggernaut', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (hasSkyAbyssAmbush) {
            advanceAncientSkillObjective(state, target, 'combat_sky_abyss_ambush', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }
          if (hasAncientSkill(target, 'evo_titan_osteoderms')) {
            advanceAncientSkillObjective(state, target, 'evo_titan_osteoderms', 1, (txt, col) =>
              pushCombatText(state, target, txt, col, true)
            );
          }

          const dazeSuffix = hitRes.inflictedDaze ? ' + 💫 DAZED!' : '';
          pushCombatText(
            state,
            other,
            hitRes.anatomicalTraumaTriggered
              ? `🦴 ${hitRes.anatomicalTraumaTriggered}! (${attackProfile.heavyAttackTitle})${dazeSuffix}`
              : lockedTargetName
                ? `${attackProfile.floatingIcon} ${attackProfile.heavyAttackTitle} + GRAB!${dazeSuffix}`
                : `${attackProfile.floatingIcon} ${attackProfile.heavyAttackTitle}!${dazeSuffix}`,
            hitRes.inflictedDaze ? '#c084fc' : '#ef4444',
            true
          );
          if (other.packId !== target.packId) {
            const packMat = state.dinos.find((d) => d.packId === target.packId && d.isMatriarch && d.health > 0);
            const nestPt = target.homeNest || state.nests?.find((n) => n.packId === target.packId);
            const distToNestOrMat = Math.min(
              nestPt ? Math.hypot(other.x - nestPt.x, other.y - nestPt.y) : 999,
              packMat ? Math.hypot(other.x - packMat.x, other.y - packMat.y) : 999
            );
            if (distToNestOrMat <= 22) {
              (target as any).nestDefendCount = ((target as any).nestDefendCount || 0) + 1;
              target.nestCoopScore = Math.min(100, (target.nestCoopScore || 0) + 5);
              pushCombatText(state, target, `🛡️ DEFENDED NEST! (+5% NEST EXP)`, '#38bdf8', true);
              if (hasAncientSkill(target, 'nest_ancestral_imprint')) {
                advanceAncientSkillObjective(state, target, 'nest_ancestral_imprint', 1, (txt, col) =>
                  pushCombatText(state, target, txt, col, true)
                );
              }
            }
          }
          if (other.health <= 0) {
            target.grabTargetId = undefined;
            other.grabbedById = undefined;
            target.kills = (target.kills || 0) + 1;
            target.dnaShardsHarvested = (target.dnaShardsHarvested || 0) + 2;
            triggerExplosiveDigestionGrowth(target, state, callbacks, 75, 2.5, true);
            processDinoDeath(other, state, { addLog: callbacks.addLog, playSound: callbacks.playSound || (() => {}) }, target.name, `${attackProfile.heavyAttackTitle} from ${target.name}`);
          }
          if (!hasRevolvingThagomizer && !hasCataclysmicOvercharge) {
            break;
          }
        }
      }

      if (hits === 0 && !attackerIsHighFlying && state.critters) {
        for (let ci = state.critters.length - 1; ci >= 0; ci--) {
          const c = state.critters[ci];
          if (c.health > 0 && isInAttackDirection(c.x, c.y) && getDistFromAttackBone(c.x, c.y, c.size || 0.35) <= baseReach) {
            executeCombatStrike(target, c, state, { addLog: callbacks.addLog, playSound: callbacks.playSound || (() => {}) }, (target.damage || 24) * (1.25 + chargeRatio * 0.55), {
              allowGrab: false,
              isHeavyChargeImpact: true,
              chargeRatio,
              impactVelocity: curVelocity,
            });
            hits++;
            break;
          }
        }
      }

      if (hits === 0 && !attackerIsHighFlying && Array.isArray(state.trees)) {
        const baseDmg = Math.max(22, Number(target.damage) || Number(target.strikePower || 1.1) * 28);
        const tierMult =
          target.tier === 'hatchling'
            ? 0.50
            : target.tier === 'juvenile'
              ? 0.88
              : target.tier === 'sub-adult'
                ? 1.25
                : target.tier === 'adult'
                  ? 1.85
                  : target.tier === 'elder'
                    ? 2.50
                    : 3.10;
        const sizeMult = Math.max(0.55, Number(target.size) || 0.75);
        const heavyStructDamage = Math.round(baseDmg * tierMult * sizeMult * (2.6 + chargeRatio * 1.4));

        let felledTrees = 0;
        let clearedFlora = 0;
        let damagedTreePct = -1;

        for (let ti = 0; ti < state.trees.length; ti++) {
          const tr = state.trees[ti];
          if (!tr || tr.isBroken) continue;
          const dx = tr.x - target.x;
          const dy = tr.y - target.y;
          if (Math.abs(dx) > baseReach + 1.05 || Math.abs(dy) > baseReach + 1.05) continue;
          if (!isInAttackDirection(tr.x, tr.y)) continue;
          const trDist = Math.min(
            Math.hypot(tr.x - refreshedOrigin.x, tr.y - refreshedOrigin.y),
            Math.hypot(dx, dy)
          );
          if (trDist > baseReach + 0.80) continue;

          const stats = PhysicsEngine.getTreeStructuralStats(tr);
          tr.rustleTimer = 28;
          tr.rustleAmount = 1.45;

          if (!stats.isSolidTrunk || target.isCrouchWalking || target.isLowerCoG) {
            // Smaller vegetation (grass, flowers, shrubs, ferns, saplings) or attacks while crouching flatten instead of breaking so they recover!
            tr.isTrampled = true;
            tr.trampleTimer = Math.max(tr.trampleTimer || 0, 320);
            tr.lastTrampleMs = Date.now();
            continue;
          }

          tr.health = Math.max(0, (tr.health ?? stats.maxHealth) - heavyStructDamage);

          if (tr.health <= 0) {
            tr.isBroken = true;
            tr.fallAngle = Math.atan2(dy, dx);
            tr.brokenAt = Date.now();
            felledTrees++;
          } else {
            damagedTreePct = Math.round((tr.health / Math.max(1, stats.maxHealth)) * 100);
          }

          if (felledTrees + clearedFlora >= 4) break;
        }

        if (felledTrees > 0 || clearedFlora > 0 || damagedTreePct >= 0) {
          hits++;
          const msg =
            felledTrees > 0
              ? `🪵 SMASHED TREE DOWN! (-${heavyStructDamage} DMG)`
              : damagedTreePct >= 0
                ? `🪵 HEAVY TREE IMPACT (-${heavyStructDamage} DMG | ${damagedTreePct}% HP)`
                : `🌿 CRUSHED VEGETATION! (-${heavyStructDamage} DMG)`;
          pushCombatText(state, target, msg, felledTrees > 0 ? '#f59e0b' : '#34d399', true);
        }
      }

      if (hits === 0) {
        if (executeFoodGrabOrDrop(target, state, viewerTag, callbacks)) {
          return;
        }
        pushCombatText(
          state,
          target,
          `${attackProfile.floatingIcon} ${attackProfile.heavyAttackTitle} (1 TILE RANGE)`,
          '#f43f5e',
          true
        );
      }
      callbacks.playSound?.('roar', refreshedOrigin.x, refreshedOrigin.y);
    } else if (subAction === 'dash_light') {
      // TAP DASH: Quick Cursorial Dodge / Forward Burst (blocked when stamina is too low or leg bone is fractured)
      // Consumes any built-up Crouch Ambush Charge to reduce dash cost AND reduce running stamina drain depending on ambush charge!
      if (
        target.actionCooldowns.dash &&
        target.actionCooldowns.dash > serverNow &&
        target.actionCooldowns.dash - serverNow < 5000
      ) {
        return;
      }
      const ambushCharge = Math.max(
        0,
        Math.min(1, Math.max(target.ambushCharge || 0, Number(action.details?.ambushCharge || 0)))
      );
      const effectiveDashCost = Math.max(3, Math.round(12 * (1 - ambushCharge * 0.75)));
      if (currentStm < effectiveDashCost) {
        pushCombatText(state, target, `⚠️ STAMINA TOO LOW TO DASH! (NAP TO RECOVER)`, '#f59e0b', false);
        return;
      }
      if (target.anatomicalDamage?.limbFractured) {
        pushCombatText(state, target, `🦴 BROKEN BONE! CANNOT DASH (HOLD CROUCH TO NAP & HEAL)`, '#ef4444', true);
        return;
      }
      target.actionCooldowns.dash = serverNow + 450;
      const inputMag = Math.hypot(target.playerInputVx || 0, target.playerInputVy || 0);
      const dashHeading =
        typeof action.details?.dashAngle === 'number' && Number.isFinite(action.details.dashAngle)
          ? Number(action.details.dashAngle)
          : inputMag > 0.04
            ? Math.atan2(target.playerInputVy || 0, target.playerInputVx || 0)
            : heading;
      const dashDist = 1.15 + ambushCharge * 0.35;
      const burstSpd = 0.048 + ambushCharge * 0.012;
      target.vx = Math.cos(dashHeading) * burstSpd;
      target.vy = Math.sin(dashHeading) * burstSpd;
      if (!target.isRotationLocked) {
        target.heading = dashHeading;
        target.facing = Math.cos(dashHeading) >= 0 ? 1 : -1;
      }
      target.isNapping = false;
      target.napDurationTicks = 0;
      target.sleepTimer = 0;
      target.state = 'running';
      target.isCrouchWalking = false;
      target.isLowerCoG = false;
      target.isBackingUp = false;
      target.runMomentum = Math.min(1.0, Math.max(0.75, (target.runMomentum || 0) + 0.45 + ambushCharge * 0.25));

      if (Number.isFinite(reqClientX) && Number.isFinite(reqClientY)) {
        target.x = Math.max(1.5, Math.min(GRID_SIZE - 1.5, reqClientX));
        target.y = Math.max(1.5, Math.min(GRID_SIZE - 1.5, reqClientY));
        PhysicsEngine.resolveTerrainAndTreeCollisions(target, state.grid, state.trees, state.rocks);
      } else {
        const subSteps = 6;
        const stepDist = dashDist / subSteps;
        const cosH = Math.cos(dashHeading);
        const sinH = Math.sin(dashHeading);
        for (let s = 0; s < subSteps; s++) {
          const candX = Math.max(1.5, Math.min(GRID_SIZE - 1.5, target.x + cosH * stepDist));
          const candY = Math.max(1.5, Math.min(GRID_SIZE - 1.5, target.y + sinH * stepDist));
          const candTile = state.grid?.[Math.floor(candX)]?.[Math.floor(candY)];
          const isFlyer = target.subspecies === 'Pterodactylus' && (target.flightAltitude || 0) > 6;
          if (
            !isFlyer &&
            candTile &&
            (candTile.type === 'ROCK' || (candTile.type as string) === 'BORDER' || candTile.isSpire)
          ) {
            break;
          }
          target.x = candX;
          target.y = candY;
          PhysicsEngine.resolveTerrainAndTreeCollisions(target, state.grid, state.trees, state.rocks);
        }
      }
      (target as any).serverTargetX = target.x;
      (target as any).serverTargetY = target.y;
      (target as any).dashBoostTimer = 0;
      target.stamina = Math.max(0, currentStm - effectiveDashCost);

      if (ambushCharge >= 0.06) {
        const discount = Number((ambushCharge * 0.80).toFixed(3));
        target.ambushStaminaDiscount = Math.max(target.ambushStaminaDiscount || 0, discount);
        target.ambushSprintTimer = Math.max(
          target.ambushSprintTimer || 0,
          Math.round(180 + ambushCharge * 300)
        );
        target.ambushCharge = 0;
        pushCombatText(
          state,
          target,
          `⚡ AMBUSH DASH! (-${Math.round(discount * 100)}% RUN STAMINA FOR ${(target.ambushSprintTimer / 60).toFixed(1)}S)`,
          '#34d399',
          true
        );
      } else {
        pushCombatText(state, target, `⚡ QUICK STEP DASH!`, '#38bdf8', false);
      }
    } else if (subAction === 'vocal_relay_report' || subAction === 'roar_light' || subAction === 'roar_heavy') {
      if (
        subAction !== 'vocal_relay_report' &&
        target.actionCooldowns.roar &&
        target.actionCooldowns.roar > serverNow &&
        target.actionCooldowns.roar - serverNow < 5000
      ) {
        return;
      }

      // Check if player is reporting a discovered Water or Food source to the Matriarch / Home Nest!
      const hasUnreportedWater = Boolean(
        target.discoveredWaterPos && !target.discoveredWaterPos.reported
      );
      const hasUnreportedFood = Boolean(
        target.discoveredFoodPos && !target.discoveredFoodPos.reported
      );
      const packMat = state.dinos.find(
        (d) =>
          d.id !== target.id &&
          d.packId === target.packId &&
          d.isMatriarch &&
          d.health > 0 &&
          !d.dead
      );
      const packNest = state.nests?.find(
        (n) => n.packId === target.packId || n.subspecies === target.subspecies
      );
      const distToMat = packMat ? Math.hypot(packMat.x - target.x, packMat.y - target.y) : 999;
      const distToNest = packNest
        ? Math.hypot(packNest.x - target.x, packNest.y - target.y)
        : target.homeNest
          ? Math.hypot(target.homeNest.x - target.x, target.homeNest.y - target.y)
          : 999;
      const minRelayDist = Math.min(distToMat, distToNest);

      if (subAction === 'vocal_relay_report' && !hasUnreportedWater && !hasUnreportedFood) {
        pushCombatText(
          state,
          target,
          `🧭 EXPLORE TO SPOT WATER OR FOOD FIRST, THEN RETURN TO MATRIARCH!`,
          '#38bdf8',
          false
        );
        return;
      }

      if (
        subAction === 'vocal_relay_report' &&
        (hasUnreportedWater || hasUnreportedFood) &&
        minRelayDist > 8.5
      ) {
        pushCombatText(
          state,
          target,
          `📢 RETURN CLOSER TO MATRIARCH OR NEST (${Math.round(minRelayDist)}m AWAY) TO VOCALIZE!`,
          '#fbbf24',
          false
        );
        return;
      }

      // Trigger Matriarch Vocal Relay & Pack Chorus if within range with a discovered source!
      if ((hasUnreportedWater || hasUnreportedFood) && minRelayDist <= 8.5) {
        target.actionCooldowns.roar = serverNow + 2500;
        target.lastVocalRelayMs = serverNow;
        target.state = 'roaring';
        target.vocalTimer = 60;

        const relayedItems: string[] = [];
        let rawExpAwarded = 0;
        const reportedWaterCoords = hasUnreportedWater && target.discoveredWaterPos
          ? {
              x: target.discoveredWaterPos.x,
              y: target.discoveredWaterPos.y,
              sourceId: (target.discoveredWaterPos as any).sourceId || `pool_${Math.round(target.discoveredWaterPos.x)}_${Math.round(target.discoveredWaterPos.y)}`,
            }
          : null;
        const reportedFoodCoords = hasUnreportedFood && target.discoveredFoodPos
          ? {
              x: target.discoveredFoodPos.x,
              y: target.discoveredFoodPos.y,
              label: target.discoveredFoodPos.label || 'Forage',
              sourceId: (target.discoveredFoodPos as any).sourceId || `food_${Math.round(target.discoveredFoodPos.x)}_${Math.round(target.discoveredFoodPos.y)}`,
            }
          : null;

        if (reportedWaterCoords) {
          relayedItems.push('WATER');
          rawExpAwarded += 5;
          const repWater: string[] = (target as any).reportedWaterIds || [];
          if (!repWater.includes(reportedWaterCoords.sourceId)) {
            repWater.push(reportedWaterCoords.sourceId);
          }
          (target as any).reportedWaterIds = repWater;
          (target as any).waterSourcesReportedCount = repWater.length;
          if (packNest) {
            packNest.knownWaterPos = {
              x: reportedWaterCoords.x,
              y: reportedWaterCoords.y,
            };
            (packNest as any).waterReportedCount = Math.max((packNest as any).waterReportedCount || 0, repWater.length);
          }
        }
        if (reportedFoodCoords) {
          relayedItems.push(reportedFoodCoords.label.toUpperCase());
          rawExpAwarded += 5;
          const repFood: string[] = (target as any).reportedFoodIds || [];
          if (!repFood.includes(reportedFoodCoords.sourceId)) {
            repFood.push(reportedFoodCoords.sourceId);
          }
          (target as any).reportedFoodIds = repFood;
          (target as any).foodSourcesReportedCount = repFood.length;
          if (packNest) {
            packNest.knownFoodPos = {
              x: reportedFoodCoords.x,
              y: reportedFoodCoords.y,
              label: reportedFoodCoords.label,
            };
            (packNest as any).foodReportedCount = Math.max((packNest as any).foodReportedCount || 0, repFood.length);
          }
        }

        // Immediately remove the discovered objective state so the player cannot repeat the vocal action for the same source!
        target.discoveredWaterPos = undefined;
        target.discoveredFoodPos = undefined;

        const relayLabel = relayedItems.join(' & ');
        const relayX = packMat ? packMat.x : packNest ? packNest.x : target.x;
        const relayY = packMat ? packMat.y : packNest ? packNest.y : target.y;
        const dirToMat = Math.atan2(relayY - target.y, relayX - target.x);

        if (!state.vocals) state.vocals = [];
        state.vocals.push({
          id: generateId(),
          x: target.x,
          y: target.y,
          heading: dirToMat,
          fovAngle: 1.35,
          radius: 0.7,
          maxRadius: 24.0,
          alpha: 0.98,
          intensity: 1.6,
          isCharged: true,
          intention: 'alpha_command',
          sourceId: target.id,
          text: `VOCAL RELAY: ${relayLabel}`,
        });

        let grantedExp = rawExpAwarded + (hasAncientSkill(target, 'evo_sixth_sense_olfaction') ? 4 : 0);
        if (packNest) {
          if (!packNest.nestCreatedAtMs) {
            packNest.nestCreatedAtMs = serverNow - 30000;
          }
          const elapsedNestSec = Math.max(30, (serverNow - packNest.nestCreatedAtMs) / 1000);
          // Enforce 10-minute (600s) minimum group participation before Nest EXP can reach 100%
          const maxAllowedExpByTime = Math.min(100, Math.max(5, Math.floor((elapsedNestSec / 600) * 100)));
          const nextExp = Math.max(
            packNest.nestExp || 0,
            Math.min(100, Math.min((packNest.nestExp || 0) + grantedExp, maxAllowedExpByTime))
          );
          grantedExp = Math.max(1, nextExp - (packNest.nestExp || 0));
          packNest.nestExp = nextExp;
          packNest.lastVocalRelayMs = serverNow;
          if (packNest.nestExp >= 100 && elapsedNestSec >= 600) {
            for (const d of state.dinos) {
              if (d.packId === target.packId || d.subspecies === target.subspecies) {
                d.extractionReady = true;
              }
            }
          }
        }
        target.nestCoopScore = Math.min(100, (target.nestCoopScore || 0) + grantedExp);
        if ((packNest?.nestExp || 0) >= 100) {
          target.extractionReady = true;
        }
        if (hasAncientSkill(target, 'nest_spirit_conduit')) {
          addGroupSpirit(state, target, 18, 'Totemic Spirit Conduit');
          advanceAncientSkillObjective(state, target, 'nest_spirit_conduit', 1, (txt, col) =>
            pushCombatText(state, target, txt, col, true)
          );
        }

        // 1. Matriarch repeats the unique vocal call upon hearing it (~0.35s delay)
        if (packMat) {
          packMat.vocalEchoQueueTimer = 22;
          packMat.vocalEchoText = `🔊 MATRIARCH ECHO: ${relayLabel} LOGGED!`;
          packMat.vocalEchoColor = '#38bdf8';
          packMat.thought = `Heard ${target.name}'s discovery call! Broadcasting ${relayLabel} coordinates to the entire group!`;
        }

        // 2. Every other character in the group echoes back the sound in a staggered chorus!
        const packMates = state.dinos.filter(
          (d) =>
            d.id !== target.id &&
            (!packMat || d.id !== packMat.id) &&
            d.packId === target.packId &&
            d.health > 0 &&
            !d.dead &&
            !d.isEggStage
        );
        packMates.forEach((mate, idx) => {
          mate.vocalEchoQueueTimer = 44 + idx * 14;
          mate.vocalEchoText = `🔊 PACK CHORUS: ${relayLabel} CONFIRMED!`;
          mate.vocalEchoColor = '#34d399';
          if (reportedWaterCoords && (mate.thirst || 100) < 75) {
            mate.targetWater = {
              x: reportedWaterCoords.x,
              y: reportedWaterCoords.y,
            };
          }
        });

        pushCombatText(
          state,
          target,
          `📡 VOCALIZED ${relayLabel}! (+${grantedExp}% NEST EXP)`,
          '#38bdf8',
          true
        );
        callbacks.addLog(
          `📡 VOCAL RELAY CHORUS: ${target.name} vocalized ${relayLabel} to the Matriarch — the entire ${target.subspecies} group echoed the call! (+${grantedExp}% Nest EXP)`,
          'success'
        );
        callbacks.playSound?.('roar', target.x, target.y);
        return;
      }

      const isChargedRoar = subAction === 'roar_heavy';
      const isYoung = target.tier === 'hatchling' || target.tier === 'juvenile';
      const reqStm = isYoung ? 4 : isChargedRoar ? 14 : 6;
      if (currentStm < reqStm) {
        pushCombatText(state, target, `⚠️ STAMINA TOO LOW TO ROAR! (NAP TO RECOVER)`, '#f59e0b', false);
        return;
      }
      target.actionCooldowns.roar = serverNow + (isChargedRoar ? 3200 : 1800);
      target.stamina = Math.max(0, currentStm - reqStm);
      target.state = 'roaring';
      target.vocalTimer = isChargedRoar ? 75 : 48;
      (target as any).packCallsCount = ((target as any).packCallsCount || 0) + 1;

      const hasInfrasonicTremor = hasAncientSkill(target, 'roar_infrasonic_tremor');
      const hasCrestResonance = hasAncientSkill(target, 'roar_crest_resonance');
      const hasBloodlustChorus = hasAncientSkill(target, 'roar_bloodlust_chorus');
      const hasSovereignDread = hasAncientSkill(target, 'roar_sovereign_dread');
      const hasAegisHarmonics = hasAncientSkill(target, 'roar_aegis_harmonics');
      const hasSirenUndertow = hasAncientSkill(target, 'roar_siren_undertow');
      const hasPrimordialDominion = hasAncientSkill(target, 'roar_primordial_dominion');
      const hasSanctuaryWard = hasAncientSkill(target, 'nest_sanctuary_ward');
      const hasVerdantBloom = hasAncientSkill(target, 'nest_verdant_bloom');

      const vocalPower =
        (target.vocalCordResonance || 1.0) *
        (hasInfrasonicTremor ? 1.45 : 1.0) *
        (hasCrestResonance ? 1.35 : 1.0);
      const maxWaveRadius = isYoung
        ? 24.0
        : hasPrimordialDominion && isChargedRoar
        ? hasCrestResonance ? 95.0 : 75.0
        : isChargedRoar
        ? Math.max(22.0, (target.size || 0.8) * 16.0 * vocalPower)
        : Math.max(16.0, (target.size || 0.8) * 12.0 * vocalPower);

      if (!state.vocals) state.vocals = [];
      state.vocals.push({
        id: generateId(),
        x: target.x,
        y: target.y,
        heading,
        fovAngle: isYoung || hasPrimordialDominion ? Math.PI * 1.9 : isChargedRoar ? 1.65 : 1.45,
        radius: 0.65,
        maxRadius: maxWaveRadius,
        alpha: 0.95,
        intensity: isChargedRoar ? 1.55 : 1.15,
        isCharged: isChargedRoar,
        intention: isYoung ? ('hunger_call' as any) : isChargedRoar ? 'threat' : 'rally',
        sourceId: target.id,
      });

      if (isYoung) {
        // Hatchlings and Juveniles express intent through their roar to say how hungry they are!
        const hungerPct = Math.round(target.hunger ?? 50);
        const hungerIntentLabel =
          hungerPct < 30
            ? `STARVING! (${hungerPct}% HUNGER — NEED FOOD NOW!)`
            : hungerPct < 65
            ? `VERY HUNGRY! (${hungerPct}% HUNGER — FEED ME!)`
            : hungerPct < 88
            ? `HUNGRY! (${hungerPct}% HUNGER)`
            : `CONTENT (${hungerPct}% FULL — CALLING PACK)`;

        (target as any).lastHungerRoarTime = Date.now();

        // Find any Juvenile in the pack that needs care first (Juveniles prioritized first, then this caller)
        const packYoung = state.dinos
          .filter(
            (d) =>
              d.packId === target.packId &&
              d.health > 0 &&
              !d.dead &&
              (d.tier === 'juvenile' || d.tier === 'hatchling')
          )
          .sort((a, b) => {
            if (a.tier === 'juvenile' && b.tier !== 'juvenile') return -1;
            if (b.tier === 'juvenile' && a.tier !== 'juvenile') return 1;
            if (a.id === target.id) return -1;
            if (b.id === target.id) return 1;
            return (a.hunger ?? 100) - (b.hunger ?? 100);
          });
        const priorityYoung = packYoung[0] || target;

        const packMat = state.dinos.find(
          (d) => d.packId === target.packId && d.isMatriarch && d.health > 0 && !d.dead
        );
        const packDef = state.dinos.find(
          (d) =>
            d.packId === target.packId &&
            d.role === 'defender' &&
            !d.isMatriarch &&
            d.health > 0 &&
            !d.dead
        );

        const matDist = packMat ? Math.hypot(packMat.x - priorityYoung.x, packMat.y - priorityYoung.y) : 9999;
        const defDist = packDef ? Math.hypot(packDef.x - priorityYoung.x, packDef.y - priorityYoung.y) : 9999;
        const closerGuardian = matDist <= defDist ? packMat : packDef;
        const otherGuardian = closerGuardian === packMat ? packDef : packMat;

        if (closerGuardian && (!closerGuardian.playerControlledUntil || closerGuardian.playerControlledUntil <= Date.now())) {
          closerGuardian.isNapping = false;
          closerGuardian.sleepTimer = 0;
          closerGuardian.state = 'running';
          const angle = Math.atan2(closerGuardian.y - priorityYoung.y, closerGuardian.x - priorityYoung.x);
          (closerGuardian as any).target = {
            x: Math.max(2, Math.min(GRID_SIZE - 2, priorityYoung.x + Math.cos(angle) * 1.3)),
            y: Math.max(2, Math.min(GRID_SIZE - 2, priorityYoung.y + Math.sin(angle) * 1.3)),
          };
          (closerGuardian as any).rallyTargetTimer = 420;
          closerGuardian.thought = `Heard ${target.tier} ${target.name}'s hunger roar (${hungerPct}%)! Going to ${priorityYoung.tier} ${priorityYoung.name} first!`;
          pushCombatText(
            state,
            closerGuardian,
            `🛡️ ${closerGuardian.isMatriarch ? 'MATRIARCH' : 'DEFENDER'} RUSHING TO ${priorityYoung.tier.toUpperCase()}!`,
            '#38bdf8',
            false
          );
        }

        // If Defender is the closer one responding to the Juvenile, ensure Matriarch hunts food to bring back
        if (otherGuardian && otherGuardian.isMatriarch && !otherGuardian.carriedCorpse) {
          otherGuardian.postDefenseHunt = Math.max(otherGuardian.postDefenseHunt || 0, 650);
          otherGuardian.thought = `Defender tending to ${priorityYoung.tier} — hunting food to bring back to Hatchlings & Juveniles!`;
        }

        pushCombatText(
          state,
          target,
          `📢 ${target.tier.toUpperCase()} ROAR: ${hungerIntentLabel}`,
          hungerPct < 35 ? '#f87171' : '#fbbf24',
          isChargedRoar
        );
        callbacks.playSound?.('roar', target.x, target.y);
        return;
      }

      // Check Ancient One Nest Roar Skills (Sanctuary Scent Barrier & Verdant Nursery Bloom)
      const homeNestPt =
        (target.packId && state.nests?.find((n) => n && n.packId === target.packId)) ||
        state.nests?.find((n) => n && (!n.subspecies || n.subspecies === target.subspecies || n.species === target.species)) ||
        target.homeNest;
      const distToHomeNest = homeNestPt ? Math.hypot(target.x - homeNestPt.x, target.y - homeNestPt.y) : 999;

      if (distToHomeNest <= 14 && homeNestPt) {
        if (hasSanctuaryWard) {
          target.sanctuaryWardTimer = 900;
          if ((homeNestPt as any).raidDamage !== undefined) {
            (homeNestPt as any).raidDamage = 0;
          }
          for (const ally of state.dinos) {
            if (ally.packId === target.packId && ally.health > 0 && !ally.dead) {
              ally.sanctuaryWardTimer = 900;
            }
          }
          pushCombatText(state, target, `🛡️ SANCTUARY WARD ACTIVE! (+25% PACK ARMOR)`, '#38bdf8', true);
          advanceAncientSkillObjective(state, target, 'nest_sanctuary_ward', 1, (txt, col) =>
            pushCombatText(state, target, txt, col, true)
          );
        }

        if (hasVerdantBloom && Array.isArray(state.trees)) {
          for (let bi = 0; bi < 2; bi++) {
            const dropPos = computeNestOuterRimFoodDropPosition(
              state,
              homeNestPt as any,
              target.x + (bi === 0 ? 1.5 : -1.5),
              target.y + (bi === 0 ? -1.5 : 1.5)
            );
            state.trees.push({
              id: generateId(),
              x: dropPos.x,
              y: dropPos.y,
              type: bi === 0 ? 'berry_bush' : 'fern',
              size: 1.0,
              calories: 165,
              maxCalories: 165,
              growthStage: 2,
              isHighQuality: true,
              quality: 1.85,
              hasSpiritPower: true,
              spiritValue: 20,
              deliveredToNest: true,
            });
          }
          pushCombatText(state, target, `🌸 VERDANT NURSERY BLOOM! (+2 SPIRIT FLORA AT NEST)`, '#34d399', true);
          advanceAncientSkillObjective(state, target, 'nest_verdant_bloom', 1, (txt, col) =>
            pushCombatText(state, target, txt, col, true)
          );
        }
      }

      if (hasSirenUndertow && Array.isArray(state.waterPools)) {
        let boostedPools = 0;
        for (const pool of state.waterPools) {
          if (Math.hypot(pool.x - target.x, pool.y - target.y) <= 26) {
            pool.fishCount = Math.min(12, (pool.fishCount || 0) + 3);
            boostedPools++;
          }
        }
        if (boostedPools > 0) {
          pushCombatText(state, target, `🌊 ABYSSAL ECHO! (+FISH IN ${boostedPools} WATER POOL${boostedPools > 1 ? 'S' : ''})`, '#38bdf8', false);
          advanceAncientSkillObjective(state, target, 'roar_siren_undertow', 1, (txt, col) =>
            pushCombatText(state, target, txt, col, true)
          );
        }
      }

      if (hasBloodlustChorus) {
        target.frenzyBuffTimer = 720;
        target.stamina = Math.min(target.maxStamina || 100, (target.stamina ?? 80) + 16);
      }
      if (hasAegisHarmonics) {
        target.bleedStacks = Math.max(0, (target.bleedStacks || 0) - 2);
        if (target.anatomicalDamage) {
          target.anatomicalDamage.limbIntegrity = Math.min(100, (target.anatomicalDamage.limbIntegrity ?? 100) + 18);
          target.anatomicalDamage.organIntegrity = Math.min(100, (target.anatomicalDamage.organIntegrity ?? 100) + 18);
          target.anatomicalDamage.tailIntegrity = Math.min(100, (target.anatomicalDamage.tailIntegrity ?? 100) + 18);
        }
      }

      // Adult / Sub-Adult / Matriarch / Defender Pack Call & Alpha Roar
      let packRallied = 0;
      let rivalsIntimidated = 0;
      for (const other of state.dinos) {
        if (other.id === target.id || other.health <= 0 || other.dead) continue;
        const dist = Math.hypot(other.x - target.x, other.y - target.y);
        if (dist > maxWaveRadius) continue;

        if (areDinosInSameGroup(target, other)) {
          packRallied++;
          const bonusStm = hasBloodlustChorus ? 22 : isChargedRoar ? 14 : 8;
          other.stamina = Math.min(other.maxStamina || 100, (other.stamina ?? 80) + bonusStm);
          if (hasBloodlustChorus) {
            other.frenzyBuffTimer = 720;
          }
          if (hasAegisHarmonics) {
            other.bleedStacks = Math.max(0, (other.bleedStacks || 0) - 2);
            if (other.anatomicalDamage) {
              other.anatomicalDamage.limbIntegrity = Math.min(100, (other.anatomicalDamage.limbIntegrity ?? 100) + 18);
              other.anatomicalDamage.organIntegrity = Math.min(100, (other.anatomicalDamage.organIntegrity ?? 100) + 18);
              other.anatomicalDamage.tailIntegrity = Math.min(100, (other.anatomicalDamage.tailIntegrity ?? 100) + 18);
            }
          }
          if (!other.playerControlledUntil || other.playerControlledUntil <= Date.now()) {
            // Wake sleeping/napping packmates so they respond to the Pack Call
            if (other.isNapping || other.state === 'sleeping') {
              other.isNapping = false;
              other.napDurationTicks = 0;
              other.sleepTimer = 0;
              other.isCrouchWalking = false;
            }
            // Share attacker target if caller is in combat so packmates assist!
            if (target.lastAttacker && Date.now() - target.lastAttacker.time < 10000) {
              other.lastAttacker = { ...target.lastAttacker, time: Date.now() };
            }
            const angle = Math.atan2(other.y - target.y, other.x - target.x);
            const rallyDist = Math.max(1.8, (target.size || 0.8) * 1.9);
            (other as any).target = {
              x: Math.max(2, Math.min(GRID_SIZE - 2, target.x + Math.cos(angle) * rallyDist)),
              y: Math.max(2, Math.min(GRID_SIZE - 2, target.y + Math.sin(angle) * rallyDist)),
            };
            (other as any).rallyTargetTimer = isChargedRoar ? 480 : 380;
            other.state = 'running';
            other.thought = `Heard ${target.name}'s Pack Call! Rallying to their side!`;
            pushCombatText(state, other, `📢 ON MY WAY!`, '#4ade80', false);
          }
        } else if (
          isChargedRoar &&
          (hasSovereignDread || hasInfrasonicTremor || (other.size || 0.5) <= (target.size || 0.5) * 1.2)
        ) {
          rivalsIntimidated++;
          const stmDrain = hasInfrasonicTremor && dist <= 10 ? 25 : 12;
          other.stamina = Math.max(0, (other.stamina ?? 80) - stmDrain);
          other.fearTimer = Math.max(other.fearTimer || 0, hasSovereignDread ? 320 : 180);
          if (hasInfrasonicTremor && dist <= 10) {
            other.dazedTimer = Math.max(other.dazedTimer || 0, 140);
          }
          if (hasSovereignDread && other.grabTargetId) {
            const freedPrey = state.dinos.find((d) => d.id === other.grabTargetId);
            if (freedPrey) freedPrey.grabbedById = undefined;
            other.grabTargetId = undefined;
            other.grappleStage = undefined;
          }
          if (other.isNapping || other.state === 'sleeping') {
            other.isNapping = false;
            other.napDurationTicks = 0;
            other.sleepTimer = 0;
            other.isCrouchWalking = false;
            other.isLowerCoG = false;
            other.state = 'walking';
          }
        }
      }

      if (hasBloodlustChorus) {
        advanceAncientSkillObjective(state, target, 'roar_bloodlust_chorus', 1, (txt, col) =>
          pushCombatText(state, target, txt, col, true)
        );
      }
      if (hasAegisHarmonics) {
        advanceAncientSkillObjective(state, target, 'roar_aegis_harmonics', 1, (txt, col) =>
          pushCombatText(state, target, txt, col, true)
        );
      }
      if (hasInfrasonicTremor && (isChargedRoar || rivalsIntimidated > 0)) {
        advanceAncientSkillObjective(state, target, 'roar_infrasonic_tremor', Math.max(1, rivalsIntimidated), (txt, col) =>
          pushCombatText(state, target, txt, col, true)
        );
      }
      if (hasSovereignDread && (isChargedRoar || rivalsIntimidated > 0)) {
        advanceAncientSkillObjective(state, target, 'roar_sovereign_dread', Math.max(1, rivalsIntimidated), (txt, col) =>
          pushCombatText(state, target, txt, col, true)
        );
      }
      if (hasPrimordialDominion) {
        addGroupSpirit(state, target, 12, 'Voice of the Ancient One');
        target.nestCoopScore = Math.min(100, (target.nestCoopScore || 0) + 5);
        advanceAncientSkillObjective(state, target, 'roar_primordial_dominion', 1, (txt, col) =>
          pushCombatText(state, target, txt, col, true)
        );
      }

      if (rivalsIntimidated > 0) {
        const packMat = state.dinos.find((d) => d.packId === target.packId && d.isMatriarch && d.health > 0);
        const nestPt = target.homeNest || state.nests?.find((n) => n.packId === target.packId);
        const distToNestOrMat = Math.min(
          nestPt ? Math.hypot(target.x - nestPt.x, target.y - nestPt.y) : 999,
          packMat ? Math.hypot(target.x - packMat.x, target.y - packMat.y) : 999
        );
        if (distToNestOrMat <= 22) {
          (target as any).nestDefendCount = ((target as any).nestDefendCount || 0) + 1;
          target.nestCoopScore = Math.min(100, (target.nestCoopScore || 0) + 5);
        }
      }
      if (packRallied > 0) {
        target.nestCoopScore = Math.min(100, (target.nestCoopScore || 0) + (isChargedRoar ? 5 : 3));
      }

      pushCombatText(
        state,
        target,
        isChargedRoar
          ? rivalsIntimidated > 0
            ? `🔊 ALPHA ROAR! (${rivalsIntimidated} INTIMIDATED, +${packRallied} RALLIED)`
            : packRallied > 0
            ? `🔊 ALPHA RALLY ROAR! (+${packRallied} PACK RALLIED)`
            : `🔊 ALPHA INTIMIDATION ROAR!`
          : packRallied > 0
          ? `📢 PACK CALL ROAR! (+${packRallied} PACK RALLYING)`
          : `📢 PACK CALL ROAR!`,
        isChargedRoar ? '#f43f5e' : '#fbbf24',
        isChargedRoar
      );
      callbacks.playSound?.('roar', target.x, target.y);
    } else if (subAction === 'sniff_light' || subAction === 'sniff_heavy') {
      if (
        target.actionCooldowns.sniff &&
        target.actionCooldowns.sniff > serverNow &&
        target.actionCooldowns.sniff - serverNow < 5000
      ) {
        return;
      }
      const isDeepSniff = subAction === 'sniff_heavy';
      const reqStm = isDeepSniff ? 6 : 3;
      if (currentStm < reqStm) {
        pushCombatText(state, target, `⚠️ STAMINA TOO LOW TO SNIFF!`, '#f59e0b', false);
        return;
      }
      target.actionCooldowns.sniff = serverNow + (isDeepSniff ? 2600 : 1400);
      target.stamina = Math.max(0, currentStm - reqStm);
      const hasSixthSense = hasAncientSkill(target, 'evo_sixth_sense_olfaction');
      const sniffDurationMs = hasSixthSense ? 20000 : 10000;
      const nowServer = Date.now();
      const expireAt = nowServer + sniffDurationMs;
      target.sniffActiveUntil = expireAt;
      (state as any).sniffActiveUntil = expireAt;
      if (state.activeSenses) {
        state.activeSenses.smell = true;
      }
      if (hasSixthSense) {
        advanceAncientSkillObjective(state, target, 'evo_sixth_sense_olfaction', 1, (txt, col) =>
          pushCombatText(state, target, txt, col, true)
        );
      }

      // Count nearby scent sources to report to the player
      const olfactionMult =
        Math.max(1.0, target.olfactoryReceptor || 1.15) *
        (isDeepSniff ? 1.45 : 1.0) *
        (hasSixthSense ? 1.6 : 1.0);
      const maxScentRadius = 42 * olfactionMult;

      let foodCount = 0;
      let waterCount = 0;
      let nestCount = 0;
      let dungCount = 0;

      for (const n of state.nests || []) {
        const eggCount = (state.eggs || []).filter((e) => e.packId === n.packId).length;
        const nestStrength = 1 + eggCount * 0.45 + ((n.width || 2) * (n.height || 2)) * 0.15;
        if (Math.hypot(n.x - target.x, n.y - target.y) <= maxScentRadius * Math.min(1.6, nestStrength * 0.6)) {
          nestCount++;
        }
      }
      for (const pool of state.waterPools || []) {
        if (Math.hypot(pool.x - target.x, pool.y - target.y) <= maxScentRadius * 1.2) {
          waterCount++;
        }
      }
      for (const t of state.trees || []) {
        if (t.type === 'poop' && Math.hypot(t.x - target.x, t.y - target.y) <= maxScentRadius * 0.85) {
          dungCount++;
        } else if (
          target.species === 'herbivore' &&
          (t.calories || 0) > 5 &&
          !t.isSpoiled &&
          t.type !== 'dead_tree' &&
          t.type !== 'stump' &&
          Math.hypot(t.x - target.x, t.y - target.y) <= maxScentRadius
        ) {
          foodCount++;
        }
      }
      if (target.species === 'carnivore') {
        for (const p of state.prey || []) {
          if (p.calories > 0 && (!p.foodCategory || p.foodCategory === 'meat') && Math.hypot(p.x - target.x, p.y - target.y) <= maxScentRadius) {
            foodCount++;
          }
        }
        for (const c of state.critters || []) {
          if (c.health > 0 && Math.hypot(c.x - target.x, c.y - target.y) <= maxScentRadius * 0.85) {
            foodCount++;
          }
        }
      } else if (target.species === 'piscivore') {
        const isSpino = target.subspecies === 'Spinosaurus';
        for (const p of state.prey || []) {
          const isMeat = !p.foodCategory || p.foodCategory === 'meat';
          if (p.calories > 0 && (p.foodCategory === 'fish' || (isSpino && isMeat)) && Math.hypot(p.x - target.x, p.y - target.y) <= maxScentRadius) {
            foodCount++;
          }
        }
        for (const pool of state.waterPools || []) {
          if ((pool.fishCount || 0) > 0 && Math.hypot(pool.x - target.x, pool.y - target.y) <= maxScentRadius * 1.15) {
            foodCount += pool.fishCount || 1;
          }
        }
        if (isSpino) {
          for (const c of state.critters || []) {
            if (c.health > 0 && Math.hypot(c.x - target.x, c.y - target.y) <= maxScentRadius * 0.85) {
              foodCount++;
            }
          }
        }
      }

      pushCombatText(
        state,
        target,
        `👃 ${isDeepSniff ? 'DEEP OLFACTORY SCAN' : 'SNIFFING'} (${foodCount} FOOD · ${waterCount} WATER · ${nestCount} NESTS · ${dungCount} TRACKS)`,
        '#a78bfa',
        isDeepSniff
      );
      callbacks.playSound?.('eat_soft', target.x, target.y);
    } else if (subAction === 'evolve_subspecies') {
      const chosenId = String(action.details?.evolvedSubspeciesId || action.details?.targetZone || '');
      if (chosenId) {
        const evolvedOk = selectEvolvedSubspecies(state, target, chosenId);
        if (evolvedOk && target.evolvedSubspeciesName) {
          pushCombatText(
            state,
            target,
            `🧬 ANCIENT SPIRIT EVOLUTION BEGUN: ${target.evolvedSubspeciesName.toUpperCase()}!`,
            '#c084fc',
            true
          );
          callbacks.addLog(
            `🧬 SPIRIT EVOLUTION: ${viewerTag} awakened ${target.name} into ${target.evolvedSubspeciesName} (${target.evolvedSubspeciesTitle || 'Ancient Awakened'})! Slowly growing into evolved form...`,
            'alert'
          );
          callbacks.playSound?.('roar', target.x, target.y);
        }
      }
      return;
    } else if (subAction === 'unlock_ancient_skill') {
      const skillId = String(action.details?.skillId || action.details?.targetZone || '');
      if (skillId) {
        const res = unlockAncientSkill(state, target, skillId);
        if (res.ok && res.skill) {
          pushCombatText(
            state,
            target,
            `${res.skill.icon} SKILL UNLOCKED: ${res.skill.name.toUpperCase()}!`,
            '#fbbf24',
            true
          );
          callbacks.addLog(
            `🔥 ANCIENT SKILL TREE: ${viewerTag} unlocked [${res.skill.name}] on ${target.name}! New Nest Objective active: ${res.skill.nestObjective.label}`,
            'success'
          );
          callbacks.playSound?.('roar', target.x, target.y);
        } else if (res.reason) {
          pushCombatText(state, target, `⚠️ ${res.reason.toUpperCase()}`, '#f59e0b', false);
        }
      }
      return;
    } else if (subAction === 'interact_light' || subAction === 'eat_light' || subAction === 'interact_heavy' || subAction === 'eat_heavy') {
      // CONTEXT-SENSITIVE INTERACT: Drink (near water), Eat (near diet food source or carried food), or Feed Nest (when holding food at Home Nest)
      // Strictly enforces 1.05 ground tile max reach from Head Bone / body edge!
      const interactReach = 1.05;
      const headOrigin = CombatEngine.getDinoBoneWorldPosition(target, 'head');
      const distFromHead = (tx: number, ty: number, radius = 0.2) => {
        const dHead = Math.max(0, Math.hypot(tx - headOrigin.x, ty - headOrigin.y) - radius);
        const dBody = Math.max(0, Math.hypot(tx - target.x, ty - target.y) - ((target.size || 0.7) * 0.25 + radius));
        return Math.min(dHead, dBody);
      };
      const missingHunger = Math.max(0, 100 - (target.hunger || 0));
      const isFullGut = missingHunger < 1;
      const isFullH2O = (target.thirst || 0) >= 99;
      const preferredInteractMode = action.details?.preferredInteractMode as string | undefined;

      // 0. If holding food at the Home Nest (within 5.5 tiles), BOTH Tap and Hold on INTERACT deliver the food to the Nest!
      // And if holding INTERACT ('interact_heavy') near a food source while not carrying food, grab the food into jaws!
      const homeNest =
        (target.packId && state.nests?.find((n) => n && n.packId === target.packId)) ||
        state.nests?.find((n) => n && (!n.subspecies || n.subspecies === target.subspecies || n.species === target.species)) ||
        target.homeNest;
      const distToNest = homeNest
        ? Math.min(
            Math.hypot(homeNest.x - target.x, homeNest.y - target.y),
            Math.hypot(homeNest.x - headOrigin.x, homeNest.y - headOrigin.y)
          )
        : 999;

      if (target.carriedCorpse && distToNest <= 5.5) {
        executeFoodGrabOrDrop(target, state, viewerTag, callbacks);
        return;
      }

      if (!target.carriedCorpse && subAction === 'interact_heavy') {
        if (executeFoodGrabOrDrop(target, state, viewerTag, callbacks)) {
          return;
        }
      }

      // 1. Check if carrying food in jaws — tap eats a bite from carried food capped strictly by missingHunger!
      if (target.carriedCorpse && target.carriedCorpse.calories > 0) {
        if (isFullGut) {
          pushCombatText(state, target, `🪺 HUNGER FULL — CARRY TO HOME NEST TO DELIVER!`, '#34d399', false);
          return;
        }
        const biteCal = Math.max(1, Math.round(Math.min(target.carriedCorpse.calories, 35, Math.ceil(missingHunger))));
        target.carriedCorpse.calories = Math.max(0, Math.round(target.carriedCorpse.calories - biteCal));
        const remCal = Math.round(target.carriedCorpse.calories);
        target.state = 'eating';
        target.hunger = Math.min(100, (target.hunger || 50) + biteCal);
        const heldQuality = target.carriedCorpse.quality || 1.3;
        target.dietQuality = Math.min(4, (target.dietQuality || 1) + (heldQuality >= 1.5 ? 0.25 : 0.14));
        const foodName = target.carriedCorpse.dinoName || 'Carried Food';
        triggerExplosiveDigestionGrowth(target, state, callbacks, biteCal, heldQuality, true);
        if (target.carriedCorpse.hasSpiritPressure || target.carriedCorpse.hasSpiritPower) {
          const spGain = Math.max(12, Math.round((target.carriedCorpse.spiritValue || 25) * 0.65));
          const addedSpirit = addGroupSpirit(
            state,
            target,
            spGain,
            target.carriedCorpse.hasSpiritPressure ? 'Ancient Spirit Pressure' : 'Spirit Power'
          );
          pushCombatText(
            state,
            target,
            `🟣 +${addedSpirit} GROUP SPIRIT (${Math.round(target.groupSpirit || 0)}/100)`,
            '#c084fc',
            true
          );
        } else {
          pushCombatText(
            state,
            target,
            remCal > 0
              ? `🍽️ ATE ${foodName.toUpperCase()} (+${Math.round(biteCal)} HUNGER · ${remCal} CAL LEFT)`
              : `🍽️ FINISHED ${foodName.toUpperCase()} (+${Math.round(biteCal)} HUNGER)`,
            '#34d399',
            false
          );
        }
        if (target.carriedCorpse.calories <= 0) {
          target.carriedCorpse = undefined;
        }
        callbacks.playSound?.('eat', target.x, target.y);
        return;
      }

      // 2. Check proximity to Water within shoreline or swimming reach of Head Bone or Body
      const waterProximity = detectDinoWaterProximity(target, state, interactReach);
      const nearWater = waterProximity.nearWater;
      const nearestWaterPos = waterProximity.nearestWaterPos;

      // 3. Check proximity to Diet-Appropriate Food Source within 1 ground tile of Head Bone
      let ateFood = false;
      let foundNearbyFood = false;
      let nearestFoodPos: { x: number; y: number; dist: number; label: string } | null = null;

      // Prioritize whichever vital is lower between Hunger and Thirst (or honor explicit DRINK mode from HUD)
      const thirstVal = target.thirst ?? 50;
      const hungerVal = target.hunger ?? 50;
      if (
        nearWater &&
        !isFullH2O &&
        (preferredInteractMode === 'drink' || isFullGut || thirstVal <= hungerVal)
      ) {
        target.state = 'drinking';
        target.thirst = Math.min(100, thirstVal + 42);
        target.stamina = Math.min(target.maxStamina || 100, (target.stamina || 60) + 12);
        pushCombatText(state, target, `💧 DRANK FRESH WATER [HEAD] (+42 THIRST)`, '#38bdf8', false);
        callbacks.playSound?.('splash', target.x, target.y);
        return;
      }

      if (target.species === 'herbivore') {
        const herbInteractReach = Math.max(interactReach, 1.15);
        let bestTreeIdx = -1;
        let minTreeDist = 999;
        for (let i = 0; i < (state.trees || []).length; i++) {
          const t = state.trees[i];
          if ((t.calories || 0) > 0 && !t.isBroken && !t.isSpoiled && t.type !== 'dead_tree' && t.type !== 'stump' && t.type !== 'poop') {
            const d = Math.min(distFromHead(t.x, t.y, 0.25), Math.hypot(t.x - target.x, t.y - target.y));
            const label = t.type === 'grass' ? 'Lush Grass' : t.type.replace(/_/g, ' ');
            if (!nearestFoodPos || d < nearestFoodPos.dist) {
              nearestFoodPos = { x: t.x, y: t.y, dist: d, label };
            }
            if (d <= herbInteractReach && d < minTreeDist) {
              minTreeDist = d;
              bestTreeIdx = i;
            }
          }
        }
        foundNearbyFood = bestTreeIdx !== -1;

        if (foundNearbyFood && isFullGut) {
          const pickedVeg = bestTreeIdx !== -1 ? state.trees[bestTreeIdx] : null;
          if (pickedVeg?.deliveredToNest) {
            pushCombatText(state, target, `⚠️ HUNGER 100% FULL (ALREADY AT NEST)`, '#fbbf24', false);
            return;
          }
          if (executeFoodGrabOrDrop(target, state, viewerTag, callbacks)) {
            return;
          }
          pushCombatText(state, target, `⚠️ HUNGER ALREADY 100% FULL!`, '#fbbf24', false);
          return;
        }

        if (bestTreeIdx !== -1 && !isFullGut) {
          const t = state.trees[bestTreeIdx];
          const bite = Math.max(1, Math.round(Math.min(t.calories || 30, 30, Math.ceil(missingHunger))));
          t.calories = Math.max(0, Math.round((t.calories || 30) - bite));
          t.eatenCooldownUntil = Date.now() + 5000;
          if (t.calories <= 0) {
            t.growthStage = 0;
            state.trees.splice(bestTreeIdx, 1);
          }
          target.state = 'eating';
          const plantQuality = t.quality ?? (t.isHighQuality ? 2.0 : 1.0);
          const qualityGain = Math.max(0.5, plantQuality);
          target.hunger = Math.min(100, (target.hunger || 50) + bite);
          target.dietQuality = Math.min(4, (target.dietQuality || 1) + 0.20 * qualityGain);
          triggerExplosiveDigestionGrowth(target, state, callbacks, bite, qualityGain, true);
          if (t.hasSpiritPower) {
            const addedSpirit = addGroupSpirit(state, target, t.spiritValue || 22, 'Spirit Flora');
            pushCombatText(
              state,
              target,
              `🟣 SPIRIT FLORA! +${addedSpirit} GROUP SPIRIT (${Math.round(target.groupSpirit || 0)}/100)`,
              '#c084fc',
              true
            );
          } else {
            const label = t.type === 'grass' ? 'LUSH GRASS' : t.type.replace(/_/g, ' ').toUpperCase();
            pushCombatText(
              state,
              target,
              `🌿 ATE ${label} [HEAD] (+${bite} HUNGER · +DIET)`,
              '#34d399',
              false
            );
          }
          callbacks.playSound?.('eat_soft', target.x, target.y);
          ateFood = true;
        }
      } else if (target.species === 'piscivore') {
        const isSpino = target.subspecies === 'Spinosaurus';
        // 1. First check dead fish (and meat carcasses for Spinosaurus) at nest / ground within 1 ground tile of Head Bone
        let bestFishPreyIdx = -1;
        let minFishPreyDist = 999;
        let bestMeatPreyIdx = -1;
        let minMeatPreyDist = 999;
        for (let i = 0; i < (state.prey || []).length; i++) {
          const p = state.prey[i];
          const isDecayed = Boolean(p.isRotten || p.isSpoiled || (p.decayTicks || 0) >= 10800);
          if (p.calories >= 1 && p.foodCategory === 'fish' && !isDecayed) {
            const d = distFromHead(p.x, p.y, 0.2);
            if (!nearestFoodPos || d < nearestFoodPos.dist) {
              nearestFoodPos = { x: p.x, y: p.y, dist: d, label: p.dinoName || 'Caught Fish' };
            }
            if (d <= interactReach && d < minFishPreyDist) {
              minFishPreyDist = d;
              bestFishPreyIdx = i;
            }
          } else if (isSpino && p.calories >= 1 && (!p.foodCategory || p.foodCategory === 'meat') && !isDecayed) {
            const d = distFromHead(p.x, p.y, 0.2);
            if (!nearestFoodPos || d < nearestFoodPos.dist) {
              nearestFoodPos = { x: p.x, y: p.y, dist: d, label: p.dinoName || 'Meat Carcass' };
            }
            if (d <= interactReach && d < minMeatPreyDist) {
              minMeatPreyDist = d;
              bestMeatPreyIdx = i;
            }
          }
        }

        // 2. Check live fish in state.fishes within 1 ground tile of Head Bone
        let bestLiveFishIdx = -1;
        let minLiveFishDist = 999;
        for (let i = 0; i < (state.fishes || []).length; i++) {
          const f = state.fishes[i];
          const d = distFromHead(f.x, f.y, 0.25);
          if (d <= interactReach && d < minLiveFishDist) {
            minLiveFishDist = d;
            bestLiveFishIdx = i;
          }
        }

        // 3. Check lake pools with fishCount > 0 within 1 ground tile of Head Bone
        let bestPool = null as any;
        let minPoolDist = 999;
        for (const pool of state.waterPools || []) {
          if ((pool.fishCount || 0) > 0) {
            const edgeDist = Math.max(0, Math.hypot(pool.x - headOrigin.x, pool.y - headOrigin.y) - (pool.radius || 2));
            if (!nearestFoodPos || edgeDist < nearestFoodPos.dist) {
              nearestFoodPos = { x: pool.x, y: pool.y, dist: edgeDist, label: 'Lake Fish' };
            }
            if (edgeDist <= interactReach && edgeDist < minPoolDist) {
              minPoolDist = edgeDist;
              bestPool = pool;
            }
          }
        }

        foundNearbyFood =
          bestFishPreyIdx !== -1 ||
          bestLiveFishIdx !== -1 ||
          Boolean(bestPool) ||
          bestMeatPreyIdx !== -1;
        if (foundNearbyFood && isFullGut) {
          const pickedFishOrMeat =
            bestFishPreyIdx !== -1
              ? state.prey[bestFishPreyIdx]
              : bestMeatPreyIdx !== -1
                ? state.prey[bestMeatPreyIdx]
                : null;
          if (pickedFishOrMeat?.deliveredToNest && bestLiveFishIdx === -1 && !bestPool) {
            pushCombatText(state, target, `⚠️ HUNGER 100% FULL (ALREADY AT NEST)`, '#fbbf24', false);
            return;
          }
          // When Hunger is already full, tapping/holding near fish or meat grabs it to carry back to the nest!
          if (executeFoodGrabOrDrop(target, state, viewerTag, callbacks)) {
            return;
          }
          pushCombatText(state, target, `⚠️ HUNGER ALREADY 100% FULL!`, '#fbbf24', false);
          return;
        }

        // If Spinosaurus has a meat carcass closer than any fish, eat the meat carcass!
        if (bestMeatPreyIdx !== -1 && (bestFishPreyIdx === -1 || minMeatPreyDist <= minFishPreyDist) && !isFullGut) {
          const p = state.prey[bestMeatPreyIdx];
          const bite = Math.max(1, Math.round(Math.min(p.calories, 35, Math.ceil(missingHunger))));
          p.calories = Math.max(0, Math.round(p.calories - bite));
          if (p.calories <= 0) state.prey.splice(bestMeatPreyIdx, 1);
          target.state = 'eating';
          target.hunger = Math.min(100, (target.hunger || 50) + bite);
          target.dietQuality = Math.min(4, (target.dietQuality || 1) + (p.isHighQuality ? 0.28 : 0.18));
          triggerExplosiveDigestionGrowth(target, state, callbacks, bite, p.quality || 1.45, true);
          if (p.hasSpiritPressure || p.tier === 'ancient') {
            const spGain = Math.max(14, Math.round((p.spiritValue || 35) * (bite / Math.max(30, p.maxCalories || 120))));
            const addedSpirit = addGroupSpirit(state, target, spGain, 'Ancient Spirit Pressure');
            pushCombatText(state, target, `🟣 ANCIENT SPIRIT PRESSURE! +${addedSpirit} GROUP SPIRIT (${Math.round(target.groupSpirit || 0)}/100)`, '#c084fc', true);
          } else {
            pushCombatText(state, target, `🥩 ATE CARCASS MEAT (+${bite} HUNGER · +DIET)`, '#f87171', false);
          }
          callbacks.playSound?.('eat', target.x, target.y);
          ateFood = true;
        } else if (bestFishPreyIdx !== -1 && !isFullGut) {
          const p = state.prey[bestFishPreyIdx];
          const bite = Math.max(1, Math.round(Math.min(p.calories, 32, Math.ceil(missingHunger))));
          p.calories = Math.max(0, Math.round(p.calories - bite));
          if (p.calories <= 0) state.prey.splice(bestFishPreyIdx, 1);
          target.state = 'eating';
          target.hunger = Math.min(100, (target.hunger || 50) + bite);
          target.dietQuality = Math.min(4, (target.dietQuality || 1) + 0.20);
          triggerExplosiveDigestionGrowth(target, state, callbacks, bite, p.quality || 1.5, true);
          pushCombatText(state, target, `🐟 ATE CAUGHT FISH [HEAD] (+${bite} HUNGER · +DIET)`, '#38bdf8', false);
          callbacks.playSound?.('eat_soft', target.x, target.y);
          ateFood = true;
        } else if ((bestLiveFishIdx !== -1 || bestPool) && !isFullGut) {
          let totalFishCal = 45;
          let fishLabel = 'Fresh Lake Fish';
          let isHQFish = false;
          let hasFishSpirit = false;
          let fishSpiritVal = 24;
          if (bestLiveFishIdx !== -1 && state.fishes) {
            const caught = state.fishes.splice(bestLiveFishIdx, 1)[0];
            isHQFish = Boolean(caught.isHighQuality);
            hasFishSpirit = Boolean(caught.hasSpiritPower);
            fishSpiritVal = caught.spiritValue || 24;
            totalFishCal = isHQFish ? 55 : 42;
            fishLabel = `Fresh ${caught.species || 'Fish'}`;
          } else if (bestPool) {
            bestPool.fishCount = Math.max(0, (bestPool.fishCount || 1) - 1);
          }
          const bite = Math.max(1, Math.round(Math.min(totalFishCal, Math.ceil(missingHunger))));
          const remCal = Math.max(0, totalFishCal - bite);
          target.state = 'eating';
          target.hunger = Math.min(100, (target.hunger || 50) + bite);
          target.dietQuality = Math.min(4, (target.dietQuality || 1) + (isHQFish ? 0.30 : 0.20));
          triggerExplosiveDigestionGrowth(target, state, callbacks, bite, 1.5, true);
          if (hasFishSpirit) {
            const addedSpirit = addGroupSpirit(state, target, fishSpiritVal, 'Spirit Fish');
            pushCombatText(state, target, `🟣 SPIRIT FISH! +${addedSpirit} GROUP SPIRIT (${Math.round(target.groupSpirit || 0)}/100)`, '#c084fc', true);
          }
          // If the fish had more calories than missingHunger, carry or leave the remaining fish!
          if (remCal >= 6 && !target.carriedCorpse) {
            target.carriedCorpse = {
              id: generateId(),
              calories: remCal,
              maxCalories: totalFishCal,
              species: 'piscivore',
              subspecies: 'Salmon',
              dinoName: fishLabel,
              size: 0.68,
              foodCategory: 'fish',
              quality: 1.5,
              hasSpiritPower: hasFishSpirit,
              spiritValue: fishSpiritVal,
            };
            if (!hasFishSpirit) {
              pushCombatText(state, target, `🐟 ATE +${bite} HUNGER · CARRYING REMAINING ${remCal} CAL FISH!`, '#38bdf8', false);
            }
          } else if (!hasFishSpirit) {
            pushCombatText(state, target, `🐟 CAUGHT & ATE ${fishLabel.toUpperCase()} [HEAD] (+${bite} HUNGER · +DIET)`, '#38bdf8', false);
          }
          callbacks.playSound?.('eat_soft', target.x, target.y);
          ateFood = true;
        }
      } else {
        let bestPreyIdx = -1;
        let minPreyDist = 999;
        for (let i = 0; i < (state.prey || []).length; i++) {
          const p = state.prey[i];
          const isMeat = !p.foodCategory || p.foodCategory === 'meat';
          const isDecayed = Boolean(p.isRotten || p.isSpoiled || (p.decayTicks || 0) >= 10800);
          if (p.calories >= 1 && isMeat && !isDecayed) {
            const d = distFromHead(p.x, p.y, 0.2);
            if (!nearestFoodPos || d < nearestFoodPos.dist) {
              nearestFoodPos = { x: p.x, y: p.y, dist: d, label: p.dinoName || 'Carcass' };
            }
            if (d <= interactReach && d < minPreyDist) {
              minPreyDist = d;
              bestPreyIdx = i;
            }
          }
        }
        foundNearbyFood = bestPreyIdx !== -1;

        if (foundNearbyFood && isFullGut) {
          const pickedPrey = bestPreyIdx !== -1 ? state.prey[bestPreyIdx] : null;
          if (pickedPrey?.deliveredToNest) {
            pushCombatText(state, target, `⚠️ HUNGER 100% FULL (ALREADY AT NEST)`, '#fbbf24', false);
            return;
          }
          if (executeFoodGrabOrDrop(target, state, viewerTag, callbacks)) {
            return;
          }
          pushCombatText(state, target, `⚠️ HUNGER ALREADY 100% FULL!`, '#fbbf24', false);
          return;
        }

        if (bestPreyIdx !== -1 && !isFullGut) {
          const p = state.prey[bestPreyIdx];
          const bite = Math.max(1, Math.round(Math.min(p.calories, 35, Math.ceil(missingHunger))));
          p.calories = Math.max(0, Math.round(p.calories - bite));
          if (p.calories <= 0) state.prey.splice(bestPreyIdx, 1);
          target.state = 'eating';
          target.hunger = Math.min(100, (target.hunger || 50) + bite);
          target.dietQuality = Math.min(4, (target.dietQuality || 1) + (p.isHighQuality ? 0.28 : 0.18));
          triggerExplosiveDigestionGrowth(target, state, callbacks, bite, p.quality || 1.45, true);
          if (p.hasSpiritPressure || p.tier === 'ancient') {
            const spGain = Math.max(14, Math.round((p.spiritValue || 35) * (bite / Math.max(30, p.maxCalories || 120))));
            const addedSpirit = addGroupSpirit(state, target, spGain, 'Ancient Spirit Pressure');
            pushCombatText(state, target, `🟣 ANCIENT SPIRIT PRESSURE! +${addedSpirit} GROUP SPIRIT (${Math.round(target.groupSpirit || 0)}/100)`, '#c084fc', true);
          } else {
            pushCombatText(state, target, `🥩 ATE CARCASS MEAT (+${bite} HUNGER · +DIET)`, '#f87171', false);
          }
          callbacks.playSound?.('eat', target.x, target.y);
          ateFood = true;
        }
      }

      if (ateFood) return;

      if (nearWater) {
        if (isFullH2O) {
          // If already 100% hydrated near water/mud, wallow in mud to cool down and reduce scent to ZERO!
          target.mudCoatTimer = 1800;
          target.thermalLoad = Math.max(0, (target.thermalLoad || 35) - 25);
          if (Array.isArray(state.scentMarks)) {
            state.scentMarks = state.scentMarks.filter(
              (s) => s.packId !== target.packId || Math.hypot(s.x - target.x, s.y - target.y) > 25
            );
          }
          for (const pred of state.dinos) {
            if (pred.packHuntTargetId === target.id) {
              pred.packHuntTargetId = undefined;
              pred.isPackHunting = false;
            }
            if (pred.activeHuntTarget?.id === target.id) {
              pred.activeHuntTarget = undefined;
            }
          }
          pushCombatText(
            state,
            target,
            `🟫 WALLOWED IN COOL MUD! (0% SCENT — UNDETECTABLE BY SMELL FOR 30s)`,
            '#d97706',
            true
          );
          callbacks.playSound?.('splash', target.x, target.y);
          return;
        }
        target.state = 'drinking';
        target.thirst = Math.min(100, (target.thirst || 50) + 42);
        target.stamina = Math.min(target.maxStamina || 100, (target.stamina || 60) + 12);
        pushCombatText(state, target, `💧 DRANK FRESH WATER (+42 THIRST)`, '#38bdf8', false);
        callbacks.playSound?.('splash', target.x, target.y);
        return;
      }

      // Check if standing on MUD tile -> Wallow in mud for 0% Scent!
      const standingTile = state.grid?.[Math.floor(target.x)]?.[Math.floor(target.y)]?.type;
      if (standingTile === 'MUD') {
        target.mudCoatTimer = 1800;
        target.thermalLoad = Math.max(0, (target.thermalLoad || 35) - 25);
        if (Array.isArray(state.scentMarks)) {
          state.scentMarks = state.scentMarks.filter(
            (s) => s.packId !== target.packId || Math.hypot(s.x - target.x, s.y - target.y) > 25
          );
        }
        for (const pred of state.dinos) {
          if (pred.packHuntTargetId === target.id) {
            pred.packHuntTargetId = undefined;
            pred.isPackHunting = false;
          }
          if (pred.activeHuntTarget?.id === target.id) {
            pred.activeHuntTarget = undefined;
          }
        }
        pushCombatText(
          state,
          target,
          `🟫 WALLOWED IN MUD! (0% SCENT — UNDETECTABLE BY SMELL FOR 30s)`,
          '#d97706',
          true
        );
        callbacks.playSound?.('splash', target.x, target.y);
        return;
      }

      const guideTarget =
        (target.thirst || 50) < (target.hunger || 50) && nearestWaterPos
          ? nearestWaterPos
          : nearestFoodPos || nearestWaterPos;
      if (guideTarget) {
        target.heading = Math.atan2(guideTarget.y - target.y, guideTarget.x - target.x);
      }
      const dietName =
        target.species === 'herbivore'
          ? 'PLANTS'
          : target.subspecies === 'Spinosaurus'
            ? 'FISH/MEAT'
            : target.species === 'piscivore'
              ? 'FISH/WATER'
              : 'MEAT/PREY';
      pushCombatText(state, target, `⚠️ MOVE NEAR WATER, MUD, OR ${dietName} TO INTERACT`, '#fbbf24', false);
    }
    return;
  }

  switch (action.type) {
    case 'feed': {
      if (target && (target.species === 'carnivore' || target.subspecies === 'Spinosaurus')) {
        const animalPool: Array<'chicken' | 'duck' | 'pig' | 'sheep' | 'cow'> = ['chicken', 'duck', 'pig', 'sheep', 'cow'];
        const chosenAnimal = animalPool[Math.floor(Math.random() * animalPool.length)];
        const animalProf = getWildAnimalProfile(chosenAnimal);
        const spawnAngle = Math.random() * Math.PI * 2;
        spawnWildAnimalGroup(
          state,
          target.x + Math.cos(spawnAngle) * 1.4,
          target.y + Math.sin(spawnAngle) * 1.4,
          chosenAnimal,
          2
        );
        target.hunger = Math.min(100, (target.hunger || 50) + animalProf.calories);
        target.dietQuality = Math.min(4, (target.dietQuality || 1) + 0.2);
        triggerExplosiveDigestionGrowth(target, state, callbacks, animalProf.calories, 1.4, true);
        pushCombatText(
          state,
          target,
          `🐔 ${viewerTag} DROPPED ${animalProf.label.toUpperCase()} PREY (+${animalProf.calories} HUNGER)`,
          '#f43f5e',
          true
        );
      }
      applyActionToSimulation(
        {
          ...action,
          type: 'playerAction',
          details: { actionId: 'interact_light', mode: 'tap' },
        },
        state,
        callbacks
      );
      break;
    }
    case 'drink': {
      // Redirect legacy drink calls to authentic proximity survival interaction
      applyActionToSimulation(
        {
          ...action,
          type: 'playerAction',
          details: { actionId: 'interact_light', mode: 'tap' },
        },
        state,
        callbacks
      );
      break;
    }
    case 'pet': {
      // Redirect comfort to survival rest & bleed recovery stance
      applyActionToSimulation(
        {
          ...action,
          type: 'playerAction',
          details: { actionId: 'nap_start', mode: 'hold' },
        },
        state,
        callbacks
      );
      break;
    }
    case 'play': {
      // Redirect play to acoustic pack vocalization
      applyActionToSimulation(
        {
          ...action,
          type: 'playerAction',
          details: { actionId: 'roar_light', mode: 'tap' },
        },
        state,
        callbacks
      );
      break;
    }
    case 'alert': {
      // Redirect alert to olfactory & sensory scent scan
      applyActionToSimulation(
        {
          ...action,
          type: 'playerAction',
          details: { actionId: 'sniff_light', mode: 'tap' },
        },
        state,
        callbacks
      );
      break;
    }
    case 'rally': {
      const packDinos = state.dinos.filter((d) => d.packId === target?.packId);
      const subordinates = packDinos.filter((d) => d.id !== target.id);
      const subCount = Math.max(1, subordinates.length);
      subordinates.forEach((d, idx) => {
        const angle = (idx / subCount) * Math.PI * 2 + (target.heading || 0);
        const radius = (target.size || 1) * 1.8 + (d.size || 1) * 1.4 + 1.2;
        d.target = {
          x: Math.max(1, Math.min(GRID_SIZE - 2, target.x + Math.cos(angle) * radius)),
          y: Math.max(1, Math.min(GRID_SIZE - 2, target.y + Math.sin(angle) * radius)),
        };
        d.state = 'running';
        (d as any).thought = 'Rallying into spaced defensive perimeter around leader!';
      });
      callbacks.addLog(`📢 ${viewerTag} initiated a Pack Rally around ${target.name}!`, 'alert');
      callbacks.playSound?.('roar', target.x, target.y);
      break;
    }
  }
}
