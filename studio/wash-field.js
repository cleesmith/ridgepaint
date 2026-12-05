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
export function washRuns(art) {
  if (!art.some(e=>e.tool==='wetWash')) return art;
  const result=[];
  for (const edit of art) {
    if (edit.tool!=='wetWash') { result.push(edit); continue; }
    let run=result.at(-1);
    if (run?.tool!=='wetWash') {
      run={tool:'wetWash',group:edit,tiles:new Map(),marks:[]};
      result.push(run);
    }
    for (const [key,tile] of edit.tiles) run.tiles.set(key,tile);
  }
  return result;
}
export function openWash(art,layer,size) {
  const last=art.at(-1);
  const tiles=new Map(), wet=new Map();
  let first;
  for (let i=art.length-1;i>=0 && art[i].tool==='wetWash';i--) {
    first=art[i];
    for (const [key,tile] of first.tiles) {
      if (tiles.has(key)) continue;
      tiles.set(key,tile);
      const flags=wetEdges(tile);
      if (flags) wet.set(key,flags);
    }
  }
  return {tiles,wet,first,owner:last?.tool==='wetWash'?last:null,layer,size,revision:0};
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
  if (!film || film.until <= now) return 0;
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
export function addWashDab(field,edit,mark,dose,moisture=0) {
  const {major,minor,x,y,angle,pressure}=mark;
  const c=Math.cos(angle),s=Math.sin(angle);
  const halo=moisture>0 ? Math.min(18,6+.18*major) : 0;
  const reachX=Math.hypot(major*c,minor*s)+3+halo, reachY=Math.hypot(major*s,minor*c)+3+halo;
  const loX=Math.max(0,Math.floor((x-reachX)/2)),hiX=Math.min(Math.ceil(field.size.width/2)-1,Math.ceil((x+reachX)/2));
  const loY=Math.max(0,Math.floor((y-reachY)/2)),hiY=Math.min(Math.ceil(field.size.height/2)-1,Math.ceil((y+reachY)/2));
  const water=edit.water/100, strength=(edit.opacity/100)*Math.min(1,dose*2)*(0.52+0.65*pressure);
  // A soft wash and a bristle wash share water physics but retain different tip contact.
  const bristles=edit.tip==='waterBristle';
  for(let ty=Math.floor(loY/tileSide);ty<=Math.floor(hiY/tileSide);ty++){
    for(let tx=Math.floor(loX/tileSide);tx<=Math.floor(hiX/tileSide);tx++){
      const key=tileKey(tx,ty),ox=tx*tileSide,oy=ty*tileSide;
      let tile,flags=field.wet.get(key)??0;
      for(let cy=Math.max(oy,loY);cy<=Math.min(oy+tileSide-1,hiY);cy++){
        for(let cx=Math.max(ox,loX);cx<=Math.min(ox+tileSide-1,hiX);cx++){
          const dx=cx*2+1-x,dy=cy*2+1-y,u=(c*dx+s*dy)/major,v=(-s*dx+c*dy)/minor;
          const radius=Math.sqrt(u*u+v*v);
          const ix=cx-ox,iy=cy-oy,i=4*(iy*tileSide+ix);
          if (moisture>0) {
            const dxTip=(c*dx+s*dy)/(major+halo),dyTip=(-s*dx+c*dy)/(minor+halo);
            const fringe=Math.min(1,Math.max(0,(1-Math.hypot(dxTip,dyTip))*5));
            const base=Math.round(2600*moisture*fringe);
            if (base>0) {
              tile??=ownTile(field,edit,key);
              if (waterAt(tile,i)<base) writeWater(tile,i,base);
              flags |= 1 | (ix===0?2:0) | (ix===tileSide-1?4:0) | (iy===0?8:0) | (iy===tileSide-1?16:0);
            }
          }
          if(radius>=1.04) continue;
          const edge=Math.min(1,Math.max(0,(1.04-radius)/(bristles?.15:.29)));
          const tooth=((Math.imul(cx+17,1597334677)^Math.imul(cy+9,3812015801))>>>8&255)/255;
          const tuft=bristles ? 0.83+0.17*Math.sin(u*major*.91+0.65*Math.sin(v*3))*Math.min(1,radius+.25) : 1;
          const contact=edge*edge*tuft*(.91+.09*tooth)*strength;
          if(contact<.002) continue;
          tile??=ownTile(field,edit,key);
          const oldWater=waterAt(tile,i);
          const w=Math.min(max,oldWater+Math.round(contact*(edit.clearWater ? water : .06+.94*water)*2100));
          const alpha=edit.clearWater?0:contact*(.62-.22*water);
          if(alpha>0){
            const keep=1-alpha;
            for(let j=0;j<3;j++) tile[i+j]=Math.round((tile[i+j]&max)*keep+edit.color[j]*alpha*max);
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
