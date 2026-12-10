import {artTexture, artBuffer, releaseArt} from './artwork-memory.js?v=97';
import {tileSide,tileSpan,tileX,tileY,paddedTiles,activeTiles,wetEdges,evaporationRate} from './wash-field.js?v=95';

const solver = `
struct Params { gravity:vec2f, size:vec2u, paper:i32, drying:f32, columns:vec2i };
@group(0) @binding(0) var prev: texture_2d_array<u32>;
@group(0) @binding(1) var next: texture_storage_2d_array<rgba16uint,write>;
@group(0) @binding(2) var grain: texture_2d_array<f32>;
@group(0) @binding(3) var<storage,read> origins:array<vec2u>;
@group(0) @binding(4) var<uniform> p:Params;
struct Cell { ink:vec4f, w:f32 };
fn loadCell(pos:vec2i,z:i32)->Cell {
  let u=textureLoad(prev,pos+vec2i(1),z,0);
  let water=(u.x>>12u)|((u.y>>12u)<<4u)|((u.z>>12u)<<8u);
  return Cell(vec4f(u & vec4u(4095u))/4095.,f32(water)/4095.);
}
fn packCell(ink:vec4f,water:f32)->vec4u {
  let w=u32(round(clamp(water,0.,1.)*4095.));
  return vec4u(round(clamp(ink,vec4f(0),vec4f(1))*4095.)) |
    vec4u((w&15u)<<12u,(w&240u)<<8u,(w&3840u)<<4u,0);
}
fn hash(n:f32)->f32 { return fract(sin(n*23.461+4.57)*1536.379); }
fn noise(n:f32)->f32 {
  let a=floor(n);
  return mix(hash(a),hash(a+1.),smoothstep(0.,1.,fract(n)));
}
fn channel(pos:vec2i)->f32 {
  let g=p.gravity/max(.001,length(p.gravity));
  let across=dot(vec2f(pos),vec2f(-g.y,g.x));
  let along=dot(vec2f(pos),g);
  return noise(across*.16+.7*noise(along*.037))*.66+noise(across*.069)*.34;
}
// Each shared face evaluates the same outgoing amounts at both ends. Water can
// cross dry paper. Paper capacity pins the front until an upstream pool feeds it.
fn transfer(donor:Cell,neighbor:Cell,dir:vec2f,wick:f32)->vec2f {
  let gradient=max(0.,donor.w-neighbor.w);
  let capillary=.13*gradient*mix(.34,1.,smoothstep(.0,.12,neighbor.w));
  let pull=max(0.,dot(p.gravity,dir));
  let gate=mix(.02,.50,wick);
  let breakthrough=smoothstep(gate,gate+.18,donor.w+min(.35,2.5*neighbor.w));
  let run=pull*mix(.012,.55,breakthrough)*mix(1.,.22,smoothstep(.25,.72,wick))*donor.w*(1.-.58*neighbor.w);
  let water=min(.55*donor.w,capillary+run);
  let carried=min(.57,water/max(.08,donor.w))*smoothstep(.006,.22,donor.w)*.90;
  return vec2f(water,carried);
}
@compute @workgroup_size(8,8) fn advance(@builtin(global_invocation_id) gid:vec3u) {
  let local=vec2i(gid.xy); let z=i32(gid.z);
  let world=vec2i(origins[gid.z])+local;
  if(world.x<p.columns.x || world.x>=p.columns.y || any(vec2u(world)>=p.size)) {textureStore(next,local,z,vec4u(0));return;}
  let a=loadCell(local,z); var water=a.w; var ink=a.ink;
  let stock=textureLoad(grain,(world*2)%vec2i(512),p.paper,0).b;
  let wick=channel(world);
  let dirs=array<vec2i,4>(vec2i(-1,0),vec2i(1,0),vec2i(0,-1),vec2i(0,1));
  for(var k=0;k<4;k++){
    let d=dirs[k]; let dest=world+d;
    if(dest.x<p.columns.x || dest.x>=p.columns.y || any(dest<vec2i(0))||any(vec2u(dest)>=p.size)){continue;}
    let b=loadCell(local+d,z);
    let outflow=transfer(a,b,vec2f(d),wick);
    let inflow=transfer(b,a,-vec2f(d),channel(dest));
    let blend=.13*smoothstep(.01,.30,min(a.w,b.w));
    water+=inflow.x-outflow.x;
    // A fresh pool pushes damp pigment further along the moisture gradient.
    // The factor peaks at intermediate wetness and vanishes in a saturated wash.
    let aDamp=smoothstep(.025,.17,a.w)*(1.-smoothstep(.33,.70,a.w));
    let bDamp=smoothstep(.025,.17,b.w)*(1.-smoothstep(.33,.70,b.w));
    let rimOut=.14*aDamp*max(0.,a.w-b.w)*(.55+.7*stock);
    let bStock=textureLoad(grain,(dest*2)%vec2i(512),p.paper,0).b;
    let rimIn=.14*bDamp*max(0.,b.w-a.w)*(.55+.7*bStock);
    ink+=b.ink*(inflow.y+rimIn)-a.ink*(outflow.y+rimOut)+(b.ink-a.ink)*blend;
  }
  let absorb=array<f32,4>(1.05,.80,.65,.95);
  water=max(0.,water-p.drying*absorb[p.paper]*(.72+.48*stock));
  // Pigment stays behind as the thin edge loses its last mobile water.
  textureStore(next,local,z,packCell(ink,water));
}`;

const display = `
struct Pose { size:vec2f, axis:vec2f, offset:vec2f };
@group(0) @binding(0) var pigment: texture_2d_array<u32>;
@group(0) @binding(1) var<uniform> pose:Pose;
@group(0) @binding(2) var<storage,read> regions:array<vec4f>;
struct Out { @builtin(position) pos:vec4f, @location(0) uv:vec2f, @location(1) @interpolate(flat) slice:u32 };
@vertex fn vertex(@builtin(vertex_index) i:u32,@builtin(instance_index) slice:u32)->Out {
  let uv=array<vec2f,6>(vec2f(0,0),vec2f(1,0),vec2f(0,1),vec2f(0,1),vec2f(1,0),vec2f(1,1))[i];
  let rect=regions[slice]; let x=rect.xy+uv*rect.zw;
  let placed=vec2f(pose.axis.x*x.x-pose.axis.y*x.y,pose.axis.y*x.x+pose.axis.x*x.y)+pose.offset;
  return Out(vec4f(placed/pose.size*vec2f(2,-2)+vec2f(-1,1),0,1),uv*rect.zw*.5,slice);
}
fn colorAt(cell:vec2i,slice:u32)->vec4f {
  return vec4f(textureLoad(pigment,clamp(cell,vec2i(0),vec2i(63)),i32(slice),0)&vec4u(4095u))/4095.;
}
@fragment fn fragment(v:Out)->@location(0) vec4f {
  let xy=v.uv-.5; let cell=vec2i(floor(xy)); let f=fract(xy);
  return mix(mix(colorAt(cell,v.slice),colorAt(cell+vec2i(1,0),v.slice),f.x),
             mix(colorAt(cell+vec2i(0,1),v.slice),colorAt(cell+vec2i(1),v.slice),f.x),f.y);
}`;

const perBatch=16;
export function createWashRenderer(device,size,colors,paper) {
  const usage=GPUTextureUsage,buf=GPUBufferUsage;
  const uniform=bytes=>artBuffer(device,{size:bytes,usage:buf.UNIFORM|buf.COPY_DST});
  const mod=code=>device.createShaderModule({code});
  const module=mod(display);
  const brush=device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vertex'},
    fragment:{module,entryPoint:'fragment',targets:[{format:'rgba8unorm',blend:{
      color:{srcFactor:'one',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}}}]}});
  const pigment=artTexture(device,{size:[tileSide,tileSide,perBatch],format:'rgba16uint',usage:usage.COPY_DST|usage.TEXTURE_BINDING});
  const pose=uniform(32);
  const regions=artBuffer(device,{size:perBatch*16,usage:buf.STORAGE|buf.COPY_DST});
  const group=device.createBindGroup({layout:brush.getBindGroupLayout(0),entries:[
    {binding:0,resource:pigment.createView({dimension:'2d-array'})},{binding:1,resource:{buffer:pose}},{binding:2,resource:{buffer:regions}}]});
  const bases=new Map();
  let owner=null,slot=-1,compute;
  function clear(index) {
    if(index!==undefined && index!==slot) return;
    for(const t of bases.values()) releaseArt(t);
    bases.clear(); owner=null; slot=-1;
  }
  function draw(edit,index,t,keys,remember) {
    if(remember && (owner!==edit.group || index!==slot)) {clear();owner=edit.group;slot=index;}
    const dest=colors[index],view=dest.createView();
    const list=Array.from(keys);
    device.queue.writeBuffer(pose,0,new Float32Array([...size,t?.a??1,t?.b??0,t?.tx??0,t?.ty??0,0,0]));
    for(let offset=0;offset<list.length;offset+=perBatch) {
      const batch=list.slice(offset,offset+perBatch),rects=[];
      const encoder=device.createCommandEncoder();
      let count=0;
      for(const key of batch) {
        const x=tileX(key)*tileSpan,y=tileY(key)*tileSpan,w=Math.min(tileSpan,size[0]-x),h=Math.min(tileSpan,size[1]-y);
        if(w<=0 || h<=0) continue;
        device.queue.writeTexture({texture:pigment,origin:[0,0,count++]},edit.tiles.get(key),{bytesPerRow:tileSide*8},[tileSide,tileSide]);
        rects.push(x,y,w,h);
        if(remember) {
          const copy=bases.get(key);
          if(copy) encoder.copyTextureToTexture({texture:copy},{texture:dest,origin:[x,y]},[w,h]);
          else {
            const base=artTexture(device,{size:[w,h],format:'rgba8unorm',usage:usage.COPY_SRC|usage.COPY_DST});
            encoder.copyTextureToTexture({texture:dest,origin:[x,y]},{texture:base},[w,h]);
            bases.set(key,base);
          }
        }
      }
      if(!count) continue;
      device.queue.writeBuffer(regions,0,new Float32Array(rects));
      const pass=encoder.beginRenderPass({colorAttachments:[{view,loadOp:'load',storeOp:'store'}]});
      if (edit.panelRange) pass.setScissorRect(edit.panelRange[0],0,edit.panelRange[1]-edit.panelRange[0],size[1]);
      pass.setPipeline(brush);pass.setBindGroup(0,group);pass.draw(6,count);pass.end();
      device.queue.submit([encoder.finish()]);
    }
  }
  async function step(field,gravity,stock,speed,valid,elapsed=55) {
    const keys=activeTiles(field),changed=new Map();
    if(!keys.length) return changed;
    compute??=device.createComputePipelineAsync({layout:'auto',compute:{module:mod(solver),entryPoint:'advance'}});
    const pipeline=await compute;
    if(!valid()) return null;
    paper.generate(stock);
    const side=tileSide+2, n=Math.min(perBatch,keys.length);
    const src=artTexture(device,{size:[side,side,n],format:'rgba16uint',usage:usage.COPY_DST|usage.TEXTURE_BINDING});
    const dst=artTexture(device,{size:[tileSide,tileSide,n],format:'rgba16uint',usage:usage.STORAGE_BINDING|usage.COPY_SRC});
    const origins=artBuffer(device,{size:n*8,usage:buf.STORAGE|buf.COPY_DST});
    const params=uniform(32),byteSize=tileSide*tileSide*8;
    const read=artBuffer(device,{size:n*byteSize,usage:buf.MAP_READ|buf.COPY_DST});
    try{
      const raw=new ArrayBuffer(32),f=new Float32Array(raw),u=new Uint32Array(raw);
      f.set(gravity);u.set([Math.ceil(size[0]/2),Math.ceil(size[1]/2),stock],2);
      const range=field.owner?.panelRange;
      u.set([Math.floor((range?.[0] ?? 0)/2),Math.ceil((range?.[1] ?? size[0])/2)],6);
      f[5]=evaporationRate(speed)*elapsed;
      device.queue.writeBuffer(params,0,raw);
      const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
        {binding:0,resource:src.createView({dimension:'2d-array'})},{binding:1,resource:dst.createView({dimension:'2d-array'})},
        {binding:2,resource:paper.view},{binding:3,resource:{buffer:origins}},{binding:4,resource:{buffer:params}}]});
      for(let off=0;off<keys.length;off+=n) {
        if(!valid()) return null;
        const batch=keys.slice(off,off+n),count=batch.length;
        device.queue.writeTexture({texture:src},paddedTiles(field.tiles,batch),{bytesPerRow:side*8,rowsPerImage:side},[side,side,count]);
        device.queue.writeBuffer(origins,0,new Uint32Array(batch.flatMap(k=>[tileX(k)*tileSide,tileY(k)*tileSide])));
        const encoder=device.createCommandEncoder(),pass=encoder.beginComputePass();
        pass.setPipeline(pipeline);pass.setBindGroup(0,group);pass.dispatchWorkgroups(tileSide/8,tileSide/8,count);pass.end();
        encoder.copyTextureToBuffer({texture:dst},{buffer:read,bytesPerRow:tileSide*8,rowsPerImage:tileSide},[tileSide,tileSide,count]);
        device.queue.submit([encoder.finish()]);
        await read.mapAsync(GPUMapMode.READ,0,count*byteSize);
        if(!valid()) return null;
        const mapped=read.getMappedRange(0,count*byteSize);
        for(let i=0;i<count;i++){
          const tile=new Uint16Array(mapped,i*byteSize,byteSize/2);
          const flags=wetEdges(tile);
          if(flags || field.wet.has(batch[i]) || (!field.tiles.has(batch[i]) && tile.some(v=>v!==0)))
            changed.set(batch[i],{tile:tile.slice(),flags});
        }
        read.unmap();
      }
      return changed;
    } finally {releaseArt(src);releaseArt(dst);releaseArt(params);releaseArt(origins);releaseArt(read);}
  }
  return {draw,step,clear};
}
