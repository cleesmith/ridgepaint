import {h,useRef,useState} from './vendor/react-ui.js';
import {pigments,chromaPastels,finishes,downhill} from './pigments.js?v=85';

export function FillControls({target, color, setColor, pigment, apply, disabled=false}) {
  const swatch = useRef(null);
  const label = target + ' fill color';
  return h('div',{className:'fill-row',role:'group','aria-label':'Fill '+target},
    h('label',{className:'fill-picker'},'Color',h('span',{className:'swatch',style:{'--ink':color}},
      h('input',{type:'color','aria-label':label,ref:swatch,value:color,onInput:e=>setColor(e.currentTarget.value),onChange:e=>setColor(e.currentTarget.value)}))),
    h('button',{type:'button',title:'Use the current pigment as the '+label.toLowerCase(),
      onClick:()=>setColor(pigment)},'Use pigment'),
    h('button',{type:'button',disabled,onClick:()=>apply(swatch.current.value)},'Fill '+target));
}

export function PigmentPanel({paint,update,close,colorOnly=false}) {
  const p=paint.current, [name,setName]=useState(p.name);
  function choose(value) { update({...paint,current:value}); setName(value.name); }
  const presets=[...pigments,...paint.custom,...chromaPastels];
  const index=presets.findIndex(v=>v.name===p.name && v.color===p.color && v.drift===p.drift && v.finish===p.finish);
  function save() {
    const label=name.trim();
    if (!label) return;
    const saved={...p,name:label};
    const custom=paint.custom.filter(v=>v.name!==label);
    update({...paint,current:saved,custom:[...custom,saved]});
  }
  return h('section',{className:'panel pigment-panel','aria-label':'Pigment',onKeyDown:e=>{if(e.key==='Escape')close();}},
    h('label',null,'Pigment',h('select',{value:index,onChange:e=>choose(presets[Number(e.target.value)])},
      h('option',{value:-1,disabled:true},'Custom color'),...presets.map((v,i)=>h('option',{key:i,value:i},v.name)))),
    h('fieldset',{className:'chroma-pastels'},h('legend',null,'Chroma pastels'),
      h('div',null,...chromaPastels.map(swatch=>h('button',{key:swatch.name,type:'button',
        title:swatch.name,'aria-label':swatch.name,'aria-pressed':p.name===swatch.name && p.color===swatch.color,
        style:{background:swatch.color},onClick:()=>choose(swatch)})))),
    h('label',null,'Color',h('input',{type:'color',value:p.color,onChange:e=>choose({...p,name:'',color:e.target.value})})),
    !colorOnly && h('label',null,'Behavior',h('select',{value:p.finish,onChange:e=>choose({...p,name:'',finish:e.target.value})},
      ...finishes.map(v=>h('option',{key:v},v)))),
    !colorOnly && h('label',null,'Hue drift',h('input',{type:'range',min:-45,max:45,value:p.drift,onChange:e=>update({...paint,current:{...p,name:'',drift:Number(e.target.value)}})}),h('output',null,p.drift+'°')),
    h('label',null,'Name',h('input',{value:name,maxLength:60,onChange:e=>setName(e.target.value)})),
    h('div',{className:'file-actions'},h('button',{onClick:save,disabled:!name.trim()},'Save pigment'),h('button',{onClick:close},'Done')));
}

// Permission must be requested by the tap itself. Keep the sensor active while
// the Surface panel is closed, and detach it when the user levels the canvas.
export function tiltControl(studio,notice) {
  const directions={Level:[0,0],Down:[0,1],Left:[-1,0],Up:[0,-1],Right:[1,0]};
  let controller=null, timer=null, generation=0;
  function reset() { generation++;controller?.abort();controller=null;clearTimeout(timer); }
  function restore(mode,amount=100,degrees=90) {
    reset();notice('');
    const angle=degrees*Math.PI/180;
    const [x,y]=mode==='Custom' ? [Math.cos(angle),Math.sin(angle)] : directions[mode] ?? [0,0];
    studio.setGravity(x*amount/100,y*amount/100);
    if(mode==='Device') notice('Tap Enable device tilt to use the sensor.');
  }
  async function enable() {
    reset(); const id=generation;
    studio.setGravity(0,0);
    const api=window.DeviceOrientationEvent;
    if(!api) {notice('Device tilt is unavailable. Choose a tilt direction.');return false;}
    try {
      if(api.requestPermission && await api.requestPermission()!=='granted') {
        if(id===generation) notice('Device tilt permission was declined.');return false;
      }
      if(id!==generation) return false;
      notice('Waiting for device tilt…');controller=new AbortController();
      timer=setTimeout(()=>notice('No tilt readings yet. You can choose a direction.'),2200);
      let waiting=true;
      window.addEventListener('deviceorientation',e=>{
        const g=downhill(e.beta,e.gamma,window.screen.orientation?.angle ?? window.orientation ?? 0);
        if(!g) return;
        if(waiting){waiting=false;clearTimeout(timer);notice('');}
        studio.setGravity(...g);
      },{signal:controller.signal});
      return true;
    } catch { if(id===generation) notice('Device tilt could not be enabled.');return false; }
  }
  return {restore,enable,dispose:reset};
}
