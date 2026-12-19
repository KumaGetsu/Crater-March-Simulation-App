import React from 'react';
import {
  Target,
  Lock,
  Dna,
  Zap,
  Bone,
  BrainCircuit,
  BookOpen,
  MapPin,
  Swords,
  Wind,
  Volume2,
  Shield,
  Gamepad2,
} from 'lucide-react';
import { DreamcatcherDNA } from './DreamcatcherDNA';
import { DreamcatcherDNASystem } from '../lib/dreamcatcherDNA';
import { cleanDinoName, getScientificName } from '../lib/dinoNames';
import { findPaleoEntry, getPaleoDefaults } from '../lib/paleoData';
import { SurvivalCharacterActionType } from '../lib/liveEventProcessor';

interface CharacterFocusCardProps {
  focusedDinoData: any;
  activeCardTab: number;
  setActiveCardTab: (tab: number) => void;
  onToggleFocusLock: () => void;
  onOpenDreamcatcherModal: () => void;
  onToggleSensesPanel: () => void;
  onOpenPaleoModal: () => void;
  onDispatchSurvivalAction: (action: SurvivalCharacterActionType) => void;
  onPossessCharacter: () => void;
  handleTouchStart: (e: React.TouchEvent | React.MouseEvent) => void;
  handleTouchEnd: (e: React.TouchEvent | React.MouseEvent) => void;
}

export const CharacterFocusCard: React.FC<CharacterFocusCardProps> = React.memo(({
  focusedDinoData,
  activeCardTab,
  setActiveCardTab,
  onToggleFocusLock,
  onOpenDreamcatcherModal,
  onToggleSensesPanel,
  onOpenPaleoModal,
  onDispatchSurvivalAction,
  onPossessCharacter,
  handleTouchStart,
  handleTouchEnd,
}) => {
  if (!focusedDinoData || !focusedDinoData.name) return null;

  return (
    <div className="absolute bottom-0 left-0 w-full p-2 sm:p-4 pb-safe pointer-events-none z-[60] flex justify-center">
      <div className="w-[calc(100vw-20px)] max-w-[360px] sm:max-w-sm pointer-events-auto flex flex-col gap-2 pb-safe">
        <div
          onClick={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          className="bg-slate-900/95 backdrop-blur-xl border border-white/10 rounded-2xl p-2.5 sm:p-3.5 shadow-2xl flex flex-col gap-1.5 relative group z-[60] overflow-hidden select-auto"
        >
          {/* Lightweight 2D Atmospheric Crest Backdrop */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden rounded-2xl z-0 opacity-20 flex items-center justify-end pr-4">
            <div className="w-36 h-36 rounded-full bg-gradient-to-br from-emerald-500/25 via-amber-500/15 to-transparent blur-2xl" />
          </div>

          {/* Top Row: Info & Dreamcatcher */}
          <div className="flex items-start justify-between z-10 gap-2">
            <div className="flex flex-col min-w-0 flex-1">
              {/* Tags */}
              <div className="flex items-center gap-1.5 mb-1 flex-wrap">
                <span className="text-[8.5px] text-amber-400 font-black tracking-widest uppercase bg-amber-400/10 px-1.5 py-0.5 rounded border border-amber-400/20 truncate">
                  {focusedDinoData.species === 'carnivore'
                    ? 'Carnivore'
                    : focusedDinoData.species === 'piscivore'
                    ? 'Piscivore'
                    : 'Herbivore'}
                </span>
                <span className="text-[8.5px] font-bold uppercase bg-emerald-500/20 text-emerald-200 px-1.5 py-0.5 rounded border border-emerald-500/30">
                  {focusedDinoData.tier}
                </span>
                {focusedDinoData.role && focusedDinoData.role !== 'critter' && (
                  <span
                    className={`text-[8.5px] font-bold uppercase px-1.5 py-0.5 rounded border truncate ${
                      focusedDinoData.role === 'hunter'
                        ? 'bg-red-500/20 text-red-200 border-red-500/30'
                        : focusedDinoData.role === 'defender'
                        ? 'bg-blue-500/20 text-blue-200 border-blue-500/30'
                        : focusedDinoData.role === 'scout'
                        ? 'bg-green-500/20 text-green-200 border-green-500/30'
                        : 'bg-purple-500/20 text-purple-200 border-purple-500/30'
                    }`}
                  >
                    {focusedDinoData.role}
                  </span>
                )}
              </div>

              {/* Name & Lock */}
              <div className="flex items-center gap-2 mt-1 min-w-0">
                <button
                  onClick={onToggleFocusLock}
                  className="relative w-6 h-6 flex items-center justify-center bg-black/40 rounded-full border border-white/10 hover:bg-white/20 transition-colors shrink-0"
                  title={focusedDinoData.focusLocked ? 'Focus Locked' : 'Click to Lock Camera Focus'}
                >
                  {focusedDinoData.focusLocked ? (
                    <Target size={11} className="text-emerald-400" />
                  ) : (
                    <>
                      <svg className="absolute inset-0 w-full h-full -rotate-90 text-amber-500" viewBox="0 0 32 32">
                        <circle
                          cx="16"
                          cy="16"
                          r="14"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeDasharray="88"
                          strokeDashoffset={88 - (88 * (focusedDinoData.focusTimer || 0)) / 900}
                          strokeLinecap="round"
                        />
                      </svg>
                      <Lock size={9} className="text-slate-400 opacity-50" />
                    </>
                  )}
                </button>

                <div className="flex flex-col min-w-0 justify-center">
                  <div className="flex items-baseline gap-1.5 flex-wrap min-w-0">
                    <h2 className="font-black text-lg sm:text-xl text-white tracking-tight leading-none truncate">
                      {cleanDinoName(focusedDinoData.name)}
                    </h2>
                    <span className="text-[10px] text-slate-300 italic font-serif leading-none tracking-wide shrink-0 truncate">
                      {getScientificName(focusedDinoData.subspecies, focusedDinoData.species, focusedDinoData.name)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Neural Thought */}
              <div className="mt-1 flex flex-col gap-0.5 min-w-0">
                {focusedDinoData.priorityThought ? (
                  <>
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="text-[7.5px] font-black uppercase tracking-wider text-amber-300 bg-amber-500/20 px-1 py-0.2 rounded border border-amber-500/40 shrink-0">
                        PRIORITY
                      </span>
                      <p className="text-[9px] leading-tight text-amber-100 font-bold italic truncate min-w-0">
                        "{focusedDinoData.priorityThought}"
                      </p>
                    </div>
                    {focusedDinoData.thought && focusedDinoData.thought !== focusedDinoData.priorityThought && (
                      <p className="text-[8.5px] leading-tight text-slate-400 font-medium italic opacity-85 truncate min-w-0 pl-1">
                        "{focusedDinoData.thought}"
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p className="text-[9px] leading-tight text-slate-300 font-medium italic opacity-95 truncate min-w-0">
                      "{focusedDinoData.thought || focusedDinoData.roleObjective || 'Observing surroundings...'}"
                    </p>
                    {focusedDinoData.roleObjective && focusedDinoData.roleObjective !== focusedDinoData.thought && (
                      <p className="text-[8px] leading-tight text-slate-400 uppercase tracking-wide opacity-75 truncate min-w-0 pl-0.5">
                        Objective: {focusedDinoData.roleObjective}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Dreamcatcher DNA Stamp */}
            <div className="relative shrink-0 flex flex-col items-center">
              <DreamcatcherDNA
                growthProgress={
                  focusedDinoData.growthProgress !== undefined
                    ? focusedDinoData.growthProgress
                    : focusedDinoData.overallProgress || 0
                }
                tier={focusedDinoData.tier}
                isEgg={
                  focusedDinoData.role === 'incubating' ||
                  (focusedDinoData.tier && focusedDinoData.tier.toLowerCase().includes('hatchling'))
                }
                dnaStats={focusedDinoData as any}
                dietQuality={focusedDinoData.dietQuality}
                size={72}
                className="cursor-pointer hover:scale-105 transition-transform"
                onClick={onOpenDreamcatcherModal}
              />
              <button
                onClick={onOpenDreamcatcherModal}
                className="mt-1 text-[8px] font-bold uppercase tracking-wider text-amber-400 hover:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 px-1.5 py-0.5 rounded border border-amber-500/30 transition-colors flex items-center gap-0.5"
                title="Open 32-Node Dreamcatcher DNA Inspector"
              >
                <Dna size={9} /> DNA 32
              </button>
            </div>
          </div>

          {/* Tab Navigation Headers */}
          <div className="w-full border-b border-white/10 pb-1 mt-0.5">
            <div className="grid grid-cols-5 gap-0.5 sm:gap-1 w-full select-none">
              {[
                { idx: 0, label: 'Stats', title: 'Core Vitals & Growth', activeCls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
                { idx: 1, label: 'Survival', title: 'Physical Survival & Live Control Actions', activeCls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
                { idx: 2, label: 'Genes', title: 'DNA & Mutations', activeCls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' },
                { idx: 3, label: 'Neural', title: 'Neural Network Map', activeCls: 'bg-purple-500/20 text-purple-300 border-purple-500/40' },
                { idx: 4, label: 'Dossier', title: 'Paleontology Dossier', activeCls: 'bg-rose-500/20 text-rose-300 border-rose-500/40' },
              ].map((t) => (
                <button
                  key={t.idx}
                  onClick={() => setActiveCardTab(t.idx)}
                  className={`py-1 px-0.5 rounded-lg text-[8px] sm:text-[9.5px] font-bold uppercase tracking-tight transition-all text-center min-w-0 w-full truncate border ${
                    activeCardTab === t.idx
                      ? `${t.activeCls} shadow-sm`
                      : 'text-slate-400 hover:text-white hover:bg-white/5 border-transparent'
                  }`}
                  title={t.title}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {/* Swipeable Tabs Area */}
          <div
            className={`bg-black/40 rounded-xl border border-white/5 p-2 relative cursor-grab active:cursor-grabbing transition-all duration-300 ${
              activeCardTab === 4 ? 'h-[148px] overflow-y-auto' : 'h-[74px] overflow-hidden'
            }`}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
            onMouseDown={handleTouchStart}
            onMouseUp={handleTouchEnd}
            data-scrollable="true"
          >
            {/* Tab 0: Core Stats */}
            <div
              className={`transition-opacity duration-300 absolute inset-1.5 grid grid-cols-5 gap-1 sm:gap-1.5 items-center ${
                activeCardTab === 0 ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
              }`}
            >
              {/* 1. Growth */}
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[8px] sm:text-[9px] text-slate-400 font-bold uppercase flex justify-between items-center truncate">
                  <span className="flex items-center gap-0.5 truncate">
                    Growth
                    {Array.from({ length: Math.min(3, Math.floor(focusedDinoData.dietQuality || 0)) }).map((_, i) => (
                      <svg
                        key={i}
                        className="w-1.5 h-1.5 text-emerald-500 shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="m18 15-6-6-6 6" />
                      </svg>
                    ))}
                  </span>
                  <span className="text-emerald-400 font-mono text-[7.5px] sm:text-[8.5px] shrink-0 ml-0.5">
                    {Math.floor(focusedDinoData.growthProgress || 0)}%
                  </span>
                </span>
                <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden border border-white/5 shadow-inner">
                  <div className="h-full bg-emerald-500" style={{ width: `${focusedDinoData.growthProgress || 0}%` }} />
                </div>
                {focusedDinoData.isMatriarch && (
                  <div
                    className="mt-0.5 flex flex-col gap-0.5"
                    title={`Egg Incubation: ${Math.round((focusedDinoData.incubationProgress ?? (focusedDinoData.gestation ?? 0) / 100) * 100)}%`}
                  >
                    <div className="flex items-center justify-between text-[6.5px] text-slate-300 font-mono leading-none">
                      <span className="flex items-center gap-0.5 text-white font-semibold">
                        <span className="w-1 h-1 rounded-full bg-white animate-ping shrink-0" />
                        Egg
                      </span>
                      <span className="text-white font-bold">
                        {Math.round((focusedDinoData.incubationProgress ?? (focusedDinoData.gestation ?? 0) / 100) * 100)}%
                      </span>
                    </div>
                    <div className="h-[2.5px] w-full bg-slate-900/90 rounded-full overflow-hidden relative border border-white/30">
                      <div
                        className="h-full bg-white shadow-[0_0_8px_#ffffff] transition-all duration-300 relative"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(0, (focusedDinoData.incubationProgress ?? (focusedDinoData.gestation ?? 0) / 100) * 100)
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Health */}
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[8px] sm:text-[9px] text-slate-400 font-bold uppercase flex justify-between items-center truncate">
                  <span className="truncate">Health</span>
                  <span className="text-emerald-400 font-mono text-[7.5px] sm:text-[8.5px] shrink-0 ml-0.5">
                    {Math.min(100, Math.round(((focusedDinoData.health || 0) / (focusedDinoData.maxHealth || 100)) * 100))}%
                  </span>
                </span>
                <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden border border-white/5 shadow-inner">
                  <div
                    className={`h-full ${
                      (focusedDinoData.health || 0) / (focusedDinoData.maxHealth || 100) < 0.2
                        ? 'bg-red-500 animate-pulse'
                        : 'bg-emerald-400'
                    }`}
                    style={{
                      width: `${Math.min(100, ((focusedDinoData.health || 0) / (focusedDinoData.maxHealth || 100)) * 100)}%`,
                    }}
                  />
                </div>
                {focusedDinoData.isNapping && (
                  <span className="text-[6.5px] text-sky-300 font-bold uppercase tracking-tight flex items-center gap-0.5 mt-0.5 truncate">
                    🛌 Napping
                  </span>
                )}
                {focusedDinoData.isCrouchWalking && !focusedDinoData.isNapping && (
                  <span className="text-[6.5px] text-amber-300 font-bold uppercase tracking-tight flex items-center gap-0.5 mt-0.5 truncate">
                    🩹 Crouch
                  </span>
                )}
              </div>

              {/* 3. Stamina */}
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[8px] sm:text-[9px] text-slate-400 font-bold uppercase flex justify-between items-center truncate">
                  <span className="truncate flex items-center gap-0.5">
                    <Zap size={9} className="text-amber-400 shrink-0" />
                    Stam
                  </span>
                  <span className="text-amber-400 font-mono text-[7.5px] sm:text-[8.5px] shrink-0 ml-0.5">
                    {Math.round(focusedDinoData.stamina ?? 100)}
                  </span>
                </span>
                <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden border border-white/5 relative shadow-inner">
                  <div
                    className={`h-full transition-all duration-200 ${
                      (focusedDinoData.stamina ?? 100) < 20
                        ? 'bg-rose-500 animate-pulse'
                        : (focusedDinoData.stamina ?? 100) < 50
                        ? 'bg-amber-400'
                        : 'bg-amber-300'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.max(0, ((focusedDinoData.stamina ?? 100) / (focusedDinoData.maxStamina || 100)) * 100))}%`,
                    }}
                  />
                </div>
                {focusedDinoData.bleedStacks && focusedDinoData.bleedStacks > 0 ? (
                  <span className="text-[6.5px] text-rose-400 font-bold uppercase tracking-tight flex items-center gap-0.5 mt-0.5 truncate">
                    🩸 {focusedDinoData.bleedStacks}x Bleed
                  </span>
                ) : focusedDinoData.grabTargetId ? (
                  <span className="text-[6.5px] text-rose-300 font-bold uppercase tracking-tight flex items-center gap-0.5 mt-0.5 truncate">
                    🦷 Bite-Grab
                  </span>
                ) : focusedDinoData.grabbedById ? (
                  <span className="text-[6.5px] text-rose-400 font-bold uppercase tracking-tight flex items-center gap-0.5 mt-0.5 truncate animate-pulse">
                    ⚠️ Pinned
                  </span>
                ) : null}
              </div>

              {/* 4. Hunger */}
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[8px] sm:text-[9px] text-slate-400 font-bold uppercase flex justify-between items-center truncate">
                  <span className="truncate">Hunger</span>
                  <span className="text-amber-400 font-mono text-[7.5px] sm:text-[8.5px] shrink-0 ml-0.5">
                    {Math.floor(focusedDinoData.hunger || 0)}%
                  </span>
                </span>
                <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden border border-white/5 relative shadow-inner">
                  <div
                    className={`h-full ${
                      focusedDinoData.hunger! < (focusedDinoData.hungerThreshold || 50) ? 'bg-amber-500' : 'bg-amber-300'
                    }`}
                    style={{ width: `${Math.min(100, focusedDinoData.hunger || 0)}%` }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-px bg-white/50 z-10"
                    style={{ left: `${focusedDinoData.hungerThreshold || 50}%` }}
                  />
                </div>
              </div>

              {/* 5. Thirst */}
              <div className="flex flex-col gap-0.5 min-w-0">
                <span className="text-[8px] sm:text-[9px] text-slate-400 font-bold uppercase flex justify-between items-center truncate">
                  <span className="truncate">Thirst</span>
                  <span className="text-blue-400 font-mono text-[7.5px] sm:text-[8.5px] shrink-0 ml-0.5">
                    {Math.floor(focusedDinoData.thirst || 0)}%
                  </span>
                </span>
                <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden border border-white/5 relative shadow-inner">
                  <div
                    className={`h-full ${
                      focusedDinoData.thirst! < (focusedDinoData.thirstThreshold || 25) ? 'bg-blue-500' : 'bg-blue-300'
                    }`}
                    style={{ width: `${Math.min(100, focusedDinoData.thirst || 0)}%` }}
                  />
                  <div
                    className="absolute top-0 bottom-0 w-px bg-white/50 z-10"
                    style={{ left: `${focusedDinoData.thirstThreshold || 25}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Tab 1: Physical Survival & Live Possession Actions */}
            <div
              className={`transition-opacity duration-300 absolute inset-1.5 grid grid-cols-6 gap-1 items-center ${
                activeCardTab === 1 ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
              }`}
            >
              <button
                onClick={() => onDispatchSurvivalAction('interact_light')}
                className="h-full flex flex-col items-center justify-center p-1 bg-emerald-500/15 hover:bg-emerald-500/25 active:scale-95 border border-emerald-500/40 rounded-xl text-emerald-300 gap-0.5 transition-all min-w-0 w-full"
                title="Eat / Drink / Forage nearby resources"
              >
                <Bone size={13} className="text-emerald-400 shrink-0" />
                <span className="text-[7px] sm:text-[8px] font-bold tracking-tight truncate w-full text-center">
                  Forage
                </span>
              </button>

              <button
                onClick={() => onDispatchSurvivalAction('attack_light')}
                className="h-full flex flex-col items-center justify-center p-1 bg-rose-500/15 hover:bg-rose-500/25 active:scale-95 border border-rose-500/40 rounded-xl text-rose-300 gap-0.5 transition-all min-w-0 w-full"
                title="Execute physical Bite / Strike attack"
              >
                <Swords size={13} className="text-rose-400 shrink-0" />
                <span className="text-[7px] sm:text-[8px] font-bold tracking-tight truncate w-full text-center">
                  Strike
                </span>
              </button>

              <button
                onClick={() => onDispatchSurvivalAction('sniff_light')}
                className="h-full flex flex-col items-center justify-center p-1 bg-purple-500/15 hover:bg-purple-500/25 active:scale-95 border border-purple-500/40 rounded-xl text-purple-300 gap-0.5 transition-all min-w-0 w-full"
                title="Sniff (10s olfactory scent plume scan)"
              >
                <Wind size={13} className="text-purple-400 shrink-0" />
                <span className="text-[7px] sm:text-[8px] font-bold tracking-tight truncate w-full text-center">
                  Sniff
                </span>
              </button>

              <button
                onClick={() => onDispatchSurvivalAction('roar_light')}
                className="h-full flex flex-col items-center justify-center p-1 bg-amber-500/15 hover:bg-amber-500/25 active:scale-95 border border-amber-500/40 rounded-xl text-amber-300 gap-0.5 transition-all min-w-0 w-full"
                title="Acoustic Pack Call / Roar"
              >
                <Volume2 size={13} className="text-amber-400 shrink-0" />
                <span className="text-[7px] sm:text-[8px] font-bold tracking-tight truncate w-full text-center">
                  Roar
                </span>
              </button>

              <button
                onClick={() => onDispatchSurvivalAction('nap_start')}
                className="h-full flex flex-col items-center justify-center p-1 bg-sky-500/15 hover:bg-sky-500/25 active:scale-95 border border-sky-500/40 rounded-xl text-sky-300 gap-0.5 transition-all min-w-0 w-full"
                title="Lay & Nap (accelerated stamina & bleed recovery)"
              >
                <Shield size={13} className="text-sky-400 shrink-0" />
                <span className="text-[7px] sm:text-[8px] font-bold tracking-tight truncate w-full text-center">
                  Rest
                </span>
              </button>

              <button
                onClick={onPossessCharacter}
                className="h-full flex flex-col items-center justify-center p-1 bg-cyan-500/20 hover:bg-cyan-500/35 active:scale-95 border border-cyan-400/50 rounded-xl text-cyan-200 gap-0.5 transition-all min-w-0 w-full"
                title="Enter Direct Live Control for this character"
              >
                <Gamepad2 size={13} className="text-cyan-300 shrink-0" />
                <span className="text-[7px] sm:text-[8px] font-black tracking-tight truncate w-full text-center">
                  Possess
                </span>
              </button>
            </div>

            {/* Tab 2: DNA Traits & Dreamcatcher Summary */}
            <div
              className={`transition-opacity duration-300 absolute inset-2 flex flex-col justify-between ${
                activeCardTab === 2 ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-amber-400 font-bold uppercase flex items-center gap-1">
                  <Dna size={12} /> Dreamcatcher DNA & Traits
                </span>
                <button
                  onClick={onOpenDreamcatcherModal}
                  className="text-[8.5px] font-bold text-cyan-300 hover:text-white bg-cyan-500/20 hover:bg-cyan-500/30 px-1.5 py-0.5 rounded border border-cyan-500/40 transition-colors flex items-center gap-1"
                >
                  Full 32 Loci Inspector →
                </button>
              </div>
              <div
                className="flex flex-wrap gap-1 overflow-y-auto max-h-[40px] overscroll-contain touch-pan-y"
                style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}
                data-scrollable="true"
                onWheel={(e) => e.stopPropagation()}
              >
                {((focusedDinoData as any).traits || []).map((trait: string) => (
                  <span
                    key={trait}
                    className="text-[9px] text-indigo-300 font-bold uppercase bg-indigo-500/20 px-1.5 py-0.5 rounded border border-indigo-500/30"
                  >
                    {trait}
                  </span>
                ))}
                <span className="text-[9px] text-emerald-300 font-mono bg-emerald-500/20 px-1.5 py-0.5 rounded border border-emerald-500/30">
                  Bitmask: {DreamcatcherDNASystem.serializeToBitmask(focusedDinoData)}
                </span>
              </div>
            </div>

            {/* Tab 3: Neural Canvas */}
            <div
              className={`transition-opacity duration-300 absolute inset-2 flex items-center ${
                activeCardTab === 3 ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
              }`}
            >
              <div className="w-full h-full relative">
                <span className="absolute top-0 left-0 text-[10px] text-purple-400 font-bold uppercase flex items-center gap-1">
                  <BrainCircuit size={12} /> Neural Activity Map
                </span>
                {focusedDinoData.genome ? (
                  <canvas
                    id="neural-net-canvas"
                    width={256}
                    height={64}
                    className="w-full h-full pt-4 object-contain opacity-80 cursor-pointer hover:opacity-100 transition-opacity"
                    onClick={onToggleSensesPanel}
                    title="Click to toggle Sensory Processing Center"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                    No Brain Activity
                  </div>
                )}
              </div>
            </div>

            {/* Tab 4: Scientific Paleo Dossier */}
            <div
              className={`transition-opacity duration-300 absolute inset-2 flex flex-col gap-2 overflow-y-auto pr-1 overscroll-contain touch-pan-y ${
                activeCardTab === 4 ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
              }`}
              style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}
              onWheel={(e) => e.stopPropagation()}
              data-scrollable="true"
            >
              {(() => {
                const entry = findPaleoEntry(
                  focusedDinoData.subspecies || focusedDinoData.species || focusedDinoData.name
                );
                const m =
                  entry.metrics || getPaleoDefaults(focusedDinoData.subspecies || focusedDinoData.name).metrics;
                return (
                  <div className="flex flex-col gap-2 text-white text-[10px]">
                    <div className="flex items-center justify-between gap-1 border-b border-white/10 pb-1 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-black text-rose-400 uppercase flex items-center gap-1 text-[11px]">
                          <Bone size={12} className="text-rose-400" /> {entry.name}
                        </span>
                        <span className="text-[8.5px] px-1.5 py-0.5 bg-rose-500/20 text-rose-300 rounded border border-rose-500/30 font-bold uppercase">
                          {entry.metadata.threatLevel} ({entry.metadata.threatScore}/5)
                        </span>
                        <span className="text-[8.5px] px-1.5 py-0.5 bg-amber-500/20 text-amber-300 rounded border border-amber-500/30 font-medium">
                          {entry.metadata.diet}
                        </span>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenPaleoModal();
                        }}
                        className="text-[9px] font-bold text-rose-300 hover:text-white bg-rose-500/20 hover:bg-rose-500/40 px-2 py-0.5 rounded border border-rose-500/40 transition-colors shrink-0 flex items-center gap-1"
                        title="Open complete geological & excavation dossier"
                      >
                        <BookOpen size={10} /> Full Dossier
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                      <div className="bg-white/5 p-1.5 rounded-lg border border-white/10 flex flex-col">
                        <span className="text-[8px] text-slate-400 uppercase font-semibold">Body Mass</span>
                        <span className="font-black text-amber-300 text-[11px]">
                          {m
                            ? m.massKg >= 1000
                              ? `${(m.massKg / 1000).toFixed(1)} t`
                              : `${m.massKg} kg`
                            : 'N/A'}
                        </span>
                      </div>
                      <div className="bg-white/5 p-1.5 rounded-lg border border-white/10 flex flex-col">
                        <span className="text-[8px] text-slate-400 uppercase font-semibold">Bite / Strike</span>
                        <span className="font-black text-emerald-300 text-[11px]">
                          {m ? `${m.biteForceNewtons.toLocaleString()} N` : 'N/A'}
                        </span>
                      </div>
                      <div className="bg-white/5 p-1.5 rounded-lg border border-white/10 flex flex-col">
                        <span className="text-[8px] text-slate-400 uppercase font-semibold">Locomotion</span>
                        <span className="font-black text-blue-300 text-[11px]">
                          {m ? `${m.topSpeedKmh} km/h` : 'N/A'}
                        </span>
                      </div>
                      <div className="bg-white/5 p-1.5 rounded-lg border border-white/10 flex flex-col">
                        <span className="text-[8px] text-slate-400 uppercase font-semibold">Fossil Record</span>
                        <span className="font-black text-purple-300 text-[11px]">
                          {entry.metadata.osteologicalCompleteness}% Complete
                        </span>
                      </div>
                    </div>

                    {entry.sites.length > 0 && (
                      <div className="flex flex-col gap-1 bg-slate-800/80 p-1.5 rounded-lg border border-white/10 text-[9px]">
                        <div className="flex items-center justify-between text-slate-300">
                          <span className="flex items-center gap-1 font-semibold text-rose-300">
                            <MapPin size={10} className="text-rose-400" /> {entry.sites[0].name}
                          </span>
                        </div>
                        <div className="text-slate-400 text-[8.5px]">
                          {entry.sites[0].geologicalContext.era} • {entry.sites[0].geologicalContext.period}
                        </div>
                      </div>
                    )}

                    <p className="text-[9.5px] leading-relaxed text-slate-300 italic bg-black/20 p-1.5 rounded border border-white/5">
                      "{entry.summary}"
                    </p>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
