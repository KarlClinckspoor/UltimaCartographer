// The Hero's journey panel and overlay: a playthrough's logs (js/lib/journey.js, docs/journey.md) drawn over the maps
// of a game that has a `journey` (js/app.js, the game module contract), with a timeline to move through it. The files
// are read in the browser and never leave it.
import {KINDS, JourneyError, clockText, describe, joinJourney, kindOf, levelView, parseJourney, strength, totals} from './lib/journey.js';
import {esc, f} from './lib/draw.js';

const $ = s => document.querySelector(s);
const PATH = '#ffd75e', UNDONE = '#d9584a';
const LIST = 200;               // events listed at once, around the current one

// marks, centred on 0, 0, about .6 of a square
const MARK = {
  deaths: c => `<path d="M-.2 -.2L.2 .2M.2 -.2L-.2 .2" stroke="#111" stroke-width=".26" stroke-linecap="round"/><path d="M-.2 -.2L.2 .2M.2 -.2L-.2 .2" stroke="${c}" stroke-width=".15" stroke-linecap="round"/>`,
  fights: c => `<path d="M0 -.3L.09 -.1L.3 -.08L.14 .07L.2 .29L0 .17L-.2 .29L-.14 .07L-.3 -.08L-.09 -.1z" fill="${c}" stroke="#111" stroke-width=".05"/>`,
  travel: c => `<circle r=".22" fill="none" stroke="#111" stroke-width=".2"/><circle r=".22" fill="none" stroke="${c}" stroke-width=".12"/>`,
  people: c => `<path d="M-.28 -.22H.28V.12H.02L-.12 .28V.12H-.28z" fill="${c}" stroke="#111" stroke-width=".05" stroke-linejoin="round"/>`,
  items: c => `<rect x="-.19" y="-.19" width=".38" height=".38" rx=".05" fill="${c}" stroke="#111" stroke-width=".05"/>`,
  saves: c => `<path d="M0 -.28L.28 0L0 .28L-.28 0z" fill="${c}" stroke="#111" stroke-width=".05"/>`,
};

// ctx: {map (Leaflet), bounds() of the current map, ready() (false while the map asked for is still loading), state, go}
export function heroJourney(ctx) {
  let j = null, names = null, at = 0, playing = null, overlay = null, note = '', drawn = null, frame = 0, built = null, hero = null, drawnMap = null;   // built: the journey the panel shows
  const off = new Set();        // kinds switched off, and 'squares', 'path', 'undone'

  const game = () => ctx.state.game;
  const active = () => j && game()?.id === j.game;
  const place = e => game().journey.place(e);
  const levelName = id => game().journey.levelName(id);
  const clock = c => (game().journey.clock || clockText)(c);
  // A map whose squares aren't squares of 1 by 1 says how big its tiles are: diamonds, w by h, around the place given
  const tile = () => game().journey.tile || null;
  const unit = () => tile() ? tile().w * .6 : 1;
  // Lines and marks don't shrink with the map below a square of 14 pixels: how much bigger to draw them (Ultima VI's
  // surface, 1024 squares wide, would show nothing of them when seen whole)
  const swell = () => Math.max(1, 14 / (unit() * 2 ** ctx.map.getZoom()));
  // the kinds of event the game's log has
  const kinds = () => KINDS.filter(k => game().journey.kinds?.includes(k.id) ?? true);
  const centre = e => { const p = place(e), h = tile() ? 0 : .5; return [p.x + h, p.y + h]; };
  const say = e => game().journey.words?.[e.event] ?? describe(e, names, levelName);

  async function open(files) {
    stop();
    try {
      const joined = joinJourney(await Promise.all([...files].map(async x => parseJourney(await x.text(), x.name))));
      if (!joined.entries.length) throw new JourneyError('This journey is empty: no game was started in that session.');
      if (joined.game !== game().id) throw new JourneyError(`This log is from ${{uw1: 'Ultima Underworld', uw2: 'Ultima Underworld II', u6: 'Ultima VI', se: 'The Savage Empire', md: 'Martian Dreams', u8: 'Ultima VIII'}[joined.game] || 'another game'}. Choose that game first.`);
      names = await game().journey.names();
      j = joined; at = j.entries.length - 1; note = '';
    } catch (e) {
      if (!(e instanceof JourneyError)) console.error(e);
      note = e instanceof JourneyError ? e.message : 'Couldn’t read that file.';
      panel();
      return;
    }
    panel();
    follow(true);
  }

  function close() { stop(); j = null; note = ''; draw(); panel(); }

  // ---- the map ----

  function svg() {
    const lv = game().journey.levelOf(ctx.state.mapId), v = levelView(j, lv, at), b0 = ctx.bounds(), W = b0.getEast() - b0.getWest(), H = b0.getNorth() - b0.getSouth(), u = unit() * swell(), T = tile();
    // where the entry i, on the square x, y, was
    const pos = (x, y, i) => centre({level: lv, x, y, z: j.entries[i].z});
    let b = '';
    const show = s => !(s.undone && off.has('undone'));
    if (!off.has('squares')) for (const s of v.squares.values()) if (show(s)) {
      const [x, y] = pos(s.x, s.y, s.last), o = .5 * strength(s.last, at), look = `fill="${s.undone ? UNDONE : PATH}" opacity="${f(o)}"`;
      b += T ? `<path d="M${x - T.w / 2} ${y}L${x} ${y - T.h / 2}L${x + T.w / 2} ${y}L${x} ${y + T.h / 2}z" ${look}/>` : `<rect x="${x - .5}" y="${y - .5}" width="1" height="1" ${look}/>`;
    }
    if (!off.has('path')) {
      const line = (p, c, w, dash = '') => `<path d="${p}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" ${dash}/>`;
      const at2 = q => pos(q[0], q[1], q[2]).join(' ');
      for (const undone of [true, false]) {
        if (undone && off.has('undone')) continue;
        // the lines by strength, the faintest (oldest) under the rest
        const by = new Map();
        for (const p of v.paths) if (p.undone === undone) {
          let last = null;
          for (let k = 1; k < p.points.length; k++) {
            const o = strength(p.points[k][2], at);
            by.set(o, (by.get(o) || '') + (o === last ? '' : 'M' + at2(p.points[k - 1])) + 'L' + at2(p.points[k]));
            last = o;
          }
        }
        for (const [o, d] of [...by].sort((a, b) => a[0] - b[0]))
          b += `<g opacity="${f(o)}">${line(d, '#1c1408', .2 * u, 'opacity=".55"')}${line(d, undone ? UNDONE : PATH, .1 * u)}</g>`;
        for (const q of v.jumps) if (q[4] === undone)
          b += line(`M${at2([q[0], q[1], q[5] - 1])}L${at2([q[2], q[3], q[5]])}`, '#8e5bd0', .1 * u, `stroke-dasharray="${.3 * u} ${.3 * u}" opacity="${f(strength(q[5], at))}"`);
      }
    }
    for (const s of v.squares.values()) if (show(s)) {
      const k = KINDS.find(q => !off.has(q.id) && s.events.some(e => kindOf[e.event] === q.id && !(e.undone && off.has('undone'))));
      if (k) { const [x, y] = pos(s.x, s.y, s.last); b += `<g transform="translate(${x} ${y})${u !== 1 ? ` scale(${u})` : ''}" opacity="${f(.4 + .6 * strength(s.last, at))}">${MARK[k.id](k.color)}</g>`; }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${b}</svg>`;
  }

  function draw() {
    if (!ctx.ready()) return;   // refresh() draws it
    const on = active() && game().journey.levelOf(ctx.state.mapId) !== null;
    const key = on ? `${ctx.state.mapId}|${at}|${swell()}|${[...off].sort()}` : null;
    if (key === drawn && (!on || overlay)) return;
    drawn = key; drawnMap = ctx.state.mapId;
    overlay?.remove(); overlay = null;
    if (!on) { hero?.remove(); hero = null; return; }
    const el = new DOMParser().parseFromString(svg(), 'image/svg+xml').documentElement;
    overlay = window.L.svgOverlay(el, ctx.bounds(), {interactive: false, zIndex: 5, className: 'hero-journey'}).addTo(ctx.map);
    // the hero, the same size at any zoom, sliding from square to square while the journey plays
    const e = j.entries[at], c = centre(e);
    if (e.level !== game().journey.levelOf(ctx.state.mapId)) { hero?.remove(); hero = null; return; }
    const ll = [-c[1], c[0]];
    if (!hero) hero = window.L.marker(ll, {icon: window.L.icon({iconUrl: 'img/hero.png', iconSize: [32, 32], className: 'hero-marker'}), interactive: false, keyboard: false, zIndexOffset: 1000}).addTo(ctx.map);
    const from = hero.getLatLng(), near = Math.abs(from.lat - ll[0]) + Math.abs(from.lng - ll[1]) < 4 * (tile()?.w || 1);
    hero.getElement().classList.toggle('walking', !!playing && near);
    hero.setLatLng(ll);
  }

  // The current entry's square brought into view, its level opened if need be
  function follow(center) {
    const e = j.entries[at], p = place(e);
    const c = centre(e);
    if (p.map !== ctx.state.mapId) {   // show() draws the overlay; the hero may have walked on by then
      const now = () => { const n = j?.entries[at]; return n && place(n).map === p.map ? centre(n) : c; };
      ctx.go({mapId: p.map, center: now, push: !playing});
      return;
    }
    timeline();
    if (!ctx.ready()) return;
    draw();
    const ll = window.L.latLng(-c[1], c[0]);
    if (center ? !ctx.map.getBounds().contains(ll) : !ctx.map.getBounds().pad(-.15).contains(ll)) ctx.map.panTo(ll);
  }

  function moveTo(i, center) {
    at = Math.max(0, Math.min(j.entries.length - 1, i));
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => { if (active()) follow(center); });
  }

  // ---- playing it ----

  function stop() { clearInterval(playing); playing = null; hero?.getElement()?.classList.remove('walking'); const b = $('#jr-play'); if (b) b.textContent = 'Play'; }
  function play() {
    if (playing) return stop();
    if (at >= j.entries.length - 1) at = 0;
    $('#jr-play').textContent = 'Pause';
    // about a minute for any journey, but never slower than eight steps a second
    const each = Math.max(1, Math.round(j.entries.length / 480));
    playing = setInterval(() => {
      if (document.hidden) return;
      if (!active() || at >= j.entries.length - 1) return stop();
      moveTo(at + each);
    }, 125);
  }

  // ---- the panel ----

  function panel() {
    const el = $('#journey');
    el.hidden = !game()?.journey;
    built = active() ? j : null;
    if (el.hidden) return;
    const openBtn = `<label class="btn file-btn">${j ? 'Open others…' : 'Open journey logs…'}<input type="file" id="jr-file" accept=".jsonl" multiple hidden></label>`;
    if (!active()) {
      el.innerHTML = `<h2 class="sec">Hero’s journey</h2><p class="muted">See a playthrough on the map: every square visited, ${kinds().length < KINDS.length ? 'deaths, teleports and saves' : 'items, fights, deaths and teleports'}. The game port saves one log a session${game().journey.where || ' in its <b>journeys</b> folder'}; choose one or several.</p>
        <div class="row">${openBtn}</div>${note ? `<p class="jr-note" role="alert">${esc(note)}</p>` : ''}`;
    } else {
      const toggle = (id, name, mark) => `<li><label><input type="checkbox" data-jr="${id}" ${off.has(id) ? '' : 'checked'}>${mark}<span>${esc(name)}</span></label></li>`;
      const box = c => `<svg viewBox="0 0 1 1"><rect width="1" height="1" fill="${c}" opacity=".6"/></svg>`;
      const stroke = c => `<svg viewBox="0 0 1 1"><path d="M.1 .8L.45 .35L.9 .2" fill="none" stroke="#1c1408" stroke-width=".26"/><path d="M.1 .8L.45 .35L.9 .2" fill="none" stroke="${c}" stroke-width=".14"/></svg>`;
      el.innerHTML = `<h2 class="sec">Hero’s journey</h2>
        <div class="row jr-row"><button class="btn" id="jr-play">${playing ? 'Pause' : 'Play'}</button>
          <input type="range" class="slider" id="jr-time" min="0" max="${j.entries.length - 1}" value="${at}" aria-label="Moment of the journey"></div>
        <p id="jr-now"></p><p id="jr-totals" class="muted"></p>
        <ul id="jr-list"></ul>
        <ul class="jr-layers">${toggle('squares', 'Squares visited (fainter: longer ago)', box(PATH))}${toggle('path', 'Path', stroke(PATH))}
          ${j.entries.some(e => e.undone) ? toggle('undone', 'Undone by restoring a save', stroke(UNDONE)) : ''}
          ${kinds().map(k => toggle(k.id, k.name, `<svg viewBox="-.5 -.5 1 1">${MARK[k.id](k.color)}</svg>`)).join('')}</ul>
        <div class="row jr-row">${openBtn}<button class="btn" id="jr-close">Close journey</button></div>
        ${note ? `<p class="jr-note" role="alert">${esc(note)}</p>` : ''}`;
      $('#jr-play').onclick = play;
      $('#jr-time').oninput = e => { stop(); moveTo(+e.target.value); };
      $('#jr-close').onclick = close;
      for (const c of el.querySelectorAll('[data-jr]')) c.onchange = () => { if (c.checked) off.delete(c.dataset.jr); else off.add(c.dataset.jr); draw(); list(); };
      timeline();
    }
    $('#jr-file').onchange = e => { if (e.target.files.length) open(e.target.files); };
  }

  const listed = e => e.event !== 'step' && !off.has(kindOf[e.event]) && !(e.undone && off.has('undone'));

  // The events around the current one; a click goes there
  function list() {
    const ul = $('#jr-list');
    if (!ul) return;
    const ev = j.entries.filter(listed);
    let cur = ev.findLastIndex(e => e.i <= at);
    const from = Math.max(0, Math.min(cur - LIST / 2, ev.length - LIST));
    ul.innerHTML = ev.slice(from, from + LIST).map((e, k) => `<li tabindex="0" data-i="${e.i}" class="${from + k === cur ? 'current' : ''}${e.undone ? ' undone' : ''}"><span>${esc(say(e))}</span><span class="where">${esc(levelName(e.level))}</span></li>`).join('');
    for (const li of ul.children) {
      li.onclick = () => { stop(); moveTo(+li.dataset.i, true); };
      li.onkeydown = e => { if (e.key === 'Enter') li.onclick(); };
    }
    const c = ul.querySelector('.current');
    if (c) ul.scrollTop = c.offsetTop - ul.offsetTop - ul.clientHeight / 2;
  }

  function timeline() {
    if (!$('#jr-time')) return;
    const e = j.entries[at], t = totals(j, at), n = (v, one, many) => `${v.toLocaleString('en')} ${v === 1 ? one : many}`;
    $('#jr-time').value = at;
    $('#jr-now').innerHTML = `<b>${esc(say(e))}</b><br><span class="muted">${esc(levelName(e.level))}, ${clock(e.clock)}${e.hp === undefined ? '' : `, ${n(e.hp, 'hit point', 'hit points')}`}${e.party > 1 ? `, party of ${e.party}` : ''}${e.undone ? ' · undone later by a restore' : ''}</span>`;
    $('#jr-totals').textContent = [n(t.places, 'place visited', 'places visited'), n(t.levels, 'level', 'levels'), ...(kinds().some(k => k.id === 'fights') ? [n(t.kills, 'kill', 'kills')] : []), n(t.deaths, 'death', 'deaths'), n(t.restores, 'restore', 'restores')].join(' · ');
    list();
  }

  ctx.map.on('zoomend', () => { if (overlay && drawnMap === ctx.state.mapId) draw(); });

  return {
    // after the viewer has drawn a map
    refresh() {
      if (!active()) stop();
      draw();
      if (active() && built === j) timeline(); else panel();   // not built again: the slider may be under the thumb
    },
    // what happened on a square so far, for its card
    cell(x, y) {
      if (!active()) return '';
      const lv = game().journey.levelOf(ctx.state.mapId);
      if (lv === null) return '';
      const T = tile(), here = q => {
        const p = place({level: lv, x: q.x, y: q.y, z: j.entries[q.last].z});
        return T ? Math.abs(p.x - x) / (T.w / 2) + Math.abs(p.y - y) / (T.h / 2) <= 1 : p.x === x && p.y === y;
      };
      const s = [...levelView(j, lv, at).squares.values()].filter(here).sort((a, b) => b.last - a.last)[0];
      if (!s) return '';
      const ev = s.events.filter(listed);
      return `<div class="jr-cell"><p><b>The hero’s journey</b>: here ${s.visits === 1 ? 'once' : `${s.visits} times`}.</p>` +
        (ev.length ? `<ul>${ev.slice(0, 12).map(e => `<li>${esc(say(e))} <span class="muted">${clock(e.clock)}${e.undone ? ', undone' : ''}</span></li>`).join('')}</ul>${ev.length > 12 ? `<p class="muted">…and ${ev.length - 12} more.</p>` : ''}` : '') + '</div>';
    },
  };
}
