export const defaultDrying = 20;
// Work in canvas pixels. A reservoir follows the downhill edge of each wet
// stroke; pigment trails are ordinary WebGPU marks on its original layer.
export const defaultWater = 78;
export const isWaterBrush = tool => tool === 'waterBristle' || tool === 'wash';
// Original Wash edits have no water setting and keep their dry, round tip.
export const isWetStroke = edit => isWaterBrush(edit.tool) && edit.water !== undefined && !edit.action && !edit.alphaLocked;
const maxDrops = 64;
const maxStrokes = 8;

function noise(n) {
  let h = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function collectPools(stroke, gx, gy) {
  const marks = stroke.marks;
  const water = stroke.water / 100;
  if (water <= 0.24 || !marks.length) return [];
  const spacing = Math.max(11, marks[2] * 0.74);
  const pools = new Map();
  const salt = Math.round(marks[0] * 3 + marks[1] * 11);
  // Intersect each wet brush footprint with a few downhill lines. Keep the
  // furthest painted edge in each channel and accumulate the water feeding it.
  for (let i = 0; i < marks.length; i += 8) {
    const x = marks[i], y = marks[i+1], a = marks[i+2], b = marks[i+3];
    const ax = marks[i+4], ay = marks[i+5];
    const across = -gy*x + gx*y, down = gx*x + gy*y;
    const u = -gy*ax + gx*ay, v = gx*ax + gy*ay;
    const spread = Math.max(0.5, Math.hypot(a*u, b*v));
    const slope = (a*a-b*b)*u*v / (spread*spread);
    const halfDepth = a*b/spread;
    const lo = Math.floor((across-spread)/spacing), hi = Math.floor((across+spread)/spacing);
    for (let k = lo; k <= hi; k++) {
      const variety = noise(k + salt);
      const line = (k + 0.1 + 0.8*variety)*spacing;
      const offset = line-across, q = offset/spread;
      if (Math.abs(q) >= 0.97) continue;
      const chord = Math.sqrt(1-q*q);
      const edge = down + offset*slope + 0.78*halfDepth*chord;
      const pool = pools.get(k) ?? {line, edge, feed:0, variety, radius:b};
      pool.edge = Math.max(pool.edge, edge);
      pool.feed += marks[i+6] * chord * (0.55 + marks[i+7]);
      pools.set(k, pool);
    }
  }
  const result = [];
  const washStrength = stroke.tool === 'wash' ? 0.58 - 0.25*water : undefined;
  const strength = stroke.brushOpacity === undefined ? washStrength : (washStrength ?? 1)*stroke.brushOpacity/100;
  for (const {line, edge, feed, variety, radius} of pools.values()) {
    const supply = Math.min(1.5,feed) * (water-0.24)/0.76;
    if (supply < 0.09 + 0.18*variety) continue;
    const width = Math.max(1.1, Math.min(18, radius * (0.034+0.048*variety)));
    const length = Math.min(1600, (radius + 5) * supply * (1.4+6.8*variety));
    result.push({x:-gy*line+gx*edge, y:gx*line+gy*edge,
      radius:width, remaining:length, length, speed:(1.7 + width*(0.9+1.7*variety))*(0.60+0.35*water+0.13*Math.min(1.5,feed)),
      delay:12+Math.floor(15*(1-variety)+8*(1-water)), color:0, strength});
  }
  // Spread the available channels over the stroke, including on large canvases.
  if (result.length <= maxDrops) return result;
  return Array.from({length:maxDrops},(_,i)=>result[Math.floor(i*result.length/maxDrops)]);
}

export function makeWaterFlow(art, gx, gy, layer) {
  const magnitude = Math.hypot(gx,gy);
  if (magnitude < 0.09) return null;
  const colors = [], drops = [];
  function addColor(rgb) {
    let index = colors.findIndex(c => c.every((v,i)=>v===rgb[i]));
    if (index < 0) { index=colors.length; colors.push(Array.from(rgb)); }
    return index;
  }
  for (let i=art.length-1, count=0; i>=0 && count<maxStrokes && drops.length<maxDrops; i--,count++) {
    const edit = art[i];
    if (edit.tool === 'waterRun') {
      for (const d of edit.drops) {
        if (d.remaining>0 && drops.length<maxDrops) drops.push({...d,color:addColor(edit.colors[d.color])});
      }
      break;
    }
    if (!isWetStroke(edit)) break;
    const pools = collectPools(edit,gx/magnitude,gy/magnitude);
    if (!pools.length) continue;
    const color = addColor(edit.color);
    for (const pool of pools.slice(0,maxDrops-drops.length)) drops.push({...pool,color});
  }
  if (!drops.length) return null;
  drops.sort((a,b)=>a.color-b.color);
  return {tool:'waterRun', layer, colors, drops, marks:[], drawn:0};
}

export function advanceWater(edit, gx, gy, width, height, pull=1) {
  const magnitude = Math.hypot(gx,gy);
  if (magnitude < 0.09) return false;
  const ax=gx/magnitude, ay=gy/magnitude;
  let flowing=false;
  for (const drop of edit.drops) {
    if (drop.remaining <= 0) continue;
    if (drop.delay > 0) { drop.delay--; flowing=true; continue; }
    const wet = drop.remaining/drop.length;
    const radius = drop.radius*(0.62+0.38*wet);
    // Keep the existing lifetime of each drop as its travel slows.
    const travel = Math.min(drop.remaining,drop.speed*magnitude*(0.6+0.4*wet));
    const step = travel*pull;
    edit.marks.push(drop.x+ax*step/2,drop.y+ay*step/2, step/2+radius,radius,
      ax,ay, (0.12+2.9*wet*wet)*(drop.strength ?? 1),drop.color);
    drop.x += ax*step;
    drop.y += ay*step;
    drop.remaining = Math.max(0, drop.remaining-travel-(1-magnitude)*drop.speed*0.65);
    if (drop.x < -radius || drop.y < -radius || drop.x > width+radius || drop.y > height+radius) drop.remaining=0;
    if (drop.remaining>0) flowing=true;
  }
  return flowing;
}

export function validWaterFlow(colors,drops,marks) {
  if (!Array.isArray(colors) || colors.length<1 || colors.length>maxDrops ||
      !colors.every(c=>Array.isArray(c) && c.length===4 && c.every(v=>Number.isFinite(v) && v>=0 && v<=1)) ||
      !Array.isArray(drops) || !drops.length || drops.length>maxDrops) return false;
  const validColor = v => Number.isInteger(v) && v>=0 && v<colors.length;
  if (!drops.every(d=>d && Number.isFinite(d.x) && Number.isFinite(d.y) && Number.isFinite(d.radius) && d.radius>=1 && d.radius<=18 &&
    Number.isFinite(d.length) && d.length>0 && d.length<=1600 && Number.isFinite(d.remaining) && d.remaining>=0 && d.remaining<=d.length &&
    Number.isFinite(d.speed) && d.speed>0 && d.speed<=60 && Number.isInteger(d.delay) && d.delay>=0 && d.delay<=35 &&
    (d.strength===undefined || (Number.isFinite(d.strength) && d.strength>0 && d.strength<=1)) && validColor(d.color))) return false;
  for (let i=7; i<marks.length; i+=8) if (!validColor(marks[i])) return false;
  return true;
}
