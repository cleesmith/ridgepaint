// Re-anchor the two covers and remap only the pixels between the folds.
import {panelWidth} from './paperback.js?v=115';
import {tileSide,cellSize,tileKey,tileX,tileY} from './wash-field.js?v=95';
import {initialPlacement} from './layer-placement.js?v=91';

function mapX(x,from,to) {
  const right=from-panelWidth;
  if (x<=panelWidth) return x;
  if (x>=right) return x+to-from;
  return panelWidth+(x-panelWidth)*(to-2*panelWidth)/(from-2*panelWidth);
}
function reflowClip(edit,from,to) {
  const {clip,pose}=edit, oldLeft=Math.round(pose.x-clip.width/2);
  const left=Math.round(mapX(oldLeft,from,to)), right=Math.round(mapX(oldLeft+clip.width,from,to));
  if(right<=left) return false;
  const width=right-left;
  edit.pose={...pose,x:left+width/2};
  if(oldLeft+clip.width<=panelWidth || oldLeft>=from-panelWidth) return true;
  const source=Uint32Array.from({length:width},(_,i)=>Math.min(clip.width-1,Math.max(0,Math.floor(mapX(left+i+.5,to,from)-oldLeft))));
  function columns(data,n) {
    if(!data) return data;
    const out=new Uint8Array(width*clip.height*n);
    for(let y=0;y<clip.height;y++) for(let x=0;x<width;x++){
      const a=(y*clip.width+source[x])*n,b=(y*width+x)*n;
      for(let i=0;i<n;i++) out[b+i]=data[a+i];
    }
    return out;
  }
  edit.clip={...clip,width,color:columns(clip.color,4),depth:columns(clip.depth,2)};
  if(clip.lighting) edit.clip.lighting={...clip.lighting,samples:clip.lighting.samples.map(s=>({...s,delta:columns(s.delta,3)}))};
  return true;
}
function reflowTiles(tiles,from,to,channels) {
  const out=new Map();
  for(const [key,src] of tiles) {
    const start=tileX(key)*tileSide, ty=tileY(key), stop=start+tileSide;
    const x0=Math.max(0,Math.floor(mapX(start*cellSize,from,to)/cellSize)-1);
    const x1=Math.min(Math.ceil(to/cellSize),Math.ceil(mapX(stop*cellSize,from,to)/cellSize)+1);
    for(let x=x0;x<x1;x++) {
      const sx=Math.floor(mapX((x+.5)*cellSize,to,from)/cellSize)-start;
      if(sx<0 || sx>=tileSide) continue;
      const destKey=tileKey(Math.floor(x/tileSide),ty);
      let dest=out.get(destKey);
      if(!dest) {dest=new src.constructor(src.length);out.set(destKey,dest);}
      for(let y=0;y<tileSide;y++) {
        const a=(y*tileSide+sx)*channels,b=(y*tileSide+x%tileSide)*channels;
        for(let c=0;c<channels;c++) dest[b+c]=src[a+c];
      }
    }
  }
  return out;
}
export function reflowLayers(project,newSize,order) {
  const from=project.size.width,to=newSize.width, result=[];
  const images=new Map(project.history.filter(e=>e.image).map(e=>[order[e.layer],e.image]));
  const placed=new Set(project.history.filter(e=>e.tool==='transform').map(e=>order[e.layer]));
  for(const edit of project.history) {
    edit.layer=order[edit.layer];
    if (edit.panelRange) edit.panelRange=edit.panelRange.map(x=>Math.round(mapX(x,from,to)));
    if(edit.clip && !reflowClip(edit,from,to)) continue;
    if(edit.tool==='image') {
      result.push(edit);
      if(!placed.has(edit.layer)) {
        const pose=initialPlacement(edit.image.bitmap,project.size);
        result.push({tool:'transform',layer:edit.layer,pose:{...pose,x:mapX(pose.x,from,to)}});
      }
      continue;
    }
    if(edit.tool==='transform') {
      const spine=edit.pose.x>=panelWidth && edit.pose.x<from-panelWidth;
      const image=images.get(edit.layer);
      let factor=1;
      if(spine && (image?.text || image?.material?.part==='logo') && to<from) {
        const {angle,scale,scaleY=scale}=edit.pose;
        const across=Math.abs(Math.cos(angle))*image.bitmap.width*scale+Math.abs(Math.sin(angle))*image.bitmap.height*scaleY;
        const centered=mapX(edit.pose.x,from,to);
        const available=2*Math.min(centered-panelWidth-18.75,to-panelWidth-18.75-centered);
        if(available>0) factor=Math.min(1,available/across);
      }
      edit.pose={...edit.pose,x:mapX(edit.pose.x,from,to),scale:Math.max(1/64,edit.pose.scale*factor),
        scaleY:Math.max(1/64,(edit.pose.scaleY??edit.pose.scale)*factor)};
    }
    if(edit.tiles) edit.tiles=reflowTiles(edit.tiles,from,to,4);
    const film=edit.paperFilm;
    if(film) {
      film.excluded=reflowTiles(film.excluded,from,to,1);
      film.cells=Math.ceil(to/cellSize)*Math.ceil(newSize.height/cellSize);
      film.dryCells=0;for(const tile of film.excluded.values()) for(const v of tile) if(v===255) film.dryCells++;
      film.until=performance.now()+film.remaining;
    }
    result.push(edit);
  }
  return result;
}
