import { Dino, MutationLogEntry } from '../types';
import { generateId } from '../constants';

// Scientific mutation templates for authentic paleobiological adaptations
interface MutationTemplate {
  type: MutationLogEntry['type'];
  title: string;
  description: string;
  geneAffected: string;
  changeRange: [number, number];
  rarity: MutationLogEntry['rarity'];
  triggerEvent: string;
}

const MUTATION_TEMPLATES: MutationTemplate[] = [
  {
    type: 'spontaneous_mutation',
    title: 'Actin-Myosin Kinetic Polymerization',
    description: 'A spontaneous point mutation in regulatory myofibril loci significantly enhanced burst contraction velocity.',
    geneAffected: 'maxSprintSpeed',
    changeRange: [0.08, 0.18],
    rarity: 'rare',
    triggerEvent: 'Spontaneous Replication Drift'
  },
  {
    type: 'spontaneous_mutation',
    title: 'Osteoclast Reabsorption Suppression',
    description: 'Somatic gene mutation elevated trabecular compact bone thickness against crushing forces.',
    geneAffected: 'boneDensity',
    changeRange: [0.10, 0.22],
    rarity: 'rare',
    triggerEvent: 'Mineral Stress'
  },
  {
    type: 'adaptation',
    title: 'Hypertrophied Olfactory Turbinates',
    description: 'Continuous long-range scent tracking triggered cellular neurogenesis in nasal epithelial receptors.',
    geneAffected: 'olfactoryReceptor',
    changeRange: [0.06, 0.15],
    rarity: 'common',
    triggerEvent: 'Scent Tracking Senses'
  },
  {
    type: 'adaptation',
    title: 'Mitochondrial ATP Phosphorylation Surge',
    description: 'Metabolic adaptation optimizing cellular calorie conversion rate during sustained locomotion.',
    geneAffected: 'metabolicEfficiency',
    changeRange: [0.05, 0.14],
    rarity: 'common',
    triggerEvent: 'Nutritional Surge'
  },
  {
    type: 'adaptation',
    title: 'Reticulated Keratin Cross-Linking',
    description: 'Repeated minor abrasions stimulated dermal fibroblasts to produce thickened keratinized epidermal scutes.',
    geneAffected: 'armorDensity',
    changeRange: [0.07, 0.16],
    rarity: 'rare',
    triggerEvent: 'Dermal Combat Stress'
  },
  {
    type: 'epigenetic_trigger',
    title: 'Sympathetic Adrenaline Hyper-Response',
    description: 'Near-fatal territorial skirmishes unmethylated stress-response promoters, elevating pain thresholds.',
    geneAffected: 'painTolerance',
    changeRange: [0.10, 0.25],
    rarity: 'apex',
    triggerEvent: 'Severe Trauma Survival'
  },
  {
    type: 'epigenetic_trigger',
    title: 'Vascular Angiogenesis Rapid Repair',
    description: 'Systemic cytokine cascade accelerated wound coagulation and tissue regeneration kinetics.',
    geneAffected: 'woundHealing',
    changeRange: [0.08, 0.18],
    rarity: 'rare',
    triggerEvent: 'Laceration Recovery'
  },
  {
    type: 'environmental_stress',
    title: 'Heat Shock Protein (Hsp70) Expression',
    description: 'Prolonged exposure to crater thermal vents upregulated molecular chaperones against thermal denaturing.',
    geneAffected: 'thermalTolerance',
    changeRange: [0.06, 0.16],
    rarity: 'common',
    triggerEvent: 'Thermal Vent Exposure'
  },
  {
    type: 'environmental_stress',
    title: 'Hypoxic Myoglobin Oxygen Storing',
    description: 'Subaquatic foraging triggered increased red-cell hematocrit and skeletal muscle myoglobin density.',
    geneAffected: 'cellularRegeneration',
    changeRange: [0.07, 0.17],
    rarity: 'rare',
    triggerEvent: 'Aquatic Dive Pressure'
  },
  {
    type: 'adaptation',
    title: 'Jaw Adductor Mechanical Lever Optimization',
    description: 'Bone-cracking bite dynamics stimulated hypertrophic masseter anchor points on squamosal bone.',
    geneAffected: 'strikePower',
    changeRange: [0.09, 0.24],
    rarity: 'apex',
    triggerEvent: 'Apex Predatory Strike'
  }
];

export class MutationSystem {
  
  // Generate a realistic chronological history of mutations up to the dinosaur's current age/tier
  static generateInitialHistory(dino: {
    tier: string;
    age: number;
    subspecies?: string;
    species?: string;
    traits?: string[];
  }): MutationLogEntry[] {
    const history: MutationLogEntry[] = [];
    const baseTime = Date.now() - (dino.age || 5000) * 50; // historical timestamp
    
    // 1. Hatchling Lineage Inheritance (Always present at inception)
    history.push({
      id: generateId(),
      timestamp: baseTime,
      dinoAge: 0,
      type: 'lineage_inheritance',
      title: 'Ancestral Lineage Inheritance',
      description: `Inherited stable maternal genotype for ${dino.subspecies || dino.species || 'Theropod'} evolutionary traits and embryonic viability.`,
      geneAffected: 'metabolicEfficiency',
      change: 0.12,
      stage: 'hatchling',
      triggerEvent: 'Egg Incubation & Oviposition',
      rarity: 'common'
    });

    history.push({
      id: generateId(),
      timestamp: baseTime + 12000,
      dinoAge: 400,
      type: 'spontaneous_mutation',
      title: 'Early Embryonic Point Mutation',
      description: 'Spontaneous germline replication shift enhanced basal olfactory sensory receptor density.',
      geneAffected: 'olfactoryReceptor',
      change: 0.09,
      stage: 'hatchling',
      triggerEvent: 'Germline Replication',
      rarity: 'rare'
    });

    // 2. Juvenile Stage Milestones & Adaptations
    if (dino.tier !== 'hatchling') {
      history.push({
        id: generateId(),
        timestamp: baseTime + 40000,
        dinoAge: 2100,
        type: 'growth_milestone',
        title: 'Juvenile Core Activation',
        description: 'First major developmental growth spurt unlocked the Juvenile Core DNA ring, boosting growth hormones and immune response.',
        geneAffected: 'growthHormone',
        change: 0.15,
        stage: 'juvenile',
        triggerEvent: 'First Nest Departure',
        rarity: 'common'
      });

      history.push({
        id: generateId(),
        timestamp: baseTime + 85000,
        dinoAge: 4500,
        type: 'adaptation',
        title: 'Foraging Sensory Calibration',
        description: 'Continuous foraging and environmental exploration sharpened visual acuity and food scent differentiation.',
        geneAffected: 'visualAcuity',
        change: 0.11,
        stage: 'juvenile',
        triggerEvent: 'Autonomous Foraging',
        rarity: 'common'
      });
    }

    // 3. Sub-Adult Stage Milestones & Adaptations
    if (dino.tier === 'sub-adult' || dino.tier === 'adult' || dino.tier === 'elder') {
      history.push({
        id: generateId(),
        timestamp: baseTime + 160000,
        dinoAge: 7500,
        type: 'growth_milestone',
        title: 'Subadult Dev Expression',
        description: 'Skeletal mineralization and limb elongation unlocked the Subadult Development ring, increasing bone density and sprint momentum.',
        geneAffected: 'boneDensity',
        change: 0.18,
        stage: 'sub-adult',
        triggerEvent: 'Pack Roaming Induction',
        rarity: 'common'
      });

      history.push({
        id: generateId(),
        timestamp: baseTime + 220000,
        dinoAge: 10200,
        type: 'adaptation',
        title: 'Pack Synchronization Allele',
        description: 'Frequent social vocalizations and cooperative hunting stimulated vocal acoustic range and pack cohesion.',
        geneAffected: 'packCohesionAffinity',
        change: 0.14,
        stage: 'sub-adult',
        triggerEvent: 'Cooperative Pack Hunt',
        rarity: 'rare'
      });
    }

    // 4. Adult Stage Milestones & Adaptations
    if (dino.tier === 'adult' || dino.tier === 'elder') {
      history.push({
        id: generateId(),
        timestamp: baseTime + 310000,
        dinoAge: 14000,
        type: 'growth_milestone',
        title: 'Adult Prime Morphogenesis',
        description: 'Attainment of sexual and physiological maturity unlocked Adult Express traits, maximizing strike power and muscular density.',
        geneAffected: 'strikePower',
        change: 0.22,
        stage: 'adult',
        triggerEvent: 'Territorial Prime Establishment',
        rarity: 'apex'
      });

      history.push({
        id: generateId(),
        timestamp: baseTime + 380000,
        dinoAge: 16800,
        type: 'epigenetic_trigger',
        title: 'Combat Scarring Callogenesis',
        description: 'Accumulation of healed impact fractures stimulated continuous periosteal ossification and armored scales.',
        geneAffected: 'armorDensity',
        change: 0.16,
        stage: 'adult',
        triggerEvent: 'Territory Skirmish Clashes',
        rarity: 'rare'
      });
    }

    // 5. Elder Stage Milestones & Legacy
    if (dino.tier === 'elder') {
      history.push({
        id: generateId(),
        timestamp: baseTime + 460000,
        dinoAge: 18900,
        type: 'growth_milestone',
        title: 'Elder Mastery & Neural Maturation',
        description: 'Decades of survival synthesized into the Elder Mastery ring, granting heightened environmental intuition and pack leadership.',
        geneAffected: 'leadership',
        change: 0.25,
        stage: 'elder',
        triggerEvent: 'Matriarch Lineage Ascension',
        rarity: 'legendary'
      });

      history.push({
        id: generateId(),
        timestamp: baseTime + 510000,
        dinoAge: 19800,
        type: 'adaptation',
        title: 'Legacy Genetic Resilience',
        description: 'Epigenetic stabilization protecting telomeric integrity against oxidative cellular senescence.',
        geneAffected: 'longevity',
        change: 0.20,
        stage: 'elder',
        triggerEvent: 'Lifelong Stress Hardening',
        rarity: 'legendary'
      });
    }

    return history;
  }

  // Record a new live mutation event onto a dinosaur
  static recordMutation(
    dino: Dino, 
    entry: Omit<MutationLogEntry, 'id' | 'timestamp' | 'dinoAge'>
  ): MutationLogEntry {
    if (!dino.mutationLog) {
      dino.mutationLog = this.generateInitialHistory(dino);
    }

    const fullEntry: MutationLogEntry = {
      id: generateId(),
      timestamp: Date.now(),
      dinoAge: Math.round(dino.age || 0),
      ...entry
    };

    dino.mutationLog.push(fullEntry);

    // Apply genetic modifier directly to dinosaur DNA attribute
    if (entry.geneAffected && typeof (dino as any)[entry.geneAffected] === 'number') {
      (dino as any)[entry.geneAffected] = Math.max(0.1, ((dino as any)[entry.geneAffected] || 1.0) + entry.change);
    }

    return fullEntry;
  }

  // Trigger a milestone mutation when a dinosaur transitions tiers
  static recordTierGrowth(dino: Dino, newTier: string): MutationLogEntry | null {
    const titles: Record<string, { title: string, desc: string, gene: string, change: number, rarity: MutationLogEntry['rarity'] }> = {
      'juvenile': {
        title: 'Developmental Shift: Juvenile Emergence',
        desc: 'Somatic growth triggered activation of early foraging adaptations and metabolic upregulation.',
        gene: 'growthHormone',
        change: 0.15,
        rarity: 'common'
      },
      'sub-adult': {
        title: 'Evolutionary Milestone: Subadult Skeletal Surge',
        desc: 'Rapid skeletal ossification and musculature expansion unlocked subadult agility and territorial defense alleles.',
        gene: 'boneDensity',
        change: 0.18,
        rarity: 'rare'
      },
      'adult': {
        title: 'Apex Maturation: Adult DNA Expression',
        desc: 'Endocrine maturation optimized jaw tension and peak striking power for dominant territory holding.',
        gene: 'strikePower',
        change: 0.22,
        rarity: 'apex'
      },
      'elder': {
        title: 'Transcendental Adaptation: Elder Mastery',
        desc: 'Advanced age and extensive survival experience yielded exceptional instinctual wisdom and legacy lineage genes.',
        gene: 'leadership',
        change: 0.28,
        rarity: 'legendary'
      },
      'ancient': {
        title: 'Primordial Ascension: Ancient One',
        desc: 'Surpassed mortal longevity limits, awakening primordial bio-luminescent aura resonance and softcap titan mass.',
        gene: 'boneDensity',
        change: 0.35,
        rarity: 'legendary'
      }
    };

    const info = titles[newTier];
    if (!info) return null;

    return this.recordMutation(dino, {
      type: 'growth_milestone',
      title: info.title,
      description: info.desc,
      geneAffected: info.gene,
      change: info.change,
      stage: newTier,
      triggerEvent: `Age Progression (${Math.round(dino.age || 0)} ticks)`,
      rarity: info.rarity
    });
  }

  // Trigger random adaptive or spontaneous mutation from environmental events
  static triggerRandomAdaptation(dino: Dino, triggerContext: string): MutationLogEntry {
    const template = MUTATION_TEMPLATES[Math.floor(Math.random() * MUTATION_TEMPLATES.length)];
    const change = +(template.changeRange[0] + Math.random() * (template.changeRange[1] - template.changeRange[0])).toFixed(2);

    return this.recordMutation(dino, {
      type: template.type,
      title: template.title,
      description: template.description,
      geneAffected: template.geneAffected,
      change,
      stage: dino.tier,
      triggerEvent: triggerContext || template.triggerEvent,
      rarity: template.rarity
    });
  }
}
