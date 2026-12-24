// The Hero's journey's model (js/lib/journey.js) and names (data/<uw>/names.json, tools/extract-uw-names.mjs).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {JourneyError, clockText, describe, joinJourney, kindOf, levelView, parseJourney, strength, totals, u6ClockText} from '../js/lib/journey.js';
import md from '../js/games/md/index.js';

const data = join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
const HEAD = '{"journey":1,"game":"uw1","build":"x","fields":["event","level","x","y","z","clock","hp","a","b"]}';
const log = (name, ...entries) => parseJourney([HEAD, ...entries.map(e => JSON.stringify(e))].join('\n') + '\n', name);
const step = (x, y, clock, level = 1) => ['step', level, x, y, 10, clock, 30, 0, 0];

test('a log is read by its header; a line cut short by a crash is dropped, damage elsewhere is not', () => {
  const p = parseJourney(`${HEAD}\n["new",1,32,2,12,68400,34,0,0]\n["step",1,32,3,1`, 'a');
  assert.equal(p.entries.length, 1);
  assert.deepEqual(p.entries[0], {event: 'new', level: 1, x: 32, y: 2, z: 12, clock: 68400, hp: 34, a: 0, b: 0});
  assert.throws(() => parseJourney(`${HEAD}\n["new",1,3\n["step",1,32,3,12,68401,34,0,0]`, 'a'), JourneyError);
  assert.throws(() => parseJourney('hello', 'a'), JourneyError);
  assert.throws(() => parseJourney(HEAD.replace('"journey":1', '"journey":2'), 'a'), /newer version/);
});

test('sessions join in the order of their names, and only of one game', () => {
  const j = joinJourney([log('20261105-1.jsonl', step(2, 2, 20)), log('20261104-1.jsonl', step(1, 1, 10))]);
  assert.deepEqual(j.entries.map(e => [e.x, e.file, e.i]), [[1, 0, 0], [2, 1, 1]]);
  assert.throws(() => joinJourney([log('a'), parseJourney(HEAD.replace('uw1', 'uw2'), 'b')]), /different games/);
});

test('a restore undoes what came after its save, in the slot restored', () => {
  const j = joinJourney([log('a', ['new', 1, 1, 1, 0, 100, 30, 0, 0], step(2, 1, 101), ['save', 1, 2, 1, 0, 102, 30, 1, 0], step(3, 1, 103),
    ['save', 1, 3, 1, 0, 104, 30, 2, 0], step(4, 1, 105), ['death', 1, 4, 1, 0, 106, 0, 0, 0], ['restore', 1, 2, 1, 0, 102, 30, 1, 0], step(2, 2, 103))]);
  assert.deepEqual(j.entries.map(e => e.undone), [false, false, false, true, true, true, true, false, false]);
});

test('a restore of a save from a session not here undoes what is later than its clock, back to a new game', () => {
  const j = joinJourney([log('a', step(1, 1, 100), step(2, 1, 200), step(3, 1, 300)), log('b', ['restore', 1, 1, 1, 0, 150, 30, 3, 0])]);
  assert.deepEqual(j.entries.map(e => e.undone), [false, true, true, false]);
  const k = joinJourney([log('a', step(1, 1, 500), ['new', 1, 1, 1, 0, 400, 30, 0, 0], step(2, 1, 401), ['restore', 1, 1, 1, 0, 100, 30, 3, 0])]);
  assert.deepEqual(k.entries.map(e => e.undone), [false, true, true, false]);
});

test('a level shows its squares, visits, paths broken at teleports, and only what has happened so far', () => {
  const j = joinJourney([log('a', ['new', 1, 1, 1, 0, 0, 30, 0, 0], step(2, 1, 1), ['get', 1, 2, 1, 0, 2, 30, 130, 1], step(1, 1, 3),
    ['teleport', 1, 9, 9, 0, 4, 30, 0, 0], step(9, 8, 5), ['level', 2, 5, 5, 0, 6, 30, 0, 0], step(5, 6, 7, 2), ['level', 1, 1, 1, 0, 8, 30, 0, 0])]);
  const v = levelView(j, 1);
  assert.equal(v.squares.get('1,1').visits, 3);
  assert.equal(v.squares.get('2,1').visits, 1);          // picking something up there is not another visit
  assert.deepEqual(v.squares.get('2,1').events.map(e => e.event), ['get']);
  assert.deepEqual(v.paths.map(p => p.points), [[[1, 1, 0], [2, 1, 1], [1, 1, 3]], [[9, 9, 4], [9, 8, 5]], [[1, 1, 8]]]);
  assert.deepEqual(v.jumps, [[1, 1, 9, 9, false, 4]]);
  assert.deepEqual([...levelView(j, 1, 1).squares.keys()], ['1,1', '2,1']);
  assert.deepEqual([...levelView(j, 2).squares.keys()], ['5,5', '5,6']);
});

test('play kept and undone are drawn apart, joined where one turns into the other', () => {
  const j = joinJourney([log('a', step(1, 1, 1), ['save', 1, 1, 1, 0, 1, 30, 1, 0], step(2, 1, 2), ['restore', 1, 1, 1, 0, 1, 30, 1, 0], step(1, 2, 2))]);
  const v = levelView(j, 1);
  assert.deepEqual(v.paths, [{undone: false, points: [[1, 1, 0]]}, {undone: true, points: [[1, 1, 0], [2, 1, 2]]}, {undone: false, points: [[1, 1, 3], [1, 2, 4]]}]);
  assert.equal(v.squares.get('2,1').undone, true);
  assert.equal(v.squares.get('1,1').undone, false);
});

test('older play is fainter, never gone', () => {
  assert.equal(strength(100, 100), 1);
  assert.equal(strength(0, 100), .25);
  assert.equal(strength(0, 0), 1);
  const s = Array.from({length: 101}, (_, i) => strength(i, 100));
  assert.ok(s.every((v, i) => !i || v >= s[i - 1]));
  const j = joinJourney([log('a', step(1, 1, 1), step(2, 1, 2), step(1, 1, 3))]);
  assert.equal(levelView(j, 1).squares.get('1,1').last, 2);      // coming back makes a square new again
});

test('totals count places by height, and items by quantity', () => {
  const j = joinJourney([log('a', step(1, 1, 1), ['step', 1, 1, 1, 4, 2, 30, 0, 0], step(1, 1, 3), ['get', 1, 1, 1, 10, 3, 30, 160, 12], ['hurt', 1, 1, 1, 10, 3, 25, 5, 0], ['kill', 1, 1, 1, 10, 4, 25, 64, 0])]);
  const t = totals(j);
  assert.deepEqual([t.places, t.steps, t.got, t.hurt, t.kills, totals(j, 0).places], [2, 3, 12, 5, 1, 1]);
});

test('entries read in plain words, from the game’s own names', () => {
  const n = JSON.parse(readFileSync(join(data, 'uw1/names.json'), 'utf8'));
  const say = (event, a, b) => describe({event, a, b, level: 2}, n);
  assert.equal(say('get', 145, 3), 'Got 3 torches');
  assert.equal(say('lose', 130, 1), 'Lost or used a pack');
  assert.equal(say('talk', 70, 1), 'Talked to Corby (goblin)');
  assert.equal(say('kill', 64, 0), 'Killed a rotworm');
  assert.equal(say('kill', 69, 0), 'Killed an acid slug');
  assert.equal(say('level', 0, 0), 'Arrived on level 2');
  assert.equal(say('hurt', 1, 0), 'Lost 1 hit point');
  assert.equal(clockText(68400), 'day 1, 19:00');
  for (const e of ['start', 'new', 'save', 'restore', 'teleport', 'level', 'death', 'resurrect', 'jail', 'dream', 'wake', 'ending', 'kill', 'talk', 'hurt', 'levelup', 'get', 'lose'])
    { assert.ok(kindOf[e], e); assert.notEqual(say(e, 1, 1), e); }
});

for (const g of ['uw1', 'uw2']) test(`${g}: names.json agrees with the editor’s export on every single object`, () => {
  const n = JSON.parse(readFileSync(join(data, g, 'names.json'), 'utf8')), man = JSON.parse(readFileSync(join(data, g, 'manifest.json'), 'utf8'));
  let seen = 0;
  for (const l of man.levels) for (const o of JSON.parse(readFileSync(join(data, g, `levels/${l.id}/objects.json`), 'utf8'))) {
    if (!o?.name || o.item >= 0x140 || /^(\d|item 0x)/.test(o.name)) continue;   // a quantity; one the game doesn’t name
    assert.equal(o.name, n.items[o.item]?.[0], `item ${o.item}, level ${l.id}`);
    seen++;
  }
  assert.ok(seen > 1000);
});

test('a session begun from the last save undoes what was played since; a statistic gained is told', () => {
  const j = joinJourney([log('a', ['save', 1, 1, 1, 0, 10, 30, 1, 0], step(2, 1, 20), step(3, 1, 30)), log('b', ['start', 1, 1, 1, 0, 10, 30, 0, 0], ['stat', 1, 1, 1, 0, 11, 30, 3, 14])]);
  assert.deepEqual(j.entries.map(e => e.undone), [false, true, true, false, false]);
  assert.equal(describe(j.entries[4], null), 'Dexterity rose to 14');
});

test('Ultima VIII has names for its items and people', () => {
  const n = JSON.parse(readFileSync(join(data, 'u8', 'names.json'), 'utf8'));
  assert.equal(n.people[2], 'Devon');
  assert.equal(describe({event: 'get', a: 143, b: 5}, n), 'Got 5 obsidian coins');
  assert.equal(describe({event: 'kill', a: 119, b: 200}, n), 'Killed a skeleton');
});

const U6 = '{"journey":1,"game":"u6","build":"x","fields":["turn","event","x","y","z","time","type","party","rng"]}';
const u6log = (...e) => parseJourney([U6, ...e.map((v, i) => JSON.stringify([i, ...v, 4, i]))].join('\n'), 'a');

test('Ultima VI’s log reads like the others: level from z, clock from the date', () => {
  const j = joinJourney([u6log(['start', 307, 349, 0, '0161-07-28 23:59', 410], ['turn', 307, 350, 0, '0161-08-01 00:00', 410], ['level', 75, 91, 1, '0161-08-01 00:01', 410])]);
  assert.deepEqual(j.entries.map(e => [e.event, e.level]), [['start', 0], ['step', 0], ['level', 1]]);
  assert.equal(j.entries[1].clock - j.entries[0].clock, 60);          // months of 28 days
  assert.equal(u6ClockText(j.entries[0].clock), '7-28-161, 23:59');
  assert.equal(u6ClockText(j.entries[1].clock), '8-1-161, 00:00');
  assert.deepEqual([...levelView(j, 1).squares.keys()], ['75,91']);
  assert.equal(totals(j).steps, 1);
});

test('Ultima VI: a restore goes back to its one saved game', () => {
  const t = '0161-07-04 08:18', j = joinJourney([u6log(['save', 5, 5, 0, t, 410], ['turn', 6, 5, 0, t, 410], ['restore', 5, 5, 0, t, 410], ['turn', 5, 6, 0, t, 410])]);
  assert.deepEqual(j.entries.map(e => e.undone), [false, true, false, false]);
  assert.equal(describe(j.entries[0], null), 'Saved the game');
  assert.equal(describe(j.entries[2], null), 'Restored the game');
});

test('Ultima VI: no line where the lead passes to a member further off, or over the edge of the world', () => {
  const t = '0161-07-04 08:18', at = (x, y, z, type) => ['turn', x, y, z, t, type];
  const lines = (...e) => levelView(joinJourney([u6log(...e)]), e[0][3]).paths.length;
  assert.equal(lines(at(5, 5, 1, 410), at(6, 5, 1, 410)), 1);
  assert.equal(lines(at(5, 5, 1, 410), at(6, 5, 1, 386)), 1);
  assert.equal(lines(at(5, 5, 1, 410), at(12, 5, 1, 386)), 2);
  assert.equal(lines(at(255, 5, 1, 410), at(0, 5, 1, 410)), 2);
  assert.equal(lines(at(1023, 5, 0, 410), at(0, 5, 0, 410)), 2);
});

test('Ultima VI’s own events are marked and told', () => {
  for (const e of ['moongate', 'redgate', 'orb']) { assert.equal(kindOf[e], 'travel'); assert.notEqual(describe({event: e}, null), e); }
  assert.equal(describe({event: 'level', level: 0}, null, () => 'Britannia'), 'Arrived in Britannia');
});

test('Savage Empire’s log reads as Ultima VI’s does; a new game undoes nothing of the one before', async () => {
  const head = U6.replace('"u6"', '"se"'), selog = (name, ...e) => parseJourney([head, ...e.map((v, i) => JSON.stringify([i, ...v, 2, i]))].join('\n'), name);
  const j = joinJourney([selog('1', ['start', 5, 5, 0, '0000-02-03 10:00', 310], ['level', 25, 131, 2, '0000-02-03 10:01', 310]),
    selog('2', ['new', 412, 294, 0, '0000-01-01 08:00', 310], ['turn', 412, 295, 0, '0000-01-01 08:01', 310])]);
  assert.equal(j.game, 'se');
  assert.deepEqual(j.entries.map(e => [e.event, e.level, e.undone]), [['start', 0, false], ['level', 2, false], ['new', 0, false], ['step', 0, false]]);
  assert.equal(clockText(j.entries[2].clock), 'day 1, 08:00');
  const {default: se} = await import('../js/games/se/index.js');
  assert.deepEqual(se.journey.place(j.entries[1]), {map: 'L2', x: 25, y: 131});
  assert.equal(se.journey.levelOf('L2'), 2);
  assert.equal(describe(j.entries[1], null, se.journey.levelName), 'Arrived on Level 2');
  assert.equal(describe({event: 'level', level: 0}, null, se.journey.levelName), 'Arrived in the Valley of Eodon');
  for (const e of Object.keys(se.journey.words)) assert.ok(kindOf[e], e);
});

const mdlog = (...e) => parseJourney([U6.replace('u6', 'md'), ...e.map((v, i) => JSON.stringify([i, ...v, 343, 3, i]))].join('\n'), 'a');

test('Martian Dreams’ log has Ultima VI’s fields; a dream breaks the path and is told in the game’s words', async () => {
  const {journey} = md, names = await journey.names();
  const j = joinJourney([mdlog(['start', 417, 628, 0, '1895-01-06 08:00'], ['turn', 418, 628, 0, '1895-01-06 08:01'], ['dream', 100, 59, 2, '1895-01-06 08:04'],
    ['turn', 101, 59, 2, '1895-01-06 08:05'], ['wake', 417, 628, 0, '1895-01-07 08:00'], ['level', 67, 81, 1, '1895-01-07 08:10'], ['level', 128, 141, 0, '1895-01-07 08:20'])]);
  assert.equal(j.game, 'md');
  assert.deepEqual(j.entries.map(e => describe(e, names, journey.levelName)), ['Began here', 'Walked here', 'Fell asleep and dreamed', 'Walked here',
    'Woke from the dream', 'Arrived on Level 1', 'Arrived on Mars']);
  assert.deepEqual(levelView(j, 0).paths.map(p => p.points.length), [2, 1, 1]);
  assert.deepEqual(journey.place(j.entries[2]), {map: 'L2', x: 100, y: 59});
  assert.equal(journey.levelOf('L5'), 5);
  assert.equal(journey.clock(j.entries[4].clock), '1-7-1895, 08:00');
});

test('Martian Dreams: a date lost by a dream still reads', () => {
  const j = joinJourney([mdlog(['wake', 417, 628, 0, '0000-00-00 08:06'])]);
  assert.equal(md.journey.clock(j.entries[0].clock), 'no date, 08:06');
});
