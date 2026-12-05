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
check(`24 overworld entrances (got ${d.entrances.length})`, d.entrances.length === 24 && d.entrances.every(v => v < d.areas.length));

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

console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
