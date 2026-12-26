// Size is in print points. The bitmap travels with its source so a saved
// painting reopens with the exact lettering that was originally drawn.
export const textFamily = 'Painter EB Garamond';
export function validLettering(spec) {
  return spec && typeof spec.value === 'string' && spec.value.length <= 4096 && !!spec.value.trim() &&
    ['regular','bold'].includes(spec.weight) && Number.isFinite(spec.size) && spec.size >= 1 && spec.size <= 600 &&
    (spec.shadow === undefined || typeof spec.shadow === 'boolean') &&
    [spec.shadowXPt,spec.shadowYPt].every(value=>value===undefined || Number.isFinite(value)) &&
    /^#[0-9a-f]{6}$/i.test(spec.color);
}

export function shadowInk(hex) {
  const [r,g,b]=hex.slice(1).match(/../g).map(channel=>parseInt(channel,16)/255);
  return .2126*r+.7152*g+.0722*b > .55 ? '#000000' : '#ffffff';
}
// Keep offsets in print points so zooming the editor does not change the saved shadow.
export function letteringShadow(spec) {
  const initial=Math.max(.25,Math.round(spec.size*.03*4)/4);
  return {color:shadowInk(spec.color)+'80', x:spec.shadowXPt??initial, y:spec.shadowYPt??initial};
}

function letteringFont(spec,dpi) {
  return (spec.weight==='bold'?'700 ':'400 ')+(spec.size*dpi/72)+'px "'+textFamily+'"';
}
function measureLettering(ctx,spec,dpi,wrapWidth,breakLongWords) {
  const em = spec.size * dpi / 72;
  const font = letteringFont(spec,dpi);
  ctx.font = font;
  const lines = spec.value.split('\n').flatMap(paragraph=>{
    if (!wrapWidth || ctx.measureText(paragraph).width<=wrapWidth) return [paragraph];
    const wrapped=[];
    let line='';
    for (const word of paragraph.trim().split(/\s+/)) {
      const candidate=line ? line+' '+word : word;
      if (line && ctx.measureText(candidate).width>wrapWidth) {wrapped.push(line);line=word;}
      else line=candidate;
      // Keep even unbroken text within the cover panel.
      if (breakLongWords && ctx.measureText(line).width>wrapWidth) {
        const token=line;
        line='';
        for (const ch of token) {
          if (line && ctx.measureText(line+ch).width>wrapWidth) {wrapped.push(line);line='';}
          line+=ch;
        }
      }
    }
    return [...wrapped,line];
  }), step = Math.ceil(em * 1.2);
  const metrics = lines.map(line => ctx.measureText(line));
  const left = Math.max(0, ...metrics.map(m => m.actualBoundingBoxLeft));
  const right = Math.max(...metrics.map(m => Math.max(m.width, m.actualBoundingBoxRight)));
  const top = Math.max(0, ...metrics.map((m, i) => m.actualBoundingBoxAscent - i * step));
  const bottom = Math.max(0, ...metrics.map((m, i) => m.actualBoundingBoxDescent + i * step));
  const shadow = spec.shadow && letteringShadow(spec);
  const dx=shadow ? shadow.x*dpi/72 : 0, dy=shadow ? shadow.y*dpi/72 : 0;
  // Equal padding on opposite sides keeps the foreground anchored as the shadow moves.
  const padX=2+Math.ceil(Math.abs(dx)), padY=2+Math.ceil(Math.abs(dy));
  const width = Math.ceil(left + right) + 2*padX, height = Math.ceil(top + bottom) + 2*padY;
  return {lines,step,left,top,shadow,dx,dy,padX,padY,width,height,font};
}

export async function drawLettering(spec, dpi, limit, wrapWidth, {breakLongWords=false,fitHeight,minSize=1,fitError='Shorten the subtitle or remove some line breaks.'}={}) {
  if (!validLettering(spec)) throw new Error('Enter text and a size between 1 and 600 pt.');
  const faces = await document.fonts.load(letteringFont(spec,dpi), spec.value);
  if (!faces.length) throw new Error('EB Garamond could not be loaded.');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  let layout=measureLettering(ctx,spec,dpi,wrapWidth,breakLongWords);
  // Fit a new cover before allocating pixels. Later edits use the chosen point size.
  if (fitHeight!==undefined && layout.height>fitHeight) {
    let low=minSize, high=Math.floor(spec.size);
    while (low<=high) {
      const size=Math.floor((low+high)/2);
      const trial=measureLettering(ctx,{...spec,size},dpi,wrapWidth,breakLongWords);
      if (trial.height<=fitHeight) {
        spec={...spec,size}; layout=trial; low=size+1;
      } else high=size-1;
    }
    if (layout.height>fitHeight) throw new Error(fitError);
  }
  const {lines,step,left,top,shadow,dx,dy,padX,padY,width,height,font}=layout;
  if (Math.max(width,height) > limit || width * height > 32000000)
    throw new Error('This text is too large to render. Reduce the size or split it across text layers.');
  canvas.width = width;
  canvas.height = height;
  ctx.font = font;
  if (shadow) {
    ctx.shadowColor=shadow.color;
    ctx.shadowOffsetX=dx;
    ctx.shadowOffsetY=dy;
  }
  ctx.fillStyle=spec.color;
  for (const [i,line] of lines.entries()) {
    ctx.fillText(line,padX+left,padY+top+i*step);
  }
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The browser could not render the text at this size.');
  return {blob, bitmap:await createImageBitmap(blob), text:{...spec}};
}
