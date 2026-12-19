import { Dino } from '../types';
import { normalizeAngle } from '../constants';

export type AnatomicalHitZone = 'head' | 'neck' | 'torso' | 'limb' | 'tail' | 'structural';

export interface LocalCapsuleDef {
  zone: AnatomicalHitZone;
  /** Local coordinates in normalized dinosaur length space: +Z = forward (snout), +Y = up, +X = right */
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  radius: number;
  damageMult: number;
  armorMult: number;
  isPrimaryWeapon?: boolean;
}

export interface WorldCapsule3D {
  zone: AnatomicalHitZone;
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  radius: number;
  damageMult: number;
  armorMult: number;
  isPrimaryWeapon?: boolean;
}

export interface SweptHitMatch {
  hit: boolean;
  zone: AnatomicalHitZone;
  distance: number;
  penetration: number;
  impactX: number;
  impactY: number;
  impactZ: number;
  damageMult: number;
  armorMult: number;
  anatomicalTarget: 'limb' | 'organ' | 'tail' | 'structural';
}

export interface AttackFrameProfile {
  windupMs: number;
  activeMs: number;
  recoveryMs: number;
  hitStopMs: number;
  cameraShake: number;
  weaponZone: 'head' | 'tail';
  sweepArcRad: number;
  reachTiles: number;
}

export interface HistoricalDinoPose {
  timestampMs: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  size: number;
  subspecies: string;
  species: string;
  isCrouching: boolean;
  flightAltitude: number;
  pitchRad: number;
  rollRad: number;
}

/**
 * Species-calibrated Path-of-Titans weighty combat frame profiles:
 * Larger mass = longer telegraphed windup, devastating active sweep, heavier hit-stop & shake.
 */
export function getSpeciesAttackFrameProfile(
  subspecies?: string,
  species?: string,
  isHeavy = false
): AttackFrameProfile {
  const sub = String(subspecies || '').toLowerCase();
  const heavyScale = isHeavy ? 1.45 : 1.0;

  if (sub.includes('stego')) {
    return {
      windupMs: Math.round(230 * heavyScale),
      activeMs: Math.round(210 * (isHeavy ? 1.2 : 1.0)),
      recoveryMs: Math.round(320 * heavyScale),
      hitStopMs: isHeavy ? 68 : 42,
      cameraShake: isHeavy ? 0.85 : 0.48,
      weaponZone: 'tail',
      sweepArcRad: isHeavy ? 2.55 : 2.05,
      reachTiles: isHeavy ? 1.55 : 1.28,
    };
  }
  if (sub.includes('ankylo')) {
    return {
      windupMs: Math.round(270 * heavyScale),
      activeMs: Math.round(220 * (isHeavy ? 1.2 : 1.0)),
      recoveryMs: Math.round(360 * heavyScale),
      hitStopMs: isHeavy ? 75 : 48,
      cameraShake: isHeavy ? 0.95 : 0.56,
      weaponZone: 'tail',
      sweepArcRad: isHeavy ? 2.65 : 2.15,
      reachTiles: isHeavy ? 1.48 : 1.22,
    };
  }
  if (sub.includes('trex') || sub.includes('tyranno') || sub.includes('tarbo') || sub.includes('acro')) {
    return {
      windupMs: Math.round(220 * heavyScale),
      activeMs: Math.round(180 * (isHeavy ? 1.15 : 1.0)),
      recoveryMs: Math.round(310 * heavyScale),
      hitStopMs: isHeavy ? 72 : 45,
      cameraShake: isHeavy ? 0.9 : 0.52,
      weaponZone: 'head',
      sweepArcRad: isHeavy ? 1.35 : 1.08,
      reachTiles: isHeavy ? 1.45 : 1.22,
    };
  }
  if (sub.includes('spino') || sub.includes('brachio')) {
    return {
      windupMs: Math.round(250 * heavyScale),
      activeMs: Math.round(200 * (isHeavy ? 1.2 : 1.0)),
      recoveryMs: Math.round(340 * heavyScale),
      hitStopMs: isHeavy ? 70 : 44,
      cameraShake: isHeavy ? 0.88 : 0.5,
      weaponZone: 'head',
      sweepArcRad: isHeavy ? 1.45 : 1.15,
      reachTiles: isHeavy ? 1.58 : 1.32,
    };
  }
  if (sub.includes('trike') || sub.includes('tricera')) {
    return {
      windupMs: Math.round(240 * heavyScale),
      activeMs: Math.round(210 * (isHeavy ? 1.25 : 1.0)),
      recoveryMs: Math.round(320 * heavyScale),
      hitStopMs: isHeavy ? 72 : 46,
      cameraShake: isHeavy ? 0.92 : 0.54,
      weaponZone: 'head',
      sweepArcRad: isHeavy ? 1.25 : 0.98,
      reachTiles: isHeavy ? 1.45 : 1.2,
    };
  }
  if (sub.includes('oviraptor') || sub.includes('deinonychus') || sub.includes('veloci') || sub.includes('ptero')) {
    return {
      windupMs: Math.round(115 * heavyScale),
      activeMs: Math.round(145 * (isHeavy ? 1.15 : 1.0)),
      recoveryMs: Math.round(185 * heavyScale),
      hitStopMs: isHeavy ? 42 : 24,
      cameraShake: isHeavy ? 0.45 : 0.25,
      weaponZone: 'head',
      sweepArcRad: isHeavy ? 1.3 : 1.05,
      reachTiles: isHeavy ? 1.15 : 0.96,
    };
  }

  const isCarn = species === 'carnivore';
  return {
    windupMs: Math.round((isCarn ? 175 : 200) * heavyScale),
    activeMs: Math.round(170 * (isHeavy ? 1.15 : 1.0)),
    recoveryMs: Math.round((isCarn ? 245 : 280) * heavyScale),
    hitStopMs: isHeavy ? 56 : 36,
    cameraShake: isHeavy ? 0.68 : 0.38,
    weaponZone: 'head',
    sweepArcRad: isHeavy ? 1.3 : 1.05,
    reachTiles: isHeavy ? 1.32 : 1.12,
  };
}

/**
 * Anatomical 3D capsule layouts per dinosaur archetype (normalized in tile units for size = 1.0).
 * +Z = snout/forward, +Y = vertical up, +X = right flank.
 */
function getArchetypeLocalCapsules(subspecies?: string, species?: string): LocalCapsuleDef[] {
  const sub = String(subspecies || '').toLowerCase();

  // Armored tail-weapon herbivores (Ankylosaurus / Stegosaurus)
  if (sub.includes('ankylo') || sub.includes('stego')) {
    const isAnkylo = sub.includes('ankylo');
    return [
      { zone: 'head', ax: 0, ay: 0.28, az: 0.36, bx: 0, by: 0.26, bz: 0.54, radius: 0.14, damageMult: isAnkylo ? 0.72 : 1.15, armorMult: isAnkylo ? 0.65 : 0.95 },
      { zone: 'torso', ax: 0, ay: 0.34, az: -0.22, bx: 0, by: 0.38, bz: 0.30, radius: isAnkylo ? 0.30 : 0.26, damageMult: isAnkylo ? 0.55 : 0.88, armorMult: isAnkylo ? 0.5 : 0.75 },
      { zone: 'limb', ax: -0.18, ay: 0.04, az: 0.16, bx: -0.18, by: 0.26, bz: 0.16, radius: 0.11, damageMult: 1.12, armorMult: 1.05 },
      { zone: 'limb', ax: 0.18, ay: 0.04, az: -0.14, bx: 0.18, by: 0.26, bz: -0.14, radius: 0.11, damageMult: 1.12, armorMult: 1.05 },
      { zone: 'tail', ax: 0, ay: 0.28, az: -0.24, bx: 0, by: 0.30, bz: -0.78, radius: isAnkylo ? 0.15 : 0.13, damageMult: 0.85, armorMult: 0.85, isPrimaryWeapon: true },
    ];
  }

  // Ceratopsians (Triceratops — armored frill/head front, vulnerable flanks & rear)
  if (sub.includes('trike') || sub.includes('tricera')) {
    return [
      { zone: 'structural', ax: 0, ay: 0.36, az: 0.34, bx: 0, by: 0.32, bz: 0.64, radius: 0.22, damageMult: 0.55, armorMult: 0.45, isPrimaryWeapon: true },
      { zone: 'torso', ax: 0, ay: 0.38, az: -0.24, bx: 0, by: 0.40, bz: 0.28, radius: 0.28, damageMult: 1.05, armorMult: 0.9 },
      { zone: 'limb', ax: -0.20, ay: 0.05, az: 0.14, bx: -0.20, by: 0.30, bz: 0.14, radius: 0.12, damageMult: 1.18, armorMult: 1.0 },
      { zone: 'limb', ax: 0.20, ay: 0.05, az: -0.16, bx: 0.20, by: 0.30, bz: -0.16, radius: 0.12, damageMult: 1.18, armorMult: 1.0 },
      { zone: 'tail', ax: 0, ay: 0.30, az: -0.26, bx: 0, by: 0.24, bz: -0.60, radius: 0.11, damageMult: 0.9, armorMult: 1.0 },
    ];
  }

  // Long-necked marine swimmers (Plesiosaurus)
  if (sub.includes('plesio')) {
    return [
      { zone: 'head', ax: 0, ay: 0.24, az: 0.56, bx: 0, by: 0.26, bz: 0.74, radius: 0.12, damageMult: 1.25, armorMult: 1.05, isPrimaryWeapon: true },
      { zone: 'neck', ax: 0, ay: 0.18, az: 0.24, bx: 0, by: 0.24, bz: 0.56, radius: 0.10, damageMult: 1.35, armorMult: 1.1 },
      { zone: 'torso', ax: 0, ay: 0.16, az: -0.24, bx: 0, by: 0.18, bz: 0.24, radius: 0.22, damageMult: 1.0, armorMult: 0.95 },
      { zone: 'limb', ax: -0.26, ay: 0.12, az: 0.06, bx: 0.26, by: 0.12, bz: 0.06, radius: 0.11, damageMult: 1.08, armorMult: 1.0 },
      { zone: 'tail', ax: 0, ay: 0.14, az: -0.24, bx: 0, by: 0.12, bz: -0.54, radius: 0.09, damageMult: 0.85, armorMult: 1.0 },
    ];
  }

  // Flyers (Pterodactylus / Pteranodon)
  if (sub.includes('ptero')) {
    return [
      { zone: 'head', ax: 0, ay: 0.24, az: 0.22, bx: 0, by: 0.26, bz: 0.48, radius: 0.11, damageMult: 1.3, armorMult: 1.15, isPrimaryWeapon: true },
      { zone: 'torso', ax: 0, ay: 0.20, az: -0.14, bx: 0, by: 0.22, bz: 0.18, radius: 0.16, damageMult: 1.1, armorMult: 1.1 },
      { zone: 'structural', ax: -0.58, ay: 0.24, az: 0.04, bx: 0.58, by: 0.24, bz: 0.04, radius: 0.10, damageMult: 1.25, armorMult: 1.2 },
    ];
  }

  // Giant Sauropods (Brachiosaurus)
  if (sub.includes('brachio')) {
    return [
      { zone: 'head', ax: 0, ay: 0.98, az: 0.62, bx: 0, by: 1.04, bz: 0.82, radius: 0.16, damageMult: 1.3, armorMult: 0.95, isPrimaryWeapon: true },
      { zone: 'neck', ax: 0, ay: 0.54, az: 0.30, bx: 0, by: 0.96, bz: 0.62, radius: 0.17, damageMult: 1.2, armorMult: 0.9 },
      { zone: 'torso', ax: 0, ay: 0.52, az: -0.32, bx: 0, by: 0.58, bz: 0.34, radius: 0.34, damageMult: 0.9, armorMult: 0.8 },
      { zone: 'limb', ax: -0.22, ay: 0.04, az: 0.18, bx: -0.22, by: 0.48, bz: 0.18, radius: 0.15, damageMult: 1.25, armorMult: 0.95 },
      { zone: 'limb', ax: 0.22, ay: 0.04, az: -0.22, bx: 0.22, by: 0.48, bz: -0.22, radius: 0.15, damageMult: 1.25, armorMult: 0.95 },
      { zone: 'tail', ax: 0, ay: 0.42, az: -0.34, bx: 0, by: 0.30, bz: -0.88, radius: 0.14, damageMult: 0.82, armorMult: 0.9 },
    ];
  }

  // Bipedal theropods & agile carnivores/omnivores (Trex, Spinosaurus, Carnotaurus, Allosaurus, Raptors, Pachy)
  const isCarn = species === 'carnivore' || sub.includes('spino') || sub.includes('trex') || sub.includes('carno');
  return [
    { zone: 'head', ax: 0, ay: 0.46, az: 0.34, bx: 0, by: 0.48, bz: 0.62, radius: 0.16, damageMult: 1.28, armorMult: 1.0, isPrimaryWeapon: true },
    { zone: 'neck', ax: 0, ay: 0.42, az: 0.18, bx: 0, by: 0.46, bz: 0.36, radius: 0.14, damageMult: 1.32, armorMult: 1.05 },
    { zone: 'torso', ax: 0, ay: 0.38, az: -0.22, bx: 0, by: 0.42, bz: 0.22, radius: isCarn ? 0.24 : 0.26, damageMult: 1.0, armorMult: 0.95 },
    { zone: 'limb', ax: -0.15, ay: 0.04, az: -0.02, bx: -0.15, by: 0.34, bz: -0.02, radius: 0.11, damageMult: 1.18, armorMult: 1.05 },
    { zone: 'limb', ax: 0.15, ay: 0.04, az: -0.02, bx: 0.15, by: 0.34, bz: -0.02, radius: 0.11, damageMult: 1.18, armorMult: 1.05 },
    { zone: 'tail', ax: 0, ay: 0.36, az: -0.24, bx: 0, by: 0.32, bz: -0.74, radius: 0.11, damageMult: 0.82, armorMult: 1.0 },
  ];
}

/**
 * Transforms normalized anatomical capsules into 3D world-tile space for authoritative server
 * collision detection AND client debug wireframe verification.
 * World-tile axes: X = tile X (+East), Z = tile Y (+South), Y = vertical elevation in tile units.
 */
export function computeDinoWorldCapsules(
  dino: Partial<Dino>,
  overridePose?: Partial<HistoricalDinoPose>
): WorldCapsule3D[] {
  const x = overridePose?.x ?? Number(dino.x || 0);
  const yTile = overridePose?.y ?? Number(dino.y || 0);
  const baseZElev = overridePose?.z ?? ((overridePose?.flightAltitude ?? dino.flightAltitude ?? 0) * 0.03);
  const heading =
    overridePose?.heading ??
    (typeof dino.heading === 'number' && Number.isFinite(dino.heading)
      ? dino.heading
      : dino.facing === -1
        ? Math.PI
        : 0);
  const size = Math.max(0.24, Math.min(2.2, overridePose?.size ?? Number(dino.size || 0.85)));
  const isCrouching = overridePose?.isCrouching ?? Boolean(dino.isCrouchWalking || dino.isLowerCoG);
  const crouchYScale = isCrouching ? 0.66 : 1.0;

  const cosH = Math.cos(heading);
  const sinH = Math.sin(heading);
  // Forward vector in (tileX, tileY) is (cosH, sinH); Right vector is (-sinH, cosH)
  const localDefs = getArchetypeLocalCapsules(overridePose?.subspecies ?? dino.subspecies, overridePose?.species ?? dino.species);
  const out: WorldCapsule3D[] = [];

  for (let i = 0; i < localDefs.length; i++) {
    const c = localDefs[i];
    const ax = x + (cosH * c.az - sinH * c.ax) * size;
    const ayTile = yTile + (sinH * c.az + cosH * c.ax) * size;
    const azElev = baseZElev + c.ay * size * crouchYScale;

    const bx = x + (cosH * c.bz - sinH * c.bx) * size;
    const byTile = yTile + (sinH * c.bz + cosH * c.bx) * size;
    const bzElev = baseZElev + c.by * size * crouchYScale;

    out.push({
      zone: c.zone,
      ax,
      ay: ayTile,
      az: azElev,
      bx,
      by: byTile,
      bz: bzElev,
      radius: Math.max(0.08, c.radius * size),
      damageMult: c.damageMult,
      armorMult: c.armorMult,
      isPrimaryWeapon: c.isPrimaryWeapon,
    });
  }

  return out;
}

/**
 * Closest distance between two 3D line segments P1-Q1 and P2-Q2 (Ericson, Real-Time Collision Detection).
 * Zero allocations — safe for 60Hz server simulation loops.
 */
export function segmentToSegmentDistance3D(
  p1x: number, p1y: number, p1z: number,
  q1x: number, q1y: number, q1z: number,
  p2x: number, p2y: number, p2z: number,
  q2x: number, q2y: number, q2z: number
): { dist: number; cx: number; cy: number; cz: number } {
  const d1x = q1x - p1x, d1y = q1y - p1y, d1z = q1z - p1z;
  const d2x = q2x - p2x, d2y = q2y - p2y, d2z = q2z - p2z;
  const rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z;
  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;

  let s = 0;
  let t = 0;
  const EPS = 1e-6;

  if (a <= EPS && e <= EPS) {
    s = 0;
    t = 0;
  } else if (a <= EPS) {
    s = 0;
    t = Math.max(0, Math.min(1, f / e));
  } else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= EPS) {
      t = 0;
      s = Math.max(0, Math.min(1, -c / a));
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const denom = a * e - b * b;
      if (denom !== 0) {
        s = Math.max(0, Math.min(1, (b * f - c * e) / denom));
      } else {
        s = 0;
      }
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.max(0, Math.min(1, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.max(0, Math.min(1, (b - c) / a));
      }
    }
  }

  const c1x = p1x + d1x * s;
  const c1y = p1y + d1y * s;
  const c1z = p1z + d1z * s;
  const c2x = p2x + d2x * t;
  const c2y = p2y + d2y * t;
  const c2z = p2z + d2z * t;

  const dx = c1x - c2x;
  const dy = c1y - c2y;
  const dz = c1z - c2z;
  return {
    dist: Math.sqrt(dx * dx + dy * dy + dz * dz),
    cx: (c1x + c2x) * 0.5,
    cy: (c1y + c2y) * 0.5,
    cz: (c1z + c2z) * 0.5,
  };
}

/**
 * Evaluates a swept 3D skeletal combat strike from an attacker's active weapon bone
 * (head/jaw/horns or tail club/thagomizer) against all 3D anatomical hurtbox capsules of a defender.
 * Supports optional server-side lag-compensated historical defender pose!
 */
export function evaluateSweptBoneCombatHit(
  attacker: Partial<Dino>,
  defender: Partial<Dino>,
  options?: {
    isHeavy?: boolean;
    aimAngleRad?: number;
    defenderHistoricalPose?: Partial<HistoricalDinoPose>;
  }
): SweptHitMatch {
  const isHeavy = Boolean(options?.isHeavy);
  const frameProfile = getSpeciesAttackFrameProfile(attacker.subspecies, attacker.species, isHeavy);
  const atkSize = Math.max(0.28, Math.min(2.2, Number(attacker.size || 0.85)));
  const atkHeading =
    typeof attacker.heading === 'number' && Number.isFinite(attacker.heading)
      ? attacker.heading
      : attacker.facing === -1
        ? Math.PI
        : 0;
  const atkAim =
    typeof options?.aimAngleRad === 'number' && Number.isFinite(options.aimAngleRad)
      ? options.aimAngleRad
      : frameProfile.weaponZone === 'tail'
        ? normalizeAngle(atkHeading + Math.PI)
        : atkHeading;

  const atkX = Number(attacker.x || 0);
  const atkY = Number(attacker.y || 0);
  const atkZ = ((attacker.flightAltitude || 0) * 0.03) + 0.36 * atkSize * (attacker.isCrouchWalking || attacker.isLowerCoG ? 0.68 : 1.0);

  // Swept arc: sample 3 chords across the active swing arc so fast tail whips / biting lunges never tunnel
  const halfSweep = frameProfile.sweepArcRad * 0.5;
  const reach = frameProfile.reachTiles * Math.max(0.68, Math.min(1.55, atkSize * 1.12));
  const weaponRadius = Math.max(0.18, (isHeavy ? 0.28 : 0.21) * atkSize);

  const defCapsules = computeDinoWorldCapsules(defender, options?.defenderHistoricalPose);
  let bestHit: SweptHitMatch | null = null;

  const sweepAngles =
    frameProfile.weaponZone === 'tail'
      ? [atkAim - halfSweep * 0.72, atkAim, atkAim + halfSweep * 0.72]
      : [atkAim - halfSweep * 0.35, atkAim, atkAim + halfSweep * 0.35];

  for (let s = 0; s < sweepAngles.length; s++) {
    const ang = sweepAngles[s];
    const startDist = 0.22 * atkSize;
    const p1x = atkX + Math.cos(ang) * startDist;
    const p1y = atkY + Math.sin(ang) * startDist;
    const q1x = atkX + Math.cos(ang) * reach;
    const q1y = atkY + Math.sin(ang) * reach;

    for (let cIdx = 0; cIdx < defCapsules.length; cIdx++) {
      const cap = defCapsules[cIdx];
      const res = segmentToSegmentDistance3D(
        p1x, p1y, atkZ,
        q1x, q1y, atkZ,
        cap.ax, cap.ay, cap.az,
        cap.bx, cap.by, cap.bz
      );
      const combinedRad = weaponRadius + cap.radius;
      if (res.dist <= combinedRad) {
        const penetration = combinedRad - res.dist;
        if (!bestHit || penetration > bestHit.penetration) {
          const anatomicalTarget: SweptHitMatch['anatomicalTarget'] =
            cap.zone === 'limb'
              ? 'limb'
              : cap.zone === 'tail'
                ? 'tail'
                : cap.zone === 'structural'
                  ? 'structural'
                  : 'organ';
          bestHit = {
            hit: true,
            zone: cap.zone,
            distance: res.dist,
            penetration,
            impactX: res.cx,
            impactY: res.cy,
            impactZ: res.cz,
            damageMult: cap.damageMult,
            armorMult: cap.armorMult,
            anatomicalTarget,
          };
        }
      }
    }
  }

  if (bestHit) return bestHit;
  return {
    hit: false,
    zone: 'torso',
    distance: 999,
    penetration: 0,
    impactX: Number(defender.x || 0),
    impactY: Number(defender.y || 0),
    impactZ: 0.35,
    damageMult: 1.0,
    armorMult: 1.0,
    anatomicalTarget: 'organ',
  };
}

/**
 * Server-Side Lag Compensation Ring Buffer (500ms pose history per dinosaur).
 * Allows authoritative melee strikes to rewind defender hurtboxes to the exact client
 * attack timestamp (clamped to MAX_REWIND_MS = 250ms to prevent high-ping abuse).
 */
export class SkeletalLagHistoryBuffer {
  private readonly maxHistoryMs = 550;
  private readonly maxRewindMs = 250;
  private readonly historyByDino = new Map<string, HistoricalDinoPose[]>();

  recordFrame(nowMs: number, dinos: Dino[]) {
    this.recordTick(dinos, nowMs);
  }

  recordTick(dinos: Dino[], nowMs: number) {
    const activeIds = new Set<string>();
    for (let i = 0; i < dinos.length; i++) {
      const d = dinos[i];
      if (!d || !d.id || d.dead || d.health <= 0) continue;
      activeIds.add(d.id);
      let ring = this.historyByDino.get(d.id);
      if (!ring) {
        ring = [];
        this.historyByDino.set(d.id, ring);
      }
      ring.push({
        timestampMs: nowMs,
        x: d.x,
        y: d.y,
        z: (d.flightAltitude || 0) * 0.03,
        heading: typeof d.heading === 'number' ? d.heading : 0,
        size: d.size || 0.85,
        subspecies: d.subspecies || 'Trex',
        species: d.species || 'carnivore',
        isCrouching: Boolean(d.isCrouchWalking || d.isLowerCoG),
        flightAltitude: d.flightAltitude || 0,
        pitchRad: 0,
        rollRad: d.rollAngle || 0,
      });
      const cutoff = nowMs - this.maxHistoryMs;
      while (ring.length > 2 && ring[0].timestampMs < cutoff) {
        ring.shift();
      }
    }
    if (this.historyByDino.size > activeIds.size + 40) {
      for (const id of this.historyByDino.keys()) {
        if (!activeIds.has(id)) {
          this.historyByDino.delete(id);
        }
      }
    }
  }

  samplePoseAt(dinoId: string, targetMs: number, nowMs: number): HistoricalDinoPose | null {
    const ring = this.historyByDino.get(dinoId);
    if (!ring || ring.length === 0) return null;
    const clampedTarget = Math.max(nowMs - this.maxRewindMs, Math.min(nowMs, targetMs));
    if (clampedTarget <= ring[0].timestampMs) return ring[0];
    const last = ring[ring.length - 1];
    if (clampedTarget >= last.timestampMs) return last;

    for (let i = ring.length - 1; i > 0; i--) {
      const b = ring[i];
      const a = ring[i - 1];
      if (clampedTarget >= a.timestampMs && clampedTarget <= b.timestampMs) {
        const span = Math.max(1, b.timestampMs - a.timestampMs);
        const t = (clampedTarget - a.timestampMs) / span;
        const hDiff = normalizeAngle(b.heading - a.heading);
        return {
          timestampMs: clampedTarget,
          x: a.x + (b.x - a.x) * t,
          y: a.y + (b.y - a.y) * t,
          z: a.z + (b.z - a.z) * t,
          heading: normalizeAngle(a.heading + hDiff * t),
          size: a.size + (b.size - a.size) * t,
          subspecies: b.subspecies,
          species: b.species,
          isCrouching: t < 0.5 ? a.isCrouching : b.isCrouching,
          flightAltitude: a.flightAltitude + (b.flightAltitude - a.flightAltitude) * t,
          pitchRad: a.pitchRad + (b.pitchRad - a.pitchRad) * t,
          rollRad: a.rollRad + (b.rollRad - a.rollRad) * t,
        };
      }
    }
    return last;
  }

  clear() {
    this.historyByDino.clear();
  }
}
