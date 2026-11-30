// Each of these tips deposits paint by distance traveled. The last three
// values in the GPU tip table are wash, ink and express oil respectively.
import {createDryStroke} from './dry-stroke.js?v=8';

export const mediaTips = {wash:4, inkPen:5, expressOil:6};
export const isMediaTip = tool => Object.hasOwn(mediaTips,tool);

export function createMediaStroke(emit, tool) {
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
