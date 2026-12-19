import React, { useEffect, useState, useCallback } from 'react';
import {
  Trophy,
  Crown,
  Users,
  Swords,
  Dna,
  Flame,
  Eye,
  X,
  RefreshCw,
  Award,
  Sparkles,
  Activity,
} from 'lucide-react';
import { cleanDinoName } from '../lib/dinoNames';

export interface ActiveControllerEntry {
  slotIndex: number;
  handle: string;
  displayHandle: string;
  possessedDinoId: string | null;
  dinoName: string | null;
  subspecies: string | null;
  tier: string;
  healthPct: number;
  kills: number;
  isRunning: boolean;
  lastHeartbeatMs: number;
}

export interface TopSponsorEntry {
  handle: string;
  displayHandle: string;
  currentStreak: number;
  bestStreak: number;
  extractionStreak: number;
  bestExtractionStreak: number;
  totalExtractions: number;
  totalKills: number;
  totalDnaShards: number;
  expMultiplier: number;
  savedDinosCount: number;
  updatedAt: number;
}

export interface HallOfFameDinoEntry {
  id: string;
  sponsorHandle: string;
  name: string;
  subspecies: string;
  species: string;
  tier: string;
  kills: number;
  extractionsCompleted: number;
  dnaQualityBonus: number;
  mutationTier: number;
  savedAt: number;
}

interface SponsorLeaderboardModalProps {
  isOpen: boolean;
  onClose: () => void;
  simId: string;
  onSpectateDino?: (dinoId: string) => void;
}

export const SponsorLeaderboardModal: React.FC<SponsorLeaderboardModalProps> = React.memo(({
  isOpen,
  onClose,
  simId,
  onSpectateDino,
}) => {
  const [activeTab, setActiveTab] = useState<'controllers' | 'sponsors' | 'hallOfFame'>('controllers');
  const [maxControllers, setMaxControllers] = useState(20);
  const [activeControllers, setActiveControllers] = useState<ActiveControllerEntry[]>([]);
  const [topSponsors, setTopSponsors] = useState<TopSponsorEntry[]>([]);
  const [hallOfFame, setHallOfFame] = useState<HallOfFameDinoEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const fetchLeaderboard = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/sponsors/leaderboard?simId=${encodeURIComponent(simId || 'live_host')}`);
      if (!res.ok) return;
      const data = await res.json();
      if (data && data.success) {
        if (typeof data.maxControllers === 'number') setMaxControllers(data.maxControllers);
        if (Array.isArray(data.activeControllers)) setActiveControllers(data.activeControllers);
        if (Array.isArray(data.topSponsors)) setTopSponsors(data.topSponsors);
        if (Array.isArray(data.hallOfFame)) setHallOfFame(data.hallOfFame);
      }
    } catch {
      // ignore transient errors
    } finally {
      setIsLoading(false);
    }
  }, [simId]);

  useEffect(() => {
    if (!isOpen) return;
    fetchLeaderboard();
    const interval = setInterval(fetchLeaderboard, 3500);
    return () => clearInterval(interval);
  }, [isOpen, fetchLeaderboard]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-md z-[350] flex items-center justify-center p-3 sm:p-5 pointer-events-auto"
      onClick={onClose}
    >
      <div
        className="bg-slate-950/95 border border-amber-500/35 rounded-2xl w-full max-w-2xl max-h-[86vh] shadow-2xl flex flex-col overflow-hidden text-white"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-amber-500/15 via-slate-900 to-emerald-500/15 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/20 border border-amber-400/50 flex items-center justify-center text-amber-300 shrink-0">
              <Trophy size={17} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black uppercase tracking-wider text-amber-300 truncate">
                Live Sponsor Leaderboard & Hall of Fame
              </h2>
              <p className="text-[10px] text-slate-400 truncate">
                20-Slot Live Arena Controllers • Extraction Streaks • Immortalized DNA Survivors
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={fetchLeaderboard}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition-colors"
              title="Refresh Standings"
            >
              <RefreshCw size={13} className={isLoading ? 'animate-spin text-amber-400' : ''} />
            </button>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/30 border border-white/10 text-slate-300 hover:text-white transition-colors"
              title="Close Leaderboard"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-2.5 bg-slate-900/80 border-b border-white/10 shrink-0">
          <button
            onClick={() => setActiveTab('controllers')}
            className={`py-2 px-2 rounded-xl text-[10px] sm:text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'controllers'
                ? 'bg-emerald-500/25 border border-emerald-400/60 text-emerald-200 shadow-sm'
                : 'bg-white/5 border border-transparent text-slate-400 hover:text-white hover:bg-white/10'
            }`}
          >
            <Users size={13} className="text-emerald-400 shrink-0" />
            <span className="truncate">Live Arena ({activeControllers.length}/{maxControllers})</span>
          </button>

          <button
            onClick={() => setActiveTab('sponsors')}
            className={`py-2 px-2 rounded-xl text-[10px] sm:text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'sponsors'
                ? 'bg-amber-500/25 border border-amber-400/60 text-amber-200 shadow-sm'
                : 'bg-white/5 border border-transparent text-slate-400 hover:text-white hover:bg-white/10'
            }`}
          >
            <Crown size={13} className="text-amber-400 shrink-0" />
            <span className="truncate">Top Sponsors ({topSponsors.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('hallOfFame')}
            className={`py-2 px-2 rounded-xl text-[10px] sm:text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all ${
              activeTab === 'hallOfFame'
                ? 'bg-purple-500/25 border border-purple-400/60 text-purple-200 shadow-sm'
                : 'bg-white/5 border border-transparent text-slate-400 hover:text-white hover:bg-white/10'
            }`}
          >
            <Award size={13} className="text-purple-400 shrink-0" />
            <span className="truncate">Hall of Fame ({hallOfFame.length})</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="p-3 sm:p-4 overflow-y-auto flex-1 flex flex-col gap-2.5">
          {activeTab === 'controllers' && (
            <>
              <div className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-emerald-950/30 border border-emerald-500/25 text-[11px] text-emerald-200">
                <span className="flex items-center gap-1.5 font-bold">
                  <Activity size={13} className="text-emerald-400 animate-pulse" />
                  Active Live Controller Slots: {activeControllers.length} / {maxControllers}
                </span>
                <span className="text-[10px] font-mono text-slate-400">
                  60Hz Server-Authoritative Sync
                </span>
              </div>

              {activeControllers.length === 0 ? (
                <div className="py-10 text-center flex flex-col items-center gap-2 text-slate-400">
                  <Users size={28} className="text-slate-600" />
                  <p className="text-xs font-bold text-slate-300">
                    No sponsors are currently possessing a dinosaur in the arena.
                  </p>
                  <p className="text-[11px] text-slate-500 max-w-md">
                    Share the Join Link or open the Companion Controller to claim one of the 20 Live Control slots!
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {activeControllers.map((ctrl) => (
                    <div
                      key={ctrl.handle}
                      className="p-3 rounded-xl bg-slate-900/90 border border-white/10 hover:border-emerald-500/40 flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="px-2 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 font-mono text-xs font-black shrink-0">
                          #{ctrl.slotIndex}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-black text-xs sm:text-sm text-white truncate">
                              {ctrl.displayHandle}
                            </span>
                            {ctrl.subspecies && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[9.5px] font-bold uppercase">
                                {ctrl.subspecies} • {ctrl.tier}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-[10px] text-slate-400 font-mono mt-0.5">
                            <span>
                              Pawn: {ctrl.dinoName ? cleanDinoName(ctrl.dinoName) : 'Selecting in Lobby'}
                            </span>
                            <span className="text-emerald-400">HP {ctrl.healthPct}%</span>
                            <span className="text-rose-400 flex items-center gap-0.5">
                              <Swords size={10} /> {ctrl.kills} Kills
                            </span>
                          </div>
                        </div>
                      </div>

                      {ctrl.possessedDinoId && onSpectateDino && (
                        <button
                          onClick={() => {
                            onSpectateDino(ctrl.possessedDinoId!);
                            onClose();
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-400/50 text-emerald-200 text-[10px] font-black uppercase tracking-wider flex items-center gap-1 shrink-0 transition-colors"
                        >
                          <Eye size={12} /> Spectate
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {activeTab === 'sponsors' && (
            <>
              {topSponsors.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No sponsor profiles recorded yet. Connect with a @handle to start your streak!
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {topSponsors.map((sp, idx) => (
                    <div
                      key={sp.handle}
                      className="p-3 rounded-xl bg-slate-900/90 border border-white/10 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-lg font-mono text-xs font-black flex items-center justify-center shrink-0 ${
                            idx === 0
                              ? 'bg-amber-400 text-slate-950 shadow-[0_0_12px_rgba(251,191,36,0.5)]'
                              : idx === 1
                              ? 'bg-slate-300 text-slate-950'
                              : idx === 2
                              ? 'bg-amber-700 text-white'
                              : 'bg-white/10 text-slate-300'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-black text-xs sm:text-sm text-white truncate">
                              {sp.displayHandle}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-purple-500/20 border border-purple-400/40 text-purple-300 text-[9px] font-mono font-bold">
                              {sp.expMultiplier.toFixed(2)}x EXP
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 text-[10px] text-slate-400 font-mono mt-0.5 flex-wrap">
                            <span className="text-emerald-300 flex items-center gap-0.5">
                              <Sparkles size={10} /> {sp.totalExtractions} Extractions (Best Streak #{sp.bestExtractionStreak})
                            </span>
                            <span className="text-amber-300 flex items-center gap-0.5">
                              <Flame size={10} /> {sp.bestStreak}d Login
                            </span>
                            <span className="text-rose-300 flex items-center gap-0.5">
                              <Swords size={10} /> {sp.totalKills} Kills
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col items-end shrink-0 font-mono text-right">
                        <span className="text-xs font-black text-emerald-400 flex items-center gap-1">
                          <Dna size={12} /> {sp.totalDnaShards} Shards
                        </span>
                        <span className="text-[9.5px] text-slate-400">
                          {sp.savedDinosCount} Roster Dinos
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {activeTab === 'hallOfFame' && (
            <>
              {hallOfFame.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No dinosaurs have been extracted to the Hall of Fame yet. Survive 25 minutes or reach your Home Nest to extract!
                </div>
              ) : (
                <div className="flex flex-col gap-2">
                  {hallOfFame.map((dino, idx) => (
                    <div
                      key={dino.id || idx}
                      className="p-3 rounded-xl bg-slate-900/90 border border-purple-500/25 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-7 h-7 rounded-lg font-mono text-xs font-black flex items-center justify-center shrink-0 ${
                            idx === 0
                              ? 'bg-purple-400 text-slate-950 shadow-[0_0_12px_rgba(192,132,252,0.6)]'
                              : 'bg-purple-500/20 border border-purple-400/40 text-purple-200'
                          }`}
                        >
                          #{idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-black text-xs sm:text-sm text-white truncate">
                              {cleanDinoName(dino.name)}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[9px] font-bold uppercase">
                              {dino.subspecies} • {dino.tier}
                            </span>
                            <span className="text-[10px] font-mono text-cyan-300">
                              by {dino.sponsorHandle}
                            </span>
                          </div>
                          <div className="flex items-center gap-3 text-[10px] text-slate-400 font-mono mt-0.5">
                            <span className="text-emerald-300 font-bold">
                              🏆 {dino.extractionsCompleted}x Extracted
                            </span>
                            <span className="text-rose-300 flex items-center gap-0.5">
                              <Swords size={10} /> {dino.kills} Kills
                            </span>
                            <span className="text-purple-300">
                              +{Math.round((dino.dnaQualityBonus || 0) * 100)}% DNA Quality
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
});
