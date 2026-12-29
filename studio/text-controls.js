import {h,useState,useEffect,useRef} from './vendor/react-ui.js';
import {coverTextSpec,backTextWidth,panelWidth,backCoverBarcode} from './paperback.js?v=131';
import {validLettering,textFamily,shadowInk,letteringShadow} from './lettering.js?v=122';

export function TextControls({studio,initial,template,textScale=1,ink,release,size,close,finish}) {
  const [point,setPoint] = useState(null);
  const back=template==='backText', subtitle=template==='frontSubtitle';
  const [spec,setSpec] = useState(()=>initial ?? (template
    ? coverTextSpec(template,ink,subtitle ? studio.frontTitleSize() : undefined)
    : {value:'',weight:'regular',size:32,color:ink}));
  const sizeChanged=useRef(false);
  const [busy,setBusy] = useState(false), pending=useRef(false);
  const [error,setError] = useState('');
  const dialog=useRef(null), text=useRef(null);
  const editing=Boolean(initial || point || template);
  const [fieldWidth,setFieldWidth]=useState(0);
  useEffect(()=>{
    studio.setFileOpen(true);
    return ()=>studio.setFileOpen(false);
  },[studio]);
  useEffect(()=>{
    if (editing) {
      dialog.current.showModal();
      text.current.focus({preventScroll:true});
    }
  },[editing]);
  useEffect(()=>{
    if (!editing || !back) return;
    const box=dialog.current, viewport=window.visualViewport;
    const barcode=backCoverBarcode(size.height);
    function position(map) {
      const left=viewport?.offsetLeft ?? 0, top=viewport?.offsetTop ?? 0;
      const vw=viewport?.width ?? window.innerWidth, vh=viewport?.height ?? window.innerHeight;
      const fold=map.toScreen(panelWidth,0);
      const right=left+vw-8, bottom=top+vh-8;
      // Narrow the editor over the front cover first. Keep its controls reachable
      // if the user has panned the spine to the very edge of the viewport.
      const minWidth=Math.min(144,(vw-16)/2);
      const x=Math.max(left+8,Math.min(fold.x,right-minWidth));
      const width=Math.min(right-x,Math.max(320,backTextWidth*map.scale*textScale+42));
      const y=Math.max(top+8,Math.min(fold.y+8,top+vh/2));
      const barcodeTop=Math.min(
        map.toScreen(barcode.x,barcode.y).y,
        map.toScreen(barcode.x+barcode.width,barcode.y).y,
        map.toScreen(barcode.x,barcode.y+barcode.height).y,
        map.toScreen(barcode.x+barcode.width,barcode.y+barcode.height).y
      );
      // Allow room to scroll through the controls if the barcode is panned above the popup.
      const height=Math.min(bottom-y,Math.max(120,barcodeTop-y));
      Object.assign(box.style,{width:width+'px',left:x+'px',top:y+'px',height:height+'px'});
    }
    const stop=studio.view.observeMapping(position);
    const reposition=()=>position(studio.view.mapping());
    viewport?.addEventListener('resize',reposition);
    viewport?.addEventListener('scroll',reposition);
    return ()=>{
      stop();
      viewport?.removeEventListener('resize',reposition);
      viewport?.removeEventListener('scroll',reposition);
    };
  },[editing,back,studio,size.height,textScale]);
  useEffect(()=>{
    if (!back && !subtitle) return;
    const observer=new ResizeObserver(([entry])=>setFieldWidth(entry.contentRect.width));
    observer.observe(text.current);
    return ()=>observer.disconnect();
  },[back,subtitle]);
  function change(key,value) {
    if (key==='size') sizeChanged.current=true;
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
    try { await studio.writeText(spec,point,Boolean(template),subtitle && !initial && !sizeChanged.current); finish(); }
    catch (err) { setError(err.message); }
    finally { pending.current=false;setBusy(false); }
  }
  if (!editing) return [
    h('div',{key:'surface',className:'transform-overlay text-placement',onPointerUp:place}),
    h('div',{key:'bar',className:'controls transform-controls',onKeyDown:e=>{if(e.key==='Escape') close();}},
      h('strong',null,'Text'),h('span',null,'Tap the canvas to place text.'),
      h('button',{type:'button',autoFocus:true,onClick:close},'Cancel'),h('small',{className:'transform-release'},release))
  ];
  const paperEm=(spec.size || 1)*size.dpi/72;
  const previewScale=fieldWidth/backTextWidth;
  const fontSize=fieldWidth ? paperEm*previewScale : 21;
  const shadow=letteringShadow(spec);
  const pxPerPoint=fontSize/(spec.size || 1);
  function nudge(key,axis,step) {
    setSpec(previous=>({...previous,[key]:letteringShadow(previous)[axis]+step}));
    setError('');
  }
  function distance(value,positive,negative) {
    return Math.abs(value)+' pt '+(value<0 ? negative : positive);
  }
  const typeStyle={
    fontFamily:'"'+textFamily+'", serif',fontWeight:spec.weight==='bold'?700:400,
    fontSize:fontSize+'px',lineHeight:fieldWidth ? Math.ceil(paperEm*1.2)*previewScale+'px' : 1.2,
    color:spec.color,backgroundColor:shadowInk(spec.color)==='#000000' ? '#596165' : '#e9e7e1',
    textShadow:spec.shadow ? [shadow.x*pxPerPoint+'px',shadow.y*pxPerPoint+'px',shadow.color].join(' ') : 'none'
  };
  return h('dialog',{ref:dialog,className:'text-editor'+(back?' back-text-editor':subtitle?' subtitle-editor':''),'aria-label':initial?'Edit text':'Add text',
    onCancel:e=>{e.preventDefault();if(!pending.current) close();},onKeyDown:e=>e.stopPropagation()},
    h('form',{onSubmit:submit},h('strong',null,initial?'Edit text':'Add text'),
      h('label',null,subtitle ? (studio.cover?.kind==='epub'?'Subtitle':'Front subtitle')+' · EB Garamond' : 'EB Garamond',h('textarea',{ref:text,'aria-label':'Text',value:spec.value,maxLength:4096,rows:3,
        style:typeStyle,onChange:e=>change('value',e.target.value)})),
      h('div',{className:'text-options'},
        h('label',null,'Style',h('select',{value:spec.weight,onChange:e=>change('weight',e.target.value)},
          h('option',{value:'regular'},'Regular'),h('option',{value:'bold'},'Bold'))),
        h('label',null,'Size (pt)',h('input',{type:'number',min:1,max:600,step:'any',required:true,value:spec.size,
          onChange:e=>change('size',e.target.value===''?'':Number(e.target.value))})),
        h('label',null,'Color',h('input',{type:'color',value:spec.color,onChange:e=>change('color',e.target.value)})),
        h('label',{className:'text-shadow-option'},
          h('input',{type:'checkbox',checked:Boolean(spec.shadow),onChange:e=>change('shadow',e.target.checked)}),'Drop shadow')),
      spec.shadow && h('div',{className:'shadow-position',role:'group','aria-label':'Shadow position'},
        ...[['Left','←','shadowXPt','x',-.25],['Right','→','shadowXPt','x',.25],
          ['Up','↑','shadowYPt','y',-.25],['Down','↓','shadowYPt','y',.25]].map(([name,arrow,key,axis,step])=>
          h('button',{key:name,type:'button',disabled:busy,'aria-label':'Nudge shadow '+name.toLowerCase(),
            title:'Move shadow '+name.toLowerCase()+' 0.25 pt',onClick:()=>nudge(key,axis,step)},arrow)),
        h('output',null,distance(shadow.x,'right','left')+' · '+distance(shadow.y,'down','up'))),
      error && h('span',{role:'alert'},error),
      h('div',{className:'text-actions'},
        h('button',{type:'button',disabled:busy,onClick:close},'Cancel'),
        h('button',{type:'submit',disabled:busy || !validLettering(spec)},initial?'Apply':'Add text'))));
}
