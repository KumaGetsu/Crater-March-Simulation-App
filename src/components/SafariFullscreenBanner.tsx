import React from 'react';
import { Maximize2, ExternalLink, Smartphone, X, Share } from 'lucide-react';
import { triggerSafariToolbarCollapseScroll } from '../lib/safariFullscreen';

interface SafariFullscreenBannerProps {
  visible: boolean;
  isInIframe: boolean;
  isIOS: boolean;
  onClose: () => void;
}

export const SafariFullscreenBanner: React.FC<SafariFullscreenBannerProps> = ({
  visible,
  isInIframe,
  isIOS,
  onClose,
}) => {
  if (!visible) return null;

  const directUrl = typeof window !== 'undefined' ? window.location.href : '/';

  return (
    <div
      className="fixed top-2 left-1/2 -translate-x-1/2 z-[9999] w-[calc(100vw-16px)] max-w-md bg-slate-950/95 backdrop-blur-xl border border-amber-400/50 rounded-2xl p-3 shadow-[0_10px_40px_rgba(0,0,0,0.85)] text-white pointer-events-auto animate-in fade-in slide-in-from-top-2 duration-200"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300 shrink-0">
            <Maximize2 size={14} />
          </div>
          <div>
            <h4 className="text-xs font-black uppercase tracking-wider text-amber-300">
              Safari Full Screen Mode Active
            </h4>
            <p className="text-[10.5px] text-slate-300 leading-tight mt-0.5">
              Viewport locked to full screen. To hide Safari&apos;s top title bar completely:
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-slate-300 hover:text-white shrink-0"
          aria-label="Close Fullscreen Helper"
        >
          <X size={13} />
        </button>
      </div>

      <div className="mt-2.5 flex flex-col gap-1.5 text-[10.5px]">
        {isInIframe && (
          <a
            href={directUrl}
            target="_top"
            rel="noopener noreferrer"
            className="w-full py-1.5 px-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black flex items-center justify-center gap-1.5 shadow-md transition-colors"
          >
            <ExternalLink size={12} />
            <span>Open Direct Fullscreen Window (Remove Wrapper Bar)</span>
          </a>
        )}

        <div className="bg-slate-900/90 border border-white/10 rounded-xl p-2 flex flex-col gap-1.5">
          <div className="flex items-center gap-2 text-slate-200">
            <span className="px-1.5 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-300 font-mono font-bold text-[9.5px] shrink-0">
              aA / ≡°
            </span>
            <span>
              In Safari&apos;s address bar, tap <strong>aA</strong> (or Page Menu) →{' '}
              <strong className="text-amber-300">Hide Toolbar</strong>
            </span>
          </div>

          {isIOS && (
            <div className="flex items-center gap-2 text-slate-200 border-t border-white/5 pt-1.5">
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 font-mono font-bold text-[9.5px] flex items-center gap-0.5 shrink-0">
                <Share size={10} /> Home
              </span>
              <span>
                For <strong>100% Zero-Bar App Mode</strong>: tap Safari <strong>Share</strong> →{' '}
                <strong className="text-emerald-300">Add to Home Screen</strong>
              </span>
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => {
              triggerSafariToolbarCollapseScroll();
            }}
            className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[10px] font-bold text-slate-200 flex items-center gap-1"
          >
            <Smartphone size={11} className="text-amber-400" />
            <span>Auto-Fit Screen</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/40 text-[10px] font-black text-emerald-200"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
};
