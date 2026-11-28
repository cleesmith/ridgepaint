// Preserve a consistent push distance regardless of how often the browser sends events.
export function knifeSteps(anchor, point, marks, flush) {
  const dx = point.x - anchor.x, dy = point.y - anchor.y;
  const distance = Math.hypot(dx, dy);
  const spacing = Math.max(0.5, Math.min(7, point.major * 0.18));
  if (distance < 0.001 || (distance < spacing && !flush)) return anchor;
  const count = flush ? Math.ceil(distance / spacing) : Math.floor(distance / spacing);
  let next = anchor;
  for (let i = 1; i <= count; i++) {
    const t = Math.min(1, i * spacing / distance);
    const previous = next;
    next = {x: anchor.x + t * dx, y: anchor.y + t * dy,
      major: anchor.major + (point.major - anchor.major) * t};
    const moveX = next.x - previous.x, moveY = next.y - previous.y;
    if (Math.hypot(moveX, moveY) >= 0.001) {
      marks.push({x: previous.x, y: previous.y, dx: moveX, dy: moveY, radius: Math.max(1.5, next.major)});
    }
  }
  return next;
}
