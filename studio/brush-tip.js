// The same tip supplies coverage for painting, erasing and smudging.
export const brushTip = `
struct Vertex {
  @builtin(position) position: vec4f,
  @location(0) local: vec2f,
  @location(1) deposit: f32,
  @location(2) pressure: f32, // mist dabs carry a saved droplet seed here
  @location(3) paperPoint: vec2f,
};
struct BrushPaint {
  rgb: vec3f,
  thickness: f32,
  tufts: f32,
  airbrush: f32,
  graphite: f32,
  medium: f32, // charcoal, chalk, oil pastel, watercolor wash, brush pen, express oil
  placement: vec4f,
  rakeTeeth: f32,
  piledRake: f32,
  bristleBody: f32,
  pixel: f32,
  optics: vec4f, // pigment coverage, metal, hue drift and lamp azimuth
  stock: u32,
  toothStrength: f32,
  flexibleBlade: f32,
  bladeEdge: f32,
};
struct PaintDab {
  @location(0) color: vec4f,
  @location(1) height: f32,
};
// Anchor the stick grain to the canvas so repaint, Undo and Import reproduce it.
fn pastelNoise(cell: vec2u) -> f32 {
  var bits = cell.x * 1664525u + cell.y * 1013904223u;
  bits = (bits ^ (bits >> 16u)) * 2246822519u;
  return f32((bits ^ (bits >> 13u)) & 65535u) / 65535.0;
}
// Raised fibers catch the tip first. The same canvas pixel has the same tooth
// for every impression, including after a layer is transformed or replayed.
fn surfaceContact(point: vec2f) -> f32 {
  if (ink.toothStrength == 0.0) { return 1.0; }
  let xy = vec2u(max(floor(point),vec2f(0))) % textureDimensions(paperSurface);
  let grain = textureLoad(paperSurface, vec2i(xy), ink.stock, 0);
  let crown = smoothstep(0.23,0.71, mix(grain.b,grain.a,0.12));
  return mix(1.0, mix(0.12,1.18,crown), ink.toothStrength);
}
fn originalPaperPoint(pixel: vec2f) -> vec2f {
  let axis = ink.placement.xy;
  let offset = pixel - ink.placement.zw;
  return vec2f(dot(offset,axis),dot(offset,vec2f(-axis.y,axis.x))) / dot(axis,axis);
}
fn pastelDab(vertex: Vertex) -> PaintDab {
  let pixel = vec2u(max(floor(vertex.paperPoint), vec2f(0.0)));
  let surface = textureLoad(paperSurface, vec2i(pixel % textureDimensions(paperSurface)), ink.stock, 0);
  let tooth = mix(surface.a, surface.b, 0.65);
  let speck = pastelNoise(pixel);
  let clump = pastelNoise(pixel / vec2u(3u));
  let grain = 0.42 * speck + 0.24 * clump + 0.34 * tooth;
  let oil = ink.medium == 3.0;
  let p = vertex.pressure;
  let box = max(abs(vertex.local.x), abs(vertex.local.y));
  let shape = mix(box, length(vertex.local), select(0.12, 0.65, oil));
  let aa = clamp(0.5 * fwidth(shape), 0.015, 0.17);
  let rim = shape + (0.5 - grain) * select(0.36, 0.16, oil);
  var contact: f32;
  var flow: f32;
  if (oil) {
    // Wax fills most hollows on a single pass. Low pressure leaves broken color.
    let face = 1.0 - smoothstep(0.90-aa, 1.0+aa, rim);
    let pickup = mix(0.12, 1.0, smoothstep(0.28-0.13*p, 0.64-0.18*p, grain));
    contact = face * pickup;
    flow = 0.95 + 2.50*p;
  } else {
    // A soft edge with sparse crumbs beyond it is visible even on plain paper.
    let face = 1.0 - smoothstep(0.76-aa, 1.01+aa, rim);
    let fringe = (1.0-smoothstep(1.00, 1.16, shape)) * smoothstep(0.94, 1.0, speck);
    let pickup = mix(0.035, 1.0, smoothstep(0.37-0.10*p, 0.73-0.10*p, grain));
    contact = max(face, 0.48*fringe) * pickup;
    flow = 0.50 + 1.24*p;
  }
  let alpha = 1.0 - exp(-vertex.deposit * flow * contact);
  return PaintDab(vec4f(ink.rgb, alpha), 0.0);
}
// Each spray dab has an independent field of tiny drops in canvas coordinates.
fn mistDab(vertex: Vertex) -> PaintDab {
  let radius2 = dot(vertex.local, vertex.local);
  let envelope = 1.0 - smoothstep(0.02, 1.0, radius2);
  let dose = vertex.deposit * envelope;
  let seed = u32(round(vertex.pressure));
  let jitter = vec2f(f32(seed & 255u), f32(seed >> 8u)) / 256.0;
  let pos = vertex.paperPoint / 2.8 + jitter;
  let cell = bitcast<vec2u>(vec2i(floor(pos)));
  var bits = cell.x * 1664525u + cell.y * 1013904223u + seed * 747796405u;
  bits = (bits ^ (bits >> 16u)) * 2246822519u;
  bits ^= bits >> 13u;
  let arrival = f32(bits & 65535u) / 65536.0;
  let center = vec2f(0.28) + 0.44 * vec2f(f32((bits >> 16u) & 255u), f32(bits >> 24u)) / 255.0;
  let drop = 1.0 - smoothstep(0.30, 0.67, length(fract(pos) - center));
  let hit = select(0.0, drop, arrival < 1.0 - exp(-3.8 * dose));
  let coverage = 1.0 - exp(-0.30 * dose) * (1.0 - 0.85 * hit);
  return PaintDab(vec4f(ink.rgb, coverage), ink.thickness * dose * 0.24);
}
fn tipDab(vertex: Vertex) -> PaintDab {
  if (ink.pixel > 0.5) {
    let inside = all(vertex.local >= vec2f(-1)) && all(vertex.local < vec2f(1));
    return PaintDab(vec4f(ink.rgb,select(0.0,1.0,inside)),0.0);
  }
  if (ink.medium == 12.0) {
    let pixel = vec2u(max(floor(vertex.paperPoint),vec2f(0)));
    let stock = textureLoad(paperSurface,vec2i(pixel % textureDimensions(paperSurface)),ink.stock,0);
    let tooth = mix(0.55,stock.b,ink.toothStrength);
    let grain = 0.46*tooth + 0.38*pastelNoise(pixel) + 0.16*pastelNoise(pixel/3u);
    let r = length(vertex.local);
    let aa = clamp(0.5*fwidth(r),0.015,0.62);
    let edge = 1.0-smoothstep(0.92-aa,1.0+aa,r + (0.5-grain)*0.15);
    let grip = smoothstep(0.29-0.14*vertex.pressure,0.50-0.13*vertex.pressure,grain);
    let coverage = edge*(1.0-exp(-vertex.deposit*(2.4+5.8*vertex.pressure)*mix(0.035,1.0,grip)));
    return PaintDab(vec4f(ink.rgb,coverage),0.0);
  }
  if (ink.medium == 10.0) {
    let water = ink.graphite;
    let radius = length(vertex.local);
    let aa = clamp(fwidth(radius) * 0.5, 0.008, 0.75);
    // Slight variations follow the paper, so neighboring dabs share one ink edge.
    let p = vertex.paperPoint;
    let edge = 0.024 * sin(0.31*p.x + 0.19*p.y + sin(0.15*p.y))
             + 0.018 * sin(0.17*p.x - 0.43*p.y);
    let face = 1.0 - smoothstep(1.0-aa, 1.0+aa, radius + edge);
    let pool = mix(1.0, 0.48 + 0.52*smoothstep(-0.9, 0.5, vertex.local.y), water);
    let density = mix(6.5, 0.85, water)*pool;
    let coverage = face*(1.0 - exp(-vertex.deposit*density));
    return PaintDab(vec4f(ink.rgb, coverage), 0.0);
  }
  if (ink.medium == 9.0) {
    let water = ink.graphite;
    let q = vertex.local * vertex.local;
    let distance = sqrt(sqrt(dot(q,q)));
    // A flattened brush lays a continuous glaze with a feathered perimeter.
    let feather = 1.0 - smoothstep(mix(0.57,0.28,water),1.0,distance);
    let xy = vec2u(max(floor(vertex.paperPoint),vec2f(0.0)));
    let tooth = textureLoad(paperSurface,vec2i(xy % textureDimensions(paperSurface)),ink.stock,0).b;
    let pickup = mix(0.91,1.06,tooth);
    let dose = vertex.deposit*(0.48+0.75*vertex.pressure)*mix(0.92,0.49,water);
    return PaintDab(vec4f(ink.rgb,1.0-exp(-dose*feather*pickup)),0.0);
  }
  if (ink.medium == 8.0) {
    let q = vertex.local * vertex.local;
    let rim = sqrt(sqrt(dot(q,q)));
    let edge = 1.0-smoothstep(0.66,1.02,rim);
    return PaintDab(vec4f(ink.rgb,1.0-exp(-vertex.deposit*edge)),0.0);
  }
  if (ink.medium == 7.0) {
    let water = ink.graphite;
    let u = vertex.local.x;
    let strand = 0.5 + 0.5*sin(92.0*u+1.2*sin(17.0*u)+0.70*vertex.local.y);
    let fine = 0.5 + 0.5*cos(217.0*u+4.0*vertex.local.y);
    let tip = length(vec2f(u,vertex.local.y*(0.93-0.36*strand)));
    let xy = vec2u(max(floor(vertex.paperPoint),vec2f(0.0)));
    let tooth = textureLoad(paperSurface,vec2i(xy % textureDimensions(paperSurface)),ink.stock,0).b;
    let speck = pastelNoise(xy);
    let follow = smoothstep(0.02,0.40,strand*0.76+fine*0.24);
    let face = 1.0-smoothstep(0.73,1.015,tip+0.055*(tooth-0.5));
    let paper = smoothstep(0.08,0.58,0.62*speck+0.38*tooth);
    let pickup = mix(0.10+0.90*paper,0.87+0.13*paper,water);
    let contact = face*mix(follow,1.0,0.30*water)*pickup;
    let dose = vertex.deposit*(0.65+vertex.pressure)*mix(2.0,0.93,water);
    return PaintDab(vec4f(ink.rgb,1.0-exp(-dose*contact)),0.0);
  }
  if (ink.medium == 4.0) {
    let r = length(vertex.local);
    let xy = vec2i(floor(vertex.paperPoint)) % vec2i(textureDimensions(paperSurface));
    let tooth = textureLoad(paperSurface, xy, ink.stock, 0).b;
    // A thin glaze settles more densely in the hollows of textured paper.
    let rim = (1.0-smoothstep(0.85,1.02,r)) * smoothstep(0.65,0.88,r);
    let wash = (1.0-smoothstep(0.58,1.03,r)) + 0.48*rim;
    let strength = (0.12+0.34*vertex.pressure) * mix(1.35,0.72,tooth);
    let alpha = 1.0-exp(-vertex.deposit*wash*strength);
    return PaintDab(vec4f(ink.rgb,alpha),0.0);
  }
  if (ink.medium == 5.0) {
    let r = length(vertex.local);
    let aa = clamp(0.5*fwidth(r),0.02,0.48);
    return PaintDab(vec4f(ink.rgb,1.0-smoothstep(0.94-aa,0.94+aa,r)),0.0);
  }
  if (ink.medium == 6.0 || ink.medium == 11.0) {
    let p2 = vertex.local*vertex.local;
    let r = select(sqrt(sqrt(dot(p2,p2))), length(vertex.local), ink.medium == 11.0);
    let aa = clamp(0.5*fwidth(r),0.018,0.32);
    let edge = 1.0-smoothstep(0.90-aa,0.99+aa,r);
    let crown = max(0.0,1.0-r*r);
    let striae = 0.88+0.12*cos(18.0*vertex.local.x);
    let alpha = edge*(1.0-exp(-vertex.deposit*(3.6+2.8*vertex.pressure)));
    return PaintDab(vec4f(ink.rgb,alpha),ink.thickness*vertex.deposit*edge*crown*striae);
  }
  if (ink.medium >= 2.0 && ink.medium <= 3.0) { return pastelDab(vertex); }
  if (ink.medium == 1.0) {
    let xy = vec2i(vertex.paperPoint) % vec2i(textureDimensions(paperSurface));
    let grain = textureLoad(paperSurface, xy, ink.stock, 0);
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
    let grain = textureLoad(paperSurface, xy, ink.stock, 0);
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
  if (ink.airbrush == 2.0) { return mistDab(vertex); }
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
fn brushDab(vertex: Vertex) -> PaintDab {
  var tip = vertex;
  let contact = surfaceContact(tip.paperPoint);
  // Let the contour follow the tooth as well as the amount of pigment.
  tip.local *= 1.0 + 0.06*(1.0-contact);
  var dab = tipDab(tip);
  dab.color.a = min(1.0, dab.color.a * contact);
  dab.height *= contact;
  return dab;
}
fn materialColor(rgb: vec3f, local: vec2f, axis: vec2f) -> vec3f {
  if (ink.optics.y == 0.0 && ink.optics.z == 0.0) { return rgb; }
  let angle=ink.optics.z*clamp(local.x,-1.0,1.0);
  let neutral=vec3f(0.57735027);
  var tint=rgb*cos(angle)+cross(neutral,rgb)*sin(angle)+neutral*dot(neutral,rgb)*(1.0-cos(angle));
  if (ink.optics.y>0.5) {
    let count=max(1.0,max(ink.tufts,ink.rakeTeeth));
    let flank=0.58*sin(3.14159265*count*(local.x+1.0))+0.36*local.x;
    let tipNormal=vec3f(axis*flank + vec2f(-axis.y,axis.x)*local.y*0.4,1.0);
    let lamp=normalize(vec3f(cos(ink.optics.w),sin(ink.optics.w),0.75));
    let gleam=pow(max(0.0,dot(normalize(tipNormal),normalize(lamp+vec3f(0,0,1)))),20.0);
    tint=tint*(0.67+0.25*max(0.0,dot(normalize(tipNormal),lamp))) + mix(tint,vec3f(1),0.67)*gleam*0.82;
  }
  return clamp(tint,vec3f(0),vec3f(1));
}
fn materialDab(vertex: Vertex, axis: vec2f) -> PaintDab {
  var dab = brushDab(vertex);
  dab.color = vec4f(materialColor(dab.color.rgb,vertex.local,axis),dab.color.a*ink.optics.x);
  return dab;
}
`;
