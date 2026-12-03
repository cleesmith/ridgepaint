import {newTile,tileKey,tileSpan} from './wash-field.js?v=53.1';
import {freshPaint} from './pigments.js?v=54';
// The fixture and measurement definitions stay fixed across releases for comparison.
const canvasSize = 2048;
const seed = 52001;
const targets = [200, 1000, 2000];
const frameCount = 72;
const colors = ['#c22775', '#393887', '#d9a339', '#26756a'];
const documentMap = {angle:0, toPaper:(x, y) => ({x,y})};
const mapping = () => documentMap;

function randomSequence(seedValue) {
  let state = seedValue;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function input(brush, type, x, y) {
  const event = {type, pointerType:'mouse', pointerId:1, clientX:x, clientY:y, timeStamp:performance.now()};
  if (type === 'pointerdown') brush.begin(event, documentMap);
  else if (type === 'pointermove') brush.move(event, mapping);
  else brush.end(event, mapping);
}

function addStroke(studio, brush, layers, random, index) {
  const slot = index % layers.length;
  const kind = index % 20;
  studio.setLayers(layers, slot);
  studio.setBrush(kind === 3 || kind === 13 ? 'flat' : kind === 6 ? 'knife' : kind === 9 || kind === 16 ? 'waterBristle' : 'round');
  studio.setAction(kind === 8 ? 'smudge' : 'paint');
  studio.setColor(colors[Math.floor(random() * colors.length)]);
  studio.setSize(16 + Math.floor(random() * 28));
  const x = 80 + random() * (canvasSize - 160), y = 80 + random() * (canvasSize - 160);
  const angle = random() * 2 * Math.PI, length = 16 + random() * 32;
  const dx = length * Math.cos(angle), dy = length * Math.sin(angle);
  input(brush, 'pointerdown', x, y);
  input(brush, 'pointermove', x + dx / 2 - dy * 0.12, y + dy / 2 + dx * 0.12);
  input(brush, 'pointerup', x + dx, y + dy);
}

function nextFrame(signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const id = requestAnimationFrame(time => {
      signal.removeEventListener('abort', stop);
      resolve(time);
    });
    function stop() {
      cancelAnimationFrame(id);
      reject(signal.reason);
    }
    signal.addEventListener('abort', stop, {once:true});
  });
}

async function sampleBrush(studio, brush, layers, signal) {
  studio.setLayers(layers, 1);
  studio.setBrush('flat');
  studio.setAction('paint');
  studio.setColor(colors[0]);
  studio.setSize(96);
  await brush.whenPainted();
  await nextFrame(signal);
  const xAt = step => canvasSize * (0.12 + 0.76 * step / frameCount);
  const yAt = step => canvasSize * (0.5 + 0.12 * Math.sin(2 * Math.PI * step / frameCount));
  input(brush, 'pointerdown', xAt(0), yAt(0));
  const intervals = [];
  let previous;
  for (let step = 1; step <= frameCount; step++) {
    const time = await nextFrame(signal);
    if (step > 8) intervals.push(time - previous);
    input(brush, 'pointermove', xAt(step), yAt(step));
    previous = time;
  }
  input(brush, 'pointerup', xAt(frameCount), yAt(frameCount));
  await brush.whenPainted();
  return intervals;
}

export async function runMeasurements(studio, brush, layers, signal, progress, result) {
  const random = randomSequence(seed);
  let count = 0;
  for (const target of targets) {
    while (count < target - 1) {
      signal.throwIfAborted();
      const stop = Math.min(count + 25, target - 1);
      for (; count < stop; count++) addStroke(studio, brush, layers, random, count);
      await brush.whenPainted();
      progress('Painting ' + count.toLocaleString() + ' of ' + target.toLocaleString() + ' strokes…');
      await nextFrame(signal);
    }
    progress('Measuring a Bristle Flat stroke at ' + target.toLocaleString() + ' strokes…');
    const intervals = await sampleBrush(studio, brush, layers, signal);
    count++;
    if (brush.editCount !== target) throw new Error('The test painting changed. Run the benchmark again.');

    progress('Measuring Undo at ' + target.toLocaleString() + ' strokes…');
    await nextFrame(signal);
    const start = performance.now();
    await studio.undo();
    // Include the normal scheduled repaint and all submitted GPU work.
    await nextFrame(signal);
    await brush.whenPainted();
    const undo = performance.now() - start;
    signal.throwIfAborted();
    if (brush.editCount !== target - 1) throw new Error('Undo did not remove the test stroke.');
    const mean = intervals.reduce((sum, ms) => sum + ms, 0) / intervals.length;
    result({target, undo, mean, worst: Math.max(...intervals)});
    if (target !== targets.at(-1)) {
      await studio.redo();
      await brush.whenPainted();
      if (brush.editCount !== target) throw new Error('Redo did not restore the test stroke.');
    }
  }
}

export function openBenchmark(root, startStudio, blankLayer) {
  root.innerHTML = `
    <main class="bench-page">
      <section class="bench-panel" aria-labelledby="bench-heading">
        <h1 id="bench-heading">RidgePaint benchmark <small>Stage 53.2</small></h1>
        <p>Keep this tab in front while RidgePaint paints.</p>
        <div class="bench-actions"><label>Test <select data-case><option value="water">Watercolor</option><option value="baseline">Stage 52 baseline</option></select></label>
          <button type="button" data-run>Run Benchmark</button>
          <button type="button" data-copy disabled>Copy Results</button><a href="./">Open RidgePaint</a></div>
        <p data-status role="status">Ready.</p>
        <textarea readonly aria-label="Benchmark results" rows="6" hidden></textarea>
      </section>
      <div class="surface bench-surface" inert><canvas width="2048" height="2048" aria-label="Benchmark painting"></canvas></div>
    </main>`;
  const panel = root.querySelector('.bench-panel');
  const status = panel.querySelector('[data-status]'), output = panel.querySelector('textarea');
  const run = panel.querySelector('[data-run]'), copy = panel.querySelector('[data-copy]');
  const canvas = root.querySelector('canvas');
  let controller;
  const progress = line => { status.textContent = line; };
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(output.value);
      progress('Results copied.');
    } catch {
      output.focus();
      output.select();
      progress('Results selected. Use your browser’s Copy command.');
    }
  };
  run.onclick = async () => {
    if (controller) { controller.abort(new Error('Run stopped.')); return; }
    controller = new AbortController();
    const {signal} = controller;
    const stop = message => controller?.abort(new Error(message));
    const checkTab = () => { if (document.hidden) stop('Tab hidden. Run again with this tab in front.'); };
    document.addEventListener('visibilitychange', checkTab, {signal});
    window.addEventListener('blur', () => stop('Window lost focus. Run again with this window in front.'), {signal});
    window.addEventListener('error', e => stop(e.message || 'The renderer reported an error.'), {signal});
    window.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.stopImmediatePropagation(); }
    }, {capture:true,signal});
    run.textContent = 'Stop';
    copy.disabled = true;
    const water=panel.querySelector('[data-case]').value==='water';
    const display = navigator.userAgent;
    output.hidden = false;
    output.value = water ? ['RidgePaint Stage 53.2 | Watercolor benchmark v1 | Wash Flat | Level tilt',
      display,'Canvas | Wet area | Brush frame avg / worst | Completed water steps | Dry Layer | Water field / underpaint / compute scratch (MiB, calculated)'].join('\n') : ['RidgePaint Stage 53.2 | Benchmark v1 | Seed ' + seed,
      canvasSize + ' × ' + canvasSize + ' px | 3 layers | 96 px Bristle Flat | 64 frame intervals',
      display, 'Strokes | Undo to GPU completion | Brush frame interval (average / worst)'].join('\n');
    progress('Preparing the test canvas…');
    let studio, brush;
    try {
      const layers = Array.from({length:water?1:3}, () => blankLayer());
      await new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), {once:true});
        studio = startStudio(canvas, layers, {
          benchmark: controls => { brush = controls; },
          status(kind, message) {
            if (kind === 'ready') resolve();
            else stop(message || 'The graphics connection changed. Run the benchmark again.');
          },
          history(){}, input(){}, document(){}, sheet(){}, layerError:stop
        });
      });
      if (water) await waterMeasurements(studio,brush,layers,signal,progress,line=>{output.value+='\n'+line});
      else await runMeasurements(studio, brush, layers, signal, progress, row => {
        output.value += '\n' + row.target + ' | ' + row.undo.toFixed(1) + ' ms | ' +
          row.mean.toFixed(1) + ' / ' + row.worst.toFixed(1) + ' ms';
      });
      progress('Finished. Copy the results to share them.');
    } catch (error) {
      const reason = signal.aborted ? signal.reason : error;
      output.value += '\nIncomplete run — ' + reason.message;
      progress(reason.message);
    } finally {
      controller.abort();
      studio?.dispose();
      controller = null;
      copy.disabled = false;
      run.textContent = 'Run Benchmark';
    }
  };
}

// A uniform wash occupies precisely the requested area before timed input starts.
// All recorded times include the regular renderer. Memory columns exclude history.
async function waterMeasurements(studio,brush,layers,signal,progress,report) {
  for (const size of [2048,4096]) for (const width of [1024,size]) {
    signal.throwIfAborted();
    progress('Preparing '+width+' × '+width+' wet pixels on a '+size+' px canvas…');
    const tiles=new Map(),tile=newTile();
    for (let i=0;i<tile.length;i+=4) {
      tile[i]=900; tile[i+1]=200; tile[i+2]=420|0xc000; tile[i+3]=1300;
    }
    for(let y=0;y<width/tileSpan;y++) for(let x=0;x<width/tileSpan;x++) tiles.set(tileKey(x,y),tile.slice());
    const paint={...freshPaint(),water:80,drying:45};
    const fixture={tool:'wetWash',tip:'wash',paper:'cold',layer:0,tiles,pending:new Set(),marks:[],drawn:0,wetNow:true};
    await studio.replacePainting({size:{width:size,height:size,dpi:300},layers,order:[0],selectedLayer:0,
      sheet:{paper:'cold',fill:null},paint,lightDegrees:0,thickness:0,history:[fixture],future:[]});
    await brush.whenPainted(); await nextFrame(signal);
    studio.setBrush('wash'); studio.setSize(24); studio.setColor('#c22775');
    input(brush,'pointerdown',150,230);
    progress('Measuring brush frames while the wash flows…');
    const intervals=[];let previous=await nextFrame(signal), start=previous, frame=0;
    while (frame<72 || brush.washSteps<2) {
      const now=await nextFrame(signal);
      if (now-start>90000) throw new Error('Watercolor measurement exceeded 90 seconds on this device.');
      if (frame>7) intervals.push(now-previous);
      previous=now; frame++;
      input(brush,'pointermove',150+160*(1-Math.cos(frame*.045)),230+70*Math.sin(frame*.05));
    }
    input(brush,'pointerup',150+160*(1-Math.cos(frame*.045)),230+70*Math.sin(frame*.05));
    await brush.whenPainted();
    const steps=brush.washSteps, begin=performance.now();
    studio.dryWatercolor(); await brush.whenPainted();
    const dry=performance.now()-begin;
    const mean=intervals.reduce((sum,v)=>sum+v,0)/intervals.length;
    const mb=1048576, tiled=tiles.size;
    const scratch=Math.min(tiled,16)*((66*66+64*64*2)*8+8)+32;
    report([size+'²',width+'²',mean.toFixed(1)+' / '+Math.max(...intervals).toFixed(1)+' ms',
      steps,dry.toFixed(1)+' ms',[(width*width*2/mb).toFixed(1),(width*width*4/mb).toFixed(1),(scratch/mb).toFixed(2)].join(' / ')].join(' | '));
  }
}
