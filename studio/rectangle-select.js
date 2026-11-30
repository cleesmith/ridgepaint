import {freehandRegion} from './freehand.js?v=27';
import {h,useEffect,useRef} from './vendor/react-ui.js';

export function canvasRectangle(a,b,size) {
  const x=Math.max(0,Math.floor(Math.min(a.x,b.x))), y=Math.max(0,Math.floor(Math.min(a.y,b.y)));
  const right=Math.min(size.width,Math.ceil(Math.max(a.x,b.x)));
  const bottom=Math.min(size.height,Math.ceil(Math.max(a.y,b.y)));
  return right>x && bottom>y ? {x,y,width:right-x,height:bottom-y} : null;
}

export function RegionSelect({kind,studio,select,cancel,busy,error,release}) {
  const freehand=kind==='freehand', title=freehand?'Freehand Select':'Rectangle Select';
  const line=useRef(null);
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
    line.current?.points.clear();
  }
  function down(e) {
    if (busy || drag.current || !e.isPrimary || e.button!==0) return;
    e.preventDefault();
    const point=studio.view.mapping().toPaper(e.clientX,e.clientY);
    drag.current={id:e.pointerId,point,screenX:e.clientX,screenY:e.clientY};
    if (freehand) {
      const d=drag.current;
      d.path=[]; d.map=studio.view.mapping(); d.overlay=e.currentTarget.getBoundingClientRect();
      addSample(d,e,true);
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function addSample(d,sample,final=false) {
    const {clientX,clientY}=sample;
    if (d.path.length) {
      const distance=Math.hypot(clientX-d.lastX,clientY-d.lastY);
      if (distance===0 || (!final && distance<0.75)) return;
    }
    const p=d.map.toPaper(clientX,clientY);
    d.path.push(p.x,p.y);
    d.lastX=clientX;d.lastY=clientY;
    const vertex=line.current.ownerSVGElement.createSVGPoint();
    vertex.x=clientX-d.overlay.left;vertex.y=clientY-d.overlay.top;
    line.current.points.appendItem(vertex);
  }
  function update(e) {
    const d=drag.current;
    if (!d || e.pointerId!==d.id) return null;
    if (freehand) {
      for (const sample of e.nativeEvent.getCoalescedEvents?.() ?? []) addSample(d,sample);
      addSample(d,e,e.type==='pointerup');
      return null;
    }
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
    if (freehand) {
      const region=freehandRegion(d.path,studio.size);
      reset();
      if (region) select(region);
      return;
    }
    reset();
    if (rect && (d.screenX!==e.clientX || d.screenY!==e.clientY)) select(rect);
  }
  function lost(e) { if (e.pointerId===drag.current?.id) reset(); }
  return [
    h('div',{key:'overlay',className:'transform-overlay rectangle-overlay',onPointerDown:down,
      onPointerMove:update,onPointerUp:up,onLostPointerCapture:lost,onPointerCancel:lost,'aria-hidden':true},
      freehand ? h('svg',{className:'freehand-trace'},
        h('polyline',{ref:line,id:'live-freehand-line',className:'trace-edge'}),
        h('use',{href:'#live-freehand-line',className:'trace-dashes'}))
        : h('div',{ref:outline,className:'transform-outline',hidden:true})),
    h('div',{key:'controls',className:'controls transform-controls',role:'group','aria-label':title,
      onKeyDown:e=>{if(e.key==='Escape' && !busy){e.preventDefault();cancel();}}},
      h('strong',null,title),
      h('span',{role:'status'},busy?'Selecting…':error || (freehand?'Trace around the detail, then lift.':'Drag a box on the canvas.')),
      h('button',{type:'button',ref:cancelButton,disabled:busy,onClick:cancel},'Cancel'),
      h('small',{className:'transform-release'},release))
  ];
}
