import {blendShader, modeIndex} from './blend-modes.js?v=15';
import {createImageRenderer} from './image-renderer.js?v=12';
import {createKnife} from './knife.js?v=14';
import {createPaperGrain} from './paper.js?v=9';
import {papers, sheetColor} from './sheet.js?v=9';

// Each paint layer retains premultiplied color and coverage. Only the final composite goes to the canvas.
const shader = `
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
  @location(1) deposit: f32,
  @location(2) pressure: f32,
  @location(3) paperPoint: vec2f,
};
@group(0) @binding(0) var<uniform> page: vec2f;
struct BrushPaint {
  rgb: vec3f,
  thickness: f32,
  tufts: f32,
  airbrush: f32,
  graphite: f32,
  charcoal: f32,
  placement: vec4f,
};
@group(0) @binding(1) var<uniform> ink: BrushPaint;
@group(0) @binding(2) var paperSurface: texture_2d<f32>;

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
struct PaintDab {
  @location(0) color: vec4f,
  @location(1) height: f32,
};
fn brushDab(vertex: Vertex) -> PaintDab {
  if (ink.charcoal > 0.5) {
    let xy = vec2i(vertex.paperPoint) % vec2i(textureDimensions(paperSurface));
    let grain = textureLoad(paperSurface, xy, 0);
    // Rounded flats and two chipped corners leave a broken edge on the paper.
    let square = vertex.local * vertex.local;
    let footprint = max(sqrt(sqrt(dot(square, square))), abs(vertex.local.x + 0.65 * vertex.local.y) * 0.72);
    let aa = clamp(0.55 * fwidth(footprint), 0.035, 0.32);
    let rim = footprint + 0.17 * (0.5 - grain.a) + 0.12 * (0.5 - grain.b);
    let tip = 1.0 - smoothstep(0.84 - aa, 1.0 + aa, rim);
    let tooth = 0.59 * grain.b + 0.41 * grain.a;
    let threshold = 0.59 - 0.25 * vertex.pressure;
    let pickup = mix(0.014, 1.0, smoothstep(threshold - 0.09, threshold + 0.12, tooth));
    let dose = vertex.deposit * (0.45 + 2.45 * vertex.pressure) * pickup * tip;
    let alpha = 1.0 - exp(-dose);
    return PaintDab(vec4f(0.073, 0.069, 0.066, alpha), 0.0);
  }
  if (ink.graphite > 0.0) {
    let softness = (ink.graphite - 1.0) / 3.0;
    let xy = vec2i(vertex.paperPoint) % vec2i(textureDimensions(paperSurface));
    let grain = textureLoad(paperSurface, xy, 0);
    // High spots take the first pass. Valleys gain coverage more slowly.
    let surface = 0.72 * grain.b + 0.28 * grain.a;
    let reach = 0.57 - 0.14 * softness - 0.10 * vertex.pressure;
    let contact = mix(0.045, 1.0, smoothstep(reach - 0.13, reach + 0.19, surface));
    let radius = length(vertex.local);
    let aa = clamp(fwidth(radius) * 0.55, 0.04, 0.28);
    let shoulder = mix(0.90, 0.63, softness);
    let tip = 1.0 - smoothstep(shoulder - aa, 1.0 + aa, radius);
    let dose = vertex.deposit * (0.22 + 1.55 * vertex.pressure) * mix(0.64, 1.56, softness);
    let coverage = 1.0 - exp(-dose * contact * tip);
    let gray = mix(0.48, 0.11, softness);
    return PaintDab(vec4f(vec3f(gray), coverage), 0.0);
  }
  if (ink.airbrush > 0.5) {
    let radial = max(0.0, 1.0 - dot(vertex.local, vertex.local));
    let dose = vertex.deposit * radial * radial;
    let coverage = 1.0 - exp(-dose);
    return PaintDab(vec4f(ink.rgb, coverage), ink.thickness * dose * 0.24);
  }
  var dist = length(vertex.local);
  var contact = 1.0;
  var relief = 1.0;
  if (ink.tufts > 0.0) {
    // A flat ferrule leaves a squared footprint with rounded corners.
    let square = vertex.local * vertex.local;
    dist = sqrt(sqrt(dot(square, square)));
    let x = vertex.local.x;
    let phase = x * ink.tufts * 0.5 + 0.11 * sin(5.0 * x) + 0.04 * sin(13.0 * x);
    let tuft = 0.5 + 0.5 * cos(6.2831853 * phase);
    let filterWidth = clamp(fwidth(phase), 0.015, 0.22);
    contact = smoothstep(0.20 - filterWidth, 0.20 + filterWidth, tuft);
    relief = contact * (0.32 + 0.68 * tuft);
  }
  let edge = clamp(fwidth(dist) * 0.65, 0.01, 0.16);
  let alpha = (1.0 - smoothstep(1.0 - edge, 1.0 + edge, dist)) * contact;
  let profile = max(0.0, 1.0 - dist * dist);
  return PaintDab(vec4f(ink.rgb, alpha), ink.thickness * vertex.deposit * profile * profile * relief);
}
@fragment fn fragmentMain(vertex: Vertex) -> PaintDab {
  return brushDab(vertex);
}
@fragment fn lockedPigment(vertex: Vertex) -> @location(0) vec4f {
  let color = brushDab(vertex).color;
  return vec4f(color.rgb * color.a, color.a);
}
@group(0) @binding(3) var layerPigment: texture_2d<f32>;
@fragment fn lockedHeight(vertex: Vertex) -> @location(0) f32 {
  let coverage = textureLoad(layerPigment, vec2i(vertex.position.xy), 0).a;
  return brushDab(vertex).height * coverage;
}`;

const compositeShader = `
@group(0) @binding(0) var base: texture_2d<f32>;
@group(0) @binding(1) var upper: texture_2d<f32>;
// Each pair is effective opacity followed by the blend mode index.
@group(0) @binding(2) var<uniform> settings: vec4f;
@group(0) @binding(3) var baseHeight: texture_2d<f32>;
@group(0) @binding(4) var upperHeight: texture_2d<f32>;
@group(0) @binding(5) var<uniform> light: vec2f;
@group(0) @binding(6) var paperGrain: texture_2d<f32>;
@group(0) @binding(7) var<uniform> ground: vec4f;
fn elevation(xy: vec2i) -> f32 {
  let end = vec2i(textureDimensions(baseHeight)) - vec2i(1);
  let p = clamp(xy, vec2i(0), end);
  return textureLoad(baseHeight, p, 0).r * settings.x + textureLoad(upperHeight, p, 0).r * settings.z;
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
fn layerColor(xy: vec2i) -> vec3f {
  let lower = paintOver(ground.rgb, textureLoad(base, xy, 0), settings.x, settings.y);
  return paintOver(lower, textureLoad(upper, xy, 0), settings.z, settings.w);
}
@fragment fn stackLayers(@builtin(position) pos: vec4f) -> Stack {
  let xy = vec2i(pos.xy);
  return Stack(vec4f(layerColor(xy), 1), elevation(xy));
}
@fragment fn composite(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let xy = vec2i(pos.xy);
  let pigment = layerColor(xy);
  let height = elevation(xy);
  let slope = textureLoad(paperGrain, xy % vec2i(textureDimensions(paperGrain)), 0).rg * 2.0 - vec2f(1.0);
  let tooth = ground.a * (0.13 * dot(slope, light) - 0.012) / (1.0 + 2.0 * height);
  let color = pigment * (1.0 + tooth);
  if (height <= 0.0) { return vec4f(color, 1); }
  let dx = elevation(xy + vec2i(1,0)) - elevation(xy - vec2i(1,0));
  let dy = elevation(xy + vec2i(0,1)) - elevation(xy - vec2i(0,1));
  let normal = normalize(vec3f(-0.5 * dx, -0.5 * dy, 1));
  let lamp = normalize(vec3f(light, 0.68));
  // Normalize against flat paint so a level surface keeps its original color.
  let contrast = dot(normal, lamp) - lamp.z;
  let lit = color * (1.0 + 0.72 * min(contrast, 0.0))
          + (vec3f(1) - color) * 0.45 * max(contrast, 0.0);
  return vec4f(clamp(lit, vec3f(0), vec3f(1)), 1);
}`;

export async function createRenderer(canvas, onLoss) {
  if (!isSecureContext) throw new Error('Open RidgePaint through HTTPS or localhost to use WebGPU.');
  const adapter = await navigator.gpu?.requestAdapter();
  if (!adapter) throw new Error('WebGPU is unavailable in this browser on this device.');
  const device = await adapter.requestDevice();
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
    const [pipeline, lockedColorPipeline, lockedHeightPipeline] = await Promise.all([
      brushPipeline('fragmentMain', [{format:'rgba8unorm', blend:{
        color:{srcFactor:'src-alpha', dstFactor:'one-minus-src-alpha'},
        alpha:{srcFactor:'one', dstFactor:'one-minus-src-alpha'}
      }}, heightTarget]),
      // Source-atop in premultiplied color. Destination alpha is preserved exactly.
      brushPipeline('lockedPigment', [{format:'rgba8unorm', blend:{
        color:{srcFactor:'dst-alpha', dstFactor:'one-minus-src-alpha'},
        alpha:{srcFactor:'zero', dstFactor:'one'}
      }}]),
      brushPipeline('lockedHeight', [heightTarget])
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
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC});
    const size = [canvas.width, canvas.height];
    const texture = format => device.createTexture({
      size, format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
    });
    const colors = [], relief = [], views = [], heights = [];
    function addLayer() {
      const color = texture('rgba8unorm'), height = texture('r16float');
      colors.push(color); relief.push(height); views.push(color.createView()); heights.push(height.createView());
    }
    addLayer(); addLayer();
    const [paper, pushPaint, images] = await Promise.all([
      createPaperGrain(device, fullScreen), createKnife(device, size, colors, relief), createImageRenderer(device, size)
    ]);
    const uniform = bytes => device.createBuffer({size: bytes, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
    const page = uniform(8), ink = uniform(48), settings = uniform(16), light = uniform(8);
    const ground = uniform(16);
    let shownSheet = null;
    device.queue.writeBuffer(page, 0, new Float32Array(size));
    const brushEntries = [
      {binding: 0, resource: {buffer: page}}, {binding: 1, resource: {buffer: ink}}, {binding: 2, resource: paper.view}
    ];
    const group = device.createBindGroup({layout:pipeline.getBindGroupLayout(0), entries:brushEntries});
    const lockedColorGroup = device.createBindGroup({layout:lockedColorPipeline.getBindGroupLayout(0), entries:brushEntries});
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

    function blendPass(upper, final) {
      const key = upper * 2 + Number(final);
      if (passes.has(key)) return passes.get(key);
      const lower = upper === 1 ? {color:views[0],height:heights[0]} : scratch[(upper-2) % 2];
      const pipeline = final ? compositePipeline : stackPipeline;
      const params = upper === 1 ? settings : uniform(16);
      const entries = [
        {binding:0,resource:lower.color}, {binding:1,resource:views[upper]}, {binding:2,resource:{buffer:params}},
        {binding:3,resource:lower.height}, {binding:4,resource:heights[upper]}, {binding:7,resource:{buffer:ground}}
      ];
      if (final) entries.push({binding:5,resource:{buffer:light}},{binding:6,resource:paper.view});
      const group = device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries});
      const pass = {pipeline,params,group};
      passes.set(key,pass);
      return pass;
    }
    function trimLayers(count) {
      const keep = Math.max(2,count);
      for (const [key,pass] of passes) {
        if ((key >> 1) >= keep || (key >> 1) >= keep-1 && !(key & 1)) {
          if (pass.params !== settings) pass.params.destroy();
          passes.delete(key);
        }
      }
      while (colors.length > keep) {
        colors.pop().destroy(); relief.pop().destroy(); views.pop(); heights.pop();
      }
      while (scratch.length > Math.min(2,keep-2)) {
        for (const t of scratch.pop().textures) t.destroy();
      }
    }
    async function prepareLayers(count) {
      if (count <= colors.length) return;
      if (!stackPipeline) stackPipeline = await device.createRenderPipelineAsync({
        layout:'auto',vertex:fullScreen,fragment:{module:mixModule,entryPoint:'stackLayers',
          targets:[{format:'rgba8unorm'},{format:'r16float'}]}});
      const previous = colors.length;
      try {
        while (colors.length < count) {
          device.pushErrorScope('out-of-memory');
          try {
            addLayer();
            if (scratch.length < 2) {
              const textures = [texture('rgba8unorm'),texture('r16float')];
              scratch.push({textures,color:textures[0].createView(),height:textures[1].createView()});
            }
          } finally {
            const error = await device.popErrorScope();
            if (error) throw new Error('This device has too little memory for another full-size layer.');
          }
        }
      } catch (error) { trimLayers(previous); throw error; }
    }
    const batchSize = 4096, floatsPerDab = 8;
    const instances = device.createBuffer({size: batchSize * floatsPerDab * Float32Array.BYTES_PER_ELEMENT,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST});
    function drawDabs(encoder, program, bindings, attachments, count) {
      const pass = encoder.beginRenderPass({colorAttachments:attachments});
      pass.setPipeline(program);
      pass.setBindGroup(0, bindings);
      pass.setVertexBuffer(0, instances);
      pass.draw(6, count);
      pass.end();
    }
    device.lost.then(() => { if (!disposed) onLoss(); });
    return {prepareLayers, trimLayers, forgetImage: images.forget,
      setSheet(sheet) {
        if (sheet === shownSheet) return;
        if (sheet.paper !== shownSheet?.paper) paper.generate(papers[sheet.paper].code);
        const hex = sheetColor(sheet);
        const channels = hex.slice(1).match(/../g).map(pair => parseInt(pair, 16) / 255);
        device.queue.writeBuffer(ground, 0, new Float32Array([...channels, Number(sheet.paper !== 'plain')]));
        shownSheet = sheet;
      },
      clear(layer) {
        const encoder = device.createCommandEncoder();
        for (const view of layer === undefined ? [...views, ...heights] : [views[layer], heights[layer]]) {
          encoder.beginRenderPass({colorAttachments: [{view, loadOp: 'clear', storeOp: 'store',
            clearValue: {r: 0, g: 0, b: 0, a: 0}}]}).end();
        }
        device.queue.submit([encoder.finish()]);
      },
      draw(stroke, start, transform = null) {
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
        if (stroke.tool === 'knife') { pushPaint(stroke, start, transform); return; }
        const paint = new Float32Array(12);
        paint.set(stroke.color);
        paint[3] = stroke.thickness / 100;
        paint[4] = stroke.tufts;
        paint[5] = Number(stroke.tool === 'airbrush');
        paint[6] = stroke.grade ?? 0;
        paint[7] = Number(stroke.tool === 'charcoal');
        paint.set(transform ? [transform.a, transform.b, transform.tx, transform.ty] : [1,0,0,0], 8);
        device.queue.writeBuffer(ink, 0, paint);
        for (let offset = start; offset < stroke.marks.length; offset += batchSize * floatsPerDab) {
          const data = new Float32Array(stroke.marks.slice(offset, offset + batchSize * floatsPerDab));
          device.queue.writeBuffer(instances, 0, data);
          const encoder = device.createCommandEncoder();
          const color = {view:views[stroke.layer], loadOp:'load', storeOp:'store'};
          const height = {view:heights[stroke.layer], loadOp:'load', storeOp:'store'};
          const count = data.length / floatsPerDab;
          if (stroke.alphaLocked) {
            drawDabs(encoder, lockedColorPipeline, lockedColorGroup, [color], count);
            // The height pass can now read this layer's alpha without copying a mask.
            if (stroke.thickness && stroke.tool !== 'pencil' && stroke.tool !== 'charcoal') {
              drawDabs(encoder, lockedHeightPipeline, lockedHeightGroup(color.view), [height], count);
            }
          } else {
            drawDabs(encoder, pipeline, group, [color,height], count);
          }
          device.queue.submit([encoder.finish()]);
        }
      },
      present(layers, lightDegrees) {
        const angle = lightDegrees * Math.PI / 180;
        device.queue.writeBuffer(light, 0, new Float32Array([Math.cos(angle), Math.sin(angle)]));
        const encoder = device.createCommandEncoder();
        const top = Math.max(1,layers.length-1);
        for (let i=1; i<=top; i++) {
          const final = i === top, blend = blendPass(i,final);
          const lower = layers[0], upper = layers[i];
          const values = new Float32Array([
            i === 1 ? (lower.visible ? lower.opacity / 100 : 0) : 1,
            i === 1 ? modeIndex.get(lower.mode) : 0,
            upper?.visible ? upper.opacity / 100 : 0,
            upper ? modeIndex.get(upper.mode) : 0
          ]);
          device.queue.writeBuffer(blend.params,0,values);
          const target = final ? [context.getCurrentTexture().createView()] :
            [scratch[(i-1)%2].color,scratch[(i-1)%2].height];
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
