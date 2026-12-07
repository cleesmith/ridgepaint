import {createDryStroke} from './dry-stroke.js?v=85';

export const isPastel = tool => tool === 'chalk' || tool === 'oilPastel';

export const defaultRubMedium = 50;

export function createThumbRub(emit) {
  return createDryStroke(emit, (point,size) => {
    const radius = size * (0.36 + 0.28 * point.pressure);
    return {...point,major:radius,minor:radius * 0.86,angle:point.angle};
  });
}

export function createPastel(emit, tool, pointerType) {
  const oil = tool === 'oilPastel';
  return createDryStroke(emit, (point, size) => {
    // A trackpad or finger uses the face. An upright Pencil uses the corner.
    const pen = pointerType === 'pen';
    const side = pen ? Math.sin(Math.min(90, point.tiltDegrees) * Math.PI / 180) : 1;
    const radius = size * (0.84 + 0.32 * point.pressure) / 2;
    const major = Math.max(0.8, radius * (0.34 + 0.66 * side));
    const minor = Math.max(0.7, radius * (0.29 + (oil ? 0.32 : 0.16) * side));
    const angle = pen && point.tiltDegrees > 4 ? point.angle : Math.PI * 0.4;
    return {...point, major, minor, angle};
  });
}
