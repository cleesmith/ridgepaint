import {createDryStroke} from './dry-stroke.js?v=85';

export const defaultKnife = {shape:'number10', contact:'back', pressure:25, thickness:80, load:100, angle:-36};

export function knifeFootprint(point, size, pointerType, settings, orientation=settings) {
  const pressure = pointerType==='pen' ? point.pressure : (settings.knifePressure ?? defaultKnife.pressure)/100;
  const flexible = settings.knifeShape==='flexible';
  const edge = settings.knifeContact==='edge';
  const major = Math.max(1, size*0.5*(flexible ? 0.82 : 1));
  const breadth = edge ? 0.08 + 0.14*pressure : flexible ? 0.22 + 0.38*pressure : 0.43 + 0.12*pressure;
  const follow = pointerType==='pen' && orientation.knifeFollowTilt!==false && point.tiltDegrees>6;
  const angle = follow ? point.angle : (orientation.knifeAngle ?? defaultKnife.angle)*Math.PI/180;
  return {...point, major, minor:Math.max(0.8,major*breadth), angle, pressure};
}

// A new stroke loads a fresh roll along the whole cutting edge. Pulling it
// across the sheet spends that finite roll by distance, independently of event rate.
export function createBladeStroke(emit, pointerType, settings, size, action, orientation=()=>settings) {
  let previous, travel=0;
  const initialLoad=(settings.knifeLoad ?? defaultKnife.load)/100;
  const rolling=action==='paint' && settings.knifeContact==='edge';
  return createDryStroke((mark,dose)=>{
    if (previous) travel+=Math.hypot(mark.x-previous.x,mark.y-previous.y);
    previous=mark;
    const left=rolling ? Math.max(0,1-travel/(size*(0.8+4.2*initialLoad))) : 1;
    const amount=action==='paint' ? initialLoad*left : 1;
    if (amount>0) emit(mark,dose*amount);
  },(point,diameter)=>knifeFootprint(point,diameter,pointerType,settings,orientation()),0.55,true);
}
