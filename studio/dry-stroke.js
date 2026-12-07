// Measure travel in tip radii. This keeps a pass consistent as the tip turns,
// the size changes, or a browser delivers more samples between display frames.
export function createDryStroke(emit, contact, spacing = 0.32, directional = false) {
  let last = null;
  let carry = 0;
  return {
    contact,
    get footprint() { return last; },
    sample(point, size) {
      const next = contact(point, size);
      if (!last) {
        last = next;
        emit(next, spacing / 2);
        return;
      }
      const dx = next.x - last.x, dy = next.y - last.y;
      const delta = next.angle - last.angle;
      // A knife has a distinct nose and heel. A half turn can sweep paint in place.
      const symmetry = directional ? 1 : 2;
      const turn = Math.atan2(Math.sin(symmetry*delta), Math.cos(symmetry*delta)) / symmetry;
      const angle = last.angle + turn / 2;
      const c = Math.cos(angle), s = Math.sin(angle);
      const distance = Math.hypot((dx*c + dy*s) / ((last.major + next.major) / 2),
        (-dx*s + dy*c) / ((last.minor + next.minor) / 2),
        directional ? turn*(last.major+next.major)/(last.minor+next.minor) : 0);
      const total = carry + distance;
      const count = Math.floor(total / spacing);
      for (let i = 1; i <= count; i++) {
        const t = (i * spacing - carry) / distance;
        emit({x: last.x + dx*t, y: last.y + dy*t,
          major: last.major + (next.major - last.major)*t,
          minor: last.minor + (next.minor - last.minor)*t,
          angle: last.angle + turn*t, pressure: last.pressure + (next.pressure - last.pressure)*t}, spacing);
      }
      carry = total - count * spacing;
      last = next;
    },
    finish() {
      if (last && carry > 1e-6) emit(last, carry);
      carry = 0;
    }
  };
}
