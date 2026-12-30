# Campaign scene cells — v0.7.0

Mission Three adds fourteen independent cell definitions across sixteen story
stages: upper/lower ship decks and hold, New York research quarter and factory,
research cot, reading basement, London tavern and castlewalk, council hall,
private study, castle corridors, procession/chapel and public fire. Upper deck
and public fire each serve two stages. See
[Mission Three](mission-three-expansion.md) for the source and integration contract.
All stage goals and alternate-branch marks have collision routes from their own
entrance. The upper deck, lower deck, hold, factory service roofs/drains and
castle hill use shared authoritative terrain functions for mesh and actor feet.

Mission 01 loads seven independent worlds. Each transition allocates a new collision grid, navigation field, props, lights and actor staging; the renderer replaces and releases the previous mesh under the black curtain. Enemies, projectiles, pickups, hazards and visual effects do not follow the player into another location. Health, progression, story dialogue and human co-op remain intact. Horde still uses its original Library arena.

No campaign mesh runs the Library shelf-wall, abyss-gallery or backdrop generators. Campaign lighting disables Library-only abyss fog and distant shelf illumination. The map overlay displays only the loaded cell and fits that cell's bounds.

| Cell | Connected spaces | Visual treatment |
| --- | --- | --- |
| Crooked Crown | Great room, kitchen/pantry, carters' room, rain courtyard | Warm plaster and oak, candlelight, service hearth, covered well, stable silhouettes |
| London lane | Wall lane, workshop court, shuttered market, river quay | Wet masonry, rain, lanterns, city-wall gateway, river and landings |
| Barracks | Christian's room, barracks row, inspection square | Bunks, numbered pegs, charcoal marks, wash-house, rail spur, furnace overlook |
| Dream hillside | Lower meadow, gathering hillside, coastal overlook | Walkable sloped grass, olive groves, flowers, dirt path, sea and distant coastal ridges |
| Council | Chamber, map gallery, cloister, arrival hall, processional court | Stone piers, banners, casualty maps, red runner, garden and pool |
| Monument works | Monument yard, rail depot, furnace road, stone-cutters' yard | Scaffold and hoist, rail sidings, stone blocks, coal sheds, watchtowers |
| New York basement | Reading room, boiler room, store rooms, drainage passage, stair landing | Individual masonry pillars, overhead pipes, lamps, crates, patrol notes, boarded windows |

Scripted marks retain their established coordinates **within their own grid**; coordinates are not proof of a shared world. The hillside ground height is shared by terrain geometry, player grounding and NPC placement, rather than drawing a hill over a flat floor.

## Verification

- Each cell owns a fresh grid and contains no other scene's zones, bookshelf material or abyss geometry.
- Every objective, authored fight spawn and exploration landmark connects to the entrance.
- A full mission regression follows navigation paths using real movement, without teleporting or jumping through obstacles.
- Christian's barracks window, doorway, outside bench and inspection line are exercised on foot in the browser check.
- Browser smoke visits and captures all seven cells, checks renderer/cell agreement and validates the hillside cast.
- Windows releases patch both detected desktop and browser installations from the matching version's artifacts, preserving saves.

## Mission launch and terrain checkpoints — v0.22.0

Selecting a developed, unlocked mission opens a separate launch panel. Start from
beginning replaces only that mission's current attempt. Continue is available
when the selected profile has an unfinished checkpoint, including an unfinished
replay of an already completed mission. Back cancels without changing anything.
Character levels, attribute points, inventories, Silver, profile Gold, reward
receipts and completed-mission seals survive either choice. Undeveloped chapters
remain unavailable.

Both missions save the current scene and next story beat, choices and discoveries.
Mission One restores the selected reward branches and completed actor movements;
Natalie's Lothen restores its carrying/following state, charge and light. Mission
Two also saves the hunt's cleared encounters, actions, branch, ward/alarm gates and
safe checkpoint. Exiting or dying preserves an unfinished attempt; completing it
removes that checkpoint and keeps its replay seal. Continue restarts unfinished
combat or a scripted sequence from its checkpoint, not from an exact animation
frame. No new save key, application identity or profile export format is used.

The witch-hunt countryside's terrain function is authoritative for enemy feet
and interpolation origins at spawn, and for grounding after movement, separation
and knockback. Bosses and reinforcements use the same path. Weapon/magic origins,
head/body hitboxes, enemy shots, homing and floor impacts are relative to the
actor's actual elevation. Empty grid cells remain walkable below zero; dropped
potions settle on local terrain. Horde keeps its existing floor-local simulation
wrapper and automatic rounds.
