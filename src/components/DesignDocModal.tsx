import React, { useMemo, useState } from 'react';
import {
  X,
  Download,
  Copy,
  Check,
  Server,
  Monitor,
  History,
  Archive,
  BookOpen,
  Search,
  FileText,
} from 'lucide-react';
import {
  MASTER_DESIGN_DOCUMENT_MD,
  parseDesignDocumentSections,
  downloadDesignDocumentMd,
  DesignDocSection,
} from '../lib/designDocContent';

interface DesignDocModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type FilterPart = 'all' | 'server' | 'client' | 'updates' | 'deprecated';

export const DesignDocModal: React.FC<DesignDocModalProps> = ({ isOpen, onClose }) => {
  const [activeTab, setActiveTab] = useState<FilterPart>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const allSections = useMemo(() => parseDesignDocumentSections(MASTER_DESIGN_DOCUMENT_MD), []);

  const filteredSections = useMemo(() => {
    return allSections.filter((sec) => {
      if (activeTab !== 'all' && sec.part !== activeTab) {
        return false;
      }
      if (searchQuery.trim() !== '') {
        const q = searchQuery.toLowerCase();
        return (
          sec.title.toLowerCase().includes(q) ||
          sec.content.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [allSections, activeTab, searchQuery]);

  if (!isOpen) return null;

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(MASTER_DESIGN_DOCUMENT_MD);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback textarea copy
      const ta = document.createElement('textarea');
      ta.value = MASTER_DESIGN_DOCUMENT_MD;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const getBadgeForPart = (part: DesignDocSection['part']) => {
    switch (part) {
      case 'server':
        return (
          <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 rounded">
            Server Category
          </span>
        );
      case 'client':
        return (
          <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 rounded">
            Client Category
          </span>
        );
      case 'updates':
        return (
          <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded">
            Chronological Update
          </span>
        );
      case 'deprecated':
        return (
          <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-rose-500/20 text-rose-300 border border-rose-500/40 rounded">
            Deprecated Archive
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 text-[10px] font-black uppercase tracking-wider bg-slate-700 text-slate-300 border border-white/10 rounded">
            Overview
          </span>
        );
    }
  };

  return (
    <div className="fixed inset-0 z-[500] bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 pointer-events-auto">
      <div className="w-full max-w-6xl h-[90vh] bg-slate-950 border border-white/15 rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 bg-slate-900/90 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <BookOpen size={18} />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black uppercase tracking-wider text-white flex items-center gap-2">
                Crater March — Master Design & Architecture Document
                <span className="text-[10px] font-mono px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 rounded">
                  v4.0.0
                </span>
              </h2>
              <p className="text-[11px] text-slate-400">
                Organized by Server & Client Categories, Settings, Code Snippets, Expected Outcomes, Still-Needed Notes, Updates & Deprecated Mechanics
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyMarkdown}
              className="px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 flex items-center gap-1.5 transition-colors"
              title="Copy full Markdown to clipboard"
            >
              {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
              {copied ? 'Copied Markdown' : 'Copy .MD'}
            </button>

            <button
              onClick={() => downloadDesignDocumentMd('CRATER_MARCH_DESIGN_DOCUMENT.md')}
              className="px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-900/40 flex items-center gap-1.5 transition-colors"
              title="Download CRATER_MARCH_DESIGN_DOCUMENT.md"
            >
              <Download size={14} />
              Export Design Doc (.md)
            </button>

            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 border border-white/10 transition-colors"
              aria-label="Close Design Document Modal"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Category Filter Tabs & Search Bar */}
        <div className="px-4 py-2.5 bg-slate-900/50 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setActiveTab('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors ${
                activeTab === 'all'
                  ? 'bg-white text-slate-950 font-black'
                  : 'bg-slate-900 text-slate-400 hover:text-white border border-white/10'
              }`}
            >
              <FileText size={13} />
              All Sections ({allSections.length})
            </button>

            <button
              onClick={() => setActiveTab('server')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors ${
                activeTab === 'server'
                  ? 'bg-indigo-500 text-white font-black'
                  : 'bg-indigo-950/40 text-indigo-300 hover:bg-indigo-900/50 border border-indigo-500/30'
              }`}
            >
              <Server size={13} />
              Part I: Server Categories (8)
            </button>

            <button
              onClick={() => setActiveTab('client')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors ${
                activeTab === 'client'
                  ? 'bg-emerald-500 text-slate-950 font-black'
                  : 'bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/50 border border-emerald-500/30'
              }`}
            >
              <Monitor size={13} />
              Part II: Client Categories (5)
            </button>

            <button
              onClick={() => setActiveTab('updates')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors ${
                activeTab === 'updates'
                  ? 'bg-amber-500 text-slate-950 font-black'
                  : 'bg-amber-950/40 text-amber-300 hover:bg-amber-900/50 border border-amber-500/30'
              }`}
            >
              <History size={13} />
              Part III: Updates Log
            </button>

            <button
              onClick={() => setActiveTab('deprecated')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors ${
                activeTab === 'deprecated'
                  ? 'bg-rose-500 text-white font-black'
                  : 'bg-rose-950/40 text-rose-300 hover:bg-rose-900/50 border border-rose-500/30'
              }`}
            >
              <Archive size={13} />
              Part IV: Deprecated Mechanics
            </button>
          </div>

          <div className="relative flex-1 min-w-[220px] max-w-xs">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search settings, files, mechanics..."
              className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-white/15 rounded-lg text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
            />
          </div>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6 select-text">
          {filteredSections.length === 0 ? (
            <div className="text-center py-16 text-slate-400 text-sm">
              No sections matched &ldquo;{searchQuery}&rdquo; in this category filter.
            </div>
          ) : (
            filteredSections.map((sec) => (
              <div
                key={sec.id}
                className="bg-slate-900/70 border border-white/10 rounded-xl p-4 sm:p-5 shadow-lg space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                  <h3 className="text-sm sm:text-base font-black text-white tracking-wide">
                    {sec.title}
                  </h3>
                  {getBadgeForPart(sec.part)}
                </div>
                <pre className="text-xs sm:text-[13px] leading-relaxed font-mono text-slate-200 whitespace-pre-wrap break-words overflow-x-auto bg-slate-950/70 p-3.5 rounded-lg border border-white/5">
                  {sec.content}
                </pre>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
