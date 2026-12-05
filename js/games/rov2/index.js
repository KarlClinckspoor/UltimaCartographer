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
// columns or rows, cell for cell, and the map wraps at 69 (FORMATS.md 1). One 69 x 69 map, drawn as a single area.
function britannia(d) {
  const {sections, columns, step, size, world: n} = d.overworld, bytes = new Uint8Array(n * n);
  sections.forEach((id, k) => {
    const a = d.areas[id], ox = (k % columns) * step, oy = Math.floor(k / columns) * step;
    for (let i = 0; i < size * size; i++) bytes[((oy + Math.floor(i / size)) % n) * n + (ox + i % size) % n] = a.bytes[i];
  });
  // the entrances (FORMATS.md 6) are Britannia's warps: entry-shaped so renderParts treats them like any other
  const entries = d.entrances.map(e => ({x: e.x, y: e.y, kind: 3, value: e.to, arrive: e.arrive, land: e.land, entrance: e.index}));
  return {id: 'britannia', width: n, height: n, bytes, entries};
}

// The map list is grouped by place (FORMATS.md 7): the overworld entrance an area belongs to, named when the game
// names it (the eight caverns; Lord British's castle), else by its number and destination area.
function groups(d) {
  const label = k => { const e = d.entrances[k]; return e.name || `Entrance ${k} (area ${hex(e.to)})`; };
  const shared = ks => ks.length > 2 ? `Shared by entrances ${ks[0]}–${ks[ks.length - 1]}` : `Shared: ${ks.map(label).join(' and ')}`;
  const of = id => { const ks = d.areas[id].place; return !ks.length ? 'Reached by no warp' : ks.length === 1 ? label(ks[0]) : shared(ks); };
  const key = id => { const ks = d.areas[id].place; return !ks.length ? 1e6 : ks.length === 1 ? ks[0] : 1e3 + ks[0] * 30 + ks.length; };
  const ids = d.areas.filter(a => !d.isSection(a.id)).map(a => a.id).sort((x, y) => key(x) - key(y) || x - y);
  return {of, order: [...new Set(ids.map(of))], ids};
}

const areaName = (d, id) => id === 'britannia' || d.isSection(id) ? 'Britannia' : d.areas[id].name ? `${d.areas[id].name} (area ${hex(id)})` : `Area ${hex(id)}`;
const mapOf = (d, id) => d.isSection(id) ? 'britannia' : `a${hex(id)}`;
// Where a warp puts you (FORMATS.md 6): a square of the destination, or of Britannia for the overworld.
function arrival(d, e) {
  const to = d.areas[e.value], map = mapOf(d, to.id), name = areaName(d, to.id);
  const where = d.isSection(to.id) ? 'outside, on its entrance' : e.land.same ? `on the same square, (${e.land.x}, ${e.land.y})` : `on square (${e.land.x}, ${e.land.y})`;
  return {text: `Leads to ${esc(name)}, ${where}.`, link: {label: `Go to ${name}`, map, focus: [e.land.x, e.land.y]}};
}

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
    const x = ox + e.x, y = oy + e.y, to = e.value;
    warps += ring(x, y, d.isSection(to) ? C.overworld : C.warp);
    features.push({name: e.entrance === undefined ? `Way to ${areaName(d, to)}` : `Entrance ${e.entrance}: ${d.entrances[e.entrance].name || `area ${hex(to)}`}`, x, y});
    at.set(`${x},${y}`, {e, a});
  }
  const svg = svgDoc(w, h, g('warps', warps) + g('grid', gridLines(w, h)));
  const cell = (x, y) => {
    const pt = parts.find(q => x >= q.ox && x < q.ox + q.a.width && y >= q.oy && y < q.oy + q.a.height);
    if (!pt) return null;
    const {a, ox, oy} = pt, v = a.bytes[(y - oy) * a.width + (x - ox)], wp = at.get(`${x},${y}`);
    if (wp) {
      const {text, link} = arrival(d, wp.e), ent = wp.e.entrance !== undefined;
      return {title: ent ? `Entrance ${wp.e.entrance}: ${d.entrances[wp.e.entrance].name || `area ${hex(wp.e.value)}`}` : `Way to ${areaName(d, wp.e.value)}`,
        body: p(text) + p(`<span class="muted">${ent ? `Overworld entrance ${wp.e.entrance} (FORMATS.md 6).` : `A warp, arrival ${wp.e.arrive} (FORMATS.md 3, 6).`} Square (${x - ox}, ${y - oy}).</span>`),
        links: [link]};
    }
    return {title: `Metatile ${hex(v)}`, body: p(`<span class="muted">${esc(areaName(d, a.id))}, square (${x - ox}, ${y - oy}).</span>`), links: []};
  };
  const nw = parts.reduce((s, q) => s + q.a.entries.filter(e => e.kind === 3).length, 0);
  const info = `<h3>${esc(title)}</h3>${extra}<p>${nw} ${parts[0].a.id === 'britannia' ? 'entrances' : 'warps'}.</p>` +
    `<p class="muted">People, monsters and objects are in the area records too, but their formats are not decoded yet.</p>`;
  const layers = [{id: 'warps', name: 'Warps', swatch: swatch(ring(0, 0, C.warp))}, {id: 'grid', name: 'Grid', swatch: gridSwatch, on: false}];
  return {title, subtitle: 'Ultima: Runes of Virtue II', width: w, height: h, native: 16, images: draw(d, parts, w, h), svg, cell, features, info, layers};
}

export default {
  id: 'rov2', title: 'Ultima: Runes of Virtue II', version: 'Game Boy (USA)', params: [], defaultMap: 'britannia',
  maps() {   // synchronous: the full list once render() has loaded the data
    const d = loaded, list = [{id: 'britannia', name: 'Britannia (the overworld)', group: 'Britannia'}];
    if (!d) return list;
    const by = new Map(d.groups.order.map(k => [k, []]));
    for (const id of d.groups.ids) { const a = d.areas[id]; by.get(d.groups.of(id)).push({id: `a${hex(id)}`, name: `${a.name || `Area ${hex(id)}`} (${a.width}×${a.height})`, group: d.groups.of(id)}); }
    for (const v of by.values()) list.push(...v);
    return list;
  },
  async render(mapId) {
    const d = await load();
    if (mapId === 'britannia') {
      const b = d.britannia ||= britannia(d);
      return renderParts(d, [{a: b, ox: 0, oy: 0}], b.width, b.height, 'Britannia',
        p('Nine areas (00–08), each 32 × 32, three a row; neighbours overlap by 9 squares and the map wraps around: walking off the east edge brings you back in the west. The rings are the 24 entrances to towns, castles and dungeons.'));
    }
    const id = parseInt(mapId.replace(/^a/, ''), 16), a = d.areas[id] || d.areas[0x5E];
    if (d.isSection(a.id)) return this.render('britannia');
    return renderParts(d, [{a, ox: 0, oy: 0}], a.width, a.height, areaName(d, a.id), '');
  },
};
