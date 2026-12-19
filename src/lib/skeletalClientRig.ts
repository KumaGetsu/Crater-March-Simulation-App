import * as THREE from 'three';
import { Dino } from '../types';
import { computeDinoWorldCapsules, getSpeciesAttackFrameProfile, WorldCapsule3D } from './skeletalRig';
import { TILE_WORLD_SIZE, tileToWorldXZ, getTerrainWorldY } from './environmentBlocks3D';

export interface MappedDinoSkeleton {
  rootBone: THREE.Object3D | null;
  pelvisBone: THREE.Object3D | null;
  spineBones: THREE.Object3D[];
  neckBones: THREE.Object3D[];
  headBone: THREE.Object3D | null;
  jawBone: THREE.Object3D | null;
  tailBones: THREE.Object3D[];
  leftLegBones: THREE.Object3D[];
  rightLegBones: THREE.Object3D[];
  wingBones: THREE.Object3D[];
  boneCount: number;
  hasNativePBRTextures: boolean;
  restQuats: Map<THREE.Object3D, THREE.Quaternion>;
  headBoneName: string;
  tailBoneName: string;
}

/**
 * Automatically inspects ANY uploaded rigged GLB (Blender, Rigify, Mixamo, Meshy, Tripo, custom armatures)
 * and extracts standardized bone chains + rest pose quaternions for animation blending, terrain IK, and hitboxes.
 */
export function mapDinoSkeletonHierarchy(root: THREE.Object3D): MappedDinoSkeleton {
  let rootBone: THREE.Object3D | null = null;
  let pelvisBone: THREE.Object3D | null = null;
  let headBone: THREE.Object3D | null = null;
  let jawBone: THREE.Object3D | null = null;
  let bestHeadScore = 0;
  let bestTailBone: THREE.Object3D | null = null;
  let bestTailScore = 0;

  const spineBones: THREE.Object3D[] = [];
  const neckBones: THREE.Object3D[] = [];
  const tailBones: THREE.Object3D[] = [];
  const leftLegBones: THREE.Object3D[] = [];
  const rightLegBones: THREE.Object3D[] = [];
  const wingBones: THREE.Object3D[] = [];
  const restQuats = new Map<THREE.Object3D, THREE.Quaternion>();

  let boneCount = 0;
  let hasNativePBRTextures = false;

  root.traverse((child: any) => {
    if (child.isMesh && child.material) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m && (m.userData?.hasNativeGlbTexture || m.normalMap || m.roughnessMap || m.aoMap)) {
          hasNativePBRTextures = true;
        }
      }
    }

    const rawName = String(child.name || '').trim();
    const lower = rawName.toLowerCase();
    const isBone = Boolean(child.isBone);
    if (isBone) {
      boneCount++;
      restQuats.set(child, child.quaternion.clone());
    }
    if (!rawName) return;

    const boneBonus = isBone ? 14 : 0;

    if (!rootBone && /\b(root|armature|hips_root|master)\b/i.test(lower)) {
      rootBone = child;
    }
    if (!pelvisBone && /\b(pelvis|hips|hip|cog|waist)\b/i.test(lower)) {
      pelvisBone = child;
    }
    if (/spine|chest|torso|back|rib|thorax/i.test(lower) && !/spino/i.test(lower)) {
      spineBones.push(child);
    }
    if (/neck|cervical/i.test(lower)) {
      neckBones.push(child);
    }
    if (/jaw|mandible|lower_jaw|mouth/i.test(lower)) {
      jawBone = child;
    }

    let hScore = 0;
    if (/\bhead\b|head[_.\s-]*[0-9]|rig.*head|def.*head|bip.*head/i.test(lower) || lower.includes('head')) {
      hScore = 44 + boneBonus;
    } else if (/skull|cranium|head_end|head_tip/i.test(lower)) {
      hScore = 36 + boneBonus;
    } else if (/horn|snout|beak|crest/i.test(lower)) {
      hScore = 30 + boneBonus;
    }
    if (hScore > bestHeadScore) {
      bestHeadScore = hScore;
      headBone = child;
    }

    if (/tail|club|thagomizer|caudal/i.test(lower)) {
      tailBones.push(child);
      let tScore = 25 + boneBonus;
      if (/club|thagomizer|spike|tail_end|tail_tip|tailend|tailtip/i.test(lower)) tScore = 46 + boneBonus;
      else if (/tail[_.\s-]*[456789]/i.test(lower)) tScore = 38 + boneBonus;
      else if (/tail[_.\s-]*[23]/i.test(lower)) tScore = 32 + boneBonus;
      if (tScore > bestTailScore) {
        bestTailScore = tScore;
        bestTailBone = child;
      }
    }

    if (/wing|pinion|patagium/i.test(lower)) {
      wingBones.push(child);
    } else if (/leg|thigh|femur|tibia|shin|foot|ankle|calf|toe|flipper/i.test(lower)) {
      if (/(^|[._\s-])(l|left)([._\s-]|$)|left/i.test(lower)) {
        leftLegBones.push(child);
      } else if (/(^|[._\s-])(r|right)([._\s-]|$)|right/i.test(lower)) {
        rightLegBones.push(child);
      }
    }
  });

  if (!headBone && neckBones.length > 0) {
    headBone = neckBones[neckBones.length - 1];
  }
  if (headBone && !restQuats.has(headBone)) {
    restQuats.set(headBone, headBone.quaternion.clone());
  }
  if (bestTailBone && !restQuats.has(bestTailBone)) {
    restQuats.set(bestTailBone, bestTailBone.quaternion.clone());
  }

  return {
    rootBone,
    pelvisBone,
    spineBones,
    neckBones,
    headBone,
    jawBone,
    tailBones,
    leftLegBones,
    rightLegBones,
    wingBones,
    boneCount,
    hasNativePBRTextures,
    restQuats,
    headBoneName: headBone ? headBone.name : 'Head',
    tailBoneName: bestTailBone ? bestTailBone.name : (tailBones[tailBones.length - 1]?.name || 'Tail'),
  };
}

export type AnimLocomotionState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'crouch'
  | 'swim'
  | 'fly'
  | 'sleep'
  | 'attack'
  | 'heavy_attack'
  | 'roar'
  | 'eat'
  | 'dead';

/**
 * Multi-layer AnimationMixer State Machine with smooth locomotion crossfading,
 * stride cadence scaling, combat windup/active/recovery timing, and graceful clip fallback.
 */
export class DinoAnimationController {
  public readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<AnimLocomotionState, THREE.AnimationAction>();
  private activeState: AnimLocomotionState = 'idle';
  private activeAction: THREE.AnimationAction | null = null;
  private lastAttackStartedAt = 0;

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.mixer = new THREE.AnimationMixer(root);
    if (!clips || clips.length === 0) return;

    const findClip = (patterns: RegExp[], fallback?: THREE.AnimationClip): THREE.AnimationClip | undefined => {
      for (const rx of patterns) {
        const found = clips.find((c) => rx.test(c.name));
        if (found) return found;
      }
      return fallback;
    };

    const idleClip = findClip([/^idle$/i, /idle|stand|breath/i], clips[0]);
    const walkClip = findClip([/^walk$/i, /walk|stride|trot|locomotion/i], idleClip);
    const runClip = findClip([/^run$/i, /run|sprint|gallop|charge/i], walkClip);
    const crouchClip = findClip([/crouch|sneak|stalk/i], walkClip);
    const swimClip = findClip([/swim|paddle|dive/i], walkClip);
    const flyClip = findClip([/fly|flight|glide|flap|soar/i], walkClip);
    const sleepClip = findClip([/sleep|nap|rest|sit|lay/i], idleClip);
    const attackClip = findClip([/^attack$/i, /bite|attack|strike|chomp|tail_attack|swipe/i], walkClip);
    const heavyAttackClip = findClip([/heavy|charge|slam|smash|ram|gore/i], attackClip);
    const roarClip = findClip([/roar|call|threat|vocal|scream/i], attackClip);
    const eatClip = findClip([/eat|feed|drink|graze/i], attackClip);
    const deadClip = findClip([/^dead$/i, /dead|death|die|collapse/i], idleClip);

    const mapping: Array<[AnimLocomotionState, THREE.AnimationClip | undefined, boolean]> = [
      ['idle', idleClip, true],
      ['walk', walkClip, true],
      ['run', runClip, true],
      ['crouch', crouchClip, true],
      ['swim', swimClip, true],
      ['fly', flyClip, true],
      ['sleep', sleepClip, true],
      ['attack', attackClip, false],
      ['heavy_attack', heavyAttackClip, false],
      ['roar', roarClip, false],
      ['eat', eatClip, true],
      ['dead', deadClip, false],
    ];

    for (const [key, clip, loops] of mapping) {
      if (!clip) continue;
      const action = this.mixer.clipAction(clip);
      action.loop = loops ? THREE.LoopRepeat : THREE.LoopOnce;
      action.clampWhenFinished = !loops;
      this.actions.set(key, action);
    }

    const startAct = this.actions.get('idle') || this.actions.values().next().value;
    if (startAct) {
      startAct.reset().setEffectiveWeight(1).play();
      this.activeAction = startAct;
    }
  }

  update(
    delta: number,
    dino: Dino,
    ctx: {
      isFlyer: boolean;
      isAirborne: boolean;
      isFloatingInWater: boolean;
      nowMs: number;
    }
  ): { attackPhase: 'none' | 'windup' | 'active' | 'recovery'; attackProgress: number } {
    this.mixer.update(delta);

    const speed = Math.hypot(dino.vx || 0, dino.vy || 0);
    const size = Math.max(0.3, dino.size || 1.0);
    const strideCadence = 1.0 / Math.sqrt(size);

    let attackPhase: 'none' | 'windup' | 'active' | 'recovery' = 'none';
    let attackProgress = 0;
    const cone = dino.lastAttackCone;
    if (cone && ctx.nowMs < cone.expiresAt) {
      const profile = getSpeciesAttackFrameProfile(dino.subspecies, dino.species, Boolean(cone.isHeavy));
      const elapsed = Math.max(0, ctx.nowMs - cone.startedAt);
      const total = Math.max(120, profile.windupMs + profile.activeMs + profile.recoveryMs);
      attackProgress = Math.max(0, Math.min(1, elapsed / total));
      if (elapsed < profile.windupMs) attackPhase = 'windup';
      else if (elapsed < profile.windupMs + profile.activeMs) attackPhase = 'active';
      else attackPhase = 'recovery';
    }

    let desiredState: AnimLocomotionState = 'idle';
    if (dino.dead || dino.state === 'dead') {
      desiredState = 'dead';
    } else if (dino.isNapping || dino.state === 'sleeping') {
      desiredState = 'sleep';
    } else if (attackPhase !== 'none' || dino.state === 'attacking' || (dino.state as string) === 'fighting') {
      desiredState = cone?.isHeavy ? 'heavy_attack' : 'attack';
    } else if (dino.state === 'roaring') {
      desiredState = 'roar';
    } else if (dino.state === 'eating' || dino.state === 'drinking') {
      desiredState = 'eat';
    } else if (ctx.isFlyer && ctx.isAirborne) {
      desiredState = 'fly';
    } else if (ctx.isFloatingInWater) {
      desiredState = 'swim';
    } else if ((dino.isCrouchWalking || dino.isLowerCoG) && speed > 0.002) {
      desiredState = 'crouch';
    } else if (
      speed > 0.032 ||
      dino.state === 'running' ||
      dino.state === 'fleeing' ||
      dino.state === 'hunting' ||
      (dino.runMomentum || 0) > 0.55
    ) {
      desiredState = 'run';
    } else if (speed > 0.0025 || dino.state === 'walking') {
      desiredState = 'walk';
    }

    const attackRestarted =
      (desiredState === 'attack' || desiredState === 'heavy_attack') &&
      cone &&
      cone.startedAt !== this.lastAttackStartedAt;

    if (desiredState !== this.activeState || attackRestarted) {
      if (cone && (desiredState === 'attack' || desiredState === 'heavy_attack')) {
        this.lastAttackStartedAt = cone.startedAt;
      }
      const nextAction = this.actions.get(desiredState) || this.actions.get('idle') || null;
      const fadeDur =
        desiredState === 'attack' || desiredState === 'heavy_attack'
          ? 0.09
          : desiredState === 'dead'
            ? 0.16
            : desiredState === 'sleep'
              ? 0.35
              : 0.22;

      if (nextAction) {
        if (this.activeAction && this.activeAction !== nextAction) {
          this.activeAction.fadeOut(fadeDur);
          nextAction.reset().setEffectiveWeight(1).fadeIn(fadeDur).play();
        } else {
          nextAction.reset().setEffectiveWeight(1).play();
        }
        this.activeAction = nextAction;
      }
      this.activeState = desiredState;
    }

    if (this.activeAction) {
      const hasDistinctRun = this.actions.get('run') !== this.actions.get('walk');
      switch (this.activeState) {
        case 'sleep':
          this.activeAction.timeScale = ctx.isFloatingInWater ? 0.42 : 0.52;
          break;
        case 'swim':
          this.activeAction.timeScale = speed > 0.0025 ? Math.max(1.0, Math.min(2.1, speed * 26 * strideCadence)) : 0.68;
          break;
        case 'fly':
          this.activeAction.timeScale = Math.max(1.05, Math.min(2.2, 1.15 + speed * 20));
          break;
        case 'crouch':
          this.activeAction.timeScale = Math.max(0.75, Math.min(1.45, speed * 20 * strideCadence));
          break;
        case 'run':
          this.activeAction.timeScale = hasDistinctRun
            ? Math.max(0.95, Math.min(1.85, speed * 22 * strideCadence))
            : Math.max(1.75, Math.min(3.4, speed * 32 * strideCadence));
          break;
        case 'walk':
          this.activeAction.timeScale = Math.max(0.85, Math.min(2.2, (speed > 0.004 ? speed * 24 : 1.15) * strideCadence));
          break;
        case 'attack':
          this.activeAction.timeScale = 1.55;
          break;
        case 'heavy_attack':
          this.activeAction.timeScale = 1.18;
          break;
        case 'roar':
          this.activeAction.timeScale = 1.05;
          break;
        case 'dead':
          this.activeAction.timeScale = 1.0;
          break;
        default:
          this.activeAction.timeScale = 1.08;
      }
    }

    return { attackPhase, attackProgress };
  }

  stopAll() {
    this.mixer.stopAllAction();
  }

  dispose() {
    this.mixer.stopAllAction();
  }
}

/**
 * Samples 4 points around a dinosaur's ground footprint to compute smooth terrain slope pitch & roll
 * so rigged models conform naturally to caldera hillsides, cliffs, and riverbanks instead of clipping.
 */
export function computeTerrainSlopePitchRoll(
  state: any,
  dinoX: number,
  dinoY: number,
  headingRad: number,
  footprintSpanTiles = 0.55
): { pitchRad: number; rollRad: number } {
  const cosH = Math.cos(headingRad);
  const sinH = Math.sin(headingRad);
  const rx = -sinH;
  const ry = cosH;

  const yFront = getTerrainWorldY(state, dinoX + cosH * footprintSpanTiles, dinoY + sinH * footprintSpanTiles, false);
  const yBack = getTerrainWorldY(state, dinoX - cosH * footprintSpanTiles, dinoY - sinH * footprintSpanTiles, false);
  const yRight = getTerrainWorldY(state, dinoX + rx * footprintSpanTiles * 0.65, dinoY + ry * footprintSpanTiles * 0.65, false);
  const yLeft = getTerrainWorldY(state, dinoX - rx * footprintSpanTiles * 0.65, dinoY - ry * footprintSpanTiles * 0.65, false);

  const worldSpan = footprintSpanTiles * 2 * TILE_WORLD_SIZE;
  const sideSpan = footprintSpanTiles * 1.3 * TILE_WORLD_SIZE;

  const pitchRad = Math.max(-0.46, Math.min(0.46, -Math.atan2(yFront - yBack, worldSpan)));
  const rollRad = Math.max(-0.34, Math.min(0.34, Math.atan2(yLeft - yRight, sideSpan)));
  return { pitchRad, rollRad };
}

// Reusable geometry/material pool for optional 3D Skeletal Hitbox Debug Visualizer
const debugCapGeo = new THREE.CapsuleGeometry(1, 1, 4, 8);
const debugMatByZone: Record<string, THREE.MeshBasicMaterial> = {
  head: new THREE.MeshBasicMaterial({ color: 0xf59e0b, wireframe: true, transparent: true, opacity: 0.72 }),
  neck: new THREE.MeshBasicMaterial({ color: 0xfb923c, wireframe: true, transparent: true, opacity: 0.65 }),
  torso: new THREE.MeshBasicMaterial({ color: 0x22c55e, wireframe: true, transparent: true, opacity: 0.55 }),
  limb: new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.58 }),
  tail: new THREE.MeshBasicMaterial({ color: 0x06b6d4, wireframe: true, transparent: true, opacity: 0.65 }),
  structural: new THREE.MeshBasicMaterial({ color: 0xa855f7, wireframe: true, transparent: true, opacity: 0.68 }),
  weaponActive: new THREE.MeshBasicMaterial({ color: 0xef4444, wireframe: true, transparent: true, opacity: 0.88 }),
};
const _dbgA = new THREE.Vector3();
const _dbgB = new THREE.Vector3();
const _dbgDir = new THREE.Vector3();
const _dbgUp = new THREE.Vector3(0, 1, 0);
const _dbgQuat = new THREE.Quaternion();

/**
 * Updates or creates a lightweight 3D wireframe capsule overlay showing exact server/client skeletal hitboxes.
 * Toggleable via `window.__CRATER_DEBUG_HITBOXES = true` or the Settings Drawer!
 */
export function syncHitboxDebugGroup(
  scene: THREE.Scene,
  debugGroupRef: { current: THREE.Group | null },
  enabled: boolean,
  dinos: Dino[],
  state: any
) {
  if (!enabled) {
    if (debugGroupRef.current) {
      debugGroupRef.current.visible = false;
    }
    return;
  }

  if (!debugGroupRef.current) {
    const grp = new THREE.Group();
    grp.name = 'skeletal_hitbox_debug_overlay';
    scene.add(grp);
    debugGroupRef.current = grp;
  }
  const grp = debugGroupRef.current;
  grp.visible = true;

  let meshCursor = 0;
  const nowMs = Date.now();

  for (let i = 0; i < dinos.length; i++) {
    const d = dinos[i];
    if (!d || d.dead || d.health <= 0 || d.isEggStage) continue;
    const baseTerrainY = getTerrainWorldY(state, d.x, d.y, false);
    const caps: WorldCapsule3D[] = computeDinoWorldCapsules(d);
    const isAttackingNow = Boolean(d.lastAttackCone && nowMs < d.lastAttackCone.expiresAt);

    for (let c = 0; c < caps.length; c++) {
      const cap = caps[c];
      let mesh = grp.children[meshCursor] as THREE.Mesh | undefined;
      if (!mesh) {
        mesh = new THREE.Mesh(debugCapGeo, debugMatByZone.torso);
        mesh.frustumCulled = false;
        grp.add(mesh);
      }
      meshCursor++;
      mesh.visible = true;

      const pa = tileToWorldXZ(cap.ax, cap.ay);
      const pb = tileToWorldXZ(cap.bx, cap.by);
      _dbgA.set(pa.x, baseTerrainY + cap.az * TILE_WORLD_SIZE, pa.z);
      _dbgB.set(pb.x, baseTerrainY + cap.bz * TILE_WORLD_SIZE, pb.z);

      mesh.position.copy(_dbgA).add(_dbgB).multiplyScalar(0.5);
      _dbgDir.copy(_dbgB).sub(_dbgA);
      const segLen = Math.max(0.01, _dbgDir.length());
      _dbgDir.divideScalar(segLen);
      _dbgQuat.setFromUnitVectors(_dbgUp, _dbgDir);
      mesh.quaternion.copy(_dbgQuat);

      const worldRad = cap.radius * TILE_WORLD_SIZE;
      mesh.scale.set(worldRad, Math.max(0.35, segLen / 2), worldRad);
      mesh.material =
        isAttackingNow && cap.isPrimaryWeapon
          ? debugMatByZone.weaponActive
          : debugMatByZone[cap.zone] || debugMatByZone.torso;
    }
  }

  for (let k = meshCursor; k < grp.children.length; k++) {
    grp.children[k].visible = false;
  }
}
