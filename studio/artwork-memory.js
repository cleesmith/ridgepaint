// Requested allocation sizes. Driver padding, swap chains and browser overhead are private.
const texelBytes = {r8uint:1, r8unorm:1, rg8unorm:2, r16float:2, rgba8unorm:4, rgba16uint:8, rgba16float:8};
const totals = new WeakMap(), allocations = new WeakMap();

function account(device, resource, bytes) {
  let total = totals.get(device);
  if (!total) { total = {bytes:0}; totals.set(device,total); }
  total.bytes += bytes;
  allocations.set(resource,{total,bytes});
  return resource;
}

export function artTexture(device, descriptor) {
  const t = device.createTexture(descriptor);
  const bytes = t.width * t.height * t.depthOrArrayLayers * t.sampleCount * (texelBytes[t.format] ?? 0);
  return account(device,t,bytes);
}
export function artBuffer(device, descriptor) {
  const buffer = device.createBuffer(descriptor);
  return account(device,buffer,buffer.size);
}
export function releaseArt(resource) {
  if (!resource) return;
  const allocation = allocations.get(resource);
  if (allocation) {
    allocation.total.bytes -= allocation.bytes;
    allocations.delete(resource);
  }
  resource.destroy();
}
export function graphicsBytes(device) { return totals.get(device)?.bytes ?? 0; }

// Count shared pixel storage once, including clips, imported pictures and watercolor tiles.
// Brush marks are packed numeric JS arrays. Count their payload without walking every dab.
export function retainedBytes(roots) {
  const seen = new WeakSet();
  function size(value) {
    if (typeof value === 'number') return 8;
    if (!value || typeof value !== 'object' || seen.has(value)) return 0;
    seen.add(value);
    if (ArrayBuffer.isView(value)) return size(value.buffer);
    if (value instanceof ArrayBuffer) return value.byteLength;
    if (value instanceof Blob) return value.size;
    if (typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap) return value.width * value.height * 4;
    if (Array.isArray(value) && typeof value[0] === 'number') return 8 * value.length;
    let bytes = 0;
    const items = value instanceof Map || value instanceof Set ? value.values() :
      Array.isArray(value) ? value : Object.values(value);
    for (const child of items) bytes += size(child);
    return bytes;
  }
  return size(roots);
}
