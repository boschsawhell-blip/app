import { clamp } from './snipEngine';

export type OverlayMotionPreset =
  | 'none'
  | 'float'
  | 'pulse'
  | 'orbit'
  | 'bounce'
  | 'drift'
  | 'spin'
  | 'sway'
  | 'glitch'
  | 'typewriter';

export type BackgroundMotionPreset =
  | 'none'
  | 'pan-left'
  | 'pan-right'
  | 'drift-diag'
  | 'ken-burns'
  | 'breathe'
  | 'swirl'
  | 'hue-cycle';

export type Layer3MotionPreset =
  | 'none'
  | 'drift'
  | 'zoom-pulse'
  | 'spin'
  | 'hue-cycle'
  | 'parallax';

export type MotionLoopMode = 'loop' | 'ping-pong' | 'once';

export type MotionEasing = 'linear' | 'ease-in-out' | 'sine' | 'bounce' | 'step';

export interface MotionKeyframe {
  id: string;
  /** Normalized timeline position [0..1] */
  time: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  hueShift: number;
}

export interface AnimationConfig {
  enabled: boolean;
  playing: boolean;
  duration: number; // seconds (1..12)
  loopMode: MotionLoopMode;
  easing: MotionEasing;
  fps: 30 | 60;

  overlayPreset: OverlayMotionPreset;
  overlaySpeed: number; // 0.25..4
  overlayIntensity: number; // 0..2

  bgPreset: BackgroundMotionPreset;
  bgSpeed: number; // 0.25..4
  bgIntensity: number; // 0..2

  layer3Preset: Layer3MotionPreset;
  layer3Speed: number; // 0.25..4
  layer3Intensity: number; // 0..2

  // Open-ended FX modulation
  fxHuePulse: number; // 0..1
  fxOpacityPulse: number; // 0..1
  fxChromaticPulse: number; // 0..1
  fxScalePop: number; // 0..1
  fxMotionTrail: number; // 0..1

  keyframes: MotionKeyframe[];
}

export const DEFAULT_ANIMATION: AnimationConfig = {
  enabled: true,
  playing: false,
  duration: 4,
  loopMode: 'loop',
  easing: 'sine',
  fps: 60,

  overlayPreset: 'float',
  overlaySpeed: 1,
  overlayIntensity: 0.75,

  bgPreset: 'ken-burns',
  bgSpeed: 0.8,
  bgIntensity: 0.55,

  layer3Preset: 'drift',
  layer3Speed: 1,
  layer3Intensity: 0.65,

  fxHuePulse: 0,
  fxOpacityPulse: 0,
  fxChromaticPulse: 0,
  fxScalePop: 0,
  fxMotionTrail: 0,

  keyframes: [],
};

export interface EvaluatedMotionFrame {
  /** Normalized loop time [0..1] after applying loopMode */
  t: number;
  overlayOffsetX: number; // fraction of canvas width
  overlayOffsetY: number; // fraction of canvas height
  overlayScale: number; // multiplier (1 = unchanged)
  overlayRotationDeg: number; // additive degrees
  overlayOpacity: number; // multiplier (1 = unchanged)
  glitchAmount: number; // 0..1 horizontal slice displacement
  typewriterProgress: number; // 0..1 reveal fraction

  bgOffsetX: number; // fraction of canvas width
  bgOffsetY: number; // fraction of canvas height
  bgScale: number; // multiplier
  bgRotationDeg: number; // additive degrees
  bgHueDelta: number; // degrees

  l3OffsetX: number;
  l3OffsetY: number;
  l3Scale: number;
  l3RotationDeg: number;
  l3HueDelta: number;

  chromaticPx: number; // additive prism offset
}

export const IDENTITY_MOTION_FRAME: EvaluatedMotionFrame = {
  t: 0,
  overlayOffsetX: 0,
  overlayOffsetY: 0,
  overlayScale: 1,
  overlayRotationDeg: 0,
  overlayOpacity: 1,
  glitchAmount: 0,
  typewriterProgress: 1,
  bgOffsetX: 0,
  bgOffsetY: 0,
  bgScale: 1,
  bgRotationDeg: 0,
  bgHueDelta: 0,
  l3OffsetX: 0,
  l3OffsetY: 0,
  l3Scale: 1,
  l3RotationDeg: 0,
  l3HueDelta: 0,
  chromaticPx: 0,
};

/**
 * Map raw elapsed seconds into normalized [0..1] according to duration & loop mode.
 */
export function resolveLoopTime(
  elapsedSeconds: number,
  durationSeconds: number,
  loopMode: MotionLoopMode
): number {
  const dur = Math.max(0.25, durationSeconds);
  const raw = Math.max(0, elapsedSeconds) / dur;
  if (loopMode === 'once') {
    return clamp(raw, 0, 1);
  }
  const frac = raw % 1;
  if (loopMode === 'ping-pong') {
    const cycle = Math.floor(raw) % 2;
    return cycle === 0 ? frac : 1 - frac;
  }
  return frac;
}

/**
 * Apply an easing curve to a normalized [0..1] value.
 */
export function applyEasing(t: number, easing: MotionEasing): number {
  const x = clamp(t, 0, 1);
  switch (easing) {
    case 'ease-in-out':
      return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
    case 'sine':
      return 0.5 - 0.5 * Math.cos(Math.PI * x);
    case 'bounce': {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (x < 1 / d1) return n1 * x * x;
      if (x < 2 / d1) {
        const y = x - 1.5 / d1;
        return n1 * y * y + 0.75;
      }
      if (x < 2.5 / d1) {
        const y = x - 2.25 / d1;
        return n1 * y * y + 0.9375;
      }
      const y = x - 2.625 / d1;
      return n1 * y * y + 0.984375;
    }
    case 'step':
      return Math.floor(x * 8) / 8;
    default:
      return x;
  }
}

/**
 * Deterministic pseudo-random wave for glitch slices without Math.random flicker jitter.
 */
function seededPulse(phase: number): number {
  const s = Math.sin(phase * 12.9898 + 78.233) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * Interpolate custom keyframes at normalized timeline position `t` [0..1].
 */
export function interpolateKeyframes(
  keyframes: MotionKeyframe[],
  t: number,
  easing: MotionEasing
): Partial<Pick<EvaluatedMotionFrame, 'overlayOffsetX' | 'overlayOffsetY' | 'overlayScale' | 'overlayRotationDeg' | 'overlayOpacity' | 'bgHueDelta'>> | null {
  if (keyframes.length === 0) return null;
  const sorted = [...keyframes].sort((a, b) => a.time - b.time);
  const clamped = clamp(t, 0, 1);

  if (sorted.length === 1 || clamped <= sorted[0].time) {
    const k = sorted[0];
    return {
      overlayOffsetX: k.x,
      overlayOffsetY: k.y,
      overlayScale: k.scale,
      overlayRotationDeg: k.rotation,
      overlayOpacity: k.opacity,
      bgHueDelta: k.hueShift,
    };
  }

  if (clamped >= sorted[sorted.length - 1].time) {
    const k = sorted[sorted.length - 1];
    return {
      overlayOffsetX: k.x,
      overlayOffsetY: k.y,
      overlayScale: k.scale,
      overlayRotationDeg: k.rotation,
      overlayOpacity: k.opacity,
      bgHueDelta: k.hueShift,
    };
  }

  let prev = sorted[0];
  let next = sorted[sorted.length - 1];
  for (let i = 0; i < sorted.length - 1; i++) {
    if (clamped >= sorted[i].time && clamped <= sorted[i + 1].time) {
      prev = sorted[i];
      next = sorted[i + 1];
      break;
    }
  }

  const span = Math.max(0.0001, next.time - prev.time);
  const u = applyEasing((clamped - prev.time) / span, easing);
  const lerp = (a: number, b: number) => a + (b - a) * u;

  return {
    overlayOffsetX: lerp(prev.x, next.x),
    overlayOffsetY: lerp(prev.y, next.y),
    overlayScale: lerp(prev.scale, next.scale),
    overlayRotationDeg: lerp(prev.rotation, next.rotation),
    overlayOpacity: lerp(prev.opacity, next.opacity),
    bgHueDelta: lerp(prev.hueShift, next.hueShift),
  };
}

/**
 * Evaluate the complete GPU-friendly motion transform state for a given normalized time [0..1].
 */
export function evaluateMotionFrame(
  config: AnimationConfig,
  normalizedTime: number
): EvaluatedMotionFrame {
  const t = clamp(normalizedTime, 0, 1);
  const frame: EvaluatedMotionFrame = { ...IDENTITY_MOTION_FRAME, t };

  // --- Overlay / Text Motion ---
  const ovAmt = clamp(config.overlayIntensity, 0, 2);
  const ovAng = t * Math.PI * 2 * config.overlaySpeed;
  switch (config.overlayPreset) {
    case 'float':
      frame.overlayOffsetY = Math.sin(ovAng) * 0.045 * ovAmt;
      frame.overlayRotationDeg = Math.sin(ovAng * 0.5) * 2.2 * ovAmt;
      break;
    case 'pulse':
      frame.overlayScale = 1 + Math.sin(ovAng) * 0.1 * ovAmt;
      break;
    case 'orbit':
      frame.overlayOffsetX = Math.cos(ovAng) * 0.055 * ovAmt;
      frame.overlayOffsetY = Math.sin(ovAng) * 0.045 * ovAmt;
      break;
    case 'bounce': {
      const b = Math.abs(Math.sin(ovAng));
      frame.overlayOffsetY = -b * 0.075 * ovAmt;
      frame.overlayScale = 1 + (1 - b) * 0.05 * ovAmt;
      break;
    }
    case 'drift':
      frame.overlayOffsetX = Math.sin(ovAng) * 0.09 * ovAmt;
      frame.overlayOffsetY = Math.cos(ovAng * 0.5) * 0.025 * ovAmt;
      break;
    case 'spin':
      frame.overlayRotationDeg = ((t * config.overlaySpeed) % 1) * 360;
      break;
    case 'sway':
      frame.overlayRotationDeg = Math.sin(ovAng) * 9 * ovAmt;
      frame.overlayOffsetX = Math.sin(ovAng) * 0.02 * ovAmt;
      break;
    case 'glitch': {
      const gate = seededPulse(Math.floor(t * 24 * config.overlaySpeed));
      if (gate > 0.68) {
        frame.glitchAmount = clamp((gate - 0.68) * 3.2 * ovAmt, 0, 1);
        frame.overlayOffsetX = (seededPulse(Math.floor(t * 48)) - 0.5) * 0.04 * ovAmt;
        frame.chromaticPx = 4 * frame.glitchAmount;
      }
      break;
    }
    case 'typewriter': {
      const prog = (t * config.overlaySpeed) % 1;
      frame.typewriterProgress = prog < 0.8 ? applyEasing(prog / 0.8, 'ease-in-out') : 1;
      break;
    }
    default:
      break;
  }

  // --- Background Motion ---
  const bgAmt = clamp(config.bgIntensity, 0, 2);
  const bgAng = t * Math.PI * 2 * config.bgSpeed;
  switch (config.bgPreset) {
    case 'pan-left':
      frame.bgScale = 1.18;
      frame.bgOffsetX = (0.5 - ((t * config.bgSpeed) % 1)) * 0.14 * bgAmt;
      break;
    case 'pan-right':
      frame.bgScale = 1.18;
      frame.bgOffsetX = (((t * config.bgSpeed) % 1) - 0.5) * 0.14 * bgAmt;
      break;
    case 'drift-diag':
      frame.bgScale = 1.18;
      frame.bgOffsetX = Math.sin(bgAng) * 0.06 * bgAmt;
      frame.bgOffsetY = Math.cos(bgAng) * 0.06 * bgAmt;
      break;
    case 'ken-burns':
      frame.bgScale = 1 + (0.5 - 0.5 * Math.cos(bgAng)) * 0.16 * bgAmt;
      frame.bgOffsetX = Math.sin(bgAng * 0.5) * 0.025 * bgAmt;
      frame.bgOffsetY = Math.cos(bgAng * 0.5) * 0.02 * bgAmt;
      break;
    case 'breathe':
      frame.bgScale = 1 + Math.sin(bgAng) * 0.08 * bgAmt;
      break;
    case 'swirl':
      frame.bgScale = 1.24;
      frame.bgRotationDeg = Math.sin(bgAng) * 8 * bgAmt;
      break;
    case 'hue-cycle':
      frame.bgHueDelta = ((t * config.bgSpeed) % 1) * 360 * Math.max(0.25, bgAmt);
      break;
    default:
      break;
  }

  // --- Layer 3 Motion ---
  const l3Amt = clamp(config.layer3Intensity, 0, 2);
  const l3Ang = t * Math.PI * 2 * config.layer3Speed;
  switch (config.layer3Preset) {
    case 'drift':
      frame.l3Scale = 1.18;
      frame.l3OffsetX = Math.cos(l3Ang) * 0.08 * l3Amt;
      frame.l3OffsetY = Math.sin(l3Ang) * 0.06 * l3Amt;
      break;
    case 'zoom-pulse':
      frame.l3Scale = 1.05 + (0.5 + 0.5 * Math.sin(l3Ang)) * 0.25 * l3Amt;
      break;
    case 'spin':
      frame.l3Scale = 1.38;
      frame.l3RotationDeg = ((t * config.layer3Speed) % 1) * 360;
      break;
    case 'hue-cycle':
      frame.l3HueDelta = ((t * config.layer3Speed) % 1) * 360 * Math.max(0.25, l3Amt);
      break;
    case 'parallax':
      frame.l3Scale = 1.15;
      frame.l3OffsetX = -frame.overlayOffsetX * 1.6 * l3Amt + Math.sin(l3Ang) * 0.03 * l3Amt;
      frame.l3OffsetY = -frame.overlayOffsetY * 1.6 * l3Amt;
      break;
    default:
      break;
  }

  // --- Open-Ended FX Modulation ---
  if (config.fxHuePulse > 0.01) {
    frame.bgHueDelta += Math.sin(t * Math.PI * 2) * 90 * config.fxHuePulse;
  }
  if (config.fxOpacityPulse > 0.01) {
    frame.overlayOpacity = clamp(
      1 - (0.5 - 0.5 * Math.cos(t * Math.PI * 2)) * 0.65 * config.fxOpacityPulse,
      0.15,
      1
    );
  }
  if (config.fxChromaticPulse > 0.01) {
    frame.chromaticPx += (0.5 + 0.5 * Math.sin(t * Math.PI * 4)) * 9 * config.fxChromaticPulse;
  }
  if (config.fxScalePop > 0.01) {
    const beat = Math.pow(Math.abs(Math.sin(t * Math.PI * 2)), 4);
    frame.overlayScale *= 1 + beat * 0.14 * config.fxScalePop;
  }

  // --- Custom Keyframe Overrides (blended additively onto motion!) ---
  const kf = interpolateKeyframes(config.keyframes, t, config.easing);
  if (kf) {
    frame.overlayOffsetX += kf.overlayOffsetX ?? 0;
    frame.overlayOffsetY += kf.overlayOffsetY ?? 0;
    frame.overlayScale *= kf.overlayScale ?? 1;
    frame.overlayRotationDeg += kf.overlayRotationDeg ?? 0;
    frame.overlayOpacity *= kf.overlayOpacity ?? 1;
    frame.bgHueDelta += kf.bgHueDelta ?? 0;
  }

  return frame;
}

export const OVERLAY_MOTION_OPTIONS: Array<{ id: OverlayMotionPreset; label: string }> = [
  { id: 'none', label: 'Static' },
  { id: 'float', label: 'Float' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'drift', label: 'Drift' },
  { id: 'spin', label: 'Spin' },
  { id: 'sway', label: 'Sway' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'typewriter', label: 'Reveal' },
];

export const BG_MOTION_OPTIONS: Array<{ id: BackgroundMotionPreset; label: string }> = [
  { id: 'none', label: 'Static' },
  { id: 'ken-burns', label: 'Zoom' },
  { id: 'pan-left', label: 'Pan Left' },
  { id: 'pan-right', label: 'Pan Right' },
  { id: 'drift-diag', label: 'Drift' },
  { id: 'breathe', label: 'Breathe' },
  { id: 'swirl', label: 'Swirl' },
  { id: 'hue-cycle', label: 'Hue Shift' },
];

export const LAYER3_MOTION_OPTIONS: Array<{ id: Layer3MotionPreset; label: string }> = [
  { id: 'none', label: 'Static' },
  { id: 'drift', label: 'Drift' },
  { id: 'zoom-pulse', label: 'Zoom' },
  { id: 'spin', label: 'Spin' },
  { id: 'hue-cycle', label: 'Hue Cycle' },
  { id: 'parallax', label: 'Parallax' },
];
