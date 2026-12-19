import { gameSettingsStore, type GameSettings } from './graphicsSettings';

/**
 * Crater March AAA 3D HRTF Spatial Audio & Acoustic Vocalization Engine
 * - Synchronizes Web Audio AudioListener to the 3D Three.js camera every frame.
 * - Uses 3D HRTF PannerNodes with inverse-distance attenuation for directional predator roars,
 *   heavy footsteps, bone crunches, and water splashes.
 * - Provides layered formant-filtered species roars scaled by body tier/mass.
 * - Includes a lightweight filtered caldera ambient soundscape (wind/jungle/rain) routed
 *   through independent Master, Vocals, Foley, and Ambience gain buses.
 */

interface SpeciesVocalProfile {
  baseFreq: number;
  endFreq: number;
  formant1: number;
  formant2: number;
  modRate: number;
  modDepth: number;
  duration: number;
}

function getSpeciesVocalProfile(subspecies?: string, isHeavy = false): SpeciesVocalProfile {
  const s = (subspecies || '').toLowerCase();
  if (s.includes('tyranno') || s.includes('trex') || s.includes('t-rex')) {
    return { baseFreq: 68, endFreq: 26, formant1: 280, formant2: 720, modRate: 16, modDepth: 75, duration: isHeavy ? 2.6 : 1.7 };
  }
  if (s.includes('spino')) {
    return { baseFreq: 82, endFreq: 32, formant1: 340, formant2: 880, modRate: 21, modDepth: 65, duration: isHeavy ? 2.4 : 1.6 };
  }
  if (s.includes('brachio') || s.includes('sauropod')) {
    return { baseFreq: 54, endFreq: 38, formant1: 210, formant2: 520, modRate: 8, modDepth: 28, duration: isHeavy ? 3.0 : 2.1 };
  }
  if (s.includes('parasauro')) {
    // Resonant cranial crest trumpet call!
    return { baseFreq: 195, endFreq: 145, formant1: 480, formant2: 1120, modRate: 6, modDepth: 18, duration: isHeavy ? 2.2 : 1.5 };
  }
  if (s.includes('tricera') || s.includes('ankylo') || s.includes('stego')) {
    return { baseFreq: 95, endFreq: 42, formant1: 310, formant2: 760, modRate: 14, modDepth: 45, duration: isHeavy ? 2.0 : 1.4 };
  }
  if (s.includes('raptor') || s.includes('dilo') || s.includes('ovi')) {
    return { baseFreq: 320, endFreq: 170, formant1: 920, formant2: 2100, modRate: 36, modDepth: 95, duration: isHeavy ? 1.3 : 0.85 };
  }
  if (s.includes('ptero')) {
    return { baseFreq: 490, endFreq: 280, formant1: 1280, formant2: 2650, modRate: 28, modDepth: 85, duration: isHeavy ? 1.25 : 0.78 };
  }
  if (s.includes('plesio')) {
    return { baseFreq: 140, endFreq: 72, formant1: 420, formant2: 960, modRate: 11, modDepth: 34, duration: isHeavy ? 2.0 : 1.35 };
  }
  return {
    baseFreq: isHeavy ? 72 : 118,
    endFreq: isHeavy ? 26 : 44,
    formant1: 350,
    formant2: 900,
    modRate: isHeavy ? 16 : 24,
    modDepth: isHeavy ? 85 : 52,
    duration: isHeavy ? 2.3 : 1.45,
  };
}

class AudioSystem {
  private ctx: AudioContext | null = null;
  private mainGain: GainNode | null = null;
  private vocalGain: GainNode | null = null;
  private foleyGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private subterraneanFilter: BiquadFilterNode | null = null;
  private initialized = false;

  // Ambient bed nodes
  private ambienceRunning = false;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private ambienceFilter: BiquadFilterNode | null = null;

  // Pre-allocated noise buffer pool keyed by duration (seconds)
  private noiseBufferPool = new Map<number, AudioBuffer>();
  private lastSoundPlayedAt = new Map<string, number>();
  private activeVoiceCount = 0;
  private readonly maxConcurrentVoices = 18;

  private settingsUnsub: (() => void) | null = null;

  init() {
    if (typeof window === 'undefined') return;
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    this.ctx = new AudioCtx();

    // Subterranean Low-Pass Filter (cave/tunnel/trench acoustic muffling)
    this.subterraneanFilter = this.ctx.createBiquadFilter();
    this.subterraneanFilter.type = 'lowpass';
    this.subterraneanFilter.frequency.value = 20000;
    this.subterraneanFilter.Q.value = 1.0;
    this.subterraneanFilter.connect(this.ctx.destination);

    this.mainGain = this.ctx.createGain();
    this.mainGain.connect(this.subterraneanFilter);

    this.vocalGain = this.ctx.createGain();
    this.vocalGain.connect(this.mainGain);

    this.foleyGain = this.ctx.createGain();
    this.foleyGain.connect(this.mainGain);

    this.ambienceGain = this.ctx.createGain();
    this.ambienceGain.connect(this.mainGain);

    // Canyon/Caldera convolution reverb bus
    this.reverbNode = this.ctx.createConvolver();
    this.createReverbImpulse();
    const reverbReturn = this.ctx.createGain();
    reverbReturn.gain.value = 0.28;
    this.reverbNode.connect(reverbReturn);
    reverbReturn.connect(this.mainGain);

    for (const dur of [0.1, 0.2, 1.5, 2.5, 4.0]) {
      this.getOrCreateNoiseBuffer(dur);
    }

    this.applySettings(gameSettingsStore.get());
    this.settingsUnsub = gameSettingsStore.subscribe((s) => this.applySettings(s));
    this.startBiomeAmbience();

    this.initialized = true;
  }

  private applySettings(s: GameSettings) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.mainGain) {
      this.mainGain.gain.setTargetAtTime(Math.max(0, Math.min(1, s.masterVolume)), now, 0.05);
    }
    if (this.vocalGain) {
      this.vocalGain.gain.setTargetAtTime(Math.max(0, Math.min(1, s.vocalVolume)), now, 0.05);
    }
    if (this.foleyGain) {
      this.foleyGain.gain.setTargetAtTime(Math.max(0, Math.min(1, s.foleyVolume)), now, 0.05);
    }
    if (this.ambienceGain) {
      this.ambienceGain.gain.setTargetAtTime(Math.max(0, Math.min(1, s.ambienceVolume)) * 0.045, now, 0.12);
    }
  }

  private getOrCreateSoftWindBuffer(duration: number): AudioBuffer | null {
    if (!this.ctx) return null;
    const key = 900 + Math.round(duration * 10);
    const existing = this.noiseBufferPool.get(key);
    if (existing) return existing;

    const bufferSize = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Smooth integrated brown noise (zero high-frequency radio static hiss) with seamless loop crossfade
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.015 * white) / 1.015;
      data[i] = Math.max(-1, Math.min(1, lastOut * 2.4));
    }
    const fadeLen = Math.min(Math.floor(bufferSize * 0.12), Math.floor(this.ctx.sampleRate * 0.4));
    for (let i = 0; i < fadeLen; i++) {
      const t = i / fadeLen;
      data[bufferSize - fadeLen + i] = data[bufferSize - fadeLen + i] * (1 - t) + data[i] * t;
    }
    this.noiseBufferPool.set(key, buffer);
    return buffer;
  }

  private startBiomeAmbience() {
    if (!this.ctx || !this.ambienceGain || this.ambienceRunning) return;
    const buf = this.getOrCreateSoftWindBuffer(6.0);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;

    // Gentle low-pass caldera wind (cuts out all harsh mid/high static)
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 165;
    filter.Q.value = 0.5;

    src.connect(filter);
    filter.connect(this.ambienceGain);
    try {
      src.start();
      this.ambienceSource = src;
      this.ambienceFilter = filter;
      this.ambienceRunning = true;
    } catch {
      // ignore autoplay block until user gesture resumes AudioContext
    }
  }

  /**
   * Adjust caldera ambient bed based on weather & time of day (rain/storm gently lifts wind cutoff without static hiss).
   */
  updateBiomeAmbience(weather: string, isUnderwater = false) {
    if (!this.ctx || !this.ambienceFilter || !this.ambienceGain) return;
    const now = this.ctx.currentTime;
    const s = gameSettingsStore.get();
    const isStormy = weather === 'STORM' || weather === 'MONSOON' || weather === 'RAIN';
    const targetFreq = isUnderwater ? 110 : isStormy ? 290 : 165;
    const targetGain = Math.max(0, Math.min(1, s.ambienceVolume)) * (isStormy ? 0.085 : 0.04);
    this.ambienceFilter.frequency.setTargetAtTime(targetFreq, now, 0.35);
    this.ambienceGain.gain.setTargetAtTime(targetGain, now, 0.35);
  }

  /**
   * Synchronize Web Audio 3D HRTF Listener with the Three.js camera every frame.
   */
  updateListener(
    camX: number,
    camY: number,
    camZ: number,
    forwardX: number,
    forwardY: number,
    forwardZ: number,
    upX = 0,
    upY = 1,
    upZ = 0
  ) {
    if (!this.ctx || !this.initialized) return;
    const listener = this.ctx.listener;
    if (!listener) return;
    const now = this.ctx.currentTime;
    try {
      if (listener.positionX) {
        listener.positionX.setValueAtTime(camX, now);
        listener.positionY.setValueAtTime(camY, now);
        listener.positionZ.setValueAtTime(camZ, now);
        listener.forwardX.setValueAtTime(forwardX, now);
        listener.forwardY.setValueAtTime(forwardY, now);
        listener.forwardZ.setValueAtTime(forwardZ, now);
        listener.upX.setValueAtTime(upX, now);
        listener.upY.setValueAtTime(upY, now);
        listener.upZ.setValueAtTime(upZ, now);
      } else if (typeof (listener as any).setPosition === 'function') {
        (listener as any).setPosition(camX, camY, camZ);
        (listener as any).setOrientation(forwardX, forwardY, forwardZ, upX, upY, upZ);
      }
    } catch {
      // ignore browser AudioListener quirks
    }
  }

  setSubterraneanLowPass(muffled: boolean, cutoffFreq: number = 750) {
    if (!this.ctx || !this.subterraneanFilter) return;
    const targetFreq = muffled ? Math.max(300, Math.min(1800, cutoffFreq)) : 20000;
    const now = this.ctx.currentTime;
    this.subterraneanFilter.frequency.cancelScheduledValues(now);
    this.subterraneanFilter.frequency.setTargetAtTime(targetFreq, now, 0.15);
  }

  private createReverbImpulse() {
    if (!this.ctx) return;
    const length = Math.floor(this.ctx.sampleRate * 1.8);
    const impulse = this.ctx.createBuffer(2, length, this.ctx.sampleRate);
    for (let i = 0; i < 2; i++) {
      const channel = impulse.getChannelData(i);
      for (let j = 0; j < length; j++) {
        channel[j] = (Math.random() * 2 - 1) * Math.pow(1 - j / length, 3.1);
      }
    }
    if (this.reverbNode) this.reverbNode.buffer = impulse;
  }

  private getOrCreateNoiseBuffer(duration: number): AudioBuffer | null {
    if (!this.ctx) return null;
    const roundedKey = Math.round(duration * 10) / 10;
    const existing = this.noiseBufferPool.get(roundedKey);
    if (existing) return existing;

    const bufferSize = Math.max(1, Math.floor(this.ctx.sampleRate * roundedKey));
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBufferPool.set(roundedKey, buffer);
    return buffer;
  }

  private registerVoiceCleanup(sourceNode: AudioScheduledSourceNode, nodesToDisconnect: AudioNode[]) {
    this.activeVoiceCount++;
    sourceNode.onended = () => {
      this.activeVoiceCount = Math.max(0, this.activeVoiceCount - 1);
      for (const n of nodesToDisconnect) {
        try {
          n.disconnect();
        } catch {
          // ignore
        }
      }
    };
  }

  private createOutputPanner(
    bus: GainNode,
    panX: number,
    spatialPos?: { x: number; y: number; z: number; refDistance?: number; maxDistance?: number }
  ): AudioNode {
    if (!this.ctx) return bus;
    const settings = gameSettingsStore.get();
    if (spatialPos && settings.spatialAudioEnabled && typeof this.ctx.createPanner === 'function') {
      const panner3d = this.ctx.createPanner();
      panner3d.panningModel = 'HRTF';
      panner3d.distanceModel = 'inverse';
      panner3d.refDistance = spatialPos.refDistance ?? 22;
      panner3d.maxDistance = spatialPos.maxDistance ?? 380;
      panner3d.rolloffFactor = 1.15;
      const now = this.ctx.currentTime;
      if (panner3d.positionX) {
        panner3d.positionX.setValueAtTime(spatialPos.x, now);
        panner3d.positionY.setValueAtTime(spatialPos.y, now);
        panner3d.positionZ.setValueAtTime(spatialPos.z, now);
      } else if (typeof (panner3d as any).setPosition === 'function') {
        (panner3d as any).setPosition(spatialPos.x, spatialPos.y, spatialPos.z);
      }
      panner3d.connect(bus);
      return panner3d;
    }
    const stereo = this.ctx.createStereoPanner();
    stereo.pan.value = Math.max(-1, Math.min(1, Number.isFinite(panX) ? panX : 0));
    stereo.connect(bus);
    return stereo;
  }

  /**
   * Play a 3D HRTF-positioned sound at exact Three.js world coordinates (wx, wy, wz).
   */
  playSpatialSound(
    type: string,
    worldX: number,
    worldY: number,
    worldZ: number,
    options?: { volScale?: number; subspecies?: string; sizeScale?: number; refDistance?: number; maxDistance?: number }
  ) {
    this.playSoundInternal(type, 0, options?.volScale ?? 1.0, options?.subspecies, options?.sizeScale ?? 1.0, {
      x: worldX,
      y: worldY,
      z: worldZ,
      refDistance: options?.refDistance ?? (type.startsWith('roar') ? 45 : 22),
      maxDistance: options?.maxDistance ?? (type.startsWith('roar') ? 520 : 280),
    });
  }

  playSound(type: string, panX: number = 0, volScale: number = 1.0, subspecies?: string, sizeScale: number = 1.0) {
    this.playSoundInternal(type, panX, volScale, subspecies, sizeScale, undefined);
  }

  private playSoundInternal(
    type: string,
    panX: number,
    volScale: number,
    subspecies?: string,
    sizeScale = 1.0,
    spatialPos?: { x: number; y: number; z: number; refDistance?: number; maxDistance?: number }
  ) {
    if (!this.initialized) {
      this.init();
    }
    if (!this.ctx || !this.mainGain || !this.vocalGain || !this.foleyGain) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.activeVoiceCount >= this.maxConcurrentVoices) return;

    const nowMs = performance.now();
    const isFootstep = type.startsWith('footstep');
    const isEatOrDrink = type === 'eat' || type === 'eat_soft' || type === 'eat_meat' || type === 'drink' || type === 'splash';
    const throttleKey = isFootstep ? 'footstep_any' : isEatOrDrink ? 'eat_drink_any' : type;
    const minGapMs = isFootstep ? 230 : isEatOrDrink ? 320 : type === 'thunder' ? 1400 : 110;
    const lastMs = this.lastSoundPlayedAt.get(throttleKey) || 0;
    if (nowMs - lastMs < minGapMs) return;
    this.lastSoundPlayedAt.set(throttleKey, nowMs);

    const isVocal = type === 'roar' || type === 'roar_heavy' || type === 'distress_cry' || type === 'death';
    const targetBus = isVocal ? this.vocalGain : this.foleyGain;
    const panner = this.createOutputPanner(targetBus, panX, spatialPos);
    const now = this.ctx.currentTime;
    const pitchMult = Math.max(0.55, Math.min(1.85, 1.0 / Math.sqrt(Math.max(0.35, sizeScale))));

    if (type === 'footstep_large') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(84 * pitchMult, now);
      osc.frequency.exponentialRampToValueAtTime(22, now + 0.14);
      gain.gain.setValueAtTime(0.24 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(panner);
      this.registerVoiceCleanup(osc, [osc, gain, panner]);
      osc.start(now);
      osc.stop(now + 0.14);
    } else if (type === 'footstep_small' || type === 'footstep' || type === 'footstep_rock' || type === 'footstep_bush') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type === 'footstep_rock' ? 'triangle' : 'sine';
      const startFreq = type === 'footstep_rock' ? 185 : type === 'footstep_bush' ? 120 : 155;
      osc.frequency.setValueAtTime(startFreq * pitchMult, now);
      osc.frequency.exponentialRampToValueAtTime(42, now + 0.065);
      gain.gain.setValueAtTime((type === 'footstep_bush' ? 0.07 : 0.1) * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      osc.connect(gain);
      gain.connect(panner);
      this.registerVoiceCleanup(osc, [osc, gain, panner]);
      osc.start(now);
      osc.stop(now + 0.065);
    } else if (type === 'footstep_mud') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(75, now);
      osc.frequency.linearRampToValueAtTime(125, now + 0.045);
      osc.frequency.exponentialRampToValueAtTime(32, now + 0.12);
      gain.gain.setValueAtTime(0.18 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(panner);
      this.registerVoiceCleanup(osc, [osc, gain, panner]);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (type === 'footstep_water') {
      // Soft organic water droplet/ripple tone instead of harsh white-noise static burst
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.055);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.11);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11 * volScale, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.connect(gain);
      gain.connect(panner);
      this.registerVoiceCleanup(osc, [osc, gain, panner]);
      osc.start(now);
      osc.stop(now + 0.11);
    } else if (type === 'roar' || type === 'roar_heavy') {
      const isHeavy = type === 'roar_heavy';
      const prof = getSpeciesVocalProfile(subspecies, isHeavy);
      const duration = prof.duration;

      // Sub-harmonic vocal cord oscillator
      const sub = this.ctx.createOscillator();
      sub.type = 'sawtooth';
      sub.frequency.setValueAtTime(prof.baseFreq * pitchMult, now);
      sub.frequency.exponentialRampToValueAtTime(Math.max(18, prof.endFreq * pitchMult), now + duration);

      // Vocal growl FM modulation
      const mod = this.ctx.createOscillator();
      mod.type = 'triangle';
      mod.frequency.setValueAtTime(prof.modRate, now);
      const modGain = this.ctx.createGain();
      modGain.gain.setValueAtTime(prof.modDepth, now);
      mod.connect(modGain);
      modGain.connect(sub.frequency);
      mod.start(now);
      mod.stop(now + duration);

      // Dual acoustic throat/nasal formant filters
      const formantA = this.ctx.createBiquadFilter();
      formantA.type = 'bandpass';
      formantA.frequency.setValueAtTime(prof.formant1 * pitchMult, now);
      formantA.frequency.exponentialRampToValueAtTime(Math.max(120, prof.formant1 * 0.55 * pitchMult), now + duration);
      formantA.Q.value = 2.2;

      // Breath / roar air turbulence
      const noiseBuffer = this.getOrCreateNoiseBuffer(duration > 2.0 ? 2.5 : 1.5);
      const noise = this.ctx.createBufferSource();
      if (noiseBuffer) noise.buffer = noiseBuffer;
      const noiseFilter = this.ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(prof.formant2 * pitchMult, now);
      noiseFilter.frequency.exponentialRampToValueAtTime(Math.max(240, prof.formant2 * 0.4 * pitchMult), now + duration);
      noiseFilter.Q.value = 1.4;
      noise.connect(noiseFilter);

      const mixGain = this.ctx.createGain();
      mixGain.gain.setValueAtTime(0.001, now);
      mixGain.gain.linearRampToValueAtTime(0.76 * volScale, now + Math.min(0.22, duration * 0.16));
      mixGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      sub.connect(formantA);
      formantA.connect(mixGain);
      noiseFilter.connect(mixGain);

      if (this.reverbNode) {
        mixGain.connect(this.reverbNode);
      }
      mixGain.connect(panner);

      this.registerVoiceCleanup(sub, [sub, mod, modGain, formantA, noise, noiseFilter, mixGain, panner]);
      sub.start(now);
      sub.stop(now + duration);
      noise.start(now);
      noise.stop(now + Math.min(duration, noiseBuffer?.duration || duration));
    } else if (type === 'eat' || type === 'eat_soft' || type === 'eat_meat' || type === 'drink' || type === 'splash') {
      const isDrinkOrSplash = type === 'drink' || type === 'splash';
      if (isDrinkOrSplash) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(type === 'splash' ? 240 : 320, now);
        osc.frequency.exponentialRampToValueAtTime(type === 'splash' ? 480 : 540, now + 0.08);
        osc.frequency.exponentialRampToValueAtTime(160, now + 0.16);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.14 * volScale, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(gain);
        gain.connect(panner);
        this.registerVoiceCleanup(osc, [osc, gain, panner]);
        osc.start(now);
        osc.stop(now + 0.16);
      } else {
        // Gentle muffled bite crunch (low-passed instead of harsh highpass static)
        const dur = 0.13;
        const noiseBuffer = this.getOrCreateNoiseBuffer(0.2);
        const noise = this.ctx.createBufferSource();
        if (noiseBuffer) noise.buffer = noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = type === 'eat_meat' ? 680 : 950;
        filter.Q.value = 1.8;
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(0.12 * volScale, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(panner);
        this.registerVoiceCleanup(noise, [noise, filter, gain, panner]);
        noise.start(now);
        noise.stop(now + dur);
      }
    } else if (type === 'hit' || type === 'hit_soft' || type === 'hit_hard' || type === 'hit_heavy') {
      const isHeavyHit = type === 'hit_heavy' || type === 'hit_hard';
      // Layered impact thud + bone crunch transient
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = isHeavyHit ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(isHeavyHit ? 92 : 150, now);
      osc.frequency.exponentialRampToValueAtTime(22, now + 0.22);
      gain.gain.setValueAtTime((isHeavyHit ? 0.48 : 0.34) * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(panner);

      const crunchBuf = this.getOrCreateNoiseBuffer(0.1);
      const crunch = this.ctx.createBufferSource();
      if (crunchBuf) crunch.buffer = crunchBuf;
      const crunchFilter = this.ctx.createBiquadFilter();
      crunchFilter.type = 'bandpass';
      crunchFilter.frequency.value = isHeavyHit ? 1150 : 1850;
      crunchFilter.Q.value = 1.6;
      const crunchGain = this.ctx.createGain();
      crunchGain.gain.setValueAtTime((isHeavyHit ? 0.42 : 0.22) * volScale, now);
      crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      crunch.connect(crunchFilter);
      crunchFilter.connect(crunchGain);
      crunchGain.connect(panner);

      this.registerVoiceCleanup(osc, [osc, gain, crunch, crunchFilter, crunchGain, panner]);
      osc.start(now);
      osc.stop(now + 0.22);
      crunch.start(now);
      crunch.stop(now + 0.1);
    } else if (type === 'egg' || type === 'heal' || type === 'alert') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type === 'alert' ? 'triangle' : 'sine';
      const startFreq = type === 'alert' ? 620 : type === 'egg' ? 520 : 440;
      const endFreq = type === 'alert' ? 880 : type === 'egg' ? 780 : 660;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.22);
      gain.gain.setValueAtTime(0.24 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.connect(gain);
      gain.connect(panner);
      this.registerVoiceCleanup(osc, [osc, gain, panner]);
      osc.start(now);
      osc.stop(now + 0.24);
    } else if (type === 'death') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(105 * pitchMult, now);
      osc.frequency.exponentialRampToValueAtTime(14, now + 1.0);
      gain.gain.setValueAtTime(0.58 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.0);
      osc.connect(gain);
      gain.connect(panner);
      this.registerVoiceCleanup(osc, [osc, gain, panner]);
      osc.start(now);
      osc.stop(now + 1.0);
    } else if (type === 'thunder') {
      const noiseBuffer = this.getOrCreateNoiseBuffer(4.0);
      const noise = this.ctx.createBufferSource();
      if (noiseBuffer) noise.buffer = noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, now);
      filter.frequency.linearRampToValueAtTime(48, now + 4.0);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.95 * volScale, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 4.0);
      noise.connect(filter);
      filter.connect(gain);
      if (this.reverbNode) gain.connect(this.reverbNode);
      gain.connect(panner);
      this.registerVoiceCleanup(noise, [noise, filter, gain, panner]);
      noise.start(now);
      noise.stop(now + 4.0);
    } else if (type === 'sonar') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(800, now);
      osc.frequency.exponentialRampToValueAtTime(400, now + 0.3);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.3 * volScale, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(gain);
      if (this.reverbNode) gain.connect(this.reverbNode);
      gain.connect(panner);
      this.registerVoiceCleanup(osc, [osc, gain, panner]);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (type === 'distress_cry') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(860 * pitchMult, now);
      osc.frequency.exponentialRampToValueAtTime(360 * pitchMult, now + 0.18);
      osc.frequency.setValueAtTime(930 * pitchMult, now + 0.2);
      osc.frequency.exponentialRampToValueAtTime(410 * pitchMult, now + 0.38);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.4 * volScale, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.05, now + 0.18);
      gain.gain.linearRampToValueAtTime(0.44 * volScale, now + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

      osc.connect(gain);
      if (this.reverbNode) gain.connect(this.reverbNode);
      gain.connect(panner);
      this.registerVoiceCleanup(osc, [osc, gain, panner]);
      osc.start(now);
      osc.stop(now + 0.4);
    } else if (type === 'explosion') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(85, now);
      osc.frequency.exponentialRampToValueAtTime(18, now + 0.65);
      gain.gain.setValueAtTime(0.45 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
      osc.connect(gain);
      if (this.reverbNode) gain.connect(this.reverbNode);
      gain.connect(panner);
      this.registerVoiceCleanup(osc, [osc, gain, panner]);
      osc.start(now);
      osc.stop(now + 0.65);
    } else {
      // Unknown sound type: disconnect panner silently instead of emitting a stray 420Hz beep
      try {
        panner.disconnect();
      } catch {
        // ignore
      }
    }
  }
}

export const audioSystem = new AudioSystem();
