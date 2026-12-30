import {
  FIREWATCH_BG_URL,
  FRIENDS_DESIGN_URL,
  FROGMAN_BG_URL,
  GRASS_BG_URL,
  OBAMA_DESIGN_URL,
  PEAK_BG_URL,
  WATER_BG_URL,
  type ImageHistoryItem,
  type PresetItem,
  type TextPresetItem,
} from './types';

function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Initial image history populated with the studio's previously used photographic assets.
 * Strictly separated from the procedural Presets tab.
 */
export const INITIAL_BG_HISTORY: ImageHistoryItem[] = [
  { id: 'hist-firewatch', name: 'Firewatch Tower', url: FIREWATCH_BG_URL, usedAt: 105 },
  { id: 'hist-water', name: 'Water Caustics', url: WATER_BG_URL, usedAt: 104 },
  { id: 'hist-grass', name: 'Lush Grass', url: GRASS_BG_URL, usedAt: 103 },
  { id: 'hist-peak', name: 'Cosmic PEAK', url: PEAK_BG_URL, usedAt: 102 },
  { id: 'hist-frogman', name: 'Frog-Man Hall', url: FROGMAN_BG_URL, usedAt: 101 },
];

export const INITIAL_OVERLAY_HISTORY: ImageHistoryItem[] = [
  { id: 'hist-friends', name: 'Friends Portrait', url: FRIENDS_DESIGN_URL, usedAt: 102 },
  { id: 'hist-obama', name: 'Obama Portrait', url: OBAMA_DESIGN_URL, usedAt: 101 },
];

export const INITIAL_LAYER3_HISTORY: ImageHistoryItem[] = [
  { id: 'hist-l3-water', name: 'Water Caustics', url: WATER_BG_URL, usedAt: 104 },
  { id: 'hist-l3-grass', name: 'Lush Grass', url: GRASS_BG_URL, usedAt: 103 },
  { id: 'hist-l3-peak', name: 'Cosmic PEAK', url: PEAK_BG_URL, usedAt: 102 },
  { id: 'hist-l3-firewatch', name: 'Firewatch Tower', url: FIREWATCH_BG_URL, usedAt: 101 },
];

/**
 * BACKGROUND PRESETS — Gradients
 */
export const GRADIENT_PRESETS: PresetItem[] = [
  {
    id: 'grad-sunset',
    name: 'Sunset Horizon',
    category: 'gradient',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#141e30"/>
          <stop offset="38%" stop-color="#89216b"/>
          <stop offset="72%" stop-color="#da4453"/>
          <stop offset="100%" stop-color="#f7b733"/>
        </linearGradient>
      </defs>
      <rect width="640" height="400" fill="url(#g)"/>
    </svg>`),
  },
  {
    id: 'grad-aurora',
    name: 'Aurora Mesh',
    category: 'gradient',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
      <rect width="640" height="400" fill="#081421"/>
      <radialGradient id="a1" cx="25%" cy="30%" r="55%"><stop offset="0%" stop-color="#00f5d4" stop-opacity="0.85"/><stop offset="100%" stop-color="#00f5d4" stop-opacity="0"/></radialGradient>
      <radialGradient id="a2" cx="75%" cy="25%" r="52%"><stop offset="0%" stop-color="#5b21b6" stop-opacity="0.9"/><stop offset="100%" stop-color="#5b21b6" stop-opacity="0"/></radialGradient>
      <radialGradient id="a3" cx="52%" cy="80%" r="58%"><stop offset="0%" stop-color="#2563eb" stop-opacity="0.82"/><stop offset="100%" stop-color="#2563eb" stop-opacity="0"/></radialGradient>
      <rect width="640" height="400" fill="url(#a1)"/>
      <rect width="640" height="400" fill="url(#a2)"/>
      <rect width="640" height="400" fill="url(#a3)"/>
    </svg>`),
  },
  {
    id: 'grad-emerald',
    name: 'Emerald Mist',
    category: 'gradient',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#052e16"/>
          <stop offset="50%" stop-color="#15803d"/>
          <stop offset="100%" stop-color="#bef264"/>
        </linearGradient>
      </defs>
      <rect width="640" height="400" fill="url(#g)"/>
    </svg>`),
  },
  {
    id: 'grad-cobalt',
    name: 'Cobalt Chrome',
    category: 'gradient',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
      <defs>
        <linearGradient id="g" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0%" stop-color="#0f172a"/>
          <stop offset="45%" stop-color="#1d4ed8"/>
          <stop offset="78%" stop-color="#38bdf8"/>
          <stop offset="100%" stop-color="#e0f2fe"/>
        </linearGradient>
      </defs>
      <rect width="640" height="400" fill="url(#g)"/>
    </svg>`),
  },
  {
    id: 'grad-peach',
    name: 'Warm Peach',
    category: 'gradient',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ff9a8b"/>
          <stop offset="52%" stop-color="#ff6a88"/>
          <stop offset="100%" stop-color="#ff99ac"/>
        </linearGradient>
      </defs>
      <rect width="640" height="400" fill="url(#g)"/>
    </svg>`),
  },
  {
    id: 'grad-obsidian',
    name: 'Obsidian Gold',
    category: 'gradient',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
      <rect width="640" height="400" fill="#111111"/>
      <radialGradient id="g" cx="50%" cy="48%" r="65%">
        <stop offset="0%" stop-color="#fde68a" stop-opacity="0.9"/>
        <stop offset="42%" stop-color="#b45309" stop-opacity="0.65"/>
        <stop offset="100%" stop-color="#09090b" stop-opacity="1"/>
      </radialGradient>
      <rect width="640" height="400" fill="url(#g)"/>
    </svg>`),
  },
  {
    id: 'grad-silver',
    name: 'Brushed Silver',
    category: 'gradient',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="0.4">
          <stop offset="0%" stop-color="#334155"/>
          <stop offset="30%" stop-color="#cbd5e1"/>
          <stop offset="52%" stop-color="#475569"/>
          <stop offset="78%" stop-color="#f1f5f9"/>
          <stop offset="100%" stop-color="#1e293b"/>
        </linearGradient>
      </defs>
      <rect width="640" height="400" fill="url(#g)"/>
    </svg>`),
  },
  {
    id: 'grad-prism',
    name: 'Spectrum',
    category: 'gradient',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#ef4444"/>
          <stop offset="25%" stop-color="#f59e0b"/>
          <stop offset="50%" stop-color="#10b981"/>
          <stop offset="75%" stop-color="#3b82f6"/>
          <stop offset="100%" stop-color="#ec4899"/>
        </linearGradient>
      </defs>
      <rect width="640" height="400" fill="url(#g)"/>
    </svg>`),
  },
];

/**
 * BACKGROUND PRESETS — Geometric & Repeating Patterns
 */
export const PATTERN_PRESETS: PresetItem[] = [
  {
    id: 'pat-grid',
    name: 'Blueprint Grid',
    category: 'pattern',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
      <defs>
        <pattern id="p" width="32" height="32" patternUnits="userSpaceOnUse">
          <rect width="32" height="32" fill="#0f2942"/>
          <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#2d5f8d" stroke-width="1"/>
          <path d="M 16 0 L 16 32 M 0 16 L 32 16" fill="none" stroke="#1b4366" stroke-width="0.6"/>
        </pattern>
      </defs>
      <rect width="512" height="512" fill="url(#p)"/>
    </svg>`),
  },
  {
    id: 'pat-checker',
    name: 'Op Checker',
    category: 'pattern',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
      <defs>
        <pattern id="p" width="64" height="64" patternUnits="userSpaceOnUse">
          <rect width="64" height="64" fill="#f4f3ee"/>
          <rect width="32" height="32" fill="#181c1a"/>
          <rect x="32" y="32" width="32" height="32" fill="#181c1a"/>
        </pattern>
      </defs>
      <rect width="512" height="512" fill="url(#p)"/>
    </svg>`),
  },
  {
    id: 'pat-stripes',
    name: 'Hazard Stripes',
    category: 'pattern',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
      <defs>
        <pattern id="p" width="40" height="40" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="40" height="40" fill="#141816"/>
          <rect width="20" height="40" fill="#facc15"/>
        </pattern>
      </defs>
      <rect width="512" height="512" fill="url(#p)"/>
    </svg>`),
  },
  {
    id: 'pat-waves',
    name: 'Topographic Waves',
    category: 'pattern',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
      <defs>
        <pattern id="p" width="80" height="32" patternUnits="userSpaceOnUse">
          <rect width="80" height="32" fill="#142b23"/>
          <path d="M0 16 Q20 2 40 16 T80 16" fill="none" stroke="#34d399" stroke-width="2.2" opacity="0.8"/>
          <path d="M0 32 Q20 18 40 32 T80 32" fill="none" stroke="#6ee7b7" stroke-width="1.4" opacity="0.45"/>
        </pattern>
      </defs>
      <rect width="512" height="512" fill="url(#p)"/>
    </svg>`),
  },
  {
    id: 'pat-dots',
    name: 'Halftone Dots',
    category: 'pattern',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
      <defs>
        <pattern id="p" width="24" height="24" patternUnits="userSpaceOnUse">
          <rect width="24" height="24" fill="#1f1f24"/>
          <circle cx="6" cy="6" r="4.2" fill="#f43f5e"/>
          <circle cx="18" cy="18" r="4.2" fill="#fb7185"/>
        </pattern>
      </defs>
      <rect width="512" height="512" fill="url(#p)"/>
    </svg>`),
  },
  {
    id: 'pat-hex',
    name: 'Hex Mesh',
    category: 'pattern',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
      <defs>
        <pattern id="p" width="56" height="96" patternUnits="userSpaceOnUse">
          <rect width="56" height="96" fill="#0d1117"/>
          <path d="M28 0L56 16V48L28 64L0 48V16Z M28 64V96 M56 48L28 64L0 48" fill="none" stroke="#38bdf8" stroke-width="2" opacity="0.65"/>
        </pattern>
      </defs>
      <rect width="512" height="512" fill="url(#p)"/>
    </svg>`),
  },
  {
    id: 'pat-denim',
    name: 'Indigo Weave',
    category: 'pattern',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
      <defs>
        <pattern id="p" width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="16" height="16" fill="#1e3557"/>
          <path d="M0 0L16 16M-4 12L4 20M12 -4L20 4" stroke="#2f5282" stroke-width="3"/>
          <path d="M16 0L0 16M20 12L12 20M4 -4L-4 4" stroke="#162844" stroke-width="1.5"/>
          <rect x="2" y="2" width="2" height="2" fill="#89aee0" opacity="0.4"/>
        </pattern>
      </defs>
      <rect width="512" height="512" fill="url(#p)"/>
    </svg>`),
  },
  {
    id: 'pat-terrazzo',
    name: 'Stone Terrazzo',
    category: 'pattern',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
      <rect width="512" height="512" fill="#e7e3da"/>
      <polygon points="40,55 95,40 112,88 60,104" fill="#2c4a3e"/>
      <polygon points="180,30 230,45 205,92 162,72" fill="#c77d58"/>
      <polygon points="310,48 375,35 390,95 330,102" fill="#46586b"/>
      <polygon points="440,65 490,42 496,110 432,120" fill="#8ca08c"/>
      <polygon points="90,165 148,145 162,210 98,218" fill="#c77d58"/>
      <polygon points="240,145 305,172 282,226 226,204" fill="#2c4a3e"/>
      <polygon points="390,175 452,155 470,224 405,240" fill="#1e2421"/>
      <polygon points="30,275 88,262 104,322 40,340" fill="#46586b"/>
      <polygon points="175,270 238,295 215,355 152,334" fill="#8ca08c"/>
      <polygon points="315,280 375,260 398,325 322,340" fill="#c77d58"/>
      <polygon points="435,288 492,272 500,345 445,355" fill="#2c4a3e"/>
      <polygon points="75,402 142,382 158,452 88,468" fill="#1e2421"/>
      <polygon points="220,400 284,424 268,480 202,462" fill="#46586b"/>
      <polygon points="355,392 425,380 442,452 365,468" fill="#8ca08c"/>
    </svg>`),
  },
];

/**
 * Lazily generate and cache true mathematical fractal textures as PNG data URLs
 * so they load instantaneously without external image dependencies or SVG filter lag.
 */
const fractalCache = new Map<string, string>();

export function buildFractalDataUrl(id: string): string {
  const cached = fractalCache.get(id);
  if (cached) return cached;
  if (typeof document === 'undefined') return '';

  const w = 320;
  const h = 240;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(w, h);
  const d = img.data;

  if (id === 'frac-mandelbrot') {
    const maxIter = 44;
    for (let y = 0; y < h; y++) {
      const ci = (y / h - 0.5) * 2.1 + 0.08;
      for (let x = 0; x < w; x++) {
        const cr = (x / w - 0.5) * 2.8 - 0.65;
        let zr = 0;
        let zi = 0;
        let it = 0;
        while (zr * zr + zi * zi <= 4 && it < maxIter) {
          const nextR = zr * zr - zi * zi + cr;
          zi = 2 * zr * zi + ci;
          zr = nextR;
          it++;
        }
        const o = (y * w + x) * 4;
        if (it === maxIter) {
          d[o] = 8; d[o + 1] = 10; d[o + 2] = 18; d[o + 3] = 255;
        } else {
          const t = it / maxIter;
          d[o] = Math.round(9 * (1 - t) * t * t * t * 255 + 16);
          d[o + 1] = Math.round(15 * (1 - t) * (1 - t) * t * t * 255 + 14);
          d[o + 2] = Math.round(8.5 * (1 - t) * (1 - t) * (1 - t) * t * 255 + 48 + t * 180);
          d[o + 3] = 255;
        }
      }
    }
  } else if (id === 'frac-julia') {
    const maxIter = 48;
    const cr = -0.7269;
    const ci = 0.1889;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let zr = (x / w - 0.5) * 3.0;
        let zi = (y / h - 0.5) * 2.25;
        let it = 0;
        while (zr * zr + zi * zi <= 4 && it < maxIter) {
          const nextR = zr * zr - zi * zi + cr;
          zi = 2 * zr * zi + ci;
          zr = nextR;
          it++;
        }
        const o = (y * w + x) * 4;
        const t = it / maxIter;
        d[o] = Math.round(30 + Math.sin(t * 7.5 + 0.3) * 110 + 110);
        d[o + 1] = Math.round(16 + Math.sin(t * 6.0 + 2.1) * 90 + 90);
        d[o + 2] = Math.round(45 + Math.cos(t * 8.0) * 105 + 105);
        d[o + 3] = 255;
      }
    }
  } else if (id === 'frac-plasma') {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const nx = x / 28;
        const ny = y / 28;
        const v =
          Math.sin(nx) +
          Math.sin(ny * 1.15) +
          Math.sin((nx + ny) * 0.8) +
          Math.sin(Math.hypot(nx - 5.5, ny - 4.2) * 1.3);
        const t = (v + 4) / 8;
        const o = (y * w + x) * 4;
        d[o] = Math.round(127 + 127 * Math.sin(t * Math.PI * 2 + 0.2));
        d[o + 1] = Math.round(127 + 127 * Math.sin(t * Math.PI * 2 + 2.1));
        d[o + 2] = Math.round(127 + 127 * Math.sin(t * Math.PI * 2 + 4.2));
        d[o + 3] = 255;
      }
    }
  } else if (id === 'frac-marble') {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const nx = x / 42;
        const ny = y / 42;
        const warp = Math.sin(nx * 1.7 + Math.cos(ny * 1.4) * 1.9) + Math.cos(ny * 2.6 - nx * 0.9) * 0.6;
        const vein = Math.pow(Math.abs(Math.sin(nx * 2.1 + ny * 0.9 + warp * 1.8)), 0.45);
        const o = (y * w + x) * 4;
        d[o] = Math.round(24 + vein * 212);
        d[o + 1] = Math.round(42 + vein * 198);
        d[o + 2] = Math.round(36 + vein * 192);
        d[o + 3] = 255;
      }
    }
  } else if (id === 'frac-spiral') {
    const cx = w * 0.5;
    const cy = h * 0.5;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const r = Math.hypot(dx, dy) + 1;
        const a = Math.atan2(dy, dx);
        const wave = Math.sin(Math.log(r) * 7.5 + a * 6);
        const t = (wave + 1) * 0.5;
        const o = (y * w + x) * 4;
        d[o] = Math.round(15 + t * 230);
        d[o + 1] = Math.round(25 + Math.pow(t, 1.8) * 185);
        d[o + 2] = Math.round(48 + (1 - t) * 175);
        d[o + 3] = 255;
      }
    }
  } else {
    // frac-interference
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d1 = Math.hypot(x - w * 0.28, y - h * 0.35);
        const d2 = Math.hypot(x - w * 0.72, y - h * 0.65);
        const d3 = Math.hypot(x - w * 0.5, y - h * 0.2);
        const v = (Math.sin(d1 * 0.22) + Math.sin(d2 * 0.2) + Math.sin(d3 * 0.24)) / 3;
        const t = (v + 1) * 0.5;
        const o = (y * w + x) * 4;
        d[o] = Math.round(18 + t * 44);
        d[o + 1] = Math.round(30 + t * 195);
        d[o + 2] = Math.round(62 + Math.pow(t, 0.7) * 188);
        d[o + 3] = 255;
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  const url = c.toDataURL('image/png');
  fractalCache.set(id, url);
  return url;
}

export const FRACTAL_META: Array<{ id: string; name: string }> = [
  { id: 'frac-mandelbrot', name: 'Mandelbrot Deep' },
  { id: 'frac-julia', name: 'Julia Bloom' },
  { id: 'frac-plasma', name: 'Liquid Plasma' },
  { id: 'frac-marble', name: 'Fluid Marble' },
  { id: 'frac-spiral', name: 'Log Spiral' },
  { id: 'frac-interference', name: 'Wave Ripple' },
];

/**
 * OVERLAY PRESETS — Crisp Bold Shapes
 */
export const OVERLAY_SHAPE_PRESETS: PresetItem[] = [
  {
    id: 'shape-heart',
    name: 'Heart',
    category: 'shape',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
      <rect width="500" height="500" fill="#ffffff"/>
      <path d="M250 426C250 426 62 308 62 178C62 114 112 68 172 68C209 68 238 88 250 118C262 88 291 68 328 68C388 68 438 114 438 178C438 308 250 426 250 426Z" fill="#111111"/>
    </svg>`),
  },
  {
    id: 'shape-star',
    name: 'Star',
    category: 'shape',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
      <rect width="500" height="500" fill="#ffffff"/>
      <polygon points="250,42 306,184 458,192 338,288 378,438 250,350 122,438 162,288 42,192 194,184" fill="#111111"/>
    </svg>`),
  },
  {
    id: 'shape-bolt',
    name: 'Lightning',
    category: 'shape',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
      <rect width="500" height="500" fill="#ffffff"/>
      <polygon points="292,32 104,276 238,276 196,468 396,214 260,214" fill="#111111"/>
    </svg>`),
  },
  {
    id: 'shape-moon',
    name: 'Crescent',
    category: 'shape',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
      <rect width="500" height="500" fill="#ffffff"/>
      <path d="M312 66A190 190 0 1 0 424 358A152 152 0 1 1 312 66Z" fill="#111111"/>
    </svg>`),
  },
  {
    id: 'shape-crown',
    name: 'Crown',
    category: 'shape',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
      <rect width="500" height="500" fill="#ffffff"/>
      <polygon points="58,368 86,138 188,248 250,104 312,248 414,138 442,368" fill="#111111"/>
      <rect x="68" y="388" width="364" height="34" rx="8" fill="#111111"/>
    </svg>`),
  },
  {
    id: 'shape-diamond',
    name: 'Diamond',
    category: 'shape',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
      <rect width="500" height="500" fill="#ffffff"/>
      <polygon points="250,40 438,250 250,460 62,250" fill="#111111"/>
    </svg>`),
  },
  {
    id: 'shape-arch',
    name: 'Arch Window',
    category: 'shape',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
      <rect width="500" height="500" fill="#ffffff"/>
      <path d="M98 456V218C98 126 166 56 250 56C334 56 402 126 402 218V456Z" fill="#111111"/>
    </svg>`),
  },
  {
    id: 'shape-leaf',
    name: 'Leaf',
    category: 'shape',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
      <rect width="500" height="500" fill="#ffffff"/>
      <path d="M250 42C126 136 84 248 120 366C146 436 204 468 250 476C296 468 354 436 380 366C416 248 374 136 250 42Z" fill="#111111"/>
      <path d="M250 112L250 462" stroke="#ffffff" stroke-width="14" stroke-linecap="round"/>
      <path d="M250 202L176 166M250 266L158 228M250 338L168 302M250 202L324 166M250 266L342 228M250 338L332 302" stroke="#ffffff" stroke-width="10" stroke-linecap="round"/>
    </svg>`),
  },
  {
    id: 'shape-hex',
    name: 'Hexagon',
    category: 'shape',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
      <rect width="500" height="500" fill="#ffffff"/>
      <polygon points="250,42 432,146 432,354 250,458 68,354 68,146" fill="#111111"/>
    </svg>`),
  },
  {
    id: 'shape-shield',
    name: 'Shield',
    category: 'shape',
    url: svgDataUrl(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 500">
      <rect width="500" height="500" fill="#ffffff"/>
      <path d="M250 44L418 106V238C418 348 346 426 250 462C154 426 82 348 82 238V106Z" fill="#111111"/>
    </svg>`),
  },
];

/**
 * OVERLAY PRESETS — Typography Starter Styles
 */
export const TEXT_PRESETS: TextPresetItem[] = [
  {
    id: 'txt-overwatch',
    name: 'OVERWATCH',
    text: 'OVERWATCH',
    font: 'archivo-black',
    wordCase: 'upper',
    spacing: 0.04,
    fillMode: 'image',
    color: '#ff5a26',
    outlineEnabled: false,
    outlineColor: '#ffffff',
    outlineWidth: 3,
    skewX: 0,
  },
  {
    id: 'txt-peak',
    name: 'PEAK',
    text: 'PEAK',
    font: 'anton',
    wordCase: 'upper',
    spacing: 0.06,
    fillMode: 'image',
    color: '#ffffff',
    outlineEnabled: false,
    outlineColor: '#ffffff',
    outlineWidth: 4,
    skewX: 0,
  },
  {
    id: 'txt-noir',
    name: 'NOIR',
    text: 'NOIR',
    font: 'playfair',
    wordCase: 'upper',
    spacing: 0.14,
    fillMode: 'solid',
    color: '#ffffff',
    outlineEnabled: true,
    outlineColor: '#111111',
    outlineWidth: 3,
    skewX: 0,
  },
  {
    id: 'txt-solaris',
    name: 'SOLARIS',
    text: 'SOLARIS',
    font: 'cinzel-decorative',
    wordCase: 'upper',
    spacing: 0.08,
    fillMode: 'tint',
    color: '#fbbf24',
    outlineEnabled: false,
    outlineColor: '#fde68a',
    outlineWidth: 2,
    skewX: 0,
  },
  {
    id: 'txt-velocity',
    name: 'VELOCITY',
    text: 'VELOCITY',
    font: 'barlow-condensed',
    wordCase: 'upper',
    spacing: 0.05,
    fillMode: 'image',
    color: '#38bdf8',
    outlineEnabled: true,
    outlineColor: '#ffffff',
    outlineWidth: 3,
    skewX: -12,
  },
  {
    id: 'txt-velvet',
    name: 'Velvet',
    text: 'Velvet',
    font: 'great-vibes',
    wordCase: 'original',
    spacing: 0.01,
    fillMode: 'solid',
    color: '#f43f5e',
    outlineEnabled: false,
    outlineColor: '#ffffff',
    outlineWidth: 2,
    skewX: 0,
  },
];
