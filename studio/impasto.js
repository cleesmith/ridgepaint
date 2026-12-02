// Both brush pressure and gravity exchange thickness between neighboring pixels.
// Pigment travels with the transferred volume. The exposed base retains a stain.
export const impastoShader = `
fn paintAt(p: vec2i) -> Transfer {
  return Transfer(textureLoad(pigment,p,0),textureLoad(heightField,p,0).r);
}
fn straight(c: vec4f) -> vec3f { return c.rgb / max(c.a,0.0001); }
fn transport(here: Transfer, incoming: vec4f, outgoing: f32, locked: bool) -> Transfer {
  let left = max(0.0,here.height-outgoing);
  let height = left + incoming.a;
  if (incoming.a + outgoing == 0.0) { return here; }
  let base = straight(here.color);
  let coverage = here.color.a * select(1.0,mix(0.26,1.0,clamp(left/max(here.height,0.001),0.0,1.0)),outgoing>0.0);
  let alpha = select(1.0-(1.0-coverage)*exp(-2.0*incoming.a),here.color.a,locked);
  let support = left + 0.18*coverage;
  let tint = (base*support+incoming.rgb)/max(support+incoming.a,0.0001);
  return Transfer(vec4f(tint*alpha,alpha),height);
}
// Positive flux travels from the neighbor to this pixel. Opposite sides of an edge
// evaluate the same exchange, so moving paint cannot create extra thickness.
fn exchange(here: f32, other: f32, pull: f32, spread: f32, cap: f32) -> f32 {
  let difference = other-here;
  let slope = sign(difference)*max(abs(difference)-0.50,0.0);
  let downhill = select(max(here-0.70,0.0),max(other-0.70,0.0),pull>0.0);
  return clamp(spread*slope + pull*downhill,-cap*here,cap*other);
}
// Sample a comb pitch across the leading edge, beyond the preceding impression.
// This distinguishes a return over wet paint from adjoining dabs in a single pass.
fn rakeFrontHeight(step: Step, relative: vec2f, direction: vec2f, end: vec2i) -> f32 {
  let axis = step.tip.zw;
  let front = step.center + axis * dot(relative, axis) + direction * (1.3 * step.tip.y + 1.0);
  let pitch = 2.0 * step.tip.x / ink.rakeTeeth;
  var height = 0.0;
  for (var i = -1; i <= 1; i++) {
    let probe = clamp(vec2i(floor(front + f32(i) * 0.34 * pitch * axis)), vec2i(0), end - vec2i(1));
    height += textureLoad(heightField, probe, 0).r;
  }
  return height / 3.0;
}

@fragment fn wetBristles(v: PatchVertex) -> Transfer {
  let step = steps[v.stepIndex];
  let pixel = v.pos.xy+step.origin;
  let pos = vec2i(pixel);
  let here = paintAt(pos);
  let axis = step.tip.zw;
  let along = vec2f(-axis.y,axis.x);
  let relative = pixel-step.center;
  let local = vec2f(dot(relative,axis),dot(relative,along))/step.tip.xy;
  let dab = materialDab(Vertex(v.pos,local,step.deposit,step.pressure,pixel),axis);
  let locked = step.alphaLocked>0.5;
  if (locked && here.color.a==0.0) { return here; }
  let end = vec2i(textureDimensions(pigment));
  let piled = ink.piledRake > 0.5;
  let offsets = array<vec2i,8>(vec2i(-1,0),vec2i(1,0),vec2i(0,-1),vec2i(0,1),
                               vec2i(-2,0),vec2i(2,0),vec2i(0,-2),vec2i(0,2));
  var neighborSum = 0.0;
  var neighborCount = 0.0;
  var incoming = vec4f(0); var outgoing = 0.0; var bed = here.height;
  let travel = length(step.delta);
  let direction = step.delta/max(travel,0.0001);
  for (var i=0u;i<select(4u,8u,piled);i++) {
    let offset = offsets[i]; let q=pos+offset;
    if (any(q<vec2i(0)) || any(q>=end)) { continue; }
    let other=paintAt(q);
    if (locked && other.color.a==0.0) { continue; }
    bed=max(bed,other.height*0.7);
    let face=relative+0.5*vec2f(offset);
    let xy=vec2f(dot(face,axis),dot(face,along))/step.tip.xy;
    let body=1.0-smoothstep(0.66,1.0,max(abs(xy.x),abs(xy.y)));
    let push=direction*0.15 + axis*clamp(xy.x,-1.0,1.0)*0.22;
    let work=body*(1.0-exp(-travel*0.65));
    var flux = 0.0;
    if (piled) {
      neighborSum += other.height;
      neighborCount += 1.0;
      // Both ends of this edge use the same pressure. Spread the bed, squeeze
      // the shoulders outward, and comb the upper paint along the new tracks.
      let contact = (1.0 - smoothstep(0.76,1.10,abs(xy.x))) * (1.0 - smoothstep(0.46,1.0,abs(xy.y)));
      let shoulder = clamp(xy.x * 1.6,-1.0,1.0);
      let pitchAngle = 3.14159265 * (xy.x + 1.0) * ink.rakeTeeth;
      let wet = smoothstep(1.0,5.0,max(here.height,other.height));
      let squeeze = axis * (0.55 * shoulder + 0.21 * sin(pitchAngle)) + 0.10 * direction;
      let pull = -wet * dot(squeeze,normalize(vec2f(offset)));
      let pressure = contact * (1.0 - exp(-0.68 * travel)) * (0.6 + 0.4 * step.pressure);
      // Four short and four long exchanges together can remove at most 92%.
      let cap = select(0.14,0.09,i>=4u);
      let spread = mix(0.055,select(0.44,0.30,i>=4u),wet);
      flux = pressure * exchange(here.height,other.height,pull,spread,cap);
    } else {
      flux = work * exchange(here.height,other.height,-dot(push,vec2f(offset)),0.17,0.23);
    }
    incoming += vec4f(straight(other.color),1.0)*max(0.0,flux);
    outgoing += max(0.0,-flux);
  }
  let moved=transport(here,incoming,outgoing,locked);
  let footprint=1.0-smoothstep(0.65,1.0,max(abs(local.x),abs(local.y)));
  // Bare paper takes the individual teeth. A loaded pass over a mound also lays a
  // ribbon across its valleys, then the teeth leave a fresh crown on that ribbon.
  let bridge=smoothstep(0.9,5.0,bed);
  let film=footprint*mix(select(0.18,0.0,ink.rakeTeeth>0.0),0.72,bridge);
  let amount=step.deposit*(0.55+step.pressure);
  let bridged=1.0-exp(-amount*film*3.0/max(0.75,step.tip.y));
  let delivery=select(1.0-exp(-4.0*step.deposit/max(0.75,step.tip.y)),1.0,ink.rakeTeeth>0.0);
  var covered=max(dab.color.a*delivery,bridged*ink.optics.x);
  var added=max(dab.height,ink.thickness*amount*film);
  if (piled) {
    let front = rakeFrontHeight(step,relative,direction,end);
    let rework = smoothstep(0.32,2.75,front);
    let shoulder = sqrt(max(0.0,1.0-local.x*local.x)) * (1.0-smoothstep(0.90,1.0,abs(local.x)));
    let contact = shoulder * (1.0-smoothstep(0.25,1.0,abs(local.y)));
    let mean = neighborSum / max(1.0,neighborCount);
    let hollow = clamp((mean-moved.height)/(1.0+mean),0.0,1.0);
    // New material settles into valleys and forms one rounded ribbon. Each
    // tooth still lays a smaller crown on that ribbon in the current direction.
    let body = rework * contact * (1.85 + 1.35*hollow);
    added = ink.thickness*amount*body + dab.height*shoulder*mix(1.55,0.76,rework);
    let ribbonAlpha = 1.0-exp(-3.2*amount*body/max(0.75,step.tip.y));
    covered = dab.color.a + (1.0-dab.color.a)*ink.optics.x*ribbonAlpha;
  }
  if (ink.bristleBody > 0.5) {
    // Paint spans neighboring bristles while the brush is loaded. As the
    // supply runs down the original, more broken tip comes through.
    let dabTravel = select(0.55 * step.tip.y, travel, travel > 0.0001);
    let feed = step.deposit * length(ink.placement.xy) / max(0.0001, dabTravel);
    let fullness = smoothstep(0.05, 0.72, feed);
    let shoulder = (1.0 - smoothstep(0.75, 1.0, abs(local.x))) * (1.0 - 0.24 * min(1.0, local.x * local.x));
    let ribbon = shoulder * (1.0 - smoothstep(0.20, 1.0, abs(local.y)));
    let height = ink.thickness * amount * ribbon * (1.40 + 0.55 * bridge);
    added = mix(added, height, 0.84 * fullness);
    let coverage = ink.optics.x * (1.0 - exp(-4.5 * amount * ribbon / max(0.75, step.tip.y)));
    covered = max(covered, coverage * fullness);
  }
  let alpha=select(covered+moved.color.a*(1.0-covered),here.color.a,locked);
  let mask=select(1.0,here.color.a,locked);
  var brushColor=dab.color.rgb;
  if (covered>0.0 && moved.color.a>0.0 && bridge>0.0) {
    let pickup=bridge*(0.38-0.22*min(1.0,dab.color.a));
    brushColor=mixWet(vec4f(brushColor,1),vec4f(straight(moved.color),1),pickup).rgb;
  }
  let rgb=brushColor*covered*mask + moved.color.rgb*(1.0-covered);
  return Transfer(vec4f(rgb,alpha),moved.height+added*mask);
}
// Both endpoints evaluate the same donor and grip. Only the top of a mound
// travels with the brush, leaving a colored bed. The slip per unit distance
// lets the moving ridge settle back onto the canvas as the brush pulls away.
fn flatPickup(height: f32, face: vec2f, step: Step, travel: f32) -> f32 {
  let cross = dot(face,step.tip.zw) / step.tip.x;
  let along = dot(face,vec2f(-step.tip.w,step.tip.z)) / step.tip.y;
  let grip = (1.0-smoothstep(0.55,0.98,abs(cross))) * (1.0-smoothstep(0.55,1.0,abs(along)));
  let film = 0.45 + 0.06*step.tip.x*ink.thickness;
  let loose = max(0.0,height-film);
  let hold = exp(-travel/max(2.0,0.95*step.tip.x));
  if (step.carryPaint > 1.5) {
    // Rolling a smaller fraction of the top film leaves gentler changes in height.
    let belly = max(0.0,1.0-cross*cross)*max(0.0,1.0-along*along);
    return loose * belly * hold * (0.20+0.10*step.pressure);
  }
  return loose * grip * hold * (0.49+0.10*step.pressure);
}

// A loaded flat leaves a continuous film. A rake divides the surface of
// that film into heavier ribbons. The color and height move together.
fn layLoadedPaint(v: PatchVertex, held: vec4f) -> Transfer {
  let step = steps[v.stepIndex];
  let pixel = v.pos.xy + step.origin;
  let pos = vec2i(pixel);
  let here = paintAt(pos);
  let locked = step.alphaLocked > 0.5;
  if (locked && here.color.a == 0.0) { return here; }

  let axis = step.tip.zw;
  let along = vec2f(-axis.y,axis.x);
  let relative = pixel - step.center;
  let local = vec2f(dot(relative,axis),dot(relative,along)) / step.tip.xy;
  let travel = length(step.delta);
  let direction = step.delta / max(travel,0.001);
  let rake = ink.rakeTeeth > 0.0;
  let useCarry = step.carryPaint > 0.5;
  let softenRidges = step.carryPaint > 1.5;
  let count = select(max(3.0,2.4*ink.tufts),ink.rakeTeeth,rake);
  let across = abs(local.x);
  let phase = (0.5+0.5*local.x)*count + 0.10*sin(8.1*local.x)
            + 0.065*sin(dot(pixel,vec2f(0.036,0.021)));
  let strand = 0.5 + 0.5*cos(6.2831853*phase);
  let crest = strand*strand;
  let travelAlong = dot(pixel,along)/max(12.0,step.tip.x);
  let fringe = 0.5+0.5*sin(12.0*local.x+0.6*sin(travelAlong));
  var skirt = 1.0-smoothstep(0.85,1.0,across);
  if (useCarry) {
    let rim = across+0.035*sin(4.0*travelAlong+3.0*local.x);
    skirt = 1.0-smoothstep(0.75,1.02,rim);
  }
  // Distinct bristle lengths break the ends of a stroke, while adjacent
  // impressions overlap along the stroke to lay down a solid bed.
  let tip = abs(local.y) + 0.12*(1.0-crest);
  var contact = skirt * (1.0-smoothstep(0.35,1.0,tip));
  if (useCarry) {
    // Individual bundles reach different distances in the direction of travel.
    let belly = abs(local.y + 0.16*(fringe-0.5)) + 0.22*across*across;
    contact = skirt*(1.0-smoothstep(0.05,1.12,belly))*(0.96+0.04*crest);
  }
  if (softenRidges) {
    // Keep the outside tufts distinct; the full belly of the brush overlaps them.
    let endShape = abs(local.y+0.11*(fringe-0.5))+0.14*across*across;
    let edge = 1.0-smoothstep(0.85,1.0,across+0.012*(fringe-0.5));
    contact = edge*(1.0-smoothstep(0.12,1.03,endShape)) *
              (1.0-0.12*smoothstep(0.64,0.97,across)*(1.0-crest));
  }
  let pressure = 0.6 + 0.8*step.pressure;
  let stride = clamp(round(step.tip.x/19.0),1.0,5.0);
  let offsets = array<vec2i,4>(vec2i(1,0),vec2i(-1,0),vec2i(0,1),vec2i(0,-1));
  let end = vec2i(textureDimensions(pigment));
  var incoming = vec4f(0);
  var outgoing = 0.0;
  var neighborHeight = 0.0;
  for (var i=0u;i<4u;i++) {
    let offset = offsets[i];
    let q = pos + i32(stride)*offset;
    if (any(q<vec2i(0)) || any(q>=end)) { neighborHeight += here.height; continue; }
    let other = paintAt(q);
    neighborHeight += other.height;
    if (locked && other.color.a == 0.0) { continue; }
    // Evaluate both ends at the face midpoint. The paired transfer takes
    // pigment from behind the brush and squeezes paint out at the shoulders.
    let face = relative + 0.5*stride*vec2f(offset);
    let f = vec2f(dot(face,axis),dot(face,along))/step.tip.xy;
    let grip = (1.0-smoothstep(0.87,1.02,abs(f.x))) * (1.0-smoothstep(0.48,1.0,abs(f.y)));
    let push = 0.56*direction + 0.38*axis*clamp(f.x,-1.0,1.0);
    var flux = grip * (1.0-exp(-pressure*travel/stride)) *
      exchange(here.height,other.height,-dot(push,vec2f(offset)),0.23,0.23);
    if (softenRidges) {
      // Transfer color and height across the same face. Valleys receive paint
      // from neighboring peaks, strongest under the belly on a thick bed.
      let bed = smoothstep(0.4,4.0,0.5*(here.height+other.height));
      let belly = max(0.0,1.0-f.x*f.x)*max(0.0,1.0-f.y*f.y);
      let work = grip*(1.0-exp(-pressure*travel/stride));
      let slope = other.height-here.height;
      let squeeze = 0.08*dot(axis,vec2f(offset))*clamp(f.x,-1.0,1.0);
      let donor = select(here.height,other.height,squeeze<0.0);
      // Four lateral exchanges use at most 64%, leaving room for forward carry.
      flux = work*clamp((0.08+0.13*bed*belly)*slope-squeeze*max(0.0,donor-0.7),
                         -0.16*here.height,0.16*other.height);
    } else if (useCarry) {
      // Let sharp peaks relax into the surrounding bed and squeeze a little
      // paint toward each shoulder. Four exchanges can spend at most 40%.
      let squeeze = 0.36*dot(axis,vec2f(offset))*clamp(f.x,-1.0,1.0);
      flux = grip*(1.0-exp(-pressure*travel/stride))*
        exchange(here.height,other.height,-squeeze,0.22,0.10);
    }
    incoming += vec4f(straight(other.color),1.0)*max(flux,0.0);
    outgoing += max(-flux,0.0);
  }
  var caught = 0.0;
  if (useCarry && travel > 0.0) {
    let hop = vec2i(round(direction*min(travel,step.tip.y)));
    if (any(hop != vec2i(0))) {
      let source = pos-hop;
      let dest = pos+hop;
      // The previous and current brush positions enclose this transfer.
      // At the source the face is one hop ahead, at the receiver it is local.
      if (all(source>=vec2i(0)) && all(source<end)) {
        let donor = paintAt(source);
        if (!locked || donor.color.a>0.0) {
          caught = flatPickup(donor.height,relative,step,travel);
          incoming += vec4f(straight(donor.color),1.0)*caught;
        }
      }
      if (all(dest>=vec2i(0)) && all(dest<end)) {
        if (!locked || textureLoad(pigment,dest,0).a>0.0) {
          outgoing += flatPickup(here.height,relative+vec2f(hop),step,travel);
        }
      }
    }
  }
  var moved = transport(here,incoming,outgoing,locked);
  if (useCarry && !locked && outgoing>0.0) {
    // A thick bed still covers the paper after some surface paint has moved.
    let retained = here.color.a*(1.0-exp(-1.8*max(0.0,here.height-outgoing)));
    let alpha = max(moved.color.a,1.0-(1.0-retained)*exp(-2.0*incoming.a));
    moved = Transfer(vec4f(straight(moved.color)*alpha,alpha),moved.height);
  }
  if (contact <= 0.0 || step.deposit <= 0.0) { return moved; }
  // Distance per impression divided by tip depth keeps deposition steady
  // across event rates. Saved deposits are measured before layer transforms.
  let undercoat = smoothstep(0.35,3.5,moved.height);
  // A first pass catches the high spots. A built-up bed takes fresh paint evenly.
  let tooth = mix(surfaceContact(originalPaperPoint(pixel)),1.0,undercoat);
  let dose = step.deposit * length(ink.placement.xy) / max(0.75,step.tip.y) * pressure * contact * tooth;
  let channels = select(1.0,mix(0.22+0.78*strand,0.9+0.1*strand,undercoat),rake);
  let coverage = 1.0-exp(-4.4*dose*channels*ink.optics.x);
  let shoulder = 1.0-0.36*across*across;
  let profile = select(0.92+0.15*crest,0.64+0.62*crest,rake);
  let hollow = clamp(0.25*neighborHeight-moved.height,0.0,4.0);
  let body = clamp(step.tip.x*select(0.055,0.135,rake),0.28,18.0);
  // On an overlapping pass, groups of bristles gather paint into folds.
  // Vary their path with the wet bed and leave the flat brush tip recognizable.
  let carrying = select(0.0,caught/(1.0+caught),useCarry);
  var relief = body*shoulder*profile+0.55*hollow;
  if (softenRidges) {
    // Old grooves merge into a low swell in the center. The sides retain the
    // narrow tracks of a flat bristle, even on a return pass.
    let edge = smoothstep(0.45,0.90,across);
    let area = pixel/max(8.0,step.tip.x);
    let bend = 0.18*sin(dot(area,vec2f(1.3,0.9)))+0.13*sin(dot(area,vec2f(-0.8,2.1)));
    let swell = 0.5+0.5*cos(6.2831853*(1.50*local.x+bend));
    let fine = body*shoulder*(0.94+0.23*crest);
    let bundle = smoothstep(0.40,0.88,swell+0.17*sin(dot(area,vec2f(1.7,-0.9))));
    let broad = body*(1.0-0.44*across*across)*(1.08+0.24*swell+0.14*bundle*crest);
    relief = 1.16*mix(fine,broad,undercoat*(1.0-edge))+0.60*hollow;
  } else if (useCarry) {
    let bend = 0.18*sin(dot(pixel,along)*0.038) + 0.22*moved.height/(2.0+moved.height);
    let folds = 0.5 + 0.5*cos(6.2831853*(1.65*local.x+bend));
    let rounded = max(0.0,1.0-across*across);
    let piled = body * rounded * (1.18+0.55*folds) + 0.35*hollow;
    relief = 1.35*mix(relief,piled,undercoat)*(1.0-0.16*carrying);
  }
  let added = ink.thickness*dose*relief;
  let pigmentColor = materialColor(ink.rgb,local,axis);
  let pickup = min(0.52,0.22*undercoat+0.30*incoming.a/(0.4+incoming.a)) + 0.40*carrying;
  var tint = mixWet(vec4f(pigmentColor,1),vec4f(straight(moved.color),1),pickup*moved.color.a).rgb;
  // Wet color caught between bristles trails past a color boundary. Adjacent
  // tufts carry it different distances, leaving streaks through the fresh paint.
  let reach = min(step.tip.x*0.36,travel*3.0)*(0.45+0.55*strand);
  let upstream = paintAt(clamp(vec2i(floor(pixel-direction*reach)),vec2i(0),end-vec2i(1)));
  let carry = upstream.color.a*smoothstep(0.3,4.0,upstream.height)*min(1.0,travel)*(0.18+0.32*crest);
  tint = mixWet(vec4f(tint,1),vec4f(straight(upstream.color),1),carry).rgb;
  if (held.a > 0.001) {
    tint = mixWet(vec4f(tint,1),vec4f(straight(held),1),held.a*(0.85+0.15*strand)).rgb;
  }
  let mask = select(1.0,here.color.a,locked);
  let alpha = select(coverage + moved.color.a*(1.0-coverage),here.color.a,locked);
  let color = tint*coverage*mask + moved.color.rgb*(1.0-coverage);
  return Transfer(vec4f(color,alpha),moved.height+added*mask);
}

@fragment fn loadedBristles(v: PatchVertex) -> Transfer {
  return layLoadedPaint(v,vec4f(0));
}

// Each bundle carries its own amount of pigment, premultiplied by that amount.
@group(1) @binding(0) var<storage,read> bristleLoad: array<vec4f>;
@group(1) @binding(1) var<storage,read_write> nextLoad: array<vec4f>;
fn bundleAt(index: i32) -> vec4f {
  return bristleLoad[clamp(index,0,i32(arrayLength(&bristleLoad))-1)];
}
@fragment fn paintWithPickup(v: PatchVertex) -> Transfer {
  let step = steps[v.stepIndex];
  let across = dot(v.pos.xy+step.origin-step.center,step.tip.zw)/step.tip.x;
  let lane = (0.5+0.5*across)*f32(arrayLength(&bristleLoad))-0.5;
  let i = i32(floor(lane));
  let held = mix(bundleAt(i),bundleAt(i+1),fract(lane));
  return layLoadedPaint(v,held);
}
@fragment fn gatherPigment(v: PatchVertex) {
  let step = steps[v.stepIndex];
  let i = i32(v.pos.x);
  let lanes = f32(arrayLength(&bristleLoad));
  let across = 2.0*(f32(i)+0.5)/lanes-1.0;
  let variation = 0.5+0.5*sin(2.21*f32(i)+1.7*sin(0.89*f32(i)));
  let held = bundleAt(i);
  let travel = length(step.delta);
  let axis = step.tip.zw;
  let normal = vec2f(-axis.y,axis.x);
  let direction = step.delta/max(0.001,travel);
  // Sample undisturbed paint just ahead of this bundle. On reversing direction
  // this naturally becomes the part of the brush that used to trail behind.
  let lead = select(-1.0,1.0,dot(direction,normal)>=0.0);
  let front = step.center + across*step.tip.x*axis + lead*(1.04*step.tip.y+0.5)*normal;
  let size = vec2i(textureDimensions(pigment));
  var source = vec4f(0);
  for (var j=-1; j<=1; j++) {
    let p = vec2i(floor(front + f32(j)*(0.55*step.tip.x/lanes)*axis));
    if (all(p>=vec2i(0)) && all(p<size)) {
      let wet = paintAt(p);
      let volume = wet.height*wet.color.a;
      source += vec4f(straight(wet.color)*volume,volume);
    }
  }
  let bed = source.a/3.0;
  let supply = bed/(bed+2.8);
  let reach = max(1.0,step.tip.x*(0.30+2.8*held.a)*(0.55+0.85*variation));
  let remaining = held*exp(-travel/reach);
  let distance = select(0.45*step.tip.y,travel,travel>0.0);
  let contact = 1.0-exp(-distance*(0.55+step.pressure)/max(1.0,0.9*step.tip.y));
  let capacity = 0.70+0.24*variation;
  let incoming = supply*contact;
  let amount = remaining.a*(1.0-incoming) + capacity*supply*incoming;
  let rgb = remaining.rgb*(1.0-incoming) + straight(source)*capacity*supply*incoming;
  nextLoad[i] = vec4f(rgb,amount);
}

@fragment fn tiltPaint(v: PatchVertex) -> Transfer {
  let step=steps[v.stepIndex];
  let pos=vec2i(v.pos.xy+step.origin);
  let here=paintAt(pos);
  let phase=u32(step.radius);
  let axis=select(vec2i(1,0),vec2i(0,1),(phase & 1u)!=0u);
  let parity=(pos.x*axis.x+pos.y*axis.y) & 1;
  let signToOther=select(-1,1,parity==i32(phase >> 1u));
  let offset=axis*signToOther; let q=pos+offset;
  if (any(q<vec2i(step.center)) || any(q>=vec2i(step.tip.xy))) { return here; }
  let other=paintAt(q); let locked=step.alphaLocked>0.5;
  if (locked && (here.color.a==0.0 || other.color.a==0.0)) { return here; }
  // Neighboring channels have slightly different drag. Both halves of a pair
  // use its same contact point, including across tile and page boundaries.
  let face=0.5*vec2f(pos+q);
  let mobility=0.84+0.16*sin(0.12*face.x+0.027*face.y)*sin(0.071*face.y-0.047*face.x);
  let flux=exchange(here.height,other.height,-0.82*mobility*dot(step.delta,vec2f(offset)),0.11,0.86);
  return transport(here,vec4f(straight(other.color),1.0)*max(0.0,flux),max(0.0,-flux),locked);
}
`;

// Align each interior tile edge between pairs in the current sweep. This lets each
// tile use the same small scratch texture without reading a partially updated pair.
export function flowTiles(box, phase) {
  const result=[];
  const [left,top,right,bottom]=box;
  function next(start,end,paired) {
    if (end-start<=384) return end;
    const stop=start+384;
    return paired && (stop&1)!==(phase>>1) ? stop-1 : stop;
  }
  for (let y=top;y<bottom;) {
    const b=next(y,bottom,(phase&1)===1);
    for (let x=left;x<right;) {
      const r=next(x,right,(phase&1)===0);
      result.push({origin:[x,y],size:[r-x,b-y]}); x=r;
    }
    y=b;
  }
  return result;
}

export function mapBounds(box,t,size) {
  const [l,u,r,b]=box;
  const points=[[l,u],[l,b],[r,u],[r,b]].map(([x,y])=>t ?
    [t.a*x-t.b*y+t.tx,t.b*x+t.a*y+t.ty] : [x,y]);
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  return [Math.max(0,Math.floor(Math.min(...xs))),Math.max(0,Math.floor(Math.min(...ys))),
    Math.min(size[0],Math.ceil(Math.max(...xs))),Math.min(size[1],Math.ceil(Math.max(...ys)))];
}
