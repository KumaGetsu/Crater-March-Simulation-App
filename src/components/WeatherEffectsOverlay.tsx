import React, { useEffect, useRef } from 'react';
import { GameState } from '../lib/ecosystem';

interface WeatherEffectsOverlayProps {
  gameState: React.RefObject<GameState>;
}

interface RainDrop {
  x: number;
  y: number;
  speed: number;
  len: number;
  thickness: number;
  opacity: number;
  layer: number; // 0: background (slow/dim), 1: mid, 2: foreground (fast/bright)
}

interface WindStreak {
  x: number;
  y: number;
  length: number;
  speed: number;
  opacity: number;
  width: number;
  curveOffset: number;
}

interface Splash {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  opacity: number;
  aspect: number;
}

interface SnowFlake {
  x: number;
  y: number;
  speed: number;
  radius: number;
  opacity: number;
  drift: number;
  phase: number;
}

interface FlyingLeaf {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  rotSpeed: number;
  color: string;
  size: number;
}

interface LightningBranch {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
}

export const WeatherEffectsOverlay: React.FC<WeatherEffectsOverlayProps> = React.memo(({ gameState }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const shakeRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      console.warn('[WeatherEffects] Canvas context lost - prevented crash');
    };
    const handleContextRestored = () => {
      console.info('[WeatherEffects] Canvas context restored');
    };
    canvas.addEventListener('contextlost', handleContextLost as EventListener);
    canvas.addEventListener('contextrestored', handleContextRestored as EventListener);

    // Rain particles pool
    const rainDrops: RainDrop[] = [];
    const windStreaks: WindStreak[] = [];
    const splashes: Splash[] = [];

    // Lightning state
    let lightningTimer = 180 + Math.random() * 240; // frames until next strike
    let lightningFlash = 0; // 0 to 1
    let lightningBolts: LightningBranch[][] = [];
    let currentWindAngle = 0.18; // radians

    // Populate initial rain drops
    const initRainDrop = (drop?: RainDrop): RainDrop => {
      const layer = Math.random() < 0.35 ? 0 : Math.random() < 0.75 ? 1 : 2;
      const speedBase = layer === 0 ? 14 : layer === 1 ? 22 : 32;
      return {
        x: Math.random() * (width + 400) - 200,
        y: Math.random() * height - height,
        speed: speedBase + Math.random() * 8,
        len: layer === 0 ? 12 + Math.random() * 8 : layer === 1 ? 20 + Math.random() * 12 : 35 + Math.random() * 20,
        thickness: layer === 0 ? 0.75 : layer === 1 ? 1.2 : 2.0,
        opacity: layer === 0 ? 0.25 : layer === 1 ? 0.45 : 0.7,
        layer,
      };
    };

    // Pre-fill pool
    for (let i = 0; i < 900; i++) {
      const drop = initRainDrop();
      drop.y = Math.random() * height; // distribute vertically initially
      rainDrops.push(drop);
    }

    // Snow particles pool
    const snowFlakes: SnowFlake[] = [];
    for (let i = 0; i < 350; i++) {
      snowFlakes.push({
        x: Math.random() * (width + 200) - 100,
        y: Math.random() * height,
        speed: 1.5 + Math.random() * 2.5,
        radius: 1.2 + Math.random() * 2.2,
        opacity: 0.4 + Math.random() * 0.5,
        drift: Math.random() * 1.5 - 0.75,
        phase: Math.random() * Math.PI * 2,
      });
    }

    // Flying leaves pool for autumn / windstorms
    const flyingLeaves: FlyingLeaf[] = [];
    const leafColors = ['#15803d', '#a16207', '#b45309', '#ca8a04', '#78350f'];
    for (let i = 0; i < 45; i++) {
      flyingLeaves.push({
        x: Math.random() * (width + 200) - 100,
        y: Math.random() * height,
        vx: 4 + Math.random() * 8,
        vy: 1.2 + Math.random() * 2.5,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.12,
        color: leafColors[Math.floor(Math.random() * leafColors.length)],
        size: 3 + Math.random() * 3.5,
      });
    }

    // Helper to generate a fractal branching lightning bolt
    const generateLightningBolts = (): LightningBranch[][] => {
      const startX = width * (0.15 + Math.random() * 0.7);
      const startY = -10;
      const groundY = height * (0.55 + Math.random() * 0.35);
      const groundX = startX + (Math.random() * 400 - 200);

      const bolts: LightningBranch[][] = [];
      const mainBolt: LightningBranch[] = [];

      const buildBranch = (
        x1: number,
        y1: number,
        x2: number,
        y2: number,
        depth: number,
        targetList: LightningBranch[]
      ) => {
        const dist = Math.hypot(x2 - x1, y2 - y1);
        if (dist < 18 || depth > 6) {
          targetList.push({ x1, y1, x2, y2, width: Math.max(1, 4 - depth * 0.6) });
          return;
        }

        // Midpoint displacement
        const midX = (x1 + x2) / 2 + (Math.random() - 0.5) * (dist * 0.32);
        const midY = (y1 + y2) / 2 + (Math.random() - 0.5) * (dist * 0.15);

        buildBranch(x1, y1, midX, midY, depth + 1, targetList);
        buildBranch(midX, midY, x2, y2, depth + 1, targetList);

        // Branch out occasionally
        if (Math.random() < 0.28 && depth < 4) {
          const forkAngle = (Math.random() > 0.5 ? 1 : -1) * (0.35 + Math.random() * 0.3);
          const angle = Math.atan2(y2 - y1, x2 - x1) + forkAngle;
          const branchLen = dist * (0.4 + Math.random() * 0.35);
          const forkEndX = midX + Math.cos(angle) * branchLen;
          const forkEndY = midY + Math.sin(angle) * branchLen;
          const subBranch: LightningBranch[] = [];
          buildBranch(midX, midY, forkEndX, forkEndY, depth + 2, subBranch);
          bolts.push(subBranch);
        }
      };

      buildBranch(startX, startY, groundX, groundY, 0, mainBolt);
      bolts.unshift(mainBolt);
      return bolts;
    };

    let frameCount = 0;

    const render = () => {
      frameCount++;
      if (ctx.isContextLost && ctx.isContextLost()) return;
      const weather = gameState.current?.weather || 'CLEAR';
      const isRain = weather === 'RAIN';
      const isStorm = weather === 'STORM';

      ctx.clearRect(0, 0, width, height);

      // Smooth camera shake decay
      shakeRef.current.x *= 0.88;
      shakeRef.current.y *= 0.88;
      if (Math.abs(shakeRef.current.x) < 0.05) shakeRef.current.x = 0;
      if (Math.abs(shakeRef.current.y) < 0.05) shakeRef.current.y = 0;

      if (isRain || isStorm) {
        // Wind gusts: storm has stronger, fluctuating wind
        const targetWindAngle = isStorm ? 0.32 + Math.sin(frameCount * 0.04) * 0.08 : 0.16 + Math.sin(frameCount * 0.02) * 0.04;
        currentWindAngle += (targetWindAngle - currentWindAngle) * 0.05;

        const maxActiveDrops = isStorm ? 850 : 420;

        // 1. Render & Update Rain Drops
        ctx.save();
        ctx.lineCap = 'round';

        const windSin = Math.sin(currentWindAngle);
        const windCos = Math.cos(currentWindAngle);

        for (let i = 0; i < maxActiveDrops; i++) {
          const drop = rainDrops[i];
          if (!drop) continue;

          // Motion vector
          const vx = drop.speed * windSin;
          const vy = drop.speed * windCos;

          // Draw drop streak
          const tailX = drop.x - drop.len * windSin;
          const tailY = drop.y - drop.len * windCos;

          ctx.beginPath();
          ctx.moveTo(drop.x, drop.y);
          ctx.lineTo(tailX, tailY);

          // Color tinting: storm drops are slightly deeper cyan-slate
          if (isStorm) {
            ctx.strokeStyle = `rgba(186, 230, 253, ${drop.opacity * 0.85})`;
          } else {
            ctx.strokeStyle = `rgba(224, 242, 254, ${drop.opacity * 0.65})`;
          }
          ctx.lineWidth = drop.thickness;
          ctx.stroke();

          // Advance position
          drop.x += vx;
          drop.y += vy;

          // Splash when hitting bottom area or randomized threshold
          if (drop.y >= height - 30 - Math.random() * (height * 0.3)) {
            if (splashes.length < 50 && Math.random() < (isStorm ? 0.35 : 0.15)) {
              splashes.push({
                x: drop.x,
                y: drop.y,
                radius: 1,
                maxRadius: drop.layer === 2 ? 10 + Math.random() * 6 : 6 + Math.random() * 4,
                opacity: 0.6,
                aspect: 0.35, // isometric perspective squish
              });
            }
            // Reset drop to top
            drop.x = Math.random() * (width + 500) - 250;
            drop.y = -Math.random() * 60;
          }

          // Wrap horizontally if blown off screen
          if (drop.x > width + 100) drop.x = -50;
          if (drop.x < -100) drop.x = width + 50;
        }
        ctx.restore();

        // 2. Render & Update Splashes
        if (splashes.length > 0) {
          ctx.save();
          for (let i = splashes.length - 1; i >= 0; i--) {
            const sp = splashes[i];
            sp.radius += 0.8;
            sp.opacity -= 0.04;

            if (sp.opacity <= 0 || sp.radius >= sp.maxRadius) {
              splashes.splice(i, 1);
              continue;
            }

            ctx.beginPath();
            ctx.ellipse(sp.x, sp.y, sp.radius, sp.radius * sp.aspect, 0, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(224, 242, 254, ${sp.opacity * 0.7})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
          ctx.restore();
        }

        // 3. Render Wind Streaks (Wisps of blowing air across the screen)
        const windStreakChance = isStorm ? 0.14 : 0.04;
        if (Math.random() < windStreakChance && windStreaks.length < 18) {
          windStreaks.push({
            x: -200,
            y: Math.random() * height * 0.85,
            length: isStorm ? 220 + Math.random() * 280 : 120 + Math.random() * 160,
            speed: isStorm ? 36 + Math.random() * 24 : 20 + Math.random() * 12,
            opacity: isStorm ? 0.35 : 0.18,
            width: isStorm ? 2.5 + Math.random() * 2 : 1.2 + Math.random() * 1.5,
            curveOffset: (Math.random() - 0.5) * 45,
          });
        }

        if (windStreaks.length > 0) {
          ctx.save();
          for (let i = windStreaks.length - 1; i >= 0; i--) {
            const streak = windStreaks[i];
            streak.x += streak.speed;
            streak.y += streak.speed * Math.sin(currentWindAngle) * 0.5;

            if (streak.x - streak.length > width) {
              windStreaks.splice(i, 1);
              continue;
            }

            const grad = ctx.createLinearGradient(streak.x - streak.length, streak.y, streak.x, streak.y);
            grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
            grad.addColorStop(0.5, `rgba(224, 242, 254, ${streak.opacity})`);
            grad.addColorStop(1, 'rgba(255, 255, 255, 0)');

            ctx.strokeStyle = grad;
            ctx.lineWidth = streak.width;
            ctx.beginPath();
            ctx.moveTo(streak.x - streak.length, streak.y);
            ctx.quadraticCurveTo(
              streak.x - streak.length / 2,
              streak.y + streak.curveOffset,
              streak.x,
              streak.y + streak.curveOffset * 0.3
            );
            ctx.stroke();
          }
          ctx.restore();
        }

        // 4. Storm Ambient Vignette & Darkness
        if (isStorm) {
          const darkGrad = ctx.createRadialGradient(width / 2, height / 2, width * 0.25, width / 2, height / 2, width * 0.75);
          darkGrad.addColorStop(0, 'rgba(2, 6, 23, 0.15)');
          darkGrad.addColorStop(1, 'rgba(2, 6, 23, 0.45)');
          ctx.fillStyle = darkGrad;
          ctx.fillRect(0, 0, width, height);
        }

        // 5. Dynamic Lightning Flashes (STORM mode)
        if (isStorm) {
          lightningTimer--;

          // Trigger sudden lightning strike
          if (lightningTimer <= 0) {
            lightningTimer = 220 + Math.random() * 320; // reset next strike interval (approx 4-9 sec)
            lightningFlash = 1.0;
            lightningBolts = generateLightningBolts();
            // Thunder shake
            shakeRef.current.x = (Math.random() - 0.5) * 16;
            shakeRef.current.y = (Math.random() - 0.5) * 12;
          }

          if (lightningFlash > 0) {
            // Decay flash
            lightningFlash *= 0.88;
            if (lightningFlash < 0.02) {
              lightningFlash = 0;
              lightningBolts = [];
            }

            // Draw full-screen flash illumination
            ctx.fillStyle = `rgba(240, 249, 255, ${lightningFlash * 0.65})`;
            ctx.fillRect(0, 0, width, height);

            // Draw branching lightning bolts
            if (lightningBolts.length > 0 && lightningFlash > 0.15) {
              ctx.save();
              ctx.shadowColor = '#60a5fa';
              ctx.shadowBlur = 18;

              lightningBolts.forEach(bolt => {
                bolt.forEach(segment => {
                  // Outer cyan glow
                  ctx.strokeStyle = `rgba(191, 219, 254, ${lightningFlash * 0.9})`;
                  ctx.lineWidth = segment.width + 3;
                  ctx.beginPath();
                  ctx.moveTo(segment.x1, segment.y1);
                  ctx.lineTo(segment.x2, segment.y2);
                  ctx.stroke();

                  // Inner pure white core
                  ctx.strokeStyle = `rgba(255, 255, 255, ${lightningFlash})`;
                  ctx.lineWidth = Math.max(1, segment.width);
                  ctx.beginPath();
                  ctx.moveTo(segment.x1, segment.y1);
                  ctx.lineTo(segment.x2, segment.y2);
                  ctx.stroke();
                });
              });
              ctx.restore();
            }
          }
        }
      }

      // SNOW Simulation
      if (weather === 'SNOW') {
        ctx.save();
        for (let i = 0; i < snowFlakes.length; i++) {
          const flake = snowFlakes[i];
          flake.y += flake.speed;
          flake.x += Math.sin(flake.phase + frameCount * 0.02) * 1.2 + flake.drift;

          if (flake.y > height + 10) {
            flake.y = -10;
            flake.x = Math.random() * (width + 200) - 100;
          }
          if (flake.x > width + 100) flake.x = -50;
          if (flake.x < -100) flake.x = width + 50;

          ctx.fillStyle = `rgba(248, 250, 252, ${flake.opacity})`;
          ctx.beginPath();
          ctx.arc(flake.x, flake.y, flake.radius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // Flying Leaves in Autumn or during Storms / Wind Events
      const season = gameState.current?.season || 'SPRING';
      if (isStorm || season === 'FALL') {
        ctx.save();
        const activeLeaves = isStorm ? 40 : 20;
        for (let i = 0; i < activeLeaves; i++) {
          const leaf = flyingLeaves[i];
          leaf.x += leaf.vx;
          leaf.y += leaf.vy + Math.sin(frameCount * 0.05 + i) * 1.5;
          leaf.rot += leaf.rotSpeed;

          if (leaf.x > width + 50 || leaf.y > height + 50) {
            leaf.x = -30;
            leaf.y = Math.random() * height * 0.8;
          }

          ctx.save();
          ctx.translate(leaf.x, leaf.y);
          ctx.rotate(leaf.rot);
          ctx.fillStyle = leaf.color;
          ctx.beginPath();
          ctx.ellipse(0, 0, leaf.size * 1.6, leaf.size * 0.8, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', handleResize);
    };
  }, [gameState]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none z-[18]"
      style={{
        transform: `translate(${shakeRef.current.x}px, ${shakeRef.current.y}px)`,
      }}
    />
  );
});
