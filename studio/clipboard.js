import {pngChunk} from './image-files.js?v=48';

// Our layer stores premultiplied RGB. PNG stores straight RGB and alpha.
export async function clipboardPng({width,height,color}) {
  let row = 0;
  const pitch = width*4+1;
  const scanlines = new ReadableStream({
    pull(controller) {
      const count = Math.min(height-row, Math.max(1,Math.floor(262144/pitch)));
      const bytes = new Uint8Array(pitch*count);
      for (let y=0; y<count; y++) {
        let src = (row+y)*width*4, dest = y*pitch+1;
        for (let x=0; x<width; x++,src+=4,dest+=4) {
          const a=color[src+3];
          for (let c=0; c<3; c++) bytes[dest+c]=a ? Math.min(255,Math.round(color[src+c]*255/a)) : 0;
          bytes[dest+3]=a;
        }
      }
      row+=count;
      controller.enqueue(bytes);
      if (row===height) controller.close();
    }
  });
  const header = new Uint8Array(13), view = new DataView(header.buffer);
  view.setUint32(0,width); view.setUint32(4,height); header.set([8,6],8);
  const parts=[Uint8Array.of(137,80,78,71,13,10,26,10),pngChunk('IHDR',header)];
  const reader=scanlines.pipeThrough(new CompressionStream('deflate')).getReader();
  while (true) {
    const {done,value}=await reader.read();
    if (done) break;
    parts.push(pngChunk('IDAT',value));
  }
  parts.push(pngChunk('IEND',new Uint8Array()));
  return new Blob(parts,{type:'image/png'});
}

export function writeDeviceImage(clipPromise) {
  // Start the write in the original click. WebKit accepts the image as a promise.
  if (!navigator.clipboard?.write || !globalThis.ClipboardItem) return Promise.resolve(false);
  const png=clipPromise.then(clipboardPng);
  png.catch(()=>{}); // A denied write can reject before the browser reads the item.
  try { return navigator.clipboard.write([new ClipboardItem({'image/png':png})]).then(()=>true,()=>false); }
  catch { return Promise.resolve(false); }
}

async function readDeviceImage(tabCopy) {
  if (navigator.clipboard?.read) {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const type = ['image/png','image/jpeg'].find(t => item.types.includes(t));
        if (type) return await item.getType(type);
      }
    } catch {
      if (tabCopy) return null;
      throw new Error('Clipboard access was declined. Use your device’s Paste command or allow clipboard access.');
    }
    if (!tabCopy) throw new Error('Copy an image first.');
  } else if (!tabCopy) {
    throw new Error('Use your device’s Paste command to paste an image.');
  }
  return null;
}

export async function pasteClip(source, tabCopy, decode) {
  if (source === 'local' && tabCopy) return tabCopy;
  const image = source.nativeImage ?? (source instanceof Blob ? source : await readDeviceImage(tabCopy));
  if (!image) return tabCopy;
  const clip = await decode(image);
  if (tabCopy && clip.width === tabCopy.width && clip.height === tabCopy.height &&
      clip.color.every((byte,i) => byte === tabCopy.color[i])) return tabCopy;
  return clip;
}
