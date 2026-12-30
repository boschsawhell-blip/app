import { useState } from 'react';
import {
  Film,
  Layers,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  BG_MOTION_OPTIONS,
  LAYER3_MOTION_OPTIONS,
  OVERLAY_MOTION_OPTIONS,
  type AnimationConfig,
  type MotionEasing,
  type MotionKeyframe,
  type MotionLoopMode,
} from '../lib/animationEngine';

interface AnimatePanelProps {
  animation: AnimationConfig;
  playheadTime: number; // normalized [0..1]
  animateSource: 'word' | 'studio';
  layer3Visible: boolean;
  isRecording: boolean;
  onChangeSource: (src: 'word' | 'studio') => void;
  onToggleLayer3: (visible: boolean) => void;
  onUpdate: (patch: Partial<AnimationConfig>) => void;
  onTogglePlay: () => void;
  onReset: () => void;
  onAddKeyframe: () => void;
  onUpdateKeyframe: (id: string, patch: Partial<MotionKeyframe>) => void;
  onDeleteKeyframe: (id: string) => void;
  onJumpToTime: (t: number) => void;
  onRecordLoop: () => void;
}

type AnimateTab = 'motion' | 'fx' | 'keyframes';

function AnimSlider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (next: number) => void;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[#2b322e]">{label}</span>
        <span className="font-mono text-[11px] text-[#647068] tabular-nums">{display}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider w-full"
      />
    </div>
  );
}

export function AnimatePanel({
  animation,
  playheadTime,
  animateSource,
  layer3Visible,
  isRecording,
  onChangeSource,
  onToggleLayer3,
  onUpdate,
  onTogglePlay,
  onReset,
  onAddKeyframe,
  onUpdateKeyframe,
  onDeleteKeyframe,
  onJumpToTime,
  onRecordLoop,
}: AnimatePanelProps) {
  const [tab, setTab] = useState<AnimateTab>('motion');

  const loopModes: Array<{ id: MotionLoopMode; label: string }> = [
    { id: 'loop', label: 'Loop' },
    { id: 'ping-pong', label: 'Ping-Pong' },
    { id: 'once', label: 'Once' },
  ];

  const easings: Array<{ id: MotionEasing; label: string }> = [
    { id: 'sine', label: 'Sine' },
    { id: 'ease-in-out', label: 'Ease' },
    { id: 'linear', label: 'Linear' },
    { id: 'bounce', label: 'Bounce' },
    { id: 'step', label: 'Step' },
  ];

  return (
    <aside
      aria-label="Animation studio controls"
      className="order-2 flex w-full shrink-0 flex-col border-t border-[#eaede8] bg-white lg:order-1 lg:h-full lg:w-[348px] lg:overflow-hidden lg:border-t-0 lg:border-r"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-6 pt-5 pb-4">
        <div>
          <h2 className="text-[15px] font-bold tracking-[-0.015em] text-[#141816]">Animate</h2>
          <p className="mt-0.5 text-[11px] text-[#6d7670]">Real-time 60fps canvas motion</p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[#647068] transition-colors hover:bg-[#f2f4f0] hover:text-[#141816]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Reset</span>
        </button>
      </div>

      {/* Play + Record bar */}
      <div className="flex items-center gap-2 border-b border-[#eaede8] px-6 pb-4">
        <button
          type="button"
          onClick={onTogglePlay}
          className={`inline-flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
            animation.playing
              ? 'bg-[#141816] text-white hover:bg-[#232925]'
              : 'bg-[#166534] text-white hover:bg-[#14532d]'
          }`}
        >
          {animation.playing ? (
            <>
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Play loop</span>
            </>
          )}
        </button>
        <button
          type="button"
          disabled={isRecording}
          onClick={onRecordLoop}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-[#d6dbd4] bg-white px-3 text-xs font-semibold text-[#141816] transition-colors hover:bg-[#f2f4f0] disabled:cursor-wait disabled:opacity-60"
        >
          <Film className="h-3.5 w-3.5 text-[#166534]" aria-hidden="true" />
          <span>{isRecording ? 'Recording…' : 'Export WebM'}</span>
        </button>
      </div>

      {/* Sub-tabs */}
      <div className="flex gap-5 border-b border-[#eaede8] px-6" role="tablist" aria-label="Animate sections">
        {(
          [
            { id: 'motion', label: 'Motion' },
            { id: 'fx', label: 'Effects & Loop' },
            { id: 'keyframes', label: `Keyframes${animation.keyframes.length ? ` (${animation.keyframes.length})` : ''}` },
          ] as const
        ).map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`relative py-2.5 text-xs font-semibold transition-colors ${
                active ? 'text-[#141816]' : 'text-[#6c756f] hover:text-[#141816]'
              }`}
            >
              {item.label}
              {active && (
                <span className="absolute right-0 bottom-0 left-0 h-[2px] bg-[#166534]" />
              )}
            </button>
          );
        })}
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 divide-y divide-[#eef1ec] overflow-y-auto overscroll-contain">
        {tab === 'motion' && (
          <>
            {/* Source Toggle */}
            <div className="space-y-2.5 px-6 py-5">
              <p className="text-[12px] font-semibold text-[#2b322e]">Scene source</p>
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#eff1ed] p-1">
                <button
                  type="button"
                  onClick={() => onChangeSource('word')}
                  className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                    animateSource === 'word'
                      ? 'bg-white text-[#141816] shadow-2xs'
                      : 'text-[#5b645f] hover:text-[#141816]'
                  }`}
                >
                  Text Cutout
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSource('studio')}
                  className={`rounded-md py-1.5 text-xs font-semibold transition-colors ${
                    animateSource === 'studio'
                      ? 'bg-white text-[#141816] shadow-2xs'
                      : 'text-[#5b645f] hover:text-[#141816]'
                  }`}
                >
                  Studio Overlay
                </button>
              </div>
            </div>

            {/* Overlay / Text Motion */}
            <div className="space-y-3.5 px-6 py-5">
              <div className="flex items-center justify-between">
                <p className="text-[12px] font-semibold text-[#2b322e]">
                  {animateSource === 'word' ? 'Text motion' : 'Overlay motion'}
                </p>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#166534]">
                  Layer 1
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {OVERLAY_MOTION_OPTIONS.map((opt) => {
                  const active = animation.overlayPreset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdate({ overlayPreset: opt.id, playing: true })}
                      className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                        active
                          ? 'border-[#166534] bg-[#166534] text-white'
                          : 'border-[#dce1d9] bg-white text-[#3f4842] hover:border-[#b4bdb3]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-4 pt-1">
                <AnimSlider
                  label="Speed"
                  value={animation.overlaySpeed}
                  min={0.25}
                  max={3}
                  step={0.05}
                  display={`${animation.overlaySpeed.toFixed(2)}×`}
                  onChange={(v) => onUpdate({ overlaySpeed: v })}
                />
                <AnimSlider
                  label="Intensity"
                  value={animation.overlayIntensity}
                  min={0}
                  max={2}
                  step={0.05}
                  display={`${Math.round(animation.overlayIntensity * 100)}%`}
                  onChange={(v) => onUpdate({ overlayIntensity: v })}
                />
              </div>
            </div>

            {/* Background Motion */}
            <div className="space-y-3.5 px-6 py-5">
              <div className="flex items-center justify-between">
                <p className="text-[12px] font-semibold text-[#2b322e]">Background motion</p>
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#6d7670]">
                  Layer 2
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {BG_MOTION_OPTIONS.map((opt) => {
                  const active = animation.bgPreset === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onUpdate({ bgPreset: opt.id, playing: true })}
                      className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                        active
                          ? 'border-[#166534] bg-[#166534] text-white'
                          : 'border-[#dce1d9] bg-white text-[#3f4842] hover:border-[#b4bdb3]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-4 pt-1">
                <AnimSlider
                  label="Speed"
                  value={animation.bgSpeed}
                  min={0.25}
                  max={3}
                  step={0.05}
                  display={`${animation.bgSpeed.toFixed(2)}×`}
                  onChange={(v) => onUpdate({ bgSpeed: v })}
                />
                <AnimSlider
                  label="Intensity"
                  value={animation.bgIntensity}
                  min={0}
                  max={2}
                  step={0.05}
                  display={`${Math.round(animation.bgIntensity * 100)}%`}
                  onChange={(v) => onUpdate({ bgIntensity: v })}
                />
              </div>
            </div>

            {/* Layer 3 Motion */}
            <div className="space-y-3.5 px-6 py-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-[#166534]" aria-hidden="true" />
                  <p className="text-[12px] font-semibold text-[#2b322e]">Layer 3 motion</p>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleLayer3(!layer3Visible)}
                  className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                    layer3Visible
                      ? 'bg-[#eef5ef] text-[#166534]'
                      : 'bg-[#eff1ed] text-[#5b645f] hover:text-[#141816]'
                  }`}
                >
                  {layer3Visible ? 'Active' : 'Enable'}
                </button>
              </div>
              <div className={`space-y-3 ${layer3Visible ? '' : 'opacity-50'}`}>
                <div className="grid grid-cols-3 gap-1.5">
                  {LAYER3_MOTION_OPTIONS.map((opt) => {
                    const active = animation.layer3Preset === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          if (!layer3Visible) onToggleLayer3(true);
                          onUpdate({ layer3Preset: opt.id, playing: true });
                        }}
                        className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                          active
                            ? 'border-[#166534] bg-[#166534] text-white'
                            : 'border-[#dce1d9] bg-white text-[#3f4842] hover:border-[#b4bdb3]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <AnimSlider
                    label="Speed"
                    value={animation.layer3Speed}
                    min={0.25}
                    max={3}
                    step={0.05}
                    display={`${animation.layer3Speed.toFixed(2)}×`}
                    onChange={(v) => onUpdate({ layer3Speed: v })}
                  />
                  <AnimSlider
                    label="Intensity"
                    value={animation.layer3Intensity}
                    min={0}
                    max={2}
                    step={0.05}
                    display={`${Math.round(animation.layer3Intensity * 100)}%`}
                    onChange={(v) => onUpdate({ layer3Intensity: v })}
                  />
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'fx' && (
          <>
            <div className="space-y-4 px-6 py-5">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[#166534]" aria-hidden="true" />
                <p className="text-[12px] font-semibold text-[#2b322e]">Reactive modulation</p>
              </div>
              <AnimSlider
                label="Hue wave"
                value={animation.fxHuePulse}
                min={0}
                max={1}
                step={0.02}
                display={`${Math.round(animation.fxHuePulse * 100)}%`}
                onChange={(v) => onUpdate({ fxHuePulse: v })}
              />
              <AnimSlider
                label="Opacity pulse"
                value={animation.fxOpacityPulse}
                min={0}
                max={1}
                step={0.02}
                display={`${Math.round(animation.fxOpacityPulse * 100)}%`}
                onChange={(v) => onUpdate({ fxOpacityPulse: v })}
              />
              <AnimSlider
                label="Chromatic prism"
                value={animation.fxChromaticPulse}
                min={0}
                max={1}
                step={0.02}
                display={`${Math.round(animation.fxChromaticPulse * 100)}%`}
                onChange={(v) => onUpdate({ fxChromaticPulse: v })}
              />
              <AnimSlider
                label="Beat scale pop"
                value={animation.fxScalePop}
                min={0}
                max={1}
                step={0.02}
                display={`${Math.round(animation.fxScalePop * 100)}%`}
                onChange={(v) => onUpdate({ fxScalePop: v })}
              />
              <AnimSlider
                label="Motion trail"
                value={animation.fxMotionTrail}
                min={0}
                max={0.85}
                step={0.02}
                display={`${Math.round(animation.fxMotionTrail * 100)}%`}
                onChange={(v) => onUpdate({ fxMotionTrail: v })}
              />
            </div>

            <div className="space-y-4 px-6 py-5">
              <p className="text-[12px] font-semibold text-[#2b322e]">Timing & loop</p>
              <AnimSlider
                label="Loop duration"
                value={animation.duration}
                min={1}
                max={12}
                step={0.5}
                display={`${animation.duration.toFixed(1)}s`}
                onChange={(v) => onUpdate({ duration: v })}
              />
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#525b56]">Playback mode</p>
                <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#eff1ed] p-1">
                  {loopModes.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onUpdate({ loopMode: m.id })}
                      className={`rounded-md py-1.5 text-[11px] font-semibold transition-colors ${
                        animation.loopMode === m.id
                          ? 'bg-white text-[#141816] shadow-2xs'
                          : 'text-[#5b645f] hover:text-[#141816]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[#525b56]">Keyframe easing</p>
                <div className="grid grid-cols-5 gap-1">
                  {easings.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => onUpdate({ easing: e.id })}
                      className={`rounded-md border py-1 text-[10px] font-semibold transition-colors ${
                        animation.easing === e.id
                          ? 'border-[#166534] bg-[#166534] text-white'
                          : 'border-[#dce1d9] bg-white text-[#525b56] hover:border-[#b4bdb3]'
                      }`}
                    >
                      {e.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {tab === 'keyframes' && (
          <div className="space-y-4 px-6 py-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[12px] font-semibold text-[#2b322e]">Custom keyframes</p>
                <p className="text-[11px] text-[#6d7670]">
                  Playhead at {(playheadTime * animation.duration).toFixed(2)}s
                </p>
              </div>
              <button
                type="button"
                onClick={onAddKeyframe}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#166534] px-2.5 text-[11px] font-semibold text-white hover:bg-[#14532d]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add</span>
              </button>
            </div>

            {animation.keyframes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#d4dad2] bg-[#fafbf9] px-4 py-7 text-center">
                <p className="text-xs font-medium text-[#3f4842]">No keyframes yet</p>
                <p className="mt-1 text-[11px] text-[#6d7670]">
                  Scrub the timeline below the canvas and drop keyframes to choreograph custom motion paths.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {[...animation.keyframes]
                  .sort((a, b) => a.time - b.time)
                  .map((kf, idx) => (
                    <div
                      key={kf.id}
                      className="space-y-3 rounded-xl border border-[#e0e5dd] bg-[#fafbf9] p-3.5"
                    >
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => onJumpToTime(kf.time)}
                          className="font-mono text-[11px] font-bold text-[#166534] hover:underline"
                        >
                          KF {idx + 1} · {(kf.time * animation.duration).toFixed(2)}s
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete keyframe ${idx + 1}`}
                          onClick={() => onDeleteKeyframe(kf.id)}
                          className="rounded p-1 text-[#8b948e] hover:bg-[#fee2e2] hover:text-[#b91c1c]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <AnimSlider
                          label="Offset X"
                          value={kf.x}
                          min={-0.35}
                          max={0.35}
                          step={0.01}
                          display={`${Math.round(kf.x * 100)}%`}
                          onChange={(v) => onUpdateKeyframe(kf.id, { x: v })}
                        />
                        <AnimSlider
                          label="Offset Y"
                          value={kf.y}
                          min={-0.35}
                          max={0.35}
                          step={0.01}
                          display={`${Math.round(kf.y * 100)}%`}
                          onChange={(v) => onUpdateKeyframe(kf.id, { y: v })}
                        />
                        <AnimSlider
                          label="Scale"
                          value={kf.scale}
                          min={0.4}
                          max={2}
                          step={0.05}
                          display={`${Math.round(kf.scale * 100)}%`}
                          onChange={(v) => onUpdateKeyframe(kf.id, { scale: v })}
                        />
                        <AnimSlider
                          label="Rotate"
                          value={kf.rotation}
                          min={-180}
                          max={180}
                          step={5}
                          display={`${kf.rotation}°`}
                          onChange={(v) => onUpdateKeyframe(kf.id, { rotation: v })}
                        />
                        <AnimSlider
                          label="Opacity"
                          value={kf.opacity}
                          min={0.1}
                          max={1}
                          step={0.05}
                          display={`${Math.round(kf.opacity * 100)}%`}
                          onChange={(v) => onUpdateKeyframe(kf.id, { opacity: v })}
                        />
                        <AnimSlider
                          label="Hue"
                          value={kf.hueShift}
                          min={-180}
                          max={180}
                          step={5}
                          display={`${kf.hueShift}°`}
                          onChange={(v) => onUpdateKeyframe(kf.id, { hueShift: v })}
                        />
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
