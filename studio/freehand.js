// The outline stays in canvas pixels, including any portion traced beyond an edge.
export function freehandRegion(path,size) {
  if (path.length<6) return null;
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for (let i=0;i<path.length;i+=2) {
    left=Math.min(left,path[i]); right=Math.max(right,path[i]);
    top=Math.min(top,path[i+1]); bottom=Math.max(bottom,path[i+1]);
  }
  const x=Math.max(0,Math.floor(left)), y=Math.max(0,Math.floor(top));
  const width=Math.min(size.width,Math.ceil(right))-x, height=Math.min(size.height,Math.ceil(bottom))-y;
  return width>0 && height>0 ? {x,y,width,height,path} : null;
}

// Even-odd fill tested at pixel centers. Each row is packed least-significant bit first,
// the same mask layout used by Remove Background. Horizontal edges add no crossings.
export function freehandMask({x,y,width,height,path}) {
  const stride=Math.ceil(width/8), bits=new Uint8Array(stride*height), starts=new Map();
  for (let i=0,j=path.length-2;i<path.length;j=i,i+=2) {
    let lower=j, upper=i;
    if (path[lower+1]>path[upper+1]) [lower,upper]=[upper,lower];
    const low=path[lower+1], high=path[upper+1];
    const first=Math.max(0,Math.ceil(low-y-0.5)), end=Math.min(height,Math.ceil(high-y-0.5));
    if (first>=end) continue;
    const slope=(path[upper]-path[lower])/(high-low);
    const edge={startX:path[lower]-x,low:low-y,slope,end};
    if (!starts.has(first)) starts.set(first,[]);
    starts.get(first).push(edge);
  }
  const active=[], crossings=[];
  for (let row=0;row<height;row++) {
    let count=0;
    for (const edge of active) if (edge.end>row) active[count++]=edge;
    active.length=count;
    for (const edge of starts.get(row) ?? []) active.push(edge);
    crossings.length=active.length;
    for (let i=0;i<active.length;i++) {
      const edge=active[i];
      crossings[i]=edge.startX+(row+0.5-edge.low)*edge.slope;
    }
    crossings.sort((a,b)=>a-b);
    for (let i=0;i+1<crossings.length;i+=2) {
      const left=Math.max(0,Math.ceil(crossings[i]-0.5));
      const right=Math.min(width,Math.ceil(crossings[i+1]-0.5));
      if (left>=right) continue;
      const offset=row*stride, a=left>>3, b=(right-1)>>3;
      const firstByte=255<<(left&7), lastByte=255>>((8-(right&7))&7);
      if (a===b) bits[offset+a]|=firstByte & lastByte;
      else {
        bits[offset+a]|=firstByte;
        bits.fill(255,offset+a+1,offset+b);
        bits[offset+b]|=lastByte;
      }
    }
  }
  return bits;
}
