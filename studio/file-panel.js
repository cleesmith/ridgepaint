import {h, useEffect, useRef, useState} from './vendor/react-ui.js';
import {isPainting, unpackPainting, closeImages} from './painting-file.js?v=11';
import {letter} from './sheet.js?v=9';
import {openImage} from './image-files.js?v=11';

const formats = {ridgepaint:'Editable painting (.ridgepaint)',png:'PNG image (.png)',jpg:'JPEG image (.jpg)'};

export function FilePanel({studio, name, setName, close}) {
  const dialog = useRef(null), picker = useRef(null);
  const [format,setFormat] = useState('ridgepaint'), [ready,setReady] = useState(null);
  const [busy,setBusy] = useState(false), [error,setError] = useState('');
  const filename = (name.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-') || 'Painting') + '.' + format;
  useEffect(() => {
    studio.setFileOpen(true);
    dialog.current.showModal();
    return () => studio.setFileOpen(false);
  },[studio]);
  useEffect(() => {
    if (busy) return;
    let current = true, url = '';
    setReady(null);
    studio.exportFile(format).then(blob => {
      if (!current) return;
      url = URL.createObjectURL(blob);
      setReady({format,url});
    }).catch(() => { if (current) setError('Could not prepare this export. Try again.'); });
    return () => {
      current = false;
      if (url) setTimeout(() => URL.revokeObjectURL(url),30000);
    };
  },[format,busy,studio]);

  async function importFile(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file || busy) return;
    setBusy(true); setError('');
    let project, image;
    try {
      if (await isPainting(file)) {
        project = await unpackPainting(file);
        if (studio.hasPainting() && !window.confirm('Replace the current painting with “' + file.name + '”?')) return;
        await studio.replacePainting(project);
        project = null;
        setName(file.name.replace(/\.ridgepaint$/i,''));
      } else {
        image = await openImage(file);
        await studio.addImage(image);
        image = null;
      }
      close();
    } catch (err) {
      setError(err instanceof SyntaxError ? 'This painting file could not be read.' :
        err.message || 'This file could not be imported.');
    } finally {
      if (project) { closeImages(project.history); closeImages(project.future); }
      image?.bitmap.close();
      setBusy(false);
    }
  }
  return h('dialog',{ref:dialog,className:'file-panel','aria-labelledby':'file-title',
    onCancel:e=>{e.preventDefault();if (!busy) close();}},
    h('div',{className:'file-heading'},h('strong',{id:'file-title'},'File'),
      h('button',{type:'button',disabled:busy,onClick:close},'Done')),
    h('label',null,'Painting name',h('input',{type:'text',maxLength:120,value:name,disabled:busy,
      onChange:e=>setName(e.target.value)})),
    h('label',null,'Export format',h('select',{value:format,disabled:busy,onChange:e=>{
      setError('');setFormat(e.target.value);
    }},...Object.entries(formats).map(([key,label])=>h('option',{key,value:key},label)))),
    format !== 'ridgepaint' && h('p',{className:'paper-dimensions'},
      letter.width+' × '+letter.height+' px · '+letter.dpi+' DPI'),
    h('div',{className:'file-actions'},
      ready?.format === format && !busy
        ? h('a',{className:'export-file',href:ready.url,download:filename},'Export')
        : h('button',{type:'button',disabled:true},'Export'),
      h('button',{type:'button',disabled:busy,onClick:()=>picker.current.click()},'Import…'),
      // Let Files offer custom extensions on iPad. Import identifies the format from its bytes.
      h('input',{ref:picker,hidden:true,type:'file',onChange:importFile})),
    error ? h('p',{role:'alert'},error) : (busy || !ready) && h('p',{role:'status'},busy ? 'Importing…' : 'Preparing export…'));
}
