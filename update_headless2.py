with open('src/lib/headlessEngine.ts', 'r') as f:
    text = f.read()

idx = text.rfind('private recordTelemetrySnapshot(')
end_idx = text.find('}\n\n  private evaluateCriteria', idx)

old_body = text[idx:end_idx+1]
new_body = """  private recordTelemetrySnapshot(mortalityEvent?: string) {
    if (!this.state) return;
    const dinos = this.state.dinos;
    if (dinos.length === 0) return;

    const matriarchCount = dinos.filter(d => d.isMatriarch || d.role === 'matriarch').length;
    
    // Subspecies dominance
    const counts: Record<string, number> = {};
    dinos.forEach(d => {
      counts[d.subspecies] = (counts[d.subspecies] || 0) + 1;
    });
    const dominantSubspecies = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Unknown';

    // Disasters / Environmental tolerance averages
    let blizzSum = 0;
    let fireSum = 0;
    dinos.forEach(d => {
      blizzSum += (d.cellularRegeneration || 1.0);
      fireSum += (d.thermalTolerance || 1.0);
    });

    const sampleMatriarch = dinos.find(d => d.isMatriarch) || dinos[0];
    const bitmask = sampleMatriarch ? DreamcatcherDNASystem.serializeToBitmask(sampleMatriarch) : '0x00000000';
    const sampleLineage = sampleMatriarch ? `lineage_${sampleMatriarch.subspecies || sampleMatriarch.species}_${sampleMatriarch.id.slice(0, 6)}` : 'lineage_prime';

    this.telemetry.push({
      generation: this.state.generation || 1,
      tick: this.currentTick,
      population: dinos.length,
      matriarchCount,
      dominantSubspecies,
      averageFitness: this.calculateAverageFitness(),
      blizzardToleranceAvg: Math.round((blizzSum / dinos.length) * 100) / 100,
      fireToleranceAvg: Math.round((fireSum / dinos.length) * 100) / 100,
      specimenUuid: sampleMatriarch?.id || 'sample_0',
      lineageId: sampleLineage,
      lifeStage: sampleMatriarch?.tier || 'adult',
      ringTraitsBitmask: bitmask,
      mortalityEvent
    });
  }"""

text = text[:idx] + new_body + text[end_idx+1:]

with open('src/lib/headlessEngine.ts', 'w') as f:
    f.write(text)

print("Updated recordTelemetrySnapshot perfectly")
