// Keep the painting in a GPU texture between frames. The HTML canvas is the display.
const shader = `
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
};
@group(0) @binding(0) var<uniform> page: vec2f;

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
  return vec4f(0.13, 0.19, 0.16, alpha);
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
      fragment: {module, entryPoint: 'fragmentMain', targets: [{format, blend: {
        color: {srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha'},
        alpha: {srcFactor: 'one', dstFactor: 'one-minus-src-alpha'}
      }}]},
      primitive: {topology: 'triangle-list'}
    });
    const context = canvas.getContext('webgpu');
    if (!context) throw new Error('This browser could not open a WebGPU canvas.');
    context.configure({device, format, alphaMode: 'opaque',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_DST});
    const size = [canvas.width, canvas.height];
    const paint = device.createTexture({size, format,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC});
    const view = paint.createView();
    const page = device.createBuffer({size: 8, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
    device.queue.writeBuffer(page, 0, new Float32Array(size));
    const group = device.createBindGroup({layout: pipeline.getBindGroupLayout(0),
      entries: [{binding: 0, resource: {buffer: page}}]});
    const batchSize = 4096;
    const instances = device.createBuffer({size: batchSize * 24,
      usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST});
    const paper = {r: 251/255, g: 250/255, b: 245/255, a: 1};
    device.lost.then(() => { if (!disposed) onLoss(); });
    return {
      draw(marks, clear) {
        for (let start = 0; start < marks.length || (clear && start === 0); start += batchSize * 6) {
          const data = new Float32Array(marks.slice(start, start + batchSize * 6));
          if (data.length) device.queue.writeBuffer(instances, 0, data);
          const encoder = device.createCommandEncoder();
          const pass = encoder.beginRenderPass({colorAttachments: [{view,
            loadOp: clear && start === 0 ? 'clear' : 'load', storeOp: 'store', clearValue: paper}]});
          if (data.length) {
            pass.setPipeline(pipeline);
            pass.setBindGroup(0, group);
            pass.setVertexBuffer(0, instances);
            pass.draw(6, data.length / 6);
          }
          pass.end();
          device.queue.submit([encoder.finish()]);
        }
        const encoder = device.createCommandEncoder();
        encoder.copyTextureToTexture({texture: paint}, {texture: context.getCurrentTexture()}, size);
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
