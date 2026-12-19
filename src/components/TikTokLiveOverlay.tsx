import React, { useState, useEffect } from 'react';
import {
  Radio,
  Trophy,
  Copy,
  Check,
  X,
  Smartphone,
  Monitor,
  Webhook,
  Eye,
  ChevronDown,
  ChevronUp,
  Gamepad2,
  Flame,
  Link2,
} from 'lucide-react';
import {
  TikTokBroadcastState,
  SupporterEntry,
  TikTokAlertItem,
} from '../lib/tiktokLiveClient';
import {
  getPublicShareOrigin,
  getPublicJoinLink,
  getQrCodeImageUrl,
} from '../lib/viewerSync';

interface TikTokLiveOverlayProps {
  broadcastState: TikTokBroadcastState;
  supporterQueue: string[];
  isVerticalStreamMode: boolean;
  onToggleVerticalMode: () => void;
  onOpenHubModal: () => void;
  onOpenSponsorController?: () => void;
  showOverlays: boolean;
}

export const TikTokLiveOverlay: React.FC<TikTokLiveOverlayProps> = React.memo(({
  broadcastState,
  supporterQueue,
  isVerticalStreamMode,
  onToggleVerticalMode,
  onOpenHubModal,
  onOpenSponsorController,
  showOverlays,
}) => {
  const [now, setNow] = useState(Date.now());
  const [leaderboardCollapsed, setLeaderboardCollapsed] = useState(false);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);

  if (!showOverlays && !isVerticalStreamMode && !broadcastState.status.connected) {
    return null;
  }

  // Show alerts from the last 5.5 seconds
  const visibleAlerts: TikTokAlertItem[] = broadcastState.alerts.filter(
    (a) => now - a.timestamp < 5500
  );

  // Top 5 supporters sorted by coins, then streakDays, then eggsSponsored, then likes
  const topSupporters: SupporterEntry[] = (Object.values(
    broadcastState.supporters
  ) as SupporterEntry[])
    .sort((a, b) => {
      if (b.coins !== a.coins) return b.coins - a.coins;
      if ((b.streakDays || 1) !== (a.streakDays || 1)) return (b.streakDays || 1) - (a.streakDays || 1);
      if (b.eggsSponsored !== a.eggsSponsored) return b.eggsSponsored - a.eggsSponsored;
      return b.likes - a.likes;
    })
    .slice(0, 5);

  const likePct = Math.min(
    100,
    Math.round((broadcastState.likeGoalCurrent / Math.max(1, broadcastState.likeGoalTarget)) * 100)
  );
  const eggPct = Math.min(
    100,
    Math.round((broadcastState.eggGoalCurrent / Math.max(1, broadcastState.eggGoalTarget)) * 100)
  );

  return (
    <div
      className={`pointer-events-none fixed inset-y-0 z-30 flex flex-col justify-between overflow-hidden ${
        isVerticalStreamMode ? 'left-1/2 -translate-x-1/2 w-full max-w-[540px]' : 'inset-x-0 w-full'
      }`}
    >
      {/* TOP BROADCAST GOALS & STATUS STRIP (Positioned directly under Map Status Bar, transparent with no background) */}
      <div className="w-full flex flex-col items-center pt-[46px] sm:pt-[50px] px-2 sm:px-4">
        <div className="pointer-events-auto w-full max-w-xl bg-transparent px-2 py-1 flex flex-col gap-1">
          <div className="flex items-center justify-between gap-2 text-xs" style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95)' }}>
            <button
              onClick={onOpenHubModal}
              className="flex items-center gap-1.5 text-left hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              title="Open TikTok LIVE Connection & Simulator Hub"
            >
              {broadcastState.status.connected ? (
                <span className="w-2 h-2 rounded-full bg-[#25F4EE] animate-pulse shrink-0 shadow-[0_0_6px_#25F4EE]" />
              ) : (
                <Radio size={13} className="text-[#FE2C55] shrink-0 drop-shadow" />
              )}
              <span className="font-black text-white tracking-tight drop-shadow">
                {broadcastState.status.connected
                  ? `TikTok LIVE · ${broadcastState.status.username}`
                  : 'TikTok LIVE Goals'}
              </span>
              {broadcastState.status.connected && (
                <span className="text-slate-200 font-mono tabular-nums text-[11px] drop-shadow">
                  · {broadcastState.status.viewerCount.toLocaleString()} watching
                </span>
              )}
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {onOpenSponsorController && (
                <button
                  onClick={onOpenSponsorController}
                  className="px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-200 border border-emerald-400/40 transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 shadow-sm"
                  title="Launch Live Sponsor Horizontal Controller & Survivor Vault"
                >
                  <Gamepad2 size={11} />
                  <span>Play Live</span>
                </button>
              )}

              <button
                onClick={onToggleVerticalMode}
                className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 ${
                  isVerticalStreamMode
                    ? 'bg-[#25F4EE]/25 text-[#25F4EE] border border-[#25F4EE]/40'
                    : 'bg-black/30 text-slate-200 hover:bg-black/50 border border-white/15'
                }`}
                title="Toggle 9:16 Vertical TikTok Mobile Framing"
              >
                {isVerticalStreamMode ? <Monitor size={11} /> : <Smartphone size={11} />}
                <span>{isVerticalStreamMode ? '16:9 Full' : '9:16 Stream'}</span>
              </button>

              <button
                onClick={onOpenHubModal}
                className="px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-[#FE2C55]/90 hover:bg-[#FE2C55] text-white transition-colors whitespace-nowrap shrink-0 shadow-sm"
              >
                Stream Hub
              </button>
            </div>
          </div>

          {/* Community Goal Progress Bars (No background container) */}
          <div className="grid grid-cols-2 gap-3 pt-0.5" style={{ textShadow: '0 1px 3px rgba(0,0,0,0.95)' }}>
            {/* Like Goal -> Healing Monsoon */}
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-white font-bold truncate drop-shadow">
                  Like Goal · Rain & +40 HP
                </span>
                <span className="text-amber-300 font-mono tabular-nums font-black shrink-0 drop-shadow">
                  {broadcastState.likeGoalCurrent.toLocaleString()}/
                  {broadcastState.likeGoalTarget.toLocaleString()}
                </span>
              </div>
              <svg className="h-1.5 w-full bg-black/55 rounded-full overflow-hidden border border-white/20 shadow-sm">
                <rect
                  width={`${likePct}%`}
                  height="100%"
                  className="fill-[#FE2C55] transition-all duration-300"
                />
              </svg>
            </div>

            {/* Sponsored Eggs Goal */}
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="text-white font-bold truncate drop-shadow">
                  Sponsored Dino Eggs
                </span>
                <span className="text-emerald-300 font-mono tabular-nums font-black shrink-0 drop-shadow">
                  {broadcastState.eggGoalCurrent}/{broadcastState.eggGoalTarget}
                </span>
              </div>
              <svg className="h-1.5 w-full bg-black/55 rounded-full overflow-hidden border border-white/20 shadow-sm">
                <rect
                  width={`${eggPct}%`}
                  height="100%"
                  className="fill-emerald-400 transition-all duration-300"
                />
              </svg>
            </div>
          </div>
        </div>

        {/* FLOATING REAL-TIME TIKTOK GIFT / FOLLOW / STREAK / COMMAND ALERTS */}
        {visibleAlerts.length > 0 && (
          <div className="mt-2 w-full max-w-md flex flex-col gap-1.5 items-center">
            {visibleAlerts.slice(0, 3).map((alert) => {
              const borderMap = {
                crimson: 'border-[#FE2C55]/60 bg-slate-950/90',
                cyan: 'border-[#25F4EE]/60 bg-slate-950/90',
                emerald: 'border-emerald-400/60 bg-slate-950/90',
                amber: 'border-amber-400/60 bg-slate-950/90',
              };
              const textMap = {
                crimson: 'text-[#FE2C55]',
                cyan: 'text-[#25F4EE]',
                emerald: 'text-emerald-300',
                amber: 'text-amber-300',
              };

              return (
                <div
                  key={alert.id}
                  className={`w-full px-3.5 py-2 rounded-xl border backdrop-blur-md shadow-2xl flex items-center justify-between gap-3 transition-all duration-200 ${borderMap[alert.accentColor]}`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {alert.avatarUrl ? (
                      <img
                        src={alert.avatarUrl}
                        alt={alert.username}
                        referrerPolicy="no-referrer"
                        className="w-8 h-8 rounded-full object-cover border border-white/20 shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-slate-800 border border-white/15 flex items-center justify-center text-xs font-bold text-white shrink-0">
                        {alert.username.replace(/^@/, '').slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div className="flex flex-col min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-white truncate">
                        <span className="truncate">{alert.username}</span>
                        {alert.streakDays && alert.streakDays >= 1 && (
                          <span className="text-[10px] font-mono text-amber-300 shrink-0">
                            🔥{alert.streakDays}d
                          </span>
                        )}
                        <span aria-hidden="true" className="text-slate-500">·</span>
                        <span className={`${textMap[alert.accentColor]} shrink-0`}>
                          {alert.title}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-300 truncate">
                        {alert.subtitle}
                      </span>
                    </div>
                  </div>
                  {alert.coins && alert.coins > 0 && (
                    <span className="font-mono tabular-nums text-xs font-bold text-amber-300 shrink-0">
                      +{alert.coins}c
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MIDDLE RIGHT: TOP SUPPORTERS LEADERBOARD & DAILY LOGIN STREAKS */}
      <div className="w-full flex justify-end px-2 sm:px-4 my-auto">
        <div className="pointer-events-auto w-56 sm:w-64 bg-slate-950/75 backdrop-blur-md border border-white/10 rounded-xl p-2.5 shadow-xl flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-white">
              <Trophy size={13} className="text-amber-400 shrink-0" />
              <span>Top Sponsors & Streaks</span>
            </div>
            <button
              onClick={() => setLeaderboardCollapsed(!leaderboardCollapsed)}
              className="p-1 text-slate-400 hover:text-white transition-colors"
              title={leaderboardCollapsed ? 'Expand Leaderboard' : 'Collapse Leaderboard'}
            >
              {leaderboardCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            </button>
          </div>

          {!leaderboardCollapsed && (
            <>
              {topSupporters.length === 0 ? (
                <p className="text-[11px] text-slate-400 leading-snug">
                  Send a Gift, Follow, or use the <span className="text-[#25F4EE] font-semibold">Live Join Link</span> to sponsor & control a dinosaur! Repeat daily for <span className="text-amber-300 font-semibold">🔥 Streak Growth Bonuses</span>.
                </p>
              ) : (
                <div className="flex flex-col gap-1">
                  {topSupporters.map((s, idx) => (
                    <div
                      key={s.username}
                      className="flex items-center justify-between text-[11px] py-0.5 border-b border-white/5 last:border-0"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono tabular-nums text-slate-400 w-4 shrink-0">
                          {idx + 1}.
                        </span>
                        <span className="font-semibold text-slate-100 truncate">
                          {s.username}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono tabular-nums text-[10px] shrink-0">
                        {(s.streakDays || 1) >= 1 && (
                          <span
                            className="text-orange-400 font-bold"
                            title={`${s.streakDays} Day Login Streak (${s.streakMultiplier || 1.05}x Growth)`}
                          >
                            🔥{s.streakDays || 1}d
                          </span>
                        )}
                        {s.coins > 0 && (
                          <span className="text-amber-300 font-bold">{s.coins}c</span>
                        )}
                        {s.eggsSponsored > 0 && (
                          <span className="text-emerald-300">{s.eggsSponsored}🥚</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Next Egg Sponsors Queue */}
              {supporterQueue.length > 0 && (
                <div className="pt-1 border-t border-white/10 flex flex-col gap-1">
                  <span className="text-[10px] text-slate-400 font-medium">
                    Next Hatchling Queue ({supporterQueue.length})
                  </span>
                  <div className="text-[11px] text-emerald-300 truncate font-mono">
                    {supporterQueue.slice(0, 3).join(' · ')}
                    {supporterQueue.length > 3 ? ` +${supporterQueue.length - 3}` : ''}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
      <div className="h-4 shrink-0" />
    </div>
  );
});

interface TikTokLiveHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  broadcastState: TikTokBroadcastState;
  isVerticalStreamMode: boolean;
  onToggleVerticalMode: () => void;
  showOverlays: boolean;
  onToggleOverlays: () => void;
  simId?: string;
  onOpenSponsorController?: () => void;
}

export const TikTokLiveHubModal: React.FC<TikTokLiveHubModalProps> = ({
  isOpen,
  onClose,
  broadcastState,
  isVerticalStreamMode,
  onToggleVerticalMode,
  showOverlays,
  onToggleOverlays,
  simId = 'live_host',
  onOpenSponsorController,
}) => {
  const [usernameInput, setUsernameInput] = useState(
    broadcastState.status.username.replace(/^@/, '') || ''
  );
  const [simHandle, setSimHandle] = useState('@cretaceous_king');
  const [isConnecting, setIsConnecting] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [copiedJoinLink, setCopiedJoinLink] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const publicOrigin = getPublicShareOrigin();
  const webhookUrl = `${publicOrigin}/api/tiktok/webhook`;
  const sponsorJoinLink = getPublicJoinLink(simId || 'live_host');
  const qrCodeUrl = getQrCodeImageUrl(sponsorJoinLink, 160);

  const triggerToast = (msg: string) => {
    setFeedbackMsg(msg);
    setTimeout(() => setFeedbackMsg(null), 3500);
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernameInput.trim()) return;
    setIsConnecting(true);
    try {
      const resp = await fetch('/api/tiktok/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: usernameInput.trim() }),
      });
      const data = await resp.json();
      if (data.success) {
        triggerToast(`Connected to TikTok LIVE (@${usernameInput.replace(/^@/, '')})!`);
      } else {
        triggerToast(data.error || 'Account is not currently LIVE. Use Simulator or Webhook below.');
      }
    } catch (err: any) {
      triggerToast(`Connection error: ${err.message}`);
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await fetch('/api/tiktok/disconnect', { method: 'POST' });
      triggerToast('Disconnected from TikTok LIVE.');
    } catch {
      // ignore
    }
  };

  const handleSimulate = async (preset: string, extra?: Record<string, any>) => {
    try {
      await fetch('/api/tiktok/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preset,
          username: simHandle || '@jurassic_patron',
          nickname: (simHandle || '@jurassic_patron').replace(/^@/, ''),
          ...extra,
        }),
      });
      triggerToast(`Simulated TikTok event: ${extra?.comment || preset}`);
    } catch (err: any) {
      triggerToast(`Simulation failed: ${err.message}`);
    }
  };

  const copyWebhook = () => {
    navigator.clipboard.writeText(webhookUrl).then(() => {
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2500);
      triggerToast('Webhook URL copied to clipboard!');
    });
  };

  const copySponsorJoinLink = () => {
    navigator.clipboard.writeText(sponsorJoinLink).then(() => {
      setCopiedJoinLink(true);
      setTimeout(() => setCopiedJoinLink(false), 2500);
      triggerToast('TikTok LIVE Sponsor Join Link copied! Share with your sponsors to play live.');
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-6 overflow-y-auto">
      <div className="bg-slate-900 border border-white/15 rounded-2xl max-w-2xl w-full p-5 sm:p-6 shadow-2xl text-slate-100 flex flex-col gap-5 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <Radio size={20} className="text-[#FE2C55]" />
            <div>
              <h2 className="text-lg font-bold tracking-tight text-white">
                TikTok LIVE Broadcast & Sponsor Join Hub
              </h2>
              <p className="text-xs text-slate-400">
                Connect your TikTok LIVE stream, share the Sponsor Live Play Link, or test interventions
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {feedbackMsg && (
          <div className="px-3.5 py-2 rounded-xl bg-slate-800 border border-[#25F4EE]/40 text-xs text-[#25F4EE] font-medium">
            {feedbackMsg}
          </div>
        )}

        {/* Section 0: TikTok LIVE Sponsor Join Link (Horizontal Controller + Survivor Vault) */}
        <div className="bg-emerald-950/35 border border-emerald-400/35 rounded-xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Gamepad2 size={18} className="text-emerald-400 shrink-0" />
              <div>
                <h3 className="text-sm font-bold text-white">
                  TikTok LIVE Sponsor Join Link (Play & Control Dino Live)
                </h3>
                <p className="text-[11px] text-slate-300">
                  Sponsors connect their TikTok @handle, earn 🔥 Daily Login Streaks, control their dino with a Horizontal Joystick + Tap/Hold Action Buttons, and save surviving dinos on logout!
                </p>
              </div>
            </div>
            {onOpenSponsorController && (
              <button
                onClick={() => {
                  onClose();
                  onOpenSponsorController();
                }}
                className="px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold transition-colors flex items-center gap-1.5 shrink-0"
              >
                <Gamepad2 size={14} />
                <span>Launch Sponsor Controller</span>
              </button>
            )}
          </div>

          {/* Scannable QR Code directly above the Copy URL Link */}
          <div className="flex flex-col sm:flex-row items-center gap-3 bg-slate-950/80 border border-emerald-400/30 rounded-xl p-3">
            <div className="bg-white p-2 rounded-xl shadow-lg shrink-0">
              <img
                src={qrCodeUrl}
                alt="Scan QR Code to Join Live Server"
                className="w-28 h-28 sm:w-32 sm:h-32 rounded-lg block"
              />
            </div>
            <div className="flex flex-col gap-1.5 text-center sm:text-left">
              <div className="text-xs font-black uppercase tracking-wider text-emerald-300">
                Scan QR Code to Join Published Live Server
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Point any phone camera at this QR code (or copy the published URL below). Players are automatically prompted to connect their TikTok account and join the single shared server!
              </p>
              <div className="text-[10px] font-mono text-[#25F4EE]">
                Published Server: {publicOrigin}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex-1 flex items-center gap-2 px-3 py-2 bg-slate-950/90 border border-white/15 rounded-lg overflow-hidden">
              <Link2 size={13} className="text-emerald-400 shrink-0" />
              <code className="text-xs font-mono text-emerald-300 truncate select-all">
                {sponsorJoinLink}
              </code>
            </div>
            <button
              onClick={copySponsorJoinLink}
              className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5 shrink-0"
            >
              {copiedJoinLink ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
              <span>{copiedJoinLink ? 'Copied Join Link' : 'Copy Join Link'}</span>
            </button>
          </div>
        </div>

        {/* Section 1: Stream Layout & Overlay Toggles */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            onClick={onToggleVerticalMode}
            className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between ${
              isVerticalStreamMode
                ? 'bg-[#25F4EE]/15 border-[#25F4EE]/50 text-white'
                : 'bg-slate-800/60 border-white/10 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Smartphone size={18} className="text-[#25F4EE] shrink-0" />
              <div>
                <div className="text-xs font-bold">9:16 Vertical Stream Layout</div>
                <div className="text-[11px] text-slate-400">
                  Frames viewport for TikTok mobile broadcast
                </div>
              </div>
            </div>
            <span className="text-xs font-mono font-bold text-[#25F4EE]">
              {isVerticalStreamMode ? 'On' : 'Off'}
            </span>
          </button>

          <button
            onClick={onToggleOverlays}
            className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between ${
              showOverlays
                ? 'bg-emerald-500/15 border-emerald-400/50 text-white'
                : 'bg-slate-800/60 border-white/10 text-slate-300 hover:bg-slate-800'
            }`}
          >
            <div className="flex items-center gap-2.5">
              <Eye size={18} className="text-emerald-400 shrink-0" />
              <div>
                <div className="text-xs font-bold">Broadcast HUD Overlays</div>
                <div className="text-[11px] text-slate-400">
                  Goals, Gift Alerts, Streaks & Leaderboard
                </div>
              </div>
            </div>
            <span className="text-xs font-mono font-bold text-emerald-400">
              {showOverlays ? 'On' : 'Off'}
            </span>
          </button>
        </div>

        {/* Section 2: Direct TikTok LIVE Username Connection */}
        <div className="bg-slate-950/60 border border-white/10 rounded-xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-200">
              01. Direct TikTok LIVE Room Connector
            </h3>
            <span className="text-xs font-mono text-slate-400">
              Status:{' '}
              <strong
                className={
                  broadcastState.status.connected ? 'text-emerald-400' : 'text-slate-400'
                }
              >
                {broadcastState.status.connected
                  ? `Connected (${broadcastState.status.username})`
                  : 'Standby'}
              </strong>
            </span>
          </div>

          <form onSubmit={handleConnect} className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-sm">
                @
              </span>
              <input
                type="text"
                value={usernameInput.replace(/^@/, '')}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="your_tiktok_username"
                className="w-full pl-7 pr-3 py-2 bg-slate-900 border border-white/15 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#25F4EE]"
              />
            </div>
            {broadcastState.status.connected ? (
              <button
                type="button"
                onClick={handleDisconnect}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
              >
                Disconnect
              </button>
            ) : (
              <button
                type="submit"
                disabled={isConnecting || !usernameInput.trim()}
                className="px-4 py-2 rounded-lg bg-[#FE2C55] hover:bg-[#FE2C55]/90 disabled:opacity-50 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0"
              >
                {isConnecting ? 'Connecting...' : 'Connect to LIVE'}
              </button>
            )}
          </form>

          {broadcastState.status.error && (
            <p className="text-[11px] text-amber-300/90 leading-relaxed">
              Note: {broadcastState.status.error}
            </p>
          )}
        </div>

        {/* Section 3: Live Event Simulator (Instant Testing) */}
        <div className="bg-slate-950/60 border border-white/10 rounded-xl p-4 flex flex-col gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-200">
                02. Live Event Simulator (Test Gifts, Streaks & Explosive Growth)
              </h3>
              <p className="text-[11px] text-slate-400">
                Fire real-time events through the server stream to preview alerts and explosive digestion growth
              </p>
            </div>
            <input
              type="text"
              value={simHandle}
              onChange={(e) => setSimHandle(e.target.value)}
              placeholder="@test_viewer"
              className="px-2.5 py-1 bg-slate-900 border border-white/15 rounded-md text-xs text-emerald-300 font-mono w-40"
              title="Simulated Viewer Handle"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              onClick={() => handleSimulate('rose')}
              className="px-3 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-semibold transition-colors text-left"
            >
              <div>Rose (1c)</div>
              <div className="text-[10px] text-slate-400 font-normal">Sponsor Egg + Meal</div>
            </button>

            <button
              onClick={() => handleSimulate('doughnut')}
              className="px-3 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold transition-colors text-left"
            >
              <div>Doughnut (30c)</div>
              <div className="text-[10px] text-slate-400 font-normal">Feast + Growth Surge</div>
            </button>

            <button
              onClick={() => handleSimulate('evolution')}
              className="px-3 py-2 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-xs font-semibold transition-colors text-left"
            >
              <div>Hearts (150c)</div>
              <div className="text-[10px] text-slate-400 font-normal">DNA Surge + Rain</div>
            </button>

            <button
              onClick={() => handleSimulate('galaxy')}
              className="px-3 py-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-semibold transition-colors text-left"
            >
              <div>Galaxy (1000c)</div>
              <div className="text-[10px] text-slate-400 font-normal">Meteor + T-Rex Egg</div>
            </button>

            <button
              onClick={() => handleSimulate('follow')}
              className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-semibold transition-colors text-left"
            >
              <div>New Follower</div>
              <div className="text-[10px] text-slate-400 font-normal">Auto Egg Queue</div>
            </button>

            <button
              onClick={() => handleSimulate('likes', { likeCount: 250 })}
              className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-semibold transition-colors text-left"
            >
              <div>+250 Likes</div>
              <div className="text-[10px] text-slate-400 font-normal">Fill Community Goal</div>
            </button>

            <button
              onClick={() => handleSimulate('chat', { comment: '!feed' })}
              className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-semibold transition-colors text-left"
            >
              <div>Chat: !feed</div>
              <div className="text-[10px] text-slate-400 font-normal">Digest HQ Meal</div>
            </button>

            <button
              onClick={() => handleSimulate('chat', { comment: '!focus' })}
              className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs font-semibold transition-colors text-left"
            >
              <div>Chat: !focus</div>
              <div className="text-[10px] text-slate-400 font-normal">Camera Lock Dino</div>
            </button>
          </div>
        </div>

        {/* Section 4: TikFinity / Custom Webhook Endpoint */}
        <div className="bg-slate-950/60 border border-white/10 rounded-xl p-4 flex flex-col gap-2.5">
          <div className="flex items-center gap-2">
            <Webhook size={15} className="text-[#25F4EE]" />
            <h3 className="text-sm font-semibold text-slate-200">
              03. TikFinity / External Webhook Endpoint
            </h3>
          </div>
          <p className="text-[11px] text-slate-400">
            Point TikFinity, StreamElements, or any custom relay (HTTP POST) to this URL to forward events:
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 px-3 py-2 bg-slate-900 border border-white/10 rounded-lg text-xs font-mono text-slate-200 truncate">
              {webhookUrl}
            </code>
            <button
              onClick={copyWebhook}
              className="px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center gap-1.5 shrink-0"
            >
              {copiedWebhook ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
              <span>{copiedWebhook ? 'Copied' : 'Copy URL'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
