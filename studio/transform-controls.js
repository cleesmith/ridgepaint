import {h, useEffect, useRef} from './vendor/react-ui.js';
import {resizeFromCorner} from './layer-placement.js?v=24';

const corners = [[-1,-1],[1,-1],[-1,1],[1,1]];

export function TransformControls({session, name, release, finish, copySelection, clipBusy, clipMessage}) {
  const overlay = useRef(null), outline = useRef(null), drag = useRef(null), done = useRef(null);

  const handles = session.contents ? [...corners,[-1,0],[1,0],[0,-1],[0,1]] : corners;
  function align() {
    const box = outline.current;
    if (!box || !overlay.current) return;
    const map = session.mapping(), t = session.pose;
    const center = map.toScreen(t.x, t.y), bounds = overlay.current.getBoundingClientRect();
    box.style.left = (center.x - bounds.left) + 'px';
    box.style.top = (center.y - bounds.top) + 'px';
    box.style.width = (session.bitmap.width * t.scale * map.scale) + 'px';
    box.style.height = (session.bitmap.height * (t.scaleY ?? t.scale) * map.scale) + 'px';
    box.style.transform = 'translate(-50%,-50%) rotate(' + (t.angle + map.angle) + 'rad)';
  }
  function preview(next) {
    session.preview(next);
    align();
  }
  function cancelDrag() {
    if (!drag.current) return;
    preview(drag.current.pose);
    drag.current = null;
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
    drag.current = {id:e.pointerId, start:session.mapping().toPaper(e.clientX,e.clientY), pose:session.pose,
      corner:corner === undefined ? null : handles[Number(corner)]};
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e) {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const p = session.mapping().toPaper(e.clientX,e.clientY), dx = p.x-d.start.x, dy = p.y-d.start.y;
    // Preserve a cutout's pixel edges during a move at its original size.
    const snap = session.contents && d.pose.scale === 1 && d.pose.scaleY === 1 && d.pose.angle === 0;
    const next = d.corner ? resizeFromCorner(d.pose,session.bitmap,...d.corner,dx,dy)
      : {...d.pose,x:d.pose.x+(snap?Math.round(dx):dx),y:d.pose.y+(snap?Math.round(dy):dy)};
    preview(next);
  }
  function up(e) {
    if (drag.current?.id !== e.pointerId) return;
    if (e.type === 'pointerup') { move(e); drag.current = null; }
    else cancelDrag();
  }
  function turn(direction) {
    if (session.locked || clipBusy || drag.current) return;
    const t = session.pose, angle = t.angle + direction * Math.PI/12;
    preview({...t,angle:Math.atan2(Math.sin(angle),Math.cos(angle))});
  }
  function keydown(e) {
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  }
  return [
    h('div',{key:'overlay',className:'transform-overlay',ref:overlay,onPointerDown:down,onPointerMove:move,
      onPointerUp:up,onPointerCancel:up,onLostPointerCapture:up,'aria-hidden':true},
      h('div',{className:'transform-outline',ref:outline},
        session.bitmap.path && h('svg',{className:'freehand-trace',
          viewBox:[session.bitmap.x,session.bitmap.y,session.bitmap.width,session.bitmap.height].join(' '),
          preserveAspectRatio:'none'},
          h('polygon',{id:'selected-freehand-line',className:'trace-edge',points:session.bitmap.path.join(' ')}),
          h('use',{href:'#selected-freehand-line',className:'trace-dashes'})),
        ...(session.locked?[]:handles).map(([sx,sy],i)=>
        h('span',{key:i,'data-corner':i,className:'transform-corner',
          style:{left:((sx+1)*50)+'%',top:((sy+1)*50)+'%',cursor:sx===0?'ns-resize':sy===0?'ew-resize':sx===sy?'nwse-resize':'nesw-resize'}})))),
    h('div',{key:'controls',className:'controls transform-controls',role:'group',
      'aria-label':session.contents?'Transform selection':'Transform layer',onKeyDown:keydown},
      h('strong',{title:name},(session.pasting?'Paste · ':session.contents?'Selection · ':'Transform ') + name),
      h('span',{className:'transform-hint'},session.locked?'Alpha Lock · Copy selection':session.contents?'Drag to move · Corners resize · Sides stretch':'Drag to move · Pull a corner to resize'),
      session.copy && !session.pasting && h('button',{type:'button',disabled:clipBusy,onClick:()=>copySelection(false)},'Copy'),
      session.copy && !session.pasting && h('button',{type:'button',disabled:clipBusy || !session.canCut,onClick:()=>copySelection(true)},'Cut'),
      clipBusy && h('span',{role:'status'},'Copying…'),
      clipMessage && h('span',{role:'status'},clipMessage),
      h('button',{type:'button',disabled:clipBusy || session.locked,'aria-label':'Rotate layer left 15 degrees',onClick:()=>turn(-1)},'Left 15°'),
      h('button',{type:'button',disabled:clipBusy || session.locked,'aria-label':'Rotate layer right 15 degrees',onClick:()=>turn(1)},'Right 15°'),
      h('div',{className:'transform-actions'},
        h('button',{type:'button',disabled:clipBusy,onClick:()=>finish(false)},'Cancel'),
        h('button',{type:'button',disabled:clipBusy,className:'apply-placement',ref:done,onClick:()=>finish(true)},'Done')),
      h('small',{className:'transform-release'},release))
  ];
}
