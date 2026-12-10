import {artBuffer, releaseArt} from './artwork-memory.js?v=97';
// The palette knife exchanges a finite amount of pigment with the paint under its face.
import {wetShader} from './wet-paint.js?v=17';

const side = 41, batchSize = 32;
const shader = wetShader + `
struct Step { center: vec2i, direction: vec2f, action: u32, opaqueFilm: u32, carryMix: u32, travel: f32 };
struct Blade { pigmentMass: vec4f, tint: vec4f };
struct Pixel { color: vec4f, bodyOffset: vec3f, height: f32 };
@group(0) @binding(0) var<uniform> step: Step;
@group(0) @binding(1) var paint: texture_2d<f32>;
@group(0) @binding(2) var depth: texture_2d<f32>;
@group(0) @binding(3) var<storage,read_write> blade: Blade;
@group(0) @binding(4) var<storage,read_write> changedPixels: array<Pixel>;
@group(0) @binding(5) var<storage,read> outputPixels: array<Pixel>;
@group(0) @binding(6) var bodyOffsets: texture_2d<f32>;
var<workgroup> initial: Blade;
var<workgroup> lifted: array<vec4f,64>;
var<workgroup> weights: array<f32,64>;
var<workgroup> toLay: vec4f;
// Below this amount the blade has scraped the palette bare.
const minimumFilm = 0.008;
const span = ${side}u;
fn offset(i: u32) -> vec2i { return vec2i(vec2u(i%span,i/span))-vec2i(i32(span/2u)); }
fn valid(p: vec2i) -> bool {
  return all(p>=vec2i(0)) && all(p<vec2i(textureDimensions(paint)));
}
// The broad face shares a single pool. Each pass folds paint toward its leading edge.
fn contact(off: vec2i, h: f32, scoop: bool, scrape: bool) -> vec2f {
  let face=vec2f(0.8,-0.6);
  let d=vec2f(off)-face*3.0;
  let local=vec2f(dot(d,face),dot(d,vec2f(0.6,0.8)));
  let radii=select(vec2f(15,9),vec2f(11,7),scrape);
  let r=length(local/radii);
  let mask=1.-smoothstep(0.70,1.,r);
  let forward=clamp(dot(d,step.direction)/14.,-1.,1.);
  if (scoop) { return vec2f(min(h*0.63,0.85)*mask,0.); }
  if (scrape) { return vec2f(0.,mask); }
  if (step.action==3u) {
    // Take mobile paint from the pile and leave its thin film on the palette.
    let mobile=max(0.,h-2.*minimumFilm);
    let take=mobile*(1.-exp(-0.15*step.travel))*mask*(0.85+0.15*forward);
    // The blade can lay paint across bare palette without picking up its gray.
    return vec2f(take,mask*(1.-0.25*forward));
  }
  let take=min(0.65,h*0.50)*mask*(0.8-0.2*forward);
  let receive=mask*(0.09+min(1.,h*2.0))*(1.+0.65*forward);
  return vec2f(take,receive);
}
@compute @workgroup_size(64)
fn work(@builtin(local_invocation_index) lane:u32) {
  if (lane==0u) { initial=blade; }
  workgroupBarrier();
  let loaded=initial.tint.a>0.75;
  let scoop=(step.action==0u && !loaded) || step.action==4u;
  let scrape=step.action<=1u && loaded;
  let spread=step.action==3u;
  let fold=step.action==2u;
  var pigment=vec4f(0); var weight=0.;
  for (var i=lane;i<span*span;i+=64u) {
    let off=offset(i); let p=step.center+off;
    if (!valid(p)) { continue; }
    let rgba=textureLoad(paint,p,0); let h=textureLoad(depth,p,0).r;
    let c=contact(off,h,scoop,scrape);
    let bulk=toPigment(rgba.rgb/max(rgba.a,0.00001))+textureLoad(bodyOffsets,p,0).rgb;
    pigment+=vec4f(bulk,1.)*c.x;
    weight+=c.y;
  }
  lifted[lane]=pigment; weights[lane]=weight;
  workgroupBarrier();
  for (var stride=32u;stride>0u;stride/=2u) {
    if (lane<stride) {
      lifted[lane]+=lifted[lane+stride];
      weights[lane]+=weights[lane+stride];
    }
    workgroupBarrier();
  }
  let takesPaint=lifted[0].a>0.001;
  let editsPaint=((scoop || fold || spread) && takesPaint) || scrape || (spread && loaded);
  if (lane==0u) {
    toLay=vec4f(0);
    if (editsPaint) {
      var pool=initial.pigmentMass;
      if (!scrape) { pool+=lifted[0]; }
      if (!scoop) {
        // A scraped or rubbed blade keeps a film until the artist wipes it.
        var retained=min(9.,pool.a*0.055);
        if (fold && step.carryMix!=0u) {
          // Work the pile with the blade face; keep a scoop of the mixture for the next spot.
          retained=min(60., initial.pigmentMass.a + lifted[0].a*0.28);
        }
        if (spread) {
          // Release the load over distance. Leave a little on the blade for the lift.
          let reserve=min(6.,pool.a*0.3);
          retained=reserve+(pool.a-reserve)*exp(-step.travel/28.);
        }
        let film=retained/max(pool.a,0.00001);
        toLay=pool*(1.-film);
        pool*=film;
      }
      blade.pigmentMass=pool;
      blade.tint=vec4f(fromPigment(pool.rgb/max(pool.a,0.00001)),select(0.5,1.,scoop || ((spread || (fold && step.carryMix!=0u)) && pool.a>=1.)));
    }
  }
  workgroupBarrier();
  for (var i=lane;i<span*span;i+=64u) {
    let off=offset(i); let p=step.center+off;
    if (!valid(p)) { continue; }
    let rgba=textureLoad(paint,p,0); let h=textureLoad(depth,p,0).r;
    let oldOffset=textureLoad(bodyOffsets,p,0).rgb;
    var result=Pixel(rgba,oldOffset,h);
    if (editsPaint) {
      let c=contact(off,h,scoop,scrape);
      let kept=max(0.,h-c.x);
      let incoming=toLay*(c.y/max(weights[0],0.00001));
      if (c.x+incoming.a>0.000001) {
        let mass=kept+incoming.a;
        let surface=toPigment(rgba.rgb/max(rgba.a,0.00001));
        let mixed=((surface+oldOffset)*kept+incoming.rgb)/max(mass,0.00001);
        // A fresh scrape lies on top. Folding exposes the colors through its depth.
        var visible=mixed;
        if (scrape && rgba.a>0. && incoming.a>0.) {
          visible=mix(surface,incoming.rgb/incoming.a,clamp(incoming.a*1.3,0.,1.));
        } else if (rgba.a>0.) {
          visible=mix(surface,mixed,min(1.,(c.x+incoming.a)*1.7/max(h,0.001)));
        }
        let rgb=fromPigment(visible);
        if (step.opaqueFilm!=0u) {
          // Height controls how much the blade can move. Even a thin film keeps its pigment color.
          if (mass>=select(minimumFilm,0.002,spread)) {
            let stored=round(rgb*255.)/255.;
            result=Pixel(vec4f(stored,1.),mixed-toPigment(stored),mass);
          } else if (!spread || rgba.a==0.) {
            result=Pixel(vec4f(0),vec3f(0),0.);
          }
        } else {
          // Reproduce the translucent deposits recorded by the Stage 76 knife.
          let a=clamp(min(rgba.a,kept*1.6)+incoming.a*1.6,0.,1.);
          result=Pixel(vec4f(rgb*a,a),mixed-toPigment(rgb),mass);
        }
      }
    }
    changedPixels[i]=result;
  }
}
struct Spot { @location(0) color: vec4f, @location(1) height: f32, @location(2) bodyOffset: vec4f };
@fragment fn stamp(@builtin(position) pixel: vec4f) -> Spot {
  let uv=vec2u(vec2i(pixel.xy)-step.center+vec2i(i32(span/2u)));
  let c=outputPixels[uv.y*span+uv.x];
  return Spot(c.color,c.height,vec4f(c.bodyOffset,0));
}
`;

export async function createMixerKnife(device, fullScreen, colorView, heightView, bodyView, size) {
  const module=device.createShaderModule({code:shader});
  const [work,stamp]=await Promise.all([
    device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'work'}}),
    device.createRenderPipelineAsync({layout:'auto',vertex:fullScreen,fragment:{module,entryPoint:'stamp',
      targets:[{format:'rgba8unorm'},{format:'r16float'},{format:'rgba16float'}]}})
  ]);
  const blade=artBuffer(device,{size:32,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});
  const patch=artBuffer(device,{size:side*side*32,usage:GPUBufferUsage.STORAGE});
  const stride=Math.max(32,device.limits.minUniformBufferOffsetAlignment);
  const commands=artBuffer(device,{size:stride*batchSize,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
  const groups=Array.from({length:batchSize},(_,i)=>{
    const uniform={binding:0,resource:{buffer:commands,offset:i*stride,size:32}};
    return [
      device.createBindGroup({layout:work.getBindGroupLayout(0),entries:[uniform,{binding:1,resource:colorView},
        {binding:2,resource:heightView},{binding:6,resource:bodyView},{binding:3,resource:{buffer:blade}},{binding:4,resource:{buffer:patch}}]}),
      device.createBindGroup({layout:stamp.getBindGroupLayout(0),entries:[uniform,{binding:5,resource:{buffer:patch}}]})
    ];
  });
  function apply(steps,opaqueFilm,carryMix=false) {
    for (let start=0;start<steps.length;start+=batchSize) {
      const batch=steps.slice(start,start+batchSize), bytes=new ArrayBuffer(stride*batch.length);
      const ints=new Int32Array(bytes),floats=new Float32Array(bytes);
      const enc=device.createCommandEncoder();
      batch.forEach(([x,y,dx,dy,action],i)=>{
        const word=i*stride/4, length=Math.hypot(dx,dy)||1;
        ints.set([x,y],word); floats.set([dx/length,dy/length],word+2); ints[word+4]=action; ints[word+5]=Number(opaqueFilm); ints[word+6]=Number(carryMix); floats[word+7]=Math.hypot(dx,dy);
        const compute=enc.beginComputePass();
        compute.setPipeline(work); compute.setBindGroup(0,groups[i][0]); compute.dispatchWorkgroups(1); compute.end();
        const pass=enc.beginRenderPass({colorAttachments:[colorView,heightView,bodyView].map(view=>({view,loadOp:'load',storeOp:'store'}))});
        const r=(side-1)/2,left=Math.max(0,x-r),top=Math.max(0,y-r);
        pass.setScissorRect(left,top,Math.min(size[0],x+r+1)-left,Math.min(size[1],y+r+1)-top);
        pass.setPipeline(stamp); pass.setBindGroup(0,groups[i][1]); pass.draw(3); pass.end();
      });
      device.queue.writeBuffer(commands,0,bytes); device.queue.submit([enc.finish()]);
    }
  }
  function tap(x,y,opaqueFilm=true) { apply([[x,y,0,0,0]],opaqueFilm); }
  function press(x,y,opaqueFilm=true) { apply([[x,y,0,0,1]],opaqueFilm); }
  function drag(path,from,action,opaqueFilm,carryMix) {
    const steps=[];
    for (let i=from;i<path.length;i+=2) steps.push([path[i],path[i+1],path[i]-path[i-2],path[i+1]-path[i-1],action]);
    apply(steps,opaqueFilm,carryMix);
  }
  return {tap,press,
    fold(path,from,opaqueFilm,carryMix) { drag(path,from,2,opaqueFilm,carryMix); },
    spread(path,from=2) { drag(path,from,3,true,false); },
    scoop(x,y) { apply([[x,y,0,0,4]],true); },
    wipe() { device.queue.writeBuffer(blade,0,new Float32Array(8)); },
    read:readBlade,
    restore(bytes) { device.queue.writeBuffer(blade,0,bytes); },
    async inspect() {
      const data=await readBlade();
      const [r,g,b,state]=new Float32Array(data.buffer,16,4);
      const color=state ? '#'+[r,g,b].map(v=>Math.round(255*v).toString(16).padStart(2,'0')).join('') : null;
      return {color,loaded:state>0.75};
    },
    destroy() { releaseArt(commands); releaseArt(patch); releaseArt(blade); }
  };
  async function readBlade() {
    const read=artBuffer(device,{size:32,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ});
    try {
      const enc=device.createCommandEncoder(); enc.copyBufferToBuffer(blade,0,read,0,32); device.queue.submit([enc.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      return new Uint8Array(read.getMappedRange()).slice();
    } finally { releaseArt(read); }
  }
}
