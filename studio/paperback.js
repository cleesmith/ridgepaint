// All print geometry starts in inches. Only the raster backing store is rounded.
import {drawLettering} from './lettering.js?v=122';
import {blankLayer} from './layer-stack.js?v=97';

export const defaultCoverSurface = 'plain';
export const stocks = {
  'bw-white': ['Black ink · white paper', .002252, 24, 828],
  'bw-cream': ['Black ink · cream paper', .0025, 24, 776],
  'standard-color': ['Standard color · white paper', .002252, 72, 600],
  'premium-color': ['Premium color · white paper', .002347, 24, 828]
};
export const panelWidth = 1838, panelHeight = 2775;
// The outer bleed belongs to the panel. Both fold coordinates are pixel edges.
export function panelPaintRange(role, width) {
  if (role==='front') return [width-panelWidth,width];
  if (role==='back') return [0,panelWidth];
  if (role==='logo') return [panelWidth,width-panelWidth];
  return undefined;
}
// An EPUB cover is one full-resolution front panel. Keep its identity separate
// from both paperback settings and a custom canvas of the same dimensions.
export const epubSize = Object.freeze({width:panelWidth,height:panelHeight,dpi:300});
export function coverMetadata({kind,pages,paper,guides}) {
  return kind==='epub' ? {kind,guides} : {pages,paper,guides};
}
export function dimensions({kind, pages, paper}) {
  if (kind==='epub') return epubSize;
  if (!Number.isInteger(pages) || pages < 24 || pages > 830 || !Object.hasOwn(stocks,paper))
    throw new Error('Enter a whole interior page count from 24 to 830 and select a paper.');
  const printPages = Math.ceil(pages / 2) * 2;
  const spine = printPages * stocks[paper][1], inches = 12.25 + spine;
  return {printPages, spine, inches, width:Math.round(inches*300), height:panelHeight, dpi:300};
}
// The spine's print width is fractional. The small image fits between
// the two raster panel edges with a 1/16-inch inset on each side.
export const publisherLogoSize={width:192,height:160};
const spineFootHeight=publisherLogoSize.height, spineImageLimit=512;
function spineFootWidth(width) {return width-2*panelWidth-37.5;}
// The smallest layer transform is 1/64. Leave both fold insets intact.
export function canFitSpineLogo(book) {
  try {return spineFootWidth(dimensions(book).width)>=publisherLogoSize.width/64;}
  catch {return false;}
}
export function spineImageSizes(book) {
  const {spine,dpi,width,height}=dimensions(book);
  const scale=Math.min(1,spineFootWidth(width)/publisherLogoSize.width);
  return {
    full:{width:Math.ceil(spine*dpi-1e-9),height},
    foot:publisherLogoSize,
    fitted:scale>=1/64 ? {width:Math.round(scale*publisherLogoSize.width),height:Math.round(scale*spineFootHeight)} : null
  };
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
    throw new Error('Choose an image of at least 1838 × 2775 px. This image is '+bitmap.width+' × '+bitmap.height+' px.');
}
// Panel artwork uses the same layer, transform and visibility path as any placed image.
// Keep the original photo and crop so Cover can reposition it without resampling a crop.
// Layer order is bottom to top. The Layers panel displays it in reverse.
export const epubRoles=['background','front','frontTitle','frontSubtitle','frontAuthor'];
export const coverRoles=[...epubRoles,'logo','spineTitle','spineAuthor','back','backText'];
export const coverParts=['background','front','logo','back'];
export const coverLayerNames={background:'Background color',front:'Front cover image',frontTitle:'Front title text',
  frontSubtitle:'Front subtitle text',frontAuthor:'Front author text',logo:'Spine image',spineTitle:'Spine title text',
  spineAuthor:'Spine author text',back:'Back cover image',backText:'Back text'};
export function coverTextRole(role) {return coverRoles.includes(role) && !coverParts.includes(role);}
export const epubLayerNames={background:'Background color',front:'Cover image',frontTitle:'Title text',
  frontSubtitle:'Subtitle text',frontAuthor:'Author text'};
export function coverLayer(role,names=coverLayerNames) {
  return {...blankLayer(),coverRole:role,name:names[role],
    visible:!['back','logo','frontTitle','frontSubtitle','frontAuthor'].includes(role)};
}
export async function coverLayerImage(part,value,width) {
  const canvas=document.createElement('canvas');
  const logoScale=part==='logo' ? Math.min(1,spineImageLimit/Math.max(value.bitmap.width,value.bitmap.height)) : 1;
  canvas.width=part==='background' ? width : part==='logo' ? Math.max(1,Math.round(value.bitmap.width*logoScale)) : panelWidth;
  canvas.height=part==='logo' ? Math.max(1,Math.round(value.bitmap.height*logoScale)) : panelHeight;
  try {
    const ctx=canvas.getContext('2d');
    ctx.imageSmoothingQuality='high';
    if (part==='background') {
      if (!value.usePaper) {ctx.fillStyle=value.color;ctx.fillRect(0,0,width,panelHeight);}
      if (value.backColor) {ctx.fillStyle=value.backColor;ctx.fillRect(0,0,panelWidth,panelHeight);}
    } else if (part==='logo') {
      ctx.drawImage(value.bitmap,0,0,canvas.width,canvas.height);
    } else {
      ctx.drawImage(value.bitmap,...cropRect(value),0,0,panelWidth,panelHeight);
    }
    return {bitmap:await createImageBitmap(canvas),material:{part,value}};
  } finally {canvas.width=canvas.height=1;}
}

export function coverLayerEdits(layer,image,width) {
  const part=image.material.part;
  const x=part==='front' ? width-panelWidth/2 : part==='back' ? panelWidth/2 : width/2;
  const scale=part==='logo' ? Math.max(1/64,Math.min(1,Math.max(1,spineFootWidth(width))/image.bitmap.width,spineFootHeight/image.bitmap.height)) : 1;
  return [{tool:'image',layer,image,marks:[],drawn:0,intoBlank:true},
    {tool:'transform',layer,pose:{x,y:part==='logo'?panelHeight-210:panelHeight/2,scale,angle:0}}];
}
export const backTextWidth=1575;
const backTextHeight=1850;
export function backCoverGuide(height) {
  const bleed=37.5, fold=6.125*300;
  return {left:2*bleed,right:fold-bleed,top:2*bleed,bottom:height-2*bleed};
}

export function backCoverBarcode(height) {
  return {x:6.125*300-675,y:height-37.5-435,width:600,height:360};
}

// Fit above or beside the barcode, using the closest position at the largest allowed scale.
// The entire rotated bitmap, including the shadow, stays 1/16 inch inside the guides.
export function backTextPlacement(pose,bitmap,height,allowShrink=false) {
  const guide=backCoverGuide(height), inset=300/16;
  const c=Math.abs(Math.cos(pose.angle)), s=Math.abs(Math.sin(pose.angle));
  const w=bitmap.width*pose.scale, h=bitmap.height*(pose.scaleY ?? pose.scale);
  const width=c*w+s*h, depth=s*w+c*h;
  const barcode=backCoverBarcode(height);
  let best=null, bestFactor=0, bestDistance=Infinity;
  for (const area of [{...guide,bottom:barcode.y},{...guide,right:barcode.x}]) {
    const factor=Math.min(1,(area.right-area.left-2*inset)/width,(area.bottom-area.top-2*inset)/depth);
    if (factor<1-1e-10 && (!allowShrink || factor*Math.min(pose.scale,pose.scaleY??pose.scale)<1/64)) continue;
    const halfW=width*factor/2, halfH=depth*factor/2;
    const x=Math.max(area.left+inset+halfW,Math.min(area.right-inset-halfW,pose.x));
    const y=Math.max(area.top+inset+halfH,Math.min(area.bottom-inset-halfH,pose.y));
    const distance=Math.hypot(x-pose.x,y-pose.y);
    if (factor<bestFactor || (factor===bestFactor && distance>=bestDistance)) continue;
    bestFactor=factor; bestDistance=distance;
    best={...pose,x,y,scale:pose.scale*factor};
    if (pose.scaleY!==undefined) best.scaleY=pose.scaleY*factor;
  }
  return best;
}

export function coverTextSpec(role,color='#191919',titleSize=34) {
  if (role==='frontSubtitle') return {value:'',weight:'regular',color,size:Math.max(1,Math.min(26,Math.round(titleSize*.78)))};
  const title=role.endsWith('Title');
  return {value:'',weight:title?'bold':'regular',color,size:role.startsWith('spine')?14:title?34:role==='backText'?18:22};
}

// Measure the placed title, including any rotation or stretch, at 300 dpi.
export function subtitleSpace(title,author) {
  function halfHeight({bitmap,pose}) {
    return (Math.abs(Math.sin(pose.angle))*bitmap.width*pose.scale+
      Math.abs(Math.cos(pose.angle))*bitmap.height*(pose.scaleY??pose.scale))/2;
  }
  const top=title ? title.pose.y+halfHeight(title)+300 : 840;
  const bottom=author ? author.pose.y-halfHeight(author)-60 : 2200;
  return {top,height:bottom-top};
}

export function subtitlePlacement(bitmap,width,top,previous) {
  // Anchor even a short line at the left edge of the front text area.
  const columnLeft=width-panelWidth+(1800-backTextWidth)/2;
  const pose=previous ? {...previous.pose} : {x:columnLeft+bitmap.width/2,y:top+bitmap.height/2,scale:1,angle:0};
  if (previous) {
    // A Stage 113 subtitle at its default position moves to the left on Apply.
    const oldDefault=pose.x===width-panelWidth+900 && pose.angle===0 && pose.scale===1 &&
      (pose.scaleY??1)===1 && !pose.flipX;
    const dx=(bitmap.width-previous.bitmap.width)*pose.scale/2;
    const dy=(bitmap.height-previous.bitmap.height)*(pose.scaleY??pose.scale)/2;
    pose.x=oldDefault ? columnLeft+bitmap.width/2 : pose.x+dx*Math.cos(pose.angle)-dy*Math.sin(pose.angle);
    pose.y+=dx*Math.sin(pose.angle)+dy*Math.cos(pose.angle);
  }
  const c=Math.abs(Math.cos(pose.angle)),s=Math.abs(Math.sin(pose.angle));
  const w=bitmap.width*pose.scale,h=bitmap.height*(pose.scaleY??pose.scale);
  const halfW=(c*w+s*h)/2,halfH=(s*w+c*h)/2;
  const left=width-panelWidth+56.25,right=width-93.75;
  if (halfW*2>right-left || halfH*2>panelHeight-187.5)
    throw new Error(width===panelWidth ? 'Reduce Size (pt) or shorten the subtitle to fit the cover.' :
      'Reduce Size (pt) or shorten the subtitle to fit the front cover.');
  pose.x=Math.max(left+halfW,Math.min(right-halfW,pose.x));
  pose.y=Math.max(93.75+halfH,Math.min(panelHeight-93.75-halfH,pose.y));
  return pose;
}

function letteringRoom(role,withLogo) {
  if (role==='spineTitle') return 1420;
  if (role==='spineAuthor') return withLogo?790:930;
  return backTextWidth;
}

export function coverTextPose(role,bitmap,width,withLogo=false) {
  if (role==='frontSubtitle') return subtitlePlacement(bitmap,width,subtitleSpace().top);
  const spine=role.startsWith('spine'),title=role.endsWith('Title'),back=role==='backText';
  const room=letteringRoom(role,withLogo);
  const scale=Math.max(1/64,Math.min(1,room/bitmap.width,(spine?Math.max(1,width-2*panelWidth-37.5):back?backTextHeight:500)/bitmap.height));
  const spineY=title?860:withLogo?2060:2130;
  return {x:spine?width/2:back?panelWidth/2:width-panelWidth+900,y:spine?spineY:back?1120:title?480:2330,
    scale,angle:spine?Math.PI/2:0};
}

// Choose the higher-contrast ink for the selected back and spine.
function coverInk(color) {
  const [r,g,b]=color.slice(1).match(/../g).map(hex=>{
    const c=parseInt(hex,16)/255;
    return c<=.04045 ? c/12.92 : ((c+.055)/1.055)**2.4;
  });
  return .2126*r+.7152*g+.0722*b>.179 ? '#000000' : '#ffffff';
}

export async function newBook(options,limit,surfacePaper=options.surfacePaper ?? defaultCoverSurface) {
  const epub=options.kind==='epub', size=dimensions(options);
  const cover=coverMetadata({...options,guides:true});
  const roles=epub ? epubRoles : coverRoles;
  const layers=roles.map(role=>coverLayer(role,epub ? epubLayerNames : coverLayerNames)),history=[],front={};
  let original,logoBitmap;
  try {
    if (!epub && options.writerCover) {
      const {blob,color,publisherLogo}=options.writerCover;
      original=await createImageBitmap(blob);
      const materials={background:{color},front:{bitmap:original,blob,x:.5,y:.5}};
      if (publisherLogo && options.includeLogo!==false && canFitSpineLogo(options)) {
        logoBitmap=await createImageBitmap(publisherLogo);
        materials.logo={bitmap:logoBitmap,blob:publisherLogo,x:.5,y:.5};
        layers[roles.indexOf('logo')].visible=true;
      }
      for (const [part,value] of Object.entries(materials)) {
        const image=await coverLayerImage(part,value,size.width);
        history.push(...coverLayerEdits(roles.indexOf(part),image,size.width));
      }
    }
    for (const area of (epub ? ['front'] : ['front','spine'])) {
      if(area==='spine' && size.printPages<80) continue;
      for (const field of ['title','author']) {
        const value=options[field]?.trim();
        if(!value || (!epub && !options[area])) continue;
        const role=area+(field==='title'?'Title':'Author'), layer=roles.indexOf(role);
        const ink=area==='spine' && options.writerCover ? coverInk(options.writerCover.color) : undefined;
        const spec={...coverTextSpec(role,ink),value};
        const ctx=document.createElement('canvas').getContext('2d');
        const font=(field==='title'?'700 ':'400 ')+'100px "Painter EB Garamond"';
        await document.fonts.load(font,value);ctx.font=font;
        const room=letteringRoom(role,!!logoBitmap);
        spec.size=Math.max(1,Math.min(spec.size,Math.floor(72*room/(3*ctx.measureText(value).width))));
        const image=await drawLettering(spec,300,limit);
        const pose=coverTextPose(role,image.bitmap,size.width,!!logoBitmap);
        if (area==='front') front[field]={bitmap:image.bitmap,pose,size:spec.size};
        layers[layer].visible=true;
        history.push({tool:'image',image,layer,marks:[],drawn:0},
          {tool:'transform',layer,pose});
      }
    }
    if (options.subtitle?.trim()) {
      const layer=roles.indexOf('frontSubtitle');
      const spec={...coverTextSpec('frontSubtitle',undefined,front.title?.size),value:options.subtitle};
      const space=subtitleSpace(front.title,front.author);
      const image=await drawLettering(spec,300,limit,backTextWidth,{breakLongWords:true,fitHeight:space.height});
      layers[layer].visible=true;
      history.push({tool:'image',image,layer,marks:[],drawn:0});
      history.push({tool:'transform',layer,pose:subtitlePlacement(image.bitmap,size.width,space.top)});
    }
    if (!epub && options.blurb?.trim()) {
      const layer=roles.indexOf('backText');
      const spec={...coverTextSpec('backText',options.writerCover ? coverInk(options.writerCover.color) : undefined),value:options.blurb};
      const fitError='The blurb needs more room above the barcode. Shorten it or remove blank lines.';
      if (spec.value.length>4096) throw new Error(fitError);
      // Reflow at real print sizes. Never scale the finished lettering below 10 pt.
      const image=await drawLettering(spec,300,limit,backTextWidth,
        {breakLongWords:true,fitHeight:backTextHeight,minSize:10,fitError});
      const start=coverTextPose('backText',image.bitmap,size.width);
      const pose=backTextPlacement({...start,scale:1},image.bitmap,size.height);
      if (!pose || pose.y+image.bitmap.height/2>backCoverBarcode(size.height).y) {
        image.bitmap.close();
        throw new Error(fitError);
      }
      layers[layer].visible=true;
      history.push({tool:'image',image,layer,marks:[],drawn:0},{tool:'transform',layer,pose});
    }
    return {size:{width:size.width,height:size.height,dpi:300},cover,layers,history,selectedLayer:roles.indexOf('front'),
      order:layers.map((_,i)=>i),future:[],sheet:{paper:surfacePaper,fill:null}};
  } catch(error) { original?.close();logoBitmap?.close();for(const e of history) e.image?.bitmap.close();throw error; }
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
