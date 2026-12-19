import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Thermometer, CloudRain, Droplet, Lock, Beef, RotateCcw, Eye, EyeOff, Wind, Ear, Brain, Shield, Target, Play, Square, RefreshCw, Trash2, Server, Save, LogIn, LogOut, Maximize, Minimize, Heart, Activity, Menu, Video, Gift, UserPlus, Zap, Users, Volume2, VolumeX, BrainCircuit, Dna, X, Download, Copy, CheckCircle2, Radio, Share2, Bone, Droplets, ShieldAlert, Sparkles, Waves, Flame, Check, Skull, MapPin, Globe, Compass, BookOpen, Layers, Clock, ArrowUpDown, TrendingUp, GitCommit, ZoomIn, ZoomOut, Trophy } from 'lucide-react';
import { DreamcatcherDNA } from './components/DreamcatcherDNA';
import { DreamcatcherInspectorModal } from './components/DreamcatcherInspectorModal';
import { DreamcatcherDNASystem, DREAMCATCHER_LOCI } from './lib/dreamcatcherDNA';
import { audioSystem } from './lib/audio';
import { DreamcatcherRarityStamp, DinoDNA } from './components/DreamcatcherRarityStamp';
import { GameState, initializeBoard, updateEcosystem, getServerNow, isDinoPlayerControlled, archivePackGroup } from './lib/ecosystem';
import { renderEcosystem } from './lib/renderer';
import { db, auth, handleFirestoreError, OperationType, testConnection } from './lib/firebase';
import { doc, getDoc, setDoc, onSnapshot } from 'firebase/firestore';
import { GoogleAuthProvider, signInWithPopup, onAuthStateChanged } from 'firebase/auth';
import { GRID_SIZE } from './constants';
import { sysLogger, FatalCrashReport } from './lib/logger';
import { Dino, MutationLogEntry } from './types';
import { SCIENTIFIC_NAMES, normalizeSubspecies, cleanDinoName, getScientificName } from './lib/dinoNames';
import { findPaleoEntry, getPaleoDefaults, DINOSAUR_DB } from './lib/paleoData';
import { MutationSystem } from './lib/mutationSystem';
import { EventSlideshow, EcosystemEvent } from "./components/EventSlideshow";
import { MajorEventOverlay } from "./components/MajorEventOverlay";
import { ThreeMapOverlay } from "./components/ThreeMapOverlay";
import {
  applyActionToSimulation,
  sendViewerAction,
  getPublicJoinLink,
  getPublicShareOrigin,
  getQrCodeImageUrl,
  CANONICAL_SIM_ID,
  connectMultiplayerWebSocket,
  fetchServerDiagnostics,
  reportClientDiagnosticToServer,
  hydrateIncomingSnapshotStaticMeta,
  sendServerControlViaWsOrHttp,
  toggleServerDiagnosticsViaWsOrHttp,
} from "./lib/viewerSync";
import { AUTHORIZED_HOST_EMAIL } from "./lib/sponsorSystem";
import { preloadCommonModels } from "./lib/ModelManager";
import { loadSprites } from "./lib/tileCache";
import {
  subscribePhoneVisualCache,
  cacheAllVisualAssetsToPhone,
  getPhoneVisualCacheStatus,
  PhoneVisualCacheStatus,
} from "./lib/assetCache";
import { validateEcosystemCharacters } from "./lib/ModelValidator";
import { DemographicsPanel } from "./components/DemographicsPanel";
import { WeatherEffectsOverlay } from "./components/WeatherEffectsOverlay";
import { HeadlessRunnerModal } from "./components/HeadlessRunnerModal";
import { TikTokLiveOverlay, TikTokLiveHubModal } from "./components/TikTokLiveOverlay";
import { SponsorLiveController } from "./components/SponsorLiveController";
import { SponsorLeaderboardModal } from "./components/SponsorLeaderboardModal";
import { DesignDocModal } from "./components/DesignDocModal";
import { ServerDiagnosticsModal, ServerDiagnosticsData } from "./components/ServerDiagnosticsModal";
import { downloadDesignDocumentMd } from "./lib/designDocContent";
import { CharacterFocusCard } from "./components/CharacterFocusCard";
import { SafariFullscreenBanner } from "./components/SafariFullscreenBanner";
import {
  syncSafariViewportVariables,
  toggleSafariFullscreen,
  detectSafariEnvironment,
} from "./lib/safariFullscreen";
import {
  executeIntervention,
  dispatchSurvivalCharacterAction,
  interpolateRemoteDinos,
  reconcileClientPredictionWithServer,
  InterventionType,
  SurvivalCharacterActionType,
} from "./lib/liveEventProcessor";
import {
  TikTokBroadcastState,
  INITIAL_TIKTOK_BROADCAST_STATE,
  processIncomingTikTokEvent,
  TikTokLiveEvent,
} from "./lib/tiktokLiveClient";


const getDnaClass = (val: number | undefined) => {
  const v = val ?? 1.0;
  if (v >= 1.5) return 'text-[#a855f7] font-bold drop-shadow-[0_0_2px_rgba(168,85,247,0.8)]'; 
  if (v >= 1.25) return 'text-[#3b82f6] font-bold'; 
  if (v >= 1.1) return 'text-[#22c55e] font-semibold'; 
  if (v <= 0.7) return 'text-[#ef4444] animate-pulse font-bold'; 
  if (v <= 0.99) return 'text-[#9ca3af]'; 
  return 'text-white'; 
};

const ecosystemStateReplacer = (key: string, value: any) => {
  if (key === 'exploredGrid' || key === 'currentSenses') return undefined;
  return value;
};

/**
 * Fast, single-pass DTO mappers for 900ms live snapshot broadcasts.
 * Avoids expensive double JSON.parse(JSON.stringify(...)) cloning on the main thread
 * and strips heavy AI brain weight arrays, pathfinding arrays, and sense buffers.
 */
function serializeDinoSnapshotDTO(d: Dino): Partial<Dino> & Record<string, any> {
  return {
    id: d.id,
    name: d.name,
    species: d.species,
    subspecies: d.subspecies,
    x: Number(d.x.toFixed(3)),
    y: Number(d.y.toFixed(3)),
    vx: d.vx ? Number(d.vx.toFixed(3)) : 0,
    vy: d.vy ? Number(d.vy.toFixed(3)) : 0,
    heading: d.heading,
    speed: d.speed,
    size: d.size,
    tier: d.tier,
    role: d.role,
    isMatriarch: d.isMatriarch,
    gestation: d.gestation,
    waitingToLayEgg: (d as any).waitingToLayEgg,
    packId: d.packId,
    packHue: d.packHue,
    packPattern: d.packPattern,
    health: d.health,
    maxHealth: d.maxHealth,
    stamina: d.stamina,
    maxStamina: d.maxStamina,
    hunger: d.hunger,
    thirst: d.thirst,
    age: d.age,
    maxAge: d.maxAge,
    damage: d.damage,
    state: d.state,
    dead: d.dead,
    supporter: d.supporter,
    isLiveControlled: d.isLiveControlled,
    possessedByControllerId: d.possessedByControllerId,
    playerControlledUntil: d.playerControlledUntil,
    playerInputVx: d.playerInputVx ? Number(d.playerInputVx.toFixed(4)) : 0,
    playerInputVy: d.playerInputVy ? Number(d.playerInputVy.toFixed(4)) : 0,
    lastRpcSequence: (d as any).lastRpcSequence,
    isPlayerRunning: d.isPlayerRunning,
    runMomentum: d.runMomentum,
    isNapping: d.isNapping,
    isCrouchWalking: d.isCrouchWalking,
    actionTimer: d.actionTimer,
    attackCooldown: d.attackCooldown,
    facing: d.facing,
    causeOfDeath: (d as any).causeOfDeath,
    killedBy: (d as any).killedBy,
    bleedStacks: d.bleedStacks,
    anatomicalDamage: d.anatomicalDamage,
    grabTargetId: d.grabTargetId,
    grabbedById: d.grabbedById,
    grappleStage: d.grappleStage,
    grappleTargetZone: d.grappleTargetZone,
    grappleShakeCount: d.grappleShakeCount,
    carriedCorpse: d.carriedCorpse,
    actionCooldowns: d.actionCooldowns,
    sniffActiveUntil: d.sniffActiveUntil,
    isChargingHeavyAttack: (d as any).isChargingHeavyAttack,
    heavyAttackCharge: (d as any).heavyAttackCharge,
    kills: d.kills,
    dnaShardsHarvested: d.dnaShardsHarvested,
    nestCoopScore: d.nestCoopScore,
    extractionReady: d.extractionReady,
    sessionSpawnTime: d.sessionSpawnTime,
    expMultiplier: d.expMultiplier,
    homeNest: d.homeNest,
    boneDensity: d.boneDensity,
    olfactoryReceptor: d.olfactoryReceptor,
    metabolicEfficiency: d.metabolicEfficiency,
    maxSprintSpeed: d.maxSprintSpeed,
    turningAgility: d.turningAgility,
    jawTensionThreshold: d.jawTensionThreshold,
    staminaDecayRate: d.staminaDecayRate,
    packCohesionAffinity: d.packCohesionAffinity,
  };
}

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);
  const [user, setUser] = useState<any>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [clientModeForced, setClientModeForced] = useState(false);
  const [authErrorMsg, setAuthErrorMsg] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [fatalCrash, setFatalCrash] = useState<FatalCrashReport | null>(null);
  const [crashCopied, setCrashCopied] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const isMutedRef = useRef(false);

  useEffect(() => {
    return sysLogger.onFatalCrash((report) => {
      setFatalCrash(report);
    });
  }, []);
  useEffect(() => { isMutedRef.current = isMuted; }, [isMuted]);
  
  useEffect(() => {
    const handleGesture = () => {
      if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume();
      }
      audioSystem.init();
    };
    window.addEventListener('click', handleGesture);
    window.addEventListener('touchstart', handleGesture);
    window.addEventListener('keydown', handleGesture);
    return () => {
      window.removeEventListener('click', handleGesture);
      window.removeEventListener('touchstart', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
  }, []);

  const [phoneCacheStatus, setPhoneCacheStatus] = useState<PhoneVisualCacheStatus>(getPhoneVisualCacheStatus());
  const hasManualResetRef = useRef<boolean>(false);

  useEffect(() => {
    loadSprites();
    preloadCommonModels();
    const unsubCache = subscribePhoneVisualCache((status) => {
      setPhoneCacheStatus((prev) =>
        prev.supported === status.supported &&
        prev.persisted === status.persisted &&
        prev.cachedCount === status.cachedCount &&
        prev.totalAssets === status.totalAssets &&
        prev.cachedBytes === status.cachedBytes &&
        prev.isCaching === status.isCaching
          ? prev
          : { ...status }
      );
    });
    return () => unsubCache();
  }, []);
  
  const urlParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : new URLSearchParams();
  const simParam = urlParams.get('sim');
  const modeParam = urlParams.get('mode');
  const isPlayJoinMode =
    modeParam === 'play' ||
    modeParam === 'controller' ||
    urlParams.get('join') === '1' ||
    urlParams.get('controller') === '1';
  const isViewerMode = modeParam === 'viewer' || urlParams.get('viewer') === 'true' || isPlayJoinMode || Boolean(simParam);
  const [showSponsorController, setShowSponsorController] = useState<boolean>(isPlayJoinMode);

  const isAuthorizedHost = Boolean(
    user?.email &&
    user.email.toLowerCase() === AUTHORIZED_HOST_EMAIL &&
    !isPlayJoinMode &&
    !clientModeForced
  );
  const isAuthorizedHostRef = useRef<boolean>(false);
  useEffect(() => {
    isAuthorizedHostRef.current = isAuthorizedHost;
  }, [isAuthorizedHost]);

  const [focusedDinoData, setFocusedDinoData] = useState<Partial<Dino> & { 
    growthProgress?: number; 
    overallProgress?: number; 
    focusTimer?: number; 
    focusLocked?: boolean; 
    hungerThreshold?: number; 
    thirstThreshold?: number; 
    priorityThought?: string; 
    roleTitle?: string; 
    roleObjective?: string;
    incubationProgress?: number;
    stamina?: number;
    maxStamina?: number;
    isNapping?: boolean;
    isCrouchWalking?: boolean;
    bleedStacks?: number;
    grabTargetId?: string;
    grabbedById?: string;
  }>({});
  const [uiHidden, setUiHidden] = useState(false);
  const uiHiddenRef = useRef(false);
  useEffect(() => { uiHiddenRef.current = uiHidden; }, [uiHidden]);
  const [neuroHidden, setNeuroHidden] = useState(true);
  const [activeCardTab, setActiveCardTab] = useState(0);
  const [showPaleoModal, setShowPaleoModal] = useState(false);
  const [showSensesPanel, setShowSensesPanel] = useState(false);
  const [majorEvent, setMajorEvent] = useState<EcosystemEvent | null>(null);
  const touchStartX = useRef<number | null>(null);

  // Manual Camera Drag & Pinch-to-Zoom refs
  const cameraDragRef = useRef<{ startX: number; startY: number; lastX: number; lastY: number; active: boolean; hasMoved: boolean } | null>(null);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent | React.MouseEvent) => {
      const clientX = 'touches' in e ? e.touches[0].clientX : (e as React.MouseEvent).clientX;
      touchStartX.current = clientX;
  };

  const handleTouchEnd = (e: React.TouchEvent | React.MouseEvent) => {
      if (touchStartX.current === null) return;
      const clientX = 'changedTouches' in e ? e.changedTouches[0].clientX : (e as React.MouseEvent).clientX;
      const diff = touchStartX.current - clientX;
      
      if (diff > 40) {
          setActiveCardTab(prev => (prev + 1) % 5);
      } else if (diff < -40) {
          setActiveCardTab(prev => (prev === 0 ? 4 : prev - 1));
      }
      touchStartX.current = null;
  };
  const [showTraitsPopover, setShowTraitsPopover] = useState(false);
  const [showDreamcatcherModal, setShowDreamcatcherModal] = useState(false);
  const [traitsPopoverTab, setTraitsPopoverTab] = useState<'sequencing' | 'mutations'>('sequencing');
  const [mutationStageFilter, setMutationStageFilter] = useState<string>('all');
  const [mutationSortOrder, setMutationSortOrder] = useState<'chrono' | 'reverse'>('reverse');
  const [eventLogs, setEventLogs] = useState<any[]>([]);
  const [packStats, setPackStats] = useState<any[]>([]);
  const [deceasedDinos, setDeceasedDinos] = useState<any[]>([]);
  const [demographicsTab, setDemographicsTab] = useState<'all' | 'herds' | 'packs' | 'flights' | 'pods'>('all');
  const [menuOpen, setMenuOpen] = useState(false);
  const [packSummaryOpen, setPackSummaryOpen] = useState(false);
  const [showEggModal, setShowEggModal] = useState(false);
  const [tiktokInput, setTiktokInput] = useState('');
  const [showShareModal, setShowShareModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [showHeadlessModal, setShowHeadlessModal] = useState<boolean>(false);
  const [tiktokBroadcast, setTiktokBroadcast] = useState<TikTokBroadcastState>(INITIAL_TIKTOK_BROADCAST_STATE);
  const [showTikTokHubModal, setShowTikTokHubModal] = useState<boolean>(false);
  const [showLeaderboardModal, setShowLeaderboardModal] = useState<boolean>(false);
  const [showDesignDocModal, setShowDesignDocModal] = useState<boolean>(false);
  const [showServerDiagnosticsModal, setShowServerDiagnosticsModal] = useState<boolean>(false);
  const [serverDiagnosticsEnabled, setServerDiagnosticsEnabled] = useState<boolean>(true);
  const [latestDiagnosticsSummary, setLatestDiagnosticsSummary] = useState<{
    actualTickRateHz: number;
    avgTickDurationMs: number;
    warnCount: number;
    errorCount: number;
  }>({
    actualTickRateHz: 60,
    avgTickDurationMs: 1.2,
    warnCount: 0,
    errorCount: 0,
  });
  const [isVerticalStreamMode, setIsVerticalStreamMode] = useState<boolean>(false);
  const [showTikTokOverlays, setShowTikTokOverlays] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [showSafariFsBanner, setShowSafariFsBanner] = useState<boolean>(false);
  const [safariEnv, setSafariEnv] = useState(() => detectSafariEnvironment());
  const [viewportHeight, setViewportHeight] = useState<number>(typeof window !== 'undefined' ? window.innerHeight : 800);

  useEffect(() => {
    const syncViewportAndFs = () => {
      const metrics = syncSafariViewportVariables();
      setIsFullscreen((prev) => (prev === metrics.isFullscreen ? prev : metrics.isFullscreen));
      setViewportHeight((prev) => (prev === metrics.height ? prev : metrics.height));
      const nextEnv = detectSafariEnvironment();
      setSafariEnv((prev) =>
        prev.isSafari === nextEnv.isSafari &&
        prev.isIOS === nextEnv.isIOS &&
        prev.isIPhone === nextEnv.isIPhone &&
        prev.isIPad === nextEnv.isIPad &&
        prev.isStandalone === nextEnv.isStandalone &&
        prev.isInIframe === nextEnv.isInIframe
          ? prev
          : nextEnv
      );
      if (metrics.isNativeFullscreen || metrics.isStandalone) {
        setShowSafariFsBanner((prev) => (prev ? false : prev));
      }
    };

    syncViewportAndFs();
    const delayedSync = () => setTimeout(syncViewportAndFs, 120);

    window.addEventListener('resize', syncViewportAndFs);
    window.addEventListener('orientationchange', delayedSync);
    document.addEventListener('fullscreenchange', syncViewportAndFs);
    document.addEventListener('webkitfullscreenchange', syncViewportAndFs);
    document.addEventListener('mozfullscreenchange', syncViewportAndFs);
    document.addEventListener('MSFullscreenChange', syncViewportAndFs);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncViewportAndFs);
      window.visualViewport.addEventListener('scroll', syncViewportAndFs);
    }

    return () => {
      window.removeEventListener('resize', syncViewportAndFs);
      window.removeEventListener('orientationchange', delayedSync);
      document.removeEventListener('fullscreenchange', syncViewportAndFs);
      document.removeEventListener('webkitfullscreenchange', syncViewportAndFs);
      document.removeEventListener('mozfullscreenchange', syncViewportAndFs);
      document.removeEventListener('MSFullscreenChange', syncViewportAndFs);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', syncViewportAndFs);
        window.visualViewport.removeEventListener('scroll', syncViewportAndFs);
      }
    };
  }, []);

  const maxDropdownHeight = Math.max(280, viewportHeight - (isFullscreen ? 68 : 82));

  const showFeedback = (msg: string) => {
    setActionFeedback(msg);
    setTimeout(() => setActionFeedback(null), 2400);
  };
  const [isRecordingUI, setIsRecordingUI] = useState(false);
  const [envStatus, setEnvStatus] = useState({ weather: 'CLEAR', season: 'SPRING', temp: 15, hum: 40, todStr: '08:00', timeOfDay: 8 });
  const [zoomLevel, setZoomLevel] = useState<number>(5.0);
  const [isManualZoom, setIsManualZoom] = useState<boolean>(false);
  const isManualZoomRef = useRef<boolean>(false);
  const [uvVisionMode, setUvVisionMode] = useState<'AUTO' | 'ON' | 'OFF'>('OFF');
  const [serverOnline, setServerOnline] = useState<boolean>(true);
  const serverOnlineRef = useRef<boolean>(true);
  const [serverSleeping, setServerSleeping] = useState<boolean>(false);
  const serverSleepingRef = useRef<boolean>(false);
  const [isServerControlBusy, setIsServerControlBusy] = useState<boolean>(false);
  const isLoadingWorldRef = useRef<boolean>(false);
  const hasCompletedInitialWorldLoadRef = useRef<boolean>(false);
  const [worldLoadState, setWorldLoadState] = useState<{
    loading: boolean;
    stage: string;
    progressPct: number;
    bytesLoaded: number;
    totalBytes: number;
    speedKbps: number;
    etaSeconds: number | null;
    elapsedSec: number;
    error: string | null;
  }>({
    loading: true,
    stage: 'Loading saved cache & connecting to server...',
    progressPct: 12,
    bytesLoaded: 0,
    totalBytes: 48000,
    speedKbps: 0,
    etaSeconds: null,
    elapsedSec: 0,
    error: null,
  });

  const handleZoomChange = (newZoom: number) => {
    const clamped = Math.max(1.0, Math.min(30.0, Math.round(newZoom * 10) / 10));
    gameState.current.manualZoom = clamped;
    gameState.current.zoom = clamped;
    if (clamped <= 1.35) {
      gameState.current.cameraX = GRID_SIZE / 2;
      gameState.current.cameraY = GRID_SIZE / 2;
      gameState.current.isManualCamera = false;
    }
    isManualZoomRef.current = true;
    setIsManualZoom(true);
    setZoomLevel(clamped);
  };

  const handleResetAutoZoom = () => {
    gameState.current.manualZoom = null;
    isManualZoomRef.current = false;
    setIsManualZoom(false);
    const z = Math.max(1.0, Math.min(30.0, Math.round(gameState.current.zoom * 10) / 10));
    setZoomLevel(z);
  };

  const toggleUvVisionMode = () => {
    const next: 'AUTO' | 'ON' | 'OFF' = uvVisionMode === 'AUTO' ? 'ON' : uvVisionMode === 'ON' ? 'OFF' : 'AUTO';
    setUvVisionMode(next);
    gameState.current.uvVisionMode = next;
    showFeedback(`UV Vision: ${next}`);
  };
  
  const gameState = useRef<GameState>({
    uvVisionMode: 'OFF',
    activeSenses: { sight: true, smell: false, hearing: false },
    grid: [], eggs: [], dinos: [], prey: [], critters: [], burrows: [], hazards: [], shockwaves: [], footprints: [], scentMarks: [], waterPools: [], trails: [], nests: [],
    logs: [], history: [], focusedId: '', focusTimer: 0, focusLocked: false, historyTimer: 0, initialized: false, weather: 'CLEAR', weatherTimer: 1800, isRecording: false,
    season: 'SPRING', seasonTimer: 18000, timeOfDay: 8, trees: [], rocks: [], clouds: [], fishes: [], combatTexts: [], tiktokSupporterQueue: ['@jurassic_fan', '@dino_explorer'],
    temperature: 15, humidity: 40, speedMultiplier: 1.0, isHeadless: false, generation: 1, topMatriarchLineage: 'Gen 1 Alpha', fitnessGraph: [], ticks: 0, recordingTime: 0,
    zoom: 5.0, cameraX: GRID_SIZE / 2, cameraY: GRID_SIZE / 2, baseTw: 32, CANVAS_W: 1080, CANVAS_H: 1920, migrationPath: []
  });

  const audioCtxRef = useRef<AudioContext | null>(null);
  
  const playSound = (type: string, x: number, y: number) => {
    if (isMutedRef.current) return;
    const st = gameState.current;
    const focused = st.focusedId ? st.dinos.find((d) => d.id === st.focusedId) : null;
    const refX = focused ? focused.x : st.cameraX || GRID_SIZE / 2;
    const refY = focused ? focused.y : st.cameraY || GRID_SIZE / 2;
    const dx = Number.isFinite(x) ? x - refX : 0;
    const dy = Number.isFinite(y) ? y - refY : 0;
    const dist = Math.hypot(dx, dy);
    const isShortRangeFoley =
      type.startsWith('footstep') ||
      type === 'eat' ||
      type === 'eat_soft' ||
      type === 'eat_meat' ||
      type === 'drink' ||
      type === 'splash';
    const maxHearDist = isShortRangeFoley ? 14 : 46;
    if (dist > maxHearDist) return;
    const pan = Math.max(-1, Math.min(1, dx / Math.max(8, maxHearDist * 0.45)));
    const vol = Math.max(0.06, Math.min(1.0, 1.0 - dist / (maxHearDist + 2)));
    audioSystem.playSound(type, pan, vol);
  };
  (window as any).__playSound = playSound;
  
  const lastLogDedupeRef = useRef<Map<string, number>>(new Map());

  const addLog = (msg: string, type: 'info' | 'warn' | 'alert' | 'success' = 'info', eventData?: any) => {
    if (!msg) return;

    // Strictly filter Notification HUD so ONLY big events are shown!
    const isBigNotificationEvent =
      eventData?.type === 'death' ||
      eventData?.type === 'disaster' ||
      msg.includes('💀') ||
      msg.includes('SUCCESSION:') ||
      msg.includes('EXTINCTION') ||
      msg.includes('LIVE POSSESSION') ||
      msg.includes('SPONSOR JOINED LIVE') ||
      msg.includes('NEST CO-OP') ||
      msg.includes('EXTRACTION') ||
      msg.includes('Intervention:') ||
      msg.includes('Meteor') ||
      msg.includes('Monsoon') ||
      msg.includes('Lightning') ||
      msg.includes('Tornado') ||
      msg.includes('Hyper-Evolution') ||
      msg.includes('sponsored') ||
      msg.includes('TikTok') ||
      msg.includes('Ecosystem reset');

    if (!isBigNotificationEvent) {
      return;
    }

    const nowMs = Date.now();
    const dedupeKey = msg.replace(/\d+/g, '#').slice(0, 72);
    const prevTime = lastLogDedupeRef.current.get(dedupeKey) || 0;
    if (nowMs - prevTime < 8000) {
      return;
    }
    lastLogDedupeRef.current.set(dedupeKey, nowMs);

    const now = new Date();
    const timeString = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;
    gameState.current.logs.unshift({
      id: Math.random().toString(),
      time: timeString,
      message: msg,
      msg,
      type,
      timestamp: nowMs,
      createdAt: nowMs,
      eventData,
    });
    if (gameState.current.logs.length > 15) gameState.current.logs.pop();
  };

  const login = async () => {
    setAuthErrorMsg(null);
    try {
      const cred = await signInWithPopup(auth, new GoogleAuthProvider());
      const email = cred.user?.email?.toLowerCase() || '';
      if (email !== AUTHORIZED_HOST_EMAIL) {
        await auth.signOut();
        setAuthErrorMsg(
          'This Google account is not authorized to run the simulation server. Please sign in with the authorized host Google account.'
        );
      }
    } catch (e: any) {
      console.error(e);
      setAuthErrorMsg(e?.message || 'Google Sign-In failed.');
    }
  };

  const isSaving = useRef(false);
  const quotaExceeded = useRef(localStorage.getItem('quotaExceeded') === 'true');

  const isStateCompatibleWith64Grid = (
    mapSize: any,
    dinos: any[],
    waterPools?: any[]
  ): boolean => {
    if (mapSize !== GRID_SIZE) return false;
    const cx = GRID_SIZE / 2;
    const cy = GRID_SIZE / 2;
    if (Array.isArray(waterPools) && waterPools.length > 0) {
      const hasOutOfBoundsPool = waterPools.some(
        (wp: any) =>
          !wp ||
          typeof wp.x !== 'number' ||
          typeof wp.y !== 'number' ||
          Math.hypot(wp.x - cx, wp.y - cy) > GRID_SIZE / 2 - 8
      );
      if (hasOutOfBoundsPool) return false;
    }
    const hasOutOfBoundsDino = dinos.some(
      (d: any) =>
        !d ||
        typeof d.x !== 'number' ||
        typeof d.y !== 'number' ||
        d.x < 1 ||
        d.x >= GRID_SIZE - 1 ||
        d.y < 1 ||
        d.y >= GRID_SIZE - 1
    );
    if (hasOutOfBoundsDino) return false;
    return true;
  };

  const saveToLocalStorage = () => {
    if (!gameState.current.initialized || !isAuthorizedHostRef.current) return;
    try {
      const payload = {
        mapSize: GRID_SIZE,
        dinos: gameState.current.dinos,
        eggs: gameState.current.eggs,
        hazards: gameState.current.hazards,
        waterPools: gameState.current.waterPools,
        generation: gameState.current.generation || 1,
        topMatriarchLineage: gameState.current.topMatriarchLineage || '',
        fitnessGraph: gameState.current.fitnessGraph || [],
        updatedAt: Date.now()
      };
      localStorage.setItem('dino_sim_local_state_v64', JSON.stringify(payload, ecosystemStateReplacer));
    } catch (e) {
      // Ignore quota errors in localStorage
    }
  };

  const sanitizeNestEggs = (rawEggs: any[], maxPerNest = 2): any[] => {
    if (!Array.isArray(rawEggs)) return [];
    const countsByPack = new Map<string, number>();
    const result: any[] = [];
    for (const egg of rawEggs) {
      if (!egg || typeof egg !== 'object') continue;
      if (
        typeof egg.x === 'number' &&
        typeof egg.y === 'number' &&
        (egg.x < 1 || egg.x >= GRID_SIZE - 1 || egg.y < 1 || egg.y >= GRID_SIZE - 1)
      ) {
        continue;
      }
      const key = String(egg.packId || egg.subspecies || `${Math.round(egg.x || 0)}_${Math.round(egg.y || 0)}`);
      const count = countsByPack.get(key) || 0;
      if (count >= maxPerNest) continue;
      countsByPack.set(key, count + 1);
      // Ensure organic 30s-60s timer if legacy timer was around 100
      const timer = typeof egg.timer === 'number' && egg.timer > 200
        ? egg.timer
        : 1800 + Math.floor(Math.random() * 1801);
      const maxTimer = typeof egg.maxTimer === 'number' && egg.maxTimer >= timer
        ? egg.maxTimer
        : Math.max(timer, 1800);
      result.push({
        ...egg,
        timer,
        maxTimer,
      });
    }
    return result;
  };

  const loadFromLocalStorage = (): boolean => {
    try {
      localStorage.removeItem('dino_sim_local_state');
      const raw = localStorage.getItem('dino_sim_local_state_v64');
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.dinos) || data.dinos.length === 0) return false;

      // Validate dinosaurs to guard against corrupted or legacy 128x128 localStorage data
      const validDinos = data.dinos.filter((d: any) => 
        d && typeof d === 'object' && 
        typeof d.x === 'number' && isFinite(d.x) &&
        typeof d.y === 'number' && isFinite(d.y) &&
        d.id && d.species && d.subspecies
      );
      if (validDinos.length === 0) return false;
      if (!isStateCompatibleWith64Grid(data.mapSize, validDinos, data.waterPools)) {
        localStorage.removeItem('dino_sim_local_state_v64');
        return false;
      }

      initializeBoard(gameState.current, { playSound, addLog });
      const freshDefendersBySub = new Map<string, any>();
      for (const fd of gameState.current.dinos) {
        if (fd.role === 'defender' && !fd.isMatriarch && fd.subspecies) {
          freshDefendersBySub.set(fd.subspecies, fd);
        }
      }
      gameState.current.dinos = validDinos;
      gameState.current.eggs = sanitizeNestEggs(data.eggs, 2);
      if (Array.isArray(data.hazards)) gameState.current.hazards = data.hazards;
      if (Array.isArray(data.waterPools) && data.waterPools.length > 0) gameState.current.waterPools = data.waterPools;
      if (typeof data.generation === 'number') gameState.current.generation = data.generation;
      if (data.topMatriarchLineage) gameState.current.topMatriarchLineage = data.topMatriarchLineage;
      if (Array.isArray(data.fitnessGraph)) gameState.current.fitnessGraph = data.fitnessGraph;

      for (const d of gameState.current.dinos) {
        if (!d.health || isNaN(d.health)) d.health = 100;
        if (!d.maxHealth || isNaN(d.maxHealth)) d.maxHealth = 100;
        if (d.hunger === undefined || isNaN(d.hunger)) d.hunger = 80;
        if (d.thirst === undefined || isNaN(d.thirst)) d.thirst = 80;
        if (!d.state) d.state = 'idle';
      }

      // Ensure every nest/pack with a Matriarch has at least 1 adult Defender so the Matriarch can hunt for Hatchlings & Juveniles
      const matriarchs = gameState.current.dinos.filter(d => d.isMatriarch && d.health > 0 && !d.dead);
      for (const mat of matriarchs) {
        const hasDefender = gameState.current.dinos.some(
          d => d.packId === mat.packId && d.role === 'defender' && !d.isMatriarch && d.health > 0 && !d.dead
        );
        if (!hasDefender) {
          const templateDef = freshDefendersBySub.get(mat.subspecies || '');
          const nestPos = mat.homeNest || { x: mat.x, y: mat.y };
          gameState.current.dinos.push({
            ...(templateDef || mat),
            id: `def_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            name: templateDef?.name || 'Vanguard',
            x: nestPos.x + 0.6,
            y: nestPos.y + 0.6,
            tier: 'adult',
            role: 'defender',
            isMatriarch: false,
            packId: mat.packId,
            packHue: mat.packHue,
            packPattern: mat.packPattern,
            homeNest: { x: nestPos.x, y: nestPos.y },
            size: (mat.size || 1.0) * 0.88,
            health: mat.maxHealth || 100,
            maxHealth: mat.maxHealth || 100,
            hunger: 95,
            thirst: 95,
            thought: 'Standing guard at the nest so the Matriarch can hunt for the young.',
            state: 'idle',
          });
        }
      }

      if (!gameState.current.focusedId || !gameState.current.dinos.some(d => d.id === gameState.current.focusedId)) {
        gameState.current.focusedId = validDinos[0].id;
        gameState.current.cameraX = validDinos[0].x;
        gameState.current.cameraY = validDinos[0].y;
      }

      addLog('Simulation restored from local backup.', 'success');
      return true;
    } catch (e) {
      return false;
    }
  };

  const saveSimulation = async (manual = false) => {
    if (!gameState.current.initialized || !isAuthorizedHostRef.current) return;
    // Always persist to local storage first on the authorized host
    saveToLocalStorage();

    if (
      !user ||
      !user.uid ||
      user.email?.toLowerCase() !== AUTHORIZED_HOST_EMAIL ||
      isSaving.current ||
      quotaExceeded.current
    ) {
      return;
    }
    isSaving.current = true;
    try {
      const dinosStr = JSON.stringify(gameState.current.dinos || [], ecosystemStateReplacer);
      const eggsStr = JSON.stringify(gameState.current.eggs || [], ecosystemStateReplacer);
      const hazardsStr = JSON.stringify((gameState.current.hazards || []).slice(0, 60));
      const waterPoolsStr = JSON.stringify(gameState.current.waterPools || []);
      const fitnessGraphStr = JSON.stringify((gameState.current.fitnessGraph || []).slice(-120));
      const payload = {
        userId: String(user.uid).slice(0, 128),
        hostEmail: AUTHORIZED_HOST_EMAIL,
        mapSize: Number(GRID_SIZE) || 64,
        dinos: dinosStr.length <= 850000 ? dinosStr : JSON.stringify((gameState.current.dinos || []).slice(0, 50), ecosystemStateReplacer),
        eggs: eggsStr.length <= 850000 ? eggsStr : JSON.stringify((gameState.current.eggs || []).slice(0, 30), ecosystemStateReplacer),
        hazards: hazardsStr.length <= 850000 ? hazardsStr : '[]',
        waterPools: waterPoolsStr.length <= 850000 ? waterPoolsStr : '[]',
        generation: Number(gameState.current.generation) || 1,
        topMatriarchLineage: String(gameState.current.topMatriarchLineage || 'Gen 1 Alpha').slice(0, 200),
        fitnessGraph: fitnessGraphStr.length <= 850000 ? fitnessGraphStr : '[]',
        updatedAt: Date.now()
      };
      await setDoc(doc(db, 'simulations', CANONICAL_SIM_ID), payload);
      await setDoc(doc(db, 'simulations', user.uid), payload);
      if (manual) addLog('Simulation state saved to cloud.', 'success');
    } catch (err: any) {
      if (err.code === 'resource-exhausted' || (err.message && (err.message.includes('resource-exhausted') || err.message.includes('resource_exhausted') || err.message.includes('quota')))) {
         quotaExceeded.current = true;
         localStorage.setItem('quotaExceeded', 'true');
         addLog('Cloud sync paused (Daily quota limit reached). All progress saved locally.', 'warn');
      } else if (err.code === 'unavailable' || (err.message && (err.message.includes('unavailable') || err.message.includes('offline')))) {
         addLog('Cloud sync offline. All progress safely saved locally.', 'info');
      } else {
         handleFirestoreError(err, OperationType.UPDATE, `simulations/${CANONICAL_SIM_ID}`);
      }
    } finally {
      isSaving.current = false;
    }
  };

  const toggleFullscreen = async () => {
    const res = await toggleSafariFullscreen(containerRef.current, false);
    setIsFullscreen(res.isFullscreen);
    if (!res.isFullscreen) {
      setShowSafariFsBanner(false);
      showFeedback('Exited Full Screen');
      return;
    }
    if (res.safariTitleBarVisible && !res.isNativeFullscreen) {
      setShowSafariFsBanner(true);
    } else {
      setShowSafariFsBanner(false);
      showFeedback('Full Screen Active');
    }
  };

  const startRecording = () => {
    if (!canvasRef.current || gameState.current.isRecording) return;
    
    try {
        const stream = canvasRef.current.captureStream(30);
        let mimeType = 'video/webm;codecs=h264';
        if (!MediaRecorder.isTypeSupported(mimeType)) {
            mimeType = 'video/webm';
            if (!MediaRecorder.isTypeSupported(mimeType)) mimeType = 'video/mp4';
        }

        const mediaRecorder = new MediaRecorder(stream, { mimeType });
        const chunks: BlobPart[] = [];
        
        mediaRecorder.ondataavailable = (e) => {
            if (e.data.size > 0) chunks.push(e.data);
        };
        
        mediaRecorder.onstop = () => {
            const blob = new Blob(chunks, { type: mimeType });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.style.display = 'none';
            a.href = url;
            const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
            a.download = `alberta-crater-clip-${Date.now()}.${ext}`;
            document.body.appendChild(a);
            a.click();
            setTimeout(() => {
                document.body.removeChild(a);
                window.URL.revokeObjectURL(url);
            }, 100);
            gameState.current.isRecording = false;
            setIsRecordingUI(false);
            addLog('Clip saved & downloading!', 'success');
        };

        mediaRecorder.start();
        gameState.current.isRecording = true;
        gameState.current.recordingTime = 30;
        setIsRecordingUI(true);
        addLog('TikTok Event triggered! Recording 30s clip...', 'warn');

        let timeLeft = 30;
        const countdownInterval = setInterval(() => {
            timeLeft--;
            gameState.current.recordingTime = timeLeft;
            if (timeLeft <= 0) {
                clearInterval(countdownInterval);
                if (mediaRecorder.state === 'recording') mediaRecorder.stop();
                gameState.current.isRecording = false;
                setIsRecordingUI(false);
            }
        }, 1000);
    } catch (e) {
        addLog('Recording failed: ' + (e as Error).message, 'warn');
    }
  };

  const computePackStats = (state: GameState) => {
    const packs = new Map();
    for (const d of state.dinos) {
        if (!packs.has(d.packId)) packs.set(d.packId, { 
            packHue: d.packHue, 
            count: 0, 
            activeCount: 0, 
            species: d.species, 
            subspecies: d.subspecies,
            members: [],
            eggs: [],
            deceased: []
        });
        const p = packs.get(d.packId);
        p.count++;
        p.members.push({
            id: d.id,
            name: d.name,
            species: d.species,
            subspecies: d.subspecies,
            pattern: (d as any).pattern || (d as any).packPattern,
            role: d.role,
            tier: d.tier,
            health: d.health,
            maxHealth: d.maxHealth,
            hunger: d.hunger,
            thirst: d.thirst,
            state: d.state
        });
        if (['scout', 'hunter', 'defender'].includes(d.role) && d.state !== 'sleeping' && d.state !== 'idle') {
            p.activeCount++;
        }
    }
    for (const e of state.eggs) {
        if (!packs.has(e.packId)) {
            packs.set(e.packId, {
                packHue: e.packHue,
                count: 0,
                activeCount: 0,
                species: e.species,
                subspecies: (e as any).subspecies || (e.species === 'carnivore' ? 'Trex' : (e.species === 'piscivore' ? 'Pterodactylus' : 'Triceratops')),
                members: [],
                eggs: [],
                deceased: []
            });
        }
        const p = packs.get(e.packId);
        if (!p.eggs) p.eggs = [];
        p.eggs.push({
            id: e.id,
            name: e.supporter ? `Egg (${e.supporter})` : "Incubating Egg",
            supporter: e.supporter,
            species: e.species,
            subspecies: (e as any).subspecies || (e.species === 'carnivore' ? 'Trex' : (e.species === 'piscivore' ? 'Pterodactylus' : 'Triceratops')),
            timer: e.timer,
            packHue: e.packHue,
            x: e.x,
            y: e.y
        });
    }
    if (state.deceasedDinos && state.deceasedDinos.length > 0) {
        for (const dec of state.deceasedDinos) {
            const targetPackId = dec.packId || `archived_${dec.species}_${dec.subspecies}`;
            // Skip if this pack was already moved to archivedGroups
            if (state.archivedGroups?.some((ag) => ag.id === targetPackId)) continue;
            if (!packs.has(targetPackId)) {
                packs.set(targetPackId, {
                    packHue: dec.species === 'carnivore' ? 0 : (dec.species === 'piscivore' ? 200 : 120),
                    count: 0,
                    activeCount: 0,
                    species: dec.species,
                    subspecies: dec.subspecies,
                    members: [],
                    eggs: [],
                    deceased: []
                });
            }
            const p = packs.get(targetPackId);
            if (!p.deceased) p.deceased = [];
            p.deceased.push(dec);
        }
    }
    return Array.from(packs.entries()).map(([id, data]) => {
      const packNest = state.nests?.find((n) => n.packId === id);
      const hasLivingMatriarch = Boolean(
        data.members.some((m: any) => m.role === 'matriarch' || m.isMatriarch)
      );
      return {
        id,
        ...data,
        hasLivingMatriarch,
        matriarchDied: !hasLivingMatriarch || Boolean(packNest?.matriarchDied),
        nestExp: packNest ? Math.min(100, Math.round(packNest.nestExp || 0)) : 0,
        nestLevel: packNest?.nestLevel || 1,
        foodDeliveredCount: packNest?.foodDeliveredCount || 0,
        eggsHatchedCount: packNest?.eggsHatchedCount || 0,
      };
    });
  };

  const applyServerSnapshotToLocalState = (payload: any, data?: any, reqSentAt?: number) => {
    const st = gameState.current;
    const nextOnline =
      typeof payload?.serverOnline === 'boolean'
        ? payload.serverOnline
        : typeof data?.serverOnline === 'boolean'
          ? data.serverOnline
          : serverOnlineRef.current;
    (st as any).serverOnline = nextOnline;
    if (nextOnline !== serverOnlineRef.current) {
      serverOnlineRef.current = nextOnline;
      setServerOnline(nextOnline);
    }

    const nextSleeping =
      typeof payload?.serverSleeping === 'boolean'
        ? payload.serverSleeping
        : typeof data?.serverSleeping === 'boolean'
          ? data.serverSleeping
          : serverSleepingRef.current;
    (st as any).serverSleeping = nextSleeping;
    if (nextSleeping !== serverSleepingRef.current) {
      serverSleepingRef.current = nextSleeping;
      setServerSleeping(nextSleeping);
    }

    if (!payload || typeof payload !== 'object') return;

    if (typeof data?.serverNow === 'number' && typeof reqSentAt === 'number') {
      const rtt = Date.now() - reqSentAt;
      if (rtt >= 0 && rtt < 1000) {
        const rawOffset = Math.round(data.serverNow + rtt * 0.5 - Date.now());
        // Clamp offset to a safe window so device clock drift never produces 100+ second cooldown jumps
        st.serverClockOffsetMs = Math.max(-2500, Math.min(2500, rawOffset));
        st.lastServerSyncMs = Date.now();
      }
    }
    if (typeof data?.serverTick === 'number') {
      st.serverTickCount = data.serverTick;
    }
    if (typeof payload.ticks === 'number') {
      st.ticks = payload.ticks;
    }

    const nowSrv = getServerNow(st);
    const incomingResetId = Number(payload.resetId || data?.resetId || data?.snapshot?.resetId || 0);
    const currentResetId = Number((st as any).resetId || 0);
    let didJustReset = false;

    if (incomingResetId > 0) {
      if (currentResetId === 0) {
        (st as any).resetId = incomingResetId;
      } else if (incomingResetId !== currentResetId || (st as any).pendingResetSync === incomingResetId) {
        didJustReset = true;
        (st as any).pendingResetSync = 0;
        (st as any).resetId = incomingResetId;
        (st as any).localPossessedDinoId = '';
        st.dinos = [];
        st.eggs = [];
        st.prey = [];
        st.critters = [];
        st.fishes = [];
        st.bugs = [];
        st.hazards = [];
        st.combatTexts = [];
        st.vocals = [];
        st.shockwaves = [];
        st.footprints = [];
        st.scentMarks = [];
        st.trails = [];
        st.migratingHerd = undefined;
        st.focusedId = '';
        st.focusLocked = false;
        st.deceasedDinos = [];
        setDeceasedDinos([]);
        addLog('Ecosystem reset — synced fresh authoritative server world!', 'alert');
        const hasInlineWorldGrid = Array.isArray(data?.world?.grid) || Array.isArray(data?.grid);
        if (!hasInlineWorldGrid && !isLoadingWorldRef.current) {
          loadAuthoritativeWorldFromServer(false);
        }
      }
    }

    if (Array.isArray(payload.waterPools) && payload.waterPools.length > 0) {
      const sig = payload.waterPools.map((wp: any) => `${Math.round(wp.x)}_${Math.round(wp.y)}_${wp.radius}`).join('|');
      st.waterPools = payload.waterPools;
      if (sig !== (st as any).lastPoolsSig && Array.isArray(st.grid) && st.grid.length > 0) {
        (st as any).lastPoolsSig = sig;
        const center = GRID_SIZE / 2;
        const craterR = GRID_SIZE / 2 - 4;
        for (let gx = 1; gx < GRID_SIZE - 1; gx++) {
          for (let gy = 1; gy < GRID_SIZE - 1; gy++) {
            const tile = st.grid[gx]?.[gy];
            if (tile && tile.type === 'WATER' && Math.hypot(gx - center, gy - center) <= craterR) {
              tile.type = 'JUNGLE';
            }
          }
        }
        for (const pool of payload.waterPools) {
          const r = Math.ceil(pool.radius || 3);
          const minX = Math.max(1, Math.floor(pool.x - r));
          const maxX = Math.min(GRID_SIZE - 2, Math.ceil(pool.x + r));
          const minY = Math.max(1, Math.floor(pool.y - r));
          const maxY = Math.min(GRID_SIZE - 2, Math.ceil(pool.y + r));
          for (let gx = minX; gx <= maxX; gx++) {
            for (let gy = minY; gy <= maxY; gy++) {
              if (Math.hypot(gx - pool.x, gy - pool.y) <= (pool.radius || 3) && st.grid[gx]?.[gy]) {
                st.grid[gx][gy].type = 'WATER';
              }
            }
          }
        }
      }
    }

    if (Array.isArray(payload.tileUpdates) && Array.isArray(st.grid) && st.grid.length === GRID_SIZE) {
      for (const u of payload.tileUpdates) {
        const tile = st.grid[u.x]?.[u.y];
        if (tile) {
          if (u.type) tile.type = u.type;
          if (typeof u.z === 'number') tile.z = u.z;
          if (typeof u.grassStage === 'number') tile.grassStage = u.grassStage;
          if (typeof u.grassCalories === 'number') tile.grassCalories = u.grassCalories;
          if (typeof u.trampleWear === 'number') tile.trampleWear = u.trampleWear;
          if (Array.isArray(u.subTileWear)) tile.subTileWear = u.subTileWear;
          if (Array.isArray(u.subTileTypes)) tile.subTileTypes = u.subTileTypes;
        }
      }
    }

    if (payload.weather) st.weather = payload.weather;
    if (payload.season) st.season = payload.season;
    if (typeof payload.timeOfDay === 'number') st.timeOfDay = payload.timeOfDay;
    if (typeof payload.temperature === 'number') st.temperature = payload.temperature;
    if (typeof payload.humidity === 'number') st.humidity = payload.humidity;
    if (typeof payload.windSpeed === 'number') (st as any).windSpeed = payload.windSpeed;
    if (typeof payload.windGust === 'number') (st as any).windGust = payload.windGust;
    if (typeof payload.windDirection === 'number') (st as any).windDirection = payload.windDirection;
    if (typeof payload.generation === 'number') st.generation = payload.generation;
    if (payload.topMatriarchLineage) st.topMatriarchLineage = payload.topMatriarchLineage;
    if (typeof payload.speedMultiplier === 'number') st.speedMultiplier = payload.speedMultiplier;
    if (payload.census) st.census = payload.census;

    if (Array.isArray(payload.deceasedDinos)) {
      st.deceasedDinos = payload.deceasedDinos;
    }

    // Tier 1 & 2 (Fastest): Characters (Dinos)
    if (Array.isArray(payload.dinos)) {
      hydrateIncomingSnapshotStaticMeta(payload);
      const knownDinoCache: Map<string, Dino> =
        (st as any)._knownDinoCache instanceof Map
          ? (st as any)._knownDinoCache
          : ((st as any)._knownDinoCache = new Map<string, Dino>());
      if (didJustReset) {
        knownDinoCache.clear();
      }
      const existingById = new Map<string, Dino>();
      for (const ed of st.dinos) {
        if (ed && ed.id) {
          existingById.set(ed.id, ed);
          knownDinoCache.set(ed.id, ed);
        }
      }

      const myPossessedId = (st as any).localPossessedDinoId;
      const isMyPossessedDeceased =
        Boolean(myPossessedId) &&
        Array.isArray(st.deceasedDinos) &&
        st.deceasedDinos.some((dec: any) => dec && dec.id === myPossessedId);
      const localControlled =
        didJustReset || !myPossessedId || isMyPossessedDeceased
          ? undefined
          : st.dinos.find((d) => d.id === myPossessedId && !d.dead && d.health > 0);

      const merged = payload.dinos.map((rd: Dino) => {
        if (localControlled && rd.id === localControlled.id && !rd.dead && (rd.health ?? 1) > 0) {
          reconcileClientPredictionWithServer(localControlled, rd);
          const posErr = Math.hypot(
            (rd.x ?? localControlled.x) - localControlled.x,
            (rd.y ?? localControlled.y) - localControlled.y
          );
          const inImpulseLock =
            (((localControlled as any).dashBoostTimer || 0) > 0) ||
            (typeof (localControlled as any).localImpulseLockUntil === 'number' &&
              (localControlled as any).localImpulseLockUntil > Date.now());
          const isActivelySteering =
            Math.hypot(localControlled.playerInputVx || 0, localControlled.playerInputVy || 0) > 0.04 ||
            inImpulseLock;
          const stanceLockActive =
            typeof (localControlled as any).localStanceLockUntil === 'number' &&
            (localControlled as any).localStanceLockUntil > Date.now();
          const effectiveCrouch = stanceLockActive
            ? Boolean(localControlled.isCrouchWalking)
            : Boolean(rd.isCrouchWalking);
          const effectiveNapping = stanceLockActive
            ? Boolean(localControlled.isNapping)
            : Boolean(rd.isNapping);
          const effectiveRotLock =
            typeof localControlled.isRotationLocked === 'boolean'
              ? localControlled.isRotationLocked
              : Boolean(rd.isRotationLocked);
          const effectiveLockedHeading =
            typeof localControlled.lockedHeadingRad === 'number'
              ? localControlled.lockedHeadingRad
              : rd.lockedHeadingRad;
          const actionLockActive =
            typeof (localControlled as any).localActionLockUntil === 'number' &&
            (localControlled as any).localActionLockUntil > Date.now() &&
            Number((rd as any).lastProcessedActionSeq || 0) <
              Number((localControlled as any).localActionSeq || 0);
          const updatedLocal = {
            ...localControlled,
            ...rd,
            // Preserve possession flags, local velocity/momentum, prediction ring buffer, and active stance/action locks
            _predictionRingBuffer: (localControlled as any)._predictionRingBuffer,
            visualErrorX: (localControlled as any).visualErrorX || 0,
            visualErrorY: (localControlled as any).visualErrorY || 0,
            isLiveControlled: true,
            isEggStage: Boolean(rd.isEggStage),
            eggIncubationTicks: rd.isEggStage
              ? typeof localControlled.eggIncubationTicks === 'number' &&
                localControlled.eggIncubationTicks > 0 &&
                Number(rd.eggIncubationTicks ?? 0) <= localControlled.eggIncubationTicks + 300
                ? Math.min(localControlled.eggIncubationTicks, Number(rd.eggIncubationTicks ?? 0))
                : Number(rd.eggIncubationTicks ?? 0)
              : 0,
            growthStage: rd.growthStage || (rd.isEggStage ? 'egg' : rd.tier || 'hatchling'),
            hunger: actionLockActive
              ? (localControlled.hunger ?? rd.hunger)
              : (rd.hunger ?? localControlled.hunger),
            thirst: actionLockActive
              ? (localControlled.thirst ?? rd.thirst)
              : (rd.thirst ?? localControlled.thirst),
            stamina: actionLockActive
              ? (localControlled.stamina ?? rd.stamina)
              : (rd.stamina ?? localControlled.stamina),
            actionState: actionLockActive
              ? (localControlled.actionState || rd.actionState || 'idle')
              : (rd.actionState || 'idle'),
            actionTimer: actionLockActive
              ? Number(localControlled.actionTimer ?? rd.actionTimer ?? 0)
              : Number(rd.actionTimer || 0),
            discoveredWaterPos: actionLockActive
              ? localControlled.discoveredWaterPos
              : (rd.discoveredWaterPos || undefined),
            discoveredFoodPos: actionLockActive
              ? localControlled.discoveredFoodPos
              : (rd.discoveredFoodPos || undefined),
            sniffActiveUntil: actionLockActive
              ? Math.max(Number(localControlled.sniffActiveUntil || 0), Number(rd.sniffActiveUntil || 0))
              : Number(rd.sniffActiveUntil || 0),
            anatomicalDamage: rd.anatomicalDamage || undefined,
            possessedByControllerId: localControlled.possessedByControllerId || rd.possessedByControllerId,
            playerControlledUntil: Date.now() + 65000,
            lastControllerHeartbeatMs: Date.now(),
            localStanceLockUntil: (localControlled as any).localStanceLockUntil,
            localImpulseLockUntil: (localControlled as any).localImpulseLockUntil,
            localActionLockUntil: (localControlled as any).localActionLockUntil,
            localActionSeq: (localControlled as any).localActionSeq,
            lastProcessedActionSeq: Math.max(
              Number((localControlled as any).lastProcessedActionSeq || 0),
              Number((rd as any).lastProcessedActionSeq || 0)
            ),
            dashBoostTimer: Number((localControlled as any).dashBoostTimer || 0),
            state:
              actionLockActive && localControlled.state
                ? localControlled.state
                : isActivelySteering
                  ? (localControlled.state || rd.state)
                  : effectiveNapping
                    ? 'sleeping'
                    : rd.state && rd.state !== 'walking' && rd.state !== 'running'
                      ? rd.state
                      : 'idle',
            isCrouchWalking: effectiveCrouch,
            isLowerCoG: effectiveCrouch,
            isNapping: effectiveNapping,
            isRotationLocked: effectiveRotLock,
            isBackingUp: isActivelySteering
              ? Boolean(localControlled.isBackingUp)
              : false,
            isInGrassCover: Boolean(rd.isInGrassCover ?? localControlled.isInGrassCover),
            ambushCharge: Number(localControlled.ambushCharge || 0),
            ambushSprintTimer: Number(localControlled.ambushSprintTimer || 0),
            ambushStaminaDiscount: Number(localControlled.ambushStaminaDiscount || 0),
            lockedHeadingRad: effectiveLockedHeading,
            grabTargetId: rd.grabTargetId || undefined,
            grabbedById: rd.grabbedById || undefined,
            grappleStage: rd.grappleStage || undefined,
            carriedCorpse:
              rd.carriedCorpse && (rd.carriedCorpse.calories ?? 0) > 0
                ? rd.carriedCorpse
                : actionLockActive && localControlled.carriedCorpse && (localControlled.carriedCorpse.calories ?? 0) > 0
                  ? localControlled.carriedCorpse
                  : undefined,
            bleedStacks: Number(rd.bleedStacks || 0),
            bleedTimer:
              Number(rd.bleedStacks || 0) <= 0
                ? 0
                : Number(rd.bleedStacks || 0) === Number(localControlled.bleedStacks || 0) &&
                  typeof localControlled.bleedTimer === 'number' &&
                  localControlled.bleedTimer > 0 &&
                  Math.abs(localControlled.bleedTimer - Number(rd.bleedTimer || 0)) <= 24
                  ? localControlled.bleedTimer
                  : Number(rd.bleedTimer || 180),
            mudCoatTimer: Number(rd.mudCoatTimer || 0),
            stampedeTimer: Number(rd.stampedeTimer || 0),
            growthSurgeTimer: Number(rd.growthSurgeTimer || 0),
            moveAngleRad: localControlled.moveAngleRad ?? rd.moveAngleRad,
            attackAimAngle: (localControlled as any).attackAimAngle ?? (rd as any).attackAimAngle,
            lastAttackCone: (() => {
              const lcCone = (localControlled as any).lastAttackCone;
              const rdCone = (rd as any).lastAttackCone;
              const chosen =
                lcCone && rdCone
                  ? (lcCone.startedAt || 0) >= (rdCone.startedAt || 0)
                    ? lcCone
                    : rdCone
                  : lcCone || rdCone;
              return chosen ? { ...chosen, reachTiles: Math.min(1.0, chosen.reachTiles ?? 1.0) } : undefined;
            })(),
            serverTargetX:
              rd.isEggStage || !Number.isFinite(localControlled.x) || posErr > 60.0
                ? rd.x
                : localControlled.x,
            serverTargetY:
              rd.isEggStage || !Number.isFinite(localControlled.y) || posErr > 60.0
                ? rd.y
                : localControlled.y,
            serverTargetHeading:
              effectiveRotLock && typeof effectiveLockedHeading === 'number'
                ? effectiveLockedHeading
                : (localControlled.heading ?? rd.heading),
            serverVx: rd.isEggStage ? 0 : isActivelySteering ? (rd.vx ?? 0) : 0,
            serverVy: rd.isEggStage ? 0 : isActivelySteering ? (rd.vy ?? 0) : 0,
            x:
              rd.isEggStage || !Number.isFinite(localControlled.x) || posErr > 60.0
                ? rd.x
                : localControlled.x,
            y:
              rd.isEggStage || !Number.isFinite(localControlled.y) || posErr > 60.0
                ? rd.y
                : localControlled.y,
            vx: rd.isEggStage ? 0 : isActivelySteering ? (localControlled.vx ?? rd.vx ?? 0) : 0,
            vy: rd.isEggStage ? 0 : isActivelySteering ? (localControlled.vy ?? rd.vy ?? 0) : 0,
            runMomentum: rd.isEggStage
              ? 0
              : isActivelySteering
                ? (localControlled.runMomentum ?? rd.runMomentum ?? 0)
                : 0,
            angularVelocity: effectiveRotLock
              ? 0
              : isActivelySteering
                ? (localControlled.angularVelocity ?? rd.angularVelocity ?? 0)
                : 0,
            turnAngleDiffRad: effectiveRotLock
              ? 0
              : isActivelySteering
                ? (localControlled.turnAngleDiffRad ?? rd.turnAngleDiffRad ?? 0)
                : 0,
            heading:
              effectiveRotLock && typeof effectiveLockedHeading === 'number'
                ? effectiveLockedHeading
                : (localControlled.heading ?? rd.heading),
            smoothHeading:
              effectiveRotLock && typeof effectiveLockedHeading === 'number'
                ? effectiveLockedHeading
                : (localControlled.smoothHeading ?? localControlled.heading ?? rd.heading),
            smoothFovSpeedRatio: (localControlled as any).smoothFovSpeedRatio,
            steeringZone: isActivelySteering
              ? (localControlled.steeringZone || rd.steeringZone || 'green')
              : 'green',
            _smoothedSteeringSpeedRatio: isActivelySteering
              ? ((localControlled as any)._smoothedSteeringSpeedRatio ?? 0)
              : 0,
            _prevStickAbsRad: isActivelySteering
              ? ((localControlled as any)._prevStickAbsRad ?? 0)
              : 0,
            joyStickAngleRad: isActivelySteering
              ? (localControlled as any).joyStickAngleRad
              : undefined,
            focusDistance: localControlled.focusDistance,
            facing:
              effectiveRotLock && typeof effectiveLockedHeading === 'number'
                ? (Math.cos(effectiveLockedHeading) >= 0 ? 1 : -1)
                : (localControlled.facing ?? rd.facing),
            playerInputVx: localControlled.playerInputVx,
            playerInputVy: localControlled.playerInputVy,
            isPlayerRunning: effectiveRotLock ? false : localControlled.isPlayerRunning,
          } as Dino;
          knownDinoCache.set(updatedLocal.id, updatedLocal);
          return updatedLocal;
        }
        const prev = existingById.get(rd.id) || knownDinoCache.get(rd.id);
        const snapshotReceivedAt = Date.now();
        (st as any).lastCharacterSnapshotAt = snapshotReceivedAt;
        if (prev) {
          const rx = typeof rd.x === 'number' && Number.isFinite(rd.x) ? rd.x : prev.x;
          const ry = typeof rd.y === 'number' && Number.isFinite(rd.y) ? rd.y : prev.y;
          const rHeading = typeof rd.heading === 'number' && Number.isFinite(rd.heading) ? rd.heading : (prev.heading ?? 0);
          const distFromPrev = Math.hypot(rx - prev.x, ry - prev.y);
          const updatedRemote = {
            ...prev,
            ...rd,
            isEggStage: Boolean(rd.isEggStage),
            eggIncubationTicks: rd.isEggStage
              ? typeof prev.eggIncubationTicks === 'number' &&
                prev.eggIncubationTicks > 0 &&
                Number(rd.eggIncubationTicks ?? 0) <= prev.eggIncubationTicks + 300
                ? Math.min(prev.eggIncubationTicks, Number(rd.eggIncubationTicks ?? 0))
                : Number(rd.eggIncubationTicks ?? 0)
              : 0,
            growthStage: rd.growthStage || (rd.isEggStage ? 'egg' : rd.tier || prev.tier || 'hatchling'),
            actionState: rd.actionState || 'idle',
            actionTimer: Number(rd.actionTimer || 0),
            anatomicalDamage: rd.anatomicalDamage || undefined,
            grabTargetId: rd.grabTargetId || undefined,
            grabbedById: rd.grabbedById || undefined,
            grappleStage: rd.grappleStage || undefined,
            carriedCorpse: rd.carriedCorpse || undefined,
            bleedStacks: Math.min(10, Number(rd.bleedStacks || 0)),
            bleedTimer: Number(rd.bleedTimer || 0),
            dazedTimer: Number(rd.dazedTimer || 0),
            isCrouchWalking: Boolean(rd.isCrouchWalking),
            isLowerCoG: Boolean(rd.isCrouchWalking),
            isFlying:
              typeof (rd as any).isFlying === 'boolean'
                ? (rd as any).isFlying
                : !rd.isCrouchWalking && (rd.flightAltitude || 0) > 4,
            isNapping: Boolean(rd.isNapping),
            isRotationLocked: Boolean(rd.isRotationLocked),
            mudCoatTimer: Number(rd.mudCoatTimer || 0),
            stampedeTimer: Number(rd.stampedeTimer || 0),
            growthSurgeTimer: Number(rd.growthSurgeTimer || 0),
            dashBoostTimer: Number((rd as any).dashBoostTimer || 0),
            lastServerSyncAt: snapshotReceivedAt,
            serverAuthX: rx,
            serverAuthY: ry,
            serverTargetX: rx,
            serverTargetY: ry,
            serverTargetHeading: rHeading,
            serverVx: rd.vx ?? 0,
            serverVy: rd.vy ?? 0,
            heading: prev.heading ?? rHeading,
            smoothHeading: prev.smoothHeading ?? rHeading,
            smoothFovSpeedRatio: (prev as any).smoothFovSpeedRatio,
            focusDistance: prev.focusDistance,
            // Preserve current rendered x/y and let 60fps interpolateRemoteDinos glide smoothly toward serverTargetX/Y
            x: distFromPrev > 4.5 ? rx : prev.x,
            y: distFromPrev > 4.5 ? ry : prev.y,
          } as Dino;
          knownDinoCache.set(updatedRemote.id, updatedRemote);
          return updatedRemote;
        }
        const rx = typeof rd.x === 'number' && Number.isFinite(rd.x) ? rd.x : 40;
        const ry = typeof rd.y === 'number' && Number.isFinite(rd.y) ? rd.y : 40;
        const freshDino = {
          ...rd,
          x: rx,
          y: ry,
          lastServerSyncAt: snapshotReceivedAt,
          serverAuthX: rx,
          serverAuthY: ry,
          serverTargetX: rx,
          serverTargetY: ry,
          serverTargetHeading: rd.heading ?? 0,
          serverVx: rd.vx ?? 0,
          serverVy: rd.vy ?? 0,
          target: null,
          genome: rd.genome || Array(152).fill(0),
          traits: rd.traits || [],
          experiences: rd.experiences || [],
        } as Dino;
        knownDinoCache.set(freshDino.id, freshDino);
        return freshDino;
      });

      if (((payload as any).dinosPartial || merged.length < (st.dinos?.length || 0) * 0.7) && !didJustReset) {
        const visibleSet = Array.isArray((payload as any).visibleDinoIds)
          ? new Set<string>((payload as any).visibleDinoIds)
          : null;
        const mergedIds = new Set<string>(merged.map((d: Dino) => d.id));
        const deceasedIds = new Set<string>([
          ...((payload.deceasedDinos || []).map((d: any) => d?.id).filter(Boolean)),
          ...((st.deceasedDinos || []).map((d: any) => d?.id).filter(Boolean)),
        ]);
        for (const prevDino of st.dinos || []) {
          if (
            prevDino &&
            prevDino.id &&
            !prevDino.dead &&
            (prevDino.health ?? 1) > 0 &&
            !mergedIds.has(prevDino.id) &&
            !deceasedIds.has(prevDino.id)
          ) {
            if (visibleSet && !visibleSet.has(prevDino.id)) {
              // Culled by server outside the player's view cone: prune from client state so no stale ghosts or status updates linger!
              continue;
            }
            merged.push(prevDino);
            mergedIds.add(prevDino.id);
          }
        }
      }

      const isLocalControlledDeceased =
        localControlled &&
        ((Array.isArray(payload.deceasedDinos) &&
          payload.deceasedDinos.some((dec: any) => dec && dec.id === localControlled.id)) ||
          (Array.isArray(st.deceasedDinos) &&
            st.deceasedDinos.some((dec: any) => dec && dec.id === localControlled.id)));

      if (
        !didJustReset &&
        localControlled &&
        localControlled.health > 0 &&
        !localControlled.dead &&
        !isLocalControlledDeceased &&
        Date.now() - Number((localControlled as any).lastServerSyncAt || Date.now()) < 1200 &&
        !merged.some((rd: Dino) => rd.id === localControlled.id)
      ) {
        merged.push(localControlled);
      }

      st.dinos = merged;
      const focusStillValid =
        st.focusedId &&
        (merged.some((d: Dino) => d.id === st.focusedId) ||
          (Array.isArray(st.eggs) && st.eggs.some((e: any) => e.id === st.focusedId)));
      if ((!st.focusedId || !focusStillValid) && merged.length > 0) {
        const initialFocus =
          merged.find((d: Dino) => d.isLiveControlled) ||
          merged.find((d: Dino) => d.isMatriarch) ||
          merged[0];
        st.focusedId = initialFocus.id;
        st.cameraX = initialFocus.x;
        st.cameraY = initialFocus.y;
      }
    }

    // Tier 3 (Medium): Critters, Fishes, Bugs & Prey
    if (Array.isArray(payload.critters)) {
      const prevCritters = new Map<string, any>();
      for (const lc of st.critters || []) {
        if (lc && lc.id) prevCritters.set(lc.id, lc);
      }
      st.critters = payload.critters.map((rc: any) => {
        const prev = prevCritters.get(rc.id);
        if (prev) {
          const dist = Math.hypot((rc.x ?? prev.x) - prev.x, (rc.y ?? prev.y) - prev.y);
          return {
            ...prev,
            ...rc,
            serverTargetX: rc.x,
            serverTargetY: rc.y,
            x: dist > 4.0 ? rc.x : prev.x,
            y: dist > 4.0 ? rc.y : prev.y,
          };
        }
        return { ...rc, serverTargetX: rc.x, serverTargetY: rc.y };
      });
    }
    if (Array.isArray(payload.fishes)) {
      const prevFishes = new Map<string, any>();
      for (const lf of st.fishes || []) {
        if (lf && lf.id) prevFishes.set(lf.id, lf);
      }
      st.fishes = payload.fishes.map((rf: any) => {
        const prev = prevFishes.get(rf.id);
        if (prev) {
          const dist = Math.hypot((rf.x ?? prev.x) - prev.x, (rf.y ?? prev.y) - prev.y);
          return {
            ...prev,
            ...rf,
            serverTargetX: rf.x,
            serverTargetY: rf.y,
            x: dist > 3.5 ? rf.x : prev.x,
            y: dist > 3.5 ? rf.y : prev.y,
          };
        }
        return { ...rf, serverTargetX: rf.x, serverTargetY: rf.y };
      });
    }
    if (Array.isArray(payload.bugs)) {
      const prevBugs = new Map<string, any>();
      for (const lb of st.bugs || []) {
        if (lb && lb.id) prevBugs.set(lb.id, lb);
      }
      st.bugs = payload.bugs.map((rb: any) => {
        const prev = prevBugs.get(rb.id);
        if (prev) {
          const dist = Math.hypot((rb.x ?? prev.x) - prev.x, (rb.y ?? prev.y) - prev.y);
          return {
            ...prev,
            ...rb,
            serverTargetX: rb.x,
            serverTargetY: rb.y,
            x: dist > 3.5 ? rb.x : prev.x,
            y: dist > 3.5 ? rb.y : prev.y,
          };
        }
        return { ...rb, serverTargetX: rb.x, serverTargetY: rb.y };
      });
    }
    if (Array.isArray(payload.prey)) {
      if ((payload as any).preyPartial && !didJustReset) {
        const removedSet = new Set<string>((payload as any).removedPreyIds || []);
        const activeSet = Array.isArray((payload as any).activePreyIds)
          ? new Set<string>((payload as any).activePreyIds)
          : null;
        const deltaMap = new Map<string, any>();
        for (const rp of payload.prey) {
          if (rp && rp.id) deltaMap.set(rp.id, rp);
        }
        const nextPrey: any[] = [];
        const seenIds = new Set<string>();
        for (const lp of st.prey || []) {
          if (!lp || !lp.id || removedSet.has(lp.id)) continue;
          if (activeSet && !activeSet.has(lp.id)) continue;
          seenIds.add(lp.id);
          const delta = deltaMap.get(lp.id);
          const mergedPrey = delta ? { ...lp, ...delta } : lp;
          if ((mergedPrey.calories ?? 1) > 0.8) {
            nextPrey.push(mergedPrey);
          }
        }
        for (const [id, rp] of deltaMap.entries()) {
          if (
            !seenIds.has(id) &&
            !removedSet.has(id) &&
            (!activeSet || activeSet.has(id)) &&
            (rp.calories ?? 1) > 0.8
          ) {
            nextPrey.push(rp);
          }
        }
        st.prey = nextPrey;
      } else {
        st.prey = payload.prey.filter((rp: any) => rp && (rp.calories ?? 1) > 0.8);
      }
    } else if (Array.isArray((payload as any).removedPreyIds) && (payload as any).removedPreyIds.length > 0) {
      const removedSet = new Set<string>((payload as any).removedPreyIds);
      st.prey = (st.prey || []).filter((lp: any) => lp && !removedSet.has(lp.id) && (lp.calories ?? 1) > 0.8);
    }
    if (Array.isArray(payload.hazards)) st.hazards = payload.hazards;

    // Tier 4 (Slowest): Food Sources, Eggs, Nests, Burrows (cached on client and updated on change)
    if (Array.isArray(payload.eggs)) {
      if ((payload as any).eggsPartial && !didJustReset) {
        const removedSet = new Set<string>((payload as any).removedEggIds || []);
        const activeSet = Array.isArray((payload as any).activeEggIds)
          ? new Set<string>((payload as any).activeEggIds)
          : null;
        const deltaMap = new Map<string, any>();
        for (const re of payload.eggs) {
          if (re && re.id) deltaMap.set(re.id, re);
        }
        const nextEggs: any[] = [];
        const seenIds = new Set<string>();
        for (const le of st.eggs || []) {
          if (!le || !le.id || removedSet.has(le.id)) continue;
          if (activeSet && !activeSet.has(le.id)) continue;
          seenIds.add(le.id);
          const delta = deltaMap.get(le.id);
          nextEggs.push(delta ? { ...le, ...delta } : le);
        }
        for (const [id, re] of deltaMap.entries()) {
          if (!seenIds.has(id) && !removedSet.has(id) && (!activeSet || activeSet.has(id))) {
            nextEggs.push(re);
          }
        }
        st.eggs = nextEggs;
      } else {
        st.eggs = payload.eggs;
      }
    } else if (Array.isArray((payload as any).removedEggIds) && (payload as any).removedEggIds.length > 0) {
      const removedSet = new Set<string>((payload as any).removedEggIds);
      st.eggs = (st.eggs || []).filter((le: any) => le && !removedSet.has(le.id));
    }

    if (Array.isArray(payload.nests)) {
      if ((payload as any).nestsPartial && !didJustReset && Array.isArray(st.nests) && st.nests.length > 0) {
        const activeKeys = Array.isArray((payload as any).activeNestKeys)
          ? new Set<string>((payload as any).activeNestKeys)
          : null;
        const deltaByKey = new Map<string, any>();
        for (const rn of payload.nests) {
          if (!rn) continue;
          deltaByKey.set(String(rn.packId || `${rn.x}_${rn.y}`), rn);
        }
        const seenKeys = new Set<string>();
        const nextNests: any[] = [];
        for (const ln of st.nests) {
          if (!ln) continue;
          const k = String(ln.packId || `${ln.x}_${ln.y}`);
          if (activeKeys && !activeKeys.has(k)) continue;
          seenKeys.add(k);
          const rn = deltaByKey.get(k);
          nextNests.push(rn ? { ...ln, ...rn } : ln);
        }
        for (const [k, rn] of deltaByKey.entries()) {
          if (!seenKeys.has(k) && (!activeKeys || activeKeys.has(k))) {
            nextNests.push(rn);
          }
        }
        st.nests = nextNests;
      } else if (payload.nests.length > 0 || didJustReset) {
        st.nests = payload.nests;
      }
      // Keep dinosaur homeNest coordinates aligned with active st.nests so stale nest coordinates never linger
      if (Array.isArray(st.nests) && st.nests.length > 0 && Array.isArray(st.dinos)) {
        for (const d of st.dinos) {
          if (!d) continue;
          const matchedNest =
            (d.packId && st.nests.find((n: any) => n && n.packId === d.packId)) ||
            st.nests.find((n: any) => n && (!n.subspecies || n.subspecies === d.subspecies));
          if (matchedNest) {
            d.homeNest = { x: matchedNest.x, y: matchedNest.y };
          }
        }
      }
    }

    if (Array.isArray(payload.burrows)) st.burrows = payload.burrows;
    if (Array.isArray(payload.trees)) {
      const removedSet = new Set<string>((payload as any).removedTreeIds || []);
      if ((payload as any).treesPartial && !didJustReset && Array.isArray(st.trees) && st.trees.length > 0) {
        const deltaById = new Map<string, any>();
        for (const rt of payload.trees) {
          if (rt && rt.id) deltaById.set(rt.id, rt);
        }
        if (deltaById.size > 0 || removedSet.size > 0) {
          const seenIds = new Set<string>();
          const nextTrees: any[] = [];
          for (const lt of st.trees) {
            if (!lt || !lt.id || removedSet.has(lt.id)) continue;
            seenIds.add(lt.id);
            const rt = deltaById.get(lt.id);
            if (rt && rt.calories !== undefined && rt.calories <= 0) {
              continue;
            }
            nextTrees.push(
              rt
                ? {
                    ...lt,
                    ...rt,
                    variant: rt.variant ?? lt?.variant ?? 0,
                    isBroken: Boolean(rt.isBroken || lt?.isBroken),
                    isSpoiled: Boolean(rt.isSpoiled || lt?.isSpoiled),
                    trampleMode: rt.trampleMode ?? lt?.trampleMode,
                    fallAngle: rt.fallAngle ?? lt?.fallAngle,
                    brokenAt: rt.brokenAt ?? lt?.brokenAt,
                  }
                : lt
            );
          }
          for (const [id, rt] of deltaById.entries()) {
            if (!seenIds.has(id) && !removedSet.has(id) && (rt.calories === undefined || rt.calories > 0)) {
              nextTrees.push(rt);
            }
          }
          st.trees = nextTrees;
        }
      } else if (payload.trees.length > 0) {
        const prevTreesById = new Map<string, any>();
        if (Array.isArray(st.trees)) {
          for (const lt of st.trees) {
            if (lt && lt.id) prevTreesById.set(lt.id, lt);
          }
        }
        st.trees = payload.trees
          .filter((rt: any) => rt && !removedSet.has(rt.id) && (rt.calories === undefined || rt.calories > 0))
          .map((rt: any) => {
            const prevTree = prevTreesById.get(rt.id);
            return {
              ...prevTree,
              ...rt,
              variant: rt.variant ?? prevTree?.variant ?? 0,
              isBroken: Boolean(rt.isBroken || prevTree?.isBroken),
              isSpoiled: Boolean(rt.isSpoiled || prevTree?.isSpoiled),
              trampleMode: rt.trampleMode ?? prevTree?.trampleMode,
              fallAngle: rt.fallAngle ?? prevTree?.fallAngle,
              brokenAt: rt.brokenAt ?? prevTree?.brokenAt,
            };
          });
      } else if (removedSet.size > 0 && Array.isArray(st.trees)) {
        st.trees = st.trees.filter((lt: any) => lt && !removedSet.has(lt.id));
      }
    } else if (Array.isArray((payload as any).removedTreeIds) && (payload as any).removedTreeIds.length > 0) {
      const removedSet = new Set<string>((payload as any).removedTreeIds);
      st.trees = (st.trees || []).filter((lt: any) => lt && !removedSet.has(lt.id));
    }
    if (Array.isArray((payload as any).waterPools) && (payload as any).waterPools.length > 0) {
      st.waterPools = (payload as any).waterPools;
    }
    if (Array.isArray(payload.deceasedDinos)) {
      if (payload.deceasedDinos.length === 0 && didJustReset) {
        st.deceasedDinos = [];
      } else if (payload.deceasedDinos.length > 0) {
        const decMap = new Map<string, any>();
        for (const existingDec of st.deceasedDinos || []) {
          if (existingDec && existingDec.id) decMap.set(existingDec.id, existingDec);
        }
        for (const incDec of payload.deceasedDinos) {
          if (incDec && incDec.id) {
            decMap.set(incDec.id, { ...(decMap.get(incDec.id) || {}), ...incDec });
          }
        }
        st.deceasedDinos = Array.from(decMap.values()).slice(-20);
      }
    }
    if (Array.isArray((payload as any).archivedGroups)) st.archivedGroups = (payload as any).archivedGroups;
    if (didJustReset) {
      st.shockwaves = [];
      st.vocals = [];
      st.combatTexts = [];
    }
    if (Array.isArray(payload.shockwaves) && payload.shockwaves.length > 0) {
      const existingSw = st.shockwaves || [];
      const swIds = new Set(existingSw.map((s: any) => s?.id).filter(Boolean));
      for (const sw of payload.shockwaves) {
        if (sw && (!sw.id || !swIds.has(sw.id))) {
          existingSw.push(sw);
          if (sw.id) swIds.add(sw.id);
        }
      }
      st.shockwaves = existingSw.slice(-24);
    }
    if (Array.isArray(payload.vocals) && payload.vocals.length > 0) {
      const existingV = st.vocals || [];
      const vIds = new Set(existingV.map((v: any) => v?.id).filter(Boolean));
      for (const v of payload.vocals) {
        if (v && (!v.id || !vIds.has(v.id))) {
          existingV.push(v);
          if (v.id) vIds.add(v.id);
        }
      }
      st.vocals = existingV.slice(-24);
    }
    if (Array.isArray(payload.combatTexts) && payload.combatTexts.length > 0) {
      const existingCt = st.combatTexts || [];
      const ctIds = new Set(existingCt.map((c: any) => c?.id).filter(Boolean));
      for (const ct of payload.combatTexts) {
        if (ct && (!ct.id || !ctIds.has(ct.id))) {
          existingCt.push(ct);
          if (ct.id) ctIds.add(ct.id);
        }
      }
      st.combatTexts = existingCt.slice(-32);
    }
    if (Array.isArray(payload.logs) && payload.logs.length > 0) {
      const lastSeenLogTs = Number((st as any).lastSeenServerLogTs || 0);
      let maxLogTs = lastSeenLogTs;
      for (let i = payload.logs.length - 1; i >= 0; i--) {
        const srvLog = payload.logs[i];
        const ts = Number(srvLog?.timestamp || srvLog?.createdAt || 0);
        if (ts > lastSeenLogTs) {
          maxLogTs = Math.max(maxLogTs, ts);
          addLog(srvLog.message || srvLog.msg || '', srvLog.type || 'info', srvLog.eventData);
        }
      }
      (st as any).lastSeenServerLogTs = maxLogTs;
    }
  };

  const getActiveClientRole = (): 'host' | 'controller' | 'viewer' => {
    if (showSponsorController || isPlayJoinMode || clientModeForced) {
      return 'controller';
    }
    if (isAuthorizedHostRef.current) {
      return 'host';
    }
    return 'viewer';
  };

  const LOCAL_MAP_CACHE_KEY = 'crater_cached_world_map_v1';

  const restoreMapFromLocalCache = (): number => {
    try {
      const raw = localStorage.getItem(LOCAL_MAP_CACHE_KEY);
      if (!raw) return 0;
      const cached = JSON.parse(raw);
      if (!cached || !Array.isArray(cached.grid) || cached.grid.length !== GRID_SIZE) return 0;
      const st = gameState.current;
      st.grid = cached.grid;
      if (Array.isArray(cached.rocks)) st.rocks = cached.rocks;
      if (Array.isArray(cached.waterPools)) st.waterPools = cached.waterPools;
      if (Array.isArray(cached.nests)) st.nests = cached.nests;
      if (Array.isArray(cached.burrows)) st.burrows = cached.burrows;
      if (Array.isArray(cached.trees) && st.trees.length === 0) st.trees = cached.trees;
      if (Array.isArray(cached.migrationPath)) st.migrationPath = cached.migrationPath;
      if (Array.isArray(cached.trails)) st.trails = cached.trails;
      if (Array.isArray(cached.clouds)) st.clouds = cached.clouds;
      const cachedResetId = Number(cached.resetId || 0);
      if (cachedResetId > 0) {
        (st as any).resetId = cachedResetId;
      }
      st.initialized = true;
      return cachedResetId;
    } catch {
      return 0;
    }
  };

  const saveMapToLocalCache = (src: any, resetIdVal: number) => {
    try {
      const gridArr = Array.isArray(src?.grid) ? src.grid : null;
      if (!gridArr || gridArr.length !== GRID_SIZE) return;
      const cachePayload = {
        resetId: resetIdVal || Number((gameState.current as any).resetId || 0),
        savedAt: Date.now(),
        grid: gridArr,
        rocks: Array.isArray(src.rocks) ? src.rocks : gameState.current.rocks,
        waterPools: Array.isArray(src.waterPools) ? src.waterPools : gameState.current.waterPools,
        nests: Array.isArray(src.nests) ? src.nests : gameState.current.nests,
        burrows: Array.isArray(src.burrows) ? src.burrows : gameState.current.burrows,
        trees: Array.isArray(src.trees)
          ? src.trees
          : Array.isArray(src.snapshot?.trees)
            ? src.snapshot.trees
            : gameState.current.trees,
        migrationPath: Array.isArray(src.migrationPath) ? src.migrationPath : gameState.current.migrationPath,
        trails: Array.isArray(src.trails) ? src.trails : gameState.current.trails,
        clouds: Array.isArray(src.clouds) ? src.clouds : gameState.current.clouds,
      };
      localStorage.setItem(LOCAL_MAP_CACHE_KEY, JSON.stringify(cachePayload));
    } catch {
      // ignore storage quota errors
    }
  };

  const applyWorldInitDataToLocalState = (data: any, reqSentAt: number) => {
    if (!data || typeof data !== 'object') return false;
    const st = gameState.current;
    if (typeof data?.serverNow === 'number') {
      const rttHalf = Math.max(0, (Date.now() - reqSentAt) * 0.5);
      st.serverClockOffsetMs = Math.round(data.serverNow + rttHalf - Date.now());
      st.lastServerSyncMs = Date.now();
    }
    if (typeof data?.serverTick === 'number') {
      st.serverTickCount = data.serverTick;
    }
    const worldSrc = data?.world && typeof data.world === 'object' ? data.world : data;
    const incomingResetId = Number(data?.resetId || worldSrc?.resetId || data?.snapshot?.resetId || 0);
    if (incomingResetId > 0) {
      (st as any).resetId = incomingResetId;
      (st as any).pendingResetSync = 0;
    }

    const gridArr = Array.isArray(data?.grid)
      ? data.grid
      : Array.isArray(worldSrc?.grid)
        ? worldSrc.grid
        : null;
    const mapSrc = Array.isArray(data?.grid) ? data : worldSrc;

    if (gridArr && gridArr.length === GRID_SIZE) {
      st.grid = gridArr;
      if (Array.isArray(mapSrc.rocks)) st.rocks = mapSrc.rocks;
      if (Array.isArray(mapSrc.waterPools)) st.waterPools = mapSrc.waterPools;
      if (Array.isArray(mapSrc.nests)) st.nests = mapSrc.nests;
      if (Array.isArray(mapSrc.burrows)) st.burrows = mapSrc.burrows;
      if (Array.isArray(mapSrc.trees)) st.trees = mapSrc.trees;
      if (Array.isArray(mapSrc.migrationPath)) st.migrationPath = mapSrc.migrationPath;
      if (Array.isArray(mapSrc.trails)) st.trails = mapSrc.trails;
      if (Array.isArray(mapSrc.clouds)) st.clouds = mapSrc.clouds;
      saveMapToLocalCache(mapSrc, incomingResetId);
    } else if (data?.mapCached) {
      // Map was already loaded from local saved cache; apply any updated dynamic settings
      if (Array.isArray(mapSrc?.waterPools)) st.waterPools = mapSrc.waterPools;
      if (Array.isArray(mapSrc?.nests)) st.nests = mapSrc.nests;
      if (Array.isArray(mapSrc?.burrows)) st.burrows = mapSrc.burrows;
      if (Array.isArray(mapSrc?.trees)) st.trees = mapSrc.trees;
      if (Array.isArray(mapSrc?.migrationPath)) st.migrationPath = mapSrc.migrationPath;
    }

    if (Array.isArray(st.grid) && st.grid.length === GRID_SIZE) {
      st.initialized = true;
      (st as any).authoritativeWorldLoaded = true;
      hasCompletedInitialWorldLoadRef.current = true;
    }

    const resolvedOnline =
      typeof data?.serverOnline === 'boolean'
        ? data.serverOnline
        : typeof worldSrc?.serverOnline === 'boolean'
          ? worldSrc.serverOnline
          : serverOnlineRef.current;
    serverOnlineRef.current = resolvedOnline;
    (st as any).serverOnline = resolvedOnline;
    setServerOnline(resolvedOnline);

    const resolvedSleeping =
      typeof data?.serverSleeping === 'boolean'
        ? data.serverSleeping
        : typeof worldSrc?.serverSleeping === 'boolean'
          ? worldSrc.serverSleeping
          : false;
    serverSleepingRef.current = resolvedSleeping;
    (st as any).serverSleeping = resolvedSleeping;
    setServerSleeping(resolvedSleeping);

    const snap = data?.snapshot || worldSrc?.snapshot;
    if (snap) {
      applyServerSnapshotToLocalState(snap, data, reqSentAt);
    }
    // Always mark authoritative world loaded when valid server init payload + snapshot arrives
    // so slow connections never enter an infinite re-download loop
    if (snap || gridArr || data?.mapCached) {
      st.initialized = true;
      (st as any).authoritativeWorldLoaded = true;
      hasCompletedInitialWorldLoadRef.current = true;
    }
    setIsReady(true);
    return true;
  };

  const loadAuthoritativeWorldFromServer = async (logInit = false, forceShowOverlay = false) => {
    if (isLoadingWorldRef.current) return false;
    isLoadingWorldRef.current = true;

    // Step 1: Hydrate saved map terrain from local cache immediately if not yet in memory
    let cachedResetId = Number((gameState.current as any).resetId || 0);
    if (!Array.isArray(gameState.current.grid) || gameState.current.grid.length !== GRID_SIZE) {
      const restoredId = restoreMapFromLocalCache();
      if (restoredId > 0) {
        cachedResetId = restoredId;
      }
    }

    const showLoadingOverlay =
      (!hasCompletedInitialWorldLoadRef.current && !(gameState.current as any).authoritativeWorldLoaded) ||
      forceShowOverlay;
    const startMs = Date.now();

    if (showLoadingOverlay) {
      setWorldLoadState((prev) => ({
        ...prev,
        loading: true,
        stage:
          cachedResetId > 0
            ? 'Loaded terrain from saved cache — syncing live server entities...'
            : 'Downloading generated map settings & live server state...',
        progressPct: cachedResetId > 0 ? 35 : Math.max(prev.progressPct, 12),
        error: null,
      }));
    }

    try {
      const reqSentAt = Date.now();
      const role = getActiveClientRole();
      const initAbort = new AbortController();
      const initTimeout = setTimeout(() => initAbort.abort(), 9000);
      let res: Response;
      try {
        res = await fetch(
          `/api/world/init?simId=${encodeURIComponent(CANONICAL_SIM_ID)}&role=${encodeURIComponent(role)}&cachedResetId=${encodeURIComponent(String(cachedResetId || 0))}`,
          { signal: initAbort.signal }
        );
      } finally {
        clearTimeout(initTimeout);
      }
      if (!res.ok) {
        if (showLoadingOverlay) {
          setWorldLoadState((prev) => ({
            ...prev,
            loading: false,
            error: `Server returned status ${res.status}`,
          }));
        }
        return false;
      }

      const headerBytes =
        Number(res.headers.get('X-Uncompressed-Bytes')) ||
        Number(res.headers.get('Content-Length')) ||
        (cachedResetId > 0 ? 32000 : 110000);

      let rawJson = '';
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let receivedBytes = 0;
        let lastUiUpdateMs = 0;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            receivedBytes += value.byteLength;
            rawJson += decoder.decode(value, { stream: true });
            const now = Date.now();
            if (showLoadingOverlay && (now - lastUiUpdateMs >= 80 || receivedBytes >= headerBytes)) {
              lastUiUpdateMs = now;
              const elapsedSec = Math.max(0.15, (now - startMs) / 1000);
              const speedBps = receivedBytes / elapsedSec;
              const speedKbps = Math.max(1, Math.round((speedBps / 1024) * 10) / 10);
              const estTotal = Math.max(headerBytes, receivedBytes);
              const remainingBytes = Math.max(0, estTotal - receivedBytes);
              const etaSeconds =
                speedBps > 120 ? Math.max(0, Math.ceil((remainingBytes / speedBps) * 10) / 10) : null;
              const dlRatio = Math.min(1, receivedBytes / estTotal);
              const progressPct = Math.min(95, Math.round(18 + dlRatio * 77));

              setWorldLoadState({
                loading: true,
                stage:
                  cachedResetId > 0
                    ? 'Syncing live server settings & characters (Map loaded from cache)...'
                    : dlRatio < 0.5
                      ? 'Downloading generated map settings & water pools...'
                      : 'Syncing live dinosaurs, nests & vegetation...',
                progressPct,
                bytesLoaded: receivedBytes,
                totalBytes: estTotal,
                speedKbps,
                etaSeconds,
                elapsedSec: Math.round(elapsedSec * 10) / 10,
                error: null,
              });
            }
          }
        }
        rawJson += decoder.decode();
      } else {
        rawJson = await res.text();
      }

      const data = JSON.parse(rawJson);

      // If the server says mapCached=true, but for any reason our local grid isn't populated, fetch full once
      if (
        data?.mapCached &&
        (!Array.isArray(gameState.current.grid) || gameState.current.grid.length !== GRID_SIZE)
      ) {
        const fullRes = await fetch(
          `/api/world/init?simId=${encodeURIComponent(CANONICAL_SIM_ID)}&role=${encodeURIComponent(role)}&cachedResetId=0`
        );
        if (fullRes.ok) {
          const fullData = await fullRes.json();
          applyWorldInitDataToLocalState(fullData, reqSentAt);
        } else {
          applyWorldInitDataToLocalState(data, reqSentAt);
        }
      } else {
        applyWorldInitDataToLocalState(data, reqSentAt);
      }

      // Ensure server is running continuously across page refreshes if not explicitly stopped by host
      const worldSrc = data?.world || data;
      const isOnlineNow = Boolean(data?.serverOnline ?? worldSrc?.serverOnline);
      const wasManuallyStopped = Boolean(data?.manuallyStoppedByHost ?? worldSrc?.manuallyStoppedByHost);
      if (!isOnlineNow && !wasManuallyStopped && (role === 'host' || role === 'controller')) {
        sendServerControlViaWsOrHttp('ensure_running', CANONICAL_SIM_ID)
          .then((ctrlData) => {
            if (ctrlData) {
              const onlineState = Boolean(ctrlData.online ?? ctrlData.serverOnline ?? true);
              serverOnlineRef.current = onlineState;
              setServerOnline(onlineState);
              serverSleepingRef.current = Boolean(ctrlData.serverSleeping);
              setServerSleeping(Boolean(ctrlData.serverSleeping));
            }
          })
          .catch(() => {});
      }

      hasCompletedInitialWorldLoadRef.current = true;
      (gameState.current as any).authoritativeWorldLoaded = true;

      const totalElapsedSec = Math.max(0.1, Math.round(((Date.now() - startMs) / 1000) * 10) / 10);
      const finalBytes = rawJson.length || headerBytes;
      const finalSpeedKbps = Math.max(1, Math.round((finalBytes / 1024 / totalElapsedSec) * 10) / 10);
      setWorldLoadState({
        loading: false,
        stage: 'World Ready',
        progressPct: 100,
        bytesLoaded: finalBytes,
        totalBytes: finalBytes,
        speedKbps: finalSpeedKbps,
        etaSeconds: 0,
        elapsedSec: totalElapsedSec,
        error: null,
      });

      if (logInit) {
        addLog(
          isOnlineNow
            ? 'Connected to authoritative simulation server (ONLINE).'
            : 'Authoritative simulation server loaded.',
          'success'
        );
      }
      return true;
    } catch {
      if (showLoadingOverlay) {
        setWorldLoadState((prev) => ({
          ...prev,
          loading: false,
          error: 'Slow or interrupted connection while loading world. Tap Retry to resume.',
        }));
      }
      return false;
    } finally {
      isLoadingWorldRef.current = false;
    }
  };

  const handleServerLifecycleControl = async (action: 'start' | 'stop' | 'restart') => {
    if (isServerControlBusy) return;
    setIsServerControlBusy(true);
    try {
      const reqSentAt = Date.now();
      const data = await sendServerControlViaWsOrHttp(action, CANONICAL_SIM_ID);
      if (data && (data.ok || data.success)) {
        const isNowOnline = Boolean(data.online ?? data.serverOnline);
        serverOnlineRef.current = isNowOnline;
        setServerOnline(isNowOnline);
        const isNowSleeping = Boolean(data.serverSleeping);
        serverSleepingRef.current = isNowSleeping;
        setServerSleeping(isNowSleeping);

        if (action === 'restart') {
          if (data?.world?.grid || data?.grid) {
            applyWorldInitDataToLocalState(data, reqSentAt);
          } else {
            await loadAuthoritativeWorldFromServer(false);
          }
        } else if (data.snapshot) {
          applyServerSnapshotToLocalState(data.snapshot, data, reqSentAt);
        }
        const label =
          action === 'start'
            ? data.alreadyRunning
              ? 'Server Already Running (ONLINE)'
              : 'Server Started (ONLINE)'
            : action === 'stop'
              ? 'Server Stopped (OFFLINE)'
              : 'Server Restarted (ONLINE)';
        showFeedback(label);
      } else {
        showFeedback('Server control command failed — retrying connection.');
      }
    } catch {
      showFeedback('Could not reach server.');
    } finally {
      setIsServerControlBusy(false);
    }
  };

  const handleResetServerSavedData = async () => {
    if (isServerControlBusy) return;
    setIsServerControlBusy(true);
    try {
      try {
        localStorage.removeItem('crater_sponsor_profiles_v1');
        localStorage.removeItem('dino_sponsor_profiles_v1');
        localStorage.removeItem('crater_tiktok_session_token');
        localStorage.removeItem('tiktok_active_sponsor_handle');
        localStorage.removeItem('dino_sim_local_state');
        localStorage.removeItem('dino_sim_local_state_v64');
        localStorage.removeItem(LOCAL_MAP_CACHE_KEY);
      } catch {
        // ignore
      }
      const reqSentAt = Date.now();
      const res = await fetch('/api/server/reset-data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ simId: CANONICAL_SIM_ID }),
      });
      if (res.ok) {
        const data = await res.json();
        (gameState.current as any).localPossessedDinoId = '';
        if (data?.world?.grid || data?.grid) {
          applyWorldInitDataToLocalState(data, reqSentAt);
        } else {
          await loadAuthoritativeWorldFromServer(false);
        }
        setDeceasedDinos([]);
        setPackStats(computePackStats(gameState.current));
        showFeedback('Reset all saved live controller characters & world data!');
      } else {
        showFeedback('Failed to reset saved server data.');
      }
    } catch {
      showFeedback('Could not reach server to reset saved data.');
    } finally {
      setIsServerControlBusy(false);
    }
  };

  const resetGame = async () => {
    if (!isAuthorizedHostRef.current) {
      showFeedback('Only the authorized server host may reset the map.');
      return;
    }
    hasManualResetRef.current = true;
    setMenuOpen(false);
    setPackSummaryOpen(false);
    showFeedback('Resetting Ecosystem on Server...');
    try {
      localStorage.removeItem('dino_sim_local_state');
      localStorage.removeItem('dino_sim_local_state_v64');
      localStorage.removeItem(LOCAL_MAP_CACHE_KEY);
    } catch {
      // ignore
    }
    try {
      const reqSentAt = Date.now();
      const res = await fetch('/api/sim/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          simId: CANONICAL_SIM_ID,
          hostEmail: AUTHORIZED_HOST_EMAIL,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const st = gameState.current;
        (st as any).localPossessedDinoId = '';
        st.dinos = [];
        st.eggs = [];
        st.prey = [];
        st.critters = [];
        st.fishes = [];
        st.bugs = [];
        st.hazards = [];
        st.combatTexts = [];
        st.vocals = [];
        st.shockwaves = [];
        st.footprints = [];
        st.scentMarks = [];
        st.trails = [];
        st.deceasedDinos = [];
        if (data?.world?.grid || data?.grid) {
          applyWorldInitDataToLocalState(data, reqSentAt);
        } else {
          await loadAuthoritativeWorldFromServer(false);
        }
        setDeceasedDinos([]);
        const primaryDino =
          gameState.current.dinos.find((d) => d.id === gameState.current.focusedId) ||
          gameState.current.dinos[0] ||
          null;
        setFocusedDinoData(primaryDino);
        setPackStats(computePackStats(gameState.current));
        addLog('Ecosystem reset on authoritative server: all clients synced immediately.', 'alert');
        showFeedback('Server Ecosystem Reset!');
      } else {
        showFeedback('Server reset failed.');
      }
    } catch {
      showFeedback('Failed to reach server for reset.');
    }
  };

  const triggerIntervention = (type: InterventionType, coins?: number, giftName?: string) => {
    setMenuOpen(false);
    if (!isAuthorizedHostRef.current) {
      showFeedback('Only the authorized server host can alter the map.');
      return;
    }
    startRecording();
    executeIntervention(
      type,
      gameState.current,
      { addLog, playSound, showFeedback },
      { coins, sponsorHandle: 'ServerController', giftName }
    );
    fetch('/api/sim/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        hostEmail: AUTHORIZED_HOST_EMAIL,
        command: 'intervention',
        type,
        coins,
        giftName,
        sponsorHandle: 'ServerController',
        cameraX: gameState.current.cameraX,
        cameraY: gameState.current.cameraY,
        focusedId: gameState.current.focusedId,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.snapshot) {
          applyWorldInitDataToLocalState(data, Date.now());
        }
      })
      .catch(() => {});
  };

  const dispatchCharacterAction = async (type: SurvivalCharacterActionType) => {
    await dispatchSurvivalCharacterAction(type, focusedDinoData, gameState.current, CANONICAL_SIM_ID, {
      addLog,
      playSound,
      showFeedback,
    });
  };

  const handleSponsorEgg = (e: React.FormEvent) => {
      e.preventDefault();
      if (!tiktokInput.trim()) return;
      const formatted = tiktokInput.trim().startsWith('@') ? tiktokInput.trim() : `@${tiktokInput.trim()}`;
      localStorage.setItem('tiktok_supporter_name', formatted);
      const actionKey = `egg_${formatted.toLowerCase()}_${Date.now()}`;

      sendViewerAction(CANONICAL_SIM_ID, {
          id: actionKey,
          type: 'sponsorEgg',
          viewerName: formatted,
          targetDinoId: focusedDinoData?.id,
          details: { supporterName: formatted, actionKey }
      });

      showFeedback(`Added ${formatted} to Egg Queue!`);
      setTiktokInput('');
      setShowEggModal(false);
  };

  const copyLiveLink = () => {
      const link = getPublicJoinLink(CANONICAL_SIM_ID);
      if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(link).catch(() => {});
      }
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 3000);
      showFeedback('Published TikTok LIVE Join Link copied!');
      addLog('Published TikTok LIVE Join Link copied to clipboard!', 'success');
  };

  const shareLiveLinkNative = () => {
      const link = getPublicJoinLink(CANONICAL_SIM_ID);
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
          navigator.share({
              title: 'Crater March Live Sponsor Controller',
              text: 'Join my live Crater March ecosystem on your phone!',
              url: link,
          }).catch(() => {});
      } else {
          copyLiveLink();
      }
  };

  useEffect(() => {
    // Initialize base caldera terrain fallback immediately for canvas & 3D scene, then load authoritative world from server
    if (!gameState.current.initialized) {
      initializeBoard(gameState.current, { playSound, addLog });
      gameState.current.dinos = [];
      gameState.current.eggs = [];
      setIsReady(true);
    }
    loadAuthoritativeWorldFromServer(true, true);
  }, []);

  // Full-Duplex 60Hz WebSocket Subscription for all Players, AI Characters, and 20Hz Vegetation
  useEffect(() => {
    const activeRole = getActiveClientRole();
    const unsubscribeWs = connectMultiplayerWebSocket(activeRole, (event: TikTokLiveEvent) => {
      try {
        const evType = (event as any)?.type;
        if (evType === 'server_heartbeat' || evType === 'ws_pong') {
          (gameState.current as any).lastSseTickMs = Date.now();
          if (typeof (event as any).serverOnline === 'boolean') {
            const nextOnline = Boolean((event as any).serverOnline);
            serverOnlineRef.current = nextOnline;
            (gameState.current as any).serverOnline = nextOnline;
            setServerOnline(nextOnline);
          }
          if (typeof (event as any).serverSleeping === 'boolean') {
            const nextSleeping = Boolean((event as any).serverSleeping);
            serverSleepingRef.current = nextSleeping;
            (gameState.current as any).serverSleeping = nextSleeping;
            setServerSleeping(nextSleeping);
          }
          return;
        }
        if (evType === 'server_diagnostic_error') {
          const diag = (event as any).diagnostic;
          if (diag) {
            sysLogger.error(
              'EVENT',
              `[Server Diagnostic Error] [${diag.phase}] ${diag.message}`,
              diag
            );
          }
          return;
        }
        if (
          evType === 'sim_tick_characters' ||
          evType === 'sim_tick_critters' ||
          evType === 'sim_tick_food'
        ) {
          (gameState.current as any).lastSseTickMs = Date.now();
          if ((event as any).snapshot) {
            applyServerSnapshotToLocalState((event as any).snapshot, event, Date.now());
          }
          return;
        }
        if (evType === 'server_status') {
          const nextOnline = Boolean((event as any).serverOnline);
          serverOnlineRef.current = nextOnline;
          (gameState.current as any).serverOnline = nextOnline;
          setServerOnline(nextOnline);

          if (typeof (event as any).serverSleeping === 'boolean') {
            const nextSleeping = Boolean((event as any).serverSleeping);
            serverSleepingRef.current = nextSleeping;
            (gameState.current as any).serverSleeping = nextSleeping;
            setServerSleeping(nextSleeping);
          }

          if ((event as any).snapshot) {
            applyServerSnapshotToLocalState((event as any).snapshot, event, Date.now());
          }
          if ((event as any).action === 'restart') {
            loadAuthoritativeWorldFromServer(false);
          }
          return;
        }
        if (evType === 'server_data_reset') {
          try {
            localStorage.removeItem('dino_sponsor_profiles_v1');
            localStorage.removeItem('crater_tiktok_session_token');
            localStorage.removeItem('tiktok_active_sponsor_handle');
          } catch {
            // ignore
          }
          const st = gameState.current;
          (st as any).localPossessedDinoId = '';
          st.dinos = [];
          st.eggs = [];
          st.prey = [];
          st.focusedId = '';
          st.focusLocked = false;
          setDeceasedDinos([]);
          loadAuthoritativeWorldFromServer(false);
          return;
        }
        if (evType === 'ecosystem_reset') {
          const incomingResetId = Number((event as any).resetId) || Date.now();
          const st = gameState.current;
          if ((st as any).resetId !== incomingResetId) {
            (st as any).pendingResetSync = incomingResetId;
            (st as any).localPossessedDinoId = '';
            st.dinos = [];
            st.eggs = [];
            st.prey = [];
            st.critters = [];
            st.fishes = [];
            st.focusedId = '';
            st.focusLocked = false;
            st.deceasedDinos = [];
            setDeceasedDinos([]);
            addLog('Ecosystem reset — syncing authoritative server world!', 'alert');
            if (!isLoadingWorldRef.current) {
              loadAuthoritativeWorldFromServer(false);
            }
          }
          return;
        }
        const shadowState = {
          ...gameState.current,
          dinos: [],
          eggs: [],
          hazards: [],
          prey: [],
          combatTexts: gameState.current.combatTexts || [],
          tiktokSupporterQueue: [...(gameState.current.tiktokSupporterQueue || [])],
        } as any;
        setTiktokBroadcast((prev) =>
          processIncomingTikTokEvent(event, shadowState, prev, {
            addLog,
            playSound,
            onFocusDino: (dinoId) => {
              gameState.current.focusedId = dinoId;
              gameState.current.focusLocked = true;
            },
            simId: CANONICAL_SIM_ID,
          })
        );
      } catch (err: any) {
        sysLogger.error('EVENT', `Error processing incoming WebSocket event: ${err?.message || err}`);
      }
    });

    return () => {
      unsubscribeWs();
    };
  }, [user, simParam, isAuthorizedHost, showSponsorController, isPlayJoinMode, clientModeForced]);

  // Initial World Bootstrap Fallback & Continuous Server Stream Stall Auto-Recovery Watchdog
  useEffect(() => {
    const checkInitialBootstrap = async () => {
      if (isLoadingWorldRef.current || (gameState.current as any).authoritativeWorldLoaded) return;
      await loadAuthoritativeWorldFromServer(false);
    };
    const timer = setInterval(checkInitialBootstrap, 8000);

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        (gameState.current as any).lastSseTickMs = Date.now();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    const stallWatchdog = setInterval(async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      const st = gameState.current as any;
      if (!st.authoritativeWorldLoaded || isLoadingWorldRef.current) return;
      const lastTick = Number(st.lastSseTickMs || 0);
      const now = Date.now();
      if (
        lastTick > 0 &&
        now - lastTick > 25000 &&
        serverOnlineRef.current &&
        !serverSleepingRef.current
      ) {
        const silentMs = now - lastTick;
        // Advance lastSseTickMs immediately so overlapping watchdog ticks cannot fire while recovery is in flight
        st.lastSseTickMs = now;
        reportClientDiagnosticToServer(
          'app_stream_stall_detected',
          `No server tick received for ${silentMs}ms on ${getActiveClientRole()} view — querying /api/server/diagnostics and resyncing world.`,
          'WARN',
          { silentMs, role: getActiveClientRole(), serverTickCount: st.serverTickCount }
        );
        const diagData = await fetchServerDiagnostics();
        if (diagData) {
          sysLogger.warn(
            'EVENT',
            `[Server Diagnostics] online=${diagData.serverOnline}, sleeping=${diagData.serverSleeping}, serverTick=${diagData.serverTick}, timeSinceLastTickMs=${diagData.timeSinceLastTickMs}, wsClients=${diagData.wsClientsCount}, controllers=${diagData.activeControllersCount}`,
            diagData
          );
          if (Array.isArray(diagData.diagnosticsLog) && diagData.diagnosticsLog.length > 0) {
            const latestErr = diagData.diagnosticsLog[0];
            sysLogger.info(
              'EVENT',
              `[Latest Server Log] [${latestErr.level}] [${latestErr.phase}] ${latestErr.message}`,
              latestErr
            );
          }
          if (diagData.serverSleeping || !diagData.serverOnline) {
            sendServerControlViaWsOrHttp('ensure_running', CANONICAL_SIM_ID).catch(() => {});
          }
        }
        await loadAuthoritativeWorldFromServer(false, false);
        st.lastSseTickMs = Date.now();
      }
    }, 15000);

    return () => {
      clearInterval(timer);
      clearInterval(stallWatchdog);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
    };
  }, []);

  useEffect(() => {
    testConnection().catch(() => {});

    // Screen WakeLock so viewport stays awake while viewing or controlling
    let wakeLockSentinel: any = null;
    const requestScreenWakeLock = async () => {
      try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible') {
          wakeLockSentinel = await (navigator as any).wakeLock.request('screen');
        }
      } catch {
        // ignore if unsupported or denied
      }
    };
    requestScreenWakeLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        requestScreenWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const unsub = onAuthStateChanged(auth, async (u) => {
      setUser(u);
      const isHostUser = Boolean(u?.email && u.email.toLowerCase() === AUTHORIZED_HOST_EMAIL && !isPlayJoinMode);
      isAuthorizedHostRef.current = isHostUser;
      setAuthChecked(true);
      if (!hasCompletedInitialWorldLoadRef.current && !isLoadingWorldRef.current) {
        await loadAuthoritativeWorldFromServer(false);
      }
    });

    return () => {
      unsub();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (wakeLockSentinel && typeof wakeLockSentinel.release === 'function') {
        wakeLockSentinel.release().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (focusedDinoData?.genome) {
       const canvas = document.getElementById('neural-net-canvas') as HTMLCanvasElement;
       if (canvas) {
           const ctx = canvas.getContext('2d');
           if (ctx) {
               ctx.clearRect(0, 0, canvas.width, canvas.height);
               const genome = focusedDinoData.genome;
               // 15 inputs, 8 hidden, 4 outputs (based on current genetics)
               const I = 15, H = 8, O = 4;
               
               // Draw hidden from input
               let gIdx = 0;
               for (let i = 0; i < I; i++) {
                   for (let h = 0; h < H; h++) {
                       const weight = genome[gIdx++];
                       if (Math.abs(weight) > 0.3) {
                          ctx.beginPath();
                          ctx.moveTo(10, 5 + i * (54 / I));
                          ctx.lineTo(128, 5 + h * (54 / H));
                          ctx.strokeStyle = weight > 0 ? `rgba(52, 211, 153, ${Math.abs(weight)})` : `rgba(248, 113, 113, ${Math.abs(weight)})`;
                          ctx.lineWidth = Math.abs(weight) * 2;
                          ctx.stroke();
                       }
                   }
               }
               // Draw output from hidden
               for (let h = 0; h < H; h++) {
                   for (let o = 0; o < O; o++) {
                       const weight = genome[gIdx++];
                       if (Math.abs(weight) > 0.3) {
                          ctx.beginPath();
                          ctx.moveTo(128, 5 + h * (54 / H));
                          ctx.lineTo(246, 5 + o * (54 / O));
                          ctx.strokeStyle = weight > 0 ? `rgba(52, 211, 153, ${Math.abs(weight)})` : `rgba(248, 113, 113, ${Math.abs(weight)})`;
                          ctx.lineWidth = Math.abs(weight) * 2;
                          ctx.stroke();
                       }
                   }
               }
               
               // Draw nodes
               ctx.fillStyle = '#1e293b';
               ctx.strokeStyle = '#475569';
               ctx.lineWidth = 1;
               for (let i = 0; i < I; i++) { ctx.beginPath(); ctx.arc(10, 5 + i * (54 / I), 2, 0, Math.PI*2); ctx.fill(); ctx.stroke(); }
               for (let h = 0; h < H; h++) { ctx.beginPath(); ctx.arc(128, 5 + h * (54 / H), 3, 0, Math.PI*2); ctx.fill(); ctx.stroke(); }
               for (let o = 0; o < O; o++) { ctx.beginPath(); ctx.arc(246, 5 + o * (54 / O), 4, 0, Math.PI*2); ctx.fill(); ctx.stroke(); }
           }
       }
    }
  }, [focusedDinoData?.genome]);



  useEffect(() => {
    if (!isReady) return;
    let animationId: number;
    let lastHudSyncTime = 0;

    let lastFrameTime = performance.now();
    let lastAsyncServerTime = getServerNow(gameState.current);
    let asyncTickAccumulatorMs = 0;
    const ASYNC_SERVER_TICK_MS = 1000 / 60; // 16.6667ms base tick synchronized with server clock
    let frameCount = 0;
    let lastFpsTime = performance.now();
    let validationTickCount = 0;

    const buildDiagnostics = (phaseLabel: string) => {
      const st = gameState.current;
      return {
        phase: phaseLabel,
        masterTickPhase: st?.masterTickPhase ?? -1,
        ticks: st?.ticks ?? 0,
        serverTick: st?.serverTick ?? 0,
        dinosCount: st?.dinos?.length ?? 0,
        treesCount: st?.trees?.length ?? 0,
        preyCount: st?.prey?.length ?? 0,
        crittersCount: st?.critters?.length ?? 0,
        eggsCount: st?.eggs?.length ?? 0,
        nestsCount: st?.nests?.length ?? 0,
        scentMarksCount: st?.scentMarks?.length ?? 0,
        footprintsCount: st?.footprints?.length ?? 0,
        shockwavesCount: st?.shockwaves?.length ?? 0,
        focusedId: st?.focusedId ?? null,
        weather: st?.weather ?? 'UNKNOWN',
        season: st?.season ?? 'UNKNOWN',
      };
    };

    let loopHalted = false;

    const gameLoop = () => {
      if (loopHalted || sysLogger.fatalReport) return;
      animationId = requestAnimationFrame(gameLoop);

      try {
        if (!gameState.current.activeSenses) {
            gameState.current.activeSenses = { sight: true, smell: false, hearing: false };
        }
        const now = performance.now();
        const elapsedFrameMs = Math.min(80, Math.max(0, now - lastFrameTime));
        lastFrameTime = now;

        frameCount++;
        if (now - lastFpsTime >= 1000) {
            frameCount = 0;
            lastFpsTime = now;
        }

        validationTickCount++;
        if (validationTickCount >= 600) {
            validationTickCount = 0;
            try {
              validateEcosystemCharacters(gameState.current.dinos);
            } catch (valErr) {
              sysLogger.warn('VALIDATION', 'Character validation warning', valErr);
            }
        }

        try {
          if (showSponsorController) {
            gameState.current.isManualCamera = false;
          }
          const speedMult = Math.max(1, Math.floor(gameState.current.speedMultiplier || 1));
          asyncTickAccumulatorMs += elapsedFrameMs * speedMult;

          let stepsToRun = Math.floor(asyncTickAccumulatorMs / ASYNC_SERVER_TICK_MS);
          if (stepsToRun > 3 * speedMult) {
            stepsToRun = 3 * speedMult;
            asyncTickAccumulatorMs = 0;
          } else if (stepsToRun > 0) {
            asyncTickAccumulatorMs -= stepsToRun * ASYNC_SERVER_TICK_MS;
          }

          // All clients smoothly resimulate/interpolate frames at a strict 60Hz fixed timestep ONLY while the authoritative server is ONLINE.
          const localPossessedId = (gameState.current as any).localPossessedDinoId || null;
          if (serverOnlineRef.current && stepsToRun > 0) {
            for (let i = 0; i < stepsToRun; i++) {
              interpolateRemoteDinos(gameState.current, 1 / 60, localPossessedId);
            }
          }

          // Auto-director camera cycling when camera focus is unlocked and player is not in Live Controller mode
          const st = gameState.current;
          if (serverOnlineRef.current && !st.focusLocked && !st.isManualCamera && !showSponsorController && !localPossessedId) {
            st.focusTimer = (st.focusTimer ?? 900) - 1;
            if (st.focusTimer <= 0 && st.dinos.length > 0) {
              const living = st.dinos.filter((d) => !d.dead && d.health > 0);
              if (living.length > 0) {
                const activeCandidates = living.filter(
                  (d) =>
                    d.id !== st.focusedId &&
                    (d.isLiveControlled ||
                      d.state === 'attacking' ||
                      d.state === 'chasing' ||
                      d.state === 'running' ||
                      d.isMatriarch)
                );
                const pool = activeCandidates.length > 0 ? activeCandidates : living;
                const nextDino = pool[Math.floor(Math.random() * pool.length)];
                if (nextDino) {
                  st.focusedId = nextDino.id;
                  st.focusTimer = 900;
                }
              }
            }
          }
        } catch (err) {
          loopHalted = true;
          cancelAnimationFrame(animationId);
          sysLogger.reportFatalError(
            `interpolateRemoteDinos (phase=${gameState.current?.masterTickPhase ?? 'unknown'})`,
            err,
            buildDiagnostics('interpolateRemoteDinos')
          );
          return;
        }
        
        const hrs = Math.floor(gameState.current.timeOfDay).toString().padStart(2, '0');
        const mins = Math.floor((gameState.current.timeOfDay % 1) * 60).toString().padStart(2, '0');
        const todStr = `${hrs}:${mins}`;
        const temp = gameState.current.temperature !== undefined ? Math.round(gameState.current.temperature) : 15;
        const hum = gameState.current.humidity !== undefined ? Math.round(gameState.current.humidity) : 40;
        
        const currentStatus = `STATUS: ${gameState.current.weather} | ${gameState.current.season} | ${temp}°C | ${hum}% | ${todStr}`;
        
        try {
          if (containerRef.current && canvasRef.current) {
            const cw = Math.round(containerRef.current.clientWidth);
            const ch = Math.round(containerRef.current.clientHeight);
            const hudDpr = Math.max(1.5, Math.min(2.25, typeof window !== 'undefined' ? (window.devicePixelRatio || 1.5) : 1.5));
            const targetOverlayW = Math.round(cw * hudDpr);
            const targetOverlayH = Math.round(ch * hudDpr);
            if (
              cw > 0 &&
              ch > 0 &&
              (canvasRef.current.width !== cw ||
                canvasRef.current.height !== ch ||
                (overlayCanvasRef.current &&
                  (overlayCanvasRef.current.width !== targetOverlayW || overlayCanvasRef.current.height !== targetOverlayH)) ||
                gameState.current.CANVAS_W !== cw ||
                gameState.current.CANVAS_H !== ch)
            ) {
              canvasRef.current.width = cw;
              canvasRef.current.height = ch;
              if (overlayCanvasRef.current) {
                overlayCanvasRef.current.width = targetOverlayW;
                overlayCanvasRef.current.height = targetOverlayH;
              }
              gameState.current.CANVAS_W = cw;
              gameState.current.CANVAS_H = ch;
              const maxTwByWidth = (cw * 0.95) / GRID_SIZE;
              const maxTwByHeight = ((ch * 0.8) * 2) / GRID_SIZE;
              let baseTw = Math.floor(Math.min(maxTwByWidth, maxTwByHeight));
              if (baseTw < 14) baseTw = 16;
              if (baseTw % 2 !== 0) baseTw--;
              gameState.current.baseTw = baseTw;
            }
          }
          renderEcosystem(
              canvasRef.current?.getContext('2d') || null, 
              canvasRef.current, 
              gameState.current, 
              uiHiddenRef.current, 
              gameState.current.zoom,
              { 
                 status: currentStatus, 
                 isRecordingUI: gameState.current.isRecording, 
                 recordingTime: gameState.current.recordingTime, 
                 eventLogs: gameState.current.logs 
              },
              overlayCanvasRef.current?.getContext('2d') || null
          );
        } catch (err) {
          loopHalted = true;
          cancelAnimationFrame(animationId);
          sysLogger.reportFatalError('renderEcosystem (2D Canvas)', err, buildDiagnostics('renderEcosystem'));
          return;
        }
        
        // Throttle React HUD state updates to 10 Hz (every 100ms) while the 60 FPS canvas and 3D scene
        // read directly from gameState.current without triggering React reconciliation every frame.
        const hudIntervalMs = 100;
        if (now - lastHudSyncTime >= hudIntervalMs) {
          lastHudSyncTime = now;
          if (now - ((gameState.current as any)._lastMemLogMs || 0) >= 15000) {
            (gameState.current as any)._lastMemLogMs = now;
            sysLogger.logMemoryTelemetry(gameState.current);
          }
          try {
            gameState.current.logs = (gameState.current.logs || []).filter(l => Date.now() - l.createdAt < 4000);
            setEventLogs([...gameState.current.logs.slice(0, 2)]);
            setEnvStatus({ weather: gameState.current.weather, season: gameState.current.season, temp, hum, todStr, timeOfDay: gameState.current.timeOfDay });
            if (!isManualZoomRef.current) {
              const z = Math.max(1.0, Math.min(30.0, Math.round(gameState.current.zoom * 10) / 10));
              setZoomLevel(prev => (Math.abs(prev - z) >= 0.2 ? z : prev));
            }
            
            // Update pack stats
            if (gameState.current.deceasedDinos && gameState.current.deceasedDinos.length > 0) {
                setDeceasedDinos([...gameState.current.deceasedDinos]);
            } else {
                setDeceasedDinos([]);
            }
            if (!(gameState.current as any).isLivePlayerView) {
              setPackStats(computePackStats(gameState.current));
            }
            
            const focusedDino = gameState.current.dinos.find(d => d.id === gameState.current.focusedId);
            const focusedEgg = !focusedDino ? gameState.current.eggs.find(e => e.id === gameState.current.focusedId) : null;
            
            if (focusedDino) {
                const nowInspectMs = Date.now();
                if (
                  !focusedDino.isLiveControlled &&
                  nowInspectMs - Number((focusedDino as any)._lastDetailFetchAt || 0) > 2500
                ) {
                  (focusedDino as any)._lastDetailFetchAt = nowInspectMs;
                  const inspectId = focusedDino.id;
                  fetch(`/api/dino/${encodeURIComponent(inspectId)}`)
                    .then((r) => (r.ok ? r.json() : null))
                    .then((res) => {
                      if (res?.success && res.dino) {
                        const target = gameState.current.dinos.find((d) => d.id === inspectId);
                        if (target) {
                          Object.assign(target, res.dino);
                        }
                      }
                    })
                    .catch(() => {});
                }
                const prog = DreamcatcherDNASystem.computeStageAndOverallProgress(focusedDino);
                const stageProgress = prog.stageProgress;
                const overallProgress = prog.overallProgress;
                const safeTier =
                    focusedDino.tier ||
                    (overallProgress > 100
                        ? 'ancient'
                        : overallProgress >= 88
                          ? 'elder'
                          : overallProgress >= 66
                            ? 'adult'
                            : overallProgress >= 33
                              ? 'sub-adult'
                              : overallProgress >= 10
                                ? 'juvenile'
                                : 'hatchling');

                setFocusedDinoData({
                    id: focusedDino.id,
                    genome: focusedDino.genome,
                    isMatriarch: focusedDino.isMatriarch,
                    name: focusedDino.name, 
                    tier: safeTier,
                    subspecies: focusedDino.subspecies || (focusedDino.species === 'carnivore' ? 'Trex' : (focusedDino.species === 'piscivore' ? 'Pterodactylus' : 'Triceratops')),
                    health: (focusedDino.health / (focusedDino.maxHealth || 100)) * 100,
                    hunger: focusedDino.hunger, thirst: focusedDino.thirst, thought: focusedDino.thought, species: focusedDino.species,
                    priorityThought: focusedDino.priorityThought,
                    roleTitle: focusedDino.roleTitle,
                    roleObjective: focusedDino.roleObjective,
                    role: focusedDino.role,
                    traits: focusedDino.traits,
                    growthProgress: stageProgress,
                    overallProgress: overallProgress,
                    dietQuality: focusedDino.dietQuality,
                    experiences: focusedDino.experiences,
                    currentSenses: focusedDino.currentSenses,
                    focusTimer: gameState.current.focusTimer,
                    focusLocked: gameState.current.focusLocked,
                    hungerThreshold: focusedDino.hungerThreshold,
                    thirstThreshold: focusedDino.thirstThreshold,
                    boneDensity: focusedDino.boneDensity,
                    olfactoryReceptor: focusedDino.olfactoryReceptor,
                    metabolicEfficiency: focusedDino.metabolicEfficiency,
                    staminaDecayRate: focusedDino.staminaDecayRate,
                    maxSprintSpeed: focusedDino.maxSprintSpeed,
                    jawTensionThreshold: focusedDino.jawTensionThreshold,
                    turningAgility: focusedDino.turningAgility,
                    packCohesionAffinity: focusedDino.packCohesionAffinity,
                    stamina: focusedDino.stamina,
                    maxStamina: focusedDino.maxStamina,
                    incubationProgress: focusedDino.incubationProgress ?? (focusedDino.gestation !== undefined ? focusedDino.gestation / 100 : undefined),
                    isNapping: focusedDino.isNapping,
                    isCrouchWalking: focusedDino.isCrouchWalking,
                    bleedStacks: focusedDino.bleedStacks,
                    grabTargetId: focusedDino.grabTargetId,
                    grabbedById: focusedDino.grabbedById,
                });
            } else if (focusedEgg) {
                const eggSub = (focusedEgg as any).subspecies || (focusedEgg.species === 'carnivore' ? 'Trex' : (focusedEgg.species === 'piscivore' ? 'Pterodactylus' : 'Triceratops'));
                const eggTimer = focusedEgg.timer ?? 0;
                setFocusedDinoData({
                    id: focusedEgg.id,
                    name: focusedEgg.supporter ? `Egg • ${focusedEgg.supporter}` : "Incubating Egg", 
                    tier: "hatchling",
                    subspecies: eggSub,
                    health: 100,
                    hunger: 100,
                    thirst: 100,
                    thought: `Incubating in nest (${Math.max(1, Math.ceil(eggTimer / 60))}s until hatch)`,
                    species: focusedEgg.species,
                    role: 'incubating',
                    growthProgress: Math.min(100, Math.max(0, 100 - (eggTimer / 600) * 100)),
                    overallProgress: Math.min(100, Math.max(0, 100 - (eggTimer / 600) * 100)),
                    focusTimer: gameState.current.focusTimer,
                    focusLocked: gameState.current.focusLocked,
                    boneDensity: focusedEgg.boneDensity,
                    olfactoryReceptor: focusedEgg.olfactoryReceptor,
                    metabolicEfficiency: focusedEgg.metabolicEfficiency,
                    staminaDecayRate: focusedEgg.staminaDecayRate,
                    maxSprintSpeed: focusedEgg.maxSprintSpeed,
                    jawTensionThreshold: focusedEgg.jawTensionThreshold,
                    turningAgility: focusedEgg.turningAgility,
                    packCohesionAffinity: focusedEgg.packCohesionAffinity,
                });
            }
          } catch (uiErr) {
            loopHalted = true;
            cancelAnimationFrame(animationId);
            sysLogger.reportFatalError('UI State Sync (gameLoop)', uiErr, buildDiagnostics('uiStateSync'));
            return;
          }
        }
      } catch (loopErr) {
        loopHalted = true;
        cancelAnimationFrame(animationId);
        sysLogger.reportFatalError('Critical gameLoop Top-Level', loopErr, buildDiagnostics('gameLoopTopLevel'));
        return;
      }
    };
    
    gameLoop();

    const localSaveInterval = setInterval(() => {
       if (!(gameState.current as any).isLivePlayerView) {
         saveToLocalStorage();
       }
    }, 15000); // Save locally every 15 seconds on Host only (never block Live Controller clients)

    const cloudSaveInterval = setInterval(() => {
       if (user && !quotaExceeded.current) {
          saveSimulation();
       }
    }, 180000); // Save to cloud every 3 minutes if logged in and quota allows

    let resizeRaf = 0;
    const observer = new ResizeObserver(entries => {
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      resizeRaf = requestAnimationFrame(() => {
        for (const entry of entries) {
          const width = Math.round(entry.contentRect.width);
          const height = Math.round(entry.contentRect.height);
          if (canvasRef.current && width > 0 && height > 0) {
            if (canvasRef.current.width === width && canvasRef.current.height === height) {
              continue;
            }
            canvasRef.current.width = width;
            canvasRef.current.height = height;
            if (overlayCanvasRef.current) {
              overlayCanvasRef.current.width = width;
              overlayCanvasRef.current.height = height;
            }
            gameState.current.CANVAS_W = width;
            gameState.current.CANVAS_H = height;

            const maxTwByWidth = (width * 0.95) / GRID_SIZE;
            const maxTwByHeight = (height * 0.8) * 2 / GRID_SIZE;
            let baseTw = Math.floor(Math.min(maxTwByWidth, maxTwByHeight));
            if (baseTw < 14) baseTw = 16;
            if (baseTw % 2 !== 0) baseTw--;
            gameState.current.baseTw = baseTw;
          }
        }
      });
    });

    if (containerRef.current) {
      const w = containerRef.current.clientWidth || window.innerWidth || 1080;
      const h = containerRef.current.clientHeight || window.innerHeight || 1920;
      if (canvasRef.current) {
        canvasRef.current.width = w;
        canvasRef.current.height = h;
        if (overlayCanvasRef.current) {
          overlayCanvasRef.current.width = w;
          overlayCanvasRef.current.height = h;
        }

        const handleContextLost = (e: Event) => {
          e.preventDefault();
          console.warn('[MapCanvas] 2D Context lost - prevented browser Aw Snap replacement');
        };
        const handleContextRestored = () => {
          console.info('[MapCanvas] 2D Context restored');
        };
        canvasRef.current.addEventListener('contextlost', handleContextLost as EventListener);
        canvasRef.current.addEventListener('contextrestored', handleContextRestored as EventListener);
      }
      gameState.current.CANVAS_W = w;
      gameState.current.CANVAS_H = h;
      const maxTwByWidth = (w * 0.95) / GRID_SIZE;
      const maxTwByHeight = (h * 0.8) * 2 / GRID_SIZE;
      let baseTw = Math.floor(Math.min(maxTwByWidth, maxTwByHeight));
      if (baseTw < 14) baseTw = 16;
      if (baseTw % 2 !== 0) baseTw--;
      gameState.current.baseTw = baseTw;
      observer.observe(containerRef.current);
    }
    
    return () => {
      cancelAnimationFrame(animationId);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      clearInterval(localSaveInterval);
      clearInterval(cloudSaveInterval);
      observer.disconnect();
    };
  }, [isReady]);

  const didDragRef = useRef(false);

  const isAnyModalOrPanelOpen = () => {
    return Boolean(
      showSponsorController ||
      packSummaryOpen ||
      menuOpen ||
      showDreamcatcherModal ||
      showPaleoModal ||
      showHeadlessModal ||
      showEggModal ||
      showShareModal ||
      showTraitsPopover ||
      showSensesPanel ||
      showServerDiagnosticsModal ||
      majorEvent
    );
  };

  const [hostTargetFps, setHostTargetFps] = useState<30 | 60>(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('crater_target_fps') : null;
    return saved === '30' ? 30 : 60;
  });

  const handleToggleHostFps = () => {
    setHostTargetFps((prev) => {
      const next = prev === 60 ? 30 : 60;
      (gameState.current as any).targetFps = next;
      if (typeof window !== 'undefined') {
        window.localStorage.setItem('crater_target_fps', String(next));
      }
      addLog(`3D Perspective render rate set to ${next} FPS`, 'info');
      return next;
    });
  };

  const handleContainerTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (showSponsorController || isAnyModalOrPanelOpen()) {
      cameraDragRef.current = null;
      pinchStartDistRef.current = null;
      pinchStartZoomRef.current = null;
      return;
    }

    if (e.touches.length >= 2) {
      // Cleanly transition to pinch-zoom: cancel any active single-touch camera drag
      cameraDragRef.current = null;
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const dist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
      pinchStartDistRef.current = Math.max(10, dist);
      pinchStartZoomRef.current = gameState.current.zoom;
      return;
    }

    if (e.touches.length === 1) {
      // Reset any pinch-zoom artifacts so single press never zooms
      pinchStartDistRef.current = null;
      pinchStartZoomRef.current = null;

      const t = e.touches[0];
      const clientY = t.clientY;
      const isBelowStatusBar = clientY > 52;
      const isAboveCard = uiHiddenRef.current || clientY < (window.innerHeight - 170);

      if (isBelowStatusBar && isAboveCard) {
        cameraDragRef.current = {
          startX: t.clientX,
          startY: t.clientY,
          lastX: t.clientX,
          lastY: t.clientY,
          active: true,
          hasMoved: false,
        };
      }
    }
  };

  const handleContainerTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (showSponsorController) {
      cameraDragRef.current = null;
      return;
    }
    // Two-finger pinch to control zoom
    if (e.touches.length >= 2 && pinchStartDistRef.current && pinchStartZoomRef.current) {
      const t0 = e.touches[0];
      const t1 = e.touches[1];
      const curDist = Math.hypot(t0.clientX - t1.clientX, t0.clientY - t1.clientY);
      const ratio = curDist / pinchStartDistRef.current;
      const newZoom = Math.max(1.0, Math.min(30.0, pinchStartZoomRef.current * ratio));
      gameState.current.zoom = newZoom;
      gameState.current.manualZoom = newZoom;
      isManualZoomRef.current = true;
      setZoomLevel(Math.round(newZoom * 10) / 10);
      if (e.cancelable) e.preventDefault();
      return;
    }

    // Single-finger camera movement
    if (e.touches.length === 1 && cameraDragRef.current?.active) {
      const t = e.touches[0];
      const totalDist = Math.hypot(
        t.clientX - cameraDragRef.current.startX,
        t.clientY - cameraDragRef.current.startY
      );

      if (totalDist > 6 || cameraDragRef.current.hasMoved) {
        cameraDragRef.current.hasMoved = true;
        if (!uiHiddenRef.current) {
          setUiHidden(true); // "Change to the no UI and do the movement"
          sysLogger.log('ACTION', '[App] Manual camera drag initiated - entering cinematic view');
        }

        // Pause selected character switch timer
        gameState.current.focusTimer = 999999;

        const dx = t.clientX - cameraDragRef.current.lastX;
        const dy = t.clientY - cameraDragRef.current.lastY;
        const st = gameState.current as any;

        if (st.isPure3DPerspective) {
          // In Pure 3D Perspective mode, dragging orbits the 3D camera & turns the focused dinosaur's head
          st.isDraggingLook = true;
          let nextYaw = (Number(st.cameraLookYawOffset) || 0) + dx * 0.0085;
          while (nextYaw > Math.PI) nextYaw -= Math.PI * 2;
          while (nextYaw < -Math.PI) nextYaw += Math.PI * 2;
          const curPitch = typeof st.cameraLookPitch === 'number' ? st.cameraLookPitch : 0.42;
          st.cameraLookYawOffset = nextYaw;
          st.cameraLookPitch = Math.max(0.14, Math.min(1.18, curPitch + dy * 0.0055));
        } else {
          gameState.current.isManualCamera = true;
          const tw = gameState.current.baseTw * gameState.current.zoom;
          const th = tw / 2;
          const dTileX = (dy / (th / 2) + dx / (tw / 2)) * 0.5;
          const dTileY = (dy / (th / 2) - dx / (tw / 2)) * 0.5;

          gameState.current.cameraX = Math.max(2, Math.min(GRID_SIZE - 3, gameState.current.cameraX - dTileX));
          gameState.current.cameraY = Math.max(2, Math.min(GRID_SIZE - 3, gameState.current.cameraY - dTileY));
        }

        cameraDragRef.current.lastX = t.clientX;
        cameraDragRef.current.lastY = t.clientY;
        if (e.cancelable) e.preventDefault();
      }
    }
  };

  const handleContainerTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    (gameState.current as any).isDraggingLook = false;
    if (showSponsorController) {
      cameraDragRef.current = null;
      pinchStartDistRef.current = null;
      pinchStartZoomRef.current = null;
      return;
    }
    if (e.touches.length === 0) {
      pinchStartDistRef.current = null;
      pinchStartZoomRef.current = null;
      if (cameraDragRef.current) {
        if (cameraDragRef.current.hasMoved) {
          didDragRef.current = true;
          setTimeout(() => { didDragRef.current = false; }, 350);
        }
        cameraDragRef.current = null;
      }
    } else if (e.touches.length === 1) {
      // Transition from 2 fingers to 1 finger: safely reset pinch and re-anchor drag
      pinchStartDistRef.current = null;
      pinchStartZoomRef.current = null;
      const t = e.touches[0];
      cameraDragRef.current = {
        startX: t.clientX,
        startY: t.clientY,
        lastX: t.clientX,
        lastY: t.clientY,
        active: true,
        hasMoved: false,
      };
    }
  };

  const handleContainerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (showSponsorController || isAnyModalOrPanelOpen()) return;
    if ((e.target as HTMLElement).closest("button, input, a, [role=\"button\"], .pointer-events-auto")) return;

    const clientY = e.clientY;
    const isBelowStatusBar = clientY > 52;
    const isAboveCard = uiHiddenRef.current || clientY < (window.innerHeight - 170);

    if (isBelowStatusBar && isAboveCard) {
      cameraDragRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        active: true,
        hasMoved: false,
      };
    }
  };

  const handleContainerMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (showSponsorController) {
      cameraDragRef.current = null;
      return;
    }
    if (cameraDragRef.current?.active) {
      const totalDist = Math.hypot(
        e.clientX - cameraDragRef.current.startX,
        e.clientY - cameraDragRef.current.startY
      );

      if (totalDist > 6 || cameraDragRef.current.hasMoved) {
        cameraDragRef.current.hasMoved = true;
        if (!uiHiddenRef.current) {
          setUiHidden(true); // "Change to the no UI and do the movement"
        }

        // Pause selected character switch timer
        gameState.current.focusTimer = 999999;

        const dx = e.clientX - cameraDragRef.current.lastX;
        const dy = e.clientY - cameraDragRef.current.lastY;
        const st = gameState.current as any;

        if (st.isPure3DPerspective) {
          // In Pure 3D Perspective mode, dragging orbits the 3D camera & turns the focused dinosaur's head
          st.isDraggingLook = true;
          let nextYaw = (Number(st.cameraLookYawOffset) || 0) + dx * 0.0085;
          while (nextYaw > Math.PI) nextYaw -= Math.PI * 2;
          while (nextYaw < -Math.PI) nextYaw += Math.PI * 2;
          const curPitch = typeof st.cameraLookPitch === 'number' ? st.cameraLookPitch : 0.42;
          st.cameraLookYawOffset = nextYaw;
          st.cameraLookPitch = Math.max(0.14, Math.min(1.18, curPitch + dy * 0.0055));
        } else {
          gameState.current.isManualCamera = true;
          const tw = gameState.current.baseTw * gameState.current.zoom;
          const th = tw / 2;
          const dTileX = (dy / (th / 2) + dx / (tw / 2)) * 0.5;
          const dTileY = (dy / (th / 2) - dx / (tw / 2)) * 0.5;

          gameState.current.cameraX = Math.max(2, Math.min(GRID_SIZE - 3, gameState.current.cameraX - dTileX));
          gameState.current.cameraY = Math.max(2, Math.min(GRID_SIZE - 3, gameState.current.cameraY - dTileY));
        }

        cameraDragRef.current.lastX = e.clientX;
        cameraDragRef.current.lastY = e.clientY;
      }
    }
  };

  const handleContainerMouseUp = () => {
    (gameState.current as any).isDraggingLook = false;
    if (cameraDragRef.current) {
      if (cameraDragRef.current.hasMoved) {
        didDragRef.current = true;
        setTimeout(() => { didDragRef.current = false; }, 120);
      }
      cameraDragRef.current = null;
    }
  };

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (showSponsorController || didDragRef.current) return;
    if ((e.target as HTMLElement).closest("button, input, a, [role=\"button\"], .pointer-events-auto")) {
      return;
    }

    // In hidden UI mode, tap anywhere restores UI and smoothly centers back onto living focused dinosaur
    if (uiHiddenRef.current) {
      setUiHidden(false);
      gameState.current.isManualCamera = false;
      gameState.current.focusTimer = 900;
      const target = gameState.current.dinos.find(d => d.id === gameState.current.focusedId && !d.dead && d.state !== 'dead')
        || gameState.current.eggs.find(e => e.id === gameState.current.focusedId)
        || gameState.current.dinos.find(d => !d.dead && d.state !== 'dead')
        || gameState.current.dinos[0];
      if (target) {
        gameState.current.focusedId = target.id;
        gameState.current.cameraX = target.x;
        gameState.current.cameraY = target.y;
      }
      return;
    }

    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const clientX = e.clientX - rect.left;
    const clientY = e.clientY - rect.top;

    const state = gameState.current;
    const curW = rect.width || state.CANVAS_W || window.innerWidth;
    const curH = rect.height || state.CANVAS_H || window.innerHeight;
    const cx = curW / 2;
    const cy = curH / 2;
    const tw = state.baseTw * state.zoom;
    const th = tw / 2;
    const ox = cx - (state.cameraX - state.cameraY) * (tw / 2);
    const oy = cy - (state.cameraX + state.cameraY) * (th / 2);

    const project3D = (state as any)._threeProjectToScreen as
      | ((tx: number, ty: number, extraWorldY?: number) => { px: number; py: number; visible: boolean; scale: number; dist: number })
      | undefined;

    let closestDino: Dino | null = null;
    let minDistance = 65;

    for (const d of state.dinos) {
      let dpx = 0;
      let dpy = 0;
      if (project3D && (state as any).isPure3DPerspective) {
        const proj = project3D(d.x, d.y, 8 + (d.size || 0.85) * 6);
        if (!proj.visible) continue;
        dpx = proj.px;
        dpy = proj.py;
      } else {
        const gridX = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(d.x)));
        const gridY = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(d.y)));
        const dZ = (state.grid[gridX]?.[gridY]?.z || 0) * (th / 4);
        dpx = ox + (d.x - d.y) * (tw / 2);
        dpy = oy + (d.x + d.y) * (th / 2) - dZ;
      }

      const dist = Math.hypot(clientX - dpx, clientY - dpy);
      const hitRadius = Math.max(42, (d.size || 1) * 32);
      if (dist < hitRadius && dist < minDistance) {
        minDistance = dist;
        closestDino = d;
      }
    }

    if (closestDino) {
      state.focusedId = closestDino.id;
      state.focusLocked = true;
      state.nextFocusedId = undefined;
      state.focusTimer = 900;
      state.eventTimer = 0;
      state.cameraX = closestDino.x;
      state.cameraY = closestDino.y;
      (state as any).cameraLookYawOffset = 0;
      if (state.manualZoom != null) {
        state.zoom = state.manualZoom;
      } else {
        state.zoom = 5.0; // 5x is the standard close-up point
      }
      return;
    }

    for (const egg of state.eggs) {
      let epx = 0;
      let epy = 0;
      if (project3D && (state as any).isPure3DPerspective) {
        const proj = project3D(egg.x, egg.y, 4);
        if (!proj.visible) continue;
        epx = proj.px;
        epy = proj.py;
      } else {
        const gridX = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(egg.x)));
        const gridY = Math.max(0, Math.min(GRID_SIZE - 1, Math.floor(egg.y)));
        const eZ = (state.grid[gridX]?.[gridY]?.z || 0) * (th / 4);
        epx = ox + (egg.x - egg.y) * (tw / 2);
        epy = oy + (egg.x + egg.y) * (th / 2) - eZ;
      }

      const dist = Math.hypot(clientX - epx, clientY - epy);
      if (dist < 38 && dist < minDistance) {
        minDistance = dist;
        state.focusedId = egg.id;
        state.focusLocked = true;
        state.nextFocusedId = undefined;
        state.focusTimer = 900;
        state.eventTimer = 0;
        state.cameraX = egg.x;
        state.cameraY = egg.y;
        if (state.manualZoom != null) {
          state.zoom = state.manualZoom;
        } else {
          state.zoom = 5.5;
        }
        return;
      }
    }
  };

  const zoomToSliderValue = (z: number): number => {
    if (z <= 5.0) return Math.max(0, ((z - 1.0) / 4.0) * 70);
    if (z <= 10.0) return 70 + ((z - 5.0) / 5.0) * 10;
    if (z <= 20.0) return 80 + ((z - 10.0) / 10.0) * 10;
    return Math.min(100, 90 + ((z - 20.0) / 10.0) * 10);
  };

  const sliderValueToZoom = (s: number): number => {
    if (s <= 70) return Math.round((1.0 + (s / 70) * 4.0) * 10) / 10;
    if (s <= 80) return Math.round((5.0 + ((s - 70) / 10) * 5.0) * 10) / 10;
    if (s <= 90) return Math.round((10.0 + ((s - 80) / 10) * 10.0) * 10) / 10;
    return Math.round((20.0 + ((s - 90) / 10) * 10.0) * 10) / 10;
  };

  const handleZoomStep = (direction: 1 | -1) => {
    const currentZ = zoomLevel;
    let next: number;
    if (direction > 0) {
      if (currentZ < 4.9) next = Math.min(5.0, currentZ + 0.5);
      else if (currentZ < 9.5) next = 10.0;
      else if (currentZ < 19.5) next = 20.0;
      else next = 30.0;
    } else {
      if (currentZ > 20.5) next = 20.0;
      else if (currentZ > 10.5) next = 10.0;
      else if (currentZ > 5.2) next = 5.0;
      else next = Math.max(1.0, currentZ - 0.5);
    }
    handleZoomChange(Math.round(next * 10) / 10);
  };

  const handleWheel = (e: React.WheelEvent) => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('.overflow-y-auto, .overflow-auto, [data-scrollable="true"]')) {
      return;
    }
    const currentZ = gameState.current.manualZoom != null ? gameState.current.manualZoom : gameState.current.zoom;
    let nextZoom: number;
    if (e.deltaY < 0) {
      // Zooming in
      if (currentZ < 4.9) nextZoom = Math.min(5.0, currentZ + 0.25);
      else if (currentZ < 9.5) nextZoom = 10.0;
      else if (currentZ < 19.5) nextZoom = 20.0;
      else nextZoom = 30.0;
    } else {
      // Zooming out towards whole map view
      if (currentZ > 20.5) nextZoom = 20.0;
      else if (currentZ > 10.5) nextZoom = 10.0;
      else if (currentZ > 5.2) nextZoom = 5.0;
      else nextZoom = Math.max(1.0, currentZ - 0.25);
    }
    handleZoomChange(Math.round(nextZoom * 10) / 10);
  };

  return (
    <div className={isVerticalStreamMode ? "app-viewport-screen bg-black flex items-center justify-center overflow-hidden" : "app-viewport-screen bg-slate-950 overflow-hidden"}>
    {authChecked && !isAuthorizedHost && !isViewerMode && !clientModeForced && (() => {
      const publishedJoinLink = getPublicJoinLink(CANONICAL_SIM_ID);
      const publishedQrUrl = getQrCodeImageUrl(publishedJoinLink, 180);
      return (
        <div className="fixed inset-0 z-[9000] bg-slate-950/95 backdrop-blur-md flex flex-col items-center justify-center text-white p-6 overflow-y-auto">
          <div className="max-w-md w-full bg-slate-900/95 border border-white/15 rounded-2xl p-6 shadow-2xl flex flex-col items-center gap-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-400">
              <Lock size={24} />
            </div>
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-full border border-amber-400/30">
                Single Authoritative Server • Published Link
              </span>
              <h1 className="text-2xl font-black mt-2">Alberta Crater Live Server</h1>
              <p className="text-xs text-slate-400 mt-1">
                Please sign in with Google to authenticate and access the authoritative simulation server, or join the live server below as a TikTok player.
              </p>
            </div>

            {authErrorMsg && (
              <div className="w-full p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 font-semibold">
                {authErrorMsg}
              </div>
            )}

            <div className="flex flex-col gap-2.5 w-full">
              <button
                onClick={login}
                className="w-full py-3 px-4 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black rounded-xl flex items-center justify-center gap-2 transition-all shadow-lg shadow-amber-500/20 cursor-pointer text-xs uppercase tracking-wider"
              >
                <LogIn size={16} /> Sign In with Google to Access Server
              </button>
              <button
                onClick={() => {
                  setClientModeForced(true);
                  setShowSponsorController(true);
                }}
                className="w-full py-3 px-4 bg-gradient-to-r from-[#25F4EE] via-emerald-400 to-[#FE2C55] hover:opacity-95 text-slate-950 font-black rounded-xl transition-all cursor-pointer text-xs uppercase tracking-wider shadow-lg"
              >
                Join Live Server as TikTok Player →
              </button>
            </div>

            {/* Scannable QR Code + Copy URL for Published Server */}
            <div className="w-full pt-3 border-t border-white/10 flex flex-col items-center gap-2.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                Scan QR Code or Copy Published Join URL
              </span>
              <div className="bg-white p-2 rounded-xl shadow-md">
                <img
                  src={publishedQrUrl}
                  alt="Scan to join Published Live Server"
                  className="w-32 h-32 rounded-lg block"
                />
              </div>
              <div className="w-full flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={publishedJoinLink}
                  className="flex-1 bg-black/60 border border-white/15 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-emerald-300 select-all focus:outline-none"
                />
                <button
                  onClick={copyLiveLink}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  {copiedLink ? <Check size={13} /> : <Copy size={13} />}
                  {copiedLink ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    })()}
    <SafariFullscreenBanner
      visible={showSafariFsBanner}
      isInIframe={safariEnv.isInIframe}
      isIOS={safariEnv.isIOS}
      onClose={() => setShowSafariFsBanner(false)}
    />
    {(worldLoadState.loading || worldLoadState.error) && !(gameState.current as any)?.authoritativeWorldLoaded && (
      <div className="fixed inset-0 z-[9500] bg-slate-950/92 backdrop-blur-md flex flex-col items-center justify-center p-4 text-white">
        <div className="w-full max-w-md bg-slate-900/95 border border-emerald-400/35 rounded-2xl p-5 shadow-2xl flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-400 shrink-0">
                <Globe size={18} className="animate-spin" />
              </div>
              <div>
                <div className="text-[10px] font-mono font-black uppercase tracking-widest text-emerald-300">
                  Crater March · Live World Stream
                </div>
                <h2 className="text-sm sm:text-base font-black text-white">
                  {worldLoadState.error ? 'Connection Delayed' : 'Loading Live Prehistoric World...'}
                </h2>
              </div>
            </div>
            <span className="font-mono font-black text-sm text-emerald-300 tabular-nums">
              {worldLoadState.progressPct}%
            </span>
          </div>

          <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-white/10">
            <div
              className="h-full bg-gradient-to-r from-emerald-500 via-[#25F4EE] to-amber-400 transition-all duration-150"
              style={{ width: `${Math.max(6, Math.min(100, worldLoadState.progressPct))}%` }}
            />
          </div>

          <div className="text-xs text-slate-300 font-medium">
            {worldLoadState.error || worldLoadState.stage}
          </div>

          <div className="grid grid-cols-3 gap-2 bg-slate-950/80 border border-white/10 rounded-xl p-2.5 text-center font-mono">
            <div className="flex flex-col">
              <span className="text-[9px] uppercase text-slate-400">Downloaded</span>
              <span className="text-xs font-bold text-white tabular-nums">
                {Math.round(worldLoadState.bytesLoaded / 1024)} / {Math.max(1, Math.round(worldLoadState.totalBytes / 1024))} KB
              </span>
            </div>
            <div className="flex flex-col border-x border-white/10">
              <span className="text-[9px] uppercase text-slate-400">Data Speed</span>
              <span className="text-xs font-bold text-emerald-300 tabular-nums">
                {worldLoadState.speedKbps > 0 ? `${worldLoadState.speedKbps} KB/s` : 'Measuring...'}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="text-[9px] uppercase text-slate-400">Est. Time Left</span>
              <span className="text-xs font-bold text-amber-300 tabular-nums">
                {worldLoadState.etaSeconds !== null
                  ? worldLoadState.etaSeconds <= 0.5
                    ? '< 1s'
                    : `~${Math.ceil(worldLoadState.etaSeconds)}s`
                  : `${worldLoadState.elapsedSec}s elapsed`}
              </span>
            </div>
          </div>

          {worldLoadState.error && (
            <button
              onClick={() => loadAuthoritativeWorldFromServer(true, true)}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer transition-colors"
            >
              Retry Loading World
            </button>
          )}
        </div>
      </div>
    )}
    {fatalCrash && (
      <div className="fixed inset-0 z-[99999] bg-slate-950/95 backdrop-blur-md text-red-100 p-4 sm:p-6 overflow-y-auto font-mono flex flex-col items-center justify-start">
        <div className="max-w-4xl w-full bg-red-950/75 border-2 border-red-500 rounded-2xl p-4 sm:p-6 shadow-[0_0_60px_rgba(239,68,68,0.35)]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-500/40 pb-4 mb-4">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-red-400">
                Fail-Fast Diagnostic Crash Handler • Execution Halted
              </div>
              <h1 className="text-base sm:text-xl font-black text-white mt-0.5">
                Runtime Error in {fatalCrash.phase}
              </h1>
              <div className="text-[11px] text-red-200/80 mt-0.5">
                Timestamp: {fatalCrash.timestamp}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => {
                  const text = JSON.stringify(fatalCrash, null, 2);
                  navigator.clipboard?.writeText(text);
                  setCrashCopied(true);
                  setTimeout(() => setCrashCopied(false), 2000);
                }}
                className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
              >
                <Copy size={13} />
                {crashCopied ? 'Copied Crash Report!' : 'Copy Full Error'}
              </button>
              <button
                onClick={() => sysLogger.exportLogs()}
                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
              >
                <Download size={13} />
                Export Debug JSON
              </button>
              <button
                onClick={() => {
                  sysLogger.clearFatalCrash();
                  setFatalCrash(null);
                  resetGame();
                  window.location.reload();
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold border border-white/20 cursor-pointer flex items-center gap-1.5"
              >
                <RotateCcw size={13} />
                Reset & Reload
              </button>
            </div>
          </div>

          <div className="bg-black/70 rounded-xl p-3.5 border border-red-500/40 mb-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-red-400 mb-1">
              Exception Message
            </div>
            <div className="text-sm sm:text-base font-bold text-white break-words">
              {fatalCrash.message}
            </div>
          </div>

          {fatalCrash.stack && (
            <div className="bg-black/70 rounded-xl p-3.5 border border-red-500/40 mb-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-red-400 mb-1">
                Stack Trace
              </div>
              <pre className="text-[11px] text-red-200/95 whitespace-pre-wrap break-all overflow-x-auto max-h-60">
                {fatalCrash.stack}
              </pre>
            </div>
          )}

          {fatalCrash.diagnostics && (
            <div className="bg-black/70 rounded-xl p-3.5 border border-red-500/40 mb-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400 mb-1">
                Simulation & Memory Diagnostics at Crash
              </div>
              <pre className="text-[11px] text-amber-100/90 whitespace-pre-wrap break-all overflow-x-auto max-h-44">
                {JSON.stringify(fatalCrash.diagnostics, null, 2)}
              </pre>
            </div>
          )}

          {fatalCrash.recentLogs && fatalCrash.recentLogs.length > 0 && (
            <div className="bg-black/70 rounded-xl p-3.5 border border-red-500/40">
              <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400 mb-1">
                Recent System Logs ({fatalCrash.recentLogs.length})
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1 text-[10px] text-slate-300">
                {fatalCrash.recentLogs.map((l, idx) => (
                  <div key={idx} className="border-b border-white/5 pb-0.5">
                    <span className="text-slate-500">[{l.timestamp}]</span>{' '}
                    <span className={l.type === 'ERROR' || l.type === 'FATAL' ? 'text-red-400 font-bold' : 'text-emerald-400'}>
                      [{l.type}]
                    </span>{' '}
                    <span>{l.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    )}
    <div 
      ref={containerRef}
      onClick={handleMapClick}
      onWheel={handleWheel}
      onTouchStart={handleContainerTouchStart}
      onTouchMove={handleContainerTouchMove}
      onTouchEnd={handleContainerTouchEnd}
      onTouchCancel={handleContainerTouchEnd}
      onMouseDown={handleContainerMouseDown}
      onMouseMove={handleContainerMouseMove}
      onMouseUp={handleContainerMouseUp}
      className={`relative app-viewport-screen bg-slate-950 overflow-hidden select-none touch-none ${
        isVerticalStreamMode
          ? 'w-full max-w-[540px] border-x border-white/15 shadow-[0_0_60px_rgba(37,244,238,0.12)]'
          : 'w-full'
      }`}
    >
      {/* Master Scene Viewport with Unified Color Adjustment: Realistic tones with sharp contrast for glowing/bioluminescent elements, applied to all terrain, 3D models, and weather (excluding name tags) */}
      <div 
        className="absolute inset-0 w-full h-full pointer-events-none"
        style={{
          filter: 'contrast(1.15) saturate(1.08) brightness(0.98)'
        }}
      >
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block" />
        <ThreeMapOverlay gameState={gameState} uiHidden={uiHidden} />
        <WeatherEffectsOverlay gameState={gameState} />
        {/* Day/Night Filter - Atmospheric nocturnal lighting, clearly legible */}
        <div 
          className="absolute inset-0 w-full h-full pointer-events-none z-[15] transition-colors duration-[2000ms] ease-in-out" 
          style={{ 
              backgroundColor: 
                  envStatus.timeOfDay >= 19 || envStatus.timeOfDay < 5 ? 'rgba(15, 23, 42, 0.20)' : // Soft twilight indigo
                  (envStatus.timeOfDay >= 5 && envStatus.timeOfDay < 7) ? 'rgba(255, 126, 95, 0.14)' : // Dawn (amber)
                  (envStatus.timeOfDay >= 17 && envStatus.timeOfDay < 19) ? 'rgba(142, 68, 173, 0.16)' : // Dusk (purple)
                  'transparent',
              mixBlendMode: 'normal'
          }} 
        />
      </div>

      {/* Top Overlay Pass Canvas: Always rendered on top of everything without color filter, keeping all name tags 100% crisp, unshifted, and razor-sharp */}
      <canvas ref={overlayCanvasRef} className="absolute inset-0 w-full h-full block pointer-events-none z-[25]" />

      {/* Top HUD */}
      {!uiHidden && !showSponsorController && (
        <>
        <div className="absolute top-0 left-0 w-full p-2.5 sm:p-4 pointer-events-none flex flex-col gap-4 z-[250]">
           {/* Status Bar & Right Menus */}
           <div className="w-full min-h-[40px] sm:min-h-[44px] h-auto sm:h-[44px] py-1 sm:py-0 bg-slate-900/80 backdrop-blur border border-white/10 rounded-xl flex items-center justify-between px-2.5 sm:px-4 pointer-events-auto shadow-lg relative z-[250] gap-2">
               <div className="flex items-center gap-1.5 sm:gap-3 text-white font-bold text-[9px] sm:text-xs tracking-wide overflow-x-auto whitespace-nowrap shrink [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
                  <span className="text-amber-400">{envStatus.season}</span>
                  <span className="opacity-50">|</span>
                  <button 
                    onClick={() => {
                      const next = gameState.current.weather === 'CLEAR' ? 'RAIN' : gameState.current.weather === 'RAIN' ? 'STORM' : 'CLEAR';
                      gameState.current.weather = next;
                      gameState.current.weatherTimer = 1800;
                      addLog(`Weather altered to ${next}`, 'info');
                      setEnvStatus(prev => ({ ...prev, weather: next }));
                      if (isAuthorizedHostRef.current) {
                        fetch('/api/sim/admin', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            hostEmail: AUTHORIZED_HOST_EMAIL,
                            command: 'setWeather',
                            weather: next,
                          }),
                        }).catch(() => {});
                      }
                    }}
                    className="flex items-center gap-1 hover:text-sky-300 transition-colors cursor-pointer select-none px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10"
                    title="Click to toggle weather (CLEAR → RAIN → STORM)"
                  >
                    {envStatus.weather === 'RAIN' ? <CloudRain size={12} className="text-sky-400 animate-pulse" /> : 
                     envStatus.weather === 'STORM' ? <Zap size={12} className="text-amber-400 animate-bounce" /> : null}
                    <span>{envStatus.weather}</span>
                  </button>
                  <span className="opacity-50">|</span>
                  <span className="flex items-center gap-0.5 sm:gap-1 text-slate-300"><Thermometer size={12} className="text-red-400" /> {envStatus.temp}°C</span>
                  <span className="opacity-50">|</span>
                  <span className="flex items-center gap-0.5 sm:gap-1 text-slate-300"><Droplet size={12} className="text-blue-400" /> {envStatus.hum}%</span>
                  <span className="opacity-50">|</span>
                  <span className="text-slate-200 pr-1">{envStatus.todStr}</span>
                  <span className="opacity-50">|</span>
                  <span className="hidden sm:flex items-center gap-1 text-purple-300 font-mono text-[9px] sm:text-[10.5px]">
                    <BrainCircuit size={11} className="text-purple-400" /> Gen {gameState.current.generation || 1}
                  </span>
                  <span className="opacity-50 hidden sm:inline">|</span>
                  <span className="hidden md:flex items-center gap-1 text-emerald-300 font-mono text-[9px] sm:text-[10.5px]" title="Active Living Dinosaurs & Egg Clutches">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    {gameState.current.dinos.length} Dinos ({gameState.current.eggs.length} Eggs)
                  </span>
                  <span className="opacity-50 hidden md:inline">|</span>
                  <button 
                    onClick={toggleUvVisionMode}
                    className="flex items-center gap-1 hover:text-purple-300 transition-colors cursor-pointer select-none px-1.5 py-0.5 rounded bg-purple-500/10 border border-purple-500/20 text-purple-300 text-[8.5px] sm:text-[10px]"
                    title="Toggle UV Vision Mode (AUTO / ON / OFF)"
                  >
                    <Sparkles size={11} className={uvVisionMode === 'OFF' ? 'text-slate-500' : 'text-purple-400 animate-pulse'} />
                    <span>UV: {uvVisionMode}</span>
                  </button>
                  <span className="opacity-50">|</span>
                  <button
                    onClick={handleToggleHostFps}
                    className={`flex items-center gap-1 transition-colors cursor-pointer select-none px-1.5 py-0.5 rounded border text-[8.5px] sm:text-[10px] font-mono ${
                      hostTargetFps === 60
                        ? 'bg-cyan-500/15 border-cyan-400/35 text-cyan-300 hover:bg-cyan-500/25'
                        : 'bg-amber-500/15 border-amber-400/35 text-amber-300 hover:bg-amber-500/25'
                    }`}
                    title="Toggle Pure 3D Perspective Render Rate between 30 FPS and 60 FPS"
                  >
                    <span>3D {hostTargetFps}FPS</span>
                  </button>
                  <span className="opacity-50">|</span>
                  <div className="flex items-center bg-amber-500/10 border border-amber-500/20 rounded px-1 py-0.5 gap-0.5 text-[8.5px] sm:text-[10px]">
                    <button 
                      onClick={() => handleZoomStep(-1)}
                      className="hover:text-amber-300 text-slate-300 px-1 hover:bg-white/10 rounded transition-colors font-bold cursor-pointer"
                      title="Zoom out (-)"
                    >
                      -
                    </button>
                    <button 
                      onClick={() => handleZoomChange(zoomLevel <= 2.5 ? 5.0 : 1.0)}
                      className="flex items-center gap-1 hover:text-amber-300 text-amber-300 transition-colors cursor-pointer select-none px-1"
                      title="Quick Zoom Toggle: Whole Map (1x) ↔ Close Focus (5x)"
                    >
                      <Globe size={11} className="text-amber-400" />
                      <span>{zoomLevel <= 1.2 ? 'Map (1x)' : `${zoomLevel.toFixed(1)}x`}</span>
                    </button>
                    <button 
                      onClick={() => handleZoomStep(1)}
                      className="hover:text-amber-300 text-slate-300 px-1 hover:bg-white/10 rounded transition-colors font-bold cursor-pointer"
                      title="Zoom in (+)"
                    >
                      +
                    </button>
                  </div>
               </div>
               
               {/* Right Menu Controls: Topographic / Population button and Hamburger button */}
               <div className="flex items-center gap-1.5 shrink-0 pl-2 border-l border-white/10">
                 <button 
                   onClick={() => { setPackSummaryOpen(!packSummaryOpen); setMenuOpen(false); setShowDreamcatcherModal(false); setShowTraitsPopover(false); }} 
                   className={`px-2 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${packSummaryOpen ? 'text-amber-400 bg-amber-500/15 border border-amber-500/30 shadow-sm' : 'text-white/80 hover:text-white hover:bg-white/10'}`} 
                   title="Topographic Demographics & Population Census"
                   aria-label="Topographic Demographics & Population Census"
                 >
                    <Users size={18} className="text-amber-400" />
                    <span className="font-mono text-xs font-bold text-amber-300">
                      {gameState.current.dinos.length}
                    </span>
                 </button>
                 <button
                   onClick={toggleFullscreen}
                   className={`p-1.5 rounded-lg transition-colors ${
                     isFullscreen
                       ? 'text-emerald-300 bg-emerald-500/20 border border-emerald-400/40 shadow-sm'
                       : 'text-white/80 hover:text-white hover:bg-white/10'
                   }`}
                   title={isFullscreen ? 'Exit Full Screen' : 'Enter Full Screen (Safari & Mobile Ready)'}
                   aria-label={isFullscreen ? 'Exit Full Screen' : 'Enter Full Screen'}
                 >
                   {isFullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
                 </button>
                 <button 
                   onClick={() => { setMenuOpen(!menuOpen); setPackSummaryOpen(false); setShowDreamcatcherModal(false); setShowTraitsPopover(false); }} 
                   className={`px-2 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${menuOpen ? 'text-amber-400 bg-amber-500/15 border border-amber-500/30 shadow-sm' : 'text-white/80 hover:text-white hover:bg-white/10'}`} 
                   title={`System Controls Menu (Server ${!serverOnline ? 'OFFLINE' : serverSleeping ? 'SLEEPING' : 'ONLINE'})`}
                   aria-label="System Controls Menu"
                 >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        !serverOnline ? 'bg-rose-500' : serverSleeping ? 'bg-amber-400' : 'bg-emerald-400'
                      }`}
                    />
                    <Menu size={20} />
                 </button>
               </div>

               {/* Dropdown Panels */}
               {packSummaryOpen && (
                  <DemographicsPanel
                     packStats={packStats}
                     deceasedDinos={deceasedDinos}
                     archivedGroups={gameState.current.archivedGroups || []}
                     livingCount={gameState.current.dinos.length}
                     demographicsTab={demographicsTab}
                     setDemographicsTab={setDemographicsTab}
                     maxHeight={maxDropdownHeight}
                     isFullscreen={isFullscreen}
                     onArchiveGroup={(packId) => {
                        const archived = archivePackGroup(gameState.current, packId);
                        if (archived) {
                           addLog(
                              `📜 Archived ${archived.subspecies} group (${archived.accolade.badge} ${archived.accolade.title} • ${archived.accolade.nestExp}% Nest EXP).`,
                              'info'
                           );
                           setDeceasedDinos([...(gameState.current.deceasedDinos || [])]);
                           setPackStats(computePackStats(gameState.current));
                        }
                        fetch('/api/ecosystem/archive-group', {
                           method: 'POST',
                           headers: { 'Content-Type': 'application/json' },
                           body: JSON.stringify({ packId }),
                        }).catch(() => {});
                     }}
                     onFocusEntity={(id) => {
                        const target = gameState.current.dinos.find(d => d.id === id) || gameState.current.eggs.find(e => e.id === id);
                        gameState.current.focusedId = id;
                        gameState.current.focusLocked = true;
                        gameState.current.nextFocusedId = undefined;
                        gameState.current.focusTimer = 900;
                        gameState.current.eventTimer = 0;
                        if (target) {
                           gameState.current.cameraX = target.x;
                           gameState.current.cameraY = target.y;
                           const s = (target as any).size || 1.0;
                           gameState.current.zoom = gameState.current.manualZoom != null ? gameState.current.manualZoom : ((target as any).timer !== undefined ? 5.5 : Math.max(3.8, Math.min(6.2, 5.0 / Math.pow(s, 0.45))));
                        }
                        setPackSummaryOpen(false);
                     }}
                     onClose={() => setPackSummaryOpen(false)}
                  />
               )}
                   
               {menuOpen && (
                  <div 
                    className="absolute top-full mt-2 right-0 w-[calc(100vw-20px)] max-w-[360px] sm:max-w-sm bg-slate-900/95 backdrop-blur-xl border border-white/10 rounded-2xl overflow-hidden shadow-2xl flex flex-col z-[200] pointer-events-auto select-auto"
                    style={{ maxHeight: `${maxDropdownHeight}px` }}
                    onClick={(e) => e.stopPropagation()}
                    onWheel={(e) => e.stopPropagation()}
                  >
                     <div className="px-4 py-2.5 bg-white/5 border-b border-white/5 text-[10px] font-black uppercase tracking-widest text-slate-300 flex items-center justify-between shrink-0">
                         <span className="flex items-center gap-1.5"><Shield size={12} className="text-amber-400" /> System Controls</span>
                         <button onClick={() => setMenuOpen(false)} className="w-5 h-5 bg-white/10 hover:bg-red-500/80 rounded-full flex items-center justify-center text-slate-300 hover:text-white text-xs transition-colors">×</button>
                     </div>
                     <div 
                       className="overflow-y-auto flex flex-col w-full p-2 flex-1 gap-1 overscroll-contain touch-pan-y [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-white/20"
                       style={{ WebkitOverflowScrolling: 'touch', touchAction: 'pan-y' }}
                       data-scrollable="true"
                     >
                         {/* Authoritative Simulation Server Lifecycle & Saved Data Reset Control */}
                         <div className="p-2.5 bg-slate-950/80 rounded-xl border border-white/10 flex flex-col gap-2 mb-1">
                            <div className="flex items-center justify-between text-xs">
                               <span className="text-slate-200 font-bold uppercase text-[9.5px] tracking-wider flex items-center gap-1.5">
                                  <Server size={13} className={!serverOnline ? 'text-rose-400' : serverSleeping ? 'text-amber-400' : 'text-emerald-400'} /> Simulation Server
                               </span>
                               <span
                                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md font-mono font-black text-[9.5px] uppercase tracking-wider border ${
                                     !serverOnline
                                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
                                        : serverSleeping
                                          ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                  }`}
                               >
                                  <span
                                     className={`w-2 h-2 rounded-full ${
                                        !serverOnline ? 'bg-rose-500' : serverSleeping ? 'bg-amber-400' : 'bg-emerald-400'
                                     }`}
                                  />
                                  {!serverOnline ? 'OFFLINE' : serverSleeping ? 'SLEEPING (IDLE)' : 'ONLINE'}
                               </span>
                            </div>
                            <p className="text-[8.5px] text-slate-400 leading-tight">
                               {!serverOnline
                                  ? 'Server was manually stopped. Click Start to resume the authoritative simulation.'
                                  : serverSleeping
                                    ? 'Server is in Sleep Mode (no active host or live controllers) and wakes automatically.'
                                    : 'Server starts by default, persists across page refreshes, and sleeps automatically when idle.'}
                            </p>
                            <div className="grid grid-cols-3 gap-1.5">
                               <button
                                  onClick={() => handleServerLifecycleControl('start')}
                                  disabled={isServerControlBusy}
                                  className={`py-1.5 px-2 rounded-lg text-[9.5px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-colors ${
                                     isServerControlBusy
                                        ? 'bg-white/5 text-slate-500 cursor-not-allowed border border-white/5'
                                        : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm border border-emerald-400/40'
                                  }`}
                               >
                                  <Play size={11} /> Start
                               </button>
                               <button
                                  onClick={() => handleServerLifecycleControl('stop')}
                                  disabled={!serverOnline || isServerControlBusy}
                                  className={`py-1.5 px-2 rounded-lg text-[9.5px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-colors ${
                                     !serverOnline || isServerControlBusy
                                        ? 'bg-white/5 text-slate-500 cursor-not-allowed border border-white/5'
                                        : 'bg-rose-600 hover:bg-rose-500 text-white shadow-sm border border-rose-400/40'
                                  }`}
                               >
                                  <Square size={11} /> Stop
                               </button>
                               <button
                                  onClick={() => handleServerLifecycleControl('restart')}
                                  disabled={isServerControlBusy}
                                  className={`py-1.5 px-2 rounded-lg text-[9.5px] font-black uppercase tracking-wider flex items-center justify-center gap-1 transition-colors ${
                                     isServerControlBusy
                                        ? 'bg-white/5 text-slate-500 cursor-not-allowed border border-white/5'
                                        : 'bg-amber-600 hover:bg-amber-500 text-slate-950 shadow-sm border border-amber-400/40'
                                  }`}
                               >
                                  <RefreshCw size={11} /> Restart
                               </button>
                            </div>
                            <button
                               onClick={handleResetServerSavedData}
                               disabled={isServerControlBusy}
                               className="w-full py-1.5 px-2.5 rounded-lg bg-rose-950/60 hover:bg-rose-900/70 text-rose-200 border border-rose-500/35 text-[9px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
                               title="Wipe all saved live controller characters, sponsor DNA rosters, and reset world data"
                            >
                               <Trash2 size={11} className="text-rose-400 shrink-0" />
                               <span>Reset Saved Data (Live Controllers &amp; Characters)</span>
                            </button>

                            {/* Server Diagnostics & Health Telemetry Option for Server Controller */}
                            <div className="pt-1.5 mt-0.5 border-t border-white/10 flex flex-col gap-1.5">
                               <div className="flex items-center justify-between">
                                  <span className="text-[9px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                                     <Activity size={12} className="text-cyan-400" /> Server Diagnostics &amp; Health
                                  </span>
                                  <button
                                     onClick={async () => {
                                        const nextEnabled = !serverDiagnosticsEnabled;
                                        setServerDiagnosticsEnabled(nextEnabled);
                                        try {
                                           await toggleServerDiagnosticsViaWsOrHttp(nextEnabled);
                                           showFeedback(`Server Diagnostics Capture ${nextEnabled ? 'Enabled' : 'Paused'}`);
                                        } catch {
                                           // ignore
                                        }
                                     }}
                                     className={`px-2 py-0.5 rounded text-[8.5px] font-mono font-bold uppercase border transition-colors ${
                                        serverDiagnosticsEnabled
                                           ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                                           : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-white'
                                     }`}
                                     title="Enable or pause server tickrate and health telemetry capture"
                                  >
                                     {serverDiagnosticsEnabled ? 'CAPTURE ON' : 'CAPTURE OFF'}
                                  </button>
                               </div>
                               <button
                                  id="menu-server-diagnostics-btn"
                                  onClick={() => {
                                     setShowServerDiagnosticsModal(true);
                                     setMenuOpen(false);
                                  }}
                                  className="w-full py-2 px-2.5 rounded-lg bg-cyan-950/60 hover:bg-cyan-900/60 text-cyan-200 border border-cyan-500/35 text-[9.5px] font-bold uppercase tracking-wider flex items-center justify-between gap-2 transition-colors"
                                  title="Open visual server health dashboard (Tickrate, Frame Budget, Memory, Warnings/Errors & Export)"
                               >
                                  <span className="flex items-center gap-1.5">
                                     <Activity size={12} className="text-cyan-400 shrink-0" />
                                     <span>Open Server Diagnostics UI</span>
                                  </span>
                                  <span className="font-mono tabular-nums text-[9px] text-cyan-300 bg-cyan-500/15 px-1.5 py-0.5 rounded border border-cyan-500/30">
                                     {!serverOnline
                                        ? '0 Hz'
                                        : serverSleeping
                                          ? 'IDLE'
                                          : `${latestDiagnosticsSummary.actualTickRateHz.toFixed(0)} Hz`}
                                     {(latestDiagnosticsSummary.warnCount > 0 || latestDiagnosticsSummary.errorCount > 0) &&
                                        ` · ${latestDiagnosticsSummary.warnCount + latestDiagnosticsSummary.errorCount} Alerts`}
                                  </span>
                               </button>
                            </div>
                         </div>
                         {/* Camera Zoom Control in System Controls */}
                         <div className="p-2.5 bg-white/5 rounded-xl border border-white/5 flex flex-col gap-2 mb-1">
                            <div className="flex items-center justify-between text-xs">
                               <span className="text-slate-300 font-bold uppercase text-[9.5px] tracking-wider flex items-center gap-1.5">
                                  <ZoomIn size={13} className="text-amber-400" /> Camera Zoom (1x - 30x)
                                </span>
                               <span className="font-mono text-amber-300 font-bold text-xs">{zoomLevel.toFixed(1)}x {zoomLevel <= 1.2 ? '(Whole Map)' : zoomLevel <= 5.2 ? '(Standard 1-5x)' : '(Extreme Close)'}</span>
                            </div>
                            <div className="flex items-center gap-2">
                               <button 
                                 onClick={() => handleZoomStep(-1)}
                                 className="w-5 h-5 rounded flex items-center justify-center text-xs font-bold text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                                 title="Zoom out"
                               >
                                 -
                               </button>
                               <span className="text-[9px] text-slate-500 font-mono">1x</span>
                               <input 
                                  type="range" 
                                  min="0" 
                                  max="100" 
                                  step="1" 
                                  value={zoomToSliderValue(zoomLevel)} 
                                  onChange={(e) => handleZoomChange(sliderValueToZoom(parseFloat(e.target.value)))} 
                                  aria-label="Camera Zoom Level (Majority 1-5x, Extreme 10-20-30x)"
                                  className="flex-1 h-1.5 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-amber-400"
                               />
                               <span className="text-[9px] text-slate-500 font-mono">30x</span>
                               <button 
                                 onClick={() => handleZoomStep(1)}
                                 className="w-5 h-5 rounded flex items-center justify-center text-xs font-bold text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                                 title="Zoom in"
                               >
                                 +
                               </button>
                            </div>
                            <div className="flex justify-between items-center pt-0.5">
                               <div className="flex flex-wrap gap-1">
                                  {[1, 2, 3, 4, 5, 10, 20, 30].map(val => (
                                     <button 
                                        key={val} 
                                        onClick={() => handleZoomChange(val)}
                                        className={`px-1.5 py-0.5 rounded text-[8px] font-mono font-bold transition-colors ${Math.round(zoomLevel) === val ? 'bg-amber-500 text-slate-950 font-black shadow' : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'}`}
                                     >
                                        {val}x
                                     </button>
                                  ))}
                               </div>
                               <button 
                                  onClick={handleResetAutoZoom}
                                  className={`text-[8.5px] font-bold uppercase px-2 py-0.5 rounded transition-colors shrink-0 ml-1 ${isManualZoom ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 hover:bg-amber-500/30' : 'bg-white/5 text-slate-500 border border-white/5'}`}
                               >
                                  {isManualZoom ? 'Reset Auto' : 'Auto Active'}
                                </button>
                            </div>
                         </div>

                         {/* UV Spectral Vision Pass Card */}
                         <div className="p-2.5 bg-purple-950/20 rounded-xl border border-purple-500/20 flex flex-col gap-2 mb-1">
                            <div className="flex items-center justify-between text-xs">
                               <span className="text-purple-300 font-bold uppercase text-[9.5px] tracking-wider flex items-center gap-1.5">
                                  <Sparkles size={13} className="text-purple-400" /> UV Spectral Vision (365nm)
                               </span>
                               <span className="font-mono text-purple-300 font-bold text-[10px]">{uvVisionMode}</span>
                            </div>
                            <p className="text-[8.5px] text-slate-400 leading-tight">
                               Simulates UV reflectance on plumage, scales, and flora at night with vision cone range compensation.
                            </p>
                            <div className="flex items-center gap-1.5">
                               {(['AUTO', 'ON', 'OFF'] as const).map(mode => (
                                  <button
                                     key={mode}
                                     onClick={() => {
                                        setUvVisionMode(mode);
                                        gameState.current.uvVisionMode = mode;
                                        showFeedback(`UV Vision: ${mode}`);
                                     }}
                                     className={`flex-1 py-1 rounded text-[9px] font-bold transition-all ${uvVisionMode === mode ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30' : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'}`}
                                  >
                                     {mode}
                                  </button>
                               ))}
                            </div>
                         </div>

                         {/* Persistent Phone Visual Cache Card (Offline 3D Models & Sprites) */}
                         <div className="p-2.5 bg-emerald-950/25 rounded-xl border border-emerald-500/25 flex flex-col gap-2 mb-1">
                            <div className="flex items-center justify-between text-xs">
                               <span className="text-emerald-300 font-bold uppercase text-[9.5px] tracking-wider flex items-center gap-1.5">
                                  <Download size={13} className="text-emerald-400" /> Phone Visual Cache
                               </span>
                               <span className="font-mono text-emerald-300 font-bold text-[9.5px]">
                                  {phoneCacheStatus.cachedCount}/{phoneCacheStatus.totalAssets} Files ({(phoneCacheStatus.cachedBytes / (1024 * 1024)).toFixed(1)} MB)
                               </span>
                            </div>
                            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden border border-white/5">
                               <div
                                  className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-300"
                                  style={{
                                     width: `${Math.min(100, Math.round((phoneCacheStatus.cachedCount / Math.max(1, phoneCacheStatus.totalAssets)) * 100))}%`
                                  }}
                               />
                            </div>
                            <p className="text-[8.5px] text-slate-400 leading-tight">
                               Saves all 3D dinosaur models (.glb), terrain tiles, and sprites on your phone so they load offline without re-downloading.
                            </p>
                            <div className="flex items-center gap-1.5">
                               <button
                                  onClick={async () => {
                                     showFeedback('Caching all 3D models & sprites to phone...');
                                     const res = await cacheAllVisualAssetsToPhone(false);
                                     showFeedback(`Cached ${res.cachedCount} visual files (${(res.cachedBytes / (1024 * 1024)).toFixed(1)} MB) on phone!`);
                                  }}
                                  disabled={phoneCacheStatus.isCaching}
                                  className={`flex-1 py-1.5 px-2 rounded text-[9px] font-bold uppercase tracking-wider transition-all flex items-center justify-center gap-1.5 ${
                                     phoneCacheStatus.isCaching
                                        ? 'bg-emerald-600/40 text-emerald-200 cursor-wait'
                                        : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-sm'
                                  }`}
                               >
                                  <Download size={11} />
                                  {phoneCacheStatus.isCaching
                                     ? `Caching (${phoneCacheStatus.cachedCount}/${phoneCacheStatus.totalAssets})...`
                                     : phoneCacheStatus.cachedCount >= phoneCacheStatus.totalAssets
                                     ? 'All Visuals Cached ✓'
                                     : 'Save All Visuals to Phone'}
                               </button>
                               <button
                                  onClick={async () => {
                                     showFeedback('Refreshing phone visual cache...');
                                     const res = await cacheAllVisualAssetsToPhone(true);
                                     showFeedback(`Refreshed ${res.cachedCount} visual files on phone!`);
                                  }}
                                  disabled={phoneCacheStatus.isCaching}
                                  className="py-1.5 px-2 rounded text-[9px] font-bold uppercase bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 transition-colors"
                                  title="Force re-download and refresh cached visual files"
                               >
                                  Refresh
                               </button>
                            </div>
                         </div>

                         <button onClick={() => { setShowTikTokHubModal(true); setMenuOpen(false); }} className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-white bg-[#FE2C55]/15 hover:bg-[#FE2C55]/25 border border-[#FE2C55]/30 rounded-lg flex items-center gap-3 transition-colors mb-1">
                            <Radio size={14} className="text-[#FE2C55]" /> TikTok LIVE Stream Hub
                         </button>
                         <button onClick={() => { setShowLeaderboardModal(true); setMenuOpen(false); }} className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 rounded-lg flex items-center gap-3 transition-colors mb-1">
                            <Trophy size={14} className="text-amber-400" /> Sponsor Leaderboard
                         </button>
                         <button onClick={() => { setUiHidden(true); setMenuOpen(false); }} className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-white bg-transparent hover:bg-white/10 rounded-lg flex items-center gap-3 transition-colors">
                            <EyeOff size={14} className="text-slate-400" /> Hide Interface
                         </button>
                         <button onClick={() => { setNeuroHidden(!neuroHidden); setMenuOpen(false); }} className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-white bg-transparent hover:bg-white/10 rounded-lg flex items-center gap-3 transition-colors">
                            <Zap size={14} className={neuroHidden ? "text-slate-400" : "text-amber-400"} /> {neuroHidden ? "Show Interventions HUD" : "Hide Interventions HUD"}
                         </button>
                         <button onClick={() => { toggleFullscreen(); setMenuOpen(false); }} className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-white bg-transparent hover:bg-white/10 rounded-lg flex items-center gap-3 transition-colors">
                            {isFullscreen ? <Minimize size={14} className="text-amber-400" /> : <Maximize size={14} className="text-slate-400" />} {isFullscreen ? "Exit Full Screen" : "Full Screen"}
                         </button>
                         <button onClick={() => { setIsMuted(!isMuted); setMenuOpen(false); }} className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-white bg-transparent hover:bg-white/10 rounded-lg flex items-center gap-3 transition-colors">
                            {isMuted ? <VolumeX size={14} className="text-red-400" /> : <Volume2 size={14} className="text-emerald-400" />} {isMuted ? 'Unmute Audio' : 'Mute Audio'}
                         </button>
                         <button onClick={() => { 
                             if (gameState.current.dinos.length > 0) {
                                gameState.current.focusedId = gameState.current.dinos[Math.floor(Math.random() * gameState.current.dinos.length)].id;
                                gameState.current.focusTimer = 900;
                             }
                             setMenuOpen(false); 
                         }} className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-white bg-transparent hover:bg-white/10 rounded-lg flex items-center gap-3 transition-colors">
                            <Target size={14} className="text-blue-400" /> Track Random Entity
                         </button>
                            
                         <div className="h-px bg-white/10 my-1"></div>
                            
                         <button onClick={resetGame} className="px-3 py-3 text-xs font-black uppercase tracking-wider text-red-400 bg-red-500/10 hover:bg-red-500/20 rounded-lg flex items-center gap-3 transition-colors">
                            <RotateCcw size={14} /> Wipe Ecosystem
                         </button>
                            
                         <button onClick={() => { 
                             addLog('Enabling auto-interventions (random events every 20s)', 'success');
                             setMenuOpen(false);
                             setInterval(() => {
                                 const events = ['rose', 'follow', 'galaxy', 'feed', 'lightning'] as const;
                                 triggerIntervention(events[Math.floor(Math.random() * events.length)]);
                             }, 20000);
                         }} className="px-3 py-3 text-xs font-black uppercase tracking-wider text-indigo-400 bg-indigo-500/10 hover:bg-indigo-500/20 rounded-lg flex items-center gap-3 transition-colors mt-1">
                            <Zap size={14} /> Auto-Interventions
                         </button>
                            
                         <button onClick={() => { auth.signOut(); setMenuOpen(false); }} className="px-3 py-3 text-xs font-black uppercase tracking-wider text-slate-400 hover:text-white bg-transparent hover:bg-white/10 rounded-lg flex items-center gap-3 transition-colors mt-1">
                            <LogOut size={14} /> Disconnect Account
                         </button>

                         <div className="h-px bg-white/10 my-1"></div>

                         <button 
                            id="menu-audit-models-btn"
                            onClick={() => { 
                               const audit = validateEcosystemCharacters(gameState.current.dinos); 
                               addLog(`3D Audit: ${audit.validSubspeciesCount}/${audit.totalCharacters} characters validated (${audit.status}).`, 'info');
                               setMenuOpen(false); 
                            }} 
                            className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20 rounded-lg flex items-center gap-3 transition-colors mt-1"
                         >
                            <CheckCircle2 size={14} className="text-emerald-400" /> Audit 3D Models
                         </button>

                         <button 
                            id="menu-export-logs-btn"
                            onClick={() => { 
                               sysLogger.exportLogs(); 
                               setMenuOpen(false); 
                            }} 
                            className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-amber-400 bg-amber-500/10 hover:bg-amber-500/20 rounded-lg flex items-center gap-3 transition-colors mt-1"
                         >
                            <Download size={14} className="text-amber-400" /> Export System Logs
                         </button>

                         <button 
                            id="menu-view-design-doc-btn"
                            onClick={() => { 
                               setShowDesignDocModal(true); 
                               setMenuOpen(false); 
                            }} 
                            className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-cyan-300 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 rounded-lg flex items-center justify-between transition-colors mt-1"
                         >
                            <span className="flex items-center gap-3">
                               <BookOpen size={14} className="text-cyan-400" /> Design Document (v4.0)
                            </span>
                            <Download
                               size={13}
                               className="text-cyan-400 hover:text-white"
                               onClick={(e) => {
                                 e.stopPropagation();
                                 downloadDesignDocumentMd('CRATER_MARCH_DESIGN_DOCUMENT.md');
                                 setMenuOpen(false);
                               }}
                            />
                         </button>

                         <button 
                            id="menu-launch-headless-btn"
                            onClick={() => {
                               setShowHeadlessModal(true);
                               setMenuOpen(false);
                            }} 
                            className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 rounded-lg flex items-center justify-between transition-colors mt-1"
                         >
                            <span className="flex items-center gap-3">
                               <Zap size={14} className="fill-amber-400 text-amber-400" /> Launch Headless Sim (100x+)
                            </span>
                            <Sparkles size={13} className="text-amber-400" />
                         </button>
                     </div>
                  </div>
               )}
               {/* DNA Traits Popover */}
               {showTraitsPopover && focusedDinoData && focusedDinoData.name && (() => {
                  const exps = focusedDinoData.experiences || [];
                  const expMap = {};
                  exps.forEach((e) => { expMap[e.stat] = (expMap[e.stat] || 0) + e.change; });
                     
                  const renderRing = (title: string, keys: string[], minProgress: number) => {
                     const isRingStarted = (focusedDinoData.overallProgress || 0) >= minProgress;
                     const isEggCheck = focusedDinoData.role === 'incubating' || (focusedDinoData.tier && focusedDinoData.tier.toLowerCase().includes('hatchling'));
                     return (
                       <div className="flex flex-col gap-1">
                         <span className={`text-[9px] font-bold uppercase ${isRingStarted ? 'text-white/70' : 'text-slate-600'}`}>{title} {isRingStarted ? '' : '(Locked)'}</span>
                         <div className="grid grid-cols-1 gap-x-2 gap-y-0.5 text-[8.5px]">
                            {keys.map(k => {
                              const locusDef = DREAMCATCHER_LOCI.find(l => l.statKey === k);
                              const isLocusVisible = locusDef
                                ? DreamcatcherDNASystem.isLocusVisibleAtProgress(
                                    locusDef,
                                    focusedDinoData.growthProgress ?? 0,
                                    focusedDinoData.tier,
                                    Boolean(isEggCheck)
                                  )
                                : isRingStarted;
                              const val = (focusedDinoData as any)[k] || 1.0;
                              const chg = (expMap as any)[k];
                              return (
                              <div key={k} className="flex justify-between items-center gap-4 text-slate-400">
                                 <span className={isLocusVisible ? 'text-slate-300' : 'text-slate-600 italic'}>
                                   {isLocusVisible ? k.replace(/([A-Z])/g, ' $1').trim() : `Hidden DNA Point`}
                                 </span> 
                                 <div className="flex items-center gap-1">
                                   {isLocusVisible && chg !== undefined && (
                                      <span className={`flex items-center text-[7px] font-bold ${chg > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                                         {chg > 0 ? '▲' : '▼'}{Math.abs(chg).toFixed(2)}
                                      </span>
                                   )}
                                   <span className={`font-mono ${isLocusVisible ? getDnaClass(val) : 'text-slate-600'}`}>
                                     {isLocusVisible ? val.toFixed(2) : '???'}
                                   </span>
                                 </div>
                              </div>
                            )})}
                         </div>
                       </div>
                     );
                  };

                  return (
                    <div 
                      className="absolute top-full mt-2 right-0 w-[calc(100vw-20px)] max-w-[360px] sm:max-w-sm bg-slate-900/95 backdrop-blur-xl border border-white/10 rounded-2xl overflow-hidden shadow-2xl flex flex-col z-[260] pointer-events-auto select-auto"
                      style={{ maxHeight: `${maxDropdownHeight}px` }}
                      onClick={(e) => e.stopPropagation()}
                      onWheel={(e) => e.stopPropagation()}
                    >
                       {/* Popover Header with Tabs */}
                       <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2.5 bg-black/40 shrink-0">
                          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                             <button
                                onClick={() => setTraitsPopoverTab('sequencing')}
                                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold uppercase tracking-wider transition-all flex items-center gap-1.5 whitespace-nowrap ${
                                   traitsPopoverTab === 'sequencing'
                                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm'
                                      : 'text-slate-400 hover:text-white hover:bg-white/5'
                                }`}
                             >
                                <Dna size={13} />
                                DNA Sequencing
                             </button>

                             <button
                                onClick={() => setTraitsPopoverTab('mutations')}
                                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold uppercase tracking-wider transition-all flex items-center gap-1.5 whitespace-nowrap ${
                                   traitsPopoverTab === 'mutations'
                                      ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40 shadow-sm'
                                      : 'text-slate-400 hover:text-white hover:bg-white/5'
                                }`}
                             >
                                <Sparkles size={13} />
                                Mutation Log
                                <span className="px-1.5 py-0.2 rounded-full bg-purple-500/30 text-[9px] text-purple-200 border border-purple-400/30 font-mono">
                                   {(() => {
                                      const log = (focusedDinoData.mutationLog && focusedDinoData.mutationLog.length > 0)
                                         ? focusedDinoData.mutationLog
                                         : MutationSystem.generateInitialHistory({
                                            tier: focusedDinoData.tier || 'adult',
                                            age: focusedDinoData.age || 10000,
                                            subspecies: focusedDinoData.subspecies,
                                            species: focusedDinoData.species,
                                            traits: (focusedDinoData as any).traits
                                         });
                                      return log.length;
                                   })()}
                                </span>
                             </button>
                          </div>

                          <button 
                             onClick={() => setShowTraitsPopover(false)} 
                             className="w-6 h-6 bg-slate-800 border border-white/20 rounded-full flex items-center justify-center text-slate-300 hover:text-white hover:bg-red-500/80 text-sm shadow-md transition-colors shrink-0 ml-2"
                             title="Close"
                          >
                             ×
                          </button>
                       </div>

                       {/* Tab Content: 1. DNA Sequencing */}
                       {traitsPopoverTab === 'sequencing' && (
                          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col w-full p-4 gap-4 sm:flex-row">
                             {/* Left Column: Experiences */}
                             <div className="w-full sm:w-40 sm:border-r border-white/10 sm:pr-4 flex flex-col">
                                <h4 className="text-[10px] uppercase text-emerald-400 font-bold mb-2 flex items-center gap-1"><Activity size={12} /> Live Exp</h4>
                                <div className="flex flex-col gap-1.5">
                                   {exps.length === 0 ? (
                                      <span className="text-[9px] text-slate-500 italic">No genetic stress events recorded yet.</span>
                                   ) : (
                                      [...exps].reverse().map((e, i) => (
                                         <div key={i} className="flex flex-col bg-black/30 rounded p-1.5 border border-white/5">
                                            <span className="text-[9px] text-white/80 font-semibold">{e.event}</span>
                                            <span className={`text-[8px] font-mono ${e.change > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                                               {e.change > 0 ? '+' : ''}{e.change.toFixed(2)} {e.stat.replace(/([A-Z])/g, ' $1').trim()}
                                            </span>
                                         </div>
                                      ))
                                   )}
                                </div>
                             </div>
                             {/* Right Column: Traits */}
                             <div className="flex flex-col gap-3 flex-1">
                                <h4 className="text-[11px] uppercase text-amber-400 font-bold mb-1 flex items-center gap-1"><Dna size={14} /> Genetic Sequencing</h4>
                                <div className="flex flex-col gap-3">
                                   {renderRing('Juvenile Core (Inner)', ['metabolicEfficiency', 'immuneResponse', 'cellularRegeneration', 'growthHormone', 'thermalTolerance', 'olfactoryReceptor', 'auditoryAcuity', 'visualAcuity'], 0)}
                                   {renderRing('Subadult Dev (Mid)', ['boneDensity', 'muscleMass', 'maxSprintSpeed', 'staminaDecayRate', 'turningAgility', 'packCohesionAffinity', 'threatRecognition', 'vocalRange'], 33)}
                                   {renderRing('Adult Express (Outer)', ['strikePower', 'armorDensity', 'jawTensionThreshold', 'territorialAggression', 'painTolerance', 'woundHealing', 'stressResistance', 'longevity'], 66)}
                                   {renderRing('Elder Mastery (Final)', ['wisdom', 'patience', 'territoryKnowledge', 'leadership', 'scarHardened', 'adaptability', 'environmentalIntuition', 'legacyGenetics'], 90)}
                                </div>
                             </div>
                          </div>
                       )}

                       {/* Tab Content: 2. Mutation Log */}
                       {traitsPopoverTab === 'mutations' && (() => {
                          const rawMutations: MutationLogEntry[] = (focusedDinoData.mutationLog && focusedDinoData.mutationLog.length > 0)
                             ? focusedDinoData.mutationLog
                             : MutationSystem.generateInitialHistory({
                                tier: focusedDinoData.tier || 'adult',
                                age: focusedDinoData.age || 10000,
                                subspecies: focusedDinoData.subspecies,
                                species: focusedDinoData.species,
                                traits: (focusedDinoData as any).traits
                             });

                          const filteredMutations = rawMutations
                             .filter(m => mutationStageFilter === 'all' || m.stage.toLowerCase() === mutationStageFilter.toLowerCase())
                             .sort((a, b) => {
                                if (mutationSortOrder === 'chrono') {
                                   return (a.dinoAge ?? a.timestamp) - (b.dinoAge ?? b.timestamp);
                                } else {
                                   return (b.dinoAge ?? b.timestamp) - (a.dinoAge ?? a.timestamp);
                                }
                             });

                          const totalDelta = rawMutations.reduce((acc, m) => acc + (m.change || 0), 0);
                          const stageFilters = ['all', 'hatchling', 'juvenile', 'sub-adult', 'adult', 'elder'];

                          return (
                             <div className="flex-1 min-h-0 overflow-y-auto flex flex-col w-full p-4 gap-3 custom-scrollbar text-white">
                                {/* Top Control Bar: Stage Filters and Sort Toggle */}
                                <div className="flex flex-col gap-2 bg-black/40 p-2.5 rounded-xl border border-white/5">
                                   <div className="flex items-center justify-between gap-2 flex-wrap">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                         <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1">
                                            Stage:
                                         </span>
                                         {stageFilters.map(st => (
                                            <button
                                               key={st}
                                               onClick={() => setMutationStageFilter(st)}
                                               className={`px-2 py-0.5 rounded text-[8.5px] font-bold uppercase transition-colors ${
                                                  mutationStageFilter === st
                                                     ? 'bg-purple-500 text-white shadow-sm'
                                                     : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
                                               }`}
                                            >
                                               {st}
                                            </button>
                                         ))}
                                      </div>

                                      <button
                                         onClick={() => setMutationSortOrder(prev => prev === 'chrono' ? 'reverse' : 'chrono')}
                                         className="flex items-center gap-1 text-[8.5px] text-slate-400 hover:text-purple-300 font-bold uppercase bg-white/5 hover:bg-white/10 px-2 py-0.5 rounded border border-white/5 transition-colors shrink-0 ml-auto"
                                         title="Toggle chronological order"
                                      >
                                         <ArrowUpDown size={10} />
                                         {mutationSortOrder === 'chrono' ? 'Oldest First' : 'Newest First'}
                                      </button>
                                   </div>

                                   {/* Summary bar */}
                                   <div className="flex items-center justify-between text-[9px] pt-1.5 border-t border-white/5 text-slate-400">
                                      <span>
                                         Showing <strong className="text-purple-300 font-mono">{filteredMutations.length}</strong> of {rawMutations.length} evolutionary events
                                      </span>
                                      <span className="flex items-center gap-1">
                                         <TrendingUp size={11} className="text-emerald-400" />
                                         Net Genetic Gain: <strong className="text-emerald-300 font-mono">+{totalDelta.toFixed(2)}</strong>
                                      </span>
                                   </div>
                                </div>

                                {/* Chronological Timeline Feed */}
                                <div className="flex flex-col gap-2.5 relative pl-4 border-l-2 border-purple-500/30 ml-2 mt-1">
                                   {filteredMutations.length === 0 ? (
                                      <div className="p-6 text-center text-slate-500 text-xs italic flex flex-col items-center gap-2">
                                         <Sparkles size={20} className="text-slate-600" />
                                         No genetic mutations recorded for stage "{mutationStageFilter}".
                                      </div>
                                   ) : (
                                      filteredMutations.map((m) => {
                                         const typeBadgeColor = 
                                            m.type === 'spontaneous_mutation' ? 'bg-purple-500/20 text-purple-300 border-purple-500/30' :
                                            m.type === 'growth_milestone' ? 'bg-sky-500/20 text-sky-300 border-sky-500/30' :
                                            m.type === 'lineage_inheritance' ? 'bg-amber-500/20 text-amber-300 border-amber-500/30' :
                                            m.type === 'environmental_stress' ? 'bg-rose-500/20 text-rose-300 border-rose-500/30' :
                                            'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';

                                         const nodeColor = 
                                            m.type === 'spontaneous_mutation' ? 'bg-purple-400 ring-purple-400/40' :
                                            m.type === 'growth_milestone' ? 'bg-sky-400 ring-sky-400/40' :
                                            m.type === 'lineage_inheritance' ? 'bg-amber-400 ring-amber-400/40' :
                                            m.type === 'environmental_stress' ? 'bg-rose-400 ring-rose-400/40' :
                                            'bg-emerald-400 ring-emerald-400/40';

                                         return (
                                            <div key={m.id} className="relative flex flex-col bg-slate-800/80 rounded-xl p-3 border border-white/10 gap-1.5 shadow-sm group hover:border-purple-400/40 transition-colors">
                                               {/* Timeline node pip */}
                                               <div className={`absolute -left-[23px] top-3.5 w-2.5 h-2.5 rounded-full ring-4 ${nodeColor}`} />

                                               {/* Header tags: Type, Rarity, Stage, Age */}
                                               <div className="flex items-center justify-between gap-1 flex-wrap">
                                                  <div className="flex items-center gap-1.5 flex-wrap">
                                                     <span className={`text-[8px] font-black uppercase px-1.5 py-0.2 rounded border ${typeBadgeColor}`}>
                                                        {m.type.replace(/_/g, ' ')}
                                                     </span>
                                                     {m.rarity && (
                                                        <span className={`text-[8px] font-bold uppercase px-1.5 py-0.2 rounded ${
                                                           m.rarity === 'legendary' ? 'bg-amber-500/30 text-amber-300 border border-amber-400/50' :
                                                           m.rarity === 'apex' ? 'bg-red-500/30 text-red-300 border border-red-400/50' :
                                                           m.rarity === 'rare' ? 'bg-indigo-500/30 text-indigo-300 border border-indigo-400/50' :
                                                           'bg-slate-700/50 text-slate-300 border border-white/5'
                                                        }`}>
                                                           {m.rarity}
                                                        </span>
                                                     )}
                                                     <span className="text-[8px] font-bold uppercase px-1.5 py-0.2 rounded bg-white/5 text-slate-300 border border-white/10">
                                                        {m.stage}
                                                     </span>
                                                  </div>

                                                  <span className="text-[8.5px] font-mono text-slate-400 flex items-center gap-1 shrink-0">
                                                     <Clock size={9} />
                                                     {m.dinoAge !== undefined ? `Tick ${m.dinoAge.toLocaleString()}` : 'Oviposition'}
                                                  </span>
                                               </div>

                                               {/* Title & Gene Affected Chip */}
                                               <div className="flex items-baseline justify-between gap-2 flex-wrap">
                                                  <h5 className="text-[11px] font-black text-white group-hover:text-purple-300 transition-colors">
                                                     {m.title}
                                                  </h5>
                                                  <div className="flex items-center gap-1 shrink-0">
                                                     <span className="text-[8.5px] text-slate-400 font-semibold">
                                                        {m.geneAffected.replace(/([A-Z])/g, ' $1').trim()}:
                                                     </span>
                                                     <span className="text-[9px] font-mono font-bold text-emerald-400 bg-emerald-500/20 px-1.5 py-0.2 rounded border border-emerald-500/30">
                                                        +{m.change.toFixed(2)}
                                                     </span>
                                                  </div>
                                               </div>

                                               {/* Description */}
                                               <p className="text-[9.5px] text-slate-300 leading-relaxed italic bg-black/20 p-2 rounded-lg border border-white/5">
                                                  "{m.description}"
                                               </p>

                                               {/* Selective Trigger Context */}
                                               {m.triggerEvent && (
                                                  <div className="flex items-center justify-between text-[8px] text-slate-400 pt-0.5">
                                                     <span className="flex items-center gap-1 font-mono">
                                                        <GitCommit size={10} className="text-purple-400" />
                                                        Trigger: <strong className="text-slate-300">{m.triggerEvent}</strong>
                                                     </span>
                                                  </div>
                                               )}
                                            </div>
                                         );
                                      })
                                   )}
                                </div>
                             </div>
                          );
                       })()}
                    </div>
                  );
               })()}

               {/* Dreamcatcher 32-Node DNA Panel (Respecting exact Main Menu position, sizing & z-index) */}
               {showDreamcatcherModal && focusedDinoData && (
                 <DreamcatcherInspectorModal
                   dino={focusedDinoData as any}
                   maxHeight={maxDropdownHeight}
                   onClose={() => setShowDreamcatcherModal(false)}
                 />
               )}

      {/* Major Event Takeover */}
      <MajorEventOverlay event={majorEvent} onComplete={() => setMajorEvent(null)} />
      
      {/* Event Slideshow */}
      {/* Slideshow disabled for debugging */}

      {/* Senses Popup Panel */}
      {showSensesPanel && focusedDinoData && (
        <div className="absolute top-[52px] right-0 w-[calc(100vw-40px)] max-w-sm bg-slate-900/95 backdrop-blur-xl border border-white/10 rounded-2xl overflow-hidden shadow-2xl flex flex-col z-[200] max-h-[calc(100vh-140px)]">
          <div className="px-4 py-2.5 bg-white/5 border-b border-white/5 text-[10px] font-black uppercase tracking-widest text-slate-300 flex items-center justify-between shrink-0">
             <span className="flex items-center gap-1.5"><Activity size={12} className="text-purple-400" /> Sensory Processing</span>
             <button onClick={() => setShowSensesPanel(false)} className="w-5 h-5 bg-white/10 hover:bg-red-500/80 rounded-full flex items-center justify-center text-slate-300 hover:text-white text-xs transition-colors">×</button>
          </div>
          
          <div className="flex flex-col gap-2 p-3 overflow-y-auto custom-scrollbar flex-1">
            
            <div className="bg-slate-800/40 rounded-xl p-2 flex flex-col">
               <div className="flex items-center justify-between border-b border-sky-400/20 pb-1 mb-1">
                  <h3 className="text-[10px] font-bold text-sky-400 uppercase tracking-wider flex items-center gap-1"><Eye size={12} /> Sight</h3>
                  <button onClick={(e) => { e.stopPropagation(); gameState.current.activeSenses.sight = !gameState.current.activeSenses.sight; }} className={`px-2 py-0.5 rounded text-[8px] font-bold ${gameState.current.activeSenses?.sight ? 'bg-sky-500 text-white' : 'bg-slate-700 text-slate-400'}`}>{gameState.current.activeSenses?.sight ? 'ON' : 'OFF'}</button>
               </div>
               <div className="space-y-1">
                 {(!focusedDinoData.currentSenses?.sight || focusedDinoData.currentSenses.sight.length === 0) && <p className="text-[10px] text-slate-500 italic">Clear</p>}
                 {(focusedDinoData.currentSenses?.sight || [])?.map((s, i) => (
                    <div key={i} className="text-[10px] bg-slate-800/80 p-1.5 rounded border border-slate-700/50 flex justify-between items-center">
                      <span className="text-slate-300">{s.description}</span>
                    </div>
                 ))}
               </div>
            </div>
            
            <div className="bg-slate-800/40 rounded-xl p-2 flex flex-col">
               <div className="flex items-center justify-between border-b border-green-400/20 pb-1 mb-1">
                  <h3 className="text-[10px] font-bold text-green-400 uppercase tracking-wider flex items-center gap-1"><Wind size={12} /> Smell</h3>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      const nextSmell = !gameState.current.activeSenses.smell;
                      gameState.current.activeSenses.smell = nextSmell;
                      const untilMs = nextSmell ? Date.now() + 10000 : 0;
                      (gameState.current as any).sniffActiveUntil = untilMs;
                      const fd = gameState.current.dinos.find((d) => d.id === gameState.current.focusedId);
                      if (fd) fd.sniffActiveUntil = untilMs;
                    }}
                    className={`px-2 py-0.5 rounded text-[8px] font-bold ${gameState.current.activeSenses?.smell ? 'bg-green-500 text-white' : 'bg-slate-700 text-slate-400'}`}
                  >
                    {gameState.current.activeSenses?.smell ? 'ON (10s)' : 'OFF'}
                  </button>
               </div>
               <div className="space-y-1">
                 {(!focusedDinoData.currentSenses?.smell || focusedDinoData.currentSenses.smell.length === 0) && <p className="text-[10px] text-slate-500 italic">Clear</p>}
                 {(focusedDinoData.currentSenses?.smell || [])?.map((s, i) => {
                    const pct = s.maxTimer ? Math.max(0, Math.min(100, (s.timer! / s.maxTimer) * 100)) : (s.strength! * 100);
                    const secs = s.maxTimer ? Math.ceil(s.timer! / 10) : 0; // rough ticks to seconds conversion
                    return (
                    <div key={i} className="text-[10px] bg-slate-800/80 p-1.5 rounded border border-slate-700/50 flex flex-col gap-1 relative overflow-hidden">
                      <div className="absolute inset-0 bg-green-500/10" style={{ width: `${pct}%` }} />
                      <div className="flex justify-between items-center relative z-10">
                         <span className="text-slate-300 font-medium">{s.description}</span>
                         {s.maxTimer && <span className="text-slate-400 text-[8px]">{secs}s</span>}
                      </div>
                    </div>
                 )})}
               </div>
            </div>
            
            <div className="bg-slate-800/40 rounded-xl p-2 flex flex-col">
               <div className="flex items-center justify-between border-b border-yellow-400/20 pb-1 mb-1">
                  <h3 className="text-[10px] font-bold text-yellow-400 uppercase tracking-wider flex items-center gap-1"><Ear size={12} /> Hearing</h3>
                  <button onClick={(e) => { e.stopPropagation(); gameState.current.activeSenses.hearing = !gameState.current.activeSenses.hearing; }} className={`px-2 py-0.5 rounded text-[8px] font-bold ${gameState.current.activeSenses?.hearing ? 'bg-yellow-500 text-white' : 'bg-slate-700 text-slate-400'}`}>{gameState.current.activeSenses?.hearing ? 'ON' : 'OFF'}</button>
               </div>
               <div className="space-y-1">
                 {(!focusedDinoData.currentSenses?.hearing || focusedDinoData.currentSenses.hearing.length === 0) && <p className="text-[10px] text-slate-500 italic">Quiet</p>}
                 {(focusedDinoData.currentSenses?.hearing || [])?.map((s, i) => (
                    <div key={i} className="text-[10px] bg-slate-800/80 p-1.5 rounded border border-slate-700/50 flex justify-between items-center">
                      <span className="text-slate-300">{s.description}</span>
                    </div>
                 ))}
               </div>
            </div>

          </div>
        </div>
      )}
      
           {/* Left Controls (Engine & God Tools) */}
           <div className={`absolute top-[52px] left-0 w-[calc(100vw-40px)] max-w-sm flex flex-col gap-3 pointer-events-auto transition-opacity ${neuroHidden ? 'opacity-0 pointer-events-none hidden' : 'opacity-100'} z-[200]`}>
              <button onClick={() => setNeuroHidden(true)} className="absolute -top-3 -right-3 w-6 h-6 bg-slate-800 border border-white/20 rounded-full flex items-center justify-center text-slate-300 hover:text-white hover:bg-red-500/80 text-sm shadow-md transition-colors z-[160]">×</button>
              <div className="bg-slate-900/90 backdrop-blur-md border border-white/10 p-4 rounded-xl shadow-2xl flex flex-col gap-2 w-full">
                 <div className="flex items-center gap-2 mb-1">
                    <BrainCircuit size={16} className="text-purple-400" />
                    <h3 className="text-white font-black text-[11px] tracking-[0.2em] uppercase">Antigravity Sim Engine</h3>
                 </div>
                 
                 <div className="flex justify-between items-center text-xs mt-1">
                    <span className="text-slate-400 uppercase font-bold text-[9px] tracking-wider">Epoch / Generation</span>
                    <span className="font-mono font-bold text-white bg-white/10 px-2 py-0.5 rounded">{gameState.current.generation || 1}</span>
                 </div>
                 <div className="flex justify-between items-center text-xs mt-1 border-b border-white/5 pb-3">
                    <span className="text-slate-400 uppercase font-bold text-[9px] tracking-wider">Top Lineage</span>
                    <span className="font-mono font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded">{gameState.current.topMatriarchLineage || "None"}</span>
                 </div>
                 
                 <div className="flex justify-between items-center text-xs pt-1">
                    <span className="text-slate-400 uppercase font-bold text-[9px] tracking-wider">Simulation Mode & Speed</span>
                 </div>
                 <div className="flex gap-2">
                    <button
                      onClick={() => {
                        gameState.current.speedMultiplier = 1;
                        if (isAuthorizedHostRef.current) {
                          fetch('/api/sim/admin', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ hostEmail: AUTHORIZED_HOST_EMAIL, command: 'setSpeed', speedMultiplier: 1 }),
                          }).catch(() => {});
                        }
                      }}
                      className={`flex-1 text-[10px] font-bold py-1.5 rounded-lg border transition-all ${gameState.current.speedMultiplier === 1 ? 'bg-amber-500 border-amber-400 text-black shadow-[0_0_10px_rgba(245,158,11,0.5)]' : 'bg-black/50 border-white/10 text-slate-400 hover:bg-white/10'}`}
                    >
                      1x Normal
                    </button>
                    <button
                      onClick={() => {
                        gameState.current.speedMultiplier = 5;
                        if (isAuthorizedHostRef.current) {
                          fetch('/api/sim/admin', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ hostEmail: AUTHORIZED_HOST_EMAIL, command: 'setSpeed', speedMultiplier: 5 }),
                          }).catch(() => {});
                        }
                      }}
                      className={`flex-1 text-[10px] font-bold py-1.5 rounded-lg border transition-all ${gameState.current.speedMultiplier === 5 ? 'bg-amber-500 border-amber-400 text-black shadow-[0_0_10px_rgba(245,158,11,0.5)]' : 'bg-black/50 border-white/10 text-slate-400 hover:bg-white/10'}`}
                    >
                      5x Fast
                    </button>
                    <button
                      onClick={() => {
                        gameState.current.speedMultiplier = 20;
                        if (isAuthorizedHostRef.current) {
                          fetch('/api/sim/admin', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ hostEmail: AUTHORIZED_HOST_EMAIL, command: 'setSpeed', speedMultiplier: 20 }),
                          }).catch(() => {});
                        }
                      }}
                      className={`flex-1 text-[10px] font-bold py-1.5 rounded-lg border transition-all ${gameState.current.speedMultiplier === 20 ? 'bg-amber-500 border-amber-400 text-black shadow-[0_0_10px_rgba(245,158,11,0.5)]' : 'bg-black/50 border-white/10 text-slate-400 hover:bg-white/10'}`}
                    >
                      20x Ultra
                    </button>
                 </div>
                 <button
                    onClick={() => {
                      setShowHeadlessModal(true);
                      setMenuOpen(false);
                    }}
                    className="w-full mt-2 py-2 px-3 bg-gradient-to-r from-amber-500/20 to-orange-500/20 hover:from-amber-500/30 hover:to-orange-500/30 border border-amber-500/40 rounded-lg text-amber-300 font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-md font-mono"
                 >
                    <Zap size={14} className="fill-amber-400" />
                    <span>Launch Headless Engine (100x+)</span>
                 </button>
              </div>

              {/* Interventions & Simulation Events Panel */}
              <div className="bg-slate-900/95 backdrop-blur-md border border-white/10 p-3.5 rounded-xl shadow-2xl flex flex-col gap-3 w-full max-h-[55vh] overflow-y-auto [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:bg-white/10">
                 <div className="flex items-center justify-between border-b border-white/10 pb-2">
                    <div className="flex items-center gap-2">
                       <Zap size={16} className="text-amber-400" />
                       <h3 className="text-white font-black text-[11px] tracking-[0.2em] uppercase">Interventions & Events</h3>
                    </div>
                    <span className="text-[9px] text-slate-400 uppercase font-bold tracking-wider">Live Control</span>
                 </div>

                 {/* Pack & Herd Controls */}
                 <div className="flex flex-col gap-1.5">
                    <span className="text-[9px] font-bold text-blue-400 uppercase tracking-wider flex items-center gap-1">
                       <Users size={11} /> Pack & Herd Operations
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                       <button onClick={() => triggerIntervention('rally')} className="bg-slate-800/90 hover:bg-blue-600/20 text-white text-[10px] font-bold p-2 rounded-lg border border-white/5 hover:border-blue-500/30 flex items-center justify-center gap-1.5 transition-all active:scale-95" title="Call pack to rally and assemble around leader">
                          <Radio size={12} className="text-blue-400" /> Pack Rally Call
                       </button>
                       <button onClick={() => triggerIntervention('feed', 25, 'Hunt Feast')} className="bg-slate-800/90 hover:bg-emerald-600/20 text-white text-[10px] font-bold p-2 rounded-lg border border-white/5 hover:border-emerald-500/30 flex items-center justify-center gap-1.5 transition-all active:scale-95" title="Feed weakest group & boost their group member cap">
                          <Beef size={12} className="text-emerald-400" /> Feed Weakest Group
                       </button>
                       <button onClick={() => triggerIntervention('follow', 10, 'Herd Gift')} className="bg-slate-800/90 hover:bg-emerald-600/20 text-white text-[10px] font-bold p-2 rounded-lg border border-white/5 hover:border-emerald-500/30 flex items-center justify-center gap-1.5 transition-all active:scale-95" title="Spawn herbivore herd egg & boost weakest group">
                          <UserPlus size={12} className="text-emerald-300" /> Spawn Herd Egg
                       </button>
                       <button onClick={() => triggerIntervention('rose', 5, 'Rose Gift')} className="bg-slate-800/90 hover:bg-amber-600/20 text-white text-[10px] font-bold p-2 rounded-lg border border-white/5 hover:border-amber-500/30 flex items-center justify-center gap-1.5 transition-all active:scale-95" title="Spawn apex carnivore predator egg & boost weakest group">
                          <Gift size={12} className="text-amber-400" /> Spawn Apex Egg
                       </button>
                    </div>
                 </div>

                 {/* Weakest Group TikTok Gift Food & Cap Boost Test Controls */}
                 <div className="flex flex-col gap-1.5 border-t border-white/5 pt-2">
                    <span className="text-[9px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1">
                       <Gift size={11} /> Weakest Group Gift Food & Cap Boost
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                       <button onClick={() => triggerIntervention('feed', 1, 'Rose (1c)')} className="bg-slate-800/90 hover:bg-amber-600/20 text-amber-200 text-[9px] font-bold p-1.5 rounded-lg border border-amber-500/20 flex items-center justify-center gap-1 transition-all active:scale-95" title="1 Coin Gift: 260 cal Ration + +1 Group Cap">
                          🌹 1c Ration (+1 Cap)
                       </button>
                       <button onClick={() => triggerIntervention('feed', 25, 'Doughnut (25c)')} className="bg-slate-800/90 hover:bg-emerald-600/20 text-emerald-200 text-[9px] font-bold p-1.5 rounded-lg border border-emerald-500/20 flex items-center justify-center gap-1 transition-all active:scale-95" title="25 Coin Gift: 550 cal HQ Feast ⭐ + +1 Group Cap">
                          🍩 25c HQ ⭐ (+1 Cap)
                       </button>
                       <button onClick={() => triggerIntervention('feed', 100, 'Hand Hearts (100c)')} className="bg-slate-800/90 hover:bg-cyan-600/20 text-cyan-200 text-[9px] font-bold p-1.5 rounded-lg border border-cyan-500/20 flex items-center justify-center gap-1 transition-all active:scale-95" title="100 Coin Gift: 950 cal Prime ⭐⭐ + +2 Group Cap">
                          💎 100c Prime ⭐⭐ (+2 Cap)
                       </button>
                       <button onClick={() => triggerIntervention('feed', 500, 'Galaxy (500c)')} className="bg-slate-800/90 hover:bg-purple-600/20 text-purple-200 text-[9px] font-bold p-1.5 rounded-lg border border-purple-500/20 flex items-center justify-center gap-1 transition-all active:scale-95" title="500 Coin Gift: 1600 cal Royal Feast ⭐⭐⭐ + +3 Group Cap">
                          🌌 500c Royal ⭐⭐⭐ (+3 Cap)
                       </button>
                    </div>
                 </div>

                 {/* Disasters & Environment Events */}
                 <div className="flex flex-col gap-1.5 border-t border-white/5 pt-2">
                    <span className="text-[9px] font-bold text-rose-400 uppercase tracking-wider flex items-center gap-1">
                       <Flame size={11} /> Disaster & Climate Events
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                       <button onClick={() => triggerIntervention('galaxy')} className="bg-slate-800/90 hover:bg-red-600/20 text-white text-[10px] font-bold p-2 rounded-lg border border-white/5 hover:border-red-500/30 flex items-center justify-center gap-1.5 transition-all active:scale-95" title="Trigger multiple meteor strikes across crater">
                          <Flame size={12} className="text-red-400" /> Meteor Storm
                       </button>
                       <button onClick={() => triggerIntervention('monsoon')} className="bg-slate-800/90 hover:bg-sky-600/20 text-white text-[10px] font-bold p-2 rounded-lg border border-white/5 hover:border-sky-500/30 flex items-center justify-center gap-1.5 transition-all active:scale-95" title="Toggle monsoon flood (frees Plesiosaurs and surges salmon)">
                          <CloudRain size={12} className="text-sky-400" /> Monsoon Flood
                       </button>
                       <button onClick={() => triggerIntervention('lightning')} className="bg-slate-800/90 hover:bg-amber-600/20 text-white text-[10px] font-bold p-2 rounded-lg border border-white/5 hover:border-amber-500/30 flex items-center justify-center gap-1.5 transition-all active:scale-95" title="Direct lightning strike at camera focus">
                          <Zap size={12} className="text-amber-300" /> Lightning Strike
                       </button>
                       <button onClick={() => triggerIntervention('stockFish')} className="bg-slate-800/90 hover:bg-cyan-600/20 text-white text-[10px] font-bold p-2 rounded-lg border border-white/5 hover:border-cyan-500/30 flex items-center justify-center gap-1.5 transition-all active:scale-95" title="Restock lakes with fish & aquatic prey">
                          <Waves size={12} className="text-cyan-400" /> Restock Lake Fish
                       </button>
                       <button onClick={() => triggerIntervention('mutation')} className="col-span-2 bg-slate-800/90 hover:bg-purple-600/20 text-white text-[10px] font-bold p-2 rounded-lg border border-white/5 hover:border-purple-500/30 flex items-center justify-center gap-1.5 transition-all active:scale-95" title="Hyper-evolution: Boost sprint speed and bone density across species">
                          <Dna size={12} className="text-purple-400" /> Hyper-Evolution Surge
                       </button>
                    </div>
                 </div>

                 {/* Audience & Stream Events */}
                 <div className="flex flex-col gap-1.5 border-t border-white/5 pt-2">
                    <span className="text-[9px] font-bold text-amber-400 uppercase tracking-wider flex items-center gap-1">
                       <Sparkles size={11} /> Audience & Stream Events
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                       <button onClick={() => setShowEggModal(true)} className="bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 text-[10px] font-bold p-2 rounded-lg border border-amber-500/30 flex items-center justify-center gap-1.5 transition-all active:scale-95" title="Sponsor the next egg hatchling">
                          <Sparkles size={12} className="text-amber-400" /> Sponsor Egg
                       </button>
                       <button onClick={() => setShowShareModal(true)} className="bg-white/10 hover:bg-white/20 text-white text-[10px] font-bold p-2 rounded-lg border border-white/15 flex items-center justify-center gap-1.5 transition-all active:scale-95" title="Copy live stream viewer link">
                          <Share2 size={12} className="text-emerald-400" /> Share Live Link
                       </button>
                    </div>
                 </div>
              </div>
           </div>
           </div>
        </div>
        
{/* Transparent Recent Events Panel - Placed below Map Status Bar & TikTok Live Gift Goals */}
        <div className={`absolute left-0 w-full px-5 pointer-events-none flex flex-col gap-1 z-[30] transition-all duration-300 ${neuroHidden ? 'top-[106px] sm:top-[112px]' : 'top-[360px]'}`}>{eventLogs.slice(0, 2).map((log, i) => (
              <div key={log.id || i} className="flex flex-col w-full">
                 <span className={`text-[13px] font-black tracking-wide leading-tight drop-shadow-md opacity-80 break-words whitespace-normal w-full ${
                    log.type === 'alert' || log.type === 'warn' ? 'text-amber-400' :
                    log.type === 'success' ? 'text-emerald-400' : 'text-white'
                 }`} style={{ textShadow: '0px 1px 2px rgba(0,0,0,0.8)' }}>
                    {log.message}
                 </span>
              </div>
           ))}
        </div>
        </>
      )}
      
      {/* Hidden UI Reveal Button - centers camera back onto selected character when clicked */}
      {uiHidden && (
         <button 
           onClick={() => {
             setUiHidden(false);
             gameState.current.isManualCamera = false;
             gameState.current.focusTimer = 900;
             const focused = gameState.current.dinos.find(d => d.id === gameState.current.focusedId) ||
                             gameState.current.eggs.find(e => e.id === gameState.current.focusedId);
             if (focused) {
               gameState.current.cameraX = focused.x;
               gameState.current.cameraY = focused.y;
             }
           }} 
           className="absolute top-4 right-4 z-50 bg-slate-900/90 hover:bg-slate-800/90 backdrop-blur px-3.5 py-2.5 rounded-full border border-white/30 text-white shadow-xl pointer-events-auto transition-all flex items-center gap-2 group"
           title="Restore UI & Center on Selected Character"
         >
            <Eye size={18} className="text-amber-400 group-hover:scale-110 transition-transform" />
            <span className="text-xs font-bold text-slate-100 pr-0.5">Show UI</span>
         </button>
      )}

      {/* Floating Action Feedback Toast */}
      {actionFeedback && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[300] bg-emerald-500/95 backdrop-blur-md text-slate-950 font-black text-xs px-4 py-2 rounded-xl shadow-2xl flex items-center gap-2 animate-bounce border border-emerald-300">
          <Check size={16} /> {actionFeedback}
        </div>
      )}

      {/* Bottom Character Focus Card & Survival Actions */}
      {!uiHidden && !showSponsorController && (
        <CharacterFocusCard
          focusedDinoData={focusedDinoData}
          activeCardTab={activeCardTab}
          setActiveCardTab={setActiveCardTab}
          onToggleFocusLock={() => {
            gameState.current.focusLocked = !gameState.current.focusLocked;
          }}
          onOpenDreamcatcherModal={() => {
            setShowDreamcatcherModal(!showDreamcatcherModal);
            setMenuOpen(false);
            setPackSummaryOpen(false);
            setShowTraitsPopover(false);
          }}
          onToggleSensesPanel={() => setShowSensesPanel(!showSensesPanel)}
          onOpenPaleoModal={() => setShowPaleoModal(true)}
          onDispatchSurvivalAction={dispatchCharacterAction}
          onPossessCharacter={() => {
            setShowSponsorController(true);
            setMenuOpen(false);
            setPackSummaryOpen(false);
          }}
          handleTouchStart={handleTouchStart}
          handleTouchEnd={handleTouchEnd}
        />
      )}

      {/* Modal: Sponsor Next Dinosaur Egg */}
      {showEggModal && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[300] flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-white/20 rounded-2xl p-5 max-w-md w-full shadow-2xl flex flex-col gap-4 relative">
            <button
              onClick={() => setShowEggModal(false)}
              className="absolute top-3 right-3 text-slate-400 hover:text-white text-lg w-7 h-7 flex items-center justify-center rounded-full hover:bg-white/10"
            >
              ×
            </button>

            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Sparkles size={20} />
              </div>
              <div className="flex flex-col">
                <h3 className="text-base font-black text-white">Sponsor Next Dinosaur Egg</h3>
                <p className="text-xs text-slate-400">
                  Enter a supporter name to personalize the next hatching egg!
                </p>
              </div>
            </div>

            <form onSubmit={handleSponsorEgg} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-bold text-slate-300">Supporter Handle</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm font-bold">@</span>
                  <input
                    type="text"
                    value={tiktokInput.replace(/^@/, '')}
                    onChange={(e) => setTiktokInput(e.target.value)}
                    placeholder="yourname or handle"
                    className="w-full bg-black/50 border border-white/10 rounded-xl pl-8 pr-3 py-2 text-sm text-white focus:outline-none focus:border-amber-400/50"
                    autoFocus
                  />
                </div>
              </div>

              {((gameState.current as any).tiktokSupporterQueue || []).length > 0 && (
                <div className="bg-black/30 rounded-xl p-2.5 border border-white/5 flex flex-col gap-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Queue ahead of you:</span>
                  <div className="flex flex-wrap gap-1">
                    {((gameState.current as any).tiktokSupporterQueue || []).map((name: string, i: number) => (
                      <span key={i} className="text-[11px] font-mono text-amber-300/80 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                        {name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={!tiktokInput.trim()}
                className="w-full py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl transition-all shadow-lg"
              >
                Join Egg Hatch Queue
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Share TikTok LIVE Sponsor Join Link */}
      {showShareModal && (() => {
        const joinLink = getPublicJoinLink(CANONICAL_SIM_ID);
        const qrUrl = getQrCodeImageUrl(joinLink, 200);
        const publicOrigin = getPublicShareOrigin();
        return (
          <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-[300] flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-slate-900 border border-white/20 rounded-2xl p-5 max-w-md w-full shadow-2xl flex flex-col gap-4 relative">
              <button
                onClick={() => setShowShareModal(false)}
                className="absolute top-3 right-3 text-slate-400 hover:text-white text-lg w-7 h-7 flex items-center justify-center rounded-full hover:bg-white/10"
              >
                ×
              </button>

              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                  <Share2 size={20} />
                </div>
                <div className="flex flex-col">
                  <h3 className="text-base font-black text-white">Published Live Server Join Link</h3>
                  <p className="text-xs text-slate-400">
                    Scan the QR code above the URL or copy the published link ({publicOrigin}) so players auto-connect their TikTok account!
                  </p>
                </div>
              </div>

              {/* Scannable QR Code directly above the Copy URL Link */}
              <div className="bg-black/40 rounded-xl p-3.5 border border-emerald-500/30 flex flex-col items-center gap-3">
                <span className="font-bold text-emerald-300 uppercase tracking-wider text-[10px]">
                  Scan Camera QR Code to Join Published Server
                </span>
                <div className="bg-white p-2 rounded-xl shrink-0 shadow-md">
                  <img
                    src={qrUrl}
                    alt="Scan to join Live Controller"
                    className="w-36 h-36 rounded-lg block"
                  />
                </div>
                <p className="text-[11px] text-slate-400 text-center leading-snug">
                  Point any phone&apos;s camera at this QR code to open the Horizontal Sponsor Controller on the single authoritative server and automatically connect with TikTok.
                </p>

                <div className="w-full pt-2 border-t border-white/10 flex flex-col gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Published Sponsor Live Play URL
                  </span>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={joinLink}
                      className="w-full bg-black/60 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-emerald-300 font-mono select-all focus:outline-none"
                    />
                    <button
                      onClick={copyLiveLink}
                      className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1.5 shrink-0 transition-colors shadow-sm"
                    >
                      {copiedLink ? <Check size={14} /> : <Copy size={14} />}
                      {copiedLink ? 'Copied!' : 'Copy'}
                    </button>
                    {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                      <button
                        onClick={shareLiveLinkNative}
                        className="px-3 py-1.5 bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1.5 shrink-0 transition-colors shadow-sm"
                      >
                        <Share2 size={14} />
                        Share
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 text-xs text-slate-300">
                <p className="font-semibold text-emerald-300 flex items-center gap-1.5">
                  <Heart size={13} /> Live Multi-Phone Sync Ready:
                </p>
                <ul className="list-disc pl-5 text-slate-400 space-y-1 text-[11px]">
                  <li>Open the same app URL (Shared Preview or Published App) on your main phone as Host</li>
                  <li>Scan the QR code or open the copied link on your second phone to launch the Controller</li>
                  <li>Connect any @handle on Phone 2 to hatch/possess a dinosaur in real time</li>
                </ul>
              </div>

              <button
                onClick={() => {
                  setShowShareModal(false);
                  setShowSponsorController(true);
                }}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs uppercase tracking-wider shadow-lg"
              >
                Launch Live Sponsor Controller On This Device →
              </button>
            </div>
          </div>
        );
      })()}

      {/* Modal: Paleontology Field Excavation Dossier */}
      {showPaleoModal && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-md z-[350] flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          {(() => {
            const entry = findPaleoEntry(focusedDinoData.subspecies || focusedDinoData.species || focusedDinoData.name);
            const m = entry.metrics || getPaleoDefaults(focusedDinoData.subspecies || focusedDinoData.name).metrics;
            return (
              <div className="bg-slate-900 border border-white/20 rounded-2xl p-5 max-w-2xl w-full shadow-2xl flex flex-col gap-4 relative max-h-[90vh] overflow-y-auto text-white">
                {/* Close Button */}
                <button
                  onClick={() => setShowPaleoModal(false)}
                  className="absolute top-4 right-4 text-slate-400 hover:text-white text-lg w-8 h-8 flex items-center justify-center rounded-full hover:bg-white/10 transition-colors"
                >
                  <X size={18} />
                </button>

                {/* Modal Title & Threat Level */}
                <div className="flex items-start gap-3 border-b border-white/10 pb-4 pr-8">
                  <div className="w-12 h-12 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                    <Bone size={24} />
                  </div>
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-xl font-black tracking-tight">{entry.name}</h2>
                      <span className="text-xs text-rose-300 font-mono bg-rose-500/20 border border-rose-500/30 px-2 py-0.5 rounded-full font-bold">
                        {entry.metadata.threatLevel} ({entry.metadata.threatScore}/5)
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 font-serif italic mt-0.5">
                      {getScientificName(focusedDinoData.subspecies, focusedDinoData.species, focusedDinoData.name)} • {entry.metadata.diet}
                    </p>
                  </div>
                </div>

                {/* Paleobiological Metric Overview */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="bg-slate-800/80 p-2.5 rounded-xl border border-white/10 flex flex-col">
                    <span className="text-[10px] text-slate-400 font-bold uppercase">Estimated Mass</span>
                    <span className="text-sm font-black text-amber-300">
                      {m ? (m.massKg >= 1000 ? `${(m.massKg / 1000).toFixed(1)} metric tons` : `${m.massKg} kg`) : 'N/A'}
                    </span>
                    <span className="text-[9px] text-slate-500">Biomechanical skeletal volume</span>
                  </div>

                  <div className="bg-slate-800/80 p-2.5 rounded-xl border border-white/10 flex flex-col">
                    <span className="text-[10px] text-slate-400 font-bold uppercase">Bite / Strike Force</span>
                    <span className="text-sm font-black text-emerald-300">
                      {m ? `${m.biteForceNewtons.toLocaleString()} N` : 'N/A'}
                    </span>
                    <span className="text-[9px] text-slate-500">{m?.baseDamage} Base DMG impact</span>
                  </div>

                  <div className="bg-slate-800/80 p-2.5 rounded-xl border border-white/10 flex flex-col">
                    <span className="text-[10px] text-slate-400 font-bold uppercase">Sprint Locomotion</span>
                    <span className="text-sm font-black text-blue-300">
                      {m ? `${m.topSpeedKmh} km/h` : 'N/A'}
                    </span>
                    <span className="text-[9px] text-slate-500">Kinematic trackway estimate</span>
                  </div>

                  <div className="bg-slate-800/80 p-2.5 rounded-xl border border-white/10 flex flex-col">
                    <span className="text-[10px] text-slate-400 font-bold uppercase">Fossil Completeness</span>
                    <span className="text-sm font-black text-purple-300">
                      {entry.metadata.osteologicalCompleteness}% Complete
                    </span>
                    <span className="text-[9px] text-slate-500">Holotype preservation ratio</span>
                  </div>
                </div>

                {/* Behavioral & Integument Badges */}
                <div className="flex flex-wrap gap-2 text-xs">
                  <div className="flex items-center gap-1.5 bg-black/40 px-3 py-1.5 rounded-xl border border-white/10">
                    <span className="text-slate-400 font-semibold">Integument:</span>
                    <span className="text-slate-200">{entry.metadata.integument}</span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-black/40 px-3 py-1.5 rounded-xl border border-white/10">
                    <span className="text-slate-400 font-semibold">Social Structure:</span>
                    <span className="text-slate-200">{entry.metadata.packBehavior}</span>
                  </div>
                  <div className="flex items-center gap-1.5 bg-black/40 px-3 py-1.5 rounded-xl border border-white/10">
                    <span className="text-slate-400 font-semibold">Flight/Propulsion:</span>
                    <span className="text-slate-200">{entry.metadata.flight}</span>
                  </div>
                </div>

                {/* Scientific Paleobiology Summary */}
                <div className="bg-black/30 p-3 rounded-xl border border-white/10 text-xs text-slate-300 leading-relaxed">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-rose-300 mb-1 flex items-center gap-1">
                    <BookOpen size={12} /> Paleobiological Synthesis
                  </h4>
                  <p>{entry.summary}</p>
                </div>

                {/* Excavation Sites & Fossil Inventory */}
                <div className="flex flex-col gap-3">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <Compass size={13} /> Documented Excavation Formations & Fossil Inventories ({entry.sites.length})
                  </h4>

                  <div className="space-y-3">
                    {entry.sites.map((site, sIdx) => (
                      <div key={sIdx} className="bg-slate-800/60 p-3.5 rounded-xl border border-white/10 flex flex-col gap-2.5">
                        <div className="flex items-start justify-between flex-wrap gap-1">
                          <div>
                            <h5 className="text-sm font-bold text-white flex items-center gap-1.5">
                              <MapPin size={13} className="text-rose-400 shrink-0" />
                              {site.name}
                            </h5>
                            <span className="text-xs text-slate-400">
                              {site.geologicalContext.era} • {site.geologicalContext.period} ({site.geologicalContext.age}) • {site.geologicalContext.climate}
                            </span>
                          </div>
                          <span className="text-[11px] font-mono text-slate-400 bg-black/40 px-2 py-0.5 rounded border border-white/5">
                            {site.coordinates.lat.toFixed(4)}° N, {site.coordinates.lng.toFixed(4)}° W
                          </span>
                        </div>

                        {/* Discovery Inventory */}
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Excavated Inventory:</span>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {site.inventory.map((item, iIdx) => (
                              <div key={iIdx} className="bg-black/40 p-2 rounded-lg border border-white/5 flex flex-col gap-0.5">
                                <div className="flex items-center gap-1.5">
                                  <span className={`text-[9px] uppercase font-bold px-1.5 py-0.2 rounded ${
                                    item.category === 'skull' ? 'bg-red-500/20 text-red-300' :
                                    item.category === 'skeleton' ? 'bg-amber-500/20 text-amber-300' :
                                    item.category === 'footprint' ? 'bg-blue-500/20 text-blue-300' :
                                    'bg-emerald-500/20 text-emerald-300'
                                  }`}>
                                    {item.category}
                                  </span>
                                  <span className="text-xs font-semibold text-slate-200">{item.name}</span>
                                </div>
                                <p className="text-[10.5px] text-slate-400 leading-tight">{item.description}</p>
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Site Paleontological Stats */}
                        {site.stats && site.stats.length > 0 && (
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 border-t border-white/5">
                            {site.stats.map((st, stIdx) => (
                              <div key={stIdx} className="flex flex-col">
                                <span className="text-[9px] text-slate-500 font-semibold">{st.label}</span>
                                <span className="text-xs font-bold text-slate-200">{st.value}</span>
                                <span className="text-[8.5px] text-slate-400">{st.subtext}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end pt-2 border-t border-white/10">
                  <button
                    onClick={() => setShowPaleoModal(false)}
                    className="px-4 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-xl text-xs font-bold transition-colors"
                  >
                    Close Dossier
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {/* TikTok LIVE Broadcast HUD Overlay */}
      {!uiHidden && !showSponsorController && (
        <TikTokLiveOverlay
          broadcastState={tiktokBroadcast}
          supporterQueue={gameState.current.tiktokSupporterQueue || []}
          isVerticalStreamMode={isVerticalStreamMode}
          onToggleVerticalMode={() => setIsVerticalStreamMode((v) => !v)}
          onOpenHubModal={() => setShowTikTokHubModal(true)}
          onOpenSponsorController={() => setShowSponsorController(true)}
          showOverlays={showTikTokOverlays}
        />
      )}

      {/* TikTok LIVE Connection, Webhook & Simulator Hub Modal */}
      <TikTokLiveHubModal
        isOpen={showTikTokHubModal}
        onClose={() => setShowTikTokHubModal(false)}
        broadcastState={tiktokBroadcast}
        isVerticalStreamMode={isVerticalStreamMode}
        onToggleVerticalMode={() => setIsVerticalStreamMode((v) => !v)}
        showOverlays={showTikTokOverlays}
        onToggleOverlays={() => setShowTikTokOverlays((v) => !v)}
        simId={CANONICAL_SIM_ID}
        onOpenSponsorController={() => setShowSponsorController(true)}
      />

      {/* TikTok LIVE Sponsor Horizontal Gaming Display + Joystick + Tap/Hold Actions + DNA Matrix */}
      <SponsorLiveController
        isOpen={showSponsorController}
        onClose={() => setShowSponsorController(false)}
        gameState={gameState}
        simId={CANONICAL_SIM_ID}
        serverOnline={serverOnline}
        serverSleeping={serverSleeping}
        worldLoadState={worldLoadState}
        onRetryWorldLoad={() => loadAuthoritativeWorldFromServer(true, true)}
        onAddLog={addLog}
        onPlaySound={playSound}
        isDedicatedClient={isPlayJoinMode || clientModeForced || !isAuthorizedHost}
        onApplyServerSnapshot={(payload: any, data?: any) => {
          applyServerSnapshotToLocalState(payload, data, Date.now());
        }}
        onResetSession={() => {
          loadAuthoritativeWorldFromServer(false);
        }}
      />

      {/* Headless Acceleration Mode Modal */}
      <HeadlessRunnerModal
        isOpen={showHeadlessModal}
        onClose={() => setShowHeadlessModal(false)}
        currentState={gameState.current}
        onApplyStateBackToInteractive={(newState) => {
          if (!isAuthorizedHostRef.current) return;
          gameState.current = newState;
          fetch('/api/sim/admin', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              hostEmail: AUTHORIZED_HOST_EMAIL,
              command: 'applyHeadlessState',
              payload: {
                dinos: (newState.dinos || []).map(serializeDinoSnapshotDTO),
                eggs: newState.eggs || [],
                generation: newState.generation,
                topMatriarchLineage: newState.topMatriarchLineage,
                fitnessGraph: newState.fitnessGraph || [],
              },
            }),
          }).catch(() => {});
          showFeedback(`Transferred Gen ${newState.generation} population to authoritative server!`);
          addLog(`Switched from Headless to Interactive: Loaded Generation ${newState.generation} state`, 'success');
        }}
      />

      {/* Live Sponsor Leaderboard & Hall of Fame Modal */}
      <SponsorLeaderboardModal
        isOpen={showLeaderboardModal}
        onClose={() => setShowLeaderboardModal(false)}
        simId={CANONICAL_SIM_ID}
        onSpectateDino={(dinoId) => {
          const target = gameState.current.dinos.find((d) => d.id === dinoId);
          gameState.current.focusedId = dinoId;
          gameState.current.focusLocked = true;
          gameState.current.focusTimer = 900;
          if (target) {
            gameState.current.cameraX = target.x;
            gameState.current.cameraY = target.y;
          }
          showFeedback('Spectating Live Controller Pawn');
        }}
      />

      {/* Master Design & Architecture Document Viewer & Exporter */}
      <DesignDocModal
        isOpen={showDesignDocModal}
        onClose={() => setShowDesignDocModal(false)}
      />

      {/* Server Health, Tickrate Telemetry, Warnings/Errors Log Viewer & Report Exporter */}
      <ServerDiagnosticsModal
        isOpen={showServerDiagnosticsModal}
        onClose={() => setShowServerDiagnosticsModal(false)}
        diagnosticsEnabled={serverDiagnosticsEnabled}
        onToggleDiagnosticsEnabled={(nextEnabled) => setServerDiagnosticsEnabled(nextEnabled)}
        onDiagnosticsDataUpdate={(data: ServerDiagnosticsData) => {
          const nextActualTickRateHz = data.actualTickRateHz ?? 60;
          const nextAvgTickDurationMs = data.avgTickDurationMs ?? 1.2;
          const nextWarnCount = data.logSummary?.warnCount ?? 0;
          const nextErrorCount = data.logSummary?.errorCount ?? 0;
          setLatestDiagnosticsSummary((prev) =>
            prev.actualTickRateHz === nextActualTickRateHz &&
            prev.avgTickDurationMs === nextAvgTickDurationMs &&
            prev.warnCount === nextWarnCount &&
            prev.errorCount === nextErrorCount
              ? prev
              : {
                  actualTickRateHz: nextActualTickRateHz,
                  avgTickDurationMs: nextAvgTickDurationMs,
                  warnCount: nextWarnCount,
                  errorCount: nextErrorCount,
                }
          );
        }}
      />
    </div>
    </div>
  );
}


