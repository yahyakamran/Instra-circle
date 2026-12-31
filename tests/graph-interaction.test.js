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
  edges(node) {
    return [...this.edgeKeys].filter(([, pair]) => pair.includes(node)).map(([key]) => key);
  }
  forEachEdge(callback) {
    for (const [key, [source, target]] of this.edgeKeys) callback(key, {}, source, target);
  }
}

test('large group hub hover highlights only its direct members and spokes', () => {
  const edges = Array.from({ length: 9 }, (_, index) => [`hub-${index}`, 'group-hub', `person-${index}`]);
  const graph = new TinyGraph(edges);
  const neighborhood = getOneHopNeighborhood(graph, 'group-hub');
  assert.equal(neighborhood.nodes.size, 10);
  assert.equal(neighborhood.edges.size, 9);
  assert.ok(neighborhood.nodes.has('person-8'));
  assert.ok(!neighborhood.nodes.has('unrelated'));
});

test('tiny degree-one profile hover highlights its one group hub and one edge', () => {
  const graph = new TinyGraph([
    ['membership-a', 'group-a', 'tiny-person'],
    ['membership-b', 'group-b', 'another-person']
  ]);
  const neighborhood = getOneHopNeighborhood(graph, 'tiny-person');
  assert.deepEqual([...neighborhood.nodes].sort(), ['group-a', 'tiny-person']);
  assert.deepEqual([...neighborhood.edges], ['membership-a']);
});

test('empty stage or missing node resets to an empty neighborhood', () => {
  const graph = new TinyGraph([['membership', 'group-a', 'person-a']]);
  const neighborhood = getOneHopNeighborhood(graph, null);
  assert.equal(neighborhood.nodes.size, 0);
  assert.equal(neighborhood.edges.size, 0);
});


test('Sigma active state highlights only edges whose two endpoints are active', () => {
  const graph = new TinyGraph([
    ['focus-a', 'focus', 'group-a'],
    ['focus-b', 'focus', 'group-b'],
    ['neighbor-cross-link', 'group-a', 'group-b'],
    ['unrelated', 'other-group', 'other-person']
  ]);
  const neighborhood = getOneHopNeighborhood(graph, 'focus');
  const active = getActiveSubgraph(graph, neighborhood.nodes);
  assert.deepEqual([...active.nodes].sort(), ['focus', 'group-a', 'group-b']);
  assert.deepEqual([...active.edges].sort(), ['focus-a', 'focus-b', 'neighbor-cross-link']);
  assert.ok(!active.edges.has('unrelated'));
});

test('an empty active set clears all node and edge emphasis', () => {
  const graph = new TinyGraph([['edge-a', 'a', 'b']]);
  const active = getActiveSubgraph(graph, null);
  assert.equal(active.nodes.size, 0);
  assert.equal(active.edges.size, 0);
});
