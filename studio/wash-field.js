// Each 2 × 2 canvas pixel cell carries premultiplied pigment and water. Keep stroke
// outcomes on the CPU so history and files never have to run a fluid step again.
export const tileSide = 64, cellSize = 2, tileSpan = tileSide * cellSize;
const stride = 65536, max = 4095, words = tileSide * tileSide * 4;
export const tileKey = (x,y) => y * stride + x;
export const tileX = key => key % stride;
export const tileY = key => Math.floor(key / stride);
export const newTile = () => new Uint16Array(words);

export function waterAt(tile,i) {
  return (tile[i] >>> 12) | ((tile[i+1] >>> 12) << 4) | ((tile[i+2] >>> 12) << 8);
}
function writeWater(tile,i,w) {
  tile[i] = (tile[i]&max) | ((w&15)<<12);
  tile[i+1] = (tile[i+1]&max) | ((w&240)<<8);
  tile[i+2] = (tile[i+2]&max) | ((w&3840)<<4);
}
export function wetEdges(tile) {
  let flags=0;
  for (let y=0;y<tileSide;y++) for (let x=0;x<tileSide;x++) {
    if (!waterAt(tile,4*(y*tileSide+x))) continue;
    flags |= 1;
    if (!x) flags |= 2;
    if (x===tileSide-1) flags |= 4;
    if (!y) flags |= 8;
    if (y===tileSide-1) flags |= 16;
  }
  return flags;
}
export function frozenTile(tile) {
  const dry = tile.slice();
  for (let i=0;i<dry.length;i+=4) writeWater(dry,i,0);
  return dry;
}

// One translucent watercolor film per consecutive run on a layer. A new pass
// replaces the older version of each changed tile rather than overprinting it.
// Wax is carried by its own fixed pigment plane. It can be added to a live
// wash without splitting the wash into two films or ending its drying clock.
export function waxOnWash(edit) {
  return edit.tool==='chinaMarker' && !edit.action && !edit.alphaLocked;
}
export function washTail(art) {
  return art.findLast(edit=>!waxOnWash(edit));
}
export function sameWashRange(a,b) {
  return a?.[0]===b?.[0] && a?.[1]===b?.[1];
}
export function washRuns(art) {
  if (!art.some(e=>e.tool==='wetWash')) return art;
  const result=[];
  let run;
  for (const edit of art) {
    if (edit.tool!=='wetWash') {
      result.push(edit);
      if (!waxOnWash(edit)) run=null;
      continue;
    }
    if (!run || !sameWashRange(run.panelRange,edit.panelRange)) {
      run={tool:'wetWash',group:edit,panelRange:edit.panelRange,tiles:new Map(),marks:[]};
      result.push(run);
    }
    for (const [key,tile] of edit.tiles) run.tiles.set(key,tile);
  }
  return result;
}
export function openWash(art,layer,size,range=washTail(art)?.panelRange) {
  const last=washTail(art);
  const tiles=new Map(), wet=new Map();
  let first;
  for (let i=art.length-1;i>=0;i--) {
    if (waxOnWash(art[i])) continue;
    if (art[i].tool!=='wetWash' || !sameWashRange(art[i].panelRange,range)) break;
    first=art[i];
    for (const [key,tile] of first.tiles) {
      if (tiles.has(key)) continue;
      tiles.set(key,tile);
      const flags=wetEdges(tile);
      if (flags) wet.set(key,flags);
    }
  }
  return {tiles,wet,first,owner:first?last:null,layer,size,revision:0};
}
export function ownTile(field,edit,key) {
  let tile=edit.tiles.get(key);
  if (!tile || field.reading?.get(key)===tile) {
    tile=field.tiles.get(key)?.slice() ?? newTile();
    edit.tiles.set(key,tile);
    field.tiles.set(key,tile);
  }
  edit.pending.add(key);
  return tile;
}
// Blank prewetted paper has one drying time for the whole layer. Materialize
// water only where the brush arrives or where an exposed wash already has pigment.
// Fraction lost per millisecond on paper of average absorbency.
export function evaporationRate(speed) {
  return (.0005 + .009 * (speed / 100) ** 2) / 55;
}
export function paperMoisture(film, now) {
  if (!film || film.until <= now || (film.cells && film.dryCells===film.cells)) return 0;
  return Math.min(1,(film.until-now)/film.duration);
}
export function wetExistingWash(field, edit) {
  for (const [key,source] of field.tiles) {
    let tile;
    for (let i=0;i<source.length;i+=4) {
      if (!source[i+3] || waterAt(source,i)>=2600) continue;
      tile??=ownTile(field,edit,key);
      writeWater(tile,i,2600);
    }
    if (tile) field.wet.set(key,wetEdges(tile));
  }
}
// Dry the liquid channel with the same oriented tip used to deposit water.
export function dryWashDab(field,edit,mark,now) {
  const {x,y,major,minor,angle}=mark, c=Math.cos(angle), s=Math.sin(angle);
  const rx=Math.hypot(major*c,minor*s), ry=Math.hypot(major*s,minor*c);
  const width=Math.ceil(field.size.width/2),height=Math.ceil(field.size.height/2);
  const left=Math.max(Math.floor((edit.panelRange?.[0] ?? 0)/2),Math.floor((x-rx)/2));
  const right=Math.min(edit.panelRange ? Math.ceil(edit.panelRange[1]/2)-1 : width-1,Math.floor((x+rx)/2));
  const top=Math.max(0,Math.floor((y-ry)/2)),bottom=Math.min(height-1,Math.floor((y+ry)/2));
  const film=edit.paperFilm ?? edit.brushFilm;
  const onFilm=paperMoisture(film,now)>0;
  let changed=false;
  for (let ty=Math.floor(top/tileSide);ty<=Math.floor(bottom/tileSide);ty++) {
    for (let tx=Math.floor(left/tileSide);tx<=Math.floor(right/tileSide);tx++) {
      const key=tileKey(tx,ty), source=field.tiles.get(key);
      if (!field.wet.has(key) && !onFilm) continue;
      const ox=tx*tileSide,oy=ty*tileSide;
      const priorMask=film?.excluded?.get(key);
      let tile,mask;
      for (let cy=Math.max(top,oy);cy<=Math.min(bottom,oy+tileSide-1);cy++) {
        for (let cx=Math.max(left,ox);cx<=Math.min(right,ox+tileSide-1);cx++) {
          const dx=cx*2+1-x,dy=cy*2+1-y;
          const radius=Math.hypot((c*dx+s*dy)/major,(-s*dx+c*dy)/minor);
          if (radius>=1) continue;
          const keep=1-Math.min(1,(1-radius)*7)*edit.opacity/100;
          const cell=(cy-oy)*tileSide+cx-ox,i=cell*4;
          if (source) {
            const old=waterAt(source,i), next=Math.round(old*keep);
            if (next<old) {
              tile??=ownTile(field,edit,key);
              writeWater(tile,i,next);
            }
          }
          if (onFilm) {
            const old=priorMask?.[cell] ?? 0, next=255-Math.round((255-old)*keep);
            if (next>old) {
              edit.paperFilm??={...film,cells:(edit.panelRange ? Math.ceil(edit.panelRange[1]/2)-Math.floor(edit.panelRange[0]/2) : width)*height,dryCells:film.dryCells??0,excluded:new Map(film.excluded)};
              mask??=priorMask?.slice() ?? new Uint8Array(tileSide*tileSide);
              mask[cell]=next;
              if (next===255) edit.paperFilm.dryCells++;
            }
          }
        }
      }
      if (mask) edit.paperFilm.excluded.set(key,mask);
      if (tile) {
        const flags=wetEdges(tile);
        if (flags) field.wet.set(key,flags); else field.wet.delete(key);
      }
      if (tile || mask) changed=true;
    }
  }
  return changed;
}
export function addWashDab(field,edit,mark,dose,moisture=0) {
  const {major,minor,x,y,angle,pressure}=mark;
  const c=Math.cos(angle),s=Math.sin(angle);
  const halo=moisture>0 ? Math.min(18,6+.18*major) : 0;
  const reachX=Math.hypot(major*c,minor*s)+3+halo, reachY=Math.hypot(major*s,minor*c)+3+halo;
  const loX=Math.max(Math.floor((edit.panelRange?.[0] ?? 0)/2),Math.floor((x-reachX)/2));
  const hiX=Math.min(Math.ceil((edit.panelRange?.[1] ?? field.size.width)/2)-1,Math.ceil((x+reachX)/2));
  const loY=Math.max(0,Math.floor((y-reachY)/2)),hiY=Math.min(Math.ceil(field.size.height/2)-1,Math.ceil((y+reachY)/2));
  const water=edit.water/100, strength=(edit.opacity/100)*Math.min(1,dose*2)*(0.52+0.65*pressure);
  // Most water in a loaded gouache brush stays in the paint. Strong dilution
  // releases more free water; pre-wet paper and the Water brush supply their own.
  const gouache = edit.opaqueWatercolor && !edit.clearWater;
  const freeWater = gouache ? .025 + .33 * water**6 : 1;
  const waterLimit = Math.round(max * freeWater);
  const waterDose = (edit.clearWater ? water : .06+.94*water) * 2100 * freeWater;
  const dilution = water**5;
  const pigmentLoad = gouache ? 3.5 - 2.1*dilution : .62 - .22*water;
  // A soft wash and a bristle wash share water physics but retain different tip contact.
  const bristles=edit.tip==='waterBristle';
  const edgeWidth = (bristles ? .15 : .29) * (gouache ? .34+.45*dilution : 1);
  for(let ty=Math.floor(loY/tileSide);ty<=Math.floor(hiY/tileSide);ty++){
    for(let tx=Math.floor(loX/tileSide);tx<=Math.floor(hiX/tileSide);tx++){
      const key=tileKey(tx,ty),ox=tx*tileSide,oy=ty*tileSide;
      const excluded=edit.brushFilm?.excluded?.get(key);
      let tile,flags=field.wet.get(key)??0;
      for(let cy=Math.max(oy,loY);cy<=Math.min(oy+tileSide-1,hiY);cy++){
        for(let cx=Math.max(ox,loX);cx<=Math.min(ox+tileSide-1,hiX);cx++){
          const dx=cx*2+1-x,dy=cy*2+1-y,u=(c*dx+s*dy)/major,v=(-s*dx+c*dy)/minor;
          const radius=Math.sqrt(u*u+v*v);
          const ix=cx-ox,iy=cy-oy,i=4*(iy*tileSide+ix);
          if (moisture>0) {
            const dxTip=(c*dx+s*dy)/(major+halo),dyTip=(-s*dx+c*dy)/(minor+halo);
            const fringe=Math.min(1,Math.max(0,(1-Math.hypot(dxTip,dyTip))*5));
            const base=Math.round(2600*moisture*fringe*(1-(excluded?.[i/4]??0)/255));
            if (base>0) {
              tile??=ownTile(field,edit,key);
              if (waterAt(tile,i)<base) writeWater(tile,i,base);
              flags |= 1 | (ix===0?2:0) | (ix===tileSide-1?4:0) | (iy===0?8:0) | (iy===tileSide-1?16:0);
            }
          }
          if(radius>=1.04) continue;
          const edge=Math.min(1,Math.max(0,(1.04-radius)/edgeWidth));
          const tooth=((Math.imul(cx+17,1597334677)^Math.imul(cy+9,3812015801))>>>8&255)/255;
          const tuft=bristles ? 0.83+0.17*Math.sin(u*major*.91+0.65*Math.sin(v*3))*Math.min(1,radius+.25) : 1;
          const contact=edge*edge*tuft*(.91+.09*tooth)*strength;
          if(contact<.002) continue;
          tile??=ownTile(field,edit,key);
          const oldWater=waterAt(tile,i);
          // Saturating a dry stroke with more gouache must never dry a pre-wet cell.
          const addedWater = Math.min(Math.max(0,waterLimit-oldWater), Math.round(contact*waterDose));
          const w=oldWater+addedWater;
          const alpha=edit.clearWater ? 0 : Math.min(1, contact*pigmentLoad);
          if(alpha>0){
            const keep=1-alpha;
            // Fine tooth stays fixed to the paper. A slower variation across the
            // wide axis leaves a faint trace of bristle direction within the fill.
            let tone = 1;
            if (gouache) {
              const across = u*major;
              const band = .5 + .5*Math.sin(.43*across + .9*Math.sin(.16*across));
              tone -= .014*(1-tooth) + (bristles ? .026 : .012)*band;
            }
            for(let j=0;j<3;j++) tile[i+j]=Math.round((tile[i+j]&max)*keep+edit.color[j]*tone*alpha*max);
            tile[i+3]=Math.round(tile[i+3]*keep+max*alpha);
          }
          writeWater(tile,i,w);
          if(w>0) flags|=1 | (ix===0?2:0) | (ix===tileSide-1?4:0) | (iy===0?8:0) | (iy===tileSide-1?16:0);
        }
      }
      if(flags) field.wet.set(key,flags);
    }
  }
  field.revision++;
}

export function activeTiles(field) {
  const active=new Set(field.wet.keys());
  for(const [key,flags] of field.wet) {
    const x=tileX(key),y=tileY(key);
    if((flags&2) && x>0) active.add(key-1);
    if((flags&4) && (x+1)*tileSpan<field.size.width) active.add(key+1);
    if((flags&8) && y>0) active.add(key-stride);
    if((flags&16) && (y+1)*tileSpan<field.size.height) active.add(key+stride);
  }
  return [...active];
}
// A one-cell halo allows neighboring tiles to exchange the same flux across their seam.
export function paddedTiles(tiles,keys) {
  const side=tileSide+2,out=new Uint16Array(keys.length*side*side*4);
  keys.forEach((key,z)=>{
    const tx=tileX(key),ty=tileY(key);
    for(let y=-1;y<=tileSide;y++){
      const dy=y<0?-1:y===tileSide?1:0;
      if(ty+dy<0) continue;
      const row=((y+tileSide)%tileSide)*tileSide*4, target=((z*side+y+1)*side)*4;
      const center=tiles.get(tileKey(tx,ty+dy));
      if(center) out.set(center.subarray(row,row+tileSide*4),target+4);
      const left=tx>0 && tiles.get(tileKey(tx-1,ty+dy)),right=tiles.get(tileKey(tx+1,ty+dy));
      if(left) out.set(left.subarray(row+(tileSide-1)*4,row+tileSide*4),target);
      if(right) out.set(right.subarray(row,row+4),target+(side-1)*4);
    }
  });
  return out;
}
