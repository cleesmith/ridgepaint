import {createSpray, sprayInterval} from './airbrush.js?v=6.1';
import {createRenderer} from './gpu.js?v=9';

import {initialSheet, papers} from './sheet.js?v=9';
import {createCharcoal} from './charcoal.js?v=8';
import {createPencil, graphiteGrades, defaultGrade} from './pencil.js?v=8';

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
    minor: base, pressure, angle: Math.atan2(ty, tx), tiltDegrees: Math.round(tilt / radians)};
}

function dab(mark, destination, deposit) {
  destination.push(mark.x, mark.y, mark.major, mark.minor, Math.cos(mark.angle), Math.sin(mark.angle), deposit, mark.pressure ?? 0.5);
}

// Preserve a consistent push distance regardless of how often the browser sends events.
function knifeSteps(anchor, point, marks, flush) {
  const dx = point.x - anchor.x, dy = point.y - anchor.y;
  const distance = Math.hypot(dx, dy);
  const spacing = Math.max(0.5, Math.min(7, point.major * 0.18));
  if (distance < 0.001 || (distance < spacing && !flush)) return anchor;
  const count = flush ? Math.ceil(distance / spacing) : Math.floor(distance / spacing);
  let next = anchor;
  for (let i = 1; i <= count; i++) {
    const t = Math.min(1, i * spacing / distance);
    const previous = next;
    next = {x: anchor.x + t * dx, y: anchor.y + t * dy,
      major: anchor.major + (point.major - anchor.major) * t};
    const moveX = next.x - previous.x, moveY = next.y - previous.y;
    if (Math.hypot(moveX, moveY) >= 0.001) {
      marks.push({x: previous.x, y: previous.y, dx: moveX, dy: moveY, radius: Math.max(1.5, next.major)});
    }
  }
  return next;
}

export function startStudio(canvas, initialLayers, callbacks) {
  const events = new AbortController();
  const history = [];
  const future = [];
  let active = null, last = null, stroke = null, knifeAnchor = null;
  let spray = null, sprayTimer = null;
  let renderer = null, disposed = false, reset = true, frame = 0;
  const dirty = new Set();
  let sheet = initialSheet;
  let layers = initialLayers, selectedLayer = 0;
  let brushColor = new Float32Array([33/255, 48/255, 41/255, 1]);
  let thickness = 0, lightDegrees = 0;
  let brushKind = 'round', pencilGrade = defaultGrade, charcoalGrip = 'auto';
  let dryStroke = null;
  let brushSize = 18, inputType = '', readout = '', shown = '';
  const listen = (target, name, action) => target.addEventListener(name, action, {signal: events.signal});
  const historyState = () => callbacks.history(history.length > 0 && active === null, future.length > 0 && active === null);
  function requestFrame() {
    if (frame || disposed || !renderer) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!renderer) return;
      renderer.setSheet(sheet);
      if (reset) {
        renderer.clear();
        for (const item of history) {
          if (item.tool === 'sheet') continue;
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
  function finish(time = performance.now()) {
    if (active === null) return;
    if (dryStroke) {
      if (stroke === history.at(-1)) dryStroke.finish();
      dryStroke = null;
    }
    if (spray) {
      clearInterval(sprayTimer);
      if (stroke === history.at(-1) && last) spray(last, time, true);
      spray = null;
      sprayTimer = null;
    }
    if (stroke.tool === 'knife' && stroke === history.at(-1)) {
      if (last && knifeAnchor) knifeSteps(knifeAnchor, last, stroke.marks, true);
      if (stroke.marks.length) {
        dirty.add(stroke);
        future.length = 0;
        requestFrame();
      } else {
        history.pop();
        dirty.delete(stroke);
      }
    }
    knifeAnchor = null;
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
  function addDryMark(mark, dose) {
    dab(mark, stroke.marks, dose);
    dirty.add(stroke);
    requestFrame();
  }
  function sample(event, rect) {
    const point = readPoint(event, canvas, rect, brushSize);
    readout = inputType === 'pen' ? 'Pen tilt ' + point.tiltDegrees + '°'
      : inputType === 'touch' ? 'Finger' : 'Mouse / trackpad';
    if (dryStroke) {
      if (inputType === 'pen' && event.pressure === 0) point.pressure = 0;
      if (event.type === 'pointerup' && last && inputType === 'pen') {
        point.pressure = last.pressure;
        point.angle = last.angle;
        point.tiltDegrees = last.tiltDegrees;
      }
      dryStroke.sample(point, brushSize);
      last = point;
      return;
    }
    if (stroke.tool === 'airbrush') {
      last = point;
      if (spray) spray(point, event.timeStamp);
      else {
        spray = createSpray(point, event.timeStamp, (mark, dose) => {
          dab(mark, stroke.marks, dose);
          dirty.add(stroke);
          requestFrame();
        });
        sprayTimer = setInterval(() => spray(last, performance.now()), sprayInterval);
      }
      return;
    }
    if (stroke.tool === 'knife') {
      knifeAnchor = knifeAnchor ? knifeSteps(knifeAnchor, point, stroke.marks, false) : point;
      last = point;
      dirty.add(stroke);
      return;
    }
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
    stroke = {tool: brushKind, layer: selectedLayer, color: brushColor, thickness, tufts, marks: [], drawn: 0};
    if (brushKind === 'pencil') {
      stroke.grade = graphiteGrades.indexOf(pencilGrade) + 1;
      dryStroke = createPencil(addDryMark);
    } else if (brushKind === 'charcoal') {
      dryStroke = createCharcoal(addDryMark, charcoalGrip, inputType);
    }
    history.push(stroke);
    if (brushKind !== 'knife') future.length = 0;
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
    finish(event.timeStamp);
    requestFrame();
  });
  for (const name of ['pointercancel', 'lostpointercapture']) listen(canvas, name, event => {
    if (event.pointerId === active) finish(event.timeStamp);
  });
  listen(window, 'blur', () => { if (spray) finish(); });
  listen(document, 'visibilitychange', () => { if (document.hidden && spray) finish(); });
  function showSheet(next) {
    // Dry-media contact depends on the paper. A color fill only needs a new composite.
    if (sheet.paper !== next.paper) reset = true;
    sheet = next;
    callbacks.sheet(sheet);
  }
  function editSheet(next) {
    if (next.paper === sheet.paper && next.fill === sheet.fill) return;
    finish();
    history.push({tool: 'sheet', before: sheet, after: next});
    future.length = 0;
    showSheet(next);
    historyState();
    requestFrame();
  }
  function moveEdit(from, to, direction) {
    if (active !== null || from.length === 0) return;
    const edit = from.pop();
    to.push(edit);
    if (edit.tool === 'sheet') showSheet(edit[direction]);
    else reset = true;
    historyState();
    requestFrame();
  }
  const undo = () => moveEdit(history, future, 'before');
  const redo = () => moveEdit(future, history, 'after');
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
        callbacks.status('starting', 'Preparing canvas…');
        connect();
      });
      if (disposed) { next.dispose(); return; }
      renderer = next;
      reset = true;
      requestFrame();
      callbacks.status('ready', '');
    } catch (error) {
      if (disposed) return;
      callbacks.status('error', error.message || 'WebGPU could not start.');
    }
  }
  connect();
  return {undo, redo,
    setPaper(paper) { if (Object.hasOwn(papers, paper)) editSheet({...sheet, paper}); },
    fillCanvas(color) { if (/^#[0-9a-f]{6}$/i.test(color)) editSheet({...sheet, fill: color.toLowerCase()}); },
    setSize(value) { brushSize = value; },
    setBrush(kind) { if (active !== null) finish(); brushKind = kind; },
    setCharcoalGrip(grip) { charcoalGrip = grip; },
    setGrade(grade) { if (graphiteGrades.includes(grade)) pencilGrade = grade; },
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
    dispose() { disposed = true; clearInterval(sprayTimer); events.abort(); cancelAnimationFrame(frame); renderer?.dispose(); }};
}
