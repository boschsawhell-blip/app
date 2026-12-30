import type {
  FillFitMode,
  HalftoneDot,
  ManualStroke,
  Point,
  RgbColor,
  SampledPalette,
  SnipAlgorithm,
} from './types';

/**
 * Clamp a numeric value to [min, max].
 */
export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Format an aspect ratio as a concise human label (e.g. "4:5", "1:1", "16:9").
 */
export function formatAspectRatio(width: number, height: number): string {
  if (width <= 0 || height <= 0) return '1:1';
  const ratio = width / height;
  const presets: Array<[number, string]> = [
    [1, '1:1'],
    [4 / 5, '4:5'],
    [5 / 4, '5:4'],
    [3 / 4, '3:4'],
    [4 / 3, '4:3'],
    [2 / 3, '2:3'],
    [3 / 2, '3:2'],
    [9 / 16, '9:16'],
    [16 / 9, '16:9'],
  ];
  for (const [target, label] of presets) {
    if (Math.abs(ratio - target) < 0.035) {
      return label;
    }
  }
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(Math.round(width), Math.round(height));
  const rw = Math.round(width / d);
  const rh = Math.round(height / d);
  if (rw <= 24 && rh <= 24) return `${rw}:${rh}`;
  return `${ratio.toFixed(2)}:1`;
}

/**
 * Convert RGBA pixel buffer into normalized perceptual luminance Float32Array [0..255].
 * Transparent pixels default to white (255) so cutouts treat empty margins as background.
 */
export function rgbaToLuminance(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Float32Array {
  const len = width * height;
  const lum = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const o = i * 4;
    const a = rgba[o + 3] / 255;
    const base = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
    lum[i] = base * a + 255 * (1 - a);
  }
  return lum;
}

/**
 * Fast separable box blur over a Float32 grayscale buffer.
 */
export function boxBlurGray(
  src: Float32Array,
  width: number,
  height: number,
  radius: number
): Float32Array {
  const r = Math.max(0, Math.round(radius));
  if (r === 0) return new Float32Array(src);

  const tmp = new Float32Array(width * height);
  const out = new Float32Array(width * height);

  // Horizontal pass using running sum
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      sum += src[row + clamp(k, 0, width - 1)];
    }
    const win = r * 2 + 1;
    for (let x = 0; x < width; x++) {
      tmp[row + x] = sum / win;
      const removeIdx = clamp(x - r, 0, width - 1);
      const addIdx = clamp(x + r + 1, 0, width - 1);
      sum += src[row + addIdx] - src[row + removeIdx];
    }
  }

  // Vertical pass using running sum
  const win = r * 2 + 1;
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      sum += tmp[clamp(k, 0, height - 1) * width + x];
    }
    for (let y = 0; y < height; y++) {
      out[y * width + x] = sum / win;
      const removeY = clamp(y - r, 0, height - 1);
      const addY = clamp(y + r + 1, 0, height - 1);
      sum += tmp[addY * width + x] - tmp[removeY * width + x];
    }
  }

  return out;
}

/**
 * Enhance tone with contrast around midpoint (128) and optional inversion.
 */
export function applyContrast(
  lum: Float32Array,
  contrast: number,
  invert: boolean
): Float32Array {
  const out = new Float32Array(lum.length);
  for (let i = 0; i < lum.length; i++) {
    let v = (lum[i] - 128) * contrast + 128;
    v = clamp(v, 0, 255);
    if (invert) v = 255 - v;
    out[i] = v;
  }
  return out;
}

/**
 * Compute Sobel edge magnitude normalized to [0..255].
 */
export function computeSobelEdges(
  lum: Float32Array,
  width: number,
  height: number
): Float32Array {
  const out = new Float32Array(width * height);
  if (width < 3 || height < 3) return out;

  for (let y = 1; y < height - 1; y++) {
    const rowUp = (y - 1) * width;
    const row = y * width;
    const rowDn = (y + 1) * width;
    for (let x = 1; x < width - 1; x++) {
      const tl = lum[rowUp + x - 1];
      const tc = lum[rowUp + x];
      const tr = lum[rowUp + x + 1];
      const ml = lum[row + x - 1];
      const mr = lum[row + x + 1];
      const bl = lum[rowDn + x - 1];
      const bc = lum[rowDn + x];
      const br = lum[rowDn + x + 1];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const mag = Math.sqrt(gx * gx + gy * gy) * 0.35;
      out[row + x] = mag > 255 ? 255 : mag;
    }
  }
  return out;
}

/**
 * Generate a crisp stencil mask (Uint8Array 0..255) blending global luminance with
 * local adaptive threshold so facial features (eyes, smile, collar, fingers) survive cleanly.
 */
export function computeStencilMask(
  lum: Float32Array,
  width: number,
  height: number,
  options: {
    threshold: number;
    contrast: number;
    detailBoost: number;
    invert: boolean;
    smoothing: number;
  }
): Uint8Array {
  const smoothed = boxBlurGray(lum, width, height, options.smoothing);
  const contrasted = applyContrast(smoothed, options.contrast, false);
  const localRadius = Math.max(8, Math.round(Math.min(width, height) * 0.045));
  const localMean = boxBlurGray(contrasted, width, height, localRadius);

  const mask = new Uint8Array(width * height);
  const boost = clamp(options.detailBoost, 0, 1);

  for (let i = 0; i < contrasted.length; i++) {
    const g = contrasted[i];
    const diff = g - localMean[i];
    // Boost fine local dark/light shifts so eyes, teeth, and creases pop crisply
    const enhanced = clamp(g + diff * (boost * 2.2), 0, 255);
    let keep = enhanced < options.threshold;
    if (options.invert) keep = !keep;
    mask[i] = keep ? 255 : 0;
  }

  return mask;
}

/**
 * Dilate a binary mask (0 or 255) by a square radius.
 */
export function dilateMask(
  src: Uint8Array,
  width: number,
  height: number,
  radius: number
): Uint8Array {
  const r = Math.max(0, Math.round(radius));
  if (r === 0) return new Uint8Array(src);

  const tmp = new Uint8Array(src.length);
  const out = new Uint8Array(src.length);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      let on = 0;
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(width - 1, x + r);
      for (let kx = x0; kx <= x1; kx++) {
        if (src[row + kx] > 0) {
          on = 255;
          break;
        }
      }
      tmp[row + x] = on;
    }
  }

  for (let x = 0; x < width; x++) {
    for (let y = 0; y < height; y++) {
      let on = 0;
      const y0 = Math.max(0, y - r);
      const y1 = Math.min(height - 1, y + r);
      for (let ky = y0; ky <= y1; ky++) {
        if (tmp[ky * width + x] > 0) {
          on = 255;
          break;
        }
      }
      out[y * width + x] = on;
    }
  }

  return out;
}

/**
 * Generate a Sobel edge contour mask.
 */
export function computeContourMask(
  lum: Float32Array,
  width: number,
  height: number,
  options: {
    threshold: number;
    contrast: number;
    strokeWidth: number;
    invert: boolean;
    smoothing: number;
  }
): Uint8Array {
  const smoothed = boxBlurGray(lum, width, height, Math.max(1, options.smoothing));
  const contrasted = applyContrast(smoothed, options.contrast, false);
  const edges = computeSobelEdges(contrasted, width, height);

  // Invert threshold intuition: lower threshold slider = more edges shown
  const edgeCutoff = clamp((255 - options.threshold) * 0.55 + 12, 8, 160);
  const raw = new Uint8Array(width * height);
  for (let i = 0; i < edges.length; i++) {
    let keep = edges[i] >= edgeCutoff;
    if (options.invert) keep = !keep;
    raw[i] = keep ? 255 : 0;
  }

  const radius = Math.max(0, Math.round(options.strokeWidth * 0.55));
  return options.invert ? raw : dilateMask(raw, width, height, radius);
}

/**
 * Generate a SINGLE continuous closed polygon (just like Windows Freeform Snip!)
 * using serpentine modulated scanline ribbons whose thickness at every (x, y)
 * matches the exact 1:1 darkness of the source image.
 */
export function generateSingleLoopRibbonPath(
  lum: Float32Array,
  width: number,
  height: number,
  options: {
    bands: number;
    contrast: number;
    invert: boolean;
    smoothing: number;
    sampleStep?: number;
    minThicknessFrac?: number;
    maxThicknessFrac?: number;
  }
): Point[] {
  const bands = clamp(Math.round(options.bands), 8, 110);
  const sampleStep = Math.max(2, options.sampleStep ?? Math.max(3, Math.round(width / 110)));
  const minFrac = clamp(options.minThicknessFrac ?? 0.025, 0.01, 0.45);
  const maxFrac = clamp(options.maxThicknessFrac ?? 0.92, minFrac + 0.1, 0.98);

  const smoothed = boxBlurGray(lum, width, height, Math.max(0, options.smoothing));
  const contrasted = applyContrast(smoothed, options.contrast, options.invert);

  const bandH = height / bands;
  const xSamples: number[] = [];
  for (let x = 0; x < width; x += sampleStep) {
    xSamples.push(x);
  }
  if (xSamples[xSamples.length - 1] !== width - 1) {
    xSamples.push(width - 1);
  }

  const upperPts: Point[] = [];
  const lowerPts: Point[] = [];
  const margin = Math.max(1, Math.min(3, width * 0.005));

  // Build one continuous upper contour and one returning lower contour by walking
  // each band left->right on the top edge, stepping down via a hairline right bridge,
  // and returning along the bottom edge so the loop never self-intersects.
  for (let b = 0; b < bands; b++) {
    const yTopBand = b * bandH;
    const yCenter = yTopBand + bandH * 0.5;
    const y0 = clamp(Math.floor(yTopBand), 0, height - 1);
    const y1 = clamp(Math.ceil(yTopBand + bandH) - 1, y0, height - 1);

    const rowTop: Point[] = [];
    const rowBot: Point[] = [];

    for (let xi = 0; xi < xSamples.length; xi++) {
      const x = xSamples[xi];
      let sum = 0;
      let count = 0;
      for (let y = y0; y <= y1; y++) {
        sum += contrasted[y * width + x];
        count++;
      }
      const avg = count > 0 ? sum / count : 255;
      // Darkness [0..1] drives how thick the grass ribbon stays at this exact coordinate
      const darkness = 1 - avg / 255;
      const halfThick = (minFrac + darkness * (maxFrac - minFrac)) * (bandH * 0.5);
      const px = clamp(x, margin, width - margin);
      rowTop.push({ x: px, y: clamp(yCenter - halfThick, 0, height) });
      rowBot.push({ x: px, y: clamp(yCenter + halfThick, 0, height) });
    }

    // Even bands travel left->right, odd bands travel right->left
    const ltr = b % 2 === 0;
    const orderedTop = ltr ? rowTop : [...rowTop].reverse();
    const orderedBot = ltr ? rowBot : [...rowBot].reverse();

    for (let i = 0; i < orderedTop.length; i++) {
      upperPts.push(orderedTop[i]);
    }
    // Bridge to next band smoothly along the outer edge using lower edge points in reverse
    for (let i = orderedBot.length - 1; i >= 0; i--) {
      lowerPts.push(orderedBot[i]);
    }

    // Return spine keeps the polygon strictly valid as a single closed loop:
    // we combine all forward ribbons in an outer-to-inner serpentine strip.
    if (b < bands - 1) {
      // Hairline side step along outer border to connect band b bottom to band b+1 top
      const bridgeX = ltr ? width - margin : margin;
      upperPts.push({ x: bridgeX, y: orderedTop[orderedTop.length - 1].y });
    }
  }

  // Build non-self-intersecting single closed loop by walking a continuous
  // left-to-right / right-to-left ribbon band chain from top to bottom and back up the left spine.
  const loop: Point[] = [];
  const spineW = Math.max(1, margin);

  for (let b = 0; b < bands; b++) {
    const yTopBand = b * bandH;
    const yCenter = yTopBand + bandH * 0.5;
    const y0 = clamp(Math.floor(yTopBand), 0, height - 1);
    const y1 = clamp(Math.ceil(yTopBand + bandH) - 1, y0, height - 1);

    // Top side left -> right
    for (let xi = 0; xi < xSamples.length; xi++) {
      const x = xSamples[xi];
      let sum = 0;
      let count = 0;
      for (let y = y0; y <= y1; y++) {
        sum += contrasted[y * width + x];
        count++;
      }
      const darkness = 1 - (count > 0 ? sum / count : 255) / 255;
      const halfThick = (minFrac + darkness * (maxFrac - minFrac)) * (bandH * 0.5);
      loop.push({ x: clamp(x, spineW, width), y: clamp(yCenter - halfThick, 0, height) });
    }

    // Bottom side right -> left
    for (let xi = xSamples.length - 1; xi >= 0; xi--) {
      const x = xSamples[xi];
      let sum = 0;
      let count = 0;
      for (let y = y0; y <= y1; y++) {
        sum += contrasted[y * width + x];
        count++;
      }
      const darkness = 1 - (count > 0 ? sum / count : 255) / 255;
      const halfThick = (minFrac + darkness * (maxFrac - minFrac)) * (bandH * 0.5);
      loop.push({ x: clamp(x, spineW, width), y: clamp(yCenter + halfThick, 0, height) });
    }

    // Hairline spine connector down the left edge to the next band
    if (b < bands - 1) {
      const nextCenter = (b + 1) * bandH + bandH * 0.5;
      loop.push({ x: spineW, y: clamp(yCenter + bandH * 0.48, 0, height) });
      loop.push({ x: spineW, y: clamp(nextCenter - bandH * 0.48, 0, height) });
    }
  }

  // Close cleanly back up the left outer edge (x = 0) so the entire image is
  // mathematically one continuous closed snip region with zero crossings!
  loop.push({ x: 0, y: clamp(height - bandH * 0.05, 0, height) });
  loop.push({ x: 0, y: clamp(bandH * 0.05, 0, height) });

  // Prevent unused warnings in case of refactor
  void upperPts;
  void lowerPts;

  return loop;
}

/**
 * Generate halftone cutout circles whose radii match exact 1:1 source darkness.
 */
export function generateHalftoneDots(
  lum: Float32Array,
  width: number,
  height: number,
  options: {
    columns: number;
    contrast: number;
    invert: boolean;
    smoothing: number;
  }
): HalftoneDot[] {
  const cols = clamp(Math.round(options.columns), 14, 96);
  const cell = width / cols;
  const rows = Math.max(1, Math.round(height / cell));
  const rowStep = height / rows;
  const maxR = Math.min(cell, rowStep) * 0.52;

  const smoothed = boxBlurGray(lum, width, height, Math.max(0, options.smoothing));
  const contrasted = applyContrast(smoothed, options.contrast, options.invert);

  const dots: HalftoneDot[] = [];
  for (let r = 0; r < rows; r++) {
    const cy = (r + 0.5) * rowStep;
    const xShift = r % 2 === 1 ? cell * 0.25 : 0;
    for (let c = 0; c < cols; c++) {
      const cx = (c + 0.5) * cell + xShift;
      if (cx > width) continue;

      const x0 = clamp(Math.floor(cx - cell * 0.45), 0, width - 1);
      const x1 = clamp(Math.ceil(cx + cell * 0.45), x0, width - 1);
      const y0 = clamp(Math.floor(cy - rowStep * 0.45), 0, height - 1);
      const y1 = clamp(Math.ceil(cy + rowStep * 0.45), y0, height - 1);

      let sum = 0;
      let count = 0;
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          sum += contrasted[y * width + x];
          count++;
        }
      }
      const avg = count > 0 ? sum / count : 255;
      const darkness = 1 - avg / 255;
      const radius = Math.sqrt(clamp(darkness, 0, 1)) * maxR;
      if (radius >= 0.75) {
        dots.push({ x: cx, y: cy, r: radius });
      }
    }
  }
  return dots;
}

/**
 * Compute coverage percentage (0..100) from a Uint8Array mask.
 */
export function computeMaskCoverage(mask: Uint8Array): number {
  if (mask.length === 0) return 0;
  let active = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] >= 128) active++;
  }
  return Math.round((active / mask.length) * 1000) / 10;
}

/**
 * Extract lightweight boundary polylines from a binary mask for the animated
 * snipping tool replay & outline guide.
 */
export function extractEdgePointsForTrace(
  mask: Uint8Array,
  width: number,
  height: number,
  stride = 2
): Point[] {
  const step = Math.max(1, stride);
  const pts: Point[] = [];
  for (let y = 1; y < height - 1; y += step) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += step) {
      const v = mask[row + x] >= 128;
      if (!v) continue;
      const isEdge =
        mask[row + x - 1] < 128 ||
        mask[row + x + 1] < 128 ||
        mask[(y - 1) * width + x] < 128 ||
        mask[(y + 1) * width + x] < 128;
      if (isEdge) {
        pts.push({ x, y });
      }
    }
  }
  return pts;
}

/**
 * Compute destination rectangle parameters for placing a background texture image
 * inside the target canvas dimensions with fit mode, scale, and normalized offset.
 */
export function computeFillRect(
  canvasW: number,
  canvasH: number,
  imgW: number,
  imgH: number,
  fit: FillFitMode,
  scale: number,
  offsetX: number,
  offsetY: number
): { x: number; y: number; w: number; h: number } {
  const safeScale = clamp(scale, 0.15, 4);
  const safeImgW = Math.max(1, imgW);
  const safeImgH = Math.max(1, imgH);

  if (fit === 'tile') {
    const w = safeImgW * safeScale;
    const h = safeImgH * safeScale;
    const x = offsetX * canvasW * 0.5;
    const y = offsetY * canvasH * 0.5;
    return { x, y, w, h };
  }

  const canvasRatio = canvasW / Math.max(1, canvasH);
  const imgRatio = safeImgW / safeImgH;
  let baseW = canvasW;
  let baseH = canvasH;

  if (fit === 'cover') {
    if (imgRatio > canvasRatio) {
      baseH = canvasH;
      baseW = baseH * imgRatio;
    } else {
      baseW = canvasW;
      baseH = baseW / imgRatio;
    }
  } else {
    // contain
    if (imgRatio > canvasRatio) {
      baseW = canvasW;
      baseH = baseW / imgRatio;
    } else {
      baseH = canvasH;
      baseW = baseH * imgRatio;
    }
  }

  const w = baseW * safeScale;
  const h = baseH * safeScale;
  const x = (canvasW - w) * 0.5 + offsetX * canvasW * 0.5;
  const y = (canvasH - h) * 0.5 + offsetY * canvasH * 0.5;
  return { x, y, w, h };
}

/**
 * Ray-casting point-in-polygon check for manual freeform snip loops.
 */
export function pointInPolygon(x: number, y: number, polygon: Point[]): boolean {
  if (polygon.length < 3) return false;
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Ramer-Douglas-Peucker polyline simplification for smoother SVG export and manual traces.
 */
export function simplifyPath(points: Point[], epsilon: number): Point[] {
  if (points.length <= 2 || epsilon <= 0) return points.slice();

  const sqEps = epsilon * epsilon;
  const kept = new Uint8Array(points.length);
  kept[0] = 1;
  kept[points.length - 1] = 1;

  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop()!;
    let maxDistSq = 0;
    let index = start;
    const ax = points[start].x;
    const ay = points[start].y;
    const bx = points[end].x;
    const by = points[end].y;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;

    for (let i = start + 1; i < end; i++) {
      const px = points[i].x;
      const py = points[i].y;
      let distSq: number;
      if (lenSq === 0) {
        distSq = (px - ax) * (px - ax) + (py - ay) * (py - ay);
      } else {
        const t = clamp(((px - ax) * dx + (py - ay) * dy) / lenSq, 0, 1);
        const projX = ax + t * dx;
        const projY = ay + t * dy;
        distSq = (px - projX) * (px - projX) + (py - projY) * (py - projY);
      }
      if (distSq > maxDistSq) {
        maxDistSq = distSq;
        index = i;
      }
    }

    if (maxDistSq > sqEps) {
      kept[index] = 1;
      stack.push([start, index]);
      stack.push([index, end]);
    }
  }

  const result: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    if (kept[i]) result.push(points[i]);
  }
  return result;
}

/**
 * Convert a list of points into an SVG path `d` attribute string.
 */
export function pointsToSvgPath(points: Point[], closed = true): string {
  if (points.length === 0) return '';
  const parts: string[] = [`M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`];
  for (let i = 1; i < points.length; i++) {
    parts.push(`L ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)}`);
  }
  if (closed && points.length > 2) {
    parts.push('Z');
  }
  return parts.join(' ');
}

/**
 * Build a downloadable standalone SVG file containing the exact 1:1 freeform cutout clip path.
 */
export function buildVectorSvg(options: {
  width: number;
  height: number;
  algorithm: SnipAlgorithm | 'manual' | 'text';
  ribbonPath?: Point[];
  halftoneDots?: HalftoneDot[];
  manualStrokes?: ManualStroke[];
  bgDataUrl?: string;
  maskImageDataUrl?: string;
  fillColor?: string;
}): string {
  const { width, height, bgDataUrl, fillColor = '#166534' } = options;

  let clipGeometry = '';
  if (options.algorithm === 'ribbon' && options.ribbonPath && options.ribbonPath.length > 2) {
    clipGeometry = `<path d="${pointsToSvgPath(options.ribbonPath, true)}" fill-rule="nonzero" />`;
  } else if (options.algorithm === 'stipple' && options.halftoneDots?.length) {
    clipGeometry = options.halftoneDots
      .map(
        (d) =>
          `<circle cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="${d.r.toFixed(2)}" />`
      )
      .join('\n    ');
  } else if (options.algorithm === 'manual' && options.manualStrokes?.length) {
    clipGeometry = options.manualStrokes
      .filter((s) => s.op !== 'subtract' && s.points.length > 2)
      .map((s) => `<path d="${pointsToSvgPath(s.points, true)}" />`)
      .join('\n    ');
  }

  if (clipGeometry) {
    const content = bgDataUrl
      ? `<image href="${bgDataUrl}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice" clip-path="url(#snip-clip)" />`
      : `<rect x="0" y="0" width="${width}" height="${height}" fill="${fillColor}" clip-path="url(#snip-clip)" />`;

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <clipPath id="snip-clip">
      ${clipGeometry}
    </clipPath>
  </defs>
  ${content}
</svg>`;
  }

  // Fallback for raster-extracted stencil/contour/text masks
  if (options.maskImageDataUrl) {
    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <image href="${options.maskImageDataUrl}" x="0" y="0" width="${width}" height="${height}" />
</svg>`;
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"></svg>`;
}

/**
 * Format an RGB color tuple as an uppercase #RRGGBB hex string.
 */
export function rgbToHex(color: RgbColor): string {
  const toHex = (v: number) =>
    clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(color.r)}${toHex(color.g)}${toHex(color.b)}`;
}

/**
 * Convert an RGB color [0..255] into HSL saturation [0..1].
 */
function rgbSaturation(r: number, g: number, b: number): number {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  if (max === min) return 0;
  const l = (max + min) * 0.5;
  const d = max - min;
  return l > 0.5 ? d / (2 - max - min) : d / (max + min);
}

/**
 * Average RGB color for a slice of packed pixel indices.
 */
function averageSliceColor(
  samples: Array<{ r: number; g: number; b: number; lum: number }>,
  startIdx: number,
  endIdx: number
): RgbColor {
  const lo = clamp(Math.floor(startIdx), 0, samples.length - 1);
  const hi = clamp(Math.ceil(endIdx), lo + 1, samples.length);
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (let i = lo; i < hi; i++) {
    r += samples[i].r;
    g += samples[i].g;
    b += samples[i].b;
    count++;
  }
  if (count === 0) return { r: 20, g: 24, b: 22 };
  return {
    r: Math.round(r / count),
    g: Math.round(g / count),
    b: Math.round(b / count),
  };
}

/**
 * Deterministically extract the natural shadow, highlight, midtone, and vivid focal
 * accent colors directly from the background image pixels (e.g. dark forest patches
 * beneath bright green grass blades, or midnight indigo / fiery orange from Firewatch).
 */
export function extractImagePalette(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): SampledPalette {
  const totalPixels = width * height;
  const step = Math.max(1, Math.floor(totalPixels / 4500));
  const samples: Array<{ r: number; g: number; b: number; lum: number; score: number }> = [];

  for (let i = 0; i < totalPixels; i += step) {
    const o = i * 4;
    if (rgba[o + 3] < 128) continue;
    const r = rgba[o];
    const g = rgba[o + 1];
    const b = rgba[o + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const sat = rgbSaturation(r, g, b);
    // Favor saturated mid-to-bright focal pixels for the accent color
    const lumWeight = lum > 35 && lum < 235 ? 1 : 0.25;
    samples.push({ r, g, b, lum, score: sat * lumWeight });
  }

  if (samples.length === 0) {
    const fallback: RgbColor = { r: 16, g: 48, b: 12 };
    const lightFb: RgbColor = { r: 220, g: 235, b: 215 };
    return {
      dark: fallback,
      darkHex: rgbToHex(fallback),
      light: lightFb,
      lightHex: rgbToHex(lightFb),
      accent: { r: 44, g: 138, b: 36 },
      accentHex: '#2c8a24',
      mid: { r: 62, g: 108, b: 54 },
      midHex: '#3e6c36',
    };
  }

  samples.sort((a, b) => a.lum - b.lum);
  const n = samples.length;

  // Deep shadow patch (bottom 2%..12% luminance band — real natural shadows beneath blades/trees)
  const dark = averageSliceColor(samples, n * 0.02, Math.max(n * 0.12, n * 0.02 + 1));
  // Midtone band (42%..58%)
  const mid = averageSliceColor(samples, n * 0.42, Math.max(n * 0.58, n * 0.42 + 1));
  // Bright highlight band (88%..98%)
  const light = averageSliceColor(samples, n * 0.88, Math.max(n * 0.98, n * 0.88 + 1));

  // Vivid focal accent color: average top 5% most saturated pixels
  const bySat = [...samples].sort((a, b) => b.score - a.score);
  const accent = averageSliceColor(bySat, 0, Math.max(1, n * 0.05));

  return {
    dark,
    darkHex: rgbToHex(dark),
    light,
    lightHex: rgbToHex(light),
    accent,
    accentHex: rgbToHex(accent),
    mid,
    midHex: rgbToHex(mid),
  };
}

/**
 * Composite a burnt-in design overlay onto the intact 1:1 background image pixels
 * using the image's own sampled shadow & highlight negative-space colors.
 * Every pixel keeps subtle original texture grain so the background never looks overwritten.
 */
export function applyBurnInComposite(
  bgRgba: Uint8ClampedArray,
  mask: Uint8Array,
  palette: SampledPalette,
  options: {
    strength: number;
    dualTone: boolean;
    invert: boolean;
    burnColor?: RgbColor;
    highlightColor?: RgbColor;
  }
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(bgRgba.length);
  const strength = clamp(options.strength, 0, 0.96);
  const darkCol = options.burnColor ?? palette.dark;
  const lightCol = options.highlightColor ?? palette.light;
  const pixelCount = mask.length;

  for (let i = 0; i < pixelCount; i++) {
    const o = i * 4;
    const br = bgRgba[o];
    const bg = bgRgba[o + 1];
    const bb = bgRgba[o + 2];
    const ba = bgRgba[o + 3];

    // Normalized mask strength [0..1]
    const rawMask = mask[i] / 255;
    const burnAmount = (options.invert ? 1 - rawMask : rawMask) * strength;

    if (burnAmount > 0.004) {
      // Blend toward the background's own deep shadow tone while preserving ~30% local texture grain
      const bgLum = (0.299 * br + 0.587 * bg + 0.114 * bb) / 255;
      const grainBoost = 0.72 + bgLum * 0.58;
      const targetR = clamp(darkCol.r * grainBoost, 0, 255);
      const targetG = clamp(darkCol.g * grainBoost, 0, 255);
      const targetB = clamp(darkCol.b * grainBoost, 0, 255);

      out[o] = clamp(Math.round(br * (1 - burnAmount) + targetR * burnAmount), 0, 255);
      out[o + 1] = clamp(Math.round(bg * (1 - burnAmount) + targetG * burnAmount), 0, 255);
      out[o + 2] = clamp(Math.round(bb * (1 - burnAmount) + targetB * burnAmount), 0, 255);
      out[o + 3] = ba;
    } else if (options.dualTone) {
      // Gentle sunlit lift on bright negative space using the background's own highlight tone
      const lift = strength * 0.14;
      out[o] = clamp(Math.round(br * (1 - lift) + lightCol.r * lift), 0, 255);
      out[o + 1] = clamp(Math.round(bg * (1 - lift) + lightCol.g * lift), 0, 255);
      out[o + 2] = clamp(Math.round(bb * (1 - lift) + lightCol.b * lift), 0, 255);
      out[o + 3] = ba;
    } else {
      out[o] = br;
      out[o + 1] = bg;
      out[o + 2] = bb;
      out[o + 3] = ba;
    }
  }

  return out;
}

/**
 * When a background image has smooth, bright tones (like pool water caustics or daylight
 * clouds), deepen the sampled shadow color while preserving its exact hue so burnt-in
 * focal features stay sharply readable without losing natural color harmony.
 */
export function deriveDeepNegativeColor(color: RgbColor, maxLum = 78): RgbColor {
  const lum = 0.299 * color.r + 0.587 * color.g + 0.114 * color.b;
  if (lum <= maxLum || lum < 1) return color;
  const factor = clamp(maxLum / lum, 0.2, 1);
  return {
    r: Math.round(color.r * factor),
    g: Math.round(color.g * factor),
    b: Math.round(color.b * factor),
  };
}

/**
 * Compute pixel-space overlay bounding box (center, width, height) for Pixlr-style
 * interactive canvas transform handles.
 */
export function computeOverlayBounds(
  canvasW: number,
  canvasH: number,
  srcW: number,
  srcH: number,
  transform: { x: number; y: number; scale: number }
): { cx: number; cy: number; w: number; h: number } {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const canvasRatio = canvasW / Math.max(1, canvasH);
  const srcRatio = safeSrcW / safeSrcH;

  let baseW = canvasW;
  let baseH = canvasH;
  if (srcRatio > canvasRatio) {
    baseW = canvasW;
    baseH = baseW / srcRatio;
  } else {
    baseH = canvasH;
    baseW = baseH * srcRatio;
  }

  const s = clamp(transform.scale, 0.12, 3.0);
  return {
    cx: transform.x * canvasW,
    cy: transform.y * canvasH,
    w: baseW * s,
    h: baseH * s,
  };
}

/**
 * Apply soft smoothstep edge feathering to a mask buffer based on an overlay's
 * pixel bounding rectangle so overlays dissolve naturally into water, clouds, or grass.
 */
export function applyFeatherMask(
  mask: Uint8Array,
  width: number,
  height: number,
  feather: number
): Uint8Array {
  const f = clamp(feather, 0, 1);
  if (f <= 0.005) return mask;
  const out = new Uint8Array(mask.length);
  const cx = width * 0.5;
  const cy = height * 0.5;
  const rx = Math.max(1, width * 0.5);
  const ry = Math.max(1, height * 0.5);
  // Inner crisp zone shrinks smoothly as feather rises
  const inner = 1 - f * 0.65;

  for (let y = 0; y < height; y++) {
    const dy = (y - cy) / ry;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const m = mask[row + x];
      if (m === 0) continue;
      const dx = (x - cx) / rx;
      // Super-ellipse distance preserves rectangular framing better than a tiny circle
      const d = Math.pow(Math.abs(dx), 3) + Math.pow(Math.abs(dy), 3);
      const normDist = Math.pow(d, 1 / 3);
      let weight = 1;
      if (normDist > inner) {
        const t = clamp((normDist - inner) / Math.max(0.05, 1.02 - inner), 0, 1);
        weight = 1 - t * t * (3 - 2 * t);
      }
      out[row + x] = Math.round(m * weight);
    }
  }
  return out;
}

/**
 * Parse a #RRGGBB hex string into an RgbColor tuple (falls back to null on invalid input).
 */
export function parseHexColor(hex: string): RgbColor | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

/**
 * Sample the most vivid emissive/glowing color cluster (e.g. pink-red aura & back sigil
 * on the Frog-Man scene) directly from the background image pixels.
 */
export function extractEmissiveAccent(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): { color: RgbColor; hex: string } | null {
  const totalPixels = width * height;
  const step = Math.max(1, Math.floor(totalPixels / 18000));
  const hot: Array<{ r: number; g: number; b: number; score: number }> = [];

  for (let i = 0; i < totalPixels; i += step) {
    const o = i * 4;
    if (rgba[o + 3] < 128) continue;
    const r = rgba[o];
    const g = rgba[o + 1];
    const b = rgba[o + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (maxC < 105) continue;
    const sat = (maxC - minC) / Math.max(1, maxC);
    if (sat < 0.45) continue;
    const warmBonus = r > g * 1.45 ? 1.65 : 1.0;
    const score = sat * (maxC / 255) * warmBonus;
    hot.push({ r, g, b, score });
  }

  if (hot.length === 0) return null;
  hot.sort((a, b) => b.score - a.score);
  const top = hot.slice(0, Math.min(48, Math.max(8, Math.floor(hot.length * 0.15))));
  let r = 0;
  let g = 0;
  let b = 0;
  for (const p of top) {
    r += p.r;
    g += p.g;
    b += p.b;
  }
  const color: RgbColor = {
    r: Math.round(r / top.length),
    g: Math.round(g / top.length),
    b: Math.round(b / top.length),
  };
  return { color, hex: rgbToHex(color) };
}

/**
 * Compute horizontal scale and lateral offset for mapping a flat vertical mask onto a
 * receding stone corridor floor plane. `yFrac` = 0 at top (far horizon), 1 at bottom (foreground).
 */
export function computePerspectiveRowParams(
  yFrac: number,
  tilt: number,
  skewX = 0
): { scaleX: number; offsetX: number } {
  const t = clamp(yFrac, 0, 1);
  const k = clamp(tilt, 0, 1);
  const scaleX = 1 - k * 0.56 * (1 - t);
  const offsetX = skewX * (1 - t);
  return { scaleX, offsetX };
}

/**
 * Fast separable box blur over a normalized Float32Array buffer (0..1 range) for crisp
 * outer emissive blooms and inner bevel shadows.
 */
function blurFloatField(
  src: Float32Array,
  width: number,
  height: number,
  radius: number
): Float32Array {
  const r = Math.max(1, Math.round(radius));
  const tmp = new Float32Array(src.length);
  const dst = new Float32Array(src.length);
  const inv = 1 / (r * 2 + 1);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = src[row] * (r + 1);
    for (let x = 1; x <= r; x++) {
      sum += src[row + Math.min(width - 1, x)];
    }
    for (let x = 0; x < width; x++) {
      tmp[row + x] = sum * inv;
      const xOut = Math.max(0, x - r);
      const xIn = Math.min(width - 1, x + r + 1);
      sum += src[row + xIn] - src[row + xOut];
    }
  }

  for (let x = 0; x < width; x++) {
    let sum = tmp[x] * (r + 1);
    for (let y = 1; y <= r; y++) {
      sum += tmp[Math.min(height - 1, y) * width + x];
    }
    for (let y = 0; y < height; y++) {
      dst[y * width + x] = sum * inv;
      const yOut = Math.max(0, y - r);
      const yIn = Math.min(height - 1, y + r + 1);
      sum += tmp[yIn * width + x] - tmp[yOut * width + x];
    }
  }

  return dst;
}

/**
 * Build a soft foreground occlusion matte detecting glowing emissive aura subjects (like
 * the frog-man's pink-red swirling energy and dark figure standing over the spoked wheel)
 * so carved floor text naturally passes underneath them.
 */
export function buildForegroundOcclusionMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Uint8Array {
  const raw = new Float32Array(width * height);
  let sumX = 0;
  let sumY = 0;
  let wispCount = 0;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      const o = i * 4;
      const r = rgba[o];
      const g = rgba[o + 1];
      const b = rgba[o + 2];
      const chroma = r - g;
      if (r > 42 && chroma > 24 && r > b * 0.92 && x > width * 0.25 && x < width * 0.78) {
        const strength = clamp((chroma - 20) / 55, 0, 1);
        raw[i] = Math.max(raw[i], strength);
        if (strength > 0.35 && y > height * 0.38 && y < height * 0.78) {
          sumX += x;
          sumY += y;
          wispCount++;
        }
      }
    }
  }

  if (wispCount > 12) {
    const cx = sumX / wispCount;
    const cy = sumY / wispCount;
    // Solid dark body ellipse sits slightly above boots so upper letters tuck cleanly behind him
    const rxBody = width * 0.032;
    const ryBody = height * 0.068;
    const wx = cx - width * 0.034;
    const wy = cy - height * 0.056;
    const rxWheel = width * 0.056;
    const ryWheel = height * 0.058;

    for (let y = 0; y < height; y++) {
      const row = y * width;
      for (let x = 0; x < width; x++) {
        // Dampen raw wispy aura so text glows visibly underneath translucent energy mist
        raw[row + x] *= 0.42;
        const db = Math.hypot((x - cx) / rxBody, (y - (cy - height * 0.004)) / ryBody);
        const dw = Math.hypot((x - wx) / rxWheel, (y - wy) / ryWheel);
        let occ = 0;
        if (db < 1.12) {
          const o = (row + x) * 4;
          const lum = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
          // Solid torso/head/wheel occludes strongly; lighter floor aura only softly dims
          const bodyWeight = lum < 85 ? 0.92 : 0.62;
          occ = Math.max(occ, clamp((1.12 - db) / 0.34, 0, bodyWeight));
        }
        if (dw < 1.04) {
          const o = (row + x) * 4;
          const lum = 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
          if (lum < 72) {
            occ = Math.max(occ, clamp((1.04 - dw) / 0.3, 0, 0.88));
          }
        }
        if (occ > 0) raw[row + x] = Math.max(raw[row + x], occ);
      }
    }
  }

  const soft = blurFloatField(raw, width, height, Math.max(1, Math.round(width / 340)));
  const out = new Uint8Array(width * height);
  for (let i = 0; i < out.length; i++) {
    out[i] = clamp(Math.round(soft[i] * 255), 0, 255);
  }
  return out;
}

/**
 * Apply text casing transformation cleanly before canvas rendering.
 */
export function formatWordCase(
  text: string,
  mode: 'original' | 'upper' | 'lower' | 'title'
): string {
  if (mode === 'upper') return text.toUpperCase();
  if (mode === 'lower') return text.toLowerCase();
  if (mode === 'title') {
    return text
      .toLowerCase()
      .replace(/(^|[\s\-_/])([a-z])/g, (_, sep: string, ch: string) => sep + ch.toUpperCase());
  }
  return text;
}

/**
 * Format a #RRGGBB hex color with explicit alpha as a CSS rgba() string.
 */
export function hexToRgba(hex: string, alpha: number): string {
  const rgb = parseHexColor(hex) ?? { r: 0, g: 0, b: 0 };
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

/**
 * Compute normalized linear gradient start/end coordinates spanning a canvas at `angleDeg`.
 */
export function computeGradientEndpoints(
  width: number,
  height: number,
  angleDeg: number
): { x0: number; y0: number; x1: number; y1: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const cx = width * 0.5;
  const cy = height * 0.5;
  const halfLen = (Math.abs(Math.cos(rad)) * width + Math.abs(Math.sin(rad)) * height) * 0.5;
  const dx = Math.cos(rad) * halfLen;
  const dy = Math.sin(rad) * halfLen;
  return {
    x0: cx - dx,
    y0: cy - dy,
    x1: cx + dx,
    y1: cy + dy,
  };
}

/**
 * Insert an image entry at the front of a history list, deduplicating by URL and capping length.
 */
export function addToImageHistory<T extends { url: string }>(
  list: T[],
  item: T,
  maxItems = 18
): T[] {
  const filtered = list.filter((entry) => entry.url !== item.url);
  return [item, ...filtered].slice(0, Math.max(1, maxItems));
}
