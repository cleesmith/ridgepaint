// Each paint layer retains premultiplied color and coverage. Only the final composite goes to the canvas.
const shader = `
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
};
@group(0) @binding(0) var<uniform> page: vec2f;
@group(0) @binding(1) var<uniform> ink: vec4f;

@vertex fn vertexMain(
  @builtin(vertex_index) index: u32,
  @location(0) center: vec2f, @location(1) radius: vec2f, @location(2) axis: vec2f
) -> Vertex {
  let corners = array<vec2f, 6>(vec2f(-1,-1), vec2f(1,-1), vec2f(-1,1),
    vec2f(-1,1), vec2f(1,-1), vec2f(1,1));
  let local = corners[index] * 1.18;
  let offset = local * radius;
  let pixel = center + axis * offset.x + vec2f(-axis.y, axis.x) * offset.y;
  let clip = pixel / page * vec2f(2,-2) + vec2f(-1,1);
  return Vertex(vec4f(clip, 0, 1), local);
}
@fragment fn fragmentMain(vertex: Vertex) -> @location(0) vec4f {
  let dist = length(vertex.local);
  let edge = clamp(fwidth(dist) * 0.65, 0.01, 0.16);
  let alpha = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, dist);
  return vec4f(ink.rgb, alpha);
}`;

const compositeShader = `
@group(0) @binding(0) var base: texture_2d<f32>;
@group(0) @binding(1) var upper: texture_2d<f32>;
// Each pair is effective opacity followed by the Multiply flag.
@group(0) @binding(2) var<uniform> settings: vec4f;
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
  let paper = vec3f(251,250,245) / 255.0;
  let lower = paintOver(paper, textureLoad(base, xy, 0), settings.x, settings.y);
  return vec4f(paintOver(lower, textureLoad(upper, xy, 0), settings.z, settings.w), 1);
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
        arrayStride: 24, stepMode: 'instance', attributes: [
          {shaderLocation: 0, offset: 0, format: 'float32x2'},
          {shaderLocation: 1, offset: 8, format: 'float32x2'},
          {shaderLocation: 2, offset: 16, format: 'float32x2'}
        ]
      }]},
      fragment: {module, entryPoint: 'fragmentMain', targets: [{format: 'rgba8unorm', blend: {
        color: {srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha'},
        alpha: {srcFactor: 'one', dstFactor: 'one-minus-src-alpha'}
      }}]},
      primitive: {topology: 'triangle-list'}
    });
    const mixModule = device.createShaderModule({code: compositeShader});
    const compositePipeline = await device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: {module: mixModule, entryPoint: 'fullScreen'},
      fragment: {module: mixModule, entryPoint: 'composite', targets: [{format}]},
      primitive: {topology: 'triangle-list'}
    });
    const context = canvas.getContext('webgpu');
    if (!context) throw new Error('This browser could not open a WebGPU canvas.');
    context.configure({device, format, alphaMode: 'opaque'});
    const size = [canvas.width, canvas.height];
    const views = Array.from({length: 2}, () => device.createTexture({
      size, format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING
    }).createView());
    const uniform = bytes => device.createBuffer({size: bytes, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
    const page = uniform(8), ink = uniform(16), settings = uniform(16);
    device.queue.writeBuffer(page, 0, new Float32Array(size));
    const group = device.createBindGroup({layout: pipeline.getBindGroupLayout(0), entries: [
      {binding: 0, resource: {buffer: page}}, {binding: 1, resource: {buffer: ink}}
    ]});
    const compositeGroup = device.createBindGroup({layout: compositePipeline.getBindGroupLayout(0), entries: [
      {binding: 0, resource: views[0]}, {binding: 1, resource: views[1]}, {binding: 2, resource: {buffer: settings}}
    ]});
    const batchSize = 4096;
    const instances = device.createBuffer({size: batchSize * 24,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST});
    device.lost.then(() => { if (!disposed) onLoss(); });
    return {
      clear() {
        const encoder = device.createCommandEncoder();
        for (const view of views) {
          encoder.beginRenderPass({colorAttachments: [{view, loadOp: 'clear', storeOp: 'store',
            clearValue: {r: 0, g: 0, b: 0, a: 0}}]}).end();
        }
        device.queue.submit([encoder.finish()]);
      },
      draw(stroke, start) {
        device.queue.writeBuffer(ink, 0, stroke.color);
        for (let offset = start; offset < stroke.marks.length; offset += batchSize * 6) {
          const data = new Float32Array(stroke.marks.slice(offset, offset + batchSize * 6));
          device.queue.writeBuffer(instances, 0, data);
          const encoder = device.createCommandEncoder();
          const pass = encoder.beginRenderPass({colorAttachments: [{view: views[stroke.layer],
            loadOp: 'load', storeOp: 'store'}]});
          pass.setPipeline(pipeline);
          pass.setBindGroup(0, group);
          pass.setVertexBuffer(0, instances);
          pass.draw(6, data.length / 6);
          pass.end();
          device.queue.submit([encoder.finish()]);
        }
      },
      present(layers) {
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
