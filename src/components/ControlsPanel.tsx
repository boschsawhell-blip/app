import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal2,
  GripVertical,
  Info,
  Italic,
  Layers,
  Link2,
  Paintbrush,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Type,
  Undo2,
  Unlink2,
  Upload,
} from 'lucide-react';
import { FontPicker } from './FontPicker';
import { PresetCreatorDialog } from './PresetCreatorDialog';
import type { FontDefinition } from '../lib/fonts';
import {
  detectMediaKind,
  type LayerSlot,
  type MediaKind,
  type StackLayer,
} from '../lib/layerEngine';
import type { CustomPresetCategory, CustomPresetRecord } from '../lib/presetBuilder';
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
  stackLayers: StackLayer[];
  selectedLayerId: string | null;
  customPresets: CustomPresetRecord[];
  bgHistory: ImageHistoryItem[];
  overlayHistory: ImageHistoryItem[];
  layer3History: ImageHistoryItem[];
  palette: SampledPalette | null;
  manualStrokeCount: number;
  originalCanvasDims: { width: number; height: number };
  customFonts?: FontDefinition[];
  onAddCustomFont?: (font: FontDefinition) => void;
  onRemoveCustomFont?: (fontId: string) => void;
  onChange: (patch: Partial<SnipSettings>, forceNewStep?: boolean) => void;
  onPatchTransform: (patch: Partial<OverlayTransform>, forceNewStep?: boolean) => void;
  onSelectDesign: (url: string, name: string, isCustom?: boolean, mediaKind?: MediaKind) => void;
  onSelectBg: (url: string, name: string, isCustom?: boolean, mediaKind?: MediaKind) => void;
  onSelectLayer3: (url: string, name: string, isCustom?: boolean, mediaKind?: MediaKind) => void;
  onSelectStackLayer: (id: string | null) => void;
  onAddStackLayer: (slot: LayerSlot) => void;
  onUpdateStackLayer: (id: string, patch: Partial<StackLayer>, forceNewStep?: boolean) => void;
  onDeleteStackLayer: (id: string) => void;
  onClearSlot: (slot: LayerSlot) => void;
  onDeleteOverlayLayer: () => void;
  onWipeAllLayers: () => void;
  onAddNewText: () => void;
  onReorderStackLayer: (draggedId: string, targetId: string, position: 'before' | 'after') => void;
  onStepStackLayer: (id: string, direction: 'up' | 'down') => void;
  onMoveStackLayerToSlot: (id: string, slot: LayerSlot) => void;
  onSaveCustomPreset: (record: CustomPresetRecord, applyTarget?: 'bg' | 'layer3' | 'overlay' | 'selected') => void;
  onDeleteCustomPreset: (id: string) => void;
  onApplyTextPreset: (preset: TextPresetItem) => void;
  onResetSettings: () => void;
  onUndoStroke: () => void;
  onClearStrokes: () => void;
}

type InspectorTab = 'text' | 'effects' | 'presets' | 'history' | 'canvas';
type PresetSection = 'bg-gradients' | 'bg-patterns' | 'bg-fractals' | 'ov-shapes' | 'ov-text';

const MEDIA_ACCEPT = 'image/*,video/mp4,video/webm,video/quicktime,.gif,.mp4,.webm,.mov,.m4v,.ogv';

function MediaThumb({
  url,
  alt,
  mediaKind,
  className,
}: {
  url: string;
  alt: string;
  mediaKind?: MediaKind;
  className: string;
}) {
  const kind = mediaKind ?? detectMediaKind(url, url);
  if (kind === 'video') {
    return (
      <video
        src={url}
        muted
        loop
        playsInline
        autoPlay
        aria-label={alt}
        className={className}
      />
    );
  }
  return <img src={url} alt={alt} referrerPolicy="no-referrer" className={className} />;
}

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
  stackLayers,
  selectedLayerId,
  customPresets,
  bgHistory,
  overlayHistory,
  layer3History,
  palette,
  manualStrokeCount,
  originalCanvasDims,
  customFonts,
  onAddCustomFont,
  onRemoveCustomFont,
  onChange,
  onPatchTransform,
  onSelectDesign,
  onSelectBg,
  onSelectLayer3,
  onSelectStackLayer,
  onAddStackLayer,
  onUpdateStackLayer,
  onDeleteStackLayer,
  onClearSlot,
  onDeleteOverlayLayer,
  onWipeAllLayers,
  onAddNewText,
  onReorderStackLayer,
  onStepStackLayer,
  onMoveStackLayerToSlot,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  onApplyTextPreset,
  onResetSettings,
  onUndoStroke,
  onClearStrokes,
}: ControlsPanelProps) {
  const designInputRef = useRef<HTMLInputElement>(null);
  const layerUploadRef = useRef<HTMLInputElement>(null);
  const pendingUploadLayerIdRef = useRef<string | null>(null);

  const [tab, setTab] = useState<InspectorTab>('text');
  const [presetTarget, setPresetTarget] = useState<'bg' | 'layer3' | 'overlay' | 'selected'>('bg');
  const [presetSection, setPresetSection] = useState<PresetSection>('bg-gradients');

  // Custom Preset Creator dialog state
  const [creatorOpen, setCreatorOpen] = useState(false);
  const [creatorCategory, setCreatorCategory] = useState<CustomPresetCategory>('gradient');
  const [editingPreset, setEditingPreset] = useState<CustomPresetRecord | null>(null);

  // Drag & Drop layer reordering state
  const [draggedLayerId, setDraggedLayerId] = useState<string | null>(null);
  const [dropHint, setDropHint] = useState<{ targetId: string; position: 'before' | 'after' } | null>(null);
  const [dropSlotHint, setDropSlotHint] = useState<LayerSlot | null>(null);

  // Lazily build procedural fractal previews only when the user views the Fractals section
  const fractalPresets = useMemo(() => {
    if (tab !== 'presets' || presetSection !== 'bg-fractals') return [];
    return FRACTAL_META.map((meta) => ({
      id: meta.id,
      name: meta.name,
      url: buildFractalDataUrl(meta.id),
    }));
  }, [tab, presetSection]);

  const handleMediaFileUpload = (
    e: ChangeEvent<HTMLInputElement>,
    cb: (url: string, name: string, isCustom: boolean, mediaKind: MediaKind) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const cleanName = file.name.replace(/\.[^/.]+$/, '');
    const kind = detectMediaKind(file.type || file.name, file.name);
    if (kind === 'video') {
      const objectUrl = URL.createObjectURL(file);
      cb(objectUrl, cleanName, true, kind);
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          cb(reader.result, cleanName, true, kind);
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const openCreator = (cat: CustomPresetCategory, existing?: CustomPresetRecord) => {
    setCreatorCategory(cat);
    setEditingPreset(existing ?? null);
    setCreatorOpen(true);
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

  const selectedLayer = stackLayers.find((l) => l.id === selectedLayerId) ?? null;

  const applyPresetToTarget = (url: string, name: string, category: CustomPresetCategory) => {
    if (presetTarget === 'selected' && selectedLayer) {
      onUpdateStackLayer(selectedLayer.id, { url, name, mediaKind: 'image', isCustom: true, visible: true }, true);
      if (selectedLayer.slot === 'layer3') onChange({ layer3Visible: true }, true);
      else onChange({ backgroundVisible: true }, true);
      return;
    }
    if (presetTarget === 'overlay' && category === 'shape') {
      onSelectDesign(url, name, false, 'image');
      return;
    }
    if (presetTarget === 'layer3') {
      onSelectLayer3(url, name, false, 'image');
      onChange({ layer3Visible: true }, true);
    } else {
      onSelectBg(url, name, false, 'image');
    }
  };

  const handleResizeDim = (axis: 'w' | 'h', raw: number) => {
    const val = Math.max(64, Math.min(2400, Math.round(raw || 64)));
    const curW = settings.canvasWidth || originalCanvasDims.width || 738;
    const curH = settings.canvasHeight || originalCanvasDims.height || 414;
    if (settings.canvasAspectLocked) {
      const ratio = curW / Math.max(1, curH);
      if (axis === 'w') {
        onChange({ canvasWidth: val, canvasHeight: Math.max(64, Math.round(val / ratio)) });
      } else {
        onChange({ canvasHeight: val, canvasWidth: Math.max(64, Math.round(val * ratio)) });
      }
    } else {
      onChange(axis === 'w' ? { canvasWidth: val } : { canvasHeight: val });
    }
  };

  const bgLayers = stackLayers.filter((l) => l.slot === 'background');
  const l3Layers = stackLayers.filter((l) => l.slot === 'layer3');
  const visibleBgCount = bgLayers.filter((l) => l.visible).length;
  const visibleL3Count = l3Layers.filter((l) => l.visible).length;

  const targetLabel =
    presetTarget === 'selected' && selectedLayer
      ? selectedLayer.name
      : presetTarget === 'layer3'
        ? 'Layer 3'
        : presetTarget === 'overlay'
          ? 'Overlay'
          : 'Background';

  const handleLayerDragStart = (e: DragEvent<HTMLDivElement>, id: string) => {
    setDraggedLayerId(id);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', id);
  };

  const handleLayerDragOver = (e: DragEvent<HTMLDivElement>, targetId: string) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const rect = e.currentTarget.getBoundingClientRect();
    const pos: 'before' | 'after' = e.clientY - rect.top < rect.height * 0.5 ? 'before' : 'after';
    if (dropHint?.targetId !== targetId || dropHint?.position !== pos) {
      setDropHint({ targetId, position: pos });
    }
    setDropSlotHint(null);
  };

  const handleLayerDrop = (e: DragEvent<HTMLDivElement>, targetId: string) => {
    e.preventDefault();
    const dragId = draggedLayerId || e.dataTransfer.getData('text/plain');
    if (dragId && dragId !== targetId) {
      onReorderStackLayer(dragId, targetId, dropHint?.position ?? 'before');
    }
    setDraggedLayerId(null);
    setDropHint(null);
    setDropSlotHint(null);
  };

  const handleSlotDrop = (e: DragEvent<HTMLDivElement>, slot: LayerSlot) => {
    e.preventDefault();
    const dragId = draggedLayerId || e.dataTransfer.getData('text/plain');
    if (dragId) {
      onMoveStackLayerToSlot(dragId, slot);
    }
    setDraggedLayerId(null);
    setDropHint(null);
    setDropSlotHint(null);
  };

  const renderLayerRow = (layer: StackLayer, slotLayers: StackLayer[], visibleIndex: number, visibleTotal: number) => {
    const isSelected = selectedLayerId === layer.id;
    const isDropBefore = dropHint?.targetId === layer.id && dropHint.position === 'before' && draggedLayerId !== layer.id;
    const isDropAfter = dropHint?.targetId === layer.id && dropHint.position === 'after' && draggedLayerId !== layer.id;
    const globalIdx = stackLayers.findIndex((l) => l.id === layer.id);
    const sliceNote =
      layer.visible && visibleTotal > 1
        ? ` · Slice ${visibleIndex + 1}/${visibleTotal}`
        : '';
    const kindBadge = layer.mediaKind === 'video' ? 'MP4' : layer.mediaKind === 'gif' ? 'GIF' : '';

    return (
      <div
        key={layer.id}
        draggable
        onDragStart={(e) => handleLayerDragStart(e, layer.id)}
        onDragEnd={() => {
          setDraggedLayerId(null);
          setDropHint(null);
          setDropSlotHint(null);
        }}
        onDragOver={(e) => handleLayerDragOver(e, layer.id)}
        onDrop={(e) => handleLayerDrop(e, layer.id)}
        onClick={() => onSelectStackLayer(isSelected ? null : layer.id)}
        className={`relative cursor-pointer rounded-lg border p-2 transition-colors ${
          isSelected
            ? 'border-[#166534] bg-[#f4f8f5]'
            : 'border-[#e3e7e1] bg-white hover:border-[#b7c0b5]'
        } ${draggedLayerId === layer.id ? 'opacity-45' : ''}`}
      >
        {isDropBefore && (
          <div className="pointer-events-none absolute -top-1 right-1 left-1 h-0.5 rounded-full bg-[#166534]" />
        )}
        {isDropAfter && (
          <div className="pointer-events-none absolute right-1 -bottom-1 left-1 h-0.5 rounded-full bg-[#166534]" />
        )}

        <div className="flex items-center gap-2">
          <GripVertical
            className="h-3.5 w-3.5 shrink-0 cursor-grab text-[#9ca39e] active:cursor-grabbing"
            aria-hidden="true"
          />
          <div
            className={`relative h-9 w-9 shrink-0 overflow-hidden rounded-md border ${
              layer.visible ? 'border-[#cfd6cc]' : 'border-[#e0e4de] opacity-45'
            } bg-[#f5f6f4]`}
          >
            <MediaThumb
              url={layer.url}
              alt={layer.name}
              mediaKind={layer.mediaKind}
              className="h-full w-full object-cover"
            />
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-semibold text-[#141816]">
              {layer.name}
              {kindBadge ? (
                <span className="ml-1.5 font-mono text-[9px] font-bold text-[#166534]">
                  {kindBadge}
                </span>
              ) : null}
            </p>
            <p className="truncate font-mono text-[10px] text-[#6d7670] tabular-nums">
              {layer.fit === 'tile' ? 'Tiled' : layer.fit === 'contain' ? 'Fit' : 'Cover'} {Math.round(layer.scale * 100)}%
              {sliceNote}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              disabled={globalIdx <= 0}
              aria-label={`Move ${layer.name} up`}
              title="Move up"
              onClick={() => onStepStackLayer(layer.id, 'up')}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#6d7670] hover:bg-[#eaede8] hover:text-[#141816] disabled:opacity-25"
            >
              <ArrowUp className="h-3 w-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={globalIdx >= stackLayers.length - 1}
              aria-label={`Move ${layer.name} down`}
              title="Move down"
              onClick={() => onStepStackLayer(layer.id, 'down')}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#6d7670] hover:bg-[#eaede8] hover:text-[#141816] disabled:opacity-25"
            >
              <ArrowDown className="h-3 w-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              title="Upload image, GIF, or MP4"
              aria-label={`Upload media for ${layer.name}`}
              onClick={() => {
                pendingUploadLayerIdRef.current = layer.id;
                layerUploadRef.current?.click();
              }}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#4b544e] hover:bg-[#eaede8]"
            >
              <Upload className="h-3 w-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
              aria-pressed={layer.visible}
              onClick={() => onUpdateStackLayer(layer.id, { visible: !layer.visible }, true)}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#4b544e] hover:bg-[#eaede8]"
            >
              {layer.visible ? (
                <Eye className="h-3 w-3" aria-hidden="true" />
              ) : (
                <EyeOff className="h-3 w-3 text-[#9ca39e]" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              aria-label={`Remove ${layer.name}`}
              title="Remove layer"
              onClick={() => onDeleteStackLayer(layer.id)}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-[#8b948e] hover:bg-[#fef2f2] hover:text-[#b91c1c]"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Inline compact slot switcher & quick fit when selected */}
        {isSelected && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-2.5 flex items-center justify-between gap-2 border-t border-[#e5eae4] pt-2"
          >
            <span className="text-[10px] font-medium text-[#5e6761]">Slot</span>
            <div className="flex rounded-md bg-[#eff1ed] p-0.5">
              <button
                type="button"
                onClick={() => onMoveStackLayerToSlot(layer.id, 'background')}
                className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                  layer.slot === 'background' ? 'bg-white text-[#141816] shadow-2xs' : 'text-[#646d67]'
                }`}
              >
                Background
              </button>
              <button
                type="button"
                onClick={() => onMoveStackLayerToSlot(layer.id, 'layer3')}
                className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                  layer.slot === 'layer3' ? 'bg-white text-[#141816] shadow-2xs' : 'text-[#646d67]'
                }`}
              >
                Layer 3
              </button>
            </div>
          </div>
        )}
      </div>
    );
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

        {/* TAB 3: PRESETS (Procedural & Custom user-created presets — keeps original canvas dimensions!) */}
        {view !== 'manual' && activeTab === 'presets' && (
          <div className="divide-y divide-[#f0f2ee]">
            <div className="space-y-4 px-6 py-5">
              <div className="space-y-2">
                <p className="text-[12px] font-semibold text-[#2b322e]">Apply preset to</p>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#f1f3ef] p-1">
                  <button
                    type="button"
                    onClick={() => setPresetTarget('bg')}
                    className={`h-7 rounded-md px-2 text-[11px] font-semibold transition-colors ${
                      presetTarget === 'bg' ? 'bg-white text-[#141816] shadow-xs' : 'text-[#646d67]'
                    }`}
                  >
                    Background
                  </button>
                  <button
                    type="button"
                    onClick={() => setPresetTarget('layer3')}
                    className={`h-7 rounded-md px-2 text-[11px] font-semibold transition-colors ${
                      presetTarget === 'layer3' ? 'bg-white text-[#141816] shadow-xs' : 'text-[#646d67]'
                    }`}
                  >
                    Layer 3
                  </button>
                  {presetSection === 'ov-shapes' ? (
                    <button
                      type="button"
                      onClick={() => setPresetTarget('overlay')}
                      className={`h-7 rounded-md px-2 text-[11px] font-semibold transition-colors ${
                        presetTarget === 'overlay' ? 'bg-white text-[#141816] shadow-xs' : 'text-[#646d67]'
                      }`}
                    >
                      Overlay
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={!selectedLayer}
                      onClick={() => selectedLayer && setPresetTarget('selected')}
                      title={selectedLayer ? `Apply to ${selectedLayer.name}` : 'Select a layer in Layers tab first'}
                      className={`h-7 truncate rounded-md px-2 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
                        presetTarget === 'selected' ? 'bg-white text-[#141816] shadow-xs' : 'text-[#646d67]'
                      }`}
                    >
                      {selectedLayer ? selectedLayer.name.slice(0, 10) : 'Selected'}
                    </button>
                  )}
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
                      onClick={() => {
                        setPresetSection(sec.id);
                        if (sec.id !== 'ov-shapes' && presetTarget === 'overlay') {
                          setPresetTarget('bg');
                        }
                      }}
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

            <div className="space-y-4 px-6 py-5">
              {presetSection === 'bg-gradients' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    {GRADIENT_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPresetToTarget(p.url, p.name, 'gradient')}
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
                  {customPresets.filter((c) => c.category === 'gradient').length > 0 && (
                    <div className="space-y-2 border-t border-[#f0f2ee] pt-3">
                      <p className="text-[11px] font-semibold text-[#5b645f]">Your gradients</p>
                      <div className="grid grid-cols-2 gap-3">
                        {customPresets
                          .filter((c) => c.category === 'gradient')
                          .map((cp) => (
                            <div
                              key={cp.id}
                              className="group relative overflow-hidden rounded-lg border border-[#dce0da] bg-white transition-colors hover:border-[#166534]"
                            >
                              <button
                                type="button"
                                onClick={() => applyPresetToTarget(cp.url, cp.name, 'gradient')}
                                className="block w-full text-left"
                              >
                                <img src={cp.url} alt={cp.name} className="aspect-[16/10] w-full object-cover" />
                                <p className="truncate px-2.5 py-1.5 text-[11px] font-semibold text-[#141816]">
                                  {cp.name}
                                </p>
                              </button>
                              <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                                <button
                                  type="button"
                                  aria-label={`Edit ${cp.name}`}
                                  onClick={() => openCreator('gradient', cp)}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/95 text-[#141816] shadow-sm hover:text-[#166534]"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${cp.name}`}
                                  onClick={() => onDeleteCustomPreset(cp.id)}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/95 text-[#b91c1c] shadow-sm hover:bg-[#fef2f2]"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => openCreator('gradient')}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#166534]/50 bg-[#f4f8f5] text-xs font-semibold text-[#14532d] transition-colors hover:border-[#166534] hover:bg-[#e8f2eb]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Create your own gradient</span>
                  </button>
                </>
              )}

              {presetSection === 'bg-patterns' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    {PATTERN_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPresetToTarget(p.url, p.name, 'pattern')}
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
                  {customPresets.filter((c) => c.category === 'pattern').length > 0 && (
                    <div className="space-y-2 border-t border-[#f0f2ee] pt-3">
                      <p className="text-[11px] font-semibold text-[#5b645f]">Your patterns</p>
                      <div className="grid grid-cols-2 gap-3">
                        {customPresets
                          .filter((c) => c.category === 'pattern')
                          .map((cp) => (
                            <div
                              key={cp.id}
                              className="group relative overflow-hidden rounded-lg border border-[#dce0da] bg-white transition-colors hover:border-[#166534]"
                            >
                              <button
                                type="button"
                                onClick={() => applyPresetToTarget(cp.url, cp.name, 'pattern')}
                                className="block w-full text-left"
                              >
                                <img src={cp.url} alt={cp.name} className="aspect-[16/10] w-full object-cover" />
                                <p className="truncate px-2.5 py-1.5 text-[11px] font-semibold text-[#141816]">
                                  {cp.name}
                                </p>
                              </button>
                              <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                                <button
                                  type="button"
                                  aria-label={`Edit ${cp.name}`}
                                  onClick={() => openCreator('pattern', cp)}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/95 text-[#141816] shadow-sm hover:text-[#166534]"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${cp.name}`}
                                  onClick={() => onDeleteCustomPreset(cp.id)}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/95 text-[#b91c1c] shadow-sm hover:bg-[#fef2f2]"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => openCreator('pattern')}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#166534]/50 bg-[#f4f8f5] text-xs font-semibold text-[#14532d] transition-colors hover:border-[#166534] hover:bg-[#e8f2eb]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Create your own pattern</span>
                  </button>
                </>
              )}

              {presetSection === 'bg-fractals' && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    {fractalPresets.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPresetToTarget(p.url, p.name, 'fractal')}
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
                  {customPresets.filter((c) => c.category === 'fractal').length > 0 && (
                    <div className="space-y-2 border-t border-[#f0f2ee] pt-3">
                      <p className="text-[11px] font-semibold text-[#5b645f]">Your fractals</p>
                      <div className="grid grid-cols-2 gap-3">
                        {customPresets
                          .filter((c) => c.category === 'fractal')
                          .map((cp) => (
                            <div
                              key={cp.id}
                              className="group relative overflow-hidden rounded-lg border border-[#dce0da] bg-white transition-colors hover:border-[#166534]"
                            >
                              <button
                                type="button"
                                onClick={() => applyPresetToTarget(cp.url, cp.name, 'fractal')}
                                className="block w-full text-left"
                              >
                                <img src={cp.url} alt={cp.name} className="aspect-[16/10] w-full object-cover" />
                                <p className="truncate px-2.5 py-1.5 text-[11px] font-semibold text-[#141816]">
                                  {cp.name}
                                </p>
                              </button>
                              <div className="absolute top-1.5 right-1.5 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                                <button
                                  type="button"
                                  aria-label={`Edit ${cp.name}`}
                                  onClick={() => openCreator('fractal', cp)}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/95 text-[#141816] shadow-sm hover:text-[#166534]"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${cp.name}`}
                                  onClick={() => onDeleteCustomPreset(cp.id)}
                                  className="inline-flex h-6 w-6 items-center justify-center rounded bg-white/95 text-[#b91c1c] shadow-sm hover:bg-[#fef2f2]"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => openCreator('fractal')}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#166534]/50 bg-[#f4f8f5] text-xs font-semibold text-[#14532d] transition-colors hover:border-[#166534] hover:bg-[#e8f2eb]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Create your own fractal</span>
                  </button>
                </>
              )}

              {presetSection === 'ov-shapes' && (
                <div className="space-y-4">
                  <p className="text-[11px] text-[#6d7670]">
                    Applying to <strong className="text-[#141816]">{targetLabel}</strong> keeps your canvas dimensions unchanged.
                  </p>
                  <div className="grid grid-cols-3 gap-2.5">
                    {OVERLAY_SHAPE_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPresetToTarget(p.url, p.name, 'shape')}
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
                  {customPresets.filter((c) => c.category === 'shape').length > 0 && (
                    <div className="space-y-2 border-t border-[#f0f2ee] pt-3">
                      <p className="text-[11px] font-semibold text-[#5b645f]">Your shapes</p>
                      <div className="grid grid-cols-3 gap-2.5">
                        {customPresets
                          .filter((c) => c.category === 'shape')
                          .map((cp) => (
                            <div
                              key={cp.id}
                              className="group relative overflow-hidden rounded-lg border border-[#dce0da] bg-white p-1.5 text-center transition-colors hover:border-[#166534]"
                            >
                              <button
                                type="button"
                                onClick={() => applyPresetToTarget(cp.url, cp.name, 'shape')}
                                className="block w-full"
                              >
                                <img src={cp.url} alt={cp.name} className="aspect-square w-full object-contain" />
                                <p className="mt-1 truncate text-[10px] font-semibold text-[#141816]">
                                  {cp.name}
                                </p>
                              </button>
                              <div className="absolute top-1 right-1 flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                                <button
                                  type="button"
                                  aria-label={`Edit ${cp.name}`}
                                  onClick={() => openCreator('shape', cp)}
                                  className="inline-flex h-5 w-5 items-center justify-center rounded bg-white/95 text-[#141816] shadow-sm"
                                >
                                  <Pencil className="h-2.5 w-2.5" />
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Delete ${cp.name}`}
                                  onClick={() => onDeleteCustomPreset(cp.id)}
                                  className="inline-flex h-5 w-5 items-center justify-center rounded bg-white/95 text-[#b91c1c] shadow-sm"
                                >
                                  <Trash2 className="h-2.5 w-2.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => openCreator('shape')}
                    className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-[#166534]/50 bg-[#f4f8f5] text-xs font-semibold text-[#14532d] transition-colors hover:border-[#166534] hover:bg-[#e8f2eb]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Create your own shape</span>
                  </button>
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

        {/* TAB 4: HISTORY (Previously used images, GIFs, and videos) */}
        {view !== 'manual' && activeTab === 'history' && (
          <div className="divide-y divide-[#f0f2ee]">
            <div className="space-y-3 px-6 py-6">
              <p className="text-[13px] font-medium text-[#2b322e]">Recent backgrounds</p>
              <div className="grid grid-cols-3 gap-2.5">
                {bgHistory.map((item) => {
                  const active = bgMeta.url === item.url;
                  const kind = item.mediaKind ?? detectMediaKind(item.name, item.url);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.name}
                      onClick={() => onSelectBg(item.url, item.name, false, kind)}
                      className={`overflow-hidden rounded-lg border text-left transition-colors ${
                        active
                          ? 'border-[#166534] ring-2 ring-[#166534]/25'
                          : 'border-[#e0e4de] hover:border-[#8b948e]'
                      }`}
                    >
                      <MediaThumb
                        url={item.url}
                        alt={item.name}
                        mediaKind={kind}
                        className="aspect-[4/3] w-full object-cover"
                      />
                      <p className="truncate px-1.5 py-1 text-[10px] font-medium text-[#363f39]">
                        {kind === 'video' ? 'MP4 · ' : kind === 'gif' ? 'GIF · ' : ''}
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
                  const kind = item.mediaKind ?? detectMediaKind(item.name, item.url);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.name}
                      onClick={() => onSelectDesign(item.url, item.name, false, kind)}
                      className={`overflow-hidden rounded-lg border text-left transition-colors ${
                        active
                          ? 'border-[#166534] ring-2 ring-[#166534]/25'
                          : 'border-[#e0e4de] hover:border-[#8b948e]'
                      }`}
                    >
                      <MediaThumb
                        url={item.url}
                        alt={item.name}
                        mediaKind={kind}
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
                  const kind = item.mediaKind ?? detectMediaKind(item.name, item.url);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={item.name}
                      onClick={() => {
                        onSelectLayer3(item.url, item.name, false, kind);
                        onChange({ layer3Visible: true }, true);
                      }}
                      className={`overflow-hidden rounded-lg border text-left transition-colors ${
                        active
                          ? 'border-[#166534] ring-2 ring-[#166534]/25'
                          : 'border-[#e0e4de] hover:border-[#8b948e]'
                      }`}
                    >
                      <MediaThumb
                        url={item.url}
                        alt={item.name}
                        mediaKind={kind}
                        className="aspect-[4/3] w-full object-cover"
                      />
                      <p className="truncate px-1.5 py-1 text-[10px] font-medium text-[#363f39]">
                        {kind === 'video' ? 'MP4 · ' : kind === 'gif' ? 'GIF · ' : ''}
                        {item.name}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: LAYERS & CANVAS (Dynamic Stack + Drag Reorder + Equal Splits + GIF/MP4 + Resize & Tile) */}
        {view !== 'manual' && activeTab === 'canvas' && (
          <div className="divide-y divide-[#f0f2ee]">
            {/* Hidden shared upload input for any stack layer (supports PNG/JPG/WebP/SVG/GIF/MP4/WebM/MOV) */}
            <input
              ref={layerUploadRef}
              type="file"
              accept={MEDIA_ACCEPT}
              aria-label="Upload layer media"
              className="hidden"
              onChange={(e) =>
                handleMediaFileUpload(e, (url, name, custom, kind) => {
                  const targetId = pendingUploadLayerIdRef.current;
                  pendingUploadLayerIdRef.current = null;
                  if (targetId) {
                    onUpdateStackLayer(
                      targetId,
                      { url, name, mediaKind: kind, isCustom: custom, visible: true },
                      true
                    );
                  }
                })
              }
            />

            <div className="space-y-4 px-6 py-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Layers className="h-4 w-4 text-[#166534]" aria-hidden="true" />
                  <p className="text-[13px] font-medium text-[#2b322e]">Layers stack</p>
                </div>
                <button
                  type="button"
                  onClick={() => onAddStackLayer(selectedLayer?.slot ?? 'layer3')}
                  title="Add a new layer (supports images, GIFs, MP4s)"
                  aria-label="Add new layer"
                  className="inline-flex h-7 items-center gap-1 rounded-md bg-[#166534] px-2.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#14532d]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add layer</span>
                </button>
              </div>

              {/* Quick actions: Add new text + Wipe all layers */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onAddNewText();
                    setTab('text');
                  }}
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-[#d6dbd4] bg-white px-2.5 text-[11px] font-semibold text-[#141816] transition-colors hover:border-[#166534] hover:bg-[#f4f8f5]"
                >
                  <Type className="h-3.5 w-3.5 text-[#166534]" aria-hidden="true" />
                  <span>Add new text</span>
                </button>
                <button
                  type="button"
                  onClick={onWipeAllLayers}
                  title="Remove all layers, overlay, and cutout strokes (Ctrl+Z to undo)"
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-[#ecd5d5] bg-[#fffafa] px-2.5 text-[11px] font-semibold text-[#b91c1c] transition-colors hover:border-[#b91c1c] hover:bg-[#fef2f2]"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Wipe all layers</span>
                </button>
              </div>

              {/* Layer 1: Overlay / Text */}
              <div className="flex items-center gap-2.5 rounded-lg border border-[#e3e7e1] bg-[#fafbf9] p-2">
                <div className="h-9 w-9 shrink-0 overflow-hidden rounded-md border border-[#d6dbd4] bg-white">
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
                  <p className="truncate text-[11px] font-semibold text-[#141816]">
                    1.{' '}
                    {!settings.overlayVisible
                      ? view === 'word'
                        ? 'Text (hidden/deleted)'
                        : 'Overlay (hidden/deleted)'
                      : view === 'word'
                        ? settings.wordText || 'Text'
                        : 'Overlay cutout'}
                  </p>
                  <p className="truncate font-mono text-[10px] text-[#6d7670] tabular-nums">
                    {view === 'word'
                      ? 'Cutout text mask'
                      : `${designMeta.name} · ${designMeta.width}×${designMeta.height}`}
                  </p>
                </div>
                <input
                  ref={designInputRef}
                  type="file"
                  accept="image/*"
                  aria-label="Upload overlay image"
                  className="hidden"
                  onChange={(e) => handleMediaFileUpload(e, onSelectDesign)}
                />
                {view !== 'word' && (
                  <button
                    type="button"
                    title="Upload overlay image"
                    aria-label="Upload overlay image"
                    onClick={() => designInputRef.current?.click()}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#e0e4de] bg-white text-[#4b544e] hover:bg-[#f2f4f0]"
                  >
                    <Upload className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  aria-label={settings.overlayVisible ? 'Hide overlay layer' : 'Show overlay layer'}
                  aria-pressed={settings.overlayVisible}
                  onClick={() => onChange({ overlayVisible: !settings.overlayVisible }, true)}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#e0e4de] bg-white text-[#4b544e] hover:bg-[#f2f4f0]"
                >
                  {settings.overlayVisible ? (
                    <Eye className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <EyeOff className="h-3 w-3 text-[#9ca39e]" aria-hidden="true" />
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Delete overlay layer"
                  title="Delete overlay / cutout layer"
                  onClick={onDeleteOverlayLayer}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#e0e4de] bg-white text-[#8b948e] hover:border-[#ecd5d5] hover:bg-[#fef2f2] hover:text-[#b91c1c]"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>

              {/* Background slot drop zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropSlotHint('background');
                }}
                onDragLeave={() => setDropSlotHint((s) => (s === 'background' ? null : s))}
                onDrop={(e) => handleSlotDrop(e, 'background')}
                className={`space-y-2 rounded-lg border p-2.5 transition-colors ${
                  dropSlotHint === 'background'
                    ? 'border-[#166534] bg-[#f4f8f5]'
                    : 'border-[#eceee9] bg-[#fcfcfb]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-[#2b322e]">2. Background</span>
                    {visibleBgCount > 1 && (
                      <span className="font-mono text-[10px] font-semibold text-[#166534]">
                        Split {visibleBgCount} ways L→R
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title="Add layer sharing Background"
                      aria-label="Add background layer"
                      onClick={() => onAddStackLayer('background')}
                      className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#d6dbd4] bg-white text-[#166534] hover:bg-[#f4f8f5]"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={settings.backgroundVisible ? 'Hide background' : 'Show background'}
                      aria-pressed={settings.backgroundVisible}
                      onClick={() => onChange({ backgroundVisible: !settings.backgroundVisible }, true)}
                      className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#e0e4de] bg-white text-[#4b544e] hover:bg-[#f2f4f0]"
                    >
                      {settings.backgroundVisible ? (
                        <Eye className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <EyeOff className="h-3 w-3 text-[#9ca39e]" aria-hidden="true" />
                      )}
                    </button>
                    {bgLayers.length > 0 && (
                      <button
                        type="button"
                        title="Delete all background layers"
                        aria-label="Delete background layers"
                        onClick={() => onClearSlot('background')}
                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#e0e4de] bg-white text-[#8b948e] hover:border-[#ecd5d5] hover:bg-[#fef2f2] hover:text-[#b91c1c]"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
                <div className="space-y-1.5">
                  {bgLayers.length === 0 ? (
                    <p className="py-2 text-center text-[10px] text-[#7c857f]">
                      No background layers — click + to add media
                    </p>
                  ) : (
                    (() => {
                      let visIdx = 0;
                      return bgLayers.map((layer) => {
                        const curVis = layer.visible ? visIdx++ : -1;
                        return renderLayerRow(layer, bgLayers, curVis, visibleBgCount);
                      });
                    })()
                  )}
                </div>
              </div>

              {/* Layer 3 slot drop zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropSlotHint('layer3');
                }}
                onDragLeave={() => setDropSlotHint((s) => (s === 'layer3' ? null : s))}
                onDrop={(e) => handleSlotDrop(e, 'layer3')}
                className={`space-y-2 rounded-lg border p-2.5 transition-colors ${
                  dropSlotHint === 'layer3'
                    ? 'border-[#166534] bg-[#f4f8f5]'
                    : 'border-[#eceee9] bg-[#fcfcfb]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-[#2b322e]">3. Fill / Surround</span>
                    {visibleL3Count > 1 && (
                      <span className="font-mono text-[10px] font-semibold text-[#166534]">
                        Split {visibleL3Count} ways L→R
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title="Add layer sharing Layer 3"
                      aria-label="Add Layer 3 layer"
                      onClick={() => onAddStackLayer('layer3')}
                      className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#d6dbd4] bg-white text-[#166534] hover:bg-[#f4f8f5]"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={settings.layer3Visible ? 'Disable Layer 3' : 'Enable Layer 3'}
                      aria-pressed={settings.layer3Visible}
                      onClick={() => onChange({ layer3Visible: !settings.layer3Visible }, true)}
                      className={`inline-flex h-6 w-6 items-center justify-center rounded border transition-colors ${
                        settings.layer3Visible
                          ? 'border-[#166534] bg-[#166534]/10 text-[#14532d]'
                          : 'border-[#e0e4de] bg-white text-[#4b544e] hover:bg-[#f2f4f0]'
                      }`}
                    >
                      {settings.layer3Visible ? (
                        <Eye className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <EyeOff className="h-3 w-3 text-[#9ca39e]" aria-hidden="true" />
                      )}
                    </button>
                    {l3Layers.length > 0 && (
                      <button
                        type="button"
                        title="Delete all Layer 3 fills"
                        aria-label="Delete Layer 3 layers"
                        onClick={() => onClearSlot('layer3')}
                        className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#e0e4de] bg-white text-[#8b948e] hover:border-[#ecd5d5] hover:bg-[#fef2f2] hover:text-[#b91c1c]"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1 rounded-md bg-[#eff1ed] p-0.5">
                  {LAYER3_TARGETS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onChange({ layer3Target: t.id, layer3Visible: true }, true)}
                      className={`h-7 rounded text-[10px] font-semibold transition-colors ${
                        settings.layer3Target === t.id
                          ? 'bg-white text-[#141816] shadow-2xs'
                          : 'text-[#646d67] hover:text-[#141816]'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="space-y-1.5">
                  {l3Layers.length === 0 ? (
                    <p className="py-2 text-center text-[10px] text-[#7c857f]">
                      Drop a layer here or click + to add media
                    </p>
                  ) : (
                    (() => {
                      let visIdx = 0;
                      return l3Layers.map((layer) => {
                        const curVis = layer.visible ? visIdx++ : -1;
                        return renderLayerRow(layer, l3Layers, curVis, visibleL3Count);
                      });
                    })()
                  )}
                </div>
              </div>

              {/* Manual cutout strokes layer row when present */}
              {manualStrokeCount > 0 && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-[#e3e7e1] bg-[#fafbf9] px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-semibold text-[#141816]">
                      Cutout &amp; brush strokes
                    </p>
                    <p className="font-mono text-[10px] text-[#6d7670] tabular-nums">
                      {manualStrokeCount} stroke{manualStrokeCount === 1 ? '' : 's'}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Delete cutout strokes"
                    title="Delete all cutout and brush strokes"
                    onClick={onClearStrokes}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-[#ecd5d5] bg-white px-2 text-[10px] font-semibold text-[#b91c1c] hover:bg-[#fef2f2]"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                </div>
              )}

              <p className="text-[10px] leading-relaxed text-[#7c857f]">
                Drag layers up/down to reorder or across slots to share space equally (top-to-bottom maps left-to-right). Supports PNG, JPG, WebP, SVG, GIF, MP4, WebM.
              </p>
            </div>

            {/* Selected Layer Resize & Tiling Controls */}
            {selectedLayer && (
              <div className="space-y-4 bg-[#f8faf8] px-6 py-5">
                <div className="flex items-center justify-between">
                  <p className="truncate text-[13px] font-semibold text-[#14532d]">
                    Resize &amp; tile: {selectedLayer.name}
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#e9ede8] p-1">
                  {FILL_FITS.map((fit) => (
                    <button
                      key={fit.id}
                      type="button"
                      onClick={() => onUpdateStackLayer(selectedLayer.id, { fit: fit.id }, true)}
                      className={`h-8 rounded-md text-xs font-semibold transition-colors ${
                        selectedLayer.fit === fit.id
                          ? 'bg-white text-[#141816] shadow-xs'
                          : 'text-[#646d67] hover:text-[#141816]'
                      }`}
                    >
                      {fit.label}
                    </button>
                  ))}
                </div>
                <SliderField
                  id="sel-layer-scale"
                  label={selectedLayer.fit === 'tile' ? 'Tile size' : 'Image zoom'}
                  description={
                    selectedLayer.fit === 'tile'
                      ? 'Expands the layer across the space by repeating smaller or larger tiles.'
                      : 'Resizes the layer image or video inside its slot.'
                  }
                  value={selectedLayer.scale}
                  min={0.15}
                  max={3}
                  step={0.05}
                  display={`${Math.round(selectedLayer.scale * 100)}%`}
                  onValue={(v) => onUpdateStackLayer(selectedLayer.id, { scale: v })}
                />
                <div className="grid grid-cols-2 gap-4">
                  <SliderField
                    id="sel-layer-ox"
                    label="Shift X"
                    description="Horizontal position offset."
                    value={selectedLayer.offsetX}
                    min={-1}
                    max={1}
                    step={0.05}
                    display={`${Math.round(selectedLayer.offsetX * 100)}%`}
                    onValue={(v) => onUpdateStackLayer(selectedLayer.id, { offsetX: v })}
                  />
                  <SliderField
                    id="sel-layer-oy"
                    label="Shift Y"
                    description="Vertical position offset."
                    value={selectedLayer.offsetY}
                    min={-1}
                    max={1}
                    step={0.05}
                    display={`${Math.round(selectedLayer.offsetY * 100)}%`}
                    onValue={(v) => onUpdateStackLayer(selectedLayer.id, { offsetY: v })}
                  />
                </div>
                <SliderField
                  id="sel-layer-opacity"
                  label="Opacity"
                  description="Transparency of this layer."
                  value={selectedLayer.opacity}
                  min={0.1}
                  max={1}
                  step={0.05}
                  display={`${Math.round(selectedLayer.opacity * 100)}%`}
                  onValue={(v) => onUpdateStackLayer(selectedLayer.id, { opacity: v })}
                />
              </div>
            )}

            {/* Canvas Dimensions & Resize Lock */}
            <div className="space-y-4 px-6 py-5">
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-medium text-[#2b322e]">Canvas dimensions</p>
                <button
                  type="button"
                  aria-pressed={settings.canvasAspectLocked}
                  title={settings.canvasAspectLocked ? 'Aspect ratio locked' : 'Aspect ratio unlocked'}
                  onClick={() => onChange({ canvasAspectLocked: !settings.canvasAspectLocked }, true)}
                  className={`inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[10px] font-semibold ${
                    settings.canvasAspectLocked
                      ? 'border-[#166534] bg-[#166534]/10 text-[#14532d]'
                      : 'border-[#dce0da] bg-white text-[#5b645f]'
                  }`}
                >
                  {settings.canvasAspectLocked ? <Link2 className="h-3 w-3" /> : <Unlink2 className="h-3 w-3" />}
                  <span>{settings.canvasAspectLocked ? 'Locked' : 'Free'}</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-[10px] font-medium text-[#6d7670]">Width (px)</span>
                  <input
                    type="number"
                    min={64}
                    max={2400}
                    value={settings.canvasWidth || originalCanvasDims.width}
                    onChange={(e) => handleResizeDim('w', Number(e.target.value))}
                    className="h-9 w-full rounded-lg border border-[#d6dbd4] bg-white px-2.5 font-mono text-xs text-[#141816] focus:border-[#166534] focus:outline-none"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-medium text-[#6d7670]">Height (px)</span>
                  <input
                    type="number"
                    min={64}
                    max={2400}
                    value={settings.canvasHeight || originalCanvasDims.height}
                    onChange={(e) => handleResizeDim('h', Number(e.target.value))}
                    className="h-9 w-full rounded-lg border border-[#d6dbd4] bg-white px-2.5 font-mono text-xs text-[#141816] focus:border-[#166534] focus:outline-none"
                  />
                </label>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'Original', w: originalCanvasDims.width, h: originalCanvasDims.height },
                  { label: '16:9', w: 960, h: 540 },
                  { label: '4:3', w: 800, h: 600 },
                  { label: '1:1', w: 720, h: 720 },
                  { label: '9:16', w: 540, h: 960 },
                ].map((r) => (
                  <button
                    key={r.label}
                    type="button"
                    onClick={() => onChange({ canvasWidth: r.w, canvasHeight: r.h }, true)}
                    className="rounded-md border border-[#dfe3dc] bg-[#f7f8f6] px-2.5 py-1 font-mono text-[10px] font-semibold text-[#2b322e] hover:border-[#166534] hover:bg-white"
                  >
                    {r.label}
                  </button>
                ))}
              </div>
              {view !== 'word' && (
                <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#f1f3ef] p-1">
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
              <p className="text-[10px] text-[#7c857f]">
                Presets keep these exact dimensions instead of shrinking to a small square.
              </p>
            </div>

            {/* Transform Overlay / Text */}
            <div className="space-y-5 px-6 py-5">
              <div className="flex items-center justify-between">
                <p className="text-[13px] font-medium text-[#2b322e]">Overlay &amp; text transform</p>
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
                  description="Resizes the cutout or text layer."
                  value={settings.transform.scale}
                  min={0.2}
                  max={2.4}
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
          </div>
        )}
      </div>

      <PresetCreatorDialog
        open={creatorOpen}
        initialCategory={creatorCategory}
        editingPreset={editingPreset}
        canvasWidth={settings.canvasWidth || originalCanvasDims.width}
        canvasHeight={settings.canvasHeight || originalCanvasDims.height}
        targetLabel={targetLabel}
        onClose={() => {
          setCreatorOpen(false);
          setEditingPreset(null);
        }}
        onSave={(record, applyNow) => {
          onSaveCustomPreset(record, applyNow ? presetTarget : undefined);
        }}
      />
    </aside>
  );
}
