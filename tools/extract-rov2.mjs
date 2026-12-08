// Ultima: Runes of Virtue II (Game Boy, USA): reads the ROM and writes what the site needs to data/rov2/.
// Usage: node tools/extract-rov2.mjs <Ultima - Runes of Virtue II (USA).gb>
// Formats: rov2_decompiled/docs/FORMATS.md (section numbers below). Ports tools/rov2_maps.py of that repo.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {png} from './png.mjs';

const [romPath] = process.argv.slice(2);
if (!romPath) { console.error('usage: node tools/extract-rov2.mjs <rom.gb>'); process.exit(1); }
const SHA1 = '99c4fbf832edb9b58960ec744ae784b55c7d63d2';
const rom = readFileSync(romPath);
if (createHash('sha1').update(rom).digest('hex') !== SHA1) throw new Error(`not Ultima - Runes of Virtue II (USA): expected SHA-1 ${SHA1}`);
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'rov2');
mkdirSync(out, {recursive: true});

const off = (bank, a) => a < 0x4000 ? a : bank * 0x4000 + a - 0x4000;
const SHADES = [[255, 255, 255], [170, 170, 170], [85, 85, 85], [0, 0, 0]];
const NAREAS = 0xB8, SPLIT = 0x59;

// ---------- the record chains (FORMATS.md 1) ----------
// A pointer past $7FFF continues at $4000 of the next bank: 14 is followed by 10, any other bank by the one below.
class Stream {
  constructor(bank, addr) { this.bank = bank; this.addr = addr; }
  fix() { if (this.addr >= 0x8000) { this.addr -= 0x4000; this.bank = this.bank === 14 ? 10 : this.bank - 1; } }
  byte() { const v = rom[off(this.bank, this.addr)]; this.addr++; this.fix(); return v; }
}
function record(area) {
  const s = area < SPLIT ? new Stream(14, 0x4000) : new Stream(8, 0x4000);
  for (let i = 0; i < (area < SPLIT ? area : area - SPLIT); i++) { const n = s.byte() << 8 | s.byte(); s.addr += n; s.fix(); }
  const n = s.byte() << 8 | s.byte(), at = [s.bank, s.addr];
  return {bank: at[0], addr: at[1], data: Uint8Array.from({length: n}, () => s.byte())};
}

// ---------- one record (FORMATS.md 2-3) ----------
function decode(data) {
  const flags = data[0], npal = data[2], pal = [...data.subarray(3, 3 + npal)];
  const w = flags & 1 ? 32 : 16, h = flags & 2 ? 32 : 16;
  let pos = 4 + npal, cur = data[3 + npal], left = 8;
  const bits = k => {
    let v = 0;
    for (let i = 0; i < k; i++) { v = v << 1 | cur >> 7; cur = (cur << 1) & 255; if (--left === 0) { cur = data[pos++]; left = 8; } }
    return v;
  };
  const cells = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {   // prefix code: 2 bits 0-2; 3 -> 3 bits 3-9; 7 -> 4 bits 10-24; 15 -> 6 bits 25-88
    let v = bits(2), base = 0;
    if (v === 3) { v = bits(3); base = 3; if (v === 7) { v = bits(4); base = 10; if (v === 15) { v = bits(6); base = 25; } } }
    if (base + v >= npal) throw new Error('palette index out of range');
    cells[i] = pal[base + v];
  }
  const a = {flags, width: w, height: h, cells: Buffer.from(cells).toString('hex'), entries: []};
  const rest = data.subarray(left === 8 ? pos - 1 : pos);
  if (flags & 0x10) return a;   // the overworld sections: their lists come from 3:$69C9
  const n = rest[0] & 0x7F;
  for (let k = 0; k < n; k++) {
    const [b0, b1, b2] = rest.subarray(1 + 3 * k, 4 + 3 * k);
    a.entries.push({x: b0 & 31, y: b1 & 31, kind: b1 >> 6, arrive: (b0 >> 5) << 1 | (b1 >> 5) & 1, value: b2});   // arrival: FORMATS.md 3
    // a condition (FORMATS.md 9, L_01_6B2E): kind 2, byte 1 bit 5 clear, byte 2 $3A-$3E tests flag (byte 2 & 15) mod 5 * 8 +
    // (byte 0 >> 5) + 1 (numbered as the talk numbers flags); the next entry is made only while the flag is clear, or
    // set when the area's flags have bit 2
    if (b1 >> 6 === 2 && !(b1 & 0x20) && b2 >= 0x3A && b2 <= 0x3E) a.entries[k].condition = {flag: (b2 & 15) % 5 * 8 + (b0 >> 5) + 1, when: flags & 4 ? 'set' : 'clear'};
    else if (k && a.entries[k - 1].condition) a.entries[k].onlyIf = a.entries[k - 1].condition;
  }
  // lists 4-6 (FORMATS.md 3): list 4 = how event cells $D5 + k look; lists 5a, 5b = event records: a trigger and one or
  // two operations (L_01_726C): $FE c makes entry c, $EF c list 6, b = b remembers the first b cell, else every cell b becomes c
  let i = 1 + 3 * n;
  const m = rest[i++];
  a.disguise = [...rest.subarray(i, i + (m & 31))]; i += m & 31;
  const kk = rest[i++], recs = [];
  for (let j = 0; j < kk >> 4; j++, i += 3) recs.push([...rest.subarray(i, i + 3)]);
  for (let j = 0; j < (kk & 15); j++, i += 5) recs.push([...rest.subarray(i, i + 5)]);
  a.list6 = Array.from({length: m >> 5}, (_, j) => [...rest.subarray(i + 2 * j, i + 2 * j + 2)]);
  a.events = recs.map(([trigger, ...r]) => ({trigger, ops: Array.from({length: r.length / 2}, (_, q) => {
    const [b, c] = r.slice(2 * q, 2 * q + 2);
    return b === 0xFE ? {make: c} : b === 0xEF ? {list6: c} : b === c ? {find: b} : {replace: [b, c]};
  })}));
  a.events.forEach((ev, q) => ev.ops.forEach(o => { if (o.make !== undefined && a.entries[o.make]) (a.entries[o.make].madeBy ||= []).push(q); }));
  return a;
}

const areas = [];
for (let id = 0; id < NAREAS; id++) {
  const r = record(id), a = decode(r.data);
  areas.push({id, bank: r.bank, addr: r.addr, length: r.data.length, ...a});
}
// ---------- Britannia's entrances and where every warp lands (FORMATS.md 1, 6) ----------
// Britannia is a 69 x 69 torus; overworld positions are global half-cells, cell = ((h + 9) >> 1) mod 69.
const WORLD = 69, cellOf = h => ((h + 9) >> 1) % WORLD;
const ow = off(3, 0x69C9), pos = off(1, 0x415F), nEnt = rom[ow] & 0x7F;
if (rom[pos] !== 2 * nEnt) throw new Error('entrance positions: unexpected count');
const entrances = Array.from({length: nEnt}, (_, k) => ({index: k, to: rom[ow + 3 + 3 * k], arrive: (rom[ow + 1 + 3 * k] >> 5) << 1 | (rom[ow + 2 + 3 * k] >> 5) & 1,
  x: cellOf(rom[pos + 1 + 2 * k]), y: cellOf(rom[pos + 2 + 2 * k])}));
const ALIAS = {0x2D: 0x29, 0x42: 0x2F, 0x56: 0x43, 0x66: 0x57, 0xA6: 0x88, 0xB3: 0xAA};   // upper floors leave by the ground floor's entrance
const isSection = id => (areas[id].flags & 0x10) !== 0;
// TakeWarp: arrival 15 keeps the position (stairs between floors on the same grid; wrapped only from an edge); into Britannia, the entrance whose destination is the area
// left (else entrance `arrival`); elsewhere, the destination's entry `arrival`.
function landing(from, to, arrive, x, y) {
  if (arrive === 15) {
    const f = areas[from], t = areas[to];
    return {x: x === 0 ? t.width - 1 : x === f.width - 1 ? 0 : x, y: y === 0 ? t.height - 1 : y === f.height - 1 ? 0 : y, same: true};
  }
  if (isSection(to)) {
    const src = ALIAS[from] ?? from, e = entrances.find(e => e.to === src) || entrances[arrive];
    return {x: e.x, y: e.y};
  }
  const t = areas[to].entries[arrive];
  return {x: t.x, y: t.y};
}
for (const a of areas) for (const e of a.entries) if (e.kind === 3) e.land = landing(a.id, e.value, e.arrive, e.x, e.y);
for (const e of entrances) e.land = landing(0, e.to, e.arrive);

// ---------- places and their names (FORMATS.md 7) ----------
// The caverns' names: 2:$6F2E, (area, zero-terminated name) pairs ended by a 0 area.
const caverns = {};
for (let o = off(2, 0x6F2E); rom[o];) { let e = o + 1; while (rom[e]) e++; caverns[rom[o]] = String.fromCharCode(...rom.subarray(o + 1, e)); o = e + 1; }
// Each area with an exit to Britannia belongs to the entrance it puts the player on; every other area to the nearest
// of those by warps (several entrances at the same distance: shared). Areas no warp reaches get none.
const placeOf = {};
{
  const adj = new Map(), seed = new Map(), add = (m, k, v) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(v); };
  for (const e of entrances) add(seed, e.to, e.index);
  for (const a of areas) for (const e of a.entries) if (e.kind === 3 && !isSection(a.id)) {
    if (isSection(e.value)) add(seed, a.id, entrances.find(n => n.x === e.land.x && n.y === e.land.y).index);
    else { add(adj, a.id, e.value); add(adj, e.value, a.id); }
  }
  const dist = new Map([...seed.keys()].map(a => [a, 0])), owner = new Map([...seed].map(([a, k]) => [a, new Set(k)]));
  for (let frontier = [...seed.keys()]; frontier.length;) {
    const next = new Set();
    for (const a of frontier) for (const b of adj.get(a) || []) {
      if (!dist.has(b)) { dist.set(b, dist.get(a) + 1); owner.set(b, new Set()); next.add(b); }
      if (dist.get(b) === dist.get(a) + 1) for (const k of owner.get(a)) owner.get(b).add(k);
    }
    frontier = [...next];
  }
  for (const [a, k] of owner) placeOf[a] = [...k].sort((x, y) => x - y);
}
// Town names, from what the people and signs there say (rov2_decompiled FORMATS.md 7, 10): "Welcome to Yew, the City
// of Justice", the town's lord, and so on.
const TOWNS = {0x0B: 'Britain', 0x0D: 'Trinsic', 0x12: 'Jhelom', 0x13: 'Yew', 0x14: 'New Magincia', 0x15: 'Skara Brae', 0x16: 'Minoc',
  0x17: 'Moonglow', 0x0F: 'The Lyceum', 0x1B: 'Empath Abbey', 0x1E: "Serpent's Hold", 0x2E: "Buccaneer's Den", 0xAF: 'Origin'};
for (const a of areas) { a.place = placeOf[a.id] || []; if (caverns[a.id]) a.name = caverns[a.id]; if (TOWNS[a.id]) a.name = TOWNS[a.id]; }
// Lord British's castle: the intro ends on "Lord British's Castle..." and play starts in area 5E, entrance 1's place.
const placeNames = {1: "Lord British's castle", 19: 'The Cavern of Pride'};
for (const a of areas) if (a.name && a.place.length === 1) placeNames[a.place[0]] ??= a.name;
for (const e of entrances) if (placeNames[e.index]) e.name = placeNames[e.index];

// Outdoor graphics (FORMATS.md 4): in an area whose flags have bit 3 or 4 set, cells $11-$1E, $2C-$30, $34, $35 and $3C
// are drawn from bank 11 instead (0:$14D4): set 1 (metatiles 0-$15) with bit 4, the overworld; set 2 ($16-$2B) with only
// bit 3. The cutscene loader gives areas $6C, $8B, $8C, $AB and $AE set 1 too (6:$66FA).
const OUTDOOR_SCENES = [0x6c, 0x8b, 0x8c, 0xab, 0xae];
for (const [id, a] of areas.entries()) a.outdoor = a.flags & 0x10 || OUTDOOR_SCENES.includes(id) ? 1 : a.flags & 0x08 ? 2 : 0;

// ---------- tiles.png, 16 metatiles a row: the 256 of bank 15 (cell value v, FORMATS.md 4), the 44 outdoor ones of bank 11
// (tile 256 + n), then from tile 304 the 256 of bank 12, the items' (an item entry with byte 2 = v shows metatile v + $20).
// sprites.png: the 256 16x16 sprites of bank 13 (an actor of type t shows sprite = byte 1 of its record), colour 0 clear.
// Every one is four 2bpp tiles, top-left, bottom-left, top-right, bottom-right (FORMATS.md 4, 8, 9).
function sheet16(list, alpha) {
  const W = 256, H = 16 * Math.ceil(list.length / 16), ch = alpha ? 4 : 3, b = Buffer.alloc(W * H * ch);
  list.forEach((o, v) => {
    if (o === null) return;
    [[0, 0], [0, 8], [8, 0], [8, 8]].forEach(([tx, ty], t) => {
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const lo = rom[o + 16 * t + 2 * y], hi = rom[o + 16 * t + 2 * y + 1], c = ((hi >> (7 - x)) & 1) << 1 | ((lo >> (7 - x)) & 1);
        const p = ((16 * (v >> 4) + ty + y) * W + 16 * (v & 15) + tx + x) * ch;
        b[p] = SHADES[c][0]; b[p + 1] = SHADES[c][1]; b[p + 2] = SHADES[c][2];
        if (alpha) b[p + 3] = c ? 255 : 0;
      }
    });
  });
  return png(W, H, b, ch);
}
const range = (bank, n) => Array.from({length: n}, (_, i) => off(bank, 0x4000) + 64 * i);
writeFileSync(join(out, 'tiles.png'), sheet16([...range(15, 256), ...range(11, 44), null, null, null, null, ...range(12, 256)], false));
writeFileSync(join(out, 'sprites.png'), sheet16(range(13, 256), true));
// actor type records: 12 bytes at 1:$41F5 + 12 t (FORMATS.md 8); byte 1 is the sprite
const actorSprites = Array.from({length: 128}, (_, t) => rom[off(1, 0x41F5) + 12 * t + 1]);
// stats (FORMATS.md 8): byte 0 behaviour, byte 4 >= $80 contact damage 4 (low nibble + 1), byte 7 hit points, byte 11 size
const actorStats = Array.from({length: 128}, (_, t) => {
  const r = rom.subarray(off(1, 0x41F5) + 12 * t, off(1, 0x41F5) + 12 * t + 12);
  return {behaviour: r[0], hp: r[7], damage: r[4] >= 0x80 ? 4 * ((r[4] & 15) + 1) : null, attack: r[4] < 0x80 && r[4] ? r[4] : null, large: r[11] & 0xE0};
});

// ---------- talk (FORMATS.md 10): 5:$4616, the phrase dictionary up to the first $FF, then one block per speaker: id
// (= the actor type; signs 1-3 and the book 9 are map spots $40-$48), name up to $FE, then records (area, $01 = any; text)
// separated by $FE, $FF ending the speaker. Bytes < $46 are characters, $46-$EC phrase n - $46, $ED+ commands.
const CHARS = {0x01: ' ', 0x26: '.', 0x27: '?', 0x28: ',', 0x29: '!', 0x44: '-', 0x45: "'"};
for (let i = 0; i < 26; i++) { CHARS[0x0C + i] = String.fromCharCode(65 + i); CHARS[0x2A + i] = String.fromCharCode(97 + i); }
for (let i = 0; i < 10; i++) CHARS[0x02 + i] = String(i);
const CMDS = {0xFD: ['set flag', 1], 0xFC: ['clear flag', 1], 0xFB: ['if flag', 1], 0xFA: ['then', 0], 0xF9: ['else', 0], 0xF8: ['if test', 0],
  0xF7: ['if has item', 1], 0xF6: ['if coins >=', 2], 0xF5: ['pay coins', 2], 0xF4: ['give item', 1], 0xF3: ['add coins', 2], 0xF2: ['take item', 1],
  0xF1: ['if at', 2], 0xF0: ['menu', 0], 0xEF: ['menu 2', 0], 0xEE: ['run trigger', 2], 0xED: ['do', 1]};
// argument bytes of the command at b[i]: '$ED 2' also skips the next byte, '$ED $0A' reads two digits (the new sprite;
// TalkCmdAction, rov2_decompiled names/notes-c2.md)
const argc = (b, i) => { const k = CMDS[b[i]] ? CMDS[b[i]][1] : 0; return b[i] === 0xED ? k + (b[i + 1] === 2 ? 1 : b[i + 1] === 0x0A ? 2 : 0) : k; };
const phrases = [];
let to = off(5, 0x4616);
while (rom[to] !== 0xFF) { let e = to; while (rom[e]) e++; phrases.push(rom.subarray(to, e)); to = e + 1; }
// text as a list of pieces: strings, and {cmd, args} for commands; branches end with {cmd: 'end'}
function talkText(b, depth = 0, out = []) {
  for (let i = 0; i < b.length;) {
    const c = b[i++];
    if (c === 0) out.push({cmd: 'end'});
    else if (c < 0x46) out.push(CHARS[c] ?? '\uFFFD');
    else if (c < 0xED) { if (depth < 8) talkText(phrases[c - 0x46], depth + 1, out); }
    else { const cmd = CMDS[c] ? CMDS[c][0] : `cmd ${c.toString(16)}`, k = argc(b, i - 1); out.push({cmd, args: [...b.subarray(i, i + k)]}); i += k; }
  }
  return out;
}
const merge = list => list.reduce((acc, x) => typeof x === 'string' && typeof acc[acc.length - 1] === 'string' ? (acc[acc.length - 1] += x, acc) : (acc.push(x), acc), []);
const talk = {};
to++;
while (rom[to] !== 0xFF) {
  const id = rom[to++]; let e = to;
  while (rom[e] !== 0xFE && rom[e] !== 0xFF) e++;
  const name = talkText(rom.subarray(to, e)).filter(x => typeof x === 'string').join('').replace(/,/g, ' ').replace(/ +/g, ' ').trim(), recs = [];
  while (rom[e] === 0xFE) {
    to = e + 1; const area = rom[to++]; e = to;
    while (rom[e] !== 0xFE && rom[e] !== 0xFF) e += 1 + argc(rom, e);
    recs.push({area, text: merge(talkText(rom.subarray(to, e)))});
  }
  talk[id] = {name, talk: recs};
  to = e + 1;
}

writeFileSync(join(out, 'rov2.json'), JSON.stringify({talk, actorSprites, actorStats, overworld: {sections: [0, 1, 2, 3, 4, 5, 6, 7, 8], columns: 3, step: 23, size: 32, world: WORLD}, entrances, areas}));
const warps = areas.reduce((s, a) => s + a.entries.filter(e => e.kind === 3).length, 0);
console.log(`${areas.length} areas, ${areas.reduce((s, a) => s + a.entries.length, 0)} entries (${warps} warps), ${entrances.length} overworld entrances -> ${out}`);
