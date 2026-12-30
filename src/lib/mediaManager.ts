import type { MediaKind } from './layerEngine';

export interface MediaFrameSource {
  kind: MediaKind;
  url: string;
  width: number;
  height: number;
  isAnimated: boolean;
  /** Total loop duration in milliseconds when known (GIF / video). */
  durationMs?: number;
  /** Returns the current drawable CanvasImageSource for the given timestamp (ms). */
  getDrawable: (nowMs?: number) => CanvasImageSource | null;
  dispose?: () => void;
}

const mediaCache = new Map<string, Promise<MediaFrameSource>>();

interface DecodedGif {
  frames: Array<{ bitmap: ImageBitmap; durationMs: number }>;
  totalMs: number;
  width: number;
  height: number;
}

async function tryDecodeAnimatedGif(url: string): Promise<DecodedGif | null> {
  if (typeof window === 'undefined' || !('ImageDecoder' in window)) return null;
  try {
    const resp = await fetch(url);
    const contentType = resp.headers.get('content-type') || 'image/gif';
    const buffer = await resp.arrayBuffer();
    const DecoderCtor = (window as unknown as {
      ImageDecoder: new (init: { data: ArrayBuffer; type: string }) => {
        tracks: { ready: Promise<void>; selectedTrack: { frameCount: number } | null };
        decode: (opts: { frameIndex: number }) => Promise<{ image: VideoFrame }>;
        close: () => void;
      };
    }).ImageDecoder;

    const decoder = new DecoderCtor({ data: buffer, type: contentType.includes('gif') ? 'image/gif' : contentType });
    await decoder.tracks.ready;
    const frameCount = Math.min(180, decoder.tracks.selectedTrack?.frameCount ?? 1);
    if (frameCount <= 1) {
      decoder.close();
      return null;
    }

    const frames: Array<{ bitmap: ImageBitmap; durationMs: number }> = [];
    let totalMs = 0;
    let width = 1;
    let height = 1;

    for (let i = 0; i < frameCount; i++) {
      const res = await decoder.decode({ frameIndex: i });
      const vf = res.image;
      width = vf.displayWidth || vf.codedWidth || width;
      height = vf.displayHeight || vf.codedHeight || height;
      const durationMs = Math.max(20, vf.duration ? vf.duration / 1000 : 100);
      const bitmap = await createImageBitmap(vf);
      vf.close();
      frames.push({ bitmap, durationMs });
      totalMs += durationMs;
    }
    decoder.close();
    return { frames, totalMs, width, height };
  } catch {
    return null;
  }
}

export function loadMediaSource(url: string, kind: MediaKind): Promise<MediaFrameSource> {
  const key = `${kind}:${url}`;
  const existing = mediaCache.get(key);
  if (existing) return existing;

  const promise = new Promise<MediaFrameSource>((resolve, reject) => {
    if (kind === 'video') {
      const video = document.createElement('video');
      video.crossOrigin = 'anonymous';
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.src = url;

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        const w = video.videoWidth || 640;
        const h = video.videoHeight || 360;
        void video.play().catch(() => {
          // Autoplay might wait for user gesture; frame 0 is still drawable.
        });
        resolve({
          kind: 'video',
          url,
          width: w,
          height: h,
          isAnimated: true,
          durationMs: Number.isFinite(video.duration) && video.duration > 0 ? video.duration * 1000 : undefined,
          getDrawable: () => (video.readyState >= 2 ? video : null),
          dispose: () => {
            video.pause();
            video.removeAttribute('src');
            video.load();
          },
        });
      };

      video.addEventListener('loadeddata', finish, { once: true });
      video.addEventListener('canplay', finish, { once: true });
      video.addEventListener('error', () => {
        if (!settled) {
          settled = true;
          mediaCache.delete(key);
          reject(new Error(`Could not load video: ${url}`));
        }
      });
      video.load();
      return;
    }

    // Standard image or GIF
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      const baseW = img.naturalWidth || img.width || 512;
      const baseH = img.naturalHeight || img.height || 512;

      if (kind === 'gif') {
        const decoded = await tryDecodeAnimatedGif(url);
        if (decoded && decoded.frames.length > 1) {
          resolve({
            kind: 'gif',
            url,
            width: decoded.width || baseW,
            height: decoded.height || baseH,
            isAnimated: true,
            durationMs: decoded.totalMs,
            getDrawable: (nowMs = performance.now()) => {
              const t = ((nowMs % decoded.totalMs) + decoded.totalMs) % decoded.totalMs;
              let acc = 0;
              for (const f of decoded.frames) {
                acc += f.durationMs;
                if (t <= acc) return f.bitmap;
              }
              return decoded.frames[0].bitmap;
            },
            dispose: () => {
              for (const f of decoded.frames) f.bitmap.close();
            },
          });
          return;
        }
      }

      resolve({
        kind,
        url,
        width: baseW,
        height: baseH,
        isAnimated: false,
        getDrawable: () => img,
      });
    };
    img.onerror = () => {
      mediaCache.delete(key);
      reject(new Error(`Could not load media: ${url}`));
    };
    img.src = url;
  });

  mediaCache.set(key, promise);
  return promise;
}

export function getDrawableDimensions(src: CanvasImageSource | null): { width: number; height: number } {
  if (!src) return { width: 1, height: 1 };
  if (typeof HTMLVideoElement !== 'undefined' && src instanceof HTMLVideoElement) {
    return { width: src.videoWidth || 640, height: src.videoHeight || 360 };
  }
  if (typeof HTMLImageElement !== 'undefined' && src instanceof HTMLImageElement) {
    return { width: src.naturalWidth || src.width || 1, height: src.naturalHeight || src.height || 1 };
  }
  if (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) {
    return { width: src.width || 1, height: src.height || 1 };
  }
  if (typeof HTMLCanvasElement !== 'undefined' && src instanceof HTMLCanvasElement) {
    return { width: src.width || 1, height: src.height || 1 };
  }
  return { width: 512, height: 512 };
}
