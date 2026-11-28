// The shader receives 1 for the hardest lead through 4 for the softest.
export const graphiteGrades = ['2H', 'HB', '2B', '6B'];
export const defaultGrade = 'HB';
const spacing = 0.32;

function contact(point, size) {
  const lean = Math.sin(point.tiltDegrees * Math.PI / 180) ** 2;
  const radius = size * (0.84 + 0.32 * point.pressure) / 2;
  return {...point, major: radius * (1 + 3.6 * lean), minor: radius * (1 + 0.2 * lean)};
}

// Measure travel in tip radii. This keeps a pass consistent as the tip turns,
// the size changes, or a browser delivers more samples between display frames.
export function createPencil(emit) {
  let last = null;
  let carry = 0;
  return {
    sample(point, size) {
      const next = contact(point, size);
      if (!last) {
        last = next;
        emit(next, spacing / 2);
        return;
      }
      const dx = next.x - last.x, dy = next.y - last.y;
      const delta = next.angle - last.angle;
      const turn = Math.atan2(Math.sin(2 * delta), Math.cos(2 * delta)) / 2;
      const angle = last.angle + turn / 2;
      const c = Math.cos(angle), s = Math.sin(angle);
      const distance = Math.hypot((dx*c + dy*s) / ((last.major + next.major) / 2),
        (-dx*s + dy*c) / ((last.minor + next.minor) / 2));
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
