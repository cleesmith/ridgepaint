// A tap selects the tool. A hold borrows it until the same key is released.
export function bindToolKeys(target, getTools) {
  let held=null;
  function down(e) {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey ||
        e.target?.closest?.('input,textarea,[contenteditable="true"],dialog')) return;
    const tools=getTools(), key=e.key.toLowerCase();
    if (!tools.available || (tools.picking && key!=='escape')) return;
    if (tools.brush==='knife' && !tools.open && !tools.picking && (key==='[' || key===']')) {
      e.preventDefault();
      tools.turnKnife(key==='[' ? -5 : 5);
      return;
    }
    if (e.target?.closest?.('select')) return;
    if (!['f3','escape','e','s','i','m','t'].includes(key)) return;
    if (key==='escape' && !tools.open && !tools.picking) return;
    if (((key==='e' || key==='s') && tools.fixedAction) || (key==='s' && tools.brush==='knife')) return;
    if ((key==='m' || key==='t') && !tools.selectable) return;
    e.preventDefault();
    if (e.repeat || held) return;
    switch (key) {
      case 'f3': tools.toggle(); break;
      case 'escape': tools.close(); break;
      case 'm': tools.select(); break;
      case 't': tools.transform(); break;
      default:
        held={key,time:e.timeStamp,action:tools.action,brush:tools.brush};
        if (key==='i') tools.pick();
        else tools.setAction(key==='e'?'erase':'smudge');
    }
  }
  function release(temporary) {
    const previous=held;
    held=null;
    if (!previous || !temporary) return;
    const tools=getTools();
    if (previous.key==='i') {
      if (tools.picking && !tools.reading()) tools.close();
    } else if (tools.available && tools.brush===previous.brush) {
      tools.setAction(previous.action);
    }
  }
  function up(e) {
    if (held?.key===e.key.toLowerCase()) release(e.timeStamp-held.time>=240);
  }
  function blur() { release(true); }
  target.addEventListener('keydown',down);
  target.addEventListener('keyup',up);
  target.addEventListener('blur',blur);
  return ()=>{
    target.removeEventListener('keydown',down);
    target.removeEventListener('keyup',up);
    target.removeEventListener('blur',blur);
  };
}
