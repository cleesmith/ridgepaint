import {createRenderer} from './gpu.js';

function readPoint(event, canvas, rect, size) {
  const pen = event.pointerType === 'pen';
  const radians = Math.PI / 180;
  const tx = pen ? Math.tan((event.tiltX || 0) * radians) : 0;
  const ty = pen ? Math.tan((event.tiltY || 0) * radians) : 0;
  const tilt = Math.atan(Math.hypot(tx, ty));
  const pressure = pen && event.pressure > 0 ? Math.min(1, event.pressure) : 0.5;
  const base = size * (.55 + .9 * pressure) / 2;
  return {x: (event.clientX - rect.left) * canvas.width / rect.width,
    y: (event.clientY - rect.top) * canvas.height / rect.height,
    major: base * (1 + 1.8 * Math.sin(tilt)),
    minor: base, angle: Math.atan2(ty, tx), tiltDegrees: Math.round(tilt / radians)};
}

function dab(mark, destination) {
  destination.push(mark.x, mark.y, mark.major, mark.minor, Math.cos(mark.angle), Math.sin(mark.angle));
}

export function startStudio(canvas, callbacks) {
  const events = new AbortController();
  const history = [];
  const future = [];
  let active = null, last = null, stroke = null;
  let renderer = null, disposed = false, reset = true, frame = 0;
  let pending = [], brushSize = 18, inputType = '', readout = '', shown = '';
  const listen = (target, name, action) => target.addEventListener(name, action, {signal: events.signal});
  const historyState = () => callbacks.history(history.length > 0 && active === null, future.length > 0 && active === null);
  function requestFrame() {
    if (frame || disposed || !renderer) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!renderer) return;
      if (reset) {
        renderer.draw([], true);
        // Rebuild from retained marks only after undo, redo, or a device reset.
        for (const marks of history) renderer.draw(marks, false);
      } else if (pending.length) renderer.draw(pending, false);
      if (readout !== shown) { callbacks.input(readout); shown = readout; }
      pending = [];
      reset = false;
    });
  }
  function finish() {
    if (active === null) return;
    const id = active;
    active = null;
    last = null;
    stroke = null;
    if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    historyState();
  }
  function sample(event, rect) {
    const point = readPoint(event, canvas, rect, brushSize);
    readout = inputType === 'pen' ? 'Pen tilt ' + point.tiltDegrees + '°'
      : inputType === 'touch' ? 'Finger' : 'Mouse / trackpad';
    const begin = stroke.length;
    if (!last) dab(point, stroke);
    else {
      const dx = point.x - last.x, dy = point.y - last.y;
      const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(.7, Math.min(last.minor, point.minor) * .35)));
      const turn = Math.atan2(Math.sin(point.angle - last.angle), Math.cos(point.angle - last.angle));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        dab({x: last.x + dx*t, y: last.y + dy*t, major: last.major + (point.major-last.major)*t,
          minor: last.minor + (point.minor-last.minor)*t, angle: last.angle + turn*t}, stroke);
      }
    }
    for (let i = begin; i < stroke.length; i++) pending.push(stroke[i]);
    last = point;
  }
  listen(canvas, 'pointerdown', event => {
    if (!renderer || event.button !== 0) return;
    if (active !== null) {
      if (event.pointerType !== 'pen' || inputType !== 'touch') return;
      history.pop();
      finish();
      reset = true;
    }
    inputType = event.pointerType;
    event.preventDefault();
    active = event.pointerId;
    stroke = [];
    history.push(stroke);
    future.length = 0;
    canvas.setPointerCapture(active);
    sample(event, canvas.getBoundingClientRect());
    historyState();
    requestFrame();
  });
  listen(canvas, 'pointermove', event => {
    if (event.pointerId !== active) return;
    const rect = canvas.getBoundingClientRect();
    const samples = event.getCoalescedEvents?.() || [];
    for (const point of samples) sample(point, rect);
    if (!samples.length || samples[samples.length-1].timeStamp !== event.timeStamp) sample(event, rect);
    requestFrame();
  });
  listen(canvas, 'pointerup', event => {
    if (event.pointerId !== active) return;
    // Pointer release can arrive at a later position than the last move.
    if (last) {
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) * canvas.width / rect.width;
      const y = (event.clientY - rect.top) * canvas.height / rect.height;
      if (Math.hypot(x-last.x, y-last.y) > .1) sample(event, rect);
    }
    finish();
    requestFrame();
  });
  for (const name of ['pointercancel', 'lostpointercapture']) listen(canvas, name, event => {
    if (event.pointerId === active) finish();
  });
  const moveStroke = (from, to) => {
    if (active !== null || from.length === 0) return;
    to.push(from.pop());
    reset = true;
    historyState();
    requestFrame();
  };
  const undo = () => moveStroke(history, future);
  const redo = () => moveStroke(future, history);
  listen(window, 'keydown', event => {
    if ((!event.metaKey && !event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'z') return;
    event.preventDefault();
    if (event.shiftKey) redo(); else undo();
  });
  async function connect() {
    try {
      const next = await createRenderer(canvas, () => {
        if (disposed) return;
        finish();
        renderer = null;
        callbacks.status('starting', 'Reconnecting to GPU…');
        connect();
      });
      if (disposed) { next.dispose(); return; }
      renderer = next;
      reset = true;
      requestFrame();
      callbacks.status('ready', 'WebGPU ready');
    } catch (error) {
      if (disposed) return;
      callbacks.status('error', error.message || 'WebGPU could not start.');
    }
  }
  connect();
  return {undo, redo, setSize(value) { brushSize = value; },
    dispose() { disposed = true; events.abort(); cancelAnimationFrame(frame); renderer?.dispose(); }};
}
