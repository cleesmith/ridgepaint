// Red and green store slope for lighting. Blue stores tooth height and alpha stores fine surface grain for dry media.
const paperShader = `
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
  let uv = fract(pixel / 512.0);
  let diagonal = fract(vec2f(uv.x + uv.y, uv.y - uv.x));
  return 2.0 * grain(uv, vec2u(34,31)) + 1.3 * grain(diagonal, vec2u(49,53))
       + 0.48 * grain(uv, vec2u(137,131));
}
@fragment fn makePaper(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let p = pos.xy;
  let slope = 0.5 * vec2f(tooth(p - vec2f(1,0)) - tooth(p + vec2f(1,0)),
                          tooth(p - vec2f(0,1)) - tooth(p + vec2f(0,1)));
  let encodedSlope = clamp(vec2f(0.5) + 0.5 * slope, vec2f(0), vec2f(1));
  return vec4f(encodedSlope, tooth(p) / 3.78, grainHash(vec2u(p)));
}`;

export async function createPaperGrain(device, fullScreen) {
  const pipeline = await device.createRenderPipelineAsync({
    layout: 'auto', vertex: fullScreen,
    fragment: {module: device.createShaderModule({code: paperShader}),
      entryPoint: 'makePaper', targets: [{format: 'rgba8unorm'}]}
  });
  const texture = device.createTexture({size: [512, 512], format: 'rgba8unorm',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING});
  const view = texture.createView();
  const encoder = device.createCommandEncoder();
  const pass = encoder.beginRenderPass({colorAttachments: [{view, loadOp: 'clear', storeOp: 'store',
    clearValue: {r: 0, g: 0, b: 0, a: 0}}]});
  pass.setPipeline(pipeline);
  pass.draw(3);
  pass.end();
  device.queue.submit([encoder.finish()]);
  return view;
}
