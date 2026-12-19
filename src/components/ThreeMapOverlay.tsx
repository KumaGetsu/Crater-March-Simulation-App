import React, { useRef, useEffect } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GameState } from '../lib/ecosystem';
import {
    loadDinoModel,
    cloneModel,
    loadNatureModel,
    createProceduralNestModel,
    disposeObject3D,
    pickDeterministicEnvModelName,
    getOrLoadMergedEnvGlbGeometry,
    buildMergedVertexColorGeometryFromGroup,
    resolveAnimalGlbModelName,
} from '../lib/ModelManager';
import { normalizeSubspecies } from '../lib/dinoNames';
import { sysLogger } from '../lib/logger';
import { checkWebGLSupport } from '../lib/ModelValidator';
import { getCharacterVisionCone, isPointInVisionCone } from '../lib/visionSystem';
import {
    TILE_WORLD_SIZE,
    WATER_SURFACE_WORLD_Y,
    tileToWorldXZ,
    worldXZToTile,
    getTerrainWorldY,
    Environment3DSceneManager,
} from '../lib/environmentBlocks3D';
import {
    mapDinoSkeletonHierarchy,
    DinoAnimationController,
    computeTerrainSlopePitchRoll,
    syncHitboxDebugGroup,
    type MappedDinoSkeleton,
} from '../lib/skeletalClientRig';
import { RemoteEntityInterpolationBuffer } from '../lib/netcodeClient';
import { CraterVfxEngine } from '../lib/vfxEngine';
import { gameSettingsStore, type GameSettings } from '../lib/graphicsSettings';
import { audioSystem } from '../lib/audio';

interface ThreeMapOverlayProps {
    gameState: React.MutableRefObject<GameState>;
    uiHidden: boolean;
}

function wrapAngleRad(a: number): number {
    let r = a;
    while (r > Math.PI) r -= Math.PI * 2;
    while (r < -Math.PI) r += Math.PI * 2;
    return r;
}

function dampAngleRad(current: number, target: number, lambda: number, dt: number): number {
    const diff = wrapAngleRad(target - current);
    return wrapAngleRad(current + diff * (1 - Math.exp(-lambda * dt)));
}

export const ThreeMapOverlay = React.memo(function ThreeMapOverlay({ gameState, uiHidden }: ThreeMapOverlayProps) {
    const uiHiddenRef = React.useRef(uiHidden);
    React.useEffect(() => { uiHiddenRef.current = uiHidden; }, [uiHidden]);
    const containerRef = useRef<HTMLDivElement>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);

    // Map to keep track of active dino models
    const dinoModels = useRef<Map<string, {
        group: THREE.Group,
        pitchGroup: THREE.Group,
        yawGroup: THREE.Group,
        scaleWrapper?: THREE.Group,
        eggGroup?: THREE.Group,
        wasEggStage?: boolean,
        hatchBurstUntilMs?: number,
        waterRing?: THREE.Group,
        groundRing?: THREE.Group,
        headBone?: THREE.Object3D | null,
        neckBone?: THREE.Object3D | null,
        tailBone?: THREE.Object3D | null,
        headBoneName?: string,
        tailBoneName?: string,
        headBoneRestQuat?: THREE.Quaternion,
        preIkHeadQuat?: THREE.Quaternion,
        preIkNeckQuat?: THREE.Quaternion,
        currentHeadTurnYaw?: number,
        currentHeadTurnPitch?: number,
        mixer: THREE.AnimationMixer | null,
        action: THREE.AnimationAction | null,
        animController?: DinoAnimationController | null,
        boneRig?: MappedDinoSkeleton | null,
        lastFootstepVfxMs?: number,
        lastRoarVfxMs?: number,
        lastProcessedHitMs?: number,
        currentAnim: string,
        subspecies: string,
        ancientAuraGroup?: THREE.Group,
        carriedFoodGroup?: THREE.Group
    }>>(new Map());

    // Map to keep track of active 3D Nature Forest models (vegetation, trees, rocks, stones)
    const natureModels = useRef<Map<string, {
        group: THREE.Group,
        pitchGroup: THREE.Group,
        yawGroup: THREE.Group,
        type: string
    }>>(new Map());

    // Map to keep track of active 3D Nest models & 3D Clutch Egg models
    const nestModels = useRef<Map<string, {
        group: THREE.Group,
        pitchGroup: THREE.Group,
        yawGroup: THREE.Group,
        packHue: number
    }>>(new Map());

    const clutchEggModels = useRef<Map<string, {
        group: THREE.Group,
        pitchGroup: THREE.Group,
        eggCore: THREE.Group
    }>>(new Map());

    // Batched THREE.InstancedMesh pools for high-density 3D ground flora (cuts WebGL draw calls by >80%)
    const groundFloraInstancedPools = useRef<Map<string, {
        mesh: THREE.InstancedMesh,
        intrinsicHeight: number,
        intrinsicWidth: number,
        capacity: number
    }>>(new Map());

    const napVisionOverlayRef = useRef<HTMLDivElement>(null);
    const damageVignetteRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!containerRef.current) return;
        const container = containerRef.current;
        const state = gameState.current;
        let napDarknessLevel = 0;
        const sleepDarkSkyColor = new THREE.Color(0x02050e);

        const w = container.clientWidth || state.CANVAS_W || window.innerWidth;
        const h = container.clientHeight || state.CANVAS_H || window.innerHeight;

        checkWebGLSupport();

        const scene = new THREE.Scene();
        const skyColor = new THREE.Color(0x0b1622);
        scene.background = skyColor;
        const sceneFog = new THREE.FogExp2(0x0b1622, 0.00145);
        scene.fog = sceneFog;

        // Comprehensive 3D PBR lighting with atmospheric directional depth & sun shadow frustum
        const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3b4d3e, 1.45);
        scene.add(hemiLight);

        const ambientLight = new THREE.AmbientLight(0xffffff, 0.85);
        scene.add(ambientLight);

        const mainLight = new THREE.DirectionalLight(0xfffbeb, 2.35);
        mainLight.position.set(220, 460, 260);
        mainLight.target.position.set(0, 0, 0);
        scene.add(mainLight);
        scene.add(mainLight.target);

        const fillLight = new THREE.DirectionalLight(0xffeedd, 0.95);
        fillLight.position.set(-240, 220, -200);
        scene.add(fillLight);

        const uvLight = new THREE.DirectionalLight(0x8b5cf6, 0.0);
        uvLight.position.set(0, 350, 200);
        scene.add(uvLight);

        // Pure 3D Perspective Camera (extended far plane for doubled view cone range)
        const camera = new THREE.PerspectiveCamera(58, Math.max(0.2, w / Math.max(1, h)), 0.5, 3400);
        camera.position.set(0, 120, 160);
        camera.lookAt(0, 0, 0);

        const renderer = new THREE.WebGLRenderer({ alpha: false, antialias: true, powerPreference: 'high-performance' });
        renderer.setSize(w, h);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.setClearColor(0x0b1622, 1);
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.06;
        renderer.outputColorSpace = THREE.SRGBColorSpace;

        // Detect software WebGL rasterizers (SwiftShader / llvmpipe / Mesa) to guard heavy shadows & bloom
        let isSoftwareGl = false;
        try {
            const gl = renderer.getContext();
            const dbg = gl.getExtension('WEBGL_debug_renderer_info');
            if (dbg) {
                const glRenderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
                isSoftwareGl = /SwiftShader|llvmpipe|Software|Mesa/i.test(glRenderer);
            }
        } catch {
            isSoftwareGl = false;
        }

        // Procedural PMREM Image-Based Lighting (RoomEnvironment) so PBR GLB materials read with studio depth
        let envRT: THREE.WebGLRenderTarget | null = null;
        try {
            const pmrem = new THREE.PMREMGenerator(renderer);
            envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
            scene.environment = envRT.texture;
            (scene as any).environmentIntensity = 0.58;
            pmrem.dispose();
        } catch {
            envRT = null;
        }

        // Optional Post-Processing Composer (subtle ACES bloom, bypassed on software GL or user toggle)
        let composer: EffectComposer | null = null;
        let bloomPass: UnrealBloomPass | null = null;
        if (!isSoftwareGl) {
            try {
                composer = new EffectComposer(renderer);
                composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
                composer.setSize(w, h);
                composer.addPass(new RenderPass(scene, camera));
                bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.24, 0.35, 0.88);
                composer.addPass(bloomPass);
                composer.addPass(new OutputPass());
            } catch {
                composer = null;
                bloomPass = null;
            }
        }

        // Instantiate the 3D terrain heightmap & modular low-poly environment block scene manager
        const env3DManager = new Environment3DSceneManager(scene);

        // Zero-GC GPU Particle & Combat Juice Engine + Remote Entity Interpolation Buffer + Scene Hitbox Debug Overlay
        const vfxEngine = new CraterVfxEngine(420);
        scene.add(vfxEngine.group);
        const remoteInterpBuffer = new RemoteEntityInterpolationBuffer(95);
        const sceneHitboxDebugRef: { current: THREE.Group | null } = { current: null };

        let activeSettings: GameSettings = gameSettingsStore.get();
        const applyGraphicsSettings = (s: GameSettings) => {
            activeSettings = s;
            (gameState.current as any).targetFps = s.targetFps;
            env3DManager.setWaterQuality(!isSoftwareGl && s.waterQuality === 'high');

            if (composer && bloomPass) {
                if (s.postProcessing === 'low') {
                    bloomPass.strength = 0.10;
                    bloomPass.radius = 0.20;
                    bloomPass.threshold = 0.94;
                    composer.setPixelRatio(1.0);
                } else {
                    // High matches the original enabled ACES bloom preset
                    bloomPass.strength = 0.24;
                    bloomPass.radius = 0.35;
                    bloomPass.threshold = 0.88;
                    composer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
                }
            }

            const enableShadows = !isSoftwareGl && s.shadowQuality !== 'off';
            renderer.shadowMap.enabled = enableShadows;
            renderer.shadowMap.type = THREE.PCFSoftShadowMap;
            mainLight.castShadow = enableShadows;
            if (enableShadows) {
                const mapSize = s.shadowQuality === 'high' ? 2048 : 1024;
                if (mainLight.shadow.mapSize.width !== mapSize) {
                    mainLight.shadow.mapSize.set(mapSize, mapSize);
                    if (mainLight.shadow.map) {
                        mainLight.shadow.map.dispose();
                        mainLight.shadow.map = null;
                    }
                }
                const frustum = s.shadowQuality === 'high' ? 220 : 165;
                mainLight.shadow.camera.left = -frustum;
                mainLight.shadow.camera.right = frustum;
                mainLight.shadow.camera.top = frustum;
                mainLight.shadow.camera.bottom = -frustum;
                mainLight.shadow.camera.near = 20;
                mainLight.shadow.camera.far = 920;
                mainLight.shadow.bias = -0.0005;
                mainLight.shadow.normalBias = 0.04;
                mainLight.shadow.camera.updateProjectionMatrix();
            }
        };
        applyGraphicsSettings(activeSettings);
        const unsubSettings = gameSettingsStore.subscribe(applyGraphicsSettings);

        // Context loss / restoration listeners
        let isContextLost = false;
        const handleContextLost = (e: Event) => {
            e.preventDefault();
            isContextLost = true;
            sysLogger.log('WEBGL', '[ThreeMapOverlay] WebGL Context Lost. Pausing 3D perspective render until restored.');
        };
        const handleContextRestored = () => {
            isContextLost = false;
            sysLogger.log('WEBGL', '[ThreeMapOverlay] WebGL Context Restored.');
        };
        renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);
        renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored, false);

        const dom = renderer.domElement;
        dom.style.position = 'absolute';
        dom.style.top = '0';
        dom.style.left = '0';
        dom.style.width = '100%';
        dom.style.height = '100%';
        dom.style.pointerEvents = 'none';
        container.appendChild(dom);

        sceneRef.current = scene;
        cameraRef.current = camera;
        rendererRef.current = renderer;

        // Initialize Pure 3D Perspective flags & camera state on gameState
        (state as any).isPure3DPerspective = true;
        if (typeof (state as any).targetFps !== 'number') {
            const savedFps = typeof window !== 'undefined' ? window.localStorage.getItem('crater_target_fps') : null;
            (state as any).targetFps = savedFps === '30' ? 30 : 60;
        }
        if (typeof (state as any).cameraLookYawOffset !== 'number') {
            (state as any).cameraLookYawOffset = 0;
        }
        if (typeof (state as any).cameraLookPitch !== 'number') {
            (state as any).cameraLookPitch = 0.42;
        }
        if (typeof (state as any).cameraBaseYaw !== 'number') {
            (state as any).cameraBaseYaw = 0;
        }

        // Pre-allocated projection vectors (zero per-call GC allocations)
        const projWorldVec = new THREE.Vector3();
        const projCamForward = new THREE.Vector3();
        const projToPoint = new THREE.Vector3();
        let currentViewportW = w;
        let currentViewportH = h;

        // 3D-to-2D screen projection bridge used by overlayCanvasRef for crisp HUD nameplates, combat text, and click picking
        (state as any)._threeProjectToScreen = (tx: number, ty: number, extraWorldY = 0) => {
            const { x: wx, z: wz } = tileToWorldXZ(tx, ty);
            const wy = getTerrainWorldY(gameState.current, tx, ty, false) + extraWorldY;
            projWorldVec.set(wx, wy, wz);

            camera.getWorldDirection(projCamForward);
            projToPoint.copy(projWorldVec).sub(camera.position);
            const forwardDot = projToPoint.dot(projCamForward);
            const dist = projToPoint.length();

            projWorldVec.project(camera);
            const px = (projWorldVec.x * 0.5 + 0.5) * currentViewportW;
            const py = (-(projWorldVec.y * 0.5) + 0.5) * currentViewportH;
            const visible =
                forwardDot > 0.4 &&
                projWorldVec.z >= -1.0 &&
                projWorldVec.z <= 1.0 &&
                px >= -180 &&
                px <= currentViewportW + 180 &&
                py >= -180 &&
                py <= currentViewportH + 180;
            const scale = Math.max(0.45, Math.min(2.2, 85 / Math.max(18, dist)));
            return { px, py, visible, scale, dist };
        };

        sysLogger.log('OVERLAY', `[ThreeMapOverlay] Initialized Pure 3D Perspective Engine (${w}x${h})`);

        // Clear any stale dino entries from previous StrictMode cycles
        dinoModels.current.forEach(e => {
            if (e.mixer) e.mixer.stopAllAction();
        });
        dinoModels.current.clear();

        // Pre-allocated camera & math helpers (zero per-frame allocations)
        const camSmoothedPos = new THREE.Vector3(0, 120, 160);
        const camSmoothedLookAt = new THREE.Vector3(0, 0, 0);
        const camDesiredPos = new THREE.Vector3();
        const camDesiredLookAt = new THREE.Vector3();
        const tempDummyObj = new THREE.Object3D();
        const tempPitchEuler = new THREE.Euler();
        const tempInstanceColor = new THREE.Color();
        const tempAuraColor = new THREE.Color();
        const tempCoreFireColor = new THREE.Color();
        const tempHeadTurnEuler = new THREE.Euler();
        const tempHeadTurnQuat = new THREE.Quaternion();
        const worldUpAxis = new THREE.Vector3(0, 1, 0);
        const tempRootWorld = new THREE.Vector3();
        const tempBoneWorld = new THREE.Vector3();
        let camInitialized = false;
        let lastTrackedDinoId: string | null = null;
        let lastRenderedPerfMs = 0;
        let auditCounter = 0;

        // World-space baseline tile scale matching previous proportional model sizes
        const worldTw = TILE_WORLD_SIZE * 1.35; // 21.6 world units per tile

        const renderFrame = (timestamp?: number) => {
            if (isContextLost) return;
            const state = gameState.current;
            if ((state as any).pauseBackgroundMapRender) return;

            const nowPerf = typeof timestamp === 'number' ? timestamp : performance.now();
            const targetFps = (state as any).targetFps === 30 ? 30 : 60;
            const elapsedMs = nowPerf - lastRenderedPerfMs;
            // Variable 30 FPS / 60 FPS Frame Pacer
            if (targetFps === 30 && elapsedMs > 0 && elapsedMs < 31.2) {
                return;
            }
            const rawDelta = lastRenderedPerfMs > 0 ? Math.min(0.1, Math.max(0.001, elapsedMs / 1000)) : 0.016;
            const delta = vfxEngine.consumeHitStop(rawDelta);
            lastRenderedPerfMs = nowPerf;
            (state as any).isPure3DPerspective = true;

            const proj = (state as any)._frameProjection;
            const curW = (proj && proj.canvasW) || container.clientWidth || state.CANVAS_W || window.innerWidth;
            const curH = (proj && proj.canvasH) || container.clientHeight || state.CANVAS_H || window.innerHeight;

            if (curW !== currentViewportW || curH !== currentViewportH) {
                currentViewportW = curW;
                currentViewportH = curH;
                camera.aspect = Math.max(0.2, curW / Math.max(1, curH));
                camera.updateProjectionMatrix();
                renderer.setSize(curW, curH);
                if (composer) {
                    composer.setSize(curW, curH);
                }
                if (bloomPass) {
                    bloomPass.resolution.set(curW, curH);
                }
            }

            // Environmental day/night and UV lighting + sky/fog color synchronization
            const tHour = state.timeOfDay;
            const isNight = tHour >= 19 || tHour < 5;
            const isDusk = tHour >= 17 && tHour < 19;
            const isDawn = tHour >= 5 && tHour < 7;
            const uvActive = state.uvVisionMode === 'ON' || (state.uvVisionMode !== 'OFF' && (isNight || isDusk || state.weather === 'RAIN' || state.weather === 'STORM'));

            if (isNight) {
                skyColor.setHex(uvActive ? 0x070a1e : 0x07111f);
                sceneFog.color.copy(skyColor);
                sceneFog.density = 0.00095;
                ambientLight.color.setHex(0x7e94b5);
                ambientLight.intensity = 2.2;
                hemiLight.color.setHex(0x93b4dc);
                hemiLight.groundColor.setHex(0x1f2d40);
                hemiLight.intensity = 1.9;
                mainLight.color.setHex(0xdbeafe);
                mainLight.intensity = 2.1;
                fillLight.color.setHex(0x4b6b94);
                fillLight.intensity = 1.25;
                uvLight.intensity = 0.0;
            } else if (isDusk) {
                skyColor.setHex(0x1f1135);
                sceneFog.color.copy(skyColor);
                sceneFog.density = 0.00090;
                ambientLight.color.setHex(0x9f67ff);
                ambientLight.intensity = 1.85;
                hemiLight.color.setHex(0xc084fc);
                hemiLight.groundColor.setHex(0x2e1065);
                hemiLight.intensity = 1.85;
                mainLight.color.setHex(0xf472b6);
                mainLight.intensity = 2.0;
                uvLight.intensity = 0.0;
            } else if (isDawn) {
                skyColor.setHex(0x2a1810);
                sceneFog.color.copy(skyColor);
                sceneFog.density = 0.00090;
                ambientLight.color.setHex(0xfb923c);
                ambientLight.intensity = 2.0;
                hemiLight.color.setHex(0xfbbf24);
                hemiLight.groundColor.setHex(0x451a03);
                hemiLight.intensity = 2.0;
                mainLight.color.setHex(0xfef08a);
                mainLight.intensity = 2.1;
                uvLight.intensity = 0.0;
            } else {
                const isStormy = state.weather === 'STORM' || state.weather === 'MONSOON' || state.weather === 'RAIN';
                skyColor.setHex(isStormy ? 0x162433 : 0x1e3a52);
                sceneFog.color.copy(skyColor);
                sceneFog.density = isStormy ? 0.00125 : 0.00075;
                ambientLight.color.setHex(0xffffff);
                ambientLight.intensity = 2.0;
                hemiLight.color.setHex(0xe0f2fe);
                hemiLight.groundColor.setHex(0x3a4f41);
                hemiLight.intensity = 2.3;
                mainLight.color.setHex(0xfffbeb);
                mainLight.intensity = 2.5;
                fillLight.color.setHex(0xffeedd);
                fillLight.intensity = 1.5;
                uvLight.intensity = 0.0;
            }

            const focusedDino = state.focusedId ? state.dinos.find(fd => fd.id === state.focusedId) : null;
            const focusedCone = focusedDino ? getCharacterVisionCone(focusedDino, state, uvActive) : null;
            const isFocusedNapping = Boolean(
                focusedDino &&
                !focusedDino.dead &&
                focusedDino.health > 0 &&
                (focusedDino.isNapping || focusedDino.state === 'sleeping')
            );
            // Extended 2x Vision Cone for rendering trees and solid objects twice the cone distance ahead
            const extendedSolidCone = focusedCone
                ? {
                      ...focusedCone,
                      effectiveDistance: isFocusedNapping
                          ? focusedCone.effectiveDistance * 1.45
                          : focusedCone.effectiveDistance * 2.0,
                      maxViewRange: isFocusedNapping
                          ? focusedCone.maxViewRange * 1.45
                          : focusedCone.maxViewRange * 2.0,
                      peripheralRadius: isFocusedNapping
                          ? focusedCone.peripheralRadius * 1.35
                          : focusedCone.peripheralRadius * 2.0,
                  }
                : null;
            const isLivePlayerView = Boolean(
                focusedDino &&
                focusedDino.playerControlledUntil &&
                Date.now() < focusedDino.playerControlledUntil &&
                focusedCone
            );

            // Smoothly darken forward vision ahead when napping / sleeping
            const targetNapDarkness = isFocusedNapping ? 1.0 : 0.0;
            napDarknessLevel = THREE.MathUtils.damp(napDarknessLevel, targetNapDarkness, 5.5, delta);
            if (napDarknessLevel < 0.004) napDarknessLevel = 0;
            if (napDarknessLevel > 0.004) {
                const dimMult = Math.max(0.22, 1.0 - napDarknessLevel * 0.74);
                ambientLight.intensity *= dimMult;
                hemiLight.intensity *= dimMult;
                mainLight.intensity *= Math.max(0.14, 1.0 - napDarknessLevel * 0.84);
                fillLight.intensity *= dimMult;
                skyColor.lerp(sleepDarkSkyColor, napDarknessLevel * 0.88);
                sceneFog.color.copy(skyColor);
                sceneFog.density = sceneFog.density + napDarknessLevel * 0.0135;
            }
            if (napVisionOverlayRef.current) {
                if (napDarknessLevel > 0.005) {
                    napVisionOverlayRef.current.style.opacity = napDarknessLevel.toFixed(3);
                    napVisionOverlayRef.current.style.display = 'block';
                } else {
                    napVisionOverlayRef.current.style.opacity = '0';
                    napVisionOverlayRef.current.style.display = 'none';
                }
            }

            // =============================================================
            // 1. PURE 3D THIRD-PERSON SPRING-ARM CAMERA, LOOK-BEHIND & FORWARD LEAD PANNING
            // =============================================================
            let lookYawOffset = Number((state as any).cameraLookYawOffset) || 0;
            let lookPitch = typeof (state as any).cameraLookPitch === 'number' ? (state as any).cameraLookPitch : 0.42;
            lookPitch = Math.max(0.14, Math.min(1.18, lookPitch));
            (state as any).cameraLookPitch = lookPitch;
            const isDraggingLook = Boolean((state as any).isDraggingLook);

            if (focusedDino) {
                const dinoHeading =
                    typeof focusedDino.heading === 'number' && !Number.isNaN(focusedDino.heading)
                        ? focusedDino.heading
                        : focusedDino.facing === -1
                          ? Math.PI
                          : 0;
                const dinoSpeed = Math.hypot(focusedDino.vx || 0, focusedDino.vy || 0);
                const isMoving = dinoSpeed > 0.0018 || focusedDino.state === 'walking' || focusedDino.state === 'running';

                if (lastTrackedDinoId !== focusedDino.id) {
                    lastTrackedDinoId = focusedDino.id;
                    (state as any).cameraBaseYaw = dinoHeading;
                } else if (isMoving && !isDraggingLook) {
                    // Smoothly follow dinosaur's travel heading while moving
                    (state as any).cameraBaseYaw = dampAngleRad(
                        Number((state as any).cameraBaseYaw) || dinoHeading,
                        dinoHeading,
                        3.6,
                        delta
                    );
                } else if (Math.abs(lookYawOffset) < 0.08 && !isDraggingLook) {
                    // Gently align with heading when stationary and facing forward
                    (state as any).cameraBaseYaw = dampAngleRad(
                        Number((state as any).cameraBaseYaw) || dinoHeading,
                        dinoHeading,
                        2.0,
                        delta
                    );
                }

                // Auto-recenter free-look behind back to 0 while moving and not holding free-look drag
                if (!isDraggingLook && isMoving && Math.abs(lookYawOffset) > 0.002) {
                    lookYawOffset = THREE.MathUtils.damp(lookYawOffset, 0, 3.8, delta);
                    if (Math.abs(lookYawOffset) < 0.003) lookYawOffset = 0;
                    (state as any).cameraLookYawOffset = lookYawOffset;
                }

                const baseYaw = Number((state as any).cameraBaseYaw) || dinoHeading;
                const totalCameraYaw = wrapAngleRad(baseYaw + lookYawOffset);
                (state as any).cameraWorldYaw = totalCameraYaw;
                focusedDino.gazeHeading = totalCameraYaw;
                if (focusedCone) {
                    focusedCone.heading = totalCameraYaw;
                }
                if (extendedSolidCone) {
                    extendedSolidCone.heading = totalCameraYaw;
                }

                const sub = normalizeSubspecies(focusedDino.subspecies, focusedDino.species);
                const isFlyer = sub === 'Pterodactylus';
                const isSwimmer = sub === 'Plesiosaurus';
                const dSize = Math.max(0.45, Math.min(1.65, focusedDino.size || 0.85));
                const zoomFactor = Math.max(0.55, Math.min(2.2, 1.15 / Math.max(0.45, state.zoom || 1.0)));

                const { x: dinoWX, z: dinoWZ } = tileToWorldXZ(focusedDino.x, focusedDino.y);
                const terrainY = getTerrainWorldY(state, focusedDino.x, focusedDino.y, false);
                let extraAltY = 0;
                if (isFlyer && focusedDino.flightAltitude && focusedDino.flightAltitude > 4) {
                    extraAltY = focusedDino.flightAltitude * 0.42;
                } else {
                    const gx = Math.floor(focusedDino.x);
                    const gy = Math.floor(focusedDino.y);
                    const tType = state.grid[gx]?.[gy]?.type;
                    const waterSurfaceOffset = WATER_SURFACE_WORLD_Y - terrainY;
                    if (isSwimmer && (tType === 'WATER' || tType === 'PUDDLE' || waterSurfaceOffset > 0.2)) {
                        const dive = Math.max(0, Math.min(1, focusedDino.diveDepth ?? 0.05));
                        extraAltY = Math.max(0, waterSurfaceOffset - 2.0 - dive * 6.5);
                    } else if (tType === 'WATER' || waterSurfaceOffset > 0.35) {
                        const draft = (sub === 'Spinosaurus' ? 3.8 : 4.5) * dSize;
                        extraAltY = Math.max(0, waterSurfaceOffset - draft);
                    }
                }
                const dinoWY = terrainY + extraAltY;

                // Forward velocity lead-panning so player sees more of the path ahead while walking or sprinting
                const speedNorm = Math.min(1.0, dinoSpeed / 0.055);
                const forwardLeadDist = (focusedDino.isEggStage ? 0 : 7.5 + speedNorm * 16.0) * Math.max(0.2, Math.cos(lookYawOffset * 0.5));
                const leadX = Math.cos(dinoHeading) * forwardLeadDist;
                const leadZ = Math.sin(dinoHeading) * forwardLeadDist;

                const shoulderHeight = focusedDino.isEggStage ? 5.5 : (10.5 + dSize * 7.5);
                camDesiredLookAt.set(dinoWX + leadX * 0.65, dinoWY + shoulderHeight, dinoWZ + leadZ * 0.65);

                const armDist = (focusedDino.isEggStage ? 34 : (46 + dSize * 22)) * zoomFactor;
                const horizDist = armDist * Math.cos(lookPitch);
                const vertDist = armDist * Math.sin(lookPitch) + shoulderHeight * 0.65;

                const rawCamX = dinoWX + leadX * 0.25 - Math.cos(totalCameraYaw) * horizDist;
                const rawCamZ = dinoWZ + leadZ * 0.25 - Math.sin(totalCameraYaw) * horizDist;
                const camTile = worldXZToTile(rawCamX, rawCamZ);
                const groundAtCam = getTerrainWorldY(state, camTile.tx, camTile.ty, true);
                const rawCamY = Math.max(groundAtCam + 5.0, dinoWY + vertDist);

                camDesiredPos.set(rawCamX, rawCamY, rawCamZ);
            } else {
                // Free Host overview camera around state.cameraX, state.cameraY
                lastTrackedDinoId = null;
                const { x: focusWX, z: focusWZ } = tileToWorldXZ(state.cameraX, state.cameraY);
                const focusWY = getTerrainWorldY(state, state.cameraX, state.cameraY, true);
                const zoomFactor = Math.max(0.45, Math.min(2.8, 1.25 / Math.max(0.35, state.zoom || 1.0)));
                const overviewYaw = wrapAngleRad((Number((state as any).cameraBaseYaw) || Math.PI * 0.25) + lookYawOffset);
                (state as any).cameraWorldYaw = overviewYaw;
                const overviewPitch = Math.max(0.25, Math.min(1.22, lookPitch));
                const armDist = 145 * zoomFactor;

                camDesiredLookAt.set(focusWX, focusWY + 6, focusWZ);
                const rawCamX = focusWX - Math.cos(overviewYaw) * armDist * Math.cos(overviewPitch);
                const rawCamZ = focusWZ - Math.sin(overviewYaw) * armDist * Math.cos(overviewPitch);
                const camTile = worldXZToTile(rawCamX, rawCamZ);
                const groundAtCam = getTerrainWorldY(state, camTile.tx, camTile.ty, true);
                const rawCamY = Math.max(groundAtCam + 8.0, focusWY + armDist * Math.sin(overviewPitch));
                camDesiredPos.set(rawCamX, rawCamY, rawCamZ);
            }

            if (!camInitialized) {
                camSmoothedPos.copy(camDesiredPos);
                camSmoothedLookAt.copy(camDesiredLookAt);
                camInitialized = true;
            } else {
                const posLambda = isDraggingLook ? 18.0 : 9.5;
                const lookLambda = isDraggingLook ? 20.0 : 11.5;
                camSmoothedPos.x = THREE.MathUtils.damp(camSmoothedPos.x, camDesiredPos.x, posLambda, delta);
                camSmoothedPos.y = THREE.MathUtils.damp(camSmoothedPos.y, camDesiredPos.y, posLambda, delta);
                camSmoothedPos.z = THREE.MathUtils.damp(camSmoothedPos.z, camDesiredPos.z, posLambda, delta);

                camSmoothedLookAt.x = THREE.MathUtils.damp(camSmoothedLookAt.x, camDesiredLookAt.x, lookLambda, delta);
                camSmoothedLookAt.y = THREE.MathUtils.damp(camSmoothedLookAt.y, camDesiredLookAt.y, lookLambda, delta);
                camSmoothedLookAt.z = THREE.MathUtils.damp(camSmoothedLookAt.z, camDesiredLookAt.z, lookLambda, delta);
            }

            // Trauma-based combat camera shake + dynamic sprint FOV (Path of Titans weight & momentum feel)
            const shakeVec = vfxEngine.sampleCameraShake(rawDelta, activeSettings.cameraShakeEnabled);
            camera.position.copy(camSmoothedPos).add(shakeVec);
            camera.lookAt(camSmoothedLookAt);

            const focusedSpeed = focusedDino ? Math.hypot(focusedDino.vx || 0, focusedDino.vy || 0) : 0;
            const isFocusedSprinting = Boolean(
                focusedDino && (focusedDino.state === 'running' || focusedDino.isPlayerRunning) && focusedSpeed > 0.015
            );
            const targetFov = isFocusedSprinting ? 65.5 : 58.0;
            if (Math.abs(camera.fov - targetFov) > 0.05) {
                camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 5.2, rawDelta);
                camera.updateProjectionMatrix();
            }
            camera.updateMatrixWorld();

            // Synchronize 3D HRTF Spatial Audio Listener & Biome Ambience with active 3D camera
            camera.getWorldDirection(projCamForward);
            audioSystem.updateListener(
                camera.position.x,
                camera.position.y,
                camera.position.z,
                projCamForward.x,
                projCamForward.y,
                projCamForward.z,
                0,
                1,
                0
            );
            if (auditCounter % 30 === 0) {
                audioSystem.updateBiomeAmbience(state.weather || 'CLEAR', camera.position.y < WATER_SURFACE_WORLD_Y);
            }

            // Keep dynamic directional shadow frustum centered around player/camera focus
            if (mainLight.castShadow) {
                const sunAngle = ((tHour - 6) / 12) * Math.PI;
                const sunX = Math.cos(sunAngle) * 260;
                const sunY = Math.max(120, Math.sin(Math.max(0.15, Math.min(Math.PI - 0.15, sunAngle))) * 440);
                const sunZ = 180;
                mainLight.target.position.set(camSmoothedLookAt.x, camSmoothedLookAt.y, camSmoothedLookAt.z);
                mainLight.position.set(camSmoothedLookAt.x + sunX, camSmoothedLookAt.y + sunY, camSmoothedLookAt.z + sunZ);
                mainLight.target.updateMatrixWorld();
            }

            // Update hit-damage vignette overlay smoothly
            if (damageVignetteRef.current) {
                const vig = vfxEngine.getDamageVignette();
                if (vig > 0.01) {
                    damageVignetteRef.current.style.opacity = (vig * 0.72).toFixed(3);
                    damageVignetteRef.current.style.display = 'block';
                } else {
                    damageVignetteRef.current.style.opacity = '0';
                    damageVignetteRef.current.style.display = 'none';
                }
            }

            const camCenterTile = focusedDino
                ? { x: focusedDino.x, y: focusedDino.y }
                : { x: state.cameraX, y: state.cameraY };

            // =============================================================
            // 2. UPDATE 3D TERRAIN HEIGHTMAP, MODULAR BLOCKS, WATER, TRACKS, PREY & TACTICAL CONE
            // =============================================================
            const nowMs = Date.now();
            env3DManager.updateDynamicEntities(
                state,
                focusedDino,
                focusedCone,
                extendedSolidCone,
                isLivePlayerView,
                uvActive,
                nowMs
            );

            // =============================================================
            // 3. 3D RAY-DISTANCE OCCLUSION PRE-PASS BETWEEN CAMERA & FOCUSED CHARACTER
            // =============================================================
            const occludingObstacleIds = new Set<string>();
            if (focusedDino) {
                const { x: dWX, z: dWZ } = tileToWorldXZ(focusedDino.x, focusedDino.y);
                const camX = camera.position.x;
                const camZ = camera.position.z;
                const segDX = dWX - camX;
                const segDZ = dWZ - camZ;
                const segLenSq = segDX * segDX + segDZ * segDZ;

                if (segLenSq > 25) {
                    if (state.trees) {
                        for (const tr of state.trees) {
                            const isSmallFlora = ['bush', 'berry_bush', 'flower', 'mushroom', 'grass', 'clover', 'seed_debris', 'moss_patch', 'sapling', 'broadleaf', 'fern'].includes(tr.type);
                            if (isSmallFlora) continue;
                            const { x: tWX, z: tWZ } = tileToWorldXZ(tr.x, tr.y);
                            const tProj = ((tWX - camX) * segDX + (tWZ - camZ) * segDZ) / segLenSq;
                            if (tProj > 0.08 && tProj < 0.96) {
                                const closestX = camX + tProj * segDX;
                                const closestZ = camZ + tProj * segDZ;
                                const distSq = (tWX - closestX) ** 2 + (tWZ - closestZ) ** 2;
                                const radius = (tr.type === 'ancient_tree' || tr.type === 'wide_canopy' ? 14 : 9.5) * (tr.size || 1.0);
                                if (distSq < radius * radius) {
                                    occludingObstacleIds.add(tr.id);
                                }
                            }
                        }
                    }
                    if (state.rocks) {
                        for (const rk of state.rocks) {
                            const isSmallStone = ['pebbles', 'stepping_stone', 'stone'].includes(rk.subType || '');
                            if (isSmallStone && (rk.size || 1.0) < 1.1) continue;
                            const { x: rWX, z: rWZ } = tileToWorldXZ(rk.x, rk.y);
                            const tProj = ((rWX - camX) * segDX + (rWZ - camZ) * segDZ) / segLenSq;
                            if (tProj > 0.08 && tProj < 0.96) {
                                const closestX = camX + tProj * segDX;
                                const closestZ = camZ + tProj * segDZ;
                                const distSq = (rWX - closestX) ** 2 + (rWZ - closestZ) ** 2;
                                const radius = (rk.subType === 'cave_entrance' || rk.subType === 'rock_arch' ? 15 : 9) * (rk.size || 1.0);
                                if (distSq < radius * radius) {
                                    occludingObstacleIds.add(rk.id);
                                }
                            }
                        }
                    }
                }
            }

            // =============================================================
            // 4. UPDATE 3D DINOSAUR MODELS, SKELETAL ANIMATIONS & HEAD-TURN BONE IK
            // =============================================================
            const activeIds = new Set<string>();

            for (const d of state.dinos) {
                activeIds.add(d.id);

                let entry = dinoModels.current.get(d.id);
                const sub = normalizeSubspecies(d.subspecies, d.species);

                // In Live Control Player View, only render what is inside the player's view cone
                if (isLivePlayerView && focusedCone && d.id !== focusedDino?.id) {
                    if (!isPointInVisionCone(d.x, d.y, focusedCone)) {
                        if (entry) entry.group.visible = false;
                        continue;
                    }
                }
                if (entry) entry.group.visible = true;

                // Clean old model if dinosaur switched subspecies
                if (entry && entry.subspecies !== sub) {
                    scene.remove(entry.group);
                    if (entry.mixer) entry.mixer.stopAllAction();
                    dinoModels.current.delete(d.id);
                    entry = undefined;
                }

                if (!entry) {
                    const group = new THREE.Group();
                    const pitchGroup = new THREE.Group();
                    // Upright in pure 3D world space (+Y up)
                    pitchGroup.rotation.x = 0;
                    const yawGroup = new THREE.Group();

                    pitchGroup.add(yawGroup);
                    group.add(pitchGroup);
                    scene.add(group);

                    // 3D Egg & Hatch Shell Burst Group
                    const eggGroup = new THREE.Group();
                    const eggCoreGroup = new THREE.Group();
                    const isCarnEgg = d.species === 'carnivore';
                    const isPiscEgg = d.species === 'piscivore';
                    const shellBaseColor = isCarnEgg ? 0xfde68a : isPiscEgg ? 0xbae6fd : 0xf1f5f9;
                    const spotColor = isCarnEgg ? 0x92400e : isPiscEgg ? 0x0369a1 : 0x475569;

                    const nestRimGeo = new THREE.TorusGeometry(9.5, 2.2, 8, 20);
                    const nestRimMat = new THREE.MeshStandardMaterial({ color: 0x854d0e, roughness: 0.92 });
                    const nestRim = new THREE.Mesh(nestRimGeo, nestRimMat);
                    nestRim.rotation.x = Math.PI / 2;
                    nestRim.position.y = 2;
                    eggCoreGroup.add(nestRim);

                    const eggGeo = new THREE.SphereGeometry(12, 18, 16);
                    eggGeo.scale(0.84, 1.28, 0.84);
                    const eggMat = new THREE.MeshStandardMaterial({
                        color: shellBaseColor,
                        roughness: 0.42,
                        metalness: 0.05,
                        emissive: isCarnEgg ? 0x451a03 : 0x0f172a,
                        emissiveIntensity: 0.18,
                    });
                    const eggMesh = new THREE.Mesh(eggGeo, eggMat);
                    eggMesh.position.y = 14;
                    eggCoreGroup.add(eggMesh);

                    const spotGeo = new THREE.SphereGeometry(2.3, 8, 8);
                    const spotMat = new THREE.MeshStandardMaterial({ color: spotColor, roughness: 0.6 });
                    const spotOffsets = [
                        [5.5, 17, 6.2],
                        [-6.0, 13, 6.5],
                        [3.2, 21, -5.8],
                        [-4.8, 18, -6.0],
                        [7.2, 11, -2.5],
                    ];
                    for (const [sx, sy, sz] of spotOffsets) {
                        const spot = new THREE.Mesh(spotGeo, spotMat);
                        spot.scale.set(1.1, 0.7, 0.5);
                        spot.position.set(sx, sy, sz);
                        eggCoreGroup.add(spot);
                    }
                    eggGroup.add(eggCoreGroup);

                    const shardGroup = new THREE.Group();
                    shardGroup.visible = false;
                    const shardGeo = new THREE.DodecahedronGeometry(4.8, 0);
                    shardGeo.scale(1.0, 0.35, 0.85);
                    for (let sIdx = 0; sIdx < 6; sIdx++) {
                        const angle = (sIdx / 6) * Math.PI * 2;
                        const shardMesh = new THREE.Mesh(shardGeo, eggMat);
                        shardMesh.userData = {
                            dirX: Math.cos(angle),
                            dirZ: Math.sin(angle),
                            rotSpeedX: (sIdx % 2 === 0 ? 1 : -1) * 0.18,
                            rotSpeedZ: (sIdx % 3 === 0 ? 1 : -1) * 0.22,
                        };
                        shardGroup.add(shardMesh);
                    }
                    eggGroup.add(shardGroup);
                    eggGroup.userData = { eggCoreGroup, shardGroup };
                    eggGroup.visible = Boolean(d.isEggStage);
                    yawGroup.add(eggGroup);

                    const newEntry = {
                        group,
                        pitchGroup,
                        yawGroup,
                        scaleWrapper: undefined as THREE.Group | undefined,
                        eggGroup: eggGroup as THREE.Group | undefined,
                        wasEggStage: Boolean(d.isEggStage),
                        hatchBurstUntilMs: 0,
                        waterRing: undefined as THREE.Group | undefined,
                        groundRing: undefined as THREE.Group | undefined,
                        headBone: null as THREE.Object3D | null | undefined,
                        neckBone: null as THREE.Object3D | null | undefined,
                        tailBone: null as THREE.Object3D | null | undefined,
                        headBoneName: undefined as string | undefined,
                        tailBoneName: undefined as string | undefined,
                        headBoneRestQuat: undefined as THREE.Quaternion | undefined,
                        preIkHeadQuat: undefined as THREE.Quaternion | undefined,
                        preIkNeckQuat: undefined as THREE.Quaternion | undefined,
                        currentHeadTurnYaw: 0,
                        currentHeadTurnPitch: 0,
                        mixer: null as THREE.AnimationMixer | null,
                        action: null as THREE.AnimationAction | null,
                        animController: null as DinoAnimationController | null | undefined,
                        boneRig: null as MappedDinoSkeleton | null | undefined,
                        lastFootstepVfxMs: 0,
                        lastRoarVfxMs: 0,
                        lastProcessedHitMs: 0,
                        currentAnim: '',
                        subspecies: sub,
                        ancientAuraGroup: undefined as THREE.Group | undefined,
                        carriedFoodGroup: undefined as THREE.Group | undefined
                    };

                    // Water surface ripple ring for all swimming dinosaurs at the water surface
                    {
                        const ringGroup = new THREE.Group();
                        const ringGeo = new THREE.RingGeometry(10, 18, 36);
                        const ringMat = new THREE.MeshBasicMaterial({
                            color: 0x38bdf8,
                            transparent: true,
                            opacity: 0.62,
                            side: THREE.DoubleSide,
                            depthWrite: false
                        });
                        const innerRing = new THREE.Mesh(ringGeo, ringMat);
                        innerRing.rotation.x = -Math.PI / 2;
                        ringGroup.add(innerRing);

                        const outerGeo = new THREE.RingGeometry(19, 25, 36);
                        const outerMat = new THREE.MeshBasicMaterial({
                            color: 0xe0f2fe,
                            transparent: true,
                            opacity: 0.35,
                            side: THREE.DoubleSide,
                            depthWrite: false
                        });
                        const outerRing = new THREE.Mesh(outerGeo, outerMat);
                        outerRing.rotation.x = -Math.PI / 2;
                        ringGroup.add(outerRing);

                        ringGroup.visible = false;
                        group.add(ringGroup);
                        newEntry.waterRing = ringGroup;
                    }

                    // Ground shadow & flight telemetry ring for airborne Pterodactylus
                    if (sub === 'Pterodactylus') {
                        const groundGroup = new THREE.Group();

                        const shadowGeo = new THREE.CircleGeometry(16, 32);
                        const shadowMat = new THREE.MeshBasicMaterial({
                            color: 0x020617,
                            transparent: true,
                            opacity: 0.5,
                            side: THREE.DoubleSide,
                            depthWrite: false
                        });
                        const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
                        shadowMesh.rotation.x = -Math.PI / 2;
                        groundGroup.add(shadowMesh);

                        const ringGeo = new THREE.RingGeometry(16, 20, 36);
                        const ringMat = new THREE.MeshBasicMaterial({
                            color: 0x06b6d4,
                            transparent: true,
                            opacity: 0.75,
                            side: THREE.DoubleSide,
                            depthWrite: false
                        });
                        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
                        ringMesh.rotation.x = -Math.PI / 2;
                        groundGroup.add(ringMesh);

                        const radarGeo = new THREE.RingGeometry(22, 25, 36);
                        const radarMat = new THREE.MeshBasicMaterial({
                            color: 0x38bdf8,
                            transparent: true,
                            opacity: 0.35,
                            side: THREE.DoubleSide,
                            depthWrite: false
                        });
                        const radarMesh = new THREE.Mesh(radarGeo, radarMat);
                        radarMesh.rotation.x = -Math.PI / 2;
                        groundGroup.add(radarMesh);

                        groundGroup.visible = false;
                        group.add(groundGroup);
                        newEntry.groundRing = groundGroup;
                    }

                    entry = newEntry;
                    dinoModels.current.set(d.id, entry);

                    loadDinoModel(sub).then(({ scene: modelScene, animations }) => {
                        const clone = cloneModel(modelScene);
                        let bestHeadBone: THREE.Object3D | null = null;
                        let bestHeadScore = 0;
                        let bestNeckBone: THREE.Object3D | null = null;
                        let bestNeckScore = 0;
                        let bestTailBone: THREE.Object3D | null = null;
                        let bestTailScore = 0;

                        clone.traverse((child: any) => {
                            if (child.isMesh) {
                                child.frustumCulled = false;
                                child.visible = true;
                                if (child.material) {
                                    child.material.side = THREE.DoubleSide;
                                    child.material.transparent = false;
                                    child.material.opacity = 1.0;
                                    child.material.needsUpdate = true;
                                }
                            }
                            const rawName = String(child.name || '').trim();
                            if (rawName) {
                                const lower = rawName.toLowerCase();
                                const isBoneBonus = child.isBone ? 12 : 0;
                                let hScore = 0;
                                if (/\bhead\b|head[_0-9]|rig.*head|def.*head|bip.*head/i.test(lower) || lower.includes('head')) hScore = 44 + isBoneBonus;
                                else if (/skull|cranium|head_end|head_tip|headtop/i.test(lower)) hScore = 36 + isBoneBonus;
                                else if (/horn|jaw|snout|beak|mouth|fang|teeth/i.test(lower)) hScore = 30 + isBoneBonus;
                                else if (/neck/i.test(lower)) hScore = 24 + isBoneBonus;
                                if (hScore > bestHeadScore) {
                                    bestHeadScore = hScore;
                                    bestHeadBone = child;
                                }

                                let nScore = 0;
                                if (/neck[_.\s-]*[234]/i.test(lower)) nScore = 42 + isBoneBonus;
                                else if (/\bneck\b|neck[_0-9]|rig.*neck|def.*neck|cervical/i.test(lower) || lower.includes('neck')) nScore = 38 + isBoneBonus;
                                if (nScore > bestNeckScore) {
                                    bestNeckScore = nScore;
                                    bestNeckBone = child;
                                }

                                let tScore = 0;
                                if (/club|thagomizer|spike|tail_end|tail_tip|tailend|tailtip/i.test(lower)) tScore = 45 + isBoneBonus;
                                else if (/tail[_.\s-]*[456789]/i.test(lower)) tScore = 38 + isBoneBonus;
                                else if (/tail[_.\s-]*[23]/i.test(lower)) tScore = 32 + isBoneBonus;
                                else if (/\btail\b|tail[_0-9]|rig.*tail|def.*tail/i.test(lower) || lower.includes('tail')) tScore = 25 + isBoneBonus;
                                if (tScore > bestTailScore) {
                                    bestTailScore = tScore;
                                    bestTailBone = child;
                                }
                            }
                        });

                        if (!bestHeadBone && bestNeckBone) {
                            bestHeadBone = bestNeckBone;
                        }
                        if (bestNeckBone === bestHeadBone && bestHeadBone && (bestHeadBone as THREE.Object3D).parent && ((bestHeadBone as THREE.Object3D).parent as any).isBone) {
                            bestNeckBone = (bestHeadBone as THREE.Object3D).parent;
                        }

                        // Inspect GLB rig hierarchy via skeletalClientRig (supports Blender, Rigify, Mixamo, Meshy, Tripo)
                        const rigMap = mapDinoSkeletonHierarchy(clone);
                        newEntry.boneRig = rigMap;
                        if (!bestHeadBone && rigMap.headBone) bestHeadBone = rigMap.headBone;
                        if (!bestNeckBone && rigMap.neckBones.length > 0) bestNeckBone = rigMap.neckBones[0];
                        if (!bestTailBone && rigMap.tailBones.length > 0) bestTailBone = rigMap.tailBones[rigMap.tailBones.length - 1];

                        newEntry.headBone = bestHeadBone;
                        newEntry.neckBone = bestNeckBone && bestNeckBone !== bestHeadBone ? bestNeckBone : null;
                        newEntry.tailBone = bestTailBone;
                        newEntry.headBoneName = bestHeadBone ? (bestHeadBone as THREE.Object3D).name : 'Head';
                        newEntry.tailBoneName = bestTailBone ? (bestTailBone as THREE.Object3D).name : 'Tail';
                        if (bestHeadBone) {
                            newEntry.headBoneRestQuat = (bestHeadBone as THREE.Object3D).quaternion.clone();
                        }

                        const box = new THREE.Box3().setFromObject(clone);
                        const sizeVec = box.getSize(new THREE.Vector3());
                        const baseLen = Math.max(sizeVec.x, sizeVec.y, sizeVec.z) || 1;
                        const center = box.getCenter(new THREE.Vector3());

                        clone.position.set(-center.x, -box.min.y, -center.z);

                        const scaleWrapper = new THREE.Group();
                        scaleWrapper.add(clone);
                        scaleWrapper.userData.baseLen = baseLen;
                        scaleWrapper.visible = !newEntry.wasEggStage;
                        yawGroup.add(scaleWrapper);
                        newEntry.scaleWrapper = scaleWrapper;

                        if (animations && animations.length > 0) {
                            const animCtrl = new DinoAnimationController(clone, animations);
                            newEntry.animController = animCtrl;
                            newEntry.mixer = animCtrl.mixer;
                            newEntry.group.userData.animations = animations;
                        }
                    }).catch(err => {
                        sysLogger.log('ERROR', `[ThreeMapOverlay] Failed to load dinosaur model: ${sub}`, err);
                    });
                } else if (entry.group.parent !== scene) {
                    scene.add(entry.group);
                }

                // Distance culling in 3D world space for non-focused characters far outside doubled view cone range
                const tileDistToFocus = Math.hypot(d.x - camCenterTile.x, d.y - camCenterTile.y);
                if (d.id !== state.focusedId && tileDistToFocus > 64) {
                    entry.group.visible = false;
                    continue;
                }
                entry.group.visible = true;

                // Smooth 20Hz -> 60Hz+ remote entity interpolation for non-focused dinosaurs
                let renderTileX = d.x;
                let renderTileY = d.y;
                let renderHeading = typeof d.heading === 'number' && !Number.isNaN(d.heading)
                    ? d.heading
                    : d.facing === -1
                      ? Math.PI
                      : 0;
                if (d.id !== state.focusedId) {
                    remoteInterpBuffer.pushSnapshot(
                        d.id,
                        d.x,
                        d.y,
                        renderHeading,
                        d.flightAltitude || 0,
                        d.vx || 0,
                        d.vy || 0,
                        nowPerf
                    );
                    const sampled = remoteInterpBuffer.sample(
                        d.id,
                        d.x,
                        d.y,
                        renderHeading,
                        d.flightAltitude || 0,
                        nowPerf
                    );
                    renderTileX = sampled.x;
                    renderTileY = sampled.y;
                    renderHeading = sampled.heading;
                }

                const { x: worldX, z: worldZ } = tileToWorldXZ(renderTileX, renderTileY);
                const terrainWorldY = getTerrainWorldY(state, renderTileX, renderTileY, false);
                const gridX = Math.floor(renderTileX);
                const gridY = Math.floor(renderTileY);

                const isFlyer = sub === 'Pterodactylus';
                const isSwimmer = sub === 'Plesiosaurus';
                let altitudeOffset = 0;
                let isAirborne = false;
                let isFloatingInWater = false;

                if (isFlyer) {
                    const isGrounded = (d.groundedTimer && d.groundedTimer > 0) || d.dead || d.state === 'dead';
                    const onRockStructure = Boolean(d.homeNest && Math.hypot(d.x - (d.homeNest.x + 0.5), d.y - (d.homeNest.y + 0.5)) < 2.2);
                    const perchHeight = onRockStructure ? 18 : 2;

                    let targetAlt = 38;
                    if (isGrounded) {
                        targetAlt = perchHeight;
                        isAirborne = false;
                    } else if (d.state === 'idle' || d.state === 'sleeping') {
                        targetAlt = perchHeight;
                        isAirborne = false;
                    } else if (d.state === 'attacking') {
                        targetAlt = 6;
                        isAirborne = true;
                    } else if (d.homeNest && Math.hypot(d.x - d.homeNest.x, d.y - d.homeNest.y) < 1.6 && (d.hunger || 50) >= 45 && (d.thirst || 80) >= 45) {
                        targetAlt = perchHeight;
                        isAirborne = false;
                    } else {
                        const bob = Math.sin(nowMs * 0.006 + (d.x * 3)) * 3.0;
                        targetAlt = 38 + bob;
                        isAirborne = true;
                    }

                    if (d.flightAltitude === undefined) {
                        d.flightAltitude = targetAlt;
                    } else {
                        const rate = targetAlt < d.flightAltitude ? 0.18 : 0.035;
                        d.flightAltitude += (targetAlt - d.flightAltitude) * rate;
                    }
                    altitudeOffset = d.flightAltitude * 0.42;
                    if (d.flightAltitude > 12) isAirborne = true;

                    // If grounded Pterodactyl is on deep water, float it on the water surface instead of sinking
                    if (!isAirborne && terrainWorldY < WATER_SURFACE_WORLD_Y - 0.25) {
                        const waterSurfaceOffset = WATER_SURFACE_WORLD_Y - terrainWorldY;
                        const waveBob = Math.sin(nowMs * 0.0035 + d.x * 2) * 0.35;
                        altitudeOffset = Math.max(altitudeOffset, waterSurfaceOffset - 1.8 + waveBob);
                        isFloatingInWater = true;
                    }

                    if (entry.groundRing) {
                        if (isAirborne && altitudeOffset > 1.5 && !d.dead && d.state !== 'dead') {
                            entry.groundRing.visible = true;
                            entry.groundRing.position.set(0, -altitudeOffset + 0.25, 0);
                            const baseScale = (d.size || 1.0) * (worldTw / 40);
                            const altRatio = Math.max(0.4, Math.min(2.0, d.flightAltitude / 28));
                            const pulse = 1.0 + Math.sin(nowMs * 0.005 + d.x) * 0.06;
                            const s = baseScale * (1.1 + altRatio * 0.3) * pulse;
                            entry.groundRing.scale.set(s, s, s);
                        } else {
                            entry.groundRing.visible = false;
                        }
                    }
                } else {
                    const tileType = state.grid[gridX]?.[gridY]?.type || '';
                    const waterSurfaceOffset = WATER_SURFACE_WORLD_Y - terrainWorldY;
                    const isWater = tileType === 'WATER' || waterSurfaceOffset > 0.35;
                    const dSize = Math.max(0.45, Math.min(1.65, d.size || 0.85));

                    if (isWater && !d.isEggStage) {
                        const moveSpd = Math.hypot(d.vx || 0, d.vy || 0);
                        const waveBob = Math.sin(nowMs * (moveSpd > 0.003 ? 0.0055 : 0.003) + d.x * 2.2 + d.y) * 0.48;
                        if (isSwimmer) {
                            const dive = d.diveDepth !== undefined ? Math.max(0, Math.min(1, d.diveDepth)) : 0.05;
                            altitudeOffset = Math.max(0, waterSurfaceOffset - 2.0 - dive * 6.5 + waveBob);
                            isFloatingInWater = dive < 0.45;
                        } else {
                            // Surface buoyancy: lower legs/belly submerge by draft while upper torso, back, sail, neck, and head float at the water surface!
                            const submergedDraft = (sub === 'Spinosaurus' ? 3.8 : 4.5) * dSize;
                            if (waterSurfaceOffset > submergedDraft * 0.45) {
                                altitudeOffset = Math.max(0, waterSurfaceOffset - submergedDraft + waveBob);
                                isFloatingInWater = true;
                            }
                        }

                        if (entry.waterRing) {
                            if (isFloatingInWater) {
                                entry.waterRing.visible = true;
                                entry.waterRing.position.set(0, waterSurfaceOffset - altitudeOffset + 0.16, 0);
                                const baseScale = dSize * (worldTw / 34) * (moveSpd > 0.003 ? 1.18 : 0.95);
                                const pulse = 1.0 + Math.sin(nowMs * (moveSpd > 0.003 ? 0.008 : 0.0045) + d.x) * 0.10;
                                entry.waterRing.scale.set(baseScale * pulse, baseScale * pulse, baseScale * pulse);
                            } else {
                                entry.waterRing.visible = false;
                            }
                        }
                    } else {
                        if (entry.waterRing) entry.waterRing.visible = false;
                    }
                }

                // Set true 3D world position (floating at the top of water when swimming)
                entry.group.position.set(worldX, terrainWorldY + altitudeOffset, worldZ);

                // In 3D world space (+X = East heading 0, +Z = South heading +pi/2), models face local +Z so rotation.y = -heading + pi/2
                const headingAngle = renderHeading;
                const headingRad = -headingAngle + Math.PI / 2;
                const grappleShakeYaw = d.grappleShakeTimer && d.grappleShakeTimer > 0 ? (d.headYaw || 0) * 0.45 : 0;
                const moveSpeedNow = Math.hypot(d.vx || 0, d.vy || 0);
                const swimBodyYawSway =
                    isFloatingInWater && !d.dead
                        ? Math.sin(nowMs * (moveSpeedNow > 0.003 ? 0.010 : 0.004) + d.x * 1.7) *
                          (moveSpeedNow > 0.003 ? (sub === 'Spinosaurus' || isSwimmer ? 0.085 : 0.055) : 0.018)
                        : 0;
                entry.yawGroup.rotation.y = headingRad + grappleShakeYaw + swimBodyYawSway;

                // Subspecies 3D flight, surface swimming, & 4-point terrain slope IK alignment
                if (isFlyer) {
                    if (isAirborne) {
                        entry.yawGroup.rotation.x = 0.22;
                        const turnRate = d.angularVelocity || 0;
                        entry.yawGroup.rotation.z = Math.max(-0.45, Math.min(0.45, -turnRate * 0.55));
                    } else {
                        entry.yawGroup.rotation.x = isFloatingInWater ? -0.06 : -0.18;
                        entry.yawGroup.rotation.z = moveSpeedNow > 0.002 ? Math.sin(nowMs * 0.01) * 0.1 : 0;
                    }
                } else if (isSwimmer || isFloatingInWater) {
                    const dive = isSwimmer && d.diveDepth !== undefined ? d.diveDepth : 0.05;
                    const surfacePitch = isSwimmer ? (dive > 0.4 ? 0.16 : -0.05) : -0.07;
                    entry.yawGroup.rotation.x = Math.sin(nowMs * 0.0042 + d.x) * 0.045 + surfacePitch;
                    const turnRate = d.angularVelocity || 0;
                    const swimRoll = Math.sin(nowMs * (moveSpeedNow > 0.003 ? 0.009 : 0.004) + d.y) * (moveSpeedNow > 0.003 ? 0.045 : 0.02);
                    entry.yawGroup.rotation.z = Math.max(-0.25, Math.min(0.25, -turnRate * 0.35 + swimRoll));
                } else {
                    const slopeIk = computeTerrainSlopePitchRoll(
                        state,
                        renderTileX,
                        renderTileY,
                        headingAngle,
                        Math.max(0.45, (d.size || 1.0) * 0.55)
                    );
                    const lowerCogPitch = (d.isLowerCoG || d.isCrouchWalking) ? 0.16 : 0;
                    const limpBob =
                        d.anatomicalDamage?.limbFractured && moveSpeedNow > 0.003
                            ? Math.sin(nowMs * 0.014 + d.x) * 0.15
                            : 0;
                    const weightPivotBank = d.rollAngle || 0;
                    entry.yawGroup.rotation.x = THREE.MathUtils.damp(
                        entry.yawGroup.rotation.x,
                        slopeIk.pitchRad + lowerCogPitch + Math.abs(limpBob) * 0.5,
                        9.0,
                        delta
                    );
                    entry.yawGroup.rotation.z = THREE.MathUtils.damp(
                        entry.yawGroup.rotation.z,
                        slopeIk.rollRad - weightPivotBank + limpBob,
                        9.0,
                        delta
                    );
                }

                // Combat Impact VFX, Hit-Stop & Camera Shake + Footstep/Water-Wake GPU Particles + Roar Shockwaves
                const vfxDensity = activeSettings.particleDensity === 'high' ? 1.0 : 0.45;
                const hitFb = (d as any).lastHitFeedback;
                if (hitFb && typeof hitFb.atMs === 'number' && hitFb.atMs !== entry.lastProcessedHitMs && nowMs - hitFb.atMs < 900) {
                    entry.lastProcessedHitMs = hitFb.atMs;
                    const ip = hitFb.impactPoint3D;
                    const ixz = ip ? tileToWorldXZ(ip.x, ip.z) : { x: worldX, z: worldZ };
                    const iy = terrainWorldY + altitudeOffset + Math.max(1.2, (ip?.y || 1.0) * 3.8);
                    if (hitFb.defenderId === d.id) {
                        vfxEngine.emitCombatImpact(ixz.x, iy, ixz.z, Boolean(hitFb.isCrit), hitFb.skeletalZone || 'torso', vfxDensity);
                        audioSystem.playSpatialSound(
                            hitFb.isCrit ? 'hit_heavy' : 'hit_soft',
                            ixz.x,
                            iy,
                            ixz.z,
                            { volScale: hitFb.isCrit ? 1.0 : 0.78, subspecies: d.subspecies, sizeScale: d.size || 1.0 }
                        );
                    }
                    if (focusedDino && (hitFb.attackerId === focusedDino.id || hitFb.defenderId === focusedDino.id)) {
                        vfxEngine.triggerCombatJuice(
                            Number(hitFb.cameraShake || 0.3),
                            Number(hitFb.hitStopMs || 40),
                            hitFb.defenderId === focusedDino.id
                        );
                    }
                }
                if (!d.isEggStage && !d.dead && moveSpeedNow > 0.012 && tileDistToFocus < 28) {
                    const stepCadenceMs = Math.max(190, Math.min(540, 390 / Math.max(0.4, moveSpeedNow * 14)));
                    if (!entry.lastFootstepVfxMs || nowMs - entry.lastFootstepVfxMs >= stepCadenceMs) {
                        entry.lastFootstepVfxMs = nowMs;
                        const tileT = state.grid[gridX]?.[gridY]?.type || 'NORMAL';
                        const surface: 'dirt' | 'mud' | 'water' | 'rock' =
                            isFloatingInWater || tileT === 'WATER'
                                ? 'water'
                                : tileT === 'PUDDLE' || (d.mudCoatTimer || 0) > 0
                                  ? 'mud'
                                  : tileT === 'ROCK'
                                    ? 'rock'
                                    : 'dirt';
                        vfxEngine.emitFootstep(
                            worldX,
                            isFloatingInWater ? WATER_SURFACE_WORLD_Y : terrainWorldY,
                            worldZ,
                            surface,
                            d.size || 1.0,
                            vfxDensity
                        );
                    }
                }
                if (d.state === 'roaring' && (!entry.lastRoarVfxMs || nowMs - entry.lastRoarVfxMs > 1800)) {
                    entry.lastRoarVfxMs = nowMs;
                    vfxEngine.spawnShockwaveRing(
                        worldX,
                        terrainWorldY + altitudeOffset + 1.2,
                        worldZ,
                        Math.max(4.5, (d.size || 1.0) * 7.5),
                        d.species === 'carnivore' ? 0xf97316 : 0x38bdf8,
                        0.68
                    );
                    if (tileDistToFocus < 42) {
                        audioSystem.playSpatialSound(
                            (d.size || 1) >= 1.2 ? 'roar_heavy' : 'roar',
                            worldX,
                            terrainWorldY + altitudeOffset + 2.5,
                            worldZ,
                            { volScale: 0.85, subspecies: d.subspecies, sizeScale: d.size || 1.0 }
                        );
                    }
                }

                // Per-frame scene-level skeletal hitbox debug overlay is synced after the dino loop

                // World-space model scale with smooth damping so ontogenetic & Ancient One Spirit Power growth never snaps or springs back
                const targetWorldSize = (d.size || 0.55) * worldTw * 1.28;
                if (entry.scaleWrapper && entry.scaleWrapper.userData.baseLen) {
                    const targetScaleFactor = targetWorldSize / entry.scaleWrapper.userData.baseLen;
                    const prevScaleFactor =
                        typeof entry.scaleWrapper.userData.smoothedScaleFactor === 'number'
                            ? entry.scaleWrapper.userData.smoothedScaleFactor
                            : targetScaleFactor;
                    const scaleFactor = THREE.MathUtils.damp(prevScaleFactor, targetScaleFactor, 7.5, delta);
                    entry.scaleWrapper.userData.smoothedScaleFactor = scaleFactor;
                    const crouchSquashY = (d.isLowerCoG || d.isCrouchWalking) ? 0.84 : 1.0;
                    entry.scaleWrapper.scale.set(scaleFactor, scaleFactor * crouchSquashY, scaleFactor);
                }

                // 3D Egg Stage & Hatching Shell Break Transition (smooth, gentle rocking)
                if (d.isEggStage) {
                    entry.wasEggStage = true;
                    if (entry.scaleWrapper) entry.scaleWrapper.visible = false;
                    if (entry.eggGroup) {
                        entry.eggGroup.visible = true;
                        // Proportionally smaller than a hatchling (0.28 * 1.28 = 0.358 worldTw long, ~0.16 worldTw tall)
                        const eggScale = (worldTw / 120) * 0.44;
                        entry.eggGroup.scale.set(eggScale, eggScale, eggScale);
                        const { eggCoreGroup, shardGroup } = entry.eggGroup.userData || {};
                        if (eggCoreGroup) {
                            eggCoreGroup.visible = true;
                            const maxT = Math.max(1, d.eggMaxTicks || 2400);
                            const remT = Math.max(0, d.eggIncubationTicks ?? 1800);
                            const incubProg = Math.max(0, Math.min(1, 1 - remT / maxT));
                            const wriggleAmp = 0.025 + incubProg * 0.055;
                            const wriggleFreq = 0.0024 + incubProg * 0.0028;
                            eggCoreGroup.rotation.z = Math.sin(nowMs * wriggleFreq + d.x) * wriggleAmp;
                            eggCoreGroup.rotation.x = Math.cos(nowMs * (wriggleFreq * 0.75) + d.y) * (wriggleAmp * 0.55);
                        }
                        if (shardGroup) shardGroup.visible = false;
                    }
                } else {
                    if (entry.wasEggStage) {
                        entry.wasEggStage = false;
                        entry.hatchBurstUntilMs = nowMs + 1400;
                    }
                    if (entry.scaleWrapper) entry.scaleWrapper.visible = true;
                    if (entry.eggGroup) {
                        if (entry.hatchBurstUntilMs && nowMs < entry.hatchBurstUntilMs) {
                            entry.eggGroup.visible = true;
                            const burstProg = 1 - (entry.hatchBurstUntilMs - nowMs) / 1400;
                            const { eggCoreGroup, shardGroup } = entry.eggGroup.userData || {};
                            if (eggCoreGroup) eggCoreGroup.visible = false;
                            if (shardGroup) {
                                shardGroup.visible = true;
                                shardGroup.children.forEach((shard: any) => {
                                    const dist = 6 + burstProg * 36;
                                    const arcY = Math.max(2, 14 + Math.sin(burstProg * Math.PI) * 20 - burstProg * 12);
                                    shard.position.set(
                                        (shard.userData.dirX || 0) * dist,
                                        arcY,
                                        (shard.userData.dirZ || 0) * dist
                                    );
                                    shard.rotation.x += shard.userData.rotSpeedX || 0.15;
                                    shard.rotation.z += shard.userData.rotSpeedZ || 0.18;
                                    const shrink = Math.max(0.1, 1 - burstProg * 0.75);
                                    shard.scale.set(shrink, shrink, shrink);
                                });
                            }
                        } else {
                            entry.eggGroup.visible = false;
                        }
                    }
                }

                // 3D Ancient One Aura (Subtle translucent glow so the dinosaur remains clearly visible)
                if (d.tier === 'ancient' && !d.dead && d.health > 0) {
                    if (!entry.ancientAuraGroup) {
                        const auraRoot = new THREE.Group();
                        const baseRingGeo = new THREE.RingGeometry(15, 22, 32);
                        const baseRingMat = new THREE.MeshBasicMaterial({
                            color: 0xffffff,
                            transparent: true,
                            opacity: 0.18,
                            side: THREE.DoubleSide,
                            depthWrite: false,
                        });
                        const baseRing = new THREE.Mesh(baseRingGeo, baseRingMat);
                        baseRing.rotation.x = Math.PI / 2;
                        baseRing.position.y = 2;
                        auraRoot.add(baseRing);

                        const shellGeo = new THREE.SphereGeometry(19, 16, 14);
                        shellGeo.scale(0.92, 1.25, 0.92);
                        const shellMat = new THREE.MeshBasicMaterial({
                            color: 0xffffff,
                            transparent: true,
                            opacity: 0.06,
                            side: THREE.DoubleSide,
                            depthWrite: false,
                        });
                        const shellMesh = new THREE.Mesh(shellGeo, shellMat);
                        shellMesh.position.y = 20;
                        auraRoot.add(shellMesh);

                        const flamesGroup = new THREE.Group();
                        const flameGeo = new THREE.ConeGeometry(4.8, 24, 7);
                        for (let fIdx = 0; fIdx < 8; fIdx++) {
                            const fMat = new THREE.MeshBasicMaterial({
                                color: 0xffffff,
                                transparent: true,
                                opacity: 0.22,
                                side: THREE.DoubleSide,
                                depthWrite: false,
                            });
                            const fMesh = new THREE.Mesh(flameGeo, fMat);
                            const angle = (fIdx / 8) * Math.PI * 2;
                            fMesh.userData = { angle, phase: fIdx * 0.85 };
                            flamesGroup.add(fMesh);
                        }
                        auraRoot.add(flamesGroup);
                        auraRoot.userData = { baseRing, shellMesh, flamesGroup };
                        entry.yawGroup.add(auraRoot);
                        entry.ancientAuraGroup = auraRoot;
                    }

                    entry.ancientAuraGroup.visible = true;
                    const isHoldPowerActive = Boolean(
                        d.isChargingHeavyAttack ||
                        (d.isPlayerRunning && (d.runMomentum || 0) > 0.15) ||
                        d.isChargingRoar ||
                        d.grabTargetId ||
                        (d.state === 'running' && (d.runMomentum || 0) > 0.35)
                    );
                    const hueNorm = (((d.packHue ?? 45) % 360) + 360) % 360 / 360;
                    tempAuraColor.setHSL(hueNorm, 0.92, isHoldPowerActive ? 0.56 : 0.5);
                    tempCoreFireColor.setHSL((hueNorm + 0.04) % 1.0, 0.95, 0.64);
                    const auraScale = Math.max(0.26, (targetWorldSize / 64) * (isHoldPowerActive ? 1.12 : 0.95));
                    entry.ancientAuraGroup.scale.set(auraScale, auraScale, auraScale);

                    const { baseRing, shellMesh, flamesGroup } = entry.ancientAuraGroup.userData || {};
                    if (baseRing && baseRing.material) {
                        baseRing.material.color.copy(tempAuraColor);
                        baseRing.material.opacity = isHoldPowerActive
                            ? 0.26 + Math.sin(nowMs * 0.025) * 0.06
                            : 0.14 + Math.sin(nowMs * 0.006) * 0.04;
                        baseRing.rotation.z = nowMs * (isHoldPowerActive ? 0.008 : 0.002);
                    }
                    if (shellMesh && shellMesh.material) {
                        shellMesh.material.color.copy(isHoldPowerActive ? tempCoreFireColor : tempAuraColor);
                        shellMesh.material.opacity = isHoldPowerActive
                            ? 0.10 + Math.sin(nowMs * 0.02) * 0.03
                            : 0.045 + Math.sin(nowMs * 0.005) * 0.015;
                    }
                    if (flamesGroup) {
                        flamesGroup.children.forEach((fMesh: any, idx: number) => {
                            const angle = fMesh.userData.angle || 0;
                            const phase = fMesh.userData.phase || 0;
                            const speed = isHoldPowerActive ? 0.016 : 0.0045;
                            const cycle = ((nowMs * speed + phase) % (Math.PI * 2)) / (Math.PI * 2);
                            const r = isHoldPowerActive ? 14.5 + Math.sin(nowMs * 0.015 + idx) * 2.5 : 13.5;
                            const liftY = isHoldPowerActive ? 10 + cycle * 24 : 8 + cycle * 10;
                            fMesh.position.set(Math.cos(angle) * r, liftY, Math.sin(angle) * r);
                            fMesh.rotation.z = Math.sin(nowMs * 0.02 + idx) * (isHoldPowerActive ? 0.22 : 0.1);
                            const sX = isHoldPowerActive ? 0.65 + (1 - cycle) * 0.4 : 0.35 * (1 - cycle * 0.5);
                            const sY = isHoldPowerActive ? 0.8 + Math.sin(cycle * Math.PI) * 0.55 : 0.32;
                            fMesh.scale.set(sX, sY, sX);
                            if (fMesh.material) {
                                fMesh.material.color.copy(idx % 2 === 0 ? tempAuraColor : tempCoreFireColor);
                                fMesh.material.opacity = isHoldPowerActive
                                    ? (1 - cycle * 0.78) * 0.24
                                    : (1 - cycle * 0.85) * 0.09;
                            }
                        });
                    }
                } else if (entry.ancientAuraGroup) {
                    entry.ancientAuraGroup.visible = false;
                }

                // Material emissive & UV highlighting
                const isSelected = d.id === state.focusedId;
                const inDinoFov = Boolean(focusedCone && isPointInVisionCone(d.x, d.y, focusedCone));

                if (entry.scaleWrapper) {
                    const matStateKey = `${isSelected ? 1 : 0}_${inDinoFov ? 1 : 0}_${uvActive ? 1 : 0}_${isNight ? 1 : 0}_${isDusk ? 1 : 0}_${d.species}`;
                    if (entry.scaleWrapper.userData.lastMatStateKey !== matStateKey) {
                        entry.scaleWrapper.userData.lastMatStateKey = matStateKey;
                        entry.scaleWrapper.traverse((child: any) => {
                            if (child.isMesh && child.material) {
                                if (!child.material.emissive) child.material.emissive = new THREE.Color();
                                child.material.transparent = false;
                                child.material.opacity = 1.0;
                                child.material.depthWrite = true;
                                if (isSelected) {
                                    child.material.emissive.setHex(uvActive ? 0x06b6d4 : 0x38bdf8);
                                    child.material.emissiveIntensity = uvActive ? 0.65 : 0.35;
                                } else if (inDinoFov && uvActive) {
                                    child.material.emissive.setHex(d.species === 'carnivore' ? 0xec4899 : 0x22c55e);
                                    child.material.emissiveIntensity = 0.45;
                                } else if (isNight) {
                                    child.material.emissive.setHex(0x334460);
                                    child.material.emissiveIntensity = 0.32;
                                } else if (isDusk) {
                                    child.material.emissive.setHex(0x4a2840);
                                    child.material.emissiveIntensity = 0.22;
                                } else {
                                    child.material.emissive.setHex(0x222222);
                                    child.material.emissiveIntensity = 0.14;
                                }
                            }
                        });
                    }
                }

                // Restore pre-IK head/neck quaternions before mixer.update(delta) so non-keyframed bones never accumulate rotation
                if (entry.headBone && entry.preIkHeadQuat) {
                    entry.headBone.quaternion.copy(entry.preIkHeadQuat);
                }
                if (entry.neckBone && entry.preIkNeckQuat) {
                    entry.neckBone.quaternion.copy(entry.preIkNeckQuat);
                }

                // Skeletal Animation Blend-Tree Controller (smooth crossfades across idle/walk/run/crouch/swim/fly/sleep/attack/roar/eat/dead)
                if (entry.animController) {
                    entry.animController.update(delta, d, {
                        isFlyer,
                        isAirborne,
                        isFloatingInWater,
                        nowMs,
                    });
                } else if (entry.mixer) {
                    entry.mixer.update(delta);
                }

                // =============================================================
                // SYNCHRONIZED DINOSAUR NECK/HEAD-TURN BONE IK & TAIL-WHIP ATTACK ANIMATION
                // Applied right after mixer.update(delta) so skeletal animation + head/tail combat motion blend seamlessly!
                // =============================================================
                const isTailAttacker =
                    sub === 'Stegosaurus' || sub === 'Ankylosaurus' || d.attackBoneType === 'tail';
                const isChargingHeavyNow = Boolean((d as any).isChargingHeavyAttack);
                const heavyChargeAmt = Math.max(0.2, Math.min(1.0, Number((d as any).heavyAttackCharge || 0.25)));
                const activeAttackCone =
                    d.lastAttackCone && nowMs < d.lastAttackCone.expiresAt ? d.lastAttackCone : null;

                if (entry.headBone && !d.dead && d.state !== 'dead' && !d.isEggStage) {
                    if (!entry.preIkHeadQuat) entry.preIkHeadQuat = new THREE.Quaternion();
                    entry.preIkHeadQuat.copy(entry.headBone.quaternion);
                    if (entry.neckBone) {
                        if (!entry.preIkNeckQuat) entry.preIkNeckQuat = new THREE.Quaternion();
                        entry.preIkNeckQuat.copy(entry.neckBone.quaternion);
                    }

                    const gazeDeltaYaw =
                        typeof d.gazeHeading === 'number' && !Number.isNaN(d.gazeHeading)
                            ? wrapAngleRad(d.gazeHeading - headingAngle)
                            : 0;
                    const activeLookOffset = isSelected
                        ? (Math.abs(lookYawOffset) > 0.008 ? lookYawOffset : gazeDeltaYaw)
                        : (Math.abs(gazeDeltaYaw) > 0.008 ? gazeDeltaYaw : (d.headYaw || 0));

                    const targetHeadYaw = isSelected
                        ? Math.max(-1.15, Math.min(1.15, -activeLookOffset * 0.82))
                        : Math.max(-0.85, Math.min(0.85, -activeLookOffset * 0.72));
                    let targetHeadPitch = isSelected
                        ? Math.max(-0.35, Math.min(0.35, (0.42 - lookPitch) * 0.45))
                        : 0;

                    // Head-attack windup & strike thrust (e.g., Triceratops horn charge, T-Rex bite, Pachy headbutt)
                    if (!isTailAttacker) {
                        if (isChargingHeavyNow) {
                            targetHeadPitch += 0.36 * heavyChargeAmt + Math.sin(nowMs * 0.025) * 0.05;
                        } else if (activeAttackCone && activeAttackCone.boneType !== 'tail') {
                            const totalDur = Math.max(140, activeAttackCone.expiresAt - activeAttackCone.startedAt);
                            const atkProg = Math.max(0, Math.min(1, (nowMs - activeAttackCone.startedAt) / totalDur));
                            targetHeadPitch -= Math.sin(atkProg * Math.PI) * (activeAttackCone.isHeavy ? 0.52 : 0.32);
                        }
                    }

                    entry.currentHeadTurnYaw = THREE.MathUtils.damp(
                        entry.currentHeadTurnYaw || 0,
                        targetHeadYaw,
                        13.5,
                        delta
                    );
                    entry.currentHeadTurnPitch = THREE.MathUtils.damp(
                        entry.currentHeadTurnPitch || 0,
                        targetHeadPitch,
                        10.0,
                        delta
                    );

                    if (Math.abs(entry.currentHeadTurnYaw) > 0.003 || Math.abs(entry.currentHeadTurnPitch) > 0.003) {
                        entry.group.updateMatrixWorld(true);
                        if (entry.neckBone && entry.neckBone !== entry.headBone) {
                            entry.neckBone.rotateOnWorldAxis(worldUpAxis, entry.currentHeadTurnYaw * 0.45);
                            entry.neckBone.updateMatrixWorld(true);
                            entry.headBone.rotateOnWorldAxis(worldUpAxis, entry.currentHeadTurnYaw * 0.65);
                        } else {
                            entry.headBone.rotateOnWorldAxis(worldUpAxis, entry.currentHeadTurnYaw);
                        }
                        if (Math.abs(entry.currentHeadTurnPitch) > 0.003) {
                            tempHeadTurnEuler.set(entry.currentHeadTurnPitch, 0, 0, 'YXZ');
                            tempHeadTurnQuat.setFromEuler(tempHeadTurnEuler);
                            entry.headBone.quaternion.multiply(tempHeadTurnQuat);
                        }
                    }
                }

                // Procedural Tail-Attack Windup & Whipping Sweep Animation (Stegosaurus Thagomizer & Ankylosaurus Tail Club)
                let bodyTailWhipYawOffset = 0;
                if (entry.tailBone && !d.dead && d.state !== 'dead' && !d.isEggStage) {
                    let targetTailYaw = 0;
                    let targetTailPitch = 0;
                    const baseBackAngle = wrapAngleRad(headingAngle + Math.PI);
                    const rawAimAngle =
                        activeAttackCone && activeAttackCone.boneType === 'tail'
                            ? activeAttackCone.angle
                            : typeof d.attackAimAngle === 'number' && Number.isFinite(d.attackAimAngle)
                              ? d.attackAimAngle
                              : baseBackAngle;
                    const aimSideOffset = Math.max(-0.95, Math.min(0.95, wrapAngleRad(rawAimAngle - baseBackAngle)));

                    if (isTailAttacker && isChargingHeavyNow) {
                        // Holding Heavy Tail Charge: cock/coil the tail visibly to the side and raise it with tense oscillation
                        const coilSide = Math.abs(aimSideOffset) > 0.08 ? Math.sign(aimSideOffset) : 1;
                        targetTailYaw =
                            coilSide * (0.58 + heavyChargeAmt * 0.55) +
                            aimSideOffset * 0.35 +
                            Math.sin(nowMs * 0.032) * 0.11;
                        targetTailPitch = -0.26 * heavyChargeAmt;
                        bodyTailWhipYawOffset = coilSide * 0.24 * heavyChargeAmt;
                    } else if (
                        isTailAttacker &&
                        ((activeAttackCone && activeAttackCone.boneType === 'tail') || d.state === 'attacking')
                    ) {
                        // Active Tail Swing: whip the tail across a wide 150° horizontal arc through the attack cone!
                        const totalDur = activeAttackCone
                            ? Math.max(160, activeAttackCone.expiresAt - activeAttackCone.startedAt)
                            : 520;
                        const elapsedAtk = activeAttackCone
                            ? nowMs - activeAttackCone.startedAt
                            : (nowMs % 520);
                        const atkProg = Math.max(0, Math.min(1, elapsedAtk / totalDur));
                        // Fast whip across (-1.25 rad to +1.25 rad) in first 65%, then smooth recovery
                        const whipWave =
                            atkProg <= 0.65
                                ? Math.sin(((atkProg / 0.65) * Math.PI) - Math.PI * 0.5)
                                : Math.cos(((atkProg - 0.65) / 0.35) * Math.PI * 0.5);
                        const swingAmplitude = activeAttackCone?.isHeavy ? 1.28 : 0.98;
                        targetTailYaw = aimSideOffset * 0.45 + whipWave * swingAmplitude;
                        targetTailPitch = -0.24 * Math.sin(atkProg * Math.PI);
                        bodyTailWhipYawOffset = whipWave * (activeAttackCone?.isHeavy ? 0.34 : 0.22);
                    }

                    (entry as any).currentTailYaw = THREE.MathUtils.damp(
                        (entry as any).currentTailYaw || 0,
                        targetTailYaw,
                        18.0,
                        delta
                    );
                    (entry as any).currentTailPitch = THREE.MathUtils.damp(
                        (entry as any).currentTailPitch || 0,
                        targetTailPitch,
                        15.0,
                        delta
                    );

                    const curTailYaw = (entry as any).currentTailYaw || 0;
                    const curTailPitch = (entry as any).currentTailPitch || 0;
                    if (Math.abs(curTailYaw) > 0.004 || Math.abs(curTailPitch) > 0.004) {
                        tempHeadTurnEuler.set(curTailPitch, curTailYaw, 0, 'YXZ');
                        tempHeadTurnQuat.setFromEuler(tempHeadTurnEuler);
                        entry.tailBone.quaternion.multiply(tempHeadTurnQuat);
                    }
                    if (entry.scaleWrapper && Math.abs(bodyTailWhipYawOffset) > 0.004) {
                        entry.scaleWrapper.rotation.y += bodyTailWhipYawOffset;
                    }
                }

                // Synchronize 3D Skeleton Head & Tail Bone World Coordinates back to simulation Dino state
                const dSize = Math.max(0.45, Math.min(1.6, d.size || 0.85));
                let headReachTiles = 0.36 * dSize;
                let tailReachTiles = 0.42 * dSize;
                let hasExactHeadWorld = false;
                let exactHeadX = 0;
                let exactHeadY = 0;
                let exactHeadZ = 0;

                if (entry.scaleWrapper && (entry.headBone || entry.tailBone)) {
                    entry.group.updateMatrixWorld(true);
                    entry.group.getWorldPosition(tempRootWorld);

                    if (entry.headBone) {
                        entry.headBone.getWorldPosition(tempBoneWorld);
                        exactHeadX = tempBoneWorld.x;
                        exactHeadY = tempBoneWorld.y;
                        exactHeadZ = tempBoneWorld.z;
                        hasExactHeadWorld = true;
                        const worldDist = Math.hypot(tempBoneWorld.x - tempRootWorld.x, tempBoneWorld.z - tempRootWorld.z);
                        if (Number.isFinite(worldDist) && worldDist > 0.5) {
                            headReachTiles = Math.max(0.22, Math.min(0.65, worldDist / TILE_WORLD_SIZE));
                        }
                    }
                    if (entry.tailBone) {
                        entry.tailBone.getWorldPosition(tempBoneWorld);
                        const worldDist = Math.hypot(tempBoneWorld.x - tempRootWorld.x, tempBoneWorld.z - tempRootWorld.z);
                        if (Number.isFinite(worldDist) && worldDist > 0.5) {
                            tailReachTiles = Math.max(0.24, Math.min(0.7, worldDist / TILE_WORLD_SIZE));
                        }
                    }
                }

                d.headBoneName = entry.headBoneName || d.headBoneName || 'Head';
                d.tailBoneName = entry.tailBoneName || d.tailBoneName || 'Tail';
                const effectiveHeadHeading = isSelected ? wrapAngleRad(headingAngle + lookYawOffset * 0.55) : headingAngle;
                d.headBoneWorld = {
                    x: d.x + Math.cos(effectiveHeadHeading) * headReachTiles,
                    y: d.y + Math.sin(effectiveHeadHeading) * headReachTiles,
                };
                d.tailBoneWorld = {
                    x: d.x - Math.cos(headingAngle) * tailReachTiles,
                    y: d.y - Math.sin(headingAngle) * tailReachTiles,
                };
                d.attackBoneType = sub === 'Stegosaurus' || sub === 'Ankylosaurus' ? 'tail' : 'head';

                // 3D Carried Food Source Held Directly in Front of the Dinosaur's Head/Jaws
                if (d.carriedCorpse && (d.carriedCorpse.calories ?? 0) > 0 && !d.dead && d.health > 0 && !d.isEggStage) {
                    if (!entry.carriedFoodGroup) {
                        const foodRoot = new THREE.Group();

                        // 1. Meat Carcass Chunk (Red meat haunch + white bone core, or 3D Animal GLB when carrying a caught wild animal)
                        const meatGroup = new THREE.Group();
                        const meatGeo = new THREE.DodecahedronGeometry(3.4, 1);
                        meatGeo.scale(1.35, 0.82, 0.92);
                        const meatMat = new THREE.MeshStandardMaterial({
                            color: 0xdc2626,
                            roughness: 0.55,
                            metalness: 0.05,
                            emissive: 0x450a0a,
                            emissiveIntensity: 0.22,
                        });
                        const meatMesh = new THREE.Mesh(meatGeo, meatMat);
                        meatGroup.add(meatMesh);

                        const boneGeo = new THREE.CylinderGeometry(0.75, 0.85, 8.8, 8);
                        boneGeo.rotateZ(Math.PI / 2);
                        const boneMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
                        const boneMesh = new THREE.Mesh(boneGeo, boneMat);
                        meatGroup.add(boneMesh);
                        foodRoot.add(meatGroup);

                        // 1b. Wild Animal 3D GLB Mesh (Chicken, Duck, Pig, Sheep, Cow)
                        const animalGlbGroup = new THREE.Group();
                        const animalGlbMat = new THREE.MeshStandardMaterial({
                            vertexColors: true,
                            roughness: 0.82,
                            metalness: 0.05,
                            flatShading: true,
                        });
                        const animalGlbMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), animalGlbMat);
                        animalGlbGroup.add(animalGlbMesh);
                        animalGlbGroup.visible = false;
                        foodRoot.add(animalGlbGroup);

                        // 2. Fish Mesh (Silvery-blue fish body + tail fin)
                        const fishGroup = new THREE.Group();
                        const fishBodyGeo = new THREE.SphereGeometry(2.8, 12, 10);
                        fishBodyGeo.scale(1.65, 0.72, 0.55);
                        const fishMat = new THREE.MeshStandardMaterial({
                            color: 0x38bdf8,
                            roughness: 0.32,
                            metalness: 0.25,
                            emissive: 0x0369a1,
                            emissiveIntensity: 0.18,
                        });
                        const fishBody = new THREE.Mesh(fishBodyGeo, fishMat);
                        fishGroup.add(fishBody);

                        const tailFinGeo = new THREE.ConeGeometry(2.0, 2.8, 4);
                        tailFinGeo.rotateZ(-Math.PI / 2);
                        tailFinGeo.scale(1.0, 0.85, 0.35);
                        const tailFin = new THREE.Mesh(tailFinGeo, fishMat);
                        tailFin.position.x = -4.6;
                        fishGroup.add(tailFin);
                        foodRoot.add(fishGroup);

                        // 3. Herbivore 3D Flora GLB Model (Uses actual 3D GLB geometry for berry_bush, fern, melon_patch, flower, etc.)
                        const vegGroup = new THREE.Group();
                        const vegGlbMat = new THREE.MeshStandardMaterial({
                            vertexColors: true,
                            roughness: 0.82,
                            metalness: 0.05,
                            flatShading: true,
                        });
                        const initialVegEntry = getOrLoadMergedEnvGlbGeometry('PLANT_10_SmallBush', 'berry_bush');
                        const vegGlbMesh = new THREE.Mesh(initialVegEntry.geometry, vegGlbMat);
                        const initVegScale = 6.5 / Math.max(0.25, initialVegEntry.intrinsicHeight || 1.5);
                        vegGlbMesh.scale.setScalar(initVegScale);
                        vegGroup.add(vegGlbMesh);
                        foodRoot.add(vegGroup);

                        foodRoot.userData = {
                            meatGroup,
                            animalGlbGroup,
                            animalGlbMesh,
                            fishGroup,
                            vegGroup,
                            vegGlbMesh,
                            loadedVegModelName: 'PLANT_10_SmallBush',
                            loadedAnimalModelName: '',
                        };
                        entry.group.add(foodRoot);
                        entry.carriedFoodGroup = foodRoot;
                    }

                    entry.carriedFoodGroup.visible = true;
                    const foodCat =
                        d.carriedCorpse.foodCategory ||
                        (d.species === 'herbivore' ? 'vegetation' : d.species === 'piscivore' ? 'fish' : 'meat');
                    const uData = entry.carriedFoodGroup.userData || {};
                    const { meatGroup, animalGlbGroup, animalGlbMesh, fishGroup, vegGroup, vegGlbMesh } = uData;

                    const isVegCarried = foodCat === 'vegetation' || foodCat === 'plant' || foodCat === 'bark';
                    if (isVegCarried && vegGlbMesh) {
                        const carriedFloraType = (d.carriedCorpse.floraType as string) || 'berry_bush';
                        const targetVegModel = pickDeterministicEnvModelName(carriedFloraType, 12, 12);
                        if (uData.loadedVegModelName !== targetVegModel) {
                            uData.loadedVegModelName = targetVegModel;
                            const glbEntry = getOrLoadMergedEnvGlbGeometry(targetVegModel, carriedFloraType, (loaded) => {
                                if (vegGlbMesh && uData.loadedVegModelName === targetVegModel) {
                                    vegGlbMesh.geometry = loaded.geometry;
                                    vegGlbMesh.scale.setScalar(6.5 / Math.max(0.25, loaded.intrinsicHeight || 1.5));
                                }
                            });
                            vegGlbMesh.geometry = glbEntry.geometry;
                            vegGlbMesh.scale.setScalar(6.5 / Math.max(0.25, glbEntry.intrinsicHeight || 1.5));
                        }
                    }

                    const subLower = String(d.carriedCorpse.subspecies || d.carriedCorpse.dinoName || '').toLowerCase();
                    const carriedAnimalModel =
                        foodCat === 'meat'
                            ? subLower.includes('chicken')
                                ? 'ANIMAL_01_ChickenBrown'
                                : subLower.includes('duck')
                                  ? 'ANIMAL_02_DuckWhite'
                                  : subLower.includes('pig')
                                    ? 'ANIMAL_03_Pig'
                                    : subLower.includes('sheep')
                                      ? 'ANIMAL_04_SheepWhite'
                                      : subLower.includes('cow')
                                        ? 'ANIMAL_05_CowBlW'
                                        : ''
                            : '';

                    if (carriedAnimalModel && animalGlbMesh) {
                        if (uData.loadedAnimalModelName !== carriedAnimalModel) {
                            uData.loadedAnimalModelName = carriedAnimalModel;
                            const glbEntry = getOrLoadMergedEnvGlbGeometry(carriedAnimalModel, 'critter', (loaded) => {
                                if (animalGlbMesh && uData.loadedAnimalModelName === carriedAnimalModel) {
                                    animalGlbMesh.geometry = loaded.geometry;
                                    animalGlbMesh.scale.setScalar(6.2 / Math.max(0.25, loaded.intrinsicHeight || 1.2));
                                }
                            });
                            animalGlbMesh.geometry = glbEntry.geometry;
                            animalGlbMesh.scale.setScalar(6.2 / Math.max(0.25, glbEntry.intrinsicHeight || 1.2));
                        }
                    }

                    if (meatGroup) meatGroup.visible = foodCat === 'meat';
                    if (animalGlbGroup) animalGlbGroup.visible = false;
                    if (fishGroup) fishGroup.visible = foodCat === 'fish';
                    if (vegGroup) vegGroup.visible = isVegCarried;

                    // Position right in front of the 3D head bone (converted to entry.group local coordinates)
                    const snoutForwardWorld = Math.max(2.6, dSize * 4.5);
                    if (hasExactHeadWorld) {
                        const localX = (exactHeadX - entry.group.position.x) + Math.cos(effectiveHeadHeading) * snoutForwardWorld;
                        const localY = Math.max(3.5, (exactHeadY - entry.group.position.y) - 0.8);
                        const localZ = (exactHeadZ - entry.group.position.z) + Math.sin(effectiveHeadHeading) * snoutForwardWorld;
                        entry.carriedFoodGroup.position.set(localX, localY, localZ);
                    } else {
                        const fallbackDist = headReachTiles * TILE_WORLD_SIZE + snoutForwardWorld;
                        entry.carriedFoodGroup.position.set(
                            Math.cos(effectiveHeadHeading) * fallbackDist,
                            Math.max(5.0, dSize * 11.5),
                            Math.sin(effectiveHeadHeading) * fallbackDist
                        );
                    }
                    entry.carriedFoodGroup.rotation.y = -effectiveHeadHeading + Math.PI / 2;
                    const calRatio = Math.max(0.65, Math.min(1.25, (d.carriedCorpse.calories || 25) / 35));
                    const foodScale = Math.max(0.55, Math.min(1.35, dSize * 0.92 * calRatio));
                    entry.carriedFoodGroup.scale.setScalar(foodScale);
                } else if (entry.carriedFoodGroup) {
                    entry.carriedFoodGroup.visible = false;
                }
            }

            // Cleanup removed dinos
            dinoModels.current.forEach((entry, id) => {
                if (!activeIds.has(id)) {
                    scene.remove(entry.group);
                    if (entry.mixer) entry.mixer.stopAllAction();
                    disposeObject3D(entry.group);
                    dinoModels.current.delete(id);
                }
            });

            // =============================================================
            // 5 & 6. GPU-INSTANCED 3D ENVIRONMENT GLB MODELS (TREES, FLORA, FLOWERS, ROCKS & WATER)
            // Every uploaded environment GLB model is merged into a vertex-colored InstancedMesh pool.
            // =============================================================
            const getPoolCapacityForModel = (modelName: string): number => {
                if (modelName.startsWith('FLOWER_') || modelName.startsWith('PLANT_')) return 8500;
                if (modelName.startsWith('MUSH_') || modelName.startsWith('DETAIL_')) return 2000;
                if (modelName.startsWith('TREE_') || modelName.startsWith('ROCK_')) return 2400;
                if (modelName.startsWith('ANIMAL_')) return 160;
                if (modelName.startsWith('WATER_') || modelName.startsWith('GROUND_') || modelName.startsWith('HERO_')) return 450;
                return 1000;
            };

            const getOrCreateEnvModelPool = (modelName: string, fallbackType: string) => {
                let pool = groundFloraInstancedPools.current.get(modelName);
                if (pool) return pool;

                const capacity = getPoolCapacityForModel(modelName);
                const initialEntry = getOrLoadMergedEnvGlbGeometry(modelName, fallbackType, (glbRes) => {
                    const currentPool = groundFloraInstancedPools.current.get(modelName);
                    if (!currentPool) return;
                    const oldGeo = currentPool.mesh.geometry;
                    currentPool.mesh.geometry = glbRes.geometry;
                    currentPool.intrinsicHeight = glbRes.intrinsicHeight;
                    currentPool.intrinsicWidth = glbRes.intrinsicWidth;
                    if (oldGeo && oldGeo !== glbRes.geometry) {
                        oldGeo.dispose();
                    }
                });

                const mat = new THREE.MeshStandardMaterial({
                    vertexColors: true,
                    roughness: modelName.startsWith('WATER_') ? 0.35 : 0.85,
                    metalness: modelName.startsWith('WATER_') ? 0.15 : 0.05,
                    flatShading: true,
                });
                const instMesh = new THREE.InstancedMesh(initialEntry.geometry, mat, capacity);
                instMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
                instMesh.count = 0;
                instMesh.frustumCulled = false;
                scene.add(instMesh);

                const newPool = {
                    mesh: instMesh,
                    intrinsicHeight: initialEntry.intrinsicHeight,
                    intrinsicWidth: initialEntry.intrinsicWidth,
                    capacity,
                };
                groundFloraInstancedPools.current.set(modelName, newPool);
                return newPool;
            };

            const envModelCounts = new Map<string, number>();

            if (state.trees) {
                const weatherWindBoost =
                    state.weather === 'MONSOON'
                        ? 2.45
                        : state.weather === 'STORM'
                          ? 1.75
                          : state.weather === 'FLOOD'
                            ? 1.35
                            : state.weather === 'RAIN'
                              ? 1.0
                              : 0.55;
                const baseWind = ((state as any).windSpeed || 0.45) + ((state as any).windGust || 0.15);
                const windFreq =
                    state.weather === 'MONSOON'
                        ? 0.0068
                        : state.weather === 'STORM'
                          ? 0.0052
                          : 0.0032;

                for (const tr of state.trees) {
                    if (tr.type === 'poop' || tr.type === 'log') continue;

                    const distTiles = Math.hypot(tr.x - camCenterTile.x, tr.y - camCenterTile.y);
                    if (distTiles > 64) continue;
                    const solidCullCone = extendedSolidCone || focusedCone;
                    if (isLivePlayerView && solidCullCone && !isPointInVisionCone(tr.x, tr.y, solidCullCone)) continue;
                    const inNormalCone = !isLivePlayerView || !focusedCone || isPointInVisionCone(tr.x, tr.y, focusedCone);

                    const { x: worldX, z: worldZ } = tileToWorldXZ(tr.x, tr.y);
                    let worldY = getTerrainWorldY(state, tr.x, tr.y, false);

                    const resolvedModelName = pickDeterministicEnvModelName(tr.type, tr.x, tr.y, tr.modelName);

                    // Enforce water surface rule:
                    // - 'lily_pad' and 'WATER_FLOWER_*' float directly on the water surface
                    // - 'grass' is allowed along the shoreline edge and shallow reef (clamped above water), never deep underwater
                    // - All other props/trees/flowers/bushes/logs strictly never render on water
                    if (tr.type === 'lily_pad' || resolvedModelName.startsWith('WATER_FLOWER_')) {
                        worldY =
                            WATER_SURFACE_WORLD_Y +
                            (resolvedModelName.startsWith('WATER_FLOWER_') ? 0.14 : 0.06) +
                            Math.sin(nowMs * 0.0022 + tr.x * 1.3 + tr.y * 1.7) * 0.025;
                    } else if (tr.type === 'grass') {
                        const gx = Math.floor(tr.x);
                        const gy = Math.floor(tr.y);
                        const tType = state.grid[gx]?.[gy]?.type;
                        if (tType !== 'REEF' && worldY < WATER_SURFACE_WORLD_Y - 0.85) continue;
                        if (worldY < WATER_SURFACE_WORLD_Y + 0.05) {
                            worldY = WATER_SURFACE_WORLD_Y + 0.05;
                        }
                    } else {
                        if (worldY < WATER_SURFACE_WORLD_Y + 0.08) continue;
                    }

                    const pool = getOrCreateEnvModelPool(resolvedModelName, tr.type);
                    const idx = envModelCounts.get(resolvedModelName) || 0;
                    if (idx >= pool.capacity) continue;
                    envModelCounts.set(resolvedModelName, idx + 1);

                    const isDepleted = tr.calories !== undefined && tr.calories <= 0;
                    const iH = Math.max(0.15, pool.intrinsicHeight || 1.5);
                    const iW = Math.max(0.15, pool.intrinsicWidth || 1.5);

                    let targetWorldSize = worldTw * 1.65 * (tr.size || 1.0);
                    let useWidthBasis = false;

                    if (
                        tr.type === 'fallen_tree' ||
                        tr.type === 'hollow_log' ||
                        resolvedModelName.startsWith('HERO_05') ||
                        resolvedModelName === 'HERO_02_HollowTree' ||
                        resolvedModelName.startsWith('TREE_16') ||
                        resolvedModelName.startsWith('TREE_17') ||
                        resolvedModelName.startsWith('TREE_18')
                    ) {
                        // One-quarter the previous 1.05x size (~0.24x worldTw)
                        targetWorldSize = worldTw * 0.24 * (tr.size || 1.0);
                        useWidthBasis = true;
                    } else if (tr.type === 'lily_pad') {
                        targetWorldSize = worldTw * (resolvedModelName.startsWith('WATER_FLOWER_') ? 0.34 : 0.28) * (tr.size || 1.0);
                        useWidthBasis = true;
                    } else if (tr.type === 'ancient_tree' || resolvedModelName.startsWith('HERO_01') || resolvedModelName.startsWith('HERO_02')) {
                        targetWorldSize = worldTw * 2.45 * (tr.size || 1.0);
                    } else if (tr.type === 'wide_canopy') {
                        targetWorldSize = worldTw * 2.05 * (tr.size || 1.0);
                    } else if (tr.type === 'dead_tree' || tr.type === 'birch') {
                        targetWorldSize = worldTw * 1.45 * (tr.size || 1.0);
                    } else if (tr.type === 'sapling') {
                        targetWorldSize = worldTw * 0.78 * (tr.size || 1.0);
                    } else if (tr.type === 'bush' || tr.type === 'berry_bush') {
                        targetWorldSize = worldTw * 0.56 * (tr.size || 1.0);
                    } else if (tr.type === 'stump' || tr.type === 'root_cluster') {
                        targetWorldSize = worldTw * 0.36 * (tr.size || 1.0);
                        useWidthBasis = true;
                    } else if (tr.type === 'melon_patch') {
                        targetWorldSize = worldTw * 0.24 * Math.min(0.95, tr.size || 0.75);
                        useWidthBasis = true;
                    } else if (tr.type === 'fern' || tr.type === 'broadleaf') {
                        targetWorldSize = worldTw * 0.44 * (tr.size || 1.0);
                        useWidthBasis = true;
                    } else if (tr.type === 'flower' || resolvedModelName.startsWith('FLOWER_')) {
                        targetWorldSize = worldTw * 0.36 * (tr.size || 1.0);
                        useWidthBasis = true;
                    } else if (tr.type === 'grass' || resolvedModelName.startsWith('PLANT_')) {
                        targetWorldSize = worldTw * 0.36 * (tr.size || 1.0);
                        useWidthBasis = true;
                    } else if (tr.type === 'mushroom' || resolvedModelName.startsWith('MUSH_')) {
                        targetWorldSize = worldTw * 0.26 * (tr.size || 1.0);
                        useWidthBasis = true;
                    } else if (tr.type === 'clover' || tr.type === 'seed_debris' || tr.type === 'moss_patch' || resolvedModelName.startsWith('DETAIL_')) {
                        targetWorldSize = worldTw * 0.24 * (tr.size || 1.0);
                        useWidthBasis = true;
                    } else if (resolvedModelName.startsWith('GROUND_')) {
                        targetWorldSize = worldTw * 0.85 * (tr.size || 1.0);
                        useWidthBasis = true;
                    }

                    const basisDim = useWidthBasis ? Math.max(iW, iH) : iH;
                    const baseScale = targetWorldSize / basisDim;
                    const isSmallFlora = [
                        'bush',
                        'berry_bush',
                        'flower',
                        'mushroom',
                        'grass',
                        'clover',
                        'seed_debris',
                        'moss_patch',
                        'sapling',
                        'broadleaf',
                        'fern',
                        'lily_pad',
                    ].includes(tr.type);
                    const isOccludingFocused = !isSmallFlora && occludingObstacleIds.has(tr.id);
                    const finalScale = isDepleted ? baseScale * 0.45 : baseScale;

                    // Client-side 3-tier trampling & recovery for smaller vegetation (grass, flowers, shrubs, ferns, saplings):
                    // - Running over small flora breaks and flattens it permanently and turns it to rotting
                    // - Walking over small flora flattens it without damaging calories and takes much longer to recover (1800)
                    // - Crouch-walking over small flora flattens it with fast recovery (320)
                    const isRunBrokenSmallFlora =
                        isSmallFlora &&
                        tr.type !== 'lily_pad' &&
                        Boolean(tr.trampleMode === 'run' || tr.isSpoiled || tr.isBroken);
                    if (isSmallFlora && tr.type !== 'lily_pad' && !isRunBrokenSmallFlora) {
                        let steppingMode: 'none' | 'crouch' | 'walk' | 'run' = 'none';
                        if (state.dinos && distTiles <= 16) {
                            for (let di = 0; di < state.dinos.length; di++) {
                                const dn = state.dinos[di];
                                if (!dn || dn.dead || dn.health <= 0 || dn.isEggStage) continue;
                                const isFlyerAir = dn.subspecies === 'Pterodactylus' && ((dn.flightAltitude || 0) > 6 || !dn.isCrouchWalking);
                                if (isFlyerAir) continue;
                                const stepRad = Math.max(0.5, dn.size || 0.85) * ((dn.isCrouchWalking || dn.isLowerCoG) ? 0.92 : 0.72);
                                if (Math.abs(dn.x - tr.x) <= stepRad && Math.abs(dn.y - tr.y) <= stepRad && Math.hypot(dn.x - tr.x, dn.y - tr.y) <= stepRad) {
                                    const spd = Math.hypot(dn.vx || 0, dn.vy || 0);
                                    const isRunningStep =
                                        !dn.isCrouchWalking &&
                                        !dn.isLowerCoG &&
                                        (dn.state === 'running' || Boolean(dn.isPlayerRunning && spd > 0.014) || (dn.runMomentum || 0) > 0.38 || spd > 0.036);
                                    if (isRunningStep) {
                                        steppingMode = 'run';
                                        break;
                                    } else if (dn.isCrouchWalking || dn.isLowerCoG) {
                                        if (steppingMode === 'none') steppingMode = 'crouch';
                                    } else if (spd > 0.0015 || dn.state === 'walking') {
                                        steppingMode = 'walk';
                                    }
                                }
                            }
                        }
                        if (steppingMode === 'run') {
                            tr.isTrampled = true;
                            tr.isBroken = true;
                            tr.isSpoiled = true;
                            tr.trampleMode = 'run';
                            tr.trampleTimer = 999999;
                        } else if (steppingMode === 'walk') {
                            tr.isTrampled = true;
                            tr.trampleMode = 'walk';
                            tr.trampleTimer = Math.max(tr.trampleTimer || 0, 1800);
                        } else if (steppingMode === 'crouch') {
                            tr.isTrampled = true;
                            if (tr.trampleMode !== 'walk') tr.trampleMode = 'crouch';
                            tr.trampleTimer = Math.max(tr.trampleTimer || 0, 320);
                        } else if (tr.isTrampled || (tr.trampleTimer && tr.trampleTimer > 0)) {
                            const curTimer = tr.trampleTimer && tr.trampleTimer > 0 ? tr.trampleTimer : 240;
                            tr.trampleTimer = Math.max(0, curTimer - delta * 85);
                            if (tr.trampleTimer <= 0) {
                                tr.isTrampled = false;
                                tr.trampleMode = undefined;
                            }
                        }
                    }

                    const isPermanentlyBrokenSmall =
                        isSmallFlora &&
                        tr.type !== 'lily_pad' &&
                        Boolean(tr.trampleMode === 'run' || tr.isSpoiled || tr.isBroken);
                    const isTrampled =
                        isPermanentlyBrokenSmall ||
                        (inNormalCone && Boolean((tr.trampleTimer && tr.trampleTimer > 0) || tr.isTrampled));
                    const isRustling = inNormalCone && Boolean(tr.rustleTimer && tr.rustleTimer > 0);
                    const yawHash = ((Math.floor(tr.x * 19 + tr.y * 37) % 12) * Math.PI) / 6;
                    const isSolidObject = [
                        'stump',
                        'root_cluster',
                        'fallen_tree',
                        'hollow_log',
                        'seed_debris',
                        'dead_tree',
                        'moss_patch',
                        'lily_pad',
                    ].includes(tr.type) || resolvedModelName.startsWith('GROUND_') || resolvedModelName.startsWith('DETAIL_');

                    tempDummyObj.position.set(worldX, worldY, worldZ);
                    if (tr.isBroken && !isSmallFlora) {
                        // Felled / broken tree: falls over 90 degrees along tr.fallAngle and remains permanently fallen on the ground
                        const elapsedBrokenMs = tr.brokenAt ? Math.max(0, Date.now() - tr.brokenAt) : 1000;
                        const fallProgress = Math.min(1.0, elapsedBrokenMs / 680);
                        const easedFall = 1 - Math.pow(1 - fallProgress, 2.2);
                        const fallTilt = easedFall * (Math.PI * 0.48);
                        const fallDir = tr.fallAngle ?? yawHash;
                        tempDummyObj.position.set(worldX, worldY - easedFall * 0.25, worldZ);
                        tempPitchEuler.set(
                            Math.sin(fallDir) * fallTilt,
                            yawHash,
                            -Math.cos(fallDir) * fallTilt
                        );
                        tempDummyObj.rotation.copy(tempPitchEuler);
                        tempDummyObj.scale.setScalar(finalScale);
                    } else if (tr.type === 'lily_pad') {
                        tempPitchEuler.set(0, yawHash, 0);
                        tempDummyObj.rotation.copy(tempPitchEuler);
                        if (resolvedModelName.startsWith('WATER_FLOWER_')) {
                            tempDummyObj.scale.set(finalScale, finalScale * 0.52, finalScale);
                        } else {
                            tempDummyObj.scale.set(finalScale, finalScale * 0.16, finalScale);
                        }
                    } else if (isPermanentlyBrokenSmall) {
                        tempPitchEuler.set(0.76, yawHash, 0.18);
                        tempDummyObj.rotation.copy(tempPitchEuler);
                        tempDummyObj.scale.set(
                            finalScale * 1.24,
                            finalScale * 0.16,
                            finalScale * 1.24
                        );
                    } else if (isTrampled) {
                        const maxTimerForMode = tr.trampleMode === 'walk' ? 1800 : 320;
                        const trampleRatio = tr.trampleTimer ? Math.min(1.0, tr.trampleTimer / maxTimerForMode) : 1.0;
                        tempPitchEuler.set(trampleRatio * 0.46, yawHash, 0);
                        tempDummyObj.rotation.copy(tempPitchEuler);
                        tempDummyObj.scale.set(
                            finalScale * (1.0 + trampleRatio * 0.22),
                            finalScale * Math.max(0.22, 1.0 - trampleRatio * 0.72),
                            finalScale * (1.0 + trampleRatio * 0.22)
                        );
                    } else if (isRustling) {
                        const rustleIntensity = (tr.rustleAmount || 3.0) * (tr.rustleTimer ? tr.rustleTimer / 36 : 1.0);
                        const rustleVibe = Math.sin(nowMs * 0.045 + tr.x * 2.0) * (rustleIntensity * 0.038);
                        tempPitchEuler.set(rustleVibe * 0.4, yawHash, rustleVibe);
                        tempDummyObj.rotation.copy(tempPitchEuler);
                        tempDummyObj.scale.setScalar(finalScale);
                    } else if (inNormalCone && !isSolidObject) {
                        const swayPhase = nowMs * windFreq + tr.x * 0.45 + tr.y * 0.35;
                        const gustRipple = Math.cos(nowMs * (windFreq * 1.85) + tr.x * 0.9 - tr.y * 0.6) * 0.35;
                        const flexFactor = isSmallFlora ? 0.052 : 0.028;
                        const windLeanBias =
                            (state.weather === 'MONSOON' ? 0.11 : state.weather === 'STORM' ? 0.065 : 0.015) * (isSmallFlora ? 1.15 : 0.75);
                        const targetRotZ = Math.max(
                            -0.38,
                            Math.min(
                                0.38,
                                windLeanBias + (Math.sin(swayPhase) + gustRipple) * baseWind * weatherWindBoost * flexFactor
                            )
                        );
                        const targetRotX = Math.max(
                            -0.2,
                            Math.min(0.2, Math.cos(swayPhase * 0.85) * baseWind * weatherWindBoost * (flexFactor * 0.45))
                        );
                        tempPitchEuler.set(targetRotX, yawHash, targetRotZ);
                        tempDummyObj.rotation.copy(tempPitchEuler);
                        tempDummyObj.scale.setScalar(finalScale);
                    } else {
                        tempPitchEuler.set(0, yawHash, 0);
                        tempDummyObj.rotation.copy(tempPitchEuler);
                        tempDummyObj.scale.setScalar(finalScale);
                    }

                    if (isOccludingFocused && !tr.isBroken) {
                        tempDummyObj.scale.multiplyScalar(0.55);
                    }
                    tempDummyObj.updateMatrix();
                    pool.mesh.setMatrixAt(idx, tempDummyObj.matrix);

                    if (isPermanentlyBrokenSmall) {
                        // Run-trampled small vegetation turns broken and rotting brown-olive
                        tempInstanceColor.setRGB(0.44, 0.36, 0.22);
                    } else if (tr.isBroken) {
                        tempInstanceColor.setRGB(0.65, 0.56, 0.46);
                    } else if (isDepleted) {
                        tempInstanceColor.setRGB(0.55, 0.52, 0.45);
                    } else if (resolvedModelName.startsWith('WATER_FLOWER_')) {
                        const flowerHueHash = Math.abs(Math.floor(tr.x * 13 + tr.y * 29)) % 3;
                        if (flowerHueHash === 0) tempInstanceColor.setRGB(1.05, 0.72, 0.92);
                        else if (flowerHueHash === 1) tempInstanceColor.setRGB(1.05, 0.96, 0.68);
                        else tempInstanceColor.setRGB(0.78, 0.88, 1.08);
                    } else if (tr.type === 'lily_pad') {
                        tempInstanceColor.setRGB(0.75, 0.96, 0.72);
                    } else if (
                        (tr.type === 'flower' || tr.type === 'mushroom' || resolvedModelName.startsWith('FLOWER_') || resolvedModelName.startsWith('MUSH_')) &&
                        uvActive &&
                        inNormalCone
                    ) {
                        tempInstanceColor.setHex(
                            tr.type === 'flower' || resolvedModelName.startsWith('FLOWER_') ? 0xff77cc : 0x55ffff
                        );
                    } else {
                        tempInstanceColor.setRGB(1, 1, 1);
                    }
                    pool.mesh.setColorAt(idx, tempInstanceColor);
                }
            }

            // 6. Render Visible 3D Rocks, Stacked Lego Tall Rocks, Boulders, Landmarks & Water Source GLBs in True 3D World Space (out to 2x cone distance)
            if (state.rocks) {
                const solidCullCone = extendedSolidCone || focusedCone;
                for (const rk of state.rocks) {
                    const distTiles = Math.hypot(rk.x - camCenterTile.x, rk.y - camCenterTile.y);
                    if (distTiles > 64) continue;
                    if (isLivePlayerView && solidCullCone && !isPointInVisionCone(rk.x, rk.y, solidCullCone)) continue;

                    const resolvedModelName = pickDeterministicEnvModelName(rk.subType || 'rock', rk.x, rk.y, rk.modelName);
                    const { x: worldX, z: worldZ } = tileToWorldXZ(rk.x, rk.y);
                    const baseTerrainY = getTerrainWorldY(state, rk.x, rk.y, false);
                    const worldY = baseTerrainY + (rk.stackYOffset || 0);

                    // Prevent rocks/boulders from rendering submerged in water
                    if (!resolvedModelName.startsWith('WATER_') && baseTerrainY < WATER_SURFACE_WORLD_Y + 0.05) {
                        continue;
                    }

                    const pool = getOrCreateEnvModelPool(resolvedModelName, rk.subType || 'rock');
                    const idx = envModelCounts.get(resolvedModelName) || 0;
                    if (idx >= pool.capacity) continue;
                    envModelCounts.set(resolvedModelName, idx + 1);

                    const iH = Math.max(0.2, pool.intrinsicHeight || 2.0);
                    const iW = Math.max(0.2, pool.intrinsicWidth || 2.0);
                    const maxDim = Math.max(iH, iW);

                    let targetWorldSize = worldTw * 0.28 * (rk.size || 1.0);
                    if (rk.subType === 'tall_rock') {
                        targetWorldSize = worldTw * 0.48 * (rk.size || 1.0);
                    } else if (rk.subType === 'cave_entrance' || rk.subType === 'rock_arch' || resolvedModelName.startsWith('HERO_03') || resolvedModelName.startsWith('HERO_04')) {
                        targetWorldSize = worldTw * 0.68 * (rk.size || 1.0);
                    } else if (rk.subType === 'cliff' || rk.subType === 'boulder') {
                        targetWorldSize = worldTw * 0.42 * (rk.size || 1.0);
                    } else if (rk.subType === 'stone' || rk.subType === 'stepping_stone' || rk.subType === 'pebbles') {
                        targetWorldSize = worldTw * 0.16 * (rk.size || 1.0);
                    } else if (resolvedModelName.startsWith('WATER_') || resolvedModelName === 'HERO_06_MultiWaterfall') {
                        targetWorldSize = worldTw * 0.72 * (rk.size || 1.0);
                    } else if (resolvedModelName.startsWith('GROUND_')) {
                        targetWorldSize = worldTw * 0.85 * (rk.size || 1.0);
                    }

                    const isSmallStone = ['pebbles', 'stepping_stone', 'stone'].includes(rk.subType || '') && (rk.size || 1.0) < 1.1;
                    const isOccludingFocused = !isSmallStone && occludingObstacleIds.has(rk.id);
                    const baseScale = targetWorldSize / maxDim;
                    const finalScale = isOccludingFocused ? baseScale * 0.55 : baseScale;
                    const yawHash =
                        ((Math.floor(rk.x * 23 + rk.y * 41) % 12) * Math.PI) / 6 +
                        (rk.stackIndex || 0) * (Math.PI * 0.5);

                    tempDummyObj.position.set(worldX, worldY, worldZ);
                    tempPitchEuler.set(0, yawHash, 0);
                    tempDummyObj.rotation.copy(tempPitchEuler);
                    tempDummyObj.scale.setScalar(finalScale);
                    tempDummyObj.updateMatrix();
                    pool.mesh.setMatrixAt(idx, tempDummyObj.matrix);

                    tempInstanceColor.setRGB(1, 1, 1);
                    pool.mesh.setColorAt(idx, tempInstanceColor);
                }
            }

            // 6b. Render 3D Wild Animals & Critters (ChickenBrown, DuckWhite, Pig, SheepWhite, CowBlW GLBs)
            if (state.critters) {
                for (let ci = 0; ci < state.critters.length; ci++) {
                    const c = state.critters[ci];
                    if (!c || c.health <= 0) continue;
                    const distTiles = Math.hypot(c.x - camCenterTile.x, c.y - camCenterTile.y);
                    if (distTiles > 60) continue;
                    if (isLivePlayerView && focusedCone && !isPointInVisionCone(c.x, c.y, focusedCone)) continue;

                    const animalModelName = resolveAnimalGlbModelName(c.type);
                    const pool = getOrCreateEnvModelPool(animalModelName, animalModelName);
                    const idx = envModelCounts.get(animalModelName) || 0;
                    if (idx >= pool.capacity) continue;
                    envModelCounts.set(animalModelName, idx + 1);

                    const { x: worldX, z: worldZ } = tileToWorldXZ(c.x, c.y);
                    const baseTerrainY = getTerrainWorldY(state, c.x, c.y, false);
                    const isWaterSurface = baseTerrainY < WATER_SURFACE_WORLD_Y;
                    const worldY = isWaterSurface
                        ? WATER_SURFACE_WORLD_Y - (c.type === 'duck' ? 0.15 : 0.45) + Math.sin(nowMs * 0.004 + ci) * 0.15
                        : baseTerrainY;

                    const iH = Math.max(0.2, pool.intrinsicHeight || 0.8);
                    const iW = Math.max(0.2, pool.intrinsicWidth || 0.8);
                    const maxDim = Math.max(iH, iW);

                    let targetAnimalWorldSize = worldTw * 0.34;
                    if (c.type === 'chicken') {
                        targetAnimalWorldSize = worldTw * 0.22;
                    } else if (c.type === 'duck') {
                        targetAnimalWorldSize = worldTw * 0.24;
                    } else if (c.type === 'pig' || c.type === 'boar' || c.type === 'badger') {
                        targetAnimalWorldSize = worldTw * 0.34;
                    } else if (c.type === 'sheep' || c.type === 'stag' || c.type === 'wolf') {
                        targetAnimalWorldSize = worldTw * 0.38;
                    } else if (c.type === 'cow') {
                        targetAnimalWorldSize = worldTw * 0.54;
                    }

                    const finalScale = targetAnimalWorldSize / maxDim;
                    const isMoving = c.state === 'walking' || c.state === 'fleeing' || c.state === 'attacking';
                    const isFleeing = c.state === 'fleeing';
                    const stepPhase = nowMs * (isFleeing ? 0.016 : 0.010) + ci * 1.7;
                    const hopY = isMoving && !isWaterSurface ? Math.abs(Math.sin(stepPhase)) * (isFleeing ? 0.65 : 0.32) : 0;
                    const waddleRoll = isMoving ? Math.sin(stepPhase) * (isFleeing ? 0.14 : 0.08) : 0;
                    const pitchBob = isMoving ? Math.cos(stepPhase * 2) * 0.06 : 0;
                    const yawRad = -(c.heading || 0) + Math.PI / 2;

                    tempDummyObj.position.set(worldX, worldY + hopY, worldZ);
                    tempPitchEuler.set(pitchBob, yawRad, waddleRoll);
                    tempDummyObj.rotation.copy(tempPitchEuler);
                    tempDummyObj.scale.setScalar(finalScale);
                    tempDummyObj.updateMatrix();
                    pool.mesh.setMatrixAt(idx, tempDummyObj.matrix);

                    if (uvActive) {
                        tempInstanceColor.setRGB(1.15, 0.92, 0.96);
                    } else {
                        tempInstanceColor.setRGB(1, 1, 1);
                    }
                    pool.mesh.setColorAt(idx, tempInstanceColor);
                }
            }

            groundFloraInstancedPools.current.forEach((pool, modelName) => {
                const activeCount = envModelCounts.get(modelName) || 0;
                pool.mesh.count = activeCount;
                pool.mesh.visible = activeCount > 0;
                if (activeCount > 0) {
                    pool.mesh.instanceMatrix.needsUpdate = true;
                    if (pool.mesh.instanceColor) {
                        pool.mesh.instanceColor.needsUpdate = true;
                    }
                }
            });

            const shouldPruneDeleted = (auditCounter % 120) === 0;

            // 7. Render 3D Nests in True 3D World Space (render out to 2x cone distance)
            const activeNestIds = new Set<string>();
            if (state.nests) {
                const solidCullCone = extendedSolidCone || focusedCone;
                for (let nIdx = 0; nIdx < state.nests.length; nIdx++) {
                    const nest = state.nests[nIdx];
                    const nestId = nest.id || nest.packId || `nest_${Math.floor(nest.x)}_${Math.floor(nest.y)}`;
                    const centerX = Math.floor(nest.x) + 0.5;
                    const centerY = Math.floor(nest.y) + 0.5;

                    const distTiles = Math.hypot(centerX - camCenterTile.x, centerY - camCenterTile.y);
                    if (distTiles > 64) continue;
                    if (isLivePlayerView && solidCullCone && !isPointInVisionCone(centerX, centerY, solidCullCone)) continue;

                    activeNestIds.add(nestId);
                    const packMember = state.dinos.find((dm) => dm.packId === nest.packId);
                    const resolvedHue = nest.packHue ?? packMember?.packHue ?? (nest.species === 'carnivore' ? 12 : nest.species === 'piscivore' ? 195 : 115);

                    let nEntry = nestModels.current.get(nestId);
                    if (!nEntry || nEntry.packHue !== resolvedHue) {
                        if (nEntry) {
                            scene.remove(nEntry.group);
                            disposeObject3D(nEntry.group);
                        }
                        const group = new THREE.Group();
                        const pitchGroup = new THREE.Group();
                        pitchGroup.rotation.x = 0;
                        const yawGroup = new THREE.Group();
                        pitchGroup.add(yawGroup);
                        group.add(pitchGroup);

                        const model = createProceduralNestModel(
                            nest.category || nest.species || 'herbivore',
                            nest.subspecies || 'Triceratops',
                            resolvedHue,
                            nest.width || 2
                        );
                        yawGroup.userData.intrinsicWidth = model.userData.intrinsicWidth || 2.4;
                        yawGroup.add(model);
                        scene.add(group);

                        nEntry = { group, pitchGroup, yawGroup, packHue: resolvedHue };
                        nestModels.current.set(nestId, nEntry);
                    }

                    nEntry.group.visible = true;
                    const { x: worldX, z: worldZ } = tileToWorldXZ(centerX, centerY);
                    const isLake = nest.category === 'lake_dweller' || state.grid[Math.floor(centerX)]?.[Math.floor(centerY)]?.type === 'WATER';
                    const isFlyerNest = nest.category === 'flyer' || nest.subspecies === 'Pterodactylus';
                    const baseTerrainY = isLake ? WATER_SURFACE_WORLD_Y : getTerrainWorldY(state, centerX, centerY, false);
                    const flyerLift = isFlyerNest ? 4.2 : 0;

                    nEntry.group.position.set(worldX, baseTerrainY + flyerLift, worldZ);

                    const iW = nEntry.yawGroup.userData.intrinsicWidth || 2.4;
                    const footprintSpan = ((nest.width || 2) + (nest.height || 2)) / 2;
                    const targetNestWorld = worldTw * 0.36 * Math.max(0.92, footprintSpan * 0.65);
                    nEntry.yawGroup.scale.setScalar(targetNestWorld / iW);
                }
            }

            nestModels.current.forEach((nEntry, id) => {
                if (!activeNestIds.has(id)) {
                    nEntry.group.visible = false;
                    if (shouldPruneDeleted) {
                        scene.remove(nEntry.group);
                        disposeObject3D(nEntry.group);
                        nestModels.current.delete(id);
                    }
                }
            });

            // 8. Render 3D Unpossessed Clutch Eggs inside Nests in True 3D World Space (render out to 2x cone distance, wobble inside 1x cone)
            const activeClutchEggIds = new Set<string>();
            if (state.eggs) {
                const solidCullCone = extendedSolidCone || focusedCone;
                for (const egg of state.eggs) {
                    const occupiedByPlayerEgg = state.dinos.some(
                        (pd) => pd && !pd.dead && pd.health > 0 && pd.isEggStage && Math.hypot(pd.x - egg.x, pd.y - egg.y) < 0.85
                    );
                    if (occupiedByPlayerEgg) continue;

                    const distTiles = Math.hypot(egg.x - camCenterTile.x, egg.y - camCenterTile.y);
                    if (distTiles > 60) continue;
                    if (isLivePlayerView && solidCullCone && !isPointInVisionCone(egg.x, egg.y, solidCullCone)) continue;
                    const inNormalCone = !isLivePlayerView || !focusedCone || isPointInVisionCone(egg.x, egg.y, focusedCone);

                    activeClutchEggIds.add(egg.id);
                    let eEntry = clutchEggModels.current.get(egg.id);
                    if (!eEntry) {
                        const group = new THREE.Group();
                        const pitchGroup = new THREE.Group();
                        pitchGroup.rotation.x = 0;
                        const eggCore = new THREE.Group();

                        const isCarnEgg = egg.species === 'carnivore';
                        const isPiscEgg = egg.species === 'piscivore';
                        const shellColor = isCarnEgg ? 0xfde68a : isPiscEgg ? 0xbae6fd : 0xf1f5f9;
                        const spotColor = isCarnEgg ? 0x92400e : isPiscEgg ? 0x0369a1 : 0x475569;

                        const eggGeo = new THREE.SphereGeometry(8.5, 14, 12);
                        eggGeo.scale(0.82, 1.32, 0.82);
                        const eggMat = new THREE.MeshStandardMaterial({
                            color: shellColor,
                            roughness: 0.4,
                            metalness: 0.05,
                        });
                        const eggMesh = new THREE.Mesh(eggGeo, eggMat);
                        eggMesh.position.y = 9.5;
                        eggCore.add(eggMesh);

                        const spotGeo = new THREE.SphereGeometry(1.7, 6, 6);
                        const spotMat = new THREE.MeshStandardMaterial({ color: spotColor, roughness: 0.6 });
                        const spots = [
                            [3.8, 11.5, 4.2],
                            [-4.0, 9.0, 4.4],
                            [2.2, 14.2, -3.8],
                        ];
                        for (const [sx, sy, sz] of spots) {
                            const sp = new THREE.Mesh(spotGeo, spotMat);
                            sp.scale.set(1.1, 0.7, 0.5);
                            sp.position.set(sx, sy, sz);
                            eggCore.add(sp);
                        }

                        pitchGroup.add(eggCore);
                        group.add(pitchGroup);
                        scene.add(group);
                        eEntry = { group, pitchGroup, eggCore };
                        clutchEggModels.current.set(egg.id, eEntry);
                    }

                    eEntry.group.visible = true;
                    const { x: worldX, z: worldZ } = tileToWorldXZ(egg.x, egg.y);
                    const worldY = getTerrainWorldY(state, egg.x, egg.y, false);
                    const isFlyerEgg = egg.subspecies === 'Pterodactylus';
                    const flyerLift = isFlyerEgg ? 4.4 : 0;

                    eEntry.group.position.set(worldX, worldY + flyerLift, worldZ);

                    const eggScale = (worldTw / 130) * 0.56;
                    eEntry.eggCore.scale.setScalar(eggScale);
                    if (inNormalCone) {
                        const incubProg = egg.maxTimer ? Math.max(0, Math.min(1, 1 - (egg.timer || 0) / egg.maxTimer)) : 0.3;
                        eEntry.eggCore.rotation.z = Math.sin(nowMs * (0.0022 + incubProg * 0.0026) + egg.x * 3) * (0.024 + incubProg * 0.048);
                    } else {
                        eEntry.eggCore.rotation.z = 0;
                    }
                }
            }

            clutchEggModels.current.forEach((eEntry, id) => {
                if (!activeClutchEggIds.has(id)) {
                    scene.remove(eEntry.group);
                    disposeObject3D(eEntry.group);
                    clutchEggModels.current.delete(id);
                }
            });

            // Toggleable 3D Multi-Capsule Bone Hitbox Debug Visualizer across visible dinosaurs
            syncHitboxDebugGroup(
                scene,
                sceneHitboxDebugRef,
                activeSettings.debugHitboxes || Boolean((window as any).__CRATER_DEBUG_HITBOXES),
                state.dinos,
                state
            );

            // Step GPU instanced particle & shockwave simulation
            vfxEngine.update(rawDelta);

            auditCounter = (auditCounter + 1) % 300;
            if (auditCounter === 150) {
                const liveIds = new Set<string>(state.dinos.map((dd) => dd.id));
                remoteInterpBuffer.pruneMissing(liveIds);
            }

            try {
                if (composer && activeSettings.postProcessing !== 'off' && !isSoftwareGl) {
                    composer.render();
                } else {
                    renderer.render(scene, camera);
                }
                if (auditCounter === 0) {
                    (gameState.current as any)._threeMemoryStats = {
                        dinoModels: dinoModels.current.size,
                        natureModels: natureModels.current.size,
                        geometries: renderer.info?.memory?.geometries ?? 0,
                        textures: renderer.info?.memory?.textures ?? 0,
                        renderCalls: renderer.info?.render?.calls ?? 0,
                    };
                }
            } catch (renderErr) {
                sysLogger.reportFatalError('ThreeMapOverlay.render', renderErr, {
                    dinoModelsCount: dinoModels.current.size,
                    natureModelsCount: natureModels.current.size,
                });
            }
        };

        (gameState.current as any).renderThreeOverlaySync = renderFrame;
        renderFrame(performance.now());

        return () => {
            unsubSettings();
            if ((gameState.current as any).renderThreeOverlaySync === renderFrame) {
                delete (gameState.current as any).renderThreeOverlaySync;
            }
            if ((gameState.current as any)._threeProjectToScreen) {
                delete (gameState.current as any)._threeProjectToScreen;
            }
            renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
            renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
            env3DManager.dispose();
            vfxEngine.dispose();
            if (sceneHitboxDebugRef.current) {
                scene.remove(sceneHitboxDebugRef.current);
                disposeObject3D(sceneHitboxDebugRef.current);
                sceneHitboxDebugRef.current = null;
            }
            if (envRT) envRT.dispose();
            if (composer) composer.dispose();
            dinoModels.current.forEach(e => {
                if (e.animController) e.animController.dispose();
                else if (e.mixer) e.mixer.stopAllAction();
                disposeObject3D(e.group);
            });
            natureModels.current.forEach(e => {
                disposeObject3D(e.group);
            });
            nestModels.current.forEach(e => {
                disposeObject3D(e.group);
            });
            clutchEggModels.current.forEach(e => {
                disposeObject3D(e.group);
            });
            groundFloraInstancedPools.current.forEach(pool => {
                scene.remove(pool.mesh);
                pool.mesh.geometry.dispose();
                if (Array.isArray(pool.mesh.material)) {
                    pool.mesh.material.forEach(m => m.dispose());
                } else if (pool.mesh.material) {
                    pool.mesh.material.dispose();
                }
                pool.mesh.dispose();
            });
            dinoModels.current.clear();
            natureModels.current.clear();
            nestModels.current.clear();
            clutchEggModels.current.clear();
            groundFloraInstancedPools.current.clear();
            if (rendererRef.current && containerRef.current) {
                try {
                    containerRef.current.removeChild(rendererRef.current.domElement);
                } catch (_) {}
                rendererRef.current.dispose();
            }
        };
    }, []);

    return (
        <div className="absolute inset-0 w-full h-full pointer-events-none z-[10]">
            <div className="absolute inset-0 w-full h-full" ref={containerRef} />
            <div
                ref={napVisionOverlayRef}
                className="absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-300"
                style={{
                    opacity: 0,
                    display: 'none',
                    background:
                        'radial-gradient(circle at 50% 62%, rgba(2, 6, 20, 0.16) 0%, rgba(2, 6, 20, 0.78) 40%, rgba(1, 3, 12, 0.96) 100%)',
                }}
            />
            <div
                ref={damageVignetteRef}
                className="absolute inset-0 w-full h-full pointer-events-none"
                style={{
                    opacity: 0,
                    display: 'none',
                    background:
                        'radial-gradient(circle at 50% 50%, rgba(185, 28, 28, 0) 48%, rgba(185, 28, 28, 0.55) 100%)',
                }}
            />
        </div>
    );
});
