// Read one visible row at a time. Dropping a stale result also covers Undo
// or a layer move that finishes while the preview is being read.
export function showLayerThumbnails(list, studio) {
  const rows = new Map();
  let closed = false, working = false, frame = 0;

  function schedule() {
    if (!closed && !working && !frame) frame = requestAnimationFrame(update);
  }
  async function update() {
    frame = 0;
    const row = Array.from(rows.values()).find(item => item.visible && item.dirty);
    if (!row) return;
    const version = row.version;
    row.dirty = false;
    working = true;
    try {
      const blob = await studio.layerThumbnail(row.id);
      if (closed || row.version !== version) return;
      const next = blob ? URL.createObjectURL(blob) : null;
      if (next) row.image.src = next;
      else row.image.removeAttribute('src');
      if (row.url) URL.revokeObjectURL(row.url);
      row.url = next;
    } catch (error) {
      if (!closed) console.warn('Could not preview layer', row.id, error);
    } finally {
      working = false;
      schedule();
    }
  }
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) rows.get(entry.target).visible = entry.isIntersecting;
    schedule();
  }, {root:list});
  for (const image of list.querySelectorAll('img[data-layer-id]')) {
    rows.set(image, {id:Number(image.dataset.layerId), image, visible:false, dirty:true, version:0, url:null});
    observer.observe(image);
  }
  const unsubscribe = studio.watchThumbnails(changed => {
    for (const row of rows.values()) {
      if (changed && !changed.has(row.id)) continue;
      row.dirty = true;
      row.version++;
    }
    schedule();
  });
  return () => {
    closed = true;
    cancelAnimationFrame(frame);
    observer.disconnect();
    unsubscribe();
    for (const row of rows.values()) {
      row.image.removeAttribute('src');
      if (row.url) URL.revokeObjectURL(row.url);
    }
  };
}
