import { getCachedImageSrc } from './assetCache';

export const tileCache: Record<string, HTMLImageElement | HTMLCanvasElement> = {};
export const spriteCache: Record<string, HTMLImageElement | HTMLCanvasElement> = {};

let spritesInitialized = false;

const pendingImageHydrationQueue: Array<{ img: HTMLImageElement; url: string }> = [];
let isHydratingImages = false;

async function drainImageHydrationQueue() {
  if (isHydratingImages) return;
  isHydratingImages = true;
  try {
    const batchSize = 8;
    while (pendingImageHydrationQueue.length > 0) {
      const batch = pendingImageHydrationQueue.splice(0, batchSize);
      await Promise.all(
        batch.map(async ({ img, url }) => {
          try {
            const resolvedSrc = await getCachedImageSrc(url);
            img.src = resolvedSrc;
          } catch {
            img.src = url;
          }
        })
      );
      // Yield briefly to keep mobile UI & 60 FPS loop responsive
      await new Promise((r) => setTimeout(r, 8));
    }
  } finally {
    isHydratingImages = false;
  }
}

function assignCachedImageSource(img: HTMLImageElement, url: string) {
  if (typeof window !== 'undefined') {
    pendingImageHydrationQueue.push({ img, url });
    drainImageHydrationQueue().catch(() => {});
  } else {
    img.src = url;
  }
}

/**
 * Creates pre-tinted canvas variants for terrain biomes (mud, badlands, rock, crater, autumn grass)
 * so they can be drawn instantly with zero per-frame performance cost.
 */
function createTintedTileVariant(
  sourceImg: HTMLImageElement | HTMLCanvasElement,
  tintColor: string,
  blendMode: GlobalCompositeOperation = 'multiply',
  alpha = 0.65
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = sourceImg.width || 120;
  canvas.height = sourceImg.height || 140;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.drawImage(sourceImg, 0, 0);
  ctx.save();
  ctx.globalCompositeOperation = blendMode;
  ctx.fillStyle = tintColor;
  ctx.globalAlpha = alpha;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();

  // Re-apply original alpha mask to preserve clean transparent edges
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(sourceImg, 0, 0);
  ctx.restore();

  return canvas;
}

export function generateTileCache() {
  loadSprites();
}

export function loadSprites() {
  if (spritesInitialized) return;
  spritesInitialized = true;

  // 1. Load all 115 authentic tiles from original tileset (tile_000.png through tile_114.png)
  for (let i = 0; i <= 114; i++) {
    const pad = String(i).padStart(3, '0');
    const key = `tile_${pad}`;
    const img = new Image();
    img.onload = () => {
      // For vegetation / grass tiles, generate autumnal Fall season tinted variants
      if ((i >= 21 && i <= 23) || (i >= 26 && i <= 27) || (i >= 32 && i <= 38)) {
        const fallGrass = createTintedTileVariant(img, '#b45309', 'multiply', 0.55);
        tileCache[`${key}_fall`] = fallGrass;
        spriteCache[`${key}_fall`] = fallGrass;
      }

      // Alias legacy keys to authentic tiles from the 115 original tileset
      if (key === 'tile_022') {
        tileCache['tile_grass'] = img;
        tileCache['grass'] = img;
        spriteCache['tile_grass'] = img;
        spriteCache['grass'] = img;
      } else if (key === 'tile_000') {
        tileCache['tile_dirt'] = img;
        tileCache['dirt'] = img;
        spriteCache['tile_dirt'] = img;
        spriteCache['dirt'] = img;
      } else if (key === 'tile_104') {
        tileCache['tile_water'] = img;
        tileCache['water'] = img;
        spriteCache['tile_water'] = img;
        spriteCache['water'] = img;
      } else if (key === 'tile_086') {
        tileCache['tile_puddle'] = img;
        tileCache['puddle'] = img;
        spriteCache['tile_puddle'] = img;
        spriteCache['puddle'] = img;
      }
    };
    assignCachedImageSource(img, `/assets/images/${key}.png`);
    spriteCache[key] = img;
    tileCache[key] = img;
  }

  // 2. Load Critter Sprite Sheets & Strips
  const dirs = ['NE', 'NW', 'SE', 'SW'] as const;
  const critterUrls: string[] = [];

  for (const d of dirs) {
    // Stag strips & individual frames
    critterUrls.push(
      `/assets/images/critter_stag_${d}_idle.png`,
      `/assets/images/critter_stag_${d}_run.png`,
      `/assets/images/critter_stag_${d}_walk.png`
    );

    // Badger strips & actions
    critterUrls.push(
      `/assets/images/critter_badger_${d}_idle.png`,
      `/assets/images/critter_badger_${d}_walk.png`,
      `/assets/images/critter_badger_${d}_burrow.png`,
      `/assets/images/critter_badger_${d}_unburrow.png`,
      `/assets/images/critter_badger_${d}_tunnel.png`
    );

    // Boar individual animation frames (idle 0..6, run 0..3)
    for (let f = 0; f <= 6; f++) {
      critterUrls.push(`/assets/images/boar_${d}_idle_${f}.png`);
    }
    for (let f = 0; f <= 3; f++) {
      critterUrls.push(`/assets/images/boar_${d}_run_${f}.png`);
    }
    critterUrls.push(
      `/assets/images/boar_${d}_idle_strip.png`,
      `/assets/images/boar_${d}_run_strip.png`,
      `/assets/images/boar_${d}_idle_sheet.png`,
      `/assets/images/boar_${d}_run_sheet.png`
    );
  }

  // Wolf sprites
  critterUrls.push(
    '/assets/images/wolf-idle.png',
    '/assets/images/wolf-run.png',
    '/assets/images/wolf-bite.png',
    '/assets/images/wolf-howl.png',
    '/assets/images/wolf-death.png',
    '/assets/images/wolf-all.png'
  );

  for (const url of critterUrls) {
    const img = new Image();
    assignCachedImageSource(img, url);
    const key = url.split('/').pop()?.replace('.png', '') || '';
    if (key) {
      spriteCache[key] = img;
    }
  }

  // 4. Load prehistoric nest graphic
  const nestImg = new Image();
  assignCachedImageSource(nestImg, '/assets/images/nest_graphic.png');
  spriteCache['nest_graphic'] = nestImg;
  tileCache['nest_graphic'] = nestImg;
  tileCache['NEST_GRAPHIC'] = nestImg;
}

/**
 * Authoritative categorized pools for all 115 tiles (tile_000 to tile_114).
 * Tiles 53 to 60 are the soaring rock spires that Pterodactyl nests spawn on top of.
 */
export const TILE_POOLS = {
  // Ground: Dirt / Topsoil / Earth blocks
  DIRT: ['tile_000', 'tile_001', 'tile_002', 'tile_003', 'tile_004', 'tile_005', 'tile_006', 'tile_007', 'tile_008', 'tile_009', 'tile_010'],
  // Ground: Mud / Damp Peat / Silt
  MUD: ['tile_011', 'tile_012', 'tile_013', 'tile_017', 'tile_018', 'tile_019', 'tile_020'],
  // Ground: Badlands / Terracotta Clay / Dry cracked canyons
  BADLANDS: ['tile_014', 'tile_015', 'tile_016', 'tile_047', 'tile_048', 'tile_049', 'tile_050'],
  // Ground: Jungle & Grass stages (strictly authentic grass tiles showing progressive growth stages)
  // Stage 0: Cropped / grazed flat turf
  JUNGLE_STAGE_0: ['tile_036', 'tile_026'],
  // Stage 1: Fresh short meadow turf
  JUNGLE_STAGE_1: ['tile_037', 'tile_021'],
  // Stage 2: Lush medium sweet pasture
  JUNGLE_STAGE_2: ['tile_022', 'tile_023', 'tile_038'],
  // Stage 3: Tall thicket & dense savanna grass stands
  JUNGLE_STAGE_3: ['tile_032', 'tile_033', 'tile_035'],
  // Spires: Tiles 53 to 60 (specifically rock spires/pinnacles for Pterodactyl nests)
  SPIRES: ['tile_053', 'tile_054', 'tile_055', 'tile_056', 'tile_057', 'tile_058', 'tile_059', 'tile_060'],
  // Rock & Stone: Standard granite blocks
  ROCK_STANDARD: ['tile_061', 'tile_063', 'tile_066', 'tile_069', 'tile_071', 'tile_074'],
  // Rock & Stone: Towering mountain rock blocks & high cliff faces (elevated z >= 2)
  ROCK_CLIFF: ['tile_064', 'tile_065', 'tile_068', 'tile_072', 'tile_073', 'tile_079', 'tile_080', 'tile_081'],
  // Rock & Stone: Low stone crags, flat stone slabs, and reef stepping stones (z <= 0)
  ROCK_LOW: ['tile_062', 'tile_067', 'tile_070', 'tile_075', 'tile_076', 'tile_077', 'tile_078'],
  // Crater: Basalt volcanic crags and fractures
  CRATER: ['tile_044', 'tile_046', 'tile_049', 'tile_051', 'tile_052'],
  // Nest: Earthy compacted ground substrate beneath nests
  NEST: ['tile_002', 'tile_003', 'tile_004', 'tile_008', 'tile_010'],
  // Water: Deep lake water and surface water
  WATER: ['tile_104', 'tile_105', 'tile_106', 'tile_107', 'tile_108', 'tile_109', 'tile_110', 'tile_111', 'tile_112', 'tile_113', 'tile_114', 'tile_095', 'tile_096', 'tile_097', 'tile_098', 'tile_099', 'tile_100', 'tile_101', 'tile_102', 'tile_103'],
  // Puddle: Shorelines and shallows
  PUDDLE: ['tile_086', 'tile_087', 'tile_088', 'tile_089', 'tile_090', 'tile_091', 'tile_092', 'tile_093', 'tile_094']
};

export function getTileSprite(
  tile: {
    type: string;
    x: number;
    y: number;
    z?: number;
    grassStage?: number;
    isSpire?: boolean;
    spireTile?: string;
    tileIndex?: number;
  },
  season = 'SPRING'
): {
  sprite: HTMLImageElement | HTMLCanvasElement | undefined;
  key: string;
  isSpire: boolean;
  spireSprite?: HTMLImageElement | HTMLCanvasElement;
  spireKey?: string;
} {
  const hash = Math.abs(Math.sin(tile.x * 12.9898 + tile.y * 78.233) * 43758.5453);
  const isSpire = Boolean(tile.isSpire || tile.spireTile);

  let spireKey: string | undefined = undefined;
  let spireSprite: HTMLImageElement | HTMLCanvasElement | undefined = undefined;

  if (isSpire) {
    spireKey = tile.spireTile || TILE_POOLS.SPIRES[Math.floor(hash * TILE_POOLS.SPIRES.length) % TILE_POOLS.SPIRES.length];
    spireSprite = tileCache[spireKey] || spriteCache[spireKey];
  }

  // If explicit tileIndex specified
  if (tile.tileIndex !== undefined) {
    const key = `tile_${String(tile.tileIndex).padStart(3, '0')}`;
    const sprite = tileCache[key] || spriteCache[key];
    return { sprite, key, isSpire, spireSprite, spireKey };
  }

  let pool: string[];
  const type = tile.type;

  if (type === 'ROCK') {
    if (tile.z !== undefined && tile.z >= 2) {
      pool = TILE_POOLS.ROCK_CLIFF;
    } else if (tile.z !== undefined && tile.z <= 0) {
      pool = TILE_POOLS.ROCK_LOW;
    } else {
      pool = TILE_POOLS.ROCK_STANDARD;
    }
  } else if (type === 'DIRT') {
    pool = TILE_POOLS.DIRT;
  } else if (type === 'MUD') {
    pool = TILE_POOLS.MUD;
  } else if (type === 'BADLANDS') {
    pool = TILE_POOLS.BADLANDS;
  } else if (type === 'JUNGLE') {
    const stage = tile.grassStage !== undefined ? tile.grassStage : 2;
    if (stage === 3) pool = TILE_POOLS.JUNGLE_STAGE_3;
    else if (stage === 2) pool = TILE_POOLS.JUNGLE_STAGE_2;
    else if (stage === 1) pool = TILE_POOLS.JUNGLE_STAGE_1;
    else pool = TILE_POOLS.JUNGLE_STAGE_0;
  } else if (type === 'CRATER') {
    pool = TILE_POOLS.CRATER;
  } else if (type === 'NEST') {
    pool = TILE_POOLS.NEST;
  } else if (type === 'WATER') {
    pool = TILE_POOLS.WATER;
  } else if (type === 'PUDDLE') {
    pool = TILE_POOLS.PUDDLE;
  } else {
    pool = TILE_POOLS.DIRT;
  }

  const selectedKey = pool[Math.floor(hash * pool.length) % pool.length];
  let sprite: HTMLImageElement | HTMLCanvasElement | undefined = undefined;

  if (season === 'FALL' && (type === 'JUNGLE' || type === 'DIRT')) {
    sprite = tileCache[`${selectedKey}_fall`] || spriteCache[`${selectedKey}_fall`];
  }
  if (!sprite) {
    sprite = tileCache[selectedKey] || spriteCache[selectedKey];
  }

  // Backup fallback to authentic 115 tileset keys if needed
  if (!sprite) {
    if (type === 'WATER') sprite = tileCache['tile_104'] || tileCache['water'];
    else if (type === 'PUDDLE') sprite = tileCache['tile_086'] || tileCache['puddle'];
    else if (type === 'JUNGLE') sprite = tileCache['tile_022'] || tileCache['grass'];
    else sprite = tileCache['tile_000'] || tileCache['dirt'];
  }

  return { sprite, key: selectedKey, isSpire, spireSprite, spireKey };
}

// Automatically trigger background asset preloading on module initialization
if (typeof window !== 'undefined') {
  loadSprites();
}
