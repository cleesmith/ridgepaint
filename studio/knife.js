import {artTexture, artBuffer, releaseArt} from './artwork-memory.js?v=97';
import {impastoShader,flowTiles,mapBounds} from './impasto.js?v=46';
import {wetShader} from './wet-paint.js?v=17';
import {brushTip} from './brush-tip.js?v=84';

// Each step reads the active layer, writes a small patch, then copies the patch back.
// Trace pigment and thickness through the same continuous blade movement.
const knifeShader = `
${brushTip}
${wetShader}
@group(0) @binding(4) var<uniform> ink: BrushPaint;
@group(0) @binding(5) var paperSurface: texture_2d_array<f32>;
struct Step {
  origin: vec2f,
  center: vec2f,
  delta: vec2f,
  radius: f32,
  alphaLocked: f32,
  tip: vec4f, // radii and axis in sheet coordinates
  deposit: f32,
  pressure: f32,
  wet: f32,
  carryPaint: f32, // 0 original, 1 forward carry, 2 softened ridges
};
@group(0) @binding(0) var pigment: texture_2d<f32>;
@group(0) @binding(1) var heightField: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> steps: array<Step>;
@group(0) @binding(3) var paintSampler: sampler;
struct PatchVertex {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(flat) stepIndex: u32,
};
@vertex fn cover(@builtin(vertex_index) i: u32, @builtin(instance_index) index: u32) -> PatchVertex {
  let corners = array<vec2f,3>(vec2f(-1,-1), vec2f(3,-1), vec2f(-1,3));
  return PatchVertex(vec4f(corners[i],0,1), index);
}
struct Transfer {
  @location(0) color: vec4f,
  @location(1) height: f32,
};
${impastoShader}
// The back spreads a continuous raised film. The cutting edge lays down a
// narrow roll that skips the hollows in a lightly touched mountain face.
fn bladeGrain(p: vec2f) -> f32 {
  let base=vec2u(max(floor(p),vec2f(0)));
  let f=fract(p);
  let t=f*f*(3.0-2.0*f);
  return mix(mix(pastelNoise(base),pastelNoise(base+vec2u(1,0)),t.x),
             mix(pastelNoise(base+vec2u(0,1)),pastelNoise(base+vec2u(1,1)),t.x),t.y);
}
fn bladeRim(local:vec2f,flex:bool,bendStrength:f32) -> f32 {
  let bend=select(0.0,bendStrength*(1.0-local.x*local.x),flex);
  let y=local.y-bend;
  // The #10 has a straight cutting edge and a clipped nose; the flexible
  // knife has a pointed leaf-shaped face and bows away from the stroke.
  let angular=max(max(abs(local.x),abs(y)),(-local.x+0.40*y)/1.12);
  let leaf=max(abs(local.x),length(vec2f(local.x,y/max(0.18,0.76+0.34*local.x))));
  return select(angular,leaf,flex);
}
@fragment fn layBlade(v: PatchVertex) -> Transfer {
  let step=steps[v.stepIndex];
  let pixel=v.pos.xy+step.origin;
  let pos=vec2i(pixel);
  let here=paintAt(pos);
  let axis=step.tip.zw;
  let side=vec2f(-axis.y,axis.x);
  let relative=pixel-step.center;
  let local=vec2f(dot(relative,axis),dot(relative,side))/step.tip.xy;
  let p=step.pressure;
  let flex=ink.flexibleBlade>0.5;
  let edge=ink.bladeEdge>0.5;
  let travel=dot(step.delta,side)/max(0.001,length(step.delta));
  let alongStep=vec2f(dot(step.delta,axis),dot(step.delta,side))/step.tip.xy;
  let aa=clamp(max(length(dpdx(local)),length(dpdy(local)))*0.5,0.01,0.38);
  var face=0.0;
  // Integrate contact during travel so consecutive imprints form one moving face.
  for (var i=0; i<4; i++) {
    let at=local+alongStep*((f32(i)+0.5)*0.25);
    let rim=bladeRim(at,flex,0.22*p*travel);
    face+=0.25*(1.0-smoothstep(select(0.72,0.90,edge)-aa,1.0+aa,rim));
  }
  if (face<=0.0 || (step.alphaLocked>0.5 && here.color.a==0.0)) { return here; }

  if (step.wet<0.0) {
    let scrape=1.0-exp(-step.deposit*face*(0.40+1.7*p));
    return Transfer(here.color*(1.0-scrape),here.height*(1.0-scrape));
  }
  let sheet=max(originalPaperPoint(pixel),vec2f(0));
  let stock=textureLoad(paperSurface,vec2i(vec2u(sheet)%textureDimensions(paperSurface)),ink.stock,0);
  var grip=1.0;
  if (edge) {
    // A roll catches actual high spots in the existing impasto. Coarser
    // breakup and paper tooth also leave gaps when starting on flat paint.
    let end=vec2i(textureDimensions(heightField))-1;
    let offset=vec2i(round(side*clamp(step.tip.x*0.12,2.0,8.0)));
    let near=0.5*(textureLoad(heightField,clamp(pos+offset,vec2i(0),end),0).r+
                  textureLoad(heightField,clamp(pos-offset,vec2i(0),end),0).r);
    let ridge=clamp((here.height-near)*0.09,-0.14,0.14);
    let q=vec2f(sheet.x+0.57*sheet.y,sheet.y);
    let tooth=mix(0.5,stock.b,ink.toothStrength);
    let peaks=0.43*bladeGrain(q/vec2f(7.5,12.0))+0.22*bladeGrain(q/3.1)+0.23*tooth+0.12*stock.a+ridge;
    let threshold=0.63-0.57*p;
    grip=smoothstep(threshold-0.045,threshold+0.065,peaks);
  }
  let dose=step.deposit*face*grip;
  let cover=(1.0-exp(-dose*(3.8+2.8*p)))*ink.optics.x;
  let tint=materialColor(ink.rgb,local,axis);
  let locked=step.alphaLocked>0.5;
  let alpha=select(here.color.a+(1.0-here.color.a)*cover,here.color.a,locked);
  let rgb=here.color.rgb*(1.0-cover)+tint*cover*select(1.0,here.color.a,locked);
  let relief=select(1.65,2.7+1.3*grip,edge);
  return Transfer(vec4f(rgb,alpha),here.height+ink.thickness*dose*relief*select(1.0,here.color.a,locked));
}


@fragment fn pushPaint(v: PatchVertex) -> Transfer {
  let step = steps[v.stepIndex];
  let pixel = vec2f(vec2i(v.pos.xy)) + step.origin;
  let travel = length(step.delta);
  let tangent = step.delta / travel;
  let across = vec2f(-tangent.y, tangent.x);
  let relative = (pixel - (step.center + 0.5 * step.delta)) / step.radius;
  let along = dot(relative, tangent);
  let aspect = 1.18;
  let blade = length(vec2f(dot(relative, across), aspect * along));
  if (blade >= 1.0) {
    return Transfer(textureLoad(pigment, vec2i(pixel), 0), textureLoad(heightField, vec2i(pixel), 0).r);
  }

  // Follow each destination point back into the paint, fading the drag at the blade edges.
  let grip = 0.92;
  let pull = grip * (1.0 - smoothstep(0.0, 1.0, blade));
  let dimensions = vec2f(textureDimensions(pigment));
  let uv = (pixel + vec2f(0.5) - step.delta * pull) / dimensions;
  var color = textureSampleLevel(pigment, paintSampler, uv, 0.0);
  if (step.wet > 0.5) {
    // Unequal pickup across the blade leaves narrow ribbons of both parent paints.
    let lane = dot(relative, across) * step.radius;
    let striation = 0.5 + 0.5 * sin(1.31 * lane + 0.7 * sin(0.47 * lane));
    let reach = min(step.radius * 0.70, 3.6 * travel);
    let source = pixel - tangent * reach * pull;
    let end = vec2i(textureDimensions(pigment)) - vec2i(1);
    let carried = textureLoad(pigment, clamp(vec2i(floor(source + vec2f(0.5))), vec2i(0), end), 0);
    let here = textureLoad(pigment, vec2i(pixel), 0);
    if (here.a > 0.0 && carried.a > 0.0) {
      color = mixWet(here, carried, pull * mix(0.14, 0.86, striation));
    }
  }
  let height = textureSampleLevel(heightField, paintSampler, uv, 0.0).r;

  // The local area change thins a stretched ridge and leaves a low lip ahead of the blade.
  let stride = travel / step.radius;
  let area = 1.0 + 6.0 * grip * (1.0 - blade) * along * aspect * aspect * stride;
  let heightScale = clamp(area, 0.65, 1.0 + 0.33 * stride);
  let coverage = sqrt(sqrt(min(1.0, heightScale)));
  if (step.alphaLocked > 0.5) {
    let here = textureLoad(pigment, vec2i(pixel), 0);
    let relief = textureLoad(heightField, vec2i(pixel), 0).r;
    if (here.a == 0.0 || color.a == 0.0) { return Transfer(here, relief); }
    // Lay the carried pigment atop the existing coverage, retaining soft edges.
    let carried = color * coverage;
    let rgb = carried.rgb * here.a + here.rgb * (1.0 - carried.a);
    let movedHeight = mix(relief, height * heightScale, min(here.a, carried.a));
    return Transfer(vec4f(rgb, here.a), movedHeight);
  }
  return Transfer(color * coverage, height * heightScale);
}
@fragment fn thumbRub(v: PatchVertex) -> Transfer {
  let step = steps[v.stepIndex];
  let pixel = v.pos.xy + step.origin;
  let texel = vec2i(pixel);
  let here = textureLoad(pigment, texel, 0);
  let height = textureLoad(heightField, texel, 0).r;
  let tangent = step.delta / max(length(step.delta), 0.0001);
  let across = vec2f(-tangent.y, tangent.x);
  let axis = step.tip.zw;
  let offset = pixel - step.center;
  let local = vec2f(dot(offset,axis), dot(offset,vec2f(-axis.y,axis.x))) / step.tip.xy;
  let contact = 1.0 - smoothstep(0.10, 1.0, length(local));
  if (contact <= 0.0 || (step.alphaLocked > 0.5 && here.a == 0.0)) {
    return Transfer(here,height);
  }
  let medium = step.wet;
  let radius = min(step.tip.x, step.tip.y);
  let travel = min(length(step.delta),radius);
  // A dry thumb shifts the grain a little. Medium gathers from farther back
  // and spreads the pickup sideways as the thumb moves through it.
  let pull = min(radius*mix(0.16,0.90,medium), travel*mix(0.58,2.85,medium));
  let dimensions = vec2f(textureDimensions(pigment));
  let source = (pixel - tangent*pull*contact) / dimensions;
  let spread = max(0.6,radius*mix(0.035,0.22,medium))*contact / dimensions;
  let side = across*spread;
  let along = tangent*spread;
  var carried = 0.28*textureSampleLevel(pigment,paintSampler,source,0.0);
  carried += 0.16*textureSampleLevel(pigment,paintSampler,source+side,0.0);
  carried += 0.16*textureSampleLevel(pigment,paintSampler,source-side,0.0);
  carried += 0.12*textureSampleLevel(pigment,paintSampler,source+along,0.0);
  carried += 0.12*textureSampleLevel(pigment,paintSampler,source-along,0.0);
  carried += 0.08*textureSampleLevel(pigment,paintSampler,source+(side+along)*0.55,0.0);
  carried += 0.08*textureSampleLevel(pigment,paintSampler,source-(side+along)*0.55,0.0);
  let amount = contact*mix(0.40,0.94,medium)*(0.6 + 0.4*step.pressure)*
    smoothstep(0.0,0.12,travel/max(radius,0.001));
  // Layer colors are premultiplied, including samples straddling bare canvas.
  if (step.alphaLocked > 0.5) {
    if (carried.a == 0.0) { return Transfer(here,height); }
    let rgb = mix(here.rgb,carried.rgb*(here.a/carried.a),amount*carried.a);
    return Transfer(vec4f(rgb,here.a),height);
  }
  return Transfer(mix(here,carried,amount),height);
}
@fragment fn smudgePaint(v: PatchVertex) -> Transfer {
  let step = steps[v.stepIndex];
  let pixel = v.pos.xy + step.origin;
  let offset = pixel - step.center;
  let axis = step.tip.zw;
  let local = vec2f(dot(offset, axis), dot(offset, vec2f(-axis.y, axis.x))) / step.tip.xy;
  let paperPoint = originalPaperPoint(pixel);
  let contact = brushDab(Vertex(v.pos, local, step.deposit, step.pressure, paperPoint)).color.a;
  let edge = 1.0 - smoothstep(0.15, 1.18, max(abs(local.x), abs(local.y)));
  let amount = (1.0 - exp(-5.0 * contact)) * edge;
  let here = textureLoad(pigment, vec2i(pixel), 0);
  let height = textureLoad(heightField, vec2i(pixel), 0).r;
  if (amount <= 0.0) { return Transfer(here, height); }
  let reach = min(1.6, 0.75 * max(step.tip.x, step.tip.y) / max(length(step.delta), 0.001));
  let uv = (pixel - step.delta * reach) / vec2f(textureDimensions(pigment));
  let carried = textureSampleLevel(pigment, paintSampler, uv, 0.0);
  let carriedHeight = textureSampleLevel(heightField, paintSampler, uv, 0.0).r;
  if (step.alphaLocked > 0.5) {
    if (here.a == 0.0 || carried.a == 0.0) { return Transfer(here, height); }
    let rgb = mix(here.rgb, carried.rgb * (here.a / carried.a), amount * carried.a);
    return Transfer(vec4f(rgb, here.a), mix(height, carriedHeight, amount * min(here.a, carried.a)));
  }
  return Transfer(mix(here, carried, amount), mix(height, carriedHeight, amount));
}`;

const batchSize = 128;
const wordsPerStep = 16;

function bristleStep(marks, at) {
  const x = marks[at], y = marks[at+1];
  return {x, y, dx:at ? x-marks[at-8] : 0, dy:at ? y-marks[at-7] : 0, radius:marks[at+2],
    minor:marks[at+3], axisX:marks[at+4], axisY:marks[at+5], deposit:marks[at+6], pressure:marks[at+7]};
}

export async function createKnife(device, size, colors, heights, ink, paper) {
  const module = device.createShaderModule({code: knifeShader});
  const params = artBuffer(device,{size: batchSize * wordsPerStep * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
  const sampler = device.createSampler({minFilter: 'linear', magFilter: 'linear'});
  async function makeProgram(entryPoint, extra, sample=true, writeMask=GPUColorWrite.ALL) {
    const pipeline = await device.createRenderPipelineAsync({
      layout:'auto', vertex:{module,entryPoint:'cover'},
      fragment:{module,entryPoint,targets:[{format:'rgba8unorm',writeMask},{format:'r16float',writeMask}]}
    });
    const groups = new WeakMap();
    return {pipeline, groupFor(texture, height) {
      if (!groups.has(texture)) groups.set(texture, device.createBindGroup({
        layout:pipeline.getBindGroupLayout(0), entries:[
          {binding:0, resource:texture.createView()}, {binding:1, resource:height.createView()},
          {binding:2, resource:{buffer:params}}, ...(sample ? [{binding:3, resource:sampler}] : []), ...extra
        ]}));
      return groups.get(texture);
    }};
  }
  const brushBindings=[{binding:4,resource:{buffer:ink}},{binding:5,resource:paper}];
  const [knife,rub,smudge,bristles,loaded,tilt]=await Promise.all([makeProgram('pushPaint',[]),makeProgram('thumbRub',[]),
    makeProgram('smudgePaint',brushBindings),makeProgram('wetBristles',brushBindings,false),makeProgram('loadedBristles',brushBindings,false),makeProgram('tiltPaint',[],false)]);
  const blade=await makeProgram('layBlade',brushBindings,false);
  const [carriedPaint, gather] = await Promise.all([
    makeProgram('paintWithPickup',brushBindings,false),
    makeProgram('gatherPigment',[],false,0)
  ]);
  const bundleCount = 24;
  function makeBristleLoad() {
    const buffers = Array.from({length:2},()=>artBuffer(device,{
      size:bundleCount*16,usage:GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST
    }));
    const pairs = buffers.map((buffer,i)=>{
      const input = {binding:0,resource:{buffer}};
      return {
        paint:device.createBindGroup({layout:carriedPaint.pipeline.getBindGroupLayout(1),entries:[input]}),
        pickup:device.createBindGroup({layout:gather.pipeline.getBindGroupLayout(1),
          entries:[input,{binding:1,resource:{buffer:buffers[1-i]}}]})
      };
    });
    return {buffers,pairs,index:0};
  }
  // A layer replay can run between pointer events. Keep it off the live brush.
  const activeLoad = makeBristleLoad(), replayLoad = makeBristleLoad();
  const emptyLoad = new Float32Array(bundleCount*4);
  let activeMarks = null;
  let patchSize = 0, patches = [], attachments = [];
  function fitPatches(length) {
    if (length <= patchSize) return;
    for (const texture of patches) releaseArt(texture);
    patchSize = 2 ** Math.ceil(Math.log2(Math.max(16, length)));
    patches = ['rgba8unorm', 'r16float'].map(format => artTexture(device,{
      size: [patchSize, patchSize], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC}));
    attachments = patches.map(texture => ({view: texture.createView(), loadOp: 'load', storeOp: 'store'}));
  }
  const artwork = {size, colors, heights};
  function push(stroke, start, transform, target = artwork, live = false) {
    const {size, colors, heights} = target;
    const dragging = stroke.action === 'smudge';
    const applyingKnife = stroke.tool==='paletteKnife';
    const brush = applyingKnife || dragging || stroke.load !== undefined;
    let load = null;
    if (stroke.carryPigment) {
      const continuing = start>0 && activeMarks===stroke.marks;
      load = live || continuing ? activeLoad : replayLoad;
      if (live) activeMarks = stroke.marks;
      if (start===0) {
        load.index=0;
        device.queue.writeBuffer(load.buffers[0],0,emptyLoad);
      }
    }
    const program = applyingKnife ? blade : stroke.rubMedium !== undefined ? rub : load ? carriedPaint : dragging ? smudge : stroke.loadedBristles ? loaded : brush ? bristles : knife;
    const stride = brush ? 8 : 1;
    const marks = stroke.marks;
    const first = dragging ? Math.max(8, start) : start;
    for (let offset = first; offset < marks.length; offset += batchSize * stride) {
      const count = Math.min(batchSize, (marks.length - offset) / stride);
      const data = new Float32Array(count * wordsPerStep);
      const regions = [];
      let largest = 0;
      for (let i = 0; i < count; i++) {
        const at = offset + i * stride;
        const mark = brush ? bristleStep(marks, at) : marks[at];
        let {x, y, dx, dy, radius, minor, axisX, axisY} = mark;
        if (dx === 0 && dy === 0 && stroke.load === undefined && !applyingKnife) continue;
        if (transform) {
          const {a, b, tx, ty} = transform;
          const scale = Math.hypot(a, b);
          x = tx + a * mark.x - b * mark.y;
          y = ty + b * mark.x + a * mark.y;
          dx = a * mark.dx - b * mark.dy;
          dy = b * mark.dx + a * mark.dy;
          radius *= scale;
          if (brush) {
            minor *= scale;
            axisX = (a * mark.axisX - b * mark.axisY) / scale;
            axisY = (b * mark.axisX + a * mark.axisY) / scale;
          }
        }
        const halo = stroke.loadedBristles ? 5 : stroke.piledRake ? 2 : 0;
        const spanX = brush ? halo + 1.18 * (Math.abs(axisX)*radius + Math.abs(axisY)*minor) : radius;
        const spanY = brush ? halo + 1.18 * (Math.abs(axisY)*radius + Math.abs(axisX)*minor) : radius;
        // Both endpoints of a paint transfer must fit in the same output patch.
        const carryReach = applyingKnife ? 1 : stroke.carryPaint ? Math.min(1, minor / Math.max(0.001, Math.hypot(dx,dy))) : 0;
        const sweepX = brush ? -dx * carryReach : dx, sweepY = brush ? -dy * carryReach : dy;
        const left = Math.max(stroke.panelRange?.[0] ?? 0, Math.floor(x + Math.min(0, sweepX) - spanX));
        const top = Math.max(0, Math.floor(y + Math.min(0, sweepY) - spanY));
        const right = Math.min(stroke.panelRange?.[1] ?? size[0], Math.ceil(x + Math.max(0, sweepX) + spanX) + 1);
        const bottom = Math.min(size[1], Math.ceil(y + Math.max(0, sweepY) + spanY) + 1);
        if (right <= left || bottom <= top) continue;
        const base = regions.length * wordsPerStep;
        data.set([left,top,x,y,dx,dy,radius,Number(Boolean(stroke.alphaLocked))], base);
        data[base+14] = stroke.rubMedium !== undefined ? stroke.rubMedium / 100 : Number(Boolean(stroke.wet));
        // The loaded blade uses this field for the fraction of paint scraped away.
        if (applyingKnife && stroke.action==='erase') data[base+14]=-1;
        data[base+15] = stroke.softenRidges ? 2 : Number(Boolean(stroke.carryPaint));
        if (brush) data.set([radius,minor,axisX,axisY,mark.deposit,mark.pressure], base+8);
        regions.push({origin: [left, top], size: [right-left, bottom-top]});
        largest = Math.max(largest, right-left, bottom-top);
      }
      if (!regions.length) continue;
      submit(program,stroke.layer,colors,heights,regions,data,largest,load);
    }
  }
  function submit(program,index,colors,heights,regions,data,largest,load) {
    fitPatches(load ? Math.max(bundleCount,largest) : largest);
    device.queue.writeBuffer(params, 0, data, 0, regions.length * wordsPerStep);
    const encoder = device.createCommandEncoder();
    for (const [i, region] of regions.entries()) {
      const pass = encoder.beginRenderPass({colorAttachments: attachments});
      pass.setPipeline(program.pipeline);
      pass.setBindGroup(0, program.groupFor(colors[index], heights[index]));
      if (load) pass.setBindGroup(1,load.pairs[load.index].paint);
      pass.setViewport(0, 0, region.size[0], region.size[1], 0, 1);
      pass.draw(3, 1, 0, i);
      if (load) {
        // One fragment per bundle samples the layer before the patch is copied
        // back. This draw only writes the next load, in the same render pass.
        pass.setPipeline(gather.pipeline);
        pass.setBindGroup(0,gather.groupFor(colors[index],heights[index]));
        pass.setBindGroup(1,load.pairs[load.index].pickup);
        pass.setViewport(0,0,bundleCount,1,0,1);
        pass.draw(3,1,0,i);
        load.index=1-load.index;
      }
      pass.end();
      encoder.copyTextureToTexture({texture: patches[0]}, {texture: colors[index], origin: region.origin}, region.size);
      encoder.copyTextureToTexture({texture: patches[1]}, {texture: heights[index], origin: region.origin}, region.size);
    }
    device.queue.submit([encoder.finish()]);
  }
  push.retain = marks => { if (marks!==activeMarks) activeMarks=null; };
  push.flow=function(stroke,start,transform) {
    const box=mapBounds(stroke.box,transform,size);
    if (stroke.panelRange) {
      box[0]=Math.max(box[0],stroke.panelRange[0]);
      box[2]=Math.min(box[2],stroke.panelRange[1]);
    }
    if(box[0]>=box[2] || box[1]>=box[3]) return;
    for(let at=start;at<stroke.marks.length;at+=2) {
      let gx=stroke.marks[at], gy=stroke.marks[at+1];
      if(transform) {
        const {a,b}=transform, scale=Math.hypot(a,b);
        [gx,gy]=[(a*gx-b*gy)/scale,(b*gx+a*gy)/scale];
      }
      // Four disjoint pair sweeps per tick. Alternate their order to avoid directional bias.
      for(let i=0;i<4;i++) {
        const phase=(i+(at/2)%4)%4, tiles=flowTiles(box,phase);
        for(let j=0;j<tiles.length;j+=batchSize) {
          const regions=tiles.slice(j,j+batchSize);
          const data=new Float32Array(regions.length*wordsPerStep);
          let largest=0;
          regions.forEach((r,k)=>{
            data.set([...r.origin,box[0],box[1],gx,gy,phase,Number(!!stroke.alphaLocked),box[2],box[3]],k*wordsPerStep);
            largest=Math.max(largest,...r.size);
          });
          submit(tilt,stroke.layer,colors,heights,regions,data,largest);
        }
      }
    }
  };
  return push;
}
