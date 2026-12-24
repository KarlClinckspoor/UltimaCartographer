// Reads a map of the U9 editor's export (EXPORT.md), for the 3D viewer and for tools/make-pictures.mjs. Bytes are
// ArrayBuffers; m is the map's entry in manifest.json.
export const OBJECT_BYTES = 36, WATER_BYTES = 136;   // a record of objects.bin and of water.bin

// where a point is in a map's arrays: maps that wrap go on at the opposite edge, others stop at it
export const pointAt = (m, x, z) => m.wraps ? ((z % m.height + m.height) % m.height) * m.width + (x % m.width + m.width) % m.width
  : Math.max(0, Math.min(m.height - 1, z)) * m.width + Math.max(0, Math.min(m.width - 1, x));

// The water's height at every point, and the blocks of 8 x 8 points where it shows: as in the game, those with some
// ground below it and those marked always drawn (EXPORT.md, water.bin)
export function waterOf(m, ground, bytes) {
  const dv = new DataView(bytes), W = m.width, heights = new Float32Array(W * m.height).fill(m.waterHeight / 32), kinds = new Map(), blocks = [];
  for (let at = 0; at < dv.byteLength; at += WATER_BYTES) {
    const bx = dv.getUint16(at, true), by = dv.getUint16(at + 2, true);
    kinds.set(by * W + bx, [dv.getUint16(at + 4, true), dv.getUint16(at + 6, true)]);
    for (let k = 0; k < 64; k++) heights[(by * 8 + (k >> 3)) * W + bx * 8 + (k & 7)] = dv.getInt16(at + 8 + k * 2, true) / 128;
  }
  for (let by = 0; by < m.height / 8; by++) for (let bx = 0; bx < W / 8; bx++) {
    const [kind, always] = kinds.get(by * W + bx) || [0, 0];
    let shows = always, lo = Infinity, hi = -Infinity;
    for (let y = 0; y <= 8; y++) for (let x = 0; x <= 8; x++) {
      const p = pointAt(m, bx * 8 + x, by * 8 + y), h = heights[p];
      if (h < lo) lo = h; if (h > hi) hi = h; if (ground[p] / 32 < h) shows = 1;
    }
    if (shows) blocks.push([bx * 8, by * 8, kind, lo, hi]);
  }
  return {heights, blocks};
}

// Every point of the map, row by row: its height, and its whole number (hole, rotation, diagonal, texture)
export function readTerrain(m, bytes) {
  const t = new DataView(bytes), tileOff = 4 + t.getUint32(0, true) * 1024, W = m.width;
  const heights = new Uint16Array(W * m.height), info = new Uint32Array(W * m.height);
  for (let ty = 0; ty < m.tilesY; ty++) for (let tx = 0; tx < m.tilesX; tx++) {
    const base = 4 + t.getUint16(tileOff + (tx + ty * m.tilesX) * 2, true) * 1024;
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const p = t.getUint32(base + (y * 16 + x) * 4, true), o = (ty * 16 + y) * W + tx * 16 + x;
      heights[o] = p & 0xFFF; info[o] = p;
    }
  }
  return {heights, info};
}

// The drawn objects, grouped by model. tint: red, green, blue and opacity, 0 to 1; size: the largest scale
export function readObjects(bytes) {
  const dv = new DataView(bytes), n = bytes.byteLength / OBJECT_BYTES;
  const o = {n, pos: new Float32Array(n * 3), quat: new Float32Array(n * 4), scale: new Float32Array(n * 3), tint: new Float32Array(n * 4), size: new Float32Array(n), model: new Uint16Array(n), idx: new Uint16Array(n)};
  for (let i = 0; i < n; i++) {
    const at = i * OBJECT_BYTES;
    for (let k = 0; k < 3; k++) o.pos[i * 3 + k] = dv.getFloat32(at + k * 4, true);
    for (let k = 0; k < 4; k++) o.quat[i * 4 + k] = dv.getInt16(at + 12 + k * 2, true) / 32767;
    o.model[i] = dv.getUint16(at + 20, true); o.idx[i] = dv.getUint16(at + 22, true);
    for (let k = 0; k < 3; k++) o.scale[i * 3 + k] = dv.getUint16(at + 24 + k * 2, true) / 100;
    const t = dv.getUint16(at + 30, true);   // 5 bits a channel, 0 for none
    o.tint.set(t ? [(t >> 10) / 31, (t >> 5 & 31) / 31, (t & 31) / 31] : [1, 1, 1], i * 4); o.tint[i * 4 + 3] = dv.getUint8(at + 32) / 255;
    o.size[i] = Math.max(...o.scale.subarray(i * 3, i * 3 + 3));
  }
  return o;
}
