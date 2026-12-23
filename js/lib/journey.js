// A Hero's journey: the log the Underworld ports write of a playthrough (docs/journey.md), read and worked out for
// the map. No page and no map here, so tests/journey.test.mjs can run it.
//
// A log is JSON lines: a header {"journey": 1, "game": "uw1", "fields": [...]}, then one array an entry, in the order
// of the header's fields. Entries come here as objects with those names, plus:
//   i        its place in the whole journey
//   file     the index of the file it came from
//   undone   true when a later restore went back to before it: it happened to the player, not to the hero
// The ports of Ultima VI and its engine's games write other fields (fromU6 below); their entries come here with the same names as the rest, and:
//   party    how many are in it
//   apart    true when it doesn't follow on from the entry before, though its event doesn't say so

export class JourneyError extends Error {}

// Ultima VI's calendar, 12 months of 28 days, as seconds, and back as the game writes it (month-day-year)
const u6Clock = s => { const [y, m, d, h, min] = s.split(/\D/).map(Number); return ((((y * 12 + m - 1) * 28 + d - 1) * 24 + h) * 60 + min) * 60; };
export const u6ClockText = c => {
  const two = n => String(n).padStart(2, '0'), days = Math.floor(c / 86400), months = Math.floor(days / 28);
  return `${months % 12 + 1}-${days % 28 + 1}-${Math.floor(months / 12)}, ${two(Math.floor(c / 3600) % 24)}:${two(Math.floor(c / 60) % 60)}`;
};

// The games whose ports write Ultima VI's fields
const U6_LOGS = new Set(['u6', 'md']);

// Ultima VI's entries (turn, event, x, y, z, time, type, party, rng) under the names the others have. Its z is the
// level, and a turn is an entry even when nobody moved. The place is that of whoever leads: when that passes to another
// member (`type` changes), the next entry can be squares away, where nobody walked. The world wraps at its edges.
function fromU6(entries) {
  let prev = null;
  return entries.map(({time, turn, rng, ...e}) => {
    e = {...e, event: e.event === 'turn' ? 'step' : e.event, level: e.z, clock: u6Clock(time)};
    if (prev && prev.level === e.level) {
      const far = Math.max(Math.abs(e.x - prev.x), Math.abs(e.y - prev.y));
      if (far > 1 && e.type !== prev.type || far > (e.level ? 128 : 512)) e.apart = true;
    }
    return prev = e;
  });
}

export function parseJourney(text, name = 'the file') {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  let head = null;
  try { head = JSON.parse(lines[0]); } catch {}
  if (!head || !head.journey || !Array.isArray(head.fields)) throw new JourneyError(`${name} isn’t a Hero’s journey log.`);
  if (head.journey !== 1) throw new JourneyError(`${name} is from a newer version of the game port than this page can read.`);
  const entries = [];
  for (let n = 1; n < lines.length; n++) {
    let v;
    // a crash can cut the last line short; anywhere else a bad line means the file is damaged
    try { v = JSON.parse(lines[n]); } catch { if (n === lines.length - 1) break; throw new JourneyError(`${name} is damaged at line ${n + 1}.`); }
    const e = {};
    head.fields.forEach((f, k) => { e[f] = v[k]; });
    entries.push(e);
  }
  return {name, game: head.game, build: head.build, entries: U6_LOGS.has(head.game) ? fromU6(entries) : entries};
}

// Several sessions as one journey, in the order of their names (the ports name them by date and time)
export function joinJourney(files) {
  const games = new Set(files.map(f => f.game));
  if (games.size > 1) throw new JourneyError('These logs are from different games. Open one game’s logs at a time.');
  const sorted = [...files].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0), all = [];
  sorted.forEach((f, file) => { for (const e of f.entries) all.push({...e, i: all.length, file, undone: false}); });
  // A restore undoes what came after the save it restores: the last save in that slot, when the clock agrees (the
  // slot may have been saved in a session that isn't here); else whatever is later than the restored game's clock,
  // back to the last new game.
  for (const r of all) {
    // a session can also begin from the game as it was last saved, before play the one before it lost
    if (r.event !== 'restore' && !(r.event === 'start' && r.i && all[r.i - 1].clock > r.clock)) continue;
    let from = -1;
    for (let j = r.i - 1; j >= 0; j--) if (r.event === 'restore' && all[j].event === 'save' && all[j].a === r.a) { if (all[j].clock === r.clock) from = j; break; }
    if (from >= 0) { for (let j = from + 1; j < r.i; j++) all[j].undone = true; continue; }
    for (let j = r.i - 1; j >= 0 && all[j].clock > r.clock; j--) { all[j].undone = true; if (all[j].event === 'new') break; }
  }
  return {game: sorted[0]?.game, files: sorted.map(f => f.name), entries: all};
}

// entries that don't follow on from the one before: no line is drawn to them
const BREAKS = new Set(['start', 'new', 'restore', 'teleport', 'level']), breaks = e => BREAKS.has(e.event) || e.apart;

// What one level shows once entries 0..upto have happened:
//   squares  Map of 'x,y' -> {x, y, visits, last (the entry last there), undone (only ever visited in undone play),
//            events: [entry, ...]}
//   paths    [{undone, points: [[x, y, entry], ...]}]
//   jumps    [[x, y, x, y, undone, entry]], teleports within the level
export function levelView(j, level, upto = j.entries.length - 1) {
  const squares = new Map(), paths = [], jumps = [];
  let line = null, prev = null;
  for (let i = 0; i <= upto && i < j.entries.length; i++) {
    const e = j.entries[i], here = e.level === level;
    if (here) {
      const k = `${e.x},${e.y}`, moved = !prev || prev.level !== level || prev.x !== e.x || prev.y !== e.y;
      let s = squares.get(k);
      if (!s) squares.set(k, s = {x: e.x, y: e.y, visits: 0, undone: true, events: []});
      if (moved || breaks(e)) s.visits++;
      s.last = i;
      if (!e.undone) s.undone = false;
      if (e.event !== 'step') s.events.push(e);
      if (e.event === 'teleport' && prev?.level === level) jumps.push([prev.x, prev.y, e.x, e.y, e.undone, i]);
      if (!line || breaks(e)) paths.push(line = {undone: e.undone, points: [[e.x, e.y, i]]});
      else if (moved) {
        // where play turns from undone to kept (or back) without a break, the new line starts where the old one ends
        if (line.undone !== e.undone) paths.push(line = {undone: e.undone, points: [line.points.at(-1)]});
        line.points.push([e.x, e.y, i]);
      }
    } else line = null;
    prev = e;
  }
  return {squares, paths, jumps};
}

// How strongly to draw what happened at entry i when the journey is at entry `at`, in AGES steps: 1 for the newest,
// fading with the share of the journey since then to FAINTEST for its beginning
export const AGES = 12, FAINTEST = .25;
export const strength = (i, at) => {
  const age = at > 0 ? Math.min(AGES - 1, Math.floor((at - i) / at * AGES)) : 0;
  return 1 - (1 - FAINTEST) * age / (AGES - 1);
};

// The totals up to an entry. Squares are places (level, x, y, z), counted once
export function totals(j, upto = j.entries.length - 1) {
  const places = new Set(), levels = new Set(), t = {steps: 0, deaths: 0, kills: 0, got: 0, lost: 0, teleports: 0, hurt: 0, restores: 0};
  for (let i = 0; i <= upto && i < j.entries.length; i++) {
    const e = j.entries[i];
    places.add(`${e.level},${e.x},${e.y},${e.z}`); levels.add(e.level);
    if (e.event === 'step') t.steps++;
    else if (e.event === 'death') t.deaths++;
    else if (e.event === 'kill') t.kills++;
    else if (e.event === 'get') t.got += e.b;
    else if (e.event === 'lose') t.lost += e.b;
    else if (e.event === 'teleport' || e.event === 'level') t.teleports++;
    else if (e.event === 'hurt') t.hurt += e.a;
    else if (e.event === 'restore') t.restores++;
  }
  return {...t, places: places.size, levels: levels.size};
}

// The kinds of event a map marks, in the order that wins when a square has several
export const KINDS = [
  {id: 'deaths', name: 'Deaths', events: ['death', 'resurrect', 'jail', 'ending'], color: '#c62828'},
  {id: 'fights', name: 'Fights', events: ['kill', 'hurt'], color: '#e4572e'},
  {id: 'travel', name: 'Teleports and level changes', events: ['teleport', 'level', 'moongate', 'redgate', 'orb', 'dream', 'wake'], color: '#8e5bd0'},
  {id: 'people', name: 'Conversations', events: ['talk'], color: '#2f8fd6'},
  {id: 'items', name: 'Items gained and lost', events: ['get', 'lose'], color: '#3f9b4b'},
  {id: 'saves', name: 'Starts, saves and levels gained', events: ['start', 'new', 'save', 'restore', 'levelup', 'stat'], color: '#d6a21e'},
];
export const kindOf = Object.fromEntries(KINDS.flatMap(k => k.events.map(e => [e, k.id])));

export const clockText = c => {
  const two = n => String(n).padStart(2, '0');
  return `day ${Math.floor(c / 86400) + 1}, ${two(Math.floor(c / 3600) % 24)}:${two(Math.floor(c / 60) % 60)}`;
};

// An entry in plain words. names: data/<game>/names.json, or a game's own words for some events ({events: {dream: '…'}});
// levelName(id)
export function describe(e, names, levelName = id => `level ${id}`) {
  const an = s => s.replace(/^a (?=[aeiou])/i, 'an ');      // the games' own strings say "a acid slug"
  const bare = s => s.replace(/^(an?|the|some) /i, '');
  const item = (id, n) => {
    const w = names?.items[id];
    if (!w) return `item ${id}${n > 1 ? ` (${n})` : ''}`;
    return n > 1 ? `${n} ${w[1] || bare(w[0])}` : an(w[0]);
  };
  const who = () => {
    const kind = an(names?.items[e.a]?.[0] || 'a creature'), name = names?.people[e.b];
    return !name ? kind : !names.items[e.a] || name.toLowerCase().includes(bare(kind).toLowerCase()) ? name : `${name} (${bare(kind)})`;
  };
  const slot = e.a === undefined ? '' : ` in slot ${e.a}`;    // Ultima VI has one saved game
  if (names?.events?.[e.event]) return names.events[e.event];
  switch (e.event) {
    case 'start': return 'Began here';
    case 'step': return 'Walked here';
    case 'new': return 'Began a new game';
    case 'save': return `Saved the game${slot}`;
    case 'restore': return `Restored the game${slot}`;
    case 'teleport': return 'Was teleported here';
    case 'level': return `Arrived ${/^(level|mars)/i.test(levelName(e.level)) ? 'on' : 'in'} ${levelName(e.level)}`;
    case 'moongate': return 'Entered a moongate';
    case 'redgate': return 'Entered a red moongate';
    case 'orb': return 'Made a red moongate with the Orb of the Moons';
    case 'death': return 'Died';
    case 'resurrect': return 'Came back to life';
    case 'jail': return 'Struck down by the guards and jailed';
    case 'dream': return 'Fell asleep and dreamed of the Ethereal Void';
    case 'wake': return 'Woke from the dream';
    case 'ending': return 'Won the game';
    case 'kill': return `Killed ${who()}`;
    case 'talk': return `Talked to ${who()}`;
    case 'hurt': return `Lost ${e.a} hit point${e.a === 1 ? '' : 's'}`;
    case 'stat': return `${['Strength', 'Intelligence', 'Dexterity'][e.a - 1] || 'A statistic'} rose to ${e.b}`;
    case 'levelup': return `Reached experience level ${e.a}`;
    case 'get': return `Got ${item(e.a, e.b)}`;
    case 'lose': return `Lost or used ${item(e.a, e.b)}`;
    default: return e.event;
  }
}
