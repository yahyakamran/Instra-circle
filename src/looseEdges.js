/**
 * Slack, string-like membership lines drawn on a 2D canvas.
 * Each line is a cubic curve with two control points. Near the cursor, the
 * control point on the hovered side moves much more than the one on the far side.
 */
export const EDGE_REACH = 80; // px from a line at which the cursor starts to pull it
const PULL = 1.6;
const MIN_SAG = 0.07;
const SAG_BOOST = 1.6;
const STIFFNESS = 0.09;
const DAMPING = 0.72;
const SAMPLES = 20;

const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });

/** The two control points of a resting line. */
export function restControls(source, target, curvature) {
  const sag = (curvature < 0 ? -1 : 1) * Math.max(MIN_SAG, Math.abs(curvature) * SAG_BOOST);
  const nx = -(target.y - source.y) * sag;
  const ny = (target.x - source.x) * sag;
  return [1 / 3, 2 / 3].map(t => {
    const p = lerp(source, target, t);
    return { x: p.x + nx, y: p.y + ny };
  });
}

function pointOnCurve(a, c1, c2, b, t) {
  const u = 1 - t;
  const w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
  return {
    x: w[0] * a.x + w[1] * c1.x + w[2] * c2.x + w[3] * b.x,
    y: w[0] * a.y + w[1] * c1.y + w[2] * c2.y + w[3] * b.y
  };
}

/** How far the cursor wants to move each control point: [dx1, dy1, dx2, dy2]. */
export function pullOffsets(source, c1, c2, target, cursor) {
  if (!cursor) return [0, 0, 0, 0];
  let best = { d: Infinity };
  for (let i = 0; i <= SAMPLES; i += 1) {
    const t = i / SAMPLES;
    const p = pointOnCurve(source, c1, c2, target, t);
    const d = Math.hypot(cursor.x - p.x, cursor.y - p.y);
    if (d < best.d) best = { d, t, p };
  }
  if (best.d >= EDGE_REACH) return [0, 0, 0, 0];
  const strength = PULL * (1 - best.d / EDGE_REACH);
  const dx = (cursor.x - best.p.x) * strength;
  const dy = (cursor.y - best.p.y) * strength;
  // Squared weights keep the far side nearly still.
  const near = 2 * (1 - best.t) ** 2;
  const far = 2 * best.t ** 2;
  return [dx * near, dy * near, dx * far, dy * far];
}

export function createLooseEdges(container, graph, renderer) {
  const canvas = document.createElement('canvas');
  canvas.className = 'graph-lines';
  container.prepend(canvas); // under Sigma's canvases, so dots stay on top
  const context = canvas.getContext('2d');
  const springs = new Map();
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cursor = null;
  let search = null;
  let frame = 0;

  // Moves one spring a step towards its goal. True while it is still moving.
  const step = (spring, goal) => {
    let moving = false;
    for (let i = 0; i < 4; i += 1) {
      spring.speed[i] = still ? 0 : (spring.speed[i] + (goal[i] - spring.offset[i]) * STIFFNESS) * DAMPING;
      spring.offset[i] = still ? goal[i] : spring.offset[i] + spring.speed[i];
      if (Math.abs(goal[i] - spring.offset[i]) > 0.1 || Math.abs(spring.speed[i]) > 0.1) moving = true;
    }
    return moving;
  };

  const draw = advance => {
    const { width, height } = renderer.getDimensions();
    const ratio = window.devicePixelRatio || 1;
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.lineCap = 'round';
    let moving = false;
    const lit = [];

    const stroke = (curve, style, alpha, lineWidth) => {
      const [a, c1, c2, b] = curve;
      context.globalAlpha = alpha;
      context.strokeStyle = style;
      context.lineWidth = lineWidth;
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y);
      context.stroke();
    };
    const gradient = ([a, , , b], from, to) => {
      const fill = context.createLinearGradient(a.x, a.y, b.x, b.y);
      fill.addColorStop(0, from);
      fill.addColorStop(1, to);
      return fill;
    };

    graph.forEachEdge((edge, attrs, _source, _target, from, to) => {
      const a = renderer.graphToViewport(from);
      const b = renderer.graphToViewport(to);
      const [r1, r2] = restControls(a, b, attrs.curvature || 0);
      let spring = springs.get(edge);
      if (!spring) springs.set(edge, spring = { offset: [0, 0, 0, 0], speed: [0, 0, 0, 0] });
      if (advance && step(spring, pullOffsets(a, r1, r2, b, cursor))) moving = true;
      const o = spring.offset;
      const curve = [a, { x: r1.x + o[0], y: r1.y + o[1] }, { x: r2.x + o[2], y: r2.y + o[3] }, b];
      const lineWidth = Math.max(1.05, renderer.scaleSize(attrs.size));

      if (search && !search.has(edge)) stroke(curve, '#26364b', 0.035, 1);
      else if (search) lit.push([curve, gradient(curve, from.color, to.color), lineWidth * 1.6]);
      else stroke(curve, gradient(curve, from.color, to.color), 0.56, lineWidth);
    });
    lit.forEach(([curve, style, lineWidth]) => stroke(curve, style, 1, lineWidth));
    context.globalAlpha = 1;
    return moving;
  };

  const tick = () => {
    frame = draw(true) ? requestAnimationFrame(tick) : 0;
  };
  const wake = () => { frame ||= requestAnimationFrame(tick); };

  return {
    redraw() { draw(false); wake(); },
    setCursor(point) { cursor = point; wake(); },
    setSearch(edges) { search = edges; },
    destroy() { cancelAnimationFrame(frame); canvas.remove(); }
  };
}
