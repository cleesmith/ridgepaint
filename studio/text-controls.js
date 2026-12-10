import {h,useState,useEffect,useRef} from './vendor/react-ui.js';
import {coverTextSpec} from './paperback.js?v=100';
import {validLettering,textFamily} from './lettering.js?v=92';

export function TextControls({studio,initial,template,ink,release,size,close,finish}) {
  const [point,setPoint] = useState(null);
  const [spec,setSpec] = useState(initial ?? (template ? coverTextSpec(template,ink) : {value:'',weight:'regular',size:32,color:ink}));
  const [busy,setBusy] = useState(false), pending=useRef(false);
  const [error,setError] = useState('');
  const dialog=useRef(null), text=useRef(null);
  const editing=Boolean(initial || point || template);
  useEffect(()=>{
    studio.setFileOpen(true);
    return ()=>studio.setFileOpen(false);
  },[studio]);
  useEffect(()=>{
    if (editing) {
      dialog.current.showModal();
      text.current.focus();
    }
  },[editing]);
  function change(key,value) {
    setSpec(old=>({...old,[key]:value}));
    setError('');
  }
  function place(e) {
    if (!e.isPrimary || e.button!==0) return;
    const p=studio.view.mapping().toPaper(e.clientX,e.clientY);
    if (p.x>=0 && p.y>=0 && p.x<size.width && p.y<size.height) setPoint(p);
  }
  async function submit(e) {
    e.preventDefault();
    if (pending.current || !validLettering(spec)) return;
    pending.current=true;
    setBusy(true);
    try { await studio.writeText(spec,point,Boolean(template)); finish(); }
    catch (err) { setError(err.message); }
    finally { pending.current=false;setBusy(false); }
  }
  if (!editing) return [
    h('div',{key:'surface',className:'transform-overlay text-placement',onPointerUp:place}),
    h('div',{key:'bar',className:'controls transform-controls',onKeyDown:e=>{if(e.key==='Escape') close();}},
      h('strong',null,'Text'),h('span',null,'Tap the canvas to place text.'),
      h('button',{type:'button',autoFocus:true,onClick:close},'Cancel'),h('small',{className:'transform-release'},release))
  ];
  return h('dialog',{ref:dialog,className:'text-editor','aria-label':initial?'Edit text':'Add text',
    onCancel:e=>{e.preventDefault();if(!pending.current) close();},onKeyDown:e=>e.stopPropagation()},
    h('form',{onSubmit:submit},h('strong',null,initial?'Edit text':'Add text'),
      h('label',null,'EB Garamond',h('textarea',{ref:text,'aria-label':'Text',value:spec.value,maxLength:4096,rows:3,
        style:{fontFamily:'"'+textFamily+'", serif',fontWeight:spec.weight==='bold'?700:400},onChange:e=>change('value',e.target.value)})),
      h('div',{className:'text-options'},
        h('label',null,'Style',h('select',{value:spec.weight,onChange:e=>change('weight',e.target.value)},
          h('option',{value:'regular'},'Regular'),h('option',{value:'bold'},'Bold'))),
        h('label',null,'Size (pt)',h('input',{type:'number',min:1,max:600,step:'any',required:true,value:spec.size,
          onChange:e=>change('size',e.target.value===''?'':Number(e.target.value))})),
        h('label',null,'Color',h('input',{type:'color',value:spec.color,onChange:e=>change('color',e.target.value)}))),
      error && h('span',{role:'alert'},error),
      h('div',{className:'text-actions'},
        h('button',{type:'button',disabled:busy,onClick:close},'Cancel'),
        h('button',{type:'submit',disabled:busy || !validLettering(spec)},initial?'Apply':'Add text'))));
}
