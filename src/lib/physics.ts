import { Dino } from '../types';
import { normalizeAngle } from '../constants';

export const PHYSICS_TIMESTEP = 1 / 60; // 60 FPS

export interface DinoStealthAndGrassInfo {
  inGrassCover: boolean;
  isCrouching: boolean;
  maxNameplateDistTiles: number;
  maxAiSpotDistTiles: number;
}

/**
 * Evaluates whether a dinosaur is crouching and/or concealed in tall grass or foliage cover,
 * returning the maximum distance (in tiles) at which its overhead nameplate or body can be spotted.
 * - Crouching in grass cover: 2.35 tiles (almost melee range for ambush attacks)
 * - Crouching on open ground: 7.2 tiles
 * - Standing in grass cover: 14.5 tiles
 * - Standing in open: 34 tiles
 */
export function getDinoStealthAndGrassState(
  state: { grid?: any[][]; trees?: any[]; ticks?: number } | null | undefined,
  dino: Dino | null | undefined
): DinoStealthAndGrassInfo {
  if (!dino || dino.health <= 0 || dino.dead) {
    return { inGrassCover: false, isCrouching: false, maxNameplateDistTiles: 34, maxAiSpotDistTiles: 26 };
  }
  const isFlying =
    (dino.subspecies === 'Pterodactylus' || dino.subspecies === 'Pteranodon') &&
    ((dino.flightAltitude || 0) > 4 || Boolean((dino as any).isFlying));
  const isCrouching = !isFlying && Boolean(dino.isCrouchWalking || dino.isLowerCoG);

  const stateTicks = typeof state?.ticks === 'number' ? state.ticks : -1;
  const dAny = dino as any;
  if (
    dAny._stealthCacheInfo &&
    dAny._stealthCacheCrouch === isCrouching &&
    dAny._stealthCacheFly === isFlying &&
    ((stateTicks >= 0 && dAny._stealthCacheTick === stateTicks) ||
      (Math.abs((dAny._stealthCacheX ?? -999) - dino.x) < 0.22 &&
        Math.abs((dAny._stealthCacheY ?? -999) - dino.y) < 0.22))
  ) {
    dino.isInGrassCover = dAny._stealthCacheInfo.inGrassCover;
    return dAny._stealthCacheInfo;
  }

  let inGrassCover = false;
  if (!isFlying && state) {
    if (Array.isArray(state.trees)) {
      const nearbyTrees = PhysicsEngine.getTreesNear(state.trees, dino.x, dino.y, 1);
      for (let i = 0; i < nearbyTrees.length; i++) {
        const tr = nearbyTrees[i];
        if (!tr || tr.isBroken || (tr.eatenTimer && tr.eatenTimer > 0)) continue;
        const dx = dino.x - tr.x;
        if (dx > 1.85 || dx < -1.85) continue;
        const dy = dino.y - tr.y;
        if (dy > 1.85 || dy < -1.85) continue;
        const tType = String(tr.type || '');
        if (
          tType === 'grass' ||
          tType === 'fern' ||
          tType === 'bush' ||
          tType === 'berry_bush' ||
          tType === 'broadleaf' ||
          tType === 'clover' ||
          tType === 'flower' ||
          tType === 'melon_patch' ||
          tType === 'sapling'
        ) {
          if (dx * dx + dy * dy <= 3.24) {
            inGrassCover = true;
            break;
          }
        }
      }
    }
  }
  dino.isInGrassCover = inGrassCover;

  let maxNameplateDistTiles = 34;
  let maxAiSpotDistTiles = 26;
  if (isCrouching && inGrassCover) {
    maxNameplateDistTiles = 2.35;
    maxAiSpotDistTiles = 2.35;
  } else if (isCrouching) {
    maxNameplateDistTiles = 7.2;
    maxAiSpotDistTiles = 7.2;
  } else if (inGrassCover) {
    maxNameplateDistTiles = 14.5;
    maxAiSpotDistTiles = 14.5;
  }

  const info: DinoStealthAndGrassInfo = {
    inGrassCover,
    isCrouching,
    maxNameplateDistTiles,
    maxAiSpotDistTiles,
  };
  dAny._stealthCacheTick = stateTicks;
  dAny._stealthCacheCrouch = isCrouching;
  dAny._stealthCacheFly = isFlying;
  dAny._stealthCacheX = dino.x;
  dAny._stealthCacheY = dino.y;
  dAny._stealthCacheInfo = info;
  return info;
}

export const SPECIES_STATS: Record<string, {mass: number, topSpeed: number, maxYaw: number, angularAccel: number}> = {
  // Small & Ultra-Agile Dromaeosaurs / Maniraptorans / Pterosaurs
  'Oviraptor': {
    mass: 45, // 45 kg - lightweight cursorial oviraptorosaur
    topSpeed: 28.6, // ~40 km/h burst sprint
    maxYaw: (115 * Math.PI) / 180,
    angularAccel: 9.0
  },
  'Deinonychus': {
    mass: 85, // 85 kg - agile pack-hunting dromaeosaurid
    topSpeed: 28.2, // ~38-40 km/h cursorial pursuit speed
    maxYaw: (108 * Math.PI) / 180,
    angularAccel: 8.6
  },
  'Velociraptor': {
    mass: 40, // 40 kg - swift desert dromaeosaurid
    topSpeed: 29.5,
    maxYaw: (115 * Math.PI) / 180,
    angularAccel: 9.2
  },
  'Pterodactylus': {
    mass: 25, // 25 kg - hollow-boned flyer
    topSpeed: 28.0,
    maxYaw: (98 * Math.PI) / 180,
    angularAccel: 7.8
  },
  'Pteranodon': {
    mass: 35, // 35 kg - pelagic thermal glider
    topSpeed: 28.8,
    maxYaw: (95 * Math.PI) / 180,
    angularAccel: 7.6
  },
  // Small-Medium Agile Species
  'Pachycephalosaurus': {
    mass: 450, // 450 kg - bipedal marginocephalian rammer
    topSpeed: 25.5, // ~34 km/h cursorial bipedal run
    maxYaw: (82 * Math.PI) / 180,
    angularAccel: 6.2
  },
  // Aquatic Swimmer
  'Plesiosaurus': {
    mass: 1200, // 1.2 tonnes - four-flippered marine reptile
    topSpeed: 23.5,
    maxYaw: (72 * Math.PI) / 180,
    angularAccel: 5.0
  },
  // Medium-Large Theropods
  'Ceratosaurus': {
    mass: 980, // ~1.0 tonne - flexible riparian predator
    topSpeed: 25.0, // ~34 km/h sprint
    maxYaw: (70 * Math.PI) / 180,
    angularAccel: 5.5
  },
  'Carnotaurus': {
    mass: 1800, // 1.8 tonnes - hypertrophied caudofemoralis sprinter (Persons & Currie 2011)
    topSpeed: 28.5, // ~48-52 km/h top theropod sprint
    maxYaw: (58 * Math.PI) / 180,
    angularAccel: 5.0
  },
  'Allosaurus': {
    mass: 2200, // 2.2 tonnes - cursorial Morrison apex predator (Snively & Russell 2007)
    topSpeed: 24.8, // ~34-38 km/h ambush pursuit speed
    maxYaw: (62 * Math.PI) / 180,
    angularAccel: 4.8
  },
  // Ornithopods & Hadrosaurs
  'Parasaurolophus': {
    mass: 3200, // 3.2 tonnes - facultative biped hadrosaurid (Sellers et al. 2009)
    topSpeed: 23.8, // ~33 km/h bipedal/quadrupedal gallop
    maxYaw: (56 * Math.PI) / 180,
    angularAccel: 4.0
  },
  'Iguanodon': {
    mass: 3400, // 3.4 tonnes - robust thumb-spiked ornithopod
    topSpeed: 21.5, // ~29 km/h facultative bipedal run
    maxYaw: (52 * Math.PI) / 180,
    angularAccel: 3.8
  },
  // Armored & Horned Herbivores (Thyreophorans & Ceratopsians)
  'Ankylosaurus': {
    mass: 5400, // 5.4 tonnes - osteoderm-plated fortress
    topSpeed: 14.8, // Heavy armored lumber & short defensive lunge
    maxYaw: (44 * Math.PI) / 180,
    angularAccel: 3.2
  },
  'Stegosaurus': {
    mass: 4200, // 4.2 tonnes - thagomizer-armed thyreophoran
    topSpeed: 15.8, // Deliberate heavy trot & pivot
    maxYaw: (48 * Math.PI) / 180,
    angularAccel: 3.6
  },
  'Triceratops': {
    mass: 6500, // 6.5 tonnes - heavy ceratopsian tank with powerful charge build-up
    topSpeed: 17.5, // Heavy deliberate walk; weighty ~24-26 km/h sprint charge
    maxYaw: (46 * Math.PI) / 180,
    angularAccel: 3.5
  },
  // Giant Sauropods
  'Brachiosaurus': {
    mass: 28000, // 28 tonnes - columnar-limbed macronarian titan
    topSpeed: 13.5, // Slow, earth-shaking titan stride
    maxYaw: (36 * Math.PI) / 180,
    angularAccel: 2.5
  },
  // Apex Giant Theropods (Hutchinson 2011 / Sellers & Manning 2007 cursorial calibration)
  'Trex': {
    mass: 7500, // 7.5 tonnes - arctometatarsalian foot & massive caudofemoralis stride
    topSpeed: 21.8, // ~27-30 km/h adult stride; faster as agile juvenile/sub-adult
    maxYaw: (50 * Math.PI) / 180,
    angularAccel: 3.9
  },
  'Tyrannosaurus': {
    mass: 7500,
    topSpeed: 21.8,
    maxYaw: (50 * Math.PI) / 180,
    angularAccel: 3.9
  },
  'Tarbosaurus': {
    mass: 5000, // 5.0 tonnes - slender Asian tyrannosaurid
    topSpeed: 23.0,
    maxYaw: (55 * Math.PI) / 180,
    angularAccel: 4.3
  },
  'Acrocanthosaurus': {
    mass: 6200, // 6.2 tonnes - high-spined carcharodontosaurid
    topSpeed: 22.4,
    maxYaw: (52 * Math.PI) / 180,
    angularAccel: 4.1
  },
  'Spinosaurus': {
    mass: 7200, // 7.2 tonnes - semi-aquatic piscivorous apex
    topSpeed: 19.5, // Heavy on land & 1.32x faster in water
    maxYaw: (48 * Math.PI) / 180,
    angularAccel: 3.8
  },
  // Default fallbacks
  'DefaultCarnivore': {
    mass: 2200, topSpeed: 23.5, maxYaw: (60 * Math.PI) / 180, angularAccel: 4.8
  },
  'DefaultHerbivore': {
    mass: 3500, topSpeed: 19.5, maxYaw: (50 * Math.PI) / 180, angularAccel: 3.8
  },
  'DefaultPiscivore': {
    mass: 600, topSpeed: 24.5, maxYaw: (68 * Math.PI) / 180, angularAccel: 5.2
  }
};

/**
 * Anatomical collision dimensions in tile units (1 tile ≈ 3m real world).
 * Length is measured along heading, width is across flank, and radius is bounding sphere.
 */
export const SPECIES_COLLISION_DIMS: Record<string, { length: number, width: number, radius: number }> = {
  'Trex': { length: 2.1, width: 1.05, radius: 0.95 },
  'Tyrannosaurus': { length: 2.1, width: 1.05, radius: 0.95 },
  'Allosaurus': { length: 1.85, width: 0.92, radius: 0.82 },
  'Deinonychus': { length: 1.15, width: 0.62, radius: 0.54 },
  'Velociraptor': { length: 1.05, width: 0.56, radius: 0.48 },
  'Spinosaurus': { length: 2.3, width: 1.10, radius: 1.02 },
  'Triceratops': { length: 1.9, width: 1.12, radius: 0.92 },
  'Stegosaurus': { length: 1.95, width: 1.00, radius: 0.88 },
  'Ankylosaurus': { length: 1.75, width: 1.18, radius: 0.86 },
  'Brachiosaurus': { length: 2.45, width: 1.28, radius: 1.12 },
  'Iguanodon': { length: 1.85, width: 0.98, radius: 0.85 },
  'Carnotaurus': { length: 1.75, width: 0.86, radius: 0.78 },
  'Plesiosaurus': { length: 1.15, width: 0.68, radius: 0.52 },
  'Pterodactylus': { length: 0.95, width: 0.85, radius: 0.50 },
  'Pteranodon': { length: 1.05, width: 0.95, radius: 0.55 },
  'Pachycephalosaurus': { length: 1.20, width: 0.68, radius: 0.58 },
  'Oviraptor': { length: 0.95, width: 0.55, radius: 0.46 },
  'Parasaurolophus': { length: 1.90, width: 0.98, radius: 0.86 },
  'Ceratosaurus': { length: 1.65, width: 0.82, radius: 0.74 },
  'Tarbosaurus': { length: 2.0, width: 0.98, radius: 0.90 },
  'Acrocanthosaurus': { length: 2.1, width: 1.02, radius: 0.94 },
  'DefaultCarnivore': { length: 1.75, width: 0.88, radius: 0.78 },
  'DefaultHerbivore': { length: 1.85, width: 1.02, radius: 0.85 },
  'DefaultPiscivore': { length: 1.15, width: 0.70, radius: 0.54 }
};

export interface DinoHitbox {
  length: number;
  width: number;
  radius: number;
  frontX: number;
  frontY: number;
  rearX: number;
  rearY: number;
  sphereRadius: number;
}

export interface SteeringZoneMetrics {
  greenHalfAngleRad: number;
  yellowHalfAngleRad: number;
  greenHalfAngleDeg: number;
  yellowHalfAngleDeg: number;
}

/**
 * Computes the dynamic Green (speed-increase) and Yellow (maintain-speed) turning cones
 * that narrow with movement speed just like the character's FOV cone:
 * - Standing still / slow walk (speedRatio ~ 0): wide Green (±52°) & Yellow (±95°) cones.
 * - Full sprint (speedRatio -> 1): narrows to focused Green (±22°) & Yellow (±47°) cones.
 */
export function getSteeringZonesForSpeed(speedRatio: number): SteeringZoneMetrics {
  // Dynamic forward Green sector:
  // - Wide when stationary (speedRatio = 0 -> ±68°, 136° total forward arc)
  // - Barely narrows during normal walking (speedRatio ~ 0.25 -> ±64.5°)
  // - Smoothly and gradually glides down to ±46° (92° total forward arc) at full running speed
  // - Uses continuous floating-point degrees (no integer rounding jumps)
  const clampedSpeed = Math.max(0, Math.min(1, Number.isFinite(speedRatio) ? speedRatio : 0));
  const smoothT = clampedSpeed * clampedSpeed * (3 - 2 * clampedSpeed);
  const greenHalfAngleDeg = Number((68 - smoothT * 22).toFixed(2));
  const yellowHalfAngleDeg = 142;
  return {
    greenHalfAngleRad: (greenHalfAngleDeg * Math.PI) / 180,
    yellowHalfAngleRad: (yellowHalfAngleDeg * Math.PI) / 180,
    greenHalfAngleDeg,
    yellowHalfAngleDeg,
  };
}

/**
 * Computes a monotonically smooth, jump-free speed ratio (0.0 -> 1.0) for steering zone width.
 * Normalizes against the character's full sprint ceiling (never jumping when state switches from walking to running)
 * and weights 30% linear stride speed + 70% progressive runMomentum with a gentle low-pass filter.
 */
export function computeSmoothSteeringSpeedRatio(
  dino: Dino,
  tileType?: string,
  isMonsoon?: boolean,
  freezeInYellow = false
): number {
  if (!dino || dino.isEggStage || dino.isNapping || dino.state === 'sleeping') {
    if (dino) (dino as any)._smoothedSteeringSpeedRatio = 0;
    return 0;
  }
  const prev =
    typeof (dino as any)._smoothedSteeringSpeedRatio === 'number' &&
    Number.isFinite((dino as any)._smoothedSteeringSpeedRatio)
      ? (dino as any)._smoothedSteeringSpeedRatio
      : 0;
  const stats =
    SPECIES_STATS[dino.subspecies || ''] ||
    (dino.species === 'carnivore'
      ? SPECIES_STATS['DefaultCarnivore']
      : dino.species === 'piscivore'
        ? SPECIES_STATS['DefaultPiscivore']
        : SPECIES_STATS['DefaultHerbivore']);
  const tierSpeedModifier =
    dino.tier === 'hatchling'
      ? 0.76
      : dino.tier === 'juvenile'
        ? 0.96
        : dino.tier === 'sub-adult'
          ? 1.08
          : dino.tier === 'ancient'
            ? 0.60
            : dino.tier === 'elder'
              ? 0.95
              : 1.02;
  let terrainCapMod = 1.0;
  if (dino.subspecies === 'Plesiosaurus') {
    const isWater = tileType === 'WATER' || tileType === 'REEF' || tileType === 'PUDDLE' || tileType === 'NEST';
    terrainCapMod = !isMonsoon ? (isWater ? 1.25 : 0.45) : isWater ? 1.25 : 0.85;
  } else if (dino.subspecies === 'Spinosaurus') {
    terrainCapMod = tileType === 'WATER' || tileType === 'REEF' ? 1.25 : tileType === 'MUD' ? 0.95 : 1.0;
  } else if (dino.subspecies !== 'Pterodactylus' && dino.subspecies !== 'Pteranodon') {
    if (tileType === 'MUD') terrainCapMod = 0.68;
    else if (tileType === 'WATER') terrainCapMod = 0.62;
    else if (tileType === 'PUDDLE' || tileType === 'REEF') terrainCapMod = 0.90;
  }
  const fullSprintCeiling = Math.max(
    0.012,
    Math.min(0.062, stats.topSpeed * TILE_SPEED_FACTOR * terrainCapMod * tierSpeedModifier * 1.26)
  );
  const curSpeed = Math.hypot(dino.vx || 0, dino.vy || 0);
  const linearFraction = Math.max(0, Math.min(1, curSpeed / fullSprintCeiling));
  const runMom = Math.max(0, Math.min(1, dino.runMomentum || 0));
  // Smoothly blend linear speed (55%) and runMomentum (45%) and never freeze in Yellow so slowing down while holding the joystick smoothly widens the Green zone
  const targetRatio = Math.max(0, Math.min(1, linearFraction * 0.55 + runMom * 0.45));
  const alpha = targetRatio > prev ? 0.032 : 0.068;
  const smoothed = prev + (targetRatio - prev) * alpha;
  const finalRatio = smoothed < 0.002 && targetRatio === 0 ? 0 : smoothed;
  (dino as any)._smoothedSteeringSpeedRatio = finalRatio;
  return finalRatio;
}

export const TILE_SPEED_FACTOR = 0.00138; // Calibrated grounded max speed across all characters (~0.025-0.032 walk, ~0.044-0.052 sprint)

/**
 * Computes the strict authoritative maximum tile speed per 60Hz tick for a dinosaur.
 * Neither the server nor any client is ever permitted to exceed this ceiling.
 */
export function getMaxAllowedTileSpeed(dino: Dino, tileType?: string, isMonsoon?: boolean): number {
  const stats =
    SPECIES_STATS[dino.subspecies || ''] ||
    (dino.species === 'carnivore'
      ? SPECIES_STATS['DefaultCarnivore']
      : dino.species === 'piscivore'
        ? SPECIES_STATS['DefaultPiscivore']
        : SPECIES_STATS['DefaultHerbivore']);

  let terrainCapMod = 1.0;
  if (dino.subspecies === 'Plesiosaurus') {
    const isWater = tileType === 'WATER' || tileType === 'REEF' || tileType === 'PUDDLE' || tileType === 'NEST';
    terrainCapMod = !isMonsoon ? (isWater ? 1.25 : 0.45) : isWater ? 1.25 : 0.85;
  } else if (dino.subspecies === 'Pterodactylus' || dino.subspecies === 'Pteranodon') {
    terrainCapMod = dino.anatomicalDamage?.structuralBroken ? 0.35 : 1.0;
  } else if (dino.subspecies === 'Spinosaurus') {
    terrainCapMod = tileType === 'WATER' || tileType === 'REEF' ? 1.25 : tileType === 'MUD' ? 0.95 : 1.0;
  } else {
    if (tileType === 'MUD') terrainCapMod = 0.68;
    else if (tileType === 'WATER') terrainCapMod = 0.62;
    else if (tileType === 'PUDDLE' || tileType === 'REEF') terrainCapMod = 0.90;
  }

  const tierSpeedModifier =
    dino.tier === 'hatchling'
      ? 0.76
      : dino.tier === 'juvenile'
        ? 0.96
        : dino.tier === 'sub-adult'
          ? 1.08
          : dino.tier === 'ancient'
            ? 0.60
            : dino.tier === 'elder'
              ? 0.95
              : 1.02;

  const hasBrokenBone = Boolean(dino.anatomicalDamage?.limbFractured);
  if (hasBrokenBone) {
    return Math.max(0.004, stats.topSpeed * TILE_SPEED_FACTOR * terrainCapMod * tierSpeedModifier * 0.22);
  }

  const stateStr = String(dino.state || '');
  const isDashBursting = ((dino as any).dashBoostTimer || 0) > 0;
  const isRunningGait =
    !dino.isCrouchWalking &&
    !dino.isLowerCoG &&
    (Boolean(dino.isPlayerRunning) ||
      Boolean((dino as any).isChargingHeavyAttack) ||
      isDashBursting ||
      ((dino.stampedeTimer || 0) > 0) ||
      stateStr === 'running' ||
      stateStr === 'fleeing' ||
      stateStr === 'chasing' ||
      stateStr === 'hunting' ||
      stateStr === 'attacking');

  const runMom = Math.max(0, Math.min(1, dino.runMomentum || 0));
  const walkGaitCap = 0.56;
  const sprintGaitCap = walkGaitCap + runMom * 0.62; // Smoothly ramps from 0.56 (walk) up to 1.18 (full sprint)
  const maxGaitMultiplier =
    dino.isCrouchWalking || dino.isLowerCoG
      ? 0.36
      : isDashBursting
        ? 1.24
        : isRunningGait || runMom > 0.01
          ? Math.max(walkGaitCap, sprintGaitCap)
          : walkGaitCap;
  const hardCeiling = stats.topSpeed * TILE_SPEED_FACTOR * terrainCapMod * tierSpeedModifier * maxGaitMultiplier;
  return Math.max(0.005, Math.min(0.062, hardCeiling));
}

/**
 * Hard-clamps a dinosaur's velocity vector (vx, vy) so its magnitude never exceeds getMaxAllowedTileSpeed.
 */
export function clampDinoToMaxSpeed(dino: Dino, tileType?: string, isMonsoon?: boolean): number {
  if (!dino) return 0;
  if (dino.isEggStage || dino.isNapping || dino.state === 'sleeping') {
    dino.vx = 0;
    dino.vy = 0;
    dino.runMomentum = 0;
    return 0;
  }
  const maxAllowed = getMaxAllowedTileSpeed(dino, tileType, isMonsoon);
  const curMag = Math.hypot(dino.vx || 0, dino.vy || 0);
  if (curMag > maxAllowed && curMag > 0.00001) {
    const scale = maxAllowed / curMag;
    dino.vx = (dino.vx || 0) * scale;
    dino.vy = (dino.vy || 0) * scale;
    return maxAllowed;
  }
  return curMag;
}

export class PhysicsEngine {
  // Apply steering forces and integrate physics for a Dino
  static updateDinoPhysics(dino: Dino, targetYawRate: number, targetThrottle: number, tileType?: string, isMonsoon?: boolean, grid?: any[][]) {
    if (dino.vx === undefined) dino.vx = 0;
    if (dino.vy === undefined) dino.vy = 0;
    if (dino.heading === undefined) dino.heading = 0;
    if (dino.angularVelocity === undefined) dino.angularVelocity = 0;

    // Characters must NOT move while incubating inside an egg, napping, or sleeping
    if (dino.isEggStage || dino.isNapping || dino.state === 'sleeping') {
      dino.vx = 0;
      dino.vy = 0;
      dino.angularVelocity = 0;
      dino.runMomentum = 0;
      (dino as any).throttle = 0;
      return;
    }

    let stats = SPECIES_STATS[dino.subspecies || ''] || (
      dino.species === 'carnivore' ? SPECIES_STATS['DefaultCarnivore'] :
      dino.species === 'piscivore' ? SPECIES_STATS['DefaultPiscivore'] :
      SPECIES_STATS['DefaultHerbivore']
    );
    
    // 1. Current Speed & Normalized Speed Ratio (0.0 = standing still, ~0.55 = walking, 1.0 = max sprint)
    const sizeScale = dino.size ? Math.max(0.25, Math.min(2.5, dino.size)) : 1.0;
    const sizeAgility = Math.max(0.78, Math.min(1.8, 1.0 / Math.pow(sizeScale, 0.32)));
    const traitAgility = (dino as any).turningAgility || 1.0;
    const effectiveMass = Math.max(25, (dino.mass || stats.mass || 1000) * Math.pow(sizeScale, 1.8));

    const maxAllowedSpeed = getMaxAllowedTileSpeed(dino, tileType, isMonsoon);
    const maxPossibleTileSpeed = Math.max(0.025, stats.topSpeed * TILE_SPEED_FACTOR * 1.28);
    const currentSpeed = Math.min(maxAllowedSpeed, Math.hypot(dino.vx, dino.vy));
    const speedRatio =
      typeof (dino as any)._smoothedSteeringSpeedRatio === 'number'
        ? (dino as any)._smoothedSteeringSpeedRatio
        : Math.min(1.0, currentSpeed / maxPossibleTileSpeed);
    (dino as any).speedRatio = speedRatio;

    // Evaluate non-overlapping Green / Yellow / Over-Steer turning zones
    const { greenHalfAngleRad, yellowHalfAngleRad } = getSteeringZonesForSpeed(speedRatio);
    const absTurnAngle =
      dino.turnAngleDiffRad !== undefined
        ? Math.abs(dino.turnAngleDiffRad)
        : Math.abs(targetYawRate) * 1.45;

    const isPlayerPawn = Boolean(dino.isLiveControlled || dino.possessedByControllerId);
    let steeringZone: 'green' | 'yellow' | 'oversteer' = 'green';
    let oversteerSeverity = 0;
    if (isPlayerPawn && (dino.steeringZone === 'green' || dino.steeringZone === 'yellow')) {
      // Respect the hysteresis-stabilized steeringZone already computed by the player controller
      steeringZone = dino.steeringZone;
    } else if (absTurnAngle <= greenHalfAngleRad || (dino.turnAngleDiffRad === undefined && targetThrottle <= 0.02)) {
      steeringZone = 'green';
    } else if (absTurnAngle <= yellowHalfAngleRad) {
      steeringZone = 'yellow';
    } else {
      steeringZone = 'oversteer';
      oversteerSeverity = Math.min(
        1.0,
        (absTurnAngle - yellowHalfAngleRad) / Math.max(0.25, Math.PI - yellowHalfAngleRad)
      );
    }
    dino.steeringZone = steeringZone;

    // Over-steering beyond the maintain-movement threshold (or turning while stationary / barely moving)
    // enables high-agility Turn-in-Place rotation for grounded characters.
    // Flying Pterodactyls must maintain forward speed to stay aloft and cannot pivot in place while airborne!
    const isAirborneFlyer =
      (dino.subspecies === 'Pterodactylus' || dino.subspecies === 'Pteranodon') &&
      ((dino.flightAltitude || 0) > 4 || Boolean((dino as any).isFlying));
    const isHighFlyingFlyer =
      (dino.subspecies === 'Pterodactylus' || dino.subspecies === 'Pteranodon') &&
      (dino.flightAltitude || 0) > 18;
    const isLowSpeedPivot = !isAirborneFlyer && speedRatio < 0.30;
    const isTurnInPlace =
      !isAirborneFlyer &&
      (steeringZone === 'oversteer' || (isLowSpeedPivot && absTurnAngle > greenHalfAngleRad));
    const absYawInput = Math.abs(targetYawRate);
    // Controlled turning curve: gentle when slightly moved, brisk but not overly fast when pushed all the way left or right
    const fullDeflectionBoost = absYawInput > 0.75 ? 1.0 + (absYawInput - 0.75) * 0.22 : 0.86 + absYawInput * 0.18;
    const baseSpeedTurnFactor = isAirborneFlyer
      ? isHighFlyingFlyer
        ? 0.58
        : 0.76
      : isLowSpeedPivot
        ? 0.96 - speedRatio * 0.14
        : Math.max(0.68, 1.02 - speedRatio * 0.30);
    const oversteerTurnAssist = isAirborneFlyer
      ? 0.88
      : steeringZone === 'oversteer' || steeringZone === 'yellow'
        ? (isLowSpeedPivot ? 1.06 : 1.10) + oversteerSeverity * 0.16
        : isLowSpeedPivot
          ? 0.98
          : 0.95;
    const speedTurnFactor = baseSpeedTurnFactor * oversteerTurnAssist * fullDeflectionBoost;

    // GDD Tail Musculature Laceration widens turn radius by 45%; Dazed status reduces turn rate by 45%
    const tailLaceratedPenalty = dino.anatomicalDamage?.tailLacerated ? 0.55 : 1.0;
    const isDazed = Boolean(dino.dazedTimer && dino.dazedTimer > 0);
    const dazedTurnPenalty = isDazed ? 0.55 : 1.0;

    // GDD Weight Pivot (LB / RB banking into turns) tightens turn radius by 25% on slopes/mud
    const isBankingIntoTurn =
      (dino.pivotDir && Math.sign(dino.pivotDir) === Math.sign(targetYawRate)) || Math.abs(targetYawRate) > 0.35;
    const weightPivotTurnBoost =
      isBankingIntoTurn && !dino.anatomicalDamage?.tailLacerated && !isAirborneFlyer ? 1.08 : 1.0;

    // Smoothly interpolate visual rollAngle for 3D low-poly banking
    const targetRoll = Math.max(-0.32, Math.min(0.32, targetYawRate * speedRatio * 0.28));
    dino.rollAngle = (dino.rollAngle || 0) * 0.82 + targetRoll * 0.18;

    // Decrement slide-brake and tail-whip timers
    if (dino.slideBrakeTimer && dino.slideBrakeTimer > 0) dino.slideBrakeTimer--;
    if (dino.tailWhipTimer && dino.tailWhipTimer > 0) dino.tailWhipTimer--;

    // Rapid yaw flick triggers Tail Whip rotational inertia boost (if tail is intact)
    if (Math.abs(targetYawRate) > 0.82 && speedRatio > 0.45 && !dino.anatomicalDamage?.tailLacerated && !dino.tailWhipTimer) {
      dino.tailWhipTimer = 24;
    }
    const tailWhipBoost = dino.tailWhipTimer && dino.tailWhipTimer > 0 ? 1.08 : 1.0;

    const desiredYaw =
      targetYawRate *
      stats.maxYaw *
      sizeAgility *
      Math.min(1.4, traitAgility) *
      speedTurnFactor *
      tailLaceratedPenalty *
      dazedTurnPenalty *
      weightPivotTurnBoost *
      tailWhipBoost;
    
    // Smoothly accelerate and damp angular velocity towards desiredYaw without sudden twitchy snaps
    const yawDiff = desiredYaw - dino.angularVelocity;
    const turnInPlaceAccelBoost = isTurnInPlace ? 1.08 : 0.95 + Math.max(0, absYawInput - 0.65) * 0.25;
    const angularStep =
      stats.angularAccel *
      sizeAgility *
      (0.62 + 0.34 * speedTurnFactor) *
      weightPivotTurnBoost *
      dazedTurnPenalty *
      turnInPlaceAccelBoost *
      PHYSICS_TIMESTEP;
    
    if (Math.abs(yawDiff) < angularStep) {
      dino.angularVelocity = dino.angularVelocity + yawDiff * 0.42;
    } else {
      dino.angularVelocity += Math.sign(yawDiff) * angularStep * 0.78;
    }

    // Pivot lock removed: always update heading smoothly from angularVelocity
    dino.isRotationLocked = false;
    dino.heading += dino.angularVelocity * PHYSICS_TIMESTEP;
    dino.heading = normalizeAngle(dino.heading);

    // 2. Linear Velocity integration (Smooth Ramp-Up From Standstill, Mass/Inertia, Limb Fracture & Mud Trenches)
    let terrainSpeedModifier = 1.0;
    const currentTileObj = grid?.[Math.floor(dino.x)]?.[Math.floor(dino.y)];

    if (dino.subspecies === 'Plesiosaurus') {
      const isWater = tileType === 'WATER' || tileType === 'REEF' || tileType === 'PUDDLE' || tileType === 'NEST';
      if (!isMonsoon) {
        terrainSpeedModifier = isWater ? 1.25 : 0.45;
      } else {
        terrainSpeedModifier = isWater ? 1.25 : 0.85;
      }
    } else if (dino.subspecies === 'Pterodactylus' || dino.subspecies === 'Pteranodon') {
      terrainSpeedModifier = dino.anatomicalDamage?.structuralBroken ? 0.35 : 1.0;
    } else if (dino.subspecies === 'Spinosaurus') {
      if (tileType === 'WATER') terrainSpeedModifier = 1.25;
      else if (tileType === 'MUD') terrainSpeedModifier = 0.95;
      else if (tileType === 'PUDDLE') terrainSpeedModifier = 1.0;
      else terrainSpeedModifier = 1.0;
    } else {
      if (tileType === 'MUD') terrainSpeedModifier = 0.68;
      else if (tileType === 'WATER') terrainSpeedModifier = 0.62;
      else if (tileType === 'PUDDLE') terrainSpeedModifier = 0.90;
    }

    // Check if crossing a deep mud trench carved by an apex stampede
    if (currentTileObj && currentTileObj.mudTrenchDepth && currentTileObj.mudTrenchDepth > 0.1) {
      if (effectiveMass < 2500) {
        const trenchDiff = Math.abs(normalizeAngle(dino.heading - (currentTileObj.mudTrenchAngle || 0)));
        const isPerpendicular = trenchDiff > 0.45 && trenchDiff < Math.PI - 0.45;
        if (isPerpendicular) {
          terrainSpeedModifier *= 0.75;
        }
      }
    }
    
    // PALEOBIOLOGICAL ONTOGENETIC GROWTH STAGE SPEED CALIBRATION
    const tierSpeedModifier =
      dino.tier === 'hatchling'
        ? 0.76
        : dino.tier === 'juvenile'
          ? 0.96
          : dino.tier === 'sub-adult'
            ? 1.08
            : dino.tier === 'ancient'
              ? 0.60
              : dino.tier === 'elder'
                ? 0.95
                : 1.02;

    const maternalBoost = (dino.isMatriarch && dino.maternalFuryTimer && dino.maternalFuryTimer > 0) ? 1.18 : 1.0;
    const sprintMultiplier = (dino as any).maxSprintSpeed ? Math.min(1.18, Math.max(0.85, (dino as any).maxSprintSpeed)) : 1.0;
    const roarBuff = (dino as any).roarBuffTimer && (dino as any).roarBuffTimer > 0 ? 1.10 : 1.0;
    const fearBoost = (dino as any).fearTimer && (dino as any).fearTimer > 0 ? 1.12 : 1.0;
    const combinedBuffMultiplier = Math.min(1.22, sprintMultiplier * maternalBoost * roarBuff * fearBoost);
    
    // STEERING ZONE SPEED MODULATION:
    // - Green zone: 1.0x (full speed increase & acceleration while turning)
    // - Yellow zone: 1.0x (maintains current speed without slowdown)
    // - Over-steering beyond yellow zone: lowers target speed proportionally to over-turn angle
    // - For AI characters making sharp turns (> 0.45 yaw rate), damp linear speed so they pivot onto target heading instead of orbiting in a circle!
    const isAiDino =
      !dino.isLiveControlled && (!dino.playerControlledUntil || Date.now() >= dino.playerControlledUntil);
    const aiTurnBrake =
      isAiDino && !isAirborneFlyer && Math.abs(targetYawRate) > 0.45
        ? Math.max(0.35, 1.0 - (Math.abs(targetYawRate) - 0.45) * 0.95)
        : 1.0;
    const turningSpeedDampener =
      (steeringZone === 'oversteer'
        ? Math.max(isAiDino ? 0.55 : 0.74, 1.0 - oversteerSeverity * (isAiDino ? 0.42 : 0.26))
        : 1.0) * aiTurnBrake;

    // Lower Center of Gravity (B) or Crouch-Walking
    const crouchModifier = (dino.isCrouchWalking || dino.isLowerCoG) ? 0.58 : 1.0;
    // Rotation Lock (Strafing & Walking Backwards) or Joystick Backward Sector uses deliberate 0.44x footwork speed
    const rotationLockModifier = (dino.isRotationLocked || dino.isBackingUp) ? 0.44 : 1.0;

    // Broken bones (Femur/Tibia fracture) or Dazed status
    const hasBrokenBone = Boolean(dino.anatomicalDamage?.limbFractured);
    if (hasBrokenBone || dino.isRotationLocked || dino.isBackingUp || isDazed) {
      dino.isPlayerRunning = false;
      dino.runMomentum = 0;
    }
    const limbFractureModifier = hasBrokenBone ? 0.22 : 1.0;
    const dazedSpeedModifier = isDazed ? 0.62 : 1.0;
    const organHemorrhageModifier = dino.anatomicalDamage?.organHemorrhage ? 0.72 : 1.0;
    const staminaModifier = dino.isExhausted ? 0.50 : (dino.stamina !== undefined && dino.stamina < 15 ? 0.72 : 1.0);
    const grabClamp = dino.grabbedById ? 0.22 : 1.0;
    const slideBrakeModifier = dino.slideBrakeTimer && dino.slideBrakeTimer > 0 ? 0.38 : 1.0;

    // Smooth physics-based Running Momentum ramp-up (0.0 -> 1.0):
    // Maintaining forward movement in the Green zone slowly increases movement speed from walking into running without draining stamina!
    // Takes longer (~6.5-7.5 seconds) so the Green forward sector narrows gradually and predictably.
    const isMaintainingForwardMove =
      !hasBrokenBone &&
      !isDazed &&
      !dino.isRotationLocked &&
      !dino.isBackingUp &&
      !dino.isCrouchWalking &&
      !dino.isLowerCoG &&
      targetThrottle > 0.05 &&
      (steeringZone === 'green' || isAirborneFlyer);

    const isExplicitBurstRun =
      Boolean(dino.isPlayerRunning) ||
      Boolean((dino as any).isChargingHeavyAttack) ||
      ((dino as any).dashBoostTimer || 0) > 0 ||
      ((dino.stampedeTimer || 0) > 0) ||
      (!isPlayerPawn &&
        (dino.state === 'running' ||
          dino.state === 'fleeing' ||
          dino.state === 'hunting'));

    // Only build sprint momentum when explicitly sprinting/charging/dashing (players) or pursuing/fleeing (AI).
    // Normal walking holds steady at walk speed and lets any leftover sprint momentum decay smoothly!
    const shouldBuildSprintMomentum =
      isMaintainingForwardMove && isExplicitBurstRun && !hasBrokenBone && (dino.stamina ?? 100) > 0;

    if (shouldBuildSprintMomentum) {
      // Mass-weighted gradual sprint build-up: light raptors hit top speed in ~1.8s, heavy tanks like Trike/Trex build over ~3.5-4.0s
      const sprintRampPerTick =
        Math.max(0.0038, 0.0112 - Math.log10(Math.max(25, effectiveMass)) * 0.00175) *
        ((dino as any).muscleMass || 1.0);
      if (steeringZone === 'green') {
        dino.runMomentum = Math.min(1.0, (dino.runMomentum || 0) + sprintRampPerTick);
      } else if (steeringZone === 'yellow') {
        dino.runMomentum = Math.max(0, (dino.runMomentum || 0) - 0.002);
      } else {
        const oversteerMomentumBleed = 0.003 + oversteerSeverity * 0.006;
        dino.runMomentum = Math.max(0.2, (dino.runMomentum || 0) - oversteerMomentumBleed);
      }
    } else if (isPlayerPawn && steeringZone === 'yellow' && (currentSpeed > 0.004 || (dino.runMomentum || 0) > 0.02)) {
      dino.runMomentum = Math.max(0, (dino.runMomentum || 0) - 0.006);
    } else if (targetThrottle <= 0.02 && (!isPlayerPawn || currentSpeed < 0.004)) {
      dino.runMomentum = 0;
    } else {
      // Released Sprint while continuing to walk: smoothly ease runMomentum back to 0 (walk pace)
      dino.runMomentum = Math.max(0, (dino.runMomentum || 0) - 0.015);
    }

    const unclampedDesiredSpeed =
      Math.max(0, Math.min(1.25, targetThrottle)) *
      stats.topSpeed *
      TILE_SPEED_FACTOR *
      terrainSpeedModifier *
      combinedBuffMultiplier *
      tierSpeedModifier *
      (dino.isRotationLocked || dino.isBackingUp ? 1.0 : turningSpeedDampener) *
      crouchModifier *
      rotationLockModifier *
      limbFractureModifier *
      dazedSpeedModifier *
      organHemorrhageModifier *
      staminaModifier *
      grabClamp *
      slideBrakeModifier;

    // Strict authoritative cap: desired speed can never exceed maxAllowedSpeed
    const desiredTileSpeed = Math.min(maxAllowedSpeed, unclampedDesiredSpeed);
    
    // GRADUAL ACCELERATION FROM STANDING STILL & STEERING ZONE SPEED BEHAVIOR:
    const speedDiff = desiredTileSpeed - currentSpeed;
    const boneFractureAccelPenalty = hasBrokenBone ? 0.30 : 1.0;
    const massInertiaFactor = Math.max(0.45, Math.min(1.35, 1.45 - Math.log10(effectiveMass) * 0.22));
    // Soft start from standstill (0.40x at 0 speed, ramping up as stride establishes)
    const standstillStartCurve = 0.40 + 0.60 * Math.min(1.0, speedRatio * 2.2);
    const accelPerTick =
      0.00105 *
      massInertiaFactor *
      standstillStartCurve *
      ((dino as any).muscleMass || 1.0) *
      boneFractureAccelPenalty;
    const decelPerTick = 0.0032 * Math.max(0.65, massInertiaFactor);

    let newTileSpeed = currentSpeed;
    // Grounded live players starting from standstill in Yellow turn in place, whereas players who were ALREADY moving forward glide smoothly without losing all forward momentum!
    const isPlayerTurnOnlyZone =
      isPlayerPawn && !isAirborneFlyer && !dino.isBackingUp && steeringZone !== 'green';

    if (targetThrottle <= 0.02 && !isPlayerTurnOnlyZone) {
      // Released input completely: stop cleanly
      if (isPlayerPawn) {
        newTileSpeed = Math.max(0, currentSpeed - decelPerTick * 4.5);
        if (newTileSpeed < 0.012) {
          newTileSpeed = 0;
        }
      } else {
        newTileSpeed = Math.max(0, currentSpeed - decelPerTick * 1.5);
        if (newTileSpeed < 0.004) {
          newTileSpeed = 0;
        }
      }
    } else if (isPlayerTurnOnlyZone) {
      if (currentSpeed <= 0.004 && (dino.runMomentum || 0) <= 0.02) {
        // Stationary turn-in-place in Yellow: no forward movement added from rest
        dino.isPlayerRunning = false;
        dino.runMomentum = 0;
        newTileSpeed = 0;
      } else {
        // Already moving forward when steering into Yellow: preserve forward momentum and coast smoothly while turning!
        const coastDecel = decelPerTick * 0.35;
        newTileSpeed = Math.max(0, currentSpeed - coastDecel);
        if (newTileSpeed < 0.003) {
          newTileSpeed = 0;
          dino.runMomentum = 0;
        }
      }
    } else if (steeringZone === 'green' || (isPlayerPawn && dino.isBackingUp)) {
      // Green zone (or explicit backward sector): full acceleration toward desired speed
      if (speedDiff >= 0) {
        newTileSpeed = Math.min(desiredTileSpeed, currentSpeed + accelPerTick);
      } else {
        newTileSpeed = Math.max(desiredTileSpeed, currentSpeed - decelPerTick);
      }
    } else if (steeringZone === 'yellow') {
      // AI dinosaurs in yellow zone
      const yellowTargetSpeed = Math.max(
        desiredTileSpeed * 0.88,
        Math.min(maxAllowedSpeed, stats.topSpeed * TILE_SPEED_FACTOR * 0.82 * terrainSpeedModifier * tierSpeedModifier)
      );
      if (currentSpeed < yellowTargetSpeed && speedDiff > 0) {
        newTileSpeed = Math.min(yellowTargetSpeed, currentSpeed + accelPerTick * 0.78);
      } else {
        newTileSpeed = Math.max(desiredTileSpeed * 0.88, currentSpeed - decelPerTick * 0.35);
      }
    } else {
      // AI dinosaurs in oversteer
      const minTurnKeepSpeed = desiredTileSpeed * 0.55;
      if (currentSpeed < minTurnKeepSpeed) {
        newTileSpeed = Math.min(desiredTileSpeed, currentSpeed + accelPerTick * 0.65);
      } else if (currentSpeed > desiredTileSpeed) {
        const oversteerDecel = decelPerTick * (0.75 + oversteerSeverity * 0.85);
        newTileSpeed = Math.max(minTurnKeepSpeed, currentSpeed - oversteerDecel);
      } else {
        newTileSpeed = currentSpeed;
      }
    }

    // Final hard clamp so newTileSpeed never exceeds maxAllowedSpeed
    newTileSpeed = Math.max(0, Math.min(maxAllowedSpeed, newTileSpeed));

    if (newTileSpeed <= 0.0001) {
      dino.vx = 0;
      dino.vy = 0;
    } else {
      const moveDir = dino.isBackingUp
        ? normalizeAngle(dino.heading + Math.PI)
        : dino.heading;
      dino.vx = Math.cos(moveDir) * newTileSpeed;
      dino.vy = Math.sin(moveDir) * newTileSpeed;
    }

    // CRATER MARCH GDD MUD/CLAY TRENCH DEFORMATION (exclude flying Pterodactylus):
    const isFlyingPtero =
      dino.subspecies === 'Pterodactylus' &&
      ((dino.flightAltitude || 0) > 4 ||
        ((dino.state as string) !== 'sleeping' &&
          dino.state !== 'eating' &&
          dino.state !== 'drinking' &&
          !dino.isNapping &&
          !dino.isCrouchWalking));
    if (
      !isFlyingPtero &&
      currentTileObj &&
      effectiveMass >= 3800 &&
      (speedRatio > 0.62 || (dino.stampedeTimer && dino.stampedeTimer > 0)) &&
      (tileType === 'MUD' || tileType === 'DIRT' || tileType === 'PUDDLE')
    ) {
      currentTileObj.mudTrenchDepth = Math.min(1.0, (currentTileObj.mudTrenchDepth || 0) + 0.45);
      currentTileObj.mudTrenchAngle = dino.heading;
      currentTileObj.mudTrenchTimer = 900; // Persists for 15 seconds
      currentTileObj.trampledTimer = 900;
    }

    // Apply position with anti-beaching water/reef support for Plesiosaur
    const nextX = dino.x + dino.vx;
    const nextY = dino.y + dino.vy;
    if (dino.subspecies === 'Plesiosaurus' && !isMonsoon && grid) {
      const nextTile = grid[Math.floor(nextX)]?.[Math.floor(nextY)]?.type;
      if (nextTile && nextTile !== 'WATER' && nextTile !== 'REEF' && nextTile !== 'PUDDLE' && nextTile !== 'NEST') {
        dino.vx *= 0.45;
        dino.vy *= 0.45;
      }
    }

    clampDinoToMaxSpeed(dino, tileType, isMonsoon);
    dino.x += dino.vx;
    dino.y += dino.vy;
    (dino as any).throttle = targetThrottle;
  }
  
  static getDinoCollisionBox(dino: Dino): DinoHitbox {
    const dims = SPECIES_COLLISION_DIMS[dino.subspecies || ''] || (
      dino.species === 'carnivore' ? SPECIES_COLLISION_DIMS['DefaultCarnivore'] :
      dino.species === 'piscivore' ? SPECIES_COLLISION_DIMS['DefaultPiscivore'] :
      SPECIES_COLLISION_DIMS['DefaultHerbivore']
    );
    const size = Math.max(0.18, dino.size || 0.45);
    const length = dims.length * size * 0.30;
    const width = dims.width * size * 0.28;
    const radius = Math.max(0.11, dims.radius * size * 0.28);
    
    const heading = dino.heading || 0;
    const cosH = Math.cos(heading);
    const sinH = Math.sin(heading);
    
    // Spacing between front and rear circles of the capsule along torso spine
    const halfSpan = length * 0.24;
    const sphereRadius = Math.max(0.085, width * 0.38);

    return {
      length,
      width,
      radius,
      frontX: dino.x + cosH * halfSpan,
      frontY: dino.y + sinH * halfSpan,
      rearX: dino.x - cosH * halfSpan,
      rearY: dino.y - sinH * halfSpan,
      sphereRadius
    };
  }

  /**
   * Returns structural mass and health stats for a tree or vegetation prop,
   * initializing tr.treeMass, tr.maxHealth, and tr.health if not yet set.
   */
  static getTreeStructuralStats(tr: any): { treeMass: number; maxHealth: number; isSolidTrunk: boolean } {
    const trType = String(tr?.type || '');
    const sz = Math.max(0.35, Number(tr?.size) || 0.85);

    let treeMass = 1200;
    let maxHealth = 260;
    let isSolidTrunk = false;

    if (
      trType === 'grass' ||
      trType === 'flower' ||
      trType === 'clover' ||
      trType === 'mushroom' ||
      trType === 'seed_debris' ||
      trType === 'moss_patch' ||
      trType === 'fern' ||
      trType === 'melon_patch' ||
      trType === 'berry' ||
      trType === 'melon' ||
      trType === 'lily_pad'
    ) {
      treeMass = Math.round(35 * sz);
      maxHealth = Math.round(30 * sz);
      isSolidTrunk = false;
    } else if (
      trType === 'sapling' ||
      trType === 'bush' ||
      trType === 'berry_bush' ||
      trType === 'broadleaf' ||
      trType === 'root_cluster'
    ) {
      treeMass = Math.round((trType === 'sapling' ? 240 : 190) * sz);
      maxHealth = Math.round((trType === 'sapling' ? 90 : 75) * sz);
      isSolidTrunk = false;
    } else if (
      trType === 'fallen_tree' ||
      trType === 'hollow_log' ||
      trType === 'stump' ||
      trType === 'log'
    ) {
      treeMass = Math.round(680 * sz);
      maxHealth = Math.round(170 * sz);
      isSolidTrunk = true;
    } else if (trType === 'dead_tree' || trType === 'birch') {
      treeMass = Math.round((trType === 'dead_tree' ? 920 : 1380) * sz);
      maxHealth = Math.round((trType === 'dead_tree' ? 195 : 280) * sz);
      isSolidTrunk = true;
    } else if (
      trType === 'pine' ||
      trType === 'oak' ||
      trType === 'palm' ||
      trType === 'tree'
    ) {
      treeMass = Math.round(1950 * sz);
      maxHealth = Math.round(390 * sz);
      isSolidTrunk = true;
    } else if (trType === 'wide_canopy' || trType === 'ancient_tree') {
      treeMass = Math.round((trType === 'ancient_tree' ? 4600 : 3400) * sz);
      maxHealth = Math.round((trType === 'ancient_tree' ? 820 : 600) * sz);
      isSolidTrunk = true;
    }

    if (tr && typeof tr === 'object') {
      if (typeof tr.treeMass !== 'number' || !Number.isFinite(tr.treeMass)) {
        tr.treeMass = treeMass;
      }
      if (typeof tr.maxHealth !== 'number' || !Number.isFinite(tr.maxHealth)) {
        tr.maxHealth = maxHealth;
      }
      if (typeof tr.health !== 'number' || !Number.isFinite(tr.health)) {
        tr.health = tr.maxHealth;
      }
      return {
        treeMass: tr.treeMass,
        maxHealth: tr.maxHealth,
        isSolidTrunk,
      };
    }

    return { treeMass, maxHealth, isSolidTrunk };
  }

  private static _treeGridBuckets: Map<number, any[]> = new Map();
  private static _treeGridRef: any[] | null = null;
  private static _treeGridLastLen = -1;
  private static _treeGridLastBuildMs = 0;

  private static _rockGridBuckets: Map<number, any[]> = new Map();
  private static _rockGridRef: any[] | null = null;
  private static _rockGridLastLen = -1;

  static getTreesNear(trees: any[] | undefined, x: number, y: number, bucketRadius = 1): any[] {
    if (!Array.isArray(trees) || trees.length === 0) return [];
    const now = Date.now();
    if (
      this._treeGridRef !== trees ||
      this._treeGridBuckets.size === 0 ||
      now - this._treeGridLastBuildMs > 2500 ||
      Math.abs(this._treeGridLastLen - trees.length) > 25
    ) {
      this._treeGridRef = trees;
      this._treeGridLastLen = trees.length;
      this._treeGridLastBuildMs = now;
      this._treeGridBuckets.clear();
      for (let i = 0; i < trees.length; i++) {
        const tr = trees[i];
        if (!tr || tr.isBroken) continue;
        const bx = Math.floor((tr.x || 0) / 8);
        const by = Math.floor((tr.y || 0) / 8);
        const key = (bx << 8) | (by & 0xff);
        let bucket = this._treeGridBuckets.get(key);
        if (!bucket) {
          bucket = [];
          this._treeGridBuckets.set(key, bucket);
        }
        bucket.push(tr);
      }
    }
    const cx = Math.floor(x / 8);
    const cy = Math.floor(y / 8);
    const rad = Math.max(1, Math.min(3, Math.floor(bucketRadius)));
    const results: any[] = [];
    for (let ox = -rad; ox <= rad; ox++) {
      for (let oy = -rad; oy <= rad; oy++) {
        const key = ((cx + ox) << 8) | ((cy + oy) & 0xff);
        const bucket = this._treeGridBuckets.get(key);
        if (bucket) {
          for (let i = 0; i < bucket.length; i++) {
            const candidate = bucket[i];
            if (candidate && !candidate.isBroken) {
              results.push(candidate);
            }
          }
        }
      }
    }
    return results;
  }

  static getRocksNear(rocks: any[] | undefined, x: number, y: number): any[] {
    if (!Array.isArray(rocks) || rocks.length === 0) return [];
    if (this._rockGridRef !== rocks || this._rockGridLastLen !== rocks.length) {
      this._rockGridRef = rocks;
      this._rockGridLastLen = rocks.length;
      this._rockGridBuckets.clear();
      for (let i = 0; i < rocks.length; i++) {
        const rk = rocks[i];
        if (!rk || (rk.stackIndex && rk.stackIndex > 0)) continue;
        const bx = Math.floor((rk.x || 0) / 8);
        const by = Math.floor((rk.y || 0) / 8);
        const key = (bx << 8) | (by & 0xff);
        let bucket = this._rockGridBuckets.get(key);
        if (!bucket) {
          bucket = [];
          this._rockGridBuckets.set(key, bucket);
        }
        bucket.push(rk);
      }
    }
    const cx = Math.floor(x / 8);
    const cy = Math.floor(y / 8);
    const results: any[] = [];
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        const key = ((cx + ox) << 8) | ((cy + oy) & 0xff);
        const bucket = this._rockGridBuckets.get(key);
        if (bucket) {
          for (let i = 0; i < bucket.length; i++) {
            results.push(bucket[i]);
          }
        }
      }
    }
    return results;
  }

  /**
   * Resolves physical collision with solid terrain rocks (ROCK tiles), tall rocks/cliffs, and solid tree trunks / logs.
   * Compares player/dinosaur impact mass vs tree mass to determine if a tree breaks and falls over,
   * or smoothly slides the dinosaur around the obstacle without velocity spikes.
   */
  static resolveTerrainAndTreeCollisions(dino: Dino, grid?: any[][], trees?: any[], rocks?: any[]) {
    if (!dino || dino.health <= 0 || dino.dead || dino.isEggStage) return;
    // Flying Pterodactylus clears ground rocks and trees
    const isFlying =
      dino.subspecies === 'Pterodactylus' &&
      ((dino.flightAltitude || 0) > 4 || Boolean(dino.isFlying));
    if (isFlying) return;

    const box = this.getDinoCollisionBox(dino);
    const bodyRadius = Math.max(0.10, Math.min(0.28, box.sphereRadius));

    // Determine intended travel direction vector (moveCos, moveSin) for smooth tangential sliding around obstacles
    const rawInVx = dino.playerInputVx || 0;
    const rawInVy = dino.playerInputVy || 0;
    const inVx = dino.isBackingUp ? -rawInVx : rawInVx;
    const inVy = dino.isBackingUp ? -rawInVy : rawInVy;
    const inMag = Math.hypot(inVx, inVy);
    const curVx = dino.vx || 0;
    const curVy = dino.vy || 0;
    const curSpd = Math.hypot(curVx, curVy);
    const effectiveHeading = dino.isBackingUp
      ? normalizeAngle((dino.heading || 0) + Math.PI)
      : dino.isRotationLocked && typeof dino.moveAngleRad === 'number'
        ? dino.moveAngleRad
        : dino.heading || 0;

    const moveCos =
      inMag > 0.0004 ? inVx / inMag : curSpd > 0.0004 ? curVx / curSpd : Math.cos(effectiveHeading);
    const moveSin =
      inMag > 0.0004 ? inVy / inMag : curSpd > 0.0004 ? curVy / curSpd : Math.sin(effectiveHeading);
    const isTryingToMove = inMag > 0.0004 || curSpd > 0.0015 || ((dino as any).throttle || 0) > 0.03;

    // Effective dinosaur impact mass for comparing against tree structural mass
    const baseSpeciesMass = SPECIES_STATS[dino.subspecies || '']?.mass || dino.mass || 1200;
    const tierScale =
      dino.tier === 'hatchling'
        ? 0.16
        : dino.tier === 'juvenile'
          ? 0.44
          : dino.tier === 'sub-adult'
            ? 0.85
            : dino.tier === 'adult'
              ? 1.30
              : dino.tier === 'elder'
                ? 1.85
                : 2.45;
    const sizeScale = Math.pow(Math.max(0.35, dino.size || 0.7), 1.65);
    const effectiveDinoMass = Math.max(45, baseSpeciesMass * tierScale * sizeScale);
    const speedFactor = 0.75 + Math.min(1.35, curSpd / 0.025) * 0.85;
    const sprintBonus =
      (dino.stampedeTimer || 0) > 0
        ? 1.6
        : dino.isPlayerRunning || dino.state === 'running'
          ? 1.28
          : 1.0;
    const dinoImpactMass = effectiveDinoMass * speedFactor * sprintBonus;

    let didTangentialSlideThisTick = false;

    const applyTangentialSlide = (nx: number, ny: number, pen: number, tieSeed: number) => {
      // Radial separation (clamped so dinosaur never teleports across tiles)
      const clampedPen = Math.min(0.18, Math.max(0, pen));
      dino.x += nx * clampedPen * 0.88;
      dino.y += ny * clampedPen * 0.88;

      if (!isTryingToMove || didTangentialSlideThisTick) return;

      // Check if movement vector presses toward the obstacle
      const inwardDot = moveCos * nx + moveSin * ny;
      if (inwardDot < 0.25) {
        didTangentialSlideThisTick = true;
        // Two unit tangent vectors perpendicular to (nx, ny)
        const t1x = -ny;
        const t1y = nx;
        const t2x = ny;
        const t2y = -nx;
        const tDot = moveCos * t1x + moveSin * t1y;
        const pickT1 = Math.abs(tDot) >= 0.035 ? tDot >= 0 : tieSeed >= 0;
        const tx = pickT1 ? t1x : t2x;
        const ty = pickT1 ? t1y : t2y;

        // IMPORTANT: Convert normalized joystick input magnitude (0..1.18) into tile-per-tick units (~0.012..0.034)
        const inputTileSpeed = Math.min(0.034, Math.min(1.0, inMag) * 0.026);
        const baseSlideSpeed = Math.min(0.038, Math.max(curSpd, inputTileSpeed, 0.012));
        const slideStep = Math.min(0.025, Math.max(clampedPen * 0.55, baseSlideSpeed * 0.65));
        dino.x += tx * slideStep;
        dino.y += ty * slideStep;

        // Redirect velocity along the tangent in proper tile-per-tick units
        const preservedSpeed = Math.min(0.038, Math.max(curSpd * 0.90, baseSlideSpeed * 0.78));
        dino.vx = tx * preservedSpeed;
        dino.vy = ty * preservedSpeed;

        // Gently guide heading around the obstacle
        if (!dino.isRotationLocked && !dino.isBackingUp) {
          const tangentAngle = Math.atan2(ty, tx);
          const angleDiff = normalizeAngle(tangentAngle - (dino.heading || 0));
          dino.heading = normalizeAngle(
            (dino.heading || 0) + Math.max(-0.048, Math.min(0.048, angleDiff * 0.28))
          );
        }
      }
    };

    // 1. Check nearby solid Tree Trunks, Saplings & Fallen Logs via spatial hash buckets
    if (Array.isArray(trees) && trees.length > 0) {
      const localTrees = this.getTreesNear(trees, dino.x, dino.y);
      for (let i = 0; i < localTrees.length; i++) {
        const tr = localTrees[i];
        if (!tr || tr.isBroken) continue;
        const dx = dino.x - tr.x;
        if (dx > 1.25 || dx < -1.25) continue;
        const dy = dino.y - tr.y;
        if (dy > 1.25 || dy < -1.25) continue;

        const trType = String(tr.type || '');
        const stats = this.getTreeStructuralStats(tr);
        const isRockInTrees = trType === 'rock' || trType === 'boulder';
        if (!stats.isSolidTrunk && !isRockInTrees) continue;

        const trunkRadius = isRockInTrees
          ? Math.max(0.18, Math.min(0.32, (tr.size || 0.8) * 0.24))
          : trType === 'sapling'
            ? Math.max(0.08, Math.min(0.14, (tr.size || 0.6) * 0.12))
            : trType === 'fallen_tree' || trType === 'hollow_log' || trType === 'stump' || trType === 'log'
              ? Math.max(0.10, Math.min(0.16, (tr.size || 0.8) * 0.12))
              : Math.max(0.13, Math.min(0.24, (tr.size || 0.8) * 0.16));

        const minDist = bodyRadius + trunkRadius;
        const dist = Math.hypot(dx, dy);
        const isCrouching = Boolean(dino.isCrouchWalking || dino.isLowerCoG);
        const isRunning =
          !isCrouching &&
          (Boolean(dino.isPlayerRunning) || dino.state === 'running' || (dino.stampedeTimer || 0) > 0);
        const isCrouchingOrWalking = !isRunning;
        if (dist < minDist) {
          if (trType === 'sapling') {
            if (isRunning) {
              tr.isBroken = true;
              tr.isTrampled = true;
              tr.trampleMode = 'run';
              tr.isSpoiled = true;
              tr.fallAngle = Math.atan2(tr.y - dino.y, tr.x - dino.x);
              tr.brokenAt = Date.now();
              tr.rustleTimer = 28;
              tr.rustleAmount = 1.5;
            } else if (isCrouching) {
              tr.trampleMode = 'crouch';
              tr.trampleTimer = Math.max(tr.trampleTimer || 0, 320);
              tr.isTrampled = true;
              tr.rustleTimer = Math.max(tr.rustleTimer || 0, 20);
              tr.rustleAmount = Math.max(tr.rustleAmount || 0, 0.9);
            } else {
              tr.trampleMode = 'walk';
              tr.trampleTimer = Math.max(tr.trampleTimer || 0, 1800);
              tr.isTrampled = true;
              tr.rustleTimer = Math.max(tr.rustleTimer || 0, 24);
              tr.rustleAmount = Math.max(tr.rustleAmount || 0, 1.2);
            }
            continue;
          }
          if (!isRockInTrees && isTryingToMove && !isCrouchingOrWalking) {
            // Compare dinosaur effective impact mass vs tree structural mass (only when running or stampeding!)
            if (dinoImpactMass >= stats.treeMass) {
              // Dinosaur mass overwhelms tree mass -> tree breaks and falls over away from dinosaur!
              tr.isBroken = true;
              tr.health = 0;
              tr.fallAngle = Math.atan2(tr.y - dino.y, tr.x - dino.x);
              tr.brokenAt = Date.now();
              tr.rustleTimer = 28;
              tr.rustleAmount = 1.5;
              const damp = Math.max(0.78, 1 - (stats.treeMass / Math.max(1, dinoImpactMass)) * 0.16);
              dino.vx = (dino.vx || 0) * damp;
              dino.vy = (dino.vy || 0) * damp;
              continue;
            } else if (dinoImpactMass >= stats.treeMass * 0.48 && curSpd > 0.012) {
              // Heavy impact batters the trunk and reduces structural health
              const impactDmg = (dinoImpactMass / Math.max(1, stats.treeMass)) * 12;
              tr.health = Math.max(0, (tr.health ?? stats.maxHealth) - impactDmg);
              tr.rustleTimer = 16;
              tr.rustleAmount = 1.0;
              if (tr.health <= 0) {
                tr.isBroken = true;
                tr.fallAngle = Math.atan2(tr.y - dino.y, tr.x - dino.x);
                tr.brokenAt = Date.now();
                continue;
              }
            } else {
              tr.rustleTimer = Math.max(tr.rustleTimer || 0, 10);
              tr.rustleAmount = Math.max(tr.rustleAmount || 0, 0.45);
            }
          }

          const pen = minDist - dist;
          const nx = dist > 0.0001 ? dx / dist : -moveCos;
          const ny = dist > 0.0001 ? dy / dist : -moveSin;
          const tieSeed = ((Math.floor(tr.x * 13 + tr.y * 7) % 2) === 0 ? 1 : -1);
          applyTangentialSlide(nx, ny, pen, tieSeed);
        }
      }
    }

    // 2. Check nearby Tall Rocks, Cliffs & Large Boulders via spatial hash buckets
    if (Array.isArray(rocks) && rocks.length > 0) {
      const localRocks = this.getRocksNear(rocks, dino.x, dino.y);
      for (let i = 0; i < localRocks.length; i++) {
        const rk = localRocks[i];
        if (!rk || (rk.stackIndex && rk.stackIndex > 0)) continue;
        const dx = dino.x - rk.x;
        if (dx > 1.45 || dx < -1.45) continue;
        const dy = dino.y - rk.y;
        if (dy > 1.45 || dy < -1.45) continue;

        const sub = String(rk.subType || '');
        const mName = String(rk.modelName || '');
        const isWalkableLandmark =
          mName.includes('Flat') ||
          mName.includes('Stepping') ||
          mName.includes('Pebble') ||
          mName.includes('Arch');
        if (isWalkableLandmark) continue;
        const isTallOrCliff =
          sub === 'tall_rock' ||
          sub === 'cliff' ||
          mName.includes('Tall') ||
          mName.includes('Cliff');
        const isSolidRock =
          isTallOrCliff ||
          sub === 'boulder' ||
          sub === 'rock' ||
          mName.includes('Boulder');
        if (!isSolidRock) continue;

        const rockRadius = isTallOrCliff
          ? Math.max(0.22, Math.min(0.40, (rk.size || 1.0) * 0.24))
          : Math.max(0.14, Math.min(0.28, (rk.size || 0.85) * 0.18));
        const minDist = bodyRadius + rockRadius;
        const dist = Math.hypot(dx, dy);
        if (dist < minDist) {
          const pen = minDist - dist;
          const nx = dist > 0.0001 ? dx / dist : -moveCos;
          const ny = dist > 0.0001 ? dy / dist : -moveSin;
          const tieSeed = ((Math.floor(rk.x * 11 + rk.y * 17) % 2) === 0 ? 1 : -1);
          applyTangentialSlide(nx, ny, pen, tieSeed);
        }
      }
    }

    // 3. Check current & adjacent impassable ROCK tiles (only outer crater rim walls and spires are solid walls)
    if (Array.isArray(grid)) {
      const gridMid = grid.length * 0.5;
      const rimStartDist = gridMid - 4.0;
      const isImpassableRockTile = (cx: number, cy: number, tile: any) => {
        if (!tile || tile.type !== 'ROCK') return false;
        if (tile.isSpire) return true;
        return Math.hypot(cx - gridMid, cy - gridMid) >= rimStartDist;
      };
      const tx = Math.floor(dino.x);
      const ty = Math.floor(dino.y);
      const homeX = dino.homeNest ? Math.floor(dino.homeNest.x) : -999;
      const homeY = dino.homeNest ? Math.floor(dino.homeNest.y) : -999;

      // Safety escape: if a dinosaur ever lands inside an impassable ROCK tile, push it toward the nearest walkable tile
      const curTile = grid[tx]?.[ty];
      if (
        isImpassableRockTile(tx, ty, curTile) &&
        (Math.abs(tx - homeX) > 1 || Math.abs(ty - homeY) > 1)
      ) {
        let bestWalkX = -1;
        let bestWalkY = -1;
        let bestWalkDist = 999;
        for (let rad = 1; rad <= 3; rad++) {
          for (let ox = -rad; ox <= rad; ox++) {
            for (let oy = -rad; oy <= rad; oy++) {
              if (Math.abs(ox) !== rad && Math.abs(oy) !== rad) continue;
              const wx = tx + ox;
              const wy = ty + oy;
              const cand = grid[wx]?.[wy];
              if (cand && !isImpassableRockTile(wx, wy, cand) && (cand.type as string) !== 'BORDER') {
                const centerWx = wx + 0.5;
                const centerWy = wy + 0.5;
                const dToWalk = Math.hypot(centerWx - dino.x, centerWy - dino.y);
                if (dToWalk < bestWalkDist) {
                  bestWalkDist = dToWalk;
                  bestWalkX = centerWx;
                  bestWalkY = centerWy;
                }
              }
            }
          }
          if (bestWalkX >= 0) break;
        }
        if (bestWalkX >= 0 && bestWalkDist > 0.0001) {
          const escNx = (bestWalkX - dino.x) / bestWalkDist;
          const escNy = (bestWalkY - dino.y) / bestWalkDist;
          dino.x += escNx * 0.22;
          dino.y += escNy * 0.22;
        }
      }

      const postTx = Math.floor(dino.x);
      const postTy = Math.floor(dino.y);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const cx = postTx + ox;
          const cy = postTy + oy;
          if (Math.abs(cx - homeX) <= 1 && Math.abs(cy - homeY) <= 1) continue;
          const tile = grid[cx]?.[cy];
          if (!isImpassableRockTile(cx, cy, tile)) continue;
          const closestX = Math.max(cx + 0.08, Math.min(cx + 0.92, dino.x));
          const closestY = Math.max(cy + 0.08, Math.min(cy + 0.92, dino.y));
          const dx = dino.x - closestX;
          const dy = dino.y - closestY;
          const dist = Math.hypot(dx, dy);
          if (dist < bodyRadius && dist > 0.0001) {
            const pen = bodyRadius - dist;
            const nx = dx / dist;
            const ny = dy / dist;
            const tieSeed = ((cx + cy) % 2 === 0 ? 1 : -1);
            applyTangentialSlide(nx, ny, pen, tieSeed);
          }
        }
      }
    }

    // 4. Final speed clamp so collision slides never exceed species max tile speed
    const currentTileType = grid?.[Math.floor(dino.x)]?.[Math.floor(dino.y)]?.type;
    clampDinoToMaxSpeed(dino, currentTileType, false);
  }
  
  static resolveCollisions(dinos: Dino[], callbacks?: any, grid?: any[][], isMonsoon?: boolean, trees?: any[], rocks?: any[]) {
    if (!dinos || dinos.length === 0) return;

    // 1. All grounded dinosaurs (including Hatchlings and Juveniles) collide with Rocks, Tall Rocks, and Trees
    for (let i = 0; i < dinos.length; i++) {
      const d = dinos[i];
      if (!d || d.health <= 0 || d.dead || d.isEggStage) continue;
      this.resolveTerrainAndTreeCollisions(d, grid, trees, rocks);
    }

    if (dinos.length < 2) return;

    // Helper: ONLY Sub-Adult, Adult, and Elder dinosaurs collide with each other!
    // Hatchlings and Juveniles NEVER collide with other dinosaurs.
    const canCollideWithDinos = (d: Dino) =>
      Boolean(
        d &&
          d.health > 0 &&
          !d.dead &&
          !d.isEggStage &&
          (d.tier === 'sub-adult' || d.tier === 'adult' || d.tier === 'elder' || d.tier === 'ancient')
      );

    // Helper: Check if point (tx, ty) is within dinosaur d's forward vision cone (~130 deg FOV)
    const isInForwardViewCone = (observer: Dino, tx: number, ty: number): boolean => {
      if (observer.isNapping || observer.state === 'sleeping') return false;
      const dx = tx - observer.x;
      const dy = ty - observer.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.001) return true;
      const angleToTarget = Math.atan2(dy, dx);
      const heading = observer.heading || 0;
      let diff = angleToTarget - heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const halfFov = (((observer as any).fovAngleDeg || 130) * 0.5 * Math.PI) / 180;
      return Math.abs(diff) <= halfFov;
    };

    // Run 2 relaxation passes for smooth multi-body crowd resolution without jitter
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < dinos.length; i++) {
        const d1 = dinos[i];
        if (!canCollideWithDinos(d1)) continue;
        const box1 = this.getDinoCollisionBox(d1);

        for (let j = i + 1; j < dinos.length; j++) {
          const d2 = dinos[j];
          if (!canCollideWithDinos(d2)) continue;
          
          // High flyers (Pterodactylus soaring > 18 altitude) do not collide with ground entities;
          // Low-flying / water-skimming flyers (<= 18 altitude) DO collide with ground units!
          const isHighFlyer1 = d1.subspecies === 'Pterodactylus' && (d1.flightAltitude || 0) > 18;
          const isHighFlyer2 = d2.subspecies === 'Pterodactylus' && (d2.flightAltitude || 0) > 18;
          if ((isHighFlyer1 && !isHighFlyer2) || (!isHighFlyer1 && isHighFlyer2)) continue;

          // Respect character size ONLY when the other character is in the dinosaur's view cone (or for live player controllers)
          const d1SeesD2 = Boolean(d1.isLiveControlled || d1.possessedByControllerId) || isInForwardViewCone(d1, d2.x, d2.y);
          const d2SeesD1 = Boolean(d2.isLiveControlled || d2.possessedByControllerId) || isInForwardViewCone(d2, d1.x, d1.y);
          if (!d1SeesD2 && !d2SeesD1) continue;

          // Broadphase test based on bounding radii
          const dx = d2.x - d1.x;
          const dy = d2.y - d1.y;
          const distSq = dx * dx + dy * dy;
          const box2 = this.getDinoCollisionBox(d2);
          const broadMin = box1.radius + box2.radius;
          if (distSq > broadMin * broadMin) continue;

          // Narrowphase: Capsule-to-capsule multi-circle test (head, chest/body, rear)
          const p1s = [
            { x: box1.frontX, y: box1.frontY },
            { x: d1.x, y: d1.y },
            { x: box1.rearX, y: box1.rearY }
          ];
          const p2s = [
            { x: box2.frontX, y: box2.frontY },
            { x: d2.x, y: d2.y },
            { x: box2.rearX, y: box2.rearY }
          ];
          
          let maxPenetration = 0;
          let bestNx = 0;
          let bestNy = 0;

          const rSum = box1.sphereRadius + box2.sphereRadius;

          for (const p1 of p1s) {
            for (const p2 of p2s) {
              const cdx = p2.x - p1.x;
              const cdy = p2.y - p1.y;
              const cdist = Math.hypot(cdx, cdy);
              if (cdist < rSum && cdist > 0.001) {
                const pen = rSum - cdist;
                if (pen > maxPenetration) {
                  maxPenetration = pen;
                  bestNx = cdx / cdist;
                  bestNy = cdy / cdist;
                }
              }
            }
          }

          // Fallback ONLY if exactly concentric (distSq <= 0.0001)
          if (maxPenetration <= 0 && distSq <= 0.0001) {
            maxPenetration = rSum;
            bestNx = Math.cos(d1.heading || 0);
            bestNy = Math.sin(d1.heading || 0);
          }

          if (maxPenetration > 0) {
            const isNap1 = Boolean(d1.isNapping || d1.state === 'sleeping') || !d1SeesD2;
            const isNap2 = Boolean(d2.isNapping || d2.state === 'sleeping') || !d2SeesD1;

            // Volumetric mass scaling: heavy dinosaurs push smaller ones
            const baseM1 = SPECIES_STATS[d1.subspecies || '']?.mass || 1000;
            const baseM2 = SPECIES_STATS[d2.subspecies || '']?.mass || 1000;
            const m1 = Math.max(20, baseM1 * Math.pow(d1.size || 1, 2.5));
            const m2 = Math.max(20, baseM2 * Math.pow(d2.size || 1, 2.5));
            const totalM = m1 + m2;

            let p1Weight = m2 / totalM;
            let p2Weight = m1 / totalM;
            if (isNap1 && !isNap2) {
              p1Weight = 0;
              p2Weight = 1.0; // Moving dino yields around non-seeing or sleeping character
            } else if (!isNap1 && isNap2) {
              p1Weight = 1.0;
              p2Weight = 0;
            }

            // Separation displacement with relaxation factor
            const sep = maxPenetration * 0.65;
            if (!isNap1) {
              d1.x -= bestNx * sep * p1Weight;
              d1.y -= bestNy * sep * p1Weight;
            }
            if (!isNap2) {
              d2.x += bestNx * sep * p2Weight;
              d2.y += bestNy * sep * p2Weight;
            }

            // Velocity reflection and damping along the collision normal
            const relVx = (d2.vx || 0) - (d1.vx || 0);
            const relVy = (d2.vy || 0) - (d1.vy || 0);
            const normalVel = relVx * bestNx + relVy * bestNy;
            if (normalVel < 0) {
              const restitution = 0.08;
              const impulse = -(1 + restitution) * normalVel / (1/m1 + 1/m2);
              if (!isNap1) {
                d1.vx = (d1.vx || 0) - (impulse / m1) * bestNx * 0.45;
                d1.vy = (d1.vy || 0) - (impulse / m1) * bestNy * 0.45;
                const t1 = grid?.[Math.floor(d1.x)]?.[Math.floor(d1.y)]?.type;
                clampDinoToMaxSpeed(d1, t1, isMonsoon);
              }
              if (!isNap2) {
                d2.vx = (d2.vx || 0) + (impulse / m2) * bestNx * 0.45;
                d2.vy = (d2.vy || 0) + (impulse / m2) * bestNy * 0.45;
                const t2 = grid?.[Math.floor(d2.x)]?.[Math.floor(d2.y)]?.type;
                clampDinoToMaxSpeed(d2, t2, isMonsoon);
              }
            }

            // Audio bump feedback on strong collisions
            if (Math.abs(normalVel) > 0.35 && Math.random() < 0.08) {
              if (callbacks && callbacks.playSound) callbacks.playSound("hit_soft", d1.x, d1.y);
            }
          }
        }
      }
    }
  }
}

