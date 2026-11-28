import {letter} from './sheet.js?v=18';

export const minScale = 1 / 64, maxScale = 16;
export function initialPlacement(bitmap, size = letter) {
  return {
    x: Math.floor((size.width - bitmap.width) / 2) + bitmap.width / 2,
    y: Math.floor((size.height - bitmap.height) / 2) + bitmap.height / 2,
    scale: 1, angle: 0
  };
}
export function samePlacement(a, b) {
  return a.x === b.x && a.y === b.y && a.scale === b.scale && a.angle === b.angle;
}

// Map a stroke from the document coordinates in which it was drawn to the current placement.
export function changeOfPlacement(from, to) {
  if (!from || !to || samePlacement(from, to)) return null;
  const scale = to.scale / from.scale, angle = to.angle - from.angle;
  const a = scale * Math.cos(angle), b = scale * Math.sin(angle);
  return {a, b, tx: to.x - a * from.x + b * from.y, ty: to.y - b * from.x - a * from.y};
}

export function cornerVector(pose, bitmap, sx, sy) {
  const x = sx * bitmap.width * pose.scale / 2, y = sy * bitmap.height * pose.scale / 2;
  const c = Math.cos(pose.angle), s = Math.sin(pose.angle);
  return {x: c*x - s*y, y: s*x + c*y};
}

// Project the drag onto the diagonal so the opposite corner stays fixed at any angle.
export function resizeFromCorner(pose, bitmap, sx, sy, dx, dy) {
  const v = cornerVector(pose, bitmap, sx, sy);
  const fraction = 1 + (dx*v.x + dy*v.y) / (2 * (v.x*v.x + v.y*v.y));
  const scale = Math.max(minScale, Math.min(maxScale, pose.scale * fraction));
  const shift = scale / pose.scale - 1;
  return {...pose, scale, x: pose.x + shift*v.x, y: pose.y + shift*v.y};
}
