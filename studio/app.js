import {h, createRoot, useEffect, useRef, useState} from './vendor/react-ui.js';
import {startStudio} from './brush.js?v=8.1';

import {graphiteGrades, defaultGrade} from './pencil.js?v=8';

const newLayer = () => ({visible: true, opacity: 100, mode: 'normal'});

const sizeKey = tool => tool === 'pencil' || tool === 'charcoal' ? tool : 'paint';

function App() {
  const canvas = useRef(null), engine = useRef(null), input = useRef(null), layersButton = useRef(null);
  const [layers, setLayers] = useState(() => [newLayer()]);
  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState(null);
  const surfaceButton = useRef(null);
  const [thickness, setThickness] = useState(0);
  const [lightAngle, setLightAngle] = useState(0);
  const [status, setStatus] = useState({kind: 'starting', text: 'Preparing canvas…'});
  const [buttons, setButtons] = useState([false, false]);
  const [brush, setBrush] = useState('round');
  const [sizes, setSizes] = useState({paint: 18, pencil: 5, charcoal: 32});
  const [grip, setGrip] = useState('auto');
  const [grade, setGrade] = useState(defaultGrade);
  const isPencil = brush === 'pencil';
  const isCharcoal = brush === 'charcoal';
  const isDry = isPencil || isCharcoal;
  const size = sizes[sizeKey(brush)];
  const [color, setColor] = useState('#213029');

  useEffect(() => {
    const surface = canvas.current;
    const rect = surface.parentElement.getBoundingClientRect();
    const scale = Math.min(window.devicePixelRatio || 1, 2048 / Math.max(rect.width, rect.height),
      Math.sqrt(2200000 / Math.max(1, rect.width * rect.height)));
    surface.width = Math.max(1, Math.round(rect.width * scale));
    surface.height = Math.max(1, Math.round(rect.height * scale));
    surface.style.setProperty('--ratio', surface.width / surface.height);
    engine.current = startStudio(surface, layers, {
      status: (kind, text) => setStatus({kind, text}),
      history: (undo, redo) => setButtons([undo, redo]),
      input: text => { if (input.current) input.current.textContent = text; }
    });
    return () => engine.current.dispose();
  }, []);

  function updateLayers(next, index) {
    setLayers(next);
    setSelected(index);
    engine.current?.setLayers(next, index);
  }
  function changeLayer(index, patch) {
    updateLayers(layers.map((layer, i) => i === index ? {...layer, ...patch} : layer), selected);
  }
  const active = layers[selected];
  const layerRows = layers.map((layer, index) => {
    const label = 'Layer ' + (index + 1);
    return h('div', {className: 'layer-row', key: index},
      h('button', {type: 'button', className: 'select-layer', 'aria-pressed': selected === index,
        onClick: () => updateLayers(layers, index)}, label),
      h('label', {className: 'visibility'}, h('input', {type: 'checkbox', checked: layer.visible,
        'aria-label': 'Show ' + label, onChange: e => changeLayer(index, {visible: e.target.checked})}), 'Visible'));
  }).reverse();
  const surfacePanel = open === 'surface' && h('section', {id: 'surface-panel', className: 'panel',
    'aria-label': 'Paint surface',
    onKeyDown: e => { if (e.key === 'Escape') { setOpen(null); surfaceButton.current?.focus(); } }},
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
  const panel = open === 'layers' && h('section', {id: 'layers-panel', className: 'panel', 'aria-label': 'Layers',
    onKeyDown: e => { if (e.key === 'Escape') { setOpen(null); layersButton.current?.focus(); } }},
    layers.length === 1 && h('button', {type: 'button', className: 'add',
      onClick: () => updateLayers([...layers, newLayer()], 1)}, '+ Add layer'),
    h('div', {className: 'rows'}, ...layerRows),
    h('label', {className: 'property'}, 'Blend mode', h('select', {value: active.mode,
      onChange: e => changeLayer(selected, {mode: e.target.value})},
      h('option', {value: 'normal'}, 'Normal'), h('option', {value: 'multiply'}, 'Multiply'))),
    h('label', {className: 'property'}, 'Opacity', h('input', {type: 'range', min: 0, max: 100,
      'aria-label': 'Layer opacity', value: active.opacity, onChange: e => changeLayer(selected, {opacity: +e.target.value})}),
      h('output', null, active.opacity + '%')));
  return h('main', {className: 'studio'},
    h('div', {className: 'surface'},
      h('canvas', {ref: canvas, 'aria-label': 'Painting canvas'}),
      status.kind === 'error' && h('p', {className: 'notice', role: 'alert'}, status.text)),
    h('div', {className: 'controls', role: 'group', 'aria-label': 'Painting controls'},
      !isDry && h('span', {className: 'swatch', title: 'Brush color', style: {'--ink': color}},
        h('input', {type: 'color', value: color, 'aria-label': 'Brush color', onChange: e => {
          setColor(e.target.value); engine.current?.setColor(e.target.value); }})),
      h('select', {'aria-label': 'Painting tool', title: 'Painting tool', value: brush,
        onChange: e => {
          const kind = e.target.value;
          engine.current?.setBrush(kind);
          engine.current?.setSize(sizes[sizeKey(kind)]);
          setBrush(kind);
        }},
        h('option', {value: 'round'}, 'Round'), h('option', {value: 'flat'}, 'Flat bristle'),
        h('option', {value: 'airbrush'}, 'Airbrush'), h('option', {value: 'knife'}, 'Palette knife'),
        h('option', {value: 'pencil'}, 'Graphite Pencil'), h('option', {value: 'charcoal'}, 'Charcoal Stick')),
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
      h('div', {className: 'layers'}, h('button', {type: 'button', ref: layersButton, className: 'layers-button',
        'aria-label': 'Layers, painting on Layer ' + (selected + 1), 'aria-expanded': open === 'layers', 'aria-controls': 'layers-panel',
        onClick: () => setOpen(open === 'layers' ? null : 'layers')}, 'Layers · ' + (selected + 1)), panel),
      h('div', {className: 'layers'}, h('button', {type: 'button', ref: surfaceButton, className: 'layers-button',
        'aria-expanded': open === 'surface', 'aria-controls': 'surface-panel',
        onClick: () => setOpen(open === 'surface' ? null : 'surface')}, 'Surface'), surfacePanel),
      h('div', {className: 'history'}, ...['undo', 'redo'].map((action, i) => h('button', {key: action,
        type: 'button', disabled: !buttons[i], title: action === 'undo' ? 'Undo stroke' : 'Redo stroke',
        onClick: () => engine.current?.[action]()}, i === 0 ? 'Undo' : 'Redo'))),
      h('div', {className: 'readout'}, status.kind === 'starting' && h('span', {role: 'status'}, status.text),
        h('span', {ref: input, className: 'input-status'}))));
}
createRoot(document.getElementById('studio')).render(h(App));
