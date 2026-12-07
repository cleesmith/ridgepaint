export const finishes = ['Opaque','Translucent','Transparent','Metallic'];
export const ivoryBlack = '#29282b';
export const pigments = [
  ['Titanium white','#f9f7ef','Opaque'],['Ivory black',ivoryBlack,'Opaque'],
  ['Yellow ochre','#c89639','Opaque'],['Ultramarine','#38378e','Translucent'],
  ['Burnt sienna','#aa5136','Translucent'],['Rose','#c22775','Transparent'],
  ['Gold','#cba341','Metallic'],['Copper','#bd7654','Metallic'],['Silver','#b9bec6','Metallic']
].map(([name,color,finish])=>({name,color,finish,drift:0}));
export const chromaPastels = [
  ['Curl turquoise','#0090a5'], ['Deep teal','#006d7d'], ['Petrol blue','#325e66'],
  ['Pale mint','#96d4b1'], ['Gray sage','#8ba080'], ['Warm stone','#b2ac99'],
  ['Golden ochre','#a5733d'], ['Terra-cotta','#ae5d45'], ['Ember coral','#b56652'],
  ['Soft charcoal','#3c3f45']
].map(([name,color]) => ({name,color,finish:'Opaque',drift:0}));

export const initialPigment = {name:'',color:'#213029',finish:'Opaque',drift:0};
export function validPigment(p) {
  return p && typeof p.name==='string' && p.name.length<=60 && /^#[0-9a-f]{6}$/i.test(p.color) &&
    finishes.includes(p.finish) && Number.isInteger(p.drift) && Math.abs(p.drift)<=45;
}
export function validStudioPaint(p) {
  const percent = v => v===undefined || Number.isInteger(v) && v>=0 && v<=100;
  return p && percent(p.knifeThickness) && percent(p.knifeLoad) && percent(p.knifePressure) &&
    (p.knifeAngle===undefined || Number.isInteger(p.knifeAngle) && Math.abs(p.knifeAngle)<=180) &&
    (p.knifeFollowTilt===undefined || typeof p.knifeFollowTilt==='boolean') &&
    (p.knifeShape===undefined || ['number10','flexible'].includes(p.knifeShape)) &&
    (p.knifeContact===undefined || ['back','edge'].includes(p.knifeContact)) &&
    percent(p.water) && percent(p.inkWater) && percent(p.tiltAmount) && validPigment(p.current) && Array.isArray(p.custom) && p.custom.every(validPigment) &&
    (p.flatThickness===undefined || Number.isInteger(p.flatThickness) && p.flatThickness>=0 && p.flatThickness<=100) &&
    Number.isInteger(p.load) && p.load>=0 && p.load<=100 &&
    (p.tiltAngle===undefined || Number.isInteger(p.tiltAngle) && p.tiltAngle>=0 && p.tiltAngle<=359) &&
    ['Level','Down','Left','Up','Right','Custom','Device'].includes(p.tilt);
}
export function freshPaint() { return {current:{...initialPigment},custom:[],load:100,flatThickness:70,tilt:'Level'}; }

// Device angles use the natural portrait axes. Convert downhill to display pixels.
export function downhill(beta,gamma,screenAngle) {
  if (![beta,gamma,screenAngle].every(Number.isFinite)) return null;
  const rad=Math.PI/180, pitch=beta*rad, roll=gamma*rad, a=screenAngle*rad;
  const x=Math.cos(pitch)*Math.sin(roll), y=Math.sin(pitch);
  return [x*Math.cos(a)+y*Math.sin(a),y*Math.cos(a)-x*Math.sin(a)];
}
