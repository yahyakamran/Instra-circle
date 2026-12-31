import test from 'node:test';
import assert from 'node:assert/strict';
import { getOneHopNeighborhood, getActiveSubgraph } from '../src/graphInteraction.js';

class TinyGraph {
  constructor(edges) {
    this.adjacency = new Map();
    this.edgeKeys = new Map();
    for (const [key, left, right] of edges) {
      if (!this.adjacency.has(left)) this.adjacency.set(left, new Set());
      if (!this.adjacency.has(right)) this.adjacency.set(right, new Set());
      this.adjacency.get(left).add(right);
      this.adjacency.get(right).add(left);
      this.edgeKeys.set(key, [left, right]);
    }
  }
  hasNode(node) { return this.adjacency.has(node); }
  neighbors(node) { return [...(this.adjacency.get(node) || [])]; }
  edges(node) { return [...this.edgeKeys].filter(([, pair]) => pair.includes(node)).map(([key]) => key); }
  forEachEdge(callback) { for (const [key, [source, target]] of this.edgeKeys) callback(key, {}, source, target); }
}

test('hover neighborhood is exactly one hop around the focused item', () => {
  const graph = new TinyGraph([
    ['a', 'user', 'group-a'],
    ['b', 'user', 'group-b'],
    ['c', 'group-a', 'other-person']
  ]);
  const result = getOneHopNeighborhood(graph, 'user');
  assert.deepEqual([...result.nodes].sort(), ['group-a', 'group-b', 'user']);
  assert.deepEqual([...result.edges].sort(), ['a', 'b']);
});

test('active graph includes all links between highlighted neighbors', () => {
  const graph = new TinyGraph([
    ['a', 'focus', 'group-a'],
    ['b', 'focus', 'group-b'],
    ['between-neighbors', 'group-a', 'group-b'],
    ['outside', 'isolated-group', 'isolated-person']
  ]);
  const active = getActiveSubgraph(graph, getOneHopNeighborhood(graph, 'focus').nodes);
  assert.deepEqual([...active.edges].sort(), ['a', 'b', 'between-neighbors']);
  assert.ok(!active.edges.has('outside'));
});

test('empty graph state clears all hover emphasis', () => {
  const graph = new TinyGraph([['edge', 'a', 'b']]);
  const active = getActiveSubgraph(graph, null);
  assert.equal(active.nodes.size, 0);
  assert.equal(active.edges.size, 0);
});
