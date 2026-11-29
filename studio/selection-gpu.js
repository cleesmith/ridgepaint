import {readPixels} from './background-gpu.js?v=25';

// Each group examines a 64-by-32 strip. Only four integers leave the GPU.
const boundsCode = `
@group(0) @binding(0) var pigment: texture_2d<f32>;
struct Bounds { left: atomic<u32>, top: atomic<u32>, right: atomic<u32>, bottom: atomic<u32> };
@group(0) @binding(1) var<storage,read_write> result: Bounds;
var<workgroup> partial: Bounds;
@compute @workgroup_size(64) fn findBounds(@builtin(global_invocation_id) pos: vec3u,
    @builtin(local_invocation_index) lane: u32) {
  let size = textureDimensions(pigment);
  if (lane == 0u) {
    atomicStore(&partial.left,size.x); atomicStore(&partial.top,size.y);
    atomicStore(&partial.right,0u); atomicStore(&partial.bottom,0u);
  }
  workgroupBarrier();
  var top = size.y;
  var bottom = 0u;
  if (pos.x < size.x) {
    let first = pos.y * 32u;
    for (var y=first; y<min(first+32u,size.y); y++) {
      if (textureLoad(pigment,vec2i(vec2u(pos.x,y)),0).a > 0.0) {
        top=min(top,y); bottom=y+1u;
      }
    }
  }
  if (bottom != 0u) {
    atomicMin(&partial.left,pos.x); atomicMax(&partial.right,pos.x+1u);
    atomicMin(&partial.top,top); atomicMax(&partial.bottom,bottom);
  }
  workgroupBarrier();
  if (lane == 0u && atomicLoad(&partial.bottom) != 0u) {
    atomicMin(&result.left,atomicLoad(&partial.left)); atomicMax(&result.right,atomicLoad(&partial.right));
    atomicMin(&result.top,atomicLoad(&partial.top)); atomicMax(&result.bottom,atomicLoad(&partial.bottom));
  }
}`;

const placementCode = `
struct Placement { center:vec2f, xAxis:vec2f, yAxis:vec2f, canvasSize:vec2f };
@group(0) @binding(0) var<uniform> placement:Placement;
@group(0) @binding(1) var color: texture_2d<f32>;
@group(0) @binding(2) var relief: texture_2d<f32>;
@group(0) @binding(3) var filterTap:sampler;
struct Vertex { @builtin(position) pos:vec4f, @location(0) uv:vec2f };
@vertex fn place(@builtin(vertex_index) i:u32) -> Vertex {
  let corners=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1));
  let corner=corners[i];
  let point=placement.center+placement.xAxis*corner.x+placement.yAxis*corner.y;
  return Vertex(vec4f(point/placement.canvasSize*vec2f(2,-2)+vec2f(-1,1),0,1),corner*0.5+vec2f(0.5));
}
struct Paint { @location(0) pigment:vec4f, @location(1) height:f32 };
@fragment fn transfer(input:Vertex) -> Paint {
  return Paint(textureSample(color,filterTap,input.uv),textureSample(relief,filterTap,input.uv).r);
}`;

export function createSelectionRenderer(device, size, colors, relief) {
  let boundsPipeline, placePipeline, pastePipeline, module, sampler, params;
  async function bounds(slot) {
    boundsPipeline ??= device.createComputePipeline({layout:'auto',
      compute:{module:device.createShaderModule({code:boundsCode}),entryPoint:'findBounds'}});
    const result=device.createBuffer({size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});
    const readback=device.createBuffer({size:16,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
    try {
      device.queue.writeBuffer(result,0,new Uint32Array([size[0],size[1],0,0]));
      const group=device.createBindGroup({layout:boundsPipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:colors[slot].createView()},{binding:1,resource:{buffer:result}}]});
      const encoder=device.createCommandEncoder(), pass=encoder.beginComputePass();
      pass.setPipeline(boundsPipeline); pass.setBindGroup(0,group);
      pass.dispatchWorkgroups(Math.ceil(size[0]/64),Math.ceil(size[1]/32)); pass.end();
      encoder.copyBufferToBuffer(result,0,readback,0,16);
      device.queue.submit([encoder.finish()]);
      await readback.mapAsync(GPUMapMode.READ);
      const [x,y,right,bottom]=new Uint32Array(readback.getMappedRange());
      return right>x && bottom>y ? {x,y,width:right-x,height:bottom-y} : null;
    } finally {readback.destroy();result.destroy();}
  }
  function pipelineFor(paste) {
    module ??= device.createShaderModule({code:placementCode});
    params ??= device.createBuffer({size:32,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    sampler ??= device.createSampler({minFilter:'linear',magFilter:'linear'});
    const targets=[{format:'rgba8unorm'},{format:'r16float'}];
    if (paste) {
      const over={srcFactor:'one',dstFactor:'one-minus-src-alpha'};
      const add={srcFactor:'one',dstFactor:'one'};
      targets[0].blend={color:over,alpha:over};
      targets[1].blend={color:add,alpha:add};
    }
    return device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'place'},
      fragment:{module,entryPoint:'transfer',targets}});
  }
  function place(pipeline,textures,rect) {
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:params}}, {binding:1,resource:textures[0].createView()},
      {binding:2,resource:textures[1].createView()}, {binding:3,resource:sampler}]});
    return (pass,pose)=>{
      const {x,y,angle,scale,scaleY}=pose;
      const c=Math.cos(angle),s=Math.sin(angle),rx=rect.width*scale/2,ry=rect.height*scaleY/2;
      device.queue.writeBuffer(params,0,new Float32Array([x,y,c*rx,s*rx,-s*ry,c*ry,...size]));
      pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.draw(6);
    };
  }
  function capture(slot, rect) {
    placePipeline ??= pipelineFor(false);
    const textures=[];
    const sources=[colors[slot],relief[slot]];
    const clearAttachments=sources.map(t=>({view:t.createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}));
    const extent=[rect.width,rect.height], origin=[rect.x,rect.y];
    function dispose() { for (const t of textures) t.destroy(); }
    try {
      const encoder=device.createCommandEncoder();
      for (const source of sources) {
        const t=device.createTexture({size:extent,format:source.format,
          usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC});
        textures.push(t);encoder.copyTextureToTexture({texture:source,origin},{texture:t},extent);
      }
      device.queue.submit([encoder.finish()]);
      const drawQuad=place(placePipeline,textures,rect);
      // A floating paste usually covers only a small part of a photo. Restore
      // that part by direct copy before drawing the next pointer position.
      function restoreWithin(box) {
        const [left,top,right,bottom]=box;
        if (right<=left || bottom<=top) return true;
        if (left<rect.x || top<rect.y || right>rect.x+rect.width || bottom>rect.y+rect.height) return false;
        const encoder=device.createCommandEncoder();
        for (const [i,t] of textures.entries()) {
          encoder.copyTextureToTexture({texture:t,origin:[left-rect.x,top-rect.y]},
            {texture:sources[i],origin:[left,top]},[right-left,bottom-top]);
        }
        device.queue.submit([encoder.finish()]);
        return true;
      }
      return {dispose, restoreWithin, draw(pose) {
        const {x,y,scale,scaleY,angle}=pose;
        const left=x-rect.width/2, top=y-rect.height/2;
        const exact=angle===0 && scale===1 && scaleY===1 && Number.isInteger(left) && Number.isInteger(top);
        const encoder=device.createCommandEncoder();
        const pass=encoder.beginRenderPass({colorAttachments:clearAttachments});
        if (exact) {
          pass.end();
          const sx=Math.max(0,-left), sy=Math.max(0,-top), dx=Math.max(0,left), dy=Math.max(0,top);
          const width=Math.min(rect.width-sx,size[0]-dx), height=Math.min(rect.height-sy,size[1]-dy);
          if (width>0 && height>0) {
            textures.forEach((t,i)=>encoder.copyTextureToTexture({texture:t,origin:[sx,sy]},
              {texture:sources[i],origin:[dx,dy]},[width,height]));
          }
        } else {
          drawQuad(pass,pose);pass.end();
        }
        device.queue.submit([encoder.finish()]);
      }};
    } catch(error) {dispose();throw error;}
  }
  async function readClip(slot,rect,signal) {
    const {width,height,x,y}=rect, origin=[x,y];
    const color=await readPixels(device,colors[slot],width,height,signal,origin);
    const depth=await readPixels(device,relief[slot],width,height,signal,origin,2);
    return {width,height,color,depth:depth.some(byte=>byte!==0) ? depth : null};
  }
  async function bitmapClip(bitmap,signal) {
    const {width,height}=bitmap;
    const texture=device.createTexture({size:[width,height],format:'rgba8unorm',
      usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_DST|GPUTextureUsage.COPY_SRC});
    try {
      device.queue.copyExternalImageToTexture({source:bitmap},{texture,premultipliedAlpha:true},[width,height]);
      const color=await readPixels(device,texture,width,height,signal);
      return {width,height,color,depth:null};
    } finally { texture.destroy(); }
  }
  function paste(slot,clip) {
    pastePipeline ??= pipelineFor(true);
    const extent=[clip.width,clip.height], textures=[];
    const attachments=[colors[slot],relief[slot]].map(texture=>({view:texture.createView(),loadOp:'load',storeOp:'store'}));
    function dispose() { for (const texture of textures) texture.destroy(); }
    try {
      for (const [format,data,bytes] of [['rgba8unorm',clip.color,4],['r16float',clip.depth,2]]) {
        const texture=device.createTexture({size:data?extent:[1,1],format,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
        textures.push(texture);
        if (data) device.queue.writeTexture({texture},data,{bytesPerRow:clip.width*bytes},extent);
      }
      const drawQuad=place(pastePipeline,textures,clip);
      return {dispose,draw(pose) {
        const encoder=device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:attachments});
        drawQuad(pass,pose);pass.end();device.queue.submit([encoder.finish()]);
      }};
    } catch(error) { dispose(); throw error; }
  }
  return {bounds,capture,paste,readClip,bitmapClip};
}
