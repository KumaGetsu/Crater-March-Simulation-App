import React, { useState } from 'react';
import { 
  X, 
  Dna, 
  ShieldAlert, 
  Sparkles, 
  Activity, 
  Layers, 
  Crown, 
  Award, 
  ChevronRight, 
  Info,
  Flame,
  Snowflake,
  Wind
} from 'lucide-react';
import { 
  DREAMCATCHER_LOCI, 
  DreamcatcherDNASystem, 
  TraitLocusDefinition,
  MatriarchGeneticMemoryPool
} from '../lib/dreamcatcherDNA';
import { DreamcatcherDNA } from './DreamcatcherDNA';
import { Dino } from '../types';

interface DreamcatcherInspectorModalProps {
  dino: Dino;
  maxHeight?: number;
  onClose: () => void;
}

export const DreamcatcherInspectorModal: React.FC<DreamcatcherInspectorModalProps> = ({
  dino,
  maxHeight = 520,
  onClose
}) => {
  const [selectedLocus, setSelectedLocus] = useState<TraitLocusDefinition>(DREAMCATCHER_LOCI[0]);
  const [activeTab, setActiveTab] = useState<'topology' | 'matriarch_repo' | 'epigenetic'>('topology');

  const overall = dino.overallProgress ?? (dino.age ? (dino.age / (dino.maxAge || 20000)) * 100 : 0);
  const stageProgress = dino.growthProgress !== undefined ? dino.growthProgress : (overall % 25) * 4;
  const normTier = (dino.tier || '').toLowerCase().replace(/[-_\s]/g, '');
  const isEgg = dino.role === 'incubating' || normTier === 'egg' || normTier === 'hatchling';
  const resolvedTier = normTier.includes('sub') ? 'sub-adult' : (dino.tier || 'adult');
  const unlockedRings = DreamcatcherDNASystem.getUnlockedRingCount(stageProgress, resolvedTier, isEgg);
  const bitmask = DreamcatcherDNASystem.serializeToBitmask(dino);

  // Extract stats
  const dnaStats: Record<string, number> = {};
  for (const l of DREAMCATCHER_LOCI) {
    dnaStats[l.statKey] = (dino as any)[l.statKey] ?? l.defaultWeight;
  }

  // Matriarch memory pool if matriarch or pack member
  const matriarchPool: MatriarchGeneticMemoryPool | undefined = (dino as any).matriarchMemoryPool;

  const currentVal = dnaStats[selectedLocus.statKey] ?? selectedLocus.defaultWeight;
  const potency = DreamcatcherDNASystem.evaluateLocusPotency(currentVal);
  const isSelectedUnlocked = DreamcatcherDNASystem.isLocusVisibleAtProgress(
    selectedLocus,
    stageProgress,
    resolvedTier,
    isEgg
  );

  return (
    <div 
      className="absolute top-full mt-2 right-0 w-[calc(100vw-20px)] max-w-[360px] sm:max-w-sm bg-slate-900/95 backdrop-blur-xl border border-white/10 rounded-2xl overflow-hidden shadow-2xl flex flex-col z-[260] pointer-events-auto select-auto text-slate-100 animate-fadeIn"
      style={{ maxHeight: `${maxHeight}px` }}
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Header (Sticky top matching Main Menu) */}
      <div className="px-3.5 py-2.5 bg-white/5 border-b border-white/10 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <div className="p-1.5 rounded-lg bg-[#f4a492]/15 border border-[#f4a492]/40 text-[#f4a492] shrink-0">
            <Dna size={15} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-[11px] font-black uppercase tracking-wider text-white truncate">
                DNA Genome Inspector
              </h3>
              {dino.isMatriarch && (
                <span className="flex items-center gap-0.5 text-[8px] uppercase px-1.5 py-0.2 rounded-full bg-[#f4a492]/20 text-[#f4a492] border border-[#f4a492]/40 font-bold shrink-0">
                  <Crown size={9} /> Alpha
                </span>
              )}
            </div>
            <p className="text-[9.5px] text-slate-400 truncate">
              {dino.name} • <span className="text-[#f4a492] font-bold capitalize">{dino.tier}</span> ({Math.floor(stageProgress)}%)
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          className="w-6 h-6 bg-white/10 hover:bg-red-500/80 rounded-full flex items-center justify-center text-slate-300 hover:text-white text-xs transition-colors shrink-0 ml-2"
          title="Close DNA Panel"
        >
          ×
        </button>
      </div>

      {/* Tab Navigation */}
      <div className="flex items-center gap-1 px-3 py-1.5 border-b border-white/10 bg-black/40 text-[9.5px] shrink-0 overflow-x-auto no-scrollbar">
        <button
          onClick={() => setActiveTab('topology')}
          className={`px-2 py-1 rounded-lg font-bold uppercase tracking-wider flex items-center gap-1 transition-colors whitespace-nowrap ${
            activeTab === 'topology'
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Layers size={11} /> 32-Node Rings
        </button>
        <button
          onClick={() => setActiveTab('matriarch_repo')}
          className={`px-2 py-1 rounded-lg font-bold uppercase tracking-wider flex items-center gap-1 transition-colors whitespace-nowrap ${
            activeTab === 'matriarch_repo'
              ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Crown size={11} /> Matriarch Pool
        </button>
        <button
          onClick={() => setActiveTab('epigenetic')}
          className={`px-2 py-1 rounded-lg font-bold uppercase tracking-wider flex items-center gap-1 transition-colors whitespace-nowrap ${
            activeTab === 'epigenetic'
              ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Sparkles size={11} /> Epigenetics
        </button>
      </div>

      {/* Scrollable Dropdown Body */}
      <div 
        className="overflow-y-auto flex flex-col w-full p-3 flex-1 gap-3 overscroll-contain touch-pan-y [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-white/20"
        style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}
        data-scrollable="true"
      >
        {activeTab === 'topology' && (
          <div className="flex flex-col gap-3 w-full">
            {/* Visual Radial Dreamcatcher + Selected Locus Card stacked cleanly for dropdown width */}
            <div className="flex flex-col gap-3 w-full">
              <div className="flex flex-col items-center justify-center p-3 bg-slate-950/50 rounded-xl border border-white/5 shadow-inner">
                <div className="text-center mb-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                    Fog-of-Genetics Radial Topology
                  </span>
                  <p className="text-[9px] text-slate-400">
                    {unlockedRings === 0 
                      ? 'Core Egg Phase: Unmutated baseline potential (0 points visible)' 
                      : `Ontological Ring ${unlockedRings} / 4 Active (${
                          DREAMCATCHER_LOCI.filter((l) =>
                            DreamcatcherDNASystem.isLocusVisibleAtProgress(l, stageProgress, resolvedTier, isEgg)
                          ).length
                        } / 32 Trait Loci Visible)`}
                  </p>
                </div>

                <DreamcatcherDNA
                  growthProgress={stageProgress}
                  tier={dino.tier}
                  isEgg={isEgg}
                  dnaStats={dnaStats}
                  dietQuality={dino.dietQuality}
                  size={180}
                  interactive={true}
                  onLocusClick={(locus) => setSelectedLocus(locus)}
                />

                {/* Ring Status Indicators */}
                <div className="grid grid-cols-4 gap-1.5 w-full mt-3 text-center">
                  {[
                    { ring: 1, name: 'Juvenile', count: 8 },
                    { ring: 2, name: 'Sub-Adult', count: 8 },
                    { ring: 3, name: 'Adult', count: 8 },
                    { ring: 4, name: 'Elder', count: 8 }
                  ].map(r => {
                    const isUnlocked = r.ring <= unlockedRings;
                    const isCurrent = r.ring === unlockedRings;
                    return (
                      <div 
                        key={r.ring}
                        className={`p-1.5 rounded-lg border text-[10px] flex flex-col transition-colors ${
                          isCurrent
                            ? 'bg-amber-500/20 border-amber-400 text-amber-300 shadow'
                            : isUnlocked 
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-300/80' 
                            : 'bg-black/20 border-white/5 text-slate-500'
                        }`}
                      >
                        <span className="font-bold">R{r.ring}</span>
                        <span className="text-[8.5px] truncate">{r.name}</span>
                        <span className="text-[7.5px] opacity-75 font-mono">
                          {isCurrent ? `${Math.floor(stageProgress)}%` : isUnlocked ? 'Unlocked' : 'Hidden'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Currently Selected Locus Card & Detailed Spec */}
              <div className="flex flex-col justify-between gap-2.5 p-3 bg-slate-950/60 rounded-xl border border-slate-800">
                {isSelectedUnlocked ? (
                  <>
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-between border-b border-slate-800/80 pb-2">
                        <div>
                          <span className="text-[9.5px] font-bold uppercase text-slate-400">
                            Ring {selectedLocus.ring} ({selectedLocus.ringName}) • Node #{selectedLocus.indexInRing + 1}
                          </span>
                          <h4 className="text-sm font-black text-white flex items-center gap-2 mt-0.5 flex-wrap">
                            {selectedLocus.name}
                            <span 
                              className="text-[8.5px] px-1.5 py-0.5 rounded font-bold uppercase border shadow-sm"
                              style={{ 
                                color: potency.color, 
                                borderColor: potency.borderColor,
                                backgroundColor: `${potency.color}20`
                              }}
                            >
                              {potency.label} ({currentVal.toFixed(2)}x)
                            </span>
                          </h4>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[9px] text-slate-500 uppercase font-mono">Status</span>
                          <p className="text-[10px] font-bold text-emerald-400">
                            Active
                          </p>
                        </div>
                      </div>

                      <p className="text-[11px] text-slate-300 leading-relaxed">
                        {selectedLocus.description}
                      </p>
                      
                      <div className="p-2 rounded-lg bg-slate-900 border border-white/5 text-[10px] text-cyan-300 flex items-center justify-between font-mono">
                        <span>Paleo-Genomic Term:</span>
                        <span className="text-white font-bold truncate ml-2">{selectedLocus.scientificTerm}</span>
                      </div>
                    </div>

                    {/* Summary Metric Badges */}
                    <div className="grid grid-cols-3 gap-1.5 pt-2 border-t border-slate-800/80 text-center">
                      <div className="p-1.5 rounded-lg bg-black/30 border border-white/5">
                        <span className="text-[8px] uppercase text-slate-400 block font-bold">Base Gene</span>
                        <span className="text-[11px] font-mono font-bold text-slate-200">
                          {selectedLocus.defaultWeight.toFixed(2)}x
                        </span>
                      </div>
                      <div className="p-1.5 rounded-lg bg-black/30 border border-white/5">
                        <span className="text-[8px] uppercase text-slate-400 block font-bold">Drift</span>
                        <span className={`text-[11px] font-mono font-bold ${currentVal >= selectedLocus.defaultWeight ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {currentVal >= selectedLocus.defaultWeight ? '+' : ''}{((currentVal - selectedLocus.defaultWeight) * 100).toFixed(0)}%
                        </span>
                      </div>
                      <div className="p-1.5 rounded-lg bg-black/30 border border-white/5">
                        <span className="text-[8px] uppercase text-slate-400 block font-bold">State</span>
                        <span className="text-[11px] font-mono font-bold text-amber-300">
                          Expressed
                        </span>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-4 gap-1.5 text-slate-400">
                    <Dna size={22} className="text-slate-600" />
                    <h4 className="text-xs font-black text-slate-300 uppercase tracking-wider">
                      DNA Point Hidden Until Reached
                    </h4>
                    <p className="text-[10px] text-slate-500">
                      As this dinosaur grows, each genetic locus point illuminates and applies its stat bonuses directly to the character.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Section: 32-Node Concentric Genome Loci */}
            <div className="w-full flex flex-col gap-2.5 pt-2 border-t border-slate-800/80">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                  <Layers size={12} />
                  <span>Revealed DNA Points</span>
                </span>
                <span className="text-[9px] font-mono text-slate-400">
                  Stats scale per point
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 w-full">
                  {[
                    { ring: 1, name: 'Ring 1: Juvenile Development', loci: DREAMCATCHER_LOCI.filter(l => l.ring === 1) },
                    { ring: 2, name: 'Ring 2: Sub-Adult Specialization', loci: DREAMCATCHER_LOCI.filter(l => l.ring === 2) },
                    { ring: 3, name: 'Ring 3: Adult Maturation', loci: DREAMCATCHER_LOCI.filter(l => l.ring === 3) },
                    { ring: 4, name: 'Ring 4: Elder Apex Mastery', loci: DREAMCATCHER_LOCI.filter(l => l.ring === 4) },
                  ].map(sec => {
                    const visibleLoci = sec.loci.filter(locus =>
                      DreamcatcherDNASystem.isLocusVisibleAtProgress(locus, stageProgress, resolvedTier, isEgg)
                    );
                    const isSecUnlocked = visibleLoci.length > 0;
                    return (
                      <div 
                        key={sec.ring} 
                        className={`p-3 rounded-xl border flex flex-col gap-2 ${
                          isSecUnlocked 
                            ? 'bg-slate-950/60 border-amber-500/20' 
                            : 'bg-slate-950/30 border-white/5 opacity-60'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold pb-1 border-b border-white/5">
                          <span className={isSecUnlocked ? 'text-amber-300' : 'text-slate-500'}>
                            {sec.name}
                          </span>
                          <span className="font-mono text-[9px] text-slate-400">
                            {visibleLoci.length} / 8 Visible
                          </span>
                        </div>

                        {visibleLoci.length === 0 ? (
                          <div className="py-6 text-center text-[10px] text-slate-500 font-mono">
                            Hidden until growth progress reaches Ring {sec.ring}
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 gap-1.5">
                            {visibleLoci.map(locus => {
                              const val = dnaStats[locus.statKey] ?? locus.defaultWeight;
                              const pot = DreamcatcherDNASystem.evaluateLocusPotency(val);
                              const isSelected = selectedLocus.id === locus.id;

                              return (
                                <button
                                  key={locus.id}
                                  onClick={() => setSelectedLocus(locus)}
                                  className={`p-2 rounded-lg border text-left flex flex-col gap-1 transition-all ${
                                    isSelected
                                      ? 'border-amber-400 bg-amber-500/20 shadow-md ring-1 ring-amber-400 scale-[1.02]'
                                      : 'border-white/10 bg-slate-900 hover:border-white/30 hover:bg-slate-800'
                                  }`}
                                >
                                  <div className="flex items-center justify-between text-[8px] text-slate-400">
                                    <span>#{locus.indexInRing + 1}</span>
                                    <span className="font-mono font-bold">{val.toFixed(2)}x</span>
                                  </div>
                                  <span className="text-[9.5px] font-bold text-slate-200 truncate w-full" title={locus.name}>
                                    {locus.name}
                                  </span>
                                  <div className="flex items-center gap-1">
                                    <span 
                                      className="w-1.5 h-1.5 rounded-full shrink-0"
                                      style={{ backgroundColor: pot.color }}
                                    />
                                    <span className="text-[7.5px] uppercase font-bold text-slate-400 truncate">
                                      {pot.label}
                                    </span>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'matriarch_repo' && (
            <div className="flex flex-col gap-5">
              <div className="p-4 rounded-xl bg-purple-950/20 border border-purple-500/30 flex items-start gap-3">
                <Crown className="text-purple-400 shrink-0 mt-0.5" size={20} />
                <div className="text-xs text-slate-300">
                  <h4 className="font-bold text-purple-300 mb-0.5">
                    Matriarch Knowledge Repository & Weighted Stochastic Crossover
                  </h4>
                  <p>
                    Only Matriarchs hold reproductive viability. Offspring cannot reproduce; their imperative is pack survival, territory preservation, and Matriarch defense. When offspring survive extreme encounters, hazard trials, or reach maturity, their behavioral weights and traits feed back into the Matriarch’s genetic memory pool.
                  </p>
                </div>
              </div>

              {/* Subspecies Skewing / Dominant Distribution Matrix */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3 rounded-xl bg-slate-950/60 border border-white/10 flex flex-col gap-1">
                  <span className="text-[10px] text-slate-400 uppercase font-bold flex items-center gap-1">
                    <Snowflake size={12} className="text-blue-400" /> Cold / Blizzard Skew
                  </span>
                  <span className="text-lg font-black text-blue-300 font-mono">
                    {matriarchPool ? `${matriarchPool.adaptationSkew['cold_insulation']?.toFixed(2) || '1.00'}x` : '1.00x'}
                  </span>
                  <span className="text-[9px] text-slate-500">Weighted survivability under freezing conditions</span>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/60 border border-white/10 flex flex-col gap-1">
                  <span className="text-[10px] text-slate-400 uppercase font-bold flex items-center gap-1">
                    <Flame size={12} className="text-amber-400" /> Heat / Fire Skew
                  </span>
                  <span className="text-lg font-black text-amber-300 font-mono">
                    {matriarchPool ? `${matriarchPool.adaptationSkew['heat_tolerance']?.toFixed(2) || '1.00'}x` : '1.00x'}
                  </span>
                  <span className="text-[9px] text-slate-500">Thermal tolerance inheritance in next clutch</span>
                </div>

                <div className="p-3 rounded-xl bg-slate-950/60 border border-white/10 flex flex-col gap-1">
                  <span className="text-[10px] text-slate-400 uppercase font-bold flex items-center gap-1">
                    <Wind size={12} className="text-rose-400" /> Terrain Liquefaction / Mud
                  </span>
                  <span className="text-lg font-black text-rose-300 font-mono">
                    {matriarchPool ? `${matriarchPool.adaptationSkew['mud_agility']?.toFixed(2) || '1.00'}x` : '1.00x'}
                  </span>
                  <span className="text-[9px] text-slate-500">Turning agility bias for offspring clutches</span>
                </div>
              </div>

              {/* Memory Log Feed */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold uppercase text-slate-400">
                  Transgenerational Experience Feedback Pool
                </span>

                {matriarchPool && matriarchPool.memories.length > 0 ? (
                  <div className="flex flex-col gap-2 max-h-[220px] overflow-y-auto">
                    {matriarchPool.memories.map(m => (
                      <div key={m.id} className="p-2.5 rounded-lg bg-black/40 border border-white/5 flex items-center justify-between text-xs">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-white">{m.sourceSpecimenName}</span>
                            <span className="text-[9px] px-1.5 py-0.2 rounded bg-white/10 text-slate-300 uppercase">
                              {m.sourceLifeStage}
                            </span>
                            <span className="text-[10px] text-purple-300">{m.category.replace('_', ' ')}</span>
                          </div>
                          <p className="text-[10px] text-slate-400 mt-0.5">{m.description}</p>
                        </div>
                        <span className="text-xs font-mono font-bold text-emerald-400 shrink-0">
                          +{m.weightBoost.toFixed(2)} {m.traitStrengthened}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 rounded-xl bg-black/20 border border-white/5 text-center text-xs text-slate-500">
                    Pack experience stream active. When pack offspring encounter crises and survive, adaptations will synchronize here.
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'epigenetic' && (
            <div className="flex flex-col gap-4">
              <div className="p-4 rounded-xl bg-rose-950/20 border border-rose-500/30 flex items-start gap-3">
                <Sparkles className="text-rose-400 shrink-0 mt-0.5" size={20} />
                <div className="text-xs text-slate-300">
                  <h4 className="font-bold text-rose-300 mb-0.5">
                    Epigenetic Drift & Phenotypic Adaptation
                  </h4>
                  <p>
                    Real-time crises trigger somatic DNA alterations without requiring multi-generational wait times. Surviving extreme environmental crises (e.g., escaping a forest fire, enduring an Alberta blizzard) shifts neural threat weights and writes latent environmental tolerance tags into the specimen lineage.
                  </p>
                </div>
              </div>

              {/* Live Experiences List */}
              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold uppercase text-slate-400">
                  Active Somatic Mutations & Crisis Experiences ({dino.experiences?.length || 0})
                </span>

                {dino.experiences && dino.experiences.length > 0 ? (
                  <div className="flex flex-col gap-2 max-h-[260px] overflow-y-auto">
                    {dino.experiences.map((exp, idx) => (
                      <div key={idx} className="p-2.5 rounded-lg bg-black/40 border border-white/5 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-bold text-slate-200">{exp.event}</span>
                          <p className="text-[10px] text-slate-400">
                            Target Locus: <span className="font-mono text-cyan-300">{exp.stat}</span>
                          </p>
                        </div>
                        <span className={`text-xs font-mono font-bold ${exp.change >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          {exp.change >= 0 ? '+' : ''}{exp.change.toFixed(2)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-6 rounded-xl bg-black/20 border border-white/5 text-center text-xs text-slate-500">
                    No somatic stress mutations triggered yet. Specimen is unweathered.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
    </div>
  );
};
