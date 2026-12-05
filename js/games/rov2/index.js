// Ultima: Runes of Virtue II (Game Boy, 1993): Britannia and all 184 areas, from the ROM (extracted to data/rov2 by
// tools/extract-rov2.mjs). Formats: rov2_decompiled/docs/FORMATS.md (sections below).
import {esc, g, svgDoc, swatch, ring, gridLines, gridSwatch, p, canvas, image, json} from '../../lib/draw.js';

const DATA = new URL('../../../data/rov2/', import.meta.url);
const hex = n => n.toString(16).toUpperCase().padStart(2, '0');
const C = {warp: '#6cc5d9', overworld: '#e0b354'};

let loaded = null, loading = null;
const load = () => loading ||= (async () => {
  const [d, tiles] = await Promise.all([json(new URL('rov2.json', DATA), 'run tools/extract-rov2.mjs'), image(new URL('tiles.png', DATA))]);
  d.tiles = tiles;
  for (const a of d.areas) a.bytes = Uint8Array.from(a.cells.match(/../g), b => parseInt(b, 16));
  d.isSection = id => d.overworld.sections.includes(id);
  d.groups = groups(d);
  loaded = d;
  return d;
})();

// Britannia is nine 32 x 32 sections, three a row, each starting 23 cells after the last: neighbours share 9
// columns or rows, cell for cell (FORMATS.md 1). One 78 x 78 map.
const sectionAt = (d, k) => ({a: d.areas[d.overworld.sections[k]], ox: (k % d.overworld.columns) * d.overworld.step, oy: Math.floor(k / d.overworld.columns) * d.overworld.step});
const worldSize = d => d.overworld.step * (d.overworld.columns - 1) + d.overworld.size;

// The game's place names are not decoded yet, so areas are listed by number, 32 to a group.
function groups(d) {
  const name = id => { const lo = id & ~31, hi = Math.min(lo + 31, d.areas.length - 1); return `Areas ${hex(lo)}–${hex(hi)}`; };
  return {of: name, order: [...new Set(d.areas.filter(a => !d.isSection(a.id)).map(a => name(a.id)))]};
}

const areaName = (d, id) => d.isSection(id) ? `Britannia, section ${d.overworld.sections.indexOf(id) + 1}` : `Area ${hex(id)}`;
const placeOf = (d, id) => {
  const k = d.overworld.sections.indexOf(id);
  return k >= 0 ? {map: 'britannia', ...(({ox, oy}) => ({ox, oy}))(sectionAt(d, k))} : {map: `a${hex(id)}`, ox: 0, oy: 0};
};

function draw(d, parts, w, h) {
  const c = canvas(w * 16, h * 16), x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  for (const {a, ox, oy} of parts) {
    for (let i = 0; i < a.bytes.length; i++) {
      const v = a.bytes[i];
      x.drawImage(d.tiles, (v & 15) * 16, (v >> 4) * 16, 16, 16, (ox + i % a.width) * 16, (oy + Math.floor(i / a.width)) * 16, 16, 16);
    }
  }
  return [{src: c.toDataURL()}];
}

function renderParts(d, parts, w, h, title, extra) {
  let warps = '';
  const features = [], at = new Map();
  for (const {a, ox, oy} of parts) for (const e of a.entries) {
    if (e.kind !== 3 || e.value >= d.areas.length) continue;
    const x = ox + e.x, y = oy + e.y, to = e.value, pl = placeOf(d, to);
    warps += ring(x, y, d.isSection(to) ? C.overworld : C.warp);
    features.push({name: `Way to ${areaName(d, to)}`, x, y});
    at.set(`${x},${y}`, {to, pl});
  }
  const svg = svgDoc(w, h, g('warps', warps) + g('grid', gridLines(w, h)));
  const cell = (x, y) => {
    const pt = parts.find(q => x >= q.ox && x < q.ox + q.a.width && y >= q.oy && y < q.oy + q.a.height);
    if (!pt) return null;
    const {a, ox, oy} = pt, v = a.bytes[(y - oy) * a.width + (x - ox)], wp = at.get(`${x},${y}`);
    if (wp) {
      const t = d.areas[wp.to];
      return {title: `Way to ${areaName(d, wp.to)}`, body: p(`A warp (FORMATS.md 3). Where in the destination it puts you is not decoded yet.`),
        links: [{label: `Go to ${areaName(d, wp.to)}`, map: wp.pl.map, focus: [wp.pl.ox + t.width / 2, wp.pl.oy + t.height / 2]}]};
    }
    return {title: `Metatile ${hex(v)}`, body: p(`<span class="muted">${esc(areaName(d, a.id))}, square (${x - ox}, ${y - oy}).</span>`), links: []};
  };
  const nw = parts.reduce((s, q) => s + q.a.entries.filter(e => e.kind === 3).length, 0);
  const info = `<h3>${esc(title)}</h3>${extra}<p>${nw} warps.</p><p class="muted">Areas ${parts.map(q => hex(q.a.id)).join(', ')}. ` +
    `People, monsters and objects are in the area records too, but their formats are not decoded yet.</p>`;
  const layers = [{id: 'warps', name: 'Warps', swatch: swatch(ring(0, 0, C.warp))}, {id: 'grid', name: 'Grid', swatch: gridSwatch, on: false}];
  return {title, subtitle: 'Ultima: Runes of Virtue II', width: w, height: h, native: 16, images: draw(d, parts, w, h), svg, cell, features, info, layers};
}

export default {
  id: 'rov2', title: 'Ultima: Runes of Virtue II', version: 'Game Boy (USA)', params: [], defaultMap: 'britannia',
  maps() {   // synchronous: the full list once render() has loaded the data
    const d = loaded, list = [{id: 'britannia', name: 'Britannia (the overworld)', group: 'Britannia'}];
    if (!d) return list;
    const by = new Map(d.groups.order.map(k => [k, []]));
    for (const a of d.areas) if (!d.isSection(a.id)) by.get(d.groups.of(a.id)).push({id: `a${hex(a.id)}`, name: `Area ${hex(a.id)} (${a.width}×${a.height})`, group: d.groups.of(a.id)});
    for (const v of by.values()) list.push(...v);
    return list;
  },
  async render(mapId) {
    const d = await load();
    if (mapId === 'britannia') {
      const n = worldSize(d);
      return renderParts(d, d.overworld.sections.map((_, k) => sectionAt(d, k)), n, n, 'Britannia',
        p('Nine areas (00–08), each 32 × 32, three a row; neighbours overlap by 9 squares. The overworld’s entrances (to towns, castles and dungeons) are listed by index in the ROM; where they sit is not decoded yet.'));
    }
    const id = parseInt(mapId.replace(/^a/, ''), 16), a = d.areas[id] || d.areas[0x5E];
    if (d.isSection(a.id)) return this.render('britannia');
    return renderParts(d, [{a, ox: 0, oy: 0}], a.width, a.height, areaName(d, a.id), '');
  },
};
