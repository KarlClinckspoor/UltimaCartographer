// Ultima: Runes of Virtue II (Game Boy): the extraction (tools/extract-rov2.mjs) against facts rov2_decompiled's
// docs/FORMATS.md states, and the overworld sections' overlaps.
// Usage: node tests/rov2-data.test.mjs
import {readFileSync, existsSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'rov2');
let pass = 0, fail = 0;
const check = (name, ok) => { if (ok) pass++; else { fail++; console.log('FAIL', name); } };
if (!existsSync(join(root, 'rov2.json'))) {
  console.log('skipped: no data/rov2 (run node tools/extract-rov2.mjs <rom.gb>)');
  process.exit(0);
}
const d = JSON.parse(readFileSync(join(root, 'rov2.json')));

// ---------- areas (FORMATS.md 1-2) ----------
check(`184 areas (got ${d.areas.length})`, d.areas.length === 184);
check('every area has width x height cells', d.areas.every(a => a.cells.length === 2 * a.width * a.height));
const sizes = {};
for (const a of d.areas) sizes[`${a.width}x${a.height}`] = (sizes[`${a.width}x${a.height}`] || 0) + 1;
check(`sizes 104 16x16, 15 32x16, 16 16x32, 49 32x32 (got ${JSON.stringify(sizes)})`,
  sizes['16x16'] === 104 && sizes['32x16'] === 15 && sizes['16x32'] === 16 && sizes['32x32'] === 49);
check('areas 00-08 are the 32 x 32 overworld sections with flag bit 4', d.areas.slice(0, 9).every(a => a.width === 32 && a.height === 32 && a.flags & 0x10));
check('no other area has flag bit 4', d.areas.slice(9).every(a => !(a.flags & 0x10)));

// ---------- entries (FORMATS.md 3) ----------
const entries = d.areas.flatMap(a => a.entries), warps = entries.filter(e => e.kind === 3);
check(`3,163 entries (got ${entries.length})`, entries.length === 3163);
check(`333 warps (got ${warps.length})`, warps.length === 333);
check('every warp leads to an area', warps.every(e => e.value < d.areas.length));
check('every warp is inside its area', d.areas.every(a => a.entries.every(e => e.kind !== 3 || e.x < a.width && e.y < a.height)));
check(`24 overworld entrances (got ${d.entrances.length})`, d.entrances.length === 24 && d.entrances.every(e => e.to < d.areas.length));

// ---------- where warps land (FORMATS.md 6) ----------
const W = d.overworld.world, isSection = id => (d.areas[id].flags & 0x10) !== 0;
const kinds = {entry: 0, britannia: 0, same: 0};
for (const a of d.areas) for (const e of a.entries) if (e.kind === 3) kinds[e.land.same ? 'same' : isSection(e.value) ? 'britannia' : 'entry']++;
check(`290 warps land on an entry, 32 in Britannia, 11 keep their square (got ${JSON.stringify(kinds)})`, kinds.entry === 290 && kinds.britannia === 32 && kinds.same === 11);
const sameBack = d.areas.flatMap(a => a.entries.filter(e => e.kind === 3 && e.land.same &&
  d.areas[e.value].entries.some(t => t.kind === 3 && t.value === a.id && t.x === e.land.x && t.y === e.land.y)));
check(`10 of the 11 that keep their square land on stairs straight back; 5D (10, 17) is one-way (got ${sameBack.length})`, sameBack.length === 10);
check('every landing is inside its map', d.areas.every(a => a.entries.every(e => e.kind !== 3 ||
  (isSection(e.value) ? e.land.x < W && e.land.y < W : e.land.x < d.areas[e.value].width && e.land.y < d.areas[e.value].height))));
check('every arrival names an entry of its destination', d.areas.every(a => a.entries.every(e => e.kind !== 3 || e.land.same || isSection(e.value) ||
  e.arrive < d.areas[e.value].entries.length)));
const back = d.areas.reduce((n, a) => n + a.entries.filter(e => e.kind === 3 && !e.land.same && !isSection(e.value) &&
  d.areas[e.value].entries.some(t => t.kind === 3 && t.value === a.id && t.x === e.land.x && t.y === e.land.y)).length, 0);
check(`240 warps land on a warp that leads straight back (got ${back})`, back === 240);
const lb = d.entrances.find(e => e.to === 0x5D);
check(`Lord British's castle (5D) is entrance 1, on cell (26, 36) (got ${lb && [lb.index, lb.x, lb.y]})`, lb && lb.index === 1 && lb.x === 26 && lb.y === 36);
check('leaving the castle (5D, warp at 21,27) lands on its entrance', d.areas[0x5D].entries.some(e => e.x === 21 && e.y === 27 && e.land.x === 26 && e.land.y === 36));
check('every entrance leads to an area and lands on an entry there', d.entrances.every(e => !isSection(e.to) && e.land.x < d.areas[e.to].width && e.land.y < d.areas[e.to].height));
const sameSpot = new Set(d.entrances.map(e => `${e.x},${e.y}`));
check('the 24 entrances are on 24 different cells', sameSpot.size === 24);

// ---------- places and names (FORMATS.md 7) ----------
const named = d.areas.filter(a => a.name).map(a => `${a.id.toString(16)}:${a.name}`).join('|');
check(`the 8 cavern names and 13 town names (got ${named})`, named === '9:The Cavern of Hatred|b:Britain|d:Trinsic|f:The Lyceum|12:Jhelom|13:Yew|14:New Magincia|15:Skara Brae|16:Minoc|17:Moonglow|1b:Empath Abbey|1e:Serpent\'s Hold|29:Cavern of Dishonor|2e:Buccaneer\'s Den|2f:Cave of Selfishness|35:Cavern of Injustice|43:The Cavern of Deceit|57:Cavern of Cowardice|6d:The Cavern of Pride|88:Great Stygian Abyss|af:Origin');

// ---------- talk (FORMATS.md 10) ----------
const words = sp => sp.talk.map(r => r.text.filter(x => typeof x === 'string').join('')).join(' ');
check('46 speakers, each named', Object.keys(d.talk).length === 46 && Object.values(d.talk).every(s => s.name));
check('the speaker id is the actor type: 87 Lord British, 88 Sherry, 89 Chuckles, 90 Nystul',
  d.talk[87].name === 'Lord British' && d.talk[88].name === 'Sherry the Mouse' && d.talk[89].name === 'Chuckles the Jester' && d.talk[90].name === 'Nystul the Wizard');
check('the sign of Yew (area 13) welcomes to the City of Justice', d.talk[1].talk.some(r => r.area === 0x13 && words({talk: [r]}).includes('Welcome to Yew, the City of Justice.')));
check('every character of the talk decodes', Object.values(d.talk).every(s => !words(s).includes('\uFFFD')));

// ---------- stats and conditions (FORMATS.md 8, 9) ----------
check('hit points as measured: bat 8, slime 64, tiger 72, spider 40', [0, 11, 12, 29].map(t => d.actorStats[t].hp).join() === '8,64,72,40');
check('contact damage as measured: bat 4, snake 8, tiger 12, spider 20', [0, 2, 12, 29].map(t => d.actorStats[t].damage).join() === '4,8,12,20');
const gated = d.areas.flatMap(a => a.entries.filter(e => e.onlyIf).map(e => ({a, e})));
check('29 entries depend on a flag', gated.length === 29);

// ---------- events (FORMATS.md 3) ----------
check('1,485 event records', d.areas.reduce((s, a) => s + (a.events || []).length, 0) === 1485);
const lateActors = d.areas.flatMap(a => a.entries.filter(e => e.kind === 1 && e.value >= 0x80));
check('events make 172 of the 181 actors with byte 2 bit 7 set', lateActors.length === 181 && lateActors.filter(e => e.madeBy).length === 172);
const a26 = d.areas[0x26], arrows = a26.events.filter(ev => ev.trigger === 0x51).flatMap(ev => ev.ops.map(o => a26.entries[o.make]));
check('area 26: walking into cell $51 makes the 8 arrow traps ($80/$85) around it', arrows.length === 8 && arrows.every(e => e.kind === 2 && (e.value & 0xF0) === 0x80) &&
  new Set(arrows.map(e => e.arrive >> 1)).size === 8);
check('area 0B: event cell $D6 is drawn as a chest ($47)', d.areas[0x0B].disguise[1] === 0x47);
check('Lord Tholden (type 92) is in Britain at (16, 6) only once flag 1 is set',
  gated.some(({a, e}) => a.id === 0x0B && e.kind === 1 && e.value === 92 && e.x === 16 && e.y === 6 && e.onlyIf.flag === 1 && e.onlyIf.when === 'set'));
const placed = d.areas.filter(a => a.place.length);
check(`157 areas belong to a place (got ${placed.length})`, placed.length === 157 && placed.every(a => !isSection(a.id)));
check('area 11 is shared by entrances 1-9', d.areas[0x11].place.join() === '1,2,3,4,5,6,7,8,9');
check('Lord British\'s castle (entrance 1) is areas 5C-5F', d.areas.filter(a => a.place.join() === '1').map(a => a.id).join() === [0x5C, 0x5D, 0x5E, 0x5F].join());
check('every area that leaves for Britannia belongs to exactly the entrance it lands on', d.areas.every(a => a.entries.every(e => e.kind !== 3 || isSection(a.id) || !isSection(e.value) ||
  a.place.length === 1 && d.entrances[a.place[0]].x === e.land.x && d.entrances[a.place[0]].y === e.land.y)));

// ---------- actors (FORMATS.md 8) ----------
const actors = d.areas.flatMap(a => a.entries.filter(e => e.kind === 1 && e.value < 0x80).map(e => ({...e, a})));
check(`1,308 actor entries with byte 2 bit 7 clear (got ${actors.length})`, actors.length === 1308);
check(`113 actor types (got ${new Set(actors.map(e => e.value)).size})`, new Set(actors.map(e => e.value)).size === 113);
check('every actor entry is inside its area, but the 4 on a random square (field bit 0)', actors.every(e => e.arrive & 1 || e.x < e.a.width && e.y < e.a.height) && actors.filter(e => e.arrive & 1).length === 4);

// ---------- Britannia: neighbouring sections share 9 columns or rows, cell for cell (FORMATS.md 1) ----------
const {sections, columns, step, size} = d.overworld, cell = (k, x, y) => d.areas[sections[k]].cells.substr(2 * (y * size + x), 2);
let same = 0, total = 0;
for (let k = 0; k < sections.length; k++) {
  const right = k % columns < columns - 1 ? k + 1 : -1, below = k + columns < sections.length ? k + columns : -1;
  for (let y = 0; y < size; y++) for (let x = step; x < size; x++) {
    if (right >= 0) { total++; same += cell(k, x, y) === cell(right, x - step, y); }
    if (below >= 0) { total++; same += cell(k, y, x) === cell(below, y, x - step); }
  }
}
check(`the sections' overlaps agree (${same} of ${total} cells)`, same === total && total === 12 * 9 * 32);
// and the map wraps: placed on a 69 x 69 torus, every cell written twice agrees
const torus = new Map();
let clash = 0;
sections.forEach((id, k) => { for (let i = 0; i < size * size; i++) {
  const key = `${((k % columns) * step + i % size) % W},${(Math.floor(k / columns) * step + Math.floor(i / size)) % W}`, v = cell(k, i % size, Math.floor(i / size));
  if (torus.has(key) && torus.get(key) !== v) clash++;
  torus.set(key, v);
} });
check(`Britannia wraps at 69 (${torus.size} cells, ${clash} clashes)`, torus.size === W * W && clash === 0);

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
