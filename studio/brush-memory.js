import {isMediaTip} from './media-brushes.js?v=119';
import {isPastel} from './pastel.js?v=85';
import {freshPaint, validPigment} from './pigments.js?v=85';
import {graphiteGrades, defaultGrade} from './pencil.js?v=85';

const defaultSizes = {paint:18, knife:80, wash:80, waterBristle:99, inkPen:12, dipPen:100,
  expressOil:64, roundOil:64, airbrush:100, pencil:5, chinaMarker:12, charcoal:32, chalk:100, oilPastel:100,
  thumbRub:100, flat:108, rake:144, pixel:1};
export const sizeKey = brush => Object.hasOwn(defaultSizes, brush) ? brush : 'paint';

export const actionKey = brush => ['knife','pixel'].includes(brush) ? brush : 'other';

export function sizeRange(brush) {
  const medium = isMediaTip(brush) || brush === 'airbrush';
  const wide = isPastel(brush) || ['thumbRub','flat','rake','knife'].includes(brush);
  return {min:medium || brush === 'pencil' || brush === 'pixel' ? 1 : 3,
    max:medium ? 100 : wide ? 224 : 56};
}

const within = (v,min,max) => Number.isInteger(v) && v >= min && v <= max;
const percent = (v,fallback) => within(v,0,100) ? v : fallback;
const actionOr = (v,fallback) => ['paint','erase','smudge'].includes(v) ? v : fallback;

// A painting owns its custom palette, layers, paper and tilt. Only keep paint on the tool.
export function brushPaintSettings(paint) {
  const {current, load, flatThickness, knifeThickness, knifeLoad, knifeShape, knifeContact, knifePressure, knifeAngle, knifeFollowTilt, water, inkWater, clearWater, spotDry, drying, rubMedium, opaqueWatercolor} = paint;
  return {current, load, flatThickness, knifeThickness, knifeLoad, knifeShape, knifeContact, knifePressure, knifeAngle, knifeFollowTilt, water, inkWater, clearWater, spotDry, drying, rubMedium, opaqueWatercolor};
}

export function brushSetup(record, recentBrush) {
  const known = id => typeof id === 'string' &&
    (id === 'round' || (id !== 'paint' && Object.hasOwn(defaultSizes,id)));
  const brush = known(record?.brush) ? record.brush : known(recentBrush) ? recentBrush : 'round';
  const sizes = {...defaultSizes};
  for (const key of Object.keys(sizes)) {
    const {min,max} = sizeRange(key);
    if (within(record?.sizes?.[key],min,max)) sizes[key] = record.sizes[key];
  }
  const paint = freshPaint();
  const saved = record?.paint;
  if (validPigment(saved?.current)) {
    const {name,color,finish,drift} = saved.current;
    paint.current = {name,color,finish,drift};
  }
  for (const key of ['load','flatThickness','knifeThickness','knifeLoad','knifePressure','water','inkWater','rubMedium']) {
    if (within(saved?.[key],0,100)) paint[key] = saved[key];
  }
  if (['number10','flexible'].includes(saved?.knifeShape)) paint.knifeShape=saved.knifeShape;
  if (['back','edge'].includes(saved?.knifeContact)) paint.knifeContact=saved.knifeContact;
  if (within(saved?.knifeAngle,-180,180)) paint.knifeAngle=saved.knifeAngle;
  if (typeof saved?.knifeFollowTilt==='boolean') paint.knifeFollowTilt=saved.knifeFollowTilt;
  if (within(saved?.drying,1,100)) paint.drying = saved.drying;
  if (typeof saved?.clearWater === 'boolean') paint.clearWater = saved.clearWater;
  if (saved?.opaqueWatercolor === true) paint.opaqueWatercolor = true;
  if (saved?.spotDry === true) paint.spotDry = true;
  const actions = {knife:record?.actions?.knife==='erase' ? 'erase' : 'paint',pixel:actionOr(record?.actions?.pixel,'erase'),other:actionOr(record?.actions?.other,'paint')};
  const action = brush === 'thumbRub' ? 'smudge' : actions[actionKey(brush)];
  return {brush, sizes, paint, actions, action, opacity:percent(record?.opacity,100),
    thickness:percent(record?.thickness,0), rakeThickness:percent(record?.rakeThickness,defaultRakeThickness),
    grade:graphiteGrades.includes(record?.grade) ? record.grade : defaultGrade,
    grip:['auto','edge','side'].includes(record?.grip) ? record.grip : 'auto'};
}

export const defaultRakeThickness = 80;
const store = 'preferences', key = 'lastBrush.v1';
let database, pendingRecord;

export function readBrushPreference() {
  // Storage may be blocked in a private window. Always let the painter start.
  return new Promise(resolve => {
    const timer = setTimeout(() => finish(), 1200);
    function finish(value) {
      clearTimeout(timer);
      resolve(value);
    }
    try {
      const open = indexedDB.open('ridgepaint.preferences',1);
      open.onupgradeneeded = () => open.result.createObjectStore(store);
      open.onerror = open.onblocked = () => finish();
      open.onsuccess = () => {
        const db = open.result;
        db.onversionchange = () => { database = undefined; db.close(); };
        const read = db.transaction(store).objectStore(store).get(key);
        read.onsuccess = () => {
          database = db;
          if (pendingRecord) {
            saveBrushPreference(pendingRecord);
            pendingRecord = undefined;
          }
          finish(read.result);
        };
        read.onerror = () => { db.close(); finish(); };
      };
    } catch { finish(); }
  });
}

export function saveBrushPreference(record) {
  // If storage opens late, keep the most recent deliberate change.
  if (!database) { pendingRecord = record; return; }
  try { database.transaction(store,'readwrite').objectStore(store).put(record,key); }
  catch { /* Local storage can be unavailable while drawing still works. */ }
}
