import {
  GameState,
  triggerExplosiveDigestionGrowth,
  spawnSponsorGiftFoodForWeakestPack,
  spawnWildAnimalGroup,
  getWildAnimalProfile,
} from './ecosystem';
import { applyActionToSimulation, sendViewerAction, ViewerAction } from './viewerSync';
import { GRID_SIZE, generateId } from '../constants';
import { Dino } from '../types';
import {
  recordSponsorDailyStreakSync,
  hatchOrSpawnSponsorDino,
  extractSponsorDinoAtNest,
} from './sponsorSystem';

export interface TikTokLiveEvent {
  id: string;
  type:
    | 'gift'
    | 'follow'
    | 'like'
    | 'chat'
    | 'share'
    | 'member'
    | 'subscribe'
    | 'emote'
    | 'envelope'
    | 'question'
    | 'pk_battle'
    | 'status'
    | 'sponsor_action';
  username: string;
  nickname: string;
  avatarUrl?: string;
  giftName?: string;
  giftId?: number;
  diamondCount?: number;
  repeatCount?: number;
  likeCount?: number;
  totalLikes?: number;
  comment?: string;
  emoteName?: string;
  questionText?: string;
  battleDetails?: any;
  status?: TikTokConnectionStatus;
  sponsorAction?: ViewerAction;
  timestamp: number;
}

export interface TikTokConnectionStatus {
  connected: boolean;
  username: string;
  roomId?: string;
  viewerCount: number;
  connectionMode: 'direct' | 'webhook' | 'disconnected';
  error?: string;
}

export interface SupporterEntry {
  username: string;
  nickname: string;
  avatarUrl?: string;
  coins: number;
  likes: number;
  eggsSponsored: number;
  commandsUsed: number;
  streakDays: number;
  streakMultiplier: number;
  lastActive: number;
}

export interface TikTokAlertItem {
  id: string;
  category: 'gift' | 'follow' | 'milestone' | 'command' | 'streak';
  username: string;
  nickname: string;
  avatarUrl?: string;
  title: string;
  subtitle: string;
  coins?: number;
  streakDays?: number;
  accentColor: 'cyan' | 'crimson' | 'emerald' | 'amber';
  timestamp: number;
}

export interface TikTokBroadcastState {
  status: TikTokConnectionStatus;
  likeGoalCurrent: number;
  likeGoalTarget: number;
  likeMilestonesCompleted: number;
  eggGoalCurrent: number;
  eggGoalTarget: number;
  supporters: Record<string, SupporterEntry>;
  alerts: TikTokAlertItem[];
}

export const INITIAL_TIKTOK_BROADCAST_STATE: TikTokBroadcastState = {
  status: {
    connected: false,
    username: '',
    viewerCount: 0,
    connectionMode: 'disconnected',
  },
  likeGoalCurrent: 0,
  likeGoalTarget: 1000,
  likeMilestonesCompleted: 0,
  eggGoalCurrent: 0,
  eggGoalTarget: 10,
  supporters: {},
  alerts: [],
};

// Track processed event IDs for idempotency across SSE reconnects
const processedEventIds = new Set<string>();
// Per-viewer chat command cooldown map (username -> timestamp)
const chatCommandCooldowns = new Map<string, number>();
const CHAT_COOLDOWN_MS = 4000;

function pushFloatingText(
  state: GameState,
  dino: Dino,
  text: string,
  color = '#34d399'
) {
  if (!state.combatTexts) state.combatTexts = [];
  state.combatTexts.push({
    id: generateId(),
    targetDinoId: dino.id,
    x: dino.x,
    y: dino.y,
    text,
    color,
    timer: 55,
    maxTimer: 55,
    vy: 0.65,
    offsetY: 0,
  });
}

function findViewerDinoOrFallback(state: GameState, handle: string): Dino | undefined {
  const clean = handle.toLowerCase().replace(/^@+/, '');
  // 1. Check if viewer owns a living dinosaur bearing their handle or supporter tag
  const owned = state.dinos.find(
    (d) =>
      d.health > 0 &&
      ((d.supporter && d.supporter.toLowerCase().replace(/^@+/, '') === clean) ||
        (d.name && d.name.toLowerCase().replace(/^@+/, '').includes(clean)))
  );
  if (owned) return owned;

  // 2. Fallback to currently focused dinosaur
  if (state.focusedId) {
    const focused = state.dinos.find((d) => d.id === state.focusedId && d.health > 0);
    if (focused) return focused;
  }

  // 3. Fallback to any living matriarch or first living dinosaur
  return (
    state.dinos.find((d) => d.isMatriarch && d.health > 0) ||
    state.dinos.find((d) => d.health > 0)
  );
}

function enqueueEggSupporter(state: GameState, handle: string): boolean {
  if (!state.tiktokSupporterQueue) {
    state.tiktokSupporterQueue = [];
  }
  const formatted = handle.startsWith('@') ? handle : `@${handle}`;
  if (!state.tiktokSupporterQueue.includes(formatted)) {
    state.tiktokSupporterQueue.push(formatted);
  }

  // Also bind immediately to any unhatched wild egg on the map
  const wildEgg = state.eggs.find(
    (e) => !e.supporter || e.supporter === 'Wild' || e.supporter === ''
  );
  if (wildEgg) {
    wildEgg.supporter = formatted;
    return true;
  }
  return false;
}

export function processIncomingTikTokEvent(
  event: TikTokLiveEvent,
  gameState: GameState,
  prevBroadcast: TikTokBroadcastState,
  callbacks: {
    addLog: (text: string, type?: any, meta?: any) => void;
    playSound?: (sound: string, x?: number, y?: number) => void;
    onFocusDino?: (dinoId: string, x: number, y: number) => void;
    simId?: string;
  }
): TikTokBroadcastState {
  if (!event || !event.id) return prevBroadcast;

  // Idempotent guard: never apply the same event twice
  if (processedEventIds.has(event.id)) {
    return prevBroadcast;
  }
  processedEventIds.add(event.id);
  if (processedEventIds.size > 600) {
    const first = processedEventIds.values().next().value;
    if (first) processedEventIds.delete(first);
  }

  // Status update event
  if (event.type === 'status' && event.status) {
    return {
      ...prevBroadcast,
      status: { ...event.status },
    };
  }

  // Live Sponsor Controller action relayed over SSE
  if (event.type === 'sponsor_action' && event.sponsorAction) {
    applyActionToSimulation(event.sponsorAction, gameState, callbacks);
    return prevBroadcast;
  }

  const handle = event.username?.startsWith('@')
    ? event.username
    : `@${event.username || 'viewer'}`;
  const nickname = event.nickname || handle.replace(/^@/, '');

  // Record & calculate Daily Login Streak for repeat sponsors!
  const { profile: sponsorProfile, streakIncreased } = recordSponsorDailyStreakSync(
    handle,
    nickname,
    event.avatarUrl
  );

  const nextSupporters = { ...prevBroadcast.supporters };
  const existingSupporter: SupporterEntry = nextSupporters[handle] || {
    username: handle,
    nickname,
    avatarUrl: event.avatarUrl,
    coins: 0,
    likes: 0,
    eggsSponsored: 0,
    commandsUsed: 0,
    streakDays: sponsorProfile.currentStreak || 1,
    streakMultiplier: sponsorProfile.streakGrowthMultiplier || 1.05,
    lastActive: Date.now(),
  };
  existingSupporter.nickname = nickname;
  if (event.avatarUrl) existingSupporter.avatarUrl = event.avatarUrl;
  existingSupporter.streakDays = sponsorProfile.currentStreak || 1;
  existingSupporter.streakMultiplier = sponsorProfile.streakGrowthMultiplier || 1.05;
  existingSupporter.lastActive = Date.now();

  let likeGoalCurrent = prevBroadcast.likeGoalCurrent;
  let likeGoalTarget = prevBroadcast.likeGoalTarget;
  let likeMilestonesCompleted = prevBroadcast.likeMilestonesCompleted;
  let eggGoalCurrent = prevBroadcast.eggGoalCurrent;
  let eggGoalTarget = prevBroadcast.eggGoalTarget;
  const nextAlerts = [...prevBroadcast.alerts];

  const pushAlert = (alert: Omit<TikTokAlertItem, 'id' | 'timestamp'>) => {
    nextAlerts.unshift({
      ...alert,
      streakDays: existingSupporter.streakDays,
      id: generateId(),
      timestamp: Date.now(),
    });
    if (nextAlerts.length > 6) {
      nextAlerts.pop();
    }
  };

  const targetDino = findViewerDinoOrFallback(gameState, handle);
  if (targetDino) {
    targetDino.sponsorStreak = existingSupporter.streakDays;
  }

  if (streakIncreased && existingSupporter.streakDays > 1) {
    pushAlert({
      category: 'streak',
      username: handle,
      nickname,
      avatarUrl: event.avatarUrl,
      title: `🔥 ${existingSupporter.streakDays}-Day Sponsor Streak!`,
      subtitle: `${existingSupporter.streakMultiplier}x Explosive Digestion Growth Bonus Active!`,
      accentColor: 'amber',
    });
  }

  // =========================================================================
  // 1. TIKTOK GIFT INTERVENTIONS (Tiered by Total Coin Value)
  // =========================================================================
  if (event.type === 'gift') {
    const coins = Math.max(1, (event.diamondCount || 1) * (event.repeatCount || 1));
    const giftName = event.giftName || 'Gift';
    existingSupporter.coins += coins;

    // Always add gifter to egg sponsorship queue
    enqueueEggSupporter(gameState, handle);
    existingSupporter.eggsSponsored += 1;
    eggGoalCurrent += 1;
    if (eggGoalCurrent >= eggGoalTarget) {
      eggGoalTarget += 10;
    }

    // Sponsors sending TikTok gifts feed the weakest group (food quality scaled by gift coins) and boost their group member cap!
    const weakestPackDrop = spawnSponsorGiftFoodForWeakestPack(
      gameState,
      coins,
      handle,
      giftName,
      callbacks
    );

    // If the gifter's target dinosaur is a carnivore (and wasn't already the weakest pack), also drop a small group (2-4) of live farm animals near them!
    if (
      targetDino &&
      (targetDino.species === 'carnivore' || targetDino.subspecies === 'Spinosaurus') &&
      (!weakestPackDrop || weakestPackDrop.packId !== targetDino.packId)
    ) {
      const animalType: 'chicken' | 'duck' | 'pig' | 'sheep' | 'cow' =
        coins >= 500
          ? 'cow'
          : coins >= 100
            ? 'sheep'
            : coins >= 10
              ? 'pig'
              : Math.random() < 0.5
                ? 'chicken'
                : 'duck';
      const groupCount = coins >= 100 ? 4 : coins >= 10 ? 3 : 2;
      spawnWildAnimalGroup(gameState, targetDino.x + 2.5, targetDino.y + 2.0, animalType, groupCount);
    }

    if (coins >= 500) {
      // TIER 4 (500+ Coins: Galaxy, Lion, Universe) -> Extinction Meteor Storm + Apex Patron Egg!
      gameState.weather = 'STORM';
      gameState.weatherTimer = 1800;
      for (let i = 0; i < 3; i++) {
        const mx = Math.random() * (GRID_SIZE - 8) + 4;
        const my = Math.random() * (GRID_SIZE - 8) + 4;
        gameState.hazards.push({
          id: generateId(),
          type: 'meteor_target',
          x: mx,
          y: my,
          timer: Math.floor(Math.random() * 160) + 90,
          radius: 9,
        });
      }

      // Also spawn an Apex Patron Egg for the gifter in a safe spot near camera/nest
      const spawnX = targetDino ? targetDino.x + 1.2 : gameState.cameraX;
      const spawnY = targetDino ? targetDino.y + 1.2 : gameState.cameraY;
      gameState.eggs.push({
        id: generateId(),
        x: Math.max(4, Math.min(GRID_SIZE - 4, spawnX)),
        y: Math.max(4, Math.min(GRID_SIZE - 4, spawnY)),
        timer: 180,
        species: 'carnivore',
        subspecies: 'Trex',
        supporter: handle,
        packId: targetDino?.packId || 'pack_apex',
        packHue: targetDino?.packHue ?? Math.floor(Math.random() * 360),
        packPattern: targetDino?.packPattern || 'striped',
      });

      if (targetDino) {
        triggerExplosiveDigestionGrowth(targetDino, gameState, callbacks, 120, 3.2);
      }

      callbacks.addLog(
        `🌌 TIKTOK APEX GIFT: ${handle} (🔥${existingSupporter.streakDays}d Streak) sent ${giftName} (${coins} coins)! Meteor Storm & Apex T-Rex Egg spawned!`,
        'alert',
        { type: 'meteor', x: spawnX, y: spawnY, major: true }
      );
      callbacks.playSound?.('roar', spawnX, spawnY);

      pushAlert({
        category: 'gift',
        username: handle,
        nickname,
        avatarUrl: event.avatarUrl,
        title: `${giftName} (${coins} Coins)`,
        subtitle: weakestPackDrop
          ? `Royal Feast (${weakestPackDrop.caloriesPerItem} cal) → ${weakestPackDrop.subspecies} Cap ${weakestPackDrop.newTotalCap}!`
          : `Meteor Storm + Apex T-Rex Egg (🔥${existingSupporter.streakDays}d Streak)!`,
        coins,
        accentColor: 'crimson',
      });
    } else if (coins >= 100) {
      // TIER 3 (100–499 Coins: Hand Hearts, Rosa, Bear) -> Monsoon Flood + Hyper-Evolution DNA Surge!
      gameState.weather = 'RAIN';
      gameState.weatherTimer = 1800;
      gameState.dinos.forEach((d) => {
        if (d.health > 0) {
          d.maxSprintSpeed = Math.min(1.6, (d.maxSprintSpeed || 1) * 1.15);
          d.boneDensity = Math.min(1.6, (d.boneDensity || 1) * 1.12);
          d.cellularRegeneration = Math.min(1.8, (d.cellularRegeneration || 1) * 1.18);
          d.health = Math.min(d.maxHealth, d.health + d.maxHealth * 0.35);
          pushFloatingText(gameState, d, `+DNA SURGE 🧬 ${handle}`, '#38bdf8');
        }
      });
      if (targetDino) {
        triggerExplosiveDigestionGrowth(targetDino, gameState, callbacks, 90, 2.8);
      }

      callbacks.addLog(
        `🧬 TIKTOK GIFT SURGE: ${handle} sent ${giftName} (${coins} coins)! Monsoon Flood & Hyper-Evolution DNA Surge triggered!`,
        'success'
      );
      callbacks.playSound?.('roar', gameState.cameraX, gameState.cameraY);

      pushAlert({
        category: 'gift',
        username: handle,
        nickname,
        avatarUrl: event.avatarUrl,
        title: `${giftName} (${coins} Coins)`,
        subtitle: 'Hyper-Evolution DNA Surge + Explosive Growth!',
        coins,
        accentColor: 'cyan',
      });
    } else if (coins >= 10) {
      // TIER 2 (10–99 Coins: Doughnut, Finger Heart) -> High-Quality Pack Feast & Explosive Growth!
      if (targetDino) {
        const packMembers = gameState.dinos.filter(
          (d) => d.packId === targetDino.packId && d.health > 0
        );
        for (const m of packMembers) {
          m.hunger = 100;
          m.thirst = 100;
          m.health = m.maxHealth;
          m.stamina = m.maxStamina || 100;
          m.sponsorStreak = existingSupporter.streakDays;
          triggerExplosiveDigestionGrowth(m, gameState, callbacks, 75, 2.5);
          pushFloatingText(gameState, m, `PACK FEAST 🍩 ${handle}`, '#fbbf24');
        }
      }
      applyActionToSimulation(
        {
          type: 'stockFish',
          viewerName: handle.replace(/^@/, ''),
          createdAt: Date.now(),
        },
        gameState,
        callbacks
      );

      callbacks.addLog(
        `🍩 TIKTOK GIFT FEAST: ${handle} sent ${giftName} (${coins} coins)! Full Pack Feast & Explosive Digestion Growth!`,
        'success'
      );

      pushAlert({
        category: 'gift',
        username: handle,
        nickname,
        avatarUrl: event.avatarUrl,
        title: `${giftName} (${coins} Coins)`,
        subtitle: weakestPackDrop
          ? `Fed Weakest (${weakestPackDrop.subspecies}): ${weakestPackDrop.qualityTierLabel} | Cap → ${weakestPackDrop.newTotalCap}!`
          : 'Pack Feast + Explosive Digestion Growth!',
        coins,
        accentColor: 'amber',
      });
    } else {
      // TIER 1 (1–9 Coins: Rose, TikTok, Heart) -> Spawn Sponsored Egg & Heal/Feed Target Dino
      applyActionToSimulation(
        {
          type: 'sponsorEgg',
          viewerName: handle.replace(/^@/, ''),
          targetDinoId: targetDino?.id,
          details: { supporterName: handle },
          createdAt: Date.now(),
        },
        gameState,
        callbacks
      );

      if (targetDino) {
        targetDino.health = Math.min(targetDino.maxHealth, targetDino.health + 45);
        targetDino.hunger = Math.min(100, (targetDino.hunger || 50) + 40);
        triggerExplosiveDigestionGrowth(targetDino, gameState, callbacks, 42, 2.0);
        pushFloatingText(gameState, targetDino, `+45 HP 🌹 ${handle}`, '#34d399');
      }

      pushAlert({
        category: 'gift',
        username: handle,
        nickname,
        avatarUrl: event.avatarUrl,
        title: `${giftName} (${coins} Coin${coins > 1 ? 's' : ''})`,
        subtitle: `Sponsored Egg + Fed ${targetDino?.name || 'Dino'} (🔥${existingSupporter.streakDays}d Streak)!`,
        coins,
        accentColor: 'emerald',
      });
    }
  }

  // =========================================================================
  // 2. NEW FOLLOWER OR STREAM SHARE -> AUTO EGG SPONSORSHIP
  // =========================================================================
  else if (event.type === 'follow' || event.type === 'share') {
    const boundImmediately = enqueueEggSupporter(gameState, handle);
    existingSupporter.eggsSponsored += 1;
    eggGoalCurrent += 1;
    if (eggGoalCurrent >= eggGoalTarget) {
      eggGoalTarget += 10;
    }

    const actionVerb = event.type === 'share' ? 'shared the stream' : 'followed the stream';
    callbacks.addLog(
      `🥚 TIKTOK ${event.type.toUpperCase()}: ${handle} (🔥${existingSupporter.streakDays}d Streak) ${actionVerb} and is sponsoring the next dinosaur hatchling!`,
      'success'
    );

    pushAlert({
      category: 'follow',
      username: handle,
      nickname,
      avatarUrl: event.avatarUrl,
      title: event.type === 'share' ? 'Shared the LIVE!' : 'New Follower!',
      subtitle: boundImmediately
        ? `Bound ${handle} to an incubating egg!`
        : `Queued ${handle} to sponsor the next dinosaur egg!`,
      accentColor: 'cyan',
    });
  }

  // =========================================================================
  // 3. STREAM LIKES -> COMMUNITY BLESSING METER
  // =========================================================================
  else if (event.type === 'like') {
    const count = Math.max(1, event.likeCount || 15);
    existingSupporter.likes += count;
    likeGoalCurrent += count;

    // Check if community like milestone was reached
    if (likeGoalCurrent >= likeGoalTarget) {
      likeGoalCurrent = likeGoalCurrent % likeGoalTarget;
      likeMilestonesCompleted += 1;

      // Trigger Community Blessing: Healing Rain + +40 HP to all dinosaurs + Fish Restock
      gameState.weather = 'RAIN';
      gameState.weatherTimer = Math.max(gameState.weatherTimer || 0, 900);
      gameState.dinos.forEach((d) => {
        if (d.health > 0) {
          d.health = Math.min(d.maxHealth, d.health + 40);
          d.stamina = Math.min(d.maxStamina || 100, (d.stamina || 50) + 35);
          pushFloatingText(gameState, d, `+40 HP 💖 LIKE GOAL!`, '#34d399');
        }
      });

      applyActionToSimulation(
        {
          type: 'stockFish',
          viewerName: 'TikTok Community',
          createdAt: Date.now(),
        },
        gameState,
        callbacks
      );

      callbacks.addLog(
        `💖 TIKTOK LIKE GOAL REACHED (${likeGoalTarget} Likes)! Healing Monsoon & +40 HP bestowed across all dinosaurs!`,
        'success'
      );

      pushAlert({
        category: 'milestone',
        username: handle,
        nickname: 'TikTok Community',
        title: `${likeGoalTarget.toLocaleString()} Likes Goal Reached!`,
        subtitle: 'Community Blessing: All Dinos Healed +40 HP & Lakes Restocked!',
        accentColor: 'amber',
      });
    }
  }

  // =========================================================================
  // 3B. SUBSCRIBER / SUPER FAN, EMOTE, TREASURE CHEST, MEMBER, Q&A, PK BATTLE
  // =========================================================================
  else if (event.type === 'subscribe') {
    enqueueEggSupporter(gameState, handle);
    existingSupporter.eggsSponsored += 1;
    if (targetDino) {
      targetDino.health = targetDino.maxHealth;
      targetDino.stamina = targetDino.maxStamina || 100;
      triggerExplosiveDigestionGrowth(targetDino, gameState, callbacks, 75, 2.5);
      pushFloatingText(gameState, targetDino, `⭐ SUPER FAN SURGE! ${handle}`, '#fbbf24');
    }
    callbacks.addLog(
      `⭐ TIKTOK SUPER FAN: ${handle} subscribed to the stream! Bestowed Apex Growth Surge & Sponsored Egg!`,
      'success',
      { major: true }
    );
    pushAlert({
      category: 'milestone',
      username: handle,
      nickname,
      avatarUrl: event.avatarUrl,
      title: 'New Super Fan Subscriber!',
      subtitle: `${handle} unlocked Apex Growth Surge + Egg Sponsorship!`,
      accentColor: 'amber',
    });
  } else if (event.type === 'envelope') {
    const coins = Math.max(10, event.diamondCount || 25);
    existingSupporter.coins += coins;
    applyActionToSimulation(
      {
        type: 'stockFish',
        viewerName: handle.replace(/^@/, ''),
        createdAt: Date.now(),
      },
      gameState,
      callbacks
    );
    gameState.dinos.forEach((d) => {
      if (d.health > 0) {
        d.health = Math.min(d.maxHealth, d.health + 25);
      }
    });
    pushAlert({
      category: 'gift',
      username: handle,
      nickname,
      avatarUrl: event.avatarUrl,
      title: `Treasure Chest (${coins} Coins)`,
      subtitle: `${handle} dropped a Treasure Chest! Lakes restocked & +25 HP to all Dinos!`,
      coins,
      accentColor: 'amber',
    });
  } else if (event.type === 'emote') {
    if (targetDino) {
      applyActionToSimulation(
        {
          type: 'playerAction',
          viewerName: handle,
          targetDinoId: targetDino.id,
          details: { actionId: 'vocalize_1', mode: 'tap' },
          createdAt: Date.now(),
        },
        gameState,
        callbacks
      );
    }
  } else if (event.type === 'question') {
    if (targetDino) {
      applyActionToSimulation(
        {
          type: 'playerAction',
          viewerName: handle,
          targetDinoId: targetDino.id,
          details: { actionId: 'sniff', mode: 'tap' },
          createdAt: Date.now(),
        },
        gameState,
        callbacks
      );
      pushAlert({
        category: 'command',
        username: handle,
        nickname,
        avatarUrl: event.avatarUrl,
        title: `Live Q&A Scan → ${targetDino.name}`,
        subtitle: event.questionText || 'Activated Olfactory Scent Tracking!',
        accentColor: 'cyan',
      });
    }
  } else if (event.type === 'pk_battle') {
    if (targetDino) {
      applyActionToSimulation(
        {
          type: 'rally',
          viewerName: handle.replace(/^@/, ''),
          targetDinoId: targetDino.id,
          createdAt: Date.now(),
        },
        gameState,
        callbacks
      );
    }
    pushAlert({
      category: 'milestone',
      username: handle,
      nickname: 'PK Battle',
      title: 'TikTok LIVE PK Battle Started!',
      subtitle: 'All Dinosaur Packs Rallied for Battle!',
      accentColor: 'crimson',
    });
  } else if (event.type === 'member') {
    if (targetDino && targetDino.supporter?.toLowerCase() === handle.toLowerCase()) {
      targetDino.stamina = Math.min(targetDino.maxStamina || 100, (targetDino.stamina || 50) + 25);
      pushFloatingText(gameState, targetDino, `👋 ${handle} JOINED LIVE`, '#25f4ee');
    }
  }

  // =========================================================================
  // 4. LIVE CHAT COMMANDS (!join, !hatch, !feed, !water, !heal, !roar, !sniff, !attack, !nap, !extract, !rally, !fish, !meteor, !focus)
  // =========================================================================
  else if (event.type === 'chat' && event.comment) {
    const raw = event.comment.trim();
    const lower = raw.toLowerCase();

    if (lower.startsWith('!') || lower.startsWith('/')) {
      const lastUsed = chatCommandCooldowns.get(handle) || 0;
      const now = Date.now();
      if (now - lastUsed >= CHAT_COOLDOWN_MS) {
        chatCommandCooldowns.set(handle, now);
        existingSupporter.commandsUsed += 1;

        const parts = lower.slice(1).split(/\s+/);
        const cmd = parts[0];
        const arg1 = parts[1] || '';

        if (cmd === 'join' || cmd === 'play' || cmd === 'hatch' || cmd === 'spawn') {
          const speciesMap: Record<string, string> = {
            trex: 'Trex',
            rex: 'Trex',
            spino: 'Spinosaurus',
            spinosaurus: 'Spinosaurus',
            trike: 'Triceratops',
            triceratops: 'Triceratops',
            stego: 'Stegosaurus',
            stegosaurus: 'Stegosaurus',
            anky: 'Ankylosaurus',
            ankylosaurus: 'Ankylosaurus',
            raptor: 'Velociraptor',
            velociraptor: 'Velociraptor',
            brach: 'Brachiosaurus',
            brachiosaurus: 'Brachiosaurus',
            allosaurus: 'Allosaurus',
            allo: 'Allosaurus',
            ptera: 'Pterodactylus',
          };
          const chosenSub = speciesMap[arg1] || 'Trex';
          const spawned = hatchOrSpawnSponsorDino(handle, chosenSub, gameState);
          pushAlert({
            category: 'command',
            username: handle,
            nickname,
            avatarUrl: event.avatarUrl,
            title: `!${cmd} → ${spawned.subspecies}`,
            subtitle: `${handle} hatched a live ${spawned.subspecies} in the crater!`,
            accentColor: 'emerald',
          });
        } else if (cmd === 'roar' || cmd === 'vocal') {
          if (targetDino) {
            applyActionToSimulation(
              {
                type: 'playerAction',
                viewerName: handle,
                targetDinoId: targetDino.id,
                details: { actionId: 'vocalize_1', mode: 'tap' },
                createdAt: now,
              },
              gameState,
              callbacks
            );
          }
        } else if (cmd === 'sniff' || cmd === 'scent' || cmd === 'track') {
          if (targetDino) {
            applyActionToSimulation(
              {
                type: 'playerAction',
                viewerName: handle,
                targetDinoId: targetDino.id,
                details: { actionId: 'sniff', mode: 'tap' },
                createdAt: now,
              },
              gameState,
              callbacks
            );
          }
        } else if (cmd === 'attack' || cmd === 'bite' || cmd === 'strike') {
          if (targetDino) {
            applyActionToSimulation(
              {
                type: 'playerAction',
                viewerName: handle,
                targetDinoId: targetDino.id,
                details: { actionId: 'attack_light', mode: 'tap' },
                createdAt: now,
              },
              gameState,
              callbacks
            );
          }
        } else if (cmd === 'nap' || cmd === 'rest' || cmd === 'sleep') {
          if (targetDino) {
            applyActionToSimulation(
              {
                type: 'playerAction',
                viewerName: handle,
                targetDinoId: targetDino.id,
                details: { actionId: 'sleep', mode: 'tap' },
                createdAt: now,
              },
              gameState,
              callbacks
            );
          }
        } else if (cmd === 'extract' || cmd === 'save') {
          if (targetDino && targetDino.supporter?.toLowerCase() === handle.toLowerCase()) {
            extractSponsorDinoAtNest(handle, targetDino, gameState).catch(() => {});
            pushAlert({
              category: 'milestone',
              username: handle,
              nickname,
              avatarUrl: event.avatarUrl,
              title: `!extract → ${targetDino.subspecies}`,
              subtitle: `${handle} extracted their dinosaur to the DNA Vault!`,
              accentColor: 'emerald',
            });
          }
        } else if (cmd === 'feed' || cmd === 'snack' || cmd === 'eat') {
          if (targetDino) {
            const isCarn = targetDino.species === 'carnivore' || targetDino.subspecies === 'Spinosaurus';
            applyActionToSimulation(
              {
                type: 'feed',
                viewerName: handle.replace(/^@/, ''),
                targetDinoId: targetDino.id,
                createdAt: now,
              },
              gameState,
              callbacks
            );
            pushFloatingText(
              gameState,
              targetDino,
              isCarn ? `+LIVE ANIMAL PREY 🐔🐖 ${handle}` : `+FED 🌿 ${handle}`,
              '#34d399'
            );
            pushAlert({
              category: 'command',
              username: handle,
              nickname,
              avatarUrl: event.avatarUrl,
              title: `!feed → ${targetDino.name}`,
              subtitle: isCarn
                ? `Released live farm animal prey for ${targetDino.name}! (🔥${existingSupporter.streakDays}d Streak)`
                : `High-quality meal digested! (🔥${existingSupporter.streakDays}d Streak)`,
              accentColor: 'emerald',
            });
          }
        } else if (cmd === 'water' || cmd === 'drink' || cmd === 'hydrate') {
          if (targetDino) {
            applyActionToSimulation(
              {
                type: 'drink',
                viewerName: handle.replace(/^@/, ''),
                targetDinoId: targetDino.id,
                createdAt: now,
              },
              gameState,
              callbacks
            );
            pushFloatingText(gameState, targetDino, `+HYDRATED 💧 ${handle}`, '#38bdf8');
            pushAlert({
              category: 'command',
              username: handle,
              nickname,
              avatarUrl: event.avatarUrl,
              title: `!water → ${targetDino.name}`,
              subtitle: 'Quenched thirst in the caldera!',
              accentColor: 'cyan',
            });
          }
        } else if (cmd === 'pet' || cmd === 'heal' || cmd === 'love') {
          if (targetDino) {
            applyActionToSimulation(
              {
                type: 'pet',
                viewerName: handle.replace(/^@/, ''),
                targetDinoId: targetDino.id,
                createdAt: now,
              },
              gameState,
              callbacks
            );
            pushFloatingText(gameState, targetDino, `+25 HP 💖 ${handle}`, '#f43f5e');
            pushAlert({
              category: 'command',
              username: handle,
              nickname,
              avatarUrl: event.avatarUrl,
              title: `!heal → ${targetDino.name}`,
              subtitle: 'Comforted & accelerated cellular healing!',
              accentColor: 'emerald',
            });
          }
        } else if (cmd === 'rally' || cmd === 'defend') {
          if (targetDino) {
            applyActionToSimulation(
              {
                type: 'rally',
                viewerName: handle.replace(/^@/, ''),
                targetDinoId: targetDino.id,
                createdAt: now,
              },
              gameState,
              callbacks
            );
            pushFloatingText(gameState, targetDino, `PACK RALLY 🛡️ ${handle}`, '#fbbf24');
            pushAlert({
              category: 'command',
              username: handle,
              nickname,
              avatarUrl: event.avatarUrl,
              title: `!rally → ${targetDino.name}`,
              subtitle: 'Pack rallied into defensive formation!',
              accentColor: 'amber',
            });
          }
        } else if (cmd === 'fish' || cmd === 'restock') {
          applyActionToSimulation(
            {
              type: 'stockFish',
              viewerName: handle.replace(/^@/, ''),
              createdAt: now,
            },
            gameState,
            callbacks
          );
          pushAlert({
            category: 'command',
            username: handle,
            nickname,
            avatarUrl: event.avatarUrl,
            title: '!fish Command',
            subtitle: 'Restocked caldera lakes with fresh fish!',
            accentColor: 'cyan',
          });
        } else if (cmd === 'meteor' || cmd === 'storm') {
          const mx = targetDino
            ? Math.max(5, Math.min(GRID_SIZE - 5, targetDino.x + (Math.random() * 10 - 5)))
            : Math.random() * (GRID_SIZE - 10) + 5;
          const my = targetDino
            ? Math.max(5, Math.min(GRID_SIZE - 5, targetDino.y + (Math.random() * 10 - 5)))
            : Math.random() * (GRID_SIZE - 10) + 5;
          gameState.hazards.push({
            id: generateId(),
            type: 'meteor_target',
            x: mx,
            y: my,
            timer: 140,
            radius: 7,
          });
          callbacks.addLog(
            `☄️ CHAT METEOR: ${handle} called down a meteor strike via !${cmd}!`,
            'alert',
            { type: 'meteor', x: mx, y: my }
          );
          callbacks.playSound?.('roar', mx, my);
          pushAlert({
            category: 'command',
            username: handle,
            nickname,
            avatarUrl: event.avatarUrl,
            title: `!${cmd} Strike`,
            subtitle: `${handle} summoned a caldera meteor!`,
            accentColor: 'crimson',
          });
        } else if (cmd === 'focus' || cmd === 'find' || cmd === 'me') {
          if (targetDino) {
            gameState.focusedId = targetDino.id;
            gameState.cameraX = targetDino.x;
            gameState.cameraY = targetDino.y;
            callbacks.onFocusDino?.(targetDino.id, targetDino.x, targetDino.y);
            pushFloatingText(gameState, targetDino, `🎥 SPOTLIGHT ${handle}`, '#38bdf8');
            callbacks.addLog(`🎥 SPOTLIGHT: Camera focused on ${targetDino.name} for ${handle}!`, 'info');
            pushAlert({
              category: 'command',
              username: handle,
              nickname,
              avatarUrl: event.avatarUrl,
              title: `!focus → ${targetDino.name}`,
              subtitle: `Camera locked onto ${handle}'s dinosaur!`,
              accentColor: 'cyan',
            });
          }
        }

        if (callbacks.simId && targetDino && ['feed', 'drink', 'pet', 'rally'].includes(cmd)) {
          sendViewerAction(callbacks.simId, {
            type: cmd as any,
            viewerName: handle.replace(/^@/, ''),
            targetDinoId: targetDino.id,
          });
        }
      }
    }
  }

  nextSupporters[handle] = existingSupporter;

  return {
    ...prevBroadcast,
    likeGoalCurrent,
    likeGoalTarget,
    likeMilestonesCompleted,
    eggGoalCurrent,
    eggGoalTarget,
    supporters: nextSupporters,
    alerts: nextAlerts,
  };
}
