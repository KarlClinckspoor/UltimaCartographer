// Ultima: Runes of Virtue II (Game Boy, 1993): Britannia and all 184 areas, from the ROM (extracted to data/rov2 by
// tools/extract-rov2.mjs). Formats: rov2_decompiled/docs/FORMATS.md (sections below).
import {esc, g, svgDoc, swatch, ring, label, gridLines, gridSwatch, p, canvas, image, json} from '../../lib/draw.js';

const DATA = new URL('../../../data/rov2/', import.meta.url);
const hex = n => n.toString(16).toUpperCase().padStart(2, '0');
const C = {warp: '#6cc5d9', overworld: '#e0b354', actor: '#e57a7a', hidden: '#b48cff', items: '#f0c419', prices: '#7fd67f', spots: '#f4efe0', secrets: '#b48cff'};
// Actor types (entries of kind 1, FORMATS.md 8), named from the game's sprites: rov2_decompiled's actors.csv.
// '(in a wall)': the actor has no sprite and stands inside a wall (probably a trap or trigger; not decoded).
const ACTORS = {0: "bat", 1: "seahorse", 2: "snake", 3: "rat", 4: "skeleton", 5: "ant", 6: "(in a wall)", 7: "orc", 8: "gremlin", 9: "squid", 11: "slime", 12: "tiger", 13: "mage", 14: "sea snake", 15: "(in a wall)", 16: "boulder", 17: "(in a wall)", 18: "(in a wall)", 19: "wisp", 20: "dragon head", 21: "(in a wall)", 22: "gazer", 23: "top of a large monster", 24: "top of a large monster", 25: "lich", 26: "pirate", 28: "moving wall", 29: "spider", 30: "frog", 31: "skeleton", 32: "ghost", 33: "troll", 34: "(in a wall)", 35: "blob monster", 37: "pirate", 38: "horned rabbit", 39: "(in a wall)", 41: "(in a wall)", 42: "(in a wall)", 43: "(in a wall)", 44: "pirate", 45: "blade trap", 46: "saw trap", 47: "boat", 48: "boulder", 51: "chest", 52: "box", 57: "locked door", 58: "bat", 59: "reaper", 60: "skeleton", 61: "skeleton", 62: "gazer", 63: "boulder", 64: "tiger", 67: "sea serpent", 68: "(in a wall)", 70: "zombie", 71: "headless", 72: "boat", 73: "seahorse", 74: "troll", 75: "(in a wall)", 77: "(in a wall)", 78: "(in a wall)", 79: "zombie", 80: "humanoid monster", 81: "boulder", 82: "troll", 83: "peasant", 85: "peasant", 86: "blob", 87: "Lord British", 88: "Sherry, the talking rat", 89: "Chuckles, the jester", 90: "mage", 91: "shopkeeper", 93: "child", 94: "shopkeeper", 95: "shopkeeper", 96: "shopkeeper or baker", 97: "shopkeeper or baker", 98: "shopkeeper", 99: "woman", 100: "shopkeeper or baker", 101: "shopkeeper", 102: "woman", 103: "knight", 104: "shopkeeper or baker", 105: "woman", 106: "shopkeeper", 107: "shopkeeper", 108: "shopkeeper", 109: "shopkeeper or baker", 110: "shopkeeper", 111: "girl", 112: "mage", 113: "shopkeeper or baker", 114: "woman", 115: "woman", 116: "shopkeeper", 117: "woman", 118: "knight", 119: "woman", 120: "shopkeeper", 121: "shopkeeper or baker", 122: "wizard", 123: "(in a wall)", 124: "(in a wall)", 125: "shopkeeper"};
// Entries of kinds 0 and 2 (FORMATS.md 9), named from what the emulator shows on their square: rov2_decompiled's objects.csv.
const ITEMS = {0: "soup", 1: "potion", 2: "heart", 3: "star", 4: "coin", 5: "gem", 6: "heart key", 7: "key", 8: "key", 9: "leather armour", 10: "chainmail", 12: "door", 13: "shield", 16: "sword", 18: "axe", 19: "crossbow", 20: "bow", 22: "pendant", 23: "staff", 26: "ring", 27: "goblet", 28: "bugle", 29: "hammer", 30: "potion?", 31: "cheese", 33: "boots", 34: "fly swatter?", 130: "chest", 131: "chest", 136: "chest", 158: "chest"};   // names by eye; byte 2 < $80 is drawn as its bank-12 picture
const SPOTS = {0: "price tag 5", 1: "price tag 10", 2: "price tag 15", 4: "price tag 25", 5: "price tag 35", 6: "price tag 50", 7: "price tag 60", 10: "price tag 7", 11: "price tag 1", 35: "web", 64: "sign", 65: "sign", 66: "sign", 67: "sign", 72: "book", 80: "boulder", 88: "piano", 130: "stone head", 162: "stone head", 192: "stone", 208: "mushroom"};
const objectsOf = a => a.entries.filter(e => (e.kind === 0 || e.kind === 2) && e.x < a.width && e.y < a.height).map(e => {
  const name = e.kind === 0 ? (e.value < 0x80 ? ITEMS[e.value] || 'item' : e.value < 0xC0 ? `hidden ${ITEMS[e.value & 0x7F] || 'item'}` : null) : SPOTS[e.value] || null;
  return name && {e, name, layer: e.kind === 2 ? (name.startsWith('price') ? 'prices' : 'spots') : 'items'};
}).filter(Boolean);
// People with something to say have their name in the talk (FORMATS.md 10): the speaker id is the actor type.
let TALK = {}, STATS = [], SETTERS = {};
// Flags (FORMATS.md 9, 10): who sets flag F in their talk
const flagNote = c => {
  const by = SETTERS[c.flag] || [];
  return `Only while flag ${c.flag} is ${c.when}${by.length ? ` (set by what ${by.map(esc).join(', ')} say${by.length > 1 ? '' : 's'})` : ''}.`;
};
const statText = t => {
  const s = STATS[t];
  if (!s) return '';
  const hp = s.hp === 0x7F || s.hp === 0xFF ? `${s.hp} hit points (a value the code treats specially: probably cannot be killed)` : `${s.hp} hit points (${Math.ceil(s.hp / 8)} hits of the starting sword's 8)`;
  return `${hp}${s.damage ? `; touching it costs ${s.damage}` : s.attack ? `; attack $${hex(s.attack)} (damage not decoded)` : ''}.`;
};
const actorName = t => TALK[t]?.name || (ACTORS[t] && ACTORS[t] !== '(in a wall)' ? ACTORS[t] : null);
// Who speaks for a map spot: signs $40-$47 are speakers 1-8, the book $48 speaker 9 (FORMATS.md 10).
const spotSpeaker = v => v >= 0x40 && v <= 0x48 ? v - 0x3F : null;
// What a speaker says in area id: the records for that area, else those for any area ($01). Commands become short
// notes in grey; $00 ends a branch, so each branch starts a new line.
function talkHtml(sp, id) {
  if (!sp) return '';
  const recs = sp.talk.filter(r => r.area === id).length ? sp.talk.filter(r => r.area === id) : sp.talk.filter(r => r.area === 1);
  const item = n => ITEMS[n - 0x20] ? `the ${ITEMS[n - 0x20]}` : `item ${hex(n)}`;
  const note = ({cmd, args}) => {
    const t = cmd === 'if has item' ? `if thou hast ${item(args[0])}` : cmd === 'give item' ? `gives ${item(args[0])}` : cmd === 'take item' ? `takes ${item(args[0])}`
      : /coins/.test(cmd) ? `${cmd} ${args.map(a => a - 1).join('')}` : cmd === 'then' || cmd === 'else' || cmd === 'do' || cmd === 'show' ? '' : `${cmd}${args.length ? ' ' + args.map(hex).join(' ') : ''}`;
    return t ? ` <span class="muted">[${esc(t)}]</span> ` : ' ';
  };
  return recs.map(r => p(r.text.map(x => typeof x === 'string' ? esc(x) : x.cmd === 'end' ? '<br>' : note(x)).join('').replace(/(<br>\s*)+$/, ''))).join('');
}
// byte 2 bit 7 set: not created by the area's set-up (FORMATS.md 8); the 4-bit field gives the count, field >> 1, plus 1.
// field bit 0: a random square (x - 16, y - 16 from a random cell; none if that is outside the area), so not drawn.
const actorsOf = a => a.entries.filter(e => e.kind === 1 && e.value < 0x80 && !(e.arrive & 1));
const randomActors = a => a.entries.filter(e => e.kind === 1 && e.value < 0x80 && e.arrive & 1);

let loaded = null, loading = null;
const load = () => loading ||= (async () => {
  const [d, tiles, sprites] = await Promise.all([json(new URL('rov2.json', DATA), 'run tools/extract-rov2.mjs'), image(new URL('tiles.png', DATA)), image(new URL('sprites.png', DATA))]);
  d.tiles = tiles; d.sprites = sprites; TALK = d.talk; STATS = d.actorStats;
  for (const sp of Object.values(d.talk)) for (const r of sp.talk) for (const x of r.text) if (x.cmd === 'set flag') (SETTERS[x.args[0]] ||= new Set()).add(sp.name);
  for (const k in SETTERS) SETTERS[k] = [...SETTERS[k]];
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
  return {id: 'britannia', width: n, height: n, bytes, entries, outdoor: 1};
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

// Cells drawn from bank 11's outdoor metatiles (FORMATS.md 4): tile 256 + n in tiles.png.
function tileOf(v, set) {
  if (!set) return v;
  const base = v >= 0x11 && v < 0x1f ? 0x11 : v >= 0x2c && v < 0x31 ? 0x1e : v === 0x34 || v === 0x35 ? 0x21 : v === 0x3c ? 0x27 : -1;
  return base < 0 ? v : 256 + v - base + (set === 2 ? 0x16 : 0);
}

// The map, then what the area puts on it, each on an image of its own (a layer): items (an item entry with byte 2 = v
// replaces its square with metatile v + $20 of bank 12, tile 304 + v + $20 here: FORMATS.md 9), actors and hidden
// actors (the sprite in byte 1 of the type's record, FORMATS.md 8; hidden ones half see-through).
const ITEM_TILE = 304 + 0x20;
// Large monsters are several sprites, every second one (the odd ones are the next animation frame), row by row from
// the actor's square: [columns, rows], as seen in the emulator (FORMATS.md 8). Record byte 11 marks them ($80, $a0,
// $c0) but does not give the shape.
const SHAPES = {20: [3, 2], 43: [3, 2], 23: [1, 2], 24: [2, 2], 30: [2, 1]};
function draw(d, parts, w, h) {
  const layers = ['', 'items', 'actors', 'hidden'].map(layer => { const c = canvas(w * 16, h * 16), x = c.getContext('2d'); x.imageSmoothingEnabled = false; return {c, x, layer}; });
  const [base, items, actors, hidden] = layers.map(l => l.x);
  const blit = (x, sheet, n, cx, cy) => x.drawImage(sheet, (n & 15) * 16, (n >> 4) * 16, 16, 16, cx * 16, cy * 16, 16, 16);
  for (const {a, ox, oy} of parts) {
    for (let i = 0; i < a.bytes.length; i++) blit(base, d.tiles, tileOf(a.bytes[i], a.outdoor), ox + i % a.width, oy + Math.floor(i / a.width));
    for (const e of a.entries) if (e.kind === 0 && e.value < 0x80 && e.x < a.width && e.y < a.height) blit(items, d.tiles, ITEM_TILE + e.value, ox + e.x, oy + e.y);
    for (const e of actorsOf(a)) {
      const hid = !actorName(e.value), x = hid ? hidden : actors;
      x.globalAlpha = hid ? .55 : 1;
      const [cw, ch] = SHAPES[e.value] || [1, 1];
      for (let k = 0; k < cw * ch; k++) blit(x, d.sprites, d.actorSprites[e.value] + 2 * k, ox + e.x + k % cw, oy + e.y + Math.floor(k / cw));
    }
  }
  return layers.map(({c, layer}) => layer ? {src: c.toDataURL(), layer} : {src: c.toDataURL()});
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
  let actors = '', hidden = '';
  const who = new Map();
  for (const {a, ox, oy} of parts) for (const e of actorsOf(a)) {
    const x = ox + e.x, y = oy + e.y, n = (e.arrive >> 1) + 1, name = actorName(e.value);
    if (name) {
      actors += (n > 1 ? label(x + .85, y + .95, `×${n}`, .38, C.actor, 'end') : '');
      features.push({name: `${name[0].toUpperCase()}${name.slice(1)}${n > 1 ? ` ×${n}` : ''}`, x, y});
    } else hidden += ring(x, y, C.hidden, '.15 .1', .05);
    if (!who.has(`${x},${y}`)) who.set(`${x},${y}`, []);
    who.get(`${x},${y}`).push({e, n, name});
  }
  const lay = {items: '', prices: '', spots: ''}, things = new Map();
  for (const {a, ox, oy} of parts) for (const o of objectsOf(a)) {
    const x = ox + o.e.x, y = oy + o.e.y;
    if (!(o.layer === 'items' && o.e.kind === 0 && o.e.value < 0x80)) lay[o.layer] += ring(x, y, C[o.layer], '', .06);
    features.push({name: o.name[0].toUpperCase() + o.name.slice(1), x, y});
    if (!things.has(`${x},${y}`)) things.set(`${x},${y}`, []);
    things.get(`${x},${y}`).push(o);
  }
  const svg = svgDoc(w, h, g('warps', warps) + g('items', lay.items) + g('prices', lay.prices) + g('spots', lay.spots) +
    g('actors', actors) + g('hidden', hidden) + g('grid', gridLines(w, h)));
  const thingText = list => list.map(o => p(`${esc(o.name[0].toUpperCase() + o.name.slice(1))} <span class="muted">(entry of kind ${o.e.kind}, value ${hex(o.e.value)})</span>` +
    (o.e.kind === 0 && o.e.value >= 0x80 ? ` Hidden in the chest or under what stands here; opening it leaves the ${esc(ITEMS[o.e.value & 0x7F] || 'item')} on the square.` : '') +
    (o.e.onlyIf ? ` <span class="muted">${flagNote(o.e.onlyIf)}</span>` : ''))).join('');
  const actorText = list => list.map(({e, n, name}) => name ? `${n > 1 ? `${n} × ` : 'A '}${esc(name)} <span class="muted">(actor type ${e.value})</span>` +
      (TALK[e.value] ? '' : ` ${statText(e.value)}`) + (e.onlyIf ? ` <span class="muted">${flagNote(e.onlyIf)}</span>` : '')
    : `Actor type ${e.value}${n > 1 ? ` ×${n}` : ''}: not seen on screen; it stands in a wall (probably a trap or trigger, not decoded yet). Drawn half see-through with the sprite its record names.`).map(t => p(t)).join('');
  const cell = (x, y) => {
    const pt = parts.find(q => x >= q.ox && x < q.ox + q.a.width && y >= q.oy && y < q.oy + q.a.height);
    if (!pt) return null;
    const {a, ox, oy} = pt, v = a.bytes[(y - oy) * a.width + (x - ox)], wp = at.get(`${x},${y}`), here = who.get(`${x},${y}`), th = things.get(`${x},${y}`);
    if (th && !wp && !here) return {title: th[0].name[0].toUpperCase() + th[0].name.slice(1),
      body: thingText(th) + th.map(o => o.e.kind === 2 && spotSpeaker(o.e.value) ? talkHtml(TALK[spotSpeaker(o.e.value)], a.id) : '').join('') + p(`<span class="muted">Named from what the game shows on this square (FORMATS.md 9). Square (${x - ox}, ${y - oy}).</span>`), links: []};
    if (here && !wp) {
      const named = here.find(q => q.name);
      return {title: named ? `${named.name[0].toUpperCase()}${named.name.slice(1)}` : `Hidden actor`,
        body: actorText(here) + here.map(q => talkHtml(TALK[q.e.value], a.id)).join('') + (th ? thingText(th) : '') + p(`<span class="muted">Placed when the area loads, here and on the free squares around it (FORMATS.md 8). Square (${x - ox}, ${y - oy}).</span>`), links: []};
    }
    if (wp) {
      const {text, link} = arrival(d, wp.e), ent = wp.e.entrance !== undefined;
      return {title: ent ? `Entrance ${wp.e.entrance}: ${d.entrances[wp.e.entrance].name || `area ${hex(wp.e.value)}`}` : `Way to ${areaName(d, wp.e.value)}`,
        body: p(text) + (here ? actorText(here) : '') + (th ? thingText(th) : '') + p(`<span class="muted">${ent ? `Overworld entrance ${wp.e.entrance} (FORMATS.md 6).` : `A warp, arrival ${wp.e.arrive} (FORMATS.md 3, 6).`} Square (${x - ox}, ${y - oy}).</span>`),
        links: [link]};
    }
    return {title: `Metatile ${hex(v)}`, body: p(`<span class="muted">${esc(areaName(d, a.id))}, square (${x - ox}, ${y - oy}).</span>`), links: []};
  };
  const nw = parts.reduce((s, q) => s + q.a.entries.filter(e => e.kind === 3).length, 0);
  const na = parts.reduce((s, q) => s + actorsOf(q.a).reduce((t, e) => t + (e.arrive >> 1) + 1, 0), 0);
  const rnd = parts.flatMap(q => randomActors(q.a)).map(e => actorName(e.value) || `actor type ${e.value}`);
  if (rnd.length) extra += p(`On a random square when the area loads: ${esc(rnd.join(', '))}.`);
  // item entries with byte 2 >= $C0: item byte 2 & $1F on a random free square (FORMATS.md 9; seen once, a coin)
  const ri = parts.flatMap(q => q.a.entries.filter(e => e.kind === 0 && e.value >= 0xC0)).map(e => ITEMS[e.value & 0x1F] || `item ${hex(e.value & 0x1F)}`);
  if (ri.length) extra += p(`Items that turn up on random squares: ${esc(ri.join(', '))} <span class="muted">(probably; FORMATS.md 9)</span>.`);
  const fl = parts.flatMap(q => q.a.entries.filter(e => e.onlyIf));
  if (fl.length) extra += p(`<span class="muted">${fl.length} of the things here depend on a quest flag; their popups say which.</span>`);
  const info = `<h3>${esc(title)}</h3>${extra}<p>${nw} ${parts[0].a.id === 'britannia' ? 'entrances' : 'warps'}${na ? `, ${na} actors (monsters, people and moving things)` : ''}.</p>` +
    `<p class="muted">People's names and what they and the signs say come from the game's text; other names are by eye, and a few are unsure. Monster stats are from their records (FORMATS.md 8). Invisible spots (likely triggers) are in the area records too, but most are not decoded yet.</p>`;
  const layers = [{id: 'warps', name: 'Warps', swatch: swatch(ring(0, 0, C.warp))}, {id: 'actors', name: 'Monsters and people', swatch: swatch(ring(0, 0, C.actor, '', .06))},
    {id: 'items', name: 'Items', swatch: swatch(ring(0, 0, C.items, '', .06))}, {id: 'prices', name: 'Price tags', swatch: swatch(ring(0, 0, C.prices, '', .06)), on: false},
    {id: 'spots', name: 'Signs, statues and other spots', swatch: swatch(ring(0, 0, C.spots, '', .06))},
    {id: 'hidden', name: 'Hidden actors (in walls)', swatch: swatch(ring(0, 0, C.hidden, '.15 .1', .05)), on: false}, {id: 'grid', name: 'Grid', swatch: gridSwatch, on: false}];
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
