import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePanel } from './components/AnimatePanel';
import { CanvasStage } from './components/CanvasStage';
import { ControlsPanel } from './components/ControlsPanel';
import { ExportDialog } from './components/ExportDialog';
import { TopBar } from './components/TopBar';
import { computeSnipLayer, getFontSpec, loadHtmlImage, triggerDownload } from './lib/canvasRenderer';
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
  GRASS_BG_URL,
  PEAK_BG_URL,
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

const INITIAL_SNAPSHOT: EditorSnapshot = {
  settings: DEFAULT_SETTINGS,
  designMeta: {
    id: 'friends',
    name: 'Friends Portrait',
    url: DEFAULT_DESIGN_URL,
    width: 480,
    height: 640,
  },
  bgMeta: {
    id: 'firewatch tower',
    name: 'Firewatch Tower',
    url: DEFAULT_BG_URL,
    width: 738,
    height: 414,
  },
  layer3Meta: {
    id: 'water caustics',
    name: 'Water Caustics',
    url: DEFAULT_LAYER3_URL,
    width: 1024,
    height: 1024,
  },
  manualStrokes: [],
};

export default function App() {
  const [view, setView] = useState<WorkspaceView>('word');
  const [history, setHistory] = useState<HistoryState<EditorSnapshot>>(() =>
    createHistory(INITIAL_SNAPSHOT)
  );
  const { settings, designMeta, bgMeta, layer3Meta, manualStrokes } = history.present;

  // Separate Image History lists (kept strictly separate from Presets!)
  const [bgHistory, setBgHistory] = useState<ImageHistoryItem[]>(INITIAL_BG_HISTORY);
  const [overlayHistory, setOverlayHistory] = useState<ImageHistoryItem[]>(INITIAL_OVERLAY_HISTORY);
  const [layer3History, setLayer3History] = useState<ImageHistoryItem[]>(INITIAL_LAYER3_HISTORY);

  const [exportOpen, setExportOpen] = useState(false);
  const [fontTick, setFontTick] = useState(0);
  const loadedFontsRef = useRef<Set<string>>(new Set());
  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);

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

  const [designImage, setDesignImage] = useState<HTMLImageElement | null>(null);
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);
  const [layer3Image, setLayer3Image] = useState<HTMLImageElement | null>(null);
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

  // Cached image loaders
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

  useEffect(() => {
    let active = true;
    setIsLoading((prev) => (!bgImage ? true : prev));
    setErrorMessage(null);
    loadHtmlImage(bgMeta.url)
      .then((img) => {
        if (active) setBgImage(img);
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
  }, [bgMeta.url]);

  useEffect(() => {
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
  }, [layer3Meta.url]);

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

  const handleSelectDesign = useCallback((url: string, name: string, isCustom = false) => {
    setOverlayHistory((prev) =>
      addToImageHistory(prev, { id: `ov-${Date.now()}`, name, url, usedAt: Date.now() })
    );
    setView((v) => (v === 'word' ? 'studio' : v));
    setHistory((prev) =>
      pushHistory(
        prev,
        {
          ...prev.present,
          designMeta: { id: name.toLowerCase(), name, url, width: 500, height: 500, isCustom },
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
  }, []);

  const handleSelectBg = useCallback((url: string, name: string, isCustom = false) => {
    setBgHistory((prev) =>
      addToImageHistory(prev, { id: `bg-${Date.now()}`, name, url, usedAt: Date.now() })
    );
    setHistory((prev) => {
      const s = prev.present.settings;
      const nextSettings: SnipSettings =
        url === GRASS_BG_URL
          ? { ...s, backgroundVisible: true, fillFit: 'tile', fillScale: 0.85, fillOffsetX: 0, fillOffsetY: 0 }
          : url === PEAK_BG_URL
            ? { ...s, backgroundVisible: true, fillFit: 'cover', fillScale: 1.15, fillOffsetX: 0, fillOffsetY: -0.06 }
            : { ...s, backgroundVisible: true, fillFit: 'cover', fillScale: 1, fillOffsetX: 0, fillOffsetY: 0 };
      return pushHistory(
        prev,
        {
          ...prev.present,
          bgMeta: { id: name.toLowerCase(), name, url, width: 640, height: 400, isCustom },
          settings: nextSettings,
        },
        Date.now(),
        { forceNewStep: true }
      );
    });
  }, []);

  const handleSelectLayer3 = useCallback((url: string, name: string, isCustom = false) => {
    setLayer3History((prev) =>
      addToImageHistory(prev, { id: `l3-${Date.now()}`, name, url, usedAt: Date.now() })
    );
    setHistory((prev) =>
      pushHistory(
        prev,
        {
          ...prev.present,
          layer3Meta: { id: name.toLowerCase(), name, url, width: 640, height: 400, isCustom },
          settings: { ...prev.present.settings, layer3Visible: true },
        },
        Date.now(),
        { forceNewStep: true }
      )
    );
  }, []);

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

  // Only recompute canvas layer when actual rendering inputs change (NOT on splitRatio or showTransformBox!)
  const renderSettings = settings;
  const computedLayer = useMemo(() => {
    if (!bgImage) return null;
    const effectiveStudio = view === 'studio' || (view === 'animate' && settings.animateSource === 'studio');
    if (effectiveStudio && !designImage) return null;
    void fontTick;
    return computeSnipLayer({
      designImage,
      bgImage,
      layer3Image: settings.layer3Visible ? layer3Image : null,
      view,
      settings: renderSettings,
      manualStrokes,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    designImage,
    bgImage,
    layer3Image,
    view,
    manualStrokes,
    fontTick,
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
            bgHistory={bgHistory}
            overlayHistory={overlayHistory}
            layer3History={layer3History}
            palette={computedLayer?.palette ?? null}
            manualStrokeCount={manualStrokes.length}
            customFonts={customFonts}
            onAddCustomFont={handleAddCustomFont}
            onRemoveCustomFont={handleRemoveCustomFont}
            onChange={handlePatchSettings}
            onPatchTransform={handlePatchTransform}
            onSelectDesign={handleSelectDesign}
            onSelectBg={handleSelectBg}
            onSelectLayer3={handleSelectLayer3}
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
          onDropImage={(url, name) => handleSelectDesign(url, name, true)}
        />
      </div>

      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        designImage={designImage}
        bgImage={bgImage}
        layer3Image={settings.layer3Visible ? layer3Image : null}
        designName={view === 'word' ? settings.wordText || 'word' : designMeta.name}
        view={view}
        settings={settings}
        manualStrokes={manualStrokes}
      />
    </div>
  );
}
