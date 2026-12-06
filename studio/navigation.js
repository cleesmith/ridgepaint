// The full-resolution bitmap stays in document coordinates. Only its CSS transform moves.
export function createNavigation(canvas, paint, onChange, signal) {
  const surface = canvas.parentElement;
  let zoom = 1, angle = 0, panX = 0, panY = 0;
  let moveMode = false, drag = null, gesture = null, penId = null;
  let pendingTouch = null, timer, suppressTouch = false;
  const touches = new Map(), dismissed = new Set();
  const viewListeners=new Set();
  const listen = (element, name, fn) => element.addEventListener(name, fn, {signal});

  function mapping() {
    const rect = surface.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2, centerY = rect.top + rect.height / 2;
    const fit = Math.min(rect.width / canvas.width, rect.height / canvas.height);
    const scale = Math.max(1e-9, fit * zoom);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const originX = centerX + panX, originY = centerY + panY;
    return {angle, centerX, centerY, left:rect.left, top:rect.top, width:rect.width, height:rect.height, fit, scale,
      toScreen(x, y) {
        const dx = x - canvas.width / 2, dy = y - canvas.height / 2;
        return {x: originX + scale * (cos*dx - sin*dy), y: originY + scale * (sin*dx + cos*dy)};
      },
      toPaper(x, y) {
        const dx = x - originX, dy = y - originY;
        return {x: canvas.width / 2 + (cos * dx + sin * dy) / scale,
          y: canvas.height / 2 + (-sin * dx + cos * dy) / scale};
      }};
  }
  function description() {
    return Math.round(100 * zoom) + '% of fit · ' + Math.round(angle * 180 / Math.PI) + '°';
  }
  function show(time) {
    canvas.style.transform = 'translate(' + panX + 'px,' + panY + 'px) rotate(' + angle + 'rad) scale(' + zoom + ')';
    onChange?.(description());
    for (const update of viewListeners) update();
    if (penId !== null) paint.reproject(mapping(), time);
  }
  // Keep the grabbed point on the page under the midpoint of the moving fingers.
  function place(anchor, x, y, nextZoom, nextAngle, time) {
    const {centerX, centerY, fit} = mapping();
    zoom = Math.max(0.25, Math.min(16, nextZoom));
    angle = Math.atan2(Math.sin(nextAngle), Math.cos(nextAngle));
    const dx = (anchor.x - canvas.width / 2) * fit * zoom;
    const dy = (anchor.y - canvas.height / 2) * fit * zoom;
    panX = x - centerX - (Math.cos(angle) * dx - Math.sin(angle) * dy);
    panY = y - centerY - (Math.sin(angle) * dx + Math.cos(angle) * dy);
    show(time);
  }
  function atCenter(factor, turn) {
    const map = mapping(), x = map.centerX, y = map.centerY;
    place(map.toPaper(x, y), x, y, zoom * factor, angle + turn, performance.now());
    rebaseGesture();
  }
  function pair() {
    const [a, b] = touches.values();
    if (!b) return null;
    return {x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2,
      span: Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY),
      direction: Math.atan2(b.clientY - a.clientY, b.clientX - a.clientX)};
  }
  function rebaseGesture() {
    const p = pair();
    gesture = p && {start: p, anchor: mapping().toPaper(p.x, p.y), zoom, angle};
  }
  function moveGesture(time) {
    const p = pair();
    if (!gesture || !p) return;
    const start = gesture.start;
    // Two coincident fingertips have no reliable angle or scale.
    if (start.span < 4 || p.span < 4) { rebaseGesture(); return; }
    place(gesture.anchor, p.x, p.y, gesture.zoom * p.span / start.span,
      gesture.angle + p.direction - start.direction, time);
  }
  function clearPending() {
    clearTimeout(timer);
    pendingTouch = null;
  }
  function startPending() {
    const down = pendingTouch;
    clearPending();
    if (down) paint.begin(down, mapping());
  }
  function startDrag(e) {
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY, moved:false, anchor: mapping().toPaper(e.clientX, e.clientY)};
    surface.classList.add('dragging');
  }
  function endDrag() {
    drag = null;
    surface.classList.remove('dragging');
  }

  listen(surface, 'pointerdown', e => {
    if (e.button !== 0 || (e.target !== canvas && e.target !== surface)) return;
    e.preventDefault();
    surface.setPointerCapture(e.pointerId);
    if (dismissed.size || (!moveMode && paint.dismissPanel?.()) || (!moveMode && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && paint.pickShortcut?.(e))) {
      dismissed.add(e.pointerId);
      return;
    }
    if (e.pointerType === 'touch' && !moveMode && (penId!==null || touches.size===1) && paint.constrainShape?.()) {
      dismissed.add(e.pointerId);
      return;
    }
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, e);
      if (touches.size === 2) {
        clearPending();
        paint.cancelFinger();
        endDrag();
        suppressTouch = true;
        rebaseGesture();
      } else if (touches.size === 1 && !suppressTouch && penId === null) {
        if (moveMode) startDrag(e);
        else {
          pendingTouch = e;
          // A quick second finger starts a gesture without a visible dab. A single tap still paints.
          timer = setTimeout(startPending, 75);
        }
      }
      return;
    }
    if (moveMode) { startDrag(e); return; }
    if (e.pointerType === 'pen') {
      clearPending();
      paint.cancelFinger();
      if (touches.size) suppressTouch = true;
      penId = e.pointerId;
    }
    paint.begin(e, mapping());
  });
  listen(surface, 'pointermove', e => {
    if (dismissed.has(e.pointerId)) return;
    if (touches.has(e.pointerId)) {
      touches.set(e.pointerId, e);
      if (gesture) { moveGesture(e.timeStamp); return; }
      if (pendingTouch) {
        if (Math.hypot(e.clientX - pendingTouch.clientX, e.clientY - pendingTouch.clientY) < 3) return;
        startPending();
      }
    }
    if (drag?.id === e.pointerId) {
      drag.moved ||= Math.hypot(e.clientX-drag.x,e.clientY-drag.y) > 3;
      if (drag.moved) place(drag.anchor, e.clientX, e.clientY, zoom, angle, e.timeStamp);
    } else if (e.pointerType !== 'touch' || !suppressTouch) {
      paint.move(e, mapping);
    }
  });
  function release(e) {
    if (e.type === 'lostpointercapture' && e.target !== surface) return;
    if (dismissed.delete(e.pointerId)) return;
    const up = e.type === 'pointerup';
    // lostpointercapture after a normal pointerup is also delivered here.
    if (touches.has(e.pointerId)) {
      if (pendingTouch?.pointerId === e.pointerId) {
        if (up) startPending(); else clearPending();
      }
      if (up && gesture && touches.size === 2) {
        const last = touches.get(e.pointerId);
        if (last.clientX !== e.clientX || last.clientY !== e.clientY) {
          touches.set(e.pointerId, e);
          moveGesture(e.timeStamp);
        }
      }
      touches.delete(e.pointerId);
      rebaseGesture();
      if (!touches.size) suppressTouch = false;
    }
    if (drag?.id === e.pointerId) {
      if (up && !drag.moved && Math.hypot(e.clientX-drag.x,e.clientY-drag.y) <= 3) paint.dismissPanel?.();
      else if (up) place(drag.anchor, e.clientX, e.clientY, zoom, angle, e.timeStamp);
      endDrag();
    }
    if (penId === e.pointerId) penId = null;
    paint.end(e, mapping);
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(surface, name, release);
  function interrupt() {
    clearPending();
    touches.clear();
    dismissed.clear();
    gesture = null;
    endDrag();
    penId = null;
    suppressTouch = false;
    paint.finish();
  }
  listen(window, 'blur', interrupt);
  listen(document, 'visibilitychange', () => { if (document.hidden) interrupt(); });
  signal.addEventListener('abort', clearPending, {once: true});
  return {description, interrupt, mapping,
    observeMapping(listener) {
      const update=()=>listener(mapping());
      const observer=new ResizeObserver(update);
      observer.observe(surface);
      viewListeners.add(update);
      update();
      return ()=>{observer.disconnect();viewListeners.delete(update);};
    },
    allowsBrushCursor(e) {
      if (moveMode || drag || dismissed.has(e.pointerId)) return false;
      if (penId !== null) return e.pointerId === penId;
      if (gesture || suppressTouch) return false;
      return e.pointerType !== 'touch' || touches.has(e.pointerId);
    },
    snapshot() {
      const map = mapping();
      const center = map.toPaper(map.centerX, map.centerY);
      return {zoom, angle, centerX: center.x, centerY: center.y};
    },
    restore(saved) {
      const map = mapping();
      place({x: saved.centerX, y: saved.centerY}, map.centerX, map.centerY,
        saved.zoom, saved.angle, performance.now());
      rebaseGesture();
    },
    setMoveMode(enabled) {
      moveMode = enabled;
      surface.classList.toggle('move-mode', enabled);
      if (!enabled) endDrag();
    },
    zoomIn() { atCenter(1.25, 0); },
    zoomOut() { atCenter(1 / 1.25, 0); },
    turnLeft() { atCenter(1, -Math.PI / 12); },
    turnRight() { atCenter(1, Math.PI / 12); },
    fit() {
      zoom = 1; angle = panX = panY = 0;
      show(performance.now());
      rebaseGesture();
    }};
}
