with open('src/lib/headlessEngine.ts', 'r') as f:
    text = f.read()

# Import DreamcatcherDNASystem
if "from './dreamcatcherDNA'" not in text:
    text = "import { DreamcatcherDNASystem } from './dreamcatcherDNA';\n" + text

# Add Dreamcatcher bitmask to HeadlessTelemetryRecord interface
old_record = """export interface HeadlessTelemetryRecord {
  generation: number;
  tick: number;
  population: number;
  matriarchCount: number;
  dominantSubspecies: string;
  averageFitness: number;
  blizzardToleranceAvg: number;
  fireToleranceAvg: number;
  mortalityEvent?: string;
}"""

new_record = """export interface HeadlessTelemetryRecord {
  generation: number;
  tick: number;
  population: number;
  matriarchCount: number;
  dominantSubspecies: string;
  averageFitness: number;
  blizzardToleranceAvg: number;
  fireToleranceAvg: number;
  specimenUuid?: string;
  lineageId?: string;
  lifeStage?: string;
  ringTraitsBitmask?: string;
  mortalityEvent?: string;
}"""

if old_record in text:
    text = text.replace(old_record, new_record)
    print("Updated HeadlessTelemetryRecord interface")

# Update recordTelemetrySnapshot
old_snapshot_func = """  private recordTelemetrySnapshot(mortalityEvent?: string) {
    if (!this.state) return;
    const living = this.state.dinos;
    const matriarchs = living.filter(d => d.isMatriarch);
    
    // Subspecies breakdown
    const counts: Record<string, number> = {};
    living.forEach(d => {
      const name = d.subspecies || d.species;
      counts[name] = (counts[name] || 0) + 1;
    });
    let dom = 'None';
    let max = 0;
    Object.entries(counts).forEach(([k, v]) => {
      if (v > max) { max = v; dom = k; }
    });

    const blizzardAvg = living.length > 0
      ? +(living.reduce((s, d) => s + (d.cellularRegeneration || 1.0), 0) / living.length).toFixed(2)
      : 1.0;
    const fireAvg = living.length > 0
      ? +(living.reduce((s, d) => s + (d.thermalTolerance || 1.0), 0) / living.length).toFixed(2)
      : 1.0;

    this.telemetry.push({
      generation: this.state.generation || 1,
      tick: this.currentTick,
      population: living.length,
      matriarchCount: matriarchs.length,
      dominantSubspecies: dom,
      averageFitness: this.calculateAverageFitness(),
      blizzardToleranceAvg: blizzardAvg,
      fireToleranceAvg: fireAvg,
      mortalityEvent: mortalityEvent
    });
  }"""

new_snapshot_func = """  private recordTelemetrySnapshot(mortalityEvent?: string) {
    if (!this.state) return;
    const living = this.state.dinos;
    const matriarchs = living.filter(d => d.isMatriarch);
    
    // Subspecies breakdown
    const counts: Record<string, number> = {};
    living.forEach(d => {
      const name = d.subspecies || d.species;
      counts[name] = (counts[name] || 0) + 1;
    });
    let dom = 'None';
    let max = 0;
    Object.entries(counts).forEach(([k, v]) => {
      if (v > max) { max = v; dom = k; }
    });

    const blizzardAvg = living.length > 0
      ? +(living.reduce((s, d) => s + (d.cellularRegeneration || 1.0), 0) / living.length).toFixed(2)
      : 1.0;
    const fireAvg = living.length > 0
      ? +(living.reduce((s, d) => s + (d.thermalTolerance || 1.0), 0) / living.length).toFixed(2)
      : 1.0;

    const sampleMatriarch = matriarchs[0] || living[0];
    const bitmask = sampleMatriarch ? DreamcatcherDNASystem.serializeToBitmask(sampleMatriarch) : '0x00000000';
    const sampleLineage = sampleMatriarch ? `lineage_${sampleMatriarch.subspecies || sampleMatriarch.species}_${sampleMatriarch.id.slice(0, 6)}` : 'lineage_prime';

    this.telemetry.push({
      generation: this.state.generation || 1,
      tick: this.currentTick,
      population: living.length,
      matriarchCount: matriarchs.length,
      dominantSubspecies: dom,
      averageFitness: this.calculateAverageFitness(),
      blizzardToleranceAvg: blizzardAvg,
      fireToleranceAvg: fireAvg,
      specimenUuid: sampleMatriarch?.id || 'sample_0',
      lineageId: sampleLineage,
      lifeStage: sampleMatriarch?.tier || 'adult',
      ringTraitsBitmask: bitmask,
      mortalityEvent: mortalityEvent
    });
  }"""

if old_snapshot_func in text:
    text = text.replace(old_snapshot_func, new_snapshot_func)
    print("Updated recordTelemetrySnapshot with Bitmask and Lineage")

with open('src/lib/headlessEngine.ts', 'w') as f:
    f.write(text)

