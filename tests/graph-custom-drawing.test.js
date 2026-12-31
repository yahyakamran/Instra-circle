import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FISHEYE_ZERO_DISTANCE_RATIO,
  mapNodeRadiiToRange,
  projectFisheyePoint,
  shouldDrawNormalLabel,
  pickVisibleNode,
  drawHoverLabelPill
} from '../src/graphPresentation.js';
import { getOneHopNeighborhood } from '../src/graphInteraction.js';

class MiniGraph {
  constructor(edges = [], isolated = []) {
    this.adj = new Map(isolated.map(id => [id, new Set()]));
    this.edgeMap = new Map();
    for (const [key, source, target] of edges) {
      if (!this.adj.has(source)) this.adj.set(source, new Set());
      if (!this.adj.has(target)) this.adj.set(target, new Set());
      this.adj.get(source).add(target);
      this.adj.get(target).add(source);
      this.edgeMap.set(key, [source, target]);
    }
  }
  hasNode(id) { return this.adj.has(id); }
  neighbors(id) { return [...(this.adj.get(id) || [])]; }
  edges(id) { return [...this.edgeMap].filter(([, ends]) => ends.includes(id)).map(([key]) => key); }
}

test('node radii map endpoints to 0.5 and 5 pixels while preserving order', () => {
  assert.deepEqual(mapNodeRadiiToRange([2, 4, 6]), [0.5, 2.75, 5]);
  assert.deepEqual(mapNodeRadiiToRange([7, 7]), [2.75, 2.75]);
  assert.deepEqual(mapNodeRadiiToRange([]), []);
});

test('fisheye keeps the node at the cursor in place and uses ratio 2.313', () => {
  const point = { x: 30, y: 40 };
  const projected = projectFisheyePoint(point, point);
  assert.equal(projected.x, 30);
  assert.equal(projected.y, 40);
  assert.equal(projected.ratio, FISHEYE_ZERO_DISTANCE_RATIO);
  assert.equal(projected.radiusScale, FISHEYE_ZERO_DISTANCE_RATIO);
});

test('fisheye uses the specified exponential projection inside 200px', () => {
  const point = { x: 50, y: 0 };
  const cursor = { x: 0, y: 0 };
  const projected = projectFisheyePoint(point, cursor);
  const expectedRatio = (Math.E ** 2 / (Math.E ** 2 - 1)) * 200 * (1 - Math.exp(-0.5)) / 50;
  const expectedFactor = 0.75 * expectedRatio + 0.25;
  assert.ok(Math.abs(projected.ratio - expectedRatio) < 1e-12);
  assert.ok(Math.abs(projected.x - 50 * expectedFactor) < 1e-12);
  assert.equal(projected.y, 0);
});

test('fisheye leaves nodes at and beyond 200px unchanged', () => {
  assert.deepEqual(projectFisheyePoint({ x: 200, y: 0 }, { x: 0, y: 0 }), {
    x: 200, y: 0, radiusScale: 1, ratio: 1, distance: 200
  });
  assert.equal(projectFisheyePoint({ x: 250, y: 0 }, { x: 0, y: 0 }).x, 250);
});

test('normal labels appear only when the rendered radius is at least six pixels', () => {
  assert.equal(shouldDrawNormalLabel(5.99), false);
  assert.equal(shouldDrawNormalLabel(6), true);
  assert.equal(shouldDrawNormalLabel(20), true);
});

test('hovering a disconnected node still highlights that node itself', () => {
  const graph = new MiniGraph([], ['isolated']);
  const result = getOneHopNeighborhood(graph, 'isolated');
  assert.deepEqual([...result.nodes], ['isolated']);
  assert.deepEqual([...result.edges], []);
});

test('hovering a node highlights direct neighbors, not two-hop neighbors', () => {
  const graph = new MiniGraph([
    ['a', 'focus', 'group'],
    ['b', 'group', 'person-2']
  ]);
  const result = getOneHopNeighborhood(graph, 'focus');
  assert.deepEqual([...result.nodes].sort(), ['focus', 'group']);
  assert.deepEqual([...result.edges], ['a']);
});

test('visible-position picking works for a large node at its current drawn location', async () => {
  const picked = pickVisibleNode([
    { id: 'large', x: 120, y: 80, radius: 5 },
    { id: 'other', x: 300, y: 200, radius: 1 }
  ], { x: 120, y: 80 });
  assert.equal(picked, 'large');
});

test('tiny nodes receive a 22px hover hit area after pan and zoom coordinate conversion', async () => {
  const visibleAfterCameraMove = [{ id: 'tiny', x: 612, y: 248, radius: 0.5 }];
  assert.equal(pickVisibleNode(visibleAfterCameraMove, { x: 633, y: 248 }), 'tiny');
  assert.equal(pickVisibleNode(visibleAfterCameraMove, { x: 635, y: 248 }), null);
});

test('hover label pill uses the exact 18px geometry and text anchor', async () => {
  const calls = [];
  const context = {
    save() {}, restore() {}, beginPath() {}, closePath() {}, fill() {},
    moveTo(...args) { calls.push(['moveTo', ...args]); },
    lineTo(...args) { calls.push(['lineTo', ...args]); },
    arcTo(...args) { calls.push(['arcTo', ...args]); },
    measureText(text) { return { width: text.length * 10 }; },
    set font(value) { this._font = value; },
    set textBaseline(value) { this._baseline = value; },
    set textAlign(value) { this._align = value; }
  };
  const geometry = drawHoverLabelPill(context, { x: 100, y: 70, radius: 2, text: 'Test' });
  assert.deepEqual(geometry, {
    left: 91,
    top: 61,
    width: 54,
    height: 18,
    right: 145,
    baselineY: 74,
    textX: 103
  });
  assert.equal(calls[0][0], 'moveTo');
  assert.equal(context.shadowColor, '#000');
  assert.equal(context.shadowBlur, 4);
  assert.equal(context.shadowOffsetX, 0);
  assert.equal(context.shadowOffsetY, 0);
  assert.deepEqual(calls.slice(1, 3), [
    ['lineTo', 145, 61],
    ['lineTo', 145, 79]
  ]);
});
