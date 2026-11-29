import {h,useEffect,useRef,useState} from './vendor/react-ui.js';

export function BackgroundControls({studio,name,close}) {
  const [tolerance,setTolerance]=useState(12), [busy,setBusy]=useState(false), [error,setError]=useState('');
  const job=useRef(null), down=useRef(null), auto=useRef(null);
  useEffect(()=>{
    studio.setFileOpen(true);
    auto.current?.focus({preventScroll:true});
    return ()=>{job.current?.abort();studio.setFileOpen(false);};
  },[studio]);
  async function remove(seed) {
    if (job.current) return;
    const controller=new AbortController();
    job.current=controller;
    setBusy(true);setError('');
    try {
      await studio.removeBackground(seed,tolerance,controller.signal);
      if (!controller.signal.aborted) close();
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message || 'Background removal could not finish.');
    } finally {
      job.current=null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function cancel() {job.current?.abort();close();}
  function pointDown(e) {
    if (busy || e.button!==0 || !e.isPrimary) {down.current=null;return;}
    down.current={id:e.pointerId,x:e.clientX,y:e.clientY};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function pointUp(e) {
    const p=down.current;
    down.current=null;
    if (!p || p.id!==e.pointerId || Math.hypot(e.clientX-p.x,e.clientY-p.y)>5) return;
    const hit=studio.view.mapping().toPaper(e.clientX,e.clientY);
    remove({x:Math.floor(hit.x),y:Math.floor(hit.y)});
  }
  return [
    h('div',{key:'overlay',className:'transform-overlay background-overlay',onPointerDown:pointDown,
      onPointerUp:pointUp,onPointerCancel:()=>{down.current=null;},'aria-hidden':true}),
    h('div',{key:'bar',className:'controls transform-controls',role:'group','aria-label':'Remove background',
      onKeyDown:e=>{if(e.key==='Escape')cancel();}},
      h('strong',{title:name},name),
      h('button',{type:'button',ref:auto,disabled:busy,onClick:()=>remove(null)},'Auto remove'),
      h('label',{className:'size'},'Tolerance',h('input',{type:'range',min:0,max:100,value:tolerance,disabled:busy,
        onChange:e=>setTolerance(+e.target.value)}),h('output',null,tolerance+'%')),
      h('span',{role:'status'},busy?'Removing background…':error || 'Or tap a background color on the canvas.'),
      h('button',{type:'button',onClick:cancel},'Cancel'))
  ];
}
