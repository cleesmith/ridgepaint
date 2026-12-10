import {undoLimit} from './layer-stack.js?v=97';
import {artTexture, artBuffer, releaseArt} from './artwork-memory.js?v=97';
import {readPixels} from './background-gpu.js?v=97';
import {createMixerKnife} from './mixer-knife.js?v=97';
import {boardWidth, boardHeight, starterPaint, knifeDrag} from './mixer-data.js?v=77';

const boardShader = `
struct Dab { center: vec2f, radius: f32, padding: f32, color: vec4f };
@group(0) @binding(0) var<uniform> dab: Dab;
@group(0) @binding(1) var paint: texture_2d<f32>;
struct Spot { @location(0) color: vec4f, @location(1) height: f32, @location(2) bodyOffset: vec4f };
@fragment fn deposit(@builtin(position) pixel: vec4f) -> Spot {
  let p = (pixel.xy - dab.center) / dab.radius;
  let rim = length(p) + 0.022 * sin(7.0 * p.x + 3.0 * p.y) + 0.015 * sin(11.0 * p.y);
  let amount = 1.0 - smoothstep(0.95, 1.0, rim);
  return Spot(vec4f(dab.color.rgb * amount, amount), amount, vec4f(0.,0.,0.,amount));
}
@fragment fn boardView(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  return textureLoad(paint, vec2i(pixel.xy), 0);
}
`;

export async function createMixBoard(device, format, fullScreen, pushPaint, canvas, log, undoSteps=[]) {
  const context = canvas?.getContext('webgpu');
  if (canvas && !context) throw new Error('The mixing palette could not open.');
  const module = device.createShaderModule({code:boardShader});
  const sourceOver = {srcFactor:'one',dstFactor:'one-minus-src-alpha'};
  const [dabPipeline, viewPipeline] = await Promise.all([
    device.createRenderPipelineAsync({layout:'auto',vertex:fullScreen,fragment:{module,entryPoint:'deposit',
      targets:[{format:'rgba8unorm',blend:{color:sourceOver,alpha:sourceOver}}, {format:'r16float',blend:{
        color:{srcFactor:'one',dstFactor:'one'},alpha:{srcFactor:'one',dstFactor:'one'}}}, {format:'rgba16float',blend:{color:sourceOver,alpha:sourceOver}}]}}),
    device.createRenderPipelineAsync({layout:'auto',vertex:fullScreen,fragment:{module,entryPoint:'boardView',targets:[{format}]}})
  ]);
  // A closing popup can have another canvas by the time pipeline compilation completes.
  if (canvas && !canvas.isConnected) throw new Error('Mixer closed.');
  context?.configure({device, format, alphaMode:'premultiplied'});
  const size = [boardWidth,boardHeight];
  const usage = GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC | GPUTextureUsage.RENDER_ATTACHMENT;
  const color = artTexture(device,{size,format:'rgba8unorm',usage:usage | GPUTextureUsage.COPY_SRC});
  const height = artTexture(device,{size,format:'r16float',usage});
  const body=artTexture(device,{size,format:'rgba16float',usage});
  const bodyView=body.createView();
  const target = {size,colors:[color],heights:[height]};
  const params = artBuffer(device,{size:32,usage:GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
  const group = (pipeline,binding,resource) => device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[{binding,resource}]});
  const colorView = color.createView(), heightView = height.createView();
  const dabGroup = group(dabPipeline,0,{buffer:params}), viewGroup = group(viewPipeline,1,colorView);
  let frame = 0, closed = false, stroke = null;
  function present() {
    if (!context) return;
    frame = 0;
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({colorAttachments:[{view:context.getCurrentTexture().createView(),loadOp:'clear',
      storeOp:'store',clearValue:{r:0,g:0,b:0,a:1}}]});
    pass.setPipeline(viewPipeline); pass.setBindGroup(0,viewGroup); pass.draw(3); pass.end();
    device.queue.submit([enc.finish()]);
  }
  function refresh() { if (context && !closed && !frame) frame = requestAnimationFrame(present); }
  function deposit({x,y,color:hex}) {
    const rgb = hex.slice(1).match(/../g).map(byte => parseInt(byte,16) / 255);
    device.queue.writeBuffer(params,0,new Float32Array([x,y,23,0,...rgb,1]));
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({colorAttachments:[colorView,heightView,bodyView].map(view=>({view,loadOp:'load',storeOp:'store'}))});
    const left = Math.max(0,x-25), top = Math.max(0,y-25);
    pass.setScissorRect(left,top,Math.min(size[0],x+26)-left,Math.min(size[1],y+26)-top);
    pass.setPipeline(dabPipeline); pass.setBindGroup(0,dabGroup); pass.draw(3); pass.end();
    device.queue.submit([enc.finish()]);
  }
  const push = marks => pushPaint({tool:'knife',layer:0,wet:true,marks},0,null,target);
  let knife;
  try {
    knife=await createMixerKnife(device,fullScreen,colorView,heightView,bodyView,size);
  } catch (error) {
    context?.unconfigure(); releaseArt(params); releaseArt(color); releaseArt(height); releaseArt(body); throw error;
  }
  function finish() { stroke=null; }
  function replay() {
    for (const item of log) {
      if (item.board) {
        const data=item.board;
        for (const [texture,bytes,bpp] of [[color,data.color,4],[height,data.height,2],[body,data.body,8]]) {
          device.queue.writeTexture({texture},bytes,{bytesPerRow:boardWidth*bpp},size);
        }
        knife.restore(data.blade);
        continue;
      }
      if (item.color) { deposit(item); continue; }
      if (item.knife==='tap') { knife.tap(item.x,item.y,item.opaqueFilm===true); continue; }
      if (item.knife==='wipe') { knife.wipe(); continue; }
      if (item.knife==='scoop') { knife.scoop(item.x,item.y); continue; }
      if (item.knife==='drop') { knife.press(item.x,item.y); continue; }
      if (item.knife==='spread') { knife.spread(item.path); continue; }
      if (item.knife==='fold') {
        const opaqueFilm=item.opaqueFilm===true;
        knife.press(item.path[0],item.path[1],opaqueFilm);
        knife.fold(item.path,2,opaqueFilm,item.carryMix===true);
        continue;
      }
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
  }
  function resetBoard() {
    const enc = device.createCommandEncoder();
    enc.beginRenderPass({colorAttachments:[colorView,heightView,bodyView].map(view=>({view,loadOp:'clear',
        storeOp:'store',clearValue:{r:0,g:0,b:0,a:0}}))}).end();
    device.queue.submit([enc.finish()]);
    knife.wipe();
  }
  function remember(mode,knifeAction,removed) {
    undoSteps.push({length:log.length,mode,knifeAction,removed});
    if (undoSteps.length > undoLimit) undoSteps.shift();
  }
  replay();
  present();
  return {
    get hasPaint() { return log.length > 0; },
    get canUndo() { return undoSteps.length>0; },
    undo() {
      if (stroke || !undoSteps.length) return false;
      const step=undoSteps.pop();
      if (step.removed) {
        log.length=0;
        for (const item of step.removed) log.push(item);
      } else log.length=step.length;
      resetBoard(); replay(); refresh();
      return step;
    },
    async snapshot() {
      const [c,h,b,k]=await Promise.all([readPixels(device,color,...size),readPixels(device,height,...size,undefined,[0,0],2),
        readPixels(device,body,...size,undefined,[0,0],8),knife.read()]);
      return {color:c,height:h,body:b,blade:k};
    },
    addStarterColors(mode) {
      if (log.length) return;
      remember(mode);
      for (const dab of starterPaint) {
        deposit(dab);
        log.push({...dab});
      }
      refresh();
    },
    clear(mode) {
      finish();
      if (log.length) remember(mode,undefined,log.slice());
      log.length=0; resetBoard();
      refresh();
    },
    dab(x,y,hex) {
      remember();
      const item = {x,y,color:hex};
      deposit(item); log.push(item); refresh();
    },
    begin(x,y,action) { stroke=log.length ? {path:[x,y],action,dragging:false} : null; },
    move(x,y,final=false) {
      if (!stroke || stroke.action!=='spread') return;
      const p=stroke.path, left=p.at(-2), top=p.at(-1), dx=x-left,dy=y-top;
      const distance=Math.hypot(dx,dy);
      if (distance<(final && stroke.dragging ? 1 : 3)) return;
      if (!stroke.dragging) {
        remember('knife','spread'); stroke.dragging=true; log.push({knife:'spread',path:p});
      }
      const start=p.length, steps=Math.ceil(distance/4);
      for (let i=1;i<=steps;i++) p.push(Math.round(left+dx*i/steps),Math.round(top+dy*i/steps));
      knife.spread(p,start); refresh();
    },
    end(commit=true) {
      const tapped=commit && stroke && !stroke.dragging;
      if (tapped) {
        const [x,y]=stroke.path;
        const scoop=stroke.action==='scoop';
        remember('knife',stroke.action);
        if (scoop) knife.scoop(x,y); else knife.press(x,y);
        log.push({knife:scoop?'scoop':'drop',x,y});
      }
      finish(); refresh();
      return tapped;
    },
    inspectBlade:knife.inspect,
    wipe(knifeAction) {
      finish();
      if (log.length && log.at(-1).knife!=='wipe') { remember('knife',knifeAction); log.push({knife:'wipe'}); }
      knife.wipe();
    },
    async pick(x,y) {
      const buffer = artBuffer(device,{size:4,usage:GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ});
      try {
        const enc = device.createCommandEncoder();
        enc.copyTextureToBuffer({texture:color,origin:[x,y]},{buffer},[1,1]);
        device.queue.submit([enc.finish()]);
        await buffer.mapAsync(GPUMapMode.READ);
        const [r,g,b,a] = new Uint8Array(buffer.getMappedRange());
        if (closed || a === 0) return null;
        return '#' + [r,g,b].map(v=>Math.min(255,Math.round(255*v/a)).toString(16).padStart(2,'0')).join('');
      } finally { releaseArt(buffer); }
    },
    close() {
      if (closed) return;
      finish(); knife.destroy(); closed = true; cancelAnimationFrame(frame);
      context?.unconfigure(); releaseArt(params); releaseArt(color); releaseArt(height); releaseArt(body);
    }
  };
}
