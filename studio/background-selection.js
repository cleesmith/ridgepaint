// The worker receives premultiplied RGBA from the selected WebGPU layer.
export function backgroundMask(pixels, width, height, seed, tolerance) {
  const stride = Math.ceil(width/8);
  const mask = new Uint8Array(stride * height);
  const straight = (i,k) => Math.round(pixels[4*i+k] * 255 / pixels[4*i+3]);
  const opaque = i => pixels[4*i+3] !== 0;
  const seeds = [];
  let rgb;
  if (seed) {
    const {x,y} = seed;
    if (x<0 || x>=width || y<0 || y>=height || !opaque(y*width+x)) {
      throw new Error('Tap a colored part of the background.');
    }
    const i = y*width+x;
    rgb = [straight(i,0),straight(i,1),straight(i,2)];
    seeds.push(i);
  } else {
    // Sample the perimeter of the artwork, including images surrounded by transparency.
    const bins = new Uint32Array(4096);
    let best = 0, total = 0;
    function key(i) { return (straight(i,0)>>4)*256 + (straight(i,1)>>4)*16 + (straight(i,2)>>4); }
    function edge(i,step,count) {
      for (let k=0; k<count; k++,i+=step) {
        if (!opaque(i)) continue;
        seeds.push(i);
        if (pixels[4*i+3] >= 16) {
          const bin=key(i);
          bins[bin]++;
          if (bins[bin]>bins[best]) best=bin;
          total++;
        }
        break;
      }
    }
    for (let y=0; y<height; y++) { edge(y*width,1,width); edge((y+1)*width-1,-1,width); }
    for (let x=0; x<width; x++) { edge(x,width,height); edge(x+(height-1)*width,-width,height); }
    if (!seeds.length) throw new Error('This layer is already transparent.');
    if (!total || bins[best]<total*0.18) throw new Error('The edge has several colors. Tap the background to choose one.');
    rgb = [0,0,0];
    for (const i of seeds) {
      if (pixels[4*i+3] >= 16 && key(i)===best) for(let k=0;k<3;k++) rgb[k]+=straight(i,k);
    }
    rgb=rgb.map(v=>Math.round(v/bins[best]));
  }
  const limit = Math.round(tolerance*2.55);
  function matches(x,y) {
    if (mask[y*stride+(x>>3)] & (1<<(x&7))) return false;
    const i=y*width+x;
    return opaque(i) && Math.abs(straight(i,0)-rgb[0])<=limit &&
      Math.abs(straight(i,1)-rgb[1])<=limit && Math.abs(straight(i,2)-rgb[2])<=limit;
  }
  let count=0;
  // Grow horizontal spans, searching the neighboring rows only across each span.
  while (seeds.length) {
    const i=seeds.pop(), y=Math.floor(i/width);
    let x=i-y*width;
    if (!matches(x,y)) continue;
    while (x>0 && matches(x-1,y)) x--;
    let above=false, below=false;
    while (x<width && matches(x,y)) {
      mask[y*stride+(x>>3)] |= 1<<(x&7);
      count++;
      const up=y>0 && matches(x,y-1), down=y+1<height && matches(x,y+1);
      if (up && !above) seeds.push((y-1)*width+x);
      if (down && !below) seeds.push((y+1)*width+x);
      above=up; below=down; x++;
    }
  }
  if (!count) throw new Error('No matching edge pixels. Tap the background to choose a color.');
  if (!seed) {
    let remaining=false;
    for (let y=0;y<height && !remaining;y++) {
      for (let x=0;x<width;x++) {
        if (opaque(y*width+x) && !(mask[y*stride+(x>>3)] & (1<<(x&7)))) {remaining=true;break;}
      }
    }
    if (!remaining) throw new Error('Auto selected the whole layer. Lower Tolerance or tap the area you want to erase.');
  }
  return mask;
}
