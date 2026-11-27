import {h, createRoot, useEffect, useRef, useState} from './vendor/react-ui.js';
import {startStudio} from './brush.js';

const paths = {
  logo: 'm3 17 7-11m-1 13L18 5m-1 13 4-6',
  brush: 'm9 14 9-10c1-1 3 0 2 2l-8 11m-3-3c-5 0-2 5-6 6 4 1 9 0 9-3z',
  undo: 'M8 5 3 10l5 5M4 10h10a6 6 0 0 1 6 6v2',
  redo: 'm16 5 5 5-5 5m4-5H10a6 6 0 0 0-6 6v2'
};
function icon(name) {
  return h('svg', {viewBox: '0 0 24 24', 'aria-hidden': true, fill: 'none',
    stroke: 'currentColor', strokeWidth: name === 'logo' ? 2.8 : 1.7, strokeLinecap: 'round',
    strokeLinejoin: 'round'}, h('path', {d: paths[name]}));
}
const portrait = window.innerHeight > window.innerWidth;
const width = portrait ? 960 : 1440;
const height = portrait ? 1200 : 960;
function App() {
  const canvas = useRef(null), engine = useRef(null), input = useRef(null);
  const [status, setStatus] = useState({kind: 'starting', text: 'Starting WebGPU…'});
  const [buttons, setButtons] = useState([false, false]);
  const [size, setSize] = useState(18);
  useEffect(() => {
    engine.current = startStudio(canvas.current, {
      status: (kind, text) => setStatus({kind, text}),
      history: (undo, redo) => setButtons([undo, redo]),
      input: text => { if (input.current) input.current.textContent = text; }
    });
    return () => engine.current.dispose();
  }, []);
  const historyButton = (action, label, enabled) => h('button', {type:'button', disabled: !enabled,
    title: label, 'aria-label': label, onClick: () => engine.current?.[action]()}, icon(action), h('span', null, label));
  return h('main', {className:'app'},
    h('header', null,
      h('div', {className:'brand'}, h('span', {className:'logo'}, icon('logo')), h('strong',null,'RidgePaint'),
        h('span',{className:'study'},'Brush study')),
      h('div',{className:'history'},historyButton('undo','Undo',buttons[0]),historyButton('redo','Redo',buttons[1]))),
    h('section',{className:'desk','aria-label':'Painting workspace'},
      h('div',{className:'board'},h('div',{className:'frame'},
        h('canvas',{ref:canvas,width,height,style:{'--ratio':width/height},'aria-label':'Painting canvas'})),
        status.kind === 'error' && h('div',{className:'notice',role:'alert'},h('span',null,status.text))),
      h('div',{className:'dock'},
        h('div',{className:'tool'},h('span',{className:'tool-icon'},icon('brush')),'Round brush'),
        h('label',{className:'adjust'},'Size',h('input',{type:'range',min:3,max:56,value:size,
          'aria-label':'Brush size',onChange:event => { const value=Number(event.target.value); setSize(value); engine.current?.setSize(value); }}),
          h('output',null,size+' px')))),
    h('footer',null,h('span',{className:'status',role:'status'},h('i',{className:'dot '+status.kind}),
      status.kind==='error'?'WebGPU unavailable':status.text),h('span',{ref:input},'Tilt a pen to widen the stroke.')));
}
createRoot(document.getElementById('studio')).render(h(App));
