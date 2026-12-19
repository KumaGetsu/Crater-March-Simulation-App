import * as THREE from 'three';
import { GameState } from './ecosystem';
import { GRID_SIZE } from '../constants';
import { Tile, Dino } from '../types';
import { CharacterVisionCone, isPointInVisionCone } from './visionSystem';

/**
 * World units per 1x1 simulation tile in Pure 3D Perspective space.
 * At TILE_WORLD_SIZE = 16, the 64x64 caldera spans [-512..+512] on X and Z.
 */
export const TILE_WORLD_SIZE = 16;
export const ELEVATION_WORLD_SCALE = 5.4;
export const WATER_SURFACE_WORLD_Y = -1.15;

export type EnvironmentBlockId =
  | 'meadow_2x2'
  | 'meadow_1x1'
  | 'jungle_2x2'
  | 'jungle_1x1'
  | 'dirt_2x2'
  | 'dirt_1x1'
  | 'badlands_2x2'
  | 'badlands_1x1'
  | 'mud_1x1'
  | 'rock_cliff_1x1'
  | 'spire_1x1'
  | 'lake_bed_2x2'
  | 'lake_bed_1x1'
  | 'nest_2x2'
  | 'nest_1x1';

export interface EnvironmentBlockManifestEntry {
  id: EnvironmentBlockId;
  label: string;
  gridSpan: 1 | 2;
  glbPath: string;
  topColorHex: number;
  sideColorHex: number;
  roughness: number;
  blockHeight: number;
}

/**
 * Declarative registry for modular 1x1 and 2x2 low-poly 3D environment block models.
 * When custom low-poly .glb block assets are uploaded to /public/models/blocks/,
 * the 3D terrain engine automatically instances them; otherwise it uses the built-in
 * low-poly procedural block geometry with zero network delay.
 */
export const ENVIRONMENT_BLOCK_MANIFEST: Record<EnvironmentBlockId, EnvironmentBlockManifestEntry> = {
  meadow_2x2: {
    id: 'meadow_2x2',
    label: 'Lush Caldera Meadow (2x2 Block)',
    gridSpan: 2,
    glbPath: '/models/blocks/meadow_2x2.glb',
    topColorHex: 0x3b7a3e,
    sideColorHex: 0x4b3b2b,
    roughness: 0.88,
    blockHeight: 2.2,
  },
  meadow_1x1: {
    id: 'meadow_1x1',
    label: 'Caldera Meadow Turf (1x1 Block)',
    gridSpan: 1,
    glbPath: '/models/blocks/meadow_1x1.glb',
    topColorHex: 0x448846,
    sideColorHex: 0x4b3b2b,
    roughness: 0.88,
    blockHeight: 2.0,
  },
  jungle_2x2: {
    id: 'jungle_2x2',
    label: 'Deep Prehistoric Forest Floor (2x2 Block)',
    gridSpan: 2,
    glbPath: '/models/blocks/jungle_2x2.glb',
    topColorHex: 0x2d6336,
    sideColorHex: 0x3f3022,
    roughness: 0.9,
    blockHeight: 2.3,
  },
  jungle_1x1: {
    id: 'jungle_1x1',
    label: 'Cropped / Grazed Forest Turf (1x1 Block)',
    gridSpan: 1,
    glbPath: '/models/blocks/jungle_1x1.glb',
    topColorHex: 0x4c7c3c,
    sideColorHex: 0x493829,
    roughness: 0.88,
    blockHeight: 1.9,
  },
  dirt_2x2: {
    id: 'dirt_2x2',
    label: 'Trampled Earth Clearing (2x2 Block)',
    gridSpan: 2,
    glbPath: '/models/blocks/dirt_2x2.glb',
    topColorHex: 0x7c5836,
    sideColorHex: 0x523822,
    roughness: 0.94,
    blockHeight: 1.8,
  },
  dirt_1x1: {
    id: 'dirt_1x1',
    label: 'Exposed Dirt Trail (1x1 Block)',
    gridSpan: 1,
    glbPath: '/models/blocks/dirt_1x1.glb',
    topColorHex: 0x845e3b,
    sideColorHex: 0x573b24,
    roughness: 0.94,
    blockHeight: 1.75,
  },
  badlands_2x2: {
    id: 'badlands_2x2',
    label: 'Crater Rim Badlands (2x2 Block)',
    gridSpan: 2,
    glbPath: '/models/blocks/badlands_2x2.glb',
    topColorHex: 0x6e533e,
    sideColorHex: 0x473629,
    roughness: 0.92,
    blockHeight: 2.6,
  },
  badlands_1x1: {
    id: 'badlands_1x1',
    label: 'Scorched Escarpment (1x1 Block)',
    gridSpan: 1,
    glbPath: '/models/blocks/badlands_1x1.glb',
    topColorHex: 0x755742,
    sideColorHex: 0x4c392b,
    roughness: 0.92,
    blockHeight: 2.5,
  },
  mud_1x1: {
    id: 'mud_1x1',
    label: 'Shoreline Wallow Mud (1x1 Block)',
    gridSpan: 1,
    glbPath: '/models/blocks/mud_1x1.glb',
    topColorHex: 0x4a3525,
    sideColorHex: 0x36261a,
    roughness: 0.48,
    blockHeight: 1.65,
  },
  rock_cliff_1x1: {
    id: 'rock_cliff_1x1',
    label: 'Basalt Crater Cliff (1x1 Block)',
    gridSpan: 1,
    glbPath: '/models/blocks/rock_cliff_1x1.glb',
    topColorHex: 0x57534e,
    sideColorHex: 0x3f3c38,
    roughness: 0.86,
    blockHeight: 3.6,
  },
  spire_1x1: {
    id: 'spire_1x1',
    label: 'Volcanic Rock Spire (1x1 Block)',
    gridSpan: 1,
    glbPath: '/models/blocks/spire_1x1.glb',
    topColorHex: 0x64748b,
    sideColorHex: 0x334155,
    roughness: 0.82,
    blockHeight: 6.8,
  },
  lake_bed_2x2: {
    id: 'lake_bed_2x2',
    label: 'Deep Lake Basin Floor (2x2 Block)',
    gridSpan: 2,
    glbPath: '/models/blocks/lake_bed_2x2.glb',
    topColorHex: 0x164e63,
    sideColorHex: 0x0f3544,
    roughness: 0.7,
    blockHeight: 1.4,
  },
  lake_bed_1x1: {
    id: 'lake_bed_1x1',
    label: 'Shallow Shoreline Shelf (1x1 Block)',
    gridSpan: 1,
    glbPath: '/models/blocks/lake_bed_1x1.glb',
    topColorHex: 0x1e6078,
    sideColorHex: 0x134152,
    roughness: 0.72,
    blockHeight: 1.5,
  },
  nest_2x2: {
    id: 'nest_2x2',
    label: 'Pack Nesting Earth Mound (2x2 Block)',
    gridSpan: 2,
    glbPath: '/models/blocks/nest_2x2.glb',
    topColorHex: 0x855f37,
    sideColorHex: 0x5c4024,
    roughness: 0.9,
    blockHeight: 2.1,
  },
  nest_1x1: {
    id: 'nest_1x1',
    label: 'Nesting Pad (1x1 Block)',
    gridSpan: 1,
    glbPath: '/models/blocks/nest_1x1.glb',
    topColorHex: 0x8c643b,
    sideColorHex: 0x5e4226,
    roughness: 0.9,
    blockHeight: 2.0,
  },
};

/**
 * Converts simulation tile coordinates (tx, ty) in [0..64] to 3D world (X, Z) coordinates.
 */
export function tileToWorldXZ(
  tx: number,
  ty: number,
  out?: { x: number; z: number }
): { x: number; z: number } {
  const half = GRID_SIZE * 0.5;
  const x = (tx - half) * TILE_WORLD_SIZE;
  const z = (ty - half) * TILE_WORLD_SIZE;
  if (out) {
    out.x = x;
    out.z = z;
    return out;
  }
  return { x, z };
}

/**
 * Converts 3D world (X, Z) coordinates back to simulation tile coordinates (tx, ty).
 */
export function worldXZToTile(wx: number, wz: number): { tx: number; ty: number } {
  const half = GRID_SIZE * 0.5;
  return {
    tx: wx / TILE_WORLD_SIZE + half,
    ty: wz / TILE_WORLD_SIZE + half,
  };
}

/**
 * Evaluates the raw elevation at integer grid cell (ix, iy).
 */
function getCellElevationWorldY(state: GameState, ix: number, iy: number): number {
  const cx = Math.max(0, Math.min(GRID_SIZE - 1, ix));
  const cy = Math.max(0, Math.min(GRID_SIZE - 1, iy));
  const tile = state.grid?.[cx]?.[cy];
  if (!tile) return 0;

  // Check if inside a lake, shallow reef, or water pool
  if (tile.type === 'WATER') {
    return -3.8;
  }
  if (tile.type === 'REEF') {
    return -2.55;
  }
  if (tile.type === 'PUDDLE') {
    return -1.4;
  }
  if (state.waterPools && state.waterPools.length > 0) {
    const mapCenter = GRID_SIZE * 0.5;
    for (let i = 0; i < state.waterPools.length; i++) {
      const pool = state.waterPools[i];
      if (Math.hypot(pool.x - mapCenter, pool.y - mapCenter) >= GRID_SIZE * 0.5 - 7) continue;
      const d = Math.hypot(cx + 0.5 - pool.x, cy + 0.5 - pool.y);
      const rad = pool.isLake
        ? Math.max(4.85, pool.radius || 4.55)
        : Math.min(2.6, pool.radius || 1.8);
      if (d <= rad) {
        const depthFactor = Math.max(0.28, 1 - d / Math.max(0.5, rad));
        return pool.isLake ? -2.35 - depthFactor * 2.65 : -1.6 - depthFactor * 1.4;
      }
    }
  }
  return (tile.z || 0) * ELEVATION_WORLD_SCALE;
}

/**
 * Bilinearly interpolates the 3D terrain world Y height at fractional tile coordinate (tx, ty)
 * so dinosaurs, critters, footprints, and cameras move smoothly over slopes without stepping snaps.
 */
export function getTerrainWorldY(
  state: GameState,
  tx: number,
  ty: number,
  clampToWaterSurface = false
): number {
  if (!state.grid || state.grid.length === 0) return 0;
  const clampedX = Math.max(0, Math.min(GRID_SIZE - 1.001, tx - 0.5));
  const clampedY = Math.max(0, Math.min(GRID_SIZE - 1.001, ty - 0.5));
  const x0 = Math.floor(clampedX);
  const y0 = Math.floor(clampedY);
  const x1 = Math.min(GRID_SIZE - 1, x0 + 1);
  const y1 = Math.min(GRID_SIZE - 1, y0 + 1);
  const fx = clampedX - x0;
  const fy = clampedY - y0;

  const h00 = getCellElevationWorldY(state, x0, y0);
  const h10 = getCellElevationWorldY(state, x1, y0);
  const h01 = getCellElevationWorldY(state, x0, y1);
  const h11 = getCellElevationWorldY(state, x1, y1);

  const h0 = h00 * (1 - fx) + h10 * fx;
  const h1 = h01 * (1 - fx) + h11 * fx;
  const rawY = h0 * (1 - fy) + h1 * fy;

  if (clampToWaterSurface && rawY < WATER_SURFACE_WORLD_Y) {
    return WATER_SURFACE_WORLD_Y;
  }
  return rawY;
}

/**
 * Computes the local heightmap slope gradient (|dz/dx| + |dz/dy|) at tile (gx, gy).
 */
export function getTileHeightmapSlopeGradient(state: GameState, gx: number, gy: number): number {
  if (!state.grid) return 0;
  const xL = Math.max(0, gx - 1);
  const xR = Math.min(GRID_SIZE - 1, gx + 1);
  const yU = Math.max(0, gy - 1);
  const yD = Math.min(GRID_SIZE - 1, gy + 1);
  const zL = state.grid[xL]?.[gy]?.z || 0;
  const zR = state.grid[xR]?.[gy]?.z || 0;
  const zU = state.grid[gx]?.[yU]?.z || 0;
  const zD = state.grid[gx]?.[yD]?.z || 0;
  return Math.hypot((zR - zL) * 0.5, (zD - zU) * 0.5);
}

/**
 * Resolves the micro-voxel biome & block archetype for tile (gx, gy) and sub-cell (sx, sy)
 * using smart heightmap generation (elevation z, local slope gradient, canyon cliff terraces, and moisture).
 */
export function resolveSubTileBlockArchetype(
  state: GameState,
  parentTile: Tile,
  gx: number,
  gy: number,
  sx: number,
  sy: number,
  subRes = 2
): {
  type: Tile['type'];
  grassStage: number;
  subWear: number;
  block1x1: EnvironmentBlockId;
  block2x2: EnvironmentBlockId;
  colorR: number;
  colorG: number;
  colorB: number;
  slopeGrad: number;
} {
  const step = 1 / Math.max(1, subRes);
  const hx = gx * subRes + sx;
  const hy = gy * subRes + sy;
  const wx = gx + (sx + 0.5) * step;
  const wy = gy + (sy + 0.5) * step;
  const quadSx = Math.min(1, Math.floor((sx / Math.max(1, subRes)) * 2));
  const quadSy = Math.min(1, Math.floor((sy / Math.max(1, subRes)) * 2));
  const subIdx = quadSy * 2 + quadSx;

  const r1 = Math.abs(Math.sin(hx * 12.9898 + hy * 78.233) * 43758.5453) % 1;
  const r2 = Math.abs(Math.sin(hx * 93.9898 + hy * 67.345) * 28471.321) % 1;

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

  const elevZ = parentTile.z || 0;
  const slopeGrad = getTileHeightmapSlopeGradient(state, gx, gy);

  let type: Tile['type'] = 'JUNGLE';
  let grassStage = 2;
  let subWear = 0;

  if (parentTile.isSpire) {
    type = 'ROCK';
    return {
      type,
      grassStage: 0,
      subWear: 0,
      block1x1: 'spire_1x1',
      block2x2: 'badlands_2x2',
      colorR: 0.38,
      colorG: 0.42,
      colorB: 0.48,
      slopeGrad,
    };
  }

  if (parentTile.type === 'CRATER' || dist >= craterRadius) {
    type = r1 > 0.45 ? 'ROCK' : 'BADLANDS';
    return {
      type,
      grassStage: 0,
      subWear: 0,
      block1x1: type === 'ROCK' ? 'rock_cliff_1x1' : 'badlands_1x1',
      block2x2: 'badlands_2x2',
      colorR: type === 'ROCK' ? 0.34 : 0.44,
      colorG: type === 'ROCK' ? 0.33 : 0.34,
      colorB: type === 'ROCK' ? 0.32 : 0.26,
      slopeGrad,
    };
  }

  if (dist >= craterRadius - 4.0) {
    type = 'BADLANDS';
    return {
      type,
      grassStage: 0,
      subWear: 0,
      block1x1: slopeGrad > 0.85 ? 'rock_cliff_1x1' : 'badlands_1x1',
      block2x2: 'badlands_2x2',
      colorR: 0.46 + (r1 - 0.5) * 0.04,
      colorG: 0.35 + (r1 - 0.5) * 0.03,
      colorB: 0.25 + (r1 - 0.5) * 0.02,
      slopeGrad,
    };
  }

  if (parentTile.type === 'NEST') {
    return {
      type: 'NEST',
      grassStage: 0,
      subWear: 0,
      block1x1: 'nest_1x1',
      block2x2: 'nest_2x2',
      colorR: 0.52,
      colorG: 0.38,
      colorB: 0.22,
      slopeGrad,
    };
  }

  if (parentTile.type === 'REEF') {
    return {
      type: 'REEF',
      grassStage: 0,
      subWear: 0,
      block1x1: 'lake_bed_1x1',
      block2x2: 'lake_bed_2x2',
      colorR: 0.14,
      colorG: 0.42,
      colorB: 0.48,
      slopeGrad,
    };
  }

  // Lakes & freshwater pools check (including submerged shallow reef ring around the central crater lake)
  if (state.waterPools && state.waterPools.length > 0) {
    for (let i = 0; i < state.waterPools.length; i++) {
      const pool = state.waterPools[i];
      if (Math.hypot(pool.x - cx, pool.y - cy) >= GRID_SIZE / 2 - 7) continue;
      const dHyp = Math.hypot(wx - pool.x, wy - pool.y);
      const poolRad = pool.isLake
        ? Math.max(4.85, pool.radius || 4.55)
        : Math.min(2.6, pool.radius || 1.8);
      if (dHyp <= poolRad - (pool.isLake ? 0.0 : 0.1)) {
        const isReefShelf = pool.isLake && dHyp > 3.85;
        return {
          type: isReefShelf ? 'REEF' : 'WATER',
          grassStage: 0,
          subWear: 0,
          block1x1: 'lake_bed_1x1',
          block2x2: 'lake_bed_2x2',
          colorR: isReefShelf ? 0.14 : 0.1,
          colorG: isReefShelf ? 0.42 : 0.3,
          colorB: isReefShelf ? 0.48 : 0.38,
          slopeGrad,
        };
      } else if (dHyp <= poolRad + (pool.isLake ? 0.95 : 0.85)) {
        if (parentTile.subTileTypes?.[subIdx] === 'MUD' || parentTile.type === 'MUD' || parentTile.type === 'PUDDLE') {
          return {
            type: 'MUD',
            grassStage: 0,
            subWear: 1,
            block1x1: 'mud_1x1',
            block2x2: 'dirt_2x2',
            colorR: 0.3,
            colorG: 0.22,
            colorB: 0.15,
            slopeGrad,
          };
        }
        const isDirtShore = r1 < 0.48;
        return {
          type: isDirtShore ? 'DIRT' : 'JUNGLE',
          grassStage: isDirtShore ? 0 : 1,
          subWear: 0,
          block1x1: isDirtShore ? 'dirt_1x1' : 'jungle_1x1',
          block2x2: isDirtShore ? 'dirt_2x2' : 'jungle_2x2',
          colorR: isDirtShore ? 0.52 : 0.3,
          colorG: isDirtShore ? 0.39 : 0.5,
          colorB: isDirtShore ? 0.25 : 0.26,
          slopeGrad,
        };
      }
    }
  }

  if (parentTile.type === 'WATER') {
    return {
      type: 'WATER',
      grassStage: 0,
      subWear: 0,
      block1x1: 'lake_bed_1x1',
      block2x2: 'lake_bed_2x2',
      colorR: 0.1,
      colorG: 0.3,
      colorB: 0.38,
      slopeGrad,
    };
  }
  if (parentTile.type === 'PUDDLE') {
    return {
      type: 'PUDDLE',
      grassStage: 0,
      subWear: 0,
      block1x1: 'mud_1x1',
      block2x2: 'dirt_2x2',
      colorR: 0.24,
      colorG: 0.32,
      colorB: 0.35,
      slopeGrad,
    };
  }

  // Smart Heightmap Ground Generation (Spires & outer crater cliff walls use rock_cliff_1x1; inner highland hills stay smooth and walkable):
  if (parentTile.type === 'ROCK' || parentTile.type === 'BADLANDS' || slopeGrad >= 0.85) {
    const centerDist = Math.hypot(gx - GRID_SIZE / 2, gy - GRID_SIZE / 2);
    const isOuterWallOrSpire = Boolean(parentTile.isSpire) || centerDist >= GRID_SIZE / 2 - 4.0;
    const isSteepCliff = slopeGrad >= 0.92 || parentTile.type === 'ROCK';
    if (isSteepCliff && isOuterWallOrSpire) {
      const useGraySlate = elevZ > 3.4 || r1 > 0.45;
      const strataBand = Math.sin(elevZ * 2.8 + r2 * 0.6) * 0.04;
      return {
        type: 'ROCK',
        grassStage: 0,
        subWear: 0,
        block1x1: useGraySlate ? 'rock_cliff_1x1' : 'badlands_1x1',
        block2x2: 'badlands_2x2',
        colorR: (useGraySlate ? 0.42 : 0.52) + strataBand,
        colorG: (useGraySlate ? 0.40 : 0.38) + strataBand * 0.7,
        colorB: (useGraySlate ? 0.38 : 0.28) + strataBand * 0.4,
        slopeGrad,
      };
    }
    if (r2 <= 0.38 && slopeGrad >= 0.95) {
      const isRockyFloor = r1 > 0.68;
      return {
        type: isRockyFloor ? 'BADLANDS' : 'DIRT',
        grassStage: 0,
        subWear: 0.4,
        block1x1: isRockyFloor ? 'badlands_1x1' : 'dirt_1x1',
        block2x2: isRockyFloor ? 'badlands_2x2' : 'dirt_2x2',
        colorR: 0.46 + (r1 - 0.5) * 0.05,
        colorG: 0.38 + (r1 - 0.5) * 0.04,
        colorB: 0.26 + (r1 - 0.5) * 0.03,
        slopeGrad,
      };
    }
  }

  const hasSubTileData =
    Array.isArray(parentTile.subTileWear) || Array.isArray(parentTile.subTileTypes);
  const subType = parentTile.subTileTypes?.[subIdx] ?? null;
  subWear = hasSubTileData ? (parentTile.subTileWear?.[subIdx] ?? 0) : (parentTile.trampleWear || 0);

  if (subType === 'MUD' || (!hasSubTileData && parentTile.type === 'MUD')) {
    return {
      type: 'MUD',
      grassStage: 0,
      subWear: 1,
      block1x1: 'mud_1x1',
      block2x2: 'dirt_2x2',
      colorR: 0.3,
      colorG: 0.21,
      colorB: 0.14,
      slopeGrad,
    };
  }
  if (subType === 'DIRT' || subWear >= 0.95 || (!hasSubTileData && (parentTile.type as string) === 'DIRT')) {
    return {
      type: 'DIRT',
      grassStage: 0,
      subWear: 1,
      block1x1: 'dirt_1x1',
      block2x2: 'dirt_2x2',
      colorR: 0.5 + (r1 - 0.5) * 0.05,
      colorG: 0.36 + (r1 - 0.5) * 0.04,
      colorB: 0.23 + (r1 - 0.5) * 0.03,
      slopeGrad,
    };
  }

  const bZone = parentTile.biomeZone;

  // Desert biome (lacking vegetation except around water oases): warm golden-sand dunes & sun-baked earth
  if (bZone === 'desert') {
    const isSandDirt = r1 < 0.65;
    return {
      type: isSandDirt ? 'DIRT' : 'BADLANDS',
      grassStage: 0,
      subWear: 1,
      block1x1: isSandDirt ? 'dirt_1x1' : 'badlands_1x1',
      block2x2: isSandDirt ? 'dirt_2x2' : 'badlands_2x2',
      colorR: 0.70 + (r1 - 0.5) * 0.05,
      colorG: 0.54 + (r2 - 0.5) * 0.04,
      colorB: 0.34 + (r1 - 0.5) * 0.03,
      slopeGrad,
    };
  }

  // Open Plains biome (dry golden savanna floor lacking dense vegetation except around oases)
  if (bZone === 'plains') {
    const isExposedPlainsEarth = r1 < 0.42 || subWear >= 0.4;
    return {
      type: isExposedPlainsEarth ? 'DIRT' : 'JUNGLE',
      grassStage: isExposedPlainsEarth ? 0 : 1,
      subWear,
      block1x1: isExposedPlainsEarth ? 'dirt_1x1' : 'meadow_1x1',
      block2x2: isExposedPlainsEarth ? 'dirt_2x2' : 'meadow_2x2',
      colorR: (isExposedPlainsEarth ? 0.56 : 0.46) + (r1 - 0.5) * 0.04,
      colorG: (isExposedPlainsEarth ? 0.43 : 0.48) + (r2 - 0.5) * 0.04,
      colorB: (isExposedPlainsEarth ? 0.26 : 0.24) + (r1 - 0.5) * 0.02,
      slopeGrad,
    };
  }

  // Water Oasis biome (lush emerald ring around water inside plains/desert)
  if (bZone === 'oasis') {
    return {
      type: 'JUNGLE',
      grassStage: 3,
      subWear,
      block1x1: 'meadow_1x1',
      block2x2: 'meadow_2x2',
      colorR: 0.16 + (r1 - 0.5) * 0.03,
      colorG: 0.53 + (r2 - 0.5) * 0.04,
      colorB: 0.26 + (r1 - 0.5) * 0.02,
      slopeGrad,
    };
  }

  // 2. Smart Heightmap Elevation & Slope Biome Selection for vegetated terrain:
  // High alpine ridges (elevZ > 4.8) have rocky soil & short hardy turf;
  // Mid-slopes (1.8 <= elevZ <= 4.8) have dense forest floor;
  // Lowland & valley basins (elevZ < 1.8) have lush tall meadow grass!
  if (elevZ > 4.8 || slopeGrad > 0.56) {
    type = r1 < 0.28 ? 'DIRT' : 'JUNGLE';
    grassStage = r2 < 0.65 ? 1 : 2;
  } else if (elevZ > 1.8) {
    type = 'JUNGLE';
    grassStage = r2 < 0.72 ? 2 : 3;
  } else {
    type = 'JUNGLE';
    grassStage = r2 < 0.82 ? 3 : 2;
  }

  if (type === 'JUNGLE' && subWear >= 0.18) {
    grassStage = 1;
  } else if (
    type === 'JUNGLE' &&
    parentTile.type === 'JUNGLE' &&
    parentTile.grassStage !== undefined &&
    !hasSubTileData &&
    elevZ <= 4.8
  ) {
    grassStage = parentTile.grassStage;
  }

  if (type === 'DIRT') {
    return {
      type: 'DIRT',
      grassStage: 0,
      subWear,
      block1x1: 'dirt_1x1',
      block2x2: 'dirt_2x2',
      colorR: 0.49 + (r1 - 0.5) * 0.04,
      colorG: 0.35 + (r1 - 0.5) * 0.03,
      colorB: 0.22 + (r1 - 0.5) * 0.02,
      slopeGrad,
    };
  }

  // Lush Caldera Grass stages (0 = cropped, 1 = short, 2 = medium forest, 3 = tall meadow)
  const isMeadow = grassStage >= 3;
  const elevTint = Math.max(-0.04, Math.min(0.05, elevZ * 0.01));
  const gBase =
    grassStage === 3
      ? [0.22 + elevTint * 0.4, 0.48 - elevTint * 0.3, 0.24]
      : grassStage === 2
        ? [0.19 + elevTint * 0.5, 0.42 - elevTint * 0.2, 0.22]
        : grassStage === 1
          ? [0.28 + elevTint * 0.5, 0.46 - elevTint * 0.3, 0.23]
          : [0.38, 0.42, 0.24];

  return {
    type: 'JUNGLE',
    grassStage,
    subWear,
    block1x1: isMeadow ? 'meadow_1x1' : 'jungle_1x1',
    block2x2: isMeadow ? 'meadow_2x2' : 'jungle_2x2',
    colorR: gBase[0] + (r1 - 0.5) * 0.035,
    colorG: gBase[1] + (r2 - 0.5) * 0.045,
    colorB: gBase[2] + (r1 - 0.5) * 0.025,
    slopeGrad,
  };
}

/**
 * Manages the 3D Caldera Heightmap, Modular 1x1 & 2x2 Instanced Environment Blocks,
 * 3D Water Plane, 3D Footprints/Trails, 3D Carcasses, 3D Critters/Fish, 3D Vision Cone,
 * 3D Roar/Shockwave Rings, and 3D Scent Plumes + Home Nest Beacon.
 */
export class Environment3DSceneManager {
  private scene: THREE.Scene;
  private rootGroup: THREE.Group;

  // 1. Continuous 128x128 sub-tile 3D heightmap mesh
  private terrainGeo: THREE.PlaneGeometry | null = null;
  private terrainMat: THREE.MeshStandardMaterial | null = null;
  private terrainMesh: THREE.Mesh | null = null;

  // 2. Modular 1x1 and 2x2 instanced low-poly environment blocks on the 3D heightmap
  private blockPools: Map<EnvironmentBlockId, THREE.InstancedMesh> = new Map();

  // 3. Animated 3D translucent PBR water plane with wave shader uniforms
  private waterMesh: THREE.Mesh | null = null;
  private waterMat: THREE.MeshStandardMaterial | null = null;
  private waterUniforms = {
    uWaterTime: { value: 0 },
    uWaveStrength: { value: 1.0 },
  };

  // 4. Instanced 3D Footprints & Trails
  private footprintMesh: THREE.InstancedMesh | null = null;
  private maxFootprints = 320;

  // 5. Instanced 3D Carcasses / Prey items (small vs large multi-bone carcasses, fish, fruit)
  private carcassBaseMesh: THREE.InstancedMesh | null = null;
  private carcassRibMesh: THREE.InstancedMesh | null = null;
  private largeCarcassFleshMesh: THREE.InstancedMesh | null = null;
  private largeCarcassBoneMesh: THREE.InstancedMesh | null = null;
  private maxCarcasses = 120;

  // 6. Instanced 3D Critters & Swimming Fish
  private critterMesh: THREE.InstancedMesh | null = null;
  private fishMesh: THREE.InstancedMesh | null = null;
  private maxCritters = 80;
  private maxFishes = 120;

  // 7. 3D Ground-Conforming Tactical Vision Cone & Peripheral Ring
  private visionConeMesh: THREE.Mesh | null = null;
  private visionConeGeo: THREE.BufferGeometry | null = null;
  private visionConeMat: THREE.MeshBasicMaterial | null = null;
  private visionOutlineLine: THREE.Line | null = null;
  private visionOutlineGeo: THREE.BufferGeometry | null = null;

  // 8. 3D Roar Waves & Shockwave Rings
  private shockwaveRingPool: THREE.Mesh[] = [];
  private vocalArcPool: THREE.Line[] = [];

  // 9. 3D Home Nest Beacon (`🏠 Nest`) & Scent Plume Pillars (when smell sense is active)
  private homeNestBeaconGroup: THREE.Group | null = null;
  private scentPillarMesh: THREE.InstancedMesh | null = null;
  private maxScentPillars = 36;

  // 10. 3D Action & Status Effects (Attacks, Bleeding, Drinking, Eating, Healing, Dust)
  private actionParticleMesh: THREE.InstancedMesh | null = null;
  private maxActionParticles = 360;
  private actionSlashPool: THREE.Mesh[] = [];
  private activeParticles: Array<{
    wx: number;
    wy: number;
    wz: number;
    vx: number;
    vy: number;
    vz: number;
    gravity: number;
    groundY: number;
    colorHex: number;
    size: number;
    ageMs: number;
    maxAgeMs: number;
    rotY: number;
    flatOnGround: boolean;
  }> = [];
  private activeSlashes: Array<{
    wx: number;
    wy: number;
    wz: number;
    heading: number;
    pitch: number;
    roll: number;
    colorHex: number;
    scale: number;
    ageMs: number;
    maxAgeMs: number;
  }> = [];
  private lastActionFxTickMs = 0;
  private lastDinoEmitMs = new Map<string, number>();
  private lastDinoAttackCdMap = new Map<string, number>();
  private lastDinoHealthMap = new Map<string, number>();

  // Dirty-tracking state so terrain & modular blocks only rebuild when map resets, rain pools change, or camera moves >= 9 tiles
  private builtResetId = -1;
  private lastBuiltSeason = '';
  private lastBuiltRainPoolCount = -1;
  private lastVoxelCenterX = -9999;
  private lastVoxelCenterY = -9999;
  private lastTerrainUpdateMs = 0;
  private lastTileSignature = '';

  // Pre-allocated math temporaries (zero GC in render loop)
  private dummyObj = new THREE.Object3D();
  private tempColor = new THREE.Color();
  private tempVec3 = new THREE.Vector3();

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.rootGroup = new THREE.Group();
    this.rootGroup.name = 'Environment3DRoot';
    this.scene.add(this.rootGroup);

    this.initTerrainAndWater();
    this.initModularBlockPools();
    this.initDynamicEntityPools();
    this.initVisionConeMesh();
    this.initEffectsPools();
  }

  private initTerrainAndWater() {
    const worldSpan = GRID_SIZE * TILE_WORLD_SIZE;
    const segments = 224; // 224x224 high-detail low-poly heightmap mesh resolution across 256x256 caldera

    this.terrainGeo = new THREE.PlaneGeometry(worldSpan, worldSpan, segments, segments);
    this.terrainGeo.rotateX(-Math.PI / 2);

    const vertexCount = this.terrainGeo.attributes.position.count;
    const colors = new Float32Array(vertexCount * 3);
    for (let i = 0; i < vertexCount; i++) {
      colors[i * 3] = 0.22;
      colors[i * 3 + 1] = 0.44;
      colors[i * 3 + 2] = 0.24;
    }
    this.terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    this.terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.04,
      flatShading: true, // Crisp low-poly terrain facets
    });

    this.terrainMesh = new THREE.Mesh(this.terrainGeo, this.terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.rootGroup.add(this.terrainMesh);

    // Outer Caldera Horizon Skirt so looking horizontally never shows an empty void beyond the rim
    const skirtGeo = new THREE.RingGeometry(worldSpan * 0.68, worldSpan * 2.4, 48, 2);
    skirtGeo.rotateX(-Math.PI / 2);
    const skirtPos = skirtGeo.attributes.position;
    for (let i = 0; i < skirtPos.count; i++) {
      const vx = skirtPos.getX(i);
      const vz = skirtPos.getZ(i);
      const r = Math.hypot(vx, vz);
      const rimLift = r > worldSpan * 0.9 ? 36 + Math.sin(Math.atan2(vz, vx) * 7) * 18 : 18;
      skirtPos.setY(i, rimLift);
    }
    skirtGeo.computeVertexNormals();
    const skirtMat = new THREE.MeshStandardMaterial({
      color: 0x3b332b,
      roughness: 0.95,
      metalness: 0.02,
      flatShading: true,
    });
    const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
    skirtMesh.position.y = -0.5;
    this.rootGroup.add(skirtMesh);

    // Continuous 3D Animated Translucent PBR Water Plane across caldera lake basins
    const waterGeo = new THREE.PlaneGeometry(worldSpan * 0.92, worldSpan * 0.92, 72, 72);
    waterGeo.rotateX(-Math.PI / 2);
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x0c7ea8,
      emissive: 0x043b5c,
      emissiveIntensity: 0.24,
      roughness: 0.12,
      metalness: 0.42,
      transparent: true,
      opacity: 0.82,
    });
    this.waterMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWaterTime = this.waterUniforms.uWaterTime;
      shader.uniforms.uWaveStrength = this.waterUniforms.uWaveStrength;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWaterTime;
           uniform float uWaveStrength;
           varying vec3 vWaterWorldPos;`
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           float w1 = sin(transformed.x * 0.085 + uWaterTime * 1.45) * 0.16;
           float w2 = cos(transformed.z * 0.11 - uWaterTime * 1.15) * 0.13;
           float w3 = sin((transformed.x + transformed.z) * 0.055 + uWaterTime * 0.95) * 0.09;
           transformed.y += (w1 + w2 + w3) * uWaveStrength;
           vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform float uWaterTime;
           uniform float uWaveStrength;
           varying vec3 vWaterWorldPos;`
        )
        .replace(
          '#include <dithering_fragment>',
          `float rippleA = sin(vWaterWorldPos.x * 0.24 + uWaterTime * 2.1) * cos(vWaterWorldPos.z * 0.22 - uWaterTime * 1.6);
           float rippleB = sin((vWaterWorldPos.x - vWaterWorldPos.z) * 0.14 + uWaterTime * 1.3);
           float caustic = smoothstep(0.45, 0.98, (rippleA + rippleB) * 0.55 + 0.5) * 0.14 * uWaveStrength;
           vec3 viewDirW = normalize(cameraPosition - vWaterWorldPos);
           float fresnel = pow(1.0 - max(dot(viewDirW, vec3(0.0, 1.0, 0.0)), 0.0), 3.2);
           gl_FragColor.rgb += vec3(0.38, 0.78, 0.96) * (fresnel * 0.26 + caustic);
           #include <dithering_fragment>`
        );
    };
    this.waterMesh = new THREE.Mesh(waterGeo, this.waterMat);
    this.waterMesh.position.y = WATER_SURFACE_WORLD_Y;
    this.waterMesh.receiveShadow = true;
    this.rootGroup.add(this.waterMesh);
  }

  public setWaterQuality(highQuality: boolean) {
    this.waterUniforms.uWaveStrength.value = highQuality ? 1.0 : 0.25;
  }

  /**
   * Builds detailed, multi-tiered instanced low-poly 3D micro-voxel pools for every 1x1 and 2x2 archetype.
   * Each tile is subdivided into a 4x4 micro-grid so 1x1 voxels are 4.0u wide and 2x2 voxels are 8.0u wide,
   * featuring sculpted top turf/crest facets, chamfered strata ledges, and two-tone vertex colors.
   */
  private initModularBlockPools() {
    const MICRO_CELL_WORLD = TILE_WORLD_SIZE * 0.25; // 4.0 world units per 1x1 micro-voxel (4x4 per tile)

    (Object.keys(ENVIRONMENT_BLOCK_MANIFEST) as EnvironmentBlockId[]).forEach((blockId) => {
      const entry = ENVIRONMENT_BLOCK_MANIFEST[blockId];
      const spanWorld = entry.gridSpan * MICRO_CELL_WORLD * 0.95; // 1x1 = 3.8u, 2x2 = 7.6u
      const h = entry.blockHeight * 1.15;

      const isCliffOrSpire = blockId === 'spire_1x1' || blockId === 'rock_cliff_1x1';
      const segXZ = entry.gridSpan === 2 ? 3 : 2;
      const baseGeo = isCliffOrSpire
        ? new THREE.CylinderGeometry(spanWorld * 0.38, spanWorld * 0.56, h, 8, 3)
        : new THREE.BoxGeometry(spanWorld, h, spanWorld, segXZ, 3, segXZ);

      const geo = baseGeo.index ? baseGeo.toNonIndexed() : baseGeo;
      const posAttr = geo.attributes.position;
      const halfH = h * 0.5;
      const halfSpan = spanWorld * 0.5;

      const topCol = new THREE.Color(entry.topColorHex);
      const sideCol = new THREE.Color(entry.sideColorHex);
      const colArr = new Float32Array(posAttr.count * 3);

      for (let i = 0; i < posAttr.count; i++) {
        let px = posAttr.getX(i);
        let py = posAttr.getY(i);
        let pz = posAttr.getZ(i);

        // Normalized vertical coordinate from 0 (bottom) to 1 (top)
        const ny = Math.max(0, Math.min(1, (py + halfH) / Math.max(0.01, h)));
        const radialDist = Math.hypot(px, pz) / Math.max(0.01, halfSpan);
        const facetNoise = Math.sin(px * 2.7 + pz * 3.1) * 0.08 + Math.cos(px * 4.3 - pz * 1.9) * 0.05;

        if (ny > 0.85) {
          // Sculpted top crown: bevel outer rim inward and add subtle low-poly micro-relief on interior vertices
          const bevelScale = isCliffOrSpire ? 0.86 : 0.89;
          px *= bevelScale;
          pz *= bevelScale;
          if (radialDist < 0.75) {
            py += (isCliffOrSpire ? 0.28 : 0.16) + facetNoise * 0.14;
          } else {
            py += facetNoise * 0.08;
          }
        } else if (ny > 0.52) {
          // Upper turf / rock overhang lip
          const lipScale = isCliffOrSpire ? 0.96 + facetNoise * 0.08 : 0.98;
          px *= lipScale;
          pz *= lipScale;
        } else if (ny > 0.22) {
          // Middle strata terrace step
          const midScale = isCliffOrSpire ? 1.04 + facetNoise * 0.1 : 0.94;
          px *= midScale;
          pz *= midScale;
        } else {
          // Tapered lower root base
          px *= 0.88;
          pz *= 0.88;
        }

        posAttr.setXYZ(i, px, py, pz);

        // Bake two-tone strata vertex colors (top turf/crown -> middle transition ledge -> lower earth/stone base)
        const crownBlend = ny > 0.62 ? Math.min(1, (ny - 0.55) * 2.2) : Math.max(0, ny * 0.45);
        const shade = 0.94 + facetNoise * 0.45 + (ny > 0.88 ? 0.06 : 0);
        colArr[i * 3] = Math.max(0.03, Math.min(0.98, (sideCol.r * (1 - crownBlend) + topCol.r * crownBlend) * shade));
        colArr[i * 3 + 1] = Math.max(0.03, Math.min(0.98, (sideCol.g * (1 - crownBlend) + topCol.g * crownBlend) * shade));
        colArr[i * 3 + 2] = Math.max(0.03, Math.min(0.98, (sideCol.b * (1 - crownBlend) + topCol.b * crownBlend) * shade));
      }

      geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      geo.computeVertexNormals();

      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: entry.roughness,
        metalness: 0.04,
        flatShading: true,
      });

      const maxCount = entry.gridSpan === 2 ? 6800 : 12500;
      const instMesh = new THREE.InstancedMesh(geo, mat, maxCount);
      instMesh.count = 0;
      instMesh.frustumCulled = false;
      this.rootGroup.add(instMesh);
      this.blockPools.set(blockId, instMesh);
    });
  }

  private initDynamicEntityPools() {
    // 1. 3D Footprints & Migration Trails (pressed dirt track impressions)
    const fpGeo = new THREE.CylinderGeometry(1.4, 1.2, 0.16, 7);
    const fpMat = new THREE.MeshStandardMaterial({
      color: 0x5c3610,
      roughness: 0.95,
      metalness: 0.02,
    });
    this.footprintMesh = new THREE.InstancedMesh(fpGeo, fpMat, this.maxFootprints);
    this.footprintMesh.count = 0;
    this.footprintMesh.frustumCulled = false;
    this.rootGroup.add(this.footprintMesh);

    // 2. 3D Carcasses / Meat / Fish / Fruit (Small model for smaller characters & animals, Large multi-bone model for larger characters & cows)
    const carcGeo = new THREE.SphereGeometry(2.1, 8, 6);
    carcGeo.scale(1.35, 0.55, 0.85);
    const carcMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.65,
      metalness: 0.05,
      flatShading: true,
    });
    this.carcassBaseMesh = new THREE.InstancedMesh(carcGeo, carcMat, this.maxCarcasses);
    this.carcassBaseMesh.count = 0;
    this.carcassBaseMesh.frustumCulled = false;
    this.rootGroup.add(this.carcassBaseMesh);

    const ribGeo = new THREE.TorusGeometry(1.15, 0.22, 5, 8, Math.PI);
    const ribMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.45,
      metalness: 0.05,
    });
    this.carcassRibMesh = new THREE.InstancedMesh(ribGeo, ribMat, this.maxCarcasses);
    this.carcassRibMesh.count = 0;
    this.carcassRibMesh.frustumCulled = false;
    this.rootGroup.add(this.carcassRibMesh);

    // Large Multi-Bone Carcass Flesh & Skeletal Cage (5 pairs of ribs, spine column, pelvis, and exposed limb bones)
    const largeFleshGeo = new THREE.DodecahedronGeometry(2.6, 1);
    largeFleshGeo.scale(1.65, 0.62, 0.96);
    this.largeCarcassFleshMesh = new THREE.InstancedMesh(largeFleshGeo, carcMat.clone(), this.maxCarcasses);
    this.largeCarcassFleshMesh.count = 0;
    this.largeCarcassFleshMesh.frustumCulled = false;
    this.rootGroup.add(this.largeCarcassFleshMesh);

    const boneSubGeos: THREE.BufferGeometry[] = [];
    const addBonePart = (geo: THREE.BufferGeometry, px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0) => {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      const m = new THREE.Matrix4();
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
      m.compose(new THREE.Vector3(px, py, pz), q, new THREE.Vector3(1, 1, 1));
      g.applyMatrix4(m);
      boneSubGeos.push(g);
    };
    // Central spine vertebrae column
    addBonePart(new THREE.CylinderGeometry(0.28, 0.34, 7.6, 6), 0, 1.45, 0, 0, 0, Math.PI * 0.5);
    // 5 pairs of overarching rib bones along the torso
    for (let ri = -2; ri <= 2; ri++) {
      const rxOff = ri * 1.25;
      const ribScale = 1.0 - Math.abs(ri) * 0.12;
      const rArc = new THREE.TorusGeometry(1.75 * ribScale, 0.24, 5, 8, Math.PI * 1.08);
      addBonePart(rArc, rxOff, 0.55, 0, 0, Math.PI * 0.5, 0);
    }
    // Pelvis / hip bone crest & exposed femur/limb bones
    addBonePart(new THREE.BoxGeometry(1.1, 1.3, 2.6), -2.7, 1.0, 0, 0.15, 0, -0.2);
    addBonePart(new THREE.CylinderGeometry(0.24, 0.20, 3.1, 6), -3.2, 0.65, 1.45, 0.45, 0.3, 0.6);
    addBonePart(new THREE.CylinderGeometry(0.24, 0.20, 3.1, 6), 2.8, 0.65, -1.4, -0.4, -0.25, -0.55);

    let totalBoneVerts = 0;
    for (const bg of boneSubGeos) totalBoneVerts += bg.attributes.position.count;
    const mergedBonePos = new Float32Array(totalBoneVerts * 3);
    let vCursor = 0;
    for (const bg of boneSubGeos) {
      const pa = bg.attributes.position;
      for (let vi = 0; vi < pa.count; vi++) {
        mergedBonePos[vCursor++] = pa.getX(vi);
        mergedBonePos[vCursor++] = pa.getY(vi);
        mergedBonePos[vCursor++] = pa.getZ(vi);
      }
    }
    const mergedLargeBoneGeo = new THREE.BufferGeometry();
    mergedLargeBoneGeo.setAttribute('position', new THREE.BufferAttribute(mergedBonePos, 3));
    mergedLargeBoneGeo.computeVertexNormals();
    this.largeCarcassBoneMesh = new THREE.InstancedMesh(mergedLargeBoneGeo, ribMat.clone(), this.maxCarcasses);
    this.largeCarcassBoneMesh.count = 0;
    this.largeCarcassBoneMesh.frustumCulled = false;
    this.rootGroup.add(this.largeCarcassBoneMesh);

    // 3. 3D Critters (Boar, Wolf, Stag, Badger)
    const critGeo = new THREE.CapsuleGeometry(0.95, 1.6, 4, 8);
    critGeo.rotateZ(Math.PI / 2);
    const critMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.78,
      flatShading: true,
    });
    this.critterMesh = new THREE.InstancedMesh(critGeo, critMat, this.maxCritters);
    this.critterMesh.count = 0;
    this.critterMesh.frustumCulled = false;
    this.rootGroup.add(this.critterMesh);

    // 4. 3D Swimming Fish Schools
    const fishGeo = new THREE.ConeGeometry(0.65, 2.4, 5);
    fishGeo.rotateZ(-Math.PI / 2);
    fishGeo.scale(1.0, 0.55, 0.38);
    const fishMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.3,
      metalness: 0.25,
      flatShading: true,
    });
    this.fishMesh = new THREE.InstancedMesh(fishGeo, fishMat, this.maxFishes);
    this.fishMesh.count = 0;
    this.fishMesh.frustumCulled = false;
    this.rootGroup.add(this.fishMesh);
  }

  private initVisionConeMesh() {
    const fanSteps = 32;
    // Fan has 1 center vertex + (fanSteps + 1) arc vertices
    const positions = new Float32Array((fanSteps + 2) * 3);
    const indices: number[] = [];
    for (let i = 1; i <= fanSteps; i++) {
      indices.push(0, i, i + 1);
    }

    this.visionConeGeo = new THREE.BufferGeometry();
    this.visionConeGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.visionConeGeo.setIndex(indices);

    this.visionConeMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.13,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.visionConeMesh = new THREE.Mesh(this.visionConeGeo, this.visionConeMat);
    this.visionConeMesh.visible = false;
    this.rootGroup.add(this.visionConeMesh);

    const linePositions = new Float32Array((fanSteps + 3) * 3);
    this.visionOutlineGeo = new THREE.BufferGeometry();
    this.visionOutlineGeo.setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.42,
    });
    this.visionOutlineLine = new THREE.Line(this.visionOutlineGeo, lineMat);
    this.visionOutlineLine.visible = false;
    this.rootGroup.add(this.visionOutlineLine);
  }

  private initEffectsPools() {
    // Pool of 12 3D shockwave rings
    const ringGeo = new THREE.RingGeometry(0.85, 1.0, 28);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      this.rootGroup.add(mesh);
      this.shockwaveRingPool.push(mesh);
    }

    // Pool of 16 3D vocal wave arcs
    const arcSteps = 20;
    for (let i = 0; i < 16; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((arcSteps + 1) * 3), 3));
      const mat = new THREE.LineBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      this.rootGroup.add(line);
      this.vocalArcPool.push(line);
    }

    // 3D Home Nest Beacon (`🏠 Nest`) when smell sense / Sniff is active
    this.homeNestBeaconGroup = new THREE.Group();
    const beamGeo = new THREE.CylinderGeometry(1.8, 4.2, 65, 12, 1, true);
    beamGeo.translate(0, 32.5, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    this.homeNestBeaconGroup.add(beamMesh);

    const baseRingGeo = new THREE.RingGeometry(4.5, 6.2, 24);
    baseRingGeo.rotateX(-Math.PI / 2);
    const baseRingMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const baseRingMesh = new THREE.Mesh(baseRingGeo, baseRingMat);
    baseRingMesh.position.y = 0.4;
    this.homeNestBeaconGroup.add(baseRingMesh);
    this.homeNestBeaconGroup.visible = false;
    this.rootGroup.add(this.homeNestBeaconGroup);

    // Instanced 3D Scent Plume Pillars for nearby food, water, nests, and tracks
    const plumeGeo = new THREE.CylinderGeometry(0.45, 1.35, 18, 8, 1, true);
    plumeGeo.translate(0, 9, 0);
    const plumeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.scentPillarMesh = new THREE.InstancedMesh(plumeGeo, plumeMat, this.maxScentPillars);
    this.scentPillarMesh.count = 0;
    this.scentPillarMesh.frustumCulled = false;
    this.rootGroup.add(this.scentPillarMesh);

    // 3D Action & Status Effect Particles (Attacks, Blood Drops, Water Splashes, Food Chunks, Heal Motes)
    const partGeo = new THREE.DodecahedronGeometry(0.48, 0);
    const partMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.4,
      metalness: 0.1,
      flatShading: true,
    });
    this.actionParticleMesh = new THREE.InstancedMesh(partGeo, partMat, this.maxActionParticles);
    this.actionParticleMesh.count = 0;
    this.actionParticleMesh.frustumCulled = false;
    this.rootGroup.add(this.actionParticleMesh);

    // Pool of 14 3D Claw/Bite Slash Crescent Meshes for melee attacks
    const slashGeo = new THREE.RingGeometry(1.4, 2.35, 16, 1, -Math.PI * 0.42, Math.PI * 0.84);
    slashGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 14; i++) {
      const slashMat = new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const slashMesh = new THREE.Mesh(slashGeo, slashMat);
      slashMesh.visible = false;
      this.rootGroup.add(slashMesh);
      this.actionSlashPool.push(slashMesh);
    }
  }

  /**
   * Rebuilds the 3D Caldera Heightmap & Modular 1x1 (4u) and 2x2 (8u) Micro-Voxel Environment Block instances
   * whenever the world initializes, resets, or receives tile trample/grazing updates.
   */
  public syncTerrainAndModularBlocks(state: GameState, nowMs: number) {
    if (!state.grid || state.grid.length !== GRID_SIZE || !this.terrainGeo) return;

    const currentResetId = Number((state as any).resetId || 0);
    const currentSeason = String(state.season || 'WET');
    const rainPoolCount = (state.waterPools || []).filter((p: any) => p && p.isRainPool).length;
    const needsFullRebuild = this.builtResetId !== currentResetId;
    const seasonChanged = this.lastBuiltSeason !== currentSeason;
    const rainPoolsChanged = this.lastBuiltRainPoolCount !== rainPoolCount;

    const focusedDino = state.focusedId
      ? state.dinos.find((d) => d.id === state.focusedId && !d.dead && d.health > 0)
      : null;
    const camTileX = focusedDino ? focusedDino.x : Number.isFinite(state.cameraX) ? state.cameraX : GRID_SIZE * 0.5;
    const camTileY = focusedDino ? focusedDino.y : Number.isFinite(state.cameraY) ? state.cameraY : GRID_SIZE * 0.5;

    const distMovedFromLastVoxelCenter = Math.hypot(
      camTileX - this.lastVoxelCenterX,
      camTileY - this.lastVoxelCenterY
    );
    const needsVoxelRebuild =
      needsFullRebuild || seasonChanged || rainPoolsChanged || distMovedFromLastVoxelCenter >= 9.0;

    if (!needsFullRebuild && !seasonChanged && !rainPoolsChanged && !needsVoxelRebuild) {
      return;
    }
    if (!needsFullRebuild && !rainPoolsChanged && nowMs - this.lastTerrainUpdateMs < 450) {
      return;
    }
    this.lastTerrainUpdateMs = nowMs;

    // 1. Update heightmap vertices & biome vertex colors on world reset, season change, or rain pool changes
    if (needsFullRebuild || seasonChanged || rainPoolsChanged) {
      this.builtResetId = currentResetId;
      this.lastBuiltSeason = currentSeason;
      this.lastBuiltRainPoolCount = rainPoolCount;

      const segments = 224;
      const posAttr = this.terrainGeo.attributes.position as THREE.BufferAttribute;
      const colAttr = this.terrainGeo.attributes.color as THREE.BufferAttribute;
      const isDrySeason = currentSeason === 'DRY' || currentSeason === 'FALL' || currentSeason === 'SUMMER';

      for (let vz = 0; vz <= segments; vz++) {
        const ty = (vz / segments) * GRID_SIZE;
        const gy = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(ty)));
        const sy = Math.floor((ty - gy) * 4) % 4;

        for (let vx = 0; vx <= segments; vx++) {
          const tx = (vx / segments) * GRID_SIZE;
          const gx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(tx)));
          const sx = Math.floor((tx - gx) * 4) % 4;

          const vIdx = vz * (segments + 1) + vx;
          if (needsFullRebuild || rainPoolsChanged) {
            const worldY = getTerrainWorldY(state, tx, ty, false);
            posAttr.setY(vIdx, worldY);
          }

          const parentTile = state.grid[gx]?.[gy];
          if (parentTile) {
            const info = resolveSubTileBlockArchetype(state, parentTile, gx, gy, sx, sy, 4);
            const dryShiftR = isDrySeason && info.type === 'JUNGLE' ? 0.06 : 0;
            const dryShiftG = isDrySeason && info.type === 'JUNGLE' ? -0.03 : 0;
            colAttr.setXYZ(
              vIdx,
              Math.max(0.04, Math.min(0.95, info.colorR + dryShiftR)),
              Math.max(0.04, Math.min(0.95, info.colorG + dryShiftG)),
              Math.max(0.04, Math.min(0.95, info.colorB))
            );
          }
        }
      }
      colAttr.needsUpdate = true;
      if (needsFullRebuild || rainPoolsChanged) {
        posAttr.needsUpdate = true;
        this.terrainGeo.computeVertexNormals();
      }
    }

    if (!needsVoxelRebuild) {
      return;
    }
    this.lastVoxelCenterX = camTileX;
    this.lastVoxelCenterY = camTileY;

    // 2. Populate Modular 2x2 (8u) and 1x1 (4u) Micro-Voxel Environment Blocks around the active camera
    const counts = new Map<EnvironmentBlockId, number>();
    this.blockPools.forEach((pool, id) => {
      counts.set(id, 0);
      pool.count = 0;
    });

    const voxelRadiusTiles = 24;
    const minGx = Math.max(0, Math.floor(camTileX - voxelRadiusTiles));
    const maxGx = Math.min(GRID_SIZE - 1, Math.ceil(camTileX + voxelRadiusTiles));
    const minGy = Math.max(0, Math.floor(camTileY - voxelRadiusTiles));
    const maxGy = Math.min(GRID_SIZE - 1, Math.ceil(camTileY + voxelRadiusTiles));

    for (let gx = minGx; gx <= maxGx; gx++) {
      const col = state.grid[gx];
      if (!col) continue;
      for (let gy = minGy; gy <= maxGy; gy++) {
        if (Math.hypot(gx + 0.5 - camTileX, gy + 0.5 - camTileY) > voxelRadiusTiles + 1.5) continue;
        const tile = col[gy];
        if (!tile) continue;

        const isCanyonOrCliff = (tile as any).biomeZone === 'canyon' || tile.type === 'ROCK' || tile.isSpire;

        // Evaluate each of the 4 quadrants (qx in 0..1, qy in 0..1) inside tile (gx, gy)
        for (let qy = 0; qy < 2; qy++) {
          for (let qx = 0; qx < 2; qx++) {
            const mx0 = qx * 2;
            const my0 = qy * 2;

            const m00 = resolveSubTileBlockArchetype(state, tile, gx, gy, mx0, my0, 4);
            const m10 = resolveSubTileBlockArchetype(state, tile, gx, gy, mx0 + 1, my0, 4);
            const m01 = resolveSubTileBlockArchetype(state, tile, gx, gy, mx0, my0 + 1, 4);
            const m11 = resolveSubTileBlockArchetype(state, tile, gx, gy, mx0 + 1, my0 + 1, 4);

            // Only merge into a 2x2 micro-voxel on gentle terrain; on slopes/hills/canyons use detailed 1x1 micro-voxels!
            const isGentleSlope = m00.slopeGrad < 0.34 && !isCanyonOrCliff;
            const canMergeQuad2x2 =
              isGentleSlope &&
              !tile.isSpire &&
              m00.block2x2 === m10.block2x2 &&
              m00.block2x2 === m01.block2x2 &&
              m00.block2x2 === m11.block2x2 &&
              m00.block1x1 === m10.block1x1 &&
              m00.block1x1 === m01.block1x1 &&
              m00.block1x1 === m11.block1x1;

            if (canMergeQuad2x2) {
              const blockId = m00.block2x2;
              const pool = this.blockPools.get(blockId);
              const entry = ENVIRONMENT_BLOCK_MANIFEST[blockId];
              if (pool && entry) {
                const idx = counts.get(blockId) || 0;
                if (idx < pool.instanceMatrix.count) {
                  const subTx = gx + qx * 0.5 + 0.25;
                  const subTy = gy + qy * 0.5 + 0.25;
                  const { x: wx, z: wz } = tileToWorldXZ(subTx, subTy);
                  const wy = getTerrainWorldY(state, subTx, subTy, false);
                  const hash = Math.abs(Math.sin(subTx * 23.17 + subTy * 91.43) * 43758.5453) % 1;

                  const effH = entry.blockHeight * 1.15;
                  this.dummyObj.position.set(wx, wy - effH * 0.43, wz);
                  this.dummyObj.rotation.set(0, Math.floor(hash * 4) * (Math.PI * 0.5), 0);
                  const yScale = 0.88 + hash * 0.28 + m00.slopeGrad * 0.35;
                  this.dummyObj.scale.set(1, yScale, 1);
                  this.dummyObj.updateMatrix();
                  pool.setMatrixAt(idx, this.dummyObj.matrix);
                  counts.set(blockId, idx + 1);
                }
              }
            } else {
              // Place 4 detailed 1x1 micro-voxels (4.0u wide) within this quadrant, stepping along the heightmap slope
              const microCells = [
                { mx: mx0, my: my0, info: m00 },
                { mx: mx0 + 1, my: my0, info: m10 },
                { mx: mx0, my: my0 + 1, info: m01 },
                { mx: mx0 + 1, my: my0 + 1, info: m11 },
              ];
              for (let mc = 0; mc < 4; mc++) {
                const { mx, my, info } = microCells[mc];
                const blockId = info.block1x1;
                const pool = this.blockPools.get(blockId);
                const entry = ENVIRONMENT_BLOCK_MANIFEST[blockId];
                if (pool && entry) {
                  const idx = counts.get(blockId) || 0;
                  if (idx < pool.instanceMatrix.count) {
                    const subTx = gx + (mx + 0.5) * 0.25;
                    const subTy = gy + (my + 0.5) * 0.25;
                    const { x: wx, z: wz } = tileToWorldXZ(subTx, subTy);
                    const wy = getTerrainWorldY(state, subTx, subTy, false);
                    const hash = Math.abs(Math.sin(subTx * 37.13 + subTy * 113.71) * 43758.5453) % 1;

                    const effH = entry.blockHeight * 1.15;
                    const isRockOrSpire = blockId === 'spire_1x1' || blockId === 'rock_cliff_1x1';
                    const slopeStretch = Math.min(1.85, info.slopeGrad * 0.75);
                    const yScale =
                      blockId === 'spire_1x1'
                        ? 1.15 + hash * 0.95 + slopeStretch * 0.5
                        : isRockOrSpire
                          ? 0.95 + hash * 0.45 + slopeStretch * 0.65
                          : 0.88 + hash * 0.28 + slopeStretch * 0.45;

                    const isOuterWallOrSpire =
                      blockId === 'spire_1x1' ||
                      Boolean(tile.isSpire) ||
                      Math.hypot(gx - GRID_SIZE / 2, gy - GRID_SIZE / 2) >= GRID_SIZE / 2 - 4.0;
                    const verticalLift =
                      isRockOrSpire && isOuterWallOrSpire
                        ? effH * (0.28 + slopeStretch * 0.12)
                        : -effH * 0.42;

                    this.dummyObj.position.set(wx, wy + verticalLift, wz);
                    this.dummyObj.rotation.set(0, Math.floor(hash * 4) * (Math.PI * 0.5), 0);
                    this.dummyObj.scale.set(1, yScale, 1);
                    this.dummyObj.updateMatrix();
                    pool.setMatrixAt(idx, this.dummyObj.matrix);
                    counts.set(blockId, idx + 1);
                  }
                }
              }
            }
          }
        }
      }
    }

    this.blockPools.forEach((pool, id) => {
      const c = counts.get(id) || 0;
      pool.count = c;
      if (c > 0) {
        pool.instanceMatrix.needsUpdate = true;
      }
    });
  }

  /**
   * Updates all dynamic 3D world-space entities (water ripple, footprints, trails, carcasses,
   * critters, fish, 3D vision cone, 3D vocals/shockwaves, and 3D scent plumes + home nest beacon).
   */
  public updateDynamicEntities(
    state: GameState,
    focusedDino: Dino | null,
    focusedCone: CharacterVisionCone | null,
    extendedSolidCone: CharacterVisionCone | null,
    isLivePlayerView: boolean,
    uvActive: boolean,
    nowMs: number
  ) {
    this.syncTerrainAndModularBlocks(state, nowMs);
    const solidCone = extendedSolidCone || focusedCone;

    // 1. Animate 3D Water Surface waves & time-of-day Fresnel shimmer
    if (this.waterMesh && this.waterMat) {
      this.waterUniforms.uWaterTime.value = nowMs * 0.001;
      this.waterMesh.position.y = WATER_SURFACE_WORLD_Y + Math.sin(nowMs * 0.0018) * 0.12;
      const tHour = state.timeOfDay ?? 12;
      const isNight = tHour >= 19 || tHour < 5;
      this.waterMat.color.setHex(isNight ? 0x064668 : 0x0c7ea8);
      this.waterMat.emissive.setHex(uvActive ? 0x0891b2 : isNight ? 0x082f49 : 0x03537c);
    }

    // 2. Update 3D Footprints & Migration Trails (rendered out to 2x solid cone distance)
    if (this.footprintMesh) {
      let fpIdx = 0;
      if (state.footprints) {
        for (let i = 0; i < state.footprints.length && fpIdx < this.maxFootprints; i++) {
          const fp = state.footprints[i];
          if (!fp) continue;
          if (isLivePlayerView && solidCone && !isPointInVisionCone(fp.x, fp.y, solidCone)) continue;
          const { x: wx, z: wz } = tileToWorldXZ(fp.x, fp.y);
          const wy = getTerrainWorldY(state, fp.x, fp.y, false);
          if (wy < WATER_SURFACE_WORLD_Y + 0.1) continue;

          const s = Math.max(0.55, Math.min(2.1, (fp.size || 1.0) * 0.85));
          this.dummyObj.position.set(wx, wy + 0.09, wz);
          this.dummyObj.rotation.set(0, -(fp.angle || 0), 0);
          this.dummyObj.scale.set(s * 1.25, 1, s * 0.9);
          this.dummyObj.updateMatrix();
          this.footprintMesh.setMatrixAt(fpIdx, this.dummyObj.matrix);
          fpIdx++;
        }
      }
      if (state.trails) {
        for (let i = 0; i < state.trails.length && fpIdx < this.maxFootprints; i++) {
          const tr = state.trails[i];
          if (!tr) continue;
          if (isLivePlayerView && solidCone && !isPointInVisionCone(tr.x, tr.y, solidCone)) continue;
          const { x: wx, z: wz } = tileToWorldXZ(tr.x, tr.y);
          const wy = getTerrainWorldY(state, tr.x, tr.y, false);
          if (wy < WATER_SURFACE_WORLD_Y + 0.1) continue;

          const s = Math.max(0.6, Math.min(2.2, (tr.size || 1.0) * 0.9));
          this.dummyObj.position.set(wx, wy + 0.08, wz);
          this.dummyObj.rotation.set(0, -(tr.angle || 0), 0);
          this.dummyObj.scale.set(s * 1.3, 1, s * 0.95);
          this.dummyObj.updateMatrix();
          this.footprintMesh.setMatrixAt(fpIdx, this.dummyObj.matrix);
          fpIdx++;
        }
      }
      this.footprintMesh.count = fpIdx;
      if (fpIdx > 0) this.footprintMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Update 3D Carcasses / Meat / Fish / Fruit (state.prey — rendered out to 2x solid cone distance)
    // Smaller characters/animals use carcassBaseMesh + carcassRibMesh; larger characters & cows use largeCarcassFleshMesh + largeCarcassBoneMesh scaled to character size
    if (this.carcassBaseMesh && this.carcassRibMesh && this.largeCarcassFleshMesh && this.largeCarcassBoneMesh) {
      let cIdx = 0;
      let rIdx = 0;
      let lcIdx = 0;
      let lbIdx = 0;
      if (state.prey) {
        for (let i = 0; i < state.prey.length && cIdx + lcIdx < this.maxCarcasses; i++) {
          const p = state.prey[i];
          if (!p || (p.calories ?? 0) <= 0.4) continue;
          if (isLivePlayerView && solidCone && !isPointInVisionCone(p.x, p.y, solidCone)) continue;

          const { x: wx, z: wz } = tileToWorldXZ(p.x, p.y);
          const wy = getTerrainWorldY(state, p.x, p.y, true);
          const isFish =
            p.foodCategory === 'fish' ||
            (p.corpseType as string) === 'fish' ||
            p.subspecies === 'fish';
          const isPlant =
            (p.foodCategory as string) === 'plant' ||
            (p.foodCategory as string) === 'vegetation' ||
            p.foodCategory === 'spoiled_vegetation' ||
            p.foodCategory === 'trampled_fruit' ||
            p.foodCategory === 'bark' ||
            (p.corpseType as string) === 'herbivore';
          const isRotten = Boolean(p.isRotten || p.isSpoiled);
          const rawSize = p.size || 0.75;
          const isLargeMeatCarcass =
            !isFish &&
            !isPlant &&
            (Boolean((p as any).isLargeCarcass) ||
              rawSize >= 0.72 ||
              p.tier === 'sub-adult' ||
              p.tier === 'adult' ||
              p.tier === 'elder' ||
              p.tier === 'ancient');

          if (isLargeMeatCarcass && lcIdx < this.maxCarcasses) {
            const largeScale = Math.max(0.70, Math.min(2.6, rawSize * 1.12));
            this.dummyObj.position.set(wx, wy + 0.72 * largeScale, wz);
            this.dummyObj.rotation.set(0, -(p.heading || 0), 0);
            this.dummyObj.scale.set(largeScale * 1.15, largeScale * 0.9, largeScale * 1.0);
            this.dummyObj.updateMatrix();
            this.largeCarcassFleshMesh.setMatrixAt(lcIdx, this.dummyObj.matrix);
            this.tempColor.setHex(isRotten ? 0x4d5e43 : 0x991b1b);
            this.largeCarcassFleshMesh.setColorAt(lcIdx, this.tempColor);
            lcIdx++;

            if (lbIdx < this.maxCarcasses) {
              this.dummyObj.position.set(wx, wy + 0.55 * largeScale, wz);
              this.dummyObj.rotation.set(0, -(p.heading || 0), 0);
              this.dummyObj.scale.setScalar(largeScale * 1.05);
              this.dummyObj.updateMatrix();
              this.largeCarcassBoneMesh.setMatrixAt(lbIdx, this.dummyObj.matrix);
              lbIdx++;
            }
            continue;
          }

          const scale = Math.max(0.42, Math.min(1.35, rawSize * 0.85));

          this.dummyObj.position.set(wx, wy + 0.65 * scale, wz);
          this.dummyObj.rotation.set(0, -(p.heading || 0), 0);
          this.dummyObj.scale.set(
            isFish ? scale * 0.95 : scale * 1.2,
            scale * 0.85,
            isFish ? scale * 0.55 : scale * 0.95
          );
          this.dummyObj.updateMatrix();
          this.carcassBaseMesh.setMatrixAt(cIdx, this.dummyObj.matrix);

          if (isRotten) {
            this.tempColor.setHex(0x4d5e43);
          } else if (isFish) {
            this.tempColor.setHex(0x38bdf8);
          } else if (isPlant) {
            this.tempColor.setHex(0x22c55e);
          } else {
            this.tempColor.setHex(0xb91c1c);
          }
          this.carcassBaseMesh.setColorAt(cIdx, this.tempColor);
          cIdx++;

          if (!isFish && !isPlant && rIdx < this.maxCarcasses) {
            this.dummyObj.position.set(wx, wy + 1.05 * scale, wz);
            this.dummyObj.rotation.set(0, -(p.heading || 0) + Math.PI * 0.5, 0);
            this.dummyObj.scale.setScalar(scale * 1.05);
            this.dummyObj.updateMatrix();
            this.carcassRibMesh.setMatrixAt(rIdx, this.dummyObj.matrix);
            rIdx++;
          }
        }
      }
      this.carcassBaseMesh.count = cIdx;
      this.carcassRibMesh.count = rIdx;
      this.largeCarcassFleshMesh.count = lcIdx;
      this.largeCarcassBoneMesh.count = lbIdx;
      if (cIdx > 0) {
        this.carcassBaseMesh.instanceMatrix.needsUpdate = true;
        if (this.carcassBaseMesh.instanceColor) this.carcassBaseMesh.instanceColor.needsUpdate = true;
      }
      if (rIdx > 0) {
        this.carcassRibMesh.instanceMatrix.needsUpdate = true;
      }
      if (lcIdx > 0) {
        this.largeCarcassFleshMesh.instanceMatrix.needsUpdate = true;
        if (this.largeCarcassFleshMesh.instanceColor) this.largeCarcassFleshMesh.instanceColor.needsUpdate = true;
      }
      if (lbIdx > 0) {
        this.largeCarcassBoneMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // 4. 3D Critters & Wild Animals are now rendered using the 5 full vertex-colored 3D GLB models in ThreeMapOverlay
    if (this.critterMesh) {
      this.critterMesh.count = 0;
    }

    // 5. Update 3D Swimming Fish Schools
    if (this.fishMesh) {
      let fIdx = 0;
      if (state.fishes) {
        for (let i = 0; i < state.fishes.length && fIdx < this.maxFishes; i++) {
          const f = state.fishes[i];
          if (!f) continue;
          if (isLivePlayerView && focusedCone && !isPointInVisionCone(f.x, f.y, focusedCone)) continue;
          const { x: wx, z: wz } = tileToWorldXZ(f.x, f.y);
          const depth = Math.max(0.05, Math.min(0.95, f.depth ?? 0.35));
          const wy = WATER_SURFACE_WORLD_Y - depth * 1.4;
          const s = Math.max(0.75, Math.min(2.0, (f.size || 1.0) * 1.15));
          const heading = Math.atan2(f.vy || 0, f.vx || 0.001);
          const wiggleYaw = Math.sin((f.wiggle || 0) + nowMs * 0.01) * 0.18;

          this.dummyObj.position.set(wx, wy, wz);
          this.dummyObj.rotation.set(0, -heading + wiggleYaw, 0);
          this.dummyObj.scale.setScalar(s);
          this.dummyObj.updateMatrix();
          this.fishMesh.setMatrixAt(fIdx, this.dummyObj.matrix);

          this.tempColor.set(f.color || (f.isHighQuality ? '#fde047' : '#38bdf8'));
          this.fishMesh.setColorAt(fIdx, this.tempColor);
          fIdx++;
        }
      }
      this.fishMesh.count = fIdx;
      if (fIdx > 0) {
        this.fishMesh.instanceMatrix.needsUpdate = true;
        if (this.fishMesh.instanceColor) this.fishMesh.instanceColor.needsUpdate = true;
      }
    }

    // 6. Live Controller View Cone graphic removed per user request; render 3D Directional Attack Damage Area Cone instead!
    this.updateVisionCone3D(state, focusedDino, focusedCone, uvActive);

    // 7. Update 3D Shockwave Rings & Roar Acoustic Arcs
    this.updateWavesAndVocals3D(state, focusedDino);

    // 8. Update 3D Olfactory Scent Plumes & Home Nest (`🏠 Nest`) Golden Beacon
    this.updateScentAndHomeBeacon3D(state, focusedDino, nowMs);

    // 9. Update 3D Action & Status Effects (Attacks, Bleeding, Drinking, Eating, Healing, Skid Dust)
    this.updateActionEffects3D(state, focusedDino, solidCone, isLivePlayerView, nowMs);
  }

  private updateVisionCone3D(
    state: GameState,
    focusedDino: Dino | null,
    _cone: CharacterVisionCone | null,
    _uvActive: boolean
  ) {
    if (!this.visionConeMesh || !this.visionConeGeo || !this.visionConeMat || !this.visionOutlineLine || !this.visionOutlineGeo) {
      return;
    }
    const nowMs = Date.now();
    // Find either the focused dinosaur or any close dinosaur actively attacking or charging an attack
    let attacker: Dino | null = null;
    if (
      focusedDino &&
      !focusedDino.dead &&
      focusedDino.health > 0 &&
      !focusedDino.isEggStage &&
      ((focusedDino.lastAttackCone && nowMs < focusedDino.lastAttackCone.expiresAt) ||
        Boolean((focusedDino as any).isChargingHeavyAttack))
    ) {
      attacker = focusedDino;
    } else if (state.dinos) {
      const refX = focusedDino ? focusedDino.x : state.cameraX;
      const refY = focusedDino ? focusedDino.y : state.cameraY;
      for (const d of state.dinos) {
        if (
          d &&
          !d.dead &&
          d.health > 0 &&
          !d.isEggStage &&
          Math.hypot(d.x - refX, d.y - refY) <= 18 &&
          ((d.lastAttackCone && nowMs < d.lastAttackCone.expiresAt) ||
            Boolean((d as any).isChargingHeavyAttack))
        ) {
          attacker = d;
          break;
        }
      }
    }

    if (!attacker) {
      this.visionConeMesh.visible = false;
      this.visionOutlineLine.visible = false;
      return;
    }

    const dSize = Math.max(0.45, Math.min(1.65, attacker.size || 0.85));
    const heading =
      typeof attacker.smoothHeading === 'number' && !Number.isNaN(attacker.smoothHeading)
        ? attacker.smoothHeading
        : typeof attacker.heading === 'number' && !Number.isNaN(attacker.heading)
          ? attacker.heading
          : 0;
    const activeCone = attacker.lastAttackCone && nowMs < attacker.lastAttackCone.expiresAt ? attacker.lastAttackCone : null;
    // Strict Tail vs Head attack origin:
    // - Stegosaurus & Ankylosaurus use Tail for attacks -> cone originates from tailBoneWorld
    // - Triceratops, Pachycephalosaurus, Trex, etc. use Head for both light bite and heavy horn/head attack -> cone originates from headBoneWorld
    const isTailAttack =
      activeCone?.boneType
        ? activeCone.boneType === 'tail'
        : attacker.subspecies === 'Stegosaurus' ||
          attacker.subspecies === 'Ankylosaurus' ||
          attacker.attackBoneType === 'tail';

    // Compute origin strictly at Head (forward) or Tail (backward)
    let originX = attacker.x + Math.cos(heading) * (0.42 * dSize) * (isTailAttack ? -1 : 1);
    let originY = attacker.y + Math.sin(heading) * (0.42 * dSize) * (isTailAttack ? -1 : 1);
    if (!isTailAttack && attacker.headBoneWorld && Math.hypot(attacker.headBoneWorld.x - attacker.x, attacker.headBoneWorld.y - attacker.y) <= 1.8) {
      originX = attacker.headBoneWorld.x;
      originY = attacker.headBoneWorld.y;
    } else if (isTailAttack && attacker.tailBoneWorld && Math.hypot(attacker.tailBoneWorld.x - attacker.x, attacker.tailBoneWorld.y - attacker.y) <= 1.8) {
      originX = attacker.tailBoneWorld.x;
      originY = attacker.tailBoneWorld.y;
    }

    // Compute attack cone direction:
    // - Head attacks aim strictly forward from the head
    // - Tail attacks aim backward/sideways from the tail based on joystick aim
    let coneAngle = heading;
    if (isTailAttack) {
      const baseBack = Math.atan2(Math.sin(heading + Math.PI), Math.cos(heading + Math.PI));
      if (activeCone) {
        coneAngle = activeCone.angle;
      } else if (typeof attacker.attackAimAngle === 'number' && Number.isFinite(attacker.attackAimAngle)) {
        coneAngle = attacker.attackAimAngle;
      } else {
        const pVx = Number(attacker.playerInputVx || 0);
        const pVy = Number(attacker.playerInputVy || 0);
        const pMag = Math.hypot(pVx, pVy);
        const sideDeflection =
          pMag > 0.04
            ? Math.max(-1, Math.min(1, (-Math.sin(heading) * pVx + Math.cos(heading) * pVy) / pMag))
            : 0;
        coneAngle = Math.atan2(
          Math.sin(baseBack - sideDeflection * (Math.PI * 0.52)),
          Math.cos(baseBack - sideDeflection * (Math.PI * 0.52))
        );
      }
    }

    const isCharging = Boolean((attacker as any).isChargingHeavyAttack);
    const chargeRatio = Math.max(0.2, Math.min(1.0, Number((attacker as any).heavyAttackCharge || 0.25)));
    const fovRad = activeCone?.fovRad ?? (isTailAttack ? Math.PI * 0.78 : Math.PI * 0.70);
    const reachTiles = Math.min(1.05, activeCone?.reachTiles ?? 1.0);

    let fadeAlpha = 1.0;
    if (!isCharging && activeCone) {
      const totalDur = Math.max(120, activeCone.expiresAt - activeCone.startedAt);
      const rem = Math.max(0, activeCone.expiresAt - nowMs);
      fadeAlpha = Math.min(1.0, Math.pow(rem / totalDur, 0.65));
    }

    this.visionConeMesh.visible = true;
    this.visionOutlineLine.visible = true;

    const fillHex = isCharging
      ? chargeRatio >= 0.92
        ? 0xff5400
        : 0xffbe0b
      : isTailAttack
        ? 0xff6b00
        : 0xff2a55;
    const lineHex = isCharging
      ? 0xfef08a
      : isTailAttack
        ? 0xfff066
        : 0xffb3c1;
    const pulse = isCharging ? Math.sin(nowMs * 0.024) * 0.09 : 0;
    this.visionConeMat.color.setHex(fillHex);
    this.visionConeMat.opacity = Math.min(0.92, (isCharging ? 0.54 + chargeRatio * 0.24 + pulse : 0.78) * fadeAlpha);
    const lineMat = this.visionOutlineLine.material as THREE.LineBasicMaterial;
    lineMat.color.setHex(lineHex);
    lineMat.opacity = Math.min(1.0, (isCharging ? 0.95 : 1.0) * fadeAlpha);

    const fanSteps = 32;
    const posAttr = this.visionConeGeo.attributes.position as THREE.BufferAttribute;
    const lineAttr = this.visionOutlineGeo.attributes.position as THREE.BufferAttribute;

    const { x: ox, z: oz } = tileToWorldXZ(originX, originY);
    const oy = getTerrainWorldY(state, originX, originY, true) + 1.15;
    posAttr.setXYZ(0, ox, oy, oz);
    lineAttr.setXYZ(0, ox, oy + 0.08, oz);

    const leftAngle = coneAngle - fovRad * 0.5;
    const rightAngle = coneAngle + fovRad * 0.5;

    for (let i = 0; i <= fanSteps; i++) {
      const frac = i / fanSteps;
      const angle = leftAngle + (rightAngle - leftAngle) * frac;
      const tx = originX + Math.cos(angle) * reachTiles;
      const ty = originY + Math.sin(angle) * reachTiles;
      const { x: wx, z: wz } = tileToWorldXZ(tx, ty);
      const wy = getTerrainWorldY(state, tx, ty, true) + 1.15;
      posAttr.setXYZ(i + 1, wx, wy, wz);
      lineAttr.setXYZ(i + 1, wx, wy + 0.08, wz);
    }
    lineAttr.setXYZ(fanSteps + 2, ox, oy + 0.08, oz);

    posAttr.needsUpdate = true;
    lineAttr.needsUpdate = true;
  }

  private updateWavesAndVocals3D(state: GameState, focusedDino: Dino | null) {
    // 1. Shockwaves
    const swList = state.shockwaves || [];
    for (let i = 0; i < this.shockwaveRingPool.length; i++) {
      const mesh = this.shockwaveRingPool[i];
      const sw = swList[i] as any;
      if (!sw) {
        mesh.visible = false;
        continue;
      }
      const curR = Number(sw.r ?? sw.radius ?? 0.5);
      const maxR = Math.max(1, Number(sw.maxR ?? sw.maxRadius ?? 12));
      const swAlpha = typeof sw.alpha === 'number' ? sw.alpha : Math.max(0, 1 - curR / maxR);
      if (swAlpha <= 0.02) {
        mesh.visible = false;
        continue;
      }
      const { x: wx, z: wz } = tileToWorldXZ(sw.x, sw.y);
      const wy = getTerrainWorldY(state, sw.x, sw.y, true) + 0.6;
      const worldRadius = Math.max(0.5, curR * TILE_WORLD_SIZE);

      mesh.visible = true;
      mesh.position.set(wx, wy, wz);
      mesh.scale.setScalar(worldRadius);
      const mat = mesh.material as THREE.MeshBasicMaterial;
      mat.color.set(sw.color || '#fbbf24');
      mat.opacity = Math.max(0, Math.min(0.85, swAlpha));
    }

    // 2. Directional Vocal Arcs
    const vocals = state.vocals || [];
    let activeArcIdx = 0;
    const refX = focusedDino ? focusedDino.x : state.cameraX;
    const refY = focusedDino ? focusedDino.y : state.cameraY;

    for (let i = 0; i < vocals.length && activeArcIdx < this.vocalArcPool.length; i++) {
      const v = vocals[i];
      if (!v) continue;
      if (Math.hypot(v.x - refX, v.y - refY) > 22 && v.sourceId !== focusedDino?.id) continue;

      const maxR = v.maxRadius || 18;
      const r = Math.max(0.25, v.radius || 0.25);
      const dissipation = Math.max(0, 1 - r / maxR);
      const alpha = Math.max(0, Math.min(0.88, (v.alpha ?? 0.8) * dissipation));
      if (alpha <= 0.03) continue;

      const line = this.vocalArcPool[activeArcIdx++];
      line.visible = true;
      const mat = line.material as THREE.LineBasicMaterial;
      if (v.intention === 'threat' || v.intention === 'standoff') mat.color.setHex(0xf43f5e);
      else if (v.intention === 'rally') mat.color.setHex(0x38bdf8);
      else mat.color.setHex(0xfbbf24);
      mat.opacity = alpha;

      const posAttr = line.geometry.attributes.position as THREE.BufferAttribute;
      const heading = v.heading || 0;
      const coneSpan = (v.fovAngle || 1.35) * (1 + 0.35 * (r / maxR));
      const halfSpan = coneSpan * 0.5;
      const steps = 20;

      for (let s = 0; s <= steps; s++) {
        const tFrac = s / steps;
        const ang = heading - halfSpan + tFrac * coneSpan;
        const tx = v.x + Math.cos(ang) * r;
        const ty = v.y + Math.sin(ang) * r;
        const { x: wx, z: wz } = tileToWorldXZ(tx, ty);
        const wy = getTerrainWorldY(state, tx, ty, true) + 2.2;
        posAttr.setXYZ(s, wx, wy, wz);
      }
      posAttr.needsUpdate = true;
    }

    for (let i = activeArcIdx; i < this.vocalArcPool.length; i++) {
      this.vocalArcPool[i].visible = false;
    }
  }

  private updateScentAndHomeBeacon3D(state: GameState, focusedDino: Dino | null, nowMs: number) {
    const nowServerMs = state.serverNowMs || Date.now();
    const isSmellActive = Boolean(
      state.activeSenses?.smell ||
        (focusedDino && focusedDino.sniffActiveUntil && focusedDino.sniffActiveUntil > nowServerMs)
    );

    if (!isSmellActive) {
      if (this.homeNestBeaconGroup) this.homeNestBeaconGroup.visible = false;
      if (this.scentPillarMesh) this.scentPillarMesh.count = 0;
      return;
    }

    const refX = focusedDino ? focusedDino.x : state.cameraX;
    const refY = focusedDino ? focusedDino.y : state.cameraY;
    const refDiet = focusedDino ? focusedDino.species : 'carnivore';
    const isSpino = focusedDino?.subspecies === 'Spinosaurus';

    // 1. Highlight Player's True Home Nest (`🏠 Home Nest`) with a Golden 3D Beacon
    // Strictly match packId first so rival nests or nearby nests never become Home Nest!
    let foundHomeNest: { x: number; y: number } | null = null;
    let homeNestRef: any = null;
    if (focusedDino && state.nests) {
      if (focusedDino.packId) {
        homeNestRef = state.nests.find((n) => n && n.packId === focusedDino.packId) || null;
      }
      if (!homeNestRef && focusedDino.homeNest) {
        homeNestRef =
          state.nests.find(
            (n) =>
              n &&
              (!focusedDino.packId || !n.packId || n.packId === focusedDino.packId) &&
              (!n.subspecies || n.subspecies === focusedDino.subspecies) &&
              Math.hypot(n.x - focusedDino.homeNest!.x, n.y - focusedDino.homeNest!.y) <= 2.5
          ) || null;
      }
      if (homeNestRef) {
        const nw = (homeNestRef as any).width || 1.5;
        const nh = (homeNestRef as any).height || 1.5;
        foundHomeNest = { x: homeNestRef.x + nw * 0.5, y: homeNestRef.y + nh * 0.5 };
      } else if (focusedDino.homeNest) {
        foundHomeNest = { x: focusedDino.homeNest.x, y: focusedDino.homeNest.y };
      }
    }

    if (this.homeNestBeaconGroup) {
      if (foundHomeNest) {
        const { x: wx, z: wz } = tileToWorldXZ(foundHomeNest.x, foundHomeNest.y);
        const wy = getTerrainWorldY(state, foundHomeNest.x, foundHomeNest.y, true);
        this.homeNestBeaconGroup.visible = true;
        this.homeNestBeaconGroup.position.set(wx, wy, wz);
        const pulse = 1 + Math.sin(nowMs * 0.005) * 0.14;
        this.homeNestBeaconGroup.scale.set(pulse, 1, pulse);
      } else {
        this.homeNestBeaconGroup.visible = false;
      }
    }

    // 2. Populate Instanced 3D Scent Plume Pillars for diet-relevant food, Home Nest, Other Nests, other characters' scent, and water
    if (this.scentPillarMesh) {
      let pIdx = 0;
      const addPillar = (tx: number, ty: number, hexColor: number, scale: number) => {
        if (pIdx >= this.maxScentPillars || !this.scentPillarMesh) return;
        const { x: wx, z: wz } = tileToWorldXZ(tx, ty);
        const wy = getTerrainWorldY(state, tx, ty, true);
        const sway = Math.sin(nowMs * 0.003 + tx) * 0.12;
        this.dummyObj.position.set(wx, wy, wz);
        this.dummyObj.rotation.set(sway, 0, sway * 0.7);
        this.dummyObj.scale.set(scale, 0.8 + scale * 0.5, scale);
        this.dummyObj.updateMatrix();
        this.scentPillarMesh.setMatrixAt(pIdx, this.dummyObj.matrix);
        this.tempColor.setHex(hexColor);
        this.scentPillarMesh.setColorAt(pIdx, this.tempColor);
        pIdx++;
      };

      // A. Nests (Golden for true Home Nest, Amber-Orange for Other Nests)
      if (state.nests) {
        for (const n of state.nests) {
          const isHome = homeNestRef === n || Boolean(focusedDino?.packId && n.packId === focusedDino.packId);
          if (isHome || Math.hypot(n.x - refX, n.y - refY) <= 45) {
            addPillar(n.x + 0.75, n.y + 0.75, isHome ? 0xfacc15 : 0xf97316, isHome ? 1.65 : 1.3);
          }
        }
      }

      // B. Other Characters' Scent (non-mud-masked living dinosaurs + rival scent trails)
      if (state.dinos) {
        for (const other of state.dinos) {
          if (focusedDino && other.id === focusedDino.id) continue;
          if (other.dead || other.health <= 0) continue;
          if ((other.mudCoatTimer || 0) > 0) continue;
          if (Math.hypot(other.x - refX, other.y - refY) <= 42) {
            const isPackmate = Boolean(focusedDino?.packId && other.packId === focusedDino.packId);
            addPillar(other.x, other.y, isPackmate ? 0x38bdf8 : 0xc084fc, 1.25);
          }
        }
      }
      if (state.scentMarks) {
        for (let i = 0; i < state.scentMarks.length; i += 2) {
          const sm = state.scentMarks[i];
          if (focusedDino?.packId && sm.packId === focusedDino.packId) continue;
          if (Math.hypot(sm.x - refX, sm.y - refY) <= 30) {
            addPillar(sm.x, sm.y, 0xa855f7, 0.95);
          }
        }
      }

      // C. Diet-Relevant Food Only (no decayed/rotten meat)
      if (refDiet === 'herbivore') {
        if (state.trees) {
          for (const tr of state.trees) {
            if (tr.type === 'poop' || tr.type === 'log' || (tr.calories !== undefined && tr.calories <= 0)) continue;
            if (Math.hypot(tr.x - refX, tr.y - refY) <= 36) {
              addPillar(tr.x, tr.y, 0x34d399, tr.isHighQuality ? 1.35 : 1.1);
            }
          }
        }
      } else if (refDiet === 'piscivore') {
        if (state.fishes) {
          for (let i = 0; i < state.fishes.length; i += 2) {
            const f = state.fishes[i];
            if (Math.hypot(f.x - refX, f.y - refY) <= 38) {
              addPillar(f.x, f.y, 0x38bdf8, 1.15);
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
            if (Math.hypot(p.x - refX, p.y - refY) <= 36) {
              addPillar(p.x, p.y, isFish ? 0x38bdf8 : 0xf43f5e, 1.2);
            }
          }
        }
      } else {
        // Carnivore: Fresh meat carcasses & live critters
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
            if (Math.hypot(p.x - refX, p.y - refY) <= 38) {
              addPillar(p.x, p.y, 0xf43f5e, 1.2);
            }
          }
        }
        if (state.critters) {
          for (const c of state.critters) {
            if (Math.hypot(c.x - refX, c.y - refY) <= 32) {
              addPillar(c.x, c.y, 0xfb7185, 1.05);
            }
          }
        }
      }

      // D. Water Sources (when thirsty or major pool nearby)
      if (!focusedDino || (focusedDino.thirst ?? 100) < 88) {
        if (state.waterPools) {
          for (const pool of state.waterPools) {
            if (Math.hypot(pool.x - refX, pool.y - refY) <= 48) {
              addPillar(pool.x, pool.y, 0x22d3ee, pool.isLake ? 1.55 : 1.25);
            }
          }
        }
      }

      this.scentPillarMesh.count = pIdx;
      if (pIdx > 0) {
        this.scentPillarMesh.instanceMatrix.needsUpdate = true;
        if (this.scentPillarMesh.instanceColor) this.scentPillarMesh.instanceColor.needsUpdate = true;
      }
    }
  }

  /**
   * Spawns and animates 3D visual effects for Attacks (bite/tail slash arcs + impact sparks),
   * Bleeding (dripping crimson droplets + ground blood splatters), Drinking (cyan water splashes),
   * Eating (meat/bone chunks or green foliage/berry morsels), Healing/Napping motes, and Skid dust.
   */
  private updateActionEffects3D(
    state: GameState,
    focusedDino: Dino | null,
    cone: CharacterVisionCone | null,
    isLivePlayerView: boolean,
    nowMs: number
  ) {
    const dtMs = this.lastActionFxTickMs > 0 ? Math.min(80, Math.max(4, nowMs - this.lastActionFxTickMs)) : 16;
    this.lastActionFxTickMs = nowMs;
    const dtSec = dtMs * 0.001;

    const refX = focusedDino ? focusedDino.x : state.cameraX;
    const refY = focusedDino ? focusedDino.y : state.cameraY;

    const spawnParticle = (
      wx: number,
      wy: number,
      wz: number,
      vx: number,
      vy: number,
      vz: number,
      gravity: number,
      groundY: number,
      colorHex: number,
      size: number,
      maxAgeMs: number
    ) => {
      if (this.activeParticles.length >= this.maxActionParticles) {
        this.activeParticles.shift();
      }
      this.activeParticles.push({
        wx,
        wy,
        wz,
        vx,
        vy,
        vz,
        gravity,
        groundY,
        colorHex,
        size,
        ageMs: 0,
        maxAgeMs,
        rotY: Math.random() * Math.PI * 2,
        flatOnGround: false,
      });
    };

    const spawnSlash = (
      wx: number,
      wy: number,
      wz: number,
      heading: number,
      pitch: number,
      roll: number,
      colorHex: number,
      scale: number,
      maxAgeMs: number
    ) => {
      if (this.activeSlashes.length >= this.actionSlashPool.length) {
        this.activeSlashes.shift();
      }
      this.activeSlashes.push({
        wx,
        wy,
        wz,
        heading,
        pitch,
        roll,
        colorHex,
        scale,
        ageMs: 0,
        maxAgeMs,
      });
    };

    // 1. Inspect visible dinosaurs to emit 3D effects for Attacks, Bleeding, Drinking, Eating, Healing, and Skid Dust
    const dinos = state.dinos || [];
    for (let i = 0; i < dinos.length; i++) {
      const d = dinos[i];
      if (!d || d.dead || d.health <= 0 || d.isEggStage) continue;

      const dx = d.x - refX;
      const dy = d.y - refY;
      if (dx > 28 || dx < -28 || dy > 28 || dy < -28) continue;
      if (isLivePlayerView && cone && d.id !== focusedDino?.id && !isPointInVisionCone(d.x, d.y, cone)) {
        continue;
      }

      const { x: wx, z: wz } = tileToWorldXZ(d.x, d.y);
      const groundY = getTerrainWorldY(state, d.x, d.y, true);
      const dinoScale = Math.max(0.55, Math.min(2.3, d.size || 1));
      const bodyY = groundY + 2.2 * dinoScale + (d.flightAltitude ? d.flightAltitude * 0.25 : 0);
      const heading = d.smoothHeading ?? d.heading ?? 0;
      const fwdX = Math.cos(heading);
      const fwdZ = Math.sin(heading);
      const headWx = wx + fwdX * (3.2 * dinoScale);
      const headWz = wz + fwdZ * (3.2 * dinoScale);
      const headWy = bodyY + 0.8 * dinoScale;
      const tailWx = wx - fwdX * (3.4 * dinoScale);
      const tailWz = wz - fwdZ * (3.4 * dinoScale);

      // A. ATTACK SLASH & IMPACT SPARKS (when attackCooldown spikes or state === 'attacking' or target takes damage)
      const prevCd = this.lastDinoAttackCdMap.get(d.id) || 0;
      const curCd = Number(d.attackCooldown || 0);
      this.lastDinoAttackCdMap.set(d.id, curCd);
      const lastAttackEmit = this.lastDinoEmitMs.get(`${d.id}_atk`) || 0;
      const isTailStriker = d.subspecies === 'Stegosaurus' || d.subspecies === 'Ankylosaurus';

      if (curCd > prevCd + 4 && nowMs - lastAttackEmit > 220) {
        this.lastDinoEmitMs.set(`${d.id}_atk`, nowMs);
        const strikeWx = isTailStriker ? tailWx : headWx + fwdX * (1.2 * dinoScale);
        const strikeWz = isTailStriker ? tailWz : headWz + fwdZ * (1.2 * dinoScale);
        const strikeWy = isTailStriker ? bodyY : headWy;
        const strikeYaw = isTailStriker
          ? (typeof d.attackAimAngle === 'number' ? d.attackAimAngle : heading + Math.PI)
          : heading;

        // Burst of 10 3D impact sparks / tooth & claw shards forward in the attack direction
        for (let p = 0; p < 10; p++) {
          const spreadAngle = strikeYaw + (Math.random() - 0.5) * 1.15;
          const spd = (10 + Math.random() * 14) * Math.sqrt(dinoScale);
          const sparkColor =
            p % 3 === 0 ? 0xfef08a : d.species === 'carnivore' ? 0xef4444 : 0xf97316;
          spawnParticle(
            strikeWx + (Math.random() - 0.5) * 1.2,
            strikeWy + (Math.random() - 0.5) * 0.8,
            strikeWz + (Math.random() - 0.5) * 1.2,
            Math.cos(spreadAngle) * spd,
            4 + Math.random() * 7,
            Math.sin(spreadAngle) * spd,
            24,
            groundY + 0.12,
            sparkColor,
            0.42 + Math.random() * 0.35,
            340 + Math.random() * 180
          );
        }
      }

      // Check if dinosaur just lost health (combat hit blood burst!)
      const prevHp = this.lastDinoHealthMap.get(d.id);
      const curHp = Number(d.health || 0);
      this.lastDinoHealthMap.set(d.id, curHp);
      if (prevHp !== undefined && curHp < prevHp - 2.5 && nowMs - (this.lastDinoEmitMs.get(`${d.id}_hit`) || 0) > 160) {
        this.lastDinoEmitMs.set(`${d.id}_hit`, nowMs);
        for (let p = 0; p < 12; p++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 6 + Math.random() * 12;
          spawnParticle(
            wx + (Math.random() - 0.5) * 2.0 * dinoScale,
            bodyY + Math.random() * 1.4 * dinoScale,
            wz + (Math.random() - 0.5) * 2.0 * dinoScale,
            Math.cos(ang) * spd,
            5 + Math.random() * 8,
            Math.sin(ang) * spd,
            26,
            groundY + 0.08,
            p % 2 === 0 ? 0xdc2626 : 0x991b1b,
            0.52 + Math.random() * 0.38,
            650 + Math.random() * 300
          );
        }
      }

      // B. BLEEDING DROPS & GROUND BLOOD SPLATTER
      const bleedStacks = Math.max(Number(d.bleedStacks || 0), Number((d as any).bleed || 0) > 0 ? 1 : 0);
      if (bleedStacks > 0) {
        const bleedInterval = Math.max(70, 210 - bleedStacks * 32);
        const lastBleedEmit = this.lastDinoEmitMs.get(`${d.id}_bleed`) || 0;
        if (nowMs - lastBleedEmit >= bleedInterval) {
          this.lastDinoEmitMs.set(`${d.id}_bleed`, nowMs);
          const dropCount = Math.min(4, 1 + Math.floor(bleedStacks * 0.7));
          for (let b = 0; b < dropCount; b++) {
            const offsetR = (Math.random() - 0.5) * 2.2 * dinoScale;
            const sideR = (Math.random() - 0.5) * 1.4 * dinoScale;
            spawnParticle(
              wx + fwdX * offsetR - fwdZ * sideR,
              bodyY + (Math.random() - 0.3) * 0.9 * dinoScale,
              wz + fwdZ * offsetR + fwdX * sideR,
              (Math.random() - 0.5) * 2.5,
              1.0 + Math.random() * 2.5,
              (Math.random() - 0.5) * 2.5,
              25,
              groundY + 0.08,
              b % 2 === 0 ? 0xdc2626 : 0x7f1d1d,
              0.44 + Math.min(0.45, bleedStacks * 0.08),
              900
            );
          }
        }
      }

      // C. DRINKING WATER SPLASHES & DROPLETS
      const isDrinking =
        d.state === 'drinking' ||
        (d.id === focusedDino?.id && d.thirst !== undefined && (d as any).lastDrinkFxUntil && nowMs < (d as any).lastDrinkFxUntil);
      if (isDrinking) {
        const lastDrinkEmit = this.lastDinoEmitMs.get(`${d.id}_drink`) || 0;
        if (nowMs - lastDrinkEmit >= 95) {
          this.lastDinoEmitMs.set(`${d.id}_drink`, nowMs);
          for (let w = 0; w < 5; w++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 3.5 + Math.random() * 6.5;
            spawnParticle(
              headWx + (Math.random() - 0.5) * 1.1,
              groundY + 0.65 + Math.random() * 0.8,
              headWz + (Math.random() - 0.5) * 1.1,
              Math.cos(ang) * spd,
              4.5 + Math.random() * 5.5,
              Math.sin(ang) * spd,
              22,
              groundY + 0.1,
              w % 2 === 0 ? 0x38bdf8 : 0xa5f3fc,
              0.38 + Math.random() * 0.25,
              460
            );
          }
        }
      }

      // D. EATING / GRAZING MORSELS (Meat & Bone chunks for Carnivores/Piscivores, Green Leaves & Berries for Herbivores)
      const isEating = d.state === 'eating' || Boolean((d as any).isGrazing);
      if (isEating) {
        const lastEatEmit = this.lastDinoEmitMs.get(`${d.id}_eat`) || 0;
        if (nowMs - lastEatEmit >= 105) {
          this.lastDinoEmitMs.set(`${d.id}_eat`, nowMs);
          const isHerb = d.species === 'herbivore';
          const isPisc = d.species === 'piscivore';
          for (let e = 0; e < 5; e++) {
            const ang = heading + (Math.random() - 0.5) * 2.2;
            const spd = 3.0 + Math.random() * 6.0;
            const morselColor = isHerb
              ? e % 3 === 0
                ? 0x4ade80
                : e % 3 === 1
                  ? 0x16a34a
                  : 0xfacc15
              : isPisc
                ? e % 2 === 0
                  ? 0x38bdf8
                  : 0xf43f5e
                : e % 3 === 0
                  ? 0xf8fafc
                  : 0xe11d48;
            spawnParticle(
              headWx + (Math.random() - 0.5) * 1.1,
              headWy - 0.3 + Math.random() * 0.6,
              headWz + (Math.random() - 0.5) * 1.1,
              Math.cos(ang) * spd,
              3.5 + Math.random() * 5.5,
              Math.sin(ang) * spd,
              22,
              groundY + 0.1,
              morselColor,
              0.4 + Math.random() * 0.28,
              520
            );
          }
        }
      }

      // E. NAPPING / HEALING RISING EMERALD MOTES
      if (d.isNapping || d.state === 'sleeping') {
        const lastNapEmit = this.lastDinoEmitMs.get(`${d.id}_nap`) || 0;
        if (nowMs - lastNapEmit >= 260) {
          this.lastDinoEmitMs.set(`${d.id}_nap`, nowMs);
          const ang = Math.random() * Math.PI * 2;
          const r = (0.6 + Math.random() * 1.6) * dinoScale;
          spawnParticle(
            wx + Math.cos(ang) * r,
            groundY + 0.8,
            wz + Math.sin(ang) * r,
            (Math.random() - 0.5) * 0.8,
            2.4 + Math.random() * 1.8,
            (Math.random() - 0.5) * 0.8,
            -0.5, // Floats gently upward
            groundY,
            Math.random() > 0.4 ? 0x34d399 : 0x6ee7b7,
            0.34 + Math.random() * 0.2,
            950
          );
        }
      }

      // F. SPRINT / SLIDE-BRAKE DUST & MUD KICKUP
      if ((d.slideBrakeTimer && d.slideBrakeTimer > 0) || ((d.runMomentum || 0) > 0.65 && Math.hypot(d.vx || 0, d.vy || 0) > 0.02)) {
        const lastDustEmit = this.lastDinoEmitMs.get(`${d.id}_dust`) || 0;
        const dustInterval = d.slideBrakeTimer && d.slideBrakeTimer > 0 ? 70 : 180;
        if (nowMs - lastDustEmit >= dustInterval) {
          this.lastDinoEmitMs.set(`${d.id}_dust`, nowMs);
          spawnParticle(
            wx - fwdX * (1.6 * dinoScale) + (Math.random() - 0.5) * 1.2,
            groundY + 0.35,
            wz - fwdZ * (1.6 * dinoScale) + (Math.random() - 0.5) * 1.2,
            -fwdX * (2 + Math.random() * 3) + (Math.random() - 0.5) * 2,
            2.2 + Math.random() * 2.5,
            -fwdZ * (2 + Math.random() * 3) + (Math.random() - 0.5) * 2,
            12,
            groundY + 0.08,
            (d.mudCoatTimer || 0) > 0 ? 0x5c3a21 : 0xa89f91,
            0.46 + Math.random() * 0.25,
            420
          );
        }
      }

      // G. LOW-STAMINA HEAVY BREATHING EFFECT AT CHARACTER'S HEAD
      const maxStm = Math.max(1, d.maxStamina || 100);
      const curStm = d.stamina ?? 100;
      const stmRatio = curStm / maxStm;
      if (stmRatio <= 0.30 || d.isExhausted) {
        const breathInterval = stmRatio <= 0.15 ? 240 : 380;
        const lastBreathEmit = this.lastDinoEmitMs.get(`${d.id}_breath`) || 0;
        if (nowMs - lastBreathEmit >= breathInterval) {
          this.lastDinoEmitMs.set(`${d.id}_breath`, nowMs);
          let mouthWx = headWx;
          let mouthWz = headWz;
          if (d.headBoneWorld && Math.hypot(d.headBoneWorld.x - d.x, d.headBoneWorld.y - d.y) <= 1.6) {
            const hb = tileToWorldXZ(d.headBoneWorld.x, d.headBoneWorld.y);
            mouthWx = hb.x;
            mouthWz = hb.z;
          }
          for (let b = 0; b < 3; b++) {
            const sideSign = b === 0 ? -1 : b === 1 ? 1 : 0;
            const puffAngle = heading + sideSign * 0.38 + (Math.random() - 0.5) * 0.25;
            const puffSpd = (3.2 + Math.random() * 2.6) * Math.sqrt(dinoScale);
            spawnParticle(
              mouthWx + fwdX * (0.45 * dinoScale) - fwdZ * (sideSign * 0.32 * dinoScale),
              headWy + 0.15 * dinoScale,
              mouthWz + fwdZ * (0.45 * dinoScale) + fwdX * (sideSign * 0.32 * dinoScale),
              Math.cos(puffAngle) * puffSpd,
              1.4 + Math.random() * 1.4,
              Math.sin(puffAngle) * puffSpd,
              -1.2, // Vapor rises gently as it dissipates
              groundY,
              b === 2 ? 0xe0f2fe : 0xf8fafc,
              (0.38 + (0.30 - Math.min(0.30, stmRatio)) * 0.65) * Math.sqrt(dinoScale),
              520 + Math.random() * 180
            );
          }
        }
      }
    }

    // 2. Step and render active 3D Particles
    if (this.actionParticleMesh) {
      let writeIdx = 0;
      for (let i = 0; i < this.activeParticles.length; i++) {
        const p = this.activeParticles[i];
        p.ageMs += dtMs;
        if (p.ageMs >= p.maxAgeMs) continue;

        if (!p.flatOnGround) {
          p.vy -= p.gravity * dtSec;
          p.wx += p.vx * dtSec;
          p.wy += p.vy * dtSec;
          p.wz += p.vz * dtSec;
          p.rotY += dtSec * 5.0;

          if (p.gravity > 0 && p.wy <= p.groundY) {
            p.wy = p.groundY;
            p.vx *= 0.25;
            p.vz *= 0.25;
            p.vy = 0;
            p.flatOnGround = true;
          }
        }

        const lifeRatio = p.ageMs / p.maxAgeMs;
        const fadeScale = p.size * (1 - lifeRatio * 0.72);
        this.dummyObj.position.set(p.wx, p.wy, p.wz);
        if (p.flatOnGround) {
          this.dummyObj.rotation.set(0, p.rotY, 0);
          this.dummyObj.scale.set(fadeScale * 1.45, Math.max(0.06, fadeScale * 0.22), fadeScale * 1.45);
        } else {
          this.dummyObj.rotation.set(p.rotY * 0.7, p.rotY, p.rotY * 0.4);
          this.dummyObj.scale.setScalar(Math.max(0.05, fadeScale));
        }
        this.dummyObj.updateMatrix();
        this.actionParticleMesh.setMatrixAt(writeIdx, this.dummyObj.matrix);
        this.tempColor.setHex(p.colorHex);
        this.actionParticleMesh.setColorAt(writeIdx, this.tempColor);

        this.activeParticles[writeIdx] = p;
        writeIdx++;
      }
      this.activeParticles.length = writeIdx;
      this.actionParticleMesh.count = writeIdx;
      if (writeIdx > 0) {
        this.actionParticleMesh.instanceMatrix.needsUpdate = true;
        if (this.actionParticleMesh.instanceColor) {
          this.actionParticleMesh.instanceColor.needsUpdate = true;
        }
      }
    }

    // 3. Step and render active 3D Melee Slash Arcs
    let slashWriteIdx = 0;
    for (let i = 0; i < this.activeSlashes.length; i++) {
      const s = this.activeSlashes[i];
      s.ageMs += dtMs;
      if (s.ageMs >= s.maxAgeMs) continue;

      const lifeFrac = s.ageMs / s.maxAgeMs;
      const mesh = this.actionSlashPool[slashWriteIdx];
      if (mesh) {
        mesh.visible = true;
        mesh.position.set(s.wx, s.wy, s.wz);
        mesh.rotation.set(s.pitch, -s.heading + Math.PI * 0.5, s.roll);
        const curScale = s.scale * (0.75 + lifeFrac * 0.85);
        mesh.scale.set(curScale, curScale, curScale);
        const mat = mesh.material as THREE.MeshBasicMaterial;
        mat.color.setHex(s.colorHex);
        mat.opacity = Math.max(0, (1 - lifeFrac) * 0.88);
      }
      this.activeSlashes[slashWriteIdx] = s;
      slashWriteIdx++;
    }
    this.activeSlashes.length = slashWriteIdx;
    for (let i = slashWriteIdx; i < this.actionSlashPool.length; i++) {
      this.actionSlashPool[i].visible = false;
    }
  }

  public dispose() {
    this.scene.remove(this.rootGroup);
    this.rootGroup.traverse((child: any) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach((m: any) => m.dispose());
        else child.material.dispose();
      }
    });
    this.blockPools.clear();
  }
}
