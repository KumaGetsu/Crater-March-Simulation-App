import React, {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { sysLogger } from './lib/logger.ts';
import { initPhoneVisualCache } from './lib/assetCache.ts';
import './index.css';

if (typeof window !== 'undefined') {
  initPhoneVisualCache();
  window.addEventListener(
    'error',
    (event) => {
      const msg = event?.message || '';
      if (
        msg.includes('ResizeObserver loop completed with undelivered notifications') ||
        msg.includes('ResizeObserver loop limit exceeded')
      ) {
        event.stopImmediatePropagation();
        event.preventDefault();
      }
    },
    true
  );
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null; componentStack: string }
> {
  state: { error: Error | null; componentStack: string } = { error: null, componentStack: '' };
  declare props: Readonly<{ children: React.ReactNode }>;
  declare setState: React.Component<
    { children: React.ReactNode },
    { error: Error | null; componentStack: string }
  >['setState'];

  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null, componentStack: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    this.setState({ componentStack: info.componentStack || '' });
    sysLogger.reportFatalError('React.ErrorBoundary', error, {
      componentStack: info.componentStack,
    });
  }

  render() {
    if (this.state.error) {
      return (
        <div className="fixed inset-0 z-[99999] bg-slate-950 text-red-100 p-6 overflow-y-auto font-mono flex flex-col gap-4">
          <div className="max-w-4xl w-full mx-auto bg-red-950/60 border-2 border-red-500/80 rounded-xl p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-4 border-b border-red-500/40 pb-3 mb-4">
              <div>
                <h1 className="text-lg font-black text-red-400 tracking-wide uppercase">
                  Fatal React Render Crash Detected
                </h1>
                <p className="text-xs text-red-200/80 mt-0.5">
                  Execution halted immediately to preserve stack trace and diagnostic state.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => sysLogger.exportLogs()}
                  className="px-3 py-1.5 rounded bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer"
                >
                  Export Debug JSON
                </button>
                <button
                  onClick={() => {
                    localStorage.removeItem('dino_sim_local_state');
                    window.location.reload();
                  }}
                  className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-white/15 cursor-pointer"
                >
                  Reset State & Reload
                </button>
              </div>
            </div>
            <div className="bg-black/60 rounded-lg p-3 border border-red-500/30 mb-3">
              <div className="text-xs font-bold text-red-300 mb-1">Error Message:</div>
              <div className="text-sm text-white break-words">{this.state.error.message}</div>
            </div>
            {this.state.error.stack && (
              <div className="bg-black/60 rounded-lg p-3 border border-red-500/30 mb-3">
                <div className="text-xs font-bold text-red-300 mb-1">Stack Trace:</div>
                <pre className="text-[11px] text-red-200/90 whitespace-pre-wrap break-all overflow-x-auto max-h-64">
                  {this.state.error.stack}
                </pre>
              </div>
            )}
            {this.state.componentStack && (
              <div className="bg-black/60 rounded-lg p-3 border border-red-500/30">
                <div className="text-xs font-bold text-red-300 mb-1">Component Stack:</div>
                <pre className="text-[11px] text-slate-300 whitespace-pre-wrap break-all overflow-x-auto max-h-48">
                  {this.state.componentStack}
                </pre>
              </div>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <App />
    </RootErrorBoundary>
  </StrictMode>,
);

