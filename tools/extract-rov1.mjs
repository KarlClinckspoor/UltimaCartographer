// Ultima: Runes of Virtue (Game Boy, USA): reads the ROM and writes what the site needs to data/rov1/.
// Usage: node tools/extract-rov1.mjs <Ultima - Runes of Virtue (USA).gb> [../rov1_decompiled]
// Formats: rov1_decompiled/docs/FORMATS.md (section numbers below). Ports tools/rov_maps.py, rov_text.py and
// rov_font.py of that repo; the place names come from its areas.csv.
import {readFileSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {png} from './png.mjs';

const [romPath, decomp = '../rov1_decompiled'] = process.argv.slice(2);
if (!romPath) { console.error('usage: node tools/extract-rov1.mjs <rom.gb> [rov1_decompiled folder]'); process.exit(1); }
const SHA1 = '8d911cbbc6bd1518a85282def7f01d3add16e596';
const rom = readFileSync(romPath);
if (createHash('sha1').update(rom).digest('hex') !== SHA1) throw new Error(`not Ultima - Runes of Virtue (USA): expected SHA-1 ${SHA1}`);
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'rov1');
mkdirSync(out, {recursive: true});

const off = (bank, a) => a < 0x4000 ? a : bank * 0x4000 + a - 0x4000;
const at = (bank, a) => rom[off(bank, a)];
const SHADES = [[255, 255, 255], [170, 170, 170], [85, 85, 85], [0, 0, 0]];
const px = (t, x, y) => ((t[2 * y + 1] >> (7 - x)) & 1) << 1 | ((t[2 * y] >> (7 - x)) & 1);   // 2bpp tile pixel

// ---------- areas (FORMATS.md 1-2) ----------
// set: bank, length table, areas. A table has one entry fewer than the set has areas: the last area runs to the end.
const SETS = {0: [4, 0x69A4, 0x56], 1: [5, 0x7C4B, 0x66], 2: [6, 0x7AD9, 0x52]};
const SURFACE = {0: 0x7E8B, 1: 0x7E98, 2: 0x7E95};     // bank 1, $ff-terminated lists of surface areas (FORMATS.md 3)
const list = (bank, a, end) => { const r = []; while (at(bank, a) !== end) r.push(at(bank, a++)); return r; };
const surfaceRemap = list(1, 0x7E74, 0);               // graphic g in this list at i is drawn from the surface atlas

class Bits {
  constructor(p) { this.p = p + 1; this.byte = rom[p]; this.left = 8; }
  read(n) {
    let v = 0;
    for (let i = 0; i < n; i++) {
      v = v << 1 | this.byte >> 7; this.byte = (this.byte << 1) & 255;
      if (--this.left === 0) { this.byte = rom[this.p++]; this.left = 8; }
    }
    return v;
  }
}

// An object pair (cell, type) from list A or B (FORMATS.md 4); a trigger's objects use the table of header bit 3.
function classify(cell, t, group) {
  const o = {cell, type: t, list: 'AB'[group]};
  if (t < 0x48) {
    const tp = off(1, (group ? 0x580A : 0x55AF) + 9 * t), tpl = [...rom.subarray(tp, tp + 9)];
    Object.assign(o, {kind: 'creature', count: tpl[0], sprite: tpl[1], template: tpl});
    if (tpl[5] & 0x80) Object.assign(o, {kind: 'person', talk: tpl[5] & 0x7F});
  } else if (t < 0x68) Object.assign(o, {kind: 'tile', graphic: at(1, (group ? 0x5553 : 0x5533) + t - 0x48)});
  else { const b = at(1, 0x55A1 + t - 0x68); Object.assign(o, {kind: 'price', price: (b >> 4) * 10 + (b & 15)}); }
  return o;
}

// Set switches (FORMATS.md 7): a warp taken on one of these (area, cell) pairs changes wAreaSet.
const toSet1 = [0, 1, 2, 3].map(i => [at(1, 0x6878 + i), at(1, 0x6880 + i)]);
const toSet0 = [0, 1, 2, 3].map(i => [at(1, 0x687C + i), at(1, 0x6884 + i)]);
const targetSet = (s, area, cell) => s === 0 && toSet1.some(([a, c]) => a === area && c === cell) ? 1
  : s === 1 && toSet0.some(([a, c]) => a === area && c === cell) ? 0 : s;

function decode(s, n, p) {
  const b0 = rom[p], b1 = rom[p + 1];
  let q = p + 2;
  const nslots = (b0 & 7) + 9, slots = [...rom.subarray(q, q + nslots)].map(v => v & 0x7F);
  q += nslots;
  const records = [];
  for (let i = 0; i < b0 >> 4; i++, q += 5) records.push([...rom.subarray(q, q + 5)]);
  const warps = [], objects = [];
  [(b1 & 15) + 1, b1 >> 4].forEach((count, group) => {
    for (let i = 0; i < count; i++, q += 2) {
      const cell = rom[q], v = rom[q + 1];
      if (v & 0x80) objects.push(classify(cell, v & 0x7F, group));
      else warps.push({cell, area: v, set: s === 2 ? 2 : targetSet(s, n, cell)});
    }
  });
  const bits = new Bits(q), cells = [];
  for (let i = 0; i < 256; i++) { let k = bits.read(2); if (k === 3) k = bits.read(4); cells.push(slots[k] ?? 0); }
  const flag = b0 >> 3 & 1;
  // triggers (FORMATS.md 5): every record whose key equals the value of the cell stepped on applies
  const triggers = records.map(r => ({key: r[0], changes: [[r[1], r[2]], [r[3], r[4]]].filter(([, v]) => v !== 0x7F)
    .map(([b, v]) => v & 0x80 ? {do: 'object', ...classify(b, v & 0x7F, flag)} : {do: 'replace', from: b, to: v})}));
  return {flag, slots, cells: Buffer.from(cells).toString('hex'), warps, objects, triggers};
}

// place names: rov1_decompiled/areas.csv (set,area,place,part,evidence)
const names = {};
const csv = join(decomp, 'areas.csv');
if (existsSync(csv)) {
  for (const ln of readFileSync(csv, 'utf8').split('\n')) {
    if (!ln || ln.startsWith('#') || ln.startsWith('set,')) continue;
    const f = [...ln.matchAll(/"((?:[^"]|"")*)"|([^,]+)|(?<=,)(?=,|$)/g)].map(m => (m[1] ?? m[2] ?? '').replace(/""/g, '"'));
    names[`${f[0]}-${f[1].toLowerCase()}`] = {place: f[2], part: f[3]};
  }
} else console.warn(`no ${csv}: areas get no place names`);

const areas = [];
for (const [s, [bank, table, count]] of Object.entries(SETS).map(([k, v]) => [+k, v])) {
  const surf = new Set(list(1, SURFACE[s], 0xFF));
  let a = 0x4000;
  for (let n = 0; n < count; n++) {
    const len = n < count - 1 ? at(bank, table + n) : null;
    const id = `${s}-${n.toString(16).padStart(2, '0')}`;
    areas.push({id, set: s, area: n, alias: len === 0, surface: surf.has(n), ...(names[id] || {}), ...decode(s, n, off(bank, a))});
    if (len !== null) a += len;
  }
}

// ---------- talk texts (FORMATS.md 6) ----------
const PTRS = 0x69F9;
const dictAt = rom.indexOf(Buffer.from(' the \0mushroom\0', 'latin1'), off(4, PTRS));
const ptrs = [];
for (let a = off(4, PTRS); a < dictAt; a += 2) ptrs.push(rom.readUInt16LE(a));
const words = [];
let o = dictAt;
while (rom[o] >= 0x20) { const e = rom.indexOf(0, o); words.push(rom.toString('latin1', o, e)); o = e + 1; }
const firstRecord = {4: o - off(4, 0x4000) + 0x4000, 6: 0x7B2A};
const bankOf = i => i < 0x12 ? 4 : 6;
// printable text: dictionary words expanded, | is the apostrophe, $9C x / $9D x / $9E x (positions, menu choices) break the line,
// $01 starts the text after a header; other controls are left out
function clean(raw, sep = '\n') {
  let s = '';
  for (let i = 0; i < raw.length; i++) {
    const c = raw[i];
    if (c >= 5 && c < 5 + words.length) s += words[c - 5];
    else if (c === 0x7C) s += "'";
    else if (c >= 0x20 && c < 0x7F) s += String.fromCharCode(c);
    else if (c === 0x9C || c === 0x9D || c === 0x9E) { i++; s += sep; }   // two-byte controls: a position or a menu choice
    else if (c === 0x01 && s) s += sep;
  }
  return s.replace(/  +/g, ' ').replace(/ +\n/g, '\n').replace(/\n{2,}/g, '\n').trim();
}
// a record start: pointed at, and right after a zero byte (ids $19 and $1B point elsewhere and are unused)
const starts = {4: new Set(), 6: new Set()};
ptrs.forEach((p, i) => { const b = bankOf(i); if (p >= firstRecord[b] && (p === firstRecord[b] || at(b, p - 1) === 0)) starts[b].add(p); });
const talk = ptrs.map((p, i) => {
  const b = bankOf(i);
  if (!starts[b].has(p)) return {id: i, unused: true};
  const later = [...starts[b]].filter(q => q > p), end = off(b, later.length ? Math.min(...later) : 0x8000);
  let q = off(b, p);
  const portrait = rom[q], ne = rom.indexOf(0, q + 1), name = clean(rom.subarray(q + 1, ne), ' ');
  q = ne + 1;
  const entries = [];
  while (q < end && !(rom[q] === 0xFF && (q + 1 >= end || rom[q + 1] === 0xFF))) {   // $ff padding ends the last record
    // the game compares every string's first byte with the speaker's key (0:$12A4). A string with $04 after its key
    // is a progress message: the game shows it or one of the strings after it, which have no key byte; in every
    // record it is the last keyed string, so all the strings after it are its alternatives (FORMATS.md 6)
    const e = rom.indexOf(0, q), raw = rom.subarray(q, e);
    if (entries.some(x => x.progress)) entries.push({key: null, text: clean(raw)});
    else entries.push({key: raw[0], progress: raw[1] === 4, text: clean(raw.subarray(1))});
    q = e + 1;
  }
  return {id: i, portrait, name, entries};
});

// ---------- pictures ----------
// tiles.png: the 64 metatile graphics (1:$689B), then the 22 surface ones (1:$789B); 16 x 16, tiles TL BL TR BR
// sprites.png: CreatureGfx 6:$6AD9 (64 frames), then PeopleGfx 1:$5A92 (54); colour 0 transparent (FORMATS.md 4)
function sheet(frames, perRow, alpha) {
  const ch = alpha ? 4 : 3, w = perRow * 16, h = Math.ceil(frames.length / perRow) * 16, b = Buffer.alloc(w * h * ch);
  frames.forEach((f, i) => {
    for (let k = 0; k < 4; k++) {
      const t = f.subarray(16 * k, 16 * k + 16), tx = k >> 1, ty = k & 1;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const c = px(t, x, y), q = (((Math.floor(i / perRow) * 16) + ty * 8 + y) * w + (i % perRow) * 16 + tx * 8 + x) * ch;
        b.set(SHADES[c], q); if (alpha) b[q + 3] = c ? 255 : 0;
      }
    }
  });
  return png(w, h, b, ch);
}
const frames = (bank, a, n) => Array.from({length: n}, (_, i) => rom.subarray(off(bank, a) + 64 * i, off(bank, a) + 64 * i + 64));
writeFileSync(join(out, 'tiles.png'), sheet([...frames(1, 0x689B, 64), ...frames(1, 0x789B, surfaceRemap.length)], 16, false));
writeFileSync(join(out, 'sprites.png'), sheet([...frames(6, 0x6AD9, 64), ...frames(1, 0x5A92, 54)], 16, true));

// font.png (FORMATS.md 8): codes $20-$7F, 16 a row, 8 x 8, as the character routine 0:$0205 picks the tiles from
// FontLower 3:$6280 (tile $40), FontUpper 3:$60C0 ($A0) and FontHud 3:$49C0 ($E4); colour 0 transparent
function charTile(c) {
  if (c === 0x20) return 0;
  if (c >= 0x30 && c <= 0x39) return c + 0xB8;
  if (c === 0x3A) return 0xF6;
  if (c === 0x41) return 0xF2;
  if (c === 0x42) return 0xF3;
  c = {0x2E: 0x5B, 0x3F: 0x5C, 0x21: 0x5E, 0x2C: 0x5D}[c] ?? c;
  return (c >= 0x61 ? c - 0x21 : c + 0x5D) & 255;
}
const BLOCKS = [[0x40, 3, 0x6280, 28], [0xA0, 3, 0x60C0, 28], [0xE4, 3, 0x49C0, 20]];
const tileData = t => { if (t === 0) return Buffer.alloc(16); for (const [f, b, a, n] of BLOCKS) if (t >= f && t < f + n) return rom.subarray(off(b, a) + 16 * (t - f), off(b, a) + 16 * (t - f) + 16); return null; };
let glyphs = '';
{
  const w = 128, h = 48, b = Buffer.alloc(w * h * 4);
  for (let c = 0x20; c < 0x80; c++) {
    const t = tileData(charTile(c));
    if (!t || c === 0x7F) continue;
    glyphs += String.fromCharCode(c);
    const gx = (c - 0x20) % 16 * 8, gy = Math.floor((c - 0x20) / 16) * 8;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = px(t, x, y), q = ((gy + y) * w + gx + x) * 4; b.set(SHADES[v], q); b[q + 3] = v ? 255 : 0; }
  }
  writeFileSync(join(out, 'font.png'), png(w, h, b, 4));
}

writeFileSync(join(out, 'rov1.json'), JSON.stringify({surfaceRemap, areas, talk, font: {first: 0x20, perRow: 16, size: 8, glyphs}}));
const n = k => areas.reduce((s, a) => s + a.objects.filter(o => o.kind === k).length, 0);
console.log(`${areas.length} areas, ${talk.filter(t => !t.unused).length} talk records; monsters ${n('creature')}, people ${n('person')}, ` +
  `placed tiles ${n('tile')}, prices ${n('price')}; font ${glyphs.length} characters -> ${out}`);
