import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, FileCode2, Film, Image as ImageIcon, Loader2, X } from 'lucide-react';
import type { AnimationConfig } from '../lib/animationEngine';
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
  onUpdateLiveMedia?: (layer: ComputedSnipLayer, nowMs: number) => void;
}

const IMAGE_FORMATS = EXPORT_FORMATS.filter((f) => f.category === 'image');
const VIDEO_FORMATS = EXPORT_FORMATS.filter((f) => f.category === 'video');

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
  onUpdateLiveMedia,
}: ExportDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [format, setFormat] = useState<ExportFormat>('png');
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

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      setStatusMessage(null);
      setErrorMsg(null);
      setCopied(false);
      setProgress(0);
      if (animation && (view === 'animate' || hasAnimatedMedia)) {
        setDurationSec(Math.max(1, Math.min(8, Math.round(animation.duration || 2))));
      }
    } else if (!open && dialog.open) {
      abortRef.current?.abort();
      dialog.close();
    }
  }, [open, animation, view, hasAnimatedMedia]);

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

  const buildFreshLayer = (mult: number) =>
    computeSnipLayer({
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
      const layer = buildFreshLayer(1);
      const svg = buildExportSvg(layer, view, settings, manualStrokes);
      const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
      triggerDownload(blob, `${slug}-forme.svg`);
      setStatusMessage('Downloaded vector SVG cutout file.');
      return;
    }

    if (format === 'png' || format === 'webp' || format === 'jpg') {
      setIsExporting(true);
      try {
        const layer = buildFreshLayer(scale);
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

    // Animated GIF / Video (MP4, MOV, WebM)
    const controller = new AbortController();
    abortRef.current = controller;
    setIsExporting(true);
    setProgress(0);

    try {
      const exportScale = format === 'gif' ? 1 : Math.min(scale, 2);
      const layer = buildFreshLayer(exportScale);

      if (format === 'gif') {
        const blob = await exportAnimatedGif({
          layer,
          view,
          settings,
          manualStrokes,
          animation: view === 'animate' ? animation : undefined,
          includeBackdrop,
          durationSec,
          fps,
          onUpdateLiveMedia,
          onProgress: (r) => setProgress(r),
          signal: controller.signal,
        });
        triggerDownload(blob, `${slug}-forme-${durationSec}s.gif`);
        setStatusMessage(`Downloaded animated GIF (${durationSec}s @ ${fps} fps).`);
      } else {
        const { blob, mimeChoice } = await exportVideoClip({
          layer,
          view,
          settings,
          manualStrokes,
          animation: view === 'animate' ? animation : undefined,
          format,
          includeBackdrop: true,
          durationSec,
          fps,
          onUpdateLiveMedia,
          onProgress: (r) => setProgress(r),
          signal: controller.signal,
        });
        const ext = mimeChoice.extension;
        triggerDownload(blob, `${slug}-forme-${durationSec}s.${ext}`);
        if (mimeChoice.usedFallback) {
          setStatusMessage(
            `Downloaded as .${ext} (this browser lacks native ${activeSpec.label} muxing).`
          );
        } else {
          setStatusMessage(`Downloaded ${activeSpec.label} video (${durationSec}s @ ${fps} fps).`);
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
    const layer = buildFreshLayer(scale);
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
      className="m-auto w-[min(94vw,490px)] rounded-xl border border-[#dce0da] bg-white p-0 text-[#141816] shadow-2xl backdrop:bg-black/45"
    >
      <div className="flex items-center justify-between border-b border-[#eceee9] px-6 py-4">
        <h2
          id="export-dialog-title"
          className="font-display text-lg font-bold tracking-tight"
        >
          Export design
        </h2>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close export dialog"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#5b645f] transition-colors hover:bg-[#eff1ed] hover:text-[#141816]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-5 p-6">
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

        {/* Scale (not applicable to SVG or GIF cap) */}
        {format !== 'svg' && format !== 'gif' && (
          <div className="space-y-2">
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
                    className={`h-9 rounded-md font-mono text-xs font-semibold tabular-nums transition-colors ${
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
          <div className="space-y-1.5">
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

        {/* Duration & FPS for GIF / MP4 / MOV / WebM */}
        {activeSpec.category === 'video' && (
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#e6eae4] bg-[#f8faf8] p-3">
            <div className="space-y-1.5">
              <span className="block text-[11px] font-medium text-[#2c332f]">Duration</span>
              <div className="grid grid-cols-4 gap-1">
                {[1, 2, 3, 5].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={isExporting}
                    onClick={() => setDurationSec(sec)}
                    className={`h-7 rounded border font-mono text-[10px] font-semibold ${
                      durationSec === sec
                        ? 'border-[#166534] bg-[#166534] text-white'
                        : 'border-[#dce0da] bg-white text-[#4b544e]'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <span className="block text-[11px] font-medium text-[#2c332f]">Frame rate</span>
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
        {isExporting && activeSpec.category === 'video' && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-medium text-[#166534]">
              <span>Encoding {activeSpec.label}…</span>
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
                  : `Download ${activeSpec.label}`}
              </span>
            </button>
            {isExporting && activeSpec.category === 'video' && (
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
                const layer = buildFreshLayer(1);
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
