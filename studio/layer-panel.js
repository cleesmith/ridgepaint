import {FillControls} from './paint-controls.js?v=94';
import {blendModes} from './blend-modes.js?v=56';
import {h, useEffect, useRef, useState} from './vendor/react-ui.js';

import {layerName} from './layer-stack.js?v=97';
import {showLayerThumbnails} from './layer-thumbnails.js?v=28';

const paths = {
  add: 'M12 5v14M5 12h14',
  editText: 'M3 5h18m-9 0v15m-4 0h8',
  rasterize: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  rename: 'm4 16-1 5 5-1L20 8l-4-4L4 16zm10-10 4 4',
  up: 'M12 20V4m-7 7 7-7 7 7',
  down: 'M12 4v16m-7-7 7 7 7-7',
  duplicate: 'M8 8h12v12H8zM16 5V3H3v13h2',
  delete: 'M4 6h16m-12 0V3h8v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  clear: 'm4 13 10-10 7 7-10 10H8l-4-4a2 2 0 0 1 0-3Zm4-4 7 7m-5 4h11',
  paste:'M8 5H4v16h16V5h-4 M8 3h8v4H8z',
  freehand:'M6 16c-4-3-3-8 2-10 4-3 11-2 12 2 2 5-3 10-9 10-4 0-6-2-5-4 1-2 5-2 5 1 0 3-2 5-5 6',
  rectangle:'M3 5h18v14H3z',
  contents:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  transform: 'M4 4h4v4H4zM16 4h4v4h-4zM4 16h4v4H4zM16 16h4v4h-4zM8 6h8M6 8v8m12-8v8M8 18h8',
  visible: 'M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  hidden: 'm3 3 18 18M4 8a18 18 0 0 0-2 4s4 7 10 7c2 0 3.5-.6 5-1.4M9 5.4c1-.3 2-.4 3-.4 6 0 10 7 10 7s-.9 1.5-2.5 3.1',
  more: 'M5 12h.1m6.9 0h.1m6.9 0h.1',
  background: 'M3 4h18v16H3zM3 16l5-5 4 3 4-6 5 7'
};
function icon(name) {
  return h('svg', {viewBox:'0 0 24 24', width:18, height:18, fill:'none', stroke:'currentColor',
    strokeWidth:name === 'more' ? 3.5 : 1.7, strokeLinecap:'round', strokeLinejoin:'round',
    'aria-hidden':true, focusable:'false'}, h('path',{d:paths[name],fillRule:'evenodd'}));
}

function selectName(input) {
  if (input) {
    input.focus({preventScroll:true});
    input.select();
  }
}

export function LayerPanel({layers, order, selected, studio, ready, pigment, updateLayers, onTransform, onEditText, onCoverPart, onSelectContents, onRegion, onPaste, onBackground, onClose}) {
  const panel = useRef(null), list = useRef(null), selectedRow = useRef(null), tray = useRef(null);
  const [actionsFor, setActionsFor] = useState(null);
  const [editing, setEditing] = useState(null);
  const [fillColor,setFillColor] = useState(pigment);
  const [fillError,setFillError] = useState('');
  const expanded = actionsFor === selected;
  const active = layers[selected];
  const textLayer=Boolean(studio?.textOnLayer(selected));
  const role=active.coverRole;
  const emptyText=studio?.emptyCoverText(selected);
  const cover=studio?.cover;
  const setupPart=['front','back','logo','background'].includes(role) && !!cover;
  const canDry=ready && active.visible && studio?.hasWetWatercolor(selected);
  useEffect(() => {
    if (ready && studio) return showLayerThumbnails(list.current,studio);
  },[ready,studio,order]);

  useEffect(() => {
    const row = selectedRow.current.getBoundingClientRect(), box = list.current.getBoundingClientRect();
    if (row.top < box.top) list.current.scrollTop += row.top - box.top;
    else if (row.bottom > box.bottom) list.current.scrollTop += row.bottom - box.bottom;
  },[order,selected]);

  useEffect(() => {
    if (!expanded) return;
    const host = panel.current, scroll = list.current, menu = tray.current;
    function positionTray() {
      const row = selectedRow.current.getBoundingClientRect(), stack = host.getBoundingClientRect();
      const box = scroll.getBoundingClientRect(), width = menu.offsetWidth, height = menu.offsetHeight;
      if (row.bottom <= box.top || row.top >= box.bottom) { setActionsFor(null); return; }
      const gap = 6, edge = 6;
      const left = stack.left - gap - width, right = stack.right + gap;
      // On very narrow screens the tray folds over the list from its right edge.
      const besideLeft = left >= edge;
      const x = besideLeft ? left : right + width <= window.innerWidth - edge ? right : stack.right - width;
      const top = host.offsetParent.getBoundingClientRect().bottom + gap;
      const bottom = window.innerHeight - edge;
      menu.dataset.side = besideLeft ? 'left' : 'right';
      menu.style.left = Math.max(edge, Math.min(x,window.innerWidth - width - edge)) + 'px';
      menu.style.top = Math.max(top, Math.min(row.top,bottom - height)) + 'px';
    }
    function outside(e) { if (!host.contains(e.target)) setActionsFor(null); }
    positionTray();
    const observer = new ResizeObserver(positionTray);
    observer.observe(host);
    observer.observe(menu);
    scroll.addEventListener('scroll',positionTray,{passive:true});
    window.addEventListener('resize',positionTray);
    document.addEventListener('pointerdown',outside,true);
    return () => {
      observer.disconnect();
      scroll.removeEventListener('scroll',positionTray);
      window.removeEventListener('resize',positionTray);
      document.removeEventListener('pointerdown',outside,true);
    };
  },[expanded,selected,order]);

  // A tap on the canvas may not move focus. Commit before its pointer handler runs.
  useEffect(() => {
    if (editing === null) return;
    const input = panel.current.querySelector('.layer-name-input');
    if (!input) return;
    function finishOutside(event) {
      if (event.target !== input) input.blur();
    }
    document.addEventListener('pointerdown',finishOutside,true);
    return () => document.removeEventListener('pointerdown',finishOutside,true);
  },[editing]);

  function beginRename(id) {
    if (id !== selected) updateLayers(layers,id);
    setActionsFor(null);
    setEditing(id);
  }
  function nameKey(event, original) {
    // The text field handles its own editing shortcuts, including Undo.
    event.stopPropagation();
    if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== 'Escape')) return;
    event.preventDefault();
    if (event.key === 'Escape') event.currentTarget.value = original;
    selectedRow.current.querySelector('.layer-more').focus({preventScroll:true});
  }
  function toggle(id) {
    setFillError('');
    if (id !== selected) updateLayers(layers,id);
    setActionsFor(expanded && id === selected ? null : id);
  }
  function patch(id, changes) {
    updateLayers(layers.map((layer,i)=>i === id ? {...layer,...changes} : layer),selected);
  }
  function action(name) {
    if (name !== 'up' && name !== 'down') setActionsFor(null);
    if (name === 'rename') beginRename(selected);
    else if (name === 'paste') onPaste();
    else if (name === 'rectangle' || name === 'freehand') onRegion(name);
    else if (name === 'contents') onSelectContents();
    else if (name === 'transform') onTransform();
    else if (name === 'editText') onEditText();
    else if (name === 'coverPart') onCoverPart(role);
    else if (name === 'rasterize') studio.rasterizeText();
    else if (name === 'background') onBackground();
    else if (name === 'clear') studio.clearLayer();
    else studio.changeLayer(name);
  }
  function close(e) {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    if (expanded) {
      setActionsFor(null);
      selectedRow.current.querySelector('.layer-more').focus({preventScroll:true});
    } else onClose();
  }

  const rows = order.map(id => {
    const layer = layers[id], label = layerName(layer, id), current = id === selected;
    const name = label + (layer.coverRole ? '' : studio?.textOnLayer(id) ? ' · Text' : studio?.hasImage(id) ? ' · Image' : '');
    return h('div',{key:id,ref:current ? selectedRow : null,className:'layer-row','data-current':current},
      h('button',{type:'button',className:'layer-thumb',title:'Select '+label,
        'aria-label':'Select '+label,'aria-pressed':current,onClick:()=>{
          setEditing(null);
          setActionsFor(null);
          if (!current) updateLayers(layers,id);
        }},h('span',{className:'thumb-frame'},h('img',{alt:'',draggable:false,'data-layer-id':id}))),
      editing === id && current
        ? h('input',{type:'text',className:'layer-name-input',ref:selectName,defaultValue:label,
            'aria-label':'Layer name',enterKeyHint:'done',autoComplete:'off',spellCheck:false,
            onKeyDown:e=>nameKey(e,label),
            onBlur:e=>{
              const value = e.currentTarget.value.trim();
              if (value !== label) patch(id,{name:value || undefined});
              setEditing(null);
            }})
        : h('button',{type:'button',className:'layer-name-button','aria-label':'Rename '+name,
            title:name,onClick:()=>beginRename(id)},h('span',null,name)),
      h('button',{type:'button',className:'layer-more','aria-label':name+' actions','aria-pressed':current,
        'aria-expanded':current && expanded,'aria-controls':current && expanded ? 'layer-action-tray' : undefined,
        title:name+' actions',onClick:()=>toggle(id)},icon('more')),
      h('button',{type:'button',className:'layer-eye','aria-label':label+' visibility','aria-pressed':layer.visible,
        title:(layer.visible ? 'Hide ' : 'Show ')+label,onClick:()=>studio.toggleLayerVisibility(id)},
        icon(layer.visible ? 'visible' : 'hidden')));
  }).reverse();
  if (cover) {
    const toggle=()=>studio.toggleCoverGuides();
    rows.push(h('div',{key:'template',className:'layer-row template-row'},
      h('span',{className:'layer-thumb','aria-hidden':true},icon('rectangle')),
      h('button',{type:'button',className:'layer-name-button',title:cover.kind==='epub'?'Cover guide':'Print guides',onClick:toggle},'Cover template'),
      h('button',{type:'button',className:'layer-eye','aria-label':'Cover template visibility','aria-pressed':cover.guides,
        title:(cover.guides?'Hide ':'Show ')+'cover template',onClick:toggle},icon(cover.guides?'visible':'hidden'))));
  }
  const moveUp = ['up','Move up',selected === order.at(-1),'Move layer up'];
  const moveDown = ['down','Move down',selected === order[0],'Move layer down'];
  const duplicate = ['duplicate','Duplicate',false,'Duplicate layer'];
  const remove = ['delete','Delete',!!role,'Delete layer'];
  const actions = [
    ...(setupPart ? [['coverPart',role==='background'?'Set background color':cover.kind==='epub'?'Place image…':role==='logo'?'Place spine image…':'Place '+role+' image…',false]] : []),
    ...(emptyText ? [['editText','Add text',false]] : []),
    ...(textLayer ? [['editText','Edit text',!active.visible && !role],['rasterize','Rasterize',!active.visible]] : []),
    ['rename','Rename',false],
    moveUp, moveDown, duplicate,
    ['contents','Select',textLayer || !active.visible || !active.opacity],
    ['rectangle','Rectangle Select',textLayer || !active.visible || !active.opacity],
    ['freehand','Freehand Select',textLayer || !active.visible || !active.opacity],
    ['paste','Paste',textLayer || !active.visible || !active.opacity || active.alphaLocked],
    ['transform','Transform',!active.visible || (!active.opacity && !studio?.canTransformImage(selected))],
    ['background','Remove Background',textLayer || !active.visible || active.alphaLocked],
    remove,
    ['clear','Clear',false]
  ];
  return h('section',{ref:panel,id:'layers-panel',className:'panel','aria-label':'Layers',onKeyDown:close},
    h('div',{className:'layer-heading'},
      h('strong',null,'Layers'),
      h('label',{className:'layer-alpha-lock'},
        h('input',{type:'checkbox',checked:active.alphaLocked === true,disabled:!ready,
          onChange:e=>patch(selected,{alphaLocked:e.target.checked || undefined})}),'Alpha Lock'),
      h('button',{type:'button',title:'Close Layers','aria-label':'Close Layers',onClick:onClose},'×')),
    h('div',{className:'layer-properties'},
      h('label',{className:'layer-opacity'},'Opacity',
        h('input',{type:'range',min:0,max:100,value:active.opacity,'aria-label':'Layer opacity',disabled:!ready,
          'aria-valuetext':active.opacity+'%',onChange:e=>patch(selected,{opacity:Number(e.target.value)})}),
        h('output',null,active.opacity+'%')),
      h('label',{className:'layer-blend'},'Blend',
        h('select',{value:active.mode,disabled:!ready,onChange:e=>patch(selected,{mode:e.target.value})},
          ...blendModes.map(({key,label}) => h('option',{key,value:key},label))))),
    h('div',{ref:list,className:'layer-list',role:'group','aria-label':'Layer list, '+rows.length+' layers'},...rows),
    h('div',{className:'layer-water',role:'group','aria-label':'Watercolor'},
      h('button',{type:'button',disabled:!ready || !active.visible || textLayer,onClick:()=>studio.wetLayer()},'Wet the Layer'),
      h('button',{type:'button',disabled:!ready || !order.some(id=>layers[id].visible && !studio?.textOnLayer(id)),onClick:()=>studio.wetAllVisible()},'Wet All Visible'),
      h('button',{type:'button',disabled:!canDry,onClick:()=>studio.dryWatercolor()},'Dry the Layer')),
    h('div',{className:'layer-tools',role:'group','aria-label':'Layer shortcuts'},
      h('button',{type:'button',className:'add-layer',disabled:!ready,onClick:()=>action('add')},icon('add'),'Add Layer'),
      ...[moveUp,moveDown,duplicate,remove].map(([id,,disabled,title])=>
        h('button',{key:id,type:'button',title,'aria-label':title,disabled:!ready || disabled,
          onClick:()=>action(id)},icon(id)))),
    expanded && h('div',{ref:tray,id:'layer-action-tray',role:'group','aria-label':'Actions for '+layerName(active, selected)},
      h(FillControls,{target:'Layer',color:fillColor,setColor:setFillColor,pigment,disabled:!ready,
        apply:async value=>{
          try {
            await studio.fillLayer(selected,value);
            setActionsFor(null);
          } catch (error) {
            setFillError(error.message);
          }
        }}),
      fillError && h('p',{role:'alert',className:'layer-fill-error'},fillError),
      ...actions.map(([id,label,disabled])=>h('button',{key:id,type:'button',disabled:!ready || disabled,
        onClick:()=>action(id)},icon(id==='coverPart'?'background':id),label))));
}
