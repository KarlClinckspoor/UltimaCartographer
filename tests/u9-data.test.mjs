// Ultima IX: the reader the 3D viewer and the pictures share (u9viewer/data.js), and the 2D map list, on known facts.
// Usage: node --test tests/u9-data.test.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {pointAt, readTerrain, readObjects, waterOf} from '../u9viewer/data.js';
import {LAYERS, layerOf, describe, describeArea} from '../u9viewer/hidden.js';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'u9viewer', 'data');
const J = p => JSON.parse(readFileSync(join(DATA, p), 'utf8'));
const bytes = p => { const b = readFileSync(join(DATA, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const maps = J('manifest.json').maps, mapOf = id => maps.find(m => m.id === id);

test('maps that wrap go on at the opposite edge, others stop at it', () => {
  const m = {width: 10, height: 20};
  assert.equal(pointAt({...m, wraps: true}, -1, 20), 9);
  assert.equal(pointAt({...m, wraps: false}, -1, 20), 190);
  assert.ok(mapOf(9).wraps && !mapOf(4).wraps);
});

test('water: sea by Britannia’s coast, lava in Stonegate’s moat, and the throne above it', () => {
  const m = mapOf(9), {heights} = readTerrain(m, bytes('maps/9/terrain.bin')), w = waterOf(m, heights, bytes('maps/9/water.bin'));
  const block = (x, z) => w.blocks.find(b => b[0] === x >> 3 << 3 && b[1] === z >> 3 << 3);
  assert.equal(block(2, 512)[2], 0);
  assert.equal(block(644, 156)[2], 2);
  assert.ok(w.heights[pointAt(m, 644, 156)] > m.waterHeight / 32 + 2);
  // Lord British's throne (point 502, 554) stands high above the water of its block
  const throne = pointAt(m, 502, 554);
  assert.ok(heights[throne] / 32 > w.heights[throne] + 2);
});

test('objects: sizes, tints and opacities within bounds, and some of each', () => {
  const o = readObjects(bytes('maps/9/objects.bin'));
  assert.ok(o.size.every(s => s > 0) && o.tint.every(t => t >= 0 && t <= 1));
  const list = J('maps/9/objects.json');
  let clear = 0, tinted = 0;
  for (let i = 0; i < o.n; i++) { if (o.tint[i * 4 + 3] < 1) { clear++; assert.ok(list[o.idx[i]].flags & 0x1000); } if (o.tint[i * 4] + o.tint[i * 4 + 1] + o.tint[i * 4 + 2] < 3) tinted++; }
  assert.ok(clear > 500 && tinted > 50, `${clear} see-through, ${tinted} tinted`);
});

test('what the game never shows is not drawn: markers and zones (flag 0x40000), light sources', () => {
  for (const id of [9, 16, 47]) for (const o of J(`maps/${id}/objects.json`))
    if (o.flags & 0x40000 || (o.type === 1510 && o.flags & 0x1000)) assert.equal(o.drawn, false, `map ${id}: ${o.name || o.type}`);
});

test('the ways between the places Britannia leads to land inside their maps', () => {
  const reached = maps.filter(m => m.reached);
  assert.equal(reached.length, 29);
  for (const m of reached) for (const l of J(`maps/${m.id}/links.json`)) {
    const to = mapOf(l.toMap);
    if (!to) continue;
    assert.ok(to.reached, `${m.id} to ${l.toMap}`);
    if (l.toX != null) assert.ok(l.toX >= 0 && l.toX < to.width && l.toRow >= 0 && l.toRow < to.height, `${m.id} to ${l.toMap}`);
  }
});

test('generators: 27 of 459 start switched off, and each says what it makes', () => {
  let n = 0, off = 0;
  for (const m of maps) for (const o of J(`maps/${m.id}/objects.json`)) if (o.type === 3803) {
    n++; if (o.flags & 0x4000) off++;
    assert.equal(layerOf(o), 'spawns');
    assert.doesNotMatch(describe(o).title + describe(o).text, /undefined|null|NaN/);
  }
  assert.deepEqual([n, off], [459, 27]);
  const goblins = {type: 3803, flags: 0x4000, spawn: {type: 192, name: 'Goblin Grunt', chance: 40, most: 2, link: 0}};
  assert.equal(describe(goblins).title, 'Generator: Goblin Grunt');
  assert.match(describe(goblins).text, /40% chance of one, unless 2 are already within 15 squares\. Switched off/);
  assert.match(describe({...goblins, spawn: {...goblins.spawn, type: 0}}).text, /^Never/);
});

test('thirteen areas fill themselves, twelve of them in Britannia', () => {
  assert.equal(maps.flatMap(m => m.areas).length, 13);
  const a = mapOf(9).areas.find(q => q.area === 69);
  assert.deepEqual(describeArea(a), {title: 'Spawn area: Bandit, Wolf', text: 'Each time a part of it loads: 76% chance of a creature at a random spot. Which one: Bandit (67%), Wolf (33%). It is gone again once you are far away.'});
});

test('every object the game doesn’t show is in a layer, and no other but generators and zones', () => {
  const ids = new Set(LAYERS.map(l => l.id));
  for (const id of [9, 47]) for (const o of J(`maps/${id}/objects.json`)) {
    const l = layerOf(o);
    assert.ok(o.drawn ? l === null || l === 'spawns' || l === 'zones' : ids.has(l), `map ${id}: ${o.name || o.type}`);
    if (l) assert.doesNotMatch(describe(o).title + describe(o).text, /undefined|null|NaN/);
  }
});
