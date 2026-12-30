import type { MediaKind, StackLayer } from './layerEngine';

export type WorkspaceView = 'studio' | 'word' | 'manual' | 'animate';

export type SnipAlgorithm = 'ribbon' | 'stencil' | 'contour' | 'stipple';

export type BackdropMode =
  | 'sampled-dark'
  | 'sampled-light'
  | 'sampled-accent'
  | 'checker'
  | 'white'
  | 'charcoal'
  | 'dimmed';

export type FillFitMode = 'tile' | 'cover' | 'contain';

export type CutoutFinish =
  | 'pure'
  | 'burn'
  | 'sculpted'
  | 'multiply'
  | 'overlay'
  | 'soft-light'
  | 'hard-light'
  | 'color-dodge'
  | 'screen'
  | 'difference'
  | 'exclusion'
  | 'duotone'
  | 'chromatic'
  | 'halftone-cut';

export type CanvasFrameMode = 'overlay' | 'background';

export type TextFillMode = 'image' | 'solid' | 'tint';

export type Layer3Target = 'inside' | 'outside';

export type ManualMode = 'draw' | 'cutout';
export type ManualDrawTool = 'brush' | 'eraser';
export type ManualBackdropMode = 'white' | 'checker' | 'charcoal' | 'background';
export type ManualToolOp = 'replace' | 'add' | 'subtract';

export interface OverlayTransform {
  /** Normalized center X (0..1 of canvas width, 0.5 = centered) */
  x: number;
  /** Normalized center Y (0..1 of canvas height, 0.5 = centered) */
  y: number;
  /** Scale multiplier relative to natural fit (0.15..2.5) */
  scale: number;
  /** Rotation in degrees (-180..180) */
  rotation: number;
  /** Horizontal flip */
  flipX: boolean;
  /** Opacity (0..1) */
  opacity: number;
  /** Soft edge feather amount (0..1) */
  feather: number;
}

export type TextCaseMode = 'original' | 'upper' | 'lower' | 'title';
export type TextAlignMode = 'left' | 'center' | 'right';
export type TextOutlineStyle = 'solid' | 'dashed' | 'double' | 'neon';

export type TextFontStyle = string;

export interface CanvasComment {
  id: string;
  /** Normalized X coordinate on canvas [0..1] */
  x: number;
  /** Normalized Y coordinate on canvas [0..1] */
  y: number;
  text: string;
  createdAt: number;
  resolved?: boolean;
}

export interface Point {
  x: number;
  y: number;
}

export interface HalftoneDot {
  x: number;
  y: number;
  r: number;
}

export interface ManualStroke {
  id: string;
  /** 'cutout' creates a lasso mask loop; 'draw' paints directly onto the canvas */
  kind: 'draw' | 'cutout';
  op: ManualToolOp;
  points: Point[];
  color?: string;
  size?: number;
  opacity?: number;
  eraser?: boolean;
}

export interface ImageSourceMeta {
  id: string;
  name: string;
  url: string;
  width: number;
  height: number;
  isCustom?: boolean;
  mediaKind?: MediaKind;
}

export interface ImageHistoryItem {
  id: string;
  name: string;
  url: string;
  usedAt: number;
  mediaKind?: MediaKind;
}

export interface SnipSettings {
  algorithm: SnipAlgorithm;
  threshold: number;
  contrast: number;
  density: number;
  strokeWidth: number;
  detailBoost: number;
  invert: boolean;
  finish: CutoutFinish;
  shadowDepth: number;
  dualToneBurn: boolean;
  smoothing: number;
  fillFit: FillFitMode;
  fillScale: number;
  fillOffsetX: number;
  fillOffsetY: number;
  showOutline: boolean;
  backdrop: BackdropMode;
  splitCompare: boolean;
  splitRatio: number;

  // Typography & Text Recolor
  wordText: string;
  wordFont: TextFontStyle;
  wordCase: TextCaseMode;
  wordAlign: TextAlignMode;
  wordItalic: boolean;
  wordSize: number;
  wordStrokeWeight: number;
  wordSpacing: number;
  wordLineHeight: number;
  wordSkewX: number;
  wordFillMode: TextFillMode;
  wordColor: string;
  wordTintStrength: number;
  wordOutlineEnabled: boolean;
  wordOutlineWidth: number;
  wordOutlineColor: string;
  wordOutlineStyle: TextOutlineStyle;
  wordShadowEnabled: boolean;
  wordShadowBlur: number;
  wordShadowOffsetX: number;
  wordShadowOffsetY: number;
  wordShadowColor: string;
  wordShadowOpacity: number;
  wordFloorTilt: number;

  // Extra Design Options (Gradient overlay + global adjustments)
  gradientEnabled: boolean;
  gradientColorA: string;
  gradientColorB: string;
  gradientAngle: number;
  gradientOpacity: number;
  adjSaturation: number;
  adjHue: number;
  adjBlur: number;
  adjVignette: number;

  // Layer 3 (Inside Cutout or Replace Surrounding)
  layer3Visible: boolean;
  layer3Target: Layer3Target;
  layer3Fit: FillFitMode;
  layer3Scale: number;
  layer3Opacity: number;

  // Manual Freehand & Cutout Canvas
  manualMode: ManualMode;
  manualDrawTool: ManualDrawTool;
  manualBrushColor: string;
  manualBrushSize: number;
  manualBrushOpacity: number;
  manualBackdrop: ManualBackdropMode;
  manualOp: ManualToolOp;

  // Canvas Dimensions (locked so presets never shrink/square the original canvas)
  canvasWidth: number;
  canvasHeight: number;
  canvasAspectLocked: boolean;

  // Frame, Layers & Transform
  animateSource: 'word' | 'studio';
  angle: number;
  frameMode: CanvasFrameMode;
  overlayVisible: boolean;
  backgroundVisible: boolean;
  transform: OverlayTransform;
  showTransformBox: boolean;
  brightness: number;
}

/**
 * Unified editor snapshot stored inside HistoryState so Undo/Redo reverts
 * text, sliders, colors, fonts, presets, uploaded images, Layer 3, stacked layers, AND strokes.
 */
export interface EditorSnapshot {
  settings: SnipSettings;
  designMeta: ImageSourceMeta;
  bgMeta: ImageSourceMeta;
  layer3Meta: ImageSourceMeta;
  stackLayers: StackLayer[];
  manualStrokes: ManualStroke[];
}

export interface SnipStats {
  width: number;
  height: number;
  aspectLabel: string;
  vertexCount: number;
  loopCount: number;
  coveragePct: number;
  isSingleLoop: boolean;
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface SampledPalette {
  dark: RgbColor;
  darkHex: string;
  light: RgbColor;
  lightHex: string;
  accent: RgbColor;
  accentHex: string;
  mid: RgbColor;
  midHex: string;
}

export interface PresetItem {
  id: string;
  name: string;
  url: string;
  category: 'gradient' | 'pattern' | 'fractal' | 'shape';
}

export interface TextPresetItem {
  id: string;
  name: string;
  text: string;
  font: string;
  wordCase: TextCaseMode;
  spacing: number;
  fillMode: TextFillMode;
  color: string;
  outlineEnabled: boolean;
  outlineColor: string;
  outlineWidth: number;
  skewX: number;
}

export const FROGMAN_BG_URL = '/assets/aistudio/6c32dc8b-deba-4775-9de5-47686aaa880f_fb4444b4.webp';
export const PEAK_BG_URL = '/assets/aistudio/image_a4abd2a6.png';
export const WATER_BG_URL = '/assets/aistudio/texturize_water_28395_1024_bb74c7ce.png';
export const FRIENDS_DESIGN_URL = '/assets/aistudio/IMG-20240721-WA0013_0a6fb15d.webp';
export const FIREWATCH_BG_URL = '/assets/aistudio/download__8__b8393bff.jfif';
export const OBAMA_DESIGN_URL = '/assets/aistudio/image_d3a9a788.png';
export const GRASS_BG_URL = '/assets/aistudio/image_15170512.png';

export const DEFAULT_DESIGN_URL = FRIENDS_DESIGN_URL;
export const DEFAULT_BG_URL = FIREWATCH_BG_URL;
export const DEFAULT_LAYER3_URL = WATER_BG_URL;

export const DEFAULT_TRANSFORM: OverlayTransform = {
  x: 0.5,
  y: 0.5,
  scale: 1.0,
  rotation: 0,
  flipX: false,
  opacity: 1,
  feather: 0,
};

export const DEFAULT_SETTINGS: SnipSettings = {
  algorithm: 'stencil',
  threshold: 128,
  contrast: 1.35,
  density: 56,
  strokeWidth: 2,
  detailBoost: 0.55,
  invert: false,
  finish: 'pure',
  shadowDepth: 0.82,
  dualToneBurn: true,
  smoothing: 1,
  fillFit: 'cover',
  fillScale: 1,
  fillOffsetX: 0,
  fillOffsetY: 0,
  showOutline: false,
  backdrop: 'sampled-dark',
  splitCompare: false,
  splitRatio: 0.5,

  wordText: 'OVERWATCH',
  wordFont: 'archivo-black',
  wordCase: 'upper',
  wordAlign: 'center',
  wordItalic: false,
  wordSize: 0.62,
  wordStrokeWeight: 0,
  wordSpacing: 0.04,
  wordLineHeight: 1.05,
  wordSkewX: 0,
  wordFillMode: 'image',
  wordColor: '#ff5a26',
  wordTintStrength: 0.55,
  wordOutlineEnabled: false,
  wordOutlineWidth: 4,
  wordOutlineColor: '#ffffff',
  wordOutlineStyle: 'solid',
  wordShadowEnabled: false,
  wordShadowBlur: 12,
  wordShadowOffsetX: 0,
  wordShadowOffsetY: 6,
  wordShadowColor: '#000000',
  wordShadowOpacity: 0.65,
  wordFloorTilt: 0,

  gradientEnabled: false,
  gradientColorA: '#ff6b35',
  gradientColorB: '#4f46e5',
  gradientAngle: 135,
  gradientOpacity: 0.6,
  adjSaturation: 1,
  adjHue: 0,
  adjBlur: 0,
  adjVignette: 0,

  layer3Visible: false,
  layer3Target: 'inside',
  layer3Fit: 'cover',
  layer3Scale: 1,
  layer3Opacity: 1,

  manualMode: 'draw',
  manualDrawTool: 'brush',
  manualBrushColor: '#166534',
  manualBrushSize: 8,
  manualBrushOpacity: 1,
  manualBackdrop: 'white',
  manualOp: 'add',

  canvasWidth: 738,
  canvasHeight: 414,
  canvasAspectLocked: true,

  animateSource: 'word',
  angle: 0,
  frameMode: 'overlay',
  overlayVisible: true,
  backgroundVisible: true,
  transform: DEFAULT_TRANSFORM,
  showTransformBox: false,
  brightness: 0,
};
