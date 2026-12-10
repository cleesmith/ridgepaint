// IDs belong to the document. The array order is bottom to top on the sheet.
export const blankLayer = () => ({visible:true, opacity:100, mode:'normal'});

export function layerName(layer, id) {
  return layer.name || 'Layer ' + (id + 1);
}

export function planLayerChange(action, order, selected, unusedId) {
  const after = [...order], at = order.indexOf(selected);
  let next = selected;
  switch (action) {
    case 'up':
    case 'down': {
      const other = at + (action === 'up' ? 1 : -1);
      if (other < 0 || other >= order.length) return null;
      [after[at],after[other]] = [after[other],after[at]];
      break;
    }
    case 'delete':
      after.splice(at,1);
      if (!after.length) after.push(unusedId);
      next = after[Math.max(0,at-1)];
      break;
    case 'add':
    case 'duplicate':
    case 'import':
      next = unusedId;
      after.splice(action === 'import' ? after.length : at+1,0,next);
      break;
    default:
      return null;
  }
  return {before:order, after, previous:selected, next};
}

// A duplicate inherits an immutable prefix of brush and image operations. Subsequent
// edits append to its own list. Imported bitmap data is stored once in the project.
export const undoLimit = 3;

// An import and its placement, for example, are one user change.
export function olderEdits(stack) {
  let i = stack.length;
  for (let count=0; i && count<undoLimit; count++) {
    const batch = stack[--i].batch;
    while (i && batch && stack[i-1].batch === batch) i--;
  }
  return i;
}

export function indexLayerArt(history, art = new Map(), shared) {
  // Only copy a committed layer's edit list when the live window writes to it.
  function append(id, edit) {
    let entries = art.get(id);
    if (!entries || entries === shared?.get(id)) {
      entries = entries ? entries.slice() : [];
      art.set(id,entries);
    }
    entries.push(edit);
  }
  for (const edit of history) {
    if (edit.resize && (edit.resize.before.width !== edit.resize.after.width ||
                        edit.resize.before.height !== edit.resize.after.height)) {
      art.clear();
      for (const upper of edit.preserved ?? []) {
        append(upper.layer,upper);
      }
    }
    // Cover replacements carry an image and its full-bleed placement together.
    if (edit.materialEdits) {
      for (const mark of edit.materialEdits) {
        if (mark.tool==='clearLayer') {art.delete(mark.layer);continue;}
        if (mark.intoBlank) art.set(mark.layer,[]);
        append(mark.layer,mark);
      }
    }
    if (edit.tool === 'clearLayer') {
      art.delete(edit.layer);
      continue;
    }
    if (edit.intoBlank) art.delete(edit.layer);
    if (edit.layout) {
      for (const id of edit.layout.before) if (!edit.layout.after.includes(id)) art.delete(id);
    }
    if (edit.tool === 'stack') {
      if (edit.copyFrom !== undefined) {
        art.set(edit.layout.next, [...(art.get(edit.copyFrom) || [])]);
      }
    } else if (edit.layer !== undefined) {
      append(edit.layer,edit);
    }
  }
  return art;
}
