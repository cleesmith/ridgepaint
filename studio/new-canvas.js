import {h, useState} from './vendor/react-ui.js';
import {letter, maxDpi, printSize, validSize} from './sheet.js?v=18';

export function NewCanvas({studio, busy, create, cancel}) {
  const [width,setWidth] = useState(String(studio.size.width));
  const [height,setHeight] = useState(String(studio.size.height));
  const [dpi,setDpi] = useState(String(studio.size.dpi));
  const size = {width:Number(width),height:Number(height),dpi:Number(dpi)};
  const max = studio.maxDimension;
  function field(label, value, setValue, min, max) {
    return h('label',null,label,h('input',{type:'number',inputMode:'numeric',step:1,min,max,
      value,required:true,disabled:busy,onChange:e=>setValue(e.target.value)}));
  }
  return h('form',{className:'new-canvas',onSubmit:e=>{
    e.preventDefault(); if (!busy && validSize(size) && (!max || Math.max(size.width,size.height) <= max)) create(size);
  }},
    h('div',{className:'pixel-fields'},field('Width (px)',width,setWidth,1,max),
      field('Height (px)',height,setHeight,1,max)),
    field('Resolution (DPI)',dpi,setDpi,letter.dpi,maxDpi),
    h('p',{className:'paper-dimensions'},validSize(size) ? 'Print size · '+printSize(size) : 'Enter whole pixels and at least 300 DPI.'),
    h('div',{className:'file-actions'},
      h('button',{type:'button',disabled:busy,onClick:cancel},'Cancel'),
      h('button',{type:'submit',disabled:busy},'Create canvas')));
}
