export const GRID_SIZE = 256;
export const TILE_SIZE = 32;

export const DRONE_NAMES = [
  'Echo', 'Whisper', 'Shadow', 'Ghost', 'Phantom', 'Specter',
  'Wraith', 'Spirit', 'Banshee', 'Revenant', 'Valkyrie',
  'Goliath', 'Titan', 'Behemoth', 'Leviathan', 'Colossus'
];

export const SUPPORTERS = [
  'Alpha', 'Rex', 'Raptor', 'Apex', 'Predator', 'Fang', 'Claw', 'Talon',
  'Savage', 'Brutal', 'Fierce', 'Wild', 'Primal', 'Hunter', 'Stalker', 'Tracker'
];

export const generateId = () => Math.random().toString(36).substr(2, 9);

export function drawSafeRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (typeof (ctx as any).roundRect === 'function') {
    (ctx as any).roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

export function normalizeAngle(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  let a = (angle + Math.PI) % (Math.PI * 2);
  if (a < 0) a += Math.PI * 2;
  return a - Math.PI;
}

