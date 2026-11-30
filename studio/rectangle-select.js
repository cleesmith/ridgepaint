import {h,useEffect,useRef} from './vendor/react-ui.js';

export function canvasRectangle(a,b,size) {
  const x=Math.max(0,Math.floor(Math.min(a.x,b.x))), y=Math.max(0,Math.floor(Math.min(a.y,b.y)));
  const right=Math.min(size.width,Math.ceil(Math.max(a.x,b.x)));
  const bottom=Math.min(size.height,Math.ceil(Math.max(a.y,b.y)));
  return right>x && bottom>y ? {x,y,width:right-x,height:bottom-y} : null;
}

export function RectangleSelect({studio,select,cancel,busy,error,release}) {
  const drag=useRef(null), outline=useRef(null), cancelButton=useRef(null);
  useEffect(()=>{
    studio.setFileOpen(true);
    cancelButton.current?.focus({preventScroll:true});
    window.addEventListener('blur',reset);
    window.addEventListener('resize',reset);
    return ()=>{studio.setFileOpen(false);window.removeEventListener('blur',reset);window.removeEventListener('resize',reset);};
  },[studio]);
  function reset() {
    drag.current=null;
    if (outline.current) outline.current.hidden=true;
  }
  function down(e) {
    if (busy || drag.current || !e.isPrimary || e.button!==0) return;
    e.preventDefault();
    const point=studio.view.mapping().toPaper(e.clientX,e.clientY);
    drag.current={id:e.pointerId,point,screenX:e.clientX,screenY:e.clientY};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function update(e) {
    const d=drag.current;
    if (!d || e.pointerId!==d.id) return null;
    const map=studio.view.mapping(), point=map.toPaper(e.clientX,e.clientY);
    const rect=canvasRectangle(d.point,point,studio.size), box=outline.current;
    box.hidden=!rect;
    if (rect) {
      const center=map.toScreen(rect.x+rect.width/2,rect.y+rect.height/2);
      const overlay=e.currentTarget.getBoundingClientRect();
      Object.assign(box.style,{left:center.x-overlay.left+'px',top:center.y-overlay.top+'px',
        width:rect.width*map.scale+'px',height:rect.height*map.scale+'px',
        transform:'translate(-50%,-50%) rotate('+map.angle+'rad)'});
    }
    return rect;
  }
  function up(e) {
    const d=drag.current;
    if (e.pointerId!==d?.id) return;
    const rect=update(e);
    reset();
    if (rect && (d.screenX!==e.clientX || d.screenY!==e.clientY)) select(rect);
  }
  function lost(e) { if (e.pointerId===drag.current?.id) reset(); }
  return [
    h('div',{key:'overlay',className:'transform-overlay rectangle-overlay',onPointerDown:down,
      onPointerMove:update,onPointerUp:up,onLostPointerCapture:lost,onPointerCancel:lost,'aria-hidden':true},
      h('div',{ref:outline,className:'transform-outline',hidden:true})),
    h('div',{key:'controls',className:'controls transform-controls',role:'group','aria-label':'Rectangle Select',
      onKeyDown:e=>{if(e.key==='Escape' && !busy){e.preventDefault();cancel();}}},
      h('strong',null,'Rectangle Select'),
      h('span',{role:'status'},busy?'Selecting…':error || 'Drag a box on the canvas.'),
      h('button',{type:'button',ref:cancelButton,disabled:busy,onClick:cancel},'Cancel'),
      h('small',{className:'transform-release'},release))
  ];
}
