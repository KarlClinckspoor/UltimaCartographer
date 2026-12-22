// The Hero's journey's marker (js/journey.js): the smiling face Ultima Underworld has as the picture of object 127,
// the adventurer, which is the player (OBJECTS.GR picture 127), drawn at twice its size into img/hero.png.
// Usage: node tools/make-hero.mjs <UW1 DATA folder>
// OBJECTS.GR: type 1, a count, offsets; each picture type 8 (4 bits a pixel, packed): width, height, an auxiliary palette
// (16 entries of ALLPALS.DAT into PALS.DAT palette 0), a size in nibbles, the nibbles, high one first. Packed: repeats and
// runs in turn, each begun by a count (a nibble; 0: the next two; 0 again: the next three). A repeat is a colour, count
// times; its count 1 means none here, and 2 that a count follows of repeats in a row. Colour 0 is see-through.
import {readFileSync, writeFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {png} from './png.mjs';

const dir = process.argv[2];
if (!dir) { console.error('usage: node tools/make-hero.mjs <UW1 DATA folder>'); process.exit(1); }
const gr = readFileSync(join(dir, 'OBJECTS.GR')), pal = readFileSync(join(dir, 'PALS.DAT')), aux = readFileSync(join(dir, 'ALLPALS.DAT'));
const o = gr.readUInt32LE(3 + 127 * 4), w = gr[o + 1], h = gr[o + 2], ap = gr[o + 3];
if (gr[o] !== 8) throw new Error(`object 127's picture is type ${gr[o]}, not 8`);
let at = 0;
const nibble = () => { const v = gr[o + 6 + (at >> 1)]; return at++ & 1 ? v & 15 : v >> 4; };
const count = () => nibble() || (nibble() << 4 | nibble()) || (nibble() << 8 | nibble() << 4 | nibble());
const px = [], repeat = n => { for (const c = nibble(); n > 0; n--) px.push(c); };
while (px.length < w * h) {
  const n = count();
  if (n === 2) for (let k = count(); k > 0; k--) repeat(count());
  else if (n > 1) repeat(n);
  if (px.length < w * h) for (let k = count(); k > 0; k--) px.push(nibble());
}
const S = 2, out = Buffer.alloc(w * S * h * S * 4);
for (let y = 0; y < h * S; y++) for (let x = 0; x < w * S; x++) {
  const n = px[(y / S | 0) * w + (x / S | 0)];
  if (!n) continue;
  const c = aux[ap * 16 + n], q = (y * w * S + x) * 4;
  out[q] = pal[c * 3] * 4; out[q + 1] = pal[c * 3 + 1] * 4; out[q + 2] = pal[c * 3 + 2] * 4; out[q + 3] = 255;
}
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'img', 'hero.png'), png(w * S, h * S, out, 4));
console.log(`img/hero.png: ${w * S} x ${h * S}`);
