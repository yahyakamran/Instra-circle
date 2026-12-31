/**
 * Node sizing, fisheye lens, and the 2D-canvas drawing for labels and hover.
 * Everything here works in CSS pixels and has no Sigma dependency.
 */
export const MIN_RADIUS = 0.5;
export const MAX_RADIUS = 5;
export const MAX_ZOOM = 200;
export const LABEL_MIN_RADIUS = 6;

const LENS_REACH = 140;
// Share of the full fisheye effect that is applied: lower means calmer.
const LENS_PUSH = 0.25;
const LENS_GROW = 0.5;
const LENS_SCALE = (Math.E ** 2 / (Math.E ** 2 - 1)) * LENS_REACH;
const CENTER_RATIO = 2.313;
const FONT = '14px Arial';
const PILL_HALF_HEIGHT = 9;

/** Map the graph's own size range linearly onto 0.5–5 px (radius at zoom 1). */
export function toBaseRadius(size, smallest, largest) {
  const t = largest > smallest ? (size - smallest) / (largest - smallest) : 0.5;
  return MIN_RADIUS + t * (MAX_RADIUS - MIN_RADIUS);
}

/**
 * Where the lens puts a node that rests at `point`, and how much it grows.
 * Returns null when the node is out of reach (or there is no cursor).
 */
export function fisheye(point, cursor) {
  if (!cursor) return null;
  const dx = point.x - cursor.x;
  const dy = point.y - cursor.y;
  const d = Math.hypot(dx, dy);
  if (d >= LENS_REACH) return null;
  if (d === 0) return { x: point.x, y: point.y, scale: 1 + (CENTER_RATIO - 1) * LENS_GROW };

  const ratio = (LENS_SCALE * (1 - Math.exp((-2 * d) / LENS_REACH))) / d;
  const move = 1 + 0.75 * (ratio - 1) * LENS_PUSH;
  return { x: cursor.x + dx * move, y: cursor.y + dy * move, scale: 1 + (ratio - 1) * LENS_GROW };
}

function drawName(context, { x, y, radius, name }, color) {
  context.font = FONT;
  context.textAlign = 'left';
  context.textBaseline = 'alphabetic';
  context.fillStyle = color;
  context.fillText(name, x + 1.5 * radius, y + 4);
}

/** Resting label: white Arial 14 px, no background. */
export function drawLabel(context, node) {
  drawName(context, node, '#fff');
}

/** Draw names in the order given, skipping any that would cover an earlier one. */
export function drawLabels(context, nodes) {
  context.font = FONT;
  const taken = [];
  for (const node of nodes) {
    const left = node.x + 1.5 * node.radius;
    const right = left + context.measureText(node.name).width;
    const top = node.y - PILL_HALF_HEIGHT;
    const bottom = node.y + PILL_HALF_HEIGHT;
    if (taken.some(box => left < box.right && right > box.left && top < box.bottom && bottom > box.top)) continue;
    taken.push({ left, right, top, bottom });
    drawLabel(context, node);
  }
}

/** Hover highlight: white tab with a shadow, the node on top, then its name. */
export function drawHighlight(context, node, pixelRatio = 1) {
  const { x, y, radius, name, color } = node;
  context.font = FONT;
  const width = context.measureText(name).width + 1.5 * radius + 11;
  const left = x - 9;
  const top = y - 9;

  context.save();
  context.fillStyle = '#fff';
  context.shadowColor = '#000';
  // Canvas ignores the transform for shadows, so scale the blur by hand.
  context.shadowBlur = 4 * pixelRatio;
  context.shadowOffsetX = 0;
  context.shadowOffsetY = 0;
  context.beginPath();
  context.moveTo(left + PILL_HALF_HEIGHT, top);
  context.lineTo(left + width, top);
  context.lineTo(left + width, top + 2 * PILL_HALF_HEIGHT);
  context.lineTo(left + PILL_HALF_HEIGHT, top + 2 * PILL_HALF_HEIGHT);
  context.arc(left + PILL_HALF_HEIGHT, top + PILL_HALF_HEIGHT, PILL_HALF_HEIGHT, Math.PI / 2, Math.PI * 1.5);
  context.closePath();
  context.fill();
  context.restore();

  context.fillStyle = color;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();

  drawName(context, node, '#000');
}
