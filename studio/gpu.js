import {createKnife} from './knife.js?v=5.1';
import {createPaperGrain} from './paper.js?v=9';
import {papers, sheetColor} from './sheet.js?v=9';

// Each paint layer retains premultiplied color and coverage. Only the final composite goes to the canvas.
const shader = `
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
  @location(1) deposit: f32,
  @location(2) pressure: f32,
};
@group(0) @binding(0) var<uniform> page: vec2f;
struct BrushPaint {
  rgb: vec3f,
  thickness: f32,
  tufts: f32,
  airbrush: f32,
  graphite: f32,
  charcoal: f32,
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
  let clip = pixel / page * vec2f(2,-2) + vec2f(-1,1);
  return Vertex(vec4f(clip, 0, 1), local, deposit, pressure);
}
struct PaintDab {
  @location(0) color: vec4f,
  @location(1) height: f32,
};
@fragment fn fragmentMain(vertex: Vertex) -> PaintDab {
  if (ink.charcoal > 0.5) {
    let xy = vec2i(vertex.position.xy) % vec2i(textureDimensions(paperSurface));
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
    let xy = vec2i(vertex.position.xy) % vec2i(textureDimensions(paperSurface));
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
}`;

const compositeShader = `
@group(0) @binding(0) var base: texture_2d<f32>;
@group(0) @binding(1) var upper: texture_2d<f32>;
// Each pair is effective opacity followed by the Multiply flag.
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
fn paintOver(back: vec3f, paint: vec4f, opacity: f32, multiply: f32) -> vec3f {
  let contribution = mix(paint.rgb, paint.rgb * back, multiply);
  return back * (1.0 - paint.a * opacity) + contribution * opacity;
}
@fragment fn composite(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let xy = vec2i(pos.xy);
  let lower = paintOver(ground.rgb, textureLoad(base, xy, 0), settings.x, settings.y);
  let pigment = paintOver(lower, textureLoad(upper, xy, 0), settings.z, settings.w);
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
    const pipeline = await device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: {module, entryPoint: 'vertexMain', buffers: [{
        arrayStride: 32, stepMode: 'instance', attributes: [
          {shaderLocation: 0, offset: 0, format: 'float32x2'},
          {shaderLocation: 1, offset: 8, format: 'float32x2'},
          {shaderLocation: 2, offset: 16, format: 'float32x2'},
          {shaderLocation: 3, offset: 24, format: 'float32'},
          {shaderLocation: 4, offset: 28, format: 'float32'}
        ]
      }]},
      fragment: {module, entryPoint: 'fragmentMain', targets: [{format: 'rgba8unorm', blend: {
        color: {srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha'},
        alpha: {srcFactor: 'one', dstFactor: 'one-minus-src-alpha'}
      }}, {format: 'r16float', blend: {
        color: {srcFactor: 'one', dstFactor: 'one'},
        alpha: {srcFactor: 'one', dstFactor: 'one'}
      }}]},
      primitive: {topology: 'triangle-list'}
    });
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
    context.configure({device, format, alphaMode: 'opaque'});
    const size = [canvas.width, canvas.height];
    const layerTextures = format => Array.from({length: 2}, () => device.createTexture({
      size, format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST
    }));
    const colors = layerTextures('rgba8unorm'), relief = layerTextures('r16float');
    const views = colors.map(texture => texture.createView());
    const heights = relief.map(texture => texture.createView());
    const [paper, pushPaint] = await Promise.all([
      createPaperGrain(device, fullScreen), createKnife(device, size, colors, relief)
    ]);
    const uniform = bytes => device.createBuffer({size: bytes, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
    const page = uniform(8), ink = uniform(32), settings = uniform(16), light = uniform(8);
    const ground = uniform(16);
    let shownSheet = null;
    device.queue.writeBuffer(page, 0, new Float32Array(size));
    const group = device.createBindGroup({layout: pipeline.getBindGroupLayout(0), entries: [
      {binding: 0, resource: {buffer: page}}, {binding: 1, resource: {buffer: ink}}, {binding: 2, resource: paper.view}
    ]});
    const compositeGroup = device.createBindGroup({layout: compositePipeline.getBindGroupLayout(0), entries: [
      {binding: 0, resource: views[0]}, {binding: 1, resource: views[1]}, {binding: 2, resource: {buffer: settings}},
      {binding: 3, resource: heights[0]}, {binding: 4, resource: heights[1]}, {binding: 5, resource: {buffer: light}},
      {binding: 6, resource: paper.view}, {binding: 7, resource: {buffer: ground}}
    ]});
    const batchSize = 4096, floatsPerDab = 8;
    const instances = device.createBuffer({size: batchSize * floatsPerDab * Float32Array.BYTES_PER_ELEMENT,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST});
    device.lost.then(() => { if (!disposed) onLoss(); });
    return {
      setSheet(sheet) {
        if (sheet === shownSheet) return;
        if (sheet.paper !== shownSheet?.paper) paper.generate(papers[sheet.paper].code);
        const hex = sheetColor(sheet);
        const channels = hex.slice(1).match(/../g).map(pair => parseInt(pair, 16) / 255);
        device.queue.writeBuffer(ground, 0, new Float32Array([...channels, Number(sheet.paper !== 'plain')]));
        shownSheet = sheet;
      },
      clear() {
        const encoder = device.createCommandEncoder();
        for (const view of [...views, ...heights]) {
          encoder.beginRenderPass({colorAttachments: [{view, loadOp: 'clear', storeOp: 'store',
            clearValue: {r: 0, g: 0, b: 0, a: 0}}]}).end();
        }
        device.queue.submit([encoder.finish()]);
      },
      draw(stroke, start) {
        if (stroke.tool === 'knife') { pushPaint(stroke, start); return; }
        const paint = new Float32Array(8);
        paint.set(stroke.color);
        paint[3] = stroke.thickness / 100;
        paint[4] = stroke.tufts;
        paint[5] = Number(stroke.tool === 'airbrush');
        paint[6] = stroke.grade ?? 0;
        paint[7] = Number(stroke.tool === 'charcoal');
        device.queue.writeBuffer(ink, 0, paint);
        for (let offset = start; offset < stroke.marks.length; offset += batchSize * floatsPerDab) {
          const data = new Float32Array(stroke.marks.slice(offset, offset + batchSize * floatsPerDab));
          device.queue.writeBuffer(instances, 0, data);
          const encoder = device.createCommandEncoder();
          const pass = encoder.beginRenderPass({colorAttachments: [
            {view: views[stroke.layer], loadOp: 'load', storeOp: 'store'},
            {view: heights[stroke.layer], loadOp: 'load', storeOp: 'store'}
          ]});
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, group);
          pass.setVertexBuffer(0, instances);
          pass.draw(6, data.length / floatsPerDab);
          pass.end();
          device.queue.submit([encoder.finish()]);
        }
      },
      present(layers, lightDegrees) {
        const angle = lightDegrees * Math.PI / 180;
        device.queue.writeBuffer(light, 0, new Float32Array([Math.cos(angle), Math.sin(angle)]));
        const values = new Float32Array(4);
        layers.forEach((layer, index) => {
          values[index * 2] = layer.visible ? layer.opacity / 100 : 0;
          values[index * 2 + 1] = Number(layer.mode === 'multiply');
        });
        device.queue.writeBuffer(settings, 0, values);
        const encoder = device.createCommandEncoder();
        const pass = encoder.beginRenderPass({colorAttachments: [{view: context.getCurrentTexture().createView(),
          loadOp: 'clear', storeOp: 'store', clearValue: {r: 1, g: 1, b: 1, a: 1}}]});
        pass.setPipeline(compositePipeline);
        pass.setBindGroup(0, compositeGroup);
        pass.draw(3);
        pass.end();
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
