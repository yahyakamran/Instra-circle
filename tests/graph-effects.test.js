import test from 'node:test';
import assert from 'node:assert/strict';
import { drawLabels, fisheye, toBaseRadius } from '../src/graphEffects.js';
import { pullOffsets, restControls } from '../src/looseEdges.js';

const cursor = { x: 100, y: 100 };
const near = (actual, expected, tolerance = 1e-3) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);

test('node sizes map onto 0.5–5 px', () => {
  assert.equal(toBaseRadius(1.65, 1.65, 7.6), 0.5);
  assert.equal(toBaseRadius(7.6, 1.65, 7.6), 5);
  assert.equal(toBaseRadius(3, 3, 3), 2.75);
});

test('lens is a damped fisheye that fades out at 140 px', () => {
  const lens = fisheye({ x: 150, y: 100 }, cursor);
  const f = (Math.E ** 2 / (Math.E ** 2 - 1)) * 140 * (1 - Math.exp(-100 / 140));
  near(lens.x, 100 + 50 * (1 + 0.75 * (f / 50 - 1) * 0.25));
  near(lens.scale, 1 + (f / 50 - 1) * 0.5);
  near(fisheye({ x: 239.999, y: 100 }, cursor).x, 239.999, 0.01);
  assert.equal(fisheye({ x: 240, y: 100 }, cursor), null);
  assert.equal(fisheye({ x: 150, y: 100 }, null), null);
});

test('a node exactly under the cursor grows but stays put', () => {
  const lens = fisheye({ x: 100, y: 100 }, cursor);
  assert.deepEqual([lens.x, lens.y], [100, 100]);
  near(lens.scale, 1 + 1.313 * 0.5);
});

test('a hovered line bends more on the side under the cursor', () => {
  const a = { x: 0, y: 0 };
  const b = { x: 300, y: 0 };
  const [c1, c2] = restControls(a, b, 0.1);
  const size = ([x1, y1, x2, y2]) => [Math.hypot(x1, y1), Math.hypot(x2, y2)];
  const [nearA, farB] = size(pullOffsets(a, c1, c2, b, { x: 70, y: 60 }));
  assert.ok(nearA > farB * 3);
  const [farA, nearB] = size(pullOffsets(a, c1, c2, b, { x: 230, y: 60 }));
  assert.ok(nearB > farA * 3);
  assert.deepEqual(pullOffsets(a, c1, c2, b, { x: 150, y: 400 }), [0, 0, 0, 0]);
});

test('overlapping names are skipped, earlier ones win', () => {
  const drawn = [];
  const context = { measureText: text => ({ width: text.length * 7 }), fillText: text => drawn.push(text) };
  drawLabels(context, [
    { x: 0, y: 0, radius: 2, name: 'first' },
    { x: 10, y: 5, radius: 2, name: 'covered' },
    { x: 0, y: 50, radius: 2, name: 'clear' }
  ]);
  assert.deepEqual(drawn, ['first', 'clear']);
});
