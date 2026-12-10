import {artTexture, artBuffer, releaseArt} from './artwork-memory.js?v=97';
// Transform the original fitted bitmap directly. Repeated edits never resample a prior preview.
const shader = `
struct Placement { center: vec2f, xAxis: vec2f, paper: vec2f, aspect: f32, xDirection: f32 };
@group(0) @binding(0) var photo: texture_2d<f32>;
@group(0) @binding(1) var photoSampler: sampler;
@group(0) @binding(2) var<uniform> placement: Placement;
struct Vertex { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn placeImage(@builtin(vertex_index) i: u32) -> Vertex {
  let corners = array<vec2f,6>(vec2f(-1,-1), vec2f(1,-1), vec2f(-1,1),
    vec2f(-1,1), vec2f(1,-1), vec2f(1,1));
  let local = corners[i];
  let axis = placement.xAxis;
  let pixel = placement.center + axis * local.x + vec2f(-axis.y, axis.x) * placement.aspect * local.y;
  return Vertex(vec4f(pixel / placement.paper * vec2f(2,-2) + vec2f(-1,1), 0, 1), vec2f(local.x * placement.xDirection, local.y) * 0.5 + vec2f(0.5));
}
@fragment fn imageColor(v: Vertex) -> @location(0) vec4f {
  return textureSample(photo, photoSampler, v.uv);
}`;

export async function createImageRenderer(device, size) {
  const module = device.createShaderModule({code: shader});
  const pipeline = await device.createRenderPipelineAsync({layout:'auto',
    vertex:{module, entryPoint:'placeImage'},
    fragment:{module, entryPoint:'imageColor', targets:[{format:'rgba8unorm'}]}});
  const uniform = artBuffer(device,{size:32, usage:GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
  const sampler = device.createSampler({minFilter:'linear',magFilter:'linear'});
  let source = null, texture = null, group = null;
  function forget(bitmap) {
    if (source !== bitmap) return;
    releaseArt(texture); texture = group = source = null;
  }
  function draw(bitmap, pose, destination) {
    if (source !== bitmap) {
      forget(source);
      texture = artTexture(device,{size:[bitmap.width,bitmap.height],format:'rgba8unorm',
        usage:GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT});
      device.queue.copyExternalImageToTexture({source:bitmap},{texture,premultipliedAlpha:true},[bitmap.width,bitmap.height]);
      group = device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:texture.createView()},{binding:1,resource:sampler},{binding:2,resource:{buffer:uniform}}]});
      source = bitmap;
    }
    const half = bitmap.width * pose.scale / 2;
    device.queue.writeBuffer(uniform,0,new Float32Array([pose.x,pose.y,half*Math.cos(pose.angle),
      half*Math.sin(pose.angle),...size,bitmap.height/bitmap.width,pose.flipX ? -1 : 1]));
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({colorAttachments:[{view:destination,loadOp:'load',storeOp:'store'}]});
    pass.setPipeline(pipeline); pass.setBindGroup(0,group); pass.draw(6); pass.end();
    device.queue.submit([encoder.finish()]);
  }
  return {draw,forget};
}
