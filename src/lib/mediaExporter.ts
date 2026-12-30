import { GIFEncoder, applyPalette, quantize } from 'gifenc';
import { evaluateMotionFrame, resolveLoopTime, type AnimationConfig } from './animationEngine';
import {
  drawBackdrop,
  renderAnimatedStageCanvas,
  renderStageCanvas,
  type ComputedSnipLayer,
} from './canvasRenderer';
import type { BackdropMode, ManualStroke, SnipSettings, WorkspaceView } from './types';

export type ExportFormat = 'png' | 'webp' | 'jpg' | 'svg' | 'gif' | 'mp4' | 'mov' | 'webm';

export interface FormatSpec {
  id: ExportFormat;
  label: string;
  ext: string;
  category: 'image' | 'video';
  supportsAlpha: boolean;
  supportsQuality: boolean;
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
    description: 'Lossless still image with transparency',
  },
  {
    id: 'webp',
    label: 'WebP',
    ext: 'webp',
    category: 'image',
    supportsAlpha: true,
    supportsQuality: true,
    description: 'Compact modern image with transparency',
  },
  {
    id: 'jpg',
    label: 'JPG',
    ext: 'jpg',
    category: 'image',
    supportsAlpha: false,
    supportsQuality: true,
    description: 'Standard photo format (solid backdrop)',
  },
  {
    id: 'svg',
    label: 'SVG',
    ext: 'svg',
    category: 'image',
    supportsAlpha: true,
    supportsQuality: false,
    description: 'Scalable vector cutout markup',
  },
  {
    id: 'gif',
    label: 'GIF',
    ext: 'gif',
    category: 'video',
    supportsAlpha: true,
    supportsQuality: false,
    description: 'Looping animated GIF89a (all browsers)',
  },
  {
    id: 'mp4',
    label: 'MP4',
    ext: 'mp4',
    category: 'video',
    supportsAlpha: false,
    supportsQuality: false,
    description: 'H.264 / MP4 video clip',
  },
  {
    id: 'mov',
    label: 'MOV',
    ext: 'mov',
    category: 'video',
    supportsAlpha: false,
    supportsQuality: false,
    description: 'QuickTime / MOV video clip',
  },
  {
    id: 'webm',
    label: 'WebM',
    ext: 'webm',
    category: 'video',
    supportsAlpha: false,
    supportsQuality: false,
    description: 'Lightweight VP9 / WebM video',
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

  // Fallback to WebM if browser doesn't support MP4/MOV muxing natively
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

function drawExportFrame(
  outCanvas: HTMLCanvasElement,
  layer: ComputedSnipLayer,
  view: WorkspaceView,
  settings: SnipSettings,
  manualStrokes: ManualStroke[],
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

  const useSolidBg = !allowTransparency || includeBackdrop;

  if (view === 'animate' && animation) {
    const frame = evaluateMotionFrame(animation, normalizedTime);
    const scratch = document.createElement('canvas');
    scratch.width = width;
    scratch.height = height;
    renderAnimatedStageCanvas(scratch, layer, exportSettings, frame, {
      motionTrail: animation.fxMotionTrail,
    });
    if (useSolidBg && !allowTransparency) {
      drawBackdrop(ctx, width, height, solidFallback, layer.bgCanvas, layer.palette);
    }
    ctx.drawImage(scratch, 0, 0);
    return;
  }

  if (useSolidBg && !allowTransparency) {
    drawBackdrop(ctx, width, height, solidFallback, layer.bgCanvas, layer.palette);
  }

  if (settings.layer3Visible && layer.layer3Canvas) {
    const stageSettings: SnipSettings = {
      ...exportSettings,
      backdrop: includeBackdrop ? solidFallback : 'checker',
    };
    renderStageCanvas(outCanvas, layer, view, stageSettings, { manualStrokes });
    return;
  }

  if (includeBackdrop) {
    drawBackdrop(ctx, width, height, solidFallback, layer.bgCanvas, layer.palette);
  } else if (!allowTransparency) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }

  ctx.drawImage(layer.cutoutCanvas, 0, 0);
}

export async function exportRasterBlob(
  layer: ComputedSnipLayer,
  view: WorkspaceView,
  settings: SnipSettings,
  manualStrokes: ManualStroke[],
  format: 'png' | 'webp' | 'jpg',
  includeBackdrop: boolean,
  quality: number
): Promise<Blob> {
  const out = document.createElement('canvas');
  const allowAlpha = format !== 'jpg';
  drawExportFrame(out, layer, view, settings, manualStrokes, includeBackdrop, allowAlpha);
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

export async function exportAnimatedGif(options: {
  layer: ComputedSnipLayer;
  view: WorkspaceView;
  settings: SnipSettings;
  manualStrokes: ManualStroke[];
  animation?: AnimationConfig;
  includeBackdrop: boolean;
  durationSec: number;
  fps: number;
  onUpdateLiveMedia?: (layer: ComputedSnipLayer, nowMs: number) => void;
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
}): Promise<Blob> {
  const {
    layer,
    view,
    settings,
    manualStrokes,
    animation,
    includeBackdrop,
    durationSec,
    fps,
    onUpdateLiveMedia,
    onProgress,
    signal,
  } = options;

  const safeFps = Math.max(4, Math.min(30, Math.round(fps)));
  const totalFrames = Math.max(2, Math.min(90, Math.round(durationSec * safeFps)));
  const frameDelayMs = Math.max(20, Math.round(1000 / safeFps));

  // Keep GIF pixel dimensions crisp yet fast to encode in JS
  const maxGifSide = 720;
  const scaleDown = Math.min(1, maxGifSide / Math.max(layer.width, layer.height));
  const gw = Math.max(16, Math.round(layer.width * scaleDown));
  const gh = Math.max(16, Math.round(layer.height * scaleDown));

  const fullCanvas = document.createElement('canvas');
  fullCanvas.width = layer.width;
  fullCanvas.height = layer.height;

  const gifCanvas = document.createElement('canvas');
  gifCanvas.width = gw;
  gifCanvas.height = gh;
  const gCtx = gifCanvas.getContext('2d', { willReadFrequently: true })!;

  const gif = GIFEncoder();
  const baseNow = performance.now();

  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) {
      throw new Error('Export cancelled.');
    }

    const simMs = baseNow + i * frameDelayMs;
    if (onUpdateLiveMedia) {
      onUpdateLiveMedia(layer, simMs);
    }

    const normT =
      view === 'animate' && animation
        ? resolveLoopTime((i * frameDelayMs) / 1000, Math.max(0.25, durationSec), animation.loopMode)
        : i / Math.max(1, totalFrames - 1);

    drawExportFrame(
      fullCanvas,
      layer,
      view,
      settings,
      manualStrokes,
      includeBackdrop,
      !includeBackdrop,
      animation,
      normT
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
      delay: frameDelayMs,
      repeat: 0,
      transparent: transparentIndex >= 0,
      transparentIndex: transparentIndex >= 0 ? transparentIndex : 0,
      dispose: transparentIndex >= 0 ? 2 : 1,
    });

    onProgress?.((i + 1) / totalFrames);
    // Yield to browser UI thread so progress bar updates smoothly
    await waitMs(0);
  }

  gif.finish();
  return new Blob([gif.bytes() as BlobPart], { type: 'image/gif' });
}

export async function exportVideoClip(options: {
  layer: ComputedSnipLayer;
  view: WorkspaceView;
  settings: SnipSettings;
  manualStrokes: ManualStroke[];
  animation?: AnimationConfig;
  format: 'mp4' | 'mov' | 'webm';
  includeBackdrop: boolean;
  durationSec: number;
  fps: number;
  onUpdateLiveMedia?: (layer: ComputedSnipLayer, nowMs: number) => void;
  onProgress?: (ratio: number) => void;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; mimeChoice: VideoMimeChoice }> {
  const {
    layer,
    view,
    settings,
    manualStrokes,
    animation,
    format,
    includeBackdrop,
    durationSec,
    fps,
    onUpdateLiveMedia,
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
  // Ensure even dimensions for H.264 / MP4 encoders
  outCanvas.width = Math.max(2, layer.width - (layer.width % 2));
  outCanvas.height = Math.max(2, layer.height - (layer.height % 2));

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
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeChoice.mimeType }));
    };
    recorder.onerror = () => {
      reject(new Error('Video encoder encountered an error.'));
    };
  });

  const safeDurMs = Math.max(500, Math.round(durationSec * 1000));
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
      const ratio = Math.min(1, elapsed / safeDurMs);
      if (onUpdateLiveMedia) {
        onUpdateLiveMedia(layer, now);
      }

      const normT =
        view === 'animate' && animation
          ? resolveLoopTime(elapsed / 1000, Math.max(0.25, durationSec), animation.loopMode)
          : ratio;

      drawExportFrame(
        outCanvas,
        layer,
        view,
        settings,
        manualStrokes,
        includeBackdrop,
        false,
        animation,
        normT
      );

      onProgress?.(ratio);

      if (elapsed >= safeDurMs) {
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
