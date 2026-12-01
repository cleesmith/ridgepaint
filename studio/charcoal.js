import {createDryStroke} from './dry-stroke.js?v=37';

export function createCharcoal(emit, grip, pointerType) {
  return createDryStroke(emit, (point, size) => {
    // Start on a slightly worn corner. Lean the stick over to expose its long face.
    let side = 0;
    if (grip === 'side') side = 1;
    else if (grip === 'auto' && pointerType === 'pen') {
      const lean = Math.max(0, Math.min(1, (point.tiltDegrees - 10) / 55));
      side = lean * lean * (3 - 2 * lean);
    }
    const radius = size * (0.86 + 0.28 * point.pressure) / 2;
    const major = Math.max(0.8, radius * (0.18 + 0.82 * side));
    const minor = Math.max(0.7, radius * (0.12 + 0.25 * side));
    // A trackpad supplies no azimuth. Hold the virtual stick across the page at 60°.
    const angle = pointerType === 'pen' && point.tiltDegrees > 0 ? point.angle : Math.PI / 3;
    return {...point, major, minor, angle};
  });
}
