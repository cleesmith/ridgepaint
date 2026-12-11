import {BookFields,bookDefaults} from './cover-panel.js?v=102';
import {h, useEffect, useRef, useState} from './vendor/react-ui.js';
import {letter, maxDpi, papers, printSize, validSize} from './sheet.js?v=18';

export function NewCanvas({studio, busy, startup, create, openPainting, cancel}) {
  const [preset,setPreset] = useState('letter');
  const [book,setBook]=useState(()=>({...bookDefaults,pages:null,surfacePaper:studio.surfacePaper}));
  const [linkedPages,setLinkedPages]=useState(null);
  useEffect(()=>{
    function readPageLink() {
      const prefix='#paperback?';
      if (!location.hash.startsWith(prefix)) return;
      const values=new URLSearchParams(location.hash.slice(prefix.length)).getAll('pages');
      const pages=Number(values[0]);
      setLinkedPages(values.length===1 && /^\d+$/.test(values[0]) && pages>=24 && pages<=830 ? pages : null);
      // Only this New Canvas dialog gets the suggestion.
      history.replaceState(history.state,'',location.pathname+location.search);
    }
    readPageLink();
    window.addEventListener('hashchange',readPageLink);
    return ()=>window.removeEventListener('hashchange',readPageLink);
  },[]);
  const coverBook={...book,pages:book.pages ?? linkedPages ?? bookDefaults.pages};
  const paperback=preset==='paperback';
  const initial = startup ? letter : studio.size;
  const [width,setWidth] = useState(String(initial.width));
  const [height,setHeight] = useState(String(initial.height));
  const [dpi,setDpi] = useState(String(initial.dpi));
  const picker = useRef(null);
  const custom = preset === 'custom';
  const size = custom ? {width:Number(width),height:Number(height),dpi:Number(dpi)} : letter;
  const max = studio.maxDimension;
  function field(label, value, setValue, min, max) {
    return h('label',null,label,h('input',{type:'number',inputMode:'numeric',step:1,min,max,
      value,required:true,disabled:busy,onChange:e=>setValue(e.target.value)}));
  }
  return h('form',{className:'new-canvas',onSubmit:e=>{
    e.preventDefault();
    if(paperback) {if(!busy) create(null,null,coverBook);return;}
    if (!busy && validSize(size) && (!max || Math.max(size.width,size.height) <= max)) create(size);
  }},
    h('label',{className:'canvas-type'},'Canvas type',
      h('select',{value:preset,disabled:busy,onChange:e=>setPreset(e.target.value)},
        h('option',{value:'letter'},'Letter'),
        h('option',{value:'custom'},'Custom Size'),
        h('option',{value:'paperback'},'Paperback Cover'))),
    preset==='letter' && linkedPages!==null && h('p',{className:'paper-dimensions'},
      'Choose Paperback Cover to use the linked count of '+linkedPages+' pages.'),
    paperback && h('fieldset',{disabled:busy,className:'book-options'},h(BookFields,{book:coverBook,change:setBook,lettering:true}),
      h('label',null,'Painting surface',h('select',{value:book.surfacePaper,
        onChange:e=>setBook({...book,surfacePaper:e.target.value})},
        ...Object.entries(papers).map(([id,paper])=>h('option',{key:id,value:id},paper.name))))),
    custom && h('div',{className:'pixel-fields'},field('Width (px)',width,setWidth,1,max),
      field('Height (px)',height,setHeight,1,max)),
    custom && field('Resolution (DPI)',dpi,setDpi,letter.dpi,maxDpi),
    !paperback && h('p',{className:'paper-dimensions'},custom
      ? (validSize(size) ? 'Print size · '+printSize(size) : 'Enter whole pixels and at least 300 DPI.')
      : letter.width+' × '+letter.height+' px · '+letter.dpi+' DPI'),
    h('div',{className:'file-actions'},
      h('button',{type:'submit',disabled:busy},paperback?'Create cover':'Create'),
      !paperback && h('button',{type:'button',disabled:busy,onClick:()=>picker.current.click()},'Import Image…')),
    h('div',{className:'file-actions'},
      h('button',{type:'button',disabled:busy,onClick:openPainting},'Open .ridgepaint'),
      cancel && h('button',{type:'button',disabled:busy,onClick:cancel},'Cancel')),
    h('p',null,'You can open Painter once while online, let it finish loading, and bookmark it. Later, open that bookmark in the same browser to paint offline.'),
    h('input',{ref:picker,hidden:true,type:'file',accept:'image/png,image/jpeg,.png,.jpg,.jpeg',onChange:e=>{
      const file=e.target.files[0];
      e.target.value='';
      if (file && !busy) create(null,file);
    }}));
}
