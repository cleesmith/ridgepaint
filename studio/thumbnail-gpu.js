import {artTexture, artBuffer, releaseArt} from './artwork-memory.js?v=97';
import {readPixels} from './background-gpu.js?v=97';

const shader = `
@group(0) @binding(0) var paint: texture_2d<f32>;
@group(0) @binding(1) var linearFilter: sampler;
@group(0) @binding(2) var<uniform> outputSize: vec2f;

@fragment fn thumbnail(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let footprint = vec2f(textureDimensions(paint)) / outputSize;
  let taps = vec2u(clamp(ceil(footprint / 2.0), vec2f(1), vec2f(16)));
  let corner = floor(pixel.xy);
  var sum = vec4f(0);
  for (var y = 0u; y < taps.y; y++) {
    for (var x = 0u; x < taps.x; x++) {
      let fraction = (vec2f(f32(x), f32(y)) + vec2f(0.5)) / vec2f(taps);
      sum += textureSampleLevel(paint, linearFilter, (corner + fraction) / outputSize, 0.0);
    }
  }
  return sum / f32(taps.x * taps.y);
}`;

export function createThumbnailReader(device, vertex) {
  const module = device.createShaderModule({code:shader});
  const pipeline = device.createRenderPipeline({layout:'auto', vertex,
    fragment:{module, entryPoint:'thumbnail', targets:[{format:'rgba8unorm'}]}});
  const sampler = device.createSampler({magFilter:'linear', minFilter:'linear'});
  const dimensions = artBuffer(device,{size:8, usage:GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});

  return async function readThumbnail(source) {
    // At most two display pixels per CSS pixel in a 36 × 24 preview.
    const scale = Math.min(1, 72 / source.width, 48 / source.height);
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));
    const target = artTexture(device,{size:[width,height], format:'rgba8unorm',
      usage:GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC});
    try {
      device.queue.writeBuffer(dimensions, 0, new Float32Array([width,height]));
      const group = device.createBindGroup({layout:pipeline.getBindGroupLayout(0), entries:[
        {binding:0, resource:source.createView()}, {binding:1, resource:sampler},
        {binding:2, resource:{buffer:dimensions}}
      ]});
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({colorAttachments:[{view:target.createView(), loadOp:'clear',
        clearValue:{r:0,g:0,b:0,a:0}, storeOp:'store'}]});
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, group);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
      const color = await readPixels(device, target, width, height);
      return {width,height,color};
    } finally {
      releaseArt(target);
    }
  };
}
