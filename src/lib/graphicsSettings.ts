/**
 * Crater March AAA Graphics, Audio & Controls Settings Store
 * Persists user preferences in localStorage and notifies WebGL/Audio/Input subscribers
 * immediately without needing a page reload.
 */

export type ShadowQuality = 'off' | 'medium' | 'high';
export type PostProcessingQuality = 'off' | 'low' | 'high';
export type WaterQuality = 'standard' | 'high';
export type TargetFps = 30 | 60;

export interface KeybindMap {
  forward: string;
  backward: string;
  left: string;
  right: string;
  sprint: string;
  crouch: string;
  interact: string;
  roar: string;
  sniff: string;
  nap: string;
  fly: string;
  wallow: string;
}

export interface GameSettings {
  // Graphics
  shadowQuality: ShadowQuality;
  postProcessing: PostProcessingQuality;
  waterQuality: WaterQuality;
  targetFps: TargetFps;
  particleDensity: 'low' | 'high';
  cameraShakeEnabled: boolean;
  debugHitboxes: boolean;
  // Audio
  masterVolume: number; // 0..1
  vocalVolume: number; // 0..1
  foleyVolume: number; // 0..1
  ambienceVolume: number; // 0..1
  spatialAudioEnabled: boolean;
  // Controls
  mouseSensitivity: number; // 0.3..2.5
  invertY: boolean;
  gamepadDeadzone: number; // 0.08..0.35
  keybinds: KeybindMap;
}

export const DEFAULT_KEYBINDS: KeybindMap = {
  forward: 'KeyW',
  backward: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  sprint: 'ShiftLeft',
  crouch: 'KeyC',
  interact: 'KeyE',
  roar: 'KeyR',
  sniff: 'KeyQ',
  nap: 'KeyH',
  fly: 'Space',
  wallow: 'KeyM',
};

export const DEFAULT_GAME_SETTINGS: GameSettings = {
  shadowQuality: 'medium',
  postProcessing: 'high',
  waterQuality: 'high',
  targetFps: 60,
  particleDensity: 'high',
  cameraShakeEnabled: true,
  debugHitboxes: false,
  masterVolume: 0.85,
  vocalVolume: 0.9,
  foleyVolume: 0.8,
  ambienceVolume: 0.55,
  spatialAudioEnabled: true,
  mouseSensitivity: 1.0,
  invertY: false,
  gamepadDeadzone: 0.14,
  keybinds: { ...DEFAULT_KEYBINDS },
};

const STORAGE_KEY = 'crater_march_aaa_settings_v1';

type SettingsListener = (settings: GameSettings) => void;

class GameSettingsStore {
  private settings: GameSettings;
  private listeners = new Set<SettingsListener>();

  constructor() {
    this.settings = this.load();
  }

  private load(): GameSettings {
    if (typeof window === 'undefined') return { ...DEFAULT_GAME_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS } };
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return { ...DEFAULT_GAME_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS } };
      const parsed = JSON.parse(raw);
      const rawPost = parsed?.postProcessing;
      const normalizedPost: PostProcessingQuality =
        rawPost === 'off' || rawPost === 'low' || rawPost === 'high'
          ? rawPost
          : rawPost === false
            ? 'off'
            : 'high';
      return {
        ...DEFAULT_GAME_SETTINGS,
        ...parsed,
        postProcessing: normalizedPost,
        keybinds: {
          ...DEFAULT_KEYBINDS,
          ...(parsed?.keybinds || {}),
        },
      };
    } catch {
      return { ...DEFAULT_GAME_SETTINGS, keybinds: { ...DEFAULT_KEYBINDS } };
    }
  }

  get(): GameSettings {
    return this.settings;
  }

  update(partial: Partial<GameSettings>): GameSettings {
    this.settings = {
      ...this.settings,
      ...partial,
      keybinds: partial.keybinds
        ? { ...this.settings.keybinds, ...partial.keybinds }
        : this.settings.keybinds,
    };
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
      } catch {
        // ignore storage quota errors
      }
    }
    this.listeners.forEach((fn) => {
      try {
        fn(this.settings);
      } catch {
        // ignore subscriber errors
      }
    });
    return this.settings;
  }

  reset(): GameSettings {
    return this.update({
      ...DEFAULT_GAME_SETTINGS,
      keybinds: { ...DEFAULT_KEYBINDS },
    });
  }

  subscribe(fn: SettingsListener): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }
}

export const gameSettingsStore = new GameSettingsStore();
