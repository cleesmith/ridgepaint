// These numbers identify each brush in the shared WebGPU tip shader.
import {createDryStroke} from './dry-stroke.js?v=8';

export const mediaTips = {wash:4, inkPen:5, expressOil:6, waterBristle:7};
export const isMediaTip = tool => Object.hasOwn(mediaTips,tool);

export function createMediaStroke(emit, tool) {
  if (tool === 'waterBristle') {
    let lastPoint, angle = 0;
    return createDryStroke(emit,(point,size)=>{
      const dx = point.x - (lastPoint?.x ?? point.x);
      const dy = point.y - (lastPoint?.y ?? point.y);
      if (Math.hypot(dx,dy)>0.2) angle = Math.atan2(dy,dx)+Math.PI/2;
      else if (!lastPoint && point.tiltDegrees>6) angle=point.angle;
      lastPoint=point;
      // Size is a percentage of this mop's maximum width (460 canvas pixels).
      const radius = Math.max(0.8,size*2.3*(0.52+0.85*point.pressure));
      return {...point,major:radius,minor:Math.max(0.7,radius*0.56),angle};
    });
  }
  return createDryStroke(emit,(point,size)=>{
    const p=point.pressure;
    if (tool==='inkPen') {
      const radius=Math.max(0.55,size*(0.10+0.90*p)/2);
      return {...point,major:radius,minor:radius,angle:0};
    }
    if (tool==='wash') {
      const radius=Math.max(0.8,size*(0.65+0.65*p)/2);
      return {...point,major:radius,minor:radius,angle:0};
    }
    // The flat oil tip has a diagonal working edge on a trackpad or upright pen.
    const radius=Math.max(0.9,size*(0.68+0.55*p)/2);
    const angle=point.tiltDegrees>6 ? point.angle : -Math.PI/4;
    return {...point,major:radius,minor:Math.max(0.65,radius*0.56),angle};
  });
}
