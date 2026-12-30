import type { FillFitMode } from './types';

export type MediaKind = 'image' | 'gif' | 'video';
export type LayerSlot = 'background' | 'layer3';

export interface StackLayer {
  id: string;
  name: string;
  url: string;
  mediaKind: MediaKind;
  slot: LayerSlot;
  visible: boolean;
  fit: FillFitMode;
  scale: number;
  offsetX: number;
  offsetY: number;
  opacity: number;
  width: number;
  height: number;
  isCustom?: boolean;
}

export interface SliceRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function detectMediaKind(fileNameOrMime: string, url?: string): MediaKind {
  const probe = `${fileNameOrMime} ${url ?? ''}`.toLowerCase();
  if (
    probe.includes('video/') ||
    /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/.test(probe) ||
    probe.startsWith('data:video/')
  ) {
    return 'video';
  }
  if (
    probe.includes('image/gif') ||
    /\.gif(\?|#|$)/.test(probe) ||
    probe.startsWith('data:image/gif')
  ) {
    return 'gif';
  }
  return 'image';
}

/**
 * Divide a canvas area into N equal left-to-right vertical slices with zero gaps or rounding overflow.
 * Top-to-bottom order in the layer panel maps directly to left-to-right order on canvas.
 */
export function computeSplitSlices(count: number, width: number, height: number): SliceRect[] {
  const safeCount = Math.max(1, Math.floor(count));
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const slices: SliceRect[] = [];

  for (let i = 0; i < safeCount; i++) {
    const x0 = Math.round((i * safeW) / safeCount);
    const x1 = Math.round(((i + 1) * safeW) / safeCount);
    slices.push({ x: x0, y: 0, w: Math.max(1, x1 - x0), h: safeH });
  }
  return slices;
}

/**
 * Reorder layers when dragged in the Layers panel.
 * Dropping a layer onto a layer in a different slot moves it into that slot at the target position.
 */
export function reorderStackLayers(
  layers: StackLayer[],
  draggedId: string,
  targetId: string,
  position: 'before' | 'after' = 'before'
): StackLayer[] {
  if (draggedId === targetId) return layers;
  const fromIdx = layers.findIndex((l) => l.id === draggedId);
  const targetIdx = layers.findIndex((l) => l.id === targetId);
  if (fromIdx === -1 || targetIdx === -1) return layers;

  const targetSlot = layers[targetIdx].slot;
  const next = [...layers];
  const [moved] = next.splice(fromIdx, 1);
  const updatedMoved: StackLayer = { ...moved, slot: targetSlot };

  const newTargetIdx = next.findIndex((l) => l.id === targetId);
  const insertAt = position === 'after' ? newTargetIdx + 1 : newTargetIdx;
  next.splice(insertAt, 0, updatedMoved);
  return next;
}

/**
 * Compute N equal left-to-right slices across a specific horizontal span [xStart..xEnd]
 * (e.g., the text/shape cutout bounds for Layer 3 Inside, or full canvas [0..width] for Background / Around).
 */
export function computeBoundedSlices(
  count: number,
  xStart: number,
  xEnd: number,
  canvasH: number
): SliceRect[] {
  const safeCount = Math.max(1, Math.floor(count));
  const left = Math.round(xStart);
  const span = Math.max(safeCount, Math.round(xEnd - xStart));
  const safeH = Math.max(1, Math.round(canvasH));
  const slices: SliceRect[] = [];

  for (let i = 0; i < safeCount; i++) {
    const x0 = left + Math.round((i * span) / safeCount);
    const x1 = left + Math.round(((i + 1) * span) / safeCount);
    slices.push({ x: x0, y: 0, w: Math.max(1, x1 - x0), h: safeH });
  }
  return slices;
}

/** Move a layer up or down by one slot within the full list, swapping slots when crossing a boundary. */
export function stepStackLayer(
  layers: StackLayer[],
  layerId: string,
  direction: 'up' | 'down'
): StackLayer[] {
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx === -1) return layers;
  const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
  if (swapIdx < 0 || swapIdx >= layers.length) return layers;
  const next = [...layers];
  const moved = next[idx];
  const neighbor = next[swapIdx];
  next[idx] = { ...neighbor, slot: moved.slot };
  next[swapIdx] = { ...moved, slot: neighbor.slot };
  return next;
}

/** Move a layer into a specific slot (used by slot header drop zones and quick slot buttons). */
export function moveStackLayerToSlot(
  layers: StackLayer[],
  layerId: string,
  targetSlot: LayerSlot,
  position: 'start' | 'end' = 'end'
): StackLayer[] {
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx === -1) return layers;
  const next = [...layers];
  const [moved] = next.splice(idx, 1);
  const updated: StackLayer = { ...moved, slot: targetSlot };
  if (position === 'start') {
    const firstInSlot = next.findIndex((l) => l.slot === targetSlot);
    if (firstInSlot === -1) {
      if (targetSlot === 'background') next.unshift(updated);
      else next.push(updated);
    } else {
      next.splice(firstInSlot, 0, updated);
    }
  } else {
    let lastInSlot = -1;
    for (let i = 0; i < next.length; i++) {
      if (next[i].slot === targetSlot) lastInSlot = i;
    }
    if (lastInSlot === -1) {
      if (targetSlot === 'background') next.unshift(updated);
      else next.push(updated);
    } else {
      next.splice(lastInSlot + 1, 0, updated);
    }
  }
  return next;
}

export function getLayersForSlot(layers: StackLayer[], slot: LayerSlot): StackLayer[] {
  return layers.filter((l) => l.slot === slot);
}

export function getVisibleLayersForSlot(layers: StackLayer[], slot: LayerSlot): StackLayer[] {
  return layers.filter((l) => l.slot === slot && l.visible);
}

/**
 * Resolve final working canvas dimensions while respecting explicit user resize dimensions
 * so applying a square pattern/shape preset never shrinks or squashes the original canvas.
 */
export function resolveCanvasDimensions(
  fallbackW: number,
  fallbackH: number,
  customW: number,
  customH: number,
  maxWorkingSide = 960
): { width: number; height: number; naturalWidth: number; naturalHeight: number } {
  const natW = Math.max(16, Math.round(customW > 0 ? customW : fallbackW || 738));
  const natH = Math.max(16, Math.round(customH > 0 ? customH : fallbackH || 414));
  const largest = Math.max(natW, natH);
  if (largest <= maxWorkingSide) {
    return { width: natW, height: natH, naturalWidth: natW, naturalHeight: natH };
  }
  const scale = maxWorkingSide / largest;
  return {
    width: Math.max(16, Math.round(natW * scale)),
    height: Math.max(16, Math.round(natH * scale)),
    naturalWidth: natW,
    naturalHeight: natH,
  };
}
