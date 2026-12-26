import {readWriterCover} from './writer-cover.js?v=122';
import {BookFields,bookDefaults} from './cover-panel.js?v=122';
import {h, useEffect, useRef, useState} from './vendor/react-ui.js';
import {letter, maxDpi, papers, printSize, validSize} from './sheet.js?v=18';

export function NewCanvas({studio, busy, startup, preset, setPreset, create, openPainting, cancel}) {
  const [book,setBook]=useState(()=>({...bookDefaults,pages:null,surfacePaper:studio.surfacePaper}));
  const [reading,setReading]=useState(false);
  const [warning,setWarning]=useState('');
  const [preview,setPreview]=useState('');
  const image=book.writerCover?.blob;
  useEffect(()=>{
    if (!image) {setPreview('');return;}
    const url=URL.createObjectURL(image);
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[image]);
  useEffect(()=>{
    let generation=0;
    async function readPageLink() {
      const prefix='#paperback?';
      if (!location.hash.startsWith(prefix)) return;
      const current=++generation;
      const params=new URLSearchParams(location.hash.slice(prefix.length));
      const values=params.getAll('pages');
      const pages=Number(values[0]);
      const valid=values.length===1 && /^\d+$/.test(values[0]) && pages>=24 && pages<=830;
      setReading(false);
      setWarning('');
      // Consume the Writer link once so later canvases use their usual defaults.
      history.replaceState(history.state,'',location.pathname+location.search);
      if (!valid) return;
      setPreset('paperback');
      setBook(old=>({...bookDefaults,pages,surfacePaper:old.surfacePaper}));
      if (!params.has('transfer')) return;
      setReading(true);
      try {
        const cover=await readWriterCover(params.get('transfer'),pages);
        if (current!==generation) return;
        setBook(old=>({...old,title:cover.title,author:cover.author,blurb:cover.blurb,writerCover:cover}));
      } catch {
        if (current===generation) setWarning('Only the page count came through. Try again from Writer or create a cover here.');
      } finally {
        if (current===generation) setReading(false);
      }
    }
    readPageLink();
    window.addEventListener('hashchange',readPageLink);
    return ()=>{generation++;window.removeEventListener('hashchange',readPageLink);};
  },[]);
  const coverBook={...book,pages:book.pages ?? bookDefaults.pages};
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
    if(paperback) {if(!busy && !reading) create(null,null,coverBook);return;}
    if (!busy && validSize(size) && (!max || Math.max(size.width,size.height) <= max)) create(size);
  }},
    h('label',{className:'canvas-type'},'Canvas type',
      h('select',{value:preset,disabled:busy,onChange:e=>setPreset(e.target.value)},
        h('option',{value:'letter'},'Letter'),
        h('option',{value:'custom'},'Custom Size'),
        h('option',{value:'paperback'},'Paperback Cover'))),
    paperback && reading && h('p',{role:'status'},'Reading the EPUB cover from Writer…'),
    paperback && warning && h('p',{role:'alert'},warning),
    paperback && h('fieldset',{disabled:busy||reading,className:'book-options'},
      book.writerCover && h('div',{style:{display:'flex',gap:12,alignItems:'center',marginTop:10}},
        preview && h('img',{src:preview,width:53,height:80,alt:'Front cover from Writer'}),
        h('div',null,'EPUB cover from Writer',h('label',{className:'cover-color'},'Back and spine',
          h('input',{type:'color',value:book.writerCover.color,
            onChange:e=>setBook({...book,writerCover:{...book.writerCover,color:e.target.value}})})))),
      h(BookFields,{book:coverBook,change:setBook,lettering:true}),
      book.writerCover?.blurb?.trim() && h('label',{className:'book-fields'},'Back cover blurb',
        h('textarea',{rows:4,value:book.blurb,onChange:e=>setBook({...book,blurb:e.target.value})})),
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
      h('button',{type:'submit',disabled:busy||(paperback&&reading)},paperback?'Create cover':'Create'),
      !paperback && h('button',{type:'button',disabled:busy,onClick:()=>picker.current.click()},'Import Image…')),
    h('div',{className:'file-actions'},
      h('button',{type:'button',disabled:busy,onClick:openPainting},'Open .ridgepaint'),
      cancel && h('button',{type:'button',disabled:busy,onClick:cancel},'Cancel')),
    paperback && h('details',{style:{marginTop:10}},h('summary',null,'Using a cover from Writer'),
      h('p',null,'After making a 6 × 9 PDF in Writer, choose Create a paperback cover using your EPUB cover. Check the paper stock and the sampled color. Leave On front unchecked if the artwork already includes the title and author. Spine text is available from 80 print pages.'),
      h('p',null,'If the Authors EPUB has a blurb, edit or clear the copy here. Painter fits it above the barcode in 10–18 pt EB Garamond. If it needs more room, shorten it or remove blank lines. After creating the cover, select Back text to edit it. Your changes stay in Painter.'),
      h('p',null,'The cover stays in this browser. Both apps must use the same site and be ready for offline use. If the link has been used or replaced, send the cover again from Writer.')),
    h('p',null,'You can open Painter once while online, let it finish loading, and bookmark it. Later, open that bookmark in the same browser to paint offline.'),
    h('input',{ref:picker,hidden:true,type:'file',accept:'image/png,image/jpeg,.png,.jpg,.jpeg',onChange:e=>{
      const file=e.target.files[0];
      e.target.value='';
      if (file && !busy) create(null,file);
    }}));
}
