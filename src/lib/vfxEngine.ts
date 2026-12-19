import * as THREE from 'three';

/**
 * Zero-GC Instanced GPU Particle & Combat Juice Engine for Crater March
 * Handles footstep dust, mud droplets, water wake splashes, anatomical combat blood/bone
 * impact bursts, roar shockwave rings, hit-stop freeze frames, and trauma-based camera shake.
 */

export type ParticleKind = 'dust' | 'mud' | 'water' | 'blood' | 'bone' | 'roar';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  scale0: number;
  scale1: number;
  gravity: number;
  color: THREE.Color;
  isRing: boolean;
}

export class CraterVfxEngine {
  public readonly group: THREE.Group;
  private readonly maxParticles: number;
  private readonly slots: ParticleSlot[];
  private cursor = 0;

  private readonly sphereMesh: THREE.InstancedMesh;
  private readonly ringMesh: THREE.InstancedMesh;
  private readonly maxRings = 48;
  private ringCursor = 0;
  private readonly ringSlots: ParticleSlot[];

  // Reusable scratch objects (zero per-frame GC allocations)
  private readonly dummyObj = new THREE.Object3D();
  private readonly tempColor = new THREE.Color();

  // Combat feedback state
  private cameraShakeTrauma = 0;
  private hitStopRemainingSec = 0;
  private damageVignetteIntensity = 0;
  private readonly shakeOffset = new THREE.Vector3();

  constructor(maxParticles = 420) {
    this.maxParticles = maxParticles;
    this.group = new THREE.Group();
    this.group.name = 'crater_vfx_group';
    this.group.frustumCulled = false;

    const sphereGeo = new THREE.IcosahedronGeometry(0.12, 1);
    const sphereMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    this.sphereMesh = new THREE.InstancedMesh(sphereGeo, sphereMat, maxParticles);
    this.sphereMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sphereMesh.frustumCulled = false;

    const ringGeo = new THREE.RingGeometry(0.65, 1.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.ringMesh = new THREE.InstancedMesh(ringGeo, ringMat, this.maxRings);
    this.ringMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.ringMesh.frustumCulled = false;

    this.group.add(this.sphereMesh);
    this.group.add(this.ringMesh);

    this.slots = [];
    for (let i = 0; i < maxParticles; i++) {
      this.slots.push(this.createEmptySlot(false));
      this.dummyObj.scale.set(0, 0, 0);
      this.dummyObj.updateMatrix();
      this.sphereMesh.setMatrixAt(i, this.dummyObj.matrix);
      this.sphereMesh.setColorAt(i, this.tempColor.setHex(0xffffff));
    }
    this.sphereMesh.instanceMatrix.needsUpdate = true;
    if (this.sphereMesh.instanceColor) this.sphereMesh.instanceColor.needsUpdate = true;

    this.ringSlots = [];
    for (let i = 0; i < this.maxRings; i++) {
      this.ringSlots.push(this.createEmptySlot(true));
      this.dummyObj.scale.set(0, 0, 0);
      this.dummyObj.updateMatrix();
      this.ringMesh.setMatrixAt(i, this.dummyObj.matrix);
      this.ringMesh.setColorAt(i, this.tempColor.setHex(0x38bdf8));
    }
    this.ringMesh.instanceMatrix.needsUpdate = true;
    if (this.ringMesh.instanceColor) this.ringMesh.instanceColor.needsUpdate = true;
  }

  private createEmptySlot(isRing: boolean): ParticleSlot {
    return {
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      maxAge: 0.5,
      scale0: 0.5,
      scale1: 0.01,
      gravity: 6.0,
      color: new THREE.Color(0xffffff),
      isRing,
    };
  }

  private spawnSphere(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    maxAge: number,
    scale0: number,
    scale1: number,
    gravity: number,
    hexColor: number
  ): void {
    const slot = this.slots[this.cursor];
    this.cursor = (this.cursor + 1) % this.maxParticles;
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.vx = vx;
    slot.vy = vy;
    slot.vz = vz;
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.scale0 = scale0;
    slot.scale1 = scale1;
    slot.gravity = gravity;
    slot.color.setHex(hexColor);
  }

  public spawnShockwaveRing(
    x: number,
    y: number,
    z: number,
    maxScale: number,
    hexColor = 0xf59e0b,
    durationSec = 0.58
  ): void {
    const slot = this.ringSlots[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.maxRings;
    slot.active = true;
    slot.x = x;
    slot.y = y + 0.08;
    slot.z = z;
    slot.vx = 0;
    slot.vy = 0.06;
    slot.vz = 0;
    slot.age = 0;
    slot.maxAge = durationSec;
    slot.scale0 = 0.25;
    slot.scale1 = maxScale;
    slot.gravity = 0;
    slot.color.setHex(hexColor);
  }

  public emitFootstep(
    x: number,
    y: number,
    z: number,
    surface: 'dirt' | 'mud' | 'water' | 'rock',
    dinoScale = 1.0,
    densityMult = 1.0
  ): void {
    const count = Math.max(1, Math.round((surface === 'water' ? 6 : 4) * densityMult));
    const colorHex =
      surface === 'water'
        ? 0xdbeafe
        : surface === 'mud'
          ? 0x5c4028
          : surface === 'rock'
            ? 0x94a3b8
            : 0xb09675;

    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = (0.55 + Math.random() * 1.15) * Math.min(2.2, dinoScale);
      const up = (surface === 'water' ? 1.55 : 0.95) + Math.random() * 0.9;
      this.spawnSphere(
        x + (Math.random() - 0.5) * 0.28 * dinoScale,
        y + 0.08,
        z + (Math.random() - 0.5) * 0.28 * dinoScale,
        Math.cos(ang) * spd,
        up,
        Math.sin(ang) * spd,
        surface === 'water' ? 0.42 : 0.55,
        0.35 * Math.min(1.8, dinoScale),
        surface === 'water' ? 0.05 : 1.05 * Math.min(1.8, dinoScale),
        surface === 'water' ? 7.2 : 2.1,
        colorHex
      );
    }
    if (surface === 'water') {
      this.spawnShockwaveRing(x, y + 0.04, z, 0.95 * Math.min(2.4, dinoScale), 0x93c5fd, 0.48);
    }
  }

  public emitCombatImpact(
    x: number,
    y: number,
    z: number,
    isCrit = false,
    skeletalZone = 'torso',
    densityMult = 1.0
  ): void {
    const bloodCount = Math.max(4, Math.round((isCrit ? 16 : 9) * densityMult));
    for (let i = 0; i < bloodCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.4 + Math.random() * (isCrit ? 4.4 : 2.8);
      const up = 1.2 + Math.random() * (isCrit ? 3.2 : 2.1);
      const hex = i % 3 === 0 ? 0x7f1d1d : i % 2 === 0 ? 0xdc2626 : 0xef4444;
      this.spawnSphere(
        x + (Math.random() - 0.5) * 0.25,
        y + (Math.random() - 0.5) * 0.25,
        z + (Math.random() - 0.5) * 0.25,
        Math.cos(ang) * spd,
        up,
        Math.sin(ang) * spd,
        0.42 + Math.random() * 0.28,
        isCrit ? 0.82 : 0.55,
        0.08,
        10.5,
        hex
      );
    }
    // Bone / spark burst on head, limb, or armor crit
    if (isCrit || skeletalZone === 'head' || skeletalZone === 'limb' || skeletalZone === 'structural') {
      const sparkCount = Math.max(3, Math.round(7 * densityMult));
      for (let i = 0; i < sparkCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 2.0 + Math.random() * 3.8;
        this.spawnSphere(
          x,
          y,
          z,
          Math.cos(ang) * spd,
          1.8 + Math.random() * 2.5,
          Math.sin(ang) * spd,
          0.32 + Math.random() * 0.16,
          0.52,
          0.02,
          9.5,
          skeletalZone === 'structural' ? 0xfbbf24 : 0xfef3c7
        );
      }
      this.spawnShockwaveRing(x, y, z, isCrit ? 2.4 : 1.5, isCrit ? 0xf43f5e : 0xf59e0b, 0.36);
    }
  }

  public triggerCombatJuice(
    cameraShakeAmount: number,
    hitStopMs: number,
    isLocalVictim = false
  ): void {
    this.cameraShakeTrauma = Math.min(1.0, this.cameraShakeTrauma + Math.max(0, cameraShakeAmount));
    if (hitStopMs > 0) {
      this.hitStopRemainingSec = Math.max(this.hitStopRemainingSec, Math.min(0.085, hitStopMs / 1000));
    }
    if (isLocalVictim) {
      this.damageVignetteIntensity = Math.min(1.0, this.damageVignetteIntensity + 0.65);
    }
  }

  public getDamageVignette(): number {
    return this.damageVignetteIntensity;
  }

  public consumeHitStop(dtSec: number): number {
    if (this.hitStopRemainingSec > 0) {
      this.hitStopRemainingSec = Math.max(0, this.hitStopRemainingSec - dtSec);
      return dtSec * 0.15; // Brief slow-mo impact weight rather than jarring hard freeze
    }
    return dtSec;
  }

  public sampleCameraShake(dtSec: number, enabled = true): THREE.Vector3 {
    this.cameraShakeTrauma = Math.max(0, this.cameraShakeTrauma - dtSec * 2.4);
    this.damageVignetteIntensity = Math.max(0, this.damageVignetteIntensity - dtSec * 1.8);
    if (!enabled || this.cameraShakeTrauma <= 0.005) {
      this.shakeOffset.set(0, 0, 0);
      return this.shakeOffset;
    }
    const mag = this.cameraShakeTrauma * this.cameraShakeTrauma * 0.55;
    const t = performance.now() * 0.055;
    this.shakeOffset.set(
      (Math.sin(t * 1.7) + Math.cos(t * 2.9)) * 0.5 * mag,
      (Math.cos(t * 2.3) + Math.sin(t * 3.1)) * 0.42 * mag,
      (Math.sin(t * 1.9) - Math.cos(t * 2.5)) * 0.5 * mag
    );
    return this.shakeOffset;
  }

  public update(dtSec: number): void {
    const dt = Math.min(0.05, Math.max(0.001, dtSec));
    let anySphereDirty = false;
    for (let i = 0; i < this.maxParticles; i++) {
      const p = this.slots[i];
      if (!p.active) continue;
      anySphereDirty = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.dummyObj.position.set(0, -999, 0);
        this.dummyObj.scale.set(0, 0, 0);
        this.dummyObj.updateMatrix();
        this.sphereMesh.setMatrixAt(i, this.dummyObj.matrix);
        continue;
      }
      const u = p.age / p.maxAge;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const sc = p.scale0 + (p.scale1 - p.scale0) * u;
      this.dummyObj.position.set(p.x, p.y, p.z);
      this.dummyObj.rotation.set(0, 0, 0);
      this.dummyObj.scale.set(sc, sc, sc);
      this.dummyObj.updateMatrix();
      this.sphereMesh.setMatrixAt(i, this.dummyObj.matrix);
      this.sphereMesh.setColorAt(i, p.color);
    }
    if (anySphereDirty) {
      this.sphereMesh.instanceMatrix.needsUpdate = true;
      if (this.sphereMesh.instanceColor) this.sphereMesh.instanceColor.needsUpdate = true;
    }

    let anyRingDirty = false;
    for (let i = 0; i < this.maxRings; i++) {
      const r = this.ringSlots[i];
      if (!r.active) continue;
      anyRingDirty = true;
      r.age += dt;
      if (r.age >= r.maxAge) {
        r.active = false;
        this.dummyObj.position.set(0, -999, 0);
        this.dummyObj.scale.set(0, 0, 0);
        this.dummyObj.updateMatrix();
        this.ringMesh.setMatrixAt(i, this.dummyObj.matrix);
        continue;
      }
      const u = r.age / r.maxAge;
      const easeOut = 1 - (1 - u) * (1 - u);
      const sc = r.scale0 + (r.scale1 - r.scale0) * easeOut;
      r.y += r.vy * dt;
      this.dummyObj.position.set(r.x, r.y, r.z);
      this.dummyObj.rotation.set(0, 0, 0);
      this.dummyObj.scale.set(sc, 1, sc);
      this.dummyObj.updateMatrix();
      this.ringMesh.setMatrixAt(i, this.dummyObj.matrix);
      this.ringMesh.setColorAt(i, r.color);
    }
    if (anyRingDirty) {
      this.ringMesh.instanceMatrix.needsUpdate = true;
      if (this.ringMesh.instanceColor) this.ringMesh.instanceColor.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.sphereMesh.geometry.dispose();
    (this.sphereMesh.material as THREE.Material).dispose();
    this.ringMesh.geometry.dispose();
    (this.ringMesh.material as THREE.Material).dispose();
  }
}
