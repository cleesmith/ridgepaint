import {tileSide, tileSpan, tileX, tileY, newTile} from './wash-field.js?v=70';
import {freehandRegion} from './freehand.js?v=27';
import {validStudioPaint,validPigment} from './pigments.js?v=71';
import {validPalette, mixerModes, hexColor, starterPaint} from './mixer-data.js?v=17';
import {modeIndex} from './blend-modes.js?v=56';
import {minScale, maxScale} from './layer-placement.js?v=24';
import {letter, papers, validSize} from './sheet.js?v=18';
import {openImage} from './image-files.js?v=50';

import {isWaterBrush,validWaterFlow} from './watercolor.js?v=57';
import {isFlatOil, isMediaTip} from './media-brushes.js?v=70';
import {isPastel} from './pastel.js?v=54';

const originalSignature = 'RIDGEPT1', stackSignature = 'RIDGEPT2', alphaSignature = 'RIDGEPT3';
const actionSignature = 'RIDGEPT4';
const wetSignature = 'RIDGEPT5';
// Stage 17 supplied four implicit daubs. New palettes store every daub explicitly.
const paletteSignature = 'RIDGEPT6';
const rakeSignature = 'RIDGEPT7';
const impastoSignature='RIDGEPT8', piledSignature='RIDGEPT9', bodySignature='RIDGEPTA';
const pixelSignature='RIDGEPTB', selectionSignature='RIDGEPTC', clipboardSignature='RIDGEPTD', rectangleSignature='RIDGEPTE', freehandSignature='RIDGEPTF', loadedSignature='RIDGEPTG';
const pastelSignature='RIDGEPTH', mistSignature='RIDGEPTI', mediaSignature='RIDGEPTJ', watercolorSignature='RIDGEPTK', flatWashSignature='RIDGEPTL', dipPenSignature='RIDGEPTM';
const opacitySignature='RIDGEPTN';
const surfaceSignature='RIDGEPTO';
const importSizeSignature = 'RIDGEPTP';
const wetWashSignature = 'RIDGEPTQ';
const thumbRubSignature = 'RIDGEPTR';
const opaqueWatercolorSignature = 'RIDGEPTS';
const roundOilSignature = 'RIDGEPTT';
const clearLayerSignature = 'RIDGEPTU';
const waxSignature = 'RIDGEPTV';
const signatures = [waxSignature, clearLayerSignature, roundOilSignature, opaqueWatercolorSignature, thumbRubSignature, wetWashSignature, importSizeSignature, surfaceSignature, opacitySignature, originalSignature, stackSignature, alphaSignature, actionSignature, wetSignature, paletteSignature, rakeSignature, impastoSignature, piledSignature, bodySignature, pixelSignature, selectionSignature, clipboardSignature, rectangleSignature, freehandSignature, loadedSignature, pastelSignature, mistSignature, mediaSignature, watercolorSignature, flatWashSignature, dipPenSignature];
const text = new TextEncoder();

const knifeKeys = ['x','y','dx','dy','radius'];
const tools = ['round','flat','rake','airbrush','knife','pencil','charcoal','pixel','chalk','oilPastel'];
const within = (value,min,max) => Number.isFinite(value) && value >= min && value <= max;
const integer = (value,min,max) => Number.isInteger(value) && within(value,min,max);
function expect(condition) { if (!condition) throw new Error('This Painter file is damaged or incompatible.'); }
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
  const header = new TextDecoder().decode(await blob.slice(0,8).arrayBuffer());
  return signatures.includes(header);
}

// The versioned index precedes the binary stroke data and the original image files.
// Dabs go to WebGPU as float32. Knife geometry is evaluated in JS and retains float64.
export function packPainting(project) {
  const {history, future, size = letter, ...settings} = project;
  expect(validSize(size));
  const {width,height,dpi} = size;
  const pieces = [], clipIds = new Map();
  function packPaste(edit) {
    const {clip,layer,pose}=edit;
    const entry={tool:'paste',layer,pose,asset:clipIds.get(clip)};
    if (entry.asset===undefined) {
      entry.asset=clipIds.size;
      clipIds.set(clip,entry.asset);
      entry.bitmap={width:clip.width,height:clip.height,relief:Boolean(clip.depth),wet:Boolean(clip.wet),piled:Boolean(clip.piled),loadedBristles:clip.loadedBristles || undefined};
      pieces.push(clip.color);
      if (clip.depth) pieces.push(clip.depth);
    }
    return entry;
  }
  const edits = [...history, ...future.toReversed()].map(edit => {
    if (edit.tool === 'wetWash') {
      const regions=[];
      let bytes=0;
      for (const [key,tile] of edit.tiles) {
        let left=tileSide,top=tileSide,right=0,bottom=0;
        for (let y=0;y<tileSide;y++) for (let x=0;x<tileSide;x++) {
          if (!tile[(y*tileSide+x)*4+3]) continue;
          left=Math.min(left,x); top=Math.min(top,y);
          right=Math.max(right,x+1); bottom=Math.max(bottom,y+1);
        }
        if (right===0) { regions.push([key,0,0,0,0]); continue; }
        const w=right-left,h=bottom-top;
        const dry=new Uint16Array(w*h*4);
        for (let row=0;row<h;row++) {
          const start=4*((row+top)*tileSide+left);
          for (let i=0;i<w*4;i++) dry[row*w*4+i]=tile[start+i]&4095;
        }
        pieces.push(dry);
        bytes+=dry.byteLength;
        regions.push([key,left,top,w,h]);
      }
      return {tool:edit.tool,layer:edit.layer,tip:edit.tip,paper:edit.paper,regions,bytes};
    }
    if (edit.tool === 'clearLayer' || edit.tool === 'dryWater') return {tool:edit.tool,layer:edit.layer};
    if (edit.tool === 'waterRun') {
      const data=new Float32Array(edit.marks);
      pieces.push(data);
      return {tool:edit.tool,layer:edit.layer,colors:edit.colors,drops:edit.drops,bytes:data.byteLength};
    }
    if (edit.tool === 'cut') return {tool:'cut',layer:edit.layer,rect:edit.rect};
    if (edit.tool === 'paste') return packPaste(edit);
    if (edit.tool === 'contents') return {tool:'contents', layer:edit.layer, rect:edit.rect, pose:edit.pose, partial:edit.partial};
    if (edit.tool === 'background') {
      pieces.push(edit.mask);
      return {tool:'background',layer:edit.layer,bytes:edit.mask.byteLength};
    }
    if (edit.tool === 'flow') return {tool:'flow',layer:edit.layer,box:edit.box,marks:edit.marks,alphaLocked:edit.alphaLocked};
    if (edit.tool === 'stack') return {tool:'stack', layout:edit.layout, copyFrom:edit.copyFrom};
    if (edit.tool === 'sheet') return {tool:'sheet',before:edit.before,after:edit.after};
    if (edit.tool === 'transform') return {tool:'transform',layer:edit.layer,pose:edit.pose};
    if (edit.tool === 'image') {
      pieces.push(edit.image.blob);
      return {tool:'image',layer:edit.layer,bytes:edit.image.blob.size,layout:edit.layout,resize:edit.resize,intoBlank:edit.intoBlank,preserved:edit.preserved?.map(packPaste)};
    }
    let data;
    if (edit.tool === 'knife') {
      data = new Float64Array(edit.marks.length * 5);
      edit.marks.forEach((m,i) => knifeKeys.forEach((k,j) => {data[i*5+j]=m[k];}));
    } else data = new Float32Array(edit.marks);
    pieces.push(data);
    return {tool:edit.tool,layer:edit.layer,color:Array.from(edit.color),paper:edit.paper,legacyContact:edit.legacyContact,brushOpacity:edit.brushOpacity,thickness:edit.thickness,
      tufts:edit.tufts,rubMedium:edit.rubMedium,water:edit.water,mist:edit.mist,load:edit.load,piledRake:edit.piledRake,bristleBody:edit.bristleBody,loadedBristles:edit.loadedBristles,carryPaint:edit.carryPaint,softenRidges:edit.softenRidges,carryPigment:edit.carryPigment,pigment:edit.pigment,grade:edit.grade,action:edit.action,wet:edit.wet || undefined,alphaLocked:edit.alphaLocked || undefined,bytes:data.byteLength};
  });
  // Older builds must not replay an alpha-locked stroke as unrestricted paint.
  const usesAlphaLock = settings.layers.some(l => l.alphaLocked) || edits.some(e => e.alphaLocked);
  const usesActions = edits.some(e => e.action);
  const hasPalette = settings.mixer !== undefined || settings.palette !== undefined;
  const impasto=edits.some(e=>e.load!==undefined || e.pigment || e.tool==='flow') || settings.paint?.custom?.length || settings.paint?.current.finish==='Metallic';
  const usesRake = edits.some(e => e.tool === 'rake');
  const usesWet = edits.some(e => e.wet);
  const usesPixels = edits.some(e => e.tool === 'pixel' || e.tool === 'background');
  const usesSelection = edits.some(e => e.tool === 'contents');
  const usesClipboard = edits.some(e=>e.tool==='paste' || e.tool==='cut');
  const usesSurface = edits.some(e=>e.paper!==undefined);
  const usesBrushOpacity = settings.brushOpacity!==undefined || edits.some(e=>e.brushOpacity!==undefined);
  const usesDipPen = settings.paint?.inkWater !== undefined || edits.some(e => e.tool === 'dipPen');
  const usesFlatWash = edits.some(e=>e.tool==='wash' && e.water!==undefined || e.tool==='waterRun' && e.drops.some(d=>d.strength!==undefined));
  const usesWatercolor = settings.paint?.tilt==='Custom' || settings.paint?.water!==undefined ||
    (settings.paint?.tiltAmount ?? 100)!==100 || edits.some(e=>['waterBristle','waterRun','dryWater'].includes(e.tool));
  const usesMediaTips = edits.some(e => isMediaTip(e.tool));
  const usesMist = edits.some(e => e.mist);
  const usesPastels = edits.some(e => isPastel(e.tool));
  const usesOpaqueWatercolor = settings.paint?.opaqueWatercolor === true;
  const usesWash = usesOpaqueWatercolor || edits.some(e=>e.tool==='wetWash') || settings.paint?.drying!==undefined || settings.paint?.clearWater!==undefined;
  if ((usesWash || usesSurface || usesBrushOpacity || usesDipPen || usesWatercolor || usesMediaTips || usesMist || usesPastels || usesClipboard || usesSelection || usesPixels || impasto || usesRake || hasPalette || usesWet || usesActions || usesAlphaLock) && !settings.order) settings.order = settings.layers.map((_,id) => id);
  const index = text.encode(JSON.stringify({...settings,size:{width,height,dpi},edits,cursor:history.length}));
  const header = new Uint8Array(12);
  const usesRectangle=edits.some(e=>(e.tool==='contents' && e.partial) || (e.tool==='cut' && e.rect));
  const usesFreehand=edits.some(e=>(e.tool==='contents' || e.tool==='cut') && e.rect?.path);
  const usesLoadedBristles = edits.some(e => e.loadedBristles || e.bitmap?.loadedBristles);
  const usesRub = settings.paint?.rubMedium !== undefined || edits.some(e => e.rubMedium !== undefined);
  const usesRoundOil = edits.some(e => e.tool === 'roundOil');
  const usesLayerClear = edits.some(e => e.tool === 'clearLayer');
  const usesWax = edits.some(e => e.tool === 'chinaMarker');
  const signature = usesWax ? waxSignature : usesLayerClear ? clearLayerSignature : usesRoundOil ? roundOilSignature : usesOpaqueWatercolor ? opaqueWatercolorSignature : usesRub ? thumbRubSignature : usesWash ? wetWashSignature : edits.some(e => e.intoBlank) ? importSizeSignature : usesSurface ? surfaceSignature : usesBrushOpacity ? opacitySignature : usesDipPen ? dipPenSignature : usesFlatWash ? flatWashSignature : usesWatercolor ? watercolorSignature : usesMediaTips ? mediaSignature : usesMist ? mistSignature : usesPastels ? pastelSignature : usesLoadedBristles ? loadedSignature : usesFreehand ? freehandSignature : usesRectangle ? rectangleSignature : usesClipboard ? clipboardSignature : usesSelection ? selectionSignature : usesPixels ? pixelSignature : edits.some(e => e.bristleBody) ? bodySignature : edits.some(e => e.piledRake) ? piledSignature : impasto ? impastoSignature : usesRake ? rakeSignature : hasPalette ? paletteSignature : usesWet ? wetSignature : usesActions ? actionSignature : usesAlphaLock ? alphaSignature : (project.order ? stackSignature : originalSignature);
  header.set(text.encode(signature));
  new DataView(header.buffer).setUint32(8,index.length,true);
  return new Blob([header,index,...pieces],{type:'application/octet-stream'});
}

export function closeImages(edits) {
  for (const e of edits) if (e.tool === 'image') e.image.bitmap.close();
}

function validateStack(project) {
  const {layers, edits, order, cursor, selectedLayer} = project;
  const idValid = id => integer(id,0,layers.length-1);
  const orderValid = ids => Array.isArray(ids) && ids.length > 0 && ids.every(idValid) && new Set(ids).size === ids.length;
  const sameOrder = (a,b) => a.length === b.length && a.every((id,i) => id === b[i]);
  expect(orderValid(order) && order.includes(selectedLayer));
  let current = edits.find(e => e?.layout)?.layout.before ?? order;
  expect(orderValid(current));
  const used = new Set(current);
  // The cursor splits applied and redoable edits. Both sides must replay on the right layers.
  for (let i=0; i<=edits.length; i++) {
    if (i === cursor) expect(sameOrder(current,order));
    if (i === edits.length) break;
    const edit = edits[i];
    expect(edit && (edit.tool !== 'stack' || edit.layout));
    if (edit.layout) {
      const {before, after, previous, next} = edit.layout;
      expect((edit.tool === 'stack' || edit.tool === 'image') && orderValid(before) && orderValid(after));
      expect(sameOrder(before,current) && before.includes(previous) && after.includes(next));
      const added = after.filter(id => !before.includes(id));
      expect(added.length <= 1 && added.every(id => !used.has(id) && id === next));
      if (edit.copyFrom !== undefined) expect(edit.tool === 'stack' && added.length === 1 && before.includes(edit.copyFrom));
      if (edit.tool === 'image') expect(added.length === 1 && next === edit.layer);
      for (const id of added) used.add(id);
      current = after;
    }
    if (edit.layer !== undefined) expect(current.includes(edit.layer));
  }
}
export async function unpackPainting(blob, maxDimension) {
  expect(blob.size >= 12);
  const header = new TextDecoder().decode(await blob.slice(0,8).arrayBuffer());
  expect(signatures.includes(header));
  const length = new DataView(await blob.slice(8,12).arrayBuffer()).getUint32(0,true);
  let offset = 12 + length;
  expect(offset <= blob.size);
  const p = JSON.parse(await blob.slice(12,offset).text());
  expect(p && validSize(p.size));
  if (maxDimension && Math.max(p.size.width,p.size.height) > maxDimension) {
    throw new Error('This device supports up to '+maxDimension+' pixels on either side.');
  }
  expect(Array.isArray(p.layers) && p.layers.length > 0 && p.layers.every(l => l &&
    typeof l.visible === 'boolean' && within(l.opacity,0,100) && modeIndex.has(l.mode)));
  expect(integer(p.selectedLayer,0,p.layers.length-1) && validSheet(p.sheet) &&
    within(p.lightDegrees,0,360) && within(p.thickness,0,100));
  expect(p.paint===undefined || validStudioPaint(p.paint));
  expect(p.rakeThickness === undefined || within(p.rakeThickness,0,100));
  expect(Array.isArray(p.edits) && integer(p.cursor,0,p.edits.length));
  const supportsWax = header === waxSignature;
  const supportsLayerClear = supportsWax || header === clearLayerSignature;
  const supportsRoundOil = header === roundOilSignature || supportsLayerClear;
  const supportsOpaqueWatercolor = header === opaqueWatercolorSignature || supportsRoundOil;
  expect(p.paint?.opaqueWatercolor===undefined || (supportsOpaqueWatercolor && p.paint.opaqueWatercolor===true));
  const supportsRub = header === thumbRubSignature || supportsOpaqueWatercolor;
  expect(p.paint?.rubMedium===undefined || (supportsRub && integer(p.paint.rubMedium,0,100)));
  const supportsWash = header === wetWashSignature || supportsRub;
  expect(p.paint?.drying===undefined || (supportsWash && integer(p.paint.drying,1,100)));
  expect(p.paint?.clearWater===undefined || (supportsWash && typeof p.paint.clearWater==='boolean'));
  const supportsImportSize = header === importSizeSignature || supportsWash;
  const supportsSurface = header === surfaceSignature || supportsImportSize;
  const supportsBrushOpacity = supportsSurface || header === opacitySignature;
  expect(p.brushOpacity===undefined || (supportsBrushOpacity && integer(p.brushOpacity,0,100)));
  const supportsDipPen = header === dipPenSignature || supportsBrushOpacity;
  expect(p.paint?.inkWater === undefined || supportsDipPen);
  const supportsFlatWash = header===flatWashSignature || supportsDipPen;
  const supportsWater = header===watercolorSignature || supportsFlatWash;
  const supportsMedia = header===mediaSignature || supportsWater;
  const supportsMist = header===mistSignature || supportsMedia;
  const supportsPastels = header===pastelSignature || supportsMist;
  const supportsLoaded = header===loadedSignature || supportsPastels;
  const supportsFreehand = header===freehandSignature || supportsLoaded;
  const supportsRegions = header===rectangleSignature || supportsFreehand;
  const supportsClipboard = header===clipboardSignature || supportsRegions;
  const supportsSelections = header===selectionSignature || supportsClipboard;
  const supportsPixels = header===pixelSignature || supportsSelections;
  const supportsBody = header === bodySignature || supportsPixels;
  const supportsPiled = header === piledSignature || supportsBody;
  const supportsImpasto = header === impastoSignature || supportsPiled;
  const supportsWet = header === wetSignature || header === paletteSignature || header === rakeSignature || supportsImpasto;
  expect(p.mixer === undefined || (supportsWet && p.mixer &&
    mixerModes.includes(p.mixer.mode) && hexColor(p.mixer.paint) && hexColor(p.mixer.brush)));
  expect(p.palette === undefined || (supportsWet && validPalette(p.palette)));
  if (header === wetSignature && (p.mixer || p.palette)) {
    p.palette = [...starterPaint.map(dab => ({...dab})), ...(p.palette ?? [])];
  }
  if (header !== originalSignature) validateStack(p);
  else expect(p.order === undefined && p.edits.every(e => e && !e.layout && e.tool !== 'stack'));
  // Names are optional metadata. Older files use their original numbered labels.
  for (const layer of p.layers) {
    expect(layer.alphaLocked === undefined || typeof layer.alphaLocked === 'boolean');
    if (typeof layer.name === 'string' && layer.name.trim()) layer.name = layer.name.trim();
    else delete layer.name;
  }
  // Decode masks, selections and images at the size their edits were authored.
  const sameSize = (a,b) => a.width===b.width && a.height===b.height && a.dpi===b.dpi;
  let editSize = p.edits.find(e => e?.resize)?.resize.before ?? p.size;
  expect(validSize(editSize));
  const edits = [];
  function checkRect(r,partial) {
    expect(r && integer(r.x,0,editSize.width-1) && integer(r.y,0,editSize.height-1) &&
      integer(r.width,1,editSize.width-r.x) && integer(r.height,1,editSize.height-r.y));
    if (r.path!==undefined) {
      expect(supportsFreehand && partial && Array.isArray(r.path) && r.path.length>=6 &&
        r.path.length%2===0 && r.path.every(v=>within(v,Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER)));
      const box=freehandRegion(r.path,editSize);
      expect(box && box.x===r.x && box.y===r.y && box.width===r.width && box.height===r.height);
    }
  }
  function checkPose(t) {
    expect(t && within(t.x,Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER) &&
          within(t.y,Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER) && within(t.scale,minScale,maxScale) && within(t.scaleY,minScale,maxScale) && within(t.angle,-Math.PI,Math.PI));
  }
  const clips = [];
  async function readPaste(e) {
    checkPose(e.pose);
    if (e.bitmap) {
      const {width,height,relief,wet,piled,loadedBristles}=e.bitmap;
      expect(loadedBristles===undefined || (supportsLoaded && loadedBristles===true && wet && relief));
      expect(e.asset===clips.length && Number.isSafeInteger(width) && width>0 && Number.isSafeInteger(height) && height>0);
      expect([relief,wet,piled].every(v=>typeof v==='boolean') && (relief || (!wet && !piled)));
      const count=width*height;
      expect(Number.isSafeInteger(count) && count <= (blob.size-offset)/(relief?6:4));
      if (maxDimension && Math.max(width,height)>maxDimension) throw new Error('A pasted image exceeds this device’s graphics limit.');
      const color=new Uint8Array(await blob.slice(offset,offset+count*4).arrayBuffer());
      offset+=count*4;
      let depth=null;
      if (relief) {
        depth=new Uint8Array(await blob.slice(offset,offset+count*2).arrayBuffer());
        offset+=count*2;
      }
      clips.push({width,height,color,depth,wet,piled,loadedBristles});
    }
    expect(integer(e.asset,0,clips.length-1));
    return clips[e.asset];
  }
  const emptyTile=newTile();
  const imageLayers = new Set(), selectedContents = new Set();
  try {
    for (const e of p.edits) {
      expect(e);
      if (edits.length === p.cursor) expect(sameSize(editSize,p.size));
      if (e.resize !== undefined) {
        expect(supportsImportSize && e.tool === 'image' && e.intoBlank === true && e.layer === 0 && e.resize &&
          validSize(e.resize.before) && sameSize(e.resize.before,editSize) &&
          validSize(e.resize.after) && e.resize.after.dpi === letter.dpi);
        editSize = e.resize.after;
        if (maxDimension && Math.max(editSize.width,editSize.height,e.resize.before.width,e.resize.before.height)>maxDimension)
          throw new Error('This device supports up to '+maxDimension+' pixels on either side.');
      }
      if (e.tool === 'stack') {
        if (selectedContents.has(e.copyFrom)) selectedContents.add(e.layout.next);
        if (imageLayers.has(e.copyFrom)) imageLayers.add(e.layout.next);
        edits.push({tool:'stack', layout:e.layout, copyFrom:e.copyFrom});
        continue;
      }
      if (e.tool === 'sheet') {
        expect(validSheet(e.before) && validSheet(e.after));
        edits.push({tool:'sheet',before:e.before,after:e.after}); continue;
      }
      expect(integer(e.layer,0,p.layers.length-1));
      if (e.tool === 'clearLayer') {
        expect(supportsLayerClear);
        imageLayers.delete(e.layer);
        selectedContents.delete(e.layer);
        edits.push({tool:e.tool,layer:e.layer});
        continue;
      }
      if (e.tool==='dryWater') {
        expect(supportsWater);
        edits.push({tool:e.tool,layer:e.layer,marks:[],drawn:0}); continue;
      }
      if(e.tool==='flow') {
        expect(supportsImpasto && Array.isArray(e.box) && e.box.length===4 && e.box.every(Number.isSafeInteger) &&
          e.box[0]>=0 && e.box[1]>=0 && e.box[2]<=editSize.width && e.box[3]<=editSize.height && e.box[0]<e.box[2] && e.box[1]<e.box[3]);
        expect(Array.isArray(e.marks) && e.marks.length>=2 && e.marks.length<=96 && e.marks.length%2===0 &&
          e.marks.every(v=>within(v,-1.001,1.001)) && (e.alphaLocked===undefined || typeof e.alphaLocked==='boolean'));
        edits.push({tool:'flow',layer:e.layer,box:e.box,marks:e.marks,drawn:0,alphaLocked:e.alphaLocked});continue;
      }
      if (e.tool === 'cut' || e.tool === 'paste') {
        expect(supportsClipboard);
        selectedContents.add(e.layer);
        const edit={tool:e.tool,layer:e.layer,marks:[],drawn:0};
        if (e.tool==='cut' && e.rect!==undefined) {
          expect(supportsRegions);
          checkRect(e.rect,true);
          edit.rect=e.rect;
        }
        if (e.tool==='paste') {
          edit.clip=await readPaste(e);
          edit.pose=e.pose;
        }
        edits.push(edit); continue;
      }
      if (e.tool === 'contents') {
        const r=e.rect, t=e.pose;
        expect(supportsSelections && (e.partial===undefined || (supportsRegions && e.partial===true)));
        checkRect(r,e.partial);
        checkPose(t);
        selectedContents.add(e.layer);
        edits.push({tool:'contents',layer:e.layer,rect:r,pose:t,partial:e.partial,marks:[],drawn:0}); continue;
      }
      if (e.tool === 'transform') {
        const t = e.pose;
        expect(imageLayers.has(e.layer) && !selectedContents.has(e.layer) && t && within(t.x,Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER) &&
          within(t.y,Number.MIN_SAFE_INTEGER,Number.MAX_SAFE_INTEGER) && within(t.scale,minScale,maxScale) &&
          within(t.angle,-Math.PI,Math.PI));
        edits.push({tool:'transform',layer:e.layer,pose:{x:t.x,y:t.y,scale:t.scale,angle:t.angle}});
        continue;
      }
      expect(integer(e.bytes,0,blob.size-offset));
      const part = blob.slice(offset,offset+e.bytes);
      offset += e.bytes;
      if (e.tool==='wetWash') {
        expect(supportsWash && isWaterBrush(e.tip) && Object.hasOwn(papers,e.paper) && Array.isArray(e.regions));
        const cols=Math.ceil(editSize.width/tileSpan),rows=Math.ceil(editSize.height/tileSpan);
        expect(e.regions.length<=cols*rows && e.bytes%8===0);
        const packed=new Uint16Array(await part.arrayBuffer()), tiles=new Map();
        let word=0;
        for (const region of e.regions) {
          expect(Array.isArray(region) && region.length===5);
          const [key,x,y,w,h]=region;
          expect(Number.isSafeInteger(key) && key>=0 && tileX(key)<cols && tileY(key)<rows && !tiles.has(key) &&
            integer(x,0,tileSide-1) && integer(y,0,tileSide-1) && integer(w,0,tileSide-x) &&
            integer(h,0,tileSide-y) && (w===0)===(h===0) && word+4*w*h<=packed.length);
          // A shared transparent tile also keeps empty changes cheap to reopen.
          const tile=w ? newTile() : emptyTile;
          for (let row=0;row<h;row++) {
            const values=packed.subarray(word,word+w*4);
            expect(values.every(v=>v<=4095)); tile.set(values,4*((y+row)*tileSide+x)); word+=w*4;
          }
          tiles.set(key,tile);
        }
        expect(word===packed.length);
        edits.push({tool:e.tool,tip:e.tip,layer:e.layer,paper:e.paper,tiles,pending:new Set(),wetNow:false,marks:[],drawn:0});
        continue;
      }
      if (e.tool === 'waterRun') {
        expect(supportsWater && e.bytes>0 && e.bytes%32===0);
        const marks=new Float32Array(await part.arrayBuffer());
        expect(marks.every(Number.isFinite) && validWaterFlow(e.colors,e.drops,marks));
        expect(supportsFlatWash || e.drops.every(d=>d.strength===undefined));
        edits.push({tool:e.tool,layer:e.layer,colors:e.colors,drops:e.drops,marks,drawn:0});
        continue;
      }
      if (e.tool === 'background') {
        expect(supportsPixels && e.bytes === Math.ceil(editSize.width/8)*editSize.height);
        edits.push({tool:'background',layer:e.layer,mask:new Uint8Array(await part.arrayBuffer()),marks:[],drawn:0});
        continue;
      }
      if (e.tool === 'image') {
        expect(e.intoBlank===undefined || (supportsImportSize && e.intoBlank===true && !e.layout));
        let preserved;
        if (e.resize && (e.resize.before.width!==editSize.width || e.resize.before.height!==editSize.height)) {
          imageLayers.clear();
          selectedContents.clear();
        }
        if (e.preserved!==undefined) {
          expect(e.resize && Array.isArray(e.preserved) && e.preserved.length < p.layers.length);
          preserved=[];
          for (const item of e.preserved) {
            expect(item && item.tool==='paste' && integer(item.layer,0,p.layers.length-1) &&
              item.layer!==e.layer && !selectedContents.has(item.layer));
            preserved.push({tool:'paste',layer:item.layer,clip:await readPaste(item),pose:item.pose,marks:[],drawn:0});
            selectedContents.add(item.layer);
          }
        }
        if (e.intoBlank) selectedContents.delete(e.layer);
        imageLayers.add(e.layer);
        edits.push({tool:'image',layer:e.layer,image:await openImage(part,editSize),marks:[],drawn:0,
          layout:e.layout,intoBlank:e.intoBlank,resize:e.resize,preserved});
        continue;
      }
      expect(e.alphaLocked === undefined || typeof e.alphaLocked === 'boolean');
      expect((tools.includes(e.tool) || (supportsMedia && isMediaTip(e.tool))) && Array.isArray(e.color) && e.color.length===4 && e.color.every(c=>within(c,0,1)));
      expect(e.tool !== 'chinaMarker' || supportsWax);
      expect(e.tool !== 'roundOil' || supportsRoundOil);
      expect(e.mist === undefined || (supportsMist && e.tool==='airbrush' && e.mist===true && e.tufts===0));
      const hasWater = e.water!==undefined;
      if (e.tool === 'dipPen') {
        expect(supportsDipPen && integer(e.water,0,100));
      } else {
        expect(e.tool!=='waterBristle' || hasWater);
        if (hasWater) expect(isWaterBrush(e.tool) && supportsWater &&
          (e.tool!=='wash' || supportsFlatWash) && integer(e.water,0,100));
      }
      if (isMediaTip(e.tool)) expect(e.tufts===0 && e.pigment===undefined &&
        (isFlatOil(e.tool) || e.thickness===0));
      expect(e.rubMedium===undefined || (supportsRub && e.tool==='oilPastel' && e.action==='smudge' && integer(e.rubMedium,0,100)));
      if (isPastel(e.tool)) expect(supportsPastels && e.thickness===0 && e.tufts===0 && e.pigment===undefined);
      if (e.tool === 'pixel') expect(supportsPixels && e.tufts === 0 && e.thickness === 0);
      if (supportsSurface) expect(typeof e.paper==='string' && Object.hasOwn(papers,e.paper));
      else expect(e.paper===undefined);
      expect(e.legacyContact===undefined || (supportsSurface && e.legacyContact===true));
      expect(e.brushOpacity===undefined || (supportsBrushOpacity && integer(e.brushOpacity,1,100)));
      if (e.tool === 'rake') expect((header === rakeSignature || supportsImpasto) && integer(e.tufts,2,8));
      expect(within(e.thickness,0,100) && integer(e.tufts,0,8) &&
        (e.tool === 'pencil' ? integer(e.grade,1,4) : e.grade === undefined));
      expect(e.action === undefined || ((header === actionSignature || supportsWet) && e.tool !== 'knife' && (e.action === 'erase' || e.action === 'smudge')));
      expect(e.wet === undefined || (supportsWet && e.tool === 'knife' && e.wet === true));
      expect(e.load===undefined || (supportsImpasto && ['flat','rake'].includes(e.tool) && !e.action && integer(e.load,0,100)));
      expect(e.loadedBristles===undefined || (supportsLoaded && e.loadedBristles===true && e.load!==undefined));
      // Older readers can replay the same marks with their original flat bristle.
      expect(e.carryPaint===undefined || (e.carryPaint===true && e.loadedBristles && e.tool==='flat' && e.thickness>0));
      expect(e.softenRidges===undefined || (e.softenRidges===true && e.carryPaint===true));
      expect(e.carryPigment===undefined || (e.carryPigment===true && e.softenRidges===true && !e.action));
      expect(e.bristleBody===undefined || (supportsBody && e.bristleBody===true && e.load>0));
      expect(e.piledRake===undefined || (supportsPiled && e.piledRake===true &&
        e.tool==='rake' && e.load!==undefined && !e.action && e.thickness>0));
      expect(e.pigment===undefined || (supportsImpasto && !e.action && validPigment(e.pigment)));
      const knife = e.tool === 'knife';
      expect(e.bytes % (knife ? 40 : 32) === 0);
      const buffer = await part.arrayBuffer();
      const values = knife ? new Float64Array(buffer) : new Float32Array(buffer);
      expect(values.every(Number.isFinite));
      if (hasWater) {
        for (let i=0; i<values.length; i+=8) {
          expect(within(values[i],-1e8,1e8) && within(values[i+1],-1e8,1e8) &&
            within(values[i+2],0.5,400) && within(values[i+3],0.5,400) &&
            within(Math.hypot(values[i+4],values[i+5]),0.99,1.01) &&
            within(values[i+6],0,1) && within(values[i+7],0,1));
        }
      }
      if (e.mist) {
        for (let i=7; i<values.length; i+=8) expect(integer(values[i],0,65535));
      }
      let marks = values;
      if (knife) {
        marks = [];
        for (let i=0; i<values.length; i+=5) {
          const [x,y,dx,dy,radius]=values.subarray(i,i+5);
          expect(within(radius,0.1,128) && Math.hypot(dx,dy)>0 && Math.hypot(dx,dy)<8);
          marks.push({x,y,dx,dy,radius});
        }
      }
      // Earlier projects replayed all marks on the surface selected at export.
      edits.push({tool:e.tool,layer:e.layer,paper:supportsSurface ? e.paper : p.sheet.paper,
        legacyContact:supportsSurface ? e.legacyContact : true,brushOpacity:e.brushOpacity,thickness:e.thickness,tufts:e.tufts,rubMedium:e.rubMedium,water:e.water,mist:e.mist,load:e.load,piledRake:e.piledRake,bristleBody:e.bristleBody,loadedBristles:e.loadedBristles,carryPaint:e.carryPaint,softenRidges:e.softenRidges,carryPigment:e.carryPigment,pigment:e.pigment,grade:e.grade,action:e.action,wet:e.wet,
        alphaLocked:e.alphaLocked || undefined,color:new Float32Array(e.color),marks,drawn:0});
    }
    expect(offset === blob.size && (p.cursor !== edits.length || sameSize(editSize,p.size)));
    return {size:p.size,brushOpacity:p.brushOpacity,paint:p.paint,layers:p.layers,palette:p.palette,mixer:p.mixer,order:p.order,selectedLayer:p.selectedLayer,sheet:p.sheet,lightDegrees:p.lightDegrees,
      thickness:p.thickness,rakeThickness:p.rakeThickness,view:readView(p.view),history:edits.slice(0,p.cursor),future:edits.slice(p.cursor).reverse()};
  } catch (error) { closeImages(edits); throw error; }
}
