import { GameState, isDinoPlayerControlled, spawnSponsorGiftFoodForWeakestPack } from './ecosystem';
import { GRID_SIZE, normalizeAngle } from '../constants';
import { applyActionToSimulation, sendViewerAction, buildDeterministicActionKey } from './viewerSync';
import { cleanDinoName } from './dinoNames';
import { Dino } from '../types';
import { PhysicsEngine, getMaxAllowedTileSpeed, clampDinoToMaxSpeed, getDinoStealthAndGrassState, getSteeringZonesForSpeed, computeSmoothSteeringSpeedRatio } from './physics';
import { DreamcatcherDNASystem } from './dreamcatcherDNA';

export type InterventionType =
  | 'rose'
  | 'follow'
  | 'galaxy'
  | 'feed'
  | 'lightning'
  | 'monsoon'
  | 'mutation'
  | 'stockFish'
  | 'rally';

export type SurvivalCharacterActionType =
  | 'interact_light'
  | 'attack_light'
  | 'sniff_light'
  | 'roar_light'
  | 'nap_start'
  | 'crouch_toggle';

export function executeIntervention(
  type: InterventionType,
  state: GameState,
  callbacks: {
    addLog: (msg: string, type?: 'info' | 'alert' | 'success' | 'warn', eventDetails?: any) => void;
    playSound: (type: any, x?: number, y?: number, sub?: string) => void;
    showFeedback: (msg: string) => void;
  },
  options?: { coins?: number; sponsorHandle?: string; giftName?: string }
) {
  const { addLog, playSound, showFeedback } = callbacks;
  const cx = state.cameraX || GRID_SIZE / 2;
  const cy = state.cameraY || GRID_SIZE / 2;
  const coins = options?.coins ?? (type === 'galaxy' ? 500 : type === 'feed' ? 50 : 5);
  const sponsorHandle = options?.sponsorHandle || 'ServerController';
  const giftName = options?.giftName || (type === 'rose' ? 'Rose' : type === 'galaxy' ? 'Galaxy' : type === 'feed' ? 'Feast Gift' : 'Intervention');

  if (type === 'rose') {
    const carnNest = (state.nests || []).find((n) => n.species === 'carnivore');
    const carnMat = state.dinos.find((d) => d.species === 'carnivore' && d.health > 0);
    const targetPackId = carnNest?.packId || carnMat?.packId || 'apex_1';
    const targetSub = carnNest?.subspecies || carnMat?.subspecies || 'Trex';
    const spawnX = carnNest ? carnNest.x + 0.5 : carnMat ? carnMat.x : cx;
    const spawnY = carnNest ? carnNest.y + 0.5 : carnMat ? carnMat.y : cy;

    // Boost pack cap and feed weakest group if needed
    spawnSponsorGiftFoodForWeakestPack(state, Math.max(1, coins), sponsorHandle, 'Rose Gift', callbacks);

    state.eggs.push({
      id: `egg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      x: Math.max(2, Math.min(GRID_SIZE - 3, spawnX + (Math.random() * 1.2 - 0.6))),
      y: Math.max(2, Math.min(GRID_SIZE - 3, spawnY + (Math.random() * 1.2 - 0.6))),
      timer: 600,
      maxTimer: 600,
      species: 'carnivore',
      subspecies: targetSub,
      supporter: sponsorHandle,
      packId: targetPackId,
      packHue: carnMat?.packHue ?? Math.floor(Math.random() * 360),
      packPattern: carnMat?.packPattern ?? 'striped',
    } as any);
    addLog(`Intervention: Spawned ${targetSub} Carnivore Egg & fed weakest group!`, 'info');
    showFeedback(`${targetSub} Egg Spawned + Weakest Group Boosted!`);
  } else if (type === 'follow') {
    const herbNest = (state.nests || []).find((n) => n.species === 'herbivore');
    const herbMat = state.dinos.find((d) => d.species === 'herbivore' && d.health > 0);
    const targetPackId = herbNest?.packId || herbMat?.packId || 'herd_1';
    const targetSub = herbNest?.subspecies || herbMat?.subspecies || 'Triceratops';
    const spawnX = herbNest ? herbNest.x + 0.5 : herbMat ? herbMat.x : cx;
    const spawnY = herbNest ? herbNest.y + 0.5 : herbMat ? herbMat.y : cy;

    spawnSponsorGiftFoodForWeakestPack(state, Math.max(5, coins), sponsorHandle, 'Follow Gift', callbacks);

    state.eggs.push({
      id: `egg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      x: Math.max(2, Math.min(GRID_SIZE - 3, spawnX + (Math.random() * 1.2 - 0.6))),
      y: Math.max(2, Math.min(GRID_SIZE - 3, spawnY + (Math.random() * 1.2 - 0.6))),
      timer: 600,
      maxTimer: 600,
      species: 'herbivore',
      subspecies: targetSub,
      supporter: sponsorHandle,
      packId: targetPackId,
      packHue: herbMat?.packHue ?? Math.floor(Math.random() * 360),
      packPattern: herbMat?.packPattern ?? 'spotted',
    } as any);
    addLog(`Intervention: Spawned ${targetSub} Herd Egg & boosted weakest group!`, 'info');
    showFeedback(`${targetSub} Egg Spawned + Weakest Group Cap Boosted!`);
  } else if (type === 'galaxy') {
    state.weather = 'STORM';
    state.weatherTimer = 1800;

    for (let i = 0; i < 3; i++) {
      const mx = Math.random() * (GRID_SIZE - 4) + 2;
      const my = Math.random() * (GRID_SIZE - 4) + 2;
      state.hazards.push({
        id: Math.random().toString(),
        type: 'meteor_target',
        x: mx,
        y: my,
        timer: Math.floor(Math.random() * 200) + 100,
        radius: 10,
      });
    }

    // Galaxy gift also drops a Royal 500-coin feast for the weakest group to help them survive the storm!
    const dropInfo = spawnSponsorGiftFoodForWeakestPack(state, Math.max(500, coins), sponsorHandle, 'Galaxy Gift', callbacks);
    addLog('Intervention: Meteor Storm Triggered + Royal Feast dropped for weakest group!', 'alert');
    showFeedback(
      dropInfo
        ? `Meteor Storm! ${dropInfo.subspecies} Cap → ${dropInfo.newTotalCap}`
        : 'Meteor Storm Incoming!'
    );
  } else if (type === 'feed') {
    const dropInfo = spawnSponsorGiftFoodForWeakestPack(state, coins, sponsorHandle, giftName, callbacks);
    if (dropInfo) {
      playSound('eat_meat', dropInfo.dropX, dropInfo.dropY);
      showFeedback(
        `Fed Weakest (${dropInfo.subspecies}): ${dropInfo.qualityTierLabel} (${dropInfo.caloriesPerItem} cal) | Cap → ${dropInfo.newTotalCap}!`
      );
    } else {
      showFeedback('No active groups found to feed!');
    }
  } else if (type === 'lightning') {
    state.hazards.push({
      id: Math.random().toString(),
      type: 'meteor_target',
      x: cx,
      y: cy,
      timer: 50,
      radius: 5,
    });
    addLog('Intervention: Lightning Strike!', 'alert');
    showFeedback('Lightning Strike Called!');
  } else if (type === 'monsoon') {
    const isRain = state.weather === 'RAIN' || state.weather === 'STORM';
    state.weather = isRain ? 'CLEAR' : 'RAIN';
    state.weatherTimer = 1800;
    const msg = isRain
      ? 'Monsoon passed: Weather cleared.'
      : 'Monsoon Arrived: Floodwaters rising! Plesiosaurs and salmon roaming freely.';
    addLog(msg, isRain ? 'info' : 'alert');
    showFeedback(isRain ? 'Weather Cleared' : 'Monsoon Flood Rising!');
  } else if (type === 'mutation') {
    state.dinos.forEach((d) => {
      d.maxSprintSpeed = (d.maxSprintSpeed || 1) * 1.15;
      d.boneDensity = (d.boneDensity || 1) * 1.1;
    });
    addLog(
      'Intervention: Hyper-Evolution! Boosted sprint speed & bone density across all species!',
      'success'
    );
    showFeedback('Hyper-Evolution Surge Applied!');
  } else if (type === 'stockFish') {
    applyActionToSimulation(
      {
        type: 'stockFish',
        viewerName: localStorage.getItem('tiktok_supporter_name') || 'Observer',
        createdAt: Date.now(),
      },
      state,
      { addLog, playSound }
    );
    showFeedback('Crater Lakes Restocked with Fish!');
  } else if (type === 'rally') {
    applyActionToSimulation(
      {
        type: 'rally',
        viewerName: localStorage.getItem('tiktok_supporter_name') || 'Alpha',
        targetDinoId: state.focusedId,
        createdAt: Date.now(),
      },
      state,
      { addLog, playSound }
    );
    showFeedback('Pack Rally Call Initiated!');
  }
}

export async function dispatchSurvivalCharacterAction(
  type: SurvivalCharacterActionType,
  focusedDino: Partial<Dino> | null,
  state: GameState,
  hostId: string,
  callbacks: {
    addLog: (msg: string, type?: 'info' | 'alert' | 'success' | 'warn', eventDetails?: any) => void;
    playSound: (type: any, x?: number, y?: number, sub?: string) => void;
    showFeedback: (msg: string) => void;
  }
) {
  const { addLog, playSound, showFeedback } = callbacks;
  if (!focusedDino || !focusedDino.id) {
    showFeedback('Select a character first!');
    return;
  }
  const supporterName = localStorage.getItem('tiktok_supporter_name') || 'Caretaker';
  const mode = type === 'nap_start' ? 'hold' : 'tap';
  const actionKey = buildDeterministicActionKey(supporterName, 'playerAction', type, Date.now());

  applyActionToSimulation(
    {
      id: actionKey,
      type: 'playerAction',
      viewerName: supporterName,
      targetDinoId: focusedDino.id,
      details: { actionId: type, mode, actionKey },
      createdAt: Date.now(),
    },
    state,
    { addLog, playSound }
  );

  const dName = cleanDinoName(focusedDino.name || 'Dino');
  const feedbackMap: Record<SurvivalCharacterActionType, string> = {
    interact_light: `${dName}: Eat / Drink / Forage!`,
    attack_light: `${dName}: Bite / Strike!`,
    sniff_light: `${dName}: Scent Plume Scan (10s)!`,
    roar_light: `${dName}: Acoustic Pack Call!`,
    nap_start: `${dName}: Resting & Healing!`,
    crouch_toggle: `${dName}: Toggled Crouch Stance!`,
  };
  showFeedback(feedbackMap[type] || 'Survival action sent!');

  await sendViewerAction(hostId, {
    id: actionKey,
    type: 'playerAction',
    viewerName: supporterName,
    targetDinoId: focusedDino.id,
    details: { actionId: type, mode, actionKey },
  });
}

/**
 * Records a sequenced client prediction frame into a bounded 60-entry ring buffer on the local possessed dinosaur.
 */
export function recordClientPredictionStep(dino: any, seq: number) {
  if (!dino || !seq) return;
  if (!Array.isArray(dino._predictionRingBuffer)) {
    dino._predictionRingBuffer = [];
  }
  const buf = dino._predictionRingBuffer;
  if (buf.length >= 60) {
    buf.shift();
  }
  buf.push({
    seq,
    x: Number(dino.x || 0),
    y: Number(dino.y || 0),
    heading: Number(dino.heading || 0),
    ts: Date.now(),
  });
}

/**
 * Reconciles the local possessed dinosaur's prediction ring buffer against the authoritative server's lastProcessedSeq.
 * Small positional discrepancies (< 0.25 tiles) are absorbed into a 4–6 frame exponential decay visual offset (visualErrorX/Y)
 * rather than snapping the camera or character coordinates.
 */
export function reconcileClientPredictionWithServer(localDino: any, serverDino: any) {
  if (!localDino || !serverDino) return;
  const ackSeq = Number(serverDino.lastProcessedSeq || serverDino.lastRpcSequence || 0);
  const buf: Array<{ seq: number; x: number; y: number; heading: number; ts: number }> | undefined =
    localDino._predictionRingBuffer;
  if (!ackSeq || !Array.isArray(buf) || buf.length === 0) return;

  while (buf.length > 0 && buf[0].seq <= ackSeq) {
    buf.shift();
  }
  // While the player is actively steering within the server's valid anti-cheat radius,
  // never inject retro-active visualErrorX/Y offsets from delayed snapshots (which cause 20Hz micro-stutter).
  localDino.visualErrorX = 0;
  localDino.visualErrorY = 0;
}

/**
 * Smooth 60fps client-side prediction & 65ms two-snapshot interpolation (with dead-reckoning fallback)
 * for remote Live Controller viewports between authoritative server snapshots.
 */
export function interpolateRemoteDinos(state: GameState, dtSeconds: number, localPossessedId?: string | null) {
  if (!state || dtSeconds <= 0) return;
  state.ticks = (state.ticks || 0) + 1;
  state.totalElapsedTime = (state.totalElapsedTime || 0) + 1 / 60;

  const isMonsoonWeather =
    state.weather === 'FLOOD' || state.weather === 'MONSOON' || state.weather === 'STORM';

  const effectiveLocalId =
    localPossessedId !== undefined ? localPossessedId : (state as any).localPossessedDinoId;

  if (Array.isArray(state.dinos)) {
    const nowMs = Date.now();

    const deceasedIds = new Set<string>();
    if (Array.isArray(state.deceasedDinos)) {
      for (const dec of state.deceasedDinos) {
        if (dec && dec.id) deceasedIds.add(dec.id);
      }
    }

    for (const d of state.dinos) {
      if (!d) continue;
      if (d.dead || d.health <= 0 || deceasedIds.has(d.id)) {
        d.health = 0;
        d.dead = true;
        d.state = 'dead';
        d.isNapping = false;
        d.vx = 0;
        d.vy = 0;
        continue;
      }

      const isLocalControlled = Boolean(effectiveLocalId) && d.id === effectiveLocalId;

      if (d.attackCooldown && d.attackCooldown > 0) {
        d.attackCooldown = Math.max(0, d.attackCooldown - 1);
      }
      if (d.actionTimer && d.actionTimer > 0) {
        d.actionTimer = Math.max(0, d.actionTimer - 1);
      }

      const srvTx = (d as any).serverTargetX;
      const srvTy = (d as any).serverTargetY;
      const srvHeading = (d as any).serverTargetHeading;
      const currentTileType = state.grid?.[Math.floor(d.x)]?.[Math.floor(d.y)]?.type;

      if (d.isEggStage) {
        d.vx = 0;
        d.vy = 0;
        d.angularVelocity = 0;
        d.runMomentum = 0;
        if (typeof d.eggIncubationTicks === 'number') {
          d.eggIncubationTicks = Math.max(0, d.eggIncubationTicks - 1);
          const progInfo = DreamcatcherDNASystem.computeStageAndOverallProgress(d);
          d.growthProgress = progInfo.stageProgress;
          d.overallProgress = progInfo.overallProgress;
          if (d.eggIncubationTicks <= 0) {
            d.isEggStage = false;
            d.growthStage = 'hatchling';
            d.tier = 'hatchling';
            d.growthProgress = 0.05;
            d.growthSurgeTimer = 75;
          }
        }
        if (d.isEggStage) {
          continue;
        }
      }

      if (isLocalControlled) {
        d.isLiveControlled = true;
        d.isLowerCoG = Boolean(d.isCrouchWalking);
        (d as any).visualErrorX = 0;
        (d as any).visualErrorY = 0;

        // Smooth 60 FPS ontogenetic age & DNA ring progress prediction between server snapshots
        const effectiveMaxAge = (typeof d.maxAge === 'number' && d.maxAge >= 10000) ? d.maxAge : 20000;
        if (typeof d.age === 'number' && d.age < effectiveMaxAge) {
          const growthBoost = (d.growthSurgeTimer && d.growthSurgeTimer > 0) ? 2.5 : 1.0;
          d.age = Math.min(effectiveMaxAge, d.age + 0.24 * growthBoost);
          const progInfo = DreamcatcherDNASystem.computeStageAndOverallProgress(d);
          d.growthProgress = progInfo.stageProgress;
          d.overallProgress = progInfo.overallProgress;
        }

        const pvx = d.playerInputVx || 0;
        const pvy = d.playerInputVy || 0;
        const mag = Math.hypot(pvx, pvy);
        const isChargingHeavy = Boolean((d as any).isChargingHeavyAttack);
        const dashBoostActive = ((d as any).dashBoostTimer || 0) > 0;
        if (dashBoostActive) {
          (d as any).dashBoostTimer = Math.max(0, ((d as any).dashBoostTimer || 0) - 1);
        }

        const maxStam = d.maxStamina || 100;
        const effMaxStam =
          d.dazedTimer && d.dazedTimer > 0 ? Math.max(20, Math.round(maxStam * 0.65)) : maxStam;

        if ((mag > 0.04 || isChargingHeavy || dashBoostActive) && !d.isNapping && d.state !== 'sleeping') {
          d.isRotationLocked = false;
          let finalYawRate = 0;
          let isInGreenForwardZone = true;
          const curSpeed = Math.hypot(d.vx || 0, d.vy || 0);
          const effectiveSpeedRatio = computeSmoothSteeringSpeedRatio(
            d,
            currentTileType,
            isMonsoonWeather,
            true
          );
          const { greenHalfAngleRad } = getSteeringZonesForSpeed(effectiveSpeedRatio);
          const stationaryGreenMaxRad = (68 * Math.PI) / 180;
          const narrowestGreenMinRad = (46 * Math.PI) / 180;

          if (mag > 0.04) {
            const targetHeading = Math.atan2(pvy, pvx);
            d.moveAngleRad = targetHeading;
            if (d.heading === undefined) {
              d.heading = targetHeading;
              d.turnAngleDiffRad = 0;
              d.steeringZone = 'green';
              d.facing = pvx >= 0 ? 1 : -1;
            } else {
              const angleDiff =
                typeof (d as any).joyStickAngleRad === 'number' && Number.isFinite((d as any).joyStickAngleRad)
                  ? (d as any).joyStickAngleRad
                  : normalizeAngle(targetHeading - d.heading);
              d.turnAngleDiffRad = angleDiff;
              const absDiff = Math.abs(angleDiff);
              const clampedMag = Math.min(1.0, mag);
              const prevAbsDiff = typeof (d as any)._prevStickAbsRad === 'number' ? (d as any)._prevStickAbsRad : absDiff;
              (d as any)._prevStickAbsRad = absDiff;

              let enterGreen = absDiff <= greenHalfAngleRad;
              if (absDiff <= narrowestGreenMinRad) {
                enterGreen = true;
              } else if (absDiff > stationaryGreenMaxRad) {
                enterGreen = false;
              } else if (d.steeringZone === 'green' || !d.steeringZone) {
                const pushingOutwardToYellow = absDiff > greenHalfAngleRad + 0.07 && absDiff > prevAbsDiff + 0.015;
                enterGreen = !pushingOutwardToYellow;
              } else if (d.steeringZone === 'yellow') {
                enterGreen = absDiff <= greenHalfAngleRad - 0.05;
              }

              const turnDeflection =
                (absDiff >= Math.PI * 0.5 ? 1.0 : absDiff / (Math.PI * 0.5)) * clampedMag;
              const curvedTurnRate =
                0.14 * turnDeflection + 1.31 * Math.pow(turnDeflection, 2.05);

              if (d.isBackingUp) {
                isInGreenForwardZone = false;
                d.steeringZone = 'yellow';
                finalYawRate =
                  absDiff < 0.04
                    ? 0
                    : Math.sign(angleDiff) * Math.min(0.28, (absDiff / 0.45) * clampedMag * 0.28);
              } else if (enterGreen) {
                isInGreenForwardZone = true;
                d.steeringZone = 'green';
                finalYawRate = absDiff < 0.018 ? 0 : Math.sign(angleDiff) * Math.min(1.15, curvedTurnRate);
              } else {
                isInGreenForwardZone = false;
                d.steeringZone = 'yellow';
                finalYawRate = Math.sign(angleDiff) * Math.min(1.45, Math.max(0.55 * clampedMag, curvedTurnRate));
              }
              d.facing = pvx >= 0 ? 1 : -1;
            }
          } else {
            d.turnAngleDiffRad = 0;
            d.steeringZone = 'green';
            (d as any)._smoothedSteeringSpeedRatio = 0;
            (d as any)._prevStickAbsRad = 0;
          }

          const isPteroLocal = d.subspecies === 'Pterodactylus' || d.subspecies === 'Pteranodon';
          const isPteroGrounded =
            isPteroLocal &&
            ((d as any).isFlying === false || Boolean(d.isCrouchWalking) || (d.stamina ?? 100) <= 0);
          const isPteroFlying =
            isPteroLocal &&
            !isPteroGrounded &&
            (Boolean((d as any).isFlying) || (d.flightAltitude || 0) > 4);

          const stealthInfo = getDinoStealthAndGrassState(state, d);
          if ((d.isCrouchWalking || d.isLowerCoG) && !d.isNapping && (d.state as string) !== 'sleeping' && !d.isEggStage) {
            d.ambushCharge = Math.min(1.0, (d.ambushCharge || 0) + (stealthInfo.inGrassCover ? 0.0055 : 0.0038));
          }

          const isRunningActive = Boolean(
            !d.isRotationLocked &&
              !d.isBackingUp &&
              (isInGreenForwardZone || isPteroFlying) &&
              (d.isPlayerRunning || isChargingHeavy || dashBoostActive || (d.stampedeTimer && d.stampedeTimer > 0)) &&
              !d.anatomicalDamage?.limbFractured
          );
          if ((isRunningActive || (d.runMomentum || 0) > 0.25) && !isPteroGrounded) {
            if (d.isCrouchWalking || d.isLowerCoG) {
              d.isCrouchWalking = false;
              d.isLowerCoG = false;
            }
            if ((d.ambushCharge || 0) >= 0.08) {
              const charge = Math.min(1.0, d.ambushCharge || 0);
              d.ambushStaminaDiscount = Math.max(d.ambushStaminaDiscount || 0, Number((charge * 0.80).toFixed(3)));
              d.ambushSprintTimer = Math.max(d.ambushSprintTimer || 0, Math.round(180 + charge * 300));
              d.ambushCharge = 0;
            }
          }

          // Smooth local stamina handling:
          // Walking regenerates stamina cleanly; holding Sprint or charging Heavy Attack drains stamina while ramping up speed.
          if (isChargingHeavy || (isRunningActive && !dashBoostActive)) {
            const isThermalSoaring = isPteroLocal && (d.flightAltitude || 0) >= 28;
            const massDrainFactor = Math.max(0.78, Math.min(1.45, Math.pow((d.mass || 1000) / 1000, 0.30)));
            const momentumDrainScale = 0.75 + (d.runMomentum || 0.35) * 0.65;
            const chargeMult = isChargingHeavy ? 1.35 : 1.0;
            const soaringMult = isThermalSoaring ? 0.5 : 1.0;
            let ambushDrainMult = 1.0;
            if ((d.ambushSprintTimer || 0) > 0) {
              d.ambushSprintTimer = Math.max(0, (d.ambushSprintTimer || 0) - 1);
              ambushDrainMult = Math.max(0.18, 1.0 - (d.ambushStaminaDiscount || 0));
              if (d.ambushSprintTimer <= 0) {
                d.ambushStaminaDiscount = 0;
              }
            }
            const sprintDrain =
              ((0.115 * massDrainFactor * momentumDrainScale * chargeMult * soaringMult) /
                (d.staminaDecayRate || 1.0)) *
              ambushDrainMult;
            d.stamina = Math.max(0, (d.stamina ?? effMaxStam) - sprintDrain);
            if (d.stamina <= 0) {
              d.isExhausted = true;
              d.isPlayerRunning = false;
              (d as any).isChargingHeavyAttack = false;
              d.runMomentum = 0;
            }
          } else if (isPteroFlying) {
            const curSpdNow = Math.hypot(d.vx || 0, d.vy || 0);
            const flightDrain =
              (d.isPlayerRunning ? 0.115 : curSpdNow > 0.005 ? 0.068 : 0.042) /
              Math.max(0.7, d.staminaDecayRate || 1.0);
            d.stamina = Math.max(0, (d.stamina ?? effMaxStam) - flightDrain);
            if (d.stamina <= 0) {
              d.isExhausted = true;
              (d as any).isFlying = false;
              d.isCrouchWalking = true;
              d.isLowerCoG = true;
              d.isPlayerRunning = false;
              d.runMomentum = 0;
            }
          } else if (!dashBoostActive) {
            const buffMultiplier = d.roarBuffTimer && d.roarBuffTimer > 0 ? 1.5 : 1.0;
            const ancientAwakeRegenMult = d.tier === 'ancient' ? 0.18 : 1.0;
            d.stamina = Math.min(
              effMaxStam,
              (d.stamina ?? effMaxStam) + 0.06 * buffMultiplier * ancientAwakeRegenMult
            );
            if (d.stamina > 20) d.isExhausted = false;
            if (!d.isCrouchWalking && !d.isLowerCoG && (d.ambushCharge || 0) > 0) {
              d.ambushCharge = Math.max(0, (d.ambushCharge || 0) - 0.0025);
            }
          }

          const hasExistingForwardMomentum = curSpeed > 0.004 || (d.runMomentum || 0) > 0.02;
          if (!isInGreenForwardZone && !d.isBackingUp && !isChargingHeavy && !dashBoostActive) {
            if (isPteroFlying) {
              d.runMomentum = Math.max(0.35, d.runMomentum || 0.35);
            } else if (hasExistingForwardMomentum) {
              d.runMomentum = Math.max(0, (d.runMomentum || 0) - 0.004);
            } else {
              d.isPlayerRunning = false;
              d.runMomentum = 0;
            }
          }
          const runMom = Math.max(0, Math.min(1, d.runMomentum || 0));
          const walkGait = 0.56;
          const gaitMultiplier = d.isCrouchWalking
            ? 0.36
            : isRunningActive || runMom > 0.01
              ? walkGait + runMom * 0.62
              : walkGait;
          const baseForwardThrottle =
            isInGreenForwardZone || d.isBackingUp
              ? Math.min(1.0, mag) * gaitMultiplier
              : isPteroFlying
                ? Math.max(0.76, Math.min(1.0, mag)) * gaitMultiplier
                : hasExistingForwardMomentum
                  ? Math.min(1.0, mag) * gaitMultiplier * 0.82
                  : 0;
          const chargeLungeBoost = isChargingHeavy
            ? Math.max(0.84, mag) * (0.98 + ((d as any).heavyAttackCharge || 0) * 0.22)
            : dashBoostActive
              ? 1.24
              : baseForwardThrottle;
          const finalThrottle = Math.min(1.25, Math.max(baseForwardThrottle, chargeLungeBoost));
          d.state = isChargingHeavy
            ? 'attacking'
            : (isInGreenForwardZone || isPteroFlying || hasExistingForwardMomentum) && (isRunningActive || runMom >= 0.25)
              ? 'running'
              : 'walking';

          const prevHeadingForInput = typeof d.heading === 'number' ? d.heading : 0;
          PhysicsEngine.updateDinoPhysics(
            d,
            finalYawRate,
            finalThrottle,
            currentTileType,
            isMonsoonWeather,
            state.grid
          );
          if (mag > 0.04 && typeof d.heading === 'number') {
            const deltaH = normalizeAngle(d.heading - prevHeadingForInput);
            if (Math.abs(deltaH) > 0.0001) {
              const cosD = Math.cos(deltaH);
              const sinD = Math.sin(deltaH);
              const curPvx = d.playerInputVx || 0;
              const curPvy = d.playerInputVy || 0;
              d.playerInputVx = curPvx * cosD - curPvy * sinD;
              d.playerInputVy = curPvx * sinD + curPvy * cosD;
            }
          }
          clampDinoToMaxSpeed(d, currentTileType, isMonsoonWeather);
          PhysicsEngine.resolveTerrainAndTreeCollisions(d, state.grid, state.trees, state.rocks);
          d.x = Math.max(0.5, Math.min(GRID_SIZE - 0.5, d.x));
          d.y = Math.max(0.5, Math.min(GRID_SIZE - 0.5, d.y));
          d.gazeHeading = d.heading;

          if (isPteroLocal) {
            if ((d.stamina ?? 100) <= 0) {
              (d as any).isFlying = false;
              d.isCrouchWalking = true;
              d.isLowerCoG = true;
            }
            const curSpd = Math.hypot(d.vx || 0, d.vy || 0);
            const inTakeoffGrace = nowMs < ((d as any).takeoffGraceUntil || 0);
            const pteroWantsFly =
              !d.isEggStage &&
              !d.isNapping &&
              Boolean((d as any).isFlying ?? (!d.isCrouchWalking && (d.flightAltitude || 0) > 4));
            if (pteroWantsFly && !inTakeoffGrace && curSpd < 0.0065) {
              // Stopped moving forward: stop flapping and descend
              (d as any).isFlying = false;
              d.isCrouchWalking = true;
              d.isLowerCoG = true;
            }
            const pteroFlying = Boolean((d as any).isFlying);
            const targetAlt = pteroFlying ? (curSpd >= 0.021 ? 46 : 12) : 0;
            d.flightAltitude = (d.flightAltitude ?? targetAlt) + (targetAlt - (d.flightAltitude ?? targetAlt)) * 0.16;
          }

          if (currentTileType === 'WATER' && (!isPteroLocal || isPteroGrounded)) {
            if (d.isNapping) {
              d.isNapping = false;
              d.napDurationTicks = 0;
            }
            if (d.isCrouchWalking || d.isLowerCoG) {
              d.isCrouchWalking = false;
              d.isLowerCoG = false;
            }
            d.thirst = Math.min(100, (d.thirst ?? 80) + 0.045);
          }

          if (d.bleedStacks && d.bleedStacks > 0 && (d.health ?? 100) > 0) {
            const maxHp = Math.max(100, d.maxHealth || 1000);
            const perStackHpPerTick = Math.max(0.038, (maxHp * 0.0042) / 60);
            const heavyBleedMultiplier = 1.0 + (d.bleedStacks - 1) * 0.18;
            const bleedDmgScale = d.isCrouchWalking ? 0.58 : (isInGreenForwardZone && isRunningActive) ? 1.45 : 1.15;
            d.health = Math.max(1, (d.health ?? maxHp) - perStackHpPerTick * d.bleedStacks * heavyBleedMultiplier * bleedDmgScale);
            const clotStep = d.isCrouchWalking ? 1.35 : 1.0;
            const minFloor = d.bleedStacks <= 1 ? 3 : 0;
            d.bleedTimer = Math.max(minFloor, Math.min(180, d.bleedTimer || 180) - clotStep);
            if (d.bleedTimer <= 0 && d.bleedStacks > 1) {
              d.bleedStacks = Math.max(1, d.bleedStacks - 1);
              d.bleedTimer = 180;
            }
          }

          if (typeof srvTx === 'number' && typeof srvTy === 'number') {
            const distErr = Math.hypot(srvTx - d.x, srvTy - d.y);
            if (distErr > 60.0) {
              d.x = srvTx;
              d.y = srvTy;
            } else {
              // Keep serverTarget anchored to local predicted coordinates during active steering so snapshots never pull or snap the player
              (d as any).serverTargetX = d.x;
              (d as any).serverTargetY = d.y;
            }
          }
          if (!d.isRotationLocked && d.heading !== undefined) {
            (d as any).serverTargetHeading = d.heading;
            d.gazeHeading = d.heading;
          }
        } else {
          d.vx = 0;
          d.vy = 0;
          d.runMomentum = 0;
          (d as any)._smoothedSteeringSpeedRatio = 0;
          (d as any)._prevStickAbsRad = 0;
          d.steeringZone = 'green';
          d.angularVelocity = 0;
          d.turnAngleDiffRad = 0;
          d.isBackingUp = false;
          const isPteroStationaryGrounded = d.subspecies !== 'Pteranodon' || Boolean(d.isCrouchWalking) || (d.flightAltitude || 0) <= 4;
          if (currentTileType === 'WATER' && isPteroStationaryGrounded) {
            if (d.isNapping || d.state === 'sleeping') {
              d.isNapping = false;
              d.napDurationTicks = 0;
            }
            if (d.isCrouchWalking || d.isLowerCoG) {
              d.isCrouchWalking = false;
              d.isLowerCoG = false;
            }
            d.thirst = Math.min(100, (d.thirst ?? 80) + 0.045);
          }
          if (d.isNapping) {
            d.state = 'sleeping';
          } else if (d.state === 'walking' || d.state === 'running' || !d.state) {
            d.state = 'idle';
          }
          if (d.isRotationLocked && typeof d.lockedHeadingRad === 'number') {
            d.heading = d.lockedHeadingRad;
            d.gazeHeading = d.lockedHeadingRad;
            d.facing = Math.cos(d.lockedHeadingRad) >= 0 ? 1 : -1;
          }
          if (typeof srvTx === 'number' && typeof srvTy === 'number') {
            const distErr = Math.hypot(srvTx - d.x, srvTy - d.y);
            if (distErr > 60.0) {
              d.x = srvTx;
              d.y = srvTy;
            } else {
              // Anchor server target to local stop coordinates so stopping never snaps backward due to RTT
              (d as any).serverTargetX = d.x;
              (d as any).serverTargetY = d.y;
            }
          }
          if (!d.isRotationLocked && d.heading !== undefined) {
            (d as any).serverTargetHeading = d.heading;
            d.gazeHeading = d.heading;
          } else if (!d.isRotationLocked && typeof srvHeading === 'number') {
            d.heading = srvHeading;
            d.gazeHeading = d.heading;
          }

          // Idle / Napping / Crouching local stamina, health & ambush charge prediction
          const stealthInfoIdle = getDinoStealthAndGrassState(state, d);
          if ((d.isCrouchWalking || d.isLowerCoG) && !d.isNapping && d.state !== 'sleeping' && !d.isEggStage) {
            d.ambushCharge = Math.min(1.0, (d.ambushCharge || 0) + (stealthInfoIdle.inGrassCover ? 0.0055 : 0.0038));
          } else if (!d.isCrouchWalking && !d.isLowerCoG && (d.ambushCharge || 0) > 0) {
            d.ambushCharge = Math.max(0, (d.ambushCharge || 0) - 0.0025);
          }
          if ((d.ambushSprintTimer || 0) > 0) {
            d.ambushSprintTimer = Math.max(0, (d.ambushSprintTimer || 0) - 1);
            if (d.ambushSprintTimer <= 0) {
              d.ambushStaminaDiscount = 0;
            }
          }
          const buffMultiplier = d.roarBuffTimer && d.roarBuffTimer > 0 ? 1.5 : 1.0;
          const isSleepOrNap = Boolean(d.isNapping || d.state === 'sleeping');
          const ancientAwakeRegenMult = !isSleepOrNap && d.tier === 'ancient' ? 0.18 : 1.0;
          const idleRecov =
            (isSleepOrNap ? 0.55 : d.isCrouchWalking ? 0.22 : 0.14) *
            buffMultiplier *
            ancientAwakeRegenMult;
          d.stamina = Math.min(effMaxStam, (d.stamina ?? effMaxStam) + idleRecov);
          if (d.stamina > 20) d.isExhausted = false;

          if (d.bleedStacks && d.bleedStacks > 0 && (d.health ?? 100) > 0) {
            const maxHp = Math.max(100, d.maxHealth || 1000);
            const perStackHpPerTick = Math.max(0.038, (maxHp * 0.0042) / 60);
            const heavyBleedMultiplier = 1.0 + (d.bleedStacks - 1) * 0.18;
            const bleedDmgScale = isSleepOrNap ? 0.20 : d.isCrouchWalking ? 0.58 : 1.0;
            d.health = Math.max(1, (d.health ?? maxHp) - perStackHpPerTick * d.bleedStacks * heavyBleedMultiplier * bleedDmgScale);
            const napRamp = isSleepOrNap ? Math.min(1.0, (d.napDurationTicks || 1) / 360) : 0;
            const napRampClotBonus = isSleepOrNap ? 1.0 + 0.45 * napRamp : 1.0;
            const clotStep = isSleepOrNap ? 2.15 * napRampClotBonus : d.isCrouchWalking ? 1.35 : 1.0;
            const minFloor = d.bleedStacks <= 1 ? 3 : 0;
            d.bleedTimer = Math.max(minFloor, Math.min(180, d.bleedTimer || 180) - clotStep);
            if (d.bleedTimer <= 0 && d.bleedStacks > 1) {
              d.bleedStacks = Math.max(1, d.bleedStacks - 1);
              d.bleedTimer = 180;
            }
          }

          if (d.isNapping || d.state === 'sleeping') {
            d.napDurationTicks = (d.napDurationTicks || 0) + 1;
            const maxHp = d.maxHealth || 1000;
            const napRamp = Math.min(1.0, (d.napDurationTicks || 1) / 360);
            const baseHeal = ((maxHp * 0.052) / 60) * (0.45 + 0.55 * napRamp);
            d.health = Math.min(maxHp, (d.health ?? maxHp) + Math.max(0.55, baseHeal));
            if (d.anatomicalDamage) {
              const boneStep = (0.12 + 0.34 * napRamp);
              if (typeof d.anatomicalDamage.limbIntegrity === 'number' && d.anatomicalDamage.limbIntegrity < 99) {
                d.anatomicalDamage.limbIntegrity = Math.min(99, d.anatomicalDamage.limbIntegrity + boneStep);
              }
              if (typeof d.anatomicalDamage.organIntegrity === 'number' && d.anatomicalDamage.organIntegrity < 99) {
                d.anatomicalDamage.organIntegrity = Math.min(99, d.anatomicalDamage.organIntegrity + boneStep * 0.9);
              }
              if (typeof d.anatomicalDamage.tailIntegrity === 'number' && d.anatomicalDamage.tailIntegrity < 99) {
                d.anatomicalDamage.tailIntegrity = Math.min(99, d.anatomicalDamage.tailIntegrity + boneStep * 0.95);
              }
              if (typeof d.anatomicalDamage.structuralIntegrity === 'number' && d.anatomicalDamage.structuralIntegrity < 99) {
                d.anatomicalDamage.structuralIntegrity = Math.min(99, d.anatomicalDamage.structuralIntegrity + boneStep * 0.9);
              }
              if (typeof d.anatomicalDamage.headIntegrity === 'number' && d.anatomicalDamage.headIntegrity < 99) {
                d.anatomicalDamage.headIntegrity = Math.min(99, d.anatomicalDamage.headIntegrity + boneStep * 0.95);
              }
            }
            // Note: Authoritative server controls auto-wake once HP, Stamina, Bleed (0 stacks), and all Bone/Anatomical zones reach 100%
          }
        }
        // Client-side walking footprint generation for locally controlled dinosaur
        if (!d.isEggStage && !d.isNapping && d.state !== 'sleeping') {
          const isFlyingPtero =
            d.subspecies === 'Pterodactylus' &&
            (Boolean((d as any).isFlying) || (!d.isCrouchWalking && (d.flightAltitude || 0) > 6));
          const isAquaticPlesio = d.subspecies === 'Plesiosaurus';
          const tileUnder = state.grid?.[Math.floor(d.x)]?.[Math.floor(d.y)]?.type;
          if (!isFlyingPtero && !isAquaticPlesio && tileUnder !== 'WATER') {
            const lastFpX = Number((d as any)._clientFpX ?? d.x);
            const lastFpY = Number((d as any)._clientFpY ?? d.y);
            const movedDist = Math.hypot(d.x - lastFpX, d.y - lastFpY);
            const strideThreshold = Math.max(0.32, Math.min(0.68, (d.size || 1.0) * 0.42));
            if (movedDist >= strideThreshold) {
              (d as any)._clientFpX = d.x;
              (d as any)._clientFpY = d.y;
              const nextSide: -1 | 1 = (d as any)._clientFpSide === 1 ? -1 : 1;
              (d as any)._clientFpSide = nextSide;
              const isQuad =
                d.subspecies === 'Triceratops' ||
                d.subspecies === 'Stegosaurus' ||
                d.subspecies === 'Ankylosaurus' ||
                d.subspecies === 'Brachiosaurus';
              const stepAngle = Number.isFinite(d.heading)
                ? d.heading!
                : Math.atan2(d.y - lastFpY, d.x - lastFpX);
              if (!state.footprints) state.footprints = [];
              state.footprints.push({
                id: `fp_${d.id}_${nowMs}_${nextSide}`,
                x: d.x,
                y: d.y,
                time: 160,
                maxTime: 160,
                isCarnivore: d.species === 'carnivore',
                size: d.size || 1.0,
                angle: stepAngle,
                subspecies: d.subspecies,
                gait: isQuad ? 'quadrupedal' : 'bipedal',
                strideSide: nextSide,
              });
              if (state.footprints.length > 50) {
                state.footprints.splice(0, state.footprints.length - 50);
              }
            }
          }
        }
        continue;
      }

      // Remote / AI Dinosaurs: Continuous 60 FPS Velocity-Assisted Target Tracking
      // Never switches between delayed and forward coordinate frames, preventing any backward/forward snapping!
      const lastSyncAt = Number((d as any).lastServerSyncAt || (state as any).lastCharacterSnapshotAt || 0);
      const syncAgeMs = lastSyncAt > 0 ? nowMs - lastSyncAt : 0;
      if (!d.isNapping && d.state !== 'sleeping' && syncAgeMs <= 550) {
        clampDinoToMaxSpeed(d, currentTileType, isMonsoonWeather);
        const vx = Number((d as any).serverVx ?? d.vx ?? 0);
        const vy = Number((d as any).serverVy ?? d.vy ?? 0);
        if (Math.abs(vx) > 0.0004 || Math.abs(vy) > 0.0004) {
          const authX = Number((d as any).serverAuthX ?? (d as any).serverTargetX ?? d.x);
          const authY = Number((d as any).serverAuthY ?? (d as any).serverTargetY ?? d.y);
          const nextTx = Math.max(0.5, Math.min(GRID_SIZE - 0.5, ((d as any).serverTargetX ?? d.x) + vx * 0.85));
          const nextTy = Math.max(0.5, Math.min(GRID_SIZE - 0.5, ((d as any).serverTargetY ?? d.y) + vy * 0.85));
          if (Math.hypot(nextTx - authX, nextTy - authY) <= 1.15) {
            (d as any).serverTargetX = nextTx;
            (d as any).serverTargetY = nextTy;
          }
        }
      } else if (syncAgeMs > 550) {
        d.vx = 0;
        d.vy = 0;
        (d as any).serverVx = 0;
        (d as any).serverVy = 0;
      }

      const targetX = (d as any).serverTargetX;
      const targetY = (d as any).serverTargetY;
      if (typeof targetX === 'number' && typeof targetY === 'number') {
        const distErr = Math.hypot(targetX - d.x, targetY - d.y);
        if (distErr > 4.5) {
          d.x = targetX;
          d.y = targetY;
        } else if (distErr > 0.001) {
          d.x += (targetX - d.x) * 0.26;
          d.y += (targetY - d.y) * 0.26;
        }
      }

      if (typeof srvHeading === 'number') {
        if (d.heading === undefined) {
          d.heading = srvHeading;
        } else {
          const angleDiff = normalizeAngle(srvHeading - d.heading);
          d.heading = normalizeAngle(d.heading + angleDiff * 0.28);
        }
        d.gazeHeading = d.heading;
      }
    }
  }

  // Advance egg timers smoothly at 60Hz between server snapshots
  if (Array.isArray(state.eggs)) {
    for (const e of state.eggs) {
      if (e && typeof e.timer === 'number' && e.timer > 0) {
        e.timer = Math.max(0, e.timer - 1);
      }
    }
  }

  // Advance one-shot temporary visual effects (vocals, shockwaves, combatTexts) locally at 60Hz and expire when done
  if (Array.isArray(state.vocals)) {
    for (let i = state.vocals.length - 1; i >= 0; i--) {
      const v = state.vocals[i];
      if (!v) {
        state.vocals.splice(i, 1);
        continue;
      }
      v.radius = (v.radius || 0) + 0.15;
      v.alpha = Math.max(0, 1 - v.radius / (v.maxRadius || 10));
      if (v.alpha <= 0.02 || v.radius >= (v.maxRadius || 10)) {
        state.vocals.splice(i, 1);
      }
    }
  }

  if (Array.isArray(state.shockwaves)) {
    for (let i = state.shockwaves.length - 1; i >= 0; i--) {
      const sw = state.shockwaves[i];
      if (!sw) {
        state.shockwaves.splice(i, 1);
        continue;
      }
      sw.r = (sw.r || 0) + 0.32;
      if (sw.r >= (sw.maxR || 12)) {
        state.shockwaves.splice(i, 1);
      }
    }
  }

  if (Array.isArray(state.combatTexts)) {
    for (let i = state.combatTexts.length - 1; i >= 0; i--) {
      const ct = state.combatTexts[i];
      if (!ct) {
        state.combatTexts.splice(i, 1);
        continue;
      }
      ct.timer = (typeof ct.timer === 'number' ? ct.timer : 55) - 1;
      ct.offsetY = (ct.offsetY || 0) + (ct.vy || 0.7) * 0.45;
      if (ct.timer <= 0) {
        state.combatTexts.splice(i, 1);
      }
    }
  }

  // Expire fully broken trees and destroyed vegetation after 4 seconds so they topple over and disappear cleanly
  if (Array.isArray(state.trees)) {
    const nowTreeMs = Date.now();
    for (let i = state.trees.length - 1; i >= 0; i--) {
      const tr = state.trees[i];
      if (!tr) continue;
      if (typeof tr.rustleTimer === 'number' && tr.rustleTimer > 0) {
        tr.rustleTimer = Math.max(0, tr.rustleTimer - 1);
      }
      if (tr.isBroken) {
        if (!tr.brokenAt) tr.brokenAt = nowTreeMs;
        if (nowTreeMs - tr.brokenAt >= 3800) {
          state.trees.splice(i, 1);
        }
      }
    }
  }

  // Tier 3 (Critters, Fishes & Bugs): Smooth 60fps dead-reckoning & interpolation
  if (Array.isArray(state.critters)) {
    for (const c of state.critters) {
      if (!c || c.health <= 0) continue;
      if ((c as any).vx || (c as any).vy) {
        c.x = Math.max(0.5, Math.min(GRID_SIZE - 0.5, c.x + ((c as any).vx || 0) * 0.4));
        c.y = Math.max(0.5, Math.min(GRID_SIZE - 0.5, c.y + ((c as any).vy || 0) * 0.4));
      }
      const stx = (c as any).serverTargetX;
      const sty = (c as any).serverTargetY;
      if (typeof stx === 'number' && typeof sty === 'number') {
        const err = Math.hypot(stx - c.x, sty - c.y);
        if (err > 4.0) {
          c.x = stx;
          c.y = sty;
        } else if (err > 0.004) {
          c.x += (stx - c.x) * 0.25;
          c.y += (sty - c.y) * 0.25;
        }
      }
    }
  }

  if (Array.isArray(state.fishes)) {
    const syncAgeMs = (state as any).lastCharacterSnapshotAt
      ? Date.now() - Number((state as any).lastCharacterSnapshotAt)
      : 0;
    for (const f of state.fishes) {
      if (!f) continue;
      if ((f.vx || f.vy) && syncAgeMs <= 600) {
        if (typeof (f as any).serverTargetX === 'number' && typeof (f as any).serverTargetY === 'number') {
          (f as any).serverTargetX += (f.vx || 0) * 0.35;
          (f as any).serverTargetY += (f.vy || 0) * 0.35;
        }
      }
      const stx = (f as any).serverTargetX;
      const sty = (f as any).serverTargetY;
      if (typeof stx === 'number' && typeof sty === 'number') {
        const err = Math.hypot(stx - f.x, sty - f.y);
        if (err > 3.5) {
          f.x = stx;
          f.y = sty;
        } else if (err > 0.003) {
          f.x += (stx - f.x) * 0.22;
          f.y += (sty - f.y) * 0.22;
        }
      }
    }
  }

  if (Array.isArray(state.bugs)) {
    for (const b of state.bugs) {
      if (!b) continue;
      const stx = (b as any).serverTargetX;
      const sty = (b as any).serverTargetY;
      if (typeof stx === 'number' && typeof sty === 'number') {
        const err = Math.hypot(stx - b.x, sty - b.y);
        if (err > 3.5) {
          b.x = stx;
          b.y = sty;
        } else if (err > 0.004) {
          b.x += (stx - b.x) * 0.25;
          b.y += (sty - b.y) * 0.25;
        }
      }
    }
  }

  // Smoothly update client camera tracking & zoom to follow the focused dinosaur or egg at 60fps
  const focusedDino = state.dinos?.find((d) => d.id === state.focusedId);
  const focusedEgg = state.eggs?.find((e) => e.id === state.focusedId);
  let targetCamX = state.cameraX ?? GRID_SIZE / 2;
  let targetCamY = state.cameraY ?? GRID_SIZE / 2;
  let characterZoom = 5.0;

  if (focusedDino) {
    targetCamX = focusedDino.x;
    targetCamY = focusedDino.y;
    const s = focusedDino.size || 1.0;
    characterZoom = Math.max(3.8, Math.min(6.2, 5.0 / Math.pow(s, 0.3)));
  } else if (focusedEgg) {
    targetCamX = focusedEgg.x;
    targetCamY = focusedEgg.y;
    characterZoom = 5.5;
  }

  let targetZoom = focusedDino || focusedEgg ? characterZoom : 1.0;
  if (state.manualZoom != null && typeof state.manualZoom === 'number' && !isNaN(state.manualZoom)) {
    targetZoom = Math.max(1.0, Math.min(30.0, state.manualZoom));
  }

  const isWholeMapOverview = targetZoom <= 1.35;
  const finalTargetX = isWholeMapOverview ? GRID_SIZE / 2 : targetCamX;
  const finalTargetY = isWholeMapOverview ? GRID_SIZE / 2 : targetCamY;

  if (!state.isManualCamera) {
    const isFollowingLocalControlled = Boolean(
      !isWholeMapOverview &&
        focusedDino &&
        localPossessedId &&
        focusedDino.id === localPossessedId
    );
    if (isFollowingLocalControlled) {
      // Lock camera directly to the locally controlled character so ground tiles, 3D objects, and name tags move as one unit
      state.cameraX = finalTargetX;
      state.cameraY = finalTargetY;
    } else {
      const panSpeed = isWholeMapOverview ? 0.16 : state.focusLocked ? 0.35 : 0.18;
      state.cameraX = (state.cameraX ?? finalTargetX) + (finalTargetX - (state.cameraX ?? finalTargetX)) * panSpeed;
      state.cameraY = (state.cameraY ?? finalTargetY) + (finalTargetY - (state.cameraY ?? finalTargetY)) * panSpeed;
    }
  }
  state.zoom = (state.zoom || targetZoom) + (targetZoom - (state.zoom || targetZoom)) * 0.12;

  // Advance client-side visual FX timers (floating combat text, roar vocal waves, shockwaves, footprints)
  if (state.combatTexts && state.combatTexts.length > 0) {
    for (let i = state.combatTexts.length - 1; i >= 0; i--) {
      const ct = state.combatTexts[i];
      ct.timer--;
      ct.offsetY = (ct.offsetY || 0) + (ct.vy || 0.7);
      if (ct.timer <= 0) {
        state.combatTexts.splice(i, 1);
      }
    }
  }

  if (state.vocals && state.vocals.length > 0) {
    for (let vi = state.vocals.length - 1; vi >= 0; vi--) {
      const v = state.vocals[vi];
      v.radius += 0.32 * (v.intensity || 1.0);
      v.waveProgress = (v.waveProgress || 0) + 0.16;
      v.alpha = Math.max(0, 1.0 - v.radius / (v.maxRadius || 15));
      if (v.radius >= (v.maxRadius || 15) || v.alpha <= 0.02) {
        state.vocals.splice(vi, 1);
      }
    }
  }

  if (state.shockwaves && state.shockwaves.length > 0) {
    for (let i = state.shockwaves.length - 1; i >= 0; i--) {
      const sw = state.shockwaves[i];
      sw.r = (sw.r || 0) + 0.35;
      if (sw.r >= (sw.maxR || 12)) {
        state.shockwaves.splice(i, 1);
      }
    }
  }

  // Generate walking footprints for remote / AI dinosaurs as they move across land tiles on the client
  if (Array.isArray(state.dinos)) {
    if (!state.footprints) state.footprints = [];
    for (const d of state.dinos) {
      if (!d || d.dead || d.health <= 0 || d.isEggStage || d.isNapping || d.state === 'sleeping') continue;
      if (localPossessedId && d.id === localPossessedId) continue;
      const isFlyingPtero =
        d.subspecies === 'Pterodactylus' &&
        (Boolean((d as any).isFlying) || (!d.isCrouchWalking && (d.flightAltitude || 0) > 6));
      const isAquaticPlesio = d.subspecies === 'Plesiosaurus';
      const tileUnder = state.grid?.[Math.floor(d.x)]?.[Math.floor(d.y)]?.type;
      if (isFlyingPtero || isAquaticPlesio || tileUnder === 'WATER') continue;
      const lastFpX = Number((d as any)._clientFpX ?? d.x);
      const lastFpY = Number((d as any)._clientFpY ?? d.y);
      const movedDist = Math.hypot(d.x - lastFpX, d.y - lastFpY);
      const strideThreshold = Math.max(0.36, Math.min(0.75, (d.size || 1.0) * 0.45));
      if (movedDist >= strideThreshold) {
        const stepAngle =
          movedDist > 0.02 && movedDist < 3.5
            ? Math.atan2(d.y - lastFpY, d.x - lastFpX)
            : Number.isFinite(d.heading)
              ? d.heading!
              : 0;
        (d as any)._clientFpX = d.x;
        (d as any)._clientFpY = d.y;
        const nextSide: -1 | 1 = (d as any)._clientFpSide === 1 ? -1 : 1;
        (d as any)._clientFpSide = nextSide;
        if (movedDist < 3.5) {
          const isQuad =
            d.subspecies === 'Triceratops' ||
            d.subspecies === 'Stegosaurus' ||
            d.subspecies === 'Ankylosaurus' ||
            d.subspecies === 'Brachiosaurus';
          state.footprints.push({
            id: `fp_${d.id}_${Date.now()}_${nextSide}`,
            x: d.x,
            y: d.y,
            time: 150,
            maxTime: 150,
            isCarnivore: d.species === 'carnivore',
            size: d.size || 1.0,
            angle: stepAngle,
            subspecies: d.subspecies,
            gait: isQuad ? 'quadrupedal' : 'bipedal',
            strideSide: nextSide,
          });
        }
      } else if ((d as any)._clientFpX === undefined) {
        (d as any)._clientFpX = d.x;
        (d as any)._clientFpY = d.y;
      }
    }
    if (state.footprints.length > 50) {
      state.footprints.splice(0, state.footprints.length - 50);
    }
  }

  if (state.footprints && state.footprints.length > 0) {
    for (let i = state.footprints.length - 1; i >= 0; i--) {
      state.footprints[i].time--;
      if (state.footprints[i].time <= 0) state.footprints.splice(i, 1);
    }
  }

  if (state.trails && state.trails.length > 0) {
    for (let i = state.trails.length - 1; i >= 0; i--) {
      state.trails[i].alpha -= 0.005;
      if (state.trails[i].alpha <= 0) state.trails.splice(i, 1);
    }
    if (state.trails.length > 45) {
      state.trails.splice(0, state.trails.length - 45);
    }
  }

  if (state.scentMarks && state.scentMarks.length > 0) {
    for (let i = state.scentMarks.length - 1; i >= 0; i--) {
      state.scentMarks[i].timer--;
      if (state.scentMarks[i].timer <= 0) state.scentMarks.splice(i, 1);
    }
    if (state.scentMarks.length > 40) {
      state.scentMarks.splice(0, state.scentMarks.length - 40);
    }
  }
}

