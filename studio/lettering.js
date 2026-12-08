// Size is in print points. The bitmap travels with its source so a saved
// painting reopens with the exact lettering that was originally drawn.
export const textFamily = 'Painter EB Garamond';
export function validLettering(spec) {
  return spec && typeof spec.value === 'string' && spec.value.length <= 4096 && !!spec.value.trim() &&
    ['regular','bold'].includes(spec.weight) && Number.isFinite(spec.size) && spec.size >= 1 && spec.size <= 600 &&
    /^#[0-9a-f]{6}$/i.test(spec.color);
}

export async function drawLettering(spec, dpi, limit, wrapWidth) {
  if (!validLettering(spec)) throw new Error('Enter text and a size between 1 and 600 pt.');
  const em = spec.size * dpi / 72;
  const font = (spec.weight === 'bold' ? '700 ' : '400 ') + em + 'px "' + textFamily + '"';
  const faces = await document.fonts.load(font, spec.value);
  if (!faces.length) throw new Error('EB Garamond could not be loaded.');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  const lines = spec.value.split('\n').flatMap(paragraph=>{
    if (!wrapWidth || ctx.measureText(paragraph).width<=wrapWidth) return [paragraph];
    const wrapped=[];
    let line='';
    for (const word of paragraph.trim().split(/\s+/)) {
      const candidate=line ? line+' '+word : word;
      if (line && ctx.measureText(candidate).width>wrapWidth) {wrapped.push(line);line=word;}
      else line=candidate;
    }
    return [...wrapped,line];
  }), step = Math.ceil(em * 1.2);
  const metrics = lines.map(line => ctx.measureText(line));
  const left = Math.max(0, ...metrics.map(m => m.actualBoundingBoxLeft));
  const right = Math.max(...metrics.map(m => Math.max(m.width, m.actualBoundingBoxRight)));
  const top = Math.max(0, ...metrics.map((m, i) => m.actualBoundingBoxAscent - i * step));
  const bottom = Math.max(0, ...metrics.map((m, i) => m.actualBoundingBoxDescent + i * step));
  const width = Math.ceil(left + right) + 4, height = Math.ceil(top + bottom) + 4;
  if (Math.max(width,height) > limit || width * height > 32000000)
    throw new Error('This text is too large to render. Reduce the size or split it across text layers.');
  canvas.width = width;
  canvas.height = height;
  ctx.font = font;
  ctx.fillStyle = spec.color;
  for (const [i,line] of lines.entries()) ctx.fillText(line, 2 + left, 2 + top + i * step);
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('The browser could not render the text at this size.');
  return {blob, bitmap:await createImageBitmap(blob), text:{...spec}};
}
