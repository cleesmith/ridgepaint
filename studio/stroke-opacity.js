import {artTexture, artBuffer, releaseArt} from './artwork-memory.js?v=97';
// Composite a stroke once even when its dabs overlap or arrive in separate frames.
// Tiles hold the original layer and the full-strength stroke, including relief.
const tileSize = 128;
const formats = ['rgba8unorm','r16float'];
const shader = `
@group(0) @binding(0) var beforeColor: texture_2d<f32>;
@group(0) @binding(1) var beforeHeight: texture_2d<f32>;
@group(0) @binding(2) var afterColor: texture_2d<f32>;
@group(0) @binding(3) var afterHeight: texture_2d<f32>;
@group(0) @binding(4) var<uniform> opacity: f32;
struct Result { @location(0) color: vec4f, @location(1) height: f32 };
@fragment fn fadeStroke(@builtin(position) position: vec4f) -> Result {
  let p = vec2i(position.xy) % vec2i(${tileSize});
  let color = mix(textureLoad(beforeColor,p,0),textureLoad(afterColor,p,0),opacity);
  let height = mix(textureLoad(beforeHeight,p,0).r,textureLoad(afterHeight,p,0).r,opacity);
  return Result(color,height);
}`;

// Include neighboring pigment sampled by the knife, smudge and wet bristles.
function affectedTiles(stroke,start,placement,width,height) {
  const tiles = new Set(), marks = stroke.marks, columns = Math.ceil(width/tileSize);
  const knife = stroke.tool==='knife', wet = stroke.load!==undefined || stroke.action==='smudge';
  const {a,b,tx,ty}=placement ?? {a:1,b:0,tx:0,ty:0}, scale=Math.hypot(a,b);
  for (let i=start; i<marks.length; i+=knife ? 1 : 8) {
    const x=knife ? marks[i].x : marks[i], y=knife ? marks[i].y : marks[i+1];
    const cx=a*x-b*y+tx, cy=b*x+a*y+ty;
    const radius=knife ? marks[i].radius + 3.6*Math.hypot(marks[i].dx,marks[i].dy)
      : (wet ? 3 : 1.18)*Math.hypot(marks[i+2],marks[i+3]);
    const sweep=stroke.tool==='paletteKnife' && i>=8 ? Math.hypot(x-marks[i-8],y-marks[i-7]) : 0;
    const pad=scale*(radius+sweep)+6;
    const left=Math.max(0,Math.floor((cx-pad)/tileSize)), top=Math.max(0,Math.floor((cy-pad)/tileSize));
    const right=Math.min(columns-1,Math.floor((cx+pad)/tileSize));
    const bottom=Math.min(Math.ceil(height/tileSize)-1,Math.floor((cy+pad)/tileSize));
    for (let row=top;row<=bottom;row++) {
      for (let col=left;col<=right;col++) tiles.add(row*columns+col);
    }
  }
  return tiles;
}

export async function createStrokeOpacity(device,vertex) {
  const pipeline=await device.createRenderPipelineAsync({layout:'auto',vertex,
    fragment:{module:device.createShaderModule({code:shader}),entryPoint:'fadeStroke',targets:formats.map(format=>({format}))}});
  return makeOpacityCache(device,pipeline);
}

function makeOpacityCache(device,pipeline) {
  const weight=artBuffer(device,{size:4,usage:GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
  let active=null;
  function disposeTiles(tiles) {
    for (const {before,after} of tiles.values()) for (const texture of [...before,...after]) releaseArt(texture);
  }
  function retain(marks) {
    if (active && active.marks!==marks) { disposeTiles(active.tiles); active=null; }
  }
  function makeTile(x,y,width,height) {
    const extent=[Math.min(tileSize,width-x),Math.min(tileSize,height-y)];
    const textures=[];
    try {
      for (const format of [...formats,...formats]) textures.push(artTexture(device,{format,size:extent,
        usage:GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC}));
      const entries=textures.map((t,binding)=>({binding,resource:t.createView()}));
      entries.push({binding:4,resource:{buffer:weight}});
      return {origin:[x,y],extent,before:textures.slice(0,2),after:textures.slice(2),
        group:device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries})};
    } catch(error) { for (const t of textures) releaseArt(t); throw error; }
  }
  function copy(encoder,layer,tile,pair,toTile) {
    for (let i=0;i<2;i++) {
      const patch={texture:pair[i]}, canvas={texture:layer[i],origin:tile.origin};
      encoder.copyTextureToTexture(toTile ? canvas : patch,toTile ? patch : canvas,tile.extent);
    }
  }
  function draw(stroke,start,placement,live,layer,attachments,paint) {
    const continuing=start>0 && active?.marks===stroke.marks && active.layer===layer[0];
    if (live && !continuing) retain(null);
    const tiles=continuing ? active.tiles : new Map();
    if (live) active={marks:stroke.marks,layer:layer[0],tiles};
    try {
      if (start>=stroke.marks.length) return;
      const {width,height}=layer[0], columns=Math.ceil(width/tileSize);
      const keys=affectedTiles(stroke,start,placement,width,height);
      if (!keys.size) return;
      const restore=device.createCommandEncoder();
      for (const key of keys) {
        let tile=tiles.get(key);
        if (tile) copy(restore,layer,tile,tile.after,false);
        else {
          tile=makeTile(key%columns*tileSize,Math.floor(key/columns)*tileSize,width,height);
          tiles.set(key,tile);
          copy(restore,layer,tile,tile.before,true);
        }
      }
      device.queue.submit([restore.finish()]);
      paint();
      const merge=device.createCommandEncoder();
      for (const key of keys) {
        const tile=tiles.get(key);
        copy(merge,layer,tile,tile.after,true);
      }
      device.queue.writeBuffer(weight,0,new Float32Array([stroke.brushOpacity/100]));
      const pass=merge.beginRenderPass({colorAttachments:attachments.map(view=>({view,loadOp:'load',storeOp:'store'}))});
      pass.setPipeline(pipeline);
      for (const key of keys) {
        const tile=tiles.get(key);
        pass.setScissorRect(...tile.origin,...tile.extent);
        pass.setBindGroup(0,tile.group);
        pass.draw(3);
      }
      pass.end();
      device.queue.submit([merge.finish()]);
    } finally {
      if (!live) {
        if (active?.tiles===tiles) active=null;
        disposeTiles(tiles);
      }
    }
  }
  return {draw,retain,fork:()=>makeOpacityCache(device,pipeline)};
}
