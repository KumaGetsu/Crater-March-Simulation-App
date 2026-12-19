import { Dino, AnatomicalDamageState, CarriedCorpse } from '../types';
import { getPaleoDefaults, getGddArchetype } from './paleoData';
import { normalizeAngle, generateId, GRID_SIZE } from '../constants';
import { hasAncientSkill } from './spiritEvolution';
import {
  evaluateSweptBoneCombatHit,
  getSpeciesAttackFrameProfile,
  type AnatomicalHitZone,
  type SweptHitMatch,
  type HistoricalDinoPose,
} from './skeletalRig';

export interface HitResult {
  damage: number;
  isCritical: boolean;
  isCoordinated: boolean;
  bleed: number;
  bleedStacks: number;
  attackType: string;
  angleDescription: string;
  rawBaseDamage: number;
  defenderRemainingHp: number;
  defenderMaxHp: number;
  staminaCost: number;
  initiatedGrab: boolean;
  grabStrength?: number;
  anatomicalZoneHit?: 'limb' | 'organ' | 'tail' | 'structural';
  anatomicalTraumaTriggered?: string;
  inflictedDaze?: boolean;
  skeletalZone?: AnatomicalHitZone;
  impactPoint3D?: { x: number; y: number; z: number };
  hitStopMs?: number;
  cameraShake?: number;
}

export interface GrappleResult {
  grappled: boolean;
  ripped: boolean;
  damage: number;
  bleed: number;
  description: string;
  brokeFree: boolean;
  attackerExhausted: boolean;
  rippedMeatChunk?: CarriedCorpse;
}

export function areDinosInSameGroup(a?: Dino | null, b?: Dino | null): boolean {
  if (!a || !b) return false;
  if (a.id === b.id) return true;
  if (a.packId && b.packId && a.packId === b.packId) return true;
  const subA = a.subspecies || a.species;
  const subB = b.subspecies || b.species;
  if (
    subA &&
    subB &&
    subA === subB &&
    a.homeNest &&
    b.homeNest &&
    Math.hypot(a.homeNest.x - b.homeNest.x, a.homeNest.y - b.homeNest.y) <= 4.5
  ) {
    return true;
  }
  return false;
}

export class CombatEngine {
  static ensureAnatomicalState(dino: Dino): AnatomicalDamageState {
    if (!dino.anatomicalDamage) {
      const arch = getGddArchetype(dino.subspecies || dino.name);
      dino.anatomicalDamage = {
        limbIntegrity: 100,
        organIntegrity: 100,
        tailIntegrity: 100,
        structuralIntegrity: 100,
        limbFractured: false,
        organHemorrhage: false,
        tailLacerated: false,
        structuralBroken: false,
        weakPointName: arch.weakPointName,
      };
    }
    return dino.anatomicalDamage;
  }

  // Calculate relative angle between attacker heading and vector to defender
  static calculateHitAngle(attacker: Dino, defender: Dino): number {
    const dx = defender.x - attacker.x;
    const dy = defender.y - attacker.y;
    const angleToTarget = Math.atan2(dy, dx);
    const defenderHeading = defender.heading || 0;

    // Relative angle of attack compared to defender's facing
    return Math.abs(normalizeAngle(angleToTarget - defenderHeading));
  }

  // Get species-specific dynamic attack name reflecting genuine paleobiological fighting styles
  static getAttackName(attacker: Dino, isCrit: boolean, isMaternal: boolean, isCoordinated: boolean): string {
    const sub = attacker.subspecies || '';
    if (isMaternal) {
      return 'Fierce Maternal Defense Maul';
    }
    if (isCoordinated) {
      return 'Coordinated Critical Pack Flank Strike';
    }

    if (sub === 'Trex' || sub === 'Tarbosaurus') {
      return isCrit ? 'Devastating Cortical Bone-Crusher Bite' : 'Apex Clamping Bite';
    } else if (sub === 'Acrocanthosaurus') {
      return isCrit ? 'Neural-Locked Flesh-Shearing Maul' : 'Serrated Carcharodont Bite';
    } else if (sub === 'Ceratosaurus') {
      return isCrit ? 'Dual-Constraint Forelimb & Blade Bite' : 'Flexible Neck Slash Bite';
    } else if (sub === 'Triceratops') {
      return isCrit ? 'Piercing Brow Horn Organ Gore' : 'Frontal Horn Thrust';
    } else if (sub === 'Stegosaurus') {
      return isCrit ? 'Thagomizer 4-Spike Puncture Sweep' : 'Spiked Tail Swipe';
    } else if (sub === 'Ankylosaurus') {
      return isCrit ? '100kN Tail Club Femur-Shatter' : 'Armored Club Sweep';
    } else if (sub === 'Carnotaurus') {
      return isCrit ? 'High-Velocity Cranial Horn Ram' : 'Flanking Kinetic Slashing Bite';
    } else if (sub === 'Spinosaurus') {
      return isCrit ? 'Massive Scythe Claw Rake' : 'Conical Jaws Snapping Strike';
    } else if (sub === 'Pachycephalosaurus') {
      return isCrit ? 'Concussive Frontoparietal Dome Ram' : 'Solid Dome Headbutt';
    } else if (sub === 'Oviraptor') {
      return 'Rhamphotheca Beak Laceration Strike';
    } else if (sub === 'Pterodactylus') {
      return 'Aerial Beak Skim & Peck';
    } else if (attacker.species === 'carnivore') {
      return isCrit ? 'Lethal Throat Bite' : 'Predatory Latching Bite';
    } else {
      return isCrit ? 'Heavy Defensive Trample' : 'Defensive Stomp Strike';
    }
  }

  // Ontogenetic mass calculation: combines species adult mass with growth stage and physical scale
  static getOntogeneticMassKg(d: Dino): number {
    const paleo = getPaleoDefaults(d.subspecies || d.name);
    const adultMass = d.mass || paleo.mass || 1000;
    const tierMassFraction =
      d.tier === 'ancient'
        ? 1.38
        : d.tier === 'elder'
          ? 1.22
          : d.tier === 'adult'
            ? 1.0
            : d.tier === 'sub-adult'
              ? 0.58
              : d.tier === 'juvenile'
                ? 0.26
                : 0.08;
    const sizeFactor = Math.max(0.45, Math.min(1.45, (d.size || 0.7) / 0.72));
    return Math.max(15, Math.round(adultMass * tierMassFraction * sizeFactor));
  }

  // Directional damage processing calibrated with Growth Stage + Mass Scaling, Velocity Impact & Grab-Shake-Rip
  static resolveHit(
    attacker: Dino,
    defender: Dino,
    rawBase?: number,
    options?: {
      allowGrab?: boolean;
      isHeavyChargeImpact?: boolean;
      chargeRatio?: number;
      impactVelocity?: number;
      skeletalHit?: SweptHitMatch;
      defenderHistoricalPose?: Partial<HistoricalDinoPose>;
      aimAngleRad?: number;
    }
  ): HitResult {
    // Hard friendly-fire & status effect immunity between group members
    if (areDinosInSameGroup(attacker, defender)) {
      return {
        damage: 0,
        isCritical: false,
        isCoordinated: false,
        bleed: defender.bleedStacks ? defender.bleedStacks * 2 : 0,
        bleedStacks: defender.bleedStacks || 0,
        attackType: 'Friendly Group Check',
        angleDescription: 'Same Group (No Friendly Fire)',
        rawBaseDamage: 0,
        defenderRemainingHp: defender.health,
        defenderMaxHp: defender.maxHealth || 100,
        staminaCost: 0,
        initiatedGrab: false,
        inflictedDaze: false,
      };
    }

    const attackerAnat = this.ensureAnatomicalState(attacker);
    const defenderAnat = this.ensureAnatomicalState(defender);
    const attackerArch = getGddArchetype(attacker.subspecies || attacker.name);
    const defenderArch = getGddArchetype(defender.subspecies || defender.name);

    const angleRad = this.calculateHitAngle(attacker, defender);
    const angleDeg = angleRad * (180 / Math.PI);

    // Paleobiological baseline values & ontogenetic mass calculation
    const attackerPaleo = getPaleoDefaults(attacker.subspecies || attacker.name);
    const defenderPaleo = getPaleoDefaults(defender.subspecies || defender.name);

    const m1 = this.getOntogeneticMassKg(attacker);
    const m2 = this.getOntogeneticMassKg(defender);

    // Growth Stage Damage Scaling: Adults and Elders deal by far the most damage!
    const attackerSize = Math.max(0.3, attacker.size || 1.0);
    const tierMultiplier =
      attacker.tier === 'ancient'
        ? 2.65
        : attacker.tier === 'elder'
          ? 2.35
          : attacker.tier === 'adult'
            ? 1.75
            : attacker.tier === 'sub-adult'
              ? 0.88
              : attacker.tier === 'juvenile'
                ? 0.42
                : 0.18;

    // Mass-Based Damage Calculation:
    // 1) Absolute kinetic mass factor (heavier growth stages & heavier species pack much greater force)
    const massPowerFactor = Math.max(0.45, Math.min(2.65, Math.pow(m1 / 1100, 0.36)));
    // 2) Relative mass advantage vs defender
    const relativeMassAdvantage = Math.max(0.50, Math.min(2.25, Math.pow(m1 / Math.max(25, m2), 0.28)));
    const combinedMassMultiplier = massPowerFactor * (0.65 + 0.35 * relativeMassAdvantage);

    // Maternal Fury multiplier (+50% damage if protecting young/eggs)
    const isMaternal = Boolean(attacker.isMatriarch && attacker.maternalFuryTimer && attacker.maternalFuryTimer > 0);
    const maternalMultiplier = isMaternal ? 1.5 : 1.0;

    // Stamina cost scales with mass M^0.40 and strikePower (0 cost if combat_sky_abyss_ambush triggers from flight/ambush!)
    const hasSkyAbyssAmbush =
      hasAncientSkill(attacker, 'combat_sky_abyss_ambush') &&
      ((attacker.flightAltitude || 0) > 2 ||
        Boolean(attacker.isInGrassCover) ||
        (attacker.ambushSprintTimer || 0) > 0 ||
        (attacker.mudCoatTimer || 0) > 0);
    const isFastAttack = options?.allowGrab === false && !options?.isHeavyChargeImpact;
    const baseStaminaCost = (isFastAttack ? 6 : 11) * Math.pow(m1 / 1000, 0.40) * (attacker.strikePower || 1.0);
    const staminaCost = hasSkyAbyssAmbush ? 0 : Math.max(4, Math.min(32, Math.round(baseStaminaCost)));

    const currentStamina = attacker.stamina !== undefined ? attacker.stamina : 100;
    let staminaExhaustionFactor = 1.0;
    if (currentStamina < 15) {
      staminaExhaustionFactor = 0.55;
    } else if (currentStamina < 35) {
      staminaExhaustionFactor = 0.8;
    }

    attacker.stamina = Math.max(0, currentStamina - staminaCost);
    if (attacker.stamina <= 0) {
      attacker.isExhausted = true;
    }

    // If defender is napping/sleeping when attacked, immediately wake them up!
    if (defender.isNapping || defender.state === 'sleeping') {
      defender.isNapping = false;
      defender.isCrouchWalking = false;
      defender.isLowerCoG = false;
      defender.napDurationTicks = 0;
      defender.sleepTimer = 0;
      if (defender.state === 'sleeping') {
        defender.state = 'walking';
      }
    }

    // GDD Mandible / Structural Weak Point Penalty on Attacker:
    const attackerStructuralPenalty = attackerAnat.structuralBroken ? 0.55 : 1.0;

    // KINETIC VELOCITY IMPACT BONUS (Speed + Momentum + Heavy Charge + Unstoppable Juggernaut skill):
    // Calibrated to actual tile/tick speed (~0.045 walk, ~0.085 max sprint)
    const attackerSpeed = options?.impactVelocity !== undefined
      ? options.impactVelocity
      : Math.hypot(attacker.vx || 0, attacker.vy || 0);
    const speedRatio = Math.min(1.4, attackerSpeed / 0.075);
    const runMom = Math.max(0, Math.min(1.0, attacker.runMomentum || 0));
    const chargeRatio = Math.max(0, Math.min(1.0, options?.chargeRatio ?? (attacker as any).heavyAttackCharge ?? 0));
    const heavyChargeMult = options?.isHeavyChargeImpact ? (1.28 + chargeRatio * 0.55) : 1.0;
    const isJuggernautCharge =
      hasAncientSkill(attacker, 'combat_unstoppable_juggernaut') && (runMom >= 0.40 || speedRatio >= 0.70);
    const juggernautMult = isJuggernautCharge ? 1.50 : 1.0;
    const ambushSkillMult = hasSkyAbyssAmbush ? 1.75 : 1.0;
    const frenzyRoarMult = (attacker.frenzyBuffTimer || 0) > 0 ? 1.25 : 1.0;
    const velocityImpactMultiplier =
      (1.0 + Math.min(1.10, speedRatio * 0.55 + runMom * 0.45)) *
      heavyChargeMult *
      juggernautMult *
      ambushSkillMult *
      frenzyRoarMult;

    const strikePower = attacker.strikePower || 1.0;
    const baseAttackValue = rawBase !== undefined ? rawBase : attackerPaleo.baseDamage || 20;
    const baseDamage =
      baseAttackValue *
      attackerSize *
      tierMultiplier *
      combinedMassMultiplier *
      strikePower *
      maternalMultiplier *
      staminaExhaustionFactor *
      attackerStructuralPenalty *
      velocityImpactMultiplier;

    let damage: number;
    let isCritical =
      Boolean(options?.isHeavyChargeImpact && chargeRatio >= 0.35) ||
      runMom >= 0.65 ||
      speedRatio >= 0.85 ||
      isJuggernautCharge ||
      hasSkyAbyssAmbush;
    let isCoordinated = false;
    let angleDescription = isJuggernautCharge
      ? `Unstoppable Juggernaut Gore (${m1}kg)`
      : hasSkyAbyssAmbush
        ? 'Apex Ambush Critical Strike'
        : options?.isHeavyChargeImpact
          ? `Charged Velocity Impact (${Math.round(speedRatio * 100)}% Vel · ${m1}kg)`
          : runMom >= 0.55
            ? 'Kinetic Hit-and-Run Impact'
            : 'Flank';

    // Defender armor rating (shattered osteoderms/frill reduce armor effectiveness by 55%; Obsidian Carapace & Sanctuary Ward boost armor)
    const structuralArmorFactor = defenderAnat.structuralBroken ? 0.45 : 1.0;
    const braceBonus = (defender.isLowerCoG || defender.isCrouchWalking) ? 1.25 : 1.0;
    const carapaceSkillBonus = hasAncientSkill(defender, 'evo_titan_osteoderms') ? 1.25 : 1.0;
    const sanctuaryWardBonus = (defender.sanctuaryWardTimer || 0) > 0 ? 1.25 : 1.0;
    const armorMitigation =
      (defender.armorDensity || 1.0) *
      (defenderPaleo.armorRating || 1.0) *
      structuralArmorFactor *
      braceBonus *
      carapaceSkillBonus *
      sanctuaryWardBonus;

    // Coordinated pack hunting bonus on grabbed target
    const isTargetGrabbedByPackMate = Boolean(defender.grabbedById && defender.grabbedById !== attacker.id);
    if (isTargetGrabbedByPackMate) {
      isCoordinated = true;
      isCritical = true;
      angleDescription = 'Coordinated Pincer Strike (Pinned Target)';
      damage = baseDamage * 2.2;
    } else if (angleDeg < 45) {
      angleDescription = options?.isHeavyChargeImpact
        ? `Charged Frontal Impact (${m1}kg)`
        : runMom >= 0.55
        ? 'High-Velocity Frontal Ram'
        : 'Frontal Impact (Absorbed)';
      const cranialBonus =
        defender.subspecies === 'Triceratops' ? 2.5 : defender.subspecies === 'Ankylosaurus' ? 2.0 : 1.25;
      const resistance = Math.max(1.0, (defender.boneDensity || 1.0) * armorMitigation * cranialBonus);
      damage = baseDamage / resistance;
    } else if (angleDeg >= 45 && angleDeg <= 135) {
      angleDescription = options?.isHeavyChargeImpact
        ? `Charged Velocity Flank Crush (${m1}kg)`
        : runMom >= 0.55
        ? 'Velocity Flank Blitz'
        : 'Flank Strike';
      damage = (baseDamage * 1.35) / Math.max(0.85, armorMitigation * 0.85);
    } else {
      if (defender.subspecies === 'Stegosaurus' && !defenderAnat.tailLacerated) {
        angleDescription = 'Rear Thagomizer Counter Zone';
        damage = baseDamage * 0.85;
      } else {
        angleDescription = 'Devastating Rear Ambush';
        isCritical = true;
        damage = baseDamage * 2.0;
      }
    }

    // 3D Skeletal Multi-Capsule Locational Hit Evaluation (supports lag-compensated historical defender poses)
    const skeletalHit =
      options?.skeletalHit ||
      evaluateSweptBoneCombatHit(attacker, defender, {
        isHeavy: Boolean(options?.isHeavyChargeImpact),
        aimAngleRad: options?.aimAngleRad,
        defenderHistoricalPose: options?.defenderHistoricalPose,
      });
    const attackFrameProfile = getSpeciesAttackFrameProfile(
      attacker.subspecies,
      attacker.species,
      Boolean(options?.isHeavyChargeImpact)
    );
    const skeletalZone = skeletalHit.hit ? skeletalHit.zone : undefined;
    if (skeletalHit.hit) {
      damage = damage * skeletalHit.damageMult * skeletalHit.armorMult;
      if (skeletalZone === 'head' || skeletalZone === 'neck') {
        isCritical = true;
        angleDescription = `${angleDescription} [${skeletalZone.toUpperCase()} BONE]`;
      } else if (skeletalZone === 'limb') {
        angleDescription = `${angleDescription} [LIMB BONE]`;
      } else if (skeletalZone === 'tail') {
        angleDescription = `${angleDescription} [TAIL BONE]`;
      } else if (skeletalZone === 'structural') {
        angleDescription = `${angleDescription} [ARMOR PLATE]`;
      }
    }

    // Apply physical knockback impulse when attacking with running momentum, Juggernaut Charge, or heavy charge (unless initiating grab lock)
    if (
      (velocityImpactMultiplier > 1.18 || isJuggernautCharge) &&
      !defender.grabbedById &&
      (!options?.allowGrab || isJuggernautCharge)
    ) {
      const massRatio = Math.max(0.25, Math.min(2.5, m1 / Math.max(50, m2)));
      const knockbackDist = isJuggernautCharge
        ? Math.min(1.65, 0.95 * massRatio)
        : Math.min(1.15, (velocityImpactMultiplier - 1.0) * 0.55 * massRatio);
      const impactAngle = Math.atan2(defender.y - attacker.y, defender.x - attacker.x);
      defender.x = Math.max(2, Math.min(GRID_SIZE - 2, defender.x + Math.cos(impactAngle) * knockbackDist));
      defender.y = Math.max(2, Math.min(GRID_SIZE - 2, defender.y + Math.sin(impactAngle) * knockbackDist));
    }

    // =========================================================================
    // CRATER MARCH GDD LOCALIZED ANATOMICAL DAMAGE ROUTING
    // =========================================================================
    let anatomicalZoneHit: 'limb' | 'organ' | 'tail' | 'structural' = 'structural';
    let anatomicalTraumaTriggered: string | undefined;
    const carapaceAnatMitigation = hasAncientSkill(defender, 'evo_titan_osteoderms') ? 1.65 : 1.0;
    const boneResistance = Math.max(0.65, (defender.boneDensity || 1.0) * carapaceAnatMitigation);
    const sub = attacker.subspecies || '';
    const hasCrushingLock = hasAncientSkill(attacker, 'combat_crushing_lock');
    const hasHornOrganGore = hasAncientSkill(attacker, 'combat_horn_organ_gore');
    const hasDomeConcussion = hasAncientSkill(attacker, 'combat_dome_concussion');

    if (
      skeletalZone === 'limb' ||
      sub === 'Ankylosaurus' ||
      sub === 'Trex' ||
      sub === 'Tarbosaurus' ||
      (hasCrushingLock && options?.isHeavyChargeImpact) ||
      (angleDeg >= 65 && angleDeg <= 125 && Math.random() < 0.45 + runMom * 0.25)
    ) {
      // Tail clubs, bone-crushing tyrannosaur bites & limb-shattering skills target Femur/Tibia Hindlimbs
      anatomicalZoneHit = 'limb';
      const limbDmg =
        (damage * (sub === 'Ankylosaurus' || hasCrushingLock ? 1.75 : 1.15) * velocityImpactMultiplier) /
        boneResistance;
      defenderAnat.limbIntegrity = Math.max(
        0,
        hasCrushingLock && options?.isHeavyChargeImpact
          ? Math.min(35, defenderAnat.limbIntegrity - limbDmg)
          : defenderAnat.limbIntegrity - limbDmg
      );
      if (defenderAnat.limbIntegrity < 40 && !defenderAnat.limbFractured) {
        defenderAnat.limbFractured = true;
        defender.isPlayerRunning = false;
        defender.runMomentum = 0;
        anatomicalTraumaTriggered = 'FEMUR/TIBIA FRACTURE (-78% Speed, Nap Required to Heal)';
      }
    } else if (
      skeletalZone === 'neck' ||
      skeletalZone === 'torso' ||
      sub === 'Triceratops' ||
      sub === 'Stegosaurus' ||
      hasHornOrganGore ||
      (isCritical && angleDeg >= 45 && angleDeg <= 120)
    ) {
      // Brow horns, Thagomizer spikes, and critical flank punctures strike Heart/Lungs
      anatomicalZoneHit = 'organ';
      const organDmg = (damage * (hasHornOrganGore ? 1.95 : 1.35)) / boneResistance;
      defenderAnat.organIntegrity = Math.max(0, defenderAnat.organIntegrity - organDmg);
      if (defenderAnat.organIntegrity < 45 && !defenderAnat.organHemorrhage) {
        defenderAnat.organHemorrhage = true;
        defender.bleedStacks = Math.min(10, (defender.bleedStacks || 0) + (hasHornOrganGore ? 3 : 2));
        defender.bleedTimer = 180;
        anatomicalTraumaTriggered = 'INTERNAL ORGAN HEMORRHAGE (Accelerating Torpor & Bleed)';
      }
    } else if ((skeletalZone === 'tail' || angleDeg > 130) && !hasDomeConcussion) {
      // Rear attacks slice Caudofemoralis Tail Musculature
      anatomicalZoneHit = 'tail';
      const tailDmg = (damage * 1.4) / boneResistance;
      defenderAnat.tailIntegrity = Math.max(0, defenderAnat.tailIntegrity - tailDmg);
      if (defenderAnat.tailIntegrity < 45 && !defenderAnat.tailLacerated) {
        defenderAnat.tailLacerated = true;
        anatomicalTraumaTriggered = 'TAIL MUSCULATURE LACERATED (Balance Lost, Wide Turns)';
      }
    } else {
      // Targets Species Structural Weak Point (Mandible, Neural Spines, Osteoderms, Frill)
      anatomicalZoneHit = 'structural';
      const structDmg = (damage * (hasDomeConcussion ? 1.80 : 1.25)) / boneResistance;
      defenderAnat.structuralIntegrity = Math.max(0, defenderAnat.structuralIntegrity - structDmg);
      if (defenderAnat.structuralIntegrity < 40 && !defenderAnat.structuralBroken) {
        defenderAnat.structuralBroken = true;
        anatomicalTraumaTriggered = `${defenderArch.weakPointName.toUpperCase()} SHATTERED!`;
      }
    }

    // Bleed application: scales up to 10 stacks; Serrated/Razor skills add +1 extra bleed stack on every hit
    const isHeavyStrike = Boolean(options?.isHeavyChargeImpact || options?.allowGrab === true);
    const serratedBonus = hasAncientSkill(attacker, 'combat_serrated_evisceration') ? 1 : 0;
    const addedBleedStacks =
      (isCoordinated ? 3 : isCritical && isHeavyStrike ? 3 : isCritical ? 2 : 1) + serratedBonus;
    defender.bleedStacks = Math.min(10, (defender.bleedStacks || 0) + addedBleedStacks);
    defender.bleedTimer = 180;

    // DAZED STATUS MECHANIC: Triggered on Heavy Critical Hit, Unstoppable Charge, or Heavy Dome/Horn Concussion!
    let inflictedDaze = false;
    if ((isHeavyStrike && isCritical) || isJuggernautCharge || (hasDomeConcussion && isHeavyStrike)) {
      inflictedDaze = true;
      defender.dazedTimer = Math.max(defender.dazedTimer || 0, hasDomeConcussion ? 360 : 300);
      const dazedStamCap = Math.max(20, Math.round((defender.maxStamina || 100) * 0.65));
      if ((defender.stamina ?? 100) > dazedStamCap) {
        defender.stamina = dazedStamCap;
      }
      defender.isPlayerRunning = false;
      defender.runMomentum = 0;
    }

    damage = Math.max(2, Math.round(damage));
    const attackType = this.getAttackName(attacker, isCritical, isMaternal, isCoordinated);
    const defenderRemainingHp = Math.max(0, defender.health - damage);

    // =========================================================================
    // STAGE 1 OF GRAB-SHAKE-RIP: JAW / CLAW LOCK INITIATION
    // Fast Tap Attacks (options?.allowGrab === false) NEVER initiate a grab!
    // Heavy Charged Attacks (options?.allowGrab === true) initiate the grab mechanic on impact!
    // =========================================================================
    let initiatedGrab = false;
    let grabStrength = 0;

    const grabPermittedByAttackType =
      options?.allowGrab !== undefined ? options.allowGrab : !attacker.isLiveControlled;
    const isExplicitPlayerHeavyGrab = Boolean(options?.isHeavyChargeImpact || options?.allowGrab === true);

    const canInitiateGrab =
      grabPermittedByAttackType &&
      (isExplicitPlayerHeavyGrab ||
        ((attacker.species === 'carnivore' || attackerArch.canDualConstraintGrapple) &&
          attacker.subspecies !== 'Pterodactylus' &&
          attacker.tier !== 'hatchling' &&
          !attackerAnat.structuralBroken &&
          (attacker.stamina || 0) >= 8)) &&
      !attacker.grabTargetId &&
      (!defender.grabbedById || isExplicitPlayerHeavyGrab);

    const isAnkyloTopArmor =
      !isExplicitPlayerHeavyGrab &&
      defender.subspecies === 'Ankylosaurus' &&
      angleDeg < 110 &&
      !defenderAnat.structuralBroken;

    if (canInitiateGrab && !isAnkyloTopArmor) {
      const biteForce = attackerPaleo.biteForce || 24000;
      const jawTension = attacker.jawTensionThreshold || 1.0;
      const grappleSpecialistBonus =
        (attacker.subspecies === 'Acrocanthosaurus' || attacker.subspecies === 'Ceratosaurus' ? 1.35 : 1.0) *
        (hasCrushingLock ? 1.45 : 1.0);
      const massRatio = Math.max(0.2, Math.min(3.5, m1 / m2));

      grabStrength = Math.max(
        25,
        Math.round(
          (biteForce / 650) *
            1.8 *
            jawTension *
            grappleSpecialistBonus *
            Math.sqrt(massRatio) *
            tierMultiplier *
            (attacker.size || 1.0)
        )
      );

      attacker.grabTargetId = defender.id;
      defender.grabbedById = attacker.id;
      attacker.grabStrength = grabStrength;
      attacker.maxGrabStrength = grabStrength;
      attacker.grabTimer = hasCrushingLock ? 320 : 240; // +35% hold window with Hydraulic Bone-Lock Jaws
      attacker.grappleStage = 'locked';
      attacker.grappleShakeCount = 0;
      attacker.grappleTargetZone = anatomicalZoneHit;

      attacker.stamina = Math.max(0, (attacker.stamina || 0) - 6);
      (attacker as any).lastAiGrabTime = Date.now();
      initiatedGrab = true;
    }

    const impactMassFactor = Math.max(0.6, Math.min(1.6, Math.pow(m1 / 1800, 0.25)));
    return {
      damage,
      isCritical,
      isCoordinated,
      bleed: defender.bleedStacks * 2,
      bleedStacks: defender.bleedStacks,
      attackType,
      angleDescription,
      rawBaseDamage: baseDamage,
      defenderRemainingHp,
      defenderMaxHp: defender.maxHealth,
      staminaCost,
      initiatedGrab,
      grabStrength,
      anatomicalZoneHit,
      anatomicalTraumaTriggered,
      inflictedDaze,
      skeletalZone,
      impactPoint3D: {
        x: skeletalHit.impactX,
        y: skeletalHit.impactY,
        z: skeletalHit.impactZ,
      },
      hitStopMs: Math.round(attackFrameProfile.hitStopMs * (isCritical ? 1.2 : 1.0)),
      cameraShake: Number((attackFrameProfile.cameraShake * impactMassFactor * (isCritical ? 1.25 : 1.0)).toFixed(2)),
    };
  }

  // ===========================================================================
  // STAGE 2 OF GRAB-SHAKE-RIP: CORE TENSION HEAD SHAKE
  // ===========================================================================
  static executeGrappleShake(attacker: Dino, defender: Dino): {
    damage: number;
    bleedAdded: number;
    shakeCount: number;
    traumaTriggered?: string;
    description: string;
  } {
    if (areDinosInSameGroup(attacker, defender)) {
      attacker.grabTargetId = undefined;
      defender.grabbedById = undefined;
      attacker.grappleStage = undefined;
      attacker.grappleShakeCount = 0;
      attacker.headYaw = 0;
      return {
        damage: 0,
        bleedAdded: 0,
        shakeCount: 0,
        description: `${attacker.name} released group mate ${defender.name}.`,
      };
    }
    const defenderAnat = this.ensureAnatomicalState(defender);
    const attackerArch = getGddArchetype(attacker.subspecies || attacker.name);

    attacker.grappleStage = 'shaking';
    attacker.grappleShakeCount = (attacker.grappleShakeCount || 0) + 1;
    attacker.grappleShakeTimer = 25;
    attacker.grabTimer = Math.min(220, (attacker.grabTimer || 120) + 35); // Extend hold slightly during active shaking

    // Oscillate head yaw visually
    const yawRad = ((attackerArch.maxNeckYawDeg || 45) * Math.PI) / 180;
    attacker.headYaw = (attacker.grappleShakeCount % 2 === 0 ? 1 : -1) * yawRad * 0.65;

    // Shear damage scales with growth stage, mass, and specialist neck anatomy
    const m1 = this.getOntogeneticMassKg(attacker);
    const massFactor = Math.max(0.5, Math.min(2.4, Math.pow(m1 / 1100, 0.34)));
    const tierMult =
      attacker.tier === 'ancient'
        ? 2.40
        : attacker.tier === 'elder'
          ? 2.15
          : attacker.tier === 'adult'
            ? 1.65
            : attacker.tier === 'sub-adult'
              ? 0.90
              : attacker.tier === 'juvenile'
                ? 0.45
                : 0.22;
    const specialistMult =
      attacker.subspecies === 'Acrocanthosaurus'
        ? 1.5
        : attacker.subspecies === 'Ceratosaurus'
          ? 1.35
          : 1.15;
    const shearDamage = Math.max(
      4,
      Math.round(12 * (attacker.size || 1.0) * tierMult * massFactor * (attacker.strikePower || 1.0) * specialistMult)
    );

    const hasSerratedRip = hasAncientSkill(attacker, 'combat_serrated_evisceration');
    const shakeBleedAdded = hasSerratedRip ? 4 : 2;
    defender.health = Math.max(0, defender.health - shearDamage);
    defender.stamina = Math.max(0, (defender.stamina ?? 100) - 14);
    attacker.stamina = Math.max(0, (attacker.stamina ?? 100) - 8);
    defender.bleedStacks = Math.min(10, (defender.bleedStacks || 0) + shakeBleedAdded);
    defender.bleedTimer = 180;

    // Inflict concentrated structural shear on the latched anatomical zone
    const zone = attacker.grappleTargetZone || 'structural';
    let traumaTriggered: string | undefined;
    if (zone === 'limb') {
      defenderAnat.limbIntegrity = Math.max(0, defenderAnat.limbIntegrity - shearDamage * 1.3);
      if (defenderAnat.limbIntegrity < 40 && !defenderAnat.limbFractured) {
        defenderAnat.limbFractured = true;
        traumaTriggered = 'LIMB BONE TORSION FRACTURE!';
      }
    } else if (zone === 'organ') {
      defenderAnat.organIntegrity = Math.max(0, defenderAnat.organIntegrity - shearDamage * 1.3);
      if (defenderAnat.organIntegrity < 45 && !defenderAnat.organHemorrhage) {
        defenderAnat.organHemorrhage = true;
        traumaTriggered = 'DEEP THORACIC HEMORRHAGE!';
      }
    } else if (zone === 'tail') {
      defenderAnat.tailIntegrity = Math.max(0, defenderAnat.tailIntegrity - shearDamage * 1.3);
      if (defenderAnat.tailIntegrity < 45 && !defenderAnat.tailLacerated) {
        defenderAnat.tailLacerated = true;
        traumaTriggered = 'CAUDOFEMORALIS TENDON SEVERED!';
      }
    } else {
      defenderAnat.structuralIntegrity = Math.max(0, defenderAnat.structuralIntegrity - shearDamage * 1.3);
      if (defenderAnat.structuralIntegrity < 40 && !defenderAnat.structuralBroken) {
        defenderAnat.structuralBroken = true;
        traumaTriggered = `${(defenderAnat.weakPointName || 'ARMOR').toUpperCase()} WRENCHED OPEN!`;
      }
    }

    return {
      damage: shearDamage,
      bleedAdded: shakeBleedAdded,
      shakeCount: attacker.grappleShakeCount,
      traumaTriggered,
      description: `${attacker.name} violently shakes ${defender.name} (x${attacker.grappleShakeCount} Core Tension Shear)!`,
    };
  }

  // ===========================================================================
  // STAGE 3 OF GRAB-SHAKE-RIP: TISSUE RIP & EDIBLE MEAT CHUNK EXTRACTION
  // ===========================================================================
  static executeGrappleRip(attacker: Dino, defender: Dino): GrappleResult {
    if (areDinosInSameGroup(attacker, defender)) {
      attacker.grabTargetId = undefined;
      defender.grabbedById = undefined;
      attacker.grappleStage = undefined;
      attacker.grappleShakeCount = 0;
      attacker.headYaw = 0;
      return {
        grappled: false,
        ripped: false,
        damage: 0,
        bleed: 0,
        description: `${attacker.name} released group mate ${defender.name}.`,
        brokeFree: true,
        attackerExhausted: false,
      };
    }
    const hasSerratedRip = hasAncientSkill(attacker, 'combat_serrated_evisceration');
    const shakes = Math.max(1, attacker.grappleShakeCount || 1);
    const shakeMultiplier = (1.0 + Math.min(3, shakes) * 0.38) * (hasSerratedRip ? 1.35 : 1.0);
    const m1 = this.getOntogeneticMassKg(attacker);
    const massFactor = Math.max(0.5, Math.min(2.4, Math.pow(m1 / 1100, 0.34)));
    const tierMult =
      attacker.tier === 'ancient'
        ? 2.50
        : attacker.tier === 'elder'
          ? 2.25
          : attacker.tier === 'adult'
            ? 1.70
            : attacker.tier === 'sub-adult'
              ? 0.90
              : attacker.tier === 'juvenile'
                ? 0.45
                : 0.22;
    const ripDamage = Math.max(
      10,
      Math.round(18 * (attacker.size || 1.0) * tierMult * massFactor * (attacker.strikePower || 1.0) * shakeMultiplier)
    );

    defender.health = Math.max(0, defender.health - ripDamage);
    defender.bleedStacks = Math.min(10, (defender.bleedStacks || 0) + (hasSerratedRip ? 4 : 2) + Math.min(3, shakes));
    defender.bleedTimer = 180;
    attacker.stamina = Math.max(0, (attacker.stamina ?? 100) - 12);
    if (hasSerratedRip) {
      const healHp = Math.round((attacker.maxHealth || 150) * 0.18);
      attacker.health = Math.min(attacker.maxHealth || 150, (attacker.health || 100) + healHp);
    }

    // Release grapple lock cleanly and recoil attacker backward with ripped meat chunk
    attacker.grabTargetId = undefined;
    defender.grabbedById = undefined;
    attacker.grappleStage = undefined;
    attacker.grappleShakeCount = 0;
    attacker.headYaw = 0;

    const chunkCalories = Math.round(
      95 * Math.max(0.6, defender.size || 1.0) * shakeMultiplier * (hasSerratedRip ? 1.5 : 1.0)
    );
    const isDefenderAncient =
      hasSerratedRip ||
      defender.tier === 'ancient' ||
      (defender.age || 0) >= (defender.maxAge || 20000) * 0.99;
    const rippedMeatChunk: CarriedCorpse = {
      id: generateId(),
      calories: chunkCalories,
      maxCalories: chunkCalories,
      species: defender.species,
      subspecies: defender.subspecies,
      dinoName: `${defender.name}'s Torn Flesh`,
      tier: defender.tier,
      size: Math.min(0.85, Math.max(0.35, (defender.size || 1.0) * 0.45)),
      foodCategory: 'meat',
      quality: hasSerratedRip ? 1.85 : 1.45, // Freshly ripped prime tissue gives high metabolic growth quality
      hasSpiritPressure: isDefenderAncient,
      spiritValue: isDefenderAncient ? 28 : 0,
    };

    // Place torn meat chunk directly into attacker's jaws if carnivore/Spinosaurus and not already carrying
    if (!attacker.carriedCorpse && (attacker.species === 'carnivore' || attacker.subspecies === 'Spinosaurus')) {
      attacker.carriedCorpse = rippedMeatChunk;
    }

    // Harvest genetic shard from successful tissue extraction
    attacker.dnaShardsHarvested = (attacker.dnaShardsHarvested || 0) + (hasSerratedRip ? 2 : 1);

    return {
      grappled: false,
      ripped: true,
      damage: ripDamage,
      bleed: 3 + Math.min(3, shakes),
      description: `${attacker.name} executed a Tissue Rip on ${defender.name}, tearing off a ${chunkCalories} cal meat chunk (+${hasSerratedRip ? 2 : 1} DNA Shard${isDefenderAncient ? ', +Spirit Pressure' : ''})!`,
      brokeFree: false,
      attackerExhausted: false,
      rippedMeatChunk,
    };
  }

  // Active bite grab holding physics
  static updateBiteGrab(attacker: Dino, defender: Dino): GrappleResult {
    const attackerPaleo = getPaleoDefaults(attacker.subspecies || attacker.name);
    const defenderPaleo = getPaleoDefaults(defender.subspecies || defender.name);
    const m1 = attacker.mass || attackerPaleo.mass || 1000;
    const m2 = defender.mass || defenderPaleo.mass || 1000;

    if (attacker.grappleShakeTimer && attacker.grappleShakeTimer > 0) {
      attacker.grappleShakeTimer--;
      const osc = Math.sin(attacker.grappleShakeTimer * 0.85) * 0.45;
      attacker.headYaw = osc;
    }

    const targetVx = defender.vx || 0;
    const targetVy = defender.vy || 0;
    const targetSpeed = Math.hypot(targetVx, targetVy);

    // Escape momentum: target mass * target velocity
    const targetEscapeMomentum = (m2 * Math.max(0.005, targetSpeed * 60)) / 100;

    const holdStaminaCost = 0.25 * Math.sqrt(Math.max(0.2, m2 / m1));
    attacker.stamina = Math.max(0, (attacker.stamina || 0) - holdStaminaCost);

    let attackerExhausted = false;
    if (attacker.stamina <= 0) {
      attackerExhausted = true;
      attacker.isExhausted = true;
    }

    const grabDegradation = targetEscapeMomentum * 0.08 + 0.36;
    attacker.grabStrength = Math.max(0, (attacker.grabStrength || 0) - grabDegradation);

    if (attacker.grabTimer !== undefined) {
      attacker.grabTimer--;
    }

    let damage = 0;
    let bleed = 1;

    if (
      attackerExhausted ||
      (attacker.grabStrength !== undefined && attacker.grabStrength <= 0) ||
      (attacker.grabTimer !== undefined && attacker.grabTimer <= 0)
    ) {
      attacker.grabTargetId = undefined;
      defender.grabbedById = undefined;
      attacker.grappleStage = undefined;
      attacker.grappleShakeCount = 0;
      attacker.headYaw = 0;

      const ripDamage = Math.round(6 * Math.sqrt(m1 / m2));
      damage = ripDamage;
      bleed = 2;
      defender.bleedStacks = Math.min(10, (defender.bleedStacks || 0) + 1);
      defender.bleedTimer = 180;
      defender.health = Math.max(0, defender.health - ripDamage);

      return {
        grappled: false,
        ripped: true,
        damage,
        bleed,
        description: attackerExhausted
          ? `${attacker.name} succumbed to muscular exhaustion and lost bite grip on ${defender.name}!`
          : `${defender.name} tore free from ${attacker.name}'s bite grab with kinetic momentum!`,
        brokeFree: true,
        attackerExhausted,
      };
    }

    // Clamp defender movement while held in jaws
    defender.vx = (defender.vx || 0) * 0.22;
    defender.vy = (defender.vy || 0) * 0.22;

    const dx = defender.x - attacker.x;
    const dy = defender.y - attacker.y;
    const dist = Math.hypot(dx, dy);
    const REST_LENGTH = 0.85;

    if (dist > REST_LENGTH) {
      const force = (dist - REST_LENGTH) * 0.45;
      const angle = Math.atan2(dy, dx);
      const totalMass = m1 + m2;

      attacker.x += Math.cos(angle) * (force * (m2 / totalMass));
      attacker.y += Math.sin(angle) * (force * (m2 / totalMass));

      defender.x -= Math.cos(angle) * (force * (m1 / totalMass));
      defender.y -= Math.sin(angle) * (force * (m1 / totalMass));
    }

    // Apply passive jaw-crush damage periodically (every 18 ticks ≈ 0.5s) rather than every single tick
    if (((attacker.grabTimer || 0) % 18) === 0) {
      damage = Math.max(1, Math.round(1.5 * (attacker.size || 1.0)));
      defender.health = Math.max(0, defender.health - damage);
    }

    return {
      grappled: true,
      ripped: false,
      damage,
      bleed: 1,
      description: `${attacker.name} maintains a crushing jaw lock on ${defender.name} (${Math.round(attacker.grabStrength || 0)} grip remaining)`,
      brokeFree: false,
      attackerExhausted: false,
    };
  }

  static calculateTurningKinematics(currentHeading: number, targetHeading: number): {
    speedModifier: number;
    turnRateModifier: number;
    angleDiff: number;
  } {
    const angleDiff = Math.abs(normalizeAngle(targetHeading - currentHeading));
    const cosAngle = Math.max(0, Math.cos(angleDiff / 2));
    const speedModifier = Math.max(0.25, Math.pow(cosAngle, 1.8));
    const turnRateModifier = 1.0 + (1.0 - speedModifier) * 1.6;

    return {
      speedModifier,
      turnRateModifier,
      angleDiff,
    };
  }

  /**
   * Returns species-accurate attack bone profile (Head Bone vs Tail Bone) and attack labels.
   */
  static getAttackBoneProfile(dino: Partial<Dino> | null | undefined): {
    boneType: 'head' | 'tail';
    defaultBoneName: string;
    resolvedBoneName: string;
    buttonTitle: string;
    tapLabel: string;
    holdLabel: string;
    lightAttackTitle: string;
    heavyAttackTitle: string;
    floatingIcon: string;
  } {
    const sub = String(dino?.subspecies || dino?.name || '').toLowerCase();
    const headBoneName = dino?.headBoneName || 'Head Bone';
    const tailBoneName = dino?.tailBoneName || 'Tail Bone';

    if (sub.includes('stego')) {
      return {
        boneType: 'tail',
        defaultBoneName: 'Tail',
        resolvedBoneName: tailBoneName,
        buttonTitle: 'TAIL ATTACK',
        tapLabel: `Tap: Tail Attack [${tailBoneName}]`,
        holdLabel: `Hold: Heavy Thagomizer Sweep [${tailBoneName}]`,
        lightAttackTitle: `TAIL ATTACK [${tailBoneName}]`,
        heavyAttackTitle: `THAGOMIZER SWEEP [${tailBoneName}]`,
        floatingIcon: '🦎',
      };
    }
    if (sub.includes('ankylo')) {
      return {
        boneType: 'tail',
        defaultBoneName: 'TailClub',
        resolvedBoneName: tailBoneName,
        buttonTitle: 'TAIL CLUB',
        tapLabel: `Tap: Tail Club Attack [${tailBoneName}]`,
        holdLabel: `Hold: Heavy Club Shatter [${tailBoneName}]`,
        lightAttackTitle: `TAIL CLUB [${tailBoneName}]`,
        heavyAttackTitle: `HEAVY CLUB SMASH [${tailBoneName}]`,
        floatingIcon: '🔨',
      };
    }
    if (sub.includes('trike') || sub.includes('tricera')) {
      return {
        boneType: 'head',
        defaultBoneName: 'Head_Horn',
        resolvedBoneName: headBoneName,
        buttonTitle: 'HORN ATTACK',
        tapLabel: `Tap: Horn Attack [${headBoneName}]`,
        holdLabel: `Hold: Heavy Horn Charge [${headBoneName}]`,
        lightAttackTitle: `HORN ATTACK [${headBoneName}]`,
        heavyAttackTitle: `HORN CHARGE [${headBoneName}]`,
        floatingIcon: '🦬',
      };
    }
    if (sub.includes('pachy')) {
      return {
        boneType: 'head',
        defaultBoneName: 'Head_Dome',
        resolvedBoneName: headBoneName,
        buttonTitle: 'SKULL SLAM',
        tapLabel: `Tap: Skull Slam [${headBoneName}]`,
        holdLabel: `Hold: Heavy Dome Ram [${headBoneName}]`,
        lightAttackTitle: `SKULL SLAM [${headBoneName}]`,
        heavyAttackTitle: `HEAVY DOME RAM [${headBoneName}]`,
        floatingIcon: '💥',
      };
    }
    if (sub.includes('carno')) {
      return {
        boneType: 'head',
        defaultBoneName: 'Head_Jaw',
        resolvedBoneName: headBoneName,
        buttonTitle: 'HORN BITE',
        tapLabel: `Tap: Head Bite [${headBoneName}]`,
        holdLabel: `Hold: Heavy Horn Ram & Bite [${headBoneName}]`,
        lightAttackTitle: `HEAD BITE [${headBoneName}]`,
        heavyAttackTitle: `HORN RAM & BITE [${headBoneName}]`,
        floatingIcon: '🦷',
      };
    }
    if (sub.includes('oviraptor') || sub.includes('ptero') || sub.includes('quetzal')) {
      return {
        boneType: 'head',
        defaultBoneName: 'Head_Beak',
        resolvedBoneName: headBoneName,
        buttonTitle: 'BEAK STRIKE',
        tapLabel: `Tap: Beak Strike [${headBoneName}]`,
        holdLabel: `Hold: Heavy Beak Latch [${headBoneName}]`,
        lightAttackTitle: `BEAK STRIKE [${headBoneName}]`,
        heavyAttackTitle: `HEAVY BEAK LATCH [${headBoneName}]`,
        floatingIcon: '🦅',
      };
    }

    // Default for T-Rex, Spinosaurus, Plesiosaurus, Velociraptor, Allosaurus, etc.
    return {
      boneType: 'head',
      defaultBoneName: 'Head_Jaw',
      resolvedBoneName: headBoneName,
      buttonTitle: 'BITE ATTACK',
      tapLabel: `Tap: Head Bite [${headBoneName}]`,
      holdLabel: `Hold: Heavy Jaw Grab [${headBoneName}]`,
      lightAttackTitle: `HEAD BITE [${headBoneName}]`,
      heavyAttackTitle: `CRUSHING JAW BITE [${headBoneName}]`,
      floatingIcon: '🦷',
    };
  }

  /**
   * Computes the exact world-tile coordinates (x, y) of a dinosaur's Head Bone or Tail Bone.
   * Uses the live 3D skeleton bone position synced from ThreeMapOverlay if available and fresh,
   * otherwise computes the anatomical skeletal offset along the dinosaur's heading and size.
   */
  static getDinoBoneWorldPosition(
    dino: Partial<Dino>,
    boneType: 'head' | 'tail'
  ): { x: number; y: number; boneName: string } {
    const cx = Number(dino.x || 0);
    const cy = Number(dino.y || 0);
    const size = Math.max(0.45, Math.min(1.6, Number(dino.size || 0.85)));
    const heading =
      typeof dino.heading === 'number' && !Number.isNaN(dino.heading)
        ? dino.heading
        : dino.facing === -1
        ? Math.PI
        : 0;

    if (boneType === 'head' && dino.headBoneWorld) {
      const dx = dino.headBoneWorld.x - cx;
      const dy = dino.headBoneWorld.y - cy;
      if (Math.hypot(dx, dy) <= 1.5) {
        return {
          x: dino.headBoneWorld.x,
          y: dino.headBoneWorld.y,
          boneName: dino.headBoneName || 'Head',
        };
      }
    }

    if (boneType === 'tail' && dino.tailBoneWorld) {
      const dx = dino.tailBoneWorld.x - cx;
      const dy = dino.tailBoneWorld.y - cy;
      if (Math.hypot(dx, dy) <= 1.5) {
        return {
          x: dino.tailBoneWorld.x,
          y: dino.tailBoneWorld.y,
          boneName: dino.tailBoneName || 'Tail',
        };
      }
    }

    // Anatomical skeletal offset in ground tile units (1 tile = 1.0 unit)
    const offsetDist = boneType === 'head' ? 0.36 * size : 0.42 * size;
    const dir = boneType === 'head' ? 1 : -1;
    return {
      x: cx + Math.cos(heading) * offsetDist * dir,
      y: cy + Math.sin(heading) * offsetDist * dir,
      boneName:
        boneType === 'head'
          ? dino.headBoneName || 'Head'
          : dino.tailBoneName || 'Tail',
    };
  }

  /**
   * Returns the world-tile position of the dinosaur's active attack bone (Head for biters/horned, Tail for Stego/Ankylo).
   */
  static getAttackOriginWorldPosition(dino: Partial<Dino>): {
    x: number;
    y: number;
    boneType: 'head' | 'tail';
    boneName: string;
    profile: ReturnType<typeof CombatEngine.getAttackBoneProfile>;
  } {
    const profile = CombatEngine.getAttackBoneProfile(dino);
    const pos = CombatEngine.getDinoBoneWorldPosition(dino, profile.boneType);
    return {
      x: pos.x,
      y: pos.y,
      boneType: profile.boneType,
      boneName: pos.boneName,
      profile,
    };
  }

  /**
   * Checks whether two entities or a bone origin and target are within 1 ground tile (1.0 world unit) distance.
   */
  static getGroundTileDistance(
    origin: { x: number; y: number },
    target: { x: number; y: number },
    targetBodyRadius = 0
  ): number {
    const rawDist = Math.hypot(target.x - origin.x, target.y - origin.y);
    return Math.max(0, rawDist - Math.max(0, Math.min(0.25, targetBodyRadius)));
  }

  static isWithinOneGroundTile(
    origin: { x: number; y: number },
    target: { x: number; y: number },
    targetBodyRadius = 0
  ): boolean {
    return CombatEngine.getGroundTileDistance(origin, target, targetBodyRadius) <= 1.0;
  }
}

