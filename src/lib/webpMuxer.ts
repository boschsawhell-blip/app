/**
 * Pure-TypeScript RIFF/VP8X/ANIM/ANMF animated WebP muxer.
 * Takes individual WebP blobs encoded by canvas.toBlob('image/webp') and packs them into
 * a standards-compliant animated WebP container supporting full alpha and loop control:
 *   loopCount = 0 -> infinite loop (used for 'loop' and 'pingpong')
 *   loopCount = 1 -> play once and stop (used for 'once')
 */

export interface WebpFrameInput {
  bytes: Uint8Array;
  durationMs: number;
}

interface ParsedWebpChunks {
  alpha?: Uint8Array; // ALPH payload (without 8-byte chunk header)
  imageType: 'VP8 ' | 'VP8L';
  imageData: Uint8Array; // VP8 / VP8L payload (without 8-byte chunk header)
}

function readFourCC(buf: Uint8Array, offset: number): string {
  return String.fromCharCode(buf[offset], buf[offset + 1], buf[offset + 2], buf[offset + 3]);
}

function readUint32LE(buf: Uint8Array, offset: number): number {
  return (
    (buf[offset] |
      (buf[offset + 1] << 8) |
      (buf[offset + 2] << 16) |
      (buf[offset + 3] << 24)) >>>
    0
  );
}

function writeFourCC(target: Uint8Array, offset: number, cc: string): void {
  target[offset] = cc.charCodeAt(0);
  target[offset + 1] = cc.charCodeAt(1);
  target[offset + 2] = cc.charCodeAt(2);
  target[offset + 3] = cc.charCodeAt(3);
}

function writeUint16LE(target: Uint8Array, offset: number, val: number): void {
  target[offset] = val & 0xff;
  target[offset + 1] = (val >>> 8) & 0xff;
}

function writeUint24LE(target: Uint8Array, offset: number, val: number): void {
  target[offset] = val & 0xff;
  target[offset + 1] = (val >>> 8) & 0xff;
  target[offset + 2] = (val >>> 16) & 0xff;
}

function writeUint32LE(target: Uint8Array, offset: number, val: number): void {
  target[offset] = val & 0xff;
  target[offset + 1] = (val >>> 8) & 0xff;
  target[offset + 2] = (val >>> 16) & 0xff;
  target[offset + 3] = (val >>> 24) & 0xff;
}

function makeChunk(cc: string, payload: Uint8Array): Uint8Array {
  const pad = payload.length & 1;
  const out = new Uint8Array(8 + payload.length + pad);
  writeFourCC(out, 0, cc);
  writeUint32LE(out, 4, payload.length);
  out.set(payload, 8);
  return out;
}

function parseSingleWebp(bytes: Uint8Array): ParsedWebpChunks | null {
  if (bytes.length < 12) return null;
  if (readFourCC(bytes, 0) !== 'RIFF' || readFourCC(bytes, 8) !== 'WEBP') return null;

  let alpha: Uint8Array | undefined;
  let imageType: 'VP8 ' | 'VP8L' | null = null;
  let imageData: Uint8Array | null = null;

  let offset = 12;
  while (offset + 8 <= bytes.length) {
    const cc = readFourCC(bytes, offset);
    const size = readUint32LE(bytes, offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + size;
    if (dataEnd > bytes.length) break;

    if (cc === 'ALPH') {
      alpha = bytes.subarray(dataStart, dataEnd);
    } else if (cc === 'VP8 ' || cc === 'VP8L') {
      imageType = cc;
      imageData = bytes.subarray(dataStart, dataEnd);
    }

    offset = dataEnd + (size & 1);
  }

  if (!imageType || !imageData) return null;
  return { alpha, imageType, imageData };
}

function hasAlphaInVp8L(vp8l: Uint8Array): boolean {
  // VP8L signature byte is 0x2f; alpha_is_used is bit 4 of byte 4 (bit index 28 of header word)
  if (vp8l.length < 5 || vp8l[0] !== 0x2f) return false;
  return (vp8l[4] & 0x10) !== 0;
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}

export function muxAnimatedWebp(options: {
  width: number;
  height: number;
  frames: WebpFrameInput[];
  /** 0 = loop forever, 1 = play once */
  loopCount: number;
  /** Optional ARGB/BGRA background clear color (default transparent 0x00000000) */
  hasTransparency?: boolean;
}): Uint8Array {
  const { width, height, frames, loopCount, hasTransparency = true } = options;
  if (frames.length === 0) {
    throw new Error('Cannot create animated WebP with zero frames.');
  }

  const parsedFrames: Array<{ parsed: ParsedWebpChunks; durationMs: number }> = [];
  let anyAlpha = hasTransparency;

  for (const f of frames) {
    const parsed = parseSingleWebp(f.bytes);
    if (!parsed) continue;
    if (parsed.alpha || (parsed.imageType === 'VP8L' && hasAlphaInVp8L(parsed.imageData))) {
      anyAlpha = true;
    }
    parsedFrames.push({ parsed, durationMs: Math.max(10, Math.round(f.durationMs)) });
  }

  if (parsedFrames.length === 0) {
    throw new Error('This browser did not produce valid WebP frame data.');
  }

  const w = Math.max(1, Math.min(16383, Math.round(width)));
  const h = Math.max(1, Math.min(16383, Math.round(height)));

  // VP8X header (10 bytes): bit 1 = Animation (0x02), bit 4 = Alpha (0x10)
  const vp8xPayload = new Uint8Array(10);
  vp8xPayload[0] = 0x02 | (anyAlpha ? 0x10 : 0x00);
  writeUint24LE(vp8xPayload, 4, w - 1);
  writeUint24LE(vp8xPayload, 7, h - 1);

  // ANIM chunk (6 bytes): BGRA bg color + 16-bit loop count (0 = infinite, 1 = once)
  const animPayload = new Uint8Array(6);
  writeUint32LE(animPayload, 0, hasTransparency ? 0x00000000 : 0xffffffff);
  writeUint16LE(animPayload, 4, Math.max(0, Math.min(65535, Math.round(loopCount))));

  const bodyChunks: Uint8Array[] = [
    makeChunk('VP8X', vp8xPayload),
    makeChunk('ANIM', animPayload),
  ];

  for (const { parsed, durationMs } of parsedFrames) {
    const innerParts: Uint8Array[] = [];
    if (parsed.alpha) innerParts.push(makeChunk('ALPH', parsed.alpha));
    innerParts.push(makeChunk(parsed.imageType, parsed.imageData));

    const header = new Uint8Array(16);
    writeUint24LE(header, 0, 0); // frame X / 2
    writeUint24LE(header, 3, 0); // frame Y / 2
    writeUint24LE(header, 6, w - 1);
    writeUint24LE(header, 9, h - 1);
    writeUint24LE(header, 12, durationMs);
    // flags: bit 1 = do NOT alpha-blend with previous (replace cleanly), bit 0 = dispose to bg
    header[15] = anyAlpha ? 0x03 : 0x02;

    const anmfPayload = concatBytes([header, ...innerParts]);
    bodyChunks.push(makeChunk('ANMF', anmfPayload));
  }

  const body = concatBytes(bodyChunks);
  const fileSize = 4 + body.length; // 'WEBP' + chunks
  const riff = new Uint8Array(12 + body.length);
  writeFourCC(riff, 0, 'RIFF');
  writeUint32LE(riff, 4, fileSize);
  writeFourCC(riff, 8, 'WEBP');
  riff.set(body, 12);
  return riff;
}
