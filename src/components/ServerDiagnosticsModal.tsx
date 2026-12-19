import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Cpu,
  Download,
  FileText,
  HardDrive,
  Pause,
  Play,
  RefreshCw,
  Search,
  Server,
  Trash2,
  Users,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import { sysLogger } from '../lib/logger';
import {
  clearServerDiagnosticsViaWsOrHttp,
  fetchServerDiagnostics,
  getLiveControllerNetworkStats,
  toggleServerDiagnosticsViaWsOrHttp,
} from '../lib/viewerSync';

export interface ServerHealthSample {
  ts: number;
  isoTime: string;
  actualTickRateHz: number;
  targetTickRateHz: number;
  avgTickDurationMs: number;
  maxTickDurationMs: number;
  rssMB: number;
  heapUsedMB: number;
  heapTotalMB: number;
  dinosCount: number;
  aiMovingCount: number;
  eggsCount: number;
  treesCount: number;
  preyCount: number;
  fishesCount: number;
  footprintsCount?: number;
  trailsCount?: number;
  scentMarksCount?: number;
  wsClientsCount: number;
  sseClientsCount: number;
  activeControllersCount: number;
  upstreamKbps?: number;
  upstreamPerClientKbps?: number;
  upstreamPacketsPerSec?: number;
  charStreamKbps?: number;
  foodStreamKbps?: number;
  avgPacketBytes?: number;
  serverOnline: boolean;
  serverSleeping: boolean;
}

export interface ServerDiagnosticLogEntry {
  id: string;
  timestamp: number;
  isoTime: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  phase: string;
  message: string;
  stack?: string;
  extra?: Record<string, any>;
}

export interface ServerDiagnosticsData {
  ok: boolean;
  diagnosticsEnabled: boolean;
  serverOnline: boolean;
  serverSleeping: boolean;
  manuallyStoppedByHost: boolean;
  uptimeSeconds: number;
  serverTick: number;
  masterTickPhase: number;
  speedMultiplier: number;
  weather: string;
  season: string;
  generation: number;
  actualTickRateHz: number;
  targetTickRateHz: number;
  avgTickDurationMs: number;
  maxTickDurationMs: number;
  frameBudgetMs: number;
  lastTickMs: number;
  timeSinceLastTickMs: number;
  resetId: number;
  wsClientsCount: number;
  sseClientsCount: number;
  activeControllersCount: number;
  activeControllers: Array<{
    handle: string;
    displayHandle: string;
    slotIndex: number;
    possessedDinoId: string | null;
    lastSequence: number;
    lastHeartbeatMs?: number;
  }>;
  upstreamNetwork?: {
    upstreamKbps: number;
    upstreamPerClientKbps: number;
    upstreamPacketsPerSec: number;
    charStreamKbps: number;
    foodStreamKbps: number;
    avgPacketBytes: number;
    totalUpstreamMB: number;
  };
  dinosCount: number;
  aiMovingCount: number;
  liveControlledCount: number;
  incubatingEggDinosCount: number;
  eggsCount: number;
  treesCount: number;
  preyCount: number;
  fishesCount: number;
  crittersCount: number;
  nestsCount: number;
  footprintsCount?: number;
  trailsCount?: number;
  scentMarksCount?: number;
  memoryMB: {
    rss: number;
    heapUsed: number;
    heapTotal: number;
  };
  logSummary: {
    totalEntries: number;
    warnCount: number;
    errorCount: number;
  };
  healthHistory: ServerHealthSample[];
  diagnosticsLog: ServerDiagnosticLogEntry[];
  rawLogFileTail?: string;
}

interface ServerDiagnosticsModalProps {
  isOpen: boolean;
  onClose: () => void;
  diagnosticsEnabled: boolean;
  onToggleDiagnosticsEnabled: (nextEnabled: boolean) => void;
  onDiagnosticsDataUpdate?: (data: ServerDiagnosticsData) => void;
}

type LogSeverityFilter = 'ALL' | 'ISSUES' | 'WARN' | 'ERROR' | 'INFO';

export const ServerDiagnosticsModal: React.FC<ServerDiagnosticsModalProps> = ({
  isOpen,
  onClose,
  diagnosticsEnabled,
  onToggleDiagnosticsEnabled,
  onDiagnosticsDataUpdate,
}) => {
  const [diagData, setDiagData] = useState<ServerDiagnosticsData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [copiedReport, setCopiedReport] = useState<boolean>(false);
  const [exportedSuccess, setExportedSuccess] = useState<boolean>(false);
  const [severityFilter, setSeverityFilter] = useState<LogSeverityFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [expandedLogIds, setExpandedLogIds] = useState<Set<string>>(new Set());

  const onToggleDiagnosticsEnabledRef = React.useRef(onToggleDiagnosticsEnabled);
  onToggleDiagnosticsEnabledRef.current = onToggleDiagnosticsEnabled;
  const onDiagnosticsDataUpdateRef = React.useRef(onDiagnosticsDataUpdate);
  onDiagnosticsDataUpdateRef.current = onDiagnosticsDataUpdate;

  const fetchDiagnostics = useCallback(
    async (includeLogFile = false) => {
      try {
        const data: ServerDiagnosticsData | null = await fetchServerDiagnostics(includeLogFile);
        if (!data) return null;
        setDiagData(data);
        if (typeof data.diagnosticsEnabled === 'boolean' && data.diagnosticsEnabled !== diagnosticsEnabled) {
          onToggleDiagnosticsEnabledRef.current(data.diagnosticsEnabled);
        }
        onDiagnosticsDataUpdateRef.current?.(data);
        return data;
      } catch {
        return null;
      }
    },
    [diagnosticsEnabled]
  );

  useEffect(() => {
    if (!isOpen) return;
    setIsLoading(true);
    fetchDiagnostics(false).finally(() => setIsLoading(false));

    if (!diagnosticsEnabled) return;
    const interval = setInterval(() => {
      fetchDiagnostics(false);
    }, 2000);
    return () => clearInterval(interval);
  }, [isOpen, diagnosticsEnabled, fetchDiagnostics]);

  const handleToggleCapture = async () => {
    const nextEnabled = !diagnosticsEnabled;
    onToggleDiagnosticsEnabled(nextEnabled);
    try {
      const res = await toggleServerDiagnosticsViaWsOrHttp(nextEnabled);
      if (res) {
        await fetchDiagnostics(false);
      }
    } catch {
      // ignore network error
    }
  };

  const handleClearDiagnostics = async () => {
    try {
      const res = await clearServerDiagnosticsViaWsOrHttp();
      if (res) {
        await fetchDiagnostics(false);
      }
    } catch {
      // ignore
    }
  };

  const buildComprehensiveDiagnosticsReport = async () => {
    const freshServerData = (await fetchDiagnostics(true)) || diagData;
    const clientNetStats = getLiveControllerNetworkStats();
    const clientLogs = typeof sysLogger.getLogs === 'function' ? sysLogger.getLogs().slice(0, 200) : [];

    return {
      reportType: 'CRATER_SERVER_DIAGNOSTICS_AND_LOGS_REPORT',
      generatedAtIso: new Date().toISOString(),
      generatedAtMs: Date.now(),
      diagnosticsCaptureEnabled: diagnosticsEnabled,
      serverHealthSummary: freshServerData
        ? {
            serverOnline: freshServerData.serverOnline,
            serverSleeping: freshServerData.serverSleeping,
            manuallyStoppedByHost: freshServerData.manuallyStoppedByHost,
            uptimeSeconds: freshServerData.uptimeSeconds,
            serverTick: freshServerData.serverTick,
            masterTickPhase: freshServerData.masterTickPhase,
            actualTickRateHz: freshServerData.actualTickRateHz,
            targetTickRateHz: freshServerData.targetTickRateHz,
            avgTickDurationMs: freshServerData.avgTickDurationMs,
            maxTickDurationMs: freshServerData.maxTickDurationMs,
            frameBudgetMs: freshServerData.frameBudgetMs,
            timeSinceLastTickMs: freshServerData.timeSinceLastTickMs,
            speedMultiplier: freshServerData.speedMultiplier,
            weather: freshServerData.weather,
            season: freshServerData.season,
            generation: freshServerData.generation,
            memoryMB: freshServerData.memoryMB,
            upstreamNetwork: freshServerData.upstreamNetwork,
            connections: {
              wsClientsCount: freshServerData.wsClientsCount,
              sseClientsCount: freshServerData.sseClientsCount,
              activeControllersCount: freshServerData.activeControllersCount,
              activeControllers: freshServerData.activeControllers,
            },
            entities: {
              dinosCount: freshServerData.dinosCount,
              aiMovingCount: freshServerData.aiMovingCount,
              liveControlledCount: freshServerData.liveControlledCount,
              incubatingEggDinosCount: freshServerData.incubatingEggDinosCount,
              eggsCount: freshServerData.eggsCount,
              treesCount: freshServerData.treesCount,
              preyCount: freshServerData.preyCount,
              fishesCount: freshServerData.fishesCount,
              crittersCount: freshServerData.crittersCount,
              nestsCount: freshServerData.nestsCount,
              footprintsCount: freshServerData.footprintsCount ?? 0,
              trailsCount: freshServerData.trailsCount ?? 0,
              scentMarksCount: freshServerData.scentMarksCount ?? 0,
            },
            logSummary: freshServerData.logSummary,
          }
        : null,
      clientNetworkStats: clientNetStats,
      tickrateAndHealthHistory: freshServerData?.healthHistory || [],
      serverDiagnosticsLog: freshServerData?.diagnosticsLog || [],
      serverDiagnosticsLogFileTail: freshServerData?.rawLogFileTail || '',
      clientSystemLogs: clientLogs,
    };
  };

  const handleExportReport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const report = await buildComprehensiveDiagnosticsReport();
      const jsonStr = JSON.stringify(report, null, 2);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `server_diagnostics_report_${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setExportedSuccess(true);
      setTimeout(() => setExportedSuccess(false), 3000);
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyReport = async () => {
    try {
      const report = await buildComprehensiveDiagnosticsReport();
      const jsonStr = JSON.stringify(report, null, 2);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(jsonStr);
        setCopiedReport(true);
        setTimeout(() => setCopiedReport(false), 2500);
      }
    } catch {
      // ignore clipboard errors
    }
  };

  const toggleExpandLog = (id: string) => {
    setExpandedLogIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredLogs = useMemo(() => {
    const raw = diagData?.diagnosticsLog || [];
    const q = searchQuery.trim().toLowerCase();
    return raw.filter((entry) => {
      if (severityFilter === 'ISSUES' && entry.level !== 'WARN' && entry.level !== 'ERROR') {
        return false;
      }
      if (severityFilter === 'WARN' && entry.level !== 'WARN') return false;
      if (severityFilter === 'ERROR' && entry.level !== 'ERROR') return false;
      if (severityFilter === 'INFO' && entry.level !== 'INFO') return false;
      if (q) {
        const hay = `${entry.phase} ${entry.message} ${entry.level} ${entry.extra ? JSON.stringify(entry.extra) : ''}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [diagData?.diagnosticsLog, severityFilter, searchQuery]);

  const formatUptime = (sec: number) => {
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (hrs > 0) return `${hrs}h ${mins}m ${s}s`;
    if (mins > 0) return `${mins}m ${s}s`;
    return `${s}s`;
  };

  if (!isOpen) return null;

  const actualHz = diagData?.actualTickRateHz ?? 0;
  const targetHz = diagData?.targetTickRateHz ?? 60;
  const avgTickMs = diagData?.avgTickDurationMs ?? 0;
  const maxTickMs = diagData?.maxTickDurationMs ?? 0;
  const budgetMs = diagData?.frameBudgetMs ?? 16.67;
  const budgetPct = Math.min(100, Math.round((avgTickMs / budgetMs) * 100));
  const peakBudgetPct = Math.min(100, Math.round((maxTickMs / budgetMs) * 100));

  const rssMB = diagData?.memoryMB?.rss ?? 0;
  const heapUsedMB = diagData?.memoryMB?.heapUsed ?? 0;
  const heapTotalMB = Math.max(1, diagData?.memoryMB?.heapTotal ?? 1);
  const heapPct = Math.min(100, Math.round((heapUsedMB / heapTotalMB) * 100));

  const warnCount = diagData?.logSummary?.warnCount ?? 0;
  const errorCount = diagData?.logSummary?.errorCount ?? 0;
  const totalLogCount = diagData?.logSummary?.totalEntries ?? (diagData?.diagnosticsLog?.length || 0);

  const isHealthyHz =
    diagData?.serverOnline && !diagData?.serverSleeping && actualHz >= 50 && maxTickMs <= 25;
  const isDegradedHz =
    diagData?.serverOnline && !diagData?.serverSleeping && ((actualHz > 0 && actualHz < 50) || maxTickMs > 25);

  const history = diagData?.healthHistory || [];
  const chartW = 540;
  const chartH = 116;

  // Build SVG path for Tickrate (0 - 65 Hz scale)
  const buildHzPolyline = () => {
    if (history.length === 0) return '';
    const maxSamples = Math.max(2, history.length);
    return history
      .map((s, idx) => {
        const x = (idx / (maxSamples - 1)) * chartW;
        const clampedHz = Math.max(0, Math.min(65, s.actualTickRateHz || 0));
        const y = chartH - (clampedHz / 65) * (chartH - 16) - 8;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  // Build SVG path for Peak Tick Duration (0 - 25 ms scale)
  const buildMsPolyline = () => {
    if (history.length === 0) return '';
    const maxSamples = Math.max(2, history.length);
    return history
      .map((s, idx) => {
        const x = (idx / (maxSamples - 1)) * chartW;
        const clampedMs = Math.max(0, Math.min(25, s.maxTickDurationMs || 0));
        const y = chartH - (clampedMs / 25) * (chartH - 16) - 8;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const upstreamKbps = diagData?.upstreamNetwork?.upstreamKbps ?? 0;
  const upstreamPerClientKbps = diagData?.upstreamNetwork?.upstreamPerClientKbps ?? 0;
  const upstreamPacketsPerSec = diagData?.upstreamNetwork?.upstreamPacketsPerSec ?? 0;
  const charStreamKbps = diagData?.upstreamNetwork?.charStreamKbps ?? 0;
  const foodStreamKbps = diagData?.upstreamNetwork?.foodStreamKbps ?? 0;
  const avgPacketBytes = diagData?.upstreamNetwork?.avgPacketBytes ?? 0;
  const totalUpstreamMB = diagData?.upstreamNetwork?.totalUpstreamMB ?? 0;

  let maxChartUpstreamKbps = 60;
  for (const s of history) {
    if ((s.upstreamKbps || 0) > maxChartUpstreamKbps) {
      maxChartUpstreamKbps = Math.ceil((s.upstreamKbps || 0) * 1.15);
    }
  }

  // Build SVG path for Upstream Rate to Clients (0 - maxChartUpstreamKbps scale)
  const buildUpstreamPolyline = () => {
    if (history.length === 0) return '';
    const maxSamples = Math.max(2, history.length);
    return history
      .map((s, idx) => {
        const x = (idx / (maxSamples - 1)) * chartW;
        const clampedKbps = Math.max(0, Math.min(maxChartUpstreamKbps, s.upstreamKbps || 0));
        const y = chartH - (clampedKbps / Math.max(1, maxChartUpstreamKbps)) * (chartH - 16) - 8;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const hzPoints = buildHzPolyline();
  const msPoints = buildMsPolyline();
  const upstreamPoints = buildUpstreamPolyline();
  const target60Y = chartH - (60 / 65) * (chartH - 16) - 8;

  return (
    <div
      className="fixed inset-0 z-[350] bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-2.5 sm:p-4 pointer-events-auto select-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] bg-slate-950 border border-slate-800 rounded-xl shadow-2xl flex flex-col overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-4 py-3 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center text-cyan-400">
              <Activity size={17} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold tracking-tight text-white">
                  Server Health &amp; Diagnostics Telemetry
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase border ${
                    !diagData?.serverOnline
                      ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                      : diagData?.serverSleeping
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        : isHealthyHz
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      !diagData?.serverOnline
                        ? 'bg-rose-400'
                        : diagData?.serverSleeping
                          ? 'bg-amber-400'
                          : isHealthyHz
                            ? 'bg-emerald-400'
                            : 'bg-amber-400'
                    }`}
                  />
                  {!diagData?.serverOnline
                    ? 'Server Offline'
                    : diagData?.serverSleeping
                      ? 'Sleep Mode (Idle)'
                      : isHealthyHz
                        ? '60Hz Nominal'
                        : isDegradedHz
                          ? 'Tickrate Degraded'
                          : 'Online'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                Tick #{diagData?.serverTick?.toLocaleString() ?? 0} · Phase {diagData?.masterTickPhase ?? 0} · Uptime{' '}
                {formatUptime(diagData?.uptimeSeconds ?? 0)} · Speed {diagData?.speedMultiplier ?? 1}x
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Capture Toggle Button */}
            <button
              onClick={handleToggleCapture}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 border transition-colors ${
                diagnosticsEnabled
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
              title="Enable or pause 1Hz live server health telemetry capture"
            >
              {diagnosticsEnabled ? <Pause size={13} /> : <Play size={13} />}
              <span>{diagnosticsEnabled ? 'Capture Active (1Hz)' : 'Resume Capture'}</span>
            </button>

            {/* Copy Report JSON */}
            <button
              onClick={handleCopyReport}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 transition-colors"
              title="Copy full diagnostics JSON report to clipboard"
            >
              {copiedReport ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
              <span>{copiedReport ? 'Copied' : 'Copy JSON'}</span>
            </button>

            {/* Export Diagnostics & Server Logs Button */}
            <button
              onClick={handleExportReport}
              disabled={isExporting}
              className="px-3 py-1.5 rounded-lg text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950 flex items-center gap-1.5 transition-colors shadow-sm"
              title="Download full server logs, tickrate telemetry history, and diagnostics report (.json)"
            >
              {exportedSuccess ? <Check size={14} /> : <Download size={14} />}
              <span>
                {isExporting
                  ? 'Exporting...'
                  : exportedSuccess
                    ? 'Report Downloaded'
                    : 'Export Diagnostics Report'}
              </span>
            </button>

            <button
              onClick={onClose}
              className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-slate-400 hover:text-white transition-colors"
              aria-label="Close Server Diagnostics"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 flex flex-col gap-3.5 custom-scrollbar">
          {/* Top 5 KPI Metric Cards */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            {/* 1. Tickrate Card */}
            <div className="p-3 bg-slate-900/75 border border-slate-800 rounded-lg flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Cpu size={13} className="text-cyan-400" /> Server Tickrate
                </span>
                <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                  Target {targetHz} Hz
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold font-mono tabular-nums text-white">
                  {actualHz.toFixed(1)} <span className="text-xs font-normal text-slate-400">Hz</span>
                </span>
                <span
                  className={`text-[11px] font-mono font-semibold tabular-nums ${
                    diagData?.serverSleeping
                      ? 'text-amber-400'
                      : actualHz >= 55
                        ? 'text-emerald-400'
                        : actualHz >= 40
                          ? 'text-amber-400'
                          : 'text-rose-400'
                  }`}
                >
                  {Math.min(100, Math.round((actualHz / Math.max(1, targetHz)) * 100))}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    actualHz >= 55 ? 'bg-emerald-400' : actualHz >= 40 ? 'bg-amber-400' : 'bg-rose-500'
                  }`}
                  style={{ width: `${Math.min(100, Math.round((actualHz / 60) * 100))}%` }}
                />
              </div>
            </div>

            {/* 2. Frame Budget / Tick Execution Duration */}
            <div className="p-3 bg-slate-900/75 border border-slate-800 rounded-lg flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Clock size={13} className="text-emerald-400" /> Tick Frame Budget
                </span>
                <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                  16.67 ms max
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold font-mono tabular-nums text-white">
                  {avgTickMs.toFixed(2)} <span className="text-xs font-normal text-slate-400">ms</span>
                </span>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  Peak{' '}
                  <strong className={maxTickMs > 16.67 ? 'text-amber-400' : 'text-emerald-400'}>
                    {maxTickMs.toFixed(1)}ms
                  </strong>
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden flex">
                <div
                  className="h-full bg-emerald-400 transition-all duration-300"
                  style={{ width: `${budgetPct}%` }}
                  title={`Avg tick execution: ${budgetPct}% of 16.67ms budget`}
                />
                {peakBudgetPct > budgetPct && (
                  <div
                    className="h-full bg-amber-400/70 transition-all duration-300"
                    style={{ width: `${Math.max(0, peakBudgetPct - budgetPct)}%` }}
                    title={`Peak tick spike: ${peakBudgetPct}% of 16.67ms budget`}
                  />
                )}
              </div>
            </div>

            {/* 3. Server Upstream Rate (To Clients) */}
            <div className="p-3 bg-slate-900/75 border border-slate-800 rounded-lg flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Wifi size={13} className="text-emerald-400" /> Upstream To Clients
                </span>
                <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                  {upstreamPacketsPerSec.toFixed(0)} pkt/s
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold font-mono tabular-nums text-emerald-300">
                  {upstreamKbps.toFixed(1)} <span className="text-xs font-normal text-slate-400">KB/s</span>
                </span>
                <span className="text-[11px] font-mono text-cyan-300 tabular-nums">
                  {upstreamPerClientKbps.toFixed(1)} KB/s/cli
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden flex">
                <div
                  className="h-full bg-emerald-400 transition-all duration-300"
                  style={{
                    width: `${Math.min(100, (charStreamKbps / Math.max(1, upstreamKbps || 1)) * 100)}%`,
                  }}
                  title={`Character Stream (20Hz): ${charStreamKbps.toFixed(1)} KB/s`}
                />
                <div
                  className="h-full bg-cyan-400 transition-all duration-300"
                  style={{
                    width: `${Math.min(100, (foodStreamKbps / Math.max(1, upstreamKbps || 1)) * 100)}%`,
                  }}
                  title={`Food & World Stream (2.5Hz): ${foodStreamKbps.toFixed(1)} KB/s`}
                />
              </div>
            </div>

            {/* 4. Node.js Memory & Heap */}
            <div className="p-3 bg-slate-900/75 border border-slate-800 rounded-lg flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <HardDrive size={13} className="text-purple-400" /> Server Memory
                </span>
                <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                  RSS {rssMB.toFixed(0)} MB
                </span>
              </div>
              <div className="flex items-baseline justify-between">
                <span className="text-2xl font-bold font-mono tabular-nums text-white">
                  {heapUsedMB.toFixed(1)} <span className="text-xs font-normal text-slate-400">MB</span>
                </span>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  / {heapTotalMB.toFixed(0)} MB ({heapPct}%)
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-300 ${
                    heapPct > 85 ? 'bg-rose-500' : heapPct > 70 ? 'bg-amber-400' : 'bg-purple-400'
                  }`}
                  style={{ width: `${heapPct}%` }}
                />
              </div>
            </div>

            {/* 5. Network & Log Alerts Summary */}
            <div className="p-3 bg-slate-900/75 border border-slate-800 rounded-lg flex flex-col justify-between gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                  <Wifi size={13} className="text-amber-400" /> Clients &amp; Alerts
                </span>
                <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                  {diagData?.wsClientsCount ?? 0} WS · {diagData?.activeControllersCount ?? 0} Ctrl
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded text-xs font-mono font-bold tabular-nums bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    {warnCount} WARN
                  </span>
                  <span className="px-2 py-0.5 rounded text-xs font-mono font-bold tabular-nums bg-rose-500/15 text-rose-300 border border-rose-500/30">
                    {errorCount} ERR
                  </span>
                </div>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {totalLogCount} logs
                </span>
              </div>
              <div className="text-[10.5px] font-mono text-slate-400 tabular-nums truncate">
                AI Moving: <strong className="text-emerald-300">{diagData?.aiMovingCount ?? 0}</strong> /{' '}
                {diagData?.dinosCount ?? 0} Dinos
              </div>
            </div>
          </div>

          {/* Visual Graphic UI: Real-Time Tickrate (Hz), Frame Budget (ms) & Upstream KB/s Timeline + Entity Health */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {/* Left 2 Columns: Live SVG Tickrate, Frame Duration & Upstream Chart */}
            <div className="lg:col-span-2 p-3.5 bg-slate-900/75 border border-slate-800 rounded-lg flex flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-white">
                    Real-Time Tickrate, Peak Frame Duration &amp; Client Upstream (Last 90s)
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums">
                  <span className="flex items-center gap-1.5 text-cyan-300">
                    <span className="w-2.5 h-0.5 bg-cyan-400 inline-block" /> Tickrate ({actualHz.toFixed(1)} Hz)
                  </span>
                  <span className="flex items-center gap-1.5 text-amber-300">
                    <span className="w-2.5 h-0.5 bg-amber-400 inline-block" /> Peak Tick ({maxTickMs.toFixed(1)} ms)
                  </span>
                  <span className="flex items-center gap-1.5 text-purple-300">
                    <span className="w-2.5 h-0.5 bg-purple-400 inline-block" /> Upstream ({upstreamKbps.toFixed(1)} KB/s)
                  </span>
                  <span className="flex items-center gap-1.5 text-emerald-400/80">
                    <span className="w-2.5 h-0.5 border-b border-dashed border-emerald-400 inline-block" /> 60Hz Target
                  </span>
                </div>
              </div>

              <div className="relative w-full h-[124px] bg-slate-950/90 border border-slate-800/90 rounded-lg overflow-hidden">
                {history.length < 2 ? (
                  <div className="w-full h-full flex items-center justify-center text-xs text-slate-400 font-mono">
                    {isLoading
                      ? 'Sampling live server tickrate telemetry...'
                      : 'Collecting 1Hz tickrate samples...'}
                  </div>
                ) : (
                  <svg
                    viewBox={`0 0 ${chartW} ${chartH}`}
                    preserveAspectRatio="none"
                    className="w-full h-full block"
                  >
                    {/* Horizontal reference grid lines */}
                    <line
                      x1={0}
                      y1={target60Y}
                      x2={chartW}
                      y2={target60Y}
                      stroke="rgba(52, 211, 153, 0.35)"
                      strokeDasharray="4 4"
                      strokeWidth="1"
                    />
                    <line
                      x1={0}
                      y1={chartH / 2}
                      x2={chartW}
                      y2={chartH / 2}
                      stroke="rgba(148, 163, 184, 0.12)"
                      strokeWidth="1"
                    />
                    {/* Upstream KB/s polyline (Purple) */}
                    {upstreamPoints && (
                      <polyline
                        fill="none"
                        stroke="#c084fc"
                        strokeWidth="1.5"
                        strokeOpacity="0.85"
                        points={upstreamPoints}
                      />
                    )}
                    {/* Peak tick duration polyline (Amber) */}
                    {msPoints && (
                      <polyline
                        fill="none"
                        stroke="#fbbf24"
                        strokeWidth="1.6"
                        strokeOpacity="0.85"
                        points={msPoints}
                      />
                    )}
                    {/* Actual tickrate polyline (Cyan) */}
                    {hzPoints && (
                      <polyline
                        fill="none"
                        stroke="#22d3ee"
                        strokeWidth="2.2"
                        points={hzPoints}
                      />
                    )}
                  </svg>
                )}
                <div className="absolute top-1.5 left-2 text-[10px] font-mono text-emerald-400/80 tabular-nums pointer-events-none">
                  60 Hz · Max Out {maxChartUpstreamKbps} KB/s
                </div>
                <div className="absolute bottom-1.5 left-2 text-[10px] font-mono text-slate-500 tabular-nums pointer-events-none">
                  0 Hz / 0 ms
                </div>
                <div className="absolute top-1.5 right-2 text-[10px] font-mono text-slate-400 tabular-nums pointer-events-none">
                  {history.length}s window
                </div>
              </div>
            </div>

            {/* Right Column: World Entities, Upstream Breakdown & Active Live Controllers */}
            <div className="p-3.5 bg-slate-900/75 border border-slate-800 rounded-lg flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <span className="text-xs font-bold text-white flex items-center gap-1.5">
                  <Server size={13} className="text-cyan-400" /> Simulation &amp; Upstream
                </span>
                <span className="text-[10.5px] font-mono text-slate-400 tabular-nums">
                  Gen {diagData?.generation ?? 1} · {diagData?.weather ?? 'CLEAR'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs font-mono tabular-nums">
                <div className="flex justify-between items-center text-slate-300">
                  <span className="text-slate-400">Char Stream:</span>
                  <strong className="text-emerald-400">{charStreamKbps.toFixed(1)} KB/s</strong>
                </div>
                <div className="flex justify-between items-center text-slate-300">
                  <span className="text-slate-400">Food Stream:</span>
                  <strong className="text-cyan-300">{foodStreamKbps.toFixed(1)} KB/s</strong>
                </div>
                <div className="flex justify-between items-center text-slate-300">
                  <span className="text-slate-400">Avg Packet:</span>
                  <strong className="text-white">{avgPacketBytes} B</strong>
                </div>
                <div className="flex justify-between items-center text-slate-300">
                  <span className="text-slate-400">Total Sent:</span>
                  <strong className="text-purple-300">{totalUpstreamMB.toFixed(2)} MB</strong>
                </div>
                <div className="flex justify-between items-center text-slate-300">
                  <span className="text-slate-400">Dinosaurs:</span>
                  <strong className="text-white">
                    {diagData?.aiMovingCount ?? 0}/{diagData?.dinosCount ?? 0}
                  </strong>
                </div>
                <div className="flex justify-between items-center text-slate-300">
                  <span className="text-slate-400">Flora / Cap:</span>
                  <strong className="text-slate-200">{diagData?.treesCount ?? 0}/2600</strong>
                </div>
                <div className="flex justify-between items-center text-slate-300">
                  <span className="text-slate-400">Footprints:</span>
                  <strong className="text-slate-200">{diagData?.footprintsCount ?? 0}/45</strong>
                </div>
                <div className="flex justify-between items-center text-slate-300">
                  <span className="text-slate-400">Trails/Scent:</span>
                  <strong className="text-slate-200">
                    {diagData?.trailsCount ?? 0}/{diagData?.scentMarksCount ?? 0}
                  </strong>
                </div>
              </div>

              {/* Active Controllers Mini Roster */}
              <div className="pt-2 border-t border-slate-800 flex flex-col gap-1">
                <div className="flex items-center justify-between text-[10.5px] text-slate-400 font-semibold">
                  <span className="flex items-center gap-1">
                    <Users size={11} className="text-cyan-400" /> Active Live Controllers
                  </span>
                  <span className="font-mono tabular-nums">
                    {diagData?.activeControllersCount ?? 0} / 20
                  </span>
                </div>
                {Array.isArray(diagData?.activeControllers) && diagData.activeControllers.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {diagData.activeControllers.map((c) => (
                      <span
                        key={c.handle}
                        className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10.5px] font-mono text-cyan-300 tabular-nums"
                      >
                        {c.displayHandle || c.handle} (seq #{c.lastSequence || 0})
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-[11px] text-slate-500 font-mono">
                    No active live controllers connected
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Server Diagnostics Warnings & Errors Log Viewer */}
          <div className="bg-slate-900/75 border border-slate-800 rounded-lg flex flex-col overflow-hidden">
            {/* Log Filter Bar */}
            <div className="p-3 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-xs font-bold text-white flex items-center gap-1.5 mr-1">
                  <FileText size={14} className="text-amber-400" /> Server Diagnostic Logs
                </span>
                {(
                  [
                    { id: 'ALL', label: `All (${totalLogCount})` },
                    { id: 'ISSUES', label: `Warnings & Errors (${warnCount + errorCount})` },
                    { id: 'WARN', label: `Warnings (${warnCount})` },
                    { id: 'ERROR', label: `Errors (${errorCount})` },
                    { id: 'INFO', label: 'Info' },
                  ] as Array<{ id: LogSeverityFilter; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setSeverityFilter(tab.id)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors border ${
                      severityFilter === tab.id
                        ? 'bg-slate-800 text-white border-slate-600'
                        : 'bg-transparent text-slate-400 border-transparent hover:text-slate-200 hover:bg-slate-800/50'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search
                    size={12}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter phase or message..."
                    className="pl-7 pr-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500 w-44 sm:w-56"
                  />
                </div>
                <button
                  onClick={() => fetchDiagnostics(false)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white transition-colors"
                  title="Refresh server logs now"
                >
                  <RefreshCw size={13} />
                </button>
                <button
                  onClick={handleClearDiagnostics}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/40 text-slate-400 hover:text-rose-300 transition-colors"
                  title="Clear diagnostic ring buffer"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>

            {/* Log Entries List */}
            <div className="max-h-[300px] overflow-y-auto divide-y divide-slate-800/80 font-mono text-xs">
              {filteredLogs.length === 0 ? (
                <div className="p-8 text-center text-slate-400 flex flex-col items-center gap-2">
                  <CheckCircle2 size={20} className="text-emerald-400" />
                  <span>
                    {severityFilter === 'ISSUES' || severityFilter === 'ERROR' || severityFilter === 'WARN'
                      ? 'No server warnings or errors recorded in this filter.'
                      : 'No matching diagnostic log entries found.'}
                  </span>
                </div>
              ) : (
                filteredLogs.map((entry) => {
                  const isExpanded = expandedLogIds.has(entry.id);
                  const hasDetails = Boolean(entry.stack || (entry.extra && Object.keys(entry.extra).length > 0));
                  const timeStr = entry.isoTime
                    ? entry.isoTime.split('T')[1]?.replace('Z', '') || entry.isoTime
                    : new Date(entry.timestamp).toLocaleTimeString();

                  return (
                    <div
                      key={entry.id}
                      onClick={() => hasDetails && toggleExpandLog(entry.id)}
                      className={`p-2.5 transition-colors ${
                        hasDetails ? 'cursor-pointer' : ''
                      } ${
                        entry.level === 'ERROR'
                          ? 'bg-rose-950/25 hover:bg-rose-950/40'
                          : entry.level === 'WARN'
                            ? 'bg-amber-950/20 hover:bg-amber-950/35'
                            : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap min-w-0">
                          {/* Level Badge */}
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 border ${
                              entry.level === 'ERROR'
                                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                : entry.level === 'WARN'
                                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                  : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}
                          >
                            {entry.level === 'ERROR' ? (
                              <XCircle size={10} />
                            ) : entry.level === 'WARN' ? (
                              <AlertTriangle size={10} />
                            ) : (
                              <CheckCircle2 size={10} className="text-cyan-400" />
                            )}
                            {entry.level}
                          </span>

                          {/* Timestamp */}
                          <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                            {timeStr}
                          </span>

                          {/* Phase Tag */}
                          <span className="px-1.5 py-0.5 rounded bg-slate-800/90 text-cyan-300 text-[10.5px] font-semibold shrink-0">
                            {entry.phase}
                          </span>

                          {/* Message */}
                          <span className="text-slate-100 break-words leading-snug">
                            {entry.message}
                          </span>
                        </div>

                        {hasDetails && (
                          <span className="text-[10px] text-slate-400 hover:text-white shrink-0 px-1.5 py-0.5 rounded bg-slate-800/70">
                            {isExpanded ? 'Hide Details' : 'Details'}
                          </span>
                        )}
                      </div>

                      {isExpanded && hasDetails && (
                        <div className="mt-2 p-2.5 rounded bg-slate-950 border border-slate-800 text-[11px] text-slate-300 overflow-x-auto flex flex-col gap-1.5">
                          {entry.extra && (
                            <div>
                              <span className="text-slate-400 font-semibold">Context Payload: </span>
                              <pre className="mt-1 text-cyan-300 whitespace-pre-wrap break-all">
                                {JSON.stringify(entry.extra, null, 2)}
                              </pre>
                            </div>
                          )}
                          {entry.stack && (
                            <div>
                              <span className="text-rose-400 font-semibold">Stack Trace: </span>
                              <pre className="mt-1 text-rose-300/90 whitespace-pre-wrap break-all">
                                {entry.stack}
                              </pre>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
