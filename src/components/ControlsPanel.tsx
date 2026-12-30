import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal2,
  Info,
  Italic,
  Layers,
  Paintbrush,
  RotateCcw,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { FontPicker } from './FontPicker';
import type { FontDefinition } from '../lib/fonts';
import {
  FRACTAL_META,
  GRADIENT_PRESETS,
  OVERLAY_SHAPE_PRESETS,
  PATTERN_PRESETS,
  TEXT_PRESETS,
  buildFractalDataUrl,
} from '../lib/presets';
import {
  DEFAULT_TRANSFORM,
  type CanvasFrameMode,
  type CutoutFinish,
  type FillFitMode,
  type ImageHistoryItem,
  type ImageSourceMeta,
  type Layer3Target,
  type ManualBackdropMode,
  type ManualToolOp,
  type OverlayTransform,
  type SampledPalette,
  type SnipAlgorithm,
  type SnipSettings,
  type TextAlignMode,
  type TextCaseMode,
  type TextFillMode,
  type TextOutlineStyle,
  type TextPresetItem,
  type WorkspaceView,
} from '../lib/types';

interface ControlsPanelProps {
  view: WorkspaceView;
  settings: SnipSettings;
  designMeta: ImageSourceMeta;
  bgMeta: ImageSourceMeta;
  layer3Meta: ImageSourceMeta;
  bgHistory: ImageHistoryItem[];
  overlayHistory: ImageHistoryItem[];
  layer3History: ImageHistoryItem[];
  palette: SampledPalette | null;
  manualStrokeCount: number;
  customFonts?: FontDefinition[];
  onAddCustomFont?: (font: FontDefinition) => void;
  onRemoveCustomFont?: (fontId: string) => void;
  onChange: (patch: Partial<SnipSettings>, forceNewStep?: boolean) => void;
  onPatchTransform: (patch: Partial<OverlayTransform>, forceNewStep?: boolean) => void;
  onSelectDesign: (url: string, name: string, isCustom?: boolean) => void;
  onSelectBg: (url: string, name: string, isCustom?: boolean) => void;
  onSelectLayer3: (url: string, name: string, isCustom?: boolean) => void;
  onApplyTextPreset: (preset: TextPresetItem) => void;
  onResetSettings: () => void;
  onUndoStroke: () => void;
  onClearStrokes: () => void;
}

type InspectorTab = 'text' | 'effects' | 'presets' | 'history' | 'canvas';
type PresetSection = 'bg-gradients' | 'bg-patterns' | 'bg-fractals' | 'ov-shapes' | 'ov-text';

const ALGORITHMS: Array<{ id: SnipAlgorithm; label: string; hint: string }> = [
  { id: 'stencil', label: 'Stencil', hint: 'Crisp feature mask filled or burned into texture' },
  { id: 'ribbon', label: 'Single Loop', hint: 'One continuous closed freeform snip path' },
  { id: 'contour', label: 'Edges', hint: 'Exact 1:1 traced outline contours' },
  { id: 'stipple', label: 'Halftone', hint: 'Proportional circular cutouts' },
];

const FILL_FITS: Array<{ id: FillFitMode; label: string }> = [
  { id: 'cover', label: 'Cover' },
  { id: 'contain', label: 'Fit' },
  { id: 'tile', label: 'Tile' },
];

const BLEND_MODES: Array<{ id: CutoutFinish; label: string }> = [
  { id: 'pure', label: 'Cutout' },
  { id: 'burn', label: 'Burn-In' },
  { id: 'sculpted', label: 'Sculpted' },
  { id: 'duotone', label: 'Duotone' },
  { id: 'chromatic', label: 'Chromatic' },
  { id: 'halftone-cut', label: 'Halftone' },
  { id: 'multiply', label: 'Multiply' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'soft-light', label: 'Soft Light' },
  { id: 'hard-light', label: 'Hard Light' },
  { id: 'color-dodge', label: 'Dodge' },
  { id: 'screen', label: 'Screen' },
  { id: 'difference', label: 'Difference' },
  { id: 'exclusion', label: 'Exclusion' },
];

const MANUAL_OPS: Array<{ id: ManualToolOp; label: string }> = [
  { id: 'add', label: 'Add Shape' },
  { id: 'subtract', label: 'Cut Hole' },
  { id: 'replace', label: 'New Loop' },
];

const MANUAL_BACKDROPS: Array<{ id: ManualBackdropMode; label: string }> = [
  { id: 'white', label: 'White' },
  { id: 'checker', label: 'Clear' },
  { id: 'charcoal', label: 'Dark' },
  { id: 'background', label: 'Image' },
];

const CASE_OPTIONS: Array<{ id: TextCaseMode; label: string; title: string }> = [
  { id: 'upper', label: 'AA', title: 'Uppercase' },
  { id: 'lower', label: 'aa', title: 'Lowercase' },
  { id: 'title', label: 'Aa', title: 'Title case' },
  { id: 'original', label: 'Raw', title: 'As typed' },
];

const ALIGN_OPTIONS: Array<{ id: TextAlignMode; label: string; Icon: typeof AlignLeft }> = [
  { id: 'left', label: 'Align left', Icon: AlignLeft },
  { id: 'center', label: 'Align center', Icon: AlignCenter },
  { id: 'right', label: 'Align right', Icon: AlignRight },
];

const OUTLINE_STYLES: Array<{ id: TextOutlineStyle; label: string }> = [
  { id: 'solid', label: 'Solid' },
  { id: 'dashed', label: 'Dashed' },
  { id: 'double', label: 'Double' },
  { id: 'neon', label: 'Neon' },
];

const TEXT_FILL_MODES: Array<{ id: TextFillMode; label: string }> = [
  { id: 'image', label: 'Image' },
  { id: 'tint', label: 'Tint' },
  { id: 'solid', label: 'Solid' },
];

const QUICK_COLORS = ['#ffffff', '#111111', '#ff5a26', '#f43f5e', '#facc15', '#22c55e', '#38bdf8', '#a855f7'];

const FRAME_MODES: Array<{ id: CanvasFrameMode; label: string }> = [
  { id: 'overlay', label: 'Match Overlay' },
  { id: 'background', label: 'Match Background' },
];

const LAYER3_TARGETS: Array<{ id: Layer3Target; label: string }> = [
  { id: 'inside', label: 'Inside cutout' },
  { id: 'outside', label: 'Replace surrounding' },
];

function SliderField({
  id,
  label,
  description,
  value,
  min,
  max,
  step,
  display,
  onValue,
}: {
  id: string;
  label: string;
  description: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onValue: (next: number) => void;
}) {
  const hintId = `${id}-hint`;
  return (
    <div className="group/tip relative space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <label
            htmlFor={id}
            title={description}
            className="cursor-help truncate text-[13px] font-medium text-[#2b322e] transition-colors group-hover/tip:text-[#166534]"
          >
            {label}
          </label>
          <span
            tabIndex={0}
            aria-label={`About ${label}`}
            className="inline-flex shrink-0 cursor-help text-[#a0a8a2] outline-none transition-colors hover:text-[#166534] focus-visible:text-[#166534]"
          >
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </div>
        <span className="shrink-0 font-mono text-[11px] text-[#646d67] tabular-nums">
          {display}
        </span>
      </div>
      <div
        id={hintId}
        role="tooltip"
        className="pointer-events-none invisible absolute left-0 right-0 top-full z-30 mt-1.5 rounded-lg bg-[#141816] px-3 py-2 text-[11px] leading-relaxed text-[#f5f7f5] opacity-0 shadow-lg transition-opacity duration-150 group-hover/tip:visible group-hover/tip:opacity-100 group-focus-within/tip:visible group-focus-within/tip:opacity-100"
      >
        {description}
      </div>
      <input
        id={id}
        type="range"
        aria-describedby={hintId}
        title={description}
        className="studio-slider"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onValue(Number(e.target.value))}
      />
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-0.5 text-[13px] font-medium text-[#2b322e]">
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded border-[#b8c0b6] accent-[#166534]"
      />
    </label>
  );
}

function ColorSwatchRow({
  label,
  color,
  onChange,
  palette,
}: {
  label: string;
  color: string;
  onChange: (hex: string) => void;
  palette?: SampledPalette | null;
}) {
  const swatches = palette
    ? [palette.darkHex, palette.accentHex, palette.lightHex, ...QUICK_COLORS.slice(0, 5)]
    : QUICK_COLORS;
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <input
            type="color"
            aria-label={label}
            value={color}
            onChange={(e) => onChange(e.target.value)}
            className="h-8 w-8 cursor-pointer rounded-md border border-[#d6dbd4] bg-transparent p-0"
          />
          <div>
            <p className="text-[13px] font-medium text-[#141816]">{label}</p>
            <p className="font-mono text-[10px] uppercase text-[#6d7670]">{color}</p>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-8 gap-1.5">
        {swatches.map((hex, i) => (
          <button
            key={`${hex}-${i}`}
            type="button"
            title={hex}
            aria-label={`Set ${label} to ${hex}`}
            onClick={() => onChange(hex)}
            style={{ backgroundColor: hex }}
            className={`h-6 w-full rounded-md border transition-transform active:scale-95 ${
              color.toLowerCase() === hex.toLowerCase()
                ? 'border-[#166534] ring-2 ring-[#166534]/30'
                : 'border-black/15 hover:border-black/40'
            }`}
          />
        ))}
      </div>
    </div>
  );
}

export function ControlsPanel({
  view,
  settings,
  designMeta,
  bgMeta,
  layer3Meta,
  bgHistory,
  overlayHistory,
  layer3History,
  palette,
  manualStrokeCount,
  customFonts,
  onAddCustomFont,
  onRemoveCustomFont,
  onChange,
  onPatchTransform,
  onSelectDesign,
  onSelectBg,
  onSelectLayer3,
  onApplyTextPreset,
  onResetSettings,
  onUndoStroke,
  onClearStrokes,
}: ControlsPanelProps) {
  const designInputRef = useRef<HTMLInputElement>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);
  const layer3InputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<InspectorTab>('text');
  const [presetTarget, setPresetTarget] = useState<'bg' | 'layer3'>('bg');
  const [presetSection, setPresetSection] = useState<PresetSection>('bg-gradients');

  // Lazily build procedural fractal previews only when the user views the Fractals section
  const fractalPresets = useMemo(() => {
    if (tab !== 'presets' || presetSection !== 'bg-fractals') return [];
    return FRACTAL_META.map((meta) => ({
      id: meta.id,
      name: meta.name,
      url: buildFractalDataUrl(meta.id),
    }));
  }, [tab, presetSection]);

  const handleFileUpload = (
    e: ChangeEvent<HTMLInputElement>,
    cb: (url: string, name: string, isCustom: boolean) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        cb(reader.result, file.name.replace(/\.[^/.]+$/, ''), true);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const isBlendMode =
    settings.finish === 'multiply' ||
    settings.finish === 'overlay' ||
    settings.finish === 'soft-light' ||
    settings.finish === 'hard-light' ||
    settings.finish === 'color-dodge' ||
    settings.finish === 'screen' ||
    settings.finish === 'difference' ||
    settings.finish === 'exclusion';

  const tabs: Array<{ id: InspectorTab; label: string }> =
    view === 'word'
      ? [
          { id: 'text', label: 'Text' },
          { id: 'effects', label: 'Effects' },
          { id: 'presets', label: 'Presets' },
          { id: 'history', label: 'History' },
          { id: 'canvas', label: 'Layers' },
        ]
      : [
          { id: 'effects', label: 'Style' },
          { id: 'presets', label: 'Presets' },
          { id: 'history', label: 'History' },
          { id: 'canvas', label: 'Layers' },
        ];

  const activeTab: InspectorTab =
    view !== 'word' && tab === 'text' ? 'effects' : tab;

  const applyBgOrLayer3 = (url: string, name: string) => {
    if (presetTarget === 'layer3') {
      onSelectLayer3(url, name);
      onChange({ layer3Visible: true }, true);
    } else {
      onSelectBg(url, name);
    }
  };

  return (
    <aside
      aria-label="Layers and editor controls"
      className="order-2 w-full shrink-0 border-t border-[#eaede8] bg-white lg:order-1 lg:h-full lg:w-[376px] lg:overflow-y-auto lg:border-t-0 lg:border-r"
    >
      <div className="flex flex-col pb-16">
        {/* Clean open header */}
        <div className="flex items-center justify-between px-6 pt-5 pb-4">
          <h2 className="font-display text-[15px] font-bold tracking-tight text-[#141816]">
            {view === 'word'
              ? 'Text Cutout'
              : view === 'manual'
                ? 'Manual Draw'
                : 'Layer Studio'}
          </h2>
          <button
            type="button"
            onClick={onResetSettings}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#6c756f] transition-colors hover:bg-[#f2f4f0] hover:text-[#141816]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>

        {/* Clean underline tabs */}
        {view !== 'manual' && (
          <div
            role="tablist"
            aria-label="Inspector sections"
            className="flex justify-between overflow-x-auto border-b border-[#eceee9] px-6"
          >
            {tabs.map((item) => {
              const selected = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setTab(item.id)}
                  className={`relative shrink-0 whitespace-nowrap pb-3 text-[12px] font-semibold transition-colors ${
                    selected ? 'text-[#141816]' : 'text-[#767f79] hover:text-[#141816]'
                  }`}
                >
                  {item.label}
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute right-0 bottom-0 left-0 h-[2px] bg-[#166534]"
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* MANUAL DRAW VIEW — Clean Freehand / Cutout Canvas (NO overlay!) */}
        {view === 'manual' && (
          <div className="divide-y divide-[#f0f2ee]">
            <div className="space-y-5 px-6 py-6">
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#f1f3ef] p-1">
                <button
                  type="button"
                  onClick={() => onChange({ manualMode: 'draw' }, true)}
                  className={`h-9 rounded-md text-xs font-semibold transition-colors ${
                    settings.manualMode === 'draw'
                      ? 'bg-white text-[#141816] shadow-xs'
                      : 'text-[#646d67] hover:text-[#141816]'
                  }`}
                >
                  Freehand Draw
                </button>
                <button
                  type="button"
                  onClick={() => onChange({ manualMode: 'cutout' }, true)}
                  className={`h-9 rounded-md text-xs font-semibold transition-colors ${
                    settings.manualMode === 'cutout'
                      ? 'bg-white text-[#141816] shadow-xs'
                      : 'text-[#646d67] hover:text-[#141816]'
                  }`}
                >
                  Lasso Cutout
                </button>
              </div>

              {settings.manualMode === 'draw' ? (
                <div className="space-y-5">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onChange({ manualDrawTool: 'brush' }, true)}
                      className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                        settings.manualDrawTool === 'brush'
                          ? 'border-[#166534] bg-[#166534] text-white'
                          : 'border-[#dce0da] bg-white text-[#2b322e] hover:bg-[#f2f4f0]'
                      }`}
                    >
                      <Paintbrush className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Brush</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange({ manualDrawTool: 'eraser' }, true)}
                      className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                        settings.manualDrawTool === 'eraser'
                          ? 'border-[#141816] bg-[#141816] text-white'
                          : 'border-[#dce0da] bg-white text-[#2b322e] hover:bg-[#f2f4f0]'
                      }`}
                    >
                      <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Eraser</span>
                    </button>
                  </div>

                  {settings.manualDrawTool === 'brush' && (
                    <ColorSwatchRow
                      label="Brush color"
                      color={settings.manualBrushColor}
                      onChange={(hex) => onChange({ manualBrushColor: hex })}
                      palette={palette}
                    />
                  )}

                  <SliderField
                    id="brush-size"
                    label="Brush size"
                    description="Controls stroke thickness for both brush and eraser."
                    value={settings.manualBrushSize}
                    min={1}
                    max={64}
                    step={1}
                    display={`${settings.manualBrushSize} px`}
                    onValue={(v) => onChange({ manualBrushSize: v })}
                  />

                  <SliderField
                    id="brush-opacity"
                    label="Opacity"
                    description="Transparency of each freehand stroke."
                    value={settings.manualBrushOpacity}
                    min={0.1}
                    max={1}
                    step={0.05}
                    display={`${Math.round(settings.manualBrushOpacity * 100)}%`}
                    onValue={(v) => onChange({ manualBrushOpacity: v })}
                  />
                </div>
              ) : (
                <div className="space-y-4">
                  <p className="text-[12px] leading-relaxed text-[#5e6761]">
                    Draw closed shapes to reveal your background or Layer 3 texture inside each loop.
                  </p>
                  <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#f1f3ef] p-1">
                    {MANUAL_OPS.map((op) => (
                      <button
                        key={op.id}
                        type="button"
                        onClick={() => onChange({ manualOp: op.id }, true)}
                        className={`h-9 whitespace-nowrap rounded-md px-1 text-[11px] font-semibold transition-colors ${
                          settings.manualOp === op.id
                            ? 'bg-white text-[#141816] shadow-xs'
                            : 'text-[#646d67] hover:text-[#141816]'
                        }`}
                      >
                        {op.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-4 px-6 py-6">
              <p className="text-[13px] font-medium text-[#2b322e]">Canvas backdrop</p>
              <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#f1f3ef] p-1">
                {MANUAL_BACKDROPS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => onChange({ manualBackdrop: b.id }, true)}
                    className={`h-8 rounded-md text-[11px] font-semibold transition-colors ${
                      settings.manualBackdrop === b.id
                        ? 'bg-white text-[#141816] shadow-xs'
                        : 'text-[#646d67] hover:text-[#141816]'
                    }`}
                  >
                    {b.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2">
                <button
                  type="button"
                  disabled={manualStrokeCount === 0}
                  onClick={onUndoStroke}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#dce0da] bg-white px-3 text-xs font-semibold text-[#141816] hover:bg-[#f4f5f3] disabled:opacity-40"
                >
                  <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Undo stroke</span>
                </button>
                <button
                  type="button"
                  disabled={manualStrokeCount === 0}
                  onClick={onClearStrokes}
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-[#dce0da] bg-white px-3 text-xs font-semibold text-[#991b1b] hover:bg-[#fef2f2] disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clear canvas</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 1: TEXT (Word Snip) */}
        {view === 'word' && activeTab === 'text' && (
          <div className="divide-y divide-[#f0f2ee]">
            <div className="space-y-5 px-6 py-6">
              <div className="space-y-2">
                <label htmlFor="word-text" className="block text-[13px] font-medium text-[#2b322e]">
                  Text
                </label>
                <textarea
                  id="word-text"
                  rows={2}
                  value={settings.wordText}
                  onChange={(e) => onChange({ wordText: e.target.value })}
                  placeholder="OVERWATCH"
                  className="w-full resize-none rounded-lg border border-[#e0e4de] bg-white px-3 py-2.5 font-display text-base font-bold tracking-wide text-[#141816] focus:border-[#166534] focus:outline-none focus:ring-2 focus:ring-[#166534]/15"
                />
              </div>

              <FontPicker
                id="word-font"
                label="Font"
                value={settings.wordFont}
                sampleText={settings.wordText}
                customFonts={customFonts}
                onAddCustomFont={onAddCustomFont}
                onRemoveCustomFont={onRemoveCustomFont}
                onChange={(next) => onChange({ wordFont: next }, true)}
              />

              {/* Case, Italic & Alignment */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex rounded-lg bg-[#f1f3ef] p-1" role="group" aria-label="Text case">
                  {CASE_OPTIONS.map((c) => {
                    const active = settings.wordCase === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        title={c.title}
                        aria-pressed={active}
                        onClick={() => onChange({ wordCase: c.id }, true)}
                        className={`h-7 rounded-md px-2 text-[11px] font-semibold transition-colors ${
                          active ? 'bg-white text-[#141816] shadow-xs' : 'text-[#646d67] hover:text-[#141816]'
                        }`}
                      >
                        {c.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    title="Italic"
                    aria-label="Toggle italic"
                    aria-pressed={settings.wordItalic}
                    onClick={() => onChange({ wordItalic: !settings.wordItalic }, true)}
                    className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition-colors ${
                      settings.wordItalic
                        ? 'border-[#166534] bg-[#166534]/10 text-[#14532d]'
                        : 'border-[#e0e4de] bg-white text-[#4b544e] hover:bg-[#f2f4f0]'
                    }`}
                  >
                    <Italic className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  <div className="flex rounded-lg bg-[#f1f3ef] p-1" role="group" aria-label="Alignment">
                    {ALIGN_OPTIONS.map(({ id, label, Icon }) => {
                      const active = settings.wordAlign === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          title={label}
                          aria-label={label}
                          aria-pressed={active}
                          onClick={() => onChange({ wordAlign: id }, true)}
                          className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
                            active ? 'bg-white text-[#141816] shadow-xs' : 'text-[#646d67] hover:text-[#141816]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Text Fill & Recolor */}
            <div className="space-y-4 px-6 py-6">
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-medium text-[#2b322e]">Text color &amp; fill</p>
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#f1f3ef] p-1">
                {TEXT_FILL_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChange({ wordFillMode: m.id }, true)}
                    className={`h-8 rounded-md text-xs font-semibold transition-colors ${
                      settings.wordFillMode === m.id
                        ? 'bg-white text-[#141816] shadow-xs'
                        : 'text-[#646d67] hover:text-[#141816]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              {settings.wordFillMode !== 'image' && (
                <div className="space-y-4 pt-1">
                  <ColorSwatchRow
                    label="Text color"
                    color={settings.wordColor}
                    onChange={(hex) => onChange({ wordColor: hex })}
                    palette={palette}
                  />
                  {settings.wordFillMode === 'tint' && (
                    <SliderField
                      id="word-tint-strength"
                      label="Tint strength"
                      description="Blends your chosen color over the image texture inside the letters."
                      value={settings.wordTintStrength}
                      min={0.05}
                      max={0.95}
                      step={0.05}
                      display={`${Math.round(settings.wordTintStrength * 100)}%`}
                      onValue={(v) => onChange({ wordTintStrength: v })}
                    />
                  )}
                </div>
              )}
            </div>

            {/* Text Outline right inside Text tab for instant recolor + outline editing */}
            <div className="space-y-4 px-6 py-5">
              <ToggleRow
                label="Text outline"
                checked={settings.wordOutlineEnabled}
                onChange={(next) => onChange({ wordOutlineEnabled: next }, true)}
              />
              {settings.wordOutlineEnabled && (
                <div className="space-y-4 pt-1">
                  <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#eff1ed] p-1">
                    {OUTLINE_STYLES.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => onChange({ wordOutlineStyle: st.id }, true)}
                        className={`rounded-md py-1 text-[11px] font-semibold transition-colors ${
                          settings.wordOutlineStyle === st.id
                            ? 'bg-white text-[#141816] shadow-2xs'
                            : 'text-[#5b645f] hover:text-[#141816]'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                  <ColorSwatchRow
                    label="Outline color"
                    color={settings.wordOutlineColor}
                    onChange={(hex) => onChange({ wordOutlineColor: hex })}
                    palette={palette}
                  />
                  <SliderField
                    id="word-outline-width-quick"
                    label="Outline thickness"
                    description="Adjusts the width of the outline around each letter."
                    value={settings.wordOutlineWidth}
                    min={1}
                    max={18}
                    step={1}
                    display={`${settings.wordOutlineWidth} px`}
                    onValue={(v) => onChange({ wordOutlineWidth: v })}
                  />
                </div>
              )}
            </div>

            {/* Geometry sliders */}
            <div className="space-y-5 px-6 py-6">
              <SliderField
                id="word-stroke-weight"
                label="Stroke weight"
                description="Makes thick fonts thinner (drag left) or adds bold weight to light fonts (drag right) without shrinking word size."
                value={settings.wordStrokeWeight}
                min={-0.04}
                max={0.08}
                step={0.005}
                display={
                  Math.abs(settings.wordStrokeWeight) < 0.002
                    ? 'Exact'
                    : `${settings.wordStrokeWeight > 0 ? '+' : ''}${(settings.wordStrokeWeight * 100).toFixed(1)}%`
                }
                onValue={(v) => onChange({ wordStrokeWeight: v })}
              />

              <SliderField
                id="word-size"
                label="Text size"
                description="Scales the overall height and width of the text block."
                value={settings.wordSize}
                min={0.14}
                max={0.95}
                step={0.01}
                display={`${Math.round(settings.wordSize * 100)}%`}
                onValue={(v) => onChange({ wordSize: v })}
              />

              <SliderField
                id="word-spacing"
                label="Letter spacing"
                description="Adjusts horizontal breathing room between characters."
                value={settings.wordSpacing}
                min={-0.06}
                max={0.32}
                step={0.01}
                display={`${Math.round(settings.wordSpacing * 100)}%`}
                onValue={(v) => onChange({ wordSpacing: v })}
              />

              <div className="grid grid-cols-2 gap-5">
                <SliderField
                  id="word-line-height"
                  label="Line height"
                  description="Spacing between multiple lines of text."
                  value={settings.wordLineHeight}
                  min={0.8}
                  max={1.8}
                  step={0.05}
                  display={`${settings.wordLineHeight.toFixed(2)}×`}
                  onValue={(v) => onChange({ wordLineHeight: v })}
                />
                <SliderField
                  id="word-skew"
                  label="Slant"
                  description="Tilts letters left or right for dynamic motion."
                  value={settings.wordSkewX}
                  min={-28}
                  max={28}
                  step={1}
                  display={`${settings.wordSkewX}°`}
                  onValue={(v) => onChange({ wordSkewX: v })}
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: EFFECTS (Blend modes, Gradient, Outline, Shadow, Adjustments) */}
        {view !== 'manual' && activeTab === 'effects' && (
          <div className="divide-y divide-[#f0f2ee]">
            <div className="space-y-5 px-6 py-6">
              <div className="space-y-2.5">
                <p className="text-[13px] font-medium text-[#2b322e]">Cutout style</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {BLEND_MODES.map((bm) => {
                    const active = settings.finish === bm.id;
                    return (
                      <button
                        key={bm.id}
                        type="button"
                        onClick={() => onChange({ finish: bm.id }, true)}
                        className={`h-8 truncate rounded-lg border px-1.5 text-[11px] font-semibold transition-colors ${
                          active
                            ? 'border-[#166534] bg-[#166534] text-white'
                            : 'border-[#e0e4de] bg-white text-[#2b322e] hover:bg-[#f2f4f0]'
                        }`}
                      >
                        {bm.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {settings.finish === 'burn' && (
                <div className="space-y-4">
                  <SliderField
                    id="burn-depth"
                    label="Burn-in strength"
                    description="Controls how deeply the shape burns into the background's sampled shadow colors."
                    value={settings.shadowDepth}
                    min={0.15}
                    max={0.95}
                    step={0.02}
                    display={`${Math.round(settings.shadowDepth * 100)}%`}
                    onValue={(v) => onChange({ shadowDepth: v })}
                  />
                  <ToggleRow
                    label="Highlight negative space"
                    checked={settings.dualToneBurn}
                    onChange={(next) => onChange({ dualToneBurn: next }, true)}
                  />
                </div>
              )}

              {settings.finish === 'sculpted' && (
                <SliderField
                  id="sculpt-depth"
                  label="Shadow depth"
                  description="Darkens the cutout texture using the original overlay's shadows for depth."
                  value={settings.shadowDepth}
                  min={0.1}
                  max={0.8}
                  step={0.02}
                  display={`${Math.round(settings.shadowDepth * 100)}%`}
                  onValue={(v) => onChange({ shadowDepth: v })}
                />
              )}

              <SliderField
                id="overlay-opacity"
                label="Layer opacity"
                description="Sets how solid or transparent the cutout appears over the backdrop."
                value={settings.transform.opacity}
                min={0.1}
                max={1}
                step={0.02}
                display={`${Math.round(settings.transform.opacity * 100)}%`}
                onValue={(v) => onPatchTransform({ opacity: v })}
              />

              {view !== 'word' && (
                <SliderField
                  id="edge-feather"
                  label="Edge feather"
                  description="Softens outer borders so overlays melt naturally into backgrounds."
                  value={settings.transform.feather}
                  min={0}
                  max={0.95}
                  step={0.02}
                  display={`${Math.round(settings.transform.feather * 100)}%`}
                  onValue={(v) => onPatchTransform({ feather: v })}
                />
              )}

              <ToggleRow
                label="Invert cutout region"
                checked={settings.invert}
                onChange={(next) => onChange({ invert: next }, true)}
              />
            </div>

            {/* Gradient Overlay inside cutout/text */}
            <div className="space-y-4 px-6 py-6">
              <ToggleRow
                label="Gradient overlay"
                checked={settings.gradientEnabled}
                onChange={(next) => onChange({ gradientEnabled: next }, true)}
              />
              {settings.gradientEnabled && (
                <div className="space-y-4 pt-1">
                  <div className="grid grid-cols-2 gap-3">
                    <label className="flex items-center gap-2 text-xs font-medium text-[#2b322e]">
                      <input
                        type="color"
                        value={settings.gradientColorA}
                        onChange={(e) => onChange({ gradientColorA: e.target.value })}
                        className="h-7 w-7 cursor-pointer rounded border border-[#d6dbd4]"
                      />
                      <span>Start</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs font-medium text-[#2b322e]">
                      <input
                        type="color"
                        value={settings.gradientColorB}
                        onChange={(e) => onChange({ gradientColorB: e.target.value })}
                        className="h-7 w-7 cursor-pointer rounded border border-[#d6dbd4]"
                      />
                      <span>End</span>
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-5">
                    <SliderField
                      id="grad-angle"
                      label="Angle"
                      description="Rotation angle of the linear gradient overlay."
                      value={settings.gradientAngle}
                      min={0}
                      max={360}
                      step={5}
                      display={`${settings.gradientAngle}°`}
                      onValue={(v) => onChange({ gradientAngle: v })}
                    />
                    <SliderField
                      id="grad-opacity"
                      label="Strength"
                      description="Opacity of the gradient over the cutout fill."
                      value={settings.gradientOpacity}
                      min={0.05}
                      max={1}
                      step={0.05}
                      display={`${Math.round(settings.gradientOpacity * 100)}%`}
                      onValue={(v) => onChange({ gradientOpacity: v })}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Text Outlines & Drop Shadow */}
            {view === 'word' && (
              <>
                <div className="space-y-4 px-6 py-6">
                  <ToggleRow
                    label="Text outline"
                    checked={settings.wordOutlineEnabled}
                    onChange={(next) => onChange({ wordOutlineEnabled: next }, true)}
                  />
                  {settings.wordOutlineEnabled && (
                    <div className="space-y-4 pt-1">
                      <div className="grid grid-cols-4 gap-1 rounded-lg bg-[#f1f3ef] p-1">
                        {OUTLINE_STYLES.map((st) => (
                          <button
                            key={st.id}
                            type="button"
                            onClick={() => onChange({ wordOutlineStyle: st.id }, true)}
                            className={`h-8 rounded-md text-xs font-semibold transition-colors ${
                              settings.wordOutlineStyle === st.id
                                ? 'bg-white text-[#141816] shadow-xs'
                                : 'text-[#646d67] hover:text-[#141816]'
                            }`}
                          >
                            {st.label}
                          </button>
                        ))}
                      </div>
                      <ColorSwatchRow
                        label="Outline color"
                        color={settings.wordOutlineColor}
                        onChange={(hex) => onChange({ wordOutlineColor: hex })}
                      />
                      <SliderField
                        id="outline-width"
                        label="Outline width"
                        description="Thickness of the crisp border wrapping every cutout letter."
                        value={settings.wordOutlineWidth}
                        min={1}
                        max={16}
                        step={1}
                        display={`${settings.wordOutlineWidth} px`}
                        onValue={(v) => onChange({ wordOutlineWidth: v })}
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-4 px-6 py-6">
                  <ToggleRow
                    label="Drop shadow"
                    checked={settings.wordShadowEnabled}
                    onChange={(next) => onChange({ wordShadowEnabled: next }, true)}
                  />
                  {settings.wordShadowEnabled && (
                    <div className="space-y-4 pt-1">
                      <ColorSwatchRow
                        label="Shadow color"
                        color={settings.wordShadowColor}
                        onChange={(hex) => onChange({ wordShadowColor: hex })}
                      />
                      <div className="grid grid-cols-2 gap-5">
                        <SliderField
                          id="shadow-blur"
                          label="Blur"
                          description="Softness of the shadow behind your text."
                          value={settings.wordShadowBlur}
                          min={0}
                          max={36}
                          step={1}
                          display={`${settings.wordShadowBlur} px`}
                          onValue={(v) => onChange({ wordShadowBlur: v })}
                        />
                        <SliderField
                          id="shadow-opacity"
                          label="Opacity"
                          description="Strength of the drop shadow."
                          value={settings.wordShadowOpacity}
                          min={0.1}
                          max={1}
                          step={0.05}
                          display={`${Math.round(settings.wordShadowOpacity * 100)}%`}
                          onValue={(v) => onChange({ wordShadowOpacity: v })}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-5">
                        <SliderField
                          id="shadow-offset-x"
                          label="Offset X"
                          description="Horizontal shift of the shadow."
                          value={settings.wordShadowOffsetX}
                          min={-24}
                          max={24}
                          step={1}
                          display={`${settings.wordShadowOffsetX} px`}
                          onValue={(v) => onChange({ wordShadowOffsetX: v })}
                        />
                        <SliderField
                          id="shadow-offset-y"
                          label="Offset Y"
                          description="Vertical drop distance of the shadow."
                          value={settings.wordShadowOffsetY}
                          min={-24}
                          max={28}
                          step={1}
                          display={`${settings.wordShadowOffsetY} px`}
                          onValue={(v) => onChange({ wordShadowOffsetY: v })}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Global Design Adjustments (hardware-accelerated!) */}
            <div className="space-y-5 px-6 py-6">
              <p className="text-[13px] font-medium text-[#2b322e]">Color &amp; atmosphere</p>
              <div className="grid grid-cols-2 gap-5">
                <SliderField
                  id="adj-sat"
                  label="Saturation"
                  description="Boosts or desaturates the background colors."
                  value={settings.adjSaturation}
                  min={0}
                  max={2}
                  step={0.05}
                  display={`${Math.round(settings.adjSaturation * 100)}%`}
                  onValue={(v) => onChange({ adjSaturation: v })}
                />
                <SliderField
                  id="adj-hue"
                  label="Hue shift"
                  description="Rotates all hues in the background image."
                  value={settings.adjHue}
                  min={-180}
                  max={180}
                  step={5}
                  display={`${settings.adjHue}°`}
                  onValue={(v) => onChange({ adjHue: v })}
                />
              </div>
              <div className="grid grid-cols-2 gap-5">
                <SliderField
                  id="adj-blur"
                  label="Blur"
                  description="Softens the background image so text and shapes pop sharply."
                  value={settings.adjBlur}
                  min={0}
                  max={16}
                  step={0.5}
                  display={`${settings.adjBlur.toFixed(1)} px`}
                  onValue={(v) => onChange({ adjBlur: v })}
                />
                <SliderField
                  id="adj-vignette"
                  label="Vignette"
                  description="Darkens the outer corners to focus attention on the center."
                  value={settings.adjVignette}
                  min={0}
                  max={1}
                  step={0.05}
                  display={`${Math.round(settings.adjVignette * 100)}%`}
                  onValue={(v) => onChange({ adjVignette: v })}
                />
              </div>
            </div>

            {/* Mask Extraction controls (Studio mode) */}
            {view === 'studio' && !isBlendMode && (
              <div className="space-y-5 px-6 py-6">
                <p className="text-[13px] font-medium text-[#2b322e]">Mask extraction</p>
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#f1f3ef] p-1">
                  {ALGORITHMS.map((alg) => (
                    <button
                      key={alg.id}
                      type="button"
                      title={alg.hint}
                      onClick={() => onChange({ algorithm: alg.id }, true)}
                      className={`h-8 whitespace-nowrap rounded-md px-2 text-xs font-semibold transition-colors ${
                        settings.algorithm === alg.id
                          ? 'bg-white text-[#141816] shadow-xs'
                          : 'text-[#646d67] hover:text-[#141816]'
                      }`}
                    >
                      {alg.label}
                    </button>
                  ))}
                </div>
                {(settings.algorithm === 'ribbon' || settings.algorithm === 'stipple') && (
                  <SliderField
                    id="density-slider"
                    label={settings.algorithm === 'ribbon' ? 'Ribbon bands' : 'Halftone dots'}
                    description="Controls how finely the image is traced into bands or circles."
                    value={settings.density}
                    min={18}
                    max={92}
                    step={2}
                    display={`${settings.density}`}
                    onValue={(v) => onChange({ density: v })}
                  />
                )}
                {(settings.algorithm === 'stencil' || settings.algorithm === 'contour') && (
                  <SliderField
                    id="threshold-slider"
                    label={settings.algorithm === 'contour' ? 'Edge sensitivity' : 'Threshold'}
                    description="Light-to-dark cutoff deciding which areas turn into cutout shapes."
                    value={settings.threshold}
                    min={24}
                    max={232}
                    step={2}
                    display={`${settings.threshold}`}
                    onValue={(v) => onChange({ threshold: v })}
                  />
                )}
                <SliderField
                  id="contrast-slider"
                  label="Contrast"
                  description="Separates dark tones from light tones for crisper cutouts."
                  value={settings.contrast}
                  min={0.6}
                  max={2.6}
                  step={0.05}
                  display={`${settings.contrast.toFixed(2)}×`}
                  onValue={(v) => onChange({ contrast: v })}
                />
                {settings.algorithm === 'stencil' && (
                  <SliderField
                    id="detail-slider"
                    label="Edge detail"
                    description="Boosts fine features like eyes, teeth, and creases."
                    value={settings.detailBoost}
                    min={0}
                    max={1}
                    step={0.05}
                    display={`${Math.round(settings.detailBoost * 100)}%`}
                    onValue={(v) => onChange({ detailBoost: v })}
                  />
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: PRESETS (Strictly separated procedural backgrounds & overlay templates) */}
        {view !== 'manual' && activeTab === 'presets' && (
          <div className="divide-y divide-[#f0f2ee]">
            <div className="space-y-4 px-6 py-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[12px] font-semibold text-[#2b322e]">Apply backgrounds to</p>
                <div className="flex rounded-lg bg-[#f1f3ef] p-1">
                  <button
                    type="button"
                    onClick={() => setPresetTarget('bg')}
                    className={`h-7 rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                      presetTarget === 'bg' ? 'bg-white text-[#141816] shadow-xs' : 'text-[#646d67]'
                    }`}
                  >
                    Background
                  </button>
                  <button
                    type="button"
                    onClick={() => setPresetTarget('layer3')}
                    className={`h-7 rounded-md px-2.5 text-[11px] font-semibold transition-colors ${
                      presetTarget === 'layer3' ? 'bg-white text-[#141816] shadow-xs' : 'text-[#646d67]'
                    }`}
                  >
                    Layer 3
                  </button>
                </div>
              </div>

              <div className="flex flex-nowrap gap-1 overflow-x-auto pb-0.5" role="tablist" aria-label="Preset categories">
                {(
                  [
                    { id: 'bg-gradients', label: 'Gradients' },
                    { id: 'bg-patterns', label: 'Patterns' },
                    { id: 'bg-fractals', label: 'Fractals' },
                    { id: 'ov-shapes', label: 'Shapes' },
                    { id: 'ov-text', label: 'Text' },
                  ] as const
                ).map((sec) => {
                  const active = presetSection === sec.id;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setPresetSection(sec.id)}
                      className={`shrink-0 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                        active
                          ? 'bg-[#141816] text-white'
                          : 'bg-[#eff1ed] text-[#525b56] hover:bg-[#e1e5de] hover:text-[#141816]'
                      }`}
                    >
                      {sec.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="px-6 py-5">
              {presetSection === 'bg-gradients' && (
                <div className="grid grid-cols-2 gap-3">
                  {GRADIENT_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyBgOrLayer3(p.url, p.name)}
                      className="group overflow-hidden rounded-lg border border-[#e0e4de] text-left transition-colors hover:border-[#166534]"
                    >
                      <img
                        src={p.url}
                        alt={p.name}
                        className="aspect-[16/10] w-full object-cover"
                      />
                      <p className="truncate px-2.5 py-1.5 text-[11px] font-semibold text-[#141816]">
                        {p.name}
                      </p>
                    </button>
                  ))}
                </div>
              )}

              {presetSection === 'bg-patterns' && (
                <div className="grid grid-cols-2 gap-3">
                  {PATTERN_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyBgOrLayer3(p.url, p.name)}
                      className="group overflow-hidden rounded-lg border border-[#e0e4de] text-left transition-colors hover:border-[#166534]"
                    >
                      <img
                        src={p.url}
                        alt={p.name}
                        className="aspect-[16/10] w-full object-cover"
                      />
                      <p className="truncate px-2.5 py-1.5 text-[11px] font-semibold text-[#141816]">
                        {p.name}
                      </p>
                    </button>
                  ))}
                </div>
              )}

              {presetSection === 'bg-fractals' && (
                <div className="grid grid-cols-2 gap-3">
                  {fractalPresets.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyBgOrLayer3(p.url, p.name)}
                      className="group overflow-hidden rounded-lg border border-[#e0e4de] text-left transition-colors hover:border-[#166534]"
                    >
                      <img
                        src={p.url}
                        alt={p.name}
                        className="aspect-[16/10] w-full object-cover"
                      />
                      <p className="truncate px-2.5 py-1.5 text-[11px] font-semibold text-[#141816]">
                        {p.name}
                      </p>
                    </button>
                  ))}
                </div>
              )}

              {presetSection === 'ov-shapes' && (
                <div className="space-y-3">
                  <p className="text-[11px] text-[#6d7670]">
                    Selecting a shape switches to Studio mode as your overlay cutout.
                  </p>
                  <div className="grid grid-cols-3 gap-2.5">
                    {OVERLAY_SHAPE_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onSelectDesign(p.url, p.name)}
                        className="overflow-hidden rounded-lg border border-[#e0e4de] bg-white p-1.5 text-center transition-colors hover:border-[#166534]"
                      >
                        <img
                          src={p.url}
                          alt={p.name}
                          className="aspect-square w-full object-contain"
                        />
                        <p className="mt-1 truncate text-[10px] font-semibold text-[#141816]">
                          {p.name}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {presetSection === 'ov-text' && (
                <div className="space-y-2.5">
                  <p className="text-[11px] text-[#6d7670]">
                    Starter typography templates applied to Word Snip.
                  </p>
                  {TEXT_PRESETS.map((tp) => (
                    <button
                      key={tp.id}
                      type="button"
                      onClick={() => onApplyTextPreset(tp)}
                      className="flex w-full items-center justify-between rounded-lg border border-[#e0e4de] bg-[#fafbf9] px-3.5 py-3 text-left transition-colors hover:border-[#166534] hover:bg-white"
                    >
                      <span className="truncate font-display text-sm font-bold text-[#141816]">
                        {tp.name}
                      </span>
                      <span className="text-[10px] font-medium text-[#6d7670]">
                        {tp.fillMode === 'image' ? 'Cutout' : tp.fillMode === 'solid' ? 'Solid' : 'Tint'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: HISTORY (Strictly previously used images — separate from Presets!) */}
        {view !== 'manual' && activeTab === 'history' && (
          <div className="divide-y divide-[#f0f2ee]">
            <div className="space-y-3 px-6 py-6">
              <p className="text-[13px] font-medium text-[#2b322e]">Recent backgrounds</p>
              <div className="grid grid-cols-3 gap-2.5">
                {bgHistory.map((item) => {
                  const active = bgMeta.url === item.url;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.name}
                      onClick={() => onSelectBg(item.url, item.name)}
                      className={`overflow-hidden rounded-lg border text-left transition-colors ${
                        active
                          ? 'border-[#166534] ring-2 ring-[#166534]/25'
                          : 'border-[#e0e4de] hover:border-[#8b948e]'
                      }`}
                    >
                      <img
                        src={item.url}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="aspect-[4/3] w-full object-cover"
                      />
                      <p className="truncate px-1.5 py-1 text-[10px] font-medium text-[#363f39]">
                        {item.name}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 px-6 py-6">
              <p className="text-[13px] font-medium text-[#2b322e]">Recent overlays</p>
              <div className="grid grid-cols-3 gap-2.5">
                {overlayHistory.map((item) => {
                  const active = designMeta.url === item.url;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.name}
                      onClick={() => onSelectDesign(item.url, item.name)}
                      className={`overflow-hidden rounded-lg border text-left transition-colors ${
                        active
                          ? 'border-[#166534] ring-2 ring-[#166534]/25'
                          : 'border-[#e0e4de] hover:border-[#8b948e]'
                      }`}
                    >
                      <img
                        src={item.url}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="aspect-[4/3] w-full object-cover object-top"
                      />
                      <p className="truncate px-1.5 py-1 text-[10px] font-medium text-[#363f39]">
                        {item.name}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 px-6 py-6">
              <p className="text-[13px] font-medium text-[#2b322e]">Recent Layer 3 fills</p>
              <div className="grid grid-cols-3 gap-2.5">
                {layer3History.map((item) => {
                  const active = settings.layer3Visible && layer3Meta.url === item.url;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.name}
                      onClick={() => {
                        onSelectLayer3(item.url, item.name);
                        onChange({ layer3Visible: true }, true);
                      }}
                      className={`overflow-hidden rounded-lg border text-left transition-colors ${
                        active
                          ? 'border-[#166534] ring-2 ring-[#166534]/25'
                          : 'border-[#e0e4de] hover:border-[#8b948e]'
                      }`}
                    >
                      <img
                        src={item.url}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="aspect-[4/3] w-full object-cover"
                      />
                      <p className="truncate px-1.5 py-1 text-[10px] font-medium text-[#363f39]">
                        {item.name}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: LAYERS & CANVAS (All 3 Layers + Transform + Fit) */}
        {view !== 'manual' && activeTab === 'canvas' && (
          <div className="divide-y divide-[#f0f2ee]">
            <div className="space-y-4 px-6 py-6">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-[#166534]" aria-hidden="true" />
                <p className="text-[13px] font-medium text-[#2b322e]">Layers stack</p>
              </div>

              <div className="space-y-3.5">
                {/* Layer 1: Overlay / Text */}
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-[#e0e4de] bg-[#fafbf9]">
                    {view === 'word' ? (
                      <div className="flex h-full w-full items-center justify-center font-display text-xs font-bold text-[#141816]">
                        Aa
                      </div>
                    ) : (
                      <img
                        src={designMeta.url}
                        alt={`Overlay layer: ${designMeta.name}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover object-top"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#141816]">
                      1. {view === 'word' ? settings.wordText || 'Text' : 'Overlay image'}
                    </p>
                    <p className="truncate font-mono text-[10px] text-[#6d7670] tabular-nums">
                      {view === 'word'
                        ? 'Cutout text layer'
                        : `${designMeta.name} · ${designMeta.width}×${designMeta.height}`}
                    </p>
                  </div>
                  <input
                    ref={designInputRef}
                    type="file"
                    accept="image/*"
                    aria-label="Upload overlay image"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e, onSelectDesign)}
                  />
                  {view !== 'word' && (
                    <button
                      type="button"
                      title="Upload overlay image"
                      aria-label="Upload overlay image"
                      onClick={() => designInputRef.current?.click()}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#e0e4de] text-[#4b544e] hover:bg-[#f2f4f0]"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label={settings.overlayVisible ? 'Hide overlay layer' : 'Show overlay layer'}
                    aria-pressed={settings.overlayVisible}
                    onClick={() => onChange({ overlayVisible: !settings.overlayVisible }, true)}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#e0e4de] text-[#4b544e] hover:bg-[#f2f4f0]"
                  >
                    {settings.overlayVisible ? (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 text-[#9ca39e]" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {/* Layer 2: Main Background */}
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg border border-[#e0e4de] bg-[#fafbf9]">
                    <img
                      src={bgMeta.url}
                      alt={`Background layer: ${bgMeta.name}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#141816]">2. Background</p>
                    <p className="truncate font-mono text-[10px] text-[#6d7670] tabular-nums">
                      {bgMeta.name} · {bgMeta.width}×{bgMeta.height}
                    </p>
                  </div>
                  <input
                    ref={bgInputRef}
                    type="file"
                    accept="image/*"
                    aria-label="Upload background image"
                    className="hidden"
                    onChange={(e) => handleFileUpload(e, onSelectBg)}
                  />
                  <button
                    type="button"
                    title="Upload background image"
                    aria-label="Upload background image"
                    onClick={() => bgInputRef.current?.click()}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#e0e4de] text-[#4b544e] hover:bg-[#f2f4f0]"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={settings.backgroundVisible ? 'Hide background layer' : 'Show background layer'}
                    aria-pressed={settings.backgroundVisible}
                    onClick={() => onChange({ backgroundVisible: !settings.backgroundVisible }, true)}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#e0e4de] text-[#4b544e] hover:bg-[#f2f4f0]"
                  >
                    {settings.backgroundVisible ? (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 text-[#9ca39e]" aria-hidden="true" />
                    )}
                  </button>
                </div>

                {/* Layer 3: Inside Fill OR Replace Surrounding */}
                <div className="flex items-center gap-3">
                  <div className={`h-10 w-10 shrink-0 overflow-hidden rounded-lg border ${settings.layer3Visible ? 'border-[#166534]' : 'border-[#e0e4de] opacity-55'} bg-[#fafbf9]`}>
                    <img
                      src={layer3Meta.url}
                      alt={`Layer 3 fill: ${layer3Meta.name}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#141816]">3. Fill / Surround</p>
                    <p className="truncate font-mono text-[10px] text-[#6d7670] tabular-nums">
                      {settings.layer3Visible
                        ? `${layer3Meta.name} · ${settings.layer3Target === 'inside' ? 'Inside' : 'Around'}`
                        : 'Hidden — toggle eye to enable'}
                    </p>
                  </div>
                  <input
                    ref={layer3InputRef}
                    type="file"
                    accept="image/*"
                    aria-label="Upload Layer 3 image"
                    className="hidden"
                    onChange={(e) =>
                      handleFileUpload(e, (url, name, custom) => {
                        onSelectLayer3(url, name, custom);
                        onChange({ layer3Visible: true }, true);
                      })
                    }
                  />
                  <button
                    type="button"
                    title="Upload Layer 3 image"
                    aria-label="Upload Layer 3 image"
                    onClick={() => layer3InputRef.current?.click()}
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#e0e4de] text-[#4b544e] hover:bg-[#f2f4f0]"
                  >
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={settings.layer3Visible ? 'Disable Layer 3' : 'Enable Layer 3'}
                    aria-pressed={settings.layer3Visible}
                    onClick={() => onChange({ layer3Visible: !settings.layer3Visible }, true)}
                    className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                      settings.layer3Visible
                        ? 'border-[#166534] bg-[#166534]/10 text-[#14532d]'
                        : 'border-[#e0e4de] text-[#4b544e] hover:bg-[#f2f4f0]'
                    }`}
                  >
                    {settings.layer3Visible ? (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 text-[#9ca39e]" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {settings.layer3Visible && (
                <div className="space-y-4 border-t border-[#f0f2ee] pt-4">
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#f1f3ef] p-1">
                    {LAYER3_TARGETS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => onChange({ layer3Target: t.id }, true)}
                        className={`h-8 rounded-md text-[11px] font-semibold transition-colors ${
                          settings.layer3Target === t.id
                            ? 'bg-white text-[#141816] shadow-xs'
                            : 'text-[#646d67] hover:text-[#141816]'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-5">
                    <SliderField
                      id="layer3-scale"
                      label="Layer 3 zoom"
                      description="Scales the Layer 3 image or texture."
                      value={settings.layer3Scale}
                      min={0.4}
                      max={2.4}
                      step={0.05}
                      display={`${Math.round(settings.layer3Scale * 100)}%`}
                      onValue={(v) => onChange({ layer3Scale: v })}
                    />
                    <SliderField
                      id="layer3-opacity"
                      label="Opacity"
                      description="Sets how strong Layer 3 appears."
                      value={settings.layer3Opacity}
                      min={0.1}
                      max={1}
                      step={0.05}
                      display={`${Math.round(settings.layer3Opacity * 100)}%`}
                      onValue={(v) => onChange({ layer3Opacity: v })}
                    />
                  </div>
                </div>
              )}

              {view !== 'word' && (
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#f1f3ef] p-1 pt-1">
                  {FRAME_MODES.map((fm) => (
                    <button
                      key={fm.id}
                      type="button"
                      onClick={() => onChange({ frameMode: fm.id }, true)}
                      className={`h-8 whitespace-nowrap rounded-md px-2 text-xs font-semibold transition-colors ${
                        settings.frameMode === fm.id
                          ? 'bg-white text-[#141816] shadow-xs'
                          : 'text-[#646d67] hover:text-[#141816]'
                      }`}
                    >
                      {fm.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-5 px-6 py-6">
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-medium text-[#2b322e]">Transform</p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    title="Flip horizontally"
                    aria-label="Flip overlay horizontally"
                    aria-pressed={settings.transform.flipX}
                    onClick={() => onPatchTransform({ flipX: !settings.transform.flipX }, true)}
                    className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition-colors ${
                      settings.transform.flipX
                        ? 'border-[#166534] bg-[#166534]/10 text-[#14532d]'
                        : 'border-[#e0e4de] text-[#4b544e] hover:bg-[#f2f4f0]'
                    }`}
                  >
                    <FlipHorizontal2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange({ transform: DEFAULT_TRANSFORM }, true)}
                    className="rounded-md px-2 py-1 text-[11px] font-medium text-[#6c756f] hover:bg-[#f2f4f0] hover:text-[#141816]"
                  >
                    Reset
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-5">
                <SliderField
                  id="overlay-scale"
                  label="Scale"
                  description="Resizes the cutout layer."
                  value={settings.transform.scale}
                  min={0.2}
                  max={2.0}
                  step={0.02}
                  display={`${Math.round(settings.transform.scale * 100)}%`}
                  onValue={(v) => onPatchTransform({ scale: v })}
                />
                <SliderField
                  id="overlay-rotation"
                  label="Rotate"
                  description="Rotates the cutout layer (-90° stands vertical)."
                  value={settings.transform.rotation}
                  min={-180}
                  max={180}
                  step={1}
                  display={`${Math.round(settings.transform.rotation)}°`}
                  onValue={(v) => onPatchTransform({ rotation: v })}
                />
              </div>
              <div className="grid grid-cols-2 gap-5">
                <SliderField
                  id="overlay-x"
                  label="Position X"
                  description="Moves left or right across the canvas."
                  value={settings.transform.x}
                  min={0.05}
                  max={0.95}
                  step={0.01}
                  display={`${Math.round(settings.transform.x * 100)}%`}
                  onValue={(v) => onPatchTransform({ x: v })}
                />
                <SliderField
                  id="overlay-y"
                  label="Position Y"
                  description="Moves up or down on the canvas."
                  value={settings.transform.y}
                  min={0.05}
                  max={0.95}
                  step={0.01}
                  display={`${Math.round(settings.transform.y * 100)}%`}
                  onValue={(v) => onPatchTransform({ y: v })}
                />
              </div>
              {view === 'word' && (
                <SliderField
                  id="floor-tilt"
                  label="Perspective tilt"
                  description="Narrows the top edge so lettering recedes into a horizon."
                  value={settings.wordFloorTilt}
                  min={0}
                  max={0.95}
                  step={0.02}
                  display={`${Math.round(settings.wordFloorTilt * 100)}%`}
                  onValue={(v) => onChange({ wordFloorTilt: v })}
                />
              )}
            </div>

            <div className="space-y-5 px-6 py-6">
              <p className="text-[13px] font-medium text-[#2b322e]">Background fit</p>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#f1f3ef] p-1">
                {FILL_FITS.map((fit) => (
                  <button
                    key={fit.id}
                    type="button"
                    onClick={() => onChange({ fillFit: fit.id }, true)}
                    className={`h-8 rounded-md text-xs font-semibold transition-colors ${
                      settings.fillFit === fit.id
                        ? 'bg-white text-[#141816] shadow-xs'
                        : 'text-[#646d67] hover:text-[#141816]'
                    }`}
                  >
                    {fit.label}
                  </button>
                ))}
              </div>
              <SliderField
                id="fill-scale"
                label="Background zoom"
                description="Zooms the background image."
                value={settings.fillScale}
                min={0.25}
                max={2.4}
                step={0.05}
                display={`${Math.round(settings.fillScale * 100)}%`}
                onValue={(v) => onChange({ fillScale: v })}
              />
              <div className="grid grid-cols-2 gap-5">
                <SliderField
                  id="fill-offset-x"
                  label="Shift X"
                  description="Pans the background left or right."
                  value={settings.fillOffsetX}
                  min={-1}
                  max={1}
                  step={0.05}
                  display={`${Math.round(settings.fillOffsetX * 100)}%`}
                  onValue={(v) => onChange({ fillOffsetX: v })}
                />
                <SliderField
                  id="fill-offset-y"
                  label="Shift Y"
                  description="Pans the background up or down."
                  value={settings.fillOffsetY}
                  min={-1}
                  max={1}
                  step={0.05}
                  display={`${Math.round(settings.fillOffsetY * 100)}%`}
                  onValue={(v) => onChange({ fillOffsetY: v })}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
