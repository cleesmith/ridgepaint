// Palette coordinates are fixed so a mix reopens at the same scale on every device.
import {knifeSteps} from './knife-steps.js?v=17';

export const boardWidth = 272, boardHeight = 160;
export const mixerModes = ['knife', 'dab', 'pick'];
export const hexColor = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
export const starterPaint = [
  {x:82, y:70, color:'#174ac5'}, {x:124, y:70, color:'#ffdd24'},
  {x:193, y:45, color:'#ce332a'}, {x:205, y:112, color:'#ffffff'}
];

export function validPalette(log, allowBlade = true, allowOpaqueFilm = true) {
  const coord = (v, max) => Number.isInteger(v) && v >= 0 && v < max;
  return Array.isArray(log) && log.every(item => {
    if (!item || typeof item !== 'object') return false;
    if ('opaqueFilm' in item && (!allowOpaqueFilm || item.opaqueFilm !== true || !['tap','fold'].includes(item.knife))) return false;
    if ('color' in item) return hexColor(item.color) && coord(item.x, boardWidth) && coord(item.y, boardHeight);
    if ('knife' in item) {
      if (!allowBlade) return false;
      if (item.knife==='wipe') return true;
      if (item.knife==='tap') return coord(item.x,boardWidth) && coord(item.y,boardHeight);
      if (item.knife!=='fold') return false;
    }
    const path = item.path;
    return Array.isArray(path) && path.length >= 4 && path.length % 2 === 0 &&
      path.every((value,i) => coord(value, i % 2 ? boardHeight : boardWidth));
  });
}

// Live strokes and imported strokes go through the same resampling, including the last fraction.
export function knifeDrag(x, y, push) {
  let last = {x,y,major:20}, anchor = last;
  return {
    move(x,y) {
      const marks = [];
      last = {x,y,major:20};
      anchor = knifeSteps(anchor,last,marks,false);
      if (marks.length) push(marks);
    },
    finish() {
      const marks = [];
      knifeSteps(anchor,last,marks,true);
      if (marks.length) push(marks);
    }
  };
}
