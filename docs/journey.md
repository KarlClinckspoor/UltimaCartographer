# The Hero's journey

On the Ultima Underworld I and II, Ultima VI, Savage Empire, Martian Dreams and Ultima VIII maps, the sidebar's **Hero's journey** section opens the logs of a
playthrough and draws it over the levels: the squares visited and the path, both fading with age like the Hero's Path of Breath of the Wild, and marks
where items were gained or lost, creatures killed, hit points lost, people talked to, games saved, and where the
player died, was teleported or changed level. A slider and a Play button move through it in time, a smiling face
(the game's own picture of the player) walking the path and the map following it from level to level at the size you zoomed to; the list under them goes to any event, and a square's card says what happened
there. The files are read in the browser and are not sent anywhere.

## The logs

The Underworld Exhumed ports write one a session, `journeys/YYYYMMDD-HHMMSS.jsonl` in the port's home folder, and
can make one from an old recording. Their `docs/JOURNEY.md` describes the format. The first line is a header:

    {"journey":1,"game":"uw1","build":"...","fields":["event","level","x","y","z","clock","hp","a","b"]}

and each other line an array, one entry, in the order of `fields`. The page finds the values by those names. `game`
is the id of the game in `js/games/index.js`. `x` and `y` are the game's tiles, y from the south; `clock` is the
game's own, in seconds; `a` and `b` depend on the event (an item id and a count, a save slot).

Ultima VIII's port (u8port) writes the same log. Its level is the map's number, its tiles are 128 of the game's units,
`clock` is the time played, and `stat` is a statistic gained (`a`: 1 strength, 2 intelligence, 3 dexterity; `b`: what
it is now). The names are u8edit's: `u8edit --data <game folder> --export-names data/u8/names.json`.

Ultima VI's port (u6-decompiled, `docs/port/PORT.md` there) writes a log with other fields:

    {"journey":1,"game":"u6","build":"...","fields":["turn","event","x","y","z","time","type","party","rng"]}

`parseJourney` gives its entries the names above: `z` is the level (0 Britannia, 1 to 4 underground, 5 the Gargoyle
lands), `time` a date (`0161-07-04 08:18`, in months of 28 days) that becomes the `clock`, and a `turn` a `step`.
`x` and `y` are the map's squares, y from the north. There are no hit points, items, fights or conversations, so the
page leaves those out. Its own events are `moongate` and `redgate` (entered, at the old place; a `teleport` follows)
and `orb` (the Orb of the Moons made a red gate). The place logged is that of the member who leads: where the lead passes
to one standing further off, no line is drawn between them. There is one saved game, so `save` and `restore` have no slot.

Savage Empire's port (u6se-decompiled, `docs/port/PORT.md` there) writes the same fields as Ultima VI's (`"game":"se"`),
so `parseJourney` tells such logs by their `time` field. `z` is 0 in the Valley of Eodon and 1 to 5 beneath it, and a new
game begins on `0000-01-01`, so its clock reads as days. It has no moongates or orb; it has `new`, for a new game. In this
game the Avatar falls unconscious and wakes in Intanya's hut: its module gives `death` and `resurrect` words of their own.

Martian Dreams' port (u6md-decompiled, `docs/port/PORT.md` there) writes the same fields, with `"game":"md"`: level 0 is
Mars, 1, 4 and 5 are underground, 2 and 3 are dreams. It has no gates; its own events are `dream` (the dreamer's first
place in a dream) and `wake` (the party's place again). A dream's doors are `teleport`s. The map's module puts these in
the game's words (`names().events`). Waking from one dream can leave the original's date at 0/0/0, shown as "no date".

Several files open as one journey, in the order of their names. A last line cut short by a crash is dropped.

## Play undone by a restore

Restoring a save undoes what came after it: that happened to the player, not to the hero. It is drawn in red and
can be hidden. The page looks back for the last save in the slot restored, and takes everything since as undone
when the clocks agree. If that save isn't in the files opened, it goes by the clock alone: whatever is later than
the restored game's clock is undone, back to the last new game.

A session can also start from the game as it was last saved, which loses what was played since: a `start` whose clock is
before the entry ahead of it undoes the same way. Ultima VI's log doesn't tell a new game from an old one, so a new game
opened after the logs of a later one undoes those too: open them apart.

## Another game

A game's map gets the section when its module has a `journey` property (`js/app.js`, the game module contract):
the size of its maps, where an entry's place is on them, and its names. A map drawn at an angle gives the size of its diamond tiles (`tile`). A log
without some kinds of event names those it has (`kinds`), and one whose port keeps its logs elsewhere than in `journeys`
says where (`where`). A game can word an event its own way, in the module's `words` or in `events` beside the names'
`items` and `people`. The event names are those of `KINDS` in
`js/lib/journey.js`.
