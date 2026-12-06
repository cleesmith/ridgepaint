// All fitting and transforms use paper coordinates. The hold threshold uses screen pixels.
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const axis = angle => ({x:Math.cos(angle),y:Math.sin(angle)});
function project(p,a,b) {
  const dx=b.x-a.x, dy=b.y-a.y;
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy || 1)));
  return {x:a.x+t*dx,y:a.y+t*dy};
}
function lengths(points) {
  const sums=[0];
  for(let i=1;i<points.length;i++) sums.push(sums[i-1]+distance(points[i-1],points[i]));
  return sums;
}
function resample(points, count) {
  const sums=lengths(points), total=sums.at(-1), result=[];
  let i=1;
  for(let k=0;k<count;k++) {
    const target=total*k/(count-1);
    while(i<sums.length-1 && sums[i]<target)i++;
    const a=points[i-1], b=points[i], t=(target-sums[i-1])/(sums[i]-sums[i-1] || 1);
    result.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  }
  return result;
}
function average(points) {
  return points.reduce((c,p)=>({x:c.x+p.x/points.length,y:c.y+p.y/points.length}),{x:0,y:0});
}
function bounds(points, angle) {
  const u=axis(angle);
  let left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity;
  for(const p of points) {
    const x=p.x*u.x+p.y*u.y, y=-p.x*u.y+p.y*u.x;
    left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
  }
  const x=(right+left)/2,y=(top+bottom)/2;
  return {center:{x:x*u.x-y*u.y,y:x*u.y+y*u.x}, a:(right-left)/2,b:(bottom-top)/2,angle};
}
function fromLocal(box,x,y) {
  const u=axis(box.angle);
  return {x:box.center.x+x*u.x-y*u.y,y:box.center.y+x*u.y+y*u.x};
}
function ringArea(points) {
  return points.reduce((sum,p,i)=>{
    const q=points[(i+1)%points.length];return sum+p.x*q.y-p.y*q.x;
  },0)/2;
}
function polygonError(points,vertices) {
  const edges=vertices.map((p,i)=>[p,vertices[(i+1)%vertices.length]]);
  let sum=0;
  for(const p of points) {
    const d=Math.min(...edges.map(([a,b])=>distance(p,project(p,a,b))));
    sum+=d*d;
  }
  return Math.sqrt(sum/points.length);
}
// Start at the diameter, then add the point farthest from its current chord.
// Starting a triangle or rectangle in the middle of a side works the same as at a corner.
function cornerSets(points) {
  let max=0, ids=[0,1];
  for(let i=0;i<points.length;i++) for(let j=i+1;j<points.length;j++) {
    const d=distance(points[i],points[j]);
    if(d>max){max=d;ids=[i,j];}
  }
  const sets=[];
  while(ids.length<4){
    let best=-1, next=0;
    for(let k=0;k<ids.length;k++){
      const a=ids[k],b=ids[(k+1)%ids.length];
      for(let j=(a+1)%points.length;j!==b;j=(j+1)%points.length){
        const d=distance(points[j],project(points[j],points[a],points[b]));
        if(d>best){best=d;next=j;}
      }
    }
    ids.push(next);ids.sort((a,b)=>a-b);sets.push(ids.map(i=>points[i]));
  }
  return sets;
}
function rectangleBox(points,corners) {
  let x=0,y=0;
  for(let i=0;i<4;i++){
    const p=corners[i],q=corners[(i+1)%4],theta=Math.atan2(q.y-p.y,q.x-p.x);
    const size=distance(p,q);
    x+=size*Math.cos(4*theta);y+=size*Math.sin(4*theta);
  }
  return bounds(points,Math.atan2(y,x)/4);
}
function boxVertices(box) {
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>fromLocal(box,x*box.a,y*box.b));
}
function ellipseVertices(box,start,direction,count) {
  const u=axis(box.angle),dx=start.x-box.center.x,dy=start.y-box.center.y;
  const first=Math.atan2((-dx*u.y+dy*u.x)/box.b,(dx*u.x+dy*u.y)/box.a);
  return Array.from({length:count},(_,i)=>{
    const t=first+direction*2*Math.PI*i/count;
    return fromLocal(box,box.a*Math.cos(t),box.b*Math.sin(t));
  });
}

export function recognizeShape(trace, scale=1) {
  if(trace.length<2)return null;
  const points=resample(trace,81), start=trace[0], end=trace.at(-1);
  const size=bounds(points,0), diag=2*Math.hypot(size.a,size.b);
  if(diag*scale<18)return null;
  const chord=distance(start,end), traveled=lengths(trace).at(-1);
  if(chord>diag*.68 && traveled<chord*1.24 &&
      points.every(p=>distance(p,project(p,start,end))<Math.max(2/scale,.105*chord))){
    return {kind:'Line',center:start,start,end};
  }
  if(chord>Math.max(5/scale,diag*.22) || trace.length<4)return null;
  const ring=resample([...trace,start],97).slice(0,-1);
  const area=ringArea(ring),direction=Math.sign(area);
  if(Math.abs(area)<diag*diag*.035 || traveled>4*diag)return null;
  const [triangle,four]=cornerSets(ring);
  const center=average(ring);
  let xx=0,xy=0,yy=0;
  for(const p of ring){const dx=p.x-center.x,dy=p.y-center.y;xx+=dx*dx;xy+=dx*dy;yy+=dy*dy;}
  const ellipse=bounds(ring,Math.atan2(2*xy,xx-yy)/2);
  const box=rectangleBox(ring,four);
  const candidates=[
    {kind:'Triangle',center:average(triangle),vertices:triangle},
    {kind:'Rectangle',...box,vertices:boxVertices(box)},
    {kind:'Oval',...ellipse,vertices:ellipseVertices(ellipse,start,direction,64)}
  ];
  let best=null,score=Infinity;
  for(const shape of candidates){
    // Penalize overlapping/retraced edges as well as poor boundary fits.
    const perimeter=lengths([...shape.vertices,shape.vertices[0]]).at(-1);
    const rawPerimeter=traveled+chord;
    if(rawPerimeter>perimeter*1.30 || rawPerimeter<perimeter*.86)continue;
    const error=polygonError(ring,shape.vertices);
    if(error<score && error<diag*.045 && Math.abs(Math.abs(area)/Math.abs(ringArea(shape.vertices))-1)<.24){
      best=shape;score=error;
    }
  }
  return best && {...best,start,end,direction};
}
function startPolygon(vertices, start, direction) {
  const v=Math.sign(ringArea(vertices))===direction?vertices:[...vertices].reverse();
  let best=Infinity, index=0, first;
  for(let i=0;i<v.length;i++){
    const p=project(start,v[i],v[(i+1)%v.length]),d=distance(start,p);
    if(d<best){best=d;index=i;first=p;}
  }
  return [first,...v.slice(index+1),...v.slice(0,index+1),first];
}
export function shapePath(shape, pointer, constrain) {
  const {kind,center,start,end,direction}=shape;
  const theta=p=>Math.atan2(p.y-center.y,p.x-center.x);
  const angle=theta(pointer);
  if(kind==='Line'){
    const r=distance(center,pointer);
    const t=constrain?Math.round(angle/(Math.PI/12))*Math.PI/12:angle;
    return [start,{x:center.x+r*Math.cos(t),y:center.y+r*Math.sin(t)}];
  }
  const scale=Math.min(24,Math.max(.015,distance(pointer,center)/Math.max(1e-6,distance(end,center))));
  const rotation=angle-theta(end), c=Math.cos(rotation)*scale, s=Math.sin(rotation)*scale;
  let vertices;
  if(kind==='Oval'){
    const r=(shape.a+shape.b)/2;
    const box=constrain?{...shape,a:r,b:r}:shape;
    const count=Math.min(2048,Math.max(80,Math.ceil(Math.PI*Math.sqrt(scale*Math.max(box.a,box.b)/.12))));
    vertices=ellipseVertices(box,start,direction,count);vertices.push(vertices[0]);
  } else {
    vertices=shape.vertices;
    if(kind==='Rectangle' && constrain){
      const half=(shape.a+shape.b)/2;vertices=boxVertices({...shape,a:half,b:half});
    } else if(kind==='Triangle' && constrain){
      const r=vertices.reduce((sum,p)=>sum+distance(p,center)/3,0),first=theta(vertices[0]);
      vertices=vertices.map((_,i)=>{const u=axis(first+direction*i*2*Math.PI/3);return {x:center.x+r*u.x,y:center.y+r*u.y};});
    }
    vertices=startPolygon(vertices,start,direction);
  }
  return vertices.map(p=>({x:center.x+c*(p.x-center.x)-s*(p.y-center.y),y:center.y+s*(p.x-center.x)+c*(p.y-center.y)}));
}

// Transfer pen pressure and tilt by distance along the corrected path. Keep every
// corner as a sample and let the usual brush engine decide how closely to space dabs.
function brushPath(vertices,trace) {
  const old=lengths(trace),arc=lengths(vertices),total=arc.at(-1);
  const positions=arc.map((s,i)=>({s,xy:vertices[i]}));
  for(const s of old) positions.push({s:s*total/(old.at(-1)||1)});
  positions.sort((a,b)=>a.s-b.s);
  let edge=1,sample=1,previous=-1;
  const result=[];
  for(const {s,xy} of positions){
    if(s===previous)continue;
    previous=s;
    while(edge<arc.length-1 && arc[edge]<s)edge++;
    const t=(s-arc[edge-1])/(arc[edge]-arc[edge-1]||1);
    const a=vertices[edge-1],b=vertices[edge];
    const original=s*old.at(-1)/(total||1);
    while(sample<old.length-1 && old[sample]<original)sample++;
    const l=trace[sample-1],r=trace[sample],k=(original-old[sample-1])/(old[sample]-old[sample-1]||1);
    const p={x:xy?.x??a.x+(b.x-a.x)*t,y:xy?.y??a.y+(b.y-a.y)*t};
    for(const key of ['major','minor','pressure','tiltDegrees']) p[key]=l[key]+(r[key]-l[key])*k;
    p.angle=l.angle+Math.atan2(Math.sin(r.angle-l.angle),Math.cos(r.angle-l.angle))*k;
    result.push(p);
  }
  return result;
}

export function trackShape(scale, redraw, initialShift) {
  let trace=[], anchor, pointer, shape, timer, frame, shift=initialShift, tapped=false, pending=false;
  function paint(){
    frame=0;pending=false;
    const constrained=shift||tapped;
    const names={Oval:'Circle',Rectangle:'Square',Triangle:'Equilateral triangle',Line:'Line · 15°'};
    redraw(brushPath(shapePath(shape,pointer,constrained),trace),constrained?names[shape.kind]:shape.kind);
  }
  function request(){
    pending=true;
    if(!frame)frame=requestAnimationFrame(paint);
  }
  function trySnap(){
    shape=recognizeShape(trace,scale);
    if(shape){pointer=trace.at(-1);paint();}
  }
  return {
    point(p){
      if(shape){
        if(distance(pointer,p)*scale>.1){pointer=p;request();}
        return true;
      }
      if(!trace.length || distance(trace.at(-1),p)*scale>=.4){
        if(trace.length>=2048)trace=trace.filter((_,i)=>i%2===0);
        trace.push({...p});
      }
      if(!anchor || distance(anchor,p)*scale>=2.5){
        anchor={...p};clearTimeout(timer);
        if(trace.length>=2)timer=setTimeout(trySnap,520);
      }
      return false;
    },
    shift(held){if(held!==shift){shift=held;if(shape)request();}},
    secondFinger(){if(!shape)return false;tapped=!tapped;request();return true;},
    get snapped(){return Boolean(shape);},
    finish(commit){
      clearTimeout(timer);cancelAnimationFrame(frame);
      if(commit && pending)paint();
    }
  };
}
