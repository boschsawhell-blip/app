import { useEffect, useRef, useState } from 'react';
import { Plus, Shuffle, Trash2, X } from 'lucide-react';
import {
  DEFAULT_FRACTAL_PARAMS,
  DEFAULT_GRADIENT_PARAMS,
  DEFAULT_PATTERN_PARAMS,
  DEFAULT_SHAPE_PARAMS,
  renderCustomPresetToCanvas,
  renderCustomPresetToDataUrl,
  type CustomFractalParams,
  type CustomGradientParams,
  type CustomPatternParams,
  type CustomPresetCategory,
  type CustomPresetRecord,
  type CustomShapeParams,
} from '../lib/presetBuilder';

interface PresetCreatorDialogProps {
  open: boolean;
  initialCategory: CustomPresetCategory;
  editingPreset?: CustomPresetRecord | null;
  canvasWidth: number;
  canvasHeight: number;
  targetLabel: string;
  onClose: () => void;
  onSave: (record: CustomPresetRecord, applyNow: boolean) => void;
}

const CATEGORIES: Array<{ id: CustomPresetCategory; label: string }> = [
  { id: 'gradient', label: 'Gradient' },
  { id: 'pattern', label: 'Pattern' },
  { id: 'fractal', label: 'Fractal' },
  { id: 'shape', label: 'Shape' },
];

const GRADIENT_STYLES: Array<{ id: CustomGradientParams['style']; label: string }> = [
  { id: 'linear', label: 'Linear' },
  { id: 'radial', label: 'Radial' },
  { id: 'conic', label: 'Conic' },
];

const PATTERN_STYLES: Array<{ id: CustomPatternParams['style']; label: string }> = [
  { id: 'stripes', label: 'Stripes' },
  { id: 'checker', label: 'Checker' },
  { id: 'dots', label: 'Dots' },
  { id: 'grid', label: 'Grid' },
  { id: 'waves', label: 'Waves' },
  { id: 'chevron', label: 'Chevron' },
  { id: 'hex', label: 'Hex' },
  { id: 'cubes', label: 'Cubes' },
];

const FRACTAL_STYLES: Array<{ id: CustomFractalParams['style']; label: string }> = [
  { id: 'plasma', label: 'Plasma' },
  { id: 'marble', label: 'Marble' },
  { id: 'spiral', label: 'Spiral' },
  { id: 'interference', label: 'Ripple' },
  { id: 'voronoi', label: 'Voronoi' },
  { id: 'julia', label: 'Julia' },
  { id: 'mandelbrot', label: 'Mandel' },
];

const SHAPE_STYLES: Array<{ id: CustomShapeParams['style']; label: string }> = [
  { id: 'star', label: 'Star' },
  { id: 'circle', label: 'Circle' },
  { id: 'ring', label: 'Ring' },
  { id: 'square', label: 'Square' },
  { id: 'polygon', label: 'Polygon' },
  { id: 'burst', label: 'Burst' },
  { id: 'diamond', label: 'Diamond' },
  { id: 'arch', label: 'Arch' },
  { id: 'cross', label: 'Cross' },
];

function randomHex(): string {
  const palette = [
    '#0f172a', '#166534', '#10b981', '#0ea5e9', '#6366f1',
    '#8b5cf6', '#ec4899', '#f43f5e', '#f97316', '#facc15',
    '#fef3c7', '#e2e8f0', '#111827', '#22d3ee', '#be123c',
  ];
  return palette[Math.floor(Math.random() * palette.length)];
}

export function PresetCreatorDialog({
  open,
  initialCategory,
  editingPreset,
  canvasWidth,
  canvasHeight,
  targetLabel,
  onClose,
  onSave,
}: PresetCreatorDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previewRef = useRef<HTMLCanvasElement>(null);

  const [category, setCategory] = useState<CustomPresetCategory>(initialCategory);
  const [name, setName] = useState('');
  const [gradient, setGradient] = useState<CustomGradientParams>(DEFAULT_GRADIENT_PARAMS);
  const [pattern, setPattern] = useState<CustomPatternParams>(DEFAULT_PATTERN_PARAMS);
  const [fractal, setFractal] = useState<CustomFractalParams>(DEFAULT_FRACTAL_PARAMS);
  const [shape, setShape] = useState<CustomShapeParams>(DEFAULT_SHAPE_PARAMS);

  const safeW = Math.max(120, Math.round(canvasWidth || 738));
  const safeH = Math.max(120, Math.round(canvasHeight || 414));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open) {
      if (editingPreset) {
        setCategory(editingPreset.category);
        setName(editingPreset.name);
        if (editingPreset.gradient) setGradient({ ...editingPreset.gradient, stops: editingPreset.gradient.stops.map((s) => ({ ...s })) });
        if (editingPreset.pattern) setPattern({ ...editingPreset.pattern });
        if (editingPreset.fractal) setFractal({ ...editingPreset.fractal });
        if (editingPreset.shape) setShape({ ...editingPreset.shape });
      } else {
        setCategory(initialCategory);
        setName(`Custom ${initialCategory[0].toUpperCase()}${initialCategory.slice(1)}`);
      }
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, initialCategory, editingPreset]);

  // Render live preview at current canvas aspect ratio
  useEffect(() => {
    if (!open || !previewRef.current) return;
    const aspect = safeW / safeH;
    const previewW = aspect >= 1 ? 480 : Math.max(200, Math.round(480 * aspect));
    const previewH = aspect >= 1 ? Math.max(200, Math.round(480 / aspect)) : 480;
    renderCustomPresetToCanvas(
      previewRef.current,
      category,
      { gradient, pattern, fractal, shape },
      previewW,
      previewH
    );
  }, [open, category, gradient, pattern, fractal, shape, safeW, safeH]);

  const handleRandomize = () => {
    if (category === 'gradient') {
      const styles: CustomGradientParams['style'][] = ['linear', 'radial', 'conic'];
      setGradient({
        style: styles[Math.floor(Math.random() * styles.length)],
        angle: Math.floor(Math.random() * 72) * 5,
        stops: [
          { color: randomHex(), pos: 0 },
          { color: randomHex(), pos: 45 + Math.floor(Math.random() * 15) },
          { color: randomHex(), pos: 100 },
        ],
      });
    } else if (category === 'pattern') {
      const st = PATTERN_STYLES[Math.floor(Math.random() * PATTERN_STYLES.length)].id;
      setPattern({
        style: st,
        cellSize: 16 + Math.floor(Math.random() * 52),
        rotation: Math.floor(Math.random() * 12) * 15,
        thickness: Number((0.18 + Math.random() * 0.62).toFixed(2)),
        colorA: randomHex(),
        colorB: randomHex(),
      });
    } else if (category === 'fractal') {
      const st = FRACTAL_STYLES[Math.floor(Math.random() * FRACTAL_STYLES.length)].id;
      setFractal({
        style: st,
        frequency: Number((0.6 + Math.random() * 2.1).toFixed(1)),
        complexity: Number((0.25 + Math.random() * 0.7).toFixed(2)),
        seed: Math.floor(Math.random() * 40),
        colorA: randomHex(),
        colorB: randomHex(),
        colorC: randomHex(),
      });
    } else {
      const st = SHAPE_STYLES[Math.floor(Math.random() * SHAPE_STYLES.length)].id;
      setShape({
        style: st,
        sides: 3 + Math.floor(Math.random() * 8),
        scale: Number((0.55 + Math.random() * 0.42).toFixed(2)),
        rotation: Math.floor(Math.random() * 24) * 15,
        strokeOnly: Math.random() > 0.65,
        strokeWidth: 8 + Math.floor(Math.random() * 26),
        fgColor: '#111111',
        bgColor: '#ffffff',
      });
    }
  };

  const handleSave = (applyNow: boolean) => {
    const cleanName = name.trim() || `Custom ${category[0].toUpperCase()}${category.slice(1)}`;
    // Export at the user's exact canvas dimensions (capped sensibly for crispness & speed)
    const maxDim = 960;
    const scale = Math.max(safeW, safeH) > maxDim ? maxDim / Math.max(safeW, safeH) : 1;
    const exportW = Math.max(120, Math.round(safeW * scale));
    const exportH = Math.max(120, Math.round(safeH * scale));

    const url = renderCustomPresetToDataUrl(
      category,
      { gradient, pattern, fractal, shape },
      exportW,
      exportH
    );

    const record: CustomPresetRecord = {
      id: editingPreset?.id ?? `custom-${category}-${Date.now()}`,
      name: cleanName,
      category,
      url,
      isCustom: true,
      gradient: category === 'gradient' ? { ...gradient, stops: gradient.stops.map((s) => ({ ...s })) } : undefined,
      pattern: category === 'pattern' ? { ...pattern } : undefined,
      fractal: category === 'fractal' ? { ...fractal } : undefined,
      shape: category === 'shape' ? { ...shape } : undefined,
    };

    onSave(record, applyNow);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="preset-creator-title"
      className="m-auto w-[min(94vw,680px)] rounded-xl border border-[#dce0da] bg-white p-0 text-[#141816] shadow-2xl backdrop:bg-black/45"
    >
      <div className="flex items-center justify-between border-b border-[#eceee9] px-6 py-4">
        <div>
          <h2 id="preset-creator-title" className="font-display text-lg font-bold tracking-tight">
            {editingPreset ? 'Edit custom preset' : 'Create your own preset'}
          </h2>
          <p className="mt-0.5 text-[11px] text-[#646d67]">
            Rendered at {safeW}×{safeH} px to match your canvas dimensions
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleRandomize}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#d6dbd4] bg-white px-2.5 text-xs font-semibold text-[#2b322e] hover:bg-[#f2f4f0]"
          >
            <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Randomize</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preset creator"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#5b645f] hover:bg-[#eff1ed] hover:text-[#141816]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="grid max-h-[75vh] grid-cols-1 overflow-y-auto md:grid-cols-[1fr_290px]">
        {/* Left: Live Preview & Name */}
        <div className="flex flex-col gap-4 border-b border-[#eceee9] bg-[#f4f5f3] p-5 md:border-r md:border-b-0">
          <div className="flex rounded-lg bg-[#e8ebe6] p-1" role="tablist" aria-label="Preset type">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={category === c.id}
                onClick={() => {
                  setCategory(c.id);
                  if (!editingPreset && name.startsWith('Custom ')) {
                    setName(`Custom ${c.label}`);
                  }
                }}
                className={`h-8 flex-1 rounded-md text-xs font-semibold transition-colors ${
                  category === c.id
                    ? 'bg-white text-[#141816] shadow-xs'
                    : 'text-[#5b645f] hover:text-[#141816]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div className="flex flex-1 items-center justify-center rounded-xl border border-[#dce0da] bg-white p-3 shadow-xs">
            <canvas
              ref={previewRef}
              className="max-h-[260px] w-auto max-w-full rounded-lg border border-[#e5e8e2]"
            />
          </div>

          <label className="space-y-1.5">
            <span className="text-[11px] font-semibold text-[#4b544e]">Preset name</span>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`My ${category}`}
              className="h-9 w-full rounded-lg border border-[#d6dbd4] bg-white px-3 text-xs font-medium text-[#141816] focus:border-[#166534] focus:outline-none"
            />
          </label>
        </div>

        {/* Right: Category-specific controls */}
        <div className="space-y-5 p-5">
          {category === 'gradient' && (
            <>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#2b322e]">Style</p>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#f1f3ef] p-1">
                  {GRADIENT_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setGradient((g) => ({ ...g, style: st.id }))}
                      className={`h-8 rounded-md text-xs font-semibold ${
                        gradient.style === st.id ? 'bg-white text-[#141816] shadow-xs' : 'text-[#646d67]'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {gradient.style !== 'radial' && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-medium text-[#2b322e]">
                    <span>Angle</span>
                    <span className="font-mono text-[11px] text-[#646d67]">{gradient.angle}°</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={5}
                    value={gradient.angle}
                    onChange={(e) => setGradient((g) => ({ ...g, angle: Number(e.target.value) }))}
                    className="studio-slider"
                  />
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#2b322e]">Color stops</p>
                  {gradient.stops.length < 6 && (
                    <button
                      type="button"
                      onClick={() =>
                        setGradient((g) => ({
                          ...g,
                          stops: [...g.stops, { color: randomHex(), pos: 50 }],
                        }))
                      }
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold text-[#166534] hover:bg-[#166534]/10"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add stop</span>
                    </button>
                  )}
                </div>
                <div className="space-y-2">
                  {gradient.stops.map((stop, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="color"
                        aria-label={`Stop ${idx + 1} color`}
                        value={stop.color}
                        onChange={(e) =>
                          setGradient((g) => ({
                            ...g,
                            stops: g.stops.map((s, i) => (i === idx ? { ...s, color: e.target.value } : s)),
                          }))
                        }
                        className="h-7 w-7 shrink-0 cursor-pointer rounded border border-[#d6dbd4]"
                      />
                      <input
                        type="range"
                        aria-label={`Stop ${idx + 1} position`}
                        min={0}
                        max={100}
                        value={stop.pos}
                        onChange={(e) =>
                          setGradient((g) => ({
                            ...g,
                            stops: g.stops.map((s, i) => (i === idx ? { ...s, pos: Number(e.target.value) } : s)),
                          }))
                        }
                        className="studio-slider flex-1"
                      />
                      <span className="w-8 text-right font-mono text-[10px] text-[#646d67] tabular-nums">
                        {stop.pos}%
                      </span>
                      {gradient.stops.length > 2 && (
                        <button
                          type="button"
                          aria-label={`Remove stop ${idx + 1}`}
                          onClick={() =>
                            setGradient((g) => ({
                              ...g,
                              stops: g.stops.filter((_, i) => i !== idx),
                            }))
                          }
                          className="rounded p-1 text-[#8b948e] hover:bg-[#fef2f2] hover:text-[#b91c1c]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {category === 'pattern' && (
            <>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#2b322e]">Pattern type</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {PATTERN_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setPattern((p) => ({ ...p, style: st.id }))}
                      className={`h-8 rounded-lg border text-[11px] font-semibold ${
                        pattern.style === st.id
                          ? 'border-[#166534] bg-[#166534] text-white'
                          : 'border-[#e0e4de] bg-white text-[#2b322e] hover:bg-[#f2f4f0]'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center gap-2 text-xs font-medium text-[#2b322e]">
                  <input
                    type="color"
                    value={pattern.colorA}
                    onChange={(e) => setPattern((p) => ({ ...p, colorA: e.target.value }))}
                    className="h-7 w-7 cursor-pointer rounded border border-[#d6dbd4]"
                  />
                  <span>Base</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-[#2b322e]">
                  <input
                    type="color"
                    value={pattern.colorB}
                    onChange={(e) => setPattern((p) => ({ ...p, colorB: e.target.value }))}
                    className="h-7 w-7 cursor-pointer rounded border border-[#d6dbd4]"
                  />
                  <span>Accent</span>
                </label>
              </div>

              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-xs font-medium text-[#2b322e]">
                    <span>Tile size</span>
                    <span className="font-mono text-[11px] text-[#646d67]">{pattern.cellSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={96}
                    step={2}
                    value={pattern.cellSize}
                    onChange={(e) => setPattern((p) => ({ ...p, cellSize: Number(e.target.value) }))}
                    className="studio-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-medium text-[#2b322e]">
                    <span>Thickness</span>
                    <span className="font-mono text-[11px] text-[#646d67]">{Math.round(pattern.thickness * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.08}
                    max={0.9}
                    step={0.02}
                    value={pattern.thickness}
                    onChange={(e) => setPattern((p) => ({ ...p, thickness: Number(e.target.value) }))}
                    className="studio-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-medium text-[#2b322e]">
                    <span>Rotation</span>
                    <span className="font-mono text-[11px] text-[#646d67]">{pattern.rotation}°</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={180}
                    step={5}
                    value={pattern.rotation}
                    onChange={(e) => setPattern((p) => ({ ...p, rotation: Number(e.target.value) }))}
                    className="studio-slider"
                  />
                </div>
              </div>
            </>
          )}

          {category === 'fractal' && (
            <>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#2b322e]">Fractal algorithm</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {FRACTAL_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setFractal((f) => ({ ...f, style: st.id }))}
                      className={`h-8 rounded-lg border text-[11px] font-semibold ${
                        fractal.style === st.id
                          ? 'border-[#166534] bg-[#166534] text-white'
                          : 'border-[#e0e4de] bg-white text-[#2b322e] hover:bg-[#f2f4f0]'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { key: 'colorA', label: 'Low' },
                    { key: 'colorB', label: 'Mid' },
                    { key: 'colorC', label: 'High' },
                  ] as const
                ).map(({ key, label }) => (
                  <label key={key} className="flex items-center gap-1.5 text-[11px] font-medium text-[#2b322e]">
                    <input
                      type="color"
                      value={fractal[key]}
                      onChange={(e) => setFractal((f) => ({ ...f, [key]: e.target.value }))}
                      className="h-7 w-7 cursor-pointer rounded border border-[#d6dbd4]"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>

              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-xs font-medium text-[#2b322e]">
                    <span>Frequency / Zoom</span>
                    <span className="font-mono text-[11px] text-[#646d67]">{fractal.frequency.toFixed(1)}×</span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={3.2}
                    step={0.1}
                    value={fractal.frequency}
                    onChange={(e) => setFractal((f) => ({ ...f, frequency: Number(e.target.value) }))}
                    className="studio-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-medium text-[#2b322e]">
                    <span>Complexity</span>
                    <span className="font-mono text-[11px] text-[#646d67]">{Math.round(fractal.complexity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={fractal.complexity}
                    onChange={(e) => setFractal((f) => ({ ...f, complexity: Number(e.target.value) }))}
                    className="studio-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-medium text-[#2b322e]">
                    <span>Seed</span>
                    <span className="font-mono text-[11px] text-[#646d67]">#{fractal.seed}</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    step={1}
                    value={fractal.seed}
                    onChange={(e) => setFractal((f) => ({ ...f, seed: Number(e.target.value) }))}
                    className="studio-slider"
                  />
                </div>
              </div>
            </>
          )}

          {category === 'shape' && (
            <>
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#2b322e]">Shape</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {SHAPE_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setShape((s) => ({ ...s, style: st.id }))}
                      className={`h-8 rounded-lg border text-[11px] font-semibold ${
                        shape.style === st.id
                          ? 'border-[#166534] bg-[#166534] text-white'
                          : 'border-[#e0e4de] bg-white text-[#2b322e] hover:bg-[#f2f4f0]'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center gap-2 text-xs font-medium text-[#2b322e]">
                  <input
                    type="color"
                    value={shape.fgColor}
                    onChange={(e) => setShape((s) => ({ ...s, fgColor: e.target.value }))}
                    className="h-7 w-7 cursor-pointer rounded border border-[#d6dbd4]"
                  />
                  <span>Shape</span>
                </label>
                <label className="flex items-center gap-2 text-xs font-medium text-[#2b322e]">
                  <input
                    type="color"
                    value={shape.bgColor}
                    onChange={(e) => setShape((s) => ({ ...s, bgColor: e.target.value }))}
                    className="h-7 w-7 cursor-pointer rounded border border-[#d6dbd4]"
                  />
                  <span>Backdrop</span>
                </label>
              </div>

              <div className="space-y-3">
                {(shape.style === 'star' || shape.style === 'polygon' || shape.style === 'burst') && (
                  <div>
                    <div className="flex justify-between text-xs font-medium text-[#2b322e]">
                      <span>Points / Sides</span>
                      <span className="font-mono text-[11px] text-[#646d67]">{shape.sides}</span>
                    </div>
                    <input
                      type="range"
                      min={3}
                      max={14}
                      step={1}
                      value={shape.sides}
                      onChange={(e) => setShape((s) => ({ ...s, sides: Number(e.target.value) }))}
                      className="studio-slider"
                    />
                  </div>
                )}
                <div>
                  <div className="flex justify-between text-xs font-medium text-[#2b322e]">
                    <span>Scale</span>
                    <span className="font-mono text-[11px] text-[#646d67]">{Math.round(shape.scale * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1.15}
                    step={0.02}
                    value={shape.scale}
                    onChange={(e) => setShape((s) => ({ ...s, scale: Number(e.target.value) }))}
                    className="studio-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs font-medium text-[#2b322e]">
                    <span>Rotation</span>
                    <span className="font-mono text-[11px] text-[#646d67]">{shape.rotation}°</span>
                  </div>
                  <input
                    type="range"
                    min={-180}
                    max={180}
                    step={5}
                    value={shape.rotation}
                    onChange={(e) => setShape((s) => ({ ...s, rotation: Number(e.target.value) }))}
                    className="studio-slider"
                  />
                </div>
                <label className="flex cursor-pointer items-center justify-between text-xs font-medium text-[#2b322e]">
                  <span>Outline only</span>
                  <input
                    type="checkbox"
                    checked={shape.strokeOnly || shape.style === 'ring'}
                    disabled={shape.style === 'ring'}
                    onChange={(e) => setShape((s) => ({ ...s, strokeOnly: e.target.checked }))}
                    className="h-4 w-4 rounded border-[#b8c0b6] accent-[#166534]"
                  />
                </label>
                {(shape.strokeOnly || shape.style === 'ring') && (
                  <div>
                    <div className="flex justify-between text-xs font-medium text-[#2b322e]">
                      <span>Stroke width</span>
                      <span className="font-mono text-[11px] text-[#646d67]">{shape.strokeWidth}px</span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={48}
                      step={2}
                      value={shape.strokeWidth}
                      onChange={(e) => setShape((s) => ({ ...s, strokeWidth: Number(e.target.value) }))}
                      className="studio-slider"
                    />
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center justify-end gap-2.5 border-t border-[#eceee9] bg-[#fafbf9] px-6 py-3.5">
        <button
          type="button"
          onClick={onClose}
          className="h-9 rounded-lg border border-[#d6dbd4] bg-white px-3.5 text-xs font-semibold text-[#4b544e] hover:bg-[#f2f4f0]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={() => handleSave(false)}
          className="h-9 rounded-lg border border-[#166534]/40 bg-white px-3.5 text-xs font-semibold text-[#14532d] hover:bg-[#166534]/5"
        >
          Save to Presets
        </button>
        <button
          type="button"
          onClick={() => handleSave(true)}
          className="h-9 rounded-lg bg-[#166534] px-4 text-xs font-semibold text-white hover:bg-[#14532d]"
        >
          Save &amp; apply to {targetLabel}
        </button>
      </div>
    </dialog>
  );
}
