export type BaseSubspeciesKey =
  | 'rex'
  | 'tarbosaurus'
  | 'acrocanthosaurus'
  | 'ceratosaurus'
  | 'carnotaurus'
  | 'spino'
  | 'plesio'
  | 'ptero'
  | 'oviraptor'
  | 'trike'
  | 'stego'
  | 'anky'
  | 'pachycephalosaurus'
  | 'parasaurolophus'
  | 'raptor'
  | 'allo'
  | 'bronto';

export type AncientSkillCategory = 'nest' | 'roar' | 'combat' | 'evolution';
export type AncientEvolutionPathType = 'path_a' | 'path_b' | 'universal';

export interface AncientSkillSpec {
  id: string;
  subspeciesKey: BaseSubspeciesKey;
  name: string;
  icon: string;
  category: AncientSkillCategory;
  tier: 1 | 2 | 3;
  evolutionPath: AncientEvolutionPathType;
  spiritCost: number;
  pointCost: number;
  prerequisiteIds: string[];
  compatibleSpecies: Array<'carnivore' | 'herbivore' | 'piscivore'>;
  recommendedBaseSubspecies?: BaseSubspeciesKey[];
  mechanicTags: string[];
  summary: string;
  mechanicEffect: string;
  nestObjective: {
    id: string;
    label: string;
    shortHudLabel: string;
    goal: number;
    unit: string;
    rewardText: string;
  };
}

export interface CompactSkillDef {
  id: string;
  name: string;
  icon: string;
  cat: AncientSkillCategory;
  tier: 1 | 2 | 3;
  path: AncientEvolutionPathType;
  prereqs?: string[];
  tags: string[];
  summary: string;
  effect: string;
  objLabel: string;
  objShort: string;
  objGoal: number;
  objUnit: string;
  objReward?: string;
}

const DEFAULT_SPIRIT_COST: Record<1 | 2 | 3, number> = {
  1: 20,
  2: 35,
  3: 55,
};

export function buildSpeciesSkillTree(
  subspeciesKey: BaseSubspeciesKey,
  compatibleSpecies: Array<'carnivore' | 'herbivore' | 'piscivore'>,
  defs: CompactSkillDef[]
): AncientSkillSpec[] {
  return defs.map((d) => ({
    id: d.id,
    subspeciesKey,
    name: d.name,
    icon: d.icon,
    category: d.cat,
    tier: d.tier,
    evolutionPath: d.path,
    spiritCost: DEFAULT_SPIRIT_COST[d.tier],
    pointCost: 1,
    prerequisiteIds: d.prereqs || [],
    compatibleSpecies,
    recommendedBaseSubspecies: [subspeciesKey],
    mechanicTags: d.tags,
    summary: d.summary,
    mechanicEffect: d.effect,
    nestObjective: {
      id: `obj_${d.id}`,
      label: d.objLabel,
      shortHudLabel: d.objShort,
      goal: d.objGoal,
      unit: d.objUnit,
      rewardText: d.objReward || '+8% Nest EXP · +2 DNA Shards · +15 Spirit · +1 Skill Pt',
    },
  }));
}
