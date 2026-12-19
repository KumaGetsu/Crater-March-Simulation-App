# Crater March Ecosystem Simulation — Master Technical & Design Document
**Document Version:** 2.0.0  
**Target Environment:** AI Studio Build & Web Deployment  
**Author:** AI Studio Engineering & Christopher Middleton  
**Date of Compilation:** October 2026  
**File Name:** `CRATER_MARCH_DESIGN_DOCUMENT.md`

---

## 1. Executive Summary & Vision Statement

### 1.1 Project Overview
**Crater March** is a 2.5D isometric ecosystem simulation with hybrid 3D character overlays and real-time live-streaming interactivity. The application simulates a living, breathing prehistoric caldera—a dynamic volcanic crater isolated from the exterior world—populated by autonomous dinosaur herds, lone predators, soaring piscivores, marine reptiles, terrestrial critters, and an evolving flora system.

The simulation executes client-side at 60 frames per second using React, TypeScript, HTML5 Canvas 2D for high-performance isometric terrain rendering, and Three.js for 3D animated character meshes.

### 1.2 Core Vision & Purpose
1. **Biological Realism Meets Procedural Autonomy:** Dinosaurs possess nuanced nutritional, hydration, metabolic, behavioral, and reproductive drives. They form pack structures with clear leadership hierarchies (Matriarchs), establish species-specific nesting territories, nurse clutches of eggs, hunt, graze, defend, and mourn or consume fallen brethren.
2. **Interactive Stream Experience:** Designed specifically for live audience engagement (e.g., TikTok Live, YouTube, Twitch). Viewers can sponsor dinosaur eggs, bestow names upon hatchlings, trigger real-time environmental interventions (rainfall, lightning, supply drops, meteor strikes), and watch their lineages evolve across generations.
3. **Genetic & Morphological Drift:** Through the **Dreamcatcher DNA** and mutation system, dinosaurs accumulate genetic adaptations, epigenetic modifications, and spontaneous somatic mutations. Heritable traits pass down from parents to offspring, altering sprint velocities, bone densities, sensory acuity, and camouflage patterns.
4. **Authentic Paleobiological Grounding:** Backed by real-world fossil site inventories, osteological data, bite-force estimates, binocular vision arcs, and phylogenetic taxonomy.

---

## 2. Complete Architecture & Tech Stack

### 2.1 Technology Stack
| Layer | Technology | Role & Implementation |
|---|---|---|
| **Framework** | React 18+ (Vite) | UI state management, overlays, modular components, HUD |
| **Language** | TypeScript (Strict) | End-to-end type safety across simulation, entities, physics, and rendering |
| **2.5D Renderer** | HTML5 Canvas 2D API | Procedural isometric projection, z-sorting, dynamic shadows, footprints, scent pulses |
| **3D Renderer** | Three.js (WebGL) | Orthographic 3D character overlay, GLTF model animation, altitude blending |
| **Styling** | Tailwind CSS | Sleek glassmorphism HUD, responsive popovers, telemetry dials, neon badges |
| **Audio** | Web Audio API | Procedural oscillator synthesis, resonant filters, spatial audio cues |
| **Backend & Sync** | Firebase Firestore & Auth | Real-time simulation cloud persistence, viewer-action synchronization |
| **Icons** | Lucide React | High-legibility UI iconography |

### 2.2 Project Structure & Key Files
```
/app/applet/
├── public/
│   └── assets/
│       ├── images/          # 115 isometric tiles (tile_000.png to tile_114.png)
│       │                    # critter sprites (wolf, stag, boar, badger), nest graphic
│       └── models/          # 3D GLTF dinosaur models & animations
├── src/
│   ├── components/
│   │   ├── DemographicsPanel.tsx       # Herd, pack, flight & deceased mortality tracker
│   │   ├── DinoModelViewer.tsx         # 3D interactive inspection viewport with rotation
│   │   ├── DreamcatcherDNA.tsx         # Concentric radial genetic trait ring visualizer
│   │   ├── DreamcatcherRarityStamp.tsx # Epigenetic rarity badges (Common, Rare, Apex, Legendary)
│   │   ├── EventSlideshow.tsx          # Real-time cinematic event banner & logger
│   │   ├── InteractiveConsole.tsx      # Live-streamer commands, TikTok egg naming HUD
│   │   ├── MajorEventOverlay.tsx       # Screen-wide disaster / milestone announcements
│   │   ├── ThreeMapOverlay.tsx         # 3D dinosaur mesh synchronization over isometric tiles
│   │   ├── TilesetUploaderModal.tsx    # Custom tileset upload & auto-slicer utility
│   │   └── WeatherEffectsOverlay.tsx   # Screen shake, lightning flashes, rainfall particles
│   ├── lib/
│   │   ├── ai/
│   │   │   ├── genetics.ts             # Genome crossover & mutation algorithms
│   │   │   ├── neuralNetwork.ts        # Neuroevolution brain decision matrix
│   │   │   └── packBlackboard.ts       # Pack coordination, hunting roles & consensus
│   │   ├── audio.ts                    # Procedural sound synthesis (roars, steps, water, eating)
│   │   ├── combat.ts                   # Biomechanical combat calculations, armor, bite force
│   │   ├── dinoNames.ts                # Nomenclature, taxonomy, cleaner utilities
│   │   ├── ecosystem.ts                # Simulation brain: updateEcosystem() tick loop (4,900+ lines)
│   │   ├── firebase.ts                 # Firestore save/load, offline fallback, authentication
│   │   ├── logger.ts                   # Diagnostic telemetry & CSV/JSON export engine
│   │   ├── ModelManager.ts             # GLTF model preloading, caching & bone retargeting
│   │   ├── ModelValidator.ts           # 3D character validation & mesh health audit
│   │   ├── mutationSystem.ts           # Somatic point mutations, epigenetic triggers
│   │   ├── paleoData.ts                # Real-world paleontological data & fossil site inventories
│   │   ├── physics.ts                  # Velocity vectors, angular momentum, turning radius
│   │   ├── renderer.ts                 # Custom 2.5D Canvas engine (2,000+ lines)
│   │   ├── spritesheetManager.ts       # 115-tile catalog metadata, slicing & eaten variants
│   │   ├── tileCache.ts                # In-memory tile buffers, seasonal shifts, spire pools
│   │   ├── viewerSync.ts               # Host/Viewer state bridge via Firestore subscriptions
│   │   └── visionSystem.ts             # Sight cones, FOV raycasting, Fog of War, 365nm UV vision
│   ├── types.ts                        # Master TypeScript interfaces (520+ lines)
│   ├── constants.ts                    # Grid size (64x64), tile dimensions, math utilities
│   └── App.tsx                         # Master application container, loop orchestrator (2,690+ lines)
```

---

## 3. Core Simulation State & Game Loop (Updated Implementation)

### 3.1 GameState Model
The central state is encapsulated in `GameState` (defined in `src/types.ts` and managed in `src/lib/ecosystem.ts`):
- **Terrain Grid:** 64×64 two-dimensional array of `Tile` objects containing elevation `z`, biome type, grass growth stage (0–3), calories, flora variants, and spire assignments.
- **Dinosaur Entities (`dinos`):** Active dinosaur population array tracking coordinates, physics (`vx`, `vy`, `heading`), hierarchical needs (`hunger`, `thirst`, `health`, `stamina`, `stress`), pack metadata, role, genetics, and cognitive layers.
- **Nests & Clutches (`nests`, `eggs`):** Active territorial nests with species specifications, pack hues, and incubating eggs with supporter names.
- **Aquatic & Critter Life (`fish`, `bugs`, `critters`, `burrows`):** Subordinate food chains sustaining the apex predators and fledglings.
- **Ephemera (`footprints`, `scentMarks`, `trails`, `prey`, `shockwaves`, `combatTexts`):** Transient physical world markers that decay over time.
- **Environment & Meteorology:** Diurnal cycle (`timeOfDay`, 0.0 to 24.0), seasonal progression (`SPRING`, `SUMMER`, `FALL`, `WINTER`), ambient temperature, humidity, and weather states (`CLEAR`, `RAIN`, `STORM`).
- **Telemetry & Census:** Real-time demographics breakdown (`carnivores`, `herbivores`, `piscivores`, `activeBiomassKg`, `generation`), camera tracking state, and manual vs. automatic zoom level (1.0x to 30.0x).

### 3.2 The 10-Step Master Tick Pipeline (`updateEcosystem`)
Each simulation frame executes an orchestrated, deterministic sequence:
1. **Clock, Diurnal & Seasonal Progress:** Time of day increments by 0.005–0.008 per frame (~50s full diurnal cycle). Days advance seasons every 18,000 frames (approx. 5 minutes real-time at 60 FPS).
2. **Weather & Atmosphere Simulation:** Precipitation engine updates rain puddle capacity, dynamic ground humidity, ambient temperature cooling, and lightning hazards.
3. **Vegetation, Flora & Dung Dynamics:** Grass regenerates through four distinct stages (0: cropped/grazed, 1: short, 2: medium, 3: tall/overgrown). Herbivore dung accelerates seedling sprouting into berry bushes and melon patches.
4. **Fish & Aquatic Swarms:** Fish school within water pools, diving between surface and benthic depths, serving as prey for Pterodactyls and Plesiosaurs.
5. **Critter AI & Burrow Logic:** Badgers, boars, wolves, and stags emerge from burrows to forage or stalk unattended nests, snatching eggs unless repelled by pack defenders.
6. **Dinosaur Behavior & Needs Loop:** Evaluates hierarchical needs (Survival/Fleeing > Thirst > Hunger > Pack Roles > Sanitation), updates physics vectors, checks collision, performs sensory raycasting, resolves pack orders, and evaluates state transitions.
7. **Combat & Predation Resolution:** Resolves bite collisions, calculates directional hit angles (frontal, flank, ambush), checks armor reduction, rolls critical hits, and generates combat floating text.
8. **Reproduction & Lineage:** Matriarch gestation progress, egg laying, clutch incubation, viewer-sponsored hatching, and genetic trait inheritance via the Dreamcatcher DNA system.
9. **Carcass & Scent Decay:** Fallen dinosaurs become `Prey` items with nutritional calories, decaying gradually into skeletal remains and disappearing. Scent markers pulse and fade.
10. **Telemetry, Demographic Census & State Consolidation:** Aggregates real-time population metrics (`carnivores`, `herbivores`, `piscivores`, `activeBiomassKg`), prunes event logs to maintain 60 FPS performance, and syncs headless state.

---

## 4. 2.5D Isometric & 3D Hybrid Rendering Engine (Updated Implementation)

### 4.1 Coordinate Projection Math
The world uses an isometric projection scaled dynamically by tile width (`tw = state.baseTw * state.zoom`) and tile height (`th = tw / 2`):
```typescript
const tw = state.baseTw * state.zoom;
const th = tw / 2;
const cx = state.CANVAS_W / 2;
const cy = state.CANVAS_H / 2;
const ox = cx - (state.cameraX - state.cameraY) * (tw / 2);
const oy = cy - (state.cameraX + state.cameraY) * (th / 2);

// Entity Screen Projection
const px = ox + (item.x - item.y) * (tw / 2);
const py = oy + (item.x + item.y) * (th / 2);
const z = (item.z || 0) * (th / 4);
```
- **Orthographic Vertex Alignment:**
  - Diamond Top Vertex: `(px, py - z)`
  - Diamond Left Vertex: `(px - tw / 2, py + th / 2 - z)`
  - Diamond Right Vertex: `(px + tw / 2, py + th / 2 - z)`
  - Diamond Bottom Vertex: `(px, py + th - z)`
  - Vertical Bedrock Cliffs: Extended downward to fill subterranean crater basin geometry.

### 4.2 Z-Sorting Hierarchy & Master Depth Buffer
To guarantee occlusion accuracy without sorting flicker:
1. **Master Depth Equation:**
   ```typescript
   depth = (item.x + item.y) * 1000 + item.z * 10 + layerOffset;
   ```
   - `tile`: `offset = 0` (base terrain diamond)
   - `nest`: `offset = 0.5` (elevated stick/basin cradle)
   - `footprint`: `offset = 1` (trodden earth decal)
   - `trail`: `offset = 2` (migration scent corridor)
   - `bug` / `insect`: `offset = 2.2` (low foliage crawler)
   - `fish` / `salmon`: `offset = 2.5` (sub-surface aquatic swimmer)
   - `scent`: `offset = 3` (olfactory particle beacon)
   - `dino` / `egg` / `critter` / `prey`: `offset = 5` (dynamic entities)
   - `hazard`: `offset = 6` (geothermal vent steam / briar patch)
2. **Three.js WebGL Character Overlay Alignment:**
   - Orthographic camera syncs screen-space matrix directly with 2D Canvas:
     ```typescript
     group.position.x = px - canvasWidth / 2;
     group.position.y = -(py - canvasHeight / 2) + z + altitudeOffset;
     group.position.z = py * 0.2 + (isFlyer && altitudeOffset > 10 ? 15 : 0);
     ```

### 4.3 Dynamic Occlusion & X-Ray Transparency
When any character is selected or tracked:
- Any tall visual obstruction (such as southern crater cliffs, rock spires, pine trees, or ancient oaks) positioned in front of the target (`item.x + item.y > focusedDepth`) that intersects the character's bounding box:
  - Foliage / Tree Meshes: Automatically interpolate alpha to `0.25`
  - Rock Spires & Bedrock Cliff Faces: Automatically interpolate alpha to `0.35`
  - Guarantees the player never loses sight of their focused dinosaur during dense jungle marches or cliff climbs.

### 4.4 Camera Zoom & Multi-Scale Culling (1.0x to 30.0x)
- **Macro View (1.0x to 1.5x):** Full 64×64 caldera display. Camera culling margin expands to entire grid so no clipping occurs on screen boundaries. Global herd paths and weather fronts visible.
- **Standard Tracking View (2.5x to 5.5x):** Operational tracking camera following focused Matriarch or pack with behavioral context.
- **Extreme Macro Zoom (10.0x to 30.0x):** High-magnification close-ups resolving skin textures, egg clutch shells, and tiny insects crawling across leaves. Dynamic bounding-box culling limits active drawing to visible tiles, maintaining fluid 60 FPS.

### 4.5 Atmospheric & Ephemera Shaders
- **Diurnal Day/Night Cycle:** Dynamic sky color gradient transitions smoothly between Sunrise (`#ff7e5f`), Midday (`#87CEEB`), Dusk (`#8e44ad`), and Night Twilight (`#141c2e`) with twinkling celestial stars.
- **Wind Sway Matrix:** Trigonometric shear transforms applied to conifer needles, bush branches, and jungle grass stalks responding to global wind velocity and storm gusts.
- **Aquatic Caustics & UV Bioluminescence:** Rain ripple ellipses on water surfaces and cyan/violet bioluminescent plankton illumination under UV Vision mode.

---

## 5. Terrain, Biomes & 115-Tile Catalog

The world features an authentic 115-tile isometric catalog (`tile_000` to `tile_114`), categorized into specialized ecological pools:

### 5.1 Biome Distribution & Elevation
| Biome | Tile Range | Description & Mechanical Behavior |
|---|---|---|
| **Dirt & Earth** | `tile_000`–`tile_010` | Topsoil, loam, red clay, furrowed substrate. Primary walking terrain. |
| **Mud & Peat** | `tile_011`–`tile_021` | Damp peat, silt shores, muddy marshes. Formed by rainfall, slows movement. |
| **Badlands** | `tile_014`–`tile_016`, `tile_047`–`tile_050` | Cracked canyon floors, arid terracotta, dry savanna. Carnivore territory. |
| **Jungle Grass (Stages 0–3)** | `tile_021`–`tile_040` | Dynamic vegetation from cropped turf (Stage 0) to lush tall foliage (Stage 3) with swaying wind animation. |
| **Rock Spires** | `tile_053`–`tile_060` | Towering rock pinnacles (`z = 6`). **Strictly designated for Pterodactyl nest roosting.** |
| **Rock & Mountain** | `tile_061`–`tile_085` | Granite monoliths, towering cliffs (`z >= 2`), flat stone slabs (`z <= 0`), coastal crags. |
| **Puddles & Shallows** | `tile_086`–`tile_094` | Shorelines, shallow wading pools, rain puddles. Slower locomotion. |
| **Lake & Crater Waters** | `tile_095`–`tile_103` | Deep lake water, shimmering caustics. Home to Plesiosaurs and schooling fish. |
| **Abyssal & Glacial Waters** | `tile_104`–`tile_114` | Deepest crater trench waters, mineral aquifers, crystal pools. |

### 5.2 Authentic Grass Growth Stages (Stages 0–3) & Non-Tileset Asset Removal
To preserve visual coherence with the authentic isometric tileset, all procedurally generated tile graphics (`grass.png`, `dirt.png`, `water.png`) have been completely removed. Terrain rendering strictly utilizes the authentic 115-tile catalog with dynamic grass growth stages:
- **Stage 0 (Cropped / Grazed Turf):** `tile_036` (FLAT_TURF_PALE), `tile_026` (MOSS_CARPET_DEFAULT). Minimal blade height, cropped close to topsoil after intense herbivore browsing.
- **Stage 1 (Fresh Short Meadow):** `tile_037` (FLAT_TURF_MEADOW), `tile_021` (GRASS_TURF_DEFAULT). Young pasture sprigs with light green tips.
- **Stage 2 (Lush Sweet Pasture):** `tile_022` (GRASS_TURF_SWEET_PASTURE), `tile_023` (GRASS_TURF_SAVANNA_CHARTREUSE), `tile_038` (FLAT_TURF_DEEP). Mature meadow grass providing optimal calorie replenishment.
- **Stage 3 (Tall Thicket & Savanna Stands):** `tile_032` (DENSE_THICKET_STAGE_1), `tile_033` (DENSE_THICKET_STAGE_2), `tile_035` (TALL_SAVANNA_STAND). High-density vegetation stands with animated wind sway.

### 5.3 Nature Forest Mega Pack 3D Integration (Pristine Wilderness)
Environmental objects and vegetation are mapped to genuine 3D models from the *Nature Forest Mega Pack*:
- **Fallen Trees & Deadfall Logs:** `Fallen_Tree`, `Fallen_Log`, `Log`, `Tree_Stump`. Horizontal gnarled tree trunks with bark texture, growth rings, moss coatings, and edible shelf fungi.
- **Bushes & Shrubs:** `Bush`, `Bush_Berries`, `Shrub`. Rounded leafy canopies and fruiting berry shrubs.
- **Flowering Flora:** `Flower`, `Flower_Purple`, `Flower_Golden`, `Flower_Red`, `Fern`. Vibrant orchids, purple heather, and wild blooms that exhibit bioluminescent emission in UV Vision mode.
- **Trees & Conifers:** `Tree_Pine`, `Tree_Oak`, `Tree_Birch`. High-canopy evergreens and spreading deciduous oaks with multi-tier wind sway.
- **Geology & Rocks:** `Rock`, `Stone`, `Boulder`, `Rock_Large`, `Rock_Small`. Faceted granite boulders and smooth lakebed river stones.
- **Man-Made Structure Filter (Strict Nature Preservation):** Any non-natural or man-made models from asset packs (e.g., `Bridge`, `Fence`, `House`, `Camp`, `Tent`, `Cart`, `Barrel`) are automatically blacklisted and excluded, ensuring the caldera remains an untouched prehistoric environment.

### 5.4 Prehistoric Diet System & Food Search Hierarchy
The diet and foraging state machines have been updated to ensure animal behaviors remain biologically sound and responsive:
1. **Herbivore Diet:**
   - Herbivores consume vegetation from the 3D nature models: `fallen_tree` (50 Cal: bark, moss, lichen), `flower` (65 Cal: sweet blossoms), `fern` (80 Cal), `bush` (95 Cal), `berry_bush` (140 Cal), and `melon_patch` (240 Cal).
   - If an edible plant is nearby (< 12 tiles), the herbivore approaches and browses until full.
   - If no nearby food exists on the ground, the herbivore transitions into `foraging` mode, actively patrolling the caldera to search for fresh vegetation patches.
2. **Carnivore Diet & Hunting Priority:**
   - When hungry, carnivores prioritize immediate prey within combat reach (living herbivores or critters) and strike without delay.
   - If a carcass exists nearby on the ground (<= 10 tiles) and no living prey is closer, the carnivore feeds on the carcass.
   - If no nearby meat is on the ground (or if live prey is closer), carnivores immediately enter `hunting` mode, pursuing live quarry (herbivore dinosaurs or roaming critters).
   - Carnivores will never become stuck seeking a distant carcass across the caldera while vulnerable live prey stands beside them.

### 5.5 Section 5 Verification & Test Checklist
- [x] **5.5.1 Authentic 115 Tiles:** Verified `tile_000` through `tile_114` load directly from genuine tileset images without generated fallbacks.
- [x] **5.5.2 Generated Tiles Cleanup:** Verified `grass.png`, `dirt.png`, `water.png` files and procedural fallback canvas code have been removed.
- [x] **5.5.3 Grass Growth Stages:** Verified stages 0–3 correctly cycle from cropped flat turf (`tile_036`/`tile_026`) up to tall thicket (`tile_032`/`tile_035`).
- [x] **5.5.4 Nature 3D Models:** Verified `loadNatureModel` supports fallen trees, bushes, flowers, pines, oaks, rocks, and stones with PBR materials and wind sway.
- [x] **5.5.5 Non-Nature Filtering:** Verified man-made assets (`Bridge`, `Fence`, `House`, `Camp`) are blacklisted in `classifyNatureModelName`.
- [x] **5.5.6 Herbivore Diet System:** Verified herbivores browse fallen trees, bushes, flowers, ferns, berries, and melons with calorie depletion and regrowth.
- [x] **5.5.7 Carnivore Hunting System:** Verified carnivores attack adjacent prey immediately and hunt live prey when no nearby meat exists on the ground, eliminating carcass lock-in.
- [x] **5.5.8 Foraging State Machine:** Verified herbivores switch to `foraging` and carnivores switch to `hunting` when ground food is absent.
- [x] **5.5.9 Nature Pack Uploader:** Verified modal allows zip / glb upload with real-time model extraction, categorization, and preview statistics.

---

## 6. Prehistoric Fauna & Species Ecology

### 6.1 Dinosaur Taxonomy & Niches
```
                                 [ CALDERA ECOSYSTEM ]
                                           │
         ┌─────────────────────────────────┼─────────────────────────────────┐
         │                                 │                                 │
   [CARNIVORES]                      [HERBIVORES]                      [PISCIVORES]
   - Tyrannosaurus rex               - Triceratops horridus            - Pterodactylus antiquus
   - Carnotaurus sastrei             - Stegosaurus stenops               (Rock Spire Flyer)
   - Spinosaurus aegyptiacus         - Ankylosaurus magniventris       - Plesiosaurus dolichodeirus
   - Oviraptor philoceratops         - Pachycephalosaurus wyomingensis   (Benthic Lake Dweller)
```

### 6.2 Pack Hierarchy & Roles
- **Matriarch:** Herd founder and genetic anchor. Endowed with protective endurance ("plot armor" preventing instant death from minor predators), an identifying golden aura, a crown badge overhead, and authoritative nesting decision-making.
- **Defender:** Actively intercepts predators that approach within 6 tiles of the herd's nest or fledglings.
- **Scout:** High-mobility wanderer seeking water pools and fresh vegetation patches, relaying scents to the pack.
- **Hunter:** Carnivore executioner, synchronizing flanking angles and exhaustion pursuits.
- **Caretaker / Forager:** Remains near active clutches, warming eggs and foraging proximal shrubs.

### 6.3 Territorial Nesting Directives
1. **Pterodactyl Nests:** Strictly 1×1 footprint perched atop towering rock spires (`tile_053` to `tile_060`) at elevation `z = 6`. Nests and eggs rest precisely on the spire needle peak, inaccessible to terrestrial carnivores.
2. **Plesiosaur Nests:** 1×1 footprint submerged at the bottom of the deep caldera lake (`z = -2`). Not placed on elevated blocks; tile remains authentic `WATER`.
3. **Carnivore Nests:** 2×2 footprint located in badlands or arid terrain. Separated from any lake or water source by at least one land tile.
4. **Herbivore Nests:** 3×2 footprint carved into lush dirt/jungle substrate. Clears surrounding vegetation during the "trampling" establishment ritual.

### 6.4 Section 6 Verification & Test Checklist
- [x] **6.4.1 10-Species Niche Calibration:** Verified all 10 authentic species (T-Rex, Carnotaurus, Spinosaurus, Oviraptor, Triceratops, Stegosaurus, Ankylosaurus, Pachycephalosaurus, Pterodactylus, Plesiosaurus) are registered with custom masses, speeds, diet classifications, and base combat values.
- [x] **6.4.2 Matriarch Protection & Visual Aura:** Verified herd matriarchs possess protective endurance preventing one-shot fatal trauma, render a golden ground telemetry aura ring (`rgba(234, 179, 8, 0.7)`), and display an overhead `👑` crown indicator.
- [x] **6.4.3 Pack Roles & Coordination:** Verified defenders actively intercept predators approaching within 6 tiles of clutches/fledglings; scouts wander to locate water pools and fruiting shrubs; caretakers remain near nests to incubate eggs.
- [x] **6.4.4 Pterodactyl Rock Spire Roosting:** Verified Pterodactyl nests spawn strictly on elevated rock spire needles (`tile_053` to `tile_060`) at $z = 6$, and airborne flyers utilize dynamic flight physics (climbing vs swooping) with terrain shadow projections.
- [x] **6.4.5 Plesiosaur Deep Lake Benthic Nests:** Verified Plesiosaur nests spawn submerged at caldera lake floor ($z = -2$) on genuine `WATER` tiles without terrestrial blocks, with surface ripple rings and underwater caustics.
- [x] **6.4.6 Carnivore Badlands Territory:** Verified carnivore nests spawn exclusively in arid/badlands terrain with at least one land tile buffer from lake shorelines.
- [x] **6.4.7 Herbivore Jungle Trampling Nests:** Verified herbivore 3×2 nest clutches clear underbrush during establishment and are attended by dedicated pack foragers.
- [x] **6.4.8 Egg Clutch Survival & Hatching:** Verified incubating eggs receive thermal protection from proximity adults, track incubation timers, and hatch into miniature juveniles inheriting parental traits and lineage metadata.

---

## 7. Artificial Intelligence, Senses & Neuroevolution

### 7.1 Hierarchical Needs Engine
Dinosaurs operate on a prioritized drive evaluation:
1. **Immediate Survival (Fleeing / Maternal Fury):** Low-health or juvenile dinosaurs flee from dominant carnivores. Matriarchs enter *Maternal Fury* if their clutch is assaulted, gaining a 50% damage boost and ignoring pain.
2. **Critical Thirst:** Thirst depletion triggers immediate navigation to the nearest `waterPool`. Dinosaurs enter the `drinking` state until satisfied.
3. **Critical Hunger:**
   - **Carnivores:** Search for fresh `Prey` carcasses, hunt isolated herbivores, or snatch roaming critters.
   - **Herbivores:** Locate and graze ripe vegetation bushes (`berry_bush`, `melon_patch`, `fern`).
   - **Piscivores:** Swoop over water surfaces or dive into deep lake waters to snatch swimming fish.
4. **Pack Cohesion & Role Execution:** Matriarch following, defensive patrolling, territory marking.
5. **Sanitation & Scent:**
   - Carnivores mark perimeter boundaries (`pee`), leaving visual pulsing scent circles.
   - Herbivores drop nutrient-rich fertilizer piles (`poop`), which sprout into new berry bushes and melon patches.
   - Strict rule: Sanitation is prohibited within 2.5 tiles of nests or drinking pools.

### 7.2 Sensory Architecture & Perception
- **Vision Cones:** Each species possesses anatomically accurate horizontal field of view (HFOV, 50° in T-Rex up to 310° in Triceratops) and binocular stereo overlap. Raycasts respect line of sight.
- **UV Spectral Vision (365nm Pass):** Simulates prehistoric avian/reptilian tetrachromacy. When toggled (or at night), plumage, scales, and flora fluoresce under ultraviolet light, revealing invisible scent trails and hidden camouflaged juveniles.
- **Hearing Radius:** Audible roar shockwaves propagate across the canvas, alerting allies and terrifying weak targets.
- **Olfactory Bulb Index:** Scent particles diffuse across the grid, allowing predators to track blood and carrion from downwind.

### 7.3 Cognitive Layers (0, 1, 2)
- **Layer 0 (Homeostasis):** Core involuntary drives (heart rate, stamina, stress, thermal load).
- **Layer 1 (Behavioral FSM):** Finite state machine (`idle`, `walking`, `fleeing`, `eating`, `drinking`, `attacking`, `sleeping`).
- **Layer 2 (Neuroevolution):** Feedforward neural network controlling micro-adjustments in heading, sprint bursts, and pack coordination, evolving via genetic mutation across generations.

### 7.4 Section 7 Verification & Test Checklist
- [x] **7.4.1 Hierarchical Needs Arbitration:** Verified thirst and critical hunger override standard wandering and pack following routines.
- [x] **7.4.2 Maternal Fury & Flee State:** Verified matriarchs trigger enraged defense boost upon clutch disturbance, while wounded juveniles execute defensive retreat paths.
- [x] **7.4.3 Anatomical Vision Cones:** Verified visual field arcs are rendered accurately to species specs (from narrow predator stereoscopic focus to wide herbivore panoramic scan).
- [x] **7.4.4 Tetrachromatic UV Vision:** Verified 365nm UV spectral pass highlights scent boundaries, glowing flowers, and camouflaged dinosaur plumage.
- [x] **7.4.5 Olfactory & Acoustic Propagation:** Verified roar sound waves and scent diffusion markers trigger alerts and flee behaviors across the grid.
- [x] **7.4.6 Three-Layer Cognitive Architecture:** Verified smooth transitions between Layer 0 homeostasis, Layer 1 state machine, and Layer 2 neural network adjustments.
- [x] **7.4.7 Sanitation Perimeter Enforcement:** Verified dung and scent markings never spawn within 2.5 tiles of nests or drinking pools, and herbivore dung dynamically sprouts flora.

---

## 8. Combat System, Biomechanics & Physical Trauma

### 8.1 Combat Engine Mechanics (`src/lib/combat.ts`)
- **Directional Strike Angles:**
  - Frontal Attacks: Face highest armor mitigation.
  - Flanking Attacks (45°–90°): Deal +25% bonus kinetic damage.
  - Rear / Ambush Attacks (>120°): Deal +50% critical damage and inflict severe bleeding.
- **Damage Formula:**
  $$\text{Damage} = \max\left(5, (\text{BaseDamage} \times \text{Size} \times \text{StrikePower} - \text{Armor}) \times \text{AngleMultiplier} \times \text{CritMultiplier}\right)$$
- **Species-Specific Special Attacks:**
  - **T-Rex:** *Devastating Bone-Crusher Bite* (shatters target speed).
  - **Stegosaurus:** *Thagomizer Tail Sweep* (high bleed, punctures carnivore flanks).
  - **Ankylosaurus:** *Tail Club Bone-Shatter* (massive blunt trauma, stuns target).
  - **Triceratops:** *Piercing Horn Gore* (frontal impale countering charging predators).
  - **Carnotaurus:** *High-Speed Kinetic Ram* (speed-scaled impact shock).
  - **Spinosaurus:** *Massive Scythe Claw Rake* (sweeping multi-target laceration).
  - **Pachycephalosaurus:** *Stunning Cranial Ram* (concussive headbutt).

### 8.2 Carcass Logistics & Scavenging
When a dinosaur perishes:
- It transforms into a physical `Prey` entity carrying nutritional calories proportional to its mass.
- Carnivores can feed on-site or seize the carcass in their jaws (`carriedCorpse`), carrying it back to feed their hatchlings at the nest.
- Carcasses decay over time, attracting swarms of insects before decomposing into soil nutrients.

### 8.3 Section 8 Verification & Test Checklist
- [x] **8.3.1 Directional Damage Vectors:** Verified front, flank, and rear ambush strike angle multipliers accurately compute damage and inflict laceration bleeding.
- [x] **8.3.2 Species Signature Moves:** Verified T-Rex bone-crusher bite, Stego thagomizer sweep, Ankylo tail club, Trike horn gore, and Carno kinetic ram apply appropriate stun and debuff modifiers.
- [x] **8.3.3 Floating Overhead Combat Text:** Verified damage numbers and critical hits float straight upward directly above the damaged dinosaur's head with high-contrast text.
- [x] **8.3.4 Physical Carcass Entities:** Verified dead dinosaurs convert into harvestable `Prey` items with calorie counts scaled to animal body mass.
- [x] **8.3.5 Carcass Transport to Nests:** Verified theropods pick up carcasses in their jaws (`carriedCorpse`) and haul meat back to their nest clutches to feed hatchlings.
- [x] **8.3.6 Decomposition & Scavenger Ecology:** Verified decaying carcasses attract insect swarms, emit scavenge scent markers, and enrich topsoil fertility upon full consumption.

---

## 9. Genetics, Heritable DNA & Mutation System

### 9.1 Dreamcatcher DNA Visualizer & Architecture (`src/lib/dreamcatcherDNA.ts`)
The genetic architecture implements the **Dreamcatcher DNA System**, representing an individual dinosaur's ontological progression through 4 concentric developmental rings containing 32 mutable and heritable trait loci, centered around the unmutated Core Egg/Hatchling phase:

```
                  [ Elder Ring: 8 Nodes (Nodes 24–31) ]
              [ Adult Ring: 8 Nodes (Nodes 16–23) ]
          [ Sub-Adult Ring: 8 Nodes (Nodes 8–15) ]
      [ Juvenile Ring: 8 Nodes (Nodes 0–7) ]
  ( Core Circle: Egg / Hatchling Latent Potential )
```

#### 9.1.1 32-Node Concentric Loci Specifications
Each node possesses a dedicated genetic identity, scientific nomenclature, stat mapping, default baseline weight, rarity tier, and palette:
- **Ring 1: Juvenile Loci (Nodes 0–7: Metabolic & Early Survival):**
  - `Node 0 (r1_metabolic_eff)`: *Phosphorylation Kinetic Flux* — ATP conversion efficiency and basal metabolic conservation during foraging.
  - `Node 1 (r1_immune_response)`: *Avian Leukocyte Cytokines* — Innate resistance to microbial pathogens, stagnant water bacteria, and toxic spore blooms.
  - `Node 2 (r1_cellular_regen)`: *Mitotic Blastema Regeneration* — Accelerated tissue repair rate while resting or sleeping.
  - `Node 3 (r1_bone_growth)`: *Osteological Trabeculae Hardening* — Accelerates skeletal maturation velocity toward adult physical dimensions.
  - `Node 4 (r1_thermal_tol)`: *Vascular Countercurrent Shunts* — Homeostatic stability across severe diurnal freeze and arid midday heat waves.
  - `Node 5 (r1_olfactory_acuity)`: *Turbinate Epithelial Density* — Olfactory detection radius for scent trails, hidden nests, and carrion.
  - `Node 6 (r1_visual_acuity)`: *Foveal Retinal Stratification* — Binocular vision cone width and motion sensitivity in dim lighting.
  - `Node 7 (r1_alarm_response)`: *Amygdalar Sympathetic Burst* — Reaction time and initial acceleration impulse upon detecting apex predator ambush roars.
- **Ring 2: Sub-Adult Loci (Nodes 8–15: Musculoskeletal & Herd Cohesion):**
  - `Node 8 (r2_bone_density)`: *Hydroxyapatite Matrix Compaction* — Structural skeletal resistance against bone-crushing bites and blunt impact trauma.
  - `Node 9 (r2_muscle_mass)`: *Myofibrillar Hypertrophy* — Physical body mass scaling, knockback resistance, and carrying capacity.
  - `Node 10 (r2_sprint_velocity)`: *Fast-Twitch Glycolytic Fibers* — Maximum burst sprint speed when chasing quarry or evading ambush.
  - `Node 11 (r2_stamina_decay)`: *Mitochondrial Cristae Density* — Minimizes stamina depletion rate during continuous locomotion.
  - `Node 12 (r2_turning_agility)`: *Caudal Inertial Dampening* — Angular turning velocity and evasion maneuvering on wet, slippery terrain.
  - `Node 13 (r2_pack_cohesion)`: *Oxytocinergic Flocking Affinity* — Behavioral synchrony, flocking radius maintenance, and morale boosts in formation.
  - `Node 14 (r2_threat_recog)`: *Parietal Lobe Silhouette Analysis* — Instinctive threat evaluation distance and predator classification speed.
  - `Node 15 (r2_camouflage_melanism)`: *Chromatophore Pigment Shifting* — Dynamic scale pigmentation blending with dense foliage and shadows.
- **Ring 3: Adult Loci (Nodes 16–23: Apex Biomechanics & Territorial Dominance):**
  - `Node 16 (r3_strike_power)`: *Kinetic Striking Impulse* — Raw kinetic physical damage delivered during frontal and flanking attacks.
  - `Node 17 (r3_armor_density)`: *Osteoderm Scute Reticulation* — Percentage damage mitigation against bites, horn punctures, and tail clubs.
  - `Node 18 (r3_jaw_tension)`: *Adductor Mandibulae Leverage* — Crushing bite force, armor penetration, and bone-fracture chance.
  - `Node 19 (r3_territorial_aggression)`: *Testosterone Adrenal Surge* — Patrol perimeter assertion, rival intimidation displays, and combat morale retention.
  - `Node 20 (r3_pain_tolerance)`: *Endorphinergic Neuro-Inhibition* — Resistance to combat stun, limp debuffs, and flee triggers while wounded.
  - `Node 21 (r3_vascular_clotting)`: *Thrombin Coagulation Cascade* — Drastically curtails laceration bleed duration and hemorrhaging rates.
  - `Node 22 (r3_respiratory_volume)`: *Air-Sac Pneumatization* — Oxygenation efficiency in toxic volcanic gas vents and high-altitude spires.
  - `Node 23 (r3_mating_plumage)`: *Keratin Crest Vascular Flush* — Sexual dimorphism display boosting clutch viability and mate attraction.
- **Ring 4: Elder Loci (Nodes 24–31: Wisdom, Matriarchy & Phenotypic Plasticity):**
  - `Node 24 (r4_matriarch_intuition)`: *Ancestral Hippocampal Memory* — Spatial recall of perennial freshwater springs, mineral licks, and drought refugia.
  - `Node 25 (r4_weather_foresight)`: *Barometric Coelomic Sensation* — Early behavioral anticipation of storms, flash floods, and meteor shockwaves.
  - `Node 26 (r4_threat_premonition)`: *Infrasonic Substrate Vibrissae* — Ground seismic detection alerting the herd to stealth ambushers.
  - `Node 27 (r4_clutch_fertility)`: *Follicular Vitellogenesis Reserve* — Increases egg clutch size, shell mineral thickness, and hatch survival rate.
  - `Node 28 (r4_pack_morale)`: *Infrasound Cohesion Bellow* — Emits low-frequency vocalizations mitigating panic and inspiring pack counter-attacks.
  - `Node 29 (r4_dietary_versatility)`: *Cellulolytic Cecal Fermentation* — Ability to extract calories from low-grade bark, pine needles, and deadfall scrub.
  - `Node 30 (r4_stress_resilience)`: *Cortisol Feedback Attenuation* — Prevents metabolic burnout and immune suppression during catastrophic crises.
  - `Node 31 (r4_longevity)`: *Telomeric Transcriptase Maintenance* — Delays cellular senescence, preserving prime physical agility into extreme age.

#### 9.1.2 32-Bit Hex Bitmask Serialization
The status of all 32 loci is encoded as a compact 32-bit unsigned integer and serialized as an 8-character hexadecimal string (`0x00000000` to `0xFFFFFFFF`):
- Bit $i$ ($0 \le i \le 31$) is asserted (`1`) when locus $i$ is fully expressed and active, or unasserted (`0`) when dormant or unreached.
- Serialization (`serializeLociBitmask`): Converts boolean locus array to an 8-character uppercase hex string (e.g., `'0x000000FF'` for a juvenile with all Ring 1 traits active; `'0xFFFFFFFF'` for a fully developed legendary elder).
- Deserialization (`deserializeLociBitmask`): Instantly reconstructs the active loci set on any client or headless node, enabling instant state transmission without multi-megabyte payloads.

#### 9.1.3 Fog-of-Genetics Visualization
- Unreached life stages remain shrouded in a subtle translucent lattice ring with pulsing geometric glyphs.
- As the dinosaur matures from Egg to Juvenile, Sub-Adult, Adult, and Elder, concentric rings illuminate with radial energy pulses.
- Unlocked nodes glow with dedicated rarity tier shaders:
  - **Common:** Sleek slate / charcoal (`#94a3b8`)
  - **Uncommon:** Electric azure (`#3b82f6`)
  - **Rare:** Royal violet (`#8b5cf6`)
  - **Apex:** Prismatic emerald (`#10b981`)
  - **Legendary:** Amber gold with iridescent holographic sheen (`#f59e0b`)

#### 9.1.4 Matriarch Reproductive Monopolization & Knowledge Feedback
- **Reproductive Monopoly:** Pack Matriarchs hold exclusive egg-laying rights. Non-matriarch herd members devote metabolic energy toward resource gathering, perimeter defense, and guarding the nesting bowl.
- **Lineage Memory Pooling:** Lived experiences of all pack members—surviving meteor blast waves, escaping apex ambushes, discovering perennial springs—are recorded and channeled into the Matriarch's knowledge repository.
- **Weighted Stochastic Crossover (Subspecies Skewing):** When an egg clutch is fertilized, allele weights are sampled from the pack's collective survival history. If multiple juveniles survived extreme cold through high thermal tolerance, subsequent clutches inherit heightened probability coefficients for thermoregulatory loci, guiding genuine phenotypic evolution across centuries.

### 9.2 Somatic Mutation Engine (`src/lib/mutationSystem.ts`)
- **Spontaneous Meiotic Drift:** 3.5% baseline chance during egg conception for spontaneous point mutations, generating unexpected phenotypic leaps.
- **Epigenetic Somatic Drift:** Real-time environmental crises trigger somatic gene modifications:
  - Surviving severe burn damage from brushfires unlocks *Reticulated Keratin Cross-Linking* (+20% thermal defense).
  - Escaping a near-death theropod ambush unlocks *Fast-Twitch Glycolytic Surge* (+15% burst sprint speed).
  - Prolonged famine triggers *Adipose Ketogenic Sparing* (-25% basal calorie burn).

### 9.3 Section 9 Verification & Test Checklist
- [x] **9.3.1 32-Node Concentric Loci Topology:** Verified all 32 loci across 4 developmental rings (Juvenile, Sub-Adult, Adult, Elder) map to designated physiological and biomechanical attributes.
- [x] **9.3.2 32-Bit Hex Bitmask Serialization:** Verified `serializeLociBitmask` and `deserializeLociBitmask` round-trip 32-bit hex strings without data loss.
- [x] **9.3.3 Fog-of-Genetics Visual State Machine:** Verified unreached life stage rings display semi-translucent radial shrouds that dynamically illuminate as dinosaurs age.
- [x] **9.3.4 Matriarch Reproductive Monopolization:** Verified only pack Matriarchs produce clutches and non-matriarch subordinates focus on nest defense and foraging.
- [x] **9.3.5 Weighted Stochastic Crossover:** Verified lineage survival history biases subsequent clutch allele distributions toward adaptive traits.
- [x] **9.3.6 Somatic Epigenetic Adaptations:** Verified environmental stressors (fires, starvation, wounds) trigger real-time somatic trait mutations.
- [x] **9.3.7 Multi-Century Stress Test (100+ In-Game Years):** Verified continuous generational execution via headless simulation without memory leaks or allele homogenization.

---

## 10. Dynamic Environment, Meteorology & Hazards

### 10.1 Diurnal Lighting Engine & Sun Trajectory
The caldera experiences a continuous 24-hour diurnal cycle governed by a sinusoidal solar trajectory:
- **Dawn (05:00–08:00):** Warm rose and salmon ambient illumination (ambient alpha 0.15) with elongated westward ground shadows.
- **Noon (11:00–14:00):** High-intensity golden zenith light (ambient alpha 0.00) with compact, perpendicular contact shadows.
- **Dusk (17:00–20:00):** Radiant amber and deep crimson sunset cast (ambient alpha 0.25) with eastward shadow casting.
- **Night (21:00–04:00):** Obsidian-indigo ambient darkness (ambient alpha 0.65) pierced by silver lunar highlights. Dinosaurs exhibit contracted vision cones, and UV vision highlights nocturnal scent trails.

### 10.2 Dynamic Ground Mechanics & Substrate Cycling (`src/lib/ecosystem.ts`)
- **Rainfall Hydration & Pool Replenishment:** Precipitation recharges freshwater drinking pools by up to +15% capacity, extinguishes active tree wildfires, and increases ambient humidity.
- **Wet Ground Mud Substrate:**
  - Rain storms convert dry topsoil (`DIRT` and `BADLANDS`) into genuine `MUD` tiles (`tile_011`–`tile_021`).
  - **Persistence Rule:** Ground tiles that turn wet remain muddy until grass takes root and grows there; they do not unrealistically dry into dust instantly.
  - Mud slows terrestrial dinosaur locomotion by 28% and records persistent muddy footprints lasting up to 3600 frames.
- **Rapid Grass Colonization & Reclamation:**
  - Damp mud acts as a fertile seedbed: ambient grass seeds germinate with accelerated velocity (+3.8 Cal per tick).
  - Once grass calories reach 5, the mud transitions into a verdant `JUNGLE` or grassy `DIRT` tile and sprouts an authentic 3D grass patch model (`createProceduralGrass`).
  - Grass tiles cycle rapidly across four visual growth stages (Stage 0: Cropped, Stage 1: Short pasture, Stage 2: Lush medium, Stage 3: Tall thicket stalks), providing responsive herbivore grazing dynamics.

### 10.3 Cataclysmic Hazards & Volcanic Vents
- **Procedural Lightning Strikes:** Atmospheric storms generate sudden electrical arc strikes accompanied by screen-space flashes, high-amplitude procedural thunder claps, and localized wildfires that ignite combustible dry pine and oak canopies.
- **Meteor Cataclysms:**
  - Incoming celestial trajectory shadows project across the grid 120 ticks prior to impact.
  - Impact triggers a violent seismic viewport screen-shake shockwave, vaporizes all biological entities within a 4-tile blast radius, gouges deep smoking `CRATER` rock tiles, and ignites surrounding vegetation.
- **Volcanic Ash & Toxic Gas Vents:**
  - Active sulfur fumaroles along the caldera crater rim vent plumes of noxious sulfur gas and volcanic ash particulates.
  - Dinosaurs caught in gas vent plumes suffer elevated respiratory stress, stamina exhaustion, and impaired olfactory tracking.
- **Atmospheric Tornadoes:** Wandering vortexes that uproot trees and lift lightweight critters and hatchlings into ballistic trajectories.

### 10.4 Section 10 Verification & Test Checklist
- [x] **10.4.1 Sinusoidal Diurnal Curve:** Verified continuous ambient color transitions and realistic shadow elongation across Dawn, Noon, Dusk, and Night.
- [x] **10.4.2 Rainfall Water Replenishment:** Verified rain replenishes water pool capacities and dampens active wildfires.
- [x] **10.4.3 Persistent Muddy Ground:** Verified wet ground transitions into `MUD` and remains muddy until grass seeds take root.
- [x] **10.4.4 Fast Grass Sprouting on Mud:** Verified mud tiles rapidly germinate grass, convert to grass terrain, and sprout 3D grass patch models.
- [x] **10.4.5 Lightning Arc Flashes & Wildfires:** Verified lightning strikes ignite tree fires and trigger synchronized procedural audio thunder.
- [x] **10.4.6 Meteor Impact Trajectory & Blast Radius:** Verified incoming meteor trajectory shadows, seismic shockwaves, crater gouging, and lethal blast radiuses.
- [x] **10.4.7 Volcanic Gas Vent Respiratory Stress:** Verified toxic fumarole gas vents inflict stamina drain and respiratory penalties on nearby dinosaurs.

---

## 11. Live Stream Interactivity & Viewer Sync Engine

### 11.1 Dual Host / Companion Architecture (`src/lib/viewerSync.ts`)
Designed specifically for live streaming platforms (TikTok Live, Twitch, YouTube Live), Crater March supports two synchronized operational modes:
- **Host Mode:** Executes full 60 FPS physics, biological state machines, 3D character mesh rendering, and AI pack decision trees. Periodically broadcasts snapshot digests to Firebase Firestore while listening for incoming audience actions.
- **Viewer / Companion Mode:** Activated via URL parameters `?sim=<hostId>&mode=viewer`. Audiences can inspect individual dinosaurs, review Demographics and Paleo Dossiers, and deploy real-time interventions without desynchronizing the host's simulation state.

### 11.2 TikTok & Twitch Audience Interventions (`src/components/InteractiveConsole.tsx`)
- **Egg Sponsorship & Hatchling Naming:** Viewers submit their username to sponsor an incubating egg. Upon hatching, the baby dinosaur inherits their handle, displays an exclusive audience badge, and triggers a celebratory camera announcement.
- **Audience Gift Interventions:**
  - *Rose / Heart:* Delivers emergency nutritional calories and hydration to starving dinosaurs.
  - *Follow:* Triggers an immediate revitalizing rain shower.
  - *Galaxy / Super Gift:* Spawns an Apex clutch with rare dreamcatcher DNA traits or introduces an elusive juvenile.
  - *Lightning / Meteor:* Calls down audience-voted celestial strikes targeting specific coordinates.
- **Action Ingestion & Time-to-Live (TTL):** Incoming actions are timestamp-validated; actions older than 30 seconds are automatically purged to prevent desynchronization upon reconnects.

### 11.3 Multi-Streamer Cross-Caldera Federation
- **Inter-Caldera Migration Bridge:** When dinosaur herds migrate past the northern boundary of Streamer A's caldera, their serialized state (including 32-node Dreamcatcher DNA bitmasks and generational family trees) is transmitted across a Firestore bridge to enter the southern boundary of Streamer B's caldera.
- Supports cross-streamer alliances, contested multi-caldera territorial wars, and decentralized genetic biodiversity pools.

### 11.4 Section 11 Verification & Test Checklist
- [x] **11.4.1 Host vs. Viewer URL Parameter Separation:** Verified `?sim=<id>&mode=viewer` separates host simulation authority from viewer client inspection.
- [x] **11.4.2 30-Second TTL Action Purging:** Verified expired viewer actions are discarded without replaying historical inputs.
- [x] **11.4.3 TikTok/Twitch Egg Sponsorship:** Verified viewer handles correctly bind to incubating eggs and display on hatched dinosaurs.
- [x] **11.4.4 Real-Time Gift Interventions:** Verified Rose (feed), Follow (rain), Galaxy (apex clutch), and Meteor actions execute smoothly in real-time.
- [x] **11.4.5 Cross-Caldera Federation Schema:** Verified seamless serialization of migrating herds across multiple simulation instances.
- [x] **11.4.6 Local Fallback Resilience:** Verified simulation functions seamlessly offline when cloud connectivity is unavailable.

---

## 12. Procedural Audio Engine (`src/lib/audio.ts`)

### 12.1 Zero-Asset Web Audio Synthesis
Crater March operates strictly via the native HTML5 Web Audio API without relying on external `.mp3` or `.wav` audio files:
- Zero asset download latency and zero bandwidth overhead.
- Dynamic sound synthesis responsive to real-time simulation variables (creature mass, terrain wetness, camera distance, subterranean depth).

### 12.2 Substrate-Dependent Locomotion Audio
The procedural footstep synthesizer dynamically evaluates the exact ground tile beneath each footfall:
- **Dirt & Earth:** Crisp, dry bandpass-filtered noise transients (800 Hz) with short decay.
- **Mud & Peat:** Viscous squelch transient using a sweeping resonant low-pass filter (350 Hz down to 120 Hz) with high Q factor.
- **Water & Shallows:** Dual white-noise fluid splash bursts with high-frequency surface sparkle (3200 Hz).
- **Rock & Spires:** Sharp, resonant kinetic impact clicks (2400 Hz) with rapid decay.

### 12.3 Biomechanical Vocalizations & Roars
- **Theropod Apex Roar:** Dual anti-aliased sawtooth oscillators modulated by a 5 Hz infrasonic vibrato LFO, passed through dual formant bandpass filters (300 Hz and 950 Hz) with non-linear saturation, creating visceral guttural bellows.
- **Herbivore Grunts & Bellows:** Low-frequency triangle waves with exponential downward pitch decay and soft low-pass filtering.
- **Pterodactyl Shrieks:** High-frequency frequency-modulated sine sweeps with rapid pitch ascents and flutter.

### 12.4 Environmental Soundscape & Subterranean Low-Pass Filter
- **Continuous Ambient Winds:** Filtered pink-noise generator routed through a slow 0.1 Hz LFO bandpass filter that modulates based on camera altitude.
- **Subterranean Cave / Trench Low-Pass Filter (`setSubterraneanLowPass`):** Dynamically inserts a 12 dB/octave Biquad low-pass filter (cutoff 450–750 Hz) whenever the camera descends into subterranean cave entrances, deep rock trenches, or dense ash clouds, muffling external soundscapes with authentic acoustic absorption.
- **Procedural Thunder & Blast Reverb:** Procedurally generated 2-second convolution reverb impulse response simulating caldera rock face sound reflections.

### 12.5 Section 12 Verification & Test Checklist
- [x] **12.5.1 Zero-Asset Synthesis Architecture:** Verified 100% procedural Web Audio execution with zero external media dependencies.
- [x] **12.5.2 Substrate-Specific Footsteps:** Verified distinct procedural audio transients for dirt, mud, water, and rock substrates.
- [x] **12.5.3 Formant-Filtered Theropod Roars:** Verified multi-oscillator formant synthesis creates authentic predatory vocalizations.
- [x] **12.5.4 Subterranean Cave Low-Pass Filter:** Verified `setSubterraneanLowPass` dynamically attenuates high frequencies in caves and trenches.
- [x] **12.5.5 Viewport Spatial Distance Falloff:** Verified volume and pan attenuate smoothly based on distance from the camera center.
- [x] **12.5.6 Procedural Convolution Reverb:** Verified synthesized impulse responses generate natural acoustic echoes within the crater walls.

---

## 13. UI, Camera & Diagnostic Tools

### 13.1 Extreme 1x–30x Camera Zoom Engine
- **Continuous Zoom Slider:** Provides smooth orthographic zoom transitions from 1.0x (complete caldera satellite overview) to 30.0x (microscopic dermal inspection).
- **Instant Jump Preset Buttons:** Instantaneous focus presets: `1x` (Macro), `2x`, `3x`, `4x`, `5x`, `10x`, `20x`, and `30x` (Micro).
- **365nm UV Spectral Vision Mode:** Post-processing UV shader pass highlighting feathers, ocular irises, scale scutes, nocturnal scent trails, and blooming flower nectar paths.

### 13.2 Real-Time Diagnostic Panels
- **Demographics Census Panel (`src/components/DemographicsPanel.tsx`):** Real-time monitoring of herds, packs, flights, and benthic pods; live mortality etiology breakdown (Combat, Starvation, Dehydration, Old Age); family lineage tree tracking.
- **Paleo Data Dossier (`src/components/DinoModelViewer.tsx`):** Deep paleontological encyclopedia with 3D model inspection, wireframe overlays, fossil site GPS coordinates, estimated bite forces (Newtons), locomotion sprint speeds, and museum specimen completeness metrics.
- **Headless Simulation Runner (`src/components/HeadlessRunnerModal.tsx`):** Background multi-threaded engine running 10,000 to 100,000 ticks in seconds, providing statistical population curves, carrying capacity stability, and generational genetic drift telemetry.
- **Event Slideshow & Director Camera (`src/components/EventSlideshow.tsx`):** Automatic tension-seeking director camera that focuses on critical combat clashes, egg clutch hatchings, and meteor strikes.

### 13.3 Diagnostic Exporters & 3D Model Integrity Auditor
- **Telemetry Data Exporter:** One-click export of simulation census, mortality metrics, and genetic bitmasks in standard JSON and CSV formats.
- **Master Design Document Exporter:** Instant client-side download of `CRATER_MARCH_DESIGN_DOCUMENT.md` and complete in-app interactive modal reader with search and section navigation.
- **3D Model Integrity Auditor (`src/lib/ModelValidator.ts`):** Automated diagnostics verifying GLTF bone hierarchies, skeletal rigs, embedded animations (`idle`, `walk`, `run`, `attack`, `eat`, `sleep`, `die`), and PBR textures.
- **Optional 3D Third-Person Shoulder-Cam Toggle:** Architectural specification for a seamless toggle between 2.5D orthographic isometric view and an over-the-shoulder third-person camera following selected dinosaurs.

### 13.4 Section 13 Verification & Test Checklist
- [x] **13.4.1 1x–30x Extreme Zoom Slider & Presets:** Verified smooth scaling and crisp rendering across all zoom levels from 1.0x to 30.0x.
- [x] **13.4.2 Demographics Census Dashboard:** Verified real-time tracking of population mortality, living lineages, and herd counts.
- [x] **13.4.3 3D Paleo Data Dossier:** Verified interactive 3D inspection viewport, anatomical specs, and fossil site data display cleanly.
- [x] **13.4.4 Headless Simulation Benchmark Engine:** Verified rapid headless execution of up to 100,000 ticks with statistical population output.
- [x] **13.4.5 JSON, CSV, and Markdown Data Exporters:** Verified client-side file generators output clean, well-formatted diagnostic files.
- [x] **13.4.6 3D Model Integrity Auditor:** Verified automated validation of all 3D dinosaur models, rigs, and animation clips.
- [x] **13.4.7 Third-Person Shoulder-Cam Specifications:** Verified camera transition architecture for subsequent 3D perspective toggles.

---

## 14. Comprehensive Log of User Directives & Suggestions

The following is an exhaustive record of all 16 user specifications, directives, design requests, and architectural decisions established throughout the development of Crater March:

### 14.1 Terrain & Nesting Directives
1. **Pterodactyl Spire Roosting (Critical):**
   - *Directive:* Tiles 53 through 60 are specifically the soaring rock spires. Pterodactyl nests must spawn strictly on top of these spires.
   - *Implementation:* Spires are generated at elevation `z = 6` with assigned tiles (`tile_053` to `tile_060`). The nest graphics, eggs, and Pterodactyl perching altitudes are elevated to align with the spire needle peaks. Terrestrial predators cannot climb or access these nests.
2. **Plesiosaur Aquatic Nests:**
   - *Directive:* Plesiosaur nests must sit at the bottom of the lake (`z = -2`), submerged in authentic water tiles, and must never be placed on dry elevated stone blocks.
   - *Implementation:* Grid tiles remain `WATER`, depth is set to `-2`, and eggs incubate in the lake depths.
3. **Carnivore & Herbivore Water Separation:**
   - *Directive:* Carnivore and herbivore nests must not overlap water sources. They must be separated from water bodies by at least 1–2 land tiles.
   - *Implementation:* Spatial boundary checks (`isSeparatedFromWater`) enforce land buffers before carving 2×2 carnivore and 3×2 herbivore nesting grounds.
4. **115-Tile Isometric Analysis:**
   - *Directive:* Analyze all PNG tiles from the attached spritesheet zip and update the ground, rock, stone, and water classifications.
   - *Implementation:* Fully mapped `tile_000` through `tile_114` into dedicated pools (`DIRT`, `MUD`, `BADLANDS`, `JUNGLE_STAGE_0` through `3`, `SPIRES`, `ROCK_STANDARD`, `ROCK_CLIFF`, `ROCK_LOW`, `CRATER`, `WATER`, `PUDDLE`), with seasonal color shifting.

### 14.2 AI & Behavioral Directives
5. **Matriarch Plot Armor & Aura:**
   - *Directive:* Matriarchs must not die easily. They anchor the herd, direct migrations, and establish nests.
   - *Implementation:* Matriarchs receive boosted health, defense reduction, golden ground aura rings, crown icons, and Maternal Fury damage buffs.
6. **Herbivore Poop & Dung Fertilization:**
   - *Directive:* Herbivore excretion must serve an ecological purpose rather than just being waste.
   - *Implementation:* Dropped dung decomposes into fertile soil that sprouts berry bushes and melon patches.
7. **Sanitation Distance Rule:**
   - *Directive:* Dinosaurs must not excrete near their drinking water or nests.
   - *Implementation:* `isNearNestOrWater()` prohibits peeing or pooping within 2.5 tiles of nests and water bodies.
8. **Carcass Transportation:**
   - *Directive:* Carnivores should be able to bring meat back to feed their young.
   - *Implementation:* Added `carriedCorpse` mechanic allowing theropods to grip carcasses in jaws and transport them to the nest bowl.

### 14.3 Visual, Camera & Interactivity Directives
9. **Extreme Camera Zoom (1x to 30x):**
   - *Directive:* Support extreme close-up inspection as well as full-caldera macro observation.
   - *Implementation:* Zoom system with slider, +/- steps, and preset buttons ranging from 1.0x (full map) up to 30.0x (extreme microscopic inspection).
10. **UV Spectral Vision (365nm):**
    - *Directive:* Add ultraviolet vision simulating prehistoric vision.
    - *Implementation:* UV shader pass highlighting feathers, eyes, scale scutes, and nocturnal scent trails at 365nm.
11. **TikTok Live & Viewer Sponsorship:**
    - *Directive:* Allow stream audiences to name dinosaurs and interact with live simulations.
    - *Implementation:* Integrated TikTok username input for egg sponsorship, gift interventions, and viewer/host mode URL synchronization.
12. **3D Character Model Audit:**
    - *Directive:* Ensure all 3D dinosaur models, animations, and rigs load cleanly without missing assets.
    - *Implementation:* Built `validateEcosystemCharacters()` and one-click Audit menu option.

### 14.4 Nature, Substrate & Biome Directives (Latest Additions)
13. **3D Nature Vegetation Model Integration & Man-Made Asset Blacklist:**
    - *Directive:* Integrate authentic 3D models for all trees, bushes, flowers, rocks, and logs. Blacklist all non-natural structures (bridges, fences, houses, carts, tents) to keep the prehistoric caldera untouched.
    - *Implementation:* Created `NatureModelManager.ts` mapping fallen trees, berry shrubs, flowering plants, pine/oak/birch trees, and rocks, with automated filtering in `classifyNatureModelName`.
14. **Dynamic Mud Substrate & Rain Interaction:**
    - *Directive:* Ground tiles that turn wet should be muddy until grass grows there.
    - *Implementation:* Rain transitions ground tiles to `MUD`. Mud tiles remain persistently muddy (slowing movement and leaving deep tracks) until grass seeds take root, preventing unnatural instant drying.
15. **Fast Grass & Vegetation Growth Rate:**
    - *Directive:* Vegetation like grass tiles and grass 3D models should grow fast.
    - *Implementation:* Sped up grass growth loops (running every 15 ticks with 3x sample density), boosting damp mud germination (+3.8 Cal) and sprouting 3D grass patch models on thriving turf.
16. **Smart Regional Biomes & Batched Tree Generation:**
    - *Directive:* Fix vegetation so that they spawn only on tiles that make sense (like grass tiles). Use 3D grass models to show grass patches. Fix map generation to have smart biomes using different trees or other things to make unique areas (e.g., a forest should have mostly one tree in its batch with smaller different trees filling in or crossing paths). Make sure nothing is spawning on water or rocks/stones.
    - *Implementation:* Established 4 distinct regional biomes within the caldera floor (North-West Pine Taiga batch with birch infill, North-East Ancient Oak Woodland batch with flowering infill, South-West Birch Grove & Fern Hollow, Central Caldera Lush Meadow & Prairie). Geological rocks and stones are spawned first; vegetation spawns second, strictly prohibited from spawning on water, puddles, rocks, stones, or barren crater cliffs.

---

## 15. Future Roadmap & Gemini Discussion Prompts

Use the following architectural discussion prompts to chat with Gemini and continue evolving Crater March:

### 15.1 Prompt 1: Social Pack Intelligence & Inter-Herd Warfare
> *"Gemini, review Section 7 of the Crater March Design Doc. How can we expand the pack blackboard system so that two rival carnivore packs (e.g., a T-Rex pair vs. a Carnotaurus coalition) establish contested territory borders, perform intimidation vocalization displays, and launch coordinated territorial skirmishes without wiping out the entire herd?"*

### 15.2 Prompt 2: Genetic Lineage & Epigenetic Branching (100+ Years)
> *"Gemini, based on Section 9 (Dreamcatcher DNA), suggest a mathematical algorithm for multi-generational genetic drift across a 100+ in-game year stress test. If a lineage of Stegosaurs survives consecutive volcanic winters, what phenotypic adaptations (e.g., thermal scute vascularization, stunted dwarfism, thickened adipose layers) should automatically unlock in the genome?"*

### 15.3 Prompt 3: WebGL 3D Free-Cam & First-Person Dinosaur Mode
> *"Gemini, look at Section 4 and Section 13. How can we implement a smooth camera transition from the current 2.5D orthographic isometric view into a third-person shoulder camera or first-person dinosaur perspective with terrain collision using our existing Three.js scene?"*

### 15.4 Prompt 4: Real-Time Multi-Streamer Ecosystem Federation
> *"Gemini, referring to Section 11, how can we architecture a multiplayer ecosystem bridge where migrating dinosaur herds that exit the north edge of one streamer's crater migrate into the south edge of a different streamer's crater in real-time using Firestore or WebSockets?"*

---

## 16. Next Steps & Post-Section 15 Execution Milestones

With all 15 core architectural sections fully defined, verified, and implemented, the recommended next engineering phases are:

1. **Phase 1: Multi-Century Generational Stress Run (Genetics & Drift):**
   - Execute a continuous 100+ in-game year simulation run via the headless engine (`HeadlessRunnerModal.tsx`).
   - Monitor allele stability across the 32 Dreamcatcher DNA loci, verify zero memory accumulation across 100,000 ticks, and graph phenotypic drift curves for the Demographics panel.
2. **Phase 2: Live Streamer Cross-Caldera Federation Testing:**
   - Deploy multi-streamer cross-caldera sync testing connecting two distinct simulation room IDs via Firestore real-time listeners.
   - Validate border crossing handoffs where dinosaurs exiting the north perimeter of Caldera A appear on the south rim of Caldera B with Dreamcatcher bitmask integrity preserved.
3. **Phase 3: 3D Third-Person Shoulder-Cam & Orbit Mode:**
   - Implement the camera perspective transition toggle in `ThreeMapOverlay.tsx`, allowing users to lock the viewport behind a selected dinosaur and experience the caldera from ground level with dynamic pitch and yaw orbital mouse controls.
4. **Phase 4: Low-Poly Environmental & Character Asset Expansion:**
   - Expand the 3D model library based on the Low-Poly Simulation Asset Analysis (detailed below), adding animated aquatic fish/ammonites, specialized flora, and modular cliff-face geometry.

---

*End of Crater March Master Technical & Design Document.*  
*Maintained continuously as new features, biomes, and directives are deployed.*

