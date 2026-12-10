import {artTexture, artBuffer, releaseArt} from './artwork-memory.js?v=97';
import {tileSide, tileX, tileY, waterAt} from './wash-field.js?v=95';

// Wetness is composited for display only. Paint textures are read-only here.
const shader = `
struct Guide { size:vec2f, film:f32, opacity:f32, columns:vec2f };
@group(0) @binding(0) var source:texture_2d<f32>;
@group(0) @binding(1) var linearSampler:sampler;
@group(0) @binding(2) var<uniform> guide:Guide;
@group(0) @binding(3) var moisture:texture_2d<f32>;

@group(0) @binding(4) var wax:texture_2d<f32>;
fn exposed(pixel:vec2f)->f32 {
  return 1.-textureLoad(wax,clamp(vec2i(pixel),vec2i(0),vec2i(textureDimensions(wax))-1),0).a;
}

@fragment fn soften(@builtin(position) p:vec4f)->@location(0) vec4f {
  let scale=ceil(guide.size/4.);
  let uv=p.xy/scale;
  let d=1.5/guide.size;
  var barrier=0.;
  if (textureDimensions(wax).x>1u || textureDimensions(wax).y>1u) {
    // Include hairlines in the downsampled footprint. The display blur must
    // never pick up a black wax pixel and turn it into a gray fringe.
    let origin=vec2i(p.xy)*4;
    for (var y=-1;y<5;y++) { for (var x=-1;x<5;x++) {
      let xy=clamp(origin+vec2i(x,y),vec2i(0),vec2i(textureDimensions(wax))-1);
      barrier=max(barrier,textureLoad(wax,xy,0).a);
    } }
  }
  let color=.25*(textureSampleLevel(source,linearSampler,uv+d,0)+textureSampleLevel(source,linearSampler,uv-d,0)
    +textureSampleLevel(source,linearSampler,uv+vec2f(d.x,-d.y),0)+textureSampleLevel(source,linearSampler,uv+vec2f(-d.x,d.y),0));
  return vec4f(color.rgb,barrier);
}

fn water(pixel:vec2f)->f32 {
  if(pixel.x<guide.columns.x || pixel.x>=guide.columns.y || any(pixel<vec2f(0)) || any(pixel>=guide.size)){return 0.;}
  let uv=pixel/(2.*vec2f(textureDimensions(moisture)));
  let mask=textureSampleLevel(moisture,linearSampler,uv,0).rg;
  return max(guide.film*(1.-mask.g),mask.r)*guide.opacity*exposed(pixel);
}

// A dry upper layer covers moisture below in proportion to its painted coverage.
@fragment fn layerWetness(@builtin(position) p:vec4f)->@location(0) vec4f {
  let uv=p.xy/vec2f(textureDimensions(moisture));
  let mask=textureLoad(moisture,vec2i(p.xy),0).rg;
  let x=p.x*2.;
  let wet=select(max(guide.film*(1.-mask.g),mask.r)*exposed(p.xy*2.),0.,guide.film<0. || x<guide.columns.x || x>=guide.columns.y);
  let paint=textureSampleLevel(source,linearSampler,uv,0).a;
  return vec4f(wet*guide.opacity,0.,0.,max(wet,paint)*guide.opacity);
}

@fragment fn show(@builtin(position) p:vec4f)->@location(0) vec4f {
  let wet=water(p.xy);
  if(wet<=0.){discard;}
  let coverage=sqrt(wet);
  let uv=p.xy/guide.size;
  let stepUV=(1.75+2.*coverage)/guide.size;
  let base=textureSampleLevel(source,linearSampler,uv,0)*.4;
  let sides=textureSampleLevel(source,linearSampler,uv+stepUV,0)+textureSampleLevel(source,linearSampler,uv-stepUV,0)
    +textureSampleLevel(source,linearSampler,uv+vec2f(stepUV.x,-stepUV.y),0)
    +textureSampleLevel(source,linearSampler,uv+vec2f(-stepUV.x,stepUV.y),0);
  if (base.a+sides.a>0.) {discard;}
  // A neutral light and shadow at the meniscus mark clear water even on white.
  let edge=sqrt(water(p.xy-vec2f(3.,4.)))-sqrt(water(p.xy+vec2f(3.,4.)));
  let sheen=clamp(.18*edge,-.16,.16);
  let color=(base.rgb+sides.rgb*.15)*(.96+min(sheen,0.))+vec3f(max(sheen,0.));
  return vec4f(color,coverage*.88);
}`;

export function createWaterGuide(device,vertex,format,waxLayers) {
  const module=device.createShaderModule({code:shader});
  const blend={color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},
    alpha:{srcFactor:'zero',dstFactor:'one'}};
  const pipeline=(entryPoint,target)=>device.createRenderPipeline({layout:'auto',vertex,
    fragment:{module,entryPoint,targets:[target]}});
  const soften=pipeline('soften',{format:'rgba8unorm'}), show=pipeline('show',{format,blend});
  const mixWater=pipeline('layerWetness',{format:'r8unorm',blend:{
    color:{srcFactor:'one',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'zero'}}});
  const sampler=device.createSampler({minFilter:'linear',magFilter:'linear'});
  const params=artBuffer(device,{size:32,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const cache=new Map(),bytes=new Uint8Array(tileSide*tileSide*2);
  const empty=bytes.slice();
  let mask,combined,soft,directGroup,stackGroup,width,height;
  function bindings(source) {
    return [{binding:0,resource:source},{binding:1,resource:sampler},{binding:2,resource:{buffer:params}}];
  }
  function release() {
    releaseArt(mask); releaseArt(combined); releaseArt(soft);
    mask=combined=soft=directGroup=stackGroup=null;
    cache.clear();
  }
  function upload(key,data) {
    const x=tileX(key)*tileSide,y=tileY(key)*tileSide;
    const w=Math.min(tileSide,mask.width-x),h=Math.min(tileSide,mask.height-y);
    if(w>0 && h>0)device.queue.writeTexture({texture:mask,origin:[x,y]}, data,{bytesPerRow:tileSide*2},[w,h]);
  }
  function pass(encoder,pipeline,target,group,loadOp) {
    const p=encoder.beginRenderPass({colorAttachments:[{view:target,loadOp,storeOp:'store',clearValue:{r:0,g:0,b:0,a:0}}]});
    p.setPipeline(pipeline);p.setBindGroup(0,group);p.draw(3);p.end();
  }
  function resize(screen) {
    release();width=screen.width;height=screen.height;
    const size=[Math.ceil(width/2),Math.ceil(height/2)];
    mask=artTexture(device,{size,format:'rg8unorm',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING});
    soft=artTexture(device,{size:[Math.ceil(width/4),Math.ceil(height/4)],format:'rgba8unorm',
      usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
    directGroup=displayGroup(mask);
  }
  function displayGroup(texture,wax= waxLayers.empty) {
    return device.createBindGroup({layout:show.getBindGroupLayout(0),entries:[
      ...bindings(soft.createView()),{binding:3,resource:texture.createView()},{binding:4,resource:wax}]});
  }
  function uploadField(field,excluded) {
    // Red carries local water. Green suppresses the whole-layer film where the brush dried it.
    for (const key of cache.keys()) {
      if (!field?.wet.has(key) && !excluded?.has(key)) { upload(key,empty);cache.delete(key); }
    }
    function update(key) {
      const tile=field?.wet.has(key) ? field.tiles.get(key) : null;
      const mask=excluded?.get(key);
      const cached=cache.get(key);
      if (cached && cached.tile===tile && cached.mask===mask && !field?.owner?.pending?.has(key)) return;
      for (let i=0;i<tileSide*tileSide;i++) {
        bytes[2*i]=tile ? Math.round(waterAt(tile,i*4)*255/4095) : 0;
        bytes[2*i+1]=mask?.[i]??0;
      }
      upload(key,bytes);cache.set(key,{tile,mask});
    }
    if (field) for (const key of field.wet.keys()) update(key);
    if (excluded) for (const key of excluded.keys()) if (!field?.wet.has(key)) update(key);
  }
  function draw(screen,stack,views) {
    if (!mask || width!==screen.width || height!==screen.height) resize(screen);
    let overlayGroup=directGroup;
    if (stack.length===1) {
      const {slot,field,film,excluded,opacity,panelRange}=stack[0];
      if (waxLayers.has(slot)) overlayGroup=displayGroup(mask,waxLayers.view(slot));
      uploadField(field,excluded);
      device.queue.writeBuffer(params,0,new Float32Array([width,height,film,opacity,...(panelRange ?? [0,width])]));
    } else {
      if (!combined) {
        combined=artTexture(device,{size:[mask.width,mask.height],format:'r8unorm',
          usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
        stackGroup=displayGroup(combined);
      }
      const target=combined.createView(), raw=mask.createView();
      for (const [i,{slot,field,film,excluded,opacity,panelRange}] of stack.entries()) {
        const wet=Boolean(field?.wet.size || film);
        if (wet) uploadField(field,excluded);
        device.queue.writeBuffer(params,0,new Float32Array([width,height,wet?film:-1,opacity,...(panelRange ?? [0,width])]));
        const group=device.createBindGroup({layout:mixWater.getBindGroupLayout(0),entries:[
          ...bindings(views[slot]),{binding:3,resource:raw},{binding:4,resource:waxLayers.view(slot)}]});
        const encoder=device.createCommandEncoder();
        pass(encoder,mixWater,target,group,i===0?'clear':'load');
        device.queue.submit([encoder.finish()]);
      }
      device.queue.writeBuffer(params,0,new Float32Array([width,height,0,1,0,width]));
      overlayGroup=stackGroup;
    }
    const screenView=screen.createView(),encoder=device.createCommandEncoder();
    const clean=device.createBindGroup({layout:soften.getBindGroupLayout(0),entries:[...bindings(screenView),{binding:4,resource:stack.length===1 ? waxLayers.view(stack[0].slot) : waxLayers.empty}]});
    pass(encoder,soften,soft.createView(),clean,'clear');
    pass(encoder,show,screenView,overlayGroup,'load');
    device.queue.submit([encoder.finish()]);
  }
  return {draw,release};
}
