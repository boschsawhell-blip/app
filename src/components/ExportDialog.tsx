import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  Film,
  Image as ImageIcon,
  Loader2,
  Repeat,
  X,
} from 'lucide-react';
import type { AnimationConfig, MotionLoopMode } from '../lib/animationEngine';
import {
  buildExportSvg,
  computeSnipLayer,
  triggerDownload,
  type ComputedSnipLayer,
  type ResolvedLayerSource,
} from '../lib/canvasRenderer';
import {
  EXPORT_FORMATS,
  exportAnimatedGif,
  exportAnimatedWebp,
  exportRasterBlob,
  exportVideoClip,
  resolveVideoMimeType,
  type ExportFormat,
} from '../lib/mediaExporter';
import type { ManualStroke, SnipSettings, WorkspaceView } from '../lib/types';

interface ExportDialogProps {
  open: boolean;
  onClose: () => void;
  designImage: HTMLImageElement | null;
  bgImage: CanvasImageSource | null;
  layer3Image: CanvasImageSource | null;
  bgSources?: ResolvedLayerSource[];
  layer3Sources?: ResolvedLayerSource[];
  designName: string;
  view: WorkspaceView;
  settings: SnipSettings;
  manualStrokes: ManualStroke[];
  animation?: AnimationConfig;
  hasAnimatedMedia?: boolean;
  maxMediaDurationSec?: number;
  buildLayerAtTime?: (simMs: number, scaleMult: number) => ComputedSnipLayer;
  onChangeLoopMode?: (mode: MotionLoopMode) => void;
}

const IMAGE_FORMATS = EXPORT_FORMATS.filter((f) => f.category === 'image');
const VIDEO_FORMATS = EXPORT_FORMATS.filter((f) => f.category === 'video');

const LOOP_OPTIONS: Array<{ id: MotionLoopMode; label: string }> = [
  { id: 'loop', label: 'Loop' },
  { id: 'ping-pong', label: 'Ping-pong' },
  { id: 'once', label: 'Once' },
];

export function ExportDialog({
  open,
  onClose,
  designImage,
  bgImage,
  layer3Image,
  bgSources,
  layer3Sources,
  designName,
  view,
  settings,
  manualStrokes,
  animation,
  hasAnimatedMedia = false,
  maxMediaDurationSec = 2,
  buildLayerAtTime,
  onChangeLoopMode,
}: ExportDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const isAnimatedCanvas = hasAnimatedMedia || view === 'animate';

  const [format, setFormat] = useState<ExportFormat>('png');
  const [webpAnimated, setWebpAnimated] = useState(false);
  const [loopMode, setLoopMode] = useState<MotionLoopMode>(animation?.loopMode ?? 'loop');
  const [scale, setScale] = useState<1 | 2 | 3>(2);
  const [includeBackdrop, setIncludeBackdrop] = useState(false);
  const [quality, setQuality] = useState(0.92);
  const [durationSec, setDurationSec] = useState(2);
  const [fps, setFps] = useState(15);

  const [isExporting, setIsExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const activeSpec = EXPORT_FORMATS.find((f) => f.id === format) ?? EXPORT_FORMATS[0];
  const isAnimatedExport =
    activeSpec.category === 'video' || (format === 'webp' && webpAnimated);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      setStatusMessage(null);
      setErrorMsg(null);
      setCopied(false);
      setProgress(0);
      setWebpAnimated(isAnimatedCanvas);
      setLoopMode(animation?.loopMode ?? 'loop');
      const suggested =
        view === 'animate' && animation?.duration
          ? animation.duration
          : hasAnimatedMedia
            ? maxMediaDurationSec
            : 2;
      setDurationSec(Math.max(0.5, Math.min(10, Number(suggested.toFixed(1)))));
    } else if (!open && dialog.open) {
      abortRef.current?.abort();
      dialog.close();
    }
  }, [open, animation, view, hasAnimatedMedia, isAnimatedCanvas, maxMediaDurationSec]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const slug =
    designName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'forme';

  const sampleLayerAt = (simMs: number, mult: number): ComputedSnipLayer => {
    if (buildLayerAtTime) {
      return buildLayerAtTime(simMs, mult);
    }
    return computeSnipLayer({
      designImage,
      bgImage,
      layer3Image,
      bgSources,
      layer3Sources,
      view,
      settings,
      manualStrokes,
      scaleMultiplier: mult,
    });
  };

  const handleLoopModeChange = (next: MotionLoopMode) => {
    setLoopMode(next);
    onChangeLoopMode?.(next);
  };

  const handleClose = () => {
    if (isExporting) {
      abortRef.current?.abort();
      setIsExporting(false);
    }
    onClose();
  };

  const handleExport = async () => {
    setErrorMsg(null);
    setStatusMessage(null);
    setCopied(false);

    if (format === 'svg') {
      const layer = sampleLayerAt(performance.now(), 1);
      const svg = buildExportSvg(layer, view, settings, manualStrokes);
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      triggerDownload(blob, `${slug}-forme.svg`);
      setStatusMessage('Downloaded vector SVG cutout file.');
      return;
    }

    // Still image export (PNG, JPG, or static WebP) — captures exact live canvas frame
    if (!isAnimatedExport && (format === 'png' || format === 'webp' || format === 'jpg')) {
      setIsExporting(true);
      try {
        const layer = sampleLayerAt(performance.now(), scale);
        const blob = await exportRasterBlob(
          layer,
          view,
          settings,
          manualStrokes,
          format,
          format === 'jpg' ? true : includeBackdrop,
          quality
        );
        triggerDownload(blob, `${slug}-forme-${layer.width}x${layer.height}.${activeSpec.ext}`);
        setStatusMessage(`Downloaded ${layer.width}×${layer.height} px ${activeSpec.label}.`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
      } finally {
        setIsExporting(false);
      }
      return;
    }

    // Animated / Video export (GIF, animated WebP, MP4, MOV, WebM)
    const controller = new AbortController();
    abortRef.current = controller;
    setIsExporting(true);
    setProgress(0);

    try {
      const exportScale = format === 'gif' || format === 'webp' ? 1 : Math.min(scale, 2);
      const baseLayer = sampleLayerAt(0, exportScale);
      const liveSampler = (simMs: number) => sampleLayerAt(simMs, exportScale);
      const modeLabel =
        loopMode === 'ping-pong' ? 'ping-pong' : loopMode === 'once' ? 'play once' : 'loop';

      if (format === 'gif') {
        const blob = await exportAnimatedGif({
          baseLayer,
          buildLayerAtTime: liveSampler,
          view,
          settings,
          animation: view === 'animate' ? animation : undefined,
          loopMode,
          includeBackdrop,
          durationSec,
          fps,
          onProgress: (r) => setProgress(r),
          signal: controller.signal,
        });
        triggerDownload(blob, `${slug}-forme-${loopMode}.gif`);
        setStatusMessage(`Downloaded animated GIF (${modeLabel}, ${durationSec}s @ ${fps} fps).`);
      } else if (format === 'webp') {
        const blob = await exportAnimatedWebp({
          baseLayer,
          buildLayerAtTime: liveSampler,
          view,
          settings,
          animation: view === 'animate' ? animation : undefined,
          loopMode,
          includeBackdrop,
          quality,
          durationSec,
          fps,
          onProgress: (r) => setProgress(r),
          signal: controller.signal,
        });
        triggerDownload(blob, `${slug}-forme-${loopMode}.webp`);
        setStatusMessage(`Downloaded animated WebP (${modeLabel}, ${durationSec}s @ ${fps} fps).`);
      } else if (format === 'mp4' || format === 'mov' || format === 'webm') {
        const { blob, mimeChoice } = await exportVideoClip({
          baseLayer,
          buildLayerAtTime: liveSampler,
          view,
          settings,
          animation: view === 'animate' ? animation : undefined,
          loopMode,
          format,
          includeBackdrop: true,
          durationSec,
          fps,
          onProgress: (r) => setProgress(r),
          signal: controller.signal,
        });
        const ext = mimeChoice.extension;
        triggerDownload(blob, `${slug}-forme-${loopMode}.${ext}`);
        if (mimeChoice.usedFallback) {
          setStatusMessage(
            `Downloaded as .${ext} (${modeLabel}; browser lacks native ${activeSpec.label} muxing).`
          );
        } else {
          setStatusMessage(
            `Downloaded ${activeSpec.label} video (${modeLabel}, ${durationSec}s @ ${fps} fps).`
          );
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'Export cancelled.') {
        setStatusMessage('Export cancelled.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Export failed.');
      }
    } finally {
      setIsExporting(false);
      abortRef.current = null;
    }
  };

  const handleCopyPng = async () => {
    setErrorMsg(null);
    const layer = sampleLayerAt(performance.now(), scale);
    try {
      const blob = await exportRasterBlob(
        layer,
        view,
        settings,
        manualStrokes,
        'png',
        includeBackdrop,
        1
      );
      if (navigator.clipboard && 'ClipboardItem' in window) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopied(true);
        setStatusMessage('Copied PNG to clipboard.');
      } else {
        setStatusMessage('Clipboard copy is unavailable in this browser. Use Download PNG.');
      }
    } catch {
      setStatusMessage('Could not copy automatically. Use Download PNG instead.');
    }
  };

  const videoSupportHint =
    format === 'mp4' || format === 'mov' || format === 'webm'
      ? resolveVideoMimeType(format)
      : null;

  return (
    <dialog
      ref={dialogRef}
      onClose={handleClose}
      aria-labelledby="export-dialog-title"
      className="m-auto w-[min(94vw,500px)] rounded-xl border border-[#dce0da] bg-white p-0 text-[#141816] shadow-2xl backdrop:bg-black/45"
    >
      <div className="flex items-center justify-between border-b border-[#eceee9] px-6 py-4">
        <div className="flex items-center gap-2.5">
          <h2
            id="export-dialog-title"
            className="font-display text-lg font-bold tracking-tight"
          >
            Export design
          </h2>
          {isAnimatedCanvas && (
            <span className="rounded bg-[#166534]/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#166534]">
              Live motion
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close export dialog"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#5b645f] transition-colors hover:bg-[#eff1ed] hover:text-[#141816]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 p-6">
        {/* Format Picker */}
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#646d67]">
              <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Image</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {IMAGE_FORMATS.map((f) => {
                const active = format === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    disabled={isExporting}
                    onClick={() => setFormat(f.id)}
                    className={`h-9 rounded-lg border font-mono text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#166534] bg-[#166534] text-white'
                        : 'border-[#dfe3dc] bg-[#f7f8f6] text-[#2b322e] hover:border-[#8b948e] hover:bg-white'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#646d67]">
              <Film className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Animation &amp; Video</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {VIDEO_FORMATS.map((f) => {
                const active = format === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    disabled={isExporting}
                    onClick={() => setFormat(f.id)}
                    className={`h-9 rounded-lg border font-mono text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[#166534] bg-[#166534] text-white'
                        : 'border-[#dfe3dc] bg-[#f7f8f6] text-[#2b322e] hover:border-[#8b948e] hover:bg-white'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>

          <p className="text-[11px] text-[#5e6761]">
            {activeSpec.description}
            {videoSupportHint?.usedFallback && (
              <span className="ml-1 text-[#b45309]">
                (Exports .{videoSupportHint.extension} fallback in this browser.)
              </span>
            )}
          </p>
        </div>

        {/* WebP Still vs Animated switcher */}
        {format === 'webp' && (
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#eff1ed] p-1">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => setWebpAnimated(false)}
              className={`h-8 rounded-md text-xs font-semibold transition-colors ${
                !webpAnimated ? 'bg-white text-[#141816] shadow-xs' : 'text-[#5b645f]'
              }`}
            >
              Still WebP
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={() => setWebpAnimated(true)}
              className={`h-8 rounded-md text-xs font-semibold transition-colors ${
                webpAnimated ? 'bg-white text-[#141816] shadow-xs' : 'text-[#5b645f]'
              }`}
            >
              Animated WebP
            </button>
          </div>
        )}

        {/* Playback Mode (Loop / Ping-pong / Once) for ALL animated formats */}
        {isAnimatedExport && (
          <div className="space-y-2 rounded-lg border border-[#e6eae4] bg-[#f8faf8] p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#2c332f]">
                <Repeat className="h-3.5 w-3.5 text-[#166534]" aria-hidden="true" />
                <span>Animation mode</span>
              </div>
              <span className="text-[10px] text-[#646d67]">
                {format === 'gif' || format === 'webp'
                  ? loopMode === 'once'
                    ? 'Plays once & stops'
                    : loopMode === 'ping-pong'
                      ? 'Forwards then reverse'
                      : 'Loops forever'
                  : loopMode === 'ping-pong'
                    ? 'Forwards then reverse'
                    : 'Forward pass'}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-1 rounded-md bg-[#e9ede8] p-0.5">
              {LOOP_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled={isExporting}
                  onClick={() => handleLoopModeChange(opt.id)}
                  className={`h-7 rounded text-[11px] font-semibold transition-colors ${
                    loopMode === opt.id
                      ? 'bg-white text-[#141816] shadow-2xs'
                      : 'text-[#5b645f] hover:text-[#141816]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <span className="block text-[10px] font-medium text-[#5e6761]">
                  Duration ({durationSec}s)
                </span>
                <div className="grid grid-cols-4 gap-1">
                  {[
                    ...(hasAnimatedMedia && maxMediaDurationSec > 0
                      ? [{ label: 'Auto', val: Number(Math.max(0.5, Math.min(10, maxMediaDurationSec)).toFixed(1)) }]
                      : [{ label: '1s', val: 1 }]),
                    { label: '2s', val: 2 },
                    { label: '3s', val: 3 },
                    { label: '5s', val: 5 },
                  ].map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      disabled={isExporting}
                      onClick={() => setDurationSec(item.val)}
                      className={`h-7 rounded border font-mono text-[10px] font-semibold ${
                        Math.abs(durationSec - item.val) < 0.05
                          ? 'border-[#166534] bg-[#166534] text-white'
                          : 'border-[#dce0da] bg-white text-[#4b544e]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <span className="block text-[10px] font-medium text-[#5e6761]">Frame rate</span>
                <div className="grid grid-cols-4 gap-1">
                  {[12, 15, 24, 30].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      disabled={isExporting}
                      onClick={() => setFps(rate)}
                      className={`h-7 rounded border font-mono text-[10px] font-semibold ${
                        fps === rate
                          ? 'border-[#166534] bg-[#166534] text-white'
                          : 'border-[#dce0da] bg-white text-[#4b544e]'
                      }`}
                    >
                      {rate}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Scale */}
        {format !== 'svg' && format !== 'gif' && !(format === 'webp' && webpAnimated) && (
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#2c332f]">
              Export resolution scale
            </span>
            <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#eff1ed] p-1">
              {([1, 2, 3] as const).map((s) => {
                const disabled = activeSpec.category === 'video' && s === 3;
                return (
                  <button
                    key={s}
                    type="button"
                    disabled={disabled || isExporting}
                    onClick={() => setScale(s)}
                    className={`h-8 rounded-md font-mono text-xs font-semibold tabular-nums transition-colors ${
                      scale === s
                        ? 'bg-white text-[#141816] shadow-xs'
                        : disabled
                          ? 'cursor-not-allowed text-[#a7b0aa]'
                          : 'text-[#5b645f] hover:text-[#141816]'
                    }`}
                  >
                    {s}× exact
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Compression quality for WebP / JPG */}
        {activeSpec.supportsQuality && (
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs font-medium text-[#2c332f]">
              <span>Quality</span>
              <span className="font-mono text-[#166534]">{Math.round(quality * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.3}
              max={1}
              step={0.02}
              value={quality}
              disabled={isExporting}
              onChange={(e) => setQuality(Number(e.target.value))}
              className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-[#e4e8e2] accent-[#166534]"
            />
          </div>
        )}

        {/* Transparency toggle */}
        {activeSpec.supportsAlpha && format !== 'svg' && (
          <label className="flex cursor-pointer items-center justify-between text-xs font-medium text-[#2c332f]">
            <span>Include backdrop color (unchecked keeps transparency)</span>
            <input
              type="checkbox"
              checked={includeBackdrop}
              disabled={isExporting}
              onChange={(e) => setIncludeBackdrop(e.target.checked)}
              className="h-4 w-4 rounded border-[#b8c0b6] accent-[#166534]"
            />
          </label>
        )}

        {/* Live encoding progress bar */}
        {isExporting && isAnimatedExport && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#166534]">
              <span>
                Encoding {format === 'webp' ? 'animated WebP' : activeSpec.label}…
              </span>
              <span className="font-mono tabular-nums">{Math.round(progress * 100)}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[#e4e8e2]">
              <div
                className="h-full bg-[#166534] transition-all duration-100"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="grid grid-cols-1 gap-2.5 pt-1">
          <div className="flex gap-2">
            <button
              type="button"
              disabled={isExporting}
              onClick={handleExport}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-[#166534] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#14532d] disabled:opacity-60"
            >
              {isExporting ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : format === 'svg' ? (
                <FileCode2 className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Download className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {isExporting
                  ? `Exporting ${activeSpec.label}…`
                  : format === 'webp' && webpAnimated
                    ? 'Download Animated WebP'
                    : `Download ${activeSpec.label}`}
              </span>
            </button>
            {isExporting && isAnimatedExport && (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="inline-flex h-11 items-center justify-center rounded-lg border border-[#d6dbd4] bg-white px-4 text-xs font-semibold text-[#b91c1c] hover:bg-[#fef2f2]"
              >
                Cancel
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={isExporting}
              onClick={() => {
                const layer = sampleLayerAt(performance.now(), 1);
                const svg = buildExportSvg(layer, view, settings, manualStrokes);
                const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
                triggerDownload(blob, `${slug}-forme.svg`);
                setStatusMessage('Downloaded vector SVG cutout file.');
              }}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#d6dbd4] bg-white px-3 text-xs font-semibold text-[#141816] transition-colors hover:bg-[#f2f4f0] disabled:opacity-60"
            >
              <FileCode2 className="h-4 w-4" aria-hidden="true" />
              <span>Quick SVG</span>
            </button>
            <button
              type="button"
              disabled={isExporting}
              onClick={handleCopyPng}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#d6dbd4] bg-white px-3 text-xs font-semibold text-[#141816] transition-colors hover:bg-[#f2f4f0] disabled:opacity-60"
            >
              {copied ? (
                <Check className="h-4 w-4 text-[#166534]" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{copied ? 'Copied' : 'Copy PNG'}</span>
            </button>
          </div>
        </div>

        {statusMessage && (
          <p className="text-center text-xs font-medium text-[#166534]" role="status">
            {statusMessage}
          </p>
        )}
        {errorMsg && (
          <p className="text-center text-xs font-medium text-[#b91c1c]" role="alert">
            {errorMsg}
          </p>
        )}
      </div>
    </dialog>
  );
}
