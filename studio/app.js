import {trackBrushCursor} from './brush-cursor.js?v=37';
import {ToolsPanel,brushLists,saveBrushLists,brushLabel} from './tools-panel.js?v=54';
import {PickColor} from './pick-color.js?v=32';
import {bindToolKeys} from './tool-keys.js?v=54';
import {writeDeviceImage} from './clipboard.js?v=48';
import {defaultWater, isWaterBrush} from './watercolor.js?v=41';
import {defaultInkWater, isMediaTip} from './media-brushes.js?v=41';
import {defaultRubMedium,isPastel} from './pastel.js?v=54';
import {PigmentPanel,tiltControl} from './paint-controls.js?v=54';
import {brushSetup, brushPaintSettings, readBrushPreference, saveBrushPreference, sizeKey, sizeRange} from './brush-memory.js?v=55';
import {MixerPanel} from './mixer-panel.js?v=17.1';
import {LayerPanel} from './layer-panel.js?v=53.2';
import {BackgroundControls} from './background-controls.js?v=23';
import {blankLayer, layerName} from './layer-stack.js?v=48';
import {RegionSelect} from './rectangle-select.js?v=27';
import {TransformControls} from './transform-controls.js?v=27';
import {h, createRoot, useEffect, useRef, useState} from './vendor/react-ui.js';
import {startStudio} from './brush.js?v=55';
import {FilePanel} from './file-panel.js?v=54.2';

import {letter, papers, initialSheet, sheetColor, printSize} from './sheet.js?v=18';
import {graphiteGrades} from './pencil.js?v=37';

const release = 'Stage 55';
function SidebarSlider({label, input}) {
  const [pointer, setPointer] = useState(null);
  useEffect(() => {
    if (pointer === null) return;
    const stop = () => setPointer(null);
    const release = e => { if (e.pointerId === pointer) stop(); };
    // Native range controls can finish a drag outside the slider.
    window.addEventListener('pointerup', release, true);
    window.addEventListener('pointercancel', release, true);
    window.addEventListener('blur', stop);
    return () => {
      window.removeEventListener('pointerup', release, true);
      window.removeEventListener('pointercancel', release, true);
      window.removeEventListener('blur', stop);
    };
  }, [pointer]);
  return h('label', {className:'sidebar-slider', title:label},
    h('input', {...input, 'aria-label':'Sidebar '+label.toLowerCase(), 'aria-orientation':'vertical',
      onPointerDownCapture:e => { if (e.isPrimary && e.button === 0) setPointer(e.pointerId); }}),
    pointer !== null && h('output', {'aria-hidden':true}, input['aria-valuetext']));
}

const historyClickGap = 300;

function HistoryButtons({buttons, step}) {
  const releasedButton = useRef(null);
  const lastStep = useRef({action:null, time:0});

  function activate(event, action) {
    // A mouse, pen or touch release may produce compatibility clicks. Consume it once.
    if (event.detail > 0 || event.nativeEvent.pointerType) {
      if (releasedButton.current !== event.currentTarget) return;
    }
    releasedButton.current = null;
    const now = performance.now();
    if (lastStep.current.action === action && now - lastStep.current.time < historyClickGap) return;
    lastStep.current = {action, time:now};
    step(action);
  }

  return h('div', {className:'history'}, ...['Undo', 'Redo'].map((label, i) =>
    h('button', {key:label, type:'button', title:label, disabled:!buttons[i],
      onPointerDown:() => { releasedButton.current = null; },
      onPointerCancel:() => { releasedButton.current = null; },
      onPointerUp:e => {
        if (e.isPrimary && e.button === 0) releasedButton.current = e.currentTarget;
      },
      onKeyDown:e => {
        if (e.repeat && (e.key === 'Enter' || e.key === ' ')) e.preventDefault();
      },
      onClick:e => activate(e,label.toLowerCase())
    },label)));
}

function App({initialBrush}) {
  const canvas = useRef(null), engine = useRef(null), input = useRef(null), layersButton = useRef(null);
  const [layers, setLayers] = useState(() => [blankLayer()]);
  const [order, setOrder] = useState([0]);
  const [layerBusy, setLayerBusy] = useState(false), [layerError, setLayerError] = useState('');
  const [selected, setSelected] = useState(0);
  const [open, setOpen] = useState('startup'), [paintingName,setPaintingName] = useState('Painting');
  const openPanel = useRef(null), toolsButton=useRef(null);
  const clearing = useRef(false);
  const tools=useRef(null), pickingRead=useRef(false), lastPick=useRef(0);
  const [picking,setPicking]=useState(false);
  const sidebarPicker=useRef(null), pickFromSidebar=useRef(false);
  const [lists,setLists]=useState(brushLists);
  useEffect(()=>saveBrushLists(lists),[lists]);
  useEffect(()=>bindToolKeys(window,()=>tools.current),[]);
  openPanel.current = open;
  const fileButton = useRef(null), mixerButton = useRef(null);
  const [transform, setTransform] = useState(null);
  const [clipBusy,setClipBusy]=useState(false), [clipMessage,setClipMessage]=useState('');
  const copying=useRef(false), copyNumber=useRef(0);
  const [regionTool,setRegionTool]=useState(null);
  const [removing,setRemoving] = useState(false);
  const surfaceButton = useRef(null), viewButton = useRef(null), viewReadout = useRef(null);
  const [paint,setPaint]=useState(initialBrush.paint), [tiltNotice,setTiltNotice]=useState('');
  const toolbar=useRef(null);
  const cursorNode=useRef(null), cursorTracker=useRef(null);
  const [showCursor,setShowCursor]=useState(()=>{
    try { return localStorage.getItem('ridgepaint.showBrushCursor') !== 'off'; }
    catch { return true; }
  });
  const [sidebarSide,setSidebarSide] = useState(() => {
    try {
      const side = localStorage.getItem('ridgepaint.sidebarSide');
      return side === 'right' || side === 'none' ? side : 'left';
    }
    catch { return 'left'; }
  });
  const [brushOpacity,setBrushOpacity] = useState(initialBrush.opacity);
  function changeSidebarSide(side) {
    setSidebarSide(side);
    try { localStorage.setItem('ridgepaint.sidebarSide',side); } catch {}
  }
  function changeCursor(visible) {
    setShowCursor(visible);
    try { localStorage.setItem('ridgepaint.showBrushCursor',visible ? 'on' : 'off'); } catch {}
  }
  const tilt=useRef(null), pigmentButton=useRef(null);
  const [dimensions,setDimensions] = useState(letter);
  const [sheet, setSheet] = useState(initialSheet);
  const [fillColor, setFillColor] = useState(sheetColor(initialSheet));
  const [thickness, setThickness] = useState(0);
  const [flowing, setFlowing] = useState(false);
  const [lightAngle, setLightAngle] = useState(0);
  const [status, setStatus] = useState({kind: 'starting', text: 'Preparing canvas…'});
  const [buttons, setButtons] = useState([false, false]);
  const [brush, setBrush] = useState(initialBrush.brush);
  const [showWater,setShowWater]=useState(false);
  const [action, setAction] = useState(initialBrush.action);
  const actions = useRef({...initialBrush.actions});
  const [sizes, setSizes] = useState(initialBrush.sizes);
  const [grip, setGrip] = useState(initialBrush.grip);
  const [grade, setGrade] = useState(initialBrush.grade);
  const isAirbrush = brush === 'airbrush';
  const isPencil = brush === 'pencil';
  const isCharcoal = brush === 'charcoal';
  const isKnife = brush === 'knife';
  const isThumb = brush === 'thumbRub';
  const pastel = isPastel(brush) || isThumb;
  const mediaTip = isMediaTip(brush);
  const watercolor = isWaterBrush(brush);
  const waterKey = brush === 'dipPen' ? 'inkWater' : 'water';
  const water = paint[waterKey] ?? (brush === 'dipPen' ? defaultInkWater : defaultWater);
  const isMonochrome = isPencil || isCharcoal;
  const size = sizes[sizeKey(brush)];
  const [color, setColor] = useState(initialBrush.paint.current.color);

  const opacityText = brushOpacity + '%';
  const opacityInput = {
    type:'range', min:0, max:100, value:brushOpacity, 'aria-valuetext':opacityText,
    onChange:e=>{
      const value = Number(e.target.value);
      setBrushOpacity(value);
      engine.current?.setBrushOpacity(value);
    }
  };
  const sizeText = watercolor ? size+'%' : isAirbrush ? String(size) : size+' px';
  const sizeInput = {
    type:'range', ...sizeRange(brush),
    value:size, 'aria-valuetext':sizeText,
    onChange:e=>{
      const value = Number(e.target.value);
      setSizes(previous => ({...previous,[sizeKey(brush)]:value}));
      engine.current?.setSize(value);
    }
  };

  const lastBrushRecord = useRef(null), recordSignature = useRef(null);
  const firstStrokeHere = useRef(true);
  useEffect(() => {
    const resume = () => { firstStrokeHere.current = true; };
    window.addEventListener('focus',resume);
    return () => window.removeEventListener('focus',resume);
  }, []);
  useEffect(() => {
    const surface = canvas.current;
    engine.current = startStudio(surface, layers, {
      view: text => { if (viewReadout.current) viewReadout.current.textContent = text; cursorTracker.current?.refresh(); },
      flowing: setFlowing,
      brushOpacity:setBrushOpacity,paint:setPaint,restoreTilt:(...args)=>tilt.current?.restore(...args),size: setDimensions, thickness: setThickness, color: setColor, layerBusy: setLayerBusy, layerError: setLayerError, selectionClosed:()=>setTransform(null),
      document: (restored,index,light,depth,stackOrder) => {
        setOrder(stackOrder);
        setLayerError('');
        setLayers(restored); setSelected(index); setLightAngle(light); setThickness(depth);
      },
      sheet: next => {
        setSheet(next);
        setFillColor(sheetColor(next));
      },
      brushUsed:kind => {
        // Switching tabs can make this brush the most recently used again.
        if (firstStrokeHere.current && lastBrushRecord.current) {
          saveBrushPreference(lastBrushRecord.current);
          firstStrokeHere.current = false;
        }
        rememberBrush(kind);
      },
      pickShortcut: e => tools.current.quickPick(e),
      dismissPanel: () => {
        if (!openPanel.current) return false;
        if (openPanel.current==='startup') return true;
        openPanel.current = null;
        setOpen(null);
        return true;
      },
      status: (kind, text) => {
        if (kind!=='ready') { setRegionTool(null); setPicking(false); ++lastPick.current; }
        setStatus({kind,text});
      },
      history: (undo, redo) => setButtons([undo, redo]),
      input: text => { if (input.current) input.current.textContent = text; }
    }, initialBrush);
    tilt.current=tiltControl(engine.current,setTiltNotice);
    return () => { tilt.current.dispose();engine.current.dispose(); };
  }, []);

  useEffect(() => { engine.current?.view.setMoveMode(open === 'view'); }, [open]);

  useEffect(() => {
    const modes = {...actions.current};
    if (brush !== 'thumbRub') modes[brush === 'pixel' ? 'pixel' : 'other'] = action;
    const record = {brush,sizes,opacity:brushOpacity,actions:modes,grip,grade,
      paint:brushPaintSettings(paint),...engine.current.brushDepths()};
    // Opening the app or changing a canvas-only setting need not write a preference.
    const signature = JSON.stringify(record);
    if (recordSignature.current !== null && recordSignature.current !== signature) saveBrushPreference(record);
    lastBrushRecord.current = record;
    recordSignature.current = signature;
  }, [brush,sizes,brushOpacity,action,grip,grade,paint,thickness]);

  // All popovers start below the last toolbar row, even when the tools wrap.
  useEffect(() => {
    const bar = toolbar.current;
    const panel = bar?.querySelector('.layers > .panel');
    if (!panel) return;
    const trigger = panel.parentElement.querySelector('button');
    function positionPanel() {
      const bounds = bar.getBoundingClientRect();
      const button = trigger.getBoundingClientRect();
      const edge = 6;
      const left = Math.max(edge, Math.min(button.left - bounds.left, bar.clientWidth - panel.offsetWidth - edge));
      panel.style.setProperty('--panel-left', left + 'px');
      panel.style.setProperty('--panel-room', Math.max(0, window.innerHeight - bounds.bottom - 2 * edge) + 'px');
    }
    positionPanel();
    const observer = new ResizeObserver(positionPanel);
    observer.observe(bar);
    observer.observe(trigger);
    window.addEventListener('resize', positionPanel);
    return () => { observer.disconnect(); window.removeEventListener('resize', positionPanel); };
  }, [open, brush, action, layers, status.kind]);

  function chooseTilt(mode, amount=paint.tiltAmount ?? 100, angle=paint.tiltAngle ?? 90) {
    engine.current.setPaint({...paint,tilt:mode,tiltAmount:amount,tiltAngle:angle});
    if(mode==='Device') tilt.current.enable();
    else tilt.current.restore(mode,amount,angle);
  }
  function loadMixedColor(hex) {
    const studio = engine.current;
    studio.setColor(hex);
    if (isThumb) {
      studio.setBrush('oilPastel'); studio.setSize(sizes.oilPastel); setBrush('oilPastel');
    } else if (isMonochrome || isKnife) {
      studio.setBrush('round'); studio.setSize(sizes.paint); setBrush('round');
    }
    studio.setAction('paint'); setAction('paint');
  }
  function rememberBrush(kind) {
    setLists(prev=>prev.recent[0]===kind ? prev : {...prev,recent:[kind,...prev.recent.filter(id=>id!==kind)].slice(0,5)});
  }
  function chooseBrush(kind) {
    if (!isThumb) actions.current[brush==='pixel'?'pixel':'other']=action;
    const nextAction=kind==='thumbRub' ? 'smudge' : actions.current[kind==='pixel'?'pixel':'other'];
    engine.current.setBrush(kind);
    engine.current.setSize(sizes[sizeKey(kind)]);
    engine.current.setAction(nextAction);
    setBrush(kind); setAction(nextAction);
    rememberBrush(kind);
    closeTools();
  }
  function chooseAction(value) {
    engine.current.setAction(value); setAction(value); setOpen(null);
  }
  function closeTools() {
    setOpen(null); setPicking(false);
    const trigger = pickFromSidebar.current ? sidebarPicker : toolsButton;
    pickFromSidebar.current=false;
    requestAnimationFrame(()=>trigger.current?.focus({preventScroll:true}));
  }
  function startPick(fromSidebar=false) {
    pickFromSidebar.current=fromSidebar===true;
    ++lastPick.current; setLayerError(''); setClipMessage(''); setOpen(null); setPicking(true);
  }
  function startRegion(kind) {
    ++copyNumber.current; setClipMessage(''); setLayerError('');
    setOpen(null); setRegionTool(kind);
  }
  async function selectContents() {
    ++copyNumber.current; setClipMessage(''); setLayerError('');
    const session=await engine.current.startContents();
    if (session) {setTransform(session); setOpen(null);}
  }
  function transformImage() {
    const session=engine.current.startTransform();
    if (session) {setTransform(session); setOpen(null);}
  }
  const selectable=Boolean(layers[selected]?.visible && layers[selected]?.opacity);
  function transformActive() {
    if (engine.current.canTransformImage(selected)) transformImage();
    else selectContents();
  }
  const available=status.kind==='ready' && !layerBusy && !transform && !regionTool && !removing &&
    !['startup','file','new-canvas'].includes(open);
  tools.current={
    available, picking, reading:()=>pickingRead.current, selectable,open,brush,fixedAction:isKnife || isThumb,action,
    toggle:()=>open==='tools'?closeTools():setOpen('tools'), close:closeTools, setAction:chooseAction,
    select:()=>startRegion('rectangle'), transform:transformActive, pick:startPick,
    quickPick(e) {
      if (!available || picking || open) return false;
      const version=++lastPick.current;
      engine.current.pickColor(e.clientX,e.clientY).then(hex=>{
        if (hex && version===lastPick.current && tools.current.available) engine.current.setColor(hex);
      }).catch(()=>{ if(version===lastPick.current)setLayerError('Could not read that color. Try picking again.'); });
      return true;
    }
  };
  async function clearPainting() {
    const studio = engine.current;
    if (!studio || clearing.current) return;
    clearing.current = true;
    setLayerBusy(true);
    studio.setFileOpen(true);
    try {
      const hasArt = await studio.hasCanvasContents().catch(() => true);
      if (!hasArt || window.confirm('Clear this painting? All layers and undo history will be discarded.')) {
        window.location.reload();
      }
    } finally {
      studio.setFileOpen(false);
      setLayerBusy(false);
      clearing.current = false;
    }
  }
  function closeView() { setOpen(null); viewButton.current?.focus(); }
  const drawingSurface = status.kind === 'ready' && !open && !picking && !layerBusy && !regionTool && !removing && !transform;
  const cursorEnabled = drawingSurface && showCursor;
  useEffect(()=>{
    if (!cursorEnabled || !cursorNode.current) return;
    const tracker = trackBrushCursor(canvas.current.parentElement,cursorNode.current,e=>engine.current?.brushFootprint(e));
    cursorTracker.current = tracker;
    return ()=>{ tracker.dispose(); cursorTracker.current = null; };
  },[cursorEnabled]);
  useEffect(()=>{ cursorTracker.current?.refresh(); },[brush,action,size,grip,selected,dimensions]);
  function viewAction(label, action, title) {
    return h('button', {type: 'button', title, 'aria-label': title,
      onClick: () => engine.current?.view[action]()}, label);
  }
  const viewPanel = open === 'view' && h('section', {id: 'view-panel', className: 'panel', 'aria-label': 'Canvas view',
    onKeyDown: e => { if (e.key === 'Escape') closeView(); }},
    h('div', {className: 'view-status'},
      h('span', null, 'Drag to move canvas'),
      h('output', {ref: viewReadout}, engine.current?.view.description())),
    h('div', {className: 'view-row'}, h('span', null, 'Zoom'),
      viewAction('−', 'zoomOut', 'Zoom out'), viewAction('+', 'zoomIn', 'Zoom in')),
    h('div', {className: 'view-row'}, h('span', null, 'Rotate'),
      viewAction('Left', 'turnLeft', 'Rotate left 15°'), viewAction('Right', 'turnRight', 'Rotate right 15°')),
    h('label', {className:'property'}, 'Brush sidebar', h('select', {value:sidebarSide,
      onChange:e=>changeSidebarSide(e.target.value)},
      h('option',{value:'left'},'Left'), h('option',{value:'right'},'Right'), h('option',{value:'none'},'None'))),
    h('label', {className:'cursor-choice'}, h('input',{type:'checkbox',checked:showCursor,
      onChange:e=>changeCursor(e.target.checked)}), 'Show brush cursor'),
    h('div', {className: 'view-actions'}, viewAction('Fit canvas', 'fit', 'Fit canvas'),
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
        h('button',{type:'button',onClick:()=>setFillColor(color),title:'Use the current pigment as the canvas fill color'},'Use pigment'),
        h('button', {type: 'button', onClick: () => engine.current?.fillCanvas(fillColor)}, 'Fill Canvas'))),
    (watercolor || brush === 'dipPen') && h('label',{className:'property'},'Water',
      h('input',{type:'range',min:0,max:100,value:water,
        onChange:e=>engine.current.setPaint({...paint,[waterKey]:Number(e.target.value)})}),
      h('output',null,water+'%')),
    watercolor && h('label',{className:'property'},'Clear water',
      h('input',{type:'checkbox',checked:paint.clearWater===true,
        onChange:e=>engine.current.setPaint({...paint,clearWater:e.target.checked})})),
    watercolor && h('label',{className:'property'},'Drying speed',
      h('input',{type:'range',min:1,max:100,value:paint.drying??45,
        onChange:e=>engine.current.setPaint({...paint,drying:Number(e.target.value)})}),
      h('output',null,(paint.drying??45)+'%')),
    (brush==='flat' || brush==='rake') && h('label',{className:'property'},'Brush load',
      h('input',{type:'range',min:0,max:100,value:paint.load,onChange:e=>engine.current.setPaint({...paint,load:Number(e.target.value)})}),h('output',null,paint.load+'%')),
    !isMonochrome && !pastel && !mediaTip && brush!=='pixel' && h('label', {className: 'property'}, 'Thickness', h('input', {type: 'range', min: 0, max: 100,
      'aria-label': 'Brush thickness', value: thickness, onChange: e => {
        const value = +e.target.value;
        setThickness(value);
        engine.current?.setThickness(value);
      }}), h('output', null, thickness + '%')),
    h('label',{className:'property'},'Canvas tilt',h('select',{value:paint.tilt,onChange:e=>chooseTilt(e.target.value)},
      ...['Level','Down','Left','Up','Right','Custom','Device'].map(v=>h('option',{key:v,value:v},v==='Device'?'Follow device':v==='Custom'?'Custom angle':v)))),
    paint.tilt==='Custom' && h('label',{className:'property'},'Direction',
      h('input',{type:'range',min:0,max:359,value:paint.tiltAngle ?? 90,
        onChange:e=>chooseTilt('Custom',paint.tiltAmount ?? 100,Number(e.target.value))}),
      h('output',null,(paint.tiltAngle ?? 90)+'°')),
    paint.tilt!=='Level' && paint.tilt!=='Device' &&
      h('label',{className:'property'},'Tilt amount',
        h('input',{type:'range',min:0,max:100,value:paint.tiltAmount ?? 100,
          onChange:e=>chooseTilt(paint.tilt,Number(e.target.value))}),h('output',null,(paint.tiltAmount ?? 100)+'%')),
    paint.tilt==='Device' && tiltNotice && h('p',{role:'status'},tiltNotice),
    paint.tilt==='Device' && tiltNotice && h('button',{onClick:()=>tilt.current.enable()},'Enable device tilt'),
    paint.tilt!=='Level' && !(watercolor && engine.current?.hasLiveWash?.()) && h('button',{type:'button',disabled:flowing,onClick:()=>engine.current.flow()},'Flow again'),
    h('label', {className: 'property'}, 'Light angle', h('input', {type: 'range', min: 0, max: 360,
      'aria-label': 'Light angle', value: lightAngle, onChange: e => {
        const value = +e.target.value;
        setLightAngle(value);
        engine.current?.setLightAngle(value);
      }}), h('output', null, lightAngle + '°')));
  async function paste(source) {
    if (copying.current || regionTool || transform || removing || layerBusy) return;
    setClipMessage('');
    ++copyNumber.current;
    const session=await engine.current.startPaste(source);
    if (session) { setTransform(session); setOpen(null); }
  }
  async function copySelection(cut) {
    if (copying.current || !transform?.copy || transform.pasting || (cut && !transform.canCut)) return;
    copying.current=true;
    const number=++copyNumber.current;
    setClipBusy(true);
    setClipMessage('');
    const result=transform.copy(cut);
    const device=writeDeviceImage(result);
    try {
      await result;
      setTransform(null);
      requestAnimationFrame(()=>layersButton.current?.focus({preventScroll:true}));
      const verb=cut?'Cut':'Copied';
      setClipMessage(verb+' to RidgePaint.');
      device.then(shared=>{
        if (number===copyNumber.current) setClipMessage(shared ? verb+'.' : verb+' in RidgePaint only.');
      });
    } catch(error) { setClipMessage(error.message || 'Could not copy this selection.'); }
    finally { copying.current=false; setClipBusy(false); }
  }
  useEffect(()=>{
    function editable(e) { return e.target?.closest?.('input, textarea, [contenteditable="true"], dialog'); }
    function keys(e) {
      if (editable(e) || !transform?.copy || transform.pasting || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      const key=e.key.toLowerCase();
      if (key!=='c' && key!=='x') return;
      e.preventDefault();
      if (!e.repeat) copySelection(key==='x');
    }
    function nativePaste(e) {
      if (editable(e) || picking || regionTool || removing || transform || layerBusy || (open && open!=='layers')) return;
      const isImage=item=>item.type==='image/png' || item.type==='image/jpeg';
      const file=[...(e.clipboardData?.files ?? [])].find(isImage) ??
        [...(e.clipboardData?.items ?? [])].find(item=>item.kind==='file' && isImage(item))?.getAsFile();
      if (file) { e.preventDefault(); paste({nativeImage:file}); }
      else if (!e.clipboardData?.types?.length && engine.current?.hasClipboard()) {
        e.preventDefault(); paste('local');
      }
    }
    document.addEventListener('keydown',keys);
    document.addEventListener('paste',nativePaste);
    return ()=>{document.removeEventListener('keydown',keys);document.removeEventListener('paste',nativePaste);};
  },[transform,regionTool,removing,layerBusy,open,picking]);
  const panel = open === 'layers' && h(LayerPanel,{
    layers, order, selected, watercolor, studio:engine.current, ready:status.kind === 'ready' && !layerBusy,
    updateLayers,
    onBackground:()=>{ setOpen(null);setRemoving(true); },
    onClose:()=>{ setOpen(null); layersButton.current?.focus(); },
    onPaste:paste,
    onRegion:startRegion,onSelectContents:selectContents,onTransform:transformImage
  });
  return h('main', {className: 'studio'},
    h('div', {className: 'surface'+(drawingSurface ? ' drawing-surface' : '')},
      // WebGPU owns the backing size after the first render. React sizes the displayed sheet.
      h('canvas', {ref: canvas, width: 1, height: 1,
        className:brush==='pixel'?'pixel-tool':undefined,
        style: {'--ratio': dimensions.width / dimensions.height}, 'aria-label': 'Painting canvas'}),
      cursorEnabled && h('span',{ref:cursorNode,hidden:true,className:'brush-cursor','aria-hidden':true},
        h('span',{className:'brush-outline'})),
      status.kind === 'error' && h('p', {className: 'notice', role: 'alert'}, status.text)),
    available && !picking && sidebarSide !== 'none' && h('aside',{className:'brush-sidebar '+sidebarSide,'aria-label':'Brush controls'},
      h(SidebarSlider,{label:'Brush size',input:sizeInput}),
      h('button',{type:'button',className:'sidebar-pick',title:'Pick a canvas color','aria-label':'Pick a canvas color',
        ref:sidebarPicker,onClick:()=>startPick(true),style:{'--ink':color}},h('span',{'aria-hidden':true})),
      h(SidebarSlider,{label:'Opacity',input:opacityInput})),
    picking ? h(PickColor,{studio:engine.current,release,reading:pickingRead,apply:hex=>{
      ++lastPick.current; engine.current.setColor(hex); closeTools();
    },close:closeTools}) : regionTool ? h(RegionSelect,{kind:regionTool,studio:engine.current,busy:layerBusy,error:layerError,release,cancel:()=>{
      setRegionTool(null);setLayerError('');
      requestAnimationFrame(()=>layersButton.current?.focus({preventScroll:true}));
    },select:async rect=>{
      const session=await engine.current.startContents(rect);
      if (session) {setRegionTool(null);setTransform(session);}
    }}) : removing ? h(BackgroundControls,{studio:engine.current,name:layerName(layers[selected],selected),close:()=>{
      setRemoving(false);requestAnimationFrame(()=>layersButton.current?.focus({preventScroll:true}));
    }}) : transform ? h(TransformControls,{session:transform,release,copySelection,clipBusy,clipMessage,name:layerName(layers[transform.layer],transform.layer),finish:apply=>{
      if (copying.current) return;
      transform.end(apply); setTransform(null);setClipMessage('');
      requestAnimationFrame(()=>layersButton.current?.focus({preventScroll:true}));
    }}) : h('div', {ref: toolbar, className: 'controls', role: 'group', inert:layerBusy || (open==='startup' && status.kind!=='ready'), 'aria-busy':layerBusy, 'aria-label': 'Painting controls'},
      h('img', {src:'./favicon.ico', alt:'RidgePaint', title:'RidgePaint', width:16, height:16, draggable:false}),
      h('button', {type:'button',ref:fileButton,'aria-haspopup':'dialog',onClick:()=>setOpen('file')},'File'),
      (open === 'file' || open === 'new-canvas' || (open === 'startup' && status.kind === 'ready')) && engine.current &&
        h(FilePanel,{startup:open==='startup',startNew:open!=='file',studio:engine.current,name:paintingName,setName:setPaintingName,
        close:()=>{setOpen(null);fileButton.current?.focus();}}),
      h('div',{className:'layers'},h('button',{type:'button',ref:toolsButton,className:'layers-button',
        disabled:status.kind!=='ready','aria-expanded':open==='tools','aria-controls':'tools-panel',
        title:'Tools (F3)',onClick:tools.current.toggle},'Tools - '+brushLabel(brush)),
        open==='tools' && h(ToolsPanel,{brush,action,choose:chooseBrush,changeAction:value=>{chooseAction(value);closeTools();},lists,
          favorite:()=>setLists(prev=>({...prev,favorites:prev.favorites.includes(brush)
            ? prev.favorites.filter(id=>id!==brush) : [...prev.favorites,brush]})),close:closeTools,
          commands:[
            ['Pick Color',startPick,undefined,false,'Pick a canvas color (I)'],
            ['Rectangle Select',()=>startRegion('rectangle'),undefined,!selectable,'Rectangle Select (M)'],
            ['Freehand Select',()=>startRegion('freehand'),undefined,!selectable],
            ['Select Contents',selectContents,undefined,!selectable],
            ['Canvas Setup',()=>setOpen('surface')],
            ['Transform',transformActive,undefined,!selectable,'Transform active layer contents (T)'],
            ['Undo',()=>engine.current.undo(),undefined,!buttons[0]],
            ['Redo',()=>engine.current.redo(),undefined,!buttons[1]]
          ]})),
      h('label', {className:'size'}, 'Size', h('input', {...sizeInput,'aria-label':'Brush size'}),
        h('output', null, sizeText)),
      h('label', {className:'size brush-opacity'}, 'Opacity',
        h('input', {...opacityInput,'aria-label':'Opacity'}), h('output', null, opacityText)),
      isThumb && h('label',{className:'size'},'Medium',h('input',{type:'range',min:0,max:100,
        'aria-label':'Blending medium',title:'Blending medium on the thumb',value:paint.rubMedium ?? defaultRubMedium,
        onChange:e=>engine.current.setPaint({...paint,rubMedium:Number(e.target.value)})}),
        h('output',null,(paint.rubMedium ?? defaultRubMedium)+'%')),
      h('div',{className:'layers pigment-picker'},
        h('button',{ref:pigmentButton,type:'button','aria-label':'Pigment',title:'Pigment','aria-expanded':open==='pigment',
          className:'pigment-button',style:{'--ink':color},onClick:()=>setOpen(open==='pigment'?null:'pigment')},'Pigment'),
        open==='pigment' && h(PigmentPanel,{paint,colorOnly:pastel || mediaTip,update:value=>engine.current.setPaint(value),close:()=>{
          setOpen(null);pigmentButton.current?.focus();
        }})),
      h('div',{className:'layers mixer-picker'},
        h('button',{type:'button',ref:mixerButton,className:'layers-button',disabled:status.kind!=='ready',
          'aria-expanded':open==='mixer','aria-controls':'mixer-panel',
          onClick:()=>setOpen(open==='mixer' ? null : 'mixer')},'Mixer'),
        open==='mixer' && status.kind==='ready' && h(MixerPanel,{studio:engine.current,loadColor:loadMixedColor,
          close:()=>{setOpen(null);mixerButton.current?.focus();}})),
      isCharcoal && h('select', {'aria-label': 'Charcoal grip', title: 'Charcoal grip', value: grip,
        onChange: e => { setGrip(e.target.value); engine.current?.setCharcoalGrip(e.target.value); }},
        h('option', {value: 'auto'}, 'Auto (pen tilt)'), h('option', {value: 'edge'}, 'Edge'),
        h('option', {value: 'side'}, 'Side')),
      isPencil && h('select', {'aria-label': 'Pencil grade', title: 'Pencil grade', value: grade,
        onChange: e => { setGrade(e.target.value); engine.current?.setGrade(e.target.value); }},
        ...graphiteGrades.map(name => h('option', {key: name, value: name}, name))),
      h('div', {className: 'layers layer-picker'}, h('button', {type: 'button', ref: layersButton, className: 'layers-button',
        'aria-label': 'Layers, painting on ' + layerName(layers[selected],selected), title:layerName(layers[selected],selected), 'aria-expanded': open === 'layers', 'aria-controls': 'layers-panel',
        onClick: () => setOpen(open === 'layers' ? null : 'layers')}, 'Layers · ' + (layers[selected].name || (selected + 1))), panel),
      watercolor && h('button',{type:'button','aria-pressed':showWater, title:'View water on the selected layer',
        onClick:()=>{ engine.current.setWaterGuide(!showWater); setShowWater(!showWater); }},
        showWater ? 'Hide water' : 'Show water'),
      h('div', {className: 'layers'}, h('button', {type: 'button', ref: surfaceButton, className: 'layers-button',
        'aria-expanded': open === 'surface', 'aria-controls': 'surface-panel',
        onClick: () => setOpen(open === 'surface' ? null : 'surface')}, 'Surface'), surfacePanel),
      h('div', {className: 'layers'}, h('button', {type: 'button', ref: viewButton, className: 'layers-button',
        'aria-expanded': open === 'view', 'aria-controls': 'view-panel',
        onClick: () => setOpen(open === 'view' ? null : 'view')}, 'View'), viewPanel),
      h(HistoryButtons, {buttons, step: action => engine.current?.[action]()}),
      h('button', {type:'button', title:'Clear the painting and start over',
        onClick:clearPainting}, 'Clear'),
      h('div', {className: 'readout'}, status.kind === 'starting' && h('span', {role: 'status'}, status.text),
        !isKnife && action === 'erase' && layers[selected].alphaLocked && h('span',{role:'status'}, 'Turn off Alpha Lock to erase'),
        clipMessage && !layerError && h('span',{role:'status'},clipMessage),
        layerError && h('span',{role:'alert'}, layerError),
        h('span', {ref: input, className: 'input-status'}),h('span',null,release))));
}
const root=document.getElementById('studio');
if (new URLSearchParams(location.search).has('bench')) {
  const {openBenchmark}=await import('./benchmark.js?v=54');
  openBenchmark(root,startStudio,blankLayer);
} else {
  const stored = await readBrushPreference();
  const initialBrush = brushSetup(stored,brushLists().recent[0]);
  createRoot(root).render(h(App,{initialBrush}));
}
