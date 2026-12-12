// These numbers identify each brush in the shared WebGPU tip shader.
import {isWaterBrush} from './watercolor.js?v=119';
import {createDryStroke} from './dry-stroke.js?v=85';

export const mediaTips = {wash:4, inkPen:5, expressOil:6, waterBristle:7, dipPen:10, roundOil:11, chinaMarker:12};
export const defaultInkWater = 50;
export const isFlatOil = tool => tool === 'expressOil' || tool === 'roundOil';
export const isMediaTip = tool => Object.hasOwn(mediaTips,tool);

export function createMediaStroke(emit, tool, inputType) {
  if (isWaterBrush(tool)) {
    const flatWash = tool === 'wash';
    let lastPoint, angle = flatWash ? Math.PI/2 : 0;
    return createDryStroke(emit,(point,size)=>{
      const dx = point.x - (lastPoint?.x ?? point.x);
      const dy = point.y - (lastPoint?.y ?? point.y);
      if (Math.hypot(dx,dy)>0.2) angle = Math.atan2(dy,dx)+Math.PI/2;
      else if (!lastPoint && point.tiltDegrees>6) angle=point.angle;
      lastPoint=point;
      // Both water brushes use the same size scale for side-by-side comparisons.
      const radius = Math.max(0.8,size*2.3*(0.52+0.85*point.pressure));
      return {...point,major:radius,minor:Math.max(0.7,radius*(flatWash ? 0.42 : 0.56)),angle};
    });
  }
  return createDryStroke(emit,(point,size)=>{
    const p=point.pressure;
    if (tool === 'chinaMarker') {
      const width = inputType === 'pen' ? 0.32 + 0.68*p : 1;
      const radius = Math.max(0.5, size*width/2);
      return {...point,major:radius,minor:radius,angle:0};
    }
    if (tool === 'dipPen') {
      // A mouse or finger gets the selected width. A pen can flex from a fine line to that width.
      const flex = inputType === 'pen' ? 0.06 + 0.94*p : 1;
      const radius = Math.max(0.5, size * flex / 2);
      return {...point, major:radius, minor:radius, angle:0};
    }
    if (tool==='inkPen') {
      const radius=Math.max(0.55,size*(0.10+0.90*p)/2);
      return {...point,major:radius,minor:radius,angle:0};
    }
    const radius=Math.max(0.9,size*(0.68+0.55*p)/2);
    if (tool === 'roundOil') return {...point,major:radius,minor:radius,angle:0};
    // The flat oil tip has a diagonal working edge on a trackpad or upright pen.
    const angle=point.tiltDegrees>6 ? point.angle : -Math.PI/4;
    return {...point,major:radius,minor:Math.max(0.65,radius*0.56),angle};
  });
}
