// Checks the U9 editor's export (u9viewer/data) against EXPORT.md: references, bounds, sizes.
// Usage: node u9viewer/tools/check-export.mjs [data folder]
import {readFileSync, readdirSync, statSync, existsSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

const dir = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const J = p => JSON.parse(readFileSync(join(dir, p), 'utf8'));
let pass = 0, fail = 0;
const check = (name, ok, more = '') => { if (ok) pass++; else { fail++; console.log('FAIL', name, more); } };
const size = p => statSync(join(dir, p)).size;
const mb = n => (n / 1048576).toFixed(1) + ' MB';

const man = J('manifest.json');
check('format u9web v4', man.format === 'u9web' && man.version === 4);
for (const f of man.textures.terrain.files) check(`exists ${f}`, existsSync(join(dir, f)));
const arrays = man.textures.model;
for (const a of arrays) { for (const f of a.files) check(`exists ${f}`, existsSync(join(dir, f))); check(`modes ${a.size}`, size(a.modes) === a.count, `${size(a.modes)} vs ${a.count}`); }
const terrainLayers = man.textures.terrain.count;

// models
const mj = J('models.json'), mb_ = readFileSync(join(dir, 'models.bin'));
const vb = mj.vertexBytes || 32;
check('models.bin = vertices + indices', mb_.length === mj.vertexCount * vb + mj.indexCount * 4, `${mb_.length} vs ${mj.vertexCount * vb + mj.indexCount * 4}`);
let badTex = 0, badIdx = 0, lods = 0, tris = 0;
const dv = new DataView(mb_.buffer, mb_.byteOffset, mb_.byteLength);
for (let v = 0; v < mj.vertexCount; v++) {
  const t = dv.getUint16(v * vb + 24, true);
  if (t === 0xFFFF) continue;
  const a = arrays[t >> 12];
  if (!a || (t & 0xFFF) >= a.count) badTex++;
}
const models = mj.models;
for (const [id, m] of Object.entries(models)) for (const l of m.lods) {
  lods++; tris += l.indexCount / 3;
  const base = mj.indexOffset + l.firstIndex * 4;
  for (let i = 0; i < l.indexCount; i += Math.max(1, Math.floor(l.indexCount / 64))) {
    const v = l.baseVertex + dv.getUint32(base + i * 4, true);
    if (v >= mj.vertexCount) { badIdx++; break; }
  }
}
check('texture references point at real layers', badTex === 0, `${badTex} bad`);
check('indices point at real vertices', badIdx === 0, `${badIdx} LODs bad`);
console.log(`models: ${Object.keys(models).length}, LODs ${lods}, triangles ${Math.round(tris).toLocaleString()}, vertices ${mj.vertexCount.toLocaleString()}`);

// maps
let totals = {terrain: 0, objectsBin: 0, objectsJson: 0, links: 0};
for (const m of man.maps) {
  const p = `maps/${m.id}/`;
  const t = readFileSync(join(dir, p + 'terrain.bin')), tv = new DataView(t.buffer, t.byteOffset, t.byteLength);
  const cc = tv.getUint32(0, true), tiles = m.tilesX * m.tilesY;
  const ok = t.length === 4 + cc * 1024 + tiles * 2;
  check(`map ${m.id}: terrain.bin size`, ok, `${t.length} vs ${4 + cc * 1024 + tiles * 2}`);
  if (ok) {
    let badChunk = 0, badLayer = 0;
    for (let i = 0; i < tiles; i++) if (tv.getUint16(4 + cc * 1024 + i * 2, true) >= cc) badChunk++;
    for (let i = 0; i < cc * 256; i++) { const l = tv.getUint32(4 + i * 4, true) >>> 16; if (l !== 0xFFFF && l >= terrainLayers) badLayer++; }
    check(`map ${m.id}: chunk indices`, badChunk === 0, `${badChunk}`);
    check(`map ${m.id}: terrain layers`, badLayer === 0, `${badLayer}`);
  }
  const ob = readFileSync(join(dir, p + 'objects.bin')), od = new DataView(ob.buffer, ob.byteOffset, ob.byteLength);
  const oj = J(p + 'objects.json'), n = ob.length / 36;
  check(`map ${m.id}: objects.bin whole records`, ob.length % 36 === 0);
  check(`map ${m.id}: objects count`, oj.length === m.objects, `${oj.length} vs ${m.objects}`);
  let missingModel = 0, outside = 0, badQ = 0, unsorted = 0, badRef = 0, badScale = 0, badTint = 0, prev = -1;
  for (let i = 0; i < n; i++) {
    const o = i * 36, x = od.getFloat32(o, true), z = od.getFloat32(o + 8, true);
    const q = [0, 1, 2, 3].map(k => od.getInt16(o + 12 + k * 2, true) / 32767), len = Math.hypot(...q);
    const model = od.getUint16(o + 20, true), idx = od.getUint16(o + 22, true);
    if (!models[model]) missingModel++;
    if (x < -1 || z < -1 || x > m.width + 1 || z > m.height + 1) outside++;
    if (Math.abs(len - 1) > 0.01) badQ++;
    if (model < prev) unsorted++; prev = model;
    if ([24, 26, 28].some(k => !od.getUint16(o + k, true)) ) badScale++;
    if (od.getUint16(o + 30, true) > 0x7FFF || od.getUint8(o + 32) < 2 || od.getUint8(o + 33) || od.getUint16(o + 34, true)) badTint++;
    if (idx >= oj.length || !oj[idx].drawn) badRef++;
  }
  check(`map ${m.id}: drawn objects have models`, missingModel === 0, `${missingModel}`);
  check(`map ${m.id}: objects inside the map`, outside === 0, `${outside}`);
  check(`map ${m.id}: unit quaternions`, badQ === 0, `${badQ}`);
  check(`map ${m.id}: scales above zero`, badScale === 0, `${badScale}`);
  check(`map ${m.id}: tints and opacities`, badTint === 0, `${badTint}`);
  check(`map ${m.id}: grouped by model`, unsorted === 0, `${unsorted}`);
  check(`map ${m.id}: index into objects.json`, badRef === 0, `${badRef}`);
  const hb = readFileSync(join(dir, p + 'hidden.bin')), hv = new DataView(hb.buffer, hb.byteOffset, hb.byteLength);
  let badHidden = 0;
  for (let i = 0; i + 36 <= hb.length; i += 36) { const idx = hv.getUint16(i + 22, true); if (!models[hv.getUint16(i + 20, true)] || !oj[idx] || oj[idx].drawn) badHidden++; }
  check(`map ${m.id}: hidden.bin`, hb.length % 36 === 0 && badHidden === 0, `${badHidden}`);
  check(`map ${m.id}: generators, zones and sensors`, oj.every(o => o.fixed ? !o.spawn && !o.box : o.type === 3803 ? o.spawn && o.spawn.type >= 0 && o.spawn.chance >= 0 && o.spawn.most >= 0
    : o.type === 1111 || o.type === 5608 ? o.box?.length === 3 && o.box.every(v => v > 0) && o.who >= 0 && o.who <= 3 : o.type !== 5113 || (o.near >= 0 && o.far >= 0)));
  check(`map ${m.id}: spawn areas`, m.areas.every(a => a.creatures.length && a.boxes.length && a.boxes.every(([x0, z0, x1, z1]) => x0 < x1 && z0 < z1 && x0 >= 0 && z0 >= 0 && x1 <= m.width && z1 <= m.height)));
  const wb = readFileSync(join(dir, p + 'water.bin')), wv = new DataView(wb.buffer, wb.byteOffset, wb.byteLength);
  let badWater = 0;
  for (let i = 0; i + 136 <= wb.length; i += 136) if (wv.getUint16(i, true) >= m.width / 8 || wv.getUint16(i + 2, true) >= m.height / 8 || wv.getUint16(i + 4, true) > 3 || wv.getUint16(i + 6, true) > 1) badWater++;
  check(`map ${m.id}: water.bin`, wb.length % 136 === 0 && badWater === 0, `${badWater}`);
  check(`map ${m.id}: fogs and flags`, Array.isArray(m.fogs) && m.fogs.every(f => f.colour.length === 3 && f.range > 0) && [m.wraps, m.underground, m.reached].every(b => typeof b === 'boolean'));
  const lj = J(p + 'links.json');
  check(`map ${m.id}: links count`, lj.length === m.links, `${lj.length} vs ${m.links}`);
  check(`map ${m.id}: link destinations are maps`, lj.every(l => l.toMap == null || man.maps.some(q => q.id === l.toMap)), JSON.stringify(lj.find(l => l.toMap != null && !man.maps.some(q => q.id === l.toMap))));
  totals.terrain += t.length; totals.objectsBin += ob.length; totals.objectsJson += size(p + 'objects.json'); totals.links += size(p + 'links.json');
}
// the pictures of the 2D maps (make-pictures.mjs)
const pics = J('pictures.json');
for (const m of man.maps) {
  const q = pics[m.id], files = q ? ['map.webp'] : [];
  for (const s of q?.levels || []) for (let y = 0; y * q.block < m.height * s; y++) for (let x = 0; x * q.block < m.width * s; x++) files.push(`map-${s}-${x}-${y}.webp`);
  const lost = files.filter(f => !existsSync(join(dir, `maps/${m.id}/${f}`)));
  check(`map ${m.id}: pictures`, q?.whole > 0 && !lost.length, lost.join());
}
const texBytes = readdirSync(join(dir, 'textures')).reduce((s, f) => s + size('textures/' + f), 0);
console.log(`maps ${man.maps.length}; sizes: textures ${mb(texBytes)}, models.bin ${mb(mb_.length)}, models.json ${mb(size('models.json'))}, terrain ${mb(totals.terrain)}, objects.bin ${mb(totals.objectsBin)}, objects.json ${mb(totals.objectsJson)}, links ${mb(totals.links)}`);
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
