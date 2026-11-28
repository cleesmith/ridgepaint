import {boardWidth, boardHeight, starterPaint, knifeDrag} from './mixer-data.js?v=17';

const boardShader = `
struct Dab { center: vec2f, radius: f32, padding: f32, color: vec4f };
@group(0) @binding(0) var<uniform> dab: Dab;
@group(0) @binding(1) var paint: texture_2d<f32>;
struct Spot { @location(0) color: vec4f, @location(1) height: f32 };
@fragment fn deposit(@builtin(position) pixel: vec4f) -> Spot {
  let p = (pixel.xy - dab.center) / dab.radius;
  let rim = length(p) + 0.022 * sin(7.0 * p.x + 3.0 * p.y) + 0.015 * sin(11.0 * p.y);
  let amount = 1.0 - smoothstep(0.95, 1.0, rim);
  return Spot(vec4f(dab.color.rgb * amount, amount), amount);
}
@fragment fn boardView(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let c = textureLoad(paint, vec2i(pixel.xy), 0);
  return vec4f(c.rgb + (1.0 - c.a) * vec3f(0.53, 0.52, 0.50), 1);
}
`;

export async function createMixBoard(device, format, fullScreen, pushPaint, canvas, log) {
  const context = canvas.getContext('webgpu');
  if (!context) throw new Error('The mixing palette could not open.');
  const module = device.createShaderModule({code:boardShader});
  const sourceOver = {srcFactor:'one',dstFactor:'one-minus-src-alpha'};
  const [dabPipeline, viewPipeline] = await Promise.all([
    device.createRenderPipelineAsync({layout:'auto',vertex:fullScreen,fragment:{module,entryPoint:'deposit',
      targets:[{format:'rgba8unorm',blend:{color:sourceOver,alpha:sourceOver}}, {format:'r16float',blend:{
        color:{srcFactor:'one',dstFactor:'one'},alpha:{srcFactor:'one',dstFactor:'one'}}}]}}),
    device.createRenderPipelineAsync({layout:'auto',vertex:fullScreen,fragment:{module,entryPoint:'boardView',targets:[{format}]}})
  ]);
  // A closing popup can have another canvas by the time pipeline compilation completes.
  if (!canvas.isConnected) throw new Error('Mixer closed.');
  context.configure({device, format, alphaMode:'opaque'});
  const size = [boardWidth,boardHeight];
  const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT;
  const color = device.createTexture({size,format:'rgba8unorm',usage:usage | GPUTextureUsage.COPY_SRC});
  const height = device.createTexture({size,format:'r16float',usage});
  const target = {size,colors:[color],heights:[height]};
  const params = device.createBuffer({size:32,usage:GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
  const group = (pipeline,binding,resource) => device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding,resource}]});
  const colorView = color.createView(), heightView = height.createView();
  const dabGroup = group(dabPipeline,0,{buffer:params}), viewGroup = group(viewPipeline,1,colorView);
  let frame = 0, closed = false, stroke = null;
  function present() {
    frame = 0;
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({colorAttachments:[{view:context.getCurrentTexture().createView(),loadOp:'clear',
      storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]});
    pass.setPipeline(viewPipeline); pass.setBindGroup(0,viewGroup); pass.draw(3); pass.end();
    device.queue.submit([enc.finish()]);
  }
  function refresh() { if (!closed && !frame) frame = requestAnimationFrame(present); }
  function deposit({x,y,color:hex}) {
    const rgb = hex.slice(1).match(/../g).map(byte => parseInt(byte,16) / 255);
    device.queue.writeBuffer(params,0,new Float32Array([x,y,23,0,...rgb,1]));
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({colorAttachments:[colorView,heightView].map(view=>({view,loadOp:'load',storeOp:'store'}))});
    const left = Math.max(0,x-25), top = Math.max(0,y-25);
    pass.setScissorRect(left,top,Math.min(size[0],x+26)-left,Math.min(size[1],y+26)-top);
    pass.setPipeline(dabPipeline); pass.setBindGroup(0,dabGroup); pass.draw(3); pass.end();
    device.queue.submit([enc.finish()]);
  }
  const push = marks => pushPaint({tool:'knife',layer:0,wet:true,marks},0,null,target);
  function finish() { stroke?.drag.finish(); stroke = null; }
  for (const item of log) {
    if (item.color) { deposit(item); continue; }
    const p = item.path;
    // Replay the same steps in larger submissions when reopening a used palette.
    let pending = [];
    const drag = knifeDrag(p[0],p[1],marks=>{
      pending.push(...marks);
      if (pending.length >= 128) { push(pending); pending = []; }
    });
    for (let i=2;i<p.length;i+=2) drag.move(p[i],p[i+1]);
    drag.finish();
    if (pending.length) push(pending);
  }
  present();
  return {
    get hasPaint() { return log.length > 0; },
    addStarterColors() {
      if (log.length) return;
      for (const dab of starterPaint) {
        deposit(dab);
        log.push({...dab});
      }
      refresh();
    },
    clear() {
      finish();
      const enc = device.createCommandEncoder();
      enc.beginRenderPass({colorAttachments:[colorView,heightView].map(view=>({view,loadOp:'clear',
        storeOp:'store',clearValue:{r:0,g:0,b:0,a:0}}))}).end();
      device.queue.submit([enc.finish()]);
      log.length = 0;
      refresh();
    },
    dab(x,y,hex) {
      const item = {x,y,color:hex};
      deposit(item); log.push(item); refresh();
    },
    begin(x,y) { finish(); if (log.length) stroke = {path:[x,y],drag:knifeDrag(x,y,push)}; },
    move(x,y) {
      if (!stroke) return;
      const p = stroke.path;
      if (p.at(-2) === x && p.at(-1) === y) return;
      if (p.length === 2) log.push({path:p});
      p.push(x,y); stroke.drag.move(x,y); refresh();
    },
    end() { finish(); refresh(); },
    async pick(x,y) {
      const buffer = device.createBuffer({size:4,usage:GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ});
      try {
        const enc = device.createCommandEncoder();
        enc.copyTextureToBuffer({texture:color,origin:[x,y]},{buffer},[1,1]);
        device.queue.submit([enc.finish()]);
        await buffer.mapAsync(GPUMapMode.READ);
        const [r,g,b,a] = new Uint8Array(buffer.getMappedRange());
        if (closed || a === 0) return null;
        return '#' + [r,g,b].map(v=>Math.min(255,Math.round(255*v/a)).toString(16).padStart(2,'0')).join('');
      } finally { buffer.destroy(); }
    },
    close() {
      if (closed) return;
      finish(); closed = true; cancelAnimationFrame(frame);
      context.unconfigure(); params.destroy(); color.destroy(); height.destroy();
    }
  };
}
