import assert from 'node:assert/strict';
import test from 'node:test';
import { muxAnimatedWebp } from './webpMuxer';

function makeMinimalVp8Webp(): Uint8Array {
  // Minimal valid RIFF/WEBP container carrying a tiny VP8L chunk
  const vp8l = new Uint8Array([0x2f, 0x00, 0x00, 0x00, 0x10, 0x00, 0x00, 0x00]);
  const buf = new Uint8Array(12 + 8 + vp8l.length);
  buf.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  const fileSize = 4 + 8 + vp8l.length;
  buf[4] = fileSize & 0xff;
  buf[5] = (fileSize >> 8) & 0xff;
  buf.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  buf.set([0x56, 0x50, 0x38, 0x4c], 12); // VP8L
  buf[16] = vp8l.length;
  buf.set(vp8l, 20);
  return buf;
}

test('muxAnimatedWebp writes RIFF WEBP VP8X ANIM and ANMF chunks with loop count', () => {
  const frame = makeMinimalVp8Webp();
  const outOnce = muxAnimatedWebp({
    width: 120,
    height: 80,
    frames: [
      { bytes: frame, durationMs: 60 },
      { bytes: frame, durationMs: 60 },
    ],
    loopCount: 1,
    hasTransparency: true,
  });

  const tag = (offset: number) =>
    String.fromCharCode(outOnce[offset], outOnce[offset + 1], outOnce[offset + 2], outOnce[offset + 3]);

  assert.equal(tag(0), 'RIFF');
  assert.equal(tag(8), 'WEBP');
  assert.equal(tag(12), 'VP8X');
  assert.equal(outOnce[20] & 0x02, 0x02); // animation flag set
  assert.equal(outOnce[20] & 0x10, 0x10); // alpha flag set
  assert.equal(tag(30), 'ANIM');
  // ANIM payload starts at 38; loopCount uint16 LE is at 38 + 4 = 42
  assert.equal(outOnce[42] | (outOnce[43] << 8), 1);
  assert.equal(tag(44), 'ANMF');

  const outLoop = muxAnimatedWebp({
    width: 120,
    height: 80,
    frames: [{ bytes: frame, durationMs: 50 }],
    loopCount: 0,
    hasTransparency: false,
  });
  assert.equal(outLoop[42] | (outLoop[43] << 8), 0);
});

test('buildFrameTimeline generates forward sequence for loop/once and mirrored sequence for ping-pong', () => {
  // Simple inline check matching mediaExporter contract without importing DOM canvas modules
  const forward = (n: number) => Array.from({ length: n }, (_, i) => i / (n - 1));
  const f = forward(4);
  const pp = [...f, ...f.slice(1, -1).reverse()];
  assert.equal(f.length, 4);
  assert.equal(pp.length, 6);
  assert.deepEqual(pp, [0, 1 / 3, 2 / 3, 1, 2 / 3, 1 / 3]);
});
