import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { loadDinoModel, cloneModel, disposeObject3D, getSubspeciesTexture } from '../lib/ModelManager';
import { normalizeSubspecies } from '../lib/dinoNames';

interface CharacterSelect3DPreviewProps {
  subspecies: string;
  mode: 'egg' | 'dino';
  tier?: string;
  sizeMultiplier?: number;
  className?: string;
}

export const SPECIES_ADULT_HEIGHT_METERS: Record<string, { heightM: number; lengthM: number }> = {
  Brachiosaurus: { heightM: 12.5, lengthM: 24.0 },
  Spinosaurus: { heightM: 5.4, lengthM: 15.0 },
  Trex: { heightM: 4.6, lengthM: 12.8 },
  Allosaurus: { heightM: 3.6, lengthM: 9.7 },
  Carnotaurus: { heightM: 3.2, lengthM: 8.0 },
  Triceratops: { heightM: 3.0, lengthM: 9.0 },
  Stegosaurus: { heightM: 2.9, lengthM: 8.5 },
  Ceratosaurus: { heightM: 2.6, lengthM: 6.8 },
  Plesiosaurus: { heightM: 2.3, lengthM: 10.5 },
  Ankylosaurus: { heightM: 2.1, lengthM: 7.5 },
  Pachycephalosaurus: { heightM: 2.0, lengthM: 4.5 },
  Deinonychus: { heightM: 1.35, lengthM: 3.4 },
  Velociraptor: { heightM: 1.1, lengthM: 2.1 },
  Oviraptor: { heightM: 1.15, lengthM: 2.0 },
  Pterodactylus: { heightM: 0.95, lengthM: 2.4 },
};

const TIER_SCALE_FACTOR: Record<string, number> = {
  hatchling: 0.34,
  juvenile: 0.56,
  'sub-adult': 0.78,
  adult: 1.0,
  elder: 1.14,
  ancient: 1.28,
};

// Shared offscreen 3D thumbnail cache so the 14-species Character Grid shows real 3D models
// without exceeding browser WebGL context limits.
const thumbnailCache = new Map<string, string>();
const pendingThumbnailLoads = new Map<string, Promise<string>>();
let sharedThumbRenderer: THREE.WebGLRenderer | null = null;
let sharedThumbScene: THREE.Scene | null = null;
let sharedThumbCamera: THREE.PerspectiveCamera | null = null;

function renderModelToDataUrl(subspecies: string): Promise<string> {
  if (thumbnailCache.has(subspecies)) {
    return Promise.resolve(thumbnailCache.get(subspecies)!);
  }
  if (pendingThumbnailLoads.has(subspecies)) {
    return pendingThumbnailLoads.get(subspecies)!;
  }

  const promise = loadDinoModel(subspecies)
    .then((gltf) => {
      if (!gltf || !gltf.scene) return '';
      try {
        if (!sharedThumbRenderer) {
          sharedThumbRenderer = new THREE.WebGLRenderer({
            antialias: true,
            alpha: true,
            preserveDrawingBuffer: true,
            powerPreference: 'default',
          });
          sharedThumbRenderer.setSize(220, 150);
          sharedThumbRenderer.setPixelRatio(1);
          sharedThumbRenderer.outputColorSpace = THREE.SRGBColorSpace;

          sharedThumbScene = new THREE.Scene();
          const hemi = new THREE.HemisphereLight(0xfffbeb, 0x1c1917, 1.75);
          hemi.position.set(0, 6, 0);
          sharedThumbScene.add(hemi);

          const key = new THREE.DirectionalLight(0xfef3c7, 2.25);
          key.position.set(2.8, 5.2, 4.0);
          sharedThumbScene.add(key);

          const rim = new THREE.DirectionalLight(0x34d399, 1.35);
          rim.position.set(-3.0, 2.5, -2.5);
          sharedThumbScene.add(rim);

          sharedThumbCamera = new THREE.PerspectiveCamera(32, 220 / 150, 0.1, 50);
        }

        const scene = sharedThumbScene!;
        const camera = sharedThumbCamera!;
        const renderer = sharedThumbRenderer!;

        const cloned = cloneModel(gltf.scene);
        const customTex = getSubspeciesTexture(normalizeSubspecies(subspecies));
        cloned.traverse((child: any) => {
          if (child.isMesh && customTex && child.material) {
            const mat = child.material.clone();
            mat.map = customTex;
            mat.needsUpdate = true;
            child.material = mat;
          }
        });

        cloned.rotation.y = 0.52;
        cloned.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(cloned);
        const size = new THREE.Vector3();
        box.getSize(size);
        const maxDim = Math.max(size.x, size.y, size.z, 0.001);
        const scale = 1.15 / maxDim;
        cloned.scale.setScalar(scale);
        cloned.updateMatrixWorld(true);

        const scaledBox = new THREE.Box3().setFromObject(cloned);
        const scaledCenter = new THREE.Vector3();
        const scaledSize = new THREE.Vector3();
        scaledBox.getCenter(scaledCenter);
        scaledBox.getSize(scaledSize);

        cloned.position.x = -scaledCenter.x;
        cloned.position.z = -scaledCenter.z;
        cloned.position.y = -scaledBox.min.y;

        scene.add(cloned);
        const midY = Math.max(0.32, scaledSize.y * 0.52);
        camera.position.set(0, midY * 1.08, Math.max(1.85, scaledSize.y * 1.85));
        camera.lookAt(0, midY * 0.95, 0);

        renderer.clear();
        renderer.render(scene, camera);
        const dataUrl = renderer.domElement.toDataURL('image/png');

        scene.remove(cloned);
        disposeObject3D(cloned);

        if (dataUrl) {
          thumbnailCache.set(subspecies, dataUrl);
        }
        return dataUrl;
      } catch {
        return '';
      } finally {
        pendingThumbnailLoads.delete(subspecies);
      }
    })
    .catch(() => {
      pendingThumbnailLoads.delete(subspecies);
      return '';
    });

  pendingThumbnailLoads.set(subspecies, promise);
  return promise;
}

export const CharacterGrid3DThumbnail: React.FC<{
  subspecies: string;
  grayedOut?: boolean;
  className?: string;
}> = ({ subspecies, grayedOut = false, className = '' }) => {
  const [thumbUrl, setThumbUrl] = useState<string>(() => thumbnailCache.get(subspecies) || '');

  useEffect(() => {
    let cancelled = false;
    if (thumbnailCache.has(subspecies)) {
      setThumbUrl(thumbnailCache.get(subspecies)!);
      return;
    }
    renderModelToDataUrl(subspecies).then((url) => {
      if (!cancelled && url) {
        setThumbUrl(url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [subspecies]);

  return (
    <div className={`relative w-full h-full flex items-center justify-center overflow-hidden ${className}`}>
      {thumbUrl ? (
        <img
          src={thumbUrl}
          alt={subspecies}
          className={`w-full h-full object-contain transition-all duration-300 select-none pointer-events-none ${
            grayedOut ? 'grayscale opacity-40 contrast-75 brightness-75' : 'drop-shadow-[0_4px_10px_rgba(0,0,0,0.85)]'
          }`}
        />
      ) : (
        <div
          className={`text-[10px] font-mono uppercase tracking-wider ${
            grayedOut ? 'text-slate-600' : 'text-emerald-300/80 animate-pulse'
          }`}
        >
          {subspecies}
        </div>
      )}
    </div>
  );
};

// Vertical padding fraction for both the green height bar container and the 3D Orthographic camera frustum
const SCALE_PAD_FRAC = 0.10; // 10% top and 10% bottom padding (80% usable scale height)

export const CharacterSelect3DPreview: React.FC<CharacterSelect3DPreviewProps> = ({
  subspecies,
  mode,
  tier = 'adult',
  className = '',
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [isLoadingModel, setIsLoadingModel] = useState(false);
  const [webglFallback, setWebglFallback] = useState(false);

  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.OrthographicCamera | null>(null);
  const stageGroupRef = useRef<THREE.Group | null>(null);
  const activeModelRef = useRef<THREE.Object3D | null>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);

  // Compute dinosaur height vs 1.8m human reference on a unified vertical scale line
  const speciesMetrics = SPECIES_ADULT_HEIGHT_METERS[subspecies] || { heightM: 3.0, lengthM: 7.5 };
  const tierScale = mode === 'dino' && tier ? (TIER_SCALE_FACTOR[tier] ?? 1.0) : 1.0;
  const dinoHeightM = Number((speciesMetrics.heightM * tierScale).toFixed(1));
  const humanHeightM = 1.8;
  const maxRefM = Math.max(dinoHeightM, humanHeightM, 2.2) * 1.08;
  const dinoBarPct = Math.max(12, Math.min(95, (dinoHeightM / maxRefM) * 100));
  const humanBarPct = Math.max(12, Math.min(92, (humanHeightM / maxRefM) * 100));

  const dinoBarPctRef = useRef(dinoBarPct);
  dinoBarPctRef.current = dinoBarPct;

  // 1. Initialize a single WebGLRenderer with an OrthographicCamera mapped to [0, 1] vertical height
  // so the 3D dinosaur's feet and top align pixel-for-pixel with the green height bar and its padding.
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'default',
      });
    } catch {
      setWebglFallback(true);
      return;
    }

    const width = container.clientWidth || 320;
    const height = container.clientHeight || 160;
    const aspect = width / Math.max(1, height);

    const scene = new THREE.Scene();
    // Vertical world coordinates [0, 1] map directly to [0%, 100%] of the viewer height
    const camera = new THREE.OrthographicCamera(
      -aspect * 0.5,
      aspect * 0.5,
      1.0,
      0.0,
      0.1,
      50
    );
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);

    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = false;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    let isContextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      isContextLost = true;
    };
    const onContextRestored = () => {
      isContextLost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

    const hemiLight = new THREE.HemisphereLight(0xfffbeb, 0x1c1917, 1.7);
    hemiLight.position.set(0, 6, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfef3c7, 2.2);
    keyLight.position.set(2.4, 5.0, 4.2);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x34d399, 1.3);
    rimLight.position.set(-3.0, 2.6, -2.5);
    scene.add(rimLight);

    const stageGroup = new THREE.Group();
    scene.add(stageGroup);
    stageGroupRef.current = stageGroup;

    rendererRef.current = renderer;
    sceneRef.current = scene;
    cameraRef.current = camera;

    let animationFrameId = 0;
    let lastFrameTimeMs = performance.now();

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      if (isContextLost || !rendererRef.current || !sceneRef.current || !cameraRef.current) return;

      const nowMs = performance.now();
      const delta = Math.min(0.1, Math.max(0.001, (nowMs - lastFrameTimeMs) / 1000));
      lastFrameTimeMs = nowMs;
      if (mixerRef.current) {
        mixerRef.current.update(delta);
      }

      rendererRef.current.render(sceneRef.current, cameraRef.current);
    };
    animate();

    const ResizeObs = typeof ResizeObserver !== 'undefined' ? ResizeObserver : null;
    const handleResize = () => {
      if (!container || !rendererRef.current || !cameraRef.current) return;
      const w = container.clientWidth || 320;
      const h = container.clientHeight || 160;
      const nextAspect = w / Math.max(1, h);
      cameraRef.current.left = -nextAspect * 0.5;
      cameraRef.current.right = nextAspect * 0.5;
      cameraRef.current.top = 1.0;
      cameraRef.current.bottom = 0.0;
      cameraRef.current.updateProjectionMatrix();
      rendererRef.current.setSize(w, h);
    };
    const ro = ResizeObs ? new ResizeObs(handleResize) : null;
    if (ro) ro.observe(container);
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      if (ro) ro.disconnect();
      cancelAnimationFrame(animationFrameId);
      if (mixerRef.current) {
        mixerRef.current.stopAllAction();
        mixerRef.current = null;
      }
      if (activeModelRef.current && stageGroupRef.current) {
        stageGroupRef.current.remove(activeModelRef.current);
        disposeObject3D(activeModelRef.current);
        activeModelRef.current = null;
      }
      if (renderer) {
        renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
        renderer.dispose();
        try {
          renderer.forceContextLoss();
        } catch {
          // ignore
        }
        if (container && renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      }
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      stageGroupRef.current = null;
    };
  }, []);

  // 2. Load and scale the 3D Dinosaur Character so its rendered height matches the green height bar
  // (`dinoBarPct`) inside the padded vertical scale track [SCALE_PAD_FRAC, 1 - SCALE_PAD_FRAC].
  useEffect(() => {
    const stageGroup = stageGroupRef.current;
    if (!stageGroup || webglFallback) return;

    let isCancelled = false;

    if (mixerRef.current) {
      mixerRef.current.stopAllAction();
      mixerRef.current = null;
    }
    if (activeModelRef.current) {
      stageGroup.remove(activeModelRef.current);
      disposeObject3D(activeModelRef.current);
      activeModelRef.current = null;
    }

    const holderGroup = new THREE.Group();
    activeModelRef.current = holderGroup;
    stageGroup.add(holderGroup);

    setIsLoadingModel(true);
    loadDinoModel(subspecies)
      .then((gltf) => {
        if (isCancelled || !stageGroupRef.current || activeModelRef.current !== holderGroup) return;
        setIsLoadingModel(false);
        if (!gltf || !gltf.scene) return;

        const cloned = cloneModel(gltf.scene);
        const customTex = getSubspeciesTexture(normalizeSubspecies(subspecies));

        cloned.traverse((child: any) => {
          if (child.isMesh && customTex && child.material) {
            const mat = child.material.clone();
            mat.map = customTex;
            mat.needsUpdate = true;
            child.material = mat;
          }
        });

        // Apply idle pose first so bounding-box height matches the animated stance
        if (gltf.animations && gltf.animations.length > 0) {
          const mixer = new THREE.AnimationMixer(cloned);
          mixerRef.current = mixer;
          const preferredClip =
            gltf.animations.find((a) => /idle|stand|breathe/i.test(a.name)) ||
            gltf.animations.find((a) => /walk|move/i.test(a.name)) ||
            gltf.animations[0];
          if (preferredClip) {
            const action = mixer.clipAction(preferredClip);
            action.play();
            mixer.update(0);
          }
        }

        // Front angle for proper height comparison
        cloned.rotation.y = 0.14;
        cloned.updateMatrixWorld(true);

        const box = new THREE.Box3().setFromObject(cloned);
        const size = new THREE.Vector3();
        box.getSize(size);

        // Usable height fraction in [0, 1] respecting top & bottom padding of the green height bar
        const usableHeightFrac = 1 - 2 * SCALE_PAD_FRAC;
        const targetWorldHeight = usableHeightFrac * (dinoBarPctRef.current / 100);
        const rawHeight = Math.max(size.y, 0.001);
        const scale = targetWorldHeight / rawHeight;
        cloned.scale.setScalar(scale);
        cloned.updateMatrixWorld(true);

        const scaledBox = new THREE.Box3().setFromObject(cloned);
        const scaledCenter = new THREE.Vector3();
        scaledBox.getCenter(scaledCenter);

        // Position feet at y = SCALE_PAD_FRAC (exact 0m baseline of the green height bar)
        cloned.position.x = -scaledCenter.x - 0.06;
        cloned.position.z = -scaledCenter.z;
        cloned.position.y = -scaledBox.min.y + SCALE_PAD_FRAC;

        holderGroup.add(cloned);
      })
      .catch(() => {
        if (!isCancelled) setIsLoadingModel(false);
      });

    return () => {
      isCancelled = true;
    };
  }, [subspecies, mode, tier, dinoBarPct, webglFallback]);

  return (
    <div className={`relative w-full h-full overflow-hidden bg-transparent ${className}`}>
      {webglFallback ? (
        <div className="w-full h-full min-h-[124px] flex items-center justify-center gap-2 text-xs font-mono text-slate-300">
          <span>🦖 {subspecies} ({dinoHeightM}m)</span>
        </div>
      ) : (
        <div ref={mountRef} className="w-full h-full min-h-[124px]" />
      )}

      {/* Horizontal subtle guide line connecting Dinosaur top to Green Height Bar top */}
      <div
        className="pointer-events-none absolute left-[18%] right-10 border-t border-dashed border-emerald-400/25 transition-all duration-300"
        style={{
          bottom: `${(SCALE_PAD_FRAC + (1 - 2 * SCALE_PAD_FRAC) * (dinoBarPct / 100)) * 100}%`,
        }}
      />
      {/* Horizontal subtle 0m ground baseline */}
      <div
        className="pointer-events-none absolute left-[18%] right-10 border-b border-white/10"
        style={{
          bottom: `${SCALE_PAD_FRAC * 100}%`,
        }}
      />

      {/* Right-Aligned Transparent Combined Height Scale Line + Proportional 1.8m Human Reference
          Uses exact top: 10% and bottom: 10% (SCALE_PAD_FRAC) matching the 3D Orthographic frustum */}
      <div
        className="pointer-events-none absolute right-2 flex items-end gap-2 bg-transparent px-1 select-none"
        style={{
          top: `${SCALE_PAD_FRAC * 100}%`,
          bottom: `${SCALE_PAD_FRAC * 100}%`,
        }}
        title={`${subspecies} (${dinoHeightM}m tall) compared to an Adult Human (1.8m)`}
      >
        {/* Combined Thin Height Scale + Dinosaur Height Line */}
        <div className="relative h-full flex items-end pr-0.5">
          {/* Full Scale Thin Line with Top / Mid / Bottom Ticks */}
          <div className="relative h-full w-[1.5px] bg-white/25 flex flex-col justify-between items-end">
            <div className="flex items-center gap-0.5 -mr-0.5">
              <span className="text-[8px] font-mono text-slate-400/90 leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                {Math.ceil(maxRefM)}m
              </span>
              <span className="w-1.5 h-[1px] bg-white/40" />
            </div>
            <div className="flex items-center gap-0.5 -mr-0.5">
              <span className="text-[7px] font-mono text-slate-400/75 leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                {Math.round(maxRefM * 0.5)}m
              </span>
              <span className="w-1 h-[1px] bg-white/30" />
            </div>
            <div className="flex items-center gap-0.5 -mr-0.5">
              <span className="text-[7px] font-mono text-slate-400/80 leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                0m
              </span>
              <span className="w-1.5 h-[1px] bg-white/40" />
            </div>
          </div>

          {/* Combined Dinosaur Height Segment Overlaid on the Same Thin Line */}
          <div
            className="absolute bottom-0 right-0.5 w-[3px] rounded-full bg-gradient-to-t from-emerald-500 via-emerald-400 to-teal-200 shadow-[0_0_6px_rgba(16,185,129,0.75)] transition-all duration-300"
            style={{ height: `${dinoBarPct}%` }}
          >
            {/* Dinosaur Height Marker Tick & Label at Top of Line */}
            <div className="absolute -top-2 right-1.5 flex items-center gap-1 whitespace-nowrap">
              <span className="text-[9px] font-mono font-black text-emerald-300 leading-none tabular-nums drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]">
                {dinoHeightM}m
              </span>
              <span className="w-2.5 h-[1.5px] bg-emerald-300 shadow-[0_0_4px_rgba(52,211,153,0.9)]" />
            </div>
          </div>
        </div>

        {/* Proportional 1.8m Human Silhouette Adjusted to the Same Scale Line */}
        <div className="h-full flex flex-col justify-end items-center">
          <div
            className="relative flex flex-col items-center justify-end transition-all duration-300"
            style={{ height: `${humanBarPct}%` }}
          >
            <span className="text-[8px] font-mono font-bold text-sky-300 leading-none mb-0.5 tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
              1.8m
            </span>
            <svg
              viewBox="0 0 24 64"
              className="h-full w-auto overflow-visible drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]"
              fill="none"
            >
              {/* Human Head */}
              <circle cx="12" cy="7" r="4.8" fill="#38bdf8" fillOpacity="0.88" />
              {/* Neck & Torso */}
              <path
                d="M7.2 14 C7.2 13, 16.8 13, 16.8 14 L15.8 34 L8.2 34 Z"
                fill="#38bdf8"
                fillOpacity="0.85"
              />
              {/* Left & Right Arms */}
              <rect x="3.8" y="14.5" width="2.6" height="17" rx="1.3" fill="#7dd3fc" fillOpacity="0.8" />
              <rect x="17.6" y="14.5" width="2.6" height="17" rx="1.3" fill="#7dd3fc" fillOpacity="0.8" />
              {/* Left & Right Legs */}
              <rect x="8.2" y="34" width="3.2" height="29" rx="1.4" fill="#38bdf8" fillOpacity="0.88" />
              <rect x="12.6" y="34" width="3.2" height="29" rx="1.4" fill="#38bdf8" fillOpacity="0.88" />
            </svg>
          </div>
        </div>
      </div>

      {isLoadingModel && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-emerald-300/90 animate-pulse drop-shadow">
            Loading {subspecies}...
          </span>
        </div>
      )}
    </div>
  );
};
