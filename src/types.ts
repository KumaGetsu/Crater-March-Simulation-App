export type Role = 'matriarch' | 'scout' | 'defender' | 'hunter' | 'critter' | 'leader' | 'forager' | 'caretaker' | 'incubating';
export type PackPattern = 'solid' | 'striped' | 'spotted';
export type Tier = 'hatchling' | 'juvenile' | 'sub-adult' | 'adult' | 'elder' | 'ancient';

export interface SiteMarker {
  name: string;
  coordinates: { lat: number; lng: number };
  geologicalContext: { era: string; period: string; climate: string; age: string };
  inventory: { name: string; description: string; category: 'skull' | 'skeleton' | 'footprint' | 'environment' }[];
  stats: { label: string; value: string; subtext: string; iconType: 'era' | 'geology' | 'discovery' | 'status' }[];
}

export interface PaleoData {
  threatLevel: string;
  threatScore: number;
  diet: string;
  packBehavior: string;
  integument: string;
  flight: string;
  osteologicalCompleteness: number;
  massKg?: number;
  lengthMeters?: number;
  heightMeters?: number;
  topSpeedKmh?: number;
  biteForceNewtons?: number;
  baseDamage?: number;
  baseHealth?: number;
  armorRating?: number;
}

export interface SensoryAcuity {
  hfov: number; // Horizontal field of view in degrees
  vfov: number; // Vertical field of view in degrees
  stereoOverlap: number; // Binocular depth overlap in degrees
  luxMin: number; // Lux sensitivity threshold
  olfactionIndex: number; // Olfaction bulb score (0-10)
  olfactoryDescription: string;
  auditoryRangeHz: [number, number];
  auditoryDescription: string;
  mechanosensory: string;
}

export interface GrowthStageMetrics {
  mass: string;
  speed: string;
  dietFocus: string;
  behavior: string;
}

export interface BehavioralStateFSM {
  states: string[];
  reactions: {
    foodFound: string;
    waterEncounter: string;
    predatorRival: string;
    craterHazard: string;
  };
}

export interface MatriarchDefenseZones {
  zone1Core: string;
  zone2Buffer: string;
  zone3Outer: string;
}

export interface DinosaurDatabaseEntry {
  name: string;
  summary: string;
  metadata: {
    threatLevel: string;
    threatScore: number;
    diet: string;
    packBehavior: string;
    integument: string;
    flight: string;
    osteologicalCompleteness: number;
  };
  metrics?: {
    massKg: number;
    lengthMeters: number;
    heightMeters: number;
    topSpeedKmh: number;
    biteForceNewtons: number;
    baseDamage: number;
    baseHealth: number;
    armorRating: number;
  };
  sensoryAcuity?: SensoryAcuity;
  growthStages?: {
    egg: GrowthStageMetrics;
    hatchling: GrowthStageMetrics;
    juvenile: GrowthStageMetrics;
    subAdult: GrowthStageMetrics;
    adult: GrowthStageMetrics;
    elder: GrowthStageMetrics;
  };
  behavioralFSM?: BehavioralStateFSM;
  matriarchDefense?: MatriarchDefenseZones;
  sites: {
    name: string;
    coordinates: { lat: number; lng: number };
    geologicalContext: { era: string; period: string; climate: string; age: string };
    inventory: { name: string; description: string; category: 'skull' | 'skeleton' | 'footprint' | 'environment' }[];
    stats: { label: string; value: string; subtext: string; iconType: 'era' | 'geology' | 'discovery' | 'status' }[];
  }[];
}

export type BiomeType = 'DIRT' | 'WATER' | 'NEST' | 'JUNGLE' | 'ROCK' | 'BADLANDS' | 'CRATER' | 'PUDDLE' | 'MUD' | 'REEF';

export type Tile = {
  x: number;
  y: number;
  type: BiomeType;
  z: number;
  sway?: number;
  regenTimer?: number;
  grassStage?: number; // 0: cropped/grazed, 1: short, 2: medium, 3: tall/overgrown
  grassCalories?: number; // 0 to 40 cal
  maxGrassCalories?: number;
  floraType?: 'none' | 'wildflowers' | 'ferns' | 'berries' | 'ancient_flowers' | 'mushrooms' | 'orange_berries' | 'exotic_orchid' | 'succulent_cluster' | 'horsetail_fern' | 'purple_heather' | 'vegetable_sprouts' | 'savanna_grass' | 'shrub_canopy' | 'lily_pad';
  floraGrowth?: number; // 0: eaten/stump, 1: sprout, 2: budding, 3: mature bloom
  floraCalories?: number; // 0 to 180 cal
  maxFloraCalories?: number;
  floraVariant?: number;
  variantIndex?: number;
  eatenTimer?: number;
  isThinSpire?: boolean;
  isSpire?: boolean;
  spireTile?: string;
  rockProp?: string;
  tileIndex?: number;
  trampledTimer?: number;
  trampleWear?: number; // 0.0 (lush grass) -> 0.35..0.95 (broken grass + dirt mix) -> 1.0 (pure dirt)
  subTileWear?: number[]; // 4-element array [subIdx 0..3] for single 1x1 sub-tile trampling
  subTileTypes?: (BiomeType | null)[]; // 4-element array [subIdx 0..3] for single 1x1 sub-tile biome ('JUNGLE' | 'DIRT' | 'MUD')
  lastStepWearMs?: number;
  mudTrenchAngle?: number;
  mudTrenchDepth?: number;
  mudTrenchTimer?: number;
  biomeZone?: 'pine_forest' | 'oak_forest' | 'birch_grove' | 'lush_meadow' | 'riparian' | 'badlands' | 'rocky_peaks' | 'canyon' | 'plains' | 'desert' | 'oasis' | 'valley_basin';
  isValleyBasin?: boolean;
  baseDryType?: BiomeType;
  slopeAngle?: number;
};

export interface AnatomicalDamageState {
  limbIntegrity: number;       // 0..100 (Femur/Tibia — <40 fractures limb: -70% max speed, limp, stamina drain)
  organIntegrity: number;      // 0..100 (Heart/Lungs — <45 triggers internal hemorrhage, torpor, oxygen deprivation)
  tailIntegrity: number;       // 0..100 (Caudofemoralis — <45 causes rotational balance loss, wider turns, no tail-swipe)
  structuralIntegrity: number; // 0..100 (Species Weak Point: Mandible / Neural Spines / Osteoderms / Frill / Wing)
  headIntegrity?: number;
  limbFractured?: boolean;
  organHemorrhage?: boolean;
  tailLacerated?: boolean;
  structuralBroken?: boolean;
  headConcussed?: boolean;
  weakPointName?: string;
}

export type Footprint = {
  id: string;
  x: number;
  y: number;
  time: number;
  maxTime: number;
  angle?: number;
  size?: number;
  isCarnivore?: boolean;
  subspecies?: string;
  gait?: 'bipedal' | 'quadrupedal';
  strideSide?: -1 | 1;
};

export type DinoExperience = {
  event: string;
  stat: string;
  change: number;
  time?: number;
};
export type DinoTrait = 'Faster Metabolism' | 'Keener Senses' | 'Tough Scales' | 'Strong Legs';

export interface MutationLogEntry {
  id: string;
  timestamp: number;
  dinoAge?: number;
  type: 'spontaneous_mutation' | 'adaptation' | 'epigenetic_trigger' | 'lineage_inheritance' | 'environmental_stress' | 'growth_milestone';
  title: string;
  description: string;
  geneAffected: string;
  change: number;
  stage: 'hatchling' | 'juvenile' | 'sub-adult' | 'adult' | 'elder' | string;
  triggerEvent?: string;
  rarity?: 'common' | 'rare' | 'apex' | 'legendary';
}

export interface MatriarchMemoryPool {
  matriarchId: string;
  lineageId: string;
  subspecies: string;
  totalClutchesLaid: number;
  survivalExperienceCount: number;
  adaptationSkew: Record<string, number>;
  environmentalToleranceTags: Record<string, number>;
  memories: any[];
  locusWeights: Record<string, number>;
}

export type Dino = {
  id: string;
  x: number;
  y: number;
  name: string;
  supporter?: string;
  tier: 'hatchling' | 'juvenile' | 'sub-adult' | 'adult' | 'elder' | 'ancient';
  size: number;
  hunger: number;
  thirst: number;
  hungerThreshold?: number;
  thirstThreshold?: number;
  health: number;
  maxHealth: number;
  vocalTimer: number;
  isMatriarch: boolean;
  thought: string;
  thoughtUntil?: number;
  priorityThought?: string;
  priorityThoughtUntil?: number;
  roleTitle?: string;
  roleObjective?: string;
  actionTimer?: number;
  trampleTimer?: number;
  napTimer?: number;
  state: 'idle' | 'walking' | 'running' | 'roaring' | 'eating' | 'sleeping' | 'fleeing' | 'drinking' | 'peeing' | 'trampling' | 'attacking' | 'hunting' | 'foraging' | 'standoff' | 'dead';
  dead?: boolean;
  targetFood?: { id?: string; x: number; y: number; type?: string };
  activeHuntTarget?: { type: 'dino' | 'critter' | 'prey'; id: string; name?: string; target?: any };
  homeNest?: { x: number; y: number };
  gestation?: number;
  age: number;
  maxAge: number;
  skills: {
    hunting: number;
    communication: number;
    survival: number;
  };
  traits?: DinoTrait[];
  matriarchMemoryPool?: MatriarchMemoryPool;
  ringTraitsBitmask?: string;
  packId: string;
  packHue: number;
  packPattern: PackPattern;
  role: Role;
  hasIntel?: boolean;
  facing: 1 | -1;
  species: 'carnivore' | 'herbivore' | 'piscivore';
  pathIndex?: number;
  pathDirection?: number;
  // Physics & Biomechanics
  vx?: number;
  vy?: number;
  heading?: number;
  angularVelocity?: number;
  mass?: number;
  headBoneWorld?: { x: number; y: number };
  tailBoneWorld?: { x: number; y: number };
  headBoneName?: string;
  tailBoneName?: string;
  attackBoneType?: 'head' | 'tail';
  attackAimAngle?: number;
  lastAttackCone?: {
    originX: number;
    originY: number;
    angle: number;
    fovRad: number;
    reachTiles: number;
    boneType: 'head' | 'tail';
    isHeavy?: boolean;
    startedAt: number;
    expiresAt: number;
  };
  
  // Genetics & Heritable DNA - Inner (Juvenile)
  metabolicEfficiency?: number;
  immuneResponse?: number;
  cellularRegeneration?: number;
  growthHormone?: number;
  thermalTolerance?: number;
  olfactoryReceptor?: number;
  auditoryAcuity?: number;
  visualAcuity?: number;
  // Genetics & Heritable DNA - Middle (Subadult)
  boneDensity?: number;
  muscleMass?: number;
  maxSprintSpeed?: number;
  staminaDecayRate?: number;
  turningAgility?: number;
  packCohesionAffinity?: number;
  threatRecognition?: number;
  vocalRange?: number;
  // Genetics & Heritable DNA - Outer (Adult)
  strikePower?: number;
  armorDensity?: number;
  jawTensionThreshold?: number;
  territorialAggression?: number;
  painTolerance?: number;
  woundHealing?: number;
  stressResistance?: number;
  longevity?: number;
   wisdom?: number; patience?: number; territoryKnowledge?: number; leadership?: number;
   scarHardened?: number; adaptability?: number; environmentalIntuition?: number; legacyGenetics?: number;
  
  // Neuroevolution AI
  isDrinkingUntilFull?: boolean;
  isEatingUntilFull?: boolean;
  targetWater?: { x: number; y: number };
  bileCooldown?: number;
  postBileHunt?: boolean;
  sleepTimer?: number;
  genome?: number[];
  brain?: any; // Will be properly typed in neuralNetwork.ts
  
  dietQuality?: number;
  experiences?: DinoExperience[];
  subspecies?: 'Ceratosaurus' | 'Tarbosaurus' | 'Acrocanthosaurus' | 'Stegosaurus' | 'Triceratops' | 'Parasaurolophus' | string;
  diveDepth?: number;
  targetDiveDepth?: number;
  diveTimer?: number;
  target?: { x: number; y: number } | null;
  
  // Sensory and memory system
  exploredGrid?: Uint8Array;
  currentSenses?: {
    sight: { type: string, description: string, x?: number, y?: number }[];
    smell: { type: string, description: string, x?: number, y?: number, strength?: number, timer?: number, maxTimer?: number }[];
    hearing: { type: string, description: string, x?: number, y?: number }[];
  };

  // Combat & Survival tracking
  lastAttacker?: { id?: string; name: string; subspecies?: string; species?: string; time: number };
  lastDamageTaken?: number;
  deathReason?: string;
  distressTimer?: number;
  maternalFuryTimer?: number;
  maternalFuryTargetId?: string;
  postDefenseHunt?: number;
  carriedCorpse?: CarriedCorpse;
  attackCooldown?: number;
  lastAttackTime?: number;
  paleoData?: PaleoData;
  paleoEntry?: DinosaurDatabaseEntry;
  mutationLog?: MutationLogEntry[];
  isGrazing?: boolean;
  grazingTimer?: number;
  packHuntTargetId?: string;
  isPackHunting?: boolean;

  // Layer 0, 1, 2 Cognitive & Behavioral Architecture
  sensoryProfile?: SensoryAcuity;
  homeostasis?: {
    stamina: number;
    stress: number;
    thermalLoad: number;
    broodProtection: number;
    panicThreshold: number;
  };
  cognitiveLayer?: 0 | 1 | 2;
  behavioralState?: string;
  threatAssessmentScore?: number;
  matriarchZone?: 'zone1_core' | 'zone2_buffer' | 'zone3_outer' | 'untracked';
  growthStage?: 'egg' | 'hatchling' | 'juvenile' | 'sub-adult' | 'adult' | 'elder' | 'ancient';
  stamina?: number;
  maxStamina?: number;
  stress?: number;
  thermalLoad?: number;

  // Health Recovery, Napping & Posture
  lastCombatTime?: number;
  timeOutOfCombat?: number;
  isNapping?: boolean;
  napDurationTicks?: number;
  isCrouchWalking?: boolean;
  isExhausted?: boolean;

  // Coordinated Pack Hunting & Bite-Grab Mechanics
  grabTargetId?: string;
  grabbedById?: string;
  grabStrength?: number;
  maxGrabStrength?: number;
  grabTimer?: number;
  bleedStacks?: number;
  bleedTimer?: number;
  dazedTimer?: number;
  isFlying?: boolean;

  // Matriarch Egg Incubation & Raiding
  incubationProgress?: number;
  targetEggId?: string;
  nestGuardTimer?: number;

  // Dynamic Roar Feedback & Charging
  roarIntensity?: number;
  roarIntention?: 'threat' | 'rally' | 'distress' | 'alpha_command' | 'standoff';
  roarChargeTimer?: number;
  isChargingRoar?: boolean;
  targetRoarType?: 'quick' | 'charged';
  roarBuffTimer?: number;
  fearTimer?: number;
  standoffTargetId?: string;
  standoffTimer?: number;
  attackChargeTimer?: number;
  attackTypeIntent?: 'quick' | 'heavy';

  // Flight & Sensory Animation Properties
  flightAltitude?: number;
  targetAltitude?: number;
  groundedTimer?: number;
  gazeHeading?: number;
  headYaw?: number;
  focusDistance?: number;

  // Explosive Post-Digestion Growth & Exaggerated Elder Scaling (snake.io style)
  pendingMealCalories?: number;
  pendingMealQuality?: number;
  digestedGrowthMass?: number;
  growthSurgeTimer?: number;
  lastGrowthSurgePct?: number;
  mealsDigested?: number;
  sponsorStreak?: number;
  damage?: number;
  speed?: number;
  kills?: number;

  // Live Sponsor Controller & Real-Time Joystick State (Unreal-Style Pawn Possession + ServerMove RPC)
  playerControlledUntil?: number;
  isLiveControlled?: boolean;
  possessedByControllerId?: string;
  lastRpcSequence?: number;
  lastControllerHeartbeatMs?: number;
  sponsorName?: string;
  vocalCordResonance?: number;
  heavyAttackCharge?: number;
  isChargingHeavyAttack?: boolean;
  playerInputVx?: number;
  playerInputVy?: number;
  smoothHeading?: number;
  sniffActiveUntil?: number;
  stampedeTimer?: number;
  isPlayerRunning?: boolean;
  runMomentum?: number;
  actionCooldowns?: Record<string, number>;
  steeringZone?: 'green' | 'yellow' | 'oversteer';
  turnAngleDiffRad?: number;

  // Crater March GDD Biomechanics & Posture
  pivotDir?: -1 | 0 | 1;        // LB / RB Weight Pivot (-1 left bank, +1 right bank)
  rollAngle?: number;           // Smooth visual banking angle in radians
  isLowerCoG?: boolean;         // B Lower Center of Gravity crouch-brace
  slideBrakeTimer?: number;     // High-momentum reversal skid timer
  tailWhipTimer?: number;       // Rotational inertia tail-whip turn boost
  ambushCharge?: number;        // 0..1 built up while crouching (faster in grass)
  ambushSprintTimer?: number;   // Ticks of reduced running stamina usage after dashing/running out of crouch
  ambushStaminaDiscount?: number; // 0..0.80 stamina drain reduction multiplier while sprinting from ambush
  isInGrassCover?: boolean;     // True when concealed within tall grass / foliage cover
  isBackingUp?: boolean;        // True when pulling virtual joystick into the small backward sector

  // Crater March GDD Procedural Grab-Shake-Rip & Localized Anatomy Damage
  anatomicalDamage?: AnatomicalDamageState;
  grappleStage?: 'locked' | 'shaking' | 'ripping';
  grappleShakeCount?: number;
  grappleShakeTimer?: number;
  grappleTargetZone?: 'limb' | 'organ' | 'tail' | 'structural';

  // 20-30 Min Home Nest Survival & DNA Extraction Loop
  sessionSpawnTime?: number;
  nestCoopScore?: number;       // Earned by delivering food to nest, feeding young, defending clutch
  dnaShardsHarvested?: number;  // Harvested genetic material ready for extraction
  extractionReady?: boolean;
  expMultiplier?: number;       // Multi-session extraction streak EXP multiplier
  extractionStreak?: number;    // Consecutive successful extraction sessions
  sourceSavedDinoId?: string;   // ID of the saved DNA specimen grown in this session
  growthProgress?: number;      // 0..1 progress within current life stage
  overallProgress?: number;     // 0..1 overall lifespan progress

  // Egg Stage Possession & Strength-Based Wriggle Shell
  isEggStage?: boolean;
  eggIncubationTicks?: number;
  eggMaxTicks?: number;
  eggWriggleAttempts?: number;
  lastWriggleMs?: number;

  // Rotation Lock (Strafe & Backward Locomotion + Drag-Pivot Aiming)
  isRotationLocked?: boolean;
  lockedHeadingRad?: number;
  moveAngleRad?: number;

  // Paleobiological Mud Wallowing & Scent Masking
  mudCoatTimer?: number;

  // Matriarch Nest Objectives & Vocal Relay Chorus
  actionState?: string;
  attackAnimTimer?: number;
  waterSourcesReportedCount?: number;
  reportedWaterIds?: string[];
  foodSourcesReportedCount?: number;
  reportedFoodIds?: string[];
  nestFeedCount?: number;
  packCallsCount?: number;
  nestDefendCount?: number;
  discoveredWaterPos?: { x: number; y: number; reported?: boolean };
  discoveredFoodPos?: { x: number; y: number; label?: string; reported?: boolean };
  lastVocalRelayMs?: number;
  vocalEchoQueueTimer?: number;
  vocalEchoText?: string;
  vocalEchoColor?: string;
  wanderingIn?: boolean;
  wanderingTarget?: { x: number; y: number };

  // Ancient One Shared Group Spirit Gauge & Sub-Species Evolution
  biteForce?: number;
  groupSpirit?: number;
  groupSpiritMax?: number;
  groupSpiritLevel?: number;
  spiritEvolutionReady?: boolean;
  spiritEvolutionTargetId?: string;
  evolvedSubspeciesId?: string;
  evolvedSubspeciesName?: string;
  evolvedSubspeciesTitle?: string;
  spiritEvolutionProgress?: number; // 0..100 progressive metamorphosis growth
  preEvolutionBaseStats?: {
    maxHealth: number;
    maxStamina: number;
    speed: number;
    biteForce: number;
    boneDensity: number;
    size: number;
  };
  unlockedAncientSkills?: string[];
  ancientSkillPoints?: number;
  ancientEvolutionPath?: 'path_a' | 'path_b';
  skillObjectiveProgress?: Record<string, number>;
  completedSkillObjectives?: string[];
  frenzyBuffTimer?: number;
  sanctuaryWardTimer?: number;
};

export type Egg = {
   traits?: DinoTrait[];
  matriarchMemoryPool?: MatriarchMemoryPool;
  ringTraitsBitmask?: string;
   hungerThreshold?: number;
   thirstThreshold?: number;
   metabolicEfficiency?: number;
   immuneResponse?: number;
   cellularRegeneration?: number;
   growthHormone?: number;
   thermalTolerance?: number;
   olfactoryReceptor?: number;
   auditoryAcuity?: number;
   visualAcuity?: number;
   boneDensity?: number;
   muscleMass?: number;
   maxSprintSpeed?: number;
   staminaDecayRate?: number;
   turningAgility?: number;
   packCohesionAffinity?: number;
   threatRecognition?: number;
   vocalRange?: number;
   strikePower?: number;
   armorDensity?: number;
   jawTensionThreshold?: number;
   territorialAggression?: number;
   painTolerance?: number;
   woundHealing?: number;
   stressResistance?: number;
   longevity?: number;
   wisdom?: number; patience?: number; territoryKnowledge?: number; leadership?: number;
   scarHardened?: number; adaptability?: number; environmentalIntuition?: number; legacyGenetics?: number; 
  id: string; 
  x: number; 
  y: number; 
  supporter: string; 
  timer: number;
  maxTimer?: number;
  size?: number; 
  packId: string; 
  packHue: number; 
  packPattern: PackPattern;
  species: 'carnivore' | 'herbivore' | 'piscivore';
  subspecies?: string;
};

export type Fish = {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  poolId: string;
  size: number;
  heading: number;
  species: 'salmon' | 'coelacanth' | 'trout';
  color: string;
  wiggle: number;
  depth: number;
  targetDepth?: number;
  diveTimer?: number;
  isHighQuality?: boolean;
  quality?: number;
  hasSpiritPower?: boolean;
  spiritValue?: number;
  health: number;
  maxHealth: number;
};

export type Nest = {
  id?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  packId: string;
  species: "carnivore" | "herbivore" | "piscivore";
  subspecies?: string;
  category?: string;
  onRockStructure?: boolean;
  onSpire?: boolean;
  spireTile?: string;
  nestExp?: number;
  nestLevel?: number;
  knownWaterPos?: { x: number; y: number };
  knownFoodPos?: { x: number; y: number; label?: string };
  foodDeliveredCount?: number;
  lastVocalRelayMs?: number;
  nestCreatedAtMs?: number;
  matriarchDied?: boolean;
  critterDestroyProgress?: number;
  packHue?: number;
  eggsHatchedCount?: number;
  deliveredFoodIds?: string[];
};

export type Prey = { 
  id: string; 
  x: number; 
  y: number; 
  calories: number; 
  maxCalories?: number; 
  health: number; 
  state: 'idle' | 'fleeing'; 
  corpseType?: 'carnivore' | 'herbivore' | 'piscivore' | 'critter' | 'bile' | 'fish'; 
  subspecies?: string;
  dinoName?: string;
  tier?: string;
  causeOfDeath?: string;
  decayTimer?: number; 
  decayTicks?: number; 
  size?: number; 
  heading?: number;
  isHighQuality?: boolean;
  quality?: number;
  hasSpiritPressure?: boolean;
  spiritValue?: number;
  isBile?: boolean;
  isRotten?: boolean;
  isSpoiled?: boolean;
  isTrampled?: boolean;
  hasFlies?: boolean;
  foodCategory?: 'meat' | 'fish' | 'spoiled_vegetation' | 'bark' | 'trampled_fruit';
  deliveredToNest?: boolean;
};
 
export type CarriedCorpse = {
  id: string;
  calories: number;
  maxCalories: number;
  species?: string;
  subspecies?: string;
  dinoName?: string;
  tier?: string;
  size?: number;
  foodCategory?: 'meat' | 'vegetation' | 'fish';
  floraType?: string;
  quality?: number;
  hasSpiritPressure?: boolean;
  hasSpiritPower?: boolean;
  spiritValue?: number;
  deliveredToNest?: boolean;
};

export type CombatText = {
  id: string;
  targetDinoId?: string;
  x: number;
  y: number;
  text: string;
  color: string;
  timer: number;
  maxTimer: number;
  vy?: number;
  offsetY?: number;
  scale?: number;
  isCrit?: boolean;
  isDeath?: boolean;
};

export type Bug = {
  id: string;
  x: number;
  y: number;
  type: 'beetle' | 'grub' | 'centipede' | 'dragonfly';
  heading: number;
  speed: number;
  calories: number;
  size: number;
  color: string;
  wiggle?: number;
};

export type DeceasedDino = {
  id: string;
  name: string;
  species: 'carnivore' | 'herbivore' | 'piscivore';
  subspecies: string;
  tier: string;
  role: string;
  packId: string;
  packHue?: number;
  causeOfDeath: string;
  killerName?: string;
  killerSpecies?: string;
  killedBy?: string;
  damage?: number;
  lastDamage?: number;
  deathTime?: number;
  timeOfDeath?: number;
  age?: number;
  growthPct?: number;
};

export interface ArchivedGroupRecord {
  id: string;
  packId: string;
  packHue: number;
  species: 'carnivore' | 'herbivore' | 'piscivore';
  subspecies: string;
  archivedAt: number;
  accolade: {
    title: string;
    badge: string;
    summary: string;
    nestExp: number;
    nestLevel: number;
    foodDelivered: number;
    eggsHatched: number;
    totalKills: number;
  };
  characters: Array<{
    id: string;
    name: string;
    tier: string;
    growthPct: number;
    causeOfDeath: string;
  }>;
}
export type Critter = {
  id: string;
  x: number;
  y: number;
  health: number;
  maxHealth?: number;
  state: 'idle' | 'walking' | 'fleeing' | 'attacking';
  size: number;
  baseSize: number;
  burrowId: string;
  targetEggId?: string;
  target?: { x: number; y: number };
  type: 'chicken' | 'duck' | 'pig' | 'sheep' | 'cow' | 'wolf' | 'stag' | 'boar' | 'badger';
  age: number;
  maxAge: number;
  food: number;
  heading?: number;
  herdId?: string;
  calories?: number;
  isWildAnimal?: boolean;
};
export type Burrow = {
  id: string;
  x: number;
  y: number;
  type: 'chicken' | 'duck' | 'pig' | 'sheep' | 'cow' | 'wolf' | 'stag' | 'boar' | 'badger';
  activeTimer: number;
};
export type Hazard = {
  id: string;
  type: 'fire' | 'meteor_target' | 'meteor' | 'tornado' | 'gas_vent' | 'flash_flood' | 'seismic_tremor';
  x: number;
  y: number;
  timer: number;
  radius?: number;
  vx?: number;
  vy?: number;
  size?: number;
  windAngle?: number;
  intensity?: number;
};
export type Scent = { id: string; x: number; y: number; packId: string; packHue: number; timer: number; maxTimer: number; pulseTimer?: number; };
export type WaterPool = { id: string; x: number; y: number; radius: number; capacity: number; fishCount?: number; maxFish?: number; isLake?: boolean; isRainPool?: boolean; };
export type Trail = {
  x: number;
  y: number;
  alpha: number;
  type: 'herbivore' | 'carnivore' | 'piscivore';
  size: number;
  angle?: number;
  subspecies?: string;
  gait?: 'bipedal' | 'quadrupedal';
  strideSide?: -1 | 1;
};

export type Vocal = {
  id: string;
  x: number;
  y: number;
  heading: number;
  fovAngle?: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  sourceId?: string;
  type?: string;
  intention?: 'threat' | 'rally' | 'distress' | 'alpha_command' | 'standoff' | string;
  intensity?: number;
  isCharged?: boolean;
  chargeTime?: number;
  text?: string;
  waveProgress?: number;
};

export type Shockwave = {
  id: string;
  x: number;
  y: number;
  r: number;
  maxR: number;
  color: string;
  angle?: number;
  spread?: number;
};

export type Tree = { 
  id: string; 
  x: number; 
  y: number; 
  type: 'pine' | 'oak' | 'birch' | 'sapling' | 'ancient_tree' | 'wide_canopy' | 'dead_tree' | 'berry_bush' | 'fern' | 'melon_patch' | 'flower' | 'bush' | 'grass' | 'clover' | 'broadleaf' | 'moss_patch' | 'mushroom' | 'seed_debris' | 'fallen_tree' | 'hollow_log' | 'stump' | 'root_cluster' | 'lily_pad' | 'poop' | 'trampled_vegetation' | 'spoiled_vegetation' | 'fallen_bark' | 'trampled_fruit' | 'log' | 'melon' | 'berry'; 
  size: number;
  calories?: number;
  maxCalories?: number;
  regenTimer?: number;
  isHighQuality?: boolean;
  quality?: number;
  hasSpiritPower?: boolean;
  spiritValue?: number;
  growthStage?: number; // 0: eaten/stump, 1: growing, 2: mature/full bloom
  eatenTimer?: number;
  eatenCooldownUntil?: number;
  lastTrampleMs?: number;
  swayOffset?: number;
  modelName?: string;
  rustleTimer?: number;
  rustleAmount?: number;
  isTrampled?: boolean;
  trampleTimer?: number;
  trampleWear?: number;
  trampleMode?: 'crouch' | 'walk' | 'run';
  isSpoiled?: boolean;
  hasFlies?: boolean;
  health?: number;
  maxHealth?: number;
  treeMass?: number;
  isBroken?: boolean;
  fallAngle?: number;
  fallenDirection?: number;
  brokenAt?: number;
  parentTreeId?: string;
  deliveredToNest?: boolean;
};
export type Rock = {
  id: string;
  x: number;
  y: number;
  size: number;
  modelName?: string;
  subType?: 'rock' | 'stone' | 'boulder' | 'cliff' | 'tall_rock' | 'rock_arch' | 'cave_entrance' | 'pebbles' | 'stepping_stone';
  stackCount?: number;
  stackIndex?: number;
  stackYOffset?: number;
  slopeAngle?: number;
};
export type Cloud = { id: string; x: number; y: number; size: number; speed: number; alpha: number;
  sourceId?: string;
  type?: string; };
