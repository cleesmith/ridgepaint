// The footprint is already in surface CSS pixels. Move the overlay independently
// of paint submission, taking only the latest pointer sample in each frame.
export function trackBrushCursor(surface, cursor, footprint) {
  const listeners = new AbortController();
  const outline = cursor.firstElementChild;
  let pointer = null, frame = 0;
  function hide() {
    cursor.hidden = true;
  }
  function clear() {
    pointer = null;
    cancelAnimationFrame(frame);
    frame = 0;
    hide();
  }
  function render() {
    frame = 0;
    const p = pointer && footprint(pointer);
    if (!p) { hide(); return; }
    cursor.style.transform = 'translate('+p.x+'px,'+p.y+'px)';
    outline.style.width = p.width+'px';
    outline.style.height = p.height+'px';
    outline.style.transform = 'translate(-50%,-50%) rotate('+p.angle+'rad)';
    outline.dataset.shape = p.shape;
    cursor.dataset.action = p.action;
    cursor.classList.toggle('fine-tip', Math.max(p.width,p.height) < 6);
    cursor.hidden = false;
  }
  function refresh() {
    if (pointer && !frame) frame = requestAnimationFrame(render);
  }
  function track(e) {
    // A resting palm or a second finger must not take the cursor from the pen.
    if (pointer?.pointerType === 'pen' && pointer.buttons && e.pointerId !== pointer.pointerId) return;
    pointer = e;
    refresh();
  }
  function leave(e) {
    if (e.pointerId === pointer?.pointerId) clear();
  }
  function release(e) {
    if (e.pointerType === 'mouse') track(e);
    else leave(e);
  }
  function on(target, type, handler) {
    target.addEventListener(type,handler,{passive:true,signal:listeners.signal});
  }
  for (const type of ['pointerenter','pointerdown','pointermove']) on(surface,type,track);
  on(surface,'pointerup',release);
  on(surface,'pointercancel',leave);
  on(surface,'pointerleave',leave);
  on(surface,'lostpointercapture',e=>{ if (pointer?.buttons && e.pointerId===pointer.pointerId) clear(); });
  on(window,'blur',clear);
  on(document,'visibilitychange',()=>{ if (document.hidden) clear(); });
  const observer = new ResizeObserver(refresh);
  observer.observe(surface);
  return {refresh, dispose() { listeners.abort(); observer.disconnect(); clear(); }};
}
