// Locate the brush in the fitted bitmap's own grid, even after a layer transform.
export function pixelGrid(bitmap, pose, size) {
  const angle = pose?.angle ?? 0, scale = pose?.scale ?? 1;
  const c = Math.cos(angle), s = Math.sin(angle);
  const width = bitmap?.width ?? 0, height = bitmap?.height ?? 0;
  const cx = pose?.x ?? 0, cy = pose?.y ?? 0;
  const scaleY = pose?.scaleY ?? scale;
  const half = size * scale / 2, halfHeight = size * scaleY / 2;
  const offset = size % 2 === 0 ? 1 : 0.5;
  function cell(point) {
    const dx=point.x-cx, dy=point.y-cy;
    return {x:Math.floor((dx*c+dy*s)/scale+width/2),y:Math.floor((dy*c-dx*s)/scaleY+height/2)};
  }
  function center(x,y) {
    const dx=(x+offset-width/2)*scale, dy=(y+offset-height/2)*scaleY;
    return {x:cx+dx*c-dy*s,y:cy+dx*s+dy*c};
  }
  function stamp(marks,x,y) {
    const p=center(x,y);
    marks.push(p.x,p.y,half,halfHeight,c,s,1,1);
  }
  let previous;
  return {
    footprint(point) {
      const {x,y}=cell(point);
      return {...center(x,y),size:2*half,...(half===halfHeight ? {} : {height:2*halfHeight}),angle};
    },
    sample(point,marks) {
      const hit=cell(point);
      if (!previous) stamp(marks,hit.x,hit.y);
      else {
        // Fill the crossed cells when the pointer jumps between events.
        const dx=hit.x-previous.x, dy=hit.y-previous.y;
        const steps=Math.max(Math.abs(dx),Math.abs(dy));
        for (let i=1;i<=steps;i++) stamp(marks,previous.x+Math.round(dx*i/steps),previous.y+Math.round(dy*i/steps));
      }
      previous=hit;
    }
  };
}
