import {createRenderer} from './gpu.js?v=4';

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

function dab(mark, destination, deposit) {
  destination.push(mark.x, mark.y, mark.major, mark.minor, Math.cos(mark.angle), Math.sin(mark.angle), deposit);
}

export function startStudio(canvas, initialLayers, callbacks) {
  const events = new AbortController();
  const history = [];
  const future = [];
  let active = null, last = null, stroke = null;
  let renderer = null, disposed = false, reset = true, frame = 0;
  const dirty = new Set();
  let layers = initialLayers, selectedLayer = 0;
  let brushColor = new Float32Array([33/255, 48/255, 41/255, 1]);
  let thickness = 0, lightDegrees = 0;
  let brushKind = 'round';
  let brushSize = 18, inputType = '', readout = '', shown = '';
  const listen = (target, name, action) => target.addEventListener(name, action, {signal: events.signal});
  const historyState = () => callbacks.history(history.length > 0 && active === null, future.length > 0 && active === null);
  function requestFrame() {
    if (frame || disposed || !renderer) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!renderer) return;
      if (reset) {
        renderer.clear();
        for (const item of history) {
          renderer.draw(item, 0);
          item.drawn = item.marks.length;
        }
      } else {
        for (const item of dirty) {
          renderer.draw(item, item.drawn);
          item.drawn = item.marks.length;
        }
      }
      dirty.clear();
      renderer.present(layers, lightDegrees);
      if (readout !== shown) { callbacks.input(readout); shown = readout; }
      reset = false;
    });
  }
  function finish() {
    if (active === null) return;
    // A tap has no travel direction. Print the flat tip at its contact angle.
    if (stroke === history.at(-1) && stroke.tufts && !stroke.marks.length && last) {
      dab(last, stroke.marks, last.minor * 0.55);
      dirty.add(stroke);
      requestFrame();
    }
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
    if (stroke.tufts) point.minor = Math.max(0.75, point.minor * 0.32);
    if (!last) {
      // Orient the first bristle impression from the first motion sample.
      if (!stroke.tufts) dab(point, stroke.marks, point.minor * 0.55);
    } else {
      const dx = point.x - last.x, dy = point.y - last.y;
      const distance = Math.hypot(dx, dy);
      if (stroke.tufts && distance < 0.01) return;
      let turn;
      if (stroke.tufts) {
        const normal = Math.atan2(dy, dx) + Math.PI / 2;
        if (!stroke.marks.length) {
          last.angle = normal;
          dab(last, stroke.marks, last.minor * 0.55);
        }
        // The tip is symmetric. Reversing direction does not flip the bristles.
        const delta = normal - last.angle;
        const shortestTurn = 0.5 * Math.atan2(Math.sin(2 * delta), Math.cos(2 * delta));
        turn = shortestTurn * (1 - Math.exp(-distance / Math.max(1, point.major * 0.18)));
        point.angle = last.angle + turn;
      } else {
        turn = Math.atan2(Math.sin(point.angle - last.angle), Math.cos(point.angle - last.angle));
      }
      const travel = distance + Math.abs(turn) * (stroke.tufts ? point.major : 0);
      const spacing = Math.max(.7, Math.min(last.minor, point.minor) * .35);
      const steps = Math.max(1, Math.ceil(travel / spacing));
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        dab({x: last.x + dx*t, y: last.y + dy*t, major: last.major + (point.major-last.major)*t,
          minor: last.minor + (point.minor-last.minor)*t, angle: last.angle + turn*t}, stroke.marks, distance / steps);
      }
    }
    dirty.add(stroke);
    last = point;
  }
  listen(canvas, 'pointerdown', event => {
    if (!renderer || event.button !== 0 || !layers[selectedLayer].visible) return;
    if (active !== null) {
      if (event.pointerType !== 'pen' || inputType !== 'touch') return;
      history.pop();
      finish();
      reset = true;
    }
    inputType = event.pointerType;
    event.preventDefault();
    active = event.pointerId;
    const tufts = brushKind === 'flat' ? Math.max(1, Math.min(8, Math.round(brushSize / 5))) : 0;
    stroke = {layer: selectedLayer, color: brushColor, thickness, tufts, marks: [], drawn: 0};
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
    setBrush(kind) { brushKind = kind; },
    setThickness(value) { thickness = value; },
    setLightAngle(value) { lightDegrees = value; requestFrame(); },
    setColor(hex) {
      const channels = hex.slice(1).match(/../g);
      brushColor = new Float32Array([...channels.map(channel => parseInt(channel, 16) / 255), 1]);
    },
    setLayers(next, selected) {
      if (selected !== selectedLayer || !next[selected].visible) finish();
      layers = next;
      selectedLayer = selected;
      requestFrame();
    },
    dispose() { disposed = true; events.abort(); cancelAnimationFrame(frame); renderer?.dispose(); }};
}
