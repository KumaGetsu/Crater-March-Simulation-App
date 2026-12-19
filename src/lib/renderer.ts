import { GameState, getSpeciesRealisticEggSize, getFloraBaseCalories } from './ecosystem';
import { GRID_SIZE, drawSafeRoundRect } from '../constants';
import { Tile, Dino, Footprint, Scent, Prey, Critter, Egg, Tree, Rock, Cloud, Trail, Hazard } from '../types';
import { sysLogger } from './logger';
import { tileCache, generateTileCache, spriteCache, loadSprites, getTileSprite, TILE_POOLS } from './tileCache';
import { getCharacterVisionCone, isPointInVisionCone, CharacterVisionCone } from './visionSystem';
import { normalizeSubspecies, cleanDinoName } from './dinoNames';
import { getDinoStealthAndGrassState } from './physics';

function isDrawableReady(img: HTMLImageElement | HTMLCanvasElement | undefined): img is (HTMLImageElement | HTMLCanvasElement) {
  if (!img) return false;
  if ('complete' in img) {
    return img.complete && (img.naturalWidth > 0);
  }
  return img.width > 0 && img.height > 0;
}

function getDrawableDims(img: HTMLImageElement | HTMLCanvasElement) {
  const w = 'naturalWidth' in img && img.naturalWidth > 0 ? img.naturalWidth : img.width;
  const h = 'naturalHeight' in img && img.naturalHeight > 0 ? img.naturalHeight : img.height;
  return { w, h };
}

/**
 * Evaluates the normal 1x1 biome settings (type and grassStage) for an individual half-size tile
 * at world coordinate (wx, wy) and 1x1 sub-grid index (hx, hy) so every tile at the current size
 * uses true 1x1 biome settings rather than repeating 2x2 blocks.
 */
function resolve1x1TileBiome(
  state: GameState,
  parentTile: Tile,
  hx: number,
  hy: number,
  wx: number,
  wy: number,
  subIdx: number
): { type: Tile['type']; grassStage: number; subWear: number } {
  // Deterministic 1x1 pseudo-random values for this exact 1x1 tile coordinate (hx, hy)
  const r1 = Math.abs(Math.sin(hx * 12.9898 + hy * 78.233) * 43758.5453) % 1;
  const r2 = Math.abs(Math.sin(hx * 93.9898 + hy * 67.345) * 28471.321) % 1;

  // 1. Crater Edge & Barren Escarpment Priority (scaled for 64x64 map):
  // Checked FIRST so lakes, water pools, and puddles can NEVER appear over the barren crater edge!
  const cx = GRID_SIZE / 2;
  const cy = GRID_SIZE / 2;
  const dist = Math.hypot(wx - cx, wy - cy);
  const angle = Math.atan2(wy - cy, wx - cx);
  const craterRadius =
    GRID_SIZE / 2 -
    3 +
    Math.sin(angle * 5) * 1.1 +
    Math.cos(angle * 3) * 0.85 +
    Math.sin(angle * 11) * 0.35;

  if (parentTile.type === 'CRATER' || parentTile.isSpire) {
    return {
      type: parentTile.type,
      grassStage: 0,
      subWear: 0,
    };
  }

  if (dist >= craterRadius) {
    return {
      type: r1 > 0.65 ? 'ROCK' : 'BADLANDS',
      grassStage: 0,
      subWear: 0,
    };
  }
  if (dist >= craterRadius - 4.0) {
    return {
      type: 'BADLANDS',
      grassStage: 0,
      subWear: 0,
    };
  }

  // Preserve explicit NEST tiles inside the crater floor
  if (parentTile.type === 'NEST') {
    return {
      type: 'NEST',
      grassStage: 0,
      subWear: 0,
    };
  }

  // 2. Check exact 1x1 distance to lakes and freshwater pools inside the crater floor (scaled for 64x64 map)
  if (state.waterPools && state.waterPools.length > 0) {
    for (let i = 0; i < state.waterPools.length; i++) {
      const pool = state.waterPools[i];
      // Ignore any legacy out-of-bounds water pool near the crater rim
      if (Math.hypot(pool.x - cx, pool.y - cy) >= GRID_SIZE / 2 - 7) continue;
      const dHyp = Math.hypot(wx - pool.x, wy - pool.y);
      const poolRad = Math.min(pool.isLake ? 4.2 : 2.0, pool.radius || (pool.isLake ? 4.0 : 1.8));
      if (pool.isLake) {
        if (dHyp <= poolRad - 0.15) {
          return { type: 'WATER', grassStage: 0, subWear: 0 };
        } else if (dHyp <= poolRad + 1.0) {
          if (parentTile.type === 'PUDDLE') {
            return { type: 'PUDDLE', grassStage: 0, subWear: 0 };
          }
          if (parentTile.subTileTypes?.[subIdx] === 'MUD' || parentTile.type === 'MUD') {
            return { type: 'MUD', grassStage: 0, subWear: 1 };
          }
          const isDirtShore = r1 < 0.45;
          return {
            type: isDirtShore ? 'DIRT' : 'JUNGLE',
            grassStage: isDirtShore ? 0 : 1,
            subWear: 0,
          };
        }
      } else {
        if (dHyp <= poolRad - 0.1) {
          return { type: 'WATER', grassStage: 0, subWear: 0 };
        } else if (dHyp <= poolRad + 0.75) {
          if (parentTile.type === 'PUDDLE') {
            return { type: 'PUDDLE', grassStage: 0, subWear: 0 };
          }
          if (parentTile.subTileTypes?.[subIdx] === 'MUD' || parentTile.type === 'MUD') {
            return { type: 'MUD', grassStage: 0, subWear: 1 };
          }
          return {
            type: r1 < 0.5 ? 'DIRT' : 'JUNGLE',
            grassStage: r1 < 0.5 ? 0 : 1,
            subWear: 0,
          };
        }
      }
    }
  }

  // Honor dynamic tile state transitions inside the crater basin: WATER or PUDDLE
  if (parentTile.type === 'WATER') {
    return { type: 'WATER', grassStage: 0, subWear: 0 };
  }
  if (parentTile.type === 'PUDDLE') {
    return { type: 'PUDDLE', grassStage: 0, subWear: 0 };
  }

  // Check single 1x1 sub-tile trample state FIRST (so trails only affect the 1 sub-tile stepped on, not the 2x2 block!)
  const hasSubTileData =
    Array.isArray(parentTile.subTileWear) || Array.isArray(parentTile.subTileTypes);
  const subType = parentTile.subTileTypes?.[subIdx] ?? null;
  const subWear = hasSubTileData
    ? (parentTile.subTileWear?.[subIdx] ?? 0)
    : (parentTile.trampleWear || 0);

  if (subType === 'MUD' || (!hasSubTileData && parentTile.type === 'MUD')) {
    return { type: 'MUD', grassStage: 0, subWear: 1.0 };
  }
  if (subType === 'DIRT' || subWear >= 0.95) {
    return { type: 'DIRT', grassStage: 0, subWear: 1.0 };
  }

  // 3. Normal Caldera Radial & Regional Corridor Biome Settings at 1x1 resolution (scaled for 64x64 inner basin)
  let type: Tile['type'] = 'JUNGLE';
  let grassStage = 2;

  if (angle >= -Math.PI && angle < -1.1 && dist > 5.5) {
    // North-West: Ancient Conifer Taiga / Boreal Pine Forest
    type = r1 < 0.68 ? 'JUNGLE' : 'DIRT';
    grassStage = r2 < 0.6 ? 2 : 1;
  } else if (angle >= -1.1 && angle < 0.8 && dist > 5.5) {
    // North-East: Deciduous Ancient Oak Woodland
    type = 'JUNGLE';
    grassStage = r2 < 0.65 ? 2 : 3;
  } else if ((angle >= 1.9 || angle < -2.7) && dist > 5.5) {
    // South-West: Birch Grove & Fern Hollow
    type = 'JUNGLE';
    grassStage = 2;
  } else {
    // Central & South: Lush Caldera Meadow & Wild Prairie
    type = 'JUNGLE';
    grassStage = r2 < 0.7 ? 3 : 2;
  }

  // Single 1x1 Sub-Tile Trampling: Only the specific sub-tile stepped on shows broken grass or turns to dirt!
  if (type === 'JUNGLE' && subWear >= 0.18) {
    if (subWear >= 0.95) {
      return { type: 'DIRT', grassStage: 0, subWear };
    }
    return { type: 'JUNGLE', grassStage: 1, subWear };
  }

  // If herbivores grazed or bushes broke down into grass, reflect parentTile's grassStage
  if (type === 'JUNGLE' && parentTile.type === 'JUNGLE' && parentTile.grassStage !== undefined && !hasSubTileData) {
    grassStage = parentTile.grassStage;
  } else if (!hasSubTileData && (parentTile.type as string) === 'DIRT') {
    type = 'DIRT';
    grassStage = 0;
  }

  return { type, grassStage, subWear };
}

/**
 * Renders a dinosaur track graphic that masks grass tiles into exposed dirt (#854d0e / #713f12),
 * offsetting the print geometry to look like either a bipedal tridactyl track or a quadrupedal
 * hind-pes + front-manus trackway depending on species gait.
 */
function drawDinosaurTrackDirtMask(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  scale: number,
  headingRad: number,
  gait: 'bipedal' | 'quadrupedal',
  strideSide: -1 | 1,
  alpha: number,
  uvHighlightColor?: string | null
) {
  ctx.save();
  ctx.translate(cx, cy);
  // Isometric ground projection squash (2:1 width-to-height ratio)
  ctx.scale(1.0, 0.52);
  // Convert world grid heading to isometric screen rotation (+45 deg)
  ctx.rotate(headingRad + Math.PI / 4);

  const clampedAlpha = Math.max(0.22, Math.min(0.98, alpha));
  const dirtRimColor = `rgba(54, 21, 3, ${clampedAlpha * 0.96})`;
  const dirtFillColor = `rgba(120, 68, 12, ${clampedAlpha * 0.98})`;
  const dirtDeepCoreColor = `rgba(38, 16, 4, ${clampedAlpha * 0.98})`;

  const drawSingleBipedalTridactylPrint = (ox: number, oy: number, r: number) => {
    ctx.save();
    ctx.translate(ox, oy);

    // 1. Pressed outer dirt rim masking the grass beneath
    ctx.fillStyle = dirtRimColor;
    ctx.beginPath();
    ctx.ellipse(-r * 0.35, 0, r * 0.95, r * 0.82, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Exposed inner dirt heel pad
    ctx.fillStyle = dirtFillColor;
    ctx.beginPath();
    ctx.ellipse(-r * 0.42, 0, r * 0.62, r * 0.52, 0, 0, Math.PI * 2);
    ctx.fill();

    // 3. Three splayed forward tridactyl toes (middle toe longest, lateral toes angled)
    const toeAngles = [-0.46, 0, 0.46];
    const toeLengths = [r * 0.95, r * 1.22, r * 0.95];
    for (let t = 0; t < 3; t++) {
      ctx.save();
      ctx.rotate(toeAngles[t]);
      ctx.fillStyle = dirtFillColor;
      ctx.beginPath();
      ctx.ellipse(toeLengths[t] * 0.55, 0, toeLengths[t] * 0.55, r * 0.25, 0, 0, Math.PI * 2);
      ctx.fill();

      // Deep claw tip impression
      ctx.fillStyle = dirtDeepCoreColor;
      ctx.beginPath();
      ctx.moveTo(toeLengths[t] * 0.92, -r * 0.14);
      ctx.lineTo(toeLengths[t] * 1.28, 0);
      ctx.lineTo(toeLengths[t] * 0.92, r * 0.14);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    if (uvHighlightColor) {
      ctx.strokeStyle = uvHighlightColor;
      ctx.lineWidth = Math.max(0.8, r * 0.18);
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.85, -0.9, 0.9);
      ctx.stroke();
    }
    ctx.restore();
  };

  const drawSingleQuadrupedalPrintPair = (ox: number, oy: number, r: number, side: -1 | 1) => {
    ctx.save();
    ctx.translate(ox, oy);

    // A. Hind Foot (Pes) — large rounded 4-toed dirt impression
    const pesX = -r * 0.45;
    const pesY = side * r * 0.22;
    ctx.fillStyle = dirtRimColor;
    ctx.beginPath();
    ctx.ellipse(pesX, pesY, r * 0.96, r * 0.86, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = dirtFillColor;
    ctx.beginPath();
    ctx.ellipse(pesX, pesY, r * 0.78, r * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();

    // 4 short blunt forward toe pads on the hind pes
    for (let t = 0; t < 4; t++) {
      const a = -0.54 + (t / 3) * 1.08;
      const tx = pesX + Math.cos(a) * (r * 0.82);
      const ty = pesY + Math.sin(a) * (r * 0.74);
      ctx.fillStyle = dirtDeepCoreColor;
      ctx.beginPath();
      ctx.ellipse(tx, ty, r * 0.26, r * 0.2, a, 0, Math.PI * 2);
      ctx.fill();
    }

    // B. Front Foot (Manus) — offset forward and slightly outward crescent dirt impression
    const manusX = r * 0.78;
    const manusY = side * r * 0.48;
    ctx.fillStyle = dirtRimColor;
    ctx.beginPath();
    ctx.ellipse(manusX, manusY, r * 0.62, r * 0.72, 0.18 * side, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = dirtFillColor;
    ctx.beginPath();
    ctx.ellipse(manusX, manusY, r * 0.48, r * 0.56, 0.18 * side, 0, Math.PI * 2);
    ctx.fill();

    if (uvHighlightColor) {
      ctx.strokeStyle = uvHighlightColor;
      ctx.lineWidth = Math.max(0.8, r * 0.16);
      ctx.beginPath();
      ctx.arc(pesX, pesY, r * 0.75, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  };

  // Offset laterally by strideSide so left/right footsteps form an authentic trackway
  const lateralOffset = strideSide * scale * (gait === 'quadrupedal' ? 0.55 : 0.42);
  if (gait === 'quadrupedal') {
    drawSingleQuadrupedalPrintPair(0, lateralOffset, scale * 1.05, strideSide);
  } else {
    drawSingleBipedalTridactylPrint(0, lateralOffset, scale);
  }

  ctx.restore();
}

/**
 * Renders a single 1x1 isometric tile at the current half-size dimensions using its own 1x1 biome settings.
 */
function drawSingleIsometricSubTile(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  px: number,
  py: number,
  z: number,
  tw: number,
  th: number,
  t: Tile,
  season: string,
  timeOfDay: number,
  subIdx: number,
  sx: number,
  sy: number
) {
  const hx = t.x * 2 + sx;
  const hy = t.y * 2 + sy;
  // Exact center of sub-tile (sx, sy) inside [t.x, t.x + 1] x [t.y, t.y + 1] so ground tiles and 3D objects align 1:1
  const wx = t.x + (sx === 0 ? 0.25 : 0.75);
  const wy = t.y + (sy === 0 ? 0.25 : 0.75);

  const resolved = resolve1x1TileBiome(state, t, hx, hy, wx, wy, subIdx);
  const type = resolved.type;
  const grassStage = resolved.grassStage;
  const subWear = resolved.subWear;

  const tile1x1: Tile = {
    ...t,
    x: hx,
    y: hy,
    type,
    grassStage,
    trampleWear: subWear,
  };

  // Base biome palette
  let topColor = '#15803d'; // default lush prehistoric green
  let rightColor = '#166534';
  let leftColor = '#14532d';
  let topHighlight = 'rgba(255, 255, 255, 0.12)';

  if (type === 'DIRT') {
    topColor = '#854d0e';
    rightColor = '#713f12';
    leftColor = '#58310c';
    topHighlight = 'rgba(254, 240, 138, 0.1)';
  } else if (type === 'MUD') {
    topColor = '#451a03';
    rightColor = '#3b1502';
    leftColor = '#2b0f01';
    topHighlight = 'rgba(255, 255, 255, 0.15)';
  } else if (type === 'BADLANDS') {
    topColor = '#c2410c';
    rightColor = '#9a3412';
    leftColor = '#7c2d12';
    topHighlight = 'rgba(254, 215, 170, 0.12)';
  } else if (type === 'ROCK') {
    topColor = '#64748b';
    rightColor = '#475569';
    leftColor = '#334155';
    topHighlight = 'rgba(241, 245, 249, 0.15)';
  } else if (type === 'WATER') {
    topColor = '#0284c7';
    rightColor = '#0369a1';
    leftColor = '#075985';
    topHighlight = 'rgba(224, 242, 254, 0.25)';
  } else if (type === 'PUDDLE') {
    topColor = '#38bdf8';
    rightColor = '#0284c7';
    leftColor = '#0369a1';
    topHighlight = 'rgba(255, 255, 255, 0.2)';
  } else if (type === 'CRATER') {
    topColor = '#57534e';
    rightColor = '#44403c';
    leftColor = '#292524';
    topHighlight = 'rgba(249, 115, 22, 0.15)';
  } else if (type === 'NEST') {
    topColor = '#a16207';
    rightColor = '#854d0e';
    leftColor = '#713f12';
    topHighlight = 'rgba(254, 240, 138, 0.18)';
  } else if (type === 'JUNGLE') {
    if (grassStage === 3) {
      topColor = '#16a34a';
      rightColor = '#15803d';
      leftColor = '#166534';
      topHighlight = 'rgba(187, 247, 208, 0.15)';
    } else if (grassStage === 2) {
      topColor = '#15803d';
      rightColor = '#166534';
      leftColor = '#14532d';
      topHighlight = 'rgba(187, 247, 208, 0.12)';
    } else if (grassStage === 1) {
      topColor = '#4d7c0f';
      rightColor = '#3f6212';
      leftColor = '#365314';
      topHighlight = 'rgba(217, 249, 157, 0.1)';
    } else {
      topColor = '#65a30d';
      rightColor = '#4d7c0f';
      leftColor = '#3f6212';
      topHighlight = 'rgba(255, 255, 255, 0.08)';
    }
  }

  if (season === 'FALL' && (type === 'JUNGLE' || type === 'DIRT')) {
    topColor = '#b45309';
    rightColor = '#92400e';
    leftColor = '#78350f';
  }

  const s = tw / 80;
  const isWater = type === 'WATER' || type === 'PUDDLE';
  // Only front sub-tiles (left=1, right=2, bottom=3) need deep cliff skirts when elevated
  const isFrontEdge = subIdx >= 1;
  const blockDepth = isFrontEdge ? Math.max(th * 0.45, (z > 0 ? z : 0) + th * 0.75) : th * 0.45;

  const { sprite: tileSprite } = getTileSprite(tile1x1, season);

  // Always draw solid isometric block base first so water, shoreline, and elevated tiles never expose dark background gaps
  if (isFrontEdge && blockDepth > th * 0.2) {
    ctx.fillStyle = rightColor;
    ctx.beginPath();
    ctx.moveTo(px, py + th - z);
    ctx.lineTo(px + tw / 2, py + th / 2 - z);
    ctx.lineTo(px + tw / 2, py + th / 2 - z + blockDepth);
    ctx.lineTo(px, py + th - z + blockDepth);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = leftColor;
    ctx.beginPath();
    ctx.moveTo(px - tw / 2, py + th / 2 - z);
    ctx.lineTo(px, py + th - z);
    ctx.lineTo(px, py + th - z + blockDepth);
    ctx.lineTo(px - tw / 2, py + th / 2 - z + blockDepth);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = topColor;
  ctx.beginPath();
  ctx.moveTo(px, py - z);
  ctx.lineTo(px + tw / 2, py + th / 2 - z);
  ctx.lineTo(px, py + th - z);
  ctx.lineTo(px - tw / 2, py + th / 2 - z);
  ctx.closePath();
  ctx.fill();

  if (isDrawableReady(tileSprite)) {
    const dims = getDrawableDims(tileSprite);
    const is32 = dims.w === 32 && dims.h === 32;
    const drawX = px - tw / 2;
    const drawY = is32 ? py - z - th / 2 : py - z;
    const drawW = tw;
    const drawH = is32 ? tw : tw * (dims.h / dims.w);
    ctx.drawImage(tileSprite, drawX, drawY, drawW, drawH);
  }

  ctx.strokeStyle = topHighlight;
  ctx.lineWidth = Math.max(0.6, 0.75 * s);
  ctx.beginPath();
  ctx.moveTo(px - tw / 2, py + th / 2 - z);
  ctx.lineTo(px, py - z);
  ctx.lineTo(px + tw / 2, py + th / 2 - z);
  ctx.stroke();

  // Biome-specific Surface Textures on each half-size tile (using per-subtile subWear so only the 1x1 sub-tile stepped on changes!)
  if (type === 'JUNGLE' && grassStage === 1 && subWear >= 0.18) {
    // Dinosaur Track Dirt-Mask Graphic: masks worn grass sub-tiles into exposed dirt with alternating stride offsets!
    const wearFrac = Math.min(0.95, Math.max(0.38, subWear));
    const seedAngle = ((hx * 37 + hy * 53 + subIdx * 19) % 360) * (Math.PI / 180);
    const isQuadSub = (hx + hy + subIdx) % 3 === 0;
    const printRadius = Math.max(2.2, tw * 0.14);

    // Base worn dirt path core under the tracks as wear increases
    if (subWear >= 0.42) {
      ctx.fillStyle = `rgba(113, 63, 18, ${(subWear - 0.25) * 0.62})`;
      ctx.beginPath();
      ctx.ellipse(px, py + th * 0.5 - z, tw * 0.28, th * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    drawDinosaurTrackDirtMask(
      ctx,
      px - tw * 0.08,
      py + th * 0.46 - z,
      printRadius,
      seedAngle,
      isQuadSub ? 'quadrupedal' : 'bipedal',
      -1,
      wearFrac
    );
    drawDinosaurTrackDirtMask(
      ctx,
      px + tw * 0.08,
      py + th * 0.54 - z,
      printRadius,
      seedAngle,
      isQuadSub ? 'quadrupedal' : 'bipedal',
      1,
      wearFrac
    );
  } else if (type === 'MUD') {
    // Wet rain-trampled mud sheen
    ctx.fillStyle = 'rgba(28, 10, 2, 0.42)';
    ctx.beginPath();
    ctx.ellipse(px, py + th * 0.5 - z, tw * 0.3, th * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'NEST') {
    const pulse = 0.5 + 0.5 * Math.sin(Date.now() * 0.004 + t.x + t.y + subIdx);
    ctx.strokeStyle = `rgba(52, 211, 153, ${0.22 + pulse * 0.25})`;
    ctx.lineWidth = Math.max(1.0, 1.4 * s);
    ctx.beginPath();
    ctx.ellipse(px, py + th * 0.5 - z, tw * 0.36, th * 0.22, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (type === 'DIRT' || type === 'BADLANDS') {
    const seed = Math.abs(Math.sin(t.x * 17.1 + t.y * 31.7 + subIdx * 7.3) * 100);
    ctx.fillStyle = type === 'BADLANDS' ? 'rgba(124, 45, 18, 0.35)' : 'rgba(88, 49, 12, 0.3)';
    for (let p = 0; p < 2; p++) {
      const pOffX = (Math.sin(seed + p * 2.1) * 0.3) * tw;
      const pOffY = (Math.cos(seed + p * 1.7) * 0.18) * th;
      ctx.beginPath();
      ctx.arc(px + pOffX, py + th * 0.5 - z + pOffY, Math.max(0.7, 1.0 * s), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (type === 'CRATER') {
    ctx.strokeStyle = 'rgba(234, 88, 12, 0.65)';
    ctx.lineWidth = Math.max(0.8, 1.0 * s);
    ctx.beginPath();
    ctx.moveTo(px - tw * 0.15, py + th * 0.45 - z);
    ctx.lineTo(px, py + th * 0.52 - z);
    ctx.lineTo(px + tw * 0.2, py + th * 0.42 - z);
    ctx.stroke();
  }

  if (isWater) {
    const now = Date.now();
    const seed = (t.x * 37 + t.y * 59 + subIdx * 19) % 1000;
    const wave = Math.sin(now * 0.003 + seed * 0.01) * (th * 0.05);
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.4)';
    ctx.lineWidth = Math.max(0.8, 0.85 * s);
    ctx.beginPath();
    ctx.ellipse(px, py + th * 0.5 - z + wave, tw * 0.32, th * 0.2, 0, 0, Math.PI * 2);
    ctx.stroke();

    const isNight = timeOfDay >= 19 || timeOfDay < 5;
    if (isNight) {
      const shimmer = Math.sin(now * 0.003 + seed) * 0.5 + 0.5;
      ctx.fillStyle = `rgba(186, 230, 253, ${0.08 * shimmer})`;
      ctx.beginPath();
      ctx.ellipse(px, py + th * 0.5 - z, tw * 0.30, th * 0.18, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (season === 'WINTER' && type !== 'WATER') {
    ctx.fillStyle = 'rgba(241, 245, 249, 0.42)';
    ctx.beginPath();
    ctx.moveTo(px, py - z);
    ctx.lineTo(px + tw / 2, py + th / 2 - z);
    ctx.lineTo(px, py + th - z);
    ctx.lineTo(px - tw / 2, py + th / 2 - z);
    ctx.closePath();
    ctx.fill();
  }
}

/**
 * Renders an authoritative, rich 2.5D isometric terrain cell subdivided into 4 half-size
 * isometric tiles (2x2 sub-grid of grass, dirt, mud, etc., each half the width and height).
 */
function drawIsometricBlock(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  px: number,
  py: number,
  z: number,
  tw: number,
  th: number,
  t: Tile,
  season: string,
  timeOfDay: number,
  _weather: string,
  _uvActive: boolean,
  _vis: number,
  _totalWind: number,
  _swayPhase: number
) {
  const subTw = tw * 0.5;
  const subTh = th * 0.5;

  // Render 4 individual 1x1 isometric tiles at current half-size in back-to-front painter's order:
  // 0: Top 1x1 tile (sx=0, sy=0) -> screen (px, py)
  drawSingleIsometricSubTile(ctx, state, px, py, z, subTw, subTh, t, season, timeOfDay, 0, 0, 0);
  // 1: Left 1x1 tile (sx=0, sy=1) -> screen (px - tw/4, py + th/4)
  drawSingleIsometricSubTile(ctx, state, px - tw * 0.25, py + th * 0.25, z, subTw, subTh, t, season, timeOfDay, 1, 0, 1);
  // 2: Right 1x1 tile (sx=1, sy=0) -> screen (px + tw/4, py + th/4)
  drawSingleIsometricSubTile(ctx, state, px + tw * 0.25, py + th * 0.25, z, subTw, subTh, t, season, timeOfDay, 2, 1, 0);
  // 3: Bottom 1x1 tile (sx=1, sy=1) -> screen (px, py + th/2)
  drawSingleIsometricSubTile(ctx, state, px, py + th * 0.5, z, subTw, subTh, t, season, timeOfDay, 3, 1, 1);

  // Crater March GDD: Deep directional Mud/Clay Trenches carved across the cell by heavy apex stampedes
  if (t.mudTrenchDepth && t.mudTrenchDepth > 0.05) {
    const s = tw / 160;
    const depthAlpha = Math.min(0.82, t.mudTrenchDepth * 0.78);
    const angle = (t.mudTrenchAngle || 0) + Math.PI / 4;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle) * 0.5;
    const len = tw * 0.34;
    const cxTile = px;
    const cyTile = py + th * 0.5 - z;

    ctx.save();
    ctx.strokeStyle = `rgba(28, 12, 4, ${depthAlpha})`;
    ctx.lineWidth = Math.max(2.2, 4.2 * s * t.mudTrenchDepth);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cxTile - cosA * len, cyTile - sinA * len);
    ctx.lineTo(cxTile + cosA * len, cyTile + sinA * len);
    ctx.stroke();

    ctx.strokeStyle = `rgba(180, 130, 90, ${depthAlpha * 0.45})`;
    ctx.lineWidth = Math.max(1.0, 1.4 * s);
    ctx.beginPath();
    ctx.moveTo(cxTile - cosA * len, cyTile - sinA * len - 1.5 * s);
    ctx.lineTo(cxTile + cosA * len, cyTile + sinA * len - 1.5 * s);
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Renders the selected character's vision cone on the isometric terrain,
 * factoring in max view range divided by visibility clearance (fog, night, rain),
 * along with the UV sensory field and range markers.
 */
function renderVisionCone(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  focusedDino: Dino,
  cone: CharacterVisionCone,
  ox: number,
  oy: number,
  tw: number,
  th: number,
  uvActive: boolean
) {
  ctx.save();

  const isNight = state.timeOfDay >= 18 || state.timeOfDay < 6;
  const isDusk = state.timeOfDay >= 17 && state.timeOfDay < 18;

  // Origin position in screen space
  const originGridX = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(cone.originX)));
  const originGridY = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(cone.originY)));
  const originZ = (state.grid[originGridX]?.[originGridY]?.z || 0) * (th / 4);
  const startPx = ox + (cone.originX - cone.originY) * (tw / 2);
  const startPy = oy + (cone.originX + cone.originY) * (th / 2) - originZ;

  // 1. Draw 360-degree near-field peripheral awareness (subtle & transparent)
  ctx.save();
  ctx.beginPath();
  const prw = cone.peripheralRadius * (tw / 2);
  const prh = cone.peripheralRadius * (th / 2);
  ctx.ellipse(startPx, startPy, prw, prh, 0, 0, Math.PI * 2);
  ctx.fillStyle = uvActive ? 'rgba(168, 85, 247, 0.05)' : 'rgba(56, 189, 248, 0.04)';
  ctx.fill();
  const isNightVision = isNight;
  if (!isNightVision) {
    ctx.strokeStyle = uvActive ? 'rgba(192, 132, 252, 0.22)' : 'rgba(56, 189, 248, 0.18)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 5]);
    ctx.stroke();
  }
  ctx.restore();

  // 2. Build Vision Cone Polygon in screen isometric space
  const numSteps = 40;
  const leftAngle = cone.heading - cone.fovAngle / 2;
  const rightAngle = cone.heading + cone.fovAngle / 2;
  const arcPoints: { px: number; py: number; gx: number; gy: number }[] = [];

  for (let i = 0; i <= numSteps; i++) {
    const angle = leftAngle + (rightAngle - leftAngle) * (i / numSteps);
    const gx = cone.originX + Math.cos(angle) * cone.effectiveDistance;
    const gy = cone.originY + Math.sin(angle) * cone.effectiveDistance;
    const apx = ox + (gx - gy) * (tw / 2);
    const apy = oy + (gx + gy) * (th / 2) - originZ;
    arcPoints.push({ px: apx, py: apy, gx, gy });
  }

  // Vision cone path
  ctx.beginPath();
  ctx.moveTo(startPx, startPy);
  for (const pt of arcPoints) {
    ctx.lineTo(pt.px, pt.py);
  }
  ctx.closePath();

  // Gradient fill for vision cone - much more transparent, smoothly feathering to 0 alpha at the far edge
  const midPt = arcPoints[Math.floor(arcPoints.length / 2)];
  const endGradX = midPt && Math.hypot(midPt.px - startPx, midPt.py - startPy) > 2 ? midPt.px : startPx + 10;
  const endGradY = midPt && Math.hypot(midPt.px - startPx, midPt.py - startPy) > 2 ? midPt.py : startPy + 10;
  const coneGrad = ctx.createLinearGradient(startPx, startPy, endGradX, endGradY);
  if (isNightVision) {
    // Subtle luminous nocturnal night-vision beam
    coneGrad.addColorStop(0, 'rgba(52, 211, 153, 0.20)');
    coneGrad.addColorStop(0.35, 'rgba(16, 185, 129, 0.13)');
    coneGrad.addColorStop(0.70, 'rgba(5, 150, 105, 0.06)');
    coneGrad.addColorStop(0.92, 'rgba(16, 185, 129, 0.02)');
    coneGrad.addColorStop(1, 'rgba(16, 185, 129, 0.0)');
  } else if (uvActive) {
    // Subtle Bioluminescent Ultraviolet spectral vision
    coneGrad.addColorStop(0, 'rgba(192, 132, 252, 0.18)');
    coneGrad.addColorStop(0.35, 'rgba(6, 182, 212, 0.11)');
    coneGrad.addColorStop(0.75, 'rgba(59, 130, 246, 0.05)');
    coneGrad.addColorStop(0.92, 'rgba(168, 85, 247, 0.015)');
    coneGrad.addColorStop(1, 'rgba(168, 85, 247, 0.0)');
  } else {
    // Daylight clear / tactical vision cone - soft, transparent tint
    coneGrad.addColorStop(0, 'rgba(14, 165, 233, 0.16)');
    coneGrad.addColorStop(0.40, 'rgba(56, 189, 248, 0.10)');
    coneGrad.addColorStop(0.75, 'rgba(56, 189, 248, 0.045)');
    coneGrad.addColorStop(0.92, 'rgba(56, 189, 248, 0.015)');
    coneGrad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
  }
  ctx.fillStyle = coneGrad;
  ctx.fill();

  // Subtle lateral side guide lines (from origin to arc edges)
  if (arcPoints.length >= 2) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(startPx, startPy);
    ctx.lineTo(arcPoints[0].px, arcPoints[0].py);
    ctx.moveTo(startPx, startPy);
    ctx.lineTo(arcPoints[arcPoints.length - 1].px, arcPoints[arcPoints.length - 1].py);
    ctx.strokeStyle = uvActive ? 'rgba(192, 132, 252, 0.28)' : isNightVision ? 'rgba(52, 211, 153, 0.25)' : 'rgba(56, 189, 248, 0.26)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([6, 5]);
    ctx.stroke();
    ctx.restore();
  }

  // 3. Range Arc Rings (at 50% only, subtle transparency)
  const rangeFractions = [0.5];
  for (const frac of rangeFractions) {
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i <= numSteps; i++) {
      const angle = leftAngle + (rightAngle - leftAngle) * (i / numSteps);
      const gx = cone.originX + Math.cos(angle) * (cone.effectiveDistance * frac);
      const gy = cone.originY + Math.sin(angle) * (cone.effectiveDistance * frac);
      const clGx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(gx)));
      const clGy = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(gy)));
      const gz = (state.grid[clGx]?.[clGy]?.z || 0) * (th / 4);
      const apx = ox + (gx - gy) * (tw / 2);
      const apy = oy + (gx + gy) * (th / 2) - gz;
      if (i === 0) ctx.moveTo(apx, apy);
      else ctx.lineTo(apx, apy);
    }
    ctx.strokeStyle = uvActive ? 'rgba(232, 121, 249, 0.24)' : isNightVision ? 'rgba(52, 211, 153, 0.24)' : 'rgba(56, 189, 248, 0.24)';
    ctx.lineWidth = 1.0;
    ctx.setLineDash([5, 5]);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Animated Sweep Line across the cone - omitted at night
  if (!isNightVision && cone.effectiveDistance > 0) {
    const sweepProgress = (Date.now() % 2800) / 2800;
    const sweepAngle = leftAngle + (rightAngle - leftAngle) * (Math.sin(sweepProgress * Math.PI * 2) * 0.5 + 0.5);
    const swGx = cone.originX + Math.cos(sweepAngle) * cone.effectiveDistance;
    const swGy = cone.originY + Math.sin(sweepAngle) * cone.effectiveDistance;
    const swClx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(swGx)));
    const swCly = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(swGy)));
    const swZ = (state.grid[swClx]?.[swCly]?.z || 0) * (th / 4);
    const swPx = ox + (swGx - swGy) * (tw / 2);
    const swPy = oy + (swGx + swGy) * (th / 2) - swZ;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(startPx, startPy);
    ctx.lineTo(swPx, swPy);
    ctx.strokeStyle = uvActive ? 'rgba(236, 72, 153, 0.28)' : 'rgba(125, 211, 252, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  // 5. Pulsing UV Sensory Range Circle - omitted at night so beam has NO outlines
  if (!isNightVision && (uvActive || isDusk) && cone.uvRange > 0) {
    ctx.save();
    const uvPulse = 1.0 + Math.sin(Date.now() * 0.004) * 0.04;
    const uvRadiusW = cone.uvRange * (tw / 2) * uvPulse;
    const uvRadiusH = cone.uvRange * (th / 2) * uvPulse;
    ctx.beginPath();
    ctx.ellipse(startPx, startPy, uvRadiusW, uvRadiusH, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([8, 6]);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Renders a softer atmospheric shade effect outside of the active character's vision cone
 * and peripheral awareness circle so the FOV is clear without making the surrounding world too dark.
 */
function renderOutsideVisionShade(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  focusedDino: Dino,
  cone: CharacterVisionCone,
  ox: number,
  oy: number,
  tw: number,
  th: number,
  isLivePlayerView: boolean
) {
  ctx.save();
  const canvasW = ctx.canvas.width || state.CANVAS_W || window.innerWidth;
  const canvasH = ctx.canvas.height || state.CANVAS_H || window.innerHeight;

  const originGridX = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(cone.originX)));
  const originGridY = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(cone.originY)));
  const originZ = (state.grid[originGridX]?.[originGridY]?.z || 0) * (th / 4);
  const startPx = ox + (cone.originX - cone.originY) * (tw / 2);
  const startPy = oy + (cone.originX + cone.originY) * (th / 2) - originZ;

  const effDist = Math.max(0, cone.effectiveDistance || 0);
  const periphDist = Math.max(0.85, cone.peripheralRadius || 1.2);
  const maxConeScreenRadius = Math.max(120, Math.max(effDist, periphDist) * (tw * 0.65));

  ctx.beginPath();
  // Outer viewport bounding rectangle
  ctx.rect(0, 0, canvasW, canvasH);

  // Inner cutout: single non-self-intersecting keyhole polygon on the character's isometric plane
  // (Using originZ avoids vertical step-discontinuities at water/cliff edges that would self-intersect the evenodd fill!)
  if (effDist > periphDist && cone.fovAngle > 0.05) {
    const leftAngle = cone.heading - cone.fovAngle / 2;
    const rightAngle = cone.heading + cone.fovAngle / 2;
    const numConeSteps = 40;
    const numBackSteps = 32;

    // 1. Trace forward vision cone arc from leftAngle to rightAngle at effectiveDistance
    for (let i = 0; i <= numConeSteps; i++) {
      const angle = leftAngle + (rightAngle - leftAngle) * (i / numConeSteps);
      const gx = cone.originX + Math.cos(angle) * effDist;
      const gy = cone.originY + Math.sin(angle) * effDist;
      const px = ox + (gx - gy) * (tw / 2);
      const py = oy + (gx + gy) * (th / 2) - originZ;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }

    // 2. Trace rear peripheral awareness arc from rightAngle around the back to leftAngle + 2π
    const endBackAngle = leftAngle + Math.PI * 2;
    for (let j = 0; j <= numBackSteps; j++) {
      const angle = rightAngle + (endBackAngle - rightAngle) * (j / numBackSteps);
      const gx = cone.originX + Math.cos(angle) * periphDist;
      const gy = cone.originY + Math.sin(angle) * periphDist;
      const px = ox + (gx - gy) * (tw / 2);
      const py = oy + (gx + gy) * (th / 2) - originZ;
      ctx.lineTo(px, py);
    }
    ctx.closePath();
  } else {
    // Eyes closed / napping: small soft awareness spot right around the sleeping character
    const sleepSteps = 24;
    const sleepRad = Math.max(1.1, (focusedDino.size || 0.8) * 1.2);
    for (let i = 0; i <= sleepSteps; i++) {
      const angle = (i / sleepSteps) * Math.PI * 2;
      const gx = cone.originX + Math.cos(angle) * sleepRad;
      const gy = cone.originY + Math.sin(angle) * sleepRad;
      const px = ox + (gx - gy) * (tw / 2);
      const py = oy + (gx + gy) * (th / 2) - originZ;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  // Radial shade gradient outside the vision cone: guaranteed valid radii so Canvas 2D never flashes black
  const safeStartPx = Number.isFinite(startPx) ? startPx : canvasW * 0.5;
  const safeStartPy = Number.isFinite(startPy) ? startPy : canvasH * 0.5;
  const outerShadeRadius = Math.max(200, Math.max(canvasW, canvasH) * 0.75);
  const innerShadeRadius = Math.max(16, Math.min(outerShadeRadius * 0.35, periphDist * (tw * 0.35)));
  const midStopOffset = Math.max(
    0.08,
    Math.min(0.85, Number.isFinite(maxConeScreenRadius / outerShadeRadius) ? maxConeScreenRadius / outerShadeRadius : 0.45)
  );

  const shadeGrad = ctx.createRadialGradient(
    safeStartPx,
    safeStartPy,
    innerShadeRadius,
    safeStartPx,
    safeStartPy,
    outerShadeRadius
  );
  const innerShadeAlpha = isLivePlayerView ? 0.22 : 0.16;
  const midShadeAlpha = isLivePlayerView ? 0.34 : 0.26;
  const outerShadeAlpha = isLivePlayerView ? 0.46 : 0.36;

  shadeGrad.addColorStop(0, `rgba(6, 11, 24, ${innerShadeAlpha})`);
  shadeGrad.addColorStop(midStopOffset, `rgba(6, 11, 24, ${midShadeAlpha})`);
  shadeGrad.addColorStop(1, `rgba(4, 8, 18, ${outerShadeAlpha})`);

  ctx.fillStyle = shadeGrad;
  ctx.fill('evenodd');
  ctx.restore();
}

/**
 * Luminous Night Vision illumination beam that cuts through atmospheric darkness
 * to make the focused character's field of view bright and clearly visible at night.
 */
function renderNightVisionIllumination(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  d: Dino,
  cone: CharacterVisionCone,
  ox: number,
  oy: number,
  tw: number,
  th: number
) {
  ctx.save();
  const startGz = (state.grid[Math.floor(d.x)]?.[Math.floor(d.y)]?.z || 0) * (th / 4);
  const startPx = ox + (d.x - d.y) * (tw / 2);
  const startPy = oy + (d.x + d.y) * (th / 2) - startGz;

  const numSteps = 24;
  const leftAngle = cone.heading - cone.fovAngle / 2;
  const rightAngle = cone.heading + cone.fovAngle / 2;
  const arcPoints: { px: number; py: number }[] = [];

  for (let i = 0; i <= numSteps; i++) {
    const angle = leftAngle + (rightAngle - leftAngle) * (i / numSteps);
    const gx = cone.originX + Math.cos(angle) * cone.effectiveDistance;
    const gy = cone.originY + Math.sin(angle) * cone.effectiveDistance;
    const apx = ox + (gx - gy) * (tw / 2);
    const apy = oy + (gx + gy) * (th / 2) - startGz;
    arcPoints.push({ px: apx, py: apy });
  }

  ctx.beginPath();
  ctx.moveTo(startPx, startPy);
  for (const pt of arcPoints) ctx.lineTo(pt.px, pt.py);
  ctx.closePath();

  // Subtle additive night vision beam that pierces through darkness
  ctx.globalCompositeOperation = 'lighter';
  const midPt = arcPoints[Math.floor(arcPoints.length / 2)];
  const endGradX = midPt && Math.hypot(midPt.px - startPx, midPt.py - startPy) > 2 ? midPt.px : startPx + 10;
  const endGradY = midPt && Math.hypot(midPt.px - startPx, midPt.py - startPy) > 2 ? midPt.py : startPy + 10;
  const grad = ctx.createLinearGradient(startPx, startPy, endGradX, endGradY);
  grad.addColorStop(0, 'rgba(52, 211, 153, 0.18)');
  grad.addColorStop(0.4, 'rgba(16, 185, 129, 0.10)');
  grad.addColorStop(0.75, 'rgba(5, 150, 105, 0.04)');
  grad.addColorStop(0.92, 'rgba(16, 185, 129, 0.015)');
  grad.addColorStop(1, 'rgba(16, 185, 129, 0.0)');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
}

function renderPure3DPerspectiveOverlay(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  state: GameState,
  uiHidden: boolean,
  overlayCtx?: CanvasRenderingContext2D | null
) {
  // 1. Trigger 3D WebGL scene update & camera matrix calculation first
  if (typeof (state as any).renderThreeOverlaySync === 'function') {
    (state as any).renderThreeOverlaySync(performance.now());
  }

  // Clear both 2D canvases (background 2D canvas stays transparent so the 3D WebGL canvas shines cleanly)
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (overlayCtx && overlayCtx !== ctx) {
    overlayCtx.setTransform(1, 0, 0, 1, 0, 0);
    overlayCtx.clearRect(0, 0, overlayCtx.canvas.width, overlayCtx.canvas.height);
  }

  const targetTagCtx = overlayCtx || ctx;
  const logicalW = Math.max(1, state.CANVAS_W || targetTagCtx.canvas.clientWidth || targetTagCtx.canvas.width);
  const logicalH = Math.max(1, state.CANVAS_H || targetTagCtx.canvas.clientHeight || targetTagCtx.canvas.height);
  const dprScaleX = targetTagCtx.canvas.width / logicalW;
  const dprScaleY = targetTagCtx.canvas.height / logicalH;
  targetTagCtx.setTransform(dprScaleX, 0, 0, dprScaleY, 0, 0);
  targetTagCtx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in targetTagCtx) {
    (targetTagCtx as any).imageSmoothingQuality = 'high';
  }
  const isDesktopHud = logicalW >= 1024;

  const project3D = (state as any)._threeProjectToScreen as
    | ((tx: number, ty: number, extraWorldY?: number) => { px: number; py: number; visible: boolean; scale: number; dist: number })
    | undefined;
  if (!project3D || uiHidden) return;

  const tHour = state.timeOfDay;
  const isNight = tHour >= 19 || tHour < 5;
  const isDusk = tHour >= 17 && tHour < 19;
  const uvActive =
    state.uvVisionMode === 'ON' ||
    (state.uvVisionMode !== 'OFF' && (isNight || isDusk || state.weather === 'RAIN' || state.weather === 'STORM'));

  const focusedDino = state.focusedId ? state.dinos.find((d) => d.id === state.focusedId) : null;
  const focusedCone = focusedDino ? getCharacterVisionCone(focusedDino, state, uvActive) : null;
  const isLivePlayerView = Boolean(
    focusedDino &&
      focusedDino.playerControlledUntil &&
      Date.now() < focusedDino.playerControlledUntil &&
      focusedCone
  );

  const nowCheckMs = state.serverNowMs || Date.now();
  if ((state as any).sniffActiveUntil && nowCheckMs >= (state as any).sniffActiveUntil) {
    (state as any).sniffActiveUntil = 0;
    if (state.activeSenses) state.activeSenses.smell = false;
  }
  if (focusedDino && focusedDino.sniffActiveUntil && nowCheckMs >= focusedDino.sniffActiveUntil) {
    focusedDino.sniffActiveUntil = 0;
    if (state.activeSenses && !(state as any).sniffActiveUntil) {
      state.activeSenses.smell = false;
    }
  }

  const isSmellActive = Boolean(
    (state.activeSenses && state.activeSenses.smell) ||
      (focusedDino && focusedDino.sniffActiveUntil && focusedDino.sniffActiveUntil > nowCheckMs)
  );
  if (isSmellActive && focusedDino) {
    const minCalorieRevealUntil = nowCheckMs + 45000;
    if (!((state as any).sniffCalorieRevealUntil > minCalorieRevealUntil)) {
      (state as any).sniffCalorieRevealUntil = minCalorieRevealUntil;
    }
    (state as any).sniffCalorieOrigin = {
      x: focusedDino.x,
      y: focusedDino.y,
      radius: 44,
    };
  }
  const calorieRevealUntilMs = Math.max(
    Number((state as any).sniffCalorieRevealUntil || 0),
    Number((focusedDino as any)?.sniffCalorieRevealUntil || 0)
  );
  const isCalorieRevealActive = isSmellActive || calorieRevealUntilMs > nowCheckMs;

  // Helper to strictly verify whether a nest is truly the focused dinosaur's own Home Nest
  // (Never treat a different pack's or different subspecies' nearby nest as the player's Home Nest!)
  const isTrueHomeNestForDino = (dino: Dino | null | undefined, nest: any): boolean => {
    if (!dino || !nest) return false;
    if (dino.packId && nest.packId) {
      return dino.packId === nest.packId;
    }
    if (!dino.packId && !nest.packId && dino.homeNest) {
      const sameSub = !nest.subspecies || !dino.subspecies || nest.subspecies === dino.subspecies;
      return (
        sameSub &&
        Math.hypot((dino.homeNest.x ?? -999) - nest.x, (dino.homeNest.y ?? -999) - nest.y) <= 2.5
      );
    }
    return false;
  };

  // =============================================================
  // 1. OLFACTORY SCENT COMPASS RIBBONS IN 3D PERSPECTIVE
  //    Shows only relevant info for:
  //    - Your Diet (Herbivore flora, Piscivore fish, Spinosaurus fish+meat, Carnivore fresh meat/critters)
  //    - Your True Home Nest
  //    - Other Nests (never misidentified as Home Nest)
  //    - Other Characters' Scent (living non-mud-masked characters + scent trails)
  // =============================================================
  if (isSmellActive && focusedDino) {
    const refX = focusedDino.x;
    const refY = focusedDino.y;
    const refDiet = focusedDino.species || 'carnivore';
    const isSpino = focusedDino.subspecies === 'Spinosaurus';
    const charProj = project3D(refX, refY, 10);
    const charSx = charProj.visible ? charProj.px : state.CANVAS_W * 0.5;
    const charSy = charProj.visible ? charProj.py : state.CANVAS_H * 0.62;

    interface ScentTarget3D {
      x: number;
      y: number;
      category: 'home_nest' | 'other_nest' | 'food' | 'character' | 'water';
      colorRgb: string;
      icon: string;
      cal?: number;
      dist: number;
      strength: number;
    }
    const scentTargets: ScentTarget3D[] = [];
    const maxScentRadius = 42;
    const CLOSE_CALORIE_RANGE_TILES = 6.5;

    // A. True Home Nest & Other Nests
    let addedHomeNest = false;
    if (state.nests) {
      for (const nest of state.nests) {
        const nx = Math.floor(nest.x) + 0.5;
        const ny = Math.floor(nest.y) + 0.5;
        const d = Math.hypot(nx - refX, ny - refY);
        const isHome = isTrueHomeNestForDino(focusedDino, nest);
        if (isHome) {
          addedHomeNest = true;
          scentTargets.push({
            x: nx,
            y: ny,
            category: 'home_nest',
            colorRgb: '250, 204, 21',
            icon: '🏠',
            dist: d,
            strength: 2.6,
          });
        } else if (d <= maxScentRadius) {
          scentTargets.push({
            x: nx,
            y: ny,
            category: 'other_nest',
            colorRgb: '251, 146, 60',
            icon: '🪺',
            dist: d,
            strength: 1.35,
          });
        }
      }
    }
    if (!addedHomeNest && focusedDino.homeNest) {
      const hx = focusedDino.homeNest.x;
      const hy = focusedDino.homeNest.y;
      const hd = Math.hypot(hx - refX, hy - refY);
      scentTargets.push({
        x: hx,
        y: hy,
        category: 'home_nest',
        colorRgb: '250, 204, 21',
        icon: '🏠',
        dist: hd,
        strength: 2.6,
      });
    }

    // B. Other Characters' Scent (living non-mud-masked dinosaurs + rival scent trails)
    for (const other of state.dinos) {
      if (other.id === focusedDino.id || other.dead || other.health <= 0) continue;
      if ((other.mudCoatTimer || 0) > 0) continue; // Zero scent when mud-masked
      const d = Math.hypot(other.x - refX, other.y - refY);
      if (d <= maxScentRadius) {
        const isPackmate = Boolean(focusedDino.packId && other.packId && focusedDino.packId === other.packId);
        scentTargets.push({
          x: other.x,
          y: other.y,
          category: 'character',
          colorRgb: isPackmate ? '56, 189, 248' : '192, 132, 252',
          icon: '🐾',
          dist: d,
          strength: isPackmate ? 1.5 : 1.65,
        });
      }
    }
    if (state.scentMarks) {
      for (const sm of state.scentMarks) {
        if (focusedDino.packId && sm.packId === focusedDino.packId) continue;
        const d = Math.hypot(sm.x - refX, sm.y - refY);
        if (d <= 28) {
          scentTargets.push({
            x: sm.x,
            y: sm.y,
            category: 'character',
            colorRgb: '168, 85, 247',
            icon: '👣',
            dist: d,
            strength: 1.15,
          });
        }
      }
    }

    // C. Diet-Specific Food Sources Only (exclude decayed/rotten meat and broken/spoiled flora)
    if (refDiet === 'herbivore') {
      if (state.trees) {
        for (const tr of state.trees) {
          if (
            tr.type === 'poop' ||
            tr.type === 'log' ||
            tr.isSpoiled ||
            tr.trampleMode === 'run' ||
            (tr.calories !== undefined && tr.calories <= 0)
          ) {
            continue;
          }
          const d = Math.hypot(tr.x - refX, tr.y - refY);
          if (d <= maxScentRadius) {
            (tr as any).sniffCalorieRevealUntil = Math.max(
              Number((tr as any).sniffCalorieRevealUntil || 0),
              nowCheckMs + 45000
            );
            const baseCal = getFloraBaseCalories(tr.type);
            const maxCal = tr.maxCalories || (tr.isHighQuality ? Math.round(baseCal * 1.6) : baseCal);
            const remCal = Math.max(0, Math.round(tr.calories ?? maxCal));
            const foodIcon =
              tr.type === 'melon' || tr.type === 'melon_patch'
                ? '🍉'
                : tr.type === 'berry' || tr.type === 'berry_bush'
                  ? '🫐'
                  : tr.type === 'flower'
                    ? '🌸'
                    : tr.type === 'mushroom'
                      ? '🍄'
                      : tr.type === 'grass'
                        ? '🌾'
                        : '🌿';
            scentTargets.push({
              x: tr.x,
              y: tr.y,
              category: 'food',
              colorRgb: '52, 211, 153',
              icon: foodIcon,
              cal: remCal,
              dist: d,
              strength: tr.isHighQuality ? 1.6 : 1.25,
            });
          }
        }
      }
    } else if (refDiet === 'piscivore') {
      if (state.fishes) {
        for (const f of state.fishes) {
          const d = Math.hypot(f.x - refX, f.y - refY);
          if (d <= maxScentRadius) {
            (f as any).sniffCalorieRevealUntil = Math.max(
              Number((f as any).sniffCalorieRevealUntil || 0),
              nowCheckMs + 45000
            );
            const remCal = Math.max(10, Math.round((f as any).calories ?? (f.isHighQuality ? 110 : 75)));
            scentTargets.push({
              x: f.x,
              y: f.y,
              category: 'food',
              colorRgb: '56, 189, 248',
              icon: '🐟',
              cal: remCal,
              dist: d,
              strength: f.isHighQuality ? 1.7 : 1.35,
            });
          }
        }
      }
      if (state.prey) {
        for (const p of state.prey) {
          if ((p.calories ?? 0) <= 0 || p.isRotten) continue;
          const isFish =
            p.foodCategory === 'fish' ||
            (p.corpseType as string) === 'fish' ||
            p.subspecies === 'fish';
          const isMeat = !p.foodCategory || p.foodCategory === 'meat';
          if (!isFish && !(isSpino && isMeat)) continue;
          const d = Math.hypot(p.x - refX, p.y - refY);
          if (d <= maxScentRadius) {
            (p as any).sniffCalorieRevealUntil = Math.max(
              Number((p as any).sniffCalorieRevealUntil || 0),
              nowCheckMs + 45000
            );
            const remCal = Math.max(0, Math.round(p.calories ?? 0));
            scentTargets.push({
              x: p.x,
              y: p.y,
              category: 'food',
              colorRgb: isFish ? '56, 189, 248' : '244, 63, 94',
              icon: isFish ? '🐟' : '🥩',
              cal: remCal,
              dist: d,
              strength: 1.5,
            });
          }
        }
      }
      // Live wild animals have no overhead name tags or calorie badges; they only become meat sources once killed
    } else {
      // Carnivore diet: Fresh meat carcasses (live wild animals must be hunted & killed before becoming meat sources)
      if (state.prey) {
        for (const p of state.prey) {
          if (
            (p.calories ?? 0) <= 0 ||
            p.isRotten ||
            p.foodCategory === 'bark' ||
            p.foodCategory === 'spoiled_vegetation'
          ) {
            continue;
          }
          const d = Math.hypot(p.x - refX, p.y - refY);
          if (d <= maxScentRadius) {
            (p as any).sniffCalorieRevealUntil = Math.max(
              Number((p as any).sniffCalorieRevealUntil || 0),
              nowCheckMs + 45000
            );
            const remCal = Math.max(0, Math.round(p.calories ?? 0));
            scentTargets.push({
              x: p.x,
              y: p.y,
              category: 'food',
              colorRgb: '244, 63, 94',
              icon: '🥩',
              cal: remCal,
              dist: d,
              strength: 1.65,
            });
          }
        }
      }
    }

    // D. Water Sources (shown when thirsty < 85% or when a lake is nearby)
    if ((focusedDino.thirst ?? 100) < 85 && state.waterPools) {
      for (const wp of state.waterPools) {
        const d = Math.hypot(wp.x - refX, wp.y - refY);
        if (d <= maxScentRadius) {
          scentTargets.push({
            x: wp.x,
            y: wp.y,
            category: 'water',
            colorRgb: '56, 189, 248',
            icon: '💧',
            dist: d,
            strength: wp.isLake ? 1.55 : 1.15,
          });
        }
      }
    }

    const bestTargets: ScentTarget3D[] = [];
    const homeNode = scentTargets.find((n) => n.category === 'home_nest');
    if (homeNode && homeNode.dist >= 0.8) bestTargets.push(homeNode);
    const cats: ScentTarget3D['category'][] = ['food', 'character', 'other_nest', 'water'];
    for (const c of cats) {
      const matches = scentTargets
        .filter((n) => n.category === c && n.dist >= 1.2)
        .sort((a, b) => a.dist - b.dist);
      if (matches[0]) bestTargets.push(matches[0]);
      if ((c === 'food' || c === 'character') && matches[1]) {
        bestTargets.push(matches[1]);
      }
    }

    const animT = Date.now() * 0.001;
    const camYaw = Number((state as any).cameraWorldYaw) || 0;

    targetTagCtx.save();
    for (let idx = 0; idx < bestTargets.length; idx++) {
      const target = bestTargets[idx];
      const tProj = project3D(target.x, target.y, 12);

      let dirX = 0;
      let dirY = -1;
      let screenDist = 140;

      if (tProj.visible) {
        const dx = tProj.px - charSx;
        const dy = tProj.py - charSy;
        screenDist = Math.hypot(dx, dy);
        if (screenDist > 12) {
          dirX = dx / screenDist;
          dirY = dy / screenDist;
        }
      } else {
        // Off-screen or behind camera: compute 3D camera-relative compass direction
        const worldAngle = Math.atan2(target.y - refY, target.x - refX);
        const relAngle = worldAngle - camYaw;
        // relAngle=0 is forward (up on screen: dirX=0, dirY=-1), +pi/2 is right (dirX=+1, dirY=0)
        dirX = Math.sin(relAngle);
        dirY = -Math.cos(relAngle);
        screenDist = 165;
      }

      if (screenDist < 18) continue;
      const perpX = -dirY;
      const perpY = dirX;
      const startDist = Math.min(screenDist, 145);
      const endDist = 28;

      const startX = charSx + dirX * startDist;
      const startY = charSy + dirY * startDist;
      const endX = charSx + dirX * endDist;
      const endY = charSy + dirY * endDist;

      const wavePhase = animT * 3.0 + idx * 1.3;
      const waveAmp = 11;
      const mid1X = charSx + dirX * (startDist * 0.68) + perpX * Math.sin(wavePhase) * waveAmp;
      const mid1Y = charSy + dirY * (startDist * 0.68) + perpY * Math.sin(wavePhase) * waveAmp;
      const mid2X = charSx + dirX * (startDist * 0.36) - perpX * Math.cos(wavePhase) * (waveAmp * 0.7);
      const mid2Y = charSy + dirY * (startDist * 0.36) - perpY * Math.cos(wavePhase) * (waveAmp * 0.7);

      const grad = targetTagCtx.createLinearGradient(startX, startY, endX, endY);
      grad.addColorStop(0, `rgba(${target.colorRgb}, 0.9)`);
      grad.addColorStop(0.65, `rgba(${target.colorRgb}, 0.45)`);
      grad.addColorStop(1, `rgba(${target.colorRgb}, 0.08)`);

      targetTagCtx.strokeStyle = grad;
      targetTagCtx.lineWidth = target.category === 'home_nest' ? 3.2 : 2.2;
      targetTagCtx.lineCap = 'round';
      targetTagCtx.beginPath();
      targetTagCtx.moveTo(startX, startY);
      targetTagCtx.bezierCurveTo(mid1X, mid1Y, mid2X, mid2Y, endX, endY);
      targetTagCtx.stroke();

      const arrowLen = 8;
      targetTagCtx.fillStyle = `rgba(${target.colorRgb}, 0.95)`;
      targetTagCtx.beginPath();
      targetTagCtx.moveTo(startX + dirX * arrowLen, startY + dirY * arrowLen);
      targetTagCtx.lineTo(startX - dirX * 2 + perpX * 5, startY - dirY * 2 + perpY * 5);
      targetTagCtx.lineTo(startX - dirX * 2 - perpX * 5, startY - dirY * 2 - perpY * 5);
      targetTagCtx.closePath();
      targetTagCtx.fill();

      // Simplified Sniff Compass Badge: Icon-only by default; show calories ONLY when close to food
      const showCloseCal =
        target.category === 'food' &&
        typeof target.cal === 'number' &&
        target.dist <= CLOSE_CALORIE_RANGE_TILES;
      if (showCloseCal) {
        const tagText = `${target.icon} ${target.cal}`;
        targetTagCtx.font = `bold ${isDesktopHud ? 12 : 11}px ui-sans-serif, system-ui, sans-serif`;
        const twText = targetTagCtx.measureText(tagText).width;
        const bw = twText + 12;
        const bh = isDesktopHud ? 22 : 19;
        const bx = Math.max(bw * 0.5 + 8, Math.min(state.CANVAS_W - bw * 0.5 - 8, startX + dirX * 18));
        const by = Math.max(bh * 0.5 + 8, Math.min(state.CANVAS_H - bh * 0.5 - 8, startY + dirY * 18));

        targetTagCtx.fillStyle = 'rgba(2, 6, 23, 0.88)';
        targetTagCtx.strokeStyle = `rgba(${target.colorRgb}, 0.88)`;
        targetTagCtx.lineWidth = 1.4;
        targetTagCtx.beginPath();
        drawSafeRoundRect(targetTagCtx, bx - bw * 0.5, by - bh * 0.5, bw, bh, 6);
        targetTagCtx.fill();
        targetTagCtx.stroke();

        targetTagCtx.fillStyle = '#f8fafc';
        targetTagCtx.textAlign = 'center';
        targetTagCtx.textBaseline = 'middle';
        targetTagCtx.fillText(tagText, bx, by);
      } else {
        const r = isDesktopHud ? 14 : 12;
        const bx = Math.max(r + 8, Math.min(state.CANVAS_W - r - 8, startX + dirX * 18));
        const by = Math.max(r + 8, Math.min(state.CANVAS_H - r - 8, startY + dirY * 18));

        targetTagCtx.fillStyle = 'rgba(2, 6, 23, 0.88)';
        targetTagCtx.strokeStyle = `rgba(${target.colorRgb}, 0.88)`;
        targetTagCtx.lineWidth = 1.5;
        targetTagCtx.beginPath();
        targetTagCtx.arc(bx, by, r, 0, Math.PI * 2);
        targetTagCtx.fill();
        targetTagCtx.stroke();

        targetTagCtx.font = `${isDesktopHud ? 14 : 12}px ui-sans-serif, system-ui, sans-serif`;
        targetTagCtx.fillStyle = '#f8fafc';
        targetTagCtx.textAlign = 'center';
        targetTagCtx.textBaseline = 'middle';
        targetTagCtx.fillText(target.icon, bx, by + 0.5);
      }
    }
    targetTagCtx.restore();
  }

  // =============================================================
  // 1.5. LONG-LASTING 3D PROJECTED SNIFFED FOOD CALORIE SYMBOLS
  //      Persists for 45-60s after sniffing so players can see how
  //      many calories are left in sniffed food sources as they eat!
  // =============================================================
  if (isCalorieRevealActive && focusedDino) {
    const refX = focusedDino.x;
    const refY = focusedDino.y;
    const refDiet = focusedDino.species || 'carnivore';
    const isSpino = focusedDino.subspecies === 'Spinosaurus';
    const originInfo = (state as any).sniffCalorieOrigin;
    const originX = typeof originInfo?.x === 'number' ? originInfo.x : refX;
    const originY = typeof originInfo?.y === 'number' ? originInfo.y : refY;
    const revealRadius = typeof originInfo?.radius === 'number' ? originInfo.radius : 42;

    interface SniffedCalorieBadgeCandidate {
      x: number;
      y: number;
      heightWorld: number;
      icon: string;
      cal: number;
      maxCal: number;
      colorHex: string;
      borderRgb: string;
      distToPlayer: number;
      priorityScore: number;
      fadeAlpha: number;
    }

    const candidates: SniffedCalorieBadgeCandidate[] = [];
    const globalRemainingMs = Math.max(0, calorieRevealUntilMs - nowCheckMs);

    const getFadeAlpha = (itemRevealUntil?: number): number => {
      if (isSmellActive) return 1.0;
      const effRem = Math.max(
        globalRemainingMs,
        typeof itemRevealUntil === 'number' ? itemRevealUntil - nowCheckMs : 0
      );
      if (effRem <= 0) return 0;
      return Math.max(0.25, Math.min(1.0, effRem / 5000));
    };

    const isFoodSniffed = (fx: number, fy: number, itemRevealUntil?: number): boolean => {
      if (isSmellActive) return Math.hypot(fx - refX, fy - refY) <= 38;
      if (typeof itemRevealUntil === 'number' && itemRevealUntil > nowCheckMs) return true;
      if (calorieRevealUntilMs > nowCheckMs) {
        return (
          Math.hypot(fx - originX, fy - originY) <= revealRadius ||
          Math.hypot(fx - refX, fy - refY) <= 28
        );
      }
      return false;
    };

    if (refDiet === 'herbivore' && state.trees) {
      for (const tr of state.trees) {
        if (!tr || tr.type === 'poop' || tr.type === 'log' || tr.isSpoiled || tr.trampleMode === 'run') continue;
        const isEdible = [
          'melon_patch',
          'berry_bush',
          'sapling',
          'broadleaf',
          'fern',
          'bush',
          'clover',
          'mushroom',
          'grass',
          'flower',
        ].includes(tr.type);
        if (!isEdible) continue;
        const baseCal = getFloraBaseCalories(tr.type);
        const maxCal = Math.max(1, tr.maxCalories || (tr.isHighQuality ? Math.round(baseCal * 1.6) : baseCal));
        const cal = Math.max(0, Math.round(tr.calories ?? maxCal));
        if (cal <= 0) continue;
        const dPlayer = Math.hypot(tr.x - refX, tr.y - refY);
        if (dPlayer > 28) continue;
        if (!isFoodSniffed(tr.x, tr.y, (tr as any).sniffCalorieRevealUntil)) continue;

        const icon =
          tr.type === 'melon_patch'
            ? '🍉'
            : tr.type === 'berry_bush'
              ? '🫐'
              : tr.type === 'flower'
                ? '🌸'
                : tr.type === 'mushroom'
                  ? '🍄'
                  : tr.type === 'grass'
                    ? '🌾'
                    : '🌿';
        const isRich = Boolean(tr.isHighQuality || tr.type === 'melon_patch' || tr.type === 'berry_bush' || cal >= 25);
        candidates.push({
          x: tr.x,
          y: tr.y,
          heightWorld: tr.type === 'melon_patch' || tr.type === 'grass' || tr.type === 'flower' ? 7 : 11,
          icon,
          cal,
          maxCal,
          colorHex: tr.isHighQuality ? '#facc15' : '#34d399',
          borderRgb: tr.isHighQuality ? '250, 204, 21' : '52, 211, 153',
          distToPlayer: dPlayer,
          priorityScore: (isRich ? 40 : 10) + cal * 0.5 - dPlayer * 2.2,
          fadeAlpha: getFadeAlpha((tr as any).sniffCalorieRevealUntil),
        });
      }
    }

    if ((refDiet === 'carnivore' || refDiet === 'piscivore' || isSpino) && state.prey) {
      for (const p of state.prey) {
        if (!p || (p.calories ?? 0) <= 0 || p.isRotten) continue;
        const isFish =
          p.foodCategory === 'fish' ||
          (p.corpseType as string) === 'fish' ||
          p.subspecies === 'fish';
        const isMeat = !p.foodCategory || p.foodCategory === 'meat';
        if (refDiet === 'piscivore' && !isSpino && !isFish) continue;
        if (refDiet === 'carnivore' && !isSpino && !isMeat) continue;
        const dPlayer = Math.hypot(p.x - refX, p.y - refY);
        if (dPlayer > 36) continue;
        if (!isFoodSniffed(p.x, p.y, (p as any).sniffCalorieRevealUntil)) continue;

        const cal = Math.max(0, Math.round(p.calories ?? 0));
        const maxCal = Math.max(cal, Math.round(p.maxCalories || cal || 120));
        candidates.push({
          x: p.x,
          y: p.y,
          heightWorld: 9,
          icon: isFish ? '🐟' : '🥩',
          cal,
          maxCal,
          colorHex: isFish ? '#38bdf8' : '#fb7185',
          borderRgb: isFish ? '56, 189, 248' : '244, 63, 94',
          distToPlayer: dPlayer,
          priorityScore: 80 + cal * 0.3 - dPlayer * 1.8,
          fadeAlpha: getFadeAlpha((p as any).sniffCalorieRevealUntil),
        });
      }
    }

    if ((refDiet === 'piscivore' || isSpino) && state.fishes) {
      for (const f of state.fishes) {
        if (!f) continue;
        const dPlayer = Math.hypot(f.x - refX, f.y - refY);
        if (dPlayer > 34) continue;
        if (!isFoodSniffed(f.x, f.y, (f as any).sniffCalorieRevealUntil)) continue;
        const cal = Math.max(10, Math.round((f as any).calories ?? (f.isHighQuality ? 110 : 75)));
        const maxCal = Math.max(cal, f.isHighQuality ? 110 : 75);
        candidates.push({
          x: f.x,
          y: f.y,
          heightWorld: 7,
          icon: '🐟',
          cal,
          maxCal,
          colorHex: '#38bdf8',
          borderRgb: '56, 189, 248',
          distToPlayer: dPlayer,
          priorityScore: 65 - dPlayer * 1.8,
          fadeAlpha: getFadeAlpha((f as any).sniffCalorieRevealUntil),
        });
      }
    }

    // Live wild animals never show overhead calorie badges; they only become meat sources once hunted and killed

    if (candidates.length > 0) {
      candidates.sort((a, b) => b.priorityScore - a.priorityScore);
      const placedCalorieScreenPts: Array<{ x: number; y: number }> = [];
      const maxBadgesToRender = 14;
      const CLOSE_CALORIE_RANGE_TILES = 6.5;
      targetTagCtx.save();
      for (const cand of candidates) {
        if (placedCalorieScreenPts.length >= maxBadgesToRender) break;
        if (cand.fadeAlpha <= 0.05) continue;
        const proj = project3D(cand.x, cand.y, cand.heightWorld);
        if (!proj.visible || proj.dist > 520) continue;

        const isCloseEnoughForCalories = cand.distToPlayer <= CLOSE_CALORIE_RANGE_TILES;
        const minSepX = isCloseEnoughForCalories ? 56 : 30;
        const minSepY = isCloseEnoughForCalories ? 24 : 22;

        // Avoid screen-space clutter when dense grass tufts are packed next to each other
        const tooCloseOnScreen = placedCalorieScreenPts.some(
          (pt) => Math.abs(pt.x - proj.px) < minSepX && Math.abs(pt.y - proj.py) < minSepY
        );
        if (tooCloseOnScreen) continue;
        placedCalorieScreenPts.push({ x: proj.px, y: proj.py });

        targetTagCtx.globalAlpha = cand.fadeAlpha;

        if (isCloseEnoughForCalories) {
          // Close-range detailed badge: icon + remaining calories + fill bar (no item names)
          const calRatio = Math.max(0.06, Math.min(1.0, cand.cal / Math.max(1, cand.maxCal)));
          const badgeText = `${cand.icon} ${cand.cal} cal`;
          targetTagCtx.font = `bold ${isDesktopHud ? 12 : 11}px ui-sans-serif, system-ui, sans-serif`;
          const textW = targetTagCtx.measureText(badgeText).width;
          const bw = textW + 14;
          const bh = isDesktopHud ? 21 : 18;
          const bx = proj.px - bw * 0.5;
          const by = proj.py - bh * 0.5;

          targetTagCtx.fillStyle = 'rgba(2, 6, 23, 0.90)';
          targetTagCtx.strokeStyle = `rgba(${cand.borderRgb}, 0.92)`;
          targetTagCtx.lineWidth = 1.35;
          targetTagCtx.beginPath();
          drawSafeRoundRect(targetTagCtx, bx, by, bw, bh, 5);
          targetTagCtx.fill();

          const barW = Math.max(3, (bw - 4) * calRatio);
          targetTagCtx.fillStyle = `rgba(${cand.borderRgb}, 0.30)`;
          targetTagCtx.fillRect(bx + 2, by + 2, barW, bh - 4);
          targetTagCtx.fillStyle = cand.colorHex;
          targetTagCtx.fillRect(bx + 2, by + bh - 3.5, barW, 2);

          targetTagCtx.stroke();

          targetTagCtx.fillStyle = '#f8fafc';
          targetTagCtx.textAlign = 'center';
          targetTagCtx.textBaseline = 'middle';
          targetTagCtx.fillText(badgeText, proj.px, proj.py - 0.5);
        } else {
          // Distant sniffed food: simplified icon-only circular marker (no names, no calorie numbers)
          const r = isDesktopHud ? 12 : 10.5;
          targetTagCtx.fillStyle = 'rgba(2, 6, 23, 0.84)';
          targetTagCtx.strokeStyle = `rgba(${cand.borderRgb}, 0.85)`;
          targetTagCtx.lineWidth = 1.35;
          targetTagCtx.beginPath();
          targetTagCtx.arc(proj.px, proj.py, r, 0, Math.PI * 2);
          targetTagCtx.fill();
          targetTagCtx.stroke();

          targetTagCtx.font = `${isDesktopHud ? 12.5 : 11}px ui-sans-serif, system-ui, sans-serif`;
          targetTagCtx.fillStyle = '#f8fafc';
          targetTagCtx.textAlign = 'center';
          targetTagCtx.textBaseline = 'middle';
          targetTagCtx.fillText(cand.icon, proj.px, proj.py + 0.5);
        }
      }
      targetTagCtx.restore();
    }
  }

  // =============================================================
  // 2. 3D PROJECTED NEST TAGS (INCLUDING 🏠 Home Nest BEACON & MATRIARCH FALLEN WARNING)
  // =============================================================
  if (state.nests) {
    targetTagCtx.save();
    for (const nest of state.nests) {
      const nx = Math.floor(nest.x) + 0.5;
      const ny = Math.floor(nest.y) + 0.5;
      const isHomeNest = isTrueHomeNestForDino(focusedDino, nest);
      const destroyProg = Number((nest as any).critterDestroyProgress || 0);
      const isNestCollapsing = Boolean((nest as any).matriarchDied || destroyProg > 0);

      const inVisualCone = !isLivePlayerView || !focusedCone || isPointInVisionCone(nx, ny, focusedCone);
      // Home nest is highlighted when smelling or when collapsing after Matriarch death; other nests obey view cone
      if (!inVisualCone && !(isHomeNest && (isSmellActive || isNestCollapsing))) {
        continue;
      }

      const isFlyerNest = (nest as any).category === 'flyer' || (nest as any).subspecies === 'Pterodactylus';
      const nProj = project3D(nx, ny, isFlyerNest ? 16 : 11);
      if (!nProj.visible || nProj.dist > 680) continue;

      const hue = nest.packHue ?? (nest.species === 'carnivore' ? 12 : nest.species === 'piscivore' ? 195 : 115);
      const nestDistTiles = focusedDino ? Math.hypot(nx - focusedDino.x, ny - focusedDino.y) : 999;
      const nestCal = Number((nest as any).foodCalories ?? (nest as any).foodCal ?? 0);
      // When only revealed via distant sniff (outside view cone and not collapsing), keep icon-only
      const isSniffOnlyIcon = !inVisualCone && !isNestCollapsing;
      const label = isSniffOnlyIcon
        ? '🏠'
        : isHomeNest
          ? `🏠 Home Nest${nestCal > 0 && nestDistTiles <= 6.5 ? ` · ${Math.round(nestCal)} cal` : ''}`
          : `🪺 ${nest.subspecies || 'Other'} Nest`;

      targetTagCtx.font = `bold ${isDesktopHud ? 12 : 11}px ui-sans-serif, system-ui, sans-serif`;
      const twText = targetTagCtx.measureText(label).width;
      const bw = isSniffOnlyIcon ? (isDesktopHud ? 26 : 23) : twText + 16;
      const bh = isSniffOnlyIcon ? (isDesktopHud ? 26 : 23) : (isDesktopHud ? 21 : 18);

      targetTagCtx.fillStyle = isNestCollapsing
        ? 'rgba(127, 29, 29, 0.94)'
        : isHomeNest
          ? 'rgba(69, 26, 3, 0.92)'
          : 'rgba(15, 23, 42, 0.86)';
      targetTagCtx.strokeStyle = isNestCollapsing
        ? '#f87171'
        : isHomeNest
          ? '#fbbf24'
          : `hsl(${hue}, 85%, 60%)`;
      targetTagCtx.lineWidth = isHomeNest || isNestCollapsing ? 1.9 : 1.3;
      targetTagCtx.beginPath();
      drawSafeRoundRect(targetTagCtx, nProj.px - bw / 2, nProj.py - bh / 2, bw, bh, isSniffOnlyIcon ? bw / 2 : 4);
      targetTagCtx.fill();
      targetTagCtx.stroke();

      targetTagCtx.fillStyle = isNestCollapsing ? '#fef2f2' : isHomeNest ? '#fef3c7' : '#f8fafc';
      targetTagCtx.textAlign = 'center';
      targetTagCtx.textBaseline = 'middle';
      targetTagCtx.fillText(label, nProj.px, nProj.py);

      // Overhead Matriarch Fallen & Nest Destruction Warning Banner + Progress Bar
      if (isNestCollapsing) {
        const pct = Math.max(1, Math.min(100, Math.round(destroyProg)));
        const warnText = `⚠️ MATRIARCH FALLEN · NEST COLLAPSING ${pct}%`;
        targetTagCtx.font = `900 ${isDesktopHud ? 11 : 10}px ui-sans-serif, system-ui, sans-serif`;
        const warnW = Math.max(bw, targetTagCtx.measureText(warnText).width + 18);
        const warnH = isDesktopHud ? 24 : 21;
        const warnX = nProj.px - warnW / 2;
        const warnY = nProj.py - bh / 2 - warnH - 5;

        const pulse = 0.82 + 0.18 * Math.sin(Date.now() * 0.01);
        targetTagCtx.fillStyle = `rgba(69, 10, 10, ${0.95 * pulse})`;
        targetTagCtx.strokeStyle = '#ef4444';
        targetTagCtx.lineWidth = 1.8;
        targetTagCtx.beginPath();
        drawSafeRoundRect(targetTagCtx, warnX, warnY, warnW, warnH, 4);
        targetTagCtx.fill();

        // Destruction progress fill bar along bottom of warning banner
        const fillW = Math.max(4, (warnW - 4) * (pct / 100));
        targetTagCtx.fillStyle = 'rgba(239, 68, 68, 0.38)';
        targetTagCtx.fillRect(warnX + 2, warnY + 2, fillW, warnH - 4);
        targetTagCtx.fillStyle = '#f87171';
        targetTagCtx.fillRect(warnX + 2, warnY + warnH - 3.5, fillW, 2);

        targetTagCtx.stroke();
        targetTagCtx.fillStyle = '#fee2e2';
        targetTagCtx.fillText(warnText, nProj.px, warnY + warnH * 0.46);
      }
    }
    targetTagCtx.restore();
  }

  // =============================================================
  // 3. 3D PROJECTED DINOSAUR OVERHEAD NAMEPLATES, PACK BADGES & VITALS
  // =============================================================
  targetTagCtx.save();
  for (const d of state.dinos) {
    if (d.dead || d.state === 'dead') continue;
    const isSelf = focusedDino?.id === d.id;
    // Live Controller player's own character nameplate + health/stamina bars are on the bottom-middle HUD
    if (isLivePlayerView && isSelf) continue;
    if (isLivePlayerView && !isSelf && focusedCone) {
      if (!isPointInVisionCone(d.x, d.y, focusedCone)) continue;
    }

    const stealthInfo = getDinoStealthAndGrassState(state, d);
    if (!isSelf) {
      const distTiles = focusedDino
        ? Math.hypot(d.x - focusedDino.x, d.y - focusedDino.y)
        : 0;
      const effectiveMaxNameplateDist = stealthInfo.isCrouching
        ? stealthInfo.maxNameplateDistTiles
        : Math.max(stealthInfo.maxNameplateDistTiles, 38);
      if (focusedDino && distTiles > effectiveMaxNameplateDist) {
        continue;
      }
    }

    const sub = normalizeSubspecies(d.subspecies, d.species);
    const isFlyer = sub === 'Pterodactylus';
    const dSize = Math.max(0.45, Math.min(1.65, d.size || 0.85));
    const crouchHeightMult = stealthInfo.isCrouching ? 0.72 : 1.0;
    const headHeightWorld = d.isEggStage
      ? 9
      : (16 + dSize * 12) * crouchHeightMult + (isFlyer && d.flightAltitude ? d.flightAltitude * 0.42 : 0);

    const dProj = project3D(d.x, d.y, headHeightWorld);
    const maxProjDistWorld = isSelf ? 720 : Math.min(720, Math.max(stealthInfo.maxNameplateDistTiles * 22, 640));
    if (!dProj.visible || dProj.dist > maxProjDistWorld) continue;

    const cleanName = cleanDinoName(d.name || sub);
    const packHue = d.packHue ?? (d.species === 'carnivore' ? 12 : d.species === 'piscivore' ? 195 : 115);
    const stageTag = d.isEggStage
      ? ' [EGG]'
      : d.tier === 'ancient'
        ? ' ★'
        : '';
    const displayLabel = `${cleanName}${stageTag}`;

    targetTagCtx.font = `bold ${isDesktopHud ? 13 : 11}px ui-sans-serif, system-ui, sans-serif`;
    const textW = targetTagCtx.measureText(displayLabel).width;
    const bx = dProj.px;
    const by = dProj.py;

    // Only show circle group color and name (no background, no border, no health bar)
    const dotX = bx - textW / 2 - 7;
    targetTagCtx.fillStyle = `hsl(${packHue}, 88%, 58%)`;
    targetTagCtx.beginPath();
    targetTagCtx.arc(dotX, by, isDesktopHud ? 4.4 : 3.8, 0, Math.PI * 2);
    targetTagCtx.fill();

    targetTagCtx.textAlign = 'left';
    targetTagCtx.textBaseline = 'middle';
    targetTagCtx.lineWidth = isDesktopHud ? 3.0 : 2.5;
    targetTagCtx.strokeStyle = 'rgba(2, 6, 23, 0.90)';
    targetTagCtx.strokeText(displayLabel, dotX + 8, by);
    targetTagCtx.fillStyle = '#f8fafc';
    targetTagCtx.fillText(displayLabel, dotX + 8, by);
  }
  targetTagCtx.restore();

  // =============================================================
  // 4. 3D PROJECTED FLOATING COMBAT DAMAGE & DEATH TEXTS
  // =============================================================
  if (state.combatTexts && state.combatTexts.length > 0) {
    targetTagCtx.save();
    for (const ct of state.combatTexts) {
      let targetDino: Dino | undefined;
      if (ct.targetDinoId) {
        targetDino = state.dinos.find((d) => d.id === ct.targetDinoId);
      }
      const worldX = targetDino ? targetDino.x : ct.x;
      const worldY = targetDino ? targetDino.y : ct.y;
      const isOwnText = Boolean(focusedDino && ct.targetDinoId && ct.targetDinoId === focusedDino.id);
      if (isLivePlayerView && focusedCone && !isOwnText) {
        if (!isPointInVisionCone(worldX, worldY, focusedCone)) continue;
      }
      const dinoSize = targetDino ? targetDino.size || 1.0 : 1.0;
      const cProj = project3D(worldX, worldY, 18 + dinoSize * 12);
      if (!cProj.visible) continue;

      const cpx = cProj.px;
      const cpy = cProj.py - (ct.offsetY || 0);
      const progress = ct.timer / (ct.maxTimer || 145);
      targetTagCtx.globalAlpha = Math.max(0, Math.min(1, progress * 1.65));

      if (ct.isDeath) {
        targetTagCtx.font = `bold ${isDesktopHud ? 13 : 11}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
        const textMetrics = targetTagCtx.measureText(ct.text);
        const boxW = textMetrics.width + 20;
        const boxH = isDesktopHud ? 25 : 22;

        targetTagCtx.fillStyle = 'rgba(15, 23, 42, 0.94)';
        targetTagCtx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
        targetTagCtx.lineWidth = 1.6;
        targetTagCtx.beginPath();
        drawSafeRoundRect(targetTagCtx, cpx - boxW / 2, cpy - boxH / 2, boxW, boxH, 4);
        targetTagCtx.fill();
        targetTagCtx.stroke();

        targetTagCtx.fillStyle = '#fef2f2';
        targetTagCtx.textAlign = 'center';
        targetTagCtx.textBaseline = 'middle';
        targetTagCtx.fillText(ct.text, cpx, cpy);
      } else {
        const fontSize = ct.isCrit ? (isDesktopHud ? 18 : 15) : (isDesktopHud ? 14 : 12);
        targetTagCtx.font = `900 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
        targetTagCtx.textAlign = 'center';
        targetTagCtx.textBaseline = 'middle';
        targetTagCtx.shadowColor = 'rgba(0, 0, 0, 0.88)';
        targetTagCtx.shadowBlur = 4;
        targetTagCtx.strokeStyle = 'rgba(0, 0, 0, 0.94)';
        targetTagCtx.lineWidth = isDesktopHud ? 4.0 : 3.5;
        targetTagCtx.strokeText(ct.text, cpx, cpy);
        targetTagCtx.fillStyle = ct.color || '#ef4444';
        targetTagCtx.fillText(ct.text, cpx, cpy);
        targetTagCtx.shadowBlur = 0;
      }
    }
    targetTagCtx.restore();
  }
}

export function renderEcosystem(
  ctx: CanvasRenderingContext2D | null, 
  canvas: HTMLCanvasElement | null, 
  state: GameState, 
  uiHidden: boolean,
  zoomLevel: number,
  hudData?: { status: string, isRecordingUI: boolean, recordingTime: number, eventLogs: any[] },
  overlayCtx?: CanvasRenderingContext2D | null
) {
  if (!ctx || !canvas) return;
  if ((state as any).pauseBackgroundMapRender) return;
  
  try {
      const tw = state.baseTw * state.zoom;
      const th = tw / 2;
      const cx = state.CANVAS_W / 2;
      const cy = state.CANVAS_H / 2;
      const ox = cx - (state.cameraX - state.cameraY) * (tw / 2);
      const oy = cy - (state.cameraX + state.cameraY) * (th / 2);
      (state as any)._frameProjection = {
        canvasW: state.CANVAS_W,
        canvasH: state.CANVAS_H,
        cx,
        cy,
        tw,
        th,
        ox,
        oy,
      };

      // In Unified Pure 3D Perspective mode, skip the entire 2D tile/entity drawing pass and project HUD overlays in 3D
      if ((state as any).isPure3DPerspective) {
        renderPure3DPerspectiveOverlay(ctx, canvas, state, uiHidden, overlayCtx);
        return;
      }

      // Reset canvas transform and clear both main and overlay canvases at start of frame so stale pixels/badges never repeat
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (overlayCtx && overlayCtx !== ctx) {
          overlayCtx.setTransform(1, 0, 0, 1, 0, 0);
          overlayCtx.clearRect(0, 0, overlayCtx.canvas.width, overlayCtx.canvas.height);
      }

      // Calculate day/night color & UV active status
      let bgColor = '#87CEEB'; // default day sky blue
      const tHour = state.timeOfDay;
      const isNight = tHour >= 19 || tHour < 5;
      const isDusk = tHour >= 17 && tHour < 19;
      const isDawn = tHour >= 5 && tHour < 7;
      const uvActive = state.uvVisionMode === 'ON' || (state.uvVisionMode !== 'OFF' && (isNight || isDusk || state.weather === 'RAIN' || state.weather === 'STORM'));

      if (isNight) bgColor = '#141c2e'; // Night deep twilight - luminous, not pitch black
      else if (isDawn) bgColor = '#ff7e5f'; // Sunrise
      else if (isDusk) bgColor = '#8e44ad'; // Sunset / dusk
      
      if (state.weather === 'OVERCAST') bgColor = '#334155';
      if (state.weather === 'RAIN') bgColor = '#1e293b';
      if (state.weather === 'STORM') bgColor = '#0f172a';
      if (state.weather === 'SNOW') bgColor = '#94a3b8';
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, state.CANVAS_W, state.CANVAS_H);

      // Celestial stars at night
      if (isNight) {
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
        for (let s = 0; s < 45; s++) {
          const sx = (Math.sin(s * 137.5) * 0.5 + 0.5) * state.CANVAS_W;
          const sy = (Math.cos(s * 193.3) * 0.5 + 0.5) * (state.CANVAS_H * 0.45);
          const twinkle = 0.5 + 0.5 * Math.sin(Date.now() * 0.003 + s);
          ctx.globalAlpha = twinkle * 0.7;
          ctx.fillRect(sx, sy, 1.5, 1.5);
        }
        ctx.restore();
      }
      
        if (!tileCache['nest_graphic']) {
            loadSprites();
        }

      const renderList: any[] = [];
      
      const focusedDino = state.focusedId ? state.dinos.find(d => d.id === state.focusedId) : null;
      const exploredGrid = focusedDino ? focusedDino.exploredGrid : null;
      const focusedCone = focusedDino ? getCharacterVisionCone(focusedDino, state, uvActive) : null;

      const isExplored = (bx: number, by: number) => {
         if (!exploredGrid) return true;
         const ix = Math.floor(bx);
         const iy = Math.floor(by);
         if (ix >= 0 && ix < GRID_SIZE && iy >= 0 && iy < GRID_SIZE) {
             return exploredGrid[ix + iy * GRID_SIZE] === 1;
         }
         return false;
      };

      const getVisibility = (bx: number, by: number) => {
         if (!focusedDino || !exploredGrid) return 2; // fully visible if no dino focused
         
         const ix = Math.floor(bx);
         const iy = Math.floor(by);
         let explored = false;
         if (ix >= 0 && ix < GRID_SIZE && iy >= 0 && iy < GRID_SIZE) {
             explored = exploredGrid[ix + iy * GRID_SIZE] === 1;
         }
         
         if (!explored) return 0; // unexplored
         
         // If it is explored, check if it's currently inside the vision cone or peripheral radius
         if (focusedCone && isPointInVisionCone(bx, by, focusedCone)) return 2; // current view
         
         return 1; // previously seen
      };

      // Culling bounds
      const tilesWide = state.CANVAS_W / tw;
      const tilesHigh = state.CANVAS_H / th;
      const cullingMargin = state.zoom <= 1.2 ? (GRID_SIZE + 4) : (Math.max(tilesWide, tilesHigh) * 1.5 + 4);
          
      const minX = state.zoom <= 1.2 ? 0 : state.cameraX - cullingMargin;
      const maxX = state.zoom <= 1.2 ? GRID_SIZE - 1 : state.cameraX + cullingMargin;
      const minY = state.zoom <= 1.2 ? 0 : state.cameraY - cullingMargin;
      const maxY = state.zoom <= 1.2 ? GRID_SIZE - 1 : state.cameraY + cullingMargin;

      const startX = Math.max(0, Math.floor(minX));
      const endX = Math.min(GRID_SIZE - 1, Math.ceil(maxX));
      const startY = Math.max(0, Math.floor(minY));
      const endY = Math.min(GRID_SIZE - 1, Math.ceil(maxY));

      const isLivePlayerView = Boolean(
          focusedDino &&
          focusedDino.playerControlledUntil &&
          Date.now() < focusedDino.playerControlledUntil &&
          focusedCone
      );

      const shouldRender = (bx: number, by: number, isSelfDino = false) => {
          if (!(bx >= minX - 1 && bx <= maxX + 1 && by >= minY - 1 && by <= maxY + 1)) {
              return false;
          }
          if (isLivePlayerView && !isSelfDino && focusedCone) {
              return isPointInVisionCone(bx, by, focusedCone);
          }
          return true;
      };

      for (let x = startX; x <= endX; x++) {
        for (let y = startY; y <= endY; y++) {
          if (x >= minX - 1 && x <= maxX + 1 && y >= minY - 1 && y <= maxY + 1) {
              renderList.push({ type: 'tile', x, y, z: state.grid[x][y].z, data: state.grid[x][y] });
          }
        }
      }

      // Enforce 10-second Sniff auto-off check before queuing scent marks
      const nowCheckMs = state.serverNowMs || Date.now();
      if ((state as any).sniffActiveUntil && nowCheckMs >= (state as any).sniffActiveUntil) {
        (state as any).sniffActiveUntil = 0;
        if (state.activeSenses) state.activeSenses.smell = false;
      }
      if (focusedDino && focusedDino.sniffActiveUntil && nowCheckMs >= focusedDino.sniffActiveUntil) {
        focusedDino.sniffActiveUntil = 0;
        if (state.activeSenses && !(state as any).sniffActiveUntil) {
          state.activeSenses.smell = false;
        }
      }

      for (const d of state.dinos) {
        if (shouldRender(d.x, d.y, focusedDino?.id === d.id)) {
          const dTile = state.grid[Math.floor(d.x)]?.[Math.floor(d.y)];
          const isSwimmerInWater =
            d.subspecies === 'Plesiosaurus' &&
            dTile &&
            (dTile.type === 'WATER' || dTile.type === 'PUDDLE');
          const dinoZ = isSwimmerInWater ? 0 : (dTile?.z || 0);
          renderList.push({ type: 'dino', x: d.x, y: d.y, z: dinoZ, data: d });
        }
      }
      for (const e of state.eggs) {
        if (shouldRender(e.x, e.y)) {
          const isFlyerEgg = e.subspecies === 'Pterodactylus';
          const baseEggZ = state.grid[Math.floor(e.x)]?.[Math.floor(e.y)]?.z || 0;
          renderList.push({ type: 'egg', x: e.x, y: e.y, z: isFlyerEgg ? baseEggZ + 2.2 : baseEggZ, data: e });
        }
      }
      for (const p of state.prey) if(shouldRender(p.x, p.y)) renderList.push({ type: 'prey', x: p.x, y: p.y, z: state.grid[Math.floor(p.x)]?.[Math.floor(p.y)]?.z || 0, data: p });
      for (const c of state.critters) if(shouldRender(c.x, c.y)) renderList.push({ type: 'critter', x: c.x, y: c.y, z: state.grid[Math.floor(c.x)]?.[Math.floor(c.y)]?.z || 0, data: c });
      if (state.bugs) {
        for (const b of state.bugs) if(shouldRender(b.x, b.y)) renderList.push({ type: 'bug', x: b.x, y: b.y, z: state.grid[Math.floor(b.x)]?.[Math.floor(b.y)]?.z || 0, data: b });
      }
      if (state.fishes) {
        for (const f of state.fishes) if(shouldRender(f.x, f.y)) renderList.push({ type: 'fish', x: f.x, y: f.y, z: state.grid[Math.floor(f.x)]?.[Math.floor(f.y)]?.z || 0, data: f });
      }
      for (const b of state.burrows) if(shouldRender(b.x, b.y)) renderList.push({ type: 'burrow', x: b.x, y: b.y, z: state.grid[Math.floor(b.x)]?.[Math.floor(b.y)]?.z || 0, data: b });
      for (const f of state.footprints) if(shouldRender(f.x, f.y)) renderList.push({ type: 'footprint', x: f.x, y: f.y, z: state.grid[Math.floor(f.x)]?.[Math.floor(f.y)]?.z || 0, data: f });
      for (const t of state.trails) if(shouldRender(t.x, t.y)) renderList.push({ type: 'trail', x: t.x, y: t.y, z: state.grid[Math.floor(t.x)]?.[Math.floor(t.y)]?.z || 0, data: t });
      if (
        (state.activeSenses && state.activeSenses.smell) ||
        (focusedDino && focusedDino.sniffActiveUntil && focusedDino.sniffActiveUntil > nowCheckMs)
      ) {
        for (const s of state.scentMarks) if(shouldRender(s.x, s.y)) renderList.push({ type: 'scent', x: s.x, y: s.y, z: state.grid[Math.floor(s.x)]?.[Math.floor(s.y)]?.z || 0, data: s });
      }
          
      if (state.trees) {
          for (const t of state.trees) if(shouldRender(t.x, t.y)) renderList.push({ type: 'tree', x: t.x, y: t.y, z: state.grid[Math.floor(t.x)]?.[Math.floor(t.y)]?.z || 0, data: t });
      }
      if (state.rocks) {
          for (const r of state.rocks) if(shouldRender(r.x, r.y)) renderList.push({ type: 'rock', x: r.x, y: r.y, z: state.grid[Math.floor(r.x)]?.[Math.floor(r.y)]?.z || 0, data: r });
      }
      if (state.hazards) {
          for (const h of state.hazards) if (shouldRender(h.x, h.y)) renderList.push({ type: 'hazard', x: h.x, y: h.y, z: state.grid[Math.floor(h.x)]?.[Math.floor(h.y)]?.z || 0, data: h });
      }

      if (state.nests) {
        for (const nest of state.nests) {
          // Center of the 3D nest basin
          const centerX = Math.floor(nest.x) + 0.5;
          const centerY = Math.floor(nest.y) + 0.5;
          if (shouldRender(centerX, centerY)) {
            const isLake = (nest as any).category === 'lake_dweller' || state.grid[Math.floor(centerX)]?.[Math.floor(centerY)]?.type === 'WATER';
            const isFlyerNest = (nest as any).category === 'flyer' || (nest as any).subspecies === 'Pterodactylus';
            const baseZ = state.grid[Math.floor(centerX)]?.[Math.floor(centerY)]?.z || 0;
            const nestZ = isLake ? -2 : isFlyerNest ? baseZ + 2.2 : baseZ;
            renderList.push({ type: 'nest', x: centerX, y: centerY, z: nestZ, data: nest });
          }
        }
      }

      // Sort painters algorithm:
      // Each ground tile (gx, gy) draws 4 sub-tiles down to (gx+1, gy+1) (+2000 depth units),
      // so ground decals (nest, trail, footprint, scent) use offset >= 2050 to never be covered by adjacent ground tiles,
      // while standing 3D/2D entities (dino, tree, rock, prey, critter, egg) use offset >= 2500 to stand on top of footprints!
      renderList.sort((a, b) => {
        const getDepth = (item) => {
            let offset = 2500; // default for standing entities (dino, tree, rock, prey, critter, egg)
            if (item.type === 'tile') offset = 0;
            else if (item.type === 'nest') offset = 2050;
            else if (item.type === 'trail') offset = 2080;
            else if (item.type === 'footprint') offset = 2100;
            else if (item.type === 'burrow') offset = 2120;
            else if (item.type === 'fish') offset = 2150;
            else if (item.type === 'bug') offset = 2180;
            else if (item.type === 'scent') offset = 2200;
            else if (item.type === 'hazard') offset = 2600;
            return (item.x + item.y) * 1000 + item.z * 10 + offset;
        };
        return getDepth(a) - getDepth(b);
      });

      let focusedPx = 0;
      let focusedPy = 0;
      let focusedPz = 0;
      let focusedDepth = Infinity;
      const focusedItem = renderList.find(i => i.type === 'dino' && (i.data as Dino).id === state.focusedId);
      if (focusedItem) {
          focusedPx = ox + (focusedItem.x - focusedItem.y) * (tw / 2);
          focusedPy = oy + (focusedItem.x + focusedItem.y) * (th / 2);
          focusedPz = (focusedItem.z || 0) * (th / 4);
          focusedDepth = focusedItem.x + focusedItem.y;
      }

      let visionConeDrawn = false;
      const topOverlayBadges: Array<(tCtx: CanvasRenderingContext2D) => void> = [];
      const dinoNameBadges: Array<(tCtx: CanvasRenderingContext2D) => void> = [];
      const placedDinoBadgeRects: Array<{ x: number; y: number; w: number; h: number }> = [];
      const seenBadgeEntityIds = new Set<string>();
      const tryRegisterBadgeRect = (cx: number, cy: number, w: number, h: number, entityId?: string): boolean => {
          if (entityId) {
              if (seenBadgeEntityIds.has(entityId)) return false;
              seenBadgeEntityIds.add(entityId);
          }
          const overlaps = placedDinoBadgeRects.some(
              (r) =>
                  Math.abs(r.x - cx) < (r.w + w) * 0.52 + 4 &&
                  Math.abs(r.y - cy) < (r.h + h) * 0.52 + 3
          );
          if (overlaps) return false;
          placedDinoBadgeRects.push({ x: cx, y: cy, w, h });
          return true;
      };

      for (const item of renderList) {
          const z = (item.z || 0) * (th / 4);
          const s = tw / 160;
        const px = ox + (item.x - item.y) * (tw / 2);
        const py = oy + (item.x + item.y) * (th / 2);
        
        if (px < -tw || px > state.CANVAS_W + tw || py < -th*4 || py > state.CANVAS_H + th*4) continue;

        ctx.globalAlpha = 1.0;
        let isCraterEdge = false;
        if (item.type === 'tile') {
          const t = item.data as Tile;
          const vis = getVisibility(t.x, t.y);

          // Deterministic hash for tile variation
          const hash = Math.abs(Math.sin(t.x * 12.9898 + t.y * 78.233) * 43758.5453) % 1;
          let indices = [0];
          if (t.type === 'DIRT') {
              indices = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14, 15, 17, 18, 19, 20, 21, 25, 26];
          } else if (t.type === 'BADLANDS') {
              indices = [12, 13, 14, 15, 16, 56, 57, 58, 59, 60];
          } else if (t.type === 'MUD') {
              indices = [11, 12, 17, 18, 20];
          } else if (t.type === 'JUNGLE') {
              // Dynamic grass based on t.grassStage (0: cropped, 1: short, 2: medium, 3: tall overgrown)
              const stage = t.grassStage !== undefined ? t.grassStage : 2;
              if (stage === 3) indices = [32, 34, 36, 39]; // Tall overgrown grass stalks
              else if (stage === 2) indices = [22, 23, 29, 31, 37, 38]; // Medium lush grass
              else if (stage === 1) indices = [24, 27, 30, 33]; // Short fresh grass
              else indices = [28, 35, 40, 25]; // Cropped/eaten grass
          } else if (t.type === 'WATER') {
              indices = [95, 96, 97, 98, 99, 100, 101, 102, 103, 114];
          } else if (t.type === 'PUDDLE') {
              indices = [86, 87, 88, 89, 90, 91, 92, 93, 94, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113];
          } else if (t.type === 'ROCK') {
              indices = [61, 63, 64, 65, 66, 69, 70, 72, 73, 74];
          } else if (t.type === 'CRATER') {
              indices = [13, 16, 61, 67, 68];
          } else if (t.type === 'NEST') {
              indices = [2, 3, 4, 18, 20]; // Soft natural earth substrate under the nest graphic
          }
          
          // Dynamic Wind Sway on grass & flora
          const windSpeed = (state as any).windSpeed || 0.35;
          const windGust = (state as any).windGust || 0;
          const totalWind = windSpeed + windGust;
          const swayPhase = (Date.now() * 0.0035) + (px * 0.05) + (py * 0.03);

          // Authoritative, rich 2.5D isometric block with cliff walls, elevation, grass, caustics, and lighting
          // (Ground tiles remain fully opaque so the dark canvas background never bleeds through behind characters)
          drawIsometricBlock(
              ctx,
              state,
              px,
              py,
              z,
              tw,
              th,
              t,
              state.season,
              state.timeOfDay,
              state.weather,
              uvActive,
              vis,
              totalWind,
              swayPhase
          );

          // Winter Snow Frosting
          if (state.season === 'WINTER' && t.type !== 'WATER') {
              ctx.fillStyle = 'rgba(241, 245, 249, 0.38)';
              ctx.beginPath();
              ctx.moveTo(px, py - z);
              ctx.lineTo(px + tw / 2, py + th / 2 - z);
              ctx.lineTo(px, py + th - z);
              ctx.lineTo(px - tw / 2, py + th / 2 - z);
              ctx.fill();
          }

          // Rain ripples on water surfaces
          if ((state.weather === 'RAIN' || state.weather === 'STORM') && t.type === 'WATER') {
              const now = Date.now();
              const seed = (t.x * 37 + t.y * 59) % 1000;
              const rippleCycle = ((now + seed) % 1200) / 1200;
              if (rippleCycle < 0.8) {
                  const rProgress = rippleCycle / 0.8;
                  const rw = (tw * 0.4) * rProgress;
                  const rh = (th * 0.4) * rProgress;
                  ctx.strokeStyle = `rgba(224, 242, 254, ${0.45 * (1 - rProgress)})`;
                  ctx.lineWidth = 1;
                  ctx.beginPath();
                  ctx.ellipse(px, py + th / 2 - z, rw, rh, 0, 0, Math.PI * 2);
                  ctx.stroke();
              }
          }

          // Bioluminescent plankton and shimmering waves under UV - strictly within selected character FOV!
          const inWaterFov = focusedCone ? isPointInVisionCone(t.x, t.y, focusedCone) : false;
          if (uvActive && inWaterFov && (t.type === 'WATER' || t.type === 'PUDDLE')) {
              const now = Date.now();
              const seed = (t.x * 43 + t.y * 71) % 1000;
              const shimmer = Math.sin(now * 0.003 + seed) * 0.5 + 0.5;
              ctx.save();
              ctx.fillStyle = `rgba(6, 182, 212, ${0.32 * shimmer})`;
              ctx.beginPath();
              ctx.ellipse(px, py + th / 2 - z, tw * 0.35, th * 0.35, 0, 0, Math.PI * 2);
              ctx.fill();
              // Sparkling bioluminescent motes
              ctx.fillStyle = 'rgba(103, 232, 249, 0.85)';
              const pCount = (seed % 3) + 1;
              for (let p = 0; p < pCount; p++) {
                  const mx = px + (Math.sin(p * 2.3 + now * 0.002) * tw * 0.2);
                  const my = py + th / 2 - z + (Math.cos(p * 1.7 + now * 0.002) * th * 0.2);
                  ctx.beginPath();
                  ctx.arc(mx, my, Math.max(1, 1.4 * s), 0, Math.PI * 2);
                  ctx.fill();
              }
              ctx.restore();
          }

        } else if (item.type === 'nest') {
          const nest = item.data;
          const w = (nest as any).width || 1;
          const h = (nest as any).height || 1;
          const isLakeDweller = nest.category === 'lake_dweller';

          // Scale from 1x1 to 2x2 to 3x2:
          // Isometric footprint width and height span based on (w + h)
          const scaleFactor = (w + h) / 2;
          const drawW = tw * 0.52 * scaleFactor;
          const drawH = th * 0.72 * scaleFactor;

          if (isLakeDweller) {
            // Lake dweller (Plesiosaur) nest: situated at the bottom of the lake bed
            // Underwater bed silt depression
            ctx.fillStyle = 'rgba(8, 47, 73, 0.65)';
            ctx.beginPath();
            ctx.ellipse(px, py - z, drawW * 0.48, drawH * 0.28, 0, 0, Math.PI * 2);
            ctx.fill();

            // Ring of smooth lake-bed river stones
            const pebbleCount = 10;
            for (let p = 0; p < pebbleCount; p++) {
              const pAng = (p / pebbleCount) * Math.PI * 2;
              const prX = px + Math.cos(pAng) * (drawW * 0.42);
              const prY = py - z + Math.sin(pAng) * (drawH * 0.24);
              const pRad = Math.max(2, 3.5 * s);
              ctx.fillStyle = p % 2 === 0 ? '#334155' : '#475569';
              ctx.beginPath();
              ctx.ellipse(prX, prY, pRad * 1.3, pRad * 0.8, pAng, 0, Math.PI * 2);
              ctx.fill();
            }

            // Aquatic freshwater kelp / algae fringe
            ctx.strokeStyle = '#059669';
            ctx.lineWidth = Math.max(1.5, 2.0 * s);
            ctx.beginPath();
            ctx.ellipse(px, py - z, drawW * 0.35, drawH * 0.18, 0, 0, Math.PI * 2);
            ctx.stroke();

            // Shimmering deep lake water caustic
            ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
            ctx.beginPath();
            ctx.ellipse(px, py - z, drawW * 0.38, drawH * 0.2, 0, 0, Math.PI * 2);
            ctx.fill();
          } else {
            // Land & Flyer 3D Nests: Ground shadow & group-colored territorial aura ring underneath the 3D Nest Model
            const packMember = state.dinos.find((dm) => dm.packId && dm.packId === nest.packId);
            const nHue = nest.packHue ?? packMember?.packHue ?? (nest.species === 'carnivore' ? 12 : nest.species === 'piscivore' ? 195 : 115);
            const refFocused =
              state.dinos.find((dm) => dm.id === state.focusedId) ||
              state.dinos.find((dm) => dm.isLiveControlled && dm.health > 0 && !dm.dead);
            const isHomeNestOfFocused = Boolean(
              refFocused &&
                ((refFocused.packId && nest.packId && refFocused.packId === nest.packId) ||
                  (!refFocused.packId &&
                    !nest.packId &&
                    (!nest.subspecies || nest.subspecies === refFocused.subspecies) &&
                    refFocused.homeNest &&
                    Math.hypot(nest.x - refFocused.homeNest.x, nest.y - refFocused.homeNest.y) <= 2.5))
            );
            const isScentHighlightingHome = Boolean(
              isHomeNestOfFocused &&
                (state.activeSenses?.smell ||
                  (refFocused?.sniffActiveUntil && refFocused.sniffActiveUntil > Date.now()))
            );
            ctx.save();
            // Soft ambient ground shadow under the 3D nest mound
            ctx.fillStyle = 'rgba(15, 10, 5, 0.52)';
            ctx.beginPath();
            ctx.ellipse(px, py - z, drawW * 0.46, drawH * 0.25, 0, 0, Math.PI * 2);
            ctx.fill();

            // Distinct territorial group ring at the base of the 3D nest
            ctx.strokeStyle = `hsla(${nHue}, 88%, 58%, ${isScentHighlightingHome ? 0.95 : 0.68})`;
            ctx.lineWidth = Math.max(1.8, (isScentHighlightingHome ? 3.2 : 2.2) * s);
            ctx.beginPath();
            ctx.ellipse(px, py - z, drawW * 0.48, drawH * 0.26, 0, 0, Math.PI * 2);
            ctx.stroke();

            if (isScentHighlightingHome) {
              const pulse = 0.5 + 0.5 * Math.sin(Date.now() * 0.006);
              ctx.strokeStyle = `rgba(250, 204, 21, ${0.55 + pulse * 0.4})`;
              ctx.lineWidth = Math.max(2.0, 2.8 * s);
              ctx.beginPath();
              ctx.ellipse(
                px,
                py - z,
                drawW * (0.54 + pulse * 0.08),
                drawH * (0.30 + pulse * 0.05),
                0,
                0,
                Math.PI * 2
              );
              ctx.stroke();
            }
            ctx.restore();

            if (isHomeNestOfFocused || isScentHighlightingHome) {
              const nestLabel = '🏠 Nest';
              const nestTagY = py - z - Math.max(24, drawH * 0.42);
              const nestBadgeKey = `nest_home_${nest.id || nest.packId || `${nest.x}_${nest.y}`}`;
              topOverlayBadges.push((tCtx = ctx) => {
                tCtx.save();
                const fontSize = Math.max(10, Math.min(13, Math.round(9.0 * s)));
                tCtx.font = `900 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
                const twText = tCtx.measureText(nestLabel).width;
                const bW = twText + 16;
                const bH = Math.max(18, fontSize + 6);
                if (!tryRegisterBadgeRect(px, nestTagY, bW, bH, nestBadgeKey)) {
                  tCtx.restore();
                  return;
                }
                tCtx.fillStyle = isScentHighlightingHome
                  ? 'rgba(30, 27, 75, 0.95)'
                  : 'rgba(15, 23, 42, 0.92)';
                tCtx.strokeStyle = isScentHighlightingHome
                  ? '#facc15'
                  : `hsl(${nHue}, 90%, 62%)`;
                tCtx.lineWidth = isScentHighlightingHome ? 2.0 : 1.5;
                tCtx.beginPath();
                drawSafeRoundRect(tCtx, px - bW / 2, nestTagY - bH / 2, bW, bH, 5);
                tCtx.fill();
                tCtx.stroke();

                tCtx.fillStyle = isScentHighlightingHome ? '#fef08a' : '#ffffff';
                tCtx.textAlign = 'center';
                tCtx.textBaseline = 'middle';
                tCtx.fillText(nestLabel, px, nestTagY);
                tCtx.restore();
              });
            }
          }

        } else if (item.type === 'dino') {
          const d = item.data as Dino;
          const ds = (d.size || 1) * s * 6.0;

          const isFlyer = d.subspecies === 'Pterodactylus';
          const isAirborne = isFlyer && (d.flightAltitude === undefined || d.flightAltitude > 6) && (!d.groundedTimer || d.groundedTimer <= 0) && d.health > 0 && d.state !== 'sleeping';

          if (isAirborne) {
            const alt = d.flightAltitude !== undefined ? d.flightAltitude : 38;
            const altRatio = Math.max(0.4, Math.min(2.0, alt / 28));
            const pulse = 1.0 + Math.sin(Date.now() * 0.005 + (d.x || 0)) * 0.06;
            const ringAlpha = Math.max(0.35, Math.min(0.95, 1.2 - alt / 55));

            // Soft atmospheric shadow cast on the ground beneath the flyer
            ctx.fillStyle = `rgba(2, 6, 23, ${0.45 * ringAlpha})`;
            ctx.beginPath();
            ctx.ellipse(px, py - z, 6 * ds * (1.0 + altRatio * 0.2), 3 * ds * (1.0 + altRatio * 0.2), 0, 0, Math.PI * 2);
            ctx.fill();

            // Circular telemetry ring at ground level (like Plesiosaur water ripple indicator)
            ctx.save();
            ctx.strokeStyle = `rgba(6, 182, 212, ${0.85 * ringAlpha})`;
            ctx.lineWidth = Math.max(1.8, 2.2 * s);
            ctx.beginPath();
            ctx.ellipse(px, py - z, 7.5 * ds * pulse, 3.75 * ds * pulse, 0, 0, Math.PI * 2);
            ctx.stroke();

            // Outer faint concentric ripple ring
            ctx.strokeStyle = `rgba(56, 189, 248, ${0.45 * ringAlpha})`;
            ctx.lineWidth = Math.max(1.0, 1.2 * s);
            ctx.beginPath();
            ctx.ellipse(px, py - z, 9.5 * ds * pulse, 4.75 * ds * pulse, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          } else {
            // Standard ground shadow beneath 3D dinosaur
            ctx.fillStyle = 'rgba(0,0,0,0.45)';
            ctx.beginPath();
            ctx.ellipse(px, py - z, 5 * ds, 2.5 * ds, 0, 0, Math.PI * 2);
            ctx.fill();
          }

          // If Matriarch: golden aura ring on the ground
          if (d.isMatriarch) {
            ctx.save();
            ctx.strokeStyle = 'rgba(234, 179, 8, 0.7)';
            ctx.lineWidth = Math.max(2, 2 * s);
            ctx.beginPath();
            ctx.ellipse(px, py - z, 6.5 * ds, 3.2 * ds, 0, 0, Math.PI * 2);
            ctx.stroke();
            ctx.restore();
          }

          // If Ancient One: Subtle Group-colored Light Aura & Hold-Action Fire Aura (reduced opacity so character is clearly visible)
          if (d.tier === 'ancient' && !d.dead && d.health > 0) {
            const pHue = d.packHue ?? 45;
            const isHoldPower = Boolean(
              d.isChargingHeavyAttack ||
                (d.isPlayerRunning && (d.runMomentum || 0) > 0.15) ||
                d.isChargingRoar ||
                d.grabTargetId ||
                (d.state === 'running' && (d.runMomentum || 0) > 0.35)
            );
            const nowMs = Date.now();
            ctx.save();
            // Ground energy shockwave ring in group color
            const pulse = 1.0 + Math.sin(nowMs * (isHoldPower ? 0.022 : 0.006)) * (isHoldPower ? 0.12 : 0.05);
            const auraGrad = ctx.createRadialGradient(
              px,
              py - z - ds * 2.0,
              ds * 0.8,
              px,
              py - z - ds * 2.0,
              ds * (isHoldPower ? 8.5 : 6.2) * pulse
            );
            auraGrad.addColorStop(0, `hsla(${pHue}, 95%, 68%, ${isHoldPower ? 0.22 : 0.10})`);
            auraGrad.addColorStop(0.55, `hsla(${pHue}, 90%, 54%, ${isHoldPower ? 0.13 : 0.05})`);
            auraGrad.addColorStop(1, `hsla(${pHue}, 90%, 50%, 0)`);
            ctx.fillStyle = auraGrad;
            ctx.beginPath();
            ctx.ellipse(
              px,
              py - z - ds * 1.6,
              ds * (isHoldPower ? 8.0 : 5.8) * pulse,
              ds * (isHoldPower ? 9.0 : 4.5) * pulse,
              0,
              0,
              Math.PI * 2
            );
            ctx.fill();

            ctx.strokeStyle = `hsla(${pHue}, 92%, ${isHoldPower ? 64 : 58}%, ${isHoldPower ? 0.42 : 0.26})`;
            ctx.lineWidth = Math.max(1.5, (isHoldPower ? 2.4 : 1.6) * s);
            ctx.beginPath();
            ctx.ellipse(px, py - z, 7.0 * ds * pulse, 3.5 * ds * pulse, 0, 0, Math.PI * 2);
            ctx.stroke();

            if (isHoldPower) {
              // Subtle rising fire tongues in group color
              const flameCount = 6;
              for (let f = 0; f < flameCount; f++) {
                const phase = ((nowMs * 0.004 + f * 0.37) % 1);
                const ang = (f / flameCount) * Math.PI * 2 + Math.sin(nowMs * 0.01 + f) * 0.2;
                const fx = px + Math.cos(ang) * ds * 4.4 * (1 - phase * 0.35);
                const fy = (py - z) + Math.sin(ang) * ds * 2.0 - phase * ds * 8.0;
                const fw = ds * (1.6 - phase * 1.0);
                const fh = ds * (3.6 - phase * 1.6);
                ctx.fillStyle =
                  f % 2 === 0
                    ? `hsla(${pHue}, 95%, 60%, ${(1 - phase) * 0.26})`
                    : `hsla(${(pHue + 18) % 360}, 95%, 70%, ${(1 - phase) * 0.30})`;
                ctx.beginPath();
                ctx.moveTo(fx - fw, fy);
                ctx.quadraticCurveTo(fx, fy - fh * 1.35, fx + fw * 0.15, fy - fh);
                ctx.quadraticCurveTo(fx + fw, fy - fh * 0.4, fx + fw, fy);
                ctx.closePath();
                ctx.fill();
              }
            }
            ctx.restore();
          }

          // If focused: Selection ring & UV glow aura
          if (state.focusedId === d.id) {
            ctx.save();
            ctx.strokeStyle = uvActive ? '#c084fc' : '#38bdf8';
            ctx.shadowColor = uvActive ? '#a855f7' : '#0284c7';
            ctx.shadowBlur = uvActive ? 12 : 6;
            ctx.lineWidth = Math.max(2.5, 3.0 * s);
            ctx.beginPath();
            ctx.ellipse(px, py - z, 8.5 * ds, 4.2 * ds, 0, 0, Math.PI * 2);
            ctx.stroke();

            // Concentric UV aura pulse
            if (uvActive || isNight || isDusk) {
                const pulse = 1.0 + Math.sin(Date.now() * 0.005) * 0.15;
                ctx.strokeStyle = 'rgba(6, 182, 212, 0.65)';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.ellipse(px, py - z, 12 * ds * pulse, 6 * ds * pulse, 0, 0, Math.PI * 2);
                ctx.stroke();
            }
            ctx.restore();
          }

          // If carrying food source (carcass, foliage bundle, or fish) in front of head
          if (d.carriedCorpse && (d.carriedCorpse.calories ?? 0) > 0 && !d.isEggStage) {
            ctx.save();
            const headPos = d.headBoneWorld || {
              x: d.x + Math.cos(d.heading || 0) * ((d.size || 0.7) * 0.42),
              y: d.y + Math.sin(d.heading || 0) * ((d.size || 0.7) * 0.42),
            };
            const snoutTileX = headPos.x + Math.cos(d.heading || 0) * 0.16;
            const snoutTileY = headPos.y + Math.sin(d.heading || 0) * 0.16;
            const jawScreenX = ox + (snoutTileX - snoutTileY) * (tw / 2);
            const jawScreenY = oy + (snoutTileX + snoutTileY) * (th / 2) - z - ds * 1.3;
            ctx.translate(jawScreenX, jawScreenY);
            const cat = d.carriedCorpse.foodCategory || (d.species === 'herbivore' ? 'vegetation' : d.species === 'piscivore' ? 'fish' : 'meat');
            ctx.fillStyle = cat === 'vegetation' ? 'rgba(34, 197, 94, 0.92)' : cat === 'fish' ? 'rgba(14, 165, 233, 0.92)' : 'rgba(220, 38, 38, 0.92)';
            ctx.beginPath();
            ctx.ellipse(0, 0, ds * 1.9, ds * 1.15, 0.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = cat === 'vegetation' ? '#bbf7d0' : cat === 'fish' ? '#bae6fd' : '#f1f5f9';
            ctx.lineWidth = Math.max(1.2, ds * 0.25);
            ctx.stroke();
            ctx.restore();
          }

          // Overlay overhead elements for dinosaur (3D model renders the character)
          ctx.save();
          ctx.translate(px, py - z);

          const sub = normalizeSubspecies(d.subspecies, d.species);
          const isCarnivore = d.species === 'carnivore';

          // RENDER POSSESSED INCUBATING EGG WHEN d.isEggStage IS TRUE
          if (d.isEggStage) {
            const maxEggT = Math.max(1, d.eggMaxTicks || 3600);
            const remEggT = Math.max(0, d.eggIncubationTicks ?? 1800);
            const incRatio = Math.max(0, Math.min(1, 1 - remEggT / maxEggT));
            const wriggleShake =
              d.lastWriggleMs && Date.now() - d.lastWriggleMs < 450
                ? Math.sin(Date.now() * 0.055) * 0.28
                : incRatio >= 0.5
                  ? Math.sin(Date.now() * 0.008) * 0.09
                  : Math.sin(Date.now() * 0.003) * 0.03;
            const eggScale = Math.max(3.8, 5.2 * s);

            ctx.save();
            ctx.rotate(wriggleShake);
            // Warm nest shadow
            ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
            ctx.beginPath();
            ctx.ellipse(0, eggScale * 0.35, eggScale * 0.95, eggScale * 0.42, 0, 0, Math.PI * 2);
            ctx.fill();

            // Ovoid egg shell
            const eggHue = d.packHue ?? (isCarnivore ? 12 : 145);
            const shellGrad = ctx.createRadialGradient(
              -eggScale * 0.25,
              -eggScale * 0.35,
              eggScale * 0.1,
              0,
              0,
              eggScale * 1.15
            );
            shellGrad.addColorStop(0, '#fefce8');
            shellGrad.addColorStop(0.55, `hsl(${eggHue}, 42%, 78%)`);
            shellGrad.addColorStop(1, `hsl(${eggHue}, 48%, 48%)`);
            ctx.fillStyle = shellGrad;
            ctx.strokeStyle = incRatio >= 0.5 ? '#38bdf8' : 'rgba(15, 23, 42, 0.85)';
            ctx.lineWidth = incRatio >= 0.5 ? 2.0 : 1.4;
            ctx.beginPath();
            ctx.ellipse(0, -eggScale * 0.2, eggScale * 0.72, eggScale * 0.98, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            // Shell fracture lines when wriggled or >= 50% incubated
            const crackLevel = (d.eggWriggleAttempts || 0) + (incRatio >= 0.75 ? 1 : 0);
            if (crackLevel > 0) {
              ctx.strokeStyle = 'rgba(15, 23, 42, 0.82)';
              ctx.lineWidth = 1.25;
              ctx.beginPath();
              ctx.moveTo(-eggScale * 0.35, -eggScale * 0.35);
              ctx.lineTo(-eggScale * 0.05, -eggScale * 0.15);
              ctx.lineTo(eggScale * 0.22, -eggScale * 0.4);
              if (crackLevel >= 2) {
                ctx.moveTo(-eggScale * 0.05, -eggScale * 0.15);
                ctx.lineTo(eggScale * 0.15, eggScale * 0.15);
              }
              ctx.stroke();
            }
            ctx.restore();
          }

          // BLOOD PARTICLES WHEN BLEEDING (Strictly tied to active bleedStacks > 0 so it stops when bleeding clots)
          const rawBleed = Number(d.bleedStacks || 0);
          const effectiveBleed = rawBleed > 0 ? rawBleed : 0;
          if (effectiveBleed > 0 && d.health > 0 && !d.dead) {
            const particleCount = Math.min(20, 4 + effectiveBleed * 3);
            const bodySpan = Math.max(10, (d.size || 1.0) * s * 10);
            const seedBase = (d.id ? d.id.charCodeAt(0) * 17 + d.id.charCodeAt(d.id.length - 1) * 31 : 13);
            const animNow = Date.now();
            for (let bi = 0; bi < particleCount; bi++) {
              const phase = ((animNow * 0.0028 + bi * 0.37 + seedBase * 0.11) % 1);
              const angle = (bi * 2.39996) + seedBase;
              const spreadR = (0.2 + ((bi * 7 + seedBase) % 10) * 0.08) * bodySpan;
              const bx = Math.cos(angle) * spreadR * (0.45 + phase * 0.55);
              // Fall from torso height down to ground
              const startY = -bodySpan * 0.65 + Math.sin(angle) * (bodySpan * 0.25);
              const fallDist = bodySpan * 0.72 * (phase * phase);
              const by = startY + fallDist;
              const dropRadius = Math.max(1.4, (1.5 + Math.min(2.4, effectiveBleed * 0.35)) * (1 - phase * 0.35) * Math.min(1.4, s * 0.45));

              ctx.save();
              ctx.fillStyle = phase > 0.82
                ? `rgba(127, 29, 29, ${(1 - phase) * 3.8})`
                : `rgba(220, 38, 38, ${0.88 - phase * 0.35})`;
              ctx.beginPath();
              // Teardrop / blood droplet shape while falling, flat splatter near ground
              if (phase < 0.82) {
                ctx.arc(bx, by, dropRadius, 0, Math.PI * 2);
                ctx.moveTo(bx - dropRadius * 0.65, by);
                ctx.lineTo(bx, by - dropRadius * 2.1);
                ctx.lineTo(bx + dropRadius * 0.65, by);
              } else {
                ctx.ellipse(bx, by, dropRadius * 1.65, dropRadius * 0.65, 0, 0, Math.PI * 2);
              }
              ctx.fill();
              ctx.restore();
            }
          }

          // Matriarch Crown icon overhead
          // Queue Dinosaur Name & Health bar badge to top overlay pass so it renders above all scenery & darkness
          const dinoFontSize = Math.max(9, Math.min(12, Math.round(8.0 * s)));
          const displayName = d.name || cleanDinoName(d.name) || sub;
          const isCarn = isCarnivore;
          const isMat = d.isMatriarch;
          const isSelectedDino = d.id === state.focusedId;
          const hpRatio = Math.max(0, Math.min(1, (d.health || 0) / (d.maxHealth || 100)));
          // Calculate elevated overhead clearance: positioned comfortably ABOVE the character's head, not in the center
          // Accounts for 3D model bounding height, flight altitude, and matriarch crown
          const flyerAlt = isAirborne ? (d.flightAltitude || 38) : 0;
          const dinoSize = Math.max(0.4, d.size || 1.0);
          const modelVisualHeight = dinoSize * (tw * 0.48);
          const overheadHeadClearance = Math.max(42, modelVisualHeight + 18 + (flyerAlt * (tw / 160)) + (isMat ? 18 : 0));
          const badgeBaseX = px;
          const badgeBaseY = (py - z) - overheadHeadClearance;

          const dinoEntityBadgeKey = `dino_${d.id}`;
          dinoNameBadges.push((tCtx = ctx) => {
            if (seenBadgeEntityIds.has(dinoEntityBadgeKey)) return;
            if (isLivePlayerView && isSelectedDino) return;
            if (isLivePlayerView && !isSelectedDino && focusedCone && !isPointInVisionCone(d.x, d.y, focusedCone)) return;
            seenBadgeEntityIds.add(dinoEntityBadgeKey);
            tCtx.save();
            tCtx.globalCompositeOperation = 'source-over';
            tCtx.filter = 'none';
            tCtx.shadowBlur = 0;
            tCtx.shadowColor = 'transparent';
            const badgeFontSize = Math.max(10, Math.min(13, Math.round(9.0 * s)));
            tCtx.font = `bold ${badgeFontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
            const crownPrefix = isMat ? '👑 ' : '';
            const streakSuffix = d.sponsorStreak && d.sponsorStreak >= 1 ? ` 🔥${d.sponsorStreak}d` : '';
            const fullLabel = `${crownPrefix}${displayName}${streakSuffix}`;
            const textW = tCtx.measureText(fullLabel).width;
            const nameBadgeW = Math.max(54, textW + 18);

            // Keep dinosaur name tag locked at its exact overhead position without shifting to make room for other things
            const adjustedBadgeY = badgeBaseY;
            const totalClusterH = 22;
            placedDinoBadgeRects.push({
              x: badgeBaseX,
              y: adjustedBadgeY,
              w: nameBadgeW,
              h: totalClusterH,
            });

            // Resolve deterministic group color strictly by packId so different groups of the same species NEVER share tag colors
            const groupLeader = d.packId
              ? state.dinos.find((m) => m.health > 0 && !m.dead && m.isMatriarch && m.packId === d.packId) ||
                state.dinos.find((m) => m.health > 0 && !m.dead && m.packId === d.packId) ||
                d
              : d;
            const matchingGroupNest = d.packId
              ? (state.nests || []).find((n) => n && n.packId === d.packId)
              : undefined;
            const groupKey = String(d.packId || groupLeader.packId || d.id || 'group');
            let resolvedGroupHue: number;
            if (typeof (matchingGroupNest as any)?.packHue === 'number' && Number.isFinite((matchingGroupNest as any).packHue)) {
              resolvedGroupHue = (((matchingGroupNest as any).packHue % 360) + 360) % 360;
            } else if (typeof d.packHue === 'number' && Number.isFinite(d.packHue)) {
              resolvedGroupHue = ((d.packHue % 360) + 360) % 360;
            } else if (typeof groupLeader.packHue === 'number' && Number.isFinite(groupLeader.packHue)) {
              resolvedGroupHue = ((Math.round(groupLeader.packHue) % 360) + 360) % 360;
            } else {
              let hash = 0;
              for (let i = 0; i < groupKey.length; i++) {
                hash = (hash * 31 + groupKey.charCodeAt(i)) | 0;
              }
              resolvedGroupHue = Math.abs(hash) % 360;
            }
            const groupDotColor = `hsl(${resolvedGroupHue}, 90%, 60%)`;

            // Only show circle group color and name (no background, no border, no health bars)
            const dotX = badgeBaseX - textW / 2 - 6;
            tCtx.fillStyle = groupDotColor;
            tCtx.beginPath();
            tCtx.arc(dotX, adjustedBadgeY, 3.8, 0, Math.PI * 2);
            tCtx.fill();

            tCtx.textAlign = 'left';
            tCtx.textBaseline = 'middle';
            tCtx.lineWidth = 2.5;
            tCtx.strokeStyle = 'rgba(2, 6, 23, 0.85)';
            tCtx.strokeText(fullLabel, dotX + 7, adjustedBadgeY);
            tCtx.fillStyle = isMat ? '#fef08a' : '#ffffff';
            tCtx.fillText(fullLabel, dotX + 7, adjustedBadgeY);

            // CHARGING LOADING BAR ON CHARACTERS WHEN CHARGING AN ATTACK OR SPRINT-CHARGE
            const nameBadgeH = 18;
            const barW = Math.max(34, nameBadgeW - 6);
            const isDazedRender = Boolean(d.dazedTimer && d.dazedTimer > 0);
            const rawHeavyCharge = Number((d as any).heavyAttackCharge || 0);
            const isChargingAttack = Boolean((d as any).isChargingHeavyAttack || rawHeavyCharge > 0.02);
            const isChargingStampede = Boolean((d.stampedeTimer && d.stampedeTimer > 0) || ((d.runMomentum || 0) > 0.35 && (d as any).isRunningHold));
            const nextTagOffsetY = adjustedBadgeY + 12;

            if (isChargingAttack || isChargingStampede) {
              const chargeRatio = isChargingAttack
                ? Math.max(0.08, Math.min(1, rawHeavyCharge))
                : Math.max(0.1, Math.min(1, Number(d.runMomentum || 0.5)));
              const chargePct = Math.round(chargeRatio * 100);
              const chargeBarW = Math.max(46, barW + 6);
              const chargeBarH = 6;
              const chargeBarY = adjustedBadgeY - nameBadgeH / 2 - chargeBarH - 3;

              tCtx.fillStyle = 'rgba(15, 23, 42, 0.92)';
              tCtx.strokeStyle = isChargingAttack ? '#f59e0b' : '#38bdf8';
              tCtx.lineWidth = 1.1;
              tCtx.beginPath();
              drawSafeRoundRect(tCtx, badgeBaseX - chargeBarW / 2, chargeBarY, chargeBarW, chargeBarH, 2.5);
              tCtx.fill();
              tCtx.stroke();

              tCtx.fillStyle = isChargingAttack
                ? (chargeRatio >= 0.85 ? '#ef4444' : '#fbbf24')
                : '#38bdf8';
              tCtx.fillRect(
                badgeBaseX - chargeBarW / 2 + 1,
                chargeBarY + 1,
                Math.max(2, (chargeBarW - 2) * chargeRatio),
                chargeBarH - 2
              );

              tCtx.font = `bold ${Math.max(7, Math.round(6.5 * s))}px ui-sans-serif, system-ui, sans-serif`;
              tCtx.fillStyle = '#fef08a';
              tCtx.textAlign = 'center';
              tCtx.textBaseline = 'bottom';
              tCtx.fillText(
                isChargingAttack ? `⚡ CHARGE ${chargePct}%` : `⚡ RAMP ${chargePct}%`,
                badgeBaseX,
                chargeBarY - 1.5
              );
            }

            // Active condition indicator tags: render each separate active status on its own line below the character nameplate
            // Verify active grapple/pin against a living partner within range so stale tags never linger
            const activeGrabTarget = d.grabTargetId
              ? state.dinos.find(
                  (od) =>
                    od.id === d.grabTargetId &&
                    od.health > 0 &&
                    !od.dead &&
                    od.state !== 'dead' &&
                    Math.hypot(od.x - d.x, od.y - d.y) <= 3.5
                )
              : null;
            const activeGrabber = d.grabbedById
              ? state.dinos.find(
                  (od) =>
                    od.id === d.grabbedById &&
                    od.health > 0 &&
                    !od.dead &&
                    od.state !== 'dead' &&
                    od.grabTargetId === d.id &&
                    Math.hypot(od.x - d.x, od.y - d.y) <= 3.5
                )
              : null;
            const isActivelyCrouching = Boolean(
              d.isCrouchWalking &&
                d.subspecies !== 'Pterodactylus' &&
                !d.isNapping &&
                d.state !== 'sleeping' &&
                !d.isPlayerRunning &&
                d.state !== 'running' &&
                d.state !== 'attacking'
            );

            const statusTags: Array<{ text: string; color: string; progress?: number }> = [];
            if (d.isEggStage) {
              const incPct = Math.round(
                Math.min(
                  99,
                  Math.max(
                    1,
                    (1 - (d.eggIncubationTicks ?? 1800) / Math.max(1, d.eggMaxTicks || 3600)) * 100
                  )
                )
              );
              statusTags.push({
                text:
                  incPct >= 50
                    ? `🥚 EGG ${incPct}% (WRIGGLE READY!)`
                    : `🥚 INCUBATING ${incPct}%`,
                color: incPct >= 50 ? '#34d399' : '#fbbf24',
                progress: incPct / 100,
              });
            } else {
              if (activeGrabber) {
                statusTags.push({ text: '⚠️ PINNED', color: '#ef4444' });
              }
              if (activeGrabTarget) {
                statusTags.push({ text: '🦷 BITE-GRAB', color: '#f43f5e' });
              }
              if (isDazedRender) {
                const dazedRecovery = Math.max(0.05, Math.min(1, 1 - (d.dazedTimer || 0) / 300));
                statusTags.push({ text: '💫 DAZED', color: '#c084fc', progress: dazedRecovery });
              }
              if (effectiveBleed > 0) {
                const clampedBleed = Math.min(10, effectiveBleed);
                const curTimer = Math.max(0, Math.min(180, d.bleedTimer ?? 180));
                const bleedRecovery = Math.max(0.05, Math.min(1, 1 - curTimer / 180));
                statusTags.push({
                  text: `🩸 ${clampedBleed}x BLEED`,
                  color: clampedBleed >= 6 ? '#ef4444' : '#f87171',
                  progress: bleedRecovery,
                });
              }
              if (d.anatomicalDamage?.limbFractured) {
                // Fractured limb heals at 65% limbIntegrity
                const boneRecovery = Math.max(0.05, Math.min(1, (d.anatomicalDamage.limbIntegrity ?? 0) / 65));
                statusTags.push({ text: '🦴 BONE BREAK', color: '#fbbf24', progress: boneRecovery });
              }
              if (d.anatomicalDamage?.organHemorrhage) {
                // Organ bleed heals at 60% organIntegrity
                const organRecovery = Math.max(0.05, Math.min(1, (d.anatomicalDamage.organIntegrity ?? 0) / 60));
                statusTags.push({ text: '🫀 ORGAN BLEED', color: '#f43f5e', progress: organRecovery });
              }
              if (d.anatomicalDamage?.tailLacerated) {
                // Tail torn heals at 60% tailIntegrity
                const tailRecovery = Math.max(0.05, Math.min(1, (d.anatomicalDamage.tailIntegrity ?? 0) / 60));
                statusTags.push({ text: '🦎 TAIL TORN', color: '#fb923c', progress: tailRecovery });
              }
              if (d.isNapping || d.state === 'sleeping') {
                const napRecovery = Math.max(
                  0.08,
                  Math.min(1, ((d.health || 0) / (d.maxHealth || 100) + (d.stamina || 0) / (d.maxStamina || 100)) * 0.5)
                );
                statusTags.push({ text: '🛌 NAPPING', color: '#7dd3fc', progress: napRecovery });
              } else if (isActivelyCrouching) {
                statusTags.push({
                  text: d.species === 'carnivore' ? '🐾 AMBUSH STALK' : '🩹 CROUCH',
                  color: '#fcd34d',
                });
              }
              if (d.subspecies === 'Pterodactylus' && (d.flightAltitude || 0) > 4) {
                if ((d.flightAltitude || 0) <= 18) {
                  statusTags.push({ text: '🌊 LOW FLIGHT', color: '#38bdf8' });
                } else {
                  statusTags.push({ text: '🦅 HIGH FLIGHT', color: '#7dd3fc' });
                }
              }
              if (d.carriedCorpse && (d.carriedCorpse.calories ?? 0) > 0) {
                const foodCat =
                  d.carriedCorpse.foodCategory ||
                  (d.species === 'herbivore' ? 'plant' : d.species === 'piscivore' ? 'fish' : 'meat');
                const foodIcon = foodCat === 'plant' ? '🌿' : foodCat === 'fish' ? '🐟' : '🥩';
                const foodName =
                  d.carriedCorpse.dinoName ||
                  (foodCat === 'plant' ? 'Foraged Flora' : foodCat === 'fish' ? 'Fresh Fish' : 'Meat Chunk');
                const isHQ = Boolean((d.carriedCorpse as any).isHighQuality || (d.carriedCorpse.quality && d.carriedCorpse.quality > 1.25));
                const cals = Math.round(d.carriedCorpse.calories || 0);
                const maxCals = Math.max(cals, d.carriedCorpse.maxCalories || cals);
                statusTags.push({
                  text: `${foodIcon} ${foodName}${isHQ ? ' ⭐' : ''} (${cals} cal)`,
                  color: isHQ ? '#fde047' : foodCat === 'plant' ? '#4ade80' : foodCat === 'fish' ? '#38bdf8' : '#fb923c',
                  progress: maxCals > 0 ? Math.max(0.1, Math.min(1, cals / maxCals)) : undefined,
                });
              }
              if (d.mudCoatTimer && d.mudCoatTimer > 0) {
                statusTags.push({
                  text: '🟫 MUD MASKED (0% SCENT)',
                  color: '#d97706',
                  progress: Math.max(0.05, Math.min(1, d.mudCoatTimer / 1800)),
                });
              }
              if (d.stampedeTimer && d.stampedeTimer > 0) {
                statusTags.push({
                  text: '⚡ STAMPEDE CHARGE',
                  color: '#38bdf8',
                  progress: Math.max(0.05, Math.min(1, d.stampedeTimer / 240)),
                });
              }
              if (d.growthSurgeTimer && d.growthSurgeTimer > 0) {
                statusTags.push({
                  text: `🌿 NOURISHED (+${d.lastGrowthSurgePct || 2}% GROWTH)`,
                  color: '#34d399',
                  progress: Math.max(0.05, Math.min(1, d.growthSurgeTimer / 360)),
                });
              }
              if (d.evolvedSubspeciesName) {
                const evoProg = Math.round(d.spiritEvolutionProgress ?? 100);
                if (evoProg < 100) {
                  statusTags.push({
                    text: `🧬 EVOLVING: ${d.evolvedSubspeciesName.toUpperCase()} (${evoProg}%)`,
                    color: '#a855f7',
                    progress: Math.max(0.05, Math.min(1, evoProg / 100)),
                  });
                } else {
                  statusTags.push({
                    text: `👑 ${d.evolvedSubspeciesName.toUpperCase()}`,
                    color: '#c084fc',
                  });
                }
              } else if (d.tier === 'ancient' && d.spiritEvolutionReady) {
                statusTags.push({
                  text: `🟣 SPIRIT FULL — EVOLVE IN DNA PANEL`,
                  color: '#c084fc',
                  progress: 1,
                });
              }
            }

            if (statusTags.length > 0) {
              tCtx.font = `bold ${Math.max(8, Math.round(7.0 * s))}px ui-sans-serif, system-ui, sans-serif`;
              const stH = 12;
              statusTags.forEach((tag, idx) => {
                const stW = tCtx.measureText(tag.text).width + 8;
                const stY = nextTagOffsetY + idx * (stH + 2) + stH / 2;
                const pillX = badgeBaseX - stW / 2;
                const pillY = stY - stH / 2;

                // 1. Dark base background
                tCtx.fillStyle = 'rgba(15, 23, 42, 0.92)';
                tCtx.beginPath();
                drawSafeRoundRect(tCtx, pillX, pillY, stW, stH, 2.5);
                tCtx.fill();

                // 2. Progress bar fill behind the status text showing recovery/duration
                if (tag.progress !== undefined) {
                  const clampedProg = Math.max(0, Math.min(1, tag.progress));
                  const fillW = Math.max(2, (stW - 2) * clampedProg);
                  tCtx.save();
                  tCtx.globalAlpha = 0.38;
                  tCtx.fillStyle = tag.color;
                  tCtx.fillRect(pillX + 1, pillY + 1, fillW, stH - 2);
                  tCtx.globalAlpha = 0.85;
                  tCtx.fillRect(pillX + fillW, pillY + 1, 1.5, stH - 2);
                  tCtx.restore();
                }

                // 3. Pill border and status text on top
                tCtx.strokeStyle = tag.color;
                tCtx.lineWidth = 1.0;
                tCtx.beginPath();
                drawSafeRoundRect(tCtx, pillX, pillY, stW, stH, 2.5);
                tCtx.stroke();

                tCtx.fillStyle = '#ffffff';
                tCtx.textAlign = 'center';
                tCtx.textBaseline = 'middle';
                tCtx.fillText(tag.text, badgeBaseX, stY);
              });
            }
            tCtx.restore();
          });

          ctx.restore();
        } else if (item.type === 'tree' || item.type === 'rock') {
            const isTree = item.type === 'tree';
            const tr = item.data;
            const ts = tr.size * s;

            // Ground contact shadow beneath 3D vegetation / fallen log / geology model
            const isLog = tr.type === 'fallen_tree' || tr.type === 'hollow_log';
            const isMelon = tr.type === 'melon_patch';
            const shadowRadius = (tr.size || 1.0) * s * (isTree ? (isLog ? 14.0 : isMelon ? 4.8 : 10.0) : 8.5);

            ctx.save();
            ctx.fillStyle = 'rgba(2, 6, 23, 0.32)';
            ctx.beginPath();
            if (isLog) {
                // Elongated horizontal shadow for fallen logs
                ctx.ellipse(px, py - z, shadowRadius * 1.3, shadowRadius * 0.45, 0.15, 0, Math.PI * 2);
            } else {
                ctx.ellipse(px, py - z, shadowRadius, shadowRadius * 0.48, 0, 0, Math.PI * 2);
            }
            ctx.fill();
            ctx.restore();

            // Food source tags on all edible Nature Forest Mega Pack vegetation
            const isEdibleFlora = isTree && [
              'melon_patch', 'berry_bush', 'sapling', 'broadleaf', 'fern', 'bush',
              'clover', 'mushroom', 'grass', 'flower', 'seed_debris', 'moss_patch',
              'fallen_tree', 'hollow_log'
            ].includes(tr.type);

            if (isEdibleFlora) {
                const defaultCal = getFloraBaseCalories(tr.type);
                const isHQ = Boolean(tr.isHighQuality || (tr.quality && tr.quality > 1.15));
                const isLowQualityTrampled = Boolean(tr.isTrampled || (tr.quality !== undefined && tr.quality < 0.85));
                const maxCal = tr.maxCalories || (isHQ ? Math.round(defaultCal * 1.6) : defaultCal);
                const cal = Math.max(0, Math.min(maxCal, Math.round(tr.calories ?? maxCal)));
                let icon = '🌿';
                if (tr.type === 'melon_patch') icon = '🍉';
                else if (tr.type === 'berry_bush') icon = '🫐';
                else if (tr.type === 'mushroom') icon = '🍄';
                else if (tr.type === 'flower') icon = '🌸';
                else if (tr.type === 'bush') icon = '🍃';
                else if (tr.type === 'fern') icon = '🌿';
                else if (tr.type === 'clover') icon = '☘️';
                else if (tr.type === 'sapling') icon = '🌱';
                else if (tr.type === 'broadleaf') icon = '🪴';
                else if (tr.type === 'seed_debris') icon = '🌰';
                else if (tr.type === 'moss_patch') icon = '🪨';
                else if (tr.type === 'fallen_tree' || tr.type === 'hollow_log') icon = '🪵';
                else if (tr.type === 'grass') icon = '🌾';

                const spiritPrefix = tr.hasSpiritPower ? '🟣' : '';
                const label = cal > 0 ? `${spiritPrefix}${isHQ ? '★' : isLowQualityTrampled ? '↓' : ''}${icon} ${cal}` : `🌱 0`;
                
                // Position tag comfortably ABOVE the food source object canopy, not in its center
                const treeVisualHeight = isLog ? (tw * 0.22) : isMelon ? (tw * 0.16) : (tw * 0.48 * (tr.size || 1.0));
                const floraElevation = Math.max(isMelon ? 20 : 30, treeVisualHeight + 16);
                const floraTagBaseX = px;
                const floraTagBaseY = (py - z) - floraElevation;

                const floraBadgeKey = `flora_${tr.id || `${Math.round(tr.x * 10)}_${Math.round(tr.y * 10)}`}`;
                topOverlayBadges.push((tCtx = ctx) => {
                    tCtx.save();
                    tCtx.globalCompositeOperation = 'source-over';
                    tCtx.filter = 'none';
                    tCtx.shadowBlur = 0;
                    tCtx.shadowColor = 'transparent';
                    const tagFontSize = Math.max(9, Math.min(12, Math.round(8.0 * s)));
                    tCtx.font = `bold ${tagFontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
                    const textWidth = tCtx.measureText(label).width;
                    const badgeW = textWidth + 14;
                    const badgeH = Math.max(16, tagFontSize + 5);
                    if (!tryRegisterBadgeRect(floraTagBaseX, floraTagBaseY, badgeW, badgeH, floraBadgeKey)) {
                        tCtx.restore();
                        return;
                    }

                    tCtx.fillStyle = cal > 0 ? (isHQ ? 'rgba(30, 27, 75, 0.94)' : 'rgba(15, 23, 42, 0.92)') : 'rgba(30, 41, 59, 0.92)';
                    tCtx.strokeStyle = cal > 0 
                        ? (isHQ ? '#facc15' : tr.type === 'melon_patch' ? 'rgba(34, 197, 94, 0.85)' : tr.type === 'flower' ? 'rgba(236, 72, 153, 0.85)' : tr.type === 'berry_bush' ? 'rgba(168, 85, 247, 0.85)' : 'rgba(56, 189, 248, 0.85)')
                        : 'rgba(148, 163, 184, 0.5)';
                    tCtx.lineWidth = isHQ ? 1.5 : 1.2;
                    tCtx.beginPath();
                    drawSafeRoundRect(tCtx, floraTagBaseX - badgeW / 2, floraTagBaseY - badgeH / 2, badgeW, badgeH, 4);
                    tCtx.fill();
                    tCtx.stroke();

                    tCtx.fillStyle = cal > 0 ? (isHQ ? '#fef08a' : '#f0fdf4') : '#94a3b8';
                    tCtx.textAlign = 'center';
                    tCtx.textBaseline = 'middle';
                    tCtx.fillText(label, floraTagBaseX, floraTagBaseY);
                    tCtx.restore();
                });
            }

            // 2.5D Bush Drawing from authentic ground tileset (tile_028, tile_029, tile_040) with weather-scaled wind sway
            if (isTree && (tr.type === 'bush' || tr.type === 'berry_bush')) {
                const bushKey = tr.type === 'berry_bush' ? 'tile_040' : (tr.id.charCodeAt(0) % 2 === 0 ? 'tile_028' : 'tile_029');
                const bushImg = tileCache[bushKey] || spriteCache[bushKey];
                if (isDrawableReady(bushImg)) {
                    ctx.save();
                    const weatherMult =
                        state.weather === 'MONSOON'
                            ? 2.65
                            : state.weather === 'STORM'
                              ? 1.85
                              : state.weather === 'FLOOD'
                                ? 1.45
                                : state.weather === 'RAIN'
                                  ? 1.05
                                  : 0.45;
                    const windTotal = (((state as any).windSpeed || 0.45) + ((state as any).windGust || 0.15)) * weatherMult;
                    const windPhase = Date.now() * (state.weather === 'MONSOON' ? 0.0065 : state.weather === 'STORM' ? 0.005 : 0.003) + tr.x * 0.7 + tr.y * 0.5;
                    const windSwayPx = Math.sin(windPhase) * Math.min(tw * 0.22, windTotal * (tw * 0.018));
                    const rustleX = (tr.rustleTimer && tr.rustleTimer > 0)
                        ? Math.sin(Date.now() * 0.04) * (tr.rustleAmount || 3.0) * (tr.rustleTimer / 30)
                        : 0;
                    const bW = tw * 0.85 * (tr.size || 1.0);
                    const bH = th * 1.7 * (tr.size || 1.0);
                    ctx.drawImage(bushImg, px - bW / 2 + rustleX + windSwayPx, py - z - bH * 0.65, bW, bH);
                    ctx.restore();
                }
            }

            // UV Fluorescence overlay for vegetation - strictly within selected character FOV!
            const inFloraFov = focusedCone ? isPointInVisionCone(tr.x, tr.y, focusedCone) : false;
            if (isTree && uvActive && inFloraFov) {
                ctx.save();
                const time = Date.now() * 0.003;
                if (tr.type === 'flower') {
                    // Radiant magenta & golden UV luminescence for petals
                    ctx.fillStyle = 'rgba(236, 72, 153, 0.9)';
                    for (let d = 0; d < 4; d++) {
                        const fx = px + Math.sin(d * 1.5 + time) * (ts * 3.0);
                        const fy = py - z - (8 * s) + Math.cos(d * 2.1) * (ts * 1.8);
                        ctx.beginPath();
                        ctx.arc(fx, fy, Math.max(1.5, 2.0 * s), 0, Math.PI * 2);
                        ctx.fill();
                    }
                } else if (tr.type === 'fern') {
                    // Phosphorescent green & violet spore dots
                    ctx.fillStyle = 'rgba(74, 222, 128, 0.85)';
                    for (let d = 0; d < 5; d++) {
                        const fx = px + Math.sin(d * 1.5 + time) * (ts * 3.5);
                        const fy = py - z - (10 * s) + Math.cos(d * 2.1) * (ts * 2.0);
                        ctx.beginPath();
                        ctx.arc(fx, fy, Math.max(1.2, 1.8 * s), 0, Math.PI * 2);
                        ctx.fill();
                    }
                } else if (tr.type === 'berry_bush') {
                    // Glowing fluorescent magenta berries
                    ctx.fillStyle = 'rgba(244, 63, 94, 0.95)';
                    ctx.shadowColor = '#f43f5e';
                    ctx.shadowBlur = 6;
                    for (let d = 0; d < 4; d++) {
                        const bx = px + Math.cos(d * 1.8) * (ts * 3.0);
                        const by = py - z - (12 * s) + Math.sin(d * 1.8) * (ts * 1.8);
                        ctx.beginPath();
                        ctx.arc(bx, by, Math.max(1.5, 2.5 * s), 0, Math.PI * 2);
                        ctx.fill();
                    }
                } else if (tr.type === 'melon_patch') {
                    // Glowing bioluminescent veins
                    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
                    ctx.shadowColor = '#38bdf8';
                    ctx.shadowBlur = 5;
                    ctx.lineWidth = 1.2;
                    ctx.beginPath();
                    ctx.arc(px, py - z - 4 * s, ts * 2.5, 0, Math.PI * 2);
                    ctx.stroke();
                } else {
                    // Trees & Fallen Logs: Trunk & canopy bioluminescent lichen sheen
                    ctx.fillStyle = 'rgba(45, 212, 191, 0.45)';
                    ctx.beginPath();
                    ctx.ellipse(px, py - z - 18 * s, ts * 4, ts * 2, 0, 0, Math.PI * 2);
                    ctx.fill();
                }
                ctx.restore();
            }
        } else if (item.type === 'egg') {
            const egg = item.data;
            const realScale = getSpeciesRealisticEggSize(egg?.subspecies, egg?.species);
            const eggS = Math.max(1.8, s * (realScale * 8.2)); // Scaled down proportionally below hatchling size
            const isEggOnSpire = egg?.species === 'piscivore' && (egg?.subspecies === 'Pterodactylus' || state.grid[Math.floor(egg.x)]?.[Math.floor(egg.y)]?.isSpire);
            const eggLift = isEggOnSpire ? th * 0.7 : 0;
            const eggBaseY = py - z - eggLift;
            
            // Nest straw/ground shadow scaled to egg size
            ctx.fillStyle = 'rgba(20, 15, 10, 0.4)';
            ctx.beginPath();
            ctx.ellipse(px, eggBaseY, 2.2 * eggS, 1.2 * eggS, 0, 0, Math.PI * 2);
            ctx.fill();

            // Straw ring
            ctx.strokeStyle = '#854d0e';
            ctx.lineWidth = Math.max(1.5, eggS * 0.2);
            ctx.beginPath();
            ctx.ellipse(px, eggBaseY, 1.8 * eggS, 0.9 * eggS, 0, 0, Math.PI * 2);
            ctx.stroke();

            // Egg body
            const hue = egg?.packHue !== undefined ? egg.packHue : 40;
            const isCarn = egg?.species === 'carnivore';
            const sub = egg?.subspecies || '';
            const isTheropodElongated = isCarn || sub === 'Oviraptor';
            const baseColor = isCarn ? `hsl(${hue}, 60%, 75%)` : '#f1f5f9';
            const shadeColor = isCarn ? `hsl(${hue}, 50%, 45%)` : '#94a3b8';

            // Egg base (theropods are elongated, herbivores sub-spherical, pterosaurs small delicate ovals)
            const radX = isTheropodElongated ? 0.95 * eggS : 1.25 * eggS;
            const radY = isTheropodElongated ? 1.75 * eggS : 1.35 * eggS;
            const centerOffsetY = isTheropodElongated ? -1.3 * eggS : -1.1 * eggS;

            ctx.fillStyle = baseColor;
            ctx.beginPath();
            ctx.ellipse(px, eggBaseY + centerOffsetY, radX, radY, 0, 0, Math.PI * 2);
            ctx.fill();

            // Shading crescent
            ctx.fillStyle = shadeColor;
            ctx.beginPath();
            ctx.ellipse(px + 0.35 * eggS, eggBaseY + centerOffsetY + 0.15 * eggS, radX * 0.6, radY * 0.85, Math.PI / 8, 0, Math.PI * 2);
            ctx.fill();

            // Highlight glint
            ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
            ctx.beginPath();
            ctx.ellipse(px - radX * 0.45, eggBaseY + centerOffsetY - radY * 0.5, radX * 0.25, radY * 0.35, -Math.PI / 6, 0, Math.PI * 2);
            ctx.fill();

            // Queue egg tag to top overlay pass
            const eggLabel = egg?.supporter ? `🥚 ${egg.supporter}` : `🥚 Egg`;
            const eggTagBaseX = px;
            const eggTagBaseY = eggBaseY - 2.8 * eggS;
            const eggBadgeKey = `egg_${egg?.id || `${Math.round((egg?.x || 0) * 10)}_${Math.round((egg?.y || 0) * 10)}`}`;
            topOverlayBadges.push((tCtx = ctx) => {
              tCtx.save();
              const tagFont = Math.max(9, Math.round(8 * s));
              tCtx.font = `bold ${tagFont}px ui-sans-serif, system-ui, sans-serif`;
              const textW = tCtx.measureText(eggLabel).width;
              const badgeW = textW + 12;
              const badgeH = 15;
              if (!tryRegisterBadgeRect(eggTagBaseX, eggTagBaseY, badgeW, badgeH, eggBadgeKey)) {
                tCtx.restore();
                return;
              }
              tCtx.fillStyle = 'rgba(15, 23, 42, 0.90)';
              tCtx.strokeStyle = isCarn ? 'rgba(239, 68, 68, 0.75)' : 'rgba(56, 189, 248, 0.75)';
              tCtx.lineWidth = 1.0;
              tCtx.beginPath();
              drawSafeRoundRect(tCtx, eggTagBaseX - badgeW / 2, eggTagBaseY - badgeH / 2, badgeW, badgeH, 3);
              tCtx.fill();
              tCtx.stroke();
              tCtx.fillStyle = isCarn ? '#fecaca' : '#e0f2fe';
              tCtx.textAlign = 'center';
              tCtx.textBaseline = 'middle';
              tCtx.fillText(eggLabel, eggTagBaseX, eggTagBaseY);
              tCtx.restore();
            });
        } else if (item.type === 'critter') {
            const c = item.data;
            // Visible mammal scale for badger, wolf, boar, stag relative to dinosaurs
            const cs = Math.max(8, (c.size || 0.38) * s * 4.8);
            ctx.fillStyle = 'rgba(0,0,0,0.35)';
            ctx.beginPath(); ctx.ellipse(px, py - z, 1.1 * cs, 0.55 * cs, 0, 0, Math.PI * 2); ctx.fill();
            
            // Determine isometric direction from heading
            const heading = c.heading || 0;
            const angle = ((heading % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
            let dir: 'NE' | 'NW' | 'SE' | 'SW' = 'SE';
            if (angle >= Math.PI * 1.75 || angle < Math.PI * 0.25) dir = 'SE';
            else if (angle >= Math.PI * 0.25 && angle < Math.PI * 0.75) dir = 'SW';
            else if (angle >= Math.PI * 0.75 && angle < Math.PI * 1.25) dir = 'NW';
            else dir = 'NE';

            const isMoving = c.state === 'running' || c.state === 'fleeing' || c.state === 'walking' || c.state === 'attacking';
            const isRunning = c.state === 'running' || c.state === 'fleeing';
            let spriteKey = '';
            if (c.type === 'boar') {
                const f = isRunning ? (Math.floor(Date.now() / 120) % 4) : (Math.floor(Date.now() / 180) % 7);
                spriteKey = isRunning ? `boar_${dir}_run_${f}` : `boar_${dir}_idle_${f}`;
                if (!spriteCache[spriteKey]) {
                    spriteKey = isRunning ? `boar_${dir}_run_0` : `boar_${dir}_idle_0`;
                }
            } else if (c.type === 'badger') {
                spriteKey = isRunning ? `critter_badger_${dir}_walk` : `critter_badger_${dir}_idle`;
                if (!spriteCache[spriteKey]) spriteKey = `critter_badger_${dir}_idle`;
            } else if (c.type === 'stag') {
                spriteKey = isRunning ? `critter_stag_${dir}_run` : `critter_stag_${dir}_idle`;
                if (!spriteCache[spriteKey]) spriteKey = `critter_stag_${dir}_walk`;
            } else if (c.type === 'wolf') {
                spriteKey = isMoving ? 'wolf-run' : 'wolf-idle';
                if (!spriteCache[spriteKey]) spriteKey = isMoving ? 'wolf-idle' : 'wolf-run';
            }

            const sprite = spriteCache[spriteKey];
            if (isDrawableReady(sprite)) {
                const { w: sw, h: sh } = getDrawableDims(sprite);
                if (c.type === 'wolf' && (sh === 256 || Math.abs(sh - 256) < 10 || sh === 64 * 4)) {
                    // Wolf 4-row layout of 64x64 cells: Row 0 = SE, Row 1 = SW, Row 2 = NW, Row 3 = NE
                    const row = dir === 'SE' ? 0 : dir === 'SW' ? 1 : dir === 'NW' ? 2 : 3;
                    const frameWidth = 64;
                    const numCols = Math.max(1, Math.floor(sw / frameWidth));
                    const col = Math.floor(Date.now() / (isMoving ? 90 : 140)) % numCols;
                    const drawW = cs * 1.8;
                    const drawH = drawW;
                    ctx.drawImage(sprite, col * frameWidth, row * 64, frameWidth, 64, px - drawW / 2, py - z - drawH * 0.85, drawW, drawH);
                } else if (c.type === 'badger' && sw >= 42) {
                    // Authentic badger sprite strip: 42px width x 32px height frames (22 frames)
                    const frameWidth = 42;
                    const numFrames = Math.max(1, Math.floor(sw / frameWidth));
                    const fIdx = Math.floor(Date.now() / 120) % numFrames;
                    const drawW = cs * 1.8;
                    const drawH = drawW * (sh / frameWidth);
                    ctx.drawImage(sprite, fIdx * frameWidth, 0, frameWidth, sh, px - drawW / 2, py - z - drawH * 0.85, drawW, drawH);
                } else if (c.type === 'stag' && sw >= 32) {
                    // Authentic stag sprite strip: 32px width x 41px height frames (24 frames)
                    const frameWidth = 32;
                    const numFrames = Math.max(1, Math.floor(sw / frameWidth));
                    const fIdx = Math.floor(Date.now() / 120) % numFrames;
                    const drawW = cs * 1.8;
                    const drawH = drawW * (sh / frameWidth);
                    ctx.drawImage(sprite, fIdx * frameWidth, 0, frameWidth, sh, px - drawW / 2, py - z - drawH * 0.85, drawW, drawH);
                } else if (sw > sh * 1.5) {
                    // Other horizontal sprite strips (e.g. boar strip)
                    const frameWidth = 46;
                    const numFrames = Math.max(1, Math.floor(sw / frameWidth));
                    const fIdx = Math.floor(Date.now() / 120) % numFrames;
                    const drawW = cs * 1.8;
                    const drawH = drawW * (sh / frameWidth);
                    ctx.drawImage(sprite, fIdx * frameWidth, 0, frameWidth, sh, px - drawW / 2, py - z - drawH * 0.85, drawW, drawH);
                } else {
                    const drawW = cs * 1.8;
                    const drawH = drawW * (sh / sw);
                    ctx.drawImage(sprite, 0, 0, sw, sh, px - drawW / 2, py - z - drawH * 0.85, drawW, drawH);
                }
            } else {
                if (c.type === 'boar') {
                    // Wild Boar: stout bristly dark body, snout, white tusks (half size)
                    ctx.fillStyle = '#451a03';
                    ctx.beginPath(); ctx.ellipse(px, py - z - cs * 0.8, cs * 1.1, cs * 0.7, 0, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = '#78350f';
                    ctx.beginPath(); ctx.ellipse(px + (dir.includes('E') ? cs * 0.5 : -cs * 0.5), py - z - cs * 0.7, cs * 0.5, cs * 0.4, 0, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = '#f8fafc';
                    ctx.beginPath(); ctx.arc(px + (dir.includes('E') ? cs * 0.7 : -cs * 0.7), py - z - cs * 0.6, cs * 0.2, 0, Math.PI * 2); ctx.fill();
                } else if (c.type === 'badger') {
                    // Badger: slate body, white stripe and black eye markings (half size)
                    ctx.fillStyle = '#334155';
                    ctx.beginPath(); ctx.ellipse(px, py - z - cs * 0.6, cs * 1.0, cs * 0.6, 0, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = '#f8fafc';
                    ctx.beginPath(); ctx.ellipse(px, py - z - cs * 0.8, cs * 0.5, cs * 0.35, 0, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = '#0f172a';
                    ctx.fillRect(px - cs * 0.4, py - z - cs * 0.9, cs * 0.25, cs * 0.35);
                    ctx.fillRect(px + cs * 0.15, py - z - cs * 0.9, cs * 0.25, cs * 0.35);
                } else if (c.type === 'stag') {
                    // Stag: amber coat, stately branched antlers (half size)
                    ctx.fillStyle = '#b45309';
                    ctx.beginPath(); ctx.ellipse(px, py - z - cs * 0.9, cs * 1.0, cs * 0.7, 0, 0, Math.PI * 2); ctx.fill();
                    ctx.strokeStyle = '#78350f';
                    ctx.lineWidth = Math.max(1.2, cs * 0.2);
                    ctx.beginPath();
                    ctx.moveTo(px - cs * 0.2, py - z - cs * 1.3);
                    ctx.lineTo(px - cs * 0.6, py - z - cs * 2.1);
                    ctx.lineTo(px - cs * 1.1, py - z - cs * 2.5);
                    ctx.moveTo(px + cs * 0.2, py - z - cs * 1.3);
                    ctx.lineTo(px + cs * 0.6, py - z - cs * 2.1);
                    ctx.lineTo(px + cs * 1.1, py - z - cs * 2.5);
                    ctx.stroke();
                } else if (c.type === 'wolf') {
                    // Wolf: charcoal coat, pointed ears, lupine silhouette
                    ctx.fillStyle = '#475569';
                    ctx.beginPath(); ctx.ellipse(px, py - z - cs * 0.8, cs * 1.3, cs * 0.7, 0, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = '#1e293b';
                    ctx.beginPath();
                    ctx.moveTo(px - cs * 0.5, py - z - cs * 1.2);
                    ctx.lineTo(px - cs * 0.8, py - z - cs * 1.8);
                    ctx.lineTo(px - cs * 0.2, py - z - cs * 1.4);
                    ctx.fill();
                    ctx.beginPath();
                    ctx.moveTo(px + cs * 0.5, py - z - cs * 1.2);
                    ctx.lineTo(px + cs * 0.8, py - z - cs * 1.8);
                    ctx.lineTo(px + cs * 0.2, py - z - cs * 1.4);
                    ctx.fill();
                } else if (c.type === 'chicken') {
                    ctx.fillStyle = '#b45309';
                    ctx.beginPath(); ctx.ellipse(px, py - z - cs * 0.65, cs * 0.75, cs * 0.55, 0, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = '#ef4444';
                    ctx.beginPath(); ctx.arc(px + cs * 0.35, py - z - cs * 1.05, cs * 0.22, 0, Math.PI * 2); ctx.fill();
                } else if (c.type === 'duck') {
                    ctx.fillStyle = '#f8fafc';
                    ctx.beginPath(); ctx.ellipse(px, py - z - cs * 0.65, cs * 0.85, cs * 0.55, 0, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = '#f59e0b';
                    ctx.beginPath(); ctx.ellipse(px + cs * 0.55, py - z - cs * 0.8, cs * 0.28, cs * 0.16, 0, 0, Math.PI * 2); ctx.fill();
                } else if (c.type === 'pig') {
                    ctx.fillStyle = '#f472b6';
                    ctx.beginPath(); ctx.ellipse(px, py - z - cs * 0.75, cs * 1.05, cs * 0.68, 0, 0, Math.PI * 2); ctx.fill();
                } else if (c.type === 'sheep') {
                    ctx.fillStyle = '#f1f5f9';
                    ctx.beginPath(); ctx.ellipse(px, py - z - cs * 0.8, cs * 1.1, cs * 0.78, 0, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = '#1e293b';
                    ctx.beginPath(); ctx.arc(px + cs * 0.65, py - z - cs * 0.85, cs * 0.35, 0, Math.PI * 2); ctx.fill();
                } else if (c.type === 'cow') {
                    ctx.fillStyle = '#f8fafc';
                    ctx.beginPath(); ctx.ellipse(px, py - z - cs * 0.9, cs * 1.35, cs * 0.85, 0, 0, Math.PI * 2); ctx.fill();
                    ctx.fillStyle = '#1e293b';
                    ctx.beginPath(); ctx.ellipse(px - cs * 0.2, py - z - cs * 0.95, cs * 0.55, cs * 0.45, 0, 0, Math.PI * 2); ctx.fill();
                } else {
                    ctx.fillStyle = '#64748b';
                    ctx.beginPath(); ctx.ellipse(px, py - z - cs, 1.2 * cs, 0.8 * cs, 0, 0, Math.PI * 2); ctx.fill();
                }
            }
        } else if (item.type === 'prey') {
            const p = item.data;
            const ps = Math.max(1.2, (p.size || 1.5)) * s * 5.8;
            const heading = p.heading || 0;
            const calPercent = p.maxCalories ? Math.max(0, Math.min(1, p.calories / p.maxCalories)) : 1.0;

            const isFishFood = Boolean(
                p.foodCategory === 'fish' ||
                (p.corpseType as string) === 'fish' ||
                p.subspecies === 'fish'
            );

            ctx.save();
            ctx.translate(px, py - z);

            // 1. Ground moisture / blood pool under food source
            const bloodAlpha = Math.max(0.4, 0.75 * calPercent);
            ctx.fillStyle = isFishFood
                ? `rgba(14, 116, 144, ${bloodAlpha * 0.65})`
                : `rgba(127, 29, 29, ${bloodAlpha})`;
            ctx.beginPath();
            ctx.ellipse(0, 0, (isFishFood ? 2.6 : 4.2) * ps, (isFishFood ? 1.35 : 2.2) * ps, 0, 0, Math.PI * 2);
            ctx.fill();

            if (!isFishFood) {
                // Blood splatters & stains
                ctx.fillStyle = `rgba(88, 18, 18, ${bloodAlpha * 0.85})`;
                ctx.beginPath();
                ctx.ellipse(2.6 * ps, 0.8 * ps, 1.3 * ps, 0.6 * ps, 0.35, 0, Math.PI * 2);
                ctx.ellipse(-2.9 * ps, -0.6 * ps, 1.5 * ps, 0.7 * ps, -0.25, 0, Math.PI * 2);
                ctx.ellipse(-0.5 * ps, 1.4 * ps, 1.1 * ps, 0.5 * ps, 0.1, 0, Math.PI * 2);
                ctx.fill();
            }

            // 2. Fallen Carcass / Caught Fish Body (lying on its side)
            ctx.save();
            ctx.rotate(heading * 0.5);

            // Shadow under carcass
            ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
            ctx.beginPath();
            ctx.ellipse(0, ps * 0.25, (isFishFood ? 2.2 : 3.4) * ps, (isFishFood ? 1.0 : 1.5) * ps, 0, 0, Math.PI * 2);
            ctx.fill();

            const isRotten = Boolean(p.isRotten || p.isSpoiled || (p.decayTicks && p.decayTicks >= (isFishFood ? 7200 : 10800)) || p.hasFlies);
            const foodCat = isFishFood ? 'fish' : (p.foodCategory || 'meat');

            if (foodCat === 'fish') {
                // Dead Fish Food Source brought to nest (rots if not eaten fast enough)
                const fLen = 2.1 * ps;
                const fWid = 0.95 * ps;
                ctx.fillStyle = isRotten ? '#3f4d3b' : '#0284c7';
                ctx.beginPath();
                ctx.moveTo(fLen, 0);
                ctx.quadraticCurveTo(0, -fWid, -fLen * 0.75, 0);
                ctx.lineTo(-fLen * 1.25, -fWid * 0.75);
                ctx.lineTo(-fLen * 0.95, 0);
                ctx.lineTo(-fLen * 1.25, fWid * 0.75);
                ctx.quadraticCurveTo(0, fWid, fLen, 0);
                ctx.closePath();
                ctx.fill();

                // Silver-cyan belly & scales sheen (turns dull olive-grey when rotten)
                ctx.fillStyle = isRotten ? '#64748b' : '#bae6fd';
                ctx.beginPath();
                ctx.ellipse(fLen * 0.05, fWid * 0.18, fLen * 0.65, fWid * 0.42, 0, 0, Math.PI * 2);
                ctx.fill();

                // Gill & Eye
                ctx.strokeStyle = isRotten ? '#1e293b' : '#0369a1';
                ctx.lineWidth = Math.max(1, ps * 0.18);
                ctx.beginPath();
                ctx.arc(fLen * 0.42, 0, fWid * 0.45, 0.4, Math.PI - 0.4);
                ctx.stroke();

                ctx.fillStyle = isRotten ? '#bef264' : '#0f172a';
                ctx.beginPath();
                ctx.arc(fLen * 0.62, -fWid * 0.15, Math.max(1.2, ps * 0.22), 0, Math.PI * 2);
                ctx.fill();
            } else if (foodCat === 'bark') {
                // Stripped Tree Bark on the ground (rich in tree fibers for Stags)
                ctx.fillStyle = '#451a03';
                ctx.beginPath();
                ctx.ellipse(0, 0, 2.2 * ps, 0.9 * ps, 0.25, 0, Math.PI * 2);
                ctx.fill();

                ctx.strokeStyle = '#78350f';
                ctx.lineWidth = Math.max(1.5, ps * 0.25);
                ctx.beginPath();
                ctx.arc(-0.4 * ps, 0, ps * 1.2, 0.2, Math.PI * 0.9);
                ctx.stroke();

                ctx.strokeStyle = '#92400e';
                ctx.beginPath();
                ctx.arc(0.4 * ps, -ps * 0.2, ps * 0.9, 0.4, Math.PI * 1.1);
                ctx.stroke();
            } else if (foodCat === 'spoiled_vegetation') {
                // Trampled bruised vegetation fronds
                ctx.fillStyle = isRotten ? '#2d3728' : '#166534';
                ctx.beginPath();
                ctx.ellipse(0, 0, 2.0 * ps, ps * 1.1, -0.2, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = isRotten ? '#3f4c3a' : '#22c55e';
                for (let leaf = 0; leaf < 3; leaf++) {
                    ctx.beginPath();
                    ctx.ellipse((leaf - 1) * ps * 0.8, (leaf % 2 === 0 ? 1 : -1) * ps * 0.3, ps * 0.9, ps * 0.45, leaf * 0.6, 0, Math.PI * 2);
                    ctx.fill();
                }
            } else if (foodCat === 'trampled_fruit') {
                // Crushed wild melon / bruised fruit
                ctx.fillStyle = isRotten ? '#3a3f2d' : '#047857';
                ctx.beginPath();
                ctx.ellipse(0, 0, 1.8 * ps, ps * 1.2, 0.1, 0, Math.PI * 2);
                ctx.fill();

                ctx.fillStyle = isRotten ? '#524332' : '#f43f5e';
                ctx.beginPath();
                ctx.ellipse(0, -ps * 0.1, ps * 1.1, ps * 0.7, 0, 0, Math.PI * 2);
                ctx.fill();
            } else {
                // Carcass flesh base (fresh dark crimson vs rotten olive-grey)
                ctx.fillStyle = isRotten ? '#283324' : '#581c1c';
                ctx.beginPath();
                ctx.ellipse(0, 0, 2.9 * ps, 1.35 * ps, 0, 0, Math.PI * 2);
                ctx.fill();

                // Flesh / meat chunks
                ctx.fillStyle = isRotten ? '#394634' : '#991b1b';
                ctx.beginPath();
                ctx.ellipse(-ps * 0.4, -ps * 0.2, 1.9 * ps, ps * 0.9, -0.1, 0, Math.PI * 2);
                ctx.fill();

                // Raw meat vs decomposing sickly highlight
                ctx.fillStyle = isRotten ? '#506148' : '#dc2626';
                ctx.beginPath();
                ctx.ellipse(ps * 0.3, -ps * 0.1, 1.2 * ps, ps * 0.6, 0.15, 0, Math.PI * 2);
                ctx.fill();

                // 3. Fallen Head, Neck & Limbs
                ctx.fillStyle = isRotten ? '#1f291c' : '#450a0a';
                ctx.beginPath();
                ctx.ellipse(2.7 * ps, ps * 0.3, ps * 1.15, ps * 0.6, 0.4, 0, Math.PI * 2);
                ctx.fill();
                // Fallen legs
                ctx.fillStyle = isRotten ? '#1a2217' : '#3e0808';
                ctx.beginPath();
                ctx.ellipse(-ps * 1.2, ps * 0.85, ps * 1.35, ps * 0.4, 0.6, 0, Math.PI * 2);
                ctx.ellipse(ps * 0.8, ps * 0.9, ps * 1.1, ps * 0.35, 0.4, 0, Math.PI * 2);
                ctx.fill();

                // 4. Exposed Skeletal Rib Cage & Spine (bright ivory bone)
                ctx.strokeStyle = isRotten ? '#cbd5e1' : '#f8fafc';
                ctx.lineWidth = Math.max(1.5, ps * 0.22);
                ctx.lineCap = 'round';

                // Curved rib arches
                const ribCount = 4;
                for (let r = 0; r < ribCount; r++) {
                    const rx = (-1.0 + r * 0.7) * ps;
                    ctx.beginPath();
                    ctx.moveTo(rx, -ps * 0.7);
                    ctx.quadraticCurveTo(rx + ps * 0.2, -ps * 1.2, rx, -ps * 0.2);
                    ctx.stroke();
                }

                // Spine backbone
                ctx.strokeStyle = isRotten ? '#94a3b8' : '#e2e8f0';
                ctx.lineWidth = Math.max(2, ps * 0.28);
                ctx.beginPath();
                ctx.moveTo(-2.2 * ps, -ps * 0.4);
                ctx.lineTo(1.8 * ps, -ps * 0.2);
                ctx.stroke();

                // Skull bone
                ctx.fillStyle = isRotten ? '#cbd5e1' : '#f1f5f9';
                ctx.beginPath();
                ctx.ellipse(2.8 * ps, ps * 0.2, ps * 0.5, ps * 0.3, 0.3, 0, Math.PI * 2);
                ctx.fill();
            }

            // BUZZING FLIES ON ROTTEN MEAT OR SPOILED FOOD SOURCES:
            if (isRotten || p.hasFlies) {
                const flyTime = (Date.now() * 0.006) % 1000;
                const flyCount = foodCat === 'meat' ? 6 : 4;
                for (let f = 0; f < flyCount; f++) {
                    const flyAngle = (flyTime * 3.2) + (f * (Math.PI * 2 / flyCount)) + Math.sin(flyTime * 4.5 + f) * 0.85;
                    const flyOrbitR = (ps * 1.9) + Math.cos(flyTime * 4.0 + f * 2.3) * (ps * 0.7);
                    const flyX = Math.cos(flyAngle) * flyOrbitR;
                    const flyY = Math.sin(flyAngle) * (flyOrbitR * 0.52) - (ps * 1.1) - Math.abs(Math.sin(flyTime * 6.5 + f * 1.7)) * (ps * 0.6);
                    
                    // Fly body
                    ctx.fillStyle = '#0f172a';
                    ctx.beginPath();
                    ctx.arc(flyX, flyY, Math.max(1.1, 1.4 * s), 0, Math.PI * 2);
                    ctx.fill();

                    // Fluttering wings
                    ctx.fillStyle = 'rgba(241, 245, 249, 0.75)';
                    ctx.beginPath();
                    ctx.ellipse(flyX + 0.6, flyY - 0.7, Math.max(1.0, 1.5 * s), Math.max(0.6, 0.8 * s), 0.4, 0, Math.PI * 2);
                    ctx.fill();
                }
            }

            // Phosphorescent bone luminescence under UV - strictly within selected character FOV!
            const inCarcassFov = focusedCone ? isPointInVisionCone(item.data.x, item.data.y, focusedCone) : false;
            if (uvActive && inCarcassFov && foodCat === 'meat') {
                ctx.strokeStyle = '#6ee7b7';
                ctx.shadowColor = '#34d399';
                ctx.shadowBlur = 8;
                for (let r = 0; r < 4; r++) {
                    const rx = (-1.0 + r * 0.7) * ps;
                    ctx.beginPath();
                    ctx.moveTo(rx, -ps * 0.7);
                    ctx.quadraticCurveTo(rx + ps * 0.2, -ps * 1.2, rx, -ps * 0.2);
                    ctx.stroke();
                }
                ctx.shadowBlur = 0;
            }

            ctx.restore(); // back from local rotation

            // 5. Carcass Status Badge / Tag queued to top overlay pass
            const isBile = Boolean(p.isBile || p.corpseType === 'bile');
            const isFishCorpse = Boolean(foodCat === 'fish' || (p.corpseType as string) === 'fish' || p.subspecies === 'fish');
            let icon = isBile ? '🥣' : isFishCorpse ? (isRotten ? '🪰 🐟' : '🐟') : '🥩';
            if (foodCat === 'bark') icon = '🪵';
            else if (foodCat === 'spoiled_vegetation') icon = isRotten ? '🪰 🍂' : '🍂';
            else if (foodCat === 'trampled_fruit') icon = isRotten ? '🪰 🍈' : '🍈';
            else if (!isFishCorpse && isRotten) icon = '🪰 🥩';

            const isHQ = Boolean(p.isHighQuality || (p.quality && p.quality > 1) || isBile);
            const hasSpirit = Boolean(p.hasSpiritPressure);
            const cal = Math.max(0, Math.round(p.calories ?? 0));
            const labelText = `${hasSpirit ? '🟣' : ''}${isHQ ? '★' : ''}${icon} ${cal}`;
            const carcassTagBaseX = px;
            const carcassElevation = Math.max(20, ps * 3.4 + 14);
            const carcassTagBaseY = (py - z) - carcassElevation;

            const preyBadgeKey = `prey_${p.id || `${Math.round(p.x * 10)}_${Math.round(p.y * 10)}`}`;
            topOverlayBadges.push((tCtx = ctx) => {
                tCtx.save();
                tCtx.font = `bold ${Math.max(10, Math.round(9 * s))}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
                const textWidth = tCtx.measureText(labelText).width;
                const badgeW = textWidth + 14;
                const badgeH = Math.max(16, 14 * s);
                if (!tryRegisterBadgeRect(carcassTagBaseX, carcassTagBaseY, badgeW, badgeH, preyBadgeKey)) {
                    tCtx.restore();
                    return;
                }

                tCtx.fillStyle = isRotten ? 'rgba(20, 26, 18, 0.95)' : isBile ? 'rgba(30, 27, 75, 0.94)' : isHQ ? 'rgba(45, 10, 10, 0.94)' : 'rgba(15, 23, 42, 0.92)';
                tCtx.strokeStyle = isRotten ? '#84cc16' : isBile ? '#facc15' : isHQ ? '#f59e0b' : 'rgba(239, 68, 68, 0.85)';
                tCtx.lineWidth = (isHQ || isRotten) ? 1.5 : 1.2;
                tCtx.beginPath();
                drawSafeRoundRect(tCtx, carcassTagBaseX - badgeW / 2, carcassTagBaseY - badgeH / 2, badgeW, badgeH, 4);
                tCtx.fill();
                tCtx.stroke();

                tCtx.fillStyle = isRotten ? '#bef264' : isBile ? '#fef08a' : isHQ ? '#fed7aa' : '#fecaca';
                tCtx.textAlign = 'center';
                tCtx.textBaseline = 'middle';
                tCtx.fillText(labelText, carcassTagBaseX, carcassTagBaseY);
                tCtx.restore();
            });

            ctx.restore();
        } else if (item.type === 'fish') {
            const fish = item.data;
            const fishScale = (fish.size || 1.0) * s * 6.5;
            const wiggleOffset = Math.sin(fish.wiggle || 0) * (fishScale * 0.45);
            
            // Screen space isometric heading:
            const sx = (fish.vx || 0.001) - (fish.vy || 0);
            const sy = ((fish.vx || 0.001) + (fish.vy || 0)) * 0.5;
            const screenAngle = Math.atan2(sy, sx);

            // Depth calculation: depth ranges from 0.0 (surface) to 1.0 (lake bottom)
            const rawDepth = Math.max(0, Math.min(1, fish.depth !== undefined ? fish.depth : 0.35));
            // Vertical water column offset: deeper fish sink downward on screen
            const depthY = rawDepth * (th * 0.38);

            ctx.save();
            ctx.translate(px, py - z + depthY);
            ctx.rotate(screenAngle);

            // Helper to draw complete fish body outline
            const drawFishPath = () => {
                ctx.beginPath();
                ctx.moveTo(fishScale * 1.5, 0); // Snout
                ctx.quadraticCurveTo(0, -fishScale * 0.75, -fishScale * 1.2, -wiggleOffset * 0.3); // Top dorsal curve
                ctx.lineTo(-fishScale * 1.8, -wiggleOffset - fishScale * 0.6); // Caudal fin top tip
                ctx.lineTo(-fishScale * 1.4, -wiggleOffset); // Tail notch
                ctx.lineTo(-fishScale * 1.8, -wiggleOffset + fishScale * 0.6); // Caudal fin bottom tip
                ctx.quadraticCurveTo(0, fishScale * 0.75, fishScale * 1.5, 0); // Belly curve to snout
                ctx.closePath();
            };

            const drawDorsalFin = () => {
                ctx.beginPath();
                ctx.moveTo(-fishScale * 0.15, -fishScale * 0.65);
                ctx.lineTo(-fishScale * 0.55, -fishScale * 1.25);
                ctx.lineTo(-fishScale * 0.85, -fishScale * 0.55);
                ctx.closePath();
                ctx.fill();
            };

            const drawFishDetails = () => {
                // Lateral line shimmer
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
                ctx.lineWidth = Math.max(1, fishScale * 0.15);
                ctx.beginPath();
                ctx.moveTo(fishScale * 0.5, 0);
                ctx.lineTo(-fishScale * 0.8, -wiggleOffset * 0.2);
                ctx.stroke();

                // Eye
                ctx.fillStyle = '#020617';
                ctx.beginPath();
                ctx.arc(fishScale * 0.9, -fishScale * 0.2, Math.max(1.2, fishScale * 0.18), 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(fishScale * 0.95, -fishScale * 0.25, Math.max(0.6, fishScale * 0.08), 0, Math.PI * 2);
                ctx.fill();
            };

            // Relative water level Y relative to fish coordinate system:
            // Since fish is shifted down by +depthY, the water surface is at -depthY
            const waterLevelRelY = -depthY;

            if (rawDepth <= 0.35) {
                // SURFACE BREACHING FISH: Body appears half in the water and half in the air!
                // 1. Water shadow beneath submerged body
                ctx.fillStyle = 'rgba(8, 47, 73, 0.35)';
                ctx.beginPath();
                ctx.ellipse(0, 0, fishScale * 1.5, fishScale * 0.65, 0, 0, Math.PI * 2);
                ctx.fill();

                // 2. Submerged part (Below water level mask: y >= waterLevelRelY)
                ctx.save();
                ctx.beginPath();
                ctx.rect(-fishScale * 2.5, waterLevelRelY, fishScale * 5.0, fishScale * 3.5);
                ctx.clip();
                // Render submerged lower body with aquatic blue absorption tint & translucency
                ctx.globalAlpha = 0.62;
                ctx.fillStyle = fish.color || '#38bdf8';
                drawFishPath();
                ctx.fill();
                ctx.fillStyle = 'rgba(14, 165, 233, 0.45)'; // cool water tint
                drawFishPath();
                ctx.fill();
                drawFishDetails();
                ctx.restore();

                // 3. Above-water part (In the open air! Above water level mask: y < waterLevelRelY)
                ctx.save();
                ctx.beginPath();
                ctx.rect(-fishScale * 2.5, -fishScale * 2.5, fishScale * 5.0, waterLevelRelY - (-fishScale * 2.5));
                ctx.clip();
                // Render crisp, fully opaque, vibrant sunlit dorsal fin and top ridge
                ctx.globalAlpha = 1.0;
                ctx.fillStyle = fish.color || '#38bdf8';
                drawFishPath();
                ctx.fill();
                ctx.fillStyle = 'rgba(255, 255, 255, 0.35)'; // Dorsal fin accent in sunlight
                drawDorsalFin();
                drawFishDetails();
                ctx.restore();

                // 4. Waterline meniscus & surface wake ripple ring cutting across the fish body:
                ctx.strokeStyle = 'rgba(224, 242, 254, 0.85)';
                ctx.lineWidth = Math.max(1.2, fishScale * 0.12);
                ctx.beginPath();
                ctx.ellipse(0, waterLevelRelY, fishScale * 1.35, Math.max(1.5, fishScale * 0.3), 0, 0, Math.PI * 2);
                ctx.stroke();

                // Subtle foam splash particles where dorsal fin cuts the water surface
                ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
                ctx.beginPath();
                ctx.arc(-fishScale * 0.4, waterLevelRelY, Math.max(1, fishScale * 0.12), 0, Math.PI * 2);
                ctx.arc(fishScale * 0.6, waterLevelRelY, Math.max(0.8, fishScale * 0.09), 0, Math.PI * 2);
                ctx.fill();
            } else {
                // ALL IN THE WATER (Submerged deep): Full body is under the water level mask
                const deepAlpha = Math.max(0.32, 0.82 - rawDepth * 0.45);
                ctx.globalAlpha = deepAlpha;

                // Soft deep lake floor shadow
                ctx.fillStyle = 'rgba(8, 47, 73, 0.4)';
                ctx.beginPath();
                ctx.ellipse(0, 0, fishScale * 1.6, fishScale * 0.7, 0, 0, Math.PI * 2);
                ctx.fill();

                // Deep water tinted body
                ctx.fillStyle = fish.color || '#38bdf8';
                drawFishPath();
                ctx.fill();

                // Underwater caustic / absorption overlay
                ctx.fillStyle = 'rgba(3, 105, 161, 0.45)';
                drawFishPath();
                ctx.fill();

                ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
                drawDorsalFin();
                drawFishDetails();
            }

            // Do not render floating overhead badges on live swimming fish to prevent moving fish tag artifacts in rivers/lakes

            ctx.restore();
        } else if (item.type === 'bug') {
            const bug = item.data;
            const bs = (bug.size || 0.5) * s * 7.0;
            ctx.save();
            ctx.translate(px, py - z);
            ctx.rotate((bug.heading || 0) + Math.PI / 4);

            // Legs
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = Math.max(1, bs * 0.18);
            for (let li = -1; li <= 1; li++) {
                const legWiggle = Math.sin((bug.wiggle || 0) + li * 2) * (bs * 0.35);
                ctx.beginPath();
                ctx.moveTo(-bs * 0.6, li * bs * 0.4);
                ctx.lineTo(-bs * 1.3, li * bs * 0.4 + legWiggle);
                ctx.moveTo(bs * 0.6, li * bs * 0.4);
                ctx.lineTo(bs * 1.3, li * bs * 0.4 - legWiggle);
                ctx.stroke();
            }

            // Body
            ctx.fillStyle = bug.color || '#854d0e';
            ctx.beginPath();
            ctx.ellipse(0, 0, bs * 0.9, bs * 0.55, 0, 0, Math.PI * 2);
            ctx.fill();

            // Head
            ctx.fillStyle = '#1c1917';
            ctx.beginPath();
            ctx.arc(bs * 0.85, 0, bs * 0.35, 0, Math.PI * 2);
            ctx.fill();

            // Antennae
            ctx.strokeStyle = '#78716c';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(bs * 1.1, -bs * 0.15);
            ctx.lineTo(bs * 1.5, -bs * 0.45);
            ctx.moveTo(bs * 1.1, bs * 0.15);
            ctx.lineTo(bs * 1.5, bs * 0.45);
            ctx.stroke();

            ctx.restore();
        } else if (item.type === 'burrow') {
            ctx.fillStyle = '#020617';
            ctx.beginPath(); ctx.ellipse(px, py - z, 8*s, 4*s, 0, 0, Math.PI*2); ctx.fill();
            ctx.fillStyle = '#451a03';
            ctx.beginPath(); ctx.ellipse(px, py - z, 9*s, 4.5*s, 0, 0, Math.PI*2); ctx.stroke();
        } else if (item.type === 'footprint') {
            const f = item.data;
            const inFpFov = focusedCone ? isPointInVisionCone(f.x, f.y, focusedCone) : false;
            const lifeFrac = Math.max(0.18, Math.min(1.0, (f.time || 300) / Math.max(1, f.maxTime || 900)));
            const fpGait: 'bipedal' | 'quadrupedal' =
              f.gait ||
              (f.subspecies === 'Triceratops' ||
              f.subspecies === 'Stegosaurus' ||
              f.subspecies === 'Ankylosaurus' ||
              f.subspecies === 'Brachiosaurus'
                ? 'quadrupedal'
                : 'bipedal');
            const fpSide: -1 | 1 = f.strideSide || 1;
            const fpScale = Math.max(2.6, (3.4 + Math.min(2.2, (f.size || 1.0) * 1.15)) * s);
            const uvStroke =
              uvActive && inFpFov
                ? f.isCarnivore
                  ? 'rgba(244, 63, 94, 0.9)'
                  : 'rgba(192, 132, 252, 0.9)'
                : null;
            drawDinosaurTrackDirtMask(
              ctx,
              px,
              py - z,
              fpScale,
              f.angle || 0,
              fpGait,
              fpSide,
              lifeFrac * 0.92,
              uvStroke
            );
        } else if (item.type === 'trail') {
            const tr = item.data;
            const inTrFov = focusedCone ? isPointInVisionCone(tr.x, tr.y, focusedCone) : false;
            const trGait: 'bipedal' | 'quadrupedal' =
              tr.gait ||
              (tr.subspecies === 'Triceratops' ||
              tr.subspecies === 'Stegosaurus' ||
              tr.subspecies === 'Ankylosaurus' ||
              tr.subspecies === 'Brachiosaurus'
                ? 'quadrupedal'
                : 'bipedal');
            const trSide: -1 | 1 = tr.strideSide || -1;
            const trScale = Math.max(2.8, (3.6 + Math.min(2.4, (tr.size || 1.0) * 1.2)) * s);
            const uvStroke =
              uvActive && inTrFov ? `rgba(168, 85, 247, ${Math.min(0.9, (tr.alpha || 0.5) * 0.85)})` : null;
            drawDinosaurTrackDirtMask(
              ctx,
              px,
              py - z,
              trScale,
              tr.angle || 0,
              trGait,
              trSide,
              Math.min(0.92, (tr.alpha || 0.6) * 0.95),
              uvStroke
            );
        } else if (item.type === 'scent') {
            const sc = item.data;
            const inScFov = focusedCone ? isPointInVisionCone(sc.x, sc.y, focusedCone) : false;
            const r = sc.pulseTimer ? (sc.pulseTimer / 20) * 10 * s : 4 * s;
            const a = sc.pulseTimer ? 1 - (sc.pulseTimer / 20) : ((uvActive && inScFov) ? 0.75 : 0.4);
            ctx.fillStyle = `hsla(${sc.packHue}, 90%, 60%, ${a})`;
            ctx.beginPath(); ctx.ellipse(px, py - z, r, r/2, 0, 0, Math.PI*2); ctx.fill();
        } else if (item.type === 'hazard') {
            const h = item.data;
            if (h.type === 'tornado') {
                ctx.save();
                ctx.translate(px, py - z);
                const now = Date.now();
                const rotSpeed = now * 0.012;
                const funnelHeight = 150 * s;
                const baseW = 16 * s;
                const topW = 90 * s;

                // 1. Swirling ground dust & shadow
                ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
                ctx.beginPath();
                ctx.ellipse(0, 0, baseW * 2.2, baseW * 1.1, 0, 0, Math.PI * 2);
                ctx.fill();

                // 2. Conical tornado funnel layers
                const layers = 14;
                for (let l = 0; l < layers; l++) {
                    const prog = l / layers;
                    const layerY = -prog * funnelHeight;
                    const layerRadius = baseW + (topW - baseW) * Math.pow(prog, 1.35);
                    const layerWiggle = Math.sin(rotSpeed + l * 0.6) * (14 * prog * s);
                    const layerAlpha = 0.35 + 0.35 * Math.sin(rotSpeed * 2 + l);

                    ctx.fillStyle = `rgba(71, 85, 105, ${layerAlpha})`;
                    ctx.beginPath();
                    ctx.ellipse(layerWiggle, layerY, layerRadius, layerRadius * 0.35, 0, 0, Math.PI * 2);
                    ctx.fill();

                    ctx.strokeStyle = `rgba(203, 213, 225, ${0.4 * (1 - prog * 0.5)})`;
                    ctx.lineWidth = Math.max(1, 2.5 * s);
                    ctx.stroke();
                }

                // 3. Swirling debris and flying leaves
                for (let p = 0; p < 16; p++) {
                    const pAngle = rotSpeed * 3 + p * 0.7;
                    const pProg = ((p * 7 + (now * 0.05)) % 100) / 100;
                    const pDist = (baseW + (topW - baseW) * pProg) * (0.8 + 0.3 * Math.sin(p * 3));
                    const pxD = Math.cos(pAngle) * pDist;
                    const pyD = -pProg * funnelHeight + Math.sin(pAngle) * (pDist * 0.35);
                    ctx.fillStyle = p % 2 === 0 ? '#15803d' : '#a16207';
                    ctx.beginPath();
                    ctx.ellipse(pxD, pyD, 3 * s, 1.5 * s, pAngle, 0, Math.PI * 2);
                    ctx.fill();
                }

                // Tornado label overhead
                ctx.font = `bold ${Math.max(9, Math.round(8.5 * s))}px ui-sans-serif, system-ui`;
                ctx.fillStyle = '#f87171';
                ctx.textAlign = 'center';
                ctx.fillText('🌪️ TORNADO', 0, -funnelHeight - 12);
                ctx.restore();
            }
        }
        
        ctx.globalAlpha = 1.0;
      }

      // =========================================================================
      // Comprehensive Night & Atmospheric Shading Pass
      // Shading covers EVERYTHING (tiles, tall grass blades extending past tiles,
      // trees, bushes, critters, carcasses, rocks) with uniform natural lighting!
      // =========================================================================
      let shadeR = 8, shadeG = 14, shadeB = 34, shadeAlpha = 0;

      if (isNight) {
        // Deep twilight night - luminous moonlit ambiance
        const nightDepth = (tHour >= 22 || tHour < 3) ? 1.0 : (tHour >= 19 ? (tHour - 19) / 3 : (5 - tHour) / 2);
        shadeAlpha = 0.54 + nightDepth * 0.16; // 0.54 to 0.70
        shadeR = 8; shadeG = 14; shadeB = 34; // Deep lunar blue
      } else if (isDusk) {
        const duskProgress = (tHour - 17) / 2;
        shadeAlpha = 0.35 * duskProgress;
        shadeR = 76; shadeG = 29; shadeB = 149; // Sunset violet
      } else if (isDawn) {
        const dawnProgress = 1 - (tHour - 5) / 2;
        shadeAlpha = 0.26 * dawnProgress;
        shadeR = 194; shadeG = 65; shadeB = 12; // Sunrise gold
      }

      if (state.weather === 'OVERCAST') {
        shadeAlpha = Math.max(shadeAlpha, 0.22);
        shadeR = Math.round((shadeR + 30) / 2); shadeG = Math.round((shadeG + 41) / 2); shadeB = Math.round((shadeB + 59) / 2);
      } else if (state.weather === 'RAIN' || state.weather === 'FLOOD') {
        shadeAlpha = Math.max(shadeAlpha, state.weather === 'FLOOD' ? 0.42 : 0.34);
        shadeR = Math.round((shadeR + 15) / 2); shadeG = Math.round((shadeG + 23) / 2); shadeB = Math.round((shadeB + 42) / 2);
      } else if (state.weather === 'STORM' || state.weather === 'MONSOON') {
        shadeAlpha = Math.max(shadeAlpha, 0.54);
        shadeR = Math.round((shadeR + 8) / 2); shadeG = Math.round((shadeG + 12) / 2); shadeB = Math.round((shadeB + 24) / 2);
      } else if (state.weather === 'SNOW') {
        shadeAlpha = Math.max(shadeAlpha, 0.18);
        shadeR = Math.round((shadeR + 148) / 2); shadeG = Math.round((shadeG + 163) / 2); shadeB = Math.round((shadeB + 184) / 2);
      }

      shadeR = Math.max(0, Math.min(255, Math.round(shadeR || 0)));
      shadeG = Math.max(0, Math.min(255, Math.round(shadeG || 0)));
      shadeB = Math.max(0, Math.min(255, Math.round(shadeB || 0)));
      shadeAlpha = Math.max(0, Math.min(1, shadeAlpha || 0));

      if (shadeAlpha > 0) {
        ctx.save();
        // Hardware-accelerated source-over atmospheric tint (avoids GPU readback crash / Aw Snap from composite multiply)
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = `rgba(${shadeR}, ${shadeG}, ${shadeB}, ${Math.min(0.68, shadeAlpha * 0.82)})`;
        ctx.fillRect(0, 0, state.CANVAS_W, state.CANVAS_H);
        ctx.restore();
      }

      // 1. Authoritative Character Vision Cone Pass (disabled in Live Controller view)
      if (focusedDino && focusedCone && !isLivePlayerView) {
        renderVisionCone(ctx, state, focusedDino, focusedCone, ox, oy, tw, th, uvActive);
      }

      // 2. Illuminating Night Vision beam that pierces through darkness
      if ((state.timeOfDay >= 19 || state.timeOfDay < 5) && focusedDino && focusedCone) {
        renderNightVisionIllumination(ctx, state, focusedDino, focusedCone, ox, oy, tw, th);
      }

      // Synchronously render 3D objects in lockstep with 2D ground tiles and name tags using identical projection!
      if (typeof (state as any).renderThreeOverlaySync === 'function') {
        (state as any).renderThreeOverlaySync(performance.now());
      }

      // 3. TOP OVERLAY PASS: Shade area outside the vision cone, render vocals & scent trails first, then render world badges and dinosaur name tags on top!
      const targetTagCtx = overlayCtx || ctx;
      if (overlayCtx) {
        overlayCtx.setTransform(1, 0, 0, 1, 0, 0);
        overlayCtx.clearRect(0, 0, overlayCtx.canvas.width, overlayCtx.canvas.height);
      }
      if (focusedDino && focusedCone) {
        renderOutsideVisionShade(targetTagCtx, state, focusedDino, focusedCone, ox, oy, tw, th, isLivePlayerView);
      }
      
      // 4. DIRECTIONAL FOV CONE VOCAL SOUND WAVES
      // "Fix the vocals to only show a graphic that will move in a cone outward based on fov that will have simple sound wave moving out from the source and in the direction as stated from the sources fov, as the vocal moves it should have a wave effect and slowly expand as well as dissipate depending on the strength of the roar... Make sure the vocal effect is only showing near the selected character to reduce the spamming more."
      if (state.vocals && state.vocals.length > 0) {
          targetTagCtx.save();
          for (const v of state.vocals) {
              // 1. Proximity Scoping: Only show vocal graphics near the selected/focused character
              const isNearSelected = focusedDino 
                  ? (Math.hypot(v.x - focusedDino.x, v.y - focusedDino.y) <= 16 || v.sourceId === focusedDino.id)
                  : (state.cameraX !== undefined ? Math.hypot(v.x - state.cameraX, v.y - state.cameraY) <= 16 : true);
              if (!isNearSelected) continue;

              const intensity = v.intensity || 1.0;
              const maxR = v.maxRadius || 18;
              const r = Math.max(0.2, v.radius || 0.2);
              const dissipation = Math.max(0, 1.0 - (r / maxR));
              const alpha = Math.max(0, Math.min(0.85, v.alpha * dissipation * (v.isCharged ? 1.0 : 0.75)));
              if (alpha <= 0.02) continue;

              // Color palette based on vocal intention
              let waveColor = `rgba(251, 191, 36, ${alpha})`;
              let glowColor = 'rgba(245, 158, 11, 0.4)';
              if (v.intention === 'threat' || v.intention === 'standoff') {
                waveColor = `rgba(244, 63, 94, ${alpha})`;
                glowColor = 'rgba(239, 68, 68, 0.45)';
              } else if (v.intention === 'alpha_command') {
                waveColor = `rgba(250, 204, 21, ${alpha})`;
                glowColor = 'rgba(234, 179, 8, 0.45)';
              } else if (v.intention === 'distress') {
                waveColor = `rgba(244, 114, 182, ${alpha})`;
                glowColor = 'rgba(251, 113, 133, 0.45)';
              } else if (v.intention === 'rally') {
                waveColor = `rgba(56, 189, 248, ${alpha})`;
                glowColor = 'rgba(14, 165, 233, 0.45)';
              }

              // Directional cone based on source heading & FOV
              const heading = v.heading || 0;
              const baseFov = v.fovAngle || 1.35; // ~77 degrees
              // The sound wave slowly expands in lateral arc span as it travels out
              const coneExpansion = 1.0 + 0.35 * (r / maxR);
              const coneSpan = baseFov * coneExpansion;
              const halfSpan = coneSpan * 0.5;

              // Draw 2 to 3 concentric wavefront ripples with undulating wave effect
              const rippleCount = v.isCharged ? 3 : 2;
              const rippleSpacing = Math.min(0.8, 0.35 + 0.15 * intensity);

              targetTagCtx.strokeStyle = waveColor;
              targetTagCtx.shadowColor = glowColor;
              targetTagCtx.shadowBlur = v.isCharged ? 6 : 3;
              targetTagCtx.lineWidth = Math.max(1.2, (v.isCharged ? 2.4 : 1.3) * (tw / 48) * (0.6 + 0.4 * dissipation));
              targetTagCtx.lineCap = 'round';
              targetTagCtx.lineJoin = 'round';

              for (let rip = 0; rip < rippleCount; rip++) {
                const ripR = r - rip * rippleSpacing;
                if (ripR <= 0.1) continue;
                const ripAlpha = alpha * Math.max(0.2, 1.0 - rip * 0.32);
                targetTagCtx.strokeStyle = waveColor.replace(/[\d\.]+\)$/, `${ripAlpha})`);

                targetTagCtx.beginPath();
                const steps = 20;
                let started = false;

                for (let sIdx = 0; sIdx <= steps; sIdx++) {
                  const tFrac = sIdx / steps; // 0 to 1 across arc
                  const arcAngle = heading - halfSpan + tFrac * coneSpan;

                  // Wave effect: subtle high-frequency acoustic wave undulation along the arc
                  const waveProgress = v.waveProgress || (Date.now() * 0.008);
                  const undulation = Math.sin(tFrac * Math.PI * 4.0 + waveProgress * 3.0 + rip) * (0.05 * (ripR / maxR));
                  const effectiveR = ripR + undulation;

                  const worldX = v.x + Math.cos(arcAngle) * effectiveR;
                  const worldY = v.y + Math.sin(arcAngle) * effectiveR;
                  const worldTileZ = (state.grid[Math.floor(Math.max(0, Math.min(GRID_SIZE - 1, worldX)))]?.[Math.floor(Math.max(0, Math.min(GRID_SIZE - 1, worldY)))]?.z || 0) * (th / 4);

                  const scrX = ox + (worldX - worldY) * (tw / 2);
                  const scrY = oy + (worldX + worldY) * (th / 2) - worldTileZ;

                  if (!started) {
                    targetTagCtx.moveTo(scrX, scrY);
                    started = true;
                  } else {
                    targetTagCtx.lineTo(scrX, scrY);
                  }
                }
                targetTagCtx.stroke();
              }
              targetTagCtx.shadowBlur = 0;
          }
          targetTagCtx.restore();
      }

      // 5. OLFACTORY SCENT SYSTEM & DIRECTIONAL SCENT PLUMES / COMPASS RIBBONS
      // Shows rich visual scent trails and directional streams for Nests (stronger with more eggs & larger size),
      // nearby Urine/Feces (poop & scentMarks), Diet-Specific Food Sources, and Major Water Sources!
      const nowServerMs = state.serverNowMs || Date.now();
      const isSmellSenseActive = Boolean(
        state.activeSenses?.smell ||
          (focusedDino && focusedDino.sniffActiveUntil && focusedDino.sniffActiveUntil > nowServerMs)
      );

      if (isSmellSenseActive) {
        const refX = focusedDino ? focusedDino.x : state.cameraX;
        const refY = focusedDino ? focusedDino.y : state.cameraY;
        const refDiet = focusedDino ? focusedDino.species : 'carnivore';
        const windAngle = (state as any).windAngle || 0.45;
        const windSpeed = ((state as any).windSpeed || 0.35) + ((state as any).windGust || 0);
        const animT = nowServerMs * 0.0025;

        interface ScentNode {
          x: number;
          y: number;
          category: 'home_nest' | 'other_nest' | 'character' | 'food' | 'water';
          strength: number; // 0.5 to 3.5
          colorRgb: string;
          label: string;
          dist: number;
        }

        const scentNodes: ScentNode[] = [];

        // A. True Home Nest & Other Nests (Never set another pack's/species' nest as Home Nest!)
        if (state.nests) {
          for (const nest of state.nests) {
            const nw = (nest as any).width || 1.5;
            const nh = (nest as any).height || 1.5;
            const nx = nest.x + nw * 0.5;
            const ny = nest.y + nh * 0.5;
            const d = Math.hypot(nx - refX, ny - refY);
            const isHomeNest = Boolean(
              focusedDino &&
                ((focusedDino.packId && nest.packId && focusedDino.packId === nest.packId) ||
                  (!focusedDino.packId &&
                    !nest.packId &&
                    (!nest.subspecies || nest.subspecies === focusedDino.subspecies) &&
                    focusedDino.homeNest &&
                    Math.hypot(nest.x - focusedDino.homeNest.x, nest.y - focusedDino.homeNest.y) <= 2.5))
            );
            if (isHomeNest || d <= 48) {
              const eggCount = state.eggs
                ? state.eggs.filter((e) => Math.hypot(e.x - nx, e.y - ny) <= Math.max(2.5, nw)).length
                : 0;
              const areaFactor = Math.max(1, (nw * nh) / 2.25);
              const strength = isHomeNest
                ? 3.5
                : Math.min(3.2, 0.85 + eggCount * 0.38 + (areaFactor - 1) * 0.55);
              scentNodes.push({
                x: nx,
                y: ny,
                category: isHomeNest ? 'home_nest' : 'other_nest',
                strength,
                colorRgb: isHomeNest ? '250, 204, 21' : '251, 146, 60',
                label: isHomeNest ? '🏠' : '🪺',
                dist: d,
              });
            }
          }
        }

        // B. Other Characters' Scent (non-mud-masked living dinosaurs & character scent trails)
        for (const other of state.dinos) {
          if (focusedDino && other.id === focusedDino.id) continue;
          if (other.dead || other.health <= 0) continue;
          if ((other.mudCoatTimer || 0) > 0) continue; // Zero scent when mud-masked
          const d = Math.hypot(other.x - refX, other.y - refY);
          if (d <= 42) {
            const isPackmate = Boolean(focusedDino?.packId && other.packId && focusedDino.packId === other.packId);
            scentNodes.push({
              x: other.x,
              y: other.y,
              category: 'character',
              strength: isPackmate ? 1.55 : 1.75,
              colorRgb: isPackmate ? '56, 189, 248' : '192, 132, 252',
              label: '🐾',
              dist: d,
            });
          }
        }
        if (state.scentMarks) {
          for (let i = 0; i < state.scentMarks.length; i += 2) {
            const sm = state.scentMarks[i];
            if (focusedDino?.packId && sm.packId === focusedDino.packId) continue;
            const d = Math.hypot(sm.x - refX, sm.y - refY);
            if (d <= 26) {
              scentNodes.push({
                x: sm.x,
                y: sm.y,
                category: 'character',
                strength: 1.05,
                colorRgb: '168, 85, 247',
                label: '👣',
                dist: d,
              });
            }
          }
        }

        // C. Diet-Matching Food Sources (Exclude rotten/decayed meat)
        if (refDiet === 'herbivore') {
          if (state.trees) {
            for (const tr of state.trees) {
              if (tr.type === 'poop' || tr.type === 'log' || (tr.calories !== undefined && tr.calories <= 0)) continue;
              const d = Math.hypot(tr.x - refX, tr.y - refY);
              if (d <= 36) {
                scentNodes.push({
                  x: tr.x,
                  y: tr.y,
                  category: 'food',
                  strength: tr.isHighQuality ? 1.9 : 1.25,
                  colorRgb: '52, 211, 153', // Lush Emerald
                  label:
                    tr.type === 'melon' || tr.type === 'melon_patch'
                      ? '🍉'
                      : tr.type === 'berry' || tr.type === 'berry_bush'
                        ? '🫐'
                        : '🌿',
                  dist: d,
                });
              }
            }
          }
        } else if (refDiet === 'piscivore') {
          const isSpinoScent = focusedDino?.subspecies === 'Spinosaurus';
          if (state.prey) {
            for (const p of state.prey) {
              if (p.calories <= 0 || p.isRotten) continue;
              const isFishItem =
                p.foodCategory === 'fish' ||
                (p.corpseType as string) === 'fish' ||
                p.subspecies === 'fish';
              const isMeatItem = !p.foodCategory || p.foodCategory === 'meat';
              if (!isFishItem && !(isSpinoScent && isMeatItem)) continue;
              const d = Math.hypot(p.x - refX, p.y - refY);
              if (d <= 38) {
                scentNodes.push({
                  x: p.x,
                  y: p.y,
                  category: 'food',
                  strength: 1.5,
                  colorRgb: isFishItem ? '56, 189, 248' : '244, 63, 94',
                  label: isFishItem ? '🐟' : '🥩',
                  dist: d,
                });
              }
            }
          }
          if (state.fishes) {
            for (let i = 0; i < state.fishes.length; i += 2) {
              const f = state.fishes[i];
              const d = Math.hypot(f.x - refX, f.y - refY);
              if (d <= 40) {
                scentNodes.push({
                  x: f.x,
                  y: f.y,
                  category: 'food',
                  strength: f.isHighQuality ? 1.8 : 1.3,
                  colorRgb: '56, 189, 248',
                  label: '🐟',
                  dist: d,
                });
              }
            }
          }
        } else {
          // Carnivore diet: Fresh Carcasses (live animals become meat sources only when killed)
          if (state.prey) {
            for (const p of state.prey) {
              if (
                p.calories <= 0 ||
                p.isRotten ||
                p.foodCategory === 'bark' ||
                p.foodCategory === 'spoiled_vegetation'
              ) {
                continue;
              }
              const d = Math.hypot(p.x - refX, p.y - refY);
              if (d <= 42) {
                scentNodes.push({
                  x: p.x,
                  y: p.y,
                  category: 'food',
                  strength: 1.75,
                  colorRgb: '244, 63, 94', // Crimson Meat
                  label: '🥩',
                  dist: d,
                });
              }
            }
          }
        }

        // D. Major Water Sources (Lakes & Large Pools when thirsty or nearby)
        if ((!focusedDino || (focusedDino.thirst ?? 100) < 88) && state.waterPools) {
          for (const pool of state.waterPools) {
            if (!pool.isLake && pool.radius < 3.5) continue;
            const d = Math.hypot(pool.x - refX, pool.y - refY);
            if (d <= 55) {
              scentNodes.push({
                x: pool.x,
                y: pool.y,
                category: 'water',
                strength: pool.isLake ? 2.4 : 1.5,
                colorRgb: '34, 211, 238', // Aqua Petrichor
                label: '💧',
                dist: d,
              });
            }
          }
        }

        targetTagCtx.save();
        const sScale = Math.max(0.65, tw / 90);

        // 1. Render Rising & Wind-Drifting Plumes at Nearby Scent Sources
        const sortedByDist = scentNodes.sort((a, b) => a.dist - b.dist).slice(0, 18);
        for (const node of sortedByDist) {
          const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(node.x)));
          const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(node.y)));
          const nz = (state.grid[gx]?.[gy]?.z || 0) * (th / 4);
          const sx = ox + (node.x - node.y) * (tw / 2);
          const sy = oy + (node.x + node.y) * (th / 2) - nz;

          // Ground pulsing aroma ring
          const ringPulse = (animT * 1.4 + node.x * 0.3) % 1;
          const ringR = (10 + node.strength * 12) * ringPulse * sScale;
          targetTagCtx.strokeStyle = `rgba(${node.colorRgb}, ${(1 - ringPulse) * 0.55})`;
          targetTagCtx.lineWidth = Math.max(1.2, 1.8 * sScale);
          targetTagCtx.beginPath();
          targetTagCtx.ellipse(sx, sy, ringR, ringR * 0.5, 0, 0, Math.PI * 2);
          targetTagCtx.stroke();

          // Rising wind-drifted vapor strands (more strands & taller for large nests with many eggs!)
          const isNestNode = node.category === 'home_nest' || node.category === 'other_nest';
          const strandCount = isNestNode ? Math.min(5, Math.ceil(node.strength * 1.6)) : 2;
          const plumeHeight = (26 + node.strength * 18) * sScale;
          const windDriftX = Math.cos(windAngle) * (12 + windSpeed * 16) * sScale;

          for (let stIdx = 0; stIdx < strandCount; stIdx++) {
            const phase = animT * 2.2 + stIdx * 1.7 + node.x;
            const offsetX = (stIdx - (strandCount - 1) * 0.5) * 7 * sScale;
            targetTagCtx.strokeStyle = `rgba(${node.colorRgb}, ${0.38 + Math.min(0.35, node.strength * 0.12)})`;
            targetTagCtx.lineWidth = Math.max(1.4, (1.6 + node.strength * 0.45) * sScale);
            targetTagCtx.lineCap = 'round';
            targetTagCtx.beginPath();
            targetTagCtx.moveTo(sx + offsetX, sy - 2 * sScale);
            const cp1x = sx + offsetX + Math.sin(phase) * 9 * sScale + windDriftX * 0.4;
            const cp1y = sy - plumeHeight * 0.45;
            const cp2x = sx + offsetX - Math.cos(phase) * 9 * sScale + windDriftX * 0.8;
            const cp2y = sy - plumeHeight * 0.78;
            const endX = sx + offsetX + windDriftX + Math.sin(phase * 1.3) * 6 * sScale;
            const endY = sy - plumeHeight;
            targetTagCtx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, endX, endY);
            targetTagCtx.stroke();
          }
        }

        // 2. Render Directional Scent Ribbons Streaming Toward the Focused Character
        const bestPerCategory: ScentNode[] = [];
        const homeNestScentNode = scentNodes.find((n) => n.category === 'home_nest');
        if (homeNestScentNode && homeNestScentNode.dist >= 0.8) {
          bestPerCategory.push(homeNestScentNode);
        }
        const categories: ScentNode['category'][] = ['food', 'character', 'other_nest', 'water'];
        for (const cat of categories) {
          const candidates = scentNodes
            .filter((n) => n.category === cat && n.dist >= 1.2)
            .sort((a, b) => a.dist / Math.max(0.8, a.strength) - b.dist / Math.max(0.8, b.strength));
          if (candidates.length > 0) {
            bestPerCategory.push(candidates[0]);
            if ((cat === 'food' || cat === 'character') && candidates.length > 1) {
              bestPerCategory.push(candidates[1]);
            }
          }
        }

        const refGx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(refX)));
        const refGy = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(refY)));
        const refZ = (state.grid[refGx]?.[refGy]?.z || 0) * (th / 4);
        const charSx = ox + (refX - refY) * (tw / 2);
        const charSy = oy + (refX + refY) * (th / 2) - refZ - 14 * sScale;

        for (let idx = 0; idx < bestPerCategory.length; idx++) {
          const target = bestPerCategory[idx];
          const tGx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(target.x)));
          const tGy = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(target.y)));
          const tZ = (state.grid[tGx]?.[tGy]?.z || 0) * (th / 4);
          const srcSx = ox + (target.x - target.y) * (tw / 2);
          const srcSy = oy + (target.x + target.y) * (th / 2) - tZ - 8 * sScale;

          const dx = srcSx - charSx;
          const dy = srcSy - charSy;
          const screenDist = Math.hypot(dx, dy);
          if (screenDist < 18) continue;

          const dirX = dx / screenDist;
          const dirY = dy / screenDist;
          const perpX = -dirY;
          const perpY = dirX;

          // Directional ribbon starts toward the source (clamped to an on-screen olfactory radius around the character)
          // and flows directly into the character's head/nostrils!
          const maxRibbonLen = Math.min(screenDist, (155 + target.strength * 28) * sScale);
          const startDist = maxRibbonLen;
          const endDist = 26 * sScale;

          const startX = charSx + dirX * startDist;
          const startY = charSy + dirY * startDist;
          const endX = charSx + dirX * endDist;
          const endY = charSy + dirY * endDist;

          const wavePhase = animT * 3.0 + idx * 1.3;
          const waveAmp = (10 + target.strength * 3.5) * sScale;
          const mid1X = charSx + dirX * (startDist * 0.68) + perpX * Math.sin(wavePhase) * waveAmp;
          const mid1Y = charSy + dirY * (startDist * 0.68) + perpY * Math.sin(wavePhase) * waveAmp;
          const mid2X = charSx + dirX * (startDist * 0.36) - perpX * Math.cos(wavePhase) * (waveAmp * 0.7);
          const mid2Y = charSy + dirY * (startDist * 0.36) - perpY * Math.cos(wavePhase) * (waveAmp * 0.7);

          const grad = targetTagCtx.createLinearGradient(startX, startY, endX, endY);
          grad.addColorStop(0, `rgba(${target.colorRgb}, 0.85)`);
          grad.addColorStop(0.65, `rgba(${target.colorRgb}, 0.45)`);
          grad.addColorStop(1, `rgba(${target.colorRgb}, 0.08)`);

          targetTagCtx.strokeStyle = grad;
          targetTagCtx.shadowColor = `rgba(${target.colorRgb}, 0.55)`;
          targetTagCtx.shadowBlur = 6;
          targetTagCtx.lineWidth = Math.max(1.8, (1.8 + target.strength * 0.85) * sScale);
          targetTagCtx.lineCap = 'round';
          targetTagCtx.beginPath();
          targetTagCtx.moveTo(startX, startY);
          targetTagCtx.bezierCurveTo(mid1X, mid1Y, mid2X, mid2Y, endX, endY);
          targetTagCtx.stroke();

          // Animated scent molecules drifting from the source toward the character along the ribbon
          for (let pIdx = 0; pIdx < 3; pIdx++) {
            const tFlow = ((animT * 0.75 + pIdx * 0.33 + idx * 0.19) % 1);
            // tFlow=0 at startX (towards source), tFlow=1 at endX (at character)
            const inv = 1 - tFlow;
            const bx =
              inv * inv * inv * startX +
              3 * inv * inv * tFlow * mid1X +
              3 * inv * tFlow * tFlow * mid2X +
              tFlow * tFlow * tFlow * endX;
            const by =
              inv * inv * inv * startY +
              3 * inv * inv * tFlow * mid1Y +
              3 * inv * tFlow * tFlow * mid2Y +
              tFlow * tFlow * tFlow * endY;

            targetTagCtx.fillStyle = `rgba(${target.colorRgb}, ${0.9 * (1 - tFlow * 0.5)})`;
            targetTagCtx.beginPath();
            targetTagCtx.arc(bx, by, Math.max(1.8, (2.0 + target.strength * 0.5) * sScale), 0, Math.PI * 2);
            targetTagCtx.fill();
          }

          // Directional Arrowhead at the outer tip pointing toward the scent source + compact scent badge
          const arrowLen = 7 * sScale;
          targetTagCtx.fillStyle = `rgba(${target.colorRgb}, 0.95)`;
          targetTagCtx.beginPath();
          targetTagCtx.moveTo(startX + dirX * arrowLen, startY + dirY * arrowLen);
          targetTagCtx.lineTo(startX - dirX * 2 + perpX * (arrowLen * 0.6), startY - dirY * 2 + perpY * (arrowLen * 0.6));
          targetTagCtx.lineTo(startX - dirX * 2 - perpX * (arrowLen * 0.6), startY - dirY * 2 - perpY * (arrowLen * 0.6));
          targetTagCtx.closePath();
          targetTagCtx.fill();

          targetTagCtx.shadowBlur = 0;
          const r = Math.max(10, 10.5 * sScale);
          const bx = startX + dirX * (arrowLen + 11 * sScale);
          const by = startY + dirY * (arrowLen + 11 * sScale);

          targetTagCtx.fillStyle = 'rgba(2, 6, 23, 0.86)';
          targetTagCtx.strokeStyle = `rgba(${target.colorRgb}, 0.88)`;
          targetTagCtx.lineWidth = 1.3;
          targetTagCtx.beginPath();
          targetTagCtx.arc(bx, by, r, 0, Math.PI * 2);
          targetTagCtx.fill();
          targetTagCtx.stroke();

          targetTagCtx.font = `${Math.max(11, Math.round(11 * sScale))}px ui-sans-serif, system-ui, sans-serif`;
          targetTagCtx.fillStyle = '#f8fafc';
          targetTagCtx.textAlign = 'center';
          targetTagCtx.textBaseline = 'middle';
          targetTagCtx.fillText(target.label, bx, by + 0.5);
        }

        targetTagCtx.restore();
      }

      // 6. WORLD OBJECT BADGES & DINOSAUR OVERHEAD NAME TAGS (Rendered AFTER vocals and scent ribbons so name tags are never obscured or blackened)
      for (const renderBadge of topOverlayBadges) {
        renderBadge(targetTagCtx);
      }
      for (const renderDinoBadge of dinoNameBadges) {
        renderDinoBadge(targetTagCtx);
      }

      // Render floating overhead combat damage and death texts
      // Shows directly over the character that was damaged and floats straight vertically
      if (state.combatTexts && state.combatTexts.length > 0) {
          targetTagCtx.save();
          for (const ct of state.combatTexts) {
              // Locate the damaged character if still alive in the simulation
              let targetDino: Dino | undefined;
              if (ct.targetDinoId) {
                  targetDino = state.dinos.find(d => d.id === ct.targetDinoId);
              }

              // Anchor to current position of damaged character, or fallback to hit coordinates
              const worldX = targetDino ? targetDino.x : ct.x;
              const worldY = targetDino ? targetDino.y : ct.y;
              const isOwnText = Boolean(focusedDino && ct.targetDinoId && ct.targetDinoId === focusedDino.id);
              if (isLivePlayerView && focusedCone && !isOwnText) {
                  if (!isPointInVisionCone(worldX, worldY, focusedCone)) continue;
              }
              const gridX = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(worldX)));
              const gridY = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(worldY)));
              const ctZ = (state.grid[gridX]?.[gridY]?.z || 0) * (th / 4);

              // Center horizontally over the character
              const cpx = ox + (worldX - worldY) * (tw / 2);

              // Position vertically above the dinosaur's head and float straight up (no diagonal drift)
              const dinoSize = targetDino ? (targetDino.size || 1.0) : 1.0;
              const headClearance = targetDino ? (32 + dinoSize * 22 * state.zoom) : 38;
              const cpy = oy + (worldX + worldY) * (th / 2) - ctZ - headClearance - (ct.offsetY || 0);

              const progress = ct.timer / (ct.maxTimer || 60);
              targetTagCtx.globalAlpha = Math.max(0, Math.min(1, progress * 1.35));

              if (ct.isDeath) {
                  // High-visibility death banner
                  targetTagCtx.font = 'bold 11px ui-sans-serif, system-ui, -apple-system, sans-serif';
                  const textMetrics = targetTagCtx.measureText(ct.text);
                  const boxW = textMetrics.width + 18;
                  const boxH = 22;

                  // Pill background
                  targetTagCtx.fillStyle = 'rgba(15, 23, 42, 0.94)';
                  targetTagCtx.strokeStyle = 'rgba(239, 68, 68, 0.85)';
                  targetTagCtx.lineWidth = 1.5;
                  targetTagCtx.beginPath();
                  drawSafeRoundRect(targetTagCtx, cpx - boxW / 2, cpy - boxH / 2, boxW, boxH, 4);
                  targetTagCtx.fill();
                  targetTagCtx.stroke();

                  // Text
                  targetTagCtx.fillStyle = '#fef2f2';
                  targetTagCtx.textAlign = 'center';
                  targetTagCtx.textBaseline = 'middle';
                  targetTagCtx.fillText(ct.text, cpx, cpy);
              } else {
                  // Damage text pop - displayed directly over damaged character
                  const fontSize = ct.isCrit ? 15 : 12;
                  targetTagCtx.font = `900 ${fontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
                  targetTagCtx.textAlign = 'center';
                  targetTagCtx.textBaseline = 'middle';

                  // High-contrast outline & shadow for crystal clarity against any background
                  targetTagCtx.shadowColor = 'rgba(0, 0, 0, 0.85)';
                  targetTagCtx.shadowBlur = 3;
                  targetTagCtx.strokeStyle = 'rgba(0, 0, 0, 0.92)';
                  targetTagCtx.lineWidth = 3.5;
                  targetTagCtx.strokeText(ct.text, cpx, cpy);

                  // Fill
                  targetTagCtx.fillStyle = ct.color || '#ef4444';
                  targetTagCtx.fillText(ct.text, cpx, cpy);
                  targetTagCtx.shadowBlur = 0; // reset
              }
          }
          targetTagCtx.restore();
      }

  } catch (err: any) {
      sysLogger.log('ERROR', 'Render error: ' + (err?.message || String(err)), err?.stack);
      throw err;
  }
}

