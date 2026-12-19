import React, { useState } from 'react';
import { 
  Zap, 
  Play, 
  Square, 
  RotateCcw, 
  Activity, 
  BarChart3, 
  Dna, 
  CheckCircle, 
  AlertTriangle,
  ChevronRight,
  TrendingUp,
  Flame,
  Snowflake,
  ShieldAlert,
  Download
} from 'lucide-react';
import { HeadlessSimulationEngine, HeadlessProgress } from '../lib/headlessEngine';
import { GameState } from '../lib/ecosystem';

interface HeadlessRunnerModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentState: GameState;
  onApplyStateBackToInteractive: (state: GameState) => void;
}

export const HeadlessRunnerModal: React.FC<HeadlessRunnerModalProps> = ({
  isOpen,
  onClose,
  currentState,
  onApplyStateBackToInteractive
}) => {
  const [targetGen, setTargetGen] = useState<number>(10);
  const [maxTicks, setMaxTicks] = useState<number>(5000);
  const [engine] = useState(() => new HeadlessSimulationEngine());
  const [progress, setProgress] = useState<HeadlessProgress | null>(null);
  const [isFinished, setIsFinished] = useState<boolean>(false);

  if (!isOpen) return null;

  const handleStart = async () => {
    setIsFinished(false);
    engine.initialize(currentState);
    
    // Update config
    (engine as any).config.targetCriteria = {
      type: 'generations_count',
      targetValue: (currentState.generation || 1) + targetGen
    };
    (engine as any).config.maxTicksPerRun = maxTicks;

    const result = await engine.runSweep((p) => {
      setProgress({ ...p });
    });

    setProgress(result);
    setIsFinished(true);
  };

  const handleStop = () => {
    engine.stop();
  };

  const handleApplyToViewport = () => {
    const endState = engine.getState();
    if (endState) {
      onApplyStateBackToInteractive(endState);
      onClose();
    }
  };

  const handleExportCSV = () => {
    if (!progress || !progress.telemetryLogs.length) return;
    
    const headers = [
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
    ]);

    const csvContent = [headers.join(','), ...rows.map(row => row.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `crater_march_headless_telemetry_gen${progress.currentGeneration}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-4xl max-h-[90vh] bg-slate-900 border border-amber-500/30 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-100">
        
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-950/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-500/20 to-orange-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400">
              <Zap className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-white tracking-wide">
                  Headless Acceleration Mode
                </h2>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/30 uppercase tracking-widest font-semibold">
                  Dual-Layer Engine
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Bypasses WebGL canvas, shaders, and audio to run biological evolutionary sweeps at maximum CPU speed.
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
          >
            ✕
          </button>
        </div>

        {/* Configuration Bar */}
        <div className="px-6 py-3 bg-slate-950/40 border-b border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs font-mono">
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-2 text-slate-300">
              <span>Target Generations (+):</span>
              <input 
                type="number" 
                min="1" 
                max="200" 
                value={targetGen}
                disabled={progress?.isRunning}
                onChange={e => setTargetGen(Math.max(1, parseInt(e.target.value) || 1))}
                className="w-16 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-center text-amber-300 font-bold focus:outline-none focus:border-amber-400"
              />
            </label>
            <label className="flex items-center gap-2 text-slate-300">
              <span>Max Ticks:</span>
              <input 
                type="number" 
                min="500" 
                max="50000" 
                step="500"
                value={maxTicks}
                disabled={progress?.isRunning}
                onChange={e => setMaxTicks(Math.max(500, parseInt(e.target.value) || 500))}
                className="w-24 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-center text-amber-300 font-bold focus:outline-none focus:border-amber-400"
              />
            </label>
          </div>

          <div className="flex items-center gap-2">
            {!progress?.isRunning ? (
              <button
                onClick={handleStart}
                className="flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-bold rounded-lg shadow-lg shadow-amber-500/20 transition transform active:scale-95"
              >
                <Play className="w-4 h-4 fill-current" />
                Launch Sweep
              </button>
            ) : (
              <button
                onClick={handleStop}
                className="flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-lg shadow-lg shadow-rose-600/20 transition"
              >
                <Square className="w-4 h-4 fill-current" />
                Stop Execution
              </button>
            )}

            {isFinished && (
              <button
                onClick={handleApplyToViewport}
                className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg shadow-lg shadow-emerald-600/20 transition"
              >
                <CheckCircle className="w-4 h-4" />
                Load Result to Viewport
              </button>
            )}

            {progress?.telemetryLogs && progress.telemetryLogs.length > 0 && (
              <button
                onClick={handleExportCSV}
                className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg border border-slate-700 transition"
                title="Download Standard Telemetry CSV"
              >
                <Download className="w-4 h-4" />
                Export CSV
              </button>
            )}
          </div>
        </div>

        {/* Live Metrics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-6 bg-slate-900/50 border-b border-slate-800">
          <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl">
            <span className="text-[10px] uppercase font-mono text-slate-400 block mb-1">Generations Processed</span>
            <div className="text-2xl font-black font-mono text-amber-400">
              {progress ? progress.currentGeneration : currentState.generation || 1}
            </div>
            <span className="text-[10px] text-slate-500">Target: {(currentState.generation || 1) + targetGen}</span>
          </div>

          <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl">
            <span className="text-[10px] uppercase font-mono text-slate-400 block mb-1">Sim Ticks / Speed</span>
            <div className="text-2xl font-black font-mono text-cyan-400">
              {progress ? `${progress.ticksPerSec} tps` : '0 tps'}
            </div>
            <span className="text-[10px] text-slate-500">{progress?.currentTick || 0} ticks elapsed</span>
          </div>

          <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl">
            <span className="text-[10px] uppercase font-mono text-slate-400 block mb-1">Population Census</span>
            <div className="text-2xl font-black font-mono text-emerald-400">
              {progress ? progress.populationCount : currentState.dinos.length}
            </div>
            <span className="text-[10px] text-slate-500">Living specimens</span>
          </div>

          <div className="p-3 bg-slate-950/60 border border-slate-800 rounded-xl">
            <span className="text-[10px] uppercase font-mono text-slate-400 block mb-1">Mean Pack Fitness</span>
            <div className="text-2xl font-black font-mono text-violet-400">
              {progress ? progress.averageFitness : '--'}
            </div>
            <span className="text-[10px] text-slate-500">Survival / energy index</span>
          </div>
        </div>

        {/* Milestone & Telemetry Log Stream */}
        <div className="flex-1 p-6 overflow-y-auto space-y-4">
          {progress?.milestoneAchieved && (
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-3 text-emerald-300 text-xs">
              <CheckCircle className="w-5 h-5 shrink-0 text-emerald-400" />
              <div>
                <strong>Milestone Reached:</strong> {progress.milestoneMessage}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-amber-400" />
              <span>Generational Telemetry Snapshots (High Throughput)</span>
            </div>
            <span className="text-[10px] font-mono text-slate-500">
              {progress?.telemetryLogs.length || 0} records logged
            </span>
          </div>

          <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden font-mono text-[11px]">
            <table className="w-full text-left">
              <thead className="bg-slate-900/90 text-slate-400 text-[10px] uppercase border-b border-slate-800">
                <tr>
                  <th className="py-2 px-3">Gen</th>
                  <th className="py-2 px-3">Tick</th>
                  <th className="py-2 px-3">Pop</th>
                  <th className="py-2 px-3">Dominant Taxon</th>
                  <th className="py-2 px-3">Blizzard Tol.</th>
                  <th className="py-2 px-3">Fire Tol.</th>
                  <th className="py-2 px-3">Fitness</th>
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-900/60 text-slate-300">
                {progress?.telemetryLogs && progress.telemetryLogs.length > 0 ? (
                  progress.telemetryLogs.slice().reverse().map((log, idx) => (
                    <tr key={idx} className="hover:bg-slate-900/40">
                      <td className="py-1.5 px-3 text-amber-300 font-bold">{log.generation}</td>
                      <td className="py-1.5 px-3 text-slate-400">{log.tick}</td>
                      <td className="py-1.5 px-3 text-emerald-300">{log.population}</td>
                      <td className="py-1.5 px-3 text-cyan-300">{log.dominantSubspecies}</td>
                      <td className="py-1.5 px-3 text-sky-400">{log.blizzardToleranceAvg}x</td>
                      <td className="py-1.5 px-3 text-orange-400">{log.fireToleranceAvg}x</td>
                      <td className="py-1.5 px-3 text-violet-300">{log.averageFitness}</td>
                      <td className="py-1.5 px-3 text-slate-400">
                        {log.mortalityEvent ? (
                          <span className="text-rose-400">{log.mortalityEvent}</span>
                        ) : (
                          <span className="text-emerald-400">Active</span>
                        )}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-600">
                      Click "Launch Sweep" to begin accelerated generational testing.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-slate-800 bg-slate-950 flex items-center justify-between text-xs text-slate-500">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Dual-Layer Engine: Bypasses Three.js WebGL draw calls during execution
          </span>
          <button 
            onClick={onClose}
            className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded transition"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
};
