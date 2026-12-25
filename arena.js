/* The map, and everything that has to do with bumping into it. */
export const ARENA = { width: 1600, height: 1000 };
export const RADIUS = 20;
export const WALLS = [
  { x: 340, y: 200, w: 50, h: 260 }, { x: 340, y: 640, w: 260, h: 50 },
  { x: 1210, y: 540, w: 50, h: 260 }, { x: 1000, y: 310, w: 260, h: 50 },
  { x: 725, y: 425, w: 150, h: 150 },
  { x: 640, y: 120, w: 50, h: 160 }, { x: 910, y: 720, w: 50, h: 160 },
];

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

export function hitsWall(x, y, radius) {
  return WALLS.some((wall) => {
    const dx = x - clamp(x, wall.x, wall.x + wall.w);
    const dy = y - clamp(y, wall.y, wall.y + wall.h);
    return dx * dx + dy * dy < radius * radius;
  });
}

/** Moves one axis at a time, so you slide along walls instead of sticking to them. */
export function move(body, dx, dy) {
  const x = clamp(body.x + dx, RADIUS, ARENA.width - RADIUS);
  if (!hitsWall(x, body.y, RADIUS)) body.x = x;
  const y = clamp(body.y + dy, RADIUS, ARENA.height - RADIUS);
  if (!hitsWall(body.x, y, RADIUS)) body.y = y;
}

export function canSee(from, to) {
  const steps = Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 12);
  for (let i = 1; i < steps; i++) {
    const part = i / steps;
    if (hitsWall(from.x + (to.x - from.x) * part, from.y + (to.y - from.y) * part, 4)) return false;
  }
  return true;
}

export function randomSpot() {
  for (;;) {
    const x = RADIUS + Math.random() * (ARENA.width - 2 * RADIUS);
    const y = RADIUS + Math.random() * (ARENA.height - 2 * RADIUS);
    if (!hitsWall(x, y, RADIUS + 6)) return { x, y };
  }
}
