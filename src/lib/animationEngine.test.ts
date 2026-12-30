import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ANIMATION,
  applyEasing,
  evaluateMotionFrame,
  interpolateKeyframes,
  resolveLoopTime,
} from './animationEngine';
import {
  classifyFontName,
  cleanFontDisplayName,
  getAllCategories,
  getFontDefinition,
  registerCustomFont,
  unregisterCustomFont,
} from './fonts';

test('resolveLoopTime handles loop, ping-pong, and once modes cleanly', () => {
  assert.ok(Math.abs(resolveLoopTime(5, 4, 'loop') - 0.25) < 0.001);
  assert.ok(Math.abs(resolveLoopTime(5, 4, 'ping-pong') - 0.75) < 0.001);
  assert.equal(resolveLoopTime(10, 4, 'once'), 1);
  assert.equal(resolveLoopTime(0, 4, 'once'), 0);
});

test('applyEasing satisfies boundary constraints across all curves', () => {
  for (const easing of ['linear', 'ease-in-out', 'sine', 'bounce', 'step'] as const) {
    assert.ok(Math.abs(applyEasing(0, easing)) < 0.001, `${easing}(0) should be 0`);
    const end = applyEasing(1, easing);
    assert.ok(end >= 0.99 && end <= 1.01, `${easing}(1) should be ~1, got ${end}`);
  }
});

test('interpolateKeyframes smoothly interpolates and clamps endpoints', () => {
  const kfs = [
    { id: 'a', time: 0.2, x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, hueShift: 0 },
    { id: 'b', time: 0.8, x: 0.2, y: -0.1, scale: 1.5, rotation: 90, opacity: 0.5, hueShift: 180 },
  ];
  const before = interpolateKeyframes(kfs, 0.0, 'linear');
  assert.equal(before?.overlayScale, 1);

  const mid = interpolateKeyframes(kfs, 0.5, 'linear');
  assert.ok(Math.abs((mid?.overlayOffsetX ?? 0) - 0.1) < 0.001);
  assert.ok(Math.abs((mid?.overlayScale ?? 0) - 1.25) < 0.001);
  assert.ok(Math.abs((mid?.overlayRotationDeg ?? 0) - 45) < 0.001);
  assert.ok(Math.abs((mid?.bgHueDelta ?? 0) - 90) < 0.001);

  const after = interpolateKeyframes(kfs, 1.0, 'linear');
  assert.equal(after?.overlayRotationDeg, 90);
});

test('evaluateMotionFrame animates overlay, background, and Layer 3 independently', () => {
  const frame = evaluateMotionFrame(
    {
      ...DEFAULT_ANIMATION,
      overlayPreset: 'orbit',
      bgPreset: 'hue-cycle',
      layer3Preset: 'spin',
      fxChromaticPulse: 1,
    },
    0.25
  );
  assert.ok(Math.abs(frame.overlayOffsetY) > 0.02);
  assert.ok(frame.bgHueDelta > 10);
  assert.ok(Math.abs(frame.l3RotationDeg - 90) < 1);
  assert.ok(frame.chromaticPx >= 0);
});

test('cleanFontDisplayName formats messy filenames cleanly', () => {
  assert.equal(cleanFontDisplayName('BebasNeue-Bold.woff2'), 'Bebas Neue');
  assert.equal(cleanFontDisplayName('old_english_gothic-regular.ttf'), 'old english gothic');
  assert.equal(cleanFontDisplayName('MyCustomDisplay.otf'), 'My Custom Display');
});

test('classifyFontName assigns fitting categories or creates new ones', () => {
  assert.equal(classifyFontName('BlackletterShadow.ttf').category, 'Gothic & Blackletter');
  assert.equal(classifyFontName('VelocityBrushScript.otf').category, 'Script & Calligraphy');
  assert.equal(classifyFontName('JetCodeMono.woff2').category, 'Mono & Retro');
  assert.equal(classifyFontName('NewBaskervilleSerif.ttf').category, 'Editorial Serif');
  assert.equal(classifyFontName('CleanGroteskSans.woff2').category, 'Geometric & Modern');
  assert.equal(classifyFontName('UltraImpactPoster.otf').category, 'Display & Poster');

  const weird = classifyFontName('ZorbaxFunky.ttf');
  assert.equal(weird.isNewCategory, true);
  assert.equal(weird.category, 'Custom Uploads');

  const alien = classifyFontName('AlienBubbleComic.ttf');
  assert.equal(alien.isNewCategory, true);
  assert.equal(alien.category, 'Experimental & Custom');
});

test('registerCustomFont and getAllCategories integrate uploaded fonts dynamically', () => {
  const custom = {
    id: 'test-custom-1',
    name: 'Test Y2K',
    category: 'Y2K Chrome',
    family: '"TestY2K", sans-serif',
    weight: 400,
    hasItalic: false,
    styleHint: 'Uploaded',
    isCustom: true,
  };
  registerCustomFont(custom);
  assert.equal(getFontDefinition('test-custom-1').name, 'Test Y2K');
  const cats = getAllCategories([custom]);
  assert.ok(cats.includes('Y2K Chrome'));
  unregisterCustomFont('test-custom-1');
  assert.notEqual(getFontDefinition('test-custom-1').id, 'test-custom-1');
});
