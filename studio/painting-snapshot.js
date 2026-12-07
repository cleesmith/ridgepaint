// A snapshot contains only the current material in each layer and on the palette.
import {boardWidth,boardHeight,hexColor,mixerModes} from './mixer-data.js?v=77';
import {tileSide,tileSpan,tileX,tileY,wetEdges} from './wash-field.js?v=73';
import {validSize,papers} from './sheet.js?v=18';
import {modeIndex} from './blend-modes.js?v=56';
import {validStudioPaint} from './pigments.js?v=85';
import {openImage} from './image-files.js?v=50';
import {minScale,maxScale} from './layer-placement.js?v=91';

import {validLettering} from './lettering.js?v=87';

import {dimensions,checkPhoto} from './paperback.js?v=88';
export const mirrorSignature='RIDGEX01';
export const coverSignature='RIDGEC01';
export const textSnapshotSignature='RIDGEPTZ';
export const snapshotSignature='RIDGEPTY';
const text=new TextEncoder(), cells=tileSide*tileSide;
const boardBytes={color:boardWidth*boardHeight*4,height:boardWidth*boardHeight*2,body:boardWidth*boardHeight*8,blade:32};
function check(value) { if (!value) throw new Error('This Painter snapshot is damaged or incompatible.'); }
function between(n,lo,hi) { return Number.isFinite(n) && n>=lo && n<=hi; }
function whole(n,lo,hi) { return Number.isSafeInteger(n) && between(n,lo,hi); }

// Store the present metallic surface at a few lamp directions. Deltas are zero
// outside the reflective pigment and compress well even on a mostly painted layer.
export function relitColor(clip,angle) {
  const light=clip.lighting;
  if (!light || angle%360===light.angle) return clip;
  const to=angle%360, samples=light.samples;
  const stops=[...samples,{angle:light.angle}].sort((a,b)=>a.angle-b.angle);
  const hi=stops.find(s=>s.angle>=to)??stops[0];
  const lo=stops.findLast(s=>s.angle<=to)??stops.at(-1);
  const t=lo===hi?0:((to-lo.angle+360)%360)/((hi.angle-lo.angle+360)%360);
  const color=clip.color.slice();
  for (let i=0,j=0;i<color.length;i+=4) for (let k=0;k<3;k++,j++) {
    const base=color[i+k],a=(base+(lo.delta?.[j]??0))&255,b=(base+(hi.delta?.[j]??0))&255;
    color[i+k]=Math.round(a+(b-a)*t);
  }
  return {...clip,color};
}

export async function packSnapshot(settings, capture, palette, signal) {
  const parts=[], surfaces=[];
  let offset=0;
  async function store(data,compress=true) {
    let blob=data instanceof Blob ? data : new Blob([data]);
    const ref={at:offset,bytes:blob.size};
    if (compress && blob.size && typeof CompressionStream==='function') {
      const packed=await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
      if (packed.size<blob.size) { blob=packed;ref.gzip=true; }
    }
    signal?.throwIfAborted();
    ref.size=blob.size;parts.push(blob);offset+=blob.size;return ref;
  }
  for (let slot=0;slot<settings.layers.length;slot++) {
    signal?.throwIfAborted();
    const {pixels,photo,wash,film,flags}=await capture(slot);
    const surface={flags};
    if (photo) surface.photo={image:await store(photo.image.blob,false),pose:photo.pose,text:photo.image.text};
    if (pixels) {
      const {x,y,width,height,color,depth,wax}=pixels;
      surface.pixels={x,y,width,height,color:await store(color)};
      if (depth) surface.pixels.depth=await store(depth);
      if (wax) surface.pixels.wax=await store(wax);
      if (pixels.lighting) {
        const {angle,samples}=pixels.lighting, entries=[];
        for (const sample of samples) entries.push({angle:sample.angle,delta:sample.delta && await store(sample.delta)});
        surface.pixels.lighting={angle,samples:entries};
      }
    }
    if (wash) {
      const tiles=[];
      for (const [key,tile] of wash.tiles) if (tile.some(v=>v!==0)) tiles.push([key,await store(tile)]);
      if (tiles.length || film) surface.wash={tip:wash.tip,paper:wash.paper,tiles};
    }
    if (film) {
      const excluded=[];
      for (const [key,mask] of film.excluded??[]) excluded.push([key,await store(mask)]);
      surface.film={duration:film.duration,remaining:film.remaining,excluded};
    }
    surfaces.push(surface);
  }
  let board;
  if (palette) {
    const data=await palette();
    board={};
    for (const key of Object.keys(boardBytes)) board[key]=await store(data[key]);
  }
  let cover;
  if (settings.cover) {
    const {pages,paper,guides,backColor}=settings.cover;
    cover={pages,paper,guides,backColor};
    for (const side of ['back','front']) {
      const photo=settings.cover[side];
      if (photo) cover[side]={x:photo.x,y:photo.y,image:await store(photo.blob,false)};
    }
  }
  const meta=text.encode(JSON.stringify({...settings,cover,surfaces,board}));
  const header=new Uint8Array(12);
  const signature = surfaces.some(s=>s.photo?.pose?.flipX) ? mirrorSignature
    : cover ? coverSignature : surfaces.some(s=>s.photo?.text) ? textSnapshotSignature : snapshotSignature;
  header.set(text.encode(signature));
  new DataView(header.buffer).setUint32(8,meta.length,true);
  return new Blob([header,meta,...parts],{type:'application/octet-stream'});
}

export async function readSnapshot(blob,p,start,maxDimension) {
  check(validSize(p.size) && (!maxDimension || Math.max(p.size.width,p.size.height)<=maxDimension));
  check(Array.isArray(p.layers) && p.layers.length && p.layers.every(l=>l && typeof l.visible==='boolean' &&
    between(l.opacity,0,100) && modeIndex.has(l.mode) && (l.alphaLocked===undefined || typeof l.alphaLocked==='boolean')));
  check(whole(p.selectedLayer,0,p.layers.length-1) && Array.isArray(p.surfaces) && p.surfaces.length===p.layers.length);
  check(p.sheet && Object.hasOwn(papers,p.sheet.paper) && (p.sheet.fill===null || hexColor(p.sheet.fill)) &&
    validStudioPaint(p.paint) && between(p.thickness,0,100) && between(p.rakeThickness,0,100) &&
    between(p.lightDegrees,0,360) && between(p.brushOpacity,0,100));
  check(!p.mixer || (mixerModes.includes(p.mixer.mode) && hexColor(p.mixer.paint) && hexColor(p.mixer.brush)));
  let consumed=0;
  function block(ref) {
    check(ref && ref.at===consumed && whole(ref.size,0,blob.size-start-consumed) && Number.isSafeInteger(ref.bytes));
    consumed+=ref.size;return blob.slice(start+ref.at,start+consumed);
  }
  async function read(ref,count) {
    check(Number.isSafeInteger(count) && count>0 && ref?.bytes===count);
    const part=block(ref);
    if (!ref.gzip) { check(part.size===count);return new Uint8Array(await part.arrayBuffer()); }
    const reader=part.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const out=new Uint8Array(count);
    let at=0;
    try {
      for (;;) { const {done,value}=await reader.read();if (done) break;
        check(value.length<=count-at);out.set(value,at);at+=value.length; }
      check(at===count);return out;
    } finally { await reader.cancel(); }
  }
  const {width,height}=p.size, history=[], coverImages=[];
  function validKey(key) {
    return Number.isSafeInteger(key) && key>=0 && tileX(key)<Math.ceil(width/tileSpan) && tileY(key)<Math.ceil(height/tileSpan);
  }
  async function tilesOf(entries,bytes,water) {
    const tiles=new Map();
    check(Array.isArray(entries) && entries.length<=Math.ceil(width/tileSpan)*Math.ceil(height/tileSpan));
    for (const [key,ref] of entries) {
      check(validKey(key) && !tiles.has(key));const raw=await read(ref,bytes);
      tiles.set(key,water ? new Uint16Array(raw.buffer) : raw);
    }
    return tiles;
  }
  try {
    for (const [layer,s] of p.surfaces.entries()) {
      check(s && !(s.photo && s.pixels));
      if (s.photo) {
        const {pose,image}=s.photo;
        check(!pose || (Number.isFinite(pose.x) && Number.isFinite(pose.y) && between(pose.scale,minScale,maxScale) &&
          between(pose.scaleY??pose.scale,minScale,maxScale) && between(pose.angle,-Math.PI,Math.PI) &&
          (pose.flipX===undefined || typeof pose.flipX==='boolean')));
        const part=block(image);check(!image.gzip && image.bytes===part.size);
        const lettering=s.photo.text;
        check(lettering===undefined || validLettering(lettering));
        const decoded=await openImage(part,lettering ? null : p.size);
        history.push({tool:'image',layer,image:decoded,marks:[],drawn:0});
        if (lettering) {
          check(!maxDimension || Math.max(decoded.bitmap.width,decoded.bitmap.height)<=maxDimension);
          decoded.text=lettering;
        }
        if (pose) history.push({tool:'transform',layer,pose});
      }
      if (s.pixels) {
        const pix=s.pixels, {x,y,width:w,height:h}=pix;
        check(whole(x,0,width-1) && whole(y,0,height-1) && whole(w,1,width-x) && whole(h,1,height-y));
        const pose={x:x+w/2,y:y+h/2,scale:1,scaleY:1,angle:0};
        const flags=s.flags??{};
        for (const name of ['wet','piled','loadedBristles']) check(flags[name]===undefined || typeof flags[name]==='boolean');
        const clip={width:w,height:h,color:await read(pix.color,w*h*4),depth:pix.depth?await read(pix.depth,w*h*2):null,
          wet:!!flags.wet,piled:!!flags.piled,loadedBristles:!!flags.loadedBristles};
        history.push({tool:'paste',snapshotPixels:true,layer,clip,pose,marks:[],drawn:0});
        if (pix.wax) history.push({tool:'paste',waxSnapshot:true,layer,clip:{width:w,height:h,color:await read(pix.wax,w*h*4)},pose,marks:[],drawn:0});
        if (pix.lighting) {
          const {angle,samples}=pix.lighting;
          check(between(angle,0,359) && Array.isArray(samples) && samples.length<=8);
          const seen=new Set([angle]);clip.lighting={angle,samples:[]};
          for (const sample of samples) {
            check(between(sample.angle,0,359) && !seen.has(sample.angle));seen.add(sample.angle);
            clip.lighting.samples.push({angle:sample.angle,delta:sample.delta && await read(sample.delta,w*h*3)});
          }
        }
      }
      let wash;
      if (s.wash) {
        check(['waterBristle','wash'].includes(s.wash.tip) && Object.hasOwn(papers,s.wash.paper));
        const tiles=await tilesOf(s.wash.tiles,cells*8,true);
        wash={tool:'wetWash',layer,tip:s.wash.tip,paper:s.wash.paper,tiles,pending:new Set(),marks:[],drawn:0,
          wetNow:Array.from(tiles.values()).some(t=>wetEdges(t)!==0)};
        wash.group=wash;history.push(wash);
      }
      if (s.film) {
        const {remaining,duration,excluded}=s.film;
        check(between(remaining,0,duration) && between(duration,1,1e9));
        const masks=await tilesOf(excluded,cells,false);
        const film={remaining,duration,excluded:masks,cells:Math.ceil(width/2)*Math.ceil(height/2),dryCells:0};
        for (const mask of masks.values()) for (const n of mask) if (n===255) film.dryCells++;
        if (wash) wash.paperFilm=film;
        else history.push({tool:'dryWater',layer,paperFilm:film,marks:[],drawn:0});
      }
    }
    const palette=[];
    if (p.board) {
      const board={};
      for (const [key,n] of Object.entries(boardBytes)) board[key]=await read(p.board[key],n);
      palette.push({board});
    }
    let cover;
    if(p.cover) {
      const {pages,paper,guides,backColor}=p.cover, d=dimensions(p.cover);
      check(width===d.width && height===d.height && p.size.dpi===300 && typeof guides==='boolean' && (backColor===null || hexColor(backColor)));
      cover={pages,paper,guides,backColor};
      for(const side of ['back','front']) {
        const photo=p.cover[side];
        if(!photo) continue;
        check(between(photo.x,0,1) && between(photo.y,0,1));
        const part=block(photo.image);
        check(!photo.image.gzip && part.size===photo.image.bytes);
        const decoded=await openImage(part,null);coverImages.push(decoded.bitmap);checkPhoto(decoded.bitmap);
        cover[side]={...decoded,x:photo.x,y:photo.y};
      }
    }
    check(start+consumed===blob.size);
    return {cover,size:p.size,layers:p.layers,order:p.layers.map((_,i)=>i),selectedLayer:p.selectedLayer,
      sheet:p.sheet,paint:p.paint,brushOpacity:p.brushOpacity,brush:p.brush,workspace:p.workspace,thickness:p.thickness,
      rakeThickness:p.rakeThickness,lightDegrees:p.lightDegrees,view:p.view,mixer:p.mixer,palette,history,future:[]};
  } catch (error) { for (const bitmap of coverImages) bitmap.close();for (const e of history) e.image?.bitmap.close();throw error; }
}
