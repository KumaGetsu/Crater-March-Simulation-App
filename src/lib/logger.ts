export type LogEvent = {
    timestamp: string;
    type: 'EVENT' | 'ERROR' | 'WARNING' | 'TICK' | 'PERFORMANCE' | 'MODEL' | 'VALIDATION' | 'WEBGL' | 'OVERLAY' | 'VIEWER' | 'TILES' | 'RECOVERY' | 'ECOSYSTEM' | 'ACTION' | 'FATAL';
    message: string;
    data?: any;
};

export interface FatalCrashReport {
    id: string;
    timestamp: string;
    phase: string;
    message: string;
    stack?: string;
    diagnostics?: Record<string, any>;
    recentLogs: LogEvent[];
}

type FatalCrashListener = (report: FatalCrashReport) => void;

class Logger {
    logs: LogEvent[] = [];
    maxLogs = 800;
    fatalReport: FatalCrashReport | null = null;
    lastEntitySnapshot: Record<string, any> = {};
    clientContextSnapshot: Record<string, any> = {};
    private fatalListeners: Set<FatalCrashListener> = new Set();
    private _inConsoleHook = false;

    getLogs(): LogEvent[] {
        return [...this.logs].reverse();
    }

    getWarningsAndErrors(): LogEvent[] {
        return this.logs.filter((l) => l.type === 'WARNING' || l.type === 'ERROR' || l.type === 'FATAL');
    }

    updateClientContext(patch: Record<string, any>) {
        this.clientContextSnapshot = {
            ...this.clientContextSnapshot,
            ...patch,
            updatedAt: new Date().toISOString(),
        };
    }

    onFatalCrash(listener: FatalCrashListener): () => void {
        this.fatalListeners.add(listener);
        if (this.fatalReport) {
            listener(this.fatalReport);
        }
        return () => {
            this.fatalListeners.delete(listener);
        };
    }

    clearFatalCrash() {
        this.fatalReport = null;
    }

    getMemorySnapshot(): Record<string, any> {
        try {
            const perf = (typeof performance !== 'undefined' ? (performance as any) : null);
            if (perf && perf.memory) {
                return {
                    usedJSHeapMB: Math.round((perf.memory.usedJSHeapSize / (1024 * 1024)) * 10) / 10,
                    totalJSHeapMB: Math.round((perf.memory.totalJSHeapSize / (1024 * 1024)) * 10) / 10,
                    heapLimitMB: Math.round((perf.memory.jsHeapSizeLimit / (1024 * 1024)) * 10) / 10,
                };
            }
        } catch {
            // ignore
        }
        return {};
    }

    logMemoryTelemetry(state: any, extra?: Record<string, any>) {
        if (!state) return;
        const mem = this.getMemorySnapshot();
        const entityCounts = {
            dinos: state.dinos?.length || 0,
            deceasedDinos: state.deceasedDinos?.length || 0,
            trees: state.trees?.length || 0,
            rocks: state.rocks?.length || 0,
            prey: state.prey?.length || 0,
            fishes: state.fishes?.length || 0,
            critters: state.critters?.length || 0,
            eggs: state.eggs?.length || 0,
            nests: state.nests?.length || 0,
            footprints: state.footprints?.length || 0,
            trails: state.trails?.length || 0,
            scentMarks: state.scentMarks?.length || 0,
            vocals: state.vocals?.length || 0,
            combatTexts: state.combatTexts?.length || 0,
            logs: state.logs?.length || 0,
        };
        const threeJsStats = state._threeMemoryStats || {};
        const snapshot = {
            ...mem,
            entityCounts,
            threeJsStats,
            ...(extra || {}),
        };
        this.lastEntitySnapshot = snapshot;
        this.log(
            'PERFORMANCE',
            `[MEMORY_TELEMETRY] Heap=${mem.usedJSHeapMB ?? 'n/a'}MB/${mem.totalJSHeapMB ?? 'n/a'}MB | Dinos=${entityCounts.dinos} Trees=${entityCounts.trees} Rocks=${entityCounts.rocks} Prey=${entityCounts.prey} Fish=${entityCounts.fishes} 3DModels=${threeJsStats.dinoModels ?? 0}`,
            snapshot
        );
    }

    reportFatalError(phase: string, err: unknown, extraDiagnostics?: Record<string, any>): FatalCrashReport {
        const errObj = err instanceof Error ? err : new Error(typeof err === 'string' ? err : JSON.stringify(err));
        const message = errObj.message || String(err);
        const stack = errObj.stack || new Error(message).stack;

        const diagnostics = {
            ...this.getMemorySnapshot(),
            lastEntitySnapshot: this.lastEntitySnapshot,
            clientContextSnapshot: this.clientContextSnapshot,
            ...(extraDiagnostics || {}),
        };

        this.log('FATAL', `[FATAL CRASH in ${phase}] ${message}`, { stack, diagnostics });

        if (!this.fatalReport) {
            this.fatalReport = {
                id: `crash_${Date.now()}`,
                timestamp: new Date().toISOString(),
                phase,
                message,
                stack,
                diagnostics,
                recentLogs: this.logs.slice(-80),
            };
            this.fatalListeners.forEach((fn) => {
                try {
                    fn(this.fatalReport!);
                } catch {
                    // ignore listener failure
                }
            });
        }

        return this.fatalReport;
    }

    log(type: LogEvent['type'], message: string, data?: any, skipConsoleEcho = false) {
        const entry: LogEvent = {
            timestamp: new Date().toISOString(),
            type,
            message,
            data
        };
        this.logs.push(entry);
        if (this.logs.length > this.maxLogs) {
            this.logs.shift();
        }
        
        if (!skipConsoleEcho && !this._inConsoleHook && (type === 'ERROR' || type === 'FATAL')) {
            try {
                this._inConsoleHook = true;
                console.error(`[${entry.timestamp}] ${type}: ${message}`, data || '');
            } finally {
                this._inConsoleHook = false;
            }
        }
    }

    info(category: LogEvent['type'], message: string, data?: any) {
        this.log(category, message, data);
    }

    warn(category: LogEvent['type'], message: string, data?: any) {
        this.log('WARNING', `[${category}] ${message}`, data);
    }

    error(category: LogEvent['type'], message: string, data?: any) {
        this.log('ERROR', `[${category}] ${message}`, data);
    }

    success(category: LogEvent['type'], message: string, data?: any) {
        this.log(category, `✓ SUCCESS: ${message}`, data);
    }

    action(message: string, data?: any) {
        this.log('ACTION', message, data);
    }

    installConsoleAndErrorHooks() {
        if (typeof window === 'undefined') return;
        const win = window as any;
        if (win.__sysLoggerHooksInstalled) return;
        win.__sysLoggerHooksInstalled = true;

        const origWarn = console.warn.bind(console);
        const origError = console.error.bind(console);

        const formatArgs = (args: any[]): { msg: string; meta?: any } => {
            const parts: string[] = [];
            let meta: any = undefined;
            for (const a of args) {
                if (a instanceof Error) {
                    parts.push(a.message || String(a));
                    meta = { ...(meta || {}), stack: a.stack, name: a.name };
                } else if (typeof a === 'object' && a !== null) {
                    if (!meta) {
                        try {
                            meta = JSON.parse(JSON.stringify(a));
                        } catch {
                            meta = { note: '[Unserializable Object]' };
                        }
                    }
                    try {
                        parts.push(typeof a.message === 'string' ? a.message : JSON.stringify(a).slice(0, 240));
                    } catch {
                        parts.push('[Object]');
                    }
                } else {
                    parts.push(String(a));
                }
            }
            return { msg: parts.join(' ').trim(), meta };
        };

        const shouldIgnoreNoise = (msg: string): boolean => {
            return (
                msg.includes('WebSocket closed without opened') ||
                msg.includes('[vite] failed to connect to websocket') ||
                msg.includes('ResizeObserver loop')
            );
        };

        console.warn = (...args: any[]) => {
            origWarn(...args);
            if (this._inConsoleHook) return;
            try {
                this._inConsoleHook = true;
                const { msg, meta } = formatArgs(args);
                if (msg && !shouldIgnoreNoise(msg)) {
                    this.log('WARNING', `[CONSOLE.WARN] ${msg}`, meta, true);
                }
            } finally {
                this._inConsoleHook = false;
            }
        };

        console.error = (...args: any[]) => {
            origError(...args);
            if (this._inConsoleHook) return;
            try {
                this._inConsoleHook = true;
                const { msg, meta } = formatArgs(args);
                if (msg && !shouldIgnoreNoise(msg)) {
                    this.log('ERROR', `[CONSOLE.ERROR] ${msg}`, meta, true);
                }
            } finally {
                this._inConsoleHook = false;
            }
        };

        window.addEventListener('error', (event: ErrorEvent) => {
            const msgStr = String(event.message || '');
            if (shouldIgnoreNoise(msgStr)) return;
            const targetEl = event.target as any;
            if (targetEl && targetEl !== window && (targetEl.src || targetEl.href)) {
                this.log('WARNING', `[ASSET_LOAD_ERROR] Failed to load ${targetEl.tagName || 'resource'}: ${targetEl.src || targetEl.href}`, {
                    tagName: targetEl.tagName,
                    src: targetEl.src || targetEl.href,
                }, true);
                return;
            }
            this.log('ERROR', `[WINDOW_ERROR] ${msgStr || 'Uncaught script error'}`, {
                filename: event.filename,
                lineno: event.lineno,
                colno: event.colno,
                stack: event.error?.stack,
            }, true);
        }, true);
    }

    async buildLogPayload(extraClientContext?: Record<string, any>) {
        let serverDiagnostics: any = null;
        try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 1500);
            const res = await fetch('/api/server/diagnostics', { signal: ctrl.signal });
            clearTimeout(timer);
            if (res.ok) {
                serverDiagnostics = await res.json();
            }
        } catch {
            // fallback if offline
        }
        const warningsAndErrors = this.getWarningsAndErrors();
        const warningsCount = this.logs.filter((l) => l.type === 'WARNING').length;
        const errorsCount = this.logs.filter((l) => l.type === 'ERROR' || l.type === 'FATAL').length;

        return {
            exportedAt: new Date().toISOString(),
            clientEnvironment: typeof window !== 'undefined' ? {
                userAgent: navigator.userAgent,
                viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio },
                online: navigator.onLine,
                visibilityState: document.visibilityState,
                url: window.location.href,
            } : {},
            clientSummary: {
                totalLogsCount: this.logs.length,
                warningsCount,
                errorsCount,
                hasFatalCrash: Boolean(this.fatalReport),
            },
            clientContext: {
                ...this.clientContextSnapshot,
                ...(extraClientContext || {}),
            },
            recentWarningsAndErrors: warningsAndErrors.slice(-120),
            fatalReport: this.fatalReport,
            memory: this.getMemorySnapshot(),
            lastEntitySnapshot: this.lastEntitySnapshot,
            serverDiagnostics,
            logs: this.logs,
        };
    }

    async exportLogs(extraClientContext?: Record<string, any>) {
        const payload = await this.buildLogPayload(extraClientContext);
        const json = JSON.stringify(payload, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `simulation_logs_${new Date().getTime()}.json`;
        a.click();
        URL.revokeObjectURL(url);
    }

    async exportClientLogs(extraClientContext?: Record<string, any>) {
        const payload = await this.buildLogPayload(extraClientContext);
        const json = JSON.stringify(payload, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `client_logs_${new Date().getTime()}.json`;
        a.click();
        URL.revokeObjectURL(url);
    }
}

export const sysLogger = new Logger();

// Catch global errors and surface them immediately for debugging
if (typeof window !== 'undefined') {
    sysLogger.installConsoleAndErrorHooks();

    window.onerror = (message, source, lineno, colno, error) => {
        const msgStr = String(message || '');
        if (msgStr.includes('ResizeObserver loop')) return;
        sysLogger.reportFatalError('window.onerror', error || new Error(msgStr), {
            source,
            lineno,
            colno,
        });
    };
    
    // Also catch unhandled promise rejections (filtering benign Vite HMR WebSocket close on disabled HMR)
    window.addEventListener('unhandledrejection', (event) => {
        const reasonStr = String(event.reason?.message || event.reason || '');
        if (
            reasonStr.includes('WebSocket closed without opened') ||
            reasonStr.includes('vite') ||
            reasonStr.includes('AbortError') ||
            reasonStr.includes('play() request was interrupted')
        ) {
            event.preventDefault();
            return;
        }
        sysLogger.log('ERROR', `Unhandled Promise Rejection: ${reasonStr}`, { stack: event.reason?.stack });
    });
}



