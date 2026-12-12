import {artTexture, artBuffer, releaseArt, graphicsBytes} from './artwork-memory.js?v=97';
import {createStrokeOpacity} from './stroke-opacity.js?v=97';
import {createMixBoard} from './mixer-gpu.js?v=97';
import {brushTip} from './brush-tip.js?v=84';
import {createThumbnailReader} from './thumbnail-gpu.js?v=97';
import {createMaskRenderer, readPixels} from './background-gpu.js?v=97';
import {createSelectionRenderer} from './selection-gpu.js?v=97';
import {blendShader, modeIndex} from './blend-modes.js?v=56';
import {createImageRenderer} from './image-renderer.js?v=97';
import {createKnife} from './knife.js?v=97';
import {createWaxLayers} from './wax-layer.js?v=97';
import {createWashRenderer} from './wash-gpu.js?v=97';
import {createPaperGrain,paperTileSize} from './paper.js?v=97';
import {createWaterGuide} from './water-guide.js?v=97';
import {papers, sheetColor} from './sheet.js?v=18';

import {mediaTips} from './media-brushes.js?v=119';

const tipCodes = {charcoal: 1, chalk: 2, oilPastel: 3, ...mediaTips};

// Each paint layer retains premultiplied color and coverage. Only the final composite goes to the canvas.
const shader = `
${brushTip}
@group(0) @binding(0) var<uniform> page: vec2f;
@group(0) @binding(1) var<uniform> ink: BrushPaint;
@group(0) @binding(2) var paperSurface: texture_2d_array<f32>;

@vertex fn vertexMain(
  @builtin(vertex_index) index: u32,
  @location(0) center: vec2f, @location(1) radius: vec2f, @location(2) axis: vec2f,
  @location(3) deposit: f32, @location(4) pressure: f32
) -> Vertex {
  let corners = array<vec2f, 6>(vec2f(-1,-1), vec2f(1,-1), vec2f(-1,1),
    vec2f(-1,1), vec2f(1,-1), vec2f(1,1));
  let local = corners[index] * 1.18;
  let offset = local * radius;
  let pixel = center + axis * offset.x + vec2f(-axis.y, axis.x) * offset.y;
  let t = ink.placement;
  let placed = vec2f(t.x * pixel.x - t.y * pixel.y, t.y * pixel.x + t.x * pixel.y) + t.zw;
  let clip = placed / page * vec2f(2,-2) + vec2f(-1,1);
  return Vertex(vec4f(clip, 0, 1), local, deposit, pressure, pixel);
}
@fragment fn eraseDab(vertex: Vertex) -> PaintDab {
  let cover = brushDab(vertex).color.a;
  return PaintDab(vec4f(0, 0, 0, cover), cover);
}
@fragment fn fragmentMain(vertex: Vertex) -> PaintDab {
  return materialDab(vertex,normalize(vec2f(dpdy(vertex.local.y),-dpdx(vertex.local.y))));
}
@fragment fn lockedPigment(vertex: Vertex) -> @location(0) vec4f {
  let color = materialDab(vertex,normalize(vec2f(dpdy(vertex.local.y),-dpdx(vertex.local.y)))).color;
  return vec4f(color.rgb * color.a, color.a);
}
@group(0) @binding(3) var layerPigment: texture_2d<f32>;
@fragment fn waxWithinLayer(vertex: Vertex) -> @location(0) vec4f {
  let dab=brushDab(vertex).color;
  return vec4f(dab.rgb,dab.a*textureLoad(layerPigment,vec2i(vertex.position.xy),0).a);
}
@fragment fn lockedHeight(vertex: Vertex) -> @location(0) f32 {
  let coverage = textureLoad(layerPigment, vec2i(vertex.position.xy), 0).a;
  return brushDab(vertex).height * coverage;
}`;

const compositeShader = `
@group(0) @binding(0) var base: texture_2d<f32>;
@group(0) @binding(1) var upper: texture_2d<f32>;
struct StackSettings {
  layers:vec4f, // Effective opacity and blend mode for each input.
  paperTint:vec2f // A paperback background color can occur in either slot.
};
@group(0) @binding(2) var<uniform> settings: StackSettings;
@group(0) @binding(3) var baseHeight: texture_2d<f32>;
@group(0) @binding(4) var upperHeight: texture_2d<f32>;
@group(0) @binding(5) var<uniform> light: vec4f;
@group(0) @binding(6) var paperGrain: texture_2d_array<f32>;
@group(0) @binding(7) var<uniform> ground: vec4f;
fn elevation(xy: vec2i) -> f32 {
  let end = vec2i(max(textureDimensions(baseHeight), textureDimensions(upperHeight))) - vec2i(1);
  let p = clamp(xy, vec2i(0), end);
  var lower = 0.0;
  if (settings.layers.x != 0.0) { lower = textureLoad(baseHeight, p, 0).r * settings.layers.x; }
  if (settings.layers.z == 0.0) { return lower; }
  return lower + textureLoad(upperHeight, p, 0).r * settings.layers.z;
}
@vertex fn fullScreen(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  let corners = array<vec2f,3>(vec2f(-1,-1), vec2f(3,-1), vec2f(-1,3));
  return vec4f(corners[i], 0, 1);
}
${blendShader}
fn paintOver(back: vec3f, paint: vec4f, opacity: f32, mode: f32) -> vec3f {
  let coverage = paint.a * opacity;
  if (coverage == 0.0) { return back; }
  // Normal and Multiply can operate directly on premultiplied paint.
  if (mode <= 1.0) {
    let contribution = mix(paint.rgb, paint.rgb * back, mode);
    return back * (1.0 - coverage) + contribution * opacity;
  }
  let source = clamp(paint.rgb / paint.a, black, white);
  return mix(back, blendColor(back, source, u32(mode)), coverage);
}
struct Stack { @location(0) pigment: vec4f, @location(1) height: f32 };
fn paperLight(xy: vec2i) -> f32 {
  let stock = i32(ground.a);
  if (stock != 3) {
    let slope = textureLoad(paperGrain, xy % vec2i(textureDimensions(paperGrain)), stock, 0).rg * 2.0 - vec2f(1);
    return 1.0 + 0.13 * dot(slope, light.xy) - 0.012;
  }
  return 1.0;
}
@fragment fn paperSwatch(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  return vec4f(ground.rgb * paperLight(vec2i(pos.xy)),1);
}
fn layerColor(xy: vec2i) -> vec3f {
  let grain = paperLight(xy);
  let backdrop = ground.rgb * grain;
  var lower = backdrop;
  if (settings.layers.x != 0.0) {
    var bottom = textureLoad(base, xy, 0);
    if (settings.paperTint.x != 0.0) { bottom = vec4f(bottom.rgb * grain, bottom.a); }
    lower = paintOver(backdrop, bottom, settings.layers.x, settings.layers.y);
  }
  if (settings.layers.z == 0.0) { return lower; }
  var top = textureLoad(upper, xy, 0);
  if (settings.paperTint.y != 0.0) { top = vec4f(top.rgb * grain, top.a); }
  return paintOver(lower, top, settings.layers.z, settings.layers.w);
}
@fragment fn stackLayers(@builtin(position) pos: vec4f) -> Stack {
  let xy = vec2i(pos.xy);
  return Stack(vec4f(layerColor(xy), 1), elevation(xy));
}
@fragment fn composite(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let xy = vec2i(pos.xy);
  var color = layerColor(xy);
  let height = elevation(xy);
  if (light.z > 0.5) {
    let near = elevation(xy+vec2i(round(2.0*light.xy))) - height - 1.0;
    let far = elevation(xy+vec2i(round(5.0*light.xy))) - height - 3.0;
    var shade = clamp(max(near,far*0.62)*0.08,0.0,0.25);
    if (light.w > 0.5) {
      let distant = elevation(xy+vec2i(round(11.0*light.xy))) - height - 6.0;
      // A small contact shadow stays sharp. A taller shoulder also shades a
      // wider strip of paper, tapering as the distance to the paint increases.
      shade = 0.16*smoothstep(0.0,5.0,near) + 0.11*smoothstep(0.0,7.0,far)
            + 0.07*smoothstep(0.0,9.0,distant);
    }
    if (light.z > 1.5) {
      // A ridge shades the paper farther than it shades its own pink valleys.
      shade *= mix(1.0,0.33,smoothstep(0.0,2.8,height));
    }
    color *= 1.0-shade;
  }
  if (height <= 0.0) { return vec4f(color, 1); }
  let dx = elevation(xy + vec2i(1,0)) - elevation(xy - vec2i(1,0));
  let dy = elevation(xy + vec2i(0,1)) - elevation(xy - vec2i(0,1));
  var slopePaint = 0.5 * vec2f(dx,dy);
  if (light.w > 0.5) {
    let broad = vec2f(elevation(xy+vec2i(4,0))-elevation(xy-vec2i(4,0)),
                      elevation(xy+vec2i(0,4))-elevation(xy-vec2i(0,4))) / 8.0;
    slopePaint = mix(slopePaint,broad,0.62*smoothstep(0.3,4.0,height));
  }
  let normal = normalize(vec3f(-slopePaint,1.0));
  let lamp = normalize(vec3f(light.xy, 0.68));
  // Normalize against flat paint so a level surface keeps its original color.
  let contrast = dot(normal, lamp) - lamp.z;
  if (light.z > 1.5) {
    // Diffuse fill keeps steep faces in the pigment's hue. A wet film has
    // both a wide reflection and a smaller, brighter highlight on its crest.
    let wet = smoothstep(0.1,3.2,height);
    let facing = max(0.0,dot(normal,normalize(lamp+vec3f(0,0,1))));
    let diffuse = 1.0 + 0.28*clamp(contrast,-1.0,0.0);
    let reflection = wet*(0.13*pow(facing,7.0)+0.46*pow(facing,36.0));
    let wetColor = color*diffuse + (vec3f(1)-color)*(0.32*max(contrast,0.0)+reflection);
    return vec4f(clamp(wetColor,vec3f(0),vec3f(1)),1);
  }
  var lit = color * (1.0 + 0.72 * min(contrast, 0.0))
          + (vec3f(1) - color) * 0.45 * max(contrast, 0.0);
  if (light.z > 0.5) {
    let gleam=pow(max(0.0,dot(normal,normalize(lamp+vec3f(0,0,1)))),24.0);
    lit+=vec3f(0.16*gleam*smoothstep(0.5,5.0,height));
    if (light.w > 0.5) {
      let sheen = pow(max(0.0,dot(normal,normalize(lamp+vec3f(0,0,1)))),9.0);
      lit += (vec3f(1)-lit)*0.18*sheen*smoothstep(1.0,7.0,height);
    }
  }
  return vec4f(clamp(lit, vec3f(0), vec3f(1)), 1);
}`;

export async function createRenderer(canvas, onLoss) {
  if (!isSecureContext) throw new Error('Open Painter through HTTPS or localhost to use WebGPU.');
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('WebGPU is unavailable in this browser on this device.');
  const adapterLimit = adapter.limits?.maxTextureDimension2D;
  const device = await adapter.requestDevice(adapterLimit ? {requiredLimits:{maxTextureDimension2D:adapterLimit}} : {});
  const maxDimension = device.limits?.maxTextureDimension2D ?? 8192;
  let disposed = false;
  try {
    const format = navigator.gpu.getPreferredCanvasFormat();
    const module = device.createShaderModule({code: shader});
    const brushVertex = {module, entryPoint: 'vertexMain', buffers: [{
      arrayStride: 32, stepMode: 'instance', attributes: [
        {shaderLocation: 0, offset: 0, format: 'float32x2'},
        {shaderLocation: 1, offset: 8, format: 'float32x2'},
        {shaderLocation: 2, offset: 16, format: 'float32x2'},
        {shaderLocation: 3, offset: 24, format: 'float32'},
        {shaderLocation: 4, offset: 28, format: 'float32'}
      ]
    }]};
    const heightTarget = {format:'r16float', blend:{
      color:{srcFactor:'one', dstFactor:'one'}, alpha:{srcFactor:'one', dstFactor:'one'}
    }};
    function brushPipeline(entryPoint, targets) {
      return device.createRenderPipelineAsync({layout:'auto', vertex:brushVertex,
        fragment:{module, entryPoint, targets}, primitive:{topology:'triangle-list'}});
    }
    const [pipeline, lockedColorPipeline, lockedHeightPipeline, erasePipeline] = await Promise.all([
      brushPipeline('fragmentMain', [{format:'rgba8unorm', blend:{
        color:{srcFactor:'src-alpha', dstFactor:'one-minus-src-alpha'},
        alpha:{srcFactor:'one', dstFactor:'one-minus-src-alpha'}
      }}, heightTarget]),
      // Source-atop in premultiplied color. Destination alpha is preserved exactly.
      brushPipeline('lockedPigment', [{format:'rgba8unorm', blend:{
        color:{srcFactor:'dst-alpha', dstFactor:'one-minus-src-alpha'},
        alpha:{srcFactor:'zero', dstFactor:'one'}
      }}]),
      brushPipeline('lockedHeight', [heightTarget]),
      brushPipeline('eraseDab', [
        {format:'rgba8unorm', blend:{color:{srcFactor:'zero',dstFactor:'one-minus-src-alpha'},
          alpha:{srcFactor:'zero',dstFactor:'one-minus-src-alpha'}}},
        {format:'r16float', blend:{color:{srcFactor:'zero',dstFactor:'one-minus-src'},
          alpha:{srcFactor:'zero',dstFactor:'one'}}}
      ])
    ]);
    const mixModule = device.createShaderModule({code: compositeShader});
    const fullScreen = {module: mixModule, entryPoint: 'fullScreen'};
    const compositePipeline = await device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: fullScreen,
      fragment: {module: mixModule, entryPoint: 'composite', targets: [{format}]},
      primitive: {topology: 'triangle-list'}
    });
    const context = canvas.getContext('webgpu');
    if (!context) throw new Error('This browser could not open a WebGPU canvas.');
    context.configure({device, format, alphaMode: 'opaque',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC | GPUTextureUsage.TEXTURE_BINDING});
    const size = [canvas.width, canvas.height];
    const colors = [], relief = [], views = [], heights = [];
    const wax=createWaxLayers(device,fullScreen,size,colors,relief,views,heights);
    function allocatePair(dimensions, staged) {
      const textures = [];
      staged.push(textures); // Keep both handles reachable if the second allocation fails.
      for (const format of ['rgba8unorm','r16float']) {
        textures.push(artTexture(device,{size:dimensions,format,
          usage:GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC}));
      }
      return {textures,color:textures[0].createView(),height:textures[1].createView()};
    }
    const uniform = bytes => artBuffer(device,{size: bytes, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
    const page = uniform(8), ink = uniform(96), settings = uniform(32), light = uniform(16);
    const ground = uniform(16);
    const [paper, images, opacity] = await Promise.all([createPaperGrain(device, fullScreen),
      createImageRenderer(device, size), createStrokeOpacity(device,fullScreen)]);
    let wash, waxOpacity;
    const watercolor = () => wash ??= createWashRenderer(device,size,colors,paper);
    const dragPaint = await createKnife(device, size, colors, relief, ink, paper.view);
    let lampAngle = 0;
    const fillPrograms = new Map();
    function fillLayer(slot, color, locked, range) {
      // Paint the same full-screen triangle for every fill. Alpha Lock changes
      // only the blending rule, preserving the coverage of the existing marks.
      let program = fillPrograms.get(locked);
      if (!program) {
        const module = device.createShaderModule({code:`
          @group(0) @binding(0) var<uniform> pigment: vec4f;
          @fragment fn fill() -> @location(0) vec4f { return pigment; }`});
        const target = {format:'rgba8unorm'};
        if (locked) target.blend = {
          color:{srcFactor:'dst-alpha',dstFactor:'zero'},
          alpha:{srcFactor:'zero',dstFactor:'one'}
        };
        const pipeline = device.createRenderPipeline({layout:'auto',vertex:fullScreen,
          fragment:{module,entryPoint:'fill',targets:[target]}});
        const bindings = device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
          entries:[{binding:0,resource:{buffer:ink}}]});
        program = {pipeline,bindings};
        fillPrograms.set(locked,program);
      }
      device.queue.writeBuffer(ink,0,color);
      const encoder = device.createCommandEncoder();
      function paintPlane() {
        const pass = encoder.beginRenderPass({colorAttachments:[
          {view:views[slot],loadOp:'load',storeOp:'store'}
        ]});
        if (range) pass.setScissorRect(range[0],0,range[1]-range[0],size[1]);
        pass.setPipeline(program.pipeline);
        pass.setBindGroup(0,program.bindings);
        pass.draw(3);
        pass.end();
      }
      wax.into(slot,false,paintPlane);
      if (locked && wax.has(slot)) wax.into(slot,true,paintPlane);
      device.queue.submit([encoder.finish()]);
      if (locked) wax.combine(slot);
    }
    let shownSheet = null;
    function setSheet(sheet) {
      if (sheet === shownSheet) return;
      if (sheet.paper !== shownSheet?.paper) paper.generate(papers[sheet.paper].code);
      const hex = sheetColor(sheet);
      const channels = hex.slice(1).match(/../g).map(pair => parseInt(pair, 16) / 255);
      device.queue.writeBuffer(ground, 0, new Float32Array([...channels, papers[sheet.paper].code]));
      shownSheet = sheet;
    }
    // The browser tiles this small rendering behind the transparent mixing palette.
    let swatchPipeline, swatchGroup, swatchLight, cachedSwatch;
    function paperTile(sheet, degrees) {
      const key=sheet.paper+sheetColor(sheet)+degrees;
      if (cachedSwatch?.key===key) return cachedSwatch.pending;
      setSheet(sheet);
      if (!swatchPipeline) {
        swatchPipeline=device.createRenderPipeline({layout:'auto',vertex:fullScreen,
          fragment:{module:mixModule,entryPoint:'paperSwatch',targets:[{format}]}});
        swatchLight=uniform(16);
        swatchGroup=device.createBindGroup({layout:swatchPipeline.getBindGroupLayout(0),entries:[
          {binding:5,resource:{buffer:swatchLight}},{binding:6,resource:paper.view},{binding:7,resource:{buffer:ground}}
        ]});
      }
      const angle=degrees*Math.PI/180;
      device.queue.writeBuffer(swatchLight,0,new Float32Array([Math.cos(angle),Math.sin(angle),0,0]));
      const tile=document.createElement('canvas');
      tile.width=tile.height=paperTileSize;
      const ctx=tile.getContext('webgpu');
      ctx.configure({device,format,alphaMode:'opaque',usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC});
      const encoder=device.createCommandEncoder();
      const pass=encoder.beginRenderPass({colorAttachments:[{view:ctx.getCurrentTexture().createView(),
        loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]});
      pass.setPipeline(swatchPipeline);pass.setBindGroup(0,swatchGroup);pass.draw(3);pass.end();
      device.queue.submit([encoder.finish()]);
      const pending=new Promise((resolve,reject)=>tile.toBlob(blob=>{
        if (blob) resolve(blob); else reject(new Error('Could not draw the Mixer paper.'));
      })).finally(()=>ctx.unconfigure());
      cachedSwatch={key,pending};
      pending.catch(()=>{if (cachedSwatch?.pending===pending) cachedSwatch=null;});
      return pending;
    }
    device.queue.writeBuffer(page, 0, new Float32Array(size));
    const brushEntries = [
      {binding: 0, resource: {buffer: page}}, {binding: 1, resource: {buffer: ink}}, {binding: 2, resource: paper.view}
    ];
    const group = device.createBindGroup({layout:pipeline.getBindGroupLayout(0), entries:brushEntries});
    const lockedColorGroup = device.createBindGroup({layout:lockedColorPipeline.getBindGroupLayout(0), entries:brushEntries});
    const eraseGroup = device.createBindGroup({layout:erasePipeline.getBindGroupLayout(0), entries:brushEntries});
    const maskedWax=await brushPipeline('waxWithinLayer',[{format:'rgba8unorm',blend:{
      color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}}}]);
    const waxGroups=new WeakMap();
    function lockedWaxGroup(view) {
      if (!waxGroups.has(view)) waxGroups.set(view,device.createBindGroup({layout:maskedWax.getBindGroupLayout(0),
        entries:[...brushEntries,{binding:3,resource:view}]}));
      return waxGroups.get(view);
    }
    const heightGroups = new WeakMap();
    function lockedHeightGroup(view) {
      if (!heightGroups.has(view)) heightGroups.set(view, device.createBindGroup({
        layout:lockedHeightPipeline.getBindGroupLayout(0), entries:[...brushEntries,{binding:3,resource:view}]
      }));
      return heightGroups.get(view);
    }
    let stackPipeline = null;
    const scratch = [];
    const passes = new Map();

    // Empty slots share read-only one-pixel views. Only paint or a paste preview needs a private pair.
    const empty = allocatePair([1,1],[]);
    const hasBacking = slot => Boolean(colors[slot]);
    function invalidatePasses() {
      for (const pass of passes.values()) if (pass.params !== settings) releaseArt(pass.params);
      passes.clear();
    }
    function newWorkingPair() {
      const staged = [];
      device.pushErrorScope('out-of-memory');
      try {
        return allocatePair(size,staged);
      } catch (error) {
        for (const textures of staged) for (const texture of textures) releaseArt(texture);
        throw error;
      } finally {
        device.popErrorScope().then(error => {
          if (error && !disposed) onLoss({reason:'out-of-memory',message:error.message});
        });
      }
    }
    function ensureLayer(slot) {
      if (hasBacking(slot)) return;
      bindLayer(slot,newWorkingPair());
      invalidatePasses();
    }
    function bindLayer(slot,pair) {
      [colors[slot], relief[slot]] = pair.textures;
      views[slot] = pair.color;
      heights[slot] = pair.height;
    }
    function releaseLayer(slot) {
      if (!hasBacking(slot)) return;
      wax.drop(slot);
      releaseArt(colors[slot]);
      releaseArt(relief[slot]);
      colors[slot] = relief[slot] = null;
      views[slot] = empty.color;
      heights[slot] = empty.height;
      invalidatePasses();
    }
    function blendPass(upper, source, final) {
      const key = upper * 6 + (source + 1) * 2 + Number(final);
      if (passes.has(key)) return passes.get(key);
      const lower = source < 0 ? {color:views[0],height:heights[0]} : scratch[source];
      const pipeline = final ? compositePipeline : stackPipeline;
      const params = source < 0 ? settings : uniform(32);
      const entries = [
        {binding:0,resource:lower.color}, {binding:1,resource:views[upper]}, {binding:2,resource:{buffer:params}},
        {binding:3,resource:lower.height}, {binding:4,resource:heights[upper]}, {binding:7,resource:{buffer:ground}},
        {binding:5,resource:{buffer:light}},{binding:6,resource:paper.view}
      ];
      const group = device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries});
      const pass = {pipeline,params,group};
      passes.set(key,pass);
      return pass;
    }
    function trimLayers(count) {
      const keep = Math.max(2,count);
      if (colors.length <= keep) return;
      invalidatePasses();
      for (let slot=keep; slot<colors.length; slot++) releaseLayer(slot);
      colors.length = relief.length = views.length = heights.length = keep;
      while (scratch.length > Math.min(2,keep-2)) {
        for (const texture of scratch.pop().textures) releaseArt(texture);
      }
    }
    async function prepareLayers(count, requested, paintedSlots=[]) {
      const dimensions = requested ? [requested.width, requested.height] : [...size];
      if (dimensions.some(n => !Number.isSafeInteger(n) || n < 1 || n > maxDimension)) {
        throw new Error('This device supports up to ' + maxDimension + ' pixels on either side.');
      }
      const resized = dimensions[0] !== size[0] || dimensions[1] !== size[1];
      const needed = Math.max(2,count);
      const missing = paintedSlots.filter(slot=>resized || !hasBacking(slot));
      if (!resized && needed <= colors.length && !missing.length) return;
      if (needed > 2 && !stackPipeline) stackPipeline = await device.createRenderPipelineAsync({
        layout:'auto',vertex:fullScreen,fragment:{module:mixModule,entryPoint:'stackLayers',
          targets:[{format:'rgba8unorm'},{format:'r16float'}]}});
      // Check the incoming document's painted layers before replacing the current artwork.
      const staged = [], prepared = new Map();
      if (missing.length) {
        device.pushErrorScope('out-of-memory');
        try {
          try {
            for (const slot of missing) prepared.set(slot,allocatePair(dimensions,staged));
          } finally {
            const error = await device.popErrorScope();
            if (error) throw new Error('Too little graphics memory for the painted layers in this canvas.');
          }
        } catch (error) {
          for (const textures of staged) for (const texture of textures) releaseArt(texture);
          throw error;
        }
      }
      if (resized) {
        wax.drop();
        wash?.clear();
        invalidatePasses();
        for (const texture of [...colors,...relief]) releaseArt(texture);
        for (const item of scratch) for (const texture of item.textures) releaseArt(texture);
        colors.length = relief.length = views.length = heights.length = scratch.length = 0;
        // Knife and image transforms share this array.
        size[0] = canvas.width = dimensions[0]; size[1] = canvas.height = dimensions[1];
        device.queue.writeBuffer(page,0,new Float32Array(size));
      }
      while (colors.length < needed) {
        colors.push(null); relief.push(null);
        views.push(empty.color); heights.push(empty.height);
      }
      if (prepared.size) invalidatePasses();
      for (const [slot,pair] of prepared) bindLayer(slot,pair);
    }
    await prepareLayers(1);
    const batchSize = 4096, floatsPerDab = 8;
    const instances = artBuffer(device,{size: batchSize * floatsPerDab * Float32Array.BYTES_PER_ELEMENT,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST});
    function drawDabs(encoder, program, bindings, attachments, count, range) {
      const pass = encoder.beginRenderPass({colorAttachments:attachments});
      pass.setPipeline(program);
      pass.setBindGroup(0, bindings);
      if (range) pass.setScissorRect(range[0],0,range[1]-range[0],size[1]);
      pass.setVertexBuffer(0, instances);
      pass.draw(6, count);
      pass.end();
    }
    let drawMask = null;
    const selection = createSelectionRenderer(device,size,colors,relief);
    async function checkedPatch(create) {
      device.pushErrorScope('out-of-memory');
      device.pushErrorScope('validation');
      let patch;
      try { patch=create(); }
      finally {
        const [invalid,memory]=await Promise.all([device.popErrorScope(),device.popErrorScope()]);
        if (invalid || memory) {
          patch?.dispose();
          throw new Error(memory?'Too little graphics memory for this selection.':'The graphics device could not prepare this selection.');
        }
      }
      return patch;
    }
    device.lost.then(info => { if (!disposed) onLoss(info); });
    let thumbnailReader,waterGuide;
    return {get memoryBytes() { return graphicsBytes(device); }, prepareLayers, trimLayers, releaseLayer, maxDimension, hasWax:wax.has,
      showWater(stack) {
        waterGuide??=createWaterGuide(device,fullScreen,format,wax);
        waterGuide.draw(context.getCurrentTexture(),stack,views);
      },
      hideWater() { waterGuide?.release(); },
      drawWet(edit,slot,...args) {
        ensureLayer(slot);
        wax.into(slot,false,()=>watercolor().draw(edit,slot,...args));
        wax.combine(slot);
      },
      stepWet(...args) { return watercolor().step(...args); },
      releaseWet() { wash?.clear(); }, setLamp(degrees) { lampAngle=degrees*Math.PI/180; }, forgetImage: images.forget,
      readThumbnail(slot) {
        thumbnailReader ??= createThumbnailReader(device, fullScreen);
        return thumbnailReader(colors[slot] ?? empty.textures[0]);
      },
      whenIdle() { return device.queue.onSubmittedWorkDone(); },
      async saveLampColor(slot,rect,signal) {
        const source=wax.has(slot) ? wax.ensure(slot).under : colors[slot];
        const extent=[rect.width,rect.height];
        const copy=artTexture(device,{size:extent,format:source.format,usage:GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST});
        try {
          const encoder=device.createCommandEncoder();
          encoder.copyTextureToTexture({texture:source,origin:[rect.x,rect.y]},{texture:copy},extent);
          device.queue.submit([encoder.finish()]);
          return await readPixels(device,copy,...extent,signal);
        } finally { releaseArt(copy); }
      },
      async saveLayer(slot,freeze,signal) {
        if (!hasBacking(slot)) return null;
        const [width,height]=size;
        const pair=wax.has(slot) ? wax.ensure(slot) : null;
        let planes=[pair?.under??colors[slot],relief[slot]];
        if (pair) planes.push(pair.wax);
        const copies=[];
        try {
          // When omitting the live wash the caller restores it immediately after this copy.
          if (freeze) {
            const encoder=device.createCommandEncoder();
            for (const src of planes) {
              const t=artTexture(device,{size:[width,height],format:src.format,usage:GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST});
              copies.push(t);encoder.copyTextureToTexture({texture:src},{texture:t},[width,height]);
            }
            device.queue.submit([encoder.finish()]);planes=copies;
          }
          const color=await readPixels(device,planes[0],width,height,signal);
          const depth=await readPixels(device,planes[1],width,height,signal,[0,0],2);
          const waxBytes=planes[2] ? await readPixels(device,planes[2],width,height,signal) : null;
          const c=new Uint32Array(color.buffer), d=new Uint16Array(depth.buffer), w=waxBytes && new Uint32Array(waxBytes.buffer);
          let left=width,right=-1,top=height,bottom=-1,hasDepth=false,hasWax=false;
          for (let y=0;y<height;y++) for (let x=0,i=y*width;x<width;x++,i++) {
            if (!c[i] && !d[i] && !w?.[i]) continue;
            if (d[i]) hasDepth=true;
            if (w?.[i]) hasWax=true;
            left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=y;
          }
          if (right<left) return null;
          const cols=right-left+1,rows=bottom-top+1;
          function crop(data,bpp) {
            if (cols===width && rows===height) return data;
            const result=new Uint8Array(cols*rows*bpp);
            for (let y=0;y<rows;y++) {
              const off=((top+y)*width+left)*bpp;
              result.set(data.subarray(off,off+cols*bpp),y*cols*bpp);
            }
            return result;
          }
          return {x:left,y:top,width:cols,height:rows,color:crop(color,4),
            depth:hasDepth?crop(depth,2):null,wax:hasWax?crop(waxBytes,4):null};
        } finally { for (const t of copies) releaseArt(t); }
      },
      async readLayer(slot,signal) {
        if (!hasBacking(slot)) return new Uint8Array(size[0]*size[1]*4);
        return readPixels(device,colors[slot],size[0],size[1],signal);
      },
      async contentBounds(slot,region) {
        if (!hasBacking(slot)) return null;
        device.pushErrorScope('validation');
        const result = selection.bounds(slot,region);
        const [rect,error] = await Promise.all([result,device.popErrorScope()]);
        if (error) throw new Error('The graphics device could not read this selection.');
        return rect;
      },
      captureRectangle(slot,rect) {
        if (!hasBacking(slot)) throw new Error('No paint in that area of this layer.');
        return checkedPatch(()=>selection.rectangle(slot,rect));
      },
      clearRect(slot,rect) { if (hasBacking(slot)) selection.clearRect(slot,rect); },
      captureContents(slot,rect) { return checkedPatch(()=>selection.capture(slot,rect)); },
      preparePaste(slot,clip) {
        return checkedPatch(()=>{ ensureLayer(slot); return selection.paste(slot,clip); });
      },
      readClip:selection.readClip,
      bitmapClip:selection.bitmapClip,
      openMixer(canvas, log, steps) { return createMixBoard(device, format, fullScreen, dragPaint, canvas, log, steps); },
      setSheet, paperTile,
      clear(layer) {
        wax.drop(layer);
        wash?.clear(layer);
        let encoder;
        for (let slot=layer ?? 0; slot<(layer===undefined ? colors.length : layer+1); slot++) {
          if (!hasBacking(slot)) continue;
          encoder ??= device.createCommandEncoder();
          encoder.beginRenderPass({colorAttachments:[views[slot],heights[slot]].map(view=>({
            view, loadOp:'clear', storeOp:'store', clearValue:[0,0,0,0]
          }))}).end();
        }
        if (encoder) device.queue.submit([encoder.finish()]);
      },
      retainStroke(marks) { opacity.retain(marks); waxOpacity?.retain(marks); dragPaint.retain(marks); },
      draw(stroke,start,transform=null,live=false) {
        const slot=stroke.layer, pencil=stroke.tool==='chinaMarker' && !stroke.action;
        if (stroke.tool==='dryWater') return;
        if (!hasBacking(slot) && (stroke.action==='erase' || stroke.alphaLocked || stroke.tool==='cut')) return;
        ensureLayer(slot);
        if (stroke.tool==='fillLayer') return fillLayer(slot,stroke.color,stroke.alphaLocked,stroke.panelRange);
        if (stroke.waxSnapshot) {
          wax.ensure(slot);
          wax.into(slot,true,()=>this.drawStroke(stroke,start,transform,false,opacity));
          wax.combine(slot);return;
        }
        if (pencil) wax.ensure(slot);
        if (!wax.has(slot)) return this.drawStroke(stroke,start,transform,live,opacity);
        if (stroke.tool==='cut' && !stroke.rect) return this.clear(slot);
        const paintPlane=(isWax,edit)=>{
          if (isWax && edit.brushOpacity<100) waxOpacity??=opacity.fork();
          wax.into(slot,isWax,()=>this.drawStroke(edit,start,transform,live,isWax?waxOpacity:opacity));
        };
        if (pencil) {
          // For a locked layer, use its combined silhouette, including fresh wax.
          paintPlane(true,stroke.alphaLocked ? {...stroke,alphaLocked:false,lockView:views[slot]} : stroke);
        } else {
          paintPlane(false,stroke);
          if (stroke.action || ['contents','cut','background'].includes(stroke.tool)) {
            paintPlane(true,stroke);
          } else if (stroke.tool==='paste' || stroke.tool==='image') {
            // Bitmap pixels contain color, with no material information.
            this.coverWaxWithImage(stroke,transform);
          } else if (stroke.tool!=='knife' && stroke.tool!=='flow' && stroke.tool!=='dryWater' &&
                     stroke.tool!=='waterRun' && !['wash','waterBristle','dipPen','inkPen','expressOil','roundOil','flat','rake','paletteKnife'].includes(stroke.tool)) {
            // A dry color painted over wax also colors the exposed wax surface.
            paintPlane(true,{...stroke,alphaLocked:true});
          }
        }
        wax.combine(slot);
      },
      coverWaxWithImage(stroke,transform) {
        let bitmap,pose;
        if (stroke.tool==='paste') {
          bitmap=stroke.clip; pose=stroke.pose;
        } else {
          bitmap=stroke.image.bitmap;
          const center={x:Math.floor((size[0]-bitmap.width)/2)+bitmap.width/2,
            y:Math.floor((size[1]-bitmap.height)/2)+bitmap.height/2,scale:1,scaleY:1,angle:0};
          pose=transform ? {...center,...transform,scaleY:transform.scale} : center;
        }
        wax.into(stroke.layer,true,()=>selection.coverWithImage(stroke.layer,bitmap,pose));
      },
      drawStroke(stroke,start,transform,live,opacityStage) {
        if (stroke.brushOpacity < 100) {
          const slot=stroke.layer;
          opacityStage.draw(stroke,start,transform,live,[colors[slot],relief[slot]],[views[slot],heights[slot]],
            ()=>this.drawFull(stroke,start,transform,live));
        } else this.drawFull(stroke,start,transform,live);
      },
      drawFull(stroke,start,transform,live) {
        if (stroke.tool === 'dryWater') return;
        if (stroke.tool === 'waterRun') {
          // The eighth float stores a palette index for runoff. Submit adjacent
          // marks of the same pigment together, preserving their paint order.
          for (let i=start; i<stroke.marks.length;) {
            const color = stroke.marks[i+7];
            let end=i+8;
            while (end<stroke.marks.length && stroke.marks[end+7]===color) end+=8;
            this.drawFull({tool:'waterTrail',layer:stroke.layer,panelRange:stroke.panelRange,color:stroke.colors[color],
              tufts:0,thickness:0,marks:stroke.marks.slice(i,end)},0,transform);
            i=end;
          }
          return;
        }
        if (stroke.tool === 'cut') {
          if (stroke.rect) selection.clearRect(stroke.layer,stroke.rect);
          else this.clear(stroke.layer);
          return;
        }
        if (stroke.tool === 'paste') {
          const patch=selection.paste(stroke.layer,stroke.clip,stroke.snapshotPixels);
          try { patch.draw(stroke.pose); } finally { patch.dispose(); }
          return;
        }
        if (stroke.tool === 'contents') {
          const copy=selection.capture(stroke.layer,stroke.rect);
          try {
            if (stroke.partial) {
              selection.clearRect(stroke.layer,stroke.rect);
              copy.drawOver(stroke.pose);
            } else copy.draw(stroke.pose);
          } finally {copy.dispose();}
          return;
        }
        if (stroke.tool === 'background') {
          drawMask ??= createMaskRenderer(device);
          drawMask(stroke.mask,size,transform,views[stroke.layer],heights[stroke.layer]);
          return;
        }
        if (stroke.tool === 'flow') { dragPaint.flow(stroke,start,transform); return; }
        if (stroke.tool === 'image') {
          const bitmap = stroke.image.bitmap;
          if (transform) {
            images.draw(bitmap, transform, views[stroke.layer]);
            return;
          }
          const origin = [Math.floor((size[0]-bitmap.width)/2),Math.floor((size[1]-bitmap.height)/2)];
          device.queue.copyExternalImageToTexture({source:bitmap},
            {texture:colors[stroke.layer],origin,premultipliedAlpha:true},[bitmap.width,bitmap.height]);
          return;
        }
        if (stroke.tool === 'knife') { dragPaint(stroke, start, transform); return; }
        if (stroke.action === 'erase' && stroke.alphaLocked) return;
        const paint = new Float32Array(24);
        paint.set(stroke.color);
        paint[3] = stroke.thickness / 100;
        paint[4] = stroke.tool === 'rake' ? 0 : stroke.tufts;
        paint[5] = stroke.mist ? 2 : Number(stroke.tool === 'airbrush');
        paint[6] = stroke.water===undefined ? stroke.grade ?? 0 : stroke.water/100;
        paint[7] = stroke.tool==='waterTrail' ? 8 : tipCodes[stroke.tool] ?? 0;
        if (stroke.tool==='wash' && stroke.water!==undefined) paint[7] = 9;
        paint.set(transform ? [transform.a, transform.b, transform.tx, transform.ty] : [1,0,0,0], 8);
        paint[12] = stroke.tool === 'rake' ? stroke.tufts : 0;
        paint[13] = Number(stroke.piledRake === true);
        paint[14] = Number(stroke.bristleBody === true);
        paint[15] = Number(stroke.tool === 'pixel');
        const finish=stroke.pigment?.finish;
        paint[16]=finish==='Transparent' ? 0.09 : finish==='Translucent' ? 0.31 : 1;
        // A transparent spray still builds to the selected pigment over repeated passes.
        if (stroke.mist) paint[16] = finish==='Transparent' ? 0.78 : finish==='Translucent' ? 0.90 : 1;
        paint[17]=Number(finish==='Metallic');
        paint[18]=(stroke.pigment?.drift ?? 0)*Math.PI/180;
        paint[19]=lampAngle;
        const stock = papers[stroke.paper ?? shownSheet?.paper ?? 'cold'].code;
        paper.generate(stock);
        new Uint32Array(paint.buffer)[20] = stock;
        if (stroke.paper && !stroke.legacyContact && !stroke.action && stroke.tool !== 'pixel' && stock !== 3) {
          paint[21] = (stock === 1 ? 0.15 : 1.0) * (stroke.tool === 'chinaMarker' ? 0.55 : 1.0);
        }
        paint[22] = Number(stroke.knifeShape==='flexible');
        paint[23] = Number(stroke.knifeContact==='edge');
        device.queue.writeBuffer(ink, 0, paint);
        if (stroke.load !== undefined || stroke.tool==='paletteKnife') { dragPaint(stroke,start,transform,undefined,live); return; }
        if (stroke.action === 'smudge') { dragPaint(stroke, start, transform); return; }
        for (let offset = start; offset < stroke.marks.length; offset += batchSize * floatsPerDab) {
          const data = new Float32Array(stroke.marks.slice(offset, offset + batchSize * floatsPerDab));
          device.queue.writeBuffer(instances, 0, data);
          const encoder = device.createCommandEncoder();
          const color = {view:views[stroke.layer], loadOp:'load', storeOp:'store'};
          const height = {view:heights[stroke.layer], loadOp:'load', storeOp:'store'};
          const count = data.length / floatsPerDab;
          if (stroke.lockView) {
            drawDabs(encoder,maskedWax,lockedWaxGroup(stroke.lockView),[color],count,stroke.panelRange);
          } else if (stroke.action === 'erase') {
            drawDabs(encoder, erasePipeline, eraseGroup, [color,height], count,stroke.panelRange);
          } else if (stroke.alphaLocked) {
            drawDabs(encoder, lockedColorPipeline, lockedColorGroup, [color], count,stroke.panelRange);
            // The height pass can now read this layer's alpha without copying a mask.
            if (stroke.thickness && stroke.tool !== 'pencil' && stroke.tool !== 'charcoal') {
              drawDabs(encoder, lockedHeightPipeline, lockedHeightGroup(color.view), [height], count,stroke.panelRange);
            }
          } else {
            drawDabs(encoder, pipeline, group, [color,height], count,stroke.panelRange);
          }
          device.queue.submit([encoder.finish()]);
        }
      },
      // Called in the same task as present, while the displayed texture is still current.
      async readCanvasPixel(x,y) {
        const buffer=artBuffer(device,{size:4,usage:GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ});
        try {
          const encoder=device.createCommandEncoder();
          encoder.copyTextureToBuffer({texture:context.getCurrentTexture(),origin:[x,y]}, {buffer}, [1,1]);
          device.queue.submit([encoder.finish()]);
          await buffer.mapAsync(GPUMapMode.READ);
          const [first,green,third]=new Uint8Array(buffer.getMappedRange());
          const rgb=format==='bgra8unorm' ? [third,green,first] : [first,green,third];
          return '#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
        } finally { releaseArt(buffer); }
      },
      present(layers, lightDegrees, wetSurface=false, piledRake=false, loadedLight=false) {
        const angle = lightDegrees * Math.PI / 180;
        device.queue.writeBuffer(light, 0, new Float32Array([Math.cos(angle), Math.sin(angle),loadedLight ? 2 : Number(wetSurface),Number(piledRake)]));
        const encoder = device.createCommandEncoder();
        // Keep the original first blend and final lighting pass. Intermediate transparent
        // overlays copy an already rounded color/height pair and can be skipped exactly.
        const visible = i => hasBacking(i) && layers[i]?.visible && layers[i].opacity > 0;
        const top = layers.some((_,i)=>visible(i)) ? Math.max(1,layers.length-1) : 1;
        let source = -1;
        for (let i=1; i<=top; i++) {
          const final = i === top;
          if (i > 1 && !final && !visible(i)) continue;
          const blend = blendPass(i,source,final);
          const lower = layers[0], upper = layers[i];
          const values = new Float32Array([
            i === 1 ? (visible(0) ? lower.opacity / 100 : 0) : 1,
            i === 1 ? modeIndex.get(lower.mode) : 0,
            visible(i) ? upper.opacity / 100 : 0,
            upper ? modeIndex.get(upper.mode) : 0,
            Number(i === 1 && lower.coverRole === 'background'),
            Number(upper?.coverRole === 'background')
          ]);
          device.queue.writeBuffer(blend.params,0,values);
          let target;
          if (final) {
            target = [context.getCurrentTexture().createView()];
          } else {
            source = source===0 ? 1 : 0;
            const pair = scratch[source] ??= newWorkingPair();
            target = [pair.color,pair.height];
          }
          const pass = encoder.beginRenderPass({colorAttachments: target.map(view => ({
            view,loadOp:'clear',storeOp:'store',clearValue:{r:0,g:0,b:0,a:0}
          }))});
          pass.setPipeline(blend.pipeline);
          pass.setBindGroup(0,blend.group);
          pass.draw(3);
          pass.end();
        }
        device.queue.submit([encoder.finish()]);
      },
      dispose() { disposed = true; device.destroy(); }
    };
  } catch (error) {
    disposed = true;
    device.destroy();
    throw error;
  }
}
