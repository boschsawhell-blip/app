import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePanel } from './components/AnimatePanel';
import { CanvasStage } from './components/CanvasStage';
import { ControlsPanel } from './components/ControlsPanel';
import { ExportDialog } from './components/ExportDialog';
import { TopBar } from './components/TopBar';
import {
  computeSnipLayer,
  getFontSpec,
  loadHtmlImage,
  triggerDownload,
  updateLiveMediaFrames,
  type ComputedSnipLayer,
  type ResolvedLayerSource,
} from './lib/canvasRenderer';
import {
  DEFAULT_ANIMATION,
  type AnimationConfig,
  type MotionKeyframe,
} from './lib/animationEngine';
import type { FontDefinition } from './lib/fonts';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
  type HistoryState,
} from './lib/history';
import {
  detectMediaKind,
  getVisibleLayersForSlot,
  moveStackLayerToSlot,
  reorderStackLayers,
  stepStackLayer,
  type LayerSlot,
  type MediaKind,
  type StackLayer,
} from './lib/layerEngine';
import { loadMediaSource, type MediaFrameSource } from './lib/mediaManager';
import type { CustomPresetRecord } from './lib/presetBuilder';
import {
  INITIAL_BG_HISTORY,
  INITIAL_LAYER3_HISTORY,
  INITIAL_OVERLAY_HISTORY,
} from './lib/presets';
import { addToImageHistory } from './lib/snipEngine';
import {
  DEFAULT_BG_URL,
  DEFAULT_DESIGN_URL,
  DEFAULT_LAYER3_URL,
  DEFAULT_SETTINGS,
  DEFAULT_TRANSFORM,
  FIREWATCH_BG_URL,
  FROGMAN_BG_URL,
  GRASS_BG_URL,
  PEAK_BG_URL,
  WATER_BG_URL,
  type CanvasComment,
  type EditorSnapshot,
  type ImageHistoryItem,
  type ManualStroke,
  type OverlayTransform,
  type Point,
  type SnipSettings,
  type TextPresetItem,
  type WorkspaceView,
} from './lib/types';

const COMMENTS_STORAGE_KEY = 'forme_canvas_comments_v1';
const CUSTOM_PRESETS_STORAGE_KEY = 'forme_custom_presets_v1';

const NEW_LAYER_MEDIA_CYCLE: Array<{ name: string; url: string; width: number; height: number }> = [
  { name: 'Water Caustics', url: WATER_BG_URL, width: 1024, height: 1024 },
  { name: 'Mountain Peak', url: PEAK_BG_URL, width: 800, height: 600 },
  { name: 'Grass Field', url: GRASS_BG_URL, width: 800, height: 600 },
  { name: 'Frogman Texture', url: FROGMAN_BG_URL, width: 800, height: 600 },
  { name: 'Firewatch Tower', url: FIREWATCH_BG_URL, width: 738, height: 414 },
];

function loadSavedComments(): CanvasComment[] {
  try {
    const raw = localStorage.getItem(COMMENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadSavedCustomPresets(): CustomPresetRecord[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const INITIAL_STACK_LAYERS: StackLayer[] = [
  {
    id: 'layer-bg-1',
    name: 'Firewatch Tower',
    url: DEFAULT_BG_URL,
    mediaKind: 'image',
    slot: 'background',
    visible: true,
    fit: 'cover',
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    opacity: 1,
    width: 738,
    height: 414,
  },
  {
    id: 'layer-l3-1',
    name: 'Water Caustics',
    url: DEFAULT_LAYER3_URL,
    mediaKind: 'image',
    slot: 'layer3',
    visible: true,
    fit: 'cover',
    scale: 1,
    offsetX: 0,
    offsetY: 0,
    opacity: 1,
    width: 1024,
    height: 1024,
  },
];

const INITIAL_SNAPSHOT: EditorSnapshot = {
  settings: DEFAULT_SETTINGS,
  designMeta: {
    id: 'friends',
    name: 'Friends Portrait',
    url: DEFAULT_DESIGN_URL,
    width: 480,
    height: 640,
    mediaKind: 'image',
  },
  bgMeta: {
    id: 'firewatch tower',
    name: 'Firewatch Tower',
    url: DEFAULT_BG_URL,
    width: 738,
    height: 414,
    mediaKind: 'image',
  },
  layer3Meta: {
    id: 'water caustics',
    name: 'Water Caustics',
    url: DEFAULT_LAYER3_URL,
    width: 1024,
    height: 1024,
    mediaKind: 'image',
  },
  stackLayers: INITIAL_STACK_LAYERS,
  manualStrokes: [],
};

export default function App() {
  const [view, setView] = useState<WorkspaceView>('word');
  const [history, setHistory] = useState<HistoryState<EditorSnapshot>>(() =>
    createHistory(INITIAL_SNAPSHOT)
  );
  const { settings, designMeta, bgMeta, layer3Meta, stackLayers, manualStrokes } = history.present;

  const [selectedLayerId, setSelectedLayerId] = useState<string | null>('layer-bg-1');
  const [customPresets, setCustomPresets] = useState<CustomPresetRecord[]>(() =>
    loadSavedCustomPresets()
  );
  const [originalCanvasDims, setOriginalCanvasDims] = useState({ width: 738, height: 414 });

  // Separate Image History lists (kept strictly separate from Presets!)
  const [bgHistory, setBgHistory] = useState<ImageHistoryItem[]>(INITIAL_BG_HISTORY);
  const [overlayHistory, setOverlayHistory] = useState<ImageHistoryItem[]>(INITIAL_OVERLAY_HISTORY);
  const [layer3History, setLayer3History] = useState<ImageHistoryItem[]>(INITIAL_LAYER3_HISTORY);

  const [exportOpen, setExportOpen] = useState(false);
  const [fontTick, setFontTick] = useState(0);
  const loadedFontsRef = useRef<Set<string>>(new Set());
  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const layerCycleRef = useRef(0);

  // Uploaded custom fonts
  const [customFonts, setCustomFonts] = useState<FontDefinition[]>([]);

  // Real-time Animation studio state
  const [animation, setAnimation] = useState<AnimationConfig>(DEFAULT_ANIMATION);
  const [playheadTime, setPlayheadTime] = useState(0);
  const [isRecording, setIsRecording] = useState(false);

  // Keyboard-triggered canvas comment pins
  const [comments, setComments] = useState<CanvasComment[]>(() => loadSavedComments());
  const [commentMode, setCommentMode] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(COMMENTS_STORAGE_KEY, JSON.stringify(comments));
    } catch {
      // Ignore storage quota errors
    }
  }, [comments]);

  useEffect(() => {
    try {
      localStorage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(customPresets));
    } catch {
      // Ignore storage quota errors
    }
  }, [customPresets]);

  const [designImage, setDesignImage] = useState<HTMLImageElement | null>(null);
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);
  const [layer3Image, setLayer3Image] = useState<HTMLImageElement | null>(null);
  const [mediaSources, setMediaSources] = useState<Record<string, MediaFrameSource>>({});
  const mediaSourcesRef = useRef<Record<string, MediaFrameSource>>({});
  const loadingMediaKeysRef = useRef<Set<string>>(new Set());
  const stackLayersRef = useRef<StackLayer[]>(stackLayers);
  const settingsRef = useRef<SnipSettings>(settings);
  const viewRef = useRef<WorkspaceView>(view);

  mediaSourcesRef.current = mediaSources;
  stackLayersRef.current = stackLayers;
  settingsRef.current = settings;
  viewRef.current = view;

  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Cache font load promises so we never re-trigger renders for already-loaded fonts
  useEffect(() => {
    if (typeof document === 'undefined' || !('fonts' in document)) return;
    const spec = getFontSpec(settings.wordFont);
    const style = settings.wordItalic && spec.hasItalic ? 'italic ' : '';
    const fontKey = `${style}${spec.weight} 96px ${spec.family}`;
    if (loadedFontsRef.current.has(fontKey)) return;

    let active = true;
    document.fonts
      .load(fontKey)
      .then(() => {
        loadedFontsRef.current.add(fontKey);
        if (active) setFontTick((t) => t + 1);
      })
      .catch(() => {
        // Fallback system font remains active if offline
      });
    return () => {
      active = false;
    };
  }, [settings.wordFont, settings.wordItalic]);

  // Load media sources (image / animated GIF / looping MP4 video) for every layer in the stack
  useEffect(() => {
    let active = true;
    const needed = new Map<string, { url: string; kind: MediaKind }>();
    for (const l of stackLayers) {
      const key = `${l.mediaKind}:${l.url}`;
      if (!mediaSourcesRef.current[key] && !loadingMediaKeysRef.current.has(key)) {
        needed.set(key, { url: l.url, kind: l.mediaKind });
      }
    }
    if (needed.size === 0) return;

    needed.forEach(({ url, kind }, key) => {
      loadingMediaKeysRef.current.add(key);
      loadMediaSource(url, kind)
        .then((src) => {
          if (!active) return;
          setMediaSources((prev) => ({ ...prev, [key]: src }));
          setErrorMessage(null);
          setIsLoading(false);
        })
        .catch(() => {
          if (!active) return;
          loadingMediaKeysRef.current.delete(key);
          setErrorMessage('One of the layer media files could not be loaded.');
          setIsLoading(false);
        });
    });

    return () => {
      active = false;
    };
  }, [stackLayers]);

  // Cached overlay image loader
  useEffect(() => {
    let active = true;
    loadHtmlImage(designMeta.url)
      .then((img) => {
        if (active) setDesignImage(img);
      })
      .catch(() => {
        if (active) setErrorMessage('The selected overlay image could not be loaded.');
      });
    return () => {
      active = false;
    };
  }, [designMeta.url]);

  // Keep primary background & layer3 fallback drawables synced for static images
  useEffect(() => {
    const kind = bgMeta.mediaKind ?? detectMediaKind(bgMeta.name, bgMeta.url);
    if (kind === 'video') {
      setIsLoading(false);
      return;
    }
    let active = true;
    setIsLoading((prev) => (!bgImage ? true : prev));
    setErrorMessage(null);
    loadHtmlImage(bgMeta.url)
      .then((img) => {
        if (!active) return;
        setBgImage(img);
        if (bgMeta.isCustom && img.naturalWidth > 0 && img.naturalHeight > 0) {
          setOriginalCanvasDims({ width: img.naturalWidth, height: img.naturalHeight });
        }
      })
      .catch(() => {
        if (active) setErrorMessage('The selected background image could not be loaded.');
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [bgMeta.url, bgMeta.name, bgMeta.mediaKind, bgMeta.isCustom]);

  useEffect(() => {
    const kind = layer3Meta.mediaKind ?? detectMediaKind(layer3Meta.name, layer3Meta.url);
    if (kind === 'video') return;
    let active = true;
    loadHtmlImage(layer3Meta.url)
      .then((img) => {
        if (active) setLayer3Image(img);
      })
      .catch(() => {
        // Keep previous layer3 image if a custom URL fails
      });
    return () => {
      active = false;
    };
  }, [layer3Meta.url, layer3Meta.name, layer3Meta.mediaKind]);

  // Build resolved source arrays for Background and Layer 3 slots (top-to-bottom → left-to-right slices)
  const bgSources = useMemo<ResolvedLayerSource[]>(() => {
    const list: ResolvedLayerSource[] = [];
    for (const layer of getVisibleLayersForSlot(stackLayers, 'background')) {
      const src = mediaSources[`${layer.mediaKind}:${layer.url}`];
      const drawable = src?.getDrawable(performance.now()) ?? null;
      if (drawable) {
        list.push({ layer, drawable, isAnimated: src?.isAnimated ?? false });
      }
    }
    return list;
  }, [stackLayers, mediaSources]);

  const layer3Sources = useMemo<ResolvedLayerSource[]>(() => {
    const list: ResolvedLayerSource[] = [];
    for (const layer of getVisibleLayersForSlot(stackLayers, 'layer3')) {
      const src = mediaSources[`${layer.mediaKind}:${layer.url}`];
      const drawable = src?.getDrawable(performance.now()) ?? null;
      if (drawable) {
        list.push({ layer, drawable, isAnimated: src?.isAnimated ?? false });
      }
    }
    return list;
  }, [stackLayers, mediaSources]);

  const hasAnimatedMedia = useMemo(
    () =>
      (settings.backgroundVisible && bgSources.some((s) => s.isAnimated)) ||
      (settings.layer3Visible && layer3Sources.some((s) => s.isAnimated)),
    [settings.backgroundVisible, settings.layer3Visible, bgSources, layer3Sources]
  );

  const maxMediaDurationSec = useMemo(() => {
    let maxMs = 0;
    for (const l of stackLayers) {
      if (!l.visible) continue;
      if (l.slot === 'layer3' && !settings.layer3Visible) continue;
      if (l.slot === 'background' && !settings.backgroundVisible) continue;
      const src = mediaSources[`${l.mediaKind}:${l.url}`];
      if (src?.isAnimated && src.durationMs && src.durationMs > maxMs) {
        maxMs = src.durationMs;
      }
    }
    return maxMs > 0 ? maxMs / 1000 : 2;
  }, [stackLayers, mediaSources, settings.backgroundVisible, settings.layer3Visible]);

  // Exact timestamp composite builder for exporting live GIF / WebP / MP4 / MOV / WebM frames
  const buildLayerAtTime = useCallback(
    (simMs: number, scaleMult = 1): ComputedSnipLayer => {
      const sourcesMap = mediaSourcesRef.current;
      const layers = stackLayersRef.current;
      const curSettings = settingsRef.current;
      const curView = viewRef.current;

      const liveBg: ResolvedLayerSource[] = [];
      for (const l of getVisibleLayersForSlot(layers, 'background')) {
        const src = sourcesMap[`${l.mediaKind}:${l.url}`];
        const drawable = src?.getDrawable(simMs) ?? null;
        if (drawable) liveBg.push({ layer: l, drawable, isAnimated: src?.isAnimated ?? false });
      }

      const liveL3: ResolvedLayerSource[] = [];
      if (curSettings.layer3Visible) {
        for (const l of getVisibleLayersForSlot(layers, 'layer3')) {
          const src = sourcesMap[`${l.mediaKind}:${l.url}`];
          const drawable = src?.getDrawable(simMs) ?? null;
          if (drawable) liveL3.push({ layer: l, drawable, isAnimated: src?.isAnimated ?? false });
        }
      }

      const hasBg = layers.some((l) => l.slot === 'background');
      const hasL3 = layers.some((l) => l.slot === 'layer3');

      return computeSnipLayer({
        designImage,
        bgImage: hasBg ? liveBg[0]?.drawable ?? bgImage : null,
        layer3Image: curSettings.layer3Visible && hasL3 ? liveL3[0]?.drawable ?? layer3Image : null,
        bgSources: hasBg ? liveBg : [],
        layer3Sources: curSettings.layer3Visible && hasL3 ? liveL3 : [],
        view: curView,
        settings: curSettings,
        manualStrokes,
        scaleMultiplier: scaleMult,
      });
    },
    [designImage, bgImage, layer3Image, manualStrokes]
  );

  // Fast RAF updater for live GIF & MP4 frames without recomputing CPU masks
  const handleUpdateLiveMedia = useCallback((layer: ComputedSnipLayer, nowMs: number) => {
    const sourcesMap = mediaSourcesRef.current;
    const layers = stackLayersRef.current;
    const curSettings = settingsRef.current;
    const curView = viewRef.current;

    const liveBg: ResolvedLayerSource[] = [];
    for (const l of getVisibleLayersForSlot(layers, 'background')) {
      const src = sourcesMap[`${l.mediaKind}:${l.url}`];
      const drawable = src?.getDrawable(nowMs) ?? null;
      if (drawable) liveBg.push({ layer: l, drawable, isAnimated: src?.isAnimated ?? false });
    }

    const liveL3: ResolvedLayerSource[] = [];
    if (curSettings.layer3Visible) {
      for (const l of getVisibleLayersForSlot(layers, 'layer3')) {
        const src = sourcesMap[`${l.mediaKind}:${l.url}`];
        const drawable = src?.getDrawable(nowMs) ?? null;
        if (drawable) liveL3.push({ layer: l, drawable, isAnimated: src?.isAnimated ?? false });
      }
    }

    updateLiveMediaFrames(layer, curView, curSettings, liveBg, liveL3);
  }, []);

  const handlePatchSettings = useCallback(
    (patch: Partial<SnipSettings>, forceNewStep = false) => {
      setHistory((prev) =>
        pushHistory(
          prev,
          { ...prev.present, settings: { ...prev.present.settings, ...patch } },
          Date.now(),
          { forceNewStep }
        )
      );
    },
    []
  );

  const handlePatchTransform = useCallback(
    (patch: Partial<OverlayTransform>, forceNewStep = false) => {
      setHistory((prev) =>
        pushHistory(
          prev,
          {
            ...prev.present,
            settings: {
              ...prev.present.settings,
              transform: { ...prev.present.settings.transform, ...patch },
            },
          },
          Date.now(),
          { forceNewStep }
        )
      );
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistory((prev) => undoHistory(prev));
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => redoHistory(prev));
  }, []);

  // Global keyboard shortcuts (Undo/Redo + press 'C' for canvas Comment pin mode + 'Escape')
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      const isTyping =
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        (tag === 'INPUT' && (target as HTMLInputElement).type === 'text');

      if (e.key === 'Escape') {
        setCommentMode(false);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && !isTyping) {
        if (e.key.toLowerCase() === 'c') {
          e.preventDefault();
          setCommentMode((prev) => !prev);
          return;
        }
        if (e.key === ' ' && view === 'animate') {
          e.preventDefault();
          setAnimation((prev) => ({ ...prev, playing: !prev.playing }));
          return;
        }
      }

      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (isTyping) return;

      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, view]);

  const handleSelectView = useCallback((nextView: WorkspaceView) => {
    setView(nextView);
    if (nextView === 'animate') {
      setAnimation((prev) => ({ ...prev, playing: true }));
    } else {
      setAnimation((prev) => (prev.playing ? { ...prev, playing: false } : prev));
    }
  }, []);

  const handleAddCustomFont = useCallback((font: FontDefinition) => {
    setCustomFonts((prev) => [font, ...prev.filter((f) => f.id !== font.id)]);
    setFontTick((t) => t + 1);
  }, []);

  const handleRemoveCustomFont = useCallback((fontId: string) => {
    setCustomFonts((prev) => prev.filter((f) => f.id !== fontId));
    setFontTick((t) => t + 1);
  }, []);

  const handleUpdateAnimation = useCallback((patch: Partial<AnimationConfig>) => {
    setAnimation((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleTogglePlay = useCallback(() => {
    setAnimation((prev) => ({ ...prev, playing: !prev.playing }));
  }, []);

  const handleScrubTime = useCallback((t: number) => {
    setPlayheadTime(t);
  }, []);

  const handleAddKeyframe = useCallback(() => {
    const newKf: MotionKeyframe = {
      id: `kf-${Date.now()}`,
      time: Number(playheadTime.toFixed(3)),
      x: 0,
      y: 0,
      scale: 1,
      rotation: 0,
      opacity: 1,
      hueShift: 0,
    };
    setAnimation((prev) => ({ ...prev, keyframes: [...prev.keyframes, newKf] }));
  }, [playheadTime]);

  const handleUpdateKeyframe = useCallback((id: string, patch: Partial<MotionKeyframe>) => {
    setAnimation((prev) => ({
      ...prev,
      keyframes: prev.keyframes.map((kf) => (kf.id === id ? { ...kf, ...patch } : kf)),
    }));
  }, []);

  const handleDeleteKeyframe = useCallback((id: string) => {
    setAnimation((prev) => ({
      ...prev,
      keyframes: prev.keyframes.filter((kf) => kf.id !== id),
    }));
  }, []);

  const handleRecordLoop = useCallback(() => {
    const canvas = stageCanvasRef.current;
    if (!canvas || isRecording || typeof MediaRecorder === 'undefined' || !('captureStream' in canvas)) {
      return;
    }
    try {
      const stream = canvas.captureStream(30);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
        ? 'video/webm;codecs=vp9'
        : 'video/webm';
      const recorder = new MediaRecorder(stream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunks, { type: mimeType });
        triggerDownload(blob, 'forme-animation.webm');
        setIsRecording(false);
      };
      setIsRecording(true);
      setPlayheadTime(0);
      setAnimation((prev) => ({ ...prev, playing: true }));
      recorder.start();
      setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, Math.max(1000, Math.round(animation.duration * 1000)));
    } catch {
      setIsRecording(false);
    }
  }, [animation.duration, isRecording]);

  const handleAddComment = useCallback((x: number, y: number, text: string) => {
    setComments((prev) => [
      ...prev,
      { id: `c-${Date.now()}`, x, y, text, createdAt: Date.now(), resolved: false },
    ]);
  }, []);

  const handleUpdateComment = useCallback((id: string, patch: Partial<CanvasComment>) => {
    setComments((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }, []);

  const handleDeleteComment = useCallback((id: string) => {
    setComments((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const handleSelectDesign = useCallback(
    (url: string, name: string, isCustom = false, mediaKind?: MediaKind) => {
      const kind = mediaKind ?? detectMediaKind(name, url);
      setOverlayHistory((prev) =>
        addToImageHistory(prev, { id: `ov-${Date.now()}`, name, url, usedAt: Date.now(), mediaKind: kind })
      );
      setView((v) => (v === 'word' ? 'studio' : v));
      setHistory((prev) =>
        pushHistory(
          prev,
          {
            ...prev.present,
            designMeta: {
              id: name.toLowerCase(),
              name,
              url,
              width: prev.present.settings.canvasWidth,
              height: prev.present.settings.canvasHeight,
              isCustom,
              mediaKind: kind,
            },
            settings: {
              ...prev.present.settings,
              overlayVisible: true,
              transform: {
                ...DEFAULT_TRANSFORM,
                rotation: 0,
                x: 0.5,
                y: 0.5,
                feather: prev.present.settings.transform.feather,
              },
            },
          },
          Date.now(),
          { forceNewStep: true }
        )
      );
    },
    []
  );

  const handleSelectBg = useCallback(
    (url: string, name: string, isCustom = false, mediaKind?: MediaKind) => {
      const kind = mediaKind ?? detectMediaKind(name, url);
      setBgHistory((prev) =>
        addToImageHistory(prev, { id: `bg-${Date.now()}`, name, url, usedAt: Date.now(), mediaKind: kind })
      );
      setHistory((prev) => {
        const s = prev.present.settings;
        const fitPatch =
          url === GRASS_BG_URL
            ? { fillFit: 'tile' as const, fillScale: 0.85, fillOffsetX: 0, fillOffsetY: 0 }
            : url === PEAK_BG_URL
              ? { fillFit: 'cover' as const, fillScale: 1.15, fillOffsetX: 0, fillOffsetY: -0.06 }
              : { fillFit: 'cover' as const, fillScale: 1, fillOffsetX: 0, fillOffsetY: 0 };

        // Preserve existing canvas dimensions whenever swapping to a preset, gradient, pattern, or fractal!
        const nextSettings: SnipSettings = {
          ...s,
          backgroundVisible: true,
          ...fitPatch,
        };

        const existingBgIdx = prev.present.stackLayers.findIndex((l) => l.slot === 'background');
        let nextLayers: StackLayer[];
        if (existingBgIdx !== -1) {
          nextLayers = prev.present.stackLayers.map((l, idx) =>
            idx === existingBgIdx
              ? {
                  ...l,
                  name,
                  url,
                  mediaKind: kind,
                  isCustom,
                  visible: true,
                  fit: fitPatch.fillFit,
                  scale: fitPatch.fillScale,
                  offsetX: fitPatch.fillOffsetX,
                  offsetY: fitPatch.fillOffsetY,
                }
              : l
          );
        } else {
          nextLayers = [
            {
              id: `layer-bg-${Date.now()}`,
              name,
              url,
              mediaKind: kind,
              slot: 'background',
              visible: true,
              fit: fitPatch.fillFit,
              scale: fitPatch.fillScale,
              offsetX: fitPatch.fillOffsetX,
              offsetY: fitPatch.fillOffsetY,
              opacity: 1,
              width: s.canvasWidth,
              height: s.canvasHeight,
              isCustom,
            },
            ...prev.present.stackLayers,
          ];
        }

        return pushHistory(
          prev,
          {
            ...prev.present,
            bgMeta: {
              id: name.toLowerCase(),
              name,
              url,
              width: s.canvasWidth,
              height: s.canvasHeight,
              isCustom,
              mediaKind: kind,
            },
            stackLayers: nextLayers,
            settings: nextSettings,
          },
          Date.now(),
          { forceNewStep: true }
        );
      });
    },
    []
  );

  const handleSelectLayer3 = useCallback(
    (url: string, name: string, isCustom = false, mediaKind?: MediaKind) => {
      const kind = mediaKind ?? detectMediaKind(name, url);
      setLayer3History((prev) =>
        addToImageHistory(prev, { id: `l3-${Date.now()}`, name, url, usedAt: Date.now(), mediaKind: kind })
      );
      setHistory((prev) => {
        const s = prev.present.settings;
        const existingL3Idx = prev.present.stackLayers.findIndex((l) => l.slot === 'layer3');
        let nextLayers: StackLayer[];
        if (existingL3Idx !== -1) {
          nextLayers = prev.present.stackLayers.map((l, idx) =>
            idx === existingL3Idx
              ? { ...l, name, url, mediaKind: kind, isCustom, visible: true }
              : l
          );
        } else {
          nextLayers = [
            ...prev.present.stackLayers,
            {
              id: `layer-l3-${Date.now()}`,
              name,
              url,
              mediaKind: kind,
              slot: 'layer3',
              visible: true,
              fit: s.layer3Fit,
              scale: s.layer3Scale,
              offsetX: 0,
              offsetY: 0,
              opacity: s.layer3Opacity,
              width: s.canvasWidth,
              height: s.canvasHeight,
              isCustom,
            },
          ];
        }

        return pushHistory(
          prev,
          {
            ...prev.present,
            layer3Meta: {
              id: name.toLowerCase(),
              name,
              url,
              width: s.canvasWidth,
              height: s.canvasHeight,
              isCustom,
              mediaKind: kind,
            },
            stackLayers: nextLayers,
            settings: { ...s, layer3Visible: true },
          },
          Date.now(),
          { forceNewStep: true }
        );
      });
    },
    []
  );

  const handleAddStackLayer = useCallback((slot: LayerSlot) => {
    const sample = NEW_LAYER_MEDIA_CYCLE[layerCycleRef.current % NEW_LAYER_MEDIA_CYCLE.length];
    layerCycleRef.current += 1;
    const newId = `layer-${slot === 'layer3' ? 'l3' : 'bg'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newLayer: StackLayer = {
      id: newId,
      name: sample.name,
      url: sample.url,
      mediaKind: 'image',
      slot,
      visible: true,
      fit: 'cover',
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      opacity: 1,
      width: sample.width,
      height: sample.height,
    };

    setSelectedLayerId(newId);
    setHistory((prev) => {
      const nextLayers = [...prev.present.stackLayers];
      let insertIdx = nextLayers.length;
      if (slot === 'background') {
        const lastBg = nextLayers.reduce((acc, l, idx) => (l.slot === 'background' ? idx : acc), -1);
        insertIdx = lastBg === -1 ? 0 : lastBg + 1;
      }
      nextLayers.splice(insertIdx, 0, newLayer);

      return pushHistory(
        prev,
        {
          ...prev.present,
          stackLayers: nextLayers,
          settings: {
            ...prev.present.settings,
            backgroundVisible: slot === 'background' ? true : prev.present.settings.backgroundVisible,
            layer3Visible: slot === 'layer3' ? true : prev.present.settings.layer3Visible,
          },
        },
        Date.now(),
        { forceNewStep: true }
      );
    });
  }, []);

  const handleUpdateStackLayer = useCallback(
    (id: string, patch: Partial<StackLayer>, forceNewStep = false) => {
      if (patch.url) {
        const target = stackLayersRef.current.find((l) => l.id === id);
        const kind = patch.mediaKind ?? detectMediaKind(patch.name ?? '', patch.url);
        const item: ImageHistoryItem = {
          id: `hist-${Date.now()}`,
          name: patch.name ?? target?.name ?? 'Media',
          url: patch.url,
          usedAt: Date.now(),
          mediaKind: kind,
        };
        if (target?.slot === 'layer3') {
          setLayer3History((prev) => addToImageHistory(prev, item));
        } else {
          setBgHistory((prev) => addToImageHistory(prev, item));
        }
      }

      setHistory((prev) => {
        const target = prev.present.stackLayers.find((l) => l.id === id);
        if (!target) return prev;
        const nextLayers = prev.present.stackLayers.map((l) =>
          l.id === id ? { ...l, ...patch } : l
        );
        const firstBg = nextLayers.find((l) => l.slot === 'background');
        const firstL3 = nextLayers.find((l) => l.slot === 'layer3');

        const nextSettings: SnipSettings = patch.url
          ? {
              ...prev.present.settings,
              backgroundVisible: target.slot === 'background' ? true : prev.present.settings.backgroundVisible,
              layer3Visible: target.slot === 'layer3' ? true : prev.present.settings.layer3Visible,
            }
          : prev.present.settings;

        return pushHistory(
          prev,
          {
            ...prev.present,
            stackLayers: nextLayers,
            bgMeta:
              firstBg && firstBg.id === id && patch.url
                ? {
                    ...prev.present.bgMeta,
                    id: (patch.name ?? firstBg.name).toLowerCase(),
                    name: patch.name ?? firstBg.name,
                    url: patch.url,
                    mediaKind: patch.mediaKind ?? firstBg.mediaKind,
                    isCustom: patch.isCustom ?? firstBg.isCustom,
                  }
                : prev.present.bgMeta,
            layer3Meta:
              firstL3 && firstL3.id === id && patch.url
                ? {
                    ...prev.present.layer3Meta,
                    id: (patch.name ?? firstL3.name).toLowerCase(),
                    name: patch.name ?? firstL3.name,
                    url: patch.url,
                    mediaKind: patch.mediaKind ?? firstL3.mediaKind,
                    isCustom: patch.isCustom ?? firstL3.isCustom,
                  }
                : prev.present.layer3Meta,
            settings: nextSettings,
          },
          Date.now(),
          { forceNewStep }
        );
      });
    },
    []
  );

  const handleDeleteStackLayer = useCallback((id: string) => {
    setHistory((prev) => {
      const nextLayers = prev.present.stackLayers.filter((l) => l.id !== id);
      const hasBg = nextLayers.some((l) => l.slot === 'background');
      const hasL3 = nextLayers.some((l) => l.slot === 'layer3');
      setSelectedLayerId((cur) => (cur === id ? nextLayers[0]?.id ?? null : cur));
      return pushHistory(
        prev,
        {
          ...prev.present,
          stackLayers: nextLayers,
          settings: {
            ...prev.present.settings,
            backgroundVisible: hasBg ? prev.present.settings.backgroundVisible : false,
            layer3Visible: hasL3 ? prev.present.settings.layer3Visible : false,
          },
        },
        Date.now(),
        { forceNewStep: true }
      );
    });
  }, []);

  const handleClearSlot = useCallback((slot: LayerSlot) => {
    setHistory((prev) => {
      const nextLayers = prev.present.stackLayers.filter((l) => l.slot !== slot);
      setSelectedLayerId((cur) =>
        nextLayers.some((l) => l.id === cur) ? cur : nextLayers[0]?.id ?? null
      );
      return pushHistory(
        prev,
        {
          ...prev.present,
          stackLayers: nextLayers,
          settings: {
            ...prev.present.settings,
            backgroundVisible: slot === 'background' ? false : prev.present.settings.backgroundVisible,
            layer3Visible: slot === 'layer3' ? false : prev.present.settings.layer3Visible,
          },
        },
        Date.now(),
        { forceNewStep: true }
      );
    });
  }, []);

  const handleDeleteOverlayLayer = useCallback(() => {
    setHistory((prev) =>
      pushHistory(
        prev,
        {
          ...prev.present,
          settings: {
            ...prev.present.settings,
            overlayVisible: false,
            wordText: viewRef.current === 'word' ? '' : prev.present.settings.wordText,
          },
        },
        Date.now(),
        { forceNewStep: true }
      )
    );
  }, []);

  const handleWipeAllLayers = useCallback(() => {
    setSelectedLayerId(null);
    setHistory((prev) =>
      pushHistory(
        prev,
        {
          ...prev.present,
          stackLayers: [],
          manualStrokes: [],
          settings: {
            ...prev.present.settings,
            overlayVisible: false,
            backgroundVisible: false,
            layer3Visible: false,
            wordText: '',
          },
        },
        Date.now(),
        { forceNewStep: true }
      )
    );
  }, []);

  const handleAddNewText = useCallback(() => {
    setView('word');
    setHistory((prev) => {
      const existing = prev.present.settings.wordText.trim();
      return pushHistory(
        prev,
        {
          ...prev.present,
          settings: {
            ...prev.present.settings,
            overlayVisible: true,
            wordText: existing ? prev.present.settings.wordText : 'NEW TEXT',
          },
        },
        Date.now(),
        { forceNewStep: true }
      );
    });
  }, []);

  const handleReorderStackLayer = useCallback(
    (draggedId: string, targetId: string, position: 'before' | 'after') => {
      setHistory((prev) => {
        const nextLayers = reorderStackLayers(prev.present.stackLayers, draggedId, targetId, position);
        const target = prev.present.stackLayers.find((l) => l.id === targetId);
        return pushHistory(
          prev,
          {
            ...prev.present,
            stackLayers: nextLayers,
            settings:
              target?.slot === 'layer3'
                ? { ...prev.present.settings, layer3Visible: true }
                : prev.present.settings,
          },
          Date.now(),
          { forceNewStep: true }
        );
      });
    },
    []
  );

  const handleStepStackLayer = useCallback((id: string, direction: 'up' | 'down') => {
    setHistory((prev) => {
      const nextLayers = stepStackLayer(prev.present.stackLayers, id, direction);
      const hasVisibleL3 = nextLayers.some((l) => l.slot === 'layer3' && l.visible);
      return pushHistory(
        prev,
        {
          ...prev.present,
          stackLayers: nextLayers,
          settings: hasVisibleL3 ? { ...prev.present.settings, layer3Visible: true } : prev.present.settings,
        },
        Date.now(),
        { forceNewStep: true }
      );
    });
  }, []);

  const handleMoveStackLayerToSlot = useCallback((id: string, slot: LayerSlot) => {
    setHistory((prev) => {
      const nextLayers = moveStackLayerToSlot(prev.present.stackLayers, id, slot, 'end');
      return pushHistory(
        prev,
        {
          ...prev.present,
          stackLayers: nextLayers,
          settings: {
            ...prev.present.settings,
            backgroundVisible: slot === 'background' ? true : prev.present.settings.backgroundVisible,
            layer3Visible: slot === 'layer3' ? true : prev.present.settings.layer3Visible,
          },
        },
        Date.now(),
        { forceNewStep: true }
      );
    });
  }, []);

  const handleSaveCustomPreset = useCallback(
    (record: CustomPresetRecord, applyTarget?: 'bg' | 'layer3' | 'overlay' | 'selected') => {
      setCustomPresets((prev) => {
        const idx = prev.findIndex((p) => p.id === record.id);
        if (idx === -1) return [record, ...prev];
        return prev.map((p) => (p.id === record.id ? record : p));
      });

      if (!applyTarget) return;
      if (applyTarget === 'selected' && selectedLayerId) {
        handleUpdateStackLayer(
          selectedLayerId,
          { url: record.url, name: record.name, mediaKind: 'image', isCustom: true, visible: true },
          true
        );
      } else if (applyTarget === 'overlay' && record.category === 'shape') {
        handleSelectDesign(record.url, record.name, true, 'image');
      } else if (applyTarget === 'layer3') {
        handleSelectLayer3(record.url, record.name, false, 'image');
      } else {
        handleSelectBg(record.url, record.name, false, 'image');
      }
    },
    [selectedLayerId, handleUpdateStackLayer, handleSelectDesign, handleSelectLayer3, handleSelectBg]
  );

  const handleDeleteCustomPreset = useCallback((id: string) => {
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const handleDropMedia = useCallback(
    (url: string, name: string, kind: 'gif' | 'video') => {
      if (selectedLayerId) {
        handleUpdateStackLayer(
          selectedLayerId,
          { url, name, mediaKind: kind, isCustom: true, visible: true },
          true
        );
      } else {
        handleSelectBg(url, name, true, kind);
      }
    },
    [selectedLayerId, handleUpdateStackLayer, handleSelectBg]
  );

  const handleApplyTextPreset = useCallback((preset: TextPresetItem) => {
    setView('word');
    setHistory((prev) =>
      pushHistory(
        prev,
        {
          ...prev.present,
          settings: {
            ...prev.present.settings,
            wordText: preset.text,
            wordFont: preset.font,
            wordCase: preset.wordCase,
            wordSpacing: preset.spacing,
            wordFillMode: preset.fillMode,
            wordColor: preset.color,
            wordOutlineEnabled: preset.outlineEnabled,
            wordOutlineColor: preset.outlineColor,
            wordOutlineWidth: preset.outlineWidth,
            wordSkewX: preset.skewX,
            finish: 'pure',
            overlayVisible: true,
          },
        },
        Date.now(),
        { forceNewStep: true }
      )
    );
  }, []);

  const handleResetSettings = useCallback(() => {
    setSelectedLayerId('layer-bg-1');
    setOriginalCanvasDims({ width: 738, height: 414 });
    setHistory((prev) =>
      pushHistory(prev, { ...INITIAL_SNAPSHOT }, Date.now(), { forceNewStep: true })
    );
  }, []);

  const handleAddManualStroke = useCallback((points: Point[]) => {
    setHistory((prev) => {
      const s = prev.present.settings;
      const stroke: ManualStroke = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        kind: s.manualMode,
        op: s.manualMode === 'draw' ? 'add' : s.manualOp,
        points,
        color: s.manualBrushColor,
        size: s.manualBrushSize,
        opacity: s.manualBrushOpacity,
        eraser: s.manualMode === 'draw' && s.manualDrawTool === 'eraser',
      };
      const nextStrokes =
        s.manualMode === 'cutout' && s.manualOp === 'replace'
          ? [...prev.present.manualStrokes.filter((st) => st.kind !== 'cutout'), stroke]
          : [...prev.present.manualStrokes, stroke];
      return pushHistory(
        prev,
        { ...prev.present, manualStrokes: nextStrokes },
        Date.now(),
        { forceNewStep: true }
      );
    });
  }, []);

  const handleClearStrokes = useCallback(() => {
    setHistory((prev) =>
      pushHistory(prev, { ...prev.present, manualStrokes: [] }, Date.now(), { forceNewStep: true })
    );
  }, []);

  const hasBgLayers = stackLayers.some((l) => l.slot === 'background');
  const hasL3Layers = stackLayers.some((l) => l.slot === 'layer3');
  const primaryBgDrawable = hasBgLayers ? bgSources[0]?.drawable ?? bgImage : null;
  const primaryLayer3Drawable =
    settings.layer3Visible && hasL3Layers ? layer3Sources[0]?.drawable ?? layer3Image : null;

  // Only recompute canvas layer when actual rendering inputs change (NOT on splitRatio or showTransformBox!)
  const renderSettings = settings;
  const computedLayer = useMemo(() => {
    const effectiveStudio = view === 'studio' || (view === 'animate' && settings.animateSource === 'studio');
    if (effectiveStudio && settings.overlayVisible && !designImage) return null;
    void fontTick;
    return computeSnipLayer({
      designImage,
      bgImage: primaryBgDrawable,
      layer3Image: primaryLayer3Drawable,
      bgSources: hasBgLayers ? bgSources : [],
      layer3Sources: settings.layer3Visible && hasL3Layers ? layer3Sources : [],
      view,
      settings: renderSettings,
      manualStrokes,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    designImage,
    primaryBgDrawable,
    primaryLayer3Drawable,
    hasBgLayers,
    hasL3Layers,
    bgSources,
    layer3Sources,
    view,
    manualStrokes,
    fontTick,
    settings.canvasWidth,
    settings.canvasHeight,
    settings.canvasAspectLocked,
    settings.algorithm,
    settings.threshold,
    settings.contrast,
    settings.density,
    settings.strokeWidth,
    settings.detailBoost,
    settings.invert,
    settings.finish,
    settings.shadowDepth,
    settings.dualToneBurn,
    settings.smoothing,
    settings.fillFit,
    settings.fillScale,
    settings.fillOffsetX,
    settings.fillOffsetY,
    settings.showOutline,
    settings.backdrop,
    settings.wordText,
    settings.wordFont,
    settings.wordCase,
    settings.wordAlign,
    settings.wordItalic,
    settings.wordSize,
    settings.wordStrokeWeight,
    settings.wordSpacing,
    settings.wordLineHeight,
    settings.wordSkewX,
    settings.wordFillMode,
    settings.wordColor,
    settings.wordTintStrength,
    settings.wordOutlineEnabled,
    settings.wordOutlineWidth,
    settings.wordOutlineColor,
    settings.wordOutlineStyle,
    settings.wordShadowEnabled,
    settings.wordShadowBlur,
    settings.wordShadowOffsetX,
    settings.wordShadowOffsetY,
    settings.wordShadowColor,
    settings.wordShadowOpacity,
    settings.wordFloorTilt,
    settings.gradientEnabled,
    settings.gradientColorA,
    settings.gradientColorB,
    settings.gradientAngle,
    settings.gradientOpacity,
    settings.adjSaturation,
    settings.adjHue,
    settings.adjBlur,
    settings.layer3Visible,
    settings.layer3Target,
    settings.layer3Fit,
    settings.layer3Scale,
    settings.layer3Opacity,
    settings.animateSource,
    settings.frameMode,
    settings.overlayVisible,
    settings.backgroundVisible,
    settings.transform,
    settings.brightness,
  ]);

  return (
    <div className="flex min-h-screen flex-col bg-[#f5f6f4] text-[#141816] lg:h-screen lg:overflow-hidden">
      <TopBar
        activeView={view}
        onSelectView={handleSelectView}
        onOpenExport={() => setExportOpen(true)}
      />

      <div className="mx-auto flex w-full max-w-[1680px] flex-1 flex-col lg:min-h-0 lg:flex-row lg:overflow-hidden">
        {view === 'animate' ? (
          <AnimatePanel
            animation={animation}
            playheadTime={playheadTime}
            animateSource={settings.animateSource}
            layer3Visible={settings.layer3Visible}
            isRecording={isRecording}
            onChangeSource={(src) => handlePatchSettings({ animateSource: src }, true)}
            onToggleLayer3={(visible) => handlePatchSettings({ layer3Visible: visible }, true)}
            onUpdate={handleUpdateAnimation}
            onTogglePlay={handleTogglePlay}
            onReset={() => setAnimation(DEFAULT_ANIMATION)}
            onAddKeyframe={handleAddKeyframe}
            onUpdateKeyframe={handleUpdateKeyframe}
            onDeleteKeyframe={handleDeleteKeyframe}
            onJumpToTime={(t) => {
              setAnimation((prev) => ({ ...prev, playing: false }));
              setPlayheadTime(t);
            }}
            onRecordLoop={handleRecordLoop}
          />
        ) : (
          <ControlsPanel
            view={view}
            settings={settings}
            designMeta={designMeta}
            bgMeta={bgMeta}
            layer3Meta={layer3Meta}
            stackLayers={stackLayers}
            selectedLayerId={selectedLayerId}
            customPresets={customPresets}
            bgHistory={bgHistory}
            overlayHistory={overlayHistory}
            layer3History={layer3History}
            palette={computedLayer?.palette ?? null}
            manualStrokeCount={manualStrokes.length}
            originalCanvasDims={originalCanvasDims}
            customFonts={customFonts}
            onAddCustomFont={handleAddCustomFont}
            onRemoveCustomFont={handleRemoveCustomFont}
            onChange={handlePatchSettings}
            onPatchTransform={handlePatchTransform}
            onSelectDesign={handleSelectDesign}
            onSelectBg={handleSelectBg}
            onSelectLayer3={handleSelectLayer3}
            onSelectStackLayer={setSelectedLayerId}
            onAddStackLayer={handleAddStackLayer}
            onUpdateStackLayer={handleUpdateStackLayer}
            onDeleteStackLayer={handleDeleteStackLayer}
            onClearSlot={handleClearSlot}
            onDeleteOverlayLayer={handleDeleteOverlayLayer}
            onWipeAllLayers={handleWipeAllLayers}
            onAddNewText={handleAddNewText}
            onReorderStackLayer={handleReorderStackLayer}
            onStepStackLayer={handleStepStackLayer}
            onMoveStackLayerToSlot={handleMoveStackLayerToSlot}
            onSaveCustomPreset={handleSaveCustomPreset}
            onDeleteCustomPreset={handleDeleteCustomPreset}
            onApplyTextPreset={handleApplyTextPreset}
            onResetSettings={handleResetSettings}
            onUndoStroke={handleUndo}
            onClearStrokes={handleClearStrokes}
          />
        )}

        <CanvasStage
          view={view}
          layer={computedLayer}
          settings={settings}
          manualStrokes={manualStrokes}
          animation={animation}
          playheadTime={playheadTime}
          externalCanvasRef={stageCanvasRef}
          onScrubTime={handleScrubTime}
          onTogglePlay={handleTogglePlay}
          comments={comments}
          commentMode={commentMode}
          onToggleCommentMode={setCommentMode}
          onAddComment={handleAddComment}
          onUpdateComment={handleUpdateComment}
          onDeleteComment={handleDeleteComment}
          isLoading={isLoading}
          errorMessage={errorMessage}
          canUndo={canUndo(history)}
          canRedo={canRedo(history)}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onChange={handlePatchSettings}
          onPatchTransform={handlePatchTransform}
          onAddManualStroke={handleAddManualStroke}
          onDropImage={(url, name) => handleSelectDesign(url, name, true, 'image')}
          onDropMedia={handleDropMedia}
          hasAnimatedMedia={hasAnimatedMedia}
          onUpdateLiveMedia={handleUpdateLiveMedia}
        />
      </div>

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        designImage={designImage}
        bgImage={primaryBgDrawable}
        layer3Image={primaryLayer3Drawable}
        bgSources={hasBgLayers ? bgSources : []}
        layer3Sources={settings.layer3Visible && hasL3Layers ? layer3Sources : []}
        designName={view === 'word' ? settings.wordText || 'word' : designMeta.name}
        view={view}
        settings={settings}
        manualStrokes={manualStrokes}
        animation={animation}
        hasAnimatedMedia={hasAnimatedMedia}
        maxMediaDurationSec={maxMediaDurationSec}
        buildLayerAtTime={buildLayerAtTime}
        onChangeLoopMode={(mode) => setAnimation((prev) => ({ ...prev, loopMode: mode }))}
      />
    </div>
  );
}
