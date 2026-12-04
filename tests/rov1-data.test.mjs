// Ultima: Runes of Virtue (Game Boy): the extraction (tools/extract-rov1.mjs) against facts rov1_decompiled's
// docs/FORMATS.md states, warps that lead somewhere, and every character the talk texts print has a font glyph.
// Usage: node tests/rov1-data.test.mjs
import {readFileSync, existsSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {inflateSync} from 'node:zlib';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'rov1');
let pass = 0, fail = 0;
const check = (name, ok) => { if (ok) pass++; else { fail++; console.log('FAIL', name); } };

// a PNG's size and alpha (RGBA 8-bit, as the extractor writes font.png and sprites.png)
function png(file) {
  const b = readFileSync(file), ids = [];
  let p = 8, W = 0, H = 0, type = 0;
  while (p < b.length) { const l = b.readUInt32BE(p), t = b.toString('latin1', p + 4, p + 8); if (t === 'IHDR') { W = b.readUInt32BE(p + 8); H = b.readUInt32BE(p + 12); type = b[p + 17]; } if (t === 'IDAT') ids.push(b.subarray(p + 8, p + 8 + l)); p += 12 + l; }
  if (type !== 6) return {W, H, a: null};
  const raw = inflateSync(Buffer.concat(ids)), st = W * 4, out = new Uint8Array(W * H), prev = Buffer.alloc(st), cur = Buffer.alloc(st);
  for (let y = 0; y < H; y++) {
    const ft = raw[y * (st + 1)]; raw.copy(cur, 0, y * (st + 1) + 1, (y + 1) * (st + 1));
    for (let i = 0; i < st; i++) { const A = i >= 4 ? cur[i - 4] : 0, B = prev[i], C = i >= 4 ? prev[i - 4] : 0; let v = cur[i];
      if (ft === 1) v += A; else if (ft === 2) v += B; else if (ft === 3) v += (A + B) >> 1; else if (ft === 4) { const q = A + B - C, pa = Math.abs(q - A), pb = Math.abs(q - B), pc = Math.abs(q - C); v += pa <= pb && pa <= pc ? A : pb <= pc ? B : C; }
      cur[i] = v & 255; }
    for (let x = 0; x < W; x++) out[y * W + x] = cur[x * 4 + 3];
    cur.copy(prev);
  }
  return {W, H, a: out};
}

if (!existsSync(join(root, 'rov1.json'))) {
  console.log('skipped: no data/rov1 (run node tools/extract-rov1.mjs <rom.gb> ../rov1_decompiled)');
  process.exit(0);
}
const d = JSON.parse(readFileSync(join(root, 'rov1.json')));
const byId = new Map(d.areas.map(a => [a.id, a]));
const id = (set, area) => `${set}-${area.toString(16).padStart(2, '0')}`;

// ---------- areas (FORMATS.md 1): 86 + 102 + 82, each 16 x 16 ----------
for (const [set, n] of [[0, 0x56], [1, 0x66], [2, 0x52]]) check(`set ${set} has ${n} areas`, d.areas.filter(a => a.set === set).length === n);
check('every area with data has 256 cells', d.areas.every(a => a.alias || a.cells.length === 512));
check('an alias is followed by an area of the same set', d.areas.filter(a => a.alias).every(a => byId.has(id(a.set, a.area + 1))));
check('the overworld areas 05 02 03 04 are on the surface', ['0-05', '0-02', '0-03', '0-04'].every(k => byId.get(k)?.surface));

// ---------- objects and triggers in sets 0 and 1 (FORMATS.md 4 and 5) ----------
const one = d.areas.filter(a => a.set < 2), objs = one.flatMap(a => a.objects);
const count = k => objs.filter(o => o.kind === k).length;
check(`638 creatures (got ${count('creature')})`, count('creature') === 638);
check(`131 people (got ${count('person')})`, count('person') === 131);
check(`652 placed tiles (got ${count('tile')})`, count('tile') === 652);
check(`24 prices (got ${count('price')})`, count('price') === 24);
const trig = one.reduce((n, a) => n + a.triggers.length, 0);
check(`649 trigger records (got ${trig})`, trig === 649);
check('every person has a talk record', objs.filter(o => o.kind === 'person').every(o => d.talk[o.talk] && !d.talk[o.talk].unused));
// every person has an entry keyed with the number of the cell they stand on, or $ff (FORMATS.md 6)
{
  let own = 0;
  for (const a of one) for (const o of a.objects) if (o.kind === 'person') {
    if (d.talk[o.talk].entries.some(e => e.key === o.cell || e.key === 0xFF)) own++;
  }
  check(`every person has an entry for their own cell or $ff (got ${own} of 131)`, own === 131);
}

// ---------- warps lead to real areas, and the way back exists ----------
{
  const all = d.areas.flatMap(a => a.warps.map(w => [a, w]));
  check('there are warps', all.length > 100);
  check('every warp leads to an area that exists', all.every(([, w]) => byId.has(id(w.set, w.area))));
  // most warps (stairs, ladders) have a warp back from the area they lead to; doors to set switches are one-way
  const back = all.filter(([a, w]) => { const t = byId.get(id(w.set, w.area)); return t && t.warps.some(v => v.set === a.set && v.area === a.area); });
  check(`most warps have a way back (${back.length} of ${all.length})`, back.length >= all.length * 0.8);
}

// ---------- talk (FORMATS.md 6): 30 ids, $19 and $1B unused ----------
check('30 talk ids', d.talk.length === 30);
check('ids $19 and $1B are unused, the others are records', d.talk.every(t => !!t.unused === (t.id === 0x19 || t.id === 0x1B)));
{
  // his progress message: one string a stage, from no rune recovered to all eight (FORMATS.md 6)
  const lb = d.talk.find(t => t.entries?.some(e => e.text.startsWith('Seek thou the Rune of Compassion')));
  const i = lb ? lb.entries.findIndex(e => e.text.startsWith('Seek thou the Rune of Compassion')) : -1;
  const n = lb ? lb.entries.length - i : 0;
  check(`Lord British's progress message: 9 stages and the two-player one (got ${n})`, lb?.entries[i].progress && n === 10 && /eight runes/.test(lb.entries[i + 8].text) && lb.entries.slice(i + 1).every(e => e.key === null));
}
check('the sign record says what cavern six is', d.talk.some(t => t.entries?.some(e => e.text === 'Cavern Six\nThe Race')));

// ---------- the font (FORMATS.md 8): every printed character has a glyph, drawn in font.png ----------
{
  const s = png(join(root, 'font.png')), f = d.font;
  check('font.png is 16 x 6 cells of 8 x 8, with alpha', s.W === 128 && s.H === 48 && s.a);
  check('74 characters have glyphs', [...f.glyphs].length === 74);
  const inked = ch => { const c = ch.charCodeAt(0) - f.first, gx = (c % f.perRow) * 8, gy = Math.floor(c / f.perRow) * 8; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if (s.a[(gy + y) * s.W + gx + x]) return true; return false; };
  check('every glyph but the space has ink', [...f.glyphs].filter(c => c !== ' ').every(inked));
  check('characters without a glyph are blank', [...'#$%&()*+-/;<=>@_`}~'].every(c => !inked(c)));
  const text = d.talk.flatMap(t => t.unused ? [] : [t.name, ...t.entries.map(e => e.text)]).join('').replace(/\n/g, '');
  const missing = [...new Set(text)].filter(c => !f.glyphs.includes(c === "'" ? '|' : c));
  check(`every character the talk texts print has a glyph${missing.length ? ` (missing: ${missing.join('')})` : ''}`, !missing.length);
}

// ---------- the pictures ----------
{
  const t = png(join(root, 'tiles.png')), sp = png(join(root, 'sprites.png'));
  check('tiles.png: 86 metatiles, 16 a row', t.W === 256 && t.H === 6 * 16);
  check('sprites.png: 64 creature and 54 people frames, 16 a row, with alpha', sp.W === 256 && sp.H === Math.ceil(118 / 16) * 16 && sp.a);
}

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
