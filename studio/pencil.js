import {createDryStroke} from './dry-stroke.js?v=37';

// The shader receives 1 for the hardest lead through 4 for the softest.
export const graphiteGrades = ['2H', 'HB', '2B', '6B'];
export const defaultGrade = 'HB';

function contact(point, size) {
  const lean = Math.sin(point.tiltDegrees * Math.PI / 180) ** 2;
  const radius = size * (0.84 + 0.32 * point.pressure) / 2;
  return {...point, major: radius * (1 + 3.6 * lean), minor: radius * (1 + 0.2 * lean)};
}

export function createPencil(emit) {
  return createDryStroke(emit, contact);
}
