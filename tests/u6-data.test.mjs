// Checks data/u6, data/se and data/md (from tools/extract-u6.mjs) against the decompilations' sources.
// Usage: node tests/u6-data.test.mjs
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
let pass = 0, fail = 0;
const check = (name, ok) => { if (ok) pass++; else { fail++; console.log('FAIL', name); } };
const load = g => ({...JSON.parse(readFileSync(join(root, g, `${g}.json`))), bin: n => readFileSync(join(root, g, n))});
// object blocks: count, then 8-byte records (object.c, u6.h struct coord)
function objects(b, blocks) {
  const out = [];
  for (let o = 0, k = 0; k < blocks && o < b.length; k++) {
    const n = b.readUInt16LE(o); o += 2;
    for (let i = 0; i < n; i++, o += 8) out.push({status: b[o], x: b.readUInt16LE(o + 1) & 0x3FF, y: (b.readUInt16LE(o + 2) >> 2) & 0x3FF, z: b[o + 3] >> 4, type: b.readUInt16LE(o + 4) & 0x3FF, frame: b.readUInt16LE(o + 4) >> 10, qual: b[o + 7]});
  }
  return out;
}

for (const g of ['u6', 'se', 'md']) {
  const d = load(g);
  check(`${g}: map is 64 superchunks + 5 levels`, d.bin('map.bin').length === 64 * 0x180 + 5 * 0x600);
  check(`${g}: 1024 chunks`, d.bin('chunks.bin').length === 1024 * 64);
  check(`${g}: tile names`, d.look[0] === 'Nothing' && d.look.length === 2048);
  check(`${g}: objlist holds the NPC tables and game state`, d.bin('objlist.bin').length > 0x100 * 3 + 0x400);
  const all = objects(d.bin('objblk.bin'), 64).concat(objects(d.bin('dngblk.bin'), 5));
  check(`${g}: objects on the map stay in it`, all.filter(r => !(r.status & 0x18)).every(r => r.z <= 5 && (r.z === 0 || (r.x < 256 && r.y < 256))));
  // (Martian Dreams also parks some people on a level 6 that has no map; they are not drawn)
  // animation (gameloop.c AnimateTilesAndActors): every frame shown and every changing tile has its pixels
  const a = d.anim;
  check(`${g}: animation frames have pixels`, a && a.tiles.every(([t, first, mask, shift]) => a.dyn.includes(t) && Array.from({length: (mask >> shift) + 1}, (_, k) => first + k).every(f => a.pix[f])));
  check(`${g}: changing tiles have pixels`, a.dyn.every(t => a.pix[t] || a.tiles.some(e => e[0] === t)));
  check(`${g}: schedules point at real squares`, d.schedule.flat().filter(e => e[4] <= 5).every(e => e[4] === 0 || (e[2] < 256 && e[3] < 256)));
}

// Ultima VI
{
  const d = load('u6');
  check('U6: Lord British is NPC 5', d.talk[5].name === 'Lord British');
  check('U6: Lord British sits on his throne at 8:00 (307, 348)', JSON.stringify(d.schedule[5][0]) === JSON.stringify([8, 0x92, 307, 348, 0]));
  // gamestat.c MoonstonePos: the moongates of a new game
  const ol = d.bin('objlist.bin'), ms = Array.from({length: 8}, (_, i) => [0, 2, 4].map(k => ol.readUInt16LE(7153 + 0x2A + i * 6 + k)));
  check('U6: moonstones', JSON.stringify(ms) === JSON.stringify([[0x3A7, 0x106, 0], [0x1F7, 0x166, 0], [0x09F, 0x3AE, 0], [0x127, 0x026, 0], [0x33F, 0x0A6, 0], [0x147, 0x336, 0], [0x017, 0x016, 1], [0x397, 0x3A6, 0]]));
  check('U6: the game starts at 8:00 on 4/7/161 with karma 75', ol[7153 + 3] === 8 && ol[7153 + 4] === 4 && ol[7153 + 5] === 7 && ol.readUInt16LE(7153 + 6) === 161 && ol[7153 + 8] === 75);
  check("U6: book 55 is Iolo's Place", d.books[54] === "Iolo's Place");
  check('U6: water tiles 8-F cycle 8 frames from 1C0h (ANIMDATA)', d.anim.tiles.filter(e => e[0] >= 8 && e[0] <= 15).every(e => e[1] === 0x1C0 + (e[0] - 8) * 8 && e[2] === 0xE && e[3] === 1));
  check('U6: chains, cranks and bells are still at the start (console.c GAME_Load)', ![0x3F1, 0x3FC].some(t => d.anim.tiles.some(e => e[0] === t)));
  check('U6: 32 shore tiles with ANIMMASK masks', d.anim.shore.src.length === 32 && Buffer.from(d.anim.shore.masks, 'base64').length === 2048);
  check('U6: every conversation has a name', Object.values(d.talk).every(t => t.name));
  // map.c PartyChangeLevel: down from the surface divides the chunk coordinates by 4; the ladder up on level 1
  // multiplies them back and adds 8 or 16 by the bits of its quality. Each way down must lead to a way up back home.
  const all = objects(d.bin('objblk.bin'), 64).concat(objects(d.bin('dngblk.bin'), 5)).filter(r => !(r.status & 0x18));
  const downs = all.filter(r => r.z === 0 && (r.type === 0x134 || r.type === 0x146 || (r.type === 0x131 && r.frame === 0)));
  let ok = 0;
  for (const r of downs) {
    const x = ((r.x >> 2) & 0xF8) + (r.x & 7), y = ((r.y >> 2) & 0xF8) + (r.y & 7);
    const up = all.find(u => u.z === 1 && u.x === x && u.y === y && u.type === 0x131 && u.frame === 1);
    if (up && ((up.x << 2) & 0x3E0) + (up.x & 7) + (up.qual & 1 ? 8 : 0) + (up.qual & 2 ? 16 : 0) === r.x && ((up.y << 2) & 0x3E0) + (up.y & 7) + (up.qual & 4 ? 8 : 0) + (up.qual & 8 ? 16 : 0) === r.y) ok++;
  }
  console.log(`U6: ${ok} of ${downs.length} ways down lead to a ladder back to the same square`);
  check(`U6: ways down with a matching ladder back (${ok} of ${downs.length})`, downs.length >= 20 && ok >= downs.length * 0.9);
  // npctrack.c DungeonNames: the seven dungeons each have an entrance of their quality on the surface
  for (let q = 1; q <= 7; q++) check(`U6: entrance of dungeon ${q}`, all.some(r => r.z === 0 && (r.type === 0x134 || r.type === 0x146) && r.qual === q));
  // runic text: % comes only just before ^ (EA) or \ (EE), so the translation can drop it (engine.js translit)
  const runic = d.books.flatMap(b => b.match(/<[^>]*>/g) || []).join('');
  check('U6: % in runes only before EA or EE', /%/.test(runic) && !/%(?![\\^])/.test(runic) && (runic.match(/%/g).length === (runic.match(/[\\^]/g) || []).length));
  // eggs (0x14F) hold what they hatch: the drake egg at 569, 340
  const recs = [];
  for (const [b, n] of [[d.bin('objblk.bin'), 64], [d.bin('dngblk.bin'), 5]]) for (let o = 0, k = 0; k < n; k++) {
    const block = [], cnt = b.readUInt16LE(o); o += 2;
    for (let i = 0; i < cnt; i++, o += 8) block.push({status: b[o], assoc: b.readUInt16LE(o + 1), x: b.readUInt16LE(o + 1) & 0x3FF, y: (b.readUInt16LE(o + 2) >> 2) & 0x3FF, type: b.readUInt16LE(o + 4) & 0x3FF, qty: b[o + 6]});
    recs.push(block);
  }
  const egg = recs.flat().find(r => r.type === 0x14F && !(r.status & 0x18) && r.x === 569 && r.y === 340);
  const inEgg = egg && recs.find(bl => bl.includes(egg)).filter((r, i, bl) => (r.status & 0x18) === 8 && bl[r.assoc] === egg);
  check('U6: the egg at 569, 340 hatches a drake', inEgg?.length === 1 && d.look[d.baseTile[inEgg[0].type]] === 'drake');
}

// The Savage Empire and Martian Dreams
{
  const se = load('se'), md = load('md');
  check('SE: Dokray', Object.values(se.talk).some(t => t.name === 'Dokray'));
  check('MD: Spector', Object.values(md.talk).some(t => t.name === 'Spector'));
  check('MD: Nellie Bly', Object.values(md.talk).some(t => t.name === 'Nellie Bly'));
  check('MD: 31 texts in MDTEXT.LZC', md.books.length === 31 && md.books[0].startsWith('BULLFIGHTING'));
}
// Ultima VI locks and keys (objcmd.c UseKeyOrLockpick): a key opens the door or chest whose quality matches its own
{
  const d = load('u6'), all = objects(d.bin('objblk.bin'), 64).concat(objects(d.bin('dngblk.bin'), 5));
  const keys = new Set(all.filter(r => r.type === 0x040 && r.qual).map(r => r.qual));
  const locks = new Set(all.filter(r => !(r.status & 0x18) && r.type >= 0x129 && r.type <= 0x12C && r.qual).map(r => r.qual));
  check('U6: keys 2-14 lie somewhere in the world', [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].every(q => keys.has(q)));
  check('U6: every key fits a door', [...keys].every(q => locks.has(q)));
  check('U6: only lock 1 (Lord British gives its key) and 255 have no key', JSON.stringify([...locks].filter(q => !keys.has(q)).sort((a, b) => a - b)) === '[1,255]');
  check('U6: the jail keys 7-10 fit the four cell doors around the desk', [7, 8, 9, 10].every(q => all.some(r => r.type === 0x12C && r.qual === q && Math.abs(r.x - 235) <= 4 && Math.abs(r.y - 182) <= 2)));
  const dex = n => d.bin('objlist.bin')[0xA00 + n];
  check('U6: Dupre, Shamino and Iolo start with DEX 20, 23, 26', dex(2) === 20 && dex(3) === 23 && dex(4) === 26);
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
