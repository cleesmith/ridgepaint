import {readWriterCover} from './writer-cover.js?v=131';
import {canFitSpineLogo,epubSize,defaultCoverSurface} from './paperback.js?v=131';
import {BookFields,bookDefaults} from './cover-panel.js?v=131';
import {h, useEffect, useRef, useState} from './vendor/react-ui.js';
import {letter, maxDpi, papers, printSize, validSize} from './sheet.js?v=18';

const surfaceHelp = 'Painting surface defaults to Plain under Cover artwork, below Back and spine when using Writer. It changes texture only.';
const subtitleHelp = 'Front subtitle keeps the line breaks from Writer’s Title Page. Edit it or clear it if the cover already shows it. It has its own layer, even with On front off.';
const logoHelp = 'Painter fits the Title Page publisher logo into a 192 × 160 px image at the foot of the spine. It scales the image down on narrow spines. Uncheck Spine image to omit it or use Cover → Spine image to replace it later.';

function usePreview(image) {
  const [preview,setPreview]=useState('');
  useEffect(()=>{
    if (!image) {setPreview('');return;}
    const url=URL.createObjectURL(image);
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[image]);
  return preview;
}

export function NewCanvas({studio, busy, startup, preset, setPreset, create, openPainting, cancel, error}) {
  const [book,setBook]=useState(()=>({...bookDefaults,pages:null}));
  const [epubBook,setEpubBook]=useState({kind:'epub',surfacePaper:defaultCoverSurface,title:'',subtitle:'',author:''});
  const [reading,setReading]=useState(false);
  const [warning,setWarning]=useState('');
  const preview=usePreview(book.writerCover?.blob);
  const logoPreview=usePreview(book.writerCover?.publisherLogo);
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
      setBook({...bookDefaults,pages});
      if (!params.has('transfer')) return;
      setReading(true);
      try {
        const cover=await readWriterCover(params.get('transfer'),pages);
        if (current!==generation) return;
        if (cover.logoError) setWarning('The publisher logo could not be read. You can add a spine image in Cover after creating the paperback.');
        setBook(old=>({...old,title:cover.title,subtitle:cover.subtitle,author:cover.author,
          blurb:cover.blurb,writerCover:cover}));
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
  const logoFits=canFitSpineLogo(coverBook);
  const paperback=preset==='paperback', epub=preset==='epub';
  const initial = startup ? letter : studio.size;
  const [width,setWidth] = useState(String(initial.width));
  const [height,setHeight] = useState(String(initial.height));
  const [dpi,setDpi] = useState(String(initial.dpi));
  const picker = useRef(null);
  const custom = preset === 'custom';
  const size = custom ? {width:Number(width),height:Number(height),dpi:Number(dpi)} : letter;
  const max = studio.maxDimension;
  const title = epub ? 'EPUB Cover' : paperback ? '6″ × 9″ Paperback Book Cover' : custom ? 'New Canvas' : '11″ × 8.5″ Letter Canvas';
  function field(label, value, setValue, min, max) {
    return h('label',null,label,h('input',{type:'number',inputMode:'numeric',step:1,min,max,
      value,required:true,disabled:busy,onChange:e=>setValue(e.target.value)}));
  }
  function submit(e) {
    e.preventDefault();
    if (busy || reading) return;
    if (epub) create(null,null,epubBook);
    else if (paperback) create(null,null,coverBook);
    else if (validSize(size) && (!max || Math.max(size.width,size.height) <= max)) create(size);
  }

  const canvasType=h('label',null,'Canvas type',
    h('select',{value:preset,disabled:busy,onChange:e=>setPreset(e.target.value)},
      h('option',{value:'letter'},'Letter'),
      h('option',{value:'custom'},'Custom Size'),
      h('option',{value:'paperback'},'Paperback Cover'),
      h('option',{value:'epub'},'EPUB Cover')));
  function epubField(key) {
    return {value:epubBook[key],disabled:busy,onChange:e=>setEpubBook({...epubBook,[key]:e.target.value})};
  }
  const epubOptions=epub && h('div',null,
    h('div',{className:'canvas-grid epub-options'},
      h('div',null,canvasType,
        h('p',{className:'paper-dimensions'},'After you create the canvas, paint your cover or choose Cover → Image to add artwork.')),
      h('div',null,h('h3',null,'Canvas size'),
        h('strong',null,epubSize.width+' × '+epubSize.height+' px'),' · '+epubSize.dpi+' DPI',
        h('label',{className:'epub-surface'},'Painting surface',h('select',epubField('surfacePaper'),
          ...Object.entries(papers).map(([id,paper])=>h('option',{key:id,value:id},paper.name))))),
      h('div',null,
        h('label',null,'Book title',h('input',{type:'text',maxLength:220,placeholder:'Optional',...epubField('title')})),
        h('label',null,'Author',h('input',{type:'text',maxLength:160,placeholder:'Optional',...epubField('author')}))),
      h('div',{className:'book-fields blurb-field'},
        h('label',null,'Subtitle',h('textarea',{rows:4,maxLength:4096,placeholder:'Optional',...epubField('subtitle')})))),
    h('p',{className:'canvas-help'},'Each text field has its own layer. Leave it blank to keep the layer hidden. Export your cover as a JPEG (.jpg). Save a .ridgepaint copy to edit later.'));
  const canvasOptions = !paperback && !epub && h('div',null,
    h('div',{className:'canvas-grid'},
      canvasType,
      custom ? h('div',null,field('Width (px)',width,setWidth,1,max),
        h('p',{className:'paper-dimensions'},validSize(size) ? 'Print size · '+printSize(size) : 'Enter whole pixels and at least 300 DPI.'))
        : h('div',null,h('h3',null,'Canvas size'),letter.width+' × '+letter.height+' px'),
      custom ? field('Height (px)',height,setHeight,1,max)
        : h('div',null,h('h3',null,'Resolution'),letter.dpi+' DPI'),
      custom ? field('Resolution (DPI)',dpi,setDpi,letter.dpi,maxDpi)
        : h('div',null,h('h3',null,'Print size'),printSize(letter))),
    h('div',{className:'canvas-files'},
      h('button',{type:'button',disabled:busy,onClick:()=>picker.current.click()},'Import Image…'),
      h('button',{type:'button',disabled:busy,onClick:openPainting},'Open .ridgepaint'),
      h('input',{ref:picker,hidden:true,type:'file',accept:'image/png,image/jpeg,.png,.jpg,.jpeg',onChange:e=>{
        const file=e.target.files[0];
        e.target.value='';
        if (file && !busy) create(null,file);
      }})),
    h('details',{className:'canvas-help'},h('summary',null,'About Painter & Help'),
      h('p',null,'Painter is a browser painting studio. Open it online once, let it finish loading and bookmark it to paint offline in the same browser. Export a .ridgepaint file to keep your layers editable.'),
      h('p',null,'Choose Letter for a landscape sheet, Custom Size for your own dimensions, Paperback Cover for a 6 × 9 book or EPUB Cover for an ebook cover. Choose Create to begin. At startup, × or Cancel opens a blank Letter canvas. Later, either returns to your painting.'),
      h('p',null,'EPUB Cover creates a portrait image at 1838 × 2775 px and 300 DPI. Use Cover to place an image or choose a background. Hide the dashed guide with the Cover template eye in Layers.'),
      h('p',null,surfaceHelp),
      h('p',null,subtitleHelp),
      h('p',null,logoHelp),
      h('p',null,'Import Image starts a canvas from a PNG or JPEG. To add an image to a painting, choose File → Import as Layer. File also offers Export and, on supported devices, Share.')));

  const coverOptions = paperback && h('fieldset',{disabled:busy||reading,className:'book-options'},
    h('div',{className:'cover-artwork'},
      h('h3',null,'Cover artwork'),
      book.writerCover ? h('div',null,
        preview && h('img',{src:preview,alt:'Front cover from Writer',className:logoPreview?'front-with-logo':''}),
        h('p',{className:'art-caption'},'EPUB cover from Writer'),
        h('label',{className:'cover-color'},'Back and spine',
          h('input',{type:'color',value:book.writerCover.color,
            onChange:e=>setBook({...book,writerCover:{...book.writerCover,color:e.target.value}})})))
        : !reading && h('p',null,'Choose Create, then paint your cover or add an image in Cover → Front.'),
      h('label',null,'Painting surface',h('select',{value:book.surfacePaper,
        onChange:e=>setBook({...book,surfacePaper:e.target.value})},
        ...Object.entries(papers).map(([id,paper])=>h('option',{key:id,value:id},paper.name)))),
      logoPreview && h('label',{className:'cover-check spine-logo'},
        h('input',{type:'checkbox',checked:logoFits && book.includeLogo!==false,disabled:!logoFits,
          onChange:e=>setBook({...book,includeLogo:e.target.checked})}),
        'Spine image',h('img',{src:logoPreview,alt:'',title:'Publisher logo from Writer'})),
      logoPreview && !logoFits && h('p',{className:'paper-dimensions',role:'status'},'The spine is too narrow for this logo.')),
    h(BookFields,{book:coverBook,change:setBook,lettering:true}),
    h('div',{className:'book-fields blurb-field'},
      h('label',null,'Back cover blurb',
        h('textarea',{rows:7,placeholder:'Optional',value:book.blurb??'',onChange:e=>setBook({...book,blurb:e.target.value})})),
      h('p',{className:'paper-dimensions'},'Fits above the barcode.')));

  const writerHelp = paperback && h('section',{className:'canvas-help writer-help','aria-labelledby':'writer-help-title'},
    h('h3',{id:'writer-help-title'},'Using a cover from Writer'),
    h('p',null,'In Writer’s 6 × 9 PDF proof, choose Create a paperback cover using your EPUB cover. Check the page count, ink, paper and sampled color. '+surfaceHelp),
    h('p',null,'On front adds the title and author. On spine needs 80 print pages for lettering. '+subtitleHelp),
    h('p',null,logoHelp),
    h('p',null,'Edit or clear the blurb here. Painter fits it above the barcode in 10–18 pt EB Garamond. Select Back text to edit it later. Your original stays in Writer.'),
    h('p',null,'The cover stays in this browser. Both apps must use the same site and be ready for offline use. If the link has been used or replaced, send the cover again from Writer.'));

  return h('form',{className:'new-canvas',onSubmit:submit},
    h('header',null,h('strong',{id:'file-title'},title),
      h('button',{type:'button',className:'canvas-close','aria-label':'Close',disabled:busy,onClick:cancel},'×')),
    h('div',{className:'canvas-body'},canvasOptions,epubOptions,coverOptions,writerHelp),
    h('div',{className:'canvas-message','aria-live':'polite'},
      (error || (paperback && warning)) && h('p',{role:'alert'},error || warning),
      (busy || reading) && h('p',{role:'status'},reading?'Reading the EPUB cover from Writer…':'Creating canvas…')),
    h('footer',null,
      h('button',{type:'button',disabled:busy,onClick:cancel},'Cancel'),
      h('button',{type:'submit',disabled:busy||reading},'Create')));
}
