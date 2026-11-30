import {h,useEffect,useRef,useState} from './vendor/react-ui.js';

export function PickColor({studio, apply, close, release, reading}) {
  const cancel = useRef(null), active = useRef(null), alive = useRef(true);
  const [message,setMessage] = useState('Tap a color on the canvas.');
  useEffect(()=>{
    alive.current=true;
    studio.setFileOpen(true);
    cancel.current?.focus({preventScroll:true});
    return ()=>{ alive.current=false; reading.current=false; studio.setFileOpen(false); };
  },[studio]);
  function down(e) {
    if (!e.isPrimary || e.button!==0 || reading.current || active.current!==null) return;
    e.preventDefault();
    active.current=e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  async function up(e) {
    if (active.current!==e.pointerId) return;
    active.current=null;
    reading.current=true;
    try {
      const hex=await studio.pickColor(e.clientX,e.clientY);
      if (!alive.current) return;
      if (hex) apply(hex);
      else setMessage('Tap inside the canvas to pick a color.');
    } catch {
      if (alive.current) setMessage('Could not read that color. Tap to try again.');
    } finally { reading.current=false; }
  }
  function lost(e) { if(active.current===e.pointerId) active.current=null; }
  return [
    h('div',{key:'overlay',className:'transform-overlay rectangle-overlay',onPointerDown:down,
      onPointerUp:up,onPointerCancel:lost,onLostPointerCapture:lost,'aria-hidden':true}),
    h('div',{key:'controls',className:'controls transform-controls',role:'group','aria-label':'Pick Color'},
      h('strong',null,'Pick Color'),h('span',{role:'status'},message),
      h('button',{type:'button',ref:cancel,onClick:close},'Cancel'),
      h('small',{className:'transform-release'},release))
  ];
}
