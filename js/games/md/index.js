// Martian Dreams (Worlds of Ultima): Mars and the levels beneath it, drawn by the shared Ultima VI
// engine module. Tables from u6md-decompiled SRC (map.c GoThroughEntrance, useact1.c, egg.c).
import {makeEngine} from '../u6/engine.js';
import {u6ClockText} from '../../lib/journey.js';

// map.c Entrances: x, y, z for an entrance of quality q (q - 1); ChamberDests for the alien device chamber (0xc5).
const ENTRANCES = [[0x043, 0x051, 1], [0x080, 0x08D, 0], [0x076, 0x0F2, 3], [0x07A, 0x00C, 3], [0x09A, 0x040, 4], [0x2B2, 0x1CC, 0], [0x073, 0x040, 4], [0x29D, 0x1CE, 0],
  [0x0B3, 0x0E1, 4], [0x27B, 0x1F1, 0], [0x0C3, 0x070, 1], [0x0CB, 0x1D1, 0], [0x024, 0x0F1, 1], [0x31A, 0x232, 0], [0x05C, 0x0F1, 1], [0x34C, 0x25A, 0],
  [0x07C, 0x028, 4], [0x13E, 0x118, 0], [0x00A, 0x060, 5], [0x3B7, 0x1C4, 0], [0x05C, 0x0B0, 5], [0x3DC, 0x1DD, 0], [0x05E, 0x029, 4], [0x227, 0x1AB, 0]];
const CHAMBERS = [[0x0CA, 0x295], [0x34D, 0x295], [0x13A, 0x17A], [0x2CD, 0x1FA]];

// The coordinates the plaques on Mars give (objcmd.c CmdLook, type 0xac on the surface): latitude
// (y - 512) * 240 / 1024 S or N, longitude (x - 512) * 360 / 1024 counted as 180 - lon W or lon + 180 E.
// C's division: towards zero.
export const plaque = z => z === 0 ? (x, y) => {
  const lat = Math.trunc((y - 0x200) * 0xf0 / 0x400), lon = Math.trunc((x - 0x200) * 0x168 / 0x400);
  const la = lat > 0 ? `${lat}°S` : lat < 0 ? `${-lat}°N` : '0°';
  const lo = lon === 0 || lon === 180 || lon === -180 ? `${lon === 0 ? 180 : 0}°` : lon > 0 ? `${180 - lon}°W` : `${lon + 180}°E`;
  return `${la}, ${lo} (as on the plaques)`;
} : null;

const LEVELS = ['Mars', 'Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5'];
const DREAMS = [2, 3];    // gfx.c, sound.c: the levels only a dreamer is on

export default makeEngine({
  coords: plaque,
  id: 'md', title: 'Martian Dreams', version: 'PC/GOG version. Maps, objects and people as they are at the start of a new game.',
  startHour: 12, ampQuote: true,
  levels: LEVELS,
  // playthroughs logged by the game's port (docs/port/PORT.md there), on the same squares as the maps here
  journey: {
    size: 1024,
    // the log names no items or people; its teleports are also the doors of the dreams
    names: async () => ({items: {}, people: {}, events: {
      dream: 'Fell asleep and dreamed', wake: 'Woke from the dream', death: 'Was overcome', resurrect: 'Came round, a week later',
    }}),
    place: e => ({map: `L${e.level}`, x: e.x, y: e.y}),
    levelOf: mapId => /^L[0-5]$/.test(mapId) ? +mapId[1] : null,
    levelName: z => DREAMS.includes(z) ? `Level ${z}, a dream` : LEVELS[z],
    // waking from the cliff dream can set the original's date to 0/0/0 (the port's fix dream-date)
    clock: c => c < 0 ? `no date, ${u6ClockText(c % 86400 + 86400).split(', ')[1]}` : u6ClockText(c),
    kinds: ['deaths', 'travel', 'saves'],
  },
  redGates: [],
  objLadder: -1, objRedGate: -1, objEgg: 0x1D2,
  // egg.c EGG_hatches: quality / 10 is 1 for day eggs (06:00-17:59), 2 for night eggs, 0 any time; quality 100 and
  // over waits for talk flag 0x46 bit 8 and then matches none of those, so never hatches. Each embryo makes 1 to its
  // quantity (exactly its quantity from an egg of quantity 100); its status 2 makes the creatures invisible.
  eggRules: {
    hours: r => ({1: 'by day only (06:00–17:59)', 2: 'by night only (18:00–05:59)'})[Math.floor(r.qual / 10)],
    never: r => r.qual >= 100 || Math.floor(r.qual / 10) > 2 ? 'It never hatches: its quality matches none of the game’s hours (a bug of the original; quality 100 and over also waits for a story flag).' : '',
    count: (r, c) => r.qty === 100 ? String(c.qty) : c.qty <= 1 ? '1' : `1–${c.qty}`,
    hidden: c => c.status & 2, note: c => c.status & 2 ? 'invisible' : '',
    where: 'The first creature appears on the egg and the others near it; objects land up to 3 squares from it.',
  },
  // object.c (objtype.c) StackableTypes: the types whose quantity byte is a count (QuanType 2)
  stackable: [0x39, 0x3A, 0x3B, 0x3C, 0x3F, 0x40, 0x7C, 0x6B, 0x6D, 0x83, 0x49, 0x4A, 0x4B, 0x4D, 0x1C1, 0x18, 0x84, 0x9E, 0x7A, 0x4C, 0x144],
  entranceTypes: [0xAF, 0xD2, 0xA3, 0xB2, 0xB4, 0xC5],
  entrance: r => r.type === 0xC5 ? (CHAMBERS[r.qual - 1] ? [...CHAMBERS[r.qual - 1], 0] : null) : ENTRANCES[r.qual - 1] || null,
  bookTypes: [0x94, 0x97, 0xF3], signTypes: [],   // useact1.c UseRead: read from MDTEXT.LZC (quality - 1)
  hidden: [0x1D2],
});
