import {openImage} from './image-files.js?v=50';
import {panelWidth,panelHeight,publisherLogoSize} from './paperback.js?v=127';

// One shared slot. Compare and remove in the same transaction so a late tab
// cannot consume the next book, even if both proofs have the same page count.
function takeCover(token,pages) {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('WriterPainter',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('transfers');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      try {
        const tx=db.transaction('transfers','readwrite');
        const store=tx.objectStore('transfers');
        const read=store.get('paperback');
        let cover;
        read.onsuccess=()=>{
          if (read.result?.token===token && read.result.pages===pages) {
            cover=read.result;
            store.delete('paperback');
          }
        };
        tx.oncomplete=()=>resolve(cover);
        tx.onabort=()=>reject(tx.error);
      } catch(error) {reject(error);}
      finally {db.close();}
    };
  });
}

// Group similar colors along the edges, then average only the largest group.
// This keeps a small title or a face in the center from tinting the whole back.
function edgeColor(bitmap) {
  const canvas=document.createElement('canvas');
  canvas.width=64;canvas.height=96;
  const ctx=canvas.getContext('2d');
  ctx.drawImage(bitmap,0,0,64,96);
  const data=ctx.getImageData(0,0,64,96).data, groups=new Map();
  let best={count:0};
  for (let y=0;y<96;y++) for (let x=0;x<64;x++) {
    if (x>=6 && x<58 && y>=8 && y<88) continue;
    const i=(y*64+x)*4;
    if (data[i+3]<128) continue;
    const r=data[i],g=data[i+1],b=data[i+2];
    const key=(r>>5)*64+(g>>5)*8+(b>>5);
    const group=groups.get(key)??{count:0,r:0,g:0,b:0};
    group.count++;group.r+=r;group.g+=g;group.b+=b;
    groups.set(key,group);
    if (group.count>best.count) best=group;
  }
  return best.count ? '#'+[best.r,best.g,best.b].map(v=>Math.round(v/best.count).toString(16).padStart(2,'0')).join('') : '#ffffff';
}

// Keep the original in Writer. Center the whole mark on a transparent layer.
async function spineLogo(source) {
  const {bitmap,blob}=await openImage(source,null);
  const {width,height}=publisherLogoSize;
  try {
    if (bitmap.width===width && bitmap.height===height) return blob;
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d');
    const scale=Math.min(width/bitmap.width,height/bitmap.height);
    const w=bitmap.width*scale,h=bitmap.height*scale;
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(bitmap,(width-w)/2,(height-h)/2,w,h);
    const png=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
    if (!png) throw new Error('Could not prepare the spine image.');
    return png;
  } finally {bitmap.close();}
}

export async function readWriterCover(token,pages) {
  if (!/^[0-9a-f]{32}$/.test(token)) throw new Error('Invalid Writer link.');
  const record=await takeCover(token,pages);
  if (!record) throw new Error('This Writer link was already used or replaced.');
  const {bitmap,blob}=await openImage(record.cover,null);
  try {
    if (bitmap.width!==panelWidth || bitmap.height!==panelHeight) throw new Error('Unexpected cover size.');
    let publisherLogo,logoError=false;
    if (record.publisherLogo) {
      try {publisherLogo=await spineLogo(record.publisherLogo);}
      catch {logoError=true;}
    }
    return {blob,publisherLogo,logoError,color:edgeColor(bitmap),title:record.title,author:record.author,
      subtitle:typeof record.subtitle==='string' && record.subtitle.trim() ? record.subtitle : '',
      blurb:typeof record.blurb==='string' ? record.blurb : ''};
  } finally {bitmap.close();}
}
