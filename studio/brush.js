import {retainedBytes} from './artwork-memory.js?v=97';
import {drawLettering} from './lettering.js?v=122';
import {sameWashRange,openWash, addWashDab, dryWashDab, washRuns, washTail, frozenTile, evaporationRate, paperMoisture, wetExistingWash} from './wash-field.js?v=95';
import {defaultDrying, defaultWater, isWaterBrush, isWetStroke, makeWaterFlow, advanceWater} from './watercolor.js?v=119';
import {freshPaint, ivoryBlack} from './pigments.js?v=85';
import {mapBounds} from './impasto.js?v=46';
import {createBladeStroke, defaultKnife, knifeFootprint} from './palette-knife.js?v=85';
import {blankLayer, planLayerChange, indexLayerArt, olderEdits} from './layer-stack.js?v=97';
import {initialPlacement, samePlacement, changeOfPlacement, boundsAfterPlacement} from './layer-placement.js?v=91';
import {createSpray, sprayDiameter, sprayInterval} from './airbrush.js?v=34';
import {createRenderer} from './gpu.js?v=119';
import {createGraphicsReport, describeLoss} from './graphics-report.js?v=131';
import {pixelGrid} from './pixel.js?v=24';
import {selectBackground} from './background-gpu.js?v=97';

import {trackShape} from './shape-assist.js?v=74';
import {createNavigation} from './navigation.js?v=80';
import {packSnapshot,relitColor} from './painting-snapshot.js?v=131';
import {coverMetadata,panelPaintRange,coverParts,coverTextRole,coverTextPose,backTextWidth,backTextPlacement,subtitleSpace,subtitlePlacement,coverLayerImage,coverLayerEdits,dimensions as coverSize,newBook,printCover} from './paperback.js?v=131';
import {reflowLayers} from './cover-reflow.js?v=131';
import {unpackPainting,closeImages} from './painting-file.js?v=131';
import {clipboardPng, pasteClip} from './clipboard.js?v=48';
import {openImage, printResolution} from './image-files.js?v=50';
import {initialSheet, papers, letter, validSize} from './sheet.js?v=18';
import {createCharcoal} from './charcoal.js?v=85';
import {createPastel, createThumbRub, defaultRubMedium, isPastel} from './pastel.js?v=85';
import {createMediaStroke,defaultInkWater,isFlatOil,isMediaTip} from './media-brushes.js?v=119';
import {createPencil, graphiteGrades, defaultGrade} from './pencil.js?v=85';

import {defaultRakeThickness, sizeKey} from './brush-memory.js?v=119';
const editsPixels = e => e.tool === 'contents' || e.tool === 'cut' || e.tool === 'paste';

// Show a hint of direction while the artist has time to return to Level.
// Only downhill motion uses this clock. Drying and capillary spread continue.
const tiltCreepMs=2000;
function tiltPull(elapsedMs) {
  const ramp=Math.min(1,Math.max(0,(elapsedMs-tiltCreepMs)/1000));
  return 0.02+0.23*ramp;
}

function pigmentRGBA(hex) {
  const channels = hex.slice(1).match(/../g);
  return new Float32Array([...channels.map(channel => parseInt(channel,16)/255),1]);
}
const waxBlack = pigmentRGBA(ivoryBlack);

function readPoint(event, map, size) {
  const pen = event.pointerType === 'pen';
  const radians = Math.PI / 180;
  const tx = pen ? Math.tan((event.tiltX || 0) * radians) : 0;
  const ty = pen ? Math.tan((event.tiltY || 0) * radians) : 0;
  const tilt = Math.atan(Math.hypot(tx, ty));
  const pressure = pen && event.pressure > 0 ? Math.min(1, event.pressure) : 0.5;
  const base = size * (.55 + .9 * pressure) / 2;
  return {...map.toPaper(event.clientX, event.clientY),
    major: base * (1 + 1.8 * Math.sin(tilt)),
    minor: base, pressure, angle: Math.atan2(ty, tx) - map.angle, tiltDegrees: Math.round(tilt / radians)};
}

function dab(mark, destination, deposit, tipValue = mark.pressure ?? 0.5) {
  destination.push(mark.x, mark.y, mark.major, mark.minor, Math.cos(mark.angle), Math.sin(mark.angle), deposit, tipValue);
}

export function startStudio(canvas, initialLayers, callbacks, initialBrush) {
  const events = new AbortController();
  let baseline = new Map(), committedCount = 0, committedWet = false;
  let history = [], future = [], palette = [], mixerUndo = [];
  let palettePrefs = null, brushHex = '#213029';
  let paint=initialBrush?.paint ?? freshPaint();
  let gravity=[0,0], tiltedAt=null, flowTimer=null;
  let washField = null, washTimer = null, washBusy = false;
  let filmTimer=null, hasPaperFilm=false, nextWashLayer=0;
  const preparedFields=new Map();
  let guideDrawn=false, guideTimer=null;
  let fileOpen = false, placement = null;
  let clipboard = null, documentKey = {};
  const repaintLayers = new Set();
  const thumbnails = new Map();
  let thumbnailListener = null;
  let active = null, last = null, stroke = null;
  let penSample = null, shapeHold = null;
  let spray = null, sprayTimer = null;
  const graphics = createGraphicsReport();
  let renderer = null, disposed = false, reset = true, frame = 0;
  const dirty = new Set();
  let cover=null;
  let sheet = initialSheet, docSize = {width:canvas.width,height:canvas.height,dpi:letter.dpi};
  let layers = initialLayers, selectedLayer = 0;
  let order = initialLayers.map((_,id) => id);
  let indexedArt = null, allocating = false;
  let brushColor = new Float32Array([33/255, 48/255, 41/255, 1]);
  let thickness = initialBrush?.thickness ?? 0, rakeThickness = initialBrush?.rakeThickness ?? defaultRakeThickness, lightDegrees = 0;
  let surfaceLight = 0, pigmentLight = 0, settleTimer = null, lightInFlight = null;
  let redrawRequested = true, connectionAttempt = 0, reconnectTimer = null;
  let brushKind = initialBrush?.brush ?? 'round', brushAction = initialBrush?.action ?? 'paint';
  let pencilGrade = initialBrush?.grade ?? defaultGrade, charcoalGrip = initialBrush?.grip ?? 'auto';
  let dryStroke = null, wetSurface=false;
  let hoverGrip, hoverTool, hoverType, hoverTip;
  let pixelTip = null;
  const piledLayers = new Set(), loadedLayers = new Set();
  let brushOpacity = initialBrush?.opacity ?? 100, brushSize = initialBrush?.sizes[sizeKey(brushKind)] ?? 18;
  let inputType = '', readout = '', shown = '';
  const listen = (target, name, action) => target.addEventListener(name, action, {signal: events.signal});
  function brushThickness() {
    if(brushKind==='chinaMarker' || isWaterBrush(brushKind) || brushKind==='inkPen' || brushKind==='dipPen') return 0;
    if(isFlatOil(brushKind)) return 42;
    if(brushKind==='knife') return paint.knifeThickness ?? defaultKnife.thickness;
    if(brushKind==='flat') return paint.flatThickness ?? 70;
    return brushKind==='rake' ? rakeThickness : thickness;
  }
  async function hasCanvasContents() {
    if (cover || sheet.fill !== null) return true;
    const current = renderer;
    if (redrawRequested && current) { cancelAnimationFrame(frame); render(); }
    for (const [slot,id] of order.entries()) {
      const art=layerArt(id);
      if (!art.length) continue;
      if (art.at(-1).tool==='fillLayer' && !art.at(-1).alphaLocked) return true;
      // Include artwork on hidden and zero-opacity layers. If the GPU is
      // reconnecting, protect any layer that still has drawing history.
      if (textOnLayer(id) || !current || await current.contentBounds(slot)) return true;
    }
    return false;
  }
  let contentsTimer, contentsRevision=0;
  function reportCanvasContents() {
    if (disposed || !callbacks.canvasContents) return;
    clearTimeout(contentsTimer);
    const revision=++contentsRevision;
    if (cover || sheet.fill !== null) { callbacks.canvasContents(true); return; }

    let hasEdits=false;
    for (const id of order) {
      const edit=layerArt(id).at(-1);
      if (!edit) continue;
      hasEdits=true;
      // A normal paint stroke adds material. No GPU readback on the drawing path.
      if (edit.tool==='fillLayer' && !edit.alphaLocked) { callbacks.canvasContents(true); return; }
      if (edit.color && edit.tool!=='knife' && !edit.action && !edit.alphaLocked && !edit.clearWater && !edit.spotDry &&
          (edit===stroke || edit.marks?.length || edit.tiles?.size)) {
        callbacks.canvasContents(true);
        return;
      }
    }
    callbacks.canvasContents(hasEdits);
    if (hasEdits && active===null) {
      // Cuts, erasing and transforms can leave an edited layer entirely blank.
      // Protect it until the rendered contents are known, ignoring obsolete results.
      contentsTimer=setTimeout(async()=>{
        const hasPaint=await hasCanvasContents().catch(()=>true);
        if (!disposed && revision===contentsRevision) callbacks.canvasContents(hasPaint);
      },200);
    }
  }
  let memoryRevision = 0, sampledRevision = -1, retained = 0, sampledClipboard, sampledPalette, sampledPaletteLength, sampledPathLength;
  function artworkBytes() {
    if (!renderer) return null;
    const pathLength = palette.at(-1)?.path?.length;
    if (sampledRevision !== memoryRevision || active !== null || washField?.wet.size || preparedFields.size || flowTimer !== null ||
        sampledClipboard !== clipboard || sampledPalette !== palette || sampledPaletteLength !== palette.length || sampledPathLength !== pathLength) {
      retained = retainedBytes([baseline,history,future,palette,mixerUndo,clipboard?.clip,washField,preparedFields,cover]);
      sampledRevision = memoryRevision;
      sampledClipboard = clipboard;
      sampledPalette = palette;
      sampledPaletteLength = palette.length;
      sampledPathLength = pathLength;
    }
    return renderer.memoryBytes + retained;
  }
  function containsWetMaterial(edits) {
    return edits.some(e => e.preserved?.some(p => p.clip?.wet) || (e.load!==undefined && e.thickness>0) || e.clip?.wet);
  }
  function historyState() {
    indexedArt = null;
    if (active === null) {
      const older = olderEdits(history);
      if (older) {
        const sealed = history.splice(0,older);
        committedWet ||= containsWetMaterial(sealed);
        indexLayerArt(sealed,baseline);
        committedCount += older;
      }
    }
    memoryRevision++;
    wetSurface = committedWet || containsWetMaterial(history);
    piledLayers.clear();
    loadedLayers.clear();
    if (wetSurface) {
      for (const id of order) {
        const edits = layerArt(id);
        if (edits.some(e => e.piledRake || e.clip?.piled)) piledLayers.add(id);
        if (edits.some(e => (e.loadedBristles && e.load > 0 && e.thickness > 0) || e.clip?.loadedBristles)) loadedLayers.add(id);
      }
    }
    scheduleFilmExpiry();
    reportCanvasContents();
    callbacks.history(history.length > 0 && active === null, future.length > 0 && active === null);
  }
  function scheduleFrame() {
    if (frame || disposed || !renderer) return;
    frame = requestAnimationFrame(render);
  }
  function requestFrame() {
    redrawRequested = true;
    scheduleFrame();
  }
  function requestLightFrame() {
    if (!lightInFlight && (surfaceLight !== lightDegrees || (settleTimer === null && pigmentLight !== lightDegrees))) {
      scheduleFrame();
    }
  }
  function resetLighting() {
    clearTimeout(settleTimer);
    settleTimer = null;
    lightInFlight = null;
    surfaceLight = pigmentLight = lightDegrees;
  }
  function updateLighting() {
    let changed = surfaceLight !== lightDegrees;
    surfaceLight = lightDegrees;
    // Relief can be lit directly from its height. Metallic reflections are
    // baked into the layer and only need to be rebuilt at the settled angle.
    if (settleTimer === null && pigmentLight !== lightDegrees) {
      pigmentLight = lightDegrees;
      for (const id of order) {
        if (layerArt(id).some(edit => edit.pigment?.finish === 'Metallic' || edit.clip?.lighting)) {
          repaintLayers.add(id);
          changed = true;
        }
      }
    }
    return changed;
  }
  function layerArt(id) {
    indexedArt ??= indexLayerArt(history,new Map(baseline),baseline);
    return indexedArt.get(id) || [];
  }
  function textOnLayer(id) {
    return layerArt(id)[0]?.image?.text;
  }
  function imageOnLayer(id) {
    return layerArt(id).findLast(edit => edit.tool === 'image')?.image;
  }
  function invalidateThumbnails() {
    if (!thumbnailListener && !thumbnails.size) return;
    if (reset) {
      thumbnails.clear();
      thumbnailListener?.();
    } else if (dirty.size || repaintLayers.size) {
      const changed = new Set(repaintLayers);
      for (const edit of dirty) changed.add(edit.layer);
      for (const id of changed) thumbnails.delete(id);
      thumbnailListener?.(changed);
    }
  }
  function layerThumbnail(id) {
    if (!renderer || disposed) return null;
    if (redrawRequested && frame) {
      cancelAnimationFrame(frame);
      render();
    }
    const slot = order.indexOf(id);
    if (slot < 0 || !layerArt(id).length) return null;
    if (thumbnails.has(id)) return thumbnails.get(id);
    const result = renderer.readThumbnail(slot).then(clipboardPng).catch(error => {
      if (thumbnails.get(id) === result) thumbnails.delete(id);
      throw error;
    });
    thumbnails.set(id,result);
    return result;
  }
  function gridForLayer() {
    const placed = layerArt(selectedLayer).findLast(editsPixels);
    if (placed?.tool === 'cut') return pixelGrid(null,null,brushSize);
    if (placed) return pixelGrid(placed.rect ?? placed.clip,placed.pose,brushSize);
    const image = imageOnLayer(selectedLayer);
    const pose = image && (layerArt(selectedLayer).findLast(e => e.tool === 'transform')?.pose
      ?? initialPlacement(image.bitmap,docSize));
    return pixelGrid(image?.bitmap,pose,brushSize);
  }
  // GPU slots follow the current order. Undo history always addresses stable layer IDs.
  function replayLayer(id, slot, omitTopWash=false, lamp=pigmentLight) {
    const art = washRuns(layerArt(id));
    if (!art.length && placement?.layer !== id) {
      renderer.releaseLayer(slot);
      return;
    }
    const omitted=omitTopWash ? washTail(art) : null;
    const target = placement?.layer === id && !placement.contents ? placement.pose : art.findLast(edit => edit.tool === 'transform')?.pose;
    let authored;
    for (const edit of art) {
      if (edit.tool === 'transform') {
        authored = edit.pose;
        continue;
      }
      if (editsPixels(edit)) authored = undefined;
      let transform;
      if (edit.tool === 'image') {
        authored = initialPlacement(edit.image.bitmap, docSize);
        transform = target && !samePlacement(authored, target) ? target : null;
      } else {
        transform = changeOfPlacement(authored, target);
      }
      if (edit.tool === 'wetWash') {
        if (edit===omitted) continue;
        renderer.drawWet(edit,slot,transform,edit.tiles.keys(),washField?.first===edit.group && id===selectedLayer && edit===washTail(art) && !transform);
        continue;
      }
      const drawEdit=edit.clip?.lighting ? {...edit,clip:relitColor(edit.clip,lamp)} : edit;
      renderer.draw({...drawEdit, layer:slot}, 0, transform, edit===stroke);
      edit.drawn = edit.marks.length;
    }
  }
  function drawWaterGuide() {
    const now=performance.now(), stack=[];
    let fadingFilm=false;
    for (const [slot,id] of order.entries()) {
      const layer=layers[id];
      if (!layer.visible || !layer.opacity) continue;
      const last=washTail(layerArt(id));
      const paperFilm=hasPaperFilm ? filmOnLayer(id) : null;
      const film=paperMoisture(paperFilm,now);
      let field=preparedFields.get(id);
      if (last?.tool==='wetWash' && last.wetNow && field?.owner!==last) {
        if (washField?.layer===id && washField.owner===last) {
          field=washField;
        } else {
          field=openWash(layerArt(id),id,docSize);
          field.started=field.lastStep=now;
        }
        preparedFields.set(id,field);
      }
      if (field?.wet.size || film || (stack.length && last)) {
        stack.push({slot,field,film,panelRange:last?.panelRange ?? (film ? paintRange(id) : undefined),excluded:film ? paperFilm.excluded : null,opacity:layer.opacity/100});
        fadingFilm ||= film>0;
      }
    }
    if (preparedFields.size) scheduleWash();
    if (stack.length && !placement) {
      renderer.showWater(stack);
      guideDrawn=true;
    } else if (guideDrawn) {
      renderer.hideWater();
      guideDrawn=false;
    }
    if (fadingFilm && guideTimer===null) {
      guideTimer=setTimeout(()=>{ guideTimer=null; requestFrame(); },250);
    } else if (!fadingFilm && guideTimer!==null) {
      clearTimeout(guideTimer);guideTimer=null;
    }
  }
  function render(time,clean=false) {
    frame = 0;
    if (!renderer) return;
    const lightingChanged = !lightInFlight && updateLighting();
    if (!redrawRequested && !lightingChanged) return;
    redrawRequested = false;
    const timing = graphics.measuring ? graphics.beginSample(stroke && dirty.has(stroke) && !reset && !clean) : null;
    renderer.setLamp?.(pigmentLight);
    renderer.setSheet(sheet);
    if (reset) {
      renderer.clear();
      order.forEach((id,slot)=>replayLayer(id,slot));
    } else {
      for (const layer of repaintLayers) {
        const slot = order.indexOf(layer);
        if (slot < 0) continue;
        renderer.clear(slot);
        replayLayer(layer, slot);
      }
      for (const item of dirty) {
        if (repaintLayers.has(item.layer)) continue;
        if (item.tool === 'wetWash') {
          if (item.layer!==selectedLayer || item!==washTail(layerArt(item.layer))) {
            const slot=order.indexOf(item.layer);
            if (slot>=0) { renderer.clear(slot); replayLayer(item.layer,slot); }
            continue;
          }
          renderer.drawWet(item,order.indexOf(item.layer),null,item.pending,true);
          continue;
        }
        renderer.draw({...item, layer:order.indexOf(item.layer)}, item.drawn,null,item===stroke);
        item.drawn = item.marks.length;
      }
    }
    if (!washField || (!washField.wet.size && active===null)) {
      renderer.releaseWet?.();
      if (washField) { stopWash(); scheduleWash(); }
    }
    renderer.retainStroke?.(stroke?.marks);
    invalidateThumbnails();
    placement?.drawPreview?.();
    const piledRake = Boolean(placement?.pasting && placement.bitmap.piled) || order.some(id => piledLayers.has(id) && layers[id].visible && layers[id].opacity > 0);
    const loadedLight = Boolean(placement?.pasting && placement.bitmap.loadedBristles) || order.some(id => loadedLayers.has(id) && layers[id].visible && layers[id].opacity > 0);
    timing?.brushDone(renderer);
    renderer.present(order.map(id => layers[id]), surfaceLight, wetSurface || Boolean(placement?.pasting && placement.bitmap.wet), piledRake, loadedLight);
    if (!clean) drawWaterGuide();
    timing?.frameDone(renderer);
    for (const item of dirty) item.pending?.clear();
    dirty.clear();
    repaintLayers.clear();
    if (lightingChanged) {
      const submitted = renderer.whenIdle();
      lightInFlight = submitted;
      submitted.then(() => {
        if (lightInFlight !== submitted) return;
        lightInFlight = null;
        requestLightFrame();
      }, () => {
        // Device loss has its own reconnect path.
        if (lightInFlight === submitted) lightInFlight = null;
      });
    }
    if (readout !== shown) { callbacks.input(readout); shown = readout; }
    reset = false;
  }
  function releaseImages(edits) {
    for (const edit of edits) if (edit.tool === 'image') renderer?.forgetImage?.(edit.image.bitmap);
    for(const edit of edits) if(edit.tool==='paperback') {
      if(edit.preserved) releaseImages(edit.preserved);
      if(edit.materialEdits) releaseImages(edit.materialEdits);
    }
    closeImages(edits);
  }
  function discardFuture() {
    releaseImages(future);
    future.length = 0;
  }
  function stamp(point,distance) {
    // Loading measures paint delivered per canvas pixel traveled.
    dab(point,stroke.marks,distance * ((stroke.load ?? 100) / 100));
  }
  function stopFlow() {
    if (flowTimer === null) return;
    clearTimeout(flowTimer);
    flowTimer = null;
    callbacks.flowing?.(false);
  }
  function startFlowSteps(advance) {
    const started=performance.now();
    function tick() {
      const elapsed=performance.now()-started;
      let more = false;
      try { more = advance(tiltPull(elapsed)); }
      finally {
        if (!more) stopFlow();
        // Save most of the finite flow steps for after the initial creep.
        else if (flowTimer !== null) flowTimer = setTimeout(tick,elapsed<tiltCreepMs ? 200 : 50);
      }
    }
    flowTimer = setTimeout(tick,200);
    callbacks.flowing?.(true);
  }
  function wetBounds() {
    const art=layerArt(selectedLayer);
    const target=art.findLast(e=>e.tool==='transform')?.pose;
    const total=[Infinity,Infinity,-Infinity,-Infinity];
    let authored;
    for(const e of art) {
      if(e.tool==='image') { authored=initialPlacement(e.image.bitmap,docSize); continue; }
      if(e.tool==='transform') { authored=e.pose; continue; }
      if (e.tool === 'cut') {
        if (!e.rect) total.splice(0,4,Infinity,Infinity,-Infinity,-Infinity);
        authored=undefined; continue;
      }
      if (e.tool === 'paste') {
        authored=undefined;
        if (e.clip.depth) {
          const box=[0,0,e.clip.width,e.clip.height];
          const r={x:0,y:0,width:e.clip.width,height:e.clip.height};
          const b=boundsAfterPlacement(box,r,e.pose,docSize);
          if (b[0]<b[2] && b[1]<b[3]) {
            total[0]=Math.min(total[0],b[0]); total[1]=Math.min(total[1],b[1]);
            total[2]=Math.max(total[2],b[2]); total[3]=Math.max(total[3],b[3]);
          }
        }
        continue;
      }
      if (e.tool === 'contents') {
        const moved=boundsAfterPlacement(total,e.rect,e.pose,docSize);
        if (e.partial) {
          total[0]=Math.min(total[0],moved[0]); total[1]=Math.min(total[1],moved[1]);
          total[2]=Math.max(total[2],moved[2]); total[3]=Math.max(total[3],moved[3]);
        } else total.splice(0,4,...moved);
        authored=undefined;
        continue;
      }
      let box=e.box;
      if(!box) {
        if(e.tool==='knife') {
          if(!Number.isFinite(total[0])) continue;
          box=[Infinity,Infinity,-Infinity,-Infinity];
          for(const m of e.marks) {
            box[0]=Math.min(box[0],m.x-m.radius-8);box[1]=Math.min(box[1],m.y-m.radius-8);
            box[2]=Math.max(box[2],m.x+m.radius+8);box[3]=Math.max(box[3],m.y+m.radius+8);
          }
        } else {
          if((!e.thickness && e.action!=='smudge') || e.action==='erase' || isPastel(e.tool) || ['pencil','charcoal'].includes(e.tool)) continue;
          box=[Infinity,Infinity,-Infinity,-Infinity];
          for(let i=0;i<e.marks.length;i+=8) {
            const r=1.5*Math.max(e.marks[i+2],e.marks[i+3]),x=e.marks[i],y=e.marks[i+1];
            box[0]=Math.min(box[0],x-r);box[1]=Math.min(box[1],y-r);
            box[2]=Math.max(box[2],x+r);box[3]=Math.max(box[3],y+r);
          }
        }
        if(!Number.isFinite(box[0])) continue;
      }
      const b=mapBounds(box,changeOfPlacement(authored,target),[docSize.width,docSize.height]);
      if(e.tool==='flow') {
        // One tick can move paint by at most two pixels along each paper axis.
        // A burst interrupted after a single tick used only a little of its margin.
        const reach=e.marks.length;
        b[0]=Math.max(b[0],total[0]-reach); b[1]=Math.max(b[1],total[1]-reach);
        b[2]=Math.min(b[2],total[2]+reach); b[3]=Math.min(b[3],total[3]+reach);
      }
      if (b[0]>=b[2] || b[1]>=b[3]) continue;
      total[0]=Math.min(total[0],b[0]);total[1]=Math.min(total[1],b[1]);
      total[2]=Math.max(total[2],b[2]);total[3]=Math.max(total[3],b[3]);
    }
    if(total[0]>=total[2] || total[1]>=total[3]) return null;
    return [Math.max(0,total[0]-96),Math.max(0,total[1]-96),
      Math.min(docSize.width,total[2]+96),Math.min(docSize.height,total[3]+96)];
  }
  function stopWash() {
    clearTimeout(washTimer);
    washTimer = null;
    if (washField) washField.revision++;
    washField = null;
  }
  function paintRange(id) {
    return cover ? panelPaintRange(layers[id]?.coverRole,docSize.width) : undefined;
  }
  function filmOnLayer(id) {
    return layerArt(id).findLast(edit=>edit.paperFilm!==undefined)?.paperFilm;
  }
  function scheduleFilmExpiry() {
    if (!hasPaperFilm) return;
    clearTimeout(filmTimer);
    filmTimer=null;
    const now=performance.now();
    let soonest=Infinity;
    for (const id of order) {
      const until=filmOnLayer(id)?.until;
      if (until>now) soonest=Math.min(soonest,until);
    }
    if (Number.isFinite(soonest)) filmTimer=setTimeout(historyState,Math.ceil(soonest-now)+1);
  }
  function preparePaper(allVisible) {
    if (!renderer || active!==null || allocating || fileOpen || placement) return;
    const ids=(allVisible ? order : [selectedLayer]).filter(id=>layers[id].visible && !textOnLayer(id));
    if (!ids.length) return;
    stopFlow();
    stopWash();
    hasPaperFilm=true;
    discardFuture();
    const now=performance.now();
    const duration=.64/evaporationRate(paint.drying??defaultDrying);
    const batch={};
    for (const id of ids) {
      const field=openWash(layerArt(id),id,docSize,paintRange(id) ?? null);
      const edit={tool:'wetWash',tip:field.owner?.tip??'wash',paper:sheet.paper,layer:id,
        panelRange:paintRange(id),paperFilm:{until:now+duration,duration},batch,tiles:new Map(),pending:new Set(),marks:[],drawn:0};
      edit.group=field.first??=edit;
      if (!layers[id].alphaLocked) wetExistingWash(field,edit);
      field.owner=edit;
      field.started=field.lastStep=now;
      edit.wetNow=field.wet.size>0;
      history.push(edit);
      preparedFields.delete(id);
      if (field.wet.size) preparedFields.set(id,field);
      if (id===selectedLayer) washField=field;
      if (edit.tiles.size) repaintLayers.add(id);
    }
    historyState();
    requestFrame();
    scheduleWash();
  }
  function currentWash(forPainting=false) {
    const art=layerArt(selectedLayer);
    const tail=washTail(art);
    const range=forPainting ? paintRange(selectedLayer) : tail?.panelRange;
    if (!washField || washField.layer!==selectedLayer || washField.owner!==tail ||
        !sameWashRange(washField.owner?.panelRange,range)) {
      stopWash();
      const cached=preparedFields.get(selectedLayer);
      washField=cached && cached.owner===tail && sameWashRange(tail?.panelRange,range)
        ? cached : openWash(art,selectedLayer,docSize,range ?? null);
      if (washField.first) repaintLayers.add(selectedLayer);
    }
    return washField;
  }
  function canFlow(field) {
    if (!field || !field.owner) return false;
    return preparedFields.get(field.layer)===field &&
      !future.length && !disposed && !fileOpen && !placement && !allocating && !document.hidden &&
      order.includes(field.layer) && layers[field.layer].visible && !layers[field.layer].alphaLocked && field.wet.size && renderer;
  }
  function runningFields() {
    return [...new Set([washField,...preparedFields.values()])].filter(canFlow);
  }
  function scheduleWash() {
    if (washTimer!==null || washBusy || !runningFields().length) return;
    washTimer=setTimeout(advanceWash,55);
  }
  async function advanceWash() {
    washTimer=null;
    const fields=runningFields();
    if (!fields.length) return;
    const field=fields[nextWashLayer++ % fields.length], current=renderer;
    const owner=field.owner, snapshot=new Map(field.tiles);
    field.reading=snapshot;
    const now=performance.now(), tiltStart=tiltedAt;
    const pull=tiltStart===null ? 0 : tiltPull(now-Math.max(tiltStart,field.started??now));
    // Level can be chosen while the GPU is still returning a tilted wash.
    const valid=()=>canFlow(field) && current===renderer && owner===field.owner &&
      (!pull || tiltStart===tiltedAt);
    const angle=view.mapping().angle, c=Math.cos(angle), s=Math.sin(angle), [x,y]=gravity;
    washBusy=true;
    try {
      const elapsed=Math.max(55,now-(field.lastStep??now));
      const updates=await current.stepWet({...field,tiles:snapshot,wet:new Map(field.wet)},[pull*(x*c+y*s),pull*(y*c-x*s)],papers[owner.paper].code,paint.drying??defaultDrying,valid,elapsed);
      if (updates && valid()) {
        field.lastStep=now;
        for (const [key,{tile,flags}] of updates) {
          // The brush owns a tile as soon as it touches it during this step.
          if (field.tiles.get(key)!==snapshot.get(key)) continue;
          field.tiles.set(key,tile);
          owner.tiles.set(key,tile);
          owner.pending.add(key);
          if (flags) field.wet.set(key,flags); else field.wet.delete(key);
        }
        if (callbacks.benchmark) field.steps=(field.steps??0)+1;
        owner.wetNow=field.wet.size>0;
        if (field===washField && field.layer===selectedLayer && owner===washTail(layerArt(field.layer))) dirty.add(owner);
        else { owner.pending.clear(); repaintLayers.add(field.layer); }
        if (!owner.wetNow) preparedFields.delete(field.layer);
        requestFrame();
        if (!owner.wetNow) historyState();
      }
    } catch(error) {
      if (current===renderer && canFlow(field)) {
        preparedFields.delete(field.layer);
        if (field===washField) stopWash();
        reportLayerError(error);
      }
    } finally {
      field.reading=null;
      washBusy=false;
      scheduleWash();
    }
  }
  listen(document,'visibilitychange',scheduleWash);
  function flow() {
    if (washTail(layerArt(selectedLayer))?.tool==='wetWash') { scheduleWash(); return; }
    if(flowTimer!==null || active!==null || fileOpen || allocating || placement || !renderer || !layers[selectedLayer].visible ||
        Math.hypot(...gravity)<0.09) return;
    const art = layerArt(selectedLayer);
    const lastEdit = art.at(-1);
    if (lastEdit?.tool==='waterRun' || (lastEdit && isWaterBrush(lastEdit.tool) && lastEdit.water!==undefined) || lastEdit?.tool==='dryWater') {
      if (layers[selectedLayer].alphaLocked) return;
      const downhill=()=>{
        const a=view.mapping().angle, c=Math.cos(a), s=Math.sin(a), [x,y]=gravity;
        return [x*c+y*s, y*c-x*s];
      };
      const run=makeWaterFlow(art,...downhill(),selectedLayer);
      if (!run) return;
      run.panelRange=paintRange(selectedLayer);
      const prior=history.at(-1);
      let committed=false;
      startFlowSteps(pull => {
        if (disposed || document.hidden || active!==null || fileOpen || allocating || placement ||
            !renderer || selectedLayer!==run.layer || !layers[run.layer].visible || layers[run.layer].alphaLocked ||
            history.at(-1)!==(committed?run:prior) || Math.hypot(...gravity)<0.09) return false;
        // Wait for the previous batch to reach the canvas before adding more.
        if (!dirty.has(run)) {
          const before=run.marks.length;
          const more=advanceWater(run,...downhill(),docSize.width,docSize.height,pull);
          if (run.marks.length>before) {
            if (!committed) { discardFuture(); history.push(run); historyState(); committed=true; }
            dirty.add(run);
            requestFrame();
          }
          return more;
        }
        return true;
      });
      return;
    }
    const box=wetBounds();
    if(!box) return;
    const edit={tool:'flow',layer:selectedLayer,panelRange:paintRange(selectedLayer),box,marks:[],drawn:0,alphaLocked:layers[selectedLayer].alphaLocked||undefined};
    startFlowSteps(pull => {
      if(document.hidden || disposed || !renderer || active!==null || fileOpen || allocating || placement ||
         selectedLayer!==edit.layer || !layers[selectedLayer].visible || Math.hypot(...gravity)<0.09) return false;
      if(!edit.marks.length) { discardFuture(); history.push(edit); historyState(); }
      if(history.at(-1)!==edit) return false;
      const a=view.mapping().angle, c=Math.cos(a),s=Math.sin(a),[x,y]=gravity;
      edit.marks.push(Math.fround(pull*(x*c+y*s)),Math.fround(pull*(y*c-x*s)));
      dirty.add(edit);requestFrame();
      return edit.marks.length<96;
    });
  }
  function setGravity(x,y) {
    if(x===0 && y===0) {
      gravity=[0,0]; tiltedAt=null; stopFlow(); return;
    }
    const magnitude=Math.max(1,Math.hypot(x,y));x/=magnitude;y/=magnitude;
    const moved=Math.hypot(gravity[0]-x,gravity[1]-y);
    if(moved<0.001) return;
    const level=Math.hypot(...gravity)<0.09;
    gravity=[x,y];
    // Live washes also respond to shallow tilts below the burst threshold.
    const shallow=Math.hypot(x,y)<0.09;
    if(tiltedAt===null || (level && !shallow)) tiltedAt=performance.now();
    if(shallow) stopFlow();
    else if(flowTimer===null && (level || moved>0.16)) flow();
  }
  function finish(time = performance.now()) {
    if (active === null) return;
    if (shapeHold) {
      shapeHold.finish(history.at(-1)===stroke);
      if (shapeHold.snapped) readout=inputType==='pen'?'Pen':inputType==='touch'?'Finger':'Mouse / trackpad';
      shapeHold=null;
    }
    if (dryStroke) {
      if (stroke === history.at(-1)) dryStroke.finish();
      dryStroke = null;
    }
    if (spray) {
      clearInterval(sprayTimer);
      if (stroke === history.at(-1) && last) spray(last, time, true);
      spray = null;
      sprayTimer = null;
    }
    // A tap has no travel direction. Print the flat tip at its contact angle.
    if (stroke === history.at(-1) && stroke.tufts && !stroke.marks.length && last) {
      stamp(last, last.minor * 0.55);
      dirty.add(stroke);
      requestFrame();
    }
    if (stroke === history.at(-1) && stroke.action === 'smudge') {
      // A stationary tip has no paint to carry. Keep the previous redo history.
      const m = stroke.marks;
      let moved = false;
      for (let i = 8; i < m.length && !moved; i += 8) {
        moved = m[i] !== m[i-8] || m[i+1] !== m[i-7];
      }
      if (!moved) { history.pop(); dirty.delete(stroke); }
    }
    if (stroke === history.at(-1)) discardFuture();
    const releaseWater = isWetStroke(stroke) && history.at(-1)===stroke;
    const releaseWet = stroke.load!==undefined && stroke.thickness>0 && history.at(-1)===stroke;
    penSample = null;
    pixelTip = null;
    active = null;
    last = null;
    stroke = null;
    historyState();
    if(releaseWet || releaseWater) flow();
    scheduleWash();
  }
  function makeDryStroke(emit, pointerType) {
    if (brushKind === 'knife') return createBladeStroke(emit,pointerType,paint,brushSize,brushAction,()=>paint);
    if (isMediaTip(brushKind)) return createMediaStroke(emit, brushKind, pointerType);
    if (brushKind === 'pencil') return createPencil(emit);
    if (brushKind === 'charcoal') return createCharcoal(emit, charcoalGrip, pointerType);
    if (brushKind === 'thumbRub') return createThumbRub(emit);
    if (isPastel(brushKind)) return createPastel(emit, brushKind, pointerType);
    return null;
  }
  function sprayRadius(diameter, pressure) {
    return Math.max(0.6, diameter * (0.42 + 0.16 * pressure));
  }
  function bristleMinor(minor, rake) {
    return Math.max(0.75, minor * (rake ? 0.17 : 0.32));
  }
  function addDryMark(mark, dose) {
    if (stroke.tool==='wetWash') {
      if (stroke.spotDry) {
        if (!dryWashDab(washField,stroke,mark,performance.now())) return;
        if (washField.owner!==stroke) {
          history.push(stroke);
          washField.owner=stroke;
          preparedFields.set(selectedLayer,washField);
          historyState();
        }
      } else {
        const now=performance.now();
        const wasDry=washField.wet.size===0;
        addWashDab(washField,stroke,mark,dose,paperMoisture(stroke.brushFilm,now));
        if (wasDry && washField.wet.size) {
          // A held brush can outlast the water in its first dab. Resume the
          // same field so later drying steps see every mark in this stroke.
          washField.started=washField.lastStep=now;
          preparedFields.set(selectedLayer,washField);
        }
      }
      stroke.wetNow=washField.wet.size>0;
      scheduleWash();
    } else {
      // Alpha-locked watercolors replay stored dabs on existing paint.
      const deposit = stroke.opaqueWatercolor ? Math.min(1, dose * (4 - 1.5 * stroke.water/100)) : dose;
      dab(mark, stroke.marks, deposit);
    }
    dirty.add(stroke);
    requestFrame();
  }
  function sample(event, map, time = event.timeStamp) {
    if (graphics.measuring) graphics.input();
    const point = readPoint(event, map, brushSize);
    if (inputType === 'pen') penSample = event;
    if (shapeHold?.point(point)) return;
    readout = inputType === 'pen' ? 'Pen tilt ' + point.tiltDegrees + '°'
      : inputType === 'touch' ? 'Finger' : 'Mouse / trackpad';
    paintPoint(point,event.type,event.pressure,time);
  }
  function paintPoint(point,type,pressure,time) {
    if (pixelTip) {
      pixelTip.sample(point,stroke.marks);
      dirty.add(stroke);
      last = point;
      return;
    }
    if (dryStroke) {
      if (inputType === 'pen' && pressure === 0) point.pressure = 0;
      if (type === 'pointerup' && last && inputType === 'pen') {
        point.pressure = last.pressure;
        point.angle = last.angle;
        point.tiltDegrees = last.tiltDegrees;
      }
      dryStroke.sample(point, brushSize);
      last = point;
      return;
    }
    if (stroke.tool === 'airbrush') {
      // The nozzle stays round. Pressure meters the flow and gently widens the cone.
      if (inputType === 'pen' && type === 'pointerup' && last) point.pressure = last.pressure;
      point.major = point.minor = sprayRadius(sprayDiameter(brushSize), point.pressure);
      point.angle = 0;
      last = point;
      if (spray) spray(point, time);
      else {
        spray = createSpray(point, time, (mark, dose) => {
          // Pressure is already in dose and radius. Store a droplet seed in the
          // eighth float so holds, Undo and file replay reproduce this exact mist.
          dab(mark, stroke.marks, dose, Math.floor(Math.random() * 65536));
          dirty.add(stroke);
          requestFrame();
        });
        sprayTimer = setInterval(() => spray(last, performance.now()), sprayInterval);
      }
      return;
    }
    const rake = stroke.tool === 'rake';
    if ((rake || stroke.load!==undefined) && inputType === 'pen' && type === 'pointerup' && last) {
      // A lift can report zero pressure at a new position. Keep the last contact footprint.
      point.pressure = last.pressure;
      point.major = last.major;
      point.minor = last.minor;
    } else if (stroke.tufts) {
      // A shorter footprint lets the rake teeth follow a turn without filling its channels.
      point.minor = bristleMinor(point.minor, rake);
    }
    if (!last) {
      // Orient the first bristle impression from the first motion sample.
      if (!stroke.tufts) dab(point, stroke.marks, point.minor * 0.55);
    } else {
      const dx = point.x - last.x, dy = point.y - last.y;
      const distance = Math.hypot(dx, dy);
      if (stroke.tufts && distance < 0.01) return;
      let turn;
      if (stroke.tufts) {
        const normal = Math.atan2(dy, dx) + Math.PI / 2;
        if (!stroke.marks.length) {
          last.angle = normal;
          stamp(last,last.minor*0.55);
        }
        // The tip is symmetric. Reversing direction does not flip the bristles.
        const delta = normal - last.angle;
        const shortestTurn = 0.5 * Math.atan2(Math.sin(2 * delta), Math.cos(2 * delta));
        turn = shortestTurn * (1 - Math.exp(-distance / Math.max(1, point.major * 0.18)));
        point.angle = last.angle + turn;
      } else {
        turn = Math.atan2(Math.sin(point.angle - last.angle), Math.cos(point.angle - last.angle));
      }
      const travel = distance + Math.abs(turn) * (stroke.tufts ? point.major : 0);
      const spacing = Math.max(.7, Math.min(last.minor, point.minor) * (stroke.loadedBristles ? .57 : .35));
      const steps = Math.max(1, Math.ceil(travel / spacing));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        stamp({x: last.x + dx*t, y: last.y + dy*t, major: last.major + (point.major-last.major)*t,
          minor: last.minor + (point.minor-last.minor)*t, angle: last.angle + turn*t,
          pressure: (rake || stroke.load!==undefined || stroke.action) ? last.pressure + (point.pressure-last.pressure)*t : undefined}, distance / steps);
      }
    }
    dirty.add(stroke);
    last = point;
  }
  // Replacing the current edit keeps one undo step and reuses the brush's normal
  // tip, pigment, layer, and file representation. Drawing happens at most once per frame.
  function redrawShape(points,name) {
    if (!stroke || history.at(-1)!==stroke) return;
    stroke.marks=[];stroke.drawn=0;last=null;
    dryStroke=makeDryStroke(addDryMark,inputType);
    if (stroke.tool==='pixel') pixelTip=gridForLayer();
    for (const p of points) paintPoint(p,'pointermove',p.pressure,0);
    repaintLayers.add(stroke.layer);
    readout=name;requestFrame();
  }
  function cancelFinger() {
    if (active === null || inputType !== 'touch') return;
    // The first contact of a two-finger gesture may already have drawn. Remove only
    // that in-progress stroke and preserve the user's redo stack.
    if (history.at(-1)===stroke) history.pop();
    if (stroke.tool==='wetWash') { preparedFields.delete(selectedLayer); stopWash(); }
    dirty.delete(stroke);
    finish();
    reset = true;
    requestFrame();
  }
  function begin(event, map) {
    if (brushOpacity===0 || fileOpen || placement || allocating || !renderer || active !== null || !layers[selectedLayer].visible) return;
    if (textOnLayer(selectedLayer)) {
      callbacks.layerError?.('To paint on text, choose Layers › … › Rasterize, or add a paint layer.');
      return;
    }
    if (cover && coverTextRole(layers[selectedLayer].coverRole) && !layerArt(selectedLayer).length) {
      callbacks.layerError?.('Choose Layers › … › Add text for this cover part.');
      return;
    }
    const thumb = brushKind === 'thumbRub';
    const action = thumb ? 'smudge' : brushAction;
    if (brushKind==='knife' && action==='paint' && paint.knifeLoad===0) return;
    if (action === 'erase' && layers[selectedLayer].alphaLocked) return;
    if ((action !== 'paint' || layers[selectedLayer].alphaLocked) && !layerArt(selectedLayer).length) return;
    const {x, y} = map.toPaper(event.clientX, event.clientY);
    if (x < 0 || x >= canvas.width || y < 0 || y >= canvas.height) return;
    const useWash=isWaterBrush(brushKind) && action==='paint' && !layers[selectedLayer].alphaLocked;
    const spotDry=useWash && paint.spotDry===true;
    if (isWaterBrush(brushKind) && action==='paint' && (paint.clearWater || paint.spotDry) && !useWash) return;
    if (spotDry && !washTail(layerArt(selectedLayer))?.wetNow &&
        !paperMoisture(filmOnLayer(selectedLayer),performance.now())) return;
    if (useWash) currentWash(true);
    else if (brushKind!=='chinaMarker' || action!=='paint' || layers[selectedLayer].alphaLocked) stopWash();
    stopFlow();
    callbacks.brushUsed?.(brushKind);
    inputType = event.pointerType;
    active = event.pointerId;
    let tufts = 0;
    if (brushKind === 'flat') tufts = Math.max(1, Math.min(8, Math.round(brushSize / 5)));
    if (brushKind === 'rake') tufts = Math.max(2, Math.min(8, Math.round(brushSize / 7)));
    const tool = thumb ? 'oilPastel' : brushKind === 'knife' ? 'paletteKnife' : brushKind;
    const strokeColor = tool === 'chinaMarker' ? waxBlack : brushColor;
    stroke = {tool, paper: sheet.paper, layer: selectedLayer, color: strokeColor, thickness: isPastel(tool) ? 0 : brushThickness(), tufts, marks: [], drawn: 0};
    if (thumb) stroke.rubMedium = paint.rubMedium ?? defaultRubMedium;
    if (brushOpacity<100) stroke.brushOpacity=brushOpacity;
    if (isWaterBrush(brushKind)) {
      stroke.water=paint.water ?? defaultWater;
      if (action==='paint' && paint.opaqueWatercolor) stroke.opaqueWatercolor=true;
    }
    if (brushKind === 'dipPen') stroke.water = paint.inkWater ?? defaultInkWater;
    if (brushKind === 'airbrush') stroke.mist = true;
    if (brushKind === 'pixel') {
      pixelTip = gridForLayer();
      stroke.thickness = 0;
    }
    if(action==='paint' && tufts) {
      stroke.load=paint.load;
      if (brushKind === 'rake' && stroke.thickness > 0) stroke.piledRake = true;
      stroke.loadedBristles = true;
      if (brushKind === 'flat' && stroke.thickness > 0) {
        stroke.carryPaint = true;
        stroke.softenRidges = true;
        stroke.carryPigment = true;
      }
    }
    if(action==='paint' && !isPastel(brushKind) && !isMediaTip(brushKind) && !['charcoal','pencil','pixel'].includes(brushKind) &&
        (paint.current.finish!=='Opaque' || paint.current.drift)) stroke.pigment={...paint.current};
    if (tool==='paletteKnife') {
      stroke.knifeShape=paint.knifeShape ?? defaultKnife.shape;
      stroke.knifeContact=paint.knifeContact ?? defaultKnife.contact;
      if (action==='paint') stroke.load=paint.knifeLoad ?? defaultKnife.load;
    }
    if (action !== 'paint') stroke.action = action;
    if (layers[selectedLayer].alphaLocked) stroke.alphaLocked = true;
    if (useWash) {
      stroke={tool:'wetWash',tip:brushKind,brushFilm:filmOnLayer(selectedLayer),water:paint.water??defaultWater,opacity:brushOpacity,
        opaqueWatercolor:stroke.opaqueWatercolor,spotDry,clearWater:paint.clearWater===true,color:brushColor,paper:sheet.paper,layer:selectedLayer,
        tiles:new Map(),pending:new Set(),marks:[],drawn:0};
      stroke.group=washField.first??=stroke;
      if (!spotDry) {
        washField.started=washField.lastStep=performance.now();
        preparedFields.set(selectedLayer,washField);
        washField.owner=stroke;
        washField.revision++;
      }
    }
    stroke.panelRange=paintRange(selectedLayer);
    dryStroke = makeDryStroke(addDryMark, inputType);
    if (brushKind === 'pencil') stroke.grade = graphiteGrades.indexOf(pencilGrade) + 1;
    // Holds deposit or move real material with these tools. Preserve those gestures.
    if (action==='paint' && !useWash && !isWaterBrush(brushKind) &&
        !['knife','airbrush','thumbRub'].includes(brushKind)) {
      shapeHold=trackShape(map.scale,redrawShape,event.shiftKey);
    }
    if (!spotDry) history.push(stroke);
    sample(event, map);
    historyState();
    requestFrame();
  }
  function move(event, mapping) {
    if (event.pointerId !== active) return;
    const map = mapping();
    const samples = event.getCoalescedEvents?.() || [];
    for (const point of samples) sample(point, map);
    if (!samples.length || samples[samples.length-1].timeStamp !== event.timeStamp) sample(event, map);
    requestFrame();
  }
  function end(event, mapping) {
    if (event.pointerId !== active) return;
    if (event.type === 'pointerup' && last) {
      const map = mapping(), point = map.toPaper(event.clientX, event.clientY);
      if (shapeHold?.snapped || Math.hypot(point.x - last.x, point.y - last.y) > .1) sample(event, map);
    }
    finish(event.timeStamp);
    requestFrame();
  }
  function reproject(map, time) {
    if (!penSample || !last) return;
    const point = map.toPaper(penSample.clientX, penSample.clientY);
    if (Math.hypot(point.x - last.x, point.y - last.y) <= .1) return;
    sample(penSample, map, time);
    requestFrame();
  }
  listen(window,'keydown',e=>{if(e.key==='Shift')shapeHold?.shift(true);});
  listen(window,'keyup',e=>{if(e.key==='Shift')shapeHold?.shift(e.shiftKey);});
  const view = createNavigation(canvas, {begin, move, end, reproject, cancelFinger, finish,
    constrainShape:()=>shapeHold?.secondFinger(), dismissPanel:callbacks.dismissPanel, pickShortcut:callbacks.pickShortcut}, callbacks.view, events.signal);
  function showSheet(next) {
    // Each stroke retains the surface it touched. Only the exposed ground changes.
    sheet = next;
    callbacks.sheet(sheet);
  }
  function editSheet(next) {
    if (next.paper === sheet.paper && next.fill === sheet.fill) return;
    finish();
    history.push({tool: 'sheet', before: sheet, after: next});
    discardFuture();
    showSheet(next);
    historyState();
    requestFrame();
  }
  function showOrder(next, selected) {
    stopWash();
    for (const id of preparedFields.keys()) if (!next.includes(id)) preparedFields.delete(id);
    for (const [id,field] of preparedFields) {
      if (field.size.width!==docSize.width || field.size.height!==docSize.height) preparedFields.delete(id);
    }
    if (next.length < order.length) renderer?.trimLayers(next.length);
    order = next;
    selectedLayer = selected;
    reset = true;
    dirty.clear();
    repaintLayers.clear();
    callbacks.document(layers, selectedLayer, lightDegrees, brushThickness(), order);
  }
  // Allocate before committing to history. A failed allocation leaves Undo available.
  async function withRoom(count, commit, size) {
    if (!size && count <= order.length) { commit(); return; }
    allocating = true;
    callbacks.layerBusy?.(true);
    try {
      await provision(count, size);
      if (size) {
        docSize = size;
        callbacks.size?.(docSize);
        view.fit();
      }
      commit();
    } finally {
      allocating = false;
      scheduleWash();
      if (!disposed) callbacks.layerBusy?.(false);
    }
  }
  function reportLayerError(error) {
    if (!disposed) callbacks.layerError?.(error.message || 'The layer could not be changed.');
  }
  function changeStack(action, image, pose) {
    if (allocating || placement) return;
    stopFlow();
    const layout = planLayerChange(action,order,selectedLayer,layers.length);
    if (!layout) return;
    view.interrupt();
    const edit = image ? {tool:'image', layer:layout.next, image, marks:[], drawn:0, layout}
      : {tool:'stack', layout};
    if (action === 'delete' && cover && layers[selectedLayer].coverRole) return;
    if (action === 'duplicate') edit.copyFrom = selectedLayer;
    return withRoom(layout.after.length, () => {
      if (layout.next === layers.length) {
        const layer = edit.copyFrom === undefined ? blankLayer() : {...layers[edit.copyFrom]};
        if (layer.name) layer.name += ' copy';
        delete layer.coverRole;
        layers = [...layers, layer];
      }
      discardFuture();
      history.push(edit);
      if (pose) {
        edit.batch={};
        history.push({tool:'transform',layer:layout.next,pose,batch:edit.batch});
      }
      if (action==='duplicate') {
        const source=selectedLayer, last=washTail(layerArt(source));
        if (last?.tool==='wetWash' && last.wetNow) {
          edit.batch={};
          for (const id of [source,layout.next]) {
            const field=openWash(layerArt(source),id,docSize);
            const tail={tool:'wetWash',tip:last.tip,paper:last.paper,panelRange:last.panelRange,layer:id,batch:edit.batch,group:field.first,
              tiles:new Map(),pending:new Set(),marks:[],drawn:0,wetNow:field.wet.size>0};
            field.owner=tail;
            field.started=field.lastStep=performance.now();
            preparedFields.set(id,field);
            history.push(tail);
          }
        }
      }
      showOrder(layout.after, layout.next);
      historyState();
      requestFrame();
    });
  }
  function moveEdit(from, to, direction) {
    if (placement || allocating || active !== null || !from.length) return;
    stopFlow();
    stopWash();
    preparedFields.clear();
    const edit = from.at(-1);
    let layout=edit.layout;
    for (let i=from.length-2; edit.batch && !layout && from[i]?.batch===edit.batch; i--) layout=from[i].layout;
    const target = layout?.[direction];
    return withRoom(target?.length ?? order.length, () => {
      do { to.push(from.pop()); } while (edit.batch && from.at(-1)?.batch===edit.batch);
      if (layout) showOrder(target, direction === 'before' ? layout.previous : layout.next);
      if (edit.visibility) coverVisibility(edit.visibility,direction);
      if (edit.tool === 'paperback') {
        showCover(edit[direction]);reset=!!edit.resize || !!edit.materialEdits || reset;
      }
      else if (edit.tool === 'sheet') showSheet(edit[direction]);
      else if (edit.tool === 'transform' || edit.tool === 'clearLayer' || edit.tool === 'fillLayer' || editsPixels(edit)) repaintLayers.add(edit.layer);
      else if (!layout) reset = true;
      historyState();
      requestFrame();
    }, edit.resize?.[direction]).catch(reportLayerError);
  }
  const undo = () => moveEdit(history, future, 'before');
  const redo = () => moveEdit(future, history, 'after');
  listen(window, 'keydown', event => {
    if (fileOpen || placement) return;
    if ((!event.metaKey && !event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'z') return;
    event.preventDefault();
    if (event.repeat) return;
    if (event.shiftKey) redo(); else undo();
  });
  function retryConnection(retries) {
    if (retries === 0) {
      graphics.finishRecovery(false);
      callbacks.status('error', 'The graphics connection was lost and the canvas could not be restored.', true);
      return;
    }
    reconnectTimer = setTimeout(() => connect(true, retries - 1), (3 - retries) * 500);
  }
  async function connect(restoring = false, retries = 2) {
    const attempt = ++connectionAttempt;
    let recoveryStep = 'Opening WebGPU';
    let recoveryReady = false;
    try {
      const next = await createRenderer(canvas, info => {
        if (disposed || attempt !== connectionAttempt) return;
        const freshLoss = !restoring || recoveryReady;
        if (freshLoss) graphics.lost(info, docSize, order.length, brushKind);
        else graphics.attemptFailed(recoveryStep + ' — ' + describeLoss(info));
        connectionAttempt++;
        finish();
        stopWash();
        stopFlow();
        resetLighting();
        if (placement) {
          placement.release?.();
          placement = null;
          callbacks.selectionClosed?.();
        }
        renderer?.dispose();
        renderer = null;
        callbacks.status('starting', 'Restoring canvas…');
        if (freshLoss) connect(true);
        else retryConnection(retries);
      });
      if (disposed || attempt !== connectionAttempt) { next.dispose(); return; }
      recoveryStep = 'Preparing artwork layers';
      try { await next.prepareLayers(order.length); }
      catch (error) { next.dispose(); throw error; }
      if (disposed || attempt !== connectionAttempt) { next.dispose(); return; }
      renderer = next;
      resetLighting();
      reset = true;
      if (restoring) {
        recoveryStep = 'Redrawing the canvas';
        cancelAnimationFrame(frame);
        redrawRequested = true;
        render();
        await next.whenIdle();
        if (disposed || attempt !== connectionAttempt) return;
        recoveryReady = true;
        graphics.finishRecovery(true);
      } else requestFrame();
      scheduleWash();
      callbacks.status('ready', '');
    } catch (error) {
      if (disposed || attempt !== connectionAttempt) return;
      if (restoring) {
        renderer?.dispose();
        renderer = null;
        graphics.attemptFailed(recoveryStep + ' — ' + (error?.message || String(error)));
        retryConnection(retries);
      }
      else callbacks.status('error', error.message || 'WebGPU could not start.');
    }
  }
  async function provision(count, dimensions, paintedSlots) {
    const current = renderer;
    if (!current) throw new Error('The paint surface is still unavailable.');
    await current.prepareLayers(count, dimensions, paintedSlots);
    if (renderer !== current || disposed) throw new Error('The paint surface changed. Please try again.');
  }
  // A painted-over photo transforms as a single selection so its paint, relief,
  // and wax travel with the photo. A bare image or text keeps its editable pose.
  function transformableImage(layer) {
    const art = layerArt(layer);
    return art.length && art.every(edit => edit.tool === 'image' || edit.tool === 'transform')
      ? imageOnLayer(layer) : null;
  }
  function startTransform() {
    stopFlow();
    const layer = selectedLayer, image = transformableImage(layer);
    if (!image || !layers[layer].visible || !renderer || placement || allocating) return null;
    view.interrupt();
    const initial = layerArt(layer).findLast(edit => edit.tool === 'transform')?.pose
      ?? initialPlacement(image.bitmap, docSize);
    const session = {layer, lettering:Boolean(image.text), bitmap: image.bitmap, pose: initial, mapping: view.mapping,
      preview(pose) {
        if (placement !== session) return;
        if (image.text && layers[layer].coverRole==='backText') {
          pose=backTextPlacement(pose,image.bitmap,docSize.height,true);
          if (!pose) return;
        }
        session.pose = pose;
        repaintLayers.add(layer);
        requestFrame();
      },
      end(apply) {
        if (placement !== session) return;
        placement = null;
        if (!samePlacement(initial, session.pose)) {
          if (apply) {
            discardFuture();
            history.push({tool:'transform', layer, pose:session.pose});
          }
          repaintLayers.add(layer);
          requestFrame();
        }
        historyState();
      }};
    placement = session;
    return session;
  }
  async function startPlacement(source,region) {
    const current = renderer, layer = selectedLayer, slot = order.indexOf(layer);
    const pasting = Boolean(source);
    if (textOnLayer(layer)) {
      reportLayerError(new Error('Choose Transform to move text, or Rasterize to select its pixels.'));
      return null;
    }
    if (!current || allocating || placement || (fileOpen && !region) || !layers[layer].visible || !layers[layer].opacity) return null;
    if (pasting && layers[layer].alphaLocked) {
      reportLayerError(new Error('Turn off Alpha Lock to paste on this layer.'));
      return null;
    }
    view.interrupt();
    stopFlow();
    allocating = true;
    callbacks.layerBusy?.(true);
    callbacks.layerError?.('');
    let base, stamp;
    function checkConnection() {
      if (disposed || renderer !== current) throw new Error('The canvas reconnected. Try again.');
    }
    function release() { base?.dispose(); stamp?.dispose(); }
    try {
      let clip, anchor;
      if (pasting) {
        const local = clipboard?.clip;
        clip = await pasteClip(source, local, async blob => {
          checkConnection();
          const {bitmap} = await openImage(blob, docSize, local);
          try { checkConnection(); return await current.bitmapClip(bitmap,events.signal); }
          finally { bitmap.close(); }
        });
        if (clip === local && clipboard?.documentKey === documentKey) anchor = clipboard.rect;
      }
      if (lightInFlight) await lightInFlight;
      checkConnection();
      clearTimeout(settleTimer);
      settleTimer = null;
      cancelAnimationFrame(frame);
      render();
      const pixels=region?.path ? region : await current.contentBounds(slot,region);
      const rect=region ?? pixels;
      if (region && !pixels) throw new Error('No paint in that box. Drag around part of the active layer.');
      checkConnection();
      if (!rect && !pasting) throw new Error('This layer has no visible pixels to select.');
      const basePose=rect && {x:rect.x+rect.width/2,y:rect.y+rect.height/2,scale:1,scaleY:1,angle:0};
      if (rect) {
        base=region ? await current.captureRectangle(slot,rect) : await current.captureContents(slot,rect);
        if (region?.path && !await base.selectedPixels()) {
          throw new Error('No paint inside that outline. Trace around part of the active layer.');
        }
        checkConnection();
      }
      if (pasting) { stamp=await current.preparePaste(slot,clip); checkConnection(); }
      const size=clip ?? rect;
      const scale=pasting ? Math.max(1/64,Math.min(1,docSize.width/size.width,docSize.height/size.height)) : 1;
      const initial=pasting ? {
        x:anchor ? anchor.x+size.width/2 : Math.floor((docSize.width-size.width*scale)/2)+size.width*scale/2,
        y:anchor ? anchor.y+size.height/2 : Math.floor((docSize.height-size.height*scale)/2)+size.height*scale/2,
        scale,scaleY:scale,angle:0
      } : basePose;
      let shown=pasting ? null : initial, waiting=false;
      function restoreBase() {
        if (region) {base.restore();return;}
        if (!base) { current.clear(slot); return; }
        if (pasting && shown && base.restoreWithin) {
          const sourceRect={x:0,y:0,width:size.width,height:size.height};
          const touched=boundsAfterPlacement([0,0,size.width,size.height],sourceRect,shown,docSize);
          if (base.restoreWithin(touched)) return;
        }
        base.draw(basePose);
      }
      function draw(pose) {
        if (pasting) {
          if (shown) restoreBase();
          stamp.draw(pose);
        } else base.draw(pose);
        shown=pose;
      }
      const session={contents:true,pasting,layer,bitmap:size,pose:initial,mapping:view.mapping,release,
        locked:Boolean(region && layers[layer].alphaLocked),canCut:!layers[layer].alphaLocked,
        preview(pose) {
          if (placement!==session || allocating || session.locked) return;
          session.pose=pose;
          if (!waiting) requestFrame();
        },
        drawPreview() {
          if (waiting || shown===session.pose) return;
          draw(session.pose);
          waiting=true;
          current.whenIdle().then(()=>{
            waiting=false;
            if (placement===session && shown!==session.pose) requestFrame();
          },()=>{});
        },
        end(apply) {
          if (placement!==session || allocating) return;
          placement=null;
          try {
            if (apply && shown!==session.pose) draw(session.pose);
            else if (!apply && (pasting ? shown : shown!==initial)) restoreBase();
            if (!apply && pasting && !base && !layerArt(layer).length) current.releaseLayer(slot);
            if (apply && (pasting || !samePlacement(initial,session.pose))) {
              discardFuture();
              const payload=pasting ? {tool:'paste',clip} : {tool:'contents',rect,partial:region?true:undefined};
              history.push({...payload,layer,pose:session.pose,marks:[],drawn:0});
              if (current.hasWax(slot)) repaintLayers.add(layer);
              historyState();
            }
            requestFrame();
          } finally { release(); }
        },
        async copy(cut) {
          if (placement!==session || allocating || pasting || (cut && !session.canCut)) throw new Error('This selection cannot be copied or cut right now.');
          allocating=true;
          try {
            if (shown!==session.pose) draw(session.pose);
            let area,copied;
            if (region) {
              ({area,clip:copied}=await base.copy(shown,events.signal));
            } else {
              area=samePlacement(shown,initial) ? rect : await current.contentBounds(slot);
              checkConnection();
              if (!area) throw new Error('Move the selection onto the canvas before copying.');
              copied=await current.readClip(slot,area,events.signal);
            }
            checkConnection();
            copied.wet=Boolean(copied.depth && layerArt(layer).some(e=>(e.load!==undefined && e.thickness>0) || e.clip?.wet));
            copied.piled=Boolean(copied.depth && piledLayers.has(layer));
            copied.loadedBristles=Boolean(copied.depth && loadedLayers.has(layer));
            if (cut) {
              if (region) {base.restore();current.clearRect(slot,rect);}
              else current.clear(slot);
              discardFuture();
              history.push({tool:'cut',layer,rect:region,marks:[],drawn:0});
              if (current.hasWax(slot)) repaintLayers.add(layer);
              historyState();
            } else if (shown!==initial) restoreBase();
            clipboard={clip:copied,rect:area,documentKey};
            placement=null;
            release();
            requestFrame();
            return copied;
          } finally { allocating=false; }
        }};
      placement=session;
      if (pasting) requestFrame();
      return session;
    } catch (error) {
      release();
      if (!disposed) reportLayerError(error);
      return null;
    } finally {
      allocating=false;
      if (!disposed) callbacks.layerBusy?.(false);
    }
  }
  function setColor(hex) {
    brushColor = pigmentRGBA(hex);
    brushHex = hex;
    if(paint.current.color!==hex) {
      paint={...paint,current:{...paint.current,name:'',color:hex}};
      callbacks.paint?.(paint);
    }
    callbacks.color?.(hex);
  }
  async function removeBackground(seed, tolerance, signal) {
    const current = renderer, layer = selectedLayer;
    if (textOnLayer(layer)) throw new Error('Rasterize the text layer before removing its background.');
    if (!current || allocating || placement || !layers[layer].visible || layers[layer].alphaLocked) {
      throw new Error('Choose a visible layer with Alpha Lock off.');
    }
    view.interrupt();
    stopFlow();
    allocating = true;
    try {
      // Capture the selected layer alone, with any pending brush dabs applied.
      if (lightInFlight) await lightInFlight;
      signal.throwIfAborted();
      if (current !== renderer || disposed) throw new Error('The canvas reconnected. Try again.');
      clearTimeout(settleTimer);
      settleTimer = null;
      cancelAnimationFrame(frame);
      render();
      const {width,height} = docSize;
      const pixels = await current.readLayer(order.indexOf(layer),signal);
      const mask = await selectBackground(pixels,width,height,seed,tolerance,signal);
      signal.throwIfAborted();
      if (disposed || current !== renderer) throw new Error('The canvas reconnected. Try removing the background again.');
      const edit = {tool:'background',layer,mask,marks:[],drawn:0};
      discardFuture();
      history.push(edit);
      dirty.add(edit);
      historyState();
      requestFrame();
    } finally { allocating = false; }
  }
  async function replacePainting(project, openedFile=false) {
    stopFlow();
    if (allocating || placement) throw new Error('The canvas is busy. Try again.');
    const nextSize = project.size ?? letter;
    if (!validSize(nextSize)) throw new Error('Enter whole pixel dimensions and a resolution of at least 300 DPI.');
    const restoredOrder = project.order ?? project.layers.map((_,id) => id);
    allocating = true;
    try {
      const incomingArt = indexLayerArt(project.history);
      const paintedSlots = restoredOrder.map((id,slot)=>incomingArt.get(id)?.length ? slot : -1).filter(slot=>slot>=0);
      await provision(restoredOrder.length,nextSize,paintedSlots);
      view.interrupt();
      for (const edits of baseline.values()) releaseImages(edits); releaseImages(history); releaseImages(future);
      stopWash();
      documentKey = {};
      graphics.resetCanvas();
      docSize = {width:nextSize.width,height:nextSize.height,dpi:nextSize.dpi};
      preparedFields.clear();
      clearTimeout(filmTimer); filmTimer=null; hasPaperFilm=false;
      baseline=openedFile ? incomingArt : new Map();
      committedCount=openedFile ? project.history.length : 0;
      committedWet=openedFile && containsWetMaterial(project.history);
      history=openedFile ? [] : project.history; future=openedFile ? [] : project.future;
      palette=project.palette??[];mixerUndo=[];
      const excessRedo=olderEdits(future);
      if (excessRedo) releaseImages(future.splice(0,excessRedo));
      for (const e of openedFile ? project.history : []) if (e.paperFilm?.remaining!==undefined) {
        e.paperFilm.until=performance.now()+e.paperFilm.remaining; hasPaperFilm=true;
      }
      if (openedFile && project.workspace) callbacks.restoreWorkspace?.(project.workspace);
      if (openedFile && project.brush) callbacks.restoreBrush?.(project.brush);
      palettePrefs = project.mixer ? {mode:project.mixer.mode,paint:project.mixer.paint,
        knifeAction:['scoop','spread'].includes(project.mixer.knifeAction) ? project.mixer.knifeAction : undefined} : null;
      brushOpacity=project.brushOpacity ?? 100;
      callbacks.brushOpacity?.(brushOpacity);
      paint=project.paint ?? {...freshPaint(),flatThickness:project.thickness};
      setColor(project.mixer?.brush ?? paint.current.color);
      gravity=[0,0]; tiltedAt=null;
      callbacks.paint?.(paint);
      callbacks.restoreTilt?.(paint.tilt,paint.tiltAmount,paint.tiltAngle);
      layers = project.layers; order = restoredOrder; selectedLayer = project.selectedLayer;
      showCover(project.cover??null);
      sheet = project.sheet; lightDegrees = project.lightDegrees; thickness = project.thickness;
      resetLighting();
      rakeThickness = project.rakeThickness ?? defaultRakeThickness;
      renderer.trimLayers(order.length);
      dirty.clear(); repaintLayers.clear(); reset = true;
      callbacks.size?.(docSize);
      callbacks.sheet(sheet);
      callbacks.document(layers,selectedLayer,lightDegrees,brushThickness(),order);
      if (project.view) view.restore(project.view);
      else view.fit();
      historyState();
      requestFrame();
    } finally { allocating = false; }
  }
  function showCover(next) {
    cover=next;
    callbacks.cover?.(next);
  }
  function coverLayer(part) {
    return order.find(id=>layers[id].coverRole===part);
  }
  function placedCoverText(part) {
    const id=coverLayer(part);
    if (id===undefined || !layers[id].visible) return;
    const image=transformableImage(id);
    if (!image?.text) return;
    const pose=layerArt(id).findLast(e=>e.tool==='transform')?.pose ?? initialPlacement(image.bitmap,docSize);
    return {bitmap:image.bitmap,pose,size:image.text.size*(pose.scaleY??pose.scale)};
  }
  function coverVisibility(changes,direction) {
    if (!changes?.length) return;
    layers=layers.slice();
    for (const change of changes) layers[change.id]={...layers[change.id],visible:change[direction]};
    callbacks.document(layers,selectedLayer,lightDegrees,brushThickness(),order);
  }
  function coverSettings() {
    if (!cover) return null;
    const book={...cover};
    for (const part of coverParts) {
      const id=coverLayer(part);
      book[part]=id===undefined ? null : transformableImage(id)?.material?.value??null;
    }
    return book;
  }
  function createCanvas(size, image) {
    const firstMarks = image ? [{tool:'image',layer:0,image,intoBlank:true,marks:[],drawn:0}] : [];
    return replacePainting({size,layers:[blankLayer()],order:[0],selectedLayer:0,history:firstMarks,future:[],
      sheet,lightDegrees,thickness,rakeThickness,brushOpacity,paint,palette,mixer:palettePrefs && {...palettePrefs,brush:brushHex}});
  }
  // The opt-in benchmark drives the same input handlers and waits for submitted GPU work.
  callbacks.benchmark?.({begin, move, end,
    get editCount() { return committedCount + history.length; },
    get washSteps() { return washField?.steps??0; },
    get wetTiles() { return washField?.wet.size??0; },
    async whenPainted() {
      const current = renderer;
      if (!current || disposed) throw new Error('The graphics connection changed. Run the benchmark again.');
      if (frame) {
        cancelAnimationFrame(frame);
        render();
      }
      await current.whenIdle();
      if (renderer !== current || disposed) throw new Error('The graphics connection changed. Run the benchmark again.');
    }
  });
  setColor(paint.current.color);
  callbacks.thickness?.(brushThickness());
  connect();
  async function writeText(spec, point, template=false, fitSubtitle=false) {
    const current=renderer, key=documentKey, layer=selectedLayer;
    const role=layers[layer].coverRole;
    const emptySlot=template && coverTextRole(role) && !layerArt(layer).length;
    if (!current || allocating || placement || (!point && !emptySlot && !textOnLayer(layer))) throw new Error('Select an editable text layer.');
    const subtitle=!point && role==='frontSubtitle';
    const wrap=subtitle || (!point && role==='backText');
    const space=subtitle && emptySlot ? subtitleSpace(placedCoverText('frontTitle'),placedCoverText('frontAuthor')) : null;
    const fitHeight=fitSubtitle && space?.height>0 ? space.height : undefined;
    const image=await drawLettering(spec,docSize.dpi,current.maxDimension,wrap ? backTextWidth : undefined,{breakLongWords:wrap,fitHeight});
    try {
      if (disposed || renderer!==current || documentKey!==key || selectedLayer!==layer || allocating || placement)
        throw new Error('The canvas changed. Try placing the text again.');
      if (point) {
        await changeStack('add',image,{x:Math.round(point.x-image.bitmap.width/2)+image.bitmap.width/2,
          y:Math.round(point.y-image.bitmap.height/2)+image.bitmap.height/2,scale:1,angle:0});
      } else {
        let pose;
        if (!emptySlot) pose=layerArt(layer).findLast(e=>e.tool==='transform')?.pose ?? initialPlacement(imageOnLayer(layer).bitmap,docSize);
        if (subtitle) {
          pose=subtitlePlacement(image.bitmap,docSize.width,space?.top,pose && {pose,bitmap:imageOnLayer(layer).bitmap});
        } else if (emptySlot) pose=coverTextPose(role,image.bitmap,docSize.width);
        if (role==='backText') {
          pose=backTextPlacement(emptySlot ? {...pose,scale:1} : pose,image.bitmap,docSize.height);
          if (!pose) throw new Error('The text is too large for the back-cover safe area. Reduce Size (pt) or shorten the text.');
        }
        const batch={};
        discardFuture();
        const visibility=template && !layers[layer].visible ? [{id:layer,before:false,after:true}] : undefined;
        const picture={tool:'image',layer,image,intoBlank:true,marks:[],drawn:0,batch,visibility};
        history.push(picture,{tool:'transform',layer,pose,batch,visibility});
        coverVisibility(visibility,'after');
        repaintLayers.add(layer);
        historyState();
        requestFrame();
      }
    } catch (error) { image.bitmap.close();throw error; }
  }
  async function rasterizeText() {
    const current=renderer, key=documentKey, layer=selectedLayer, slot=order.indexOf(layer);
    if (!current || !textOnLayer(layer) || allocating || placement || fileOpen) return;
    allocating=true;
    callbacks.layerBusy?.(true);
    try {
      if (redrawRequested) { cancelAnimationFrame(frame);render(); }
      const clip=await current.saveLayer(slot,false);
      if (disposed || renderer!==current || documentKey!==key || selectedLayer!==layer)
        throw new Error('The canvas changed. Try rasterizing again.');
      if (!clip) throw new Error('Move the lettering onto the canvas before rasterizing it.');
      const pose={x:clip.x+clip.width/2,y:clip.y+clip.height/2,scale:1,scaleY:1,angle:0};
      discardFuture();
      history.push({tool:'paste',layer,clip,pose,intoBlank:true,snapshotPixels:true,marks:[],drawn:0});
      repaintLayers.add(layer);
      historyState();
      requestFrame();
    } catch (error) { reportLayerError(error); }
    finally {
      allocating=false;
      if (!disposed) callbacks.layerBusy?.(false);
      scheduleWash();
    }
  }
  return {writeText,textOnLayer,rasterizeText,frontTitleSize:()=>placedCoverText('frontTitle')?.size,
    emptyCoverText:id=>!!cover && coverTextRole(layers[id].coverRole) && !layerArt(id).length,brushDepths:() => ({thickness,rakeThickness}), undo, redo, view, startTransform, startContents:rect=>startPlacement(null,rect), removeBackground,
    async pickColor(clientX,clientY) {
      const current=renderer, doc=documentKey;
      if (!current || disposed || allocating) throw new Error('The canvas is busy.');
      const point=view.mapping().toPaper(clientX,clientY);
      const x=Math.floor(point.x), y=Math.floor(point.y);
      if (!(x>=0 && y>=0 && x<docSize.width && y<docSize.height)) return null;
      cancelAnimationFrame(frame);
      redrawRequested=true;
      render(0,true);
      const reading=current.readCanvasPixel(x,y);
      if (guideDrawn) requestFrame();
      const color=await reading;
      return current===renderer && doc===documentKey && !disposed ? color : null;
    },
    layerThumbnail,
    watchThumbnails(listener) {
      thumbnailListener = listener;
      return () => { if (thumbnailListener === listener) thumbnailListener = null; };
    },
    startPaste:(source='clipboard')=>startPlacement(source),
    hasClipboard:()=>Boolean(clipboard),
    brushFootprint(e) {
      if (!view.allowsBrushCursor(e) || !renderer || allocating || fileOpen || placement) return null;
      const map = view.mapping();
      const point = readPoint(e,map,brushSize);
      const localX = e.clientX - map.left, localY = e.clientY - map.top;
      if (localX < 0 || localX >= map.width || localY < 0 || localY >= map.height ||
          point.x < 0 || point.x >= docSize.width || point.y < 0 || point.y >= docSize.height) return null;
      const drawing = active === e.pointerId && last !== null;
      let tip, shape = 'round';
      if (brushKind === 'pixel') {
        const cell = (pixelTip ?? gridForLayer()).footprint(point);
        tip = {...cell,major:cell.size/2,minor:(cell.height ?? cell.size)/2};
        shape = 'square';
      } else if (brushKind==='knife') {
        tip=drawing ? dryStroke.footprint : knifeFootprint(point,brushSize,e.pointerType,paint);
        shape=paint.knifeShape==='flexible' ? 'leaf' : 'blade';
      } else {
        if (!drawing && e.pointerType === 'pen' && !e.buttons && (['chinaMarker','dipPen','inkPen'].includes(brushKind))) point.pressure = 1;
        if (!drawing && (hoverTool !== brushKind || hoverType !== e.pointerType || hoverGrip !== charcoalGrip)) {
          hoverTool = brushKind;
          hoverType = e.pointerType;
          hoverGrip = charcoalGrip;
          hoverTip = makeDryStroke(null,hoverType);
        }
        tip = drawing ? (dryStroke?.footprint ?? last) : (hoverTip?.contact(point,brushSize) ?? point);
        if (!drawing && brushKind === 'airbrush') {
          tip.major = tip.minor = sprayRadius(sprayDiameter(brushSize),point.pressure);
        }
        if (brushKind === 'flat' || brushKind === 'rake') {
          if (!drawing) tip.minor = bristleMinor(tip.minor,brushKind === 'rake');
          shape = 'flat';
        } else if (['expressOil','wash','charcoal','chalk'].includes(brushKind)) {
          shape = 'flat';
        } else if (brushKind === 'oilPastel') shape = 'soft-flat';
      }
      const center = map.toScreen(tip.x,tip.y);
      return {x:center.x-map.left,y:center.y-map.top,width:2*tip.major*map.scale,height:2*tip.minor*map.scale,
        angle:tip.angle+map.angle,shape,action:brushAction};
    },
    graphics, artworkBytes,
    get size() { return docSize; },
    get surfacePaper() { return sheet.paper; },
    get maxDimension() { return renderer?.maxDimension; },
    newCanvas: createCanvas,
    get cover() { return coverSettings(); },
    toggleCoverGuides() {
      if (cover) this.updateCover({...coverSettings(),guides:!cover.guides}).catch(reportLayerError);
    },
    coverPdfWarning() {
      if(!cover || cover.kind==='epub' || coverSize(cover).printPages>=80) return '';
      const spineLeft=6.125*300,spineRight=docSize.width-spineLeft;
      for(const id of order) {
        if(!layers[id].visible || !layers[id].opacity || !textOnLayer(id)) continue;
        const x=(layerArt(id).findLast(e=>e.tool==='transform')?.pose ?? initialPlacement(imageOnLayer(id).bitmap,docSize)).x;
        if(x>=spineLeft && x<=spineRight) return 'This cover has fewer than 80 print pages. Hide the spine lettering or move it to the front or back before PDF export.';
      }
      return '';
    },
    async newCover(options) {
      const book=await newBook(options,renderer.maxDimension);
      try {
        await replacePainting({...book,lightDegrees,thickness,rakeThickness,brushOpacity,paint,palette,
          mixer:palettePrefs && {...palettePrefs,brush:brushHex}},true);
      } catch(error) {closeImages(book.history);throw error;}
    },
    async updateCover(next) {
      if(!cover || allocating || placement) throw new Error('The cover is busy.');
      if (next.kind!==cover.kind) throw new Error('The cover has changed. Open Cover again.');
      const geometry=coverSize(next), after={width:geometry.width,height:geometry.height,dpi:300};
      const settings=coverMetadata(next);
      const edit={tool:'paperback',before:cover,after:settings};
      const previous=coverSettings(), materialEdits=[],visibility=[];
      try {
        for (const part of coverParts) {
          const newValue=next[part], oldValue=previous[part];
          const resizeColor=part==='background' && newValue && after.width!==docSize.width;
          if (oldValue===newValue && !resizeColor) continue;
          const id=coverLayer(part);
          if (id===undefined) throw new Error('The cover layer for this part is missing.');
          if (newValue) {
            const image=await coverLayerImage(part,newValue,after.width);
            materialEdits.push(...coverLayerEdits(id,image,after.width));
          } else materialEdits.push({tool:'clearLayer',layer:id});
          const show=newValue ? (oldValue ? layers[id].visible : true) : false;
          if (show!==layers[id].visible) visibility.push({id,before:layers[id].visible,after:show});
        }
        if (after.width!==docSize.width) {
          const file=await this.exportFile('ridgepaint',undefined,true);
          const project=await unpackPainting(file,this.maxDimension);
          edit.resize={before:docSize,after};
          edit.preserved=reflowLayers(project,after,order);
        }
        if (materialEdits.length) edit.materialEdits=materialEdits;
        if (visibility.length) edit.visibility=visibility;
        await withRoom(order.length,()=>{
          stopWash();preparedFields.clear();discardFuture();
          history.push(edit);
          coverVisibility(visibility,'after');
          showCover(settings);
          if(edit.resize || materialEdits.length) { reset=true;dirty.clear();repaintLayers.clear(); }
          historyState();requestFrame();
        },edit.resize?.after);
      } catch(error) {
        closeImages(materialEdits);
        if(edit.preserved) closeImages(edit.preserved);
        throw error;
      }
    },
    async newCanvasFromImage(file) {
      const image = await openImage(file,null);
      const {width,height} = image.bitmap;
      try { await createCanvas({width,height,dpi:letter.dpi},image); }
      catch (error) { image.bitmap.close(); throw error; }
    },
    setGravity,flow,wetLayer:()=>preparePaper(false),wetAllVisible:()=>preparePaper(true),
    hasLiveWash:()=>washTail(layerArt(selectedLayer))?.tool==='wetWash',
    hasWetWatercolor(id) {
      if (preparedFields.get(id)?.wet.size || paperMoisture(filmOnLayer(id),performance.now())>0) return true;
      const last=washTail(layerArt(id));
      if (last?.tool==='wetWash') return Boolean(last.wetNow);
      return Boolean(last && (isWetStroke(last) && last.water>0 || last.tool==='waterRun' && last.drops.some(d=>d.remaining>0)));
    },
    dryWatercolor() {
      if (active!==null || allocating || placement || fileOpen || !layers[selectedLayer].visible || !this.hasWetWatercolor(selectedLayer)) return;
      stopFlow();
      discardFuture();
      preparedFields.delete(selectedLayer);
      if (washTail(layerArt(selectedLayer))?.tool==='wetWash') {
        const field=currentWash();
        const previous=field.owner;
        const edit={tool:'wetWash',tip:previous.tip,layer:selectedLayer,paper:previous.paper,panelRange:previous.panelRange,group:field.first,paperFilm:null,
          tiles:new Map(),pending:new Set(),marks:[],drawn:0,wetNow:false};
        for (const key of field.wet.keys()) {
          const tile=frozenTile(field.tiles.get(key));
          edit.tiles.set(key,tile);
          field.tiles.set(key,tile);
        }
        field.wet.clear(); field.owner=edit; field.revision++;
        history.push(edit); historyState(); requestFrame(); scheduleWash();
        return;
      }
      history.push({tool:'dryWater',layer:selectedLayer,paperFilm:null,marks:[],drawn:0});
      historyState(); requestFrame(); scheduleWash();
    },
    turnKnife(degrees,relative=false) {
      if (brushKind!=='knife' || !Number.isFinite(degrees)) return;
      let angle = degrees;
      if (relative) {
        const held = dryStroke?.footprint;
        const start = held ? Math.round(held.angle*180/Math.PI) : paint.knifeAngle ?? defaultKnife.angle;
        angle = (start+degrees+540)%360-180;
      }
      paint={...paint,knifeAngle:Math.max(-180,Math.min(180,Math.round(angle))),knifeFollowTilt:false};
      if (last && dryStroke) dryStroke.sample(last,brushSize);
      callbacks.paint?.(paint);
    },
    setPaint(next) {
      paint=next;setColor(next.current.color);callbacks.paint?.(paint);
    },
    mixerPaper(sheet,angle) { return renderer.paperTile(sheet,angle); },
    mixerSettings() { return palettePrefs ??= {mode:'dab',paint:brushHex}; },
    openMixer(canvas) {
      if (!renderer) throw new Error('The mixer is still starting.');
      return renderer.openMixer(canvas, palette, mixerUndo);
    },
    async fillLayer(layer,color) {
      if (!renderer || allocating || placement || fileOpen)
        throw new Error('The canvas is busy. Try Fill Layer again.');
      if (layer !== selectedLayer || !order.includes(layer))
        throw new Error('Select the layer again before filling it.');
      if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error('Choose a fill color.');
      // A toolbar command ends any pending stroke, as a canvas fill does.
      view.interrupt();
      const locked = Boolean(layers[layer].alphaLocked);
      if (locked && !layerArt(layer).length)
        throw new Error('Turn off Alpha Lock to fill this empty layer.');
      const lettering = textOnLayer(layer);
      if (locked && lettering) {
        if (lettering.color !== color) await writeText({...lettering,color},null);
        return;
      }
      stopFlow();
      if (washField?.layer === layer) stopWash();
      preparedFields.delete(layer);
      discardFuture();
      history.push({tool:'fillLayer', layer, panelRange:paintRange(layer), color:pigmentRGBA(color), intoBlank:!locked,
        alphaLocked:locked, paperFilm:null, marks:[], drawn:0});
      repaintLayers.add(layer);
      historyState();
      // Commit this one-shot toolbar edit before its menu closes, even when
      // the native color picker has paused animation frames.
      cancelAnimationFrame(frame);
      redrawRequested = true;
      render();
      scheduleWash();
    },
    clearLayer() {
      if (!renderer || allocating || placement || fileOpen || active !== null || !layerArt(selectedLayer).length) return;
      stopFlow();
      if (washField?.layer === selectedLayer) stopWash();
      preparedFields.delete(selectedLayer);
      discardFuture();
      const hide=cover && ['back','logo','frontTitle','frontSubtitle','frontAuthor'].includes(layers[selectedLayer].coverRole);
      const visibility=hide && layers[selectedLayer].visible ? [{id:selectedLayer,before:true,after:false}] : undefined;
      history.push({tool:'clearLayer',layer:selectedLayer,visibility});
      coverVisibility(visibility,'after');
      repaintLayers.add(selectedLayer);
      historyState();
      requestFrame();
      scheduleWash();
    },
    changeLayer(action) { return changeStack(action)?.catch(reportLayerError); },
    hasImage(layer) { return Boolean(imageOnLayer(layer)); },
    canTransformImage(layer) { return Boolean(transformableImage(layer)); },
    setFileOpen(value) {
      if (value) { view.interrupt();stopFlow(); }
      fileOpen = value;
      if (!value) scheduleWash();
    },
    lastLayerEdit(id) { return layerArt(id).at(-1); },
    async hasLayerContents(id) {
      if (!renderer || !order.includes(id) || !layerArt(id).length) return false;
      if (redrawRequested) { cancelAnimationFrame(frame); render(); }
      return Boolean(await renderer.contentBounds(order.indexOf(id)));
    },
    hasCanvasContents,
    hasPainting() {
      const layer = layers[selectedLayer];
      return !!cover || paint.custom.length>0 || palette.length > 0 || committedCount > 0 || history.length > 0 || future.length > 0 || order.length > 1 ||
        Boolean(layer.name || layer.alphaLocked || !layer.visible || layer.opacity !== 100 || layer.mode !== 'normal');
    },
    async exportFile(format,signal,layersOnly=false) {
      const epub=cover?.kind==='epub';
      if (epub && format!=='jpg' && format!=='ridgepaint')
        throw new Error('Choose JPEG for your EPUB cover or .ridgepaint to keep editing.');
      if (format==='ridgepaint') {
        const current=renderer, key=documentKey;
        if (!current) throw new Error('The paint surface is still unavailable.');
        if (lightInFlight) await lightInFlight;
        signal?.throwIfAborted();
        clearTimeout(settleTimer);settleTimer=null;
        cancelAnimationFrame(frame);redrawRequested=true;render(0,true);
        if (guideDrawn) requestFrame();
        const ids=order.slice(), now=performance.now();
        const settings={size:docSize,cover:layersOnly?null:cover,layers:ids.map((id,slot)=>id===slot || layers[id].name ? {...layers[id]} : {...layers[id],name:'Layer '+(id+1)}),selectedLayer:ids.indexOf(selectedLayer),
          brushOpacity,brush:callbacks.brushSettings?.(),workspace:callbacks.workspaceSettings?.(),paint,sheet,lightDegrees,thickness,rakeThickness,
          mixer:palettePrefs && {...palettePrefs,brush:brushHex},view:view.snapshot()};
        async function capture(slot) {
          if (renderer!==current || key!==documentKey) throw new Error('The painting changed during export.');
          const id=ids[slot], art=layerArt(id);
          if (!art.length) return {};
          const image=art.find(e=>e.tool==='image');
          if (image && art.every(e=>e===image || e.tool==='transform')) {
            return {photo:{image:image.image,pose:art.findLast(e=>e.tool==='transform')?.pose}};
          }
          const tail=washTail(art), hasWash=tail?.tool==='wetWash';
          const paper=filmOnLayer(id);
          const film=paperMoisture(paper,now) ? {...paper,remaining:Math.min(paper.duration,paper.until-now)} : null;
          let pixels;
          if (hasWash) {
            current.clear(slot);
            try { replayLayer(id,slot,true);pixels=current.saveLayer(slot,true,signal); }
            finally { current.clear(slot);replayLayer(id,slot); }
          } else pixels=current.saveLayer(slot,false,signal);
          const flags={wet:art.some(e=>(e.load!==undefined && e.thickness>0)||e.clip?.wet),
            piled:piledLayers.has(id),loadedBristles:loadedLayers.has(id)};
          const wash=hasWash ? {...tail,tiles:openWash(art,id,docSize).tiles} : undefined;
          pixels=await pixels;
          if (pixels && art.some(e=>e.pigment?.finish==='Metallic' || e.clip?.lighting)) {
            const angle=pigmentLight%360,samples=[];
            for (let lamp=0;lamp<360;lamp+=45) {
              if (lamp===angle) continue;
              signal?.throwIfAborted();
              if (current!==renderer || key!==documentKey) throw new Error('The painting changed during export.');
              let read;
              try {
                current.setLamp(lamp); current.clear(slot);replayLayer(id,slot,hasWash,lamp);
                read=current.saveLampColor(slot,pixels,signal);
              } finally { current.setLamp(pigmentLight);current.clear(slot);replayLayer(id,slot); }
              const lit=await read, delta=new Uint8Array(pixels.width*pixels.height*3);
              let changed=false;
              for (let i=0,j=0;i<lit.length;i+=4) for (let k=0;k<3;k++,j++) {
                delta[j]=lit[i+k]-pixels.color[i+k];changed ||= delta[j]!==0;
              }
              samples.push({angle:lamp,delta:changed ? delta : undefined});
            }
            if (samples.some(s=>s.delta)) pixels.lighting={angle,samples};
          }
          return {pixels,flags,wash,film};
        }
        async function capturePalette() {
          if (palette.length===1 && palette[0].board) return palette[0].board;
          const board=await current.openMixer(null,palette);
          try {return await board.snapshot();} finally {board.close();}
        }
        return packSnapshot(settings,capture,!layersOnly && palette.length ? capturePalette : null,signal);
      }
      if (!renderer) throw new Error('The paint surface is still unavailable.');
      const current = renderer;
      if (lightInFlight) await lightInFlight;
      if (renderer !== current || disposed) throw new Error('The canvas is reconnecting. Try Export again.');
      clearTimeout(settleTimer);
      settleTimer = null;
      const exportSize = docSize;
      const mime = format === 'png' ? 'image/png' : 'image/jpeg';
      // Capture in the same task as present, before WebGPU releases its current texture.
      cancelAnimationFrame(frame);
      redrawRequested = true;
      render(0,true);
      if(format==='pdf') {
        if(!cover || cover.kind==='epub') throw new Error('Choose a paperback cover first.');
        const warning=this.coverPdfWarning();
        if(warning) throw new Error(warning);
        const result=printCover(canvas,cover,signal);
        if(guideDrawn) requestFrame();
        return result;
      }
      const capture = new Promise((resolve,reject) => canvas.toBlob(result => {
        if (result?.type === mime) resolve(result);
        else reject(new Error('The browser could not export this image.'));
      },mime,epub ? 1 : 0.95));
      if (guideDrawn) requestFrame();
      const output=await printResolution(await capture,exportSize);
      if (epub && output.size>=50000000)
        throw new Error('This JPEG is too large for KDP. Save an editable .ridgepaint copy and reduce the image complexity.');
      return output;
    },
    replacePainting,
    async importImageLayer(file) {
      const current = renderer, key = documentKey;
      if (!current || allocating || placement) throw new Error('The layer is busy. Try Import again.');
      const image = await openImage(file,docSize);
      try {
        if (disposed || renderer !== current || documentKey !== key || allocating || placement)
          throw new Error('The canvas changed. Try importing the image again.');
        await changeStack('import',image);
      } catch (error) { image.bitmap.close(); throw error; }
    },
    setPaper(paper) { if (Object.hasOwn(papers, paper)) editSheet({...sheet, paper}); },
    fillCanvas(color) {
      if (!/^#[0-9a-f]{6}$/i.test(color)) return;
      const value=color.toLowerCase();
      if (cover) {
        const book=coverSettings();
        if (book.background?.usePaper || book.background?.color!==value || book.background?.backColor)
          this.updateCover({...book,background:{color:value}}).catch(reportLayerError);
      } else editSheet({...sheet,fill:value});
    },
    setBrushOpacity(value) { if (Number.isInteger(value) && value>=0 && value<=100) brushOpacity=value; },
    setSize(value) { brushSize = value; },
    setBrush(kind) {
      finish();
      brushKind = kind;
      callbacks.thickness?.(brushThickness());
    },
    setAction(action) {
      if (!['paint', 'erase', 'smudge'].includes(action)) return;
      finish();
      brushAction = action;
    },
    setCharcoalGrip(grip) { charcoalGrip = grip; },
    setGrade(grade) { if (graphiteGrades.includes(grade)) pencilGrade = grade; },
    setThickness(value) {
      if (brushKind==='knife') { paint={...paint,knifeThickness:value};callbacks.paint?.(paint); }
      else if (brushKind==='flat') { paint={...paint,flatThickness:value};callbacks.paint?.(paint); }
      else if (brushKind === 'rake') rakeThickness = value;
      else thickness = value;
    },
    setLightAngle(value) {
      if (lightDegrees === value) return;
      lightDegrees = value;
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        settleTimer = null;
        requestLightFrame();
      }, 160);
      requestLightFrame();
    },
    setColor,
    toggleLayerVisibility(id) {
      if (allocating || !order.includes(id)) return;
      const next=layers.slice();
      next[id]={...layers[id],visible:!layers[id].visible};
      this.setLayers(next,selectedLayer);
      callbacks.document(layers,selectedLayer,lightDegrees,brushThickness(),order);
    },
    setLayers(next, selected) {
      if (allocating || !order.includes(selected) || next.length !== layers.length) return;
      if (selected !== selectedLayer || !next[selected].visible ||
          Boolean(next[selected].alphaLocked) !== Boolean(layers[selected].alphaLocked)) finish();
      stopFlow();
      if (selected!==selectedLayer) stopWash();
      layers = next;
      selectedLayer = selected;
      scheduleWash();
      requestFrame();
    },
    dispose() { clearTimeout(contentsTimer); shapeHold?.finish(false); shapeHold=null; clearTimeout(guideTimer); clearTimeout(filmTimer); preparedFields.clear(); stopWash(); placement?.release?.(); placement=null; stopFlow(); disposed = true; resetLighting(); clearTimeout(reconnectTimer); for (const edits of baseline.values()) releaseImages(edits); releaseImages(history); releaseImages(future); clearInterval(sprayTimer); events.abort(); cancelAnimationFrame(frame); renderer?.dispose(); }};
}
