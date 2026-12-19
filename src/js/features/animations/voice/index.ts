// Modular 5-Band Nexus Voice Animation: 5 selectable styles with seamless Listening -> Thinking morph.
import { loadSettings } from '../../../core/settings.js';
import { prefersReducedMotion } from '../engine.js';
import type { AnimationModule } from '../registry.js';

export type VoiceAnimStyle = 'orbit' | 'vortex' | 'prism' | 'wave' | 'bloom';
export type VoiceAnimMode = 'wake' | 'thinking';

export const VOICE_STYLE_IDS: readonly VoiceAnimStyle[] = ['orbit', 'vortex', 'prism', 'wave', 'bloom'];

const ENVELOPE = [0.46, 0.78, 1.0, 0.78, 0.46] as const;
const PHASES = [0.0, 1.15, 2.3, 3.45, 4.6] as const;

export const voiceOrbit: AnimationModule = {
  id: 'orbit',
  category: 'voice',
  label: 'Orbit Flow',
  desc: '5 capsules bounce with voice, then curl into a 5-orb orbit'
};

export const voiceVortex: AnimationModule = {
  id: 'vortex',
  category: 'voice',
  label: 'Ribbon Vortex',
  desc: 'Aurora wave bars swirl into a spinning curved ring'
};

export const voicePrism: AnimationModule = {
  id: 'prism',
  category: 'voice',
  label: 'Prism Turbine',
  desc: 'Spring-bounce bars pivot into a 5-blade turbine spin'
};

export const voiceWave: AnimationModule = {
  id: 'wave',
  category: 'voice',
  label: 'Harmonic Wave',
  desc: 'Fluid cyan-indigo bars ripple in sync, then glide into a breathing harmonic arc'
};

export const voiceBloom: AnimationModule = {
  id: 'bloom',
  category: 'voice',
  label: 'Petal Bloom',
  desc: 'Luminous bars bounce symmetrically, then open into a blooming 5-petal rosette'
};

export function resolveVoiceStyle(id?: string): VoiceAnimStyle {
  if (id === 'orbit' || id === 'vortex' || id === 'prism' || id === 'wave' || id === 'bloom') return id;
  const cfg = loadSettings()?.animations?.voice?.id;
  if (cfg === 'vortex' || cfg === 'prism' || cfg === 'wave' || cfg === 'bloom') return cfg;
  return 'orbit';
}

function isVoiceMotionActive(): boolean {
  if (prefersReducedMotion()) return false;
  const s = loadSettings();
  if (s?.appearance?.animations === false) return false;
  const c = s?.animations;
  if (!c?.enabled) return false;
  return c.voice?.enabled !== false;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

interface BandFrame {
  w: number;
  h: number;
  x: number;
  y: number;
  rot: number;
  scale: number;
  op: number;
  bg: string;
  glow: string;
}

export function computeVoiceBarHeight(
  speechLevel: number,
  envelope: number,
  wave: number
): { barH: number; activeAmp: number } {
  const clamped = Math.max(0, Math.min(1, speechLevel));
  const activeAmp = Math.pow(clamped, 0.85);
  const flutter = 0.76 + 0.24 * wave;
  const idleRipple = 1.0 * wave * (1 - activeAmp * 0.6);
  const barH = Math.max(4.5, Math.min(35, 5.5 + (28.5 * envelope * activeAmp * flutter) + idleRipple));
  return { barH, activeAmp };
}

function computeBandFrame(
  style: VoiceAnimStyle,
  i: number,
  t: number,
  m: number,
  spinAngle: number,
  voiceLevel: number,
  autoWave: boolean,
  mode: VoiceAnimMode
): BandFrame {
  const spacing = style === 'vortex' ? 7.6 : 7.8;
  const barX = (i - 2) * spacing;

  const wave = Math.sin(t * 9.5 - PHASES[i]);
  const speechMod = autoWave && mode === 'wake'
    ? (0.48 + 0.52 * Math.max(0, Math.sin(t * 2.8) * 0.7 + Math.sin(t * 6.1) * 0.3)) * voiceLevel
    : voiceLevel;
  const { barH, activeAmp } = computeVoiceBarHeight(speechMod, ENVELOPE[i], wave);
  const barY = style === 'prism' ? -wave * (2.6 * activeAmp) : 0;

  const baseDeg = i * 72;
  const theta = ((baseDeg + spinAngle) * Math.PI) / 180;

  if (style === 'orbit') {
    const w = lerp(4.4, 6.2, m);
    const h = lerp(barH, 6.2, m);
    const r = 12.5 * m;
    const chase = 0.5 + 0.5 * Math.sin(t * 5.2 - i * 1.256);
    const orbScale = lerp(1, 0.82 + 0.36 * chase, m);
    const x = lerp(barX, Math.cos(theta) * r, m);
    const y = lerp(barY, Math.sin(theta) * r, m);
    const bg = m > 0.45
      ? 'linear-gradient(135deg, #7df9ff 0%, #30d158 100%)'
      : 'linear-gradient(180deg, #8ff3ff 0%, #30d158 100%)';
    const glow = m > 0.45
      ? `0 0 ${Math.round(7 + 6 * chase)}px rgba(90, 235, 195, ${(0.4 + 0.45 * chase).toFixed(2)})`
      : '0 0 8px rgba(90, 220, 230, 0.38)';
    return { w, h, x, y, rot: 0, scale: orbScale, op: lerp(1, 0.55 + 0.45 * chase, m), bg, glow };
  }

  if (style === 'vortex') {
    const w = lerp(4.0, 4.4, m);
    const h = lerp(barH, 10.5, m);
    const r = 12.0 * m;
    const breathe = 1 + 0.12 * Math.sin(t * 4.5 - i * 1.256);
    const x = lerp(barX, Math.cos(theta) * r * breathe, m);
    const y = lerp(barY, Math.sin(theta) * r * breathe, m);
    const rot = lerp(0, baseDeg + spinAngle, m);
    const chase = 0.5 + 0.5 * Math.cos(t * 5.6 - i * 1.256);
    const bg = 'linear-gradient(180deg, #5ac8fa 0%, #30d158 52%, #bf5af2 100%)';
    const glow = m > 0.45
      ? `0 0 ${Math.round(6 + 7 * chase)}px rgba(155, 130, 255, ${(0.35 + 0.45 * chase).toFixed(2)})`
      : '0 0 8px rgba(90, 200, 250, 0.36)';
    return { w, h, x, y, rot, scale: 1, op: lerp(1, 0.48 + 0.52 * chase, m), bg, glow };
  }

  if (style === 'wave') {
    const w = lerp(4.2, 4.8, m);
    const thinkWave = Math.sin(t * 4.8 - i * 0.82);
    const h = lerp(barH, 7.0 + 4.4 * (0.5 + 0.5 * thinkWave), m);
    const arcY = thinkWave * 7.2;
    const x = lerp(barX, (i - 2) * 7.2, m);
    const y = lerp(barY, arcY, m);
    const rot = lerp(0, thinkWave * 14, m);
    const chase = 0.5 + 0.5 * thinkWave;
    const bg = 'linear-gradient(180deg, #64d2ff 0%, #5e5ce6 100%)';
    const glow = m > 0.45
      ? `0 0 ${Math.round(6 + 6 * chase)}px rgba(94, 92, 230, ${(0.36 + 0.44 * chase).toFixed(2)})`
      : '0 0 8px rgba(100, 210, 255, 0.38)';
    return { w, h, x, y, rot, scale: lerp(1, 0.92 + 0.16 * chase, m), op: lerp(1, 0.56 + 0.44 * chase, m), bg, glow };
  }

  if (style === 'bloom') {
    const w = lerp(4.4, 5.4, m);
    const petalPulse = 0.5 + 0.5 * Math.sin(t * 4.2 - i * 1.256);
    const h = lerp(barH, 10.8 + 2.4 * petalPulse, m);
    const r = (9.2 + 2.6 * petalPulse) * m;
    const slowTheta = ((baseDeg + spinAngle * 0.55) * Math.PI) / 180;
    const x = lerp(barX, Math.cos(slowTheta) * r, m);
    const y = lerp(barY, Math.sin(slowTheta) * r, m);
    const rot = lerp(0, baseDeg + spinAngle * 0.55 + 90, m);
    const bg = m > 0.45
      ? 'linear-gradient(180deg, #ff7eb3 0%, #bf5af2 55%, #64d2ff 100%)'
      : 'linear-gradient(180deg, #ff9f0a 0%, #ff375f 55%, #bf5af2 100%)';
    const glow = m > 0.45
      ? `0 0 ${Math.round(6 + 7 * petalPulse)}px rgba(191, 90, 242, ${(0.38 + 0.42 * petalPulse).toFixed(2)})`
      : '0 0 8px rgba(255, 55, 95, 0.36)';
    return { w, h, x, y, rot, scale: lerp(1, 0.88 + 0.22 * petalPulse, m), op: lerp(1, 0.52 + 0.48 * petalPulse, m), bg, glow };
  }

  const w = lerp(4.2, 3.8, m);
  const h = lerp(barH, 10.5, m);
  const r = 10.2 * m;
  const x = lerp(barX, Math.cos(theta) * r, m);
  const y = lerp(barY, Math.sin(theta) * r, m);
  const rot = lerp(0, baseDeg + spinAngle + 90, m);
  const chase = 0.5 + 0.5 * Math.sin(t * 6.0 - i * 1.256);
  const bg = m > 0.45
    ? 'linear-gradient(180deg, #a5f3fc 0%, #34d399 100%)'
    : 'linear-gradient(180deg, #9ef0ff 0%, #22c55e 100%)';
  const glow = m > 0.45
    ? `0 0 ${Math.round(5 + 6 * chase)}px rgba(52, 211, 153, ${(0.32 + 0.5 * chase).toFixed(2)})`
    : '0 0 8px rgba(52, 211, 153, 0.35)';
  return { w, h, x, y, rot, scale: lerp(1, 0.9 + 0.2 * chase, m), op: lerp(1, 0.35 + 0.65 * chase, m), bg, glow };
}

export interface VoiceRig {
  stageEl: HTMLElement;
  setMode: (mode: VoiceAnimMode) => void;
  setStyle: (style: VoiceAnimStyle) => void;
  setLevel: (raw: unknown) => void;
  destroy: () => void;
}

export interface VoiceRigOptions {
  style?: VoiceAnimStyle;
  initialMode?: VoiceAnimMode;
  autoWave?: boolean;
  alwaysAnimate?: boolean;
}

export function createVoiceRig(container: HTMLElement, opts: VoiceRigOptions = {}): VoiceRig {
  let style = resolveVoiceStyle(opts.style);
  let mode: VoiceAnimMode = opts.initialMode || 'wake';
  const autoWave = !!opts.autoWave;
  const alwaysAnimate = !!opts.alwaysAnimate;

  let targetLevel = autoWave ? 0.85 : 0.0;
  let currentLevel = autoWave ? 0.85 : 0.0;
  let morphProgress = mode === 'thinking' ? 1 : 0;
  let spinAngle = 0;
  let rafId = 0;
  let destroyed = false;
  let lastTime = typeof performance !== 'undefined' ? performance.now() : Date.now();

  const stageEl = document.createElement('div');
  stageEl.className = 'nx-voice-stage';
  stageEl.setAttribute('aria-hidden', 'true');
  stageEl.dataset.voiceStyle = style;
  stageEl.dataset.voiceMode = mode;

  const rotorEl = document.createElement('div');
  rotorEl.className = 'nx-voice-rotor';
  const bands: HTMLElement[] = [];
  for (let i = 0; i < 5; i++) {
    const band = document.createElement('i');
    band.className = 'nx-vband';
    rotorEl.appendChild(band);
    bands.push(band);
  }
  stageEl.appendChild(rotorEl);
  container.innerHTML = '';
  container.appendChild(stageEl);

  const renderFrame = (t: number, m: number, angle: number, lv: number): void => {
    for (let i = 0; i < 5; i++) {
      const f = computeBandFrame(style, i, t, m, angle, lv, autoWave, mode);
      const el = bands[i];
      el.style.width = `${f.w.toFixed(1)}px`;
      el.style.height = `${f.h.toFixed(1)}px`;
      el.style.opacity = f.op.toFixed(2);
      el.style.background = f.bg;
      el.style.boxShadow = f.glow;
      el.style.transform = `translate(-50%, -50%) translate(${f.x.toFixed(2)}px, ${f.y.toFixed(2)}px) rotate(${f.rot.toFixed(1)}deg) scale(${f.scale.toFixed(2)})`;
    }
  };

  const renderStatic = (): void => {
    const m = mode === 'thinking' ? 1 : 0;
    renderFrame(0.6, m, 0, 0.55);
  };

  const tick = (now: number): void => {
    if (destroyed) return;
    if (!alwaysAnimate && !isVoiceMotionActive()) {
      renderStatic();
      rafId = 0;
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    const t = now / 1000;

    // Fast attack so syllables pop immediately, smoother release when speech pauses.
    const levelRate = targetLevel > currentLevel ? 28 : 11;
    currentLevel = lerp(currentLevel, targetLevel, Math.min(1, dt * levelRate));
    const targetMorph = mode === 'thinking' ? 1 : 0;
    const morphSpeed = 4.2;
    if (morphProgress < targetMorph) {
      morphProgress = Math.min(1, morphProgress + dt * morphSpeed);
    } else if (morphProgress > targetMorph) {
      morphProgress = Math.max(0, morphProgress - dt * morphSpeed);
    }
    const m = easeInOut(morphProgress);
    if (m > 0.02) {
      spinAngle = (spinAngle + dt * (195 * m + 40)) % 360;
    } else {
      spinAngle = 0;
    }

    renderFrame(t, m, spinAngle, currentLevel);
    rafId = requestAnimationFrame(tick);
  };

  const ensureRunning = (): void => {
    if (destroyed || rafId) return;
    if (!alwaysAnimate && !isVoiceMotionActive()) {
      renderStatic();
      return;
    }
    lastTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    rafId = requestAnimationFrame(tick);
  };

  ensureRunning();

  return {
    stageEl,
    setMode(nextMode: VoiceAnimMode): void {
      mode = nextMode;
      stageEl.dataset.voiceMode = nextMode;
      ensureRunning();
    },
    setStyle(nextStyle: VoiceAnimStyle): void {
      style = resolveVoiceStyle(nextStyle);
      stageEl.dataset.voiceStyle = style;
      ensureRunning();
    },
    setLevel(raw: unknown): void {
      if (raw === undefined || raw === null) return;
      const num = Number(raw);
      if (!Number.isFinite(num)) return;
      targetLevel = Math.max(0, Math.min(1, num));
    },
    destroy(): void {
      destroyed = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (stageEl.parentElement) {
        stageEl.remove();
      }
    }
  };
}

let islandRig: VoiceRig | null = null;
let islandHost: HTMLElement | null = null;
let pendingLevel: number | null = null;

export function isIslandVoiceMounted(glyphWrap: HTMLElement | null): boolean {
  return !!(
    islandRig &&
    glyphWrap &&
    islandHost === glyphWrap &&
    islandRig.stageEl.parentElement === glyphWrap
  );
}

export function mountIslandVoice(glyphWrap: HTMLElement, mode: VoiceAnimMode): void {
  const style = resolveVoiceStyle();
  if (isIslandVoiceMounted(glyphWrap) && islandRig) {
    islandRig.setStyle(style);
    islandRig.setMode(mode);
    return;
  }
  if (islandRig) {
    islandRig.destroy();
    islandRig = null;
  }
  islandHost = glyphWrap;
  islandRig = createVoiceRig(glyphWrap, {
    style,
    initialMode: mode,
    autoWave: false,
    alwaysAnimate: false
  });
  if (pendingLevel !== null) {
    islandRig.setLevel(pendingLevel);
  }
}

export function setIslandVoiceLevel(payload: { level?: number; amp?: number; volume?: number; rms?: number } | undefined): void {
  if (!payload) return;
  const raw = payload.level ?? payload.amp ?? payload.volume ?? payload.rms;
  if (raw === undefined || raw === null) return;
  const num = Number(raw);
  if (!Number.isFinite(num)) return;
  const clamped = Math.max(0, Math.min(1, num));
  pendingLevel = clamped;
  islandRig?.setLevel(clamped);
}

export function unmountIslandVoice(): void {
  if (islandRig) {
    islandRig.destroy();
    islandRig = null;
  }
  islandHost = null;
  pendingLevel = null;
}
