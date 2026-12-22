// Writes data/<uw1|uw2>/names.json from the game's DATA\STRINGS.PAK: what the Hero's journey (js/journey.js) needs to
// name the item ids and people of a journey log:
//   items   [name, plural] by item id (string block 4, "a_sack&sacks"), null where the game has none
//   people  {whoami: name} (string block 7, string whoami + 16)
// Usage: node tools/extract-uw-names.mjs uw1 <UW1 game folder>
//        node tools/extract-uw-names.mjs uw2 <UW2 game folder>
import {readFileSync, writeFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

// STRINGS.PAK (UW-Formats 3.3): a Huffman tree (word node count; char, parent, left, right a node, 255 for none), a
// table of blocks (word count; word number, long offset), and each block: word string count, word offsets, bit stream
export function readStrings(d) {
  const nodes = d.readUInt16LE(0), root = nodes - 1, table = 2 + nodes * 4, blocks = new Map();
  for (let i = 0, n = d.readUInt16LE(table); i < n; i++) {
    const at = table + 2 + i * 6, no = d.readUInt16LE(at), off = d.readUInt32LE(at + 2), count = d.readUInt16LE(off), out = [];
    for (let s = 0; s < count; s++) {
      let p = off + 2 + count * 2 + d.readUInt16LE(off + 2 + s * 2), bit = 7, str = '';
      while (str.length < 512) {
        let k = root;
        while (d[2 + k * 4 + 2] !== 255 && d[2 + k * 4 + 3] !== 255) {
          k = d[2 + k * 4 + (d[p] >> bit & 1 ? 3 : 2)];
          if (--bit < 0) { bit = 7; p++; }
        }
        const c = d[2 + k * 4];
        if (c === 0x7C || c === 255) break;
        str += String.fromCharCode(c);
      }
      out.push(str);
    }
    blocks.set(no, out);
  }
  return blocks;
}

export function names(d) {
  const b = readStrings(d);
  // "a_sack&sacks", "some_water", "Bragit": the article and the name are split by "_", the plural follows "&"
  const items = Array.from({length: 512}, (_, i) => {
    const s = (b.get(4)?.[i] || '').trim();
    if (!s) return null;
    const [one, many] = s.split('&').map(t => t.replace(/_/g, ' ').trim());
    return many ? [one, many] : [one];
  });
  const people = {};
  (b.get(7) || []).forEach((s, i) => { if (i > 16 && s.trim()) people[i - 16] = s.trim(); });
  return {items, people};
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [game, folder] = process.argv.slice(2);
  if (!['uw1', 'uw2'].includes(game) || !folder) { console.error('usage: node tools/extract-uw-names.mjs uw1|uw2 <game folder>'); process.exit(2); }
  const n = names(readFileSync(join(folder, 'DATA', 'STRINGS.PAK')));
  const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', game, 'names.json');
  writeFileSync(out, JSON.stringify(n));
  console.log(`${game}: ${n.items.filter(Boolean).length} item names, ${Object.keys(n.people).length} people -> data/${game}/names.json`);
}
