// All print geometry starts in inches. Only the raster backing store is rounded.
import {drawLettering} from './lettering.js?v=87';
import {blankLayer} from './layer-stack.js?v=88';

export const stocks = {
  'bw-white': ['Black ink · white paper', .002252, 24, 828],
  'bw-cream': ['Black ink · cream paper', .0025, 24, 776],
  'standard-color': ['Standard color · white paper', .002252, 72, 600],
  'premium-color': ['Premium color · white paper', .002347, 24, 828]
};
export const panelWidth = 1838, panelHeight = 2775;
export function dimensions({pages, paper}) {
  if (!Number.isInteger(pages) || pages < 24 || pages > 830 || !Object.hasOwn(stocks,paper))
    throw new Error('Enter a whole interior page count from 24 to 830 and select a paper.');
  const printPages = Math.ceil(pages / 2) * 2;
  const spine = printPages * stocks[paper][1], inches = 12.25 + spine;
  return {printPages, spine, inches, width:Math.round(inches*300), height:panelHeight, dpi:300};
}
export function stockWarning(cover) {
  const {printPages}=dimensions(cover), [,,min,max]=stocks[cover.paper];
  return printPages<min || printPages>max ? 'KDP accepts '+min+'–'+max+' pages for this ink and paper. Change the stock or page count before PDF export.' : '';
}
export function cropRect({bitmap,x,y}) {
  const scale=Math.max(panelWidth/bitmap.width,panelHeight/bitmap.height);
  const width=panelWidth/scale, height=panelHeight/scale;
  return [(bitmap.width-width)*x,(bitmap.height-height)*y,width,height];
}
export function checkPhoto(bitmap) {
  if(bitmap.width<panelWidth || bitmap.height<panelHeight)
    throw new Error('Both panels need at least 1838 × 2775 px. This image is '+bitmap.width+' × '+bitmap.height+' px.');
}
export function coverGround(cover) {
  if (!cover || !(cover.front || cover.back || cover.backColor)) return null;
  const {width,height}=dimensions(cover);
  const canvas=document.createElement('canvas');
  canvas.width=width; canvas.height=height;
  const ctx=canvas.getContext('2d');
  ctx.imageSmoothingQuality='high';
  if (cover.backColor) { ctx.fillStyle=cover.backColor;ctx.fillRect(0,0,panelWidth,height); }
  for(const side of ['back','front']) {
    const photo=cover[side];
    if(photo) ctx.drawImage(photo.bitmap,...cropRect(photo),side==='front'?width-panelWidth:0,0,panelWidth,height);
  }
  return canvas;
}
export async function newBook(options,limit) {
  const {pages,paper}=options, size=dimensions(options);
  const cover={pages,paper,guides:true,backColor:null};
  const layers=[{...blankLayer(),name:'Artwork'}], history=[];
  try {
    for (const area of ['front','spine']) {
      if(area==='spine' && size.printPages<80) continue;
      for (const field of ['title','author']) {
        const value=options[field]?.trim();
        if(!value || !options[area]) continue;
        const spine=area==='spine', title=field==='title';
        const spec={value,weight:title?'bold':'regular',color:'#191919',size:spine?14:(title?34:22)};
        // Fit long titles before rasterizing so the intermediate bitmap fits the device too.
        const ctx=document.createElement('canvas').getContext('2d');
        const font=(title?'700 ':'400 ')+'100px "Painter EB Garamond"';
        await document.fonts.load(font,value);ctx.font=font;
        const room=spine?(title?1420:930):1575;
        spec.size=Math.max(1,Math.min(spec.size,Math.floor(72*room/(3*ctx.measureText(value).width))));
        const image=await drawLettering(spec,300,limit);
        const scale=Math.min(1,room/image.bitmap.width,(spine?(size.spine-.125)*300:500)/image.bitmap.height);
        const x=spine ? size.width/2 : size.width-panelWidth+900;
        const y=spine ? (title?860:2130) : (title?480:2330);
        const layer=layers.length;
        layers.push({...blankLayer(),name:(spine?'Spine ':'Front ')+field});
        history.push({tool:'image',image,layer,marks:[],drawn:0},
          {tool:'transform',layer,pose:{x,y,scale,angle:spine?Math.PI/2:0}});
      }
    }
    return {size:{width:size.width,height:size.height,dpi:300},cover,layers,history,selectedLayer:0,
      order:layers.map((_,i)=>i),future:[],sheet:{paper:'plain',fill:null}};
  } catch(error) { for(const e of history) e.image?.bitmap.close();throw error; }
}

// The PDF MediaBox uses the unrounded physical width. Guides are a DOM overlay
// and never enter the exported image. The printer can stamp its own barcode.
export async function printCover(canvas,cover,signal) {
  const warning=stockWarning(cover);
  if(warning) throw new Error(warning);
  const surface=document.createElement('canvas');
  surface.width=canvas.width;surface.height=canvas.height;
  const ctx=surface.getContext('2d',{alpha:false,willReadFrequently:true});
  // Capture synchronously while WebGPU's presented texture is still available.
  ctx.drawImage(canvas,0,0);
  try {
    if(typeof CompressionStream!=='function') {
      const jpg=await new Promise(resolve=>surface.toBlob(resolve,'image/jpeg',1));
      if(!jpg) throw new Error('Could not capture the cover.');
      return paperbackPdf(jpg,cover,'DCTDecode');
    }
    let y=0;
    const rows=new ReadableStream({pull(stream) {
      signal?.throwIfAborted();
      const lines=Math.min(64,surface.height-y);
      const {data}=ctx.getImageData(0,y,surface.width,lines);
      const rgb=new Uint8Array(surface.width*lines*3);
      for(let i=0,j=0;i<data.length;i+=4) {
        rgb[j++]=data[i];rgb[j++]=data[i+1];rgb[j++]=data[i+2];
      }
      stream.enqueue(rgb);y+=lines;
      if(y===surface.height) stream.close();
    }});
    const compressed=await new Response(rows.pipeThrough(new CompressionStream('deflate'))).blob();
    return paperbackPdf(compressed,cover,'FlateDecode');
  } finally { surface.width=surface.height=1; }
}
export function paperbackPdf(image,cover,filter) {
  const d=dimensions(cover);
  const warning=stockWarning(cover);
  if(warning) throw new Error(warning);
  const w=Number((d.inches*72).toFixed(6)), h=666;
  const paint='q\n'+w+' 0 0 '+h+' 0 0 cm\n/Art Do\nQ\n1 g 279 27 144 86.4 re f\n';
  const parts=[], offsets=[0];
  let count=0;
  function add(part) { parts.push(part);count+=typeof part==='string'?part.length:part.size; }
  function object(number,...items) {
    offsets[number]=count;add(number+' 0 obj\n');
    for(const item of items) add(item);
    add('\nendobj\n');
  }
  add('%PDF-1.4\n');
  object(1,'<< /Type /Catalog /Pages 2 0 R >>');
  object(2,'<< /Type /Pages /Count 1 /Kids [3 0 R] >>');
  object(3,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+w+' '+h+'] /Resources << /XObject << /Art 4 0 R >> >> /Contents 5 0 R >>');
  object(4,'<< /Type /XObject /Subtype /Image /Width '+d.width+' /Height '+d.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /'+filter+' /Length '+image.size+' >>\nstream\n',image,'\nendstream');
  object(5,'<< /Length '+paint.length+' >>\nstream\n',paint,'endstream');
  const xref=count;
  add('xref\n0 6\n0000000000 65535 f \n');
  for(const offset of offsets.slice(1)) add(String(offset).padStart(10,'0')+' 00000 n \n');
  add('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  return new Blob(parts,{type:'application/pdf'});
}
