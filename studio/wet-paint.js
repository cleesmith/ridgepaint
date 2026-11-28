// A reversible artist-color approximation. Blue and yellow share a green component
// in mixing space. Restoring the display color keeps a pure daub unchanged.
export const wetShader = `
fn toPigment(rgb: vec3f) -> vec3f {
  let c = sqrt(clamp(rgb, vec3f(0), vec3f(1)));
  let blue = max(0.0, c.b - max(c.r, c.g));
  return vec3f(c.r, c.g + 0.78 * blue, c.b);
}
fn fromPigment(p: vec3f) -> vec3f {
  var g = p.g;
  if (p.b > p.r && g < p.b) {
    let offset = 0.78 * (p.b - p.r);
    if (g <= p.r + offset) { g -= offset; }
    else { g = (g - 0.78 * p.b) / 0.22; }
  }
  let c = clamp(vec3f(p.r, g, p.b), vec3f(0), vec3f(1));
  return c * c;
}
fn mixWet(a: vec4f, b: vec4f, t: f32) -> vec4f {
  let alpha = mix(a.a, b.a, t);
  if (a.a <= 0.0 || b.a <= 0.0) { return mix(a, b, t); }
  let weight = b.a * t / alpha;
  let pigment = mix(toPigment(a.rgb / a.a), toPigment(b.rgb / b.a), weight);
  return vec4f(fromPigment(pigment) * alpha, alpha);
}
`;
