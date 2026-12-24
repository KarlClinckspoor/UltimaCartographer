// What Ultima IX keeps out of sight, for the 2D maps (js/games/u9) and the 3D viewer: the four layers, which of them an
// entry of objects.json belongs to, and what it does, in words. How these things work: u9.exe, at the addresses given.
export const LAYERS = [
  {id: 'spawns', name: 'Monster generators', color: '#ff4d4d'},
  {id: 'zones', name: 'Trigger zones', color: '#d58cff'},
  {id: 'things', name: 'Hidden objects', color: '#ffffff'},
  {id: 'markers', name: 'Markers, lights, timers', color: '#7be08f'},
];
const SPAWN = 3803, ZONE = 1111, DETECTOR = 5608, SENSOR = 5113;

// helpers that are never seen, by type: a name and what they are for
const MARKERS = {
  1134: ['Marker', 'A place for scripts and people to go by: where ways arrive, where patrols stop.'],
  1094: ['Timer', 'Runs its scripts in turn, by the clock.'],
  2218: ['Camera point', 'Where the camera goes in scenes.'],
  1510: ['Light source', 'Lights its surroundings.'],
  3030: ['Water marker', 'Sets the height and kind of the water around it.'],
  5269: ['Fog', 'Colours and thickens the haze around it.'],
  5609: ['Light', 'Hides itself as light sources do.'],
  1255: ['Sound source', 'A sound that carries as far as its range.'],
  1532: ['Area marker', 'Runs its script when the Avatar enters or leaves the area it stands for.'],
  1533: ['Marker', 'What it is for isn’t known.'],
  5012: ['Leaning spot', 'People lean on the wall here.'],
  5531: ['Point of interest', 'People walk here and look at it.'],
  5778: ['Surface marker', 'What doesn’t fit in the backpack can be put down here.'],
  5454: ['Dock marker', 'Where a ship can land.'], 5780: ['Dock marker', 'Where a ship can land.'],
  5455: ['Dock marker', 'Where a ship can cast off.'], 5781: ['Dock marker', 'Where a ship can cast off.'],
};
// creatures without a name in the game's files
const CREATURES = {210: 'Spirit', 220: 'Gargoyle Drone', 326: 'Dragon'};

const cap = s => s.replace(/^\w/, c => c.toUpperCase());
const n1 = v => String(+v.toFixed(1));
export const creatureName = c => c.name || CREATURES[c.type] || `creature ${c.type}`;

// the layer an object belongs to, or null for what the game shows
export const layerOf = o => o.type === SPAWN ? 'spawns' : o.type === ZONE || o.type === DETECTOR || o.type === SENSOR ? 'zones'
  : o.drawn ? null : MARKERS[o.type] ? 'markers' : 'things';

// {title, text} for an object of one of the layers
export function describe(o) {
  if (o.type === SPAWN) {
    const s = o.spawn;   // 0x5E9A30; none on a fixed object, which can't have settings
    if (!s?.type || !s.chance || !s.most) return {title: 'Monster generator', text: 'Never makes anything: its settings are incomplete.'};
    return {title: `Generator: ${creatureName(s)}`, text: `Each time this part of the map loads: ${Math.min(100, s.chance)}% chance of one, unless ${s.most === 1 ? 'one is' : `${s.most} are`} already within 15 squares.` +
      (o.flags & 0x4000 ? ' Switched off at the start of the game.' : '')};
  }
  if (o.type === ZONE) {   // 0x4CBD80, 0x632C40
    const who = ['anything', 'the Avatar', 'the Avatar', 'something with the same link number'][o.who];
    return {title: 'Trigger zone', text: `Can run a script when ${who} enters and another on leaving. ${n1(o.box[0])} × ${n1(o.box[1])} squares, ${n1(o.box[2])} high.`};
  }
  if (o.type === DETECTOR) return {title: 'Detector zone', text: `Tells the game when the Avatar, the wizard eye or a teleport marker is inside, so that spells can be forbidden here. ${n1(o.box[0])} × ${n1(o.box[1])} squares, ${n1(o.box[2])} high.`};   // 0x632EF0
  if (o.type === SENSOR) return {title: 'Proximity sensor', text: `Can run a script when the Avatar comes within ${n1(o.near)} squares${o.far ? `, and another beyond ${n1(o.far)}` : ''}.`};   // 0x636330
  if (MARKERS[o.type]) return {title: MARKERS[o.type][0], text: MARKERS[o.type][1]};
  // flag 0x40000: the model doesn't join the scene (0x4CBA30) until a script clears it
  return {title: o.name ? cap(o.name) : `Object of type ${o.type}`, text: o.flags & 0x40000 ? 'Hidden at the start of the game; a script can bring it in.' : 'There, but fully see-through.'};
}

// {title, text} for an area that fills itself (manifest.json, areas; 0x4135E0, 0x413660: the try succeeds one percent
// more often than its number says)
export function describeArea(a) {
  const all = a.creatures.reduce((s, c) => s + c.weight, 0), by = new Map();
  for (const c of a.creatures) by.set(creatureName(c), (by.get(creatureName(c)) || 0) + c.weight);
  const names = [...by.keys()], share = [...by].map(([n, w]) => by.size > 1 ? `${n} (${Math.round(w / all * 100)}%)` : n).join(', ');
  return {title: `Spawn area: ${names.join(', ')}`, text: `Each time a part of it loads: ${Math.min(100, a.chance + 1)}% chance of a creature at a random spot. ${by.size > 1 ? `Which one: ${share}. ` : ''}It is gone again once you are far away.`};
}
