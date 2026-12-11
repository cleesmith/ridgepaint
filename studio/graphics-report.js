// Keep only the most recent incident in this tab. Reports contain no artwork.
const storageKey = 'painter.graphics-report.' + location.pathname;
const clock = () => new Date().toISOString();
const ms = value => value.toFixed(1) + ' ms';

export function describeLoss(info) {
  const reason = info?.reason || 'unknown';
  const message = info?.message?.trim();
  return reason + (message ? ' — ' + message.slice(0, 800) : ' (no browser message)');
}

export function createGraphicsReport() {
  let saved = '';
  try { saved = sessionStorage.getItem(storageKey) || ''; } catch {}
  let headline = '', attempts = [];
  let sample = null, run = null, onSample = null;

  function save(outcome) {
    saved = [headline, ...attempts, outcome].filter(Boolean).join('\n');
    try { sessionStorage.setItem(storageKey, saved); } catch {}
  }
  function timings() {
    if (!run?.count) return run ? 'Waiting for a completed paint sample.' : '';
    return [
      run.count + ' paint sample' + (run.count === 1 ? '' : 's') + ' · averages',
      'Input handling to redraw start: ' + ms(run.wait / run.count),
      'Queue through brush work: ' + ms(run.brush / run.count),
      'Queue through full redraw: ' + ms(run.frame / run.count),
      'Slowest sampled redraw: ' + ms(run.worst)
    ].join('\n');
  }
  return {
    get lastIssue() { return saved; },
    get measuring() { return Boolean(run?.enabled); },
    rememberMemory(bytes) {
      if (bytes != null) sample = {bytes, at: clock()};
    },
    resetCanvas() { sample = null; run = null; },
    setMeasuring(enabled) {
      if (enabled) run = {enabled:true, busy:false, next:0, count:0, wait:0, inputAt:null, brush:0, frame:0, worst:0};
      else if (run) run.enabled = false;
    },
    timings,
    watch(listener) { onSample = listener; return () => { onSample = null; }; },
    // Both checkpoints use the same start time. Queue wait and browser callback
    // scheduling are included. Never wait in the stroke handler or the render loop.
    input() {
      if (run.inputAt === null) run.inputAt = performance.now();
    },
    beginSample(hasPaint) {
      const current = run;
      const inputAt = current.inputAt;
      current.inputAt = null;
      if (!hasPaint || inputAt === null || current.busy) return null;
      const start = performance.now();
      if (start < current.next) return null;
      current.busy = true;
      current.next = start + 1000;
      const elapsed = renderer => renderer.whenIdle().then(() => performance.now() - start, () => null);
      let brushDone;
      return {
        brushDone(renderer) { brushDone = elapsed(renderer); },
        frameDone(renderer) {
          Promise.all([brushDone, elapsed(renderer)]).then(([brush, frame]) => {
            current.busy = false;
            if (run !== current || brush == null || frame == null) return;
            current.count++;
            current.wait += start - inputAt;
            current.brush += brush;
            current.frame += frame;
            current.worst = Math.max(current.worst, frame);
            onSample?.();
          });
        }
      };
    },
    lost(info, size, layerCount, tool) {
      attempts = [];
      headline = [
        'Painter Stage 107 · ' + clock(),
        'WebGPU loss: ' + describeLoss(info),
        size.width + ' × ' + size.height + ' px · ' + layerCount + ' art layers · ' + tool,
        sample ? 'Last artwork estimate: ' + (sample.bytes / 1e6).toFixed(1) + ' MB at ' + sample.at :
          'No memory sample yet for this canvas.',
        timings()
      ].filter(Boolean).join('\n');
      save('Attempting to restore the canvas.');
    },
    attemptFailed(detail) {
      attempts.push('Restore attempt ' + (attempts.length + 1) + ': ' + detail.slice(0, 800));
      save('Restoring canvas…');
    },
    finishRecovery(restored) {
      save(restored ? 'Graphics connection restored.' : 'Automatic recovery failed.');
    }
  };
}
