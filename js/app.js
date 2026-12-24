// The shared viewer. It knows nothing about any one game: each game module (js/games/*) says
// what maps it has and renders one on request.
//
// A game module:
//   id, title, version             shown in the game list
//   params: [{key, label, type: 'int', def, min, max, help, random?, options?: [[value, label], ...] (a choice list),
//             file?: {label, accept, read(ArrayBuffer) -> value (throws an Error with a message)},
//             slider?: true (a range input with its value beside the label, the map following the thumb; key
//             'hour' reads as HH:00)}]
//   transient: ['key']             params dropped when changing map unless a link sets them
//   defaultMap
//   across(from, to, x, y) -> [x, y] | null
//                                   optional: the point of map `to` under or over the point x, y of map `from`, when maps
//                                   of different sizes lie over each other (maps of one size are taken to, square on square)
//   maps(params, mapId) -> [{id, name, group?, title?, href?}]   groups show as collapsible lists; href: a link to
//                                       another page (a 3D view) instead of a map
//   journey: {size, names(), place({level, x, y, z}) -> {map, x, y}, levelOf(mapId) -> level | null, levelName(level),
//             tile?: {w, h}, clock?(seconds) -> text, kinds?: [id], words?: {event: text}, where?: html}
//                                   optional: the game's port logs playthroughs (js/journey.js, docs/journey.md); size:
//                                   its maps' side in squares; names(): a promise of {items, people}; tile: the log's
//                                   tiles are diamonds of this size on the map, and place() gives their centres; kinds:
//                                   those of KINDS (js/lib/journey.js) its log has, when not all; words: how it tells an
//                                   event, where describe() there would be wrong; where: where its port keeps the logs
//   href                            instead of all the above: the game is a page of its own, opened when chosen
//   render(mapId, params) -> view, or a Promise of one:
//   view = {
//     title, subtitle, width, height,   size in game squares; square (x, y) spans x..x+1, y..y+1. A game's maps all
//                                       use one unit, so that its squares keep their size from map to map
//     diagram,                          true: not a place drawn to that scale (it is always shown whole)
//     middle: [x, y],                   where to look first when the map is opened close up (else its centre)
//     images: [{src, layer?, at?}],     pixel images (URL, data URL or canvas) stretched over the map,
//                                       or over at = [x, y, width, height] in squares; drawn first, in
//                                       order; with a layer id they can be switched off
//     native,                           image pixels per square (else worked out from the first image)
//     svg,                              markup with viewBox 0 0 width height, drawn over the images;
//                                       toggleable parts in elements with data-layer="<layer id>"
//     layers: [{id, name, swatch, on?}],
//     features: [{name, x, y, detail?}], what search finds
//     cell(x, y, at?, off) -> {title, body, links: [{label, map?, params?, focus?}], box?: [x, y, w, h]} | null
//                                       at: the exact point clicked, [x, y] in map units (absent for links and search)
//                                       off: Set of layer ids switched off (what the map shows there)
//                                       focus: the square the link leads to, [x, y], or a function giving it or a promise
//                                       box: what to outline instead of the square (e.g. an item's picture)
//     hover,                            false: no square follows the pointer (maps where a square is a pixel)
//     coords(x, y) -> string,           the game's own coordinates for a square (a sextant's reading), shown
//                                       beside x, y in the readout and the popup
//     info,                             html for the side panel
//     draw(canvas, x0, y0, span, off, tick), for maps too big for images: draws squares x0..x0+span,
//                                       y0..y0+span into a 256-pixel canvas (may return a Promise);
//                                       off = Set of layer ids switched off; called again when it changes;
//                                       tick = the animation clock (0 when animation is off)
//     animate: {ms},                    the map has animated pictures: draw() is called again for the
//                                       tiles in view every ms milliseconds with the next tick, while
//                                       the sidebar's Animation switch is on
//     wrap,                             true when walking off an edge comes back at the opposite one:
//                                       arrows outside the map say so
//   }
//
// URL: #<game>/<map>?<params>&view=<x>,<y>,<zoom>
import {GAMES} from './games/index.js';
import {heroJourney} from './journey.js';

const L = window.L;
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

const state = {game: null, mapId: null, params: {}};
const hidden = {};            // game id -> Set of layer ids switched off
const seenLayers = {};        // game id -> Set of layer ids already given their default
let view = null;              // what render() returned for the current map
let overlay = null;
let wrapOverlay = null;
let drawLayer = null, drawnOff = '';
let images = [];              // [{overlay, layer}]
let scale = null;             // how big a square is on screen (as a zoom), kept from map to map of a game:
                              // {game, wanted: the zoom last chosen, used: what the map on screen was opened at}
let fitted = null;            // the zoom at which the whole map was fitted in the window; null when opened otherwise
const centres = {};           // game id/map id -> where the map was last centred, [x, y]
let showing = 0;
let fileNote = null;
let nativeZoom = null;        // the zoom at which the pixel images show one image pixel per screen pixel          // what the last save file read gave, shown under its input              // the latest show() call; an older one that finishes late is dropped

const map = L.map('map', {
  crs: L.CRS.Simple, minZoom: 1, maxZoom: 8, zoomSnap: 0.25, zoomDelta: 0.5,
  wheelPxPerZoomLevel: 90, attributionControl: false, keyboard: true,
});
// Wrapping maps: an arrow beside every row and column pointing off the edge, and a note on each side
// saying where you come back. The arrows sit in a margin of WRAP squares around the map.
// Size of the margin, in squares: 1.5 for a small dungeon, more on big maps so the notes stay readable.
const wrapUnit = v => Math.max(1, Math.min(v.width, v.height) / 24);
const wrapBounds = v => { const m = 1.5 * wrapUnit(v); return L.latLngBounds(toLatLng(-m, v.height + m), toLatLng(v.width + m, -m)); };
function wrapSvg(w, h) {
  const u = wrapUnit({width: w, height: h}), m = 1.5 * u, c = '#2c4a86', fs = .3 * u;
  const arrow = (x, y, rot) => `<path d="M-.16 -.2L.14 0L-.16 .2" transform="translate(${x} ${y}) rotate(${rot}) scale(${u})" fill="none" stroke="${c}" stroke-width=".07" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>`;
  const text = (x, y, rot, t) => `<text transform="translate(${x} ${y}) rotate(${rot})" text-anchor="middle" font-size="${fs}" font-family="system-ui, sans-serif" fill="${c}" opacity=".9">${t}</text>`;
  // an arrow by every row and column on a small map, about 16 a side on a big one
  const stepX = Math.max(1, Math.round(w / 16)), stepY = Math.max(1, Math.round(h / 16));
  let b = '';
  for (let y = stepY / 2; y < h; y += stepY) b += arrow(w + .35 * u, y, 0) + arrow(-.35 * u, y, 180);
  for (let x = stepX / 2; x < w; x += stepX) b += arrow(x, h + .35 * u, 90) + arrow(x, -.35 * u, 270);
  b += text(w + .95 * u, h / 2, 90, 'Leave here to come back on the left') + text(-.85 * u, h / 2, -90, 'Leave here to come back on the right');
  b += text(w / 2, -.75 * u, 0, 'Leave here to come back on the bottom') + text(w / 2, h + 1.0 * u, 0, 'Leave here to come back on the top');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-m} ${-m} ${w + 2 * m} ${h + 2 * m}">${b}</svg>`;
  return new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
}

const toLatLng = (x, y) => L.latLng(-y, x);
const cellBounds = (x, y) => L.latLngBounds(toLatLng(x, y + 1), toLatLng(x + 1, y));
const hoverRect = L.rectangle([[0, 0], [0, 0]], {color: '#e4e1d6', weight: 1, opacity: .6, fill: false, interactive: false});
const selRect = L.rectangle([[0, 0], [0, 0]], {color: '#e0b354', weight: 2, fill: false, interactive: false});

const Readout = L.Control.extend({
  onAdd() { this.el = L.DomUtil.create('div', 'coord-readout'); this.el.textContent = '—'; return this.el; },
  set(t) { this.el.textContent = t; },
});
const readout = new Readout({position: 'bottomleft'}).addTo(map);

// ---------- URL ----------

function readHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, query = ''] = h.split('?');
  const [gameId, mapId] = path.split('/');
  const q = Object.fromEntries(new URLSearchParams(query));
  const game = GAMES.find(g => g.id === gameId && g.render) || GAMES.find(g => g.render);
  let v = null;
  if (q.view) { const [x, y, z] = q.view.split(',').map(Number); if ([x, y, z].every(Number.isFinite)) v = {x, y, z}; }
  delete q.view;
  // an unknown game falls back on the first one: the map id named belongs to the other game, so it is dropped too
  return {game, mapId: (game.id === gameId && mapId) || game.defaultMap, params: normalize(game, q), view: v};
}

function normalize(game, q) {
  const p = {...q};
  for (const d of game.params || []) {
    let v = parseInt(p[d.key], 10);
    if (!Number.isFinite(v)) v = d.def;
    p[d.key] = Math.min(d.max, Math.max(d.min, v));
  }
  return p;
}

function hashFor(game, mapId, params, v) {
  const q = new URLSearchParams();
  for (const [k, val] of Object.entries(params)) if (val !== null && val !== undefined && val !== '') q.set(k, val);
  if (v) q.set('view', `${+v.x.toFixed(2)},${+v.y.toFixed(2)},${v.z}`);
  return `#${game.id}/${mapId}?${q.toString().replace(/%2C/g, ',')}`;   // commas read better, and parse the same
}

function currentView() {
  const c = map.getCenter();
  return {x: c.lng, y: -c.lat, z: map.getZoom()};
}

// The map on screen is about to be replaced: note its scale and centre
function leave() {
  if (!view) return;
  // a zoom still under way would end on the next map, at a place of this one: finish it here
  if (map._animatingZoom) map._onZoomTransitionEnd();
  if (view.diagram) return;
  const c = currentView();
  if (c.z !== scale.used) scale.wanted = c.z;
  centres[`${view.game.id}/${view.mapId}`] = [c.x, c.y];
}

// Where to look on a map reached from `from` (a view) when nothing says: the same place if the maps lie over each other,
// else where the map was last left, else its middle
function centreFrom(from, game, mapId) {
  const c = from && !from.diagram && centres[`${game.id}/${from.mapId}`];
  const same = c && (from.width === view.width && from.height === view.height ? c : game.across?.(from.mapId, mapId, ...c));
  const [x, y] = same || centres[`${game.id}/${mapId}`] || view.middle || [view.width / 2, view.height / 2];
  return [Math.max(0, Math.min(view.width, x)), Math.max(0, Math.min(view.height, y))];
}

// The zoom that keeps the squares the size they had. A small map seen from far out would be a speck: it is at least
// SMALLEST pixels wide or high, and the size wanted is still there for the next map.
const SMALLEST = 120;
const keptZoom = () => Math.max(scale.wanted, Math.log2(SMALLEST / Math.max(view.width, view.height)));

function writeHash(push) {
  const h = hashFor(state.game, state.mapId, state.params, currentView());
  if (push) history.pushState(null, '', h); else history.replaceState(null, '', h);
}

// ---------- navigation ----------

// Change game, map or params; focus is a square to centre on and open; center a function giving a point to centre on,
// asked once the map is there (or null).
function go({game = state.game, mapId, params, focus, center, push = true} = {}) {
  const gameChanged = game !== state.game;
  mapId = mapId || (gameChanged ? game.defaultMap : state.mapId);
  let p = gameChanged ? {} : {...state.params};
  if (!gameChanged && mapId !== state.mapId) for (const k of game.transient || []) delete p[k];
  if (params) for (const [k, v] of Object.entries(params)) if (v === null) delete p[k]; else p[k] = v;
  state.game = game; state.mapId = mapId; state.params = normalize(game, p);
  if (push) history.pushState(null, '', hashFor(game, mapId, state.params, null));
  show({focus, center});
}

async function show({focus, center, initialView} = {}) {
  const {game, mapId, params} = state;
  const ticket = ++showing;
  let v;
  try {
    v = await game.render(mapId, params);
  } catch (e) {
    console.error(e);
    if (ticket !== showing) return;   // a newer show() is under way: it owns the title
    // an address naming a map the game doesn't have (#uw1/L99): open the game's default map instead of leaving an
    // empty panel with no way on
    if (mapId !== game.defaultMap) {
      state.mapId = game.defaultMap;
      history.replaceState(null, '', hashFor(game, state.mapId, params, null));
      return show();
    }
    $('#game').value = game.id;
    $('#map-title').innerHTML = `Couldn’t draw this map<small>${esc(e.message)}</small>`;
    return;
  }
  if (ticket !== showing) return;
  map.closePopup();
  leave();
  const from = view?.game === game ? view : null, before = from?.mapId === mapId ? currentView() : null;
  view = v;
  view.game = game; view.mapId = mapId;

  if (overlay) overlay.remove();
  if (wrapOverlay) { wrapOverlay.remove(); wrapOverlay = null; }
  if (drawLayer) { drawLayer.remove(); drawLayer = null; }
  for (const i of images) i.overlay.remove();
  const bounds = L.latLngBounds(toLatLng(0, view.height), toLatLng(view.width, 0));
  images = (view.images || []).map(i => ({
    layer: i.layer,
    overlay: L.imageOverlay(i.src instanceof HTMLCanvasElement ? i.src.toDataURL() : i.src,
      i.at ? L.latLngBounds(toLatLng(i.at[0], i.at[1] + i.at[3]), toLatLng(i.at[0] + i.at[2], i.at[1])) : bounds,
      {interactive: false, className: 'pixel-image'}).addTo(map),
  }));
  if (view.draw) {
    const v = view;
    drawnOff = [...(hidden[game.id] || [])].sort().join();
    const Layer = L.GridLayer.extend({
      createTile(c, done) {
        const cv = document.createElement('canvas'), span = 256 / 2 ** c.z;
        cv.width = cv.height = 256;
        Promise.resolve().then(() => v.draw(cv, c.x * span, c.y * span, span, hidden[game.id] || new Set(), animOn && v.animate ? animTick : 0)).then(() => done(null, cv), e => { console.error(e); done(e, cv); });
        return cv;
      },
    });
    drawLayer = new Layer({tileSize: 256, bounds, noWrap: true, minZoom: -10, maxNativeZoom: Math.log2(view.native || 16), className: 'pixel-tile', keepBuffer: 1}).addTo(map);
  }
  animate();   // start or stop the animation clock for this map
  // Pixel art: crisp when drawn at its own size or bigger, smoothed when shrunk.
  const first = view.images?.[0]?.src;
  nativeZoom = view.native ? Math.log2(view.native) : first instanceof HTMLCanvasElement ? Math.log2(first.width / view.width) : null;
  pixelMode();
  const svg = new DOMParser().parseFromString(view.svg || `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${view.width} ${view.height}"/>`, 'image/svg+xml').documentElement;
  overlay = L.svgOverlay(svg, bounds, {interactive: false}).addTo(map);
  const shown = view.wrap ? wrapBounds(view) : bounds;
  if (view.wrap) wrapOverlay = L.svgOverlay(wrapSvg(view.width, view.height), shown, {interactive: false, className: 'wrap-arrows'}).addTo(map);
  // the limits of the map before go first, and Leaflet is given the new ones once the map is where it should be: it would
  // slide the old centre inside them, and go on sliding after that
  map.setMaxBounds(null);
  map.options.maxBounds = shown.pad(0.5);   // setView keeps to these
  hoverRect.remove(); selRect.remove();

  map.setMinZoom(-6);   // getBoundsZoom clamps to the current minimum
  const fitZoom = map.getBoundsZoom(shown, false, L.point(40, 40));
  const lookAt = ([x, y], z) => {
    fitted = null;
    map.setView(toLatLng(x, y), z, {animate: false});
    map.setMinZoom(Math.min(fitZoom - 1, 3, z));   // after: a zoom under the minimum would be animated up to it
  };
  if (focus && !(focus[0] >= 0 && focus[1] >= 0 && focus[0] < view.width && focus[1] < view.height)) focus = null;   // some of Ultima VIII's are off their map
  const spot = focus ? [focus[0] + .5, focus[1] + .5] : center?.();
  if (initialView) lookAt([initialView.x, initialView.y], initialView.z);
  else if (before) {   // the same map again: it stays put, unless the spot is out of sight
    lookAt([before.x, before.y], before.z);
    if (spot && !map.getBounds().contains(toLatLng(...spot))) lookAt(spot, before.z);
  } else if (scale?.game === game && !view.diagram) lookAt(spot || centreFrom(from, game, mapId), keptZoom());
  else {
    map.fitBounds(shown, {padding: [40, 40], animate: false});
    map.setMinZoom(Math.min(fitZoom - 1, 3));
    fitted = map.getZoom();
  }
  map.setMaxBounds(map.options.maxBounds);
  if (!view.diagram) {
    const z = map.getZoom(), chosen = initialView || scale?.game !== game;
    scale = {game, wanted: chosen ? z : scale.wanted, used: z};
  }

  $('#map-title').innerHTML = `${esc(view.title)}${view.subtitle ? `<small>${esc(view.subtitle)}</small>` : ''}`;
  document.title = `${view.title} · ${game.title} · Ultima Cartographer`;
  drawPanel();
  applyLayers();
  journey.refresh();
  if (focus) openCell(focus[0], focus[1], true);
  writeHash(false);
}

// ---------- side panel ----------

function drawGames() {
  const sel = $('#game');
  sel.innerHTML = GAMES.map(g => `<option value="${g.id}" ${g.render || g.href ? '' : 'disabled'}>${esc(g.title)}${g.render || g.href ? '' : ' (coming soon)'}</option>`).join('');
  sel.onchange = () => {
    const g = GAMES.find(x => x.id === sel.value);
    if (g.href) { sel.value = state.game.id; location.href = g.href; return; }
    go({game: g});
  };
}

function drawPanel() {
  const {game, mapId, params} = state;
  $('#game').value = game.id;
  $('#game-version').textContent = game.version || '';

  // A slider being dragged (or stepped with the keys) keeps its element: rebuilding the panel would drop the thumb.
  const sliding = document.activeElement?.matches?.('#params input[type=range]') && $('#params').dataset.game === game.id;
  if (sliding) {
    for (const d of game.params || []) {
      const el = $(`#p-${d.key}`), out = $(`#o-${d.key}`);
      if (!el || (el === document.activeElement && slideTimer)) continue;   // a move still on its way to the map
      el.value = params[d.key];
      if (out) out.textContent = sliderText(d, params[d.key]);
    }
  } else drawParams(game, params);

  const groups = [];
  for (const m of game.maps(params, mapId)) {
    if (!groups.length || groups.at(-1).name !== (m.group || '')) groups.push({name: m.group || '', maps: []});
    groups.at(-1).maps.push(m);
  }
  const btn = m => m.href ? `<a class="btn" href="${esc(m.href)}" title="${esc(m.title || m.name)}">${esc(m.name)}</a>`
    : `<button data-map="${esc(m.id)}" class="${m.id === mapId ? 'current' : ''}" title="${esc(m.title || m.name)}">${esc(m.name)}</button>`;
  $('#maps').innerHTML = groups.map(g => g.name
    ? `<details ${g.maps.some(m => m.id === mapId) || groups.length <= 3 ? 'open' : ''}><summary>${esc(g.name)}</summary><div class="btns">${g.maps.map(btn).join('')}</div></details>`
    : `<div class="btns">${g.maps.map(btn).join('')}</div>`).join('');
  for (const b of document.querySelectorAll('#maps button')) b.onclick = () => go({mapId: b.dataset.map});

  const off = hidden[game.id] ||= new Set();
  const seen = seenLayers[game.id] ||= new Set();
  for (const l of view.layers) if (!seen.has(l.id)) { seen.add(l.id); if (l.on === false) off.add(l.id); }
  $('#layers').innerHTML = `<li><label><input type="checkbox" id="quill" ${quillOn ? 'checked' : ''}><span>Quill cursor</span></label></li>` + (view.animate ? `<li><label><input type="checkbox" id="animate" ${animOn ? 'checked' : ''}><span>Animation</span></label></li>` : '') + view.layers.map(l => `
    <li><label><input type="checkbox" data-layer="${l.id}" ${off.has(l.id) ? '' : 'checked'}>
      ${l.swatch || ''}<span>${esc(l.name)}</span></label></li>`).join('');
  $('#quill').onchange = e => {
    quillOn = e.target.checked;
    document.body.classList.toggle('quill', quillOn);
    try { localStorage.setItem('quill', quillOn ? '1' : '0'); } catch {}
  };
  if (view.animate) $('#animate').onchange = e => {
    animOn = e.target.checked;
    try { localStorage.setItem('animate', animOn ? '1' : '0'); } catch {}
    if (!animOn) { animTick = 0; drawLayer?.redraw(); }   // back to the first frame
    animate();
  };
  animate();
  for (const c of document.querySelectorAll('#layers input[data-layer]')) c.onchange = () => {
    if (c.checked) off.delete(c.dataset.layer); else off.add(c.dataset.layer);
    applyLayers();
  };

  $('#info').innerHTML = view.info || '';
  $('#info').hidden = !view.info;
  // Links in the panel: data-go='{"map": ..., "params": {...}, "focus": [x, y]}'
  for (const a of document.querySelectorAll('#info [data-go]')) a.onclick = e => {
    e.preventDefault();
    const l = JSON.parse(a.dataset.go);
    go({mapId: l.map, params: l.params, focus: l.focus});
  };
  search();
}

// ---------- animation ----------
// The sidebar's Animation switch (remembered; off by default for visitors who ask their system for less motion),
// and the clock that redraws an animated map's tiles in view.
let animOn = (() => { try { const v = localStorage.getItem('animate'); if (v !== null) return v === '1'; } catch {} return !matchMedia('(prefers-reduced-motion: reduce)').matches; })();
let animTimer = null, animTick = 0, animBusy = false;
// The map cursor: Ultima Underworld's automap quill (img/quill.png) or the browser's own; remembered, quill by default
let quillOn = (() => { try { return localStorage.getItem('quill') !== '0'; } catch { return true; } })();
document.body.classList.toggle('quill', quillOn);
function animate() {
  clearInterval(animTimer); animTimer = null;
  if (!animOn || !view?.animate || !drawLayer) return;
  const v = view, layer = drawLayer;
  animTimer = setInterval(() => {
    if (animBusy || document.hidden || view !== v || drawLayer !== layer) return;
    animTick++;
    const off = hidden[state.game.id] || new Set(), jobs = [];
    for (const t of Object.values(layer._tiles || {})) {
      if (!t.current || !t.el) continue;
      const span = 256 / 2 ** t.coords.z;
      jobs.push(Promise.resolve().then(() => v.draw(t.el, t.coords.x * span, t.coords.y * span, span, off, animTick)));
    }
    animBusy = true;
    Promise.allSettled(jobs).then(() => { animBusy = false; });
  }, v.animate.ms || 150);
}

const sliderText = (d, v) => d.key === 'hour' ? `${String(v).padStart(2, '0')}:00` : String(v);
let slideTimer = null, slidePushed = false;

function drawParams(game, params) {
  $('#params').dataset.game = game.id;
  $('#params').innerHTML = (game.params || []).map(d => `
    <div class="param">
      <label for="p-${d.key}">${esc(d.label)}${d.slider ? `: <output id="o-${d.key}" for="p-${d.key}">${sliderText(d, params[d.key])}</output>` : ''}</label>
      <div class="row">
        ${d.options ? `<select id="p-${d.key}">${d.options.map(([v, l]) => `<option value="${v}" ${+params[d.key] === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`
    : d.slider ? `<input id="p-${d.key}" class="slider" type="range" min="${d.min}" max="${d.max}" step="1" value="${params[d.key]}">`
    : `<input id="p-${d.key}" type="number" inputmode="numeric" min="${d.min}" max="${d.max}" step="1" value="${params[d.key]}">`}
        ${d.random ? `<button class="btn" data-random="${d.key}" title="Pick a random number">Random</button>` : ''}
      </div>
      ${d.file ? `<div class="row file-row"><label class="btn file-btn">${esc(d.file.label)}<input type="file" data-file="${d.key}" accept="${esc(d.file.accept || '')}" hidden></label><span class="muted" id="f-${d.key}"></span></div>` : ''}
      ${d.help ? `<p class="muted">${esc(d.help)}</p>` : ''}
    </div>`).join('');
  for (const inp of document.querySelectorAll('[data-file]')) inp.onchange = async () => {
    const d = game.params.find(x => x.key === inp.dataset.file), f = inp.files[0];
    if (!f) return;
    try {
      const v = d.file.read(await f.arrayBuffer());
      fileNote = {key: d.key, text: `Found ${v} in ${f.name}`};
      go({params: {[d.key]: v}});
    } catch (e) {
      $(`#f-${d.key}`).textContent = e.message;
    }
  };
  if (fileNote && $(`#f-${fileNote.key}`)) $(`#f-${fileNote.key}`).textContent = fileNote.text;
  for (const d of game.params || []) {
    const el = $(`#p-${d.key}`);
    if (d.slider) {
      // the map follows the thumb, a moment after it stops; one history entry for the whole drag
      const send = () => {
        clearTimeout(slideTimer); slideTimer = null;
        if (+el.value === +state.params[d.key]) return;
        go({params: {[d.key]: el.value}, push: !slidePushed});
        slidePushed = true;
      };
      el.oninput = () => {
        $(`#o-${d.key}`).textContent = sliderText(d, el.value);
        clearTimeout(slideTimer); slideTimer = setTimeout(send, 150);
      };
      el.onchange = () => { send(); slidePushed = false; };
    } else el.onchange = () => go({params: {[d.key]: el.value}});
  }
  for (const b of document.querySelectorAll('[data-random]'))
    b.onclick = () => go({params: {[b.dataset.random]: Math.floor(Math.random() * 100000)}});
}

function applyLayers() {
  const off = hidden[state.game.id] || new Set();
  for (const el of overlay.getElement().querySelectorAll('[data-layer]'))
    el.style.display = off.has(el.dataset.layer) ? 'none' : '';
  for (const i of images) if (i.layer) i.overlay.getElement().style.display = off.has(i.layer) ? 'none' : '';
  const key = [...off].sort().join();
  if (drawLayer && key !== drawnOff) { drawnOff = key; drawLayer.redraw(); }
}

function search() {
  const q = $('#search').value.trim().toLowerCase();
  const hits = view.features.filter(f => !q || f.name.toLowerCase().includes(q) || (f.detail || '').toLowerCase().includes(q));
  $('#results').innerHTML = hits.slice(0, 200).map((f, i) =>
    `<li tabindex="0" data-i="${i}"><span>${esc(f.name)}</span><span class="where">x ${f.x}, y ${f.y}</span></li>`).join('');
  for (const li of document.querySelectorAll('#results li')) {
    const f = hits[li.dataset.i];
    li.onclick = () => openCell(f.x, f.y, true);
    li.onkeydown = e => { if (e.key === 'Enter') openCell(f.x, f.y, true); };
  }
}
$('#search').oninput = search;

// ---------- the map ----------

function cellAt(latlng) {
  const x = Math.floor(latlng.lng), y = Math.floor(-latlng.lat);
  return view && x >= 0 && y >= 0 && x < view.width && y < view.height ? [x, y] : null;
}

function openCell(x, y, pan, at) {
  const c = view.cell(x, y, at, hidden[state.game.id] || new Set());
  const box = c?.box ? L.latLngBounds(toLatLng(c.box[0], c.box[1] + c.box[3]), toLatLng(c.box[0] + c.box[2], c.box[1])) : cellBounds(x, y);
  selRect.setBounds(box).addTo(map);
  if (pan && !map.getBounds().contains(box)) map.panTo(box.getCenter());
  if (!c) return;
  const links = c.links || [];
  const html = `<h4>${esc(c.title)}</h4>${c.body || ''}${journey.cell(x, y)}<p class="xy">x ${x}, y ${y}${view.coords ? ` · ${esc(view.coords(x, y))}` : ''}</p>` +
    (links.length ? `<div class="links">${links.map((l, i) => `<button class="btn" data-link="${i}">${esc(l.label)}</button>`).join('')}</div>` : '');
  // no taller than leaves its square in view under it: a phone's map is low
  const maxHeight = Math.max(120, Math.min(440, map.getSize().y - 200));
  const popup = L.popup({maxWidth: 340, maxHeight, autoPanPadding: [30, 30], autoPanPaddingTopLeft: [30, 110]}).setLatLng(toLatLng(x + .5, y + .1)).setContent(html).openOn(map);
  for (const b of popup.getElement().querySelectorAll('[data-link]')) b.onclick = async () => {
    const l = links[b.dataset.link], ticket = showing;
    let focus = l.focus;
    if (typeof focus === 'function') {
      try { focus = await focus(); } catch (e) { console.error(e); focus = null; }
      if (ticket !== showing) return;   // gone elsewhere meanwhile
    }
    go({mapId: l.map || state.mapId, params: l.params, focus});
  };
}

map.on('mousemove', e => {
  const c = cellAt(e.latlng);
  if (c) { if (view.hover !== false) hoverRect.setBounds(cellBounds(c[0], c[1])).addTo(map); readout.set(`x ${c[0]}, y ${c[1]}${view.coords ? ` · ${view.coords(c[0], c[1])}` : ''}`); }
  else { hoverRect.remove(); readout.set('—'); }
});
map.on('click', e => { const c = cellAt(e.latlng); if (c) openCell(c[0], c[1], false, [e.latlng.lng, -e.latlng.lat]); });
map.on('moveend', () => { if (state.game) writeHash(false); });
function pixelMode() {
  map.getContainer().classList.toggle('pixels-crisp', nativeZoom === null || map.getZoom() >= nativeZoom - 0.01);
}
map.on('zoomend', pixelMode);

$('#side-toggle').onclick = () => {
  $('#side').classList.toggle('collapsed');
  requestAnimationFrame(() => {
    map.invalidateSize();
    // a map seen whole is fitted to the new size; one zoomed into keeps its zoom and centre
    if (!overlay || map.getZoom() !== fitted) return;
    map.fitBounds((wrapOverlay || overlay).getBounds(), {padding: [40, 40], animate: false});
    fitted = map.getZoom();
  });
};

window.addEventListener('popstate', () => {
  const h = readHash();
  state.game = h.game; state.mapId = h.mapId; state.params = h.params;
  show({initialView: h.view});
});

const journey = heroJourney({map, state, go, ready: () => view?.game === state.game && view.mapId === state.mapId, bounds: () => L.latLngBounds(toLatLng(0, view.height), toLatLng(view.width, 0))});

drawGames();
{
  const h = readHash();
  state.game = h.game; state.mapId = h.mapId; state.params = h.params;
  show({initialView: h.view});
}
