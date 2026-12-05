import {tileSide, tileX, tileY, waterAt} from './wash-field.js?v=57';

// Wetness is composited for display only. Paint textures are read-only here.
const shader = `
struct Guide { size:vec2f, film:f32, opacity:f32 };
@group(0) @binding(0) var source:texture_2d<f32>;
@group(0) @binding(1) var linearSampler:sampler;
@group(0) @binding(2) var<uniform> guide:Guide;
@group(0) @binding(3) var moisture:texture_2d<f32>;

@fragment fn soften(@builtin(position) p:vec4f)->@location(0) vec4f {
  let scale=ceil(guide.size/4.);
  let uv=p.xy/scale;
  let d=1.5/guide.size;
  return .25*(textureSampleLevel(source,linearSampler,uv+d,0)+textureSampleLevel(source,linearSampler,uv-d,0)
    +textureSampleLevel(source,linearSampler,uv+vec2f(d.x,-d.y),0)+textureSampleLevel(source,linearSampler,uv+vec2f(-d.x,d.y),0));
}

fn water(pixel:vec2f)->f32 {
  if(any(pixel<vec2f(0)) || any(pixel>=guide.size)){return 0.;}
  let uv=pixel/(2.*vec2f(textureDimensions(moisture)));
  return max(guide.film,textureSampleLevel(moisture,linearSampler,uv,0).r)*guide.opacity;
}

// A dry upper layer covers moisture below in proportion to its painted coverage.
@fragment fn layerWetness(@builtin(position) p:vec4f)->@location(0) vec4f {
  let uv=p.xy/vec2f(textureDimensions(moisture));
  let wet=select(max(guide.film,textureLoad(moisture,vec2i(p.xy),0).r),0.,guide.film<0.);
  let paint=textureSampleLevel(source,linearSampler,uv,0).a;
  return vec4f(wet*guide.opacity,0.,0.,max(wet,paint)*guide.opacity);
}

@fragment fn show(@builtin(position) p:vec4f)->@location(0) vec4f {
  let wet=water(p.xy);
  if(wet<=0.){discard;}
  let coverage=sqrt(wet);
  let uv=p.xy/guide.size;
  let stepUV=(1.75+2.*coverage)/guide.size;
  let base=textureSampleLevel(source,linearSampler,uv,0).rgb*.4;
  let sides=textureSampleLevel(source,linearSampler,uv+stepUV,0).rgb+textureSampleLevel(source,linearSampler,uv-stepUV,0).rgb
    +textureSampleLevel(source,linearSampler,uv+vec2f(stepUV.x,-stepUV.y),0).rgb
    +textureSampleLevel(source,linearSampler,uv+vec2f(-stepUV.x,stepUV.y),0).rgb;
  // A neutral light and shadow at the meniscus mark clear water even on white.
  let edge=sqrt(water(p.xy-vec2f(3.,4.)))-sqrt(water(p.xy+vec2f(3.,4.)));
  let sheen=clamp(.18*edge,-.16,.16);
  let color=(base+sides*.15)*(.96+min(sheen,0.))+vec3f(max(sheen,0.));
  return vec4f(color,coverage*.88);
}`;

export function createWaterGuide(device,vertex,format) {
  const module=device.createShaderModule({code:shader});
  const blend={color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},
    alpha:{srcFactor:'zero',dstFactor:'one'}};
  const pipeline=(entryPoint,target)=>device.createRenderPipeline({layout:'auto',vertex,
    fragment:{module,entryPoint,targets:[target]}});
  const soften=pipeline('soften',{format:'rgba8unorm'}), show=pipeline('show',{format,blend});
  const mixWater=pipeline('layerWetness',{format:'r8unorm',blend:{
    color:{srcFactor:'one',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'zero'}}});
  const sampler=device.createSampler({minFilter:'linear',magFilter:'linear'});
  const params=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const cache=new Map(),bytes=new Uint8Array(tileSide*tileSide);
  const empty=bytes.slice();
  let mask,combined,soft,directGroup,stackGroup,width,height;
  function bindings(source) {
    return [{binding:0,resource:source},{binding:1,resource:sampler},{binding:2,resource:{buffer:params}}];
  }
  function release() {
    mask?.destroy(); combined?.destroy(); soft?.destroy();
    mask=combined=soft=directGroup=stackGroup=null;
    cache.clear();
  }
  function upload(key,data) {
    const x=tileX(key)*tileSide,y=tileY(key)*tileSide;
    const w=Math.min(tileSide,mask.width-x),h=Math.min(tileSide,mask.height-y);
    if(w>0 && h>0)device.queue.writeTexture({texture:mask,origin:[x,y]}, data,{bytesPerRow:tileSide},[w,h]);
  }
  function pass(encoder,pipeline,target,group,loadOp) {
    const p=encoder.beginRenderPass({colorAttachments:[{view:target,loadOp,storeOp:'store',clearValue:{r:0,g:0,b:0,a:0}}]});
    p.setPipeline(pipeline);p.setBindGroup(0,group);p.draw(3);p.end();
  }
  function resize(screen) {
    release();width=screen.width;height=screen.height;
    const size=[Math.ceil(width/2),Math.ceil(height/2)];
    mask=device.createTexture({size,format:'r8unorm',usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING});
    soft=device.createTexture({size:[Math.ceil(width/4),Math.ceil(height/4)],format:'rgba8unorm',
      usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
    directGroup=displayGroup(mask);
  }
  function displayGroup(texture) {
    return device.createBindGroup({layout:show.getBindGroupLayout(0),entries:[
      ...bindings(soft.createView()),{binding:3,resource:texture.createView()}]});
  }
  function uploadField(field) {
    for(const key of cache.keys()) if(!field?.wet.has(key)) { upload(key,empty);cache.delete(key); }
    if(field) for(const key of field.wet.keys()){
      const tile=field.tiles.get(key);
      if(cache.get(key)===tile && !field.owner?.pending?.has(key)) continue;
      for(let i=0;i<bytes.length;i++) bytes[i]=Math.round(waterAt(tile,i*4)*255/4095);
      upload(key,bytes);cache.set(key,tile);
    }
  }
  function draw(screen,stack,views) {
    if (!mask || width!==screen.width || height!==screen.height) resize(screen);
    let overlayGroup=directGroup;
    if (stack.length===1) {
      const {field,film,opacity}=stack[0];
      uploadField(field);
      device.queue.writeBuffer(params,0,new Float32Array([width,height,film,opacity]));
    } else {
      if (!combined) {
        combined=device.createTexture({size:[mask.width,mask.height],format:'r8unorm',
          usage:GPUTextureUsage.RENDER_ATTACHMENT|GPUTextureUsage.TEXTURE_BINDING});
        stackGroup=displayGroup(combined);
      }
      const target=combined.createView(), raw=mask.createView();
      for (const [i,{slot,field,film,opacity}] of stack.entries()) {
        const wet=Boolean(field?.wet.size || film);
        if (wet) uploadField(field);
        device.queue.writeBuffer(params,0,new Float32Array([width,height,wet?film:-1,opacity]));
        const group=device.createBindGroup({layout:mixWater.getBindGroupLayout(0),entries:[
          ...bindings(views[slot]),{binding:3,resource:raw}]});
        const encoder=device.createCommandEncoder();
        pass(encoder,mixWater,target,group,i===0?'clear':'load');
        device.queue.submit([encoder.finish()]);
      }
      device.queue.writeBuffer(params,0,new Float32Array([width,height,0,1]));
      overlayGroup=stackGroup;
    }
    const screenView=screen.createView(),encoder=device.createCommandEncoder();
    const clean=device.createBindGroup({layout:soften.getBindGroupLayout(0),entries:bindings(screenView)});
    pass(encoder,soften,soft.createView(),clean,'clear');
    pass(encoder,show,screenView,overlayGroup,'load');
    device.queue.submit([encoder.finish()]);
  }
  return {draw,release};
}
