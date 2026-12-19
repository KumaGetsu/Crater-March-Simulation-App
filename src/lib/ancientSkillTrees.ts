import { AncientSkillSpec, BaseSubspeciesKey } from './ancientSkillsTypes';
import { THEROPOD_A_SKILL_TREES } from './ancientSkillsTheropodsA';
import { THEROPOD_B_SKILL_TREES } from './ancientSkillsTheropodsB';
import { HERBIVORE_A_SKILL_TREES } from './ancientSkillsHerbivoresA';
import { HERBIVORE_B_SKILL_TREES } from './ancientSkillsHerbivoresB';
import { AQUATIC_AERIAL_SKILL_TREES } from './ancientSkillsAquaticAerial';

export type {
  BaseSubspeciesKey,
  AncientSkillCategory,
  AncientEvolutionPathType,
  AncientSkillSpec,
} from './ancientSkillsTypes';

export const SPECIES_ANCIENT_SKILL_TREES: Record<BaseSubspeciesKey, AncientSkillSpec[]> = {
  ...THEROPOD_A_SKILL_TREES,
  ...THEROPOD_B_SKILL_TREES,
  ...HERBIVORE_A_SKILL_TREES,
  ...HERBIVORE_B_SKILL_TREES,
  ...AQUATIC_AERIAL_SKILL_TREES,
};

export const ALL_ANCIENT_SKILLS_CATALOG: AncientSkillSpec[] = Object.values(
  SPECIES_ANCIENT_SKILL_TREES
).flat();

const SKILL_BY_ID_MAP: Map<string, AncientSkillSpec> = new Map(
  ALL_ANCIENT_SKILLS_CATALOG.map((skill) => [skill.id, skill])
);

export function lookupAncientSkillById(skillId: string): AncientSkillSpec | null {
  return SKILL_BY_ID_MAP.get(skillId) || null;
}

export function getSkillTreeForBaseSubspecies(key: BaseSubspeciesKey): AncientSkillSpec[] {
  return SPECIES_ANCIENT_SKILL_TREES[key] || SPECIES_ANCIENT_SKILL_TREES.rex;
}
