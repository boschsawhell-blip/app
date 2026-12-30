import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addToImageHistory,
  applyBurnInComposite,
  applyContrast,
  applyFeatherMask,
  boxBlurGray,
  buildForegroundOcclusionMask,
  buildVectorSvg,
  clamp,
  computeContourMask,
  computeFillRect,
  computeGradientEndpoints,
  computeMaskCoverage,
  computeOverlayBounds,
  computePerspectiveRowParams,
  computeSobelEdges,
  computeStencilMask,
  deriveDeepNegativeColor,
  extractEmissiveAccent,
  extractImagePalette,
  formatAspectRatio,
  formatWordCase,
  generateHalftoneDots,
  generateSingleLoopRibbonPath,
  hexToRgba,
  parseHexColor,
  pointInPolygon,
  rgbaToLuminance,
  rgbToHex,
  simplifyPath,
} from './snipEngine';
import { FONT_CATALOG, FONT_CATEGORIES, getFontDefinition, getFontSpec } from './fonts';

test('clamp constrains values to bounds', () => {
  assert.equal(clamp(-5, 0, 10), 0);
  assert.equal(clamp(4, 0, 10), 4);
  assert.equal(clamp(99, 0, 10), 10);
});

test('formatAspectRatio recognizes standard ratios including Obama 399x501 portrait', () => {
  assert.equal(formatAspectRatio(399, 501), '4:5');
  assert.equal(formatAspectRatio(554, 554), '1:1');
  assert.equal(formatAspectRatio(1920, 1080), '16:9');
  assert.equal(formatAspectRatio(800, 600), '4:3');
});

test('rgbaToLuminance handles opaque black, white, and transparent pixels', () => {
  const rgba = new Uint8ClampedArray([
    0, 0, 0, 255,       // black -> 0
    255, 255, 255, 255, // white -> 255
    0, 0, 0, 0,         // transparent -> white (255)
  ]);
  const lum = rgbaToLuminance(rgba, 3, 1);
  assert.equal(lum[0], 0);
  assert.equal(Math.round(lum[1]), 255);
  assert.equal(lum[2], 255);
});

test('boxBlurGray preserves uniform field and smooths sharp impulse', () => {
  const w = 9;
  const h = 9;
  const uniform = new Float32Array(w * h).fill(120);
  const blurredUniform = boxBlurGray(uniform, w, h, 2);
  for (let i = 0; i < blurredUniform.length; i++) {
    assert.ok(Math.abs(blurredUniform[i] - 120) < 0.01);
  }

  const impulse = new Float32Array(w * h).fill(0);
  impulse[4 * w + 4] = 255;
  const blurred = boxBlurGray(impulse, w, h, 1);
  assert.ok(blurred[4 * w + 4] < 255);
  assert.ok(blurred[4 * w + 4] > 0);
  assert.ok(blurred[4 * w + 3] > 0);
});

test('applyContrast amplifies contrast and supports inversion', () => {
  const src = new Float32Array([64, 128, 192]);
  const out = applyContrast(src, 2, false);
  assert.equal(out[0], 0);
  assert.equal(out[1], 128);
  assert.equal(out[2], 255);

  const inv = applyContrast(src, 1, true);
  assert.equal(inv[0], 191);
  assert.equal(inv[1], 127);
  assert.equal(inv[2], 63);
});

test('computeSobelEdges detects vertical edge sharply', () => {
  const w = 8;
  const h = 8;
  const lum = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      lum[y * w + x] = x < 4 ? 20 : 230;
    }
  }
  const edges = computeSobelEdges(lum, w, h);
  assert.ok(edges[4 * w + 3] > 80);
  assert.ok(edges[4 * w + 1] < 1);
});

test('computeStencilMask keeps dark shapes and flips on invert', () => {
  const w = 24;
  const h = 24;
  const lum = new Float32Array(w * h).fill(240);
  // Dark square in center
  for (let y = 8; y < 16; y++) {
    for (let x = 8; x < 16; x++) {
      lum[y * w + x] = 20;
    }
  }

  const normal = computeStencilMask(lum, w, h, {
    threshold: 128,
    contrast: 1.2,
    detailBoost: 0.4,
    invert: false,
    smoothing: 0,
  });
  assert.equal(normal[12 * w + 12], 255);
  assert.equal(normal[1 * w + 1], 0);

  const inverted = computeStencilMask(lum, w, h, {
    threshold: 128,
    contrast: 1.2,
    detailBoost: 0.4,
    invert: true,
    smoothing: 0,
  });
  assert.equal(inverted[12 * w + 12], 0);
  assert.equal(inverted[1 * w + 1], 255);
});

test('computeContourMask outlines shape perimeter', () => {
  const w = 32;
  const h = 32;
  const lum = new Float32Array(w * h).fill(245);
  for (let y = 8; y < 24; y++) {
    for (let x = 8; x < 24; x++) {
      lum[y * w + x] = 15;
    }
  }
  const mask = computeContourMask(lum, w, h, {
    threshold: 140,
    contrast: 1.2,
    strokeWidth: 2,
    invert: false,
    smoothing: 0,
  });
  const cov = computeMaskCoverage(mask);
  assert.ok(cov > 5 && cov < 65, `expected outline coverage, got ${cov}%`);
  assert.equal(mask[16 * w + 16], 0); // interior stays hollow
  assert.equal(mask[16 * w + 8], 255); // border edge kept
});

test('generateSingleLoopRibbonPath returns valid closed loop inside canvas bounds', () => {
  const w = 80;
  const h = 100;
  const lum = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      lum[y * w + x] = x < 40 ? 30 : 230;
    }
  }
  const path = generateSingleLoopRibbonPath(lum, w, h, {
    bands: 12,
    contrast: 1.2,
    invert: false,
    smoothing: 0,
    sampleStep: 8,
  });
  assert.ok(path.length > 50, 'should produce rich single-loop polygon');
  for (const pt of path) {
    assert.ok(pt.x >= 0 && pt.x <= w, `x out of bounds: ${pt.x}`);
    assert.ok(pt.y >= 0 && pt.y <= h, `y out of bounds: ${pt.y}`);
  }
  // Darker left half should have wider vertical span in the first band than lighter right half
  const firstTopLeft = path[0].y;
  const firstTopRight = path[10].y;
  assert.ok(
    firstTopLeft < firstTopRight,
    `dark left side (${firstTopLeft}) should sit higher/thicker than bright right side (${firstTopRight})`
  );
});

test('generateHalftoneDots sizes dots proportionally to darkness', () => {
  const w = 80;
  const h = 80;
  const lum = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      lum[y * w + x] = x < 40 ? 10 : 245;
    }
  }
  const dots = generateHalftoneDots(lum, w, h, {
    columns: 16,
    contrast: 1.0,
    invert: false,
    smoothing: 0,
  });
  const leftDots = dots.filter((d) => d.x < 35);
  const rightDots = dots.filter((d) => d.x > 45);
  assert.ok(leftDots.length > 0);
  const avgLeft = leftDots.reduce((s, d) => s + d.r, 0) / leftDots.length;
  const avgRight =
    rightDots.length > 0 ? rightDots.reduce((s, d) => s + d.r, 0) / rightDots.length : 0;
  assert.ok(avgLeft > avgRight + 0.5);
});

test('pointInPolygon detects interior and exterior points accurately', () => {
  const square = [
    { x: 10, y: 10 },
    { x: 30, y: 10 },
    { x: 30, y: 30 },
    { x: 10, y: 30 },
  ];
  assert.equal(pointInPolygon(20, 20, square), true);
  assert.equal(pointInPolygon(5, 20, square), false);
  assert.equal(pointInPolygon(20, 35, square), false);
});

test('simplifyPath reduces collinear points while preserving corners', () => {
  const line = [
    { x: 0, y: 0 },
    { x: 10, y: 0.1 },
    { x: 20, y: 0 },
    { x: 30, y: 20 },
    { x: 40, y: 20 },
  ];
  const simplified = simplifyPath(line, 0.5);
  assert.ok(simplified.length < line.length);
  assert.deepEqual(simplified[0], { x: 0, y: 0 });
  assert.deepEqual(simplified[simplified.length - 1], { x: 40, y: 20 });
});

test('computeFillRect handles cover, contain, and tile modes', () => {
  const cover = computeFillRect(400, 500, 500, 500, 'cover', 1, 0, 0);
  assert.equal(cover.h, 500);
  assert.equal(cover.w, 500);
  assert.equal(cover.x, -50);

  const contain = computeFillRect(400, 500, 500, 500, 'contain', 1, 0, 0);
  assert.equal(contain.w, 400);
  assert.equal(contain.h, 400);
  assert.equal(contain.y, 50);

  const tile = computeFillRect(400, 500, 554, 554, 'tile', 0.5, 0, 0);
  assert.equal(tile.w, 277);
  assert.equal(tile.h, 277);
});

test('buildVectorSvg produces valid standalone SVG with clipPath', () => {
  const svg = buildVectorSvg({
    width: 399,
    height: 501,
    algorithm: 'ribbon',
    ribbonPath: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ],
  });
  assert.ok(svg.includes('<svg'));
  assert.ok(svg.includes('viewBox="0 0 399 501"'));
  assert.ok(svg.includes('<clipPath id="snip-clip">'));
  assert.ok(svg.includes('Z'));
});

test('rgbToHex formats RGB channels cleanly', () => {
  assert.equal(rgbToHex({ r: 12, g: 48, b: 8 }), '#0c3008');
  assert.equal(rgbToHex({ r: 255, g: 0, b: 128 }), '#ff0080');
});

test('extractImagePalette finds dark grass patches, highlights, and vivid focal accent', () => {
  const w = 10;
  const h = 10;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (i < 20) {
      // Deep dark green patch beneath blades
      rgba[o] = 10;
      rgba[o + 1] = 42;
      rgba[o + 2] = 6;
    } else if (i < 80) {
      // Lush mid grass
      rgba[o] = 48;
      rgba[o + 1] = 148;
      rgba[o + 2] = 32;
    } else {
      // Bright sunlit blade tips
      rgba[o] = 132;
      rgba[o + 1] = 224;
      rgba[o + 2] = 88;
    }
    rgba[o + 3] = 255;
  }

  const palette = extractImagePalette(rgba, w, h);
  assert.ok(palette.dark.g > palette.dark.r && palette.dark.g < 80);
  assert.ok(palette.light.g > 180);
  assert.ok(palette.accent.g > palette.accent.r);
  assert.match(palette.darkHex, /^#[0-9a-f]{6}$/);
});

test('applyBurnInComposite darkens focal mask toward sampled shadow while preserving background grain', () => {
  const bgRgba = new Uint8ClampedArray([
    80, 180, 60, 255,   // pixel 0: inside burned-in mask
    80, 180, 60, 255,   // pixel 1: outside mask (untouched background)
  ]);
  const mask = new Uint8Array([255, 0]);
  const palette = {
    dark: { r: 10, g: 38, b: 8 },
    darkHex: '#0a2608',
    light: { r: 180, g: 235, b: 140 },
    lightHex: '#b4eb8c',
    accent: { r: 45, g: 165, b: 35 },
    accentHex: '#2da523',
    mid: { r: 52, g: 132, b: 42 },
    midHex: '#34842a',
  };

  const result = applyBurnInComposite(bgRgba, mask, palette, {
    strength: 0.78,
    dualTone: false,
    invert: false,
  });

  // Burned-in pixel is noticeably darker than original green, yet stays green (not black/white)
  assert.ok(result[1] < 90, `expected burned green < 90, got ${result[1]}`);
  assert.ok(result[1] > result[0], 'burned pixel should preserve green hue from grass');
  // Unmasked pixel stays 100% untouched original grass
  assert.equal(result[4], 80);
  assert.equal(result[5], 180);
  assert.equal(result[6], 60);
});

test('deriveDeepNegativeColor preserves hue while deepening bright water tones', () => {
  const brightWater = { r: 18, g: 175, b: 220 };
  const deep = deriveDeepNegativeColor(brightWater, 74);
  const lum = 0.299 * deep.r + 0.587 * deep.g + 0.114 * deep.b;
  assert.ok(lum <= 75, `expected deepened lum <= 75, got ${lum}`);
  // Still rich cyan-blue hue
  assert.ok(deep.b > deep.g && deep.g > deep.r);

  // Already-dark grass shadow passes through untouched
  const darkGrass = { r: 12, g: 44, b: 8 };
  assert.deepEqual(deriveDeepNegativeColor(darkGrass, 74), darkGrass);
});

test('computeOverlayBounds preserves aspect ratio and centers accurately', () => {
  const b = computeOverlayBounds(1000, 1000, 500, 1000, {
    x: 0.5,
    y: 0.5,
    scale: 0.8,
  });
  assert.equal(b.cx, 500);
  assert.equal(b.cy, 500);
  assert.equal(b.h, 800);
  assert.equal(b.w, 400);
});

test('applyFeatherMask preserves center and smoothly softens outer border', () => {
  const w = 40;
  const h = 40;
  const mask = new Uint8Array(w * h).fill(255);
  const soft = applyFeatherMask(mask, w, h, 0.7);
  assert.equal(soft[20 * w + 20], 255);
  assert.ok(soft[0] < 100, `expected soft corner < 100, got ${soft[0]}`);
});

test('parseHexColor and extractEmissiveAccent isolate vivid pink-red aura glow', () => {
  assert.deepEqual(parseHexColor('#d2046a'), { r: 210, g: 4, b: 106 });
  assert.equal(parseHexColor('not-a-color'), null);

  const w = 20;
  const h = 20;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const o = i * 4;
    if (i < 16) {
      rgba[o] = 218;
      rgba[o + 1] = 12;
      rgba[o + 2] = 108;
    } else {
      rgba[o] = 18;
      rgba[o + 1] = 36;
      rgba[o + 2] = 30;
    }
    rgba[o + 3] = 255;
  }
  const emissive = extractEmissiveAccent(rgba, w, h);
  assert.ok(emissive !== null);
  assert.ok(emissive!.color.r > 180 && emissive!.color.b > 80 && emissive!.color.g < 40);
});

test('computePerspectiveRowParams narrows distant horizon edge cleanly', () => {
  const top = computePerspectiveRowParams(0, 0.6);
  const bottom = computePerspectiveRowParams(1, 0.6);
  assert.ok(top.scaleX < bottom.scaleX);
  assert.equal(bottom.scaleX, 1);
});

test('formatWordCase handles upper, lower, title, and original casing', () => {
  assert.equal(formatWordCase('overwatch hero', 'upper'), 'OVERWATCH HERO');
  assert.equal(formatWordCase('OVERWATCH HERO', 'lower'), 'overwatch hero');
  assert.equal(formatWordCase('frog-man hall', 'title'), 'Frog-Man Hall');
  assert.equal(formatWordCase('OverWatch', 'original'), 'OverWatch');
});

test('hexToRgba converts hex and clamps alpha cleanly', () => {
  assert.equal(hexToRgba('#ff8000', 0.5), 'rgba(255, 128, 0, 0.500)');
  assert.equal(hexToRgba('#000000', -1), 'rgba(0, 0, 0, 0.000)');
  assert.equal(hexToRgba('#ffffff', 2), 'rgba(255, 255, 255, 1.000)');
  assert.equal(hexToRgba('invalid', 0.4), 'rgba(0, 0, 0, 0.400)');
});

test('computeGradientEndpoints returns symmetric endpoints centered on canvas', () => {
  const horiz = computeGradientEndpoints(1000, 500, 90);
  assert.ok(Math.abs((horiz.x0 + horiz.x1) * 0.5 - 500) < 0.01);
  assert.ok(Math.abs((horiz.y0 + horiz.y1) * 0.5 - 250) < 0.01);
  assert.ok(horiz.x1 > horiz.x0);

  const vert = computeGradientEndpoints(800, 600, 180);
  assert.ok(Math.abs((vert.x0 + vert.x1) * 0.5 - 400) < 0.01);
  assert.ok(Math.abs((vert.y0 + vert.y1) * 0.5 - 300) < 0.01);
  assert.ok(vert.y1 > vert.y0);
});

test('addToImageHistory prepends, deduplicates by url, and caps list length', () => {
  const initial = [
    { id: '1', label: 'A', url: '/a.png', width: 100, height: 100 },
    { id: '2', label: 'B', url: '/b.png', width: 100, height: 100 },
    { id: '3', label: 'C', url: '/c.png', width: 100, height: 100 },
  ];
  const deduped = addToImageHistory(initial, {
    id: '2-new',
    label: 'B2',
    url: '/b.png',
    width: 200,
    height: 200,
  });
  assert.equal(deduped.length, 3);
  assert.equal(deduped[0].label, 'B2');
  assert.deepEqual(
    deduped.map((x) => x.url),
    ['/b.png', '/a.png', '/c.png']
  );

  const capped = addToImageHistory(
    deduped,
    { id: '4', label: 'D', url: '/d.png', width: 100, height: 100 },
    2
  );
  assert.equal(capped.length, 2);
  assert.deepEqual(
    capped.map((x) => x.url),
    ['/d.png', '/b.png']
  );
});

test('FONT_CATALOG has unique ids, valid categories, and native weights', () => {
  assert.ok(FONT_CATALOG.length >= 35, `expected >=35 fonts, got ${FONT_CATALOG.length}`);
  const ids = new Set<string>();
  const validCategories = new Set<string>(FONT_CATEGORIES);
  for (const font of FONT_CATALOG) {
    assert.ok(!ids.has(font.id), `duplicate font id: ${font.id}`);
    ids.add(font.id);
    assert.ok(validCategories.has(font.category), `invalid category for ${font.id}: ${font.category}`);
    assert.ok(font.weight >= 100 && font.weight <= 900, `invalid weight for ${font.id}: ${font.weight}`);
    assert.ok(font.name.trim().length > 0);
    assert.ok(font.family.trim().length > 0);
  }
  assert.equal(getFontDefinition('nonexistent-id').id, FONT_CATALOG[0].id);
  const spec = getFontSpec('playfair');
  assert.equal(spec.weight, 700);
  assert.equal(spec.hasItalic, true);
});

test('buildForegroundOcclusionMask detects central glowing aura subject', () => {
  const w = 40;
  const h = 40;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (x >= 18 && x <= 22 && y >= 18 && y <= 24) {
        rgba[i] = 215;
        rgba[i + 1] = 10;
        rgba[i + 2] = 105;
      } else {
        rgba[i] = 15;
        rgba[i + 1] = 30;
        rgba[i + 2] = 26;
      }
      rgba[i + 3] = 255;
    }
  }
  const occ = buildForegroundOcclusionMask(rgba, w, h);
  assert.ok(occ[21 * w + 20] > 150, 'expected strong occlusion on glowing subject');
  assert.equal(occ[2 * w + 2], 0, 'expected zero occlusion in distant corner');
});
