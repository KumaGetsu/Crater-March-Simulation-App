import { Dino } from '../types';
import { GameState } from './ecosystem';
import { GRID_SIZE, normalizeAngle } from '../constants';

export interface VisibilityClearanceBreakdown {
  clearance: number; // Divisor (>= 1.0)
  effectiveRange: number; // maxViewRange / clearance
  maxViewRange: number;
  factors: {
    weatherName: string;
    weatherPenalty: number;
    timeOfDayPenalty: number;
    fogPenalty: number;
  };
  isNight: boolean;
  isDuskOrDawn: boolean;
  uvVisionActive: boolean;
}

export interface CharacterVisionCone {
  originX: number;
  originY: number;
  heading: number;
  fovAngle: number; // in radians
  maxViewRange: number; // in tiles
  clearance: number;
  effectiveDistance: number; // in tiles
  uvRange: number; // in tiles
  peripheralRadius: number; // near 360-degree awareness in tiles
}

/**
 * Calculates environmental visibility clearance factor.
 * Divides max view range to simulate fog, darkness, storms, rain, snow, etc.
 * Higher clearance value = lower visibility = shorter cone.
 */
export function calculateVisibilityClearance(
  weather: string,
  timeOfDay: number,
  humidity: number = 40,
  uvVisionActive: boolean = true
): { clearance: number; factors: { weatherName: string; weatherPenalty: number; timeOfDayPenalty: number; fogPenalty: number; }; isNight: boolean; isDuskOrDawn: boolean; uvVisionActive: boolean; } {
  const isNight = timeOfDay >= 19 || timeOfDay < 5;
  const isDuskOrDawn = (timeOfDay >= 5 && timeOfDay < 7) || (timeOfDay >= 17 && timeOfDay < 19);

  // Weather clearance penalty
  let weatherPenalty = 0.0;
  if (weather === 'OVERCAST') weatherPenalty = 0.25;
  else if (weather === 'RAIN') weatherPenalty = 0.65;
  else if (weather === 'STORM') weatherPenalty = 1.35;
  else if (weather === 'SNOW') weatherPenalty = 1.10;

  // Time of Day penalty
  let timeOfDayPenalty = 0.0;
  if (isNight) {
    // Under UV Vision, nocturnal reflective photoreceptors recover significant clarity!
    timeOfDayPenalty = uvVisionActive ? 0.35 : 1.50;
  } else if (isDuskOrDawn) {
    timeOfDayPenalty = 0.20;
  }

  // Fog / atmospheric humidity penalty
  let fogPenalty = 0.0;
  if (humidity > 70) {
    fogPenalty = Math.min(0.6, (humidity - 70) * 0.02);
  }

  // Clearance is baseline 1.0 plus penalties
  const clearance = Math.max(1.0, 1.0 + weatherPenalty + timeOfDayPenalty + fogPenalty);

  return {
    clearance,
    factors: {
      weatherName: weather,
      weatherPenalty,
      timeOfDayPenalty,
      fogPenalty
    },
    isNight,
    isDuskOrDawn,
    uvVisionActive
  };
}

/**
 * Computes the complete vision cone and UV sensory parameters for a selected dinosaur.
 */
export function getCharacterVisionCone(
  d: Dino,
  state: GameState,
  uvVisionOverride?: boolean
): CharacterVisionCone {
  const tHour = state.timeOfDay;
  const isNight = tHour >= 19 || tHour < 5;
  const isDusk = (tHour >= 5 && tHour < 7) || (tHour >= 17 && tHour < 19);
  
  // UV vision is active by default at night, dusk, or in low clearance conditions
  const uvVisionActive = uvVisionOverride !== undefined 
    ? uvVisionOverride 
    : (isNight || isDusk || state.weather === 'RAIN' || state.weather === 'STORM');

  // Base view range & DNA genetics scaling
  // DNA points modify visualAcuity (0.6x to 2.0x) and heritable traits
  const dnaAcuity = d.visualAcuity !== undefined ? d.visualAcuity : 1.0;
  const hasKeenerSenses = Boolean(d.traits?.includes('Keener Senses'));
  const dnaBonus = (hasKeenerSenses ? 1.25 : 1.0) * (d.threatRecognition ? 1.0 + d.threatRecognition * 0.15 : 1.0);
  const totalAcuity = Math.max(0.6, Math.min(2.0, dnaAcuity * dnaBonus));

  const isLivePlayer = Boolean(
    d.isLiveControlled ||
    (d.playerControlledUntil && Date.now() < d.playerControlledUntil) ||
    (d.sponsorName && state.focusedId === d.id)
  );

  let tierMult = 1.0;
  if (d.tier === 'elder') tierMult = 1.10;
  else if (d.tier === 'adult') tierMult = 1.0;
  else if (d.tier === 'sub-adult') tierMult = 0.95;
  else if (d.tier === 'juvenile') tierMult = isLivePlayer ? 0.92 : 0.85;
  else if (d.tier === 'hatchling') tierMult = isLivePlayer ? 0.86 : 0.72;

  // Calculate current linear movement speed & smooth speed ratio (0 = standing still, 1 = max sprint speed)
  const rawSpeed = Math.hypot(d.vx || 0, d.vy || 0);
  const physicsSpeedRatio = (d as any).speedRatio !== undefined ? (d as any).speedRatio : (rawSpeed / 0.082);
  const rawSpeedNorm = Math.min(1.0, Math.max(0, physicsSpeedRatio));
  const prevSmoothSpeed = (d as any).smoothFovSpeedRatio !== undefined ? (d as any).smoothFovSpeedRatio : rawSpeedNorm;
  const smoothSpeedRatio = prevSmoothSpeed + (rawSpeedNorm - prevSmoothSpeed) * 0.14;
  (d as any).smoothFovSpeedRatio = smoothSpeedRatio;

  // Standing still FOV angle: 180° or more, realistic to the character's cranial & orbital anatomy:
  // - Binocular apex theropods (Trex, Deinonychus, Oviraptor): ~184° (1.02 * PI)
  // - Other carnivores (Allosaurus, Carnotaurus, Spinosaurus, Ceratosaurus): ~192° (1.07 * PI)
  // - Piscivores & Flyers (Pterodactylus, Plesiosaurus): ~200° (1.11 * PI)
  // - Wide-set ocular herbivores (Triceratops, Stegosaurus, Ankylosaurus, etc.): ~212° (1.18 * PI)
  const sub = d.subspecies || '';
  const isBinocularTheropod = ['Trex', 'Tyrannosaurus', 'Deinonychus', 'Velociraptor', 'Oviraptor'].includes(sub);
  const stillFovAngle = isBinocularTheropod
    ? Math.PI * 1.02 // ~184 deg
    : d.species === 'carnivore'
    ? Math.PI * 1.07 // ~192 deg
    : d.species === 'piscivore'
    ? Math.PI * 1.11 // ~200 deg
    : Math.PI * 1.18; // ~212 deg for lateral-eyed herbivores

  // Moving FOV angle: narrows smoothly down to 90° (Math.PI * 0.5) at max speed
  const movingMinFovAngle = Math.PI * 0.5; // 90 deg
  const dynamicFovAngle = stillFovAngle + (movingMinFovAngle - stillFovAngle) * smoothSpeedRatio;

  if (isLivePlayer) {
    // Doubled 3D FOV range: closer while standing still (~7.6-9.2 tiles), extending further forward based on current speed (~15.6-19.6 tiles)
    let stillBaseRange = 8.0;
    let maxSpeedBonusRange = 8.8;
    if (d.subspecies === 'Pterodactylus') {
      stillBaseRange = 9.2;
      maxSpeedBonusRange = 9.6;
    } else if (d.species === 'carnivore') {
      stillBaseRange = 8.4;
      maxSpeedBonusRange = 9.2;
    } else if (d.species === 'piscivore') {
      stillBaseRange = 8.0;
      maxSpeedBonusRange = 8.8;
    } else {
      stillBaseRange = 7.6;
      maxSpeedBonusRange = 8.4;
    }

    const targetFocusDist = Math.max(
      7.0,
      Math.min(19.2, stillBaseRange + smoothSpeedRatio * maxSpeedBonusRange)
    );

    if (d.focusDistance === undefined || d.focusDistance < 6.0 || d.focusDistance > 21.0) {
      d.focusDistance = targetFocusDist;
    } else {
      d.focusDistance += (targetFocusDist - d.focusDistance) * 0.18;
      d.focusDistance = Math.max(7.0, Math.min(19.2, d.focusDistance));
    }

    const maxViewRange = Math.min(20.4, (stillBaseRange + maxSpeedBonusRange) * totalAcuity * tierMult);

    const clearanceData = calculateVisibilityClearance(
      state.weather,
      state.timeOfDay,
      state.humidity,
      uvVisionActive
    );

    const effectiveClearance = hasKeenerSenses
      ? Math.max(1.0, 1.0 + (clearanceData.clearance - 1.0) * 0.65)
      : clearanceData.clearance;

    // Weather/night reduction for live player
    const clearFactor = 1.0 / Math.max(0.9, (effectiveClearance - 1.0) * 0.32 + 1.0);

    const effectiveDistance = Math.max(
      6.8,
      Math.min(19.6, d.focusDistance * clearFactor * totalAcuity * tierMult)
    );

    const fovAngle = dynamicFovAngle;

    // Incorporate active camera panning / free-look yaw when turning right or left so the view cone follows the camera
    const rawBodyHeading = d.heading !== undefined ? d.heading : (d.gazeHeading || 0);
    const isFocusedCharacter = state.focusedId === d.id;
    const camLookOffset = isFocusedCharacter ? Number((state as any).cameraLookYawOffset || 0) : 0;
    const camWorldYaw = isFocusedCharacter ? Number((state as any).cameraWorldYaw) : NaN;
    const rawHeading = Number.isFinite(camWorldYaw)
      ? camWorldYaw
      : normalizeAngle(rawBodyHeading + camLookOffset);

    if (d.smoothHeading === undefined || Math.abs(normalizeAngle(rawHeading - d.smoothHeading)) > 1.8) {
      d.smoothHeading = rawHeading;
    } else {
      const diff = normalizeAngle(rawHeading - d.smoothHeading);
      d.smoothHeading = normalizeAngle(d.smoothHeading + diff * 0.55);
    }
    const heading = d.smoothHeading;
    const uvRange = Math.max(effectiveDistance * 1.04, 10.4 * totalAcuity);
    const peripheralRadius = Math.max(2.4, (d.size || 0.8) * 1.85 * (hasKeenerSenses ? 1.2 : 1.0));

    const isEyesClosed = d.state === 'sleeping' || Boolean(d.isNapping);
    if (isEyesClosed) {
      const sleepAwareness = Math.max(1.25, (d.size || 0.8) * 1.35);
      return {
        originX: d.x,
        originY: d.y,
        heading,
        fovAngle: 0,
        maxViewRange: sleepAwareness,
        clearance: effectiveClearance,
        effectiveDistance: sleepAwareness,
        uvRange: 0,
        peripheralRadius: sleepAwareness
      };
    }

    return {
      originX: d.x,
      originY: d.y,
      heading,
      fovAngle,
      maxViewRange,
      clearance: effectiveClearance,
      effectiveDistance,
      uvRange,
      peripheralRadius
    };
  }

  // Standard AI / Spectator character vision traits (DOUBLED 3D RANGE):
  // Closer while standing still (~4.4-5.6 tiles) with >= 180° FOV; narrows toward 90° and reaches further (~9.2-11.6 tiles) with speed
  let aiStillRange = 4.8;
  let aiSpeedBonusRange = 5.6;
  if (d.subspecies === 'Pterodactylus') {
    aiStillRange = 5.6;
    aiSpeedBonusRange = 6.0;
  } else if (d.species === 'carnivore') {
    aiStillRange = 5.0;
    aiSpeedBonusRange = 5.6;
  } else if (d.species === 'piscivore') {
    aiStillRange = 4.8;
    aiSpeedBonusRange = 5.2;
  } else {
    aiStillRange = 4.4;
    aiSpeedBonusRange = 5.0;
  }

  const maxViewRange = Math.min(12.0, (aiStillRange + aiSpeedBonusRange) * totalAcuity * tierMult);

  let targetFocusDist = aiStillRange + smoothSpeedRatio * aiSpeedBonusRange;

  if (d.state === 'eating' || d.state === 'drinking' || d.isDrinkingUntilFull || d.isEatingUntilFull) {
    targetFocusDist = Math.min(targetFocusDist, 4.0);
  } else if (d.state === 'sleeping' || d.state === 'peeing') {
    targetFocusDist = 2.8;
  }

  targetFocusDist = Math.max(2.8, Math.min(11.2, targetFocusDist));

  // Smooth focus distance transition on dinosaur
  if (d.focusDistance === undefined) {
    d.focusDistance = targetFocusDist;
  } else {
    d.focusDistance += (targetFocusDist - d.focusDistance) * 0.18;
    d.focusDistance = Math.max(2.8, Math.min(11.2, d.focusDistance));
  }

  const clearanceData = calculateVisibilityClearance(
    state.weather,
    state.timeOfDay,
    state.humidity,
    uvVisionActive
  );

  // Keener Senses trait mitigates weather/darkness penalty by 30%
  const effectiveClearance = hasKeenerSenses 
    ? Math.max(1.0, 1.0 + (clearanceData.clearance - 1.0) * 0.70) 
    : clearanceData.clearance;

  const clearFactor = 1.0 / Math.max(0.85, (effectiveClearance - 1.0) * 0.45 + 1.0);
  
  const effectiveDistance = Math.max(
    2.8,
    Math.min(11.6, d.focusDistance * clearFactor * totalAcuity * tierMult)
  );

  const fovAngle = dynamicFovAngle;

  // Heading in radians
  const heading = d.gazeHeading !== undefined ? d.gazeHeading : (d.heading || 0);

  // UV Range: Radius where UV reflections and bio-luminescent patterns are energized
  const uvRange = Math.max(effectiveDistance * 1.05, 4.2 * totalAcuity);

  // Immediate near-field 360-degree awareness (hearing & ground vibration, boosted by Keener Senses)
  const peripheralRadius = Math.max(1.3, (d.size || 1) * (hasKeenerSenses ? 1.25 : 1.0));

  // When napping or sleeping, eyes are closed and FOV is completely cut off!
  const isEyesClosed = d.state === 'sleeping' || Boolean(d.isNapping);
  if (isEyesClosed) {
    return {
      originX: d.x,
      originY: d.y,
      heading: d.heading || 0,
      fovAngle: 0,
      maxViewRange: 0,
      clearance: effectiveClearance,
      effectiveDistance: 0,
      uvRange: 0,
      peripheralRadius: 0
    };
  }

  return {
    originX: d.x,
    originY: d.y,
    heading,
    fovAngle,
    maxViewRange,
    clearance: effectiveClearance,
    effectiveDistance,
    uvRange,
    peripheralRadius
  };
}

/**
 * Checks whether a given grid point is inside the character's vision cone.
 */
export function isPointInVisionCone(
  gx: number,
  gy: number,
  cone: CharacterVisionCone
): boolean {
  const dx = gx - cone.originX;
  const dy = gy - cone.originY;
  const dist = Math.hypot(dx, dy);

  // Within immediate near-field 360-degree radius
  if (dist <= cone.peripheralRadius) return true;

  // Beyond maximum effective vision distance
  if (dist > cone.effectiveDistance) return false;

  // Angle check
  const angleToPoint = Math.atan2(dy, dx);
  const angleDiff = normalizeAngle(angleToPoint - cone.heading);

  return Math.abs(angleDiff) <= cone.fovAngle / 2;
}

/**
 * Checks if a point is within the character's UV detection range.
 */
export function isPointInUvRange(
  gx: number,
  gy: number,
  originX: number,
  originY: number,
  uvRange: number
): boolean {
  return Math.hypot(gx - originX, gy - originY) <= uvRange;
}
