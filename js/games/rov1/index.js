// Ultima: Runes of Virtue (Game Boy, 1991): every area of both area sets and the two-player game, from the ROM
// (extracted to data/rov1 by tools/extract-rov1.mjs). Formats: rov1_decompiled/docs/FORMATS.md (sections below).
import {esc, g, svgDoc, swatch, ring, label, placeLabels, gridLines, gridSwatch, p, canvas, image, json} from '../../lib/draw.js';

const DATA = new URL('../../../data/rov1/', import.meta.url);
const hex = n => n.toString(16).toUpperCase().padStart(2, '0');
const C = {warp: '#6cc5d9', person: '#8cc6e0', monster: '#e57a7a', trigger: '#b48cff', price: '#f0c419', name: '#f4efe0', set: '#e0b354'};

// Britannia is four areas in a T, joined by single-cell warps on matching edges (FORMATS.md 7): one 48 x 32 map.
const OVERWORLD = [['0-05', 0, 0], ['0-02', 16, 0], ['0-03', 32, 0], ['0-04', 16, 16]];
// The order of the place groups in the map list; the rest follow in the order they first appear.
const ORDER = ['Britannia', "Lord British's Castle", 'The Cavern of Hatred', 'The Cavern of Deceit', 'The Cavern of Cowardice',
  'The Cavern of Selfishness', 'The Cavern of Injustice', 'The Cavern of Dishonor', 'The Cavern of Pride', 'The Great Stygian Abyss'];

// Creature templates (FORMATS.md 4; slot bytes 7-13 = template bytes 2-8, rov1_decompiled names/notes-b4.md): byte 3
// hit points, byte 4 the AI type (bit 7: it sets off trigger squares it walks onto; $FF: none, stands still).
// Names by eye from the sprites (creature sheet frame, sprite & $3F; $E4 is the people sheet's frame $24, drawn large),
// after rov1_decompiled names/notes-b7.md.
const CREATURES = {0x00: 'serpent head', 0x02: 'gargoyle', 0x04: 'ghost', 0x06: 'dragon head', 0x08: 'wisp', 0x0A: 'bat', 0x0C: 'slime',
  0x0E: 'imp', 0x10: 'serpent body', 0x12: 'serpent tail', 0x14: 'rat', 0x15: 'rat', 0x16: 'spider', 0x18: 'mimic', 0x1A: 'skeleton', 0x20: 'boulder',
  0x22: 'orc', 0x29: 'cobra', 0x2A: 'squid', 0x2D: 'worm', 0x2F: 'fiend', 0x30: 'bomb', 0x33: 'centipede', 0x34: 'ape', 0x3C: 'dragon body', 0x3E: 'dragon tail'};
const creatureName = s => s === 0xE4 ? 'vampire' : s & 0x40 ? null : CREATURES[s & 0x3F] ?? CREATURES[s & 0x3E] ?? null;
// What each AI type does (the handlers of 2:$65BB, rov1_decompiled names/notes-b7.md 2)
const AI = {0x00: 'Walks at random and bites now and then; crosses water.', 0x01: 'Patrols, turning when boxed in, and shoots in line.',
  0x02: 'Now and then blinks to a random square; otherwise shoots in line and walks.', 0x03: 'Steals an item or up to 4 coins, then runs away.',
  0x04: 'Chases and bites now and then.', 0x05: 'Dodges missiles and shoots in line; flees when badly hurt.', 0x06: 'Splits in two when hurt; chases and bites.',
  0x07: 'Never moves; shoots in line.', 0x08: 'Spins webs; chases and bites.', 0x09: 'Chases; bites, then backs off.',
  0x0A: 'Looks like a chest until someone comes next to it, then attacks.', 0x0B: 'Patrols and shoots.', 0x0C: 'Patrols and shoots.',
  0x0D: 'Chases; shoots from close by.', 0x0E: 'Chases; shoots when within 2 squares.', 0x0F: 'Never moves; shoots in line. The head of a creature whose body parts die with it.',
  0x10: 'A body part: it dies when its head is gone.', 0x11: 'Chases, shooting at random.', 0x12: 'Never moves; shoots in line at any range.', 0x13: 'Chases; shoots from close by.',
  0x14: 'Rolls only along floor of graphic $40, hurting whoever it hits.', 0x15: 'Stays in water; chases and shoots from close by.', 0x16: 'Stays in water; chases and bites.',
  0x17: 'Walks at random and shoots.', 0x18: 'Wanders and chases; bites now and then.', 0x19: 'Wanders and chases; bites now and then.', 0x1A: 'Chases; bites now and then.',
  0x1B: 'Bursts into flame and is gone.', 0x1C: 'Dodges missiles and shoots in line; flees when badly hurt.', 0x1D: 'Stays in water; shoots and chases unless its hit points are 127.'};
const aiText = t => t === 0xFF || t === 0x7F ? 'Stands still.' : (AI[t & 0x7F] ?? ((t & 0x7F) <= 0x27 ? 'Only moves when something sets it moving.' : `AI type ${hex(t & 0x7F)}.`)) + (t & 0x80 ? ' Sets off trigger squares it walks onto.' : '');
const creatureText = o => `${o.template[3]} ${o.template[3] === 1 ? "hit point" : "hit points"}. ${aiText(o.template[4])}`;
const Cap = s => s[0].toUpperCase() + s.slice(1);

let loaded = null, loading = null;
const load = () => loading ||= (async () => {
  const [d, tiles, sprites, font] = await Promise.all([json(new URL('rov1.json', DATA), 'run tools/extract-rov1.mjs'),
    image(new URL('tiles.png', DATA)), image(new URL('sprites.png', DATA)), image(new URL('font.png', DATA))]);
  Object.assign(d, {tiles, sprites, fontImg: font, byId: {}});   // d.font: the character list (JSON)
  for (const a of d.areas) { a.bytes = Uint8Array.from(a.cells.match(/../g), b => parseInt(b, 16)); d.byId[a.id] = a; }
  loaded = d;
  return d;
})();

const areaId = (set, area) => `${set}-${area.toString(16).padStart(2, '0')}`;
// an area of length 0 shares the next area's data (FORMATS.md 1)
const shown = (d, a) => { while (a.alias) a = d.byId[areaId(a.set, a.area + 1)]; return a; };
// where an area sits on the site: its own map, or its part of Britannia
function placeOf(id) {
  const o = OVERWORLD.find(r => r[0] === id);
  return o ? {map: 'britannia', ox: o[1], oy: o[2]} : {map: `a${id}`, ox: 0, oy: 0};
}
const areaName = a => a.set === 2 ? `Two-player game, area ${hex(a.area)}` : `${a.place || 'Area'}${a.part ? `: ${a.part}` : ''}`;

// ---------- pictures ----------
// graphic g (bits 0-5 of a cell) -> its picture in tiles.png: the surface atlas for graphics in the remap list in a
// surface area (FORMATS.md 3)
const tileOf = (d, a, v) => { const gr = v & 0x3F, i = a.surface ? d.surfaceRemap.indexOf(gr) : -1; return i >= 0 ? 64 + i : gr; };
// sprite byte -> frame in sprites.png: bit 6 = the people sheet (after the 64 creature frames), frame = bits 0-5 (FORMATS.md 4)
const frameOf = s => (s & 0x40 ? 64 : 0) + (s & 0x3F);
const blit16 = (ctx, sheet, n, x, y) => ctx.drawImage(sheet, (n % 16) * 16, Math.floor(n / 16) * 16, 16, 16, x * 16, y * 16, 16, 16);
const pics = new Map();
function picture(sheet, n, key) {
  if (!pics.has(key)) { const c = canvas(48, 48), x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(sheet, (n % 16) * 16, Math.floor(n / 16) * 16, 16, 16, 0, 0, 48, 48); pics.set(key, c.toDataURL()); }
  return `<img src="${pics.get(key)}" width="48" height="48" style="image-rendering:pixelated;float:right;margin:0 0 .3em .6em;background:#fff">`;
}

// A label in the game's own letters (font.png, FORMATS.md 8): lit pixels in colour with a black outline, at the
// map's own pixel size (a letter is half a square). For placeLabels: {w, h, svg(x, y)}. Characters without a glyph are skipped, as the game can't print them.
function fontLabel(d, text, color) {
  if (!d.fontPx) { const c = canvas(d.fontImg.width, d.fontImg.height), x = c.getContext('2d'); x.drawImage(d.fontImg, 0, 0); d.fontPx = x.getImageData(0, 0, c.width, c.height).data; }
  const codes = [...text].map(ch => ch === "'" ? 0x7C : ch.charCodeAt(0)).filter(c => d.font.glyphs.includes(String.fromCharCode(c)) || c === 0x7C);
  const W = codes.length * 8 + 2, H = 10, c = canvas(W, H), x = c.getContext('2d'), lit = [], sw = d.fontImg.width;
  codes.forEach((code, i) => {
    const sx = (code - 0x20) % 16 * 8, sy = Math.floor((code - 0x20) / 16) * 8;
    for (let yy = 0; yy < 8; yy++) for (let xx = 0; xx < 8; xx++) if (d.fontPx[((sy + yy) * sw + sx + xx) * 4 + 3]) lit.push([1 + i * 8 + xx, 1 + yy]);
  });
  x.fillStyle = '#000'; for (const [a, b] of lit) x.fillRect(a - 1, b - 1, 3, 3);
  x.fillStyle = color; for (const [a, b] of lit) x.fillRect(a, b, 1, 1);
  const k = .5 / 8, url = c.toDataURL();
  return {w: W * k, h: H * k, svg: (bx, by) => `<image href="${url}" x="${+bx.toFixed(3)}" y="${+by.toFixed(3)}" width="${+(W * k).toFixed(3)}" height="${+(H * k).toFixed(3)}" style="image-rendering:pixelated"/>`};
}

// ---------- one area or Britannia ----------
function draw(d, parts, w, h) {
  const base = canvas(w * 16, h * 16), placed = canvas(w * 16, h * 16), mons = canvas(w * 16, h * 16), ppl = canvas(w * 16, h * 16);
  const [bx, px, mx, qx] = [base, placed, mons, ppl].map(c => { const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return x; });
  bx.fillStyle = '#20231d'; bx.fillRect(0, 0, w * 16, h * 16);
  for (const {a, ox, oy} of parts) {
    for (let i = 0; i < 256; i++) blit16(bx, d.tiles, tileOf(d, a, a.bytes[i]), ox + (i & 15), oy + (i >> 4));
    for (const o of a.objects) {
      if (o.cell === 0xFF) continue;   // placed on a random free cell when the area loads
      const x = ox + (o.cell & 15), y = oy + (o.cell >> 4);
      if (o.kind === 'tile') blit16(px, d.tiles, tileOf(d, a, o.graphic), x, y);
      else if (o.kind === 'creature') blit16(mx, d.sprites, frameOf(o.sprite), x, y);
      else if (o.kind === 'person') blit16(qx, d.sprites, frameOf(o.sprite), x, y);
    }
  }
  return [{src: base.toDataURL()}, {src: placed.toDataURL(), layer: 'tiles'}, {src: mons.toDataURL(), layer: 'monsters'}, {src: ppl.toDataURL(), layer: 'people'}];
}

// the cell where a warp from area `from` into area `to` leaves the player: on to's warp back, if it has one
function arrival(d, from, to) {
  const back = to.warps.find(w => w.area === from.area && w.set === from.set);
  return back ? back.cell : null;
}
function warpLink(d, a, w) {
  const to = d.byId[areaId(w.set, w.area)];
  if (!to) return null;
  const pl = placeOf(to.id), c = arrival(d, a, shown(d, to));
  return {to, label: `Go to ${areaName(to)}`, map: pl.map, focus: c === null ? [pl.ox + 8, pl.oy + 8] : [pl.ox + (c & 15), pl.oy + (c >> 4)]};
}

// the text a person or sign shows standing on `cell` (0:$12A4: the first string keyed with the cell or $FF), the
// progress messages after a header with control $04 (Lord British: one per rune recovered), and the rest of the record
function talkHtml(d, talk, cell) {
  const t = d.talk[talk];
  if (!t || t.unused) return p(`Talk record ${hex(talk)} is unused.`);
  const k = t.entries.findIndex(e => e.key === cell || e.key === 0xFF);
  const para = s => esc(s).replace(/\n/g, '<br>');
  let html = '';
  if (k >= 0) {
    html += `<p class="talk">“${para(t.entries[k].text)}”</p>`;
    if (t.entries[k].progress) {
      const more = [];
      for (let i = k + 1; i < t.entries.length && t.entries[i].key === null; i++) more.push(t.entries[i].text);
      if (more.length) html += `<details><summary>${more.length} more messages, chosen by the game (runes recovered, or a two-player game)</summary>${more.map(s => `<p>“${para(s)}”</p>`).join('')}</details>`;
    }
  } else html += p('<span class="muted">Nothing keyed to this square in the record.</span>');
  const others = t.entries.filter((e, i) => i !== k && e.key !== null && e.key !== cell);
  if (others.length) html += `<details><summary>The record's ${others.length} other lines (for other squares)</summary>${others.map(e => `<p>“${para(e.text)}”</p>`).join('')}</details>`;
  return html;
}

const changeText = (d, a, ch) => ch.do === 'replace'
  ? `every square showing graphic ${hex(ch.from)} turns into graphic ${hex(ch.to)}`
  : `${ch.kind === 'tile' ? 'a placed tile' : ch.kind === 'person' ? `${d.talk[ch.talk]?.name || 'a person'}` : ch.kind === 'price' ? 'a price' : creatureName(ch.sprite) ? `a ${creatureName(ch.sprite)}` : `a monster (sprite ${hex(ch.sprite)})`} appears ${ch.cell === 0xFF ? 'on a random square' : `at (${ch.cell & 15}, ${ch.cell >> 4})`}`;

function renderParts(d, parts, w, h, title, subtitle, extraInfo = '') {
  let warps = '', triggers = '', monsters = '', people = '';
  const labels = [], prices = [], features = [];
  for (const {a, ox, oy} of parts) {
    for (const wp of a.warps) {
      const x = ox + (wp.cell & 15), y = oy + (wp.cell >> 4), l = warpLink(d, a, wp);
      // the overworld's own seams are drawn as one map: no ring there
      if (l && l.map === 'britannia' && parts.length > 1 && parts.some(q => q.a.id === l.to.id)) continue;
      warps += ring(x, y, wp.set !== a.set ? C.set : C.warp);
      if (l) features.push({name: `Way to ${areaName(l.to)}`, x, y});
    }
    const keys = new Set(a.triggers.map(t => t.key));
    for (let i = 0; i < 256; i++) if (keys.has(a.bytes[i])) triggers += ring(ox + (i & 15), oy + (i >> 4), C.trigger, '.12 .08', .07);
    for (const o of a.objects) {
      if (o.cell === 0xFF) continue;
      const x = ox + (o.cell & 15), y = oy + (o.cell >> 4);
      if (o.kind === 'person') {
        const name = d.talk[o.talk]?.name || 'Someone';
        labels.push({x, y, text: name, size: .7, color: C.name, glyphs: fontLabel(d, name, C.name)});
        features.push({name, x, y, detail: areaName(a)});
        people += ring(x, y, C.person, '', .06);
      } else if (o.kind === 'creature') {
        monsters += o.count > 1 ? label(x + .85, y + .95, `×${o.count}`, .38, C.monster, 'end') : '';
        if (creatureName(o.sprite)) features.push({name: `${Cap(creatureName(o.sprite))}${o.count > 1 ? ` ×${o.count}` : ''}`, x, y, detail: areaName(a)});
      }
      else if (o.kind === 'price') prices.push({x, y, text: String(o.price), size: .7, color: C.price, first: 'above', glyphs: fontLabel(d, String(o.price), C.price)});
    }
  }
  const placed = placeLabels([...labels, ...prices].map(it => ({...it, bounds: [w, h]})));
  const svg = svgDoc(w, h, g('warps', warps) + g('triggers', triggers) + g('monsters', monsters) + g('people', people) +
    g('names', placed.slice(0, labels.length).join('')) + g('prices', placed.slice(labels.length).join('')) + g('grid', gridLines(w, h)));

  const cell = (x, y) => {
    const pt = parts.find(q => x >= q.ox && x < q.ox + 16 && y >= q.oy && y < q.oy + 16);
    if (!pt) return null;
    const {a, ox, oy} = pt, c = (y - oy) * 16 + (x - ox), here = a.objects.filter(o => o.cell === c), v = a.bytes[c];
    const links = [];
    let title = `Graphic ${hex(v & 0x3F)}`, body = '';
    for (const wp of a.warps.filter(q => q.cell === c)) {
      const l = warpLink(d, a, wp);
      if (!l) continue;
      title = `Way to ${areaName(l.to)}`;
      if (wp.set !== a.set) body += p(`Taking this warp switches the area set to ${wp.set} (FORMATS.md 7).`);
      links.push({label: l.label, map: l.map, focus: l.focus});
    }
    for (const o of here) {
      if (o.kind === 'person') {
        const t = d.talk[o.talk];
        title = t?.name || 'Someone';
        body += picture(d.sprites, frameOf(o.sprite), `s${o.sprite}`) + talkHtml(d, o.talk, c);
      } else if (o.kind === 'creature') {
        title = here.some(q => q.kind === 'person') ? title : `${Cap(creatureName(o.sprite) || 'monster')}${o.count > 1 ? ` ×${o.count}` : ''}`;
        body += picture(d.sprites, frameOf(o.sprite), `s${o.sprite}`) + p(`${o.count > 1 ? `${o.count} of them spawn` : 'Spawns'} here when the area loads. ${creatureText(o)} <span class="muted">(sprite ${hex(o.sprite)}, list ${o.list} type ${hex(o.type)})</span>`);
      } else if (o.kind === 'tile') {
        title = `Placed tile (graphic ${hex(o.graphic & 0x3F)})`;
        body += picture(d.tiles, tileOf(d, a, o.graphic), `t${a.surface}${o.graphic}`) + p('Put over the map when the area loads: chests, doors, gates, ladders, wells and the like (FORMATS.md 4).');
      } else if (o.kind === 'price') {
        title = `Price: ${o.price} coins`;
        body += p('Shown under the item for sale.');
      }
    }
    // the value a trigger compares: a placed tile's cell reads as its bit 6 (FORMATS.md 5)
    const key = here.some(o => o.kind === 'tile') ? v & 0x40 : v;
    const fired = a.triggers.filter(t => t.key === key);
    if (fired.length) body += `<p><b>Stepping on a square with graphic ${hex(key)}</b> sets off ${fired.length > 1 ? `${fired.length} triggers` : 'a trigger'}:</p><ul>${fired.flatMap(t => t.changes).map(ch => `<li>${changeText(d, a, ch)}</li>`).join('') || '<li>nothing</li>'}</ul>`;
    if (!body && !links.length) body = p(`<span class="muted">${areaName(a)}, square (${x - ox}, ${y - oy}).</span>`);
    return {title, body, links};
  };

  const counts = k => parts.reduce((s, q) => s + q.a.objects.filter(o => o.kind === k).length, 0);
  const random = parts.flatMap(q => q.a.objects.filter(o => o.cell === 0xFF).map(o => o.kind === 'person' ? d.talk[o.talk]?.name || 'someone' : o.kind === 'tile' ? 'a placed tile' : creatureName(o.sprite) || `a monster (sprite ${hex(o.sprite)})`));
  const info = `<h3>${esc(title)}</h3>${extraInfo}<p>${counts('person')} people, ${counts('creature')} monster spawns, ${counts('tile')} placed tiles.</p>` +
    (random.length ? p(`Put on a random free square when the area loads: ${esc(random.join(', '))}.`) : '') +
    (parts.length === 1 && !parts[0].a.warps.length ? p('No warps: you leave by walking off any edge, which takes you back to the door you came in by (FORMATS.md 7).') : '') +
    `<p class="muted">Monster names are by eye from their sprites; hit points and what they do come from their templates (FORMATS.md 4). Areas ${parts.map(q => `${q.a.set}/${hex(q.a.area)}`).join(', ')}. Square (x, y) is cell y·16 + x.</p>`;
  const layers = [
    {id: 'tiles', name: 'Placed tiles (chests, doors…)'}, {id: 'people', name: 'People', swatch: swatch(ring(0, 0, C.person, '', .06))},
    {id: 'names', name: 'Names (in the game’s font)', swatch: swatch(label(.5, .8, 'A', .9))}, {id: 'monsters', name: 'Monsters'},
    {id: 'prices', name: 'Prices'}, {id: 'warps', name: 'Warps', swatch: swatch(ring(0, 0, C.warp))},
    {id: 'triggers', name: 'Trigger squares', swatch: swatch(ring(0, 0, C.trigger, '.12 .08', .07)), on: false},
    {id: 'grid', name: 'Grid', swatch: gridSwatch, on: false}];
  return {title, subtitle, width: w, height: h, native: 16, images: draw(d, parts, w, h), svg, cell, features, info, layers};
}

export default {
  id: 'rov1', title: 'Ultima: Runes of Virtue', version: 'Game Boy (USA)', params: [], defaultMap: 'britannia',
  maps() {   // synchronous: the full list once render() has loaded the data
    const d = loaded, list = [{id: 'britannia', name: 'Britannia (the overworld)', group: 'Britannia'}], groups = new Map();
    if (!d) return list;
    for (const a of d.areas) {
      if (OVERWORLD.some(r => r[0] === a.id)) continue;
      const grp = a.set === 2 ? 'Two-player game' : a.place || 'Other';
      if (!groups.has(grp)) groups.set(grp, []);
      groups.get(grp).push({id: `a${a.id}`, name: a.set === 2 ? `Area ${hex(a.area)}` : `${a.part || `Area ${hex(a.area)}`}${a.alias ? ' (same map as the next)' : ''}`, group: grp});
    }
    const rank = k => { const i = ORDER.indexOf(k); return i >= 0 ? i : k === 'Two-player game' ? 1000 : 100; };
    for (const k of [...groups.keys()].sort((x, y) => rank(x) - rank(y))) list.push(...groups.get(k));
    return list;
  },
  async render(mapId) {
    const d = await load();
    if (mapId === 'britannia') {
      return renderParts(d, OVERWORLD.map(([id, ox, oy]) => ({a: d.byId[id], ox, oy})), 48, 32, 'Britannia', 'Ultima: Runes of Virtue',
        p('Four areas in a T, joined at their edges (areas 05, 02, 03 on top, 04 below). The game starts in 02, south of Lord British’s castle.'));
    }
    const a = d.byId[mapId.replace(/^a/, '')] || d.byId['0-00'], s = shown(d, a);
    return renderParts(d, [{a: s, ox: 0, oy: 0}], 16, 16, areaName(a), a.set === 2 ? 'Two-player game' : `Ultima: Runes of Virtue · area set ${a.set}`,
      a.alias ? p(`This area has no data of its own: it shows the map of area ${hex(s.area)}.`) : '');
  },
};
