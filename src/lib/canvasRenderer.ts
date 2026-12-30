import { getFontSpec } from './fonts';
import {
  applyBurnInComposite,
  applyContrast,
  applyFeatherMask,
  buildVectorSvg,
  computeContourMask,
  computeFillRect,
  computeGradientEndpoints,
  computeMaskCoverage,
  computeOverlayBounds,
  computePerspectiveRowParams,
  computeStencilMask,
  deriveDeepNegativeColor,
  extractImagePalette,
  formatAspectRatio,
  formatWordCase,
  generateHalftoneDots,
  generateSingleLoopRibbonPath,
  hexToRgba,
  parseHexColor,
  rgbaToLuminance,
} from './snipEngine';
import {
  computeBoundedSlices,
  computeSplitSlices,
  resolveCanvasDimensions,
  type StackLayer,
} from './layerEngine';
import { getDrawableDimensions } from './mediaManager';
import type { EvaluatedMotionFrame } from './animationEngine';
import type {
  BackdropMode,
  FillFitMode,
  HalftoneDot,
  ManualStroke,
  Point,
  RgbColor,
  SampledPalette,
  SnipSettings,
  SnipStats,
  WorkspaceView,
} from './types';

export { getFontSpec };

export interface ResolvedLayerSource {
  layer: StackLayer;
  drawable: CanvasImageSource;
  isAnimated?: boolean;
}

export interface ComputedSnipLayer {
  width: number;
  height: number;
  cutoutCanvas: HTMLCanvasElement;
  bgCanvas: HTMLCanvasElement;
  layer3Canvas: HTMLCanvasElement | null;
  designCanvas: HTMLCanvasElement;
  overlayBounds: { cx: number; cy: number; w: number; h: number };
  maskBuffer: Uint8Array | null;
  ribbonPath: Point[] | null;
  halftoneDots: HalftoneDot[] | null;
  palette: SampledPalette;
  stats: SnipStats;
  /** Optional cached alpha mask canvas for fast live GIF/video recompositing */
  cutoutMaskCanvas: HTMLCanvasElement | null;
}

const MAX_WORKING_SIDE = 720;

/** Lightweight in-memory image cache so History switching and Undo/Redo are instant */
const imageCache = new Map<string, Promise<HTMLImageElement>>();

export function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  const existing = imageCache.get(url);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      imageCache.delete(url);
      reject(new Error(`Could not load image: ${url}`));
    };
    img.src = url;
  });

  imageCache.set(url, promise);
  return promise;
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c;
}

function getCtx(canvas: HTMLCanvasElement, readFreq = false): CanvasRenderingContext2D {
  return canvas.getContext('2d', readFreq ? { willReadFrequently: true } : undefined)!;
}

export function getWorkingSize(
  naturalW: number,
  naturalH: number,
  maxSide = MAX_WORKING_SIDE
): { width: number; height: number } {
  const w = Math.max(1, naturalW);
  const h = Math.max(1, naturalH);
  const largest = Math.max(w, h);
  if (largest <= maxSide) {
    return { width: Math.round(w), height: Math.round(h) };
  }
  const scale = maxSide / largest;
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

function drawFittedSource(
  ctx: CanvasRenderingContext2D,
  src: CanvasImageSource,
  width: number,
  height: number,
  fit: FillFitMode,
  scale: number,
  offsetX: number,
  offsetY: number
): void {
  const { width: srcW, height: srcH } = getDrawableDimensions(src);
  const rect = computeFillRect(width, height, srcW, srcH, fit, scale, offsetX, offsetY);

  if (fit === 'tile') {
    const tileW = Math.max(12, rect.w);
    const tileH = Math.max(12, rect.h);
    const startX = ((rect.x % tileW) + tileW) % tileW - tileW;
    const startY = ((rect.y % tileH) + tileH) % tileH - tileH;
    for (let y = startY; y < height + tileH; y += tileH) {
      for (let x = startX; x < width + tileW; x += tileW) {
        ctx.drawImage(src, x, y, tileW, tileH);
      }
    }
  } else {
    ctx.drawImage(src, rect.x, rect.y, rect.w, rect.h);
  }
}

/**
 * Draw 1 or more layers sharing a slot, slicing equally left-to-right when count > 1.
 * When horizontalBounds is provided (e.g. Layer 3 Inside text/shape cutout), the slices divide
 * that exact visual span so every layer gets equal visible representation!
 */
export function renderSlotLayersToCanvas(
  canvas: HTMLCanvasElement,
  sources: ResolvedLayerSource[],
  width: number,
  height: number,
  options?: {
    filter?: string;
    horizontalBounds?: { xStart: number; xEnd: number } | null;
    applyOpacity?: boolean;
  }
): void {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = Math.max(1, Math.round(width));
    canvas.height = Math.max(1, Math.round(height));
  }
  const ctx = getCtx(canvas);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (sources.length === 0) return;

  const filter = options?.filter ?? 'none';
  ctx.filter = filter;

  if (sources.length === 1) {
    const { layer, drawable } = sources[0];
    ctx.save();
    if (options?.applyOpacity !== false) {
      ctx.globalAlpha = Math.max(0.05, Math.min(1, layer.opacity));
    }
    drawFittedSource(ctx, drawable, width, height, layer.fit, layer.scale, layer.offsetX, layer.offsetY);
    ctx.restore();
    ctx.filter = 'none';
    return;
  }

  const slices = options?.horizontalBounds
    ? computeBoundedSlices(sources.length, options.horizontalBounds.xStart, options.horizontalBounds.xEnd, height)
    : computeSplitSlices(sources.length, width, height);

  // If slices are bounded inside a cutout, extend outermost edges to canvas borders so
  // slightly wider strokes/shadows never leave empty gaps.
  sources.forEach(({ layer, drawable }, idx) => {
    const sl = slices[idx];
    const clipX = options?.horizontalBounds && idx === 0 ? 0 : sl.x;
    const clipRight =
      options?.horizontalBounds && idx === sources.length - 1 ? width : sl.x + sl.w;
    const clipW = Math.max(1, clipRight - clipX);

    ctx.save();
    ctx.beginPath();
    ctx.rect(clipX, 0, clipW, height);
    ctx.clip();
    if (options?.applyOpacity !== false) {
      ctx.globalAlpha = Math.max(0.05, Math.min(1, layer.opacity));
    }
    // Draw media centered/fitted inside its slice or across full frame when tiling
    if (layer.fit === 'tile') {
      drawFittedSource(ctx, drawable, width, height, layer.fit, layer.scale, layer.offsetX, layer.offsetY);
    } else {
      ctx.translate(sl.x, 0);
      drawFittedSource(ctx, drawable, sl.w, height, layer.fit, layer.scale, layer.offsetX, layer.offsetY);
    }
    ctx.restore();
  });

  ctx.filter = 'none';
}

/**
 * Hardware-accelerated CSS filter string for global Saturation, Hue, Blur, and Brightness.
 */
function buildFilterString(settings: SnipSettings, includeBlur = true): string {
  const parts: string[] = [];
  if (Math.abs(settings.adjSaturation - 1) > 0.02) {
    parts.push(`saturate(${Math.max(0, settings.adjSaturation).toFixed(2)})`);
  }
  if (Math.abs(settings.adjHue) > 0.5) {
    parts.push(`hue-rotate(${Math.round(settings.adjHue)}deg)`);
  }
  if (includeBlur && settings.adjBlur > 0.1) {
    parts.push(`blur(${settings.adjBlur.toFixed(1)}px)`);
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

/** Palette cache keyed by image source + size so palette extraction doesn't rerun on slider drags */
const paletteCache = new WeakMap<object, SampledPalette>();

function getOrExtractPalette(src: CanvasImageSource | null): SampledPalette {
  if (!src) {
    return {
      dark: { r: 20, g: 24, b: 22 },
      darkHex: '#141816',
      light: { r: 244, g: 245, b: 243 },
      lightHex: '#f4f5f3',
      accent: { r: 22, g: 101, b: 52 },
      accentHex: '#166534',
      mid: { r: 120, g: 130, b: 124 },
      midHex: '#78827c',
    };
  }
  const cached = paletteCache.get(src as object);
  if (cached) return cached;

  const { width: rawW, height: rawH } = getDrawableDimensions(src);
  const sw = Math.min(160, rawW || 160);
  const sh = Math.min(160, rawH || 160);
  const tiny = createCanvas(sw, sh);
  const tCtx = getCtx(tiny, true);
  try {
    tCtx.drawImage(src, 0, 0, sw, sh);
    const palette = extractImagePalette(tCtx.getImageData(0, 0, sw, sh).data, sw, sh);
    if (typeof HTMLVideoElement === 'undefined' || !(src instanceof HTMLVideoElement)) {
      paletteCache.set(src as object, palette);
    }
    return palette;
  } catch {
    return {
      dark: { r: 16, g: 24, b: 20 },
      darkHex: '#101814',
      light: { r: 220, g: 235, b: 210 },
      lightHex: '#dcebd2',
      accent: { r: 44, g: 138, b: 36 },
      accentHex: '#2c8a24',
      mid: { r: 110, g: 132, b: 118 },
      midHex: '#6e8476',
    };
  }
}

export function renderBackgroundCanvas(
  bgSource: CanvasImageSource | null,
  width: number,
  height: number,
  settings: SnipSettings,
  bgSources?: ResolvedLayerSource[]
): HTMLCanvasElement {
  const canvas = createCanvas(width, height);
  if (bgSources && bgSources.length > 0) {
    renderSlotLayersToCanvas(canvas, bgSources, width, height, {
      filter: buildFilterString(settings, true),
      applyOpacity: true,
    });
    return canvas;
  }
  if (!bgSource) {
    return canvas;
  }
  const ctx = getCtx(canvas, true);
  ctx.filter = buildFilterString(settings, true);
  drawFittedSource(
    ctx,
    bgSource,
    width,
    height,
    settings.fillFit,
    settings.fillScale,
    settings.fillOffsetX,
    settings.fillOffsetY
  );
  ctx.filter = 'none';
  return canvas;
}

/**
 * Render the rasterized overlay layer (image OR text) positioned with translate/scale/rotate/skew.
 * Also returns a GPU-friendly transparent `glyphAlphaCanvas` for Word mode so zero pixel loops are needed!
 */
export function renderTransformedOverlay(
  designImage: HTMLImageElement | null,
  width: number,
  height: number,
  view: WorkspaceView,
  settings: SnipSettings
): {
  canvas: HTMLCanvasElement;
  alphaMaskCanvas: HTMLCanvasElement | null;
  bounds: { cx: number; cy: number; w: number; h: number };
} {
  const effectiveView = view === 'animate' ? settings.animateSource : view;
  if (effectiveView === 'word') {
    const rawText = (settings.wordText || 'OVERWATCH').trim() || 'OVERWATCH';
    const casedText = formatWordCase(rawText, settings.wordCase);
    const lines = casedText.split('\n').map((l) => l.trim()).filter(Boolean);
    const safeLines = lines.length ? lines : ['OVERWATCH'];

    const fontSpec = getFontSpec(settings.wordFont);
    const italicPrefix = settings.wordItalic && fontSpec.hasItalic ? 'italic ' : '';
    const buildFont = (size: number) => `${italicPrefix}${fontSpec.weight} ${size}px ${fontSpec.family}`;

    const isVerticalRot = Math.abs(Math.abs(settings.transform.rotation) - 90) < 28;
    const refSpan = isVerticalRot ? height : width;
    const crossSpan = isVerticalRot ? width : height;

    const maxLineW = refSpan * 0.9;
    const maxBlockH = crossSpan * settings.wordSize;
    let fontSize = Math.min(crossSpan * 0.92, refSpan * 0.65);
    const longest = safeLines.reduce((a, b) => (a.length >= b.length ? a : b), '');

    const measureCanvas = createCanvas(4, 4);
    const mCtx = getCtx(measureCanvas);

    const measureWithSpacing = (
      targetCtx: CanvasRenderingContext2D,
      line: string,
      size: number,
      spacing: number
    ) => {
      const base = targetCtx.measureText(line).width;
      return base + Math.max(0, line.length - 1) * size * spacing;
    };

    const drawLineSpaced = (
      targetCtx: CanvasRenderingContext2D,
      line: string,
      y: number,
      size: number,
      spacing: number,
      lineWidth: number,
      strokeMode: 'none' | 'add' | 'erase',
      maxWidth: number
    ) => {
      const lineW = measureWithSpacing(targetCtx, line, size, spacing);
      const startX =
        settings.wordAlign === 'left'
          ? -maxWidth * 0.5
          : settings.wordAlign === 'right'
            ? maxWidth * 0.5 - lineW
            : -lineW * 0.5;

      const drawGlyph = (ch: string, x: number) => {
        if (strokeMode === 'erase') {
          targetCtx.lineWidth = lineWidth;
          targetCtx.lineJoin = 'round';
          targetCtx.lineCap = 'round';
          targetCtx.strokeText(ch, x, y);
        } else if (strokeMode === 'add') {
          targetCtx.lineWidth = lineWidth;
          targetCtx.lineJoin = 'round';
          targetCtx.lineCap = 'round';
          targetCtx.strokeText(ch, x, y);
          targetCtx.fillText(ch, x, y);
        } else {
          targetCtx.fillText(ch, x, y);
        }
      };

      if (Math.abs(spacing) < 0.004 || line.length <= 1) {
        const alignCenterX =
          settings.wordAlign === 'left'
            ? -maxWidth * 0.5
            : settings.wordAlign === 'right'
              ? maxWidth * 0.5
              : 0;
        targetCtx.textAlign = settings.wordAlign;
        drawGlyph(line, alignCenterX);
        targetCtx.textAlign = 'center';
      } else {
        const chars = Array.from(line);
        const charWidths = chars.map((ch) => targetCtx.measureText(ch).width);
        const extra = size * spacing;
        let cursor = startX;
        targetCtx.textAlign = 'left';
        for (let ci = 0; ci < chars.length; ci++) {
          drawGlyph(chars[ci], cursor);
          cursor += charWidths[ci] + extra;
        }
        targetCtx.textAlign = 'center';
      }
    };

    mCtx.font = buildFont(fontSize);
    const lineMult = Math.max(0.8, Math.min(1.8, settings.wordLineHeight || 1.05));
    const rawW = Math.max(1, measureWithSpacing(mCtx, longest, fontSize, settings.wordSpacing));
    const rawH = fontSize * lineMult * safeLines.length;
    const fitScale = Math.min(maxLineW / rawW, maxBlockH / rawH, 2.5);
    fontSize = Math.max(16, fontSize * fitScale);
    const finalLineH = fontSize * lineMult;
    mCtx.font = buildFont(fontSize);
    const totalH = finalLineH * safeLines.length;
    const boxW = Math.max(48, measureWithSpacing(mCtx, longest, fontSize, settings.wordSpacing));

    const pad = Math.ceil(fontSize * 0.45 + 16);
    const glyphCanvas = createCanvas(boxW + pad * 2, totalH + pad * 2);
    const gCtx = getCtx(glyphCanvas);
    gCtx.translate(glyphCanvas.width * 0.5, glyphCanvas.height * 0.5);
    gCtx.font = buildFont(fontSize);
    gCtx.fillStyle = '#000000';
    gCtx.strokeStyle = '#000000';
    gCtx.textBaseline = 'middle';

    const startY = -totalH * 0.5 + finalLineH * 0.5;
    const strokeWeight = settings.wordStrokeWeight || 0;
    const strokePx = Math.abs(strokeWeight) * fontSize;

    safeLines.forEach((line, lineIdx) => {
      drawLineSpaced(
        gCtx,
        line,
        startY + lineIdx * finalLineH,
        fontSize,
        settings.wordSpacing,
        strokeWeight > 0.002 ? strokePx : 0,
        strokeWeight > 0.002 ? 'add' : 'none',
        boxW
      );
    });

    if (strokeWeight < -0.002) {
      gCtx.save();
      gCtx.globalCompositeOperation = 'destination-out';
      gCtx.strokeStyle = '#000000';
      safeLines.forEach((line, lineIdx) => {
        drawLineSpaced(
          gCtx,
          line,
          startY + lineIdx * finalLineH,
          fontSize,
          settings.wordSpacing,
          strokePx,
          'erase',
          boxW
        );
      });
      gCtx.restore();
    }

    const flatMaskCanvas = createCanvas(width, height);
    const fmCtx = getCtx(flatMaskCanvas);
    // Synthetic subtle skew if italic is toggled on a font without native italic face
    const extraItalicSkew = settings.wordItalic && !fontSpec.hasItalic ? -11 : 0;
    const skewRad = (((settings.wordSkewX || 0) + extraItalicSkew) * Math.PI) / 180;
    const bounds = {
      cx: settings.transform.x * width,
      cy: settings.transform.y * height,
      w: boxW * settings.transform.scale,
      h: totalH * settings.transform.scale,
    };

    fmCtx.save();
    fmCtx.translate(bounds.cx, bounds.cy);
    fmCtx.rotate((settings.transform.rotation * Math.PI) / 180);
    fmCtx.transform(1, 0, Math.tan(skewRad), 1, 0, 0);
    fmCtx.scale(
      (settings.transform.flipX ? -1 : 1) * settings.transform.scale,
      settings.transform.scale
    );
    fmCtx.drawImage(glyphCanvas, -glyphCanvas.width * 0.5, -glyphCanvas.height * 0.5);
    fmCtx.restore();

    const tilt = Math.max(0, Math.min(1, settings.wordFloorTilt || 0));
    const alphaMaskCanvas = tilt > 0.02 ? createCanvas(width, height) : flatMaskCanvas;
    if (tilt > 0.02) {
      const wCtx = getCtx(alphaMaskCanvas);
      const minY = Math.max(0, Math.floor(bounds.cy - Math.max(bounds.w, bounds.h) * 0.72));
      const maxY = Math.min(height - 1, Math.ceil(bounds.cy + Math.max(bounds.w, bounds.h) * 0.72));
      const spanY = Math.max(1, maxY - minY);
      const anchorX = bounds.cx;
      const strip = 2;
      for (let y = minY; y <= maxY; y += strip) {
        const yFrac = (y - minY) / spanY;
        const { scaleX } = computePerspectiveRowParams(yFrac, tilt);
        const destW = width * scaleX;
        const destX = anchorX - anchorX * scaleX;
        wCtx.drawImage(flatMaskCanvas, 0, y, width, strip, destX, y, destW, strip);
      }
    }

    // GPU composite white + glyphs for split compare preview (zero CPU pixel loop!)
    const whiteCanvas = createCanvas(width, height);
    const wOut = getCtx(whiteCanvas);
    wOut.fillStyle = '#ffffff';
    wOut.fillRect(0, 0, width, height);
    wOut.drawImage(alphaMaskCanvas, 0, 0);

    return { canvas: whiteCanvas, alphaMaskCanvas, bounds };
  }

  const canvas = createCanvas(width, height);
  const ctx = getCtx(canvas, true);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  if (!designImage) {
    return {
      canvas,
      alphaMaskCanvas: null,
      bounds: { cx: width * 0.5, cy: height * 0.5, w: width * 0.5, h: height * 0.5 },
    };
  }

  const bounds = computeOverlayBounds(
    width,
    height,
    designImage.naturalWidth || designImage.width,
    designImage.naturalHeight || designImage.height,
    settings.transform
  );

  ctx.save();
  ctx.translate(bounds.cx, bounds.cy);
  ctx.rotate((settings.transform.rotation * Math.PI) / 180);
  if (settings.transform.flipX) ctx.scale(-1, 1);
  ctx.drawImage(designImage, -bounds.w * 0.5, -bounds.h * 0.5, bounds.w, bounds.h);
  ctx.restore();

  return { canvas, alphaMaskCanvas: null, bounds };
}

function tracePointsOnContext(
  ctx: CanvasRenderingContext2D,
  pts: Point[],
  closed = true
): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  if (closed && pts.length > 2) ctx.closePath();
}

/** Smooth quadratic curve stroke rendering for Manual Freehand Draw */
export function drawSmoothStroke(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  color: string,
  size: number,
  opacity: number,
  eraser = false
): void {
  if (points.length === 0) return;
  ctx.save();
  ctx.globalCompositeOperation = eraser ? 'destination-out' : 'source-over';
  ctx.globalAlpha = Math.max(0.05, Math.min(1, opacity));
  ctx.strokeStyle = eraser ? '#000000' : color;
  ctx.fillStyle = eraser ? '#000000' : color;
  ctx.lineWidth = Math.max(1, size);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(points[0].x, points[0].y, size * 0.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length - 1; i++) {
      const mx = (points[i].x + points[i + 1].x) * 0.5;
      const my = (points[i].y + points[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(points[i].x, points[i].y, mx, my);
    }
    const last = points[points.length - 1];
    ctx.lineTo(last.x, last.y);
    ctx.stroke();
  }
  ctx.restore();
}

function applySculptedShading(
  cutoutCtx: CanvasRenderingContext2D,
  lum: Float32Array,
  width: number,
  height: number,
  depth: number,
  invert: boolean
): void {
  const img = cutoutCtx.getImageData(0, 0, width, height);
  const data = img.data;
  const strength = Math.max(0, Math.min(0.85, depth));

  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (data[o + 3] === 0) continue;
    let tone = lum[i] / 255;
    if (invert) tone = 1 - tone;
    const mult = 1 - strength * (1 - tone) * 1.15 + strength * tone * 0.22;
    data[o] = Math.min(255, Math.max(0, Math.round(data[o] * mult)));
    data[o + 1] = Math.min(255, Math.max(0, Math.round(data[o + 1] * mult)));
    data[o + 2] = Math.min(255, Math.max(0, Math.round(data[o + 2] * mult)));
  }
  cutoutCtx.putImageData(img, 0, 0);
}

/**
 * FAST GPU-stamped circular outline around any transparent cutout canvas!
 * Replaces the old O(W*H*R^2) nested pixel loop (270M ops) with ~16-24 hardware draws (< 2ms).
 */
function buildFastOutlineCanvas(
  sourceCanvas: HTMLCanvasElement,
  width: number,
  height: number,
  radius: number,
  colorHex: string,
  style: 'solid' | 'dashed' | 'double' | 'neon'
): HTMLCanvasElement {
  const r = Math.max(1, radius);
  const out = createCanvas(width, height);
  const ctx = getCtx(out);

  const stampRing = (ringRadius: number, color: string): HTMLCanvasElement => {
    const ring = createCanvas(width, height);
    const rCtx = getCtx(ring);
    const steps = Math.max(12, Math.min(24, Math.round(ringRadius * 2.2)));
    for (let s = 0; s < steps; s++) {
      const a = (s / steps) * Math.PI * 2;
      rCtx.drawImage(sourceCanvas, Math.cos(a) * ringRadius, Math.sin(a) * ringRadius);
    }
    rCtx.globalCompositeOperation = 'source-in';
    rCtx.fillStyle = color;
    rCtx.fillRect(0, 0, width, height);
    rCtx.globalCompositeOperation = 'source-over';
    return ring;
  };

  if (style === 'neon') {
    const core = stampRing(Math.max(1.5, r * 0.75), colorHex);
    ctx.save();
    ctx.shadowColor = colorHex;
    ctx.shadowBlur = Math.max(12, r * 3.8);
    ctx.drawImage(core, 0, 0);
    ctx.shadowBlur = Math.max(6, r * 1.8);
    ctx.drawImage(core, 0, 0);
    ctx.restore();
    const hotCore = stampRing(Math.max(1, r * 0.35), '#ffffff');
    ctx.save();
    ctx.globalAlpha = 0.75;
    ctx.drawImage(hotCore, 0, 0);
    ctx.restore();
  } else if (style === 'double') {
    const outer = stampRing(r + Math.max(3, r * 0.75), colorHex);
    const gap = stampRing(Math.max(1, r * 0.9), '#000000');
    const inner = stampRing(Math.max(1, r * 0.45), colorHex);
    ctx.drawImage(outer, 0, 0);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(gap, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(inner, 0, 0);
  } else {
    const ring = stampRing(r, colorHex);
    if (style === 'dashed') {
      const pattern = createCanvas(16, 16);
      const pCtx = getCtx(pattern);
      pCtx.fillStyle = '#000000';
      pCtx.beginPath();
      pCtx.moveTo(0, 0); pCtx.lineTo(8, 0); pCtx.lineTo(0, 8); pCtx.closePath(); pCtx.fill();
      pCtx.beginPath();
      pCtx.moveTo(16, 0); pCtx.lineTo(16, 8); pCtx.lineTo(8, 16); pCtx.lineTo(0, 16); pCtx.closePath(); pCtx.fill();
      const pat = ctx.createPattern(pattern, 'repeat');
      if (pat) {
        const rCtx = getCtx(ring);
        rCtx.globalCompositeOperation = 'destination-in';
        rCtx.fillStyle = pat;
        rCtx.fillRect(0, 0, width, height);
        rCtx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.drawImage(ring, 0, 0);
  }

  return out;
}

function toCompositeOp(finish: SnipSettings['finish']): GlobalCompositeOperation | null {
  switch (finish) {
    case 'multiply':
      return 'multiply';
    case 'overlay':
      return 'overlay';
    case 'soft-light':
      return 'soft-light';
    case 'hard-light':
      return 'hard-light';
    case 'color-dodge':
      return 'color-dodge';
    case 'screen':
      return 'screen';
    case 'difference':
      return 'difference';
    case 'exclusion':
      return 'exclusion';
    default:
      return null;
  }
}

/** Fast duotone color ramp remapping luminance inside the cutout between dark shadow and bright accent. */
function applyDuotoneFinish(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  darkRgb: RgbColor,
  lightRgb: RgbColor
): void {
  const img = ctx.getImageData(0, 0, width, height);
  const d = img.data;
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    if (d[o + 3] < 4) continue;
    const t = (0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2]) / 255;
    const c = t < 0.5 ? t * t * 2 : 1 - Math.pow(-2 * t + 2, 2) / 2;
    d[o] = Math.round(darkRgb.r + (lightRgb.r - darkRgb.r) * c);
    d[o + 1] = Math.round(darkRgb.g + (lightRgb.g - darkRgb.g) * c);
    d[o + 2] = Math.round(darkRgb.b + (lightRgb.b - darkRgb.b) * c);
  }
  ctx.putImageData(img, 0, 0);
}

/** Fast RGB chromatic aberration split along cutout edges. */
function applyChromaticFinish(
  canvas: HTMLCanvasElement,
  offsetPx = 4.5
): void {
  const { width, height } = canvas;
  const copy = createCanvas(width, height);
  getCtx(copy).drawImage(canvas, 0, 0);

  const tintChannel = (color: string) => {
    const c = createCanvas(width, height);
    const t = getCtx(c);
    t.drawImage(copy, 0, 0);
    t.globalCompositeOperation = 'source-in';
    t.fillStyle = color;
    t.fillRect(0, 0, width, height);
    t.globalCompositeOperation = 'source-over';
    return c;
  };

  const red = tintChannel('#ff2a5f');
  const cyan = tintChannel('#00e5ff');
  const ctx = getCtx(canvas);
  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.globalAlpha = 0.78;
  ctx.drawImage(red, -offsetPx, 0);
  ctx.drawImage(cyan, offsetPx, 0);
  ctx.restore();
  ctx.drawImage(copy, 0, 0);
}

/** Stylized comic/editorial halftone dot matrix punch masked directly onto the cutout. */
function applyHalftoneCutFinish(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number
): void {
  const step = Math.max(6, Math.round(Math.min(width, height) / 52));
  const pattern = createCanvas(step, step);
  const pCtx = getCtx(pattern);
  pCtx.fillStyle = '#000000';
  pCtx.beginPath();
  pCtx.arc(step * 0.5, step * 0.5, step * 0.42, 0, Math.PI * 2);
  pCtx.fill();
  const pat = ctx.createPattern(pattern, 'repeat');
  if (!pat) return;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = pat;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

function applyBrightnessOffset(lum: Float32Array, brightness: number): Float32Array {
  if (Math.abs(brightness) < 0.5) return lum;
  const out = new Float32Array(lum.length);
  for (let i = 0; i < lum.length; i++) {
    const v = lum[i] + brightness * 1.4;
    out[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  return out;
}

/**
 * Draw optional linear gradient overlay clipped to the given canvas's alpha channel.
 */
function applyGradientOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  settings: SnipSettings
): void {
  if (!settings.gradientEnabled || settings.gradientOpacity <= 0.01) return;
  const { x0, y0, x1, y1 } = computeGradientEndpoints(width, height, settings.gradientAngle);
  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  grad.addColorStop(0, settings.gradientColorA);
  grad.addColorStop(1, settings.gradientColorB);
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha = settings.gradientOpacity;
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();
}

/**
 * Master high-speed cutout & 3-layer composite engine.
 */
export function computeSnipLayer(options: {
  designImage: HTMLImageElement | null;
  bgImage: CanvasImageSource | null;
  layer3Image?: CanvasImageSource | null;
  bgSources?: ResolvedLayerSource[];
  layer3Sources?: ResolvedLayerSource[];
  view: WorkspaceView;
  settings: SnipSettings;
  manualStrokes: ManualStroke[];
  scaleMultiplier?: number;
}): ComputedSnipLayer {
  const {
    designImage,
    bgImage,
    layer3Image = null,
    bgSources,
    layer3Sources,
    view,
    settings,
    manualStrokes,
  } = options;
  const effectiveView: WorkspaceView = view === 'animate' ? settings.animateSource : view;
  const bgDims = bgImage ? getDrawableDimensions(bgImage) : { width: 738, height: 414 };
  const bgNaturalW = bgDims.width || 738;
  const bgNaturalH = bgDims.height || 414;
  const designNaturalW = designImage ? designImage.naturalWidth || designImage.width : bgNaturalW;
  const designNaturalH = designImage ? designImage.naturalHeight || designImage.height : bgNaturalH;

  const useBackgroundFrame =
    effectiveView === 'word' || effectiveView === 'manual' || settings.frameMode === 'background';
  const fallbackW = useBackgroundFrame ? bgNaturalW : designNaturalW;
  const fallbackH = useBackgroundFrame ? bgNaturalH : designNaturalH;

  const workingCap = effectiveView === 'word' ? 960 : 720;
  const resolved = resolveCanvasDimensions(
    fallbackW,
    fallbackH,
    settings.canvasWidth,
    settings.canvasHeight,
    workingCap
  );

  const scaleMult = options.scaleMultiplier && options.scaleMultiplier > 1 ? options.scaleMultiplier : 1;
  const width = Math.min(2400, Math.round(resolved.width * scaleMult));
  const height = Math.min(2400, Math.round(resolved.height * scaleMult));

  const palette = getOrExtractPalette(bgImage);
  const bgCanvas = renderBackgroundCanvas(bgImage, width, height, settings, bgSources);

  // Pre-render overlay bounds so Layer 3 Inside slicing can cut cleanly across the visual text/shape space
  const {
    canvas: designCanvas,
    alphaMaskCanvas,
    bounds: overlayBounds,
  } = view === 'manual'
    ? {
        canvas: createCanvas(width, height),
        alphaMaskCanvas: null,
        bounds: { cx: width * 0.5, cy: height * 0.5, w: width, h: height },
      }
    : renderTransformedOverlay(designImage, width, height, view, settings);

  // Build Layer 3 canvas if any layer3Sources are visible OR legacy layer3Image is active
  const hasLayer3Sources = Boolean(layer3Sources && layer3Sources.length > 0);
  const layer3Active = hasLayer3Sources || Boolean(settings.layer3Visible && layer3Image);
  let layer3Canvas: HTMLCanvasElement | null = null;
  if (layer3Active) {
    layer3Canvas = createCanvas(width, height);
    if (hasLayer3Sources && layer3Sources) {
      const horizBounds =
        settings.layer3Target === 'inside' && view !== 'manual' && overlayBounds.w > 24
          ? {
              xStart: Math.max(0, overlayBounds.cx - overlayBounds.w * 0.5),
              xEnd: Math.min(width, overlayBounds.cx + overlayBounds.w * 0.5),
            }
          : null;
      renderSlotLayersToCanvas(layer3Canvas, layer3Sources, width, height, {
        horizontalBounds: horizBounds,
        applyOpacity: true,
      });
    } else if (layer3Image) {
      const l3Ctx = getCtx(layer3Canvas);
      l3Ctx.globalAlpha = Math.max(0.05, Math.min(1, settings.layer3Opacity));
      drawFittedSource(
        l3Ctx,
        layer3Image,
        width,
        height,
        settings.layer3Fit,
        settings.layer3Scale,
        0,
        0
      );
      l3Ctx.globalAlpha = 1;
    }
  }

  // Decide which source image fills the INSIDE of the cutout vs stays OUTSIDE
  const useLayer3Inside = Boolean(layer3Canvas && settings.layer3Target === 'inside');
  const insideFillCanvas = useLayer3Inside && layer3Canvas ? layer3Canvas : bgCanvas;

  const cutoutCanvas = createCanvas(width, height);
  const cutoutCtx = getCtx(cutoutCanvas, true);

  // Fast dedicated path for clean Freehand / Lasso Manual Draw (NO overlay image!)
  if (view === 'manual') {
    const emptyDesign = createCanvas(width, height);
    const cutoutStrokes = manualStrokes.filter((s) => s.kind === 'cutout');
    const drawStrokes = manualStrokes.filter((s) => s.kind === 'draw');

    let vertexCount = 0;
    let coveragePct = 0;

    if (cutoutStrokes.length > 0) {
      const maskCanvas = createCanvas(width, height);
      const mCtx = getCtx(maskCanvas);
      for (const stroke of cutoutStrokes) {
        if (stroke.points.length < 3) continue;
        mCtx.save();
        mCtx.globalCompositeOperation =
          stroke.op === 'subtract' ? 'destination-out' : 'source-over';
        mCtx.fillStyle = '#000000';
        tracePointsOnContext(mCtx, stroke.points, true);
        mCtx.fill();
        mCtx.restore();
        vertexCount += stroke.points.length;
      }
      cutoutCtx.drawImage(insideFillCanvas, 0, 0);
      cutoutCtx.globalCompositeOperation = 'destination-in';
      cutoutCtx.drawImage(maskCanvas, 0, 0);
      cutoutCtx.globalCompositeOperation = 'source-over';
    }

    if (drawStrokes.length > 0) {
      for (const stroke of drawStrokes) {
        drawSmoothStroke(
          cutoutCtx,
          stroke.points,
          stroke.color ?? '#166534',
          stroke.size ?? 8,
          stroke.opacity ?? 1,
          stroke.eraser ?? false
        );
        vertexCount += stroke.points.length;
      }
    }

    return {
      width,
      height,
      cutoutCanvas,
      bgCanvas,
      layer3Canvas,
      designCanvas: emptyDesign,
      overlayBounds: { cx: width * 0.5, cy: height * 0.5, w: width, h: height },
      maskBuffer: null,
      ribbonPath: null,
      halftoneDots: null,
      palette,
      cutoutMaskCanvas: null,
      stats: {
        width,
        height,
        aspectLabel: formatAspectRatio(width, height),
        vertexCount,
        loopCount: manualStrokes.length,
        coveragePct,
        isSingleLoop: manualStrokes.length === 1,
      },
    };
  }

  let cutoutMaskCanvas: HTMLCanvasElement | null = null;

  let maskBuffer: Uint8Array | null = null;
  let ribbonPath: Point[] | null = null;
  let halftoneDots: HalftoneDot[] | null = null;
  let vertexCount = 0;
  let loopCount = 1;
  let isSingleLoop = false;
  let coveragePct = 0;

  // Hide-all fast exit
  if (!settings.backgroundVisible && !settings.overlayVisible) {
    return {
      width,
      height,
      cutoutCanvas,
      bgCanvas,
      layer3Canvas,
      designCanvas,
      overlayBounds,
      maskBuffer: null,
      ribbonPath: null,
      halftoneDots: null,
      palette,
      cutoutMaskCanvas: null,
      stats: {
        width,
        height,
        aspectLabel: formatAspectRatio(width, height),
        vertexCount: 0,
        loopCount: 0,
        coveragePct: 0,
        isSingleLoop: false,
      },
    };
  }

  // Layer visibility toggles
  if (!settings.overlayVisible) {
    if (settings.backgroundVisible) cutoutCtx.drawImage(bgCanvas, 0, 0);
  } else if (!settings.backgroundVisible) {
    cutoutCtx.drawImage(designCanvas, 0, 0);
  } else if (effectiveView === 'word' && alphaMaskCanvas) {
    // Ultra-fast GPU path for Word Snip!
    const maskCanvas = createCanvas(width, height);
    const mCtx = getCtx(maskCanvas);
    if (settings.invert) {
      mCtx.fillStyle = '#000000';
      mCtx.fillRect(0, 0, width, height);
      mCtx.globalCompositeOperation = 'destination-out';
      mCtx.drawImage(alphaMaskCanvas, 0, 0);
      mCtx.globalCompositeOperation = 'source-over';
    } else {
      mCtx.drawImage(alphaMaskCanvas, 0, 0);
    }
    cutoutMaskCanvas = maskCanvas;

    const compositeBlend = toCompositeOp(settings.finish);

    if (compositeBlend) {
      // Blend text over background (using chosen text fill color or white/black)
      cutoutCtx.drawImage(bgCanvas, 0, 0);
      cutoutCtx.save();
      cutoutCtx.globalCompositeOperation = compositeBlend;
      cutoutCtx.globalAlpha = settings.transform.opacity;
      const coloredMask = createCanvas(width, height);
      const cmCtx = getCtx(coloredMask);
      cmCtx.drawImage(maskCanvas, 0, 0);
      cmCtx.globalCompositeOperation = 'source-in';
      cmCtx.fillStyle = settings.wordFillMode === 'image' ? palette.accentHex : settings.wordColor;
      cmCtx.fillRect(0, 0, width, height);
      cutoutCtx.drawImage(coloredMask, 0, 0);
      cutoutCtx.restore();
    } else if (settings.finish === 'burn') {
      // Fast Burn-In text using sampled shadow color while keeping 1:1 bg intact
      const bgPixels = getCtx(bgCanvas, true).getImageData(0, 0, width, height).data;
      const mData = getCtx(maskCanvas, true).getImageData(0, 0, width, height).data;
      const mask = new Uint8Array(width * height);
      for (let i = 0; i < width * height; i++) mask[i] = mData[i * 4 + 3];
      maskBuffer = mask;

      const rawBurnColor: RgbColor =
        settings.backdrop === 'sampled-accent'
          ? palette.accent
          : settings.backdrop === 'sampled-light'
            ? palette.light
            : deriveDeepNegativeColor(palette.dark, 56);
      const highlightColor: RgbColor =
        settings.backdrop === 'sampled-light' ? palette.dark : palette.light;

      const burnedRgba = applyBurnInComposite(bgPixels, mask, palette, {
        strength: settings.shadowDepth * settings.transform.opacity,
        dualTone: settings.dualToneBurn,
        invert: false,
        burnColor: rawBurnColor,
        highlightColor,
      });
      const outImg = cutoutCtx.createImageData(width, height);
      outImg.data.set(burnedRgba);
      cutoutCtx.putImageData(outImg, 0, 0);
      coveragePct = computeMaskCoverage(mask);
    } else {
      // Crisp GPU Cutout (with optional Solid Recolor, Color Tint, Gradient Overlay, and Layer 3 Inside!)
      if (settings.wordFillMode === 'solid') {
        cutoutCtx.fillStyle = settings.wordColor;
        cutoutCtx.fillRect(0, 0, width, height);
      } else {
        cutoutCtx.drawImage(insideFillCanvas, 0, 0);
        if (settings.wordFillMode === 'tint') {
          cutoutCtx.save();
          cutoutCtx.globalAlpha = settings.wordTintStrength;
          cutoutCtx.fillStyle = settings.wordColor;
          cutoutCtx.fillRect(0, 0, width, height);
          cutoutCtx.restore();
        }
      }

      // Clip cleanly to exact anti-aliased glyph alpha
      cutoutCtx.globalCompositeOperation = 'destination-in';
      cutoutCtx.drawImage(maskCanvas, 0, 0);
      cutoutCtx.globalCompositeOperation = 'source-over';

      // Optional gradient overlay inside the letters
      applyGradientOverlay(cutoutCtx, width, height, settings);

      // Apply stylized cutout finishes cleanly on the clipped letters
      if (settings.finish === 'duotone') {
        const accent = parseHexColor(settings.wordColor) ?? palette.light;
        applyDuotoneFinish(cutoutCtx, width, height, palette.dark, accent);
      } else if (settings.finish === 'halftone-cut') {
        applyHalftoneCutFinish(cutoutCtx, width, height);
      } else if (settings.finish === 'chromatic') {
        applyChromaticFinish(cutoutCanvas, 4.5);
      }

      // Apply layer opacity
      if (settings.transform.opacity < 0.995) {
        const tmp = createCanvas(width, height);
        const tCtx = getCtx(tmp);
        tCtx.globalAlpha = settings.transform.opacity;
        tCtx.drawImage(cutoutCanvas, 0, 0);
        cutoutCtx.clearRect(0, 0, width, height);
        cutoutCtx.drawImage(tmp, 0, 0);
      }
    }

    // Fast outline & shadow (works on ANY Word Snip cutout!)
    if ((settings.wordOutlineEnabled || settings.wordShadowEnabled) && settings.finish !== 'burn') {
      const fgCanvas = createCanvas(width, height);
      getCtx(fgCanvas).drawImage(cutoutCanvas, 0, 0);
      cutoutCtx.clearRect(0, 0, width, height);

      if (settings.wordShadowEnabled) {
        cutoutCtx.save();
        cutoutCtx.shadowColor = hexToRgba(settings.wordShadowColor, settings.wordShadowOpacity);
        cutoutCtx.shadowBlur = Math.max(0, settings.wordShadowBlur);
        cutoutCtx.shadowOffsetX = settings.wordShadowOffsetX;
        cutoutCtx.shadowOffsetY = settings.wordShadowOffsetY;
        cutoutCtx.drawImage(fgCanvas, 0, 0);
        cutoutCtx.restore();
      }

      if (settings.wordOutlineEnabled && settings.wordOutlineWidth > 0) {
        const outlineCanvas = buildFastOutlineCanvas(
          fgCanvas,
          width,
          height,
          settings.wordOutlineWidth,
          settings.wordOutlineColor,
          settings.wordOutlineStyle
        );
        cutoutCtx.drawImage(outlineCanvas, 0, 0);
      }

      cutoutCtx.drawImage(fgCanvas, 0, 0);
    }

    const words = (settings.wordText || 'OVERWATCH').trim().replace(/\s+/g, '');
    loopCount = Math.max(1, words.length);
    isSingleLoop = loopCount === 1;
    vertexCount = words.length * 16;

    // Optional crimson snip outline around text mask
    if (settings.showOutline) {
      const mData = getCtx(maskCanvas, true).getImageData(0, 0, width, height).data;
      const mask = new Uint8Array(width * height);
      for (let i = 0; i < width * height; i++) mask[i] = mData[i * 4 + 3];
      drawMaskEdgeOutline(cutoutCtx, mask, width, height);
    }
  } else {
    // STUDIO MODE (Image / Shape overlay)
    const bgPixels = getCtx(insideFillCanvas, true).getImageData(0, 0, width, height).data;
    const designPixels = getCtx(designCanvas, true).getImageData(0, 0, width, height).data;
    const lumRaw = rgbaToLuminance(designPixels, width, height);
    const lum = applyBrightnessOffset(lumRaw, settings.brightness);

    const compositeBlend = toCompositeOp(settings.finish);

    if (compositeBlend) {
      cutoutCtx.drawImage(bgCanvas, 0, 0);
      const overlayFeathered = createCanvas(width, height);
      const ofCtx = getCtx(overlayFeathered, true);
      ofCtx.drawImage(designCanvas, 0, 0);
      if (settings.transform.feather > 0.01) {
        const fullMask = new Uint8Array(width * height).fill(255);
        const soft = applyFeatherMask(fullMask, width, height, settings.transform.feather);
        const od = ofCtx.getImageData(0, 0, width, height);
        for (let i = 0; i < width * height; i++) {
          od.data[i * 4 + 3] = Math.round((od.data[i * 4 + 3] * soft[i]) / 255);
        }
        ofCtx.putImageData(od, 0, 0);
      }
      cutoutCtx.save();
      cutoutCtx.globalCompositeOperation = compositeBlend;
      cutoutCtx.globalAlpha = settings.transform.opacity;
      cutoutCtx.drawImage(overlayFeathered, 0, 0);
      cutoutCtx.restore();
    } else if (settings.algorithm === 'ribbon') {
      ribbonPath = generateSingleLoopRibbonPath(lum, width, height, {
        bands: settings.density,
        contrast: settings.contrast,
        invert: settings.invert,
        smoothing: settings.smoothing,
      });
      cutoutCtx.save();
      tracePointsOnContext(cutoutCtx, ribbonPath, true);
      cutoutCtx.clip('nonzero');
      cutoutCtx.drawImage(insideFillCanvas, 0, 0);
      cutoutCtx.restore();
      applyGradientOverlay(cutoutCtx, width, height, settings);
      vertexCount = ribbonPath.length;
      loopCount = 1;
      isSingleLoop = true;
    } else if (settings.algorithm === 'stipple') {
      halftoneDots = generateHalftoneDots(lum, width, height, {
        columns: settings.density,
        contrast: settings.contrast,
        invert: settings.invert,
        smoothing: settings.smoothing,
      });
      cutoutCtx.save();
      cutoutCtx.beginPath();
      for (const dot of halftoneDots) {
        cutoutCtx.moveTo(dot.x + dot.r, dot.y);
        cutoutCtx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
      }
      cutoutCtx.clip('nonzero');
      cutoutCtx.drawImage(insideFillCanvas, 0, 0);
      cutoutCtx.restore();
      applyGradientOverlay(cutoutCtx, width, height, settings);
      vertexCount = halftoneDots.length;
      loopCount = halftoneDots.length;
      isSingleLoop = false;
    } else {
      const mask =
        settings.algorithm === 'contour'
          ? computeContourMask(lum, width, height, {
              threshold: settings.threshold,
              contrast: settings.contrast,
              strokeWidth: settings.strokeWidth,
              invert: settings.invert,
              smoothing: settings.smoothing,
            })
          : computeStencilMask(lum, width, height, {
              threshold: settings.threshold,
              contrast: settings.contrast,
              detailBoost: settings.detailBoost,
              invert: settings.invert,
              smoothing: settings.smoothing,
            });
      maskBuffer = mask;
      coveragePct = computeMaskCoverage(mask);
      vertexCount = Math.round((coveragePct / 100) * 1400);

      if (settings.finish === 'burn') {
        const rawBurnColor: RgbColor =
          settings.backdrop === 'sampled-accent'
            ? palette.accent
            : settings.backdrop === 'sampled-light'
              ? palette.light
              : deriveDeepNegativeColor(palette.dark, 74);
        const highlightColor: RgbColor =
          settings.backdrop === 'sampled-light' ? palette.dark : palette.light;
        const featheredMask =
          settings.transform.feather <= 0.01
            ? mask
            : applyFeatherMask(mask, width, height, settings.transform.feather);
        const burnedRgba = applyBurnInComposite(bgPixels, featheredMask, palette, {
          strength: settings.shadowDepth * settings.transform.opacity,
          dualTone: settings.dualToneBurn,
          invert: false,
          burnColor: rawBurnColor,
          highlightColor,
        });
        const outImg = cutoutCtx.createImageData(width, height);
        outImg.data.set(burnedRgba);
        cutoutCtx.putImageData(outImg, 0, 0);
      } else {
        const imgData = cutoutCtx.createImageData(width, height);
        for (let i = 0; i < width * height; i++) {
          const o = i * 4;
          imgData.data[o] = bgPixels[o];
          imgData.data[o + 1] = bgPixels[o + 1];
          imgData.data[o + 2] = bgPixels[o + 2];
          imgData.data[o + 3] = Math.round(mask[i] * settings.transform.opacity);
        }
        cutoutCtx.putImageData(imgData, 0, 0);
        applyGradientOverlay(cutoutCtx, width, height, settings);
        if (settings.finish === 'duotone') {
          const accent = parseHexColor(settings.wordColor) ?? palette.light;
          applyDuotoneFinish(cutoutCtx, width, height, palette.dark, accent);
        } else if (settings.finish === 'halftone-cut') {
          applyHalftoneCutFinish(cutoutCtx, width, height);
        } else if (settings.finish === 'chromatic') {
          applyChromaticFinish(cutoutCanvas, 4.5);
        } else if (settings.finish === 'sculpted') {
          const contrasted = applyContrast(lum, settings.contrast, false);
          applySculptedShading(cutoutCtx, contrasted, width, height, settings.shadowDepth, settings.invert);
        }
      }
    }

    if (settings.showOutline) {
      if (settings.algorithm === 'ribbon' && ribbonPath) {
        cutoutCtx.save();
        tracePointsOnContext(cutoutCtx, ribbonPath, true);
        cutoutCtx.strokeStyle = 'rgba(220, 38, 38, 0.85)';
        cutoutCtx.lineWidth = Math.max(1, settings.strokeWidth * 0.55);
        cutoutCtx.stroke();
        cutoutCtx.restore();
      } else if (settings.algorithm === 'stipple' && halftoneDots) {
        cutoutCtx.save();
        cutoutCtx.strokeStyle = 'rgba(220, 38, 38, 0.72)';
        cutoutCtx.lineWidth = 0.85;
        for (const dot of halftoneDots) {
          cutoutCtx.beginPath();
          cutoutCtx.arc(dot.x, dot.y, dot.r, 0, Math.PI * 2);
          cutoutCtx.stroke();
        }
        cutoutCtx.restore();
      } else if (maskBuffer) {
        drawMaskEdgeOutline(cutoutCtx, maskBuffer, width, height);
      }
    }
  }

  // Build cached alpha silhouette for fast live video/GIF recompositing in Studio mode
  if (!cutoutMaskCanvas && settings.overlayVisible && settings.backgroundVisible && effectiveView !== 'word') {
    const tmpMask = createCanvas(width, height);
    getCtx(tmpMask).drawImage(cutoutCanvas, 0, 0);
    cutoutMaskCanvas = tmpMask;
  }

  return {
    width,
    height,
    cutoutCanvas,
    bgCanvas,
    layer3Canvas,
    designCanvas,
    overlayBounds,
    maskBuffer,
    ribbonPath,
    halftoneDots,
    palette,
    cutoutMaskCanvas,
    stats: {
      width,
      height,
      aspectLabel: formatAspectRatio(width, height),
      vertexCount,
      loopCount,
      coveragePct,
      isSingleLoop,
    },
  };
}

function drawMaskEdgeOutline(
  ctx: CanvasRenderingContext2D,
  mask: Uint8Array,
  width: number,
  height: number
): void {
  const edgeData = ctx.getImageData(0, 0, width, height);
  const d = edgeData.data;
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const i = row + x;
      if (mask[i] < 128) continue;
      if (
        mask[i - 1] < 128 ||
        mask[i + 1] < 128 ||
        mask[i - width] < 128 ||
        mask[i + width] < 128
      ) {
        const o = i * 4;
        d[o] = 220;
        d[o + 1] = 38;
        d[o + 2] = 38;
        d[o + 3] = 235;
      }
    }
  }
  ctx.putImageData(edgeData, 0, 0);
}

/**
 * Draw backdrop layer (including Layer 3 Inside/Outside support!).
 */
export function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  backdrop: BackdropMode,
  bgCanvas: HTMLCanvasElement,
  palette?: SampledPalette,
  layer3Canvas?: HTMLCanvasElement | null,
  layer3Target?: 'inside' | 'outside'
): void {
  // If Layer 3 is active:
  //  - 'inside': Main background stays full 1:1 behind the cutout, Layer 3 fills inside text/shape!
  //  - 'outside': Layer 3 replaces the surrounding area behind the cutout!
  if (layer3Canvas && layer3Target === 'inside') {
    ctx.drawImage(bgCanvas, 0, 0, width, height);
    return;
  }
  if (layer3Canvas && layer3Target === 'outside') {
    ctx.drawImage(layer3Canvas, 0, 0, width, height);
    return;
  }

  if (backdrop === 'sampled-dark') {
    ctx.fillStyle = palette?.darkHex ?? '#0d2608';
    ctx.fillRect(0, 0, width, height);
  } else if (backdrop === 'sampled-light') {
    ctx.fillStyle = palette?.lightHex ?? '#dcebd2';
    ctx.fillRect(0, 0, width, height);
  } else if (backdrop === 'sampled-accent') {
    ctx.fillStyle = palette?.accentHex ?? '#2c8a24';
    ctx.fillRect(0, 0, width, height);
  } else if (backdrop === 'checker') {
    const size = 12;
    for (let y = 0; y < height; y += size) {
      for (let x = 0; x < width; x += size) {
        ctx.fillStyle = ((x / size + y / size) | 0) % 2 === 0 ? '#ffffff' : '#e6e9e4';
        ctx.fillRect(x, y, size, size);
      }
    }
  } else if (backdrop === 'white') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  } else if (backdrop === 'charcoal') {
    ctx.fillStyle = '#151917';
    ctx.fillRect(0, 0, width, height);
  } else if (backdrop === 'dimmed') {
    ctx.drawImage(bgCanvas, 0, 0, width, height);
    ctx.fillStyle = 'rgba(14, 18, 16, 0.62)';
    ctx.fillRect(0, 0, width, height);
  }
}

function drawVignette(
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

function drawTransformHandles(
  ctx: CanvasRenderingContext2D,
  bounds: { cx: number; cy: number; w: number; h: number },
  rotationDeg: number
): void {
  const rad = (rotationDeg * Math.PI) / 180;
  const hw = bounds.w * 0.5;
  const hh = bounds.h * 0.5;

  ctx.save();
  ctx.translate(bounds.cx, bounds.cy);
  ctx.rotate(rad);

  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(-hw, -hh, bounds.w, bounds.h);
  ctx.strokeStyle = '#166534';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([5, 4]);
  ctx.strokeRect(-hw, -hh, bounds.w, bounds.h);
  ctx.setLineDash([]);

  const rotY = -hh - 26;
  ctx.beginPath();
  ctx.moveTo(0, -hh);
  ctx.lineTo(0, rotY);
  ctx.strokeStyle = '#166534';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#166534';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, rotY, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const corners: Array<[number, number]> = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  for (const [cx, cy] of corners) {
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#166534';
    ctx.lineWidth = 2;
    ctx.fillRect(cx - 5.5, cy - 5.5, 11, 11);
    ctx.strokeRect(cx - 5.5, cy - 5.5, 11, 11);
  }
  ctx.restore();
}

/**
 * Instant zero-lag stage composite rendered onto the visible main canvas.
 */
export function renderStageCanvas(
  canvas: HTMLCanvasElement,
  layer: ComputedSnipLayer,
  view: WorkspaceView,
  settings: SnipSettings,
  options: {
    activeStrokePoints?: Point[];
    manualStrokes?: ManualStroke[];
  }
): void {
  const { width, height } = layer;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = getCtx(canvas, false);
  ctx.clearRect(0, 0, width, height);

  if (view === 'manual') {
    // Clean freehand canvas — ZERO ghost overlay image!
    if (settings.manualBackdrop === 'background') {
      ctx.drawImage(layer.bgCanvas, 0, 0, width, height);
    } else if (settings.manualBackdrop === 'checker') {
      drawBackdrop(ctx, width, height, 'checker', layer.bgCanvas, layer.palette);
    } else if (settings.manualBackdrop === 'charcoal') {
      ctx.fillStyle = '#151917';
      ctx.fillRect(0, 0, width, height);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
    }

    ctx.drawImage(layer.cutoutCanvas, 0, 0);

    // Subtle dashed loop guides only for lasso cutout shapes
    const activePts = options.activeStrokePoints;
    if (activePts && activePts.length > 1) {
      if (settings.manualMode === 'draw') {
        drawSmoothStroke(
          ctx,
          activePts,
          settings.manualBrushColor,
          settings.manualBrushSize,
          settings.manualBrushOpacity,
          settings.manualDrawTool === 'eraser'
        );
      } else {
        ctx.save();
        tracePointsOnContext(ctx, activePts, false);
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([5, 4]);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.fillStyle = 'rgba(220, 38, 38, 0.12)';
        ctx.fill();
        ctx.restore();
      }
    }
    drawVignette(ctx, width, height, settings.adjVignette);
    return;
  }

  drawBackdrop(
    ctx,
    width,
    height,
    settings.backdrop,
    layer.bgCanvas,
    layer.palette,
    layer.layer3Canvas,
    settings.layer3Target
  );

  if (settings.splitCompare) {
    const splitX = Math.round(width * settings.splitRatio);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, height);
    ctx.clip();
    ctx.drawImage(layer.designCanvas, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, width - splitX, height);
    ctx.clip();
    ctx.drawImage(layer.cutoutCanvas, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = '#141816';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(splitX, 0);
    ctx.lineTo(splitX, height);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(splitX + 2, 0);
    ctx.lineTo(splitX + 2, height);
    ctx.stroke();
    ctx.restore();
  } else {
    ctx.drawImage(layer.cutoutCanvas, 0, 0);
  }

  drawVignette(ctx, width, height, settings.adjVignette);

  if (settings.showTransformBox && settings.overlayVisible && !settings.splitCompare) {
    drawTransformHandles(ctx, layer.overlayBounds, settings.transform.rotation);
  }
}

export function buildExportPng(
  layer: ComputedSnipLayer,
  includeBackdrop: boolean,
  backdrop: BackdropMode,
  settings?: SnipSettings
): string {
  const out = createCanvas(layer.width, layer.height);
  const ctx = getCtx(out, false);
  if (settings?.layer3Visible && layer.layer3Canvas) {
    drawBackdrop(
      ctx,
      layer.width,
      layer.height,
      backdrop,
      layer.bgCanvas,
      layer.palette,
      layer.layer3Canvas,
      settings.layer3Target
    );
  } else if (includeBackdrop && backdrop !== 'checker') {
    drawBackdrop(ctx, layer.width, layer.height, backdrop, layer.bgCanvas, layer.palette);
  }
  ctx.drawImage(layer.cutoutCanvas, 0, 0);
  if (settings && settings.adjVignette > 0.01) {
    drawVignette(ctx, layer.width, layer.height, settings.adjVignette);
  }
  return out.toDataURL('image/png');
}

export function buildExportSvg(
  layer: ComputedSnipLayer,
  view: WorkspaceView,
  settings: SnipSettings,
  manualStrokes: ManualStroke[]
): string {
  const algo = view === 'manual' ? 'manual' : view === 'word' ? 'text' : settings.algorithm;
  const bgDataUrl =
    algo === 'ribbon' || algo === 'stipple' || algo === 'manual'
      ? layer.bgCanvas.toDataURL('image/jpeg', 0.9)
      : undefined;
  const maskImageDataUrl = layer.cutoutCanvas.toDataURL('image/png');

  return buildVectorSvg({
    width: layer.width,
    height: layer.height,
    algorithm: algo,
    ribbonPath: layer.ribbonPath ?? undefined,
    halftoneDots: layer.halftoneDots ?? undefined,
    manualStrokes: manualStrokes.filter((s) => s.kind === 'cutout'),
    bgDataUrl,
    maskImageDataUrl,
  });
}

export function triggerDownload(urlOrBlob: string | Blob, filename: string): void {
  const a = document.createElement('a');
  a.href = typeof urlOrBlob === 'string' ? urlOrBlob : URL.createObjectURL(urlOrBlob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (typeof urlOrBlob !== 'string') {
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  }
}

/**
 * High-speed 60fps real-time animation compositor.
 * Independently animates background, Layer 3 (inside or surrounding), and cutout/text
 * with GPU transforms, hue shift, horizontal glitch slicing, reveal masking, chromatic split,
 * and optional motion echo trail — zero per-frame mask recomputation!
 */
export function renderAnimatedStageCanvas(
  canvas: HTMLCanvasElement,
  layer: ComputedSnipLayer,
  settings: SnipSettings,
  frame: EvaluatedMotionFrame,
  options?: { motionTrail?: number }
): void {
  const { width, height } = layer;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = getCtx(canvas, false);
  const trail = Math.max(0, Math.min(0.88, options?.motionTrail ?? 0));

  if (trail > 0.02) {
    ctx.save();
    ctx.globalAlpha = 1 - trail * 0.72;
    ctx.fillStyle = layer.palette.darkHex;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else {
    ctx.clearRect(0, 0, width, height);
  }

  const drawTransformedLayer = (
    src: HTMLCanvasElement,
    ox: number,
    oy: number,
    scale: number,
    rotDeg: number,
    hueDelta: number,
    alpha = 1
  ) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    if (Math.abs(hueDelta) > 0.6) {
      ctx.filter = `hue-rotate(${Math.round(hueDelta)}deg)`;
    }
    ctx.translate(width * 0.5 + ox * width, height * 0.5 + oy * height);
    ctx.rotate((rotDeg * Math.PI) / 180);
    ctx.scale(scale, scale);
    ctx.drawImage(src, -width * 0.5, -height * 0.5, width, height);
    ctx.filter = 'none';
    ctx.restore();
  };

  // 1. Animated Backdrop Layer
  const useLayer3Outside = Boolean(layer.layer3Canvas && settings.layer3Target === 'outside');
  if (useLayer3Outside && layer.layer3Canvas) {
    drawTransformedLayer(
      layer.layer3Canvas,
      frame.l3OffsetX,
      frame.l3OffsetY,
      frame.l3Scale,
      frame.l3RotationDeg,
      frame.l3HueDelta
    );
  } else if (layer.layer3Canvas && settings.layer3Target === 'inside') {
    drawTransformedLayer(
      layer.bgCanvas,
      frame.bgOffsetX,
      frame.bgOffsetY,
      frame.bgScale,
      frame.bgRotationDeg,
      frame.bgHueDelta
    );
  } else if (
    settings.backdrop === 'sampled-dark' ||
    settings.backdrop === 'sampled-light' ||
    settings.backdrop === 'sampled-accent' ||
    settings.backdrop === 'white' ||
    settings.backdrop === 'charcoal' ||
    settings.backdrop === 'checker'
  ) {
    drawBackdrop(ctx, width, height, settings.backdrop, layer.bgCanvas, layer.palette);
    if (settings.backdrop === 'sampled-dark' && Math.abs(frame.bgHueDelta) > 1) {
      ctx.save();
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = `hsl(${Math.round(frame.bgHueDelta % 360)}, 80%, 50%)`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  } else {
    drawTransformedLayer(
      layer.bgCanvas,
      frame.bgOffsetX,
      frame.bgOffsetY,
      frame.bgScale,
      frame.bgRotationDeg,
      frame.bgHueDelta
    );
  }

  // 2. Animated Foreground Cutout / Text Layer
  ctx.save();
  const cx = width * 0.5 + frame.overlayOffsetX * width;
  const cy = height * 0.5 + frame.overlayOffsetY * height;
  ctx.translate(cx, cy);
  ctx.rotate((frame.overlayRotationDeg * Math.PI) / 180);
  ctx.scale(frame.overlayScale, frame.overlayScale);
  ctx.globalAlpha = Math.max(0.05, Math.min(1, frame.overlayOpacity));

  // Optional typewriter / wipe reveal clipping
  if (frame.typewriterProgress < 0.995) {
    const clipW = Math.max(1, width * frame.typewriterProgress);
    ctx.beginPath();
    ctx.rect(-width * 0.5, -height * 0.5, clipW, height);
    ctx.clip();
  }

  const drawCutoutContent = (src: HTMLCanvasElement, dx = 0, dy = 0) => {
    if (frame.glitchAmount > 0.05) {
      const slices = 7;
      const sliceH = Math.ceil(height / slices);
      for (let s = 0; s < slices; s++) {
        const sy = s * sliceH;
        const sh = Math.min(sliceH, height - sy);
        if (sh <= 0) continue;
        const wave = Math.sin(s * 2.7 + frame.t * 48) * frame.glitchAmount * 18;
        ctx.drawImage(src, 0, sy, width, sh, -width * 0.5 + dx + wave, -height * 0.5 + sy + dy, width, sh);
      }
    } else {
      ctx.drawImage(src, -width * 0.5 + dx, -height * 0.5 + dy, width, height);
    }
  };

  // Optional live chromatic prism pulse
  if (frame.chromaticPx > 0.35) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.42;
    drawCutoutContent(layer.cutoutCanvas, -frame.chromaticPx, 0);
    drawCutoutContent(layer.cutoutCanvas, frame.chromaticPx, 0);
    ctx.restore();
  }

  drawCutoutContent(layer.cutoutCanvas);
  ctx.restore();

  drawVignette(ctx, width, height, settings.adjVignette);
}

/**
 * Fast GPU-only updater for animated GIF / MP4 layers.
 * Refreshes bgCanvas, layer3Canvas, and re-clips cutoutCanvas against the cached alpha mask
 * without running expensive CPU stencil/contour/ribbon tracing on every frame.
 */
export function updateLiveMediaFrames(
  layer: ComputedSnipLayer,
  view: WorkspaceView,
  settings: SnipSettings,
  bgSources: ResolvedLayerSource[],
  layer3Sources: ResolvedLayerSource[]
): void {
  const { width, height } = layer;
  const effectiveView: WorkspaceView = view === 'animate' ? settings.animateSource : view;

  if (bgSources.length > 0) {
    renderSlotLayersToCanvas(layer.bgCanvas, bgSources, width, height, {
      filter: buildFilterString(settings, true),
      applyOpacity: true,
    });
  }

  if (layer3Sources.length > 0) {
    if (!layer.layer3Canvas) {
      layer.layer3Canvas = createCanvas(width, height);
    }
    const horizBounds =
      settings.layer3Target === 'inside' && view !== 'manual' && layer.overlayBounds.w > 24
        ? {
            xStart: Math.max(0, layer.overlayBounds.cx - layer.overlayBounds.w * 0.5),
            xEnd: Math.min(width, layer.overlayBounds.cx + layer.overlayBounds.w * 0.5),
          }
        : null;
    renderSlotLayersToCanvas(layer.layer3Canvas, layer3Sources, width, height, {
      horizontalBounds: horizBounds,
      applyOpacity: true,
    });
  }

  // Re-clip cutout texture against cached mask if we're in pure cutout/tint mode
  if (!settings.overlayVisible) {
    if (settings.backgroundVisible) {
      const cCtx = getCtx(layer.cutoutCanvas);
      cCtx.clearRect(0, 0, width, height);
      cCtx.drawImage(layer.bgCanvas, 0, 0);
    }
    return;
  }

  const hasInsideL3 = Boolean(layer.layer3Canvas && settings.layer3Target === 'inside');
  if (
    view !== 'manual' &&
    (settings.backgroundVisible || hasInsideL3) &&
    layer.cutoutMaskCanvas &&
    settings.finish === 'pure' &&
    !(effectiveView === 'word' && settings.wordFillMode === 'solid')
  ) {
    const insideSrc = hasInsideL3 && layer.layer3Canvas ? layer.layer3Canvas : layer.bgCanvas;
    const fgCanvas = createCanvas(width, height);
    const fgCtx = getCtx(fgCanvas);
    fgCtx.drawImage(insideSrc, 0, 0);
    if (effectiveView === 'word' && settings.wordFillMode === 'tint') {
      fgCtx.save();
      fgCtx.globalAlpha = settings.wordTintStrength;
      fgCtx.fillStyle = settings.wordColor;
      fgCtx.fillRect(0, 0, width, height);
      fgCtx.restore();
    }
    fgCtx.globalCompositeOperation = 'destination-in';
    fgCtx.drawImage(layer.cutoutMaskCanvas, 0, 0);
    fgCtx.globalCompositeOperation = 'source-over';
    applyGradientOverlay(fgCtx, width, height, settings);

    if (effectiveView === 'word' && settings.transform.opacity < 0.995) {
      const tmp = createCanvas(width, height);
      const tCtx = getCtx(tmp);
      tCtx.globalAlpha = settings.transform.opacity;
      tCtx.drawImage(fgCanvas, 0, 0);
      fgCtx.clearRect(0, 0, width, height);
      fgCtx.drawImage(tmp, 0, 0);
    }

    const cCtx = getCtx(layer.cutoutCanvas);
    cCtx.clearRect(0, 0, width, height);

    if (effectiveView === 'word' && (settings.wordOutlineEnabled || settings.wordShadowEnabled)) {
      if (settings.wordShadowEnabled) {
        cCtx.save();
        cCtx.shadowColor = hexToRgba(settings.wordShadowColor, settings.wordShadowOpacity);
        cCtx.shadowBlur = Math.max(0, settings.wordShadowBlur);
        cCtx.shadowOffsetX = settings.wordShadowOffsetX;
        cCtx.shadowOffsetY = settings.wordShadowOffsetY;
        cCtx.drawImage(fgCanvas, 0, 0);
        cCtx.restore();
      }
      if (settings.wordOutlineEnabled && settings.wordOutlineWidth > 0) {
        const outlineCanvas = buildFastOutlineCanvas(
          fgCanvas,
          width,
          height,
          settings.wordOutlineWidth,
          settings.wordOutlineColor,
          settings.wordOutlineStyle
        );
        cCtx.drawImage(outlineCanvas, 0, 0);
      }
    }

    cCtx.drawImage(fgCanvas, 0, 0);
  }
}
