import {artTexture, artBuffer, releaseArt} from './artwork-memory.js?v=97';
const maskShader = `
struct Params { linear: vec2f, shift: vec2f, size: vec2f, targetSize: vec2f, invert: f32 };
@group(0) @binding(0) var bits: texture_2d<u32>;
@group(0) @binding(1) var<uniform> p: Params;
struct Vertex { @builtin(position) position: vec4f, @location(0) source: vec2f };
@vertex fn position(@builtin(vertex_index) i:u32) -> Vertex {
  let corners = array<vec2f,6>(vec2f(0,0),vec2f(1,0),vec2f(0,1),vec2f(0,1),vec2f(1,0),vec2f(1,1));
  let src = corners[i]*p.size;
  let dest = p.linear*src.x + vec2f(-p.linear.y,p.linear.x)*src.y + p.shift;
  return Vertex(vec4f(dest/p.targetSize*vec2f(2,-2)+vec2f(-1,1),0,1),src);
}
struct Cleared { @location(0) color:vec4f, @location(1) height:f32 };
@fragment fn clearSelected(v:Vertex) -> Cleared {
  let xy = vec2u(clamp(floor(v.source),vec2f(0),p.size-vec2f(1)));
  let packed = textureLoad(bits,vec2i(vec2u(xy.x/8u,xy.y)),0).r;
  let selected = (packed & (1u << (xy.x % 8u))) != 0u;
  if (selected == (p.invert != 0.0)) { discard; }
  return Cleared(vec4f(0),0.0);
}`;

export function createMaskRenderer(device) {
  const module=device.createShaderModule({code:maskShader});
  const pipeline=device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'position'},
    fragment:{module,entryPoint:'clearSelected',targets:[{format:'rgba8unorm'},{format:'r16float'}]}});
  const params=artBuffer(device,{size:48,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  let texture, group, lastMask;
  return (mask, size, transform, color, height, targetSize=size, invert=false) => {
    const [width,rows]=size, bytes=Math.ceil(width/8);
    if (texture?.width!==bytes || texture?.height!==rows) {
      releaseArt(texture);
      texture=artTexture(device,{size:[bytes,rows],format:'r8uint',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
      group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:texture.createView()},{binding:1,resource:{buffer:params}}]});
      lastMask=null;
    }
    if (lastMask!==mask) {
      device.queue.writeTexture({texture},mask,{bytesPerRow:bytes},[bytes,rows]);
      lastMask=mask;
    }
    const pose=transform ?? {a:1,b:0,tx:0,ty:0};
    device.queue.writeBuffer(params,0,new Float32Array([pose.a,pose.b,pose.tx,pose.ty,width,rows,...targetSize,Number(invert),0,0,0]));
    const encoder=device.createCommandEncoder();
    const pass=encoder.beginRenderPass({colorAttachments:[color,height].map(view=>({view,loadOp:'load',storeOp:'store'}))});
    pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.draw(6);pass.end();
    device.queue.submit([encoder.finish()]);
  };
}

// Copy narrow bands so a large canvas needs only a small GPU staging buffer.
export async function readPixels(device, texture, width, height, signal, origin = [0,0], bytesPerPixel = 4) {
  const rowBytes=width*bytesPerPixel, pitch=Math.ceil(rowBytes/256)*256;
  const band=Math.max(1,Math.min(height,Math.floor(4*1024*1024/pitch)));
  const pixels=new Uint8Array(rowBytes*height);
  const staging=artBuffer(device,{size:pitch*band,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
  try {
    for (let y=0;y<height;y+=band) {
      signal?.throwIfAborted();
      const rows=Math.min(band,height-y);
      const encoder=device.createCommandEncoder();
      encoder.copyTextureToBuffer({texture,origin:[origin[0],origin[1]+y]},{buffer:staging,bytesPerRow:pitch},[width,rows]);
      device.queue.submit([encoder.finish()]);
      await staging.mapAsync(GPUMapMode.READ,0,pitch*rows);
      const bytes=new Uint8Array(staging.getMappedRange(0,pitch*rows));
      for (let i=0;i<rows;i++) pixels.set(bytes.subarray(i*pitch,i*pitch+rowBytes),(y+i)*rowBytes);
      staging.unmap();
    }
    return pixels;
  } finally { releaseArt(staging); }
}

export function selectBackground(pixels,width,height,seed,tolerance,signal) {
  signal.throwIfAborted();
  const worker=new Worker(new URL('./background-worker.js?v=23',import.meta.url),{type:'module'});
  let abort;
  return new Promise((resolve,reject)=>{
    abort=()=>reject(signal.reason);
    signal.addEventListener('abort',abort,{once:true});
    worker.onmessage=({data})=>data.error ? reject(new Error(data.error)) : resolve(data.mask);
    worker.onerror=()=>reject(new Error('Background removal could not finish. Try again.'));
    worker.postMessage({pixels,width,height,seed,tolerance},[pixels.buffer]);
  }).finally(()=>{signal.removeEventListener('abort',abort);worker.terminate();});
}
