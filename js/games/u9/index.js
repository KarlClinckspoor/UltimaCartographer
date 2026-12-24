// Ultima IX: Ascension, top down: every map as the U9 editor's export has it (u9viewer/data, u9viewer/EXPORT.md). The
// pictures are drawn from that export by u9viewer/tools/make-pictures.mjs; objects.json and links.json give what a
// click shows and the ways to other maps. Squares are the game's terrain points with north up: square (x, y) is the
// point at x and row height - 1 - y. Each place can also be opened in the 3D viewer (u9viewer/).
import {esc, g, svgDoc, swatch, path, gridSwatch, image, json} from '../../lib/draw.js';

const DATA = new URL('../../../u9viewer/data/', import.meta.url);
const HINT = 'run u9 export-web, then node u9viewer/tools/make-pictures.mjs (u9viewer/EXPORT.md)';
const C = {way: '#f2b33d', arrive: '#5ec8e8'};
const GRID = 16;   // points between grid lines, the game's terrain tiles
const cap = s => String(s).replace(/^\w/, c => c.toUpperCase());

let man = null, loading = null;
const load = () => loading ||= Promise.all([json(new URL('manifest.json', DATA), HINT), json(new URL('pictures.json', DATA), HINT)])
  .then(([m, pictures]) => (man = {maps: m.maps, pictures, byId: new Map(m.maps.map(q => [q.id, q]))}));
const linksOf = (cache => id => { if (!cache.has(id)) cache.set(id, json(new URL(`maps/${id}/links.json`, DATA))); return cache.get(id); })(new Map());
const nameOf = id => man?.byId.get(id)?.name || `Map ${id}`;

// the ways from every map the game can take you to that end on this one: [{from, x, row}]
async function arrivals(id) {
  const all = await Promise.all(man.maps.filter(m => m.reached).map(async m => (await linksOf(m.id)).filter(l => l.toMap === id && l.toX != null).map(l => ({from: m.id, x: l.toX, row: l.toRow}))));
  return all.flat();
}

export default {
  id: 'u9', title: 'Ultima IX: Ascension', version: 'PC/GOG version. Maps and objects as they are at the start of a new game.',
  params: [], transient: [], defaultMap: 'M9',
  maps() {
    const list = [{id: '3d', name: 'Open in 3D', href: 'u9viewer/', title: 'Fly through the maps in 3D'}];
    if (!man) return [...list, {id: 'M9', name: 'Britannia', group: 'The world'}];
    const group = (name, ms) => { for (const m of ms) list.push({id: `M${m.id}`, name: nameOf(m.id), title: `${nameOf(m.id)} (map ${m.id})`, group: name}); };
    group('The world', man.maps.filter(m => m.id === 9));
    group('Dungeons and other places', man.maps.filter(m => m.reached && m.id !== 9));
    group('Left-over and test maps', man.maps.filter(m => !m.reached));
    return list;
  },
  async render(mapId) {
    await load();
    const id = +String(mapId).replace(/^M/, ''), m = man.byId.get(id), pic = man.pictures[id];
    if (!m || !pic) throw new Error(`There’s no map called ${mapId}.`);
    const W = m.width, H = m.height, at = n => new URL(`maps/${id}/${n}.webp`, DATA);
    const [objects, links, arrive, whole] = await Promise.all([json(new URL(`maps/${id}/objects.json`, DATA)), linksOf(id), arrivals(id), image(at('map'))]);
    const square = (x, row) => [Math.max(0, Math.min(W - 1, Math.floor(x))), Math.max(0, Math.min(H - 1, H - 1 - Math.floor(row)))];
    const key = (x, y) => y * W + x, group = (list, where) => { const by = new Map(); for (const q of list) { const k = key(...where(q)); if (!by.has(k)) by.set(k, []); by.get(k).push(q); } return by; };
    const ways = links.filter(l => objects[l.object]), wayFrom = l => square(objects[l.object].x, objects[l.object].row);
    const wayAt = group(ways, wayFrom), arriveAt = group(arrive, a => square(a.x, a.row));
    const leads = new Set(ways.map(l => l.object));
    // what a click lists: what the game shows, and what leads somewhere
    const onSquare = group(objects.filter((o, i) => o.drawn || leads.has(i)), o => square(o.x, o.row));

    const r = Math.max(.4, W / 1100), dot = (x, y, extra) => `<circle cx="${x + .5}" cy="${y + .5}" ${extra}/>`;
    const wayDot = `r="${r}" fill="${C.way}" stroke="#111" stroke-width="${r / 4}"`, ring = `r="${r * 1.4}" fill="none" stroke="${C.arrive}" stroke-width="${r / 3}"`;
    const squares = by => [...by.keys()].map(k => [k % W, Math.floor(k / W)]);
    let grid = '';
    for (let x = GRID; x < W; x += GRID) grid += `M${x} 0V${H}`;
    for (let y = GRID; y < H; y += GRID) grid += `M0 ${y}H${W}`;
    const svg = svgDoc(W, H, g('grid', path(grid, '#ffffff', W / 4000, 'opacity=".35"')) + g('arrive', squares(arriveAt).map(([x, y]) => dot(x, y, ring)).join('')) + g('ways', squares(wayAt).map(([x, y]) => dot(x, y, wayDot)).join('')));

    // the whole picture, or closer in the blocks in full detail that the drawn part needs
    const blocks = new Map(), block = (c, q) => { const k = `map-${c}-${q}`; if (!blocks.has(k)) blocks.set(k, image(at(k)).catch(e => { blocks.delete(k); throw e; })); return blocks.get(k); };
    async function draw(canvas, x0, y0, span, off) {
      const ctx = canvas.getContext('2d'), s = canvas.width / span, parts = [];
      if (!off.has('map')) {
        if (!pic.detail || s <= pic.whole) parts.push([whole, 0, 0, W, H]);
        else {
          const side = pic.block / pic.detail;   // points a block
          for (let q = Math.max(0, Math.floor(y0 / side)); q * side < Math.min(H, y0 + span); q++)
            for (let c = Math.max(0, Math.floor(x0 / side)); c * side < Math.min(W, x0 + span); c++) parts.push([block(c, q), c * side, q * side]);
        }
      }
      const ready = await Promise.all(parts.map(async ([img, ...rest]) => [await img, ...rest]));
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = 'high';
      for (const [img, x, y, w = img.width / pic.detail, h = img.height / pic.detail] of ready) ctx.drawImage(img, (x - x0) * s, (y - y0) * s, w * s, h * s);
    }

    // the 3D viewer, a little south of a place and above it, looking down at it
    const viewer = (x, row, height) => `u9viewer/#map=${id}&x=${x.toFixed(1)}${height == null ? '' : `&y=${(height / 32 + 6).toFixed(1)}`}&z=${(row - 7).toFixed(1)}&yaw=0&pitch=-0.6`;
    const title = o => o.name ? cap(o.name) : `Object of type ${o.type}`;
    const cell = (x, y) => {
      const list = onSquare.get(key(x, y)) || [], out = wayAt.get(key(x, y)) || [], from = [...new Set((arriveAt.get(key(x, y)) || []).map(a => a.from))];
      const seen = new Set(), go = [];
      for (const l of out) {
        const k = `${l.toMap}:${l.toX}:${l.toRow}`, to = man.byId.get(l.toMap);
        if (seen.has(k) || !to) continue;
        seen.add(k);
        go.push({label: l.toMap === id ? 'Where it leads' : `To ${nameOf(l.toMap)}`, map: `M${l.toMap}`, ...(l.toX != null ? {focus: [Math.floor(l.toX), to.height - 1 - Math.floor(l.toRow)]} : {})});
      }
      for (const f of from) if (f !== id) go.push({label: `Back to ${nameOf(f)}`, map: `M${f}`});
      const counts = new Map();
      for (const o of list) counts.set(title(o), (counts.get(title(o)) || 0) + 1);
      const names = [...counts].sort((a, b) => a[0].startsWith('Object of') - b[0].startsWith('Object of')), top = list.reduce((a, o) => Math.max(a, o.height), -Infinity);
      const body = (names.length ? `<ul>${names.slice(0, 14).map(([n, c]) => `<li>${esc(n)}${c > 1 ? ` × ${c}` : ''}</li>`).join('')}</ul>${names.length > 14 ? `<p class="muted">…and ${names.length - 14} more.</p>` : ''}` : '') +
        (from.length ? `<p>Arrive here from ${esc(from.map(f => f === id ? 'elsewhere on this map' : nameOf(f)).join(', '))}.</p>` : '') +
        `<p><a href="${viewer(x + .5, H - y - .5, list.length ? top : null)}" target="_blank">Open here in 3D</a></p>`;
      return {title: go.length && out.length ? 'A way out' : names.length ? names[0][0] : 'No objects here', body, links: go};
    };

    const features = objects.filter(o => o.name && o.drawn).map(o => { const [x, y] = square(o.x, o.row); return {name: cap(o.name), x, y, detail: ''}; });
    for (const [k, ls] of wayAt) for (const to of new Set(ls.map(l => l.toMap))) if (to !== id) features.unshift({name: `Way to ${nameOf(to)}`, x: k % W, y: Math.floor(k / W), detail: 'way'});
    return {
      title: nameOf(id), subtitle: 'Ultima IX: Ascension', width: W, height: H, native: pic.detail || pic.whole, svg, draw, cell, features, wrap: m.wraps,
      info: `<h3>${esc(nameOf(id))}</h3>
        <p>${W} × ${H} squares, seen from above with north up, and its ${m.objects.toLocaleString('en')} objects.${m.underground ? ' Ceilings are left out so the rooms show; where floors lie one over another, you see the highest.' : ''}</p>
        ${m.reached ? '' : '<p>No way leads here from Britannia: the game’s files have this map, but it looks like a left-over or a test.</p>'}
        <p>Amber dots are ways to other places: click one to follow it. Blue rings are where they arrive.</p>
        <p><a href="u9viewer/#map=${id}" target="_blank">Open this map in 3D</a></p>`,
      layers: [
        {id: 'map', name: 'Map'},
        {id: 'ways', name: 'Ways to other places', swatch: swatch(`<circle cx=".5" cy=".5" r=".3" fill="${C.way}" stroke="#111" stroke-width=".08"/>`)},
        {id: 'arrive', name: 'Arrivals', swatch: swatch(`<circle cx=".5" cy=".5" r=".3" fill="none" stroke="${C.arrive}" stroke-width=".12"/>`)},
        {id: 'grid', name: `Grid, every ${GRID} squares`, swatch: gridSwatch, on: false},
      ],
    };
  },
};
