# Mission One expansion plan

Version 0.10.0, 7 October 2026. Scope: the playable prologue and Chapter One, not later campaign chapters or Horde arenas.

The restored Book One prologue and Chapter One are the story authority. Keep the tavern performance, Thomas's questions, Christian's private poem and labor, the uninterrupted Beatitudes, the council's ethical debate, Tomas's rope incident, and Natalie's complete sonnet and discussion. Additional errands, patrols, searches and skirmishes are gameplay connective tissue, not claims that these events are in the novel. No added fight interrupts Jesus, the council debate or the poem. The Dominion is not defeated in this mission.

## Connected places and objectives

| Cell | Expansion and playable route | Action and discoveries |
| --- | --- | --- |
| London tavern | Great room → kitchen → carters' room → rain court → stable lane and walled garden → performance and departure | Help prepare a shutter, check a travel ledger, retrieve a dropped keepsake; explore the well, stores and garden. No tavern massacre. |
| London alley | Workshop alcove → shuttered market → river arch → quay → canal approach and lantern yard | Recover the clasp, investigate disrupted deliveries, two bounded ambushes on the route; Thomas follows on the outward walk. |
| Christian's barracks | Preserve the existing clear doorway → wash-house → inspection square → rail marshalling court | Conceal the poem, wash and collect work gloves, help a worker retrieve supplies; evade a search and repel a small servant intrusion away from the bedroom. The character remains a prisoner, not the leader of a liberation. |
| Dream hillside | Lower meadow → western olive walk → gathering slope → eastern terraces → coastal overlook | Help listeners reach the gathering, carry water, find the sea overlook. All eight Beatitudes remain uninterrupted and peaceful. |
| Council | Arrival hall → map gallery → cloister → chamber → archive court | Inspect copies, compare destination records, protect an outer passage from escaped lesser shadows only after deliberation. Never stage a brawl across the council table. |
| Ontario works | Monument → rail depot → coal road → stone yard → pumping yard | Check ropes, bring a replacement, brace the slab, help Tomas, restore a water valve; short defensive encounters in outlying work areas. Preserve the guard's coercion and Christian's limited freedom. |
| Natalie's New York route | Pulp sorting annex and street checkpoint → service stores → boiler passage → reading room → separate exit routes | Recover forbidden fragments, collect the four friends, carry the Lothen through searches, hide together, read the complete poem, scatter the group after the warning. Optional caches and an isolated search-party encounter. |

## NPC performance update — v0.13.0

All 44 cast placements across the seven playable scenes now receive scene-local performance metadata and deterministic routines, including the Lothen instrument's existing dedicated performance. Human NPCs use the existing Blender idle/run/talk/interact/repair/reach actions; this update schedules those real skeletal clips, not new bespoke prop-contact animation assets. The two tavern watchmen share an identity but have independent path/animation state. Council blocking is moved clear of chairs and the central table, including King Charles who previously stood inside it.

| Scene | Implemented routines and story overrides |
| --- | --- |
| Tavern | Seamstress alternates sleeve work, inspection and a small step; merchant traces the map and turns toward the hearth; patron shifts and talks; cook checks shutter, bread and pantry; carter inspects loads; stable hand works the lane. Watchmen patrol near their benches, then move separately toward the rain-dark doorway at the storm/departure beat. |
| Alley | Thomas examines the wall, looks toward the river and returns to a conversation mark. The existing authored follow/stop and story move commands take priority; he remains a story actor, not a combat companion. |
| Christian's barracks | Tomas moves between the clear outside doorway, water bench and work line; the guard checks the eastern line and furnace road. The cup beat explicitly brings Tomas to the bench. No NPC acquires collision that blocks Christian's exit. |
| Hillside | Water bearer and late listener move within their own paths; disciples and crowd make small adjustments and settle. During all eight Beatitudes every listener stops walking and faces Jesus; Jesus remains at the hilltop with a speaking gesture. No combat or wander-through-sermon. |
| Council | Delegates consult records and return to their places, Wayward examines western evidence, archive scribe copies and compares the record. Actual speakers stop their ambient route, face the player and gesture; article variants such as “Wayward Prince” / “The Wayward Prince” resolve correctly. |
| Ontario works | Tomas checks and takes hauling lines, rests, and moves into position for the slab/heavier-load beats. Guard counts workers and inspects the rope/depot approaches; preacher alternates address, book consultation and turning to the work line. |
| Natalie's New York | Searchers use collision-aware inspection circuits. Four friends retain Lothen-follow/gather ownership and use quiet gestures when stationary; speaking friends gesture without breaking formation. Authored dismissal targets override following and send them along separate exit routes. The instrument/veil stays with its existing system. |

IF a story move is active THEN follow its named mark before resuming the work loop. IF party formation is required THEN it owns locomotion; an idle friend's gesture cannot pull them out of concealment. IF an NPC speaks THEN stop unrelated wandering and use that dialogue's gesture token. IF enemies are present THEN non-party civilians suspend casual work. IF navigation fails THEN hold safely and retry; never teleport through furniture. IF the game pauses or the mission ends THEN no schedule time advances. IF a cell is entered again THEN recreate its actors, routes, cue phases and clock; never carry old scene actors into the next world.

These schedules are Campaign-only. They add no Horde objectives, bell, wait condition, enemy spawns, reward source or AI companion. Mission Two's more elaborate matching hand props, shared actions and creature performances remain specified in [its expansion plan](mission-two-expansion.md), not shipped by this Mission One scheduling update.

Each cell gains new walkable connected areas and distinguishing props, lighting and landmarks. Gold objective guidance uses the same collision grid as movement. Optional discoveries reward actual exploration and are marked separately from the main route. Existing story lines remain in order; added playable beats are inserted around them.

## Christian's literal, playable Storm visions

The seven main story locations remain in the same order. Two additional independent cells, the dream-room and Storm, are temporary worlds inside authored vision beats, not Library overlays or extra Horde rounds.

Book anchors: Christian falls into exhausted sleep; water pours through his windows and the room disappears into the tempest; lightning offers glimpses of other worlds before the grassy hillside and the Teacher. Elsewhere, the novel establishes repeated dreams of a red-haired, green-eyed woman, Natalie's reciprocal dreams of a distant man, thunderous sea-monster roars, a serpent's back like an island, and serpents of extraordinary scale. The added swimming routes and moment-to-moment staging adapt those images. Do not import the later scene of the Wayward Prince being swallowed, or present these dreamers as knowing each other's names already. Preserve the existing book narration and dialogue; new connective narration is not a new quotation from the manuscript.

### First dream: the room, the sea, the hillside

1. After the barracks actions and original exhaustion/water narration, switch to the sealed dream copy of Christian's room. Keep its recognizable wooden bed, work table, tin cup, charcoal marks and window frames; add plaster walls, rafters, a ceiling and a barred door. Water starts as narrow streams at both windows, widens and spreads across the floor, then rises visibly around Christian over sixteen seconds. The candle goes out. This is the dream's trap, not a new obstacle in the ordinary labor-camp route.
2. Fade fully to black for the loss of the room, accompanied by thunder. Replace the entire cell, collision grid and scenery while concealed. Reveal a shoreless storm sea; Christian is horizontal in the water, with alternating arm strokes, kicks, spray and wave-matched buoyancy. His existing hair, skin, coat and accent colors identify him. WASD / left stick swims, mouse / right stick looks; neither jumping nor attacking substitutes for swimming.
3. Guide him through three gold-lit targets: the initial swell, the island-sized back and the hillside opening. Minimum scripted exposure times are eight, ten and eight seconds respectively; travel generally makes the sequence longer. Immense moving serpents rise beyond the swimming corridor, with long armored bodies, spines, horns, amber slit eyes and fanged jaws. They are terrifying features of the dream, not small enemies to farm or a fight Christian wins. Offshore waves are much taller than the navigable foreground swells.
4. Rain and lightning expose momentary windows into a forest and an industrial world; the main gold destination remains stable. At the final opening, fade to black again and restore the independent hillside cell. Christian begins below the gathering and approaches the Teacher and disciples through the existing peaceful exploration route. All eight Beatitudes remain in place and uninterrupted; no monster follows him into the sermon.

IF the flood begins THEN ordinary story confirmation, combat and spells cannot skip it. IF Christian tries the dream door THEN he remains in the sealed room; the objective explicitly explains that the vision continues automatically. IF he has not reached a swimming target THEN waiting or pressing A does not complete it. IF he reaches it before its reveal finishes THEN he can tread water there until the scripted minimum passes. IF he reaches it afterward THEN the next beat begins automatically, without a hidden confirmation button. Gold arrows, objective rings and the map always describe the actual current swimming destination. There is no drowning meter, damage tax, currency charge or finite breath timer.

### Separate encounter: Natalie in the Storm

After the Ontario works and dusk-platform beats, explicitly frame another night of sleep. A black transition leads back to the sea, not directly from the Teacher's gathering. Christian swims toward a distant woman; Natalie swims toward him with red hair, green eyes and her established blue-gray clothing palette. They see each other without recognizing a name. Her approach and subsequent movement are scripted in-engine, not a floating image or a disconnected cinematic plate. A giant serpent rises behind the meeting; both reach toward one another before a swell carries them apart. The next gold destination reveals an industrial opening, then the screen fades to black and the game switches to Natalie in her New York route, preserving all four friends and the Lothen mechanic.

IF the player pauses THEN stage timers, character swimming, monster movement and sea displacement stop together. IF reduced flashes are enabled THEN lightning never boosts scene illumination; its visible bolt remains dim. Full effects use one broad lightning pulse every eight seconds, not rapid strobing. Thunder, water and monster cries are original procedural effects, with no downloaded sound-license dependency. IF a human second player is present THEN their hero can swim independently and shares the scene transitions; both are buoyant in the flooded room and frozen during blackout. No AI companion is introduced.

Completing each vision awards a once-per-run Christian action milestone through the existing shared XP/replay rules. The dream does not generate enemies, loot, Silver or synthetic Horde round rewards. Existing save schema and mission replay rules remain unchanged.

## Lothen rules

Book One describes a hand-sized engraved device, a recessed switch, low vibration, a pale circle, a failing inner light, and a thin warning shriek. Its field makes the gathering difficult to perceive, not invulnerable.

IF Natalie carries the lit Lothen THEN its animated pale-gold field follows her. IF friends are within the field and its line of sight THEN they are concealed too. Friends follow using collision-aware routes, not a straight line through walls. IF a patrol can see an exposed party member THEN suspicion rises visibly. IF the party returns to concealment THEN suspicion falls. IF suspicion fills THEN one finite search party arrives; clearing it restores a recoverable route, never an endless spawn loop.

IF Natalie attacks THEN concealment breaks briefly. The Lothen does not block physical damage or erase an enemy already within striking distance. IF charge runs low THEN its rings flicker and the HUD warns. IF Natalie shelters at an authored safe recess THEN charge recovers. Story dialogue does not consume charge. IF charge empties THEN the light goes out; a safe recess can restore it, so the objective cannot soft-lock. The switch uses a displayed contextual interaction, without stealing an existing combat binding.

At the reading crate the device is placed and the friends gather in the field. At the book's final warning Natalie extinguishes it; the friends take separate authored exits. The poetry is never replaced by an arena wave.

The visual is an in-engine engraved red-glass body with a pale inner lens, layered orbiting filaments, a breathing ground veil and rising motes. Geometry and particles animate continuously and agree with the actual concealment radius; a static cutscene plate is not the mechanic.

## Shared character XP and balance

Campaign uses the exact same profile hero level, XP, marks, attribute points, skills and equipped modifiers as Horde. On every automatic character switch, apply that character's progression. Award XP immediately and save it on completed actions, not on pressing through every line of dialogue.

Initial tuning: ordinary objective 24 XP, meaningful action 36 XP, optional discovery 30 XP, encounter clear 45 XP, enemy kill 4 XP, scene completion 50 XP, mission completion 100 XP. Explicit authored overrides are allowed. First completion earns full XP; replayed quest/discovery milestones earn 25 percent, once per run. Enemy rewards remain finite because encounters are authored. Account XP and hero XP use the existing curves and caps; no separate campaign levels. Each reward belongs to the active playable character, not the mission's initial Bard. Human Player Two earns shared quest credit on their own selected hero/profile while present.

Horde round-record rewards, round-survival XP, recruitment trials and Horde leaderboard entries must not be synthesized from campaign scene numbers. Campaign end banking handles loot and a modest completion purse without awarding already-saved XP twice. Death or exit retains earned action XP. Save schema remains backward compatible, including old BARBELO1 exports and slot backups.

## Choices, inventory and the clarified economy

Three authored decisions offer one of two objectives and one of two modest item rewards: the tavern favor (wrap or route token), Christian's work-yard detour (gloves or charcoal keepsake), and Natalie's recovery route (manuscript or lens). IF one is chosen THEN the other objective/reward is waived for that attempt. Neither branch removes the novel's dialogue or changes its outcome. Replaying Mission 01 allows the other branch; an already-owned unique quest reward is not duplicated.

Items, equipment and attribute training use one unlimited character inventory in both modes, opened with I or Pause → Character Inventory. Newly dropped gear and campaign rewards belong to the earning hero. Previously shared, unowned equipment remains usable as before. Story-essential keepsakes carry mission/reward provenance. IF the player sells or lists one, or salvages it at the Archive, THEN a separate warning explains that replacement requires replaying its source mission and choosing its route. Plot actions are not deleted by selling a keepsake, and the Lothen's scripted device cannot be sold to break the mission.

The user clarified that Silver is character-owned and convertible to profile-wide Gold. Preserve the existing profile balance as Gold with unchanged buying power; retain its legacy serialized `silver` key for BARBELO1 compatibility. New per-hero `silver` purses start at zero. Exchange is deliberately one-way, 1 Silver = 1 Gold. The Archive's established prices, auctions, commissions, Wardens' Arts and belt purchases use Gold. Campaign shops use the active hero's Silver, placed at the tavern merchant, workers' barter corner and machinist's sheltered supply cache. Trade is paused and unavailable while enemies are present.

IF any enemy dies THEN independently roll at least 1 Silver, usually 1–2 at the beginning, with bounded round/elite scaling; award it once to the actual final-hit character and show the drop at the enemy's position. Human Player Two's purse is on their own profile. Coin RNG is separate from combat and loot. Run/quest purses likewise belong to their actual hero. IF Silver is exchanged THEN debit that hero and credit shared Gold atomically. Campaign stock has modest 3.5–4% bonuses and lower resale value than purchase price; branch keepsakes grant only 6–7%, not late-game gear power.

## Verification and release gates

Test ground-level reachability of every mandatory objective and discovery, full mission completion, scene isolation, original dialogue preservation, per-hero XP and stat switching, once-per-run/replay rewards, save migration, Lothen charge/recovery/visibility, patrol exposure, follower collision and final dispersal. Run campaign/controller and Horde browser smoke checks. Bump one minor version, commit and tag, build matching browser/desktop/both installers, update detected local installs, and refresh compact release manifests and the single rolling Git-history bundle.
