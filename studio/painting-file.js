import {letter, papers} from './sheet.js?v=9';
import {openImage} from './image-files.js?v=11';

const signature = 'RIDGEPT1';
const text = new TextEncoder();
const size = {width:letter.width, height:letter.height, dpi:letter.dpi};
const knifeKeys = ['x','y','dx','dy','radius'];
const tools = ['round','flat','airbrush','knife','pencil','charcoal'];
const within = (value,min,max) => Number.isFinite(value) && value >= min && value <= max;
const integer = (value,min,max) => Number.isInteger(value) && within(value,min,max);
function expect(condition) { if (!condition) throw new Error('This RidgePaint file is damaged or incompatible.'); }
const validSheet = sheet => sheet && Object.hasOwn(papers,sheet.paper) &&
  (sheet.fill === null || (typeof sheet.fill === 'string' && /^#[0-9a-f]{6}$/i.test(sheet.fill)));

// A missing or unreadable view should still let the artist open the artwork.
function readView(view) {
  if (!view || !within(view.zoom, 0.25, 16) || !within(view.angle, -Math.PI, Math.PI) ||
      !within(view.centerX, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER) ||
      !within(view.centerY, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)) return undefined;
  return {zoom: view.zoom, angle: view.angle, centerX: view.centerX, centerY: view.centerY};
}

export async function isPainting(blob) {
  return new TextDecoder().decode(await blob.slice(0,8).arrayBuffer()) === signature;
}

// The versioned index precedes the binary stroke data and the original image files.
// Dabs go to WebGPU as float32. Knife geometry is evaluated in JS and retains float64.
export function packPainting(project) {
  const {history, future, ...settings} = project;
  const pieces = [];
  const edits = [...history, ...future.toReversed()].map(edit => {
    if (edit.tool === 'sheet') return {tool:'sheet',before:edit.before,after:edit.after};
    if (edit.tool === 'image') {
      pieces.push(edit.image.blob);
      return {tool:'image',layer:edit.layer,bytes:edit.image.blob.size};
    }
    let data;
    if (edit.tool === 'knife') {
      data = new Float64Array(edit.marks.length * 5);
      edit.marks.forEach((m,i) => knifeKeys.forEach((k,j) => {data[i*5+j]=m[k];}));
    } else data = new Float32Array(edit.marks);
    pieces.push(data);
    return {tool:edit.tool,layer:edit.layer,color:Array.from(edit.color),thickness:edit.thickness,
      tufts:edit.tufts,grade:edit.grade,bytes:data.byteLength};
  });
  const index = text.encode(JSON.stringify({...settings,size,edits,cursor:history.length}));
  const header = new Uint8Array(12);
  header.set(text.encode(signature));
  new DataView(header.buffer).setUint32(8,index.length,true);
  return new Blob([header,index,...pieces],{type:'application/octet-stream'});
}

export function closeImages(edits) {
  for (const e of edits) if (e.tool === 'image') e.image.bitmap.close();
}

export async function unpackPainting(blob) {
  expect(blob.size >= 12 && await isPainting(blob));
  const length = new DataView(await blob.slice(8,12).arrayBuffer()).getUint32(0,true);
  let offset = 12 + length;
  expect(offset <= blob.size);
  const p = JSON.parse(await blob.slice(12,offset).text());
  expect(p && p.size && Object.keys(size).every(k => p.size[k] === size[k]));
  expect(Array.isArray(p.layers) && p.layers.length > 0 && p.layers.every(l => l &&
    typeof l.visible === 'boolean' && within(l.opacity,0,100) && ['normal','multiply'].includes(l.mode)));
  expect(integer(p.selectedLayer,0,p.layers.length-1) && validSheet(p.sheet) &&
    within(p.lightDegrees,0,360) && within(p.thickness,0,100));
  expect(Array.isArray(p.edits) && integer(p.cursor,0,p.edits.length));
  const edits = [];
  try {
    for (const e of p.edits) {
      expect(e);
      if (e.tool === 'sheet') {
        expect(validSheet(e.before) && validSheet(e.after));
        edits.push({tool:'sheet',before:e.before,after:e.after}); continue;
      }
      expect(integer(e.layer,0,p.layers.length-1) && integer(e.bytes,0,blob.size-offset));
      const part = blob.slice(offset,offset+e.bytes);
      offset += e.bytes;
      if (e.tool === 'image') {
        edits.push({tool:'image',layer:e.layer,image:await openImage(part),marks:[],drawn:0});
        continue;
      }
      expect(tools.includes(e.tool) && Array.isArray(e.color) && e.color.length===4 && e.color.every(c=>within(c,0,1)));
      expect(within(e.thickness,0,100) && integer(e.tufts,0,8) &&
        (e.tool === 'pencil' ? integer(e.grade,1,4) : e.grade === undefined));
      const knife = e.tool === 'knife';
      expect(e.bytes % (knife ? 40 : 32) === 0);
      const buffer = await part.arrayBuffer();
      const values = knife ? new Float64Array(buffer) : new Float32Array(buffer);
      expect(values.every(Number.isFinite));
      let marks = values;
      if (knife) {
        marks = [];
        for (let i=0; i<values.length; i+=5) {
          const [x,y,dx,dy,radius]=values.subarray(i,i+5);
          expect(within(radius,0.1,128) && Math.hypot(dx,dy)>0 && Math.hypot(dx,dy)<8);
          marks.push({x,y,dx,dy,radius});
        }
      }
      edits.push({tool:e.tool,layer:e.layer,thickness:e.thickness,tufts:e.tufts,grade:e.grade,
        color:new Float32Array(e.color),marks,drawn:0});
    }
    expect(offset === blob.size);
    return {layers:p.layers,selectedLayer:p.selectedLayer,sheet:p.sheet,lightDegrees:p.lightDegrees,
      thickness:p.thickness,view:readView(p.view),history:edits.slice(0,p.cursor),future:edits.slice(p.cursor).reverse()};
  } catch (error) { closeImages(edits); throw error; }
}
