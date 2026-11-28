// Each step reads the active layer, writes a small patch, then copies the patch back.
// Trace pigment and thickness through the same continuous blade movement.
const knifeShader = `
struct Step {
  origin: vec2f,
  center: vec2f,
  delta: vec2f,
  radius: f32,
  alphaLocked: f32,
};
@group(0) @binding(0) var pigment: texture_2d<f32>;
@group(0) @binding(1) var heightField: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> steps: array<Step>;
@group(0) @binding(3) var paintSampler: sampler;
struct Vertex {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(flat) stepIndex: u32,
};
@vertex fn cover(@builtin(vertex_index) i: u32, @builtin(instance_index) index: u32) -> Vertex {
  let corners = array<vec2f,3>(vec2f(-1,-1), vec2f(3,-1), vec2f(-1,3));
  return Vertex(vec4f(corners[i],0,1), index);
}
struct Transfer {
  @location(0) color: vec4f,
  @location(1) height: f32,
};
@fragment fn pushPaint(v: Vertex) -> Transfer {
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
  let color = textureSampleLevel(pigment, paintSampler, uv, 0.0);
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
}`;

const batchSize = 128;
const wordsPerStep = 8;

export async function createKnife(device, size, colors, heights) {
  const module = device.createShaderModule({code: knifeShader});
  const pipeline = await device.createRenderPipelineAsync({
    layout: 'auto', vertex: {module, entryPoint: 'cover'},
    fragment: {module, entryPoint: 'pushPaint', targets: [{format: 'rgba8unorm'}, {format: 'r16float'}]}
  });
  const params = device.createBuffer({size: batchSize * wordsPerStep * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
  const sampler = device.createSampler({minFilter: 'linear', magFilter: 'linear'});
  const groups = new WeakMap();
  function groupFor(index) {
    const texture = colors[index];
    if (!groups.has(texture)) groups.set(texture, device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0), entries: [
      {binding: 0, resource: texture.createView()},
      {binding: 1, resource: heights[index].createView()},
      {binding: 2, resource: {buffer: params}},
      {binding: 3, resource: sampler}
    ]}));
    return groups.get(texture);
  }
  let patchSize = 0, patches = [], attachments = [];
  function fitPatches(length) {
    if (length <= patchSize) return;
    for (const texture of patches) texture.destroy();
    patchSize = 2 ** Math.ceil(Math.log2(Math.max(16, length)));
    patches = ['rgba8unorm', 'r16float'].map(format => device.createTexture({
      size: [patchSize, patchSize], format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC}));
    attachments = patches.map(texture => ({view: texture.createView(), loadOp: 'clear', storeOp: 'store',
      clearValue: {r: 0, g: 0, b: 0, a: 0}}));
  }
  return function push(stroke, start, transform) {
    for (let offset = start; offset < stroke.marks.length; offset += batchSize) {
      const moves = stroke.marks.slice(offset, offset + batchSize);
      const data = new Float32Array(moves.length * wordsPerStep);
      const regions = [];
      let largest = 0;
      for (const mark of moves) {
        let {x, y, dx, dy, radius} = mark;
        if (transform) {
          const {a, b, tx, ty} = transform;
          x = tx + a * mark.x - b * mark.y;
          y = ty + b * mark.x + a * mark.y;
          dx = a * mark.dx - b * mark.dy;
          dy = b * mark.dx + a * mark.dy;
          radius *= Math.hypot(a, b);
        }
        const left = Math.max(0, Math.floor(x + Math.min(0, dx) - radius));
        const top = Math.max(0, Math.floor(y + Math.min(0, dy) - radius));
        const right = Math.min(size[0], Math.ceil(x + Math.max(0, dx) + radius) + 1);
        const bottom = Math.min(size[1], Math.ceil(y + Math.max(0, dy) + radius) + 1);
        if (right <= left || bottom <= top) continue;
        data.set([left, top, x, y, dx, dy, radius, stroke.alphaLocked ? 1 : 0], regions.length * wordsPerStep);
        regions.push({origin: [left, top], size: [right-left, bottom-top]});
        largest = Math.max(largest, right-left, bottom-top);
      }
      if (!regions.length) continue;
      fitPatches(largest);
      device.queue.writeBuffer(params, 0, data, 0, regions.length * wordsPerStep);
      const encoder = device.createCommandEncoder();
      const index = stroke.layer;
      for (const [i, region] of regions.entries()) {
        const pass = encoder.beginRenderPass({colorAttachments: attachments});
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, groupFor(index));
        pass.setViewport(0, 0, region.size[0], region.size[1], 0, 1);
        pass.draw(3, 1, 0, i);
        pass.end();
        encoder.copyTextureToTexture({texture: patches[0]}, {texture: colors[index], origin: region.origin}, region.size);
        encoder.copyTextureToTexture({texture: patches[1]}, {texture: heights[index], origin: region.origin}, region.size);
      }
      device.queue.submit([encoder.finish()]);
    }
  };
}
