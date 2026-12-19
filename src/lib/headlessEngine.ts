import { DreamcatcherDNASystem } from './dreamcatcherDNA';
/**
 * Crater March — Headless Acceleration Engine (Section 1 & 5)
 * 
 * Bypasses WebGL canvas, Three.js scene graphs, and audio synthesis completely.
 * Executes raw biological simulation, pack dynamics, and multi-generational 
 * sweeps at maximum CPU throughput.
 */

import { GameState, updateEcosystem, initializeBoard } from './ecosystem';
import { Dino } from '../types';

export interface HeadlessConfig {
  targetGenerations: number;
  maxTicksPerRun: number;
  ticksPerBatch: number;
  targetCriteria?: {
    type: 'survivability_in_disaster' | 'generations_count' | 'extinction_check' | 'population_target';
    targetValue: number;
    hazardType?: string;
  };
}

export interface HeadlessProgress {
  isRunning: boolean;
  currentTick: number;
  currentGeneration: number;
  populationCount: number;
  averageFitness: number;
  elapsedMs: number;
  ticksPerSec: number;
  milestoneAchieved: boolean;
  milestoneMessage?: string;
  telemetryLogs: HeadlessTelemetryRecord[];
}

export interface HeadlessTelemetryRecord {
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
}

export class HeadlessSimulationEngine {
  private state: GameState | null = null;
  private isRunning: boolean = false;
  private currentTick: number = 0;
  private startTime: number = 0;
  private config: HeadlessConfig;
  private telemetry: HeadlessTelemetryRecord[] = [];
  private onProgressCallback?: (progress: HeadlessProgress) => void;
  private stopRequested: boolean = false;

  constructor(config: Partial<HeadlessConfig> = {}) {
    this.config = {
      targetGenerations: config.targetGenerations || 25,
      maxTicksPerRun: config.maxTicksPerRun || 20000,
      ticksPerBatch: config.ticksPerBatch || 200,
      targetCriteria: config.targetCriteria || {
        type: 'generations_count',
        targetValue: 25
      }
    };
  }

  public initialize(sourceState?: GameState) {
    if (sourceState) {
      // Clone state without DOM/Renderer references
      this.state = JSON.parse(JSON.stringify({
        ...sourceState,
        combatTexts: [],
        shockwaves: [],
        ambientParticles: []
      }));
    } else {
      const blankState: any = {
        grid: [], eggs: [], dinos: [], prey: [], critters: [], burrows: [], hazards: [],
        shockwaves: [], footprints: [], scentMarks: [], waterPools: [], trails: [], nests: [],
        logs: [], history: [], focusedId: '', focusTimer: 0, focusLocked: false, historyTimer: 0,
        initialized: false, weather: 'CLEAR', weatherTimer: 1800, isRecording: false,
        season: 'SPRING', seasonTimer: 18000, timeOfDay: 8, trees: [], rocks: [], clouds: [],
        fishes: [], combatTexts: [], tiktokSupporterQueue: [],
        temperature: 15, humidity: 40, speedMultiplier: 1.0, isHeadless: true, generation: 1,
        topMatriarchLineage: 'Gen 1 Alpha', fitnessGraph: [], ticks: 0, recordingTime: 0,
        zoom: 1.0, cameraX: 64, cameraY: 64, baseTw: 32, CANVAS_W: 1080, CANVAS_H: 1920,
        migrationPath: [], deceasedDinos: []
      };
      initializeBoard(blankState, { playSound: () => {}, addLog: () => {} });
      this.state = blankState;
    }
    this.currentTick = 0;
    this.telemetry = [];
    this.stopRequested = false;
  }

  public async runSweep(
    onProgress?: (progress: HeadlessProgress) => void
  ): Promise<HeadlessProgress> {
    if (!this.state) {
      this.initialize();
    }

    this.isRunning = true;
    this.stopRequested = false;
    this.startTime = performance.now();
    this.onProgressCallback = onProgress;

    const dummyCallbacks = {
      addLog: () => {},
      playSound: () => {},
      onDinoDied: (dino: Dino, reason?: string) => {
        if (Math.random() < 0.05) {
          this.recordTelemetrySnapshot(reason || 'Mortality');
        }
      }
    };

    let milestoneReached = false;
    let milestoneMsg = '';

    while (this.isRunning && !this.stopRequested && this.currentTick < this.config.maxTicksPerRun) {
      const batchEnd = Math.min(this.currentTick + this.config.ticksPerBatch, this.config.maxTicksPerRun);

      for (; this.currentTick < batchEnd; this.currentTick++) {
        if (!this.state) break;
        
        // Fast-forward ecosystem logic
        updateEcosystem(this.state, dummyCallbacks);

        // Check criteria
        const check = this.evaluateCriteria();
        if (check.met) {
          milestoneReached = true;
          milestoneMsg = check.message;
          this.isRunning = false;
          break;
        }

        // Check extinction
        if (this.state.dinos.length === 0 && this.state.eggs.length === 0) {
          milestoneReached = true;
          milestoneMsg = `Extinction event at tick ${this.currentTick}, Gen ${this.state.generation}`;
          this.isRunning = false;
          break;
        }

        // Periodic snapshot
        if (this.currentTick % 100 === 0) {
          this.recordTelemetrySnapshot();
        }
      }

      // Yield event loop to allow UI updates and prevent tab freeze
      const elapsed = performance.now() - this.startTime;
      const tps = Math.round((this.currentTick / Math.max(1, elapsed)) * 1000);

      if (this.onProgressCallback && this.state) {
        this.onProgressCallback({
          isRunning: this.isRunning,
          currentTick: this.currentTick,
          currentGeneration: this.state.generation || 1,
          populationCount: this.state.dinos.length,
          averageFitness: this.calculateAverageFitness(),
          elapsedMs: elapsed,
          ticksPerSec: tps,
          milestoneAchieved: milestoneReached,
          milestoneMessage: milestoneMsg,
          telemetryLogs: this.telemetry.slice(-20)
        });
      }

      await new Promise(resolve => setTimeout(resolve, 0));
    }

    this.isRunning = false;
    const finalElapsed = performance.now() - this.startTime;

    return {
      isRunning: false,
      currentTick: this.currentTick,
      currentGeneration: this.state?.generation || 1,
      populationCount: this.state?.dinos.length || 0,
      averageFitness: this.calculateAverageFitness(),
      elapsedMs: finalElapsed,
      ticksPerSec: Math.round((this.currentTick / Math.max(1, finalElapsed)) * 1000),
      milestoneAchieved: milestoneReached,
      milestoneMessage: milestoneMsg || `Sweep completed (${this.currentTick} ticks executed)`,
      telemetryLogs: this.telemetry
    };
  }

  public stop() {
    this.stopRequested = true;
    this.isRunning = false;
  }

  public getState(): GameState | null {
    return this.state;
  }

  private calculateAverageFitness(): number {
    if (!this.state || this.state.dinos.length === 0) return 0;
    const total = this.state.dinos.reduce((sum, d) => {
      const survivalScore = (d.age || 0) / 1000;
      const healthEfficiency = (d.health / Math.max(1, d.maxHealth)) * 100;
      const energyEfficiency = ((d.hunger || 50) + (d.thirst || 50)) / 2;
      return sum + (survivalScore * 0.4 + healthEfficiency * 0.3 + energyEfficiency * 0.3);
    }, 0);
    return Math.round((total / this.state.dinos.length) * 10) / 10;
  }

    private recordTelemetrySnapshot(mortalityEvent?: string) {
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
  }

  private evaluateCriteria(): { met: boolean; message: string } {
    if (!this.state) return { met: false, message: '' };

    const { targetCriteria } = this.config;
    if (!targetCriteria) return { met: false, message: '' };

    if (targetCriteria.type === 'generations_count') {
      if ((this.state.generation || 1) >= targetCriteria.targetValue) {
        return {
          met: true,
          message: `Target Generation (${targetCriteria.targetValue}) reached successfully.`
        };
      }
    }

    if (targetCriteria.type === 'population_target') {
      if (this.state.dinos.length >= targetCriteria.targetValue) {
        return {
          met: true,
          message: `Target Population (${targetCriteria.targetValue}) satisfied.`
        };
      }
    }

    return { met: false, message: '' };
  }
}
