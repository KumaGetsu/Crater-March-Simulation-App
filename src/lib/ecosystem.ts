import { DreamcatcherDNASystem, DREAMCATCHER_LOCI } from './dreamcatcherDNA';
import { sysLogger } from './logger';
import { SCIENTIFIC_NAMES } from './dinoNames';
import { NeuralNetwork } from "./ai/neuralNetwork";
import { GeneticsEngine } from "./ai/genetics";
import { PackBlackboard, MacroDirective } from "./ai/packBlackboard";
import { PhysicsEngine, getDinoStealthAndGrassState, getSteeringZonesForSpeed, getMaxAllowedTileSpeed, computeSmoothSteeringSpeedRatio } from "./physics";
import { CombatEngine, areDinosInSameGroup } from "./combat";
import {
  BiomeType,
  Critter,
  Dino,
  Egg,
  Hazard,
  Prey,
  Shockwave,
  Vocal,
  Tile,
  Scent,
  Footprint,
  WaterPool,
  Trail,
  PackPattern,
  Role,
  Tree,
  Rock,
  Cloud,
  Burrow,
  Fish,
  CombatText,
  Bug,
  DeceasedDino,
  CarriedCorpse,
  ArchivedGroupRecord,
  Tier,
} from "../types";
import { audioSystem } from "./audio";
import { generateId, DRONE_NAMES, GRID_SIZE, normalizeAngle } from "../constants";
import { getPaleoDefaults, findPaleoEntry, createPaleoDataObject } from "./paleoData";
import { MutationSystem } from "./mutationSystem";
import { getCharacterVisionCone, isPointInVisionCone } from "./visionSystem";
import { addGroupSpirit, isAncientOneDino, tickSpiritEvolutionGrowth, hasAncientSkill, advanceAncientSkillObjective } from "./spiritEvolution";

export interface GameState {
  groupSpirit?: Record<
    string,
    {
      current: number;
      max: number;
      level: number;
      unlockedSubspecies: string[];
    }
  >;
  uvVisionMode?: 'AUTO' | 'ON' | 'OFF';
  activeSenses: { sight: boolean, smell: boolean, hearing: boolean };
  grid: Tile[][];
  eggs: Egg[];
  dinos: Dino[];
  prey: Prey[];
  critters: Critter[];
  burrows: Burrow[];
  bugs?: Bug[];
  deceasedDinos?: DeceasedDino[];
  fishes: Fish[];
  combatTexts?: CombatText[];
  tiktokSupporterQueue: string[];
  adoptedPetId?: string;
  hazards: Hazard[];
  shockwaves: Shockwave[];
  vocals: Vocal[];
  footprints: Footprint[];
  scentMarks: Scent[];
  waterPools: WaterPool[];
  trails: Trail[];
  nests: {
    id?: string;
    x: number;
    y: number;
    width?: number;
    height?: number;
    packId: string;
    packHue?: number;
    species: "carnivore" | "herbivore" | "piscivore";
    subspecies?: string;
    category?: string;
    eggCount?: number;
    gestationTimer?: number;
    foodCalories?: number;
    nestExp?: number;
    nestLevel?: number;
    knownWaterPos?: { x: number; y: number } | null;
    knownFoodPos?: { x: number; y: number; label?: string } | null;
    foodDeliveredCount?: number;
    lastVocalRelayMs?: number;
    nestCreatedAtMs?: number;
    matriarchDied?: boolean;
    eggsHatchedCount?: number;
    deliveredFoodIds?: string[];
  }[];
  archivedGroups?: ArchivedGroupRecord[];
  speciesRotationHistory?: Record<string, number>;
  speciesSpawnCounts?: Record<string, number>;
  logs: any[];
  history: any[];
  focusedId: string;
  focusTimer: number;
  focusLocked?: boolean;
  eventTimer?: number;
  eventX?: number;
  eventY?: number;
  historyTimer: number;
  initialized: boolean;
  weather: "CLEAR" | "OVERCAST" | "STORM" | "RAIN" | "FLOOD" | "MONSOON" | "SNOW";
  temperature: number;
  humidity: number;
  weatherTimer: number;
  speedMultiplier: number;
  isHeadless: boolean;
  generation: number;
  topMatriarchLineage: string;
  fitnessGraph: number[];
  ticks: number;
  age?: number;
  serverNowMs?: number;

  season: "SPRING" | "SUMMER" | "FALL" | "WINTER";
  seasonTimer: number;
  timeOfDay: number;
  trees: Tree[];
  rocks: Rock[];
  clouds: Cloud[];
  isRecording: boolean;
  recordingTime: number;
  zoom: number;
  manualZoom?: number | null;
  cameraX: number;
  cameraY: number;
  isManualCamera?: boolean;
  baseTw: number;
  CANVAS_W: number;
  CANVAS_H: number;
  migrationPath: { x: number; y: number }[];
  migrationTimer?: number;
  migratingHerd?: Dino[];
  nextFocusedId?: string;
  halfZoom?: boolean;
  census?: {
    carnivores: number;
    herbivores: number;
    piscivores: number;
    totalDinos: number;
    eggs: number;
    critters: number;
    fish: number;
    activeBiomassKg: number;
  };
  totalElapsedTime?: number;
  masterTickPhase?: number;
  pathSproutTimer?: number;
  repopCheckTimer?: number;
  serverClockOffsetMs?: number;
  lastServerSyncMs?: number;
  lastAsyncTickMs?: number;
  serverTickCount?: number;
  priorityQueueStats?: {
    p1LivePlayersCount: number;
    p2AiCharactersCount: number;
    p3CrittersCount: number;
    p4FoodSourcesCount: number;
    p1TickHz: number;
    p2TickHz: number;
    p3TickHz: number;
    p4TickHz: number;
  };
}

export function getServerNow(state?: GameState): number {
  return Date.now() + (state?.serverClockOffsetMs || 0);
}

/**
 * Authoritative Unreal-Style Pawn Possession check:
 * Returns true whenever a dinosaur is actively possessed by a Live Controller (local or remote RPC),
 * ensuring 100% of AI decision-making, steering, obstacle avoidance, and roaming are disabled.
 */
export function isDinoPlayerControlled(d: Dino | null | undefined, serverNow?: number): boolean {
  if (!d) return false;
  if (d.isLiveControlled) return true;
  if (d.possessedByControllerId) return true;
  if (!d.playerControlledUntil || d.playerControlledUntil <= 0) return false;
  const nowLocal = Date.now();
  const nowRef = serverNow !== undefined ? Math.min(nowLocal, serverNow) : nowLocal;
  return d.playerControlledUntil > nowRef;
}

export function getFloraBaseCalories(plantType?: string): number {
  switch (plantType) {
    case 'melon_patch':
      return 45;
    case 'berry_bush':
      return 36;
    case 'sapling':
      return 32;
    case 'broadleaf':
    case 'mushroom':
      return 28;
    case 'fern':
    case 'seed_debris':
      return 25;
    case 'bush':
      return 24;
    case 'clover':
      return 22;
    case 'flower':
      return 20;
    case 'grass':
      return 18;
    case 'moss_patch':
      return 16;
    case 'fallen_tree':
    case 'hollow_log':
      return 15;
    default:
      return 20;
  }
}

interface Callbacks {
  playSound: (type: string, x: number, y: number) => void;
  addLog: (msg: string, type?: "info" | "warn" | "alert" | "success", eventData?: any) => void;
}

export const SPECIES_SIZE_MAP: Record<string, number> = {
  'Ankylosaurus': 0.54,
  'Carnotaurus': 0.52,
  'Oviraptor': 0.30,
  'Pachycephalosaurus': 0.40,
  'Plesiosaurus': 0.46,
  'Pterodactylus': 0.32,
  'Spinosaurus': 0.66,
  'Stegosaurus': 0.56,
  'Trex': 0.64,
  'Triceratops': 0.58,
  'Parasaurolophus': 0.58,
  'Ceratosaurus': 0.48,
  'Tarbosaurus': 0.62,
  'Acrocanthosaurus': 0.64
};

export function getSpeciesRealisticEggSize(subspecies?: string, species?: string): number {
  const sub = subspecies || '';
  if (sub === 'Trex' || sub === 'Tarbosaurus') return 0.82; // Large elongated ~40cm Prismatoolithus-type theropod egg
  if (sub === 'Spinosaurus' || sub === 'Acrocanthosaurus') return 0.78; // Large elliptical ~36cm theropod egg
  if (sub === 'Carnotaurus' || sub === 'Ceratosaurus') return 0.64; // Medium elongated ~28cm egg
  if (sub === 'Triceratops') return 0.54; // Sub-spherical ~20cm ceratopsid egg
  if (sub === 'Parasaurolophus') return 0.52; // Spherical ~20cm Spheroolithus hadrosaur egg
  if (sub === 'Stegosaurus') return 0.48; // Rounded oval ~18cm thyreophoran egg
  if (sub === 'Ankylosaurus') return 0.46; // Textured rounded ~16cm ankylosaur egg
  if (sub === 'Pachycephalosaurus') return 0.38; // Small oval ~13cm marginocephalian egg
  if (sub === 'Oviraptor') return 0.34; // Paired elongated ~16cm Elongatoolithus egg
  if (sub === 'Pterodactylus') return 0.24; // Pliable leathery ~7cm pterosaur egg
  if (sub === 'Plesiosaurus') return 0.50; // Large K-selected aquatic nursery capsule
  return species === 'carnivore' ? 0.68 : 0.46;
}

export interface ScientificClutchProfile {
  minEggs: number;
  maxEggs: number;
  arrangement: 'paired_ring' | 'spiral_mound' | 'radial_ring' | 'paired_arc' | 'arc_cluster' | 'roost_cluster' | 'lagoon_nursery';
  incubationTicks: number;
  broodMultiplier: number;
  maxSocialGroup: number;
  dielPattern: 'diurnal' | 'crepuscular' | 'cathemeral';
  oologyNote: string;
}

/**
 * Scientifically researched paleobiological clutch profiles based on fossil oology:
 * - Citipati / Oviraptor (Norell et al. 1995, IGM 100/979): Paired circular ring clutches brooded directly by parent
 * - Hadrosauridae / Parasaurolophus (Horner & Makela 1979 Maiasaura): Spiral vegetation-fermented crater mounds
 * - Ceratopsidae / Triceratops (Protoceratopsid colonial nests): Concentric radial ring clutches
 * - Large Theropods (Varricchio et al. 2008): Paired arcuate clutches laid sequentially by two functional oviducts
 * - Pterosauria (Wang et al. 2014 Hamipterus): Pliable leathery cliff-roost clutches
 * - Sauropterygia / Plesiosaurus (Keefe & O'Keefe 2011): High-investment K-selected lagoon nursery broods
 */
export function getSpeciesScientificClutchInfo(subspecies?: string, species?: string): ScientificClutchProfile {
  const sub = (subspecies || '').trim();
  // Small Maniraptorans (Citipati / Oviraptor / Dromaeosaurids: 12-22 fossil eggs -> 6-9 in-game)
  if (sub === 'Oviraptor' || sub === 'Deinonychus' || sub === 'Velociraptor') {
    return {
      minEggs: 6,
      maxEggs: 9,
      arrangement: 'paired_ring',
      incubationTicks: 460,
      broodMultiplier: 1.85,
      maxSocialGroup: 11,
      dielPattern: 'cathemeral',
      oologyNote: 'Paired concentric brooding ring (Elongatoolithidae, 12-22 fossil eggs scaled for live caldera)',
    };
  }
  // Hadrosaurs & Ornithopods (Maiasaura / Parasaurolophus / Iguanodon: 15-25 fossil eggs -> 6-9 in-game)
  if (sub === 'Parasaurolophus' || sub === 'Iguanodon') {
    return {
      minEggs: 6,
      maxEggs: 9,
      arrangement: 'spiral_mound',
      incubationTicks: 520,
      broodMultiplier: 1.45,
      maxSocialGroup: 13,
      dielPattern: 'crepuscular',
      oologyNote: 'Colonial fermenting vegetation mound (Spheroolithidae, 15-25 fossil eggs scaled for live herd)',
    };
  }
  // Ceratopsians (Protoceratops / Triceratops: 12-20 fossil eggs -> 5-8 in-game)
  if (sub === 'Triceratops') {
    return {
      minEggs: 5,
      maxEggs: 8,
      arrangement: 'radial_ring',
      incubationTicks: 540,
      broodMultiplier: 1.45,
      maxSocialGroup: 11,
      dielPattern: 'diurnal',
      oologyNote: 'Concentric radial ring clutch within scraped earthen nest rim (12-20 fossil eggs)',
    };
  }
  // Giant Sauropods (Brachiosaurus / Megaloolithus trenches: 15-30 fossil eggs -> 6-10 in-game)
  if (sub === 'Brachiosaurus') {
    return {
      minEggs: 6,
      maxEggs: 10,
      arrangement: 'radial_ring',
      incubationTicks: 620,
      broodMultiplier: 1.30,
      maxSocialGroup: 9,
      dielPattern: 'diurnal',
      oologyNote: 'Broad Megaloolithus scrape clutch with high juvenile recruitment (15-30 fossil eggs)',
    };
  }
  // Thyreophorans (Stegosaurus / Ankylosaurus: 8-15 fossil eggs -> 4-7 in-game)
  if (sub === 'Stegosaurus') {
    return {
      minEggs: 4,
      maxEggs: 7,
      arrangement: 'arc_cluster',
      incubationTicks: 540,
      broodMultiplier: 1.35,
      maxSocialGroup: 9,
      dielPattern: 'diurnal',
      oologyNote: 'Solar-warmed sandy depression clutch near low-canopy fern beds (8-15 fossil eggs)',
    };
  }
  if (sub === 'Ankylosaurus') {
    return {
      minEggs: 4,
      maxEggs: 7,
      arrangement: 'arc_cluster',
      incubationTicks: 550,
      broodMultiplier: 1.35,
      maxSocialGroup: 9,
      dielPattern: 'diurnal',
      oologyNote: 'Insulated earth-mound clutch of sub-spherical armored-lineage eggs (8-15 fossil eggs)',
    };
  }
  // Marginocephalians (Pachycephalosaurus: 8-12 fossil eggs -> 5-8 in-game)
  if (sub === 'Pachycephalosaurus') {
    return {
      minEggs: 5,
      maxEggs: 8,
      arrangement: 'radial_ring',
      incubationTicks: 480,
      broodMultiplier: 1.45,
      maxSocialGroup: 10,
      dielPattern: 'diurnal',
      oologyNote: 'Sheltered woodland scrape clutch (8-12 fossil eggs)',
    };
  }
  // Giant Apex Theropods (Tyrannosaurus / Tarbosaurus / Acrocanthosaurus / Spinosaurus / Allosaurus: 10-20 fossil eggs -> 4-6 in-game)
  if (sub === 'Trex' || sub === 'Tyrannosaurus' || sub === 'Tarbosaurus') {
    return {
      minEggs: 4,
      maxEggs: 6,
      arrangement: 'paired_arc',
      incubationTicks: 600,
      broodMultiplier: 1.40,
      maxSocialGroup: 8,
      dielPattern: 'crepuscular',
      oologyNote: 'Paired elongated tyrannosaurid eggs laid sequentially from dual oviducts (10-20 fossil eggs)',
    };
  }
  if (sub === 'Spinosaurus' || sub === 'Acrocanthosaurus' || sub === 'Allosaurus') {
    return {
      minEggs: 4,
      maxEggs: 6,
      arrangement: 'paired_arc',
      incubationTicks: 580,
      broodMultiplier: 1.40,
      maxSocialGroup: 8,
      dielPattern: 'crepuscular',
      oologyNote: 'Riparian sandbar & vegetated mound paired theropod clutch (10-18 fossil eggs)',
    };
  }
  // Cursorial Medium Theropods (Carnotaurus / Ceratosaurus: 8-14 fossil eggs -> 4-7 in-game)
  if (sub === 'Carnotaurus' || sub === 'Ceratosaurus') {
    return {
      minEggs: 4,
      maxEggs: 7,
      arrangement: 'paired_arc',
      incubationTicks: 530,
      broodMultiplier: 1.45,
      maxSocialGroup: 9,
      dielPattern: 'cathemeral',
      oologyNote: 'Paired abelisaurid/ceratosaurid nest scrape clutch (8-14 fossil eggs)',
    };
  }
  // Colonial Pterosaurs (Hamipterus / Pterodactylus / Pteranodon: 3-5 shared roost eggs)
  if (sub === 'Pterodactylus' || sub === 'Pteranodon') {
    return {
      minEggs: 3,
      maxEggs: 5,
      arrangement: 'roost_cluster',
      incubationTicks: 450,
      broodMultiplier: 1.55,
      maxSocialGroup: 11,
      dielPattern: 'diurnal',
      oologyNote: 'Colonial spire roost clutch of pliable leathery-shelled pterosaur eggs (Hamipterus colony)',
    };
  }
  // Marine Reptiles (Plesiosaurus / Polycotylus: K-selected viviparous lagoon nursery pod, 2-3 brood pods)
  if (sub === 'Plesiosaurus') {
    return {
      minEggs: 2,
      maxEggs: 3,
      arrangement: 'lagoon_nursery',
      incubationTicks: 490,
      broodMultiplier: 1.55,
      maxSocialGroup: 8,
      dielPattern: 'cathemeral',
      oologyNote: 'High-investment K-selected shallow lagoon nursery pod brood (2-3 offspring per cycle)',
    };
  }
  if (species === 'carnivore') {
    return {
      minEggs: 4,
      maxEggs: 6,
      arrangement: 'paired_arc',
      incubationTicks: 560,
      broodMultiplier: 1.40,
      maxSocialGroup: 8,
      dielPattern: 'crepuscular',
      oologyNote: 'Paired theropod clutch',
    };
  }
  return {
    minEggs: 5,
    maxEggs: 8,
    arrangement: 'radial_ring',
    incubationTicks: 520,
    broodMultiplier: 1.45,
    maxSocialGroup: 10,
    dielPattern: 'diurnal',
    oologyNote: 'Radial ornithischian nest clutch',
  };
}

/**
 * Calculates the dynamic group member cap for a pack based on:
 * 1. Research-backed species base social group size (enough members to actively defend nests & forage)
 * 2. Available diet in the world (carcasses/meat for carnivores, fish for piscivores, edible flora for herbivores)
 * 3. Sponsor TikTok Gift boosts earned when the weakest group is fed
 */
export function getPackMemberCap(
  state: GameState,
  packId: string,
  subspecies?: string,
  species?: string
): {
  baseCap: number;
  dietBonusCap: number;
  sponsorBoostCap: number;
  totalCap: number;
  availableDietScore: number;
} {
  const sub = (subspecies || '').trim();
  const spec = species || 'herbivore';
  const clutchInfo = getSpeciesScientificClutchInfo(sub, spec);
  // Base cap calibrated to give every species enough members for Matriarch + 2-4 Nest Defenders + Foragers/Scouts
  let baseCap = Math.max(6, Math.min(12, clutchInfo.maxSocialGroup - 1));
  if (sub === 'Trex' || sub === 'Tyrannosaurus' || sub === 'Tarbosaurus' || sub === 'Spinosaurus' || sub === 'Acrocanthosaurus') {
    baseCap = 6;
  } else if (sub === 'Plesiosaurus') {
    baseCap = 6;
  } else if (sub === 'Triceratops' || sub === 'Parasaurolophus' || sub === 'Iguanodon') {
    baseCap = 10;
  } else if (sub === 'Oviraptor' || sub === 'Deinonychus' || sub === 'Velociraptor' || sub === 'Pterodactylus' || sub === 'Pteranodon') {
    baseCap = 9;
  } else if (sub === 'Stegosaurus' || sub === 'Ankylosaurus' || sub === 'Pachycephalosaurus' || sub === 'Brachiosaurus') {
    baseCap = 8;
  } else if (sub === 'Carnotaurus' || sub === 'Ceratosaurus' || sub === 'Allosaurus') {
    baseCap = 7;
  } else if (spec === 'herbivore') {
    baseCap = 9;
  }

  // Evaluate available diet in the world for this group's trophic guild (cached for 60 ticks = 1s)
  const stAny = state as any;
  const curTick = typeof state.ticks === 'number' ? state.ticks : 0;
  if (!stAny._dietScoreCache || curTick - (stAny._dietScoreCacheTick ?? -999) >= 60) {
    let freshMeatCalories = 0;
    let caughtFishCals = 0;
    const preyList = state.prey || [];
    for (let i = 0; i < preyList.length; i++) {
      const p = preyList[i];
      if (!p || p.calories <= 0 || p.isBile || p.isRotten || p.isSpoiled) continue;
      if (p.foodCategory === 'fish') {
        caughtFishCals += p.calories * (p.quality || 1);
      } else if (!p.foodCategory || p.foodCategory === 'meat') {
        freshMeatCalories += p.calories * (p.quality || 1);
      }
    }
    const fishCount = (state.fishes || []).length;
    let ediblePlantCals = 0;
    const treeList = state.trees || [];
    for (let i = 0; i < treeList.length; i++) {
      const t = treeList[i];
      if (t && (t.calories ?? 0) > 0) {
        ediblePlantCals += (t.calories || 0) * (t.quality || 1);
      }
    }
    stAny._dietScoreCache = {
      carnivore: freshMeatCalories / 900,
      piscivore: (fishCount * 120 + caughtFishCals) / 1000,
      herbivore: ediblePlantCals / 4500,
    };
    stAny._dietScoreCacheTick = curTick;
  }
  const availableDietScore =
    spec === 'carnivore'
      ? stAny._dietScoreCache.carnivore
      : spec === 'piscivore'
        ? stAny._dietScoreCache.piscivore
        : stAny._dietScoreCache.herbivore;

  // Diet availability grants +0 (scarce), +1 (moderate), or +2 (abundant) member slots
  const dietBonusCap = availableDietScore >= 2.0 ? 2 : availableDietScore >= 0.8 ? 1 : 0;
  const packBoostsMap: Record<string, number> = (state as any).packCapBoosts || {};
  const sponsorBoostCap = Math.min(6, Math.max(0, Number(packBoostsMap[packId] || 0)));
  const totalCap = Math.max(5, Math.min(16, baseCap + dietBonusCap + sponsorBoostCap));

  return {
    baseCap,
    dietBonusCap,
    sponsorBoostCap,
    totalCap,
    availableDietScore,
  };
}

/**
 * Finds the weakest active group in the ecosystem, spawns diet-matched food for them
 * whose quality & calories scale with the TikTok gift coin amount, and boosts their group member cap!
 */
export function spawnSponsorGiftFoodForWeakestPack(
  state: GameState,
  coins: number,
  sponsorHandle: string = 'Sponsor',
  giftName: string = 'Gift',
  callbacks?: any
): {
  packId: string;
  subspecies: string;
  species: string;
  qualityTierLabel: string;
  qualityMultiplier: number;
  caloriesPerItem: number;
  itemCount: number;
  capBoostAdded: number;
  newTotalCap: number;
  dropX: number;
  dropY: number;
} | null {
  if (!state || !Array.isArray(state.dinos) || state.dinos.length === 0) return null;

  const packStats = new Map<
    string,
    {
      packId: string;
      species: string;
      subspecies: string;
      members: Dino[];
      totalHealth: number;
      totalHunger: number;
      anchorX: number;
      anchorY: number;
    }
  >();

  for (const d of state.dinos) {
    if (d.health <= 0 || d.dead || !d.packId) continue;
    let entry = packStats.get(d.packId);
    if (!entry) {
      const packNest = (state.nests || []).find((n) => n.packId === d.packId);
      entry = {
        packId: d.packId,
        species: d.species || 'herbivore',
        subspecies: d.subspecies || d.species || 'Triceratops',
        members: [],
        totalHealth: 0,
        totalHunger: 0,
        anchorX: packNest ? packNest.x : d.homeNest ? d.homeNest.x : d.x,
        anchorY: packNest ? packNest.y : d.homeNest ? d.homeNest.y : d.y,
      };
      packStats.set(d.packId, entry);
    }
    entry.members.push(d);
    entry.totalHealth += (d.health / Math.max(1, d.maxHealth || 100)) * 100;
    entry.totalHunger += d.hunger ?? 50;
    if (d.isMatriarch) {
      entry.anchorX = d.homeNest ? d.homeNest.x : d.x;
      entry.anchorY = d.homeNest ? d.homeNest.y : d.y;
    }
  }

  if (packStats.size === 0) return null;

  // Identify the weakest group (fewest members, lowest average hunger & health)
  let weakestPack = Array.from(packStats.values())[0];
  let lowestStrengthScore = Infinity;
  for (const entry of packStats.values()) {
    const count = entry.members.length;
    const avgHpPct = entry.totalHealth / Math.max(1, count);
    const avgHunger = entry.totalHunger / Math.max(1, count);
    const strengthScore = count * 110 + avgHunger * 1.1 + avgHpPct * 0.8;
    if (strengthScore < lowestStrengthScore) {
      lowestStrengthScore = strengthScore;
      weakestPack = entry;
    }
  }

  const normalizedCoins = Math.max(1, Number(coins || 1));
  let qualityMultiplier = 1.35;
  let qualityTierLabel = 'Fresh Ration ⭐';
  let caloriesPerItem = 260;
  let itemCount = 1;
  let capBoostAdded = 1;
  let carnivoreAnimalType: 'chicken' | 'duck' | 'pig' | 'sheep' | 'cow' =
    Math.random() < 0.5 ? 'chicken' : 'duck';
  let carnivoreAnimalGroupSize = 2;

  if (normalizedCoins >= 500) {
    qualityMultiplier = 3.0;
    qualityTierLabel = 'Royal Apex Feast ⭐⭐⭐';
    caloriesPerItem = 1600;
    itemCount = 3;
    capBoostAdded = 3;
    carnivoreAnimalType = 'cow';
    carnivoreAnimalGroupSize = 5;
  } else if (normalizedCoins >= 100) {
    qualityMultiplier = 2.4;
    qualityTierLabel = 'Prime Reserve ⭐⭐';
    caloriesPerItem = 950;
    itemCount = 2;
    capBoostAdded = 2;
    carnivoreAnimalType = Math.random() < 0.55 ? 'cow' : 'sheep';
    carnivoreAnimalGroupSize = 4;
  } else if (normalizedCoins >= 10) {
    qualityMultiplier = 1.85;
    qualityTierLabel = 'High-Quality Feast ⭐';
    caloriesPerItem = 550;
    itemCount = 2;
    capBoostAdded = 1;
    carnivoreAnimalType = Math.random() < 0.5 ? 'pig' : 'sheep';
    carnivoreAnimalGroupSize = 3;
  }

  if (!(state as any).packCapBoosts) {
    (state as any).packCapBoosts = {};
  }
  const currentBoost = Number((state as any).packCapBoosts[weakestPack.packId] || 0);
  (state as any).packCapBoosts[weakestPack.packId] = Math.min(6, currentBoost + capBoostAdded);

  const updatedCap = getPackMemberCap(
    state,
    weakestPack.packId,
    weakestPack.subspecies,
    weakestPack.species
  );

  const dropX = Math.max(2, Math.min(GRID_SIZE - 3, weakestPack.anchorX));
  const dropY = Math.max(2, Math.min(GRID_SIZE - 3, weakestPack.anchorY));

  const foodCategory: 'meat' | 'plant' | 'fish' =
    weakestPack.species === 'carnivore'
      ? 'meat'
      : weakestPack.species === 'piscivore'
      ? 'fish'
      : 'plant';

  const animalInfo = getWildAnimalProfile(carnivoreAnimalType);
  const foodLabelBase =
    foodCategory === 'meat'
      ? `${qualityTierLabel} ${animalInfo.label}`
      : foodCategory === 'fish'
      ? `${qualityTierLabel} Crater Salmon`
      : `${qualityTierLabel} Golden Melon & Berries`;

  // For carnivores, spawn a live group (2 to 5) of the new farm/wild animals right near the pack to hunt!
  if (foodCategory === 'meat') {
    const herdAngle = Math.random() * Math.PI * 2;
    const herdX = Math.max(3, Math.min(GRID_SIZE - 4, dropX + Math.cos(herdAngle) * 1.8));
    const herdY = Math.max(3, Math.min(GRID_SIZE - 4, dropY + Math.sin(herdAngle) * 1.8));
    spawnWildAnimalGroup(state, herdX, herdY, carnivoreAnimalType, carnivoreAnimalGroupSize);
  }

  if (!state.prey) state.prey = [];
  for (let i = 0; i < itemCount; i++) {
    const angle = (i / Math.max(1, itemCount)) * Math.PI * 2;
    const fx = Math.max(1.5, Math.min(GRID_SIZE - 1.5, dropX + Math.cos(angle) * 0.9));
    const fy = Math.max(1.5, Math.min(GRID_SIZE - 1.5, dropY + Math.sin(angle) * 0.9));
    const itemCal =
      foodCategory === 'meat'
        ? Math.max(animalInfo.calories * 2, Math.round(caloriesPerItem * 0.35))
        : caloriesPerItem;

    if (foodCategory === 'fish') {
      state.prey.push({
        id: `sponsor_food_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        x: fx,
        y: fy,
        vx: 0,
        vy: 0,
        calories: itemCal,
        maxCalories: itemCal,
        isCarcass: true,
        isMeatChunk: false,
        corpseType: 'fish',
        foodCategory,
        quality: qualityMultiplier,
        isHighQuality: true,
        dinoName: `${foodLabelBase} (${sponsorHandle})`,
        rotTimer: 0,
        decayTicks: 0,
        isRotten: false,
      } as any);
    }

    // For herbivores, spawn proper 3D plant models (melon_patch / berry_bush) in state.trees at the nest (never meat in state.prey!)
    if (foodCategory === 'plant' && Array.isArray(state.trees)) {
      const hasSpirit = Math.random() < 0.55;
      state.trees.push({
        id: `sponsor_flora_${Date.now()}_${i}`,
        x: fx,
        y: fy,
        type: normalizedCoins >= 50 ? 'melon_patch' : 'berry_bush',
        size: 1.15,
        calories: caloriesPerItem,
        maxCalories: caloriesPerItem,
        quality: qualityMultiplier,
        isHighQuality: true,
        growthStage: 2,
        eatenCooldownUntil: getServerNow(state) + 2500,
        hasSpiritPower: hasSpirit,
        spiritValue: hasSpirit ? 26 : 0,
      } as any);
    }
  }

  // Nourish weakest pack members immediately and alert them to the sponsor drop
  for (const member of weakestPack.members) {
    member.hunger = Math.min(100, (member.hunger || 50) + (normalizedCoins >= 100 ? 35 : 20));
    member.dietQuality = Math.min(4, (member.dietQuality || 0) + qualityMultiplier * 0.45);
    member.thought =
      foodCategory === 'meat'
        ? `🎁 ${sponsorHandle} gifted ${giftName}! ${carnivoreAnimalGroupSize}x ${animalInfo.label}s spawned & Group Cap boosted to ${updatedCap.totalCap}!`
        : `🎁 ${sponsorHandle} gifted ${giftName}! ${qualityTierLabel} (${caloriesPerItem} cal) dropped & Group Cap boosted to ${updatedCap.totalCap}!`;
  }

  if (!state.combatTexts) state.combatTexts = [];
  state.combatTexts.push({
    id: `sponsor_drop_${Date.now()}_${Math.random()}`,
    x: dropX,
    y: dropY - 0.6,
    text:
      foodCategory === 'meat'
        ? `🎁 ${sponsorHandle}: ${carnivoreAnimalGroupSize}x ${animalInfo.label}s (${qualityTierLabel}) → ${weakestPack.subspecies} Cap +${capBoostAdded} (Max ${updatedCap.totalCap})!`
        : `🎁 ${sponsorHandle}: ${qualityTierLabel} (${caloriesPerItem} cal) → ${weakestPack.subspecies} Cap +${capBoostAdded} (Max ${updatedCap.totalCap})!`,
    color: '#fbbf24',
    timer: 130,
    maxTimer: 130,
    vy: -0.35,
    scale: 1.08,
  });

  if (callbacks && typeof callbacks.addLog === 'function') {
    callbacks.addLog(
      `🎁 SPONSOR CARE PACKAGE: ${sponsorHandle} sent ${giftName} (${normalizedCoins} coins) → Fed weakest group (${weakestPack.subspecies}) with ${qualityTierLabel} (${caloriesPerItem} cal x${itemCount}) & boosted group member cap to ${updatedCap.totalCap}!`,
      'event',
      { type: 'sponsor', x: dropX, y: dropY, subspecies: weakestPack.subspecies, major: true }
    );
  }

  return {
    packId: weakestPack.packId,
    subspecies: weakestPack.subspecies,
    species: weakestPack.species,
    qualityTierLabel,
    qualityMultiplier,
    caloriesPerItem,
    itemCount,
    capBoostAdded,
    newTotalCap: updatedCap.totalCap,
    dropX,
    dropY,
  };
}

export function getNestDimensionsForSpecies(
  subspecies?: string,
  species?: string
): { width: number; height: number } {
  const sub = (subspecies || '').trim();
  const smallSpecies = ['Pterodactylus', 'Plesiosaurus', 'Oviraptor', 'Pachycephalosaurus'];
  if (smallSpecies.includes(sub) || species === 'piscivore') {
    return { width: 1, height: 1 };
  }
  const baseSize = SPECIES_SIZE_MAP[sub] ?? 0.55;
  if (baseSize <= 0.46) {
    return { width: 1, height: 1 };
  }
  return { width: 2, height: 2 };
}

export function getNestCenter(nest: { x: number; y: number; width?: number; height?: number }): { x: number; y: number } {
  return {
    x: Math.floor(nest.x) + 0.5,
    y: Math.floor(nest.y) + 0.5,
  };
}

export function computeDinoOntogeneticSize(d: Partial<Dino>): {
  tier: Tier;
  baseTierSize: number;
  dnaMassMult: number;
  size: number;
} {
  const maxAge = d.maxAge && d.maxAge > 0 ? d.maxAge : 20000;
  const age = typeof d.age === 'number' ? Math.max(0, d.age) : 0;
  const newProgress = age / maxAge;
  const speciesScale = d.subspecies && SPECIES_SIZE_MAP[d.subspecies] ? SPECIES_SIZE_MAP[d.subspecies] : 0.56;

  let tier: Tier = (d.tier as Tier) || 'hatchling';
  let baseTierSize = 0.75;
  if (newProgress < 0.1) {
    tier = 'hatchling';
    baseTierSize = 0.30 + (newProgress / 0.1) * 0.14; // 0.30 -> 0.44
  } else if (newProgress < 0.33) {
    tier = 'juvenile';
    baseTierSize = 0.44 + ((newProgress - 0.1) / 0.23) * 0.16; // 0.44 -> 0.60
  } else if (newProgress < 0.66) {
    tier = 'sub-adult';
    baseTierSize = 0.60 + ((newProgress - 0.33) / 0.33) * 0.16; // 0.60 -> 0.76
  } else if (newProgress < 0.88) {
    tier = 'adult';
    baseTierSize = 0.76 + ((newProgress - 0.66) / 0.22) * 0.12; // 0.76 -> 0.88
  } else if (newProgress < 1.0) {
    tier = 'elder';
    const elderStageProg = Math.max(0, Math.min(1, (newProgress - 0.88) / 0.12));
    baseTierSize = 0.88 + elderStageProg * 0.08; // 0.88 -> 0.96 across 0%..100% Elder
  } else {
    // Only become an Ancient One after Elder reaches 100% (newProgress >= 1.0).
    // Further growth as an Ancient One is strictly dependent on Spirit Power & Spirit Evolution progress!
    tier = 'ancient';
    const spiritPowerRatio = Math.max(0, Math.min(1, Number(d.groupSpirit || 0) / 100));
    const spiritLevelRatio = Math.max(0, Math.min(1, Number(d.groupSpiritLevel || 0) / 3));
    const evoProgressRatio = Math.max(0, Math.min(1, Number(d.spiritEvolutionProgress || 0) / 100));
    const spiritGrowthFactor = Math.min(
      1.0,
      spiritPowerRatio * 0.30 + spiritLevelRatio * 0.20 + evoProgressRatio * 0.50
    );
    baseTierSize = 0.96 + spiritGrowthFactor * 0.24; // 0.96 at 0 Spirit -> up to 1.20 at full Spirit Power
  }

  // Factor in Matriarch / Specimen DNA (boneDensity & muscleMass) identically for both AI and Live Controller characters
  const boneVal = Number(d.boneDensity ?? 1.0);
  const muscleVal = Number(d.muscleMass ?? 1.0);
  const dnaMassMult = Math.max(0.8, Math.min(1.5, 1.0 + (boneVal - 1.0) * 0.20 + (muscleVal - 1.0) * 0.20));
  const dnaVisualScale = Math.pow(dnaMassMult, 0.38);

  const digestedMass = Math.min(0.14, Math.max(0, d.digestedGrowthMass || 0));
  const tierMassAmplifier =
    tier === 'ancient'
      ? 0.34
      : tier === 'elder'
        ? 0.30
        : tier === 'adult'
          ? 0.24
          : tier === 'sub-adult'
            ? 0.18
            : 0.10;
  const digestedScaleBonus = digestedMass * tierMassAmplifier;

  const matriarchMult = d.isMatriarch ? 1.05 : 1.0;
  const maxCapMult = tier === 'ancient' ? 1.36 : 1.16;
  const size = Math.min(
    speciesScale * maxCapMult,
    (baseTierSize + digestedScaleBonus) * speciesScale * dnaVisualScale * matriarchMult
  );

  return { tier, baseTierSize, dnaMassMult, size };
}

export function computeClutchEggPositions(
  nestX: number,
  nestY: number,
  category: string,
  count: number,
  arrangement: ScientificClutchProfile['arrangement'],
  subspecies?: string
): { x: number; y: number }[] {
  const dims = subspecies
    ? getNestDimensionsForSpecies(subspecies, category)
    : category === 'flyer' || category === 'lake_dweller'
    ? { width: 1, height: 1 }
    : { width: 2, height: 2 };
  const centerX = Math.floor(nestX) + 0.5;
  const centerY = Math.floor(nestY) + 0.5;
  // Widen basin radius for realistic multi-egg clutches (4-10 eggs) so eggs sit cleanly without stacking
  const maxR = dims.width === 1 ? 0.34 : 0.54;
  const positions: { x: number; y: number }[] = [];

  for (let i = 0; i < count; i++) {
    if (arrangement === 'paired_ring' || arrangement === 'paired_arc') {
      // Paired oviduct laying pattern: eggs placed in closely coupled concentric rings/arcs
      const pairIdx = Math.floor(i / 2);
      const isSecondInPair = i % 2 === 1;
      const totalPairs = Math.max(1, Math.ceil(count / 2));
      const baseAngle =
        arrangement === 'paired_arc'
          ? -Math.PI * 0.72 + (pairIdx / Math.max(1, totalPairs - 1)) * (Math.PI * 1.44)
          : (pairIdx / totalPairs) * Math.PI * 2;
      const pairOffsetAngle = isSecondInPair ? 0.24 : -0.24;
      const ringLayer = count > 6 && pairIdx % 2 === 1 ? 0.56 : 0.88;
      const r = maxR * ringLayer;
      positions.push({
        x: centerX + Math.cos(baseAngle + pairOffsetAngle) * r,
        y: centerY + Math.sin(baseAngle + pairOffsetAngle) * r,
      });
    } else if (arrangement === 'spiral_mound') {
      // Golden-angle phyllotaxis spiral mound (Maiasaura / Parasaurolophus fermentation mound)
      const goldenAngle = i * 2.39996;
      const r = Math.max(0.11, Math.sqrt((i + 0.55) / Math.max(1, count)) * maxR);
      positions.push({
        x: centerX + Math.cos(goldenAngle) * r,
        y: centerY + Math.sin(goldenAngle) * r,
      });
    } else {
      // Two-tier radial ring / colonial roost cluster for 4-10 eggs
      const innerCount = count > 6 ? Math.floor(count * 0.35) : 0;
      if (i < innerCount) {
        const angle = (i / Math.max(1, innerCount)) * Math.PI * 2 + 0.3;
        const r = maxR * 0.42;
        positions.push({
          x: centerX + Math.cos(angle) * r,
          y: centerY + Math.sin(angle) * r,
        });
      } else {
        const outerIdx = i - innerCount;
        const outerTotal = Math.max(1, count - innerCount);
        const angle = (outerIdx / outerTotal) * Math.PI * 2 + (outerIdx % 2) * 0.08;
        const r = count <= 3 ? maxR * 0.56 : maxR * (0.78 + (outerIdx % 2) * 0.14);
        positions.push({
          x: centerX + Math.cos(angle) * r,
          y: centerY + Math.sin(angle) * r,
        });
      }
    }
  }
  return positions;
}

export function getNextEggSupporter(state: GameState): string {
  if (state.tiktokSupporterQueue && state.tiktokSupporterQueue.length > 0) {
    return state.tiktokSupporterQueue.shift()!;
  }
  return DRONE_NAMES[Math.floor(Math.random() * DRONE_NAMES.length)];
}

export const SPECIES_HP_MAP: Record<string, number> = {
  'Ankylosaurus': 280,
  'Carnotaurus': 160,
  'Oviraptor': 90,
  'Pachycephalosaurus': 135,
  'Plesiosaurus': 170,
  'Pterodactylus': 95,
  'Spinosaurus': 250,
  'Stegosaurus': 230,
  'Trex': 260,
  'Triceratops': 270,
  'Parasaurolophus': 210,
  'Ceratosaurus': 155,
  'Tarbosaurus': 240,
  'Acrocanthosaurus': 245
};

export const CRITTER_BASE_HP: Record<Critter['type'], number> = {
  chicken: 20, // Smallest bird (20 cal) - plentiful, 1 quick bite
  duck: 22,    // Waterfowl bird (22 cal) - plentiful, 1 quick bite
  pig: 46,     // Foraging pig (36 cal) - 1-2 strikes
  sheep: 54,   // Grazing flock sheep (42 cal) - 1-2 strikes
  cow: 145,    // Larger grazing cow (78 cal) - high health, takes multiple strikes
  badger: 30,
  wolf: 48,
  boar: 65,
  stag: 80,
};

export const WILD_ANIMAL_TYPES = ['chicken', 'duck', 'pig', 'sheep', 'cow'] as const;
export type WildAnimalType = (typeof WILD_ANIMAL_TYPES)[number];

/**
 * Weighted wild animal selection: smaller animals (chicken, duck) are much more plentiful,
 * medium animals (pig, sheep) are moderate, and large cows spawn less often.
 */
export function pickWeightedWildAnimalType(): WildAnimalType {
  const r = Math.random();
  if (r < 0.35) return 'chicken';
  if (r < 0.65) return 'duck';
  if (r < 0.83) return 'pig';
  if (r < 0.94) return 'sheep';
  return 'cow';
}

export function getWildAnimalProfile(type: string): {
  type: WildAnimalType;
  label: string;
  baseSize: number;
  calories: number;
  maxHp: number;
} {
  const t = (type || 'chicken').toLowerCase();
  if (t === 'duck') {
    return { type: 'duck', label: 'Duck', baseSize: 0.25, calories: 22, maxHp: 22 };
  }
  if (t === 'pig' || t === 'boar' || t === 'badger') {
    return { type: 'pig', label: 'Pig', baseSize: 0.34, calories: 36, maxHp: 46 };
  }
  if (t === 'sheep' || t === 'stag' || t === 'wolf') {
    return { type: 'sheep', label: 'Sheep', baseSize: 0.38, calories: 42, maxHp: 54 };
  }
  if (t === 'cow') {
    return { type: 'cow', label: 'Cow', baseSize: 0.56, calories: 78, maxHp: 145 };
  }
  return { type: 'chicken', label: 'Chicken', baseSize: 0.24, calories: 20, maxHp: 20 };
}

/**
 * Computes a clean delivery drop coordinate just beyond the outer rim of a nest
 * so delivered food sources are clearly visible around the nest and never stack on top of the nest basin.
 */
export function computeNestOuterRimFoodDropPosition(
  state: GameState,
  nestX: number,
  nestY: number,
  approachFromX?: number,
  approachFromY?: number
): { x: number; y: number } {
  const centerX = Math.floor(nestX) + 0.5;
  const centerY = Math.floor(nestY) + 0.5;
  const baseAngle =
    approachFromX !== undefined &&
    approachFromY !== undefined &&
    Math.hypot(approachFromX - centerX, approachFromY - centerY) > 0.05
      ? Math.atan2(approachFromY - centerY, approachFromX - centerX)
      : Math.random() * Math.PI * 2;

  const rimRadius = 1.46;
  const slotCount = 12;
  for (let s = 0; s < slotCount; s++) {
    const stepOffset = (s % 2 === 0 ? 1 : -1) * Math.ceil(s / 2) * ((Math.PI * 2) / slotCount);
    const angle = baseAngle + stepOffset;
    const candX = Math.max(2, Math.min(GRID_SIZE - 3, centerX + Math.cos(angle) * rimRadius));
    const candY = Math.max(2, Math.min(GRID_SIZE - 3, centerY + Math.sin(angle) * rimRadius));
    const occupiedByPrey = (state.prey || []).some(
      (p) => (p.calories || 0) > 0 && Math.hypot(p.x - candX, p.y - candY) < 0.62
    );
    const occupiedByFlora = (state.trees || []).some(
      (tr) => tr.isHighQuality && (tr.calories || 0) > 0 && Math.hypot(tr.x - candX, tr.y - candY) < 0.62
    );
    if (!occupiedByPrey && !occupiedByFlora) {
      return { x: candX, y: candY };
    }
  }
  const fallbackAngle = baseAngle + (Math.random() - 0.5) * 0.8;
  return {
    x: Math.max(2, Math.min(GRID_SIZE - 3, centerX + Math.cos(fallbackAngle) * (rimRadius + 0.22))),
    y: Math.max(2, Math.min(GRID_SIZE - 3, centerY + Math.sin(fallbackAngle) * (rimRadius + 0.22))),
  };
}

/**
 * Checks whether a tile coordinate (x, y) is in or close to water (WATER, REEF, PUDDLE, CRATER, or inside waterPools).
 * Used to ensure wild land/farm animals never spawn on water and actively steer away from water.
 */
export function isPositionInOrNearWaterForWildAnimal(
  state: GameState,
  x: number,
  y: number,
  poolBuffer = 0.95
): boolean {
  const gx = Math.floor(x);
  const gy = Math.floor(y);
  const tile = state.grid?.[gx]?.[gy];
  if (!tile) return true;
  if (
    tile.type === 'WATER' ||
    tile.type === 'REEF' ||
    tile.type === 'PUDDLE' ||
    tile.type === 'CRATER'
  ) {
    return true;
  }
  if (state.waterPools && state.waterPools.length > 0) {
    for (let i = 0; i < state.waterPools.length; i++) {
      const pool = state.waterPools[i];
      const rad = (pool.radius || (pool.isLake ? 4.4 : 2.15)) + poolBuffer;
      if (Math.hypot(x - pool.x, y - pool.y) <= rad) {
        return true;
      }
    }
  }
  return false;
}

export function findDryLandPositionNear(
  state: GameState,
  startX: number,
  startY: number
): { x: number; y: number } {
  const clampedX = Math.max(3, Math.min(GRID_SIZE - 4, startX));
  const clampedY = Math.max(3, Math.min(GRID_SIZE - 4, startY));
  if (!isPositionInOrNearWaterForWildAnimal(state, clampedX, clampedY, 1.05)) {
    return { x: clampedX, y: clampedY };
  }
  for (let r = 1; r <= 14; r++) {
    for (let s = 0; s < 16; s++) {
      const ang = (s / 16) * Math.PI * 2;
      const candX = Math.max(3, Math.min(GRID_SIZE - 4, clampedX + Math.cos(ang) * r));
      const candY = Math.max(3, Math.min(GRID_SIZE - 4, clampedY + Math.sin(ang) * r));
      const tile = state.grid?.[Math.floor(candX)]?.[Math.floor(candY)];
      if (
        tile &&
        (tile.z || 0) < 10 &&
        !isPositionInOrNearWaterForWildAnimal(state, candX, candY, 1.05)
      ) {
        return { x: candX, y: candY };
      }
    }
  }
  return { x: clampedX, y: clampedY };
}

/**
 * Spawns a cohesive small group of 2 to 5 wild animals (Chicken, Duck, Pig, Sheep, Cow)
 * that move together slowly, never spawn on water, avoid water, and evade anything that comes towards them.
 */
export function spawnWildAnimalGroup(
  state: GameState,
  centerX: number,
  centerY: number,
  forcedType?: WildAnimalType,
  forcedCount?: number
): Critter[] {
  if (!state.critters) state.critters = [];
  const dryCenter = findDryLandPositionNear(state, centerX, centerY);
  const safeCenterX = dryCenter.x;
  const safeCenterY = dryCenter.y;
  const chosenType: WildAnimalType = forcedType || pickWeightedWildAnimalType();
  const profile = getWildAnimalProfile(chosenType);
  const defaultCount =
    chosenType === 'cow'
      ? 1 + (Math.random() < 0.45 ? 1 : 0)
      : chosenType === 'chicken' || chosenType === 'duck'
        ? 3 + Math.floor(Math.random() * 3)
        : 2 + Math.floor(Math.random() * 3);
  const groupCount = Math.max(1, Math.min(5, forcedCount ?? defaultCount));
  const herdId = `herd_${chosenType}_${generateId()}`;
  const groupHeading = Math.random() * Math.PI * 2;
  const waypointAngle = groupHeading + (Math.random() - 0.5) * 0.6;
  const rawTargetX = Math.max(4, Math.min(GRID_SIZE - 5, safeCenterX + Math.cos(waypointAngle) * 7));
  const rawTargetY = Math.max(4, Math.min(GRID_SIZE - 5, safeCenterY + Math.sin(waypointAngle) * 7));
  const safeTarget = findDryLandPositionNear(state, rawTargetX, rawTargetY);

  const spawned: Critter[] = [];
  for (let i = 0; i < groupCount; i++) {
    const offsetAng = (i / groupCount) * Math.PI * 2 + Math.random() * 0.35;
    const offsetDist = 0.45 + Math.random() * 0.75;
    const rawSx = Math.max(2, Math.min(GRID_SIZE - 3, safeCenterX + Math.cos(offsetAng) * offsetDist));
    const rawSy = Math.max(2, Math.min(GRID_SIZE - 3, safeCenterY + Math.sin(offsetAng) * offsetDist));
    const safePos = findDryLandPositionNear(state, rawSx, rawSy);
    const sizeVar = profile.baseSize * (0.9 + Math.random() * 0.18);
    const animal: Critter = {
      id: generateId(),
      x: safePos.x,
      y: safePos.y,
      health: profile.maxHp,
      maxHealth: profile.maxHp,
      state: 'walking',
      size: sizeVar,
      baseSize: profile.baseSize,
      burrowId: herdId,
      herdId,
      isWildAnimal: true,
      calories: profile.calories,
      type: profile.type,
      age: 0,
      maxAge: 16000,
      food: 50,
      heading: groupHeading,
      target: { x: safeTarget.x, y: safeTarget.y },
    };
    state.critters.push(animal);
    spawned.push(animal);
  }
  return spawned;
}

/**
 * Evaluates a Carnivore Matriarch's pack mouths to feed and hunger band:
 * - While hunger is 50% to 90%: focus on hunting local wild animals & expanding scent territory while avoiding dinosaur conflict.
 * - While hunger is below 50% (scaled upward by extra mouths to feed): increase priority for larger food sources.
 */
export function getCarnivoreMatriarchHuntProfile(
  state: GameState,
  d: Dino
): {
  mouthsToFeed: number;
  hungryYoungCount: number;
  largeFoodHungerCutoff: number;
  needsLargerFood: boolean;
  inAnimalHuntingBand: boolean;
} {
  const packMembers = (state.dinos || []).filter(
    (m) => m.packId === d.packId && m.health > 0 && !m.dead
  );
  const hungryYoungCount = packMembers.filter(
    (m) => (m.tier === 'hatchling' || m.tier === 'juvenile') && (m.hunger ?? 100) < 86
  ).length;
  const mouthsToFeed = Math.max(1, packMembers.length);
  const extraMouths = Math.max(0, mouthsToFeed - 2) + hungryYoungCount;
  const largeFoodHungerCutoff = Math.min(72, 50 + extraMouths * 5);
  const curHunger = d.hunger ?? 100;
  const needsLargerFood = curHunger < largeFoodHungerCutoff;
  const inAnimalHuntingBand = curHunger <= 90 && !needsLargerFood;
  return {
    mouthsToFeed,
    hungryYoungCount,
    largeFoodHungerCutoff,
    needsLargerFood,
    inAnimalHuntingBand,
  };
}

export function getCritterMaxHp(type: Critter['type'], size: number, baseSize: number): number {
  const base = CRITTER_BASE_HP[type] || 38;
  const scale = baseSize > 0 ? size / baseSize : 1.0;
  return Math.max(14, Math.round(base * scale));
}

export const FISH_BASE_HP: Record<Fish['species'], number> = {
  trout: 12,      // Smallest freshwater swimmer (size ~0.8, ~1.5kg)
  salmon: 20,     // Medium lake fish (size ~1.05, ~5kg)
  coelacanth: 32  // Ancient heavily scaled benthic fish (size ~1.3, ~25kg)
};

export function getFishMaxHp(species: Fish['species'], size: number, isHighQuality?: boolean): number {
  const base = FISH_BASE_HP[species] || 18;
  const hqMult = isHighQuality ? 1.25 : 1.0;
  return Math.max(8, Math.round(base * size * hqMult));
}

export function getHerbivoreDietPreference(subspecies: string, floraType: string): { affinity: number; label: string } {
  const sub = (subspecies || '').toLowerCase();
  if (sub.includes('tri') || sub.includes('ceratop') || sub.includes('para')) {
    // Triceratops: Low browser loving fibrous cycads, broadleaf plants, melon patches, shrubs, and clovers
    if (floraType === 'broadleaf') return { affinity: 1.5, label: 'Fibrous Broadleaf Foliage' };
    if (floraType === 'melon_patch') return { affinity: 1.6, label: 'Prehistoric Wild Melon' };
    if (floraType === 'bush' || floraType === 'berry_bush') return { affinity: 1.3, label: 'Tough Shrub Foliage' };
    if (floraType === 'sapling') return { affinity: 1.3, label: 'Tender Sapling Shoots' };
    if (floraType === 'clover' || floraType === 'grass') return { affinity: 1.2, label: 'Caldera Meadow Browse' };
    if (floraType === 'fern') return { affinity: 1.1, label: 'Horsetail Fronds' };
    return { affinity: 1.0, label: floraType.replace('_', ' ') };
  } else if (sub.includes('stego')) {
    // Stegosaurus: Low stratum grazer loving horsetail ferns, mosses, mushrooms, clover, and fallen log fungi
    if (floraType === 'fern') return { affinity: 1.6, label: 'Horsetail Fern Fronds' };
    if (floraType === 'mushroom') return { affinity: 1.5, label: 'Wild Mushroom Cluster' };
    if (floraType === 'moss_patch') return { affinity: 1.4, label: 'Nutrient-Rich Ground Moss' };
    if (floraType === 'clover') return { affinity: 1.3, label: 'Tender Ground Clover' };
    if (floraType === 'fallen_tree' || floraType === 'hollow_log') return { affinity: 1.25, label: 'Fallen Log Lichen & Shelf Fungi' };
    if (floraType === 'flower') return { affinity: 1.1, label: 'Wild Orchid Petals' };
    return { affinity: 1.0, label: floraType.replace('_', ' ') };
  } else if (sub.includes('ankylo')) {
    // Ankylosaurus: Low excavator loving fern roots, mushrooms, seeds/cones, mosses, and melon patches
    if (floraType === 'fern') return { affinity: 1.5, label: 'Excavated Fern Roots & Fronds' };
    if (floraType === 'mushroom') return { affinity: 1.5, label: 'Spore-Rich Mushroom Cluster' };
    if (floraType === 'seed_debris') return { affinity: 1.4, label: 'Crushed Seeds & Pinecones' };
    if (floraType === 'moss_patch') return { affinity: 1.3, label: 'Ash-Bed Mineral Moss' };
    if (floraType === 'melon_patch') return { affinity: 1.3, label: 'Prehistoric Wild Melon' };
    if (floraType === 'bush') return { affinity: 1.1, label: 'Low Woody Shrub' };
    return { affinity: 1.0, label: floraType.replace('_', ' ') };
  } else if (sub.includes('pachy')) {
    // Pachycephalosaurus: High-speed agile forager loving sweet fruits, ripe berries, mushrooms, blooming flowers, and seeds
    if (floraType === 'melon_patch') return { affinity: 1.6, label: 'Sweet Prehistoric Melon' };
    if (floraType === 'berry_bush') return { affinity: 1.6, label: 'Ripe Berry Bush' };
    if (floraType === 'flower') return { affinity: 1.5, label: 'Blossoming Orchid Petals & Nectar' };
    if (floraType === 'mushroom') return { affinity: 1.4, label: 'Tender Forest Mushroom' };
    if (floraType === 'seed_debris') return { affinity: 1.3, label: 'Rich Tree Seeds & Nuts' };
    if (floraType === 'clover') return { affinity: 1.2, label: 'Sweet Clover Leaflets' };
    return { affinity: 1.0, label: floraType.replace('_', ' ') };
  }
  return { affinity: 1.0, label: floraType.replace('_', ' ') };
}

export function areSpeciesCohabitating(
  subA?: string,
  speciesA?: string,
  subB?: string,
  speciesB?: string
): boolean {
  const sA = (subA || '').toLowerCase();
  const sB = (subB || '').toLowerCase();
  const catA = (speciesA || '').toLowerCase();
  const catB = (speciesB || '').toLowerCase();

  // Carnivores and Spinosaurus never peacefully cohabitate with other packs
  if (catA === 'carnivore' || catB === 'carnivore' || sA.includes('spino') || sB.includes('spino')) {
    return false;
  }
  // Herbivores peacefully cohabitate with other herbivores and non-Spinosaurus piscivores (Pterodactylus, Plesiosaurus)
  const isPeacefulA = catA === 'herbivore' || sA.includes('ptero') || sA.includes('plesio');
  const isPeacefulB = catB === 'herbivore' || sB.includes('ptero') || sB.includes('plesio');
  return isPeacefulA && isPeacefulB;
}

export function initializeBoard(state: GameState, callbacks: Callbacks) {
  state.dinos = [];
  state.eggs = [];
  state.prey = [];
  state.critters = [];
  state.fishes = [];
  state.bugs = [];
  state.trees = [];
  state.rocks = [];
  state.clouds = [];
  state.combatTexts = [];
  state.vocals = [];
  state.scentMarks = [];
  state.burrows = [];
  state.hazards = [];
  state.shockwaves = [];
  state.footprints = [];
  state.waterPools = [];
  state.trails = [];
  state.nests = [];
  state.deceasedDinos = [];
  state.migratingHerd = [];
  (state as any).sponsorPackCapBoosts = {};
  state.logs = state.logs || [];
  state.history = state.history || [];

  const grid: Tile[][] = Array.from({ length: GRID_SIZE }, () => []);
  const cx = GRID_SIZE / 2;
  const cy = GRID_SIZE / 2;
  state.zoom = 1.0;

  // Generate diverse terrain (Caldera topography with rolling 3D hills & smart prehistoric biomes scaled for 128x128 4x grid)
  for (let x = 0; x < GRID_SIZE; x++) {
    for (let y = 0; y < GRID_SIZE; y++) {
      let type: BiomeType = "DIRT";
      const dist = Math.hypot(x - cx, y - cy);
      const angle = Math.atan2(y - cy, x - cx);
      let z = 0;

      const craterRadius = GRID_SIZE / 2 - 3; // Perimeter caldera rim on 128x128 grid (radius 61)

      let grassStage = 0;
      let grassCalories = 0;
      let biomeZone: Tile['biomeZone'] = 'lush_meadow';
      const variantIndex = Math.floor(Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) * 100);

      if (dist >= craterRadius) {
        // Outside or at the edge of the crater slope: 100% Barren crags & rocks (ZERO vegetation)
        const distPastEdge = dist - craterRadius;
        const edgeBaseZ = 4.2;
        const steepBlocks = Math.min(5, Math.floor(distPastEdge));
        z = edgeBaseZ + 2.2 + (steepBlocks * 2.2);

        type = Math.random() > 0.65 ? "ROCK" : "BADLANDS";
        biomeZone = 'rocky_peaks';
        grassStage = 0; // Strictly barren crater rim - no grass or growth
        grassCalories = 0;
      } else if (dist >= craterRadius - 6.0) {
        // Escarpment transition: Barren arid badlands ring (ZERO grass, ZERO water)
        z = 3.0 + ((dist - (craterRadius - 6.0)) / 6.0) * 1.8;
        type = "BADLANDS";
        biomeZone = 'badlands';
        grassStage = 0;
        grassCalories = 0;
      } else {
        // Inside the 4x larger (256x256) crater floor:
        // Sweeping, large multi-octave 3D hills (z up to 8.5+), broad deep valleys where rainwater gathers,
        // and regional biomes scaled to the 256x256 map (Pine Forest, Oak Forest, Birch Grove, Lush Meadow, Plains, and Desert).
        const centerDepression = dist < 16.0 ? -1.6 * Math.max(0, 1 - dist / 16.0) : 0;
        const hillEnvelope =
          Math.max(0, Math.min(1, (dist - 14.0) / 11.0)) *
          Math.max(0, Math.min(1, (craterRadius - 6.0 - dist) / 9.0));

        // Lower frequencies for wider, grander hills and broader valleys across 256x256 tiles
        const hillWave =
          Math.sin(x * 0.048 + y * 0.032) * 3.15 +
          Math.cos(x * 0.036 - y * 0.052) * 2.85 +
          Math.sin((x + y) * 0.068) * 1.65 +
          Math.cos(dist * 0.095 + angle * 3.0) * 1.95;
        const ridgeAccent =
          Math.pow(Math.max(0, Math.sin(x * 0.028 - y * 0.024) * Math.cos(x * 0.021 + y * 0.031)), 1.15) * 4.85;
        const peakAccent =
          Math.pow(Math.max(0, Math.sin(x * 0.042 + 1.2) * Math.sin(y * 0.042 - 0.7)), 1.9) * 3.95;
        const baseBowl = (dist / (GRID_SIZE / 2)) * 3.1 - 0.95;

        z = Number((baseBowl + centerDepression + (hillWave + ridgeAccent + peakAccent) * hillEnvelope).toFixed(2));

        // Regional Biome Assignment scaled for the 256x256 map:
        // - High peaks (z > 6.2): Rocky Peaks
        // - East / South-East expanse (angle in [0.18, 1.28], dist > 26): Open Plains (lacking vegetation except water oases)
        // - South / South-West expanse (angle in [1.28, 2.28], dist > 28): Arid Desert (lacking vegetation except water oases)
        // - North-West sector (angle in [-PI, -1.15], dist > 16): Pine Taiga Forest
        // - North-East sector (angle in [-1.15, 0.18], dist > 16): Oak Woodland
        // - West sector (angle > 2.28 or angle < -2.65, dist > 16): Birch Grove
        // - Central basin & valley floors: Lush Meadow
        if (z > 6.2) {
          // Highland Alpine Meadow & Scenic Ridge (walkable lush highland turf instead of a checkerboard maze of impassable ROCK tiles)
          biomeZone = 'rocky_peaks';
          type = "JUNGLE";
          grassStage = 2;
          grassCalories = 24;
        } else if (angle >= 1.28 && angle < 2.28 && dist > 28.0 && dist < craterRadius - 9.0) {
          biomeZone = 'desert';
          type = Math.random() < 0.55 ? "DIRT" : "BADLANDS";
          grassStage = 0;
          grassCalories = 0;
        } else if (angle >= 0.18 && angle < 1.28 && dist > 26.0 && dist < craterRadius - 9.0) {
          biomeZone = 'plains';
          type = "JUNGLE";
          grassStage = z < 3.2 ? 3 : 2;
          grassCalories = grassStage === 3 ? 30 : 22;
        } else if (angle >= -Math.PI && angle < -1.15 && dist > 15.0) {
          biomeZone = 'pine_forest';
          type = z > 4.6 && Math.random() < 0.30 ? "DIRT" : "JUNGLE";
          grassStage = z > 4.0 ? 2 : 3;
          grassCalories = grassStage === 3 ? 26 : 18;
        } else if (angle >= -1.15 && angle < 0.18 && dist > 15.0) {
          biomeZone = 'oak_forest';
          type = "JUNGLE";
          grassStage = z < 3.0 ? 3 : 2;
          grassCalories = grassStage === 3 ? 28 : 20;
        } else if ((angle >= 2.28 || angle < -2.65) && dist > 15.0) {
          biomeZone = 'birch_grove';
          type = "JUNGLE";
          grassStage = z < 2.8 ? 3 : 2;
          grassCalories = 24;
        } else {
          // Central caldera meadow valley & rolling wildflower hills: dense verdant grassland
          biomeZone = 'lush_meadow';
          type = "JUNGLE";
          grassStage = z < 3.2 ? 3 : 2;
          grassCalories = grassStage === 3 ? 34 : 24;
        }
      }

      grid[x][y] = {
        x, y, type, z, sway: 0,
        grassStage, grassCalories, maxGrassCalories: 35,
        trampleWear: 0,
        floraType: 'none', floraGrowth: 0, floraCalories: 0, maxFloraCalories: 60,
        floraVariant: 0, variantIndex, biomeZone,
        baseDryType: type,
      };
    }
  }

  // Carve 8 Broad Low-Lying Valley Basins between the hill ranges across the 256x256 map
  // where water sources naturally gather whenever it rains!
  const valleyBasinDefs = [
    { x: Math.round(cx - 46), y: Math.round(cy - 38), radius: 13.5 },
    { x: Math.round(cx + 48), y: Math.round(cy - 42), radius: 14.0 },
    { x: Math.round(cx - 56), y: Math.round(cy + 24), radius: 13.0 },
    { x: Math.round(cx + 54), y: Math.round(cy + 28), radius: 14.5 },
    { x: Math.round(cx - 22), y: Math.round(cy - 64), radius: 12.5 },
    { x: Math.round(cx + 24), y: Math.round(cy + 62), radius: 13.5 },
    { x: Math.round(cx - 68), y: Math.round(cy - 12), radius: 12.5 },
    { x: Math.round(cx + 66), y: Math.round(cy - 8), radius: 13.0 },
  ];
  (state as any).valleyBasins = valleyBasinDefs;

  for (const vb of valleyBasinDefs) {
    const ext = Math.ceil(vb.radius + 3);
    for (let dx = -ext; dx <= ext; dx++) {
      for (let dy = -ext; dy <= ext; dy++) {
        const tx = vb.x + dx;
        const ty = vb.y + dy;
        const tile = grid[tx]?.[ty];
        if (!tile || tile.type === 'CRATER') continue;
        const d = Math.hypot(dx, dy);
        if (d <= vb.radius) {
          const t = 1 - d / vb.radius;
          // Smoothly depress elevation into a broad valley floor
          const targetValleyZ = -0.85 * Math.pow(t, 1.35);
          tile.z = Number((tile.z * (1 - t * 0.85) + targetValleyZ).toFixed(2));
          if (d <= 3.6) {
            tile.isValleyBasin = true;
            if (tile.biomeZone !== 'desert' && tile.biomeZone !== 'plains') {
              tile.biomeZone = 'valley_basin';
              tile.type = 'JUNGLE';
              tile.baseDryType = 'JUNGLE';
              tile.grassStage = 3;
              tile.grassCalories = 34;
            }
          }
        }
      }
    }
  }

  // Compute and store exact local heightmap slope gradient (tile.slopeAngle) for every tile
  // so tall rocks ONLY spawn on high-slope tiles and stack like Legos!
  for (let x = 0; x < GRID_SIZE; x++) {
    for (let y = 0; y < GRID_SIZE; y++) {
      const tile = grid[x]?.[y];
      if (!tile) continue;
      const zL = grid[Math.max(0, x - 1)]?.[y]?.z ?? tile.z;
      const zR = grid[Math.min(GRID_SIZE - 1, x + 1)]?.[y]?.z ?? tile.z;
      const zU = grid[x]?.[Math.max(0, y - 1)]?.z ?? tile.z;
      const zD = grid[x]?.[Math.min(GRID_SIZE - 1, y + 1)]?.z ?? tile.z;
      tile.slopeAngle = Number(Math.hypot((zR - zL) * 0.5, (zD - zU) * 0.5).toFixed(3));
    }
  }

  // Scientifically backed dinosaur populations based on latest paleobiology:
  const numFlyers = 1; // Pterodactylus
  const numLakeDwellers = 1; // Plesiosaurus
  const numCarnivores = 2; // Apex & Mesopredator
  const numHerbivores = 2; // Migratory herds along corridor

  // Create Water Pools & Lakes strictly within the inner crater floor
  // KEEP CENTER LAKE THE EXACT SAME SIZE (radius: 4.0) + ADD PERMANENT OASIS WATER SOURCES (including in Plains & Desert to form lush Oases!)
  state.waterPools = [];
  const craterFloorRadius = GRID_SIZE / 2 - 9;

  // First: Spawn central crater lake of the EXACT same physical size (radius: 4.0, 5..7 tiles from center)
  const lakeLocations: { x: number; y: number }[] = [];
  for (let l = 0; l < numLakeDwellers; l++) {
    const lakeAngle = (l / numLakeDwellers) * Math.PI * 2 + (Math.PI / 4) + (Math.random() * 0.3 - 0.15);
    const lakeDist = 5 + Math.floor(Math.random() * 3);
    const lx = Math.round(cx + Math.cos(lakeAngle) * lakeDist);
    const ly = Math.round(cy + Math.sin(lakeAngle) * lakeDist);
    lakeLocations.push({ x: lx, y: ly });

    state.waterPools.push({
      id: generateId(),
      x: lx,
      y: ly,
      radius: 4.55,
      capacity: 400,
      fishCount: 50,
      maxFish: 50,
      isLake: true,
    });

    for (let dx = -7; dx <= 7; dx++) {
      for (let dy = -7; dy <= 7; dy++) {
        const dHyp = Math.hypot(dx, dy);
        const tx = lx + dx;
        const ty = ly + dy;
        if (grid[tx]?.[ty] && Math.hypot(tx - cx, ty - cy) < craterFloorRadius - 1.5) {
          if (dHyp <= 3.85) {
            grid[tx][ty].type = "WATER";
            grid[tx][ty].baseDryType = "WATER";
            grid[tx][ty].biomeZone = 'riparian';
            grid[tx][ty].z = -2.0;
            grid[tx][ty].grassStage = 0;
            grid[tx][ty].grassCalories = 0;
            grid[tx][ty].floraType = 'none';
          } else if (dHyp <= 4.85) {
            // Submerged shallow reef circle around the Plesiosaur lake so no land ever protrudes above water near the edge!
            grid[tx][ty].type = "REEF";
            grid[tx][ty].baseDryType = "REEF";
            grid[tx][ty].biomeZone = 'riparian';
            grid[tx][ty].z = -0.68;
            grid[tx][ty].grassStage = 2;
            grid[tx][ty].grassCalories = 22;
            grid[tx][ty].floraType = 'lily_pad';
          } else if (dHyp <= 6.2 && grid[tx][ty].type !== "WATER" && grid[tx][ty].type !== "REEF") {
            grid[tx][ty].type = "JUNGLE";
            grid[tx][ty].baseDryType = "JUNGLE";
            grid[tx][ty].biomeZone = 'riparian';
            grid[tx][ty].z = Math.max(-0.08, Math.min(grid[tx][ty].z, 0.05));
            grid[tx][ty].grassStage = 3;
            grid[tx][ty].grassCalories = 26;
          }
        }
      }
    }
  }

  // Second: 5 smaller freshwater drinking sources (including 1 in the Plains sector and 1 in the Desert sector to create small Oases!)
  const fixedPoolAnchors = [
    { angle: 0.72, dist: 56 },  // Plains Oasis Pool
    { angle: 1.78, dist: 58 },  // Desert Oasis Pool
    { angle: -1.85, dist: 48 }, // Pine Taiga Pool
    { angle: -0.52, dist: 46 }, // Oak Woodland Pool
    { angle: 2.75, dist: 44 },  // Birch Grove Pool
  ];

  for (let pIdx = 0; pIdx < fixedPoolAnchors.length; pIdx++) {
    const anchor = fixedPoolAnchors[pIdx];
    const wx = Math.round(cx + Math.cos(anchor.angle) * anchor.dist);
    const wy = Math.round(cy + Math.sin(anchor.angle) * anchor.dist);
    const poolRadius = 2.15 + (pIdx % 2) * 0.25;
    state.waterPools.push({
      id: generateId(),
      x: wx,
      y: wy,
      radius: poolRadius,
      capacity: 180,
      fishCount: 0,
      maxFish: 0,
      isLake: false,
    });

    // Carve water tiles and a lush Oasis ring (radius + 7.5 tiles) around every water pool!
    // In Plains and Desert, this creates a vibrant small Oasis around the water!
    const oasisExtent = Math.ceil(poolRadius + 8.0);
    for (let dx = -oasisExtent; dx <= oasisExtent; dx++) {
      for (let dy = -oasisExtent; dy <= oasisExtent; dy++) {
        const dHyp = Math.hypot(dx, dy);
        const tx = wx + dx;
        const ty = wy + dy;
        const tile = grid[tx]?.[ty];
        if (!tile || Math.hypot(tx - cx, ty - cy) >= craterFloorRadius - 1.5) continue;
        if (dHyp <= poolRadius + 0.15) {
          tile.type = "WATER";
          tile.baseDryType = "WATER";
          tile.biomeZone = 'riparian';
          tile.z = -2;
          tile.grassStage = 0;
          tile.grassCalories = 0;
          tile.floraType = 'none';
        } else if (dHyp <= poolRadius + 1.5 && tile.type !== "WATER") {
          tile.type = "JUNGLE";
          tile.baseDryType = "JUNGLE";
          tile.biomeZone = 'oasis';
          tile.z = -0.08;
          tile.grassStage = 3;
          tile.grassCalories = 30;
        } else if (dHyp <= poolRadius + 7.5 && tile.type !== "WATER") {
          tile.type = "JUNGLE";
          tile.baseDryType = "JUNGLE";
          tile.biomeZone = 'oasis';
          tile.z = Math.min(tile.z, 0.45 + (dHyp - poolRadius) * 0.12);
          tile.grassStage = 3;
          tile.grassCalories = 32;
        }
      }
    }
  }

  // Populate living fish in water pools and lakes
  state.fishes = [];
  if (!state.tiktokSupporterQueue || state.tiktokSupporterQueue.length === 0) {
    state.tiktokSupporterQueue = ['@jurassic_fan', '@dino_explorer', '@fossil_hunter', '@cretaceous_king'];
  }
  for (const pool of state.waterPools) {
    if (!pool.isLake) continue; // Fish spawn strictly in lakes! Puddles and small pools are drinkable effect
    if (state.fishes.length >= 16) break;
    const numFish = 3;
    for (let f = 0; f < numFish; f++) {
      const speciesList: ('salmon' | 'coelacanth' | 'trout')[] = ['salmon', 'coelacanth', 'trout'];
      const chosenSpecies = speciesList[Math.floor(Math.random() * speciesList.length)];
      const color = chosenSpecies === 'coelacanth' ? '#6366f1' : (chosenSpecies === 'salmon' ? '#f43f5e' : '#06b6d4');
      const fAngle = Math.random() * Math.PI * 2;
      const fDist = Math.random() * (pool.radius * 0.75);
      const isHighQuality = Math.random() < 0.28;
      const hasSpiritPower = isHighQuality && Math.random() < 0.45;
      const fSize = (chosenSpecies === 'coelacanth' ? 1.3 : (chosenSpecies === 'salmon' ? 1.05 : 0.8)) * (isHighQuality ? 1.15 : 1.0);
      const maxHp = getFishMaxHp(chosenSpecies, fSize, isHighQuality);
      state.fishes.push({
        id: generateId(),
        x: pool.x + Math.cos(fAngle) * fDist,
        y: pool.y + Math.sin(fAngle) * fDist,
        vx: (Math.random() - 0.5) * 0.03,
        vy: (Math.random() - 0.5) * 0.03,
        poolId: pool.id,
        size: fSize,
        heading: fAngle,
        species: chosenSpecies,
        color,
        wiggle: Math.random() * 10,
        depth: Math.random() * 0.5 + 0.3,
        isHighQuality,
        quality: isHighQuality ? 2 : 1,
        hasSpiritPower,
        spiritValue: hasSpiritPower ? 28 : 0,
        health: maxHp,
        maxHealth: maxHp
      });
    }
  }

  // Migration Path for Herbivores (Down the middle, scaled for 64x64 map)
  state.migrationPath = [];
  state.trails = [];
  const middleX = Math.floor(GRID_SIZE / 2);
  for (let py = 7; py < GRID_SIZE - 7; py++) {
    const px = middleX + Math.floor(Math.random() * 3) - 1; // Slight meandering
    state.migrationPath.push({ x: px, y: py });
    state.trails.push({
      x: px + (py % 2 === 0 ? -0.18 : 0.18),
      y: py + 0.35,
      alpha: 0.85,
      type: "herbivore",
      size: 1.35,
      angle: Math.PI / 2,
      gait: py % 3 === 0 ? "quadrupedal" : "bipedal",
      strideSide: py % 2 === 0 ? -1 : 1,
    });
  }

  // Burrows will be spawned near each established nest below
  state.burrows = [];

  // Build the Nests according to user layout:
  // 1. Crater edge flyers (Pterodactylus, piscivore)
  // 2. Lake dwellers (Plesiosaurus, piscivore)
  // 3. Carnivore packs
  // 4. Herbivore herds
  interface NestDefinition {
    x: number;
    y: number;
    species: "carnivore" | "herbivore" | "piscivore";
    subspecies: string;
    packId: string;
    packHue: number;
    packPattern: PackPattern;
    category: "flyer" | "lake_dweller" | "carnivore" | "herbivore";
    onSpire?: boolean;
    spireTile?: string;
  }

  const allNestDefs: NestDefinition[] = [];
  const craterRadius = GRID_SIZE / 2 - 3;
  // Randomly shuffle pools to ensure randomly chosen species for each group
  const carniPool = ['Trex', 'Carnotaurus', 'Spinosaurus', 'Oviraptor'].sort(() => Math.random() - 0.5);
  const herbiPool = ['Triceratops', 'Stegosaurus', 'Ankylosaurus', 'Pachycephalosaurus'].sort(() => Math.random() - 0.5);
  const patternList: PackPattern[] = ["striped", "solid", "spotted", "striped", "solid", "spotted"];

  // 1. Crater Flyers: Pterodactylus nests must be on the high crater rim cliff OR, if inside the crater, elevated on a 3D stone or tall 3D tree so only flying characters can reach them!
  const flyerLocations: { x: number; y: number }[] = [];

  for (let f = 0; f < numFlyers; f++) {
    let nestX = Math.round(cx - 10);
    let nestY = Math.round(cy - 10);
    for (let attempt = 0; attempt < 100; attempt++) {
      const sAngle = (f / numFlyers) * Math.PI * 2 + attempt * 0.4 + 0.35;
      // Place either on an inner-basin crag/ancient tree (dist 9..14) or crater rim cliff (dist 25..27)
      const sDist = attempt < 50 ? 10 + (attempt % 4) * 1.5 : craterRadius - 2.5;
      const sx = Math.round(cx + Math.cos(sAngle) * sDist);
      const sy = Math.round(cy + Math.sin(sAngle) * sDist);
      if (sx >= 5 && sx < GRID_SIZE - 5 && sy >= 5 && sy < GRID_SIZE - 5) {
        const nearWater = state.waterPools.some(pool => Math.hypot(sx - pool.x, sy - pool.y) < pool.radius + 2.2);
        const nearOtherFlyer = flyerLocations.some(fl => Math.hypot(sx - fl.x, sy - fl.y) < 5.0);
        const isCorridor = Math.abs(sx - (GRID_SIZE / 2)) < 4 && sy > GRID_SIZE / 2;
        if (!nearWater && !nearOtherFlyer && !isCorridor && grid[sx]?.[sy]?.type !== "WATER" && grid[sx]?.[sy]?.type !== "PUDDLE") {
          nestX = sx;
          nestY = sy;
          break;
        }
      }
    }

    flyerLocations.push({ x: nestX, y: nestY });

    const distToCenter = Math.hypot(nestX - cx, nestY - cy);
    // Elevate terrain tile to a high spire/crag (z = 3, isSpire = true) so ground characters cannot reach it
    grid[nestX][nestY].type = "ROCK";
    grid[nestX][nestY].z = Math.max(3, grid[nestX][nestY].z);
    grid[nestX][nestY].isSpire = true;

    // If inside the crater, always anchor the Pterodactylus 1x1 nest on top of a prominent 3D stone cliff/boulder or tall 3D ancient tree at the exact nest center (nestX + 0.5, nestY + 0.5)
    const useAncientTree = distToCenter < craterRadius - 4.0 && f % 2 === 1;
    if (useAncientTree) {
      state.trees.push({
        id: `nest_tree_structure_${f}`,
        x: nestX + 0.5,
        y: nestY + 0.5,
        size: 1.65,
        type: 'ancient_tree',
        growthStage: 2,
        regenTimer: 0,
      });
    } else {
      state.rocks.push({
        id: `nest_rock_structure_${f}`,
        x: nestX + 0.5,
        y: nestY + 0.5,
        size: 2.25,
        subType: 'cliff',
      });
    }

    allNestDefs.push({
      x: nestX,
      y: nestY,
      species: "piscivore",
      subspecies: "Pterodactylus",
      packId: `pack_flyer_${f}`,
      packHue: (195 + f * 35) % 360,
      packPattern: "spotted",
      category: "flyer",
      onSpire: true,
    });
  }

  // 2. Lake Dwellers (Plesiosaurus spawned directly in the water)
  for (let l = 0; l < numLakeDwellers; l++) {
    const lakeLoc = lakeLocations[l];
    allNestDefs.push({
      x: lakeLoc.x,
      y: lakeLoc.y,
      species: "piscivore",
      subspecies: "Plesiosaurus",
      packId: `pack_lake_${l}`,
      packHue: (160 + l * 65) % 360,
      packPattern: patternList[(l + 2) % patternList.length],
      category: "lake_dweller"
    });
  }

  // 3. Carnivore Packs
  const availablePatterns: PackPattern[] = ["striped", "solid", "spotted", "striped"];

  const isSeparatedFromWater = (
    nx: number,
    ny: number,
    w: number = 2,
    h: number = 2,
    candSpecies: string = "carnivore",
    candSubspecies: string = "Trex",
    minNonCohabDist: number = 22,
    minCohabDist: number = 8.5
  ): boolean => {
    for (let dx = -1; dx <= w; dx++) {
      for (let dy = -1; dy <= h; dy++) {
        const tx = nx + dx;
        const ty = ny + dy;
        if (tx < 4 || tx >= GRID_SIZE - 4 || ty < 4 || ty >= GRID_SIZE - 4) return false;
        if (Math.hypot(tx - cx, ty - cy) >= craterRadius - 4.0) return false;
        const tile = grid[tx]?.[ty];
        if (!tile || tile.type === "WATER" || tile.type === "PUDDLE" || tile.type === "ROCK" || tile.type === "BADLANDS") return false;
        for (const pool of state.waterPools) {
          if (Math.hypot(tx - pool.x, ty - pool.y) <= pool.radius + 1.6) {
            return false;
          }
        }
      }
    }
    for (const prev of allNestDefs) {
      const dist = Math.hypot(nx - prev.x, ny - prev.y);
      const cohab = areSpeciesCohabitating(candSubspecies, candSpecies, prev.subspecies, prev.species);
      // Aerial spire/cliff nests and deep-lake Plesiosaurus nests have natural vertical/aquatic separation,
      // but still keep non-cohabitating land nests well clear of them
      if (prev.category === "flyer" || prev.category === "lake_dweller") {
        const reqSpecialDist = cohab ? 7.0 : 12.5;
        if (dist < reqSpecialDist) return false;
      } else {
        const reqDist = cohab ? minCohabDist : minNonCohabDist;
        if (dist < reqDist) return false;
      }
    }
    return true;
  };

  // Place Carnivore Packs in opposite outer-basin quadrants (NW and SE) far from each other (scaled for 128x128)
  const carniSectorAngles = [-Math.PI * 0.75, Math.PI * 0.25, -Math.PI * 0.25, Math.PI * 0.75];
  for (let c = 0; c < numCarnivores; c++) {
    const assignedCarnivore = carniPool[c % carniPool.length];
    const cDims = getNestDimensionsForSpecies(assignedCarnivore, "carnivore");
    const baseAngle = carniSectorAngles[c % carniSectorAngles.length] + (Math.random() * 0.24 - 0.12);
    let chosenX = Math.round(cx + Math.cos(baseAngle) * 34);
    let chosenY = Math.round(cy + Math.sin(baseAngle) * 34);
    let foundSpot = false;

    const nonCohabThresholds = [36, 30, 24];
    for (const minDist of nonCohabThresholds) {
      if (foundSpot) break;
      for (let attempt = 0; attempt < 140; attempt++) {
        const angleSpread = ((attempt % 12) - 5.5) * 0.14;
        const searchAngle = baseAngle + angleSpread;
        const searchDist = 28 + (attempt % 10) * 1.6;
        if (searchDist > craterRadius - 6.0) continue;
        const candX = Math.max(8, Math.min(GRID_SIZE - 9, Math.round(cx + Math.cos(searchAngle) * searchDist)));
        const candY = Math.max(8, Math.min(GRID_SIZE - 9, Math.round(cy + Math.sin(searchAngle) * searchDist)));

        if (isSeparatedFromWater(candX, candY, cDims.width, cDims.height, "carnivore", assignedCarnivore, minDist, 12.0)) {
          chosenX = candX;
          chosenY = candY;
          foundSpot = true;
          break;
        }
      }
    }

    if (!foundSpot) {
      for (const minDist of [26, 20, 15]) {
        for (let candX = 9; candX < GRID_SIZE - 10 && !foundSpot; candX += 2) {
          for (let candY = 9; candY < GRID_SIZE - 10 && !foundSpot; candY += 2) {
            if (isSeparatedFromWater(candX, candY, cDims.width, cDims.height, "carnivore", assignedCarnivore, minDist, 10.0)) {
              chosenX = candX;
              chosenY = candY;
              foundSpot = true;
            }
          }
        }
      }
    }

    const usedHuesSoFar = allNestDefs.map((nd) => nd.packHue);
    const carniCandidateHues = [8, 342, 28, 315, 45, 285];
    let chosenCarniHue = carniCandidateHues[c % carniCandidateHues.length];
    for (const candH of carniCandidateHues) {
      if (usedHuesSoFar.every((uh) => Math.min(Math.abs(candH - uh), 360 - Math.abs(candH - uh)) >= 24)) {
        chosenCarniHue = candH;
        break;
      }
    }
    const randomPattern = availablePatterns[c % availablePatterns.length];
    allNestDefs.push({
      x: chosenX,
      y: chosenY,
      species: "carnivore",
      subspecies: assignedCarnivore,
      packId: `pack_carni_${assignedCarnivore.toLowerCase()}_${c}`,
      packHue: chosenCarniHue,
      packPattern: randomPattern,
      category: "carnivore"
    });
  }

  // 4. Herbivore Herds — placed in the NE / SW grazing corridors far from Carnivore nests (scaled for 128x128)
  const herbiSectorAngles = [Math.PI * 0.75, -Math.PI * 0.25, Math.PI * 0.62, -Math.PI * 0.38];
  for (let h = 0; h < numHerbivores; h++) {
    const assignedHerbivore = herbiPool[h % herbiPool.length];
    const hDims = getNestDimensionsForSpecies(assignedHerbivore, "herbivore");
    const baseHAngle = herbiSectorAngles[h % herbiSectorAngles.length];
    const preferredX = Math.max(10, Math.min(GRID_SIZE - 11, Math.round(cx + Math.cos(baseHAngle) * 34)));
    const preferredY = Math.max(10, Math.min(GRID_SIZE - 11, Math.round(cy + Math.sin(baseHAngle) * 34)));
    let chosenHX = preferredX;
    let chosenHY = preferredY;
    let foundHSpot = false;

    for (const minNonCohab of [36, 30, 24]) {
      if (foundHSpot) break;
      for (let r = 0; r <= 24 && !foundHSpot; r++) {
        for (let dx = -r; dx <= r && !foundHSpot; dx += 2) {
          for (let dy = -r; dy <= r && !foundHSpot; dy += 2) {
            const candX = Math.max(9, Math.min(GRID_SIZE - 10, preferredX + dx));
            const candY = Math.max(9, Math.min(GRID_SIZE - 10, preferredY + dy));
            if (isSeparatedFromWater(candX, candY, hDims.width, hDims.height, "herbivore", assignedHerbivore, minNonCohab, 11.0)) {
              chosenHX = candX;
              chosenHY = candY;
              foundHSpot = true;
            }
          }
        }
      }
    }

    if (!foundHSpot) {
      for (const minNonCohab of [24, 18, 14]) {
        for (let candX = 9; candX < GRID_SIZE - 10 && !foundHSpot; candX += 2) {
          for (let candY = 9; candY < GRID_SIZE - 10 && !foundHSpot; candY += 2) {
            if (isSeparatedFromWater(candX, candY, hDims.width, hDims.height, "herbivore", assignedHerbivore, minNonCohab, 9.0)) {
              chosenHX = candX;
              chosenHY = candY;
              foundHSpot = true;
            }
          }
        }
      }
    }

    const usedHuesHerbi = allNestDefs.map((nd) => nd.packHue);
    const herbiCandidateHues = [95, 130, 62, 260, 225, 175];
    let chosenHerbiHue = herbiCandidateHues[h % herbiCandidateHues.length];
    for (const candH of herbiCandidateHues) {
      if (usedHuesHerbi.every((uh) => Math.min(Math.abs(candH - uh), 360 - Math.abs(candH - uh)) >= 24)) {
        chosenHerbiHue = candH;
        break;
      }
    }
    allNestDefs.push({
      x: chosenHX,
      y: chosenHY,
      species: "herbivore",
      subspecies: assignedHerbivore,
      packId: `pack_herbi_${assignedHerbivore.toLowerCase()}_${h}`,
      packHue: chosenHerbiHue,
      packPattern: "spotted",
      category: "herbivore"
    });
  }

  // Carve Nest tiles on terrain based on character size:
  // - Small characters (Pterodactylus, Plesiosaurus, Oviraptor, Pachycephalosaurus): 1x1 nest
  // - Bigger characters (Trex, Spinosaurus, Carnotaurus, Triceratops, Stegosaurus, Ankylosaurus): 2x2 nest
  allNestDefs.forEach((n) => {
    const dims = getNestDimensionsForSpecies(n.subspecies, n.species);
    const w = dims.width;
    const h = dims.height;

    if (n.category === "flyer") {
      // Pterodactyl nest is perched on top of the 3D stone/tree structure at elevation z = 3
      for (let dx = 0; dx < w; dx++) {
        for (let dy = 0; dy < h; dy++) {
          const tx = n.x + dx;
          const ty = n.y + dy;
          if (grid[tx] && grid[tx][ty]) {
            grid[tx][ty].type = "ROCK";
            grid[tx][ty].z = Math.max(3, grid[tx][ty].z);
            grid[tx][ty].isSpire = true;
          }
        }
      }
    } else if (n.category === "lake_dweller") {
      // Lake dweller (Plesiosaur) 1x1 nest: sits at the bottom of the lake (depth z = -2)
      for (let dx = 0; dx < w; dx++) {
        for (let dy = 0; dy < h; dy++) {
          const tx = n.x + dx;
          const ty = n.y + dy;
          if (grid[tx] && grid[tx][ty]) {
            grid[tx][ty].type = "WATER";
            grid[tx][ty].z = -2;
          }
        }
      }
    } else {
      // Land nests (1x1 for small characters, 2x2 for bigger characters)
      for (let dx = 0; dx < w; dx++) {
        for (let dy = 0; dy < h; dy++) {
          const tx = n.x + dx;
          const ty = n.y + dy;
          if (grid[tx] && grid[tx][ty] && grid[tx][ty].type !== "WATER") {
            grid[tx][ty].type = "NEST";
            grid[tx][ty].z = Math.max(0, grid[tx][ty].z);
          }
        }
      }
    }
  });

  state.grid = grid;
  state.history = [{ time: Date.now(), count: allNestDefs.length }];

  state.nests = allNestDefs.map((n) => {
    const dims = getNestDimensionsForSpecies(n.subspecies, n.species);
    return {
      x: n.x,
      y: n.y,
      width: dims.width,
      height: dims.height,
      packId: n.packId,
      packHue: n.packHue,
      species: n.species,
      subspecies: n.subspecies,
      category: n.category,
      onSpire: n.onSpire,
      spireTile: n.spireTile,
      nestExp: 0,
      nestLevel: 1,
      foodDeliveredCount: 0,
      eggsHatchedCount: 0,
      nestCreatedAtMs: Date.now(),
    };
  });

  if (!state.speciesRotationHistory) state.speciesRotationHistory = {};
  if (!state.speciesSpawnCounts) state.speciesSpawnCounts = {};
  if (!state.archivedGroups) state.archivedGroups = [];
  for (const n of allNestDefs) {
    if (n.subspecies) {
      state.speciesRotationHistory[n.subspecies] = Date.now();
      state.speciesSpawnCounts[n.subspecies] = (state.speciesSpawnCounts[n.subspecies] || 0) + 1;
    }
  }

  // Spawn critter burrows across crater wilderness at safe distance from nests (scaled for 64x64 map)
  state.burrows = [];
  const critterTypesList: ("wolf" | "stag" | "boar" | "badger")[] = ["badger", "boar", "wolf", "stag"];
  let placedBurrows = 0;
  let burrowAttempts = 0;
  while (placedBurrows < 10 && burrowAttempts < 200) {
    burrowAttempts++;
    const rx = Math.floor(Math.random() * (GRID_SIZE - 12)) + 6;
    const ry = Math.floor(Math.random() * (GRID_SIZE - 12)) + 6;
    const tile = grid[rx]?.[ry];
    if (!tile || tile.type === 'WATER' || tile.type === 'PUDDLE' || tile.z >= 12) continue;
    const tooCloseToNest = state.nests.some(n => Math.hypot(n.x - rx, n.y - ry) < 10);
    if (tooCloseToNest) continue;
    const tooCloseToOther = state.burrows.some(b => Math.hypot(b.x - rx, b.y - ry) < 5);
    if (tooCloseToOther) continue;

    state.burrows.push({
      id: generateId(),
      x: rx,
      y: ry,
      type: critterTypesList[placedBurrows % critterTypesList.length],
      activeTimer: 50 + Math.floor(Math.random() * 80),
    });
    placedBurrows++;
  }

  // Spawn initial wild animal groups (2 to 5 Chickens, Ducks, Pigs, Sheep, Cows) across meadows, plains, forests, and near carnivore territories
  state.critters = [];
  const carnNests = state.nests.filter((n) => n.species === 'carnivore');
  for (let cnIdx = 0; cnIdx < carnNests.length; cnIdx++) {
    const cn = carnNests[cnIdx];
    for (let g = 0; g < 2; g++) {
      const ang = (g * Math.PI) + (cnIdx * 1.1) + Math.random() * 0.6;
      const dist = 5.5 + g * 3.5;
      const gx = Math.max(4, Math.min(GRID_SIZE - 5, Math.round(cn.x + Math.cos(ang) * dist)));
      const gy = Math.max(4, Math.min(GRID_SIZE - 5, Math.round(cn.y + Math.sin(ang) * dist)));
      const starterType: WildAnimalType = g === 0 ? (cnIdx % 2 === 0 ? 'chicken' : 'duck') : (cnIdx % 2 === 0 ? 'pig' : 'sheep');
      spawnWildAnimalGroup(state, gx, gy, starterType, 3 + (g % 2));
    }
  }
  let wildHerdsPlaced = 0;
  let wildHerdAttempts = 0;
  while (wildHerdsPlaced < 14 && wildHerdAttempts < 240) {
    wildHerdAttempts++;
    const wx = Math.floor(Math.random() * (GRID_SIZE - 14)) + 7;
    const wy = Math.floor(Math.random() * (GRID_SIZE - 14)) + 7;
    const tile = grid[wx]?.[wy];
    if (!tile || (tile.z || 0) >= 10 || isPositionInOrNearWaterForWildAnimal(state, wx + 0.5, wy + 0.5, 1.1)) continue;
    const herdType = pickWeightedWildAnimalType();
    spawnWildAnimalGroup(state, wx, wy, herdType);
    wildHerdsPlaced++;
  }

  // Spawn slow bugs that juvenile carnivores can eat
  state.bugs = [];
  const bugTypes: ('beetle' | 'grub' | 'centipede' | 'dragonfly')[] = ['beetle', 'grub', 'centipede'];
  const bugColors = ['#854d0e', '#a16207', '#451a03', '#713f12', '#365314'];
  for (let bi = 0; bi < 18; bi++) {
    const nearNest = state.nests[bi % state.nests.length];
    const bAngle = Math.random() * Math.PI * 2;
    const bDist = 2.5 + Math.random() * 6;
    const bugX = Math.max(3, Math.min(GRID_SIZE - 4, Math.round(nearNest.x + Math.cos(bAngle) * bDist)));
    const bugY = Math.max(3, Math.min(GRID_SIZE - 4, Math.round(nearNest.y + Math.sin(bAngle) * bDist)));
    state.bugs.push({
      id: generateId(),
      x: bugX,
      y: bugY,
      type: bugTypes[bi % bugTypes.length],
      heading: Math.random() * Math.PI * 2,
      speed: 0.007 + Math.random() * 0.008, // Slow crawl
      calories: 20 + Math.floor(Math.random() * 15),
      size: 0.4 + Math.random() * 0.25,
      color: bugColors[bi % bugColors.length],
      wiggle: Math.random() * 10
    });
  }

  state.deceasedDinos = [];
  state.combatTexts = [];

  // Base scales for scientific proportion and balanced sizing
  // Calibrated so adults and matriarchs fit tiles properly, preserving the ideal juvenile scale
  const sizeMap = SPECIES_SIZE_MAP;
  const hpMap = SPECIES_HP_MAP;

  const initialDinos: Dino[] = [];
  const initialEggs: any[] = [];

  allNestDefs.forEach((nestDef, i) => {
    const sub = nestDef.subspecies;
    const bSize = sizeMap[sub] || 1.0;
    const bHp = hpMap[sub] || 120;
    
    let thoughtText = "Initialized Alpha.";
    if (nestDef.species === 'piscivore') {
      thoughtText = nestDef.subspecies === 'Pterodactylus'
        ? "Roosting high on crater edge cliff. Scanning for fish."
        : "Gliding through deep crater lake waters.";
    } else if (nestDef.species === 'carnivore') {
      thoughtText = "Surveying pack territory from the badlands.";
    } else {
      thoughtText = "Grazing peacefully with herd along migration corridor.";
    }

    // 1. Leader / Alpha Matriarch (centered on 3D nest basin at nestDef.x + 0.5, nestDef.y + 0.5)
    const spawnCenterX = nestDef.x + 0.5;
    const spawnCenterY = nestDef.y + 0.5;

    const pDefaults = getPaleoDefaults(sub);
    const alphaDino: Dino = {
      id: generateId(),
      x: spawnCenterX,
      y: spawnCenterY,
      vx: 0,
      vy: 0,
      heading: 0,
      name: DRONE_NAMES[Math.floor(Math.random() * DRONE_NAMES.length)],
      tier: "elder",
      size: bSize * 0.95,
      hunger: 100,
      thirst: 100,
      health: bHp * 10,
      maxHealth: bHp * 10,
      subspecies: sub,
      vocalTimer: Math.random() * 200 + 100,
      isMatriarch: true,
      homeNest: { x: spawnCenterX, y: spawnCenterY },
      gestation: 0,
      thought: thoughtText,
      state: "idle",
      age: 20000 * (0.88 + Math.random() * 0.06),
      maxAge: 20000,
      skills: { hunting: 100, communication: 100, survival: 100 },
      mass: pDefaults.mass,
      strikePower: (pDefaults.baseDamage / 20) * 1.2,
      armorDensity: pDefaults.armorRating,
      paleoData: createPaleoDataObject(sub),
      paleoEntry: findPaleoEntry(sub),
      mutationLog: MutationSystem.generateInitialHistory({
        tier: "elder",
        age: 20000 * 0.9,
        subspecies: sub,
        species: nestDef.species
      }),
      ...(() => {
        const t = generateRandomTraits();
        return { traits: t, ...getThresholds(t) };
      })(),
      packId: nestDef.packId,
      packHue: nestDef.packHue,
      packPattern: nestDef.packPattern,
      role: "matriarch",
      facing: 1,
      species: nestDef.species,
      ...generate24Traits(),
    };
    alphaDino.matriarchMemoryPool = DreamcatcherDNASystem.initializeMatriarchPool(alphaDino);
    alphaDino.size = computeDinoOntogeneticSize(alphaDino).size;
    initialDinos.push(alphaDino);

    // Spawn 1 Adult Defender alongside the Matriarch at each new nest to protect the nest while the Matriarch hunts/forages for the nest stockpile
    const defTraits = generateRandomTraits();
    const defGenome = DreamcatcherDNASystem.sampleClutchGenome(alphaDino, alphaDino.matriarchMemoryPool);
    const defenderDino: Dino = {
      id: generateId(),
      x: Math.max(2, Math.min(GRID_SIZE - 3, spawnCenterX + 0.85)),
      y: Math.max(2, Math.min(GRID_SIZE - 3, spawnCenterY + 0.65)),
      vx: 0,
      vy: 0,
      heading: 0,
      name: DRONE_NAMES[Math.floor(Math.random() * DRONE_NAMES.length)],
      tier: "adult",
      size: bSize * 0.84,
      hunger: 100,
      thirst: 100,
      health: bHp * 10,
      maxHealth: bHp * 10,
      subspecies: sub,
      vocalTimer: Math.random() * 200 + 100,
      isMatriarch: false,
      homeNest: { x: spawnCenterX, y: spawnCenterY },
      gestation: 0,
      thought: `Standing guard at the ${sub} nest while the Matriarch provisions the stockpile.`,
      state: "idle",
      age: 20000 * (0.68 + Math.random() * 0.08),
      maxAge: 20000,
      skills: { hunting: 85, communication: 80, survival: 95 },
      mass: pDefaults.mass * 0.88,
      strikePower: (pDefaults.baseDamage / 20) * 1.05,
      armorDensity: pDefaults.armorRating * 1.1,
      paleoData: createPaleoDataObject(sub),
      paleoEntry: findPaleoEntry(sub),
      mutationLog: MutationSystem.generateInitialHistory({
        tier: "adult",
        age: 20000 * 0.7,
        subspecies: sub,
        species: nestDef.species
      }),
      traits: defTraits,
      ...getThresholds(defTraits),
      packId: nestDef.packId,
      packHue: nestDef.packHue,
      packPattern: nestDef.packPattern,
      role: "defender",
      facing: -1,
      species: nestDef.species,
      ...defGenome,
    };
    defenderDino.size = computeDinoOntogeneticSize(defenderDino).size;
    initialDinos.push(defenderDino);

    // 2. Starting nest egg batch: paleontology-grounded clutch size per species with staggered organic hatch times!
    const clutchProfile = getSpeciesScientificClutchInfo(alphaDino.subspecies, alphaDino.species);
    const clutchSpan = Math.max(0, clutchProfile.maxEggs - clutchProfile.minEggs);
    const initialClutchCount = clutchProfile.minEggs + Math.floor(Math.random() * (clutchSpan + 1));
    const eggPositions = computeClutchEggPositions(
      nestDef.x,
      nestDef.y,
      nestDef.category,
      initialClutchCount,
      clutchProfile.arrangement,
      alphaDino.subspecies
    );

    const initialClutchGenome = DreamcatcherDNASystem.sampleClutchGenome(alphaDino, alphaDino.matriarchMemoryPool);
    for (let eIdx = 0; eIdx < eggPositions.length; eIdx++) {
      const pos = eggPositions[eIdx];
      // Stagger hatch timers across the clutch (25s to 70s at 60Hz) so unclaimed eggs organically hatch into AI defenders/packmates!
      const organicHatchTicks = 1500 + eIdx * 240 + Math.floor(Math.random() * 900);
      initialEggs.push({
        id: generateId(),
        x: pos.x,
        y: pos.y,
        supporter: getNextEggSupporter(state),
        timer: organicHatchTicks,
        maxTimer: organicHatchTicks,
        packId: nestDef.packId,
        packHue: nestDef.packHue,
        packPattern: nestDef.packPattern,
        species: alphaDino.species,
        subspecies: alphaDino.subspecies,
        size: getSpeciesRealisticEggSize(alphaDino.subspecies, alphaDino.species),
        matriarchMemoryPool: alphaDino.matriarchMemoryPool,
        autoHatchAsAI: true,
        ...(() => {
          const t = generateRandomTraits();
          return { traits: t, ...getThresholds(t) };
        })(),
        ...initialClutchGenome,
      } as any);
    }

    // Seed an initial fresh fish stockpile just beyond the Plesiosaurus lake nest rim so food is clearly visible outside the nest
    if (nestDef.subspecies === 'Plesiosaurus' || nestDef.category === 'lake_dweller') {
      state.prey.push({
        id: generateId(),
        x: spawnCenterX + 1.42,
        y: spawnCenterY + 0.24,
        calories: 95,
        maxCalories: 95,
        health: 0,
        state: 'idle',
        corpseType: 'fish',
        foodCategory: 'fish',
        subspecies: 'Salmon',
        dinoName: 'Fresh Caught Salmon',
        size: 0.72,
        heading: 0,
        decayTicks: 0,
        quality: 1.5,
        isHighQuality: true,
      });
    }
  });

  state.dinos = initialDinos;
  // Keep every species' full paleontology-grounded initial clutch (up to clutchProfile.maxEggs per nest)
  const packEggCounts = new Map<string, number>();
  state.eggs = initialEggs.filter((egg) => {
    const key = String(egg.packId || egg.subspecies || 'default');
    const c = packEggCounts.get(key) || 0;
    const maxForSpecies = getSpeciesScientificClutchInfo(egg.subspecies, egg.species).maxEggs;
    if (c >= maxForSpecies) return false;
    packEggCounts.set(key, c + 1);
    return true;
  });
  ensureDistinctGroupPackHues(state);

  // Immediately focus on the primary Alpha Matriarch (or first living dinosaur) so camera frames the herd
  const primaryDino = initialDinos.find(d => d.isMatriarch) || initialDinos[0];
  if (primaryDino) {
    state.focusedId = primaryDino.id;
    state.cameraX = primaryDino.x;
    state.cameraY = primaryDino.y;
    state.zoom = 4.5;
    state.focusTimer = 900;
  } else {
    state.cameraX = cx;
    state.cameraY = cy;
    state.zoom = 2.0;
  }

  // Start with a migration timer rather than spawning stegos immediately
  state.migrationTimer = Math.floor(Math.random() * 500) + 300;

  // Preserve the live wild animal herds (state.critters) spawned above!
  if (!state.critters) state.critters = [];
  state.season = "SPRING";
  state.temperature = 15;
  state.humidity = 40;
  state.timeOfDay = 8; // start at 8 AM
  state.seasonTimer = 18000;
  state.clouds = [];

  // STEP 1: Spawn geological Rocks, Stones, Boulders, Arches, Caves & Water Source GLBs FIRST
  // Adorn water pools with authentic WATER_01..10 & HERO_06_MultiWaterfall GLB models on their scenic banks
  const waterGlbModels = [
    'WATER_01_Pond',
    'WATER_02_StreamStraight',
    'WATER_03_StreamCurve',
    'WATER_04_StreamCrossings',
    'WATER_05_StreamSplit',
    'WATER_06_StreamEnd',
    'WATER_07_Bank',
    'WATER_08_SmallWaterfall',
    'WATER_09_WaterfallBase',
    'WATER_10_ShallowTile',
    'HERO_06_MultiWaterfall',
  ];
  state.waterPools.forEach((pool, pIdx) => {
    const rimAngle = ((pIdx * 2.35) % (Math.PI * 2));
    const bankDist = (pool.radius || 1.8) + 0.55;
    const bx = pool.x + Math.cos(rimAngle) * bankDist;
    const by = pool.y + Math.sin(rimAngle) * bankDist;
    const chosenWaterModel = pool.isLake
      ? 'HERO_06_MultiWaterfall'
      : waterGlbModels[pIdx % waterGlbModels.length];
    state.rocks.push({
      id: `water_feature_${pIdx}`,
      x: bx,
      y: by,
      size: pool.isLake ? 1.45 : 1.15,
      subType: 'stepping_stone',
      modelName: chosenWaterModel,
    });
  });

  const rockModelCatalog = [
    'ROCK_01_Small',
    'ROCK_02_Medium',
    'ROCK_03_Large',
    'ROCK_04_Flat',
    'ROCK_05_Mossy',
    'ROCK_06_ClusterSmall',
    'ROCK_07_ClusterLarge',
    'ROCK_08_Boulder',
    'ROCK_09_CliffSmall',
    'ROCK_10_CliffMedium',
    'ROCK_11_CliffLarge',
    'ROCK_12_CliffCorner',
    'ROCK_13_Arch',
    'ROCK_14_SteppingStones',
    'ROCK_15_PebblePatch',
    'HERO_03_LargeRockArch',
    'HERO_04_CaveEntrance',
  ];

  // 1A. SCENIC HIGHLAND LANDMARKS (Natural Rock Arches, Cave Overlooks & Outer Escarpment Pillars — widely spaced so characters never get trapped!)
  const tallLegoRockModels = [
    'ROCK_09_CliffSmall',
    'ROCK_10_CliffMedium',
    'ROCK_11_CliffLarge',
    'ROCK_12_CliffCorner',
  ];
  let tallStackClusters = 0;
  let tallAttempts = 0;
  const targetTallStackClusters = 24; // Outer rim / steep escarpment landmarks only, spaced far apart
  while (tallStackClusters < targetTallStackClusters && tallAttempts < 6000) {
    tallAttempts++;
    const rx = 5 + Math.random() * (GRID_SIZE - 10);
    const ry = 5 + Math.random() * (GRID_SIZE - 10);
    const tileX = Math.floor(rx);
    const tileY = Math.floor(ry);
    const tile = grid[tileX]?.[tileY];
    if (!tile || tile.type === 'WATER' || tile.type === 'PUDDLE' || (tile.z || 0) <= 0.1) continue;

    const slope = tile.slopeAngle || 0;
    const distFromCenter = Math.hypot(rx - cx, ry - cy);
    // Only place tall cliff pillars near the outer crater rim or very steep escarpments, with wide 6.5-tile clearance
    if (slope < 0.92 && distFromCenter < craterRadius - 7.5) continue;

    if (state.waterPools.some((p) => Math.hypot(p.x - rx, p.y - ry) < (p.radius || 1.8) + 2.8)) continue;
    if (state.nests && state.nests.some((n) => Math.hypot(n.x - rx, n.y - ry) < 4.5)) continue;
    if (state.burrows.some((b) => Math.hypot(b.x - rx, b.y - ry) < 3.2)) continue;
    if (state.rocks.some((r) => (r.stackIndex || 0) === 0 && Math.hypot(r.x - rx, r.y - ry) < 6.5)) continue;

    const stackCount = slope >= 1.25 ? 2 : 1;
    const baseTallSize = 1.08 + Math.random() * 0.25;
    const baseGroupId = generateId();

    for (let s = 0; s < stackCount; s++) {
      const layerSize = Number((baseTallSize * Math.pow(0.92, s)).toFixed(2));
      const chosenTallModel = tallLegoRockModels[(tallStackClusters + s) % tallLegoRockModels.length];
      state.rocks.push({
        id: `${baseGroupId}_lego_${s}`,
        x: rx,
        y: ry,
        size: layerSize,
        subType: 'tall_rock',
        modelName: chosenTallModel,
        stackCount,
        stackIndex: s,
        stackYOffset: Number((s * baseTallSize * 4.4).toFixed(2)),
        slopeAngle: slope,
      });
    }
    tallStackClusters++;
  }

  // 1B. SCENIC HIGHLAND ARCHES, SUNNING SLABS & MOSSY OUTCROPS (Open, navigable terrain features instead of dense rock mazes!)
  const stonePropModels = [
    'HERO_03_LargeRockArch',
    'ROCK_13_Arch',
    'ROCK_04_Flat',
    'ROCK_05_Mossy',
    'ROCK_14_SteppingStones',
    'ROCK_15_PebblePatch',
    'ROCK_01_Small',
    'ROCK_02_Medium',
    'DETAIL_06_Pebbles',
  ];

  let rockCount = 0;
  let attempts = 0;
  const targetRockCount = 140; // Widely spaced scenic landmarks, sunning slabs, arches, and walkable pebble patches
  while (rockCount < targetRockCount && attempts < 14000) {
    attempts++;
    const rx = 4 + Math.random() * (GRID_SIZE - 8);
    const ry = 4 + Math.random() * (GRID_SIZE - 8);
    const tileX = Math.floor(rx);
    const tileY = Math.floor(ry);
    const tile = grid[tileX]?.[tileY];

    if (!tile || tile.type === "WATER" || tile.type === "PUDDLE" || (tile.z || 0) <= -0.25) {
      continue;
    }

    const slope = tile.slopeAngle || 0;
    const isRockyPart =
      tile.biomeZone === 'rocky_peaks' ||
      tile.type === 'BADLANDS' ||
      slope >= 0.45 ||
      (tile.z || 0) >= 4.5;

    if (!isRockyPart && Math.random() < 0.78) continue;

    let nearWaterTile = false;
    for (let wx = -1; wx <= 1 && !nearWaterTile; wx++) {
      for (let wy = -1; wy <= 1; wy++) {
        const nt = grid[tileX + wx]?.[tileY + wy];
        if (nt && (nt.type === "WATER" || nt.type === "PUDDLE")) {
          nearWaterTile = true;
          break;
        }
      }
    }
    if (nearWaterTile || state.waterPools.some((p) => Math.hypot(p.x - rx, p.y - ry) < (p.radius || 1.8) + 1.8)) {
      continue;
    }
    if (state.nests && state.nests.some((n) => Math.hypot(n.x - rx, n.y - ry) < 3.8)) continue;
    if (state.burrows.some((b) => Math.hypot(b.x - rx, b.y - ry) < 2.5)) continue;

    // Wide 4.6-tile minimum spacing so rock formations never form a maze or pinch point
    const minRockSpacing = isRockyPart ? 4.6 : 5.5;
    if (state.rocks.some((r) => Math.hypot(r.x - rx, r.y - ry) < minRockSpacing)) continue;

    let subType: Rock['subType'] = 'stone';
    let explicitModelName: string;
    const rockRand = Math.random();
    if (isRockyPart && rockRand < 0.24) {
      // Scenic walkable Rock Arches & Flat Sunning Slabs in the highland ridges
      subType = 'stone';
      explicitModelName = ['HERO_03_LargeRockArch', 'ROCK_13_Arch', 'ROCK_04_Flat', 'ROCK_05_Mossy'][rockCount % 4];
    } else if (rockRand < 0.58) {
      subType = 'stone';
      explicitModelName = ['ROCK_04_Flat', 'ROCK_05_Mossy', 'ROCK_01_Small', 'ROCK_02_Medium'][rockCount % 4];
    } else {
      subType = 'pebbles';
      explicitModelName = ['ROCK_14_SteppingStones', 'ROCK_15_PebblePatch', 'DETAIL_06_Pebbles'][rockCount % 3];
    }

    state.rocks.push({
      id: generateId(),
      x: rx,
      y: ry,
      size:
        explicitModelName.includes('Arch')
          ? 1.25 + Math.random() * 0.25
          : subType === 'stone'
            ? Math.random() * 0.28 + 0.80
            : Math.random() * 0.28 + 0.85,
      subType,
      modelName: explicitModelName || stonePropModels[rockCount % stonePropModels.length],
      slopeAngle: tile.slopeAngle || 0,
    });
    rockCount++;
  }

  // STEP 2: Smart, Abundant Natural Prop Generation (4x Larger 256x256 Map:
  // - Dense areas of grass in Lush Meadow, Valley Basins, Oases & Forests
  // - Plains & Desert are bare/lacking vegetation EXCEPT inside Oases around water
  // - Smart tree placements where Saplings grow outward around parent trees)
  const allEightFlowerModels = [
    'FLOWER_01_WhiteCluster',
    'FLOWER_02_YellowCluster',
    'FLOWER_03_PurpleSpikes',
    'FLOWER_04_BlueBells',
    'FLOWER_05_RedWildflower',
    'FLOWER_06_TinyWildflowers',
    'FLOWER_07_TallFlowerCluster',
    'FLOWER_08_MixedFlowers',
  ];
  const mushroomModels = [
    'MUSH_01_RedSmall',
    'MUSH_02_RedCluster',
    'MUSH_03_BrownSmall',
    'MUSH_04_BrownCluster',
    'MUSH_05_TallThin',
    'MUSH_06_FlatCap',
    'MUSH_07_RoundCluster',
    'MUSH_08_ShelfFungus',
    'MUSH_09_GlowingCluster',
    'MUSH_10_LogMushrooms',
  ];
  const grassPlantModels = [
    'PLANT_01_GrassShort',
    'PLANT_02_GrassMedium',
    'PLANT_03_GrassTall',
    'PLANT_04_GrassSparse',
    'PLANT_05_GrassDense',
    'PLANT_06_WildTuft',
  ];
  const groundClearingModels = [
    'GROUND_01_ForestClearing',
    'GROUND_02_MudPatch',
    'GROUND_03_GravelPatch',
    'GROUND_04_ForestFloor',
    'GROUND_05_SandyGround',
  ];

  const pushFloraNode = (
    fx: number,
    fy: number,
    fType: Tree['type'],
    fSize: number,
    explicitModel?: string,
    minTreeSpacingOverride?: number,
    parentTreeId?: string
  ): string | null => {
    const ftx = Math.floor(fx);
    const fty = Math.floor(fy);
    const fTile = grid[ftx]?.[fty];
    if (!fTile) return null;
    const fDist = Math.hypot(fx - cx, fy - cy);
    if (fDist >= craterRadius - 3.5) return null;
    if (fTile.type === 'CRATER') return null;

    // Desert lacks vegetation EXCEPT inside an Oasis around water!
    if (fTile.biomeZone === 'desert' && fType !== 'lily_pad') {
      return null;
    }

    // Strict Water, Reef & Shoreline Prop Rules:
    if (fType === 'lily_pad') {
      const inPool = state.waterPools.some((wp) => Math.hypot(wp.x - fx, wp.y - fy) <= (wp.radius || 1.8) + 0.35);
      if (!inPool && fTile.type !== 'WATER' && fTile.type !== 'REEF' && fTile.type !== 'PUDDLE') return null;
    } else if (fType === 'grass' || fType === 'flower') {
      // Allow grass and shore flowers on REEF tiles and right up to the water's edge!
      if (fTile.type === 'WATER' || fTile.type === 'PUDDLE') return null;
      if (state.waterPools.some((wp) => Math.hypot(wp.x - fx, wp.y - fy) < (wp.radius || 1.8) - 0.15)) return null;
    } else {
      if (fTile.type === 'WATER' || fTile.type === 'PUDDLE' || (fTile.z || 0) <= -0.46) return null;
      for (let wx = -1; wx <= 1; wx++) {
        for (let wy = -1; wy <= 1; wy++) {
          const nt = grid[ftx + wx]?.[fty + wy];
          if (nt && (nt.type === 'WATER' || nt.type === 'PUDDLE')) return null;
        }
      }
      if (state.waterPools.some((wp) => Math.hypot(wp.x - fx, wp.y - fy) < (wp.radius || 1.8) + 0.95)) return null;
    }

    // Boost grass height in grassy areas near water, along the reef, and in tall-grass meadow patches!
    let effectiveSize = fSize;
    let effectiveModel = explicitModel;
    if (fType === 'grass') {
      const nearPool = state.waterPools.some((wp) => Math.hypot(wp.x - fx, wp.y - fy) <= (wp.radius || 1.8) + 6.5);
      let nearWaterGrid = fTile.type === 'REEF' || fTile.biomeZone === 'oasis' || fTile.biomeZone === 'riparian';
      if (!nearWaterGrid) {
        for (let wx = -2; wx <= 2 && !nearWaterGrid; wx++) {
          for (let wy = -2; wy <= 2; wy++) {
            const nt = grid[ftx + wx]?.[fty + wy];
            if (nt && (nt.type === 'WATER' || nt.type === 'REEF')) {
              nearWaterGrid = true;
              break;
            }
          }
        }
      }
      if (nearPool || nearWaterGrid) {
        effectiveSize = Math.max(fSize * 1.48, 1.42 + Math.random() * 0.52);
        if (!effectiveModel || effectiveModel === 'PLANT_01_GrassShort' || effectiveModel === 'PLANT_04_GrassSparse') {
          effectiveModel = Math.random() < 0.62 ? 'PLANT_03_GrassTall' : 'PLANT_05_GrassDense';
        }
      } else if (
        (fTile.biomeZone === 'lush_meadow' || fTile.biomeZone === 'valley_basin' || fTile.type === 'JUNGLE') &&
        ((ftx * 13 + fty * 7) % 3 !== 0)
      ) {
        effectiveSize = fSize * (1.26 + Math.random() * 0.34);
      }
    }

    const isMajorTree =
      fType === 'oak' || fType === 'pine' || fType === 'birch' || fType === 'wide_canopy' || fType === 'ancient_tree';
    if (fTile.type === 'ROCK' && isMajorTree) return null;
    if (state.nests && state.nests.some((n) => Math.hypot(n.x - fx, n.y - fy) < 2.1)) return null;
    if (state.burrows.some((b) => Math.hypot(b.x - fx, b.y - ryCheck(fy, b.y)) < 1.2)) return null;
    if (isMajorTree && state.rocks.some((r) => Math.hypot(r.x - fx, r.y - fy) < 0.95)) return null;
    const minSpacing =
      minTreeSpacingOverride !== undefined
        ? minTreeSpacingOverride
        : isMajorTree
          ? 1.05
          : 0.17;
    if (state.trees.some((t) => Math.hypot(t.x - fx, t.y - fy) < minSpacing)) return null;

    const plantType = fType as string;
    const isEdible = [
      'melon_patch', 'berry_bush', 'sapling', 'broadleaf', 'fern', 'bush',
      'clover', 'mushroom', 'grass', 'flower', 'seed_debris', 'moss_patch',
      'fallen_tree', 'hollow_log'
    ].includes(plantType);

    const isHighQuality = isEdible && Math.random() < 0.26;
    const hasSpiritPower = isHighQuality && Math.random() < 0.42;
    const baseCal = getFloraBaseCalories(plantType);
    const maxCal = isHighQuality ? Math.round(baseCal * 1.25) : baseCal;
    const structStats = PhysicsEngine.getTreeStructuralStats({
      type: fType,
      size: effectiveSize,
      modelName: effectiveModel,
    });
    const newId = generateId();

    state.trees.push({
      id: newId,
      x: fx,
      y: fy,
      size: effectiveSize,
      type: fType,
      modelName: effectiveModel,
      calories: isEdible ? maxCal : undefined,
      maxCalories: isEdible ? maxCal : undefined,
      isHighQuality: isEdible ? isHighQuality : undefined,
      quality: isEdible ? (isHighQuality ? 2 : 1) : undefined,
      hasSpiritPower: hasSpiritPower || undefined,
      spiritValue: hasSpiritPower ? 24 : undefined,
      growthStage: fType === 'sapling' ? 1 : 2,
      regenTimer: 0,
      health: structStats.maxHealth,
      maxHealth: structStats.maxHealth,
      treeMass: structStats.treeMass,
      parentTreeId,
    });
    return newId;
  };
  const ryCheck = (fyVal: number, byVal: number) => byVal;

  // Helper: Spawn 2 to 4 saplings growing outward around a newly placed parent tree!
  const spawnSaplingRingAroundTree = (parentId: string, px: number, py: number, count: number) => {
    for (let s = 0; s < count; s++) {
      const sAng = (s / count) * Math.PI * 2 + Math.random() * 0.55;
      const sDist = 1.28 + Math.random() * 0.95;
      const sx = px + Math.cos(sAng) * sDist;
      const sy = py + Math.sin(sAng) * sDist;
      const saplingModel = s % 2 === 0 ? 'TREE_10_Sapling' : 'TREE_09_YoungTree';
      pushFloraNode(sx, sy, 'sapling', 0.72 + Math.random() * 0.34, saplingModel, 0.48, parentId);
    }
  };

  let flowerCycleIdx = 0;
  let mushCycleIdx = 0;
  let grassCycleIdx = 0;
  let groundCycleIdx = 0;
  let anchorAttempts = 0;
  const targetTotalVegetation = 13500; // Abundant lush grass carpets, wildflower beds, shrubs, and denser forests across meadows, plains, alpine ridges, oases, and woodlands

  // First: Populate lush Oasis rings around every water pool (especially visible in Plains and Desert!)
  for (let pIdx = 0; pIdx < state.waterPools.length; pIdx++) {
    const pool = state.waterPools[pIdx];
    const pRad = pool.radius || 2.0;
    const oasisTrees = pool.isLake ? 12 : 7;
    for (let t = 0; t < oasisTrees; t++) {
      const ang = (t / oasisTrees) * Math.PI * 2 + (pIdx * 0.4);
      const dist = pRad + 1.45 + Math.random() * 1.8;
      const ox = pool.x + Math.cos(ang) * dist;
      const oy = pool.y + Math.sin(ang) * dist;
      const oasisTreeModel = t % 2 === 0 ? 'TREE_11_WideCanopy' : 'TREE_02_OakMedium';
      const parentId = pushFloraNode(ox, oy, t % 2 === 0 ? 'wide_canopy' : 'oak', 1.05 + Math.random() * 0.28, oasisTreeModel, 0.95);
      if (parentId) {
        spawnSaplingRingAroundTree(parentId, ox, oy, 2);
      }
    }
    const oasisGrassPatches = pool.isLake ? 96 : 56;
    for (let g = 0; g < oasisGrassPatches; g++) {
      const ang = (g / oasisGrassPatches) * Math.PI * 2 + Math.random() * 0.25;
      const dist = pRad + 0.35 + Math.random() * 4.5;
      const gx = pool.x + Math.cos(ang) * dist;
      const gy = pool.y + Math.sin(ang) * dist;
      const isOasisBush = g % 6 === 0;
      const isOasisFlower = g % 5 === 2;
      pushFloraNode(
        gx,
        gy,
        isOasisBush ? 'berry_bush' : isOasisFlower ? 'flower' : 'grass',
        0.95 + Math.random() * 0.35,
        isOasisBush
          ? 'PLANT_10_SmallBush'
          : isOasisFlower
            ? allEightFlowerModels[(flowerCycleIdx++) % allEightFlowerModels.length]
            : grassPlantModels[(grassCycleIdx++) % grassPlantModels.length],
        0.17
      );
    }
  }

  while (state.trees.length < targetTotalVegetation && anchorAttempts < 160000) {
    anchorAttempts++;
    const tx = 4 + Math.random() * (GRID_SIZE - 8);
    const ty = 4 + Math.random() * (GRID_SIZE - 8);
    const distToCenter = Math.hypot(tx - cx, ty - cy);
    const tile = grid[Math.floor(tx)]?.[Math.floor(ty)];

    if (!tile || distToCenter >= craterRadius - 3.8) continue;
    // Skip Desert completely (except Oasis tiles around water)
    if (tile.biomeZone === 'desert') continue;
    const isGrassTile =
      tile.type === 'JUNGLE' ||
      tile.type === 'REEF' ||
      tile.biomeZone === 'oasis' ||
      tile.biomeZone === 'plains' ||
      (tile.type === 'DIRT' && (tile.grassStage || 0) > 0);
    if (!isGrassTile) continue;

    const biome = tile.biomeZone || 'lush_meadow';
    const r = Math.random();

    if (biome === 'pine_forest') {
      if (r < 0.36) {
        // SMART PINE TAIGA CLUSTER: Multi-Tree Conifer Stand + Saplings + Pinecones, Ferns & Large Stealth Grass Bed
        const standTreeCount = 1 + (anchorAttempts % 2);
        for (let st = 0; st < standTreeCount; st++) {
          const stAng = st === 0 ? 0 : Math.random() * Math.PI * 2;
          const stDist = st === 0 ? 0 : 1.35 + Math.random() * 0.95;
          const ptx = tx + Math.cos(stAng) * stDist;
          const pty = ty + Math.sin(stAng) * stDist;
          const pineModel = [
            'TREE_04_PineLarge',
            'TREE_05_PineMedium',
            'TREE_06_PineSmall',
            'HERO_02_GiantPine',
          ][(anchorAttempts + st) % 4];
          const pineType: Tree['type'] = pineModel === 'HERO_02_GiantPine' ? 'ancient_tree' : 'pine';
          const parentId = pushFloraNode(ptx, pty, pineType, 1.08 + Math.random() * 0.38, pineModel);
          if (parentId && st === 0) {
            spawnSaplingRingAroundTree(parentId, ptx, pty, 2 + (anchorAttempts % 2));
            const underPineProps: Array<{ type: Tree['type']; model: string; dist: number }> = [
              { type: 'seed_debris', model: 'DETAIL_04_PineCones', dist: 0.65 },
              { type: 'seed_debris', model: 'DETAIL_04_PineCones', dist: 0.85 },
              { type: 'seed_debris', model: 'DETAIL_03_TwigCluster', dist: 0.78 },
              { type: 'seed_debris', model: 'DETAIL_07_BarkDebris', dist: 0.72 },
              { type: 'fern', model: anchorAttempts % 2 === 0 ? 'PLANT_07_FernSmall' : 'PLANT_08_FernLarge', dist: 1.05 },
              { type: 'moss_patch', model: 'PLANT_11_MossPatch', dist: 0.92 },
            ];
            for (let s = 0; s < underPineProps.length; s++) {
              const p = underPineProps[s];
              const sAng = (s / underPineProps.length) * Math.PI * 2 + Math.random() * 0.45;
              const sDist = p.dist + Math.random() * 0.35;
              pushFloraNode(ptx + Math.cos(sAng) * sDist, pty + Math.sin(sAng) * sDist, p.type, 0.88 + Math.random() * 0.25, p.model, 0.22);
            }
            for (let g = 0; g < 14; g++) {
              const gAng = (g / 14) * Math.PI * 2 + Math.random() * 0.4;
              const gDist = 0.55 + Math.random() * 1.55;
              pushFloraNode(ptx + Math.cos(gAng) * gDist, pty + Math.sin(gAng) * gDist, 'grass', 0.98 + Math.random() * 0.35, grassPlantModels[(grassCycleIdx++) % grassPlantModels.length], 0.17);
            }
          }
        }
      } else {
        // Dense Pine Forest Stealth Grass Beds, Shrubs & Ferns (22-28 tufts per cluster)
        const patchCount = 22 + (anchorAttempts % 7);
        for (let g = 0; g < patchCount; g++) {
          const gAng = (g / patchCount) * Math.PI * 2 + Math.random() * 0.55;
          const gDist = g === 0 ? 0 : 0.20 + Math.random() * 2.05;
          const isFern = g % 5 === 0 && Math.random() < 0.5;
          const isShrub = !isFern && g % 8 === 3 && Math.random() < 0.45;
          pushFloraNode(
            tx + Math.cos(gAng) * gDist,
            ty + Math.sin(gAng) * gDist,
            isFern ? 'fern' : isShrub ? 'berry_bush' : 'grass',
            0.96 + Math.random() * 0.36,
            isFern ? 'PLANT_07_FernSmall' : isShrub ? 'PLANT_10_SmallBush' : grassPlantModels[(grassCycleIdx++) % grassPlantModels.length],
            0.17
          );
        }
      }
    } else if (biome === 'oak_forest') {
      if (r < 0.35) {
        // SMART OAK WOODLAND CLUSTER: Multi-Tree Canopy Oak Stand + Saplings + Acorns, Roots & Large Grass Bed
        const standTreeCount = 1 + (anchorAttempts % 2);
        for (let st = 0; st < standTreeCount; st++) {
          const stAng = st === 0 ? 0 : Math.random() * Math.PI * 2;
          const stDist = st === 0 ? 0 : 1.4 + Math.random() * 0.95;
          const otx = tx + Math.cos(stAng) * stDist;
          const oty = ty + Math.sin(stAng) * stDist;
          const oakModel = [
            'TREE_01_OakSmall',
            'TREE_02_OakMedium',
            'TREE_03_OakLarge',
            'TREE_11_WideCanopy',
            'HERO_01_AncientTree',
          ][(anchorAttempts + st) % 5];
          const oakType: Tree['type'] =
            oakModel === 'HERO_01_AncientTree'
              ? 'ancient_tree'
              : oakModel === 'TREE_11_WideCanopy'
                ? 'wide_canopy'
                : 'oak';
          const parentId = pushFloraNode(otx, oty, oakType, 1.12 + Math.random() * 0.38, oakModel);
          if (parentId && st === 0) {
            spawnSaplingRingAroundTree(parentId, otx, oty, 2 + (anchorAttempts % 3));
            const underOakProps: Array<{ type: Tree['type']; model: string; dist: number }> = [
              { type: 'seed_debris', model: 'DETAIL_05_AcornsSeeds', dist: 0.62 },
              { type: 'seed_debris', model: 'DETAIL_05_AcornsSeeds', dist: 0.82 },
              { type: 'seed_debris', model: 'DETAIL_01_LeafPile', dist: 0.75 },
              { type: 'seed_debris', model: 'DETAIL_02_FallenBranch', dist: 0.95 },
              { type: 'root_cluster', model: anchorAttempts % 2 === 0 ? 'TREE_19_RootCluster' : 'TREE_20_ExposedRoots', dist: 0.55 },
              { type: 'berry_bush', model: 'PLANT_10_SmallBush', dist: 1.15 },
            ];
            for (let s = 0; s < underOakProps.length; s++) {
              const p = underOakProps[s];
              const sAng = (s / underOakProps.length) * Math.PI * 2 + Math.random() * 0.45;
              const sDist = p.dist + Math.random() * 0.35;
              pushFloraNode(otx + Math.cos(sAng) * sDist, oty + Math.sin(sAng) * sDist, p.type, 0.9 + Math.random() * 0.25, p.model, 0.22);
            }
            for (let g = 0; g < 15; g++) {
              const gAng = (g / 15) * Math.PI * 2 + Math.random() * 0.4;
              const gDist = 0.55 + Math.random() * 1.65;
              pushFloraNode(otx + Math.cos(gAng) * gDist, oty + Math.sin(gAng) * gDist, 'grass', 0.98 + Math.random() * 0.35, grassPlantModels[(grassCycleIdx++) % grassPlantModels.length], 0.17);
            }
          }
        }
      } else if (r < 0.43) {
        // Fallen Log & Decomposer Mushroom + Bark Debris Cluster
        const logModel = [
          'TREE_16_FallenLogSmall',
          'TREE_17_FallenLogLarge',
          'TREE_18_HollowLog',
          'HERO_05_FallenGiantLog',
        ][anchorAttempts % 4];
        if (pushFloraNode(tx, ty, logModel === 'TREE_18_HollowLog' ? 'hollow_log' : 'fallen_tree', 1.08, logModel)) {
          pushFloraNode(tx + 0.55, ty + 0.35, 'mushroom', 0.9, 'MUSH_10_LogMushrooms', 0.22);
          pushFloraNode(tx - 0.5, ty - 0.35, 'mushroom', 0.88, 'MUSH_08_ShelfFungus', 0.22);
          pushFloraNode(tx + 0.35, ty - 0.65, 'seed_debris', 0.88, 'DETAIL_07_BarkDebris', 0.22);
          pushFloraNode(
            tx - 0.65,
            ty + 0.55,
            'mushroom',
            0.88,
            mushroomModels[(mushCycleIdx++) % mushroomModels.length],
            0.22
          );
        }
      } else {
        // Dense Oak Clearing Stealth Grass Beds, Wildflowers, Shrubs & Clover Carpet (22-28 items per cluster)
        const patchCount = 22 + (anchorAttempts % 7);
        for (let g = 0; g < patchCount; g++) {
          const gAng = (g / patchCount) * Math.PI * 2 + Math.random() * 0.55;
          const gDist = g === 0 ? 0 : 0.20 + Math.random() * 2.05;
          const useClover = g % 5 === 1 && Math.random() < 0.45;
          const useFlower = !useClover && g % 4 === 2 && Math.random() < 0.45;
          const useShrub = !useClover && !useFlower && g % 7 === 3 && Math.random() < 0.45;
          pushFloraNode(
            tx + Math.cos(gAng) * gDist,
            ty + Math.sin(gAng) * gDist,
            useClover ? 'clover' : useFlower ? 'flower' : useShrub ? 'berry_bush' : 'grass',
            0.96 + Math.random() * 0.36,
            useClover
              ? 'PLANT_12_CloverCover'
              : useFlower
                ? allEightFlowerModels[(flowerCycleIdx++) % allEightFlowerModels.length]
                : useShrub
                  ? 'PLANT_10_SmallBush'
                  : grassPlantModels[(grassCycleIdx++) % grassPlantModels.length],
            0.17
          );
        }
      }
    } else if (biome === 'birch_grove') {
      if (r < 0.35) {
        // SMART BIRCH GROVE CLUSTER: Multi-Tree Silver Birch Stand + Saplings + Ferns, Wildflowers & Dense Grass Bed
        const standTreeCount = 1 + (anchorAttempts % 2);
        for (let st = 0; st < standTreeCount; st++) {
          const stAng = st === 0 ? 0 : Math.random() * Math.PI * 2;
          const stDist = st === 0 ? 0 : 1.3 + Math.random() * 0.9;
          const btx = tx + Math.cos(stAng) * stDist;
          const bty = ty + Math.sin(stAng) * stDist;
          const birchModel = ['TREE_07_BirchMedium', 'TREE_08_BirchCluster'][(anchorAttempts + st) % 2];
          const parentId = pushFloraNode(btx, bty, 'birch', 1.05 + Math.random() * 0.35, birchModel);
          if (parentId && st === 0) {
            spawnSaplingRingAroundTree(parentId, btx, bty, 2 + (anchorAttempts % 2));
            const underBirchProps: Array<{ type: Tree['type']; model: string; dist: number }> = [
              { type: 'seed_debris', model: 'DETAIL_01_LeafPile', dist: 0.65 },
              { type: 'seed_debris', model: 'DETAIL_02_FallenBranch', dist: 0.82 },
              { type: 'seed_debris', model: 'DETAIL_05_AcornsSeeds', dist: 0.72 },
              { type: 'fern', model: 'PLANT_08_FernLarge', dist: 0.95 },
              { type: 'clover', model: 'PLANT_12_CloverCover', dist: 1.05 },
            ];
            for (let s = 0; s < underBirchProps.length; s++) {
              const p = underBirchProps[s];
              const sAng = (s / underBirchProps.length) * Math.PI * 2 + Math.random() * 0.5;
              const sDist = p.dist + Math.random() * 0.32;
              pushFloraNode(btx + Math.cos(sAng) * sDist, bty + Math.sin(sAng) * sDist, p.type, 0.9 + Math.random() * 0.25, p.model, 0.22);
            }
            for (let g = 0; g < 14; g++) {
              const gAng = (g / 14) * Math.PI * 2 + Math.random() * 0.4;
              const gDist = 0.55 + Math.random() * 1.55;
              pushFloraNode(btx + Math.cos(gAng) * gDist, bty + Math.sin(gAng) * gDist, 'grass', 0.98 + Math.random() * 0.35, grassPlantModels[(grassCycleIdx++) % grassPlantModels.length], 0.17);
            }
          }
        }
      } else {
        // Dense Birch Meadow Grass Beds & Wildflower Patches (22-28 items per cluster)
        const patchCount = 22 + (anchorAttempts % 7);
        for (let g = 0; g < patchCount; g++) {
          const gAng = (g / patchCount) * Math.PI * 2 + Math.random() * 0.55;
          const gDist = g === 0 ? 0 : 0.20 + Math.random() * 2.05;
          const isFlower = g % 3 === 1 && Math.random() < 0.55;
          pushFloraNode(
            tx + Math.cos(gAng) * gDist,
            ty + Math.sin(gAng) * gDist,
            isFlower ? 'flower' : 'grass',
            0.96 + Math.random() * 0.35,
            isFlower
              ? allEightFlowerModels[(flowerCycleIdx++) % allEightFlowerModels.length]
              : grassPlantModels[(grassCycleIdx++) % grassPlantModels.length],
            0.17
          );
        }
      }
    } else {
      // LUSH MEADOW, PLAINS, VALLEY BASIN, ALPINE ROCKY PEAKS, OASIS & RIPARIAN:
      // Wide, abundant stealth grass beds (64%), dense wildflower patches (22%), foraging bushes surrounded by grass (9%), and scattered trees/groves (5%)
      if (r < 0.64) {
        const grassClusterCount = 24 + (anchorAttempts % 9);
        for (let g = 0; g < grassClusterCount; g++) {
          const gAng = (g / grassClusterCount) * Math.PI * 2 + Math.random() * 0.48;
          const gDist = g === 0 ? 0 : 0.18 + Math.random() * 2.25;
          const gx = tx + Math.cos(gAng) * gDist;
          const gy = ty + Math.sin(gAng) * gDist;
          const useClover = g % 6 === 5 && Math.random() < 0.35;
          const chosenGrass = useClover
            ? 'PLANT_12_CloverCover'
            : grassPlantModels[(grassCycleIdx++) % grassPlantModels.length];
          pushFloraNode(gx, gy, useClover ? 'clover' : 'grass', 0.98 + Math.random() * 0.42, chosenGrass, 0.17);
        }
      } else if (r < 0.86) {
        // Dense Wildflower Patch (16-22 flowers clustered in a vibrant patch + companion tall grass tufts)
        const primaryFlower = allEightFlowerModels[(flowerCycleIdx++) % allEightFlowerModels.length];
        if (pushFloraNode(tx, ty, 'flower', 0.96 + Math.random() * 0.28, primaryFlower, 0.17)) {
          const bouquetCount = 16 + (anchorAttempts % 7);
          for (let s = 0; s < bouquetCount; s++) {
            const sAng = (s / bouquetCount) * Math.PI * 2 + Math.random() * 0.45;
            const sDist = 0.20 + Math.random() * 1.85;
            const sx = tx + Math.cos(sAng) * sDist;
            const sy = ty + Math.sin(sAng) * sDist;
            if (s < Math.ceil(bouquetCount * 0.68)) {
              const companionFlower = allEightFlowerModels[(flowerCycleIdx++) % allEightFlowerModels.length];
              pushFloraNode(sx, sy, 'flower', 0.90 + Math.random() * 0.26, companionFlower, 0.17);
            } else {
              pushFloraNode(sx, sy, 'grass', 0.98 + Math.random() * 0.32, grassPlantModels[(grassCycleIdx++) % grassPlantModels.length], 0.17);
            }
          }
        }
      } else if (r < 0.95) {
        const forageType: Tree['type'] =
          biome === 'riparian' || biome === 'valley_basin'
            ? anchorAttempts % 2 === 0
              ? 'fern'
              : 'berry_bush'
            : anchorAttempts % 3 === 0
              ? 'melon_patch'
              : 'berry_bush';
        const forageModel =
          forageType === 'fern'
            ? 'PLANT_08_FernLarge'
            : forageType === 'melon_patch'
              ? 'PLANT_09_Broadleaf'
              : 'PLANT_10_SmallBush';
        if (pushFloraNode(tx, ty, forageType, 0.96, forageModel, 0.26)) {
          for (let s = 0; s < 14; s++) {
            const sAng = (s / 14) * Math.PI * 2 + Math.random() * 0.5;
            const sDist = 0.32 + Math.random() * 1.65;
            pushFloraNode(
              tx + Math.cos(sAng) * sDist,
              ty + Math.sin(sAng) * sDist,
              s % 5 === 0 ? 'bush' : 'grass',
              0.98 + Math.random() * 0.32,
              s % 5 === 0 ? 'PLANT_10_SmallBush' : grassPlantModels[(grassCycleIdx++) % grassPlantModels.length],
              0.17
            );
          }
        }
      } else {
        // Meadow & Plains Tree Groves with Saplings growing outward, Acorns, Roots & Stealth Grass Ring
        const treeRoll = anchorAttempts % 5;
        const treeModel =
          treeRoll === 0
            ? 'HERO_01_AncientTree'
            : treeRoll === 1
              ? 'TREE_11_WideCanopy'
              : treeRoll === 2
                ? 'TREE_02_OakMedium'
                : treeRoll === 3
                  ? 'TREE_07_BirchMedium'
                  : 'TREE_01_OakSmall';
        const treeType: Tree['type'] =
          treeRoll === 0
            ? 'ancient_tree'
            : treeRoll === 1
              ? 'wide_canopy'
              : treeRoll === 3
                ? 'birch'
                : 'oak';
        const parentId = pushFloraNode(
          tx,
          ty,
          treeType,
          treeRoll === 0 ? 1.32 : 1.12 + Math.random() * 0.25,
          treeModel
        );
        if (parentId) {
          spawnSaplingRingAroundTree(parentId, tx, ty, 3);
          pushFloraNode(tx + 0.72, ty + 0.35, 'seed_debris', 0.9, 'DETAIL_05_AcornsSeeds', 0.28);
          pushFloraNode(tx - 0.65, ty + 0.45, 'root_cluster', 0.92, 'TREE_20_ExposedRoots', 0.28);
          for (let s = 0; s < 8; s++) {
            const sAng = (s / 8) * Math.PI * 2 + Math.random() * 0.4;
            const sDist = 0.75 + Math.random() * 1.35;
            pushFloraNode(
              tx + Math.cos(sAng) * sDist,
              ty + Math.sin(sAng) * sDist,
              'grass',
              0.98 + Math.random() * 0.34,
              grassPlantModels[(grassCycleIdx++) % grassPlantModels.length],
              0.23
            );
          }
        }
      }
    }
  }

  // Spawn floating Lily Pads & colorful Water Flowers inside water pools near the shore,
  // plus Tall Shoreline Grass & Reef Grass along the water's edge and reef tiles!
  const shoreGrassModels = ['PLANT_03_GrassTall', 'PLANT_05_GrassDense', 'PLANT_06_WildTuft', 'PLANT_02_GrassMedium'];
  const waterFlowerModels = [
    'WATER_FLOWER_PINK',
    'WATER_FLOWER_YELLOW',
    'WATER_FLOWER_WHITE',
    'WATER_FLOWER_MAGENTA',
    'WATER_FLOWER_VIOLET',
    'PLANT_12_CloverCover',
  ];
  for (let pIdx = 0; pIdx < state.waterPools.length; pIdx++) {
    const pool = state.waterPools[pIdx];
    const poolRad = pool.radius || 2.0;

    // 1. Lily Pads & Colorful Water Flowers concentrated near the shoreline of each water body
    const targetLilyPads = pool.isLake ? 34 : 16;
    for (let lp = 0; lp < targetLilyPads; lp++) {
      const lAng = (lp / targetLilyPads) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      // Concentrate along the shallow shore shelf (65% to 98% of pool radius)
      const minR = Math.max(0.35, poolRad * 0.52);
      const maxR = Math.max(minR + 0.25, poolRad - 0.12);
      const lDist = minR + Math.random() * (maxR - minR);
      const lx = pool.x + Math.cos(lAng) * lDist;
      const ly = pool.y + Math.sin(lAng) * lDist;
      pushFloraNode(
        lx,
        ly,
        'lily_pad',
        0.82 + Math.random() * 0.48,
        waterFlowerModels[lp % waterFlowerModels.length],
        0.28
      );
    }

    // 2. Tall Shoreline Grass Tufts ringing the water's edge
    const shoreGrassCount = pool.isLake ? 56 : 30;
    for (let sg = 0; sg < shoreGrassCount; sg++) {
      const sAng = (sg / shoreGrassCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.22;
      const sDist = poolRad + 0.16 + Math.random() * 1.45;
      const sx = pool.x + Math.cos(sAng) * sDist;
      const sy = pool.y + Math.sin(sAng) * sDist;
      pushFloraNode(
        sx,
        sy,
        'grass',
        1.45 + Math.random() * 0.48,
        shoreGrassModels[sg % shoreGrassModels.length],
        0.22
      );
    }
  }

  // 3. Dedicated Reef Grass & Coastal Water Flower Pass along REEF and shallow shoreline tiles
  for (let rx = 6; rx < GRID_SIZE - 6; rx += 2) {
    for (let ry = 6; ry < GRID_SIZE - 6; ry += 2) {
      const rTile = grid[rx]?.[ry];
      if (!rTile) continue;
      if (rTile.type === 'REEF') {
        // Spawn tall reef grass tufts and coastal flowers along the reef!
        const tuftCount = 3 + ((rx + ry) % 3);
        for (let k = 0; k < tuftCount; k++) {
          const ox = rx + 0.15 + Math.random() * 1.7;
          const oy = ry + 0.15 + Math.random() * 1.7;
          const isReefWaterFlower = k === 0 && Math.random() < 0.45;
          if (isReefWaterFlower) {
            pushFloraNode(
              ox,
              oy,
              'lily_pad',
              0.85 + Math.random() * 0.38,
              waterFlowerModels[(rx + ry + k) % waterFlowerModels.length],
              0.24
            );
          } else {
            pushFloraNode(
              ox,
              oy,
              'grass',
              1.42 + Math.random() * 0.48,
              shoreGrassModels[(rx + ry + k) % shoreGrassModels.length],
              0.20
            );
          }
        }
      } else if (rTile.type === 'WATER') {
        // Check if this water tile borders land or REEF (shallow nearshore water)
        let bordersShore = false;
        for (let dx = -1; dx <= 1 && !bordersShore; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const nt = grid[rx + dx]?.[ry + dy];
            if (nt && nt.type !== 'WATER') {
              bordersShore = true;
              break;
            }
          }
        }
        if (bordersShore && Math.random() < 0.58) {
          for (let lp = 0; lp < 2; lp++) {
            const lx = rx + 0.2 + Math.random() * 1.6;
            const ly = ry + 0.2 + Math.random() * 1.6;
            pushFloraNode(
              lx,
              ly,
              'lily_pad',
              0.82 + Math.random() * 0.42,
              waterFlowerModels[(rx + ry + lp) % waterFlowerModels.length],
              0.28
            );
          }
        }
      }
    }
  }

  for (let i = 0; i < 8; i++) {
    state.clouds.push({
      id: generateId(),
      x: Math.random() * GRID_SIZE,
      y: Math.random() * GRID_SIZE,
      size: Math.random() * 4 + 1,
      speed: Math.random() * 0.04 + 0.01,
      alpha: Math.random() * 0.15 + 0.05,
    });
  }

  state.weather = "CLEAR";
  state.weatherTimer = 9600;

  state.initialized = true;
  state.speedMultiplier = 1.0;
  state.isHeadless = false;
  state.generation = 1;
  state.topMatriarchLineage = "Gen 1 Alpha";
  state.fitnessGraph = [];
  state.ticks = 0;

  callbacks.addLog("Alberta Crater Ecosystem Initialized", "success");
}

const generateRandomTraits = (): (
  "Faster Metabolism" | "Keener Senses" | "Tough Scales" | "Strong Legs"
)[] => {
  const possible: (
    "Faster Metabolism" | "Keener Senses" | "Tough Scales" | "Strong Legs"
  )[] = ["Faster Metabolism", "Keener Senses", "Tough Scales", "Strong Legs"];
  return possible
    .sort(() => 0.5 - Math.random())
    .slice(0, Math.floor(Math.random() * 3));
};

const getThresholds = (
  traits: (
    "Faster Metabolism" | "Keener Senses" | "Tough Scales" | "Strong Legs"
  )[],
) => {
  let ht = 40 + Math.random() * 20;
  let tt = 20 + Math.random() * 10;
  if (traits.includes("Faster Metabolism")) ht += 15;
  if (traits.includes("Strong Legs")) tt += 10;
  return { hungerThreshold: ht, thirstThreshold: tt };
};

function getTileAt(state: GameState, x: number, y: number): Tile {
  const tx = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(x)));
  const ty = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(y)));
  return state.grid[tx][ty];
}

export function getSpeciesRoleInfo(species: string, subspecies: string, role: Role, isMatriarch: boolean): { title: string; objective: string } {
  const sub = (subspecies || '').toLowerCase();
  
  // Pterodactylus
  if (sub.includes('pterodactyl')) {
    if (isMatriarch || role === 'matriarch') return { title: 'Sky Sovereign', objective: 'Command the rock spires & guide flight thermals' };
    if (role === 'defender') return { title: 'Spire Sentry', objective: 'Defend rookery nests & escort Sky Sovereign' };
    if (role === 'hunter') return { title: 'Dive Fisher', objective: 'Swoop over lake waters to plunge for fresh fish' };
    return { title: 'Thermal Scout', objective: 'Ride wind currents & survey distant feeding waters' };
  }
  
  // Plesiosaurus
  if (sub.includes('plesiosaur')) {
    if (isMatriarch || role === 'matriarch') return { title: 'Abyssal Sire', objective: 'Rule deep trenches & steer pod safety' };
    if (role === 'defender') return { title: 'Reef Warden', objective: 'Ward against Spinosaurus & guard the aquatic nursery' };
    if (role === 'hunter') return { title: 'Trench Pursuer', objective: 'Hunt schooling fish across aquatic channels' };
    return { title: 'Tide Pathfinder', objective: 'Chart safe lake shallows & explore underwater depths' };
  }

  // Spinosaurus
  if (sub.includes('spino')) {
    if (isMatriarch || role === 'matriarch') return { title: 'River Monarch', objective: 'Command waterways & assert wetland supremacy' };
    if (role === 'defender') return { title: 'Sailback Bulwark', objective: 'Guard the water nursery & shield the River Monarch' };
    if (role === 'hunter') return { title: 'Current Stalker', objective: 'Plunge riverbanks & ambush semi-aquatic prey' };
    return { title: 'Shoal Outrider', objective: 'Patrol wetlands & survey distant shallows' };
  }

  // Velociraptor / Raptors
  if (sub.includes('raptor') || sub.includes('veloci')) {
    if (isMatriarch || role === 'matriarch') return { title: 'Alpha Packmaster', objective: 'Coordinate lethal strikes & enforce pack dominance' };
    if (role === 'defender') return { title: 'Talon Enforcer', objective: 'Shield nest clutch & repel intruders from the Alpha' };
    if (role === 'hunter') return { title: 'Flank Striker', objective: 'Dart swiftly to isolate & harvest prey' };
    return { title: 'Swift Outrider', objective: 'Sprint ridges & signal spotted threats' };
  }

  // Tyrannosaurus / Carnivores
  if (species === 'carnivore' || sub.includes('trex') || sub.includes('tyran')) {
    if (isMatriarch || role === 'matriarch') return { title: 'Apex Sovereign', objective: 'Command the hunt & assert crater territory dominance' };
    if (role === 'defender') return { title: 'Crush-Jaw Warden', objective: 'Crush threats to nest eggs & shield Apex Sovereign' };
    if (role === 'hunter') return { title: 'Primal Ravager', objective: 'Ambush heavy prey & provision the pack' };
    return { title: 'Dread Vanguard', objective: 'Track scent plumes & patrol crater borders' };
  }

  // Triceratops
  if (sub.includes('tri') || sub.includes('ceratop')) {
    if (isMatriarch || role === 'matriarch') return { title: 'Tri-Horn Matriarch', objective: 'Guide herd to mineral pastures & crystal streams' };
    if (role === 'defender') return { title: 'Shieldwall Bulwark', objective: 'Lock horns against carnivores & protect calves' };
    if (role === 'hunter') return { title: 'Iron Browser', objective: 'Harvest high-yield cycad & melon patches' };
    return { title: 'Battering Scout', objective: 'Forge clear paths & probe boundary safety' };
  }

  // Stegosaurus
  if (sub.includes('stego')) {
    if (isMatriarch || role === 'matriarch') return { title: 'Plate-Crown Sovereign', objective: 'Lead seasonal herd trek & maintain order' };
    if (role === 'defender') return { title: 'Thagomizer Defender', objective: 'Swing spiked tail to shatter approaching predators' };
    if (role === 'hunter') return { title: 'Low-Canopy Forager', objective: 'Harvest dense berry groves & nutritious fern beds' };
    return { title: 'Ridge Surveyor', objective: 'Display dorsal plates & monitor distant horizons' };
  }

  // Ankylosaurus
  if (sub.includes('ankylo')) {
    if (isMatriarch || role === 'matriarch') return { title: 'Living Fortress', objective: 'Anchor armored formation & safeguard nest clutch' };
    if (role === 'defender') return { title: 'Club-Tail Sentinel', objective: 'Repel predators with bone-shattering tail strikes' };
    if (role === 'hunter') return { title: 'Underbrush Forager', objective: 'Excavate nutrient roots, wild melons & ferns' };
    return { title: 'Carapace Sentry', objective: 'Patrol crater perimeter with impenetrable osteoderms' };
  }

  // Brachiosaurus / Sauropods
  if (sub.includes('brachio') || sub.includes('sauro') || sub.includes('diplo')) {
    if (isMatriarch || role === 'matriarch') return { title: 'Titan Matriarch', objective: 'Lead monumental pilgrimage to ancient oases' };
    if (role === 'defender') return { title: 'Colossus Protector', objective: 'Deter carnivores with earth-shaking ground stomps' };
    if (role === 'hunter') return { title: 'Canopy Harvester', objective: 'Harvest ancient towering tree canopies' };
    return { title: 'Skyward Sentinel', objective: 'Survey miles of crater basin from high vantage' };
  }

  // Parasaurolophus / Hadrosaurs
  if (sub.includes('par') || sub.includes('hadro')) {
    if (isMatriarch || role === 'matriarch') return { title: 'Resonance Queen', objective: 'Unite herd migrations via acoustic crest melodies' };
    if (role === 'defender') return { title: 'Crest Guardian', objective: 'Sound booming warnings & guard calves' };
    if (role === 'hunter') return { title: 'Meadow Harvester', objective: 'Browse wetland grasses & high-yield berry beds' };
    return { title: 'Echo Scout', objective: 'Emit resonance sonar & scout safe terrain' };
  }

  // Default Herbivore
  if (isMatriarch || role === 'matriarch') return { title: 'Herd Matriarch', objective: 'Guide herd to lush pastures & fresh water' };
  if (role === 'defender') return { title: 'Shield Guardian', objective: 'Form perimeter around calves & protect Matriarch' };
  if (role === 'hunter') return { title: 'Lush Forager', objective: 'Locate & harvest high-yield berry & fern bushes' };
  return { title: 'Horizon Watcher', objective: 'Scan perimeter & warn of carnivore ambushes' };
}

export function setThought(
  d: Dino,
  thought: string,
  priority: boolean = false,
) {
  const now = Date.now();
  if (priority) {
    d.priorityThought = thought;
    d.priorityThoughtUntil = now + 4500;
    // Keep secondary thought visible below it if already set, or initialize it
    if (!d.thought || d.thought === thought) {
      d.thought = d.roleObjective || "Monitoring perimeter & following instincts.";
    }
  } else {
    if (d.priorityThoughtUntil && now > d.priorityThoughtUntil) {
      d.priorityThought = undefined;
    }
    // Update general thought
    if (!d.thoughtUntil || now > d.thoughtUntil || !d.thought) {
      if (d.thought !== thought) {
        d.thought = thought;
        d.thoughtUntil = now + 1600;
      }
    }
  }

  // Keep role titles and objectives synchronized
  if (!d.roleTitle || !d.roleObjective) {
    const info = getSpeciesRoleInfo(d.species, d.subspecies, d.role, d.isMatriarch);
    d.roleTitle = info.title;
    d.roleObjective = info.objective;
  }
}

export function generate24Traits(baseStats: Record<string, number> = {}) {
    return DreamcatcherDNASystem.generateBaselineGenome(baseStats);
}



const isNearNestOrWater = (state: GameState, x: number, y: number) => {
  for (const pool of state.waterPools) {
    if (Math.hypot(x - pool.x, y - pool.y) < pool.radius + 3) return true;
  }
  for (const egg of state.eggs) {
    if (Math.hypot(x - egg.x, y - egg.y) < 15) return true;
  }
  return false;
};
export function processDinoDeath(
  d: Dino,
  state: GameState,
  callbacks: Callbacks,
  killerNameOverride?: string,
  deathReasonOverride?: string
) {
  if ((d as any)._isDeadProcessed) {
    const dIdx = state.dinos.findIndex(other => other.id === d.id);
    if (dIdx !== -1) {
      state.dinos.splice(dIdx, 1);
    }
    return;
  }
  (d as any)._isDeadProcessed = true;
  d.health = 0;
  d.dead = true;
  d.state = 'dead';
  d.isNapping = false;
  d.isCrouchWalking = false;
  d.isPlayerRunning = false;
  d.vx = 0;
  d.vy = 0;
  d.playerInputVx = 0;
  d.playerInputVy = 0;
  d.isLiveControlled = false;
  d.possessedByControllerId = undefined;
  callbacks.playSound("death", d.x, d.y);

  // Determine proper detailed cause of death with diagnostic vitals so there is ALWAYS an explicit reason
  const vitalsSummary = `[Hunger:${Math.round(d.hunger ?? 0)}%, Thirst:${Math.round(d.thirst ?? 0)}%, Bleed:${d.bleedStacks || 0}, Age:${Math.round(d.age || 0)}/${Math.round(d.maxAge || 20000)}]`;
  let deathReason = deathReasonOverride ? `${deathReasonOverride} ${vitalsSummary}` : '';
  let killerName = killerNameOverride || '';
  if (!deathReason) {
    if (d.lastAttacker && (Date.now() - d.lastAttacker.time < 30000)) {
      deathReason = `fatal combat wounds inflicted by ${d.lastAttacker.name} (${d.lastAttacker.subspecies || d.lastAttacker.species}) ${vitalsSummary}`;
      killerName = killerName || d.lastAttacker.name;
    } else if ((d.bleedStacks || 0) > 0) {
      deathReason = `severe hemorrhage from ${d.bleedStacks} active bleed stacks ${vitalsSummary}`;
      killerName = killerName || (d.lastAttacker?.name ? `${d.lastAttacker.name} (Bleed)` : 'Hemorrhage');
    } else if ((d.hunger ?? 50) <= 0 && (d.thirst ?? 50) <= 0) {
      deathReason = `severe starvation and severe dehydration ${vitalsSummary}`;
      killerName = killerName || 'Starvation & Dehydration';
    } else if ((d.hunger ?? 50) <= 0) {
      deathReason = `prolonged starvation (0% Hunger) ${vitalsSummary}`;
      killerName = killerName || 'Starvation';
    } else if ((d.thirst ?? 50) <= 0) {
      deathReason = `fatal dehydration under the crater heat (0% Thirst) ${vitalsSummary}`;
      killerName = killerName || 'Dehydration';
    } else if ((d.age || 0) >= (d.maxAge || 20000)) {
      deathReason = `natural old age, having completed its life cycle ${vitalsSummary}`;
      killerName = killerName || 'Old Age';
    } else if (d.lastDamageTaken && d.lastDamageTaken > 0) {
      deathReason = `lethal trauma (${Math.round(d.lastDamageTaken)} final dmg) ${vitalsSummary}`;
      killerName = killerName || d.lastAttacker?.name || 'Combat Trauma';
    } else {
      deathReason = `systemic physiological collapse ${vitalsSummary}`;
      killerName = killerName || 'Environmental Collapse';
    }
  }
  if (!killerName) {
    killerName = d.lastAttacker?.name || 'Environment';
  }
  (d as any).causeOfDeath = deathReason;
  (d as any).killedBy = killerName;

  // Add to deceased dinos log for demographics panel & Live Controller permadeath telemetry
  if (!state.deceasedDinos) state.deceasedDinos = [];
  const deceasedProg = DreamcatcherDNASystem.computeStageAndOverallProgress(d);
  state.deceasedDinos.push({
    id: d.id,
    name: d.name,
    species: d.species,
    subspecies: d.subspecies || 'Dino',
    tier: d.tier,
    role: d.role,
    packId: d.packId,
    packHue: d.packHue,
    causeOfDeath: deathReason,
    killedBy: killerName,
    timeOfDeath: Date.now(),
    age: d.age,
    growthPct: Math.round(deceasedProg.overallProgress || 0),
  });

  // Spawn overhead floating death banner
  if (!state.combatTexts) state.combatTexts = [];
  const overheadDeathText = `${d.name} fell to ${killerName}`;
  state.combatTexts.push({
    id: generateId(),
    x: d.x,
    y: d.y,
    text: overheadDeathText,
    color: '#f87171',
    timer: 130,
    maxTimer: 130,
    vy: 0.5,
    offsetY: 0,
    isCrit: true,
    isDeath: true
  });

  callbacks.addLog(
    `💀 ${d.name} (${d.tier} ${d.subspecies || d.species}) has died due to ${deathReason}.`,
    "alert",
    { type: 'death', x: d.x, y: d.y, subspecies: d.subspecies, major: true }
  );

  // Matriarch Death & Server Simulation Population Control Check:
  // Do NOT auto-promote another member to Matriarch so the group can be archived in the Population Panel,
  // and immediately trigger the server simulation population control check for a new wandering group!
  if (d.isMatriarch) {
    const packNest = (state.nests || []).find((n) => n.packId === d.packId);
    if (packNest) {
      packNest.matriarchDied = true;
      (packNest as any).critterDestroyProgress = (packNest as any).critterDestroyProgress || 0;
      // Immediately dispatch scavenger critters to dismantle the fallen Matriarch's unguarded nest
      const scavengeTypes: ("wolf" | "boar" | "badger")[] = ["badger", "boar", "wolf"];
      for (let k = 0; k < 3; k++) {
        const cType = scavengeTypes[k % scavengeTypes.length];
        const baseSize = cType === "wolf" ? 0.40 : cType === "boar" ? 0.36 : 0.32;
        const cSize = baseSize * 0.9;
        const maxHp = getCritterMaxHp(cType, cSize, baseSize);
        const angle = (k / 3) * Math.PI * 2 + Math.random() * 0.5;
        const sx = Math.max(2, Math.min(GRID_SIZE - 3, packNest.x + Math.cos(angle) * 2.2));
        const sy = Math.max(2, Math.min(GRID_SIZE - 3, packNest.y + Math.sin(angle) * 2.2));
        state.critters.push({
          id: generateId(),
          x: sx,
          y: sy,
          health: maxHp,
          maxHealth: maxHp,
          state: 'walking',
          baseSize,
          size: cSize,
          age: 0,
          maxAge: 2400,
          food: 0,
          burrowId: 'nest_raider',
          type: cType,
          heading: Math.atan2(packNest.y - sy, packNest.x - sx),
          targetEggId: `nest::${packNest.packId}`,
        });
      }
    }
    callbacks.addLog(
      `👑 MATRIARCH FALLEN: Matriarch ${d.name} of the ${d.subspecies || d.species} group has died! Scavenger critters are moving in to destroy the unguarded nest.`,
      "alert",
      { type: 'death', x: d.x, y: d.y, subspecies: d.subspecies, major: true }
    );
    checkAndSpawnWanderingGroup(state, callbacks, d);
  }

  // Convert body into permanent, detailed meat corpse (ONLY actual fish drop fish corpses; dead Pterodactylus & Plesiosaurus drop meat!)
  const isAncientCorpse = isAncientOneDino(d);
  const isHighQualityMeat = isAncientCorpse || (d.dietQuality !== undefined && d.dietQuality >= 1.5) || (d.hunger >= 70 && (d.dietQuality || 0) >= 0.8);
  const quality = isAncientCorpse ? 2.5 : (isHighQualityMeat ? 2 : 1);
  const calMult = isAncientCorpse ? 1.8 : (isHighQualityMeat ? 1.5 : 1.0);
  const baseCal = Math.max(60, Math.round((d.size || 1) * 100 * calMult));
  const corpseSize = Math.max(0.38, d.size || 1);
  const isLargeCorpse =
    d.tier === 'sub-adult' ||
    d.tier === 'adult' ||
    d.tier === 'elder' ||
    d.tier === 'ancient' ||
    corpseSize >= 0.68;
  state.prey.push({
    id: "corpse_" + Math.random().toString(36).substring(2, 9),
    x: d.x, 
    y: d.y,
    calories: baseCal,
    maxCalories: baseCal,
    health: 0,
    state: 'idle',
    corpseType: d.species === 'piscivore' ? 'carnivore' : d.species,
    foodCategory: 'meat',
    subspecies: d.subspecies,
    dinoName: d.name,
    tier: d.tier,
    causeOfDeath: `Died due to ${deathReason}`,
    size: corpseSize,
    isLargeCarcass: isLargeCorpse,
    heading: d.heading || 0,
    decayTicks: 0,
    isHighQuality: isHighQualityMeat,
    quality,
    hasSpiritPressure: isAncientCorpse,
    spiritValue: isAncientCorpse ? Math.round(45 + (d.size || 1.2) * 15) : 0,
  } as any);

  const dIdx = state.dinos.findIndex(other => other.id === d.id);
  if (dIdx !== -1) {
    state.dinos.splice(dIdx, 1);
  }
}

export function isAirborneOutOfReach(dino: Dino): boolean {
  if (dino.subspecies !== 'Pterodactylus') return false;
  if (dino.health <= 0 || dino.state === 'sleeping' || dino.isNapping) return false;
  if (dino.groundedTimer && dino.groundedTimer > 0) return false;
  const alt = dino.flightAltitude !== undefined ? dino.flightAltitude : 0;
  // Only High Flight (> 18 altitude) is out of ground reach!
  // Low Flight / Water Skimming (4 < alt <= 18) and Grounded (<= 4) CAN be attacked by ground characters and CAN attack ground characters!
  return alt > 18;
}

export function shouldEngageCombat(
  attacker: Dino,
  target: Dino,
  state: GameState
): { shouldFight: boolean; reason: string } {
  if (attacker.packId === target.packId) return { shouldFight: false, reason: "Same pack" };
  
  // Rival Pterodactyl flyers can engage in aerial dogfights when defending nest roost:
  if (attacker.subspecies === 'Pterodactylus' && target.subspecies === 'Pterodactylus') {
    if (attacker.homeNest && Math.hypot(target.x - attacker.homeNest.x, target.y - attacker.homeNest.y) < 10.0) {
      return { shouldFight: true, reason: "Defending nest roost from rival Pterodactyl flyer in aerial dogfight" };
    }
    return { shouldFight: false, reason: "Pterodactyls soaring peacefully in formation" };
  }

  if (attacker.species === 'piscivore' && target.species === 'piscivore') {
    return { shouldFight: false, reason: "Peacefully sharing lake fish" };
  }
  if (attacker.subspecies === 'Plesiosaurus' && target.subspecies === 'Pterodactylus') {
    return { shouldFight: false, reason: "Plesiosaurs ignore aerial flyers" };
  }
  if (attacker.subspecies === 'Pterodactylus') {
    return { shouldFight: false, reason: "Pterodactyls are evasive flyers" };
  }

  // Airborne Pterodactyl altitude protection: non-flying characters cannot reach or fight soaring flyers!
  if (target.subspecies === 'Pterodactylus' && isAirborneOutOfReach(target)) {
    if (attacker.subspecies !== 'Pterodactylus') {
      return { shouldFight: false, reason: "Target flyer is soaring high out of melee reach" };
    }
  }

  if (attacker.subspecies === 'Pterodactylus' && isAirborneOutOfReach(attacker)) {
    if (target.subspecies !== 'Pterodactylus') {
      return { shouldFight: false, reason: "Airborne flyer only engages other flyers in aerial dogfights" };
    }
  }

  const attackerSize = attacker.size || 1.0;
  const targetSize = target.size || 1.0;

  // Nearby allies within 12 tiles
  const allies = state.dinos.filter(a => a.packId === attacker.packId && a.health > 0 && Math.hypot(a.x - attacker.x, a.y - attacker.y) < 12);
  const allyPower = allies.reduce((sum, a) => sum + (a.size || 1) * (a.health / a.maxHealth), attackerSize * (attacker.health / attacker.maxHealth));

  // Nearby enemies within 12 tiles
  const enemies = state.dinos.filter(e => e.packId === target.packId && e.health > 0 && Math.hypot(e.x - attacker.x, e.y - attacker.y) < 12);
  const enemyPower = enemies.reduce((sum, e) => sum + (e.size || 1) * (e.health / e.maxHealth), targetSize * (target.health / target.maxHealth));

  // If lone attacker and target is significantly larger:
  if (allies.length <= 1 && targetSize > attackerSize * 1.35) {
    return { shouldFight: false, reason: `Enemy is too large (${targetSize.toFixed(1)}x vs ${attackerSize.toFixed(1)}x)! Maintaining distance.` };
  }

  // If outnumbered by enemies:
  if (enemyPower > allyPower * 1.3 && enemies.length > allies.length) {
    return { shouldFight: false, reason: `Outnumbered (${enemies.length} enemies vs ${allies.length} allies)! Retreating to safety.` };
  }

  return { shouldFight: true, reason: "Engaging threat" };
}

export function executeCombatStrike(
  attacker: Dino,
  target: Dino | Critter | Fish,
  state: GameState,
  callbacks: Callbacks,
  rawDamage?: number,
  combatOptions?: {
    allowGrab?: boolean;
    isHeavyChargeImpact?: boolean;
    chargeRatio?: number;
    impactVelocity?: number;
    defenderHistoricalPose?: { x: number; y: number; heading: number; flightAltitude?: number } | null;
    aimAngleRad?: number;
  }
) {
  // Group members never damage or inflict status effects on each other!
  if (
    'species' in target &&
    ((target as any).species === 'carnivore' || (target as any).species === 'herbivore' || (target as any).species === 'piscivore') &&
    areDinosInSameGroup(attacker, target as Dino)
  ) {
    return;
  }

  // Pterodactyl and Plesiosaur never fight over fish:
  if ('species' in target && (target as any).species === 'piscivore' && attacker.species === 'piscivore') {
    // Only rival Pterodactyls in aerial dogfights can strike each other:
    if (!(attacker.subspecies === 'Pterodactylus' && (target as Dino).subspecies === 'Pterodactylus' && !areDinosInSameGroup(attacker, target as Dino))) {
      return;
    }
  }
  // Plesiosaur never attacks high-flying Pterodactyl:
  if ('species' in target && (target as any).subspecies === 'Pterodactylus' && attacker.subspecies === 'Plesiosaurus' && isAirborneOutOfReach(target as Dino)) {
    return;
  }
  // AI Pterodactyl is evasive unless player-controlled, low-flying, or defending nest:
  if (
    'species' in target &&
    attacker.subspecies === 'Pterodactylus' &&
    !attacker.isLiveControlled &&
    !attacker.possessedByControllerId &&
    (target as any).subspecies !== 'Pterodactylus'
  ) {
    return;
  }
  // Ground characters cannot strike a high-flying Pterodactyl (> 18 altitude),
  // but CAN strike a low-flying / water-skimming (<= 18 altitude) or grounded Pterodactyl!
  if ('species' in target && (target as any).subspecies === 'Pterodactylus') {
    const attackerIsAirborne = attacker.subspecies === 'Pterodactylus' && (attacker.flightAltitude || 0) > 4;
    if (isAirborneOutOfReach(target as Dino) && !attackerIsAirborne) {
      return; // Ground combat cannot reach high-flying Pterodactyl
    }
  }
  // High-flying Pterodactyl (> 18 altitude) can ONLY hit other airborne flyers;
  // to hit ground characters, Pterodactyl must either land OR maintain low flight / water skimming (<= 18 altitude)!
  if (attacker.subspecies === 'Pterodactylus' && isAirborneOutOfReach(attacker)) {
    const targetIsAirborne = 'species' in target && ((target as Dino).flightAltitude || 0) > 4;
    if (!targetIsAirborne) {
      return;
    }
  }

  const now = Date.now();
  const isAiAttacker =
    !attacker.isLiveControlled &&
    !attacker.possessedByControllerId &&
    (!attacker.playerControlledUntil || now >= attacker.playerControlledUntil);

  // Enforce active tick-based attack cooldown and prevent AI from spamming attacks while already jaw-grappling
  if (isAiAttacker) {
    if ((attacker.attackCooldown && attacker.attackCooldown > 0) || attacker.grabTargetId) {
      return;
    }
    const curStam = attacker.stamina !== undefined ? attacker.stamina : 100;
    if (curStam < 12 || attacker.isExhausted) {
      attacker.isExhausted = curStam <= 5;
      if (attacker.state === 'attacking') attacker.state = 'walking';
      return;
    }
  }

  const minCooldownMs = isAiAttacker
    ? 1450
    : combatOptions?.allowGrab === false && !combatOptions?.isHeavyChargeImpact
      ? 320
      : 450;
  if (attacker.lastAttackTime && (now - attacker.lastAttackTime < minCooldownMs)) {
    return;
  }
  attacker.lastAttackTime = now;
  // Note: AI ticks run at 30Hz (every 2nd tick), so 45 AI ticks = 1.5s cooldown between AI attacks
  attacker.attackCooldown = isAiAttacker ? 45 : (combatOptions?.allowGrab === false ? 22 : 35);
  attacker.state = "attacking";

  // Populate 3D attack cone for AI attackers so their directional attack cone is clearly rendered in 3D
  if (isAiAttacker) {
    const attackOrigin = CombatEngine.getAttackOriginWorldPosition(attacker);
    const attackProfile = attackOrigin.profile;
    const heading = typeof attacker.heading === 'number' && !Number.isNaN(attacker.heading) ? attacker.heading : 0;
    const isTail = attackProfile.boneType === 'tail';
    const coneAngle = isTail ? Math.atan2(target.y - attackOrigin.y, target.x - attackOrigin.x) : heading;
    attacker.attackAimAngle = coneAngle;
    attacker.lastAttackCone = {
      originX: attackOrigin.x,
      originY: attackOrigin.y,
      angle: coneAngle,
      fovRad: isTail ? Math.PI * 0.75 : Math.PI * 0.68,
      reachTiles: 1.0,
      boneType: attackProfile.boneType,
      isHeavy: Boolean(combatOptions?.isHeavyChargeImpact),
      startedAt: now,
      expiresAt: now + 520,
    };
  }

  // Mark combat engagement times for both characters (resets 10s out-of-combat timer)
  attacker.lastCombatTime = now;
  attacker.timeOutOfCombat = 0;

  if ('species' in target && ((target as any).species === 'carnivore' || (target as any).species === 'herbivore' || (target as any).species === 'piscivore')) {
    const defender = target as Dino;
    if (areDinosInSameGroup(attacker, defender)) {
      return;
    }
    defender.lastCombatTime = now;
    defender.timeOutOfCombat = 0;
    
    // Waking up immediately if ambushed while napping!
    if (defender.isNapping || defender.state === 'sleeping') {
      defender.isNapping = false;
      defender.napDurationTicks = 0;
      defender.sleepTimer = 0;
      defender.isCrouchWalking = false;
      defender.isLowerCoG = false;
      defender.state = 'walking';
      setThought(defender, "Startled awake by an attack — ready to defend!");
    }

    if (defender.health <= 0) {
      processDinoDeath(defender, state, callbacks, attacker.name, `fatal strike from ${attacker.name}`);
      attacker.state = 'idle';
      return;
    }

    const aiCanAttemptGrab =
      !isAiAttacker ||
      ((attacker.stamina ?? 100) >= 42 &&
        (!((attacker as any).lastAiGrabTime) || now - (attacker as any).lastAiGrabTime > 7500) &&
        Math.random() < 0.26);
    const effectiveCombatOptions = isAiAttacker
      ? { ...combatOptions, allowGrab: combatOptions?.allowGrab ?? aiCanAttemptGrab }
      : combatOptions;

    const hit = CombatEngine.resolveHit(attacker, defender, rawDamage, effectiveCombatOptions);
    if (hit.damage <= 0) {
      return;
    }
    let totalDamage = hit.damage;
    const isCrit = hit.isCritical || false;

    totalDamage = Math.max(4, Math.round(totalDamage));
    defender.health = Math.max(0, defender.health - totalDamage);
    defender.lastDamageTaken = totalDamage;
    defender.lastAttacker = {
      id: attacker.id,
      name: attacker.name,
      subspecies: attacker.subspecies,
      species: attacker.species,
      time: now,
    };

    // Broadcast skeletal impact metadata for client hit-stop, camera shake & 3D particle VFX
    const impactFeedback = {
      atMs: now,
      attackerId: attacker.id,
      defenderId: defender.id,
      damage: totalDamage,
      isCrit,
      skeletalZone: hit.skeletalZone || 'torso',
      impactPoint3D: hit.impactPoint3D || { x: defender.x, y: 1.0, z: defender.y },
      hitStopMs: hit.hitStopMs || (isCrit ? 68 : 34),
      cameraShake: hit.cameraShake || (isCrit ? 0.55 : 0.25),
    };
    (defender as any).lastHitFeedback = impactFeedback;
    (attacker as any).lastHitFeedback = impactFeedback;

    // Pterodactyl unable to fly for 1 second upon receiving hit:
    if (defender.subspecies === 'Pterodactylus') {
      defender.groundedTimer = 60;
    }

    callbacks.playSound(isCrit ? "hit_heavy" : "hit_soft", defender.x, defender.y);

    // Bite grab experience (no routine HUD spam)
    if (hit.initiatedGrab) {
      if (!attacker.experiences) attacker.experiences = [];
      if (Math.random() < 0.25) {
        attacker.experiences.push({ event: "Combat", stat: "strikePower", change: 0.02 });
        MutationSystem.triggerRandomAdaptation(attacker, 'Apex Jaw Tension');
      }
    }

    // Check immediate fatal combat takedown!
    if (defender.health <= 0) {
      processDinoDeath(defender, state, callbacks, attacker.name, `fatal strike from ${attacker.name}`);
      attacker.state = 'idle';
      setThought(attacker, `Defeated ${defender.name}! Fresh kill secured.`);
      return;
    }

    // Distress crying for young (audio + AI pack response, no routine HUD log spam)
    if ((defender.tier === "hatchling" || defender.tier === "juvenile") && (!defender.distressTimer || defender.distressTimer <= 0)) {
      defender.distressTimer = 220;
      callbacks.playSound("distress_cry", defender.x, defender.y);
      for (const member of state.dinos) {
        if (member.packId === defender.packId && member.id !== defender.id && member.isMatriarch) {
          member.maternalFuryTimer = 400;
          member.maternalFuryTargetId = attacker.id;
        }
      }
    }
  } else if ('poolId' in target || (target as any).species === 'salmon' || (target as any).species === 'coelacanth' || (target as any).species === 'trout') {
    const fish = target as Fish;
    const isHQ = Boolean(fish.isHighQuality || (fish.quality && fish.quality > 1));
    const totalFishCal = isHQ
      ? (fish.species === 'coelacanth' ? 55 : fish.species === 'salmon' ? 45 : 35)
      : (fish.species === 'coelacanth' ? 42 : fish.species === 'salmon' ? 32 : 25);
    const missingHunger = Math.max(0, 100 - (attacker.hunger || 50));
    const nutrition = Math.min(totalFishCal, Math.ceil(missingHunger));
    const remFishCal = Math.max(0, totalFishCal - nutrition);

    if (nutrition > 0) {
      attacker.hunger = Math.min(100, (attacker.hunger || 50) + nutrition);
      attacker.thirst = Math.min(100, (attacker.thirst || 80) + 20);
      attacker.dietQuality = Math.min(4, (attacker.dietQuality || 0) + (isHQ ? 0.25 : 0.1));
      attacker.state = "eating";
      attacker.actionTimer = 25;
    }

    // If Plesiosaurus or Pterodactylus (or any piscivore) has leftover fish calories (or is already full), carry the caught fish back to the nest!
    if (attacker.species === 'piscivore' && remFishCal >= 8 && !attacker.carriedCorpse) {
      const fLabel = fish.species ? fish.species.charAt(0).toUpperCase() + fish.species.slice(1) : 'Salmon';
      attacker.carriedCorpse = {
        id: generateId(),
        calories: remFishCal,
        maxCalories: totalFishCal,
        species: 'piscivore',
        subspecies: fLabel,
        dinoName: `Fresh Caught ${fLabel}`,
        size: 0.68,
        foodCategory: 'fish',
        quality: isHQ ? 2.0 : 1.5,
      };
    }

    callbacks.playSound("eat_soft", attacker.x, attacker.y);

    // Water splash shockwave
    if (!state.shockwaves) state.shockwaves = [];
    state.shockwaves.push({
      id: generateId(),
      x: fish.x,
      y: fish.y,
      r: 0.2,
      maxR: 1.2,
      color: 'rgba(56, 189, 248, 0.75)'
    });

    if (!state.combatTexts) state.combatTexts = [];
    state.combatTexts.push({
      id: generateId(),
      x: fish.x,
      y: fish.y - 0.4,
      text: nutrition > 0
        ? `Caught Fish! (+${nutrition} Hunger${remFishCal >= 8 ? `, Carrying ${remFishCal} Cal` : ''})`
        : `Caught ${fish.species} (${remFishCal} Cal) for Nest!`,
      color: "#38bdf8",
      timer: 60,
      maxTimer: 60,
      vy: 0.8,
      offsetY: 0,
      isCrit: false
    });

    const fIdx = state.fishes?.findIndex(f => f.id === fish.id) ?? -1;
    if (fIdx !== -1 && state.fishes) {
      state.fishes.splice(fIdx, 1);
    }
    setThought(attacker, remFishCal >= 8 ? `Carrying caught ${fish.species} back to the nest!` : `Swallowed fresh ${fish.species}!`, true);
  } else {
    const critter = target as Critter;
    if (critter.health <= 0) return;
    const m1 = CombatEngine.getOntogeneticMassKg(attacker);
    const massMult = Math.max(0.55, Math.min(2.6, Math.pow(m1 / 900, 0.35)));
    const tierMult =
      attacker.tier === 'elder'
        ? 2.25
        : attacker.tier === 'adult'
          ? 1.70
          : attacker.tier === 'sub-adult'
            ? 0.90
            : attacker.tier === 'juvenile'
              ? 0.48
              : 0.24;
    const velRatio = Math.min(1.4, Math.hypot(attacker.vx || 0, attacker.vy || 0) / 0.075);
    const velMult = (1.0 + velRatio * 0.45) * (combatOptions?.isHeavyChargeImpact ? 1.45 : 1.0);
    const dinoPwr = (attacker.size || 1) * 32 * tierMult * massMult * velMult * (1 + (attacker.strikePower || 0) * 0.2);
    const dmg = Math.round(dinoPwr + Math.random() * 10);
    critter.health = Math.max(0, critter.health - dmg);
    callbacks.playSound("hit_soft", critter.x, critter.y);

    if (critter.health > 0) {
      // Injured animal flees from the attacker; does NOT turn into a meat source until health <= 0!
      critter.state = 'fleeing';
      critter.heading = Math.atan2(critter.y - attacker.y, critter.x - attacker.x);
      if (!state.combatTexts) state.combatTexts = [];
      state.combatTexts.push({
        id: generateId(),
        x: critter.x,
        y: critter.y - 0.35,
        text: `-${dmg} HP`,
        color: '#f87171',
        timer: 45,
        maxTimer: 45,
        vy: 0.65,
        offsetY: 0,
        isCrit: false,
      });
    } else {
      // Animal was killed! Remove live animal and spawn a meat source carcass at its position
      const animalProfile = getWildAnimalProfile(critter.type);
      const isHQ = Boolean((critter.food && critter.food >= 70) || critter.type === 'cow' || critter.type === 'sheep');
      const critterCal = critter.calories || animalProfile.calories || Math.round(critter.baseSize * 40);
      const isLargeAnimal = critter.type === 'cow';
      const carcassSize = isLargeAnimal
        ? Math.max(0.76, (critter.size || animalProfile.baseSize) * 1.38)
        : Math.max(0.32, critter.size || animalProfile.baseSize);

      state.prey.push({
        id: generateId(),
        x: critter.x,
        y: critter.y,
        calories: critterCal,
        maxCalories: critterCal,
        health: 0,
        state: 'idle',
        corpseType: 'critter',
        foodCategory: 'meat',
        subspecies: animalProfile.label,
        dinoName: `Fresh ${animalProfile.label}`,
        size: carcassSize,
        isLargeCarcass: isLargeAnimal,
        heading: critter.heading || 0,
        decayTicks: 0,
        isHighQuality: isHQ,
        quality: isHQ ? 1.65 : 1.35,
      } as any);

      if (!state.combatTexts) state.combatTexts = [];
      state.combatTexts.push({
        id: generateId(),
        x: critter.x,
        y: critter.y - 0.4,
        text: `Killed ${animalProfile.label} (${critterCal} Cal Meat)`,
        color: '#fbbf24',
        timer: 55,
        maxTimer: 55,
        vy: 0.7,
        offsetY: 0,
        isCrit: false,
      });

      const cIdx = state.critters.findIndex((c) => c.id === critter.id);
      if (cIdx !== -1) state.critters.splice(cIdx, 1);
      attacker.state = 'idle';
      setThought(attacker, `Brought down ${animalProfile.label} (${critterCal} cal meat source)!`, true);
    }
  }
}

/**
 * Paleobiological Post-Digestion Ontogenetic Growth System:
 * Triggered when a dinosaur finishes digesting a meal.
 * Growth is grounded in realistic vertebrate ontogeny (S-curve somatic growth),
 * where meal calories and diet quality provide a natural, balanced growth increment
 * without oversized arcade bloat.
 */
export function triggerExplosiveDigestionGrowth(
  d: Dino,
  state: GameState,
  callbacks: { addLog: (msg: string, type?: any, meta?: any) => void; playSound?: (s: string, x?: number, y?: number) => void },
  overrideCalories?: number,
  overrideQuality?: number,
  suppressFloatingText = false
) {
  const calories = Math.max(15, overrideCalories ?? d.pendingMealCalories ?? 25);
  const quality = Math.max(1.0, Math.min(2.0, overrideQuality ?? d.pendingMealQuality ?? 1.2));
  const dietMult = 1 + Math.min(0.35, (d.dietQuality || 1) * 0.08);
  const streakDays = Math.max(1, d.sponsorStreak || 1);
  const streakMult = 1 + Math.min(0.25, (streakDays - 1) * 0.03);
  const sessionExpMult = Math.max(1.0, Math.min(3.5, d.expMultiplier || 1.0));
  const hormoneMult = Math.max(0.9, Math.min(1.15, d.growthHormone || 1.0));

  // Ontogenetic growth tapers naturally as dinosaurs reach adulthood and elder status (sigmoidal growth curve)
  const ontogenyFactor =
    d.tier === 'hatchling'
      ? 1.35
      : d.tier === 'juvenile'
      ? 1.15
      : d.tier === 'sub-adult'
      ? 0.90
      : d.tier === 'adult'
      ? 0.58
      : 0.32;

  const massGain =
    (calories / 100) *
    0.0115 *
    quality *
    dietMult *
    streakMult *
    sessionExpMult *
    hormoneMult *
    ontogenyFactor;

  // Cap lifetime well-fed somatic mass bonus at +0.16 so sizes remain anatomically authentic
  d.digestedGrowthMass = Math.min(0.16, (d.digestedGrowthMass || 0) + massGain);
  d.mealsDigested = (d.mealsDigested || 0) + 1;

  // Faster biological maturation increment for smoother progression across all growth stages,
  // while ensuring Elder stage (0.88 * maxAge -> 1.00 * maxAge) grows steadily from 0% to 100% without being skipped!
  const maxAgeVal = (d.maxAge && d.maxAge >= 10000) ? d.maxAge : 20000;
  const curAgeVal = d.age || 0;
  const elderStartAge = Math.round(maxAgeVal * 0.88);
  let ageJump = Math.round(calories * 0.68 * quality * sessionExpMult);
  if (curAgeVal >= elderStartAge && curAgeVal < maxAgeVal) {
    // Advance Elder stage by ~8% to 15% of the Elder span (0.12 * maxAge) per meal so all 8 Elder Ring 4 traits unlock steadily!
    const elderSpan = Math.round(maxAgeVal * 0.12);
    const minElderMealIncrement = Math.max(160, Math.round(elderSpan * 0.08));
    const maxElderMealIncrement = Math.max(240, Math.round(elderSpan * 0.15));
    ageJump = Math.max(minElderMealIncrement, Math.min(ageJump * 3, maxElderMealIncrement));
    d.age = Math.min(maxAgeVal, curAgeVal + ageJump);
  } else if (curAgeVal < elderStartAge && curAgeVal + ageJump > elderStartAge) {
    // When transitioning from Adult into Elder, land cleanly at the start of Elder (0% Elder) instead of jumping halfway through Elder
    d.age = elderStartAge + Math.min(Math.round(maxAgeVal * 0.01), ageJump - (elderStartAge - curAgeVal));
  } else if (curAgeVal < maxAgeVal) {
    d.age = Math.min(maxAgeVal, curAgeVal + ageJump);
  }

  // Immediately synchronize ontogenetic tier, stageProgress, overallProgress, and Dreamcatcher bitmask on digestion!
  const sizeCalc = computeDinoOntogeneticSize(d);
  d.tier = sizeCalc.tier;
  d.growthStage = sizeCalc.tier;
  d.size = sizeCalc.size;
  const progInfo = DreamcatcherDNASystem.computeStageAndOverallProgress(d);
  d.growthProgress = progInfo.stageProgress;
  d.overallProgress = progInfo.overallProgress;
  d.ringTraitsBitmask = DreamcatcherDNASystem.serializeToBitmask(d);

  // Eating food only updates diet rating and hunger (unless Primordial Cellular Rebirth skill is active on HQ/Spirit meals)
  d.dietQuality = Math.min(4, (d.dietQuality || 1) + 0.08 * quality);
  if (hasAncientSkill(d, 'evo_cellular_ascension') && quality >= 1.3) {
    const maxHp = d.maxHealth || 100;
    d.health = Math.min(maxHp, d.health + Math.round(maxHp * 0.12));
    d.stamina = Math.min(d.maxStamina || 100, (d.stamina ?? 80) + 25);
    advanceAncientSkillObjective(state, d, 'evo_cellular_ascension', 1);
  }

  const pctSurge = Math.max(1, Math.round(massGain * 100));
  d.lastGrowthSurgePct = pctSurge;
  d.growthSurgeTimer = 55;
  d.pendingMealCalories = 0;
  d.pendingMealQuality = 1.0;

  const isPlayerForDigestText = Boolean(
    d.isLiveControlled || (d.playerControlledUntil && getServerNow(state) < d.playerControlledUntil)
  );
  if (!suppressFloatingText && isPlayerForDigestText) {
    if (!state.combatTexts) state.combatTexts = [];
    const hasRecentTextOnDino = state.combatTexts.some(
      (ct) => ct.targetDinoId === d.id && (ct.maxTimer - ct.timer) <= 8
    );
    if (!hasRecentTextOnDino) {
      const label =
        quality >= 1.5
          ? `🌿 HQ MEAL DIGESTED (+${pctSurge}% ONTOGENY)`
          : `🌿 DIGESTED (+${pctSurge}% GROWTH)`;
      state.combatTexts.push({
        id: generateId(),
        targetDinoId: d.id,
        x: d.x,
        y: d.y - 0.45,
        text: label,
        color: '#34d399',
        timer: 55,
        maxTimer: 55,
        vy: 0.55,
        offsetY: 0,
        isCrit: false,
      });
    }
  }
}

function pushThrottledDinoText(
  state: GameState,
  dino: Dino,
  categoryKey: string,
  cooldownMs: number,
  payload: any
): boolean {
  const now = getServerNow(state);
  const cdMap: Record<string, number> = ((dino as any)._combatTextCdMap ||= {});
  const lastMs = cdMap[categoryKey] || 0;
  if (now - lastMs < cooldownMs) return false;
  cdMap[categoryKey] = now;
  if (!state.combatTexts) state.combatTexts = [];
  // Keep global combatTexts bounded so lag never builds up
  if (state.combatTexts.length > 90) {
    state.combatTexts.splice(0, state.combatTexts.length - 90);
  }
  state.combatTexts.push({
    id: generateId(),
    targetDinoId: dino.id,
    ...payload,
  });
  return true;
}

/**
 * Strict Survival Instinct & Diet Priority System:
 * Survival is instinct and necessary to continue to grow.
 * Priority order:
 * 1. THIRST: When below thirstThreshold (or isDrinkingUntilFull), go drink until 100% full on Thirst.
 * 2. HUNGER: When below hungerThreshold (or isEatingUntilFull), go eat diet from nearest source until 100% full.
 *    If food source is finished, continue searching nearest sources until full!
 * 3. OTHER TASKS: Only when both thirst and hunger threshold needs are met!
 * Once 100% full, the need only becomes priority once it drops below threshold again.
 */
export function processDinoSurvival(
  d: Dino,
  state: GameState,
  callbacks: Callbacks,
  nearestWaterDist: number,
  bearToWater: number,
  nearestFood: number,
  bearToFood: number
): { handled: boolean; throttle: number; yaw: number } {
  // Characters shouldn't move while napping or sleeping
  if (d.isNapping || d.state === 'sleeping') {
    return { handled: true, throttle: 0, yaw: 0 };
  }

  // PRIORITY OVERRIDE: When a Matriarch reaches 100% gestation (waitingToLayEgg), returning to the Home Nest to lay the clutch
  // takes priority over non-critical foraging/drinking so players waiting on an egg see her immediately return to lay it!
  if (
    d.isMatriarch &&
    ((d.gestation !== undefined && d.gestation >= 100) || Boolean((d as any).waitingToLayEgg)) &&
    (d.thirst ?? 100) > 12 &&
    (d.hunger ?? 100) > 12
  ) {
    d.isDrinkingUntilFull = false;
    d.isEatingUntilFull = false;
    return { handled: false, throttle: 0, yaw: 0 };
  }

  // Carnivore Matriarchs start hunting local animals as soon as hunger is between 50% and 90%
  const ht = d.isMatriarch && d.species === 'carnivore' ? 90 : (d.hungerThreshold || 50);
  const tt = d.thirstThreshold || 25;

  // 1. Thirst threshold trigger
  if (d.thirst < tt) {
    d.isDrinkingUntilFull = true;
  }
  // 2. Hunger threshold trigger
  if (d.hunger < ht) {
    d.isEatingUntilFull = true;
  }

  // --- PRIORITY 1: THIRST (Drink until 100% full) ---
  if (d.isDrinkingUntilFull) {
    // Clear any active hunt participation so thoughts and states don't conflict
    d.isPackHunting = false;
    d.packHuntTargetId = undefined;

    const waterReach = Math.max(1.3, (d.size || 1) * 1.3);
    if (nearestWaterDist < waterReach) {
      const tX = Math.floor(d.x);
      const tY = Math.floor(d.y);
      const currentTileType = state.grid[tX]?.[tY]?.type;
      let thirstReplenish = 12;
      let dietQualityChange = 0.05;
      if (currentTileType === 'PUDDLE') {
        thirstReplenish = 5;
        dietQualityChange = -0.04;
      } else if (currentTileType === 'MUD') {
        thirstReplenish = 3;
        dietQualityChange = -0.08;
      }
      d.thirst = Math.min(100, d.thirst + thirstReplenish);
      d.dietQuality = Math.max(0, Math.min(4, (d.dietQuality || 0) + dietQualityChange));
      d.state = "drinking";

      if (d.thirst >= 100) {
        d.thirst = 100;
        d.isDrinkingUntilFull = false; // Met threshold need! Only becomes priority once reaching tt again.
        d.state = "idle";
        callbacks.playSound("drink", d.x, d.y);
        if ((d.mudCoatTimer || 0) <= 0) {
          state.scentMarks = state.scentMarks || [];
          state.scentMarks.push({ id: `scent_${Math.random()}`, x: d.x, y: d.y, packId: d.packId, packHue: d.packHue, timer: 1000, maxTimer: 1000 });
        }
        setThought(d, "Satiated thirst completely; feeling fully refreshed.", true);
      } else {
        callbacks.playSound("drink", d.x, d.y);
        setThought(d, `Drinking water until full (${Math.round(d.thirst)}/100)...`, true);
      }
      return { handled: true, throttle: 0, yaw: 0 };
    } else {
      d.state = "walking";
      setThought(d, `Thirst below threshold (${Math.round(d.thirst)}/${Math.round(tt)})! Drinking until full.`, true);
      const approachThrottle = nearestWaterDist < 3.2 && Math.abs(bearToWater) > 0.65 ? 0.35 : 0.95;
      return { handled: true, throttle: approachThrottle, yaw: Math.max(-1, Math.min(1, bearToWater * 1.35)) };
    }
  }

  // --- PRIORITY 2: HUNGER (Eat diet from nearest source until 100% full) ---
  // Only executed after Thirst is satisfied!
  if (d.isEatingUntilFull) {
    // Clear any active non-feeding pack hunts so thoughts don't flash
    d.isPackHunting = false;
    d.packHuntTargetId = undefined;

    let ateFood = false;

    // A. HERBIVORES: Consume nearest vegetation or search caldera for food
    if (d.species === 'herbivore') {
      let nearestBushDist = 999;
      let targetBush: Tree | null = null;
      let bestChoiceScore = -999999;
      const grazeSearchRadius = Math.max(2.2, (d.size || 1) * 1.65);

      const nearbyGrazeTrees = PhysicsEngine.getTreesNear(state.trees, d.x, d.y, 1);
      for (let ti = 0; ti < nearbyGrazeTrees.length; ti++) {
        const t = nearbyGrazeTrees[ti];
        const dx = t.x - d.x;
        if (dx > grazeSearchRadius || dx < -grazeSearchRadius) continue;
        const dy = t.y - d.y;
        if (dy > grazeSearchRadius || dy < -grazeSearchRadius) continue;
        if ((t.calories ?? 0) <= 0) continue;
        const tt = t.type;
        const isEdible =
          tt === 'melon_patch' ||
          tt === 'berry_bush' ||
          tt === 'sapling' ||
          tt === 'broadleaf' ||
          tt === 'fern' ||
          tt === 'bush' ||
          tt === 'clover' ||
          tt === 'mushroom' ||
          tt === 'grass' ||
          tt === 'flower' ||
          tt === 'seed_debris' ||
          tt === 'moss_patch' ||
          tt === 'fallen_tree' ||
          tt === 'hollow_log';
        if (isEdible) {
          const dist = Math.hypot(dx, dy);
          const isHQ = t.isHighQuality || (t.quality && t.quality > 1);
          const { affinity } = getHerbivoreDietPreference(d.subspecies, tt);
          const score = (isHQ ? 30 : 10) * affinity - dist;
          if (score > bestChoiceScore) {
            bestChoiceScore = score;
            nearestBushDist = dist;
            targetBush = t;
          }
        }
      }

      const grazeReach = Math.max(1.6, (d.size || 1) * 1.35);
      if (targetBush && nearestBushDist < grazeReach) {
        const plantQuality = targetBush.quality ?? (targetBush.isHighQuality ? 2.0 : 1.0);
        const isHQ = Boolean(targetBush.isHighQuality || plantQuality > 1.15);
        const { affinity, label } = getHerbivoreDietPreference(d.subspecies, targetBush.type);
        const currentCal = Math.round(targetBush.calories ?? getFloraBaseCalories(targetBush.type));
        const missingHunger = Math.max(0, 100 - d.hunger);
        const bite = Math.max(1, Math.min(25, currentCal, Math.ceil(missingHunger)));
        targetBush.calories = Math.max(0, Math.round(currentCal - bite));
        targetBush.eatenCooldownUntil = getServerNow(state) + 5000;
        if (targetBush.calories <= 0) {
          targetBush.growthStage = 0;
          targetBush.isBroken = true;
          targetBush.brokenAt = 0;
        }
        if (targetBush.hasSpiritPower) {
          const spiritAmt = targetBush.spiritValue || 24;
          targetBush.hasSpiritPower = false;
          addGroupSpirit(state, d, spiritAmt, 'Spirit Flora', (x, y, text, color) => {
            if (!state.combatTexts) state.combatTexts = [];
            state.combatTexts.push({ id: generateId(), targetDinoId: d.id, x, y, text, color, timer: 75, maxTimer: 75, vy: 0.7, offsetY: 0, isCrit: true });
          });
        }
        d.hunger = Math.min(100, d.hunger + bite);
        const qualityMult = Math.max(0.5, plantQuality);
        const qualityBoost = (isHQ ? 0.30 : 0.12 * qualityMult) * affinity;
        d.dietQuality = Math.min(4, (d.dietQuality || 0) + qualityBoost);
        d.pendingMealCalories = (d.pendingMealCalories || 0) + bite;
        d.pendingMealQuality = Math.max(d.pendingMealQuality || 1.0, (isHQ ? 2.4 : 1.35 * qualityMult) * Math.max(1.0, affinity));
        callbacks.playSound("eat_soft", d.x, d.y);
        d.state = "eating";
        ateFood = true;

        if (d.hunger >= 100) {
          d.hunger = 100;
          d.isEatingUntilFull = false;
          d.state = "idle";
          triggerExplosiveDigestionGrowth(d, state, callbacks);
          setThought(d, `Ate ${label} until completely full (100% Satiated)! Explosive growth triggered!`, true);
          callbacks.addLog(`${d.name} grazed on ${isHQ ? '⭐ High Quality ' : ''}${label} until full! (+${Math.round(bite)} Cal)`, "info");
        } else {
          setThought(d, `Browsing fresh ${isHQ ? '⭐ high-quality ' : ''}${label} until full (${Math.round(d.hunger)}/100)...`, true);
        }
        return { handled: true, throttle: 0, yaw: 0 };
      } else if (targetBush && nearestBushDist <= 14.0) {
        // Nearby food on ground (< 14 tiles): walk towards it to browse (slow down on sharp close-range turns so AI never orbits the bush)
        d.state = "walking";
        const { label } = getHerbivoreDietPreference(d.subspecies, targetBush.type);
        const bYaw = normalizeAngle(Math.atan2(targetBush.y - d.y, targetBush.x - d.x) - (d.heading || 0));
        const bushThrottle = nearestBushDist < 3.2 && Math.abs(bYaw) > 0.65 ? 0.35 : 0.95;
        setThought(d, `Approaching nearby ${label} to browse until full (${Math.round(d.hunger)}/${Math.round(ht)}).`, true);
        return { handled: true, throttle: bushThrottle, yaw: Math.max(-1, Math.min(1, bYaw * 1.35)) };
      } else {
        // No nearby food on the ground: search dry caldera meadows for food (never target central lake water!)
        d.state = "foraging";
        let targetX = targetBush ? targetBush.x : 0;
        let targetY = targetBush ? targetBush.y : 0;
        if (!targetBush) {
          const wp = (d as any)._forageWaypoint;
          const wpDist = wp ? Math.hypot(wp.x - d.x, wp.y - d.y) : 0;
          if (!wp || wpDist < 3.0 || (state.ticks || 0) - (wp.tick || 0) > 240) {
            const angle = ((state.ticks || 0) * 0.07 + (d.x + d.y) * 0.5) % (Math.PI * 2);
            const rad = 13 + ((Math.abs(Math.sin(d.x * 7.1)) * 7) % 7);
            const wx = Math.max(8, Math.min(GRID_SIZE - 8, Math.round(GRID_SIZE / 2 + Math.cos(angle) * rad)));
            const wy = Math.max(8, Math.min(GRID_SIZE - 8, Math.round(GRID_SIZE / 2 + Math.sin(angle) * rad)));
            (d as any)._forageWaypoint = { x: wx, y: wy, tick: state.ticks || 0 };
          }
          targetX = (d as any)._forageWaypoint.x;
          targetY = (d as any)._forageWaypoint.y;
        }
        const fYaw = normalizeAngle(Math.atan2(targetY - d.y, targetX - d.x) - (d.heading || 0));
        setThought(d, "No food on ground nearby. Searching caldera for fresh vegetation & fertile browse...", true);
        return { handled: true, throttle: 0.90, yaw: Math.max(-1, Math.min(1, fYaw * 1.25)) };
      }
    }

    // B. PISCIVORES: Consume dead fish (and meat carcasses for Spinosaurus) at nest/ground first, or catch live fish from lake / pools
    else if (d.species === 'piscivore') {
      const missingHunger = Math.max(0, 100 - d.hunger);
      const isSpino = d.subspecies === 'Spinosaurus';

      // 1. Check for fresh dead fish food source (or meat carcass if Spinosaurus)
      let nearestDeadFishDist = 999;
      let targetDeadFishIdx = -1;
      for (let pi = 0; pi < state.prey.length; pi++) {
        const p = state.prey[pi];
        const isMeat = !p.foodCategory || p.foodCategory === 'meat';
        const canEatPrey = p.foodCategory === 'fish' || (isSpino && isMeat);
        if (p.calories > 0 && canEatPrey && !p.isRotten) {
          const dist = Math.hypot(p.x - d.x, p.y - d.y);
          const scanRange = isSpino ? 22.0 : 12.0;
          if (dist <= scanRange && dist < nearestDeadFishDist) {
            nearestDeadFishDist = dist;
            targetDeadFishIdx = pi;
          }
        }
      }
      const fishReach = d.subspecies === 'Pterodactylus' ? 2.2 : isSpino ? Math.max(2.0, (d.size || 1) * 1.35) : 1.6;
      if (targetDeadFishIdx !== -1 && nearestDeadFishDist < fishReach) {
        const p = state.prey[targetDeadFishIdx];
        const isMeatCarcass = p.foodCategory !== 'fish';
        if (isMeatCarcass && p.hasSpiritPressure) {
          const spiritAmt = p.spiritValue || 45;
          p.hasSpiritPressure = false;
          addGroupSpirit(state, d, spiritAmt, 'Ancient Spirit Pressure', (x, y, text, color) => {
            if (!state.combatTexts) state.combatTexts = [];
            state.combatTexts.push({ id: generateId(), targetDinoId: d.id, x, y, text, color, timer: 80, maxTimer: 80, vy: 0.7, offsetY: 0, isCrit: true });
          });
        }
        const bite = Math.max(1, Math.min(28, p.calories, Math.ceil(missingHunger)));
        p.calories = Math.max(0, Math.round(p.calories - bite));
        if (p.calories <= 0) state.prey.splice(targetDeadFishIdx, 1);
        d.hunger = Math.min(100, d.hunger + bite);
        d.dietQuality = Math.min(4, (d.dietQuality || 0) + 0.15);
        d.pendingMealCalories = (d.pendingMealCalories || 0) + bite;
        d.pendingMealQuality = Math.max(d.pendingMealQuality || 1.0, p.quality || 1.6);
        callbacks.playSound(isMeatCarcass ? "eat" : "eat_soft", d.x, d.y);
        d.state = "eating";
        d.actionTimer = 25;
        if (d.hunger >= 100) {
          d.hunger = 100;
          d.isEatingUntilFull = false;
          d.state = "idle";
          triggerExplosiveDigestionGrowth(d, state, callbacks);
          setThought(d, isMeatCarcass ? "Ate meat carcass until 100% full!" : "Ate caught fish at nest until 100% full!", true);
        } else {
          setThought(d, `Eating ${isMeatCarcass ? 'meat carcass' : 'caught fish'} (${Math.round(d.hunger)}/100)...`, true);
        }
        return { handled: true, throttle: 0, yaw: 0 };
      } else if (targetDeadFishIdx !== -1 && nearestDeadFishDist <= (isSpino ? 16.0 : 8.0)) {
        const p = state.prey[targetDeadFishIdx];
        const fYaw = normalizeAngle(Math.atan2(p.y - d.y, p.x - d.x) - (d.heading || 0));
        d.state = "walking";
        setThought(d, `Approaching ${p.foodCategory === 'fish' ? 'caught fish' : 'meat carcass'} to eat (${Math.round(d.hunger)}/${Math.round(ht)}).`, true);
        return { handled: true, throttle: 0.95, yaw: Math.max(-1, Math.min(1, fYaw)) };
      }

      // 2. Check live swimming fish in lake / pools
      let nearestFishDist = 999;
      let targetFishIdx = -1;
      if (state.fishes && state.fishes.length > 0) {
        for (let fi = 0; fi < state.fishes.length; fi++) {
          const f = state.fishes[fi];
          const dist = Math.hypot(f.x - d.x, f.y - d.y);
          if (dist < nearestFishDist) {
            nearestFishDist = dist;
            targetFishIdx = fi;
          }
        }
      }

      if (targetFishIdx !== -1 && nearestFishDist < fishReach && state.fishes) {
        const caughtFish = state.fishes.splice(targetFishIdx, 1)[0];
        const isHQ = caughtFish.isHighQuality || (caughtFish.quality && caughtFish.quality > 1);
        if (caughtFish.hasSpiritPower) {
          addGroupSpirit(state, d, caughtFish.spiritValue || 28, 'Spirit Fish', (x, y, text, color) => {
            if (!state.combatTexts) state.combatTexts = [];
            state.combatTexts.push({ id: generateId(), targetDinoId: d.id, x, y, text, color, timer: 75, maxTimer: 75, vy: 0.7, offsetY: 0, isCrit: true });
          });
        }
        const totalFishCal = isHQ ? 50 : 35;
        const nutrition = Math.max(1, Math.min(totalFishCal, Math.ceil(missingHunger)));
        const remFishCal = Math.max(0, totalFishCal - nutrition);
        d.hunger = Math.min(100, (d.hunger || 50) + nutrition);
        d.thirst = Math.min(100, (d.thirst || 80) + 25);
        d.dietQuality = Math.min(4, (d.dietQuality || 0) + (isHQ ? 0.3 : 0.12));
        d.pendingMealCalories = (d.pendingMealCalories || 0) + nutrition;
        d.pendingMealQuality = Math.max(d.pendingMealQuality || 1.0, isHQ ? 2.6 : 1.75);
        callbacks.playSound("eat_soft", d.x, d.y);
        d.state = "eating";
        d.actionTimer = 25;
        ateFood = true;

        // If leftover fish remains (or pack young/nest need food), carry the remaining fish back to the nest!
        if (remFishCal >= 8 && !d.carriedCorpse && d.homeNest) {
          const fLabel = caughtFish.species ? caughtFish.species.charAt(0).toUpperCase() + caughtFish.species.slice(1) : 'Salmon';
          d.carriedCorpse = {
            id: generateId(),
            calories: remFishCal,
            maxCalories: totalFishCal,
            species: 'piscivore',
            subspecies: fLabel,
            dinoName: `Fresh Caught ${fLabel}`,
            size: 0.68,
            foodCategory: 'fish',
            quality: isHQ ? 2.0 : 1.5,
          };
        }

        if (!state.combatTexts) state.combatTexts = [];
        state.combatTexts.push({
          id: generateId(),
          x: d.x,
          y: d.y - 0.5,
          text: `+${nutrition} Fish${remFishCal >= 8 ? ` (Carrying ${remFishCal} Cal to Nest!)` : ''}`,
          color: '#38bdf8',
          timer: 60,
          maxTimer: 60,
          vy: 0.8,
          offsetY: 0,
          isCrit: false
        });

        triggerExplosiveDigestionGrowth(d, state, callbacks);
        if (d.hunger >= 100) {
          d.hunger = 100;
          d.isEatingUntilFull = false;
          d.state = "idle";
          setThought(d, d.carriedCorpse ? "Full! Carrying remaining caught fish back to the nest!" : "Caught fish and ate until completely full (100% Satiated)!", true);
          callbacks.addLog(`${d.name} caught fish and ate until full!`, "info");
        } else {
          setThought(d, `Ate fresh ${caughtFish.species} (+${nutrition} Hunger, ${Math.round(d.hunger)}/100)...`, true);
        }
        return { handled: true, throttle: 0, yaw: 0 };
      } else if (targetFishIdx !== -1 && state.fishes) {
        const targetFish = state.fishes[targetFishIdx];
        const fYaw = normalizeAngle(Math.atan2(targetFish.y - d.y, targetFish.x - d.x) - (d.heading || 0));
        d.state = "walking";
        setThought(d, `Hunger below threshold (${Math.round(d.hunger)}/${Math.round(ht)})! Snapping fish until full.`, true);
        return { handled: true, throttle: 1.0, yaw: Math.max(-1, Math.min(1, fYaw)) };
      }
    }

    // C. CARNIVORES: Consume meat, or HUNT when no nearby food on ground
    else if (d.species === 'carnivore') {
      const isCarnMatriarch = Boolean(d.isMatriarch);
      const matHuntProfile = isCarnMatriarch ? getCarnivoreMatriarchHuntProfile(state, d) : null;
      // When carnivore Matriarch hunger is 50% to 90% (and mouths-to-feed cutoff doesn't demand larger prey yet),
      // she focuses on local wild animals & carcasses and avoids conflict with other dinosaurs to survive!
      const allowHuntingDinos = !isCarnMatriarch || Boolean(matHuntProfile?.needsLargerFood);

      // Deposit scent marks periodically while carnivore Matriarch patrols & hunts local animals to expand pack scent territory
      if (isCarnMatriarch && (d.mudCoatTimer || 0) <= 0) {
        if (!state.scentMarks) state.scentMarks = [];
        const hasVeryCloseScent = state.scentMarks.some(
          (s) => s.packId === d.packId && Math.hypot(s.x - d.x, s.y - d.y) < 3.6
        );
        if (!hasVeryCloseScent) {
          state.scentMarks.push({
            id: `scent_${generateId()}`,
            x: d.x,
            y: d.y,
            packId: d.packId,
            packHue: d.packHue,
            timer: 1400,
            maxTimer: 1400,
          });
        }
      }

      // 1. Check for immediate prey right next to carnivore in combat strike reach!
      let immediatePreyDino: Dino | null = null;
      let minPreyDinoDist = 999;
      const combatReach = Math.max(2.4, (d.size || 1) * 1.35);

      if (allowHuntingDinos) {
        const myMass = d.mass || 1000;
        const myHpRatio = d.health / Math.max(1, d.maxHealth || 100);
        for (const other of state.dinos) {
          if (other.species === 'herbivore' && other.health > 0 && !isAirborneOutOfReach(other)) {
            // Matriarch survival rule: avoid conflict with dangerous full-grown herbivores when alone or low health
            if (isCarnMatriarch) {
              const isEasyPrey = other.tier === 'hatchling' || other.tier === 'juvenile' || other.tier === 'sub-adult';
              const otherMass = other.mass || 1000;
              if (!isEasyPrey && (myHpRatio < 0.62 || otherMass > myMass * 0.95)) {
                continue;
              }
            }
            const dist = Math.hypot(other.x - d.x, other.y - d.y);
            if (dist < minPreyDinoDist) {
              minPreyDinoDist = dist;
              immediatePreyDino = other;
            }
          }
        }
      }

      // Check critters & wild animals (Chicken, Duck, Pig, Sheep, Cow)
      let immediateCritter: Critter | null = null;
      let minCritterDist = 999;
      let bestCritterScore = -9999;
      const critterReach = Math.max(1.55, (d.size || 1) * 1.35);
      if (state.critters) {
        for (const c of state.critters) {
          if (c.health > 0) {
            const dist = Math.hypot(c.x - d.x, c.y - d.y);
            const cCal = c.calories || getWildAnimalProfile(c.type).calories;
            // When below 50% hunger (or feeding many mouths), prioritize larger animals (Cow, Sheep, Pig)
            const calBonus = matHuntProfile?.needsLargerFood ? cCal * 0.35 : cCal * 0.1;
            const score = calBonus - dist;
            if (dist < critterReach || score > bestCritterScore) {
              if (dist < minCritterDist) {
                minCritterDist = dist;
              }
              if (score > bestCritterScore || dist < critterReach) {
                bestCritterScore = score;
                immediateCritter = c;
              }
            }
          }
        }
      }

      // Always snap local animals in reach FIRST before risking conflict with a dinosaur!
      if (immediateCritter && Math.hypot(immediateCritter.x - d.x, immediateCritter.y - d.y) < critterReach) {
        d.state = "attacking";
        executeCombatStrike(d, immediateCritter, state, callbacks);
        setThought(d, `Hunting local ${immediateCritter.type} for safe fresh meat!`, true);
        return { handled: true, throttle: 0, yaw: 0 };
      }

      // If living herbivore is in combat reach (and allowed by Matriarch survival/hunger rules): strike!
      if (immediatePreyDino && minPreyDinoDist < combatReach) {
        d.state = "attacking";
        executeCombatStrike(d, immediatePreyDino, state, callbacks);
        setThought(d, `Striking ${immediatePreyDino.name} for larger food!`, true);
        return { handled: true, throttle: 0, yaw: 0 };
      }

      // 2. Check for nearby food on the ground (< 12 tiles)
      let nearestCarcassDist = 999;
      let targetPreyIdx = -1;
      for (let pi = 0; pi < state.prey.length; pi++) {
        const p = state.prey[pi];
        const isMeat = !p.foodCategory || p.foodCategory === 'meat';
        const isRotten = Boolean(p.isRotten || p.isSpoiled || (p.decayTicks && p.decayTicks >= 10800));
        // Carnivores strictly eat fresh meat; rotten meat and spoiled food are reserved for scavenger critters
        if (p.calories > 0 && !p.isBile && isMeat && !isRotten) {
          const dist = Math.hypot(p.x - d.x, p.y - d.y);
          if (dist <= 12.0 && dist < nearestCarcassDist) {
            nearestCarcassDist = dist;
            targetPreyIdx = pi;
          }
        }
      }

      const meatReach = Math.max(1.5, (d.size || 1) * 1.35);
      // If carcass is within bite reach: eat meat capped strictly by missingHunger!
      if (targetPreyIdx !== -1 && nearestCarcassDist < meatReach) {
        const p = state.prey[targetPreyIdx];
        if (p.hasSpiritPressure) {
          const spiritAmt = p.spiritValue || 45;
          p.hasSpiritPressure = false;
          addGroupSpirit(state, d, spiritAmt, 'Ancient Spirit Pressure', (x, y, text, color) => {
            if (!state.combatTexts) state.combatTexts = [];
            state.combatTexts.push({ id: generateId(), targetDinoId: d.id, x, y, text, color, timer: 80, maxTimer: 80, vy: 0.7, offsetY: 0, isCrit: true });
          });
        }
        const missingHunger = Math.max(0, 100 - d.hunger);
        const bite = Math.max(1, Math.min(25, p.calories, Math.ceil(missingHunger)));
        p.calories = Math.max(0, Math.round(p.calories - bite));
        d.hunger = Math.min(100, d.hunger + bite);
        const isBile = p.isBile || p.corpseType === 'bile';
        const isHQ = Boolean(p.isHighQuality || (p.quality && p.quality > 1));
        d.pendingMealCalories = (d.pendingMealCalories || 0) + bite * 1.35;
        d.pendingMealQuality = Math.max(d.pendingMealQuality || 1.0, isHQ ? 2.85 : 1.9);
        if (isBile) {
          d.thirst = Math.min(100, (d.thirst || 50) + Math.min(20, Math.round(bite * 0.8)));
          d.dietQuality = Math.min(4, (d.dietQuality || 0) + 0.15);
        } else {
          d.dietQuality = Math.min(4, (d.dietQuality || 0) + (isHQ ? 0.25 : 0.08));
        }
        callbacks.playSound(isBile ? "eat_soft" : "eat", d.x, d.y);
        d.state = "eating";
        ateFood = true;

        if (p.calories <= 0) {
          state.prey.splice(targetPreyIdx, 1);
        }

        // For a carnivore Matriarch in the 50%-90% animal-hunting band, once hunger is back >= 92% she can resume territory expansion & nest duties
        const fullTarget = isCarnMatriarch && !matHuntProfile?.needsLargerFood ? 94 : 100;
        if (d.hunger >= fullTarget) {
          d.hunger = Math.min(100, d.hunger);
          d.isEatingUntilFull = false;
          d.state = "idle";
          triggerExplosiveDigestionGrowth(d, state, callbacks);
          setThought(d, "Ate fresh meat until satiated! Ready to expand territory & watch over the pack.", true);
          callbacks.addLog(`${d.name} ate meat until satiated!`, "info");
        } else {
          setThought(d, `Eating meat (${Math.round(d.hunger)}/100)...`, true);
        }
        return { handled: true, throttle: 0, yaw: 0 };
      }

      // If nearby carcass exists (< 12 tiles), walk to the nearby meat first (safest food source!)
      if (targetPreyIdx !== -1 && (nearestCarcassDist < minCritterDist || nearestCarcassDist < 7.0)) {
        const p = state.prey[targetPreyIdx];
        const pYaw = normalizeAngle(Math.atan2(p.y - d.y, p.x - d.x) - (d.heading || 0));
        d.state = "walking";
        setThought(d, `Approaching nearby carcass to feed safely (${Math.round(d.hunger)}%).`, true);
        return { handled: true, throttle: 1.0, yaw: Math.max(-1, Math.min(1, pYaw)) };
      }

      // 3. HUNT LOCAL WILD ANIMALS FIRST (especially while carnivore Matriarch hunger is 50% to 90%!)
      if (immediateCritter) {
        const critDist = Math.hypot(immediateCritter.x - d.x, immediateCritter.y - d.y);
        if (critDist < 48 && (!allowHuntingDinos || critDist <= minPreyDinoDist * 1.35)) {
          d.state = "hunting";
          const cYaw = normalizeAngle(Math.atan2(immediateCritter.y - d.y, immediateCritter.x - d.x) - (d.heading || 0));
          const animalLabel = getWildAnimalProfile(immediateCritter.type).label;
          setThought(
            d,
            isCarnMatriarch
              ? `Hunger ${Math.round(d.hunger)}% (${matHuntProfile?.mouthsToFeed || 1} mouths to feed) — expanding scent territory & hunting local ${animalLabel}!`
              : `Hunting local ${animalLabel}!`,
            true
          );
          return { handled: true, throttle: 1.18, yaw: Math.max(-1, Math.min(1, cYaw)) };
        }
      }

      // 4. Below 50% hunger (or with many mouths to feed): hunt larger prey if safe
      if (allowHuntingDinos && immediatePreyDino && minPreyDinoDist < 45) {
        d.state = "hunting";
        const preyYaw = normalizeAngle(Math.atan2(immediatePreyDino.y - d.y, immediatePreyDino.x - d.x) - (d.heading || 0));
        setThought(
          d,
          isCarnMatriarch
            ? `Hunger ${Math.round(d.hunger)}% (<${matHuntProfile?.largeFoodHungerCutoff}% cutoff for ${matHuntProfile?.mouthsToFeed} mouths) — hunting larger food (${immediatePreyDino.name})!`
            : `No nearby meat on ground. Hunting ${immediatePreyDino.name}!`,
          true
        );
        return { handled: true, throttle: 1.22, yaw: Math.max(-1, Math.min(1, preyYaw)) };
      }

      // 5. Check for bugs (juveniles)
      if (state.bugs && state.bugs.length > 0) {
        for (let bi = state.bugs.length - 1; bi >= 0; bi--) {
          const b = state.bugs[bi];
          if (Math.hypot(b.x - d.x, b.y - d.y) < Math.max(1.3, (d.size || 1) * 1.2)) {
            const missingHunger = Math.max(0, 100 - d.hunger);
            const bite = Math.max(1, Math.min(b.calories, Math.ceil(missingHunger)));
            b.calories = Math.max(0, b.calories - bite);
            if (b.calories <= 0) state.bugs.splice(bi, 1);
            d.hunger = Math.min(100, d.hunger + bite);
            callbacks.playSound("eat_soft", d.x, d.y);
            d.state = "eating";
            if (d.hunger >= 100) {
              d.hunger = 100;
              d.isEatingUntilFull = false;
              d.state = "idle";
              setThought(d, "Ate until completely full (100% Satiated)!", true);
            } else {
              setThought(d, `Ate a ${b.type}; still hungry (${Math.round(d.hunger)}/100)...`, true);
            }
            return { handled: true, throttle: 0, yaw: 0 };
          }
        }
      }

      // 6. Patrol expanding scent territory around home nest while searching for local wild animals
      d.state = "hunting";
      if (isCarnMatriarch && d.homeNest) {
        const patrolAngle = ((state.ticks || 0) * 0.012 + (d.packHue || 0)) % (Math.PI * 2);
        const patrolRadius = 9.5 + Math.sin((state.ticks || 0) * 0.005) * 4.5;
        const px = Math.max(5, Math.min(GRID_SIZE - 6, d.homeNest.x + Math.cos(patrolAngle) * patrolRadius));
        const py = Math.max(5, Math.min(GRID_SIZE - 6, d.homeNest.y + Math.sin(patrolAngle) * patrolRadius));
        const patrolYaw = normalizeAngle(Math.atan2(py - d.y, px - d.x) - (d.heading || 0));
        setThought(d, "Expanding pack scent territory and scouting for local wild animals to hunt safely!", true);
        return { handled: true, throttle: 1.0, yaw: Math.max(-1, Math.min(1, patrolYaw)) };
      }
      setThought(d, "Patrolling caldera hunting for local animals and prey!", true);
      return { handled: true, throttle: 1.05, yaw: Math.max(-1, Math.min(1, bearToFood || 0)) };
    }

    // Fallback for piscivores if no specific food source found within vision: roam towards lake/fish direction
    if (!ateFood) {
      d.state = "walking";
      setThought(d, "Hunger below threshold! Searching for nearest fish in water...", true);
      return { handled: true, throttle: 0.9, yaw: Math.max(-1, Math.min(1, bearToFood)) };
    }
  }

  // Neither Thirst nor Hunger threshold is active: allow Priority 3 (other tasks & actions)
  return { handled: false, throttle: 0, yaw: 0 };
}

export function updateEcosystem(state: GameState, callbacks: Callbacks) {
  state.dinos = state.dinos || [];
  state.eggs = state.eggs || [];
  state.prey = state.prey || [];
  state.critters = state.critters || [];
  state.trees = state.trees || [];
  state.combatTexts = state.combatTexts || [];
  state.scentMarks = state.scentMarks || [];
  state.burrows = state.burrows || [];
  state.hazards = state.hazards || [];
  state.shockwaves = state.shockwaves || [];
  state.footprints = state.footprints || [];
  state.waterPools = state.waterPools || [];
  state.trails = state.trails || [];
  state.nests = state.nests || [];

  // Asynchronous Server-Synchronized Clock & 4-Tier Priority Queue Tick Scheduler
  // Priority 1 (Fastest — 60Hz, stride 1): Live Control Players
  // Priority 2 (2nd Fastest — 30Hz, stride 2): AI-Controlled Characters
  // Priority 3 (2nd Slowest — 15Hz, stride 4): Critters, Fish & Bugs
  // Priority 4 (Slowest — 5Hz, stride 12): Food Sources (Vegetation, Carcasses, Eggs, Ground Tiles)
  const serverNow = getServerNow(state);
  const prevTickMs = state.lastAsyncTickMs || serverNow;
  const rawElapsedMs = Math.max(4, Math.min(100, serverNow - prevTickMs));
  state.lastAsyncTickMs = serverNow;
  const asyncTickDelta = Math.max(0.5, Math.min(3.0, rawElapsedMs / 16.6667));

  // 1. Generation Turnover Check
  state.ticks = (state.ticks || 0) + 1;
  const isPriority2AiTick = state.ticks % 2 === 0;
  const isPriority3CritterTick = state.ticks % 4 === 0;
  const isPriority4FoodTick = state.ticks % 12 === 0;

  const isExtinct = state.dinos.length === 0 && state.eggs.length === 0;
  
  if (state.ticks > 30000 || isExtinct) {
      const genomes = [];
      const fitnessScores = [];
      
      for (const d of state.dinos) {
          if (d.genome) {
              genomes.push(d.genome);
              const fitness = GeneticsEngine.calculateFitness(d, state.ticks, d.size * 100, 100, 0, (d.maxHealth - d.health));
              fitnessScores.push(fitness);
          }
      }
      
      while (genomes.length < 10) {
          genomes.push(GeneticsEngine.generateRandomGenome());
          fitnessScores.push(0);
      }
      
      const nextGenGenomes = GeneticsEngine.breedNextGeneration(genomes, fitnessScores);
      
      if (fitnessScores.length > 0) {
          const topFitness = Math.max(...fitnessScores);
          if (!state.fitnessGraph) state.fitnessGraph = [];
          state.fitnessGraph.push(topFitness);
          if (state.fitnessGraph.length > 30) state.fitnessGraph.shift();
      }

      state.generation = (state.generation || 1) + 1;
      state.ticks = 0;
      state.topMatriarchLineage = `Gen ${state.generation - 1} Alpha`;

      // Only respawn starter packs if the ecosystem actually went extinct; NEVER wipe living dinosaurs or active live controllers!
      if (isExtinct) {
          callbacks.addLog(`Ecosystem extinct. Respawning Generation ${state.generation} packs...`, 'info');
          state.dinos = [];
          state.eggs = [];
          state.prey = [];
          
          const spawnPacks = [
             { x: 6, y: Math.floor(GRID_SIZE / 2), packId: 'pack_evo_0', hue: 30, pattern: 'striped' as PackPattern, subspecies: 'Trex' },
             { x: GRID_SIZE - 7, y: Math.floor(GRID_SIZE / 2), packId: 'pack_evo_1', hue: 100, pattern: 'solid' as PackPattern, subspecies: 'Trex' }
          ];
          
          let nextGenIdx = 0;
          spawnPacks.forEach(packInfo => {
             const matriarchTraits = generate24Traits({ boneDensity: 1.2, olfactoryReceptor: 1.5, metabolicEfficiency: 1.0 });
             
             state.dinos.push({
                id: generateId(), x: packInfo.x, y: packInfo.y, vx: 0, vy: 0, heading: 0, name: DRONE_NAMES[Math.floor(Math.random() * DRONE_NAMES.length)], tier: 'elder',
                size: SPECIES_SIZE_MAP[packInfo.subspecies || 'Trex'] || 0.64, hunger: 50 + Math.random() * 50, thirst: 50 + Math.random() * 50, health: 1500, maxHealth: 1500, vocalTimer: 100,
                isMatriarch: true, state: 'idle', age: 20000 * (0.88 + Math.random() * 0.08), maxAge: 20000, dietQuality: Math.random() * 4,
                skills: { hunting: 100, communication: 100, survival: 100 },
                packId: packInfo.packId, packHue: packInfo.hue, packPattern: packInfo.pattern, role: 'matriarch',
                facing: 1, species: 'carnivore', genome: nextGenGenomes[nextGenIdx++] || GeneticsEngine.generateRandomGenome(),
                ...matriarchTraits,
                subspecies: packInfo.subspecies || 'Trex', thought: 'Spawned.',
                ...(() => {
                  const t = generateRandomTraits();
                  return { traits: t, ...getThresholds(t) };
                })()
             });
             
             state.eggs.push({
                id: generateId(),
                x: packInfo.x + (Math.random() * 1.5 - 0.75),
                y: packInfo.y + (Math.random() * 1.5 - 0.75),
                supporter: getNextEggSupporter(state),
                timer: 600 + Math.random() * 200,
                packId: packInfo.packId,
                packHue: packInfo.hue,
                packPattern: packInfo.pattern,
                species: "carnivore",
                subspecies: packInfo.subspecies || 'Trex',
                size: getSpeciesRealisticEggSize(packInfo.subspecies || 'Trex', 'carnivore'),
                ...(() => {
                    const t = generateRandomTraits();
                    return { traits: t, ...getThresholds(t) };
                })(),
                ...generate24Traits()
             });
          });
          
          callbacks.addLog(`Generation ${state.generation} spawned.`, 'success');
      } else {
          callbacks.addLog(`Generation ${state.generation} milestone reached — ecosystem continues seamlessly.`, 'info');
      }
  }

  // --- Director Camera (Tension Evaluation) ---
  let maxTension = -1;
  let highestTensionDino = null;
  
  for (const d of state.dinos) {
     let tension = 0;
     // Threat proximity
     for (const other of state.dinos) {
        if (other.species !== d.species && other.species === 'carnivore') {
           const dist = Math.hypot(d.x - other.x, d.y - other.y);
           if (dist < 20) tension += (20 - dist);
        }
     }
     // Low health adds tension
     if (d.health < d.maxHealth * 0.3) tension += 10;
     
     if (tension > maxTension) {
        maxTension = tension;
        highestTensionDino = d;
     }
  }
  
  // Prevent hijacking view if a character is selected by the user. 
  // We'll let the user manually focus via the new Event UI instead.
  // if (highestTensionDino && maxTension > 15 && !state.focusLocked) {
  //    state.focusedId = highestTensionDino.id;
  // }

  let targetCamX = state.cameraX;
  let targetCamY = state.cameraY;
  const focusedDino = state.dinos.find((d) => d.id === state.focusedId);
  const focusedEgg = state.eggs.find((e) => e.id === state.focusedId);
  const currentSubject = focusedDino || (state.nextFocusedId ? state.dinos.find(d => d.id === state.nextFocusedId) : null);

  // Size-aware camera zoom:
  // 5x is the standard close-up point, while 1x shows the full map
  let characterZoom = 5.0;
  if (currentSubject) {
    const s = currentSubject.size || 1.0;
    characterZoom = Math.max(3.8, Math.min(6.2, 5.0 / Math.pow(s, 0.3)));
  } else if (focusedEgg) {
    characterZoom = 5.5;
  }

  let panSpeed = maxTension > 15 ? 0.05 : 0.08;
  let targetZoom = characterZoom;

  // The only thing the camera should focus on is the selected character.
  // Events happening must NOT change the camera view!
  // Unless locked is on, it goes through the switch selected character logic like normal with zooming rules.
  if (state.focusLocked) {
    // CAMERA LOCKED ON SELECTED CHARACTER:
    // Strictly tracks focused dinosaur or egg without auto-cycling or event interruption
    state.nextFocusedId = undefined;
    state.focusTimer = 900;
    if (focusedDino) {
      targetCamX = focusedDino.x;
      targetCamY = focusedDino.y;
      targetZoom = characterZoom;
      panSpeed = 0.12;
    } else if (focusedEgg) {
      targetCamX = focusedEgg.x;
      targetCamY = focusedEgg.y;
      targetZoom = characterZoom;
      panSpeed = 0.12;
    }
  } else {
    // CAMERA UNLOCKED: AUTO-CYCLE LOGIC WITH ZOOMING RULES
    if (state.focusTimer <= 60) {
      targetZoom = state.halfZoom ? (characterZoom * 0.75) : 3.5;
      panSpeed = 0.05;
      if (!state.nextFocusedId && state.dinos.length > 0) {
        const packs = new Map();
        for (const d of state.dinos) {
          if (!packs.has(d.packId)) packs.set(d.packId, []);
          packs.get(d.packId).push(d);
        }
        const sortedPacks = Array.from(packs.values()).map((pack) => {
          const matriarchIndex = pack.findIndex((d) => d.isMatriarch);
          if (matriarchIndex > 0) {
            const m = pack.splice(matriarchIndex, 1)[0];
            pack.unshift(m);
          }
          return pack;
        });

        let pIdx = -1,
          mIdx = -1;
        if (state.focusedId) {
          for (let i = 0; i < sortedPacks.length; i++) {
            const idx = sortedPacks[i].findIndex((d) => d.id === state.focusedId);
            if (idx !== -1) {
              pIdx = i;
              mIdx = idx;
              break;
            }
          }
        }

        if (pIdx !== -1 && sortedPacks[pIdx]) {
          if (mIdx + 1 < sortedPacks[pIdx].length) {
            state.nextFocusedId = sortedPacks[pIdx][mIdx + 1]?.id;
            state.halfZoom = true;
          } else {
            const nextPIdx = (pIdx + 1) % sortedPacks.length;
            state.nextFocusedId = sortedPacks[nextPIdx]?.[0]?.id;
            state.halfZoom = false;
          }
        } else if (sortedPacks.length > 0 && sortedPacks[0]?.length > 0) {
          state.nextFocusedId = sortedPacks[0][0].id;
          state.halfZoom = false;
        }
      }
      const nextDino = state.dinos.find((d) => d.id === state.nextFocusedId);
      if (nextDino) {
        targetCamX = nextDino.x;
        targetCamY = nextDino.y;
      } else if (focusedDino) {
        targetCamX = focusedDino.x;
        targetCamY = focusedDino.y;
      } else if (focusedEgg) {
        targetCamX = focusedEgg.x;
        targetCamY = focusedEgg.y;
      }
    } else {
      state.nextFocusedId = undefined;
      if (focusedDino) {
        targetCamX = focusedDino.x;
        targetCamY = focusedDino.y;
        targetZoom = characterZoom;
      } else if (focusedEgg) {
        targetCamX = focusedEgg.x;
        targetCamY = focusedEgg.y;
        targetZoom = characterZoom;
      } else {
        targetZoom = 1.0; // Ambient overview of whole map
      }
    }
  }

  if (state.manualZoom != null && typeof state.manualZoom === 'number' && !isNaN(state.manualZoom)) {
    targetZoom = Math.max(1.0, Math.min(30.0, state.manualZoom));
  }

  // One-time world sanitizer: convert any legacy inner-crater non-spire ROCK maze tiles into walkable lush alpine meadow and thin out clustered rock traps
  if (!(state as any).__rockMazeSanitized && Array.isArray(state.grid)) {
    (state as any).__rockMazeSanitized = true;
    const mid = state.grid.length * 0.5;
    const rimStart = mid - 3.5;
    for (let gx = 0; gx < state.grid.length; gx++) {
      const col = state.grid[gx];
      if (!Array.isArray(col)) continue;
      for (let gy = 0; gy < col.length; gy++) {
        const t = col[gy];
        if (!t) continue;
        const dCenter = Math.hypot(gx - mid, gy - mid);
        if (t.type === 'ROCK' && !t.isSpire && dCenter < rimStart) {
          t.type = 'JUNGLE';
          t.grassStage = Math.max(2, t.grassStage || 2);
          t.grassCalories = Math.max(24, t.grassCalories || 24);
        } else if (t.biomeZone === 'rocky_peaks' && t.type === 'JUNGLE' && (t.grassStage || 0) < 2) {
          t.grassStage = 2;
          t.grassCalories = Math.max(24, t.grassCalories || 24);
        }
      }
    }
    if (Array.isArray(state.rocks) && state.rocks.length > 0) {
      const keptRocks: Rock[] = [];
      for (let i = 0; i < state.rocks.length; i++) {
        const rk = state.rocks[i];
        if (!rk) continue;
        if ((rk.stackIndex || 0) > 1) continue; // Cap stack height so no towering Lego pillars remain inside play area
        const dCenter = Math.hypot(rk.x - mid, rk.y - mid);
        if (rk.subType === 'tall_rock' && dCenter < rimStart - 3.0) continue;
        const tooClose = keptRocks.some(
          (other) => (other.stackIndex || 0) === 0 && (rk.stackIndex || 0) === 0 && Math.hypot(other.x - rk.x, other.y - rk.y) < 4.2
        );
        if (!tooClose) {
          keptRocks.push(rk);
        }
      }
      state.rocks = keptRocks;
    }
  }

  // Enforce 10-second Sniff auto-off timer across global smell sense and all dinosaurs
  const nowSniffCheck = state.serverNowMs || Date.now();
  let anySniffStillActive = false;
  for (const d of state.dinos) {
    if (d.sniffActiveUntil) {
      if (nowSniffCheck >= d.sniffActiveUntil) {
        d.sniffActiveUntil = 0;
      } else {
        anySniffStillActive = true;
      }
    }
  }
  const globalSniffUntil = (state as any).sniffActiveUntil || 0;
  if (globalSniffUntil > 0) {
    if (nowSniffCheck >= globalSniffUntil) {
      (state as any).sniffActiveUntil = 0;
      if (state.activeSenses && !anySniffStillActive) {
        state.activeSenses.smell = false;
      }
    } else {
      anySniffStillActive = true;
    }
  } else if (state.activeSenses?.smell && !anySniffStillActive) {
    // If smell was turned on without a timer, start a 10-second auto-off timer now
    (state as any).sniffActiveUntil = nowSniffCheck + 10000;
  }

  // When zoomed out to Whole Map (1x), center the camera on the 64x64 crater center (32, 32) so the map is centered properly
  const isWholeMapOverview = targetZoom <= 1.35;
  const finalTargetX = isWholeMapOverview ? GRID_SIZE / 2 : targetCamX;
  const finalTargetY = isWholeMapOverview ? GRID_SIZE / 2 : targetCamY;

  if (!state.isManualCamera) {
    state.cameraX += (finalTargetX - state.cameraX) * (isWholeMapOverview ? 0.14 : panSpeed);
    state.cameraY += (finalTargetY - state.cameraY) * (isWholeMapOverview ? 0.14 : panSpeed);
  }
  state.zoom += (targetZoom - state.zoom) * (state.manualZoom != null ? 0.08 : 0.03);

  // Dynamic Weather Water Sources & Valley Basin Water Gathering While Raining:
  // - Whenever it is raining (RAIN, STORM, MONSOON, FLOOD), water sources gather in the 8 low-lying valley basins!
  // - Under CLEAR skies, temporary rain-fed valley pools gradually evaporate back to lush valley floor grass.
  const isRainingOrFlood =
    state.weather === 'RAIN' ||
    state.weather === 'STORM' ||
    state.weather === 'FLOOD' ||
    state.weather === 'MONSOON';
  const isFloodOrMonsoon =
    state.weather === 'FLOOD' || state.weather === 'MONSOON' || state.weather === 'STORM';

  const valleyBasinList: Array<{ x: number; y: number; radius: number }> =
    (state as any).valleyBasins || [
      { x: Math.round(GRID_SIZE / 2 - 46), y: Math.round(GRID_SIZE / 2 - 38), radius: 13.5 },
      { x: Math.round(GRID_SIZE / 2 + 48), y: Math.round(GRID_SIZE / 2 - 42), radius: 14.0 },
      { x: Math.round(GRID_SIZE / 2 - 56), y: Math.round(GRID_SIZE / 2 + 24), radius: 13.0 },
      { x: Math.round(GRID_SIZE / 2 + 54), y: Math.round(GRID_SIZE / 2 + 28), radius: 14.5 },
      { x: Math.round(GRID_SIZE / 2 - 22), y: Math.round(GRID_SIZE / 2 - 64), radius: 12.5 },
      { x: Math.round(GRID_SIZE / 2 + 24), y: Math.round(GRID_SIZE / 2 + 62), radius: 13.5 },
      { x: Math.round(GRID_SIZE / 2 - 68), y: Math.round(GRID_SIZE / 2 - 12), radius: 12.5 },
      { x: Math.round(GRID_SIZE / 2 + 66), y: Math.round(GRID_SIZE / 2 - 8), radius: 13.0 },
    ];

  if (isRainingOrFlood && state.ticks % 20 === 0) {
    const poolRadius = isFloodOrMonsoon ? 3.2 : 2.35;
    for (let vIdx = 0; vIdx < valleyBasinList.length; vIdx++) {
      const vb = valleyBasinList[vIdx];
      const poolId = `valley_rain_pool_${vIdx}`;
      let existingPool = state.waterPools.find((wp) => wp.id === poolId);
      if (!existingPool) {
        existingPool = {
          id: poolId,
          x: vb.x,
          y: vb.y,
          radius: poolRadius,
          capacity: 140,
          isLake: false,
          isRainPool: true,
        };
        state.waterPools.push(existingPool);
      } else {
        existingPool.radius = poolRadius;
      }

      const ext = Math.ceil(poolRadius + 1);
      for (let dx = -ext; dx <= ext; dx++) {
        for (let dy = -ext; dy <= ext; dy++) {
          const tx = vb.x + dx;
          const ty = vb.y + dy;
          const vTile = state.grid[tx]?.[ty];
          if (!vTile || vTile.type === 'NEST' || vTile.type === 'ROCK' || vTile.type === 'CRATER') continue;
          const d = Math.hypot(dx, dy);
          if (d <= poolRadius - 0.35) {
            vTile.type = 'WATER';
          } else if (d <= poolRadius + 0.45 && vTile.type !== 'WATER') {
            vTile.type = 'PUDDLE';
          }
        }
      }
    }
  } else if ((state.weather === 'CLEAR' || state.weather === 'OVERCAST') && state.ticks % 30 === 0) {
    // Gradually evaporate rain-fed valley pools under dry skies
    const rainPools = state.waterPools.filter((wp) => wp.isRainPool);
    if (rainPools.length > 0 && Math.random() < (state.weather === 'CLEAR' ? 0.35 : 0.12)) {
      const poolToEvap = rainPools[Math.floor(Math.random() * rainPools.length)];
      const ext = Math.ceil((poolToEvap.radius || 3.2) + 2);
      for (let dx = -ext; dx <= ext; dx++) {
        for (let dy = -ext; dy <= ext; dy++) {
          const tx = Math.round(poolToEvap.x + dx);
          const ty = Math.round(poolToEvap.y + dy);
          const vTile = state.grid[tx]?.[ty];
          if (vTile && (vTile.type === 'WATER' || vTile.type === 'PUDDLE') && vTile.baseDryType !== 'WATER') {
            vTile.type = vTile.baseDryType || 'JUNGLE';
            if (vTile.type === 'JUNGLE') {
              vTile.grassStage = 3;
              vTile.grassCalories = 32;
            }
          }
        }
      }
      state.waterPools = state.waterPools.filter((wp) => wp.id !== poolToEvap.id);
    }
  }

  for (let i = 0; i < 36; i++) {
    const rx = Math.floor(Math.random() * GRID_SIZE);
    const ry = Math.floor(Math.random() * GRID_SIZE);
    const tile = state.grid[rx]?.[ry];
    if (tile && tile.z < 10 && tile.type !== 'WATER' && tile.type !== 'NEST' && tile.type !== 'ROCK' && tile.type !== 'CRATER') {
      if (isFloodOrMonsoon) {
        const lakes = state.waterPools.filter((wp) => wp.isLake || wp.radius >= 2.0);
        const nearLake = lakes.some((lk) => Math.hypot(rx - lk.x, ry - lk.y) <= lk.radius + 7.5);
        if (nearLake && Math.random() < (state.weather === 'MONSOON' ? 0.14 : 0.10)) {
          tile.type = 'PUDDLE';
          if (!state.waterPools.find((wp) => Math.hypot(wp.x - rx, wp.y - ry) < 1.5)) {
            state.waterPools.push({ id: `puddle_${rx}_${ry}`, x: rx, y: ry, radius: 1.2, capacity: 60, isRainPool: true });
          }
        }
      } else if (state.weather === 'CLEAR' || state.weather === 'OVERCAST') {
        if (tile.type === 'PUDDLE') {
          if (Math.random() < (state.weather === 'CLEAR' ? 0.22 : 0.08)) {
            tile.type = tile.baseDryType || 'JUNGLE';
            tile.grassStage = tile.type === 'JUNGLE' ? 2 : 0;
            tile.grassCalories = tile.type === 'JUNGLE' ? 14 : 0;
            state.waterPools = state.waterPools.filter((wp) => wp.id !== `puddle_${rx}_${ry}`);
          }
        }
      }
    }
  }

  if ((state.weather === 'MONSOON' || state.weather === 'STORM') && Math.random() < 0.005) {
    callbacks.playSound("thunder", GRID_SIZE / 2, GRID_SIZE / 2);
  }

  // Weather State Machine & Exact Durations (60Hz ticks):
  // - More CLEAR days than event weather
  // - RAIN lasts 30 seconds (1800 ticks)
  // - FLOOD lasts 1 minute (3600 ticks)
  // - MONSOON lasts 3 minutes (10800 ticks)
  state.weatherTimer--;
  if (state.weatherTimer <= 0) {
    let nextWeather: GameState['weather'] = "CLEAR";

    if (
      state.weather === "RAIN" ||
      state.weather === "FLOOD" ||
      state.weather === "MONSOON" ||
      state.weather === "STORM" ||
      state.weather === "SNOW"
    ) {
      // Always follow any weather event with a long CLEAR period so Clear days are the majority!
      nextWeather = "CLEAR";
      state.weatherTimer = 9000 + Math.floor(Math.random() * 5400); // 2.5 to 4 minutes of Clear sky
    } else {
      const rand = Math.random();
      if (state.season === "WINTER") {
        if (rand < 0.72) nextWeather = "CLEAR";
        else if (rand < 0.85) nextWeather = "OVERCAST";
        else nextWeather = "SNOW";
      } else {
        // 72% CLEAR, 11% OVERCAST, 9% RAIN (30s), 5% FLOOD (1m), 3% MONSOON (3m)
        if (rand < 0.72) nextWeather = "CLEAR";
        else if (rand < 0.83) nextWeather = "OVERCAST";
        else if (rand < 0.92) nextWeather = "RAIN";
        else if (rand < 0.97) nextWeather = "FLOOD";
        else nextWeather = "MONSOON";
      }

      if (nextWeather === "RAIN") {
        state.weatherTimer = 1800; // 30 seconds at 60Hz
      } else if (nextWeather === "FLOOD") {
        state.weatherTimer = 3600; // 1 minute at 60Hz
      } else if (nextWeather === "MONSOON") {
        state.weatherTimer = 10800; // 3 minutes at 60Hz
      } else if (nextWeather === "SNOW") {
        state.weatherTimer = 2400; // 40 seconds
      } else if (nextWeather === "OVERCAST") {
        state.weatherTimer = 3000; // 50 seconds
      } else {
        state.weatherTimer = 9000 + Math.floor(Math.random() * 5400); // 2.5 to 4 minutes of Clear sky
      }
    }

    state.weather = nextWeather;
    callbacks.addLog(`Weather shifted to ${state.weather}`, "info");
  }

  // Smoothly update temperature and humidity based on season and weather
  let targetTemp = 15;
  let targetHum = 40;
  if (state.season === "SUMMER") targetTemp = 28;
  if (state.season === "WINTER") targetTemp = -10;
  if (state.season === "SPRING") targetTemp = 12;
  if (state.season === "FALL") targetTemp = 8;
  
  if (state.weather === "MONSOON" || state.weather === "STORM") { targetTemp -= 5; targetHum = 95; }
  else if (state.weather === "FLOOD") { targetTemp -= 4; targetHum = 90; }
  else if (state.weather === "RAIN") { targetTemp -= 3; targetHum = 78; }
  else if (state.weather === "SNOW") { targetTemp -= 2; targetHum = 70; }
  else if (state.weather === "OVERCAST") { targetHum = 58; }
  
  state.temperature += (targetTemp - state.temperature) * 0.005;
  state.humidity += (targetHum - state.humidity) * 0.005;

  // Dynamic Wind Simulation (Gentle in Clear, Strong in Storm, Strongest in Heavy Storm / Monsoon)
  (state as any).windDirection = ((state as any).windDirection || 0.35) + (Math.random() - 0.5) * 0.003;
  let targetWindSpeed = 0.45;
  if (state.weather === 'OVERCAST') targetWindSpeed = 0.75;
  else if (state.weather === 'SNOW') targetWindSpeed = 0.95;
  else if (state.weather === 'RAIN') targetWindSpeed = 1.35;
  else if (state.weather === 'FLOOD') targetWindSpeed = 2.2;
  else if (state.weather === 'STORM') targetWindSpeed = 2.9; // Strong wind during Storm
  else if (state.weather === 'MONSOON') targetWindSpeed = 4.5; // Strongest wind during Heavy Storm (Monsoon)

  const activeTornado = state.hazards.find(h => h.type === 'tornado');
  if (activeTornado) {
    targetWindSpeed = 5.4;
  }

  (state as any).windSpeed = ((state as any).windSpeed || 0.45) + (targetWindSpeed - ((state as any).windSpeed || 0.45)) * 0.04;
  (state as any).windGust = Math.max(
    0,
    (0.55 + 0.45 * Math.sin(state.ticks * 0.06)) * ((state as any).windSpeed * 0.75)
  );

  // Severe Monsoon Event: Tornado Hazard
  if ((state.weather === 'MONSOON' || state.weather === 'STORM') && state.season === 'SUMMER' && Math.random() < 0.0006) {
    const hasTornado = state.hazards.some(h => h.type === 'tornado');
    if (!hasTornado) {
      state.hazards.push({
        id: generateId(),
        type: 'tornado',
        x: Math.floor(Math.random() * (GRID_SIZE - 16)) + 8,
        y: Math.floor(Math.random() * (GRID_SIZE - 16)) + 8,
        timer: 650,
        radius: 3.8,
        vx: (Math.random() - 0.5) * 0.08,
        vy: (Math.random() - 0.5) * 0.08,
        size: 1.5,
      });
      callbacks.addLog("🌪️ SEVERE WEATHER EVENT: Violent Tornado touched down inside the crater!", "alert");
      callbacks.playSound("roar_heavy", GRID_SIZE / 2, GRID_SIZE / 2);
    }
  }

  // Handle Herbivore Migration Spawning
  if (state.migrationTimer !== undefined && state.migrationTimer > 0) {
    state.migrationTimer--;
    if (state.migrationTimer <= 0) {
      const isNorth = Math.random() > 0.5;
      const startNodeIndex = isNorth ? 0 : state.migrationPath.length - 1;
      const stegoStart = state.migrationPath[startNodeIndex];
      const pathDir = isNorth ? 1 : -1;
      
      const herbiTypes = ['Ankylosaurus', 'Pachycephalosaurus', 'Stegosaurus', 'Triceratops'];
      const newSubspecies = herbiTypes[Math.floor(Math.random() * herbiTypes.length)];
      
      if (state.migratingHerd && state.migratingHerd.length > 0) {
          // Respawn existing herd
          state.migratingHerd.forEach(d => {
              // Give them back some stats and age them up slightly
              d.hunger = 50 + Math.random() * 50;
              d.thirst = 50 + Math.random() * 50;
              d.health = d.maxHealth;
              d.age += 150; 
              if(d.age > d.maxAge) d.age = d.maxAge;
              
              // Move them to spawn edge
              d.x = stegoStart.x + (Math.random() * 4 - 2);
              d.y = stegoStart.y + (Math.random() * 4 - 2);
              d.vx = 0;
              d.vy = 0;
              if (!Number.isFinite(d.heading)) d.heading = 0;
              d.pathIndex = startNodeIndex;
              d.pathDirection = pathDir;
              d.facing = 1;
              d.thought = d.isMatriarch ? "Returning to the crater." : "Following the herd back.";
              d.state = "idle";
              
              state.dinos.push(d);
          });
          const returningSubspecies = state.migratingHerd[0]?.subspecies || 'Triceratops';
          callbacks.addLog(
            `The herd has returned to the crater from the ${isNorth ? "North" : "South"}!`,
            "info",
            { type: 'migration', x: stegoStart.x, y: stegoStart.y, subspecies: returningSubspecies }
          );
          state.migratingHerd = []; // Clear stored
      } else {
          // Spawn new Stego herd
          const stegoPackId = "pack_stego_" + generateId();
          const stegoHue = 210;
          const numStegos = Math.floor(Math.random() * 3) + 2; // 1 Matriarch + 1 to 3 sub-adults
          let spawned = 0;
          
          for (let i = 0; i < numStegos; i++) {
            const isMatriarch = i === 0;
            const matriarchTraits = generate24Traits({ boneDensity: 1.5, olfactoryReceptor: 1.0, metabolicEfficiency: 1.2 });
            let inheritedTraits = { ...matriarchTraits };
            if (!isMatriarch) {
               for (const key of Object.keys(inheritedTraits)) {
                  if (typeof inheritedTraits[key] === 'number') {
                      inheritedTraits[key] = Math.max(0.7, inheritedTraits[key] + (Math.random() * 0.2 - 0.1));
                  }
               }
            }
            let initialAge = isMatriarch ? (20000 * (0.88 + Math.random() * 0.08)) : 5000 + (Math.random() * 8000); 
            let tier = isMatriarch ? "elder" : (initialAge < 2000 ? "hatchling" : initialAge < 6600 ? "juvenile" : initialAge < 13200 ? "sub-adult" : initialAge < 18000 ? "adult" : "elder");
            
            state.dinos.push({
              id: generateId(),
              x: stegoStart.x + (Math.random() * 4 - 2),
              y: stegoStart.y + (Math.random() * 4 - 2),
              vx: 0,
              vy: 0,
              heading: 0,
              name: ["Iota", "Kappa", "Lambda", "Mu", "Nu", "Xi", "Omicron", "Pi", "Rho", "Sigma", "Tau", "Upsilon", "Phi", "Chi", "Psi", "Omega"][i],
              tier: tier as any,
              size: (SPECIES_SIZE_MAP[newSubspecies] || 0.56) * (isMatriarch ? 1.0 : 0.72),
              hunger: 100, thirst: 100, health: isMatriarch ? 1500 : 800, maxHealth: isMatriarch ? 1500 : 800,
              vocalTimer: Math.random() * 200 + 100,
              isMatriarch: isMatriarch,
              thought: isMatriarch ? "Leading migration." : "Following herd.",
              state: "idle",
              age: initialAge, maxAge: 20000, dietQuality: 3,
              skills: { hunting: 0, communication: 50, survival: 50 },
              ...inheritedTraits,
              ...(() => {
                const t = generateRandomTraits();
                return { traits: t, ...getThresholds(t) };
              })(),
              subspecies: newSubspecies,
              packId: stegoPackId, packHue: stegoHue, packPattern: "spotted",
              role: isMatriarch ? "matriarch" : "defender",
              facing: 1, species: "herbivore",
              pathIndex: startNodeIndex, pathDirection: pathDir,
            });
            spawned++;
          }
          callbacks.addLog(
            `A new herd has entered the crater from the ${isNorth ? "North" : "South"}!`,
            "info",
          );
      }
      state.migrationTimer = undefined;
    }
  }

  // Check if we need to schedule a new migration
  if (
    state.migrationTimer === undefined &&
    state.dinos.filter((d) => d.species === "herbivore").length === 0
  ) {
    state.migrationTimer = 8000 + Math.random() * 5000; // Schedule next migration
  }

  // Time and Season progression
  state.timeOfDay += 0.005; // 24-hour cycle
  if (state.timeOfDay >= 24) state.timeOfDay = 0;

  state.seasonTimer--;
  if (state.seasonTimer <= 0) {
    const s = ["SPRING", "SUMMER", "FALL", "WINTER"] as const;
    state.season = s[(s.indexOf(state.season) + 1) % s.length];
    state.seasonTimer = 18000;
    callbacks.addLog(`Season changed to ${state.season}`, "success");
  }

  // Priority 4 (Slowest Tick Rate): Dynamic Ground Grass & Flora Growth + Corpse/Food Spoilage
  if (isPriority4FoodTick) {
    const isSpring = state.season === 'SPRING';
    const isSummer = state.season === 'SUMMER';
    const isWinter = state.season === 'WINTER';
    const isRain = state.weather === 'RAIN' || state.weather === 'STORM';
    
    // Fast growth rates calibrated to visible lifelike recovery
    let growthRate = 1.6;
    if (isSpring) growthRate *= 2.5;
    if (isSummer) growthRate *= 1.8;
    if (isWinter) growthRate *= 0.6; // slow winter dormancy
    if (isRain) growthRate *= 2.2;   // rain accelerates germination

    // Sample across grid to simulate fast organic patch spread using spatial hash queries
    for (let s = 0; s < 90; s++) {
      const sx = Math.floor(Math.random() * GRID_SIZE);
      const sy = Math.floor(Math.random() * GRID_SIZE);
      const tile = state.grid[sx]?.[sy];
      if (!tile || tile.type === 'WATER' || tile.type === 'ROCK' || tile.type === 'CRATER') continue;

      // 1. Mud-to-Grass Colonization:
      if (tile.type === 'MUD') {
        tile.grassCalories = (tile.grassCalories || 0) + (5.2 * growthRate);
        if (tile.grassCalories >= 5) {
          tile.grassStage = 1;
          tile.type = (tile.biomeZone === 'lush_meadow' || tile.biomeZone === 'riparian' || tile.biomeZone === 'oak_forest' || tile.biomeZone === 'birch_grove') ? 'JUNGLE' : 'DIRT';
          
          const nearTrees = PhysicsEngine.getTreesNear(state.trees, sx, sy);
          if (state.trees && !nearTrees.some(t => Math.hypot(t.x - sx, t.y - sy) < 1.1)) {
            const baseCal = getFloraBaseCalories('grass');
            state.trees.push({
              id: generateId(),
              x: sx + (Math.random() * 0.4 - 0.2),
              y: sy + (Math.random() * 0.4 - 0.2),
              size: 0.85 + Math.random() * 0.3,
              type: 'grass',
              calories: baseCal,
              maxCalories: baseCal,
              isHighQuality: false,
              quality: 1,
              growthStage: 1,
              regenTimer: 0,
            });
          }
        }
        continue;
      }

      if (tile.type === 'BADLANDS') continue;

      // 2. Fast Grass Growth on Grass & Dirt Tiles (only when not actively trampled)
      if ((tile.trampledTimer || 0) <= 0) {
        if ((tile.trampleWear || 0) > 0 && tile.type === 'JUNGLE') {
          tile.trampleWear = Math.max(0, (tile.trampleWear || 0) - 0.12 * growthRate);
        }
        if (tile.grassCalories !== undefined && tile.grassCalories < (tile.maxGrassCalories || 35)) {
          tile.grassCalories = Math.min(tile.maxGrassCalories || 35, tile.grassCalories + 4.5 * growthRate);
          if ((tile.trampleWear || 0) >= 0.25) {
            tile.grassStage = 1; // Broken-down grass + dirt mix until trampleWear heals
          } else if (tile.grassCalories >= 24) tile.grassStage = 3;
          else if (tile.grassCalories >= 14) tile.grassStage = 2;
          else if (tile.grassCalories >= 5) tile.grassStage = 1;
          else tile.grassStage = 0;
        }
      }

      // Sprout 3D Flora Patches when grass tiles thrive & spread (excluding Desert except Oasis tiles)
      if (
        tile.grassStage &&
        tile.grassStage >= 2 &&
        tile.biomeZone !== 'desert' &&
        state.trees &&
        state.trees.length < 14500 &&
        Math.random() < 0.42
      ) {
        const nearTrees = PhysicsEngine.getTreesNear(state.trees, sx, sy);
        const nearRocks = PhysicsEngine.getRocksNear(state.rocks, sx, sy);
        const hasNearbyTree = nearTrees.some(t => Math.hypot(t.x - sx, t.y - sy) < 0.32);
        const nearWater = state.waterPools && state.waterPools.some(wp => Math.hypot(wp.x - sx, wp.y - sy) < (wp.radius + 0.6));
        const nearRock = nearRocks.some(r => Math.hypot(r.x - sx, r.y - sy) < 0.95);
        if (!hasNearbyTree && !nearWater && !nearRock) {
          const sproutRoll = Math.random();
          let sproutType: Tree['type'] = 'grass';
          if (tile.grassStage >= 3) {
            if (sproutRoll < 0.56) sproutType = 'grass';
            else if (sproutRoll < 0.76) sproutType = 'flower';
            else if (sproutRoll < 0.85) sproutType = 'clover';
            else if (sproutRoll < 0.92) sproutType = 'fern';
            else if (sproutRoll < 0.98) sproutType = 'berry_bush';
            else sproutType = 'melon_patch';
          }
          const clusterCount = sproutType === 'grass' || sproutType === 'flower' ? 3 : 1;
          for (let ci = 0; ci < clusterCount; ci++) {
            const baseCal = getFloraBaseCalories(sproutType);
            const isHQ = sproutType !== 'grass' && Math.random() < 0.22;
            const hasSpiritPower = isHQ && Math.random() < 0.42;
            const maxCal = isHQ ? Math.round(baseCal * 1.25) : baseCal;
            const sproutSize = sproutType === 'melon_patch' ? 0.72 : Math.random() * 0.25 + 0.88;
            const sproutStats = PhysicsEngine.getTreeStructuralStats({ type: sproutType, size: sproutSize });
            state.trees.push({
              id: generateId(),
              x: sx + (Math.random() * 0.9 - 0.45),
              y: sy + (Math.random() * 0.9 - 0.45),
              size: sproutSize,
              type: sproutType,
              calories: maxCal,
              maxCalories: maxCal,
              isHighQuality: isHQ,
              quality: isHQ ? 2 : 1,
              eatenCooldownUntil: getServerNow(state) + 2500,
              hasSpiritPower: hasSpiritPower || undefined,
              spiritValue: hasSpiritPower ? 24 : undefined,
              growthStage: 2,
              regenTimer: 0,
              health: sproutStats.maxHealth,
              maxHealth: sproutStats.maxHealth,
              treeMass: sproutStats.treeMass,
            });
          }
        }
      }
    }

    // 3. Smart Sapling Outgrowth Around Living Mature Trees:
    if (state.trees && state.trees.length < 14500 && Math.random() < 0.38) {
      const sampleIdx = Math.floor(Math.random() * state.trees.length);
      const parentCandidate = state.trees[sampleIdx];
      if (
        parentCandidate &&
        !parentCandidate.isBroken &&
        ['oak', 'pine', 'birch', 'wide_canopy', 'ancient_tree'].includes(parentCandidate.type)
      ) {
        const sAng = Math.random() * Math.PI * 2;
        const sDist = 1.3 + Math.random() * 1.05;
        const sx = parentCandidate.x + Math.cos(sAng) * sDist;
        const sy = parentCandidate.y + Math.sin(sAng) * sDist;
        const sTile = state.grid[Math.floor(sx)]?.[Math.floor(sy)];
        const nearSapTrees = PhysicsEngine.getTreesNear(state.trees, sx, sy);
        if (
          sTile &&
          sTile.type !== 'WATER' &&
          sTile.type !== 'PUDDLE' &&
          sTile.type !== 'ROCK' &&
          sTile.biomeZone !== 'desert' &&
          !nearSapTrees.some((t) => Math.hypot(t.x - sx, t.y - sy) < 0.55)
        ) {
          const sapSize = 0.72 + Math.random() * 0.28;
          const sapModel = Math.random() < 0.5 ? 'TREE_10_Sapling' : 'TREE_09_YoungTree';
          const sapCal = getFloraBaseCalories('sapling');
          const sapStats = PhysicsEngine.getTreeStructuralStats({ type: 'sapling', size: sapSize, modelName: sapModel });
          state.trees.push({
            id: generateId(),
            x: sx,
            y: sy,
            size: sapSize,
            type: 'sapling',
            modelName: sapModel,
            calories: sapCal,
            maxCalories: sapCal,
            isHighQuality: false,
            quality: 1,
            growthStage: 1,
            regenTimer: 0,
            health: sapStats.maxHealth,
            maxHealth: sapStats.maxHealth,
            treeMass: sapStats.treeMass,
            parentTreeId: parentCandidate.id,
          });
        }
      }
    }

    // Priority 4 (Slowest Tick Rate): Update Prey (Corpses & Meat Sources) with dtScale = 12
    // Fresh meat stays fresh for 3 full minutes (10800 ticks at 60Hz) before turning into spoiled meat,
    // which then spawns scavenger critters that consume the spoiled meat over the next 30s (1800 ticks) until it disappears!
    for (let i = state.prey.length - 1; i >= 0; i--) {
      const p = state.prey[i];
      // Immediately despawn any carcass that has reached 0 calories before decay/spoil logic can resurrect it
      if ((p.calories ?? 0) <= 0.4) {
        const removedId = p.id;
        state.prey.splice(i, 1);
        for (let ci = state.critters.length - 1; ci >= 0; ci--) {
          if (state.critters[ci].targetEggId === `prey::${removedId}`) {
            state.critters.splice(ci, 1);
          }
        }
        continue;
      }

      p.decayTicks = (p.decayTicks || 0) + 12;

      const isMeatSource = !p.foodCategory || p.foodCategory === 'meat' || p.foodCategory === 'fish';
      if (isMeatSource && !p.isRotten && !p.isSpoiled && p.decayTicks >= 10800) {
        p.isRotten = true;
        p.isSpoiled = true;
        p.hasFlies = true;
        (p as any).spoiledTicksRemaining = 1800; // 30 seconds at 60Hz (1800 ticks) after 3 minutes of freshness
        // Never inflate a low-calorie or empty carcass back into a fresh 40-cal pile
        (p as any).spoiledInitialCalories = Math.max(1, Number(p.calories) || 1);
        p.calories = (p as any).spoiledInitialCalories;

        // Spawn 1-2 scavenger critters specifically when a meat source turns into spoiled meat!
        const activeCrittersForMeat = state.critters.filter(c => c.targetEggId === `prey::${p.id}`).length;
        if (activeCrittersForMeat === 0 && state.critters.length < 36) {
          const nearestBurrow = state.burrows.reduce((best: any, b: any) => {
            const d = Math.hypot(b.x - p.x, b.y - p.y);
            return !best || d < best.dist ? { burrow: b, dist: d } : best;
          }, null)?.burrow;
          const scavengeTypes: ("wolf" | "boar" | "badger")[] = ["wolf", "boar", "badger"];
          const spawnCount = (p.calories || 0) >= 80 ? 2 : 1;
          for (let k = 0; k < spawnCount; k++) {
            const cType = scavengeTypes[(i + k) % scavengeTypes.length];
            const baseSize = cType === "wolf" ? 0.40 : cType === "boar" ? 0.36 : 0.32;
            const cSize = baseSize * 0.85;
            const maxHp = getCritterMaxHp(cType, cSize, baseSize);
            const angle = Math.random() * Math.PI * 2;
            const spawnDist = nearestBurrow && Math.hypot(nearestBurrow.x - p.x, nearestBurrow.y - p.y) < 4.5 ? 1.8 : 1.35;
            const sx = Math.max(2, Math.min(GRID_SIZE - 3, p.x + Math.cos(angle) * spawnDist));
            const sy = Math.max(2, Math.min(GRID_SIZE - 3, p.y + Math.sin(angle) * spawnDist));
            state.critters.push({
              id: generateId(),
              x: sx,
              y: sy,
              health: maxHp,
              maxHealth: maxHp,
              state: 'walking',
              baseSize,
              size: cSize,
              age: 0,
              maxAge: 2000,
              food: 0,
              burrowId: nearestBurrow?.id || 'spoiled_scavenger',
              type: cType,
              heading: Math.atan2(p.y - sy, p.x - sx),
              targetEggId: `prey::${p.id}`,
            });
          }
        }
      } else if (!isMeatSource && !p.isSpoiled && p.decayTicks >= 7200) {
        p.isSpoiled = true;
        p.isRotten = true;
        (p as any).spoiledTicksRemaining = 1800;
        (p as any).spoiledInitialCalories = Math.max(1, Number(p.calories) || 1);
      }

      if (p.isRotten || p.isSpoiled) {
        p.isRotten = true;
        p.isSpoiled = true;
        if ((p as any).spoiledTicksRemaining === undefined) {
          (p as any).spoiledTicksRemaining = 1800;
          (p as any).spoiledInitialCalories = Math.max(1, Number(p.calories) || 1);
        }
        (p as any).spoiledTicksRemaining -= 12;
        const remRatio = Math.max(0, (p as any).spoiledTicksRemaining / 1800);
        const initCal = Math.max(1, Number((p as any).spoiledInitialCalories) || 1);
        const curCal = typeof p.calories === 'number' ? p.calories : initCal;
        p.calories = Math.max(0, Math.min(curCal, initCal * remRatio));

        // Promptly remove decayed meat once its scavenger cleanup window finishes or calories drop below 1
        if ((p as any).spoiledTicksRemaining <= 0 || (p.calories ?? 0) <= 1.0) {
          const removedId = p.id;
          state.prey.splice(i, 1);
          for (let ci = state.critters.length - 1; ci >= 0; ci--) {
            if (state.critters[ci].targetEggId === `prey::${removedId}`) {
              state.critters.splice(ci, 1);
            }
          }
          continue;
        }
      } else if ((p.calories ?? 0) <= 0.8) {
        state.prey.splice(i, 1);
      }
    }
  }

  // Update clouds
  if (state.clouds) {
    for (const c of state.clouds) {
      c.x += c.speed;
      if (c.x > GRID_SIZE + 5) {
        c.x = -5;
        c.y = Math.random() * GRID_SIZE;
      }
    }
  }

  // Decay footprints, trails, scentMarks, and shockwaves (with fast fadeout and strict memory bounds)
  for (let i = state.footprints.length - 1; i >= 0; i--) {
    state.footprints[i].time--;
    if (state.footprints[i].time <= 0) state.footprints.splice(i, 1);
  }
  if (state.footprints.length > 45) {
    state.footprints.splice(0, state.footprints.length - 45);
  }

  for (let i = state.trails.length - 1; i >= 0; i--) {
    state.trails[i].alpha -= 0.0045;
    if (state.trails[i].alpha <= 0) state.trails.splice(i, 1);
  }
  if (state.trails.length > 45) {
    state.trails.splice(0, state.trails.length - 45);
  }

  for (let i = state.scentMarks.length - 1; i >= 0; i--) {
    state.scentMarks[i].timer--;
    if (state.scentMarks[i].timer <= 0) state.scentMarks.splice(i, 1);
  }
  if (state.scentMarks.length > 40) {
    state.scentMarks.splice(0, state.scentMarks.length - 40);
  }

  if (state.shockwaves && state.shockwaves.length > 0) {
    for (let i = state.shockwaves.length - 1; i >= 0; i--) {
      const sw = state.shockwaves[i];
      sw.r = (sw.r || 0) + 0.35;
      if (sw.r >= (sw.maxR || 12)) {
        state.shockwaves.splice(i, 1);
      }
    }
    if (state.shockwaves.length > 20) {
      state.shockwaves.splice(0, state.shockwaves.length - 20);
    }
  }

  if (state.deceasedDinos && state.deceasedDinos.length > 30) {
    state.deceasedDinos.splice(0, state.deceasedDinos.length - 30);
  }
  if (state.archivedGroups && state.archivedGroups.length > 20) {
    state.archivedGroups.splice(0, state.archivedGroups.length - 20);
  }

  if (state.eventTimer !== undefined && state.eventTimer > 0) {
    state.eventTimer--;
  }
  if (state.isManualCamera) {
    // While manually moving camera, pause focus switch timer!
    state.focusTimer = 999999;
  } else if (!state.focusLocked) {
    state.focusTimer--;
    if (state.focusTimer <= 0 || (!focusedDino && !focusedEgg && !state.nextFocusedId)) {
      if (state.dinos.length > 0) {
        if (state.nextFocusedId) {
          state.focusedId = state.nextFocusedId;
        } else {
          // Fallback logic
          state.focusedId =
            state.dinos[Math.floor(Math.random() * state.dinos.length)].id;
        }
      }
      state.focusTimer = 900;
      state.nextFocusedId = undefined;
    }
  } else {
    // When locked, camera remains strictly fixed on the selected character or egg
    state.focusTimer = 900;
    if (!focusedDino && !focusedEgg) {
      state.focusLocked = false;
      if (state.dinos.length > 0) {
        state.focusedId = state.dinos[Math.floor(Math.random() * state.dinos.length)].id;
      }
    }
  }

  state.historyTimer--;
  if (state.historyTimer <= 0) {
    state.history.push({ time: Date.now(), count: state.dinos.length });
    if (state.history.length > 120) state.history.shift();
    state.historyTimer = 300;
  }

  if (state.ticks % 60 === 0) {
    ensureDistinctGroupPackHues(state);
  }

  // Hatch Eggs with Paleobiological Parental Brooding & Social Group Carrying Capacity
  for (let i = state.eggs.length - 1; i >= 0; i--) {
    const e = state.eggs[i];
    const clutchInfo = getSpeciesScientificClutchInfo(e.subspecies, e.species);

    // Check if an adult/matriarch/defender of the same pack is actively brooding near the nest
    const isBrooded = state.dinos.some(
      (parent) =>
        parent.packId === e.packId &&
        parent.health > 0 &&
        (parent.isMatriarch || parent.role === 'defender' || parent.tier === 'adult' || parent.tier === 'elder') &&
        Math.hypot(parent.x - e.x, parent.y - e.y) < 2.8
    );

    // Check active pack population against dynamic Species + Available Diet + Sponsor Gift Cap
    const activePackCount = state.dinos.filter(
      (member) => member.packId === e.packId && member.health > 0 && !member.dead
    ).length;
    const packCapInfo = getPackMemberCap(state, e.packId, e.subspecies, e.species);

    // Brooded eggs incubate faster when a Matriarch/Defender/Adult is actively warming the nest
    if (!(e as any).maxTimer || (e as any).maxTimer < e.timer) {
      (e as any).maxTimer = Math.max(1500, e.timer);
    }
    const broodSpeed = isBrooded ? Math.max(1.0, clutchInfo.broodMultiplier || 1.35) : 1.0;
    e.timer -= asyncTickDelta * broodSpeed;

    // Enforce global server ecology budget (135 living dinos) + expanded pack cap so unclaimed eggs hatch into AI pack members without stalling!
    const totalLivingDinos = state.dinos.filter((d) => d && d.health > 0 && !d.dead).length;
    if (
      e.timer <= 0 &&
      !(e as any).claimedByLiveController &&
      (activePackCount >= packCapInfo.totalCap || totalLivingDinos >= 135)
    ) {
      e.timer = 240;
      continue;
    }

    if (e.timer <= 0) {
      const pDefs = getPaleoDefaults(e.subspecies || e.species);
      const bSize = (e.subspecies && SPECIES_SIZE_MAP[e.subspecies]) ? SPECIES_SIZE_MAP[e.subspecies] : 1.0;
      const bHp = (e.subspecies && SPECIES_HP_MAP[e.subspecies]) ? SPECIES_HP_MAP[e.subspecies] : pDefs.baseHealth;
      const packNest = state.nests.find((n) => n.packId === e.packId);
      const homeNestCoords = packNest ? { x: packNest.x, y: packNest.y } : { x: Math.floor(e.x), y: Math.floor(e.y) };
      const initialHatchHp = Math.round(bHp * 3.8);

      // Assign balanced base-defense pack role as unclaimed eggs hatch into AI controllers:
      // Ensure every group grows 2-4 dedicated Nest Defenders + Foragers/Hunters + Scouts to defend its base!
      const existingPackMembers = state.dinos.filter(
        (m) => m.packId === e.packId && m.health > 0 && !m.dead && !m.isMatriarch
      );
      const defenderCount = existingPackMembers.filter((m) => m.role === 'defender').length;
      const desiredDefenders = Math.max(2, Math.min(4, Math.ceil(packCapInfo.totalCap * 0.36)));
      const foragerOrHunterRole = e.species === 'herbivore' ? 'forager' : 'hunter';
      const providerCount = existingPackMembers.filter((m) => m.role === 'hunter' || m.role === 'forager').length;
      const assignedRole: Dino['role'] =
        defenderCount < desiredDefenders
          ? 'defender'
          : providerCount < Math.ceil(packCapInfo.totalCap * 0.42)
            ? (foragerOrHunterRole as Dino['role'])
            : 'scout';

      const newHatchling: Dino = {
        id: generateId(),
        x: e.x,
        y: e.y,
        vx: 0,
        vy: 0,
        heading: Number((Math.random() * Math.PI * 2 - Math.PI).toFixed(4)),
        name: e.supporter || DRONE_NAMES[Math.floor(Math.random() * DRONE_NAMES.length)],
        supporter: e.supporter,
        tier: "hatchling",
        size: Math.max(0.22, bSize * 0.32),
        hunger: 88 + Math.random() * 12,
        thirst: 88 + Math.random() * 12,
        dietQuality: Math.random() * 1.5 + 1.0,
        health: initialHatchHp,
        maxHealth: initialHatchHp,
        stamina: 45,
        maxStamina: 45,
        vocalTimer: Math.random() * 200 + 100,
        isMatriarch: false,
        thought: `Hatched as AI ${assignedRole} in ${e.subspecies || e.species} clutch — staying close to nest shelter.`,
        state: "idle",
        homeNest: homeNestCoords,
        age: 0,
        maxAge: 20000,
        skills: { hunting: 12, communication: 15, survival: 18 },
        mass: pDefs.mass * 0.12,
        paleoData: createPaleoDataObject(e.subspecies || e.species),
        paleoEntry: findPaleoEntry(e.subspecies || e.species),
        mutationLog: MutationSystem.generateInitialHistory({
          tier: "hatchling",
          age: 0,
          subspecies: e.subspecies,
          species: e.species,
          traits: e.traits
        }),
        traits: e.traits || [],
        hungerThreshold: e.hungerThreshold,
        thirstThreshold: e.thirstThreshold,
        packId: e.packId,
        packHue: e.packHue,
        packPattern: e.packPattern,
        role: assignedRole,
        facing: 1,
        species: e.species,
        subspecies: e.subspecies,
        metabolicEfficiency: e.metabolicEfficiency, immuneResponse: e.immuneResponse, cellularRegeneration: e.cellularRegeneration, growthHormone: e.growthHormone,
        thermalTolerance: e.thermalTolerance, olfactoryReceptor: e.olfactoryReceptor, auditoryAcuity: e.auditoryAcuity, visualAcuity: e.visualAcuity,
        boneDensity: e.boneDensity, muscleMass: e.muscleMass, maxSprintSpeed: e.maxSprintSpeed, staminaDecayRate: e.staminaDecayRate,
        turningAgility: e.turningAgility, packCohesionAffinity: e.packCohesionAffinity, threatRecognition: e.threatRecognition, vocalRange: e.vocalRange,
        strikePower: e.strikePower, armorDensity: e.armorDensity, jawTensionThreshold: e.jawTensionThreshold, territorialAggression: e.territorialAggression,
        painTolerance: e.painTolerance, woundHealing: e.woundHealing, stressResistance: e.stressResistance, longevity: e.longevity,
        wisdom: e.wisdom, patience: e.patience, territoryKnowledge: e.territoryKnowledge, leadership: e.leadership,
        scarHardened: e.scarHardened, adaptability: e.adaptability, environmentalIntuition: e.environmentalIntuition, legacyGenetics: e.legacyGenetics
      };
      (newHatchling as any).unlockedDnaPointCount = 0;
      newHatchling.size = computeDinoOntogeneticSize(newHatchling).size;
      state.dinos.push(newHatchling);

      if (packNest) {
        packNest.eggsHatchedCount = (packNest.eggsHatchedCount || 0) + 1;
      }

      state.eggs.splice(i, 1);
      callbacks.addLog(`🐣 ${e.supporter} (${e.subspecies || e.species}) hatched from the nest clutch!`, "success", {
        type: 'birth',
        x: e.x, y: e.y,
        species: e.species,
        subspecies: e.subspecies,
        major: false
      });
      state.eventTimer = 180;
      state.eventX = e.x;
      state.eventY = e.y;
    }
  }

  // Spatial Partitioning (Grid size 10)
  const CELL_SIZE = 10;
  const dinoGrid = new Map<string, Dino[]>();
  for (const d of state.dinos) {
    const cx = Math.floor(d.x / CELL_SIZE);
    const cy = Math.floor(d.y / CELL_SIZE);
    const key = `${cx},${cy}`;
    let cell = dinoGrid.get(key);
    if (!cell) {
      cell = [];
      dinoGrid.set(key, cell);
    }
    cell.push(d);
  }

  const getDinosNear = (x: number, y: number, radius: number): Dino[] => {
    const result: Dino[] = [];
    const minCx = Math.floor((x - radius) / CELL_SIZE);
    const maxCx = Math.floor((x + radius) / CELL_SIZE);
    const minCy = Math.floor((y - radius) / CELL_SIZE);
    const maxCy = Math.floor((y + radius) / CELL_SIZE);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const cell = dinoGrid.get(`${cx},${cy}`);
        if (cell) result.push(...cell);
      }
    }
    return result;
  };

  // Update Dinos
  // 1. Pack Blackboard Evaluations (Macro Directives & Matriarch Role Allocation)
  const matriarchs = state.dinos.filter(d => d.isMatriarch);
  const packDirectives = new Map<string, MacroDirective>();
  
  for (const m of matriarchs) {
    // Evaluate threat proximity
    let minThreatDist = 999;
    for (const other of state.dinos) {
      if (other.species !== m.species && other.species === 'carnivore') {
        const dist = Math.hypot(m.x - other.x, m.y - other.y);
        if (dist < minThreatDist) minThreatDist = dist;
      }
    }
    
    // Evaluate pack status and demographics
    const herd = state.dinos.filter(d => d.packId === m.packId && d.health > 0);
    const avgThirst = herd.length > 0 ? herd.reduce((sum, d) => sum + d.thirst, 0) / herd.length : 50;
    const avgHunger = herd.length > 0 ? herd.reduce((sum, d) => sum + d.hunger, 0) / herd.length : 50;
    
    // Check if pack has eggs or vulnerable young (hatchlings/juveniles) needing nest defense
    const packEggs = state.eggs.filter(e => e.packId === m.packId);
    const packYoung = herd.filter(d => d.tier === 'hatchling' || d.tier === 'juvenile');
    const needsNestDefense = packEggs.length > 0 || packYoung.length > 0;

    // Eligible adult pack members for AI roles (never overwrite a live-controlled player's role at sub-adult transition!)
    const eligibleAdults = herd.filter(
      d =>
        !d.isMatriarch &&
        !isDinoPlayerControlled(d, serverNow) &&
        (d.tier === 'sub-adult' || d.tier === 'adult' || d.tier === 'elder')
    );
    let currentDefender = eligibleAdults.find(d => d.role === 'defender');

    // Matriarch dynamically assigns roles based on pack needs:
    if (needsNestDefense) {
      if (!currentDefender && eligibleAdults.length > 0) {
        // Appoint the strongest adult as Defender / Nest Guardian
        const bestDefender = eligibleAdults.reduce((best, curr) => (curr.health > best.health ? curr : best), eligibleAdults[0]);
        bestDefender.role = 'defender';
        const roleInfo = getSpeciesRoleInfo(bestDefender.species, bestDefender.subspecies, 'defender', false);
        bestDefender.roleTitle = roleInfo.title;
        bestDefender.roleObjective = roleInfo.objective;
        setThought(bestDefender, `Appointed by Matriarch as ${roleInfo.title}. Defending nest and young!`, true);
        currentDefender = bestDefender;
      }
    } else {
      // While there are no eggs to defend, appoint an escort defender to follow and protect the Matriarch!
      if (!currentDefender && eligibleAdults.length > 0) {
        const escortDefender = eligibleAdults[0];
        escortDefender.role = 'defender';
        const roleInfo = getSpeciesRoleInfo(escortDefender.species, escortDefender.subspecies, 'defender', false);
        escortDefender.roleTitle = roleInfo.title;
        escortDefender.roleObjective = roleInfo.objective;
        setThought(escortDefender, `Appointed by Matriarch as ${roleInfo.title}. Escorting and shielding Matriarch!`, true);
        currentDefender = escortDefender;
      }
      // Rebalance other members for pack foraging needs
      if (avgHunger < 70) {
        const foragers = eligibleAdults.filter(d => d.role !== 'defender');
        for (const forager of foragers) {
          if (forager.role !== 'hunter') {
            forager.role = 'hunter';
            const rInfo = getSpeciesRoleInfo(forager.species, forager.subspecies, 'hunter', false);
            forager.roleTitle = rInfo.title;
            forager.roleObjective = rInfo.objective;
            setThought(forager, `Dispatched by Matriarch as ${rInfo.title} to harvest food for the pack!`, false);
          }
        }
      }
    }

    // Sync titles and objectives for all AI herd members
    for (const member of herd) {
      if (isDinoPlayerControlled(member, serverNow)) continue;
      const rInfo = getSpeciesRoleInfo(member.species, member.subspecies, member.role, member.isMatriarch);
      member.roleTitle = rInfo.title;
      member.roleObjective = rInfo.objective;
    }

    const directive = PackBlackboard.evaluateMatriarchDirective(m, minThreatDist, avgThirst, avgHunger);
    packDirectives.set(m.packId, directive);
  }

  // 2. Priority Queue Entity Scheduling for Dinosaurs:
  // Priority 1 (Fastest — Every Tick, 60Hz): Live Control Players
  // Priority 2 (2nd Fastest — Every 2nd Tick, 30Hz): AI-Controlled Characters
  const priority1LivePlayers: Dino[] = [];
  const priority2AiDinos: Dino[] = [];
  for (let idx = state.dinos.length - 1; idx >= 0; idx--) {
    const dinoCandidate = state.dinos[idx];
    if (!dinoCandidate) continue;
    const isLivePlayer = isDinoPlayerControlled(dinoCandidate, serverNow);
    if (isLivePlayer) {
      priority1LivePlayers.push(dinoCandidate);
    } else {
      priority2AiDinos.push(dinoCandidate);
    }
  }
  const orderedDinoQueue = [...priority1LivePlayers, ...priority2AiDinos];

  state.priorityQueueStats = {
    p1LivePlayersCount: priority1LivePlayers.length,
    p2AiCharactersCount: priority2AiDinos.length,
    p3CrittersCount: state.critters.length + (state.fishes?.length || 0) + (state.bugs?.length || 0),
    p4FoodSourcesCount: state.trees.length + state.prey.length + state.eggs.length,
    p1TickHz: 60,
    p2TickHz: 30,
    p3TickHz: 15,
    p4TickHz: 5,
  };

  for (let qIdx = 0; qIdx < orderedDinoQueue.length; qIdx++) {
    const d = orderedDinoQueue[qIdx];
    if (!d || !state.dinos.includes(d)) continue;

    // Guarantee that zero-health dinos immediately die and produce a corpse with an explicit reason
    if (d.health <= 0) {
      processDinoDeath(d, state, callbacks);
      continue;
    }

    const isLivePlayerDino = isDinoPlayerControlled(d, serverNow);

    // --- VOCAL RELAY ECHO CHORUS EXECUTION ---
    if (d.vocalEchoQueueTimer && d.vocalEchoQueueTimer > 0) {
      d.vocalEchoQueueTimer -= 1;
      if (d.vocalEchoQueueTimer <= 0) {
        d.vocalEchoQueueTimer = 0;
        d.state = 'roaring';
        d.vocalTimer = 45;
        if (!state.vocals) state.vocals = [];
        state.vocals.push({
          id: `echo_${generateId()}`,
          x: d.x,
          y: d.y,
          heading: d.heading || 0,
          fovAngle: d.isMatriarch ? Math.PI * 1.65 : 1.45,
          radius: 0.5,
          maxRadius: d.isMatriarch ? 22 : 15,
          alpha: 0.92,
          sourceId: d.id,
          intention: d.isMatriarch ? 'alpha_command' : 'rally',
          intensity: d.isMatriarch ? 1.5 : 1.15,
          isCharged: Boolean(d.isMatriarch),
          text: d.vocalEchoText || 'PACK CHORUS',
        });
        pushThrottledDinoText(state, d, 'vocal_echo', 8500, {
          id: `echo_txt_${generateId()}`,
          targetDinoId: d.id,
          x: d.x,
          y: d.y - 0.45,
          text: d.vocalEchoText || (d.isMatriarch ? '🔊 MATRIARCH ECHO!' : '🔊 PACK CHORUS!'),
          color: d.vocalEchoColor || (d.isMatriarch ? '#38bdf8' : '#34d399'),
          timer: 80,
          maxTimer: 80,
          vy: 0.65,
          offsetY: 0,
          isCrit: Boolean(d.isMatriarch),
        });
        callbacks.playSound(d.isMatriarch ? 'roar_heavy' : 'roar', d.x, d.y);
      }
    }

    // Ensure optional kinematics fields are initialized to finite numbers before any tick or early-continue path
    if (d.heading === undefined || d.heading === null) d.heading = 0;
    if (d.vx === undefined || d.vx === null) d.vx = 0;
    if (d.vy === undefined || d.vy === null) d.vy = 0;

    // --- EGG STAGE POSSESSION INCUBATION TICK & AUTO-HATCH ---
    if (d.isEggStage) {
      d.vx = 0;
      d.vy = 0;
      d.angularVelocity = 0;
      d.runMomentum = 0;
      d.growthStage = 'egg';
      d.tier = 'hatchling';
      d.hunger = Math.max(85, d.hunger || 88);
      d.thirst = Math.max(85, d.thirst || 90);
      const maxEggTicks = Math.max(1, d.eggMaxTicks || 3600);
      d.eggIncubationTicks = Math.max(0, (d.eggIncubationTicks ?? 2400) - 1);
      d.growthProgress = Number(
        Math.min(0.99, Math.max(0.01, 1 - d.eggIncubationTicks / maxEggTicks)).toFixed(3)
      );
      if (d.eggIncubationTicks <= 0) {
        d.isEggStage = false;
        d.growthStage = 'hatchling';
        d.tier = 'hatchling';
        d.growthProgress = 0.05;
        d.growthSurgeTimer = 75;
        d.state = 'roaring';
        d.vocalTimer = 45;
        d.thought = `Hatched from Egg at Home Nest! Explore for Water & Food sources to vocalize back to the Matriarch!`;
        if (!state.combatTexts) state.combatTexts = [];
        state.combatTexts.push({
          id: `hatch_live_${generateId()}`,
          targetDinoId: d.id,
          x: d.x,
          y: d.y - 0.5,
          text: `🐣 HATCHED FROM EGG! EXPLORE & REPORT TO MATRIARCH!`,
          color: '#34d399',
          timer: 95,
          maxTimer: 95,
          vy: 0.7,
          offsetY: 0,
          isCrit: true,
        });
        callbacks.addLog(
          `🐣 ${d.name} hatched from their ${d.subspecies} egg at the Home Nest!`,
          'success'
        );
        callbacks.playSound('egg', d.x, d.y);
      } else {
        continue;
      }
    }

    // --- MUD WALLOW COAT TIMER & SCENT MASKING ---
    if (d.mudCoatTimer && d.mudCoatTimer > 0) {
      d.mudCoatTimer = Math.max(0, d.mudCoatTimer - 1);
      d.thermalLoad = Math.max(0, (d.thermalLoad || 20) - 0.06);
      if (d.homeostasis) {
        d.homeostasis.thermalLoad = Math.max(0, (d.homeostasis.thermalLoad || 20) - 0.06);
      }
    }

    // --- LIVE PLAYER SCOUTING AUTO-DISCOVERY FOR MATRIARCH NEST OBJECTIVES ---
    const canAssignNewDiscovery = serverNow - (d.lastVocalRelayMs || 0) >= 8000;
    if (isLivePlayerDino && !d.isEggStage && canAssignNewDiscovery) {
      const reportedWaterIds: string[] = (d as any).reportedWaterIds || [];
      const reportedFoodIds: string[] = (d as any).reportedFoodIds || [];
      // 1. Check Water Source Discovery (< 6.8 tiles from any lake/pool not yet reported)
      if (!d.discoveredWaterPos) {
        for (const pool of state.waterPools || []) {
          const poolKey = (pool as any).id || `pool_${Math.round(pool.x)}_${Math.round(pool.y)}`;
          if (reportedWaterIds.includes(poolKey)) continue;
          const edgeDist = Math.max(0, Math.hypot(pool.x - d.x, pool.y - d.y) - (pool.radius || 2));
          if (edgeDist <= 5.5) {
            d.discoveredWaterPos = {
              x: Math.round(pool.x),
              y: Math.round(pool.y),
              reported: false,
              sourceId: poolKey,
            } as any;
            d.thought = `Spotted fresh Water Source at (${Math.round(pool.x)}, ${Math.round(pool.y)})! Return to the Matriarch and Vocalize!`;
            if (!state.combatTexts) state.combatTexts = [];
            state.combatTexts.push({
              id: `disc_w_${generateId()}`,
              targetDinoId: d.id,
              x: d.x,
              y: d.y - 0.5,
              text: `💧 NEW WATER SPOTTED! RETURN TO MATRIARCH & VOCALIZE!`,
              color: '#38bdf8',
              timer: 95,
              maxTimer: 95,
              vy: 0.65,
              offsetY: 0,
              isCrit: true,
            });
            break;
          }
        }
      }
      // 2. Check Diet-Matching Food Source Discovery (< 6.2 tiles away, outside immediate Home Nest, not yet reported)
      if (!d.discoveredFoodPos) {
        const nestX = d.homeNest?.x ?? -999;
        const nestY = d.homeNest?.y ?? -999;
        if (d.species === 'herbivore') {
          const nearbyDiscTrees = PhysicsEngine.getTreesNear(state.trees || [], d.x, d.y, 1);
          for (const t of nearbyDiscTrees) {
            const foodKey = t.id || `flora_${Math.round(t.x)}_${Math.round(t.y)}`;
            if (reportedFoodIds.includes(foodKey)) continue;
            if (
              (t.calories ?? 55) >= 15 &&
              !t.isSpoiled &&
              t.type !== 'dead_tree' &&
              t.type !== 'stump' &&
              t.type !== 'poop' &&
              Math.hypot(t.x - nestX, t.y - nestY) > 3.5 &&
              Math.hypot(t.x - d.x, t.y - d.y) <= 6.2
            ) {
              const label = t.type.replace(/_/g, ' ');
              d.discoveredFoodPos = {
                x: Math.round(t.x),
                y: Math.round(t.y),
                label,
                reported: false,
                sourceId: foodKey,
              } as any;
              d.thought = `Spotted rich ${label}! Return to the Matriarch and Vocalize its location!`;
              if (!state.combatTexts) state.combatTexts = [];
              state.combatTexts.push({
                id: `disc_f_${generateId()}`,
                targetDinoId: d.id,
                x: d.x,
                y: d.y - 0.5,
                text: `🌿 NEW ${label.toUpperCase()} SPOTTED! RETURN TO MATRIARCH & VOCALIZE!`,
                color: '#34d399',
                timer: 95,
                maxTimer: 95,
                vy: 0.65,
                offsetY: 0,
                isCrit: true,
              });
              break;
            }
          }
        } else if (d.species === 'piscivore') {
          const fishPool = (state.waterPools || []).find((p) => {
            const fKey = `fishpool_${Math.round(p.x)}_${Math.round(p.y)}`;
            if (reportedFoodIds.includes(fKey)) return false;
            return (
              (p.fishCount || 0) > 0 &&
              Math.max(0, Math.hypot(p.x - d.x, p.y - d.y) - (p.radius || 2)) <= 5.5
            );
          });
          if (fishPool) {
            const fKey = `fishpool_${Math.round(fishPool.x)}_${Math.round(fishPool.y)}`;
            d.discoveredFoodPos = {
              x: Math.round(fishPool.x),
              y: Math.round(fishPool.y),
              label: 'Fish Shoal',
              reported: false,
              sourceId: fKey,
            } as any;
            d.thought = `Spotted active Fish Shoal! Return to the Matriarch and Vocalize!`;
            if (!state.combatTexts) state.combatTexts = [];
            state.combatTexts.push({
              id: `disc_fp_${generateId()}`,
              targetDinoId: d.id,
              x: d.x,
              y: d.y - 0.5,
              text: `🐟 NEW FISH SHOAL SPOTTED! RETURN TO MATRIARCH & VOCALIZE!`,
              color: '#38bdf8',
              timer: 95,
              maxTimer: 95,
              vy: 0.65,
              offsetY: 0,
              isCrit: true,
            });
          }
        } else {
          const meatPrey = (state.prey || []).find((p) => {
            const mKey = p.id || `meat_${Math.round(p.x)}_${Math.round(p.y)}`;
            if (reportedFoodIds.includes(mKey)) return false;
            return (
              p.calories >= 15 &&
              (!p.foodCategory || p.foodCategory === 'meat') &&
              !p.isRotten &&
              Math.hypot(p.x - nestX, p.y - nestY) > 3.5 &&
              Math.hypot(p.x - d.x, p.y - d.y) <= 6.5
            );
          });
          if (meatPrey) {
            const mKey = meatPrey.id || `meat_${Math.round(meatPrey.x)}_${Math.round(meatPrey.y)}`;
            const label = meatPrey.dinoName || 'Meat Carcass';
            d.discoveredFoodPos = {
              x: Math.round(meatPrey.x),
              y: Math.round(meatPrey.y),
              label,
              reported: false,
              sourceId: mKey,
            } as any;
            d.thought = `Spotted ${label}! Return to the Matriarch and Vocalize its location!`;
            if (!state.combatTexts) state.combatTexts = [];
            state.combatTexts.push({
              id: `disc_m_${generateId()}`,
              targetDinoId: d.id,
              x: d.x,
              y: d.y - 0.5,
              text: `🥩 NEW ${label.toUpperCase()} SPOTTED! RETURN TO MATRIARCH & VOCALIZE!`,
              color: '#f87171',
              timer: 95,
              maxTimer: 95,
              vy: 0.65,
              offsetY: 0,
              isCrit: true,
            });
          }
        }
      }
    }

    // Priority 2 AI characters only run full AI brain/raycast/behavior on Priority 2 ticks; on intermediate ticks, smoothly advance kinematics
    if (!isLivePlayerDino && !isPriority2AiTick) {
      if (!d.isNapping && d.state !== 'sleeping' && (d.vx || d.vy)) {
        const nextX = d.x + (d.vx || 0);
        const nextY = d.y + (d.vy || 0);
        if (nextX >= 0.5 && nextX < GRID_SIZE - 0.5) d.x = nextX;
        if (nextY >= 0.5 && nextY < GRID_SIZE - 0.5) d.y = nextY;
      }
      continue;
    }

    // --- SENSORY UPDATE (Only compute visual/smell/hearing HUD arrays for the focused dinosaur to avoid O(N_dinos * N_trees) server CPU & GC spikes) ---
    d.currentSenses = { sight: [], smell: [], hearing: [] };

    const cone = getCharacterVisionCone(d, state, state.uvVisionMode !== 'OFF');
    const sightRadius = cone.effectiveDistance;
    const smellRadius = 15 * (d.olfactoryReceptor || 1);
    const hearingRadius = 20 * (d.auditoryAcuity || 1);

    if (d.id === state.focusedId) {

      if (!d.exploredGrid) {
        d.exploredGrid = new Uint8Array(GRID_SIZE * GRID_SIZE);
      }
      if (((state.ticks || 0) % 15) === 0) {
        const sx = Math.floor(d.x);
        const sy = Math.floor(d.y);
        const rInt = Math.ceil(cone.effectiveDistance);
        for (let xx = sx - rInt; xx <= sx + rInt; xx++) {
          for (let yy = sy - rInt; yy <= sy + rInt; yy++) {
            if (xx >= 0 && xx < GRID_SIZE && yy >= 0 && yy < GRID_SIZE) {
              if (isPointInVisionCone(xx + 0.5, yy + 0.5, cone)) {
                d.exploredGrid[xx + yy * GRID_SIZE] = 1;
              }
            }
          }
        }
      }

      // Collect Smell (Relevant to diet, Home Nest, Other Nests, and other characters' scent)
      if (state.activeSenses && state.activeSenses.smell) {
        if (state.nests) {
          for (const nest of state.nests) {
            const nx = nest.x + ((nest as any).width || 1.5) * 0.5;
            const ny = nest.y + ((nest as any).height || 1.5) * 0.5;
            const dist = Math.hypot(nx - d.x, ny - d.y);
            const isHome = Boolean(
              (d.packId && nest.packId && d.packId === nest.packId) ||
                (!d.packId &&
                  (!nest.subspecies || nest.subspecies === d.subspecies) &&
                  d.homeNest &&
                  Math.hypot(nest.x - d.homeNest.x, nest.y - d.homeNest.y) <= 2.5)
            );
            if (isHome || dist <= smellRadius * 2.0) {
              d.currentSenses.smell.push({
                type: isHome ? 'home_nest' : 'other_nest',
                description: isHome ? 'Home Nest' : `${nest.subspecies || 'Other'} Nest`,
                x: nx,
                y: ny,
                strength: isHome ? 1 : Math.max(0.1, 1 - dist / (smellRadius * 2.0)),
              });
            }
          }
        }
        for (const other of state.dinos) {
          if (other.id === d.id || other.dead || other.health <= 0) continue;
          if ((other.mudCoatTimer || 0) > 0) continue; // Zero scent when mud-masked
          const dist = Math.hypot(other.x - d.x, other.y - d.y);
          if (dist <= smellRadius * 1.6) {
            const isPack = Boolean(d.packId && other.packId && d.packId === other.packId);
            d.currentSenses.smell.push({
              type: 'character_scent',
              description: isPack
                ? `Packmate Scent (${other.subspecies || other.species})`
                : `${other.subspecies || other.species} Scent`,
              x: other.x,
              y: other.y,
              strength: Math.max(0.1, 1 - dist / (smellRadius * 1.6)),
            });
          }
        }
        for (const scent of state.scentMarks || []) {
          const dist = Math.hypot(scent.x - d.x, scent.y - d.y);
          if (dist <= smellRadius && scent.packId !== d.packId) {
            d.currentSenses.smell.push({
              type: 'scent_mark',
              description: 'Character Scent Trail',
              x: scent.x,
              y: scent.y,
              strength: 1 - dist / smellRadius,
              timer: scent.timer,
              maxTimer: scent.maxTimer,
            });
          }
        }
        const isSpino = d.subspecies === 'Spinosaurus';
        if (d.species === 'herbivore') {
          const maxFloraRadius = smellRadius * 1.6;
          const bucketSpan = Math.max(2, Math.ceil(maxFloraRadius / 15));
          const nearbyTrees = PhysicsEngine.getTreesNear(state.trees || [], d.x, d.y, bucketSpan);
          for (const tr of nearbyTrees) {
            if (tr.type === 'poop' || tr.type === 'log' || (tr.calories !== undefined && tr.calories <= 0)) continue;
            const dist = Math.hypot(tr.x - d.x, tr.y - d.y);
            if (dist <= maxFloraRadius) {
              d.currentSenses.smell.push({
                type: 'food',
                description: tr.type === 'melon' || tr.type === 'berry' ? 'Fruit Forage' : 'Fresh Flora',
                x: tr.x,
                y: tr.y,
                strength: 1 - dist / maxFloraRadius,
              });
            }
          }
        } else if (d.species === 'piscivore') {
          for (const f of state.fishes || []) {
            const dist = Math.hypot(f.x - d.x, f.y - d.y);
            if (dist <= smellRadius * 1.6) {
              d.currentSenses.smell.push({
                type: 'food',
                description: 'Fish School',
                x: f.x,
                y: f.y,
                strength: 1 - dist / (smellRadius * 1.6),
              });
            }
          }
          for (const p of state.prey) {
            if ((p.calories ?? 0) <= 0 || p.isRotten) continue;
            const isFish =
              p.foodCategory === 'fish' ||
              (p.corpseType as string) === 'fish' ||
              p.subspecies === 'fish';
            const isMeat = !p.foodCategory || p.foodCategory === 'meat';
            if (!isFish && !(isSpino && isMeat)) continue;
            const dist = Math.hypot(p.x - d.x, p.y - d.y);
            if (dist <= smellRadius * 1.5) {
              d.currentSenses.smell.push({
                type: 'food',
                description: isFish ? 'Fresh Fish' : 'Fresh Meat',
                x: p.x,
                y: p.y,
                strength: 1 - dist / (smellRadius * 1.5),
                timer: p.decayTicks,
                maxTimer: 36000,
              });
            }
          }
        } else {
          for (const p of state.prey) {
            if (
              (p.calories ?? 0) <= 0 ||
              p.isRotten ||
              p.foodCategory === 'bark' ||
              p.foodCategory === 'spoiled_vegetation'
            ) {
              continue;
            }
            const dist = Math.hypot(p.x - d.x, p.y - d.y);
            if (dist <= smellRadius * 1.5) {
              d.currentSenses.smell.push({
                type: 'corpse',
                description: 'Fresh Meat',
                x: p.x,
                y: p.y,
                strength: 1 - dist / (smellRadius * 1.5),
                timer: p.decayTicks,
                maxTimer: 36000,
              });
            }
          }
        }
      }
      // Collect Hearing
      if (state.activeSenses && state.activeSenses.hearing) {
        for (const v of state.vocals || []) {
          if (v.sourceId === d.id) continue;
          const dist = Math.hypot(v.x - d.x, v.y - d.y);
          if (dist <= hearingRadius) {
            d.currentSenses.hearing.push({ type: 'vocal', description: 'Vocalization', x: v.x, y: v.y });
          }
        }
      }

      // Collect Sight within Directional Vision Cone
      if (state.activeSenses && state.activeSenses.sight) {
        for (const other of state.dinos) {
          if (other.id === d.id) continue;
          if (isPointInVisionCone(other.x, other.y, cone)) {
            const desc = other.packId === d.packId ? 'Pack member' : (other.species === d.species ? 'Rival' : (other.species === 'carnivore' ? 'Predator' : 'Prey'));
            d.currentSenses.sight.push({ type: 'dino', description: desc, x: other.x, y: other.y });
          }
        }
        for (const c of state.critters) {
          if (isPointInVisionCone(c.x, c.y, cone)) {
            d.currentSenses.sight.push({ type: 'critter', description: 'Critter', x: c.x, y: c.y });
          }
        }
      }
    }

    // INTENTIONAL DIRECTIONAL ROAR SYSTEM:
    // Dinosaurs do NOT spam vocals! Vocals are either quick & weak (alert/hiss) or charged up to 3 seconds (powerful resonant roar).
    if (d.isChargingRoar) {
      d.roarChargeTimer = (d.roarChargeTimer || 0) + 1;
      // While charging breath and lungs, character plants feet and anchors body
      d.vx = (d.vx || 0) * 0.82;
      d.vy = (d.vy || 0) * 0.82;

      // Charge up to 2.5 - 3.0 seconds (150-180 ticks)
      if (d.roarChargeTimer >= 150) {
        const intention = d.roarIntention || (d.isMatriarch ? 'alpha_command' : 'threat');
        const isAlpha = intention === 'alpha_command';
        const isThreat = intention === 'threat' || intention === 'standoff';
        
        state.vocals = state.vocals || [];
        state.vocals.push({
          id: `roar_${generateId()}`,
          x: d.x,
          y: d.y,
          heading: d.heading || 0,
          fovAngle: 1.45,
          radius: 0.2,
          maxRadius: isAlpha ? 25 : 20,
          alpha: 1.0,
          sourceId: d.id,
          intention: intention,
          intensity: isAlpha ? 2.6 : 2.2,
          isCharged: true,
          chargeTime: 2.5
        });

        // Roar audio
        callbacks.playSound(d.tier === 'elder' || d.tier === 'adult' ? 'roar_heavy' : 'roar', d.x, d.y);
        d.stamina = Math.max(0, (d.stamina || 100) - 18);

        // BUFF EFFECT: Charged roars grant pack mates a morale/stamina/speed surge!
        for (const pm of state.dinos) {
          if (areDinosInSameGroup(d, pm) && pm.id !== d.id && pm.health > 0) {
            pm.roarBuffTimer = 360; // 6 seconds buff
          }
        }

        // INTIMIDATION / FEAR EFFECT: Scares prey or smaller rival AI targets caught in forward FOV cone (never forces live players or group mates to flee!)
        for (const target of state.dinos) {
          if (target.id !== d.id && !areDinosInSameGroup(d, target) && target.health > 0 && !isDinoPlayerControlled(target, serverNow)) {
            const dist = Math.hypot(target.x - d.x, target.y - d.y);
            if (dist < 18) {
              const angleToTarget = Math.atan2(target.y - d.y, target.x - d.x);
              const angleDiff = Math.abs(normalizeAngle(angleToTarget - (d.heading || 0)));
              if (angleDiff < 0.85) { // In front arc
                const targetMass = target.mass || 1000;
                const myMass = d.mass || 1000;
                // Intimidates targets that are not significantly larger
                if (targetMass < myMass * 1.25) {
                  target.fearTimer = 240; // 4 seconds of panicked flight
                  setThought(target, `Terrified by ${d.name}'s massive charged roar! Fleeing in panic.`);
                }
              }
            }
          }
        }

        d.isChargingRoar = false;
        d.roarChargeTimer = 0;
        d.vocalTimer = 600; // 10 seconds cooldown between roars
      }
    }

    // Decay active status timers & roar cooldowns
    if (d.vocalTimer && d.vocalTimer > 0) d.vocalTimer--;
    if (d.roarBuffTimer && d.roarBuffTimer > 0) d.roarBuffTimer--;
    if (d.fearTimer && d.fearTimer > 0) d.fearTimer--;
    if (d.groundedTimer && d.groundedTimer > 0) d.groundedTimer--;
    if (d.dazedTimer && d.dazedTimer > 0) d.dazedTimer--;
    if (d.attackChargeTimer && d.attackChargeTimer > 0) d.attackChargeTimer--;
    if (d.standoffTimer && d.standoffTimer > 0 && !d.standoffTargetId) d.standoffTimer--;
    // Attack rate cooldown (ensures max 1 attack per second)
    if (d.attackCooldown && d.attackCooldown > 0) {
        d.attackCooldown--;
    }

    // Basic Needs Decay & Metabolism Rate
    const metabolismRate = d.metabolicEfficiency || 1.0;

    // Stamina Initialization & Tracking (Dazed status reduces effective Max Stamina ceiling to 65%)
    // Preserve authoritative ontogenetic + DNA maxStamina rather than overwriting it each tick!
    const fallbackMaxStamina = Math.round(100 * (d.muscleMass || 1.0) * (d.boneDensity || 1.0));
    if (!d.maxStamina || d.maxStamina <= 0 || isNaN(d.maxStamina)) {
      d.maxStamina = fallbackMaxStamina;
    }
    const baseMaxStamina = d.maxStamina;
    const effectiveMaxStamina =
      d.dazedTimer && d.dazedTimer > 0 ? Math.max(20, Math.round(baseMaxStamina * 0.65)) : baseMaxStamina;
    if (d.stamina === undefined || isNaN(d.stamina)) {
      d.stamina = effectiveMaxStamina;
    } else if (d.stamina > effectiveMaxStamina) {
      d.stamina = effectiveMaxStamina;
    }

    // DIET, CALORIE & THERMOREGULATION REALISM (Calibrated to the 20-minute Extraction Goal):
    // Midday heat (>29C) or drought increases evaporative water loss unless cooling in shallow water or canopy shade.
    const curTile = state.grid[Math.floor(d.x)]?.[Math.floor(d.y)]?.type;
    const isCoolingInWater = curTile === 'WATER' || curTile === 'PUDDLE' || curTile === 'MUD';
    const isHotMidday = (state.temperature || 24) > 29 || (state.weather as string) === 'DROUGHT';
    const thermoregThirstMult = isHotMidday && !isCoolingInWater ? 1.15 : isCoolingInWater ? 0.85 : 1.0;

    const hungerDecay = d.species === 'carnivore'
      ? 0.0029 * metabolismRate
      : 0.0038 * metabolismRate * Math.pow((d.mass || 2000) / 1000, 0.22);
    d.hunger = Math.max(0, d.hunger - hungerDecay);
    d.thirst = Math.max(0, d.thirst - 0.0034 * metabolismRate * thermoregThirstMult);
    d.dietQuality = Math.max(0, (d.dietQuality || 0) - 0.00010 * metabolismRate);

    // Evaluate grass cover & crouch stealth state for ambush mechanics
    const stealthInfo = getDinoStealthAndGrassState(state, d);
    if ((d.isCrouchWalking || d.isLowerCoG) && !d.isNapping && d.state !== 'sleeping' && !d.isEggStage) {
      // Crouching builds up Ambush Charge (faster when concealed in grass cover)
      const chargeRate = stealthInfo.inGrassCover ? 0.0055 : 0.0038;
      d.ambushCharge = Math.min(1.0, (d.ambushCharge || 0) + chargeRate);
    }

    // Dynamic Sprint / Run / Heavy Charge Stamina Drain:
    // Maintaining forward movement smoothly transitions from walking to running WITHOUT draining stamina for live players!
    const isThermalSoaring = d.subspecies === 'Pterodactylus' && (d.flightAltitude || 0) >= 28;
    const isLivePlayerControlledNow = isDinoPlayerControlled(d, serverNow);
    const isRunningOrMomentumActive =
      d.state === 'running' ||
      d.state === 'fleeing' ||
      d.state === 'hunting' ||
      (d.runMomentum || 0) > 0.25 ||
      Boolean(d.isPlayerRunning && Math.hypot(d.playerInputVx || 0, d.playerInputVy || 0) > 0.04) ||
      Boolean((d as any).isChargingHeavyAttack);
    if (isRunningOrMomentumActive) {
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
    const isPlayerActivelySprinting = Boolean(
      d.isPlayerRunning &&
      Math.hypot(d.playerInputVx || 0, d.playerInputVy || 0) > 0.04 &&
      !d.isBackingUp &&
      !d.isRotationLocked
    );
    const isActivelyDrainingStamina = isLivePlayerControlledNow
      ? Boolean((d as any).isChargingHeavyAttack) || isPlayerActivelySprinting
      : isRunningOrMomentumActive;
    if (isActivelyDrainingStamina) {
      const massDrainFactor = Math.max(0.78, Math.min(1.45, Math.pow((d.mass || 1000) / 1000, 0.30)));
      const momentumDrainScale = 0.75 + (d.runMomentum || 0.5) * 0.65;
      const chargeMult = (d as any).isChargingHeavyAttack ? 1.35 : 1.0;
      const soaringMult = isThermalSoaring ? 0.5 : 1.0;
      const ancientDrainMult = d.tier === 'ancient' ? 1.85 : 1.0;
      let ambushDrainMult = 1.0;
      if ((d.ambushSprintTimer || 0) > 0) {
        d.ambushSprintTimer = Math.max(0, (d.ambushSprintTimer || 0) - 1);
        ambushDrainMult = Math.max(0.18, 1.0 - (d.ambushStaminaDiscount || 0));
        if (d.ambushSprintTimer <= 0) {
          d.ambushStaminaDiscount = 0;
        }
      }
      const sprintDrain =
        ((0.115 * massDrainFactor * momentumDrainScale * chargeMult * soaringMult * ancientDrainMult) /
          (d.staminaDecayRate || 1.0)) *
        ambushDrainMult;
      d.stamina = Math.max(0, d.stamina - sprintDrain);
      if (d.stamina <= 0) {
        d.isExhausted = true;
        d.isPlayerRunning = false;
        (d as any).isChargingHeavyAttack = false;
        d.runMomentum = 0;
      }
    } else {
      if (d.stamina > 20) {
        d.isExhausted = false;
      }
      if (!d.isCrouchWalking && !d.isLowerCoG && (d.ambushCharge || 0) > 0) {
        d.ambushCharge = Math.max(0, (d.ambushCharge || 0) - 0.0025);
      }
      if ((d.ambushSprintTimer || 0) > 0) {
        d.ambushSprintTimer = Math.max(0, (d.ambushSprintTimer || 0) - 1);
        if (d.ambushSprintTimer <= 0) {
          d.ambushStaminaDiscount = 0;
        }
      }
    }

    // HEALTH & RECOVERY: 10 SECONDS OUT OF COMBAT CHECK (AI only; Live Players control Crouch & Nap manually)
    d.timeOutOfCombat = (d.timeOutOfCombat === undefined ? 600 : d.timeOutOfCombat) + 1;
    const isActivelyPlayerControlled = isDinoPlayerControlled(d, serverNow);
    const isOutOfCombat10Sec = d.timeOutOfCombat >= 600 && !isActivelyPlayerControlled;
    const hpRatio = d.health / d.maxHealth;
    const maxStamVal = d.maxStamina || 100;
    const stamRatio = (d.stamina ?? maxStamVal) / maxStamVal;
    const hasActiveBleed = (d.bleedStacks || 0) > 0;
    const hasUnhealedTrauma = Boolean(
      d.anatomicalDamage &&
        (d.anatomicalDamage.limbFractured ||
          d.anatomicalDamage.organHemorrhage ||
          d.anatomicalDamage.tailLacerated ||
          d.anatomicalDamage.structuralBroken ||
          d.anatomicalDamage.headConcussed ||
          (d.anatomicalDamage.limbIntegrity ?? 100) < 99.5)
    );
    const needsAncientStaminaNap =
      d.tier === 'ancient' && (stamRatio < 0.34 || (Boolean(d.isNapping) && stamRatio < 0.90));
    const shouldStartAiNap =
      hpRatio < 0.50 || Boolean(d.anatomicalDamage?.limbFractured) || hasActiveBleed || needsAncientStaminaNap;
    const shouldContinueAiNap =
      Boolean(d.isNapping) &&
      (hpRatio < 0.90 || stamRatio < 0.90 || hasUnhealedTrauma || hasActiveBleed);

    if (isOutOfCombat10Sec) {
      if (shouldStartAiNap || shouldContinueAiNap) {
        // Start napping below 50% HP (or with fracture/bleed/low Ancient stamina) and continue napping until >= 90% done and all bleed/fractures are finished!
        const wasAlreadyNapping = Boolean(d.isNapping && d.state === 'sleeping');
        d.isNapping = true;
        d.isCrouchWalking = false;
        d.isLowerCoG = false;
        d.state = 'sleeping';
        d.vx = 0;
        d.vy = 0;
        d.angularVelocity = 0;
        if (!wasAlreadyNapping) {
          d.napDurationTicks = 0;
          d.priorityThought = needsAncientStaminaNap
            ? '🛌 Ancient One resting deeply to restore stamina reserves (to 90%)...'
            : '🛌 Laying down to nap until recovered, heal broken bones, and clot bleeding...';
          d.priorityThoughtUntil = Date.now() + 4500;
          callbacks.addLog(
            `🛌 REST & RECOVERY: ${d.name} (${d.subspecies || d.species}) laid down to nap until recovered (${Math.round(d.health)}/${d.maxHealth} HP).`,
            'info',
            { type: 'health', x: d.x, y: d.y, subspecies: d.subspecies, major: false }
          );
        }
      } else {
        // AI reached >= 90% Health & Stamina with no bleed or broken bone: Wake up into normal walking posture
        if (d.isNapping) {
          callbacks.addLog(
            `🩹 RECOVERED: ${d.name} reached ${Math.round(d.health)} HP (>=90%) and woke up from napping.`,
            'info',
            { type: 'health', x: d.x, y: d.y, subspecies: d.subspecies, major: false }
          );
        }
        d.isNapping = false;
        d.napDurationTicks = 0;
        d.isCrouchWalking = false;
        d.isLowerCoG = false;
        if (d.state === 'sleeping') {
          d.state = 'walking';
        }
      }
    } else if (!isActivelyPlayerControlled) {
      d.isNapping = false;
      d.napDurationTicks = 0;
      d.isCrouchWalking = false;
      d.isLowerCoG = false;
    }

    // Land dinosaurs swimming in deep WATER float at the surface and cannot nap or crouch-walk underwater;
    // Plesiosaurus, Spinosaurus, and aquatic piscivores CAN sleep/nap in water!
    const dinoGridTileType = state.grid?.[Math.floor(d.x)]?.[Math.floor(d.y)]?.type;
    const canSleepInWater =
      d.species === 'piscivore' ||
      d.subspecies === 'Plesiosaurus' ||
      d.subspecies === 'Spinosaurus';
    const isSwimmingInDeepWater =
      (dinoGridTileType === 'WATER' || dinoGridTileType === 'REEF') &&
      !(d.subspecies === 'Pterodactylus' && ((d.flightAltitude || 0) > 4 || Boolean((d as any).isFlying)));
    if (isSwimmingInDeepWater) {
      if (!canSleepInWater && (d.isNapping || d.state === 'sleeping')) {
        d.isNapping = false;
        d.napDurationTicks = 0;
        d.sleepTimer = 0;
        d.state = 'walking';
      }
      if (!canSleepInWater && (d.isCrouchWalking || d.isLowerCoG)) {
        d.isCrouchWalking = false;
        d.isLowerCoG = false;
      }
      // Swimming in fresh lake water passively rehydrates
      d.thirst = Math.min(100, (d.thirst ?? 80) + 0.045 * (isLivePlayerDino ? 1 : 2));
    }

    // Keep isLowerCoG strictly synchronized with isCrouchWalking
    d.isLowerCoG = Boolean(d.isCrouchWalking);

    // ACTIVE BLEED TICKS (Processed BEFORE nap recovery & auto-wake check so bleed damage and clotting are accurately factored into nap completion)
    if (d.bleedStacks && d.bleedStacks > 0 && d.health > 0) {
      d.bleedStacks = Math.min(10, d.bleedStacks);
      const immuneClotting = d.immuneResponse !== undefined ? Math.max(0.6, d.immuneResponse) : 1.0;
      const isNappingNow = Boolean(d.isNapping || d.state === 'sleeping');
      const isCrouchingNow = Boolean(d.isCrouchWalking);
      const isMovingNow =
        Math.hypot(d.vx || 0, d.vy || 0) > 0.0025 ||
        Math.hypot(d.playerInputVx || 0, d.playerInputVy || 0) > 0.04;
      const isRunningNow =
        isMovingNow &&
        (Boolean(d.isPlayerRunning) ||
          d.state === 'running' ||
          d.state === 'fleeing' ||
          d.state === 'hunting');
      const bleedDmgScale = isNappingNow
        ? 0.20
        : isCrouchingNow
          ? 0.58
          : isRunningNow
            ? 1.45
            : isMovingNow
              ? 1.15
              : 1.0;
      const tickStepScale = isLivePlayerDino ? 1 : 2;
      // Scale bleed tick damage proportionally to maxHealth so every stack ticks visible damage (~0.42% maxHP/sec per stack, min 2.3 HP/sec)
      const maxHp = Math.max(100, d.maxHealth || 1000);
      const perStackHpPerTick = Math.max(0.038, (maxHp * 0.0042) / 60);
      const heavyBleedMultiplier = 1.0 + (d.bleedStacks - 1) * 0.18;
      const bleedDamageThisTick =
        (perStackHpPerTick * d.bleedStacks * heavyBleedMultiplier * bleedDmgScale * tickStepScale) /
        immuneClotting;
      d.health = Math.max(0, d.health - bleedDamageThisTick);

      // Each bleed stack progresses through a full 180-tick clotting bar cycle (0% -> 100%) before dropping stack count by 1
      const napRampClotBonus = isNappingNow
        ? 1.0 + 0.45 * Math.min(1.0, (d.napDurationTicks || 1) / 360)
        : 1.0;
      const clotStep = (isNappingNow ? 2.15 * napRampClotBonus : isCrouchingNow ? 1.35 : 1.0) * tickStepScale;
      const currentTimer =
        d.bleedTimer !== undefined && d.bleedTimer > 0 ? Math.min(180, d.bleedTimer) : 180;
      d.bleedTimer = currentTimer - clotStep;
      if (d.bleedTimer <= 0) {
        d.bleedStacks = Math.max(0, d.bleedStacks - 1);
        d.bleedTimer = d.bleedStacks > 0 ? 180 : 0;
        if (d.bleedStacks <= 0) {
          d.bleedStacks = 0;
          d.bleedTimer = 0;
          if (d.anatomicalDamage?.organHemorrhage && (d.anatomicalDamage.organIntegrity ?? 100) >= 99.5) {
            d.anatomicalDamage.organHemorrhage = false;
          }
          if (isLivePlayerDino) {
            if (!state.combatTexts) state.combatTexts = [];
            state.combatTexts.push({
              id: generateId(),
              targetDinoId: d.id,
              x: d.x,
              y: d.y,
              text: `🩸 BLEED FULLY CLOTTED!`,
              color: '#34d399',
              timer: 140,
              maxTimer: 140,
              vy: 0.28,
              offsetY: 0,
              isCrit: true,
            });
          }
        } else if (isLivePlayerDino) {
          if (!state.combatTexts) state.combatTexts = [];
          state.combatTexts.push({
            id: generateId(),
            targetDinoId: d.id,
            x: d.x,
            y: d.y,
            text: `🩸 Bleed Clotted to x${d.bleedStacks}`,
            color: '#fda4af',
            timer: 120,
            maxTimer: 120,
            vy: 0.28,
            offsetY: 0,
          });
        }
      }
    } else if (!d.bleedStacks || d.bleedStacks <= 0) {
      d.bleedStacks = 0;
      d.bleedTimer = 0;
    }

    // Health, Stamina & Broken Bone Recovery Calculations based on Napping Ramp-Up & DNA
    if (d.health > 0) {
      // Interrupt napping if recently attacked or engaged in active combat (within 3 seconds) so players/AI can't nap while fighting!
      const wasInRecentCombat =
        d.timeOutOfCombat !== undefined &&
        d.timeOutOfCombat < 180 &&
        (!isActivelyPlayerControlled || (d.lastCombatTime !== undefined && serverNow - d.lastCombatTime < 3000));
      if ((d.isNapping || d.state === 'sleeping') && wasInRecentCombat) {
        d.isNapping = false;
        d.napDurationTicks = 0;
        d.sleepTimer = 0;
        d.isCrouchWalking = false;
        d.isLowerCoG = false;
        d.state = 'walking';
      }

      if (d.isNapping || d.state === 'sleeping') {
        // Characters do NOT move while napping!
        d.isNapping = true;
        d.state = 'sleeping';
        d.vx = 0;
        d.vy = 0;
        d.angularVelocity = 0;
        d.isPlayerRunning = false;
        d.runMomentum = 0;

        // Napping slowly ramps up in effectiveness the longer you're napping up to the max for the character based on DNA!
        d.napDurationTicks = (d.napDurationTicks || 0) + 1;
        const cellRegen = d.cellularRegeneration !== undefined ? d.cellularRegeneration : 1.0;
        const woundHeal = d.woundHealing !== undefined ? d.woundHealing : 1.0;
        const metabEff = d.metabolicEfficiency !== undefined ? d.metabolicEfficiency : 1.0;
        const stmGene = d.staminaDecayRate !== undefined ? d.staminaDecayRate : 1.0;
        const boneGene = d.boneDensity !== undefined ? d.boneDensity : 1.0;

        const dnaMaxEffectiveness = Math.max(
          1.0,
          (cellRegen * 0.45 + woundHeal * 0.45 + boneGene * 0.25) * Math.max(0.8, metabEff)
        );
        // Ramp from 45% effectiveness at tick 1 up to 100% of DNA max over ~6 seconds (360 ticks) of continuous napping
        const napRampProgress = Math.min(1.0, (d.napDurationTicks || 1) / 360);
        const currentNapEffectiveness = (0.45 + 0.55 * napRampProgress) * dnaMaxEffectiveness;

        const dietBonus = 1.0 + Math.min(4, (d.dietQuality || 1.0)) * 0.18;
        const roarBuff = (d.roarBuffTimer && d.roarBuffTimer > 0) ? 1.35 : 1.0;

        const baseHealPerTick = ((d.maxHealth || 1000) * 0.052) / 60;
        const rampedNapHealthRecovery = Math.max(
          0.55,
          baseHealPerTick * currentNapEffectiveness * dietBonus * roarBuff
        );
        d.health = Math.min(d.maxHealth, d.health + rampedNapHealthRecovery);

        // Napping is the best way to recover Stamina as well as Health (ramps up with napRampProgress & DNA)
        const rampedStaminaRecovery = (0.55 + 1.35 * napRampProgress) * Math.max(0.85, stmGene * metabEff) * roarBuff;
        d.stamina = Math.min(d.maxStamina || 100, (d.stamina || 0) + rampedStaminaRecovery);
        if (d.stamina > 20) {
          d.isExhausted = false;
        }

        // BROKEN BONES & ALL ANATOMICAL TRAUMA MEND TO 100% WHILE NAPPING!
        if (d.anatomicalDamage) {
          const boneHealRate = (0.12 + 0.34 * napRampProgress) * Math.max(0.85, boneGene * woundHeal);
          if ((d.anatomicalDamage.limbIntegrity ?? 100) < 100) {
            d.anatomicalDamage.limbIntegrity = Math.min(100, (d.anatomicalDamage.limbIntegrity ?? 100) + boneHealRate);
          }
          if (d.anatomicalDamage.limbFractured && (d.anatomicalDamage.limbIntegrity ?? 100) >= 99.5) {
            d.anatomicalDamage.limbIntegrity = 100;
            d.anatomicalDamage.limbFractured = false;
            if (isActivelyPlayerControlled || d.isLiveControlled) {
              pushThrottledDinoText(state, d, 'bone_healed', 10000, {
                x: d.x,
                y: d.y - 0.4,
                text: `🦴 BROKEN BONE 100% HEALED! FULL MOBILITY RESTORED`,
                color: '#34d399',
                timer: 75,
                maxTimer: 75,
                vy: 0.7,
                offsetY: 0,
                isCrit: true,
              });
            }
          }
          // Organ, tail, structural, and head tissue also mend to 100% during deep napping
          if ((d.anatomicalDamage.organIntegrity ?? 100) < 100) {
            d.anatomicalDamage.organIntegrity = Math.min(100, (d.anatomicalDamage.organIntegrity ?? 100) + boneHealRate * 0.9);
          }
          if (d.anatomicalDamage.organHemorrhage && (d.anatomicalDamage.organIntegrity ?? 100) >= 99.5 && (d.bleedStacks || 0) <= 0) {
            d.anatomicalDamage.organIntegrity = 100;
            d.anatomicalDamage.organHemorrhage = false;
          }
          if ((d.anatomicalDamage.tailIntegrity ?? 100) < 100) {
            d.anatomicalDamage.tailIntegrity = Math.min(100, (d.anatomicalDamage.tailIntegrity ?? 100) + boneHealRate * 0.95);
          }
          if (d.anatomicalDamage.tailLacerated && (d.anatomicalDamage.tailIntegrity ?? 100) >= 99.5) {
            d.anatomicalDamage.tailIntegrity = 100;
            d.anatomicalDamage.tailLacerated = false;
          }
          if ((d.anatomicalDamage.structuralIntegrity ?? 100) < 100) {
            d.anatomicalDamage.structuralIntegrity = Math.min(100, (d.anatomicalDamage.structuralIntegrity ?? 100) + boneHealRate * 0.9);
          }
          if (d.anatomicalDamage.structuralBroken && (d.anatomicalDamage.structuralIntegrity ?? 100) >= 99.5) {
            d.anatomicalDamage.structuralIntegrity = 100;
            d.anatomicalDamage.structuralBroken = false;
          }
          if ((d.anatomicalDamage.headIntegrity ?? 100) < 100) {
            d.anatomicalDamage.headIntegrity = Math.min(100, (d.anatomicalDamage.headIntegrity ?? 100) + boneHealRate * 0.95);
          }
          if (d.anatomicalDamage.headConcussed && (d.anatomicalDamage.headIntegrity ?? 100) >= 99.5) {
            d.anatomicalDamage.headIntegrity = 100;
            d.anatomicalDamage.headConcussed = false;
          }
        }

        // Periodically spawn restorative nap progress text ONLY for live player-controlled characters (throttled so it never spams)
        if (isActivelyPlayerControlled || d.isLiveControlled) {
          const hpFrac = Math.min(1, d.health / (d.maxHealth || 100));
          const stmFrac = Math.min(1, (d.stamina ?? 100) / (d.maxStamina || 100));
          const bStacks = Math.min(10, d.bleedStacks || 0);
          const bleedFrac =
            bStacks <= 0
              ? 1
              : Math.max(0, Math.min(0.99, 1 - Math.min(180, d.bleedTimer || 0) / 180));
          const anat = d.anatomicalDamage;
          const minAnatIntegrity = anat
            ? Math.min(
                anat.limbIntegrity ?? 100,
                anat.organIntegrity ?? 100,
                anat.tailIntegrity ?? 100,
                anat.structuralIntegrity ?? 100,
                anat.headIntegrity ?? 100
              )
            : 100;
          const anatFrac = Math.min(1, minAnatIntegrity / 100);
          const hasInjuryNow =
            bStacks > 0 ||
            Boolean(
              anat &&
                (anat.limbFractured ||
                  anat.organHemorrhage ||
                  anat.tailLacerated ||
                  anat.structuralBroken ||
                  anat.headConcussed ||
                  minAnatIntegrity < 99.5)
            );
          const overallProgress = hasInjuryNow
            ? Math.min(99, Math.round(Math.min(hpFrac, stmFrac, bleedFrac, anatFrac) * 100))
            : Math.round(((hpFrac + stmFrac) * 0.5) * 100);
          const boneMsg =
            d.anatomicalDamage?.limbFractured || (d.anatomicalDamage?.limbIntegrity ?? 100) < 99.5
              ? ` · Bone ${Math.round(d.anatomicalDamage?.limbIntegrity ?? 100)}%`
              : '';
          const bleedMsg = bStacks > 0 ? ` · Bleed x${bStacks}` : '';
          pushThrottledDinoText(state, d, 'nap_progress', 4500, {
            x: d.x,
            y: d.y,
            text: `🛌 Nap ${overallProgress}% (+HP/STM${boneMsg}${bleedMsg})`,
            color: '#34d399',
            timer: 55,
            maxTimer: 55,
            vy: 0.45,
            offsetY: 0,
          });
        }

        // Auto-wake Live Controller ONLY when 100% done napping (full HP, full Stamina, 0 bleed stacks, and 100% across all bone/anatomical zones)
        if (isActivelyPlayerControlled || d.isLiveControlled) {
          const isFullHp = d.health >= (d.maxHealth || 100) - 0.55;
          const isFullStam = (d.stamina ?? 100) >= (d.maxStamina || 100) - 0.55;
          const isNoBleed = (d.bleedStacks || 0) <= 0;
          const anat = d.anatomicalDamage;
          const isFullAnat =
            !anat ||
            (!anat.limbFractured &&
              !anat.organHemorrhage &&
              !anat.tailLacerated &&
              !anat.structuralBroken &&
              !anat.headConcussed &&
              (anat.limbIntegrity ?? 100) >= 99.5 &&
              (anat.organIntegrity ?? 100) >= 99.5 &&
              (anat.tailIntegrity ?? 100) >= 99.5 &&
              (anat.structuralIntegrity ?? 100) >= 99.5 &&
              (anat.headIntegrity ?? 100) >= 99.5);
          if (isFullHp && isFullStam && isNoBleed && isFullAnat && (d.napDurationTicks || 0) >= 12) {
            d.health = d.maxHealth || d.health;
            d.stamina = d.maxStamina || 100;
            d.bleedStacks = 0;
            d.bleedTimer = 0;
            if (anat) {
              anat.limbIntegrity = 100;
              anat.organIntegrity = 100;
              anat.tailIntegrity = 100;
              anat.structuralIntegrity = 100;
              anat.headIntegrity = 100;
              anat.limbFractured = false;
              anat.organHemorrhage = false;
              anat.tailLacerated = false;
              anat.structuralBroken = false;
              anat.headConcussed = false;
            }
            d.isNapping = false;
            d.napDurationTicks = 0;
            d.sleepTimer = 0;
            d.isCrouchWalking = false;
            d.isLowerCoG = false;
            d.state = 'idle';
            if (!state.combatTexts) state.combatTexts = [];
            state.combatTexts.push({
              id: generateId(),
              targetDinoId: d.id,
              x: d.x,
              y: d.y - 0.35,
              text: `🦖 100% RESTORED — WOKE UP FROM NAP!`,
              color: '#34d399',
              timer: 65,
              maxTimer: 65,
              vy: 0.65,
              offsetY: 0,
              isCrit: true,
            });
          }
        }
      } else if (d.isCrouchWalking) {
        d.napDurationTicks = 0;
        // Guarded healing while crouch walking ONLY when not actively bleeding (Note: broken bones do NOT heal unless napping!)
        if ((d.bleedStacks || 0) <= 0) {
          const cellRegen = d.cellularRegeneration !== undefined ? d.cellularRegeneration : 1.0;
          d.health = Math.min(d.maxHealth, d.health + 0.025 * cellRegen * metabolismRate);
        }
        const buffMultiplier = (d.roarBuffTimer && d.roarBuffTimer > 0) ? 1.5 : 1.0;
        d.stamina = Math.min(d.maxStamina || 100, (d.stamina || 0) + 0.14 * buffMultiplier);
      } else {
        d.napDurationTicks = 0;
        if (hpRatio > 0.75 && (d.bleedStacks || 0) <= 0) {
          d.health = Math.min(d.maxHealth, d.health + 0.014 * metabolismRate);
        }
        const isFlyingPterodactylNow =
          d.species === 'piscivore' &&
          d.subspecies === 'Pterodactylus' &&
          !d.isEggStage &&
          (Boolean((d as any).isFlying) || (!d.isCrouchWalking && (d.flightAltitude || 0) > 6));

        if (isFlyingPterodactylNow) {
          const curSpd = Math.hypot(d.vx || 0, d.vy || 0);
          const flightDrain =
            (d.isPlayerRunning ? 0.115 : curSpd > 0.005 ? 0.068 : 0.042) /
            Math.max(0.7, d.staminaDecayRate || 1.0);
          d.stamina = Math.max(0, (d.stamina ?? 100) - flightDrain);
          if (d.stamina <= 0) {
            d.stamina = 0;
            d.isExhausted = true;
            (d as any).isFlying = false;
            (d as any).flightCooldownUntil = serverNow + 6500;
            d.isCrouchWalking = true;
            d.isLowerCoG = true;
            d.isPlayerRunning = false;
            d.runMomentum = 0;
            if (isActivelyPlayerControlled || d.isLiveControlled) {
              pushThrottledDinoText(state, d, 'ptero_nostam', 6500, {
                x: d.x,
                y: d.y,
                text: `🦅 NO STAMINA — DESCENDING TO GROUND!`,
                color: '#f87171',
                timer: 65,
                maxTimer: 65,
                vy: 0.65,
                offsetY: 0,
              });
            }
          }
        } else if (
          (isActivelyPlayerControlled || (!d.isPlayerRunning && d.state !== 'running')) &&
          !(d as any).isChargingHeavyAttack &&
          !(((d as any).dashBoostTimer || 0) > 0)
        ) {
          const buffMultiplier = (d.roarBuffTimer && d.roarBuffTimer > 0) ? 1.5 : 1.0;
          // Ancient Ones recover stamina very slowly while awake and require naps to restore stamina!
          const ancientAwakeRegenMult = d.tier === 'ancient' ? 0.18 : 1.0;
          d.stamina = Math.min(
            d.maxStamina || 100,
            (d.stamina || 0) + (d.state === 'idle' ? 0.14 : 0.06) * buffMultiplier * ancientAwakeRegenMult
          );
        }
      }

      // Out-of-combat passive soft-tissue mending for Organ Hemorrhage & Tail Laceration (even when not napping)
      if (d.anatomicalDamage && (d.timeOutOfCombat || 0) >= 180 && !d.isNapping && d.state !== 'sleeping') {
        const woundGene = d.woundHealing !== undefined ? d.woundHealing : 1.0;
        const stanceMult = d.isCrouchWalking ? 1.85 : 1.0;
        const softTissueHeal = 0.09 * woundGene * stanceMult;
        if (d.anatomicalDamage.organIntegrity < 100) {
          d.anatomicalDamage.organIntegrity = Math.min(100, d.anatomicalDamage.organIntegrity + softTissueHeal);
          if (d.anatomicalDamage.organHemorrhage && d.anatomicalDamage.organIntegrity >= 55 && (d.bleedStacks || 0) <= 0) {
            d.anatomicalDamage.organHemorrhage = false;
          }
        }
        if (d.anatomicalDamage.tailIntegrity < 100) {
          d.anatomicalDamage.tailIntegrity = Math.min(100, d.anatomicalDamage.tailIntegrity + softTissueHeal);
          if (d.anatomicalDamage.tailLacerated && d.anatomicalDamage.tailIntegrity >= 55) {
            d.anatomicalDamage.tailLacerated = false;
          }
        }
        if (d.anatomicalDamage.structuralIntegrity < 100) {
          d.anatomicalDamage.structuralIntegrity = Math.min(100, d.anatomicalDamage.structuralIntegrity + softTissueHeal * 0.75);
          if (d.anatomicalDamage.structuralBroken && d.anatomicalDamage.structuralIntegrity >= 55) {
            d.anatomicalDamage.structuralBroken = false;
          }
        }
      }
    }

    // ACTIVE BITE-GRAB HOLD TICK & BIDIRECTIONAL PINNED CLEANUP
    if (d.grabTargetId) {
      const grabbedDino = state.dinos.find(gd => gd.id === d.grabTargetId);
      if (
        grabbedDino &&
        grabbedDino.health > 0 &&
        !grabbedDino.dead &&
        grabbedDino.state !== 'dead' &&
        Math.hypot(grabbedDino.x - d.x, grabbedDino.y - d.y) <= 3.5
      ) {
        const grabResult = CombatEngine.updateBiteGrab(d, grabbedDino);
        if (grabResult.brokeFree || grabResult.ripped) {
          callbacks.addLog(
            `💥 GRAPPLE STATUS: ${grabResult.description}`,
            grabResult.ripped ? 'alert' : 'info',
            { type: 'combat', x: d.x, y: d.y, subspecies: d.subspecies, major: grabResult.ripped }
          );
        }
      } else {
        if (grabbedDino && grabbedDino.grabbedById === d.id) {
          grabbedDino.grabbedById = undefined;
        }
        d.grabTargetId = undefined;
        d.grappleStage = undefined;
        d.grabTimer = 0;
      }
    }

    if (d.grabbedById) {
      const grabberDino = state.dinos.find(gd => gd.id === d.grabbedById);
      if (
        !grabberDino ||
        grabberDino.health <= 0 ||
        grabberDino.dead ||
        grabberDino.state === 'dead' ||
        grabberDino.grabTargetId !== d.id ||
        Math.hypot(grabberDino.x - d.x, grabberDino.y - d.y) > 3.5
      ) {
        d.grabbedById = undefined;
      }
    }

    // MATRIARCH EGG INCUBATION PROGRESS
    // "special white line moving under the Matriarchs growth stat to show egg incubation.
    // Again carnivores spawn less eggs and less often than herbivores."
    if (d.isMatriarch) {
      d.incubationProgress = Math.min(1.0, Math.max(0, (d.gestation || 0) / 100));
    }
    
    if (d.health <= 0) {
      processDinoDeath(d, state, callbacks);
      continue;
    }

    if (d.hunger === 0 && d.thirst === 0) {
        d.health = Math.max(0, d.health - 0.04 * metabolismRate); // Gentle decay so they have a buffer to reach sustenance
    } else if (d.hunger === 0 || d.thirst === 0) {
        d.health = Math.max(0, d.health - 0.02 * metabolismRate);
    }
    
    if (d.health <= 0) {
      processDinoDeath(d, state, callbacks);
      continue;
    }

    // Initialize Neural Brain if missing (or restore from JSON plain object)
    if (!d.brain || typeof (d.brain as any).feedForward !== 'function' || !d.genome || d.genome.length !== GeneticsEngine.GENOME_LENGTH) {
       const newGenome = GeneticsEngine.generateRandomGenome();
       if (d.genome && d.genome.length > 0) {
           for (let k = 0; k < Math.min(d.genome.length, newGenome.length); k++) {
               newGenome[k] = d.genome[k];
           }
       }
       d.genome = newGenome;
       d.brain = new NeuralNetwork(GeneticsEngine.INPUT_NODES, GeneticsEngine.HIDDEN_NODES, GeneticsEngine.OUTPUT_NODES);
       d.brain.fromGenome(d.genome);
    }
    
    const brain = d.brain as NeuralNetwork;
    
    // Rescue from NaN state corruption
    if (Number.isNaN(d.x) || Number.isNaN(d.y) || d.x === null || d.y === null) {
       d.x = Math.floor(Math.random() * GRID_SIZE);
       d.y = Math.floor(Math.random() * GRID_SIZE);
       d.heading = 0;
       d.angularVelocity = 0;
       d.vx = 0;
       d.vy = 0;
    }
    
    // Gather Inputs
    const m = matriarchs.find(mat => mat.packId === d.packId) || d;
    let distToMat = Math.hypot(m.x - d.x, m.y - d.y);
    let bearToMat = Math.atan2(m.y - d.y, m.x - d.x) - (d.heading || 0);

    // Dynamic Follow Slot: ensure pack/herd followers maintain distinct formation positions and do not cluster in the same area
    let followSlotX = m.x;
    let followSlotY = m.y;
    if (!d.isMatriarch && m.id !== d.id) {
        const packFollowers = state.dinos
            .filter(other => other.packId === d.packId && !other.isMatriarch && other.id !== m.id)
            .sort((a, b) => a.id.localeCompare(b.id));
        const sIdx = packFollowers.findIndex(f => f.id === d.id);
        const slotIdx = sIdx >= 0 ? sIdx : 0;
        const mHead = m.heading || 0;
        const side = (slotIdx % 2 === 0) ? 1 : -1;
        const tier = Math.floor(slotIdx / 2);
        // Escort wedge trailing behind and flanking the matriarch
        const flankAngle = mHead + Math.PI + side * (0.42 + tier * 0.28);
        const personalSpace = Math.max(1.1, ((m.size || 1) + (d.size || 1)) * 0.55);
        const followDistance = (2.6 + tier * 1.8) * personalSpace;

        followSlotX = Math.max(1.5, Math.min(GRID_SIZE - 2.5, m.x + Math.cos(flankAngle) * followDistance));
        followSlotY = Math.max(1.5, Math.min(GRID_SIZE - 2.5, m.y + Math.sin(flankAngle) * followDistance));

        distToMat = Math.hypot(followSlotX - d.x, followSlotY - d.y);
        bearToMat = Math.atan2(followSlotY - d.y, followSlotX - d.x) - (d.heading || 0);
    }
    
    let nearestThreat = 999;
    let bearToThreat = 0;
    let threatDino: Dino | null = null;

    // INSTINCTUAL SIZE DIFFERENCE RESPECT & STANDOFF DETECTION:
    // "Finally, make sure that the characters are respecting eachother based on size difference.
    // Do research and use the existing data to structure the groups so that they have the instinct to know if they should run from something bigger.
    // Charged roars should have a buffing effect for their group mates while other roars could be used to scare a prey or target into fear.
    // Same mass or tier fighters that standoff should attempt to roar to further judge if fighting is necessary.
    // After which if neither target or group backs down then combat should commence."
    const myMass = (d.mass || 1000) * (d.size || 1.0);
    const myPackMass = state.dinos
      .filter(p => p.packId === d.packId && p.health > 0 && Math.hypot(p.x - d.x, p.y - d.y) < 14)
      .reduce((sum, p) => sum + (p.mass || 1000) * (p.size || 1.0), 0);

    for (const other of state.dinos) {
      if (isActivelyPlayerControlled) break;
      if (areDinosInSameGroup(d, other) || other.id === d.id || other.health <= 0) continue;
      if (isAirborneOutOfReach(other)) continue;

      const dist = Math.hypot(other.x - d.x, other.y - d.y);
      if (dist > 24.0) continue;
      const otherStealth = getDinoStealthAndGrassState(state, other);
      if ((otherStealth.isCrouching || otherStealth.inGrassCover) && dist > otherStealth.maxAiSpotDistTiles && d.lastAttacker?.id !== other.id) {
        continue;
      }

      const otherMass = (other.mass || 1000) * (other.size || 1.0);
      const isCarnivoreThreat = other.species === 'carnivore';
      const isRivalPredator = d.species === 'carnivore' && other.species === 'carnivore';
      const isFormidableRival = isCarnivoreThreat || isRivalPredator || ['Triceratops', 'Stegosaurus', 'Ankylosaurus'].includes(other.subspecies || '');

      // 1. Instinct to respect size difference and run from something bigger
      if (otherMass > myMass * 1.35 && myPackMass < otherMass * 1.15 && isFormidableRival) {
        if (dist < nearestThreat) {
          nearestThreat = dist;
          threatDino = other;
          bearToThreat = Math.atan2(other.y - d.y, other.x - d.x) - (d.heading || 0);
          if (dist < 14.0 && !d.priorityThought) {
            d.thought = `Instinctively respecting size: ${other.name} is too large (${Math.round(otherMass)}kg vs ${Math.round(myMass)}kg). Backing away!`;
          }
        }
      }
      // 2. Same mass or tier fighters standoff (AI only; never lock a live player into AI standoff):
      else if (dist <= 7.5 && dist >= 1.6 && isFormidableRival && !d.fearTimer && !other.fearTimer && !isDinoPlayerControlled(other, serverNow)) {
        const massRatio = myMass / Math.max(1, otherMass);
        const isSimilarMass = massRatio >= 0.70 && massRatio <= 1.40;
        const isSameTier = d.tier === other.tier;

        if (isSimilarMass || isSameTier) {
          if (!d.standoffTargetId && !d.isChargingRoar && !other.isChargingRoar) {
            d.standoffTargetId = other.id;
            d.standoffTimer = 1;
            other.standoffTargetId = d.id;
            other.standoffTimer = 1;
          }
        }
      }
    }

    // Herbivores scan for carnivore predators (respecting crouch & grass ambush stealth!)
    if (d.species === 'herbivore') {
      for (const other of state.dinos) {
        if (other.species === 'carnivore' && other.health > 0) {
          const dist = Math.hypot(other.x - d.x, other.y - d.y);
          const otherStealth = getDinoStealthAndGrassState(state, other);
          if ((otherStealth.isCrouching || otherStealth.inGrassCover) && dist > otherStealth.maxAiSpotDistTiles && d.lastAttacker?.id !== other.id) {
            continue;
          }
          if (dist < nearestThreat) {
             nearestThreat = dist;
             threatDino = other;
             bearToThreat = Math.atan2(other.y - d.y, other.x - d.x) - (d.heading || 0);
          }
        }
      }
      for (const c of state.critters) {
        // Ignore peaceful wild farm animals (chicken, duck, pig, sheep, cow) — only alert on scavenger nest raiders
        if (c.isWildAnimal || (WILD_ANIMAL_TYPES as readonly string[]).includes(c.type)) continue;
        if (d.homeNest && Math.hypot(c.x - d.homeNest.x, c.y - d.homeNest.y) < 6.5) {
           const dist = Math.hypot(c.x - d.x, c.y - d.y);
           if (dist < nearestThreat) {
               nearestThreat = dist;
               bearToThreat = Math.atan2(c.y - d.y, c.x - d.x) - (d.heading || 0);
           }
        }
      }
    }

    // Plesiosaur scans for its ONLY true predator: Spinosaurus!
    if (d.subspecies === 'Plesiosaurus') {
      for (const other of state.dinos) {
        if (other.subspecies === 'Spinosaurus' && other.health > 0) {
          const dist = Math.hypot(other.x - d.x, other.y - d.y);
          const otherStealth = getDinoStealthAndGrassState(state, other);
          if ((otherStealth.isCrouching || otherStealth.inGrassCover) && dist > otherStealth.maxAiSpotDistTiles && d.lastAttacker?.id !== other.id) {
            continue;
          }
          if (dist < 32.0 && dist < nearestThreat) {
             nearestThreat = dist;
             threatDino = other;
             bearToThreat = Math.atan2(other.y - d.y, other.x - d.x) - (d.heading || 0);
          }
        }
      }
    }

    // Pterodactyl scans for ground carnivores to circle and evade
    if (d.subspecies === 'Pterodactylus') {
      for (const other of state.dinos) {
        if (other.species === 'carnivore' && other.health > 0) {
          const dist = Math.hypot(other.x - d.x, other.y - d.y);
          const otherStealth = getDinoStealthAndGrassState(state, other);
          if ((otherStealth.isCrouching || otherStealth.inGrassCover) && dist > otherStealth.maxAiSpotDistTiles && d.lastAttacker?.id !== other.id) {
            continue;
          }
          if (dist < 18.0 && dist < nearestThreat) {
             nearestThreat = dist;
             threatDino = other;
             bearToThreat = Math.atan2(other.y - d.y, other.x - d.x) - (d.heading || 0);
          }
        }
      }
    }

    // Hatchlings and Juveniles of any species detect non-cohabitating hostile dinosaurs as an acute danger! (AI only)
    if (!isActivelyPlayerControlled && (d.tier === 'hatchling' || d.tier === 'juvenile')) {
      for (const other of state.dinos) {
        if (
          !areDinosInSameGroup(d, other) &&
          other.id !== d.id &&
          other.health > 0 &&
          (!areSpeciesCohabitating(d.subspecies, d.species, other.subspecies, other.species) ||
            d.lastAttacker?.id === other.id)
        ) {
          const dist = Math.hypot(other.x - d.x, other.y - d.y);
          const otherStealth = getDinoStealthAndGrassState(state, other);
          if ((otherStealth.isCrouching || otherStealth.inGrassCover) && dist > otherStealth.maxAiSpotDistTiles && d.lastAttacker?.id !== other.id) {
            continue;
          }
          if (dist < nearestThreat) {
            nearestThreat = dist;
            threatDino = other;
            bearToThreat = Math.atan2(other.y - d.y, other.x - d.x) - (d.heading || 0);
          }
        }
      }

      // Distress crying behavior: only cry out when a genuine predator/attacker is very close (< 4.5 tiles) with a 20s per-pack cooldown to prevent spam!
      const isGenuinePredatorThreat =
        threatDino &&
        (threatDino.species === 'carnivore' ||
          threatDino.subspecies === 'Spinosaurus' ||
          d.lastAttacker?.id === threatDino.id);
      if (isGenuinePredatorThreat && nearestThreat < 4.5) {
        const packCooldownMap: Record<string, number> =
          ((state as any)._packDistressCooldownMap = (state as any)._packDistressCooldownMap || {});
        const lastPackDistressMs = d.packId ? (packCooldownMap[d.packId] || 0) : 0;
        if ((!d.distressTimer || d.distressTimer <= 0) && serverNow - lastPackDistressMs >= 20000) {
          d.distressTimer = 1200; // 20s cooldown
          if (d.packId) {
            packCooldownMap[d.packId] = serverNow;
          }
          callbacks.playSound("distress_cry", d.x, d.y);
          setThought(d, "Crying out in distress! Predator close to nest!");

          if (!state.vocals) state.vocals = [];
          state.vocals.push({
            id: "distress_" + Math.random(),
            x: d.x,
            y: d.y,
            heading: d.heading || 0,
            radius: 0.1,
            maxRadius: 18,
            alpha: 0.9,
            type: 'distress',
            sourceId: d.id,
            intention: 'distress',
            intensity: 1.5,
            text: `⚠️ ${d.name}: DISTRESS SCREECH`
          });
          d.stamina = Math.max(0, (d.stamina || 100) - 5);

          // Alert pack members (especially Matriarch and sub-adults) to rally fiercely without spamming HUD logs
          for (const member of state.dinos) {
            if (member.packId === d.packId && member.id !== d.id) {
              if (member.isMatriarch) {
                member.maternalFuryTimer = 450;
                if (threatDino) member.maternalFuryTargetId = threatDino.id;
                callbacks.playSound("roar_heavy", member.x, member.y);
              } else if (member.tier === 'sub-adult' || member.role === 'defender' || member.role === 'hunter') {
                member.maternalFuryTimer = 350;
                if (threatDino) member.maternalFuryTargetId = threatDino.id;
              }
            }
          }
        }
      }
    }
    
    let nearestFood = 999;
    let bearToFood = 0;
    let foundHighQualityFood = false;
    const effectiveHungerThreshold =
      d.isMatriarch && d.species === 'carnivore' ? 90 : (d.hungerThreshold || 55);
    const isBelowHungerThreshold = (d.hunger ?? 100) <= effectiveHungerThreshold;

    if (isActivelyPlayerControlled) {
       // Live-controlled players choose their own movement and targets; clear any stale AI targets or override timers
       d.activeHuntTarget = undefined;
       d.targetFood = undefined;
       d.isPackHunting = false;
       d.packHuntTargetId = undefined;
       d.isDrinkingUntilFull = false;
       d.isEatingUntilFull = false;
       d.standoffTargetId = undefined;
       d.standoffTimer = 0;
       d.fearTimer = 0;
       d.maternalFuryTimer = 0;
       d.maternalFuryTargetId = undefined;
       d.postDefenseHunt = 0;
       (d as any).target = undefined;
       (d as any).rallyTargetTimer = 0;
    } else if (d.species === 'carnivore') {
       // Hatchlings don't roam to hunt; they stay on the nest and peck local crumbs or matriarch bile
       if (d.tier === 'hatchling') {
          for (const p of state.prey) {
             if (p.isBile && Math.hypot(p.x - d.x, p.y - d.y) < 2.5) {
                nearestFood = Math.hypot(p.x - d.x, p.y - d.y);
                bearToFood = Math.atan2(p.y - d.y, p.x - d.x) - (d.heading || 0);
                foundHighQualityFood = true;
                break;
             }
          }
       } else if (d.tier === 'juvenile') {
          // Juveniles hunt slow bugs, matriarch food bile, carcass scraps, and small critters near the nest!
          const nestX = d.homeNest ? d.homeNest.x : d.x;
          const nestY = d.homeNest ? d.homeNest.y : d.y;
          let bestJuvScore = -999999;

          // 1. Look for matriarch regurgitated bile and nearby meat! High priority for juveniles
          for (const p of state.prey) {
             const distFromNest = Math.hypot(p.x - nestX, p.y - nestY);
             if (distFromNest <= 15.0 && p.calories > 0) {
                const dist = Math.hypot(p.x - d.x, p.y - d.y);
                const isBile = p.isBile || p.corpseType === 'bile';
                const isHQ = Boolean(p.isHighQuality || (p.quality && p.quality > 1.15) || isBile);
                if (!isBelowHungerThreshold && !isHQ) continue;
                const score = (isBile ? 80 : isHQ ? 55 : 15) - dist;
                if (score > bestJuvScore) {
                   bestJuvScore = score;
                   nearestFood = dist;
                   bearToFood = Math.atan2(p.y - d.y, p.x - d.x) - (d.heading || 0);
                   if (isHQ) foundHighQualityFood = true;
                }
             }
          }

          // 2. Look for slow bugs if below hunger threshold
          if (isBelowHungerThreshold && bestJuvScore < 0 && state.bugs && state.bugs.length > 0) {
            for (const b of state.bugs) {
              const distFromNest = Math.hypot(b.x - nestX, b.y - nestY);
              if (distFromNest <= 12.0) {
                const dist = Math.hypot(b.x - d.x, b.y - d.y);
                const score = 10 - dist;
                if (score > bestJuvScore) {
                  bestJuvScore = score;
                  nearestFood = dist;
                  bearToFood = Math.atan2(b.y - d.y, b.x - d.x) - (d.heading || 0);
                }
              }
            }
          }

          // 3. Hunt critters near the nest if below hunger threshold
          if (isBelowHungerThreshold && bestJuvScore < 0) {
            for (const c of state.critters) {
              const distFromNest = Math.hypot(c.x - nestX, c.y - nestY);
              if (distFromNest <= 10.0) {
                const dist = Math.hypot(c.x - d.x, c.y - d.y);
                const score = 8 - dist;
                if (score > bestJuvScore) {
                  bestJuvScore = score;
                  nearestFood = dist;
                  bearToFood = Math.atan2(c.y - d.y, c.x - d.x) - (d.heading || 0);
                }
              }
            }
          }
       } else {
          // Sub-adults, adults, elders, and Matriarch:
          // Carnivore Matriarchs hunt local wild animals while hunger is 50% to 90% and avoid dinosaur conflict;
          // below 50% (or scaled by mouths to feed) increases the need for larger food.
          const isCarnMat = Boolean(d.isMatriarch);
          const matProfile = isCarnMat ? getCarnivoreMatriarchHuntProfile(state, d) : null;
          let bestCarnScore = -999999;
          let selectedQuarry: { type: 'prey' | 'critter' | 'dino'; id: string; name?: string; target: any; isNearbyMeat: boolean } | null = null;

          // 1. Paleobiological Scavenging & Carcass Kleptoparasitism:
          const isApexScavenger = d.subspecies === 'Trex' || (d.mass || 1000) >= 3500;
          const carcassDetectRange = isApexScavenger ? 28.0 : 18.0;
          for (const p of state.prey) {
            if (p.calories <= 0) continue;
            const isBile = p.isBile || p.corpseType === 'bile';
            if (isBile) continue; // Leave bile for babies
            const isMeat = !p.foodCategory || p.foodCategory === 'meat';
            if (!isMeat) continue; // Carnivores only eat meat, not bark or plant drops

            // Carnivores strictly eat fresh meat; only critters eat rotten meat
            const isRotten = Boolean(p.isRotten || p.isSpoiled || (p.decayTicks && p.decayTicks >= 10800));
            if (isRotten) continue;

            const isHQ = Boolean(p.isHighQuality || (p.quality && p.quality > 1.15));
            // Above hunger threshold: only target high quality food sources!
            if (!isBelowHungerThreshold && !isHQ) continue;

            const dist = Math.hypot(p.x - d.x, p.y - d.y);
            if (dist <= carcassDetectRange) {
               const apexScavengeBonus = isApexScavenger ? 18 : 0;
               const score = (isHQ ? 65 : 26) + apexScavengeBonus - dist;
               if (score > bestCarnScore) {
                  bestCarnScore = score;
                  nearestFood = dist;
                  bearToFood = Math.atan2(p.y - d.y, p.x - d.x) - (d.heading || 0);
                  selectedQuarry = { type: 'prey', id: p.id, name: p.dinoName || 'Carcass', target: p, isNearbyMeat: true };
                  if (isHQ) foundHighQualityFood = true;
               }
               // Apex Kleptoparasitism: intimidate smaller injured carnivores feeding on this carcass
               if (isApexScavenger && dist <= 7.5) {
                 for (const rival of state.dinos) {
                   if (
                     rival.id !== d.id &&
                     !areDinosInSameGroup(d, rival) &&
                     rival.species === 'carnivore' &&
                     !isDinoPlayerControlled(rival, serverNow) &&
                     (rival.mass || 800) < (d.mass || 4000) * 0.55 &&
                     Math.hypot(rival.x - p.x, rival.y - p.y) < 5.0
                   ) {
                     rival.fearTimer = Math.max(rival.fearTimer || 0, 150);
                     rival.isEatingUntilFull = false;
                   }
                 }
               }
            }
          }
          
          // 2. Hunting Local Wild Animals (Chicken, Duck, Pig, Sheep, Cow):
          // Top hunting priority for Carnivore Matriarchs in the 50%-90% hunger band so they survive without conflict!
          if (isBelowHungerThreshold) {
            for (const c of state.critters) {
              if (c.health <= 0) continue;
              const dist = Math.hypot(c.x - d.x, c.y - d.y);
              if (dist < 44) {
                const cCal = c.calories || getWildAnimalProfile(c.type).calories;
                const matAnimalBoost = isCarnMat
                  ? (matProfile?.inAnimalHuntingBand ? 30 : 12 + cCal * 0.35)
                  : cCal * 0.2;
                const score = 34 + matAnimalBoost - dist;
                if (score > bestCarnScore) {
                   bestCarnScore = score;
                   nearestFood = dist;
                   bearToFood = Math.atan2(c.y - d.y, c.x - d.x) - (d.heading || 0);
                   selectedQuarry = { type: 'critter', id: c.id, name: c.type, target: c, isNearbyMeat: false };
                }
              }
            }
          }

          // 3. Hunting Live Prey: Living Herbivore Dinosaurs (yield high quality fresh meat!)
          // Carnivore Matriarchs ONLY consider hunting herbivore dinosaurs when hunger is below 50% (or scaled by mouths to feed),
          // and even then avoid dangerous full-grown herbivores when alone or injured.
          if (d.packHuntTargetId) {
            const currentPackTarget = state.dinos.find(o => o.id === d.packHuntTargetId && o.health > 0);
            if (currentPackTarget && (currentPackTarget.mudCoatTimer || 0) > 0) {
              const distToMasked = Math.hypot(currentPackTarget.x - d.x, currentPackTarget.y - d.y);
              if (distToMasked > 1.8 && !isPointInVisionCone(currentPackTarget.x, currentPackTarget.y, cone)) {
                d.packHuntTargetId = undefined;
                d.isPackHunting = false;
              }
            }
          }
          const packHuntTarget = d.packHuntTargetId ? state.dinos.find(o => o.id === d.packHuntTargetId && o.health > 0) : null;
          const myMass = d.mass || 1000;
          const canHuntDinosNow = !isCarnMat ? (isBelowHungerThreshold || !foundHighQualityFood) : Boolean(matProfile?.needsLargerFood);
          if (canHuntDinosNow) {
            for (const other of state.dinos) {
                if (other.species === 'herbivore' && other.health > 0) {
                    const dist = Math.hypot(other.x - d.x, other.y - d.y);
                    // Zero-scent Mud Masking protection: cannot detect or track by scent!
                    if ((other.mudCoatTimer || 0) > 0 && dist > 1.8 && !isPointInVisionCone(other.x, other.y, cone)) {
                      continue;
                    }
                    // Crouch & Grass Ambush Stealth protection: crouching in grass lowers detection range to almost melee range (2.35 tiles)!
                    const otherStealth = getDinoStealthAndGrassState(state, other);
                    if ((otherStealth.isCrouching || otherStealth.inGrassCover) && dist > otherStealth.maxAiSpotDistTiles) {
                      continue;
                    }
                    const otherMass = other.mass || 1000;
                    const isJuvenilePrey = other.tier === 'juvenile' || other.tier === 'hatchling';

                    // SIZE DIFFERENCE & MATRIARCH SURVIVAL RESPECT:
                    const packMatesHunting = state.dinos.filter(p => p.packId === d.packId && (p.role === 'hunter' || p.isPackHunting));
                    const combinedPackMass = packMatesHunting.reduce((sum, p) => sum + (p.mass || 1000), 0);
                    const isHugePrey = otherMass > myMass * (isCarnMat ? 0.95 : 1.35);
                    if (isHugePrey && !isJuvenilePrey && combinedPackMass < otherMass * (isCarnMat ? 1.15 : 0.72)) {
                      continue; // Matriarch / solitary predator avoids dangerous conflict
                    }
                    if (isCarnMat && d.health < (d.maxHealth || 100) * 0.6 && !isJuvenilePrey) {
                      continue; // Injured Matriarch avoids conflict with adult dinosaurs
                    }
                    if (dist < 45) {
                        let score = 24 - dist;
                        if (isJuvenilePrey) {
                          score = 38 - dist; // Easy vulnerable prey
                        } else if (packHuntTarget && packHuntTarget.id === other.id) {
                          score = 44 - dist; // Pack coordinated focus
                        } else if (d.tier === 'adult' || d.tier === 'elder' || d.tier === 'sub-adult') {
                          score = 28 - dist;
                          if (dist < 22) {
                            d.packHuntTargetId = other.id;
                            d.isPackHunting = true;
                          }
                        }

                        if (score > bestCarnScore) {
                           bestCarnScore = score;
                           nearestFood = dist;
                           if (d.isPackHunting && !isJuvenilePrey) {
                             const packMates = state.dinos.filter(p => p.packId === d.packId && p.isPackHunting);
                             const myIdx = Math.max(0, packMates.findIndex(p => p.id === d.id));
                             const flankAngle = (myIdx * (Math.PI * 2 / Math.max(1, packMates.length)));
                             const targetX = other.x + Math.cos(flankAngle) * Math.max(1.8, (other.size || 1) * 1.3);
                             const targetY = other.y + Math.sin(flankAngle) * Math.max(1.8, (other.size || 1) * 1.3);
                             bearToFood = Math.atan2(targetY - d.y, targetX - d.x) - (d.heading || 0);
                           } else {
                             bearToFood = Math.atan2(other.y - d.y, other.x - d.x) - (d.heading || 0);
                           }
                           selectedQuarry = { type: 'dino', id: other.id, name: other.name, target: other, isNearbyMeat: false };
                        }
                    }
                }
            }
          }

          // 4. Distant carcasses (> 18 tiles): only taken if below hunger threshold and no closer quarry
          if (isBelowHungerThreshold && !selectedQuarry) {
            for (const p of state.prey) {
              if (p.calories <= 0 || p.isBile || p.isRotten) continue;
              const isMeat = !p.foodCategory || p.foodCategory === 'meat';
              if (!isMeat) continue;
              const dist = Math.hypot(p.x - d.x, p.y - d.y);
              const score = 12 - dist;
              if (score > bestCarnScore) {
                 bestCarnScore = score;
                 nearestFood = dist;
                 bearToFood = Math.atan2(p.y - d.y, p.x - d.x) - (d.heading || 0);
                 selectedQuarry = { type: 'prey', id: p.id, name: p.dinoName || 'Distant Carcass', target: p, isNearbyMeat: false };
              }
            }
          }

          d.activeHuntTarget = selectedQuarry ? { type: selectedQuarry.type, id: selectedQuarry.id, name: selectedQuarry.name, target: selectedQuarry.target } : undefined;
          if (selectedQuarry) {
            d.targetFood = { id: selectedQuarry.id, x: selectedQuarry.target.x, y: selectedQuarry.target.y, type: selectedQuarry.type };
          }
       }
    } else if (d.species === 'piscivore') {
       const isMonsoon = state.weather === 'RAIN' || state.weather === 'STORM';
       const isSpino = d.subspecies === 'Spinosaurus';
       let bestPiscScore = -999999;
       // Check fresh caught fish (and meat carcasses if Spinosaurus) first
       for (const p of state.prey) {
         const isMeat = !p.foodCategory || p.foodCategory === 'meat';
         const canEatPrey = p.foodCategory === 'fish' || (isSpino && isMeat);
         if (p.calories > 0 && canEatPrey && !p.isRotten) {
           const isHQ = Boolean(p.isHighQuality || (p.quality && p.quality > 1.6));
           if (!isBelowHungerThreshold && !isHQ) continue;
           const dist = Math.hypot(p.x - d.x, p.y - d.y);
           const score = (isHQ ? 60 : 28) - dist;
           if (score > bestPiscScore) {
             bestPiscScore = score;
             nearestFood = dist;
             bearToFood = Math.atan2(p.y - d.y, p.x - d.x) - (d.heading || 0);
             if (isHQ) foundHighQualityFood = true;
           }
         }
       }
       // Piscivores seek real swimming fish in the crater lakes, prioritizing high quality ⭐ fish
       if (state.fishes && state.fishes.length > 0) {
         for (const fish of state.fishes) {
           if (d.subspecies === 'Plesiosaurus' && !isMonsoon) {
             const fishTile = state.grid[Math.floor(fish.x)]?.[Math.floor(fish.y)]?.type;
             if (fishTile !== 'WATER' && fishTile !== 'PUDDLE' && fishTile !== 'NEST') continue;
             if (d.homeNest && Math.hypot(fish.x - d.homeNest.x, fish.y - d.homeNest.y) > 7.5) continue;
           }
           const dist = Math.hypot(fish.x - d.x, fish.y - d.y);
           const isHQ = Boolean(fish.isHighQuality || (fish.quality && fish.quality > 1.15));
           if (!isBelowHungerThreshold && !isHQ) continue;
           const score = (isHQ ? 55 : 10) - dist;
           if (score > bestPiscScore) {
             bestPiscScore = score;
             nearestFood = dist;
             bearToFood = Math.atan2(fish.y - d.y, fish.x - d.x) - (d.heading || 0);
             if (isHQ) foundHighQualityFood = true;
           }
         }
       }
       // Fallback to lake center for fishing ONLY if below hunger threshold
       if (isBelowHungerThreshold && bestPiscScore < -900000) {
         for (const wp of state.waterPools) {
           if (d.subspecies === 'Plesiosaurus' && !isMonsoon && d.homeNest) {
             if (Math.hypot(wp.x - d.homeNest.x, wp.y - d.homeNest.y) > 6.5) continue;
           }
           const dist = Math.hypot(wp.x - d.x, wp.y - d.y);
           if (dist < nearestFood) {
             nearestFood = dist;
             bearToFood = Math.atan2(wp.y - d.y, wp.x - d.x) - (d.heading || 0);
           }
         }
       }
    } else {
       // Herbivores strictly target High Quality ⭐ vegetation above hunger threshold, and any edible vegetation once at/below hunger threshold
       let bestHerbScore = -999999;
       const maxForageScanDist = 20;
       const nearbyForageTrees = PhysicsEngine.getTreesNear(state.trees, d.x, d.y, 2);

       for (let ti = 0; ti < nearbyForageTrees.length; ti++) {
         const t = nearbyForageTrees[ti];
         if ((t.calories ?? 0) <= 0) continue;
         const dx = t.x - d.x;
         if (dx > maxForageScanDist || dx < -maxForageScanDist) continue;
         const dy = t.y - d.y;
         if (dy > maxForageScanDist || dy < -maxForageScanDist) continue;
         const tt = t.type;
         const isHQ = Boolean(t.isHighQuality || (t.quality && t.quality > 1.15) || tt === 'melon_patch' || tt === 'berry_bush');
         if (!isBelowHungerThreshold && !isHQ) continue;
         const isEdible =
           tt === 'melon_patch' ||
           tt === 'berry_bush' ||
           tt === 'sapling' ||
           tt === 'broadleaf' ||
           tt === 'fern' ||
           tt === 'bush' ||
           tt === 'clover' ||
           tt === 'mushroom' ||
           tt === 'grass' ||
           tt === 'flower' ||
           tt === 'seed_debris' ||
           tt === 'moss_patch' ||
           tt === 'fallen_tree' ||
           tt === 'hollow_log';
         if (isEdible) {
           const dist = Math.hypot(dx, dy);
           const { affinity } = getHerbivoreDietPreference(d.subspecies, tt);
           const calBonus = tt === 'melon_patch' ? 18 : (tt === 'berry_bush' ? 14 : (tt === 'mushroom' ? 12 : 6));
           const score = (isHQ ? 60 : 12) * affinity + calBonus - (dist * 1.2);
           if (score > bestHerbScore) {
             bestHerbScore = score;
             nearestFood = dist;
             bearToFood = Math.atan2(dy, dx) - (d.heading || 0);
             d.targetFood = { id: t.id, x: t.x, y: t.y, type: tt };
             if (isHQ) foundHighQualityFood = true;
           }
         }
       }
    }
    
    const directive = packDirectives.get(d.packId) || MacroDirective.FORAGE_SCATTER;
    
    // Raycasting for terrain obstacles (Left, Center, Right) & 15-Input Neural Forward Pass:
    // Uses 10 Hz Worker Thread results (_workerRayDistances / _workerBrainOutputs) when available,
    // or caches inline computations at 10 Hz (every 6 ticks) so 60 Hz physics never stalls on AI raycasts.
    (d as any)._lastDistToMat = distToMat;
    (d as any)._lastBearToMat = bearToMat;
    (d as any)._lastNearestThreat = nearestThreat;
    (d as any)._lastBearToThreat = bearToThreat;
    (d as any)._lastNearestFood = nearestFood;
    (d as any)._lastBearToFood = bearToFood;
    (d as any)._lastDirective = directive;

    const curTicks = state.ticks || 0;
    const workerUpdatedTick = Number((d as any)._workerAiTick || -999);
    const hasFreshWorkerAi =
      curTicks - workerUpdatedTick <= 18 &&
      Array.isArray((d as any)._workerRayDistances) &&
      Array.isArray((d as any)._workerBrainOutputs);
    const cachedInlineTick = Number((d as any)._cachedInlineAiTick || -999);
    const hasFreshInlineCache =
      curTicks - cachedInlineTick < 6 &&
      Array.isArray((d as any)._cachedRayDistances) &&
      Array.isArray((d as any)._cachedBrainOutputs);

    const rayDistances: number[] = [10, 10, 10];
    let outputs: number[] = [0, 0.5, 0, 0];

    if (isActivelyPlayerControlled) {
      // Player-controlled pawns never need AI raycasts or neural network passes
      outputs = [0, 0, 0, 0];
    } else if (hasFreshWorkerAi) {
      const wr = (d as any)._workerRayDistances;
      rayDistances[0] = wr[0] ?? 10;
      rayDistances[1] = wr[1] ?? 10;
      rayDistances[2] = wr[2] ?? 10;
      outputs = (d as any)._workerBrainOutputs;
    } else if (hasFreshInlineCache) {
      const cr = (d as any)._cachedRayDistances;
      rayDistances[0] = cr[0] ?? 10;
      rayDistances[1] = cr[1] ?? 10;
      rayDistances[2] = cr[2] ?? 10;
      outputs = (d as any)._cachedBrainOutputs;
    } else {
      const myVisionConeForRays = getCharacterVisionCone(d, state, false);
      const rayAngles = [-Math.PI / 4, 0, Math.PI / 4];

      for (let r = 0; r < 3; r++) {
        const angle = (d.heading || 0) + rayAngles[r];
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        for (let step = 1; step <= 10; step++) {
          const rx = d.x + dx * step;
          const ry = d.y + dy * step;
          if (Number.isNaN(rx) || Number.isNaN(ry) || rx < 0 || rx >= GRID_SIZE || ry < 0 || ry >= GRID_SIZE) {
            rayDistances[r] = step;
            break;
          }
          const tile = state.grid[Math.floor(rx)][Math.floor(ry)];
          const isLandDino = (d.species === 'carnivore' || d.species === 'herbivore') && d.subspecies !== 'Spinosaurus';
          const isLakeTile = isLandDino && tile.type === 'WATER';
          const isPlesiosaur = d.subspecies === 'Plesiosaurus';
          const isLandTileForPlesio = isPlesiosaur && (tile.type !== 'WATER' && tile.type !== 'PUDDLE' && tile.type !== 'NEST');
          const isOuterRimRock =
            tile.type === 'ROCK' &&
            (Boolean(tile.isSpire) || Math.hypot(rx - GRID_SIZE * 0.5, ry - GRID_SIZE * 0.5) >= GRID_SIZE * 0.5 - 4.0);
          if (isOuterRimRock || tile.isSpire || isLakeTile || isLandTileForPlesio) {
            rayDistances[r] = step;
            break;
          }
          let hitDino = false;
          const canSelfCollideDino = d.tier === 'sub-adult' || d.tier === 'adult' || d.tier === 'elder' || d.tier === 'ancient';
          if (canSelfCollideDino) {
            for (const other of state.dinos) {
              const canOtherCollideDino = other.tier === 'sub-adult' || other.tier === 'adult' || other.tier === 'elder' || other.tier === 'ancient';
              if (
                other.id !== d.id &&
                other.health > 0 &&
                !areDinosInSameGroup(d, other) &&
                canOtherCollideDino &&
                isPointInVisionCone(other.x, other.y, myVisionConeForRays) &&
                Math.hypot(other.x - rx, other.y - ry) < (other.size || 1) * 0.42
              ) {
                hitDino = true;
                break;
              }
            }
          }
          if (hitDino) {
            rayDistances[r] = step;
            break;
          }
        }
      }

      const isNightOrDuskNow = state.timeOfDay >= 18 || state.timeOfDay < 6;
      const isNocturnalHunter = d.subspecies === 'Velociraptor' || d.subspecies === 'Dilophosaurus';
      const effectiveSenseRange = Math.max(sightRadius, smellRadius) * (isNightOrDuskNow && isNocturnalHunter ? 1.2 : 1.0);
      if (nearestThreat > effectiveSenseRange) {
        nearestThreat = 30;
      }
      if (nearestFood > effectiveSenseRange) {
        nearestFood = 30;
      }

      const inputs = [
        (d.hunger / 50) - 1.0,
        (d.thirst / 50) - 1.0,
        (d.health / (d.maxHealth / 2)) - 1.0,
        (d.health / d.maxHealth),
        Math.min(distToMat / 50, 1.0) * 2 - 1.0,
        Math.cos(bearToMat),
        Math.min(nearestThreat / 30, 1.0) * 2 - 1.0,
        Math.cos(bearToThreat),
        Math.min(nearestFood / 30, 1.0) * 2 - 1.0,
        Math.cos(bearToFood),
        (directive / 3) * 2 - 1.0,
        -1.0,
        (rayDistances[0] / 10) * 2 - 1.0,
        (rayDistances[1] / 10) * 2 - 1.0,
        (rayDistances[2] / 10) * 2 - 1.0,
      ];

      outputs = brain.feedForward(inputs);
      (d as any)._cachedInlineAiTick = curTicks;
      (d as any)._cachedRayDistances = [...rayDistances];
      (d as any)._cachedBrainOutputs = [...outputs];
    }

    const targetYawRate = outputs[0];
    const targetThrottle = outputs[1]; // Throttle maps from [-1, 1] but physics clamps >0
    const actionActivation = outputs[2];
    const stanceTension = outputs[3];
    
    // Process Actions
    const isPlayerControlled = isDinoPlayerControlled(d, serverNow);
    const workerAvoidYaw = hasFreshWorkerAi && typeof (d as any)._workerAvoidYaw === 'number' ? (d as any)._workerAvoidYaw : 0;
    const workerUnstuckYaw = hasFreshWorkerAi && (d as any)._workerIsStuck ? ((d as any)._workerUnstuckYaw || 0.95) : 0;
    let finalYawRate = isPlayerControlled
      ? 0
      : Math.max(-1.25, Math.min(1.25, targetYawRate + workerAvoidYaw * 0.85 + workerUnstuckYaw));
    let finalThrottle = isPlayerControlled
      ? 0
      : (hasFreshWorkerAi && (d as any)._workerIsStuck ? Math.max(0.65, targetThrottle) : targetThrottle);
    // Strict AI Cutoff: AI is ONLY active when the player is not currently live controlling or was disconnected
    let behaviorOverridden = isPlayerControlled;
    // Always reset AI defensive rotation lock & crouch state at the start of each AI tick so they never leak across behaviors
    if (!isPlayerControlled) {
        if (d.isRotationLocked) {
            d.isRotationLocked = false;
            d.lockedHeadingRad = undefined;
            d.moveAngleRad = undefined;
        }
        d.isCrouchWalking = false;
        d.isLowerCoG = false;
    }

    // --- Regenerative Sleep & Health Processing ---
    // If dinosaur is sleeping or napping, halt all movement and process restorative sleep
    if (!isPlayerControlled && (d.isNapping || d.state === "sleeping")) {
        d.state = "sleeping";
        finalThrottle = 0;
        finalYawRate = 0;
        d.vx = 0;
        d.vy = 0;
        d.angularVelocity = 0;
        behaviorOverridden = true;

        if (d.sleepTimer !== undefined && d.sleepTimer > 0) {
            d.sleepTimer--;
        }

        const maxHp = d.maxHealth || 100;
        const maxStm = d.maxStamina || 100;
        const hasAnyTrauma = Boolean(
          d.anatomicalDamage &&
            (d.anatomicalDamage.limbFractured ||
              d.anatomicalDamage.organHemorrhage ||
              d.anatomicalDamage.tailLacerated ||
              d.anatomicalDamage.structuralBroken ||
              d.anatomicalDamage.headConcussed ||
              (d.anatomicalDamage.limbIntegrity ?? 100) < 99.5)
        );
        if (
          d.health >= maxHp * 0.90 &&
          (d.stamina ?? maxStm) >= maxStm * 0.90 &&
          !hasAnyTrauma &&
          (d.bleedStacks || 0) <= 0
        ) {
            d.isNapping = false;
            d.state = "idle";
            d.sleepTimer = 0;
            setThought(d, "90%+ healed and refreshed after restorative sleep.");
        } else if (!d.isNapping && d.sleepTimer !== undefined && d.sleepTimer <= 0) {
            d.state = "idle";
            setThought(d, "Woke up from restorative sleep.");
        } else if (d.isNapping) {
            setThought(d, `Napping until recovered (${Math.round(d.health)}/${Math.round(maxHp)} HP). Resting peacefully.`, true);
        }
    }

    // --- Survival Instinct Priority System (Thirst -> Hunger -> Other Tasks) ---
    // Calculate nearest water shoreline distance & bearing across the center lake and all smaller water sources
    const visionRange = (d.role === 'scout') ? 60 : 30;
    let nearestWaterDist = 999;
    let bearToWater = 0;
    for (const pool of state.waterPools) {
       const centerDist = Math.hypot(pool.x - d.x, pool.y - d.y);
       const poolRad = Math.max(0.8, (pool.radius || 1.8) - 0.35);
       const edgeDist = Math.max(0.15, centerDist - poolRad);
       if (edgeDist < nearestWaterDist) {
           nearestWaterDist = edgeDist;
           bearToWater = normalizeAngle(Math.atan2(pool.y - d.y, pool.x - d.x) - (d.heading || 0));
       }
    }
    const dTileX = Math.floor(d.x);
    const dTileY = Math.floor(d.y);
    for (let wx = -2; wx <= 2; wx++) {
      for (let wy = -2; wy <= 2; wy++) {
        const wTile = state.grid?.[dTileX + wx]?.[dTileY + wy];
        if (
          wTile &&
          (wTile.type === 'WATER' ||
            wTile.type === 'PUDDLE' ||
            (typeof wTile.z === 'number' && wTile.z <= -0.21))
        ) {
          const tileEdgeDist = Math.max(0.15, Math.hypot(dTileX + wx + 0.5 - d.x, dTileY + wy + 0.5 - d.y) - 0.55);
          if (tileEdgeDist < nearestWaterDist) {
            nearestWaterDist = tileEdgeDist;
            bearToWater = normalizeAngle(Math.atan2(dTileY + wy + 0.5 - d.y, dTileX + wx + 0.5 - d.x) - (d.heading || 0));
          }
        }
      }
    }

    // Survival is instinct: If thirst or hunger is below threshold, prioritize them over joining hunts or anything else!
    if (!behaviorOverridden) {
        const survival = processDinoSurvival(d, state, callbacks, nearestWaterDist, bearToWater, nearestFood, bearToFood);
        if (survival.handled) {
            finalThrottle = survival.throttle;
            finalYawRate = survival.yaw;
            behaviorOverridden = true;
        }
    }

    // --- Matriarch Bile Regurgitation & Priority Provisioning for Young ---
    if (d.bileCooldown && d.bileCooldown > 0) d.bileCooldown--;
    if (d.isMatriarch && (!d.bileCooldown || d.bileCooldown <= 0) && d.hunger >= 35 && !d.carriedCorpse && !behaviorOverridden) {
        const packYoung = state.dinos.filter(o => o.packId === d.packId && (o.tier === 'juvenile' || o.tier === 'hatchling') && o.health > 0);
        if (packYoung.length > 0) {
            const hungryYoungNearby = packYoung.some(y => (y.hunger < 75 || y.thirst < 75) && Math.hypot(y.x - d.x, y.y - d.y) < 14);
            const nearNest = d.homeNest && Math.hypot(d.homeNest.x - d.x, d.homeNest.y - d.y) < 6.5;
            if (hungryYoungNearby || nearNest) {
                d.bileCooldown = 450 + Math.floor(Math.random() * 200);
                const bileCalories = Math.min(30, Math.max(15, Math.floor(d.hunger * 0.35)));
                d.hunger = Math.max(10, d.hunger - bileCalories);

                const nearNestCenter = d.homeNest && Math.hypot(d.homeNest.x - d.x, d.homeNest.y - d.y) < 3.5;
                const bx = nearNestCenter ? d.homeNest!.x + (Math.random() - 0.5) * 0.25 : d.x + Math.cos(d.heading || 0) * 0.7;
                const by = nearNestCenter ? d.homeNest!.y + (Math.random() - 0.5) * 0.25 : d.y + Math.sin(d.heading || 0) * 0.7;

                if (d.species === 'herbivore') {
                    const preferredFlora: Tree['type'] =
                        d.subspecies === 'Stegosaurus' || d.subspecies === 'Ankylosaurus'
                            ? 'fern'
                            : d.subspecies === 'Parasaurolophus' || d.subspecies === 'Oviraptor'
                            ? 'berry_bush'
                            : 'melon_patch';
                    const existingNestVeg = (state.trees || []).find(
                        (tr) =>
                            !tr.isBroken &&
                            !tr.isSpoiled &&
                            tr.isHighQuality &&
                            (tr.calories || 0) > 5 &&
                            Math.hypot(tr.x - bx, tr.y - by) <= 1.25
                    );
                    if (existingNestVeg) {
                        existingNestVeg.calories = Math.min(75, (existingNestVeg.calories || 0) + bileCalories);
                        existingNestVeg.maxCalories = Math.max(existingNestVeg.maxCalories || 0, existingNestVeg.calories);
                        existingNestVeg.eatenCooldownUntil = getServerNow(state) + 2500;
                    } else {
                        state.trees.push({
                            id: 'nest_veg_' + Math.random().toString(36).substring(2, 9),
                            x: bx,
                            y: by,
                            type: preferredFlora,
                            size: 0.92,
                            calories: bileCalories,
                            maxCalories: bileCalories,
                            growthStage: 2,
                            isHighQuality: true,
                            quality: 2,
                            eatenCooldownUntil: getServerNow(state) + 2500,
                        });
                    }
                    callbacks.playSound("eat_soft", d.x, d.y);
                    setThought(d, "Provisioned fresh foliage for the young at the nest; now prioritizing foraging to bring back more plants!");
                } else {
                    const isPisc = d.species === 'piscivore';
                    state.prey.push({
                        id: "bile_" + Math.random().toString(36).substring(2, 9),
                        x: bx,
                        y: by,
                        calories: bileCalories,
                        maxCalories: bileCalories,
                        health: 0,
                        state: 'idle',
                        corpseType: isPisc ? 'fish' : 'bile',
                        foodCategory: isPisc ? 'fish' : 'meat',
                        isBile: !isPisc,
                        quality: 2,
                        isHighQuality: true,
                        subspecies: d.subspecies,
                        dinoName: isPisc ? `Fresh Fish (${d.name})` : `Regurgitated Meat (${d.name})`,
                        tier: 'hatchling',
                        size: 0.6,
                        heading: d.heading || 0,
                        decayTicks: 0
                    });
                    callbacks.playSound("eat_soft", d.x, d.y);
                    setThought(d, "Provisioned food for the young; now prioritizing hunting to bring back a kill!");
                }

                // "Then the matriarch should prioritize hunting food and returning with a kill for when the juvenile grows to sub adult."
                d.postDefenseHunt = 850;
            }
        }
    }

    // --- Character Carried Food Source Drop & Feast Override ---
    // Supports all diets: carnivore meat carcasses, herbivore foliage bundles, and piscivore fish!
    if (d.carriedCorpse && !behaviorOverridden) {
        const ht = d.hungerThreshold || 60;
        const cat = d.carriedCorpse.foodCategory || (d.species === 'herbivore' ? 'vegetation' : d.species === 'piscivore' ? 'fish' : 'meat');
        const matchesDiet =
            (d.species === 'herbivore' && cat === 'vegetation') ||
            (d.species === 'carnivore' && cat === 'meat') ||
            (d.species === 'piscivore' && (cat === 'fish' || cat === 'meat'));

        if (d.hunger <= ht && matchesDiet) {
            const missingHunger = Math.max(1, Math.ceil(100 - d.hunger));
            const calEaten = Math.min(d.carriedCorpse.calories, 32, missingHunger);
            const remCal = Math.max(0, Math.round(d.carriedCorpse.calories - calEaten));
            if (d.carriedCorpse.hasSpiritPressure || d.carriedCorpse.hasSpiritPower) {
                const sAmt = d.carriedCorpse.spiritValue || 28;
                d.carriedCorpse.hasSpiritPressure = false;
                d.carriedCorpse.hasSpiritPower = false;
                addGroupSpirit(state, d, sAmt, cat === 'meat' ? 'Ancient Spirit Pressure' : 'Spirit Power', (x, y, text, color) => {
                    if (!state.combatTexts) state.combatTexts = [];
                    state.combatTexts.push({ id: generateId(), targetDinoId: d.id, x, y, text, color, timer: 80, maxTimer: 80, vy: 0.7, offsetY: 0, isCrit: true });
                });
            }
            d.hunger = Math.min(100, d.hunger + calEaten);
            triggerExplosiveDigestionGrowth(d, state, callbacks, calEaten, d.carriedCorpse.quality || 1.35);

            // If AI has a homeNest and there is still food remaining, keep carrying the remainder to the nest instead of dropping it in the wild/lake!
            if (remCal > 4 && !isPlayerControlled && d.homeNest && Math.hypot(d.homeNest.x - d.x, d.homeNest.y - d.y) > 2.0) {
                d.carriedCorpse.calories = remCal;
                setThought(d, `Took a bite (+${Math.round(calEaten)} cal) and continuing to carry ${d.carriedCorpse.dinoName || 'food'} (${remCal} cal) back to the nest!`, true);
            } else {
                const isAtNestDrop = Boolean(d.homeNest && Math.hypot(d.homeNest.x - d.x, d.homeNest.y - d.y) <= 2.4);
                const nestRimPos =
                    isAtNestDrop && d.homeNest
                        ? computeNestOuterRimFoodDropPosition(state, d.homeNest.x, d.homeNest.y, d.x, d.y)
                        : null;
                const dropX = nestRimPos ? nestRimPos.x : d.x + Math.cos(d.heading || 0) * 0.65;
                const dropY = nestRimPos ? nestRimPos.y : d.y + Math.sin(d.heading || 0) * 0.65;
                if (remCal > 4) {
                    if (cat === 'vegetation') {
                        state.trees.push({
                            id: d.carriedCorpse.id || generateId(),
                            x: dropX,
                            y: dropY,
                            type: (d.carriedCorpse.floraType as any) || 'berry_bush',
                            size: 0.9,
                            calories: remCal,
                            maxCalories: d.carriedCorpse.maxCalories || remCal,
                            growthStage: 2,
                            isHighQuality: true,
                            quality: d.carriedCorpse.quality || 1.4,
                            eatenCooldownUntil: getServerNow(state) + 2500,
                            deliveredToNest: Boolean(isAtNestDrop || d.carriedCorpse.deliveredToNest),
                        });
                    } else {
                        state.prey.push({
                            id: d.carriedCorpse.id || generateId(),
                            x: dropX,
                            y: dropY,
                            calories: remCal,
                            maxCalories: d.carriedCorpse.maxCalories || remCal,
                            health: 0,
                            state: 'idle' as const,
                            corpseType: (cat === 'fish' ? 'fish' : d.carriedCorpse.species || 'carnivore') as any,
                            foodCategory: cat === 'fish' ? 'fish' : 'meat',
                            subspecies: d.carriedCorpse.subspecies,
                            dinoName: d.carriedCorpse.dinoName || (cat === 'fish' ? 'Fresh Caught Fish' : 'Carcass'),
                            tier: d.carriedCorpse.tier,
                            size: d.carriedCorpse.size || (cat === 'fish' ? 0.72 : 0.85),
                            heading: d.heading || 0,
                            decayTicks: 0,
                            deliveredToNest: Boolean(isAtNestDrop || d.carriedCorpse.deliveredToNest),
                        });
                    }
                }
                d.carriedCorpse = undefined;
                d.state = "eating";
                d.actionTimer = 45;
                setThought(d, `Hunger threshold reached while carrying food. Consumed ${Math.round(calEaten)} cal!`, true);
                behaviorOverridden = true;
            }
        }
    }

    // --- Universal Nest Delivery for ANY AI Character Carrying Diet-Appropriate Food (including Plesiosaur & Pterodactyl carrying fish) ---
    if (!isPlayerControlled && d.carriedCorpse && d.homeNest && !behaviorOverridden) {
        const distToNest = Math.hypot(d.homeNest.x - d.x, d.homeNest.y - d.y);
        if (distToNest <= 2.3) {
            const cat = d.carriedCorpse.foodCategory || (d.species === 'herbivore' ? 'vegetation' : d.species === 'piscivore' ? 'fish' : 'meat');
            // Place delivered nest food just beyond the outer rim of the nest so food sources never stack overtop of the nest
            const rimDrop = computeNestOuterRimFoodDropPosition(state, d.homeNest.x, d.homeNest.y, d.x, d.y);
            const dropX = rimDrop.x;
            const dropY = rimDrop.y;
            if (cat === 'vegetation') {
                const existingVeg = (state.trees || []).find(
                    (tr) =>
                        !tr.isSpoiled &&
                        tr.isHighQuality &&
                        (tr.calories || 0) > 5 &&
                        (tr.calories || 0) < 90 &&
                        Math.hypot(tr.x - d.homeNest!.x, tr.y - d.homeNest!.y) >= 1.0 &&
                        Math.hypot(tr.x - d.homeNest!.x, tr.y - d.homeNest!.y) <= 2.2
                );
                if (existingVeg) {
                    existingVeg.calories = Math.min(120, (existingVeg.calories || 0) + (d.carriedCorpse.calories || 25));
                    existingVeg.maxCalories = Math.max(existingVeg.maxCalories || 0, existingVeg.calories);
                    existingVeg.eatenCooldownUntil = getServerNow(state) + 2500;
                    existingVeg.deliveredToNest = true;
                } else {
                    state.trees.push({
                        id: d.carriedCorpse.id || generateId(),
                        x: dropX,
                        y: dropY,
                        type: (d.carriedCorpse.floraType as any) || 'berry_bush',
                        size: 0.95,
                        calories: d.carriedCorpse.calories,
                        maxCalories: d.carriedCorpse.maxCalories,
                        growthStage: 2,
                        isHighQuality: true,
                        quality: d.carriedCorpse.quality || 1.5,
                        eatenCooldownUntil: getServerNow(state) + 2500,
                        deliveredToNest: true,
                    });
                }
            } else {
                const targetFoodCat = cat === 'fish' ? 'fish' : 'meat';
                const existingPrey = (state.prey || []).find(
                    (p) =>
                        !p.isRotten &&
                        !p.isSpoiled &&
                        (p.calories || 0) > 5 &&
                        (p.calories || 0) < 180 &&
                        (p.decayTicks || 0) < 9600 &&
                        (p.foodCategory || 'meat') === targetFoodCat &&
                        Math.hypot(p.x - d.homeNest!.x, p.y - d.homeNest!.y) >= 1.0 &&
                        Math.hypot(p.x - d.homeNest!.x, p.y - d.homeNest!.y) <= 2.2
                );
                if (existingPrey) {
                    existingPrey.calories = Math.min(320, (existingPrey.calories || 0) + (d.carriedCorpse.calories || 60));
                    existingPrey.maxCalories = Math.max(existingPrey.maxCalories || 0, existingPrey.calories);
                    existingPrey.decayTicks = 0;
                    existingPrey.deliveredToNest = true;
                } else {
                    state.prey.push({
                        id: d.carriedCorpse.id || generateId(),
                        x: dropX,
                        y: dropY,
                        calories: d.carriedCorpse.calories,
                        maxCalories: d.carriedCorpse.maxCalories,
                        health: 0,
                        state: 'idle',
                        corpseType: cat === 'fish' ? 'fish' : 'carnivore',
                        foodCategory: targetFoodCat,
                        subspecies: d.carriedCorpse.subspecies,
                        dinoName: d.carriedCorpse.dinoName || (cat === 'fish' ? 'Fresh Caught Fish' : 'Carcass'),
                        tier: d.carriedCorpse.tier,
                        size: d.carriedCorpse.size || (cat === 'fish' ? 0.72 : 0.9),
                        heading: d.heading || 0,
                        decayTicks: 0,
                        quality: d.carriedCorpse.quality || 1.5,
                        hasSpiritPressure: d.carriedCorpse.hasSpiritPressure,
                        spiritValue: d.carriedCorpse.spiritValue,
                        deliveredToNest: true,
                    });
                }
            }
            d.carriedCorpse = undefined;
            d.postDefenseHunt = 0;
            d.state = "idle";
            setThought(d, "Delivered food provisions to nest.");
            behaviorOverridden = true;
        } else {
            let angleToNest = normalizeAngle(Math.atan2(d.homeNest.y - d.y, d.homeNest.x - d.x) - (d.heading || 0));
            finalYawRate = Math.max(-1, Math.min(1, angleToNest));
            finalThrottle = 0.95;
            d.state = "walking";
            setThought(d, `Carrying ${d.carriedCorpse.dinoName || 'food'} back to the nest!`);
            behaviorOverridden = true;
        }
    }

    // --- Matriarch Fierce Nest Defense, Priority Egg-Laying, Post-Defense Hunt & Alloparental Food Carrying Override ---
    if (d.isMatriarch && !behaviorOverridden) {
        // 0. PRIORITY TASK FOR NEW WANDERING GROUPS: Build Nest Shortly After Entering Zone Once Safe From Non-Cohabitating Nests!
        if (d.wanderingIn && !d.homeNest) {
            (d as any).wanderingTicks = ((d as any).wanderingTicks || 0) + 1;
            const cx = GRID_SIZE / 2;
            const cy = GRID_SIZE / 2;
            const craterRadius = GRID_SIZE / 2 - 4;
            const distFromCenter = Math.hypot(d.x - cx, d.y - cy);
            const isLakeSpecies = d.subspecies === 'Plesiosaurus';
            const enteredZone = isLakeSpecies
                ? (d as any).wanderingTicks >= 60
                : distFromCenter <= craterRadius - 4.5 && (d as any).wanderingTicks >= 75;

            const activeNests = (state.nests || []).filter((n) => !n.matriarchDied);
            const hasNearbyRivalNest = activeNests.some((n) => {
                const nCenter = getNestCenter(n);
                const dist = Math.hypot(nCenter.x - d.x, nCenter.y - d.y);
                const isCohab = areSpeciesCohabitating(d.subspecies, d.species, n.subspecies, n.species);
                return isCohab ? dist < 7.5 : dist < 18.5;
            });

            const gx = Math.floor(d.x);
            const gy = Math.floor(d.y);
            const curTile = state.grid[gx]?.[gy];
            let validNestTerrain = false;
            if (isLakeSpecies) {
                validNestTerrain = Boolean(curTile && curTile.type === 'WATER');
            } else {
                validNestTerrain = Boolean(
                    curTile &&
                    curTile.type !== 'WATER' &&
                    curTile.type !== 'PUDDLE' &&
                    curTile.type !== 'CRATER' &&
                    distFromCenter <= craterRadius - 4.5
                );
                if (validNestTerrain) {
                    for (let dx = -1; dx <= 1; dx++) {
                        for (let dy = -1; dy <= 1; dy++) {
                            const nt = state.grid[gx + dx]?.[gy + dy];
                            if (!nt || nt.type === 'WATER' || nt.type === 'CRATER') {
                                validNestTerrain = false;
                            }
                        }
                    }
                }
            }

            if (enteredZone && !hasNearbyRivalNest && validNestTerrain) {
                // Safe from non-cohabitating nests! Build the 3D nest right here!
                const dims = getNestDimensionsForSpecies(d.subspecies, d.species);
                const nx = Math.max(4, Math.min(GRID_SIZE - 6, gx));
                const ny = Math.max(4, Math.min(GRID_SIZE - 6, gy));
                const centerCoords = { x: nx + 0.5, y: ny + 0.5 };

                for (let dx = 0; dx < dims.width; dx++) {
                    for (let dy = 0; dy < dims.height; dy++) {
                        const tx = nx + dx;
                        const ty = ny + dy;
                        if (state.grid[tx]?.[ty] && !isLakeSpecies && state.grid[tx][ty].type !== 'WATER') {
                            state.grid[tx][ty].type = 'NEST';
                            state.grid[tx][ty].z = Math.max(0, state.grid[tx][ty].z);
                        }
                    }
                }

                if (!state.nests) state.nests = [];
                const cat =
                    d.subspecies === 'Pterodactylus'
                        ? 'flyer'
                        : d.subspecies === 'Plesiosaurus'
                          ? 'lake_dweller'
                          : d.species;
                state.nests.push({
                    id: `nest_${d.packId}`,
                    x: nx,
                    y: ny,
                    width: dims.width,
                    height: dims.height,
                    packId: d.packId,
                    packHue: d.packHue,
                    species: d.species,
                    subspecies: d.subspecies,
                    category: cat,
                    nestExp: 0,
                    nestLevel: 1,
                    foodDeliveredCount: 0,
                    eggsHatchedCount: 0,
                    nestCreatedAtMs: Date.now(),
                });

                d.wanderingIn = false;
                d.wanderingTarget = undefined;
                d.homeNest = centerCoords;
                d.gestation = 92; // Ready to lay initial clutch shortly after building nest
                d.state = 'idle';
                setThought(d, `Built a new ${d.subspecies} nest in a safe sector of Crater March!`, true);

                for (const pm of state.dinos) {
                    if (pm.packId === d.packId) {
                        pm.wanderingIn = false;
                        pm.wanderingTarget = undefined;
                        pm.homeNest = { x: centerCoords.x, y: centerCoords.y };
                    }
                }

                callbacks.addLog(
                    `🪺 NEST BUILT: Matriarch ${d.name} has built a new ${d.subspecies} nest at a safe territory in Crater March!`,
                    'success',
                    { type: 'birth', x: centerCoords.x, y: centerCoords.y, subspecies: d.subspecies, major: true }
                );
                behaviorOverridden = true;
            } else {
                // Travel further inward until safe from non-cohabitating nests
                if (
                    !d.wanderingTarget ||
                    Math.hypot(d.wanderingTarget.x - d.x, d.wanderingTarget.y - d.y) < 2.2 ||
                    activeNests.some(
                        (n) =>
                            !areSpeciesCohabitating(d.subspecies, d.species, n.subspecies, n.species) &&
                            Math.hypot(n.x + 0.5 - d.wanderingTarget!.x, n.y + 0.5 - d.wanderingTarget!.y) < 18.5
                    )
                ) {
                    let bestX = cx;
                    let bestY = cy;
                    let bestScore = -9999;
                    for (let i = 0; i < 20; i++) {
                        const ang = (i / 20) * Math.PI * 2 + Math.random() * 0.25;
                        const rad = 7 + (i % 3) * 4.5;
                        const candX = Math.round(cx + Math.cos(ang) * rad);
                        const candY = Math.round(cy + Math.sin(ang) * rad);
                        const tile = state.grid[candX]?.[candY];
                        if (!tile) continue;
                        if (isLakeSpecies && tile.type !== 'WATER') continue;
                        if (!isLakeSpecies && (tile.type === 'WATER' || tile.type === 'PUDDLE' || tile.type === 'CRATER')) continue;

                        let minNonCohabDist = 999;
                        for (const n of activeNests) {
                            const nd = Math.hypot(n.x + 0.5 - candX, n.y + 0.5 - candY);
                            if (!areSpeciesCohabitating(d.subspecies, d.species, n.subspecies, n.species)) {
                                if (nd < minNonCohabDist) minNonCohabDist = nd;
                            } else if (nd < 8) {
                                minNonCohabDist = Math.min(minNonCohabDist, nd);
                            }
                        }
                        if (minNonCohabDist > bestScore) {
                            bestScore = minNonCohabDist;
                            bestX = candX + 0.5;
                            bestY = candY + 0.5;
                        }
                    }
                    d.wanderingTarget = { x: bestX, y: bestY };
                }

                const angleToSafe = normalizeAngle(
                    Math.atan2(d.wanderingTarget.y - d.y, d.wanderingTarget.x - d.x) - (d.heading || 0)
                );
                finalYawRate = Math.max(-1, Math.min(1, angleToSafe * 1.35));
                finalThrottle = 0.92;
                d.state = 'walking';
                setThought(
                    d,
                    hasNearbyRivalNest
                        ? `Non-cohabitating nest nearby — traveling further inward into Crater March until safe to build nest!`
                        : `Entering Crater March — scouting safe territory to build our nest!`,
                    true
                );
                behaviorOverridden = true;
            }
        }

        // Check if there are eggs or young needing nest defense
        const packEggs = state.eggs.filter(e => e.packId === d.packId);
        const packYoung = state.dinos.filter(o => o.packId === d.packId && (o.tier === 'hatchling' || o.tier === 'juvenile') && o.health > 0);
        const needsEggsYoungDefense = packEggs.length > 0 || packYoung.length > 0;
        const packDefender = state.dinos.find(o => o.packId === d.packId && o.role === 'defender' && o.id !== d.id && o.health > 0 && (o.tier === 'sub-adult' || o.tier === 'adult' || o.tier === 'elder' || o.tier === 'ancient'));
        const hasPackForagersOrHunters = state.dinos.some(o => o.packId === d.packId && !o.isMatriarch && o.id !== d.id && o.health > 0 && !o.dead && (o.role === 'hunter' || o.role === 'forager' || ((o.tier === 'sub-adult' || o.tier === 'adult' || o.tier === 'elder' || o.tier === 'ancient') && o.role !== 'defender')));

        // 1. PRIORITY TASK: When gestation reaches 100% (or waitingToLayEgg is active), immediately return to Home Nest and lay the egg clutch!
        // Matches canLayStandbyNestEgg so even when pack is at member cap, a nest with 0 eggs always gets its standby egg clutch laid!
        const activePackMembersCount = state.dinos.filter(
            (member) => member.packId === d.packId && member.health > 0 && !member.dead
        ).length;
        const capInfoForLay = getPackMemberCap(state, d.packId, d.subspecies, d.species);
        const canLayMoreEggs =
            packEggs.length === 0 || activePackMembersCount + packEggs.length < capInfoForLay.totalCap;
        if (!d.wanderingIn && canLayMoreEggs && ((d.gestation !== undefined && d.gestation >= 100) || Boolean((d as any).waitingToLayEgg))) {
            (d as any).waitingToLayEgg = true;
            if (!d.homeNest) {
                const existingPackNest = (state.nests || []).find(
                    (n) =>
                        (d.packId && n.packId === d.packId) ||
                        (!d.packId && !n.packId && n.subspecies === d.subspecies)
                );
                if (existingPackNest) {
                    d.homeNest = getNestCenter(existingPackNest);
                } else {
                    const nx = Math.max(8, Math.min(GRID_SIZE - 8, Math.floor(d.x)));
                    const ny = Math.max(8, Math.min(GRID_SIZE - 8, Math.floor(d.y)));
                    d.homeNest = { x: nx + 0.5, y: ny + 0.5 };
                }
            }
            if (d.homeNest) {
                const distToNestForEgg = Math.hypot(d.homeNest.x - d.x, d.homeNest.y - d.y);
                if (distToNestForEgg > 1.35) {
                    const angleToNest = normalizeAngle(
                        Math.atan2(d.homeNest.y - d.y, d.homeNest.x - d.x) - (d.heading || 0)
                    );
                    finalYawRate = Math.max(-1, Math.min(1, angleToNest * 1.45));
                    finalThrottle = distToNestForEgg < 3.4 && Math.abs(angleToNest) > 0.65 ? 0.42 : 1.15;
                    d.state = distToNestForEgg > 3.2 ? 'running' : 'walking';
                    setThought(
                        d,
                        `Priority Task: Gestation 100% complete — returning to Home Nest (${Math.round(distToNestForEgg)}m) to lay egg clutch!`,
                        true
                    );
                    behaviorOverridden = true;
                } else {
                    // Hold steady on the nest center so no hunting/provisioning task pulls her away before the clutch is placed!
                    finalThrottle = 0;
                    finalYawRate = 0;
                    d.state = 'idle';
                    setThought(d, `At Home Nest — placing incubated egg clutch into the nest!`, true);
                    behaviorOverridden = true;
                }
            }
        }

        // 2. Active threat defense (Matriarch prioritizes survival: only engages close nest intruders or active attackers, avoiding reckless conflict!)
        let activeThreat: Dino | null = null;
        if (!behaviorOverridden) {
            const matHpRatio = d.health / Math.max(1, d.maxHealth || 100);
            if (d.maternalFuryTimer && d.maternalFuryTimer > 0 && d.maternalFuryTargetId) {
                activeThreat = state.dinos.find(o => o.id === d.maternalFuryTargetId && o.health > 0 && !areDinosInSameGroup(d, o)) || null;
                if (activeThreat && d.homeNest && Math.hypot(activeThreat.x - d.homeNest.x, activeThreat.y - d.homeNest.y) > 9.5) {
                    // Do not chase threats far away from the nest into lethal ambushes
                    activeThreat = null;
                    d.maternalFuryTimer = 0;
                    d.maternalFuryTargetId = undefined;
                }
                if (!activeThreat) {
                    d.maternalFuryTargetId = undefined;
                }
            }
            if (!activeThreat && d.homeNest && (matHpRatio >= 0.42 || !packDefender)) {
                activeThreat = state.dinos.find(o => {
                    if (areDinosInSameGroup(d, o) || o.health <= 0 || isAirborneOutOfReach(o)) return false;
                    const isProvokedHostile =
                        (o.grabTargetId && state.dinos.some(pm => areDinosInSameGroup(d, pm) && pm.id === o.grabTargetId)) ||
                        (d.lastAttacker?.id === o.id && Date.now() - d.lastAttacker.time < 9000);
                    if (!isProvokedHostile && areSpeciesCohabitating(d.subspecies, d.species, o.subspecies, o.species)) {
                        return false;
                    }
                    // If unprovoked herbivore is just grazing nearby, do NOT start a fatal fight with it!
                    if (!isProvokedHostile && o.species === 'herbivore') {
                        return false;
                    }
                    return (
                        isProvokedHostile ||
                        (d.homeNest && Math.hypot(o.x - d.homeNest.x, o.y - d.homeNest.y) < 6.2) ||
                        state.dinos.some(y => areDinosInSameGroup(d, y) && (y.tier === 'hatchling' || y.tier === 'juvenile') && Math.hypot(o.x - y.x, o.y - y.y) < 5.2)
                    );
                }) || null;
            }

            if (activeThreat) {
                d.maternalFuryTimer = Math.max(d.maternalFuryTimer || 0, 260);
                d.maternalFuryTargetId = activeThreat.id;
                const distToThreat = Math.hypot(activeThreat.x - d.x, activeThreat.y - d.y);
                let angleToThreat = normalizeAngle(Math.atan2(activeThreat.y - d.y, activeThreat.x - d.x) - (d.heading || 0));

                finalYawRate = Math.max(-1, Math.min(1, angleToThreat));
                finalThrottle = 1.25;
                if (distToThreat < Math.max(1.6, (d.size || 1) * 1.4)) {
                    d.state = "attacking";
                    executeCombatStrike(d, activeThreat, state, callbacks);
                } else {
                    d.state = "walking";
                }
                setThought(d, `Defending nest & young from ${activeThreat.name}!`);
                behaviorOverridden = true;
            } else if (d.maternalFuryTimer && d.maternalFuryTimer > 0) {
                d.maternalFuryTimer = 0;
                d.maternalFuryTargetId = undefined;
                if (packDefender) {
                    d.postDefenseHunt = 550;
                    setThought(d, "Threat cleared. Appointed defender holding the nest. Now hunting local animals to provision young!");
                } else {
                    setThought(d, "Threat cleared. Returning to protect eggs & young at the nest.");
                }
            }
        }

        // 1b. Closer of Matriarch or Defender goes to Juveniles first (then Hatchlings) when hungry or calling!
        const needyPackYoung = packYoung
            .filter(y => (y.hunger ?? 100) < 78 || ((y as any).lastHungerRoarTime && Date.now() - (y as any).lastHungerRoarTime < 18000))
            .sort((a, b) => {
                if (a.tier === 'juvenile' && b.tier !== 'juvenile') return -1;
                if (b.tier === 'juvenile' && a.tier !== 'juvenile') return 1;
                const aRoared = (a as any).lastHungerRoarTime && Date.now() - (a as any).lastHungerRoarTime < 18000 ? 1 : 0;
                const bRoared = (b as any).lastHungerRoarTime && Date.now() - (b as any).lastHungerRoarTime < 18000 ? 1 : 0;
                if (aRoared !== bRoared) return bRoared - aRoared;
                return (a.hunger ?? 100) - (b.hunger ?? 100);
            });

        if (!behaviorOverridden && needyPackYoung.length > 0) {
            const priorityYoung = needyPackYoung[0];
            const matDist = Math.hypot(priorityYoung.x - d.x, priorityYoung.y - d.y);
            const defDist = packDefender ? Math.hypot(priorityYoung.x - packDefender.x, priorityYoung.y - packDefender.y) : 9999;

            if (matDist <= defDist || d.carriedCorpse) {
                if (matDist <= Math.max(2.3, (d.size || 1) * 1.45)) {
                    if ((priorityYoung.hunger ?? 100) < 92 && (!(d as any).lastRegurgitateTime || Date.now() - (d as any).lastRegurgitateTime > 7000)) {
                        (d as any).lastRegurgitateTime = Date.now();
                        (priorityYoung as any).lastHungerRoarTime = 0;
                        priorityYoung.hunger = Math.min(100, (priorityYoung.hunger || 40) + 35);
                        d.hunger = Math.max(25, (d.hunger || 80) - 8);
                        callbacks.playSound("eat_soft", priorityYoung.x, priorityYoung.y);
                        pushThrottledDinoText(state, priorityYoung, 'fed_young', 9000, {
                            id: `feed_juv_${Date.now()}_${Math.random()}`,
                            x: priorityYoung.x,
                            y: priorityYoung.y - 0.5,
                            text: `🍖 MATRIARCH FED ${priorityYoung.tier.toUpperCase()} (+35% HUNGER)`,
                            color: '#4ade80',
                            timer: 95,
                            maxTimer: 95,
                            vy: -0.45,
                            scale: 1.0,
                        });
                        setThought(d, `Fed hungry ${priorityYoung.tier} ${priorityYoung.name}! Now hunting local animals for the nest.`);
                        if (packDefender) d.postDefenseHunt = 650;
                    }
                } else {
                    let angleToYoung = normalizeAngle(Math.atan2(priorityYoung.y - d.y, priorityYoung.x - d.x) - (d.heading || 0));
                    finalYawRate = Math.max(-1, Math.min(1, angleToYoung));
                    finalThrottle = 1.15;
                    d.state = "running";
                    setThought(d, `Closer than Defender — rushing to hungry ${priorityYoung.tier} ${priorityYoung.name} first!`);
                    behaviorOverridden = true;
                }
            } else if (packDefender && !hasPackForagersOrHunters && !d.carriedCorpse) {
                d.postDefenseHunt = Math.max(d.postDefenseHunt || 0, 650);
            }
        }

        // Matriarch only forages or hunts for nest stockpiles when there are NO active foragers or hunters in the pack!
        if (!behaviorOverridden && packDefender && !hasPackForagersOrHunters && (packYoung.length > 0 || packEggs.length > 0) && !d.carriedCorpse && (!d.postDefenseHunt || d.postDefenseHunt <= 0)) {
            const anyYoungHungry = packYoung.some(y => (y.hunger ?? 100) < 88);
            const foodNearNest = d.homeNest ? (
                state.prey.some(p => p.calories > 15 && Math.hypot(p.x - d.homeNest!.x, p.y - d.homeNest!.y) < 4.5) ||
                (d.species === 'herbivore' && PhysicsEngine.getTreesNear(state.trees, d.homeNest!.x, d.homeNest!.y, 1).some(t => (t.calories || 0) > 20 && Math.hypot(t.x - d.homeNest!.x, t.y - d.homeNest!.y) < 4.5))
            ) : false;
            if (anyYoungHungry || !foodNearNest) {
                d.postDefenseHunt = 650;
            }
        } else if (hasPackForagersOrHunters && d.postDefenseHunt && d.postDefenseHunt > 0) {
            d.postDefenseHunt = 0;
        }

        // Matriarch guards eggs & young until they are sub-adult ONLY if no defender is present. With a Defender at the nest, Matriarch expands territory & hunts!
        if (!behaviorOverridden && needsEggsYoungDefense && !packDefender && d.homeNest && (d.hunger ?? 100) >= 65) {
            const distToNest = Math.hypot(d.homeNest.x - d.x, d.homeNest.y - d.y);
            if (distToNest > 4.5) {
                let angleToNest = normalizeAngle(Math.atan2(d.homeNest.y - d.y, d.homeNest.x - d.x) - (d.heading || 0));
                finalYawRate = Math.max(-1, Math.min(1, angleToNest));
                finalThrottle = 0.85;
                d.state = "walking";
                setThought(d, "Returning to guard nest eggs & young until a defender is chosen.", false);
                behaviorOverridden = true;
            } else {
                // Actively patrol a protective ring around the nest rather than standing motionless!
                const patrolAngle = ((state.ticks || 0) * 0.011 + (d.packHue || 0)) % (Math.PI * 2);
                const patrolRadius = 2.6 + Math.sin((state.ticks || 0) * 0.005) * 1.1;
                const patrolX = Math.max(3, Math.min(GRID_SIZE - 4, d.homeNest.x + Math.cos(patrolAngle) * patrolRadius));
                const patrolY = Math.max(3, Math.min(GRID_SIZE - 4, d.homeNest.y + Math.sin(patrolAngle) * patrolRadius));
                const angleToPatrol = normalizeAngle(Math.atan2(patrolY - d.y, patrolX - d.x) - (d.heading || 0));
                finalYawRate = Math.max(-1, Math.min(1, angleToPatrol));
                finalThrottle = 0.58;
                d.state = "walking";
                setThought(d, "Patrolling protective perimeter around eggs & young at nest.", false);
                behaviorOverridden = true;
            }
        }

        // 3. Post-Defense Provisioning Hunt/Forage: Only when there are NO active foragers or hunters in the pack!
        if (!behaviorOverridden && !hasPackForagersOrHunters && d.postDefenseHunt && d.postDefenseHunt > 0 && !d.carriedCorpse && (packDefender || !needsEggsYoungDefense)) {
            d.postDefenseHunt--;
            let targetHuntX: number | null = null;
            let targetHuntY: number | null = null;
            let minHuntDist = 999;

            if (d.species === 'herbivore') {
                const matNearbyTrees = PhysicsEngine.getTreesNear(state.trees, d.x, d.y, 2);
                for (let ti = 0; ti < matNearbyTrees.length; ti++) {
                    const t = matNearbyTrees[ti];
                    const dx = t.x - d.x;
                    if (dx > minHuntDist || dx < -minHuntDist) continue;
                    const dy = t.y - d.y;
                    if (dy > minHuntDist || dy < -minHuntDist) continue;
                    if ((t.calories || 0) >= 16 && !t.isSpoiled && t.type !== 'dead_tree' && t.type !== 'stump' && t.type !== 'poop') {
                        const distFromNest = d.homeNest ? Math.hypot(t.x - d.homeNest.x, t.y - d.homeNest.y) : 10;
                        if (distFromNest < 3.2) continue;
                        const dist = Math.hypot(dx, dy);
                        if (dist < minHuntDist) {
                            minHuntDist = dist;
                            targetHuntX = t.x;
                            targetHuntY = t.y;
                        }
                    }
                }
                if (targetHuntX !== null && targetHuntY !== null) {
                    let angleToForage = normalizeAngle(Math.atan2(targetHuntY - d.y, targetHuntX - d.x) - (d.heading || 0));
                    finalYawRate = Math.max(-1, Math.min(1, angleToForage));
                    finalThrottle = minHuntDist < 2.2 ? 0.65 : 1.0;
                    d.state = minHuntDist < 1.8 ? "eating" : "walking";
                    setThought(d, "Foraging nutrient-rich foliage to carry back to the nest for the young!");
                    behaviorOverridden = true;

                    if (minHuntDist < Math.max(1.9, (d.size || 1) * 1.35)) {
                        for (let tIdx = matNearbyTrees.length - 1; tIdx >= 0; tIdx--) {
                            const t = matNearbyTrees[tIdx];
                            if ((t.calories || 0) >= 12 && Math.hypot(t.x - d.x, t.y - d.y) < Math.max(2.1, (d.size || 1) * 1.45)) {
                                const harvestedCal = Math.min(t.calories || 24, 30);
                                t.calories = Math.max(0, (t.calories || 24) - harvestedCal);
                                if (t.calories <= 0) {
                                    t.growthStage = 0;
                                    t.isBroken = true;
                                    t.brokenAt = 0;
                                }
                                const pref = getHerbivoreDietPreference(d.subspecies || '', t.type);
                                d.carriedCorpse = {
                                    id: generateId(),
                                    calories: harvestedCal,
                                    maxCalories: harvestedCal,
                                    species: 'herbivore',
                                    subspecies: d.subspecies,
                                    dinoName: pref.label,
                                    size: 0.75,
                                    foodCategory: 'vegetation',
                                    floraType: t.type,
                                    quality: pref.affinity,
                                };
                                callbacks.playSound("eat_soft", d.x, d.y);
                                callbacks.addLog(
                                    `🌿 FORAGE SECURED: Matriarch ${d.name} harvested ${pref.label} (${Math.round(harvestedCal)} cal) in her beak to carry back to the young at the nest!`,
                                    'info',
                                    { type: 'eat', x: d.x, y: d.y, subspecies: d.subspecies }
                                );
                                setThought(d, `Carrying ${pref.label} back to the nest for the young!`);
                                d.postDefenseHunt = 0;
                                break;
                            }
                        }
                    }
                }
            } else if (d.species === 'piscivore') {
                const isSpino = d.subspecies === 'Spinosaurus';
                let closestLiveFishIdx = -1;
                let closestMeatPreyIdx = -1;
                if (isSpino) {
                    for (let pIdx = 0; pIdx < state.prey.length; pIdx++) {
                        const p = state.prey[pIdx];
                        const isMeat = !p.foodCategory || p.foodCategory === 'meat';
                        if (p.calories <= 0 || !isMeat || p.isRotten) continue;
                        const distFromNest = d.homeNest ? Math.hypot(p.x - d.homeNest.x, p.y - d.homeNest.y) : 10;
                        if (distFromNest < 3.0) continue;
                        const dist = Math.hypot(p.x - d.x, p.y - d.y);
                        if (dist < minHuntDist) {
                            minHuntDist = dist;
                            targetHuntX = p.x;
                            targetHuntY = p.y;
                            closestMeatPreyIdx = pIdx;
                        }
                    }
                }
                if (state.fishes && state.fishes.length > 0) {
                    for (let fIdx = 0; fIdx < state.fishes.length; fIdx++) {
                        const f = state.fishes[fIdx];
                        if (d.subspecies === 'Plesiosaurus' && d.homeNest && Math.hypot(f.x - d.homeNest.x, f.y - d.homeNest.y) > 7.5) {
                            continue;
                        }
                        const dist = Math.hypot(f.x - d.x, f.y - d.y);
                        if (dist < minHuntDist) {
                            minHuntDist = dist;
                            targetHuntX = f.x;
                            targetHuntY = f.y;
                            closestLiveFishIdx = fIdx;
                            closestMeatPreyIdx = -1;
                        }
                    }
                }
                for (const pool of state.waterPools) {
                    if ((pool.fishCount || 0) > 0) {
                        if (d.subspecies === 'Plesiosaurus' && d.homeNest && Math.hypot(pool.x - d.homeNest.x, pool.y - d.homeNest.y) > 7.5) {
                            continue;
                        }
                        const dist = Math.hypot(pool.x - d.x, pool.y - d.y);
                        if (dist < minHuntDist) {
                            minHuntDist = dist;
                            targetHuntX = pool.x;
                            targetHuntY = pool.y;
                            closestMeatPreyIdx = -1;
                        }
                    }
                }
                if (targetHuntX !== null && targetHuntY !== null) {
                    let angleToPool = normalizeAngle(Math.atan2(targetHuntY - d.y, targetHuntX - d.x) - (d.heading || 0));
                    finalYawRate = Math.max(-1, Math.min(1, angleToPool));
                    finalThrottle = 1.05;
                    d.state = minHuntDist < 2.5 ? "attacking" : "walking";
                    setThought(d, closestMeatPreyIdx !== -1 ? "Retrieving meat carcass to carry back to the nest!" : "Fishing to carry a fresh catch back to the nest for the young!");
                    behaviorOverridden = true;

                    if (minHuntDist < 3.0) {
                        if (closestMeatPreyIdx !== -1 && state.prey[closestMeatPreyIdx] && Math.hypot(state.prey[closestMeatPreyIdx].x - d.x, state.prey[closestMeatPreyIdx].y - d.y) < 3.0) {
                            const p = state.prey.splice(closestMeatPreyIdx, 1)[0];
                            d.carriedCorpse = {
                                id: p.id,
                                calories: p.calories,
                                maxCalories: p.maxCalories || p.calories,
                                species: p.corpseType || 'carnivore',
                                subspecies: p.subspecies,
                                dinoName: p.dinoName || 'Meat Carcass',
                                tier: p.tier,
                                size: p.size || 0.85,
                                foodCategory: 'meat',
                                quality: p.quality || 1.5,
                            };
                            callbacks.playSound("eat", d.x, d.y);
                            d.postDefenseHunt = 0;
                            setThought(d, `Carrying ${d.carriedCorpse.dinoName} back to the nest!`);
                        } else if (closestLiveFishIdx !== -1 && state.fishes && state.fishes[closestLiveFishIdx] && Math.hypot(state.fishes[closestLiveFishIdx].x - d.x, state.fishes[closestLiveFishIdx].y - d.y) < 3.2) {
                            const caught = state.fishes.splice(closestLiveFishIdx, 1)[0];
                            const fLabel = caught.species ? caught.species.charAt(0).toUpperCase() + caught.species.slice(1) : 'Salmon';
                            const fishCal = caught.isHighQuality ? 60 : 50;
                            d.carriedCorpse = {
                                id: generateId(),
                                calories: fishCal,
                                maxCalories: fishCal,
                                species: 'piscivore',
                                subspecies: fLabel,
                                dinoName: `Fresh Caught ${fLabel}`,
                                size: 0.70,
                                foodCategory: 'fish',
                                quality: caught.isHighQuality ? 2.0 : 1.5,
                            };
                            callbacks.playSound("eat_soft", d.x, d.y);
                            d.postDefenseHunt = 0;
                            setThought(d, `Carrying fresh caught ${fLabel} back to the nest!`);
                        } else {
                            const pool = state.waterPools.find(p => (p.fishCount || 0) > 0 && Math.hypot(p.x - d.x, p.y - d.y) < 3.5);
                            if (pool) {
                                pool.fishCount = Math.max(0, (pool.fishCount || 1) - 1);
                                d.carriedCorpse = {
                                    id: generateId(),
                                    calories: 50,
                                    maxCalories: 50,
                                    species: 'piscivore',
                                    subspecies: 'Salmon',
                                    dinoName: 'Fresh Caught Fish',
                                    size: 0.70,
                                    foodCategory: 'fish',
                                    quality: 1.5,
                                };
                                callbacks.playSound("eat_soft", d.x, d.y);
                                d.postDefenseHunt = 0;
                                setThought(d, "Carrying fresh lake fish back to the nest for the young!");
                            }
                        }
                    }
                }
            } else {
                // Carnivore Matriarch Provisioning:
                // Prioritize fresh meat carcasses and local wild animals (Chicken, Duck, Pig, Sheep, Cow) first while expanding scent territory!
                // Only hunt larger dinosaur prey if hunger is below 50% (or scaled by mouths to feed) and target is safe.
                const matProfile = getCarnivoreMatriarchHuntProfile(state, d);
                if ((d.mudCoatTimer || 0) <= 0) {
                    if (!state.scentMarks) state.scentMarks = [];
                    const hasCloseScent = state.scentMarks.some(
                        (s) => s.packId === d.packId && Math.hypot(s.x - d.x, s.y - d.y) < 3.6
                    );
                    if (!hasCloseScent) {
                        state.scentMarks.push({
                            id: `scent_${generateId()}`,
                            x: d.x,
                            y: d.y,
                            packId: d.packId,
                            packHue: d.packHue,
                            timer: 1400,
                            maxTimer: 1400,
                        });
                    }
                }

                for (const p of state.prey) {
                    const isMeat = !p.foodCategory || p.foodCategory === 'meat';
                    if (p.calories <= 0 || !isMeat || p.isRotten || p.isSpoiled) continue;
                    const distFromNest = d.homeNest ? Math.hypot(p.x - d.homeNest.x, p.y - d.homeNest.y) : 10;
                    if (distFromNest < 3.0) continue;
                    const dist = Math.hypot(p.x - d.x, p.y - d.y);
                    if (dist < minHuntDist) {
                        minHuntDist = dist;
                        targetHuntX = p.x;
                        targetHuntY = p.y;
                    }
                }
                let targetCritter: Critter | null = null;
                if (!targetHuntX) {
                    for (const c of state.critters) {
                        if (c.health <= 0) continue;
                        const dist = Math.hypot(c.x - d.x, c.y - d.y);
                        if (dist < minHuntDist) {
                            minHuntDist = dist;
                            targetHuntX = c.x;
                            targetHuntY = c.y;
                            targetCritter = c;
                        }
                    }
                }
                // Only consider hunting herbivore dinosaurs if no local animals exist AND needsLargerFood is true
                if (!targetHuntX && matProfile.needsLargerFood) {
                    const myMass = d.mass || 1000;
                    for (const o of state.dinos) {
                        if (o.species === 'herbivore' && o.health > 0) {
                            const isSafeTarget =
                                o.tier === 'hatchling' ||
                                o.tier === 'juvenile' ||
                                o.tier === 'sub-adult' ||
                                (o.mass || 1000) <= myMass * 0.9;
                            if (!isSafeTarget) continue;
                            const dist = Math.hypot(o.x - d.x, o.y - d.y);
                            if (dist < minHuntDist) {
                                minHuntDist = dist;
                                targetHuntX = o.x;
                                targetHuntY = o.y;
                            }
                        }
                    }
                }

                if (targetHuntX !== null && targetHuntY !== null) {
                    let angleToHunt = normalizeAngle(Math.atan2(targetHuntY - d.y, targetHuntX - d.x) - (d.heading || 0));
                    finalYawRate = Math.max(-1, Math.min(1, angleToHunt));
                    finalThrottle = minHuntDist < 2.5 ? 0.75 : 1.18;
                    d.state = minHuntDist < 1.6 ? "attacking" : "walking";
                    setThought(
                        d,
                        targetCritter
                            ? `Hunting local ${getWildAnimalProfile(targetCritter.type).label} to feed ${matProfile.mouthsToFeed} mouths & expand scent territory!`
                            : "Retrieving fresh meat to return to the nest for the pack!"
                    );
                    behaviorOverridden = true;

                    if (targetCritter && minHuntDist < Math.max(1.6, (d.size || 1) * 1.35)) {
                        executeCombatStrike(d, targetCritter, state, callbacks);
                    } else if (minHuntDist < Math.max(1.8, (d.size || 1) * 1.35)) {
                        for (let pIdx = state.prey.length - 1; pIdx >= 0; pIdx--) {
                            const p = state.prey[pIdx];
                            const isMeat = !p.foodCategory || p.foodCategory === 'meat';
                            if (p.calories > 0 && isMeat && !p.isRotten && !p.isSpoiled && Math.hypot(p.x - d.x, p.y - d.y) < Math.max(2.0, (d.size || 1) * 1.5)) {
                                d.carriedCorpse = {
                                    id: p.id,
                                    calories: p.calories,
                                    maxCalories: p.maxCalories || p.calories,
                                    subspecies: p.subspecies,
                                    dinoName: p.dinoName || 'Fresh Carcass',
                                    tier: p.tier,
                                    size: p.size,
                                    foodCategory: 'meat',
                                    quality: p.quality || 1.5,
                                };
                                state.prey.splice(pIdx, 1);
                                callbacks.playSound("eat", d.x, d.y);
                                callbacks.addLog(
                                    `🥩 KILL SECURED: Matriarch ${d.name} clamped the carcass (${Math.round(d.carriedCorpse.calories)} cal) in her jaws to return to the young at the nest!`,
                                    'alert',
                                    { type: 'combat', x: d.x, y: d.y, subspecies: d.subspecies, major: true }
                                );
                                setThought(d, "Returning with a kill to the nest for the young!");
                                d.postDefenseHunt = 0;
                                break;
                            }
                        }
                    }
                }
            }
        }

        // 4. Scent Territory Expansion Patrol & Safe Nest Guarding
        if (!behaviorOverridden && d.homeNest) {
            // Deposit pack scent mark along territory patrol if not mud-masked
            if ((d.mudCoatTimer || 0) <= 0) {
                if (!state.scentMarks) state.scentMarks = [];
                const hasCloseScent = state.scentMarks.some(
                    (s) => s.packId === d.packId && Math.hypot(s.x - d.x, s.y - d.y) < 3.6
                );
                if (!hasCloseScent) {
                    state.scentMarks.push({
                        id: `scent_${generateId()}`,
                        x: d.x,
                        y: d.y,
                        packId: d.packId,
                        packHue: d.packHue,
                        timer: 1400,
                        maxTimer: 1400,
                    });
                }
            }

            // If a Defender is guarding the nest (or no eggs/young are unguarded), patrol an expanding scent territory ring (5-12 tiles around nest)
            if (packDefender || !needsEggsYoungDefense) {
                const patrolAngle = ((state.ticks || 0) * 0.008 + (d.packHue || 0)) % (Math.PI * 2);
                const patrolRadius = 6.5 + Math.sin((state.ticks || 0) * 0.003) * 3.5;
                const patrolX = Math.max(4, Math.min(GRID_SIZE - 5, d.homeNest.x + Math.cos(patrolAngle) * patrolRadius));
                const patrolY = Math.max(4, Math.min(GRID_SIZE - 5, d.homeNest.y + Math.sin(patrolAngle) * patrolRadius));
                const angleToPatrol = normalizeAngle(Math.atan2(patrolY - d.y, patrolX - d.x) - (d.heading || 0));
                finalYawRate = Math.max(-1, Math.min(1, angleToPatrol));
                finalThrottle = 0.78;
                d.state = "walking";
                setThought(d, "Expanding pack scent territory and watching for local animals while avoiding unnecessary conflict.");
                behaviorOverridden = true;
            } else {
                const distToNest = Math.hypot(d.homeNest.x - d.x, d.homeNest.y - d.y);
                if (distToNest > 6.0) {
                    let angleToNest = normalizeAngle(Math.atan2(d.homeNest.y - d.y, d.homeNest.x - d.x) - (d.heading || 0));
                    finalYawRate = Math.max(-1, Math.min(1, angleToNest));
                    finalThrottle = 0.9;
                    setThought(d, "Guarding the nest and young.");
                    d.state = "walking";
                    behaviorOverridden = true;
                } else {
                    setThought(d, "Guarding the nest and watching over young.");
                }
            }
        }
    }

    // --- Defender Role & Pack Protection Override ---
    if (d.role === 'defender' && !d.isMatriarch && !behaviorOverridden) {
        const defPackEggs = state.eggs.filter(e => e.packId === d.packId);
        const defPackYoung = state.dinos.filter(o => o.packId === d.packId && (o.tier === 'hatchling' || o.tier === 'juvenile') && o.health > 0);
        const needsEggDefense = defPackEggs.length > 0 || defPackYoung.length > 0;
        const packMat = state.dinos.find(m => m.packId === d.packId && m.isMatriarch && m.health > 0);

        if (needsEggDefense && d.homeNest) {
            // 1. Check for nearby non-cohabitating threats to the nest or young (< 10 tiles)
            const nestThreat = state.dinos.find(o => {
                if (areDinosInSameGroup(d, o) || o.health <= 0 || isAirborneOutOfReach(o)) return false;
                const isProvokedHostile =
                    (o.grabTargetId && state.dinos.some(pm => areDinosInSameGroup(d, pm) && pm.id === o.grabTargetId)) ||
                    (d.lastAttacker?.id === o.id && Date.now() - d.lastAttacker.time < 12000);
                if (!isProvokedHostile && areSpeciesCohabitating(d.subspecies, d.species, o.subspecies, o.species)) {
                    return false;
                }
                return (
                    Math.hypot(o.x - d.homeNest!.x, o.y - d.homeNest!.y) < 10.0 ||
                    defPackYoung.some(y => Math.hypot(o.x - y.x, o.y - y.y) < 7.5)
                );
            });
            if (nestThreat) {
                const distToThreat = Math.hypot(nestThreat.x - d.x, nestThreat.y - d.y);
                let angleToThreat = normalizeAngle(Math.atan2(nestThreat.y - d.y, nestThreat.x - d.x) - (d.heading || 0));
                finalYawRate = Math.max(-1, Math.min(1, angleToThreat));
                finalThrottle = 1.15;
                if (distToThreat < Math.max(1.6, (d.size || 1) * 1.3)) {
                    d.state = "attacking";
                    executeCombatStrike(d, nestThreat, state, callbacks);
                } else {
                    d.state = "walking";
                }
                setThought(d, `Intercepting ${nestThreat.name} to defend nest eggs and young!`, true);
                behaviorOverridden = true;
            } else {
                // 2. Check if any Juvenile (prioritized first!) or Hatchling is calling for food/care and Defender is closer than Matriarch!
                const needyDefYoung = defPackYoung
                    .filter(y => (y.hunger ?? 100) < 78 || ((y as any).lastHungerRoarTime && Date.now() - (y as any).lastHungerRoarTime < 18000))
                    .sort((a, b) => {
                        if (a.tier === 'juvenile' && b.tier !== 'juvenile') return -1;
                        if (b.tier === 'juvenile' && a.tier !== 'juvenile') return 1;
                        const aRoared = (a as any).lastHungerRoarTime && Date.now() - (a as any).lastHungerRoarTime < 18000 ? 1 : 0;
                        const bRoared = (b as any).lastHungerRoarTime && Date.now() - (b as any).lastHungerRoarTime < 18000 ? 1 : 0;
                        if (aRoared !== bRoared) return bRoared - aRoared;
                        return (a.hunger ?? 100) - (b.hunger ?? 100);
                    });

                let handledYoung = false;
                if (needyDefYoung.length > 0) {
                    const targetYoung = needyDefYoung[0];
                    const defDist = Math.hypot(targetYoung.x - d.x, targetYoung.y - d.y);
                    const matDist = packMat ? Math.hypot(targetYoung.x - packMat.x, targetYoung.y - packMat.y) : 9999;
                    if (defDist <= matDist) {
                        handledYoung = true;
                        if (defDist <= Math.max(2.2, (d.size || 1) * 1.4)) {
                            if ((targetYoung.hunger ?? 100) < 92 && (!(d as any).lastRegurgitateTime || Date.now() - (d as any).lastRegurgitateTime > 7500)) {
                                (d as any).lastRegurgitateTime = Date.now();
                                (targetYoung as any).lastHungerRoarTime = 0;
                                targetYoung.hunger = Math.min(100, (targetYoung.hunger || 40) + 32);
                                d.hunger = Math.max(25, (d.hunger || 80) - 8);
                                callbacks.playSound("eat_soft", targetYoung.x, targetYoung.y);
                                pushThrottledDinoText(state, targetYoung, 'fed_young', 9000, {
                                    id: `def_feed_juv_${Date.now()}_${Math.random()}`,
                                    x: targetYoung.x,
                                    y: targetYoung.y - 0.5,
                                    text: `🛡️ DEFENDER FED ${targetYoung.tier.toUpperCase()} (+32% HUNGER)`,
                                    color: '#38bdf8',
                                    timer: 95,
                                    maxTimer: 95,
                                    vy: -0.45,
                                    scale: 1.0,
                                });
                            }
                            d.state = "idle";
                            setThought(d, `Guarding and tending to ${targetYoung.tier} ${targetYoung.name} first.`);
                            behaviorOverridden = true;
                        } else {
                            let angleToYoung = normalizeAngle(Math.atan2(targetYoung.y - d.y, targetYoung.x - d.x) - (d.heading || 0));
                            finalYawRate = Math.max(-1, Math.min(1, angleToYoung));
                            finalThrottle = 1.15;
                            d.state = "running";
                            setThought(d, `Closer than Matriarch — going to ${targetYoung.tier} ${targetYoung.name} first!`);
                            behaviorOverridden = true;
                        }
                    }
                }

                if (!handledYoung) {
                    // Prioritize staying near Juveniles first if any exist, otherwise nest center
                    const firstJuv = defPackYoung.find(y => y.tier === 'juvenile');
                    const guardX = firstJuv ? firstJuv.x : d.homeNest.x;
                    const guardY = firstJuv ? firstJuv.y : d.homeNest.y;
                    const distToGuard = Math.hypot(guardX - d.x, guardY - d.y);
                    if (distToGuard > 4.2) {
                        let angleToGuard = normalizeAngle(Math.atan2(guardY - d.y, guardX - d.x) - (d.heading || 0));
                        finalYawRate = Math.max(-1, Math.min(1, angleToGuard));
                        finalThrottle = 0.9;
                        d.state = "walking";
                        setThought(d, firstJuv ? `Moving to guard Juvenile ${firstJuv.name} first.` : "Returning to post to guard nest eggs and young.");
                        behaviorOverridden = true;
                    } else {
                        const packDefenders = state.dinos.filter(
                            m => m.packId === d.packId && m.role === 'defender' && !m.isMatriarch && m.health > 0
                        );
                        const defIdx = Math.max(0, packDefenders.findIndex(m => m.id === d.id));
                        const sectorOffset = (defIdx / Math.max(1, packDefenders.length)) * Math.PI * 2;
                        const guardAngle = (((state.ticks || 0) * 0.0085) + sectorOffset) % (Math.PI * 2);
                        const guardRadius = 2.8 + Math.cos((state.ticks || 0) * 0.004 + sectorOffset) * 1.15;
                        const patrolX = Math.max(3, Math.min(GRID_SIZE - 4, guardX + Math.cos(guardAngle) * guardRadius));
                        const patrolY = Math.max(3, Math.min(GRID_SIZE - 4, guardY + Math.sin(guardAngle) * guardRadius));
                        const angleToPatrol = normalizeAngle(Math.atan2(patrolY - d.y, patrolX - d.x) - (d.heading || 0));
                        finalYawRate = Math.max(-1, Math.min(1, angleToPatrol));
                        finalThrottle = 0.56;
                        d.state = "walking";
                        setThought(d, `Patrolling guard sector ${defIdx + 1}/${Math.max(1, packDefenders.length)} around nest to shield eggs and young.`);
                        behaviorOverridden = true;
                    }
                }
            }
        } else if (packMat) {
            // While there are no eggs to defend, defenders follow and protect the Matriarch!
            // First check if any non-cohabitating enemy threatens the Matriarch
            const matThreat = state.dinos.find(o =>
                !areDinosInSameGroup(d, o) &&
                o.health > 0 &&
                !isAirborneOutOfReach(o) &&
                (!areSpeciesCohabitating(d.subspecies, d.species, o.subspecies, o.species) ||
                 packMat.lastAttacker?.id === o.id) &&
                Math.hypot(o.x - packMat.x, o.y - packMat.y) < 8.5
            );
            if (matThreat) {
                const distToThreat = Math.hypot(matThreat.x - d.x, matThreat.y - d.y);
                let angleToThreat = normalizeAngle(Math.atan2(matThreat.y - d.y, matThreat.x - d.x) - (d.heading || 0));
                finalYawRate = Math.max(-1, Math.min(1, angleToThreat));
                finalThrottle = 1.25;
                if (distToThreat < Math.max(1.6, (d.size || 1) * 1.3)) {
                    d.state = "attacking";
                    executeCombatStrike(d, matThreat, state, callbacks);
                } else {
                    d.state = "walking";
                }
                setThought(d, `Shielding Matriarch! Attacking threat ${matThreat.name}!`, true);
                behaviorOverridden = true;
            } else {
                const distToMat = Math.hypot(packMat.x - d.x, packMat.y - d.y);
                if (distToMat > 4.2) {
                    let angleToMat = normalizeAngle(Math.atan2(packMat.y - d.y, packMat.x - d.x) - (d.heading || 0));
                    finalYawRate = Math.max(-1, Math.min(1, angleToMat));
                    finalThrottle = distToMat > 8.0 ? 1.15 : 0.85;
                    d.state = "walking";
                    setThought(d, "No eggs to defend. Following and protecting the Matriarch.", false);
                    behaviorOverridden = true;
                } else {
                    setThought(d, "Escorting and shielding the Matriarch.", false);
                }
            }
        }
    }

    // --- Sub-Adult & Defender Pack Rally Override ---
    if ((d.tier === 'sub-adult' || d.role === 'defender') && !behaviorOverridden) {
        const packMat = state.dinos.find(m => areDinosInSameGroup(d, m) && m.isMatriarch);
        if (packMat && packMat.maternalFuryTimer && packMat.maternalFuryTimer > 0 && packMat.maternalFuryTargetId) {
            const targetThreat = state.dinos.find(o => o.id === packMat.maternalFuryTargetId && !areDinosInSameGroup(d, o) && o.health > 0 && !isAirborneOutOfReach(o));
            if (targetThreat) {
                const distToThreat = Math.hypot(targetThreat.x - d.x, targetThreat.y - d.y);
                let angleToThreat = normalizeAngle(Math.atan2(targetThreat.y - d.y, targetThreat.x - d.x) - (d.heading || 0));

                finalYawRate = Math.max(-1, Math.min(1, angleToThreat));
                finalThrottle = 1.1;
                if (distToThreat < Math.max(1.5, (d.size || 1) * 1.3)) {
                    d.state = "attacking";
                    executeCombatStrike(d, targetThreat, state, callbacks);
                } else {
                    d.state = "walking";
                }
                setThought(d, `Rallying with Matriarch to eliminate ${targetThreat.name} and defend the young!`);
                behaviorOverridden = true;
            }
        }
    }

    // Clear any stale AI rotation lock prior to checking active phalanx formation
    if (!isPlayerControlled && d.isRotationLocked) {
        d.isRotationLocked = false;
        d.lockedHeadingRad = undefined;
    }
    // --- PALEOBIOLOGICAL DEFENSIVE FORMATIONS (TRICERATOPS HORN-OUTWARD RING & STEGOSAURUS/ANKYLOSAURUS TAIL-OUTWARD BASTION) ---
    if (!isPlayerControlled && !behaviorOverridden && d.tier !== 'hatchling' && d.tier !== 'juvenile') {
        const threatNearNestOrYoung = state.dinos.find(
            (o) =>
                o.packId !== d.packId &&
                o.species === 'carnivore' &&
                o.health > 0 &&
                !o.dead &&
                !isAirborneOutOfReach(o) &&
                (Math.hypot(o.x - d.x, o.y - d.y) < 9.5 ||
                    (d.homeNest && Math.hypot(o.x - d.homeNest.x, o.y - d.homeNest.y) < 10.5))
        );

        if (threatNearNestOrYoung && d.species === 'herbivore') {
            const protectCenter = d.homeNest || { x: m.x, y: m.y };
            const angleFromCenterToThreat = Math.atan2(
                threatNearNestOrYoung.y - protectCenter.y,
                threatNearNestOrYoung.x - protectCenter.x
            );
            const herdAdults = state.dinos
                .filter(
                    (p) =>
                        p.packId === d.packId &&
                        p.health > 0 &&
                        p.tier !== 'hatchling' &&
                        p.tier !== 'juvenile'
                )
                .sort((a, b) => a.id.localeCompare(b.id));
            const mySlot = Math.max(0, herdAdults.findIndex((p) => p.id === d.id));
            const totalSlots = Math.max(1, herdAdults.length);
            const arcOffset =
                totalSlots > 1 ? ((mySlot / (totalSlots - 1)) - 0.5) * 1.35 : 0;
            const ringAngle = angleFromCenterToThreat + arcOffset;
            const ringRadius = 2.4;
            const postX = Math.max(
                2,
                Math.min(GRID_SIZE - 2, protectCenter.x + Math.cos(ringAngle) * ringRadius)
            );
            const postY = Math.max(
                2,
                Math.min(GRID_SIZE - 2, protectCenter.y + Math.sin(ringAngle) * ringRadius)
            );
            const distToPost = Math.hypot(postX - d.x, postY - d.y);
            const distToPredator = Math.hypot(
                threatNearNestOrYoung.x - d.x,
                threatNearNestOrYoung.y - d.y
            );
            const angleToPredator = Math.atan2(
                threatNearNestOrYoung.y - d.y,
                threatNearNestOrYoung.x - d.x
            );

            if (d.subspecies === 'Triceratops') {
                // Triceratops Wagon-Wheel Phalanx: form defensive arc around nest/young with horns locked outward!
                d.isRotationLocked = true;
                d.lockedHeadingRad = angleToPredator;
                d.heading = angleToPredator;
                if (distToPost > 0.75) {
                    d.moveAngleRad = Math.atan2(postY - d.y, postX - d.x);
                    finalThrottle = 0.85;
                    d.state = 'walking';
                } else {
                    finalThrottle = 0;
                    d.state = distToPredator <= 2.2 ? 'attacking' : 'idle';
                    if (distToPredator <= 2.2) {
                        executeCombatStrike(d, threatNearNestOrYoung, state, callbacks);
                    }
                }
                setThought(
                    d,
                    `Defensive Phalanx! Locking brow horns outward toward ${threatNearNestOrYoung.name} to shield the nest & young!`,
                    true
                );
                behaviorOverridden = true;
            } else if (d.subspecies === 'Stegosaurus' || d.subspecies === 'Ankylosaurus') {
                // Stegosaurus / Ankylosaurus Tail-Outward Bastion: lock body facing inward so Thagomizer / Tail Club faces outward toward predator!
                const tailOutwardHeading = normalizeAngle(angleToPredator + Math.PI);
                d.isRotationLocked = true;
                d.lockedHeadingRad = tailOutwardHeading;
                d.heading = tailOutwardHeading;
                if (distToPost > 0.75) {
                    d.moveAngleRad = Math.atan2(postY - d.y, postX - d.x);
                    finalThrottle = 0.82;
                    d.state = 'walking';
                } else {
                    finalThrottle = 0;
                    d.state = distToPredator <= 2.3 ? 'attacking' : 'idle';
                    if (distToPredator <= 2.3) {
                        executeCombatStrike(d, threatNearNestOrYoung, state, callbacks);
                    }
                }
                setThought(
                    d,
                    `Tail-Outward Bastion! Aiming ${d.subspecies === 'Stegosaurus' ? 'Thagomizer spikes' : 'osteoderm tail club'} toward ${threatNearNestOrYoung.name}!`,
                    true
                );
                behaviorOverridden = true;
            }
        }
    }

    // --- Age/Tier based Roaming Override ---
    // Hatchlings stay ON nest; Juveniles stay near nest; Sub-adults leave nest area and do their roles
    if (d.homeNest && !behaviorOverridden) {
        let maxDist = 9999;
        if (d.tier === 'hatchling') maxDist = 1.2; // Stay on the nest!
        else if (d.tier === 'juvenile') maxDist = 5.0; // Near the nest
        else if (d.tier === 'sub-adult') maxDist = 45.0; // Explore and fulfill role
        
        const distToNest = Math.hypot(d.homeNest.x - d.x, d.homeNest.y - d.y);
        
        if (distToNest > maxDist && !d.isMatriarch && d.role !== 'defender') { 
            let angleToNest = normalizeAngle(Math.atan2(d.homeNest.y - d.y, d.homeNest.x - d.x) - (d.heading || 0));
            
            finalYawRate = Math.max(-1, Math.min(1, angleToNest));
            finalThrottle = d.tier === 'hatchling' ? 0.35 : 0.65;
            d.state = d.tier === 'hatchling' ? "idle" : "walking";
            setThought(d, d.tier === 'hatchling' ? "Staying safe on the nest." : "Returning to safety near the nest.");
            behaviorOverridden = true;
        }
    }

    // --- Combat / Role Behavior Overrides ---
    // --- AI Self-Defense Retaliation Override (Defend self when attacked!) ---
    if (
        !isPlayerControlled &&
        !behaviorOverridden &&
        d.lastAttacker &&
        Date.now() - d.lastAttacker.time < 9000 &&
        d.health > d.maxHealth * 0.14 &&
        d.tier !== 'hatchling'
    ) {
        const attackerDino = state.dinos.find(
            (o) =>
                o.health > 0 &&
                !o.dead &&
                o.state !== 'dead' &&
                o.id !== d.id &&
                !areDinosInSameGroup(d, o) &&
                ((d.lastAttacker?.id && o.id === d.lastAttacker.id) || o.name === d.lastAttacker?.name)
        );
        if (attackerDino && !(isAirborneOutOfReach(attackerDino) && d.subspecies !== 'Pterodactylus')) {
            const distToAttacker = Math.hypot(attackerDino.x - d.x, attackerDino.y - d.y);
            if (distToAttacker < 18.0) {
                const angleToAttacker = normalizeAngle(
                    Math.atan2(attackerDino.y - d.y, attackerDino.x - d.x) - (d.heading || 0)
                );
                finalYawRate = Math.max(-1, Math.min(1, angleToAttacker * 1.6));
                const strikeReach = Math.max(1.85, ((d.size || 0.6) + (attackerDino.size || 0.6)) * 1.45);
                if (distToAttacker <= strikeReach) {
                    finalThrottle = 0.35;
                    d.state = 'attacking';
                    if (!d.attackCooldown || d.attackCooldown <= 0) {
                        executeCombatStrike(d, attackerDino, state, callbacks);
                        d.attackCooldown = 48;
                    }
                    setThought(d, `Defending self against ${attackerDino.name}! Counter-striking!`);
                } else {
                    finalThrottle = 1.15;
                    d.state = 'running';
                    setThought(d, `Turning to defend self against ${attackerDino.name}!`);
                }
                behaviorOverridden = true;
            }
        }
    }

    // --- Panicked Fear Override ---
    // If terrified by a massive charged roar or intimidated during standoff
    if (d.fearTimer && d.fearTimer > 0 && !behaviorOverridden) {
        if (threatDino) {
            let angleAway = normalizeAngle(bearToThreat + Math.PI);
            finalYawRate = Math.max(-1, Math.min(1, angleAway));
        }
        finalThrottle = 1.35;
        d.state = "fleeing";
        setThought(d, "Panicked by terrifying roar! Fleeing for safety!");
        behaviorOverridden = true;
    }

    // --- Same Mass / Tier Fighters Standoff Behavior Override ---
    // "Same mass or tier fighters that standoff should attempt to roar to further judge if fighting is necessary.
    // After which if neither target or group backs down then combat should commence."
    if (d.standoffTargetId && !behaviorOverridden) {
        const rival = state.dinos.find(o => o.id === d.standoffTargetId && o.health > 0);
        if (rival) {
            d.standoffTimer = (d.standoffTimer || 0) + 1;
            const distToRival = Math.hypot(rival.x - d.x, rival.y - d.y);
            const angleToRival = normalizeAngle(Math.atan2(rival.y - d.y, rival.x - d.x) - (d.heading || 0));

            finalYawRate = Math.max(-1, Math.min(1, angleToRival));
            if (distToRival < 2.5) {
                finalThrottle = -0.15; // Back up slightly to maintain eye contact and posture
            } else if (distToRival > 5.0) {
                finalThrottle = 0.35; // Advance cautiously
            } else {
                finalThrottle = 0.05; // Tense pacing
                finalYawRate += Math.sin(Date.now() * 0.004 + d.x) * 0.25;
            }

            // Attempt standoff roar to judge opponent's resolve
            if (!d.isChargingRoar && (!d.vocalTimer || d.vocalTimer <= 0) && Math.random() < 0.05) {
                d.isChargingRoar = true;
                d.roarChargeTimer = 0;
                d.roarIntention = 'standoff';
            }

            d.state = "standoff" as any;
            setThought(d, `⚔️ Standoff: Sizing up ${rival.name}. Roaring to judge if combat is necessary!`);
            behaviorOverridden = true;

            // If standoff has persisted without either backing down (~3 seconds / 180 ticks):
            if (d.standoffTimer >= 180) {
                callbacks.addLog(
                    `⚔️ STANDOFF ENDED: Neither ${d.name} nor ${rival.name} backed down! Full combat begins!`,
                    'alert',
                    { type: 'combat', x: d.x, y: d.y, subspecies: d.subspecies, major: true }
                );
                d.standoffTimer = 0;
                d.standoffTargetId = undefined;
                rival.standoffTimer = 0;
                rival.standoffTargetId = undefined;
            }
        } else {
            d.standoffTargetId = undefined;
            d.standoffTimer = 0;
        }
    }

    // Herbivores defending herd & forming Ceratopsian/Thyreophoran Defensive Phalanx ("Wagon-Wheel") around young/nest
    if (d.species === 'herbivore' && nearestThreat < 20 && !behaviorOverridden) {
        const isMeleeThreat = nearestThreat <= 3.8;
        const isNearOwnNest = d.homeNest && Math.hypot(d.homeNest.x - d.x, d.homeNest.y - d.y) < 7.5 && nearestThreat < 8.5;
        const packYoung = state.dinos.filter(
            (o) => o.packId === d.packId && (o.tier === 'hatchling' || o.tier === 'juvenile') && o.health > 0
        );
        const isAdultProtector = d.tier === 'adult' || d.tier === 'elder' || d.role === 'defender' || d.isMatriarch;

        if (isMeleeThreat || isNearOwnNest) {
            // Defend in close combat with authentic face-to-face 1v1 kinematics
            let angleToThreat = normalizeAngle(bearToThreat);
            const turnKinematics = CombatEngine.calculateTurningKinematics(d.heading || 0, (d.heading || 0) + angleToThreat);
            finalYawRate = Math.max(-1, Math.min(1, angleToThreat * turnKinematics.turnRateModifier));

            if (nearestThreat < 1.1) {
                finalThrottle = -0.15;
            } else if (nearestThreat <= 2.2) {
                finalThrottle = 0.18 * turnKinematics.speedModifier;
                finalYawRate += Math.sin(Date.now() * 0.005 + d.x) * 0.35;
            } else {
                finalThrottle = 0.85 * turnKinematics.speedModifier;
            }

            if (nearestThreat < Math.max(1.5, (d.size || 1) * 1.3)) {
                d.state = "attacking";
                const closePredator = state.dinos.find(o => o.species === 'carnivore' && o.health > 0 && Math.hypot(o.x - d.x, o.y - d.y) < Math.max(1.8, (d.size || 1) * 1.4));
                if (closePredator) {
                    executeCombatStrike(d, closePredator, state, callbacks);
                }
            } else {
                d.state = "walking";
            }
            setThought(d, "Holding defensive phalanx! Presenting horns & armor against predator!");
            behaviorOverridden = true;
        } else if (isAdultProtector && packYoung.length > 0 && threatDino && nearestThreat < 14) {
            // Paleobiological "Wagon-Wheel" Phalanx: Adults interpose themselves between predator and young!
            const youngTarget = packYoung[0];
            const midX = (youngTarget.x * 0.65 + threatDino.x * 0.35);
            const midY = (youngTarget.y * 0.65 + threatDino.y * 0.35);
            const distToPhalanxSpot = Math.hypot(midX - d.x, midY - d.y);
            if (distToPhalanxSpot > 1.8) {
                let angleToSpot = normalizeAngle(Math.atan2(midY - d.y, midX - d.x) - (d.heading || 0));
                finalYawRate = Math.max(-1, Math.min(1, angleToSpot));
                finalThrottle = 0.9;
                d.state = "walking";
            } else {
                // Face outward toward the predator to form an armored shield wall
                finalYawRate = Math.max(-1, Math.min(1, normalizeAngle(bearToThreat)));
                finalThrottle = 0;
                d.state = "idle";
            }
            setThought(d, `Forming protective phalanx wall between ${threatDino.subspecies || 'predator'} and herd young!`);
            behaviorOverridden = true;
        } else {
            // Flee or keep safe distance from predator
            let angleAway = normalizeAngle(bearToThreat + Math.PI);
            finalYawRate = Math.max(-1, Math.min(1, angleAway));
            finalThrottle = 0.85;
            d.state = "walking";
            setThought(d, "Keeping safe distance from predator.");
            behaviorOverridden = true;
        }
    }

    // Carnivores deciding to ambush-stalk, hunt, brood (Oviraptor), or guard kill
    if (d.species === 'carnivore' && nearestFood < 32 && !behaviorOverridden) {
        const isNearCorpseAndFull = nearestFood < 10 && d.hunger >= 95;
        const wantsToHunt = d.hunger < 72 || d.role === 'hunter' || d.tier === 'elder';

        if (isNearCorpseAndFull) {
            let angleToFood = normalizeAngle(bearToFood + Math.PI); // Look outward to guard
            finalYawRate = Math.max(-1, Math.min(1, angleToFood));
            finalThrottle = 0;
            d.state = "idle";
            d.isCrouchWalking = false;
            setThought(d, "Guarding kill site for the pack.");
            behaviorOverridden = true;
        } else if (wantsToHunt) {
            // Check scout logic
            if (d.role === 'scout') {
                const hunterNearby = state.dinos.some(other => other.packId === d.packId && (other.role === 'hunter' || other.tier === 'elder' || other.isMatriarch) && Math.hypot(other.x - d.x, other.y - d.y) < 20);
                if (hunterNearby) {
                    let angleToFood = normalizeAngle(bearToFood);
                    finalYawRate = Math.max(-1, Math.min(1, angleToFood));
                    finalThrottle = 1.0;
                    d.isCrouchWalking = false;
                    if (nearestFood < Math.max(1.5, (d.size || 1) * 1.3)) {
                        d.state = "attacking";
                        const targetPrey = state.dinos.find(o => o.species !== 'carnivore' && o.health > 0 && Math.hypot(o.x - d.x, o.y - d.y) < Math.max(1.8, (d.size || 1) * 1.4));
                        if (targetPrey) executeCombatStrike(d, targetPrey, state, callbacks);
                    } else {
                        d.state = "walking";
                    }
                    setThought(d, "Flanking prey with the pack!");
                    behaviorOverridden = true;
                } else {
                    if (nearestFood < 15) {
                        let angleAway = normalizeAngle(bearToFood + Math.PI);
                        finalYawRate = Math.max(-1, Math.min(1, angleAway));
                        finalThrottle = 0.6;
                        d.state = "walking";
                        setThought(d, "Shadowing prey from safe scouting distance.");
                        behaviorOverridden = true;
                    } else if (nearestFood > 20) {
                        let angleToFood = normalizeAngle(bearToFood);
                        finalYawRate = Math.max(-1, Math.min(1, angleToFood));
                        finalThrottle = 0.5;
                        d.isCrouchWalking = true;
                        d.state = "walking";
                        setThought(d, "Crouch-stalking scent trail...");
                        behaviorOverridden = true;
                    } else {
                        finalYawRate = 0;
                        finalThrottle = 0;
                        d.state = "idle";
                        setThought(d, "Observing herd movements...");
                        behaviorOverridden = true;
                    }
                }
            } else {
                // Theropod Low-Profile Ambush Stalking (8-20 tiles) -> Explosive Ambush Rush (<8 tiles)
                let angleToFood = normalizeAngle(bearToFood);
                const turnKinematics = CombatEngine.calculateTurningKinematics(d.heading || 0, (d.heading || 0) + angleToFood);
                finalYawRate = Math.max(-1, Math.min(1, angleToFood * turnKinematics.turnRateModifier));

                const livePreyNearby = state.dinos.some(o => o.species !== 'carnivore' && o.health > 0 && Math.hypot(o.x - d.x, o.y - d.y) < 22);

                if (nearestFood < 1.1) {
                    d.isCrouchWalking = false;
                    finalThrottle = -0.15;
                } else if (nearestFood <= 2.2) {
                    d.isCrouchWalking = false;
                    finalThrottle = 0.20 * turnKinematics.speedModifier;
                    finalYawRate += Math.sin(Date.now() * 0.005 + d.x) * 0.35;
                } else if (livePreyNearby && nearestFood > 7.5 && nearestFood <= 20.0 && (d.stamina || 100) > 35) {
                    // Low-profile ambush stalk to conserve stamina and close distance undetected
                    d.isCrouchWalking = true;
                    finalThrottle = 0.55 * turnKinematics.speedModifier;
                } else {
                    // Explosive ambush rush!
                    d.isCrouchWalking = false;
                    finalThrottle = (livePreyNearby && nearestFood <= 7.5 ? 1.22 : 1.0) * turnKinematics.speedModifier;
                }

                if (nearestFood < Math.max(1.6, (d.size || 1) * 1.4)) {
                    d.state = "attacking";
                    const targetPrey = state.dinos.find(o =>
                      o.species !== 'carnivore' &&
                      o.health > 0 &&
                      Math.hypot(o.x - d.x, o.y - d.y) < Math.max(1.8, (d.size || 1) * 1.4) &&
                      ((o.mudCoatTimer || 0) <= 0 || isPointInVisionCone(o.x, o.y, cone) || Math.hypot(o.x - d.x, o.y - d.y) < 1.35)
                    );
                    if (targetPrey) {
                        executeCombatStrike(d, targetPrey, state, callbacks);
                    } else {
                        const targetCritter = state.critters.find(c => c.health > 0 && Math.hypot(c.x - d.x, c.y - d.y) < Math.max(1.6, (d.size || 1) * 1.3));
                        if (targetCritter) {
                            executeCombatStrike(d, targetCritter, state, callbacks);
                        }
                    }
                } else {
                    d.state = "walking";
                }
                setThought(d, d.isCrouchWalking ? "Low-profile ambush stalking prey..." : "Charging in for the strike!");
                behaviorOverridden = true;
            }
        } else {
            d.isCrouchWalking = false;
            if (nearestFood < 15) {
                let angleAway = normalizeAngle(bearToFood + Math.PI / 2);
                finalYawRate = Math.max(-1, Math.min(1, angleAway));
                finalThrottle = 0.5;
                d.state = "walking";
                setThought(d, "Satiated — giving prey wide berth.");
                behaviorOverridden = true;
            }
        }
    }

    // Piscivore behavior override (fishing in crater lakes or returning to nests)
    if (d.species === 'piscivore' && !behaviorOverridden) {
        // Plesiosaur specifically stays within its home lake waters unless monsoon raises water level
        if (d.subspecies === 'Plesiosaurus') {
            const isMonsoon = state.weather === 'RAIN' || state.weather === 'STORM';
            const currentTileType = state.grid[Math.floor(d.x)]?.[Math.floor(d.y)]?.type;
            const homePool = (d as any).poolId ? state.waterPools.find(p => p.id === (d as any).poolId) : (state.waterPools.find(p => p.isLake) || state.waterPools[0]);
            const anchorX = d.homeNest ? d.homeNest.x : (homePool ? homePool.x : GRID_SIZE / 2);
            const anchorY = d.homeNest ? d.homeNest.y : (homePool ? homePool.y : GRID_SIZE / 2);
            const distFromLakeCenter = Math.hypot(anchorX - d.x, anchorY - d.y);
            const effectiveLakeRadius = homePool ? (homePool.radius || 4.55) : 4.55;
            const isInWaterPoolOrReef =
                currentTileType === 'WATER' ||
                currentTileType === 'REEF' ||
                currentTileType === 'PUDDLE' ||
                currentTileType === 'NEST' ||
                distFromLakeCenter <= effectiveLakeRadius + 0.85;
            const isOnLand = !isInWaterPoolOrReef;

            // Check if a hostile non-pack target or prey is within Plesiosaur's long-neck attack cone range
            const attackOrigin = CombatEngine.getAttackOriginWorldPosition(d);
            const plesioReach = Math.max(1.5, (d.size || 0.7) * 1.65);
            const closeIntruder = state.dinos.find(
                (o) =>
                    o.id !== d.id &&
                    o.health > 0 &&
                    !o.dead &&
                    !areDinosInSameGroup(d, o) &&
                    !isAirborneOutOfReach(o) &&
                    o.subspecies !== 'Spinosaurus' &&
                    (Math.hypot(o.x - attackOrigin.x, o.y - attackOrigin.y) <= plesioReach ||
                     Math.hypot(o.x - d.x, o.y - d.y) <= plesioReach) &&
                    (d.lastAttacker?.id === o.id || (d.homeNest && Math.hypot(o.x - d.homeNest.x, o.y - d.homeNest.y) < 4.5))
            );
            if (closeIntruder) {
                executeCombatStrike(d, closeIntruder, state, callbacks);
            }

            // 1. Spinosaurus Threat Evasion: Spinosaurus is Plesiosaur's ONLY real predator
            if (threatDino && threatDino.subspecies === 'Spinosaurus' && nearestThreat < 32) {
                let bearAway = normalizeAngle(bearToThreat + Math.PI);
                finalYawRate = Math.max(-1, Math.min(1, bearAway));
                finalThrottle = 1.0;
                d.targetDiveDepth = 0.9; // Dive deep into lake depths to escape
                d.state = "walking";
                setThought(d, "Diving deep into crater lake waters to evade apex predator Spinosaurus!");
                behaviorOverridden = true;
            } else if (isOnLand && !isMonsoon) {
                // Beached on land: steer directly back into lake center
                let bearToCenter = normalizeAngle(Math.atan2(anchorY - d.y, anchorX - d.x) - (d.heading || 0));
                finalYawRate = Math.max(-1, Math.min(1, bearToCenter * 1.5));
                finalThrottle = 1.0;
                d.state = "walking";
                setThought(d, "Steering back into deep crater lake waters.");
                behaviorOverridden = true;
            } else if (!isMonsoon) {
                // When dry/normal: Stay within lake & reef waters
                const forwardTileX = Math.floor(d.x + Math.cos(d.heading || 0) * 1.2);
                const forwardTileY = Math.floor(d.y + Math.sin(d.heading || 0) * 1.2);
                const fTile = state.grid[forwardTileX]?.[forwardTileY]?.type;
                const forwardDistFromCenter = Math.hypot(
                    anchorX - (d.x + Math.cos(d.heading || 0) * 1.2),
                    anchorY - (d.y + Math.sin(d.heading || 0) * 1.2)
                );
                const touchesLand =
                    fTile &&
                    fTile !== 'WATER' &&
                    fTile !== 'REEF' &&
                    fTile !== 'PUDDLE' &&
                    fTile !== 'NEST' &&
                    forwardDistFromCenter > effectiveLakeRadius + 0.35;

                const maxRadius = effectiveLakeRadius * 0.92;

                if (distFromLakeCenter > maxRadius || touchesLand) {
                    let bearToCenter = normalizeAngle(Math.atan2(anchorY - d.y, anchorX - d.x) - (d.heading || 0));
                    finalYawRate = Math.max(-1, Math.min(1, bearToCenter * 1.35));
                    finalThrottle = touchesLand ? 0.55 : 0.82;
                    d.state = "walking";
                    setThought(d, "Cruising within crater lake and shallow reef waters.");
                    behaviorOverridden = true;
                }
            } else {
                // Monsoon floodwaters have risen! Plesiosaur is allowed to roam freely across the flooded landscape
                if (Math.random() < 0.02) {
                    setThought(d, "Monsoon floodwaters have risen! Swimming freely across flooded crater.");
                }
            }

            // Plesiosaur underwater diving & surface breathing simulation
            const wantsToFish = d.hunger < 78;
            if (d.diveDepth === undefined) d.diveDepth = 0.05;
            if (d.targetDiveDepth === undefined) d.targetDiveDepth = 0.05;
            if (d.diveTimer === undefined) d.diveTimer = 100 + Math.random() * 150;

            d.diveTimer--;
            if (d.diveTimer <= 0) {
                if (d.diveDepth > 0.4) {
                    // Surface for air! Long neck and head breach into the air above the water surface
                    d.targetDiveDepth = 0.05;
                    d.diveTimer = 100 + Math.random() * 120;
                    if (Math.random() < 0.35) {
                        setThought(d, "Surfacing to breathe air at the lake surface.");
                    }
                } else {
                    // Dive deep to hunt fish or visit bottom nest
                    d.targetDiveDepth = 0.85;
                    d.diveTimer = 140 + Math.random() * 160;
                    if (Math.random() < 0.35) {
                        setThought(d, "Diving deep into crater lake waters.");
                    }
                }
            }

            // If hunting fish or attacking, prioritize diving down
            if (d.state === 'attacking' || (nearestFood < 4.0 && wantsToFish)) {
                d.targetDiveDepth = 0.8;
            }

            // Smooth depth interpolation
            d.diveDepth += (d.targetDiveDepth - d.diveDepth) * 0.04;

            // Plesiosaur fish hunting with attack cone strike
            if (!behaviorOverridden && wantsToFish && nearestFood < 45) {
                let angleToFood = normalizeAngle(bearToFood);
                finalYawRate = Math.max(-1, Math.min(1, angleToFood));
                finalThrottle = 1.0;
                if (nearestFood <= Math.max(1.8, plesioReach)) {
                    d.state = "attacking";
                    const targetFish = (state.fishes || []).find(
                        (f) =>
                            Math.hypot(f.x - attackOrigin.x, f.y - attackOrigin.y) <= Math.max(1.8, plesioReach) ||
                            Math.hypot(f.x - d.x, f.y - d.y) <= Math.max(1.8, plesioReach)
                    );
                    if (targetFish) {
                        executeCombatStrike(d, targetFish, state, callbacks);
                    }
                    setThought(d, "Snapping fish within attack cone in the deep lake water!");
                } else {
                    d.state = "walking";
                    setThought(d, "Swimming toward rich fishing grounds.");
                }
                behaviorOverridden = true;
            } else if (!behaviorOverridden && d.homeNest && d.hunger >= 78) {
                // Cruise a gentle circle around the lake nest instead of stopping dead
                const cruiseAngle = ((state.ticks || 0) * 0.012 + (d.packHue || 0)) % (Math.PI * 2);
                const cruiseRadius = 1.8 + Math.sin((state.ticks || 0) * 0.005) * 1.1;
                const targetX = d.homeNest.x + Math.cos(cruiseAngle) * cruiseRadius;
                const targetY = d.homeNest.y + Math.sin(cruiseAngle) * cruiseRadius;
                const bearToCruise = normalizeAngle(Math.atan2(targetY - d.y, targetX - d.x) - (d.heading || 0));
                finalYawRate = Math.max(-1, Math.min(1, bearToCruise));
                finalThrottle = 0.58;
                d.state = "walking";
                setThought(d, "Cruising gracefully around the lake reef nest.");
                behaviorOverridden = true;
            }
        } else if (d.subspecies === 'Pterodactylus') {
            // Countdown grounded stun timer if hit
            if (d.groundedTimer && d.groundedTimer > 0) {
                d.groundedTimer--;
            }

            // 1. Check for Rival Pterodactyl Threat near nest:
            // The ONLY time Pterodactyl attacks other dinosaurs is defending nest from rival Pterodactyl groups!
            let rivalPteroThreat: Dino | null = null;
            if (d.homeNest) {
                for (const other of state.dinos) {
                    if (other.subspecies === 'Pterodactylus' && other.packId !== d.packId && other.health > 0) {
                        const distToNest = Math.hypot(other.x - d.homeNest.x, other.y - d.homeNest.y);
                        if (distToNest < 6.0) {
                            rivalPteroThreat = other;
                            break;
                        }
                    }
                }
            }

            if (rivalPteroThreat) {
                // Defend nest!
                const distToRival = Math.hypot(rivalPteroThreat.x - d.x, rivalPteroThreat.y - d.y);
                const bearToRival = normalizeAngle(Math.atan2(rivalPteroThreat.y - d.y, rivalPteroThreat.x - d.x) - (d.heading || 0));
                finalYawRate = Math.max(-1, Math.min(1, bearToRival));
                finalThrottle = 1.0;
                if (distToRival < 2.2) {
                    d.state = "attacking";
                    executeCombatStrike(d, rivalPteroThreat, state, callbacks);
                } else {
                    d.state = "walking";
                }
                setThought(d, "Defending nest roost from rival Pterodactyl group!");
                behaviorOverridden = true;
            } else if (nearestThreat < 18.0) {
                // Evasive creatures: evade ground predators / danger
                let angleAway = normalizeAngle(bearToThreat + Math.PI);
                finalYawRate = Math.max(-1, Math.min(1, angleAway));
                finalThrottle = 1.0;
                d.state = "walking";
                setThought(d, "Evasively circling away from ground predator.");
                behaviorOverridden = true;
            } else {
                // OPPORTUNISTIC EGG PREDATION:
                // "Pterodactyl are opportunistic for eggs, so if they see one that is unprotected then they will go after it and eat the egg before it can hatch."
                let targetUnprotectedEgg: Egg | null = null;
                let minEggDist = 999;
                if (state.eggs && state.eggs.length > 0 && d.hunger < 85) {
                    for (const egg of state.eggs) {
                        if (egg.packId === d.packId) continue;
                        // An egg is unprotected if no living adult defender/matriarch of that pack is guarding within 4.8 tiles
                        const isProtected = state.dinos.some(guard => 
                            guard.packId === egg.packId && 
                            guard.health > 0 && 
                            !guard.dead &&
                            guard.state !== 'sleeping' && 
                            !guard.isNapping &&
                            Math.hypot(guard.x - egg.x, guard.y - egg.y) < 4.8
                        );
                        if (!isProtected) {
                            const ed = Math.hypot(egg.x - d.x, egg.y - d.y);
                            if (ed < 42 && ed < minEggDist) {
                                minEggDist = ed;
                                targetUnprotectedEgg = egg;
                            }
                        }
                    }
                }

                if (targetUnprotectedEgg) {
                    // Swoop down to raid unprotected egg
                    const eggDist = Math.hypot(targetUnprotectedEgg.x - d.x, targetUnprotectedEgg.y - d.y);
                    let bearToEgg = normalizeAngle(Math.atan2(targetUnprotectedEgg.y - d.y, targetUnprotectedEgg.x - d.x) - (d.heading || 0));
                    finalYawRate = Math.max(-1, Math.min(1, bearToEgg));
                    finalThrottle = 1.15;
                    d.flightAltitude = Math.max(0, (d.flightAltitude || 38) - 2.8); // swooping down from sky
                    d.state = "hunting";

                    if (eggDist < 1.6) {
                        // Snatched and devoured the egg before it could hatch!
                        const eggIdx = state.eggs.indexOf(targetUnprotectedEgg);
                        if (eggIdx !== -1) {
                            const eggSub = targetUnprotectedEgg.subspecies || targetUnprotectedEgg.species;
                            state.eggs.splice(eggIdx, 1);
                            d.hunger = Math.min(100, (d.hunger || 50) + 45);
                            d.dietQuality = Math.min(4, (d.dietQuality || 0) + 0.35);
                            callbacks.playSound("eat_soft", d.x, d.y);
                            callbacks.addLog(
                                `🦅 EGG PREDATION: ${d.name} (Pterodactylus) opportunistically swooped down and devoured an unprotected ${eggSub} egg from the nest before it could hatch!`,
                                'alert',
                                { type: 'combat', x: d.x, y: d.y, subspecies: d.subspecies, major: true }
                            );
                            setThought(d, `Devoured unprotected ${eggSub} egg! Taking off back to roost.`);
                            d.flightAltitude = 38; // Launch back into sky
                        }
                    } else {
                        setThought(d, `Swooping down to snatch unprotected egg from unguarded nest!`, true);
                    }
                    behaviorOverridden = true;
                } else {
                    const needsFoodOrWater = d.hunger < 50 || d.thirst < 45;
                    if (needsFoodOrWater && nearestFood < 45) {
                        // Swoop mechanic: swoop to catch fish and replenish thirst from lake
                        let angleToFood = normalizeAngle(bearToFood);
                        finalYawRate = Math.max(-1, Math.min(1, angleToFood));
                        finalThrottle = 1.0;
                        if (nearestFood < 3.2) {
                            d.state = "attacking"; // Rapid aerial swoop
                            setThought(d, "Executing rapid aerial swoop to snatch fish from lake!");
                        } else {
                            d.state = "walking";
                            setThought(d, "Soaring toward crater lake rich in fish.");
                        }
                        behaviorOverridden = true;
                    } else if (d.homeNest) {
                        // Spend most time perched on nest!
                        const distToNest = Math.hypot(d.homeNest.x - d.x, d.homeNest.y - d.y);
                        if (distToNest > 2.0) {
                            let bearToNest = normalizeAngle(Math.atan2(d.homeNest.y - d.y, d.homeNest.x - d.x) - (d.heading || 0));
                            finalYawRate = Math.max(-1, Math.min(1, bearToNest));
                            finalThrottle = 0.8;
                            d.state = "walking";
                            setThought(d, "Gliding back to perch on nest roost.");
                            behaviorOverridden = true;
                        } else {
                            // Perched peacefully on nest!
                            finalThrottle = 0;
                            finalYawRate = 0;
                            d.state = "idle";
                            setThought(d, "Perched high on crater edge rim nest.");
                            behaviorOverridden = true;
                        }
                    }
                }
            }
        }
    }

    // --- Herbivore Nest Focus vs Migration Override ---
    // Guarding adults (Matriarch/Defender) patrol near the nest when unhatched eggs are incubating, while other herd members migrate & graze!
    const hasPackEggsInNest = state.eggs && state.eggs.some(e => e.packId === d.packId);
    const isNestGuardian = d.isMatriarch || d.role === 'defender' || d.tier === 'hatchling' || d.tier === 'juvenile';
    if (d.species === 'herbivore' && hasPackEggsInNest && isNestGuardian && d.homeNest && !behaviorOverridden) {
        const distToNest = Math.hypot(d.homeNest.x - d.x, d.homeNest.y - d.y);
        if (distToNest > 6.0) {
            let bearToNest = normalizeAngle(Math.atan2(d.homeNest.y - d.y, d.homeNest.x - d.x) - (d.heading || 0));
            finalYawRate = Math.max(-1, Math.min(1, bearToNest));
            finalThrottle = 0.85;
            d.state = "walking";
            setThought(d, "Eggs in nest: Returning near nesting ground to protect clutch.");
            behaviorOverridden = true;
        } else {
            // Patrol a protective grazing ring around the nest rather than standing still
            const patrolAng = ((state.ticks || 0) * 0.009 + (d.x + d.y)) % (Math.PI * 2);
            const patrolRad = 2.6 + Math.sin((state.ticks || 0) * 0.004) * 1.4;
            const px = Math.max(3, Math.min(GRID_SIZE - 4, d.homeNest.x + Math.cos(patrolAng) * patrolRad));
            const py = Math.max(3, Math.min(GRID_SIZE - 4, d.homeNest.y + Math.sin(patrolAng) * patrolRad));
            finalYawRate = Math.max(-1, Math.min(1, normalizeAngle(Math.atan2(py - d.y, px - d.x) - (d.heading || 0))));
            finalThrottle = 0.55;
            d.state = "walking";
            setThought(d, "Patrolling defensive grazing perimeter around nest eggs.");
            behaviorOverridden = true;
        }
    } else if (d.species === 'herbivore' && d.pathIndex !== undefined && state.migrationPath.length > 0 && !behaviorOverridden) {
       const targetNode = state.migrationPath[d.pathIndex];
       let steerTargetX = targetNode.x;
       let steerTargetY = targetNode.y;

       // Followers calculate lateral lane offset across the path segment to march as a wide majestic herd
       if (!d.isMatriarch && m.id !== d.id) {
           const nextIdx = Math.max(0, Math.min(state.migrationPath.length - 1, d.pathIndex + (d.pathDirection || 1)));
           const nextNode = state.migrationPath[nextIdx] || targetNode;
           const sDx = nextNode.x - targetNode.x;
           const sDy = nextNode.y - targetNode.y;
           const sLen = Math.hypot(sDx, sDy) || 1;
           const normX = -sDy / sLen;
           const normY = sDx / sLen;

           const packFollowers = state.dinos
               .filter(other => other.packId === d.packId && !other.isMatriarch && other.id !== m.id)
               .sort((a, b) => a.id.localeCompare(b.id));
           const sIdx = Math.max(0, packFollowers.findIndex(f => f.id === d.id));
           const side = (sIdx % 2 === 0) ? 1 : -1;
           const laneTier = Math.floor(sIdx / 2) + 1;
           const lateralOffset = side * laneTier * (1.8 * (d.size || 1.0));

           steerTargetX = Math.max(1.5, Math.min(GRID_SIZE - 2.5, targetNode.x + normX * lateralOffset));
           steerTargetY = Math.max(1.5, Math.min(GRID_SIZE - 2.5, targetNode.y + normY * lateralOffset));
       }

       const distToTarget = Math.hypot(steerTargetX - d.x, steerTargetY - d.y);
       
       if (distToTarget < 2.5) {
           // Advance path and reverse direction at either end so the herd continuously migrates back and forth!
           d.pathIndex += (d.pathDirection || 1);
           if (d.pathIndex >= state.migrationPath.length) {
               d.pathIndex = Math.max(0, state.migrationPath.length - 2);
               d.pathDirection = -1;
           }
           if (d.pathIndex < 0) {
               d.pathIndex = Math.min(state.migrationPath.length - 1, 1);
               d.pathDirection = 1;
           }
       }
       const activeNode = state.migrationPath[d.pathIndex] || targetNode;
       let bearToTarget = normalizeAngle(Math.atan2(activeNode.y - d.y, activeNode.x - d.x) - (d.heading || 0));
       
       // If they are not fleeing a threat, override final steering to follow path
       if (nearestThreat > 10) {
           finalYawRate = bearToTarget * 2.0; // aggressive steering towards path
           finalThrottle = 0.55; // steady pace
           
           // Keep the matriarch moving, followers maintain respectful spaced trailing
           const actualDistToMat = Math.hypot(m.x - d.x, m.y - d.y);
           const minSafeDist = ((d.size || 1) + (m.size || 1)) * 1.6;
           const catchUpDist = minSafeDist * 2.8;

           if (!d.isMatriarch && actualDistToMat > catchUpDist) {
               // Speed up to rejoin herd
               finalThrottle = 0.85; 
           } else if (!d.isMatriarch && actualDistToMat < minSafeDist) {
               // Slow down to prevent tailgating/clustering
               finalThrottle = 0.25;
           }
       }
    }
    // ------------------------------------

    // Periodically mark territory (Scent System) — Mud Masking reduces character scent to ZERO!
    if ((d.mudCoatTimer || 0) <= 0 && Math.random() < 0.004) {
        state.scentMarks.push({ id: `scent_${Math.random()}`, x: d.x, y: d.y, packId: d.packId, packHue: d.packHue, timer: 360, maxTimer: 360 });
        if (state.scentMarks.length > 40) {
            state.scentMarks.shift();
        }
    }

    // AI-Only Scout scent tracking & obstacle/water avoidance steering (NEVER applied to Live Controlled characters!)
    let scentYaw = 0;
    let avoidYaw = 0;
    if (!isPlayerControlled) {
        // Scout communicating burrows
        if (d.role === 'scout' && d.tier !== 'hatchling') {
            for (const b of state.burrows) {
                if (Math.hypot(b.x - d.x, b.y - d.y) < visionRange && Math.random() < 0.01) {
                    // Periodically communicate burrow location
                    state.scentMarks.push({ id: `scent_${Math.random()}`, x: b.x, y: b.y, packId: d.packId, packHue: d.packHue, timer: 500, maxTimer: 500 });
                }
            }
        }

        // Scent tracking for Scouts traversing known territory (uses 10 Hz Worker result when fresh)
        if (d.role === 'scout') {
            if (hasFreshWorkerAi && typeof (d as any)._workerScentYaw === 'number') {
                scentYaw = (d as any)._workerScentYaw;
            } else {
                let nearestScent = 999;
                let bearToScent = 0;
                for (const s of state.scentMarks) {
                    if (s.packId === d.packId) {
                        const dist = Math.hypot(s.x - d.x, s.y - d.y);
                        if (dist > 5 && dist < nearestScent && dist < visionRange) { // Don't get stuck on one scent
                            nearestScent = dist;
                            bearToScent = normalizeAngle(Math.atan2(s.y - d.y, s.x - d.x) - (d.heading || 0));
                        }
                    }
                }
                if (nearestScent < visionRange) {
                    // Gently steer towards known territory
                    scentYaw = bearToScent * 0.2;
                }
            }
        }

        // Simple Object Avoidance & Lake avoidance for AI land dinosaurs:
        // Never apply avoidYaw when stationary, and never apply the old `nearestWaterDist < 6` repulsion that locked AI into circles near water!
        if (finalThrottle > 0.05) {
          const isLandDino = d.species === 'carnivore' || d.species === 'herbivore';
          if (isLandDino && d.subspecies !== 'Spinosaurus') {
            const fX = Math.floor(d.x + Math.cos(d.heading || 0) * 1.8);
            const fY = Math.floor(d.y + Math.sin(d.heading || 0) * 1.8);
            const forwardTile = state.grid[fX]?.[fY]?.type;
            const currentTile = state.grid[Math.floor(d.x)]?.[Math.floor(d.y)]?.type;

            if (forwardTile === 'WATER' && !d.isDrinkingUntilFull && d.thirst > 35) {
              avoidYaw += bearToWater > 0 ? -1.4 : 1.4;
            } else if (currentTile === 'WATER' && !d.isDrinkingUntilFull) {
              avoidYaw += bearToWater > 0 ? -1.6 : 1.6;
            }
          } else if (d.subspecies === 'Plesiosaurus') {
            const fX = Math.floor(d.x + Math.cos(d.heading || 0) * 1.8);
            const fY = Math.floor(d.y + Math.sin(d.heading || 0) * 1.8);
            const forwardTile = state.grid[fX]?.[fY]?.type;
            const currentTile = state.grid[Math.floor(d.x)]?.[Math.floor(d.y)]?.type;
            if (forwardTile && forwardTile !== 'WATER' && forwardTile !== 'PUDDLE' && forwardTile !== 'NEST') {
              avoidYaw += bearToWater > 0 ? 1.8 : -1.8;
            } else if (currentTile && currentTile !== 'WATER' && currentTile !== 'PUDDLE' && currentTile !== 'NEST') {
              avoidYaw += bearToWater > 0 ? 2.0 : -2.0;
            }
          }
          // Steer toward whichever side ray has more clearance instead of always turning right (+1.6) into a circle!
          if (rayDistances[1] < 3.5) {
            avoidYaw += rayDistances[0] >= rayDistances[2] ? -1.1 : 1.1;
          }
          if (rayDistances[0] < 2.5) avoidYaw += 0.75;
          if (rayDistances[2] < 2.5) avoidYaw -= 0.75;

          const avoidScale = behaviorOverridden ? 0.32 : 0.85;
          finalYawRate += avoidYaw * avoidScale + (behaviorOverridden ? 0 : scentYaw);
        }
    }

    // Natural head gaze tracking audio/visual cues (for Live Controlled players, lock gaze strictly to player heading!)
    let targetGaze = d.heading || 0;
    if (!isPlayerControlled) {
      if (state.vocals && state.vocals.length > 0) {
        for (const v of state.vocals) {
          if (v.sourceId !== d.id && Math.hypot(v.x - d.x, v.y - d.y) < 16) {
            targetGaze = Math.atan2(v.y - d.y, v.x - d.x);
            break;
          }
        }
      } else if (threatDino && nearestThreat < 16) {
        targetGaze = Math.atan2(threatDino.y - d.y, threatDino.x - d.x);
      } else if (d.state === 'attacking' || d.state === 'eating') {
        targetGaze = (d.heading || 0);
      } else if (d.state === 'idle') {
        targetGaze = (d.heading || 0) + Math.sin(Date.now() * 0.002 + (d.x * 5)) * 0.45;
      }
    }

    const gazeDiff = normalizeAngle(targetGaze - (d.heading || 0));
    const clampedGazeDiff = Math.max(-Math.PI * 0.38, Math.min(Math.PI * 0.38, gazeDiff));
    const finalGaze = normalizeAngle((d.heading || 0) + clampedGazeDiff);
    if (d.gazeHeading === undefined || isPlayerControlled) d.gazeHeading = finalGaze;
    else d.gazeHeading = normalizeAngle(d.gazeHeading + normalizeAngle(finalGaze - d.gazeHeading) * 0.15);

    // Survival Thirst & Hunger cycles are handled authoritatively by processDinoSurvival() above.
    if (!behaviorOverridden && !d.isNapping && d.state !== 'sleeping') {
        // Neural Network Action
       if (actionActivation < -0.33) {
          d.state = "attacking";
          // We don't play hit sound here randomly anymore. We let the CombatEngine resolution trigger it if it connects.
          setThought(d, d.isMatriarch ? (d.species === 'carnivore' ? "Defending the pack territory!" : "Defending the herd!") : (d.species === 'carnivore' ? "Assisting the pack in combat." : "Defending the herd!"));
          // Combat Attack: strictly max 1 attack per second, checking species attack cone reach
          const now = Date.now();
          const canAttack = (!d.attackCooldown || d.attackCooldown <= 0) && (!d.lastAttackTime || (now - d.lastAttackTime >= 1000));
          if (canAttack && (d.species !== 'piscivore' || d.subspecies === 'Spinosaurus' || d.subspecies === 'Plesiosaurus')) {
             let primaryTarget: Dino | null = null;
             let minTargetDist = 999;
             const attackOrig = CombatEngine.getAttackOriginWorldPosition(d);
             const maxReach = Math.max(1.45, (d.size || 1) * 1.45);

             // Prioritize assigned threat if defending or in maternal fury
             if (d.maternalFuryTargetId) {
                const threat = state.dinos.find(o => o.id === d.maternalFuryTargetId && o.health > 0 && !areDinosInSameGroup(d, o));
                if (
                  threat &&
                  (Math.hypot(threat.x - d.x, threat.y - d.y) < maxReach ||
                    Math.hypot(threat.x - attackOrig.x, threat.y - attackOrig.y) <= 1.25)
                ) {
                   primaryTarget = threat;
                }
             }

             if (!primaryTarget) {
                // Fights only occur when necessary for survival (hunger), self-defense, or rival pack elimination
                const isHungryForKill = (d.hunger || 50) < (d.hungerThreshold || 65);
                const isPredator = d.species === 'carnivore' || d.subspecies === 'Spinosaurus';
                const isRivalCarnivoreThreat = (other: Dino) => isPredator && (other.species === 'carnivore' || other.subspecies === 'Spinosaurus') && !areDinosInSameGroup(d, other);
                const isSelfDefense = (other: Dino) => !areDinosInSameGroup(d, other) && (d.lastDamageTaken && d.lastDamageTaken > 0 && d.timeOutOfCombat !== undefined && d.timeOutOfCombat < 300);

                for (const other of state.dinos) {
                   if (other.id !== d.id && !areDinosInSameGroup(d, other) && other.species !== d.species && other.health > 0) {
                      const isSurvivalFight = (isPredator && isHungryForKill) || isSelfDefense(other) || isRivalCarnivoreThreat(other);
                      if (!isSurvivalFight) continue;

                      const dist = Math.min(
                        Math.hypot(other.x - d.x, other.y - d.y),
                        Math.hypot(other.x - attackOrig.x, other.y - attackOrig.y)
                      );
                      if (dist < maxReach && dist < minTargetDist) {
                         minTargetDist = dist;
                         primaryTarget = other;
                      }
                   }
                }
             }

             if (primaryTarget) {
                executeCombatStrike(d, primaryTarget, state, callbacks);
             }
          }
       } else if (actionActivation < 0.33) {
          // Anti-stagnation: keep AI dinosaurs actively patrolling/foraging instead of remaining permanently idle!
          const patrolTurn = Math.sin(((state.ticks || 0) * 0.015) + d.x * 0.7 + d.y * 0.5) * 0.45;
          finalYawRate += patrolTurn;
          finalThrottle = Math.max(finalThrottle, d.tier === 'hatchling' ? 0.28 : 0.56);
          d.state = "walking";
          setThought(d, d.isMatriarch ? (d.species === 'carnivore' ? "Patrolling and watching over the pack." : "Grazing and watching over the herd.") : (d.species === 'carnivore' ? "Patrolling near the pack matriarch." : "Grazing near the herd matriarch."));
       } else {
          // Intentional & Non-Spammy Vocalization + Hatchling/Juvenile Hunger Roar Intent:
          const isYoungDino = d.tier === 'hatchling' || d.tier === 'juvenile';
          const isYoungHungry = isYoungDino && (d.hunger ?? 100) < 75;
          const isEnemyNear = state.dinos.some(o => o.packId !== d.packId && o.health > 0 && Math.hypot(o.x - d.x, o.y - d.y) < 14);
          const isStandoff = d.state === 'standoff' || Boolean(d.standoffTargetId);
          const isAlphaRally = d.isMatriarch && Math.random() < 0.12;
          const hasIntentionalReason = isYoungHungry || isEnemyNear || isStandoff || isAlphaRally;
          const canRoar = (!d.vocalTimer || d.vocalTimer <= 0) && !d.isChargingRoar;

          if (!hasIntentionalReason || !canRoar) {
             d.state = "idle";
             setThought(d, d.isMatriarch ? (d.species === 'carnivore' ? "Resting and watching over the pack." : "Resting and watching over the herd.") : (d.species === 'carnivore' ? "Staying close to the pack matriarch." : "Staying close to the herd matriarch."));
          } else if (isYoungDino) {
             // Hatchlings and Juveniles express intent through their roar to say how hungry they are!
             const hPct = Math.round(d.hunger ?? 50);
             const hungerStatus = hPct < 30 ? 'STARVING' : hPct < 60 ? 'VERY HUNGRY' : 'HUNGRY';
             d.state = "roaring";
             d.vocalTimer = 540;
             (d as any).lastHungerRoarTime = Date.now();
             callbacks.playSound("roar", d.x, d.y);
             setThought(d, `Roaring to tell Matriarch & Defender how hungry I am (${hPct}% Hunger — ${hungerStatus})!`);
             if (!state.vocals) state.vocals = [];
             state.vocals.push({
                id: "vocal_" + Math.random(),
                x: d.x,
                y: d.y,
                heading: d.heading || 0,
                fovAngle: Math.PI * 1.5,
                radius: 0.2,
                maxRadius: 14,
                alpha: 0.9,
                sourceId: d.id,
                type: d.species,
                intention: 'hunger_call' as any,
                intensity: 1.0,
                isCharged: false
             });
             pushThrottledDinoText(state, d, 'young_roar', 12000, {
                id: `young_roar_${Date.now()}_${Math.random()}`,
                x: d.x,
                y: d.y - 0.5,
                text: `📢 ${d.tier.toUpperCase()} ROAR: ${hungerStatus}! (Hunger: ${hPct}%)`,
                color: hPct < 35 ? '#f87171' : '#facc15',
                timer: 95,
                maxTimer: 95,
                vy: -0.45,
                scale: 0.95,
             });
             // Trigger Matriarch / Defender response (whichever is closer goes to Juveniles first)
             const packMat = state.dinos.find(m => m.packId === d.packId && m.isMatriarch && m.health > 0);
             const packDef = state.dinos.find(m => m.packId === d.packId && m.role === 'defender' && !m.isMatriarch && m.health > 0);
             if (packMat && packDef) {
                const mDist = Math.hypot(packMat.x - d.x, packMat.y - d.y);
                const defDist = Math.hypot(packDef.x - d.x, packDef.y - d.y);
                const responder = mDist <= defDist ? packMat : packDef;
                responder.thought = `Heard ${d.tier} ${d.name}'s hunger call (${hPct}%)! Heading there first!`;
                if (responder === packDef && !packMat.carriedCorpse) {
                   packMat.postDefenseHunt = Math.max(packMat.postDefenseHunt || 0, 650);
                }
             }
          } else {
             const vocalIntention = isStandoff ? 'standoff' : (d.isMatriarch ? 'alpha_command' : (isEnemyNear ? 'threat' : 'rally'));
             const wantsCharged = (d.stamina || 100) > 35 && (d.isMatriarch || isStandoff || (isEnemyNear && Math.random() < 0.60));

             if (wantsCharged) {
                // STRONG & LONG-LASTING CHARGED ROAR (charges up to 3 seconds)
                d.isChargingRoar = true;
                d.roarChargeTimer = 0;
                d.roarIntention = vocalIntention;
                d.state = "idle";
                setThought(d, "Anchoring posture and charging resonant 3-second roar!");
             } else {
                // QUICK & WEAK VOCAL (short alert hiss / warning bark)
                d.state = "roaring";
                d.vocalTimer = 650; // 10+ seconds cooldown
                callbacks.playSound("roar", d.x, d.y);
                setThought(d, isEnemyNear ? "Quick warning hiss!" : "Brief communication call.");
                d.stamina = Math.max(0, (d.stamina || 100) - 6);

                if (!state.vocals) state.vocals = [];
                state.vocals.push({
                   id: "vocal_" + Math.random(),
                   x: d.x,
                   y: d.y,
                   heading: d.heading || 0,
                   fovAngle: 1.15,
                   radius: 0.15,
                   maxRadius: 7, // Quick weak roar dissipates quickly
                   alpha: 0.75,
                   sourceId: d.id,
                   type: d.species,
                   intention: vocalIntention,
                   intensity: 0.85,
                   isCharged: false
                });
             }
          }
          
          // Instinctual communication: Nearby AI pack members respond (NEVER hijack a live player!)
          for (const other of state.dinos) {
              if (other.id !== d.id && !isDinoPlayerControlled(other, serverNow) && other.packId === d.packId && other.state !== 'roaring') {
                  const dist = Math.hypot(other.x - d.x, other.y - d.y);
                  if (dist < 18) {
                      other.thought = "Heard pack call. Rallying to formation.";
                      if (d.isMatriarch) {
                          const packFollowers = state.dinos
                              .filter(p => p.packId === d.packId && !p.isMatriarch && p.id !== d.id)
                              .sort((a, b) => a.id.localeCompare(b.id));
                          const sIdx = Math.max(0, packFollowers.findIndex(f => f.id === other.id));
                          const side = (sIdx % 2 === 0) ? 1 : -1;
                          const tier = Math.floor(sIdx / 2);
                          const flankAngle = (d.heading || 0) + Math.PI + side * (0.42 + tier * 0.28);
                          const fDist = (2.6 + tier * 1.8) * Math.max(1.1, ((d.size || 1) + (other.size || 1)) * 0.55);
                          const slotX = d.x + Math.cos(flankAngle) * fDist;
                          const slotY = d.y + Math.sin(flankAngle) * fDist;
                          other.heading = Math.atan2(slotY - other.y, slotX - other.x);
                          (other as any).target = { x: slotX, y: slotY };
                          (other as any).rallyTargetTimer = 360;
                      }
                  }
              }
          }
       }
    }

    // Navigation towards assigned formation target (e.g. from Pack Rally Call or tactical orders)
    if (!isPlayerControlled && (d as any).target) {
        if ((d as any).rallyTargetTimer && (d as any).rallyTargetTimer > 0) {
            (d as any).rallyTargetTimer--;
        }
        const isActiveRally = ((d as any).rallyTargetTimer || 0) > 0;
        if (isActiveRally || nearestThreat > 12) {
            const targetPt = (d as any).target;
            const distToTgt = Math.hypot(targetPt.x - d.x, targetPt.y - d.y);
            const arriveDist = Math.max(1.1, (d.size || 1) * 0.85);
            if (distToTgt > arriveDist) {
                let bearToTgt = normalizeAngle(Math.atan2(targetPt.y - d.y, targetPt.x - d.x) - (d.heading || 0));
                finalYawRate = Math.max(-1, Math.min(1, bearToTgt * 2.2));
                finalThrottle = distToTgt > 2.8 ? 1.1 : 0.65;
                d.state = distToTgt > 2.8 ? 'running' : 'walking';
                setThought(d, "Responding to Pack Call — rallying to caller's position!");
            } else {
                (d as any).target = undefined;
                (d as any).rallyTargetTimer = 0;
                finalThrottle = 0;
                d.state = 'idle';
                setThought(d, "Arrived at Pack Call formation position.");
            }
        }
    }

    // Smart Pathing Around Visible Characters & Obstacles (AI only):
    // 1. Respect character size ONLY when the other character is inside this dinosaur's view cone.
    // 2. Instead of pushing backward (which causes AI to loop in circles), lock a consistent tangential bypass direction
    //    around the blocking character or terrain obstacle so the AI smoothly arcs around the problem toward its goal.
    const canBoidSeparate = d.tier === 'sub-adult' || d.tier === 'adult' || d.tier === 'elder' || d.tier === 'ancient';
    if (
        !isPlayerControlled &&
        !d.isNapping &&
        d.state !== 'sleeping' &&
        d.state !== 'eating' &&
        d.state !== 'drinking' &&
        d.state !== 'idle' &&
        finalThrottle > 0.05
    ) {
        if ((d as any).bypassSignTimer && (d as any).bypassSignTimer > 0) {
            (d as any).bypassSignTimer--;
        } else {
            (d as any).bypassSign = 0;
        }

        let closestBlockerAngle: number | null = null;
        let closestBlockerUrgency = 0;

        // Check characters inside our vision cone ONLY
        if (canBoidSeparate && d.subspecies !== 'Pterodactylus') {
            const sepScale = behaviorOverridden ? 0.58 : 0.92;
            const myVisionConeForRays = getCharacterVisionCone(d, state);
            for (const other of state.dinos) {
                if (other.id === d.id || other.health <= 0) continue;
                if (other.tier === 'hatchling' || other.tier === 'juvenile') continue;
                if (other.subspecies === 'Pterodactylus') continue;
                // Only respect character size when the other character is in our view cone!
                if (!isPointInVisionCone(other.x, other.y, myVisionConeForRays)) continue;

                const toOtherX = other.x - d.x;
                const toOtherY = other.y - d.y;
                const odist = Math.hypot(toOtherX, toOtherY);
                const clearanceRadius = ((d.size || 0.5) + (other.size || 0.5)) * 0.48 * sepScale + 0.45;

                if (odist < clearanceRadius && odist > 0.001) {
                    const urgency = (clearanceRadius - odist) / clearanceRadius;
                    if (urgency > closestBlockerUrgency) {
                        closestBlockerUrgency = urgency;
                        closestBlockerAngle = Math.atan2(toOtherY, toOtherX);
                    }
                }
            }
        }

        // Also check forward raycast terrain obstacle if center ray is blocked close ahead
        if (rayDistances[1] <= 3 && closestBlockerUrgency < 0.45) {
            closestBlockerUrgency = Math.max(closestBlockerUrgency, (4 - rayDistances[1]) / 3);
            closestBlockerAngle = d.heading || 0;
        }

        if (closestBlockerAngle !== null && closestBlockerUrgency > 0.02) {
            let bypassSign: number = (d as any).bypassSign || 0;
            if (bypassSign === 0) {
                // Pick the side with more clearance from left/right rays, or the side closer to our desired turn
                if (rayDistances[0] !== rayDistances[2]) {
                    bypassSign = rayDistances[2] > rayDistances[0] ? 1 : -1;
                } else {
                    const desiredHeading = (d.heading || 0) + finalYawRate * 0.5;
                    const rel = normalizeAngle(desiredHeading - closestBlockerAngle);
                    bypassSign = rel >= 0 ? 1 : -1;
                }
                (d as any).bypassSign = bypassSign;
                (d as any).bypassSignTimer = 42; // Lock bypass side for ~42 ticks so AI never oscillates or loops
            }

            // Compute tangent heading ~92 degrees around the blocker so the AI arcs cleanly around its perimeter
            const tangentHeading = closestBlockerAngle + bypassSign * (Math.PI * 0.52);
            const tangentDiff = normalizeAngle(tangentHeading - (d.heading || 0));
            const blendWeight = Math.min(0.85, 0.35 + closestBlockerUrgency * 0.55);
            finalYawRate = Math.max(
                -1.0,
                Math.min(1.0, finalYawRate * (1 - blendWeight) + Math.max(-1, Math.min(1, tangentDiff * 1.65)) * blendWeight)
            );
            finalThrottle = Math.max(finalThrottle, 0.52);
        }
    }

    // Live Sponsor Controller Real-Time Joystick & Stampede Override
    if (d.stampedeTimer && d.stampedeTimer > 0) {
        d.stampedeTimer = Math.max(0, d.stampedeTimer - 1);
    }

    if (isPlayerControlled) {
        const pvx = d.playerInputVx || 0;
        const pvy = d.playerInputVy || 0;
        const mag = Math.hypot(pvx, pvy);
        const isChargingHeavy = Boolean((d as any).isChargingHeavyAttack);
        const dashBoostActive = ((d as any).dashBoostTimer || 0) > 0;
        if (dashBoostActive) {
            (d as any).dashBoostTimer = Math.max(0, ((d as any).dashBoostTimer || 0) - 1);
        }

        if (mag > 0.04 || isChargingHeavy || dashBoostActive) {
            d.isRotationLocked = false;
            if (d.isNapping || d.state === 'sleeping') {
                d.isNapping = false;
                d.napDurationTicks = 0;
                d.sleepTimer = 0;
                d.isCrouchWalking = false; // Waking up by moving transitions cleanly to normal walking stance
                d.isLowerCoG = false;
            }
            let isInGreenForwardZone = true;
            const curSpeed = Math.hypot(d.vx || 0, d.vy || 0);
            const curTileType = state.grid[Math.floor(d.x)]?.[Math.floor(d.y)]?.type;
            const effectiveSpeedRatio = computeSmoothSteeringSpeedRatio(
                d,
                curTileType,
                state.weather === 'MONSOON',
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
                    finalYawRate = 0;
                    d.steeringZone = 'green';
                    d.facing = pvx >= 0 ? 1 : -1;
                } else {
                    // Use explicit joystick screen deflection angle when available so turning between 75ms network packets never shifts the stick angle
                    const angleDiff =
                        typeof (d as any).joyStickAngleRad === 'number' && Number.isFinite((d as any).joyStickAngleRad)
                            ? (d as any).joyStickAngleRad
                            : normalizeAngle(targetHeading - d.heading);
                    d.turnAngleDiffRad = angleDiff;
                    const absDiff = Math.abs(angleDiff);
                    const clampedMag = Math.min(1.0, mag);
                    const prevAbsDiff = typeof (d as any)._prevStickAbsRad === 'number' ? (d as any)._prevStickAbsRad : absDiff;
                    (d as any)._prevStickAbsRad = absDiff;

                    // Non-overlapping Green/Yellow state machine with hysteresis:
                    // - Inside the narrowest green core (<= 46°): always Green
                    // - Outside the widest stationary green boundary (> 68°): always Yellow
                    // - In the dynamic speed band (46°..68°):
                    //   * If already in Green, stay in Green as you accelerate UNLESS the player actively pushes the stick further outward past greenHalfAngleRad + 4°
                    //   * If already in Yellow, stay in Yellow until the player steers the stick back inside greenHalfAngleRad - 3°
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

                    // Progressive lateral turn rate:
                    // - Slightly moved left/right -> slow, fine-grained turning
                    // - Pushed all the way left/right (~90°+) -> fast 1.45x turning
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
                        // Yellow Turn Areas: faster turn rate when joystick is pushed all the way left/right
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
                finalYawRate = 0;
            }

            const isPteroGroundedWalk =
                (d.subspecies === 'Pterodactylus' || d.subspecies === 'Pteranodon') &&
                ((d as any).isFlying === false || Boolean(d.isCrouchWalking) || (d.stamina ?? 100) <= 0);
            const isPteroFlying =
                (d.subspecies === 'Pterodactylus' || d.subspecies === 'Pteranodon') &&
                !isPteroGroundedWalk &&
                (Boolean((d as any).isFlying) || (d.flightAltitude || 0) > 4);

            const hasExistingForwardMomentum = curSpeed > 0.004 || (d.runMomentum || 0) > 0.02;
            if (!isInGreenForwardZone && !d.isBackingUp && !isChargingHeavy && !dashBoostActive) {
                if (isPteroFlying) {
                    // Airborne Pterodactyl maintains forward cruising momentum while banking in the Yellow turn zone
                    d.runMomentum = Math.max(0.35, d.runMomentum || 0.35);
                } else if (hasExistingForwardMomentum) {
                    // Preserve forward momentum when turning into Yellow while already moving (decay gently in physics.ts)
                    d.runMomentum = Math.max(0, (d.runMomentum || 0) - 0.0025);
                } else {
                    d.isPlayerRunning = false;
                    d.runMomentum = 0;
                }
            }

            const isRunningActive = Boolean(
                (isInGreenForwardZone || isPteroFlying || hasExistingForwardMomentum) &&
                (d.isPlayerRunning || isChargingHeavy || dashBoostActive || (d.stampedeTimer && d.stampedeTimer > 0)) &&
                !d.anatomicalDamage?.limbFractured
            );
            if (isRunningActive && !isPteroGroundedWalk) {
                d.isCrouchWalking = false;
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
            const chargeLungeBoost = isChargingHeavy && isInGreenForwardZone
                ? Math.max(0.84, mag) * (0.98 + ((d as any).heavyAttackCharge || 0) * 0.22)
                : dashBoostActive
                ? 1.24
                : baseForwardThrottle;
            finalThrottle = Math.min(1.25, Math.max(baseForwardThrottle, chargeLungeBoost));
            d.state = isChargingHeavy
                ? 'attacking'
                : (isInGreenForwardZone || isPteroFlying || hasExistingForwardMomentum) && (isRunningActive || runMom >= 0.25)
                ? 'running'
                : 'walking';
        } else {
            // Joystick/keys released and not charging heavy attack: strictly zero throttle, velocity, momentum, and yaw rate so character stops immediately!
            finalThrottle = 0;
            finalYawRate = 0;
            d.turnAngleDiffRad = 0;
            d.steeringZone = 'green';
            (d as any)._smoothedSteeringSpeedRatio = 0;
            (d as any)._prevStickAbsRad = 0;
            d.angularVelocity = 0;
            d.runMomentum = 0;
            d.vx = 0;
            d.vy = 0;
            if (d.state !== 'attacking' && d.state !== 'roaring' && d.state !== 'eating' && d.state !== 'drinking') {
                if (!d.isNapping && d.state !== 'sleeping') {
                    d.state = 'idle';
                }
            } else if (!d.actionTimer || d.actionTimer <= 0) {
                d.actionTimer = 25;
            }
            if (d.actionTimer && d.actionTimer > 0) {
                d.actionTimer--;
                if (d.actionTimer <= 0 && !d.isNapping && d.state !== 'sleeping') {
                    d.state = 'idle';
                }
            }
        }

        // HOLD HEAVY ATTACK MODULATION:
        // Holding Attack past the hold timer continuously builds heavyAttackCharge up to 1.0, cocks the tail/head weapon,
        // and drains stamina while held. The attack executes when the player releases the button OR when stamina runs out!
        if ((d as any).isChargingHeavyAttack) {
            const onAttackCd =
                Boolean(d.grabTargetId) ||
                ((d.attackCooldown || 0) > 0) ||
                Boolean(d.actionCooldowns?.attack && d.actionCooldowns.attack > serverNow);

            if (onAttackCd) {
                (d as any).isChargingHeavyAttack = false;
                (d as any).heavyAttackCharge = 0;
            } else {
                (d as any).heavyAttackCharge = Math.min(1.0, ((d as any).heavyAttackCharge || 0.20) + 0.015 * asyncTickDelta);
                d.stamina = Math.max(0, (d.stamina ?? 100) - 0.16 * asyncTickDelta);
                const curCharge = (d as any).heavyAttackCharge || 0.25;
                const curVelocity = Math.hypot(d.vx || 0, d.vy || 0);
                const attackOrigin = CombatEngine.getAttackOriginWorldPosition(d);
                const attackProfile = attackOrigin.profile;
                const boneReach = 1.1; // Strict ~1 ground tile reach from the active attack bone

                const dinoHeading =
                    typeof d.heading === 'number' && !Number.isNaN(d.heading)
                        ? d.heading
                        : d.facing === -1
                            ? Math.PI
                            : 0;
                const attackFacingAngle =
                    attackProfile.boneType === 'tail'
                        ? typeof d.attackAimAngle === 'number' && !Number.isNaN(d.attackAimAngle)
                            ? d.attackAimAngle
                            : Math.atan2(Math.sin(dinoHeading + Math.PI), Math.cos(dinoHeading + Math.PI))
                        : dinoHeading;
                d.attackAimAngle = attackFacingAngle;

                // Only auto-execute on the server when stamina runs out from holding the charge!
                // Otherwise, remain cocked/charging until the player releases the Attack button (handled via attack_heavy).
                if ((d.stamina ?? 0) <= 2) {
                    const isInAttackDirection = (tx: number, ty: number) => {
                        const dx = tx - attackOrigin.x;
                        const dy = ty - attackOrigin.y;
                        if (Math.hypot(dx, dy) < 0.12) return true;
                        const angleTo = Math.atan2(dy, dx);
                        const diff = Math.atan2(Math.sin(angleTo - attackFacingAngle), Math.cos(angleTo - attackFacingAngle));
                        return Math.abs(diff) <= Math.PI * 0.48;
                    };

                    const getDistFromAttackBone = (tx: number, ty: number, defenderSize = 0.7) => {
                        const defenderRadius = Math.min(0.28, defenderSize * 0.25);
                        const boneDist = Math.max(0, Math.hypot(tx - attackOrigin.x, ty - attackOrigin.y) - defenderRadius);
                        const bodyEdgeDist = Math.max(
                            0,
                            Math.hypot(tx - d.x, ty - d.y) - ((d.size || 0.7) * 0.25 + defenderRadius)
                        );
                        return Math.min(boneDist, bodyEdgeDist);
                    };

                    let impactTarget: Dino | Critter | null = null;
                    let bestImpactDist = 999;

                    for (const other of state.dinos) {
                        if (other.id === d.id || other.health <= 0 || other.dead || other.state === 'dead') continue;
                        if (areDinosInSameGroup(d, other)) continue;
                        if (isAirborneOutOfReach(other) && d.subspecies !== 'Pterodactylus') continue;
                        if (!isInAttackDirection(other.x, other.y)) continue;
                        const dist = getDistFromAttackBone(other.x, other.y, other.size || 0.7);
                        if (dist <= boneReach && dist < bestImpactDist) {
                            bestImpactDist = dist;
                            impactTarget = other;
                        }
                    }

                    if (!impactTarget && state.critters) {
                        for (const c of state.critters) {
                            if (c.health <= 0) continue;
                            if (!isInAttackDirection(c.x, c.y)) continue;
                            const dist = getDistFromAttackBone(c.x, c.y, c.size || 0.35);
                            if (dist <= boneReach && dist < bestImpactDist) {
                                bestImpactDist = dist;
                                impactTarget = c;
                            }
                        }
                    }

                    (d as any).isChargingHeavyAttack = false;
                    (d as any).heavyAttackCharge = 0;
                    d.attackCooldown = 70;
                    if (!d.actionCooldowns) d.actionCooldowns = {};
                    d.actionCooldowns.attack = serverNow + 1800;
                    d.state = 'attacking';
                    d.lastAttackCone = {
                        originX: attackOrigin.x,
                        originY: attackOrigin.y,
                        angle: attackFacingAngle,
                        fovRad: attackProfile.boneType === 'tail' ? Math.PI * 0.80 : Math.PI * 0.72,
                        reachTiles: 1.0,
                        boneType: attackProfile.boneType,
                        isHeavy: true,
                        startedAt: serverNow,
                        expiresAt: serverNow + 680,
                    };

                    if (impactTarget) {
                        const canGrabWithHead = attackProfile.boneType === 'head';
                        executeCombatStrike(d, impactTarget, state, callbacks, (d.damage || 24) * (1.25 + curCharge * 0.55), {
                            allowGrab: canGrabWithHead,
                            isHeavyChargeImpact: true,
                            chargeRatio: curCharge,
                            impactVelocity: curVelocity,
                        });
                        d.lastAttackTime = Date.now();

                        if (canGrabWithHead && 'species' in impactTarget && impactTarget.health > 0 && !impactTarget.dead) {
                            d.grabTargetId = impactTarget.id;
                            d.grappleStage = 'locked';
                            d.grappleShakeCount = 0;
                            d.grabTimer = 240;
                            d.grappleTargetZone = d.grappleTargetZone || 'structural';
                            (impactTarget as Dino).grabbedById = d.id;
                        }
                    }

                    if (!state.combatTexts) state.combatTexts = [];
                    state.combatTexts.push({
                        id: generateId(),
                        targetDinoId: d.id,
                        x: d.x,
                        y: d.y - 0.5,
                        text: `⚡ STAMINA DEPLETED — RELEASED ${attackProfile.heavyAttackTitle.toUpperCase()} (${Math.round(curCharge * 100)}%)!`,
                        color: '#fbbf24',
                        timer: 65,
                        maxTimer: 65,
                        vy: 0.7,
                        offsetY: 0,
                        isCrit: true,
                    });
                }
            }
        }
    }

    // Characters shouldn't move while napping or sleeping:
    if (d.isNapping || d.state === 'sleeping') {
        finalThrottle = 0;
        finalYawRate = 0;
        d.vx = 0;
        d.vy = 0;
        d.angularVelocity = 0;
    }

    // AI Anti-Orbit & Stuck Task Watchdog:
    // Prevents AI dinosaurs from spinning in fast or slow circles in one spot or getting stuck on unreachable tasks
    if (!isPlayerControlled) {
        if (d.isNapping || d.state === 'sleeping' || d.isEggStage || d.role === 'incubating') {
            (d as any)._stuckTicks = 0;
            (d as any)._cumulativeYaw = 0;
            (d as any)._unstuckWalkTicks = 0;
            d.turnAngleDiffRad = 0;
        } else {
            if ((d as any)._unstuckWalkTicks && (d as any)._unstuckWalkTicks > 0) {
                (d as any)._unstuckWalkTicks--;
                if (!(d as any).waitingToLayEgg) {
                    const escapeHeading =
                        typeof (d as any)._unstuckHeading === 'number'
                            ? (d as any)._unstuckHeading
                            : d.heading || 0;
                    const diffToEscape = normalizeAngle(escapeHeading - (d.heading || 0));
                    finalYawRate = Math.max(-0.55, Math.min(0.55, diffToEscape * 1.1));
                    finalThrottle = 0.85;
                    d.state = 'walking';
                }
            }

            if (finalThrottle > 0.12 && d.state !== 'eating' && d.state !== 'drinking' && d.state !== 'roaring') {
                const anchorX = typeof (d as any)._stuckAnchorX === 'number' ? (d as any)._stuckAnchorX : d.x;
                const anchorY = typeof (d as any)._stuckAnchorY === 'number' ? (d as any)._stuckAnchorY : d.y;
                const movedFromAnchor = Math.hypot(d.x - anchorX, d.y - anchorY);

                if (movedFromAnchor > 1.65) {
                    (d as any)._stuckAnchorX = d.x;
                    (d as any)._stuckAnchorY = d.y;
                    (d as any)._stuckTicks = 0;
                    (d as any)._cumulativeYaw = 0;
                } else {
                    (d as any)._stuckAnchorX = anchorX;
                    (d as any)._stuckAnchorY = anchorY;
                    (d as any)._stuckTicks = ((d as any)._stuckTicks || 0) + 1;
                    (d as any)._cumulativeYaw = ((d as any)._cumulativeYaw || 0) + Math.abs(finalYawRate) * 0.085;

                    // If spinning in place (> 4.8 rad accumulated yaw in < 1.65 tiles) or stuck for > 85 AI ticks (~2.8s):
                    if ((d as any)._cumulativeYaw > 4.8 || (d as any)._stuckTicks > 85) {
                        (d as any)._stuckTicks = 0;
                        (d as any)._cumulativeYaw = 0;
                        (d as any)._stuckAnchorX = d.x;
                        (d as any)._stuckAnchorY = d.y;

                        // Clear stale or unreachable task targets that caused the circular loop
                        (d as any).target = undefined;
                        (d as any).rallyTargetTimer = 0;
                        d.targetFood = undefined;
                        d.activeHuntTarget = undefined;
                        d.postDefenseHunt = 0;
                        (d as any)._forageWaypoint = undefined;

                        // Pick a clean tangent heading toward the habitable caldera floor (radius ~14 from center)
                        const cx = GRID_SIZE / 2;
                        const cy = GRID_SIZE / 2;
                        const angleToCenter = Math.atan2(cy - d.y, cx - d.x);
                        const distToCenter = Math.hypot(d.x - cx, d.y - cy);
                        const escapeOffset = (Math.random() < 0.5 ? 1 : -1) * (0.75 + Math.random() * 0.45);
                        const newEscapeHeading =
                            distToCenter < 9.5
                                ? normalizeAngle(angleToCenter + Math.PI + escapeOffset * 0.5)
                                : normalizeAngle(angleToCenter + escapeOffset);

                        (d as any)._unstuckHeading = newEscapeHeading;
                        (d as any)._unstuckWalkTicks = 36;
                        finalYawRate = Math.max(-0.5, Math.min(0.5, normalizeAngle(newEscapeHeading - (d.heading || 0))));
                        finalThrottle = 0.85;
                        d.state = 'walking';
                    }
                }
            } else {
                (d as any)._stuckTicks = 0;
                (d as any)._cumulativeYaw = 0;
                (d as any)._stuckAnchorX = d.x;
                (d as any)._stuckAnchorY = d.y;
            }

            // Provide accurate turnAngleDiffRad for AI so PhysicsEngine uses smooth green/yellow arc turning instead of spinning in place
            d.turnAngleDiffRad = Math.max(-1.05, Math.min(1.05, finalYawRate * 0.68));
        }
    }

    // Physics Engine Integration
    const tX = Math.floor(d.x);
    const tY = Math.floor(d.y);
    const currentTileType = state.grid[tX]?.[tY]?.type;
    const isMonsoonWeather =
      state.weather === 'FLOOD' || state.weather === 'MONSOON' || state.weather === 'STORM';
    const prevHeadingForInput = typeof d.heading === 'number' ? d.heading : 0;
    PhysicsEngine.updateDinoPhysics(d, finalYawRate, finalThrottle, currentTileType, isMonsoonWeather, state.grid);
    if (isPlayerControlled && typeof d.heading === 'number') {
        const curPvx = d.playerInputVx || 0;
        const curPvy = d.playerInputVy || 0;
        if (Math.hypot(curPvx, curPvy) > 0.04) {
            const deltaH = normalizeAngle(d.heading - prevHeadingForInput);
            if (Math.abs(deltaH) > 0.0001) {
                const cosD = Math.cos(deltaH);
                const sinD = Math.sin(deltaH);
                d.playerInputVx = curPvx * cosD - curPvy * sinD;
                d.playerInputVy = curPvx * sinD + curPvy * cosD;
            }
        }
    }

    if (d.isNapping || d.state === 'sleeping') {
        d.vx = 0;
        d.vy = 0;
        d.angularVelocity = 0;
    }
    
    const currentSpeed = Math.hypot(d.vx || 0, d.vy || 0);

    // Herbivores strictly eat 3D grass and flora vegetation objects (never the 2D floor tile)
    if (d.species === 'herbivore' && !isActivelyPlayerControlled && currentSpeed > 0.008 && (d.hunger || 50) < 95) {
        const missingGrazing = Math.max(0, 100 - (d.hunger || 50));
        if (missingGrazing > 0) {
            const nearGrazingFlora = PhysicsEngine.getTreesNear(state.trees, d.x, d.y, 1);
            const grazeDist = Math.max(1.15, (d.size || 1) * 0.95);
            for (let gi = 0; gi < nearGrazingFlora.length; gi++) {
                const gf = nearGrazingFlora[gi];
                if (!gf || gf.isBroken || (gf.calories ?? 0) <= 0) continue;
                if (gf.type !== 'grass' && gf.type !== 'clover' && gf.type !== 'flower' && gf.type !== 'fern') continue;
                if (Math.hypot(gf.x - d.x, gf.y - d.y) <= grazeDist) {
                    const mouthful = Math.min(0.28, gf.calories || 0, missingGrazing);
                    gf.calories = Math.max(0, (gf.calories || 0) - mouthful);
                    d.hunger = Math.min(100, (d.hunger || 50) + mouthful);
                    d.isGrazing = true;
                    if (gf.calories <= 0) {
                        gf.growthStage = 0;
                        gf.isBroken = true;
                        gf.brokenAt = 0;
                    }
                    break;
                }
            }
        }
    }
    // Update authoritative flightAltitude for Pterodactylus:
    // - Flying requires moving forward to maintain lift; stopping movement stops flapping and causes descent to the ground!
    // - Maintaining low forward speed (0.0065 <= currentSpeed < 0.021) holds Low Flight / Water Skimming (altitude ~12),
    //   allowing attacks on ground units & skimming water, but risking a crash if hitting rocks or trees!
    // - Maintaining full forward speed (currentSpeed >= 0.021) climbs to High Flight (altitude ~46), where only other flyers can be hit.
    const isPterodactyl = d.species === 'piscivore' && d.subspecies === 'Pterodactylus';
    if (isPterodactyl) {
        const inTakeoffGrace = Boolean((d as any).takeoffGraceUntil && serverNow < (d as any).takeoffGraceUntil);
        const inFlightToggleCooldown = Boolean((d as any).flightCooldownUntil && serverNow < (d as any).flightCooldownUntil);
        if (!isActivelyPlayerControlled) {
            if ((d.stamina ?? 100) <= 8 || d.isExhausted || (d.groundedTimer && d.groundedTimer > 0)) {
                if ((d as any).isFlying !== false) {
                    (d as any).flightCooldownUntil = serverNow + 2200;
                }
                (d as any).isFlying = false;
                d.isCrouchWalking = true;
            } else if (!inFlightToggleCooldown && ((d as any).isFlying === false || d.isCrouchWalking) && (d.stamina ?? 100) >= 48 && !d.isNapping && d.state !== 'sleeping' && d.state !== 'eating' && d.state !== 'drinking') {
                d.stamina = Math.max(0, (d.stamina ?? 100) - 10);
                (d as any).isFlying = true;
                (d as any).takeoffGraceUntil = serverNow + 3400;
                (d as any).flightCooldownUntil = serverNow + 4500;
                (d as any).lowSpeedFlightTicks = 0;
                d.isCrouchWalking = false;
            } else if ((d as any).isFlying === undefined) {
                (d as any).isFlying = !d.isCrouchWalking && (d.stamina ?? 100) > 15;
            }
        } else if ((d.stamina ?? 100) <= 0 || (d.groundedTimer && d.groundedTimer > 0)) {
            if ((d as any).isFlying !== false) {
                (d as any).flightCooldownUntil = serverNow + 2400;
            }
            (d as any).isFlying = false;
            d.isCrouchWalking = true;
            d.isLowerCoG = true;
        }

        const minLiftSpeed = 0.0032;
        const highFlightSpeed = 0.020;
        const wantsFlight =
            !d.isEggStage &&
            !d.isNapping &&
            (d.stamina ?? 100) > 0 &&
            !(d.groundedTimer && d.groundedTimer > 0) &&
            (d as any).isFlying !== false &&
            !d.isCrouchWalking &&
            d.state !== 'sleeping' &&
            d.state !== 'eating' &&
            d.state !== 'drinking';

        if (!wantsFlight) {
            (d as any).isFlying = false;
            (d as any).lowSpeedFlightTicks = 0;
            d.flightAltitude = Math.max(0, (d.flightAltitude || 0) - 1.2);
            if (d.flightAltitude < 0.8) d.flightAltitude = 0;
        } else if (currentSpeed < minLiftSpeed && !inTakeoffGrace) {
            (d as any).lowSpeedFlightTicks = ((d as any).lowSpeedFlightTicks || 0) + 1;
            // Require ~1.2 seconds (72 ticks) of continuous stall before descending so brief turns never cause up-and-down bouncing!
            if ((d as any).lowSpeedFlightTicks >= 72) {
                d.flightAltitude = Math.max(0, (d.flightAltitude || 0) - 0.95);
                if ((d.flightAltitude || 0) <= 2.0) {
                    d.flightAltitude = 0;
                    (d as any).isFlying = false;
                    (d as any).flightCooldownUntil = serverNow + 3500;
                    (d as any).lowSpeedFlightTicks = 0;
                    d.isCrouchWalking = true;
                    d.isLowerCoG = true;
                    if (isActivelyPlayerControlled) {
                        pushThrottledDinoText(state, d, 'ptero_landed', 5000, {
                            x: d.x,
                            y: d.y,
                            text: `🦅 LOST AIRSPEED — LANDED ON GROUND`,
                            color: '#94a3b8',
                            timer: 130,
                            maxTimer: 130,
                            vy: 0.28,
                            offsetY: 0,
                        });
                    }
                }
            }
        } else {
            // Actively moving while flying:
            // Low forward movement (minLiftSpeed .. highFlightSpeed) -> Low Flight / Water Skimming (alt ~12)
            // High forward movement (>= highFlightSpeed) -> High Soaring Flight (alt ~46)
            (d as any).isFlying = true;
            (d as any).lowSpeedFlightTicks = 0;
            const targetAlt = currentSpeed >= highFlightSpeed ? 46 : 12;
            d.flightAltitude = (d.flightAltitude ?? targetAlt) + (targetAlt - (d.flightAltitude ?? targetAlt)) * 0.09;
        }

        // CRASH CHECK WHILE LOW FLYING OR SKIMMING WATER (4 < flightAltitude <= 18):
        // Hitting hard obstacles (rocks, cliffs, trees, logs) while low flying causes a crash.
        // Skip during takeoffGraceUntil and enforce a per-dino crash cooldown so AI never crash-loops!
        const curAlt = d.flightAltitude || 0;
        const crashCooldownMs = isActivelyPlayerControlled ? 5000 : 12000;
        const lastCrashMs = Number((d as any).lastLowFlightCrashMs || 0);
        const canCrashNow = !inTakeoffGrace && serverNow - lastCrashMs >= crashCooldownMs;
        if (canCrashNow && curAlt > 4 && curAlt <= 18 && currentSpeed > 0.005) {
            const hitRockTile = currentTileType === 'ROCK' || currentTileType === 'CRATER';
            let hitHardTreeOrRock = false;
            if (!hitRockTile && state.trees) {
                const nearbyCrashTrees = PhysicsEngine.getTreesNear(state.trees, d.x, d.y, 1);
                for (let ti = 0; ti < nearbyCrashTrees.length; ti++) {
                    const tr = nearbyCrashTrees[ti];
                    const dx = tr.x - d.x;
                    if (dx > 1.35 || dx < -1.35) continue;
                    const dy = tr.y - d.y;
                    if (dy > 1.35 || dy < -1.35) continue;
                    const trType = String(tr.type);
                    const isHardObstacle =
                        trType === 'pine' ||
                        trType === 'oak' ||
                        trType === 'birch' ||
                        trType === 'ancient_tree' ||
                        trType === 'wide_canopy' ||
                        trType === 'dead_tree' ||
                        trType === 'fallen_tree' ||
                        trType === 'hollow_log' ||
                        trType === 'tree' ||
                        trType === 'palm' ||
                        trType === 'rock' ||
                        trType === 'boulder';
                    if (isHardObstacle) {
                        const hitRadius = Math.max(0.52, (tr.size || 0.8) * 0.45);
                        if (Math.hypot(dx, dy) <= hitRadius) {
                            hitHardTreeOrRock = true;
                            break;
                        }
                    }
                }
            }
            if (hitRockTile || hitHardTreeOrRock) {
                (d as any).lastLowFlightCrashMs = serverNow;
                (d as any).isFlying = false;
                d.isCrouchWalking = true;
                d.isLowerCoG = true;
                d.flightAltitude = 0;
                d.groundedTimer = isActivelyPlayerControlled ? 150 : 360;
                (d as any).flightCooldownUntil = serverNow + (isActivelyPlayerControlled ? 3000 : 7500);
                d.dazedTimer = Math.max(d.dazedTimer || 0, 150);
                d.isPlayerRunning = false;
                d.runMomentum = 0;
                d.vx = -Math.cos(d.heading || 0) * 0.018;
                d.vy = -Math.sin(d.heading || 0) * 0.018;
                d.x = Math.max(1, Math.min(GRID_SIZE - 2, d.x + d.vx * 4));
                d.y = Math.max(1, Math.min(GRID_SIZE - 2, d.y + d.vy * 4));
                if (!isActivelyPlayerControlled) {
                    // Turn AI Pterodactylus away from the tree/rock so it clears obstacles before retrying flight
                    d.heading = normalizeAngle((d.heading || 0) + Math.PI * 0.85);
                }
                d.stamina = Math.max(0, (d.stamina ?? 100) - 18);
                d.health = Math.max(1, d.health - Math.round((d.maxHealth || 120) * 0.06));
                callbacks.playSound('hit_hard', d.x, d.y);
                pushThrottledDinoText(state, d, 'ptero_crash', isActivelyPlayerControlled ? 4500 : 14000, {
                    x: d.x,
                    y: d.y - 0.3,
                    text: isActivelyPlayerControlled
                        ? `💥 CRASHED WHILE LOW FLYING! (GROUNDED & DAZED)`
                        : `💥 CRASHED!`,
                    color: '#ef4444',
                    timer: 80,
                    maxTimer: 80,
                    vy: 0.7,
                    offsetY: 0,
                    isCrit: isActivelyPlayerControlled,
                });
            }
        }
    } else {
        d.flightAltitude = 0;
    }
    const isFlyingPterodactyl = isPterodactyl && (d.flightAltitude || 0) > 4;

    if (!isFlyingPterodactyl && currentSpeed > 0.008) {
        const footstepCadenceMs = Math.max(290, Math.min(720, Math.round(520 / Math.max(0.45, currentSpeed * 28))));
        const lastStepAudioMs = (d as any)._lastFootstepAudioMs || 0;
        if (serverNow - lastStepAudioMs >= footstepCadenceMs) {
            (d as any)._lastFootstepAudioMs = serverNow;
            let ftype = (d.mass || 1000) >= 2400 ? 'footstep_large' : 'footstep_small';
            if (currentTileType === 'MUD') ftype = 'footstep_mud';
            else if (currentTileType === 'WATER' || currentTileType === 'PUDDLE') ftype = 'footstep_water';
            else if (currentTileType === 'ROCK') ftype = 'footstep_rock';
            else if (currentTileType === 'JUNGLE') ftype = 'footstep_bush';
            callbacks.playSound(ftype, d.x, d.y);
        }
    }
    
    // Spawn footprints & trails periodically (NEVER while Pterodactylus is flying!)
    if (!isFlyingPterodactyl && currentSpeed > 0.01 && Math.random() < 0.16) {
        const isQuadruped =
            d.subspecies === 'Triceratops' ||
            d.subspecies === 'Stegosaurus' ||
            d.subspecies === 'Ankylosaurus' ||
            d.subspecies === 'Brachiosaurus';
        const gaitType: 'bipedal' | 'quadrupedal' = isQuadruped ? 'quadrupedal' : 'bipedal';
        const nextStrideSide: -1 | 1 = (d as any)._strideSide === 1 ? -1 : 1;
        (d as any)._strideSide = nextStrideSide;

        const headingRad = d.heading || 0;
        const perpAngle = headingRad + Math.PI / 2;
        const dinoScale = Math.max(0.45, d.size || 1.0);
        // Lateral stride offset perpendicular to heading so left/right tracks alternate cleanly
        const lateralDist = (isQuadruped ? 0.16 : 0.12) * Math.min(1.6, Math.max(0.65, dinoScale)) * nextStrideSide;
        const trackX = d.x + Math.cos(perpAngle) * lateralDist;
        const trackY = d.y + Math.sin(perpAngle) * lateralDist;
        const fpLifetime = currentTileType === 'MUD' ? 240 : (currentTileType === 'PUDDLE' ? 90 : 150);

        state.footprints.push({
            id: `fp_${Math.random()}`,
            x: trackX,
            y: trackY,
            time: fpLifetime,
            maxTime: fpLifetime,
            angle: headingRad,
            size: dinoScale,
            isCarnivore: d.species === 'carnivore',
            subspecies: d.subspecies,
            gait: gaitType,
            strideSide: nextStrideSide,
        });
        if (state.footprints.length > 45) {
            state.footprints.shift();
        }
        
        // Dinosaurs lay down trackway trails that mask grass tiles to expose dirt underneath
        if (currentTileType !== 'WATER' && currentTileType !== 'PUDDLE' && Math.random() < 0.22) {
            state.trails.push({
                x: trackX,
                y: trackY,
                alpha: 0.88,
                type: d.species,
                size: dinoScale,
                angle: headingRad,
                subspecies: d.subspecies,
                gait: gaitType,
                strideSide: nextStrideSide,
            });
            // Keep trails bounded so it doesn't leak memory indefinitely
            if (state.trails.length > 45) {
                state.trails.shift();
            }
        }
    }
    
    // Boundary edge physics and Herd migration
    if (d.species === 'carnivore' || (d.species === 'piscivore' && d.subspecies === 'Plesiosaurus')) {
        const centerX = GRID_SIZE / 2;
        const centerY = GRID_SIZE / 2;
        const distToCenter = Math.hypot(d.x - centerX, d.y - centerY);
        const craterRadius = GRID_SIZE / 2 - 4;
        
        if (distToCenter > craterRadius) {
            // Push towards center away from steep edge
            if (currentSpeed > 0.5) callbacks.playSound("hit_hard", d.x, d.y); // Only play hit if bouncing hard
            const angleToCenter = Math.atan2(centerY - d.y, centerX - d.x);
            
            // Override physics immediately
            d.heading = angleToCenter;
            d.vx = (d.vx || 0) + Math.cos(angleToCenter) * 0.2;
            d.vy = (d.vy || 0) + Math.sin(angleToCenter) * 0.2;
            
            setThought(d, "The steep crater wall is impassable.", true);
        }
        d.x = Math.max(0.1, Math.min(GRID_SIZE - 0.1, d.x));
        d.y = Math.max(0.1, Math.min(GRID_SIZE - 0.1, d.y));
    } else if (d.species === 'piscivore' && d.subspecies === 'Pterodactylus') {
        // High flyers can roost on crater rim
        d.x = Math.max(1.0, Math.min(GRID_SIZE - 2.0, d.x));
        d.y = Math.max(1.0, Math.min(GRID_SIZE - 2.0, d.y));
    } else if (isPlayerControlled || d.isLiveControlled || Boolean(d.possessedByControllerId)) {
        // Keep live-controlled characters strictly inside the playable crater bounds (never migrate off map!)
        d.x = Math.max(0.5, Math.min(GRID_SIZE - 0.5, d.x));
        d.y = Math.max(0.5, Math.min(GRID_SIZE - 0.5, d.y));
    } else {
        // AI Herbivores (Herds) can migrate off map
        if (d.y < -1 || d.y > GRID_SIZE + 1 || d.x < -1 || d.x > GRID_SIZE + 1) {
            // They have exited the map, save to migratingHerd using exact ID lookup (never stale index)
            if (!state.migratingHerd) state.migratingHerd = [];
            state.migratingHerd.push(d);
            const migIdx = state.dinos.findIndex((other) => other.id === d.id);
            if (migIdx !== -1) {
                state.dinos.splice(migIdx, 1);
            }
            continue; // Go to next dino
        }
    }
    
    // Faster growth rates across all 6 growth stages (including steady Elder Ring 4 progression and softcap growth beyond Elder into Ancient One!)
    const progress = (d.age || 0) / (d.maxAge || 20000);
    let ageInc = 0.24 * asyncTickDelta;
    if (progress < 0.33) ageInc = 0.34 * asyncTickDelta;
    else if (progress < 0.66) ageInc = 0.26 * asyncTickDelta;
    else if (progress < 0.88) ageInc = 0.20 * asyncTickDelta;
    else if (progress < 1.0) ageInc = 0.28 * asyncTickDelta;
    else {
      // Softcap growth beyond Elder (Ancient One stage): continues growing with diminishing returns
      const extraAgeRatio = Math.max(0, progress - 1.0);
      ageInc = (0.11 * asyncTickDelta) / (1.0 + extraAgeRatio * 1.6);
    }
    
    // Diet quality boosts growth modestly
    const dietBonus = 1 + (Math.min(4, d.dietQuality || 0) * 0.18);
    const sessionExpMult = Math.max(1.0, Math.min(3.5, d.expMultiplier || 1.0));

    // Allow softcap growth beyond maxAge (capped at 3.5x maxAge) so Elders ascend to Ancient One and keep softcap growing!
    d.age = Math.min((d.maxAge || 20000) * 3.5, (d.age || 0) + (ageInc * dietBonus * sessionExpMult));

    // If Defender or Pack Member is following a wandering Matriarch that hasn't built her nest yet, stay near her
    if (!d.isMatriarch && d.wanderingIn && !d.homeNest && !isPlayerControlled) {
      const packMat = state.dinos.find((m) => m.packId === d.packId && m.isMatriarch && m.health > 0);
      if (packMat) {
        if (packMat.homeNest) {
          d.homeNest = { x: packMat.homeNest.x, y: packMat.homeNest.y };
          d.wanderingIn = false;
        } else {
          const distToMat = Math.hypot(packMat.x - d.x, packMat.y - d.y);
          if (distToMat > 3.2) {
            const ang = Math.atan2(packMat.y - d.y, packMat.x - d.x);
            d.heading = ang;
          }
        }
      }
    }

    // --- Gestation System & Nest Egg Replenishment ---
    if (d.isMatriarch && !d.wanderingIn) {
        if (d.gestation === undefined) d.gestation = 0;
        const existingPackEggs = state.eggs.filter((e) => e.packId === d.packId).length;
        const clutchProfile = getSpeciesScientificClutchInfo(d.subspecies, d.species);

        // When a nest has 0 available eggs, accelerate gestation (~35-45 seconds) so Live Players can watch the loading bar and hatch an egg!
        const baseGestSpeed = existingPackEggs === 0
            ? (d.species === 'carnivore' ? 0.036 : d.species === 'piscivore' ? 0.040 : 0.046)
            : (d.species === 'carnivore' ? 0.006 : d.species === 'piscivore' ? 0.008 : 0.012);

        // Enforce group member cap based on species, available diet, and sponsor gift boosts
        const activePackMembers = state.dinos.filter(
            (member) => member.packId === d.packId && member.health > 0 && !member.dead
        ).length;
        const capInfo = getPackMemberCap(state, d.packId, d.subspecies, d.species);
        const hasCapacityForMoreMembers = activePackMembers + existingPackEggs < capInfo.totalCap;
        // Always allow laying at least one standby clutch when the nest has 0 eggs (held at nest if AI pack is at cap so Live Controllers can spawn as the Matriarch's egg)
        const canLayStandbyNestEgg = existingPackEggs === 0 || hasCapacityForMoreMembers;

        // Advance gestation for the next egg batch once the current egg batch is empty
        if (existingPackEggs === 0 && canLayStandbyNestEgg) {
            d.gestation = Math.min(100, d.gestation + baseGestSpeed * dietBonus * asyncTickDelta);
        }

        // Sync gestation progress & ETA onto the nest object for Live Player Character Selection UI
        const packNest = state.nests
            ? state.nests.find(
                (n) =>
                    (d.packId && n.packId === d.packId) ||
                    (!d.packId && !n.packId && n.subspecies === d.subspecies)
              )
            : undefined;
        if (packNest) {
            (packNest as any).gestationProgress = Math.min(100, Math.max(0, d.gestation));
            const remainingPct = Math.max(0, 100 - d.gestation);
            const ratePerSec = Math.max(0.2, baseGestSpeed * dietBonus * 60);
            (packNest as any).gestationEtaSeconds = canLayStandbyNestEgg ? Math.ceil(remainingPct / ratePerSec) : 0;
            (packNest as any).groupMemberCount = activePackMembers;
            (packNest as any).groupMemberCap = capInfo.totalCap;
            (packNest as any).waitingToLayEgg = Boolean(
                d.gestation >= 100 && existingPackEggs === 0 && canLayStandbyNestEgg
            );
        }

        if (d.gestation >= 100 && existingPackEggs === 0 && canLayStandbyNestEgg) {
            d.gestation = 100;
            (d as any).waitingToLayEgg = true;
            if (packNest) {
                (packNest as any).waitingToLayEgg = true;
            }

            // Scientifically backed clutch laying for all species (Carnivores, Piscivores, Herbivores)
            if (!d.homeNest && packNest) {
                d.homeNest = getNestCenter(packNest);
            } else if (!d.homeNest && d.species === 'herbivore') {
                const nx = Math.floor(d.x);
                const ny = Math.floor(d.y);
                const dims = getNestDimensionsForSpecies(d.subspecies, d.species);
                d.homeNest = { x: nx + 0.5, y: ny + 0.5 };
                for (let dx = 0; dx < dims.width; dx++) {
                  for (let dy = 0; dy < dims.height; dy++) {
                    const tx = nx + dx;
                    const ty = ny + dy;
                    if (state.grid && state.grid[tx] && state.grid[tx][ty] && state.grid[tx][ty].type !== 'WATER') {
                      state.grid[tx][ty].type = 'NEST';
                      state.grid[tx][ty].z = 0;
                    }
                  }
                }
                if (!state.nests) state.nests = [];
                state.nests.push({ x: nx, y: ny, width: dims.width, height: dims.height, packId: d.packId, packHue: d.packHue, species: d.species, subspecies: d.subspecies, category: 'herbivore' });
            }

            // Require the living Matriarch to reach her Home Nest (<= 3.6 tiles) or complete a 3-second ready-to-lay failsafe before placing the egg clutch!
            (d as any).waitingToLayTicks = ((d as any).waitingToLayTicks || 0) + 1;
            const distToNestToLay = d.homeNest
                ? Math.hypot(d.homeNest.x - d.x, d.homeNest.y - d.y)
                : 999;

            if (d.homeNest && (distToNestToLay <= 3.6 || (d as any).waitingToLayTicks >= 180)) {
                d.gestation = 0;
                (d as any).waitingToLayEgg = false;
                (d as any).waitingToLayTicks = 0;
                d.incubationProgress = 0;
                if (packNest) {
                    (packNest as any).gestationProgress = 0;
                    (packNest as any).gestationEtaSeconds = 0;
                    (packNest as any).waitingToLayEgg = false;
                }
                const completedGestations = (d as any).completedGestations || 0;
                const dietQualityRatio = Math.min(1, Math.max(0, (d.dietQuality || 0) / 4.0));
                const matriarchGrowthRatio = Math.min(1, Math.max(0.25, (d.age || 0) / (d.maxAge || 20000)));
                const combinedClutchScore = dietQualityRatio * 0.65 + matriarchGrowthRatio * 0.35;

                // Lay a full research-backed paleontological clutch scaled by diet quality & remaining nest capacity
                const existingPackEggs = state.eggs.filter((egg) => egg.packId === d.packId).length;
                const desiredBatch = Math.max(
                    clutchProfile.minEggs,
                    Math.min(
                        clutchProfile.maxEggs,
                        Math.round(
                            clutchProfile.minEggs +
                                combinedClutchScore * (clutchProfile.maxEggs - clutchProfile.minEggs)
                        )
                    )
                );
                const numEggsToLay = Math.max(
                    1,
                    Math.min(desiredBatch, Math.max(1, clutchProfile.maxEggs - existingPackEggs))
                );
                (d as any).completedGestations = completedGestations + 1;

                const category =
                    d.subspecies === 'Pterodactylus' || d.subspecies === 'Pteranodon'
                        ? 'flyer'
                        : d.subspecies === 'Plesiosaurus'
                        ? 'lake_dweller'
                        : d.species;
                const eggPositions = computeClutchEggPositions(
                    d.homeNest.x,
                    d.homeNest.y,
                    category,
                    numEggsToLay,
                    clutchProfile.arrangement,
                    d.subspecies
                );
                const clutchGenome = DreamcatcherDNASystem.sampleClutchGenome(d, (d as any).matriarchMemoryPool);

                for (let eIdx = 0; eIdx < eggPositions.length; eIdx++) {
                    const pos = eggPositions[eIdx];
                    // 45s to 75s staggered incubation window: TikTok players can claim any egg, and unclaimed eggs auto-hatch as AI packmates!
                    const organicHatchTicks = 2700 + eIdx * 240 + Math.floor(Math.random() * 480);
                    state.eggs.push({
                        id: "egg_" + generateId(),
                        x: pos.x,
                        y: pos.y,
                        species: d.species,
                        subspecies: d.subspecies,
                        size: getSpeciesRealisticEggSize(d.subspecies, d.species),
                        timer: organicHatchTicks,
                        maxTimer: organicHatchTicks,
                        supporter: getNextEggSupporter(state),
                        packId: d.packId,
                        packHue: d.packHue,
                        packPattern: d.packPattern,
                        matriarchMemoryPool: d.matriarchMemoryPool,
                        autoHatchAsAI: true,
                        ...(() => {
                            const t = generateRandomTraits();
                            return { traits: t, ...getThresholds(t) };
                        })(),
                        ...clutchGenome,
                    } as any);
                }
                if (!state.combatTexts) state.combatTexts = [];
                state.combatTexts.push({
                    id: `egg_laid_${Date.now()}_${Math.random()}`,
                    x: d.homeNest.x,
                    y: d.homeNest.y - 0.5,
                    text: `🥚 MATRIARCH LAID ${eggPositions.length} EGG${eggPositions.length > 1 ? 'S' : ''}!`,
                    color: '#fbbf24',
                    timer: 95,
                    maxTimer: 95,
                    vy: -0.45,
                    scale: 1.05,
                });
                callbacks.addLog(
                    `🥚 EGG CLUTCH LAID: Matriarch ${d.name} (${d.subspecies}) placed ${eggPositions.length} incubated egg${eggPositions.length > 1 ? 's' : ''} in the Home Nest!`,
                    'success',
                    { type: 'egg', x: d.homeNest.x, y: d.homeNest.y, subspecies: d.subspecies }
                );
            }
        } else {
            (d as any).waitingToLayEgg = false;
            (d as any).waitingToLayTicks = 0;
            if (packNest) {
                (packNest as any).waitingToLayEgg = false;
            }
        }
    }

    // Update tier and size using unified computeDinoOntogeneticSize (matches AI and Live Controller characters!)
    const oldTier = d.tier;
    const newProgress = d.age / (d.maxAge || 20000);
    if (d.growthSurgeTimer && d.growthSurgeTimer > 0) {
      d.growthSurgeTimer = Math.max(0, d.growthSurgeTimer - 1);
    }
    const sizeCalc = computeDinoOntogeneticSize(d);
    d.tier = sizeCalc.tier;
    d.growthStage = sizeCalc.tier;
    const baseTierSize = sizeCalc.baseTierSize;
    d.size = sizeCalc.size;

    const progInfo = DreamcatcherDNASystem.computeStageAndOverallProgress(d);
    d.growthProgress = progInfo.stageProgress;
    d.overallProgress = progInfo.overallProgress;
    d.ringTraitsBitmask = DreamcatcherDNASystem.serializeToBitmask(d);

    // Incremental Stat Scaling per DNA Point & Ontogenetic Growth (including Ancient One softcap scaling!)
    const isEggStage = d.role === 'incubating' || d.tier === 'hatchling';
    const lociCacheKey = `${d.tier}_${isEggStage ? 1 : 0}_${Math.floor((progInfo.stageProgress || 0) * 40)}`;
    if ((d as any)._cachedUnlockedLociKey !== lociCacheKey || !Array.isArray((d as any)._cachedUnlockedLoci)) {
      (d as any)._cachedUnlockedLociKey = lociCacheKey;
      (d as any)._cachedUnlockedLoci = DREAMCATCHER_LOCI.filter((locus) =>
        DreamcatcherDNASystem.isLocusVisibleAtProgress(locus, progInfo.stageProgress, d.tier, isEggStage)
      );
    }
    const unlockedLoci: typeof DREAMCATCHER_LOCI = (d as any)._cachedUnlockedLoci;
    const unlockedCount = unlockedLoci.length;
    const prevUnlockedCount = (d as any).unlockedDnaPointCount ?? unlockedCount;
    const pDefsForGrowth = getPaleoDefaults(d.subspecies || d.species);
    const bHpBase = (d.subspecies && SPECIES_HP_MAP[d.subspecies]) ? SPECIES_HP_MAP[d.subspecies] : pDefsForGrowth.baseHealth;
    const bStamBase = 100;

    // Aggregate active DNA multipliers from unlocked Dreamcatcher points
    let dnaHpMult = 1.0;
    let dnaStamMult = 1.0;
    let dnaMassMult = 1.0;
    for (const locus of unlockedLoci) {
      const val = Number((d as any)[locus.statKey] ?? locus.defaultWeight);
      const delta = val - locus.defaultWeight;
      if (locus.statKey === 'boneDensity' || locus.statKey === 'cellularRegeneration' || locus.statKey === 'painTolerance' || locus.statKey === 'scarHardened') {
        dnaHpMult += delta * 0.25;
      } else if (locus.statKey === 'muscleMass' || locus.statKey === 'metabolicEfficiency' || locus.statKey === 'longevity') {
        dnaStamMult += delta * 0.25;
      }
      if (locus.statKey === 'boneDensity' || locus.statKey === 'muscleMass') {
        dnaMassMult += delta * 0.20;
      }
    }
    dnaHpMult = Math.max(0.75, Math.min(1.65, dnaHpMult));
    dnaStamMult = Math.max(0.75, Math.min(1.65, dnaStamMult));
    dnaMassMult = Math.max(0.8, Math.min(1.5, dnaMassMult));

    // Smooth ontogenetic growth curve from 0.38x (newborn hatchling) to 1.15x (elder) + softcap bonus for Ancient One
    const ancientSoftcapBonus = newProgress > 1.0 ? Math.min(0.35, Math.log1p((newProgress - 1.0) * 3.5) * 0.18) : 0;
    const ontogeneticStatFactor = (0.38 + Math.min(1, newProgress) * 0.72 + ancientSoftcapBonus) * (1 + unlockedCount * 0.012);
    const targetMaxHealth = Math.max(20, Math.round(bHpBase * 10 * ontogeneticStatFactor * dnaHpMult));
    const targetMaxStamina = Math.max(35, Math.round(bStamBase * ontogeneticStatFactor * dnaStamMult));

    if (!d.maxHealth || d.maxHealth <= 0) {
      d.maxHealth = targetMaxHealth;
      d.health = targetMaxHealth;
    } else if (unlockedCount !== prevUnlockedCount || Math.abs(targetMaxHealth - d.maxHealth) >= 1) {
      const prevMaxHp = d.maxHealth;
      const hpRatio = prevMaxHp > 0 ? Math.min(1, d.health / prevMaxHp) : 1;
      const hpDelta = Math.max(0, targetMaxHealth - prevMaxHp);
      d.maxHealth = targetMaxHealth;
      d.health = Math.min(targetMaxHealth, Math.max(d.health + hpDelta, Math.round(targetMaxHealth * hpRatio)));
    }

    if (!d.maxStamina || d.maxStamina <= 0) {
      d.maxStamina = targetMaxStamina;
      d.stamina = targetMaxStamina;
    } else if (unlockedCount !== prevUnlockedCount || Math.abs(targetMaxStamina - d.maxStamina) >= 1) {
      const prevMaxStam = d.maxStamina;
      const stamDelta = Math.max(0, targetMaxStamina - prevMaxStam);
      d.maxStamina = targetMaxStamina;
      d.stamina = Math.min(targetMaxStamina, (d.stamina ?? targetMaxStamina) + stamDelta);
    }

    // Update mass according to growth stage & unlocked DNA points
    d.mass = Math.round(pDefsForGrowth.mass * Math.pow(baseTierSize, 2.2) * dnaMassMult * (1 + unlockedCount * 0.008));
    (d as any).unlockedDnaPointCount = unlockedCount;

    // Sync Group Spirit & tick Ancient One Sub-Species metamorphosis growth
    tickSpiritEvolutionGrowth(d, state, (x, y, text, color) => {
      if (!state.combatTexts) state.combatTexts = [];
      state.combatTexts.push({
        id: generateId(),
        targetDinoId: d.id,
        x,
        y,
        text,
        color,
        timer: 95,
        maxTimer: 95,
        vy: 0.65,
        offsetY: 0,
        isCrit: true,
      });
    });

    // Tick Ancient One skill timers & passive effects
    if (d.frenzyBuffTimer && d.frenzyBuffTimer > 0) {
      d.frenzyBuffTimer = Math.max(0, d.frenzyBuffTimer - 1);
    }
    if (d.sanctuaryWardTimer && d.sanctuaryWardTimer > 0) {
      d.sanctuaryWardTimer = Math.max(0, d.sanctuaryWardTimer - 1);
    }
    if (hasAncientSkill(d, 'evo_phantom_camouflage') && (d.isCrouchWalking || d.isLowerCoG)) {
      d.ambushCharge = Math.min(1.0, (d.ambushCharge || 0) + 0.018);
      if ((d.ambushCharge || 0) >= 0.98 && Math.random() < 0.04) {
        advanceAncientSkillObjective(state, d, 'evo_phantom_camouflage', 1);
      }
    }
    if (hasAncientSkill(d, 'evo_thermal_soar') && (d.flightAltitude || 0) > 1.5) {
      d.stamina = Math.min(d.maxStamina || 100, (d.stamina ?? 80) + 0.14);
      if (Math.random() < 0.008) {
        advanceAncientSkillObjective(state, d, 'evo_thermal_soar', 1);
      }
    }
    if (hasAncientSkill(d, 'evo_aquatic_hydrofoil') && Boolean((d as any).isSwimming || (d as any).inWater)) {
      d.stamina = Math.min(d.maxStamina || 100, (d.stamina ?? 80) + 0.10);
      if (Math.random() < 0.008) {
        advanceAncientSkillObjective(state, d, 'evo_aquatic_hydrofoil', 1);
      }
    }
    if (hasAncientSkill(d, 'evo_cellular_ascension') && (d.isNapping || d.state === 'sleeping') && d.anatomicalDamage) {
      d.anatomicalDamage.limbIntegrity = Math.min(100, (d.anatomicalDamage.limbIntegrity ?? 100) + 0.35);
      d.anatomicalDamage.organIntegrity = Math.min(100, (d.anatomicalDamage.organIntegrity ?? 100) + 0.35);
      d.anatomicalDamage.tailIntegrity = Math.min(100, (d.anatomicalDamage.tailIntegrity ?? 100) + 0.35);
    }
    if (hasAncientSkill(d, 'nest_thermal_brooding')) {
      const homeNestRef = d.homeNest || (d.packId && state.nests?.find((n) => n && n.packId === d.packId));
      if (homeNestRef && Math.hypot(d.x - homeNestRef.x, d.y - homeNestRef.y) <= 6.5) {
        if (typeof d.gestation === 'number' && d.gestation > 0 && d.gestation < 100) {
          d.gestation = Math.min(100, d.gestation + 0.045);
        }
        for (const egg of state.eggs || []) {
          if (egg.packId === d.packId || Math.hypot(egg.x - homeNestRef.x, egg.y - homeNestRef.y) <= 4.5) {
            egg.timer = Math.max(0, (egg.timer || 100) - 0.45);
          }
        }
      }
    }

    // Trigger evolutionary adaptation when reaching a new life stage
    if (oldTier && oldTier !== d.tier) {
        const milestone = MutationSystem.recordTierGrowth(d, d.tier);
        const stageDisplayName = d.tier === 'ancient' ? 'Ancient One' : d.tier;
        if (d.tier === 'ancient') {
            d.ancientSkillPoints = Math.max(2, d.ancientSkillPoints || 0);
            callbacks.addLog(
                `🔥 ANCIENT ONE AWAKENED: ${d.name} (${d.subspecies || d.species}) has transcended Elder into an Ancient One with a radiant group aura and unlocked the Ancient One Skill Tree (+2 Skill Points)!`,
                'success',
                { type: 'birth', x: d.x, y: d.y, subspecies: d.subspecies, major: true }
            );
        } else if (milestone && (d.playerControlledUntil && Date.now() < d.playerControlledUntil)) {
            callbacks.addLog(`🧬 EVOLUTION: ${d.name} matured to ${stageDisplayName}! Acquired: ${milestone.title}`, 'success');
        }
        // Matriarch Knowledge Repository: Feed maturity experience back to pack Matriarch
        if (!d.isMatriarch && d.packId) {
            const packMatriarch = state.dinos.find(m => m.packId === d.packId && m.isMatriarch && m.health > 0);
            if (packMatriarch) {
                if (!packMatriarch.matriarchMemoryPool) {
                    packMatriarch.matriarchMemoryPool = DreamcatcherDNASystem.initializeMatriarchPool(packMatriarch);
                }
                DreamcatcherDNASystem.recordPackExperienceToMatriarch(
                    packMatriarch.matriarchMemoryPool as any,
                    {
                        category: 'maturity_milestone',
                        specimen: d,
                        traitAffected: milestone?.geneAffected || 'metabolicEfficiency',
                        boost: d.tier === 'ancient' ? 0.10 : 0.05,
                        description: `Offspring ${d.name} attained ${stageDisplayName} phase, reinforcing lineage survival potential.`
                    }
                );
            }
        }
    }
  }

  // Synchronize nest telemetry: require an actively living Matriarch to gestate and lay eggs at the nest
  if (Array.isArray(state.nests)) {
    for (const nest of state.nests) {
      if (!nest) continue;
      const nestEggsCount = state.eggs.filter(
        (e) => (nest.packId && e.packId === nest.packId) || (nest.subspecies && e.subspecies === nest.subspecies)
      ).length;
      if (nestEggsCount > 0) {
        (nest as any).gestationProgress = 0;
        (nest as any).gestationEtaSeconds = 0;
        (nest as any).waitingToLayEgg = false;
        continue;
      }
      const hasActiveMatriarch = state.dinos.some(
        (d) =>
          d.health > 0 &&
          !d.dead &&
          d.isMatriarch &&
          ((nest.packId && d.packId === nest.packId) || (nest.subspecies && d.subspecies === nest.subspecies))
      );
      if (!hasActiveMatriarch) {
        const targetPackId = nest.packId || `pack_${nest.subspecies || 'wild'}`;
        const activeNestPackMembers = state.dinos.filter(
          (member) => member.packId === targetPackId && member.health > 0 && !member.dead
        ).length;
        const nestCapInfo = getPackMemberCap(state, targetPackId, nest.subspecies, nest.species);
        (nest as any).groupMemberCount = activeNestPackMembers;
        (nest as any).groupMemberCap = nestCapInfo.totalCap;
        // Without a living Matriarch, gestation cannot proceed or lay eggs
        (nest as any).gestationProgress = 0;
        (nest as any).gestationEtaSeconds = 0;
        (nest as any).waitingToLayEgg = false;
      }
    }
  }

  // Physical collision resolution: respect anatomical species sizes, tree structural mass, and stacked tall rock collisions
  const isMonsoonWeather = state.weather === 'RAIN' || state.weather === 'STORM';
  PhysicsEngine.resolveCollisions(state.dinos, callbacks, state.grid, isMonsoonWeather, state.trees, state.rocks);

  // Priority 3 (2nd Slowest Tick Rate): Update Scavenger Critters & Destroy Fallen Matriarch Nests
  if (isPriority3CritterTick && state.nests && state.nests.length > 0) {
    for (const nest of state.nests) {
      const hasLivingMatriarch = state.dinos.some(
        (d) => d.packId === nest.packId && d.isMatriarch && d.health > 0 && !d.dead
      );
      if (!hasLivingMatriarch) {
        nest.matriarchDied = true;
      }
      if (nest.matriarchDied) {
        const assignedRaiders = state.critters.filter(
          (cr) => cr.targetEggId === `nest::${nest.packId}`
        );
        if (assignedRaiders.length === 0) {
          const scavengeTypes: ("wolf" | "boar" | "badger")[] = ["badger", "boar", "wolf"];
          for (let k = 0; k < 2; k++) {
            const cType = scavengeTypes[k % scavengeTypes.length];
            const baseSize = cType === "wolf" ? 0.40 : cType === "boar" ? 0.36 : 0.32;
            const cSize = baseSize * 0.9;
            const maxHp = getCritterMaxHp(cType, cSize, baseSize);
            const angle = Math.random() * Math.PI * 2;
            const sx = Math.max(2, Math.min(GRID_SIZE - 3, nest.x + Math.cos(angle) * 2.0));
            const sy = Math.max(2, Math.min(GRID_SIZE - 3, nest.y + Math.sin(angle) * 2.0));
            state.critters.push({
              id: generateId(),
              x: sx,
              y: sy,
              health: maxHp,
              maxHealth: maxHp,
              state: 'walking',
              baseSize,
              size: cSize,
              age: 0,
              maxAge: 2400,
              food: 0,
              burrowId: 'nest_raider',
              type: cType,
              heading: Math.atan2(nest.y - sy, nest.x - sx),
              targetEggId: `nest::${nest.packId}`,
            });
          }
        }
      }
    }
  }

  // Periodically replenish wild animal groups (smaller animals plentiful, large cows rare) in the wild on dry land
  if (isPriority3CritterTick) {
    const livingWildAnimals = state.critters.filter(
      (cr) => cr.health > 0 && (cr.isWildAnimal || (WILD_ANIMAL_TYPES as readonly string[]).includes(cr.type))
    );
    if (livingWildAnimals.length < 36 && Math.random() < 0.35) {
      for (let att = 0; att < 18; att++) {
        const wx = Math.floor(Math.random() * (GRID_SIZE - 12)) + 6;
        const wy = Math.floor(Math.random() * (GRID_SIZE - 12)) + 6;
        const tile = state.grid[wx]?.[wy];
        if (!tile || (tile.z || 0) >= 10 || isPositionInOrNearWaterForWildAnimal(state, wx + 0.5, wy + 0.5, 1.15)) continue;
        const animalType = pickWeightedWildAnimalType();
        spawnWildAnimalGroup(state, wx, wy, animalType);
        break;
      }
    }
  }

  for (let i = state.critters.length - 1; i >= 0; i--) {
    const c = state.critters[i];
    const isWildHerdAnimal = Boolean(
      c.isWildAnimal || (WILD_ANIMAL_TYPES as readonly string[]).includes(c.type)
    );

    if (!isPriority3CritterTick) {
      if (c.state === 'walking' || c.state === 'fleeing') {
        // Wild animals move slower than dinosaurs so carnivores & the Matriarch can catch them
        const step = isWildHerdAnimal
          ? (c.state === 'fleeing' ? 0.0034 : 0.0022)
          : (c.type === 'badger' || c.type === 'boar' ? 0.0038 : 0.0048);
        const nx = Math.max(1.5, Math.min(GRID_SIZE - 2.5, c.x + Math.cos(c.heading || 0) * step));
        const ny = Math.max(1.5, Math.min(GRID_SIZE - 2.5, c.y + Math.sin(c.heading || 0) * step));
        if (isWildHerdAnimal && isPositionInOrNearWaterForWildAnimal(state, nx, ny, 0.75)) {
          const dryPos = findDryLandPositionNear(state, c.x, c.y);
          c.heading = Math.atan2(dryPos.y - c.y, dryPos.x - c.x) + (Math.random() - 0.5) * 0.4;
          c.x = Math.max(1.5, Math.min(GRID_SIZE - 2.5, c.x + Math.cos(c.heading) * step));
          c.y = Math.max(1.5, Math.min(GRID_SIZE - 2.5, c.y + Math.sin(c.heading) * step));
        } else {
          c.x = nx;
          c.y = ny;
        }
      }
      continue;
    }

    c.age += 4;
    if (c.health <= 0 || c.age >= c.maxAge) {
      state.critters.splice(i, 1);
      continue;
    }

    // Wild Animal Herd AI (Chicken, Duck, Pig, Sheep, Cow):
    // Move together in small groups of 2 to 5 at a slower pace, NEVER eat meat/nests, avoid all water, and evade everything that comes towards them!
    if (isWildHerdAnimal) {
      c.targetEggId = undefined;
      if (isPositionInOrNearWaterForWildAnimal(state, c.x, c.y, 0.45)) {
        const dryRescue = findDryLandPositionNear(state, c.x, c.y);
        c.x = dryRescue.x;
        c.y = dryRescue.y;
      }
      const herdMates = c.herdId
        ? state.critters.filter((m) => m.herdId === c.herdId && m.health > 0)
        : [c];
      let herdCenterX = 0;
      let herdCenterY = 0;
      for (const m of herdMates) {
        herdCenterX += m.x;
        herdCenterY += m.y;
      }
      herdCenterX /= Math.max(1, herdMates.length);
      herdCenterY /= Math.max(1, herdMates.length);

      // Check for any approaching dinosaur or threat near this animal or its herd centroid
      let closestThreatX: number | null = null;
      let closestThreatY: number | null = null;
      let minThreatDist = 10.5;
      for (const d of state.dinos) {
        if (d.health <= 0 || d.dead || d.isEggStage) continue;
        const dSelf = Math.hypot(d.x - c.x, d.y - c.y);
        const dHerd = Math.hypot(d.x - herdCenterX, d.y - herdCenterY);
        const effDist = Math.min(dSelf, dHerd);
        if (effDist < minThreatDist) {
          minThreatDist = effDist;
          closestThreatX = d.x;
          closestThreatY = d.y;
        }
      }

      if (closestThreatX !== null && closestThreatY !== null) {
        c.state = 'fleeing';
        // Flee away from the approaching threat while maintaining herd cohesion with the 2-5 group mates
        const fleeFromThreatAng = Math.atan2(c.y - closestThreatY, c.x - closestThreatX);
        const distFromHerd = Math.hypot(herdCenterX - c.x, herdCenterY - c.y);
        let desiredHeading = fleeFromThreatAng;
        if (distFromHerd > 1.6 && herdMates.length > 1) {
          const toHerdAng = Math.atan2(herdCenterY - c.y, herdCenterX - c.x);
          desiredHeading = Math.atan2(
            Math.sin(fleeFromThreatAng) * 0.72 + Math.sin(toHerdAng) * 0.28,
            Math.cos(fleeFromThreatAng) * 0.72 + Math.cos(toHerdAng) * 0.28
          );
        }
        c.heading = desiredHeading;
        const fleeStep = c.type === 'cow' ? 0.015 : c.type === 'pig' || c.type === 'sheep' ? 0.017 : 0.019;
        const nx = Math.max(1.5, Math.min(GRID_SIZE - 2.5, c.x + Math.cos(desiredHeading) * fleeStep));
        const ny = Math.max(1.5, Math.min(GRID_SIZE - 2.5, c.y + Math.sin(desiredHeading) * fleeStep));
        if (isPositionInOrNearWaterForWildAnimal(state, nx, ny, 0.85)) {
          const dryEscape = findDryLandPositionNear(state, c.x + Math.cos(desiredHeading + Math.PI * 0.55) * 3, c.y + Math.sin(desiredHeading + Math.PI * 0.55) * 3);
          c.heading = Math.atan2(dryEscape.y - c.y, dryEscape.x - c.x);
        } else {
          c.x = nx;
          c.y = ny;
        }
      } else {
        c.state = 'walking';
        const leader = herdMates[0];
        if (
          !leader.target ||
          Math.hypot(leader.target.x - herdCenterX, leader.target.y - herdCenterY) < 1.8 ||
          isPositionInOrNearWaterForWildAnimal(state, leader.target.x, leader.target.y, 0.95) ||
          Math.random() < 0.03
        ) {
          // Prefer grazing toward nearby small grass/flower/clover patches on dry land
          const nearbyGrass = PhysicsEngine.getTreesNear(state.trees, herdCenterX, herdCenterY, 1).find(
            (tr) =>
              (tr.type === 'grass' || tr.type === 'flower' || tr.type === 'clover' || tr.type === 'fern') &&
              (tr.calories || 0) > 5 &&
              !tr.isBroken &&
              !isPositionInOrNearWaterForWildAnimal(state, tr.x, tr.y, 0.95)
          );
          let sharedTarget: { x: number; y: number };
          if (nearbyGrass && Math.random() < 0.65) {
            sharedTarget = { x: nearbyGrass.x, y: nearbyGrass.y };
          } else {
            const wanderAng = (leader.heading || 0) + (Math.random() - 0.5) * 1.4;
            const wanderDist = 4.5 + Math.random() * 5.0;
            const wx = Math.max(4, Math.min(GRID_SIZE - 5, herdCenterX + Math.cos(wanderAng) * wanderDist));
            const wy = Math.max(4, Math.min(GRID_SIZE - 5, herdCenterY + Math.sin(wanderAng) * wanderDist));
            sharedTarget = findDryLandPositionNear(state, wx, wy);
          }
          for (const m of herdMates) {
            m.target = sharedTarget;
          }
        }
        const tgt = c.target || { x: herdCenterX, y: herdCenterY };
        const toTargetAng = Math.atan2(tgt.y - c.y, tgt.x - c.x);
        const distFromHerd = Math.hypot(herdCenterX - c.x, herdCenterY - c.y);
        let desiredHeading = toTargetAng;
        if (distFromHerd > 1.35 && herdMates.length > 1) {
          const toHerdAng = Math.atan2(herdCenterY - c.y, herdCenterX - c.x);
          desiredHeading = Math.atan2(
            Math.sin(toTargetAng) * 0.6 + Math.sin(toHerdAng) * 0.4,
            Math.cos(toTargetAng) * 0.6 + Math.cos(toHerdAng) * 0.4
          );
        }
        c.heading = desiredHeading;
        const walkStep = 0.0095;
        const nx = Math.max(1.5, Math.min(GRID_SIZE - 2.5, c.x + Math.cos(desiredHeading) * walkStep));
        const ny = Math.max(1.5, Math.min(GRID_SIZE - 2.5, c.y + Math.sin(desiredHeading) * walkStep));
        if (isPositionInOrNearWaterForWildAnimal(state, nx, ny, 0.85)) {
          c.heading = desiredHeading + Math.PI * 0.7;
          if (leader.target) {
            leader.target = findDryLandPositionNear(
              state,
              Math.max(5, Math.min(GRID_SIZE - 6, c.x + Math.cos(c.heading) * 5)),
              Math.max(5, Math.min(GRID_SIZE - 6, c.y + Math.sin(c.heading) * 5))
            );
          }
        } else {
          c.x = nx;
          c.y = ny;
        }
      }
      continue;
    }

    // 1. Check if scavenger critter is assigned to destroy a fallen Matriarch's nest (or find one)
    let targetAbandonedNest = c.targetEggId?.startsWith('nest::')
      ? (state.nests || []).find((n) => n.packId === c.targetEggId!.slice(6) && n.matriarchDied)
      : undefined;

    if (!targetAbandonedNest && !c.targetEggId?.startsWith('prey::')) {
      targetAbandonedNest = (state.nests || []).find((n) => n.matriarchDied);
      if (targetAbandonedNest) {
        c.targetEggId = `nest::${targetAbandonedNest.packId}`;
      }
    }

    if (targetAbandonedNest) {
      const distToNest = Math.hypot(targetAbandonedNest.x - c.x, targetAbandonedNest.y - c.y);
      const speedMod = (c.type === 'badger' || c.type === 'boar') ? 0.055 : 0.065;
      if (distToNest > 0.65) {
        c.state = 'walking';
        const angle = Math.atan2(targetAbandonedNest.y - c.y, targetAbandonedNest.x - c.x);
        c.heading = angle;
        c.x = Math.max(1, Math.min(GRID_SIZE - 2, c.x + Math.cos(angle) * Math.min(distToNest, speedMod)));
        c.y = Math.max(1, Math.min(GRID_SIZE - 2, c.y + Math.sin(angle) * Math.min(distToNest, speedMod)));
      } else {
        c.state = 'attacking';
        c.heading = Math.atan2(targetAbandonedNest.y - c.y, targetAbandonedNest.x - c.x) + (Math.random() - 0.5) * 0.4;
        // Consume any unhatched eggs or food calories left in the unguarded nest
        if (state.eggs && state.eggs.length > 0 && Math.random() < 0.25) {
          const nestEggIdx = state.eggs.findIndex((eg) => eg.packId === targetAbandonedNest!.packId);
          if (nestEggIdx !== -1) {
            state.eggs.splice(nestEggIdx, 1);
          }
        }
        if ((targetAbandonedNest.foodCalories || 0) > 0) {
          targetAbandonedNest.foodCalories = Math.max(0, (targetAbandonedNest.foodCalories || 0) - 3);
        }
        // Gradual nest destruction (+0.65 per Priority-3 tick -> ~25-30 seconds total) so players receive a clear warning before the nest collapses!
        const prevProg = (targetAbandonedNest as any).critterDestroyProgress || 0;
        const curProg = prevProg + 0.65;
        (targetAbandonedNest as any).critterDestroyProgress = curProg;
        if (prevProg < 25 && curProg >= 25) {
          if (!state.combatTexts) state.combatTexts = [];
          state.combatTexts.push({
            id: generateId(),
            x: targetAbandonedNest.x + 0.5,
            y: targetAbandonedNest.y,
            text: `⚠️ MATRIARCH FALLEN — NEST COLLAPSING (${Math.round(curProg)}%)!`,
            color: '#ef4444',
            timer: 145,
            maxTimer: 145,
            vy: 0.25,
            isCrit: true,
          });
        } else if (prevProg < 65 && curProg >= 65) {
          if (!state.combatTexts) state.combatTexts = [];
          state.combatTexts.push({
            id: generateId(),
            x: targetAbandonedNest.x + 0.5,
            y: targetAbandonedNest.y,
            text: `🚨 NEST NEARLY DESTROYED (${Math.round(curProg)}%)!`,
            color: '#ef4444',
            timer: 145,
            maxTimer: 145,
            vy: 0.25,
            isCrit: true,
          });
        }
        if (curProg >= 100) {
          const destroyedPackId = targetAbandonedNest.packId;
          const nx = Math.round(targetAbandonedNest.x);
          const ny = Math.round(targetAbandonedNest.y);
          for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
              const gx = nx + dx;
              const gy = ny + dy;
              if (state.grid[gx]?.[gy]?.type === 'NEST') {
                state.grid[gx][gy].type = 'DIRT';
              }
            }
          }
          state.nests = (state.nests || []).filter((n) => n.packId !== destroyedPackId);
          if (state.eggs) {
            state.eggs = state.eggs.filter((eg) => eg.packId !== destroyedPackId);
          }
          callbacks.addLog(
            `🦡 Scavenger critters dismantled the fallen ${targetAbandonedNest.subspecies || targetAbandonedNest.species} Matriarch's abandoned nest!`,
            'info',
            { type: 'nest', x: targetAbandonedNest.x, y: targetAbandonedNest.y }
          );
          state.critters.splice(i, 1);
        }
      }
      continue;
    }

    // 2. Find assigned spoiled meat or any remaining spoiled meat on the map
    let targetSpoiledMeat = c.targetEggId?.startsWith('prey::')
      ? state.prey.find((p) => p.id === c.targetEggId!.slice(6) && (p.isRotten || p.isSpoiled) && (p.calories || 0) > 0)
      : undefined;

    if (!targetSpoiledMeat) {
      let minSpoiledDist = 999;
      for (const p of state.prey) {
        if ((p.isRotten || p.isSpoiled) && (p.calories || 0) > 0) {
          const d = Math.hypot(p.x - c.x, p.y - c.y);
          if (d < minSpoiledDist) {
            minSpoiledDist = d;
            targetSpoiledMeat = p;
          }
        }
      }
      if (targetSpoiledMeat) {
        c.targetEggId = `prey::${targetSpoiledMeat.id}`;
      }
    }

    // If no spoiled meat or abandoned nest exists anymore, scavenger critter retreats underground and despawns
    if (!targetSpoiledMeat) {
      state.critters.splice(i, 1);
      continue;
    }

    const distToMeat = Math.hypot(targetSpoiledMeat.x - c.x, targetSpoiledMeat.y - c.y);
    const speedMod = (c.type === 'badger' || c.type === 'boar') ? 0.045 : 0.055;

    if (distToMeat > 0.55) {
      c.state = 'walking';
      const angle = Math.atan2(targetSpoiledMeat.y - c.y, targetSpoiledMeat.x - c.x);
      c.heading = angle;
      c.x = Math.max(1, Math.min(GRID_SIZE - 2, c.x + Math.cos(angle) * Math.min(distToMeat, speedMod)));
      c.y = Math.max(1, Math.min(GRID_SIZE - 2, c.y + Math.sin(angle) * Math.min(distToMeat, speedMod)));
    } else {
      c.state = 'attacking';
      c.heading = Math.atan2(targetSpoiledMeat.y - c.y, targetSpoiledMeat.x - c.x);
      // Consume spoiled meat steadily over the 30-second window (450 Priority-3 ticks in 30s)
      const initCal = (targetSpoiledMeat as any).spoiledInitialCalories || targetSpoiledMeat.maxCalories || 40;
      const bite = Math.max(0.08, initCal / 450);
      targetSpoiledMeat.calories = Math.max(0, (targetSpoiledMeat.calories || 0) - bite);
      c.food = (c.food || 0) + bite;
      if (targetSpoiledMeat.calories <= 0) {
        const finishedId = targetSpoiledMeat.id;
        state.prey = state.prey.filter((p) => p.id !== finishedId);
        state.critters.splice(i, 1);
        continue;
      }
    }
  }

// Fish Simulation: Swimming, Schooling & Controlled Pool Replenishment
if (!state.fishes) state.fishes = [];
const maxGlobalFish = isMonsoonWeather ? 16 : 12;
if (state.fishes.length > maxGlobalFish) {
  state.fishes.length = maxGlobalFish;
}

const isMonsoon = state.weather === 'FLOOD' || state.weather === 'MONSOON' || state.weather === 'STORM';

// Periodic fish breeding and replenishment strictly capped so lakes never overpopulate
if (isPriority3CritterTick && state.fishes.length < maxGlobalFish) {
  for (const pool of state.waterPools) {
    if (!pool.isLake) continue; // Puddles are for effect and drinking only; fish NEVER spawn in puddles
    if (state.fishes.length >= maxGlobalFish) break;
    const poolFish = state.fishes.filter(f => f.poolId === pool.id);
    const poolSalmon = poolFish.filter(f => f.species === 'salmon');
    
    const normalSalmonCap = 1;
    const currentSalmonCap = isMonsoon ? 2 : normalSalmonCap;
    const targetTotalCapacity = isMonsoon ? 4 : 3;

    if (poolFish.length < targetTotalCapacity && Math.random() < 0.015) {
      const candidateSpecies: ('salmon' | 'coelacanth' | 'trout')[] = [];
      if (poolSalmon.length < currentSalmonCap) {
        candidateSpecies.push('salmon');
      }
      candidateSpecies.push('coelacanth', 'trout');

      if (candidateSpecies.length > 0) {
        const chosenSpecies = candidateSpecies[Math.floor(Math.random() * candidateSpecies.length)];
        const color = chosenSpecies === 'coelacanth' ? '#6366f1' : (chosenSpecies === 'salmon' ? '#f43f5e' : '#06b6d4');
        const fAngle = Math.random() * Math.PI * 2;
        const fDist = Math.random() * (pool.radius * 0.65);
        const isHighQuality = Math.random() < 0.28;
        const hasSpiritPower = isHighQuality && Math.random() < 0.45;
        const fSize = (chosenSpecies === 'coelacanth' ? 1.3 : (chosenSpecies === 'salmon' ? 1.05 : 0.8)) * (isHighQuality ? 1.15 : 1.0);
        const maxHp = getFishMaxHp(chosenSpecies, fSize, isHighQuality);
        state.fishes.push({
          id: generateId(),
          x: pool.x + Math.cos(fAngle) * fDist,
          y: pool.y + Math.sin(fAngle) * fDist,
          vx: (Math.random() - 0.5) * 0.03,
          vy: (Math.random() - 0.5) * 0.03,
          poolId: pool.id,
          size: fSize,
          heading: fAngle,
          species: chosenSpecies,
          color,
          wiggle: Math.random() * 10,
          depth: Math.random() * 0.5 + 0.3,
          isHighQuality,
          quality: isHighQuality ? 2 : 1,
          hasSpiritPower,
          spiritValue: hasSpiritPower ? 28 : 0,
          health: maxHp,
          maxHealth: maxHp
        });
      }
    }
  }
}

// Simulate swimming & schooling dynamics for each fish
for (let i = state.fishes.length - 1; i >= 0; i--) {
  const fish = state.fishes[i];
  fish.wiggle = (fish.wiggle || 0) + 0.25;
  const pool = state.waterPools.find(p => p.id === fish.poolId);
  if (!pool) {
    state.fishes.splice(i, 1);
    continue;
  }

  const distToCenter = Math.hypot(fish.x - pool.x, fish.y - pool.y);
  const lakeRadius = pool.radius * 0.95;
  const currentTileX = Math.floor(fish.x);
  const currentTileY = Math.floor(fish.y);
  const currentTile = state.grid[currentTileX]?.[currentTileY];

  // Traveling is only possible on the lake water that rises connecting other lakes
  if (isMonsoon) {
    if (distToCenter > lakeRadius) {
      if (currentTile && (currentTile.type === 'WATER' || currentTile.type === 'PUDDLE')) {
        // Swimming across high connected lake water: check if joined a connected lake
        for (const otherPool of state.waterPools) {
          if (otherPool.isLake && otherPool.id !== pool.id) {
            if (Math.hypot(fish.x - otherPool.x, fish.y - otherPool.y) < otherPool.radius) {
              fish.poolId = otherPool.id;
              break;
            }
          }
        }
      } else {
        // Outside water, reflect inward toward home lake
        const angleToCenter = Math.atan2(pool.y - fish.y, pool.x - fish.x);
        fish.x = pool.x - Math.cos(angleToCenter) * (lakeRadius * 0.95);
        fish.y = pool.y - Math.sin(angleToCenter) * (lakeRadius * 0.95);
        const inwardSpeed = Math.max(0.02, Math.hypot(fish.vx || 0, fish.vy || 0));
        fish.vx = Math.cos(angleToCenter) * inwardSpeed;
        fish.vy = Math.sin(angleToCenter) * inwardSpeed;
        fish.heading = angleToCenter;
      }
    }
  } else {
    // Dry weather: strictly clamped inside own lake
    if (distToCenter >= lakeRadius * 0.85) {
      const angleToCenter = Math.atan2(pool.y - fish.y, pool.x - fish.x);
      fish.x = pool.x - Math.cos(angleToCenter) * (lakeRadius * 0.82);
      fish.y = pool.y - Math.sin(angleToCenter) * (lakeRadius * 0.82);
      const inwardSpeed = Math.max(0.02, Math.hypot(fish.vx || 0, fish.vy || 0));
      fish.vx = Math.cos(angleToCenter) * inwardSpeed;
      fish.vy = Math.sin(angleToCenter) * inwardSpeed;
      fish.heading = angleToCenter;
    }
  }

  fish.vx = (fish.vx || 0) + (Math.random() - 0.5) * 0.004;
  fish.vy = (fish.vy || 0) + (Math.random() - 0.5) * 0.004;

  // Schooling towards nearby fish of same species with anti-stacking separation
  for (const other of state.fishes) {
    if (other.id !== fish.id && other.poolId === fish.poolId) {
      const dxF = other.x - fish.x;
      const dyF = other.y - fish.y;
      const dF = Math.hypot(dxF, dyF);
      if (dF < 0.75 && dF > 0.0001) {
        // Separation force prevents multiple fish (and their overhead tags) from stacking on the exact same coordinate
        const repel = ((0.75 - dF) / 0.75) * 0.008;
        fish.vx = (fish.vx || 0) - (dxF / dF) * repel;
        fish.vy = (fish.vy || 0) - (dyF / dF) * repel;
      } else if (dF < 2.2 && dF >= 0.75 && Math.random() < 0.15) {
        fish.vx = (fish.vx || 0) + ((other.vx || 0) - (fish.vx || 0)) * 0.04;
        fish.vy = (fish.vy || 0) + ((other.vy || 0) - (fish.vy || 0)) * 0.04;
      }
    }
  }

  // Clamp speed
  const currentSpeed = Math.hypot(fish.vx || 0, fish.vy || 0);
  const maxSpeed = 0.035;
  if (currentSpeed > maxSpeed) {
    fish.vx = (fish.vx / currentSpeed) * maxSpeed;
    fish.vy = (fish.vy / currentSpeed) * maxSpeed;
  }

  fish.x += fish.vx || 0;
  fish.y += fish.vy || 0;
  if (currentSpeed > 0.001) {
    fish.heading = Math.atan2(fish.vy || 0, fish.vx || 0);
  }

  // Dynamic aquatic depth & surface breach simulation
  if (fish.depth === undefined) fish.depth = Math.random() * 0.6 + 0.2;
  if (fish.targetDepth === undefined) fish.targetDepth = fish.depth;
  if (!fish.diveTimer) fish.diveTimer = 60 + Math.floor(Math.random() * 100);

  fish.diveTimer--;
  if (fish.diveTimer <= 0) {
    fish.diveTimer = 80 + Math.floor(Math.random() * 140);
    // 35% chance to breach/skim at surface (depth 0.05-0.18), 65% chance to cruise deep (depth 0.45-0.85)
    fish.targetDepth = Math.random() < 0.35 ? 0.05 + Math.random() * 0.15 : 0.45 + Math.random() * 0.45;
  }
  fish.depth += (fish.targetDepth - fish.depth) * 0.035;
}

// Hazard Processing
for (let i = state.hazards.length - 1; i >= 0; i--) {
  const h = state.hazards[i];
  h.timer--;
  if (h.type === "meteor_target" && h.timer <= 0) {
    // Spawn actual meteors falling
    const count = 5 + Math.floor(Math.random() * 3);
    for (let m = 0; m < count; m++) {
      state.hazards.push({
        id: generateId(),
        type: "meteor",
        x: h.x + (Math.random() * 6 - 3),
        y: h.y + (Math.random() * 6 - 3),
        timer: 30 + Math.random() * 40, // fall time
        radius: m === 0 ? 6 : Math.random() * 2 + 1, // first is large, rest are shower
        size: m === 0 ? 2 : Math.random() * 0.5 + 0.2, // visual size modifier
      });
    }
    state.hazards.splice(i, 1);
    callbacks.addLog("Incoming meteor shower detected!", "warn", {
        type: 'meteor',
        x: Math.floor(GRID_SIZE/2), y: Math.floor(GRID_SIZE/2),
        major: true
    });
  } else if (h.type === "meteor" && h.timer <= 0) {
    // Impact
    state.shockwaves.push({
      id: generateId(),
      x: h.x,
      y: h.y,
      r: 0,
      maxR: h.radius! * 2,
      color: "rgba(239, 68, 68, 0.8)",
    });
    callbacks.playSound("explosion", h.x, h.y);
    state.eventTimer = 180;
    state.eventX = h.x;
    state.eventY = h.y;

    // Crater formation & wipe out
    for (let dx = -Math.floor(h.radius!); dx <= Math.floor(h.radius!); dx++) {
      for (let dy = -Math.floor(h.radius!); dy <= Math.floor(h.radius!); dy++) {
        if (Math.hypot(dx, dy) <= h.radius!) {
          const tx = Math.floor(h.x + dx);
          const ty = Math.floor(h.y + dy);
          if (tx > 0 && tx < GRID_SIZE && ty > 0 && ty < GRID_SIZE) {
            const tile = state.grid[tx][ty];
            tile.type = "CRATER";
            tile.z = -1;
            tile.regenTimer = 6000 + Math.random() * 6000;
          }
        }
      }
    }

    // Damage dinos
    for (let di = state.dinos.length - 1; di >= 0; di--) {
      const d = state.dinos[di];
      if (Math.hypot(d.x - h.x, d.y - h.y) <= h.radius! + 2) {
        d.health -= h.size! * 100;
        if (d.health <= 0) {
          processDinoDeath(d, state, callbacks, 'Meteor Hazard', 'direct meteor crater blast');
        }
      }
    }

    state.hazards.splice(i, 1);
  } else if (h.type === "tornado") {
    // Tornado movement across terrain
    h.x += (h.vx || 0.05);
    h.y += (h.vy || 0.05);
    if (h.x < 6 || h.x > GRID_SIZE - 6) h.vx = -(h.vx || 0.05);
    if (h.y < 6 || h.y > GRID_SIZE - 6) h.vy = -(h.vy || 0.05);

    // Dynamic wind vortex forces dinos & critters to flee
    state.dinos.forEach(d => {
      const dist = Math.hypot(d.x - h.x, d.y - h.y);
      if (dist < (h.radius || 4.8)) {
        d.health = Math.max(1, d.health - 0.4);
        d.state = "fleeing";
        const pushAngle = Math.atan2(d.y - h.y, d.x - h.x);
        d.vx = (d.vx || 0) + Math.cos(pushAngle) * 0.12;
        d.vy = (d.vy || 0) + Math.sin(pushAngle) * 0.12;
        // Epigenetic drift trigger: squall/tornado crisis evasion
        if (Math.random() < 0.03) {
          DreamcatcherDNASystem.triggerEpigeneticHazardDrift(d, 'tornado', 0.8);
        }
      }
    });

    if (h.timer <= 0) {
      state.hazards.splice(i, 1);
      callbacks.addLog("The tornado vortex has dissipated.", "info");
    }
  }
}

// --- Ground Tile Dynamics, Sway Decay, Trampling Trails & Crater Edge Maintenance ---
const craterRadiusConst = GRID_SIZE / 2 - 4;
const cxConst = GRID_SIZE / 2;
const cyConst = GRID_SIZE / 2;

// Sliced 1/8th-map grid maintenance on Priority 4 stride (scans 32 columns = 8,192 tiles instead of 65,536 tiles at once)
if (isPriority4FoodTick) {
  const sliceIndex = Math.floor((state.ticks || 0) / 12) % 8;
  const xStart = sliceIndex * Math.ceil(GRID_SIZE / 8);
  const xEnd = Math.min(GRID_SIZE, xStart + Math.ceil(GRID_SIZE / 8));
  for (let x = xStart; x < xEnd; x++) {
    const col = state.grid[x];
    if (!col) continue;
    for (let y = 0; y < GRID_SIZE; y++) {
      const t = col[y];
      if (!t) continue;
      if (t.sway && t.sway > 0) {
        t.sway = Math.max(0, t.sway - 2.4);
      }

      const distToCenter = Math.hypot(x - cxConst, y - cyConst);

      // Enforce strictly barren crater rim
      if (distToCenter >= craterRadiusConst) {
        t.grassStage = 0;
        t.grassCalories = 0;
        t.floraType = 'none';
      }

      // Decay trampling timer & Crater March GDD mud trenches along dinosaur tracks
      if (t.trampledTimer && t.trampledTimer > 0) {
        t.trampledTimer = Math.max(0, t.trampledTimer - 96);
      } else {
        // Recover trampleWear and subTileWear when tile is no longer actively trampled so dynamic tile updates never accumulate unboundedly
        if (t.trampleWear && t.trampleWear > 0) {
          t.trampleWear = Math.max(0, Number((t.trampleWear - 0.24).toFixed(2)));
        }
        if (Array.isArray(t.subTileWear)) {
          let anyWearLeft = false;
          for (let si = 0; si < t.subTileWear.length; si++) {
            const w = Math.max(0, Number(((t.subTileWear[si] || 0) - 0.24).toFixed(2)));
            t.subTileWear[si] = w;
            if (w > 0.04) anyWearLeft = true;
          }
          if (!anyWearLeft) {
            delete t.subTileWear;
            delete t.subTileTypes;
          }
        }
      }
      if (t.mudTrenchTimer && t.mudTrenchTimer > 0) {
        t.mudTrenchTimer = Math.max(0, t.mudTrenchTimer - 96);
        if (t.mudTrenchTimer <= 0) {
          t.mudTrenchDepth = 0;
        } else if (t.mudTrenchDepth && t.mudTrenchTimer < 300) {
          t.mudTrenchDepth = Math.max(0, (t.mudTrenchTimer / 300) * t.mudTrenchDepth);
        }
      }

      if (t.type === "CRATER" && t.regenTimer !== undefined) {
        t.regenTimer -= 96;
        if (t.regenTimer <= 0) {
          t.type = "DIRT";
          t.z = 0;
        }
      }
    }
  }
}

// --- Active Character Trampling Physics & Ground Impacts ---
// Progression:
// 1. Bushes break down when walked over and eventually turn into grass tiles (JUNGLE, grassStage = 2).
// 2. Grass tiles turn into broken-down grass tiles with a mixture of dirt (JUNGLE, grassStage = 1, trampleWear 0.25..0.99) until trampled enough to just be DIRT.
// 3. DIRT tiles ONLY turn into MUD if there is rain on dirt and a character walks over the tile turning it into mud.
const isRainingNow =
  state.weather === 'RAIN' ||
  state.weather === 'FLOOD' ||
  state.weather === 'MONSOON' ||
  state.weather === 'STORM';

for (let di = 0; di < state.dinos.length; di++) {
  const d = state.dinos[di];
  if (d.dead || d.state === 'dead') continue;

  const isAirborne =
    d.species === 'piscivore' &&
    d.subspecies === 'Pterodactylus' &&
    ((d.flightAltitude ?? 28) > 6 ||
      (!d.isNapping &&
        d.state !== 'sleeping' &&
        d.state !== 'eating' &&
        d.state !== 'drinking' &&
        !d.isCrouchWalking));
  if (isAirborne) continue; // Airborne flyers do not create ground trails or trample foliage

  const dinoSize = Math.max(0.5, d.size || 1.0);
  const dinoMass = d.mass || 3000;
  const speed = Math.hypot(d.vx || 0, d.vy || 0);
  const isCrouchingStance = Boolean(d.isCrouchWalking || d.isLowerCoG);
  const isWalking =
    speed > 0.004 &&
    (d.state === 'walking' || d.state === 'running' || d.state === 'fleeing' || d.state === 'hunting' || d.state === 'foraging');
  if (!isWalking && !isCrouchingStance) continue;

  // 1. Single 1x1 Sub-Tile Trampling Progression (skipped while stealth crouching so crouching never wears grass tiles into dirt!):
  const gx = Math.floor(d.x);
  const gy = Math.floor(d.y);
  if (isWalking && !isCrouchingStance && gx >= 0 && gx < GRID_SIZE && gy >= 0 && gy < GRID_SIZE) {
    const stepTile = state.grid[gx][gy];
    if (
      stepTile &&
      stepTile.type !== 'WATER' &&
      stepTile.type !== 'PUDDLE' &&
      stepTile.type !== 'NEST' &&
      stepTile.type !== 'ROCK' &&
      stepTile.type !== 'CRATER' &&
      Math.hypot(gx - cxConst, gy - cyConst) < craterRadiusConst
    ) {
      const sx = d.x - gx >= 0.5 ? 1 : 0;
      const sy = d.y - gy >= 0.5 ? 1 : 0;
      const subIdx = sx * 2 + sy;

      if (!Array.isArray(stepTile.subTileWear) || stepTile.subTileWear.length < 4) {
        stepTile.subTileWear = [0, 0, 0, 0];
      }
      if (!Array.isArray(stepTile.subTileTypes) || stepTile.subTileTypes.length < 4) {
        stepTile.subTileTypes = [null, null, null, null];
      }

      const trampleDuration = dinoMass > 4000 ? 3000 : 2000;
      stepTile.trampledTimer = Math.max(stepTile.trampledTimer || 0, trampleDuration);

      if (!stepTile.lastStepWearMs || serverNow - stepTile.lastStepWearMs >= 420) {
        stepTile.lastStepWearMs = serverNow;
        const stepWearDelta = dinoMass > 3000 ? 0.34 : dinoMass > 1000 ? 0.25 : 0.18;
        const curSubType = stepTile.subTileTypes[subIdx] || stepTile.type;
        const curSubWear = stepTile.subTileWear[subIdx] || 0;

        if (curSubType === 'JUNGLE') {
          const nextWear = Math.min(1.0, curSubWear + stepWearDelta);
          stepTile.subTileWear[subIdx] = nextWear;
          stepTile.trampleWear = Math.max(stepTile.trampleWear || 0, nextWear * 0.5);

          if (nextWear >= 1.0) {
            // Trampled enough: ONLY this single 1x1 sub-tile turns into DIRT!
            stepTile.subTileTypes[subIdx] = 'DIRT';
            stepTile.grassCalories = Math.max(0, (stepTile.grassCalories || 16) - 4);
          } else if (nextWear >= 0.22) {
            // Broken-down grass on this single 1x1 sub-tile
            stepTile.subTileTypes[subIdx] = 'JUNGLE';
            stepTile.grassCalories = Math.max(4, (stepTile.grassCalories || 16) - 3);
          }
        } else if (curSubType === 'DIRT') {
          // Dirt sub-tile turns into MUD only when raining and walked over
          if (isRainingNow) {
            stepTile.subTileTypes[subIdx] = 'MUD';
            stepTile.subTileWear[subIdx] = 1.0;
          }
        }
      }
    }
  }

  // 2. 3-Tier Small Vegetation Trampling & Mass-Based Heavy Vegetation Physics:
  // - Trees & heavier vegetation (isSolidTrunk, sapling, bush, berry_bush, broadleaf, melon_patch) NEVER get crushed
  //   unless knocked over with enough force of mass in PhysicsEngine (in which case isBroken = true and they do not recover).
  // - Smaller vegetation (grass, flower, clover, fern, moss_patch):
  //   * Running over it: broken and flattened without recovering, and turns to rotting (isSpoiled = true, calories = 0).
  //   * Walking over it: does not damage calories or rot it, flattens it, and takes much longer to recover (trampleTimer = 1800).
  //   * Crouch-walking over it: flattens it gently with the fast recovery rate (trampleTimer = 320).
  const isRunningTrample = Boolean(
    !isCrouchingStance &&
      (d.isPlayerRunning ||
        d.state === 'running' ||
        (d.stampedeTimer && d.stampedeTimer > 0) ||
        ((d as any).sustainedMoveTicks && (d as any).sustainedMoveTicks >= 200 && speed > 0.036))
  );
  const contactDist = dinoSize * (isCrouchingStance ? 1.45 : 1.35);
  const directStepDist = dinoSize * (isCrouchingStance ? 0.92 : 0.72);
  const nearbyFoliage = PhysicsEngine.getTreesNear(state.trees, d.x, d.y);

  for (let ti = 0; ti < nearbyFoliage.length; ti++) {
    const tr = nearbyFoliage[ti];
    if (!tr || tr.isBroken) continue;
    const dx = tr.x - d.x;
    if (dx > contactDist || dx < -contactDist) continue;
    const dy = tr.y - d.y;
    if (dy > contactDist || dy < -contactDist) continue;

    const tt = tr.type;
    const isSmallVegetation =
      tt === 'grass' ||
      tt === 'flower' ||
      tt === 'clover' ||
      tt === 'fern' ||
      tt === 'moss_patch';
    const isHeavyShrubOrSapling =
      tt === 'bush' ||
      tt === 'berry_bush' ||
      tt === 'sapling' ||
      tt === 'melon_patch' ||
      tt === 'broadleaf';

    if (!isSmallVegetation && !isHeavyShrubOrSapling) continue;

    const distToDino = Math.hypot(dx, dy);
    if (distToDino < contactDist) {
      // Gentle foliage rustle when brushed against (unless already permanently broken/rotting)
      if (!tr.isSpoiled && (tr as any).trampleMode !== 'run') {
        tr.rustleTimer = Math.max(tr.rustleTimer || 0, 36);
        tr.rustleAmount = Math.max(tr.rustleAmount || 0, 4.5 * dinoSize * (speed > 0.01 ? 1.4 : 1.0));
      }

      // Heavier vegetation (bushes, saplings, broadleafs, melons) is NEVER trampled flat by footsteps;
      // it only topples over when hit with enough force of mass in PhysicsEngine.applyTreeCollisions!
      if (isSmallVegetation && distToDino < directStepDist) {
        if (isRunningTrample) {
          // Running tramples smaller vegetation so it becomes broken, flattened without recovering, and turns to rotting!
          tr.isTrampled = true;
          (tr as any).trampleMode = 'run';
          tr.isSpoiled = true;
          if (!tr.brokenAt) tr.brokenAt = serverNow;
          tr.trampleTimer = 999999;
          tr.calories = 0;
          tr.lastTrampleMs = serverNow;
        } else if (isCrouchingStance) {
          // Crouch-walking flattens small vegetation with the fast recovery rate (unless already trampled by walking/running)
          if (!tr.isSpoiled && (tr as any).trampleMode !== 'run') {
            tr.isTrampled = true;
            if ((tr as any).trampleMode !== 'walk') {
              (tr as any).trampleMode = 'crouch';
            }
            tr.trampleTimer = Math.max(tr.trampleTimer || 0, 320);
            tr.lastTrampleMs = serverNow;
          }
        } else {
          // Normal walking flattens small vegetation without damaging calories, but takes much longer to recover!
          if (!tr.isSpoiled && (tr as any).trampleMode !== 'run') {
            tr.isTrampled = true;
            (tr as any).trampleMode = 'walk';
            tr.trampleTimer = Math.max(tr.trampleTimer || 0, 1800);
            tr.lastTrampleMs = serverNow;
          }
        }
      }
    }
  }
}

// Decrease vegetation trample and rustle timers; felled trees stay fallen on the ground without recovering
if (isPriority4FoodTick) {
  let poopCount = 0;
  for (let ti = state.trees.length - 1; ti >= 0; ti--) {
    const tr = state.trees[ti];
    if (tr.isBroken) {
      if (!tr.brokenAt) tr.brokenAt = serverNow;
      // Felled trees and heavy vegetation knocked over by mass remain fallen on the ground and never recover their upright position!
    }
    if (tr.type === 'poop') {
      poopCount++;
      (tr as any).poopDecay = ((tr as any).poopDecay ?? 2400) - 12;
      if ((tr as any).poopDecay <= 0 || poopCount > 24) {
        state.trees.splice(ti, 1);
        continue;
      }
    }
    // Only crouch-trampled and walk-trampled small vegetation recovers; run-trampled rotting vegetation never recovers!
    if (
      tr.trampleTimer &&
      tr.trampleTimer > 0 &&
      !tr.isSpoiled &&
      (tr as any).trampleMode !== 'run' &&
      !tr.isBroken
    ) {
      tr.trampleTimer = Math.max(0, tr.trampleTimer - 16);
      if (tr.trampleTimer <= 0) {
        tr.isTrampled = false;
        delete (tr as any).trampleMode;
        tr.lastTrampleMs = serverNow;
      }
    }
    if (tr.eatenCooldownUntil && tr.eatenCooldownUntil <= serverNow) {
      delete tr.eatenCooldownUntil;
    }
    if (tr.rustleTimer && tr.rustleTimer > 0) {
      tr.rustleTimer = Math.max(0, tr.rustleTimer - 12);
    }
  }
}

// --- Priority 4 (Slowest Tick Rate): Vegetation Depletion Cleanup (NO Self-Regeneration!) ---
// Edible flora (flowers, berries, melons, ferns, grass patches, etc.) NEVER regenerate their calories once eaten.
// New vegetation growth ONLY happens organically from grass tiles spreading and growing!
if (isPriority4FoodTick) {
  let excessCullQuota = state.trees.length > 15500 ? Math.min(300, state.trees.length - 15500) : 0;
  for (let ti = state.trees.length - 1; ti >= 0; ti--) {
    const tr = state.trees[ti];
    // Felled trees (tr.isBroken) stay fallen on the ground and do not vanish or recover
    if (tr.isBroken) {
      continue;
    }
    // Run-trampled rotting small vegetation stays flattened and visibly rotting on the ground
    if (tr.isSpoiled || (tr as any).trampleMode === 'run') {
      continue;
    }
    const isEdible = [
      'melon_patch', 'berry_bush', 'sapling', 'broadleaf', 'fern', 'bush',
      'clover', 'mushroom', 'grass', 'flower', 'seed_debris', 'moss_patch',
      'fallen_tree', 'hollow_log'
    ].includes(tr.type);

    if (!isEdible) continue;

    // Smoothly cull excess ground-clutter flora only if over the 15,500 entity cap
    if (
      excessCullQuota > 0 &&
      !tr.isHighQuality &&
      !tr.hasSpiritPower &&
      (tr.type === 'grass' || tr.type === 'seed_debris' || tr.type === 'clover' || tr.type === 'flower') &&
      ti % 2 === 0
    ) {
      state.trees.splice(ti, 1);
      excessCullQuota--;
      continue;
    }

    const baseCal = getFloraBaseCalories(tr.type);
    const isHQ = Boolean(tr.isHighQuality || (tr.quality && tr.quality > 1.15));
    const expectedMax = isHQ ? Math.round(baseCal * 1.25) : baseCal;
    if (!tr.maxCalories || tr.maxCalories > expectedMax) {
      tr.maxCalories = expectedMax;
    }
    if (tr.calories === undefined) {
      tr.calories = tr.maxCalories;
    } else {
      tr.calories = Math.min(tr.maxCalories, Math.max(0, Math.round(tr.calories)));
    }

    // Remove depleted edible flora (when eaten to 0 calories) so it does not regenerate in place
    if (tr.calories <= 0) {
      state.trees.splice(ti, 1);
    }
  }
}

// --- Server Simulation Population Control & Wandering Group Rotation ---
if (!state.repopCheckTimer) state.repopCheckTimer = 0;
state.repopCheckTimer++;
if (state.repopCheckTimer >= 360) {
  state.repopCheckTimer = 0;
  checkAndSpawnWanderingGroup(state, callbacks);
}

  // Update floating overhead combat & death texts (with upper bound)
  if (state.combatTexts) {
    for (let i = state.combatTexts.length - 1; i >= 0; i--) {
      const ct = state.combatTexts[i];
      ct.timer--;
      ct.offsetY = (ct.offsetY || 0) + (ct.vy || 0.7);
      if (ct.timer <= 0) {
        state.combatTexts.splice(i, 1);
      }
    }
    if (state.combatTexts.length > 40) {
      state.combatTexts.splice(0, state.combatTexts.length - 40);
    }
  }

  // Update Vocals & Roar Acoustic Shockwaves
  if (state.vocals && state.vocals.length > 0) {
    for (let vi = state.vocals.length - 1; vi >= 0; vi--) {
      const v = state.vocals[vi];
      v.radius += 0.32 * (v.intensity || 1.0);
      v.waveProgress = (v.waveProgress || 0) + 0.16;
      v.alpha = Math.max(0, 1.0 - (v.radius / (v.maxRadius || 15)));
      if (v.radius >= (v.maxRadius || 15) || v.alpha <= 0.02) {
        state.vocals.splice(vi, 1);
      }
    }
    if (state.vocals.length > 25) {
      state.vocals.splice(0, state.vocals.length - 25);
    }
  }

  // Update bugs simulation & replenishment
  if (!state.bugs) state.bugs = [];
  for (let i = state.bugs.length - 1; i >= 0; i--) {
    const bug = state.bugs[i];
    bug.wiggle = (bug.wiggle || 0) + 0.25;
    if (Math.random() < 0.06) {
      bug.heading = (bug.heading || 0) + (Math.random() - 0.5) * 0.9;
    }
    const spd = bug.speed || 0.012;
    bug.x += Math.cos(bug.heading || 0) * spd;
    bug.y += Math.sin(bug.heading || 0) * spd;

    // Avoid lake water & bounds
    const bx = Math.floor(bug.x);
    const by = Math.floor(bug.y);
    if (bx < 2 || bx >= GRID_SIZE - 2 || by < 2 || by >= GRID_SIZE - 2 || state.grid[bx]?.[by]?.type === 'WATER') {
      bug.heading = (bug.heading || 0) + Math.PI * 0.8;
      bug.x = Math.max(2, Math.min(GRID_SIZE - 3, bug.x));
      bug.y = Math.max(2, Math.min(GRID_SIZE - 3, bug.y));
    }
  }

  // Replenish slow bugs near nests if population drops below 24
  if (state.bugs.length < 24 && Math.random() < 0.12 && state.nests && state.nests.length > 0) {
    const nest = state.nests[Math.floor(Math.random() * state.nests.length)];
    const bAngle = Math.random() * Math.PI * 2;
    const bDist = 2 + Math.random() * 6;
    const bugX = Math.max(2, Math.min(GRID_SIZE - 3, Math.round(nest.x + Math.cos(bAngle) * bDist)));
    const bugY = Math.max(2, Math.min(GRID_SIZE - 3, Math.round(nest.y + Math.sin(bAngle) * bDist)));
    if (state.grid[bugX]?.[bugY]?.type !== 'WATER') {
      const bugTypes: ('beetle' | 'grub' | 'centipede')[] = ['beetle', 'grub', 'centipede'];
      const bugColors = ['#854d0e', '#a16207', '#451a03', '#713f12', '#365314'];
      state.bugs.push({
        id: generateId(),
        x: bugX,
        y: bugY,
        type: bugTypes[Math.floor(Math.random() * bugTypes.length)],
        heading: Math.random() * Math.PI * 2,
        speed: 0.007 + Math.random() * 0.008,
        calories: 20 + Math.floor(Math.random() * 15),
        size: 0.4 + Math.random() * 0.25,
        color: bugColors[Math.floor(Math.random() * bugColors.length)],
        wiggle: Math.random() * 10
      });
    }
  }

  // --- Step 10: Telemetry, Demographic Census, Sanity Validation & State Consolidation ---
  state.masterTickPhase = 10;
  let carns = 0;
  let herbs = 0;
  let piscs = 0;
  let biomassKg = 0;

  for (let i = 0; i < state.dinos.length; i++) {
    const d = state.dinos[i];
    if (d.heading === undefined || d.heading === null) d.heading = 0;
    if (d.vx === undefined || d.vx === null) d.vx = 0;
    if (d.vy === undefined || d.vy === null) d.vy = 0;
    if (!Number.isFinite(d.x) || !Number.isFinite(d.y) || !Number.isFinite(d.health) || !Number.isFinite(d.heading)) {
      const errMsg = `[Ecosystem Integrity Self-Healed] Dinosaur '${d.name}' (${d.subspecies}, id=${d.id}, tier=${d.tier}) had non-finite state: x=${d.x}, y=${d.y}, health=${d.health}, heading=${d.heading}, state=${d.state}`;
      sysLogger.error('ECOSYSTEM', errMsg, { id: d.id, x: d.x, y: d.y, health: d.health, heading: d.heading, state: d.state });
      callbacks.addLog(errMsg, 'alert', { type: 'diagnostic', id: d.id });
      d.x = Number.isFinite(d.x) ? Math.max(2, Math.min(GRID_SIZE - 3, d.x)) : (d.homeNest?.x ?? GRID_SIZE / 2);
      d.y = Number.isFinite(d.y) ? Math.max(2, Math.min(GRID_SIZE - 3, d.y)) : (d.homeNest?.y ?? GRID_SIZE / 2);
      d.vx = Number.isFinite(d.vx) ? d.vx : 0;
      d.vy = Number.isFinite(d.vy) ? d.vy : 0;
      d.heading = Number.isFinite(d.heading) ? d.heading : 0;
      d.health = Number.isFinite(d.health) ? Math.max(1, d.health) : (d.maxHealth || 100);
    }
    if (d.species === 'carnivore') carns++;
    else if (d.species === 'herbivore') herbs++;
    else if (d.species === 'piscivore') piscs++;

    const baseMass = d.species === 'carnivore' ? 4500 : d.species === 'herbivore' ? 6000 : 800;
    biomassKg += Math.round(baseMass * Math.pow(d.size || 1.0, 2.2));
  }

  // Prune abandoned nests when nest count grows above 16
  if (isPriority4FoodTick && state.nests && state.nests.length > 16) {
    const activePackIds = new Set<string>();
    for (const d of state.dinos) {
      if (!d.dead && d.packId) activePackIds.add(d.packId);
    }
    for (const e of state.eggs) {
      if (e.packId) activePackIds.add(e.packId);
    }
    for (let ni = state.nests.length - 1; ni >= 0 && state.nests.length > 14; ni--) {
      const n = state.nests[ni];
      if (n.packId && !activePackIds.has(n.packId)) {
        state.nests.splice(ni, 1);
      }
    }
  }

  state.census = {
    carnivores: carns,
    herbivores: herbs,
    piscivores: piscs,
    totalDinos: state.dinos.length,
    eggs: state.eggs.length,
    critters: state.critters.length,
    fish: state.fishes?.length || 0,
    activeBiomassKg: biomassKg
  };
  state.totalElapsedTime = (state.totalElapsedTime || 0) + (1 / 60);
}

/**
 * Server Simulation Population Control & Species Rotation Mechanic:
 * Checks upon Matriarch death (or periodic population check) whether a new group should wander into Crater March.
 * Uses ecological diet balancing + species rotation history so players can expect all playable characters to rotate in over time.
 */
export function checkAndSpawnWanderingGroup(
  state: GameState,
  callbacks: { addLog: (msg: string, type?: string, meta?: any) => void; playSound: (s: string, x?: number, y?: number) => void },
  fallenMatriarch?: Dino
): boolean {
  if (!state || !Array.isArray(state.dinos)) return false;
  if (!state.speciesRotationHistory) state.speciesRotationHistory = {};
  if (!state.speciesSpawnCounts) state.speciesSpawnCounts = {};

  const livingMatriarchs = state.dinos.filter(
    (d) => d.isMatriarch && !d.dead && d.health > 0 && (!fallenMatriarch || d.id !== fallenMatriarch.id)
  );

  // Target 6 active Matriarch groups in Crater March
  const TARGET_MATRIARCH_GROUPS = 6;
  if (livingMatriarchs.length >= TARGET_MATRIARCH_GROUPS) {
    return false;
  }

  // Count active Matriarch groups by diet and subspecies
  let activeHerbGroups = 0;
  let activeCarnGroups = 0;
  let activePiscGroups = 0;
  const activeSubspecies = new Set<string>();

  for (const m of livingMatriarchs) {
    if (m.species === 'herbivore') activeHerbGroups++;
    else if (m.species === 'carnivore') activeCarnGroups++;
    else if (m.species === 'piscivore') activePiscGroups++;
    if (m.subspecies) activeSubspecies.add(m.subspecies);
  }

  const hasLake = Boolean(state.waterPools && state.waterPools.some((p) => p.isLake));
  const candidateCatalog: Array<{ subspecies: string; diet: 'herbivore' | 'carnivore' | 'piscivore' }> = [
    { subspecies: 'Triceratops', diet: 'herbivore' },
    { subspecies: 'Stegosaurus', diet: 'herbivore' },
    { subspecies: 'Ankylosaurus', diet: 'herbivore' },
    { subspecies: 'Pachycephalosaurus', diet: 'herbivore' },
    { subspecies: 'Trex', diet: 'carnivore' },
    { subspecies: 'Carnotaurus', diet: 'carnivore' },
    { subspecies: 'Spinosaurus', diet: 'carnivore' },
    { subspecies: 'Oviraptor', diet: 'carnivore' },
    { subspecies: 'Pterodactylus', diet: 'piscivore' },
    ...(hasLake ? [{ subspecies: 'Plesiosaurus', diet: 'piscivore' as const }] : []),
  ];

  const now = Date.now();
  let bestCandidate = candidateCatalog[0];
  let bestScore = -999999;

  for (const cand of candidateCatalog) {
    let score = 0;

    // 1. Strongly prefer subspecies not currently led by an active Matriarch in the crater
    if (!activeSubspecies.has(cand.subspecies)) {
      score += 500;
    } else {
      score -= 350;
    }

    // 2. Ecological diet balance score (target ~2-3 Herbivores, ~2 Carnivores, ~1-2 Piscivores)
    if (cand.diet === 'herbivore') {
      if (activeHerbGroups === 0) score += 420;
      else if (activeHerbGroups < 2) score += 260;
      else if (activeHerbGroups < 3) score += 110;
      else score -= 120;
    } else if (cand.diet === 'carnivore') {
      if (activeCarnGroups === 0) score += 400;
      else if (activeCarnGroups < 2) score += 240;
      else score -= 140;
    } else if (cand.diet === 'piscivore') {
      if (activePiscGroups === 0) score += 320;
      else if (activePiscGroups < 2) score += 140;
      else score -= 180;
    }

    // 3. Rotation History: prioritize species that haven't rotated into Crater March recently (or ever!)
    const lastSpawnMs = state.speciesRotationHistory[cand.subspecies] || 0;
    if (lastSpawnMs === 0) {
      score += 360; // Never spawned yet in this session — high priority for rotation!
    } else {
      const minutesWaiting = Math.min(30, (now - lastSpawnMs) / 60000);
      score += minutesWaiting * 24;
    }

    const spawnCount = state.speciesSpawnCounts[cand.subspecies] || 0;
    score -= spawnCount * 65;

    // Slight stochastic tie-breaker
    score += Math.random() * 25;

    if (score > bestScore) {
      bestScore = score;
      bestCandidate = cand;
    }
  }

  const chosenSubspecies = bestCandidate.subspecies;
  const categoryToSpawn = bestCandidate.diet;
  state.speciesRotationHistory[chosenSubspecies] = now;
  state.speciesSpawnCounts[chosenSubspecies] = (state.speciesSpawnCounts[chosenSubspecies] || 0) + 1;

  const packId = `pack_wander_${chosenSubspecies.toLowerCase()}_${now}`;
  const packHue = allocateDistinctPackHue(state, Math.floor(Math.random() * 360));
  const pattern: PackPattern = Math.random() < 0.5 ? 'striped' : 'spotted';

  const cx = GRID_SIZE / 2;
  const cy = GRID_SIZE / 2;
  const craterRadius = GRID_SIZE / 2 - 4;

  // Choose an entry point at the outer edge of Crater March (or outer lake edge for Plesiosaurus)
  let entryX = cx;
  let entryY = cy;
  let targetX = cx;
  let targetY = cy;

  if (chosenSubspecies === 'Plesiosaurus') {
    const lake = (state.waterPools || []).find((p) => p.isLake) || state.waterPools?.[0];
    if (lake) {
      const ang = Math.random() * Math.PI * 2;
      entryX = lake.x + Math.cos(ang) * Math.max(1, lake.radius * 0.65);
      entryY = lake.y + Math.sin(ang) * Math.max(1, lake.radius * 0.65);
      targetX = lake.x;
      targetY = lake.y;
    }
  } else {
    // Find an outer rim entry point away from water and away from rival nests
    let bestEntryScore = -9999;
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2 + Math.random() * 0.15;
      const rimDist = craterRadius - 2.2;
      const candX = Math.max(4, Math.min(GRID_SIZE - 5, Math.round(cx + Math.cos(ang) * rimDist)));
      const candY = Math.max(4, Math.min(GRID_SIZE - 5, Math.round(cy + Math.sin(ang) * rimDist)));
      const tile = state.grid[candX]?.[candY];
      if (!tile || tile.type === 'WATER' || tile.type === 'CRATER') continue;

      const inwardX = Math.round(cx + Math.cos(ang) * (craterRadius - 9.5));
      const inwardY = Math.round(cy + Math.sin(ang) * (craterRadius - 9.5));
      let minNonCohabDist = 999;
      for (const n of state.nests || []) {
        if (n.matriarchDied) continue;
        const nd = Math.hypot(n.x + 0.5 - inwardX, n.y + 0.5 - inwardY);
        if (!areSpeciesCohabitating(chosenSubspecies, categoryToSpawn, n.subspecies, n.species)) {
          if (nd < minNonCohabDist) minNonCohabDist = nd;
        }
      }
      if (minNonCohabDist > bestEntryScore) {
        bestEntryScore = minNonCohabDist;
        entryX = candX + 0.5;
        entryY = candY + 0.5;
        targetX = inwardX + 0.5;
        targetY = inwardY + 0.5;
      }
    }
  }

  const bHp = SPECIES_HP_MAP[chosenSubspecies] || 120;
  const pDefs = getPaleoDefaults(chosenSubspecies);
  const mTraits = generateRandomTraits();
  const inwardHeading = Math.atan2(targetY - entryY, targetX - entryX);

  const matriarch: Dino = {
    id: generateId(),
    x: entryX,
    y: entryY,
    vx: 0,
    vy: 0,
    heading: inwardHeading,
    name: DRONE_NAMES[Math.floor(Math.random() * DRONE_NAMES.length)],
    tier: 'elder',
    size: 0.85,
    hunger: 100,
    thirst: 100,
    health: bHp * 10,
    maxHealth: bHp * 10,
    subspecies: chosenSubspecies,
    vocalTimer: Math.random() * 200 + 100,
    isMatriarch: true,
    homeNest: undefined,
    wanderingIn: true,
    wanderingTarget: { x: targetX, y: targetY },
    gestation: 65,
    thought: `Wandering into Crater March to establish a new ${chosenSubspecies} nest in safe territory!`,
    state: 'walking',
    age: 20000 * (0.88 + Math.random() * 0.05),
    maxAge: 20000,
    skills: { hunting: 90, communication: 95, survival: 95 },
    mass: pDefs.mass,
    strikePower: (pDefs.baseDamage / 20) * 1.2,
    armorDensity: pDefs.armorRating,
    paleoData: createPaleoDataObject(chosenSubspecies),
    paleoEntry: findPaleoEntry(chosenSubspecies),
    mutationLog: MutationSystem.generateInitialHistory({
      tier: 'elder',
      age: 20000 * 0.9,
      subspecies: chosenSubspecies,
      species: categoryToSpawn,
    }),
    traits: mTraits,
    ...getThresholds(mTraits),
    packId,
    packHue,
    packPattern: pattern,
    role: 'matriarch',
    facing: 1,
    species: categoryToSpawn,
    ...generate24Traits(),
  };
  matriarch.matriarchMemoryPool = DreamcatcherDNASystem.initializeMatriarchPool(matriarch);
  matriarch.size = computeDinoOntogeneticSize(matriarch).size;
  state.dinos.push(matriarch);

  const defTraits = generateRandomTraits();
  const defGenome = DreamcatcherDNASystem.sampleClutchGenome(matriarch, matriarch.matriarchMemoryPool);
  const defender: Dino = {
    id: generateId(),
    x: Math.max(2, Math.min(GRID_SIZE - 3, entryX - Math.cos(inwardHeading) * 1.1)),
    y: Math.max(2, Math.min(GRID_SIZE - 3, entryY - Math.sin(inwardHeading) * 1.1)),
    vx: 0,
    vy: 0,
    heading: inwardHeading,
    name: DRONE_NAMES[Math.floor(Math.random() * DRONE_NAMES.length)],
    tier: 'adult',
    size: 0.75,
    hunger: 100,
    thirst: 100,
    health: bHp * 9.5,
    maxHealth: bHp * 10,
    subspecies: chosenSubspecies,
    vocalTimer: Math.random() * 200 + 100,
    isMatriarch: false,
    homeNest: undefined,
    wanderingIn: true,
    wanderingTarget: { x: targetX, y: targetY },
    gestation: 0,
    thought: `Escorting Matriarch ${matriarch.name} into Crater March to establish our new nest.`,
    state: 'walking',
    age: 20000 * 0.72,
    maxAge: 20000,
    skills: { hunting: 85, communication: 85, survival: 92 },
    mass: pDefs.mass * 0.9,
    strikePower: (pDefs.baseDamage / 20) * 1.05,
    armorDensity: pDefs.armorRating,
    paleoData: createPaleoDataObject(chosenSubspecies),
    paleoEntry: findPaleoEntry(chosenSubspecies),
    mutationLog: MutationSystem.generateInitialHistory({
      tier: 'adult',
      age: 20000 * 0.72,
      subspecies: chosenSubspecies,
      species: categoryToSpawn,
    }),
    traits: defTraits,
    ...getThresholds(defTraits),
    packId,
    packHue,
    packPattern: pattern,
    role: 'defender',
    facing: 1,
    species: categoryToSpawn,
    ...defGenome,
  };
  defender.size = computeDinoOntogeneticSize(defender).size;
  state.dinos.push(defender);

  callbacks.addLog(
    `🦕 NEW GROUP ENTERING: A wandering ${chosenSubspecies} group led by Matriarch ${matriarch.name} has entered Crater March!`,
    'info',
    { type: 'birth', x: entryX, y: entryY, subspecies: chosenSubspecies, major: true }
  );

  return true;
}

/**
 * Archives a group whose Matriarch has died, computing its Accolade & Nest EXP summary
 * and moving its members into state.archivedGroups.
 */
export function archivePackGroup(state: GameState, packId: string): ArchivedGroupRecord | null {
  if (!state || !packId) return null;
  if (!state.archivedGroups) state.archivedGroups = [];

  const existing = state.archivedGroups.find((g) => g.packId === packId);
  if (existing) return existing;

  const livingMembers = (state.dinos || []).filter((d) => d.packId === packId);
  const deceasedMembers = (state.deceasedDinos || []).filter((d) => d.packId === packId);
  const packNest = (state.nests || []).find((n) => n.packId === packId);

  const sampleMember = livingMembers[0] || deceasedMembers[0];
  const species = (packNest?.species || sampleMember?.species || 'herbivore') as 'carnivore' | 'herbivore' | 'piscivore';
  const subspecies = packNest?.subspecies || sampleMember?.subspecies || 'Dino';
  const packHue = packNest?.packHue ?? sampleMember?.packHue ?? 180;

  const nestExp = Math.round(packNest?.nestExp || 0);
  const nestLevel = packNest?.nestLevel || 1;
  const foodDelivered = packNest?.foodDeliveredCount || 0;
  const eggsHatched = packNest?.eggsHatchedCount || 0;
  const totalKills = livingMembers.reduce((acc, m) => acc + (m.kills || 0), 0);

  let title = 'Crater March Survivors';
  let badge = '🪶 Fallen Lineage';
  if (nestExp >= 100 || nestLevel >= 2) {
    title = 'Apex Sovereign Dynasty';
    badge = '👑 Legendary Nest Lineage';
  } else if (nestExp >= 50 || eggsHatched >= 3 || foodDelivered >= 4) {
    title = 'Thriving Crater Colony';
    badge = '🪺 Established Dynasty';
  } else if (totalKills >= 3) {
    title = 'Fierce Territorial Pack';
    badge = '⚔️ Bloodied Vanguard';
  }

  const summary = `Reached ${nestExp}% Nest EXP (Lv.${nestLevel}) · ${eggsHatched} Eggs Hatched · ${foodDelivered} Provision Deliveries · ${totalKills} Confirmed Kills`;

  const characters: ArchivedGroupRecord['characters'] = [];
  for (const d of deceasedMembers) {
    characters.push({
      id: d.id,
      name: d.name,
      tier: d.tier,
      growthPct: d.growthPct ?? Math.min(100, Math.round(((d.age || 0) / 20000) * 100)),
      causeOfDeath: d.causeOfDeath || 'Natural Causes',
    });
  }
  for (const m of livingMembers) {
    const prog = DreamcatcherDNASystem.computeStageAndOverallProgress(m);
    characters.push({
      id: m.id,
      name: m.name,
      tier: m.tier,
      growthPct: Math.round(prog.overallProgress || 0),
      causeOfDeath: 'Dispersed after Matriarch fell',
    });
  }

  const record: ArchivedGroupRecord = {
    id: `arch_${packId}_${Date.now()}`,
    packId,
    packHue,
    species,
    subspecies,
    archivedAt: Date.now(),
    accolade: {
      title,
      badge,
      summary,
      nestExp,
      nestLevel,
      foodDelivered,
      eggsHatched,
      totalKills,
    },
    characters,
  };

  state.archivedGroups.unshift(record);

  // Remove remaining AI members & eggs/nest of this archived group from active simulation
  state.dinos = (state.dinos || []).filter((d) => d.packId !== packId || d.isLiveControlled);
  state.deceasedDinos = (state.deceasedDinos || []).filter((d) => d.packId !== packId);
  state.eggs = (state.eggs || []).filter((e) => e.packId !== packId);
  if (state.nests) {
    for (const n of state.nests) {
      if (n.packId === packId) {
        const w = n.width || 2;
        const h = n.height || 2;
        for (let dx = 0; dx < w; dx++) {
          for (let dy = 0; dy < h; dy++) {
            const tile = state.grid?.[n.x + dx]?.[n.y + dy];
            if (tile && tile.type === 'NEST') {
              tile.type = 'DIRT';
            }
          }
        }
      }
    }
    state.nests = state.nests.filter((n) => n.packId !== packId);
  }

  return record;
}

const DISTINCT_GROUP_HUE_PALETTE = [
  10, 130, 205, 42, 285, 165, 330, 82, 240, 24, 148, 308, 60, 188, 262, 350,
];

function hueAngularDistance(a: number, b: number): number {
  const diff = Math.abs(((a % 360) + 360) % 360 - (((b % 360) + 360) % 360));
  return Math.min(diff, 360 - diff);
}

export function allocateDistinctPackHue(state: GameState, preferredHue?: number): number {
  const usedHues: number[] = [];
  if (Array.isArray(state.nests)) {
    for (const n of state.nests) {
      if (n && typeof n.packHue === 'number' && Number.isFinite(n.packHue)) {
        usedHues.push(((Math.round(n.packHue) % 360) + 360) % 360);
      }
    }
  }
  if (Array.isArray(state.dinos)) {
    const seenPackIds = new Set<string>();
    for (const d of state.dinos) {
      if (d && !d.dead && d.health > 0 && d.packId && !seenPackIds.has(d.packId)) {
        seenPackIds.add(d.packId);
        if (typeof d.packHue === 'number' && Number.isFinite(d.packHue)) {
          usedHues.push(((Math.round(d.packHue) % 360) + 360) % 360);
        }
      }
    }
  }
  if (typeof preferredHue === 'number' && Number.isFinite(preferredHue)) {
    const normPref = ((Math.round(preferredHue) % 360) + 360) % 360;
    if (usedHues.every((uh) => hueAngularDistance(normPref, uh) >= 24)) {
      return normPref;
    }
  }
  let bestCandidate = DISTINCT_GROUP_HUE_PALETTE[0];
  let bestMinDist = -1;
  for (const cand of DISTINCT_GROUP_HUE_PALETTE) {
    const minDist =
      usedHues.length === 0
        ? 360
        : Math.min(...usedHues.map((uh) => hueAngularDistance(cand, uh)));
    if (minDist >= 26) {
      return cand;
    }
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      bestCandidate = cand;
    }
  }
  for (let step = 0; step < 36; step++) {
    const cand = (step * 10 + 5) % 360;
    const minDist =
      usedHues.length === 0
        ? 360
        : Math.min(...usedHues.map((uh) => hueAngularDistance(cand, uh)));
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      bestCandidate = cand;
    }
  }
  return bestCandidate;
}

export function ensureDistinctGroupPackHues(state: GameState): void {
  if (!state) return;
  const packHueByPackId = new Map<string, number>();
  const assignedHues: number[] = [];

  const pickDistinctHue = (candidateHue?: number): number => {
    if (typeof candidateHue === 'number' && Number.isFinite(candidateHue)) {
      const norm = ((Math.round(candidateHue) % 360) + 360) % 360;
      if (assignedHues.every((h) => hueAngularDistance(norm, h) >= 24)) {
        assignedHues.push(norm);
        return norm;
      }
    }
    let bestHue = DISTINCT_GROUP_HUE_PALETTE[assignedHues.length % DISTINCT_GROUP_HUE_PALETTE.length];
    let bestDist = -1;
    for (const palHue of DISTINCT_GROUP_HUE_PALETTE) {
      const minDist =
        assignedHues.length === 0
          ? 360
          : Math.min(...assignedHues.map((h) => hueAngularDistance(palHue, h)));
      if (minDist >= 24) {
        assignedHues.push(palHue);
        return palHue;
      }
      if (minDist > bestDist) {
        bestDist = minDist;
        bestHue = palHue;
      }
    }
    for (let deg = 0; deg < 360; deg += 10) {
      const minDist =
        assignedHues.length === 0
          ? 360
          : Math.min(...assignedHues.map((h) => hueAngularDistance(deg, h)));
      if (minDist > bestDist) {
        bestDist = minDist;
        bestHue = deg;
      }
    }
    assignedHues.push(bestHue);
    return bestHue;
  };

  // 1. Register each nest's packId and guarantee its packHue is unique across all nests/groups
  if (Array.isArray(state.nests)) {
    for (let i = 0; i < state.nests.length; i++) {
      const n = state.nests[i];
      if (!n) continue;
      if (!n.packId) {
        n.packId = `pack_nest_${(n.subspecies || n.species || 'group').toLowerCase()}_${i}`;
      }
      let hue = packHueByPackId.get(n.packId);
      if (hue === undefined) {
        hue = pickDistinctHue(n.packHue);
        packHueByPackId.set(n.packId, hue);
      }
      n.packHue = hue;
    }
  }

  // 2. Register any wandering/active dino groups that don't yet have a nest entry
  if (Array.isArray(state.dinos)) {
    for (const d of state.dinos) {
      if (!d || d.dead || d.health <= 0 || !d.packId) continue;
      let hue = packHueByPackId.get(d.packId);
      if (hue === undefined) {
        hue = pickDistinctHue(d.packHue);
        packHueByPackId.set(d.packId, hue);
      }
      d.packHue = hue;
    }
  }

  // 3. Synchronize all eggs to their group's unique packHue
  if (Array.isArray(state.eggs)) {
    for (const e of state.eggs) {
      if (!e || !e.packId) continue;
      const hue = packHueByPackId.get(e.packId);
      if (hue !== undefined) {
        e.packHue = hue;
      }
    }
  }
}


