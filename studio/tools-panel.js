import {h} from './vendor/react-ui.js';

const groups = [
  ['Oils & Acrylics', {flat:'Bristle Flat', rake:'Bristle Rake', knife:'Palette knife'}, '#efd1bb'],
  ['Flat Oils', {expressOil:'Flat', roundOil:'Round'}, '#d3e2c3'],
  ['Watercolors', {wash:'Wash Flat', waterBristle:'Bristle Soft'}, '#cbdff2'],
  ['Inks', {inkPen:'Brush Pen', dipPen:'Dip Pen'}, '#dcd1e9'],
  ['Pencils', {pencil:'Graphite Pencil', charcoal:'Charcoal Stick', chinaMarker:'China Marker'}, '#ded8ce'],
  ['Pastels', {chalk:'Chalk Pastel', oilPastel:'Oil Pastel', thumbRub:'Thumb Rub'}, '#f1cfda'],
  ['Markers', {round:'Bullet Marker', pixel:'Square Pixel'}, '#eee1b4'],
  ['Airbrushes', {airbrush:'Airbrush'}, '#c5e4df']
];
const names = Object.assign({}, ...groups.map(([, brushes]) => brushes));
export const brushLabel = id => names[id];
const prefsKey = 'ridgepaint.brushes.v1';
export function brushLists() {
  let stored;
  try { stored = JSON.parse(localStorage.getItem(prefsKey)); } catch {}
  return normalizeBrushLists(stored);
}
export function normalizeBrushLists(stored) {
  const known = list => Array.isArray(list) ? [...new Set(list.filter(id => typeof id === 'string' && Object.hasOwn(names,id)))] : [];
  return {favorites:known(stored?.favorites), recent:known(stored?.recent).slice(0,5)};
}
export function saveBrushLists(lists) {
  try { localStorage.setItem(prefsKey, JSON.stringify(lists)); } catch {}
}

export function ToolsPanel({brush, action, choose, changeAction, lists, favorite, commands, close}) {
  function buttons(title, entries, tint) {
    return h('fieldset',{key:title, className:tint ? 'tinted-group' : undefined,
      style:tint ? {'--group-tint':tint} : undefined},h('legend',null,title),
      h('div',{className:'tools-grid'},...entries.map(([label,run,selected,disabled,hint]) =>
        h('button',{key:label,type:'button',disabled,'aria-pressed':selected,onClick:run,title:hint},label))));
  }
  const brushes = ids => ids.map(id => [brushLabel(id),()=>choose(id),brush===id]);
  const starred = lists.favorites.includes(brush);
  return h('section',{className:'panel tools-panel',id:'tools-panel','aria-label':'Tools',
    onKeyDown:e=>{if(e.key==='Escape'){e.stopPropagation();close();}}},
    h('div',{className:'tools-head'},h('strong',null,'Tools'),
      h('button',{type:'button',onClick:close,'aria-label':'Close Tools',title:'Close Tools (F3)'},'×')),
    brush!=='thumbRub' && buttons('Brush actions',['paint','erase','smudge'].map((id,i)=>[
      ['Paint','Erase','Smudge'][i],()=>changeAction(id),brush!=='knife' && action===id,brush==='knife'])),
    h('div',{className:'media-families'},...groups.map(([title,items,tint])=>buttons(title,brushes(Object.keys(items)),tint))),
    h('details',{className:'brush-lists tinted-group',style:{'--group-tint':'#f3e6c9'}},h('summary',null,'Favorites & recent'),
      h('button',{type:'button',onClick:favorite,'aria-pressed':starred},
        (starred?'Unfavorite ':'Favorite ')+brushLabel(brush)),
      lists.favorites.length>0 && buttons('Favorites',brushes(lists.favorites),'#f0dcb8'),
      lists.recent.length>0 && buttons('Recent',brushes(lists.recent),'#d3dbe0')),
    buttons('Canvas tools',commands,'#d5dcee'));
}
