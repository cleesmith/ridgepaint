// The same tip supplies coverage for painting, erasing and smudging.
export const brushTip = `
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
  @location(1) deposit: f32,
  @location(2) pressure: f32,
  @location(3) paperPoint: vec2f,
};
struct BrushPaint {
  rgb: vec3f,
  thickness: f32,
  tufts: f32,
  airbrush: f32,
  graphite: f32,
  charcoal: f32,
  placement: vec4f,
  rakeTeeth: f32,
  piledRake: f32,
  bristleBody: f32,
  pixel: f32,
  optics: vec4f, // pigment coverage, metal, hue drift and lamp azimuth
};
struct PaintDab {
  @location(0) color: vec4f,
  @location(1) height: f32,
};
fn brushDab(vertex: Vertex) -> PaintDab {
  if (ink.pixel > 0.5) {
    let inside = all(vertex.local >= vec2f(-1)) && all(vertex.local < vec2f(1));
    return PaintDab(vec4f(ink.rgb,select(0.0,1.0,inside)),0.0);
  }
  if (ink.charcoal > 0.5) {
    let xy = vec2i(vertex.paperPoint) % vec2i(textureDimensions(paperSurface));
    let grain = textureLoad(paperSurface, xy, 0);
    // Rounded flats and two chipped corners leave a broken edge on the paper.
    let square = vertex.local * vertex.local;
    let footprint = max(sqrt(sqrt(dot(square, square))), abs(vertex.local.x + 0.65 * vertex.local.y) * 0.72);
    let aa = clamp(0.55 * fwidth(footprint), 0.035, 0.32);
    let rim = footprint + 0.17 * (0.5 - grain.a) + 0.12 * (0.5 - grain.b);
    let tip = 1.0 - smoothstep(0.84 - aa, 1.0 + aa, rim);
    let tooth = 0.59 * grain.b + 0.41 * grain.a;
    let threshold = 0.59 - 0.25 * vertex.pressure;
    let pickup = mix(0.014, 1.0, smoothstep(threshold - 0.09, threshold + 0.12, tooth));
    let dose = vertex.deposit * (0.45 + 2.45 * vertex.pressure) * pickup * tip;
    let alpha = 1.0 - exp(-dose);
    return PaintDab(vec4f(0.073, 0.069, 0.066, alpha), 0.0);
  }
  if (ink.graphite > 0.0) {
    let softness = (ink.graphite - 1.0) / 3.0;
    let xy = vec2i(vertex.paperPoint) % vec2i(textureDimensions(paperSurface));
    let grain = textureLoad(paperSurface, xy, 0);
    // High spots take the first pass. Valleys gain coverage more slowly.
    let surface = 0.72 * grain.b + 0.28 * grain.a;
    let reach = 0.57 - 0.14 * softness - 0.10 * vertex.pressure;
    let contact = mix(0.045, 1.0, smoothstep(reach - 0.13, reach + 0.19, surface));
    let radius = length(vertex.local);
    let aa = clamp(fwidth(radius) * 0.55, 0.04, 0.28);
    let shoulder = mix(0.90, 0.63, softness);
    let tip = 1.0 - smoothstep(shoulder - aa, 1.0 + aa, radius);
    let dose = vertex.deposit * (0.22 + 1.55 * vertex.pressure) * mix(0.64, 1.56, softness);
    let coverage = 1.0 - exp(-dose * contact * tip);
    let gray = mix(0.48, 0.11, softness);
    return PaintDab(vec4f(vec3f(gray), coverage), 0.0);
  }
  if (ink.airbrush > 0.5) {
    let radial = max(0.0, 1.0 - dot(vertex.local, vertex.local));
    let dose = vertex.deposit * radial * radial;
    let coverage = 1.0 - exp(-dose);
    return PaintDab(vec4f(ink.rgb, coverage), ink.thickness * dose * 0.24);
  }
  if (ink.rakeTeeth > 0.0) {
    // Fixed tooth centers run across the ferrule and turn with the stroke.
    let u = (vertex.local.x + 1.0) * 0.5 * ink.rakeTeeth;
    let tooth = clamp(floor(u), 0.0, ink.rakeTeeth - 1.0);
    let index = tooth - (ink.rakeTeeth - 1.0) * 0.5;
    let center = tooth + 0.5 + 0.05 * sin(index * 2.1);
    let halfWidth = 0.32 + 0.035 * cos(index * 2.2) + 0.035 * vertex.pressure;
    let across = (u - center) / halfWidth;
    let along = vertex.local.y;
    let radius = length(vec2f(across, along));
    let aa = clamp(0.5 * (fwidth(u) / halfWidth + fwidth(along)), 0.03, 0.42);
    let edge = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, radius);
    let crown = max(0.0, 1.0 - radius * radius);
    let load = vertex.deposit * mix(0.36, 1.85, vertex.pressure);
    // Travel weights keep slow sampling and fast sampling at the same paint load.
    // Pigment approaches full coverage; each pass continues adding relief.
    let invLength = length(vec2f(dpdx(along), dpdy(along)));
    let coverage = 1.0 - exp(-5.0 * load * invLength * edge);
    return PaintDab(vec4f(ink.rgb, coverage), ink.thickness * load * crown * edge);
  }
  var dist = length(vertex.local);
  var contact = 1.0;
  var relief = 1.0;
  if (ink.tufts > 0.0) {
    // A flat ferrule leaves a squared footprint with rounded corners.
    let square = vertex.local * vertex.local;
    dist = sqrt(sqrt(dot(square, square)));
    let x = vertex.local.x;
    let phase = x * ink.tufts * 0.5 + 0.11 * sin(5.0 * x) + 0.04 * sin(13.0 * x);
    let tuft = 0.5 + 0.5 * cos(6.2831853 * phase);
    let filterWidth = clamp(fwidth(phase), 0.015, 0.22);
    contact = smoothstep(0.20 - filterWidth, 0.20 + filterWidth, tuft);
    relief = contact * (0.32 + 0.68 * tuft);
  }
  let edge = clamp(fwidth(dist) * 0.65, 0.01, 0.16);
  let alpha = (1.0 - smoothstep(1.0 - edge, 1.0 + edge, dist)) * contact;
  let profile = max(0.0, 1.0 - dist * dist);
  return PaintDab(vec4f(ink.rgb, alpha), ink.thickness * vertex.deposit * profile * profile * relief);
}
fn materialDab(vertex: Vertex, axis: vec2f) -> PaintDab {
  var dab=brushDab(vertex);
  // The brush tip itself also supplies the erase and smudge masks.
  if (ink.optics.x==1.0 && ink.optics.y==0.0 && ink.optics.z==0.0) { return dab; }
  let rgb=dab.color.rgb;
  let angle=ink.optics.z*clamp(vertex.local.x,-1.0,1.0);
  let neutral=vec3f(0.57735027);
  var tint=rgb*cos(angle)+cross(neutral,rgb)*sin(angle)+neutral*dot(neutral,rgb)*(1.0-cos(angle));
  if (ink.optics.y>0.5) {
    let count=max(1.0,max(ink.tufts,ink.rakeTeeth));
    let flank=0.58*sin(3.14159265*count*(vertex.local.x+1.0))+0.36*vertex.local.x;
    let tipNormal=vec3f(axis*flank + vec2f(-axis.y,axis.x)*vertex.local.y*0.4,1.0);
    let lamp=normalize(vec3f(cos(ink.optics.w),sin(ink.optics.w),0.75));
    let gleam=pow(max(0.0,dot(normalize(tipNormal),normalize(lamp+vec3f(0,0,1)))),20.0);
    tint=tint*(0.67+0.25*max(0.0,dot(normalize(tipNormal),lamp))) + mix(tint,vec3f(1),0.67)*gleam*0.82;
  }
  dab.color=vec4f(clamp(tint,vec3f(0),vec3f(1)),dab.color.a*ink.optics.x);
  return dab;
}

`;
