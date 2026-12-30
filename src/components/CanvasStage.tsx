import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Check,
  Columns2,
  MessageSquarePlus,
  Move,
  Pause,
  Play,
  Redo2,
  Scissors,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  drawSmoothStroke,
  renderAnimatedStageCanvas,
  renderStageCanvas,
  type ComputedSnipLayer,
} from '../lib/canvasRenderer';
import {
  evaluateMotionFrame,
  resolveLoopTime,
  type AnimationConfig,
} from '../lib/animationEngine';
import { clamp, simplifyPath } from '../lib/snipEngine';
import type {
  BackdropMode,
  CanvasComment,
  ManualStroke,
  OverlayTransform,
  Point,
  SnipSettings,
  WorkspaceView,
} from '../lib/types';

interface CanvasStageProps {
  view: WorkspaceView;
  layer: ComputedSnipLayer | null;
  settings: SnipSettings;
  manualStrokes: ManualStroke[];
  animation: AnimationConfig;
  playheadTime: number;
  externalCanvasRef?: MutableRefObject<HTMLCanvasElement | null>;
  onScrubTime: (t: number) => void;
  onTogglePlay: () => void;
  comments: CanvasComment[];
  commentMode: boolean;
  onToggleCommentMode: (next: boolean) => void;
  onAddComment: (x: number, y: number, text: string) => void;
  onUpdateComment: (id: string, patch: Partial<CanvasComment>) => void;
  onDeleteComment: (id: string) => void;
  isLoading: boolean;
  errorMessage: string | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onChange: (patch: Partial<SnipSettings>, forceNewStep?: boolean) => void;
  onPatchTransform: (patch: Partial<OverlayTransform>, forceNewStep?: boolean) => void;
  onAddManualStroke: (points: Point[]) => void;
  onDropImage: (url: string, name: string) => void;
  onDropMedia?: (url: string, name: string, kind: 'gif' | 'video') => void;
  hasAnimatedMedia?: boolean;
  onUpdateLiveMedia?: (layer: ComputedSnipLayer, nowMs: number) => void;
}

const STATIC_BACKDROP_OPTIONS: Array<{ id: BackdropMode; label: string; swatchClass: string }> = [
  { id: 'checker', label: 'Transparent', swatchClass: 'checkerboard-bg' },
  { id: 'white', label: 'White', swatchClass: 'bg-white' },
  { id: 'charcoal', label: 'Dark', swatchClass: 'bg-[#151917]' },
];

type DragMode = 'none' | 'move' | 'scale' | 'rotate' | 'split' | 'draw';

export function CanvasStage({
  view,
  layer,
  settings,
  manualStrokes,
  animation,
  playheadTime,
  externalCanvasRef,
  onScrubTime,
  onTogglePlay,
  comments,
  commentMode,
  onToggleCommentMode,
  onAddComment,
  onUpdateComment,
  onDeleteComment,
  isLoading,
  errorMessage,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onChange,
  onPatchTransform,
  onAddManualStroke,
  onDropImage,
  onDropMedia,
  hasAnimatedMedia = false,
  onUpdateLiveMedia,
}: CanvasStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dragModeRef = useRef<DragMode>('none');
  const activePointsRef = useRef<Point[]>([]);
  const animStartRef = useRef<number>(0);
  const playheadRef = useRef<number>(playheadTime);
  const dragStartRef = useRef<{
    pt: Point;
    transform: OverlayTransform;
    startDist: number;
    startAngle: number;
  } | null>(null);

  const [isDragOver, setIsDragOver] = useState(false);
  const [draftPin, setDraftPin] = useState<{ x: number; y: number } | null>(null);
  const [draftText, setDraftText] = useState('');
  const [activeCommentId, setActiveCommentId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [showCommentsList, setShowCommentsList] = useState(false);
  const draftInputRef = useRef<HTMLTextAreaElement>(null);

  playheadRef.current = playheadTime;

  const assignCanvasRef = (node: HTMLCanvasElement | null) => {
    canvasRef.current = node;
    if (externalCanvasRef) externalCanvasRef.current = node;
  };

  useEffect(() => {
    if (draftPin) {
      setTimeout(() => draftInputRef.current?.focus(), 10);
    }
  }, [draftPin]);

  // Close draft popover when exiting comment mode via Escape
  useEffect(() => {
    if (!commentMode) {
      setDraftPin(null);
      setDraftText('');
    }
  }, [commentMode]);

  // Standard static rendering + live animated GIF/MP4 playback loop for Studio, Word, and Manual
  useEffect(() => {
    if (view === 'animate') return;
    const canvas = canvasRef.current;
    if (!canvas || !layer) return;

    renderStageCanvas(canvas, layer, view, settings, {
      activeStrokePoints: activePointsRef.current,
      manualStrokes,
    });

    if (!hasAnimatedMedia || !onUpdateLiveMedia) return;
    let rafId = 0;
    let lastFrame = 0;
    const tick = (now: number) => {
      if (now - lastFrame >= 33) {
        lastFrame = now;
        onUpdateLiveMedia(layer, now);
        renderStageCanvas(canvas, layer, view, settings, {
          activeStrokePoints: activePointsRef.current,
          manualStrokes,
        });
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [layer, view, settings, manualStrokes, hasAnimatedMedia, onUpdateLiveMedia]);

  // Smooth 60fps real-time rendering loop for Animate view
  useEffect(() => {
    if (view !== 'animate') return;
    const canvas = canvasRef.current;
    if (!canvas || !layer) return;

    if (!animation.playing && !hasAnimatedMedia) {
      const frame = evaluateMotionFrame(animation, playheadRef.current);
      renderAnimatedStageCanvas(canvas, layer, settings, frame, {
        motionTrail: animation.fxMotionTrail,
      });
      return;
    }

    let rafId = 0;
    let lastUiSync = 0;
    const initialOffsetSec = playheadRef.current * Math.max(0.25, animation.duration);
    animStartRef.current = performance.now() - initialOffsetSec * 1000;

    const tick = (now: number) => {
      if (hasAnimatedMedia && onUpdateLiveMedia) {
        onUpdateLiveMedia(layer, now);
      }

      let t = playheadRef.current;
      if (animation.playing) {
        const elapsedSec = (now - animStartRef.current) / 1000;
        t = resolveLoopTime(elapsedSec, animation.duration, animation.loopMode);
        playheadRef.current = t;
      }

      const frame = evaluateMotionFrame(animation, t);
      renderAnimatedStageCanvas(canvas, layer, settings, frame, {
        motionTrail: animation.fxMotionTrail,
      });

      if (animation.playing && now - lastUiSync > 70) {
        onScrubTime(t);
        lastUiSync = now;
      }

      if (animation.playing && animation.loopMode === 'once' && t >= 0.999) {
        onScrubTime(1);
        onTogglePlay();
        if (!hasAnimatedMedia) return;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [view, layer, settings, animation, onScrubTime, onTogglePlay, hasAnimatedMedia, onUpdateLiveMedia]);

  const toCanvasPoint = (e: ReactPointerEvent<HTMLCanvasElement>): Point | null => {
    const canvas = canvasRef.current;
    if (!canvas || !layer) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((e.clientX - rect.left) / rect.width) * layer.width,
      y: ((e.clientY - rect.top) / rect.height) * layer.height,
    };
  };

  const toLocalOverlayPoint = (
    pt: Point,
    bounds: { cx: number; cy: number },
    rotDeg: number
  ): Point => {
    const rad = (-rotDeg * Math.PI) / 180;
    const dx = pt.x - bounds.cx;
    const dy = pt.y - bounds.cy;
    return {
      x: dx * Math.cos(rad) - dy * Math.sin(rad),
      y: dx * Math.sin(rad) + dy * Math.cos(rad),
    };
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!layer) return;
    const pt = toCanvasPoint(e);
    if (!pt) return;

    // Keyboard-triggered comment pin drop (works on ANY view!)
    if (commentMode) {
      e.stopPropagation();
      const nx = clamp(pt.x / layer.width, 0.04, 0.96);
      const ny = clamp(pt.y / layer.height, 0.05, 0.95);
      setActiveCommentId(null);
      setDraftPin({ x: nx, y: ny });
      setDraftText('');
      return;
    }

    if (view === 'animate') return;

    if (view === 'manual') {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragModeRef.current = 'draw';
      activePointsRef.current = [pt];
      if (settings.manualMode === 'draw' && canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d');
        if (ctx) {
          drawSmoothStroke(
            ctx,
            [pt],
            settings.manualBrushColor,
            settings.manualBrushSize,
            settings.manualBrushOpacity,
            settings.manualDrawTool === 'eraser'
          );
        }
      }
      return;
    }

    if (settings.splitCompare) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragModeRef.current = 'split';
      onChange({ splitRatio: clamp(pt.x / layer.width, 0.02, 0.98) });
      return;
    }

    if (settings.showTransformBox && settings.overlayVisible) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const { overlayBounds } = layer;
      const local = toLocalOverlayPoint(pt, overlayBounds, settings.transform.rotation);
      const hw = overlayBounds.w * 0.5;
      const hh = overlayBounds.h * 0.5;

      const distRot = Math.hypot(local.x, local.y - (-hh - 26));
      if (distRot <= 18) {
        dragModeRef.current = 'rotate';
        dragStartRef.current = {
          pt,
          transform: { ...settings.transform },
          startDist: 1,
          startAngle: Math.atan2(pt.y - overlayBounds.cy, pt.x - overlayBounds.cx),
        };
        return;
      }

      const corners: Array<[number, number]> = [
        [-hw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
      ];
      for (const [cx, cy] of corners) {
        if (Math.hypot(local.x - cx, local.y - cy) <= 18) {
          dragModeRef.current = 'scale';
          dragStartRef.current = {
            pt,
            transform: { ...settings.transform },
            startDist: Math.max(12, Math.hypot(pt.x - overlayBounds.cx, pt.y - overlayBounds.cy)),
            startAngle: 0,
          };
          return;
        }
      }

      dragModeRef.current = 'move';
      dragStartRef.current = {
        pt,
        transform: { ...settings.transform },
        startDist: 1,
        startAngle: 0,
      };
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const mode = dragModeRef.current;
    if (mode === 'none' || !layer) return;
    const pt = toCanvasPoint(e);
    if (!pt) return;

    if (mode === 'draw') {
      const pts = activePointsRef.current;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2.2) {
        pts.push(pt);
        if (canvasRef.current) {
          renderStageCanvas(canvasRef.current, layer, view, settings, {
            activeStrokePoints: pts,
            manualStrokes,
          });
        }
      }
      return;
    }

    if (mode === 'split') {
      onChange({ splitRatio: clamp(pt.x / layer.width, 0.02, 0.98) });
      return;
    }

    const start = dragStartRef.current;
    if (!start) return;

    if (mode === 'move') {
      let nextX = clamp(start.transform.x + (pt.x - start.pt.x) / layer.width, 0.05, 0.95);
      let nextY = clamp(start.transform.y + (pt.y - start.pt.y) / layer.height, 0.05, 0.95);
      if (Math.abs(nextX - 0.5) < 0.015) nextX = 0.5;
      if (Math.abs(nextY - 0.5) < 0.015) nextY = 0.5;
      onPatchTransform({ x: nextX, y: nextY });
    } else if (mode === 'scale') {
      const dist = Math.hypot(pt.x - layer.overlayBounds.cx, pt.y - layer.overlayBounds.cy);
      const ratio = dist / start.startDist;
      onPatchTransform({ scale: clamp(start.transform.scale * ratio, 0.15, 2.2) });
    } else if (mode === 'rotate') {
      const angle = Math.atan2(pt.y - layer.overlayBounds.cy, pt.x - layer.overlayBounds.cx);
      const deltaDeg = ((angle - start.startAngle) * 180) / Math.PI;
      let nextDeg = start.transform.rotation + deltaDeg;
      while (nextDeg > 180) nextDeg -= 360;
      while (nextDeg < -180) nextDeg += 360;
      if (Math.abs(nextDeg) < 2) nextDeg = 0;
      onPatchTransform({ rotation: Math.round(nextDeg) });
    }
  };

  const handlePointerUp = () => {
    const mode = dragModeRef.current;
    dragModeRef.current = 'none';
    dragStartRef.current = null;

    if (mode === 'draw') {
      const raw = activePointsRef.current;
      activePointsRef.current = [];
      if (settings.manualMode === 'draw' && raw.length >= 1) {
        const cleaned = raw.length > 3 ? simplifyPath(raw, 0.9) : raw;
        onAddManualStroke(cleaned);
      } else if (settings.manualMode === 'cutout' && raw.length >= 4) {
        const cleaned = simplifyPath(raw, 1.5);
        if (cleaned.length >= 3) onAddManualStroke(cleaned);
      }
    }
  };

  const handleSubmitDraft = () => {
    const trimmed = draftText.trim();
    if (draftPin && trimmed) {
      onAddComment(draftPin.x, draftPin.y, trimmed);
    }
    setDraftPin(null);
    setDraftText('');
    onToggleCommentMode(false);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => setIsDragOver(false);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const cleanName = file.name.replace(/\.[^/.]+$/, '');
    if (file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name)) {
      if (onDropMedia) {
        onDropMedia(URL.createObjectURL(file), cleanName, 'video');
      }
      return;
    }
    if (!file.type.startsWith('image/')) return;
    const isGif = file.type === 'image/gif' || /\.gif$/i.test(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        if (isGif && onDropMedia) {
          onDropMedia(reader.result, cleanName, 'gif');
        } else {
          onDropImage(reader.result, cleanName);
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const stats = layer?.stats;
  const openCommentsCount = comments.filter((c) => !c.resolved).length;

  const cursorClass = commentMode
    ? 'cursor-crosshair'
    : view === 'manual'
      ? 'cursor-crosshair'
      : settings.splitCompare
        ? 'cursor-ew-resize'
        : settings.showTransformBox && view !== 'animate'
          ? 'cursor-move'
          : 'cursor-default';

  const statusNote = commentMode
    ? 'Comment mode active — click anywhere on the canvas to pin an edit prompt (Esc to cancel).'
    : view === 'animate'
      ? 'Mix motion presets, effects, and keyframes — export WebM when ready.'
      : view === 'manual'
        ? settings.manualMode === 'draw'
          ? 'Freehand canvas — draw your design directly with no overlay.'
          : 'Drag closed loops to cut out areas filled with your background or Layer 3.'
        : settings.showTransformBox
          ? 'Drag to reposition, pull corner squares to scale, or drag the top circle to rotate.'
          : settings.layer3Visible
            ? settings.layer3Target === 'inside'
              ? 'Layer 3 fills inside the cutout while your main background sits behind it.'
              : 'Layer 3 replaces the surrounding area around your cutout.'
            : null;

  return (
    <main className="order-1 flex min-w-0 flex-1 flex-col bg-[#f4f5f3] lg:order-2 lg:h-full lg:min-h-0 lg:overflow-hidden">
      {/* Sleek single-row stage toolbar */}
      <div className="flex items-center justify-between gap-4 overflow-x-auto border-b border-[#eaede8] bg-white px-6 py-2.5">
        <div className="flex shrink-0 items-center gap-1.5">
          <div className="flex items-center gap-1" role="group" aria-label="Edit history">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title="Undo last change (Ctrl+Z)"
              aria-label="Undo last change"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#d6dbd4] bg-white px-2.5 text-xs font-semibold text-[#2c332f] transition-colors hover:bg-[#f2f4f0] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Undo</span>
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title="Redo change (Ctrl+Y)"
              aria-label="Redo change"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#d6dbd4] bg-white px-2.5 text-xs font-semibold text-[#2c332f] transition-colors hover:bg-[#f2f4f0] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Redo</span>
            </button>
          </div>

          {view !== 'manual' && view !== 'animate' && (
            <>
              <button
                type="button"
                aria-pressed={settings.showTransformBox}
                onClick={() =>
                  onChange(
                    {
                      showTransformBox: !settings.showTransformBox,
                      splitCompare: false,
                    },
                    true
                  )
                }
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  settings.showTransformBox
                    ? 'border-[#166534] bg-[#166534] text-white'
                    : 'border-[#d6dbd4] bg-white text-[#2c332f] hover:bg-[#f2f4f0]'
                }`}
              >
                <Move className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Transform</span>
              </button>

              <button
                type="button"
                aria-pressed={settings.splitCompare}
                onClick={() =>
                  onChange(
                    {
                      splitCompare: !settings.splitCompare,
                      showTransformBox: false,
                    },
                    true
                  )
                }
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  settings.splitCompare
                    ? 'border-[#166534] bg-[#166534]/10 text-[#14532d]'
                    : 'border-[#d6dbd4] bg-white text-[#2c332f] hover:bg-[#f2f4f0]'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Split</span>
              </button>

              <button
                type="button"
                aria-pressed={settings.showOutline}
                onClick={() => onChange({ showOutline: !settings.showOutline }, true)}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  settings.showOutline
                    ? 'border-[#dc2626] bg-[#fef2f2] text-[#991b1b]'
                    : 'border-[#d6dbd4] bg-white text-[#2c332f] hover:bg-[#f2f4f0]'
                }`}
              >
                <Scissors className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Outline</span>
              </button>
            </>
          )}

          {/* Keyboard-triggered Comment pin toggle */}
          <button
            type="button"
            aria-pressed={commentMode}
            title="Drop a comment prompt on the canvas (press C)"
            onClick={() => onToggleCommentMode(!commentMode)}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-xs font-semibold transition-colors ${
              commentMode
                ? 'border-[#166534] bg-[#166534] text-white'
                : 'border-[#d6dbd4] bg-white text-[#2c332f] hover:bg-[#f2f4f0]'
            }`}
          >
            <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Comment</span>
            <kbd
              className={`ml-0.5 rounded px-1 py-0.5 font-mono text-[9px] font-bold ${
                commentMode ? 'bg-white/20 text-white' : 'bg-[#eff1ed] text-[#647068]'
              }`}
            >
              C
            </kbd>
          </button>

          {comments.length > 0 && (
            <button
              type="button"
              onClick={() => setShowCommentsList((s) => !s)}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#d6dbd4] bg-[#fafbf9] px-2.5 text-xs font-semibold text-[#141816] hover:bg-[#eef1ec]"
            >
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[#166534] px-1 font-mono text-[10px] text-white tabular-nums">
                {openCommentsCount}
              </span>
              <span className="hidden sm:inline">Notes</span>
            </button>
          )}
        </div>

        {view !== 'manual' && !settings.layer3Visible && (
          <div className="flex shrink-0 items-center gap-1.5 pl-2" role="group" aria-label="Backdrop tone">
            <span className="mr-1 hidden text-[11px] font-medium text-[#6c756f] xl:inline">
              {settings.finish === 'burn' ? 'Burn tone' : 'Backdrop'}
            </span>
            {layer?.palette &&
              (
                [
                  { id: 'sampled-dark' as const, label: `Image shadow (${layer.palette.darkHex})`, hex: layer.palette.darkHex },
                  { id: 'sampled-accent' as const, label: `Image accent (${layer.palette.accentHex})`, hex: layer.palette.accentHex },
                  { id: 'sampled-light' as const, label: `Image highlight (${layer.palette.lightHex})`, hex: layer.palette.lightHex },
                ]
              ).map((opt) => {
                const active = settings.backdrop === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.label}
                    aria-label={opt.label}
                    aria-pressed={active}
                    onClick={() => onChange({ backdrop: opt.id }, true)}
                    style={{ backgroundColor: opt.hex }}
                    className={`h-7 w-7 rounded-md border transition-transform active:scale-95 ${
                      active
                        ? 'border-[#166534] ring-2 ring-[#166534]/30'
                        : 'border-black/20 hover:border-black/45'
                    }`}
                  />
                );
              })}
            {settings.finish !== 'burn' &&
              STATIC_BACKDROP_OPTIONS.map((opt) => {
                const active = settings.backdrop === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    title={opt.label}
                    aria-label={`${opt.label} backdrop`}
                    aria-pressed={active}
                    onClick={() => onChange({ backdrop: opt.id }, true)}
                    className={`h-7 w-7 rounded-md border transition-transform active:scale-95 ${opt.swatchClass} ${
                      active
                        ? 'border-[#166534] ring-2 ring-[#166534]/30'
                        : 'border-[#c8cec6] hover:border-[#768079]'
                    }`}
                  />
                );
              })}
          </div>
        )}
      </div>

      {/* Open studio mat viewport */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`studio-mat relative flex flex-1 flex-col items-center justify-center p-8 transition-colors sm:p-12 lg:min-h-0 lg:overflow-auto lg:p-12 ${
          isDragOver ? 'ring-4 ring-inset ring-[#166534]/40' : ''
        }`}
      >
        {/* Floating comments list drawer */}
        {showCommentsList && comments.length > 0 && (
          <div className="absolute top-4 right-4 z-30 flex max-h-[340px] w-72 flex-col overflow-hidden rounded-xl border border-[#d6dbd4] bg-white shadow-[0_18px_40px_-14px_rgba(20,24,22,0.25)]">
            <div className="flex items-center justify-between border-b border-[#eaede8] px-3.5 py-2.5">
              <p className="text-xs font-bold text-[#141816]">
                Comments ({openCommentsCount} open)
              </p>
              <button
                type="button"
                aria-label="Close comments list"
                onClick={() => setShowCommentsList(false)}
                className="rounded p-1 text-[#6d7670] hover:bg-[#f2f4f0]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="divide-y divide-[#eef1ec] overflow-y-auto">
              {comments.map((c, idx) => (
                <div
                  key={c.id}
                  onClick={() => {
                    setActiveCommentId(c.id);
                    setEditingText(c.text);
                  }}
                  className={`cursor-pointer px-3.5 py-2.5 transition-colors hover:bg-[#f7f9f6] ${
                    c.resolved ? 'opacity-55' : ''
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#166534] font-mono text-[9px] font-bold text-white">
                      {idx + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={`text-xs leading-snug text-[#141816] ${c.resolved ? 'line-through' : ''}`}>
                        {c.text}
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-[#7c857f]">
                        {Math.round(c.x * 100)}%, {Math.round(c.y * 100)}%
                        {c.resolved ? ' · Resolved' : ''}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {isDragOver && (
          <div className="pointer-events-none absolute inset-6 z-20 flex items-center justify-center rounded-2xl border-2 border-dashed border-[#166534] bg-[#166534]/8 text-sm font-semibold text-[#14532d]">
            Drop image to replace overlay layer
          </div>
        )}

        {errorMessage ? (
          <div className="max-w-md rounded-2xl border border-[#f2c6c6] bg-white p-8 text-center shadow-xs">
            <p className="text-sm font-semibold text-[#991b1b]">Unable to load image</p>
            <p className="mt-1.5 text-xs text-[#5b645f]">{errorMessage}</p>
          </div>
        ) : isLoading && !layer ? (
          <div className="flex h-[420px] w-[520px] max-w-full items-center justify-center rounded-2xl border border-[#e3e7e1] bg-white text-sm text-[#6c756f] shadow-xs">
            Preparing canvas…
          </div>
        ) : (
          <div className="flex w-full max-w-[960px] flex-col items-center gap-4">
            <div
              className={`relative overflow-visible rounded-xl border bg-transparent shadow-[0_20px_50px_-24px_rgba(20,24,22,0.22)] ${
                commentMode ? 'border-[#166534] ring-2 ring-[#166534]/25' : 'border-[#dfe3dc]'
              }`}
            >
              <canvas
                ref={assignCanvasRef}
                data-testid="snip-canvas"
                aria-label="Design studio canvas"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`block max-h-[56vh] w-auto max-w-full touch-none select-none rounded-xl lg:max-h-[calc(100vh-16rem)] ${cursorClass}`}
              />

              {/* Existing Spatial Comment Pins */}
              {comments.map((c, idx) => {
                const isActive = activeCommentId === c.id;
                return (
                  <div
                    key={c.id}
                    style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}
                    className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
                  >
                    <button
                      type="button"
                      aria-label={`Comment ${idx + 1}: ${c.text}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setDraftPin(null);
                        if (isActive) {
                          setActiveCommentId(null);
                        } else {
                          setActiveCommentId(c.id);
                          setEditingText(c.text);
                        }
                      }}
                      className={`flex h-6 w-6 items-center justify-center rounded-full border-2 border-white font-mono text-[10px] font-bold shadow-md transition-transform hover:scale-110 ${
                        c.resolved
                          ? 'bg-[#6b746e] text-white opacity-75'
                          : 'bg-[#166534] text-white'
                      }`}
                    >
                      {idx + 1}
                    </button>

                    {isActive && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute left-7 top-0 z-30 w-64 space-y-2.5 rounded-xl border border-[#d6dbd4] bg-white p-3 shadow-[0_18px_40px_-14px_rgba(20,24,22,0.28)]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] font-bold text-[#166534]">
                            Comment #{idx + 1}
                          </span>
                          <button
                            type="button"
                            aria-label="Close comment"
                            onClick={() => setActiveCommentId(null)}
                            className="rounded p-0.5 text-[#7c857f] hover:bg-[#f2f4f0]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          aria-label="Edit comment prompt"
                          className="w-full resize-none rounded-lg border border-[#d9ded7] px-2.5 py-1.5 text-xs text-[#141816] focus:border-[#166534] focus:outline-none"
                        />
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                onUpdateComment(c.id, { resolved: !c.resolved });
                                setActiveCommentId(null);
                              }}
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-[#d6dbd4] px-2 text-[10px] font-semibold text-[#2c332f] hover:bg-[#f2f4f0]"
                            >
                              <Check className="h-3 w-3 text-[#166534]" />
                              <span>{c.resolved ? 'Reopen' : 'Resolve'}</span>
                            </button>
                            <button
                              type="button"
                              aria-label="Delete comment"
                              onClick={() => {
                                onDeleteComment(c.id);
                                setActiveCommentId(null);
                              }}
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#f2c6c6] text-[#b91c1c] hover:bg-[#fef2f2]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const next = editingText.trim();
                              if (next) onUpdateComment(c.id, { text: next });
                              setActiveCommentId(null);
                            }}
                            className="h-7 rounded-md bg-[#166534] px-2.5 text-[10px] font-semibold text-white hover:bg-[#14532d]"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* New Comment Draft Popover */}
              {draftPin && (
                <div
                  style={{ left: `${draftPin.x * 100}%`, top: `${draftPin.y * 100}%` }}
                  onClick={(e) => e.stopPropagation()}
                  className="absolute z-30 -translate-x-1/2 translate-y-2 w-64 space-y-2.5 rounded-xl border border-[#166534]/40 bg-white p-3 shadow-[0_20px_48px_-14px_rgba(20,24,22,0.3)]"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-[#14532d]">New edit note</span>
                    <button
                      type="button"
                      aria-label="Cancel comment"
                      onClick={() => {
                        setDraftPin(null);
                        setDraftText('');
                        onToggleCommentMode(false);
                      }}
                      className="rounded p-0.5 text-[#7c857f] hover:bg-[#f2f4f0]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <textarea
                    ref={draftInputRef}
                    rows={2}
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSubmitDraft();
                      }
                    }}
                    placeholder="Describe the edit or prompt for this spot…"
                    aria-label="Comment instruction"
                    className="w-full resize-none rounded-lg border border-[#d6dbd4] px-2.5 py-2 text-xs text-[#141816] placeholder:text-[#8b948e] focus:border-[#166534] focus:outline-none"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftPin(null);
                        setDraftText('');
                        onToggleCommentMode(false);
                      }}
                      className="h-7 rounded-md px-2 text-[11px] font-medium text-[#525b56] hover:bg-[#f2f4f0]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmitDraft}
                      className="h-7 rounded-md bg-[#166534] px-3 text-[11px] font-semibold text-white hover:bg-[#14532d]"
                    >
                      Post
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Animate Timeline Scrubber Bar */}
            {view === 'animate' && (
              <div className="flex w-full max-w-[680px] items-center gap-3 rounded-xl border border-[#dce1d9] bg-white px-4 py-2.5 shadow-xs">
                <button
                  type="button"
                  aria-label={animation.playing ? 'Pause animation' : 'Play animation'}
                  onClick={onTogglePlay}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#166534] text-white transition-colors hover:bg-[#14532d]"
                >
                  {animation.playing ? (
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Play className="h-3.5 w-3.5 translate-x-[1px]" aria-hidden="true" />
                  )}
                </button>

                <span className="w-12 shrink-0 font-mono text-[11px] font-semibold text-[#141816] tabular-nums">
                  {(playheadTime * animation.duration).toFixed(2)}s
                </span>

                <div className="relative flex flex-1 items-center">
                  <input
                    type="range"
                    aria-label="Animation timeline playhead"
                    min={0}
                    max={1}
                    step={0.005}
                    value={playheadTime}
                    onChange={(e) => onScrubTime(Number(e.target.value))}
                    className="studio-slider w-full"
                  />
                  {/* Keyframe diamond markers along the timeline */}
                  {animation.keyframes.map((kf) => (
                    <span
                      key={kf.id}
                      style={{ left: `${kf.time * 100}%` }}
                      title={`Keyframe at ${(kf.time * animation.duration).toFixed(2)}s`}
                      className="pointer-events-none absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border border-white bg-[#166534] shadow-xs"
                    />
                  ))}
                </div>

                <span className="w-10 shrink-0 text-right font-mono text-[11px] text-[#6d7670] tabular-nums">
                  {animation.duration.toFixed(1)}s
                </span>
              </div>
            )}

            {settings.splitCompare && view !== 'manual' && view !== 'animate' && (
              <div className="flex w-full max-w-[360px] items-center gap-3">
                <span className="text-[11px] font-medium text-[#5b645f]">Overlay</span>
                <input
                  type="range"
                  aria-label="Split compare divider position"
                  className="studio-slider flex-1"
                  min={0.02}
                  max={0.98}
                  step={0.01}
                  value={settings.splitRatio}
                  onChange={(e) => onChange({ splitRatio: Number(e.target.value) })}
                />
                <span className="text-[11px] font-medium text-[#5b645f]">Composite</span>
              </div>
            )}

            {stats && (
              <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-center font-mono text-[11px] text-[#525b56] tabular-nums">
                <span>
                  {stats.width} × {stats.height} px
                </span>
                <span aria-hidden="true">·</span>
                <span>{stats.aspectLabel}</span>
                {view !== 'manual' && stats.coveragePct > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{stats.coveragePct.toFixed(1)}% mask</span>
                  </>
                )}
                {view === 'manual' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {manualStrokes.length} {manualStrokes.length === 1 ? 'stroke' : 'strokes'}
                    </span>
                  </>
                )}
              </div>
            )}

            {statusNote && (
              <p className="max-w-lg text-center text-xs leading-relaxed text-[#5b645f]">
                {statusNote}
              </p>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
