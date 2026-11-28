// File keys are stable. The menu and shader use the same order.
const modes = [
  ['normal', 'Normal', 's'],
  ['multiply', 'Multiply', 'b * s'],
  ['darken', 'Darken', 'min(b, s)'],
  ['shade', 'Shade', 'shade(b, s)'],
  ['color-burn', 'Color Burn', 'colorBurn(b, s)'],
  ['linear-burn', 'Linear Burn', 'max(black, b + s - white)'],
  ['darker-color', 'Darker Color', 'select(b, s, dot(s, white) < dot(b, white))'],
  ['lighten', 'Lighten', 'max(b, s)'],
  ['screen', 'Screen', 'white - (white - b) * (white - s)'],
  ['color-dodge', 'Color Dodge', 'colorDodge(b, s)'],
  ['add', 'Add', 'min(white, b + s)'],
  ['lighter-color', 'Lighter Color', 'select(b, s, dot(s, white) > dot(b, white))'],
  ['overlay', 'Overlay', 'hardLight(s, b)'],
  ['soft-light', 'Soft Light', 'softLight(b, s)'],
  ['hard-light', 'Hard Light', 'hardLight(b, s)'],
  ['vivid-light', 'Vivid Light', 'select(colorDodge(b, 2.0 * s - white), colorBurn(b, 2.0 * s), s <= halfGray)'],
  ['linear-light', 'Linear Light', 'clamp(b + 2.0 * s - white, black, white)'],
  ['pin-light', 'Pin Light', 'select(max(b, 2.0 * s - white), min(b, 2.0 * s), s <= halfGray)'],
  ['hard-mix', 'Hard Mix', 'step(white, b + s)'],
  ['difference', 'Difference', 'abs(b - s)'],
  ['exclusion', 'Exclusion', 'b + s - 2.0 * b * s'],
  ['subtract', 'Subtract', 'max(black, b - s)'],
  ['divide', 'Divide', 'select(min(white, b / max(s, epsilon)), white, s == black)'],
  ['hue', 'Hue', 'setLum(setSat(s, saturation(b)), lum(b))'],
  ['saturation', 'Saturation', 'setLum(setSat(b, saturation(s)), lum(b))'],
  ['color', 'Color', 'setLum(s, lum(b))'],
  ['luminosity', 'Luminosity', 'setLum(b, lum(s))']
];

export const blendModes = modes.map(([key, label]) => ({key, label}));
export const modeIndex = new Map(blendModes.map(({key}, i) => [key, i]));

export const blendShader = `
const black = vec3f(0.0);
const white = vec3f(1.0);
const halfGray = vec3f(0.5);
const epsilon = vec3f(0.0000001);

fn lum(c: vec3f) -> f32 {
  return dot(c, vec3f(0.30, 0.59, 0.11));
}
fn saturation(c: vec3f) -> f32 {
  return max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
}
fn setSat(c: vec3f, value: f32) -> vec3f {
  let span = saturation(c);
  if (span == 0.0) { return black; }
  return (c - vec3f(min(c.r, min(c.g, c.b)))) * (value / span);
}
fn setLum(c: vec3f, value: f32) -> vec3f {
  let center = vec3f(value);
  let chroma = c - vec3f(lum(c));
  let shifted = center + chroma;
  let lo = min(shifted.r, min(shifted.g, shifted.b));
  let hi = max(shifted.r, max(shifted.g, shifted.b));
  var scale = 1.0;
  if (lo < 0.0) { scale = value / (value - lo); }
  if (hi > 1.0) { scale = min(scale, (1.0 - value) / (hi - value)); }
  return clamp(center + chroma * scale, black, white);
}
// RidgePaint's approximation of Shade limits backdrop brightness and keeps its hue.
fn shade(b: vec3f, s: vec3f) -> vec3f {
  let brightness = lum(b);
  if (brightness == 0.0) { return black; }
  return b * min(1.0, lum(s) / brightness);
}
fn colorBurn(b: vec3f, s: vec3f) -> vec3f {
  let burned = white - min(white, (white - b) / max(s, epsilon));
  return select(select(burned, black, s == black), white, b == white);
}
fn colorDodge(b: vec3f, s: vec3f) -> vec3f {
  let dodged = min(white, b / max(white - s, epsilon));
  return select(select(dodged, white, s == white), black, b == black);
}
fn hardLight(b: vec3f, s: vec3f) -> vec3f {
  return select(white - 2.0 * (white - b) * (white - s), 2.0 * b * s, s <= halfGray);
}
fn softLight(b: vec3f, s: vec3f) -> vec3f {
  let curve = select(sqrt(b), ((16.0 * b - vec3f(12.0)) * b + vec3f(4.0)) * b, b <= vec3f(0.25));
  let dark = b - (white - 2.0 * s) * b * (white - b);
  return select(b + (2.0 * s - white) * (curve - b), dark, s <= halfGray);
}
// b is the composited backdrop and s is the upper layer's straight RGB.
fn blendColor(b: vec3f, s: vec3f, mode: u32) -> vec3f {
  switch mode {
${modes.map(([, , expression], i) => `    case ${i}u: { return ${expression}; }`).join('\n')}
    default: { return s; }
  }
}
`;
