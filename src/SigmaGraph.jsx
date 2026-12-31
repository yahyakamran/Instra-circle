import React, { useEffect, useMemo, useRef } from 'react';
import Graph from 'graphology';
import Sigma from 'sigma';
import forceAtlas2 from 'graphology-layout-forceatlas2';
import { layerGradient, pathCurved } from 'sigma/rendering';
import { getOneHopNeighborhood, getActiveSubgraph } from './graphInteraction.js';
import { LABEL_MIN_RADIUS, MAX_ZOOM, drawHighlight, drawLabels, fisheye, toBaseRadius } from './graphEffects.js';
import { buildMembershipEdgeLabel, buildNodeLabels } from './graphLabels.js';
import { createLooseEdges } from './looseEdges.js';

const OUTLIER_DEGREE_LIMIT = 75;
const UNLINKED_RADIUS = 1.6;
const normalize = value => String(value ?? '').trim().replace(/^@/, '').toLocaleLowerCase();

function hash(value) {
  let result = 2166136261;
  for (const char of String(value)) {
    result ^= char.charCodeAt(0);
    result = Math.imul(result, 16777619);
  }
  return result >>> 0;
}

function seededUnit(value) {
  return hash(value) / 4294967295;
}

function degreeColor(degree) {
  if (degree <= 1) return '#76baff';
  if (degree <= 3) return '#ffe5a3';
  if (degree <= 8) return '#ffad67';
  return '#ff6258';
}

function createGraph(nodes, relationships, hiddenTypes, showUnlinked, onLog) {
  const graph = new Graph({ type: 'undirected', multi: false, allowSelfLoops: false });
  const aliases = new Map();
  const suppressedAliases = new Set();
  const relationshipById = new Map();

  for (const relationship of relationships) {
    const target = typeof relationship.target === 'object' ? relationship.target.id : relationship.target;
    if (target) relationshipById.set(String(target), relationship);
  }

  for (const node of nodes) {
    if (node.type !== 'person') continue;
    const relationship = relationshipById.get(String(node.id));
    if (relationship?.type && hiddenTypes.has(relationship.type)) {
      [node.id, node.username, node.name, node.label, ...(node.aliases || [])]
        .map(normalize).filter(Boolean).forEach(alias => suppressedAliases.add(alias));
    }
  }

  const addNode = (node, synthetic = false) => {
    const id = String(node.id);
    if (!id || graph.hasNode(id)) return id;
    const isGroup = node.type === 'group';
    const isSelf = node.type === 'self';
    const relationship = relationshipById.get(id);
    const relationshipType = relationship?.type || '';
    const label = String(node.label || node.name || id).slice(0, 54);
    const detail = {
      ...node,
      synthetic,
      relationshipType,
      relationshipReason: relationship?.reason || '',
      relationshipStats: relationship?.stats || {},
      pending: Boolean(relationship?.pending),
      celebrityRank: relationship?.celebrityRank || null,
      celebrityScore: relationship?.celebrityScore || null,
      inInstagramCloseFriendsList: Boolean(relationship?.inInstagramCloseFriendsList),
      groups: Array.isArray(node.groups) ? [...node.groups] : []
    };
    const labels = buildNodeLabels(detail, relationship, 0);

    // Start from a small deterministic cloud, not a circle or hand-built ring.
    // ForceAtlas2 alone determines the final position from real membership edges.
    const x = (seededUnit(`${id}:x`) - 0.5) * 2.4;
    const y = (seededUnit(`${id}:y`) - 0.5) * 2.4;
    graph.addNode(id, {
      label: isSelf ? (labels.baseLabel || 'You') : (labels.hoverLabel || labels.baseLabel || label),
      baseLabel: labels.baseLabel || label,
      hoverLabel: labels.hoverLabel || label,
      // What the canvas draws: just the name, without relationship or group context.
      name: isSelf ? 'You' : String(node.name || node.label || id),
      labelColor: labels.labelColor,
      labelSize: labels.labelSize,
      x,
      y,
      size: isGroup ? 4.5 : 2,
      color: isGroup ? '#74e5d1' : degreeColor(0),
      kind: isGroup ? 'group' : isSelf ? 'self' : 'person',
      degree: 0,
      detail: { ...detail, graphContextLabel: labels.contextLabel, graphAccessibleLabel: labels.accessibleLabel },
      synthetic,
      relationshipType
    });

    [node.username, node.name, node.label, node.id, ...(node.aliases || [])].forEach(alias => {
      const key = normalize(alias);
      if (key && !aliases.has(key)) aliases.set(key, id);
    });
    return id;
  };

  // Keep the profile records in memory until group membership has been applied.
  // Isolated profiles are dropped below unless the user explicitly reveals them.
  for (const node of nodes) {
    if (node.type === 'group' && hiddenTypes.has('Bethak')) continue;
    if (node.type === 'person') {
      const relationship = relationshipById.get(String(node.id));
      if (relationship?.type && hiddenTypes.has(relationship.type)) continue;
    }
    addNode(node);
  }

  const groups = nodes.filter(node => node.type === 'group' && graph.hasNode(String(node.id)));
  const groupsById = new Map(groups.map(group => [String(group.id), group]));

  const addMembership = (groupId, personId, groupName) => {
    if (!graph.hasNode(groupId) || !graph.hasNode(personId) || graph.hasEdge(groupId, personId)) return;
    const key = `bethak:${hash(`${groupId}|${personId}`).toString(36)}`;
    const group = groupsById.get(groupId);
    const edgeLabel = buildMembershipEdgeLabel(groupName, group?.active !== false);
    graph.addUndirectedEdgeWithKey(key, groupId, personId, {
      type: 'Bethak',
      ...edgeLabel,
      color: edgeLabel.color,
      size: 0.54,
      path: 'curved',
      curvature: ((hash(key) % 1000) / 1000 - 0.5) * 0.24
    });
  };

  for (const group of groups) {
    const groupId = String(group.id);
    const groupName = group.name || group.label || 'Group chat';
    const members = Array.isArray(group.members) ? group.members : [];
    for (const rawMember of members) {
      const memberName = String(rawMember || '').trim();
      const alias = normalize(memberName);
      if (!alias || suppressedAliases.has(alias)) continue;
      let memberId = aliases.get(alias);
      if (!memberId) {
        memberId = `group-person:${alias}`;
        if (!graph.hasNode(memberId)) {
          addNode({ id: memberId, name: memberName, label: memberName, username: '', type: 'person', groups: [] }, true);
          aliases.set(alias, memberId);
        }
      }
      const memberDetail = graph.getNodeAttribute(memberId, 'detail');
      if (memberDetail && !memberDetail.groups.some(item => item.id === groupId)) {
        memberDetail.groups.push({ id: groupId, name: groupName, active: group.active });
        graph.setNodeAttribute(memberId, 'detail', memberDetail);
      }
      addMembership(groupId, memberId, groupName);
    }
  }

  // Drop broad non-group profile hubs only. Group chats remain visible as genuine hubs.
  const broadProfiles = graph.nodes().filter(id =>
    graph.getNodeAttribute(id, 'kind') === 'person' && graph.degree(id) > OUTLIER_DEGREE_LIMIT
  );
  broadProfiles.forEach(id => graph.dropNode(id));
  if (broadProfiles.length) {
    onLog?.(`Omitted ${broadProfiles.length} broad profile hub${broadProfiles.length === 1 ? '' : 's'} with more than ${OUTLIER_DEGREE_LIMIT} real links.`, 'warn');
  }

  // Always keep the owner's marker, even when no group participant list includes them.
  // This is a visible identity marker only: it does not create a synthetic edge.

  const personNodes = graph.nodes().filter(id => graph.getNodeAttribute(id, 'kind') === 'person');
  const linkedProfiles = personNodes.filter(id => graph.degree(id) > 0).length;
  const unlinkedProfiles = personNodes.filter(id => graph.degree(id) === 0).length;
  const groupCount = graph.nodes().filter(id => graph.getNodeAttribute(id, 'kind') === 'group').length;
  const groupMembershipEdges = graph.size;

  if (!showUnlinked) {
    personNodes.filter(id => graph.degree(id) === 0).forEach(id => graph.dropNode(id));
    onLog?.(`Hidden ${unlinkedProfiles.toLocaleString()} profiles with no recorded group links. Use “Show unlinked profiles” to reveal them.`);
  }

  const order = graph.order;
  if (graph.size > 0 && order > 1) {
    const iterations = order > 5000 ? 36 : order > 1500 ? 90 : order > 350 ? 220 : 520;
    onLog?.(`Running ForceAtlas2 on ${order.toLocaleString()} nodes and ${graph.size.toLocaleString()} real membership edges (${iterations} iterations).`);
    forceAtlas2.assign(graph, {
      iterations,
      settings: {
        adjustSizes: true,
        barnesHutOptimize: order > 120,
        barnesHutTheta: 0.58,
        gravity: showUnlinked ? 0.012 : 0.075,
        scalingRatio: showUnlinked ? 8 : 5,
        slowDown: 2.8,
        strongGravityMode: false,
        linLogMode: true,
        outboundAttractionDistribution: false,
        edgeWeightInfluence: 1
      }
    });
  }

  graph.forEachNode((id, attrs) => {
    const degree = graph.degree(id);
    const isGroup = attrs.kind === 'group';
    const isUnlinked = degree === 0;
    const isSelf = attrs.kind === 'self';
    const color = isSelf ? '#fff0c6' : isGroup ? '#74e5d1' : isUnlinked ? '#54708f' : degreeColor(degree);
    let size = isSelf ? 6.2 : isUnlinked ? 1.65 : degree <= 1 ? 2.2 : degree <= 3 ? 2.7 : degree <= 8 ? 3.25 : 3.8 + Math.min(2.8, Math.log2(degree) * 0.55);
    if (isGroup) size = 4.8 + Math.min(2.8, Math.sqrt(degree) * 0.48);
    const detail = attrs.detail || {};
    const relationship = relationshipById.get(id);
    const labels = buildNodeLabels(detail, relationship, degree);
    graph.mergeNodeAttributes(id, {
      degree,
      color,
      size,
      label: attrs.kind === 'self' ? (labels.baseLabel || 'You') : (labels.hoverLabel || labels.baseLabel),
      baseLabel: labels.baseLabel,
      hoverLabel: labels.hoverLabel,
      labelColor: labels.labelColor,
      labelSize: labels.labelSize
    });
    graph.setNodeAttribute(id, 'detail', {
      ...detail,
      degree,
      graphContextLabel: labels.contextLabel,
      graphAccessibleLabel: labels.accessibleLabel
    });
  });

  if (graph.hasNode('me') && graph.degree('me') === 0) {
    const connected = graph.nodes().filter(id => id !== 'me' && graph.degree(id) > 0);
    if (connected.length) {
      const center = connected.reduce((acc, id) => ({
        x: acc.x + graph.getNodeAttribute(id, 'x'),
        y: acc.y + graph.getNodeAttribute(id, 'y')
      }), { x: 0, y: 0 });
      graph.setNodeAttribute('me', 'x', center.x / connected.length);
      graph.setNodeAttribute('me', 'y', center.y / connected.length - 0.35);
    }
  }

  graph.setAttribute('circleStats', {
    nodes: graph.order,
    edges: graph.size,
    groups: graph.nodes().filter(id => graph.getNodeAttribute(id, 'kind') === 'group').length,
    linkedProfiles,
    unlinkedProfiles,
    groupMembershipEdges
  });

  onLog?.(`Network ready: ${linkedProfiles.toLocaleString()} linked profiles, ${unlinkedProfiles.toLocaleString()} unlinked profiles, ${groupCount} group hubs, ${groupMembershipEdges.toLocaleString()} membership links${showUnlinked ? ' (unlinked profiles are visible)' : ' (unlinked profiles are hidden)'}.`);
  return graph;
}

export default function SigmaGraph({
  nodes,
  links,
  query,
  hiddenTypes = [],
  showUnlinked = false,
  onSelectNode,
  onLoadingChange,
  onLog,
  onGraphStats,
  controls
}) {
  const containerRef = useRef(null);
  const onSelectRef = useRef(onSelectNode);
  const onLogRef = useRef(onLog);
  const onStatsRef = useRef(onGraphStats);
  const controlsRef = useRef(controls);
  const queryRef = useRef(query);

  queryRef.current = query;
  onSelectRef.current = onSelectNode;
  onLogRef.current = onLog;
  onStatsRef.current = onGraphStats;
  controlsRef.current = controls;

  const graphInputs = useMemo(() => ({
    nodes,
    links,
    hiddenTypes: new Set(hiddenTypes),
    showUnlinked
  }), [nodes, links, hiddenTypes, showUnlinked]);

  useEffect(() => {
    let disposed = false;
    let initTimer;
    let resizeObserver;
    let renderer;
    let overlay;
    let looseEdges;
    let dragging = false;
    let hoveredNode = null;
    let clickedNode = null; // unconnected node highlighted by a click
    let cursor = null;
    let activeSearchNodes = null;
    let searchVisible = null;
    let exactMatch = null;
    const container = containerRef.current;
    const listeners = [];

    onLoadingChange?.(true);
    onLogRef.current?.('Building a ForceAtlas2 network from recorded group memberships…');

    const initialize = async () => {
      try {
        await new Promise(resolve => window.setTimeout(resolve, 40));
        if (disposed || !containerRef.current) return;

        const graph = createGraph(
          graphInputs.nodes,
          graphInputs.links,
          graphInputs.hiddenTypes,
          graphInputs.showUnlinked,
          (message, level) => onLogRef.current?.(message, level)
        );
        if (disposed) return;

        // Layout is already done, so resizing here does not move anything.
        const sizes = graph.mapNodes((_node, attrs) => attrs.size);
        const smallest = sizes.reduce((a, b) => Math.min(a, b), Infinity);
        const largest = sizes.reduce((a, b) => Math.max(a, b), -Infinity);
        graph.forEachNode((node, attrs) => {
          const radius = toBaseRadius(attrs.size, smallest, largest);
          // Unconnected dots need to be big enough to see and click.
          graph.setNodeAttribute(node, 'size', graph.degree(node) ? radius : Math.max(radius, UNLINKED_RADIUS));
        });
        // Original positions and radii. The lens always starts from these.
        const rest = new Map(graph.mapNodes((node, { x, y, size }) => [node, { x, y, size }]));

        renderer = new Sigma(graph, containerRef.current, {
          customNodeState: { isActive: false },
          customEdgeState: { isActive: false },
          customGraphState: { hasActiveSubgraph: false },
          primitives: {
            depthLayers: ['edges', 'nodes', 'topEdges', 'topNodes', 'activeNodes'],
            edges: {
              paths: [pathCurved()],
              layers: [layerGradient({ stops: [{ node: 'source' }, { node: 'target' }] })]
            }
          },
          styles: {
            stage: { background: 'transparent', cursor: 'grab' },
            nodes: [
              {
                x: { attribute: 'x' },
                y: { attribute: 'y' },
                color: { attribute: 'color' },
                opacity: 0.98,
                size: { attribute: 'size' },
                // Names are drawn on the overlay canvas, not by Sigma.
                labelVisibility: 'hidden',
                cursor: 'pointer'
              },
              {
                when: (attrs, state, graphState) => attrs.kind === 'self' && !graphState.hasActiveSubgraph,
                then: { depth: 'activeNodes' }
              },
              // isActive / isHighlighted / dimming now belong to search only.
              { whenState: 'isActive', then: { depth: 'topNodes', opacity: 1 } },
              { whenState: 'isHighlighted', then: { depth: 'activeNodes' } },
              {
                when: (_attrs, state, graphState) => graphState.hasActiveSubgraph && !state.isActive && !state.isHighlighted,
                then: { color: '#26364b', opacity: 0.13 }
              }
            ],
            edges: [
              {
                // Lines are drawn by looseEdges.js so they can flex.
                visibility: 'hidden',
                color: { attribute: 'color' },
                opacity: 0.56,
                size: { attribute: 'size' },
                path: { attribute: 'path' },
                curvature: { attribute: 'curvature' },
                labelVisibility: 'hidden'
              }
            ]
          },
          settings: {
            renderLabels: false,
            renderEdgeLabels: false,
            stagePadding: 38,
            minCameraRatio: 1 / MAX_ZOOM,
            maxCameraRatio: 18,
            enableCameraRotation: false,
            enableCameraMouseRotation: false,
            autoRescale: 'once',
            autoRescaleContent: 'nodes',
            itemSizesReference: 'screen',
            zoomToSizeRatioFunction: Math.sqrt,
            minNodeSize: 0,
            minEdgeThickness: 1.05,
            nodePickingPadding: 4,
            enableNodeDrag: true,
            dragPositionToAttributes: position => ({ x: Number(position.x), y: Number(position.y) }),
            hideEdgesOnMove: false
          }
        });
        if (disposed) {
          renderer.kill();
          return;
        }

        const camera = renderer.getCamera();
        const stats = graph.getAttribute('circleStats') || {};
        onStatsRef.current?.({ ...stats, nodes: graph.order, edges: graph.size });

        overlay = document.createElement('canvas');
        overlay.className = 'graph-overlay';
        container.appendChild(overlay);
        const context = overlay.getContext('2d');

        looseEdges = createLooseEdges(container, graph, renderer);

        const onScreen = node => {
          const attrs = graph.getNodeAttributes(node);
          const { x, y } = renderer.graphToViewport(attrs);
          return { x, y, radius: renderer.scaleSize(attrs.size), name: attrs.name, color: attrs.color };
        };

        // Higher goes first when two names would overlap: you, then group hubs,
        // then people with the most group links. Unconnected dots rank zero.
        const labelRank = node => {
          const kind = graph.getNodeAttribute(node, 'kind');
          const degree = graph.degree(node);
          if (kind === 'self') return Number.MAX_SAFE_INTEGER;
          return kind === 'group' ? 1e6 + degree : degree;
        };

        const drawOverlay = () => {
          const { width, height } = renderer.getDimensions();
          const pixelRatio = window.devicePixelRatio || 1;
          const pixelWidth = Math.round(width * pixelRatio);
          const pixelHeight = Math.round(height * pixelRatio);
          if (overlay.width !== pixelWidth || overlay.height !== pixelHeight) {
            overlay.width = pixelWidth;
            overlay.height = pixelHeight;
          }
          context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
          context.clearRect(0, 0, width, height);

          const candidates = [];
          graph.forEachNode(node => {
            // Nodes faded out by a search stay unnamed.
            if (searchVisible && !searchVisible.has(node)) return;
            const item = onScreen(node);
            const rank = labelRank(node);
            if (!rank && item.radius < LABEL_MIN_RADIUS) return;
            if (item.x < 0 || item.x > width || item.y < -20 || item.y > height + 20) return;
            candidates.push({ item, rank });
          });
          drawLabels(context, candidates.sort((a, b) => b.rank - a.rank).map(entry => entry.item));

          if (clickedNode && graph.hasNode(clickedNode)) drawHighlight(context, onScreen(clickedNode), pixelRatio);
          if (!hoveredNode || !graph.hasNode(hoveredNode)) return;
          const { nodes: neighborhood } = getOneHopNeighborhood(graph, hoveredNode);
          neighborhood.delete(hoveredNode);
          // The hovered node goes last so that it sits above its neighbours.
          [...neighborhood, hoveredNode].forEach(node => drawHighlight(context, onScreen(node), pixelRatio));
        };

        // Only touch nodes that actually change, to keep mouse moves cheap.
        const place = (node, attrs, { x, y, size }) => {
          if (attrs.x !== x || attrs.y !== y || attrs.size !== size) graph.mergeNodeAttributes(node, { x, y, size });
        };

        // Move and grow nodes around the cursor, always from their rest values.
        const applyLens = () => {
          if (dragging) return;
          graph.forEachNode((node, attrs) => {
            const home = rest.get(node);
            // Unconnected nodes ignore hovering, so the lens skips them.
            const lens = cursor && graph.degree(node) > 0 && fisheye(renderer.graphToViewport(home), cursor);
            const next = lens
              ? { ...renderer.viewportToGraph(lens), size: home.size * lens.scale }
              : home;
            place(node, attrs, next);
          });
        };

        const listen = (type, handler) => {
          container.addEventListener(type, handler);
          listeners.push([type, handler]);
        };
        // Pointer events fire before Sigma's mouse events, so the lens is
        // applied before Sigma works out what is under the cursor.
        listen('pointermove', event => {
          if (event.pointerType === 'touch') return;
          const box = container.getBoundingClientRect();
          cursor = { x: event.clientX - box.left, y: event.clientY - box.top };
          applyLens();
          looseEdges.setCursor(dragging ? null : cursor);
        });
        listen('pointerleave', () => {
          cursor = null;
          looseEdges.setCursor(null);
          applyLens();
        });
        camera.on('updated', applyLens);
        renderer.on('afterRender', () => {
          looseEdges.redraw();
          drawOverlay();
        });

        // Camera targets use rest positions, not lens-displaced ones.
        const cameraPointFor = node => renderer.viewportToFramedGraph(renderer.graphToViewport(rest.get(node)));

        const setActiveSubgraph = activeNodes => {
          const active = getActiveSubgraph(graph, activeNodes);
          graph.forEachNode(node => {
            renderer.setNodeState(node, { isActive: active.nodes.has(node) });
          });
          graph.forEachEdge(edge => {
            renderer.setEdgeState(edge, { isActive: active.edges.has(edge) });
          });
          looseEdges.setSearch(active.nodes.size ? active.edges : null);
          renderer.setGraphState({ hasActiveSubgraph: active.nodes.size > 0 });
        };

        const refreshSearchState = () => {
          setActiveSubgraph(activeSearchNodes);
          searchVisible = activeSearchNodes
            ? new Set(exactMatch ? [...activeSearchNodes, exactMatch] : activeSearchNodes)
            : null;
          renderer.refresh({ skipIndexation: true });
        };

        const findMatches = value => {
          const search = String(value || '').trim().toLocaleLowerCase();
          if (!search) return { matches: [], exact: null };
          const matches = graph.nodes().filter(id => {
            const detail = graph.getNodeAttribute(id, 'detail') || {};
            const attrs = graph.getNodeAttributes(id);
            return String(attrs.baseLabel || '').toLocaleLowerCase().includes(search)
              || String(attrs.hoverLabel || '').toLocaleLowerCase().includes(search)
              || String(detail.username || '').toLocaleLowerCase().includes(search)
              || String(detail.name || '').toLocaleLowerCase().includes(search);
          });
          const exact = matches.find(id => {
            const detail = graph.getNodeAttribute(id, 'detail') || {};
            const needle = normalize(search);
            return normalize(detail.username) === needle
              || normalize(detail.name) === needle
              || normalize(graph.getNodeAttribute(id, 'baseLabel')) === needle;
          }) || null;
          return { matches, exact };
        };

        const applySearch = value => {
          const { matches, exact } = findMatches(value);
          activeSearchNodes = matches.length ? new Set(matches) : null;
          exactMatch = exact;
          graph.forEachNode(node => renderer.setNodeState(node, { isHighlighted: node === exact }));
          refreshSearchState();
          const focus = exact || matches[0] || null;
          if (focus) camera.animate({ ...cameraPointFor(focus), ratio: 0.3 }, { duration: 420 });
        };

        const setCursor = value => {
          container.style.cursor = value;
          container.querySelectorAll('canvas, .sigma-mouse').forEach(element => {
            element.style.cursor = value;
          });
        };

        const setHovered = node => {
          // Unconnected nodes react to clicks only.
          hoveredNode = node && graph.degree(node) > 0 ? node : null;
          setCursor(dragging ? 'grabbing' : node ? 'pointer' : 'grab');
          drawOverlay();
        };

        // Sigma picks against the frame on screen, so this stays aligned
        // through zoom, pan, drag and the lens.
        renderer.on('enterNode', ({ node }) => setHovered(node));
        renderer.on('leaveNode', () => { if (!dragging) setHovered(null); });
        renderer.on('leaveStage', () => { if (!dragging) setHovered(null); });

        renderer.on('nodeDragStart', ({ node }) => {
          // Undo the lens before Sigma reads the starting positions.
          graph.forEachNode((id, attrs) => place(id, attrs, rest.get(id)));
          dragging = true;
          looseEdges.setCursor(null);
          setHovered(node);
        });

        renderer.on('nodeDragEnd', ({ node, allDraggedNodes }) => {
          (allDraggedNodes || [node]).forEach(id => {
            const { x, y } = graph.getNodeAttributes(id);
            rest.set(id, { ...rest.get(id), x, y });
          });
          dragging = false;
          applyLens();
          setHovered(cursor ? node : null);
        });

        renderer.on('clickNode', ({ node }) => {
          clickedNode = graph.degree(node) === 0 ? node : null;
          drawOverlay();
          const detail = graph.getNodeAttribute(node, 'detail') || {};
          const relatedNodes = graph.neighbors(node);
          const edgeDetails = otherId => {
            const edgeKey = graph.edge(node, otherId);
            const edge = edgeKey ? graph.getEdgeAttributes(edgeKey) : {};
            return {
              connectionLabel: edge.label || 'Connected',
              connectionDescription: edge.description || '',
              membershipStatus: edge.membershipStatus || edge.label || 'Connected'
            };
          };
          const incidentGroups = relatedNodes
            .filter(id => graph.getNodeAttribute(id, 'kind') === 'group')
            .map(id => {
              const groupDetail = graph.getNodeAttribute(id, 'detail') || {};
              return {
                id,
                name: groupDetail.name || groupDetail.label || graph.getNodeAttribute(id, 'baseLabel'),
                active: groupDetail.active !== false,
                ...edgeDetails(id)
              };
            });
          const graphMembers = relatedNodes
            .filter(id => graph.getNodeAttribute(id, 'kind') === 'person' || graph.getNodeAttribute(id, 'kind') === 'self')
            .map(id => {
              const memberDetail = graph.getNodeAttribute(id, 'detail') || {};
              return {
                id,
                name: memberDetail.name || graph.getNodeAttribute(id, 'baseLabel'),
                username: memberDetail.username || '',
                synthetic: Boolean(memberDetail.synthetic),
                ...edgeDetails(id)
              };
            });
          if (detail.type !== 'group') detail.groups = incidentGroups;
          camera.animate({ ...cameraPointFor(node), ratio: Math.min(camera.getState().ratio, 0.52) }, { duration: 420 });
          onSelectRef.current?.({
            ...detail,
            id: node,
            degree: graph.degree(node),
            graphGroups: incidentGroups,
            graphMembers,
            visibleGraphLabel: graph.getNodeAttribute(node, 'hoverLabel') || graph.getNodeAttribute(node, 'baseLabel')
          });
        });
        renderer.on('clickStage', () => {
          clickedNode = null;
          drawOverlay();
          onSelectRef.current?.(null);
        });

        resizeObserver = new ResizeObserver(() => renderer?.scheduleRefresh());
        resizeObserver.observe(containerRef.current);
        controlsRef.current.fit = () => camera.reset({ duration: 420 });
        controlsRef.current.focus = id => {
          if (!id || !graph.hasNode(id)) return;
          camera.animate({ ...cameraPointFor(id), ratio: 0.3 }, { duration: 480 });
        };
        controlsRef.current.search = applySearch;

        requestAnimationFrame(() => {
          if (disposed) return;
          renderer.refresh();
          Promise.resolve(camera.reset({ duration: 360 })).finally(() => {
            if (disposed) return;
            onLoadingChange?.(false);
            onLogRef.current?.('The ForceAtlas2 network is ready. Hover a node to name it and everything directly connected to it.');
            if (queryRef.current.trim()) applySearch(queryRef.current);
          });
        });
      } catch (error) {
        if (!disposed) {
          onLoadingChange?.(false);
          onLogRef.current?.(`Could not create the Sigma.js map: ${error?.message || String(error)}`, 'error');
          console.error('[Circle] Sigma rendering error', error);
        }
      }
    };

    initTimer = window.setTimeout(initialize, 18);
    return () => {
      disposed = true;
      window.clearTimeout(initTimer);
      resizeObserver?.disconnect();
      listeners.forEach(([type, handler]) => container?.removeEventListener(type, handler));
      overlay?.remove();
      looseEdges?.destroy();
      controlsRef.current.fit = null;
      controlsRef.current.focus = null;
      controlsRef.current.search = null;
      if (renderer) renderer.kill();
    };
  }, [graphInputs, onLoadingChange]);

  useEffect(() => {
    const search = String(query || '').trim();
    if (controlsRef.current?.search) controlsRef.current.search(search);
  }, [query]);

  return <div className="sigma-stage" ref={containerRef} aria-label="Interactive Instagram social network" />;
}
