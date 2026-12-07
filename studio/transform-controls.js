import {h, useEffect, useRef} from './vendor/react-ui.js';
import {resizeFromCorner} from './layer-placement.js?v=91';

const corners = [[-1,-1],[1,-1],[-1,1],[1,1]];
const degree = Math.PI / 180;

// Keep the handle in reach even when a full-layer selection meets the toolbar.
function placeHandle(handle, stem, center, height, angle, bounds, fixedMount) {
  const up = {x:Math.sin(angle), y:-Math.cos(angle)};
  const at = distance => ({x:center.x+up.x*distance, y:center.y+up.y*distance});
  const margin=22, gap=42, half=height/2;
  const fits = p => p.x>=bounds.left+margin && p.x<=bounds.right-margin &&
    p.y>=bounds.top+margin && p.y<=bounds.bottom-margin;
  let mount=fixedMount ?? 'top';
  if (!fixedMount && !fits(at(half+gap))) mount=half>=gap+margin?'inside':'bottom';
  const edge=mount==='bottom'?-half:half;
  const anchor=at(edge), knob=at(edge+(mount==='top'?gap:-gap));
  knob.x=Math.max(bounds.left+margin,Math.min(bounds.right-margin,knob.x));
  knob.y=Math.max(bounds.top+margin,Math.min(bounds.bottom-margin,knob.y));
  handle.dataset.mount=mount;
  handle.style.left=(knob.x-bounds.left)+'px';
  handle.style.top=(knob.y-bounds.top)+'px';
  const dx=knob.x-anchor.x, dy=knob.y-anchor.y;
  stem.style.left=(anchor.x-bounds.left)+'px';
  stem.style.top=(anchor.y-bounds.top)+'px';
  stem.style.width=Math.hypot(dx,dy)+'px';
  stem.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
}

export function TransformControls({session, name, release, finish, copySelection, clipBusy, clipMessage}) {
  const overlay = useRef(null), outline = useRef(null), drag = useRef(null), done = useRef(null);
  const trace = useRef(null);
  const rotation = useRef(null), stem = useRef(null), readout = useRef(null);

  const handles = session.contents ? [...corners,[-1,0],[1,0],[0,-1],[0,1]] : corners;
  function align() {
    const box = outline.current;
    if (!box || !overlay.current) return;
    const map = session.mapping(), t = session.pose;
    const center = map.toScreen(t.x, t.y), bounds = overlay.current.getBoundingClientRect();
    box.style.left = (center.x - bounds.left) + 'px';
    box.style.top = (center.y - bounds.top) + 'px';
    box.style.width = (session.bitmap.width * t.scale * map.scale) + 'px';
    const height = session.bitmap.height * (t.scaleY ?? t.scale) * map.scale;
    box.style.height = height + 'px';
    box.style.transform = 'translate(-50%,-50%) rotate(' + (t.angle + map.angle) + 'rad)';
    if (trace.current) trace.current.style.transform = t.flipX ? 'scaleX(-1)' : '';
    if (rotation.current) {
      placeHandle(rotation.current,stem.current,center,height,t.angle+map.angle,bounds,drag.current?.rotationMount);
      const degrees=Math.round(t.angle/degree*10)/10;
      rotation.current.setAttribute('aria-valuenow',degrees);
      rotation.current.setAttribute('aria-valuetext',degrees+' degrees');
      readout.current.textContent=degrees+'°';
    }
  }
  function preview(next) {
    session.preview(next);
    align();
  }
  function cancelDrag() {
    if (!drag.current) return;
    const original=drag.current.pose;
    drag.current = null;
    preview(original);
  }
  useEffect(() => {
    align();
    done.current?.focus({preventScroll:true});
    const observer = new ResizeObserver(align);
    observer.observe(overlay.current);
    window.addEventListener('blur', cancelDrag);
    return () => { observer.disconnect(); window.removeEventListener('blur', cancelDrag); };
  }, [session]);

  function down(e) {
    if (session.locked || clipBusy || e.button !== 0 || drag.current) return;
    e.preventDefault();
    const corner = e.target.closest('[data-corner]')?.dataset.corner;
    const rotating=e.target===rotation.current;
    if (rotating) rotation.current.focus({preventScroll:true});
    drag.current = {id:e.pointerId, start:session.mapping().toPaper(e.clientX,e.clientY), pose:session.pose,
      rotationMount:rotating ? rotation.current.dataset.mount : null,
      corner:corner === undefined ? null : handles[Number(corner)]};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e) {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const map=session.mapping(), p = map.toPaper(e.clientX,e.clientY), dx = p.x-d.start.x, dy = p.y-d.start.y;
    if (d.rotationMount) {
      const {x,y,angle}=d.pose;
      if (Math.hypot(p.x-x,p.y-y)*map.scale<2) return;
      const delta=Math.atan2(p.y-y,p.x-x)-Math.atan2(d.start.y-y,d.start.x-x);
      setAngle(angle+delta);
      return;
    }
    // Preserve a cutout's pixel edges during a move at its original size.
    const snap = session.contents && d.pose.scale === 1 && d.pose.scaleY === 1 && d.pose.angle === 0;
    const next = d.corner ? resizeFromCorner(d.pose,session.bitmap,...d.corner,dx,dy)
      : {...d.pose,x:d.pose.x+(snap?Math.round(dx):dx),y:d.pose.y+(snap?Math.round(dy):dy)};
    preview(next);
  }
  function up(e) {
    if (drag.current?.id !== e.pointerId) return;
    if (e.type === 'pointerup') { move(e); drag.current = null; align(); }
    else cancelDrag();
  }
  function setAngle(angle) {
    preview({...session.pose,angle:Math.atan2(Math.sin(angle),Math.cos(angle))});
  }
  function turn(degrees) {
    if (session.locked || clipBusy || drag.current) return;
    setAngle(session.pose.angle + degrees*degree);
  }
  function flipHorizontal() {
    if (session.locked || clipBusy || drag.current) return;
    const pose = session.pose;
    // Reflect about the page's vertical axis through the selection center.
    preview({...pose, angle:-pose.angle, flipX:!pose.flipX});
  }
  function handleKey(e) {
    if (clipBusy || drag.current) return;
    if (e.key==='ArrowLeft' || e.key==='ArrowDown') turn(-1);
    else if (e.key==='ArrowRight' || e.key==='ArrowUp') turn(1);
    else if (e.key==='Home') setAngle(-Math.PI);
    else if (e.key==='End') setAngle(Math.PI);
    else { keydown(e); return; }
    e.preventDefault();
  }
  function keydown(e) {
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  }
  return [
    h('div',{key:'overlay',className:'transform-overlay',ref:overlay,onPointerDown:down,onPointerMove:move,
      onPointerUp:up,onPointerCancel:up,onLostPointerCapture:up},
      !session.locked && h('span',{className:'rotation-stem',ref:stem,'aria-hidden':true}),
      h('div',{className:'transform-outline',ref:outline,'aria-hidden':true},
        session.bitmap.path && h('svg',{className:'freehand-trace',ref:trace,
          viewBox:[session.bitmap.x,session.bitmap.y,session.bitmap.width,session.bitmap.height].join(' '),
          preserveAspectRatio:'none'},
          h('polygon',{id:'selected-freehand-line',className:'trace-edge',points:session.bitmap.path.join(' ')}),
          h('use',{href:'#selected-freehand-line',className:'trace-dashes'})),
        ...(session.locked?[]:handles).map(([sx,sy],i)=>
        h('span',{key:i,'data-corner':i,className:'transform-corner',
          style:{left:((sx+1)*50)+'%',top:((sy+1)*50)+'%',cursor:sx===0?'ns-resize':sy===0?'ew-resize':sx===sy?'nwse-resize':'nesw-resize'}}))),
      !session.locked && h('span',{className:'transform-rotation',ref:rotation,role:'slider',tabIndex:clipBusy?-1:0,
        'aria-label':'Rotation angle','aria-valuemin':-180,'aria-valuemax':180,'aria-disabled':clipBusy,
        title:'Drag to rotate. Arrow keys adjust by 1°.',onKeyDown:handleKey})),
    h('div',{key:'controls',className:'controls transform-controls',role:'group',
      'aria-label':session.contents?'Transform selection':'Transform layer',onKeyDown:keydown},
      h('strong',{title:name},(session.pasting?'Paste · ':session.contents?'Selection · ':'Transform ') + name),
      h('span',{className:'transform-hint'},session.locked?'Alpha Lock · Copy selection':session.contents?'Drag to move · Corners resize · Sides stretch · Round handle rotates':'Drag to move · Corners resize · Round handle rotates'),
      session.copy && !session.pasting && h('button',{type:'button',disabled:clipBusy,onClick:()=>copySelection(false)},'Copy'),
      session.copy && !session.pasting && h('button',{type:'button',disabled:clipBusy || !session.canCut,onClick:()=>copySelection(true)},'Cut'),
      clipBusy && h('span',{role:'status'},'Copying…'),
      clipMessage && h('span',{role:'status'},clipMessage),
      h('button',{type:'button',disabled:clipBusy || session.locked,onClick:flipHorizontal},'Flip horizontal'),
      h('button',{type:'button',disabled:clipBusy || session.locked,'aria-label':'Rotate layer left 15 degrees',onClick:()=>turn(-15)},'Left 15°'),
      h('button',{type:'button',disabled:clipBusy || session.locked,'aria-label':'Rotate layer right 15 degrees',onClick:()=>turn(15)},'Right 15°'),
      session.lettering && h('button',{type:'button',onClick:()=>turn(90),'aria-label':'Rotate text clockwise 90 degrees'},'Turn 90°'),
      !session.locked && h('span',{className:'rotation-angle',ref:readout,title:'Rotation angle'}),
      h('div',{className:'transform-actions'},
        h('button',{type:'button',disabled:clipBusy,onClick:()=>finish(false)},'Cancel'),
        h('button',{type:'button',disabled:clipBusy,className:'apply-placement',ref:done,onClick:()=>finish(true)},'Done')),
      h('small',{className:'transform-release'},release))
  ];
}
