export interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
  lastPushAt: number;
}

const DEFAULT_MAX_HISTORY = 60;
const COALESCE_WINDOW_MS = 450;

export function createHistory<T>(initial: T): HistoryState<T> {
  return {
    past: [],
    present: initial,
    future: [],
    lastPushAt: 0,
  };
}

/**
 * Push a new snapshot into history.
 * Rapid consecutive updates (e.g. dragging a slider) within `coalesceMs` coalesce
 * into a single Undo step so one Undo click cleanly reverts the whole drag.
 */
export function pushHistory<T>(
  state: HistoryState<T>,
  next: T,
  now = Date.now(),
  options?: { maxLength?: number; coalesceMs?: number; forceNewStep?: boolean }
): HistoryState<T> {
  if (Object.is(state.present, next)) {
    return state;
  }

  const maxLength = options?.maxLength ?? DEFAULT_MAX_HISTORY;
  const coalesceMs = options?.coalesceMs ?? COALESCE_WINDOW_MS;
  const shouldCoalesce =
    !options?.forceNewStep &&
    state.past.length > 0 &&
    state.lastPushAt > 0 &&
    now - state.lastPushAt < coalesceMs;

  if (shouldCoalesce) {
    return {
      past: state.past,
      present: next,
      future: [],
      lastPushAt: now,
    };
  }

  const nextPast =
    state.past.length >= maxLength
      ? [...state.past.slice(state.past.length - maxLength + 1), state.present]
      : [...state.past, state.present];

  return {
    past: nextPast,
    present: next,
    future: [],
    lastPushAt: now,
  };
}

export function undoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.past.length === 0) return state;
  const previous = state.past[state.past.length - 1];
  return {
    past: state.past.slice(0, -1),
    present: previous,
    future: [state.present, ...state.future],
    lastPushAt: 0,
  };
}

export function redoHistory<T>(state: HistoryState<T>): HistoryState<T> {
  if (state.future.length === 0) return state;
  const next = state.future[0];
  return {
    past: [...state.past, state.present],
    present: next,
    future: state.future.slice(1),
    lastPushAt: 0,
  };
}

export function canUndo<T>(state: HistoryState<T>): boolean {
  return state.past.length > 0;
}

export function canRedo<T>(state: HistoryState<T>): boolean {
  return state.future.length > 0;
}
