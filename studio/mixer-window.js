import {useEffect,useRef} from './vendor/react-ui.js';

export function useMixerWindow(layout, park) {
  const panel=useRef(null), drag=useRef(null);
  function fit() {
    const el=panel.current;
    if (!el) return;
    const bar=el.closest('.controls').getBoundingClientRect();
    const edge=5, top=Math.min(bar.bottom+edge,window.innerHeight-edge);
    const room=Math.max(1,window.innerHeight-top-edge);
    const maxWidth=Math.max(1,window.innerWidth-2*edge);
    const minWidth=Math.min(238,maxWidth);
    const width=Math.max(minWidth,Math.min(maxWidth,layout.width ?? Math.min(480,(room-110)*1.7)));
    el.style.width=width+'px'; el.style.maxHeight=room+'px';
    if (Number.isFinite(layout.height)) {
      const minHeight=Math.min(room,Math.ceil(el.scrollHeight-el.querySelector('.mixer-board').offsetHeight)+68);
      el.style.height=Math.max(minHeight,Math.min(room,layout.height))+'px';
    } else el.style.height='';
    const trigger=el.parentElement.querySelector('button').getBoundingClientRect();
    el.style.left=Math.max(edge,Math.min(layout.x ?? trigger.left,window.innerWidth-width-edge))+'px';
    el.style.top=Math.max(top,Math.min(layout.y ?? top,window.innerHeight-el.offsetHeight-edge))+'px';
  }
  useEffect(()=>{
    fit(); const observer=new ResizeObserver(fit);
    observer.observe(panel.current); observer.observe(panel.current.closest('.controls'));
    window.addEventListener('resize',fit);
    return ()=>{observer.disconnect();window.removeEventListener('resize',fit);};
  },[layout]);
  function start(e,kind) {
    if (!e.isPrimary || e.button!==0 || drag.current || e.target.closest('.mixer-palette-actions,.mixer-close')) return;
    const rect=panel.current.getBoundingClientRect();
    drag.current={id:e.pointerId,kind,x:e.clientX,y:e.clientY,rect};
    e.currentTarget.setPointerCapture(e.pointerId); e.preventDefault();
  }
  function move(e) {
    const d=drag.current;
    if (!d || e.pointerId!==d.id) return;
    const dx=e.clientX-d.x, dy=e.clientY-d.y;
    layout.x=d.rect.left; layout.y=d.rect.top;
    if (d.kind==='move') { layout.x+=dx; layout.y+=dy; }
    else {
      layout.width=d.rect.width+(d.kind==='height'?0:dx);
      layout.height=d.rect.height+(d.kind==='width'?0:dy);
    }
    fit(); park();
  }
  function end(e) {
    if (drag.current?.id===e.pointerId) drag.current=null;
  }
  function handlers(kind) {
    return {onPointerDown:e=>start(e,kind),onPointerMove:move,onPointerUp:end,onPointerCancel:end,onLostPointerCapture:end};
  }
  function resizeHandle(kind) {
    return {...handlers(kind),onKeyDown(e) {
      const dx=kind==='height'?0:({ArrowLeft:-16,ArrowRight:16}[e.key]??0);
      const dy=kind==='width'?0:({ArrowUp:-16,ArrowDown:16}[e.key]??0);
      if (!dx && !dy) return;
      e.preventDefault();
      layout.width=panel.current.offsetWidth+dx;
      layout.height=panel.current.offsetHeight+dy;
      fit(); park();
    }};
  }
  return {panel,header:handlers('move'),width:resizeHandle('width'),height:resizeHandle('height'),grip:resizeHandle('both')};
}
