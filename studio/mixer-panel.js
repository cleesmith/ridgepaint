import {h, useEffect, useRef, useState} from './vendor/react-ui.js';
import {boardWidth, boardHeight} from './mixer-data.js?v=77';
import {paperTileSize} from './paper.js?v=97';
import {sheetColor} from './sheet.js?v=18';
import {useMixerWindow} from './mixer-window.js?v=80';

const clean={color:null,loaded:false};
function knifeTip(color,mini=false) {
  return h('svg',{viewBox:'0 0 36 28',preserveAspectRatio:mini?'xMidYMid meet':'none',className:mini?'knife-mini':'knife-tip','aria-hidden':true},
    h('path',{d:'M23 10L33 2L35 5L26 13Z',fill:'#59625f',stroke:'#252d29',strokeWidth:1.2}),
    h('path',{d:'M2 24Q1 22 4 18L14 6Q16 4 19 5L26 9Q29 12 25 16L7 25Q4 26 2 24Z',
      fill:'#cad0cc',fillOpacity:mini?1:.81,stroke:'#29352f',strokeWidth:1.25}),
    h('path',{d:'M5 21L16 8L21 8',fill:'none',stroke:'#fff',strokeWidth:1.1}),
    color && h('path',{d:'M3 23Q3 20 7 16Q9 19 12 15Q14 19 18 16L8 23Q5 25 3 23Z',fill:color,stroke:'#26332c',strokeWidth:.55}));
}

export function MixerPanel({studio, sheet, lightAngle, loadColor, close, layout, park}) {
  const pad=useRef(null), board=useRef(null), active=useRef(null), pickToken=useRef(0), bladeToken=useRef(0);
  const cursor=useRef(null), windowControls=useMixerWindow(layout,park);
  const paper=useRef(null);
  useEffect(()=>studio.view.observeMapping(({scale,angle})=>{
    paper.current.style.backgroundSize=(paperTileSize*scale)+'px';
    paper.current.style.transform='translate(-50%,-50%) rotate('+angle+'rad)';
  }),[studio]);
  useEffect(()=>{
    const el=paper.current;
    if (sheet.paper==='plain') return;
    let live=true, url;
    studio.mixerPaper(sheet,lightAngle).then(blob=>{
      if (live) { url=URL.createObjectURL(blob);el.style.backgroundImage='url('+url+')'; }
    }).catch(()=>{if (live) setMessage('Could not display the paper texture.');});
    return ()=>{live=false;el.style.backgroundImage='';if (url) URL.revokeObjectURL(url);};
  },[studio,sheet,lightAngle]);
  const prefs=studio.mixerSettings();
  const [mode,setMode]=useState(!loadColor && prefs.mode==='pick'?'dab':prefs.mode), [paint,setPaint]=useState(prefs.paint);
  const [knifeAction,setKnifeAction]=useState(prefs.knifeAction??'scoop');
  function chooseKnifeAction(value) { prefs.knifeAction=value; setKnifeAction(value); }
  const [ready,setReady]=useState(false), [message,setMessage]=useState('');
  const [hasPaint,setHasPaint]=useState(false), [confirmClear,setConfirmClear]=useState(false);
  const [blade,setBlade]=useState(clean), [stain,setStain]=useState(null);
  const [canUndo,setCanUndo]=useState(false);
  function inspect(afterScoop=false) {
    setCanUndo(board.current.canUndo);
    const token=++bladeToken.current;
    board.current.inspectBlade().then(info=>{
      if (token!==bladeToken.current) return;
      setBlade(info);
      if (!prefs.knifeAction && info.loaded) chooseKnifeAction('spread');
      if (afterScoop && !info.loaded && prefs.knifeAction==='spread') {
        chooseKnifeAction('scoop');setMessage('Tap a spot with paint.');
      }
    })
      .catch(()=>{if (token===bladeToken.current) setMessage('Could not read the knife load.');});
  }
  useEffect(()=>{
    let open=true;
    studio.openMixer(pad.current).then(result=>{
      if (!open) { result.close(); return; }
      board.current=result; setHasPaint(result.hasPaint); setReady(true); inspect();
    }).catch(error=>{if(open) setMessage(error.message || 'Could not open the mixer.');});
    return ()=>{
      open=false; pickToken.current++; bladeToken.current++; active.current=null;
      board.current?.close(); board.current=null;
    };
  },[studio]);
  function modeChange(value,action) {
    if (active.current!==null) return;
    if (action) chooseKnifeAction(action);
    pickToken.current++; setConfirmClear(false); setMode(value); prefs.mode=value; setMessage('');
    if (cursor.current) cursor.current.hidden=true;
  }
  function changePalette() {
    if (!ready || active.current!==null) return;
    if (!hasPaint) {
      board.current.addStarterColors(mode); setHasPaint(true); modeChange('knife','scoop');
    } else if (confirmClear) {
      ++bladeToken.current; board.current.clear(mode); setHasPaint(false); setBlade(clean); setStain(null); modeChange('dab');
    } else setConfirmClear(true);
    setCanUndo(board.current.canUndo);
  }
  function wipe() {
    if (!ready || active.current!==null) return;
    ++bladeToken.current; board.current.wipe(knifeAction); chooseKnifeAction('scoop');
    if (blade.color) setStain(blade.color);
    setCanUndo(board.current.canUndo);
    setBlade(clean); setConfirmClear(false); setMessage('Knife wiped. Tap paint to scoop.');
  }
  function undo() {
    if (active.current!==null) return;
    const step=board.current?.undo();
    if (!step) return;
    if (step.mode) modeChange(step.mode,step.knifeAction);
    setMessage(''); setStain(null); setConfirmClear(false); setHasPaint(board.current.hasPaint); inspect();
  }
  function edgeHandle(axis) {
    const label='Resize Mixer '+axis;
    return h('button',{type:'button',className:'mixer-edge '+axis,'aria-label':label,title:label,...windowControls[axis]});
  }
  function changePaint(value) { prefs.paint=value; setPaint(value); }
  function point(e) {
    const rect=pad.current.getBoundingClientRect();
    return [Math.floor((e.clientX-rect.left)*boardWidth/rect.width),Math.floor((e.clientY-rect.top)*boardHeight/rect.height)];
  }
  function onBoard([x,y]) { return x>=0 && x<boardWidth && y>=0 && y<boardHeight; }
  function showTip([x,y]) {
    if (!cursor.current) return;
    cursor.current.hidden=!onBoard([x,y]);
    cursor.current.style.left=((x+.5)*100/boardWidth)+'%';
    cursor.current.style.top=((y+.5)*100/boardHeight)+'%';
  }
  async function start(e) {
    if (!ready || e.button!==0 || active.current!==null) return;
    const pt=point(e); if (!onBoard(pt)) return;
    const [x,y]=pt; setConfirmClear(false); setMessage('');
    if (mode==='pick') {
      const token=++pickToken.current;
      try {
        const hex=await board.current.pick(x,y);
        if (token!==pickToken.current) return;
        if (hex) { changePaint(hex); loadColor(hex); setMessage('Brush loaded'); }
        else setMessage('Tap a spot with paint.');
      } catch { if (token===pickToken.current) setMessage('Could not pick up that color.'); }
      return;
    }
    if (mode==='dab') { board.current.dab(x,y,paint); setCanUndo(true); setHasPaint(true); return; }
    active.current=e.pointerId; pad.current.setPointerCapture(e.pointerId);
    showTip(pt); board.current.begin(x,y,knifeAction);
  }
  function move(e) {
    if (mode!=='knife' || !ready || (active.current!==null && active.current!==e.pointerId)) return;
    const pt=point(e); showTip(pt);
    if (active.current!==e.pointerId) return;
    if (!onBoard(pt)) {
      board.current.end(false); active.current=null; inspect();
      if (pad.current.hasPointerCapture(e.pointerId)) pad.current.releasePointerCapture(e.pointerId);
      return;
    }
    for (const event of (e.nativeEvent?.getCoalescedEvents?.() || [])) {
      const sample=point(event); if (onBoard(sample)) board.current.move(...sample);
    }
    if (onBoard(pt)) board.current.move(...pt);
  }
  function end(e) {
    if (e.pointerId!==active.current) return;
    const pt=point(e), commit=e.type==='pointerup' && onBoard(pt);
    if (commit) board.current.move(...pt,true);
    const tapped=board.current.end(commit);
    active.current=null;
    const scooped=tapped && knifeAction==='scoop';
    if (scooped) chooseKnifeAction('spread');
    inspect(scooped);
    if (e.pointerType==='touch' || !commit) cursor.current.hidden=true;
  }
  const hints={knife:knifeAction==='scoop' ? 'Tap paint to scoop it onto the knife.' :
      blade.loaded ? 'Knife loaded. Tap to drop paint or drag to spread it.' : 'Drag through a pile to spread it.', 
    dab:'Choose a color, then tap where you want a dab.',pick:'Tap paint to load its color into your brush.'};
  return h('section',{ref:windowControls.panel,className:'panel mixer-panel',id:'mixer-panel','aria-label':'Mixer',
    onKeyDown:e=>{if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase()==='z') {
        e.preventDefault();e.stopPropagation();if (!e.repeat && !e.shiftKey) undo();return;
      }
      if(e.key==='Escape'){ e.preventDefault(); close(); }}},
    h('div',{className:'mixer-head',...windowControls.header},h('strong',{title:'Drag to move the Mixer'},'Mixer'),
      h('div',{className:'mixer-palette-actions'},
        h('button',{type:'button',disabled:!canUndo,onClick:undo},'Undo'),
        h('button',{type:'button',disabled:!ready,onClick:changePalette},hasPaint?(confirmClear?'Confirm clear':'Clear palette'):'Starter colors'),
        confirmClear && h('button',{type:'button',onClick:()=>setConfirmClear(false)},'Cancel')),
      h('button',{type:'button',className:'mixer-close','aria-label':'Close mixer',onClick:close},'×')),
    h('div',{className:'mixer-board',style:{backgroundColor:sheetColor(sheet)}},
      h('span',{ref:paper,className:'mixer-paper','aria-hidden':true}),
      h('canvas',{ref:pad,width:boardWidth,height:boardHeight,className:'mixing-pad'+(ready && mode==='knife'?' using-knife':''),
        'aria-label':'Paint mixing palette',onPointerDown:start,onPointerMove:move,onPointerEnter:move,onPointerUp:end,
        onPointerLeave:()=>{if(cursor.current) cursor.current.hidden=true;},onPointerCancel:end,onLostPointerCapture:end}),
      mode==='knife' && h('span',{ref:cursor,className:'mixer-blade',hidden:true},knifeTip(blade.color))),
    h('div',{className:'mixer-tools',role:'group','aria-label':'Mixer tools'},
      h('label',{className:'swatch',style:{'--ink':paint},title:'Dab color'},
        h('input',{type:'color',value:paint,'aria-label':'Dab color',
          onChange:e=>{changePaint(e.target.value);modeChange('dab');}})),
      ...[['dab','Dab'],['scoop','Scoop'],['spread','Spread'],['pick','Load brush']].map(([key,label])=>{
        const knife=key==='scoop' || key==='spread';
        return h('button',{key,type:'button',disabled:!ready || (key==='pick' && !loadColor),
          'aria-pressed':knife ? mode==='knife' && knifeAction===key : mode===key,
          onClick:()=>modeChange(knife?'knife':key,knife?key:undefined)},
          knife && knifeTip(blade.color,true),label);
      })),
    edgeHandle('width'), edgeHandle('height'),
    h('div',{className:'mixer-foot'},
      h('div',{className:'mixer-hint',role:'status'},message || (ready?hints[mode]:'Preparing palette…')),
      mode==='knife' && h('button',{type:'button',className:'mixer-towel',title:'Tap or swipe the paper towel to wipe the knife',
        disabled:!ready,style:{'--stain':stain ?? 'transparent'},
        onPointerDown:e=>{if(e.button===0 && e.isPrimary) wipe();},onClick:e=>{if(e.detail===0) wipe();}},'Wipe knife'),
      h('button',{type:'button',className:'mixer-grip','aria-label':'Resize Mixer',title:'Drag to resize width and height',...windowControls.grip})));
}
