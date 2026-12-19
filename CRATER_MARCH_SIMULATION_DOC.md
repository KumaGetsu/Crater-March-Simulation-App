# Crater March Ecosystem Simulation - Architecture & Design Document

## 1. Overview
The "Crater March" is a 2.5D isometric ecosystem simulation built with React, TypeScript, and the HTML5 Canvas API. It simulates a dynamic, self-sustaining environment inside a crater where herds of dinosaurs (herbivores and carnivores) interact, survive, reproduce, and die.

The application is completely client-side. The simulation state is continuously mutated in a core game loop and rendered procedurally on a canvas at 60 FPS.

## 2. Tech Stack & Project Structure
*   **Framework**: React (Vite) + TypeScript
*   **Styling**: Tailwind CSS (for UI overlays)
*   **Rendering Engine**: Custom HTML5 Canvas 2.5D Renderer (`src/lib/renderer.ts`)
*   **Simulation Logic**: Pure TypeScript tick-based engine (`src/lib/ecosystem.ts`)
*   **Types**: Global type definitions (`src/types.ts`)

### Key Files
*   `src/types.ts`: Defines the `GameState`, `Dino`, `Tile`, `Prey`, `Scent`, and other entity interfaces.
*   `src/lib/ecosystem.ts`: The "Brain". Exports `updateEcosystem(state, callbacks)`, which is called every tick. Handles AI, movement, combat, aging, growth, and environmental decay.
*   `src/lib/renderer.ts`: The "Eye". Exports `renderEcosystem(ctx, state, width, height)`. Handles z-sorting, procedural drawing (ellipses/arcs), animations (bouncing, chewing), and visual effects (X-ray transparency, dust).
*   `src/App.tsx`: The React container. Manages the `requestAnimationFrame` loop, canvas ref, UI overlays (entity focus panels, logs, weather indicators), and user interactions (clicking to focus).

## 3. Core Simulation State (`GameState`)
The state is a massive object tracking everything in the world:
*   **Grid**: A 2D array of `Tile` objects (Biomes: DIRT, WATER, NEST, JUNGLE, ROCK, BADLANDS, CRATER) with z-heights.
*   **Entities**: Arrays for `dinos`, `critters`, `trees`, `rocks`, `waterPools`, `hazards` (meteors, tornadoes).
*   **Ephemera**: Arrays for `scentMarks`, `footprints`, `trails`, `prey` (carcasses), `shockwaves`.
*   **Environment**: `weather` (CLEAR, RAIN, STORM), `season`, `timeOfDay`.
*   **UI State**: `focusedId` (for camera tracking and UI inspection), `logs`.

## 4. Dinosaur AI & Behavior Model
Dinosaurs act autonomously based on a hierarchical needs system and state machine.

### AI States
`idle`, `walking`, `roaring`, `eating`, `sleeping`, `fleeing`, `drinking`, `peeing`, `trampling`.

### Hierarchical Needs
1.  **Fleeing (Survival)**: If health is low, or a weak herbivore detects a carnivore, they enter the `fleeing` state.
2.  **Thirst**: Thirst drains continuously. If critically low, the AI interrupts all tasks to seek the nearest `waterPool` and enters the `drinking` state.
3.  **Hunger**: Hunger drains based on metabolism. Carnivores seek `prey` (carcasses) or hunt herbivores. Herbivores seek vegetation (`pine`, `oak`, `fern`, `berry_bush`).
4.  **Role-Specific Tasks / Wandering**: If needs are met, dinosaurs execute pack roles.

### Pack Dynamics & Roles
*   **Matriarchs**: The leader of a herd. They have "plot armor" (cannot die easily) and dictate the herd's movement. They establish nests.
*   **Defenders**: Will actively intercept predators or critters that get too close to the herd's eggs/nest.
*   **Hunters/Scouts**: Roam further from the pack center.

### Nesting & Trampling
When a Matriarch decides to nest (hunger is met, rng triggers):
1.  She converts the current tile to a `NEST`.
2.  She enters the `trampling` state (setting `trampleTimer` to ~100 frames).
3.  She destroys all `trees` within a small radius.
4.  Visually, she bounces rapidly in place and kicks up dust particles.

### Sanitation & Scent
*   **Carnivores**: Periodically `pee` to drop `Scent` markers that pulse visually. Used for territory marking.
*   **Herbivores**: Periodically `pee` (poop) to drop fertilizer, which eventually spawns new seeds (`berry_bush`, `melon_patch`).
*   **Constraint**: No peeing/pooping is allowed near nests or water sources (`isNearNestOrWater` helper).

## 5. Environment & Ecosystem Mechanics
*   **Vegetation Growth**: Plants slowly increase in `size`. Herbivore poop accelerates new plant generation.
*   **Carcass Decay**: When a dinosaur dies, it becomes `Prey`. Its calories slowly decay over time until it vanishes.
*   **Weather**: Rain replenishes global water and slows movement slightly.
*   **Hazards**: Meteors leave craters that eventually regenerate into dirt.

## 6. Rendering System (2.5D Canvas)
The renderer uses a custom isometric-style projection.
*   **Projection Math**: `px = ox + (x - y) * (tw / 2)`, `py = oy + (x + y) * (th / 2) - z`.
*   **Z-Sorting**: Items are sorted by `(item.x + item.y)` to ensure things in "front" draw over things in "back".
*   **Procedural Animation**: 
    *   *Walking*: Sine wave applied to Y-axis for bounce.
    *   *Eating/Drinking*: Head dips and jaw opens using `Date.now()`.
    *   *Trampling*: Faster sine wave bounce + dirt particle generation.
*   **Dynamic Transparency (X-Ray)**: If the camera is focused on an entity, any large object (tall trees, southern CRATER edge tiles) that renders *in front* of the entity and overlaps its screen bounds drops its `globalAlpha` to 0.25, ensuring the player's view is never permanently blocked.

## 7. Next Steps / Gemini Instructions
If you are passing this document to another AI, you can ask them to modify specific systems:
*   To change AI logic -> Focus on `src/lib/ecosystem.ts` (specifically the `updateEcosystem` loop and Needs Hierarchy).
*   To add new visual effects, biome colors, or animations -> Focus on `src/lib/renderer.ts`.
*   To add new stats or states -> Update `src/types.ts` first.
*   To add UI panels or graphs -> Update `src/App.tsx`.
