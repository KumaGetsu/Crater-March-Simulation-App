import React, { useState } from 'react';
import { 
  DREAMCATCHER_LOCI, 
  DreamcatcherDNASystem, 
  TraitLocusDefinition 
} from '../lib/dreamcatcherDNA';

export interface DreamcatcherDNAProps {
  growthProgress?: number;
  tier?: string;
  isEgg?: boolean;
  traits?: string[];
  dnaStats?: Record<string, number>;
  dietQuality?: number;
  size?: number;
  className?: string;
  interactive?: boolean;
  onLocusClick?: (locus: TraitLocusDefinition, val: number) => void;
  onClick?: () => void;
}

// 8 Equidistant Nodes Coordinates for the 4 concentric rings (Alternating 22.5° orientation)
export const L1_DOTS = [
  { cx: 183.26, cy: 163.78 },
  { cx: 163.78, cy: 183.26 },
  { cx: 136.22, cy: 183.26 },
  { cx: 116.74, cy: 163.78 },
  { cx: 116.74, cy: 136.22 },
  { cx: 136.22, cy: 116.74 },
  { cx: 163.78, cy: 116.74 },
  { cx: 183.26, cy: 136.22 }
];

export const L2_DOTS = [
  { cx: 215, cy: 150 },
  { cx: 195.96, cy: 195.96 },
  { cx: 150, cy: 215 },
  { cx: 104.04, cy: 195.96 },
  { cx: 85, cy: 150 },
  { cx: 104.04, cy: 104.04 },
  { cx: 150, cy: 85 },
  { cx: 195.96, cy: 104.04 }
];

export const L3_DOTS = [
  { cx: 237.77, cy: 186.35 },
  { cx: 186.35, cy: 237.77 },
  { cx: 113.65, cy: 237.77 },
  { cx: 62.23, cy: 186.35 },
  { cx: 62.23, cy: 113.65 },
  { cx: 113.65, cy: 62.23 },
  { cx: 186.35, cy: 62.23 },
  { cx: 237.77, cy: 113.65 }
];

export const L4_DOTS = [
  { cx: 150, cy: 25 },
  { cx: 238.39, cy: 61.61 },
  { cx: 275, cy: 150 },
  { cx: 238.39, cy: 238.39 },
  { cx: 150, cy: 275 },
  { cx: 61.61, cy: 238.39 },
  { cx: 25, cy: 150 },
  { cx: 61.61, cy: 61.61 }
];

const R1_POINTS = "183.26,163.78 163.78,183.26 136.22,183.26 116.74,163.78 116.74,136.22 136.22,116.74 163.78,116.74 183.26,136.22";
const R2_POINTS = "215,150 195.96,195.96 150,215 104.04,195.96 85,150 104.04,104.04 150,85 195.96,104.04";
const R3_POINTS = "237.77,186.35 186.35,237.77 113.65,237.77 62.23,186.35 62.23,113.65 113.65,62.23 186.35,62.23 237.77,113.65";
const R4_POINTS = "150,25 238.39,61.61 275,150 238.39,238.39 150,275 61.61,238.39 25,150 61.61,61.61";

// Clockwise continuous polygon paths starting exactly at 12 o'clock top (for clockwise loading bar progress)
const CORE_PATH = "M 150,126 A 24,24 0 1,1 149.99,126 Z";
const R1_PATH = "M 150,116.74 L 163.78,116.74 L 183.26,136.22 L 183.26,163.78 L 163.78,183.26 L 136.22,183.26 L 116.74,163.78 L 116.74,136.22 L 136.22,116.74 Z";
const R2_PATH = "M 150,85 L 195.96,104.04 L 215,150 L 195.96,195.96 L 150,215 L 104.04,195.96 L 85,150 L 104.04,104.04 Z";
const R3_PATH = "M 150,62.23 L 186.35,62.23 L 237.77,113.65 L 237.77,186.35 L 186.35,237.77 L 113.65,237.77 L 62.23,186.35 L 62.23,113.65 L 113.65,62.23 Z";
const R4_PATH = "M 150,25 L 238.39,61.61 L 275,150 L 238.39,238.39 L 150,275 L 61.61,238.39 L 25,150 L 61.61,61.61 Z";
const ELDER_HOOP_PATH = "M 150,24 A 126,126 0 1,1 149.99,24 Z";

const R1_POLY: [number, number][] = [
  [150, 116.74], [163.78, 116.74], [183.26, 136.22], [183.26, 163.78],
  [163.78, 183.26], [136.22, 183.26], [116.74, 163.78], [116.74, 136.22],
  [136.22, 116.74], [150, 116.74]
];

const R2_POLY: [number, number][] = [
  [150, 85], [195.96, 104.04], [215, 150], [195.96, 195.96],
  [150, 215], [104.04, 195.96], [85, 150], [104.04, 104.04], [150, 85]
];

const R3_POLY: [number, number][] = [
  [150, 62.23], [186.35, 62.23], [237.77, 113.65], [237.77, 186.35],
  [186.35, 237.77], [113.65, 237.77], [62.23, 186.35], [62.23, 113.65],
  [113.65, 62.23], [150, 62.23]
];

const R4_POLY: [number, number][] = [
  [150, 25], [238.39, 61.61], [275, 150], [238.39, 238.39],
  [150, 275], [61.61, 238.39], [25, 150], [61.61, 61.61], [150, 25]
];

function getPointOnPolyline(points: [number, number][], percent: number): { x: number; y: number } {
  let totalLen = 0;
  const lens: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const l = Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
    lens.push(l);
    totalLen += l;
  }
  const targetDist = (Math.max(0, Math.min(100, percent)) / 100) * totalLen;
  let curr = 0;
  for (let i = 0; i < lens.length; i++) {
    if (curr + lens[i] >= targetDist || i === lens.length - 1) {
      const segRatio = lens[i] > 0 ? (targetDist - curr) / lens[i] : 0;
      const x = points[i][0] + (points[i + 1][0] - points[i][0]) * segRatio;
      const y = points[i][1] + (points[i + 1][1] - points[i][1]) * segRatio;
      return { x, y };
    }
    curr += lens[i];
  }
  return { x: points[0][0], y: points[0][1] };
}

function getPointOnCircle(cx: number, cy: number, r: number, percent: number): { x: number; y: number } {
  const angle = (Math.max(0, Math.min(100, percent)) / 100) * 2 * Math.PI - Math.PI / 2;
  return {
    x: cx + Math.cos(angle) * r,
    y: cy + Math.sin(angle) * r
  };
}

/**
 * Calculates a point's clockwise percentage (0 to 100) around the center (150, 150) starting from 12 o'clock.
 */
export function getDotClockwisePercent(cx: number, cy: number): number {
  const dx = cx - 150;
  const dy = cy - 150;
  let angle = Math.atan2(dx, -dy); // 0 at 12 o'clock, +PI/2 at 3 o'clock, +PI at 6 o'clock, -PI/2 at 9 o'clock
  if (angle < 0) angle += Math.PI * 2;
  return (angle / (Math.PI * 2)) * 100;
}

const CORDS_1_2 = "M183.26,163.78 L215,150 M183.26,163.78 L195.96,195.96 M163.78,183.26 L195.96,195.96 M163.78,183.26 L150,215 M136.22,183.26 L150,215 M136.22,183.26 L104.04,195.96 M116.74,163.78 L104.04,195.96 M116.74,163.78 L85,150 M116.74,136.22 L85,150 M116.74,136.22 L104.04,104.04 M136.22,116.74 L104.04,104.04 M136.22,116.74 L150,85 M163.78,116.74 L150,85 M163.78,116.74 L195.96,104.04 M183.26,136.22 L195.96,104.04 M183.26,136.22 L215,150";
const CORDS_2_3 = "M215,150 L237.77,186.35 M215,150 L237.77,113.65 M195.96,195.96 L237.77,186.35 M195.96,195.96 L186.35,237.77 M150,215 L186.35,237.77 M150,215 L113.65,237.77 M104.04,195.96 L113.65,237.77 M104.04,195.96 L62.23,186.35 M85,150 L62.23,186.35 M85,150 L62.23,113.65 M104.04,104.04 L62.23,113.65 M104.04,104.04 L113.65,62.23 M150,85 L113.65,62.23 M150,85 L186.35,62.23 M195.96,104.04 L186.35,62.23 M195.96,104.04 L237.77,113.65";
const CORDS_3_4 = "M275,150 L237.77,186.35 M275,150 L237.77,113.65 M238.39,238.39 L237.77,186.35 M238.39,238.39 L186.35,237.77 M150,275 L186.35,237.77 M150,275 L113.65,237.77 M61.61,238.39 L113.65,237.77 M61.61,238.39 L62.23,186.35 M25,150 L62.23,186.35 M25,150 L62.23,113.65 M61.61,61.61 L62.23,113.65 M61.61,61.61 L113.65,62.23 M150,25 L113.65,62.23 M150,25 L186.35,62.23 M238.39,61.61 L186.35,62.23 M238.39,61.61 L237.77,113.65";

export const DreamcatcherDNA: React.FC<DreamcatcherDNAProps> = ({
  growthProgress = 50,
  tier = 'adult',
  isEgg = false,
  traits = [],
  dnaStats = {},
  dietQuality,
  size = 72,
  className = '',
  interactive = false,
  onLocusClick,
  onClick
}) => {
  const [hoveredLocus, setHoveredLocus] = useState<{ locus: TraitLocusDefinition; val: number } | null>(null);

  // Normalize tier string so sub-adult, subadult, sub_adult, and sub all resolve reliably
  const normTier = (tier || '').toLowerCase().replace(/[-_\s]/g, '');
  const isEggStage = isEgg || normTier === 'egg' || normTier === 'hatchling';
  
  let stageNum = 1;
  if (isEggStage) {
    stageNum = 0;
  } else if (normTier.includes('sub')) {
    stageNum = 2;
  } else if (normTier.includes('elder') || normTier.includes('ancient')) {
    stageNum = 4;
  } else if (normTier.includes('adult')) {
    stageNum = 3;
  } else if (normTier.includes('juv')) {
    stageNum = 1;
  } else {
    // Fallback if tier is unspecified (using growthProgress)
    if (growthProgress < 10) stageNum = 0;
    else if (growthProgress < 33) stageNum = 1;
    else if (growthProgress < 66) stageNum = 2;
    else if (growthProgress < 90) stageNum = 3;
    else stageNum = 4;
  }

  // Clamped progress for the active ring loading bar (0% to 100%)
  const clampedProgress = Math.max(0, Math.min(100, Math.round(growthProgress)));

  // Diet quality evaluation:
  // Prop dietQuality -> dnaStats.dietQuality -> 0 (at first)
  const rawDiet = dietQuality !== undefined 
    ? dietQuality 
    : ((dnaStats as any)?.dietQuality !== undefined ? (dnaStats as any).dietQuality : 0);
  const effectiveDiet = Math.max(0, Math.min(4, Number(rawDiet) || 0));

  // Number of white tendrils: 3 at first (base/initial diet), increasing with diet up to 6 tendrils
  // diet 0.0 -> 3 tendrils
  // diet 1.0 -> 4 tendrils
  // diet 2.0 -> 5 tendrils
  // diet 3.0 -> 5 tendrils
  // diet 3.5 - 4.0 -> 6 tendrils
  const tendrilCount = Math.min(6, Math.max(3, Math.floor(3 + (effectiveDiet / 4) * 3 + 0.25)));

  // Small lead offset for tangent forward direction
  const leadEndProgress = Math.min(100, clampedProgress + 4);

  // Compute leading flare head coordinates and theme color for the active stage
  let headPos: { x: number; y: number } | null = null;
  let leadEndPos: { x: number; y: number } | null = null;
  let stageThemeColor = '#38bdf8';

  if (stageNum === 0) {
    headPos = getPointOnCircle(150, 150, 24, clampedProgress);
    leadEndPos = getPointOnCircle(150, 150, 24, leadEndProgress);
    stageThemeColor = '#f4a492'; // 24k Rose Gold
  } else if (stageNum === 1) {
    headPos = getPointOnPolyline(R1_POLY, clampedProgress);
    leadEndPos = getPointOnPolyline(R1_POLY, leadEndProgress);
    stageThemeColor = '#38bdf8';
  } else if (stageNum === 2) {
    headPos = getPointOnPolyline(R2_POLY, clampedProgress);
    leadEndPos = getPointOnPolyline(R2_POLY, leadEndProgress);
    stageThemeColor = '#f4a492'; // 24k Rose Gold for Sub-Adult specialization
  } else if (stageNum === 3) {
    headPos = getPointOnPolyline(R3_POLY, clampedProgress);
    leadEndPos = getPointOnPolyline(R3_POLY, leadEndProgress);
    stageThemeColor = '#fde047';
  } else if (stageNum === 4) {
    headPos = getPointOnPolyline(R4_POLY, clampedProgress);
    leadEndPos = getPointOnPolyline(R4_POLY, leadEndProgress);
    stageThemeColor = '#fef08a';
  }

  // Loci grouping by ring (8 per ring)
  const ring1Loci = DREAMCATCHER_LOCI.filter(l => l.ring === 1);
  const ring2Loci = DREAMCATCHER_LOCI.filter(l => l.ring === 2);
  const ring3Loci = DREAMCATCHER_LOCI.filter(l => l.ring === 3);
  const ring4Loci = DREAMCATCHER_LOCI.filter(l => l.ring === 4);

  const renderActiveRingDots = (
    dots: { cx: number; cy: number }[],
    loci: TraitLocusDefinition[],
    ringIndex: number
  ) => {
    return dots.map((p, i) => {
      const locus = loci[i];
      if (!locus) return null;
      const statVal = dnaStats[locus.statKey] ?? locus.defaultWeight;
      const potency = DreamcatcherDNASystem.evaluateLocusPotency(statVal);
      const isHovered = hoveredLocus?.locus.id === locus.id;

      // A dot is unlocked if its ring has already been completed, OR if the active loading bar has reached its clockwise position!
      const dotPercent = getDotClockwisePercent(p.cx, p.cy);
      const isRingFullyCompleted = stageNum > ringIndex;
      const isRingActiveLoading = stageNum === ringIndex;
      const isDotReachedByBar = isRingActiveLoading && (clampedProgress >= dotPercent - 4);
      const isDotUnlocked = isRingFullyCompleted || isDotReachedByBar;

      if (!isDotUnlocked) return null;

      let r = 3.5;
      let strokeColor = '#ffffff';
      let animation = '';
      let filter = '';

      if (potency.tier === 'legendary') {
        r = 6;
        animation = 'pulse-epic 1.5s ease-in-out infinite';
        filter = 'url(#dc-glow-purple)';
        strokeColor = '#a855f7';
      } else if (potency.tier === 'apex') {
        r = 5.2;
        animation = 'pulse-rare 2s ease-in-out infinite';
        filter = 'url(#dc-glow-blue)';
        strokeColor = '#3b82f6';
      } else if (potency.tier === 'rare') {
        r = 4.2;
        strokeColor = '#22c55e';
      } else if (potency.tier === 'uncommon') {
        r = 3.8;
        strokeColor = '#22c55e';
      } else if (statVal <= 0.7) {
        r = 2.6;
        animation = 'glitch-flawed 0.8s steps(2, end) infinite';
        strokeColor = '#ef4444';
      }

      let animationStyle: React.CSSProperties = { 
        cursor: interactive ? 'pointer' : 'default' 
      };
      if (animation) {
        animationStyle.animation = animation;
        if (animation.includes('pulse-epic') || animation.includes('glitch-flawed')) {
          animationStyle.transformOrigin = `${p.cx}px ${p.cy}px`;
        }
      }

      const tooltip = `${locus.name}: ${statVal.toFixed(2)}x (${potency.label})`;

      return (
        <circle
          key={locus.id}
          cx={p.cx}
          cy={p.cy}
          r={isHovered ? r + 1.5 : r}
          fill={potency.color}
          stroke={isHovered ? '#ffffff' : strokeColor}
          strokeWidth={isHovered ? 2.5 : statVal >= 1.1 ? 2 : 1.5}
          filter={filter ? filter : undefined}
          opacity={1}
          title={tooltip}
          style={animationStyle}
          className="transition-all duration-200"
          onMouseEnter={() => interactive && setHoveredLocus({ locus, val: statVal })}
          onMouseLeave={() => interactive && setHoveredLocus(null)}
          onClick={(e) => {
            if (interactive) {
              e.stopPropagation();
              onLocusClick && onLocusClick(locus, statVal);
            }
          }}
        />
      );
    });
  };

  return (
    <div 
      className={`relative flex items-center justify-center shrink-0 aspect-square select-none leading-none ${className}${onClick ? ' cursor-pointer' : ''}`}
      style={{ width: size, height: size }}
      onClick={onClick}
    >
      <svg 
        xmlns="http://www.w3.org/2000/svg" 
        viewBox="0 0 300 300" 
        width="100%" 
        height="100%" 
        style={{ overflow: 'visible' }}
      >
        <style>{`
          @keyframes pulse-epic {
            0%, 100% { stroke-width: 2px; filter: drop-shadow(0 0 6px rgba(168,85,247,0.8)); }
            40% { stroke-width: 2px; fill: #a855f7; stroke: #a855f7; filter: drop-shadow(0 0 10px rgba(168,85,247,1)); }
            42% { stroke-width: 5px; fill: #ffffff; stroke: #ffffff; filter: drop-shadow(0 0 15px rgba(255,255,255,1)); }
            44% { stroke-width: 2px; fill: #a855f7; stroke: #a855f7; filter: drop-shadow(0 0 10px rgba(168,85,247,1)); }
            46% { stroke-width: 5px; fill: #ffffff; stroke: #ffffff; filter: drop-shadow(0 0 15px rgba(255,255,255,1)); }
            50% { stroke-width: 2px; fill: #a855f7; stroke: #a855f7; filter: drop-shadow(0 0 8px rgba(168,85,247,0.9)); }
          }
          @keyframes pulse-rare {
            0%, 100% { stroke-width: 1.5px; filter: drop-shadow(0 0 3px rgba(59,130,246,0.5)); opacity: 1; }
            50% { stroke-width: 3px; filter: drop-shadow(0 0 8px rgba(59,130,246,1)); opacity: 0.9; }
          }
          @keyframes glitch-flawed {
            0%, 100% { transform: translate(0, 0); opacity: 1; }
            33% { transform: translate(-1px, 1px); opacity: 0.8; }
            66% { transform: translate(1px, -1px); opacity: 0.9; }
          }
          @keyframes glow-bar-sweep {
            0%, 100% { filter: drop-shadow(0 0 3px rgba(255,255,255,0.8)) drop-shadow(0 0 8px rgba(251,191,36,0.9)); }
            50% { filter: drop-shadow(0 0 6px rgba(255,255,255,1)) drop-shadow(0 0 14px rgba(251,191,36,1)); }
          }
        `}</style>
        <defs>
          <filter id="dc-glow-purple" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" result="blur1" />
            <feGaussianBlur stdDeviation="6" result="blur2" />
            <feMerge>
              <feMergeNode in="blur2" />
              <feMergeNode in="blur1" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="dc-glow-blue" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="dc-glow-stamp" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="dc-glow-bar" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="3.5" result="blur1" />
            <feGaussianBlur stdDeviation="7" result="blur2" />
            <feMerge>
              <feMergeNode in="blur2" />
              <feMergeNode in="blur1" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          {/* 24k Rose Gold Master Gradient & Glow Filters */}
          <linearGradient id="dc-rose-gold-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffe4de" />
            <stop offset="50%" stopColor="#f4a492" />
            <stop offset="100%" stopColor="#c56b62" />
          </linearGradient>
          <filter id="dc-glow-white" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="dc-glow-rosegold" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          {/* Gradients for Glowing Stage Loading Bars */}
          <linearGradient id="dc-glow-grad-0" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffe4de" />
            <stop offset="50%" stopColor="#f4a492" />
            <stop offset="100%" stopColor="#e8927c" />
          </linearGradient>
          <linearGradient id="dc-glow-grad-1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e0f2fe" />
            <stop offset="50%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#0284c7" />
          </linearGradient>
          <linearGradient id="dc-glow-grad-2" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffe4de" />
            <stop offset="50%" stopColor="#f4a492" />
            <stop offset="100%" stopColor="#c56b62" />
          </linearGradient>
          <linearGradient id="dc-glow-grad-3" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fef9c3" />
            <stop offset="50%" stopColor="#fde047" />
            <stop offset="100%" stopColor="#eab308" />
          </linearGradient>
          <linearGradient id="dc-glow-grad-4" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#fffbeb" />
            <stop offset="50%" stopColor="#fef08a" />
            <stop offset="100%" stopColor="#d97706" />
          </linearGradient>
        </defs>

        {/* =========================================================================
            BACKGROUND LAYER: FULL GREY DREAMCATCHER
            Authentic geometry ghosted slate/grey base across all life stages.
            ========================================================================= */}
        <g className="dreamcatcher-grey-base">
          {/* Outer Hoop Frame */}
          <circle 
            cx="150" 
            cy="150" 
            r="126" 
            fill="none" 
            stroke="#64748b" 
            strokeWidth="2.5" 
            opacity="0.25" 
            strokeDasharray="4 4" 
          />
          <circle 
            cx="150" 
            cy="150" 
            r="122" 
            fill="none" 
            stroke="#475569" 
            strokeWidth="1.2" 
            opacity="0.2" 
          />

          {/* All 4 Concentric Polygons (Ghosted Grey Web) */}
          <polygon 
            points={R4_POINTS} 
            fill="none" 
            stroke="#64748b" 
            strokeWidth="1.2" 
            opacity="0.2" 
          />
          <polygon 
            points={R3_POINTS} 
            fill="none" 
            stroke="#64748b" 
            strokeWidth="1.2" 
            opacity="0.2" 
          />
          <polygon 
            points={R2_POINTS} 
            fill="none" 
            stroke="#64748b" 
            strokeWidth="1.2" 
            opacity="0.2" 
          />
          <polygon 
            points={R1_POINTS} 
            fill="none" 
            stroke="#64748b" 
            strokeWidth="1.2" 
            opacity="0.2" 
          />

          {/* Innermost Core Hoop (Ghosted) */}
          <circle 
            cx="150" 
            cy="150" 
            r="16" 
            fill="none" 
            stroke="#64748b" 
            strokeWidth="1.2" 
            opacity="0.25" 
          />

          {/* All 3 Sets of Interconnecting Cords (Ghosted Grey) */}
          <path d={CORDS_1_2} stroke="#475569" strokeWidth="1" opacity="0.16" fill="none" />
          <path d={CORDS_2_3} stroke="#475569" strokeWidth="1" opacity="0.16" fill="none" />
          <path d={CORDS_3_4} stroke="#475569" strokeWidth="1" opacity="0.16" fill="none" />

          {/* Latent Grey Dots for Unlocked Nodes */}
          {stageNum < 1 && L1_DOTS.map((p, i) => (
            <circle key={`grey-l1-${i}`} cx={p.cx} cy={p.cy} r={2.2} fill="#64748b" opacity="0.32" />
          ))}
          {stageNum < 2 && L2_DOTS.map((p, i) => (
            <circle key={`grey-l2-${i}`} cx={p.cx} cy={p.cy} r={2.2} fill="#64748b" opacity="0.32" />
          ))}
          {stageNum < 3 && L3_DOTS.map((p, i) => (
            <circle key={`grey-l3-${i}`} cx={p.cx} cy={p.cy} r={2.2} fill="#64748b" opacity="0.32" />
          ))}
          {stageNum < 4 && L4_DOTS.map((p, i) => (
            <circle key={`grey-l4-${i}`} cx={p.cx} cy={p.cy} r={2.2} fill="#64748b" opacity="0.32" />
          ))}
        </g>

        {/* =========================================================================
            FOREGROUND LAYER: SELECTIVELY ILLUMINATED RINGS & CLOCKWISE LOADING BARS
            The current active stage ring acts as a glowing loading bar from the top!
            ========================================================================= */}
        
        {/* --- EGG / HATCHLING PHASE (Stage 0): Only Central Radiant Core Lit Up --- */}
        {stageNum === 0 ? (
          <g className="egg-core-illuminated">
            {/* Base Core Circle (24k Rose Gold) */}
            <circle 
              cx="150" 
              cy="150" 
              r="24" 
              fill="rgba(244, 164, 146, 0.15)" 
              stroke="rgba(244, 164, 146, 0.45)" 
              strokeWidth="2" 
            />
            {/* Clockwise Progress Loading Bar around Core Circle */}
            <path
              d={CORE_PATH}
              fill="none"
              stroke="#f4a492"
              strokeWidth="5"
              strokeLinecap="round"
              pathLength="100"
              strokeDasharray="100"
              strokeDashoffset={100 - clampedProgress}
              style={{ transition: 'stroke-dashoffset 0.4s ease-out' }}
              opacity="0.5"
              filter="url(#dc-glow-bar)"
            />
            <path
              d={CORE_PATH}
              fill="none"
              stroke="url(#dc-glow-grad-0)"
              strokeWidth="2.8"
              strokeLinecap="round"
              pathLength="100"
              strokeDasharray="100"
              strokeDashoffset={100 - clampedProgress}
              style={{ transition: 'stroke-dashoffset 0.4s ease-out' }}
              filter="url(#dc-glow-stamp)"
            />
            {/* Radiant Embryo Kernel in 24k Rose Gold */}
            <circle 
              cx="150" 
              cy="150" 
              r={6 + (clampedProgress / 100) * 3} 
              fill="#f4a492" 
              opacity="0.95" 
              filter="url(#dc-glow-stamp)" 
            />
          </g>
        ) : (
          /* Central active core hub for hatched dinosaurs (24k Rose Gold) */
          <circle 
            cx="150" 
            cy="150" 
            r="16" 
            fill="none" 
            stroke="#f4a492" 
            strokeWidth="1.8" 
            opacity="0.9" 
          />
        )}

        {/* --- RING 1: JUVENILE (Stage 1) --- */}
        {stageNum === 1 && (
          <g className="r1-loading-bar">
            {/* Background track */}
            <path d={R1_PATH} fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1.8" />
            {/* Glowing aura behind progress */}
            <path 
              d={R1_PATH} 
              fill="none" 
              stroke="#38bdf8" 
              strokeWidth="6" 
              strokeLinecap="round" 
              pathLength="100" 
              strokeDasharray="100" 
              strokeDashoffset={100 - clampedProgress} 
              opacity="0.45" 
              style={{ transition: 'stroke-dashoffset 0.4s ease-out' }}
              filter="url(#dc-glow-bar)" 
            />
            {/* Sharp core glowing progress bar */}
            <path 
              d={R1_PATH} 
              fill="none" 
              stroke="url(#dc-glow-grad-1)" 
              strokeWidth="2.8" 
              strokeLinecap="round" 
              pathLength="100" 
              strokeDasharray="100" 
              strokeDashoffset={100 - clampedProgress} 
              style={{ transition: 'stroke-dashoffset 0.4s ease-out' }}
              filter="url(#dc-glow-stamp)" 
            />
          </g>
        )}
        {stageNum > 1 && (
          /* Completed Ring 1 */
          <polygon 
            points={R1_POINTS} 
            fill="none" 
            stroke="#ffffff" 
            strokeWidth="2" 
          />
        )}

        {/* --- RING 2: SUB-ADULT (Stage 2) --- */}
        {stageNum === 2 && (
          <g className="r2-loading-bar">
            {/* Cords 1-2 linking Completed R1 to Active R2 in 24k Rose Gold */}
            <path 
              d={CORDS_1_2} 
              stroke="#f4a492" 
              strokeWidth="1.6" 
              opacity="0.9" 
              fill="none" 
            />
            {/* Background track */}
            <path d={R2_PATH} fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1.8" />
            {/* Glowing aura behind progress */}
            <path 
              d={R2_PATH} 
              fill="none" 
              stroke="#f4a492" 
              strokeWidth="6" 
              strokeLinecap="round" 
              pathLength="100" 
              strokeDasharray="100" 
              strokeDashoffset={100 - clampedProgress} 
              opacity="0.5" 
              style={{ transition: 'stroke-dashoffset 0.4s ease-out' }}
              filter="url(#dc-glow-bar)" 
            />
            {/* Sharp core glowing progress bar in 24k Rose Gold */}
            <path 
              d={R2_PATH} 
              fill="none" 
              stroke="url(#dc-glow-grad-2)" 
              strokeWidth="3.2" 
              strokeLinecap="round" 
              pathLength="100" 
              strokeDasharray="100" 
              strokeDashoffset={100 - clampedProgress} 
              style={{ transition: 'stroke-dashoffset 0.4s ease-out' }}
              filter="url(#dc-glow-stamp)" 
            />
          </g>
        )}
        {stageNum > 2 && (
          /* Completed Ring 2 + Cords 1-2 */
          <>
            <polygon 
              points={R2_POINTS} 
              fill="none" 
              stroke="#ffffff" 
              strokeWidth="2.2" 
            />
            <path 
              d={CORDS_1_2} 
              stroke="#f4a492" 
              strokeWidth="1.8" 
              opacity="0.9" 
              fill="none" 
            />
          </>
        )}

        {/* --- RING 3: ADULT (Stage 3) --- */}
        {stageNum === 3 && (
          <g className="r3-loading-bar">
            {/* Cords 2-3 linking Completed R2 to Active R3 in 24k Rose Gold */}
            <path 
              d={CORDS_2_3} 
              stroke="#f4a492" 
              strokeWidth="1.8" 
              opacity="0.9" 
              fill="none" 
            />
            {/* Background track */}
            <path d={R3_PATH} fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1.8" />
            {/* Glowing aura behind progress */}
            <path 
              d={R3_PATH} 
              fill="none" 
              stroke="#fde047" 
              strokeWidth="6.5" 
              strokeLinecap="round" 
              pathLength="100" 
              strokeDasharray="100" 
              strokeDashoffset={100 - clampedProgress} 
              opacity="0.45" 
              style={{ transition: 'stroke-dashoffset 0.4s ease-out' }}
              filter="url(#dc-glow-bar)" 
            />
            {/* Sharp core glowing progress bar */}
            <path 
              d={R3_PATH} 
              fill="none" 
              stroke="url(#dc-glow-grad-3)" 
              strokeWidth="3.2" 
              strokeLinecap="round" 
              pathLength="100" 
              strokeDasharray="100" 
              strokeDashoffset={100 - clampedProgress} 
              style={{ transition: 'stroke-dashoffset 0.4s ease-out' }}
              filter="url(#dc-glow-stamp)" 
            />
          </g>
        )}
        {stageNum > 3 && (
          /* Completed Ring 3 + Cords 2-3 */
          <>
            <polygon 
              points={R3_POINTS} 
              fill="none" 
              stroke="#ffffff" 
              strokeWidth="2.4" 
            />
            <path 
              d={CORDS_2_3} 
              stroke="#f4a492" 
              strokeWidth="2" 
              opacity="0.92" 
              fill="none" 
            />
          </>
        )}

        {/* --- RING 4: ELDER (Stage 4) --- */}
        {stageNum === 4 && (
          <g className="r4-elder-loading">
            {/* Cords 3-4 linking Completed R3 to Active R4 in 24k Rose Gold */}
            <path 
              d={CORDS_3_4} 
              stroke="#f4a492" 
              strokeWidth="2" 
              opacity="0.92" 
              fill="none" 
            />
            {/* Background tracks */}
            <path d={R4_PATH} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="2" />
            <circle cx="150" cy="150" r="126" fill="none" stroke="#64748b" strokeWidth="5" opacity="0.3" />
            
            {/* Glowing outer elder hoop loading bar */}
            <path 
              d={ELDER_HOOP_PATH} 
              fill="none" 
              stroke="#e8927c" 
              strokeWidth="7" 
              strokeLinecap="round" 
              pathLength="100" 
              strokeDasharray="100" 
              strokeDashoffset={100 - clampedProgress} 
              style={{ transition: 'stroke-dashoffset 0.4s ease-out' }}
              filter="url(#dc-glow-stamp)" 
            />
            <circle cx="150" cy="150" r="122" fill="none" stroke="#c56b62" strokeWidth="2" opacity="0.8" />
            
            {/* Glowing R4 loading polygon bar */}
            <path 
              d={R4_PATH} 
              fill="none" 
              stroke="#fef08a" 
              strokeWidth="6.5" 
              strokeLinecap="round" 
              pathLength="100" 
              strokeDasharray="100" 
              strokeDashoffset={100 - clampedProgress} 
              opacity="0.45" 
              style={{ transition: 'stroke-dashoffset 0.4s ease-out' }}
              filter="url(#dc-glow-bar)" 
            />
            <path 
              d={R4_PATH} 
              fill="none" 
              stroke="url(#dc-glow-grad-4)" 
              strokeWidth="3.4" 
              strokeLinecap="round" 
              pathLength="100" 
              strokeDasharray="100" 
              strokeDashoffset={100 - clampedProgress} 
              style={{ transition: 'stroke-dashoffset 0.4s ease-out' }}
              filter="url(#dc-glow-stamp)" 
            />
          </g>
        )}

        {/* Dynamic Leading Comet/Flare Head at Front of Clockwise Glow Bar */}
        {headPos && clampedProgress > 0 && (
          <g className="leading-glow-flare pointer-events-none">
            {/* Outer radiant ambient aura */}
            <circle cx={headPos.x} cy={headPos.y} r={8} fill={stageThemeColor} opacity={0.5} filter="url(#dc-glow-bar)" />
            {/* Intense chromatic inner glow */}
            <circle cx={headPos.x} cy={headPos.y} r={4.5} fill={stageThemeColor} opacity={0.95} filter="url(#dc-glow-stamp)" />
            {/* Pure white energetic photon nucleus */}
            <circle cx={headPos.x} cy={headPos.y} r={2.2} fill="#ffffff" />
          </g>
        )}

        {/* Bioluminescent White Tendrils branching directly from Progress Head (No connecting line; 3 at first, up to 6 with diet) */}
        {headPos && clampedProgress > 0 && (() => {
          const dx = leadEndPos ? leadEndPos.x - headPos.x : 1;
          const dy = leadEndPos ? leadEndPos.y - headPos.y : 0;
          const forwardAngle = Math.hypot(dx, dy) > 0.01 ? Math.atan2(dy, dx) : 0;
          const t = typeof Date !== 'undefined' ? Date.now() * 0.0035 : 0;

          // 6 distinct tendril trajectories with organic wave motion
          // Exactly 3 tendrils at first (base diet), scaling up to 6 based on diet quality
          const allTendrilSpecs = [
            // 3 Primary tendrils (active at first / base diet):
            { angleOff: -0.34, baseLen: 13, freq1: 1.7, freq2: 2.1, ampLen: 2.8, ampCurve: 4.5 },
            { angleOff: 0.02, baseLen: 17, freq1: 1.9, freq2: 2.4, ampLen: 3.8, ampCurve: 5.5 },
            { angleOff: 0.38, baseLen: 13, freq1: 1.5, freq2: 2.0, ampLen: 2.8, ampCurve: -4.5 },
            // 4th tendril (unlocked as diet improves):
            { angleOff: -0.68, baseLen: 11, freq1: 1.8, freq2: 2.3, ampLen: 2.4, ampCurve: 3.8 },
            // 5th tendril (unlocked with rich diet):
            { angleOff: 0.70, baseLen: 11, freq1: 1.4, freq2: 1.8, ampLen: 2.4, ampCurve: -3.8 },
            // 6th tendril (unlocked at apex diet):
            { angleOff: -0.16, baseLen: 15, freq1: 2.2, freq2: 2.7, ampLen: 3.2, ampCurve: -5.0 }
          ];

          const activeTendrils = allTendrilSpecs.slice(0, tendrilCount);

          return (
            <g className="neural-leading-growth-tendrils pointer-events-none">
              {/* Dynamic branching neural strands curving out directly from headPos with NO straight connecting line */}
              {activeTendrils.map((s, idx) => {
                const len = s.baseLen + Math.sin(t * s.freq1 + idx) * s.ampLen;
                const curve = Math.sin(t * s.freq2 + idx) * s.ampCurve;
                const theta = forwardAngle + s.angleOff;
                const tipX = headPos!.x + Math.cos(theta) * len;
                const tipY = headPos!.y + Math.sin(theta) * len;
                const perpTheta = theta + Math.PI / 2;
                const ctrlX = (headPos!.x + tipX) / 2 + Math.cos(perpTheta) * curve;
                const ctrlY = (headPos!.y + tipY) / 2 + Math.sin(perpTheta) * curve;

                return (
                  <g key={`tendril-${idx}`}>
                    {/* Glowing white synaptic tendril strand */}
                    <path
                      d={`M ${headPos!.x} ${headPos!.y} Q ${ctrlX} ${ctrlY} ${tipX} ${tipY}`}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="1.5"
                      opacity="0.85"
                      filter="url(#dc-glow-stamp)"
                    />
                    <path
                      d={`M ${headPos!.x} ${headPos!.y} Q ${ctrlX} ${ctrlY} ${tipX} ${tipY}`}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="0.85"
                      opacity="1"
                    />
                    {/* Synaptic terminal photon spark at tendril tip */}
                    <circle
                      cx={tipX}
                      cy={tipY}
                      r={1.8}
                      fill="#ffffff"
                      filter="url(#dc-glow-stamp)"
                    />
                    <circle
                      cx={tipX}
                      cy={tipY}
                      r={0.9}
                      fill="#ffffff"
                    />
                  </g>
                );
              })}
            </g>
          );
        })()}

        {/* =========================================================================
            TRAIT POINTS (Illuminated selectively as progress bar advances)
            Egg / Hatchling (Stage 0): ZERO points illuminated.
            Rings unlock points clockwise as the loading bar reaches each locus.
            ========================================================================= */}
        {/* Ring 1 Dots (Juvenile & Up) */}
        {stageNum >= 1 && renderActiveRingDots(L1_DOTS, ring1Loci, 1)}

        {/* Ring 2 Dots (Sub-Adult & Up) */}
        {stageNum >= 2 && renderActiveRingDots(L2_DOTS, ring2Loci, 2)}

        {/* Ring 3 Dots (Adult & Up) */}
        {stageNum >= 3 && renderActiveRingDots(L3_DOTS, ring3Loci, 3)}

        {/* Ring 4 Dots (Elder) */}
        {stageNum >= 4 && renderActiveRingDots(L4_DOTS, ring4Loci, 4)}
      </svg>

      {/* Floating Hover Tooltip if Interactive */}
      {interactive && hoveredLocus && (
        <div className="absolute -top-10 left-1/2 -translate-x-1/2 bg-slate-900/95 border border-white/20 text-white px-2 py-1 rounded text-[9px] shadow-xl pointer-events-none whitespace-nowrap z-50">
          <span className="font-bold text-[#f4a492]">{hoveredLocus.locus.name}</span>
          <span className="text-slate-400 ml-1">({hoveredLocus.val.toFixed(2)}x)</span>
          <span className="text-[7.5px] uppercase ml-1 px-1 py-0.2 bg-white/10 rounded">
            R{hoveredLocus.locus.ring} {hoveredLocus.locus.ringName}
          </span>
        </div>
      )}
    </div>
  );
};
