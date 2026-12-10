import {artTexture, artBuffer} from './artwork-memory.js?v=97';
// Red and green store slope for lighting. Blue stores tooth height and alpha stores fine surface grain for dry media.
export const paperTileSize = 512;
const paperShader = `
@group(0) @binding(0) var<uniform> stock: u32;
fn grainHash(cell: vec2u) -> f32 {
  var h = cell.x * 1597334677u + cell.y * 3812015801u + 13579u;
  h = (h ^ (h >> 16u)) * 2246822519u;
  h = h ^ (h >> 13u);
  return f32(h & 65535u) / 65535.0;
}
fn grain(uv: vec2f, cells: vec2u) -> f32 {
  let pos = uv * vec2f(cells);
  let cell = vec2u(floor(pos));
  let t = fract(pos);
  let u = t * t * (vec2f(3.0) - 2.0 * t);
  let a = grainHash(cell % cells);
  let b = grainHash((cell + vec2u(1,0)) % cells);
  let c = grainHash((cell + vec2u(0,1)) % cells);
  let d = grainHash((cell + vec2u(1,1)) % cells);
  return mix(mix(a,b,u.x), mix(c,d,u.x), u.y);
}
fn tooth(pixel: vec2f) -> f32 {
  let uv = fract(pixel / ${paperTileSize}.0);
  if (stock == 1u) {
    // Shallow, fine undulations of a compressed sheet.
    return 2.12 + 0.27 * (grain(uv, vec2u(66,73)) - 0.5)
                + 0.13 * (grain(uv, vec2u(137,131)) - 0.5);
  }
  if (stock == 2u) {
    // Alternating warp and weft, softened by a coat of gesso.
    let jitter = vec2f(grain(uv, vec2u(8,13)), grain(uv, vec2u(11,9))) - vec2f(0.5);
    let thread = uv * vec2f(40,48) + 0.30 * jitter;
    let crowns = vec2f(0.5) + 0.5 * cos(6.2831853 * thread);
    let crossing = cos(3.14159265 * thread);
    let over = 0.5 + 0.5 * crossing.x * crossing.y;
    return 0.64 + 2.35 * max(crowns.x * (0.56 + 0.44 * over), crowns.y * (1.0 - 0.44 * over))
                + 0.18 * grain(uv, vec2u(117,127));
  }
  let diagonal = fract(vec2f(uv.x + uv.y, uv.y - uv.x));
  return 2.0 * grain(uv, vec2u(34,31)) + 1.3 * grain(diagonal, vec2u(49,53))
       + 0.48 * grain(uv, vec2u(137,131));
}
@fragment fn makePaper(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  if (stock == 3u) { return vec4f(0.5, 0.5, 0.60, 0.60); }
  let p = pos.xy;
  let slope = 0.5 * vec2f(tooth(p - vec2f(1,0)) - tooth(p + vec2f(1,0)),
                          tooth(p - vec2f(0,1)) - tooth(p + vec2f(0,1)));
  let encodedSlope = clamp(vec2f(0.5) + 0.5 * slope, vec2f(0), vec2f(1));
  var detail = grainHash(vec2u(p));
  if (stock == 1u) { detail = 0.54 + 0.22 * (detail - 0.5); }
  if (stock == 2u) { detail = 0.50 + 0.40 * (detail - 0.5); }
  return vec4f(encodedSlope, tooth(p) / 3.78, detail);
}`;

export async function createPaperGrain(device, fullScreen) {
  const pipeline = await device.createRenderPipelineAsync({
    layout: 'auto', vertex: fullScreen,
    fragment: {module: device.createShaderModule({code: paperShader}),
      entryPoint: 'makePaper', targets: [{format: 'rgba8unorm'}]}
  });
  const texture = artTexture(device,{size: [paperTileSize, paperTileSize, 4], format: 'rgba8unorm',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING});
  const view = texture.createView({dimension:'2d-array'});
  const generated = new Set();
  const stock = artBuffer(device,{size: 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
  const group = device.createBindGroup({layout: pipeline.getBindGroupLayout(0),
    entries: [{binding: 0, resource: {buffer: stock}}]});
  return {view, generate(code) {
    if (generated.has(code)) return;
    const slice = texture.createView({dimension:'2d',baseArrayLayer:code,arrayLayerCount:1});
    device.queue.writeBuffer(stock, 0, new Uint32Array([code]));
    const encoder = device.createCommandEncoder();
    const pass = encoder.beginRenderPass({colorAttachments: [{view:slice, loadOp: 'clear', storeOp: 'store',
      clearValue: {r: 0, g: 0, b: 0, a: 0}}]});
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, group);
    pass.draw(3);
    pass.end();
    device.queue.submit([encoder.finish()]);
    generated.add(code);
  }};
}
