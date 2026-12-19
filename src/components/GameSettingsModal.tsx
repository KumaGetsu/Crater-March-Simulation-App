import React, { useEffect, useState } from 'react';
import { X, Monitor, Volume2, Gamepad2, Box, RotateCcw } from 'lucide-react';
import {
  gameSettingsStore,
  type GameSettings,
  type ShadowQuality,
  type PostProcessingQuality,
  type WaterQuality,
  type TargetFps,
} from '../lib/graphicsSettings';
import { audioSystem } from '../lib/audio';

interface GameSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type SettingsTab = 'graphics' | 'audio' | 'controls' | 'rig';

export const GameSettingsModal: React.FC<GameSettingsModalProps> = ({ isOpen, onClose }) => {
  const [tab, setTab] = useState<SettingsTab>('graphics');
  const [settings, setSettings] = useState<GameSettings>(() => gameSettingsStore.get());

  useEffect(() => {
    const unsub = gameSettingsStore.subscribe((next) => setSettings(next));
    return unsub;
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    try {
      if (typeof document !== 'undefined' && document.pointerLockElement && document.exitPointerLock) {
        document.exitPointerLock();
      }
    } catch {
      // ignore
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const update = (patch: Partial<GameSettings>) => {
    gameSettingsStore.update(patch);
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-[250] flex items-center justify-center bg-black/75 p-4 select-auto"
      onClick={onClose}
      onPointerDown={(e) => e.stopPropagation()}
      onMouseDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div
        className="pointer-events-auto w-full max-w-2xl max-h-[86vh] flex flex-col bg-[#0c1118] border border-slate-700/80 rounded-xl shadow-2xl text-slate-100 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-800 bg-[#111824]">
          <div>
            <h2 className="text-base font-bold tracking-tight text-white">Engine & Survival Settings</h2>
            <p className="text-xs text-slate-400">
              PBR Renderer · 3D Spatial Audio · Controls · Skeletal Hitboxes
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => gameSettingsStore.reset()}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-slate-700 transition-colors"
              title="Reset all settings to defaults"
            >
              <RotateCcw size={13} />
              Reset
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors"
              aria-label="Close Settings"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-800 bg-[#0f1520] px-4 gap-1">
          {[
            { id: 'graphics' as const, label: 'Graphics', icon: Monitor },
            { id: 'audio' as const, label: 'Audio', icon: Volume2 },
            { id: 'controls' as const, label: 'Controls', icon: Gamepad2 },
            { id: 'rig' as const, label: 'Rig & Hitboxes', icon: Box },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-2 px-3.5 py-2.5 text-xs font-semibold border-b-2 transition-colors ${
                  active
                    ? 'border-amber-400 text-amber-300'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon size={14} />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 text-sm">
          {tab === 'graphics' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4 py-1 border-b border-slate-800/70 pb-3">
                <div>
                  <div className="font-semibold text-white">Dynamic Sun Shadows</div>
                  <div className="text-xs text-slate-400">
                    PCF soft shadows cast by dinosaurs and canopy across the crater
                  </div>
                </div>
                <div className="flex rounded-md overflow-hidden border border-slate-700">
                  {(['off', 'medium', 'high'] as ShadowQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => update({ shadowQuality: q })}
                      className={`px-3 py-1.5 text-xs font-semibold uppercase ${
                        settings.shadowQuality === q
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 py-1 border-b border-slate-800/70 pb-3">
                <div>
                  <div className="font-semibold text-white">Animated Water Shader</div>
                  <div className="text-xs text-slate-400">
                    Real-time Gerstner wave ripples, caustics, and Fresnel reflections
                  </div>
                </div>
                <div className="flex rounded-md overflow-hidden border border-slate-700">
                  {(['standard', 'high'] as WaterQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => update({ waterQuality: q })}
                      className={`px-3 py-1.5 text-xs font-semibold uppercase ${
                        settings.waterQuality === q
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 py-1 border-b border-slate-800/70 pb-3">
                <div>
                  <div className="font-semibold text-white">ACES Bloom & Post-Processing</div>
                  <div className="text-xs text-slate-400">
                    Sunlit highlights and Ancient aura glow (auto-bypassed on software GPUs)
                  </div>
                </div>
                <div className="flex rounded-md overflow-hidden border border-slate-700">
                  {(['off', 'low', 'high'] as PostProcessingQuality[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => update({ postProcessing: q })}
                      className={`px-3 py-1.5 text-xs font-semibold uppercase ${
                        settings.postProcessing === q
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 py-1 border-b border-slate-800/70 pb-3">
                <div>
                  <div className="font-semibold text-white">Particle VFX Density</div>
                  <div className="text-xs text-slate-400">
                    Footstep dust, mud spray, water wake ripples, and skeletal hit bursts
                  </div>
                </div>
                <div className="flex rounded-md overflow-hidden border border-slate-700">
                  {(['low', 'high'] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => update({ particleDensity: d })}
                      className={`px-3 py-1.5 text-xs font-semibold uppercase ${
                        settings.particleDensity === d
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 py-1 border-b border-slate-800/70 pb-3">
                <div>
                  <div className="font-semibold text-white">Target Frame Rate</div>
                  <div className="text-xs text-slate-400">
                    Choose 60 FPS for PC or 30 FPS to conserve battery on mobile browsers
                  </div>
                </div>
                <div className="flex rounded-md overflow-hidden border border-slate-700 tabular-nums">
                  {([30, 60] as TargetFps[]).map((fps) => (
                    <button
                      key={fps}
                      type="button"
                      onClick={() => update({ targetFps: fps })}
                      className={`px-3 py-1.5 text-xs font-semibold ${
                        settings.targetFps === fps
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {fps} FPS
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 py-1">
                <div>
                  <div className="font-semibold text-white">Combat Camera Shake</div>
                  <div className="text-xs text-slate-400">
                    Impact recoil when landing or receiving heavy skeletal strikes
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => update({ cameraShakeEnabled: !settings.cameraShakeEnabled })}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                    settings.cameraShakeEnabled
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  {settings.cameraShakeEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>
            </div>
          )}

          {tab === 'audio' && (
            <div className="space-y-4">
              {[
                { key: 'masterVolume' as const, label: 'Master Volume' },
                { key: 'vocalVolume' as const, label: 'Species Roars & Calls' },
                { key: 'foleyVolume' as const, label: 'Combat Impacts & Footsteps' },
                { key: 'ambienceVolume' as const, label: 'Caldera Biome Ambience' },
              ].map((slider) => {
                const val = settings[slider.key];
                return (
                  <div key={slider.key} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-200">{slider.label}</span>
                      <span className="font-mono text-amber-300 tabular-nums">
                        {Math.round(val * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={val}
                      onChange={(e) => update({ [slider.key]: Number(e.target.value) })}
                      className="w-full accent-amber-400 cursor-pointer"
                    />
                  </div>
                );
              })}

              <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-800">
                <div>
                  <div className="font-semibold text-white">3D HRTF Spatial Audio</div>
                  <div className="text-xs text-slate-400">
                    Directional distance-attenuated sound locked to the 3D camera
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => update({ spatialAudioEnabled: !settings.spatialAudioEnabled })}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                    settings.spatialAudioEnabled
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  {settings.spatialAudioEnabled ? '3D HRTF On' : 'Stereo Only'}
                </button>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => audioSystem.playSound('roar_heavy', 0, 0.85, 'Tyrannosaurus', 1.2)}
                  className="px-4 py-2 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-200 text-xs font-semibold transition-colors"
                >
                  Test Acoustic Roar
                </button>
              </div>
            </div>
          )}

          {tab === 'controls' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">Mouse Look Sensitivity</span>
                  <span className="font-mono text-amber-300 tabular-nums">
                    {settings.mouseSensitivity.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.35}
                  max={2.4}
                  step={0.05}
                  value={settings.mouseSensitivity}
                  onChange={(e) => update({ mouseSensitivity: Number(e.target.value) })}
                  className="w-full accent-amber-400 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between gap-4 border-b border-slate-800/70 pb-3">
                <div>
                  <div className="font-semibold text-white">Invert Camera Pitch (Y-Axis)</div>
                  <div className="text-xs text-slate-400">Flip vertical look for mouse & gamepad</div>
                </div>
                <button
                  type="button"
                  onClick={() => update({ invertY: !settings.invertY })}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                    settings.invertY
                      ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  {settings.invertY ? 'Inverted' : 'Standard'}
                </button>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                  PC Keyboard · Mouse · Gamepad Reference
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {[
                    ['Move / Reverse', 'W A S D · Left Stick'],
                    ['Sprint', 'Shift · L3 / LB'],
                    ['Camera / Head Look', 'Mouse / Drag · Right Stick'],
                    ['Light Strike', 'Left Click · RB / A'],
                    ['Heavy Charge Strike', 'Right Click (Hold) · RT / X'],
                    ['Eat / Drink / Wallow', 'E · B'],
                    ['Crouch / Stalk', 'C · D-Pad Down'],
                    ['Roar / Territory Call', 'R · Y'],
                    ['Sniff / Track Scent', 'Q · D-Pad Up'],
                    ['Nap / Recover', 'H · D-Pad Left'],
                  ].map(([action, bind]) => (
                    <div
                      key={action}
                      className="flex items-center justify-between px-3 py-2 rounded-md bg-slate-900/90 border border-slate-800"
                    >
                      <span className="text-slate-300">{action}</span>
                      <span className="font-mono text-amber-300 text-[11px]">{bind}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'rig' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4 py-1 border-b border-slate-800/70 pb-3">
                <div>
                  <div className="font-semibold text-white">3D Skeletal Capsule Hitbox Overlay</div>
                  <div className="text-xs text-slate-400">
                    Render anatomical 3D bone capsules (Head · Neck · Torso · Limbs · Tail) to verify
                    newly uploaded GLB models
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => update({ debugHitboxes: !settings.debugHitboxes })}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                    settings.debugHitboxes
                      ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                >
                  {settings.debugHitboxes ? 'Visible' : 'Hidden'}
                </button>
              </div>

              <div className="p-3.5 rounded-lg bg-slate-900/80 border border-slate-800 space-y-2 text-xs text-slate-300">
                <div className="font-semibold text-white">Hitbox Color Key</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <div><span className="text-rose-400 font-semibold">Red</span> · Head (1.35x Crit)</div>
                  <div><span className="text-amber-400 font-semibold">Amber</span> · Neck (1.15x)</div>
                  <div><span className="text-emerald-400 font-semibold">Green</span> · Torso (1.0x)</div>
                  <div><span className="text-sky-400 font-semibold">Blue</span> · Limbs (Fracture)</div>
                  <div><span className="text-purple-400 font-semibold">Purple</span> · Tail (0.75x)</div>
                  <div><span className="text-yellow-300 font-semibold">Gold</span> · Armor Crest (0.65x)</div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
