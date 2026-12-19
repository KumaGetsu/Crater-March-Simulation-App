with open('src/components/HeadlessRunnerModal.tsx', 'r') as f:
    text = f.read()

old_csv_block = """    const headers = ["Generation", "Tick", "Population", "Matriarchs", "DominantSubspecies", "AvgFitness", "BlizzardTolerance", "FireTolerance", "Mortality"];
    const rows = progress.telemetryLogs.map(r => [
      r.generation,
      r.tick,
      r.population,
      r.matriarchCount,
      `"${r.dominantSubspecies}"`,
      r.averageFitness,
      r.blizzardToleranceAvg,
      r.fireToleranceAvg,
      `"${r.mortalityEvent || 'Active'}"`
    ]);"""

new_csv_block = """    const headers = [
      "Generation_ID", 
      "Tick", 
      "Specimen_UUID", 
      "Lineage_ID", 
      "Life_Stage", 
      "Ring_Traits_Bitmask", 
      "Population", 
      "Matriarchs", 
      "Dominant_Subspecies", 
      "Fitness_Score", 
      "Blizzard_Tolerance", 
      "Fire_Tolerance", 
      "Mortality_Cause"
    ];
    const rows = progress.telemetryLogs.map(r => [
      r.generation,
      r.tick,
      `"${r.specimenUuid || 'specimen_0'}"`,
      `"${r.lineageId || 'lineage_prime'}"`,
      `"${r.lifeStage || 'adult'}"`,
      `"${r.ringTraitsBitmask || '0x00000000'}"`,
      r.population,
      r.matriarchCount,
      `"${r.dominantSubspecies}"`,
      r.averageFitness,
      r.blizzardToleranceAvg,
      r.fireToleranceAvg,
      `"${r.mortalityEvent || 'Active'}"`
    ]);"""

if old_csv_block in text:
    text = text.replace(old_csv_block, new_csv_block)
    print("Updated HeadlessRunnerModal CSV export format to section 6 design document standards")
else:
    print("Notice: old_csv_block not matched")

with open('src/components/HeadlessRunnerModal.tsx', 'w') as f:
    f.write(text)

