# Crater March Ecosystem Simulation — Master Technical & Design Document

**Document Version:** 4.0.0 (Server & Client Categorized Edition)  
**Target Environment:** AI Studio Full-Stack Runtime (Express + WebSocket `/ws` + React 19 + Vite 6 + Three.js + Canvas 2D)  
**Author:** AI Studio Engineering & Christopher Middleton  
**Last Updated:** November 2026  
**Export File Name:** `CRATER_MARCH_DESIGN_DOCUMENT.md`

---

## Table of Contents

- **PART I: SERVER ARCHITECTURE & SIMULATION CATEGORIES**
  - [Server Category 1: Authoritative Server Runtime, Multi-Rate Tick Loop & Persistence (`server.ts`)](#server-category-1-authoritative-server-runtime-multi-rate-tick-loop--persistence-serverts)
  - [Server Category 2: 64×64 Caldera World Generation, Biomes, Substrate Cycling & Organic 3D Nests (`src/lib/ecosystem.ts`)](#server-category-2-6464-caldera-world-generation-biomes-substrate-cycling--organic-3d-nests-srclibecosystemts)
  - [Server Category 3: Trophic Food Web, Grass-Spread-Only Flora, Carcass Spoilage, Critters & Fish Caps (`src/lib/ecosystem.ts`)](#server-category-3-trophic-food-web-grass-spread-only-flora-carcass-spoilage-critters--fish-caps-srclibecosystemts)
  - [Server Category 4: 14-Species Ecology, Growth Stages (Egg → Ancient One), Matriarch Oviposition & Group Rotation (`src/lib/ecosystem.ts`, `src/lib/paleoData.ts`)](#server-category-4-14-species-ecology-growth-stages-egg--ancient-one-matriarch-oviposition--group-rotation-srclibecosystemts-srclibpaleodatats)
  - [Server Category 5: AI Decision Hierarchy, Neuroevolution Brain, Vision-Cone Obstacle Raycasting & Herd Phalanx (`src/lib/ecosystem.ts`, `src/lib/visionSystem.ts`, `src/lib/ai/*`)](#server-category-5-ai-decision-hierarchy-neuroevolution-brain-vision-cone-obstacle-raycasting--herd-phalanx-srclibecosystemts-srclibvisionsystemts-srclibai)
  - [Server Category 6: Biomechanical Locomotion Physics, Track Masking, Anatomical Combat & Jaw Grapple (`src/lib/physics.ts`, `src/lib/combat.ts`)](#server-category-6-biomechanical-locomotion-physics-track-masking-anatomical-combat--jaw-grapple-srclibphysicsts-srclibcombatts)
  - [Server Category 7: Dreamcatcher 32-Loci DNA System, Consecutive Extraction Carryover & Somatic Mutations (`src/lib/dreamcatcherDNA.ts`, `src/lib/mutationSystem.ts`, `src/lib/sponsorSystem.ts`)](#server-category-7-dreamcatcher-32-loci-dna-system-consecutive-extraction-carryover--somatic-mutations-srclibdreamcatcherdnats-srclibmutationsystemts-srclibsponsorsystemts)
  - [Server Category 8: TikTok LIVE Webcast Connector, Gift Tier Routing, Handshake Idempotency & QA Report Engine (`server.ts`, `src/lib/tiktokLiveClient.ts`, `src/lib/viewerSync.ts`)](#server-category-8-tiktok-live-webcast-connector-gift-tier-routing-handshake-idempotency--qa-report-engine-serverts-srclibtiktokliveclientts-srclibviewersyncts)
- **PART II: CLIENT ARCHITECTURE, RENDERING & LIVE CONTROLLER CATEGORIES**
  - [Client Category 1: Hybrid 2.5D Isometric Canvas & 3D WebGL Three.js Overlay (`src/lib/renderer.ts`, `src/components/ThreeMapOverlay.tsx`, `src/lib/ModelManager.ts`)](#client-category-1-hybrid-25d-isometric-canvas--3d-webgl-threejs-overlay-srclibrendererts-srccomponentsthreemapoverlaytsx-srclibmodelmanagerts)
  - [Client Category 2: Sponsor Live Controller — Minimized Auto-Login Header, 3D Character Select & DNA Egg Comparison (`src/components/SponsorLiveController.tsx`, `src/components/CharacterSelect3DPreview.tsx`)](#client-category-2-sponsor-live-controller--minimized-auto-login-header-3d-character-select--dna-egg-comparison-srccomponentssponsorlivecontrollertsx-srccomponentscharacterselect3dpreviewtsx)
  - [Client Category 3: Sponsor Live Controller — In-Game HUD, Recovery Progress Bars, Padded Action Buttons & Client Prediction (`src/components/SponsorLiveController.tsx`, `src/lib/liveEventProcessor.ts`)](#client-category-3-sponsor-live-controller--in-game-hud-recovery-progress-bars-padded-action-buttons--client-prediction-srccomponentssponsorlivecontrollertsx-srclibliveeventprocessorts)
  - [Client Category 4: Server Controller HUD, Demographics & Lineage Archive, TikTok Overlay & Headless Runner (`src/App.tsx`, `src/components/DemographicsPanel.tsx`, `src/components/TikTokLiveOverlay.tsx`, `src/components/HeadlessRunnerModal.tsx`)](#client-category-4-server-controller-hud-demographics--lineage-archive-tiktok-overlay--headless-runner-srcapptsx-srccomponentsdemographicspaneltsx-srccomponentstiktokliveoverlaytsx-srccomponentsheadlessrunnermodaltsx)
  - [Client Category 5: Procedural Web Audio Synthesizer & Offline Phone Visual Cache (`src/lib/audio.ts`, `src/lib/assetCache.ts`)](#client-category-5-procedural-web-audio-synthesizer--offline-phone-visual-cache-srclibudiots-srclibassetcashets)
- **PART III: CHRONOLOGICAL UPDATES & EVOLUTION LOG**
  - [Summary of Recent Architectural Updates & Fixes](#part-iii-chronological-updates--evolution-log)
- **PART IV: DEPRECATED & REPLACED MECHANICS ARCHIVE**
  - [Catalog of Retired Mechanics & Their Replacements](#part-iv-deprecated--replaced-mechanics-archive)

---

# PART I: SERVER ARCHITECTURE & SIMULATION CATEGORIES

---

## Server Category 1: Authoritative Server Runtime, Multi-Rate Tick Loop & Persistence (`server.ts`)

### 1.1 What It Does
`server.ts` is the authoritative Node.js + Express + WebSocket (`ws`) backend server running on Port `3000`. Rather than relying on a browser tab to host the world, `server.ts` owns the canonical `serverGameState`, runs `updateEcosystem()` at **60 Hz (every 16.67 ms)**, processes live controller movement and combat RPCs, broadcasts tiered WebSocket delta snapshots to connected Host and Live Controller clients, and persists both world state and player DNA profiles to `.data/` on disk.

To prevent Cloud Run proxy `429 Rate Exceeded` errors when multiple mobile controllers and a Host are connected simultaneously, all simulation endpoints use primary WebSocket frames (`/ws`) with throttled HTTP fallbacks (`/api/sponsors/*`, `/api/sim/*`, `/api/tiktok/*`) that are explicitly exempted from global rate limiters.

### 1.2 Settings & Configuration
| Setting / Constant | Value | File Location | Purpose |
|---|---|---|---|
| `PORT` | `3000` | `server.ts` | Single HTTP + WebSocket port required by runtime |
| `CANONICAL_SIM_ID` | `'live_host'` | `server.ts` | Shared simulation room ID for Host & Live Controllers |
| `AUTHORIZED_HOST_EMAIL` | `'midd.chris@gmail.com'` | `server.ts` | Grants Server Controller (Host) administrative privileges |
| `MAX_LIVE_CONTROLLERS` | `20` | `server.ts` | Maximum concurrent active player-possessed dinosaurs |
| `PRIORITY_QUEUE_CONFIG.priority1CharactersHz` | `60 Hz` (`every 1 tick`) | `server.ts` | Full dinosaur locomotion, combat, and vitals broadcast |
| `PRIORITY_QUEUE_CONFIG.priority2CrittersHz` | `20 Hz` (`every 3 ticks`) | `server.ts` | Critters, fish, eggs, nests, and food sources broadcast |
| `PRIORITY_QUEUE_CONFIG.priority3AiScentHz` | `10 Hz` (`every 6 ticks`) | `server.ts` | Neural AI evaluation, scent plume diffusion, footprints |
| `PRIORITY_QUEUE_CONFIG.priority4FoodCorpseHz` | `5 Hz` (`every 12 ticks`) | `server.ts` | Grass tile spreading, carcass spoilage, flora cleanup |
| `SERVER_IDLE_SLEEP_MS` | `90,000 ms` (`90s`) | `server.ts` | Pauses tick loop when no Host or Controller is active |
| `SPONSOR_PROFILES_PATH` | `.data/sponsor-profiles.json` | `server.ts` | Persistent storage for extracted player DNA vaults |
| `AUTHORITATIVE_SNAPSHOT_PATH` | `.data/authoritative-world-state.json` | `server.ts` | Atomic disk checkpoint of live caldera world state |
| `httpServer.keepAliveTimeout` | `65,000 ms` | `server.ts` | Exceeds Cloud Run 60s load balancer timeout |

### 1.3 Code Snippets
```typescript
// Multi-Rate Priority Tick Scheduling in server.ts & ecosystem.ts
const PRIORITY_QUEUE_CONFIG = {
  priority1CharactersHz: 60, // Every 1 tick (16.67ms): Dinosaur physics, combat, player inputs
  priority2CrittersHz: 20,   // Every 3 ticks (50ms): Critters, swimming fish, nest/egg timers
  priority3AiScentHz: 10,    // Every 6 ticks (100ms): Neural brain forward pass, scent decay
  priority4FoodCorpseHz: 5,  // Every 12 ticks (200ms): Grass tile spread, carcass rot
};

// Atomic Disk Persistence for Sponsor DNA Profiles (Never wiped by Ecosystem Reset)
function flushSponsorProfilesToDisk(): void {
  if (!sponsorProfilesMemoryCache) return;
  if (!fs.existsSync(DATA_DIR_PATH)) {
    fs.mkdirSync(DATA_DIR_PATH, { recursive: true });
  }
  const tmpPath = `${SPONSOR_PROFILES_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(sponsorProfilesMemoryCache, null, 2), 'utf-8');
  fs.renameSync(tmpPath, SPONSOR_PROFILES_PATH);
}
```

### 1.4 Expected Outcome
- The simulation runs deterministically on the server at 60 FPS and automatically sleeps after 90 seconds of zero client activity to conserve CPU, waking immediately upon any WebSocket or HTTP ping.
- **Ecosystem Reset (`resetEcosystem`)** regenerates the 64×64 map, culls all stale entities, increments `currentEcosystemResetId`, and preserves all extracted player DNA saves in `.data/sponsor-profiles.json`.
- Only **Wipe Server Data (`wipeServerData`)** clears sponsor DNA vaults.

### 1.5 Notes — Everything Still Needed (Server Category 1)
- [ ] **Binary WebSocket Compression (MsgPack / Protobuf):** Currently WebSocket `sim_tick_characters` frames are JSON-serialized; binary encoding will reduce payload bandwidth by ~65% when 20 concurrent Live Controllers are active.
- [ ] **Cloud Firestore Automated Backup Sync:** Periodically mirror `.data/sponsor-profiles.json` to Firestore so extracted DNA vaults survive container redeploys across separate Cloud Run revisions.
- [ ] **Multi-Room Sharding Support:** Allow spawning overflow caldera instances (`live_host_2`) if more than 20 concurrent TikTok viewers join as Live Controllers simultaneously.

---

## Server Category 2: 64×64 Caldera World Generation, Biomes, Substrate Cycling & Organic 3D Nests (`src/lib/ecosystem.ts`)

### 2.1 What It Does
`initializeBoard()` in `src/lib/ecosystem.ts` procedurally generates a 64×64 volcanic crater basin (`GRID_SIZE = 64`) surrounded by an impassable rock crater rim (`CRATER` / `ROCK` tiles with elevation `z >= 2`). Inside the basin, it carves freshwater lakes (`WATER`, `z = -2`), shallow shorelines (`PUDDLE`), five distinct ecological biome sectors, critter burrows, geological rock formations, and species-specific **3D Organic Nests** separated by territorial buffers.

### 2.2 Settings & Configuration
| Setting / Constant | Value | File Location | Purpose |
|---|---|---|---|
| `GRID_SIZE` | `64` (64×64 tiles) | `src/constants.ts` | Total caldera world grid dimensions |
| `TILE_SIZE` | `32` | `src/constants.ts` | Logical base unit per tile |
| `craterRadius` | `GRID_SIZE / 2 - 2` (`30` tiles) | `src/lib/ecosystem.ts` | Outer volcanic rim boundary |
| `Regional Biomes` | `pine_forest`, `oak_forest`, `birch_grove`, `lush_meadow`, `riparian`, `BADLANDS` | `src/lib/ecosystem.ts` | Determines terrain substrate and native 3D tree/flora distribution |
| `Small Nest Footprint` | `1×1` tiles | `src/lib/ecosystem.ts` | Used by `Pterodactylus`, `Plesiosaurus`, `Oviraptor`, `Pachycephalosaurus`, `Deinonychus` |
| `Large Nest Footprint` | `2×2` tiles | `src/lib/ecosystem.ts` | Used by `Trex`, `Spinosaurus`, `Carnotaurus`, `Allosaurus`, `Ceratosaurus`, `Triceratops`, `Stegosaurus`, `Ankylosaurus`, `Brachiosaurus` |
| `Non-Cohabitating Nest Buffer` | `16–22` tiles (`18.5` tiles for wandering groups) | `src/lib/ecosystem.ts` | Minimum safe distance between rival species nests |
| `Cohabitating Nest Buffer` | `7.5–8.5` tiles | `src/lib/ecosystem.ts` | Allowed proximity for peaceful cohabitating species |
| `Mud Locomotion Penalty` | `-28%` speed on `MUD` tiles | `src/lib/ecosystem.ts` | Rain turns `DIRT`/`BADLANDS` into persistent `MUD` until grass colonizes it |

### 2.3 Code Snippets
```typescript
// Nest Dimensions by Character Size in src/lib/ecosystem.ts
export function getNestDimensionsForSpecies(subspecies?: string, species?: string): { width: number; height: number } {
  const sub = (subspecies || '').trim();
  const smallNestSpecies = ['Pterodactylus', 'Plesiosaurus', 'Oviraptor', 'Pachycephalosaurus', 'Deinonychus', 'Velociraptor'];
  if (smallNestSpecies.includes(sub) || species === 'piscivore' && sub !== 'Spinosaurus') {
    return { width: 1, height: 1 };
  }
  return { width: 2, height: 2 };
}

// Mud-to-Grass Colonization in updateEcosystem()
if (tile.type === 'MUD') {
  tile.grassCalories = (tile.grassCalories || 0) + (3.8 * growthRate);
  if (tile.grassCalories >= 5) {
    tile.grassStage = 1;
    tile.type = (tile.biomeZone === 'lush_meadow' || tile.biomeZone === 'riparian' || tile.biomeZone === 'oak_forest' || tile.biomeZone === 'birch_grove')
      ? 'JUNGLE'
      : 'DIRT';
  }
}
```

### 2.4 Expected Outcome
- Every Ecosystem Reset creates a rich, natural caldera with clear regional biomes, no trees or rocks spawning in water or inside nests, and organic 3D nests (twig/branch/earth mounds on land, stone-and-branch roosts on `z = 3` spires for `Pterodactylus`, and underwater pebble-and-kelp basins at `z = -2` for `Plesiosaurus`).
- Rain turns dry ground into persistent `MUD` tiles that only transition back to lush `JUNGLE` turf when grass seeds germinate and take root.

### 2.5 Notes — Everything Still Needed (Server Category 2)
- [ ] **Seasonal Water Level Fluctuations:** Expand `waterPools` radius by `+1.0` tile during `SPRING` / monsoon storms and contract shorelines into `MUD` flats during `SUMMER` droughts.
- [ ] **Subterranean Cave Shelter Mechanics:** Allow small species (`Oviraptor`, `Deinonychus`, `Pachycephalosaurus`) to enter `cave_entrance` rock structures for thermal shelter during extreme blizzards or meteor showers.

---

## Server Category 3: Trophic Food Web, Grass-Spread-Only Flora, Carcass Spoilage, Critters & Fish Caps (`src/lib/ecosystem.ts`)

### 3.1 What It Does
Manages the three trophic energy chains (**Vegetation** for Herbivores, **Fish** for Piscivores, and **Meat Carcasses / Critters** for Carnivores and `Spinosaurus`):
1. **Balanced Flora Calories & No Self-Regeneration:** Edible 3D flora objects (`melon_patch`, `berry_bush`, `flower`, `fern`, `clover`, `grass`, etc.) have balanced calorie pools (`15–45 Cal` base, `1.25x` if High Quality) and **never regenerate their own health/calories**. Once eaten down to `0 Cal`, the plant is removed from `state.trees`. New vegetation **only** sprouts organically when thriving grass tiles (`grassStage >= 2`) spread and grow!
2. **Herbivore Nest Food Stack Cap:** Dropping carried vegetation at a nest caps the bundle at `65–75 Cal` so herbivores cannot build massive 450-calorie food stockpiles.
3. **Carcass Spoilage & Critter Nest Destruction:** Meat carcasses turn into spoiled/rotten meat after `30 seconds` (`1800 ticks`), spawning scavenging critters (`badger`, `boar`, `wolf`, `stag`). When a pack's **Matriarch dies**, nearby critters automatically raid and destroy the unguarded nest (`nest.matriarchDied = true`), scavenging any remaining eggs and breaking down the nest mound.
4. **Controlled Fish Spawning:** Lake fish populations are strictly capped (`max 14–18` total across the caldera lakes) so water pools never overflow with excessive fish.

### 3.2 Settings & Configuration
| Setting / Constant | Value | File Location | Purpose |
|---|---|---|---|
| `melon_patch` Base Calories | `45 Cal` (`56 Cal` HQ) | `src/lib/ecosystem.ts` | Highest-value ground fruit patch |
| `berry_bush` Base Calories | `36 Cal` (`45 Cal` HQ) | `src/lib/ecosystem.ts` | Fruiting woodland/meadow shrub |
| `sapling` Base Calories | `32 Cal` (`40 Cal` HQ) | `src/lib/ecosystem.ts` | Tender young tree shoots |
| `broadleaf` / `mushroom` | `28 Cal` (`35 Cal` HQ) | `src/lib/ecosystem.ts` | Forest floor browse & fungi |
| `fern` / `seed_debris` / `bush` | `24–25 Cal` | `src/lib/ecosystem.ts` | Standard understory foliage |
| `clover` / `flower` / `grass` | `22 / 20 / 18 Cal` | `src/lib/ecosystem.ts` | Meadow pasture flora |
| `moss_patch` / `fallen_tree` | `16 / 15 Cal` | `src/lib/ecosystem.ts` | Low-calorie survival browse |
| `Flora Self-Regeneration` | **DISABLED (`0`)** | `src/lib/ecosystem.ts` | Depleted plants splice out at `0 Cal`; only grass tile spreading spawns new flora |
| `Dropped Vegetation Stack Cap` | `65 Cal` (AI) / `75 Cal` (Player) | `src/lib/ecosystem.ts`, `src/lib/viewerSync.ts` | Prevents oversized herbivore food stacks at nests |
| `Carcass Spoilage Timer` | `1800 ticks` (`30s` at 60Hz) | `src/lib/ecosystem.ts` | Fresh meat turns rotten & spawns scavenger critters |
| `Global Fish Cap` | `16` max swimming fish | `src/lib/ecosystem.ts` | Prevents fish overpopulation in crater lakes |

### 3.3 Code Snippets
```typescript
// Balanced Flora Calories in src/lib/ecosystem.ts
export function getFloraBaseCalories(plantType?: string): number {
  switch (plantType) {
    case 'melon_patch': return 45;
    case 'berry_bush':  return 36;
    case 'sapling':     return 32;
    case 'broadleaf':
    case 'mushroom':    return 28;
    case 'fern':
    case 'seed_debris': return 25;
    case 'bush':        return 24;
    case 'clover':      return 22;
    case 'flower':      return 20;
    case 'grass':       return 18;
    case 'moss_patch':  return 16;
    case 'fallen_tree':
    case 'hollow_log':  return 15;
    default:            return 20;
  }
}

// Priority 4 Tick: Depleted Flora Removal (No Self-Regeneration)
if (isPriority4FoodTick) {
  for (let ti = state.trees.length - 1; ti >= 0; ti--) {
    const tr = state.trees[ti];
    if (isEdible && tr.calories !== undefined && tr.calories <= 0) {
      state.trees.splice(ti, 1);
    }
  }
}
```

### 3.4 Expected Outcome
- Herbivores must actively graze and move across expanding grass meadows rather than camping on a single regenerating flower or 450-calorie nest pile.
- Depleted plants vanish cleanly, and new flowers, clover, ferns, berries, and melons emerge naturally where grass tiles reach Stage 2 and Stage 3.
- Orphaned nests whose Matriarch has died are automatically raided and dismantled by critters.

### 3.5 Notes — Everything Still Needed (Server Category 3)
- [ ] **Seasonal Flora Yield Modifiers:** Reduce grass tile spread rate by `35%` during `WINTER` frost and boost `flower` / `berry_bush` sprout probability during `SPRING` rains.
- [ ] **Aquatic Critter Variety:** Add freshwater amphibians/turtles along `riparian` shorelines as secondary prey for juvenile `Spinosaurus` and `Ceratosaurus`.

---

## Server Category 4: 14-Species Ecology, Growth Stages (Egg → Ancient One), Matriarch Oviposition & Group Rotation (`src/lib/ecosystem.ts`, `src/lib/paleoData.ts`)

### 4.1 What It Does
Governs the full life cycle and population dynamics of all **14 playable prehistoric species**:
1. **Spinosaurus Dual Diet (Piscivore + Carnivore):** `Spinosaurus` (`species: 'piscivore'`, `subspecies: 'Spinosaurus'`) is configured across both server AI and Live Controller actions to detect, hunt, grab, carry, smell, and eat **both fish and meat sources** (carcasses & live critters).
2. **7 Ontogenetic Growth Stages Including "Ancient One" (`ancient`):**
   - `egg` (0–100% incubation) → `hatchling` → `juvenile` → `sub-adult` → `adult` → `elder` → `ancient` (**Ancient One**).
   - **Ancient One Stage (`tier === 'ancient'`):** Unlocks softcap growth beyond 100% (`1.18x–1.35x` size & mass), moves slower (`0.78x` speed), burns `1.45x` more stamina while running, requires more frequent naps to recover stamina, and radiates a **group-colored aura** that flares into a **Super Saiyan fire aura** when charging/holding actions!
3. **Matriarch-Alive Requirement & Priority Egg-Laying Task:**
   - Eggs can **only** be laid if the group's Matriarch is alive (`health > 0 && !dead`).
   - When a Matriarch's gestation reaches `100%`, she sets `waitingToLayEgg = true` (displaying `"Waiting to lay egg..."` in the Live Controller Character Select) and executes a top-priority navigation task back to her Home Nest to lay the clutch.
4. **Simulated Population Control & Wandering Group Rotation (`checkAndSpawnWanderingGroup`):**
   - When a Matriarch dies, the server evaluates current ecological niche vacancies and selects the most underrepresented species from `speciesRotationHistory` / `speciesSpawnCounts` to wander in from the crater rim (`wanderingIn = true`), announcing the arrival in notifications.
   - The new Matriarch scouts inward and builds a 3D nest as soon as she is safe from non-cohabitating rival nests (`>= 18.5` tiles away).
5. **Group Lineage Archiving (`archivePackGroup`):**
   - Groups whose Matriarch has died can be archived in the Server Controller Population Panel, recording a **Group Accolade** (`badge`, `title`, `summary`, `nestExp`, `nestLevel`, `eggsHatched`, `foodDelivered`) and a simplified roster of each member's `name`, `growth`, and `causeOfDeath`.

### 4.2 Settings & Configuration
| Setting / Constant | Value | File Location | Purpose |
|---|---|---|---|
| `Playable Species Roster` | `14 Species` (`Trex`, `Spinosaurus`, `Carnotaurus`, `Allosaurus`, `Ceratosaurus`, `Deinonychus`, `Oviraptor`, `Triceratops`, `Stegosaurus`, `Ankylosaurus`, `Brachiosaurus`, `Pachycephalosaurus`, `Pterodactylus`, `Plesiosaurus`) | `src/lib/ecosystem.ts`, `SponsorLiveController.tsx` | Full roster rotating through Crater March |
| `Spinosaurus Diet` | `Piscivore + Carnivore` (`fish` + `meat` + `critters`) | `src/lib/viewerSync.ts`, `src/lib/ecosystem.ts` | Dual aquatic & terrestrial apex diet |
| `Ontogenetic Size Matching` | `computeDinoOntogeneticSize(d)` | `src/lib/ecosystem.ts` | Ensures Live Controller & AI characters share identical DNA/Matriarch-scaled 3D sizes |
| `Ancient One Movement & Stamina` | `0.78x` speed, `1.45x` sprint stamina drain | `src/lib/physics.ts`, `src/lib/ecosystem.ts` | Balances post-Elder softcap titan stage |
| `Wandering Group Check Interval` | Every `360 ticks` (`6s`) + immediate on Matriarch death | `src/lib/ecosystem.ts` | Rotates all 14 species into the crater over time |

### 4.3 Code Snippets
```typescript
// Matriarch Priority Egg-Laying Task in src/lib/ecosystem.ts
if (!d.wanderingIn && canLayMoreEggs && ((d.gestation !== undefined && d.gestation >= 100) || Boolean((d as any).waitingToLayEgg))) {
  (d as any).waitingToLayEgg = true;
  const distToNestForEgg = Math.hypot(d.homeNest.x - d.x, d.homeNest.y - d.y);
  if (distToNestForEgg > 2.2) {
    const angleToNest = normalizeAngle(Math.atan2(d.homeNest.y - d.y, d.homeNest.x - d.x) - (d.heading || 0));
    finalYawRate = Math.max(-1, Math.min(1, angleToNest * 1.45));
    finalThrottle = distToNestForEgg < 3.4 && Math.abs(angleToNest) > 0.65 ? 0.42 : 1.15;
    d.state = distToNestForEgg > 3.2 ? 'running' : 'walking';
    behaviorOverridden = true;
  }
}
```

### 4.4 Expected Outcome
- Players can expect all 14 dinosaur species to rotate into Crater March naturally as older Matriarchs perish and new groups wander in from the rim.
- `Spinosaurus` seamlessly hunts and eats both fish and meat carcasses/critters.
- Live Controller character models match AI character sizes at every growth stage based on their Matriarch's DNA.

### 4.5 Notes — Everything Still Needed (Server Category 4)
- [ ] **Ancient One Territorial Roar Buff:** Grant Ancient Ones a passive pack-wide stamina regeneration aura when resting within `6 tiles` of their Home Nest.
- [ ] **Cross-Pack Sub-Adult Dispersal:** Allow unpossessed AI sub-adults from overcrowded packs to escort newly arrived wandering Matriarchs of the same subspecies.

---

## Server Category 5: AI Decision Hierarchy, Neuroevolution Brain, Vision-Cone Obstacle Raycasting & Herd Phalanx (`src/lib/ecosystem.ts`, `src/lib/visionSystem.ts`, `src/lib/ai/*`)

### 5.1 What It Does
Controls autonomous dinosaur intelligence using a strict **Survival Priority Hierarchy** paired with a 15-input **Feedforward Neural Network (`NeuralNetwork`)** and **Smart Obstacle Pathing**:
1. **Anti-Circle-Loop Smart Pathing:**
   - AI dinosaurs previously got stuck looping in circles when trying to avoid the bounding radii of nearby characters outside their field of view or when orbiting close-range food/nests at full throttle.
   - Now, obstacle raycasting (`rayAngles = [-Math.PI/4, 0, Math.PI/4]`) and character collision avoidance **only respect another dinosaur's size when that dinosaur is inside the character's active vision cone (`isPointInVisionCone`)**, and close-range turn approaches automatically throttle down (`0.35–0.42`) when `Math.abs(angleDiff) > 0.65 rad` so AI characters turn smoothly onto targets instead of orbiting them!
2. **Herd Defensive Phalanx Formations:**
   - Under predator threat, `Triceratops` form an outward-facing **Frill & Horn Ring** while `Stegosaurus` and `Ankylosaurus` lock into a **Tail Bastion** aiming their thagomizers and tail clubs toward the attacker.
3. **Mud Wallowing (`mudCoatTimer`):**
   - Interacting on `MUD` or shorelines when hydrated coats the dinosaur in cool mud for `30 seconds` (`1800 ticks`), reducing thermal load and masking olfactory scent to **0% (`UNDETECTABLE BY SMELL`)**.

### 5.2 Settings & Configuration
| Setting / Constant | Value | File Location | Purpose |
|---|---|---|---|
| `Neural Network Topology` | `15 Inputs → Hidden Layer → 4 Outputs` (`yaw`, `throttle`, `action`, `stance`) | `src/lib/ai/neuralNetwork.ts` | Micro-steering and combat activation |
| `Vision-Cone Size Respect` | `isPointInVisionCone(other.x, other.y, myVisionCone)` | `src/lib/ecosystem.ts`, `src/lib/physics.ts` | Prevents blind 360° collision repulsion loops |
| `Close-Range Turn Throttle` | `0.35–0.42` throttle when `< 3.4 tiles` & `|yaw| > 0.65 rad` | `src/lib/ecosystem.ts` | Eliminates AI orbiting around bushes, carcasses, or nests |
| `Mud Coat Duration` | `1800 ticks` (`30 seconds`) | `src/lib/viewerSync.ts`, `src/lib/ecosystem.ts` | Grants `0%` scent signature & clears predator hunt locks |

### 5.3 Code Snippets
```typescript
// Vision-Cone-Gated Character Size Raycasting in src/lib/ecosystem.ts
const myVisionConeForRays = getCharacterVisionCone(d, state, false);
for (const other of state.dinos) {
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
```

### 5.4 Expected Outcome
- AI dinosaurs navigate smoothly around rocks, water, and visible rivals without getting stuck spinning in fast or slow circles.
- Wallowing in mud clears active scent marks and breaks predator olfactory tracking for 30 seconds.

### 5.5 Notes — Everything Still Needed (Server Category 5)
- [ ] **A* Waypoint Fallback for Complex Canyons:** Add a lightweight 8-directional waypoint cache when a dinosaur's center ray is blocked by concave rock formations for more than `90 ticks`.

---

## Server Category 6: Biomechanical Locomotion Physics, Track Masking, Anatomical Combat & Jaw Grapple (`src/lib/physics.ts`, `src/lib/combat.ts`)

### 6.1 What It Does
1. **Biomechanical Physics & Rotation Lock (`src/lib/physics.ts`):**
   - Updates linear velocity, momentum, and species-calibrated turn rates (`SPECIES_STATS`) at `60 Hz`.
   - Supports **Rotation Lock (`isRotationLocked`)** at `0.42x` speed so players and defending herbivores can strafe laterally and back up while keeping their horns, jaws, or tail weapons aimed at a threat.
2. **Bipedal vs. Quadrupedal Dinosaur Track Masking (`src/lib/ecosystem.ts`):**
   - As dinosaurs march across the caldera, their footfalls deposit persistent tracks (`footprints` & `trails`) with **alternating lateral offsets for bipedal species** (`Trex`, `Spinosaurus`, `Carnotaurus`, `Allosaurus`, `Ceratosaurus`, `Deinonychus`, `Oviraptor`, `Pachycephalosaurus`) and **paired fore/hind offsets for quadrupedal species** (`Triceratops`, `Stegosaurus`, `Ankylosaurus`, `Brachiosaurus`).
   - Repeated foot traffic increases `tile.trampleWear`, masking lush grass (`JUNGLE`) into worn dirt trails (`DIRT`).
3. **Anatomical Bone-Zone Combat & Recovery Thresholds (`src/lib/combat.ts`):**
   - Strikes evaluate 3D bone world positions (`head`, `tail`) and target 3 anatomical zones:
     - **Limb (`limbIntegrity`):** Fractures (`limbFractured = true`) below `35%`, cutting speed and disabling sprint. Heals automatically out of combat once `limbIntegrity` recovers to **`65%`**.
     - **Organ (`organIntegrity`):** Triggers internal hemorrhage (`organHemorrhage = true`) below `35%`. Mends once `organIntegrity` recovers to **`60%`**.
     - **Tail (`tailIntegrity`):** Lacerates (`tailLacerated = true`) below `35%`, reducing turning agility and tail strike power. Mends once `tailIntegrity` recovers to **`60%`**.
   - **Bleed Stacks (`1–10`) & Daze (`dazedTimer`):** Clot and recover progressively over time (`3x` faster while Napping, `1.6x` faster while Crouching).
   - **Jaw Grapple State Machine:** Heavy bite holds latch onto quarry (`grabTargetId`), unlocking **SHAKE**, **RIP FLESH**, **ANCHOR**, and **RELEASE**.

### 6.2 Settings & Configuration
| Setting / Constant | Value | File Location | Purpose |
|---|---|---|---|
| `PHYSICS_TIMESTEP` | `1 / 60` (`16.67 ms`) | `src/lib/physics.ts` | Deterministic 60 FPS physics integration step |
| `Rotation Lock Speed Multiplier` | `0.42x` base speed | `src/lib/physics.ts` | Allows tactical strafing and walking backward |
| `Limb Fracture Trigger / Heal` | Trigger `< 35%` · Heal `>= 65%` | `src/lib/combat.ts`, `src/lib/ecosystem.ts` | Governs `🦴 BONE BREAK` status & recovery progress bar |
| `Organ Bleed Trigger / Heal` | Trigger `< 35%` · Heal `>= 60%` | `src/lib/combat.ts`, `src/lib/ecosystem.ts` | Governs `🫀 ORGAN BLEED` status & recovery progress bar |
| `Tail Torn Trigger / Heal` | Trigger `< 35%` · Heal `>= 60%` | `src/lib/combat.ts`, `src/lib/ecosystem.ts` | Governs `🦎 TAIL TORN` status & recovery progress bar |
| `Bleed Clotting Interval` | `120 ticks` (walk) / `75 ticks` (crouch) / `40 ticks` (nap) | `src/lib/ecosystem.ts` | Controls bleed stack decay rate |

### 6.3 Code Snippets
```typescript
// Bipedal vs. Quadrupedal Track Lateral Offset & Grass-to-Dirt Masking in src/lib/ecosystem.ts
const isQuadruped = ['Triceratops', 'Stegosaurus', 'Ankylosaurus', 'Brachiosaurus', 'Plesiosaurus'].includes(d.subspecies || '');
const strideSign = ((d.stepCounter || 0) % 2 === 0) ? 1 : -1;
const lateralOffset = (isQuadruped ? 0.24 : 0.14) * (d.size || 0.7) * strideSign;
const perpAngle = (d.heading || 0) + Math.PI / 2;
const trackX = d.x + Math.cos(perpAngle) * lateralOffset;
const trackY = d.y + Math.sin(perpAngle) * lateralOffset;
```

### 6.4 Expected Outcome
- Heavy herbivore herds and hunting packs carve visible bipedal and quadrupedal game trails through the grass that gradually regrow when left undisturbed.
- Anatomical injuries (`Bone Break`, `Organ Bleed`, `Tail Torn`) mend predictably during rest/napping and expose exact recovery percentages (`integrity / threshold`) for the UI progress bars.

### 6.5 Notes — Everything Still Needed (Server Category 6)
- [ ] **Size-Ratio Grapple Pinning:** Automatically transition a grapple into a ground pin (`activeGrabber`) when the attacker's ontogenetic mass exceeds `1.8x` the defender's mass.

---

## Server Category 7: Dreamcatcher 32-Loci DNA System, Consecutive Extraction Carryover & Somatic Mutations (`src/lib/dreamcatcherDNA.ts`, `src/lib/mutationSystem.ts`, `src/lib/sponsorSystem.ts`)

### 7.1 What It Does
1. **32-Node Concentric Loci Ring (`DREAMCATCHER_LOCI`):**
   - 4 concentric developmental rings (`Ring 1: Juvenile`, `Ring 2: Sub-Adult`, `Ring 3: Adult`, `Ring 4: Elder`), each containing 8 mutable loci (`32 total`), serialized via 32-bit hex bitmasks (`0x00000000`–`0xFFFFFFFF`).
2. **Persistent DNA Extraction & Default Selection:**
   - Extracting a dinosaur at the Home Nest (or after the 20-minute survival timer / 100% Nest EXP) saves the character's DNA genome into `.data/sponsor-profiles.json` and `localStorage`, increments `consecutiveExtractions`, and **automatically selects the newly extracted DNA save by default** for the player's next session.
3. **Consecutive Extraction DNA Comparison & Superior Trait Selection:**
   - When spawning into a new egg with a selected DNA save, the character compares each locus between the **Saved DNA** and the **Egg's Matriarch DNA**.
   - At each growth stage unlock, consecutive extractions increase the probability (`55% base + 12% per consecutive extraction`, up to `95%`) of selecting the **higher DNA value** between the two genomes!

### 7.2 Settings & Configuration
| Setting / Constant | Value | File Location | Purpose |
|---|---|---|---|
| `Total DNA Loci` | `32 Loci` (`4 Rings × 8 Nodes`) | `src/lib/dreamcatcherDNA.ts` | Full heritable genome per dinosaur |
| `EXTRACTION_DURATION_SEC` | `1200s` (`20 minutes`) | `SponsorLiveController.tsx` | Standard survival timer to unlock extraction anywhere |
| `Nest Co-op Early Extraction` | `100% Nest EXP` (`min 10m` group age) | `src/lib/viewerSync.ts` | Unlocks extraction early at Home Nest via co-op feeding |
| `Superior Locus Roll Formula` | `Math.min(0.95, 0.55 + streak * 0.12)` | `src/lib/sponsorSystem.ts`, `SponsorLiveController.tsx` | Chance per locus to pick `Math.max(savedVal, eggVal)` |

### 7.3 Code Snippets
```typescript
// Consecutive Extraction Superior DNA Locus Selection Probability
export function getExtractionMergeSuperiorChance(consecutiveExtractions: number): number {
  const streak = Math.max(1, Number(consecutiveExtractions || 1));
  return Math.min(0.95, 0.55 + (streak - 1) * 0.12);
}
```

### 7.4 Expected Outcome
- Extracted DNA saves persist reliably across Ecosystem Resets and browser reloads, are pre-selected by default in the Character Select lobby, and visibly show locus-by-locus comparisons against the selected Egg's DNA potential.

### 7.5 Notes — Everything Still Needed (Server Category 7)
- [ ] **Ancient One 5th Halo Loci:** Add 4 specialized Ancient One apex mutations (`Titan Osteoderms`, `Primordial Bellow`, `Caldera Apex`, `Immortal Telomeres`) that unlock when growth exceeds `110%`.

---

## Server Category 8: TikTok LIVE Webcast Connector, Gift Tier Routing, Handshake Idempotency & QA Report Engine (`server.ts`, `src/lib/tiktokLiveClient.ts`, `src/lib/viewerSync.ts`)

### 8.1 What It Does
1. **Direct TikTok LIVE Connector & 3-Minute Chat Command Broadcast:**
   - Connects directly to `@username` TikTok LIVE rooms (`TikTokLiveConnection`), routing Gifts (Tiers 1–4), Follows, Likes, and Chat Commands into the simulation.
   - Every **3 minutes**, the simulation automatically posts a concise reminder of available TikTok chat commands (`!egg`, `!feed`, `!water`, `!heal`, `!rally`, `!focus`) into the notification feed instead of cluttering the screen with a permanent expandable helper box.
2. **Server-Confirmed Handshake Idempotency (`processedHandshakeIds` & `recentActionHandshakeMap`):**
   - Prevents double-clicks, mobile network lag retries, or rapid button mashing from double-spawning dinosaurs or double-firing actions. Every spawn, extract, release, and action request carries a `handshakeId` / `actionKey` that is deduplicated on the server and acknowledged back to the client before re-enabling the button.
3. **Live QA & Bug Report Voting System (`/api/reports`):**
   - Stores bug reports and new mechanics in `.data/qa_reports.json`, allowing players and testers to vote `Pass` / `Fail` and submit live bug reports directly in-app.

### 8.2 Settings & Configuration
| Setting / Constant | Value | File Location | Purpose |
|---|---|---|---|
| `Action Handshake Dedup Window` | `400 ms` per `(handle, actionId)` + `actionKey` set | `server.ts` | Blocks duplicate action triggers during network lag |
| `Spawn / Possess Lock` | `isJoiningSim` + `handshakeId` ack | `server.ts`, `SponsorLiveController.tsx` | Prevents double-clicking Spawn from creating duplicate dinos |
| `Periodic Command Notification` | Every `180,000 ms` (`3 minutes`) | `src/App.tsx` | Posts TikTok chat command tips to notification feed |

### 8.3 Code Snippets
```typescript
// Server-Side Handshake Deduplication in server.ts (executeRpcAction)
if (actionKey && processedActionKeys.has(actionKey)) {
  return {
    statusCode: 200,
    body: { success: true, deduplicated: true, handshakeConfirmed: true, actionKey },
  };
}
if (actionKey) {
  processedActionKeys.add(actionKey);
}
```

### 8.4 Expected Outcome
- Players on high-latency mobile connections can never accidentally double-spawn or double-trigger actions, and every button press receives a deterministic server handshake confirmation.

### 8.5 Notes — Everything Still Needed (Server Category 8)
- [ ] **Automated TikTok Gift Goal Scaling:** Dynamically scale Like and Gift Goal targets based on current concurrent room viewer count (`viewerCount`).

---

# PART II: CLIENT ARCHITECTURE, RENDERING & LIVE CONTROLLER CATEGORIES

---

## Client Category 1: Hybrid 2.5D Isometric Canvas & 3D WebGL Three.js Overlay (`src/lib/renderer.ts`, `src/components/ThreeMapOverlay.tsx`, `src/lib/ModelManager.ts`)

### 1.1 What It Does
Renders the 64×64 caldera world at 60 FPS by combining a **2D Isometric HTML5 Canvas** (terrain tiles, water caustics, bipedal/quadrupedal track masks, scent plumes, vision cones, and crisp overhead name/status badges) with a synchronized **Three.js Orthographic 3D WebGL Overlay** (`ThreeMapOverlay.tsx`) that renders animated `.glb` dinosaur models, 3D nature vegetation/rocks, **3D Organic Nest models** (no metal parts), and **Ancient One group-colored & Super Saiyan fire auras**.

Key visual guarantees implemented in `src/lib/renderer.ts`:
1. **Locked Overhead Name Tag & Vitals Cluster:**
   - Dinosaur name tags (`adjustedBadgeY = badgeBaseY`), HP/Stamina bars, and status tags stay locked at their exact anchor offset above each character and **never jump or shift position** to make room for other nearby badges or attack charge bars (charge bars render cleanly above the name tag).
2. **Recovery Progress Bar Behind Status Text:**
   - Every overhead status badge (`🦴 BONE BREAK`, `🫀 ORGAN BLEED`, `🦎 TAIL TORN`, `🩸 BLEED`, `💫 DAZED`, `🛌 NAPPING`, `🥚 INCUBATING`, `🟫 MUD MASKED`, `⚡ STAMPEDE`, `🌿 NOURISHED`) renders a **horizontal progress bar fill as the background behind the status text**, visually filling from `0%` to `100%` as the injury heals or timer completes!
3. **Spinosaurus Dual Scent Plumes:**
   - When playing or focusing a `Spinosaurus`, active olfactory sense (`Sniff`) renders both cyan **Fish** scent plumes and crimson **Meat Carcass** scent plumes.

### 1.2 Settings & Configuration
| Setting / Constant | Value | File Location | Purpose |
|---|---|---|---|
| `Isometric Tile Aspect` | `th = tw / 2`, `zOffset = z * (th / 4)` | `src/lib/renderer.ts` | 2:1 orthographic diamond projection |
| `Camera Zoom Range` | `1.0x` to `30.0x` | `src/lib/renderer.ts`, `src/App.tsx` | Full-map macro view down to close-up inspection |
| `Overhead Name Tag Position` | `adjustedBadgeY = badgeBaseY` (Fixed) | `src/lib/renderer.ts` | Prevents name tags from jumping vertically |
| `Status Pill Progress Fill` | `fillW = (stW - 2) * tag.progress` (`alpha = 0.38`) | `src/lib/renderer.ts` | Shows live recovery progress behind status text |
| `Ancient One Aura Shader` | Group HSL aura + hold-action fire particles | `src/components/ThreeMapOverlay.tsx` | Visualizes Ancient One stage & hold-action flare |

### 1.3 Code Snippets
```typescript
// Fixed Overhead Name Tag & Status Recovery Progress Bar Background in src/lib/renderer.ts
const adjustedBadgeY = badgeBaseY; // Locked position — never shifts for nearby badges

statusTags.forEach((tag, idx) => {
  const stW = tCtx.measureText(tag.text).width + 8;
  const stY = nextTagOffsetY + idx * (stH + 2) + stH / 2;
  const pillX = badgeBaseX - stW / 2;
  const pillY = stY - stH / 2;

  // 1. Dark base pill background
  tCtx.fillStyle = 'rgba(15, 23, 42, 0.92)';
  drawSafeRoundRect(tCtx, pillX, pillY, stW, stH, 2.5);
  tCtx.fill();

  // 2. Recovery progress bar fill behind the status text
  if (tag.progress !== undefined) {
    const fillW = Math.max(2, (stW - 2) * Math.max(0, Math.min(1, tag.progress)));
    tCtx.save();
    tCtx.globalAlpha = 0.38;
    tCtx.fillStyle = tag.color;
    tCtx.fillRect(pillX + 1, pillY + 1, fillW, stH - 2);
    tCtx.restore();
  }

  // 3. Crisp border and high-contrast status text on top
  tCtx.strokeStyle = tag.color;
  drawSafeRoundRect(tCtx, pillX, pillY, stW, stH, 2.5);
  tCtx.stroke();
  tCtx.fillStyle = '#ffffff';
  tCtx.fillText(tag.text, badgeBaseX, stY);
});
```

### 1.4 Expected Outcome
- Overhead player and dinosaur name tags stay rock-solid above their character without jumping around when passing other dinosaurs or charging attacks.
- Players can immediately see how close `Bone Break`, `Organ Bleed`, `Tail Torn`, `Bleed`, or `Dazed` is to full recovery via the progress bar filling behind the status text.

### 1.5 Notes — Everything Still Needed (Client Category 1)
- [ ] **InstancedMesh Batching for 3D Grass Patches:** Convert static 3D `grass` and `flower` meshes in `ThreeMapOverlay.tsx` to `THREE.InstancedMesh` to reduce WebGL draw calls on mobile GPUs.

---

## Client Category 2: Sponsor Live Controller — Minimized Auto-Login Header, 3D Character Select & DNA Egg Comparison (`src/components/SponsorLiveController.tsx`, `src/components/CharacterSelect3DPreview.tsx`)

### 2.1 What It Does
Provides the mobile & widescreen **Character Select Lobby** before a player spawns into the caldera:
1. **Automatic TikTok `@handle` Login & Single-Line Minimized Header:**
   - Automatically logs in using the player's saved `@handle` from `localStorage` (`crater_sponsor_handle_v1`).
   - Only shows the expanded Server & TikTok login card on the very first visit or if auto-login fails; once linked, it collapses into a **single compact top line** so the Character Select interface has maximum screen space.
2. **Background Map Rendering Paused in Lobby:**
   - While in the Character Select lobby (`isSponsorSelectScreenOpen`), the background 2D/3D caldera map loop is paused so mobile phones experience zero lag or thermal throttling while browsing 3D characters.
3. **Collapsible "Select Character" 14-Species 3D Grid:**
   - Clicking **Select Character** opens the 14-species grid showing 3D thumbnails of every dinosaur (`ALL` toggle vs `Available` only).
   - Species without eggs are grayed out with a live **Gestation `%` countdown** (or `"Waiting to lay egg..."` when at 100%) and loading spinner; species with eggs are full-color and display **Matriarch info**, **bottom-left group member count**, and **bottom-right available egg count**.
   - Selecting a species minimizes the grid and updates the button title to the selected dinosaur's name.
4. **Front-Angle 3D Character Viewer + Aligned Green Height Bar + Human Silhouette:**
   - Renders the selected dinosaur at a front-facing angle scaled so its visual top matches the top of the **green height bar**, right-aligned with a transparent **1.8m human silhouette** for true scale comparison.
5. **DNA-Spotted Egg & Saved DNA vs. Egg DNA Comparison:**
   - Below the 3D viewer, displays the 2D Egg on the left (colored with spots matching the egg's DNA potential) and species/group stats + **Saved DNA vs. Egg DNA comparison** on the right, followed by the **Spawn** button.

### 2.2 Settings & Configuration
| Setting / Constant | Value | File Location | Purpose |
|---|---|---|---|
| `HUMAN_REFERENCE_HEIGHT_M` | `1.8 m` | `CharacterSelect3DPreview.tsx` | Human scale silhouette next to 3D dinosaur |
| `Auto-Selected DNA Save` | `profile.savedDinos[0]` (Most recent extraction) | `SponsorLiveController.tsx` | Automatically selects previously extracted DNA |
| `Background Map Render Gate` | Paused when `isSponsorSelectScreenOpen === true` | `src/App.tsx` | Eliminates background GPU load during Character Select |
| `Responsive Orientation` | Vertical portrait & horizontal widescreen layouts | `SponsorLiveController.tsx` | Adapts cleanly when phone is rotated |

### 2.3 Code Snippets
```tsx
// Camera frustum & model scale matching the green height bar in CharacterSelect3DPreview.tsx
// Top of dinosaur aligns with top of green height bar (82% of viewport height)
const targetVisualHeightUnits = frustumHeight * 0.72;
const normalizedScale = targetVisualHeightUnits / Math.max(0.1, rawBboxHeight);
modelRoot.scale.setScalar(normalizedScale);
```

### 2.4 Expected Outcome
- Returning players are logged in automatically, see a clean single-line header, browse all 14 species without nested-window clutter or background map lag, compare their saved DNA against the egg's DNA, and spawn with a single server-confirmed tap.

### 2.5 Notes — Everything Still Needed (Client Category 2)
- [ ] **Interactive 3D Egg Rotation on Tap:** Allow tapping the 2D spotted egg in the stats card to preview the hatchling's skin pattern color variations on the main 3D model.

---

## Client Category 3: Sponsor Live Controller — In-Game HUD, Recovery Progress Bars, Padded Action Buttons & Client Prediction (`src/components/SponsorLiveController.tsx`, `src/lib/liveEventProcessor.ts`)

### 3.1 What It Does
Delivers the real-time 60 FPS survival controller once spawned:
1. **Fixed Top-Left Player Identity & Status Progress Bars:**
   - Top-left displays the clickable **Dreamcatcher DNA Icon**, `@handle`, growth `%` & stage, **Water `%` & Hunger `%` globes**, and active **Status Badges**.
   - The `Rotate Horizontal` prompt is anchored at the bottom-center (`fixed bottom-2`) and the DNA stats drawer opens as an `absolute top-14 left-0` popover so **nothing ever shifts or moves the player's name tag or vitals**.
   - Every status badge (`💫 DAZED`, `🩸 BLEED`, `🫀 ORGAN BLEED`, `🦴 BONE BREAK`, `🦎 TAIL TORN`, `🌿 +GROWTH SURGE`, `⚡ STAMPEDE BUFF`, `🛌 NAPPING`, `🥚 INCUBATING EGG`, `🟫 MUD MASKED`, and carried food) has a **background progress bar fill behind the status text** showing exact recovery/remaining progress!
2. **Top-Center Notifications & Top-Right Map Status + Extraction:**
   - Top-center displays live caldera notifications so Live Controllers never miss events.
   - Top-right displays **Map Status** (Weather, Temperature, Season) to the left of the **Home Nest Compass**, **20:00 Extraction Timer / Extract Button**, and **Nest Objective Board**.
3. **Redesigned Action Buttons (`ATTACK`, `RUN`, `CROUCH/NAP`, `ROAR`, `SNIFF`, `INTERACT`):**
   - Each action button has a **centered icon with comfortable padding**, with the **`T:` (Tap)** and **`H:` (Hold)** action names wrapping cleanly **above and below the icon** inside the button using full readable text height (no tiny text cramped underneath the button).

### 3.2 Settings & Configuration
| Setting / Constant | Value | File Location | Purpose |
|---|---|---|---|
| `HOLD_THRESHOLD_MS` | `240 ms` | `SponsorLiveController.tsx` | Distinguishes Tap (`< 240ms`) from Hold (`>= 240ms`) |
| `Client Velocity Projection` | 60 FPS dead-reckoning + exponential blend | `src/lib/liveEventProcessor.ts` | Smooths joystick movement between server ticks |
| `Status Recovery Progress Width` | `style={{ width: `${recPct}%` }}` behind text | `SponsorLiveController.tsx` | Visualizes Bone Break (`65%`), Organ/Tail (`60%`), Bleed & Daze recovery |

### 3.3 Code Snippets
```tsx
// Bone Break Recovery Progress Bar Behind Status Text in SponsorLiveController.tsx
{anat?.limbFractured && (() => {
  const boneRecPct = Math.max(5, Math.min(100, Math.round(((anat.limbIntegrity ?? 0) / 65) * 100)));
  return (
    <span className="relative overflow-hidden px-1.5 py-0.5 rounded border border-amber-400/80 bg-slate-950/85 text-[9px] font-mono font-black text-amber-100 drop-shadow">
      <span
        className="pointer-events-none absolute inset-y-0 left-0 bg-amber-500/45 transition-all duration-200"
        style={{ width: `${boneRecPct}%` }}
      />
      <span className="relative z-10">🦴 BONE BREAK ({boneRecPct}%)</span>
    </span>
  );
})()}
```

### 3.4 Expected Outcome
- Live Controllers have an unobstructed view of their dinosaur, readable `T:` / `H:` action buttons, real-time recovery progress bars behind every status effect, visible weather/temperature map status, and top-center notifications.

### 3.5 Notes — Everything Still Needed (Client Category 3)
- [ ] **Customizable Touch Button Scale:** Add a `Small / Medium / Large` action arc size slider in the controller quick-settings for tablet vs. compact phone screens.

---

## Client Category 4: Server Controller HUD, Demographics & Lineage Archive, TikTok Overlay & Headless Runner (`src/App.tsx`, `src/components/DemographicsPanel.tsx`, `src/components/TikTokLiveOverlay.tsx`, `src/components/HeadlessRunnerModal.tsx`)

### 4.1 What It Does
1. **Non-Overlapping Top Broadcast Stack (Server Controller):**
   - **Row 1:** Streamlined **Map Status Bar** (Weather, Temperature, Humidity, Season, Time of Day — with redundant Live and Leaderboard buttons removed).
   - **Row 2:** Background-free **TikTok LIVE Gift & Like Goal Strip** positioned directly underneath the Map Status Bar.
   - **Row 3:** **Notification Messages** positioned cleanly below the TikTok Goal Strip with zero overlap.
2. **Population & Lineage Archive Panel (`src/components/DemographicsPanel.tsx`):**
   - Displays active packs/herds with an **Archive Group** button whenever a group's Matriarch has died (`matriarchDead`).
   - Archived groups move to the **Archive Tab**, featuring a top **Group Accolade Banner** (Outcome Title, Badge, Nest Level, **Nest EXP `%`**, Eggs Hatched, Food Delivered) and a simplified character list showing only **Name**, **Growth Stage `%`**, and **Reason for Death**.
3. **Exportable Design Document & Diagnostic Suite (`src/App.tsx`, `src/components/DesignDocModal.tsx`):**
   - One-click **Export / View Design Document (`.md`)**, **Export System Logs (`.json`)**, **3D Model Auditor**, and **100x+ Headless Simulation Runner**.

### 4.2 Settings & Configuration
| Setting / Constant | Value | File Location | Purpose |
|---|---|---|---|
| `Top HUD Stack Order` | `Map Status Bar` → `TikTok Goals (No BG)` → `Notifications` | `src/App.tsx`, `TikTokLiveOverlay.tsx` | Prevents top-left/top-center HUD overlap |
| `Archived Character Fields` | `Name`, `Growth (% & Tier)`, `Cause of Death` | `src/components/DemographicsPanel.tsx` | Clean, scannable historical lineage record |
| `Headless Speed Multiplier` | `100x+` (`10,000–100,000 ticks`) | `src/components/HeadlessRunnerModal.tsx` | Rapid multi-generational evolution & CSV export |

### 4.3 Code Snippets
```tsx
// Simplified Archived Group Character Row in src/components/DemographicsPanel.tsx
<div key={member.id} className="flex items-center justify-between text-[10px] py-1 border-b border-white/5">
  <span className="font-bold text-slate-200 truncate">{member.name}</span>
  <span className="font-mono text-emerald-300">{member.growthPct}% ({member.tier})</span>
  <span className="text-rose-300/90 italic truncate max-w-[140px]">{member.causeOfDeath}</span>
</div>
```

### 4.4 Expected Outcome
- The Server Controller broadcast view is clean and non-overlapping for 9:16 and 16:9 streams, deceased Matriarch groups can be archived with full Nest EXP accolades, and the Master Design Document can be viewed or exported as `.md` at any time.

### 4.5 Notes — Everything Still Needed (Client Category 4)
- [ ] **Auto-Archive Toggle for Streamers:** Add an optional checkbox in the Population Panel to automatically archive a group `60 seconds` after its Matriarch dies and its nest is destroyed by critters.

---

## Client Category 5: Procedural Web Audio Synthesizer & Offline Phone Visual Cache (`src/lib/audio.ts`, `src/lib/assetCache.ts`)

### 5.1 What It Does
1. **Zero-Asset Procedural Web Audio (`src/lib/audio.ts`):** Synthesizes substrate-specific footsteps (`dirt`, `mud`, `water`, `rock`), formant-filtered theropod roars, herbivore bellows, eating/drinking sounds, and thunder with spatial distance attenuation and subterranean low-pass filtering.
2. **Persistent Phone Visual Asset Cache (`src/lib/assetCache.ts`):** Downloads and stores all `.glb` 3D dinosaur/nature models, 115 isometric tiles, and critter sprites into the device's `CacheStorage` / `IndexedDB` so returning mobile players load assets instantaneously offline without re-downloading.

### 5.2 Settings & Configuration
| Setting / Constant | Value | File Location | Purpose |
|---|---|---|---|
| `Visual Cache Storage Key` | `'crater-march-visual-assets-v1'` | `src/lib/assetCache.ts` | Persistent browser `CacheStorage` bucket |
| `Static Asset HTTP Cache` | `maxAge: '365d', immutable: true` | `server.ts` | Eliminates redundant `.glb` network transfers |

### 5.3 Code Snippets
```typescript
// Substrate-Specific Procedural Footstep Synthesis in src/lib/audio.ts
if (substrate === 'mud') {
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(350, now);
  filter.frequency.exponentialRampToValueAtTime(120, now + 0.14);
  filter.Q.value = 6.0;
}
```

### 5.4 Expected Outcome
- Crisp spatial sound effects with zero external audio file downloads, and instant 3D model loading from local phone cache.

### 5.5 Notes — Everything Still Needed (Client Category 5)
- [ ] **Distinct Ancient One Infrasound Roar:** Add a 45 Hz sub-bass oscillator layer when an `Ancient One` executes a heavy roar.

---

# PART III: CHRONOLOGICAL UPDATES & EVOLUTION LOG

The following updates have been implemented and verified across the Server and Client codebase:

1. **Spinosaurus Dual Diet (Piscivore + Carnivore):**
   - Updated `detectSponsorTargetContext`, `executeFoodGrabOrDrop`, `sniff`, and `interact/eat` in `src/lib/viewerSync.ts`, AI survival/foraging/provisioning/combat in `src/lib/ecosystem.ts`, scent plumes in `src/lib/renderer.ts`, and roster metadata in `SponsorLiveController.tsx` so `Spinosaurus` can detect, grab, carry, and consume both **fish** and **meat sources** (carcasses & live critters).
2. **Vegetation Calorie Rebalance & Grass-Spread-Only Growth:**
   - Lowered `getFloraBaseCalories` (`melon_patch: 45`, `berry_bush: 36`, `sapling: 32`, `broadleaf/mushroom: 28`, `fern: 25`, `bush: 24`, `clover: 22`, `flower: 20`, `grass: 18`) and reduced nest vegetation drop stacking (`65–75 Cal` max).
   - Disabled per-plant calorie self-regeneration; depleted plants are removed (`state.trees.splice`) when eaten to `0 Cal`, and new flora only sprouts when thriving **grass tiles spread and grow**.
3. **Recovery Progress Bars Behind Status Text:**
   - Added horizontal recovery/duration progress bar fills behind the status text on both **2D Canvas overhead status tags** (`src/lib/renderer.ts`) and **Live Controller HUD status badges** (`src/components/SponsorLiveController.tsx`) for `Bone Break` (`limbIntegrity / 65`), `Organ Bleed` (`organIntegrity / 60`), `Tail Torn` (`tailIntegrity / 60`), `Bleed`, `Dazed`, `Napping`, `Incubating Egg`, `Mud Masked`, `Stampede`, and `Growth Surge`.
4. **Locked Player & Dinosaur Name Tag Positions:**
   - Removed the vertical anti-overlap displacement loop on dinosaur overhead name badges in `src/lib/renderer.ts` and moved the attack charge bar above the nameplate so dinosaur name tags and status tags never jump or shift position. Anchored the Live Controller top-left player identity HUD so banners and drawers never push it down.
5. **Live Controller Auto-Login, Minimized Header & 3D Character Select Overhaul:**
   - Auto-logs in saved `@handle` profiles and collapses the Server/TikTok connection header to a single line once connected.
   - Added collapsible **Select Character** 14-species 3D thumbnail grid with `ALL` toggle, live gestation `%`, `"Waiting to lay egg..."` status, group/egg corner badges, front-angle 3D viewer aligned with the right-aligned green height bar + human silhouette, and DNA-spotted Egg vs. Saved DNA comparison.
   - Paused background map rendering while in Character Select to prevent mobile lag.
6. **Ancient One Growth Stage, 3D Organic Nests, Critter Nest Destruction & Track Masking:**
   - Added the post-Elder **Ancient One (`ancient`)** stage with softcap growth, slower movement, higher sprint stamina drain, extra naps, and group-colored/Super Saiyan hold-action fire aura.
   - Replaced 2D/metallic nests with organic 3D nests that critters automatically destroy when a Matriarch dies.
   - Added bipedal vs. quadrupedal offset dinosaur tracks that mask grass tiles into dirt trails.

---

# PART IV: DEPRECATED & REPLACED MECHANICS ARCHIVE

The following legacy mechanics have been officially **deprecated and removed** from active execution, preserved here for historical reference:

| Deprecated Mechanic | Legacy Behavior | Reason for Deprecation | Active Replacement |
|---|---|---|---|
| **1. Per-Plant Calorie Self-Regeneration & High Flora Calories** | Individual flowers, berry bushes (`140 Cal`), and melon patches (`240 Cal`, `384 Cal` HQ) regenerated their own calories back to `maxCalories` every few seconds and stacked up to `450 Cal` at herbivore nests. | Allowed herbivores to accumulate massive stacks of food and camp in one spot, making herbivore survival too easy. | **Grass-Spread-Only Flora Growth:** Lowered flora calories (`15–45 Cal`), capped nest stacks at `65–75 Cal`, and removed depleted plants (`0 Cal`) so new flora only sprouts from grass tiles spreading and growing. |
| **2. Spinosaurus Fish-Only Diet Restriction** | `Spinosaurus` was restricted strictly to `foodCategory === 'fish'` and could not eat meat carcasses or snatch terrestrial critters. | Biologically and gameplay-wise, `Spinosaurus` is both a Piscivore and a Carnivore. | **Dual Piscivore + Carnivore Diet:** `Spinosaurus` now detects, grabs, carries, smells, and eats both fish and meat carcasses/critters. |
| **3. Dynamic Jumping / Shifting Overhead Name Tags** | `placedDinoBadgeRects` shifted `adjustedBadgeY -= 34` up to 4 times whenever another badge was nearby, and attack charge bars pushed status tags downward. | Caused the player's name tag and status cluster to jump up and down erratically during movement and combat. | **Fixed Anchor Overhead Name Tags:** `adjustedBadgeY = badgeBaseY` is locked above the character, charge bars render above the name tag, and status tags never shift. |
| **4. 360° Blind AI Size Repulsion (AI Circle-Looping Bug)** | AI obstacle raycasting and physics repulsion respected character sizes in 360° even when behind the dinosaur, and approached close targets at full throttle. | Caused AI dinosaurs to get stuck orbiting targets or spinning in fast and slow circles in one spot. | **Vision-Cone-Gated Size Avoidance & Turn Throttle:** Character size is only respected inside the dinosaur's vision cone (`isPointInVisionCone`), with automatic throttle reduction on sharp close-range turns. |
| **5. 2D Nest Sprites & Metallic Nest Parts** | Nests used flat 2D images or procedural geometry with metallic-looking grey cylinders. | Looked artificial and clashed with the 3D prehistoric wilderness. | **Organic 3D Nests:** Built from woven twigs, branches, earth mounds, moss, and natural stone spires, destroyed automatically by critters when the Matriarch dies. |
| **6. Nested Multi-Window Character Select & Separate 3D Egg** | Character Select had multiple nested scrolling boxes, a 3D egg inside the main character viewport, and rendered the full map behind the modal. | Caused mobile lag and cluttered small phone screens in vertical/horizontal orientations. | **Streamlined Single-Window Lobby:** Pauses background map rendering, uses a collapsible 14-species 3D grid, moves the spotted 2D egg to the DNA comparison card, and aligns the 3D character with the right-aligned green height bar + human scale. |
| **7. Action Text Below Action Icons** | Live Controller action buttons placed small `Tap` / `Hold` labels underneath the circular buttons. | Hard to read on mobile screens and wasted interior button space. | **Padded Centered Icon with Wrapped `T:` / `H:` Text:** Action icon is centered with padding while `T:` and `H:` labels wrap above and below inside the button at full readable height. |
| **8. Expandable TikTok Chat Commands Helper Box & Opaque Goal Panel** | A permanent expandable helper box listed chat commands on screen, and the TikTok Goal panel had an opaque dark background overlapping notifications. | Blocked the simulation viewport and overlapped top HUD elements. | **Transparent Goal Strip + 3-Minute Notification Reminders:** TikTok Goals render with a transparent background directly under the Map Status Bar, Notifications sit cleanly below that, and chat commands are posted to notifications every 3 minutes. |
| **9. Unthrottled Client Snapshot Pushes (`429 Rate Exceeded`)** | Clients repeatedly POSTed full state snapshots and unthrottled HTTP polls to the server. | Triggered Cloud Run load balancer `429 Rate Exceeded` white screens. | **Authoritative Server WebSocket `/ws` + Rate-Limit Exemption:** Server owns the simulation loop, pushes 60Hz/20Hz deltas over WebSocket, and exempts simulation endpoints from rate limiters. |
| **10. Procedural `grass.png` / `dirt.png` / `water.png` Fallbacks** | Early builds generated flat canvas fallback textures when tileset images were missing. | Visually inconsistent with the 115-tile isometric catalog. | **Authentic 115-Tile Catalog + Track Masking:** Uses `tile_000`–`tile_114` with dynamic grass stages (0–3) and bipedal/quadrupedal footprint masking. |

---

*End of Crater March Master Technical & Design Document (v4.0.0).*
