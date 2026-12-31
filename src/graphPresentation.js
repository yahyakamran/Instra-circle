export const FISHEYE_RADIUS = 200;
export const FISHEYE_ZERO_DISTANCE_RATIO = 2.313;
export const MIN_NODE_RADIUS = 0.5;
export const MAX_NODE_RADIUS = 5;
export const NORMAL_LABEL_MIN_RADIUS = 6;

/** Map the existing node-size ordering to the requested screen-pixel radius interval. */
export function mapNodeRadiiToRange(values, minRadius = MIN_NODE_RADIUS, maxRadius = MAX_NODE_RADIUS) {
  if (!values.length) return [];
  const finite = values.map(value => Number.isFinite(Number(value)) ? Number(value) : 0);
  const minimum = Math.min(...finite);
  const maximum = Math.max(...finite);
  if (maximum === minimum) {
    const midpoint = (minRadius + maxRadius) / 2;
    return values.map(() => midpoint);
  }
  const span = maximum - minimum;
  return finite.map(value => minRadius + ((value - minimum) / span) * (maxRadius - minRadius));
}

/** Exact cursor-centred fisheye transform. Input/output positions are viewport pixels. */
export function projectFisheyePoint(point, cursor, radius = FISHEYE_RADIUS) {
  const dx = point.x - cursor.x;
  const dy = point.y - cursor.y;
  const distance = Math.hypot(dx, dy);
  if (distance >= radius) {
    return { x: point.x, y: point.y, radiusScale: 1, ratio: 1, distance };
  }

  const ratio = distance === 0
    ? FISHEYE_ZERO_DISTANCE_RATIO
    : ((Math.E ** 2) / ((Math.E ** 2) - 1))
      * radius
      * (1 - Math.exp((-2 * distance) / radius))
      / distance;

  if (distance === 0) {
    return { x: point.x, y: point.y, radiusScale: Math.min(ratio, 10), ratio, distance };
  }

  const positionFactor = 0.75 * ratio + 0.25;
  return {
    x: cursor.x + dx * positionFactor,
    y: cursor.y + dy * positionFactor,
    radiusScale: Math.min(ratio, 10),
    ratio,
    distance
  };
}

export function shouldDrawNormalLabel(screenRadius) {
  return Number.isFinite(screenRadius) && screenRadius >= NORMAL_LABEL_MIN_RADIUS;
}

/** Pick from the positions already visible at the time of the pointer event. */
export function pickVisibleNode(candidates, pointer, minimumHitRadius = 22, extraRadius = 8) {
  let closest = null;
  let closestScore = Infinity;
  for (const candidate of candidates) {
    const distance = Math.hypot(candidate.x - pointer.x, candidate.y - pointer.y);
    const hitRadius = Math.max(minimumHitRadius, candidate.radius + extraRadius);
    if (distance > hitRadius) continue;
    const score = distance / hitRadius;
    if (score < closestScore) {
      closest = candidate.id;
      closestScore = score;
    }
  }
  return closest;
}

/** Draw the spec's white label pill: left side rounded, right side square. */
export function drawHoverLabelPill(context, { x, y, radius, text }) {
  context.save();
  context.font = '14px Arial';
  context.textBaseline = 'alphabetic';
  context.textAlign = 'left';

  const textWidth = context.measureText(String(text)).width;
  const left = x - 9;
  const top = y - 9;
  const height = 18;
  const width = textWidth + (1.5 * radius) + 11;
  const right = left + width;
  const bottom = top + height;

  context.shadowColor = '#000';
  context.shadowBlur = 4;
  context.shadowOffsetX = 0;
  context.shadowOffsetY = 0;
  context.fillStyle = '#fff';
  context.beginPath();
  context.moveTo(left + 9, top);
  context.lineTo(right, top);
  context.lineTo(right, bottom);
  context.lineTo(left + 9, bottom);
  context.arcTo(left, bottom, left, top, 9);
  context.arcTo(left, top, left + 9, top, 9);
  context.closePath();
  context.fill();
  context.restore();

  return {
    left,
    top,
    width,
    height,
    right,
    baselineY: y + 4,
    textX: x + (1.5 * radius)
  };
}
