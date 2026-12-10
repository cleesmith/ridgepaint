import {artTexture, releaseArt} from './artwork-memory.js?v=97';
// Watercolor and moving oil work on the underpaint. Wax has its own premultiplied
// color so neither a water update nor a wet bristle can pick up pencil pigment.
export function createWaxLayers(device, vertex, size, colors, relief, views, heights) {
  const layers = new Map();
  const usage = GPUTextureUsage;
  const empty = artTexture(device,{format:'rgba8unorm',size:[1,1],usage:usage.TEXTURE_BINDING}).createView();
  let program;
  function texture(format) {
    return artTexture(device,{format,size,usage:usage.RENDER_ATTACHMENT|usage.TEXTURE_BINDING|usage.COPY_SRC|usage.COPY_DST});
  }
  function ensure(slot) {
    if (layers.has(slot)) return layers.get(slot);
    program ??= device.createRenderPipeline({layout:'auto',vertex,fragment:{
      module:device.createShaderModule({code:`
        @group(0) @binding(0) var under:texture_2d<f32>;
        @group(0) @binding(1) var wax:texture_2d<f32>;
        @fragment fn combine(@builtin(position) p:vec4f)->@location(0) vec4f {
          let xy=vec2i(p.xy); let w=textureLoad(wax,xy,0);
          return w + textureLoad(under,xy,0)*(1.-w.a);
        }`}),entryPoint:'combine',targets:[{format:'rgba8unorm'}]}});
    const under=texture('rgba8unorm'), wax=texture('rgba8unorm'), spare=texture('r16float');
    const baseView=under.createView(), waxView=wax.createView(), spareView=spare.createView();
    const encoder=device.createCommandEncoder();
    encoder.copyTextureToTexture({texture:colors[slot]},{texture:under},size);
    device.queue.submit([encoder.finish()]);
    const group=device.createBindGroup({layout:program.getBindGroupLayout(0),entries:[
      {binding:0,resource:baseView},{binding:1,resource:waxView}]});
    const pair={under,wax,spare,baseView,waxView,spareView,group};
    layers.set(slot,pair);
    return pair;
  }
  // Existing draw and selection routines read these slots synchronously when
  // encoding commands. Restore the public, composited slot before returning.
  function into(slot,isWax,draw) {
    const p=layers.get(slot);
    if (!p) return draw();
    const color=colors[slot], height=relief[slot], view=views[slot], hv=heights[slot];
    colors[slot]=isWax?p.wax:p.under; views[slot]=isWax?p.waxView:p.baseView;
    if (isWax) { relief[slot]=p.spare; heights[slot]=p.spareView; }
    try {return draw();}
    finally { colors[slot]=color; relief[slot]=height; views[slot]=view; heights[slot]=hv; }
  }
  function combine(slot) {
    const p=layers.get(slot);
    if (!p) return;
    const encoder=device.createCommandEncoder();
    const pass=encoder.beginRenderPass({colorAttachments:[{view:views[slot],loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]}]});
    pass.setPipeline(program);pass.setBindGroup(0,p.group);pass.draw(3);pass.end();
    device.queue.submit([encoder.finish()]);
  }
  function drop(slot) {
    for(const [id,p] of layers) if (slot===undefined || slot===id) {
      releaseArt(p.under);releaseArt(p.wax);releaseArt(p.spare);layers.delete(id);
    }
  }
  return {ensure,into,combine,drop,has:slot=>layers.has(slot),view:slot=>layers.get(slot)?.waxView??empty,empty};
}
