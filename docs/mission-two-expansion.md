# Mission Two — Through the Fire and the Flames

Design and first playable implementation v0.13.0, 8 October 2026. Mission Two now has fourteen scenes, nine new independent environment cells plus story-appropriate Ontario/council/barracks cells, a continuous 800 × 670 metre countryside, eleven finite encounter sites, alternate countermeasures, exclusive detours, a three-phase witch fight, enemy-controlled escape and the chapter’s original ending. Complete Mission One to unlock it. Missions 03–80 remain undeveloped. Mission One also receives scene-local NPC performances.

Staging correction v0.13.1: Player Two keeps their joined profile but watches the main story viewpoint outside the hunt, without a physical/targetable companion. During the hunt Player Two controls Wayward instead of his AI actor. Council, chamber and memorial scenes retain the scripted Prince; the witch's private escape never brings him along. The escape HUD names Ash Witch rather than displaying Christian's progression. Mission One and Horde co-op behavior is unchanged.

## Implemented baseline versus production targets

Every nonempty Chapter Two source paragraph, including quotations and surrounding narration, is preserved in `src/game/data/chapter-two-source.ts` and mapped by `mission-two-story.ts`. Source-coverage tests reconstruct each paragraph. Added hunt dialogue has no manuscript source identifier. In-engine performances use the simulation clock, freeze combat/control while active and pause with the game. Changes of scene fade through black.

Implemented performances cover café flooding, divided crown, fiery arrival/roll/cough, sword intervention, water, apple, hoop/mother, stew, gate lift, battle introductions, boss phases, private escape, mourning and rest. Twenty-two new Blender identities include civilians, Ash Witch, thorn-bound beast, crowned child and an avian sparrow. Fourteen new story actions supplement existing combat bakes. Every populated scene has NPC work, patrol or listening schedules. These are stylized game animations, not motion capture or lip-sync.

The hunt requires one ward solution (three mill catches OR quarry winch) and one signal solution (alarm rope OR beacon). The abbey barrier responds physically. Rescue OR scout gives a mutually exclusive 6% accessory; a separate manuscript carries the existing essential-sale warning. The map marks mechanisms, healing caches, stores and cleared sites. Nearby fighting takes objective priority. The finite roster is 129 minions including both mutually exclusive branches; only visited/chosen sites spawn. Boss thresholds add three then four minions. Batches cap at six, outdoor non-boss activity at eight. Retreat suspends surviving district enemies without rewarding despawns or recreating defeated enemies. Christian earns normal shared XP/Valor; solo Wayward earns half-sized participation milestones and his own kill credit. Human Player Two takes Wayward’s authored role and replaces the AI.

Source-scene advances save resume points. Completed outdoor sites/actions, choice and a safe position are saved; unfinished fights restart from their safe checkpoint rather than preserving individual enemy health. Final clear removes the checkpoint and permits replay without wiping older reward receipts. Gate/refugee stores use existing character Silver and profile Gold. Essential item possession never gates completion.

The district table and later choreography notes are the **expanded production blueprint**, not a claim that every described loft, bridge, prison procession, destructible wall, camera or precise hand contact is built. Current environments include traversable ground, houses, river/ford, mill/bell/winch landmarks, woodland, quarry, warded abbey and dressed interiors. Full sector streaming, vertical rooftop/tunnel routes, complex destructible set pieces, large civilian processions and cinematic-quality matched contacts remain follow-up work. Duration/enemy-density targets below are not measured playthrough promises.

## Story and adaptation boundaries

Book One, **Chapter Two: Christian’s Arrival Through the Fire and the Flames**, is the authority. Christian arrives in the medieval council chamber, not Barbelo. The former six-room outline—Fire Gate, Ash Road, Mirror Causeway, Barbelo Outskirts, Stranger’s Shelter and First Barbelo Horizon—is superseded. Those invented rooms omitted most of the chapter and brought the library forward incorrectly.

The restored manuscript contains these events, in order:

1. Christian works in the Ontario camp, remembers Canada before conquest and longs for the Storm and the red-haired woman.
2. Natalie experiences a free city in 2017, enters a coffee shop, overhears ordinary conversation and is overwhelmed by the possibility of a better life. Water submerges the shop; she wakes back in the Dominion.
3. The 1010 council continues. Wayward Prince interrupts with his deliberately irreverent account of temptation. Bard-prophet describes the enemy, the Prince’s losses and the Crown of King David. Barbelo is described as a dangerous, inaccessible destination, not visited.
4. Christian sees a child beneath a divided crown. The candle relights; the Storm carries him through a door of fire into the council chamber. Water extinguishes his burning clothes.
5. A councilor attacks the marked stranger. Wayward Prince catches the blow. Bard orders weapons lowered. Christian’s forced brand is not evidence of consent.
6. In a smaller chamber the Prince questions Christian, gives him water and food, examines the brand and admits uncertainty about the demon’s reach. They share an apple; a sparrow watches Christian.
7. The Prince takes him through damaged but living London. Roofers, bakers, an onion seller, a child and his mother make freedom tangible. A widow feeds Christian in a cookshop. Prayer bells differ from the Dominion’s curfew.
8. They pass the war memorial. Wayward touches Ruth’s name. Christian finally sleeps in clean linen without a dream.

**The witch hunt is a requested gameplay addition, not a scene from this chapter.** Put it after the London/cookshop conversation and before the memorial and final night. It demonstrates the Prince’s warning that a freer world can still betray itself, without rewriting Christian’s arrival or prematurely completing the later journey to Barbelo. The hunt’s working antagonist is **the Ash Witch**, an original surviving servant of the enemy, not Katherine, Natalie, the Dark Mother, Ruth or another established person in disguise.

Source anchors refer to zero-based top-level body paragraphs of the attached *STORM OF WORLDS OFFICIAL — Restored Library Vision Draft.docx*: P530 chapter heading; P532–536 Christian’s memories; P537–540 Natalie’s city/coffee shop; P541–550 council; P551–561 divided crown, arrival and protection; P562–586 questioning, apple and sparrow; P587–597 London/cookshop; P598 memorial; P599 dreamless sleep. Preserve all dialogue-bearing paragraphs in the existing [dialogue ledger](campaign-dialogue-ledger.md), including multiple quotations within one paragraph. Paragraph identifiers are source references, not page numbers.

## The playable shape

Target a 75–105 minute first clear, with roughly 20–30 minutes of book performance and quiet exploration and 45–65 minutes of travel, combat and the hunt. Optional branches add another 20–30 minutes. These are production targets to validate in playtests, not measured build timings.

Christian is the principal player character once he arrives. The opening briefly follows Christian, Natalie and Bard at their actual viewpoints; black fades establish changes of world, time and protagonist. In the hunt, Wayward Prince is a specific authored ally with his own positioning, dialogue, protection and combat cues. Do not inherit the Horde AI loadout or add a second generic companion. A two-player version should transfer that ally slot to the second human during the hunt, without duplicating the Prince; its profile/temporary story-role rules need explicit implementation and tests.

### A large region, not a list of disconnected quest rooms

The hunt occupies **the wounded country outside London**: an implemented 800 × 670 metre logical region. Gate, river, mill, old watchtower and ruined abbey orient the player. Boundary margins and scenery are included in those bounds; not every square metre is traversable.

Use a connected region with several large encounter spaces, optional side routes and shortcuts back to recognizable landmarks. Keep combat close enough that the broad landscape does not become empty running. The following plan shows connectivity rather than exact scale:

```text
CASTLE / LONDON / COOKSHOP
           |
       South gate — road camp / training yard
           |
    Burnt orchard ——— river ford ——— broken mill / sluice
       |      \             |                    |
  refugee farm \     occupied village —— bell tower
       |        \           |                    |
  chapel grove ——— old watchtower —— ridge / rope bridge
       |                    |                    |
  root tunnels ——— black pine wood —— quarry siege yard
                            \                    |
                             ruined abbey / outer wall
                                         |
                              cloister / witch’s court
                                         |
                          sealed enemy-only escape → Barbelo

Return: opened abbey road → London memorial → clean bed
```

The road, village and woodland approaches are alternatives, not three identical tasks that all must be checked off. Two mandatory countermeasures—break the witch’s outer ward and stop reinforcement signals—can each be achieved by different physical routes. A visible fortress ward explains why the player cannot simply sprint past the whole mission. The gate must react to what was actually disabled, not to an invisible list of arbitrary errands.

Runtime baseline: a continuous independent grid uses bounded 90-cost local enemy flow and bounded A* for global routes, rather than repeated full-world objective searches. Encounters activate locally and suspend surviving enemies on retreat. Map drawing merges cell runs and limits backing-canvas size. Geometry is resident, not streamed; sector loading remains a scalability follow-up if measured costs justify it. Black fades occur at story/location changes, not across the countryside.

## Story scenes and in-engine performances

| Scene | Player and playable space | Required staging and NPC life |
| --- | --- | --- |
| 2.01 Ontario, another shift | Christian; loading lane, tower overlook, barracks | Carry a short load while remembering Canada. Tomas checks ropes, changes grip and waits for the next lift; guards count the line and turn their inspection lens. No invented liberation. A short montage avoids repeating all Mission One errands. |
| 2.02 Natalie’s free city | Natalie; two streets, shopfronts, crossing and coffee shop | Pedestrians cross at different times; a parent waits for a child; shop staff carry cups, wipe the counter and turn to each customer. Let Natalie pause at a window and listen. Preserve her disbelief without a combat encounter in the café. |
| 2.03 Submerged café / return | Natalie; same café, then separate Dominion bedroom | A cup trembles; patrons turn toward the water; chairs shift; the shop dissolves into the Storm. Fade to black before the bedroom appears. Do not leave modern pedestrians walking through the Dominion room. |
| 2.04 Council testimony | Bard; chamber and evidence gallery | Preserve the Prince’s interruption and every line about the enemy and Crown. Speakers stand or turn deliberately; scribes write; delegates exchange looks. No enemies interrupt testimony. |
| 2.05 Divided crown / fiery arrival | Christian; sealed room, brief Storm passage, council landing | Crowned child remains a vision, not an attackable NPC. Frame Christian’s roll, coughing and extinguished shoulders with water, smoke and reactive guards. Bloodless sword intervention follows. |
| 2.06 The smaller chamber | Christian; door, two chairs, basin, war-damaged fields outside | Prince pours water, offers food, examines the arm only at that line, and accepts half the apple. Sparrow lands after the uncertainty exchange. Dialogue has authored hand/eye targets rather than perpetual generic talking. |
| 2.07 Living London | Christian; gate, roofers’ lane, bakehouse, market, cookshop | Prince guides, waits at crossings and acknowledges people. Roofers measure and lift; bakers argue over a flour sack; onion seller weighs produce; boy rolls a hoop and mother catches him. Widow ladles stew, notices the returned bowl and pushes it back. Preserve all source conversations before the added hunt. |
| 2.08 The requested hunt | Christian with Prince; the connected country region | A scout brings evidence of minions taking captives near the ruined abbey. The Prince asks Christian to help, does not command a newly freed prisoner to obey. One short answer commits the mission, not a sprawling dialogue-choice tree. |
| 2.09 Return and rest | Christian; memorial street and clean guest room | After the hunt, return to the actual chapter’s close. Prince touches Ruth’s name and withdraws his hand; Christian reads. Keep this quiet. Bed/linen and fading evening sound end the level in dreamless sleep. |

New hunt briefing, explicitly adaptation dialogue: **Prince:** “I will not replace one overseer with another. A scout has not returned, and something is gathering in the old abbey. If you come, come because you choose.” **Christian:** “Then tell me who needs help—and give me something better than a work knife.” The Prince offers a plain loan blade and a brief practice bout. This is not the Sword of Isaiah or his father’s later sword discovery. Existing earned equipment and shared progression remain available; do not silently delete or reset a player’s loadout for this scene.

## Outdoor districts and encounter blocking

Coordinates below are mission-local planning anchors in metres, with the south gate near (0, 0), east positive X and north positive Z. Final walkable geometry may move anchors, but every spawn, reward and script must retain a named reachable socket. Each district needs at least one sightline, a safe recovery pocket, two combat approaches and a recognizable exit. Boundary cliffs and distant buildings are scenery, not invisible blockers in the middle of an apparent road.

| District / anchor | Space, items and exploration | Combat and scripted sequence |
| --- | --- | --- |
| South gate (0, 0) | 90 × 100 m road camp, broken carts, practice yard; free health vial beside medic, equipment chest beside captain, readable route map at gate | Two training targets; Prince demonstrates one parry and a guard break. Scout arrives limping, drops a torn abbey banner and points north. Gate soldiers lift the bar together; refugees move aside, not through the player. |
| Burnt orchard (0, 110) | Terraced 170 × 130 m orchard, fallen fruit press, scorched farmhouse, irrigation ditch; vial behind press, cache in loft reached by intact stairs, poem scrap on family table | First clash: six raiders emerge from tree rows, then four shield bearers from the farmhouse only after the first group falls. A cart overturns across the centre; Prince braces it while Christian clears the flank. A hanging load can break shields without being mandatory. |
| Refugee farm (-150, 160) | Yard, granary, cattle lane and cellar; captives at the granary, merchant repair supplies in cellar, bandage stash under the rear stair | Optional rescue: three guards outside, two archers in barn galleries, four reinforcements on a visible road. Cutting the granary latch releases workers who crouch, then run along the cleared cattle lane. Never make rescued civilians wander back into battle. |
| River ford (145, 170) | Wide shallow river, stepping stones, broken bridge, riverbank shelter; vial beneath near bridge pier, small salvage cache downstream | Eight minions advance through water; two archers aim from opposite bank. Prince leaps the broken span in an authored beat and kicks a ladder down for the player. A heavy enemy splashes into the ford on the second wave, telegraphing a sweep against current. The ford always has a normal walkable approach. |
| Broken mill (245, 225) | Millrace, wheel house, grain loft and sluice trench; focus refill beside wheel, ward-countermeasure evidence in loft | Open three physical sluice catches under pressure: five guards, two archers, then one ward keeper. Water destroys the exterior ward anchor. If the player first cuts the mill’s alarm rope, omit the extra four-man reinforcement group. Wheel motion, water and broken timber follow the completed catch sequence. |
| Occupied village (20, 290) | 180 × 170 m market crossroads, courtyard loops, rooftops, bell tower and chapel access; health in empty bakehouse, vendor sheltered behind a cleared courtyard gate | A procession of six prisoners is escorted by eight minions. Attack from street, roof or cart passage. Two brief reinforcements enter from separate visible gates, four each, never behind the player’s camera without warning. A thrown torch ignites an empty cart, not civilians. Take the bell rope to end reinforcement signals. |
| Chapel grove (-175, 325) | Low chapel walls, orchard paths, spring and root-tunnel entrance; healer cache, inscription and one mutually exclusive route reward | Optional eleven-enemy pursuit spread over three clearings. Protect the retreat route, not a helpless NPC with an invisible timer. The chapel remains a place of refuge; religious material is not replaced with generic magic-vendor lore. |
| Old watchtower (130, 345) | Spiral stair, collapsed upper balcony, beacon yard; route overlook and scout’s journal, no loot balanced on an unreachable ledge | Seven defenders plus captain; kick the beacon brazier over after clearing its platform. This is the alternative to the village bell for silencing signals. Lower a portcullis to create a permanent shortcut toward the ford. |
| Ridge / rope bridge (285, 390) | Broad ridge path, bridge, safe lower track and quarry overlook; shield charm at the lower-track end | Four pike troops hold the bridge while archers relocate between rock covers. A minion starts cutting one support, visibly. IF the support breaks, use the lower track; no instant-death traversal/QTE. Prince can hold the near side while Christian flanks. |
| Black pine wood (-30, 440) | 240 × 190 m dense wood with three clearings, shallow ravine, old cart road and root tunnels; two deliberate healing pockets, a named elite’s weapon cache | Hunt three finite patrols of six, then a twelve-minion clearing ambush in two groups. Branches snap and birds scatter before the surround. Cut a hanging log to interrupt the shield line. An original thorn-bound creature enters across the fallen log; it has a real creature rig, readable wind-up and a flanking vulnerability. |
| Quarry siege yard (220, 495) | Terraces, ore lift, sheltered tunnel and ramp to abbey wall; focus at lift landing, chest behind cleared winch room | Sixteen minions in staged groups, with two armoured officers, defend a winch that powers the other outer ward anchor. Christian cuts its feed while Prince holds the ramp. The lift opens a route to the abbey flank, not an unimplemented vertical physics puzzle. |
| Abbey outer wall / cloister (30, 565) | Two breached approaches, gatehouse, refectory ruins and cloister loop; checkpoint, two boss-entry vials and a shortcut gate | Twelve defenders in three groups. The witch appears on the wall, directs an attack and withdraws across an animated stone bridge. The player advances through her command positions instead of listening to a static portrait. Clear the last wave and sever the ward tether to enter her court. |
| Witch’s court (30, 635) | Roughly 65 × 75 m court; four broken pillars, two ward stones, central ritual circle, outer retreat lane | Three boss phases with bounded minions, breakable ward stones, a readable retreat and a short enemy-view escape. No player entry to Barbelo here. |

Main-route enemy population target: approximately 150–190 defeated enemies, depending on approach; optional encounters add roughly 40–60. Encounter teams must measure the actual count after route choices rather than summing incompatible branches. Initially cap active attackers at six; later eight to ten, with no more than two simultaneous ranged threats. Larger forces arrive in visibly staged groups, not thirty overlapping hitboxes. The witch court caps minions at six alongside the boss.

## Combat direction and difficulty

The intended feel is direct, close-range action: quick light chains, a useful heavy strike, timed blocks/parries, readable archers, stagger, knockback and contextual finishers. Keep sword contact, hit sounds and reactions synchronized with the actual damage frame. Let enemies reel into objects and let heavy attacks break shields. Show skill through spacing, timing and crowd control; do not build tab-target selection, hotbar rotations, long cooldown management or repetitive fetch objectives into the hunt.

The plain blade is sufficient. Fresh level-one Christian should kill ordinary hunt minions in two or three connected light hits, not twelve. Shield troops need a heavy/parry opening; armoured officers survive about two good combos. Initial enemies telegraph for approximately 0.8–1.2 seconds, cannot stunlock a full-health beginner and leave recovery windows. Tune against both fresh profiles and shared Horde-levelled heroes. This does **not** change Horde’s one-hit first-round rule or its automatic wave timing.

Prince prioritizes off-axis enemies and rescue cover. He may assist a shield break but must not clear the player’s whole combat lane, steal every finisher or stand in an objective socket. During a specific joint move, he signals and holds for a broad input window; if the player misses it, normal combat continues. No mandatory rapid button tapping. Combat camera briefly widens for formations, keeps the avatar visible and returns smoothly; close story framing never hides a live enemy attack.

Health drops use the existing balanced system and visible vial assets. Place guaranteed recovery before the first heavy, before the abbey and before the boss. The witch cannot destroy the last recovery option while the player is learning. Existing difficulty options stay available. Failure returns to the most recent meaningful checkpoint, not the beginning of the city tour.

## The witch battle and retreat

The witch is powerful because she commands, deceives and controls space. Her original retro-detailed Blender model needs a coherent silhouette, cloth layers, a staff and a distinct face—not a recoloured existing hero. Minion and creature families need authored locomotion, weapon contact, hit, stagger, death and contextual actions before the mission can ship.

**Phase one, 100–70%:** She walks the outer ring, directs two squads of three and casts slow, clearly marked ash fans. Destroy either ward stone to interrupt her shield; the other remains an optional tactical target. The Prince engages a squad while the player earns the opening. A strong combo noticeably pushes her back; do not have every hit slide off an invulnerable boss.

**Phase two, 70–35%:** She slams her staff, cracks the ritual floor and retreats onto a broken dais. The camera shows falling stone before control returns. Two archers relocate to opposite balconies, with a reachable stair and an alternate ground attack window. She summons a single thorn-bound creature, not endless trash. Breaking the second ward stone prevents one later summon; skipping it makes the fight harder, not impossible.

**Phase three, 35–0%:** Christian and Prince force her into the ruined cloister. She loses her command composure, mixes one readable close-range staff sweep with a channel that the player can interrupt, and attempts one last summon. A successful parry exposes her for a finishing combo. Lethal player damage triggers defeat once; it does not execute or decapitate her. She falls to one knee, grasps a burnt personal seal and chooses flight.

**Defeat / enemy-only epilogue:** For about 20–30 seconds, switch to the witch because no good character is present in that scene. The player staggers her through a collapsing private passage and activates her remaining personal sigil. She enters Barbelo; the audience sees a brief, original library vista. Christian and Prince do not follow, acquire a reusable key or learn a reliable route. The escape consumes the sigil and seals behind her. Treat this as a deliberately added, enemy-only passage, not proof that Bard’s ordinary search has already succeeded. No stolen Christian inventory, automatic evil unlock, farmable boss rewards or newly accessible Horde doors result.

Return to Christian outside the ruined court, let the Prince check on rescued people, then use the opened road back to the memorial. The witch remains a possible later adaptation encounter; do not insert her into later canonical dialogue as though the novelist had named her there. Keep the source’s dreamless final night.

## Timed performances and IF / THEN functions

Use simulation time and named, reachable marks. A cue waits for its actor to arrive before playing its gesture; all timers freeze on pause. Scripted gestures may briefly own an actor, but optional movement cannot prevent the player from advancing a required dialogue. Every sequence has an idempotent completed flag, deterministic replay reset and safe resume state.

```text
IF Christian enters the council landing trigger
THEN suppress combat input for the short arrival performance;
     0.0s: open the fire outline, spill water and extinguish the shoulders;
     0.7s: roll to the landing mark and cough;
     1.5s: delegates recoil; guards lift swords without dealing damage;
     2.8s: Wayward moves between the councilor and Christian;
     3.6s: play the matched lunge / blade-catch animation;
     4.3s: hold the bind while the exact source dialogue plays;
     AFTER Bard's line: sheath, separate and restore control.
IF the player skips presentation
THEN settle all actors at their post-intervention marks and preserve dialogue
     in the transcript; never leave the councilor attacking in the background.

IF the Prince offers water
THEN align cup, hand and basin; fill, offer, accept and lower in that order.
IF Christian's apple line completes
THEN use a shared apple prop, cut, transfer half, then return both hands to rest.
IF either actor cannot reach the chair mark
THEN stage the exchange standing at the nearest validated conversation mark;
     do not block the chapter or warp an actor through the table.

IF the player accepts the scout's hunt briefing
THEN bank that story action once, open the south gate and activate finite teams.
IF the player wants to explore London first
THEN keep the briefing available; do not pretend refusal is a completed mission.

IF the mill sluice is opened OR the quarry ward winch is destroyed
THEN visibly break the outer ward and record which route the player used.
IF the village bell rope is cut OR the watchtower beacon is toppled
THEN disable outside reinforcement signals and open the abbey assault route.
IF one of these two categories is still active at the abbey gate
THEN show its surviving physical tether from the gate and one concise hint;
     do not create a screenful of new objectives.

IF the player chooses the refugee granary rescue
THEN commit that branch's formation, open the civilian escape lane after its
     guards fall, award the Ropekeeper's Clasp and waive the Scout's Edge.
IF the player instead chooses the ridge scout pursuit
THEN commit that branch, recover the Scout's Edge and waive the clasp.
BEFORE commitment: state the exact forfeited reward in a short confirmation.
Neither choice removes book dialogue, stops the main route or kills an
unvisited family merely to punish exploration order.

IF a civilian reaches the cleared cattle lane
THEN run to the refuge mark, turn once toward the rescuers and remain safe.
IF enemies remain beside the lane
THEN keep the civilian in sheltered cover; never force an escort death.

IF a minion sounds the alarm before its rope is cut
THEN spawn its one named reinforcement team from the road socket.
IF the alarm event fires again
THEN do nothing; no infinite XP / Silver / Valor generator exists.

IF the rope bridge support breaks
THEN play the break and dust cues, prohibit entry to the broken span, and
     illuminate the existing lower-track sign; preserve a walkable exit.
IF the player is already on the span
THEN move control along a short authored recovery to the safe bank;
     do not drop a fresh character into an unavoidable death.

IF the witch crosses a health threshold
THEN finish the current contact reaction, resolve the phase flag once and
     stage her next position; never accept damage twice for the same strike.
IF her defeat flag is set
THEN stop summons, clear unresolved hostile projectiles, award defeat once,
     complete the enemy-view escape and restore Christian at the court exit.
IF the player reloads after defeat
THEN resume after the escape, not inside a second reward-bearing boss fight.

IF a scene, chapter or profile is re-entered
THEN rebuild that scene's cast and schedule clock without keeping old timers,
     shadows, NPC targets or companions from another world or mode.
```

## Every NPC needs a schedule, not a perpetual idle

Each actor gets a job, home mark, reachable route, gesture set, facing targets and responses to nearby story/combat. Use scene-local staggered loops rather than real-time daily schedules. Priority is **required story choreography → safety/party formation → current dialogue → ambient work**. Ambient tasks resume after the line instead of pulling a speaking NPC away. Enemies use encounter activation, patrol, suspicion, wind-up and recovery schedules—not civilian wandering loops.

| Scene / cast | Scheduled loop and movement | Overrides |
| --- | --- | --- |
| Ontario: Tomas, guards, work crew | 4–6 s grip/rope checks, 6–10 s load walk, 3–5 s rest; guards count, turn and patrol fixed lane | Freeze lift during an unsafe crossing. Never park a solid NPC in Christian’s clear barracks doorway. |
| Modern street: parent/child, shoppers, driver | Cross on authored intervals, wait at kerb, inspect windows, carry bags; driver stays at vehicle | Stop for Natalie at a narrow crossing. Water sequence recalls every actor to its own recovery mark. |
| Coffee shop: server, barista, seated patrons | Cup pickup/transfer, counter work, wiping, listening, short seated turns; stagger orders | On flood cue, stop service, look at water, stand or brace, then fade with the scene. No combat kits. |
| Council: Bard, Prince, King, rulers, scribe, guards | Listen, consult records, write and shift position around—not inside—the furniture | Exact speaker/gesture cues; arrival recoil, matched lunge/parry, sheath and safe return marks. |
| Guest chamber: Prince, sparrow | Prince checks basin, sits/stands, offers cup, shares apple; sparrow lands, looks and pecks | Hand props attach at named contact frames; bird must not interrupt the last source line or fly through a wall. |
| London: roofers, bakers, onion seller, boy/mother, widow, refugees | Measure/lift, knead/carry, weigh/trade, hoop/chase/catch, ladle/serve/clean, walk/rest | Stop ambient loops for the corresponding book moment; retain post-war fatigue, not MMO quest-giver salutes. |
| Gate camp: scout, medic, captain, two gate soldiers | Scout walks an injured gait; medic dresses a bandage; captain reviews route; soldiers lift/secure bar | Hunt briefing, loan-blade exchange and joint gate-lift are matched cues. |
| Hunt settlements: captives, survivors, optional vendor | Captives shelter; freed people run a safe route, reunite, offer thanks; vendor sorts stock and turns to customer | Combat pauses trading. Rescued people never join the Horde companion array. |
| Hunt minions: raiders, shields, archers, officers, ward keepers, creature | Patrol real circuits, inspect sockets, signal allies, relocate to firing cover, brace shields, recover after strikes | Offscreen activation budget, visible entry routes, priority attack tokens and explicit retreat marks. |
| Witch: wall, court, escape | Observe, direct squads, stride between ward anchors, stagger, cast, retreat, activate personal seal | Health-phase choreography owns movement; damage windows match animations; no idle teleport between phases. |
| Memorial: Prince, Christian, passing mourners | Slow approach, Prince touches Ruth’s name, mourners leave flowers and clear the path | Quiet close; no patrol spawn or enemy bark across the memorial line. |

Blender assets added: pour, offer, knead, measure, ladle, write, injured, sit, mourn, direct, roll, cough, apple and gate_lift actions; twenty-two cast identities including bird/witch/beast rigs. Cup/food/hoop/water effects use in-engine geometry. Generic gestures still cover lesser beats. Exact matched contacts, facial acting and complex two-character lifts remain polish targets. Keep the single editable library; never reintroduce placeholder people or image billboards.

## Rewards, choices and shared progression

Keep one inventory and character-level system across Campaign and Horde. Meaningful quest actions award XP and run-local Valor through the existing receipt ledger; defeated enemies pay their existing positive character-owned Silver drops. Silver exchanges to profile-wide Gold at the existing 1:1 rate. Shops sell to/from the earning character; essential story-item sales display the mission-replay warning. No third persistent currency is introduced.

For the hunt, target 1,200–1,600 first-clear XP for the controlled hero across combat, countermeasures, boss and completion, with optional branches adding at most 250–400. Validate against the existing 500 + 180 × (level − 1) mastery curve and rank-dependent cap; do not promise a fixed level gain independent of a profile. Use normal 24/36/45/50/100 action/encounter/scene/mission-sized awards, budget the boss as one deliberate milestone, and deduplicate each receipt. Replayed milestone XP/Valor follows the existing 25% policy. No XP for repeating a conversation, ringing a disabled alarm or circling a rescued NPC.

Suggested mutually exclusive items: **Ropekeeper’s Clasp**, a small health-oriented accessory for the granary rescue, or **Scout’s Edge**, a small melee-oriented item for the ridge pursuit. Start near existing 5–6% modifier magnitudes, not an escalating weapon damage multiplier. The choice should change a build slightly, not determine whether the boss is beatable. A separate lore manuscript may be recovered through exploration; selling it warns that it requires replay of Mission Two, but main story progression is recorded independently of possession.

Show one current objective and a short optional choice when relevant. Gold arrows/highlights remain a Campaign aid, with map routes to reachable sockets. No NPC has a permanent floating exclamation mark. The minimap can emphasize the fortress/river landmarks; the full map reveals discovered routes and records cleared areas. Let the player see the fight.

## Completion and implementation gates

Checkpoint behavior is implemented as described above. Durable milestone receipts retain the existing 25% replay policy. Final clear records Mission Two beaten and enables replay; Mission Three stays undeveloped and inaccessible. Never unlock all 80 levels merely because the map displays them.

Release checks and continuing production QA (unbuilt blueprint routes remain follow-up targets):

- Verify every Chapter Two dialogue paragraph and quotation against the source and ledger. All canonical scenes remain, including Natalie’s coffee shop and the final dreamless night.
- Walk both approaches to every required district and all alternatives with normal collision; test lower-track bridge recovery, stairs, shortcuts, ward logic and every item socket.
- Play a fresh profile without Horde grinding, a high-level shared profile and two-controller sessions. No duplicate Prince/AI companion, misplaced rewards or wrong-owner inventory.
- Prove every actor’s routine resets and pauses, every cinematic skip settles actors correctly, and every matched animation reaches its prop/contact mark without trapping control.
- Profile actual meshes, water, sector streaming and both cameras on the installed desktop and browser builds; cap active encounters if needed without shrinking the logical region into hallways.
- Verify the witch dies only in gameplay terms, flees once, does not grant early Barbelo access and cannot farm rewards through reload or threshold re-entry.
- Verify Horde still starts rounds automatically after six/22 seconds and receives no campaign objectives, mission scripts, story actors or bell gates.
- Run the full tests, release/version checks and real installer-upgrade checks; build both versions, update detected local installs, and preserve the compact Git/content-addressed backup procedure.

Implementation order: source-accurate arrival/chamber/London → region and navigation greybox → finite encounter/combo tuning → NPC performances and bespoke Blender actions → witch phases/escape → dialogue/reward/checkpoint fidelity → two-player/performance/installer QA. Do not mark the mission developed after only constructing its greybox.
