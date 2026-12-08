// Ultima: Runes of Virtue II (Game Boy, 1993): Britannia and all 184 areas, from the ROM (extracted to data/rov2 by
// tools/extract-rov2.mjs). Formats: rov2_decompiled/docs/FORMATS.md (sections below).
import {esc, g, svgDoc, swatch, ring, label, gridLines, gridSwatch, p, canvas, image, json} from '../../lib/draw.js';

const DATA = new URL('../../../data/rov2/', import.meta.url);
const hex = n => n.toString(16).toUpperCase().padStart(2, '0');
const C = {warp: '#6cc5d9', overworld: '#e0b354', actor: '#e57a7a', hidden: '#b48cff', items: '#f0c419', prices: '#7fd67f', spots: '#f4efe0', events: '#ff9d5c', trigger: '#ff5cc8'};
// Actor types (entries of kind 1, FORMATS.md 8), named from the game's sprites: rov2_decompiled's actors.csv.
// '(in a wall)': the actor showed no sprite in the emulator and stood inside a wall; what it does comes from its
// behaviour (BEHAVIOURS below).
const ACTORS = {0: "bat", 1: "seahorse", 2: "snake", 3: "rat", 4: "skeleton", 5: "ant", 6: "(in a wall)", 7: "orc", 8: "gremlin", 9: "squid", 11: "slime", 12: "tiger", 13: "mage", 14: "sea snake", 15: "(in a wall)", 16: "boulder", 17: "(in a wall)", 18: "(in a wall)", 19: "wisp", 20: "dragon head", 21: "(in a wall)", 22: "gazer", 23: "top of a large monster", 24: "top of a large monster", 25: "lich", 26: "pirate", 28: "moving wall", 29: "spider", 30: "frog", 31: "skeleton", 32: "ghost", 33: "troll", 34: "(in a wall)", 35: "blob monster", 37: "pirate", 38: "horned rabbit", 39: "(in a wall)", 41: "(in a wall)", 42: "(in a wall)", 43: "(in a wall)", 44: "pirate", 45: "blade trap", 46: "saw trap", 47: "boat", 48: "boulder", 51: "chest", 52: "box", 57: "locked door", 58: "bat", 59: "reaper", 60: "skeleton", 61: "skeleton", 62: "gazer", 63: "boulder", 64: "tiger", 67: "sea serpent", 68: "(in a wall)", 70: "zombie", 71: "headless", 72: "boat", 73: "seahorse", 74: "troll", 75: "(in a wall)", 77: "(in a wall)", 78: "(in a wall)", 79: "zombie", 80: "humanoid monster", 81: "boulder", 82: "troll", 83: "peasant", 85: "peasant", 86: "blob", 87: "Lord British", 88: "Sherry, the talking rat", 89: "Chuckles, the jester", 90: "mage", 91: "shopkeeper", 93: "child", 94: "shopkeeper", 95: "shopkeeper", 96: "shopkeeper or baker", 97: "shopkeeper or baker", 98: "shopkeeper", 99: "woman", 100: "shopkeeper or baker", 101: "shopkeeper", 102: "woman", 103: "knight", 104: "shopkeeper or baker", 105: "woman", 106: "shopkeeper", 107: "shopkeeper", 108: "shopkeeper", 109: "shopkeeper or baker", 110: "shopkeeper", 111: "girl", 112: "mage", 113: "shopkeeper or baker", 114: "woman", 115: "woman", 116: "shopkeeper", 117: "woman", 118: "knight", 119: "woman", 120: "shopkeeper", 121: "shopkeeper or baker", 122: "wizard", 123: "(in a wall)", 124: "(in a wall)", 125: "shopkeeper"};
// Entries of kinds 0 and 2 (FORMATS.md 9), named from what the emulator shows on their square: rov2_decompiled's objects.csv.
const ITEMS = {0: "soup", 1: "potion", 2: "heart", 3: "star", 4: "coin", 5: "gem", 6: "heart key", 7: "key", 8: "key", 9: "leather armour", 10: "chainmail", 12: "door", 13: "shield", 16: "sword", 18: "axe", 19: "crossbow", 20: "bow", 22: "pendant", 23: "staff", 26: "ring", 27: "goblet", 28: "bugle", 29: "hammer", 30: "potion?", 31: "cheese", 33: "boots", 34: "fly swatter?", 130: "chest", 131: "chest", 136: "chest", 158: "chest"};   // names by eye; byte 2 < $80 is drawn as its bank-12 picture
const SPOTS = {0: "price tag 5", 1: "price tag 10", 2: "price tag 15", 4: "price tag 25", 5: "price tag 35", 6: "price tag 50", 7: "price tag 60", 10: "price tag 7", 11: "price tag 1", 35: "web", 64: "sign", 65: "sign", 66: "sign", 67: "sign", 72: "book", 80: "boulder", 88: "piano", 130: "stone head", 162: "stone head", 192: "stone", 208: "mushroom"};
// Kind 2 entries are run by L_01_6F91 (FORMATS.md 9): at load only price tags, $10-$1F and flags; the rest when an
// event makes them (FORMATS.md 3). Missile traps ($60 and up): the high nibble picks the missile, the arrival field / 2
// the direction (8 ways, clockwise from up).
const DIRS = ['up', 'up and right', 'right', 'down and right', 'down', 'down and left', 'left', 'up and left'];
const MISSILES = {0x80: 'an arrow'};
const isMissile = v => v >= 0x60 && (v & 0xF0) !== 0xD0;
function action(e) {   // [short name, sentence] for a kind-2 entry, or null for price tags, spots and $2F (no handler)
  const v = e.value, f = c => 8 * ((c & 15) % 5) + (e.arrive >> 1) + 1;
  if (v >= 0x10 && v < 0x20) return ['switch', `${v & 1 ? 'Sets' : 'Clears'} switch ${(v >> 1) & 7} of the area (bit of $C748).`];
  if (v === 0x20) return ['monsters vanish', 'Removes every monster in the area.'];
  if (v === 0x22 || v === 0x23) return ['wall heads fire', 'The stone heads of the area push the block in front of them and each fires a missile (kind $1E), once per area.'];
  if (v === 0x24) return ['quake', 'The ground shakes (sound $36) and stuns the players and the other actors.'];
  if (v === 0x2A) return ['marked square', 'Marks this square; actors of behaviour 40 go for it.'];
  if (v === 0x2E) return ['room revealed', 'Uncovers the room (a house) at this square, as when the player walks in.'];
  if (v === 0x25 || v === 0x26) return ['actor switch', `Changes a state bit of the next actor in the list (bit 0 of its $CExx := ${v & 1}).`];
  if (v === 0x29) return ['re-arm', 'Lets every trigger of the area fire again.'];
  if (v === 0x2B) return ['chance', 'One time in four, also makes the next entry.'];
  if (v === 0x2C) return ['chance', 'One time in two, also makes the next entry.'];
  if (v === 0x2D) return ['chance', 'Makes the next entry or the one after it, at random.'];
  if (v >= 0x30 && v <= 0x34) return [`sets flag ${f(v)}`, `Sets flag ${f(v)}.`];
  if (v >= 0x35 && v <= 0x39) return [`clears flag ${f(v)}`, `Clears flag ${f(v)}.`];
  if (v >= 0x3A && v <= 0x3E) return [`tests flag ${f(v)}`, `Tests flag ${f(v)}; the next entry is made only if the test passes.`];
  if (v >= 0x50 && v < 0x60) return ['sound', `Plays sound $${hex((v - 0x50) << 4 | e.arrive & 1)}.`];
  // $D0: table byte $FF, so SpawnMissileRing (0:$09B2, read in the code; FORMATS.md 9 says it does nothing)
  if (v === 0xD0) return ['missile burst', 'A blast (sound $02) sends eight missiles of kind $1A out, one each way.'];
  if (isMissile(v)) return [`${MISSILES[v & 0xF0] ? MISSILES[v & 0xF0].replace(/^an? /, '') : 'missile'} trap`,
    `Shoots ${MISSILES[v & 0xF0] || `a missile (kind $${hex(v & 0xF0)})`} ${DIRS[e.arrive >> 1 & 7]}${v & 15 ? ` along path ${v & 15}` : ''}.`];
  return null;
}
const objectsOf = a => a.entries.filter(e => (e.kind === 0 || e.kind === 2) && e.x < a.width && e.y < a.height).map(e => {
  const act = e.kind === 2 && !SPOTS[e.value] ? action(e) : null;
  const name = e.kind === 0 ? (e.value < 0x80 ? ITEMS[e.value] || 'item' : e.value < 0xC0 ? `hidden ${ITEMS[e.value & 0x3F] || 'item'}` : null) : SPOTS[e.value] || (act && e.madeBy ? act[0] : null);
  return name && {e, name, layer: e.kind === 2 ? (name.startsWith('price') ? 'prices' : SPOTS[e.value] ? 'spots' : 'events') : 'items'};
}).filter(Boolean);
// Events (FORMATS.md 3): what sets one off, and what it does.
// $F0-$F7 are also timers (UpdateEventTimers, rov2_decompiled ENGINE.md 8): timer n fires event $F0 + n at its own
// pace while switch n of the area (kind-2 actions $10-$1F) is clear. One phase per frame, eight phases.
const TIMER = ['8 frames (about 7 times a second)', '16 frames (about 4 times a second)', '32 frames (about twice a second)',
  '64 frames (about once a second)', '128 frames (about 2 seconds)', '256 frames (about 4 seconds)', '1,024 frames (about 17 seconds)', '3,072 frames (about 51 seconds)'];
const timerText = n => `every ${TIMER[n]} while switch ${n} is clear`;
const GAME_EVENTS = {0xF7: `when something moves onto a cell $11 or $76–$78, and ${timerText(7)}`, 0xF8: 'when the last monster here is killed', 0xF9: 'when the last item here is picked up',
  0xFA: 'about 2 seconds after something bumps into a cell $5B (it plays a sound and animates through cells $D9–$DC first; BumpCell)',
  0xFB: 'when a pushed block that is an event cell lands on another event cell (TryPushBlock)',
  0xFC: 'when an actor of behaviour 40 shows sprite $23 (ENGINE.md 6)'};
const cellsOf = (a, v) => { const out = []; a.bytes.forEach((b, i) => { if (b === v) out.push([i % a.width, Math.floor(i / a.width)]); }); return out; };
function triggerText(a, t) {
  if (t >= 0xF0) return GAME_EVENTS[t] || (t <= 0xF6 ? `${timerText(t - 0xF0)}, or when a cutscene calls event ${t - 0xF0} (command $09)` : `on game event $${hex(t)} (none in the data)`);
  const at = cellsOf(a, t);
  const where = at.length ? at.slice(0, 4).map(([x, y]) => `(${x}, ${y})`).join(', ') + (at.length > 4 ? ` and ${at.length - 4} more` : '') : null;
  return where ? `when the player walks into ${at.length > 1 ? 'one of the squares' : 'the square'} ${where}` : `when the player walks into a cell $${hex(t)} (none on the map at first: another event makes them)`;
}
function entryText(a, e) {   // what making entry e does
  const at = e.kind !== 0 && e.arrive & 1 && e.kind === 1 ? 'on a random square' : `at (${e.x}, ${e.y})`;
  if (e.kind === 0) {
    const it = ITEMS[e.value & 0x3F] || `item ${hex(e.value & 0x3F)}`;
    return `${it[0].toUpperCase()}${it.slice(1)} appears ${e.value & 0x40 ? 'on the square that set this off' : at}${e.value & 0x40 ? '' : ' (a chest there opens)'}`;
  }
  if (e.kind === 1) { const t = e.value & 0x7F, n = (e.arrive >> 1) + 1; return `${n > 1 ? `${n} × ` : 'A '}${actorName(t) || `actor type ${t}`} appears ${at}`; }
  if (e.kind === 3) return `A way to area ${hex(e.value)} opens at (${e.x}, ${e.y})`;
  const act = action(e);
  return act ? `At (${e.x}, ${e.y}): ${act[1].replace(/\.$/, '').replace(/^./, c => c.toLowerCase())}` : SPOTS[e.value] ? `A ${SPOTS[e.value]} at (${e.x}, ${e.y}) acts` : `Spot $${hex(e.value)} at (${e.x}, ${e.y}) acts (no handler for it in the code)`;
}
function opText(a, o) {
  if (o.make !== undefined) return a.entries[o.make] ? entryText(a, a.entries[o.make]) : `entry ${o.make} (none)`;
  if (o.replace) return `every cell $${hex(o.replace[0])} becomes $${hex(o.replace[1])}`;
  if (o.find !== undefined) return `the first cell $${hex(o.find)} is marked (where a following item appears)`;
  // $EF c (RunEventMapOperation): list-6 pair c = (offset, cell): the square that set the event off (or the one a
  // find marked), moved by (low nibble − 8, high nibble − 8), becomes that cell; the trigger may then fire again at once
  const l = a.list6 && a.list6[o.list6];
  if (!l) return `list-6 operation ${o.list6} (the area has no such pair)`;
  const dx = (l[0] & 15) - 8, dy = (l[0] >> 4) - 8, sq = !dx && !dy ? 'the square that set this off' : `the square ${[dx && `${Math.abs(dx)} ${dx > 0 ? 'right' : 'left'}`, dy && `${Math.abs(dy)} ${dy > 0 ? 'down' : 'up'}`].filter(Boolean).join(' and ')} of the one that set this off`;
  return `${sq} becomes cell $${hex(l[1])}`;
}
const eventText = (a, ev) => `${triggerText(a, ev.trigger)[0].toUpperCase()}${triggerText(a, ev.trigger).slice(1)}: ${ev.ops.map(o => opText(a, o)).join('; ')}.`;
const madeByText = (a, e) => e.madeBy ? p(`<span class="muted">Not there at first: made ${e.madeBy.map(q => triggerText(a, a.events[q].trigger)).join(', or ')} (FORMATS.md 3).</span>`) : '';
// People with something to say have their name in the talk (FORMATS.md 10): the speaker id is the actor type.
let TALK = {}, STATS = [], SETTERS = {};
// Flags (FORMATS.md 9, 10): who sets flag F in their talk
const flagNote = c => {
  const by = SETTERS[c.flag] || [];
  return `Only while flag ${c.flag} is ${c.when}${by.length ? ` (set by what ${by.map(esc).join(', ')} say${by.length > 1 ? '' : 's'})` : ''}.`;
};
// What an actor does, by its behaviour (record byte 0; rov2_decompiled docs/ENGINE.md 6 and the ActorBehaviorNN
// comments in labels.csv). Ranges there are in half-squares; here in squares. Behaviour 35 is left out: unclear.
const COMPANION = 'Following the player, fights beside them; otherwise walks a set route.';
const BEHAVIOURS = {
  1: 'Flies about at random and bites.', 2: 'Never moves; shoots at anyone in line with it.', 3: 'Wanders, chases and bites.',
  4: 'Dodges missiles and shoots or closes in.', 5: 'Wanders; chases anyone close by unless its hit points are 127.', 6: 'Bites, then lunges; chases.',
  7: 'Patrols, turning a quarter at walls, and shoots.', 8: 'Patrols, turning back at walls, and shoots.', 9: 'Wanders, chases and bites.',
  10: 'Chases and spins webs on the floor.', 11: 'Chases and shoots from close by.', 12: 'Shoots anyone in line within 2 squares, else closes in.',
  13: 'Steals an item or coins.', 14: 'Wanders, chases and bites.', 15: 'Chases, and hits for 64 from close by (never seen in play).',
  16: 'Dodges missiles and shoots.', 17: 'Shoots in line or chases.', 18: 'Hidden until a player comes next to it; then it turns into actor type 36.',
  19: 'Follows the walls, keeping them on its left, and hits what it touches.', 20: 'Follows the walls, keeping them on its right, and hits what it touches.',
  21: 'Shoots in line (from close by) or chases.', 22: 'Teleports to a random square.', 23: 'Shoots in line and chases; backs off when hurt.',
  24: 'Creeps toward its opponent.', 25: 'Flees and hides; now and then shoots.', 26: 'Keeps away from its opponent or closes in; heals up to 150 hit points.',
  27: 'Lies dormant, then fights in two phases: bites, shoots and calls up helpers.', 28: 'The head of a large monster: shoots at anyone within 5 squares.',
  29: 'Moves its large body and attacks anyone within 3 squares.', 30: 'Keeps 2 to 4 squares away and shoots when in line or diagonal; backs off when closer.',
  31: 'Hops toward its opponent and spits sideways when one is in line.', 32: 'Moves its large body and attacks from close by; stomps now and then: the ground shakes and stuns everyone.',
  33: 'Stands still.', 34: 'Waits, now and then dashing out; when hurt or approached it turns into actor type 37.',
  36: 'Moves about at random.', 37: 'Walks a set route where the area has one, else stands still.', 38: 'Stays beside the actor it belongs to and vanishes without it.',
  39: 'Heads one way, turning now and then, and closes in on anyone within 10 squares.', 40: 'Goes to the square a kind-2 action $2A marked, and vanishes there or after a while.',
  41: 'Shoots at anyone within 8 squares, then rests; else closes in or shoots when in line.', 42: COMPANION, 43: COMPANION, 44: COMPANION, 45: COMPANION, 50: COMPANION,
  46: 'Waits; once flag 15 is set it turns into actor type 39.', 47: 'Stays near its allies and shoots its opponents (never seen in play).',
  48: 'Shoots in line, chases, or follows an ally (never seen in play).', 49: 'While unhurt and no player is beside it, shoots now and then; otherwise turns into actor type 56.',
  51: 'Flickers (an animation; it does nothing else).'};
const statText = t => {
  const s = STATS[t];
  if (!s) return '';
  return `${statLine(s)}${BEHAVIOURS[s.behaviour] ? ` ${BEHAVIOURS[s.behaviour]}` : ''}`;
};
const statLine = s => {
  const hp = s.hp === 0x7F || s.hp === 0xFF ? `${s.hp} hit points (a value the code treats specially: probably cannot be killed)` : `${s.hp} hit points (${Math.ceil(s.hp / 8)} ${Math.ceil(s.hp / 8) === 1 ? 'hit' : 'hits'} of the starting sword's 8)`;
  // record byte 4 < $80: the missile it fires (ActorFireAtTarget); what each missile kind does is open in the decomp
  return `${hp}${s.damage ? `; touching it costs ${s.damage}` : s.attack ? `; shoots missile kind $${hex(s.attack)} (damage not known)` : ''}.`;
};
const actorName = t => TALK[t]?.name || (ACTORS[t] && ACTORS[t] !== '(in a wall)' ? ACTORS[t] : null);
// Who speaks for a map spot: signs $40-$47 are speakers 1-8, the book $48 speaker 9 (FORMATS.md 10).
const spotSpeaker = v => v >= 0x40 && v <= 0x48 ? v - 0x3F : null;
// Talk command $ED n (TalkCmdAction, rov2_decompiled ENGINE.md 18)
const DO = ([n, ...rest]) => n >= 0x10 ? `sound $${hex(n + 0x70 & 0xFF)}` : ({1: 'restarts the game', 2: '', 3: 'raises thy strength', 4: 'raises thine intelligence', 5: 'raises thy speed',
  6: '<br>', 7: 'sets its own mark', 8: 'clears its own mark', 9: 'if it bears its mark', 10: `changes its sprite to $${hex(rest.reduce((v, x) => v * 16 + x - 1, 0))}`,
  11: 'silence', 12: 'refills thy magic', 13: 'if the Black Knight is vanquished'})[n] ?? `action ${n}`;
// What a speaker says in area id: the records for that area, else those for any area ($01). Commands become short
// notes in grey; $00 ends a branch, so each branch starts a new line.
function talkHtml(sp, id) {
  if (!sp) return '';
  const recs = sp.talk.filter(r => r.area === id).length ? sp.talk.filter(r => r.area === id) : sp.talk.filter(r => r.area === 1);
  const item = n => ITEMS[n - 0x20] ? `the ${ITEMS[n - 0x20]}` : `item ${hex(n)}`;
  const bcd = args => args.reduce((n, x) => n * 16 + x - 1, 0);   // two digits, each + 1 (TalkReadBcd)
  const ev = t => { const e = (loaded.areas[id]?.events || []).filter(q => q.trigger === t); return e.length ? `: ${e.flatMap(q => q.ops).map(o => opText(loaded.areas[id], o)).join('; ')}` : ''; };
  const note = ({cmd, args}) => {
    const t = cmd === 'if has item' ? `if thou hast ${item(args[0])}` : cmd === 'give item' ? `gives ${item(args[0])}` : cmd === 'take item' ? `takes ${item(args[0])}`
      : /coins/.test(cmd) ? `${cmd} ${args.map(a => a - 1).join('')}` : cmd === 'do' ? DO(args) : cmd === 'run trigger' ? `sets off trigger $${hex(bcd(args))}${ev(bcd(args))}`
      : cmd === 'if test' ? 'one time in two' : cmd === 'if at' ? `if standing at (${args[0]}, ${args[1]})` : cmd === 'menu' || cmd === 'menu 2' ? 'a choice' : cmd === 'then' || cmd === 'else' ? ''
      : `${cmd}${args.length ? ' ' + args.map(hex).join(' ') : ''}`;
    return t === '<br>' ? '<br>' : t ? ` <span class="muted">[${esc(t)}]</span> ` : ' ';
  };
  return recs.map(r => p(r.text.map(x => typeof x === 'string' ? esc(x) : x.cmd === 'end' ? '<br>' : note(x)).join('').replace(/(<br>\s*)+$/, ''))).join('');
}
// byte 2 bit 7 set: not created by the area's set-up (FORMATS.md 8); the 4-bit field gives the count, field >> 1, plus 1.
// field bit 0: a random square (x - 16, y - 16 from a random cell; none if that is outside the area), so not drawn.
const actorsOf = a => a.entries.filter(e => e.kind === 1 && e.value < 0x80 && !(e.arrive & 1));
const randomActors = a => a.entries.filter(e => e.kind === 1 && e.value < 0x80 && e.arrive & 1);
// byte 2 bit 7: made later by an event (FORMATS.md 3), type byte 2 & $7F
const laterActorsOf = a => a.entries.filter(e => e.kind === 1 && e.value >= 0x80 && !(e.arrive & 1) && e.x < a.width && e.y < a.height);
// Event cells $D5 + k are drawn as the area's list-4 byte k (FORMATS.md 3).
const look = (a, v) => v >= 0xD5 && v < 0xEF && a.disguise && v - 0xD5 < a.disguise.length ? a.disguise[v - 0xD5] : v;

let loaded = null, loading = null;
const load = () => loading ||= (async () => {
  const [d, tiles, sprites] = await Promise.all([json(new URL('rov2.json', DATA), 'run tools/extract-rov2.mjs'), image(new URL('tiles.png', DATA)), image(new URL('sprites.png', DATA))]);
  d.tiles = tiles; d.sprites = sprites; TALK = d.talk; STATS = d.actorStats;
  for (const sp of Object.values(d.talk)) for (const r of sp.talk) for (const x of r.text) if (x.cmd === 'set flag') (SETTERS[x.args[0]] ||= new Set()).add(sp.name);
  for (const k in SETTERS) SETTERS[k] = [...SETTERS[k]];
  for (const a of d.areas) a.bytes = Uint8Array.from(a.cells.match(/../g), b => parseInt(b, 16));
  d.isSection = id => d.overworld.sections.includes(id);
  d.groups = groups(d);
  loaded = d;
  return d;
})();

// Britannia is nine 32 x 32 sections, three a row, each starting 23 cells after the last: neighbours share 9
// columns or rows, cell for cell, and the map wraps at 69 (FORMATS.md 1). One 69 x 69 map, drawn as a single area.
function britannia(d) {
  const {sections, columns, step, size, world: n} = d.overworld, bytes = new Uint8Array(n * n);
  sections.forEach((id, k) => {
    const a = d.areas[id], ox = (k % columns) * step, oy = Math.floor(k / columns) * step;
    for (let i = 0; i < size * size; i++) bytes[((oy + Math.floor(i / size)) % n) * n + (ox + i % size) % n] = a.bytes[i];
  });
  // the entrances (FORMATS.md 6) are Britannia's warps: entry-shaped so renderParts treats them like any other
  const entries = d.entrances.map(e => ({x: e.x, y: e.y, kind: 3, value: e.to, arrive: e.arrive, land: e.land, entrance: e.index}));
  return {id: 'britannia', width: n, height: n, bytes, entries, outdoor: 1};
}

// The map list is grouped by place (FORMATS.md 7): the overworld entrance an area belongs to, named when the game
// names it (the eight caverns; Lord British's castle), else by its number and destination area.
function groups(d) {
  const label = k => { const e = d.entrances[k]; return e.name || `Entrance ${k} (area ${hex(e.to)})`; };
  const shared = ks => ks.length > 2 ? `Shared by entrances ${ks[0]}–${ks[ks.length - 1]}` : `Shared: ${ks.map(label).join(' and ')}`;
  const of = id => { const ks = d.areas[id].place; return !ks.length ? 'Reached by no warp' : ks.length === 1 ? label(ks[0]) : shared(ks); };
  const key = id => { const ks = d.areas[id].place; return !ks.length ? 1e6 : ks.length === 1 ? ks[0] : 1e3 + ks[0] * 30 + ks.length; };
  const ids = d.areas.filter(a => !d.isSection(a.id)).map(a => a.id).sort((x, y) => key(x) - key(y) || x - y);
  return {of, order: [...new Set(ids.map(of))], ids};
}

const areaName = (d, id) => id === 'britannia' || d.isSection(id) ? 'Britannia' : d.areas[id].name ? `${d.areas[id].name} (area ${hex(id)})` : `Area ${hex(id)}`;
const mapOf = (d, id) => d.isSection(id) ? 'britannia' : `a${hex(id)}`;
// Where a warp puts you (FORMATS.md 6): a square of the destination, or of Britannia for the overworld.
function arrival(d, e) {
  const to = d.areas[e.value], map = mapOf(d, to.id), name = areaName(d, to.id);
  const where = d.isSection(to.id) ? 'outside, on its entrance' : e.land.same ? `on the same square, (${e.land.x}, ${e.land.y})` : `on square (${e.land.x}, ${e.land.y})`;
  return {text: `Leads to ${esc(name)}, ${where}.`, link: {label: `Go to ${name}`, map, focus: [e.land.x, e.land.y]}};
}

// Cells drawn from bank 11's outdoor metatiles (FORMATS.md 4): tile 256 + n in tiles.png.
function tileOf(v, set) {
  if (!set) return v;
  const base = v >= 0x11 && v < 0x1f ? 0x11 : v >= 0x2c && v < 0x31 ? 0x1e : v === 0x34 || v === 0x35 ? 0x21 : v === 0x3c ? 0x27 : -1;
  return base < 0 ? v : 256 + v - base + (set === 2 ? 0x16 : 0);
}

// The map, then what the area puts on it, each on an image of its own (a layer): items (an item entry with byte 2 = v
// replaces its square with metatile v + $20 of bank 12, tile 304 + v + $20 here: FORMATS.md 9), actors and hidden
// actors (the sprite in byte 1 of the type's record, FORMATS.md 8; hidden ones half see-through).
const ITEM_TILE = 304 + 0x20;
// Large monsters are several sprites, every second one (the odd ones are the next animation frame), row by row from
// the actor's square: [columns, rows], as seen in the emulator (FORMATS.md 8). Record byte 11 marks them ($80, $a0,
// $c0) but does not give the shape.
const SHAPES = {20: [3, 2], 43: [3, 2], 23: [2, 2], 24: [2, 2], 30: [2, 1]};
function draw(d, parts, w, h) {
  const layers = ['', 'items', 'actors', 'hidden', 'later'].map(layer => { const c = canvas(w * 16, h * 16), x = c.getContext('2d'); x.imageSmoothingEnabled = false; return {c, x, layer}; });
  const [base, items, actors, hidden, later] = layers.map(l => l.x);
  const blit = (x, sheet, n, cx, cy) => x.drawImage(sheet, (n & 15) * 16, (n >> 4) * 16, 16, 16, cx * 16, cy * 16, 16, 16);
  const sprite = (x, t, cx, cy) => { const [cw, ch] = SHAPES[t] || [1, 1]; for (let k = 0; k < cw * ch; k++) blit(x, d.sprites, d.actorSprites[t] + 2 * k, cx + k % cw, cy + Math.floor(k / cw)); };
  for (const {a, ox, oy} of parts) {
    for (let i = 0; i < a.bytes.length; i++) blit(base, d.tiles, tileOf(look(a, a.bytes[i]), a.outdoor), ox + i % a.width, oy + Math.floor(i / a.width));
    for (const e of a.entries) if (e.kind === 0 && e.value < 0x80 && e.x < a.width && e.y < a.height) blit(items, d.tiles, ITEM_TILE + e.value, ox + e.x, oy + e.y);
    for (const e of actorsOf(a)) {
      const hid = !actorName(e.value), x = hid ? hidden : actors;
      x.globalAlpha = hid ? .55 : 1;
      sprite(x, e.value, ox + e.x, oy + e.y);
    }
    later.globalAlpha = .6;
    for (const e of laterActorsOf(a)) sprite(later, e.value & 0x7F, ox + e.x, oy + e.y);
  }
  return layers.map(({c, layer}) => layer ? {src: c.toDataURL(), layer} : {src: c.toDataURL()});
}

function renderParts(d, parts, w, h, title, extra) {
  let warps = '';
  const features = [], at = new Map();
  for (const {a, ox, oy} of parts) for (const e of a.entries) {
    if (e.kind !== 3 || e.value >= d.areas.length) continue;
    const x = ox + e.x, y = oy + e.y, to = e.value;
    warps += ring(x, y, d.isSection(to) ? C.overworld : C.warp);
    features.push({name: e.entrance === undefined ? `Way to ${areaName(d, to)}` : `Entrance ${e.entrance}: ${d.entrances[e.entrance].name || `area ${hex(to)}`}`, x, y});
    at.set(`${x},${y}`, {e, a});
  }
  let actors = '', hidden = '';
  const who = new Map();
  for (const {a, ox, oy} of parts) for (const e of actorsOf(a)) {
    const x = ox + e.x, y = oy + e.y, n = (e.arrive >> 1) + 1, name = actorName(e.value);
    if (name) {
      actors += (n > 1 ? label(x + .85, y + .95, `×${n}`, .38, C.actor, 'end') : '');
      features.push({name: `${name[0].toUpperCase()}${name.slice(1)}${n > 1 ? ` ×${n}` : ''}`, x, y});
    } else hidden += ring(x, y, C.hidden, '.15 .1', .05);
    if (!who.has(`${x},${y}`)) who.set(`${x},${y}`, []);
    who.get(`${x},${y}`).push({e, n, name});
  }
  // actors made later by events, and the squares that set events off (FORMATS.md 3)
  let trig = '';
  const late = new Map(), trigs = new Map();
  for (const {a, ox, oy} of parts) {
    for (const e of laterActorsOf(a)) {
      const x = ox + e.x, y = oy + e.y, t = e.value & 0x7F, name = actorName(t) || `actor type ${t}`;
      features.push({name: `${name[0].toUpperCase()}${name.slice(1)} (appears later)`, x, y});
      if (!late.has(`${x},${y}`)) late.set(`${x},${y}`, []);
      late.get(`${x},${y}`).push(e);
    }
    for (const ev of a.events || []) {
      if (ev.trigger >= 0xF0) continue;
      for (const [cx, cy] of cellsOf(a, ev.trigger)) {
        const x = ox + cx, y = oy + cy, k = `${x},${y}`;
        if (!trigs.has(k)) { trigs.set(k, []); trig += ring(x, y, C.trigger, '.12 .08', .06); features.push({name: `Trigger (cell ${hex(ev.trigger)})`, x, y}); }
        trigs.get(k).push(ev);
      }
    }
  }
  const lay = {items: '', prices: '', spots: '', events: ''}, things = new Map();
  for (const {a, ox, oy} of parts) for (const o of objectsOf(a)) {
    const x = ox + o.e.x, y = oy + o.e.y;
    if (!(o.layer === 'items' && o.e.kind === 0 && o.e.value < 0x80)) lay[o.layer] += ring(x, y, C[o.layer], '', .06);
    features.push({name: o.name[0].toUpperCase() + o.name.slice(1), x, y});
    if (!things.has(`${x},${y}`)) things.set(`${x},${y}`, []);
    things.get(`${x},${y}`).push(o);
  }
  const svg = svgDoc(w, h, g('warps', warps) + g('items', lay.items) + g('prices', lay.prices) + g('spots', lay.spots) + g('events', lay.events) +
    g('triggers', trig) + g('actors', actors) + g('hidden', hidden) + g('grid', gridLines(w, h)));
  const thingText = (a, list) => list.map(o => p(`${esc(o.name[0].toUpperCase() + o.name.slice(1))} <span class="muted">(entry of kind ${o.e.kind}, value ${hex(o.e.value)})</span>` +
    (o.e.kind === 0 && o.e.value >= 0x80 ? ` Not there at first: an event puts the ${esc(ITEMS[o.e.value & 0x3F] || 'item')} here (a chest here opens).` : '') +
    (o.e.kind === 2 && !SPOTS[o.e.value] && action(o.e) ? ` ${esc(action(o.e)[1])}` : '') +
    (o.e.onlyIf ? ` <span class="muted">${flagNote(o.e.onlyIf)}</span>` : '')) + madeByText(a, o.e)).join('');
  const lateText = (a, list) => list.map(e => p(`${esc(entryText(a, e).replace(/ at \(\d+, \d+\)$/, ' here'))} <span class="muted">(actor type ${e.value & 0x7F})</span>. ${statText(e.value & 0x7F)}`) + madeByText(a, e)).join('');
  const trigText = (a, list) => list.map(ev => p(esc(eventText(a, ev)))).join('');
  const actorText = list => list.map(({e, n, name}) => name ? `${n > 1 ? `${n} × ` : 'A '}${esc(name)} <span class="muted">(actor type ${e.value})</span>` +
      (TALK[e.value] ? '' : ` ${statText(e.value)}`) + (e.onlyIf ? ` <span class="muted">${flagNote(e.onlyIf)}</span>` : '')
    : `Actor type ${e.value}${n > 1 ? ` ×${n}` : ''}: ${ACTORS[e.value] ? 'no sprite showed in the emulator, and it stood inside a wall' : 'not identified in the emulator, so it has no name'}. ${statText(e.value)} <span class="muted">Drawn half see-through with the sprite its record names.</span>`).map(t => p(t)).join('');
  const cell = (x, y) => {
    const pt = parts.find(q => x >= q.ox && x < q.ox + q.a.width && y >= q.oy && y < q.oy + q.a.height);
    if (!pt) return null;
    const {a, ox, oy} = pt, v = a.bytes[(y - oy) * a.width + (x - ox)], k = `${x},${y}`;
    const wp = at.get(k), here = who.get(k), th = things.get(k), lt = late.get(k), tg = trigs.get(k), sq = `Square (${x - ox}, ${y - oy}).`;
    const cellNote = v !== look(a, v) ? ` Cell $${hex(v)}, drawn as $${hex(look(a, v))} (an event cell, FORMATS.md 3).` : '';
    const named = here && here.find(q => q.name);
    let title = `Metatile ${hex(look(a, v))}`, body = '', links = [];
    if (wp) {
      const {text, link} = arrival(d, wp.e), ent = wp.e.entrance !== undefined;
      title = ent ? `Entrance ${wp.e.entrance}: ${d.entrances[wp.e.entrance].name || `area ${hex(wp.e.value)}`}` : `Way to ${areaName(d, wp.e.value)}`;
      body += p(text) + p(`<span class="muted">${ent ? `Overworld entrance ${wp.e.entrance} (FORMATS.md 6).` : `A warp, arrival ${wp.e.arrive} (FORMATS.md 3, 6).`}</span>`);
      links = [link];
    } else if (here) title = named ? `${named.name[0].toUpperCase()}${named.name.slice(1)}` : 'Hidden actor';
    else if (th) title = th[0].name[0].toUpperCase() + th[0].name.slice(1);
    else if (lt) title = `${(actorName(lt[0].value & 0x7F) || 'Actor').replace(/^./, c => c.toUpperCase())} (appears later)`;
    else if (tg) title = 'Trigger';
    if (here) body += actorText(here) + here.map(q => talkHtml(TALK[q.e.value], a.id)).join('') + p(`<span class="muted">Placed when the area loads, here and on the free squares around it (FORMATS.md 8).</span>`);
    if (th) body += thingText(a, th) + th.map(o => o.e.kind === 2 && spotSpeaker(o.e.value) ? talkHtml(TALK[spotSpeaker(o.e.value)], a.id) : '').join('');
    if (lt) body += lateText(a, lt);
    if (tg) body += p('<b>Walking into this square sets off:</b>') + trigText(a, tg) + p('<span class="muted">A trigger fires again only after a short timer (about 16 frames) or when something re-arms the area (FORMATS.md 3).</span>');
    body += p(`<span class="muted">${esc(areaName(d, a.id))}. ${sq}${cellNote}</span>`);
    return {title, body, links};
  };
  const nw = parts.reduce((s, q) => s + q.a.entries.filter(e => e.kind === 3).length, 0);
  const na = parts.reduce((s, q) => s + actorsOf(q.a).reduce((t, e) => t + (e.arrive >> 1) + 1, 0), 0);
  const rnd = parts.flatMap(q => randomActors(q.a)).map(e => actorName(e.value) || `actor type ${e.value}`);
  if (rnd.length) extra += p(`On a random square when the area loads: ${esc(rnd.join(', '))}.`);
  // events with no square of their own (game events, and triggers whose cells another event makes)
  const ge = parts.flatMap(q => (q.a.events || []).filter(ev => ev.trigger >= 0xF0 || !cellsOf(q.a, ev.trigger).length).map(ev => eventText(q.a, ev)));
  if (ge.length) extra += p('<b>Events:</b>') + ge.map(t => p(esc(t))).join('');
  const fl = parts.flatMap(q => q.a.entries.filter(e => e.onlyIf));
  if (fl.length) extra += p(`<span class="muted">${fl.length} of the things here depend on a quest flag; their popups say which.</span>`);
  const info = `<h3>${esc(title)}</h3>${extra}<p>${nw} ${parts[0].a.id === 'britannia' ? 'entrances' : 'warps'}${na ? `, ${na} actors (monsters, people and moving things)` : ''}.</p>` +
    `<p class="muted">People's names and what they and the signs say come from the game's text; other names are by eye, and a few are unsure. Monster stats are from their records (FORMATS.md 8). Pink rings are triggers: walking into them sets off events (things appear, traps fire, the map changes; FORMATS.md 3).</p>`;
  const layers = [{id: 'warps', name: 'Warps', swatch: swatch(ring(0, 0, C.warp))}, {id: 'actors', name: 'Monsters and people', swatch: swatch(ring(0, 0, C.actor, '', .06))},
    {id: 'items', name: 'Items', swatch: swatch(ring(0, 0, C.items, '', .06))}, {id: 'prices', name: 'Price tags', swatch: swatch(ring(0, 0, C.prices, '', .06)), on: false},
    {id: 'spots', name: 'Signs, statues and other spots', swatch: swatch(ring(0, 0, C.spots, '', .06))},
    {id: 'triggers', name: 'Triggers', swatch: swatch(ring(0, 0, C.trigger, '.12 .08', .06))},
    {id: 'later', name: 'Monsters that appear later', swatch: swatch(ring(0, 0, C.actor, '.12 .08', .06)), on: false},
    {id: 'events', name: 'Traps and other event actions', swatch: swatch(ring(0, 0, C.events, '', .06)), on: false},
    {id: 'hidden', name: 'Hidden actors (in walls) and unnamed ones', swatch: swatch(ring(0, 0, C.hidden, '.15 .1', .05)), on: false}, {id: 'grid', name: 'Grid', swatch: gridSwatch, on: false}];
  return {title, subtitle: 'Ultima: Runes of Virtue II', width: w, height: h, native: 16, images: draw(d, parts, w, h), svg, cell, features, info, layers};
}

export default {
  id: 'rov2', title: 'Ultima: Runes of Virtue II', version: 'Game Boy (USA)', params: [], defaultMap: 'britannia',
  maps() {   // synchronous: the full list once render() has loaded the data
    const d = loaded, list = [{id: 'britannia', name: 'Britannia (the overworld)', group: 'Britannia'}];
    if (!d) return list;
    const by = new Map(d.groups.order.map(k => [k, []]));
    for (const id of d.groups.ids) { const a = d.areas[id]; by.get(d.groups.of(id)).push({id: `a${hex(id)}`, name: `${a.name || `Area ${hex(id)}`} (${a.width}×${a.height})`, group: d.groups.of(id)}); }
    for (const v of by.values()) list.push(...v);
    return list;
  },
  async render(mapId) {
    const d = await load();
    if (mapId === 'britannia') {
      const b = d.britannia ||= britannia(d);
      return renderParts(d, [{a: b, ox: 0, oy: 0}], b.width, b.height, 'Britannia',
        p('Nine areas (00–08), each 32 × 32, three a row; neighbours overlap by 9 squares and the map wraps around: walking off the east edge brings you back in the west. The rings are the 24 entrances to towns, castles and dungeons.'));
    }
    const id = parseInt(mapId.replace(/^a/, ''), 16), a = d.areas[id] || d.areas[0x5E];
    if (d.isSection(a.id)) return this.render('britannia');
    return renderParts(d, [{a, ox: 0, oy: 0}], a.width, a.height, areaName(d, a.id), '');
  },
};
