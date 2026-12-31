/**
 * Return exactly the hovered node's closed 1-hop neighborhood and its incident
 * edges. Kept as a small pure helper so hover behavior can be regression-tested
 * independently of WebGL rendering.
 */
export function getOneHopNeighborhood(graph, focusNode) {
  if (!focusNode || !graph.hasNode(focusNode)) {
    return { nodes: new Set(), edges: new Set() };
  }

  const nodes = new Set([focusNode, ...graph.neighbors(focusNode)]);
  const edges = new Set(graph.edges(focusNode));
  return { nodes, edges };
}


/**
 * Build the active portion of the graph using Sigma's v4 state pattern.
 * Edges stay active only when both endpoints belong to the active node set,
 * matching the embedded SNA neighborhood-highlighting behavior.
 */
export function getActiveSubgraph(graph, activeNodes) {
  const nodes = new Set(activeNodes || []);
  const edges = new Set();

  if (nodes.size) {
    graph.forEachEdge((edge, _attributes, source, target) => {
      if (nodes.has(source) && nodes.has(target)) edges.add(edge);
    });
  }

  return { nodes, edges };
}
