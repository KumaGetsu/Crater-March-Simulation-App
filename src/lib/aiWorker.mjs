import { parentPort } from 'node:worker_threads';

const INPUT_NODES = 15;
const HIDDEN_NODES = 8;
const OUTPUT_NODES = 4;

function normalizeAngle(angle) {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function feedForward15x8x4(genome, inputs) {
  const hidden = new Float32Array(HIDDEN_NODES);
  let idx = 0;
  for (let i = 0; i < HIDDEN_NODES; i++) {
    let sum = 0;
    for (let j = 0; j < INPUT_NODES; j++) {
      sum += (inputs[j] || 0) * (genome[idx++] || 0);
    }
    sum += genome[idx++] || 0;
    hidden[i] = Math.tanh(sum);
  }
  const outputs = [0, 0, 0, 0];
  for (let i = 0; i < OUTPUT_NODES; i++) {
    let sum = 0;
    for (let j = 0; j < HIDDEN_NODES; j++) {
      sum += hidden[j] * (genome[idx++] || 0);
    }
    sum += genome[idx++] || 0;
    outputs[i] = Math.tanh(sum);
  }
  return outputs;
}

// Tile type encoding: 0=NORMAL, 1=WATER, 2=ROCK, 3=BADLANDS, 4=PUDDLE, 5=NEST
let cachedGridTypes = null;
let cachedGridZ = null;
let cachedGridSize = 64;

// Per-dino anti-stuck tracking (cleared on world reset)
const stuckTracker = new Map();

// 5-ray obstacle fan: far-left (-65°), mid-left (-30°), center (0°), mid-right (+30°), far-right (+65°)
const FAN_ANGLES = [-1.134, -0.5236, 0, 0.5236, 1.134];

if (parentPort) {
  parentPort.on('message', (msg) => {
    try {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'reset') {
        cachedGridTypes = null;
        cachedGridZ = null;
        stuckTracker.clear();
        return;
      }
      if (msg.type === 'grid_sync') {
        cachedGridTypes = msg.gridTypes;
        cachedGridZ = msg.gridZ;
        cachedGridSize = msg.gridSize || 64;
        return;
      }
      if (msg.type === 'ai_batch') {
        if (msg.gridTypes) cachedGridTypes = msg.gridTypes;
        if (msg.gridZ) cachedGridZ = msg.gridZ;
        if (msg.gridSize) cachedGridSize = msg.gridSize;

        const gridSize = cachedGridSize || 64;
        const dinos = Array.isArray(msg.dinos) ? msg.dinos : [];
        const scentMarks = Array.isArray(msg.scentMarks) ? msg.scentMarks : [];
        const results = {};
        const tick = Number(msg.tick || 0);
        const seenIds = new Set();

        for (let i = 0; i < dinos.length; i++) {
          const d = dinos[i];
          if (!d || !d.id || d.isPlayerControlled) continue;
          seenIds.add(d.id);

          const fanDistances = [10, 10, 10, 10, 10];
          const heading = d.heading || 0;
          const isLandDino =
            (d.species === 'carnivore' || d.species === 'herbivore') &&
            d.subspecies !== 'Spinosaurus';
          const isPlesiosaur = d.subspecies === 'Plesiosaurus';
          const canSelfCollideDino =
            d.tier === 'sub-adult' ||
            d.tier === 'adult' ||
            d.tier === 'elder' ||
            d.tier === 'ancient';
          const halfFov = d.species === 'herbivore' ? 1.45 : 1.15;
          const coneRange = d.visionRange || 26;

          for (let r = 0; r < FAN_ANGLES.length; r++) {
            const angle = heading + FAN_ANGLES[r];
            const dx = Math.cos(angle);
            const dy = Math.sin(angle);
            for (let step = 1; step <= 10; step++) {
              const rx = d.x + dx * step;
              const ry = d.y + dy * step;
              if (rx < 1 || rx >= gridSize - 1 || ry < 1 || ry >= gridSize - 1) {
                fanDistances[r] = step;
                break;
              }
              if (cachedGridTypes && cachedGridZ) {
                const gIdx = Math.floor(rx) * gridSize + Math.floor(ry);
                const tCode = cachedGridTypes[gIdx];
                const isLakeTile = isLandDino && tCode === 1;
                const isLandTileForPlesio =
                  isPlesiosaur && tCode !== 1 && tCode !== 4 && tCode !== 5;
                if (tCode === 2 || isLakeTile || isLandTileForPlesio) {
                  fanDistances[r] = step;
                  break;
                }
              }
              if (canSelfCollideDino) {
                let hitDino = false;
                for (let j = 0; j < dinos.length; j++) {
                  if (i === j) continue;
                  const other = dinos[j];
                  if (!other || other.packId === d.packId) continue;
                  const canOtherCollide =
                    other.tier === 'sub-adult' ||
                    other.tier === 'adult' ||
                    other.tier === 'elder' ||
                    other.tier === 'ancient';
                  if (!canOtherCollide) continue;
                  const odx = other.x - d.x;
                  const ody = other.y - d.y;
                  const oDist = Math.hypot(odx, ody);
                  if (oDist <= coneRange) {
                    const angDiff = Math.abs(
                      normalizeAngle(Math.atan2(ody, odx) - heading)
                    );
                    if (
                      angDiff <= halfFov &&
                      Math.hypot(other.x - rx, other.y - ry) <
                        (other.size || 1) * 0.42
                    ) {
                      hitDino = true;
                      break;
                    }
                  }
                }
                if (hitDino) {
                  fanDistances[r] = step;
                  break;
                }
              }
            }
          }

          // Map 5-ray fan back to [left, center, right] for 15-input genome compatibility
          const rayDistances = [
            Math.min(fanDistances[0], fanDistances[1]),
            fanDistances[2],
            Math.min(fanDistances[3], fanDistances[4]),
          ];

          // Compute smooth 5-ray obstacle avoidance steering bias
          const leftClearance = fanDistances[0] * 0.45 + fanDistances[1] * 0.55;
          const rightClearance = fanDistances[4] * 0.45 + fanDistances[3] * 0.55;
          const centerClearance = fanDistances[2];
          let avoidYaw = 0;
          if (centerClearance < 5.0 || fanDistances[1] < 3.5 || fanDistances[3] < 3.5) {
            const urgency = Math.max(0, Math.min(1, (5.5 - Math.min(centerClearance, fanDistances[1], fanDistances[3])) / 4.5));
            const dir = rightClearance >= leftClearance ? 1 : -1;
            const asym = Math.abs(rightClearance - leftClearance) / 10;
            avoidYaw = dir * urgency * (0.55 + asym * 0.45);
          }

          // Anti-stuck watchdog: detect AI dinos trapped against obstacles/shorelines over ~1.5s
          let isStuck = false;
          let unstuckYaw = 0;
          const prev = stuckTracker.get(d.id);
          const speedMag = Math.hypot(d.vx || 0, d.vy || 0);
          if (!prev) {
            stuckTracker.set(d.id, { x: d.x, y: d.y, sinceTick: tick, recoverDir: 1 });
          } else {
            const moved = Math.hypot(d.x - prev.x, d.y - prev.y);
            if (moved > 0.35 || speedMag < 0.002) {
              prev.x = d.x;
              prev.y = d.y;
              prev.sinceTick = tick;
            } else if (tick - prev.sinceTick >= 72 && centerClearance < 4.5) {
              isStuck = true;
              prev.recoverDir = rightClearance >= leftClearance ? 1 : -1;
              unstuckYaw = prev.recoverDir * 1.15;
              if (tick - prev.sinceTick >= 140) {
                prev.sinceTick = tick;
                prev.x = d.x;
                prev.y = d.y;
              }
            }
          }

          const maxHp = Math.max(1, d.maxHealth || 100);
          const inputs = [
            (d.hunger ?? 100) / 50 - 1.0,
            (d.thirst ?? 100) / 50 - 1.0,
            (d.health ?? maxHp) / (maxHp / 2) - 1.0,
            (d.health ?? maxHp) / maxHp,
            Math.min((d.distToMat ?? 0) / 50, 1.0) * 2 - 1.0,
            Math.cos(d.bearToMat ?? 0),
            Math.min((d.nearestThreat ?? 30) / 30, 1.0) * 2 - 1.0,
            Math.cos(d.bearToThreat ?? 0),
            Math.min((d.nearestFood ?? 30) / 30, 1.0) * 2 - 1.0,
            Math.cos(d.bearToFood ?? 0),
            ((d.directive ?? 0) / 3) * 2 - 1.0,
            -1.0,
            (rayDistances[0] / 10) * 2 - 1.0,
            (rayDistances[1] / 10) * 2 - 1.0,
            (rayDistances[2] / 10) * 2 - 1.0,
          ];

          const brainOutputs =
            Array.isArray(d.genome) && d.genome.length >= 152
              ? feedForward15x8x4(d.genome, inputs)
              : [0, 0.5, 0, 0];

          let scentYaw = 0;
          if (d.role === 'scout' && scentMarks.length > 0) {
            const vRange = 60;
            let nearestScent = 999;
            let bearToScent = 0;
            for (let s = 0; s < scentMarks.length; s++) {
              const sm = scentMarks[s];
              if (sm && sm.packId === d.packId) {
                const dist = Math.hypot(sm.x - d.x, sm.y - d.y);
                if (dist > 5 && dist < nearestScent && dist < vRange) {
                  nearestScent = dist;
                  bearToScent = normalizeAngle(
                    Math.atan2(sm.y - d.y, sm.x - d.x) - heading
                  );
                }
              }
            }
            if (nearestScent < vRange) {
              scentYaw = bearToScent * 0.2;
            }
          }

          results[d.id] = {
            rayDistances,
            fanDistances,
            avoidYaw,
            isStuck,
            unstuckYaw,
            brainOutputs,
            scentYaw,
          };
        }

        // Prune dead/despawned dino entries from stuckTracker
        if (stuckTracker.size > seenIds.size + 40) {
          for (const key of stuckTracker.keys()) {
            if (!seenIds.has(key)) stuckTracker.delete(key);
          }
        }

        parentPort.postMessage({
          type: 'ai_batch_result',
          tick: msg.tick,
          results,
        });
      }
    } catch {
      // ignore worker batch error and allow main thread fallback
    }
  });
}
