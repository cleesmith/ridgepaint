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
  return a.x === b.x && a.y === b.y && a.scale === b.scale && (a.scaleY ?? a.scale) === (b.scaleY ?? b.scale) && a.angle === b.angle && Boolean(a.flipX) === Boolean(b.flipX);
}

// Map a stroke from the document coordinates in which it was drawn to the current placement.
export function changeOfPlacement(from, to) {
  if (!from || !to || samePlacement(from, to)) return null;
  const scale = to.scale / from.scale, angle = to.angle - from.angle;
  const a = scale * Math.cos(angle), b = scale * Math.sin(angle);
  return {a, b, tx: to.x - a * from.x + b * from.y, ty: to.y - b * from.x - a * from.y};
}

export function cornerVector(pose, bitmap, sx, sy) {
  const x = sx * bitmap.width * pose.scale / 2, y = sy * bitmap.height * (pose.scaleY ?? pose.scale) / 2;
  const c = Math.cos(pose.angle), s = Math.sin(pose.angle);
  return {x: c*x - s*y, y: s*x + c*y};
}

// Project the drag onto the diagonal so the opposite corner stays fixed at any angle.
export function resizeFromCorner(pose, bitmap, sx, sy, dx, dy) {
  const v = cornerVector(pose, bitmap, sx, sy);
  const scaleY = pose.scaleY ?? pose.scale;
  const scales = sx && sy ? [pose.scale,scaleY] : [sx ? pose.scale : scaleY];
  const fraction = 1 + (dx*v.x + dy*v.y) / (2 * (v.x*v.x + v.y*v.y));
  const factor = Math.max(minScale/Math.min(...scales),Math.min(maxScale/Math.max(...scales),fraction));
  const next = {...pose,x:pose.x+(factor-1)*v.x,y:pose.y+(factor-1)*v.y};
  if (sx) next.scale = pose.scale*factor;
  if (sy && pose.scaleY !== undefined) next.scaleY = scaleY*factor;
  return next;
}

export function boundsAfterPlacement(bounds, rect, pose, size) {
  const cx=rect.x+rect.width/2, cy=rect.y+rect.height/2;
  const c=Math.cos(pose.angle),s=Math.sin(pose.angle);
  const left=Math.max(bounds[0],rect.x),top=Math.max(bounds[1],rect.y);
  const right=Math.min(bounds[2],rect.x+rect.width),bottom=Math.min(bounds[3],rect.y+rect.height);
  if (left>=right || top>=bottom) return [Infinity,Infinity,-Infinity,-Infinity];
  const out=[Infinity,Infinity,-Infinity,-Infinity];
  for (const x of [left,right]) for (const y of [top,bottom]) {
    const u=(x-cx)*pose.scale*(pose.flipX ? -1 : 1),v=(y-cy)*(pose.scaleY ?? pose.scale);
    const px=pose.x+c*u-s*v,py=pose.y+s*u+c*v;
    out[0]=Math.min(out[0],px);out[1]=Math.min(out[1],py);
    out[2]=Math.max(out[2],px);out[3]=Math.max(out[3],py);
  }
  return [Math.max(0,Math.floor(out[0])),Math.max(0,Math.floor(out[1])),
    Math.min(size.width,Math.ceil(out[2])),Math.min(size.height,Math.ceil(out[3]))];
}
