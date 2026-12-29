import {h,useRef,useState,useEffect} from './vendor/react-ui.js';
import {defaultCoverSurface,stocks,dimensions,spineImageSizes,backCoverGuide,backCoverBarcode,stockWarning,panelWidth,panelHeight,checkPhoto,cropRect} from './paperback.js?v=131';
import {openImage} from './image-files.js?v=50';

export const bookDefaults={pages:200,paper:'bw-white',surfacePaper:defaultCoverSurface,title:'',subtitle:'',author:'',front:false,spine:true};
export function BookFields({book,change,lettering=false}) {
  let size;
  try {size=dimensions(book);} catch {}
  function set(key,value) {change({...book,[key]:value});}
  const spineAllowed=size?.printPages>=80;
  const warning=size && stockWarning(book);
  const spine=size && Number(size.spine.toFixed(5))+' in';
  const full=size && Number(size.inches.toFixed(5))+' × 9.25 in';
  const print=h('div',{className:'book-fields'},
    lettering && h('h3',null,'Print size'),
    h('label',null,lettering?'PDF page count':'Final interior page count of PDF',
      h('input',{type:'number',inputMode:'numeric',step:1,min:24,max:830,required:true,
        value:book.pages||'',onChange:e=>set('pages',Number(e.target.value))})),
    h('label',null,lettering?'KDP ink and paper':'KDP: Interior ink and paper',
      h('select',{value:book.paper,onChange:e=>set('paper',e.target.value)},
        ...Object.entries(stocks).map(([id,[label]])=>h('option',{key:id,value:id},label)))),
    size && (lettering ? h('dl',{className:'print-summary','aria-live':'polite','aria-atomic':true},
      h('dt',null,'Print pages'),h('dd',null,size.printPages),
      h('dt',null,'Spine width'),h('dd',null,spine),
      h('dt',null,'Full cover'),h('dd',null,full)) :
      h('p',{className:'paper-dimensions'},size.printPages+' print pages · '+spine+' spine · '+full)),
    warning && h('p',{className:'cover-warning'},warning));
  if (!lettering) return print;
  return h('div',{className:'book-columns'},print,
    h('div',{className:'book-fields'},
      h('h3',null,'Lettering'),
      h('label',null,'Book title',h('input',{type:'text',placeholder:'Optional',maxLength:220,value:book.title,onChange:e=>set('title',e.target.value)})),
      h('label',null,'Author',h('input',{type:'text',placeholder:'Optional',maxLength:160,value:book.author,onChange:e=>set('author',e.target.value)})),
      h('div',{className:'cover-checks'},...['front','spine'].map(key=>h('label',{key},
        h('input',{type:'checkbox',checked:book[key]&&(key==='front'||spineAllowed),disabled:key==='spine'&&!spineAllowed,
          onChange:e=>set(key,e.target.checked)}),key==='front'?'On front':'On spine'))),
      !spineAllowed && h('p',{className:'paper-dimensions'},'Spine lettering needs 80 print pages.'),
      h('label',null,'Front subtitle (optional)',h('textarea',{rows:3,maxLength:4096,value:book.subtitle??'',
        placeholder:'Press Return to start a new line.',onChange:e=>set('subtitle',e.target.value)}))));
}

function Crop({photo,change}) {
  const display=useRef(null),drag=useRef(null);
  const bounds=cropRect(photo), extraX=photo.bitmap.width-bounds[2], extraY=photo.bitmap.height-bounds[3];
  useEffect(()=>{
    const canvas=display.current,ctx=canvas.getContext('2d');
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(photo.bitmap,...cropRect(photo),0,0,canvas.width,canvas.height);
  },[photo]);
  function shift(e) {
    if(!drag.current || drag.current.id!==e.pointerId) return;
    const from=drag.current, r=display.current.getBoundingClientRect();
    const unit=v=>Math.max(0,Math.min(1,v));
    change({...photo,x:extraX>0?unit(from.x-(e.clientX-from.px)*bounds[2]/r.width/extraX):photo.x,
      y:extraY>0?unit(from.y-(e.clientY-from.py)*bounds[3]/r.height/extraY):photo.y});
  }
  return h('div',{className:'cover-crop'},h('canvas',{ref:display,width:368,height:555,'aria-label':'Full-bleed crop preview',
    onPointerDown:e=>{e.currentTarget.setPointerCapture(e.pointerId);drag.current={id:e.pointerId,x:photo.x,y:photo.y,px:e.clientX,py:e.clientY};},
    onPointerMove:shift,onLostPointerCapture:()=>{drag.current=null;}}),
    ...[['x','Horizontal crop',extraX],['y','Vertical crop',extraY]].filter(entry=>entry[2]>1).map(([key,label])=>
      h('label',{key},label,h('input',{type:'range',min:0,max:100,step:.1,value:photo[key]*100,onChange:e=>change({...photo,[key]:+e.target.value/100})}))));
}
function imageMinimum({width,height}) {
  return h('strong',{className:'cover-minimum'},width+' × '+height+' px');
}
function spineSizes(book) {
  let sizes;
  try { sizes=spineImageSizes(book); }
  catch (error) {return h('p',{className:'cover-warning',role:'status'},error.message);}
  return h('div',{'aria-live':'polite','aria-atomic':true},
    h('p',null,'Full spine with top and bottom bleed at 300 DPI',imageMinimum(sizes.full)),
    h('p',null,'Small image at the foot of the spine',imageMinimum(sizes.foot)),
    !sizes.fitted ? h('p',{className:'cover-warning'},'No room for the publisher logo between guides.') :
      sizes.fitted.width<sizes.foot.width && h('p',null,'Publisher logo on this spine (approx.)',imageMinimum(sizes.fitted)),
    h('p',{className:'paper-dimensions'},'Images start at the foot of the spine. Use Transform to move or resize them.'));
}
function LogoPreview({photo}) {
  const ref=useRef(null);
  useEffect(()=>{
    const canvas=ref.current, ctx=canvas.getContext('2d');
    const {width,height}=photo.bitmap, scale=Math.min(canvas.width/width,canvas.height/height);
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(photo.bitmap,(canvas.width-width*scale)/2,0,width*scale,height*scale);
  },[photo]);
  return h('canvas',{ref,width:240,height:100,'aria-label':'Spine image preview'});
}
export function CoverPanel({studio,initialSide='front',close}) {
  const dialog=useRef(null), picker=useRef(null), created=useRef(new Set());
  const outsideStart=useRef(false);
  const [original]=useState(()=>studio.cover);
  const epub=original.kind==='epub';
  const tabs=epub ? [['front','Image'],['background','Background']] :
    [['front','Front'],['back','Back'],['logo','Spine image'],['background','Background']];
  const [book,setBook]=useState(original);
  const [side,setSide]=useState(tabs.some(([key])=>key===initialSide) ? initialSide : 'front');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    dialog.current.showModal();studio.setFileOpen(true);
    return ()=>{studio.setFileOpen(false);for(const image of created.current) image.close();};
  },[studio]);
  function setPhoto(photo) {setBook({...book,[side]:photo});}
  async function read(file) {
    if(!file) return;
    setBusy(true);setError('');
    try {
      const image=await openImage(file,null);
      try {if(side!=='logo') checkPhoto(image.bitmap);} catch(error) {image.bitmap.close();throw error;}
      created.current.add(image.bitmap);
      setPhoto({...image,x:.5,y:.5});
    } catch(e) {setError(e.message);} finally {setBusy(false);}
  }
  async function apply(e) {
    e.preventDefault();if(busy) return;
    setBusy(true);setError('');
    try {
      if(book!==original) await studio.updateCover(book);
      for(const key of ['back','front','logo']) created.current.delete(book[key]?.bitmap);
      close();
    } catch(err) {setError(err.message);setBusy(false);}
  }
  const photo=side==='background'?null:book[side];
  function outside(e) {
    if (e.target!==e.currentTarget) return false;
    const r=e.currentTarget.getBoundingClientRect();
    return e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom;
  }
  return h('dialog',{ref:dialog,className:'file-panel cover-panel','aria-labelledby':'cover-title',
    // Wait for the complete click so it stays on the dialog. A crop drag can end outside.
    onPointerDown:e=>{outsideStart.current=!busy && e.button===0 && outside(e);},
    onPointerCancel:()=>{outsideStart.current=false;},
    onClick:e=>{
      const dismiss=outsideStart.current && !busy && outside(e);
      outsideStart.current=false;
      if (dismiss) {e.preventDefault();e.stopPropagation();close();}
    },
    onCancel:e=>{e.preventDefault();if(!busy)close();}},
    h('form',{onSubmit:apply},h('fieldset',{disabled:busy},
      h('strong',{id:'cover-title'},epub ? 'EPUB Cover · 1838 × 2775 px' : 'Paperback cover · 6 × 9 in'),
      h('div',{className:'cover-tabs'},...tabs.map(([key,label])=>h('button',{type:'button',key,'aria-pressed':side===key,
        onClick:()=>{setSide(key);setError('');}},label))),
      side==='background' ? h('label',{className:'cover-color'},'Full cover color',h('input',{type:'color',value:book.background?.color??'#ffffff',
        onChange:e=>setBook({...book,background:{color:e.target.value}})})) : h('div',null,
        photo && side!=='logo' && h(Crop,{photo,change:setPhoto}),
        photo && side==='logo' && h(LogoPreview,{photo}),
        h('div',{className:'file-actions'},h('button',{type:'button',onClick:()=>picker.current.click()},
          photo?'Replace image…':epub?'Place image…':side==='logo'?'Place spine image…':'Place '+side+' image…'),photo && h('button',{type:'button',onClick:()=>setPhoto(null)},'Remove image')),
        h('input',{ref:picker,hidden:true,type:'file',accept:'image/png,image/jpeg,.jpg,.jpeg,.png',onChange:e=>{const f=e.target.files[0];e.target.value='';read(f);}}),
        side==='logo' ? spineSizes(book) :
          photo ? h('p',null,epub ? 'Image fills the cover. Drag the preview to adjust any cropped edge.' : 'Image fills the bleed. Drag the preview to adjust any cropped edge.') :
          h('p',null,'Paint on the image layer or place an image of at least ',
            imageMinimum({width:panelWidth,height:panelHeight}))),
      !epub && h('details',null,h('summary',null,'Page count and paper'),h(BookFields,{book,change:setBook})),
      h('label',{className:'cover-check'},h('input',{type:'checkbox',checked:book.guides,onChange:e=>setBook({...book,guides:e.target.checked})}),epub ? 'Show cover guides' : 'Show print guides'),
      h('p',{className:'paper-dimensions'},epub ? 'Keep lettering inside the dashed guide. The guide stays out of the exported JPEG.' : 'Solid lines mark trim and folds. Keep lettering inside the dashed guides. The PDF reserves the barcode area for KDP.'),
      h('div',{className:'file-actions'},h('button',{type:'button',onClick:close},'Cancel'),h('button',{type:'submit'},'Done')))),
    error && h('p',{role:'alert'},error),busy && h('p',{role:'status'},'Preparing cover…'));
}

export function CoverGuides({book,view}) {
  const svg=useRef(null), {width:w,height:hgt}=dimensions(book);
  useEffect(()=>view.observeMapping(map=>{
    const start=map.toScreen(0,0),el=svg.current;
    Object.assign(el.style,{left:(start.x-map.left)+'px',top:(start.y-map.top)+'px',width:w*map.scale+'px',
      height:hgt*map.scale+'px', transform:'rotate('+map.angle+'rad)'});
  }),[view,w,hgt]);
  const b=37.5, l=6.125*300, r=w-l, margin=18.75;

  function rect(x,y,width,height,dashed=false) {return h('rect',{x,y,width,height,vectorEffect:'non-scaling-stroke',strokeDasharray:dashed?'5 4':undefined});}
  function line(x) {return h('line',{x1:x,y1:0,x2:x,y2:hgt,vectorEffect:'non-scaling-stroke'});}
  function label(x,y,t) {return h('text',{x,y,textAnchor:'middle'},t);}
  const frame={ref:svg,viewBox:'0 0 '+w+' '+hgt,className:'cover-guides','aria-hidden':true};
  // The lettering area matches the front panel, without a spine or barcode.
  if (book.kind==='epub') return h('svg',frame,
    h('g',{fill:'none',stroke:'currentColor'},rect(r+b,2*b,l-3*b,hgt-4*b,true)));
  const back=backCoverGuide(hgt), barcode=backCoverBarcode(hgt);
  return h('svg',frame,
    h('g',{fill:'none',stroke:'currentColor'},rect(b,b,w-2*b,hgt-2*b),line(l),line(r),
      rect(back.left,back.top,back.right-back.left,back.bottom-back.top,true),rect(r+b,2*b,l-3*b,hgt-4*b,true),
      r-l>2*margin&&rect(l+margin,2*b,r-l-2*margin,hgt-4*b,true),rect(barcode.x,barcode.y,barcode.width,barcode.height,true)),
    label(l/2,140,'Back cover'),label(r+l/2,140,'Front cover'),label(l-375,hgt-b-235,'KDP barcode'));
}
