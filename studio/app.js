import {MixerPanel} from './mixer-panel.js?v=17.1';
import {LayerPanel} from './layer-panel.js?v=15';
import {blankLayer, layerName} from './layer-stack.js?v=13.2';
import {TransformControls} from './transform-controls.js?v=18';
import {h, createRoot, useEffect, useRef, useState} from './vendor/react-ui.js';
import {startStudio} from './brush.js?v=19';
import {FilePanel} from './file-panel.js?v=19';

import {letter, papers, initialSheet, sheetColor, printSize} from './sheet.js?v=18';
import {graphiteGrades, defaultGrade} from './pencil.js?v=8';

const sizeKey = tool => ['pencil', 'charcoal', 'rake'].includes(tool) ? tool : 'paint';

function App() {
  const canvas = useRef(null), engine = useRef(null), input = useRef(null), layersButton = useRef(null);
  const [layers, setLayers] = useState(() => [blankLayer()]);
  const [order, setOrder] = useState([0]);
  const [layerBusy, setLayerBusy] = useState(false), [layerError, setLayerError] = useState('');
  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState(null), [paintingName,setPaintingName] = useState('Painting');
  const fileButton = useRef(null), mixerButton = useRef(null);
  const [transform, setTransform] = useState(null);
  const surfaceButton = useRef(null), viewButton = useRef(null), viewReadout = useRef(null);
  const [dimensions,setDimensions] = useState(letter);
  const [sheet, setSheet] = useState(initialSheet);
  const [fillColor, setFillColor] = useState(sheetColor(initialSheet));
  const [thickness, setThickness] = useState(0);
  const [lightAngle, setLightAngle] = useState(0);
  const [status, setStatus] = useState({kind: 'starting', text: 'Preparing canvas…'});
  const [buttons, setButtons] = useState([false, false]);
  const [brush, setBrush] = useState('round');
  const [action, setAction] = useState('paint');
  const [sizes, setSizes] = useState({paint: 18, pencil: 5, charcoal: 32, rake: 48});
  const [grip, setGrip] = useState('auto');
  const [grade, setGrade] = useState(defaultGrade);
  const isPencil = brush === 'pencil';
  const isCharcoal = brush === 'charcoal';
  const isKnife = brush === 'knife';
  const isDry = isPencil || isCharcoal;
  const size = sizes[sizeKey(brush)];
  const [color, setColor] = useState('#213029');

  useEffect(() => {
    const surface = canvas.current;
    engine.current = startStudio(surface, layers, {
      view: text => { if (viewReadout.current) viewReadout.current.textContent = text; },
      size: setDimensions, thickness: setThickness, color: setColor, layerBusy: setLayerBusy, layerError: setLayerError,
      document: (restored,index,light,depth,stackOrder) => {
        setOrder(stackOrder);
        setLayerError('');
        setLayers(restored); setSelected(index); setLightAngle(light); setThickness(depth);
      },
      sheet: next => {
        setSheet(next);
        setFillColor(sheetColor(next));
      },
      status: (kind, text) => setStatus({kind, text}),
      history: (undo, redo) => setButtons([undo, redo]),
      input: text => { if (input.current) input.current.textContent = text; }
    });
    return () => engine.current.dispose();
  }, []);

  useEffect(() => { engine.current?.view.setMoveMode(open === 'view'); }, [open]);

  function loadMixedColor(hex) {
    const studio = engine.current;
    studio.setColor(hex);
    if (isDry || isKnife) {
      studio.setBrush('round'); studio.setSize(sizes.paint); setBrush('round');
    }
    studio.setAction('paint'); setAction('paint');
  }
  function closeView() { setOpen(null); viewButton.current?.focus(); }
  function viewAction(label, action, title) {
    return h('button', {type: 'button', title, 'aria-label': title,
      onClick: () => engine.current?.view[action]()}, label);
  }
  const viewPanel = open === 'view' && h('section', {id: 'view-panel', className: 'panel', 'aria-label': 'Canvas view',
    onKeyDown: e => { if (e.key === 'Escape') closeView(); }},
    h('div', {className: 'view-status'},
      h('span', null, 'Drag to move paper'),
      h('output', {ref: viewReadout}, engine.current?.view.description())),
    h('div', {className: 'view-row'}, h('span', null, 'Zoom'),
      viewAction('−', 'zoomOut', 'Zoom out'), viewAction('+', 'zoomIn', 'Zoom in')),
    h('div', {className: 'view-row'}, h('span', null, 'Rotate'),
      viewAction('Left', 'turnLeft', 'Rotate left 15°'), viewAction('Right', 'turnRight', 'Rotate right 15°')),
    h('div', {className: 'view-actions'}, viewAction('Fit sheet', 'fit', 'Fit sheet'),
      h('button', {type: 'button', onClick: closeView}, 'Done')));

  function updateLayers(next, index) {
    setLayers(next);
    setSelected(index);
    engine.current?.setLayers(next, index);
  }
  const surfacePanel = open === 'surface' && h('section', {id: 'surface-panel', className: 'panel',
    'aria-label': 'Paint surface',
    onKeyDown: e => { if (e.key === 'Escape') { setOpen(null); surfaceButton.current?.focus(); } }},
    h('div', {className: 'paper-settings'},
      h('strong', {className: 'paper-format'}, dimensions.width === letter.width && dimensions.height === letter.height && dimensions.dpi === letter.dpi
        ? 'US Letter · 300 DPI' : 'Canvas · ' + dimensions.dpi + ' DPI'),
      h('div', {className: 'paper-dimensions'},
        dimensions.width + ' × ' + dimensions.height + ' px · ' + printSize(dimensions)),
      h('button',{type:'button',className:'new-canvas-link',onClick:()=>setOpen('new-canvas')},'New canvas…'),
      h('label', {className: 'property'}, 'Paper', h('select', {value: sheet.paper,
        onChange: e => engine.current?.setPaper(e.target.value)},
        ...Object.entries(papers).map(([id, paper]) => h('option', {key: id, value: id}, paper.name)))),
      h('div', {className: 'fill-row'},
        h('label', {className: 'fill-picker'}, 'Color', h('span', {className: 'swatch', style: {'--ink': fillColor}},
          h('input', {type: 'color', 'aria-label': 'Canvas fill color', value: fillColor,
            onChange: e => setFillColor(e.target.value)}))),
        h('button', {type: 'button', onClick: () => engine.current?.fillCanvas(fillColor)}, 'Fill Canvas'))),
    !isDry && h('label', {className: 'property'}, 'Thickness', h('input', {type: 'range', min: 0, max: 100,
      'aria-label': 'Brush thickness', value: thickness, onChange: e => {
        const value = +e.target.value;
        setThickness(value);
        engine.current?.setThickness(value);
      }}), h('output', null, thickness + '%')),
    h('label', {className: 'property'}, 'Light angle', h('input', {type: 'range', min: 0, max: 360,
      'aria-label': 'Light angle', value: lightAngle, onChange: e => {
        const value = +e.target.value;
        setLightAngle(value);
        engine.current?.setLightAngle(value);
      }}), h('output', null, lightAngle + '°')));
  const panel = open === 'layers' && h(LayerPanel,{
    layers, order, selected, studio:engine.current, ready:status.kind === 'ready',
    anchor:layersButton, updateLayers,
    onClose:()=>{ setOpen(null); layersButton.current?.focus(); },
    onTransform:()=>{
      const session = engine.current.startTransform();
      if (session) { setTransform(session); setOpen(null); }
    }
  });
  return h('main', {className: 'studio'},
    h('div', {className: 'surface'},
      // WebGPU owns the backing size after the first render. React sizes the displayed sheet.
      h('canvas', {ref: canvas, width: letter.width, height: letter.height,
        style: {'--ratio': dimensions.width / dimensions.height}, 'aria-label': 'Painting canvas'}),
      status.kind === 'error' && h('p', {className: 'notice', role: 'alert'}, status.text)),
    transform ? h(TransformControls,{session:transform,name:layerName(layers[transform.layer],transform.layer),finish:apply=>{
      transform.end(apply); setTransform(null);
      requestAnimationFrame(()=>layersButton.current?.focus({preventScroll:true}));
    }}) : h('div', {className: 'controls', role: 'group', inert:layerBusy, 'aria-busy':layerBusy, 'aria-label': 'Painting controls'},
      h('button', {type:'button',ref:fileButton,'aria-haspopup':'dialog',onClick:()=>setOpen('file')},'File'),
      (open === 'file' || open === 'new-canvas') && engine.current && h(FilePanel,{startNew:open==='new-canvas',studio:engine.current,name:paintingName,setName:setPaintingName,
        close:()=>{setOpen(null);fileButton.current?.focus();}}),
      action === 'paint' && !isDry && !isKnife && h('span', {className: 'swatch', title: 'Brush color', style: {'--ink': color}},
        h('input', {type: 'color', value: color, 'aria-label': 'Brush color', onChange: e => {
          engine.current?.setColor(e.target.value); }})),
      h('div',{className:'layers mixer-picker'},
        h('button',{type:'button',ref:mixerButton,className:'layers-button',disabled:status.kind!=='ready',
          'aria-expanded':open==='mixer','aria-controls':'mixer-panel',
          onClick:()=>setOpen(open==='mixer' ? null : 'mixer')},'Mixer'),
        open==='mixer' && status.kind==='ready' && h(MixerPanel,{studio:engine.current,loadColor:loadMixedColor,
          close:()=>{setOpen(null);mixerButton.current?.focus();}})),
      h('select', {'aria-label': 'Painting tool', title: 'Painting tool', value: brush,
        onChange: e => {
          const kind = e.target.value;
          engine.current?.setBrush(kind);
          engine.current?.setSize(sizes[sizeKey(kind)]);
          setBrush(kind);
        }},
        h('option', {value: 'round'}, 'Round'), h('option', {value: 'flat'}, 'Flat bristle'),
        h('option', {value: 'rake'}, 'Bristle Rake'), h('option', {value: 'airbrush'}, 'Airbrush'), h('option', {value: 'knife'}, 'Palette knife'),
        h('option', {value: 'pencil'}, 'Graphite Pencil'), h('option', {value: 'charcoal'}, 'Charcoal Stick')),
      !isKnife && h('select', {'aria-label': 'Brush action', title: 'Brush action', value: action,
        onChange: e => { setAction(e.target.value); engine.current?.setAction(e.target.value); }},
        h('option', {value:'paint'}, 'Paint'), h('option', {value:'erase'}, 'Erase'),
        h('option', {value:'smudge'}, 'Smudge')),
      isCharcoal && h('select', {'aria-label': 'Charcoal grip', title: 'Charcoal grip', value: grip,
        onChange: e => { setGrip(e.target.value); engine.current?.setCharcoalGrip(e.target.value); }},
        h('option', {value: 'auto'}, 'Auto (pen tilt)'), h('option', {value: 'edge'}, 'Edge'),
        h('option', {value: 'side'}, 'Side')),
      isPencil && h('select', {'aria-label': 'Pencil grade', title: 'Pencil grade', value: grade,
        onChange: e => { setGrade(e.target.value); engine.current?.setGrade(e.target.value); }},
        ...graphiteGrades.map(name => h('option', {key: name, value: name}, name))),
      h('label', {className: 'size'}, 'Size', h('input', {type: 'range', min: isPencil ? 1 : 3, max: 56, value: size,
        'aria-label': 'Brush size', onChange: e => { const value = +e.target.value;
          setSizes(previous => ({...previous, [sizeKey(brush)]: value}));
          engine.current?.setSize(value); }}),
        h('output', null, size + ' px')),
      h('div', {className: 'layers layer-picker'}, h('button', {type: 'button', ref: layersButton, className: 'layers-button',
        'aria-label': 'Layers, painting on ' + layerName(layers[selected],selected), title:layerName(layers[selected],selected), 'aria-expanded': open === 'layers', 'aria-controls': 'layers-panel',
        onClick: () => setOpen(open === 'layers' ? null : 'layers')}, 'Layers · ' + (layers[selected].name || (selected + 1))), panel),
      h('div', {className: 'layers'}, h('button', {type: 'button', ref: surfaceButton, className: 'layers-button',
        'aria-expanded': open === 'surface', 'aria-controls': 'surface-panel',
        onClick: () => setOpen(open === 'surface' ? null : 'surface')}, 'Surface'), surfacePanel),
      h('div', {className: 'layers'}, h('button', {type: 'button', ref: viewButton, className: 'layers-button',
        'aria-expanded': open === 'view', 'aria-controls': 'view-panel',
        onClick: () => setOpen(open === 'view' ? null : 'view')}, 'View'), viewPanel),
      h('div', {className: 'history'}, ...['undo', 'redo'].map((action, i) => h('button', {key: action,
        type: 'button', disabled: !buttons[i], title: action === 'undo' ? 'Undo' : 'Redo',
        onClick: () => engine.current?.[action]()}, i === 0 ? 'Undo' : 'Redo'))),
      h('div', {className: 'readout'}, status.kind === 'starting' && h('span', {role: 'status'}, status.text),
        !isKnife && action === 'erase' && layers[selected].alphaLocked && h('span',{role:'status'}, 'Turn off Alpha Lock to erase'),
        layerError && h('span',{role:'alert'}, layerError),
        h('span', {ref: input, className: 'input-status'}))));
}
createRoot(document.getElementById('studio')).render(h(App));
