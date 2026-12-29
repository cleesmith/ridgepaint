import {h, useEffect, useRef, useState} from './vendor/react-ui.js';
import {isPainting, unpackPainting, closeImages} from './painting-file.js?v=131';
import {stockWarning} from './paperback.js?v=131';
import {NewCanvas} from './new-canvas.js?v=131';
import {letter} from './sheet.js?v=18';

const formats = {ridgepaint:'Editable painting (.ridgepaint)',png:'PNG image (.png)',jpg:'JPEG image (.jpg)'};

// Keep the viewer's Save control working after the File panel closes.
function releaseExport(url, proofs) {
  for (const tab of proofs) if (tab.closed) proofs.delete(tab);
  if (proofs.size) setTimeout(releaseExport,30000,url,proofs);
  else URL.revokeObjectURL(url);
}

export function FilePanel({studio, name, setName, close, startNew, startup}) {
  const dialog = useRef(null), picker = useRef(null), projectPicker = useRef(null);
  const cover=studio.cover, epub=cover?.kind==='epub';
  const [format,setFormat] = useState(epub ? 'jpg' : 'ridgepaint'), [ready,setReady] = useState(null);
  const [busy,setBusy] = useState(false), [error,setError] = useState('');
  const [creating,setCreating] = useState(Boolean(startNew));
  const [preset,setPreset] = useState('letter');
  const [sharing,setSharing] = useState(false);
  const locked = busy || sharing;
  const paperback=!!cover && !epub;
  const choices=epub ? {jpg:formats.jpg,ridgepaint:formats.ridgepaint} :
    paperback ? {...formats,pdf:'Paperback cover PDF (.pdf)'} : formats;
  const canExport = ready?.format === format && !locked;
  const canOfferShare = typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
  const filename = (name.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-') || 'Painting') + '.' + format;
  useEffect(() => {
    studio.setFileOpen(true);
    dialog.current.showModal();
    return () => studio.setFileOpen(false);
  },[studio]);
  useEffect(() => {
    if (busy || creating) return;
    let current = true, url = '';
    const capture=new AbortController(), proofs=new Set();
    setReady(null);
    if(format==='pdf' && stockWarning(studio.cover)) {setError(stockWarning(studio.cover));return;}
    studio.exportFile(format,capture.signal).then(blob => {
      if (!current) return;
      url = URL.createObjectURL(blob);
      setReady({format,url,blob,proofs});
    }).catch(err => { if (current) setError(err.message || 'Could not prepare this export. Try again.'); });
    return () => {
      current = false;capture.abort();
      if (url) setTimeout(releaseExport,30000,url,proofs);
    };
  },[format,busy,creating,studio]);

  function openProof() {
    if (!canExport || format!=='pdf') return;
    const tab=window.open(ready.url,'_blank');
    if (!tab) {
      setError('Allow pop-ups for Painter to open the PDF proof, or use Export to save it.');
      return;
    }
    tab.opener=null;
    ready.proofs.add(tab);
    setError('');
  }

  async function shareFile() {
    if (locked || ready?.format !== format) return;
    setError('');
    try {
      // Use the prepared export so the system sheet opens directly from this tap.
      const file = new File([ready.blob],filename,{type:ready.blob.type});
      const data = {files:[file]};
      if (!navigator.canShare(data)) {
        setError('This browser cannot share .' + format + ' files. Use Export to save this file.');
        return;
      }
      setSharing(true);
      await navigator.share(data);
    } catch (err) {
      if (err?.name !== 'AbortError') setError('The share sheet could not share this file. Use Export to save it.');
    } finally {
      setSharing(false);
    }
  }

  async function createCanvas(size, file, book) {
    if (locked) return;
    if (!startup && studio.hasPainting() && !window.confirm('Start a new canvas? Export first to keep the current painting.')) return;
    setBusy(true); setError('');
    try {
      if(book) await studio.newCover(book);
      else if (file) await studio.newCanvasFromImage(file);
      else await studio.newCanvas(size);
      const epub=book?.kind==='epub';
      const fallback=epub ? 'EPUB Cover' : book ? 'Paperback cover' : 'Painting';
      setName(file ? file.name.replace(/\.(jpe?g|png)$/i,'') : (book?.title?.trim() || fallback));
      close(book && !epub ? 'cover' : null);
    } catch (err) {
      setError(err.message || 'This canvas could not be created.');
    } finally { setBusy(false); }
  }

  async function choosePainting() {
    if (!window.showOpenFilePicker) {
      projectPicker.current.click();
      return;
    }
    setError('');
    try {
      const [handle] = await window.showOpenFilePicker({
        types:[{description:'Painter painting',accept:{'application/octet-stream':['.ridgepaint']}}],
        excludeAcceptAllOption:true
      });
      await importFile(await handle.getFile(),true);
    } catch (err) {
      if (err.name === 'SecurityError') projectPicker.current.click();
      else if (err.name !== 'AbortError') setError(err.message || 'Could not open the file picker.');
    }
  }

  function fromInput(event, openProject) {
    const file = event.target.files[0];
    event.target.value = '';
    return importFile(file,openProject);
  }

  async function importFile(file, openProject) {
    if (!file || locked) return;
    setBusy(true); setError('');
    let project;
    try {
      if (openProject) {
        if (!/\.ridgepaint$/i.test(file.name) || !await isPainting(file)) throw new Error('Choose an editable .ridgepaint painting.');
        project = await unpackPainting(file,studio.maxDimension);
        if (studio.hasPainting() && !window.confirm('Replace the current painting with “' + file.name + '”?')) return;
        await studio.replacePainting(project,true);
        project = null;
        setName(file.name.replace(/\.ridgepaint$/i,''));
      } else {
        await studio.importImageLayer(file);
      }
      close();
    } catch (err) {
      setError(err instanceof SyntaxError ? 'This painting file could not be read.' :
        err.message || 'This file could not be imported.');
    } finally {
      if (project) { closeImages(project.history); closeImages(project.future);project.cover?.front?.bitmap.close();project.cover?.back?.bitmap.close(); }
      setBusy(false);
    }
  }
  const size = studio.size;
  function cancelCanvas() {
    if (locked) return;
    // At startup the renderer only has a placeholder. Later, leave the painting intact.
    if (startup) createCanvas(letter);
    else close();
  }
  return h('dialog',{ref:dialog,className:creating?'file-panel canvas-dialog':'file-panel','aria-labelledby':'file-title',
    onClick:e=>{
      if (creating || locked || e.target !== dialog.current) return;
      const r = dialog.current.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
    },
    onCancel:e=>{e.preventDefault();if (creating) cancelCanvas();else if (!locked) close();}},
    creating ? h(NewCanvas,{studio,busy:locked,startup,preset,setPreset,error,
      create:createCanvas,openPainting:choosePainting,cancel:cancelCanvas}) : h('div',null,
    h('div',{className:'file-heading'},h('strong',{id:'file-title'},'File'),
      h('button',{type:'button',disabled:locked,onClick:close},'Done')),
    h('button',{type:'button',className:'new-canvas-link',disabled:locked,onClick:()=>{setPreset('letter');setError('');setCreating(true);}},'New canvas…'),
    h('label',null,'Painting name',h('input',{type:'text',maxLength:120,value:name,disabled:locked,
      onChange:e=>setName(e.target.value)})),
    h('label',null,'Export format',h('select',{value:format,disabled:locked,onChange:e=>{
      setError('');setFormat(e.target.value);
    }},...Object.entries(choices).map(([key,label])=>h('option',{key,value:key},label)))),
    format !== 'ridgepaint' && h('p',{className:'paper-dimensions'},
      size.width+' × '+size.height+' px · '+size.dpi+' DPI'),
    h('div',{className:'file-actions'},
      canExport
        ? h('a',{className:'export-file',href:ready.url,download:filename},'Export')
        : h('button',{type:'button',disabled:true},'Export'),
      canOfferShare && h('button',{type:'button',disabled:!canExport,onClick:shareFile},'Share…')),
    paperback && format==='pdf' && h('div',{className:'file-actions'},
      h('button',{type:'button',disabled:!canExport,onClick:openProof},'Open PDF proof in a new tab')),
    h('div',{className:'file-actions'},
      h('button',{type:'button',disabled:locked,onClick:()=>picker.current.click()},'Import as Layer…'),
      h('button',{type:'button',disabled:locked,onClick:choosePainting},'Open .ridgepaint'),
      h('input',{ref:picker,hidden:true,type:'file',accept:'image/png,image/jpeg,.png,.jpg,.jpeg',onChange:e=>fromInput(e,false)}))),
    h('input',{ref:projectPicker,hidden:true,type:'file',accept:'.ridgepaint',onChange:e=>fromInput(e,true)}),
    !creating && (error ? h('p',{role:'alert'},error) : (busy || !ready) && h('p',{role:'status'},busy ? 'Importing…' : 'Preparing export…')));
}
