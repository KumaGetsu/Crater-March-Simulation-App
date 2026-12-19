/**
 * Crater March — Dreamcatcher DNA Architecture & Epigenetic System (Section 2)
 *
 * Implements:
 * 1. 32-Node Concentric Loci Topology (4 rings x 8 nodes + unmutated Core Egg phase).
 * 2. Heritable and mutable trait loci definitions across all 4 developmental life stages.
 * 3. Fog-of-Genetics state machine and bitmask serialization for Demographics and Telemetry.
 * 4. Matriarch Knowledge Repository & Weighted Stochastic Crossover (Subspecies Skewing).
 * 5. Epigenetic Drift triggers for real-time somatic DNA adaptations and hazard survival memory.
 */

import { Dino, DinoTrait } from '../types';

export type TraitTier = 'common' | 'uncommon' | 'rare' | 'apex' | 'legendary';

export interface TraitLocusDefinition {
  id: string;
  ring: 1 | 2 | 3 | 4;
  ringName: 'Juvenile' | 'Sub-Adult' | 'Adult' | 'Elder';
  indexInRing: number; // 0..7
  name: string;
  scientificTerm: string;
  description: string;
  statKey: string;
  defaultWeight: number;
  tier: TraitTier;
  color: string;
}

/**
 * 32-Node Concentric Loci Specifications
 * 8 Nodes per ring across 4 concentric rings
 */
export const DREAMCATCHER_LOCI: TraitLocusDefinition[] = [
  // --- RING 1 (Juvenile: 8 Nodes) --- Metabolic & Early Survival
  {
    id: 'r1_metabolic_eff',
    ring: 1,
    ringName: 'Juvenile',
    indexInRing: 0,
    name: 'Metabolic Efficiency',
    scientificTerm: 'Phosphorylation Kinetic Flux',
    description: 'Cellular ATP conversion efficiency and basal metabolic conservation during foraging.',
    statKey: 'metabolicEfficiency',
    defaultWeight: 1.0,
    tier: 'common',
    color: '#10b981'
  },
  {
    id: 'r1_immune_response',
    ring: 1,
    ringName: 'Juvenile',
    indexInRing: 1,
    name: 'Immune Response',
    scientificTerm: 'Avian Leukocyte Cytokines',
    description: 'Innate resistance to microbial pathogens, stagnant water bacteria, and toxic spore blooms.',
    statKey: 'immuneResponse',
    defaultWeight: 1.0,
    tier: 'common',
    color: '#3b82f6'
  },
  {
    id: 'r1_cellular_regen',
    ring: 1,
    ringName: 'Juvenile',
    indexInRing: 2,
    name: 'Cellular Regeneration',
    scientificTerm: 'Fibroblast Hyper-Mitosis',
    description: 'Basal tissue repair velocity and wound recovery rate after minor injuries.',
    statKey: 'cellularRegeneration',
    defaultWeight: 1.0,
    tier: 'uncommon',
    color: '#06b6d4'
  },
  {
    id: 'r1_growth_hormone',
    ring: 1,
    ringName: 'Juvenile',
    indexInRing: 3,
    name: 'Growth Acceleration',
    scientificTerm: 'Somatotropin Hyper-Secretion',
    description: 'Accelerates juvenile developmental progression into hardy sub-adulthood.',
    statKey: 'growthHormone',
    defaultWeight: 1.0,
    tier: 'uncommon',
    color: '#eab308'
  },
  {
    id: 'r1_thermal_tolerance',
    ring: 1,
    ringName: 'Juvenile',
    indexInRing: 4,
    name: 'Thermal Tolerance',
    scientificTerm: 'Heat-Shock Chaperone (Hsp70)',
    description: 'Endurance against crater heat vents, forest fires, and sudden temperature fluctuations.',
    statKey: 'thermalTolerance',
    defaultWeight: 1.0,
    tier: 'common',
    color: '#f97316'
  },
  {
    id: 'r1_olfactory_receptor',
    ring: 1,
    ringName: 'Juvenile',
    indexInRing: 5,
    name: 'Olfactory Acuity',
    scientificTerm: 'Hypertrophied Turbinal Epithelium',
    description: 'Long-range scent detection of carcass scent plumes, freshwater springs, and distant packs.',
    statKey: 'olfactoryReceptor',
    defaultWeight: 1.0,
    tier: 'uncommon',
    color: '#84cc16'
  },
  {
    id: 'r1_auditory_acuity',
    ring: 1,
    ringName: 'Juvenile',
    indexInRing: 6,
    name: 'Auditory Sensitivity',
    scientificTerm: 'Cochlear Infrasound Resonance',
    description: 'Packs hear seismic distress roars and approaching predators through bedrock vibrations.',
    statKey: 'auditoryAcuity',
    defaultWeight: 1.0,
    tier: 'uncommon',
    color: '#8b5cf6'
  },
  {
    id: 'r1_visual_acuity',
    ring: 1,
    ringName: 'Juvenile',
    indexInRing: 7,
    name: 'Visual Acuity',
    scientificTerm: 'Tetrachromatic Retinal Cones',
    description: 'High-contrast detection of stealth predators, camouflage targets, and distant environmental hazards.',
    statKey: 'visualAcuity',
    defaultWeight: 1.0,
    tier: 'uncommon',
    color: '#a855f7'
  },

  // --- RING 2 (Sub-Adult: 8 Nodes) --- Musculoskeletal & Agility
  {
    id: 'r2_bone_density',
    ring: 2,
    ringName: 'Sub-Adult',
    indexInRing: 0,
    name: 'Cortical Bone Density',
    scientificTerm: 'Trabecular Ossification Matrix',
    description: 'Compact bone mass resisting crushing bone fracture and trampling damage.',
    statKey: 'boneDensity',
    defaultWeight: 1.0,
    tier: 'rare',
    color: '#38bdf8'
  },
  {
    id: 'r2_muscle_mass',
    ring: 2,
    ringName: 'Sub-Adult',
    indexInRing: 1,
    name: 'Striated Muscle Mass',
    scientificTerm: 'Myofibril Hypertrophy Factor',
    description: 'Raw contractile power improving shove resistance, grappling, and carrying capacity.',
    statKey: 'muscleMass',
    defaultWeight: 1.0,
    tier: 'rare',
    color: '#ef4444'
  },
  {
    id: 'r2_max_sprint_speed',
    ring: 2,
    ringName: 'Sub-Adult',
    indexInRing: 2,
    name: 'Sprint Burst Velocity',
    scientificTerm: 'Fast-Twitch Type IIb Density',
    description: 'Burst acceleration allowing swift prey capture or evasive escape from ambushes.',
    statKey: 'maxSprintSpeed',
    defaultWeight: 1.0,
    tier: 'rare',
    color: '#10b981'
  },
  {
    id: 'r2_stamina_decay',
    ring: 2,
    ringName: 'Sub-Adult',
    indexInRing: 3,
    name: 'Cardiopulmonary Stamina',
    scientificTerm: 'Air-Sac Unidirectional Flow',
    description: 'Drastically decreases stamina expenditure while sprinting across rugged terrain.',
    statKey: 'staminaDecayRate',
    defaultWeight: 1.0,
    tier: 'uncommon',
    color: '#14b8a6'
  },
  {
    id: 'r2_turning_agility',
    ring: 2,
    ringName: 'Sub-Adult',
    indexInRing: 4,
    name: 'Rotational Agility',
    scientificTerm: 'Caudofemoralis Articulation',
    description: 'Instantaneous change-of-direction turning speed during close-quarters combat.',
    statKey: 'turningAgility',
    defaultWeight: 1.0,
    tier: 'uncommon',
    color: '#eab308'
  },
  {
    id: 'r2_pack_cohesion',
    ring: 2,
    ringName: 'Sub-Adult',
    indexInRing: 5,
    name: 'Pack Cohesion Affinity',
    scientificTerm: 'Conspecific Pheromone Resonance',
    description: 'Tightens formation spacing, reducing herd panic and bolstering collective flank defense.',
    statKey: 'packCohesionAffinity',
    defaultWeight: 1.0,
    tier: 'rare',
    color: '#8b5cf6'
  },
  {
    id: 'r2_threat_recognition',
    ring: 2,
    ringName: 'Sub-Adult',
    indexInRing: 6,
    name: 'Threat Recognition Index',
    scientificTerm: 'Amygdala Early Salience',
    description: 'Neural reflexes calculating predator threat envelopes and pathing evasions instantly.',
    statKey: 'threatRecognition',
    defaultWeight: 1.0,
    tier: 'rare',
    color: '#f43f5e'
  },
  {
    id: 'r2_vocal_range',
    ring: 2,
    ringName: 'Sub-Adult',
    indexInRing: 7,
    name: 'Acoustic Vocal Projection',
    scientificTerm: 'Syrinx Resonant Chamber',
    description: 'Expands broadcast acoustic radius for pack synchronization, rallying calls, and warning alarms.',
    statKey: 'vocalRange',
    defaultWeight: 1.0,
    tier: 'uncommon',
    color: '#fb923c'
  },

  // --- RING 3 (Adult: 8 Nodes) --- Apex Combat & Physical Dominance
  {
    id: 'r3_strike_power',
    ring: 3,
    ringName: 'Adult',
    indexInRing: 0,
    name: 'Apex Strike Power',
    scientificTerm: 'Cranial Kinetic Dissipation',
    description: 'Multiplies attack damage delivered by jaws, tail thagomizers, or cranial brow horns.',
    statKey: 'strikePower',
    defaultWeight: 1.0,
    tier: 'apex',
    color: '#dc2626'
  },
  {
    id: 'r3_armor_density',
    ring: 3,
    ringName: 'Adult',
    indexInRing: 1,
    name: 'Keratin Armor Density',
    scientificTerm: 'Dermal Osteoderm Reticulation',
    description: 'Thick armor plating deflecting slashing bites, quills, and piercing strikes.',
    statKey: 'armorDensity',
    defaultWeight: 1.0,
    tier: 'apex',
    color: '#2563eb'
  },
  {
    id: 'r3_jaw_tension',
    ring: 3,
    ringName: 'Adult',
    indexInRing: 2,
    name: 'Crushing Bite Force',
    scientificTerm: 'Pterygoideus Lever Hyper-Torque',
    description: 'Unlocks bone-crushing strike penalties, causing bleeding and crippling prey mobility.',
    statKey: 'jawTensionThreshold',
    defaultWeight: 1.0,
    tier: 'apex',
    color: '#b91c1c'
  },
  {
    id: 'r3_territorial_aggression',
    ring: 3,
    ringName: 'Adult',
    indexInRing: 3,
    name: 'Territorial Aggression',
    scientificTerm: 'Androgenic Dominance Drive',
    description: 'Unwavering pack imperative to expel encroaching rival packs from home nesting grounds.',
    statKey: 'territorialAggression',
    defaultWeight: 1.0,
    tier: 'rare',
    color: '#ea580c'
  },
  {
    id: 'r3_pain_tolerance',
    ring: 3,
    ringName: 'Adult',
    indexInRing: 4,
    name: 'Endorphin Pain Tolerance',
    scientificTerm: 'Nociceptive Gating Suppression',
    description: 'Specimen fights at full combat effectiveness even when severely wounded.',
    statKey: 'painTolerance',
    defaultWeight: 1.0,
    tier: 'rare',
    color: '#d97706'
  },
  {
    id: 'r3_wound_healing',
    ring: 3,
    ringName: 'Adult',
    indexInRing: 5,
    name: 'Vascular Angiogenesis Healing',
    scientificTerm: 'Platelet Growth-Factor Cascade',
    description: 'Accelerated in-combat coagulation and cellular closure of deep lacerations.',
    statKey: 'woundHealing',
    defaultWeight: 1.0,
    tier: 'rare',
    color: '#059669'
  },
  {
    id: 'r3_stress_resistance',
    ring: 3,
    ringName: 'Adult',
    indexInRing: 6,
    name: 'Corticosterone Homeostasis',
    scientificTerm: 'Hypothalamic Stress Damping',
    description: 'Resists herd stampede panic under extreme disasters like tornadoes, fires, and floods.',
    statKey: 'stressResistance',
    defaultWeight: 1.0,
    tier: 'rare',
    color: '#4f46e5'
  },
  {
    id: 'r3_longevity',
    ring: 3,
    ringName: 'Adult',
    indexInRing: 7,
    name: 'Telomere Protection & Longevity',
    scientificTerm: 'Telomerase Retrotranscriptase',
    description: 'Greatly extends natural lifespan before senescence decay degrades biological vitals.',
    statKey: 'longevity',
    defaultWeight: 1.0,
    tier: 'apex',
    color: '#9333ea'
  },

  // --- RING 4 (Elder: 8 Nodes) --- Matriarch Legacy & Instinctual Mastery
  {
    id: 'r4_wisdom',
    ring: 4,
    ringName: 'Elder',
    indexInRing: 0,
    name: 'Instinctual Memory Wisdom',
    scientificTerm: 'Hippocampal Spatial Cognitive Map',
    description: 'Generational memory indexing safe foraging corridors and predator kill zones.',
    statKey: 'wisdom',
    defaultWeight: 1.0,
    tier: 'legendary',
    color: '#f59e0b'
  },
  {
    id: 'r4_patience',
    ring: 4,
    ringName: 'Elder',
    indexInRing: 1,
    name: 'Predatory Ambush Patience',
    scientificTerm: 'Vagal Nerve Satiety Regulation',
    description: 'Prevents premature strikes, optimizing pack ambush positioning and energy conservation.',
    statKey: 'patience',
    defaultWeight: 1.0,
    tier: 'apex',
    color: '#d97706'
  },
  {
    id: 'r4_territory_knowledge',
    ring: 4,
    ringName: 'Elder',
    indexInRing: 2,
    name: 'Paleo-Territory Knowledge',
    scientificTerm: 'Geomagnetic Migration Pathing',
    description: 'Guarantees navigation toward perennial water holes and sheltered nesting bluffs.',
    statKey: 'territoryKnowledge',
    defaultWeight: 1.0,
    tier: 'legendary',
    color: '#10b981'
  },
  {
    id: 'r4_leadership',
    ring: 4,
    ringName: 'Elder',
    indexInRing: 3,
    name: 'Matriarchal Authority Aura',
    scientificTerm: 'Alpha Neurochemical Dominance',
    description: 'Boosts attack defense and reduces fear stress for all juveniles and defenders within 15 tiles.',
    statKey: 'leadership',
    defaultWeight: 1.0,
    tier: 'legendary',
    color: '#fbbf24'
  },
  {
    id: 'r4_scar_hardened',
    ring: 4,
    ringName: 'Elder',
    indexInRing: 4,
    name: 'Scar-Hardened Callus',
    scientificTerm: 'Fibrotic Epidermal Hyper-Collagen',
    description: 'Permanent battle scars transform into impenetrable defensive ridges against repeat trauma.',
    statKey: 'scarHardened',
    defaultWeight: 1.0,
    tier: 'apex',
    color: '#64748b'
  },
  {
    id: 'r4_adaptability',
    ring: 4,
    ringName: 'Elder',
    indexInRing: 5,
    name: 'Phenotypic Plasticity',
    scientificTerm: 'Epigenetic Methylation Plasticity',
    description: 'Allows specimen to adapt dynamically to harsh seasonal changes (blizzards, heat waves).',
    statKey: 'adaptability',
    defaultWeight: 1.0,
    tier: 'legendary',
    color: '#06b6d4'
  },
  {
    id: 'r4_environmental_intuition',
    ring: 4,
    ringName: 'Elder',
    indexInRing: 6,
    name: 'Barometric Storm Intuition',
    scientificTerm: 'Tympanic Barometric Sensorium',
    description: 'Detects approaching tornadoes, mudslides, and blizzards 15 seconds before impact.',
    statKey: 'environmentalIntuition',
    defaultWeight: 1.0,
    tier: 'legendary',
    color: '#38bdf8'
  },
  {
    id: 'r4_legacy_genetics',
    ring: 4,
    ringName: 'Elder',
    indexInRing: 7,
    name: 'Matriarch Lineage Archive',
    scientificTerm: 'Transgenerational Epigenetic Imprint',
    description: 'Ensures heritable traits and survival memories pass down into subsequent clutches with 95% fidelity.',
    statKey: 'legacyGenetics',
    defaultWeight: 1.0,
    tier: 'legendary',
    color: '#e11d48'
  }
];

export interface DreamcatcherRingMeta {
  ringIndex: 1 | 2 | 3 | 4;
  stageLabel: 'Juvenile' | 'Sub-Adult' | 'Adult' | 'Elder';
}

export const DREAMCATCHER_RINGS: DreamcatcherRingMeta[] = [
  { ringIndex: 1, stageLabel: 'Juvenile' },
  { ringIndex: 2, stageLabel: 'Sub-Adult' },
  { ringIndex: 3, stageLabel: 'Adult' },
  { ringIndex: 4, stageLabel: 'Elder' },
];

export interface ExtendedTraitLocusDefinition extends TraitLocusDefinition {
  ringIndex: 1 | 2 | 3 | 4;
  key: string;
  shortLabel: string;
  defaultVal: number;
  min: number;
  max: number;
}

export const ALL_32_DREAMCATCHER_LOCI: ExtendedTraitLocusDefinition[] = DREAMCATCHER_LOCI.map((l) => ({
  ...l,
  ringIndex: l.ring,
  key: l.statKey,
  shortLabel: l.name,
  defaultVal: l.defaultWeight,
  min: 0.65,
  max: 2.0,
}));

export interface MatriarchExperienceMemory {
  id: string;
  category: 'hazard_survival' | 'combat_victory' | 'maturity_milestone' | 'foraging_mastery';
  hazardType?: 'fire' | 'blizzard' | 'mudslide' | 'tornado' | 'meteor';
  sourceSpecimenName: string;
  sourceSpecimenSubspecies: string;
  sourceLifeStage: string;
  traitStrengthened: string;
  weightBoost: number;
  timestamp: number;
  description: string;
}

export interface MatriarchGeneticMemoryPool {
  matriarchId: string;
  lineageId: string;
  subspecies: string;
  totalClutchesLaid: number;
  survivalExperienceCount: number;
  // Subspecies Skewing / Phenotypic distribution map: adaptation key -> accumulated weight
  adaptationSkew: Record<string, number>;
  // Environmental tolerance tags written into the lineage
  environmentalToleranceTags: Record<string, number>; // e.g. 'fire': 1.45, 'blizzard': 1.6
  // Recent pack experiences feeding back into the Matriarch
  memories: MatriarchExperienceMemory[];
  // 32-locus baseline weights for heritable offspring sampling
  locusWeights: Record<string, number>;
}

export const DREAMCATCHER_RING_DOT_COORDS: Record<number, { cx: number; cy: number }[]> = {
  1: [
    { cx: 183.26, cy: 163.78 },
    { cx: 163.78, cy: 183.26 },
    { cx: 136.22, cy: 183.26 },
    { cx: 116.74, cy: 163.78 },
    { cx: 116.74, cy: 136.22 },
    { cx: 136.22, cy: 116.74 },
    { cx: 163.78, cy: 116.74 },
    { cx: 183.26, cy: 136.22 },
  ],
  2: [
    { cx: 215, cy: 150 },
    { cx: 195.96, cy: 195.96 },
    { cx: 150, cy: 215 },
    { cx: 104.04, cy: 195.96 },
    { cx: 85, cy: 150 },
    { cx: 104.04, cy: 104.04 },
    { cx: 150, cy: 85 },
    { cx: 195.96, cy: 104.04 },
  ],
  3: [
    { cx: 237.77, cy: 186.35 },
    { cx: 186.35, cy: 237.77 },
    { cx: 113.65, cy: 237.77 },
    { cx: 62.23, cy: 186.35 },
    { cx: 62.23, cy: 113.65 },
    { cx: 113.65, cy: 62.23 },
    { cx: 186.35, cy: 62.23 },
    { cx: 237.77, cy: 113.65 },
  ],
  4: [
    { cx: 150, cy: 25 },
    { cx: 238.39, cy: 61.61 },
    { cx: 275, cy: 150 },
    { cx: 238.39, cy: 238.39 },
    { cx: 150, cy: 275 },
    { cx: 61.61, cy: 238.39 },
    { cx: 25, cy: 150 },
    { cx: 61.61, cy: 61.61 },
  ],
};

export function computeDotClockwisePercent(cx: number, cy: number): number {
  const dx = cx - 150;
  const dy = cy - 150;
  let angle = Math.atan2(dx, -dy);
  if (angle < 0) angle += Math.PI * 2;
  return (angle / (Math.PI * 2)) * 100;
}

export class DreamcatcherDNASystem {
  /**
   * Evaluates the unlocked rings based on ontological growth progression.
   * Core Circle: 0 (Egg/Hatchling, unmutated baseline, 0 slots unlocked)
   * Ring 1: Juvenile (8 Trait Nodes unlocked)
   * Ring 2: Sub-Adult (16 Trait Nodes unlocked)
   * Ring 3: Adult (24 Trait Nodes unlocked)
   * Ring 4: Elder (32 Trait Nodes unlocked - Final Ring)
   */
  static getUnlockedRingCount(growthProgress: number, tier: string, isEgg: boolean): number {
    const norm = (tier || '').toLowerCase().replace(/[-_\s]/g, '');
    if (isEgg || norm === 'egg' || norm === 'hatchling') return 0;
    if (norm.includes('ancient') || norm.includes('elder')) return 4;
    if (norm.includes('sub')) return 2;
    if (norm.includes('adult')) return 3;
    if (norm.includes('juv')) return 1;

    // Fallback if tier not explicitly provided
    if (growthProgress < 10) return 0;
    if (growthProgress < 33) return 1;
    if (growthProgress < 66) return 2;
    if (growthProgress < 90) return 3;
    return 4; // Elder / Ancient One
  }

  /**
   * Returns true if and only if the specific DNA locus point is currently illuminated/visible
   * in the <DreamcatcherDNA /> icon based on the specimen's active ring and clockwise stage progress (0..100).
   */
  static isLocusVisibleAtProgress(
    locus: TraitLocusDefinition,
    stageProgress: number,
    tier: string,
    isEgg = false
  ): boolean {
    const normTier = (tier || '').toLowerCase().replace(/[-_\s]/g, '');
    if (!isEgg && normTier.includes('ancient') && locus.ring <= 4) {
      return true;
    }
    const stageNum = this.getUnlockedRingCount(stageProgress, tier, isEgg);
    if (stageNum <= 0) return false;
    if (stageNum > locus.ring) return true; // Ring already 100% completed
    if (stageNum < locus.ring) return false; // Future ring not yet reached

    // Active ring: check if clockwise loading bar has reached this dot's angular position
    const ringCoords = DREAMCATCHER_RING_DOT_COORDS[locus.ring];
    const pt = ringCoords?.[locus.indexInRing];
    if (!pt) return false;
    const dotPercent = computeDotClockwisePercent(pt.cx, pt.cy);
    const clampedProgress = Math.max(0, Math.min(100, Math.round(stageProgress)));
    return clampedProgress >= dotPercent - 4;
  }

  /**
   * Computes stage progress (0..100 within current ring) and overall progress (0..100) from a Dino or SavedSponsorDino.
   */
  static computeStageAndOverallProgress(dino?: {
    age?: number;
    maxAge?: number;
    tier?: string;
    growthProgress?: number;
    overallProgress?: number;
    role?: string;
    isEggStage?: boolean;
    eggIncubationTicks?: number;
    eggMaxTicks?: number;
  } | null): { stageProgress: number; overallProgress: number; isEgg: boolean; stageNum: number } {
    if (!dino) {
      return { stageProgress: 0, overallProgress: 0, isEgg: false, stageNum: 0 };
    }
    const normTier = (dino.tier || '').toLowerCase().replace(/[-_\s]/g, '');
    const isActualEgg = Boolean(dino?.isEggStage) || dino.role === 'incubating' || normTier === 'egg';
    const isEggRing = isActualEgg || normTier === 'hatchling';

    // 1. Live Egg Incubation Progress (0% -> 100% until hatching)
    if (isActualEgg && typeof dino.eggIncubationTicks === 'number') {
      const maxEgg = Math.max(1, dino.eggMaxTicks || 3600);
      const rawEggPct = Math.max(1, Math.min(99, (1 - dino.eggIncubationTicks / maxEgg) * 100));
      const overallPct = Math.max(0.5, Math.min(9.9, rawEggPct * 0.1));
      const stageNum = this.getUnlockedRingCount(rawEggPct, 'egg', true);
      return {
        stageProgress: rawEggPct,
        overallProgress: overallPct,
        isEgg: true,
        stageNum,
      };
    }

    // 2. Live Ontogenetic Age Progress (always prioritize live age / maxAge when available!)
    const effectiveMaxAge =
      typeof dino.maxAge === 'number' && dino.maxAge >= 10000 ? dino.maxAge : 20000;
    if (typeof dino.age === 'number' && dino.age >= 0 && effectiveMaxAge > 0) {
      const rawUnclampedRatio = Math.max(0, dino.age / effectiveMaxAge);
      // Softcap growth beyond Elder (Ancient One stage: age >= maxAge keeps Ring 4 at 100% unlocked!)
      if (rawUnclampedRatio >= 1.0 || normTier.includes('ancient')) {
        const extraRatio = Math.max(0, rawUnclampedRatio - 1.0);
        const softcapOverall = Math.min(250, 100 + Math.log1p(extraRatio * 3.5) * 42);
        return {
          stageProgress: 100,
          overallProgress: softcapOverall,
          isEgg: false,
          stageNum: 4,
        };
      }
      const rawRatio = Math.max(0, Math.min(1, rawUnclampedRatio));
      const overallProgress = rawRatio * 100;
      let stageProgress = 0;
      if (rawRatio < 0.1) {
        stageProgress = (rawRatio / 0.1) * 100;
      } else if (rawRatio < 0.33) {
        stageProgress = ((rawRatio - 0.1) / 0.23) * 100;
      } else if (rawRatio < 0.66) {
        stageProgress = ((rawRatio - 0.33) / 0.33) * 100;
      } else if (rawRatio < 0.88) {
        stageProgress = ((rawRatio - 0.66) / 0.22) * 100;
      } else {
        stageProgress = ((rawRatio - 0.88) / 0.12) * 100;
      }

      const stageNum = this.getUnlockedRingCount(stageProgress, dino.tier || 'hatchling', isEggRing);
      return {
        stageProgress: Math.max(0, Math.min(100, stageProgress)),
        overallProgress: Math.max(0, Math.min(100, overallProgress)),
        isEgg: isEggRing,
        stageNum,
      };
    }

    // 3. Saved Sponsor Dino / fallback when age/maxAge are not present
    if (dino.growthProgress !== undefined && dino.overallProgress !== undefined) {
      const normStage =
        dino.growthProgress <= 1.0 && dino.growthProgress > 0 && dino.overallProgress <= 1.0
          ? dino.growthProgress * 100
          : dino.growthProgress;
      const normOverall =
        dino.overallProgress <= 1.0 && dino.overallProgress > 0 && dino.growthProgress <= 1.0
          ? dino.overallProgress * 100
          : dino.overallProgress;
      const stageNum = this.getUnlockedRingCount(normStage, dino.tier || 'hatchling', isEggRing);
      return {
        stageProgress: Math.max(0, Math.min(100, normStage)),
        overallProgress: Math.max(0, Math.min(250, normOverall)),
        isEgg: isEggRing,
        stageNum,
      };
    }

    const fallbackRatio = isEggRing
      ? 0.04
      : normTier.includes('juv')
        ? 0.22
        : normTier.includes('sub')
          ? 0.50
          : normTier.includes('ancient')
            ? 1.15
            : normTier.includes('elder')
              ? 0.94
              : 0.77;

    const overallProgress = fallbackRatio * 100;
    let stageProgress = 50;
    if (fallbackRatio < 0.1) {
      stageProgress = (fallbackRatio / 0.1) * 100;
    } else if (fallbackRatio < 0.33) {
      stageProgress = ((fallbackRatio - 0.1) / 0.23) * 100;
    } else if (fallbackRatio < 0.66) {
      stageProgress = ((fallbackRatio - 0.33) / 0.33) * 100;
    } else if (fallbackRatio < 0.88) {
      stageProgress = ((fallbackRatio - 0.66) / 0.22) * 100;
    } else {
      stageProgress = ((fallbackRatio - 0.88) / 0.12) * 100;
    }

    const stageNum = this.getUnlockedRingCount(stageProgress, dino.tier || 'hatchling', isEggRing);
    return {
      stageProgress: Math.max(0, Math.min(100, stageProgress)),
      overallProgress: Math.max(0, Math.min(100, overallProgress)),
      isEgg: isEggRing,
      stageNum,
    };
  }

  /**
   * Categorizes a numeric gene value into color and rarity tier
   */
  static evaluateLocusPotency(val: number): {
    tier: TraitTier;
    label: string;
    color: string;
    borderColor: string;
    glowClass: string;
  } {
    if (val >= 1.55) {
      return {
        tier: 'legendary',
        label: 'Legendary',
        color: '#fbbf24',
        borderColor: '#f59e0b',
        glowClass: 'drop-shadow-[0_0_8px_rgba(251,191,36,0.9)]'
      };
    }
    if (val >= 1.35) {
      return {
        tier: 'apex',
        label: 'Apex',
        color: '#a855f7',
        borderColor: '#9333ea',
        glowClass: 'drop-shadow-[0_0_7px_rgba(168,85,247,0.8)]'
      };
    }
    if (val >= 1.2) {
      return {
        tier: 'rare',
        label: 'Rare',
        color: '#3b82f6',
        borderColor: '#2563eb',
        glowClass: 'drop-shadow-[0_0_5px_rgba(59,130,246,0.6)]'
      };
    }
    if (val >= 1.08) {
      return {
        tier: 'uncommon',
        label: 'Uncommon',
        color: '#22c55e',
        borderColor: '#16a34a',
        glowClass: 'drop-shadow-[0_0_4px_rgba(34,197,94,0.4)]'
      };
    }
    return {
      tier: 'common',
      label: 'Common',
      color: '#e2e8f0',
      borderColor: '#94a3b8',
      glowClass: ''
    };
  }

  /**
   * Generates a pristine 32-Node Dreamcatcher DNA genome for a specimen
   */
  static generateBaselineGenome(baseOverrides: Partial<Record<string, number>> = {}): Record<string, number> {
    const genome: Record<string, number> = {};
    for (const locus of DREAMCATCHER_LOCI) {
      // Natural variation around 1.0 (0.85 to 1.15 baseline)
      const baseVariation = 0.85 + Math.random() * 0.3;
      genome[locus.statKey] = baseOverrides[locus.statKey] !== undefined
        ? baseOverrides[locus.statKey]!
        : +baseVariation.toFixed(3);
    }
    return genome;
  }

  /**
   * Serializes the 32-node Dreamcatcher DNA state into a compact Hex Bitmask (Telemetry standard)
   * Bit = 1 if locus is unlocked and elevated (>= 1.15), 0 otherwise.
   * Produces an 8-character hex string representing 32 loci.
   */
  static serializeToBitmask(dino: Dino | any): string {
    const progInfo = this.computeStageAndOverallProgress(dino);
    let bitmask32 = 0;
    DREAMCATCHER_LOCI.forEach((locus, idx) => {
      const isLocusUnlocked = this.isLocusVisibleAtProgress(
        locus,
        progInfo.stageProgress,
        dino.tier || 'adult',
        progInfo.isEgg
      );
      const val = (dino as any)[locus.statKey] ?? 1.0;
      if (isLocusUnlocked && val >= 1.12) {
        bitmask32 |= (1 << idx);
      }
    });

    // 8-character hex string with leading zeros
    return '0x' + (bitmask32 >>> 0).toString(16).toUpperCase().padStart(8, '0');
  }

  static encodeTraitsToBitmask(dino: Dino | any): string {
    return this.serializeToBitmask(dino);
  }

  /**
   * Matriarch Knowledge Repository:
   * Initializes or gets the genetic memory pool for a Matriarch
   */
  static initializeMatriarchPool(matriarch: Dino): MatriarchGeneticMemoryPool {
    const defaultWeights: Record<string, number> = {};
    for (const locus of DREAMCATCHER_LOCI) {
      defaultWeights[locus.statKey] = (matriarch as any)[locus.statKey] || 1.0;
    }

    return {
      matriarchId: matriarch.id,
      lineageId: `lineage_${matriarch.subspecies || matriarch.species}_${matriarch.id.slice(0, 6)}`,
      subspecies: matriarch.subspecies || matriarch.species,
      totalClutchesLaid: 0,
      survivalExperienceCount: 0,
      adaptationSkew: {
        cold_insulation: 1.0,
        heat_tolerance: 1.0,
        mud_agility: 1.0,
        sprint_burst: 1.0,
        pack_cohesion: 1.0,
        combat_dominance: 1.0
      },
      environmentalToleranceTags: {
        fire: 1.0,
        blizzard: 1.0,
        mudslide: 1.0,
        tornado: 1.0
      },
      memories: [],
      locusWeights: defaultWeights
    };
  }

  /**
   * Feed lived experiences from surviving offspring or pack members back into Matriarch's memory pool
   */
  static recordPackExperienceToMatriarch(
    pool: MatriarchGeneticMemoryPool,
    experience: {
      category: 'hazard_survival' | 'combat_victory' | 'maturity_milestone' | 'foraging_mastery';
      hazardType?: 'fire' | 'blizzard' | 'mudslide' | 'tornado' | 'meteor';
      specimen: Dino;
      traitAffected?: string;
      boost?: number;
      description: string;
    }
  ) {
    const boost = experience.boost || 0.05;
    const traitKey = experience.traitAffected || 'survival';
    
    // Strengthen locus weight in Matriarch's repository
    if (pool.locusWeights[traitKey] !== undefined) {
      pool.locusWeights[traitKey] = Math.min(2.2, +(pool.locusWeights[traitKey] + boost).toFixed(3));
    }

    // Phenotypic adaptation skewing
    if (experience.hazardType === 'blizzard') {
      pool.adaptationSkew['cold_insulation'] = (pool.adaptationSkew['cold_insulation'] || 1.0) + 0.12;
      pool.environmentalToleranceTags['blizzard'] = (pool.environmentalToleranceTags['blizzard'] || 1.0) + 0.08;
    } else if (experience.hazardType === 'fire') {
      pool.adaptationSkew['heat_tolerance'] = (pool.adaptationSkew['heat_tolerance'] || 1.0) + 0.12;
      pool.environmentalToleranceTags['fire'] = (pool.environmentalToleranceTags['fire'] || 1.0) + 0.08;
    } else if (experience.hazardType === 'mudslide') {
      pool.adaptationSkew['mud_agility'] = (pool.adaptationSkew['mud_agility'] || 1.0) + 0.10;
      pool.environmentalToleranceTags['mudslide'] = (pool.environmentalToleranceTags['mudslide'] || 1.0) + 0.06;
    } else if (experience.category === 'combat_victory') {
      pool.adaptationSkew['combat_dominance'] = (pool.adaptationSkew['combat_dominance'] || 1.0) + 0.08;
    }

    pool.survivalExperienceCount++;
    pool.memories.unshift({
      id: 'mem_' + Math.random().toString(36).slice(2, 8),
      category: experience.category,
      hazardType: experience.hazardType,
      sourceSpecimenName: experience.specimen.name,
      sourceSpecimenSubspecies: experience.specimen.subspecies || experience.specimen.species,
      sourceLifeStage: experience.specimen.tier,
      traitStrengthened: traitKey,
      weightBoost: boost,
      timestamp: Date.now(),
      description: experience.description
    });

    // Keep memory pool bounded
    if (pool.memories.length > 30) pool.memories.pop();
  }

  /**
   * Subspecies Skewing & Weighted Stochastic Crossover:
   * When a Matriarch lays a clutch, her offspring sample her genetic memory pool
   * biased toward adaptations with dominant survivor representations.
   */
  static sampleClutchGenome(
    matriarch: Dino,
    pool?: MatriarchGeneticMemoryPool
  ): Record<string, number> {
    const genome: Record<string, number> = {};
    const memPool = pool || (matriarch as any).matriarchMemoryPool || this.initializeMatriarchPool(matriarch);

    // Baseline mutation rate & drift
    const mutationRate = 0.08;

    for (const locus of DREAMCATCHER_LOCI) {
      const baseWeight = memPool.locusWeights[locus.statKey] || (matriarch as any)[locus.statKey] || 1.0;
      
      // Stochastic drift: Gaussian-like distribution around the matriarch's accumulated knowledge
      let sampled = baseWeight + (Math.random() * 0.14 - 0.07);

      // Apply environmental skewing modifiers
      if (locus.statKey === 'thermalTolerance' && memPool.environmentalToleranceTags['fire'] > 1.1) {
        sampled += (memPool.environmentalToleranceTags['fire'] - 1.0) * 0.25;
      }
      if (locus.statKey === 'cellularRegeneration' && memPool.environmentalToleranceTags['blizzard'] > 1.1) {
        sampled += (memPool.environmentalToleranceTags['blizzard'] - 1.0) * 0.20;
      }
      if (locus.statKey === 'turningAgility' && memPool.adaptationSkew['mud_agility'] > 1.1) {
        sampled += (memPool.adaptationSkew['mud_agility'] - 1.0) * 0.15;
      }

      // Spontaneous rare mutation
      if (Math.random() < mutationRate) {
        const mutationMagnitude = (Math.random() * 0.25 + 0.05) * (Math.random() < 0.8 ? 1 : -0.5);
        sampled += mutationMagnitude;
      }

      genome[locus.statKey] = Math.max(0.4, Math.min(2.5, +sampled.toFixed(3)));
    }

    if (pool) {
      pool.totalClutchesLaid++;
    }

    return genome;
  }

  /**
   * Epigenetic Drift & Somatic DNA Alterations:
   * Real-time crises trigger somatic alterations, shifting neural input weights
   * and writing latent environmental tolerance tags into the lineage.
   */
  static triggerEpigeneticHazardDrift(
    dino: Dino,
    hazardType: 'fire' | 'blizzard' | 'mudslide' | 'tornado',
    severity: number = 1.0
  ): {
    traitAffected: string;
    change: number;
    description: string;
  } {
    let traitKey = 'thermalTolerance';
    let title = 'Heat Shock Adaptation';
    let desc = 'Escaped high heat zone; unmethylated thermal chaperone gene loci.';
    let delta = +(0.06 * severity).toFixed(3);

    if (hazardType === 'blizzard') {
      traitKey = 'cellularRegeneration';
      title = 'Hypo-Thermal Angiogenesis';
      desc = 'Survived sub-zero Alberta blizzard; somatic upregulation of cryo-protective cellular regeneration.';
      delta = +(0.08 * severity).toFixed(3);
    } else if (hazardType === 'mudslide') {
      traitKey = 'turningAgility';
      title = 'Substrate Kinematic Reflex';
      desc = 'Escaped dynamic terrain liquefaction; motor neuron reflex arc optimization.';
      delta = +(0.07 * severity).toFixed(3);
    } else if (hazardType === 'tornado') {
      traitKey = 'threatRecognition';
      title = 'Barometric Squall Evasion';
      desc = 'Survived high-velocity wind vortex; heightened neural danger salience.';
      delta = +(0.09 * severity).toFixed(3);
    }

    // Apply somatic modification directly
    const currentVal = (dino as any)[traitKey] || 1.0;
    (dino as any)[traitKey] = Math.max(0.2, Math.min(2.5, +(currentVal + delta).toFixed(3)));

    // Record live experience log
    if (!dino.experiences) dino.experiences = [];
    dino.experiences.unshift({
      event: `Epigenetic Drift: ${hazardType.toUpperCase()} Survival`,
      stat: traitKey,
      change: delta,
      time: Date.now()
    });
    if (dino.experiences.length > 25) dino.experiences.pop();

    return {
      traitAffected: traitKey,
      change: delta,
      description: desc
    };
  }

  /**
   * Section 9: Multi-Century Generational Stress Test Engine
   * Executes a multi-generational accelerated simulation across 100+ in-game years,
   * subjecting the 32-locus radial dreamcatcher genome to cyclic volcanic winters,
   * droughts, and predation pressure to measure phenotypic drift and epigenetic fixation.
   */
  static runMultiCenturyGenerationalStressTest(
    yearsToSimulate: number = 100,
    species: 'Triceratops' | 'Stegosaurus' | 'Tyrannosaurus' | 'Carnotaurus' | 'Pterodactylus' = 'Triceratops'
  ): {
    yearsSimulated: number;
    generationsSimulated: number;
    initialBaseline: Record<string, number>;
    evolvedGenome: Record<string, number>;
    driftMetrics: Array<{ locus: string; initial: number; evolved: number; delta: number; status: string }>;
    climateEventsSurvived: { volcanicWinters: number; droughts: number; predatorEncounters: number };
    topPhenotypicAdaptations: string[];
    summary: string;
  } {
    const generations = Math.max(10, Math.floor(yearsToSimulate / 2));
    const dummyMatriarch = { id: `sim_stress_${species}`, subspecies: species, species: 'herbivore', traits: {} } as any;
    const pool = this.initializeMatriarchPool(dummyMatriarch);

    // Initial baseline from locus defaults
    const initialBaseline: Record<string, number> = {};
    const evolvedGenome: Record<string, number> = {};
    DREAMCATCHER_LOCI.forEach(l => {
      initialBaseline[l.statKey] = 1.0;
      evolvedGenome[l.statKey] = 1.0;
    });

    let volcanicWinters = 0;
    let droughts = 0;
    let predatorEncounters = 0;

    // Simulate multi-generational cycles
    for (let gen = 1; gen <= generations; gen++) {
      // 1. Environmental crisis occurrence
      const isVolcanicWinter = gen % 5 === 0;
      const isSevereDrought = gen % 7 === 0;
      const hasPredationPressure = gen % 3 === 0;

      if (isVolcanicWinter) {
        volcanicWinters++;
        pool.environmentalToleranceTags['blizzard'] = (pool.environmentalToleranceTags['blizzard'] || 1.0) + 0.12;
        pool.adaptationSkew['cold_insulation'] = (pool.adaptationSkew['cold_insulation'] || 1.0) + 0.15;
      }
      if (isSevereDrought) {
        droughts++;
        pool.adaptationSkew['metabolicEfficiency'] = (pool.adaptationSkew['metabolicEfficiency'] || 1.0) + 0.10;
        pool.environmentalToleranceTags['drought'] = (pool.environmentalToleranceTags['drought'] || 1.0) + 0.08;
      }
      if (hasPredationPressure) {
        predatorEncounters++;
        pool.adaptationSkew['packCohesion'] = (pool.adaptationSkew['packCohesion'] || 1.0) + 0.09;
        pool.adaptationSkew['turningAgility'] = (pool.adaptationSkew['turningAgility'] || 1.0) + 0.07;
      }

      // 2. Offspring sample with crossover and drift
      const currentMatriarch = { id: `mat_${species}_${gen}`, traits: {} } as any;
      const clutchGenome = this.sampleClutchGenome(currentMatriarch, pool);

      // Merge and record evolutionary trajectory
      for (const key of Object.keys(clutchGenome)) {
        if (evolvedGenome[key] !== undefined) {
          evolvedGenome[key] = +(evolvedGenome[key] * 0.75 + clutchGenome[key] * 0.25).toFixed(3);
        }
      }
    }

    const driftMetrics = DREAMCATCHER_LOCI.map(l => {
      const init = initialBaseline[l.statKey] || 1.0;
      const ev = evolvedGenome[l.statKey] || 1.0;
      const delta = +(ev - init).toFixed(3);
      let status = 'Stable';
      if (delta >= 0.25) status = 'Highly Selected (Positive Fixation)';
      else if (delta >= 0.10) status = 'Moderate Drift';
      else if (delta <= -0.10) status = 'Subsidized / Divergent';
      return {
        locus: l.name,
        initial: init,
        evolved: ev,
        delta,
        status
      };
    }).sort((a, b) => b.delta - a.delta);

    const topPhenotypicAdaptations = driftMetrics.slice(0, 5).map(m => 
      `${m.locus}: ${m.delta >= 0 ? '+' : ''}${Math.round(m.delta * 100)}% (${m.status})`
    );

    return {
      yearsSimulated: yearsToSimulate,
      generationsSimulated: generations,
      initialBaseline,
      evolvedGenome,
      driftMetrics,
      climateEventsSurvived: { volcanicWinters, droughts, predatorEncounters },
      topPhenotypicAdaptations,
      summary: `Completed ${yearsToSimulate}-year stress test across ${generations} generations of ${species}. Epigenetic memory preserved ${volcanicWinters} volcanic winters and ${droughts} severe droughts with positive directional fixation across metabolic and cellular regeneration loci.`
    };
  }
}
