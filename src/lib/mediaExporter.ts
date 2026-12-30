import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import {
  evaluateMotionFrame,
  resolveLoopTime,
  type AnimationConfig,
  type MotionLoopMode,
} from './animationEngine';
import {
  drawBackdrop,
  renderAnimatedStageCanvas,
  type ComputedSnipLayer,
} from './canvasRenderer';
import { muxAnimatedWebp, type WebpFrameInput } from './webpMuxer';
import type { BackdropMode, ManualStroke, SnipSettings, WorkspaceView } from './types';

export type ExportFormat = 'png' | 'webp' | 'jpg' | 'svg' | 'gif' | 'mp4' | 'mov' | 'webm';

export interface FormatSpec {
  id: ExportFormat;
  label: string;
  ext: string;
  category: 'image' | 'video';
  supportsAlpha: boolean;
  supportsQuality: boolean;
  supportsLoopMode: boolean;
  description: string;
}

export const EXPORT_FORMATS: FormatSpec[] = [
  {
    id: 'png',
    label: 'PNG',
    ext: 'png',
    category: 'image',
    supportsAlpha: true,
    supportsQuality: false,
    supportsLoopMode: false,
    description: 'Lossless still snapshot of the current canvas',
  },
  {
    id: 'webp',
    label: 'WebP',
    ext: 'webp',
    category: 'image',
    supportsAlpha: true,
    supportsQuality: true,
    supportsLoopMode: true,
    description: 'Full-color static or animated WebP with alpha & loop control',
  },
  {
    id: 'jpg',
    label: 'JPG',
    ext: 'jpg',
    category: 'image',
    supportsAlpha: false,
    supportsQuality: true,
    supportsLoopMode: false,
    description: 'Standard photo format (solid backdrop)',
  },
  {
    id: 'svg',
    label: 'SVG',
    ext: 'svg',
    category: 'image',
    supportsAlpha: true,
    supportsQuality: false,
    supportsLoopMode: false,
    description: 'Scalable vector cutout markup',
  },
  {
    id: 'gif',
    label: 'GIF',
    ext: 'gif',
    category: 'video',
    supportsAlpha: true,
    supportsQuality: false,
    supportsLoopMode: true,
    description: 'Animated GIF89a with loop, ping-pong, or play once',
  },
  {
    id: 'mp4',
    label: 'MP4',
    ext: 'mp4',
    category: 'video',
    supportsAlpha: false,
    supportsQuality: false,
    supportsLoopMode: true,
    description: 'H.264 / MP4 video clip of the current canvas',
  },
  {
    id: 'mov',
    label: 'MOV',
    ext: 'mov',
    category: 'video',
    supportsAlpha: false,
    supportsQuality: false,
    supportsLoopMode: true,
    description: 'QuickTime / MOV video clip of the current canvas',
  },
  {
    id: 'webm',
    label: 'WebM',
    ext: 'webm',
    category: 'video',
    supportsAlpha: false,
    supportsQuality: false,
    supportsLoopMode: true,
    description: 'Lightweight VP9 / WebM video clip',
  },
];

export interface VideoMimeChoice {
  mimeType: string;
  extension: string;
  usedFallback: boolean;
}

export function resolveVideoMimeType(format: 'mp4' | 'mov' | 'webm'): VideoMimeChoice {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) {
    return { mimeType: 'video/webm', extension: 'webm', usedFallback: format !== 'webm' };
  }

  const candidates: Record<'mp4' | 'mov' | 'webm', string[]> = {
    mp4: [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4;codecs=avc1',
      'video/mp4',
    ],
    mov: [
      'video/quicktime',
      'video/mp4;codecs=avc1.42E01E',
      'video/mp4',
    ],
    webm: [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ],
  };

  for (const mime of candidates[format]) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return {
        mimeType: mime,
        extension: format,
        usedFallback: format === 'mov' && !mime.includes('quicktime'),
      };
    }
  }

  for (const mime of candidates.webm) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return {
        mimeType: mime,
        extension: 'webm',
        usedFallback: true,
      };
    }
  }

  return { mimeType: '', extension: format, usedFallback: true };
}

/**
 * Builds the exact sequence of normalized playback times [0..1] for a given loop mode:
 * - 'loop': forward 0 -> 1
 * - 'once': forward 0 -> 1
 * - 'pingpong': forward 0 -> 1 then reverse back to 0 (no duplicate peak/start frame)
 */
export function buildFrameTimeline(
  forwardFrames: number,
  durationMs: number,
  loopMode: MotionLoopMode
): Array<{ sampleMs: number; normT: number; delayMs: number }> {
  const safeCount = Math.max(2, Math.round(forwardFrames));
  const safeDur = Math.max(100, Math.round(durationMs));
  const delayMs = Math.max(20, Math.round(safeDur / safeCount));

  if (loopMode === 'ping-pong') {
    const out: Array<{ sampleMs: number; normT: number; delayMs: number }> = [];
    for (let i = 0; i < safeCount; i++) {
      const normT = i / (safeCount - 1);
      out.push({ sampleMs: normT * safeDur, normT, delayMs });
    }
    for (let i = safeCount - 2; i >= 1; i--) {
      const normT = i / (safeCount - 1);
      out.push({ sampleMs: normT * safeDur, normT, delayMs });
    }
    return out;
  }

  const out: Array<{ sampleMs: number; normT: number; delayMs: number }> = [];
  for (let i = 0; i < safeCount; i++) {
    const normT = i / (safeCount - 1);
    out.push({ sampleMs: normT * safeDur, normT, delayMs });
  }
  return out;
}

function drawVignetteLocal(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  strength: number
): void {
  if (strength <= 0.01) return;
  const cx = width * 0.5;
  const cy = height * 0.5;
  const outerR = Math.hypot(cx, cy);
  const grad = ctx.createRadialGradient(cx, cy, outerR * 0.32, cx, cy, outerR);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, strength * 0.85).toFixed(3)})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

/**
 * Renders the EXACT current canvas composition with NO UI handles and NO baked checkerboard.
 * Honors Layer 3 (both 'inside' and 'outside'), Background, Overlay/Text, Vignette, and Animation mode.
 */
function drawExportFrame(
  outCanvas: HTMLCanvasElement,
  layer: ComputedSnipLayer,
  view: WorkspaceView,
  settings: SnipSettings,
  includeBackdrop: boolean,
  allowTransparency: boolean,
  animation?: AnimationConfig,
  normalizedTime = 0
): void {
  const { width, height } = layer;
  if (outCanvas.width !== width || outCanvas.height !== height) {
    outCanvas.width = width;
    outCanvas.height = height;
  }
  const ctx = outCanvas.getContext('2d')!;
  ctx.clearRect(0, 0, width, height);

  const exportSettings: SnipSettings = {
    ...settings,
    showTransformBox: false,
    splitCompare: false,
  };

  const solidFallback: BackdropMode =
    settings.backdrop === 'checker' || settings.backdrop === 'dimmed'
      ? 'white'
      : settings.backdrop;

  // ANIMATE VIEW: composite motion keyframes + live media layers cleanly
  if (view === 'animate' && animation) {
    if (!allowTransparency) {
      drawBackdrop(ctx, width, height, solidFallback, layer.bgCanvas, layer.palette);
    }
    const frame = evaluateMotionFrame(animation, normalizedTime);
    const scratch = document.createElement('canvas');
    scratch.width = width;
    scratch.height = height;
    const animSettings: SnipSettings = {
      ...exportSettings,
      backdrop: includeBackdrop ? solidFallback : 'checker',
    };
    if (!includeBackdrop && allowTransparency && !settings.layer3Visible) {
      // Draw only transparent bg/cutout without checker by clearing & compositing directly
      ctx.save();
      if (settings.backgroundVisible && layer.bgCanvas) {
        ctx.drawImage(layer.bgCanvas, 0, 0, width, height);
      }
      ctx.drawImage(layer.cutoutCanvas, 0, 0, width, height);
      ctx.restore();
      drawVignetteLocal(ctx, width, height, settings.adjVignette);
      return;
    }
    renderAnimatedStageCanvas(scratch, layer, animSettings, frame, {
      motionTrail: animation.fxMotionTrail,
    });
    ctx.drawImage(scratch, 0, 0);
    return;
  }

  // MANUAL DRAW VIEW
  if (view === 'manual') {
    if (settings.manualBackdrop === 'background' && settings.backgroundVisible) {
      ctx.drawImage(layer.bgCanvas, 0, 0, width, height);
    } else if (settings.manualBackdrop === 'charcoal' && (includeBackdrop || !allowTransparency)) {
      ctx.fillStyle = '#151917';
      ctx.fillRect(0, 0, width, height);
    } else if (includeBackdrop || !allowTransparency) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(layer.cutoutCanvas, 0, 0);
    drawVignetteLocal(ctx, width, height, settings.adjVignette);
    return;
  }

  // WORD / STUDIO VIEWS — Exact 1:1 canvas composite WITHOUT baked checkerboard!
  const hasActiveL3 = Boolean(settings.layer3Visible && layer.layer3Canvas);
  if (hasActiveL3 && layer.layer3Canvas) {
    if (settings.layer3Target === 'inside') {
      if (settings.backgroundVisible) {
        ctx.drawImage(layer.bgCanvas, 0, 0, width, height);
      } else if (includeBackdrop || !allowTransparency) {
        drawBackdrop(ctx, width, height, solidFallback, layer.bgCanvas, layer.palette);
      }
    } else {
      // 'outside' replaces the area around the cutout with Layer 3
      ctx.drawImage(layer.layer3Canvas, 0, 0, width, height);
    }
  } else if (includeBackdrop) {
    drawBackdrop(ctx, width, height, solidFallback, layer.bgCanvas, layer.palette);
  } else if (!allowTransparency) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }

  ctx.drawImage(layer.cutoutCanvas, 0, 0);
  drawVignetteLocal(ctx, width, height, settings.adjVignette);
}

export async function exportRasterBlob(
  layer: ComputedSnipLayer,
  view: WorkspaceView,
  settings: SnipSettings,
  _manualStrokes: ManualStroke[],
  format: 'png' | 'webp' | 'jpg',
  includeBackdrop: boolean,
  quality: number
): Promise<Blob> {
  const out = document.createElement('canvas');
  const allowAlpha = format !== 'jpg';
  drawExportFrame(out, layer, view, settings, includeBackdrop, allowAlpha);
  const mime = format === 'jpg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
  const clampedQ = Math.max(0.1, Math.min(1, quality));

  return new Promise<Blob>((resolve, reject) => {
    out.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Failed to encode ${format.toUpperCase()} image.`));
      },
      mime,
      format === 'png' ? undefined : clampedQ
    );
  });
}

function waitMs(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function canvasToWebpBytes(canvas: HTMLCanvasElement, quality: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('WebP frame encoding failed in this browser.'));
          return;
        }
        const buf = await blob.arrayBuffer();
        resolve(new Uint8Array(buf));
      },
      'image/webp',
      Math.max(0.2, Math.min(1, quality))
    );
  });
}

export async function exportAnimatedGif(options: {
  baseLayer: ComputedSnipLayer;
  buildLayerAtTime?: (simMs: number) => ComputedSnipLayer;
  view: WorkspaceView;
  settings: SnipSettings;
  animation?: AnimationConfig;
  loopMode: MotionLoopMode;
  includeBackdrop: boolean;
  durationSec: number;
  fps: number;
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
}): Promise<Blob> {
  const {
    baseLayer,
    buildLayerAtTime,
    view,
    settings,
    animation,
    loopMode,
    includeBackdrop,
    durationSec,
    fps,
    onProgress,
    signal,
  } = options;

  const safeFps = Math.max(4, Math.min(30, Math.round(fps)));
  const maxForward = loopMode === 'ping-pong' ? 45 : 80;
  const forwardFrames = Math.max(2, Math.min(maxForward, Math.round(durationSec * safeFps)));
  const timeline = buildFrameTimeline(forwardFrames, durationSec * 1000, loopMode);

  // Keep GIF crisp yet fast to encode in JS
  const maxGifSide = 720;
  const scaleDown = Math.min(1, maxGifSide / Math.max(baseLayer.width, baseLayer.height));
  const gw = Math.max(16, Math.round(baseLayer.width * scaleDown));
  const gh = Math.max(16, Math.round(baseLayer.height * scaleDown));

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = baseLayer.width;
  fullCanvas.height = baseLayer.height;

  const gifCanvas = document.createElement('canvas');
  gifCanvas.width = gw;
  gifCanvas.height = gh;
  const gCtx = gifCanvas.getContext('2d', { willReadFrequently: true })!;

  const gif = GIFEncoder();
  const repeatValue = loopMode === 'once' ? -1 : 0; // -1 = play once, 0 = repeat forever

  for (let i = 0; i < timeline.length; i++) {
    if (signal?.aborted) throw new Error('Export cancelled.');
    const step = timeline[i];
    const frameLayer = buildLayerAtTime ? buildLayerAtTime(step.sampleMs) : baseLayer;

    drawExportFrame(
      fullCanvas,
      frameLayer,
      view,
      settings,
      includeBackdrop,
      !includeBackdrop,
      view === 'animate' ? animation : undefined,
      step.normT
    );

    gCtx.clearRect(0, 0, gw, gh);
    gCtx.drawImage(fullCanvas, 0, 0, gw, gh);
    const { data } = gCtx.getImageData(0, 0, gw, gh);

    const hasTransparent = !includeBackdrop;
    const palette = quantize(data, 256, {
      format: hasTransparent ? 'rgba4444' : 'rgb565',
      oneBitAlpha: hasTransparent ? 128 : false,
      clearAlpha: hasTransparent,
      clearAlphaThreshold: 128,
    });

    const indexed = applyPalette(data, palette, hasTransparent ? 'rgba4444' : 'rgb565');
    let transparentIndex = -1;
    if (hasTransparent) {
      transparentIndex = palette.findIndex((p) => (p[3] ?? 255) < 128);
    }

    gif.writeFrame(indexed, gw, gh, {
      palette,
      delay: step.delayMs,
      repeat: repeatValue,
      transparent: transparentIndex >= 0,
      transparentIndex: transparentIndex >= 0 ? transparentIndex : 0,
      dispose: transparentIndex >= 0 ? 2 : 1,
    });

    onProgress?.((i + 1) / timeline.length);
    await waitMs(0);
  }

  gif.finish();
  return new Blob([gif.bytes() as BlobPart], { type: 'image/gif' });
}

export async function exportAnimatedWebp(options: {
  baseLayer: ComputedSnipLayer;
  buildLayerAtTime?: (simMs: number) => ComputedSnipLayer;
  view: WorkspaceView;
  settings: SnipSettings;
  animation?: AnimationConfig;
  loopMode: MotionLoopMode;
  includeBackdrop: boolean;
  quality: number;
  durationSec: number;
  fps: number;
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
}): Promise<Blob> {
  const {
    baseLayer,
    buildLayerAtTime,
    view,
    settings,
    animation,
    loopMode,
    includeBackdrop,
    quality,
    durationSec,
    fps,
    onProgress,
    signal,
  } = options;

  const safeFps = Math.max(4, Math.min(30, Math.round(fps)));
  const maxForward = loopMode === 'ping-pong' ? 45 : 80;
  const forwardFrames = Math.max(2, Math.min(maxForward, Math.round(durationSec * safeFps)));
  const timeline = buildFrameTimeline(forwardFrames, durationSec * 1000, loopMode);

  const maxSide = 960;
  const scaleDown = Math.min(1, maxSide / Math.max(baseLayer.width, baseLayer.height));
  const ww = Math.max(16, Math.round(baseLayer.width * scaleDown));
  const wh = Math.max(16, Math.round(baseLayer.height * scaleDown));

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = baseLayer.width;
  fullCanvas.height = baseLayer.height;

  const frameCanvas = document.createElement('canvas');
  frameCanvas.width = ww;
  frameCanvas.height = wh;
  const fCtx = frameCanvas.getContext('2d')!;

  const frames: WebpFrameInput[] = [];

  for (let i = 0; i < timeline.length; i++) {
    if (signal?.aborted) throw new Error('Export cancelled.');
    const step = timeline[i];
    const frameLayer = buildLayerAtTime ? buildLayerAtTime(step.sampleMs) : baseLayer;

    drawExportFrame(
      fullCanvas,
      frameLayer,
      view,
      settings,
      includeBackdrop,
      !includeBackdrop,
      view === 'animate' ? animation : undefined,
      step.normT
    );

    fCtx.clearRect(0, 0, ww, wh);
    fCtx.drawImage(fullCanvas, 0, 0, ww, wh);

    const bytes = await canvasToWebpBytes(frameCanvas, quality);
    frames.push({ bytes, durationMs: step.delayMs });
    onProgress?.((i + 1) / timeline.length);
    await waitMs(0);
  }

  // loopCount = 0 -> infinite ('loop' / 'pingpong'), 1 -> play once ('once')
  const muxed = muxAnimatedWebp({
    width: ww,
    height: wh,
    frames,
    loopCount: loopMode === 'once' ? 1 : 0,
    hasTransparency: !includeBackdrop,
  });

  return new Blob([muxed as BlobPart], { type: 'image/webp' });
}

export async function exportVideoClip(options: {
  baseLayer: ComputedSnipLayer;
  buildLayerAtTime?: (simMs: number) => ComputedSnipLayer;
  view: WorkspaceView;
  settings: SnipSettings;
  animation?: AnimationConfig;
  loopMode: MotionLoopMode;
  format: 'mp4' | 'mov' | 'webm';
  includeBackdrop: boolean;
  durationSec: number;
  fps: number;
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; mimeChoice: VideoMimeChoice }> {
  const {
    baseLayer,
    buildLayerAtTime,
    view,
    settings,
    animation,
    loopMode,
    format,
    includeBackdrop,
    durationSec,
    fps,
    onProgress,
    signal,
  } = options;

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording is not supported in this browser.');
  }

  const mimeChoice = resolveVideoMimeType(format);
  if (!mimeChoice.mimeType) {
    throw new Error('No supported video encoder was found in this browser.');
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = Math.max(2, baseLayer.width - (baseLayer.width % 2));
  outCanvas.height = Math.max(2, baseLayer.height - (baseLayer.height % 2));

  const stream = outCanvas.captureStream(Math.max(12, Math.min(60, Math.round(fps))));
  const recorder = new MediaRecorder(stream, {
    mimeType: mimeChoice.mimeType,
    videoBitsPerSecond: 6_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const stopped = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mimeChoice.mimeType }));
    recorder.onerror = () => reject(new Error('Video encoder encountered an error.'));
  });

  const safeDurMs = Math.max(500, Math.round(durationSec * 1000));
  const totalPlayMs = loopMode === 'ping-pong' ? safeDurMs * 2 : safeDurMs;
  const startMs = performance.now();

  recorder.start(100);

  await new Promise<void>((resolve, reject) => {
    const step = (now: number) => {
      if (signal?.aborted) {
        if (recorder.state === 'recording') recorder.stop();
        reject(new Error('Export cancelled.'));
        return;
      }

      const elapsed = now - startMs;
      const ratio = Math.min(1, elapsed / totalPlayMs);
      const cycleElapsed = Math.min(totalPlayMs, elapsed);
      const normT =
        loopMode === 'ping-pong'
          ? resolveLoopTime(cycleElapsed / 1000, durationSec, 'ping-pong')
          : Math.min(1, cycleElapsed / safeDurMs);
      const sampleMs = normT * safeDurMs;

      const frameLayer = buildLayerAtTime ? buildLayerAtTime(sampleMs) : baseLayer;
      drawExportFrame(
        outCanvas,
        frameLayer,
        view,
        settings,
        includeBackdrop,
        false,
        view === 'animate' ? animation : undefined,
        normT
      );

      onProgress?.(ratio);

      if (elapsed >= totalPlayMs) {
        if (recorder.state === 'recording') recorder.stop();
        resolve();
        return;
      }
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

  const blob = await stopped;
  return { blob, mimeChoice };
}
