import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Flame,
  Shield,
  Zap,
  Droplets,
  Beef,
  LogOut,
  Copy,
  Check,
  Swords,
  Crown,
  X,
  Smartphone,
  Compass,
  Dna,
  Bone,
  Sparkles,
  Activity,
  Anchor,
  Scissors,
  RefreshCw,
  Lock,
  Eye,
  Volume2,
  Wind,
  Trophy,
  Maximize2,
  Minimize2,
  ChevronLeft,
  ChevronRight,
  Bug,
  CheckCircle2,
  XCircle,
  Plus,
  Send,
  ClipboardList,
  Download,
  SlidersHorizontal,
} from 'lucide-react';
import { SponsorLeaderboardModal } from './SponsorLeaderboardModal';
import { GameSettingsModal } from './GameSettingsModal';
import { gameSettingsStore } from '../lib/graphicsSettings';
import { SafariFullscreenBanner } from './SafariFullscreenBanner';
import {
  CharacterSelect3DPreview,
  CharacterGrid3DThumbnail,
  SPECIES_ADULT_HEIGHT_METERS,
} from './CharacterSelect3DPreview';
import { DreamcatcherInspectorModal } from './DreamcatcherInspectorModal';
import {
  syncSafariViewportVariables,
  toggleSafariFullscreen,
  detectSafariEnvironment,
} from '../lib/safariFullscreen';
import { GameState, getServerNow } from '../lib/ecosystem';
import { PhysicsEngine } from '../lib/physics';
import { recordClientPredictionStep } from '../lib/liveEventProcessor';
import { GRID_SIZE } from '../constants';
import { Dino } from '../types';
import {
  applyActionToSimulation,
  detectSponsorTargetContext,
  SponsorTargetContext,
  rpcConnectController,
  rpcPossessPawn,
  rpcSendServerMove,
  rpcSendServerAction,
  rpcReleasePawn,
  getPublicJoinLink,
  getQrCodeImageUrl,
  fetchTikTokAuthSession,
  logoutTikTokSession,
  TikTokAuthSessionInfo,
  buildDeterministicActionKey,
  QaReportItem,
  fetchQaReports,
  submitQaReportVote,
  submitNewQaBug,
  fetchServerDiagnostics,
  getLiveControllerNetworkStats,
  getLiveControllerLowDataMode,
  setLiveControllerLowDataMode,
} from '../lib/viewerSync';
import {
  getEvolvedSubspeciesOptions,
  selectEvolvedSubspecies,
  getAncientSkillsForDino,
  unlockAncientSkill,
  getActiveSkillNestObjectives,
} from '../lib/spiritEvolution';
import { sysLogger } from '../lib/logger';
import {
  SponsorProfile,
  SavedSponsorDino,
  getActiveSponsorHandle,
  setActiveSponsorHandle,
  recordSponsorDailyStreakSync,
  cacheAuthoritativeSponsorProfile,
  saveSurvivorDinosOnLogout,
  extractSponsorDinoAtNest,
  upgradeSavedDinoMutation,
  deploySavedDinoToSession,
  hatchOrSpawnSponsorDino,
  resolveHomeNestForSpecies,
  recordSponsorSessionDeath,
  formatDisplayHandle,
  getSpeciesNestAndEggAvailability,
  saveAndMergeSponsorProfileLocal,
  getLocalSponsorProfile,
} from '../lib/sponsorSystem';
import { cleanDinoName } from '../lib/dinoNames';
import { getGddArchetype } from '../lib/paleoData';
import { DreamcatcherDNA } from './DreamcatcherDNA';
import {
  ALL_32_DREAMCATCHER_LOCI,
  DREAMCATCHER_RINGS,
  DreamcatcherDNASystem,
} from '../lib/dreamcatcherDNA';
import {
  getSteeringZonesForSpeed,
  getMaxAllowedTileSpeed,
  computeSmoothSteeringSpeedRatio,
} from '../lib/physics';

interface SponsorLiveControllerProps {
  isOpen: boolean;
  onClose: () => void;
  gameState: React.MutableRefObject<GameState>;
  simId: string;
  onAddLog: (text: string, type?: any, meta?: any) => void;
  onPlaySound?: (sound: string, x?: number, y?: number) => void;
  isDedicatedClient?: boolean;
  onApplyServerSnapshot?: (payload: any, data?: any) => void;
  onResetSession?: () => void;
  serverOnline?: boolean;
  serverSleeping?: boolean;
  worldLoadState?: {
    loading: boolean;
    stage: string;
    progressPct: number;
    bytesLoaded: number;
    totalBytes: number;
    speedKbps: number;
    etaSeconds: number | null;
    elapsedSec: number;
    error: string | null;
  };
  onRetryWorldLoad?: () => void;
}

interface ActionButtonConfig {
  id: string;
  label: string;
  tapTitle: string;
  holdTitle: string;
  tapActionId: string;
  holdActionId: string;
  tapCooldownMs: number;
  holdCooldownMs: number;
  colorClass: string;
  borderClass: string;
  icon: React.ReactNode;
  minStaminaTap?: number;
  minStaminaHold?: number;
  disabledReason?: string | null;
}

const GRAPPLE_MORPH_BUTTONS: ActionButtonConfig[] = [
  {
    id: 'grapple_shake',
    label: 'SHAKE',
    tapTitle: 'Tap: Neck Shear',
    holdTitle: 'Hold: Thrash',
    tapActionId: 'grapple_shake',
    holdActionId: 'grapple_shake',
    tapCooldownMs: 750,
    holdCooldownMs: 900,
    colorClass: 'bg-amber-600/80 hover:bg-amber-500/85 text-white',
    borderClass: 'border-amber-300/80 shadow-amber-500/30 animate-pulse',
    icon: <RefreshCw size={15} />,
    minStaminaTap: 14,
    minStaminaHold: 14,
  },
  {
    id: 'grapple_rip',
    label: 'RIP FLESH',
    tapTitle: 'Tap: Tear Chunk',
    holdTitle: 'Hold: Rip (+DNA)',
    tapActionId: 'grapple_rip',
    holdActionId: 'grapple_rip',
    tapCooldownMs: 2200,
    holdCooldownMs: 2200,
    colorClass: 'bg-rose-600/80 hover:bg-rose-500/85 text-white',
    borderClass: 'border-rose-300/80 shadow-rose-600/30',
    icon: <Scissors size={15} />,
    minStaminaTap: 20,
    minStaminaHold: 20,
  },
  {
    id: 'posture_grapple',
    label: 'ANCHOR',
    tapTitle: 'Tap: Low CoG',
    holdTitle: 'Hold: Leverage',
    tapActionId: 'posture_light',
    holdActionId: 'posture_light',
    tapCooldownMs: 1000,
    holdCooldownMs: 1000,
    colorClass: 'bg-sky-600/80 hover:bg-sky-500/85 text-white',
    borderClass: 'border-sky-300/80 shadow-sky-500/30',
    icon: <Anchor size={15} />,
  },
  {
    id: 'grapple_release',
    label: 'RELEASE',
    tapTitle: 'Tap: Let Go',
    holdTitle: 'Hold: Let Go',
    tapActionId: 'grapple_release',
    holdActionId: 'grapple_release',
    tapCooldownMs: 500,
    holdCooldownMs: 500,
    colorClass: 'bg-slate-700/80 hover:bg-slate-600/85 text-slate-100',
    borderClass: 'border-slate-300/60',
    icon: <X size={15} />,
  },
];

const PLAYABLE_SPECIES_ROSTER = [
  { id: 'Trex', label: 'Tyrannosaurus rex', diet: 'Carnivore', badge: 'Bone-Crusher', comingSoon: false },
  { id: 'Spinosaurus', label: 'Spinosaurus', diet: 'Piscivore / Carnivore', badge: 'Semi-Aquatic', comingSoon: false },
  { id: 'Carnotaurus', label: 'Carnotaurus', diet: 'Carnivore', badge: 'Sprint Charger', comingSoon: false },
  { id: 'Oviraptor', label: 'Oviraptor', diet: 'Carnivore', badge: 'Nest Raider', comingSoon: false },
  { id: 'Triceratops', label: 'Triceratops', diet: 'Herbivore', badge: 'Frill Phalanx', comingSoon: false },
  { id: 'Stegosaurus', label: 'Stegosaurus', diet: 'Herbivore', badge: 'Thagomizer', comingSoon: false },
  { id: 'Ankylosaurus', label: 'Ankylosaurus', diet: 'Herbivore', badge: 'Tail Club', comingSoon: false },
  { id: 'Brachiosaurus', label: 'Brachiosaurus', diet: 'Herbivore', badge: 'Sauropod Pillar', comingSoon: true },
  { id: 'Pachycephalosaurus', label: 'Pachycephalosaurus', diet: 'Herbivore', badge: 'Cranial Dome', comingSoon: false },
  { id: 'Pterodactylus', label: 'Pterodactylus', diet: 'Piscivore', badge: 'Sky Fisher (Flight)', comingSoon: false },
  { id: 'Plesiosaurus', label: 'Plesiosaurus', diet: 'Piscivore', badge: 'Marine Pod (Aquatic)', comingSoon: false },
  { id: 'Allosaurus', label: 'Allosaurus', diet: 'Carnivore', badge: 'Hatchet Grappler', comingSoon: true },
  { id: 'Ceratosaurus', label: 'Ceratosaurus', diet: 'Carnivore', badge: 'Kinetic Ram', comingSoon: true },
  { id: 'Deinonychus', label: 'Deinonychus', diet: 'Carnivore', badge: 'Raptor Pounce', comingSoon: true },
];

const HOLD_THRESHOLD_MS = 240;
const EXTRACTION_DURATION_SEC = 20 * 60; // 20 minutes target extraction session

export const SponsorLiveController: React.FC<SponsorLiveControllerProps> = React.memo(({
  isOpen,
  onClose,
  gameState,
  simId,
  onAddLog,
  onPlaySound,
  isDedicatedClient = false,
  onApplyServerSnapshot,
  onResetSession,
  serverOnline,
  serverSleeping,
  worldLoadState,
  onRetryWorldLoad,
}) => {
  const [handleInput, setHandleInput] = useState<string>(() =>
    getActiveSponsorHandle().replace(/^@/, '')
  );
  const [sponsorProfile, setSponsorProfile] = useState<SponsorProfile | null>(null);
  const [rpcSlot, setRpcSlot] = useState<number | null>(null);
  const [maxControllers, setMaxControllers] = useState<number>(20);
  const rpcSeqRef = useRef<number>(1);
  const [showVaultModal, setShowVaultModal] = useState<boolean>(true);
  const [showLiveDnaDrawer, setShowLiveDnaDrawer] = useState<boolean>(false);
  const [showSpiritEvolutionPopup, setShowSpiritEvolutionPopup] = useState<boolean>(false);
  const dismissedSpiritPopupKeyRef = useRef<string>('');
  const [selectedSubspecies, setSelectedSubspecies] = useState<string>('Trex');
  const [selectedSavedDinoId, setSelectedSavedDinoId] = useState<string | null>(null);
  const [showAllSpecies, setShowAllSpecies] = useState<boolean>(true);
  const [isCharacterGridOpen, setIsCharacterGridOpen] = useState<boolean>(true);
  const [hasPickedGridCharacter, setHasPickedGridCharacter] = useState<boolean>(false);
  const userChoseNewEggRef = useRef<boolean>(false);
  const [lobbyTick, setLobbyTick] = useState<number>(0);
  const [isSpawningPawn, setIsSpawningPawn] = useState<boolean>(false);
  const [isExtractingPawn, setIsExtractingPawn] = useState<boolean>(false);
  const isExtractingPawnRef = useRef<boolean>(false);
  const [pendingActionHandshake, setPendingActionHandshake] = useState<string | null>(null);
  const pendingActionHandshakeRef = useRef<string | null>(null);
  const [showDnaPanel, setShowDnaPanel] = useState<boolean>(false);
  const [showFullDnaModal, setShowFullDnaModal] = useState<boolean>(false);
  const [showHowToPlay, setShowHowToPlay] = useState<boolean>(false);
  const [controlledDinoId, setControlledDinoId] = useState<string>('');
  const [dinoSnapshot, setDinoSnapshot] = useState<Dino | null>(null);
  const smoothedVisualGreenRatioRef = useRef<number>(0);
  const [targetContext, setTargetContext] = useState<SponsorTargetContext>(() => ({
    interactMode: 'interact',
    interactLabel: 'INTERACT',
    interactSubLabel: 'Move Within 1 Tile',
    attackButtonTitle: 'BITE ATTACK',
    attackTapLabel: 'Tap: Head Bite [Head]',
    attackHoldLabel: 'Hold: Heavy Jaw Grab [Head]',
    attackBoneName: 'Head',
    attackBoneType: 'head',
    nearWater: false,
    nearFood: false,
    nearEnemy: false,
    isAtHomeNest: false,
  }));
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [sessionDeathBanner, setSessionDeathBanner] = useState<string | null>(null);
  const [isPortrait, setIsPortrait] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [showSafariFsBanner, setShowSafariFsBanner] = useState<boolean>(false);
  const [safariEnv, setSafariEnv] = useState(() => detectSafariEnvironment());
  const [viewportSize, setViewportSize] = useState<{
    width: number;
    height: number;
    offsetTop: number;
    offsetLeft: number;
  }>(() => ({
    width: typeof window !== 'undefined' ? window.visualViewport?.width || window.innerWidth : 1024,
    height: typeof window !== 'undefined' ? window.visualViewport?.height || window.innerHeight : 768,
    offsetTop: 0,
    offsetLeft: 0,
  }));
  const [showLeaderboardModal, setShowLeaderboardModal] = useState<boolean>(false);
  const [authSessionInfo, setAuthSessionInfo] = useState<TikTokAuthSessionInfo | null>(null);
  const [isConnectingTikTokOAuth, setIsConnectingTikTokOAuth] = useState<boolean>(false);
  const [showQrSharePanel, setShowQrSharePanel] = useState<boolean>(false);
  const [lowDataMode, setLowDataModeState] = useState<boolean>(() =>
    getLiveControllerLowDataMode()
  );
  const [hasAcceptedDataConsent, setHasAcceptedDataConsent] = useState<boolean>(() => {
    try {
      return typeof localStorage !== 'undefined'
        ? localStorage.getItem('crater_controller_data_consent_v1') === 'accepted'
        : false;
    } catch {
      return false;
    }
  });
  const [consentCheckboxChecked, setConsentCheckboxChecked] = useState<boolean>(true);
  const [showDataConsentModal, setShowDataConsentModal] = useState<boolean>(() => {
    try {
      return typeof localStorage !== 'undefined'
        ? localStorage.getItem('crater_controller_data_consent_v1') !== 'accepted'
        : true;
    } catch {
      return true;
    }
  });

  const handleToggleLowDataMode = useCallback((nextVal?: boolean) => {
    setLowDataModeState((prev) => {
      const target = typeof nextVal === 'boolean' ? nextVal : !prev;
      setLiveControllerLowDataMode(target);
      return target;
    });
  }, []);

  const handleAcceptDataConsent = useCallback(() => {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('crater_controller_data_consent_v1', 'accepted');
      }
    } catch {
      // ignore storage errors
    }
    setHasAcceptedDataConsent(true);
    setShowDataConsentModal(false);
  }, []);

  // Full-Screen QA & Bug Report Panel state
  const [showReportModal, setShowReportModal] = useState<boolean>(false);
  const [qaReports, setQaReports] = useState<QaReportItem[]>([]);
  const [qaTab, setQaTab] = useState<'bugs' | 'mechanics' | 'logs'>('bugs');
  const [qaLoading, setQaLoading] = useState<boolean>(false);
  const [qaFeedbackDrafts, setQaFeedbackDrafts] = useState<Record<string, string>>({});
  const [showSubmitBugForm, setShowSubmitBugForm] = useState<boolean>(false);
  const [newBugTitle, setNewBugTitle] = useState<string>('');
  const [newBugExpected, setNewBugExpected] = useState<string>('');
  const [newBugActual, setNewBugActual] = useState<string>('');
  const [isSubmittingBug, setIsSubmittingBug] = useState<boolean>(false);
  const [serverDiagnostics, setServerDiagnostics] = useState<any | null>(null);
  const [copiedServerLogs, setCopiedServerLogs] = useState<boolean>(false);

  // Cooldown tracking (strictly monotonic local Date.now() ms so server clock skew never causes 100s+ cooldowns)
  const [cooldowns, setCooldowns] = useState<
    Record<string, { until: number; duration: number; lastType: 'tap' | 'hold' }>
  >({});
  const cooldownsRef = useRef(cooldowns);
  cooldownsRef.current = cooldowns;
  const [nowTick, setNowTick] = useState<number>(() => Date.now());

  // Hold charge tracking & Continuous Run Hold state
  const [holdingButtonId, setHoldingButtonId] = useState<string | null>(null);
  const holdingButtonRef = useRef<string | null>(null);
  const [holdProgress, setHoldProgress] = useState<number>(0);
  const [isHoldingRun, setIsHoldingRun] = useState<boolean>(false);
  const isRunningHoldRef = useRef<boolean>(false);
  const holdStartRef = useRef<number>(0);
  const holdRafRef = useRef<number | null>(null);
  const holdTriggeredRef = useRef<boolean>(false);
  const holdConsumedByImpactRef = useRef<boolean>(false);

  // Virtual Analog Joystick state
  const joystickBaseRef = useRef<HTMLDivElement | null>(null);
  const joystickKnobRef = useRef<HTMLDivElement | null>(null);
  const [joyPos, setJoyPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const joyActiveRef = useRef<boolean>(false);
  const joyVectorRef = useRef<{ vx: number; vy: number }>({ vx: 0, vy: 0 });
  const joyScreenInputRef = useRef<{ screenDx: number; screenDy: number }>({ screenDx: 0, screenDy: 0 });
  const joyRefYawRef = useRef<number | null>(null);
  const lastJoyUiUpdateMsRef = useRef<number>(0);
  const keysPressedRef = useRef<Set<string>>(new Set());
  const lastRemoteMoveSentRef = useRef<number>(0);
  const lastSentNonZeroMoveRef = useRef<boolean>(false);

  const setJoystickKnobTransform = useCallback((nx: number, ny: number) => {
    if (joystickKnobRef.current) {
      joystickKnobRef.current.style.transform = `translate3d(calc(-50% + ${nx.toFixed(1)}px), calc(-50% + ${ny.toFixed(1)}px), 0)`;
    }
  }, []);

  // Above-Joystick Rotation Lock (Strafe / Walk Backwards + Hold-and-Drag Heading Aim)
  const rotLockDragActiveRef = useRef<boolean>(false);
  const rotLockStartXRef = useRef<number>(0);
  const rotLockMovedRef = useRef<boolean>(false);
  const rotLockInitialHeadingRef = useRef<number>(0);
  const [rotLockDragDeltaDeg, setRotLockDragDeltaDeg] = useState<number>(0);
  const hadActiveSessionDinoRef = useRef<boolean>(false);
  const spawnGraceUntilRef = useRef<number>(0);
  const missingControlledSnapshotsRef = useRef<number>(0);
  const lastKnownDinoSnapshotRef = useRef<Dino | null>(null);
  const lastResyncRpcMsRef = useRef<number>(0);
  const isSpawningPawnRef = useRef<boolean>(false);
  const lastSeenResetIdRef = useRef<number>(Number((gameState.current as any)?.resetId || 0));
  const lastSeenServerOnlineRef = useRef<boolean | null>(null);
  const hasAutoConnectedRef = useRef<boolean>(false);
  const lastHudStateSyncMsRef = useRef<number>(0);
  const lastNowTickMsRef = useRef<number>(0);

  // Minimized-by-default Extract & Objectives states that auto-pop on new info and then minimize again
  const [isExtractMinimized, setIsExtractMinimized] = useState<boolean>(true);
  const [isObjectivesMinimized, setIsObjectivesMinimized] = useState<boolean>(true);
  const lastExtractInfoKeyRef = useRef<string>('');
  const lastObjectiveInfoKeyRef = useRef<string>('');
  const extractPopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const objectivePopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Stable refs for the 20ms control loop so state updates never tear down or restart the interval
  const controlledDinoIdRef = useRef(controlledDinoId);
  controlledDinoIdRef.current = controlledDinoId;
  const sponsorProfileRef = useRef(sponsorProfile);
  sponsorProfileRef.current = sponsorProfile;
  const showVaultModalRef = useRef(showVaultModal);
  showVaultModalRef.current = showVaultModal;
  const handleInputRef = useRef(handleInput);
  handleInputRef.current = handleInput;
  const dinoSnapshotRef = useRef(dinoSnapshot);
  dinoSnapshotRef.current = dinoSnapshot;
  const serverOnlinePropRef = useRef(serverOnline);
  serverOnlinePropRef.current = serverOnline;

  const onApplyServerSnapshotRef = useRef(onApplyServerSnapshot);
  onApplyServerSnapshotRef.current = onApplyServerSnapshot;
  const onAddLogRef = useRef(onAddLog);
  onAddLogRef.current = onAddLog;
  const onPlaySoundRef = useRef(onPlaySound);
  onPlaySoundRef.current = onPlaySound;

  const getEffectiveHandle = useCallback(() => {
    const raw =
      sponsorProfileRef.current?.displayHandle ||
      sponsorProfileRef.current?.handle ||
      handleInputRef.current?.trim() ||
      getActiveSponsorHandle() ||
      dinoSnapshotRef.current?.supporter ||
      '@Sponsor';
    return formatDisplayHandle(raw);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 2800);
  }, []);

  const refreshQaReports = useCallback(async () => {
    setQaLoading(true);
    try {
      const [items, diag] = await Promise.all([fetchQaReports(), fetchServerDiagnostics()]);
      if (items.length > 0) {
        setQaReports(items);
      }
      if (diag) {
        setServerDiagnostics(diag);
      }
    } finally {
      setQaLoading(false);
    }
  }, []);

  const handleCopyAllDiagnosticLogs = useCallback(async () => {
    const diag = (await fetchServerDiagnostics()) || serverDiagnostics;
    if (diag) setServerDiagnostics(diag);
    const clientLogs = sysLogger.getLogs().slice(0, 80);
    const reportPayload = {
      exportedAt: new Date().toISOString(),
      handle: getEffectiveHandle(),
      controlledDinoId: controlledDinoIdRef.current || dinoSnapshotRef.current?.id || null,
      dinoState: dinoSnapshotRef.current
        ? {
            id: dinoSnapshotRef.current.id,
            name: dinoSnapshotRef.current.name,
            subspecies: dinoSnapshotRef.current.subspecies,
            tier: dinoSnapshotRef.current.tier,
            age: Math.round(dinoSnapshotRef.current.age || 0),
            x: Number((dinoSnapshotRef.current.x || 0).toFixed(2)),
            y: Number((dinoSnapshotRef.current.y || 0).toFixed(2)),
            health: Math.round(dinoSnapshotRef.current.health || 0),
            isRotationLocked: Boolean(dinoSnapshotRef.current.isRotationLocked),
            state: dinoSnapshotRef.current.state,
          }
        : null,
      serverDiagnostics: diag,
      clientLogs,
    };
    const text = JSON.stringify(reportPayload, null, 2);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedServerLogs(true);
    setTimeout(() => setCopiedServerLogs(false), 2600);
    showToast('Copied full Server + Client Diagnostic Logs to clipboard!');
  }, [getEffectiveHandle, serverDiagnostics, showToast]);

  useEffect(() => {
    if (isOpen) {
      refreshQaReports();
    }
  }, [isOpen, refreshQaReports]);

  const handleVoteQaItem = useCallback(
    async (itemId: string, vote: 'pass' | 'fail') => {
      const handle = getEffectiveHandle();
      const comment = (qaFeedbackDrafts[itemId] || '').trim();
      const updated = await submitQaReportVote(itemId, handle, vote, comment);
      if (updated) {
        setQaReports(updated);
        showToast(
          vote === 'pass'
            ? 'Marked as Working (✓) — Thank you!'
            : 'Marked as Needs Fix (✗) — Feedback saved for AI review!'
        );
      }
    },
    [getEffectiveHandle, qaFeedbackDrafts, showToast]
  );

  const handleSubmitNewBug = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!newBugTitle.trim() || isSubmittingBug) return;
      setIsSubmittingBug(true);
      try {
        const handle = getEffectiveHandle();
        const updated = await submitNewQaBug(
          handle,
          newBugTitle.trim(),
          newBugExpected.trim(),
          newBugActual.trim()
        );
        if (updated) {
          setQaReports(updated);
          setNewBugTitle('');
          setNewBugExpected('');
          setNewBugActual('');
          setShowSubmitBugForm(false);
          setQaTab('bugs');
          showToast('Bug submitted! Added to On Going Bugs for AI review.');
        }
      } finally {
        setIsSubmittingBug(false);
      }
    },
    [getEffectiveHandle, isSubmittingBug, newBugActual, newBugExpected, newBugTitle, showToast]
  );

  // Accurate screen size & orientation detection across iOS Safari (visualViewport) and Android/Desktop
  useEffect(() => {
    const updateScreenMetrics = () => {
      const metrics = syncSafariViewportVariables();
      setViewportSize((prev) =>
        prev.width === metrics.width &&
        prev.height === metrics.height &&
        prev.offsetTop === metrics.offsetTop &&
        prev.offsetLeft === metrics.offsetLeft
          ? prev
          : {
              width: metrics.width,
              height: metrics.height,
              offsetTop: metrics.offsetTop,
              offsetLeft: metrics.offsetLeft,
            }
      );
      setIsPortrait((prev) => (prev === metrics.isPortrait ? prev : metrics.isPortrait));
      setIsFullscreen((prev) => (prev === metrics.isFullscreen ? prev : metrics.isFullscreen));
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

    updateScreenMetrics();
    const DelayedCheck = () => setTimeout(updateScreenMetrics, 120);

    window.addEventListener('resize', updateScreenMetrics);
    window.addEventListener('orientationchange', DelayedCheck);
    document.addEventListener('fullscreenchange', updateScreenMetrics);
    document.addEventListener('webkitfullscreenchange', updateScreenMetrics as any);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', updateScreenMetrics);
      window.visualViewport.addEventListener('scroll', updateScreenMetrics);
    }
    if (window.screen?.orientation) {
      window.screen.orientation.addEventListener?.('change', DelayedCheck);
    }

    return () => {
      window.removeEventListener('resize', updateScreenMetrics);
      window.removeEventListener('orientationchange', DelayedCheck);
      document.removeEventListener('fullscreenchange', updateScreenMetrics);
      document.removeEventListener('webkitfullscreenchange', updateScreenMetrics as any);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', updateScreenMetrics);
        window.visualViewport.removeEventListener('scroll', updateScreenMetrics);
      }
      if (window.screen?.orientation) {
        window.screen.orientation.removeEventListener?.('change', DelayedCheck);
      }
    };
  }, []);

  const toggleControllerFullscreen = useCallback(async () => {
    const res = await toggleSafariFullscreen(document.documentElement, true);
    const metrics = syncSafariViewportVariables();
    setViewportSize({
      width: metrics.width,
      height: metrics.height,
      offsetTop: metrics.offsetTop,
      offsetLeft: metrics.offsetLeft,
    });
    setIsFullscreen(res.isFullscreen);
    if (!res.isFullscreen) {
      setShowSafariFsBanner(false);
      showToast('Exited Fullscreen Mode');
      return;
    }
    if (res.safariTitleBarVisible && !res.isNativeFullscreen) {
      setShowSafariFsBanner(true);
    } else {
      setShowSafariFsBanner(false);
      showToast('Fullscreen Mode Active');
    }
  }, [showToast]);

  // 3D Free-Look Head Turn, AAA Engine Settings Modal & Variable 30/60 FPS State
  const [showEngineSettings, setShowEngineSettings] = useState(false);
  const [targetFps, setTargetFps] = useState<30 | 60>(() => {
    const storeFps = gameSettingsStore.get().targetFps;
    if (storeFps === 30 || storeFps === 60) return storeFps;
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('crater_target_fps') : null;
    return saved === '30' ? 30 : 60;
  });
  const lookDragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    initialYawOffset: number;
    initialPitch: number;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    initialYawOffset: 0,
    initialPitch: 0.42,
  });

  useEffect(() => {
    const unsub = gameSettingsStore.subscribe((s) => {
      setTargetFps(s.targetFps);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (gameState.current) {
      (gameState.current as any).targetFps = targetFps;
    }
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('crater_target_fps', String(targetFps));
    }
  }, [targetFps, gameState]);

  const handleToggleTargetFps = () => {
    setTargetFps((prev) => {
      const next = prev === 60 ? 30 : 60;
      gameSettingsStore.update({ targetFps: next });
      if (gameState.current) {
        (gameState.current as any).targetFps = next;
      }
      showToast(`3D Render Rate set to ${next} FPS`);
      return next;
    });
  };

  const handleLookSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (showVaultModalRef.current) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const st = gameState.current as any;
    const curYaw = Number(st?.cameraLookYawOffset) || 0;
    const curPitch = typeof st?.cameraLookPitch === 'number' ? st.cameraLookPitch : 0.42;
    lookDragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      initialYawOffset: curYaw,
      initialPitch: curPitch,
    };
    if (st) {
      st.isDraggingLook = true;
    }
  };

  const handleLookSurfacePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!lookDragRef.current.active || lookDragRef.current.pointerId !== e.pointerId) return;
    const st = gameState.current as any;
    if (!st) return;
    const dx = e.clientX - lookDragRef.current.startX;
    const dy = e.clientY - lookDragRef.current.startY;
    const lookCfg = gameSettingsStore.get();
    const sens = Math.max(0.3, Math.min(2.5, lookCfg.mouseSensitivity || 1.0));
    const yDir = lookCfg.invertY ? -1 : 1;
    // Horizontal drag turns dinosaur head and orbits camera +/- 180 deg behind you
    let nextYaw = lookDragRef.current.initialYawOffset + dx * 0.0085 * sens;
    while (nextYaw > Math.PI) nextYaw -= Math.PI * 2;
    while (nextYaw < -Math.PI) nextYaw += Math.PI * 2;
    const nextPitch = Math.max(0.14, Math.min(1.15, lookDragRef.current.initialPitch + dy * 0.0055 * sens * yDir));
    st.cameraLookYawOffset = nextYaw;
    st.cameraLookPitch = nextPitch;
    st.isDraggingLook = true;
    const targetId = dinoSnapshotRef.current?.id || controlledDinoIdRef.current;
    const liveDino = st?.dinos?.find((d: Dino) => d.id === targetId && d.health > 0 && !d.dead);
    const baseHeading =
      typeof st.cameraBaseYaw === 'number'
        ? st.cameraBaseYaw
        : liveDino?.heading ?? dinoSnapshotRef.current?.heading ?? 0;
    const pannedWorldYaw = Math.atan2(Math.sin(baseHeading + nextYaw), Math.cos(baseHeading + nextYaw));
    st.cameraWorldYaw = pannedWorldYaw;
    if (liveDino) {
      liveDino.gazeHeading = pannedWorldYaw;
      const nowMs = Date.now();
      if (nowMs - lastRemoteMoveSentRef.current >= 120) {
        lastRemoteMoveSentRef.current = nowMs;
        const viewerName = getEffectiveHandle();
        const seq = rpcSeqRef.current++;
        rpcSendServerMove(
          simId,
          viewerName,
          liveDino.id,
          liveDino.playerInputVx || 0,
          liveDino.playerInputVy || 0,
          Boolean(liveDino.isPlayerRunning),
          seq,
          {
            isRotationLocked: Boolean(liveDino.isRotationLocked),
            lockedHeadingRad: liveDino.lockedHeadingRad,
            clientX: liveDino.x,
            clientY: liveDino.y,
            heading: liveDino.heading,
            gazeHeading: pannedWorldYaw,
          }
        );
      }
    }
  };

  const handleLookSurfacePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookDragRef.current.pointerId !== e.pointerId && lookDragRef.current.active) return;
    lookDragRef.current.active = false;
    lookDragRef.current.pointerId = -1;
    const st = gameState.current as any;
    if (st) {
      st.isDraggingLook = false;
    }
  };

  // Tick lobby gestation UI every 250ms while Character Select is open AND pause background map rendering so the player never lags
  useEffect(() => {
    if (gameState.current) {
      (gameState.current as any).pauseBackgroundMapRender = Boolean(isOpen && showVaultModal);
    }
    if (!isOpen || !showVaultModal) return;
    const timer = setInterval(() => {
      setLobbyTick((t) => (t + 1) % 1000000);
    }, 250);
    return () => {
      clearInterval(timer);
      if (gameState.current) {
        (gameState.current as any).pauseBackgroundMapRender = false;
      }
    };
  }, [isOpen, showVaultModal, gameState]);

  // Automatically select the previous DNA save matching the currently selected species
  useEffect(() => {
    const savedList = sponsorProfile?.savedDinos || [];
    const sameSpeciesSaves = savedList.filter(
      (sd) => sd && Boolean(sd.id) && sd.subspecies === selectedSubspecies
    );
    if (sameSpeciesSaves.length > 0) {
      if (userChoseNewEggRef.current) return;
      const defaultSaveId = sameSpeciesSaves[0].id;
      setSelectedSavedDinoId((prev) => {
        if (prev && sameSpeciesSaves.some((sd) => sd.id === prev)) {
          return prev;
        }
        return defaultSaveId || null;
      });
    } else {
      setSelectedSavedDinoId((prev) => (prev !== null ? null : prev));
    }
  }, [sponsorProfile, selectedSubspecies]);

  // When on the Character Select screen (after death or after previously selecting a character),
  // if the previously selected character doesn't have an active nest (or is coming soon),
  // reset the menu state so it shows like no character was selected yet!
  useEffect(() => {
    if (!isOpen || !showVaultModal) return;
    const spInfo = PLAYABLE_SPECIES_ROSTER.find((sp) => sp.id === selectedSubspecies);
    const curAvail = getSpeciesNestAndEggAvailability(gameState.current, selectedSubspecies);
    if (!curAvail.hasNest || curAvail.comingSoon || spInfo?.comingSoon) {
      if (hasPickedGridCharacter) {
        setHasPickedGridCharacter(false);
      }
      if (!isCharacterGridOpen) {
        setIsCharacterGridOpen(true);
      }
    }
  }, [
    isOpen,
    showVaultModal,
    selectedSubspecies,
    hasPickedGridCharacter,
    isCharacterGridOpen,
    lobbyTick,
    gameState,
  ]);

  // Ensure selectedSubspecies defaults to an active nest with an available egg when ALL toggle is OFF and no saved DNA is overriding
  useEffect(() => {
    if (!isOpen || !showVaultModal || showAllSpecies || selectedSavedDinoId) return;
    const curAvail = getSpeciesNestAndEggAvailability(gameState.current, selectedSubspecies);
    if (!curAvail.canSelect) {
      const readySp = PLAYABLE_SPECIES_ROSTER.find(
        (sp) => !sp.comingSoon && getSpeciesNestAndEggAvailability(gameState.current, sp.id).canSelect
      );
      if (readySp && readySp.id !== selectedSubspecies) {
        setSelectedSubspecies(readySp.id);
      } else if (!curAvail.hasNest) {
        const nestSp = PLAYABLE_SPECIES_ROSTER.find(
          (sp) => !sp.comingSoon && getSpeciesNestAndEggAvailability(gameState.current, sp.id).hasNest
        );
        if (nestSp && nestSp.id !== selectedSubspecies) {
          setSelectedSubspecies(nestSp.id);
        }
      }
    }
  }, [isOpen, showVaultModal, showAllSpecies, selectedSavedDinoId, selectedSubspecies, lobbyTick, gameState]);

  const completeTikTokAccountConnect = useCallback(
    async (rawHandle: string, displayName?: string, avatarUrl?: string, silent = false) => {
      if (!rawHandle || !rawHandle.trim()) return;
      const exactDisplay = formatDisplayHandle(rawHandle);
      setHandleInput(exactDisplay.replace(/^@/, ''));
      setActiveSponsorHandle(exactDisplay);
      setSessionDeathBanner(null);

      // Immediately restore/create local profile so automatic login succeeds even if the server RPC is still warming up
      const localFallback = recordSponsorDailyStreakSync(
        exactDisplay,
        displayName || exactDisplay,
        avatarUrl
      );
      let resolvedProfile: SponsorProfile = localFallback.profile;
      let streakIncreased = Boolean(localFallback.streakIncreased);

      setSponsorProfile({ ...resolvedProfile });
      if (resolvedProfile.savedDinos?.length > 0 && !userChoseNewEggRef.current) {
        setSelectedSavedDinoId(resolvedProfile.savedDinos[0].id);
        if (!hasPickedGridCharacter) {
          setSelectedSubspecies(resolvedProfile.savedDinos[0].subspecies);
        }
      }

      const rpcRes = await rpcConnectController(
        simId,
        exactDisplay,
        displayName || exactDisplay,
        avatarUrl
      );

      if (!rpcRes.ok && rpcRes.error) {
        if (!silent) showToast(rpcRes.error);
        return;
      }

      if (rpcRes.profile) {
        resolvedProfile = saveAndMergeSponsorProfileLocal(rpcRes.profile);
        streakIncreased = Boolean(rpcRes.streakIncreased) || streakIncreased;
        setSponsorProfile({ ...resolvedProfile });
        if (resolvedProfile.savedDinos?.length > 0 && !userChoseNewEggRef.current) {
          setSelectedSavedDinoId(resolvedProfile.savedDinos[0].id);
          if (!hasPickedGridCharacter) {
            setSelectedSubspecies(resolvedProfile.savedDinos[0].subspecies);
          }
        }
      }

      if (rpcRes.controller) {
        setRpcSlot(rpcRes.controller.slotIndex);
        setMaxControllers(rpcRes.controller.maxControllers || 20);
      }

      if (rpcRes.snapshot) {
        if (onApplyServerSnapshotRef.current) {
          onApplyServerSnapshotRef.current(rpcRes.snapshot, rpcRes);
        } else {
          const st = gameState.current;
          if (Array.isArray(rpcRes.snapshot.waterPools) && rpcRes.snapshot.waterPools.length > 0) {
            st.waterPools = rpcRes.snapshot.waterPools;
          }
          if (Array.isArray(rpcRes.snapshot.eggs)) st.eggs = rpcRes.snapshot.eggs;
          if (Array.isArray(rpcRes.snapshot.nests)) st.nests = rpcRes.snapshot.nests;
          if (Array.isArray(rpcRes.snapshot.dinos)) {
            const incomingById = new Map(rpcRes.snapshot.dinos.map((d: Dino) => [d.id, d]));
            const mergedDinos = [...rpcRes.snapshot.dinos];
            for (const prevDino of st.dinos || []) {
              if (prevDino && prevDino.id && !prevDino.dead && (prevDino.health ?? 1) > 0 && !incomingById.has(prevDino.id)) {
                mergedDinos.push(prevDino);
              }
            }
            st.dinos = mergedDinos;
          }
        }
      }

      // Check if this sponsor already has an active LIVE-CONTROLLED dinosaur on the authoritative server;
      // if so, automatically resume live control immediately! (Never hijack wild AI hatchlings!)
      const cleanKey = exactDisplay.toLowerCase().replace(/^@+/, '');
      const st = gameState.current;
      const resumedPawn =
        (rpcRes.activePawn && !rpcRes.activePawn.dead && rpcRes.activePawn.health > 0 && rpcRes.activePawn.isLiveControlled
          ? st.dinos.find((d) => d.id === rpcRes.activePawn?.id) || rpcRes.activePawn
          : null) ||
        (rpcRes.controller?.possessedDinoId
          ? st.dinos.find(
              (d) => d.id === rpcRes.controller?.possessedDinoId && !d.dead && d.health > 0 && d.isLiveControlled
            )
          : null) ||
        st.dinos.find(
          (d) =>
            !d.dead &&
            d.health > 0 &&
            d.isLiveControlled &&
            d.possessedByControllerId &&
            d.possessedByControllerId.toLowerCase().replace(/^@+/, '') === cleanKey
        );

      if (resumedPawn && resumedPawn.health > 0 && !resumedPawn.dead) {
        const alreadyControllingSame =
          (st as any).localPossessedDinoId === resumedPawn.id && hadActiveSessionDinoRef.current;

        resumedPawn.name = exactDisplay;
        resumedPawn.supporter = exactDisplay;
        resumedPawn.isLiveControlled = true;
        resumedPawn.possessedByControllerId = cleanKey;
        resumedPawn.playerControlledUntil = Date.now() + 65000;
        resumedPawn.lastControllerHeartbeatMs = Date.now();
        resumedPawn.target = null;
        resumedPawn.activeHuntTarget = undefined;
        resumedPawn.targetFood = undefined;

        if (!st.dinos.some((d) => d.id === resumedPawn.id)) {
          st.dinos.push(resumedPawn);
        }

        hadActiveSessionDinoRef.current = true;
        spawnGraceUntilRef.current = Date.now() + 4500;
        (st as any).localPossessedDinoId = resumedPawn.id;
        st.focusedId = resumedPawn.id;
        st.focusLocked = true;
        st.isManualCamera = false;
        if (!alreadyControllingSame) {
          st.cameraX = resumedPawn.x;
          st.cameraY = resumedPawn.y;
          setDinoSnapshot({ ...resumedPawn });
          setControlledDinoId(resumedPawn.id);
          setShowVaultModal(false);
          showToast(
            `Resumed live control of ${resumedPawn.name} (${resumedPawn.subspecies}) · Slot #${rpcRes.controller?.slotIndex || 1}`
          );
        }
        return;
      }

      if (!silent) {
        if (streakIncreased && resolvedProfile.currentStreak > 1) {
          showToast(
            `Connected ${exactDisplay} (Slot #${rpcRes.controller?.slotIndex || 1}) · 🔥 Streak Day ${resolvedProfile.currentStreak}`
          );
        } else {
          showToast(
            `Connected ${exactDisplay} (Slot #${rpcRes.controller?.slotIndex || 1}/${rpcRes.controller?.maxControllers || 20})`
          );
        }
      }
    },
    [simId, gameState, showToast]
  );

  const handleManualTikTokLogin = useCallback(
    async (preferredHandle?: string) => {
      const candidate = (preferredHandle ?? handleInputRef.current ?? getActiveSponsorHandle())
        .trim()
        .replace(/^@+/, '');
      if (!candidate) {
        showToast('Enter your TikTok @username in the TikTok link box above!');
        return;
      }
      setIsConnectingTikTokOAuth(true);
      try {
        await completeTikTokAccountConnect(candidate, `@${candidate}`, undefined, false);
      } finally {
        setIsConnectingTikTokOAuth(false);
      }
    },
    [completeTikTokAccountConnect, showToast]
  );

  // Auto-login ONLY ONCE per open session using URL handle, active session, or saved manual TikTok handle
  useEffect(() => {
    if (!isOpen) {
      hasAutoConnectedRef.current = false;
      return;
    }
    if (hasAutoConnectedRef.current) return;
    hasAutoConnectedRef.current = true;

    let urlTtToken = '';
    let urlTtHandle = '';
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      urlTtHandle = (params.get('tt_handle') || params.get('tiktok') || '').trim();
      urlTtToken = params.get('tt_token') || '';
      if (urlTtToken) {
        try {
          localStorage.setItem('crater_tiktok_session_token', urlTtToken);
        } catch {
          // ignore
        }
      }
      if (urlTtHandle || urlTtToken) {
        params.delete('tt_handle');
        params.delete('tiktok');
        params.delete('tt_token');
        const nextQs = params.toString();
        const nextUrl = `${window.location.pathname}${nextQs ? `?${nextQs}` : ''}`;
        window.history.replaceState({}, '', nextUrl);
      }
    }

    const savedManualHandle = (
      urlTtHandle ||
      handleInputRef.current ||
      getActiveSponsorHandle() ||
      ''
    )
      .trim()
      .replace(/^@+/, '');

    // Immediately auto-login from saved handle if present so returning players never get stuck on the login screen
    if (savedManualHandle) {
      const immediateLocal = getLocalSponsorProfile(savedManualHandle);
      setSponsorProfile({ ...immediateLocal });
      setHandleInput( (immediateLocal.displayHandle || savedManualHandle).replace(/^@/, '') );
      void completeTikTokAccountConnect(
        savedManualHandle,
        immediateLocal.displayHandle || `@${savedManualHandle}`,
        immediateLocal.avatarUrl,
        true
      );
    }

    fetchTikTokAuthSession(urlTtToken || undefined).then((session) => {
      setAuthSessionInfo(session);
      if (session.authenticated && session.verified && session.handle) {
        const cleanSessionHandle = session.handle.trim().replace(/^@+/, '').toLowerCase();
        if (!savedManualHandle || cleanSessionHandle !== savedManualHandle.toLowerCase()) {
          void completeTikTokAccountConnect(
            session.handle,
            session.displayName,
            session.avatarUrl,
            true
          );
        }
      } else if (!savedManualHandle) {
        setSponsorProfile(null);
        setShowVaultModal(true);
      }
    });
  }, [isOpen, completeTikTokAccountConnect]);

  // Zero movement when controller HUD is hidden (e.g. viewing Main Menu / Server Diagnostics) while keeping pawn possessed on server
  useEffect(() => {
    const st = gameState.current;
    if (isOpen) {
      if (st && controlledDinoId) {
        (st as any).localPossessedDinoId = controlledDinoId;
      }
      if (controlledDinoId && sponsorProfile) {
        const handle = sponsorProfile.displayHandle || sponsorProfile.handle;
        const liveDino = st?.dinos?.find((d) => d && d.id === controlledDinoId);
        rpcPossessPawn(simId, handle, controlledDinoId, liveDino);
      }
      return;
    }
    if (!st?.dinos) return;
    for (const d of st.dinos) {
      if (d.id === controlledDinoId) {
        d.playerInputVx = 0;
        d.playerInputVy = 0;
        d.isPlayerRunning = false;
      }
    }
    if (controlledDinoId && sponsorProfile) {
      const handle = sponsorProfile.displayHandle || sponsorProfile.handle;
      rpcSendServerMove(simId, handle, controlledDinoId, 0, 0, false, rpcSeqRef.current++);
    }
  }, [isOpen, controlledDinoId, sponsorProfile, simId, gameState, selectedSubspecies]);

  // Stable movement RPC loop + HUD state sync (uses refs so state updates never restart the interval or drop frames)
  useEffect(() => {
    if (!isOpen) return;

    const interval = setInterval(() => {
      const st = gameState.current;
      const localNowMs = Date.now();
      // Throttled ~7 Hz (140ms) React HUD state updates so 60 FPS transforms never trigger React component reconciliation
      const shouldSyncHudState = localNowMs - lastHudStateSyncMsRef.current >= 140;
      if (shouldSyncHudState) {
        lastHudStateSyncMsRef.current = localNowMs;
      }
      // Only tick cooldown timer at 10Hz when a button is actively on cooldown (otherwise every 500ms)
      const hasActiveCooldown = Object.values(cooldownsRef.current).some((cd: any) => cd && cd.until > localNowMs);
      const tickIntervalMs = hasActiveCooldown ? 95 : 500;
      if (localNowMs - lastNowTickMsRef.current >= tickIntervalMs) {
        lastNowTickMsRef.current = localNowMs;
        setNowTick(localNowMs);
      }

      const curControlledId = controlledDinoIdRef.current;
      const curProfile = sponsorProfileRef.current;
      const isVaultOpen = showVaultModalRef.current;
      const curHandleInput = handleInputRef.current;

      const currentServerOnline =
        serverOnlinePropRef.current !== undefined
          ? serverOnlinePropRef.current
          : Boolean((st as any)?.serverOnline);
      if (lastSeenServerOnlineRef.current === null) {
        lastSeenServerOnlineRef.current = currentServerOnline;
      } else if (currentServerOnline !== lastSeenServerOnlineRef.current) {
        lastSeenServerOnlineRef.current = currentServerOnline;
        if (!currentServerOnline) {
          joyVectorRef.current = { vx: 0, vy: 0 };
          setJoystickKnobTransform(0, 0);
          setJoyPos({ x: 0, y: 0 });
          isRunningHoldRef.current = false;
          setIsHoldingRun(false);
          showToast('⏸️ Server Stopped by Host — Simulation Paused');
        } else {
          showToast('🟢 Server Online — Live Simulation Active!');
        }
      }

      const currentResetId = Number((st as any)?.resetId || 0);
      if (currentResetId > 0) {
        if (lastSeenResetIdRef.current === 0) {
          lastSeenResetIdRef.current = currentResetId;
        } else if (currentResetId !== lastSeenResetIdRef.current) {
          lastSeenResetIdRef.current = currentResetId;
          hadActiveSessionDinoRef.current = false;
          spawnGraceUntilRef.current = 0;
          (st as any).localPossessedDinoId = '';
          setDinoSnapshot(null);
          setControlledDinoId('');
          controlledDinoIdRef.current = '';
          setSessionDeathBanner(null);
          joyVectorRef.current = { vx: 0, vy: 0 };
          setJoystickKnobTransform(0, 0);
          setJoyPos({ x: 0, y: 0 });
          isRunningHoldRef.current = false;
          setIsHoldingRun(false);
          setHasPickedGridCharacter(false);
          setIsCharacterGridOpen(true);
          setShowVaultModal(true);
          showVaultModalRef.current = true;
          showToast('🔄 Server Restarted — Select a character egg to spawn into the new world!');
          return;
        }
      }

      const cleanHandle = (curProfile?.handle || '').toLowerCase().replace(/^@+/, '');

      const myDinos = cleanHandle
        ? st.dinos.filter(
            (d) =>
              d.health > 0 &&
              !d.dead &&
              Boolean(
                d.possessedByControllerId &&
                  d.possessedByControllerId.toLowerCase().replace(/^@+/, '') === cleanHandle
              )
          )
        : [];

      // Check if the player's controlled dinosaur died during the active session!
      if (
        curControlledId &&
        hadActiveSessionDinoRef.current &&
        !isVaultOpen &&
        !isSpawningPawnRef.current &&
        localNowMs > spawnGraceUntilRef.current
      ) {
        const currentControlled = st.dinos.find((d) => d.id === curControlledId);
        const deceasedRecord = (st.deceasedDinos || []).find(
          (dec) => dec.id === curControlledId
        );
        const corpseRecord = (st.prey || []).find(
          (p) =>
            cleanHandle &&
            p.dinoName &&
            p.dinoName.toLowerCase().replace(/^@+/, '') === cleanHandle &&
            p.causeOfDeath
        );

        const isExplicitlyDead =
          Boolean(deceasedRecord) ||
          Boolean(
            currentControlled &&
              (currentControlled.health <= 0 ||
                currentControlled.dead ||
                currentControlled.state === 'dead')
          );

        if (!currentControlled && !isExplicitlyDead) {
          // Bridge only brief (< 0.5s / 8 ticks) snapshot gaps; if missing longer on the authoritative server, treat as dead!
          missingControlledSnapshotsRef.current += 1;
          const fallbackPawn = lastKnownDinoSnapshotRef.current;
          if (
            missingControlledSnapshotsRef.current <= 8 &&
            fallbackPawn &&
            fallbackPawn.id === curControlledId &&
            fallbackPawn.health > 0 &&
            !fallbackPawn.dead
          ) {
            fallbackPawn.isLiveControlled = true;
            if (cleanHandle) fallbackPawn.possessedByControllerId = cleanHandle;
            fallbackPawn.playerControlledUntil = localNowMs + 65000;
            if (!st.dinos.some((d) => d.id === fallbackPawn.id)) {
              st.dinos.push(fallbackPawn);
            }
            if (localNowMs - lastResyncRpcMsRef.current > 2500) {
              lastResyncRpcMsRef.current = localNowMs;
              const viewerName =
                curProfile?.displayHandle || curProfile?.handle || curHandleInput || '@Sponsor';
              // Pass undefined for incomingDino so a resync check never re-deploys a dead dinosaur on the server
              void rpcPossessPawn(simId, viewerName, fallbackPawn.id, undefined);
            }
          }
        } else {
          missingControlledSnapshotsRef.current = 0;
        }

        const confirmedDeadNow =
          isExplicitlyDead || (!currentControlled && missingControlledSnapshotsRef.current > 8);

        // Permadeath triggers when the dinosaur has 0 HP, a confirmed deceasedRecord, or was removed by server death processing
        if (confirmedDeadNow) {
          hadActiveSessionDinoRef.current = false;
          missingControlledSnapshotsRef.current = 0;
          const handleToRecord =
            curProfile?.displayHandle || curProfile?.handle || curHandleInput || '@Sponsor';
          const lastSnap =
            currentControlled || lastKnownDinoSnapshotRef.current || dinoSnapshotRef.current;

          let explicitReason =
            deceasedRecord?.causeOfDeath ||
            (currentControlled as any)?.causeOfDeath ||
            corpseRecord?.causeOfDeath?.replace(/^Died due to\s+/i, '') ||
            '';
          let killerLabel =
            deceasedRecord?.killedBy ||
            (currentControlled as any)?.killedBy ||
            lastSnap?.lastAttacker?.name ||
            '';

          if (!explicitReason) {
            const lastHp = Math.round(lastSnap?.health ?? 0);
            const lastMaxHp = Math.round(lastSnap?.maxHealth ?? 100);
            const lastHunger = Math.round(lastSnap?.hunger ?? 50);
            const lastThirst = Math.round(lastSnap?.thirst ?? 50);
            const lastBleed = lastSnap?.bleedStacks || 0;
            const vitalsDiag = `[Last Vitals — HP:${lastHp}/${lastMaxHp}, Hunger:${lastHunger}%, Thirst:${lastThirst}%, Bleed:${lastBleed}]`;

            if (lastSnap?.lastAttacker && localNowMs - lastSnap.lastAttacker.time < 30000) {
              explicitReason = `fatal combat wounds inflicted by ${lastSnap.lastAttacker.name} (${lastSnap.lastAttacker.subspecies || lastSnap.lastAttacker.species}) ${vitalsDiag}`;
              killerLabel = killerLabel || lastSnap.lastAttacker.name;
            } else if (lastBleed > 0) {
              explicitReason = `fatal hemorrhage from ${lastBleed} bleed stacks ${vitalsDiag}`;
              killerLabel = killerLabel || 'Bleed Hemorrhage';
            } else if (lastHunger <= 2 && lastThirst <= 2) {
              explicitReason = `severe starvation and dehydration ${vitalsDiag}`;
              killerLabel = killerLabel || 'Starvation & Dehydration';
            } else if (lastHunger <= 2) {
              explicitReason = `prolonged starvation (0% Hunger) ${vitalsDiag}`;
              killerLabel = killerLabel || 'Starvation';
            } else if (lastThirst <= 2) {
              explicitReason = `fatal dehydration (0% Thirst) ${vitalsDiag}`;
              killerLabel = killerLabel || 'Dehydration';
            } else if ((lastSnap?.age || 0) >= (lastSnap?.maxAge || 20000)) {
              explicitReason = `natural old age (${Math.round(lastSnap?.age || 0)}/${Math.round(lastSnap?.maxAge || 20000)}) ${vitalsDiag}`;
              killerLabel = killerLabel || 'Old Age';
            } else {
              explicitReason = `fatal ecosystem injuries ${vitalsDiag}`;
              killerLabel = killerLabel || 'Combat / Environment';
            }
          }

          (st as any).localPossessedDinoId = '';
          if (holdRafRef.current) {
            cancelAnimationFrame(holdRafRef.current);
            holdRafRef.current = null;
          }
          holdingButtonRef.current = null;
          setHoldingButtonId(null);
          setHoldProgress(0);
          isRunningHoldRef.current = false;
          setIsHoldingRun(false);
          const updatedProfile = recordSponsorSessionDeath(handleToRecord, curControlledId, st);
          setSponsorProfile({ ...updatedProfile });
          sponsorProfileRef.current = { ...updatedProfile };
          setDinoSnapshot(null);
          dinoSnapshotRef.current = null;
          lastKnownDinoSnapshotRef.current = null;
          setControlledDinoId('');
          controlledDinoIdRef.current = '';
          setSessionDeathBanner(
            `💀 SESSION DEATH (${killerLabel ? `Killed by ${killerLabel}` : 'Fatal Event'}): Your dinosaur perished due to ${explicitReason}. Unextracted session progress and extraction streak were lost. Hatch a new Egg at your Home Nest to begin a new run.`
          );
          const prevSelAvail = getSpeciesNestAndEggAvailability(st, selectedSubspecies);
          const prevSelInfo = PLAYABLE_SPECIES_ROSTER.find((sp) => sp.id === selectedSubspecies);
          if (!prevSelAvail.hasNest || prevSelAvail.comingSoon || prevSelInfo?.comingSoon) {
            setHasPickedGridCharacter(false);
            setIsCharacterGridOpen(true);
          } else {
            setIsCharacterGridOpen(true);
          }
          setShowVaultModal(true);
          showVaultModalRef.current = true;
          onAddLogRef.current(
            `💀 PERMADEATH: ${formatDisplayHandle(handleToRecord)} died due to ${explicitReason} — session progress lost!`,
            'alert'
          );
          return;
        }
      }

      // Strictly lock to curControlledId when set so we NEVER hijack an AI dinosaur!
      const activeDino = curControlledId
        ? st.dinos.find((d) => d.id === curControlledId && d.health > 0 && !d.dead) || null
        : myDinos[0] || null;

      if (activeDino) {
        hadActiveSessionDinoRef.current = true;
        missingControlledSnapshotsRef.current = 0;
        lastKnownDinoSnapshotRef.current = { ...activeDino };
        if (!curControlledId && activeDino.id !== curControlledId) {
          controlledDinoIdRef.current = activeDino.id;
          setControlledDinoId(activeDino.id);
        }
        // Enforce exact @TikTokUsername capitalization without species suffix
        if (curProfile?.displayHandle && activeDino.name !== curProfile.displayHandle) {
          activeDino.name = curProfile.displayHandle;
          activeDino.supporter = curProfile.displayHandle;
        }
        if (!activeDino.sessionSpawnTime || activeDino.sessionSpawnTime > localNowMs + 5000) {
          activeDino.sessionSpawnTime = localNowMs;
        }
        const elapsedSec = Math.max(0, (localNowMs - activeDino.sessionSpawnTime) / 1000);
        if (elapsedSec >= EXTRACTION_DURATION_SEC || (activeDino.nestCoopScore || 0) >= 100) {
          activeDino.extractionReady = true;
        }

        if (shouldSyncHudState) {
          setTargetContext(detectSponsorTargetContext(activeDino, st));
        }

        // While Live Control View is open (not in lobby modal) or actively spawning, keep isLiveControlled & playerControlledUntil active
        // so AI NEVER overrides the live player even when standing still!
        if (!isVaultOpen || isSpawningPawnRef.current) {
          activeDino.isLiveControlled = true;
          if (cleanHandle) activeDino.possessedByControllerId = cleanHandle;
          activeDino.playerControlledUntil = localNowMs + 65000;
          activeDino.lastControllerHeartbeatMs = localNowMs;
          activeDino.target = null;
          activeDino.activeHuntTarget = undefined;
          activeDino.targetFood = undefined;
          (st as any).localPossessedDinoId = activeDino.id;
          st.focusedId = activeDino.id;
          st.focusLocked = true;
          st.isManualCamera = false;
          if (st.cameraX === undefined || st.cameraY === undefined) {
            st.cameraX = activeDino.x;
            st.cameraY = activeDino.y;
          }
        } else {
          // While in lobby modal, allow AI to idle/guard until player enters live view
          (st as any).localPossessedDinoId = '';
          activeDino.isLiveControlled = false;
          activeDino.playerControlledUntil = 0;
        }

        // If Heavy Attack impacted a target and locked a Grab, immediately transition button out of holding state into Grab Mechanics!
        if (activeDino.grabTargetId && holdRafRef.current) {
          cancelAnimationFrame(holdRafRef.current);
          holdRafRef.current = null;
          holdConsumedByImpactRef.current = true;
          holdingButtonRef.current = null;
          setHoldingButtonId(null);
          setHoldProgress(0);
        }

        if (shouldSyncHudState) {
          dinoSnapshotRef.current = { ...activeDino };
          setDinoSnapshot({ ...activeDino });
        }

        if (!joyActiveRef.current) {
          joyVectorRef.current = { vx: 0, vy: 0 };
        }
        let vx = joyActiveRef.current ? joyVectorRef.current.vx : 0;
        let vy = joyActiveRef.current ? joyVectorRef.current.vy : 0;

        // Continuously update directional attackAimAngle: Head attacks forward, Tail attacks backward + sideways by joystick
        const isTailStrikerNow =
          activeDino.subspecies === 'Stegosaurus' || activeDino.subspecies === 'Ankylosaurus';
        const curBaseHeading =
          typeof activeDino.heading === 'number'
            ? activeDino.heading
            : activeDino.facing === -1
              ? Math.PI
              : 0;
        if (isTailStrikerNow) {
          const joyDx = joyActiveRef.current ? joyScreenInputRef.current.screenDx : 0;
          activeDino.attackAimAngle = curBaseHeading + Math.PI + joyDx * (Math.PI * 0.58);
        } else {
          activeDino.attackAimAngle = curBaseHeading;
        }

        if (shouldSyncHudState) {
          sysLogger.updateClientContext({
            handle: getEffectiveHandle(),
            controlledDinoId: activeDino.id,
            subspecies: activeDino.subspecies,
            tier: activeDino.tier,
            clientX: Number(activeDino.x.toFixed(2)),
            clientY: Number(activeDino.y.toFixed(2)),
            serverTargetX: Number(((activeDino as any).serverTargetX ?? activeDino.x).toFixed(2)),
            serverTargetY: Number(((activeDino as any).serverTargetY ?? activeDino.y).toFixed(2)),
            joyActive: joyActiveRef.current,
            joyVx: Number(vx.toFixed(3)),
            joyVy: Number(vy.toFixed(3)),
            keysActiveCount: keysPressedRef.current.size,
            rpcSeq: rpcSeqRef.current,
          });
        }

        if (joyActiveRef.current) {
          const { screenDx, screenDy } = joyScreenInputRef.current;
          activeDino.isRotationLocked = false;
          // Use the dinosaur's current heading as the joystick reference so the fixed Green (forward) and Yellow (turn-only) joystick zones always match the visual joystick ring
          const refYaw =
            typeof activeDino.heading === 'number' && Number.isFinite(activeDino.heading)
              ? activeDino.heading
              : typeof (st as any).cameraBaseYaw === 'number'
                ? (st as any).cameraBaseYaw
                : 0;
          joyRefYawRef.current = refYaw;
          // Small backward movement section at bottom of joystick (pulling down within ±33° of straight down)
          const isInBackwardSector =
            screenDy > 0.24 &&
            Math.abs(Math.atan2(screenDx, screenDy)) <= 0.58;
          activeDino.isBackingUp = isInBackwardSector;
          const stickMag = Math.min(1.0, Math.hypot(screenDx, screenDy));
          if (isInBackwardSector) {
            // Vehicle-style reverse steering: straight back when centered, slow reverse turn only when angled back-left or back-right
            const lateralBackRad =
              Math.abs(screenDx) < 0.10 ? 0 : -Math.atan2(screenDx, screenDy) * 0.45;
            const reverseSteerHeading = refYaw + lateralBackRad;
            vx = Math.cos(reverseSteerHeading) * stickMag * 0.85;
            vy = Math.sin(reverseSteerHeading) * stickMag * 0.85;
            (activeDino as any).joyStickAngleRad = lateralBackRad;
          } else if (stickMag > 0.04) {
            const forwardInput = -screenDy;
            const rightInput = screenDx;
            vx = Math.cos(refYaw) * forwardInput - Math.sin(refYaw) * rightInput;
            vy = Math.sin(refYaw) * forwardInput + Math.cos(refYaw) * rightInput;
            (activeDino as any).joyStickAngleRad = Math.atan2(screenDx, -screenDy);
          } else {
            vx = 0;
            vy = 0;
            (activeDino as any).joyStickAngleRad = undefined;
          }
          joyVectorRef.current = { vx, vy };
        }

        if (!joyActiveRef.current && keysPressedRef.current.size > 0) {
          let kx = 0;
          let ky = 0;
          if (keysPressedRef.current.has('w') || keysPressedRef.current.has('arrowup')) ky -= 1;
          if (keysPressedRef.current.has('s') || keysPressedRef.current.has('arrowdown')) ky += 1;
          if (keysPressedRef.current.has('a') || keysPressedRef.current.has('arrowleft')) kx -= 1;
          if (keysPressedRef.current.has('d') || keysPressedRef.current.has('arrowright')) kx += 1;
          const mag = Math.hypot(kx, ky);
          if (mag > 0) {
            const screenDx = kx / mag;
            const screenDy = ky / mag;
            activeDino.isRotationLocked = false;
            const refYaw =
              typeof activeDino.heading === 'number' && Number.isFinite(activeDino.heading)
                ? activeDino.heading
                : typeof (st as any).cameraBaseYaw === 'number'
                  ? (st as any).cameraBaseYaw
                  : 0;
            const isKeyBackward =
              ky > 0 &&
              !keysPressedRef.current.has('w') &&
              !keysPressedRef.current.has('arrowup');
            activeDino.isBackingUp = isKeyBackward;
            if (isKeyBackward) {
              const lateralBackRad = Math.abs(kx) < 0.1 ? 0 : -kx * 0.28;
              const reverseSteerHeading = refYaw + lateralBackRad;
              vx = Math.cos(reverseSteerHeading) * 0.85;
              vy = Math.sin(reverseSteerHeading) * 0.85;
              (activeDino as any).joyStickAngleRad = lateralBackRad;
            } else {
              const forwardInput = -screenDy;
              const rightInput = screenDx;
              vx = Math.cos(refYaw) * forwardInput - Math.sin(refYaw) * rightInput;
              vy = Math.sin(refYaw) * forwardInput + Math.cos(refYaw) * rightInput;
              (activeDino as any).joyStickAngleRad = Math.atan2(screenDx, -screenDy);
            }
          } else {
            activeDino.isBackingUp = false;
            (activeDino as any).joyStickAngleRad = undefined;
          }
        } else if (!joyActiveRef.current) {
          (activeDino as any).joyStickAngleRad = undefined;
        }

        if (!isVaultOpen) {
          const canRun =
            isRunningHoldRef.current &&
            !activeDino.isBackingUp &&
            (activeDino.stamina ?? 100) >= 8 &&
            !activeDino.anatomicalDamage?.limbFractured;

          if (isRunningHoldRef.current && !canRun && !activeDino.isBackingUp) {
            isRunningHoldRef.current = false;
            setIsHoldingRun(false);
          }

          if (activeDino.isEggStage || activeDino.growthStage === 'egg') {
            activeDino.playerInputVx = 0;
            activeDino.playerInputVy = 0;
            activeDino.isPlayerRunning = false;
            activeDino.isBackingUp = false;
            activeDino.vx = 0;
            activeDino.vy = 0;
            return;
          }

          const inputMag = Math.hypot(vx, vy);
          const isDashBursting = ((activeDino as any).dashBoostTimer || 0) > 0;
          const wasMoving =
            Math.hypot(activeDino.playerInputVx || 0, activeDino.playerInputVy || 0) > 0.01 ||
            Boolean(activeDino.isPlayerRunning) ||
            (!isDashBursting && Math.hypot(activeDino.vx || 0, activeDino.vy || 0) > 0.002);
          const isMovingNow = inputMag > 0.04;
          const effectiveRun = isMovingNow && canRun;
          const viewerName = getEffectiveHandle();
          const moveSendIntervalMs = getLiveControllerLowDataMode() ? 150 : 75;

          if (isMovingNow) {
            activeDino.playerInputVx = vx;
            activeDino.playerInputVy = vy;
            activeDino.isPlayerRunning = effectiveRun;
            if (effectiveRun) {
              // Running takes you out of crouch and converts any built-up ambush charge into reduced running stamina usage
              if ((activeDino.ambushCharge || 0) > 0.04) {
                const charge = Math.max(0, Math.min(1, activeDino.ambushCharge || 0));
                activeDino.ambushStaminaDiscount = Math.max(
                  activeDino.ambushStaminaDiscount || 0,
                  Number((charge * 0.80).toFixed(3))
                );
                activeDino.ambushSprintTimer = Math.max(
                  activeDino.ambushSprintTimer || 0,
                  Math.round(180 + charge * 300)
                );
                activeDino.ambushCharge = 0;
              }
              activeDino.isCrouchWalking = false;
              activeDino.isLowerCoG = false;
            }
            if (activeDino.isNapping || activeDino.state === 'sleeping') {
              activeDino.isNapping = false;
              activeDino.napDurationTicks = 0;
              activeDino.sleepTimer = 0;
              activeDino.isCrouchWalking = false;
              activeDino.isLowerCoG = false;
            }

            // Transmit movement RPC at synchronized interval over the full-duplex WebSocket and record local prediction frame
            if (!isSpawningPawnRef.current && localNowMs - lastRemoteMoveSentRef.current >= moveSendIntervalMs) {
              lastRemoteMoveSentRef.current = localNowMs;
              lastSentNonZeroMoveRef.current = true;
              const seq = rpcSeqRef.current++;
              recordClientPredictionStep(activeDino, seq);
              const activeGazeYaw =
                typeof (st as any).cameraWorldYaw === 'number' && !Number.isNaN((st as any).cameraWorldYaw)
                  ? (st as any).cameraWorldYaw
                  : activeDino.heading;
              rpcSendServerMove(simId, viewerName, activeDino.id, vx, vy, effectiveRun, seq, {
                isRotationLocked: Boolean(activeDino.isRotationLocked),
                isBackingUp: Boolean(activeDino.isBackingUp),
                lockedHeadingRad: activeDino.lockedHeadingRad,
                clientX: activeDino.x,
                clientY: activeDino.y,
                heading: activeDino.heading,
                gazeHeading: activeGazeYaw,
              });
            }
          } else if (isDashBursting) {
            // Mid-dash burst without joystick held: clear joystick input vector and transmit current dash coordinates
            activeDino.isBackingUp = false;
            activeDino.playerInputVx = 0;
            activeDino.playerInputVy = 0;
            activeDino.isPlayerRunning = false;
            (activeDino as any).serverTargetX = activeDino.x;
            (activeDino as any).serverTargetY = activeDino.y;
            lastSentNonZeroMoveRef.current = true;
            if (!isSpawningPawnRef.current && localNowMs - lastRemoteMoveSentRef.current >= moveSendIntervalMs) {
              lastRemoteMoveSentRef.current = localNowMs;
              const seq = rpcSeqRef.current++;
              recordClientPredictionStep(activeDino, seq);
              const activeGazeYaw =
                typeof (st as any).cameraWorldYaw === 'number' && !Number.isNaN((st as any).cameraWorldYaw)
                  ? (st as any).cameraWorldYaw
                  : activeDino.heading;
              rpcSendServerMove(simId, viewerName, activeDino.id, 0, 0, false, seq, {
                isRotationLocked: Boolean(activeDino.isRotationLocked),
                isBackingUp: false,
                lockedHeadingRad: activeDino.lockedHeadingRad,
                clientX: activeDino.x,
                clientY: activeDino.y,
                heading: activeDino.heading,
                gazeHeading: activeGazeYaw,
              });
            }
          } else {
            // Player is NOT moving and dash burst is complete: immediately stop input vector, lock target pos to current pos, and send authoritative stop over WebSocket
            activeDino.isBackingUp = false;
            if (wasMoving || lastSentNonZeroMoveRef.current) {
              activeDino.playerInputVx = 0;
              activeDino.playerInputVy = 0;
              activeDino.isPlayerRunning = false;
              (activeDino as any).serverTargetX = activeDino.x;
              (activeDino as any).serverTargetY = activeDino.y;
            }

            const activeGazeYaw =
              typeof (st as any).cameraWorldYaw === 'number' && !Number.isNaN((st as any).cameraWorldYaw)
                ? (st as any).cameraWorldYaw
                : activeDino.heading;

            if (!isSpawningPawnRef.current && (lastSentNonZeroMoveRef.current || wasMoving)) {
              lastSentNonZeroMoveRef.current = false;
              lastRemoteMoveSentRef.current = localNowMs;
              const stopSeq = rpcSeqRef.current++;
              const stopDinoId = activeDino.id;
              recordClientPredictionStep(activeDino, stopSeq);
              rpcSendServerMove(simId, viewerName, stopDinoId, 0, 0, false, stopSeq, {
                isRotationLocked: Boolean(activeDino.isRotationLocked),
                isBackingUp: false,
                lockedHeadingRad: activeDino.lockedHeadingRad,
                clientX: activeDino.x,
                clientY: activeDino.y,
                heading: activeDino.heading,
                gazeHeading: activeGazeYaw,
              });
            } else if (!isSpawningPawnRef.current && localNowMs - lastRemoteMoveSentRef.current > 12000) {
              // Sparse 12s idle sync (ws_ping already maintains 4s controller heartbeat)
              lastRemoteMoveSentRef.current = localNowMs;
              const seq = rpcSeqRef.current++;
              rpcSendServerMove(simId, viewerName, activeDino.id, 0, 0, false, seq, {
                isRotationLocked: Boolean(activeDino.isRotationLocked),
                isBackingUp: false,
                lockedHeadingRad: activeDino.lockedHeadingRad,
                clientX: activeDino.x,
                clientY: activeDino.y,
                heading: activeDino.heading,
                gazeHeading: activeGazeYaw,
              });
            }
          }
        }
      } else if (shouldSyncHudState) {
        dinoSnapshotRef.current = null;
        setDinoSnapshot(null);
      }
    }, 16);

    return () => clearInterval(interval);
  }, [isOpen, gameState, simId, showToast, getEffectiveHandle]);

  // Full PC Keyboard Controls (WASD / Arrows, Shift=Run, Space=Attack/Wriggle, E=Interact, Q=Wallow, C=Crouch, Z=Nap, X=Dash, R=Roar, F/V=Sniff)
  useEffect(() => {
    if (!isOpen || showVaultModal) return;
    let spaceDownAt = 0;
    let interactDownAt = 0;
    let crouchDownAt = 0;

    const getTargetDinoAndHandle = () => {
      const targetId = dinoSnapshotRef.current?.id || controlledDinoIdRef.current || controlledDinoId;
      const viewerName = getEffectiveHandle();
      const stNow = gameState.current;
      const liveNow = stNow?.dinos?.find((d) => d && d.id === targetId && d.health > 0 && !d.dead);
      return { targetId, viewerName, stNow, liveNow };
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
          e.preventDefault();
        }
        keysPressedRef.current.add(k);
      } else if (k === 'shift' && !e.repeat) {
        const curSnap = dinoSnapshotRef.current || dinoSnapshot;
        if (curSnap?.anatomicalDamage?.limbFractured) {
          showToast('Broken Bone! Cannot run until healed by Napping (Z).');
          return;
        }
        if ((curSnap?.stamina ?? 100) < 10) {
          showToast('Stamina too low to Run!');
          return;
        }
        isRunningHoldRef.current = true;
        setIsHoldingRun(true);
      } else if ((k === ' ' || e.code === 'Space') && !e.repeat) {
        e.preventDefault();
        spaceDownAt = performance.now();
      } else if (k === 'e' && !e.repeat) {
        e.preventDefault();
        interactDownAt = performance.now();
      } else if (k === 'c' && !e.repeat) {
        e.preventDefault();
        crouchDownAt = performance.now();
      } else if (k === 'z' && !e.repeat) {
        e.preventDefault();
        const { targetId, viewerName, liveNow } = getTargetDinoAndHandle();
        if (!targetId) return;
        const nextNap = !(liveNow?.isNapping || dinoSnapshotRef.current?.isNapping);
        const seq = rpcSeqRef.current++;
        const actionId = nextNap ? 'nap_start' : 'crouch_toggle';
        const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', actionId, seq);
        rpcSendServerAction(simId, viewerName, targetId, actionId, nextNap ? 'hold' : 'tap', seq, {
          actionKey,
          forceNapState: nextNap,
        });
        showToast(nextNap ? 'Laying down to Nap & Heal...' : 'Waking up!');
      } else if (k === 'q' && !e.repeat) {
        e.preventDefault();
        const { targetId, viewerName, liveNow } = getTargetDinoAndHandle();
        if (!targetId) return;
        if (!targetContext.nearMudWallow && !targetContext.nearWater) {
          showToast('Move closer to a muddy bank or water shore to Wallow in Mud!');
          return;
        }
        if (liveNow) {
          liveNow.mudCoatTimer = 5400;
        }
        if (dinoSnapshotRef.current) {
          const updated = { ...dinoSnapshotRef.current, mudCoatTimer: 5400 };
          dinoSnapshotRef.current = updated;
          setDinoSnapshot(updated);
        }
        const seq = rpcSeqRef.current++;
        const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', 'mud_wallow', seq);
        rpcSendServerAction(simId, viewerName, targetId, 'mud_wallow', 'tap', seq, { actionKey });
        showToast('🤎 Wallowing in Mud! Scent Masked & Speed Boosted!');
      } else if (k === 'x' && !e.repeat) {
        e.preventDefault();
        const now = Date.now();
        const cdEntry = cooldownsRef.current['dash'] || cooldowns['dash'];
        if (!cdEntry || cdEntry.until <= now) {
          const curStam = dinoSnapshotRef.current?.stamina ?? dinoSnapshot?.stamina ?? 100;
          if (curStam < 12) {
            showToast('Stamina too low to Dash!');
            return;
          }
          setCooldowns((prev) => {
            const next = { ...prev, dash: { until: now + 1800, duration: 1800, lastType: 'tap' as const } };
            cooldownsRef.current = next;
            return next;
          });
          const { targetId, viewerName, liveNow } = getTargetDinoAndHandle();
          const dashHeading = liveNow?.heading ?? dinoSnapshotRef.current?.heading ?? 0;
          const seq = rpcSeqRef.current++;
          const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', 'dash_light', seq);
          rpcSendServerAction(simId, viewerName, targetId, 'dash_light', 'tap', seq, {
            actionKey,
            dashAngle: dashHeading,
          });
          showToast('Quick Dash!');
        }
      } else if (k === 'r' && !e.repeat) {
        const now = Date.now();
        const cdEntry = cooldownsRef.current['roar'] || cooldowns['roar'];
        if (!cdEntry || cdEntry.until <= now) {
          const curStam = dinoSnapshotRef.current?.stamina ?? dinoSnapshot?.stamina ?? 100;
          if (curStam < 6) {
            showToast('Stamina too low to Roar! Press Z or hold C to Nap.');
            return;
          }
          setCooldowns((prev) => {
            const next = {
              ...prev,
              roar: { until: now + 1800, duration: 1800, lastType: 'tap' as const },
            };
            cooldownsRef.current = next;
            return next;
          });
          const { targetId, viewerName } = getTargetDinoAndHandle();
          const seq = rpcSeqRef.current++;
          const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', 'roar_light', seq);
          rpcSendServerAction(simId, viewerName, targetId, 'roar_light', 'tap', seq, { actionKey });
          showToast('Vocal Roar!');
        }
      } else if ((k === 'f' || k === 'v') && !e.repeat) {
        const now = Date.now();
        const cdEntry = cooldownsRef.current['sniff'] || cooldowns['sniff'];
        if (!cdEntry || cdEntry.until <= now) {
          const curStam = dinoSnapshotRef.current?.stamina ?? dinoSnapshot?.stamina ?? 100;
          if (curStam < 3) {
            showToast('Stamina too low to Sniff! Press Z or hold C to Nap.');
            return;
          }
          setCooldowns((prev) => {
            const next = {
              ...prev,
              sniff: { until: now + 1400, duration: 1400, lastType: 'tap' as const },
            };
            cooldownsRef.current = next;
            return next;
          });
          const { targetId, viewerName, stNow, liveNow } = getTargetDinoAndHandle();
          const seq = rpcSeqRef.current++;
          const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', 'sniff_light', seq);
          if (stNow) {
            (stNow as any).sniffActiveUntil = now + 10000;
            (stNow as any).sniffCalorieRevealUntil = now + 45000;
            (stNow as any).sniffCalorieOrigin = {
              x: liveNow?.x ?? dinoSnapshotRef.current?.x ?? 60,
              y: liveNow?.y ?? dinoSnapshotRef.current?.y ?? 60,
              radius: 42,
            };
            if (stNow.activeSenses) stNow.activeSenses.smell = true;
          }
          if (liveNow) {
            liveNow.sniffActiveUntil = now + 10000;
            (liveNow as any).sniffCalorieRevealUntil = now + 45000;
          }
          rpcSendServerAction(simId, viewerName, targetId, 'sniff_light', 'tap', seq, { actionKey });
          showToast('Sniffing Scent Trails & Revealing Food Calories...');
        }
      }
    };
    const sendImmediateStopIfIdle = () => {
      if (joyActiveRef.current || keysPressedRef.current.size > 0) return;
      joyVectorRef.current = { vx: 0, vy: 0 };
      joyScreenInputRef.current = { screenDx: 0, screenDy: 0 };
      joyRefYawRef.current = null;
      lastSentNonZeroMoveRef.current = false;
      const st = gameState.current;
      const targetId =
        dinoSnapshotRef.current?.id ||
        controlledDinoIdRef.current ||
        (st as any)?.localPossessedDinoId ||
        dinoSnapshot?.id ||
        controlledDinoId;
      const liveDino = st?.dinos?.find((d) => d.id === targetId && d.health > 0 && !d.dead);
      if (liveDino) {
        liveDino.playerInputVx = 0;
        liveDino.playerInputVy = 0;
        liveDino.isPlayerRunning = false;
        liveDino.isBackingUp = false;
        liveDino.runMomentum = 0;
        liveDino.vx = 0;
        liveDino.vy = 0;
        liveDino.angularVelocity = 0;
        (liveDino as any).serverTargetX = liveDino.x;
        (liveDino as any).serverTargetY = liveDino.y;
        const viewerName = getEffectiveHandle();
        const seq = rpcSeqRef.current++;
        lastRemoteMoveSentRef.current = Date.now();
        rpcSendServerMove(simId, viewerName, liveDino.id, 0, 0, false, seq, {
          isRotationLocked: Boolean(liveDino.isRotationLocked),
          isBackingUp: false,
          lockedHeadingRad: liveDino.lockedHeadingRad,
          clientX: liveDino.x,
          clientY: liveDino.y,
          heading: liveDino.heading,
        });
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement)?.tagName)) return;
      const k = e.key.toLowerCase();
      keysPressedRef.current.delete(k);
      if (k === 'shift') {
        isRunningHoldRef.current = false;
        setIsHoldingRun(false);
      } else if (k === ' ' || e.code === 'Space') {
        const heldMs = spaceDownAt > 0 ? performance.now() - spaceDownAt : 0;
        spaceDownAt = 0;
        const { targetId, viewerName, liveNow } = getTargetDinoAndHandle();
        if (!targetId) return;
        const isEggNow = Boolean(liveNow?.isEggStage || dinoSnapshotRef.current?.isEggStage);
        if (isEggNow) {
          const seq = rpcSeqRef.current++;
          const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', 'wriggle_shell', seq);
          rpcSendServerAction(simId, viewerName, targetId, 'wriggle_shell', 'tap', seq, { actionKey });
          showToast('🥚 Wriggling Egg Shell!');
          return;
        }
        const isHeavy = heldMs >= 260;
        const actionId = isHeavy ? 'attack_heavy' : 'attack_light';
        const seq = rpcSeqRef.current++;
        const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', actionId, seq);
        rpcSendServerAction(simId, viewerName, targetId, actionId, isHeavy ? 'hold' : 'tap', seq, {
          actionKey,
          clientTimeMs: Date.now(),
          heavyAttackCharge: isHeavy ? Math.min(1, Math.max(0.35, heldMs / 900)) : 0,
        });
        showToast(isHeavy ? 'Heavy Strike!' : 'Light Strike!');
      } else if (k === 'e') {
        const heldMs = interactDownAt > 0 ? performance.now() - interactDownAt : 0;
        interactDownAt = 0;
        const { targetId, viewerName } = getTargetDinoAndHandle();
        if (!targetId) return;
        if (targetContext.interactDisabled) {
          showToast(targetContext.interactSubLabel);
          return;
        }
        const isHeavy = heldMs >= 300;
        const actionId = isHeavy ? 'interact_heavy' : 'interact_light';
        const seq = rpcSeqRef.current++;
        const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', actionId, seq);
        rpcSendServerAction(simId, viewerName, targetId, actionId, isHeavy ? 'hold' : 'tap', seq, {
          actionKey,
          preferredInteractMode: targetContext.interactMode,
        });
        showToast(targetContext.interactSubLabel);
      } else if (k === 'c') {
        const heldMs = crouchDownAt > 0 ? performance.now() - crouchDownAt : 0;
        crouchDownAt = 0;
        const { targetId, viewerName } = getTargetDinoAndHandle();
        if (!targetId) return;
        const isHoldNap = heldMs >= 320;
        const actionId = isHoldNap ? 'nap_start' : 'crouch_toggle';
        const seq = rpcSeqRef.current++;
        const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', actionId, seq);
        rpcSendServerAction(simId, viewerName, targetId, actionId, isHoldNap ? 'hold' : 'tap', seq, {
          actionKey,
          ...(isHoldNap ? { forceNapState: true } : {}),
        });
        showToast(isHoldNap ? 'Laying down to Nap & Heal...' : 'Toggled Crouch / Flight Stance');
      }
      if (keysPressedRef.current.size === 0) {
        sendImmediateStopIfIdle();
      }
    };
    const onWindowBlur = () => {
      keysPressedRef.current.clear();
      isRunningHoldRef.current = false;
      setIsHoldingRun(false);
      joyActiveRef.current = false;
      joyVectorRef.current = { vx: 0, vy: 0 };
      joyScreenInputRef.current = { screenDx: 0, screenDy: 0 };
      joyRefYawRef.current = null;
      setJoystickKnobTransform(0, 0);
      setJoyPos({ x: 0, y: 0 });
      sendImmediateStopIfIdle();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        onWindowBlur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      keysPressedRef.current.clear();
    };
  }, [
    isOpen,
    showVaultModal,
    cooldowns,
    dinoSnapshot,
    controlledDinoId,
    sponsorProfile,
    gameState,
    simId,
    targetContext,
    onAddLog,
    onPlaySound,
    showToast,
    getEffectiveHandle,
  ]);

  // Standard HTML5 Gamepad API polling loop (Xbox / PlayStation / Generic controllers)
  useEffect(() => {
    if (!isOpen || typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
    let rafId = 0;
    const prevButtons: Record<number, boolean> = {};
    let hadStickMove = false;

    const pollGamepad = () => {
      rafId = window.requestAnimationFrame(pollGamepad);
      if (showVaultModalRef.current || showEngineSettings) return;
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      const gp = pads && Array.from(pads).find((p) => p && p.connected);
      if (!gp) return;

      const cfg = gameSettingsStore.get();
      const dz = Math.max(0.08, Math.min(0.35, cfg.gamepadDeadzone || 0.14));
      const lx = Math.abs(gp.axes[0] || 0) > dz ? gp.axes[0] : 0;
      const ly = Math.abs(gp.axes[1] || 0) > dz ? gp.axes[1] : 0;
      const rx = Math.abs(gp.axes[2] || 0) > dz ? gp.axes[2] : 0;
      const ry = Math.abs(gp.axes[3] || 0) > dz ? gp.axes[3] : 0;

      // Right stick 3D camera & head look
      const st = gameState.current as any;
      if (st && (rx !== 0 || ry !== 0)) {
        const sens = Math.max(0.35, Math.min(2.4, cfg.mouseSensitivity || 1.0));
        const yDir = cfg.invertY ? -1 : 1;
        let nextYaw = (Number(st.cameraLookYawOffset) || 0) + rx * 0.045 * sens;
        while (nextYaw > Math.PI) nextYaw -= Math.PI * 2;
        while (nextYaw < -Math.PI) nextYaw += Math.PI * 2;
        st.cameraLookYawOffset = nextYaw;
        st.cameraLookPitch = Math.max(0.14, Math.min(1.15, (typeof st.cameraLookPitch === 'number' ? st.cameraLookPitch : 0.42) + ry * 0.03 * sens * yDir));
      }

      // Left stick locomotion
      const stickMag = Math.hypot(lx, ly);
      const sprintPressed = Boolean(gp.buttons[4]?.pressed || gp.buttons[10]?.pressed); // LB or L3
      if (stickMag > 0.04) {
        hadStickMove = true;
        joyActiveRef.current = true;
        joyScreenInputRef.current = { screenDx: lx, screenDy: ly };
        isRunningHoldRef.current = sprintPressed;
      } else if (hadStickMove) {
        hadStickMove = false;
        joyActiveRef.current = false;
        joyScreenInputRef.current = { screenDx: 0, screenDy: 0 };
        isRunningHoldRef.current = false;
      }

      // Edge-triggered button actions: A/RB = light attack, X/RT = heavy strike, B = interact, Y = roar, D-Pad = crouch/sniff/nap
      const isEdgePressed = (idx: number) => {
        const nowDown = Boolean(gp.buttons[idx]?.pressed);
        const edge = nowDown && !prevButtons[idx];
        prevButtons[idx] = nowDown;
        return edge;
      };

      const targetId = dinoSnapshotRef.current?.id || controlledDinoIdRef.current;
      const viewerName = getEffectiveHandle();
      if (!targetId || !viewerName) return;

      const dispatchGpAction = (actionId: string, mode: 'tap' | 'hold' = 'tap', extra: Record<string, any> = {}) => {
        const seq = rpcSeqRef.current++;
        const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', actionId, seq);
        rpcSendServerAction(simId, viewerName, targetId, actionId, mode, seq, {
          actionKey,
          clientTimeMs: Date.now(),
          ...extra,
        });
      };

      if (isEdgePressed(0) || isEdgePressed(5)) {
        dispatchGpAction('attack_light', 'tap');
      }
      if (isEdgePressed(2) || isEdgePressed(7)) {
        dispatchGpAction('attack_heavy', 'hold', { heavyAttackCharge: 0.75 });
      }
      if (isEdgePressed(1)) {
        dispatchGpAction('interact_light', 'tap', { preferredInteractMode: targetContext.interactMode });
      }
      if (isEdgePressed(3)) {
        dispatchGpAction('roar', 'tap');
      }
      if (isEdgePressed(12)) {
        dispatchGpAction('sniff', 'tap');
      }
      if (isEdgePressed(13)) {
        dispatchGpAction('crouch_toggle', 'tap');
      }
      if (isEdgePressed(14)) {
        dispatchGpAction('nap_start', 'hold', { forceNapState: true });
      }
    };

    rafId = window.requestAnimationFrame(pollGamepad);
    return () => window.cancelAnimationFrame(rafId);
  }, [isOpen, showEngineSettings, simId, gameState, targetContext.interactMode, getEffectiveHandle]);

  const handleConnectTikTok = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleManualTikTokLogin(handleInput);
  };

  const handlePossessExistingDino = async (dino: Dino) => {
    if (isSpawningPawnRef.current) return;
    if (!sponsorProfile) {
      showToast('Please connect your TikTok account (@handle) first!');
      return;
    }
    const exactDisplay = sponsorProfile.displayHandle || sponsorProfile.handle;
    const norm = exactDisplay.toLowerCase().replace(/^@+/, '');
    const liveIslandDino =
      (gameState.current?.dinos || []).find(
        (d) => d && d.id === dino.id && d.health > 0 && !d.dead
      ) || dino;

    liveIslandDino.name = exactDisplay;
    liveIslandDino.supporter = exactDisplay;
    liveIslandDino.isLiveControlled = true;
    liveIslandDino.possessedByControllerId = norm;
    liveIslandDino.playerControlledUntil = Date.now() + 65000;
    liveIslandDino.lastControllerHeartbeatMs = Date.now();
    liveIslandDino.target = null;
    liveIslandDino.activeHuntTarget = undefined;
    liveIslandDino.targetFood = undefined;

    isSpawningPawnRef.current = true;
    setIsSpawningPawn(true);
    hadActiveSessionDinoRef.current = true;
    missingControlledSnapshotsRef.current = 0;
    spawnGraceUntilRef.current = Date.now() + 12000;
    (gameState.current as any).localPossessedDinoId = liveIslandDino.id;
    gameState.current.focusedId = liveIslandDino.id;
    gameState.current.focusLocked = true;
    gameState.current.isManualCamera = false;
    gameState.current.cameraX = liveIslandDino.x;
    gameState.current.cameraY = liveIslandDino.y;
    lastKnownDinoSnapshotRef.current = { ...liveIslandDino };
    dinoSnapshotRef.current = { ...liveIslandDino };
    controlledDinoIdRef.current = liveIslandDino.id;
    setDinoSnapshot({ ...liveIslandDino });
    setControlledDinoId(liveIslandDino.id);
    showVaultModalRef.current = false;
    setShowVaultModal(false);
    try {
      // Pass undefined for incomingDino so the server possesses the existing dinosaur in place without resetting to an egg
      const rpcRes = await rpcPossessPawn(simId, exactDisplay, liveIslandDino.id, undefined);
      if (rpcRes?.snapshot && onApplyServerSnapshot) {
        onApplyServerSnapshot(rpcRes.snapshot, rpcRes);
      }
      if (rpcRes?.profile) {
        const synced = saveAndMergeSponsorProfileLocal(rpcRes.profile);
        setSponsorProfile({ ...synced });
      }
      if (rpcRes?.pawn) {
        const mergedPawn = { ...liveIslandDino, ...rpcRes.pawn, id: liveIslandDino.id };
        lastKnownDinoSnapshotRef.current = mergedPawn;
        dinoSnapshotRef.current = mergedPawn;
        gameState.current.cameraX = mergedPawn.x;
        gameState.current.cameraY = mergedPawn.y;
        setDinoSnapshot(mergedPawn);
      }
      showToast(`Resumed control of ${liveIslandDino.name} (${liveIslandDino.subspecies})!`);
    } finally {
      isSpawningPawnRef.current = false;
      setIsSpawningPawn(false);
    }
  };

  const handleUpgradeMutation = (
    savedDinoId: string,
    axis: 'bone' | 'olfactory' | 'metabolic'
  ) => {
    if (!sponsorProfile) return;
    const res = upgradeSavedDinoMutation(
      sponsorProfile.displayHandle || sponsorProfile.handle,
      savedDinoId,
      axis
    );
    setSponsorProfile({ ...res.profile });
    showToast(res.message);
  };

  const handleDeploySavedDino = async (savedDino: SavedSponsorDino, overrideSubspecies?: string) => {
    if (isSpawningPawnRef.current) return;
    if (!sponsorProfile && !handleInput.trim()) {
      showToast('Connect your TikTok @handle first to hatch your saved dinosaur!');
      return;
    }
    const targetSub = overrideSubspecies || selectedSubspecies || savedDino.subspecies;
    const avail = getSpeciesNestAndEggAvailability(gameState.current, targetSub);
    if (!avail.canSelect) {
      showToast(
        avail.waitingToLayEgg
          ? `Matriarch is returning to nest — Waiting to lay ${targetSub} egg!`
          : avail.hasNest && avail.hasMatriarch
            ? `Nest is gestating next ${targetSub} egg (${avail.gestationEtaSeconds}s left)!`
            : `No active ${targetSub} Matriarch/Nest on this island!`
      );
      return;
    }
    const rawHandle = sponsorProfile?.displayHandle || handleInput || sponsorProfile?.handle || '@Sponsor';
    const exactDisplay = formatDisplayHandle(rawHandle);
    setActiveSponsorHandle(exactDisplay);
    isSpawningPawnRef.current = true;
    setIsSpawningPawn(true);
    try {
      const { dino, profile } = await deploySavedDinoToSession(
        exactDisplay,
        savedDino.id,
        gameState.current,
        targetSub
      );
      setSponsorProfile({ ...profile });
      setSessionDeathBanner(null);
      if (dino) {
        dino.isLiveControlled = true;
        dino.possessedByControllerId = exactDisplay.toLowerCase().replace(/^@+/, '');
        dino.playerControlledUntil = Date.now() + 65000;
        dino.lastControllerHeartbeatMs = Date.now();
        dino.target = null;
        dino.activeHuntTarget = undefined;
        dino.targetFood = undefined;
        hadActiveSessionDinoRef.current = true;
        missingControlledSnapshotsRef.current = 0;
        spawnGraceUntilRef.current = Date.now() + 12000;
        (gameState.current as any).localPossessedDinoId = dino.id;
        gameState.current.focusedId = dino.id;
        gameState.current.focusLocked = true;
        gameState.current.isManualCamera = false;
        gameState.current.cameraX = dino.x;
        gameState.current.cameraY = dino.y;
        lastKnownDinoSnapshotRef.current = { ...dino };
        dinoSnapshotRef.current = { ...dino };
        controlledDinoIdRef.current = dino.id;
        setDinoSnapshot({ ...dino });
        setControlledDinoId(dino.id);
        showVaultModalRef.current = false;
        setShowVaultModal(false);
        const rpcRes = await rpcPossessPawn(simId, exactDisplay, dino.id, dino);
        if (rpcRes?.snapshot && onApplyServerSnapshot) {
          onApplyServerSnapshot(rpcRes.snapshot, rpcRes);
        }
        if (rpcRes?.profile) {
          const synced = saveAndMergeSponsorProfileLocal(rpcRes.profile);
          setSponsorProfile({ ...synced });
        }
        if (rpcRes?.pawn) {
          const mergedPawn = { ...dino, ...rpcRes.pawn, id: dino.id };
          lastKnownDinoSnapshotRef.current = mergedPawn;
          dinoSnapshotRef.current = mergedPawn;
          gameState.current.cameraX = mergedPawn.x;
          gameState.current.cameraY = mergedPawn.y;
          setDinoSnapshot(mergedPawn);
        }
        showToast(
          `Spawned inside ${dino.name} (${dino.subspecies}) Egg at Home Nest! Wriggle Shell at 50% incubation to break out early!`
        );
      }
    } finally {
      isSpawningPawnRef.current = false;
      setIsSpawningPawn(false);
    }
  };

  const handleHatchOrJoinFresh = async () => {
    if (isSpawningPawnRef.current) return;
    if (!sponsorProfile && !handleInput.trim()) {
      showToast('Please connect your TikTok @handle in Step 1 before hatching an egg!');
      return;
    }
    // If an old DNA save exists for the selected species, automatically use that saved DNA!
    const existingSameSpeciesSave = (sponsorProfile?.savedDinos || []).find(
      (sd) => sd && sd.subspecies === selectedSubspecies
    );
    if (existingSameSpeciesSave) {
      await handleDeploySavedDino(existingSameSpeciesSave, selectedSubspecies);
      return;
    }
    const avail = getSpeciesNestAndEggAvailability(gameState.current, selectedSubspecies);
    if (!avail.canSelect) {
      showToast(
        avail.waitingToLayEgg
          ? `Matriarch is returning to nest — Waiting to lay ${selectedSubspecies} egg!`
          : avail.hasNest && avail.hasMatriarch
            ? `Wait for ${selectedSubspecies} egg gestation (${avail.gestationEtaSeconds}s remaining)!`
            : `No active ${selectedSubspecies} Matriarch/Nest on this map!`
      );
      return;
    }
    const rawHandle = handleInput.trim()
      ? handleInput
      : sponsorProfile?.displayHandle || sponsorProfile?.handle || '@Sponsor';
    const exactDisplay = formatDisplayHandle(rawHandle);
    setActiveSponsorHandle(exactDisplay);
    isSpawningPawnRef.current = true;
    setIsSpawningPawn(true);
    try {
      const dino = hatchOrSpawnSponsorDino(exactDisplay, selectedSubspecies, gameState.current);
      dino.isLiveControlled = true;
      dino.possessedByControllerId = exactDisplay.toLowerCase().replace(/^@+/, '');
      dino.playerControlledUntil = Date.now() + 65000;
      dino.lastControllerHeartbeatMs = Date.now();
      dino.target = null;
      dino.activeHuntTarget = undefined;
      dino.targetFood = undefined;
      if (sponsorProfile) {
        setSponsorProfile({ ...sponsorProfile, expMultiplier: dino.expMultiplier });
      }
      setSessionDeathBanner(null);
      hadActiveSessionDinoRef.current = true;
      missingControlledSnapshotsRef.current = 0;
      spawnGraceUntilRef.current = Date.now() + 12000;
      (gameState.current as any).localPossessedDinoId = dino.id;
      gameState.current.focusedId = dino.id;
      gameState.current.focusLocked = true;
      gameState.current.isManualCamera = false;
      gameState.current.cameraX = dino.x;
      gameState.current.cameraY = dino.y;
      lastKnownDinoSnapshotRef.current = { ...dino };
      dinoSnapshotRef.current = { ...dino };
      controlledDinoIdRef.current = dino.id;
      setDinoSnapshot({ ...dino });
      setControlledDinoId(dino.id);
      showVaultModalRef.current = false;
      setShowVaultModal(false);
      const rpcRes = await rpcPossessPawn(simId, exactDisplay, dino.id, dino);
      if (rpcRes?.snapshot && onApplyServerSnapshot) {
        onApplyServerSnapshot(rpcRes.snapshot, rpcRes);
      }
      if (rpcRes?.profile) {
        const synced = saveAndMergeSponsorProfileLocal(rpcRes.profile);
        setSponsorProfile({ ...synced });
      }
      if (rpcRes?.pawn) {
        const mergedPawn = { ...dino, ...rpcRes.pawn, id: dino.id };
        lastKnownDinoSnapshotRef.current = mergedPawn;
        dinoSnapshotRef.current = mergedPawn;
        gameState.current.cameraX = mergedPawn.x;
        gameState.current.cameraY = mergedPawn.y;
        setDinoSnapshot(mergedPawn);
      }
      showToast(
        `Spawned inside ${dino.name} (${dino.subspecies}) Egg at Home Nest! Wriggle Shell at 50% incubation to break out early!`
      );
    } finally {
      isSpawningPawnRef.current = false;
      setIsSpawningPawn(false);
    }
  };

  const handleExtractAtHomeNest = async () => {
    if (isExtractingPawnRef.current || !sponsorProfile || !dinoSnapshot) return;
    isExtractingPawnRef.current = true;
    setIsExtractingPawn(true);
    try {
      const extractedDinoId = dinoSnapshot.id;
      hadActiveSessionDinoRef.current = false;
      const handleToUse = sponsorProfile.displayHandle || sponsorProfile.handle;
      const res = await extractSponsorDinoAtNest(
        handleToUse,
        extractedDinoId,
        gameState.current,
        onResetSession
      );
      const mergedProfile = saveAndMergeSponsorProfileLocal(res.profile);
      setSponsorProfile({ ...mergedProfile });
      sponsorProfileRef.current = { ...mergedProfile };
      if (res.extracted) {
        userChoseNewEggRef.current = false;
        const primarySaved = res.extractedDino || mergedProfile.savedDinos?.[0];
        if (primarySaved) {
          setSelectedSavedDinoId(primarySaved.id);
          setSelectedSubspecies(primarySaved.subspecies);
        }
        await rpcReleasePawn(simId, handleToUse, extractedDinoId, true, {
          extract: true,
          savedDino: res.extractedDino,
          savedDinos: mergedProfile.savedDinos,
          profile: mergedProfile,
        });
        if (gameState.current) {
          (gameState.current as any).localPossessedDinoId = '';
          if (Array.isArray(gameState.current.dinos)) {
            gameState.current.dinos = gameState.current.dinos.filter((d) => d.id !== extractedDinoId);
          }
        }
        controlledDinoIdRef.current = '';
        setControlledDinoId('');
        dinoSnapshotRef.current = null;
        lastKnownDinoSnapshotRef.current = null;
        setDinoSnapshot(null);
        showToast(
          `EXTRACTION #${res.extractionStreak} COMPLETE! +${res.shardsAwarded} DNA Shards & +${res.dnaQualityBoostPct}% DNA Point Quality Saved!`
        );
        setShowVaultModal(true);
        showVaultModalRef.current = true;
      }
    } finally {
      isExtractingPawnRef.current = false;
      setIsExtractingPawn(false);
    }
  };

  const handleDisconnectToLobby = async () => {
    if (!sponsorProfile) {
      onClose();
      return;
    }
    const handleToUse = sponsorProfile.displayHandle || sponsorProfile.handle;
    await saveSurvivorDinosOnLogout(handleToUse, gameState.current, false);
    await rpcReleasePawn(simId, handleToUse, controlledDinoId, false);
    showToast(`AI resumed control of ${handleToUse}. Extract at Home Nest to permanently save session progress!`);
    setShowVaultModal(true);
  };

  const copyJoinLink = () => {
    const link = getPublicJoinLink(simId);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).catch(() => {});
    }
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      navigator
        .share({
          title: 'Crater March Live Sponsor Controller',
          text: 'Join my live Crater March ecosystem on your phone!',
          url: link,
        })
        .catch(() => {});
    }
    showToast('Sponsor Join Link copied!');
  };

  // Virtual Joystick Pointer Handlers (zero-lag DOM transform + direct screen deflection)
  const updateJoystickFromPoint = (clientX: number, clientY: number) => {
    const base = joystickBaseRef.current;
    if (!base) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxRadius = rect.width * 0.41;

    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(maxRadius, dist);
    const angle = Math.atan2(dy, dx);

    const nx = Math.cos(angle) * clampedDist;
    const ny = Math.sin(angle) * clampedDist;
    // Update the knob's GPU transform directly with zero React re-render latency!
    setJoystickKnobTransform(nx, ny);

    const rawRatio = clampedDist / Math.max(1, maxRadius);
    const deadzone = 0.075;
    const normMag =
      rawRatio <= deadzone ? 0 : Math.pow((rawRatio - deadzone) / (1 - deadzone), 1.18);
    const screenDx = Math.cos(angle) * normMag;
    const screenDy = Math.sin(angle) * normMag;
    joyScreenInputRef.current = { screenDx, screenDy };

    const st = gameState.current;
    const targetId = dinoSnapshotRef.current?.id || controlledDinoIdRef.current;
    const liveDino = st?.dinos?.find((d) => d.id === targetId && d.health > 0 && !d.dead);
    const refYaw =
      typeof liveDino?.heading === 'number' && Number.isFinite(liveDino.heading)
        ? liveDino.heading
        : typeof dinoSnapshotRef.current?.heading === 'number'
          ? dinoSnapshotRef.current.heading
          : typeof (st as any)?.cameraBaseYaw === 'number'
            ? (st as any).cameraBaseYaw
            : 0;
    joyRefYawRef.current = refYaw;
    const isInBackwardSector =
      screenDy > 0.24 &&
      Math.abs(Math.atan2(screenDx, screenDy)) <= 0.58;
    const stickMag = Math.min(1.0, Math.hypot(screenDx, screenDy));
    let isoVx = 0;
    let isoVy = 0;
    if (isInBackwardSector) {
      const lateralBackRad =
        Math.abs(screenDx) < 0.10 ? 0 : -Math.atan2(screenDx, screenDy) * 0.45;
      const reverseSteerHeading = refYaw + lateralBackRad;
      isoVx = Math.cos(reverseSteerHeading) * stickMag * 0.85;
      isoVy = Math.sin(reverseSteerHeading) * stickMag * 0.85;
      if (liveDino) (liveDino as any).joyStickAngleRad = lateralBackRad;
    } else if (stickMag > 0.04) {
      const forwardInput = -screenDy;
      const rightInput = screenDx;
      isoVx = Math.cos(refYaw) * forwardInput - Math.sin(refYaw) * rightInput;
      isoVy = Math.sin(refYaw) * forwardInput + Math.cos(refYaw) * rightInput;
      if (liveDino) (liveDino as any).joyStickAngleRad = Math.atan2(screenDx, -screenDy);
    } else if (liveDino) {
      (liveDino as any).joyStickAngleRad = undefined;
    }
    joyVectorRef.current = { vx: isoVx, vy: isoVy };
    if (liveDino && (liveDino.isEggStage || liveDino.growthStage === 'egg')) {
      joyVectorRef.current = { vx: 0, vy: 0 };
      joyScreenInputRef.current = { screenDx: 0, screenDy: 0 };
      setJoystickKnobTransform(0, 0);
      setJoyPos({ x: 0, y: 0 });
      liveDino.playerInputVx = 0;
      liveDino.playerInputVy = 0;
      liveDino.isPlayerRunning = false;
      liveDino.isBackingUp = false;
      (liveDino as any).joyStickAngleRad = undefined;
      liveDino.vx = 0;
      liveDino.vy = 0;
      return;
    }
    if (liveDino && !showVaultModalRef.current) {
      const canRun =
        isRunningHoldRef.current &&
        !isInBackwardSector &&
        (liveDino.stamina ?? 100) >= 8 &&
        !liveDino.anatomicalDamage?.limbFractured;
      const inputMag = Math.hypot(isoVx, isoVy);
      const effectiveRun = inputMag > 0.04 && canRun;

      liveDino.isLiveControlled = true;
      liveDino.playerControlledUntil = getServerNow(st) + 65000;
      liveDino.playerInputVx = isoVx;
      liveDino.playerInputVy = isoVy;
      liveDino.isBackingUp = isInBackwardSector;
      liveDino.isPlayerRunning = effectiveRun;
      st.focusedId = liveDino.id;
      st.focusLocked = true;
      st.isManualCamera = false;
    }
  };

  const handleJoystickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const curDino = dinoSnapshotRef.current;
    if (curDino && (curDino.isEggStage || curDino.growthStage === 'egg')) {
      showToast('🥚 Inside Matriarch Egg at Nest — Tap WRIGGLE SHELL at 50% incubation to hatch!');
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const st = gameState.current;
    const targetId = dinoSnapshotRef.current?.id || controlledDinoIdRef.current;
    const liveDino = st?.dinos?.find((d) => d.id === targetId && d.health > 0 && !d.dead);
    joyRefYawRef.current =
      typeof (st as any)?.cameraBaseYaw === 'number'
        ? (st as any).cameraBaseYaw
        : liveDino?.heading ?? curDino?.heading ?? 0;
    joyActiveRef.current = true;
    updateJoystickFromPoint(e.clientX, e.clientY);
  };

  const handleJoystickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joyActiveRef.current) return;
    e.stopPropagation();
    updateJoystickFromPoint(e.clientX, e.clientY);
  };

  const handleJoystickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    joyActiveRef.current = false;
    joyRefYawRef.current = null;
    joyScreenInputRef.current = { screenDx: 0, screenDy: 0 };
    setJoystickKnobTransform(0, 0);
    setJoyPos({ x: 0, y: 0 });
    joyVectorRef.current = { vx: 0, vy: 0 };
    lastSentNonZeroMoveRef.current = false;

    const st = gameState.current;
    const targetId =
      dinoSnapshotRef.current?.id ||
      controlledDinoIdRef.current ||
      (st as any)?.localPossessedDinoId ||
      dinoSnapshot?.id ||
      controlledDinoId;
    const liveDino = st?.dinos?.find((d) => d.id === targetId && d.health > 0 && !d.dead);
    if (liveDino) {
      liveDino.playerInputVx = 0;
      liveDino.playerInputVy = 0;
      liveDino.isPlayerRunning = false;
      liveDino.isBackingUp = false;
      (liveDino as any).joyStickAngleRad = undefined;
      liveDino.runMomentum = 0;
      liveDino.vx = 0;
      liveDino.vy = 0;
      liveDino.angularVelocity = 0;
      (liveDino as any).serverTargetX = liveDino.x;
      (liveDino as any).serverTargetY = liveDino.y;
      const viewerName = getEffectiveHandle();
      const seq = rpcSeqRef.current++;
      lastRemoteMoveSentRef.current = Date.now();
      rpcSendServerMove(simId, viewerName, liveDino.id, 0, 0, false, seq, {
        isRotationLocked: Boolean(liveDino.isRotationLocked),
        isBackingUp: false,
        lockedHeadingRad: liveDino.lockedHeadingRad,
        clientX: liveDino.x,
        clientY: liveDino.y,
        heading: liveDino.heading,
      });
    }
  };

  // Above-Joystick Rotation Lock (Strafe & Walk Backwards) + Hold-and-Drag Heading Aim
  const handleRotLockPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (dinoSnapshotRef.current?.isEggStage) {
      showToast('Cannot lock rotation while inside an Egg!');
      return;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    rotLockDragActiveRef.current = true;
    rotLockStartXRef.current = e.clientX;
    rotLockMovedRef.current = false;
    setRotLockDragDeltaDeg(0);
    const st = gameState.current;
    const targetId = dinoSnapshotRef.current?.id || controlledDinoIdRef.current;
    const liveDino = st?.dinos?.find((d) => d.id === targetId && d.health > 0 && !d.dead);
    rotLockInitialHeadingRef.current =
      liveDino?.lockedHeadingRad ??
      liveDino?.heading ??
      dinoSnapshotRef.current?.lockedHeadingRad ??
      dinoSnapshotRef.current?.heading ??
      0;
  };

  const handleRotLockPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!rotLockDragActiveRef.current) return;
    e.stopPropagation();
    const dx = e.clientX - rotLockStartXRef.current;
    if (Math.abs(dx) > 5) {
      rotLockMovedRef.current = true;
      const deltaRad = dx * 0.0175;
      const nextHeading = rotLockInitialHeadingRef.current + deltaRad;
      setRotLockDragDeltaDeg(Math.round((deltaRad * 180) / Math.PI));

      const st = gameState.current;
      const targetId = dinoSnapshotRef.current?.id || controlledDinoIdRef.current;
      const liveDino = st?.dinos?.find((d) => d.id === targetId && d.health > 0 && !d.dead);
      if (liveDino) {
        liveDino.isRotationLocked = true;
        liveDino.lockedHeadingRad = nextHeading;
        liveDino.heading = nextHeading;
        const nowMs = Date.now();
        if (nowMs - lastRemoteMoveSentRef.current >= 24) {
          lastRemoteMoveSentRef.current = nowMs;
          const viewerName = getEffectiveHandle();
          const seq = rpcSeqRef.current++;
          rpcSendServerMove(
            simId,
            viewerName,
            liveDino.id,
            liveDino.playerInputVx || 0,
            liveDino.playerInputVy || 0,
            false,
            seq,
            {
              isRotationLocked: true,
              lockedHeadingRad: nextHeading,
            }
          );
        }
      }
      if (dinoSnapshotRef.current) {
        const updated = {
          ...dinoSnapshotRef.current,
          isRotationLocked: true,
          lockedHeadingRad: nextHeading,
          heading: nextHeading,
        };
        dinoSnapshotRef.current = updated;
        setDinoSnapshot(updated);
      }
    }
  };

  const handleRotLockPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!rotLockDragActiveRef.current) return;
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    rotLockDragActiveRef.current = false;
    setRotLockDragDeltaDeg(0);

    const st = gameState.current;
    const targetId = dinoSnapshotRef.current?.id || controlledDinoIdRef.current;
    const liveDino = st?.dinos?.find((d) => d.id === targetId && d.health > 0 && !d.dead);
    const viewerName = getEffectiveHandle();
    const seq = rpcSeqRef.current++;

    if (!rotLockMovedRef.current) {
      // Simple tap: toggle rotation lock on/off
      const nextLock = !Boolean(liveDino?.isRotationLocked ?? dinoSnapshotRef.current?.isRotationLocked);
      const lockedHeading = liveDino?.heading ?? dinoSnapshotRef.current?.heading ?? 0;
      if (liveDino) {
        liveDino.isRotationLocked = nextLock;
        liveDino.lockedHeadingRad = lockedHeading;
        if (nextLock) liveDino.isPlayerRunning = false;
      }
      if (dinoSnapshotRef.current) {
        const updated = {
          ...dinoSnapshotRef.current,
          isRotationLocked: nextLock,
          lockedHeadingRad: lockedHeading,
        };
        dinoSnapshotRef.current = updated;
        setDinoSnapshot(updated);
      }
      if (targetId) {
        const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', 'rotation_lock_toggle', seq);
        rpcSendServerAction(simId, viewerName, targetId, 'rotation_lock_toggle', 'tap', seq, {
          actionKey,
          isRotationLocked: nextLock,
          lockedHeadingRad: lockedHeading,
        });
      }
      showToast(
        nextLock
          ? '🛡️ Rotation Lock ON: Strafe & Walk Backwards (Hold & Drag to Aim Heading)'
          : 'Rotation Lock OFF: Normal Steering Restored'
      );
    } else if (liveDino && targetId) {
      // Finished drag-aiming heading: persist lockedHeadingRad to server
      const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', 'rotation_lock_toggle', seq);
      rpcSendServerAction(simId, viewerName, targetId, 'rotation_lock_toggle', 'tap', seq, {
        actionKey,
        isRotationLocked: true,
        lockedHeadingRad: liveDino.lockedHeadingRad ?? liveDino.heading,
      });
    }
  };

  // Automatic Spirit Evolution Unlock Popup when an Ancient One's group reaches 100 Spirit
  useEffect(() => {
    if (!dinoSnapshot || showVaultModal) return;
    const isAncient = dinoSnapshot.tier === 'ancient';
    const spiritVal = Number(dinoSnapshot.groupSpirit || 0);
    const isReady = Boolean(dinoSnapshot.spiritEvolutionReady || spiritVal >= 100);
    const alreadyChosen = Boolean(dinoSnapshot.evolvedSubspeciesId || dinoSnapshot.spiritEvolutionTargetId);
    if (isAncient && isReady && !alreadyChosen) {
      const popupKey = `${dinoSnapshot.id}_${dinoSnapshot.groupSpiritLevel || 1}`;
      if (dismissedSpiritPopupKeyRef.current !== popupKey) {
        setShowSpiritEvolutionPopup(true);
      }
    }
  }, [
    dinoSnapshot?.id,
    dinoSnapshot?.tier,
    dinoSnapshot?.groupSpirit,
    dinoSnapshot?.spiritEvolutionReady,
    dinoSnapshot?.evolvedSubspeciesId,
    dinoSnapshot?.spiritEvolutionTargetId,
    dinoSnapshot?.groupSpiritLevel,
    showVaultModal,
  ]);

  const handleChooseEvolvedSubspecies = useCallback(
    (evolvedSubspeciesId: string) => {
      const st = gameState.current;
      const targetId = dinoSnapshotRef.current?.id || controlledDinoIdRef.current;
      const liveDino = st?.dinos?.find((d) => d.id === targetId && d.health > 0 && !d.dead);
      const viewerName = getEffectiveHandle();
      const seq = rpcSeqRef.current++;

      if (liveDino && st) {
        const evolvedOk = selectEvolvedSubspecies(st, liveDino, evolvedSubspeciesId);
        if (evolvedOk && liveDino.evolvedSubspeciesName) {
          const updated = { ...liveDino };
          dinoSnapshotRef.current = updated;
          setDinoSnapshot(updated);
          showToast(
            `🧬 Awakened ${liveDino.evolvedSubspeciesName} (${liveDino.evolvedSubspeciesTitle || 'Ancient Awakened'})! Slowly growing into evolved sub-species...`
          );
        }
      }
      if (targetId) {
        const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', 'evolve_subspecies', seq);
        rpcSendServerAction(simId, viewerName, targetId, 'evolve_subspecies', 'tap', seq, {
          actionKey,
          evolvedSubspeciesId,
          targetZone: evolvedSubspeciesId,
        });
      }
      setShowSpiritEvolutionPopup(false);
    },
    [gameState, getEffectiveHandle, showToast, simId]
  );

  const [showAncientSkillTreeModal, setShowAncientSkillTreeModal] = useState(false);
  const [skillTreeBranchFilter, setSkillTreeBranchFilter] = useState<
    'recommended' | 'all' | 'nest' | 'roar' | 'combat' | 'evolution'
  >('recommended');

  const handleUnlockAncientSkill = useCallback(
    (skillId: string) => {
      const st = gameState.current;
      const targetId = dinoSnapshotRef.current?.id || controlledDinoIdRef.current;
      const liveDino = st?.dinos?.find((d) => d.id === targetId && d.health > 0 && !d.dead);
      const viewerName = getEffectiveHandle();
      const seq = rpcSeqRef.current++;

      if (liveDino && st) {
        const res = unlockAncientSkill(st, liveDino, skillId);
        if (res.ok && res.skill) {
          const updated = { ...liveDino };
          dinoSnapshotRef.current = updated;
          setDinoSnapshot(updated);
          setIsObjectivesMinimized(false);
          showToast(
            `${res.skill.icon} Unlocked [${res.skill.name}]! New Nest Objective active: ${res.skill.nestObjective.label}`
          );
        } else if (res.reason) {
          showToast(`⚠️ ${res.reason}`);
          return;
        }
      }
      if (targetId) {
        const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', 'unlock_ancient_skill', seq);
        rpcSendServerAction(simId, viewerName, targetId, 'unlock_ancient_skill', 'tap', seq, {
          actionKey,
          skillId,
          targetZone: skillId,
        });
      }
    },
    [gameState, getEffectiveHandle, showToast, simId]
  );

  const handleTriggerVocalRelayReport = () => {
    const curDino = dinoSnapshotRef.current;
    const targetId = curDino?.id || controlledDinoIdRef.current;
    if (!targetId) return;
    const now = Date.now();
    // Immediately clear discovered objective state locally so the Vocalize action is removed right away
    const st = gameState.current;
    const liveDino = st?.dinos?.find((d) => d.id === targetId && d.health > 0 && !d.dead);
    if (liveDino) {
      liveDino.discoveredWaterPos = undefined;
      liveDino.discoveredFoodPos = undefined;
      liveDino.lastVocalRelayMs = now;
    }
    if (dinoSnapshotRef.current) {
      const updated = {
        ...dinoSnapshotRef.current,
        discoveredWaterPos: undefined,
        discoveredFoodPos: undefined,
        lastVocalRelayMs: now,
      };
      dinoSnapshotRef.current = updated;
      setDinoSnapshot(updated);
    }
    const viewerName = getEffectiveHandle();
    const seq = rpcSeqRef.current++;
    const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', 'vocal_relay_report', seq);
    rpcSendServerAction(simId, viewerName, targetId, 'vocal_relay_report', 'tap', seq, { actionKey });
    showToast('📢 Vocalized Discovery to Matriarch! (+5% Nest EXP)');
  };

  const handleTriggerMudWallow = () => {
    const curDino = dinoSnapshotRef.current;
    const targetId = curDino?.id || controlledDinoIdRef.current;
    if (!targetId) return;
    const viewerName = getEffectiveHandle();
    const seq = rpcSeqRef.current++;
    const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', 'mud_wallow', seq);
    rpcSendServerAction(simId, viewerName, targetId, 'mud_wallow', 'tap', seq, { actionKey });
    showToast('🟫 Wallowing in Mud! Scent Plumes Masked for 30s.');
  };

  // Action Button Tap & Hold Execution (strictly uses local monotonic Date.now() for cooldowns)
  const triggerDinoAction = useCallback(
    (btn: ActionButtonConfig, mode: 'tap' | 'hold') => {
      const now = Date.now();
      const cdEntry = cooldownsRef.current[btn.id];
      if (cdEntry && cdEntry.until > now) return;

      const curDino = dinoSnapshotRef.current;
      const curStam = curDino?.stamina ?? 100;
      const reqStam = mode === 'hold' ? btn.minStaminaHold || 0 : btn.minStaminaTap || 0;
      const isChargedHeavyRelease =
        btn.id === 'attack' && mode === 'hold' && holdTriggeredRef.current;
      if (!isChargedHeavyRelease && reqStam > 0 && curStam < reqStam) {
        showToast('Stamina too low! Hold CROUCH to Nap and recover.');
        return;
      }

      if (btn.id === 'interact' && targetContext.interactDisabled) {
        showToast(targetContext.interactSubLabel || 'Already Full!');
        return;
      }

      if (btn.id === 'dash' && curDino?.anatomicalDamage?.limbFractured) {
        showToast('Broken Bone! Hold CROUCH to Nap and heal bone fracture.');
        return;
      }

      if (
        (btn.id === 'crouch' || btn.id === 'crouch_nap') &&
        mode === 'hold' &&
        curDino?.lastCombatTime &&
        getServerNow(gameState.current) - curDino.lastCombatTime < 3000
      ) {
        showToast('Cannot Nap while in active combat!');
        return;
      }

      const rawDuration = mode === 'hold' ? btn.holdCooldownMs : btn.tapCooldownMs;
      const duration = Math.max(250, Math.min(4500, rawDuration || 800));
      const actionId = mode === 'hold' ? btn.holdActionId : btn.tapActionId;

      setNowTick(now);
      setCooldowns((prev) => {
        const next = {
          ...prev,
          [btn.id]: { until: now + duration, duration, lastType: mode },
        };
        cooldownsRef.current = next;
        return next;
      });

      const targetId = curDino?.id || controlledDinoIdRef.current;
      if (!targetId) return;

      // Optimistic local state update + stance lock for Crouch & Nap so in-flight snapshots never revert toggle
      const st = gameState.current;
      const liveDino = st?.dinos?.find((d) => d && d.id === targetId && d.health > 0 && !d.dead);
      if (!liveDino && (!curDino || curDino.dead || (curDino.health ?? 0) <= 0)) {
        return;
      }
      const viewerName = getEffectiveHandle();
      const seq = rpcSeqRef.current++;
      const actionKey = buildDeterministicActionKey(viewerName, 'playerAction', actionId, seq);
      const preActionX = liveDino?.x ?? curDino?.x;
      const preActionY = liveDino?.y ?? curDino?.y;
      const preActionHeading = liveDino?.heading ?? curDino?.heading ?? 0;
      const extraDetails: Record<string, any> = {
        actionKey,
        clientX: typeof preActionX === 'number' ? Number(preActionX.toFixed(3)) : undefined,
        clientY: typeof preActionY === 'number' ? Number(preActionY.toFixed(3)) : undefined,
        heading: typeof preActionHeading === 'number' ? Number(preActionHeading.toFixed(4)) : undefined,
      };
      if (liveDino) {
        (liveDino as any).localActionLockUntil = now + 750;
        (liveDino as any).localActionSeq = seq;
      }

      if (actionId === 'crouch_toggle') {
        const isPteroPawn = (liveDino?.subspecies || curDino?.subspecies || selectedSubspecies) === 'Pterodactylus';
        const wasSleeping = Boolean(
          liveDino?.isNapping ||
            liveDino?.state === 'sleeping' ||
            curDino?.isNapping ||
            curDino?.state === 'sleeping'
        );

        if (isPteroPawn) {
          const curFlying = Boolean(
            (liveDino as any)?.isFlying ??
              (curDino as any)?.isFlying ??
              (!Boolean(liveDino?.isCrouchWalking ?? curDino?.isCrouchWalking) &&
                ((liveDino?.flightAltitude ?? curDino?.flightAltitude ?? 0) > 6))
          );
          const nextFly = wasSleeping ? false : !curFlying;
          const curStm = liveDino?.stamina ?? curDino?.stamina ?? 100;
          if (nextFly && (curStm < 12 || liveDino?.isExhausted || curDino?.isExhausted)) {
            showToast('Not enough Stamina to take off! Walk or Hold to Nap and recover Stamina.');
            return;
          }
          const nextCrouch = !nextFly;
          extraDetails.forceCrouchState = nextCrouch;
          extraDetails.forceFlyState = nextFly;
          if (liveDino) {
            liveDino.isNapping = false;
            liveDino.napDurationTicks = 0;
            liveDino.sleepTimer = 0;
            (liveDino as any).isFlying = nextFly;
            liveDino.isCrouchWalking = nextCrouch;
            liveDino.isLowerCoG = nextCrouch;
            if (nextFly) {
              liveDino.stamina = Math.max(0, (liveDino.stamina ?? 100) - 10);
              (liveDino as any).takeoffGraceUntil = now + 1800;
              const launchSpd = Math.max(0.022, Math.hypot(liveDino.vx || 0, liveDino.vy || 0));
              liveDino.vx = Math.cos(liveDino.heading || 0) * launchSpd;
              liveDino.vy = Math.sin(liveDino.heading || 0) * launchSpd;
              liveDino.flightAltitude = Math.max(12, liveDino.flightAltitude || 12);
            } else {
              (liveDino as any).takeoffGraceUntil = 0;
              liveDino.isPlayerRunning = false;
              liveDino.runMomentum = 0;
            }
            if (liveDino.state === 'sleeping') liveDino.state = 'idle';
            (liveDino as any).localStanceLockUntil = now + 650;
          }
          if (dinoSnapshotRef.current) {
            const updatedSnap = {
              ...dinoSnapshotRef.current,
              isNapping: false,
              isFlying: nextFly,
              isCrouchWalking: nextCrouch,
              isLowerCoG: nextCrouch,
              stamina: nextFly
                ? Math.max(0, (dinoSnapshotRef.current.stamina ?? 100) - 10)
                : dinoSnapshotRef.current.stamina,
              flightAltitude: nextFly
                ? Math.max(12, dinoSnapshotRef.current.flightAltitude || 12)
                : 0,
              state:
                dinoSnapshotRef.current.state === 'sleeping' ? 'idle' : dinoSnapshotRef.current.state,
            } as Dino;
            dinoSnapshotRef.current = updatedSnap;
            setDinoSnapshot(updatedSnap);
          }
        } else {
          const nextCrouch = wasSleeping ? false : !Boolean(liveDino?.isCrouchWalking ?? curDino?.isCrouchWalking);
          extraDetails.forceCrouchState = nextCrouch;
          if (liveDino) {
            liveDino.isNapping = false;
            liveDino.napDurationTicks = 0;
            liveDino.sleepTimer = 0;
            liveDino.isCrouchWalking = nextCrouch;
            liveDino.isLowerCoG = nextCrouch;
            if (liveDino.state === 'sleeping') liveDino.state = 'idle';
            (liveDino as any).localStanceLockUntil = now + 650;
          }
          if (dinoSnapshotRef.current) {
            const updatedSnap = {
              ...dinoSnapshotRef.current,
              isNapping: false,
              isCrouchWalking: nextCrouch,
              isLowerCoG: nextCrouch,
              state:
                dinoSnapshotRef.current.state === 'sleeping' ? 'idle' : dinoSnapshotRef.current.state,
            };
            dinoSnapshotRef.current = updatedSnap;
            setDinoSnapshot(updatedSnap);
          }
        }
      } else if (actionId === 'nap_start') {
        const nextNap = true;
        extraDetails.forceNapState = true;
        joyVectorRef.current = { vx: 0, vy: 0 };
        joyActiveRef.current = false;
        lastSentNonZeroMoveRef.current = false;
        setJoystickKnobTransform(0, 0);
        setJoyPos({ x: 0, y: 0 });
        isRunningHoldRef.current = false;
        setIsHoldingRun(false);
        if (liveDino) {
          liveDino.isNapping = nextNap;
          liveDino.napDurationTicks = Math.max(1, liveDino.napDurationTicks || 1);
          liveDino.isCrouchWalking = false;
          liveDino.isLowerCoG = false;
          liveDino.isPlayerRunning = false;
          liveDino.runMomentum = 0;
          liveDino.playerInputVx = 0;
          liveDino.playerInputVy = 0;
          liveDino.vx = 0;
          liveDino.vy = 0;
          (liveDino as any).dashBoostTimer = 0;
          (liveDino as any).isChargingHeavyAttack = false;
          (liveDino as any).heavyAttackCharge = 0;
          liveDino.state = 'sleeping';
          (liveDino as any).localStanceLockUntil = now + 950;
        }
        if (dinoSnapshotRef.current) {
          const updatedSnap = {
            ...dinoSnapshotRef.current,
            isNapping: nextNap,
            isCrouchWalking: false,
            isLowerCoG: false,
            isPlayerRunning: false,
            runMomentum: 0,
            vx: 0,
            vy: 0,
            state: 'sleeping' as const,
          };
          dinoSnapshotRef.current = updatedSnap;
          setDinoSnapshot(updatedSnap);
        }
      } else if (actionId === 'vocal_relay_report') {
        // Immediately remove vocal action on local state when triggered via Roar button
        if (liveDino) {
          liveDino.discoveredWaterPos = undefined;
          liveDino.discoveredFoodPos = undefined;
          liveDino.lastVocalRelayMs = now;
        }
        if (dinoSnapshotRef.current) {
          const updatedSnap = {
            ...dinoSnapshotRef.current,
            discoveredWaterPos: undefined,
            discoveredFoodPos: undefined,
            lastVocalRelayMs: now,
          };
          dinoSnapshotRef.current = updatedSnap;
          setDinoSnapshot(updatedSnap);
        }
      } else if (actionId === 'dash_light') {
        const curHeading = liveDino?.heading ?? curDino?.heading ?? 0;
        const pvx = liveDino?.playerInputVx ?? 0;
        const pvy = liveDino?.playerInputVy ?? 0;
        const inputMag = Math.hypot(pvx, pvy);
        const dashHeading = inputMag > 0.04 ? Math.atan2(pvy, pvx) : curHeading;
        const ambushCharge = Math.max(
          0,
          Math.min(1.0, liveDino?.ambushCharge ?? curDino?.ambushCharge ?? 0)
        );
        const dashDist = 1.15 + ambushCharge * 0.35;
        const dashStaminaCost = Math.max(3, Math.round(12 * (1 - ambushCharge * 0.75)));
        const sprintDiscount = ambushCharge > 0.04 ? Number((ambushCharge * 0.80).toFixed(3)) : 0;
        const sprintTicks = ambushCharge > 0.04 ? Math.round(180 + ambushCharge * 300) : 0;
        const baseX = liveDino?.x ?? curDino?.x ?? 60;
        const baseY = liveDino?.y ?? curDino?.y ?? 60;
        let nextX = Math.max(1.5, Math.min(GRID_SIZE - 1.5, baseX + Math.cos(dashHeading) * dashDist));
        let nextY = Math.max(1.5, Math.min(GRID_SIZE - 1.5, baseY + Math.sin(dashHeading) * dashDist));

        if (liveDino) {
          const burstSpd = 0.048 + ambushCharge * 0.014;
          liveDino.vx = Math.cos(dashHeading) * burstSpd;
          liveDino.vy = Math.sin(dashHeading) * burstSpd;
          if (!liveDino.isRotationLocked) {
            liveDino.heading = dashHeading;
            liveDino.gazeHeading = dashHeading;
            liveDino.facing = Math.cos(dashHeading) >= 0 ? 1 : -1;
          }
          liveDino.isNapping = false;
          liveDino.napDurationTicks = 0;
          liveDino.sleepTimer = 0;
          liveDino.isCrouchWalking = false;
          liveDino.isLowerCoG = false;
          liveDino.isBackingUp = false;
          liveDino.ambushCharge = 0;
          if (sprintTicks > 0) {
            liveDino.ambushStaminaDiscount = sprintDiscount;
            liveDino.ambushSprintTimer = sprintTicks;
          }
          liveDino.state = 'running';
          liveDino.runMomentum = Math.min(
            1.0,
            Math.max(0.75, (liveDino.runMomentum || 0) + 0.45 + ambushCharge * 0.35)
          );

          // Step forward in collision-checked sub-steps so a dash never clips inside a ROCK tile, cliff, or tree
          const subSteps = 6;
          const stepDist = dashDist / subSteps;
          const cosH = Math.cos(dashHeading);
          const sinH = Math.sin(dashHeading);
          for (let s = 0; s < subSteps; s++) {
            const candX = Math.max(1.5, Math.min(GRID_SIZE - 1.5, liveDino.x + cosH * stepDist));
            const candY = Math.max(1.5, Math.min(GRID_SIZE - 1.5, liveDino.y + sinH * stepDist));
            const candTile = st?.grid?.[Math.floor(candX)]?.[Math.floor(candY)];
            const isFlyer = liveDino.subspecies === 'Pterodactylus' && (liveDino.flightAltitude || 0) > 6;
            if (
              !isFlyer &&
              candTile &&
              (candTile.type === 'ROCK' || (candTile.type as string) === 'BORDER' || candTile.isSpire)
            ) {
              break;
            }
            liveDino.x = candX;
            liveDino.y = candY;
            if (st) {
              PhysicsEngine.resolveTerrainAndTreeCollisions(liveDino, st.grid, st.trees, st.rocks);
            }
          }
          nextX = liveDino.x;
          nextY = liveDino.y;
          (liveDino as any).serverTargetX = nextX;
          (liveDino as any).serverTargetY = nextY;
          (liveDino as any)._predictionRingBuffer = [];
          (liveDino as any).dashBoostTimer = 0;
          (liveDino as any).localImpulseLockUntil = now + 350;
          (liveDino as any).localStanceLockUntil = now + 650;
          liveDino.stamina = Math.max(0, (liveDino.stamina ?? 100) - dashStaminaCost);
          lastSentNonZeroMoveRef.current = true;
        }
        extraDetails.dashAngle = dashHeading;
        extraDetails.clientX = Number(nextX.toFixed(3));
        extraDetails.clientY = Number(nextY.toFixed(3));
        extraDetails.ambushCharge = Number(ambushCharge.toFixed(3));

        if (dinoSnapshotRef.current) {
          const updatedSnap = {
            ...dinoSnapshotRef.current,
            x: nextX,
            y: nextY,
            heading: dinoSnapshotRef.current.isRotationLocked ? dinoSnapshotRef.current.heading : dashHeading,
            isNapping: false,
            isCrouchWalking: false,
            isLowerCoG: false,
            isBackingUp: false,
            ambushCharge: 0,
            ambushStaminaDiscount:
              sprintTicks > 0 ? sprintDiscount : dinoSnapshotRef.current.ambushStaminaDiscount,
            ambushSprintTimer:
              sprintTicks > 0 ? sprintTicks : dinoSnapshotRef.current.ambushSprintTimer,
            state: 'running' as const,
            runMomentum: Math.min(
              1.0,
              Math.max(0.75, (dinoSnapshotRef.current.runMomentum || 0) + 0.45 + ambushCharge * 0.35)
            ),
            stamina: Math.max(0, (dinoSnapshotRef.current.stamina ?? 100) - dashStaminaCost),
          };
          dinoSnapshotRef.current = updatedSnap;
          setDinoSnapshot(updatedSnap);
        }
      } else if (actionId === 'attack_light' || actionId === 'attack_heavy') {
        const isHeavy = actionId === 'attack_heavy';
        const heldChargeRatio = isHeavy
          ? Math.max(
              0.25,
              Math.min(
                1.0,
                (liveDino as any)?.heavyAttackCharge ||
                  (curDino as any)?.heavyAttackCharge ||
                  0.6
              )
            )
          : 0;
        const stamCost = isHeavy ? Math.max(2, Math.round(6 * (1 - heldChargeRatio * 0.5))) : 6;
        const joyDxNow = joyActiveRef.current ? joyScreenInputRef.current.screenDx : 0;
        extraDetails.joyScreenDx = joyDxNow;
        extraDetails.joyVx = joyVectorRef.current.vx;
        extraDetails.joyVy = joyVectorRef.current.vy;
        if (isHeavy) {
          extraDetails.heavyAttackCharge = Number(heldChargeRatio.toFixed(3));
        }
        if (liveDino) {
          const isTailAttacker =
            liveDino.subspecies === 'Stegosaurus' || liveDino.subspecies === 'Ankylosaurus';
          const baseHeading =
            typeof liveDino.heading === 'number'
              ? liveDino.heading
              : liveDino.facing === -1
                ? Math.PI
                : 0;
          const dSize = Math.max(0.45, Math.min(1.65, liveDino.size || 0.85));
          const originOffset = dSize * 0.36;
          const strikeBoneType: 'head' | 'tail' = isTailAttacker ? 'tail' : 'head';
          const attackOriginX = isTailAttacker
            ? liveDino.x - Math.cos(baseHeading) * originOffset
            : liveDino.x + Math.cos(baseHeading) * originOffset;
          const attackOriginY = isTailAttacker
            ? liveDino.y - Math.sin(baseHeading) * originOffset
            : liveDino.y + Math.sin(baseHeading) * originOffset;
          const baseBack = Math.atan2(Math.sin(baseHeading + Math.PI), Math.cos(baseHeading + Math.PI));
          const attackAimAngle = isTailAttacker
            ? Math.atan2(
                Math.sin(baseBack - joyDxNow * (Math.PI * 0.52)),
                Math.cos(baseBack - joyDxNow * (Math.PI * 0.52))
              )
            : baseHeading;
          const attackConeFovRad = isHeavy
            ? isTailAttacker
              ? Math.PI * (0.82 + heldChargeRatio * 0.22)
              : Math.PI * 0.72
            : isTailAttacker
              ? Math.PI * 0.72
              : Math.PI * 0.66;
          const reachTiles = isTailAttacker
            ? isHeavy
              ? 1.55 + heldChargeRatio * 0.35
              : 1.35
            : isHeavy
              ? 1.2 + heldChargeRatio * 0.25
              : 1.0;

          (liveDino as any).isChargingHeavyAttack = false;
          (liveDino as any).heavyAttackCharge = 0;
          liveDino.state = 'attacking';
          liveDino.attackCooldown = Math.max(liveDino.attackCooldown || 0, isHeavy ? 32 : 18);
          liveDino.stamina = Math.max(0, (liveDino.stamina ?? 100) - stamCost);
          liveDino.attackAimAngle = attackAimAngle;
          liveDino.lastAttackCone = {
            originX: attackOriginX,
            originY: attackOriginY,
            angle: attackAimAngle,
            fovRad: attackConeFovRad,
            reachTiles,
            boneType: strikeBoneType,
            isHeavy,
            startedAt: now,
            expiresAt: now + (isHeavy ? 680 : 480),
          };
        }
        if (dinoSnapshotRef.current) {
          const updatedSnap = {
            ...dinoSnapshotRef.current,
            state: 'attacking' as const,
            attackCooldown: isHeavy ? 28 : 18,
            stamina: Math.max(0, (dinoSnapshotRef.current.stamina ?? 100) - stamCost),
            attackAimAngle: liveDino?.attackAimAngle,
            lastAttackCone: liveDino?.lastAttackCone,
          };
          dinoSnapshotRef.current = updatedSnap;
          setDinoSnapshot(updatedSnap);
        }
      } else if (
        actionId === 'roar_light' ||
        actionId === 'roar_heavy' ||
        actionId === 'sniff_light' ||
        actionId === 'sniff_heavy'
      ) {
        const stamCost =
          actionId === 'roar_heavy' ? 18 : actionId === 'roar_light' ? 10 : actionId === 'sniff_heavy' ? 6 : 3;
        const isSniff = actionId === 'sniff_light' || actionId === 'sniff_heavy';
        const calorieDurationMs = actionId === 'sniff_heavy' ? 60000 : 45000;
        if (isSniff && st) {
          (st as any).sniffActiveUntil = now + 10000;
          (st as any).sniffCalorieRevealUntil = now + calorieDurationMs;
          (st as any).sniffCalorieOrigin = {
            x: liveDino?.x ?? curDino?.x ?? 60,
            y: liveDino?.y ?? curDino?.y ?? 60,
            radius: actionId === 'sniff_heavy' ? 50 : 42,
          };
          if (st.activeSenses) st.activeSenses.smell = true;
        }
        if (liveDino) {
          liveDino.stamina = Math.max(0, (liveDino.stamina ?? 100) - stamCost);
          if (isSniff) {
            liveDino.sniffActiveUntil = now + 10000;
            (liveDino as any).sniffCalorieRevealUntil = now + calorieDurationMs;
          }
        }
        if (dinoSnapshotRef.current) {
          const updatedSnap = {
            ...dinoSnapshotRef.current,
            stamina: Math.max(0, (dinoSnapshotRef.current.stamina ?? 100) - stamCost),
            ...(isSniff
              ? {
                  sniffActiveUntil: now + 10000,
                  sniffCalorieRevealUntil: now + calorieDurationMs,
                }
              : {}),
          };
          dinoSnapshotRef.current = updatedSnap;
          setDinoSnapshot(updatedSnap);
        }
      } else if (
        (actionId === 'interact_light' || actionId === 'interact_heavy') &&
        targetContext.interactMode === 'drink'
      ) {
        extraDetails.preferredInteractMode = 'drink';
        if (liveDino) {
          liveDino.state = 'drinking';
          (liveDino as any).lastDrinkFxUntil = now + 950;
          liveDino.thirst = Math.min(100, (liveDino.thirst ?? 50) + 42);
          liveDino.stamina = Math.min(liveDino.maxStamina || 100, (liveDino.stamina ?? 60) + 12);
        }
        if (dinoSnapshotRef.current) {
          const updatedSnap = {
            ...dinoSnapshotRef.current,
            state: 'drinking' as const,
            thirst: Math.min(100, (dinoSnapshotRef.current.thirst ?? 50) + 42),
            stamina: Math.min(dinoSnapshotRef.current.maxStamina || 100, (dinoSnapshotRef.current.stamina ?? 60) + 12),
          };
          dinoSnapshotRef.current = updatedSnap;
          setDinoSnapshot(updatedSnap);
        }
      } else if (
        (actionId === 'interact_light' || actionId === 'interact_heavy') &&
        targetContext.interactMode !== 'drink'
      ) {
        const effectiveMode =
          targetContext.isAtHomeNest && liveDino?.carriedCorpse
            ? 'feed_nest'
            : actionId === 'interact_heavy' && !liveDino?.carriedCorpse && targetContext.nearFood
              ? 'grab_food'
              : targetContext.interactMode;
        extraDetails.preferredInteractMode = effectiveMode;
        if (liveDino) {
          liveDino.state = 'eating';
          (liveDino as any).isGrazing = true;
          const missingH = Math.max(0, 100 - (liveDino.hunger ?? 50));
          if (effectiveMode === 'feed_nest' && liveDino.carriedCorpse) {
            liveDino.carriedCorpse = undefined;
          } else if (effectiveMode === 'eat_held' && liveDino.carriedCorpse && liveDino.carriedCorpse.calories > 0 && missingH >= 1) {
            const biteCal = Math.max(1, Math.round(Math.min(liveDino.carriedCorpse.calories, 35, Math.ceil(missingH))));
            const remCal = Math.max(0, Math.round(liveDino.carriedCorpse.calories - biteCal));
            liveDino.hunger = Math.min(100, (liveDino.hunger ?? 50) + biteCal);
            if (remCal <= 0) {
              liveDino.carriedCorpse = undefined;
            } else {
              liveDino.carriedCorpse = {
                ...liveDino.carriedCorpse,
                calories: remCal,
              };
            }
          } else if (effectiveMode === 'eat' && targetContext.nearFood && missingH >= 1) {
            let biteCal = Math.max(1, Math.round(Math.min(35, Math.ceil(missingH))));
            if (st && Array.isArray(st.prey) && (liveDino.species === 'carnivore' || liveDino.subspecies === 'Spinosaurus' || liveDino.species === 'piscivore')) {
              const isSpino = liveDino.subspecies === 'Spinosaurus';
              let bestIdx = -1;
              let bestD = 999;
              for (let i = 0; i < st.prey.length; i++) {
                const p = st.prey[i];
                if (!p || p.calories < 1 || p.isRotten || p.isSpoiled || (p.decayTicks || 0) >= 10800) continue;
                const isMeat = !p.foodCategory || p.foodCategory === 'meat';
                const canEat = liveDino.species === 'carnivore' ? isMeat : (p.foodCategory === 'fish' || (isSpino && isMeat));
                if (!canEat) continue;
                const d = Math.hypot(p.x - liveDino.x, p.y - liveDino.y);
                if (d <= 2.4 && d < bestD) {
                  bestD = d;
                  bestIdx = i;
                }
              }
              if (bestIdx !== -1) {
                const p = st.prey[bestIdx];
                biteCal = Math.max(1, Math.round(Math.min(p.calories, 35, Math.ceil(missingH))));
                p.calories = Math.max(0, Math.round(p.calories - biteCal));
                if (p.calories <= 0.8) {
                  st.prey.splice(bestIdx, 1);
                }
              }
            }
            liveDino.hunger = Math.min(100, (liveDino.hunger ?? 50) + biteCal);
          }
        }
        if (dinoSnapshotRef.current) {
          const updatedSnap = {
            ...dinoSnapshotRef.current,
            state: 'eating' as const,
            hunger: liveDino ? liveDino.hunger : dinoSnapshotRef.current.hunger,
            carriedCorpse: liveDino ? liveDino.carriedCorpse : dinoSnapshotRef.current.carriedCorpse,
          };
          dinoSnapshotRef.current = updatedSnap;
          setDinoSnapshot(updatedSnap);
        }
      }

      pendingActionHandshakeRef.current = btn.id;
      setPendingActionHandshake(btn.id);
      const handshakeSafetyTimer = setTimeout(() => {
        if (pendingActionHandshakeRef.current === btn.id) {
          pendingActionHandshakeRef.current = null;
          setPendingActionHandshake(null);
        }
      }, 650);
      rpcSendServerAction(simId, viewerName, targetId, actionId, mode, seq, {
        ...extraDetails,
        handshakeId: actionKey,
      }).finally(() => {
        clearTimeout(handshakeSafetyTimer);
        if (pendingActionHandshakeRef.current === btn.id) {
          pendingActionHandshakeRef.current = null;
          setPendingActionHandshake(null);
        }
      });

      const activeEggRef = liveDino || curDino;
      if (activeEggRef?.isEggStage || activeEggRef?.growthStage === 'egg') {
        const remT = Math.max(0, activeEggRef?.eggIncubationTicks ?? 1800);
        const maxT = Math.max(1, activeEggRef?.eggMaxTicks || 2400);
        const pct = Math.min(100, Math.max(0, Math.round(((maxT - remT) / maxT) * 100)));
        showToast(
          pct >= 50
            ? `🥚 Wriggling inside Matriarch Egg at Nest (${pct}% incubated — cracking shell!)`
            : `🥚 Incubating inside Matriarch Egg at Nest (${pct}% — Wriggle unlocks at 50%!)`
        );
      } else {
        showToast(
          mode === 'hold'
            ? `${btn.holdTitle.replace('Hold: ', '')}`
            : `${btn.tapTitle.replace('Tap: ', '')}`
        );
      }
    },
    [gameState, simId, showToast, targetContext, getEffectiveHandle, selectedSubspecies]
  );

  const handleActionPointerDown = (btn: ActionButtonConfig, e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const now = Date.now();
    const cdEntry = cooldownsRef.current[btn.id];
    if (cdEntry && cdEntry.until > now) return;

    if (btn.disabledReason) {
      showToast(btn.disabledReason);
      return;
    }

    if (holdingButtonRef.current === btn.id) {
      holdingButtonRef.current = null;
    }
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }

    holdingButtonRef.current = btn.id;
    setHoldingButtonId(btn.id);
    setHoldProgress(0);
    holdStartRef.current = performance.now();
    holdTriggeredRef.current = false;
    holdConsumedByImpactRef.current = false;

    const updateCharge = () => {
      if (holdingButtonRef.current !== btn.id) return;
      const curSnap = dinoSnapshotRef.current;
      if (!curSnap || curSnap.dead || (curSnap.health ?? 0) <= 0 || showVaultModalRef.current) {
        holdingButtonRef.current = null;
        setHoldingButtonId(null);
        setHoldProgress(0);
        return;
      }
      const elapsed = performance.now() - holdStartRef.current;

      // Special handling for ATTACK button:
      // - If carrying food OR standing near food without an enemy, holding ATTACK for HOLD_THRESHOLD_MS immediately grabs/drops food!
      // - Otherwise, holding (>= 200ms) charges Heavy Attack (`isChargingHeavyAttack = true`), building charge meter
      //   and automatically biting & initiating grab upon impacting a target within 1 tile!
      if (btn.id === 'attack') {
        const st = gameState.current;
        const targetId = dinoSnapshotRef.current?.id || controlledDinoIdRef.current;
        const liveDino = st?.dinos?.find((d) => d && d.id === targetId && d.health > 0 && !d.dead);
        const isFoodGrabOrDropHold =
          Boolean(liveDino?.carriedCorpse || curSnap.carriedCorpse) ||
          (targetContext.nearFood && !targetContext.nearEnemy);

        if (isFoodGrabOrDropHold) {
          const pct = Math.min(100, (elapsed / HOLD_THRESHOLD_MS) * 100);
          setHoldProgress(pct);
          if (elapsed >= HOLD_THRESHOLD_MS && !holdTriggeredRef.current) {
            holdTriggeredRef.current = true;
            holdConsumedByImpactRef.current = true;
            holdingButtonRef.current = null;
            setHoldingButtonId(null);
            setHoldProgress(0);
            triggerDinoAction(btn, 'hold');
            return;
          }
          if (!holdTriggeredRef.current) {
            holdRafRef.current = requestAnimationFrame(updateCharge);
          }
          return;
        }

        if (elapsed >= 200) {
          if (!holdTriggeredRef.current) {
            holdTriggeredRef.current = true;
            if (liveDino) {
              (liveDino as any).isChargingHeavyAttack = true;
              (liveDino as any).heavyAttackCharge = 0.25;
            }
            const viewerName = getEffectiveHandle();
            if (targetId) {
              const seq = rpcSeqRef.current++;
              const actionKey = buildDeterministicActionKey(
                viewerName,
                'playerAction',
                'charge_heavy_start',
                seq
              );
              rpcSendServerAction(simId, viewerName, targetId, 'charge_heavy_start', 'hold', seq, {
                actionKey,
              });
            }
            const isTail =
              (liveDino?.subspecies || curSnap.subspecies) === 'Stegosaurus' ||
              (liveDino?.subspecies || curSnap.subspecies) === 'Ankylosaurus';
            showToast(
              isTail
                ? 'Holding Heavy Tail Swing! Aim with joystick & release (or drain stamina) to unleash!'
                : 'Holding Heavy Strike! Release button (or drain stamina) to unleash!'
            );
          }

          const rawChargeRatio = Math.max(0.25, Math.min(1.0, (elapsed - 200) / 1100));
          // Modulate visual hold bar gently when held past full 100% charge
          const overchargeElapsed = Math.max(0, elapsed - 1300);
          const chargePct =
            overchargeElapsed > 0
              ? Math.round(92 + Math.sin(overchargeElapsed * 0.012) * 8)
              : Math.min(100, Math.round(rawChargeRatio * 100));

          if (liveDino) {
            (liveDino as any).isChargingHeavyAttack = true;
            (liveDino as any).heavyAttackCharge = rawChargeRatio;
            // Drain stamina continuously while holding heavy attack windup
            liveDino.stamina = Math.max(0, (liveDino.stamina ?? 100) - 0.095);
            const isTailAttacker =
              liveDino.subspecies === 'Stegosaurus' || liveDino.subspecies === 'Ankylosaurus';
            const baseHeading =
              typeof liveDino.heading === 'number'
                ? liveDino.heading
                : liveDino.facing === -1
                  ? Math.PI
                  : 0;
            const joyDxNow = joyActiveRef.current ? joyScreenInputRef.current.screenDx : 0;
            if (isTailAttacker) {
              const baseBack = Math.atan2(
                Math.sin(baseHeading + Math.PI),
                Math.cos(baseHeading + Math.PI)
              );
              liveDino.attackAimAngle = Math.atan2(
                Math.sin(baseBack - joyDxNow * (Math.PI * 0.52)),
                Math.cos(baseBack - joyDxNow * (Math.PI * 0.52))
              );
            } else {
              liveDino.attackAimAngle = baseHeading;
            }
          }

          const curChargeStamina = liveDino?.stamina ?? curSnap.stamina ?? 100;
          if (curChargeStamina <= 2 || Boolean(liveDino?.grabTargetId)) {
            holdConsumedByImpactRef.current = true;
            holdingButtonRef.current = null;
            setHoldingButtonId(null);
            setHoldProgress(0);
            if (liveDino?.grabTargetId) {
              showToast('JAW LOCK ENGAGED! Tap SHAKE or RIP FLESH!');
            } else {
              showToast('Stamina depleted from holding charge — Heavy Attack Unleashed!');
              triggerDinoAction(btn, 'hold');
            }
            return;
          }

          setHoldProgress(chargePct);
          holdRafRef.current = requestAnimationFrame(updateCharge);
          return;
        } else {
          setHoldProgress(Math.min(100, (elapsed / 200) * 100));
          holdRafRef.current = requestAnimationFrame(updateCharge);
          return;
        }
      }

      const pct = Math.min(100, (elapsed / HOLD_THRESHOLD_MS) * 100);
      setHoldProgress(pct);

      if (elapsed >= HOLD_THRESHOLD_MS && !holdTriggeredRef.current) {
        holdTriggeredRef.current = true;
        // Special handling for RUN / DASH button: Holding continuously runs until released!
        if (btn.id === 'dash') {
          if (dinoSnapshotRef.current?.anatomicalDamage?.limbFractured) {
            showToast('Broken Bone! Cannot run until healed by Napping.');
            holdingButtonRef.current = null;
            setHoldingButtonId(null);
            setHoldProgress(0);
            return;
          }
          if ((dinoSnapshotRef.current?.stamina ?? 100) < 10) {
            showToast('Stamina too low to Run!');
            holdingButtonRef.current = null;
            setHoldingButtonId(null);
            setHoldProgress(0);
            return;
          }
          isRunningHoldRef.current = true;
          setIsHoldingRun(true);
          const stNow = gameState.current;
          const targetIdNow = dinoSnapshotRef.current?.id || controlledDinoIdRef.current;
          const liveDinoNow = stNow?.dinos?.find((d) => d.id === targetIdNow && d.health > 0 && !d.dead);
          const curCharge = Math.max(
            0,
            Math.min(1.0, liveDinoNow?.ambushCharge ?? dinoSnapshotRef.current?.ambushCharge ?? 0)
          );
          if (liveDinoNow) {
            liveDinoNow.isCrouchWalking = false;
            liveDinoNow.isLowerCoG = false;
            (liveDinoNow as any).localStanceLockUntil = Date.now() + 650;
            if (curCharge > 0.04) {
              liveDinoNow.ambushStaminaDiscount = Number((curCharge * 0.80).toFixed(3));
              liveDinoNow.ambushSprintTimer = Math.round(180 + curCharge * 300);
              liveDinoNow.ambushCharge = 0;
            }
          }
          if (curCharge > 0.04) {
            const discPct = Math.round(curCharge * 80);
            showToast(`⚡ Ambush Sprint! Exited Crouch · -${discPct}% Running Stamina Usage!`);
          } else {
            showToast('Running (Release to Walk · Velocity boosts Attack impact!)');
          }
          return;
        }

        holdingButtonRef.current = null;
        setHoldingButtonId(null);
        setHoldProgress(0);
        triggerDinoAction(btn, 'hold');
        return;
      }
      if (!holdTriggeredRef.current) {
        holdRafRef.current = requestAnimationFrame(updateCharge);
      }
    };
    holdRafRef.current = requestAnimationFrame(updateCharge);
  };

  const handleActionPointerUp = (btn: ActionButtonConfig, e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const wasHoldingThis = holdingButtonRef.current === btn.id;
    if (!wasHoldingThis && !(btn.id === 'dash' && isRunningHoldRef.current) && !(btn.id === 'attack' && holdConsumedByImpactRef.current)) {
      return;
    }
    holdingButtonRef.current = null;

    if (holdRafRef.current) {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    if (btn.id === 'dash' && isRunningHoldRef.current) {
      isRunningHoldRef.current = false;
      setIsHoldingRun(false);
      setHoldingButtonId(null);
      setHoldProgress(0);
      return;
    }
    if (btn.id === 'attack') {
      const st = gameState.current;
      const targetId = dinoSnapshotRef.current?.id || controlledDinoIdRef.current;
      const liveDino = st?.dinos?.find((d) => d.id === targetId && d.health > 0 && !d.dead);
      if (holdConsumedByImpactRef.current) {
        // Already auto-struck on charge impact — do NOT fire a duplicate heavy attack on release!
        holdConsumedByImpactRef.current = false;
        if (liveDino) {
          (liveDino as any).isChargingHeavyAttack = false;
          (liveDino as any).heavyAttackCharge = 0;
        }
      } else if (holdTriggeredRef.current) {
        // Was holding Heavy Attack Charge and released: execute single heavy strike/grab once
        if (liveDino) {
          (liveDino as any).isChargingHeavyAttack = false;
        }
        triggerDinoAction(btn, 'hold');
      } else if (wasHoldingThis) {
        // Crisp Fast Tap Attack (NO grab)
        if (liveDino) {
          (liveDino as any).isChargingHeavyAttack = false;
          (liveDino as any).heavyAttackCharge = 0;
        }
        triggerDinoAction(btn, 'tap');
      }
      setHoldingButtonId(null);
      setHoldProgress(0);
      return;
    }
    if (!holdTriggeredRef.current && wasHoldingThis) {
      triggerDinoAction(btn, 'tap');
    }
    setHoldingButtonId(null);
    setHoldProgress(0);
  };

  const hpPct = dinoSnapshot
    ? Math.min(100, Math.max(0, Math.round(((dinoSnapshot.health || 0) / Math.max(1, dinoSnapshot.maxHealth || 100)) * 100)))
    : 100;
  const stmPct = dinoSnapshot
    ? Math.min(100, Math.max(0, Math.round(((dinoSnapshot.stamina ?? 100) / Math.max(1, dinoSnapshot.maxStamina || 100)) * 100)))
    : 100;
  const foodPct = dinoSnapshot ? Math.min(100, Math.max(0, Math.round(dinoSnapshot.hunger || 0))) : 80;
  const waterPct = dinoSnapshot ? Math.min(100, Math.max(0, Math.round(dinoSnapshot.thirst || 0))) : 80;
  const currentSize = dinoSnapshot?.size || 0.38;
  const isElderTitan = dinoSnapshot?.tier === 'elder' || dinoSnapshot?.tier === 'ancient';
  const isGrappling = Boolean(dinoSnapshot?.grabTargetId);

  // Build dynamic Context-Sensitive Action Buttons:
  // - ATTACK button: Tap = Strike, Hold = Grab whatever is targeted!
  // - INTERACT button: Changes to DRINK (near water), EAT (near food), or FEED NEST (holding food at nest)!
  const interactIcon =
    targetContext.interactMode === 'drink' ? (
      <Droplets size={15} />
    ) : (
      <Beef size={15} />
    );
  const interactColorClass =
    targetContext.interactMode === 'drink'
      ? 'from-sky-500/45 to-blue-950/55 text-white'
      : targetContext.interactMode === 'eat' ||
        targetContext.interactMode === 'eat_held' ||
        targetContext.interactMode === 'feed_nest'
      ? 'from-emerald-500/50 to-teal-950/60 text-white'
      : 'from-slate-700/40 to-slate-950/50 text-slate-200';
  const interactBorderClass =
    targetContext.interactMode === 'drink'
      ? 'border-sky-400/65 shadow-sky-500/20'
      : targetContext.interactMode === 'eat' ||
        targetContext.interactMode === 'eat_held' ||
        targetContext.interactMode === 'feed_nest'
      ? 'border-emerald-400/65 shadow-emerald-500/20'
      : 'border-white/20';

  const isNappingNow = Boolean(dinoSnapshot?.isNapping || dinoSnapshot?.state === 'sleeping');
  const isCrouchingNow = Boolean(dinoSnapshot?.isCrouchWalking);
  const hasBrokenBone = Boolean(dinoSnapshot?.anatomicalDamage?.limbFractured);
  const runMomPct = Math.round((dinoSnapshot?.runMomentum || 0) * 100);

  const isChargingHeavy = Boolean((dinoSnapshot as any)?.isChargingHeavyAttack);
  const heavyChargePct = Math.round(((dinoSnapshot as any)?.heavyAttackCharge || 0) * 100);

  const interactButtonConfig: ActionButtonConfig = {
    id: 'interact',
    label: `${targetContext.interactLabel} [E]`,
    tapTitle: targetContext.interactSubLabel,
    holdTitle: targetContext.interactSubLabel,
    tapActionId: 'interact_light',
    holdActionId: 'interact_heavy',
    tapCooldownMs: 1100,
    holdCooldownMs: 1400,
    colorClass:
      targetContext.interactMode === 'drink'
        ? 'bg-sky-600/80 hover:bg-sky-500/85 text-white'
        : 'bg-emerald-600/80 hover:bg-emerald-500/85 text-white',
    borderClass:
      targetContext.interactMode === 'drink'
        ? 'border-sky-300/80 shadow-sky-500/30'
        : 'border-emerald-300/80 shadow-emerald-500/30',
    icon: interactIcon,
    disabledReason: targetContext.interactDisabled ? targetContext.interactSubLabel : null,
  };

  const canWallowInMudNow =
    Boolean(dinoSnapshot) &&
    !Boolean(dinoSnapshot?.isEggStage) &&
    (targetContext.nearMudWallow || targetContext.nearWater) &&
    (dinoSnapshot?.mudCoatTimer || 0) <= 60;

  const wallowButtonConfig: ActionButtonConfig = {
    id: 'wallow',
    label: 'WALLOW [Q]',
    tapTitle: 'Tap [Q]: Wallow in Mud (Mask Scent & +18% Speed)',
    holdTitle: 'Wallow in Mud (Creates Muddy Shore)',
    tapActionId: 'mud_wallow',
    holdActionId: 'mud_wallow',
    tapCooldownMs: 1400,
    holdCooldownMs: 1400,
    colorClass: 'bg-amber-700/85 hover:bg-amber-600/90 text-amber-100',
    borderClass: 'border-amber-400/85 shadow-amber-500/30',
    icon: <Sparkles size={15} />,
    disabledReason: canWallowInMudNow ? null : 'Move to a water shoreline or mud bank to Wallow in Mud',
  };

  const isEggStageNow = Boolean(dinoSnapshot?.isEggStage);
  const eggMaxTicks = Math.max(1, dinoSnapshot?.eggMaxTicks || 3600);
  const eggRemTicks = Math.max(0, dinoSnapshot?.eggIncubationTicks ?? 1800);
  const eggIncubationPct = Math.min(100, Math.max(0, Math.round((1 - eggRemTicks / eggMaxTicks) * 100)));
  const eggRemSec = Math.ceil(eggRemTicks / 60);
  const wriggleStrength =
    ((dinoSnapshot?.boneDensity || 1) +
      (dinoSnapshot?.strikePower || 1) +
      (dinoSnapshot?.muscleMass || 1)) /
    3;
  const wriggleAttempts = dinoSnapshot?.eggWriggleAttempts || 0;
  const eggBreakChancePct = Math.min(
    98,
    Math.round((0.18 * wriggleStrength + wriggleAttempts * 0.18) * 100)
  );

  // Locate Pack Nest & Matriarch for Nest Experience & Vocal Relay Objectives
  const homeNest = dinoSnapshot
    ? resolveHomeNestForSpecies(
        gameState.current,
        dinoSnapshot.species,
        dinoSnapshot.subspecies || 'Trex',
        dinoSnapshot.packHue,
        dinoSnapshot.packId,
        dinoSnapshot.homeNest
      )
    : { x: 40, y: 40, nestId: undefined };
  const packNest =
    gameState.current?.nests?.find(
      (n) =>
        (dinoSnapshot?.packId && n.packId === dinoSnapshot.packId) ||
        (homeNest.nestId !== undefined && n.id === homeNest.nestId) ||
        (dinoSnapshot &&
          !dinoSnapshot.packId &&
          n.species === dinoSnapshot.species &&
          (n.subspecies || 'Trex') === (dinoSnapshot.subspecies || 'Trex') &&
          (dinoSnapshot.packHue === undefined || n.packHue === dinoSnapshot.packHue))
    ) || null;
  const packMatriarch =
    gameState.current?.dinos?.find(
      (m) =>
        !m.dead &&
        m.health > 0 &&
        dinoSnapshot &&
        m.id !== dinoSnapshot.id &&
        ((dinoSnapshot.packId && m.packId === dinoSnapshot.packId) ||
          (!dinoSnapshot.packId &&
            m.species === dinoSnapshot.species &&
            (m.subspecies || 'Trex') === (dinoSnapshot.subspecies || 'Trex') &&
            (dinoSnapshot.packHue === undefined || m.packHue === dinoSnapshot.packHue))) &&
        (m.packRole === 'matriarch' || m.isMatriarch || m.tier === 'elder' || m.tier === 'adult')
    ) || null;

  const hasWaterDiscovery = Boolean(
    dinoSnapshot?.discoveredWaterPos && !dinoSnapshot.discoveredWaterPos.reported
  );
  const hasFoodDiscovery = Boolean(
    dinoSnapshot?.discoveredFoodPos && !dinoSnapshot.discoveredFoodPos.reported
  );
  const hasAnyDiscovery = hasWaterDiscovery || hasFoodDiscovery;
  const relayTargetX = packMatriarch ? packMatriarch.x : homeNest.x;
  const relayTargetY = packMatriarch ? packMatriarch.y : homeNest.y;
  const distToMatriarchTiles = dinoSnapshot
    ? Math.hypot(relayTargetX - dinoSnapshot.x, relayTargetY - dinoSnapshot.y)
    : 999;
  const canVocalizeReport = hasAnyDiscovery && distToMatriarchTiles <= 8.5;

  const wriggleShellButtonConfig: ActionButtonConfig = {
    id: 'wriggle',
    label: eggIncubationPct >= 50 ? 'WRIGGLE SHELL' : `EGG ${eggIncubationPct}%`,
    tapTitle:
      eggIncubationPct >= 50
        ? `Tap: Wriggle Shell (${eggBreakChancePct}% Break Chance)`
        : `Incubating (${eggRemSec}s left · Unlocks at 50%)`,
    holdTitle:
      eggIncubationPct >= 50
        ? `+18% Break Chance per try (${wriggleAttempts} tries)`
        : 'Wait for 50% Incubation to Wriggle',
    tapActionId: 'wriggle_shell',
    holdActionId: 'wriggle_shell',
    tapCooldownMs: 2200,
    holdCooldownMs: 2200,
    colorClass:
      eggIncubationPct >= 50
        ? 'bg-amber-500/90 hover:bg-amber-400/95 text-slate-950'
        : 'bg-slate-700/80 text-slate-200',
    borderClass:
      eggIncubationPct >= 50
        ? 'border-amber-200 shadow-amber-400/40 animate-pulse'
        : 'border-white/30',
    icon: <Sparkles size={15} />,
    disabledReason:
      eggIncubationPct < 50
        ? `Egg Incubating (${eggIncubationPct}% / 50% required to Wriggle Shell)`
        : null,
  };

  const standardButtons: ActionButtonConfig[] = [
    isEggStageNow
      ? wriggleShellButtonConfig
      : {
          id: 'attack',
          label: isChargingHeavy ? `CHARGE ${heavyChargePct}%` : targetContext.attackButtonTitle,
          tapTitle:
            runMomPct >= 25
              ? `${targetContext.attackTapLabel} (${(1 + (dinoSnapshot?.runMomentum || 0) * 0.65).toFixed(1)}x)`
              : targetContext.attackTapLabel,
          holdTitle: isChargingHeavy
            ? `Impact = Heavy ${targetContext.attackButtonTitle}!`
            : targetContext.attackHoldLabel,
          tapActionId: 'attack_light',
          holdActionId: 'attack_heavy',
          tapCooldownMs: 650,
          holdCooldownMs: 2200,
          colorClass: isChargingHeavy
            ? 'bg-amber-600/85 hover:bg-amber-500/90 text-white'
            : 'bg-rose-600/80 hover:bg-rose-500/85 text-white',
          borderClass: isChargingHeavy
            ? 'border-amber-200/90 shadow-amber-500/35 animate-pulse'
            : 'border-rose-300/80 shadow-rose-500/30',
          icon: <Swords size={14} />,
          minStaminaTap: 8,
          minStaminaHold: 15,
          disabledReason:
            (dinoSnapshot?.stamina ?? 100) < 8
              ? 'Stamina too low to Attack! Hold CROUCH to Nap.'
              : null,
        },
    {
      id: 'dash',
      label: isHoldingRun ? `RUN ${runMomPct}%` : 'RUN / DASH',
      tapTitle: hasBrokenBone ? 'Fractured Limb!' : 'Tap: Quick Dash',
      holdTitle: isHoldingRun ? 'Release: Walk' : 'Hold: Run (Ramp Speed)',
      tapActionId: 'dash_light',
      holdActionId: 'dash_heavy',
      tapCooldownMs: 1800,
      holdCooldownMs: 400,
      colorClass: isHoldingRun
        ? 'bg-cyan-500/85 hover:bg-cyan-400/90 text-white'
        : 'bg-sky-600/80 hover:bg-sky-500/85 text-white',
      borderClass: isHoldingRun
        ? 'border-cyan-200/90 shadow-cyan-500/35 animate-pulse'
        : 'border-sky-300/80 shadow-sky-500/25',
      icon: <Zap size={14} />,
      minStaminaTap: 15,
      minStaminaHold: 10,
      disabledReason: isEggStageNow
        ? 'Inside Egg! Wriggle Shell to hatch first.'
        : hasBrokenBone
          ? 'Broken Bone! Heal by holding CROUCH to Nap.'
          : (dinoSnapshot?.stamina ?? 100) < 12
            ? 'Stamina too low to Run/Dash!'
            : null,
    },
    {
      id: 'crouch',
      label: isNappingNow
        ? 'NAPPING'
        : (dinoSnapshot?.subspecies || selectedSubspecies) === 'Pterodactylus'
          ? Boolean((dinoSnapshot as any)?.isFlying ?? (!isCrouchingNow && (dinoSnapshot?.flightAltitude ?? 0) > 6))
            ? 'LAND'
            : 'FLY'
          : isCrouchingNow
            ? 'CROUCHED'
            : 'CROUCH',
      tapTitle: isNappingNow
        ? 'Tap: Wake Up'
        : (dinoSnapshot?.subspecies || selectedSubspecies) === 'Pterodactylus'
          ? Boolean((dinoSnapshot as any)?.isFlying ?? (!isCrouchingNow && (dinoSnapshot?.flightAltitude ?? 0) > 6))
            ? 'Tap: Land & Walk on Ground'
            : 'Tap: Take Off & Fly (-10 Stm)'
          : isCrouchingNow
            ? 'Tap: Stand Up'
            : 'Tap: Crouch Stance',
      holdTitle: isNappingNow ? 'Healing Bones & Stm' : 'Hold: Lay & Nap',
      tapActionId: 'crouch_toggle',
      holdActionId: 'nap_start',
      tapCooldownMs: 450,
      holdCooldownMs: 1200,
      colorClass: isNappingNow
        ? 'bg-indigo-600/85 hover:bg-indigo-500/90 text-white'
        : (dinoSnapshot?.subspecies || selectedSubspecies) === 'Pterodactylus'
          ? Boolean((dinoSnapshot as any)?.isFlying ?? (!isCrouchingNow && (dinoSnapshot?.flightAltitude ?? 0) > 6))
            ? 'bg-sky-600/85 hover:bg-sky-500/90 text-white'
            : 'bg-cyan-600/85 hover:bg-cyan-500/90 text-white'
          : isCrouchingNow
            ? 'bg-amber-600/85 hover:bg-amber-500/90 text-white'
            : 'bg-teal-600/80 hover:bg-teal-500/85 text-white',
      borderClass: isNappingNow
        ? 'border-indigo-200/90 shadow-indigo-500/35 animate-pulse'
        : (dinoSnapshot?.subspecies || selectedSubspecies) === 'Pterodactylus'
          ? Boolean((dinoSnapshot as any)?.isFlying ?? (!isCrouchingNow && (dinoSnapshot?.flightAltitude ?? 0) > 6))
            ? 'border-sky-200/90 shadow-sky-500/35'
            : 'border-cyan-200/90 shadow-cyan-500/35'
          : isCrouchingNow
            ? 'border-amber-200/90 shadow-amber-500/30'
            : 'border-teal-300/80 shadow-teal-500/25',
      icon:
        (dinoSnapshot?.subspecies || selectedSubspecies) === 'Pterodactylus' ? (
          <Wind size={14} />
        ) : (
          <Shield size={14} />
        ),
      disabledReason: isEggStageNow ? 'Inside Egg! Wriggle Shell to hatch first.' : null,
    },
  ];

  const isYoungControlled =
    dinoSnapshot?.tier === 'hatchling' || dinoSnapshot?.tier === 'juvenile';
  const currentHungerPct = Math.round(dinoSnapshot?.hunger ?? 100);
  const roarButtonConfig: ActionButtonConfig = {
    id: 'roar',
    label: canVocalizeReport ? 'VOCALIZE [R]' : 'ROAR [R]',
    tapTitle: canVocalizeReport
      ? 'Tap: Vocalize Discovery to Matriarch (+5% Nest EXP)'
      : isYoungControlled
        ? `Tap: Hungry Call (${currentHungerPct}%)`
        : 'Tap: Pack Call',
    holdTitle: canVocalizeReport
      ? 'Hold: Loud Matriarch Chorus Relay'
      : isYoungControlled
        ? 'Hold: Starving Cry'
        : 'Hold: Alpha Roar',
    tapActionId: canVocalizeReport ? 'vocal_relay_report' : 'roar_light',
    holdActionId: canVocalizeReport ? 'vocal_relay_report' : 'roar_heavy',
    tapCooldownMs: 1800,
    holdCooldownMs: 3200,
    colorClass: canVocalizeReport
      ? 'bg-emerald-500/90 hover:bg-emerald-400/95 text-white'
      : 'bg-amber-600/80 hover:bg-amber-500/85 text-white',
    borderClass: canVocalizeReport
      ? 'border-emerald-200 shadow-emerald-400/40 animate-pulse'
      : 'border-amber-300/80 shadow-amber-500/25',
    icon: <Volume2 size={14} />,
    minStaminaTap: canVocalizeReport ? 0 : isYoungControlled ? 4 : 6,
    minStaminaHold: canVocalizeReport ? 0 : isYoungControlled ? 8 : 14,
    disabledReason:
      !canVocalizeReport && (dinoSnapshot?.stamina ?? 100) < (isYoungControlled ? 4 : 6)
        ? 'Stamina too low to Roar! Hold CROUCH to Nap.'
        : null,
  };

  const isSniffActive = Boolean(
    (dinoSnapshot?.sniffActiveUntil && dinoSnapshot.sniffActiveUntil > nowTick) ||
      gameState.current?.activeSenses?.smell
  );

  const sniffButtonConfig: ActionButtonConfig = {
    id: 'sniff',
    label: 'SNIFF [F]',
    tapTitle: isSniffActive ? 'Active: Scent Plumes' : 'Tap: Scent Trails',
    holdTitle: 'Hold: Deep Track',
    tapActionId: 'sniff_light',
    holdActionId: 'sniff_heavy',
    tapCooldownMs: 1400,
    holdCooldownMs: 2600,
    colorClass: isSniffActive
      ? 'bg-violet-500/85 hover:bg-violet-400/90 text-white'
      : 'bg-purple-600/80 hover:bg-purple-500/85 text-white',
    borderClass: isSniffActive
      ? 'border-violet-200/90 shadow-violet-500/35 animate-pulse'
      : 'border-purple-300/80 shadow-purple-500/25',
    icon: <Wind size={14} />,
    minStaminaTap: 3,
    minStaminaHold: 6,
    disabledReason:
      (dinoSnapshot?.stamina ?? 100) < 3
        ? 'Stamina too low to Sniff! Hold CROUCH to Nap.'
        : null,
  };

  const topUtilityButtons: ActionButtonConfig[] = [roarButtonConfig, sniffButtonConfig];
  const activeButtons = isGrappling ? GRAPPLE_MORPH_BUTTONS : standardButtons;

  // Home Nest Compass & 20-30 Min Extraction Metrics
  const nestDx = dinoSnapshot ? homeNest.x - dinoSnapshot.x : 0;
  const nestDy = dinoSnapshot ? homeNest.y - dinoSnapshot.y : 0;
  const nestDistMeters = Math.round(Math.hypot(nestDx, nestDy) * 2.5);
  const screenCompassAngleDeg = (() => {
    const st = gameState.current as any;
    if (st?.isPure3DPerspective) {
      const camYaw = typeof st.cameraWorldYaw === 'number' ? st.cameraWorldYaw : (dinoSnapshot?.heading ?? 0);
      const worldAngle = Math.atan2(nestDy, nestDx);
      // Convert relative angle (0 = forward/up on screen, +pi/2 = right) to screen degrees where -90 is up
      return ((worldAngle - camYaw) * 180) / Math.PI - 90;
    }
    return (Math.atan2(nestDx + nestDy, nestDx - nestDy) * 180) / Math.PI;
  })();
  const isAtHomeNest = nestDistMeters <= 20;

  const sessionElapsedSec = dinoSnapshot?.sessionSpawnTime
    ? Math.max(0, Math.floor((nowTick - dinoSnapshot.sessionSpawnTime) / 1000))
    : 0;
  const remainingExtractSec = Math.max(0, EXTRACTION_DURATION_SEC - sessionElapsedSec);
  const extractMin = Math.floor(remainingExtractSec / 60)
    .toString()
    .padStart(2, '0');
  const extractSec = (remainingExtractSec % 60).toString().padStart(2, '0');
  const nestCoopPct = Math.min(100, Math.round(dinoSnapshot?.nestCoopScore || 0));
  const nestExpPct = Math.min(
    100,
    Math.round(Math.max(packNest?.nestExp || 0, dinoSnapshot?.nestCoopScore || 0))
  );
  const isExtractionReady = Boolean(
    dinoSnapshot?.extractionReady ||
      remainingExtractSec === 0 ||
      nestCoopPct >= 100 ||
      nestExpPct >= 100
  );

  // Auto-pop Extract panel when extraction becomes ready or player arrives at home nest, then minimize after 4.5s
  const hasActiveDinoSnapshot = Boolean(dinoSnapshot);
  const extractInfoKey = `${isExtractionReady}_${isAtHomeNest}`;
  useEffect(() => {
    if (!hasActiveDinoSnapshot) return;
    if (lastExtractInfoKeyRef.current && lastExtractInfoKeyRef.current !== extractInfoKey) {
      if (isExtractionReady || isAtHomeNest) {
        setIsExtractMinimized(false);
        if (extractPopupTimerRef.current) clearTimeout(extractPopupTimerRef.current);
        extractPopupTimerRef.current = setTimeout(() => {
          setIsExtractMinimized(true);
        }, 4500);
      }
    }
    lastExtractInfoKeyRef.current = extractInfoKey;
  }, [extractInfoKey, isExtractionReady, isAtHomeNest, hasActiveDinoSnapshot]);

  // Auto-pop Objectives panel when new discovery, nest EXP milestone, or egg hatch progress changes, then minimize after 4.5s
  const objectiveInfoKey = `${Math.floor(nestExpPct / 5)}_${Boolean(dinoSnapshot?.discoveredWaterPos)}_${Boolean(dinoSnapshot?.discoveredFoodPos)}_${Boolean(dinoSnapshot?.isEggStage)}_${dinoSnapshot?.tier || ''}`;
  useEffect(() => {
    if (!hasActiveDinoSnapshot) return;
    if (lastObjectiveInfoKeyRef.current && lastObjectiveInfoKeyRef.current !== objectiveInfoKey) {
      setIsObjectivesMinimized(false);
      if (objectivePopupTimerRef.current) clearTimeout(objectivePopupTimerRef.current);
      objectivePopupTimerRef.current = setTimeout(() => {
        setIsObjectivesMinimized(true);
      }, 4500);
    }
    lastObjectiveInfoKeyRef.current = objectiveInfoKey;
  }, [objectiveInfoKey, hasActiveDinoSnapshot]);

  if (!isOpen) return null;

  const anat = dinoSnapshot?.anatomicalDamage;
  const selectedArchetype = getGddArchetype(selectedSubspecies);
  const matchingSpeciesSavedDinos = (sponsorProfile?.savedDinos || []).filter(
    (d) => d && d.subspecies === selectedSubspecies
  );
  const inspectedSavedDino =
    matchingSpeciesSavedDinos.find((d) => d.id === selectedSavedDinoId) ||
    matchingSpeciesSavedDinos[0] ||
    null;
  const isServerOnline =
    serverOnline !== undefined
      ? serverOnline
      : Boolean((gameState.current as any)?.serverOnline);
  const isServerSleeping =
    serverSleeping !== undefined
      ? serverSleeping
      : Boolean((gameState.current as any)?.serverSleeping);
  const selectableSpeciesRoster = PLAYABLE_SPECIES_ROSTER.filter((sp) => !sp.comingSoon);
  const filteredSpeciesRoster = showAllSpecies
    ? selectableSpeciesRoster
    : (() => {
        const readyOnly = selectableSpeciesRoster.filter(
          (sp) => getSpeciesNestAndEggAvailability(gameState.current, sp.id).canSelect
        );
        return readyOnly.length > 0 ? readyOnly : selectableSpeciesRoster;
      })();

  const currentSpeciesIndex = Math.max(
    0,
    PLAYABLE_SPECIES_ROSTER.findIndex((sp) => sp.id === selectedSubspecies)
  );
  const currentSpeciesInfo =
    PLAYABLE_SPECIES_ROSTER[currentSpeciesIndex] || PLAYABLE_SPECIES_ROSTER[0];

  const handlePrevSpecies = () => {
    const activeRoster = filteredSpeciesRoster.length > 0 ? filteredSpeciesRoster : selectableSpeciesRoster;
    const curFilteredIdx = activeRoster.findIndex((sp) => sp.id === selectedSubspecies);
    const prevIdx =
      curFilteredIdx >= 0
        ? (curFilteredIdx - 1 + activeRoster.length) % activeRoster.length
        : (activeRoster.length - 1) % activeRoster.length;
    const nextSp = activeRoster[prevIdx] || selectableSpeciesRoster[0];
    setSelectedSubspecies(nextSp.id);
    setHasPickedGridCharacter(true);
    const nextMatchingSave = (sponsorProfile?.savedDinos || []).find(
      (d) => d && d.subspecies === nextSp.id
    );
    userChoseNewEggRef.current = false;
    setSelectedSavedDinoId(nextMatchingSave ? nextMatchingSave.id : null);
  };

  const handleNextSpecies = () => {
    const activeRoster = filteredSpeciesRoster.length > 0 ? filteredSpeciesRoster : selectableSpeciesRoster;
    const curFilteredIdx = activeRoster.findIndex((sp) => sp.id === selectedSubspecies);
    const nextIdx = curFilteredIdx >= 0 ? (curFilteredIdx + 1) % activeRoster.length : 0;
    const nextSp = activeRoster[nextIdx] || selectableSpeciesRoster[0];
    setSelectedSubspecies(nextSp.id);
    setHasPickedGridCharacter(true);
    const nextMatchingSave = (sponsorProfile?.savedDinos || []).find(
      (d) => d && d.subspecies === nextSp.id
    );
    userChoseNewEggRef.current = false;
    setSelectedSavedDinoId(nextMatchingSave ? nextMatchingSave.id : null);
  };

  // Compute clockwise stage & overall growth progress (0..100) for DNA locus visibility
  const activeProgInfo = dinoSnapshot
    ? DreamcatcherDNASystem.computeStageAndOverallProgress(dinoSnapshot)
    : { stageProgress: 5, overallProgress: 1, isEgg: true, stageNum: 0 };

  const displayPlayerHandle = dinoSnapshot
    ? formatDisplayHandle(dinoSnapshot.name)
    : sponsorProfile?.displayHandle || formatDisplayHandle(handleInput || '@Sponsor');

  const liveWeather = gameState.current?.weather || 'CLEAR';
  const liveTempC = Math.round(gameState.current?.temperature ?? 28);
  const liveSeason = gameState.current?.season || 'WET';
  const liveIsNight = Boolean(gameState.current?.isNight);
  const recentLiveLogs = Array.isArray(gameState.current?.logs)
    ? gameState.current.logs.slice(0, 2)
    : [];

  return (
    <div
      className="pointer-events-none fixed z-40 flex flex-row items-stretch justify-between select-none overflow-hidden"
      style={{
        top: `${viewportSize.offsetTop}px`,
        left: `${viewportSize.offsetLeft}px`,
        width: `${viewportSize.width}px`,
        height: `${viewportSize.height}px`,
        paddingLeft: 'max(0.625rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.625rem, env(safe-area-inset-right))',
        paddingTop: 'max(0.5rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))',
      }}
      onWheel={(e) => e.stopPropagation()}
    >
      <SafariFullscreenBanner
        visible={showSafariFsBanner}
        isInIframe={safariEnv.isInIframe}
        isIOS={safariEnv.isIOS}
        onClose={() => setShowSafariFsBanner(false)}
      />

      {/* FULL-SCREEN 3D FREE-LOOK & HEAD-TURN DRAG SURFACE (Behind Left & Right HUD Columns) */}
      {!showVaultModal && !showEngineSettings && (
        <div
          onPointerDown={handleLookSurfacePointerDown}
          onPointerMove={handleLookSurfacePointerMove}
          onPointerUp={handleLookSurfacePointerUp}
          onPointerCancel={handleLookSurfacePointerUp}
          className="pointer-events-auto fixed inset-0 z-0 touch-none cursor-grab active:cursor-grabbing"
          title="Drag Left/Right to turn your dinosaur's head & look behind you · Auto-recenters when moving forward"
        />
      )}

      {/* TOP-CENTER MATRIARCH DEATH / NEST COLLAPSE WARNING & LIVE NOTIFICATIONS */}
      {!showVaultModal && dinoSnapshot && packNest && (packNest.matriarchDied || (packNest.critterDestroyProgress || 0) > 0) && (
        <div className="pointer-events-none fixed top-2 left-1/2 -translate-x-1/2 z-40 w-[84vw] sm:w-[540px] max-w-[94vw] flex flex-col items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-950/92 border-2 border-rose-400/90 shadow-[0_6px_22px_rgba(225,29,72,0.55)] text-center animate-pulse">
          <div className="text-xs sm:text-sm font-black tracking-wide text-rose-100 drop-shadow">
            ⚠️ MATRIARCH HAS FALLEN! HOME NEST COLLAPSING ({Math.min(100, Math.round(packNest.critterDestroyProgress || 0))}%)
          </div>
          <div className="w-full h-2 rounded-full bg-black/70 border border-rose-300/50 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 transition-all duration-300"
              style={{ width: `${Math.max(4, Math.min(100, Math.round(packNest.critterDestroyProgress || 5)))}%` }}
            />
          </div>
          <div className="text-[10px] sm:text-xs font-semibold text-amber-200">
            Scavengers are dismantling your undefended nest! Extract now or clear scavengers away from the nest!
          </div>
        </div>
      )}
      {!showVaultModal && recentLiveLogs.length > 0 && (
        <div className={`pointer-events-none fixed ${dinoSnapshot && packNest && (packNest.matriarchDied || (packNest.critterDestroyProgress || 0) > 0) ? 'top-20' : 'top-2'} left-1/2 -translate-x-1/2 z-30 w-[56vw] sm:w-[480px] max-w-[90vw] flex flex-col items-center gap-0.5 px-2 text-center`}>
          {recentLiveLogs.map((log: any, idx: number) => (
            <div
              key={log.id || idx}
              className={`text-xs sm:text-sm font-black tracking-wide leading-tight drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] line-clamp-2 ${
                log.type === 'alert' || log.type === 'warn'
                  ? 'text-amber-300'
                  : log.type === 'success'
                    ? 'text-emerald-300'
                    : 'text-white/95'
              }`}
            >
              {log.message}
            </div>
          ))}
        </div>
      )}
      {isPortrait && !showVaultModal && (
        <div className="pointer-events-auto fixed bottom-2 left-1/2 -translate-x-1/2 z-30 bg-black/45 backdrop-blur-[1px] border border-white/20 rounded-lg px-2 py-0.5 flex items-center gap-1.5 text-[10px] text-white">
          <Smartphone size={11} className="rotate-90 text-amber-300 shrink-0" />
          <span>Rotate Horizontal</span>
          <button
            type="button"
            onClick={toggleControllerFullscreen}
            className="ml-1 px-1.5 py-0.5 rounded bg-white/15 border border-white/25 text-white font-bold"
          >
            Fullscreen
          </button>
        </div>
      )}

      {/* =====================================================================
          LEFT COLUMN: IDENTITY, VITALS & TRANSPARENT ANALOG JOYSTICK
          (Leaves center top & bottom 100% clear so nothing blocks the dinosaur)
         ===================================================================== */}
      <div className="flex flex-col justify-between items-start h-full max-w-[260px] sm:max-w-[290px] z-10">
        {/* TOP-LEFT: CLEAN PANEL-FREE DNA ICON, WATER & HUNGER % GRAPHICS, AND BUFFS/DEBUFFS/BLEED */}
        <div className="pointer-events-auto flex flex-col items-start gap-1.5 relative">
          {/* 1. DNA ICON (Click to inspect full character stats & DNA loci) */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowLiveDnaDrawer((v) => !v)}
              className="relative shrink-0 w-12 h-12 min-w-[48px] min-h-[48px] max-w-[48px] max-h-[48px] aspect-square flex items-center justify-center rounded-full bg-slate-950/90 backdrop-blur-md border border-cyan-400/45 p-0 leading-none shadow-[0_4px_14px_rgba(0,0,0,0.92)] hover:scale-105 active:scale-95 transition-transform overflow-hidden"
              title="Tap DNA Icon to view Full Character Stats & Clockwise DNA"
            >
              <DreamcatcherDNA
                tier={isEggStageNow ? 'egg' : (dinoSnapshot?.tier || 'hatchling')}
                growthProgress={activeProgInfo.stageProgress}
                overallProgress={activeProgInfo.overallProgress}
                isEgg={activeProgInfo.isEgg}
                dnaStats={(dinoSnapshot || {}) as any}
                size={42}
              />
            </button>

            <button
              type="button"
              onClick={() => setShowLiveDnaDrawer((v) => !v)}
              className="flex flex-col items-start text-left drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)]"
              title="Tap to view Full Character Stats & Ancient Spirit Evolution"
            >
              <div className="flex items-center gap-1.5">
                {(() => {
                  const playerPackHue =
                    dinoSnapshot?.packHue ??
                    (dinoSnapshot?.species === 'carnivore'
                      ? 12
                      : dinoSnapshot?.species === 'piscivore'
                        ? 195
                        : 115);
                  return (
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 shadow-[0_0_6px_rgba(0,0,0,0.85)]"
                      style={{ backgroundColor: `hsl(${playerPackHue}, 88%, 58%)` }}
                      title="Your Pack / Group Color"
                    />
                  );
                })()}
                <span className="text-xs font-black text-white tracking-tight truncate max-w-[130px]">
                  {displayPlayerHandle}
                </span>
                {dinoSnapshot?.tier === 'ancient' &&
                  (dinoSnapshot.spiritEvolutionReady || (dinoSnapshot.groupSpirit || 0) >= 100) &&
                  !dinoSnapshot.evolvedSubspeciesId && (
                    <span className="px-1 py-0.2 rounded bg-purple-600/90 border border-purple-300 text-[8px] font-mono font-black text-white animate-pulse">
                      🟣 EVOLVE
                    </span>
                  )}
              </div>
              <span className="text-[9.5px] font-mono text-white/90 font-semibold">
                {dinoSnapshot?.evolvedSubspeciesName || dinoSnapshot?.subspecies || selectedSubspecies} ·{' '}
                {Math.round(activeProgInfo.stageProgress)}%{' '}
                {isEggStageNow
                  ? 'EGG'
                  : dinoSnapshot?.tier === 'ancient'
                    ? 'ANCIENT ONE'
                    : (dinoSnapshot?.tier || 'hatchling').toUpperCase()}
              </span>
            </button>
          </div>

          {/* 2. WATER & HUNGER GRAPHICS WITH PERCENTAGE INSIDE DIRECTLY UNDER THE DNA ICON */}
          {dinoSnapshot && (
            <div className="flex items-center gap-2 pl-0.5">
              {/* Water Graphic with % Inside */}
              <div
                className="relative w-10 h-10 rounded-full border border-sky-300/60 bg-black/25 overflow-hidden flex flex-col items-center justify-center shadow-md"
                title={`Water / Thirst: ${waterPct}%`}
              >
                <div
                  className="absolute inset-x-0 bottom-0 bg-sky-500/55 transition-all duration-300"
                  style={{ height: `${Math.max(0, Math.min(100, waterPct))}%` }}
                />
                <Droplets size={11} className="relative z-10 text-sky-200 opacity-85 -mb-0.5" />
                <span className="relative z-10 text-[9.5px] font-mono font-black text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] tabular-nums">
                  {waterPct}%
                </span>
              </div>

              {/* Hunger Graphic with % Inside */}
              <div
                className="relative w-10 h-10 rounded-full border border-amber-300/60 bg-black/25 overflow-hidden flex flex-col items-center justify-center shadow-md"
                title={`Hunger / Calories: ${foodPct}%`}
              >
                <div
                  className="absolute inset-x-0 bottom-0 bg-amber-500/55 transition-all duration-300"
                  style={{ height: `${Math.max(0, Math.min(100, foodPct))}%` }}
                />
                <Beef size={11} className="relative z-10 text-amber-200 opacity-85 -mb-0.5" />
                <span className="relative z-10 text-[9.5px] font-mono font-black text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] tabular-nums">
                  {foodPct}%
                </span>
              </div>
            </div>
          )}

          {/* 3. BUFFS, DEBUFFS, ORGAN BLEED, FRACTURES & STATUS TAGS DIRECTLY UNDER WATER & HUNGER */}
          {dinoSnapshot && (
            <div className="flex flex-col items-start gap-1 pt-0.5">
              {(dinoSnapshot.dazedTimer || 0) > 0 && (() => {
                const dazedRecPct = Math.max(5, Math.min(100, Math.round((1 - (dinoSnapshot.dazedTimer || 0) / 300) * 100)));
                return (
                  <span className="relative overflow-hidden px-1.5 py-0.5 rounded border border-purple-400/80 bg-slate-950/85 text-[9px] font-mono font-black text-purple-100 drop-shadow">
                    <span
                      className="pointer-events-none absolute inset-y-0 left-0 bg-purple-500/45 transition-all duration-200"
                      style={{ width: `${dazedRecPct}%` }}
                    />
                    <span className="relative z-10">💫 DAZED ({dazedRecPct}%)</span>
                  </span>
                );
              })()}
              {(dinoSnapshot.bleedStacks || 0) > 0 && (() => {
                const clampedStacks = Math.min(10, dinoSnapshot.bleedStacks || 1);
                const maxClotTimer = 180;
                const curTimer = Math.max(0, Math.min(maxClotTimer, dinoSnapshot.bleedTimer ?? maxClotTimer));
                const stackClotFrac = Math.max(0, Math.min(1, 1 - curTimer / maxClotTimer));
                const bleedRecPct = Math.max(4, Math.min(99, Math.round(stackClotFrac * 100)));
                return (
                  <span className="relative overflow-hidden px-1.5 py-0.5 rounded border border-rose-400/80 bg-slate-950/85 text-[9px] font-mono font-black text-rose-100 drop-shadow">
                    <span
                      className="pointer-events-none absolute inset-y-0 left-0 bg-rose-500/45 transition-all duration-150"
                      style={{ width: `${bleedRecPct}%` }}
                    />
                    <span className="relative z-10">🩸 BLEED x{clampedStacks} ({bleedRecPct}%)</span>
                  </span>
                );
              })()}
              {dinoSnapshot.subspecies === 'Pterodactylus' && (dinoSnapshot.flightAltitude || 0) > 4 && (
                <span className="px-1.5 py-0.5 rounded border border-sky-400/70 bg-slate-950/85 text-[9px] font-mono font-black text-sky-200 drop-shadow">
                  {(dinoSnapshot.flightAltitude || 0) <= 18
                    ? '🌊 LOW FLIGHT / SKIMMING (GROUND COMBAT ON)'
                    : '🦅 HIGH FLIGHT (SAFE FROM GROUND)'}
                </span>
              )}
              {!(dinoSnapshot.subspecies === 'Pterodactylus' && (dinoSnapshot.flightAltitude || 0) > 4) &&
                gameState.current?.grid?.[Math.floor(dinoSnapshot.x)]?.[Math.floor(dinoSnapshot.y)]?.type === 'WATER' && (
                  <span className="px-1.5 py-0.5 rounded border border-cyan-400/75 bg-slate-950/85 text-[9px] font-mono font-black text-cyan-200 drop-shadow">
                    {dinoSnapshot.subspecies === 'Spinosaurus' || dinoSnapshot.subspecies === 'Plesiosaurus'
                      ? '🌊 AQUATIC SWIMMING (+25% WATER SPEED)'
                      : '🌊 SURFACE SWIMMING (FLOATING)'}
                  </span>
                )}
              {anat?.organHemorrhage && (() => {
                const targetOrgan = isNappingNow ? 100 : 55;
                const organRecPct = Math.max(5, Math.min(99, Math.round(((anat.organIntegrity ?? 0) / targetOrgan) * 100)));
                return (
                  <span className="relative overflow-hidden px-1.5 py-0.5 rounded border border-red-400/80 bg-slate-950/85 text-[9px] font-mono font-black text-red-100 drop-shadow">
                    <span
                      className="pointer-events-none absolute inset-y-0 left-0 bg-red-500/45 transition-all duration-200"
                      style={{ width: `${organRecPct}%` }}
                    />
                    <span className="relative z-10">🫀 ORGAN BLEED ({organRecPct}%)</span>
                  </span>
                );
              })()}
              {anat?.limbFractured && (() => {
                const boneRecPct = Math.max(5, Math.min(99, Math.round(anat.limbIntegrity ?? 0)));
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
              {anat?.tailLacerated && (() => {
                const targetTail = isNappingNow ? 100 : 55;
                const tailRecPct = Math.max(5, Math.min(99, Math.round(((anat.tailIntegrity ?? 0) / targetTail) * 100)));
                return (
                  <span className="relative overflow-hidden px-1.5 py-0.5 rounded border border-orange-400/80 bg-slate-950/85 text-[9px] font-mono font-black text-orange-100 drop-shadow">
                    <span
                      className="pointer-events-none absolute inset-y-0 left-0 bg-orange-500/45 transition-all duration-200"
                      style={{ width: `${tailRecPct}%` }}
                    />
                    <span className="relative z-10">🦎 TAIL TORN ({tailRecPct}%)</span>
                  </span>
                );
              })()}
              {dinoSnapshot.growthSurgeTimer && dinoSnapshot.growthSurgeTimer > 0 ? (() => {
                const surgePct = Math.max(5, Math.min(100, Math.round((dinoSnapshot.growthSurgeTimer / 360) * 100)));
                return (
                  <span className="relative overflow-hidden px-1.5 py-0.5 rounded border border-emerald-400/70 bg-slate-950/85 text-[9px] font-mono font-bold text-emerald-100 drop-shadow">
                    <span
                      className="pointer-events-none absolute inset-y-0 left-0 bg-emerald-500/40 transition-all duration-200"
                      style={{ width: `${surgePct}%` }}
                    />
                    <span className="relative z-10">🌿 +GROWTH SURGE</span>
                  </span>
                );
              })() : null}
              {dinoSnapshot.stampedeTimer && dinoSnapshot.stampedeTimer > 0 ? (() => {
                const stampedePct = Math.max(5, Math.min(100, Math.round((dinoSnapshot.stampedeTimer / 240) * 100)));
                return (
                  <span className="relative overflow-hidden px-1.5 py-0.5 rounded border border-cyan-400/70 bg-slate-950/85 text-[9px] font-mono font-bold text-cyan-100 drop-shadow">
                    <span
                      className="pointer-events-none absolute inset-y-0 left-0 bg-cyan-500/40 transition-all duration-200"
                      style={{ width: `${stampedePct}%` }}
                    />
                    <span className="relative z-10">⚡ STAMPEDE BUFF</span>
                  </span>
                );
              })() : null}
              {isNappingNow && (() => {
                const hpFrac = Math.min(1, (dinoSnapshot.health || 0) / (dinoSnapshot.maxHealth || 100));
                const stmFrac = Math.min(1, (dinoSnapshot.stamina || 0) / (dinoSnapshot.maxStamina || 100));
                const bStacks = Math.min(10, dinoSnapshot.bleedStacks || 0);
                const maxClot = 180;
                const curTimer = Math.max(0, Math.min(maxClot, dinoSnapshot.bleedTimer ?? maxClot));
                const stackClotFrac = bStacks > 0 ? Math.max(0, Math.min(1, 1 - curTimer / maxClot)) : 1;
                const bleedFrac =
                  bStacks <= 0
                    ? 1
                    : Math.max(0.05, Math.min(0.98, stackClotFrac));
                const minAnatIntegrity = anat
                  ? Math.min(
                      anat.limbIntegrity ?? 100,
                      anat.organIntegrity ?? 100,
                      anat.tailIntegrity ?? 100,
                      anat.structuralIntegrity ?? 100,
                      anat.headIntegrity ?? 100
                    )
                  : 100;
                const hasAnatTrauma = Boolean(
                  anat &&
                    (anat.limbFractured ||
                      anat.organHemorrhage ||
                      anat.tailLacerated ||
                      anat.structuralBroken ||
                      anat.headConcussed ||
                      minAnatIntegrity < 99.5)
                );
                const anatFrac = hasAnatTrauma ? Math.max(0.05, Math.min(0.98, minAnatIntegrity / 100)) : 1;
                const baseVitalsFrac = (hpFrac + stmFrac) * 0.5;
                const combinedFrac =
                  bStacks > 0 || hasAnatTrauma
                    ? Math.min(baseVitalsFrac, bleedFrac, anatFrac)
                    : baseVitalsFrac;
                const napPct = Math.max(
                  8,
                  Math.min(bStacks > 0 || hasAnatTrauma ? 99 : 100, Math.round(combinedFrac * 100))
                );
                return (
                  <span className="relative overflow-hidden px-1.5 py-0.5 rounded border border-sky-400/70 bg-slate-950/85 text-[9px] font-mono font-bold text-sky-100 drop-shadow">
                    <span
                      className="pointer-events-none absolute inset-y-0 left-0 bg-sky-500/40 transition-all duration-200"
                      style={{ width: `${napPct}%` }}
                    />
                    <span className="relative z-10">🛌 NAPPING ({napPct}%)</span>
                  </span>
                );
              })()}
              {isCrouchingNow && !isNappingNow && (() => {
                const ambushPct = Math.round((dinoSnapshot.ambushCharge || 0) * 100);
                const inGrass = Boolean(dinoSnapshot.isInGrassCover);
                return (
                  <span className="relative overflow-hidden px-1.5 py-0.5 rounded border border-emerald-400/70 bg-slate-950/85 text-[9px] font-mono font-bold text-emerald-100 drop-shadow">
                    <span
                      className="pointer-events-none absolute inset-y-0 left-0 bg-emerald-500/35 transition-all duration-150"
                      style={{ width: `${ambushPct}%` }}
                    />
                    <span className="relative z-10">
                      {inGrass
                        ? `🌿 GRASS AMBUSH (MELEE STEALTH · ${ambushPct}% CHARGE)`
                        : `🐾 CROUCH STALK (LOW VIS · ${ambushPct}% AMBUSH)`}
                    </span>
                  </span>
                );
              })()}
              {!isCrouchingNow && (dinoSnapshot.ambushSprintTimer || 0) > 0 && (
                <span className="px-1.5 py-0.5 rounded border border-emerald-400/80 bg-slate-950/85 text-[9px] font-mono font-black text-emerald-300 drop-shadow">
                  ⚡ AMBUSH SPRINT (-{Math.round((dinoSnapshot.ambushStaminaDiscount || 0) * 100)}% STAM ·{' '}
                  {Math.ceil((dinoSnapshot.ambushSprintTimer || 0) / 60)}s)
                </span>
              )}
              {isEggStageNow && (
                <span className="relative overflow-hidden px-1.5 py-0.5 rounded border border-amber-300/80 bg-slate-950/85 text-[9px] font-mono font-black text-amber-100 drop-shadow">
                  <span
                    className="pointer-events-none absolute inset-y-0 left-0 bg-amber-500/45 transition-all duration-200"
                    style={{ width: `${Math.max(4, Math.min(100, eggIncubationPct))}%` }}
                  />
                  <span className="relative z-10">🥚 INCUBATING EGG ({eggIncubationPct}% · {eggRemSec}s)</span>
                </span>
              )}
              {(dinoSnapshot.mudCoatTimer || 0) > 0 && (() => {
                const mudPct = Math.max(5, Math.min(100, Math.round(((dinoSnapshot.mudCoatTimer || 0) / 1800) * 100)));
                return (
                  <span className="relative overflow-hidden px-1.5 py-0.5 rounded border border-amber-600/80 bg-slate-950/85 text-[9px] sm:text-[10.5px] font-mono font-bold text-amber-100 drop-shadow">
                    <span
                      className="pointer-events-none absolute inset-y-0 left-0 bg-amber-600/45 transition-all duration-200"
                      style={{ width: `${mudPct}%` }}
                    />
                    <span className="relative z-10">
                      🟫 MUD MASKED · 0% SCENT ({Math.ceil((dinoSnapshot.mudCoatTimer || 0) / 60)}s)
                    </span>
                  </span>
                );
              })()}
              {isGrappling && (
                <span className="px-1.5 py-0.5 rounded border border-rose-400/70 bg-slate-950/85 text-[9px] font-mono font-black text-rose-200 animate-pulse drop-shadow">
                  🦷 JAW LOCK ({(dinoSnapshot.grappleTargetZone || 'organ').toUpperCase()})
                </span>
              )}
              {dinoSnapshot.carriedCorpse && (() => {
                const cals = Math.round(dinoSnapshot.carriedCorpse.calories || 0);
                const maxCals = Math.max(cals, dinoSnapshot.carriedCorpse.maxCalories || cals);
                const foodRemPct = maxCals > 0 ? Math.max(10, Math.min(100, Math.round((cals / maxCals) * 100))) : 100;
                return (
                  <span className="relative overflow-hidden px-1.5 py-0.5 rounded border border-emerald-400/60 bg-slate-950/85 text-[9px] font-mono font-bold text-emerald-100 drop-shadow">
                    <span
                      className="pointer-events-none absolute inset-y-0 left-0 bg-emerald-500/35 transition-all duration-200"
                      style={{ width: `${foodRemPct}%` }}
                    />
                    <span className="relative z-10">
                      {dinoSnapshot.carriedCorpse.foodCategory === 'plant'
                        ? '🌿'
                        : dinoSnapshot.carriedCorpse.foodCategory === 'fish'
                          ? '🐟'
                          : '🥩'}{' '}
                      {dinoSnapshot.carriedCorpse.dinoName || 'Food'} ({cals} cal)
                    </span>
                  </span>
                );
              })()}
            </div>
          )}

          {toastMsg && (
            <div className="px-2 py-0.5 rounded border border-white/25 bg-black/40 text-white text-[9.5px] font-bold drop-shadow">
              {toastMsg}
            </div>
          )}

          {/* FULL CHARACTER STATS & CLOCKWISE DNA POPOVER (Opens when clicking DNA Icon) */}
          {showLiveDnaDrawer && dinoSnapshot && (
            <div className="absolute top-14 left-0 w-64 sm:w-72 max-h-[56vh] overflow-y-auto bg-slate-950/95 backdrop-blur-md border border-white/20 rounded-xl p-2.5 shadow-2xl flex flex-col gap-2 text-white z-50">
              <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
                <div className="flex items-center gap-1.5">
                  <Dna size={13} className="text-emerald-400" />
                  <span className="text-[10px] font-black uppercase tracking-wider text-white">
                    Character Stats &amp; DNA ({dinoSnapshot.tier.toUpperCase()})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLiveDnaDrawer(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X size={13} />
                </button>
              </div>

              {/* Full Character Stats Grid */}
              <div className="grid grid-cols-2 gap-1.5 text-[9.5px] font-mono bg-black/40 p-2 rounded-lg border border-white/10">
                <div className="flex justify-between">
                  <span className="text-slate-400">Health:</span>
                  <span className="text-emerald-300 font-bold">{hpPct}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Stamina:</span>
                  <span className="text-sky-300 font-bold">{stmPct}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Hunger:</span>
                  <span className="text-amber-300 font-bold">{foodPct}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Thirst:</span>
                  <span className="text-blue-300 font-bold">{waterPct}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Mass:</span>
                  <span className="text-white font-bold">{currentSize.toFixed(2)}x</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Growth:</span>
                  <span className="text-white font-bold">{Math.round(activeProgInfo.stageProgress)}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">EXP Mult:</span>
                  <span className="text-orange-300 font-bold">
                    {(dinoSnapshot.expMultiplier || sponsorProfile?.expMultiplier || 1).toFixed(2)}x
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Kills:</span>
                  <span className="text-rose-300 font-bold">{dinoSnapshot.kills || 0}</span>
                </div>
                <div className="flex justify-between col-span-2 border-t border-white/10 pt-1">
                  <span className="text-slate-400">Limb / Organ / Tail:</span>
                  <span className="text-white font-bold">
                    {Math.round(anat?.limbIntegrity ?? 100)}% / {Math.round(anat?.organIntegrity ?? 100)}% / {Math.round(anat?.tailIntegrity ?? 100)}%
                  </span>
                </div>
              </div>

              {/* ANCIENT ONE SHARED GROUP SPIRIT GAUGE & SUB-SPECIES EVOLUTION */}
              {(() => {
                const spiritVal = Math.max(0, Math.min(100, Math.round(dinoSnapshot.groupSpirit || 0)));
                const spiritMax = dinoSnapshot.groupSpiritMax || 100;
                const spiritPct = Math.max(0, Math.min(100, Math.round((spiritVal / spiritMax) * 100)));
                const isAncient = dinoSnapshot.tier === 'ancient';
                const canEvolveNow =
                  isAncient &&
                  (dinoSnapshot.spiritEvolutionReady || spiritVal >= 100) &&
                  !dinoSnapshot.evolvedSubspeciesId;
                const evolvedOptions = getEvolvedSubspeciesOptions(dinoSnapshot.subspecies || selectedSubspecies);
                const packDinos = (gameState.current?.dinos || []).filter(
                  (d) =>
                    !d.dead &&
                    d.health > 0 &&
                    ((dinoSnapshot.packId && d.packId === dinoSnapshot.packId) ||
                      d.subspecies === dinoSnapshot.subspecies)
                );
                const groupCount = Math.max(1, packDinos.length);
                const ancientGroupCount = packDinos.filter((d) => d.tier === 'ancient').length;
                const spiritSourceGuide =
                  dinoSnapshot.species === 'herbivore'
                    ? '🌿 Herbivore Spirit Source: Eat Spirit-infused High-Quality Flora (🟣) to build shared Group Spirit.'
                    : dinoSnapshot.subspecies === 'Spinosaurus'
                      ? '🟣 Spinosaurus Spirit Source: Eat Ancient One Meat (Spirit Pressure) or Spirit-infused HQ Fish (🟣).'
                      : dinoSnapshot.species === 'piscivore'
                        ? '🐟 Piscivore Spirit Source: Catch Spirit-infused High-Quality Fish (🟣) to build shared Group Spirit.'
                        : '🥩 Carnivore Spirit Source: Meat only carries Spirit Pressure (🟣) when taken from an Ancient One!';

                return (
                  <div className="flex flex-col gap-1.5 bg-purple-950/40 border border-purple-400/40 rounded-lg p-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[9.5px] font-black uppercase tracking-wider text-purple-200 flex items-center gap-1">
                        <span>🟣 Shared Group Spirit</span>
                        {(dinoSnapshot.groupSpiritLevel || 0) > 0 && (
                          <span className="px-1 py-0.2 rounded bg-purple-500/30 border border-purple-300/40 text-[8px] text-purple-100">
                            Lv.{dinoSnapshot.groupSpiritLevel}
                          </span>
                        )}
                      </span>
                      <span className="text-[9.5px] font-mono font-black text-purple-200">
                        {spiritVal}/{spiritMax} ({groupCount} in Group · {ancientGroupCount} Ancient)
                      </span>
                    </div>

                    {/* Spirit Progress Bar */}
                    <div className="w-full h-2.5 rounded-full bg-slate-950/90 border border-purple-400/40 overflow-hidden relative">
                      <div
                        className="h-full bg-gradient-to-r from-purple-600 via-fuchsia-500 to-amber-300 transition-all duration-300"
                        style={{ width: `${spiritPct}%` }}
                      />
                    </div>

                    <p className="text-[8.5px] text-purple-200/90 leading-snug">{spiritSourceGuide}</p>

                    {/* Active Evolved Sub-Species Growth Status */}
                    {dinoSnapshot.evolvedSubspeciesName && (
                      <div className="bg-purple-900/50 border border-purple-300/50 rounded p-1.5 flex flex-col gap-1">
                        <div className="flex items-center justify-between text-[9px] font-mono">
                          <span className="font-black text-amber-200">
                            👑 {dinoSnapshot.evolvedSubspeciesName}
                          </span>
                          <span className="text-purple-200 font-bold">
                            {Math.round(dinoSnapshot.spiritEvolutionProgress ?? 100)}% Grown
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-black/60 overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-amber-400 to-purple-400 transition-all duration-300"
                            style={{
                              width: `${Math.max(4, Math.min(100, Math.round(dinoSnapshot.spiritEvolutionProgress ?? 100)))}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Evolved Sub-Species Selection Cards */}
                    {evolvedOptions.length > 0 && (
                      <div className="flex flex-col gap-1.5 pt-0.5">
                        <div className="text-[8.5px] font-mono font-bold uppercase tracking-wider text-purple-300">
                          {isAncient
                            ? 'Ancient Sub-Species Evolutions:'
                            : 'Reach Ancient One Stage + 100 Group Spirit to Evolve:'}
                        </div>
                        {evolvedOptions.map((opt) => {
                          const isSelected = dinoSnapshot.evolvedSubspeciesId === opt.id;
                          return (
                            <div
                              key={opt.id}
                              className={`p-1.5 rounded border text-[8.5px] flex flex-col gap-1 ${
                                isSelected
                                  ? 'bg-purple-900/60 border-amber-300/80 text-white'
                                  : 'bg-slate-950/75 border-white/15 text-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-black text-[9.5px] text-white">{opt.name}</span>
                                <span className="text-[8px] font-mono text-purple-300">{opt.title}</span>
                              </div>
                              <p className="text-[8px] text-slate-300 leading-tight">{opt.description}</p>
                              <div className="flex flex-wrap gap-1 text-[8px] font-mono text-emerald-300">
                                <span>HP +{(opt.statModifiers.maxHealthMult * 100 - 100).toFixed(0)}%</span>
                                <span>· Bite +{(opt.statModifiers.biteForceMult * 100 - 100).toFixed(0)}%</span>
                                <span>· Bone +{(opt.statModifiers.boneDensityMult * 100 - 100).toFixed(0)}%</span>
                                <span>· Size +{opt.statModifiers.sizeBonus.toFixed(2)}</span>
                              </div>
                              {isSelected ? (
                                <div className="text-[8.5px] font-mono font-black text-amber-300 pt-0.5">
                                  ✓ Active Evolution ({Math.round(dinoSnapshot.spiritEvolutionProgress ?? 100)}% Morph)
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={!canEvolveNow}
                                  onClick={() => handleChooseEvolvedSubspecies(opt.id)}
                                  className={`mt-0.5 w-full py-1 rounded font-black uppercase tracking-wider text-[8.5px] transition-all ${
                                    canEvolveNow
                                      ? 'bg-gradient-to-r from-purple-600 to-fuchsia-600 hover:from-purple-500 hover:to-fuchsia-500 text-white shadow cursor-pointer'
                                      : 'bg-slate-900/80 text-slate-500 border border-white/5 cursor-not-allowed'
                                  }`}
                                >
                                  {canEvolveNow
                                    ? `🧬 Evolve into ${opt.name}`
                                    : !isAncient
                                      ? 'Requires Ancient One Stage'
                                      : `Requires 100 Group Spirit (${spiritVal}/100)`}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* ANCIENT ONE 24-SKILL EVOLUTION TREE BUTTON */}
                    <div className="pt-1 border-t border-purple-400/25 flex flex-col gap-1">
                      <div className="flex items-center justify-between text-[8.5px] font-mono">
                        <span className="text-amber-200 font-black">
                          🌳 Ancient One Skill Tree ({(dinoSnapshot.unlockedAncientSkills || []).length}/24 Unlocked)
                        </span>
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 text-amber-200 font-black">
                          {dinoSnapshot.ancientSkillPoints ?? (dinoSnapshot.tier === 'ancient' ? 2 : 0)} Skill Pts
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAncientSkillTreeModal(true)}
                        className="w-full py-1.5 rounded-lg bg-gradient-to-r from-amber-500 via-purple-600 to-fuchsia-600 hover:from-amber-400 hover:via-purple-500 hover:to-fuchsia-500 text-white font-black uppercase tracking-wider text-[9px] shadow-md cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        <span>
                          🔥 Open {dinoSnapshot.subspecies || 'Ancient'} Skill Tree ({getAncientSkillsForDino(dinoSnapshot).length} Unique Skills)
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Clockwise DNA Loci */}
              {DREAMCATCHER_RINGS.map((ring) => {
                const ringLoci = ALL_32_DREAMCATCHER_LOCI.filter((l) => l.ringIndex === ring.ringIndex);
                const revealedCount = ringLoci.filter((l) =>
                  DreamcatcherDNASystem.isLocusVisibleAtProgress(
                    l,
                    activeProgInfo.stageProgress,
                    dinoSnapshot.tier,
                    false
                  )
                ).length;

                return (
                  <div key={ring.ringIndex} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[9px] font-mono">
                      <span className="font-bold text-slate-300">
                        R{ring.ringIndex}: {ring.stageLabel}
                      </span>
                      <span className="text-emerald-300">
                        {revealedCount}/{ringLoci.length} Visible
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {ringLoci.map((locus) => {
                        const isVisible = DreamcatcherDNASystem.isLocusVisibleAtProgress(
                          locus,
                          activeProgInfo.stageProgress,
                          dinoSnapshot.tier,
                          false
                        );
                        const val = Number((dinoSnapshot as any)[locus.key] ?? locus.defaultVal);
                        return (
                          <div
                            key={locus.id}
                            className={`px-1.5 py-1 rounded border text-[9px] font-mono flex items-center justify-between ${
                              isVisible
                                ? 'bg-slate-900/80 border-white/20 text-white'
                                : 'bg-slate-950/60 border-white/5 text-slate-500'
                            }`}
                          >
                            {isVisible ? (
                              <>
                                <span className="truncate max-w-[85px]">{locus.shortLabel}</span>
                                <span className="text-emerald-300 font-bold">{val.toFixed(2)}x</span>
                              </>
                            ) : (
                              <>
                                <span className="flex items-center gap-1 text-slate-500">
                                  <Lock size={8} /> ???
                                </span>
                                <span className="text-[8px]">Locked</span>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* BOTTOM-LEFT: CLEAN HOLLOW CIRCLE JOYSTICK WITH DYNAMIC GREEN & YELLOW TURNING SPEED-CONE */}
        {!showVaultModal && (() => {
          const stNow = gameState.current;
          const activeTargetId = dinoSnapshot?.id || controlledDinoIdRef.current || controlledDinoId;
          const livePawn =
            stNow?.dinos?.find((d) => d && d.id === activeTargetId && d.health > 0 && !d.dead) ||
            dinoSnapshot;
          const rawRatio = livePawn
            ? typeof (livePawn as any)._smoothedSteeringSpeedRatio === 'number'
              ? (livePawn as any)._smoothedSteeringSpeedRatio
              : computeSmoothSteeringSpeedRatio(
                  livePawn,
                  stNow?.grid?.[Math.floor(livePawn.x)]?.[Math.floor(livePawn.y)]?.type,
                  stNow?.weather === 'MONSOON',
                  true
                )
            : 0;
          const prevVisualRatio = smoothedVisualGreenRatioRef.current;
          const visualSpeedRatio =
            prevVisualRatio + (rawRatio - prevVisualRatio) * 0.22;
          smoothedVisualGreenRatioRef.current =
            visualSpeedRatio < 0.002 && rawRatio === 0 ? 0 : visualSpeedRatio;
          const { greenHalfAngleDeg, yellowHalfAngleDeg } = getSteeringZonesForSpeed(
            smoothedVisualGreenRatioRef.current
          );
          // In 3D Perspective mode, joystick UP (-90 deg in SVG) aligns with cameraBaseYaw
          const screenHeadingDeg = (() => {
            const st = gameState.current as any;
            if (st?.isPure3DPerspective) {
              const refYaw = typeof st.cameraBaseYaw === 'number' ? st.cameraBaseYaw : (dinoSnapshot?.heading ?? 0);
              return (((dinoSnapshot?.heading ?? 0) - refYaw) * 180) / Math.PI - 90;
            }
            return (((dinoSnapshot?.heading ?? 0) + Math.PI / 4) * 180) / Math.PI;
          })();
          const steeringZone = dinoSnapshot?.steeringZone || 'green';
          const isRotLocked = Boolean(dinoSnapshot?.isRotationLocked);

          const polarToSvg = (r: number, deg: number) => {
            const rad = (deg * Math.PI) / 180;
            return {
              x: 50 + r * Math.cos(rad),
              y: 50 + r * Math.sin(rad),
            };
          };

          const buildSectorPath = (rInner: number, rOuter: number, startDeg: number, endDeg: number) => {
            const p1 = polarToSvg(rOuter, startDeg);
            const p2 = polarToSvg(rOuter, endDeg);
            const p3 = polarToSvg(rInner, endDeg);
            const p4 = polarToSvg(rInner, startDeg);
            const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
            return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)} L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)} A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)} Z`;
          };

          const greenSectorPath = buildSectorPath(14, 47, -greenHalfAngleDeg, greenHalfAngleDeg);
          const yellowLeftPath = buildSectorPath(16, 46, -yellowHalfAngleDeg, -greenHalfAngleDeg);
          const yellowRightPath = buildSectorPath(16, 46, greenHalfAngleDeg, yellowHalfAngleDeg);
          // Small bottom section for backward movement (57° to 123° in SVG screen space, centered at 90° straight down)
          const backwardSectorPath = buildSectorPath(18, 46, 57, 123);
          const isBackingUpNow = Boolean(dinoSnapshot?.isBackingUp);

          return (
            <div className="pointer-events-auto flex flex-col items-center gap-1.5 pb-1">
              <div
                ref={joystickBaseRef}
                onPointerDown={handleJoystickDown}
                onPointerMove={handleJoystickMove}
                onPointerUp={handleJoystickUp}
                onPointerCancel={handleJoystickUp}
                onLostPointerCapture={handleJoystickUp}
                className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-slate-950/30 backdrop-blur-[2px] border-2 border-dashed border-white/35 shadow-lg touch-none cursor-grab active:cursor-grabbing overflow-hidden"
              >
                {/* Fixed Screen-Space Small Backward Movement Sector at Bottom of Joystick */}
                <svg
                  viewBox="0 0 100 100"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                >
                  <path
                    d={backwardSectorPath}
                    fill={
                      isBackingUpNow
                        ? 'rgba(56, 189, 248, 0.46)'
                        : 'rgba(56, 189, 248, 0.18)'
                    }
                    stroke="rgba(125, 211, 252, 0.72)"
                    strokeWidth="0.95"
                  />
                </svg>

                {/* Dynamic Green & Yellow Speed-Maintenance Panels (Fixed in place at top like driving a vehicle; size adjusts by speed) */}
                <svg
                  viewBox="0 0 100 100"
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  style={{ transform: 'rotate(-90deg)' }}
                >
                  {/* Yellow Sectors: Good turning while maintaining current speed */}
                  <path
                    d={yellowLeftPath}
                    fill={
                      steeringZone === 'yellow'
                        ? 'rgba(250, 204, 21, 0.42)'
                        : 'rgba(250, 204, 21, 0.24)'
                    }
                    stroke="rgba(250, 204, 21, 0.65)"
                    strokeWidth="0.9"
                  />
                  <path
                    d={yellowRightPath}
                    fill={
                      steeringZone === 'yellow'
                        ? 'rgba(250, 204, 21, 0.42)'
                        : 'rgba(250, 204, 21, 0.24)'
                    }
                    stroke="rgba(250, 204, 21, 0.65)"
                    strokeWidth="0.9"
                  />
                  {/* Green Center Sector: Best area to build & maintain speed increase while turning */}
                  <path
                    d={greenSectorPath}
                    fill={
                      steeringZone === 'green'
                        ? 'rgba(52, 211, 153, 0.46)'
                        : 'rgba(52, 211, 153, 0.28)'
                    }
                    stroke="rgba(52, 211, 153, 0.85)"
                    strokeWidth="1.2"
                  />
                  {/* Forward Heading Tick */}
                  <line
                    x1="82"
                    y1="50"
                    x2="96"
                    y2="50"
                    stroke="rgba(167, 243, 208, 0.95)"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                </svg>

                {/* Subtle center anchor point */}
                <div className="
                  absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2
                  w-2 h-2 rounded-full bg-white/30 pointer-events-none
                " />

                {/* Control circle strictly anchored to center and translated directly via joystickKnobRef */}
                <div
                  ref={joystickKnobRef}
                  className={`absolute left-1/2 top-1/2 w-10 h-10 sm:w-11 sm:h-11 rounded-full border-2 shadow-md flex items-center justify-center pointer-events-none transition-colors ${
                    isBackingUpNow
                      ? 'bg-sky-400/50 border-sky-200'
                      : steeringZone === 'oversteer'
                        ? 'bg-amber-500/45 border-amber-300'
                        : steeringZone === 'yellow'
                          ? 'bg-yellow-400/45 border-yellow-200'
                          : 'bg-emerald-400/45 border-white/80'
                  }`}
                  style={{
                    transform: `translate3d(calc(-50% + ${joyPos.x}px), calc(-50% + ${joyPos.y}px), 0)`,
                  }}
                >
                  <div className="w-3 h-3 rounded-full bg-white/75" />
                </div>
              </div>
              <div className="flex items-center gap-1 text-[8.5px] font-mono text-slate-300/85 bg-slate-950/45 px-1.5 py-0.5 rounded border border-white/10">
                <span>
                  {isEggStageNow
                    ? `EGG ${eggIncubationPct}%`
                    : isBackingUpNow
                      ? 'BACKWARD'
                      : steeringZone !== 'green'
                        ? 'TURN IN PLACE'
                        : isHoldingRun
                          ? `RUN ${runMomPct}%`
                          : isCrouchingNow
                            ? 'CROUCH'
                            : isNappingNow
                              ? 'NAPPING'
                              : 'WALK'}
                </span>
                <span className="text-slate-500">·</span>
                <span
                  className={
                    isBackingUpNow
                      ? 'text-sky-300 font-bold'
                      : steeringZone !== 'green'
                        ? 'text-yellow-300 font-bold'
                        : 'text-emerald-300 font-bold'
                  }
                >
                  {isBackingUpNow
                    ? '0.44x BACKUP'
                    : steeringZone !== 'green'
                      ? 'TURN ONLY'
                      : '+FORWARD'}
                </span>
                {dinoSnapshot?.slideBrakeTimer && dinoSnapshot.slideBrakeTimer > 0 ? (
                  <span className="text-amber-300 font-bold">· SKID</span>
                ) : null}
              </div>
            </div>
          );
        })()}
      </div>

      {/* =====================================================================
          RIGHT COLUMN: MINIMIZED EXTRACT TIME BAR, NEST OBJECTIVE BOARD & ACTION ARC
         ===================================================================== */}
      <div className="flex flex-col justify-between items-end h-full max-w-[300px] sm:max-w-[340px] z-10">
        {/* TOP-RIGHT WRAPPER: EXTRACT TIME BAR + NEST OBJECTIVE BOARD DIRECTLY BELOW */}
        <div className="flex flex-col items-end gap-1.5">
          {/* TOP-RIGHT: MINIMIZED BY DEFAULT EXTRACT TIME BAR (Pops up on new info then minimizes again; click to toggle) */}
          <div className="pointer-events-auto flex items-center gap-1.5 bg-black/35 backdrop-blur-[2px] border border-white/15 rounded-full px-2.5 py-1 shadow-md">
            <button
              type="button"
              onClick={() => {
                if (extractPopupTimerRef.current) clearTimeout(extractPopupTimerRef.current);
                setIsExtractMinimized((v) => !v);
              }}
              className="flex items-center gap-1.5 text-left cursor-pointer"
              title="Tap to expand/minimize Extract & Map Status details"
            >
              <span className="text-[10px]">
                {liveWeather === 'STORM'
                  ? '⛈️'
                  : liveWeather === 'RAIN'
                    ? '🌧️'
                    : liveWeather === 'FOG'
                      ? '🌫️'
                      : liveIsNight
                        ? '🌙'
                        : '☀️'}
              </span>
              {dinoSnapshot && (
                <div className="flex items-center gap-1">
                  <span className="inline-block text-amber-300 text-[10px] font-black leading-none">
                    🏠
                  </span>
                  <span
                    className="inline-block text-white/90 text-xs font-black leading-none"
                    style={{
                      transform: isAtHomeNest ? 'none' : `rotate(${screenCompassAngleDeg - 90}deg)`,
                    }}
                  >
                    {isAtHomeNest ? '✓' : '↑'}
                  </span>
                  <span className="font-mono font-black text-xs text-white tabular-nums tracking-tight">
                    {extractMin}:{extractSec}
                  </span>
                </div>
              )}
            </button>

            {!isExtractMinimized && (
              <>
                <div className="flex items-center gap-1.5 pl-1 border-l border-white/15 text-[9.5px] font-mono font-bold text-slate-200 whitespace-nowrap">
                  <span>{liveWeather}</span>
                  <span className="text-amber-300">{liveTempC}°C</span>
                </div>
                {(() => {
                  const netStats = getLiveControllerNetworkStats();
                  const rxRateKBps = typeof netStats.rxKbps === 'number' ? netStats.rxKbps : netStats.kbps;
                  const dataLabel = `${rxRateKBps.toFixed(1)}KB/s`;
                  return (
                    <div className="flex items-center gap-1">
                      <div
                        title="Current Downstream Rate Per Second"
                        className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-950/65 border border-emerald-400/35 text-[9px] font-mono font-bold text-emerald-200 whitespace-nowrap"
                      >
                        <span>📡 ↓{dataLabel}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !lowDataMode;
                          handleToggleLowDataMode(next);
                        }}
                        className={`px-1.5 py-0.5 rounded-full border text-[8.5px] font-mono font-black uppercase tracking-wider transition-colors ${
                          lowDataMode
                            ? 'bg-amber-500/30 border-amber-300/80 text-amber-200'
                            : 'bg-slate-900/70 border-white/20 text-slate-300 hover:text-white'
                        }`}
                      >
                        {lowDataMode ? '⚡5KB/s' : '12Hz'}
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleTargetFps}
                        className={`px-1.5 py-0.5 rounded-full border text-[8.5px] font-mono font-black uppercase tracking-wider transition-colors ${
                          targetFps === 60
                            ? 'bg-cyan-500/25 border-cyan-300/70 text-cyan-200'
                            : 'bg-slate-900/70 border-white/20 text-amber-200'
                        }`}
                      >
                        {targetFps}FPS
                      </button>
                    </div>
                  );
                })()}
              </>
            )}

            {/* ONLY allow seeing the Extract button when time is 0 or reached the nest objective */}
            {dinoSnapshot && isExtractionReady && (
              <button
                type="button"
                disabled={isExtractingPawn}
                onClick={handleExtractAtHomeNest}
                className="px-2.5 py-0.5 rounded-full bg-white/90 hover:bg-white disabled:opacity-50 text-slate-950 font-black text-[10px] uppercase tracking-wider shadow animate-pulse"
                title="Extract dinosaur to DNA Roster"
              >
                {isExtractingPawn ? 'Saving...' : 'Extract'}
              </button>
            )}

            {/* Minimal Roster Icon to switch/respawn */}
            <button
              type="button"
              onClick={() => setShowVaultModal(true)}
              className="p-1 rounded-full hover:bg-white/15 text-white/80 hover:text-white transition-colors"
              title="Open Character Select & DNA Roster"
            >
              <Crown size={12} />
            </button>

            {/* Engine Graphics, 3D Audio, Controls & Skeletal Hitbox Settings */}
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                setShowEngineSettings(true);
              }}
              className="pointer-events-auto cursor-pointer p-1 rounded-full hover:bg-white/15 text-white/80 hover:text-amber-300 transition-colors"
              title="Engine Graphics, Audio, Controls & Hitbox Settings"
            >
              <SlidersHorizontal size={12} />
            </button>

            {/* Compact Report Button */}
            <button
              type="button"
              onClick={() => {
                setShowReportModal(true);
                refreshQaReports();
              }}
              className="px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-white/95 font-black text-[10px] uppercase tracking-wider flex items-center gap-1 transition-colors"
              title="Open On Going Bugs & New Mechanics QA Report Panel"
            >
              <ClipboardList size={11} />
              {!isExtractMinimized && <span>Report</span>}
            </button>

            {/* ONLY show the X button on the Server App (never on dedicated client) */}
            {!isDedicatedClient && (
              <button
                type="button"
                onClick={onClose}
                className="p-1 rounded-full hover:bg-white/20 text-white/80 hover:text-white transition-colors"
                title="Exit Live Controller Mode to Server Control"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* AUTOMATIC SPIRIT EVOLUTION UNLOCK POPUP FOR ANCIENT ONES */}
          {showSpiritEvolutionPopup && dinoSnapshot && !showVaultModal && (() => {
            const evolvedOptions = getEvolvedSubspeciesOptions(dinoSnapshot.subspecies || selectedSubspecies);
            return (
              <div className="pointer-events-auto w-72 sm:w-80 bg-slate-950/95 backdrop-blur-md border-2 border-purple-400/80 rounded-xl p-3 shadow-2xl text-white flex flex-col gap-2 z-50">
                <div className="flex items-center justify-between border-b border-purple-400/30 pb-1.5">
                  <div className="flex items-center gap-1.5">
                    <Sparkles size={14} className="text-purple-300" />
                    <span className="text-[10.5px] font-black uppercase tracking-wider text-purple-200">
                      Ancient Spirit Evolution Ready!
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      dismissedSpiritPopupKeyRef.current = `${dinoSnapshot.id}_${dinoSnapshot.groupSpiritLevel || 1}`;
                      setShowSpiritEvolutionPopup(false);
                    }}
                    className="text-slate-400 hover:text-white"
                    title="Dismiss (Can still evolve inside the DNA Panel)"
                  >
                    <X size={13} />
                  </button>
                </div>
                <p className="text-[9px] text-purple-100/90 leading-snug">
                  Your group has accumulated <strong>100 Shared Spirit</strong>! Choose an Evolved Sub-Species below to slowly grow into your awakened Ancient form with altered stats:
                </p>
                <div className="flex flex-col gap-1.5">
                  {evolvedOptions.map((opt) => (
                    <div
                      key={opt.id}
                      className="p-2 rounded-lg bg-purple-950/55 border border-purple-400/40 flex flex-col gap-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black text-amber-200">{opt.name}</span>
                        <span className="text-[8.5px] font-mono text-purple-300">{opt.title}</span>
                      </div>
                      <p className="text-[8.5px] text-slate-200 leading-tight">{opt.description}</p>
                      <div className="flex flex-wrap gap-1.5 text-[8px] font-mono text-emerald-300">
                        <span>HP +{(opt.statModifiers.maxHealthMult * 100 - 100).toFixed(0)}%</span>
                        <span>Bite +{(opt.statModifiers.biteForceMult * 100 - 100).toFixed(0)}%</span>
                        <span>Bone +{(opt.statModifiers.boneDensityMult * 100 - 100).toFixed(0)}%</span>
                        <span>Size +{opt.statModifiers.sizeBonus.toFixed(2)}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleChooseEvolvedSubspecies(opt.id)}
                        className="mt-1 w-full py-1 rounded bg-gradient-to-r from-purple-600 to-fuchsia-600 hover:from-purple-500 hover:to-fuchsia-500 text-white font-black uppercase tracking-wider text-[9px] shadow"
                      >
                        🧬 Evolve into {opt.name}
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowAncientSkillTreeModal(true)}
                    className="w-full py-1.5 rounded-lg bg-amber-500/25 hover:bg-amber-500/35 border border-amber-400/50 text-amber-200 font-black uppercase tracking-wider text-[8.5px] cursor-pointer"
                  >
                    🌳 Open {dinoSnapshot.subspecies || 'Ancient'} Skill Tree ({dinoSnapshot.ancientSkillPoints ?? 2} Pts)
                  </button>
                </div>
              </div>
            );
          })()}

          {/* ANCIENT ONE SKILL TREE QUICK BUTTON ON TOP RIGHT HUD */}
          {dinoSnapshot && !showVaultModal && (dinoSnapshot.tier === 'ancient' || (dinoSnapshot.unlockedAncientSkills || []).length > 0 || (dinoSnapshot.ancientSkillPoints || 0) > 0) && (
            <button
              type="button"
              onClick={() => setShowAncientSkillTreeModal(true)}
              className="pointer-events-auto w-[148px] sm:w-[168px] py-1.5 px-2 rounded-xl bg-gradient-to-r from-purple-950/90 via-fuchsia-950/90 to-amber-950/90 hover:from-purple-900 hover:to-amber-900 border border-amber-400/60 shadow-lg flex items-center justify-between text-[8.5px] font-mono text-white cursor-pointer"
              title={`Open the ${dinoSnapshot.subspecies || 'Ancient One'} Unique Skill Tree`}
            >
              <span className="font-black text-amber-200 truncate">
                🌳 SKILL TREE ({(dinoSnapshot.unlockedAncientSkills || []).length}/{getAncientSkillsForDino(dinoSnapshot).length})
              </span>
              <span className="px-1.5 py-0.5 rounded bg-amber-400/25 border border-amber-300/60 text-amber-200 font-black shrink-0">
                {dinoSnapshot.ancientSkillPoints ?? (dinoSnapshot.tier === 'ancient' ? 2 : 0)} PT
              </span>
            </button>
          )}

          {/* NEST OBJECTIVE BOARD (Directly below Extract panel on top right) */}
          {dinoSnapshot && !showVaultModal && (() => {
            const matriarchDistMeters = Math.round(distToMatriarchTiles * 2.5);
            const waterGoal = 2;
            const waterDone = Math.min(
              waterGoal,
              Math.max(
                (dinoSnapshot as any)?.waterSourcesReportedCount || 0,
                Array.isArray((dinoSnapshot as any)?.reportedWaterIds) ? (dinoSnapshot as any).reportedWaterIds.length : 0,
                (packNest as any)?.waterReportedCount || (packNest?.knownWaterPos ? 1 : 0)
              )
            );
            const foodGoal = 3;
            const foodDone = Math.min(
              foodGoal,
              Math.max(
                (dinoSnapshot as any)?.foodSourcesReportedCount || 0,
                Array.isArray((dinoSnapshot as any)?.reportedFoodIds) ? (dinoSnapshot as any).reportedFoodIds.length : 0,
                (packNest as any)?.foodReportedCount || (packNest?.knownFoodPos ? 1 : 0)
              )
            );
            const fedGoal = 4;
            const fedDone = Math.min(
              fedGoal,
              Math.max((dinoSnapshot as any)?.nestFeedCount || 0, packNest?.foodDeliveredCount || 0)
            );
            const vocalGoal = 3;
            const vocalDone = Math.min(
              vocalGoal,
              ((dinoSnapshot as any)?.packCallsCount || 0) + waterDone + foodDone
            );
            const mudGoal = 1;
            const isCurrentlyMudMasked = (dinoSnapshot?.mudCoatTimer || dinoSnapshot?.mudTimer || 0) > 0;
            const mudDone = isCurrentlyMudMasked ? 1 : 0;
            const growthStageProgressPct = Math.min(
              100,
              Math.max(0, Math.round((dinoSnapshot as any)?.growthProgress ?? ((dinoSnapshot?.age ?? 0) % 100)))
            );

            // Contextual world checks so objectives only appear when they make sense!
            const currentWeather = gameState.current?.weather || 'CLEAR';
            const isRainingOrStorm = currentWeather === 'RAIN' || currentWeather === 'STORM';
            const intrudingThreatNearNest = (gameState.current?.dinos || []).find(
              (other) =>
                other.id !== dinoSnapshot.id &&
                other.health > 0 &&
                !other.dead &&
                other.packId !== dinoSnapshot.packId &&
                (other.species === 'carnivore' || other.state === 'attacking') &&
                (Math.hypot(other.x - homeNest.x, other.y - homeNest.y) <= 10 ||
                  (packMatriarch && Math.hypot(other.x - packMatriarch.x, other.y - packMatriarch.y) <= 9))
            );
            const predatorNearby = (gameState.current?.dinos || []).some(
              (other) =>
                other.id !== dinoSnapshot.id &&
                other.health > 0 &&
                !other.dead &&
                other.species === 'carnivore' &&
                other.packId !== dinoSnapshot.packId &&
                Math.hypot(other.x - dinoSnapshot.x, other.y - dinoSnapshot.y) <= 28
            );
            const defendGoal = 1;
            const defendDone = Math.min(defendGoal, (dinoSnapshot as any)?.nestDefendCount || 0);
            const showDefendNestObjective = Boolean(intrudingThreatNearNest);

            const needsWoundHealing =
              (dinoSnapshot?.bleed || 0) > 0 ||
              Boolean(dinoSnapshot?.anatomicalDamage?.limbFractured) ||
              (dinoSnapshot?.health || 100) < (dinoSnapshot?.maxHealth || 100) * 0.65;

            // Show Water/Food objectives at the start (before first source is known), when holding an unreported discovery, or when thirsty/hungry
            const showWaterObjective =
              waterDone === 0 ||
              hasWaterDiscovery ||
              (dinoSnapshot?.thirst ?? 100) < 78 ||
              waterDone < waterGoal;
            const showFoodObjective =
              foodDone === 0 ||
              hasFoodDiscovery ||
              (dinoSnapshot?.hunger ?? 100) < 78 ||
              foodDone < foodGoal;

            // Show Mud Scent Mask objective when it's raining/monsoon, near water/mud, or when a predator is nearby and not yet mud-masked
            const showMudObjective =
              !isCurrentlyMudMasked &&
              (isRainingOrStorm || targetContext.nearWater || predatorNearby);

            // Show Feed Nest objective when holding food or when nest needs food deliveries
            const isHoldingFood = Boolean(dinoSnapshot?.carriedCorpse && dinoSnapshot.carriedCorpse.calories > 0);
            const showFeedNestObjective = isHoldingFood || fedDone < fedGoal;

            const allObjectives = [
              ...(showDefendNestObjective
                ? [
                    {
                      id: 'defend_nest',
                      label: `🛡️ Defend Nest (${intrudingThreatNearNest?.subspecies || 'Intruder'}!)`,
                      amountText: `${defendDone}/${defendGoal}`,
                      pct: intrudingThreatNearNest ? 50 : 100,
                      completed: false,
                      textColor: 'text-rose-200 font-bold animate-pulse',
                      badgeColor: 'text-rose-300',
                      barColor: 'bg-rose-500',
                    },
                  ]
                : []),
              ...(needsWoundHealing
                ? [
                    {
                      id: 'heal_wounds',
                      label: isNappingNow ? `🛌 Healing Wounds...` : `🛌 Hold Crouch: Nap & Heal`,
                      amountText: `${Math.round(((dinoSnapshot?.health || 100) / Math.max(1, dinoSnapshot?.maxHealth || 100)) * 100)}% HP`,
                      pct: Math.round(((dinoSnapshot?.health || 100) / Math.max(1, dinoSnapshot?.maxHealth || 100)) * 100),
                      completed: false,
                      textColor: 'text-teal-200',
                      badgeColor: 'text-teal-300',
                      barColor: 'bg-teal-400',
                    },
                  ]
                : []),
              ...(showMudObjective
                ? [
                    {
                      id: 'mud_mask',
                      label: isRainingOrStorm
                        ? `🌧️ Mud Mask in Rain (0% Scent)`
                        : predatorNearby
                          ? `🟫 Mud Mask vs Predator (0% Scent)`
                          : `🟫 Mud Scent Mask (0% Scent)`,
                      amountText: `${mudDone}/${mudGoal}`,
                      pct: mudDone * 100,
                      completed: isCurrentlyMudMasked,
                      textColor: 'text-orange-200',
                      badgeColor: 'text-orange-300',
                      barColor: 'bg-orange-400',
                    },
                  ]
                : []),
              ...(showWaterObjective
                ? [
                    {
                      id: 'water_scout',
                      label: hasWaterDiscovery
                        ? `📢 Vocalize Water (${matriarchDistMeters}m)`
                        : waterDone === 0
                          ? `💧 Find Nearest Water (${waterDone}/${waterGoal})`
                          : `💧 Water Sources (${waterDone}/${waterGoal})`,
                      amountText: `${waterDone}/${waterGoal}`,
                      pct: Math.min(100, Math.round(((waterDone + (hasWaterDiscovery ? 0.5 : 0)) / waterGoal) * 100)),
                      completed: waterDone >= waterGoal && !hasWaterDiscovery && (dinoSnapshot?.thirst ?? 100) >= 78,
                      textColor: 'text-sky-200',
                      badgeColor: 'text-sky-300',
                      barColor: 'bg-sky-400',
                    },
                  ]
                : []),
              ...(showFoodObjective
                ? [
                    {
                      id: 'food_scout',
                      label: hasFoodDiscovery
                        ? `📢 Vocalize Food (${matriarchDistMeters}m)`
                        : foodDone === 0
                          ? `🌿 Find Nearest Food (${foodDone}/${foodGoal})`
                          : `🌿 Food Sources (${foodDone}/${foodGoal})`,
                      amountText: `${foodDone}/${foodGoal}`,
                      pct: Math.min(100, Math.round(((foodDone + (hasFoodDiscovery ? 0.5 : 0)) / foodGoal) * 100)),
                      completed: foodDone >= foodGoal && !hasFoodDiscovery && (dinoSnapshot?.hunger ?? 100) >= 78,
                      textColor: 'text-emerald-200',
                      badgeColor: 'text-emerald-300',
                      barColor: 'bg-emerald-400',
                    },
                  ]
                : []),
              ...(showFeedNestObjective
                ? [
                    {
                      id: 'feed_nest',
                      label: isHoldingFood
                        ? `🪺 Deliver Food to Nest (${nestDistMeters}m)`
                        : `🪺 Feed Nest (${fedDone}/${fedGoal})`,
                      amountText: `${fedDone}/${fedGoal}`,
                      pct: Math.min(100, Math.round(((fedDone + (isHoldingFood ? 0.5 : 0)) / fedGoal) * 100)),
                      completed: fedDone >= fedGoal && !isHoldingFood,
                      textColor: 'text-amber-200',
                      badgeColor: 'text-amber-300',
                      barColor: 'bg-amber-400',
                    },
                  ]
                : []),
              {
                id: 'pack_chorus',
                label: `📢 Pack Chorus (${vocalDone}/${vocalGoal})`,
                amountText: `${vocalDone}/${vocalGoal}`,
                pct: Math.min(100, Math.round((vocalDone / vocalGoal) * 100)),
                completed: vocalDone >= vocalGoal,
                textColor: 'text-indigo-200',
                badgeColor: 'text-indigo-300',
                barColor: 'bg-indigo-400',
              },
              {
                id: 'stage_growth',
                label: `🧬 Stage Growth (${growthStageProgressPct}/100%)`,
                amountText: `${growthStageProgressPct}%`,
                pct: growthStageProgressPct,
                completed: dinoSnapshot?.tier === 'adult' && growthStageProgressPct >= 100,
                textColor: 'text-fuchsia-200',
                badgeColor: 'text-fuchsia-300',
                barColor: 'bg-fuchsia-400',
              },
            ];

            // Inject Dynamic Ancient Skill-Driven Nest Objectives (updates live as skills are selected & used!)
            const skillNestObjectives = getActiveSkillNestObjectives(dinoSnapshot);

            const combinedObjectives = [...skillNestObjectives, ...allObjectives];

            // Remove objectives as they are achieved, showing top 5 contextually relevant objectives (prioritizing active skill objectives)
            const activeObjectives = combinedObjectives.filter((o) => !o.completed).slice(0, 5);

            return (
              <div className="pointer-events-auto w-[148px] sm:w-[168px] bg-slate-950/60 backdrop-blur-[2px] border border-white/15 rounded-xl p-1.5 shadow-lg flex flex-col gap-1 text-white">
                {/* Minimized-by-default header button (click to toggle expand/minimize; auto-pops on new info) */}
                <button
                  type="button"
                  onClick={() => {
                    if (objectivePopupTimerRef.current) clearTimeout(objectivePopupTimerRef.current);
                    setIsObjectivesMinimized((v) => !v);
                  }}
                  className="flex flex-col gap-0.5 w-full text-left cursor-pointer"
                  title="Tap to expand/minimize Nest Objectives"
                >
                  <div className="flex items-center justify-between text-[8px] font-mono">
                    <span className="font-black uppercase tracking-tight text-amber-300">
                      🪺 NEST EXP {nestExpPct >= 100 ? '(READY)' : ''}
                    </span>
                    <span className="font-black text-white tabular-nums">
                      {nestExpPct}% {isObjectivesMinimized ? '▾' : '▴'}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-black/55 overflow-hidden border border-white/10">
                    <div
                      className={`h-full transition-all duration-300 ${
                        nestExpPct >= 100 ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                      }`}
                      style={{ width: `${Math.max(3, nestExpPct)}%` }}
                    />
                  </div>
                </button>

                {/* Egg Incubation Bar when inside Egg Stage (Always visible while in Egg) */}
                {isEggStageNow && (
                  <div className="flex flex-col gap-0.5 bg-amber-950/50 border border-amber-400/40 rounded-md p-1">
                    <div className="flex items-center justify-between text-[7.5px] font-mono">
                      <span className="font-black text-amber-200">🥚 HATCH EGG ({eggRemSec}s)</span>
                      <span className="font-bold text-amber-300">
                        {eggIncubationPct}/100%
                      </span>
                    </div>
                    <div className="w-full h-1 rounded-full bg-black/50 overflow-hidden">
                      <div
                        className="h-full bg-amber-400 transition-all duration-300"
                        style={{ width: `${eggIncubationPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Expanded Active Objectives (Auto-pops on new progress/discovery then minimizes again) */}
                {!isObjectivesMinimized && activeObjectives.length > 0 && (
                  <div className="flex flex-col gap-1 border-t border-white/10 pt-1">
                    {activeObjectives.map((obj) => (
                      <div key={obj.id} className="flex flex-col gap-0.5">
                        <div className="flex items-center justify-between text-[7.5px] font-mono leading-none gap-1">
                          <span className={`truncate ${obj.textColor}`}>{obj.label}</span>
                          <span className={`${obj.badgeColor} font-bold tabular-nums shrink-0`}>{obj.amountText}</span>
                        </div>
                        <div className="w-full h-1 rounded-full bg-black/45 overflow-hidden">
                          <div
                            className={`h-full ${obj.barColor} transition-all duration-300`}
                            style={{ width: `${Math.max(4, obj.pct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Single One-Time Vocalize Action Button (automatically shown when holding a discovery) */}
                {hasAnyDiscovery && (
                  <button
                    type="button"
                    onClick={handleTriggerVocalRelayReport}
                    disabled={!canVocalizeReport}
                    className={`mt-0.5 w-full py-1 px-1.5 rounded-md font-mono font-black text-[8px] uppercase tracking-tight flex items-center justify-center gap-1 border shadow transition-all ${
                      canVocalizeReport
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 border-emerald-200 animate-pulse cursor-pointer'
                        : 'bg-slate-900/80 text-amber-200 border-amber-400/40 opacity-85'
                    }`}
                  >
                    <Volume2 size={10} />
                    <span className="truncate">
                      {canVocalizeReport ? 'VOCALIZE (+5% EXP)' : `TO MATRIARCH (${matriarchDistMeters}m)`}
                    </span>
                  </button>
                )}
              </div>
            );
          })()}
        </div>

        {/* BOTTOM-RIGHT: CIRCULAR RIGHT-HAND ANDROID GAME THUMB ARC + CONDITIONAL INTERACT CIRCLE */}
        {!showVaultModal && (() => {
          const primaryBtn = isGrappling ? GRAPPLE_MORPH_BUTTONS[0] : standardButtons[0]; // ATTACK or SHAKE
          const arcBottomLeftBtn = isGrappling ? GRAPPLE_MORPH_BUTTONS[3] : standardButtons[1]; // RUN/DASH or RELEASE
          const arcMidDiagBtn = isGrappling ? GRAPPLE_MORPH_BUTTONS[1] : standardButtons[2]; // CROUCH/NAP or RIP FLESH
          const arcUpperLeftBtn = isGrappling ? GRAPPLE_MORPH_BUTTONS[2] : roarButtonConfig; // ROAR or ANCHOR
          const arcTopRightBtn = isGrappling ? null : sniffButtonConfig; // SNIFF

          const renderCircularGameButton = (
            btn: ActionButtonConfig,
            posClass: string,
            sizeClass: string,
            isPrimary = false,
            shortBadge?: string,
            tapHoldBadges?: { tap: string; hold: string }
          ) => {
            const isLockedInEgg = !isPrimary && isEggStageNow;
            const cd = cooldowns[btn.id];
            const maxCd = Math.max(400, Math.min(5000, cd?.duration || btn.holdCooldownMs || 1800));
            const rawRemaining = cd ? cd.until - nowTick : 0;
            const remainingMs = rawRemaining > 0 ? Math.min(maxCd, rawRemaining) : 0;
            const isOnCooldown = remainingMs > 0;
            const cdRatio = isOnCooldown ? Math.min(1, remainingMs / maxCd) : 0;

            const isHoldingThis = holdingButtonId === btn.id;
            const isLowStamina =
              btn.minStaminaTap !== undefined &&
              (dinoSnapshot?.stamina ?? 100) < btn.minStaminaTap;
            const isHandshakePending = pendingActionHandshake === btn.id;
            const isActionDisabled =
              isLockedInEgg ||
              isOnCooldown ||
              isLowStamina ||
              isHandshakePending ||
              Boolean(btn.disabledReason);

            const activeChargePct =
              btn.id === 'attack' && isChargingHeavy
                ? Math.max(holdProgress, heavyChargePct)
                : isHoldingThis && !(btn.id === 'dash' && isHoldingRun)
                  ? holdProgress
                  : 0;

            const circumference = 2 * Math.PI * 45;
            const ringPct = isOnCooldown ? cdRatio * 100 : activeChargePct;
            const strokeDashoffset = circumference - (ringPct / 100) * circumference;

            const cleanShortLabel =
              shortBadge ||
              btn.label
                .replace(/\s*\[[A-Z]\]/g, '')
                .replace(' ATTACK', '')
                .replace(' / DASH', '');

            const shortTapText =
              tapHoldBadges?.tap ||
              btn.tapTitle
                .replace(/^Tap:\s*/i, '')
                .split('(')[0]
                .trim();
            const shortHoldText =
              tapHoldBadges?.hold ||
              btn.holdTitle
                .replace(/^Hold:\s*/i, '')
                .split('(')[0]
                .trim();

            return (
              <button
                key={btn.id}
                type="button"
                disabled={isLockedInEgg}
                aria-disabled={isActionDisabled}
                onContextMenu={(e) => e.preventDefault()}
                onPointerDown={(e) => {
                  if (isLockedInEgg) return;
                  handleActionPointerDown(btn, e);
                }}
                onPointerUp={(e) => {
                  if (isLockedInEgg) return;
                  handleActionPointerUp(btn, e);
                }}
                onPointerCancel={(e) => {
                  if (isLockedInEgg) return;
                  handleActionPointerUp(btn, e);
                }}
                onLostPointerCapture={(e) => {
                  if (isLockedInEgg) return;
                  handleActionPointerUp(btn, e);
                }}
                title={isLockedInEgg ? 'Locked while inside Egg — Wriggle to hatch!' : `${btn.tapTitle} · ${btn.holdTitle}`}
                className={` ${posClass} ${sizeClass} rounded-full ${
                  isLockedInEgg ? 'bg-slate-900/35 border-slate-600/30 text-slate-500 opacity-20 grayscale pointer-events-none cursor-not-allowed' : `${btn.colorClass} ${btn.borderClass} text-white`
                } border-2 shadow-[0_4px_14px_rgba(0,0,0,0.65)] flex flex-col items-center justify-between py-1.5 px-1 transition-transform active:scale-90 touch-none select-none overflow-hidden ${
                  !isLockedInEgg && (isOnCooldown || isLowStamina || Boolean(btn.disabledReason)) ? 'opacity-45' : ''
                }`}
              >
                {/* SVG Circular Charge & Cooldown Ring */}
                {!isLockedInEgg && (activeChargePct > 0 || isOnCooldown || (btn.id === 'dash' && isHoldingRun)) && (
                  <svg
                    viewBox="0 0 100 100"
                    className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
                  >
                    <circle
                      cx="50"
                      cy="50"
                      r="45"
                      fill="none"
                      stroke="rgba(255,255,255,0.22)"
                      strokeWidth={isPrimary ? '6' : '5'}
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r="45"
                      fill="none"
                      stroke={
                        isOnCooldown
                          ? 'rgba(248, 113, 113, 0.95)'
                          : btn.id === 'dash' && isHoldingRun
                            ? 'rgba(165, 243, 252, 0.98)'
                            : 'rgba(253, 224, 71, 0.98)'
                      }
                      strokeWidth={isPrimary ? '6' : '5'}
                      strokeLinecap="round"
                      strokeDasharray={circumference}
                      strokeDashoffset={
                        btn.id === 'dash' && isHoldingRun && !isOnCooldown
                          ? circumference - (Math.max(15, runMomPct) / 100) * circumference
                          : strokeDashoffset
                      }
                    />
                  </svg>
                )}

                {/* Top Wrapped Tap (T:) Action Label inside Top Padding */}
                {isLockedInEgg ? (
                  <div className="relative z-10 w-[86%] flex items-center justify-center pt-0.5">
                    <span className="font-mono font-black text-slate-400 text-[6.8px] sm:text-[7.5px] text-center tracking-tight">
                      EGG STAGE
                    </span>
                  </div>
                ) : !isOnCooldown ? (
                  <div className="relative z-10 w-[86%] flex items-center justify-center pt-0.5">
                    <span
                      className={`font-mono font-black text-amber-200 text-center whitespace-normal break-words leading-[0.94] tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.98)] ${
                        isPrimary ? 'text-[8.8px] sm:text-[9.8px]' : 'text-[7.2px] sm:text-[8px]'
                      }`}
                    >
                      T:{shortTapText}
                    </span>
                  </div>
                ) : (
                  <span className="h-2" />
                )}

                {/* Centered Action Icon with Vertical Padding */}
                <div
                  className={`relative z-10 my-auto py-0.5 flex items-center justify-center shrink-0 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] ${
                    isPrimary ? 'scale-100' : 'scale-85'
                  }`}
                >
                  {btn.icon}
                </div>

                {/* Bottom Wrapped Hold (H:) Action Label inside Bottom Padding */}
                {isLockedInEgg ? (
                  <div className="relative z-10 w-[86%] flex items-center justify-center pb-0.5">
                    <span className="font-mono font-extrabold text-slate-400 text-[6.5px] sm:text-[7.2px] text-center tracking-tight">
                      LOCKED
                    </span>
                  </div>
                ) : !isOnCooldown ? (
                  <div className="relative z-10 w-[86%] flex items-center justify-center pb-0.5">
                    <span
                      className={`font-mono font-extrabold text-cyan-100 text-center whitespace-normal break-words leading-[0.94] tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.98)] ${
                        isPrimary ? 'text-[8.5px] sm:text-[9.5px]' : 'text-[7px] sm:text-[7.8px]'
                      }`}
                    >
                      H:{shortHoldText}
                    </span>
                  </div>
                ) : (
                  <span className="h-2" />
                )}

                {!isLockedInEgg && isOnCooldown && (
                  <div className="absolute inset-0 rounded-full bg-black/65 flex items-center justify-center z-20">
                    <span className="font-mono font-black text-[10px] sm:text-[11px] text-white tabular-nums">
                      {(remainingMs / 1000).toFixed(1)}s
                    </span>
                  </div>
                )}
              </button>
            );
          };

          const isPteroControl = (dinoSnapshot?.subspecies || selectedSubspecies) === 'Pterodactylus';
          const isPteroFlyingNow = Boolean(
            (dinoSnapshot as any)?.isFlying ?? (!isCrouchingNow && (dinoSnapshot?.flightAltitude ?? 0) > 6)
          );

          return (
            <div className="pointer-events-auto relative w-[248px] h-[200px] sm:w-[280px] sm:h-[224px] select-none">
              {/* Dedicated Circular WALLOW Button in Bottom-Right Controls Cluster when near muddy bank / shoreline */}
              {!isEggStageNow &&
                !isGrappling &&
                canWallowInMudNow &&
                renderCircularGameButton(
                  wallowButtonConfig,
                  'absolute right-[148px] bottom-[66px] sm:right-[164px] sm:bottom-[74px]',
                  'w-[56px] h-[56px] sm:w-[62px] sm:h-[62px]',
                  false,
                  wallowButtonConfig.label,
                  {
                    tap: 'Wallow [Q]',
                    hold: 'Mud Mask',
                  }
                )}

              {/* Conditional Circular INTERACT Button: ONLY viewable to the left of the action arc when near something to interact with */}
              {!isEggStageNow &&
                targetContext.interactMode !== 'interact' &&
                !targetContext.interactDisabled &&
                renderCircularGameButton(
                  interactButtonConfig,
                  'absolute right-[148px] bottom-[4px] sm:right-[164px] sm:bottom-[6px]',
                  'w-[56px] h-[56px] sm:w-[62px] sm:h-[62px]',
                  false,
                  interactButtonConfig.label,
                  {
                    tap: targetContext.interactMode === 'drink' ? 'Drink [E]' : targetContext.interactLabel === 'FEED NEST' ? 'Deliver [E]' : 'Eat [E]',
                    hold: targetContext.interactMode === 'drink' ? 'Drink [E]' : 'Grab/Drop',
                  }
                )}

              {/* Arc Slot 1 (Bottom-Left of Primary): RUN / DASH (or RELEASE in Grapple) */}
              {renderCircularGameButton(
                arcBottomLeftBtn,
                'absolute right-[86px] bottom-[2px] sm:right-[96px] sm:bottom-[4px]',
                'w-[54px] h-[54px] sm:w-[60px] sm:h-[60px]',
                false,
                isGrappling ? 'RELEASE' : isHoldingRun ? `${runMomPct}%` : 'DASH / RUN',
                isGrappling
                  ? { tap: 'Drop Jaw', hold: 'Release' }
                  : { tap: 'Dash', hold: isHoldingRun ? 'Running' : 'Run' }
              )}

              {/* Arc Slot 2 (Mid-Diagonal of Primary): CROUCH / NAP / FLY / LAND (or RIP FLESH in Grapple) */}
              {renderCircularGameButton(
                arcMidDiagBtn,
                'absolute right-[76px] bottom-[62px] sm:right-[86px] sm:bottom-[70px]',
                'w-[54px] h-[54px] sm:w-[60px] sm:h-[60px]',
                false,
                isGrappling
                  ? 'RIP'
                  : isNappingNow
                    ? 'NAPPING'
                    : isPteroControl
                      ? isPteroFlyingNow
                        ? 'LAND'
                        : 'FLY'
                      : isCrouchingNow
                        ? 'STAND'
                        : 'CROUCH',
                isGrappling
                  ? { tap: 'Rip Flesh', hold: 'Heavy Rip' }
                  : isNappingNow
                    ? { tap: 'Wake Up', hold: 'Healing' }
                    : isPteroControl
                      ? { tap: isPteroFlyingNow ? 'Land' : 'Take Off', hold: 'Nap' }
                      : { tap: isCrouchingNow ? 'Stand' : 'Crouch', hold: 'Nap/Heal' }
              )}

              {/* Arc Slot 3 (Upper-Left of Primary): ROAR (or ANCHOR in Grapple) */}
              {renderCircularGameButton(
                arcUpperLeftBtn,
                'absolute right-[48px] bottom-[118px] sm:right-[54px] sm:bottom-[130px]',
                'w-[54px] h-[54px] sm:w-[60px] sm:h-[60px]',
                false,
                isGrappling ? 'ANCHOR' : canVocalizeReport ? 'VOCALIZE' : 'ROAR',
                isGrappling
                  ? { tap: 'Brace', hold: 'Pin' }
                  : canVocalizeReport
                    ? { tap: 'Report +5%', hold: 'Chorus' }
                    : isYoungControlled
                      ? { tap: 'Hungry Cry', hold: 'SOS Call' }
                      : { tap: 'Pack Call', hold: 'Alpha Roar' }
              )}

              {/* Arc Slot 4 (Top-Right above Primary): SNIFF */}
              {arcTopRightBtn &&
                renderCircularGameButton(
                  arcTopRightBtn,
                  'absolute right-[2px] bottom-[86px] sm:right-[4px] sm:bottom-[96px]',
                  'w-[52px] h-[52px] sm:w-[58px] sm:h-[58px]',
                  false,
                  'SNIFF',
                  { tap: 'Scent Scan', hold: 'Deep Track' }
                )}

              {/* Primary Large Thumb Button (Bottom-Right Corner): ATTACK, SHAKE in Grapple, or WRIGGLE in Egg */}
              {renderCircularGameButton(
                primaryBtn,
                'absolute right-[2px] bottom-[2px] sm:right-[4px] sm:bottom-[4px]',
                'w-[72px] h-[72px] sm:w-[80px] sm:h-[80px]',
                true,
                isEggStageNow
                  ? eggIncubationPct >= 50
                    ? `WRIGGLE ${eggBreakChancePct}%`
                    : `EGG ${eggIncubationPct}%`
                  : isGrappling
                    ? 'SHAKE'
                    : isChargingHeavy
                      ? `${heavyChargePct}%`
                      : targetContext.attackButtonTitle.replace(' ATTACK', ''),
                isEggStageNow
                  ? {
                      tap: eggIncubationPct >= 50 ? `Wriggle (${eggBreakChancePct}%)` : `Incubating ${eggIncubationPct}%`,
                      hold: eggIncubationPct >= 50 ? 'Hatch Early' : `${eggRemSec}s to Hatch`,
                    }
                  : isGrappling
                    ? { tap: 'Neck Shake', hold: 'Crush' }
                    : {
                        tap: 'Quick Strike',
                        hold: targetContext.canGrabFood ? 'Grab Food/Heavy' : 'Heavy/Grab',
                      }
              )}
            </div>
          );
        })()}
      </div>

      {/* =====================================================================
          BOTTOM-MIDDLE HUD: ZELDA-STYLE BARS-ONLY HP & STAMINA (No background, no labels, hidden when 100%)
         ===================================================================== */}
      {!showVaultModal && dinoSnapshot && (() => {
        const hpVal = Math.max(0, Number(dinoSnapshot.health ?? 100));
        const maxHpVal = Math.max(1, Number(dinoSnapshot.maxHealth || 100));
        const hpPct = Math.max(0, Math.min(100, (hpVal / maxHpVal) * 100));
        const stamVal = Math.max(0, Number(dinoSnapshot.stamina ?? 100));
        const maxStamVal = Math.max(1, Number(dinoSnapshot.maxStamina || 100));
        const stamPct = Math.max(0, Math.min(100, (stamVal / maxStamVal) * 100));
        const isLowStamina = stamPct <= 30 || Boolean(dinoSnapshot.isExhausted);

        const showHpBar = hpPct < 99.5;
        const showStamBar = stamPct < 99.5;
        if (!showHpBar && !showStamBar) return null;

        return (
          <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 w-[150px] sm:w-[190px]">
            {showHpBar && (
              <div className="w-full h-2 rounded-full bg-black/40 overflow-hidden shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${
                    hpPct > 50 ? 'bg-emerald-500' : hpPct > 25 ? 'bg-amber-400' : 'bg-rose-500'
                  }`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
            )}
            {showStamBar && (
              <div className="w-full h-2 rounded-full bg-black/40 overflow-hidden shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
                <div
                  className={`h-full rounded-full transition-all duration-150 ${
                    isLowStamina ? 'bg-rose-500 animate-pulse' : stamPct < 50 ? 'bg-amber-400' : 'bg-sky-400'
                  }`}
                  style={{ width: `${stamPct}%` }}
                />
              </div>
            )}
          </div>
        );
      })()}

      {/* LOBBY MODAL: CRATER MARCH CLIENT LANDING PAGE & UNIFIED 3D CHARACTER SELECTOR */}
      {showVaultModal && (
        <div className="pointer-events-auto fixed inset-0 z-50 bg-slate-950 text-white overflow-y-auto">
          <div className="min-h-full w-full max-w-5xl mx-auto px-2.5 py-2 sm:px-4 sm:py-3 flex flex-col gap-2.5">
            {/* =====================================================================
                1. SERVER & TIKTOK LINKING SECTION
                   - FULL INFO VERSION: Shown ONLY when it's the first time opening the app or their previously entered name didn't auto-login (!sponsorProfile)
                   - MINIMIZED 1-LINE VERSION: Shown once logged in (sponsorProfile !== null)
               ===================================================================== */}
            {!sponsorProfile ? (
              <div className="rounded-2xl bg-slate-900/90 border border-white/15 p-3.5 sm:p-5 flex flex-col gap-4 shadow-2xl">
                {/* Top Full Header Row */}
                <div className="flex items-start justify-between gap-3 flex-wrap border-b border-white/10 pb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-400 shrink-0">
                      <Dna size={22} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-base sm:text-lg font-black tracking-tight uppercase text-white">
                          Crater March · Live Sponsor Controller
                        </h2>
                        <div
                          className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-mono font-black uppercase tracking-wider ${
                            !isServerOnline
                              ? 'bg-rose-500/25 border-rose-400/60 text-rose-200'
                              : isServerSleeping
                                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                                : 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${
                              !isServerOnline
                                ? 'bg-rose-400'
                                : isServerSleeping
                                  ? 'bg-amber-400 animate-pulse'
                                  : 'bg-emerald-400 animate-pulse'
                            }`}
                          />
                          <span>
                            {!isServerOnline
                              ? 'SERVER OFFLINE'
                              : isServerSleeping
                                ? 'SERVER SLEEPING'
                                : 'SERVER ONLINE'}
                          </span>
                        </div>
                      </div>
                      <p className="text-xs text-slate-300 mt-0.5">
                        Hatch from a Matriarch&apos;s nest egg, survive and grow your dinosaur in the live ecosystem, and extract at your Home Nest to permanently bank your 32-locus DNA!
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowDataConsentModal((v) => !v)}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 ${
                        lowDataMode
                          ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                          : 'bg-slate-800 hover:bg-slate-700 border-white/15 text-emerald-300'
                      }`}
                      title="Review Data Usage & Local Device Caching Settings"
                    >
                      <Shield size={14} />
                      <span>{lowDataMode ? '5KB/s Saver' : 'Data & Cache'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowHowToPlay((v) => !v)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-xs font-bold text-slate-200 flex items-center gap-1.5"
                    >
                      <Compass size={14} className="text-emerald-400" />
                      <span>{showHowToPlay ? 'Hide Guide' : 'How to Play'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowQrSharePanel((v) => !v)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-xs font-bold text-emerald-300 flex items-center gap-1.5"
                    >
                      <Copy size={14} />
                      <span>QR &amp; Join URL</span>
                    </button>
                    {!isDedicatedClient && (
                      <button
                        onClick={onClose}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/30 border border-white/15 text-slate-300"
                        title="Close Lobby"
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                </div>

                {/* Full Server Info + Full TikTok Linking Two-Column Grid */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-stretch">
                  {/* Left: Full Server Status & Ecosystem Telemetry */}
                  <div className="md:col-span-5 rounded-xl bg-slate-950/80 border border-white/10 p-3 flex flex-col justify-between gap-2.5">
                    <div>
                      <div className="text-[11px] font-mono font-black uppercase tracking-wider text-emerald-300">
                        Live Server Telemetry
                      </div>
                      <div className="grid grid-cols-2 gap-2 mt-2 text-xs font-mono">
                        <div className="p-2 rounded-lg bg-slate-900/80 border border-white/5">
                          <div className="text-[10px] text-slate-400">Active Dinosaurs</div>
                          <div className="text-sm font-black text-white">
                            {(gameState.current?.dinos || []).filter((d) => d.health > 0 && !d.dead).length} Alive
                          </div>
                        </div>
                        <div className="p-2 rounded-lg bg-slate-900/80 border border-white/5">
                          <div className="text-[10px] text-slate-400">Active Nests &amp; Eggs</div>
                          <div className="text-sm font-black text-amber-300">
                            {(gameState.current?.nests || []).filter((n) => !n.matriarchDied).length} Nests · {(gameState.current?.eggs || []).length} Eggs
                          </div>
                        </div>
                        <div className="p-2 rounded-lg bg-slate-900/80 border border-white/5">
                          <div className="text-[10px] text-slate-400">Island Weather</div>
                          <div className="text-sm font-black text-sky-300">
                            {gameState.current?.weather || 'CLEAR'} · {Math.round(gameState.current?.temperature ?? 26)}°C
                          </div>
                        </div>
                        <div className="p-2 rounded-lg bg-slate-900/80 border border-white/5">
                          <div className="text-[10px] text-slate-400">Controller Slots</div>
                          <div className="text-sm font-black text-emerald-300">
                            {maxControllers} Max Live
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-400 leading-relaxed">
                      Your TikTok handle is saved automatically on this device so future sessions log you straight into Character Select.
                    </div>
                  </div>

                  {/* Right: Full TikTok Account Linking Card */}
                  <div className="md:col-span-7 rounded-xl bg-slate-950/90 border border-[#25F4EE]/35 p-3.5 flex flex-col justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-black border border-[#FE2C55]/70 flex items-center justify-center shrink-0 shadow-md">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
                          <path
                            d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1Z"
                            fill="#ffffff"
                          />
                        </svg>
                      </div>
                      <div>
                        <div className="text-sm font-black uppercase tracking-wide text-white">
                          Link Your TikTok Account to Play
                        </div>
                        <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                          Enter your <span className="text-[#25F4EE] font-mono font-bold">@tiktok_username</span> below. Linking saves your extracted Dinosaur DNA across sessions, tracks your Consecutive Extraction Streak, and displays your name above your dinosaur on stream!
                        </p>
                      </div>
                    </div>

                    <form onSubmit={handleConnectTikTok} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <div className="relative flex items-center flex-1">
                        <span className="absolute left-3 text-sm font-mono font-black text-[#25F4EE] select-none">
                          @
                        </span>
                        <input
                          type="text"
                          value={handleInput}
                          onChange={(e) => setHandleInput(e.target.value.replace(/^@+/, ''))}
                          placeholder="your_tiktok_username"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          className="w-full pl-8 pr-3 py-2.5 rounded-xl bg-slate-900 border border-white/25 focus:border-[#25F4EE] focus:outline-none text-sm font-mono font-bold text-white placeholder:text-slate-500"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={isConnectingTikTokOAuth || !handleInput.trim() || !hasAcceptedDataConsent}
                        className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#FE2C55] to-[#25F4EE] hover:brightness-110 disabled:opacity-50 text-slate-950 text-xs font-black uppercase tracking-wider shrink-0 transition-transform active:scale-95 shadow-lg"
                        title={
                          !hasAcceptedDataConsent
                            ? 'Please accept the First-Time Join Data Usage & Local Caching confirmation below first'
                            : 'Link TikTok Account & Enter Character Select'
                        }
                      >
                        {isConnectingTikTokOAuth
                          ? 'Linking Account...'
                          : !hasAcceptedDataConsent
                            ? 'Accept Data Disclosure Below First ↓'
                            : 'Link TikTok & Select Character →'}
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            ) : (
              /* MINIMIZED SINGLE-LINE HEADER BAR ONCE LOGGED IN */
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2 flex-wrap lg:flex-nowrap">
                <div className="flex items-center gap-2 shrink-0">
                  <div className="w-6 h-6 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-400 shrink-0">
                    <Dna size={14} />
                  </div>
                  <span className="text-xs font-black tracking-tight uppercase hidden sm:inline">
                    CRATER MARCH
                  </span>
                  <div
                    className={`flex items-center gap-1 px-2 py-0.5 rounded-full border text-[9px] font-mono font-black uppercase tracking-wider ${
                      !isServerOnline
                        ? 'bg-rose-500/25 border-rose-400/60 text-rose-200'
                        : isServerSleeping
                          ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                          : 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        !isServerOnline
                          ? 'bg-rose-400'
                          : isServerSleeping
                            ? 'bg-amber-400 animate-pulse'
                            : 'bg-emerald-400 animate-pulse'
                      }`}
                    />
                    <span>
                      {!isServerOnline ? 'OFFLINE' : isServerSleeping ? 'SLEEPING' : 'ONLINE'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap justify-center">
                  <div className="w-5 h-5 rounded-md bg-black border border-[#FE2C55]/60 flex items-center justify-center shrink-0">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none">
                      <path
                        d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1Z"
                        fill="#ffffff"
                      />
                    </svg>
                  </div>
                  <span className="text-xs font-black text-white">
                    {sponsorProfile.displayHandle || sponsorProfile.handle}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-[9px] font-mono font-bold text-emerald-300">
                    #{rpcSlot || 1}/{maxControllers}
                  </span>
                  <span className="text-[10px] font-mono text-purple-300 font-bold">
                    {sponsorProfile.totalDnaShards || 0} Shards
                  </span>
                  <span className="text-[10px] font-mono text-orange-300 font-bold hidden sm:inline">
                    🔥 {sponsorProfile.extractionStreak || 0} Streak ({(sponsorProfile.expMultiplier || sponsorProfile.streakGrowthMultiplier || 1).toFixed(1)}x EXP)
                  </span>
                  <button
                    type="button"
                    onClick={() => setSponsorProfile(null)}
                    className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-white/15 text-[10px] font-bold text-slate-200"
                    title="Switch TikTok Handle"
                  >
                    Switch
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await logoutTikTokSession();
                      setActiveSponsorHandle('');
                      setHandleInput('');
                      setSponsorProfile(null);
                      setControlledDinoId('');
                      setDinoSnapshot(null);
                      showToast('Unlinked TikTok account.');
                    }}
                    className="p-1 rounded bg-rose-950/60 hover:bg-rose-900/70 border border-rose-400/35 text-rose-200"
                    title="Unlink TikTok Account"
                  >
                    <LogOut size={11} />
                  </button>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowDataConsentModal((v) => !v)}
                    className={`px-2 py-1 rounded-lg border text-[10px] font-bold flex items-center gap-1 ${
                      lowDataMode
                        ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                        : 'bg-slate-900 hover:bg-slate-800 border-white/15 text-emerald-300'
                    }`}
                    title="Data Usage & Local Asset Cache Settings"
                  >
                    <Shield size={12} />
                    <span className="hidden sm:inline">{lowDataMode ? '5KB/s' : 'Data'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowHowToPlay((v) => !v)}
                    className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/15 text-[10px] font-bold text-slate-200 flex items-center gap-1"
                  >
                    <Compass size={12} className="text-emerald-400" />
                    <span className="hidden sm:inline">{showHowToPlay ? 'Hide' : 'Guide'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowQrSharePanel((v) => !v)}
                    className="px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/15 text-[10px] font-bold text-emerald-300 flex items-center gap-1"
                  >
                    <Copy size={12} />
                    <span className="hidden sm:inline">QR</span>
                  </button>
                  {dinoSnapshot && sponsorProfile && (
                    <button
                      onClick={() => handlePossessExistingDino(dinoSnapshot)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[10px] font-black uppercase"
                    >
                      Resume →
                    </button>
                  )}
                  {!isDedicatedClient && (
                    <button
                      onClick={onClose}
                      className="p-1 rounded-lg bg-slate-900 hover:bg-rose-500/30 border border-white/15 text-slate-300"
                      title="Close Lobby"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* =====================================================================
                1B. FIRST-TIME JOIN DATA USAGE, ASSET DOWNLOAD & LOCAL CACHING CONSENT GATE
               ===================================================================== */}
            {(!hasAcceptedDataConsent || showDataConsentModal) && (
              <div className="my-2 rounded-2xl bg-slate-950/95 border-2 border-emerald-400/50 p-4 shadow-2xl text-slate-100 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center text-emerald-300 shrink-0">
                      <Shield size={18} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs sm:text-sm font-black uppercase tracking-wider text-white">
                          First-Time Join — Data Usage &amp; Local Asset Caching Disclosure
                        </span>
                        <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-[9px] font-mono font-bold text-emerald-300 uppercase">
                          Mobile Data Optimized
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-300 mt-0.5">
                        While your browser prepares the Live Controller environment below, please review and accept how game files and stream telemetry are downloaded and cached on your device.
                      </p>
                    </div>
                  </div>
                  {hasAcceptedDataConsent && (
                    <button
                      type="button"
                      onClick={() => setShowDataConsentModal(false)}
                      className="p-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/15 text-slate-300"
                      title="Close Disclosure"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                {/* Live File Synchronization Progress Bar while loading in background */}
                <div className="rounded-xl bg-slate-900/90 border border-emerald-400/30 p-2.5 flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-emerald-300 font-bold flex items-center gap-1.5">
                      {worldLoadState?.loading ? (
                        <RefreshCw size={11} className="animate-spin text-emerald-400" />
                      ) : (
                        <CheckCircle2 size={11} className="text-emerald-400" />
                      )}
                      {worldLoadState?.loading
                        ? worldLoadState.stage || 'Synchronizing 64×64 Caldera Terrain & Procedural Rigs...'
                        : 'World Map, Procedural 3D/2D Models & Audio Buffers Cached & Ready'}
                    </span>
                    <span className="text-white font-black tabular-nums">
                      {worldLoadState?.loading ? `${worldLoadState.progressPct}%` : '100% READY'}
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 to-cyan-400 transition-all duration-300"
                      style={{
                        width: `${worldLoadState?.loading ? Math.max(8, worldLoadState.progressPct) : 100}%`,
                      }}
                    />
                  </div>
                </div>

                {/* 3-Column Technical Breakdown: What is Downloaded, Where it is Stored, Live Stream Rate */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-[11px]">
                  <div className="rounded-xl bg-slate-900/75 border border-white/10 p-2.5 flex flex-col gap-1">
                    <div className="text-[10px] font-mono font-black uppercase tracking-wider text-cyan-300">
                      1. What Will Be Downloaded
                    </div>
                    <p className="text-slate-300 leading-relaxed text-[10.5px]">
                      • <strong>Caldera Map &amp; Flora (~380 KB):</strong> 64×64 terrain elevation grid, water pools, rock formations, and nest coordinates.<br />
                      • <strong>Procedural Rigs &amp; Audio (~720 KB):</strong> 3D/2D skeletal dinosaur geometries and synthesized WebAudio sound buffers.<br />
                      • <strong>Total Initial Download:</strong> ~1.1 MB (downloaded once, then reused from local cache).
                    </p>
                  </div>

                  <div className="rounded-xl bg-slate-900/75 border border-white/10 p-2.5 flex flex-col gap-1">
                    <div className="text-[10px] font-mono font-black uppercase tracking-wider text-emerald-300">
                      2. Where Files Are Cached
                    </div>
                    <p className="text-slate-300 leading-relaxed text-[10.5px]">
                      • <strong>Browser IndexedDB (<code className="text-emerald-200">primeval_echoes_asset_cache_v2</code>):</strong> Stores binary audio/texture blobs persistently on your device.<br />
                      • <strong>Browser LocalStorage (<code className="text-emerald-200">crater_cached_world_map_v1</code>):</strong> Caches static island terrain &amp; your extracted 32-locus Dinosaur DNA roster.<br />
                      • No files are installed outside your web browser sandbox.
                    </p>
                  </div>

                  <div className="rounded-xl bg-slate-900/75 border border-white/10 p-2.5 flex flex-col gap-1.5 justify-between">
                    <div>
                      <div className="text-[10px] font-mono font-black uppercase tracking-wider text-purple-300">
                        3. Live Telemetry Bandwidth Mode
                      </div>
                      <p className="text-slate-300 leading-relaxed text-[10.5px] mt-0.5">
                        Server <strong>View-Cone Culling</strong> only sends entities inside your dinosaur&apos;s vision cone (cutting ~80%+ of off-screen traffic). Choose your sync rate:
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handleToggleLowDataMode(false)}
                        className={`p-1.5 rounded-lg border text-left transition-all ${
                          !lowDataMode
                            ? 'bg-emerald-500/20 border-emerald-400 text-white'
                            : 'bg-slate-950/70 border-white/10 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <div className="text-[10px] font-black uppercase text-emerald-300">Standard (12Hz)</div>
                        <div className="text-[9px] font-mono">~18–24 KB/s · Smooth</div>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleLowDataMode(true)}
                        className={`p-1.5 rounded-lg border text-left transition-all ${
                          lowDataMode
                            ? 'bg-amber-500/25 border-amber-400 text-white'
                            : 'bg-slate-950/70 border-white/10 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <div className="text-[10px] font-black uppercase text-amber-300">Ultra-Low (3Hz)</div>
                        <div className="text-[9px] font-mono">≤ 5 KB/s · Data Saver</div>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Confirmation Checkbox & Accept Button */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-1 border-t border-white/10">
                  <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={consentCheckboxChecked}
                      onChange={(e) => setConsentCheckboxChecked(e.target.checked)}
                      className="w-4 h-4 rounded accent-emerald-400"
                    />
                    <span>
                      I understand the data usage (~{lowDataMode ? '4.5 KB/s' : '20 KB/s'} live telemetry) and consent to caching world &amp; asset files in my browser&apos;s local storage (IndexedDB &amp; LocalStorage).
                    </span>
                  </label>
                  <button
                    type="button"
                    disabled={!consentCheckboxChecked}
                    onClick={handleAcceptDataConsent}
                    className="w-full sm:w-auto px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 disabled:opacity-40 text-slate-950 font-black text-xs uppercase tracking-wider shrink-0 shadow-lg transition-transform active:scale-95"
                  >
                    Accept &amp; Initialize Live Controller →
                  </button>
                </div>
              </div>
            )}

            {/* =====================================================================
                1C. CLIENT WORLD LOADING SCREEN & CONNECTION SPEED / ETA BAR (COMPACT)
               ===================================================================== */}
            {worldLoadState && (worldLoadState.loading || worldLoadState.error) && (
              <div className="border-b border-emerald-400/30 py-1.5 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2 min-w-0">
                  <RefreshCw size={13} className="text-emerald-400 animate-spin shrink-0" />
                  <span className="text-[11px] font-black uppercase tracking-wider text-emerald-300 truncate">
                    {worldLoadState.error || worldLoadState.stage || 'Loading World...'}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 text-[10px] font-mono text-slate-300 shrink-0">
                  <span className="text-emerald-300 font-bold tabular-nums">
                    {worldLoadState.progressPct}%
                  </span>
                  {worldLoadState.error && onRetryWorldLoad && (
                    <button
                      type="button"
                      onClick={onRetryWorldLoad}
                      className="px-2 py-0.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black uppercase"
                    >
                      Retry
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Collapsible QR & Share Link Drawer */}
            {showQrSharePanel && (
              <div className="border-b border-white/10 py-2 flex flex-col sm:flex-row items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="bg-white p-1 rounded-lg shrink-0">
                    <img
                      src={getQrCodeImageUrl(getPublicJoinLink(simId), 96)}
                      alt="Scan QR Code to Join Live Server"
                      className="w-14 h-14 rounded block"
                    />
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <div className="text-[11px] font-black uppercase tracking-wider text-emerald-300">
                      Scan QR Code or Copy Link to Join Live Server
                    </div>
                    <code className="text-[10px] font-mono text-emerald-200 break-all">
                      {getPublicJoinLink(simId)}
                    </code>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={copyJoinLink}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-[11px] font-black flex items-center gap-1.5 shrink-0"
                >
                  {copiedLink ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedLink ? 'Copied URL' : 'Copy Join URL'}</span>
                </button>
              </div>
            )}

            {/* Collapsible High-Contrast How to Play Drawer */}
            {showHowToPlay && (
              <div className="rounded-2xl bg-slate-900/95 border-2 border-cyan-400/50 p-3.5 sm:p-4 text-xs sm:text-sm text-slate-100 shadow-2xl space-y-3">
                <div className="flex items-center justify-between border-b border-white/15 pb-2">
                  <span className="font-black text-amber-300 uppercase tracking-wide text-sm sm:text-base">
                    🦖 How To Play Guide — PC Keyboard/Mouse &amp; Touch Controls
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowHowToPlay(false)}
                    className="px-2.5 py-0.5 rounded-lg bg-white/15 hover:bg-white/25 text-white font-bold text-xs"
                  >
                    Hide Guide ✕
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-xl bg-slate-950/90 border border-cyan-400/35 p-3 space-y-1.5">
                    <div className="font-black text-cyan-300 uppercase text-xs sm:text-sm">
                      🖥️ PC Keyboard &amp; Mouse Controls (Works in Fullscreen)
                    </div>
                    <ul className="space-y-1 text-xs sm:text-[13px] text-slate-200 leading-snug">
                      <li><b className="text-emerald-300">W / A / S / D or Arrow Keys:</b> Move &amp; Steer (Green Cone = Forward Speed, Yellow = Turn)</li>
                      <li><b className="text-sky-300">Hold SHIFT / Tap X:</b> Hold Shift to Run · Tap X for Quick Dash</li>
                      <li><b className="text-rose-300">Tap / Hold SPACE:</b> Tap Space = Light Attack · Hold &amp; Release Space = Heavy Attack</li>
                      <li><b className="text-emerald-300">Tap / Hold E:</b> Drink Water, Eat Food, or Deliver to Nest (Hold E = Grab/Drop Food)</li>
                      <li><b className="text-amber-300">Tap Q (Near Shoreline):</b> Wallow in Mud (Creates Mud, Masks Scent to 0%, +18% Speed)</li>
                      <li><b className="text-teal-300">Tap C / Tap Z:</b> Tap C = Crouch Ambush (or Fly/Land) · Tap Z or Hold C = Lay &amp; Nap to Heal</li>
                      <li><b className="text-purple-300">Tap F or V / Tap R:</b> Sniff Scent Trails &amp; Food Calories (F/V) · Pack Roar / Relay (R)</li>
                      <li><b className="text-amber-200">Mouse Drag &amp; Scroll:</b> Drag screen to look around (turns head!) · Scroll wheel to zoom</li>
                    </ul>
                  </div>
                  <div className="rounded-xl bg-slate-950/90 border border-emerald-400/35 p-3 space-y-2">
                    <div className="font-black text-emerald-300 uppercase text-xs sm:text-sm">
                      🥚 Survival, Growth &amp; Ancient One Evolution
                    </div>
                    <p className="text-xs sm:text-[13px] text-slate-200 leading-relaxed">
                      <b className="text-rose-300">1. Hatch from Home Nest:</b> Select a species with an active Matriarch &amp; Egg. At 50% incubation, tap <b className="text-amber-300">Wriggle Shell (Space)</b> to break out early!
                    </p>
                    <p className="text-xs sm:text-[13px] text-slate-200 leading-relaxed">
                      <b className="text-emerald-300">2. Eat, Drink &amp; Grow to 100% Elder:</b> Hunt wild animals or graze lush flora within 1 tile reach. Grow through Hatchling → Juvenile → Adult → <b className="text-amber-200">100% Elder</b> to ascend into an <b className="text-purple-300">Ancient One</b>!
                    </p>
                    <p className="text-xs sm:text-[13px] text-slate-200 leading-relaxed">
                      <b className="text-amber-300">3. Spirit Power &amp; DNA Extraction:</b> Ancient Ones grow even larger through <b className="text-purple-300">Shared Pack Spirit</b>. Return to your Home Nest when extraction unlocks to permanently bank your 32-locus DNA!
                    </p>
                  </div>
                </div>
              </div>
            )}

            {sessionDeathBanner && (
              <div className="px-3 py-1.5 rounded-lg bg-rose-950/80 border border-rose-400/50 text-rose-200 text-xs font-bold flex items-center justify-between gap-2">
                <span>{sessionDeathBanner}</span>
                <button
                  onClick={() => setSessionDeathBanner(null)}
                  className="text-rose-300 hover:text-white shrink-0"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Compact Active Island Character Resume Strip (if player already has a live dino on the island) */}
            {sponsorProfile &&
              (() => {
                const cleanH = (sponsorProfile.handle || '').toLowerCase().replace(/^@+/, '');
                const activeIslandPawn =
                  dinoSnapshot ||
                  (gameState.current?.dinos || []).find(
                    (d) =>
                      d.health > 0 &&
                      !d.dead &&
                      d.isLiveControlled &&
                      d.possessedByControllerId &&
                      d.possessedByControllerId.toLowerCase().replace(/^@+/, '') === cleanH
                  );

                if (!activeIslandPawn) return null;

                const pawnHp = Math.round(
                  ((activeIslandPawn.health || 0) / Math.max(1, activeIslandPawn.maxHealth || 100)) * 100
                );
                const pawnProg = DreamcatcherDNASystem.computeStageAndOverallProgress(activeIslandPawn);

                return (
                  <div className="py-1.5 px-2.5 rounded-lg bg-emerald-950/35 border border-emerald-400/40 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <DreamcatcherDNA
                        tier={activeIslandPawn.tier}
                        growthProgress={pawnProg.stageProgress}
                        overallProgress={pawnProg.overallProgress}
                        dnaStats={activeIslandPawn as any}
                        size={28}
                      />
                      <div>
                        <div className="text-[11px] font-black uppercase text-emerald-300">
                          Active on Island: {formatDisplayHandle(activeIslandPawn.name)} ({activeIslandPawn.subspecies})
                        </div>
                        <div className="text-[10px] font-mono text-slate-300">
                          HP {pawnHp}% · {activeIslandPawn.tier.toUpperCase()} · {(activeIslandPawn.size || 0.38).toFixed(2)}x
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isSpawningPawn}
                      onClick={() => handlePossessExistingDino(activeIslandPawn)}
                      className="px-3 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-[11px] uppercase tracking-wider shrink-0"
                    >
                      {isSpawningPawn ? 'Confirming...' : 'Resume Live Control →'}
                    </button>
                  </div>
                );
              })()}

            {/* =====================================================================
                2. CHARACTER SELECTION WORKFLOW (SHOWN AFTER TIKTOK LOGIN)
                   - Top Button: "Select Character" -> Opens 14-Species 3D Model Grid.
                     When a character is clicked, minimizes grid and changes button name to the selected character!
                   - Below: Front-Angle 3D Viewer (Height matched to Green Height Bar)
                   - Under that: Egg colored with spots matching Egg DNA Potential (Left) + Character & Group Info (Right)
                   - Below: Previous Saved DNA vs. Egg DNA Comparison (with Consecutive Extraction Higher-DNA Selection Chance)
                   - Bottom: Spawn Button
               ===================================================================== */}
            {sponsorProfile &&
              (() => {
                const activeSubspecies = selectedSubspecies;
                const avail = getSpeciesNestAndEggAvailability(
                  gameState.current,
                  activeSubspecies
                );
                const etaMin = Math.floor(avail.gestationEtaSeconds / 60);
                const etaSec = (avail.gestationEtaSeconds % 60).toString().padStart(2, '0');
                const readySpeciesCount = PLAYABLE_SPECIES_ROSTER.filter(
                  (sp) => getSpeciesNestAndEggAvailability(gameState.current, sp.id).canSelect
                ).length;
                const adultMetrics = SPECIES_ADULT_HEIGHT_METERS[activeSubspecies] || {
                  heightM: 3.0,
                  lengthM: 7.5,
                };

                const eggPot = avail.eggDnaPotential;
                const eggHue = eggPot.packHue;

                // Render DNA-Potential Spotted Egg Graphic:
                // Spots are colored & sized based on the Egg's actual DNA Loci Potential:
                // - Amber/Gold spots = Bone Density & Muscle Mass (Ring I)
                // - Sky/Cyan spots = Olfactory Receptor & Sensory (Ring II)
                // - Emerald/Green spots = Metabolic Efficiency & Growth Hormone (Ring III)
                // - Purple/Violet spots = Cellular Regeneration & Vitality (Ring IV)
                const renderDnaPotentialEggSvg = (sizePx = 88) => {
                  const boneSpotR = Math.max(2.0, Math.min(4.2, (eggPot.boneDensity - 0.85) * 6.5));
                  const muscleSpotR = Math.max(1.8, Math.min(4.0, (eggPot.muscleMass - 0.85) * 6.2));
                  const olfSpotR = Math.max(1.8, Math.min(4.0, (eggPot.olfactoryReceptor - 0.85) * 6.2));
                  const metaSpotR = Math.max(2.0, Math.min(4.2, (eggPot.metabolicEfficiency - 0.85) * 6.5));
                  const growthSpotR = Math.max(1.8, Math.min(3.8, (eggPot.growthHormone - 0.85) * 6.0));
                  const regenSpotR = Math.max(1.8, Math.min(3.8, (eggPot.cellularRegeneration - 0.85) * 6.0));

                  return (
                    <svg
                      width={sizePx}
                      height={sizePx}
                      viewBox="0 0 64 64"
                      className="shrink-0 overflow-visible drop-shadow-[0_4px_12px_rgba(0,0,0,0.85)]"
                      title={`${activeSubspecies} Egg · DNA Potential ${eggPot.avgMultiplier}x (${eggPot.potentialPct}%)`}
                    >
                      <defs>
                        <radialGradient id={`dnaEggShell_${eggHue}`} cx="36%" cy="28%" r="68%">
                          <stop offset="0%" stopColor={`hsl(${eggHue}, 36%, 84%)`} />
                          <stop offset="55%" stopColor={`hsl(${eggHue}, 32%, 62%)`} />
                          <stop offset="100%" stopColor={`hsl(${eggHue}, 38%, 34%)`} />
                        </radialGradient>
                      </defs>
                      {/* Organic Woven Twig & Moss Nest Base */}
                      <ellipse cx="32" cy="54" rx="22" ry="6" fill="#3e2b1d" />
                      <ellipse cx="32" cy="52.8" rx="18" ry="4" fill="#365824" />
                      {/* Egg Shell Silhouette */}
                      <path
                        d="M32 7 C20 7, 14 25, 14.5 39 C15 49.5, 22.5 54.5, 32 54.5 C41.5 54.5, 49 49.5, 49.5 39 C50 25, 44 7, 32 7 Z"
                        fill={`url(#dnaEggShell_${eggHue})`}
                        stroke="rgba(255,255,255,0.35)"
                        strokeWidth="1.4"
                      />
                      {/* DNA Potential Spots Colored by Genetic Ring Strength */}
                      {/* Bone & Muscle Spots (Amber / Gold) */}
                      <circle cx="25" cy="21" r={boneSpotR} fill="#fbbf24" fillOpacity="0.88" />
                      <circle cx="38" cy="28" r={muscleSpotR} fill="#f59e0b" fillOpacity="0.82" />
                      {/* Olfactory / Sensory Spots (Sky Cyan) */}
                      <circle cx="35" cy="17" r={olfSpotR} fill="#38bdf8" fillOpacity="0.86" />
                      <circle cx="22" cy="33" r={olfSpotR * 0.85} fill="#0ea5e9" fillOpacity="0.8" />
                      {/* Metabolic & Growth Spots (Emerald Green) */}
                      <circle cx="28" cy="39" r={metaSpotR} fill="#34d399" fillOpacity="0.9" />
                      <circle cx="40" cy="40" r={growthSpotR} fill="#10b981" fillOpacity="0.85" />
                      {/* Cellular Regeneration Spots (Purple / Violet) */}
                      <circle cx="31" cy="28" r={regenSpotR} fill="#c084fc" fillOpacity="0.85" />
                      <circle cx="23" cy="44" r={regenSpotR * 0.8} fill="#a855f7" fillOpacity="0.78" />
                    </svg>
                  );
                };

                const sameSpeciesSavedDinos = (sponsorProfile.savedDinos || []).filter(
                  (sd) => sd && sd.subspecies === activeSubspecies
                );
                const activeSavedDino =
                  sameSpeciesSavedDinos.find((sd) => sd.id === selectedSavedDinoId) ||
                  sameSpeciesSavedDinos[0] ||
                  null;
                const consecExtractions = Math.max(
                  1,
                  sponsorProfile.extractionStreak || activeSavedDino?.extractionsCompleted || 1
                );
                const higherDnaChancePct = Math.min(95, 50 + consecExtractions * 12);

                const hasValidActiveSelection = Boolean(
                  hasPickedGridCharacter &&
                    avail.hasNest &&
                    !avail.comingSoon &&
                    !currentSpeciesInfo.comingSoon
                );

                return (
                  <div className="flex flex-col gap-2.5">
                    {/* =================================================================
                        STEP 1: "SELECT CHARACTER" BUTTON & MINIMIZABLE 3D MODEL GRID
                       ================================================================= */}
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (!hasValidActiveSelection) {
                            setIsCharacterGridOpen(true);
                            return;
                          }
                          setIsCharacterGridOpen((prev) => !prev);
                        }}
                        className={`flex-1 py-2 px-3 rounded-xl border font-black text-xs sm:text-sm uppercase tracking-wider flex items-center justify-between gap-2 transition-all ${
                          isCharacterGridOpen || !hasValidActiveSelection
                            ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200 shadow-[0_0_16px_rgba(16,185,129,0.2)]'
                            : 'bg-slate-900 hover:bg-slate-800 border-white/20 text-white'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-mono text-[10px] font-black shrink-0">
                            {hasValidActiveSelection && !isCharacterGridOpen ? 'SELECTED' : 'CHARACTER SELECT'}
                          </span>
                          <span className="truncate">
                            {hasValidActiveSelection
                              ? `${currentSpeciesInfo.label} (${activeSubspecies})`
                              : `Select Character (${readySpeciesCount} Species with Eggs Ready)`}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-[10px] font-mono">
                          {hasValidActiveSelection && (
                            <span className="text-emerald-300">
                              👥 {avail.groupCount} · 🥚 {avail.availableEggs}
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-white/10 text-slate-200">
                            {!hasValidActiveSelection
                              ? 'Pick a Species Below ▼'
                              : isCharacterGridOpen
                                ? 'Minimize Grid ▲'
                                : 'Change Character ▼'}
                          </span>
                        </div>
                      </button>
                    </div>

                    {/* EXPANDABLE 14-SPECIES 3D MODEL GRID */}
                    {(isCharacterGridOpen || !hasValidActiveSelection) && (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 py-1">
                        {PLAYABLE_SPECIES_ROSTER.map((sp) => {
                          const spAvail = getSpeciesNestAndEggAvailability(gameState.current, sp.id);
                          const isComingSoon = Boolean(sp.comingSoon || spAvail.comingSoon);
                          const isSelectedCard =
                            !isComingSoon &&
                            hasValidActiveSelection &&
                            sp.id === activeSubspecies;
                          const hasEggReady = !isComingSoon && spAvail.canSelect;
                          const spEtaMin = Math.floor(spAvail.gestationEtaSeconds / 60);
                          const spEtaSec = (spAvail.gestationEtaSeconds % 60).toString().padStart(2, '0');

                          return (
                            <button
                              key={sp.id}
                              type="button"
                              disabled={isComingSoon}
                              onClick={() => {
                                if (isComingSoon) return;
                                setSelectedSubspecies(sp.id);
                                const matchingSave = (sponsorProfile.savedDinos || []).find(
                                  (sd) => sd && sd.subspecies === sp.id
                                );
                                userChoseNewEggRef.current = false;
                                setSelectedSavedDinoId(matchingSave ? matchingSave.id : null);
                                if (spAvail.hasNest) {
                                  setHasPickedGridCharacter(true);
                                  setIsCharacterGridOpen(false);
                                } else {
                                  setHasPickedGridCharacter(false);
                                  setIsCharacterGridOpen(true);
                                  showToast(`No active ${sp.label} nest right now — pick a species with an active nest!`);
                                }
                              }}
                              className={`relative h-[108px] sm:h-[116px] rounded-xl border p-1.5 flex flex-col justify-between text-left transition-all overflow-hidden group ${
                                isComingSoon
                                  ? 'border-white/5 bg-slate-950/90 opacity-55 grayscale cursor-not-allowed select-none'
                                  : isSelectedCard
                                    ? 'border-emerald-400 bg-emerald-950/30 shadow-[0_0_14px_rgba(16,185,129,0.3)]'
                                    : hasEggReady
                                      ? 'border-white/20 bg-slate-900/75 hover:border-emerald-400/60 hover:bg-slate-900 cursor-pointer'
                                      : 'border-white/10 bg-slate-950/75 hover:border-white/25 cursor-pointer'
                              }`}
                            >
                              {/* 3D Character Model Thumbnail (Only rendered for characters with their own matching 3D model) */}
                              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                {isComingSoon ? (
                                  <div className="w-12 h-12 rounded-full bg-slate-900/80 border border-white/10 flex items-center justify-center text-slate-600 font-mono text-lg font-black">
                                    ?
                                  </div>
                                ) : (
                                  <CharacterGrid3DThumbnail
                                    subspecies={sp.id}
                                    grayedOut={!hasEggReady}
                                  />
                                )}
                              </div>

                              {/* TOP CORNERS: Matriarch Info (if Egg Available) or Species Label */}
                              <div className="relative z-10 w-full flex items-start justify-between gap-1">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase truncate max-w-[68%] ${
                                    isComingSoon
                                      ? 'bg-slate-950/90 text-slate-500 border border-white/5'
                                      : hasEggReady
                                        ? 'bg-slate-950/85 text-white border border-white/15'
                                        : 'bg-slate-950/80 text-slate-400'
                                  }`}
                                >
                                  {sp.label}
                                </span>

                                {!isComingSoon && hasEggReady && spAvail.hasMatriarch ? (
                                  <span
                                    className="px-1 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 text-[8.5px] font-mono font-black text-amber-200 shrink-0 flex items-center gap-0.5"
                                    title={`Matriarch ${spAvail.matriarchName} (${spAvail.matriarchTier} · HP ${spAvail.matriarchHpPct}% · DNA ${spAvail.eggDnaPotential.avgMultiplier}x)`}
                                  >
                                    <Crown size={9} className="text-amber-300" />
                                    <span>{spAvail.eggDnaPotential.avgMultiplier}x</span>
                                  </span>
                                ) : null}
                              </div>

                              {/* CENTER OVERLAY WHEN COMING SOON OR NO EGG AVAILABLE */}
                              {isComingSoon ? (
                                <div className="relative z-10 my-auto mx-auto px-2.5 py-1 rounded-lg bg-slate-950/95 border border-slate-700/70 flex items-center gap-1.5 text-[9px] font-mono font-black uppercase tracking-wider text-slate-400">
                                  <span>COMING SOON</span>
                                </div>
                              ) : (
                                !hasEggReady && (
                                  <div className="relative z-10 my-auto mx-auto px-2 py-1 rounded-lg bg-slate-950/90 border border-white/15 flex items-center gap-1.5 text-[9px] font-mono font-bold text-slate-300">
                                    {spAvail.waitingToLayEgg ? (
                                      <>
                                        <RefreshCw size={11} className="text-amber-400 animate-spin shrink-0" />
                                        <span className="text-amber-200">Laying Egg...</span>
                                      </>
                                    ) : spAvail.hasNest && spAvail.hasMatriarch ? (
                                      <>
                                        <RefreshCw size={11} className="text-amber-400 animate-spin shrink-0" />
                                        <span className="text-amber-300 tabular-nums">
                                          {spEtaMin}:{spEtaSec} ({spAvail.gestationProgress}%)
                                        </span>
                                      </>
                                    ) : (
                                      <span className="text-slate-500">
                                        {spAvail.hasNest ? 'No Matriarch' : 'No Nest'}
                                      </span>
                                    )}
                                  </div>
                                )
                              )}

                              {/* BOTTOM CORNERS: Bottom-Left = Group Count | Bottom-Right = Egg Count */}
                              <div className="relative z-10 w-full flex items-end justify-between gap-1 mt-auto">
                                {isComingSoon ? (
                                  <span className="px-1.5 py-0.5 rounded text-[8.5px] font-mono font-bold bg-slate-950/85 text-slate-500 w-full text-center">
                                    3D Model Coming Soon
                                  </span>
                                ) : (
                                  <>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-black flex items-center gap-1 ${
                                        hasEggReady
                                          ? 'bg-slate-950/85 text-sky-300 border border-sky-400/35'
                                          : 'bg-slate-950/80 text-slate-500'
                                      }`}
                                      title={`${spAvail.groupCount} dinosaurs in group`}
                                    >
                                      <span>👥</span>
                                      <span>{spAvail.groupCount}</span>
                                    </span>

                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-black flex items-center gap-1 ${
                                        hasEggReady
                                          ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-400/50'
                                          : 'bg-slate-950/80 text-slate-500'
                                      }`}
                                      title={`${spAvail.availableEggs} eggs available`}
                                    >
                                      <span>🥚</span>
                                      <span>{spAvail.availableEggs}</span>
                                    </span>
                                  </>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {/* =================================================================
                        STEP 2 & 3: MAIN 3D VIEWER (HEIGHT MATCHED TO GREEN HEIGHT BAR)
                                    + EGG WITH DNA POTENTIAL SPOTS & CHARACTER INFO
                                    + SAVED DNA VS EGG DNA COMPARISON
                                    (Only shown once a character with an active nest is selected)
                       ================================================================= */}
                    {hasValidActiveSelection && (
                    <div className="grid grid-cols-1 landscape:grid-cols-12 lg:grid-cols-12 gap-3 items-stretch">
                      {/* Left Column (6 cols in widescreen): 3D Character Viewer Locked to Green Height Bar */}
                      <div className="landscape:col-span-6 lg:col-span-6 flex flex-col justify-between gap-1.5">
                        <div className="relative flex items-center gap-1.5 flex-1 min-h-[175px] landscape:min-h-[215px] lg:min-h-[235px]">
                          <button
                            type="button"
                            onClick={handlePrevSpecies}
                            className="h-9 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/15 text-white font-black text-[11px] uppercase tracking-wider flex items-center justify-center gap-1 shrink-0 transition-transform active:scale-95"
                            title="Previous Dinosaur Species"
                          >
                            <ChevronLeft size={15} />
                            <span>Prev</span>
                          </button>

                          <div className="flex-1 h-full min-w-0">
                            <CharacterSelect3DPreview
                              subspecies={activeSubspecies}
                              mode={activeSavedDino ? 'dino' : 'egg'}
                              tier={activeSavedDino?.tier || 'adult'}
                              className="w-full h-full"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={handleNextSpecies}
                            className="h-9 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/15 text-white font-black text-[11px] uppercase tracking-wider flex items-center justify-center gap-1 shrink-0 transition-transform active:scale-95"
                            title="Next Dinosaur Species"
                          >
                            <span>Next</span>
                            <ChevronRight size={15} />
                          </button>
                        </div>
                      </div>

                      {/* Right Column (6 cols in widescreen):
                          1) Egg with DNA Potential Spots (Left) + Character & Group Info (Right)
                          2) Saved DNA vs Egg DNA Comparison (if Saved DNA exists)
                          3) Spawn Button */}
                      <div className="landscape:col-span-6 lg:col-span-6 flex flex-col justify-between gap-2.5 landscape:border-l lg:border-l border-white/10 landscape:pl-3 lg:pl-3">
                        {/* A. EGG COLORED WITH DNA POTENTIAL SPOTS (LEFT) + CHARACTER & GROUP INFO (RIGHT) */}
                        <div className="flex items-center gap-3 pb-2 border-b border-white/10">
                          {/* Left: Spotted DNA Potential Egg */}
                          <div className="flex flex-col items-center shrink-0">
                            {renderDnaPotentialEggSvg(78)}
                            <span className="mt-0.5 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/35 text-[9px] font-mono font-black text-emerald-300">
                              Egg DNA {eggPot.avgMultiplier}x ({eggPot.potentialPct}%)
                            </span>
                          </div>

                          {/* Right: Species, Subspecies, Group Count, Eggs, Matriarch & Spot Legend */}
                          <div className="flex-1 min-w-0 flex flex-col gap-1">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <h3 className="text-sm sm:text-base font-black text-white truncate">
                                {currentSpeciesInfo.label}
                              </h3>
                              <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-mono font-bold text-slate-200">
                                {currentSpeciesInfo.diet} · {selectedArchetype.archetypeTitle}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[10px] font-mono mt-0.5">
                              <div className="px-2 py-1 rounded bg-slate-900/90 border border-white/10">
                                <span className="text-slate-400 block text-[8.5px]">GROUP SIZE</span>
                                <span className="text-sky-300 font-black">👥 {avail.groupCount} Members</span>
                              </div>
                              <div className="px-2 py-1 rounded bg-slate-900/90 border border-white/10">
                                <span className="text-slate-400 block text-[8.5px]">NEST EGGS</span>
                                <span className="text-emerald-300 font-black">
                                  🥚 {avail.availableEggs} {avail.availableEggs === 1 ? 'Egg' : 'Eggs'}
                                </span>
                              </div>
                              <div className="px-2 py-1 rounded bg-slate-900/90 border border-white/10 col-span-2 sm:col-span-1">
                                <span className="text-slate-400 block text-[8.5px]">MATRIARCH</span>
                                <span className="text-amber-300 font-black truncate block">
                                  {avail.hasMatriarch
                                    ? `👑 ${avail.matriarchTier.toUpperCase()} (${avail.matriarchHpPct}% HP)`
                                    : 'No Matriarch'}
                                </span>
                              </div>
                            </div>

                            {/* Egg Spot Color DNA Potential Breakdown */}
                            <div className="flex items-center gap-2 flex-wrap text-[9.5px] font-mono text-slate-300 mt-0.5">
                              <span className="flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />
                                Bone/Muscle {eggPot.boneDensity}x
                              </span>
                              <span className="flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-sky-400 inline-block" />
                                Scent {eggPot.olfactoryReceptor}x
                              </span>
                              <span className="flex items-center gap-1">
                                <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
                                Metabolic {eggPot.metabolicEfficiency}x
                              </span>
                              <span className="text-slate-400">
                                · Adult {adultMetrics.heightM}m H / {adultMetrics.lengthM}m L
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* B. PREVIOUS SAME-SPECIES DNA SAVE VS. EGG DNA COMPARISON (ONLY WHEN SAME-SPECIES SAVE EXISTS) */}
                        {sameSpeciesSavedDinos.length > 0 && activeSavedDino && (
                          <div className="flex flex-col gap-1.5 pb-1 border-b border-white/10">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-black uppercase tracking-wider text-purple-300">
                                  Saved {activeSubspecies} DNA vs. Nest Egg DNA
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-orange-500/20 border border-orange-400/40 text-[9px] font-mono font-black text-orange-300">
                                  🔥 {consecExtractions} Extractions = {higherDnaChancePct}% Higher-DNA Chance
                                </span>
                              </div>

                              {/* Only same-species DNA saves are shown; automatically active with no "Egg Only" override */}
                              <div className="flex items-center gap-1">
                                {sameSpeciesSavedDinos.slice(0, 3).map((sd) => {
                                  const isPicked = activeSavedDino.id === sd.id;
                                  return (
                                    <button
                                      key={sd.id}
                                      type="button"
                                      onClick={() => {
                                        userChoseNewEggRef.current = false;
                                        setSelectedSavedDinoId(sd.id);
                                      }}
                                      className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold transition-colors ${
                                        isPicked
                                          ? 'bg-purple-500 text-slate-950 font-black'
                                          : 'bg-slate-900 text-slate-300 border border-white/10'
                                      }`}
                                    >
                                      🧬 {sd.subspecies} ({sd.tier})
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className="grid grid-cols-4 gap-1.5 text-[9.5px] font-mono">
                              {[
                                {
                                  label: 'Bone',
                                  saved: Number((activeSavedDino.boneDensity || 1.1).toFixed(2)),
                                  egg: eggPot.boneDensity,
                                },
                                {
                                  label: 'Muscle',
                                  saved: Number((activeSavedDino.muscleMass || 1.1).toFixed(2)),
                                  egg: eggPot.muscleMass,
                                },
                                {
                                  label: 'Scent',
                                  saved: Number((activeSavedDino.olfactoryReceptor || 1.1).toFixed(2)),
                                  egg: eggPot.olfactoryReceptor,
                                },
                                {
                                  label: 'Metabolic',
                                  saved: Number((activeSavedDino.metabolicEfficiency || 1.1).toFixed(2)),
                                  egg: eggPot.metabolicEfficiency,
                                },
                              ].map((stat) => {
                                const bestVal = Math.max(stat.saved, stat.egg);
                                const savedHigher = stat.saved >= stat.egg;
                                return (
                                  <div
                                    key={stat.label}
                                    className="px-2 py-1 rounded bg-slate-900/90 border border-white/10 flex flex-col"
                                  >
                                    <span className="text-[8.5px] text-slate-400 uppercase font-bold">
                                      {stat.label}
                                    </span>
                                    <div className="flex items-center justify-between gap-1 mt-0.5">
                                      <span
                                        className={
                                          savedHigher
                                            ? 'text-purple-300 font-black'
                                            : 'text-slate-400'
                                        }
                                        title="Saved DNA"
                                      >
                                        S:{stat.saved}x
                                      </span>
                                      <span
                                        className={
                                          !savedHigher
                                            ? 'text-emerald-300 font-black'
                                            : 'text-slate-400'
                                        }
                                        title="Egg DNA"
                                      >
                                        E:{stat.egg}x
                                      </span>
                                    </div>
                                    <span className="text-[8.5px] text-amber-300 font-bold mt-0.5">
                                      ↑ {bestVal}x ({higherDnaChancePct}%)
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                            <div className="text-[9.5px] text-slate-300 leading-tight">
                              Previous <span className="text-purple-300 font-bold">{activeSubspecies}</span> DNA save automatically active — your <span className="text-orange-300 font-bold">{consecExtractions} consecutive extraction{consecExtractions === 1 ? '' : 's'}</span> give you a <span className="text-emerald-300 font-black">{higherDnaChancePct}% chance per locus</span> to inherit the higher gene between your Saved DNA and this Nest Egg!
                            </div>
                          </div>
                        )}

                        {/* C. PROMINENT SPAWN BUTTON WITH SERVER HANDSHAKE LOCK */}
                        {(() => {
                          if (!isServerOnline) {
                            return (
                              <button
                                type="button"
                                disabled
                                className="w-full py-2.5 rounded-xl bg-rose-950/60 border border-rose-400/40 text-rose-200 font-black text-xs uppercase tracking-wider cursor-not-allowed flex items-center justify-center gap-2"
                              >
                                <span className="w-2 h-2 rounded-full bg-rose-400" />
                                <span>Server Offline — Waiting for Host</span>
                              </button>
                            );
                          }

                          if (avail.canSelect) {
                            return (
                              <button
                                type="button"
                                disabled={isSpawningPawn}
                                onClick={() => {
                                  if (activeSavedDino) {
                                    handleDeploySavedDino(activeSavedDino, activeSubspecies);
                                  } else {
                                    handleHatchOrJoinFresh();
                                  }
                                }}
                                className="w-full py-2.5 sm:py-3 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-400 to-emerald-400 hover:brightness-110 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-black text-xs sm:text-sm uppercase tracking-wider shadow-[0_0_24px_rgba(16,185,129,0.4)] transition-transform active:scale-98"
                              >
                                {isSpawningPawn
                                  ? 'SPAWNING — CONFIRMING SERVER HANDSHAKE...'
                                  : activeSavedDino
                                    ? `SPAWN ${activeSubspecies.toUpperCase()} (HYBRID SAVED + EGG DNA · ${higherDnaChancePct}% HIGHER GENE) →`
                                    : `SPAWN ${activeSubspecies.toUpperCase()} (${avail.availableEggs} NEST EGG READY) →`}
                              </button>
                            );
                          }

                          if (avail.waitingToLayEgg) {
                            return (
                              <div className="w-full p-2.5 rounded-xl bg-slate-950 border border-amber-300/60 flex flex-col gap-1">
                                <div className="flex items-center justify-between text-[11px] font-mono text-amber-200 font-black animate-pulse">
                                  <span>🪺 {activeSubspecies} Matriarch Returning to Nest — Waiting to lay egg...</span>
                                  <span>100%</span>
                                </div>
                                <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden border border-amber-400/40">
                                  <div
                                    className="h-full bg-gradient-to-r from-amber-400 via-emerald-400 to-amber-300 animate-pulse"
                                    style={{ width: '100%' }}
                                  />
                                </div>
                              </div>
                            );
                          }

                          if (avail.hasNest && avail.hasMatriarch) {
                            return (
                              <div className="w-full p-2.5 rounded-xl bg-slate-950 border border-amber-400/40 flex flex-col gap-1">
                                <div className="flex items-center justify-between text-[11px] font-mono text-amber-300 font-bold tabular-nums">
                                  <span>⏳ {activeSubspecies} Matriarch Gestating Next Egg...</span>
                                  <span>
                                    {etaMin}:{etaSec} ({avail.gestationProgress}%)
                                  </span>
                                </div>
                                <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden border border-amber-400/30">
                                  <div
                                    className="h-full bg-gradient-to-r from-amber-500 via-yellow-400 to-emerald-400 transition-all duration-300"
                                    style={{ width: `${avail.gestationProgress}%` }}
                                  />
                                </div>
                              </div>
                            );
                          }

                          return (
                            <button
                              type="button"
                              onClick={() => setIsCharacterGridOpen(true)}
                              className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-slate-200 font-black text-xs uppercase tracking-wider"
                            >
                              {avail.hasNest && !avail.hasMatriarch
                                ? `No Living ${activeSubspecies} Matriarch — Click to Select Another Character`
                                : `No Active ${activeSubspecies} Nest — Click to Select Another Character`}
                            </button>
                          );
                        })()}
                      </div>
                    </div>
                    )}
                  </div>
                );
              })()}
          </div>
        </div>
      )}

      {/* FULL 32-LOCUS DREAMCATCHER DNA INSPECTOR MODAL FOR SAVED CHARACTER */}
      {showFullDnaModal && inspectedSavedDino && (
        <DreamcatcherInspectorModal
          dino={
            {
              id: inspectedSavedDino.id,
              name: formatDisplayHandle(inspectedSavedDino.name),
              species: inspectedSavedDino.species,
              subspecies: inspectedSavedDino.subspecies,
              tier: inspectedSavedDino.tier,
              size: inspectedSavedDino.size || 1,
              age: 1000,
              maxAge: 20000,
              health: 100,
              maxHealth: 100,
              stamina: 100,
              maxStamina: 100,
              hunger: 100,
              thirst: 100,
              x: 40,
              y: 40,
              vx: 0,
              vy: 0,
              state: 'idle',
              gender: 'M',
              generation: inspectedSavedDino.extractionsCompleted || 1,
              kills: 0,
              offspring: 0,
              color: '#10b981',
              boneDensity: inspectedSavedDino.boneDensity || 1.1,
              olfactoryReceptor: inspectedSavedDino.olfactoryReceptor || 1.1,
              metabolicEfficiency: inspectedSavedDino.metabolicEfficiency || 1.1,
              ...(inspectedSavedDino.lociValues || {}),
            } as any
          }
          onClose={() => setShowFullDnaModal(false)}
        />
      )}

      <SponsorLeaderboardModal
        isOpen={showLeaderboardModal}
        onClose={() => setShowLeaderboardModal(false)}
        simId={simId}
        onSpectateDino={(dinoId) => {
          gameState.current.focusedId = dinoId;
          gameState.current.focusLocked = true;
        }}
      />

      {/* FULL-SCREEN QA & BUG REPORT MODAL */}
      {showReportModal && (
        <div
          className="fixed inset-0 z-[130] bg-slate-950/95 backdrop-blur-md text-slate-100 flex flex-col pointer-events-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-slate-900/90">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300">
                <ClipboardList size={18} />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-black tracking-tight text-white flex items-center gap-2">
                  <span>LIVE QA & BUG REPORT PANEL</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/10 text-slate-300">
                    {getEffectiveHandle()}
                  </span>
                </h2>
                <p className="text-[11px] text-slate-400">
                  Mark items with ✓ (Working) or ✗ (Needs Fix) — AI reviews all feedback & submitted bugs on every update.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const st = gameState.current;
                  const targetId =
                    dinoSnapshotRef.current?.id ||
                    controlledDinoIdRef.current ||
                    (st as any)?.localPossessedDinoId;
                  const liveDino = st?.dinos?.find((d) => d.id === targetId);
                  sysLogger.exportClientLogs({
                    exportedFrom: 'LIVE_QA_REPORT_PANEL',
                    handle: getEffectiveHandle(),
                    controlledDinoId: targetId || null,
                    dinoState: liveDino
                      ? {
                          id: liveDino.id,
                          name: liveDino.name,
                          subspecies: liveDino.subspecies,
                          tier: liveDino.tier,
                          x: liveDino.x,
                          y: liveDino.y,
                          vx: liveDino.vx,
                          vy: liveDino.vy,
                          heading: liveDino.heading,
                          health: liveDino.health,
                          stamina: liveDino.stamina,
                          state: liveDino.state,
                          isBackingUp: liveDino.isBackingUp,
                          isCrouchWalking: liveDino.isCrouchWalking,
                          ambushCharge: liveDino.ambushCharge,
                        }
                      : null,
                    joystickState: {
                      joyActive: joyActiveRef.current,
                      joyVector: joyVectorRef.current,
                      keysPressed: Array.from(keysPressedRef.current),
                    },
                  });
                  showToast('Downloaded Client Logs JSON (warnings, errors & telemetry)!');
                }}
                className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/60 text-cyan-200 font-black text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                title="Download Client Warnings, Errors, Controller Input & Telemetry Logs as JSON"
              >
                <Download size={14} />
                <span>Export Client Logs ({sysLogger.getWarningsAndErrors().length} Warn/Err)</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSubmitBugForm((prev) => !prev)}
                className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-rose-200 font-black text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors"
              >
                <Plus size={14} />
                <span>{showSubmitBugForm ? 'Hide Bug Form' : 'Submit a Bug'}</span>
              </button>
              <button
                type="button"
                onClick={refreshQaReports}
                className="p-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition-colors"
                title="Refresh QA List"
              >
                <RefreshCw size={14} className={qaLoading ? 'animate-spin' : ''} />
              </button>
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white font-black text-xs uppercase tracking-wider flex items-center gap-1"
              >
                <X size={14} />
                <span>Close</span>
              </button>
            </div>
          </div>

          {/* Collapsible Submit a New Bug Drawer */}
          {showSubmitBugForm && (
            <form
              onSubmit={handleSubmitNewBug}
              className="px-4 py-3 bg-slate-900/95 border-b border-rose-500/30 flex flex-col gap-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
                  <Bug size={14} />
                  <span>Report a New Bug or Issue</span>
                </span>
                <span className="text-[11px] text-slate-400">
                  Saved directly to server QA queue for the next update
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={newBugTitle}
                  onChange={(e) => setNewBugTitle(e.target.value)}
                  placeholder="Short bug title (e.g., Crouch button stuck after grapple)"
                  className="px-3 py-2 rounded-lg bg-slate-950 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-400"
                />
                <input
                  type="text"
                  value={newBugExpected}
                  onChange={(e) => setNewBugExpected(e.target.value)}
                  placeholder="What it should do (optional)"
                  className="px-3 py-2 rounded-lg bg-slate-950 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-400"
                />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newBugActual}
                    onChange={(e) => setNewBugActual(e.target.value)}
                    placeholder="What happened / details (optional)"
                    className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-rose-400"
                  />
                  <button
                    type="submit"
                    disabled={isSubmittingBug || !newBugTitle.trim()}
                    className="px-3.5 py-2 rounded-lg bg-rose-500 hover:bg-rose-400 disabled:opacity-40 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center gap-1 shrink-0"
                  >
                    <Send size={12} />
                    <span>Submit</span>
                  </button>
                </div>
              </div>
            </form>
          )}

          {/* Category Tabs */}
          {(() => {
            const bugItems = qaReports.filter(
              (r) => r.category === 'bug' || r.category === 'user_submitted'
            );
            const mechanicItems = qaReports.filter((r) => r.category === 'mechanic');
            const displayedItems = qaTab === 'bugs' ? bugItems : mechanicItems;
            const myHandleLower = getEffectiveHandle().toLowerCase();

            return (
              <>
                <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 bg-slate-900/60 border-b border-white/10">
                  <button
                    type="button"
                    onClick={() => setQaTab('bugs')}
                    className={`px-3.5 py-1.5 rounded-lg font-black text-xs uppercase tracking-wider flex items-center gap-2 transition-colors ${
                      qaTab === 'bugs'
                        ? 'bg-amber-500 text-slate-950 shadow'
                        : 'bg-white/5 hover:bg-white/10 text-slate-300'
                    }`}
                  >
                    <Bug size={13} />
                    <span>On Going Bugs ({bugItems.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQaTab('mechanics')}
                    className={`px-3.5 py-1.5 rounded-lg font-black text-xs uppercase tracking-wider flex items-center gap-2 transition-colors ${
                      qaTab === 'mechanics'
                        ? 'bg-emerald-500 text-slate-950 shadow'
                        : 'bg-white/5 hover:bg-white/10 text-slate-300'
                    }`}
                  >
                    <Sparkles size={13} />
                    <span>New Mechanics to Test ({mechanicItems.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQaTab('logs');
                      fetchServerDiagnostics().then((d) => {
                        if (d) setServerDiagnostics(d);
                      });
                    }}
                    className={`px-3.5 py-1.5 rounded-lg font-black text-xs uppercase tracking-wider flex items-center gap-2 transition-colors ${
                      qaTab === 'logs'
                        ? 'bg-cyan-400 text-slate-950 shadow'
                        : 'bg-white/5 hover:bg-white/10 text-cyan-300 border border-cyan-500/30'
                    }`}
                  >
                    <Activity size={13} />
                    <span>
                      Server & Error Logs ({(serverDiagnostics?.diagnosticsLog?.length || 0) + sysLogger.getLogs().length})
                    </span>
                  </button>
                </div>

                {qaTab === 'logs' ? (
                  <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3">
                    <div className="p-3 rounded-xl bg-slate-900/90 border border-cyan-500/30 flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="text-xs font-black uppercase tracking-wider text-cyan-300">
                          Authoritative Server & Client Telemetry
                        </div>
                        <div className="text-[11px] text-slate-300 font-mono">
                          Status: {serverDiagnostics?.serverOnline ? 'ONLINE' : 'OFFLINE'} | Sleeping:{' '}
                          {serverDiagnostics?.serverSleeping ? 'YES' : 'NO'} | Tick:{' '}
                          {serverDiagnostics?.serverTick ?? '—'} | Last Tick Age:{' '}
                          {serverDiagnostics?.timeSinceLastTickMs ?? '—'}ms | WS Clients:{' '}
                          {serverDiagnostics?.wsClientsCount ?? '—'} | Controllers:{' '}
                          {serverDiagnostics?.activeControllersCount ?? '—'} | Heap:{' '}
                          {serverDiagnostics?.memoryMB?.heapUsed ?? '—'}MB
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={refreshQaReports}
                          className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5"
                        >
                          <RefreshCw size={12} className={qaLoading ? 'animate-spin' : ''} />
                          <span>Refresh</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            sysLogger.exportClientLogs({
                              exportedFrom: 'REPORT_PANEL_LOGS_TAB',
                              handle: getEffectiveHandle(),
                            });
                            showToast('Downloaded Client Logs JSON!');
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 text-xs font-black uppercase tracking-wider flex items-center gap-1.5"
                        >
                          <Download size={12} />
                          <span>Export Client Logs JSON</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleCopyAllDiagnosticLogs}
                          className="px-3 py-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-black uppercase tracking-wider flex items-center gap-1.5"
                        >
                          {copiedServerLogs ? <Check size={12} /> : <Copy size={12} />}
                          <span>{copiedServerLogs ? 'Copied!' : 'Copy Full Logs'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-black uppercase tracking-wider text-rose-300">
                        Client Warnings &amp; Errors ({sysLogger.getWarningsAndErrors().length} captured)
                      </div>
                      {sysLogger.getWarningsAndErrors().length > 0 ? (
                        sysLogger
                          .getWarningsAndErrors()
                          .slice(-30)
                          .reverse()
                          .map((log, idx) => (
                            <div
                              key={`warn_err_${log.timestamp}_${idx}`}
                              className={`p-2.5 rounded-lg border font-mono text-[11px] space-y-1 ${
                                log.type === 'ERROR' || log.type === 'FATAL'
                                  ? 'bg-rose-950/45 border-rose-500/45 text-rose-200'
                                  : 'bg-amber-950/35 border-amber-500/40 text-amber-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold">[{log.type}]</span>
                                <span className="text-[10px] text-slate-400">{log.timestamp}</span>
                              </div>
                              <div className="whitespace-pre-wrap break-words">{log.message}</div>
                            </div>
                          ))
                      ) : (
                        <div className="p-3 rounded-lg bg-slate-900/60 border border-white/10 text-xs text-emerald-300">
                          ✓ No client warnings or errors recorded in this session.
                        </div>
                      )}
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                        Server Diagnostic Log ({serverDiagnostics?.diagnosticsLog?.length || 0} entries)
                      </div>
                      {Array.isArray(serverDiagnostics?.diagnosticsLog) &&
                      serverDiagnostics.diagnosticsLog.length > 0 ? (
                        serverDiagnostics.diagnosticsLog.map((entry: any) => (
                          <div
                            key={entry.id}
                            className={`p-2.5 rounded-lg border font-mono text-[11px] space-y-1 ${
                              entry.level === 'ERROR'
                                ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                                : entry.level === 'WARN'
                                  ? 'bg-amber-950/30 border-amber-500/35 text-amber-200'
                                  : 'bg-slate-900/80 border-white/10 text-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold">
                                [{entry.level}] [{entry.phase}]
                              </span>
                              <span className="text-[10px] text-slate-400">{entry.isoTime}</span>
                            </div>
                            <div className="whitespace-pre-wrap break-words">{entry.message}</div>
                            {entry.stack && (
                              <pre className="text-[10px] text-rose-300/80 overflow-x-auto pt-1">
                                {entry.stack}
                              </pre>
                            )}
                          </div>
                        ))
                      ) : (
                        <div className="p-3 rounded-lg bg-slate-900/60 border border-white/10 text-xs text-slate-400">
                          No server errors or stalls recorded.
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 pt-2">
                      <div className="text-xs font-black uppercase tracking-wider text-emerald-300">
                        Client System &amp; Transport Logs ({sysLogger.getLogs().length} entries)
                      </div>
                      {sysLogger.getLogs().slice(0, 60).map((log, idx) => (
                        <div
                          key={`${log.timestamp}_${idx}`}
                          className="p-2 rounded-lg bg-slate-900/75 border border-white/10 font-mono text-[11px] text-slate-200"
                        >
                          <span className="text-slate-400">[{log.timestamp}]</span>{' '}
                          <span className="font-bold text-cyan-300">[{log.type}]</span>{' '}
                          {log.message}
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  /* Scrollable QA Cards List */
                  <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-2.5">
                    {displayedItems.map((item) => {
                    const myEntry = (item.feedback || []).find(
                      (f) => f.handle.toLowerCase() === myHandleLower
                    );
                    const draftVal =
                      qaFeedbackDrafts[item.id] !== undefined
                        ? qaFeedbackDrafts[item.id]
                        : myEntry?.comment || '';

                    return (
                      <div
                        key={item.id}
                        className={`p-3 rounded-xl border transition-colors ${
                          myEntry?.vote === 'pass'
                            ? 'bg-emerald-950/25 border-emerald-500/40'
                            : myEntry?.vote === 'fail'
                              ? 'bg-rose-950/30 border-rose-500/45'
                              : 'bg-slate-900/75 border-white/10'
                        }`}
                      >
                        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
                          <div className="space-y-1 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-black text-xs sm:text-sm text-white">
                                {item.title}
                              </span>
                              <span
                                className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded uppercase ${
                                  item.status === 'verified'
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                                    : item.status === 'needs_work'
                                      ? 'bg-rose-500/20 text-rose-300 border border-rose-400/30'
                                      : 'bg-sky-500/15 text-sky-300 border border-sky-400/30'
                                }`}
                              >
                                {item.status === 'verified'
                                  ? `✓ Verified (${item.passCount})`
                                  : item.status === 'needs_work'
                                    ? `✗ Needs Fix (${item.failCount})`
                                    : 'Ready to Test'}
                              </span>
                            </div>

                            <p className="text-xs text-slate-200 leading-snug">
                              <span className="font-bold text-slate-400">Expected: </span>
                              {item.expectedBehavior}
                            </p>
                            <p className="text-[11px] text-emerald-300/90 leading-snug">
                              <span className="font-bold text-emerald-400/80">Attempted Fix: </span>
                              {item.attemptedFix}
                            </p>

                            {item.feedback && item.feedback.length > 0 && (
                              <div className="pt-1 flex flex-wrap gap-1.5">
                                {item.feedback.slice(0, 4).map((fb, idx) => (
                                  <span
                                    key={`${item.id}-fb-${idx}`}
                                    className={`text-[10px] px-2 py-0.5 rounded border ${
                                      fb.vote === 'pass'
                                        ? 'bg-emerald-500/10 border-emerald-400/30 text-emerald-200'
                                        : 'bg-rose-500/10 border-rose-400/30 text-rose-200'
                                    }`}
                                  >
                                    {fb.vote === 'pass' ? '✓' : '✗'} {fb.handle}
                                    {fb.comment ? `: "${fb.comment}"` : ''}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Interactive ✓ / ✗ Verification Controls + Optional Note */}
                          <div className="flex flex-col sm:items-end gap-1.5 shrink-0 sm:w-64">
                            <div className="flex items-center gap-1.5 w-full">
                              <button
                                type="button"
                                onClick={() => handleVoteQaItem(item.id, 'pass')}
                                className={`flex-1 py-1.5 px-2.5 rounded-lg font-black text-xs flex items-center justify-center gap-1 border transition-all ${
                                  myEntry?.vote === 'pass'
                                    ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow'
                                    : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-400/30'
                                }`}
                                title="Confirm Fixed / Working as Expected"
                              >
                                <CheckCircle2 size={14} />
                                <span>✓ Fixed ({item.passCount})</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleVoteQaItem(item.id, 'fail')}
                                className={`flex-1 py-1.5 px-2.5 rounded-lg font-black text-xs flex items-center justify-center gap-1 border transition-all ${
                                  myEntry?.vote === 'fail'
                                    ? 'bg-rose-500 text-slate-950 border-rose-300 shadow'
                                    : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border-rose-400/30'
                                }`}
                                title="Report Still Broken / Issue"
                              >
                                <XCircle size={14} />
                                <span>✗ Broken ({item.failCount})</span>
                              </button>
                            </div>
                            <input
                              type="text"
                              value={draftVal}
                              onChange={(e) =>
                                setQaFeedbackDrafts((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  handleVoteQaItem(item.id, myEntry?.vote || 'fail');
                                }
                              }}
                              placeholder="Optional feedback note..."
                              className="w-full px-2.5 py-1 rounded-lg bg-slate-950/90 border border-white/15 text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  </div>
                )}
              </>
            );
          })()}
        </div>
      )}

      {/* TOP-LEVEL CHARACTER-UNIQUE ANCIENT ONE SKILL TREE & SUB-SPECIES EVOLUTION PATHS MODAL */}
      {showAncientSkillTreeModal && dinoSnapshot && (() => {
        const allDinoSkills = getAncientSkillsForDino(dinoSnapshot);
        const unlockedSet = new Set(dinoSnapshot.unlockedAncientSkills || []);
        const completedObjSet = new Set(dinoSnapshot.completedSkillObjectives || []);
        const isAncientStage = dinoSnapshot.tier === 'ancient' || Boolean(dinoSnapshot.isAncientOne);
        const availablePts =
          dinoSnapshot.ancientSkillPoints ?? (isAncientStage && unlockedSet.size === 0 ? 2 : 0);
        const evolvedOpts = getEvolvedSubspeciesOptions(dinoSnapshot.subspecies || selectedSubspecies);
        const pathAOpt = evolvedOpts.find((o) => o.pathSlot === 'path_a') || evolvedOpts[0];
        const pathBOpt = evolvedOpts.find((o) => o.pathSlot === 'path_b') || evolvedOpts[1];
        const activeSpeciesLabel = dinoSnapshot.subspecies || dinoSnapshot.species || 'Dinosaur';

        const nestCount = allDinoSkills.filter((s) => s.category === 'nest').length;
        const roarCount = allDinoSkills.filter((s) => s.category === 'roar').length;
        const combatCount = allDinoSkills.filter((s) => s.category === 'combat').length;
        const evoCount = allDinoSkills.filter((s) => s.category === 'evolution').length;

        const filteredSkills = allDinoSkills.filter((sk) => {
          if (skillTreeBranchFilter === 'all' || skillTreeBranchFilter === 'recommended') return true;
          return sk.category === skillTreeBranchFilter;
        });

        const branches: Array<{
          key: 'nest' | 'roar' | 'combat' | 'evolution';
          title: string;
          subtitle: string;
          borderCol: string;
          badgeCol: string;
        }> = [
          {
            key: 'nest',
            title: `🪺 ${activeSpeciesLabel} Nest & Lineage (${nestCount} Skills)`,
            subtitle: `Species-specific brooding, sanctuary defense, provisioning & lineage Spirit synergy for ${activeSpeciesLabel}`,
            borderCol: 'border-amber-400/40',
            badgeCol: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
          },
          {
            key: 'roar',
            title: `🔊 ${activeSpeciesLabel} Vocal & Pack Calls (${roarCount} Skills)`,
            subtitle: `Paleobiologically authentic calls, intimidation displays, pack rallies & long-range resonance`,
            borderCol: 'border-sky-400/40',
            badgeCol: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
          },
          {
            key: 'combat',
            title: `⚔️ ${activeSpeciesLabel} Combat Mastery (${combatCount} Skills)`,
            subtitle: `Anatomically accurate strikes tailored to ${activeSpeciesLabel}'s true weaponry & hunting biomechanics`,
            borderCol: 'border-rose-400/40',
            badgeCol: 'bg-rose-500/20 text-rose-200 border-rose-400/40',
          },
          {
            key: 'evolution',
            title: `🧬 ${activeSpeciesLabel} Evolution Paths (${evoCount} Skills)`,
            subtitle: `Adaptive physiology, sensory specialization & Path A / Path B Sub-Species Capstones`,
            borderCol: 'border-purple-400/40',
            badgeCol: 'bg-purple-500/20 text-purple-200 border-purple-400/40',
          },
        ];

        return (
          <div
            className="fixed inset-0 z-[200] bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-hidden pointer-events-auto"
            onClick={() => setShowAncientSkillTreeModal(false)}
          >
            <div
              className="w-full max-w-[min(920px,calc(100vw-16px))] max-h-[calc(100dvh-20px)] bg-slate-950/95 border-2 border-amber-400/60 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-white"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Header (Fixed at Top) */}
              <div className="shrink-0 px-3 py-2.5 sm:px-4 sm:py-3 bg-gradient-to-r from-purple-950 via-slate-900 to-amber-950 border-b border-amber-400/40 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-col min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs sm:text-sm md:text-base font-black uppercase tracking-wider text-amber-300">
                      🌳 {activeSpeciesLabel} Ancient Skill Tree ({allDinoSkills.length} Unique Skills)
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-purple-500/30 border border-purple-300/50 text-[9.5px] font-mono font-bold text-purple-100">
                      {activeSpeciesLabel} · {(dinoSnapshot.tier || 'hatchling').toUpperCase()}
                    </span>
                  </div>
                  <p className="text-[9.5px] text-slate-300 mt-0.5 leading-snug">
                    Bespoke paleobiological skills across 4 branches (Tier 1 → Tier 2 → Tier 3). Every unlocked skill activates a live{' '}
                    <strong className="text-amber-300">Nest Objective</strong> (+8% Nest EXP, +2 DNA Shards, +15 Group Spirit & +1 Skill Pt).
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="px-2.5 py-1 rounded-xl bg-amber-500/20 border border-amber-400/60 flex items-center gap-1.5">
                    <span className="text-xs font-mono font-black text-amber-300">
                      ✨ {availablePts} Skill Pt{availablePts === 1 ? '' : 's'}
                    </span>
                    <span className="text-[10px] font-mono text-amber-200/80">
                      ({unlockedSet.size}/{allDinoSkills.length})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAncientSkillTreeModal(false)}
                    className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 cursor-pointer"
                    title="Close Skill Tree"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              {/* Filter Tabs (Fixed below Header) */}
              <div className="shrink-0 px-3 py-1.5 sm:px-4 sm:py-2 bg-slate-900/95 border-b border-white/10 flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: `🌐 All ${allDinoSkills.length} ${activeSpeciesLabel} Skills` },
                    { id: 'nest', label: `🪺 Nest (${nestCount})` },
                    { id: 'roar', label: `🔊 Roars (${roarCount})` },
                    { id: 'combat', label: `⚔️ Combat (${combatCount})` },
                    { id: 'evolution', label: `🧬 Evolution Paths (${evoCount})` },
                  ] as const
                ).map((tab) => {
                  const isActive =
                    skillTreeBranchFilter === tab.id ||
                    (tab.id === 'all' && skillTreeBranchFilter === 'recommended');
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSkillTreeBranchFilter(tab.id)}
                      className={`px-2 py-1 rounded-lg text-[9px] sm:text-[9.5px] font-mono font-bold transition-all cursor-pointer ${
                        isActive
                          ? 'bg-amber-500 text-slate-950 font-black shadow'
                          : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700/80'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
                {!isAncientStage && (
                  <span className="ml-auto text-[8.5px] font-mono text-amber-300">
                    💡 Reach 100% Elder to ascend into an Ancient One (+2 Starter Skill Points)
                  </span>
                )}
              </div>

              {/* Scrollable Body: Evolution Path Banner + Skill Branches & Cards */}
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-2.5 sm:p-4 flex flex-col gap-3">
                {/* Sub-Species Evolution Path A vs Path B Banner */}
                {(pathAOpt || pathBOpt) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {pathAOpt && (
                      <div
                        className={`p-2 rounded-xl border flex flex-col gap-1 ${
                          dinoSnapshot.evolvedSubspeciesId === pathAOpt.id || dinoSnapshot.ancientEvolutionPath === 'path_a'
                            ? 'bg-amber-950/45 border-amber-400/80'
                            : 'bg-slate-900/75 border-purple-400/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-mono font-black uppercase text-amber-300">
                            👑 Path A: {pathAOpt.name}
                          </span>
                          <span className="text-[8.5px] font-mono text-purple-200 shrink-0">{pathAOpt.title}</span>
                        </div>
                        <p className="text-[8.5px] text-slate-300 leading-tight">{pathAOpt.description}</p>
                        <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5">
                          <span className="text-[8px] font-mono text-emerald-300">
                            HP +{Math.round((pathAOpt.statModifiers.maxHealthMult - 1) * 100)}% · Force +{Math.round((pathAOpt.statModifiers.biteForceMult - 1) * 100)}% · Bone +{Math.round((pathAOpt.statModifiers.boneDensityMult - 1) * 100)}%
                          </span>
                          {dinoSnapshot.evolvedSubspeciesId === pathAOpt.id ? (
                            <span className="text-[8px] font-mono font-black text-amber-300">
                              ✓ Active ({Math.round(dinoSnapshot.spiritEvolutionProgress ?? 100)}%)
                            </span>
                          ) : (
                            <span className="text-[8px] font-mono text-amber-200/80">
                              Tier 3 Path A Capstone or 100 Spirit
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                    {pathBOpt && (
                      <div
                        className={`p-2 rounded-xl border flex flex-col gap-1 ${
                          dinoSnapshot.evolvedSubspeciesId === pathBOpt.id || dinoSnapshot.ancientEvolutionPath === 'path_b'
                            ? 'bg-fuchsia-950/45 border-fuchsia-400/80'
                            : 'bg-slate-900/75 border-purple-400/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-mono font-black uppercase text-fuchsia-300">
                            ⚡ Path B: {pathBOpt.name}
                          </span>
                          <span className="text-[8.5px] font-mono text-purple-200 shrink-0">{pathBOpt.title}</span>
                        </div>
                        <p className="text-[8.5px] text-slate-300 leading-tight">{pathBOpt.description}</p>
                        <div className="flex flex-wrap items-center justify-between gap-1 pt-0.5">
                          <span className="text-[8px] font-mono text-emerald-300">
                            Stam +{Math.round((pathBOpt.statModifiers.maxStaminaMult - 1) * 100)}% · Speed +{Math.round((pathBOpt.statModifiers.speedMult - 1) * 100)}% · Force +{Math.round((pathBOpt.statModifiers.biteForceMult - 1) * 100)}%
                          </span>
                          {dinoSnapshot.evolvedSubspeciesId === pathBOpt.id ? (
                            <span className="text-[8px] font-mono font-black text-fuchsia-300">
                              ✓ Active ({Math.round(dinoSnapshot.spiritEvolutionProgress ?? 100)}%)
                            </span>
                          ) : (
                            <span className="text-[8px] font-mono text-fuchsia-200/80">
                              Tier 3 Path B Capstone or 100 Spirit
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {branches
                  .filter(
                    (b) =>
                      skillTreeBranchFilter === 'all' ||
                      skillTreeBranchFilter === 'recommended' ||
                      skillTreeBranchFilter === b.key
                  )
                  .map((branch) => {
                    const branchSkills = filteredSkills
                      .filter((s) => s.category === branch.key)
                      .sort((a, b) => a.tier - b.tier);
                    if (branchSkills.length === 0) return null;

                    return (
                      <div
                        key={branch.key}
                        className={`rounded-xl border ${branch.borderCol} bg-slate-900/55 p-2.5 sm:p-3 flex flex-col gap-2.5`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-1 border-b border-white/10 pb-1.5">
                          <div>
                            <h4 className="text-xs font-black uppercase tracking-wider text-white">
                              {branch.title}
                            </h4>
                            <p className="text-[9px] text-slate-400">{branch.subtitle}</p>
                          </div>
                          <span className={`px-2 py-0.5 rounded border text-[9px] font-mono font-bold ${branch.badgeCol}`}>
                            {branchSkills.filter((s) => unlockedSet.has(s.id)).length}/{branchSkills.length} Unlocked
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                          {branchSkills.map((sk) => {
                            const isUnlocked = unlockedSet.has(sk.id);
                            const prereqNames =
                              sk.prerequisiteIds && sk.prerequisiteIds.length > 0
                                ? sk.prerequisiteIds
                                    .map((pid) => allDinoSkills.find((p) => p.id === pid)?.name || pid)
                                    .join(' or ')
                                : '';
                            const prereqMet = sk.prereqMet;
                            const canUnlock = sk.canUnlockNow;
                            const objProgress = Number(dinoSnapshot.skillObjectiveProgress?.[sk.id] || 0);
                            const objDone =
                              completedObjSet.has(sk.id) || objProgress >= sk.nestObjective.goal;

                            return (
                              <div
                                key={sk.id}
                                className={`rounded-xl border p-2.5 flex flex-col justify-between gap-2 transition-all ${
                                  isUnlocked
                                    ? 'bg-gradient-to-br from-amber-950/60 via-purple-950/50 to-slate-900 border-amber-400/80 shadow-md'
                                    : canUnlock
                                      ? 'bg-slate-950/85 border-purple-400/60 hover:border-amber-300/80'
                                      : 'bg-slate-950/75 border-white/15'
                                }`}
                              >
                                <div className="flex flex-col gap-1">
                                  <div className="flex items-start justify-between gap-1">
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-base leading-none">{sk.icon}</span>
                                      <div>
                                        <div className="text-[10.5px] font-black text-white leading-tight">
                                          {sk.name}
                                        </div>
                                        <div className="text-[8.5px] font-mono text-amber-300/90">
                                          Tier {sk.tier} · {sk.summary}
                                        </div>
                                      </div>
                                    </div>
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[8px] font-mono font-black shrink-0 ${
                                        isUnlocked
                                          ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'
                                          : sk.evolutionPath === 'path_a'
                                            ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                                            : sk.evolutionPath === 'path_b'
                                              ? 'bg-fuchsia-500/20 text-fuchsia-200 border border-fuchsia-400/40'
                                              : 'bg-slate-800 text-slate-300'
                                      }`}
                                    >
                                      {isUnlocked
                                        ? '✓ ACTIVE'
                                        : sk.evolutionPath === 'path_a'
                                          ? 'PATH A'
                                          : sk.evolutionPath === 'path_b'
                                            ? 'PATH B'
                                            : `${sk.pointCost} PT`}
                                    </span>
                                  </div>

                                  <p className="text-[9px] text-slate-300 leading-snug">{sk.mechanicEffect}</p>

                                  {prereqNames && (
                                    <div
                                      className={`text-[8px] font-mono ${
                                        prereqMet ? 'text-emerald-300' : 'text-amber-300/90'
                                      }`}
                                    >
                                      {prereqMet ? '✓' : '🔒'} Requires: {prereqNames}
                                    </div>
                                  )}

                                  {/* Linked Dynamic Nest Objective Box */}
                                  <div className="mt-1 p-1.5 rounded-lg bg-black/50 border border-amber-400/30 flex flex-col gap-0.5">
                                    <div className="flex items-center justify-between text-[8px] font-mono">
                                      <span className="font-black text-amber-300">
                                        🪺 Nest Obj: {sk.nestObjective.shortHudLabel}
                                      </span>
                                      <span className="font-bold text-white">
                                        {Math.min(sk.nestObjective.goal, objProgress)}/{sk.nestObjective.goal}{' '}
                                        {sk.nestObjective.unit}
                                      </span>
                                    </div>
                                    <p className="text-[8px] text-slate-300 leading-tight">
                                      {sk.nestObjective.label} ({sk.nestObjective.rewardText})
                                    </p>
                                    {isUnlocked && (
                                      <div className="w-full h-1 rounded-full bg-slate-800 overflow-hidden mt-0.5">
                                        <div
                                          className={`h-full ${
                                            objDone ? 'bg-emerald-400' : 'bg-amber-400'
                                          } transition-all duration-300`}
                                          style={{
                                            width: `${Math.min(
                                              100,
                                              Math.round((objProgress / Math.max(1, sk.nestObjective.goal)) * 100)
                                            )}%`,
                                          }}
                                        />
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {isUnlocked ? (
                                  <div className="w-full py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-center text-[9px] font-mono font-black text-emerald-300">
                                    {objDone
                                      ? '🏆 Skill Active & Nest Objective Completed!'
                                      : '✓ Skill Unlocked — Nest Objective Active on HUD'}
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!canUnlock}
                                    onClick={() => handleUnlockAncientSkill(sk.id)}
                                    className={`w-full py-1.5 rounded-lg font-mono font-black uppercase tracking-wider text-[9px] transition-all ${
                                      canUnlock
                                        ? 'bg-gradient-to-r from-amber-500 to-fuchsia-600 hover:from-amber-400 hover:to-fuchsia-500 text-white shadow cursor-pointer'
                                        : 'bg-slate-900 text-slate-500 border border-white/5 cursor-not-allowed'
                                    }`}
                                  >
                                    {!isAncientStage
                                      ? 'Requires Ancient One Stage'
                                      : !prereqMet
                                        ? `Requires ${prereqNames || 'Tier ' + (sk.tier - 1)}`
                                        : !sk.canAfford
                                          ? `Need ${sk.pointCost} Pt or ${sk.spiritCost} Spirit`
                                          : availablePts >= sk.pointCost
                                            ? `🔓 Unlock ${sk.name} (${sk.pointCost} Pt)`
                                            : `🔓 Unlock ${sk.name} (${sk.spiritCost} Spirit)`}
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          </div>
        );
      })()}
      <GameSettingsModal
        isOpen={showEngineSettings}
        onClose={() => setShowEngineSettings(false)}
      />
    </div>
  );
});

