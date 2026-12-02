import {letter} from './sheet.js?v=18';

const ascii = bytes => String.fromCharCode(...bytes);
const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];

export async function imageType(blob) {
  const head = new Uint8Array(await blob.slice(0, 8).arrayBuffer());
  if (pngSignature.every((b, i) => head[i] === b)) return 'image/png';
  if (head[0] === 255 && head[1] === 216 && head[2] === 255) return 'image/jpeg';
  throw new Error('Choose a RidgePaint, PNG, or JPEG file.');
}

export async function openImage(blob, size = letter, keepOriginalSize) {
  const type = await imageType(blob);
  const source = blob.slice(0, blob.size, type);
  let bitmap = await createImageBitmap(source);
  if (size === null) return {blob: source, bitmap};
  // A copy from this tab may carry editable paint depth at its original resolution.
  if (bitmap.width === keepOriginalSize?.width && bitmap.height === keepOriginalSize?.height) {
    return {blob: source, bitmap};
  }
  const scale = Math.min(1, size.width / bitmap.width, size.height / bitmap.height);
  if (scale < 1) {
    const original = bitmap;
    try {
      bitmap = await createImageBitmap(original, {resizeWidth: Math.max(1, Math.round(original.width * scale)),
        resizeHeight: Math.max(1, Math.round(original.height * scale)), resizeQuality: 'high'});
    } finally { original.close(); }
  }
  if (bitmap.width > size.width || bitmap.height > size.height) {
    bitmap.close();
    throw new Error('The browser could not fit this image to the canvas.');
  }
  return {blob: source, bitmap};
}

// TIFF resolution tags store the exact rational DPI for both axes.
function resolutionExif(dpi) {
  const bytes = new Uint8Array(66), v = new DataView(bytes.buffer);
  bytes.set([77,77,0,42,0,0,0,8,0,3]);
  for (const [i,tag] of [282,283,296].entries()) {
    const p = 10 + i * 12;
    v.setUint16(p, tag);
    v.setUint16(p+2, i === 2 ? 3 : 5);
    v.setUint32(p+4, 1);
    if (i === 2) v.setUint16(p+8, 2);
    else {
      const rational = 50 + i*8;
      v.setUint32(p+8, rational);
      v.setUint32(rational, dpi);
      v.setUint32(rational+4, 1);
    }
  }
  return bytes;
}
export function pngChunk(name, payload) {
  const bytes = new Uint8Array(12 + payload.length);
  const v = new DataView(bytes.buffer);
  v.setUint32(0, payload.length);
  bytes.set(new TextEncoder().encode(name), 4);
  bytes.set(payload, 8);
  let crc = 0xffffffff;
  for (const b of bytes.subarray(4, -4)) {
    crc ^= b;
    for (let i=0; i<8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  v.setUint32(bytes.length-4, ~crc);
  return bytes;
}

export async function printResolution(blob, sheet) {
  const {width,height,dpi} = sheet;
  function checkSize(w,h) {
    if (w !== width || h !== height) throw new Error('The image dimensions do not match the painting.');
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const v = new DataView(bytes.buffer);
  const exif = resolutionExif(dpi);
  if (blob.type === 'image/png') {
    checkSize(v.getUint32(16),v.getUint32(20));
    const density = new Uint8Array(9), fields = new DataView(density.buffer);
    fields.setUint32(0, Math.round(dpi / 0.0254)); fields.setUint32(4, fields.getUint32(0)); density[8] = 1;
    const parts = [bytes.subarray(0,8)];
    for (let p = 8; p < bytes.length;) {
      const next = p + 12 + v.getUint32(p);
      if (next > bytes.length) throw new Error('Incomplete PNG.');
      const name = ascii(bytes.subarray(p+4,p+8));
      if (name !== 'pHYs' && name !== 'eXIf') parts.push(bytes.subarray(p,next));
      if (name === 'IHDR') parts.push(pngChunk('pHYs', density), pngChunk('eXIf', exif));
      p = next;
    }
    return new Blob(parts, {type:blob.type});
  }
  // Install a JFIF header and an EXIF record. Keep the compressed pixels and color profile.
  const jfif = Uint8Array.of(255,224,0,16,74,70,73,70,0,1,2,1,dpi >> 8,dpi & 255,dpi >> 8,dpi & 255,0,0);
  const parts = [bytes.subarray(0,2), jfif, Uint8Array.of(255,225,0,exif.length + 8,69,120,105,102,0,0), exif];
  let foundFrame = false;
  for (let p = 2; p < bytes.length;) {
    if (bytes[p] !== 255) throw new Error('Invalid JPEG header.');
    const marker = bytes[p+1];
    if (marker === 218 || marker === 217) { parts.push(bytes.subarray(p)); break; }
    const size = v.getUint16(p+2), next = p+2+size;
    if (size < 2 || next > bytes.length) throw new Error('Incomplete JPEG.');
    if ([192,193,194].includes(marker)) {
      checkSize(v.getUint16(p+7),v.getUint16(p+5));
      foundFrame = true;
    }
    const jfifHeader = marker === 224 && ascii(bytes.subarray(p+4,p+9)) === 'JFIF\0';
    const exifHeader = marker === 225 && ascii(bytes.subarray(p+4,p+10)) === 'Exif\0\0';
    if (!jfifHeader && !exifHeader) parts.push(bytes.subarray(p,next));
    p = next;
  }
  if (!foundFrame) throw new Error('The browser could not identify the image dimensions.');
  return new Blob(parts, {type:blob.type});
}
