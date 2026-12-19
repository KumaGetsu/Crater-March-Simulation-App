with open('src/types.ts', 'r') as f:
    text = f.read()

# Add Dreamcatcher types import or definitions
snippet_to_find = "export type Dino = {"
dreamcatcher_type_snippet = """export interface MatriarchMemoryPool {
  matriarchId: string;
  lineageId: string;
  subspecies: string;
  totalClutchesLaid: number;
  survivalExperienceCount: number;
  adaptationSkew: Record<string, number>;
  environmentalToleranceTags: Record<string, number>;
  memories: any[];
  locusWeights: Record<string, number>;
}

"""

if "export interface MatriarchMemoryPool" not in text:
    text = text.replace(snippet_to_find, dreamcatcher_type_snippet + snippet_to_find)

# Also add matriarchMemoryPool and ringTraitsBitmask to Dino type
if "matriarchMemoryPool?: MatriarchMemoryPool;" not in text:
    target_dino_field = "  traits?: DinoTrait[];"
    replacement_dino_field = """  traits?: DinoTrait[];
  matriarchMemoryPool?: MatriarchMemoryPool;
  ringTraitsBitmask?: string;"""
    text = text.replace(target_dino_field, replacement_dino_field)

with open('src/types.ts', 'w') as f:
    f.write(text)
print("Updated types.ts successfully")
