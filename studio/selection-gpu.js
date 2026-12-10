import {artTexture, artBuffer, releaseArt} from './artwork-memory.js?v=97';
import {boundsAfterPlacement,samePlacement} from './layer-placement.js?v=91';
import {freehandMask} from './freehand.js?v=27';
import {createMaskRenderer,readPixels} from './background-gpu.js?v=97';

// Each group examines a 64-by-32 strip. Only four integers leave the GPU.
const boundsCode = `
@group(0) @binding(0) var pigment: texture_2d<f32>;
struct Bounds { left: atomic<u32>, top: atomic<u32>, right: atomic<u32>, bottom: atomic<u32> };
@group(0) @binding(1) var<storage,read_write> result: Bounds;
@group(0) @binding(2) var<uniform> region: vec4u;
var<workgroup> partial: Bounds;
@compute @workgroup_size(64) fn findBounds(@builtin(global_invocation_id) pos: vec3u,
    @builtin(local_invocation_index) lane: u32) {
  let size = region.xy + region.zw;
  let x = region.x + pos.x;
  if (lane == 0u) {
    atomicStore(&partial.left,size.x); atomicStore(&partial.top,size.y);
    atomicStore(&partial.right,0u); atomicStore(&partial.bottom,0u);
  }
  workgroupBarrier();
  var top = size.y;
  var bottom = 0u;
  if (x < size.x) {
    let first = region.y + pos.y * 32u;
    for (var y=first; y<min(first+32u,size.y); y++) {
      if (textureLoad(pigment,vec2i(vec2u(x,y)),0).a > 0.0) {
        top=min(top,y); bottom=y+1u;
      }
    }
  }
  if (bottom != 0u) {
    atomicMin(&partial.left,x); atomicMax(&partial.right,x+1u);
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
}
// The original slot has a hole only where the lasso lifted paint. Restore its
// stored texels exactly, skipping the transparent area outside the outline.
@fragment fn restoreCutout(input:Vertex) -> Paint {
  let origin=vec2i(placement.center-0.5*vec2f(textureDimensions(color)));
  let xy=vec2i(input.pos.xy)-origin;
  let c=textureLoad(color,xy,0);
  let depth=textureLoad(relief,xy,0).r;
  if (c.a==0.0 && depth==0.0) { discard; }
  return Paint(c,depth);
}`;

export function createSelectionRenderer(device, size, colors, relief) {
  let boundsPipeline, placePipeline, pastePipeline, restorePipeline, module, sampler, params;
  async function bounds(slot, rect = {x:0,y:0,width:size[0],height:size[1]}, pigment=colors[slot]) {
    boundsPipeline ??= device.createComputePipeline({layout:'auto',
      compute:{module:device.createShaderModule({code:boundsCode}),entryPoint:'findBounds'}});
    const result=artBuffer(device,{size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});
    const readback=artBuffer(device,{size:16,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
    const region=artBuffer(device,{size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    try {
      device.queue.writeBuffer(region,0,new Uint32Array([rect.x,rect.y,rect.width,rect.height]));
      device.queue.writeBuffer(result,0,new Uint32Array([size[0],size[1],0,0]));
      const group=device.createBindGroup({layout:boundsPipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:pigment.createView()},{binding:1,resource:{buffer:result}},{binding:2,resource:{buffer:region}}]});
      const encoder=device.createCommandEncoder(), pass=encoder.beginComputePass();
      pass.setPipeline(boundsPipeline); pass.setBindGroup(0,group);
      pass.dispatchWorkgroups(Math.ceil(rect.width/64),Math.ceil(rect.height/32)); pass.end();
      encoder.copyBufferToBuffer(result,0,readback,0,16);
      device.queue.submit([encoder.finish()]);
      await readback.mapAsync(GPUMapMode.READ);
      const [x,y,right,bottom]=new Uint32Array(readback.getMappedRange());
      return right>x && bottom>y ? {x,y,width:right-x,height:bottom-y} : null;
    } finally {releaseArt(readback);releaseArt(result);releaseArt(region);}
  }
  function pipelineFor(paste,fragment='transfer') {
    module ??= device.createShaderModule({code:placementCode});
    params ??= artBuffer(device,{size:32,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    sampler ??= device.createSampler({minFilter:'linear',magFilter:'linear'});
    const targets=[{format:'rgba8unorm'},{format:'r16float'}];
    if (paste) {
      const over={srcFactor:'one',dstFactor:'one-minus-src-alpha'};
      const add={srcFactor:'one',dstFactor:'one'};
      targets[0].blend={color:over,alpha:over};
      targets[1].blend={color:add,alpha:add};
    }
    return device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'place'},
      fragment:{module,entryPoint:fragment,targets}});
  }
  function place(pipeline,textures,rect,filtered=true) {
    const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:params}}, {binding:1,resource:textures[0].createView()},
      {binding:2,resource:textures[1].createView()}, ...(filtered?[{binding:3,resource:sampler}]:[])]});
    return (pass,pose,outputSize=size)=>{
      const {x,y,angle,scale,scaleY}=pose;
      const c=Math.cos(angle),s=Math.sin(angle),rx=rect.width*scale/2*(pose.flipX ? -1 : 1),ry=rect.height*scaleY/2;
      device.queue.writeBuffer(params,0,new Float32Array([x,y,c*rx,s*rx,-s*ry,c*ry,...outputSize]));
      pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.draw(6);
    };
  }
  let drawMask, lastOutline, bits;
  function clearFreehand(rect, targets, inside) {
    drawMask ??= createMaskRenderer(device);
    if (lastOutline!==rect) {
      bits=freehandMask(rect);
      lastOutline=rect;
    }
    const extent=[rect.width,rect.height];
    const shift=inside ? {a:1,b:0,tx:rect.x,ty:rect.y} : null;
    drawMask(bits,extent,shift,targets[0].createView(),targets[1].createView(),inside?size:extent,!inside);
  }
  function capture(slot, rect) {
    placePipeline ??= pipelineFor(false);
    const textures=[];
    const sources=[colors[slot],relief[slot]];
    const clearAttachments=sources.map(t=>({view:t.createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}));
    const extent=[rect.width,rect.height], origin=[rect.x,rect.y];
    let overQuad,restoreQuad;
    function drawOver(pose, targets=sources, outputSize=size, loadOp='load') {
      pastePipeline ??= pipelineFor(true);
      overQuad ??= place(pastePipeline,textures,rect);
      const encoder=device.createCommandEncoder();
      const pass=encoder.beginRenderPass({colorAttachments:targets.map(t=>({
        view:t.createView(),loadOp,storeOp:'store',clearValue:[0,0,0,0]}))});
      overQuad(pass,pose,outputSize);pass.end();
      device.queue.submit([encoder.finish()]);
    }
    async function copyAt(pose,area,original,signal) {
      const {x,y,width,height}=area, scratch=[];
      try {
        if (!original) {
          for (const source of sources) scratch.push(artTexture(device,{size:[width,height],format:source.format,
            usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_SRC}));
          drawOver({...pose,x:pose.x-x,y:pose.y-y},scratch,[width,height],'clear');
        }
        return await readPair(original?textures:scratch,width,height,[0,0],signal);
      } finally {for(const t of scratch)releaseArt(t);}
    }
    function dispose() { for (const t of textures) releaseArt(t); }
    try {
      const encoder=device.createCommandEncoder();
      for (const source of sources) {
        const t=artTexture(device,{size:extent,format:source.format,
          usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC|
            (rect.path?GPUTextureUsage.RENDER_ATTACHMENT:0)});
        textures.push(t);encoder.copyTextureToTexture({texture:source,origin},{texture:t},extent);
      }
      device.queue.submit([encoder.finish()]);
      if (rect.path) clearFreehand(rect,textures,false);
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
      function restoreCutout(pose) {
        restorePipeline ??= pipelineFor(false,'restoreCutout');
        restoreQuad ??= place(restorePipeline,textures,rect,false);
        const encoder=device.createCommandEncoder();
        const pass=encoder.beginRenderPass({colorAttachments:sources.map(t=>({view:t.createView(),loadOp:'load',storeOp:'store'}))});
        restoreQuad(pass,pose);
        pass.end();device.queue.submit([encoder.finish()]);
      }
      return {dispose, restoreWithin, restoreCutout, drawOver, copyAt,
        selectedPixels:()=>bounds(slot,{x:0,y:0,width:rect.width,height:rect.height},textures[0]),
        draw(pose) {
        const {x,y,scale,scaleY,angle}=pose;
        const left=x-rect.width/2, top=y-rect.height/2;
        const exact=!pose.flipX && angle===0 && scale===1 && scaleY===1 && Number.isInteger(left) && Number.isInteger(top);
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
  let erasePipeline;
  function clearRect(slot,rect) {
    if (rect.path) {clearFreehand(rect,[colors[slot],relief[slot]],true);return;}
    if (!erasePipeline) {
      const shader=device.createShaderModule({code:`
        @vertex fn vert(@builtin(vertex_index) i:u32)->@builtin(position) vec4f {
          let v=array<vec2f,3>(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3));
          return vec4f(v[i],0,1);
        }
        struct Output { @location(0) color: vec4f, @location(1) height: f32 };
        @fragment fn frag()->Output { return Output(vec4f(0),0.0); }`});
      erasePipeline=device.createRenderPipeline({layout:'auto',vertex:{module:shader,entryPoint:'vert'},
        fragment:{module:shader,entryPoint:'frag',targets:[{format:'rgba8unorm'},{format:'r16float'}]}});
    }
    const encoder=device.createCommandEncoder(), pass=encoder.beginRenderPass({
      colorAttachments:[colors[slot],relief[slot]].map(t=>({view:t.createView(),loadOp:'load',storeOp:'store'}))});
    pass.setPipeline(erasePipeline);
    pass.setScissorRect(rect.x,rect.y,rect.width,rect.height);
    pass.draw(3);pass.end();device.queue.submit([encoder.finish()]);
  }
  function rectangle(slot,rect) {
    const piece=capture(slot,rect), targets=[colors[slot],relief[slot]], backup=[];
    const sourceBox=[rect.x,rect.y,rect.x+rect.width,rect.y+rect.height];
    const initial={x:rect.x+rect.width/2,y:rect.y+rect.height/2,scale:1,scaleY:1,angle:0};
    let last=null, capacity=[0,0], lifted=false;
    function footprint(pose) {
      const [x,y,right,bottom]=boundsAfterPlacement(sourceBox,rect,pose,{width:size[0],height:size[1]});
      return right>x && bottom>y ? {x,y,width:right-x,height:bottom-y} : null;
    }
    // Back up only pixels under the floating piece. An ordinary drag reuses the same two textures.
    function transfer(area,save) {
      const extent=[area.width,area.height], origin=[area.x,area.y];
      if (save && (area.width>capacity[0] || area.height>capacity[1])) {
        for(const t of backup)releaseArt(t);
        backup.length=0;
        for(const target of targets)backup.push(artTexture(device,{size:extent,format:target.format,
          usage:GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST}));
        capacity=extent;
      }
      const encoder=device.createCommandEncoder();
      for(let i=0;i<targets.length;i++) {
        const layer={texture:targets[i],origin}, saved={texture:backup[i]};
        encoder.copyTextureToTexture(save?layer:saved,save?saved:layer,extent);
      }
      device.queue.submit([encoder.finish()]);
    }
    function uncover() { if(last){transfer(last,false);last=null;} }
    function restore() {
      uncover();
      if (lifted) {
        if (rect.path) piece.restoreCutout(initial);
        else piece.restoreWithin(sourceBox);
        lifted=false;
      }
    }
    return {restore,selectedPixels:piece.selectedPixels,draw(pose) {
      if(samePlacement(initial,pose)){restore();return;}
      uncover();
      if(!lifted){clearRect(slot,rect);lifted=true;}
      const area=footprint(pose);
      if(area){transfer(area,true);last=area;piece.drawOver(pose);}
    }, async copy(pose,signal) {
      const original=samePlacement(initial,pose), area=original?rect:footprint(pose);
      if(!area)throw new Error('Move the selection onto the canvas before copying.');
      return {area,clip:await piece.copyAt(pose,area,original,signal)};
    }, dispose(){piece.dispose();for(const t of backup)releaseArt(t);}};
  }
  async function readPair(textures,width,height,origin,signal) {
    const color=await readPixels(device,textures[0],width,height,signal,origin);
    const depth=await readPixels(device,textures[1],width,height,signal,origin,2);
    return {width,height,color,depth:depth.some(byte=>byte!==0) ? depth : null};
  }
  async function readClip(slot,rect,signal) {
    const {width,height,x,y}=rect, origin=[x,y];
    return readPair([colors[slot],relief[slot]],width,height,origin,signal);
  }
  async function bitmapClip(bitmap,signal) {
    const {width,height}=bitmap;
    const texture=artTexture(device,{size:[width,height],format:'rgba8unorm',
      usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.COPY_DST|GPUTextureUsage.COPY_SRC});
    try {
      device.queue.copyExternalImageToTexture({source:bitmap},{texture,premultipliedAlpha:true},[width,height]);
      const color=await readPixels(device,texture,width,height,signal);
      return {width,height,color,depth:null};
    } finally { releaseArt(texture); }
  }
  let snapshotPipeline;
  function paste(slot,clip,snapshotPixels=false) {
    pastePipeline ??= pipelineFor(true);
    const extent=[clip.width,clip.height], textures=[];
    const attachments=[colors[slot],relief[slot]].map(texture=>({view:texture.createView(),loadOp:'load',storeOp:'store'}));
    function dispose() { for (const texture of textures) releaseArt(texture); }
    try {
      for (const [format,data,bytes] of [['rgba8unorm',clip.color,4],['r16float',clip.depth,2]]) {
        const texture=artTexture(device,{size:data?extent:[1,1],format,usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
        textures.push(texture);
        if (data) device.queue.writeTexture({texture},data,{bytesPerRow:clip.width*bytes},extent);
      }
      const drawQuad=place(pastePipeline,textures,clip);
      // Stored relief is already at document resolution. Filtering even an
      // identity placement can round the height of a thin knife ridge.
      let drawExact;
      if (snapshotPixels && clip.depth) {
        snapshotPipeline ??= pipelineFor(true,'restoreCutout');
        drawExact=place(snapshotPipeline,textures,clip,false);
      }
      return {dispose,draw(pose) {
        const aligned=!pose.flipX && pose.angle===0 && pose.scale===1 && pose.scaleY===1 &&
          Number.isInteger(pose.x-clip.width/2) && Number.isInteger(pose.y-clip.height/2);
        const draw=aligned && drawExact ? drawExact : drawQuad;
        const encoder=device.createCommandEncoder(),pass=encoder.beginRenderPass({colorAttachments:attachments});
        draw(pass,pose);pass.end();device.queue.submit([encoder.finish()]);
      }};
    } catch(error) { dispose(); throw error; }
  }
  let coverPipeline;
  function coverWithImage(slot,image,pose) {
    const extent=[image.width,image.height],usage=GPUTextureUsage;
    const source=artTexture(device,{size:extent,format:'rgba8unorm',usage:usage.TEXTURE_BINDING|usage.COPY_DST|usage.RENDER_ATTACHMENT});
    const blank=artTexture(device,{size:[1,1],format:'r16float',usage:usage.TEXTURE_BINDING});
    try {
      if(image.color) device.queue.writeTexture({texture:source},image.color,{bytesPerRow:image.width*4},extent);
      else device.queue.copyExternalImageToTexture({source:image},{texture:source,premultipliedAlpha:true},extent);
      if(!coverPipeline) {
        // Initialize the shared vertex parameters and filtering sampler.
        placePipeline??=pipelineFor(false);
        const remove={srcFactor:'zero',dstFactor:'one-minus-src-alpha'};
        coverPipeline=device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'place'},
          fragment:{module,entryPoint:'transfer',targets:[{format:'rgba8unorm',blend:{color:remove,alpha:remove}},{format:'r16float',writeMask:0}]}});
      }
      const quad=place(coverPipeline,[source,blank],image);
      const encoder=device.createCommandEncoder();
      const pass=encoder.beginRenderPass({colorAttachments:[colors[slot],relief[slot]].map(t=>({view:t.createView(),loadOp:'load',storeOp:'store'}))});
      quad(pass,pose);pass.end();device.queue.submit([encoder.finish()]);
    } finally { releaseArt(source);releaseArt(blank); }
  }
  return {bounds,capture,rectangle,clearRect,paste,readClip,bitmapClip,coverWithImage};
}
