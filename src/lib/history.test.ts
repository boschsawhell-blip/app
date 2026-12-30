import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  undoHistory,
} from './history';

test('createHistory initializes empty past and future', () => {
  const h = createHistory(10);
  assert.equal(h.present, 10);
  assert.equal(canUndo(h), false);
  assert.equal(canRedo(h), false);
});

test('pushHistory, undoHistory, and redoHistory round-trip cleanly', () => {
  let h = createHistory(1);
  h = pushHistory(h, 2, 1000, { forceNewStep: true });
  h = pushHistory(h, 3, 2000, { forceNewStep: true });

  assert.equal(h.present, 3);
  assert.equal(canUndo(h), true);
  assert.equal(canRedo(h), false);

  h = undoHistory(h);
  assert.equal(h.present, 2);
  assert.equal(canRedo(h), true);

  h = undoHistory(h);
  assert.equal(h.present, 1);
  assert.equal(canUndo(h), false);

  h = redoHistory(h);
  assert.equal(h.present, 2);
  h = redoHistory(h);
  assert.equal(h.present, 3);
  assert.equal(canRedo(h), false);
});

test('pushHistory coalesces rapid slider drags into a single undo step', () => {
  let h = createHistory(0);
  h = pushHistory(h, 10, 1000);
  h = pushHistory(h, 25, 1100);
  h = pushHistory(h, 50, 1200);
  h = pushHistory(h, 75, 1300);

  assert.equal(h.present, 75);
  assert.equal(h.past.length, 1);
  assert.equal(h.past[0], 0);

  h = undoHistory(h);
  assert.equal(h.present, 0);
});

test('new push after undo clears redo branch', () => {
  let h = createHistory('a');
  h = pushHistory(h, 'b', 1000, { forceNewStep: true });
  h = undoHistory(h);
  assert.equal(canRedo(h), true);

  h = pushHistory(h, 'c', 3000, { forceNewStep: true });
  assert.equal(canRedo(h), false);
  assert.equal(h.present, 'c');
  assert.deepEqual(h.past, ['a']);
});

test('pushHistory respects maxLength cap', () => {
  let h = createHistory(0);
  for (let i = 1; i <= 10; i++) {
    h = pushHistory(h, i, i * 1000, { maxLength: 4, forceNewStep: true });
  }
  assert.equal(h.past.length, 4);
  assert.equal(h.present, 10);
  assert.deepEqual(h.past, [6, 7, 8, 9]);
});
