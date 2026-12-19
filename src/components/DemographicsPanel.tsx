import React, { useState } from 'react';
import { Users, Skull, ChevronDown, ChevronRight, Crown, Egg, Archive, Award, Flame } from 'lucide-react';
import { cleanDinoName, getScientificName } from '../lib/dinoNames';
import { ArchivedGroupRecord } from '../types';

interface DemographicsPanelProps {
  packStats: any[];
  deceasedDinos: any[];
  archivedGroups?: ArchivedGroupRecord[];
  livingCount: number;
  demographicsTab: 'all' | 'herds' | 'packs' | 'flights' | 'pods';
  setDemographicsTab: (tab: 'all' | 'herds' | 'packs' | 'flights' | 'pods') => void;
  onFocusEntity: (id: string) => void;
  onArchiveGroup?: (packId: string) => void;
  onClose: () => void;
  maxHeight?: number;
  isFullscreen?: boolean;
}

export const DemographicsPanel: React.FC<DemographicsPanelProps> = React.memo(({
  packStats,
  deceasedDinos,
  archivedGroups = [],
  livingCount,
  demographicsTab,
  setDemographicsTab,
  onFocusEntity,
  onArchiveGroup,
  onClose,
  maxHeight,
  isFullscreen,
}) => {
  // Track collapsed/expanded state for each pack and archived group
  const [collapsedPacks, setCollapsedPacks] = useState<Record<string, boolean>>({});

  const togglePackCollapse = (packId: string) => {
    setCollapsedPacks(prev => ({ ...prev, [packId]: !prev[packId] }));
  };

  const getPackType = (p: any): 'herds' | 'packs' | 'flights' | 'pods' => {
    if (p.species === 'herbivore') return 'herds';
    if (p.species === 'carnivore') return 'packs';
    const sub = p.subspecies || p.members?.[0]?.subspecies || p.deceased?.[0]?.subspecies || '';
    if (
      sub === 'Pterodactylus' ||
      p.members?.some((m: any) => m.subspecies === 'Pterodactylus') ||
      p.deceased?.some((d: any) => d.subspecies === 'Pterodactylus')
    ) {
      return 'flights';
    }
    return 'pods';
  };

  const getPackTypeLabel = (type: 'herds' | 'packs' | 'flights' | 'pods', subspecies?: string) => {
    const subName = subspecies || '';
    if (type === 'flights') return `${subName || 'Pterosaur'} Flight`;
    if (type === 'pods') return `${subName || 'Marine'} Pod`;
    if (type === 'packs') return `${subName || 'Carnivore'} Pack`;
    return `${subName || 'Herbivore'} Herd`;
  };

  const formatTierLabel = (tier?: string) => {
    if (!tier) return 'ADULT';
    if (tier === 'ancient') return 'ANCIENT ONE';
    return tier.toUpperCase();
  };

  const tabs: { id: 'all' | 'herds' | 'packs' | 'flights' | 'pods'; label: string; icon: string }[] = [
    { id: 'all', label: 'All', icon: '🌐' },
    { id: 'herds', label: 'Herds', icon: '🌿' },
    { id: 'packs', label: 'Packs', icon: '🥩' },
    { id: 'flights', label: 'Flights', icon: '🪶' },
    { id: 'pods', label: 'Pods', icon: '🌊' },
  ];

  const filteredPacks = packStats.filter(p => {
    if (demographicsTab === 'all') return true;
    return getPackType(p) === demographicsTab;
  });

  const filteredArchivedGroups = archivedGroups.filter(ag => {
    if (demographicsTab === 'all') return true;
    return getPackType(ag) === demographicsTab;
  });

  const allCollapsed = filteredPacks.length > 0 && filteredPacks.every(p => collapsedPacks[p.id]);
  const toggleAllCollapse = () => {
    const nextState = !allCollapsed;
    const update: Record<string, boolean> = {};
    filteredPacks.forEach(p => { update[p.id] = nextState; });
    filteredArchivedGroups.forEach(ag => { update[ag.id] = nextState; });
    setCollapsedPacks(prev => ({ ...prev, ...update }));
  };

  const formatDeathReason = (dec: any) => {
    if (dec.causeOfDeath) return dec.causeOfDeath;
    if (dec.killerName) {
      return `Killed by ${cleanDinoName(dec.killerName)}`;
    }
    return 'Old Age / Starvation';
  };

  const formatDeathTime = (time?: number) => {
    if (!time) return 'Just now';
    const sec = Math.max(1, Math.round((Date.now() - time) / 1000));
    if (sec < 60) return `${sec}s ago`;
    const min = Math.round(sec / 60);
    return `${min}m ago`;
  };

  return (
    <div 
      className="absolute top-full mt-2 right-0 w-[calc(100vw-20px)] max-w-[360px] sm:max-w-sm bg-slate-900/95 backdrop-blur-xl border border-white/10 rounded-2xl overflow-hidden shadow-2xl flex flex-col z-[200] pointer-events-auto select-auto"
      style={{
        maxHeight: maxHeight ? `${maxHeight}px` : (isFullscreen ? 'calc(100vh - 68px)' : 'calc(100vh - 82px)'),
      }}
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="px-3.5 py-2.5 bg-white/5 border-b border-white/5 text-[10px] font-black uppercase tracking-wider text-slate-200 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5 min-w-0">
          <Users size={13} className="text-amber-400 shrink-0" />
          <span className="truncate">Demographics & Fauna</span>
        </div>
        <div className="flex items-center gap-1.5 text-[9px] font-mono shrink-0">
          <span className="flex items-center gap-1 text-emerald-400 bg-emerald-500/15 px-1.5 py-0.5 rounded-full border border-emerald-500/30 font-bold" title="Living count">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
            {livingCount}
          </span>
          {deceasedDinos.length > 0 && (
            <span className="flex items-center gap-1 text-red-400 bg-red-500/15 px-1.5 py-0.5 rounded-full border border-red-500/30 font-bold" title="Fallen count">
              <Skull size={10} />
              {deceasedDinos.length}
            </span>
          )}
          {archivedGroups.length > 0 && (
            <span className="flex items-center gap-1 text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded-full border border-amber-500/30 font-bold" title="Archived lineages">
              <Archive size={9} />
              {archivedGroups.length}
            </span>
          )}
          <button
            onClick={toggleAllCollapse}
            className="text-[8px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-200 transition-colors border border-white/10"
            title={allCollapsed ? "Expand all groups" : "Collapse all groups"}
          >
            {allCollapsed ? "Expand" : "Collapse"}
          </button>
          <button
            onClick={onClose}
            className="w-5 h-5 bg-white/10 hover:bg-red-500/80 rounded-full flex items-center justify-center text-slate-300 hover:text-white text-xs transition-colors ml-0.5"
            title="Close"
          >
            ×
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="p-1 border-b border-white/5 bg-black/30 shrink-0">
        <div className="grid grid-cols-5 gap-0.5 bg-black/40 p-0.5 rounded-xl border border-white/5 select-none">
          {tabs.map(tab => {
            const count =
              tab.id === 'all'
                ? packStats.reduce((sum, p) => sum + (p.count || 0), 0)
                : packStats
                    .filter(p => getPackType(p) === tab.id)
                    .reduce((sum, p) => sum + (p.count || 0), 0);
            const isActive = demographicsTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setDemographicsTab(tab.id)}
                className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-lg text-center transition-all min-w-0 ${
                  isActive
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent'
                }`}
                title={tab.label}
              >
                <span className="text-[10px] leading-tight shrink-0">{tab.icon}</span>
                <span className="text-[8px] font-bold leading-tight truncate">{tab.label}</span>
                <span
                  className={`text-[7.5px] font-mono leading-tight px-1 py-0.2 rounded shrink-0 ${
                    isActive ? 'bg-amber-400/20 text-amber-200 font-bold' : 'text-slate-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Content List */}
      <div 
        className="flex-1 min-h-0 overflow-y-auto p-2 pb-3 flex flex-col gap-1.5 overscroll-contain touch-pan-y [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-white/20 [&::-webkit-scrollbar-track]:bg-black/20"
        style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}
        onWheel={(e) => e.stopPropagation()}
        data-scrollable="true"
      >
        {filteredPacks.length === 0 && filteredArchivedGroups.length === 0 ? (
          <div className="text-xs text-slate-500 py-8 text-center italic flex flex-col items-center gap-1">
            <span>No registered {demographicsTab !== 'all' ? demographicsTab : 'fauna'} found.</span>
          </div>
        ) : (
          <>
            {filteredPacks.map(p => {
              const type = getPackType(p);
              const sub = p.subspecies || p.members?.[0]?.subspecies || 'Dinosaur';
              const typeLabel = getPackTypeLabel(type, sub);
              const isCollapsed = Boolean(collapsedPacks[p.id]);
              const livingMembers = p.members || [];
              const eggs = (p as any).eggs || [];
              const fallen = (p as any).deceased || [];
              const hasLivingMatriarch = Boolean(
                p.hasLivingMatriarch ??
                  livingMembers.some((m: any) => m.isMatriarch || m.role === 'matriarch')
              );
              const canArchiveGroup = !hasLivingMatriarch && Boolean(onArchiveGroup);

              return (
                <div
                  key={p.id}
                  className={`flex flex-col rounded-xl border shadow-sm shrink-0 w-full ${
                    !hasLivingMatriarch
                      ? 'bg-slate-800/75 border-rose-500/35'
                      : 'bg-slate-800/60 border-white/10'
                  }`}
                >
                  {/* Group Banner Header */}
                  <div
                    className="flex items-center justify-between p-2 cursor-pointer bg-white/5 hover:bg-white/10 transition-colors select-none rounded-t-xl"
                    onClick={() => togglePackCollapse(p.id)}
                  >
                    <div className="flex items-center gap-1.5 min-w-0 flex-1 pr-1">
                      <div
                        className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm"
                        style={{ backgroundColor: `hsl(${p.packHue ?? 40}, 75%, 55%)` }}
                      />
                      <div className="flex items-baseline gap-1 min-w-0 truncate">
                        <span className="text-[10px] font-black text-white tracking-wide truncate">
                          {typeLabel}
                        </span>
                        {!hasLivingMatriarch ? (
                          <span className="text-[7px] font-black uppercase px-1 py-0.2 rounded bg-rose-500/20 text-rose-300 border border-rose-500/35 shrink-0">
                            Matriarch Fallen
                          </span>
                        ) : (
                          <span className="text-[7.5px] text-slate-400 italic font-serif truncate hidden xs:inline">
                            {getScientificName(sub, p.species)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {canArchiveGroup && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onArchiveGroup?.(p.id);
                          }}
                          className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-amber-200 text-[7.5px] font-black uppercase tracking-wider transition-colors shadow-sm"
                          title="Archive this fallen Matriarch's group and record its Nest EXP Accolade"
                        >
                          <Archive size={8.5} />
                          <span>Archive</span>
                        </button>
                      )}
                      <span className="text-[7.5px] font-bold uppercase bg-emerald-500/20 border border-emerald-500/30 px-1 py-0.2 rounded text-emerald-300">
                        {livingMembers.length}
                      </span>
                      {eggs.length > 0 && (
                        <span className="text-[7.5px] font-bold uppercase bg-amber-500/20 border border-amber-500/30 px-1 py-0.2 rounded text-amber-300 flex items-center gap-0.5">
                          <Egg size={7.5} /> {eggs.length}
                        </span>
                      )}
                      {fallen.length > 0 && (
                        <span className="text-[7.5px] font-bold uppercase bg-red-500/20 border border-red-500/30 px-1 py-0.2 rounded text-red-300 flex items-center gap-0.5">
                          <Skull size={7.5} /> {fallen.length}
                        </span>
                      )}
                      <button
                        type="button"
                        className="text-slate-400 hover:text-white p-0.5"
                        onClick={(e) => { e.stopPropagation(); togglePackCollapse(p.id); }}
                      >
                        {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                      </button>
                    </div>
                  </div>

                  {/* Group Body: Members & Eggs */}
                  {!isCollapsed && (
                    <div className="p-1.5 flex flex-col gap-1 border-t border-white/5 bg-black/20 rounded-b-xl">
                      {/* All Living Members */}
                      {livingMembers.length === 0 ? (
                        <span className="text-[8.5px] text-slate-500 italic px-1 py-0.5">All members perished.</span>
                      ) : (
                        livingMembers.map((m: any) => {
                          const isMatriarch = m.role === 'matriarch' || m.isMatriarch;
                          const isAncient = m.tier === 'ancient';
                          const hpPct = Math.max(0, Math.min(100, (m.health / (m.maxHealth || 100)) * 100));
                          const hungerPct = Math.max(0, Math.min(100, m.hunger ?? 100));
                          const thirstPct = Math.max(0, Math.min(100, m.thirst ?? 100));

                          return (
                            <div
                              key={m.id}
                              onClick={() => onFocusEntity(m.id)}
                              className={`flex items-center justify-between p-1.5 rounded-lg border transition-all cursor-pointer ${
                                isMatriarch
                                  ? 'bg-amber-500/10 hover:bg-amber-500/20 border-amber-500/30 shadow-sm'
                                  : isAncient
                                  ? 'bg-purple-500/15 hover:bg-purple-500/25 border-purple-400/35 shadow-sm'
                                  : 'bg-black/40 hover:bg-white/10 border-white/5'
                              }`}
                              title={`Focus camera on ${cleanDinoName(m.name)}${m.roleTitle ? ` • ${m.roleTitle}` : ''}${m.roleObjective ? ` (${m.roleObjective})` : ''}`}
                            >
                              {/* Left: Name & Role Badge */}
                              <div className="flex items-center gap-1.5 min-w-0 flex-1 pr-1">
                                <div className="flex items-center gap-1 min-w-0 shrink">
                                  {isMatriarch ? (
                                    <Crown size={11} className="text-amber-400 shrink-0" />
                                  ) : isAncient ? (
                                    <Flame size={11} className="text-purple-300 shrink-0" />
                                  ) : (
                                    <div className="w-1.5 h-1.5 rounded-full bg-slate-500 shrink-0" />
                                  )}
                                  <span className="text-[9.5px] font-black text-slate-100 truncate">
                                    {cleanDinoName(m.name)}
                                  </span>
                                </div>
                                <span
                                  className={`text-[7px] font-bold uppercase px-1 py-0.2 rounded shrink-0 whitespace-nowrap ${
                                    isMatriarch
                                      ? 'bg-amber-400/20 text-amber-300 border border-amber-400/30'
                                      : m.role === 'hunter'
                                      ? 'bg-red-500/20 text-red-300 border border-red-500/30'
                                      : m.role === 'defender'
                                      ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30'
                                      : m.role === 'scout'
                                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                      : 'bg-white/10 text-slate-300'
                                  }`}
                                >
                                  {m.roleTitle || m.role}
                                </span>
                                <span
                                  className={`text-[7px] font-medium uppercase px-1 rounded shrink-0 whitespace-nowrap ${
                                    isAncient
                                      ? 'bg-purple-500/25 text-purple-200 border border-purple-400/40 font-black'
                                      : 'text-slate-400 bg-white/5'
                                  }`}
                                >
                                  {formatTierLabel(m.tier)}
                                </span>
                              </div>

                              {/* Right: Compact HP and Vitals */}
                              <div className="flex items-center gap-1.5 shrink-0">
                                <div className="flex flex-col items-end gap-0.5">
                                  <div className="flex items-center gap-0.5 text-[7px] font-mono">
                                    <span className="text-emerald-400 font-bold">{Math.round(hpPct)}%</span>
                                  </div>
                                  <div className="w-10 h-1.5 bg-slate-800 rounded-full overflow-hidden border border-white/5">
                                    <div
                                      className={`h-full ${hpPct < 25 ? 'bg-red-500 animate-pulse' : 'bg-emerald-400'}`}
                                      style={{ width: `${hpPct}%` }}
                                    />
                                  </div>
                                </div>

                                {/* Hunger / Thirst mini dots */}
                                <div className="flex flex-col gap-0.5" title={`Hunger: ${Math.round(hungerPct)}% | Thirst: ${Math.round(thirstPct)}%`}>
                                  <div
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      hungerPct < 30 ? 'bg-amber-500 animate-ping' : 'bg-amber-400/80'
                                    }`}
                                  />
                                  <div
                                    className={`w-1.5 h-1.5 rounded-full ${
                                      thirstPct < 30 ? 'bg-blue-500 animate-ping' : 'bg-blue-400/80'
                                    }`}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}

                      {/* Incubating Eggs in this pack */}
                      {eggs.length > 0 && (
                        <div className="flex flex-col gap-1 pt-1 border-t border-white/5">
                          <span className="text-[7.5px] font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1">
                            <Egg size={8} /> Nest Eggs ({eggs.length})
                          </span>
                          <div className="flex flex-col gap-0.5">
                            {eggs.map((egg: any) => (
                              <div
                                key={egg.id}
                                onClick={() => onFocusEntity(egg.id)}
                                className="flex items-center justify-between p-1 rounded bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 cursor-pointer transition-colors"
                                title="Focus camera on egg"
                              >
                                <span className="text-[8px] font-bold text-amber-200 truncate pr-1">
                                  {egg.name || egg.supporter || 'Incubating Egg'}
                                </span>
                                <span className="text-[7px] font-mono bg-amber-400/20 text-amber-300 px-1 py-0.2 rounded shrink-0">
                                  {Math.max(1, Math.ceil((egg.timer || 0) / 60))}s
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Fallen / Deceased in this pack */}
                      {fallen.length > 0 && (
                        <div className="flex flex-col gap-1 pt-1 border-t border-red-500/15">
                          <span className="text-[7.5px] font-bold text-red-400 uppercase tracking-wider flex items-center gap-1">
                            <Skull size={8} /> Fallen ({fallen.length})
                          </span>
                          <div className="flex flex-col gap-0.5">
                            {fallen.map((dec: any) => (
                              <div
                                key={dec.id}
                                className="flex items-center justify-between text-[7.5px] bg-red-950/20 px-1.5 py-0.5 rounded border border-red-500/15 text-slate-300"
                              >
                                <span className="font-semibold text-slate-200 truncate pr-1">
                                  {cleanDinoName(dec.name)}
                                </span>
                                <span className="text-red-300/80 truncate">
                                  {formatDeathReason(dec)} • {formatDeathTime(dec.timeOfDeath)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {/* Archived Groups Section (Simplified Characters + Top Group Accolade with Nest EXP Info) */}
            {filteredArchivedGroups.length > 0 && (
              <div className="flex flex-col gap-1.5 pt-2 mt-1 border-t border-amber-500/25">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[9px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1">
                    <Archive size={11} className="text-amber-400" />
                    Archived Lineages ({filteredArchivedGroups.length})
                  </span>
                  <span className="text-[7.5px] text-slate-400 font-mono">
                    Historical Group Records
                  </span>
                </div>

                {filteredArchivedGroups.map((ag) => {
                  const type = getPackType(ag);
                  const typeLabel = getPackTypeLabel(type, ag.subspecies);
                  const isCollapsed = Boolean(collapsedPacks[ag.id]);
                  const acc = ag.accolade;

                  return (
                    <div
                      key={ag.id}
                      className="flex flex-col bg-slate-900/85 rounded-xl border border-amber-500/25 shadow-sm shrink-0 w-full overflow-hidden"
                    >
                      {/* Archived Group Header */}
                      <div
                        className="flex items-center justify-between p-2 cursor-pointer bg-amber-500/10 hover:bg-amber-500/15 transition-colors select-none"
                        onClick={() => togglePackCollapse(ag.id)}
                      >
                        <div className="flex items-center gap-1.5 min-w-0 flex-1 pr-1">
                          <div
                            className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm"
                            style={{ backgroundColor: `hsl(${ag.packHue ?? 40}, 75%, 55%)` }}
                          />
                          <span className="text-[9.5px] font-black text-amber-100 truncate">
                            {typeLabel}
                          </span>
                          <span className="text-[7px] font-bold uppercase px-1 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30 shrink-0">
                            Archived
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[7.5px] font-mono text-slate-300 bg-black/40 px-1.5 py-0.2 rounded border border-white/10">
                            {ag.characters?.length || 0} members
                          </span>
                          <button
                            type="button"
                            className="text-slate-400 hover:text-white p-0.5"
                            onClick={(e) => {
                              e.stopPropagation();
                              togglePackCollapse(ag.id);
                            }}
                          >
                            {isCollapsed ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                          </button>
                        </div>
                      </div>

                      {!isCollapsed && (
                        <div className="p-2 flex flex-col gap-1.5 border-t border-amber-500/15 bg-black/30">
                          {/* Group Accolade Section at Top of Archived Group */}
                          {acc && (
                            <div className="p-2 rounded-lg bg-gradient-to-br from-amber-500/15 via-slate-900/90 to-slate-900/90 border border-amber-400/30 flex flex-col gap-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="text-[8.5px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1">
                                  <Award size={10} className="text-amber-400 shrink-0" />
                                  {acc.badge} {acc.title}
                                </span>
                                <span className="text-[7.5px] font-mono font-bold text-cyan-300 bg-cyan-500/15 px-1.5 py-0.5 rounded border border-cyan-400/30 shrink-0">
                                  Nest Lv.{acc.nestLevel} • {acc.nestExp}% EXP
                                </span>
                              </div>
                              <p className="text-[8px] text-slate-300 leading-snug">
                                {acc.summary}
                              </p>
                              <div className="grid grid-cols-4 gap-1 pt-0.5 text-[7px] font-mono text-slate-300">
                                <div className="bg-black/40 px-1.5 py-0.5 rounded border border-white/5 text-center">
                                  <span className="text-amber-300 font-bold">{acc.nestExp}%</span> EXP
                                </div>
                                <div className="bg-black/40 px-1.5 py-0.5 rounded border border-white/5 text-center">
                                  <span className="text-emerald-300 font-bold">{acc.eggsHatched}</span> Hatched
                                </div>
                                <div className="bg-black/40 px-1.5 py-0.5 rounded border border-white/5 text-center">
                                  <span className="text-sky-300 font-bold">{acc.foodDelivered}</span> Fed
                                </div>
                                <div className="bg-black/40 px-1.5 py-0.5 rounded border border-white/5 text-center">
                                  <span className="text-rose-300 font-bold">{acc.totalKills}</span> Kills
                                </div>
                              </div>
                            </div>
                          )}

                          {/* Simplified Characters List: ONLY Name, Growth, and Reason for Death */}
                          <div className="flex flex-col gap-0.5">
                            <div className="grid grid-cols-12 text-[7px] font-black uppercase tracking-wider text-slate-400 px-1.5 pb-0.5 border-b border-white/5">
                              <span className="col-span-4">Name</span>
                              <span className="col-span-3 text-center">Growth</span>
                              <span className="col-span-5 text-right">Reason for Death</span>
                            </div>
                            {(ag.characters || []).map((ch) => (
                              <div
                                key={ch.id}
                                className="grid grid-cols-12 items-center text-[7.5px] bg-white/[0.03] px-1.5 py-1 rounded border border-white/5 text-slate-200 gap-1"
                              >
                                <span className="col-span-4 font-bold text-slate-100 truncate">
                                  {cleanDinoName(ch.name)}
                                </span>
                                <span className="col-span-3 font-mono text-[7px] text-amber-300 text-center truncate">
                                  {formatTierLabel(ch.tier)} ({ch.growthPct}%)
                                </span>
                                <span className="col-span-5 text-[7px] text-rose-300/90 text-right truncate" title={ch.causeOfDeath}>
                                  {ch.causeOfDeath}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
});
