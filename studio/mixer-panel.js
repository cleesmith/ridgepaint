import {h, useEffect, useRef, useState} from './vendor/react-ui.js';
import {boardWidth, boardHeight} from './mixer-data.js?v=17';

export function MixerPanel({studio, loadColor, close}) {
  const pad = useRef(null), board = useRef(null), active = useRef(null), pickToken = useRef(0);
  const prefs = studio.mixerSettings();
  const [mode,setMode] = useState(!loadColor && prefs.mode==='pick' ? 'dab' : prefs.mode), [paint,setPaint] = useState(prefs.paint);
  const [ready,setReady] = useState(false), [message,setMessage] = useState('');
  const [hasPaint,setHasPaint] = useState(false), [confirmClear,setConfirmClear] = useState(false);
  useEffect(()=>{
    let open = true;
    studio.openMixer(pad.current).then(result=>{
      if (!open) { result.close(); return; }
      board.current = result; setHasPaint(result.hasPaint); setReady(true);
    }).catch(error=>{ if(open) setMessage(error.message || 'Could not open the mixer.'); });
    return ()=>{
      open = false; pickToken.current++; active.current = null;
      board.current?.close(); board.current = null;
    };
  },[studio]);
  function modeChange(value) {
    pickToken.current++; setConfirmClear(false); setMode(value); prefs.mode = value; setMessage('');
  }
  function changePalette() {
    if (!ready || active.current !== null) return;
    if (!hasPaint) {
      board.current.addStarterColors(); setHasPaint(true); modeChange('knife');
    } else if (confirmClear) {
      board.current.clear(); setHasPaint(false); modeChange('dab');
    } else {
      setConfirmClear(true);
    }
  }
  function paintChange(value) { prefs.paint = value; setPaint(value); }
  function point(e) {
    const rect = pad.current.getBoundingClientRect();
    const x = Math.floor((e.clientX-rect.left)*boardWidth/rect.width);
    const y = Math.floor((e.clientY-rect.top)*boardHeight/rect.height);
    return [Math.max(0,Math.min(boardWidth-1,x)),Math.max(0,Math.min(boardHeight-1,y))];
  }
  async function start(e) {
    if (!ready || e.button !== 0 || active.current !== null) return;
    setConfirmClear(false);
    const [x,y] = point(e);
    if (mode === 'pick') {
      const token = ++pickToken.current;
      try {
        const hex = await board.current.pick(x,y);
        if (token !== pickToken.current) return;
        if (hex) { paintChange(hex); loadColor(hex); setMessage('Brush loaded'); }
        else setMessage('Tap a spot with paint.');
      } catch { if (token === pickToken.current) setMessage('Could not pick up that color.'); }
      return;
    }
    setMessage('');
    if (mode === 'dab') { board.current.dab(x,y,paint); setHasPaint(true); return; }
    active.current = e.pointerId;
    pad.current.setPointerCapture(e.pointerId);
    board.current.begin(x,y);
  }
  function move(e) {
    if (e.pointerId !== active.current) return;
    const points = e.nativeEvent?.getCoalescedEvents?.() || [];
    for (const event of points) board.current.move(...point(event));
    board.current.move(...point(e));
  }
  function end(e) {
    if (e.pointerId !== active.current) return;
    if (e.type === 'pointerup') board.current.move(...point(e));
    board.current.end(); active.current = null;
  }
  const hints = {knife:'Drag one color through another.',dab:'Choose a color, then tap where you want a dab.',pick:'Tap paint to load its color into your brush.'};
  return h('section',{className:'panel mixer-panel',id:'mixer-panel','aria-label':'Mixer',
    onKeyDown:e=>{if(e.key==='Escape'){ e.preventDefault(); close(); }}},
    h('div',{className:'mixer-head'},h('strong',null,'Mixer'),
      h('div',{className:'mixer-palette-actions'},
        h('button',{type:'button',disabled:!ready,onClick:changePalette},hasPaint
          ? (confirmClear ? 'Confirm clear' : 'Clear palette') : 'Starter colors'),
        confirmClear && h('button',{type:'button',onClick:()=>setConfirmClear(false)},'Cancel')),
      h('button',{type:'button','aria-label':'Close mixer',onClick:close},'×')),
    h('canvas',{ref:pad,width:boardWidth,height:boardHeight,className:'mixing-pad',
      'aria-label':'Paint mixing palette', onPointerDown:start,onPointerMove:move,onPointerUp:end,
      onPointerCancel:end,onLostPointerCapture:end}),
    h('div',{className:'mixer-tools',role:'group','aria-label':'Mixer tools'},
      h('label',{className:'swatch',style:{'--ink':paint},title:'Dab color'},
        h('input',{type:'color',value:paint,'aria-label':'Dab color',
          onChange:e=>{ paintChange(e.target.value); modeChange('dab'); }})),
      ...[['dab','Dab'],['knife','Knife'],['pick','Pick up']].map(([key,label])=>
        h('button',{key,type:'button',disabled:!ready || (key==='pick' && !loadColor),'aria-pressed':mode===key,onClick:()=>modeChange(key)},label))),
    h('div',{className:'mixer-hint',role:'status'},message || (ready ? hints[mode] : 'Preparing palette…')));
}
