// Ultima IX: Ascension, top down: every map as the U9 editor's export has it (u9viewer/data, u9viewer/EXPORT.md). The
// pictures are drawn from that export by u9viewer/tools/make-pictures.mjs; objects.json and links.json give what a
// click shows and the ways to other maps. Squares are the game's terrain points with north up: square (x, y) is the
// point at x and row height - 1 - y. Each place can also be opened in the 3D viewer (u9viewer/).
import {esc, f, g, svgDoc, swatch, path, label, gridSwatch, image, json} from '../../lib/draw.js';
import {LAYERS as HIDDEN, layerOf, describe, describeArea} from '../../../u9viewer/hidden.js';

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
    // what the game keeps out of sight: a diamond each, the reach of zones and sensors, and the areas that fill themselves
    const marks = Object.fromEntries(HIDDEN.map(l => [l.id, []])), sizes = {spawns: r * 1.3, zones: r * .8, things: r * .4, markers: r * .45};
    objects.forEach((o, i) => { const l = layerOf(o); if (l) marks[l].push({o, i, x: o.x, y: H - o.row}); });
    const box = ([x0, r0, x1, r1]) => `M${f(x0)} ${f(H - r1)}H${f(x1)}V${f(H - r0)}H${f(x0)}z`, circle = (x, y, q) => `M${f(x - q)} ${f(y)}a${f(q)} ${f(q)} 0 1 0 ${f(q * 2)} 0a${f(q)} ${f(q)} 0 1 0 ${f(-q * 2)} 0`;
    const reach = marks.zones.map(({o, x, y}) => o.box ? box([o.x - o.box[0] / 2, o.row - o.box[1] / 2, o.x + o.box[0] / 2, o.row + o.box[1] / 2]) : circle(x, y, o.near) + (o.far ? circle(x, y, o.far) : '')).join('');
    const hiddenSvg = HIDDEN.map(({id: l, color}) => g(l,
      (l === 'zones' ? path(reach, color, r / 6, `fill="${color}" fill-opacity=".12"`) : '') +
      (l === 'spawns' ? m.areas.map(a => path(a.boxes.map(box).join(''), color, r / 4, `fill="${color}" fill-opacity=".12" stroke-dasharray="${f(r)} ${f(r * .7)}"`) +
        label((a.boxes[0][0] + a.boxes[0][2]) / 2, H - a.boxes[0][3] - .4, describeArea(a).title.replace(/^.*?: /, ''), 1.5, '#ffb0a0')).join('') : '') +
      path(marks[l].map(({x, y}) => { const q = sizes[l]; return `M${f(x)} ${f(y - q)}L${f(x + q)} ${f(y)}L${f(x)} ${f(y + q)}L${f(x - q)} ${f(y)}z`; }).join(''), '#111', r / 4, `fill="${color}" paint-order="stroke"`))).reverse().join('');
    // those of the layers switched on under a point: the marks it touches, then the zones and areas around it
    const hiddenAt = ([x, y], off) => {
      const on = HIDDEN.filter(l => !off.has(l.id)).map(l => l.id), square = q => Math.floor(q.x) === Math.floor(x) && Math.floor(q.y) === Math.floor(y);
      const list = on.flatMap(l => marks[l].filter(q => square(q) || Math.abs(q.x - x) + Math.abs(q.y - y) <= sizes[l])).map(q => q.o);
      if (on.includes('zones')) for (const {o} of marks.zones) if (!list.includes(o) && (o.box ? Math.abs(o.x - x) <= o.box[0] / 2 && Math.abs(H - o.row - y) <= o.box[1] / 2 : Math.hypot(o.x - x, H - o.row - y) <= o.near)) list.push(o);
      return [...list.map(describe), ...(on.includes('spawns') ? m.areas.filter(a => a.boxes.some(b => x >= b[0] && x <= b[2] && H - y >= b[1] && H - y <= b[3])).map(describeArea) : [])];
    };

    let grid = '';
    for (let x = GRID; x < W; x += GRID) grid += `M${x} 0V${H}`;
    for (let y = GRID; y < H; y += GRID) grid += `M0 ${y}H${W}`;
    const svg = svgDoc(W, H, g('grid', path(grid, '#ffffff', W / 4000, 'opacity=".35"')) + hiddenSvg + g('arrive', squares(arriveAt).map(([x, y]) => dot(x, y, ring)).join('')) + g('ways', squares(wayAt).map(([x, y]) => dot(x, y, wayDot)).join('')));

    // the whole picture, or closer in the blocks in full detail that the drawn part needs
    const blocks = new Map(), KEEP = 96;   // the blocks used last: each takes some megabytes once drawn
    const block = (scale, c, q) => {
      const k = `map-${scale}-${c}-${q}`, had = blocks.get(k) || image(at(k)).catch(e => { blocks.delete(k); throw e; });
      blocks.delete(k); blocks.set(k, had);
      if (blocks.size > KEEP) blocks.delete(blocks.keys().next().value);
      return had;
    };
    async function draw(canvas, x0, y0, span, off) {
      const ctx = canvas.getContext('2d'), s = canvas.width / span, parts = [];
      if (!off.has('map')) {
        const scale = pic.levels?.find(l => l >= s) || pic.levels?.at(-1);
        if (!scale || s <= pic.whole) parts.push([whole, 0, 0, W, H]);
        else {
          const side = pic.block / scale;   // points a block
          for (let q = Math.max(0, Math.floor(y0 / side)); q * side < Math.min(H, y0 + span); q++)
            for (let c = Math.max(0, Math.floor(x0 / side)); c * side < Math.min(W, x0 + span); c++) parts.push([block(scale, c, q), c * side, q * side, scale]);
        }
      }
      const ready = await Promise.all(parts.map(async ([from, x, y, w, h]) => { const img = await from; return h ? [img, x, y, w, h] : [img, x, y, img.width / w, img.height / w]; }));   // w: the block's pixels a square
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = 'high';
      for (const [img, x, y, w, h] of ready) ctx.drawImage(img, (x - x0) * s, (y - y0) * s, w * s, h * s);
    }

    // the 3D viewer, a little south of a place and above it, looking down at it
    const viewer = (x, row, height, off) => {
      const show = HIDDEN.filter(l => !off.has(l.id)).map(l => l.id).join();
      return `u9viewer/#map=${id}&x=${x.toFixed(1)}${height == null ? '' : `&y=${(height / 32 + 6).toFixed(1)}`}&z=${(row - 7).toFixed(1)}&yaw=0&pitch=-0.6${show && `&show=${show}`}`;
    };
    const title = o => o.name ? cap(o.name) : `Object of type ${o.type}`;
    const cell = (x, y, at, off = new Set()) => {
      const secret = new Map();   // the same words once, with a count
      for (const {title, text} of hiddenAt(at || [x + .5, y + .5], off)) { const k = `<b>${esc(title)}</b>#. ${esc(text)}`; secret.set(k, (secret.get(k) || 0) + 1); }
      const secrets = [...secret].map(([k, n]) => k.replace('#', n > 1 ? ` × ${n}` : ''));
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
        secrets.slice(0, 8).map(s => `<p>${s}</p>`).join('') + (secrets.length > 8 ? `<p class="muted">…and ${secrets.length - 8} more hidden here.</p>` : '') +
        (from.length ? `<p>Arrive here from ${esc(from.map(f => f === id ? 'elsewhere on this map' : nameOf(f)).join(', '))}.</p>` : '') +
        `<p><a href="${viewer(x + .5, H - y - .5, list.length ? top : null, off)}" target="_blank">Open here in 3D</a></p>`;
      return {title: go.length && out.length ? 'A way out' : names.length ? names[0][0] : secrets.length ? 'Out of sight' : 'No objects here', body, links: go};
    };

    const features = objects.filter(o => o.name && o.drawn).map(o => { const [x, y] = square(o.x, o.row); return {name: cap(o.name), x, y, detail: ''}; });
    for (const [k, ls] of wayAt) for (const to of new Set(ls.map(l => l.toMap))) if (to !== id) features.unshift({name: `Way to ${nameOf(to)}`, x: k % W, y: Math.floor(k / W), detail: 'way'});
    for (const {o, x, y} of marks.spawns) features.push({name: describe(o).title, x: Math.floor(x), y: Math.floor(y), detail: 'hidden'});
    for (const a of m.areas) features.push({name: describeArea(a).title, x: Math.floor((a.boxes[0][0] + a.boxes[0][2]) / 2), y: Math.floor(H - (a.boxes[0][1] + a.boxes[0][3]) / 2), detail: 'hidden'});
    return {
      title: nameOf(id), subtitle: 'Ultima IX: Ascension', width: W, height: H, native: pic.levels?.at(-1) || pic.whole, svg, draw, cell, features, wrap: m.wraps,
      info: `<h3>${esc(nameOf(id))}</h3>
        <p>${W} × ${H} squares, seen from above with north up, and its ${m.objects.toLocaleString('en')} objects.${m.underground ? ' Ceilings are left out so the rooms show; where floors lie one over another, you see the highest.' : ''}</p>
        ${m.reached ? '' : '<p>No way leads here from Britannia: the game’s files have this map, but it looks like a left-over or a test.</p>'}
        <p>Amber dots are ways to other places: click one to follow it. Blue rings are where they arrive.</p>
        <p>What the game keeps out of sight has layers of its own, off at first: ${HIDDEN.map(l => `${marks[l.id].length.toLocaleString('en')} ${l.name.toLowerCase()}`).join('; ')}${m.areas.length ? `; and ${m.areas.length} areas where creatures appear, with the generators` : ''}.</p>
        <p><a href="u9viewer/#map=${id}" target="_blank">Open this map in 3D</a></p>`,
      layers: [
        {id: 'map', name: 'Map'},
        {id: 'ways', name: 'Ways to other places', swatch: swatch(`<circle cx=".5" cy=".5" r=".3" fill="${C.way}" stroke="#111" stroke-width=".08"/>`)},
        {id: 'arrive', name: 'Arrivals', swatch: swatch(`<circle cx=".5" cy=".5" r=".3" fill="none" stroke="${C.arrive}" stroke-width=".12"/>`)},
        ...HIDDEN.map(l => ({id: l.id, name: l.name, swatch: swatch(`<path d="M.5 .12L.88 .5L.5 .88L.12 .5z" fill="${l.color}" stroke="#111" stroke-width=".06"/>`), on: false})),
        {id: 'grid', name: `Grid, every ${GRID} squares`, swatch: gridSwatch, on: false},
      ],
    };
  },
};
