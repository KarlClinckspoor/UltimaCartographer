// Draws the Ultima IX maps from above, for the 2D maps (js/games/u9), from the U9 editor's export (u9viewer/data).
// Usage: node u9viewer/tools/make-pictures.mjs [--maps 9,16] [--out folder]     (needs ImageMagick's `magick` for WebP)
//
// Writes maps/<N>/map.webp, the whole map; where that is coarser than the map deserves also closer levels, in blocks of
// BLOCK pixels, map-<pixels a point>-<column>-<row>.webp; and pictures.json, the pixels a point of each. North is up.
//
// Straight down, no perspective. Only faces that look up are drawn: the dungeons' pieces are one-sided, so their
// ceilings drop out and the rooms show. Light and water are the 3D viewer's; glows and smoke are left out.
import {readFileSync, writeFileSync, mkdirSync, existsSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {inflateSync} from 'node:zlib';
import {Worker, isMainThread, parentPort, workerData} from 'node:worker_threads';
import {pointAt, readTerrain, readObjects, waterOf} from '../data.js';

const DATA = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const BLOCK = 1024, SS = 2, WHOLE = 2048, WORKERS = 3;   // SS: samples a pixel each way; WHOLE: the largest map.webp
const J = p => JSON.parse(readFileSync(join(DATA, p), 'utf8'));
const bytes = p => { const b = readFileSync(join(DATA, p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const LIGHT = (l => l.map(v => v / Math.hypot(...l)))([0.35, 0.8, 0.45]);
const LIQUID = [[31, 64, 115, 0.6], [92, 77, 20, 0.6], [230, 56, 5, 0.9], [31, 64, 115, 0.6]];   // as the 3D viewer's

const STALACTITE = 1798;   // this model's one untextured face is a lid, which the ceiling hides in the game

// pixels a point: the places the game takes you to in detail, the left-over and test maps smaller. The ground's textures
// have 128, but 64 here looks hardly better than 32 and takes five times the space.
const scaleOf = m => { const w = Math.max(m.width, m.height); return m.reached ? 32 : Math.max(1, (w >= 512 ? 2048 : 1024) / w); };
// the levels in blocks: that, and each a quarter as fine that is still finer than the whole picture
const levelsOf = (s, whole) => { const l = []; for (; s > whole; s /= 4) l.unshift(s); return l; };

if (isMainThread) await main(); else work();

// ---------- the main thread: shares the textures, hands out blocks, puts the whole pictures together ----------
async function main() {
  const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };
  const only = arg('--maps')?.split(',').map(Number), out = arg('--out') || DATA;
  const man = J('manifest.json'), maps = man.maps.filter(m => !only || only.includes(m.id));
  const shared = {terrain: mips(man.textures.terrain), models: man.textures.model.map(mips)};
  const file = join(out, 'pictures.json'), pictures = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const jobs = [];
  for (const m of maps) {
    const s = scaleOf(m), w = m.width * s, h = m.height * s, whole = Math.min(s, WHOLE / Math.max(m.width, m.height));
    const pic = {m, whole, rgb: Buffer.alloc(m.width * whole * m.height * whole * 3), left: 0};
    mkdirSync(join(out, 'maps', String(m.id)), {recursive: true});
    const levels = levelsOf(s, whole);
    pictures[m.id] = {whole, ...(levels.length ? {levels, block: BLOCK} : {})};
    pic.coarse = levels.slice(0, -1).map(scale => ({scale, blocks: new Map()}));
    const mine = [];
    for (let y = 0; y < h; y += BLOCK) for (let x = 0; x < w; x += BLOCK) { pic.left++; mine.push({pic, x, y, w: Math.min(BLOCK, w - x), h: Math.min(BLOCK, h - y), s, file: levels.length ? join(out, 'maps', String(m.id), `map-${s}-${x / BLOCK}-${y / BLOCK}.webp`) : null}); }
    // those that share a coarser block one after another, so that few of those are open at a time
    const G = BLOCK * 4, order = j => Math.floor(j.y / G) * 1e4 + Math.floor(j.x / G);
    jobs.push(...mine.sort((a, b) => order(a) - order(b)));
  }
  const total = jobs.length, t0 = Date.now(); let done = 0;
  await Promise.all(Array.from({length: Math.min(WORKERS, total)}, () => new Promise((resolve, reject) => {
    const worker = new Worker(fileURLToPath(import.meta.url), {workerData: shared});
    let job;
    const next = () => { job = jobs.shift(); if (!job) { worker.terminate(); resolve(); return; } const {pic, ...j} = job; worker.postMessage({id: pic.m.id, m: pic.m, ...j}); };
    worker.on('error', reject);
    worker.on('message', rgb => {
      const {pic, x, y, w, h, s} = job, W = pic.m.width * pic.whole;
      // this block k times smaller, put at (x0, y0) of a picture W wide
      const shrink = (k, to, W, x0, y0) => {
        for (let py = 0; py < h; py += k) for (let px = 0; px < w; px += k) for (let c = 0; c < 3; c++) {
          let sum = 0;
          for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) sum += rgb[((py + b) * w + px + a) * 3 + c];
          to[((y0 + py / k) * W + x0 + px / k) * 3 + c] = sum / (k * k);
        }
      };
      shrink(s / pic.whole, pic.rgb, W, x / (s / pic.whole), y / (s / pic.whole));
      for (const {scale, blocks} of pic.coarse) {
        const k = s / scale, side = BLOCK * k, c = Math.floor(x / side), r = Math.floor(y / side), key = `${c}-${r}`;
        if (!blocks.has(key)) {
          const bw = Math.min(BLOCK, pic.m.width * scale - c * BLOCK), bh = Math.min(BLOCK, pic.m.height * scale - r * BLOCK);
          blocks.set(key, {bw, bh, rgb: Buffer.alloc(bw * bh * 3), left: Math.ceil(bw * k / BLOCK) * Math.ceil(bh * k / BLOCK)});
        }
        const b = blocks.get(key);
        shrink(k, b.rgb, b.bw, (x - c * side) / k, (y - r * side) / k);
        if (!--b.left) { webp(join(out, 'maps', String(pic.m.id), `map-${scale}-${key}.webp`), b.bw, b.bh, b.rgb); blocks.delete(key); }
      }
      if (!--pic.left) { webp(join(out, 'maps', String(pic.m.id), 'map.webp'), W, pic.m.height * pic.whole, pic.rgb); pic.rgb = null; console.log(`map ${pic.m.id} ${pic.m.name}`); }
      done++; next();
    });
    next();
  })));
  writeFileSync(file, JSON.stringify(pictures) + '\n');
  console.log(`${maps.length} maps, ${total} blocks, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}

function webp(path, w, h, rgb) {
  const r = spawnSync('magick', ['-size', `${w}x${h}`, '-depth', '8', 'rgb:-', '-quality', '80', '-define', 'webp:method=4', path], {input: rgb, maxBuffer: 1 << 28});
  if (r.status !== 0) throw new Error(`magick could not write ${path}: ${r.error?.message || r.stderr}`);
}

// the pixels of an export's PNG strip (RGBA, no filters, as the editor writes them)
function pixels(path) {
  const b = readFileSync(join(DATA, path)), w = b.readUInt32BE(16), h = b.readUInt32BE(20), parts = [];
  for (let at = 8; at < b.length;) { const n = b.readUInt32BE(at); if (b.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(b.subarray(at + 8, at + 8 + n)); at += n + 12; }
  const raw = inflateSync(Buffer.concat(parts)), px = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) { if (raw[y * (w * 4 + 1)]) throw new Error(`${path}: a filtered PNG`); raw.copy(px, y * w * 4, y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1)); }
  return px;
}
// a texture array and its halvings, in memory the workers share: levels[k] has layers of size >> k
function mips(a) {
  const levels = [], full = new Uint8Array(new SharedArrayBuffer(a.size * a.size * 4 * a.count)); let at = 0;
  for (const f of a.files) { const p = pixels(f).subarray(0, full.length - at); full.set(p, at); at += p.length; }
  levels.push(full);
  for (let s = a.size >> 1; s >= 1; s >>= 1) {
    const from = levels.at(-1), to = new Uint8Array(new SharedArrayBuffer(s * s * 4 * a.count)), S2 = s * 2;
    for (let l = 0; l < a.count; l++) for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) for (let c = 0; c < 4; c++) {
      const i = l * S2 * S2 * 4 + (y * 2 * S2 + x * 2) * 4 + c;
      to[(l * s * s + y * s + x) * 4 + c] = (from[i] + from[i + 4] + from[i + S2 * 4] + from[i + S2 * 4 + 4]) >> 2;
    }
    levels.push(to);
  }
  return {size: a.size, modes: a.modes, levels};
}

// ---------- a worker: draws one block ----------
function work() {
  const {terrain, models: tex} = workerData, modes = tex.map(a => new Uint8Array(bytes(a.modes)));
  const mj = J('models.json'), mb = bytes('models.bin'), f32 = new Float32Array(mb, 0, mj.vertexCount * 8), i8 = new Int8Array(mb), u16 = new Uint16Array(mb, 0, mj.vertexCount * 16), index = new Uint32Array(mb, mj.indexOffset, mj.indexCount);
  let map = null;
  parentPort.on('message', job => {
    if (map?.id !== job.id) {
      const {m} = job, {heights, info} = readTerrain(m, bytes(`maps/${m.id}/terrain.bin`));
      const water = waterOf(m, heights, bytes(`maps/${m.id}/water.bin`)), liquid = new Uint8Array(m.width * m.height / 64);
      for (const [x, z, kind] of water.blocks) liquid[z / 8 * (m.width / 8) + x / 8] = kind + 1;
      map = {id: m.id, m, heights, info, water: water.heights, liquid, objects: readObjects(bytes(`maps/${m.id}/objects.bin`))};
    }
    const rgb = draw(map, job);
    if (job.file) webp(job.file, job.w, job.h, rgb);
    parentPort.postMessage(rgb);
  });

  function draw({m, heights, info, water, liquid, objects: O}, {x: bx, y: by, w, h, s}) {
    const W = w * SS, H = h * SS, k = s * SS, left = bx / s, top = m.height - by / s;   // k: samples a point; top: the row at the top edge
    const col = new Float32Array(W * H * 3), depth = new Float32Array(W * H).fill(-1e9);
    const lit = (nx, ny, nz) => 0.45 + 0.65 * Math.max(0, (nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / (Math.hypot(nx, ny, nz) || 1));
    const level = (a, perSample) => Math.max(0, Math.min(a.levels.length - 1, Math.round(Math.log2(Math.max(1, perSample)))));

    // the ground, sample by sample
    const at = (x, z) => heights[pointAt(m, x, z)] / 32, lights = new Map();
    const light = (x, z) => { const i = pointAt(m, x, z); let v = lights.get(i); if (v === undefined) lights.set(i, v = lit(at(x - 1, z) - at(x + 1, z), 2, at(x, z - 1) - at(x, z + 1))); return v; };
    const tl = level(terrain, terrain.size / k), ts = terrain.size >> tl, tp = terrain.levels[tl];
    for (let py = 0; py < H; py++) {
      const zz = top - (py + 0.5) / k, z = Math.floor(zz), fz = zz - z;
      for (let px = 0; px < W; px++) {
        const xx = left + (px + 0.5) / k, x = Math.floor(xx), fx = xx - x, p = info[pointAt(m, x, z)];
        if (p & 0x1000) continue;   // a hole
        const a = at(x, z), b = at(x + 1, z), c = at(x, z + 1), d = at(x + 1, z + 1), i = py * W + px;
        depth[i] = p & 0x8000 ? (fx + fz < 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz))
          : fx > fz ? a + (b - a) * fx + (d - b) * fz : a + (c - a) * fz + (d - c) * fx;
        const L = (light(x, z) * (1 - fx) + light(x + 1, z) * fx) * (1 - fz) + (light(x, z + 1) * (1 - fx) + light(x + 1, z + 1) * fx) * fz;
        const layer = p >>> 16, r = p >> 13 & 3;
        if (layer === 0xFFFF) continue;
        const u = r === 0 ? fx : r === 1 ? 1 - fz : r === 2 ? 1 - fx : fz, v = r === 0 ? 1 - fz : r === 1 ? 1 - fx : r === 2 ? fz : fx;
        const t = (layer * ts * ts + Math.min(ts - 1, Math.floor(v * ts)) * ts + Math.min(ts - 1, Math.floor(u * ts))) * 4;
        for (let q = 0; q < 3; q++) col[i * 3 + q] = tp[t + q] * L;
      }
    }

    // objects whose bounding sphere touches the block: solid ones, then (after the water) see-through ones
    const near = [];
    for (let i = 0; i < O.n; i++) {
      const md = mj.models[O.model[i]], b = md.bbox, r = Math.hypot(Math.max(-b[0], b[3]), Math.max(-b[1], b[4]), Math.max(-b[2], b[5])) * O.size[i];
      const x = O.pos[i * 3], z = O.pos[i * 3 + 2];
      if (x + r > left && x - r < left + w / s && z - r < top && z + r > top - h / s) near.push(i);
    }
    for (const i of near) if (O.tint[i * 4 + 3] === 1) object(i, 1);

    for (let py = 0; py < H; py++) for (let px = 0; px < W; px++) {
      const xx = left + (px + 0.5) / k, zz = top - (py + 0.5) / k, x = Math.floor(xx), z = Math.floor(zz), kind = liquid[(z >> 3) * (m.width / 8) + (x >> 3)];
      if (!kind) continue;
      const fx = xx - x, fz = zz - z, y = (water[pointAt(m, x, z)] * (1 - fx) + water[pointAt(m, x + 1, z)] * fx) * (1 - fz) + (water[pointAt(m, x, z + 1)] * (1 - fx) + water[pointAt(m, x + 1, z + 1)] * fx) * fz;
      const i = py * W + px;
      if (y <= depth[i]) continue;
      const c = LIQUID[kind - 1];
      depth[i] = y;
      for (let q = 0; q < 3; q++) col[i * 3 + q] += (c[q] - col[i * 3 + q]) * c[3];
    }
    for (const i of near) if (O.tint[i * 4 + 3] < 1) object(i, O.tint[i * 4 + 3]);

    function object(i, opacity) {
      const l = mj.models[O.model[i]].lods[0], [qx, qy, qz, qw] = O.quat.subarray(i * 4, i * 4 + 4), S = O.scale.subarray(i * 3, i * 3 + 3), P = O.pos.subarray(i * 3, i * 3 + 3), T = O.tint.subarray(i * 4, i * 4 + 3);
      const turn = (x, y, z) => { const cx = qy * z - qz * y + qw * x, cy = qz * x - qx * z + qw * y, cz = qx * y - qy * x + qw * z; return [x + 2 * (qy * cz - qz * cy), y + 2 * (qz * cx - qx * cz), z + 2 * (qx * cy - qy * cx)]; };
      for (let t = l.firstIndex; t < l.firstIndex + l.indexCount; t += 3) {
        const v = [0, 1, 2].map(n => index[t + n] + l.baseVertex), id = u16[v[0] * 16 + 12];
        let a = null, mode = 0, layer = 0;
        if (id === 0xFFFF && O.model[i] === STALACTITE) continue;
        if (id !== 0xFFFF) { a = tex[id >> 12]; layer = id & 0xFFF; mode = modes[id >> 12][layer]; if (mode === 2) continue; }
        const p = v.map(n => turn(f32[n * 8] * S[0], f32[n * 8 + 1] * S[1], f32[n * 8 + 2] * S[2])), nn = v.map(n => turn(i8[n * 32 + 12] / S[0], i8[n * 32 + 13] / S[1], i8[n * 32 + 14] / S[2]));
        const e1 = p[1].map((q, n) => q - p[0][n]), e2 = p[2].map((q, n) => q - p[0][n]);
        const g = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const side = g.reduce((sum, q, n) => sum + q * (nn[0][n] + nn[1][n] + nn[2][n]), 0);   // the way its normals look
        if (g[1] * (side < 0 ? -1 : 1) <= 0) continue;   // looks down, or is edge on
        const X = p.map(q => (q[0] + P[0] - left) * k), Y = p.map(q => (top - q[2] - P[2]) * k), Z = p.map(q => q[1] + P[1]), L = nn.map(q => lit(...q));
        const area = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
        if (Math.abs(area) < 1e-9) continue;
        const x0 = Math.max(0, Math.ceil(Math.min(...X) - 0.5)), x1 = Math.min(W - 1, Math.floor(Math.max(...X) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(...Y) - 0.5)), y1 = Math.min(H - 1, Math.floor(Math.max(...Y) - 0.5));
        if (x0 > x1 || y0 > y1) continue;
        const U = v.map(n => f32[n * 8 + 4]), V = v.map(n => f32[n * 8 + 5]);
        let px4 = null, ts = 0, flat = null;
        if (a) {
          const uv = Math.abs((U[1] - U[0]) * (V[2] - V[0]) - (U[2] - U[0]) * (V[1] - V[0]));
          const n = level(a, Math.sqrt(uv / Math.abs(area)) * a.size); ts = a.size >> n; px4 = a.levels[n];
        } else { const c = u16[v[0] * 16 + 13]; flat = [(c >> 11) / 31 * 255, (c >> 5 & 63) / 63 * 255, (c & 31) / 31 * 255]; }
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const sx = x + 0.5, sy = y + 0.5;
          const w1 = ((sx - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (sy - Y[0])) / area, w2 = ((X[1] - X[0]) * (sy - Y[0]) - (sx - X[0]) * (Y[1] - Y[0])) / area, w0 = 1 - w1 - w2;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const z = w0 * Z[0] + w1 * Z[1] + w2 * Z[2], o = y * W + x;
          if (z <= depth[o]) continue;
          let c = flat, j = 0;
          if (px4) {
            const u = w0 * U[0] + w1 * U[1] + w2 * U[2], vv = w0 * V[0] + w1 * V[1] + w2 * V[2];
            c = px4; j = (layer * ts * ts + Math.min(ts - 1, Math.floor((vv - Math.floor(vv)) * ts)) * ts + Math.min(ts - 1, Math.floor((u - Math.floor(u)) * ts))) * 4;
            if (mode === 1 && c[j + 3] < 128) continue;
          }
          const lum = w0 * L[0] + w1 * L[1] + w2 * L[2];
          if (opacity === 1) depth[o] = z;
          for (let q = 0; q < 3; q++) { const to = c[j + q] * lum * T[q]; col[o * 3 + q] += (to - col[o * 3 + q]) * opacity; }
        }
      }
    }

    const rgb = new Uint8Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let q = 0; q < 3; q++) {
      let sum = 0;
      for (let b = 0; b < SS; b++) for (let a = 0; a < SS; a++) sum += Math.min(255, col[((y * SS + b) * W + x * SS + a) * 3 + q]);
      rgb[(y * w + x) * 3 + q] = sum / (SS * SS);
    }
    return rgb;
  }
}
