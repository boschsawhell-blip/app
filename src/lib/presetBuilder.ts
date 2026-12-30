export type CustomPresetCategory = 'gradient' | 'pattern' | 'fractal' | 'shape';

export interface GradientStop {
  color: string;
  pos: number; // 0..100
}

export interface CustomGradientParams {
  style: 'linear' | 'radial' | 'conic';
  angle: number;
  stops: GradientStop[];
}

export interface CustomPatternParams {
  style: 'checker' | 'stripes' | 'dots' | 'grid' | 'waves' | 'chevron' | 'hex' | 'cubes';
  cellSize: number;
  rotation: number;
  thickness: number;
  colorA: string;
  colorB: string;
}

export interface CustomFractalParams {
  style: 'plasma' | 'marble' | 'spiral' | 'interference' | 'julia' | 'mandelbrot' | 'voronoi';
  frequency: number;
  complexity: number;
  seed: number;
  colorA: string;
  colorB: string;
  colorC: string;
}

export interface CustomShapeParams {
  style: 'circle' | 'ring' | 'square' | 'star' | 'polygon' | 'burst' | 'diamond' | 'arch' | 'cross';
  sides: number;
  scale: number;
  rotation: number;
  strokeOnly: boolean;
  strokeWidth: number;
  fgColor: string;
  bgColor: string;
}

export interface CustomPresetRecord {
  id: string;
  name: string;
  category: CustomPresetCategory;
  url: string;
  isCustom: true;
  gradient?: CustomGradientParams;
  pattern?: CustomPatternParams;
  fractal?: CustomFractalParams;
  shape?: CustomShapeParams;
}

export const DEFAULT_GRADIENT_PARAMS: CustomGradientParams = {
  style: 'linear',
  angle: 135,
  stops: [
    { color: '#0f172a', pos: 0 },
    { color: '#7c3aed', pos: 50 },
    { color: '#fb7185', pos: 100 },
  ],
};

export const DEFAULT_PATTERN_PARAMS: CustomPatternParams = {
  style: 'stripes',
  cellSize: 36,
  rotation: 45,
  thickness: 0.45,
  colorA: '#141816',
  colorB: '#10b981',
};

export const DEFAULT_FRACTAL_PARAMS: CustomFractalParams = {
  style: 'plasma',
  frequency: 1.2,
  complexity: 0.65,
  seed: 3,
  colorA: '#0b132b',
  colorB: '#22d3ee',
  colorC: '#f43f5e',
};

export const DEFAULT_SHAPE_PARAMS: CustomShapeParams = {
  style: 'star',
  sides: 5,
  scale: 0.78,
  rotation: 0,
  strokeOnly: false,
  strokeWidth: 18,
  fgColor: '#111111',
  bgColor: '#ffffff',
};

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0');
  const num = parseInt(full.slice(0, 6), 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function lerpTri(
  c1: [number, number, number],
  c2: [number, number, number],
  c3: [number, number, number],
  t: number
): [number, number, number] {
  const cl = Math.max(0, Math.min(1, t));
  if (cl < 0.5) {
    const u = cl * 2;
    return [
      Math.round(c1[0] + (c2[0] - c1[0]) * u),
      Math.round(c1[1] + (c2[1] - c1[1]) * u),
      Math.round(c1[2] + (c2[2] - c1[2]) * u),
    ];
  }
  const u = (cl - 0.5) * 2;
  return [
    Math.round(c2[0] + (c3[0] - c2[0]) * u),
    Math.round(c2[1] + (c3[1] - c2[1]) * u),
    Math.round(c2[2] + (c3[2] - c2[2]) * u),
  ];
}

function drawPolygonPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  innerRadiusRatio = 1,
  rotRad = -Math.PI / 2
): void {
  const count = innerRadiusRatio < 0.99 ? sides * 2 : sides;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const a = rotRad + (i * Math.PI * 2) / count;
    const r = innerRadiusRatio < 0.99 && i % 2 === 1 ? radius * innerRadiusRatio : radius;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Pure renderer drawing any custom gradient, pattern, fractal, or shape directly onto a 2D canvas
 * at the exact target dimensions (never shrinking to a small square!).
 */
export function renderCustomPresetToCanvas(
  canvas: HTMLCanvasElement,
  category: CustomPresetCategory,
  params: {
    gradient?: CustomGradientParams;
    pattern?: CustomPatternParams;
    fractal?: CustomFractalParams;
    shape?: CustomShapeParams;
  },
  width: number,
  height: number
): void {
  const w = Math.max(64, Math.round(width));
  const h = Math.max(64, Math.round(height));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  if (category === 'gradient') {
    const g = params.gradient ?? DEFAULT_GRADIENT_PARAMS;
    const stops = [...g.stops].sort((a, b) => a.pos - b.pos);
    let grad: CanvasGradient;
    if (g.style === 'radial') {
      grad = ctx.createRadialGradient(w * 0.5, h * 0.5, 0, w * 0.5, h * 0.5, Math.hypot(w, h) * 0.52);
    } else if (g.style === 'conic' && 'createConicGradient' in ctx) {
      grad = ctx.createConicGradient((g.angle * Math.PI) / 180, w * 0.5, h * 0.5);
    } else {
      const rad = ((g.angle - 90) * Math.PI) / 180;
      const half = Math.hypot(w, h) * 0.5;
      const dx = Math.cos(rad) * half;
      const dy = Math.sin(rad) * half;
      grad = ctx.createLinearGradient(w * 0.5 - dx, h * 0.5 - dy, w * 0.5 + dx, h * 0.5 + dy);
    }
    for (const s of stops) {
      grad.addColorStop(Math.max(0, Math.min(1, s.pos / 100)), s.color);
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (category === 'pattern') {
    const p = params.pattern ?? DEFAULT_PATTERN_PARAMS;
    const cell = Math.max(8, Math.round(p.cellSize));
    const tile = document.createElement('canvas');
    tile.width = p.style === 'hex' ? Math.round(cell * 1.732) : cell * 2;
    tile.height = p.style === 'hex' ? cell * 3 : cell * 2;
    const tCtx = tile.getContext('2d')!;
    tCtx.fillStyle = p.colorA;
    tCtx.fillRect(0, 0, tile.width, tile.height);
    tCtx.fillStyle = p.colorB;
    tCtx.strokeStyle = p.colorB;
    const thick = Math.max(1, cell * Math.max(0.06, Math.min(0.92, p.thickness)));

    if (p.style === 'checker') {
      tCtx.fillRect(0, 0, cell, cell);
      tCtx.fillRect(cell, cell, cell, cell);
    } else if (p.style === 'stripes') {
      tCtx.fillRect(0, 0, thick * 2, tile.height);
    } else if (p.style === 'dots') {
      const r = thick * 0.55;
      tCtx.beginPath();
      tCtx.arc(cell * 0.5, cell * 0.5, r, 0, Math.PI * 2);
      tCtx.arc(cell * 1.5, cell * 1.5, r, 0, Math.PI * 2);
      tCtx.fill();
    } else if (p.style === 'grid') {
      tCtx.lineWidth = Math.max(1, thick * 0.35);
      tCtx.beginPath();
      tCtx.moveTo(0, 0); tCtx.lineTo(tile.width, 0);
      tCtx.moveTo(0, cell); tCtx.lineTo(tile.width, cell);
      tCtx.moveTo(0, 0); tCtx.lineTo(0, tile.height);
      tCtx.moveTo(cell, 0); tCtx.lineTo(cell, tile.height);
      tCtx.stroke();
    } else if (p.style === 'waves') {
      tCtx.lineWidth = Math.max(1.5, thick * 0.28);
      for (let row = 0; row <= 2; row++) {
        const y = row * cell;
        tCtx.beginPath();
        tCtx.moveTo(0, y);
        tCtx.quadraticCurveTo(cell * 0.5, y - cell * 0.45, cell, y);
        tCtx.quadraticCurveTo(cell * 1.5, y + cell * 0.45, cell * 2, y);
        tCtx.stroke();
      }
    } else if (p.style === 'chevron') {
      tCtx.lineWidth = Math.max(1.5, thick * 0.45);
      for (let row = -1; row <= 2; row++) {
        const y = row * cell;
        tCtx.beginPath();
        tCtx.moveTo(0, y + cell * 0.5);
        tCtx.lineTo(cell, y);
        tCtx.lineTo(cell * 2, y + cell * 0.5);
        tCtx.stroke();
      }
    } else if (p.style === 'hex') {
      const tw = tile.width;
      const th = tile.height;
      tCtx.lineWidth = Math.max(1.2, thick * 0.24);
      tCtx.beginPath();
      tCtx.moveTo(tw * 0.5, 0);
      tCtx.lineTo(tw, th / 6);
      tCtx.lineTo(tw, th * 0.5);
      tCtx.lineTo(tw * 0.5, (th * 2) / 3);
      tCtx.lineTo(0, th * 0.5);
      tCtx.lineTo(0, th / 6);
      tCtx.closePath();
      tCtx.moveTo(tw * 0.5, (th * 2) / 3);
      tCtx.lineTo(tw * 0.5, th);
      tCtx.stroke();
    } else {
      // isometric cubes
      tCtx.globalAlpha = 0.9;
      tCtx.beginPath();
      tCtx.moveTo(cell, 0);
      tCtx.lineTo(cell * 2, cell * 0.5);
      tCtx.lineTo(cell, cell);
      tCtx.lineTo(0, cell * 0.5);
      tCtx.closePath();
      tCtx.fill();
      tCtx.globalAlpha = 0.42;
      tCtx.beginPath();
      tCtx.moveTo(0, cell * 0.5);
      tCtx.lineTo(cell, cell);
      tCtx.lineTo(cell, cell * 2);
      tCtx.lineTo(0, cell * 1.5);
      tCtx.closePath();
      tCtx.fill();
      tCtx.globalAlpha = 1;
    }

    ctx.fillStyle = p.colorA;
    ctx.fillRect(0, 0, w, h);
    const pat = ctx.createPattern(tile, 'repeat');
    if (pat) {
      ctx.save();
      ctx.translate(w * 0.5, h * 0.5);
      ctx.rotate((p.rotation * Math.PI) / 180);
      const span = Math.hypot(w, h) * 1.25;
      ctx.fillStyle = pat;
      ctx.fillRect(-span * 0.5, -span * 0.5, span, span);
      ctx.restore();
    }
    return;
  }

  if (category === 'shape') {
    const s = params.shape ?? DEFAULT_SHAPE_PARAMS;
    ctx.fillStyle = s.bgColor;
    ctx.fillRect(0, 0, w, h);
    const cx = w * 0.5;
    const cy = h * 0.5;
    const r = Math.min(w, h) * 0.46 * Math.max(0.15, Math.min(1.2, s.scale));

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((s.rotation * Math.PI) / 180);
    ctx.fillStyle = s.fgColor;
    ctx.strokeStyle = s.fgColor;
    ctx.lineWidth = Math.max(2, s.strokeWidth);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    if (s.style === 'circle' || s.style === 'ring') {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      if (s.style === 'ring' || s.strokeOnly) {
        ctx.lineWidth = Math.max(4, s.strokeWidth);
        ctx.stroke();
      } else {
        ctx.fill();
      }
    } else if (s.style === 'square') {
      const side = r * 1.72;
      const rad = Math.min(side * 0.25, 22);
      ctx.beginPath();
      ctx.roundRect(-side * 0.5, -side * 0.5, side, side, rad);
      if (s.strokeOnly) ctx.stroke();
      else ctx.fill();
    } else if (s.style === 'diamond') {
      drawPolygonPath(ctx, 0, 0, r, 4, 1, -Math.PI / 2);
      if (s.strokeOnly) ctx.stroke();
      else ctx.fill();
    } else if (s.style === 'star') {
      drawPolygonPath(ctx, 0, 0, r, Math.max(3, Math.round(s.sides)), 0.44);
      if (s.strokeOnly) ctx.stroke();
      else ctx.fill();
    } else if (s.style === 'burst') {
      drawPolygonPath(ctx, 0, 0, r, Math.max(6, Math.round(s.sides) * 2), 0.62);
      if (s.strokeOnly) ctx.stroke();
      else ctx.fill();
    } else if (s.style === 'polygon') {
      drawPolygonPath(ctx, 0, 0, r, Math.max(3, Math.round(s.sides)), 1);
      if (s.strokeOnly) ctx.stroke();
      else ctx.fill();
    } else if (s.style === 'arch') {
      const aw = r * 1.45;
      const ah = r * 1.75;
      ctx.beginPath();
      ctx.moveTo(-aw * 0.5, ah * 0.5);
      ctx.lineTo(-aw * 0.5, -ah * 0.12);
      ctx.arc(0, -ah * 0.12, aw * 0.5, Math.PI, 0, false);
      ctx.lineTo(aw * 0.5, ah * 0.5);
      ctx.closePath();
      if (s.strokeOnly) ctx.stroke();
      else ctx.fill();
    } else {
      // cross
      const arm = r * 0.38;
      ctx.beginPath();
      ctx.rect(-arm, -r, arm * 2, r * 2);
      ctx.rect(-r, -arm, r * 2, arm * 2);
      if (s.strokeOnly) {
        ctx.strokeRect(-arm, -r, arm * 2, r * 2);
        ctx.strokeRect(-r, -arm, r * 2, arm * 2);
      } else {
        ctx.fill();
      }
    }
    ctx.restore();
    return;
  }

  // FRACTAL — computed cleanly at a fast resolution and upscaled crisp to exact aspect ratio
  const f = params.fractal ?? DEFAULT_FRACTAL_PARAMS;
  const aspect = w / h;
  const rw = aspect >= 1 ? 320 : Math.max(120, Math.round(320 * aspect));
  const rh = aspect >= 1 ? Math.max(120, Math.round(320 / aspect)) : 320;
  const off = document.createElement('canvas');
  off.width = rw;
  off.height = rh;
  const oCtx = off.getContext('2d')!;
  const img = oCtx.createImageData(rw, rh);
  const d = img.data;
  const c1 = parseHexRgb(f.colorA);
  const c2 = parseHexRgb(f.colorB);
  const c3 = parseHexRgb(f.colorC);
  const freq = Math.max(0.3, f.frequency);
  const seedOffset = f.seed * 1.37;

  // Voronoi seeds
  const pts: Array<[number, number]> = [];
  if (f.style === 'voronoi') {
    const count = Math.max(6, Math.min(28, Math.round(8 + f.complexity * 18)));
    for (let i = 0; i < count; i++) {
      const px = Math.abs(Math.sin(i * 12.9898 + f.seed * 78.233)) * rw;
      const py = Math.abs(Math.cos(i * 4.1414 + f.seed * 31.71)) * rh;
      pts.push([px, py]);
    }
  }

  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      let t = 0;
      if (f.style === 'plasma') {
        const nx = (x / rw) * 6 * freq + seedOffset;
        const ny = (y / rh) * 6 * freq + seedOffset * 0.6;
        const v =
          Math.sin(nx) +
          Math.sin(ny * 1.2) +
          Math.sin((nx + ny) * 0.75) +
          Math.sin(Math.hypot(nx - 3 * freq, ny - 3 * freq) * (1.2 + f.complexity));
        t = (v + 4) / 8;
      } else if (f.style === 'marble') {
        const nx = (x / rw) * 5 * freq + seedOffset;
        const ny = (y / rh) * 5 * freq;
        const warp = Math.sin(nx * 1.7 + Math.cos(ny * 1.5) * (1.5 + f.complexity * 1.5));
        t = Math.pow(Math.abs(Math.sin(nx * 1.8 + ny + warp * 2)), 0.52);
      } else if (f.style === 'spiral') {
        const dx = x - rw * 0.5;
        const dy = y - rh * 0.5;
        const r = Math.hypot(dx, dy) + 1;
        const a = Math.atan2(dy, dx);
        t = (Math.sin(Math.log(r) * (5 + freq * 3) + a * Math.max(2, Math.round(2 + f.complexity * 6)) + seedOffset) + 1) * 0.5;
      } else if (f.style === 'interference') {
        const d1 = Math.hypot(x - rw * 0.28, y - rh * 0.35);
        const d2 = Math.hypot(x - rw * 0.72, y - rh * 0.65);
        const d3 = Math.hypot(x - rw * 0.5, y - rh * (0.2 + (f.seed % 5) * 0.08));
        const k = 0.14 * freq;
        t = ((Math.sin(d1 * k) + Math.sin(d2 * k) + Math.sin(d3 * k)) / 3 + 1) * 0.5;
      } else if (f.style === 'voronoi') {
        let best = 1e9;
        let second = 1e9;
        for (const [px, py] of pts) {
          const dist = Math.hypot(x - px, y - py);
          if (dist < best) { second = best; best = dist; }
          else if (dist < second) second = dist;
        }
        t = Math.min(1, ((second - best) / (rw * 0.16 / freq)));
      } else {
        // mandelbrot or julia
        const maxIter = Math.round(22 + f.complexity * 34);
        const isJulia = f.style === 'julia';
        const span = 2.6 / freq;
        let zr = isJulia ? (x / rw - 0.5) * span * aspect : 0;
        let zi = isJulia ? (y / rh - 0.5) * span : 0;
        const cr = isJulia ? -0.72 + Math.sin(f.seed) * 0.08 : (x / rw - 0.5) * span * aspect - 0.55;
        const ci = isJulia ? 0.22 + Math.cos(f.seed) * 0.08 : (y / rh - 0.5) * span;
        let it = 0;
        while (zr * zr + zi * zi <= 4 && it < maxIter) {
          const nr = zr * zr - zi * zi + cr;
          zi = 2 * zr * zi + ci;
          zr = nr;
          it++;
        }
        t = it === maxIter ? 0 : it / maxIter;
      }

      const [r, g, b] = lerpTri(c1, c2, c3, t);
      const o = (y * rw + x) * 4;
      d[o] = r;
      d[o + 1] = g;
      d[o + 2] = b;
      d[o + 3] = 255;
    }
  }
  oCtx.putImageData(img, 0, 0);
  ctx.drawImage(off, 0, 0, w, h);
}

export function renderCustomPresetToDataUrl(
  category: CustomPresetCategory,
  params: {
    gradient?: CustomGradientParams;
    pattern?: CustomPatternParams;
    fractal?: CustomFractalParams;
    shape?: CustomShapeParams;
  },
  width: number,
  height: number
): string {
  const c = document.createElement('canvas');
  renderCustomPresetToCanvas(c, category, params, width, height);
  return c.toDataURL('image/png');
}
