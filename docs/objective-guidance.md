# Objective guidance (v0.8.0)

The active story beat is the source of truth. An always-visible campaign minimap shows the current cell, collision-accurate walkable spaces, the player, a gold destination diamond and a dotted walkable route. M on keyboard or a View/Select/Touchpad hold on controller opens the larger labelled map, including doors and their existing prices. Map controls and pause behaviour remain unchanged.

The objective panel explains both the task and how to finish it. A camera-relative floating navigation arrow follows the next visible route waypoint around walls. A second downward arrow floats above an on-screen destination. The destination glows gold with an authored-radius standing circle, light and rising motes; the currently speaking NPC has a restrained gold highlight without replacing their canonical appearance. Terrain heights ground the light and marker on the real hillside.

## Objective rules

- IF the beat has a visit, THEN show that location and its exact existing completion radius. IF the player enters the circle, THEN report “Destination reached”; the ordinary confirmation is still required. The guidance never automatically skips dialogue.
- IF an NPC is speaking, THEN mark that actor at their current position. Talking does not gain a new proximity gate: the player may continue reading as before.
- IF an encounter is waiting, THEN identify its staging area and explain how to begin. IF attackers are alive, THEN mark the nearest living attacker and show the remaining count. IF the fight ends, THEN the story and marker advance together.
- IF narration or the controlled hero is speaking with no location requirement, THEN explain how to continue without pointing at a future objective.
- IF a scene changes, THEN routing uses the new cell grid. IF the mission ends, THEN clear all guidance.
- IF a destination has no open walkable route, THEN explicitly report the obstruction and refer to the full map; never draw a direct route through a wall.

The optional Horde citation, reading-table defence/return, basalt-ledge trial and available extraction use the same system. No new objectives or dormant secrets are revealed. Locked doors are shown and remain governed by existing prices, slips and opening rules. The Forgetting's no-map restriction remains respected. Split-screen players share the objective, with arrows and routes calculated from each player's own position and projected into their own camera viewport; the map also marks Player 2.

## Implementation and compatibility

`src/game/objectives.ts` resolves objectives and caches routes by active objective, grid, player cell, moving target and door state. Cardinal paths avoid diagonal corner-cutting; physically solid destinations use a reachable approach point within their interaction radius. Maps share one drawing implementation and cache the immutable grid background. Renderer and HUD effects are presentation-only. Campaign confirmations are buffered until a simulation tick consumes them, so quick A/E presses cannot disappear on high-frame-rate displays. Saves, story scripts, objective completion gates, controller bindings, progression and combat rules are unchanged.

Verification includes each visit in all seven campaign cells, Christian's actual doorway, moving NPC/enemy targets, gold effects above hillside ground, unreachable/item-in-scenery cases, existing campaign ground-movement completion tests, and keyboard/controller/browser map regressions.
