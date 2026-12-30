import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, FileCode2, X } from 'lucide-react';
import {
  buildExportPng,
  buildExportSvg,
  computeSnipLayer,
  triggerDownload,
  type ResolvedLayerSource,
} from '../lib/canvasRenderer';
import type {
  BackdropMode,
  ManualStroke,
  SnipSettings,
  WorkspaceView,
} from '../lib/types';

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
}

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
}: ExportDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [scale, setScale] = useState<1 | 2 | 3>(2);
  const [includeBackdrop, setIncludeBackdrop] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      setStatusMessage(null);
      setCopied(false);
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const slug =
    designName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'forme';

  const buildFreshLayer = (mult: number) => {
    if (!bgImage) return null;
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

  const handleDownloadPng = () => {
    const layer = buildFreshLayer(scale);
    if (!layer) return;
    const backdrop: BackdropMode =
      settings.backdrop === 'checker' ? 'white' : settings.backdrop;
    const url = buildExportPng(layer, includeBackdrop, backdrop, settings);
    triggerDownload(url, `${slug}-forme-${layer.width}x${layer.height}.png`);
    setStatusMessage(`Downloaded ${layer.width}×${layer.height} px PNG.`);
  };

  const handleDownloadSvg = () => {
    const layer = buildFreshLayer(1);
    if (!layer) return;
    const svg = buildExportSvg(layer, view, settings, manualStrokes);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    triggerDownload(blob, `${slug}-forme.svg`);
    setStatusMessage('Downloaded vector SVG cutout file.');
  };

  const handleCopyPng = async () => {
    const layer = buildFreshLayer(scale);
    if (!layer) return;
    try {
      const backdrop: BackdropMode =
        settings.backdrop === 'checker' ? 'white' : settings.backdrop;
      const url = buildExportPng(layer, includeBackdrop, backdrop, settings);
      const res = await fetch(url);
      const blob = await res.blob();
      if (navigator.clipboard && 'ClipboardItem' in window) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        setCopied(true);
        setStatusMessage('Copied image to clipboard.');
      } else {
        setStatusMessage('Clipboard copy is unavailable in this browser. Use Download PNG.');
      }
    } catch {
      setStatusMessage('Could not copy automatically. Use Download PNG instead.');
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="export-dialog-title"
      className="m-auto w-[min(92vw,440px)] rounded-xl border border-[#dce0da] bg-white p-0 text-[#141816] shadow-2xl backdrop:bg-black/45"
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
          onClick={onClose}
          aria-label="Close export dialog"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#5b645f] transition-colors hover:bg-[#eff1ed] hover:text-[#141816]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-5 p-6">
        <div className="space-y-2">
          <span className="block text-xs font-medium text-[#2c332f]">
            Export resolution scale
          </span>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#eff1ed] p-1">
            {([1, 2, 3] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setScale(s)}
                className={`h-9 rounded-md font-mono text-xs font-semibold tabular-nums transition-colors ${
                  scale === s
                    ? 'bg-white text-[#141816] shadow-xs'
                    : 'text-[#5b645f] hover:text-[#141816]'
                }`}
              >
                {s}× exact
              </button>
            ))}
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between text-xs font-medium text-[#2c332f]">
          <span>Include backdrop color (unchecked keeps transparency)</span>
          <input
            type="checkbox"
            checked={includeBackdrop}
            onChange={(e) => setIncludeBackdrop(e.target.checked)}
            className="h-4 w-4 rounded border-[#b8c0b6] accent-[#166534]"
          />
        </label>

        <div className="grid grid-cols-1 gap-2.5 pt-1">
          <button
            type="button"
            onClick={handleDownloadPng}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#166534] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#14532d]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Download PNG</span>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleDownloadSvg}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#d6dbd4] bg-white px-3 text-xs font-semibold text-[#141816] transition-colors hover:bg-[#f2f4f0]"
            >
              <FileCode2 className="h-4 w-4" aria-hidden="true" />
              <span>Vector SVG</span>
            </button>
            <button
              type="button"
              onClick={handleCopyPng}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#d6dbd4] bg-white px-3 text-xs font-semibold text-[#141816] transition-colors hover:bg-[#f2f4f0]"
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
      </div>
    </dialog>
  );
}
