import React from 'react';

export interface DinoDNA {
  metabolicEfficiency?: number; immuneResponse?: number; cellularRegeneration?: number; growthHormone?: number;
  thermalTolerance?: number; olfactoryReceptor?: number; auditoryAcuity?: number; visualAcuity?: number;
  
  boneDensity?: number; muscleMass?: number; maxSprintSpeed?: number; staminaDecayRate?: number;
  turningAgility?: number; packCohesionAffinity?: number; threatRecognition?: number; vocalRange?: number;
  
  strikePower?: number; armorDensity?: number; jawTensionThreshold?: number; territorialAggression?: number;
  painTolerance?: number; woundHealing?: number; stressResistance?: number; longevity?: number;
  wisdom?: number; patience?: number; territoryKnowledge?: number; leadership?: number;
  scarHardened?: number; adaptability?: number; environmentalIntuition?: number; legacyGenetics?: number;
}

export interface DreamcatcherRarityStampProps {
  growthStage: 'egg' | 'hatchling' | 'juvenile' | 'subadult' | 'adult' | 'elder';
  dna: DinoDNA;
  size?: number;
  className?: string;
  onClick?: () => void;
}

const L1_KEYS: (keyof DinoDNA)[] = ['metabolicEfficiency', 'immuneResponse', 'cellularRegeneration', 'growthHormone', 'thermalTolerance', 'olfactoryReceptor', 'auditoryAcuity', 'visualAcuity'];
const L2_KEYS: (keyof DinoDNA)[] = ['boneDensity', 'muscleMass', 'maxSprintSpeed', 'staminaDecayRate', 'turningAgility', 'packCohesionAffinity', 'threatRecognition', 'vocalRange'];
const L3_KEYS: (keyof DinoDNA)[] = ['strikePower', 'armorDensity', 'jawTensionThreshold', 'territorialAggression', 'painTolerance', 'woundHealing', 'stressResistance', 'longevity'];
// L4 uses L3 + pulses, or all.
const L4_KEYS: (keyof DinoDNA)[] = ['wisdom', 'patience', 'territoryKnowledge', 'leadership', 'scarHardened', 'adaptability', 'environmentalIntuition', 'legacyGenetics'];


const getDnaColor = (val: number | undefined) => {
  const v = val ?? 1.0;
  if (v >= 1.5) return '#a855f7'; // Epic (Purple)
  if (v >= 1.25) return '#3b82f6'; // Rare (Blue)
  if (v >= 1.1) return '#22c55e'; // Uncommon (Green)
  if (v <= 0.7) return '#ef4444'; // Flawed (Red)
  if (v <= 0.9) return '#9ca3af'; // Poor (Gray)
  return '#ffffff'; // Common/Baseline (White)
};

const L1_DOTS = [
  { cx: 183.26, cy: 163.78 },
  { cx: 163.78, cy: 183.26 },
  { cx: 136.22, cy: 183.26 },
  { cx: 116.74, cy: 163.78 },
  { cx: 116.74, cy: 136.22 },
  { cx: 136.22, cy: 116.74 },
  { cx: 163.78, cy: 116.74 },
  { cx: 183.26, cy: 136.22 }
];

const L2_DOTS = [
  { cx: 215, cy: 150 },
  { cx: 195.96, cy: 195.96 },
  { cx: 150, cy: 215 },
  { cx: 104.04, cy: 195.96 },
  { cx: 85, cy: 150 },
  { cx: 104.04, cy: 104.04 },
  { cx: 150, cy: 85 },
  { cx: 195.96, cy: 104.04 }
];

const L3_DOTS = [
  { cx: 237.77, cy: 186.35 },
  { cx: 186.35, cy: 237.77 },
  { cx: 113.65, cy: 237.77 },
  { cx: 62.23, cy: 186.35 },
  { cx: 62.23, cy: 113.65 },
  { cx: 113.65, cy: 62.23 },
  { cx: 186.35, cy: 62.23 },
  { cx: 237.77, cy: 113.65 }
];

const L4_DOTS = [
  { cx: 275, cy: 150 },
  { cx: 238.39, cy: 238.39 },
  { cx: 150, cy: 275 },
  { cx: 61.61, cy: 238.39 },
  { cx: 25, cy: 150 },
  { cx: 61.61, cy: 61.61 },
  { cx: 150, cy: 25 },
  { cx: 238.39, cy: 61.61 }
];

export const DreamcatcherRarityStamp: React.FC<DreamcatcherRarityStampProps> = ({
  growthStage,
  dna,
  size = 84,
  className = '',
  onClick
}) => {
  const normStage = (growthStage || '').toLowerCase().replace(/[-_\s]/g, '');
  const isEgg = normStage === 'egg' || normStage === 'hatchling';
  const stageNum = 
    isEgg ? 0 :
    normStage.includes('elder') ? 4 : 
    normStage.includes('sub') ? 2 : 
    normStage.includes('adult') ? 3 : 
    normStage.includes('juv') ? 1 : 1;

  const vals = [
    ...L1_KEYS.map(k => dna[k] ?? 1.0),
    ...L2_KEYS.map(k => dna[k] ?? 1.0),
    ...L3_KEYS.map(k => dna[k] ?? 1.0),
    ...L4_KEYS.map(k => dna[k] ?? 1.0)
  ];
  const maxVal = Math.max(...vals);
  let stampEffectClass = '';
  if (!isEgg) {
    if (maxVal >= 1.5) {
       stampEffectClass = ' drop-shadow-[0_0_12px_rgba(168,85,247,0.8)]';
    } else if (maxVal >= 1.25) {
       stampEffectClass = ' drop-shadow-[0_0_8px_rgba(59,130,246,0.6)]';
    } else if (maxVal >= 1.1) {
       stampEffectClass = ' drop-shadow-[0_0_5px_rgba(34,197,94,0.4)]';
    }
  } else {
    stampEffectClass = ' drop-shadow-[0_0_8px_rgba(251,191,36,0.5)]';
  }


  const renderActiveRingDots = (dots: { cx: number, cy: number }[], keys: (keyof DinoDNA)[]) => {
    return dots.map((p, i) => {
      const statKey = keys[i];
      const val = dna[statKey];
      
      const v = val ?? 1.0;
      let color = '#ffffff';
      let r = 3.5; // base radius
      let animation = '';
      let filter = '';
      let strokeColor = 'none';
      let fill = '#ffffff';
      
      if (v >= 1.5) {
          color = '#a855f7'; // Epic (Purple)
          r = 6.5;
          animation = 'pulse-epic 1.5s ease-in-out infinite';
          filter = 'url(#glow-purple)';
          strokeColor = '#a855f7';
      } else if (v >= 1.25) {
          color = '#3b82f6'; // Rare (Blue)
          r = 5;
          animation = 'pulse-rare 2s ease-in-out infinite';
          filter = 'url(#glow-blue)';
          strokeColor = '#3b82f6';
      } else if (v >= 1.1) {
          color = '#22c55e'; // Uncommon (Green)
          r = 4;
          strokeColor = '#22c55e';
      } else if (v <= 0.7) {
          color = '#ef4444'; // Flawed (Red)
          r = 2.5;
          animation = 'glitch-flawed 0.8s steps(2, end) infinite';
          strokeColor = '#ef4444';
          fill = '#fecaca'; // lighter red fill, dark red stroke
      } else if (v <= 0.9) {
          color = '#9ca3af'; // Poor (Gray)
          r = 3;
          strokeColor = '#9ca3af';
      } else {
          color = '#ffffff'; // Common
          r = 3.5;
          strokeColor = '#ffffff';
      }
      
      const tooltip = `${statKey}: ${v.toFixed(2)}`;
      
      let animationStyle: React.CSSProperties = { cursor: 'help' };
      if (animation) {
          animationStyle.animation = animation;
          if (animation.includes('pulse-epic') || animation.includes('glitch-flawed')) {
              animationStyle.transformOrigin = `${p.cx}px ${p.cy}px`;
          }
      }

      return (
        <circle 
          key={i}
          cx={p.cx} 
          cy={p.cy} 
          r={r} 
          fill={color} 
          stroke={strokeColor} 
          strokeWidth={v >= 1.1 ? 2 : 1.5} 
          filter={filter || undefined}
          title={tooltip}
          style={animationStyle}
        />
      );
    });
  };

  return (
    <div className={`shrink-0 ${className}${onClick ? ' cursor-pointer hover:opacity-80 transition-opacity' : ''}${stampEffectClass}`} style={{ width: size, height: size }} onClick={onClick}>
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" width="100%" height="100%" style={{ overflow: 'visible' }}>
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
        `}</style>
        <defs>
          <filter id="glow-purple" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" result="blur1" />
            <feGaussianBlur stdDeviation="6" result="blur2" />
            <feMerge>
              <feMergeNode in="blur2" />
              <feMergeNode in="blur1" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="glow-blue" x="-30%" y="-30%" width="160%" height="160%">
            <feGaussianBlur stdDeviation="2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <defs>
          <filter id="glow-stamp" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* =========================================================================
            BACKGROUND LAYER: FULL GREY DREAMCATCHER
            Always fully visible in ghosted slate/grey across ALL life stages (including egg).
            ========================================================================= */}
        <g className="dreamcatcher-grey-base">
          <circle cx="150" cy="150" r="126" fill="none" stroke="#64748b" strokeWidth="2.5" opacity="0.28" strokeDasharray="4 4" />
          <circle cx="150" cy="150" r="122" fill="none" stroke="#475569" strokeWidth="1.2" opacity="0.22" />
          <polygon points="275,150 238.39,238.39 150,275 61.61,238.39 25,150 61.61,61.61 150,25 238.39,61.61" fill="none" stroke="#64748b" strokeWidth="1.2" opacity="0.2" />
          <polygon points="237.77,186.35 186.35,237.77 113.65,237.77 62.23,186.35 62.23,113.65 113.65,62.23 186.35,62.23 237.77,113.65" fill="none" stroke="#64748b" strokeWidth="1.2" opacity="0.2" />
          <polygon points="215,150 195.96,195.96 150,215 104.04,195.96 85,150 104.04,104.04 150,85 195.96,104.04" fill="none" stroke="#64748b" strokeWidth="1.2" opacity="0.2" />
          <polygon points="183.26,163.78 163.78,183.26 136.22,183.26 116.74,163.78 116.74,136.22 136.22,116.74 163.78,116.74 183.26,136.22" fill="none" stroke="#64748b" strokeWidth="1.2" opacity="0.2" />
          <circle cx="150" cy="150" r="16" fill="none" stroke="#64748b" strokeWidth="1.2" opacity="0.25" />
          <path d="M183.26,163.78 L215,150 M183.26,163.78 L195.96,195.96 M163.78,183.26 L195.96,195.96 M163.78,183.26 L150,215 M136.22,183.26 L150,215 M136.22,183.26 L104.04,195.96 M116.74,163.78 L104.04,195.96 M116.74,163.78 L85,150 M116.74,136.22 L85,150 M116.74,136.22 L104.04,104.04 M136.22,116.74 L104.04,104.04 M136.22,116.74 L150,85 M163.78,116.74 L150,85 M163.78,116.74 L195.96,104.04 M183.26,136.22 L195.96,104.04 M183.26,136.22 L215,150" stroke="#475569" strokeWidth="1" opacity="0.18" fill="none" />
          <path d="M215,150 L237.77,186.35 M215,150 L237.77,113.65 M195.96,195.96 L237.77,186.35 M195.96,195.96 L186.35,237.77 M150,215 L186.35,237.77 M150,215 L113.65,237.77 M104.04,195.96 L113.65,237.77 M104.04,195.96 L62.23,186.35 M85,150 L62.23,186.35 M85,150 L62.23,113.65 M104.04,104.04 L62.23,113.65 M104.04,104.04 L113.65,62.23 M150,85 L113.65,62.23 M150,85 L186.35,62.23 M195.96,104.04 L186.35,62.23 M195.96,104.04 L237.77,113.65" stroke="#475569" strokeWidth="1" opacity="0.18" fill="none" />
          <path d="M275,150 L237.77,186.35 M275,150 L237.77,113.65 M238.39,238.39 L237.77,186.35 M238.39,238.39 L186.35,237.77 M150,275 L186.35,237.77 M150,275 L113.65,237.77 M61.61,238.39 L113.65,237.77 M61.61,238.39 L62.23,186.35 M25,150 L62.23,186.35 M25,150 L62.23,113.65 M61.61,61.61 L62.23,113.65 M61.61,61.61 L113.65,62.23 M150,25 L113.65,62.23 M150,25 L186.35,62.23 M238.39,61.61 L186.35,62.23 M238.39,61.61 L237.77,113.65" stroke="#475569" strokeWidth="1" opacity="0.18" fill="none" />
          {stageNum < 1 && L1_DOTS.map((p, i) => (
            <circle key={`grey-l1-${i}`} cx={p.cx} cy={p.cy} r={2.2} fill="#64748b" opacity="0.35" />
          ))}
          {stageNum < 2 && L2_DOTS.map((p, i) => (
            <circle key={`grey-l2-${i}`} cx={p.cx} cy={p.cy} r={2.2} fill="#64748b" opacity="0.35" />
          ))}
          {stageNum < 3 && L3_DOTS.map((p, i) => (
            <circle key={`grey-l3-${i}`} cx={p.cx} cy={p.cy} r={2.2} fill="#64748b" opacity="0.35" />
          ))}
          {stageNum < 4 && L4_DOTS.map((p, i) => (
            <circle key={`grey-l4-${i}`} cx={p.cx} cy={p.cy} r={2.2} fill="#64748b" opacity="0.35" />
          ))}
        </g>

        {/* --- Foreground Active Outer Hoops for Elder --- */}
        {stageNum >= 4 && (
          <>
            <circle cx="150" cy="150" r="126" fill="none" stroke="#d4af37" strokeWidth="7" />
            <circle cx="150" cy="150" r="122" fill="none" stroke="#9a7b2c" strokeWidth="2" />
            <circle cx="150" cy="150" r="126" fill="none" stroke="#ffffff" strokeWidth="1.8" filter="url(#glow-stamp)" />
            <polygon points="275,150 238.39,238.39 150,275 61.61,238.39 25,150 61.61,61.61 150,25 238.39,61.61" fill="none" stroke="#ffffff" strokeWidth="2.4" filter="url(#glow-stamp)" />
          </>
        )}

        {/* --- Center / Innermost Ring --- */}
        {isEgg ? (
          <g className="egg-core">
            {/* Soft illuminated innermost egg ring with clean singular circle look */}
            <circle 
              cx="150" 
              cy="150" 
              r="24" 
              fill="rgba(251, 191, 36, 0.12)" 
              stroke="#fbbf24" 
              strokeWidth="2.5" 
              filter="url(#glow-stamp)" 
            />
            <circle 
              cx="150" 
              cy="150" 
              r="24" 
              fill="none" 
              stroke="#ffffff" 
              strokeWidth="1.4" 
              opacity="0.9" 
            />
          </g>
        ) : (
          <circle 
            cx="150" 
            cy="150" 
            r="16" 
            fill="none" 
            stroke="#ffb703" 
            strokeWidth={stageNum >= 2 ? "1.5" : "2"} 
            opacity={stageNum >= 2 && stageNum < 4 ? "0.6" : "0.8"} 
          />
        )}

        {/* --- Inner L1 Ring (8 points circle for Juvenile Base & Up) --- */}
        {stageNum >= 1 && (
          <polygon points="183.26,163.78 163.78,183.26 136.22,183.26 116.74,163.78 116.74,136.22 136.22,116.74 163.78,116.74 183.26,136.22" 
            fill="none" stroke="#ffffff" strokeWidth={stageNum === 1 ? "2.5" : stageNum >= 3 ? "2" : "2"} filter={stageNum === 1 ? "url(#glow-stamp)" : undefined} />
        )}

        {/* --- Active Layers depending on stage --- */}
        {stageNum >= 2 && (
          <polygon points="215,150 195.96,195.96 150,215 104.04,195.96 85,150 104.04,104.04 150,85 195.96,104.04" 
            fill="none" stroke="#ffffff" strokeWidth={stageNum === 2 ? "2.2" : "2"} filter={stageNum === 2 ? "url(#glow-stamp)" : undefined} />
        )}

        {stageNum >= 3 && (
          <polygon points="237.77,186.35 186.35,237.77 113.65,237.77 62.23,186.35 62.23,113.65 113.65,62.23 186.35,62.23 237.77,113.65" 
            fill="none" stroke="#ffffff" strokeWidth={stageNum === 3 ? "2.4" : "2.2"} filter={stageNum === 3 ? "url(#glow-stamp)" : undefined} />
        )}

        {/* --- Interconnecting Cords --- */}
        {stageNum >= 2 && (
          <path d="M183.26,163.78 L215,150 M183.26,163.78 L195.96,195.96 
                   M163.78,183.26 L195.96,195.96 M163.78,183.26 L150,215 
                   M136.22,183.26 L150,215 M136.22,183.26 L104.04,195.96 
                   M116.74,163.78 L104.04,195.96 M116.74,163.78 L85,150 
                   M116.74,136.22 L85,150 M116.74,136.22 L104.04,104.04 
                   M136.22,116.74 L104.04,104.04 M136.22,116.74 L150,85 
                   M163.78,116.74 L150,85 M163.78,116.74 L195.96,104.04 
                   M183.26,136.22 L195.96,104.04 M183.26,136.22 L215,150" 
                stroke="#ffb703" strokeWidth={stageNum === 2 ? "1.6" : "1.8"} opacity={stageNum === 2 ? "0.8" : "0.9"} />
        )}

        {stageNum >= 3 && (
          <path d="M215,150 L237.77,186.35 M215,150 L237.77,113.65 
                   M195.96,195.96 L237.77,186.35 M195.96,195.96 L186.35,237.77 
                   M150,215 L186.35,237.77 M150,215 L113.65,237.77 
                   M104.04,195.96 L113.65,237.77 M104.04,195.96 L62.23,186.35 
                   M85,150 L62.23,186.35 M85,150 L62.23,113.65 
                   M104.04,104.04 L62.23,113.65 M104.04,104.04 L113.65,62.23 
                   M150,85 L113.65,62.23 M150,85 L186.35,62.23 
                   M195.96,104.04 L186.35,62.23 M195.96,104.04 L237.77,113.65" 
                stroke="#ffb703" strokeWidth={stageNum === 3 ? "1.8" : "2"} opacity="0.9" />
        )}

        {stageNum >= 4 && (
          <path d="M275,150 L237.77,186.35 M275,150 L237.77,113.65 
                   M238.39,238.39 L237.77,186.35 M238.39,238.39 L186.35,237.77 
                   M150,275 L186.35,237.77 M150,275 L113.65,237.77 
                   M61.61,238.39 L113.65,237.77 M61.61,238.39 L62.23,186.35 
                   M25,150 L62.23,186.35 M25,150 L62.23,113.65 
                   M61.61,61.61 L62.23,113.65 M61.61,61.61 L113.65,62.23 
                   M150,25 L113.65,62.23 M150,25 L186.35,62.23 
                   M238.39,61.61 L186.35,62.23 M238.39,61.61 L237.77,113.65" 
                stroke="#ffb703" strokeWidth="2" opacity="0.9" />
        )}

        {/* --- DOTS --- */}
        {/* L1 Dots (8 points circle for Juvenile & up) */}
        {stageNum >= 1 && renderActiveRingDots(L1_DOTS, L1_KEYS)}
        
        {/* L2 Dots */}
        {stageNum >= 2 && renderActiveRingDots(L2_DOTS, L2_KEYS)}

        {/* L3 Dots */}
        {stageNum >= 3 && renderActiveRingDots(L3_DOTS, L3_KEYS)}

        {/* L4 Dots */}
        {stageNum >= 4 && renderActiveRingDots(L4_DOTS, L4_KEYS)}
      </svg>
    </div>
  );
};
