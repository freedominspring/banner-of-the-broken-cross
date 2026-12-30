# Banner of the Broken Cross Campaign Mode Design

## Purpose

This document defines an 80-level campaign for Banner of the Broken Cross built from the combined story of STORM OF WORLDS OFFICIAL - Restored Library Vision Draft and THE DREADFUL KING OF HELL - Revised Literary Edition. Book One supplies levels 1 through 40. Book Two supplies levels 41 through 80. Each novel chapter is one replayable level.

The campaign is a story-first hack and slash game inspired by the readable combat, heroic character arcs, branching mission goals, unlockable stages, and cinematic momentum of The Lord of the Rings The Two Towers on Xbox. It keeps the existing Horde Mode as a separate endless combat product. Horde Mode and Campaign Mode share heroes, levels, magic schools, profiles, attribute upgrades, inventory, and unlocked character abilities.

This is a design document only. It specifies the intended scenes, rooms, encounters, branching outcomes, scripted presentation, and dialogue preservation rules. The prologue is a separate playable opening; the 80 numbered missions then follow the books chapter by chapter. This pass expands the design only and does not authorize implementation.

## Source and dialogue preservation

The campaign must preserve the story and the complete source dialogue of the two supplied books. The direct-speech source passages are preserved in `docs/campaign-dialogue-ledger.md`, grouped by book, chapter, and source paragraph order. The ledger is part of this design package and is the authoritative dialogue source for scripting, voice recording, subtitles, localization, and cinematic assembly. The mission treatments below identify where source passages play; they do not replace the ledger or silently rewrite dialogue.

Implementation rules:

1. Every dialogue line in the supplied manuscripts remains present in the final campaign script. A line may be staged as voiced dialogue, an interactive conversation, a subtitle over a playable walk, a memory, a radio/amulet transmission, a song, or a pre-rendered scene, but it is not silently removed.
2. Narration that establishes a character's interior state may become a voice-over, an illustrated panel, a playable dream, or a codex entry. The scene specification must name the chosen treatment.
3. At implementation, the dialogue ledger is staged against each chapter's scene order without paraphrase. A source line may play in a cinematic, as spatial dialogue during a fight, in a memory, or over an illustrated sequence; it must not be cut merely because the player is moving. New lines added for combat tutorials, objective clarity, companion barks, and fail-state recovery are marked `ADDED GAMEPLAY LINE` and kept distinct from novel text.
4. If a paragraph contains both action narration and quoted speech, keep the quoted speech verbatim and retain enough of the surrounding action to identify the speaker and emotional beat.
5. Religious language, scripture, prayer, liturgy, sacred objects, and the conflict between genuine faith and coercive religious authority are not censored. Grotesque violence is presented through sound, silhouettes, aftermath, symbolic imagery, and restrained camera language rather than explicit anatomical detail.

## Campaign pillars

### 1. The player is a witness who acts

The books are reflective, but the game must remain active. Every exposition scene either becomes a playable traversal, a combat space, a puzzle under pressure, or a tightly bounded cinematic that hands control back quickly.

### 2. Light is power and responsibility

Lamps, the Lothen, the Sword of Isaiah, the Father's Sword, the Blue Lamp, the amulet, the Crown, and the music box are not interchangeable collectibles. Each is a mechanical verb: reveal, bind, cut, parry, protect, remember, fold, or choose.

### 3. Evil is playable when evil owns the scene

When no good-aligned character is present, the game switches to the relevant antagonist or compromised agent. These sequences are short, mechanically distinct, and never frame cruelty as a reward. They show how domination operates, what it costs, and how the next hero encounter is prepared.

### 4. Every room is a decision

Rooms have a combat purpose, a story purpose, a resource purpose, and an exit condition. The layout should create readable choices: fight, flank, rescue, light, hide, bargain, destroy, or retreat.

### 5. The campaign is replayable without becoming a museum

Completed levels remain selectable. Replays preserve the story scenes but allow the player to skip previously viewed cinematics, pursue missed collectibles, change the active hero, and chase alternate room outcomes.

## Player and progression model

### Shared progression

Campaign and Horde Mode use the same profile. Hero level, magic school level, attributes, unlocked heroes, skins, equipment, carried items, and discovered codex entries are shared. A hero leveled in Horde Mode is stronger in Campaign Mode. Campaign rewards also improve that hero in Horde Mode.

The shared attribute categories are:

- Vitality: maximum hit points and downed-state endurance.
- Arcana: maximum magic resource, spell efficiency, and status duration.
- Might: melee, ranged, and magic damage scaling according to the hero's school.
- Agility: movement speed, dodge distance, recovery, and traversal interactions.

### Level unlocks

The first level is available from the Campaign tab. Level `n + 1` is locked until level `n` is completed once. A completed level is replayable from the menu. Replaying a level never relocks later levels.

If a player abandons a level, the level remains locked and no completion reward is granted. If a player dies, the match summary appears, campaign progress remains at the last completed level, and the player may retry or return to the Archive. If the player selects Exit Match, the same summary appears and the level remains incomplete unless the completion flag has already been earned.

### Completion states

Each level tracks:

- `locked`: cannot launch.
- `available`: may launch.
- `in_progress`: resume is available if the save policy allows it.
- `completed`: replayable and has unlocked the next level.
- `mastered`: optional objectives, all lore objects, and the highest score tier are complete.

### Chapter score

The end-of-level summary records enemies defeated by type, finishers, parries, civilians or allies protected, lore recovered, optional objectives, damage taken, time, Valor, and mastery. The summary appears after the final room, after death, or after Exit Match; never between ordinary combat rooms or horde waves.

## Combat and playable character switching

### Hero roster

The campaign uses the existing hero roster: Christian, Wayward Prince, Natalie, Edmund, the Bard-prophet, Aseel, Kayfa, Stone, Amara, and Walter World-Bender. Heroes unlock through story milestones and shared profile progression. Campaign does not open with a character-select screen: the opening tavern scene assigns its authored viewpoint, and every later `SWITCH` is driven by the story at a safe seam. If a replay option allows a different unlocked hero in a compatible combat room, it must never replace the book's required viewpoint for a scripted scene or alter who performs a defining choice.

### Scene ownership rules

Every scene is tagged with one of these ownership modes:

- `HERO`: the player controls the principal good-aligned character.
- `PARTY`: the player controls one hero while companions use AI or a second controller.
- `SWITCH`: control changes at a marked cinematic seam to the next viewpoint character.
- `ENEMY VIEW`: the player controls the antagonist or compromised agent because no good character is present.
- `DREAM`: mechanics are symbolic and failure returns the player to the dream checkpoint.
- `CINEMATIC`: non-interactive presentation, kept short and skippable after first view.

The switch must never happen in the middle of an attack. A camera lock, sound cue, and one-line objective establish the new role. If the player is controlling a bad character, the HUD uses a red-black treatment and labels the objective as an observation of the antagonist's method rather than a moral endorsement.

### Switching function

The campaign script uses this form throughout:

```text
IF the scene contains a good character with an actionable objective
THEN give control to that character and let the player complete the objective.
ELSE IF the scene contains only an antagonist or their agents
THEN switch to ENEMY VIEW for the minimum playable sequence needed to show the action.
ELSE stage the moment as CINEMATIC or DREAM, then return control at the next physical decision.
```

## Room grammar

Every level uses a large, connected space rather than a narrow corridor chain. The standard room labels are:

- `A Arrival`: spawn, tutorial beat, safe resource read, and a visible long-range landmark.
- `B Pressure`: first combat pocket, usually with two elevations or a flank route.
- `C Choice`: a locked branch, rescue, trap, puzzle, or optional lore chamber.
- `D Traverse`: a sprawling connector with hazards, collectibles, and enemy patrols.
- `E Set Piece`: the chapter's signature cinematic or interactive event.
- `F Escalation`: enemy composition changes, elite or antagonist pressure, and a resource test.
- `G Sanctuary`: lamp, checkpoint, dialogue, companion management, and optional inventory.
- `H Finale`: boss, escape, duel, defense, or moral choice.

Each room specification below names item placement and enemy spawn logic. Exact counts are tuning ranges, not a reason to reduce the scale of the spaces. Large rooms should support a fight moving through multiple sightlines, not merely a larger enemy pile.

### Common IF THEN encounter language

```text
IF the player activates a trap
THEN play the warning sound, reveal the safe route for one second, spawn the intended pressure group, and preserve a recoverable escape lane.

IF the player ignores an optional rescue or lore object
THEN continue the main path, record the missed objective, and do not block chapter completion.

IF the player returns to a cleared room
THEN use a lighter patrol or an environmental change rather than respawning the original full encounter.

IF the player dies
THEN stop combat simulation, show the final match summary, and offer retry, level select when unlocked, or Archive.
```

## Presentation, sound, and rating target

The campaign targets a strong Teen tone. It can show religious iconography, prayer, liturgy, spiritual warfare, oppression, grief, possession as a supernatural threat, and the consequences of violence. It avoids explicit gore, exposed organs, prolonged torture imagery, and fetishized suffering.

Action that would otherwise require an M rating is shown through:

- a hard cut to a black or stained-glass silhouette;
- the sound of a blade, collapsing masonry, a breath stopping, or a fire line crossing a room;
- a still image sequence with restrained motion, like an illustrated story reel;
- an object reaction, such as a lamp going out or a Crown shard cracking;
- a survivor's face and the aftermath of the room;
- a voice-over that completes the event without dwelling on anatomy.

Only use sound libraries and images whose license is verified for redistribution. A temporary sound placeholder is acceptable in the design, but implementation must record the license and attribution in the audio manifest.

## Two Towers baseline and additional inspirations

The baseline is the clarity of The Two Towers: immediate swordplay, authored camera beats, branching mission objectives, readable enemy archetypes, character-specific upgrades, and a strong rhythm of battle, traversal, story, and reward. Additional design references are used only as abstract craft guidance: character-action responsiveness, immersive-sim optional routes, survival-horror sound discipline, illustrated visual novels, and theatrical religious drama. No borrowed dialogue, music, character names, or protected assets are added from those references.

## The 80-level campaign

Each entry contains the playable script spine, room structure, item placement, enemy spawns, switching rule, and IF THEN branches. The dialogue ledger supplies the exact source dialogue for the chapter.

## Book One The Storm of Worlds

## Campaign Prologue The Storm of Worlds

**Playable script:** Open on the medieval London tavern at night, with no hero-selection screen. The player enters in the Bard-prophet's authored viewpoint as the song draws the room's attention. Let the player cross the common room, inspect the shuttered windows and river-facing door, and speak to listeners while the source narration and dialogue are delivered in their original order. When Thomas steps into the rain, make the handoff at the door: the player briefly controls Thomas through the alley approach and the first sign that the Storm has crossed into his world. Return to the Bard-prophet for the warning and the tavern's last suspended beat. The scene establishes the story's ordinary human scale before opening the worlds; combat is not used to interrupt the warning.

**Rooms and encounters:**

- A Tavern: lute, candle, and lore scraps; no enemies. The Bard-prophet's song is a guided interaction.
- B Rain Alley: three Dominion-era shades appear only after Thomas follows; they retreat when the warning is spoken.
- C River Steps: optional memory marker; two dream-wolves spawn if the player crosses the waterline.
- D Storm Threshold: lightning tears open three short-lived doors; collect one temporary Light fragment.
- H Suspended Note: CINEMATIC, the Bard-prophet vanishes into rain.

**IF THEN:** If the player investigates the shuttered window, show a one-frame Storm vista. If the player ignores the river, the warning still completes. If the player attacks a shade, the shades dissolve rather than become a conventional kill encounter.

**Switch:** `HERO` Bard-prophet to `HERO` Thomas for the alley conversation, then back to Bard-prophet. No antagonist play is required; the King is present only as narrated history.

### Level 01 Chapter One A Demon from Our Past

**Playable script:** The first numbered chapter follows the prologue's storm transition; it does not replace the tavern opening or ask the player to choose a hero. Begin with a short authored return to the tavern's storm image, then switch to Christian in the Ontario labor camp. Play the camp's work detail, the monument labor, the overseer's pressure, and Christian's contact with Tomas as connected, traversable scenes. Cut on a repeated work rhythm to Natalie at the pulp factory: let her move from the sorting line to the hidden pages and the Lothen's warning. End with the book's shared Storm image, not an invented victory over the Dominion. Each switch occurs after a clear camera and audio handoff; the player never selects who appears next.

**Rooms and encounters:**

- A Furnace Yard: Christian breaks ore carts and learns guard spacing; spawn labor enforcers from catwalks.
- B Monument Scaffold: protect Tomas while hauling stone; guards spawn when a cart is abandoned.
- C Christian's Room: candle, poem scrap, and save lamp; no enemies until inspection triggers.
- D Pulping Floor: Natalie frees trapped pages; paper-wraiths and Dominion inspectors spawn from sorting belts.
- E Train Platform: escort a child and worker group through two gates; ranged guards spawn on the far platform.
- H Dream Sea: DREAM combat against faceless red-sigil silhouettes; retrieve the first Storm memory.

**IF THEN:** If Christian refuses the needless strike, Tomas silently carries the heavier load later. If the player destroys a forbidden page, the next lore reward changes but the chapter remains completable. If Natalie rescues a page bundle, a later voice-over gains one preserved line.

**Switch:** `HERO` Christian, `SWITCH` Natalie, then `DREAM` Christian and Natalie together.

### Level 02 Chapter Two Christian's Arrival Through the Fire and the Flames

**Playable script (first implementation v0.13.0):** Christian is pulled through the Storm into the medieval council chamber, not Barbelo. Preserve the chapter's Ontario memories, Natalie's 2017 city and flooded coffee shop, council testimony, divided-crown vision, fiery arrival, Wayward's defence of the branded stranger, chamber questioning, water/apple/sparrow, living London, widow's stew, Ruth's memorial and dreamless final night. The complete Chapter Two text is mapped into fourteen scenes. Between cookshop and memorial, the requested witch hunt adds a continuous 800 × 670 m medieval region, alternate approaches, finite minions and a three-phase boss who flees privately to Barbelo. This is adaptation material, not a book event. Mission Two unlocks after Mission One; Missions 03–80 remain undeveloped. [Mission Two expansion](mission-two-expansion.md) distinguishes implemented content from the fuller production blueprint.

**Rooms and encounters:**

- A Ontario / New York / council: separate scene cells, source-faithful performances and automatic viewpoint changes.
- B Arrival and guest chamber: matched councilor lunge/Prince parry, water, apple, sparrow and complete questioning.
- C Recovering London: traversable tradespeople's lanes, cookshop, scout briefing and loan-blade training.
- D Wounded country: roughly 800 × 640 m logical region, orchard, refugees, ford, mill, occupied village, grove, watchtower, ridge, wood and quarry; branching routes and shortcuts, not a hub full of fetch tasks.
- E Ruined abbey: assault, minion formations, ward countermeasures and witch court; bounded three-phase boss.
- H Enemy-only escape / return: briefly play the defeated witch's sealed escape to Barbelo, then restore Christian for Ruth's memorial and dreamless rest. The heroes do not enter the library here.

**IF THEN:** If the mill sluice OR quarry winch is disabled, break the outer ward. If the village bell OR watchtower beacon is silenced, stop reinforcement signals. If both categories are resolved, permit the abbey assault. If the player commits to the refugee rescue, award its health accessory and waive the scout-route blade, or vice versa after a clear warning. If the witch is defeated, resolve her retreat once and seal her personal passage; do not unlock Barbelo for Christian. If any NPC speaks, suspend unrelated ambient wandering; if the scene changes, discard its schedule clock and old cast. See the expansion for timed actions, fallbacks and checkpoint rules.

**Switch:** `HERO` Christian → Natalie for the source city vision → Bard for council testimony → Christian for arrival, London and the hunt with authored Wayward Prince → brief `ANTAGONIST` witch escape → Christian for the memorial and rest. Never ask the player to choose the next story protagonist; never substitute a Horde launch.

### Level 03 Chapter Three The Magic of the Storm

**Playable script:** The current restored Chapter Three, P603–680, replaces the old ship-only outline. Natalie meets Ship-wrecked Soul on a self-steering ship. He offers accurate knowledge but asks for secrecy; the narration explicitly distinguishes this from grace. She returns to the Dominion, researches for months, and retrieves banned maps, diaries, three reports and a factory ledger. The basement circle copies a sentence with its surrounding context. Natalie then enters a medieval tavern, hears Bard and Wayward, walks to the castle, and witnesses the King's uncertain dream and the adviser's prepared memory-erasing invocation. Bard and Wayward privately question it. Natalie sees another Dominion prisoner, follows a voluntary Orthodox procession and notices Blue Light responding to the hymn. At a public fire, she and Christian compare their burned marks and infer one another's lives. Stop at P680 before Chapter Four.

**Cells and added action:** Upper and lower decks and a cargo hold; a large Dominion research quarter with storage lofts, service roofs and drainage archives; a separate factory retrieval cell; cot and research room; expanded basement; medieval tavern; London market and castle hill; council galleries; private study; unfamiliar corridors; chapel and procession street; sunset public square. Rigging, drainage, concealed retrieval and optional cargo discoveries supplement the source. A factory branch offers a concealed roof approach or a finite fight against Dominion minions in occupied drains. Conversations and the sacred procession have no attacks.

**Choices and progression:** One of two optional locker discoveries grants a 6% accessory, or both may be left. Factory approaches are mutually exclusive per attempt. Normal shared XP/Valor apply to spatial objectives, authored combat and scene completion. The portable Lothen veil is a temporary story instrument, recharged at service shelters and restored at safe checkpoints independently of saleable gear. Blue Light is staged as an uncertain, embodied response to beauty, not an institutional certificate of holiness.

**Switch:** `HERO` Natalie, then Bard during P653–660 when Natalie is absent, then Natalie as witness. Player Two watches these private viewpoints rather than introducing a duplicate protagonist. Sixteen source scenes use simulation-clock performances and explicit black transitions. Missions 04–80 remain locked. [Mission Three implementation and integration contract](mission-three-expansion.md).

### Level 04 Chapter Four A Reunion in Flesh and Blood

**Playable script:** Christian and Natalie meet physically after recognizing one another from the Storm. The level is a two-hero party mission that establishes trust under pressure.

**Rooms and encounters:**

- A Public Fire: safe conversation, basic companion commands, and a shared healing item.
- B Castle Servant Road: patrols spawn from side alleys; protect the pair while they compare memories.
- C Market of False Names: optional vendors, hidden document, and mimic civilians.
- D Broken Courtyard: Christian holds the gate while Natalie opens the route with Blue Light.
- E Bridge of Recognition: enemies attack from both ends; a rescue shortcut opens if both heroes remain above half health.
- H Shared Horizon: cinematic hand-touch and distant Storm lightning.

**IF THEN:** If the player orders the companion to defend, the companion holds a bridge; if ordered to follow, both reach the next room faster but leave a lore cache behind. If the player attacks a harmless illusion, the next conversation acknowledges mistrust without changing completion.

**Switch:** `PARTY` Christian or Natalie; optional second controller may take the other hero.

### Level 05 Chapter Five The Haze of Regret

**Playable script:** Bard-prophet walks through a town altered by forgetting. The level asks the player to compare intact and erased versions of the same spaces.

**Rooms and encounters:**

- A Rebuilt Market: no combat; interact with residents to identify contradictions.
- B Burned Street: memory-embers spawn regret shades when touched.
- C Archive Steps: collect three records; Dominion-style scribes become spellcasters.
- D Empty House: a phantom family repeats one action; destroy the false wall to find a lamp.
- E Council Approach: escort a witness while hunters spawn behind the group.
- H Wound Inquiry: cinematic briefing about the Crown and the prison-world.

**IF THEN:** If the player preserves all records, the council room starts with full context. If one record is burned, the player must fight a stronger liar. If the player refuses to strike a regret shade, it fades and grants a small Arcana reward.

**Switch:** `HERO` Bard-prophet; `ENEMY VIEW` only for a short hunter dispatch before control returns.

### Level 06 Chapter Six The Prodigal Prince

**Playable script:** Wayward Prince crosses a Dominion-shaped Ontario dream and confronts exile, Ruth's memory, and the shattered Crown.

**Rooms and encounters:**

- A Red-Banner Trenton: Wayward enters alone; cultists spawn from civic buildings.
- B Crown Monument: climb the unfinished monument, parry royal guards, and retrieve a shard.
- C Ruth's Courtyard: DREAM room with no conventional enemies; protect a memory from erasure.
- D Dominion Gate: elite shieldbearers spawn in a formal duel arrangement.
- E Shattered Crown Chamber: rotate broken Crown pieces while waves close in.
- H Road to Barbelo: escape over rooftops with the Crown fragment.

**IF THEN:** If the player parries the first royal guard, the guard's mask cracks and the next room is easier. If a Crown fragment is dropped, it is recovered by a hostile runner and becomes a chase objective. If the player explores the dream courtyard, Wayward gains a later companion line.

**Switch:** `HERO` Wayward; `DREAM` Ruth memory; no prolonged enemy play.

### Level 07 Chapter Seven Entering the Library of Barbelo

**Playable script:** The four heroes reach the grand door and enter the Library. This is the first large hub-like campaign level and introduces vertical navigation, doors that remember, and the possibility of separation.

**Rooms and encounters:**

- A Grand Door: four pressure plates, one per hero; no enemies until the door opens.
- B Lower Stacks: bookshelves form lanes; book-wraiths spawn behind the player after the first shelf is moved.
- C Hanging Bridges: ranged servants on balconies and falling-book hazards.
- D Reading Rotunda: healing lamp, map table, and optional speaking book.
- E Flooded Catalogue: water slows movement; reveal three false shelves to open the stair.
- F Broken Trust Gallery: Wayward and the others argue while shadow listeners spawn beyond the glass.
- H Deep Library Threshold: the party is separated by a closing shelf.

**IF THEN:** If all four pressure plates are held together, the grand door remains available as a replay shortcut. If a false shelf is opened, spawn a mimic codex. If the player refuses the speaking book, it follows them as an audio haunt.

**Switch:** `PARTY` Christian/Natalie/Bard/Wayward in the approach; `SWITCH` Wayward for the separation beat.

### Level 08 Chapter Eight Natalie and Christian's Adventure

**Playable script:** Natalie and Christian navigate the Library after Wayward leaves, finding a route through fallen books, a chalice, and a shared danger.

**Rooms and encounters:**

- A Fallen Stacks: duo combat against shelf crawlers; Blue Light reveals a safe floor.
- B Chalice Vault: interactable relic, three doors, and a timed ambush.
- C Narrow Archive: Christian clears barricades while Natalie deciphers a page.
- D Shared Darkness: the pair are briefly separated; each has a mirrored combat pocket.
- E Crossing of Hands: reunite by activating two lamps at once.
- H Return Split: the Storm sends them to separate beds in North America.

**IF THEN:** If the player keeps both heroes within the lamp circle, the separation is gentler and grants a co-op bonus. If one hero falls, the other must complete a solo rescue route. If the player reads the wrong page, the final portal opens later and spawns a watcher.

**Switch:** `PARTY` Christian/Natalie; optional split-screen; `SWITCH` between them in the mirrored room.

### Level 09 Chapter Nine A Tale of Two Lords

**Playable script:** Peter's throne room and the heroes' fragmented understanding of the Teacher and Ship-wrecked Soul are contrasted. The playable segment is a political stealth scene followed by a symbolic trial.

**Rooms and encounters:**

- A Peter's Throne Room: `ENEMY VIEW` Peter arranges lamps and hears reports; no combat.
- B Shadow Audience: Wayward infiltrates the outer hall; guards use cones and sound.
- C Speaking Book Table: interact with fragments to sort true witness from flattering myth.
- D Two Tables: a combat puzzle where one table produces allies and the other produces copies.
- H Distinction Trial: fight two lord-echoes, each vulnerable to a different hero verb.

**IF THEN:** If the player leaves a lamp unlit in Peter's view, the next guard route shifts. If the player chooses the flattering book, the echo gains armor. If the player identifies the Teacher's line, the final shield breaks.

**Switch:** `ENEMY VIEW` Peter, then `HERO` Wayward, then `PARTY` trial.

### Level 10 Chapter Ten That Glorious Day of Judgment

**Playable script:** Christian and Natalie dream before the Teacher with a multitude beyond the horizon. The level treats judgment as movement through testimony, not a combat arena alone.

**Rooms and encounters:**

- A Cavern Rest: shared checkpoint and low-pressure exploration.
- B Multitude Field: DREAM; hostile accusations become shadow projectiles.
- C Testimony Islands: cross three floating platforms while protecting named memories.
- D Mercy Passage: no enemies if the player helps a fallen figure; otherwise judgment shades attack.
- E Teacher's Light: the Beatitudes are presented as a voiced sequence and a defensive rhythm challenge.
- H Return to the Cave: Christian and Natalie wake with renewed strength.

**IF THEN:** If the player protects more witnesses than necessary, the return grants a temporary ward. If the player attacks every accusation, the fight is shorter but the ward is absent. If a platform collapses, the player respawns at the previous testimony island.

**Switch:** `DREAM` Christian/Natalie; return control to the selected hero.

### Level 11 Chapter Eleven Christian and Natalie Raise Their Lights

**Playable script:** The pair carry the Sword of Isaiah and portable Lothen through a cave and into a monitored labor environment.

**Rooms and encounters:**

- A Cave Mouth: sword flame and Lothen tutorial; bats and ash-things spawn from cracks.
- B Split Rock: Christian holds enemies while Natalie lifts a sealed stone.
- C Light Relay: transfer flame between four braziers without letting any go dark.
- D Factory Return: stealth traversal among workers, with a hidden Lothen compartment.
- E Alarm Teeth: a spiritual watcher hears movement; timed escape through machinery.
- H Concealed Light: hide the Lothen before the shift interruption.

**IF THEN:** If all braziers stay lit, the watcher loses the trail. If one goes dark, add a pursuing shadow but reveal a shortcut. If the player raises the Lothen in the wrong room, the factory alarm begins early.

**Switch:** `PARTY` Christian/Natalie, then `SWITCH` to whichever hero carries the active light.

### Level 12 Chapter Twelve The Journey of Jonah

**Playable script:** Wayward searches Barbelo's books and encounters the history of Ship-wrecked Soul. This is a combat-reading level with controlled enemy lore.

**Rooms and encounters:**

- A Endless Catalogue: Wayward walks among books; page predators spawn when a forbidden volume opens.
- B Jonah's Basin: water puzzle, floating text, and a miniboss made of drowned footnotes.
- C Ship-wrecked Soul Archive: dialogue and optional combat against false memories.
- D Falling Index: shelves shift; choose a route by following a repeated word.
- E Reading Cage: protect a book while Wayward translates an incantation.
- H Unanswered Question: Ship-wrecked Soul's presence remains uncertain; exit through a closing aisle.

**IF THEN:** If the player reads every marginal note, the miniboss reveals its name and loses one phase. If a book is destroyed, the player gets a faster route but loses codex evidence. If the player remains still during the whisper, the hidden exit opens.

**Switch:** `HERO` Wayward, with `ENEMY VIEW` flashes of the Soul's shadow only.

### Level 13 Chapter Thirteen The Death of a Sacred Heart

**Playable script:** Christian wakes, carries the Teacher's words, and faces the emotional cost of continuing through Dominion space.

**Rooms and encounters:**

- A Dawn Room: quiet inventory and poem interaction.
- B Trenton Street: Dominion patrols spawn in formal ranks.
- C Sacred Heart Chapel: prayer and memory scene; the altar becomes a defensive objective.
- D Furnace Road: rescue workers from fire and falling beams.
- E Red Ledger Office: destroy the punishment ledger or steal its names.
- H Long Walk: cinematic transition toward the Library.

**IF THEN:** If the player saves the ledger names, later resistance NPCs recognize Christian. If the ledger is destroyed, the level is faster but the names cannot be recovered. If the chapel is defended without breaking its symbols, grant a faith-and-focus bonus.

**Switch:** `HERO` Christian.

### Level 14 Chapter Fourteen The Mirror of the Dark Mother

**Playable script:** Peter is adored by vicious creatures and stray worshippers while the heroes encounter the Dark Mother's mirror. The level contrasts enthrallment with resistance.

**Rooms and encounters:**

- A Throne Court: `ENEMY VIEW` Peter performs a ritual command; the player positions mirrors rather than kills.
- B Dark Mother Mirror: Natalie enters a reflection maze where copies attack with her own spells.
- C Worship Hall: Christian protects civilians who are forced into a procession.
- D Broken Reflection: Wayward duels a mirrored Prince.
- E Shared Mirror: all active heroes must strike reflections in sequence.
- H War Declaration: Peter's grip closes over the heroes.

**IF THEN:** If Peter's mirror is left intact, he gains information for a later boss. If the player shatters it, the next room has more servants but less boss armor. If Natalie attacks a civilian copy, the mirror multiplies; if she dispels it, the route shortens.

**Switch:** `ENEMY VIEW` Peter, then `SWITCH` Natalie/Christian/Wayward.

### Level 15 Chapter Fifteen The Flight from the Flames

**Playable script:** Bard-prophet runs through the burning Library. This is the first full escape level: forward momentum, collapsing shelves, and choices between speed and rescue.

**Rooms and encounters:**

- A Ignition Aisle: fire advances from behind; shelf-wraiths spawn ahead.
- B Catalog Bridge: break three bindings to lower a bridge; optional books can be saved.
- C Flame Lift: ride a collapsing platform while ranged ash creatures attack.
- D Water Chamber: throw water or use a lamp to slow the fire.
- E Last Shelf: defend the exit long enough for a trapped reader to escape.
- H Storm Pool: Bard-prophet falls into water and is teleported away.

**IF THEN:** If the player saves the reader, a later London encounter has an extra witness. If the player takes too long, the rescue remains implied through a sound cue and the exit closes. If the player extinguishes the wrong flame, a hidden lore book burns but the main route remains.

**Switch:** `HERO` Bard-prophet; the burning Library itself is the enemy pressure.

### Level 16 Chapter Sixteen The Bright Prince's Arrival in Our World

**Playable script:** Wayward lands in a West Virginia town with sword, crooked crown, and no understanding of modern systems. The level uses fish-out-of-water comedy inside an active storm evacuation.

**Rooms and encounters:**

- A Wet Asphalt Arrival: Wayward fights storm wraiths around stopped cars.
- B Warehouse: inspect address, card, and survival supplies; looters spawn only if the player opens the wrong bay.
- C Suburban Road: modern traffic hazards and cult scouts.
- D Temporary Shelter: protect civilians while Wayward learns doors and light switches.
- E Night Drive: chase a Storm marker through rain and power lines.
- H Adaptation Room: safe checkpoint and a decision to remain alive long enough to find purpose.

**IF THEN:** If the player rescues the stranded driver, a radio line points toward Kobby. If the player ignores the shelter, the final fight is harder. If Wayward draws the Father's Sword in front of civilians, panic spawns a noncombat evacuation timer.

**Switch:** `HERO` Wayward; no antagonist play.

### Level 17 Chapter Seventeen The Bard-prophet Awakens

**Playable script:** Bard-prophet reaches the Magical Tree and begins adapting to the modern world. The level is a vertical nature-and-knowledge climb.

**Rooms and encounters:**

- A Tree Roots: collect seven-note fragments; root creatures spawn when notes are misplayed.
- B Singing Trunk: rhythm traversal through branches.
- C Modern Road: protect the Bard-prophet from vehicles and occult hunters.
- D Small Apartment: examine food, papers, and a telephone; no combat.
- E Rooftop Storm: fight a cloud of broken Crown tones.
- H First Honest Rest: cinematic adaptation and a temporary safehouse.

**IF THEN:** If all seven notes are recovered, a later Crown puzzle is shorter. If a note is missed, the tree supplies a distorted hint. If the player attacks the modern civilians, the scene resets without a kill reward.

**Switch:** `HERO` Bard-prophet.

### Level 18 Chapter Eighteen The Voice Inside the Amulet

**Playable script:** The amulet reaches an elderly woman and begins teaching reinterpretation. The player controls the woman in a restrained psychological stealth scene, then switches to the amulet's supernatural viewpoint.

**Rooms and encounters:**

- A Front Room: examine parcel, card, mirror, and family photographs.
- B Memory Hall: the woman navigates rooms that change when she repeats a thought.
- C Child's Door: protect the child's single surviving word from red sigils.
- D Mirror Chamber: `ENEMY VIEW` amulet/Paimon manipulates reflections without direct combat.
- E Threshold: resist three whispered commands while shadow hands approach.
- H One Word: the struggle remains unresolved; the woman chooses whether to keep the word.

**IF THEN:** If the player preserves the child's word, the amulet's next command has a visible contradiction. If the player follows every whisper, Paimon gains a stronger route. If the player breaks the mirror, the scene cuts to aftermath instead of showing bodily harm.

**Switch:** `HERO` elderly woman, then `ENEMY VIEW` Paimon through the amulet.

### Level 19 Chapter Nineteen The Rising Incense of the Poem

**Playable script:** Christian writes by candlelight while Natalie receives Matthias's warning. The level alternates between a quiet writing room and a dangerous incense vision.

**Rooms and encounters:**

- A Christian's Room: write and preserve lines; no enemies.
- B Poem Shore: DREAM; words become platforms and hostile erasures.
- C Factory Shift: Natalie protects forbidden pages from inspectors.
- D Sparrow Window: Matthias appears as a guide; collect three incense motes.
- E Incense Stair: climb while smoke enemies attempt to erase the poem.
- H Vanishing Sparrow: Matthias leaves; Natalie is alone with the message.

**IF THEN:** If the player writes the line correctly, one enemy wave becomes a guide. If a line is erased, the next platform is invisible until the player listens for it. If the player follows the sparrow instead of fighting, the level awards a hidden lore item.

**Switch:** `SWITCH` Christian to Natalie to `DREAM` poem space.

### Level 20 Chapter Twenty The Mad Quest for the Crown

**Playable script:** Bard-prophet searches across centuries for the Crown and the truth of the amulet. The level is a multi-era dungeon with a persistent route memory.

**Rooms and encounters:**

- A Flooded Shrine: swim or light submerged braziers; drowned scribes spawn.
- B Cappadocia Tunnel: collapsing stone, relic cache, and burrowing enemies.
- C Empty Archive: time-lost guardians repeat old attack patterns.
- D River Ashes: cross a moving waterline with the amulet notes.
- E False Crown Vault: fight a Crown mimic.
- H Waking City: Bard-prophet returns with incomplete notes.

**IF THEN:** If the player maps all era doors, the replay route opens. If the player touches the false Crown, its damage is symbolic and the player returns with a curse. If the player ignores the relic cache, the finale is unchanged.

**Switch:** `HERO` Bard-prophet.

### Level 21 Chapter Twenty-One The Prince Sings

**Playable script:** Wayward drives west through Oklahoma, encounters the scale of the modern sky, and reaches Father Kobby's network as a tornado forms.

**Rooms and encounters:**

- A Highway: Wayward fights road cultists while keeping the car moving.
- B Gas Station: supplies, radio, and optional civilian rescue.
- C Tornado Plain: arena with wind lanes and falling debris.
- D Underpass: protect Kobby's courier from storm shades.
- E Parish Route: use the Father's Sword to cut a path through a song-shaped barrier.
- H Kobby Message: conversation about the past asking whether he learned anything.

**IF THEN:** If the player keeps the radio intact, Kobby provides a shortcut. If the player abandons the courier, the final route has more hunters. If the player sings the route phrase at the barrier, the wind slows.

**Switch:** `HERO` Wayward.

### Level 22 Chapter Twenty-Two The Tragic End in the Dark

**Playable script:** The elderly woman's home becomes the setting for Peter's return and a tragedy shown through controlled sound and aftermath.

**Rooms and encounters:**

- A Dining Room: two places set; no combat, inspect photographs.
- B Hall of Memory: family silhouettes move behind doors.
- C Kitchen: `ENEMY VIEW` Peter approaches through the house; control is limited to positioning the scene's lamps.
- D Locked Bedroom: the player controls the woman's attempt to protect the child/word.
- E Street Aftermath: a neighbor sees only fragments; no explicit violence.
- H Dawn Road: the event is complete through sound, shadow, and the neighbor's choice.

**IF THEN:** If the player lights the family photograph, the amulet's voice loses one line. If the player hides in the wrong room, the scene becomes shorter but darker. If the player protects the final word, the next level begins with a stronger resistance memory.

**Switch:** `HERO` elderly woman, `ENEMY VIEW` Peter, then CINEMATIC aftermath.

### Level 23 Chapter Twenty-Three The Light of the Lothen

**Playable script:** Natalie struggles through factory life and meets Ship-wrecked Soul's manufactured peace. The level is a social stealth mission with a light-defense finale.

**Rooms and encounters:**

- A Dormitory: listen to workers, recover a hidden page, and avoid patrols.
- B Sorting Floor: Natalie uses Blue Light to expose altered text.
- C Lothen Fragment Room: defend a crystal while it charges.
- D Manufactured Peace Hall: copies of Ship-wrecked Soul offer false safety.
- E Furnace Walk: escape with the fragment while fire-servants spawn.
- H Quiet Record: Natalie tests the exact words she heard.

**IF THEN:** If the player refuses every false promise, Radiance capacity increases for the level. If the player accepts one, the route is safer but the final arena has a charm hazard. If the crystal is damaged, the Lothen still works but emits a warning.

**Switch:** `HERO` Natalie, brief `ENEMY VIEW` Ship-wrecked Soul reflection.

### Level 24 Chapter Twenty-Four A Sacred Homily

**Playable script:** Wayward enters Father Kobby's parish through a side door and receives a sermon about grief, power, and weaponized faith.

**Rooms and encounters:**

- A Side Door: stealth entry around reporters and frightened neighbors.
- B Nave: defend the congregation from cultists without harming civilians.
- C Sacristy: collect incense, prayer book, and route-poem fragment.
- D Crypt Stairs: close three occult breaches.
- E Homily Platform: Kobby's words continue while the player holds the doors.
- H Boarding Pass: Wayward writes the line that changes grief from throne to weapon.

**IF THEN:** If every civilian reaches the crypt, Kobby unlocks a healing prayer. If a door is left open, the sermon is interrupted by a mini-wave. If the player destroys the altar, the mission continues but loses its sacred-object bonus.

**Switch:** `HERO` Wayward; Kobby remains AI and speaker.

### Level 25 Chapter Twenty-Five The King of Hell Rises

**Playable script:** Peter's modern apartment routine turns into a rise of organized domination. This is the first major antagonist-control mission.

**Rooms and encounters:**

- A Apartment: `ENEMY VIEW` Peter learns keys, lights, and screens; no combat.
- B Street Grid: command cultists to establish checkpoints; the player sees civilians flee.
- C Broadcast Room: choose which message reaches the district; enemy-control tutorial.
- D Water Shelter: as Peter, break a resistance barricade; the camera avoids explicit harm.
- E Rooftop Signal: face a light from the opposing network.
- H King Rises: Peter's power is shown through coordinated doors and voices.

**IF THEN:** If the player chooses a slower command, more civilians escape and the next hero level has fewer enemies. If the player chooses the efficient command, Peter gains resources but the scene ends faster. If the player attacks a noncombatant, the game interrupts with a moral boundary and resets the action.

**Switch:** `ENEMY VIEW` Peter, then a short `CINEMATIC` transition.

### Level 26 Chapter Twenty-Six The Prodigal Prince Rises

**Playable script:** Wayward returns to London through fire, cult occupation, and abandoned roads. The level turns the Prince's modern adaptation into a large urban battle.

**Rooms and encounters:**

- A Underground Exit: fight through stalled trains and cultists.
- B Church Roofline: vertical duel against masked servants.
- C Market Rescue: protect civilians and recover a Father's Sword memory.
- D Burning Avenue: move from cover to cover while fire fronts change routes.
- E Resistance Cellar: resupply, map, and choose between stealth and assault.
- H London Refusal: Wayward chooses purpose over spectacle.

**IF THEN:** If the player rescues the market group, the cellar gives a free upgrade. If the player takes the roofline shortcut, a miniboss arrives early. If the player destroys a cult banner rather than the bearer, the next room has less reinforcement.

**Switch:** `HERO` Wayward.

### Level 27 Chapter Twenty-Seven The Wisdom of the Bard-prophet

**Playable script:** In Florence, Bard-prophet searches a library and finally chooses cooperation with Ship-wrecked Soul. The level is a knowledge fortress with a betrayal undertone.

**Rooms and encounters:**

- A Florence Gallery: protect manuscripts from archive thieves.
- B Upper Stacks: solve book-order locks while enemies attack from ladders.
- C Scholar's Desk: compare three Crown theories.
- D Hidden Stair: stealth patrol route and a black-shadow tell.
- E Two Scholars: dialogue and a defensive circle while the alliance is formed.
- H Moving Shadow: the Soul's shadow reaches toward Bard-prophet's chair before withdrawing.

**IF THEN:** If the player chooses the humble theory, the alliance grants a shield. If the player chooses the most powerful theory, the Soul gains a hidden advantage. If the player notices the early shadow, a replay codex entry unlocks.

**Switch:** `HERO` Bard-prophet; Ship-wrecked Soul is not directly playable here.

### Level 28 Chapter Twenty-Eight What Christian Saw Wide Awake in His Nightmare

**Playable script:** Christian is trapped in a town square where memory, execution imagery, and false observers merge. The game uses a nightmare rule: death rewinds to the last truthful object.

**Rooms and encounters:**

- A Town Square: DREAM crowd surrounds a platform; accusation shades spawn from applause.
- B Unknown Street: enemies wear faces from Christian's past.
- C Honest Table: a lamp and a choice of one true memory.
- D Nightmare Road: repeating street; break the loop by refusing an impossible command.
- E Bard-prophet's Room: Ship-wrecked Soul reads calmly while frost spreads.
- H Wake Without Escape: Christian returns with the nightmare still active.

**IF THEN:** If the player attacks the crowd, it reforms. If the player touches the true memory, the loop breaks. If the player stays near the lamp, the frost cannot reach the table.

**Switch:** `DREAM` Christian, with a brief `ENEMY VIEW` as the nightmare observer.

### Level 29 Chapter Twenty-Nine The Wayward Prince Sets Out

**Playable script:** Wayward moves through a London district declared liberated but still captive to a new order. The mission is a patrol, rescue, and evidence run.

**Rooms and encounters:**

- A Broken Shops: search for food and evidence; cultists spawn from inside windows.
- B Narrow Court: duel a liberator who behaves like the old guards.
- C Food Market: optional civilian escort.
- D Declared-Free Square: destroy false proclamations while waves arrive.
- E Diary Room: record details, send Kobby's address, and preserve the song line.
- H Exit Before Theatre: depart before courage becomes spectacle.

**IF THEN:** If the player records every detail, the next level begins with an accurate map. If the player chases the loudest enemy, the stealth evidence objective fails but combat completion remains. If civilians are escorted, Wayward gains a morale ward.

**Switch:** `HERO` Wayward.

### Level 30 Chapter Thirty The Message of Father Kobby

**Playable script:** Kobby addresses a reduced congregation while Bard-prophet fights through a collapsing library. The level cross-cuts between sermon and rescue.

**Rooms and encounters:**

- A Parish: Kobby's message, candle placement, and congregation defense.
- B Service Tunnel: Wayward or selected hero escort mission.
- C Library Threshold: Bard-prophet enters the ruined collection; book piles spawn.
- D Falling Aisle: rescue volumes and avoid collapse.
- E Split Sermon: the congregation chants while hunters close in.
- H Collapsed Shelf: Bard-prophet lies beside the wreckage; the scene ends on grief.

**IF THEN:** If every candle is protected, the sermon remains uninterrupted. If one goes out, Kobby speaks through darkness. If the player saves the archive, the next Sparrow level has more exact notes.

**Switch:** `SWITCH` Kobby's congregation-defense perspective to Bard-prophet's library run.

### Level 31 Chapter Thirty-One The Blessing of the Sparrow

**Playable script:** A sparrow gives Bard-prophet three plain notes. The player must defend the message while resisting the urge to overinterpret it.

**Rooms and encounters:**

- A Ruined Aisle: sparrow lands; no enemies until the first note is repeated.
- B Three Notes: three short arenas, one note each, with escalating attackers.
- C Stone Pedestal: defend the blank book.
- D Dark Shelves: enemies search for the hidden message.
- H Drawn Sword: protect the pedestal while the figures spread through the aisles.

**IF THEN:** If the player waits for the sparrow's plain timing, the route remains stable. If the player chases a false echo, the next arena rotates. If the blank book is protected, the blessing becomes a permanent codex clue.

**Switch:** `HERO` Bard-prophet.

### Level 32 Chapter Thirty-Two The Duel in the Library

**Playable script:** Bard-prophet defends the pedestal against hooked blades and coordinated attackers. It is a pure Two Towers-style duel-and-survive level.

**Rooms and encounters:**

- A First Aisle: hook-blade duel tutorial.
- B Crossed Shelves: two elite flankers, vertical cover, and a repair lamp.
- C Pedestal Ring: protect the blank book while enemies attempt to move it.
- D Fallen Catalogue: hidden healing vial and a narrow parry lane.
- E Upper Gallery: ranged attackers force a climb.
- H Final Duel: one named attacker uses the library's shadows.

**IF THEN:** If the player keeps the pedestal untouched, the blessing message survives intact. If the book is moved, the finale becomes an escort instead of a defense. If the player throws an enemy into a shelf, the knockback destroys optional text but opens space.

**Switch:** `HERO` Bard-prophet.

### Level 33 Chapter Thirty-Three The Courage of the Bard-prophet

**Playable script:** Bard-prophet chooses courage after the duel, carrying a message through a city and toward the others.

**Rooms and encounters:**

- A Library Exit: wounded movement and light combat.
- B Rain Street: patrols and a civilian witness.
- C Bridge of Names: speak recovered names at three markers while holding enemies back.
- D Chapel Wall: optional prayer and healing.
- E City Edge: elite pursuit, no safe side route.
- H Message Delivered: cinematic courage beat.

**IF THEN:** If names are spoken in order, the bridge opens. If spoken out of order, the player fights a guardian. If the player protects the witness, the next chapter adds an ally line.

**Switch:** `HERO` Bard-prophet.

### Level 34 Chapter Thirty-Four The Sword of the Father

**Playable script:** Wayward's Father's Sword becomes the mechanical and emotional center. The player learns that the sword is inherited authority, not permission to dominate.

**Rooms and encounters:**

- A Family Archive: inspect sword history and unlock a parry lesson.
- B Royal Echo Hall: mirror knights attack in formations.
- C Broken Coronation: retrieve the blade from a false throne.
- D Narrow Causeway: sword-light line prevents enemies crossing.
- E Father Memory: DREAM duel with a silent father image.
- H Sword Chosen: Wayward takes the blade by choice, not claim.

**IF THEN:** If the player uses only parries in the father duel, unlock a precision bonus. If the player relies on heavy strikes, complete the duel but add a grief scar to the summary. If the player leaves the sword, the scene resets to the archive.

**Switch:** `HERO` Wayward, then `DREAM` Wayward.

### Level 35 Chapter Thirty-Five A New Day for Natalie

**Playable script:** Natalie wakes to a new day after the darkness, but her freedom remains precarious. The level is a sunrise traversal through a city that is still watched.

**Rooms and encounters:**

- A Worker Quarters: healing and inventory.
- B Dawn Street: low enemy patrols and new light behavior.
- C Factory Gate: rescue a worker from a false accusation.
- D Rooftop Garden: Lothen recharge and optional panorama.
- E Blue Stair: combat against memory-shades that cannot survive sunlight.
- H First Clear Horizon: cinematic, Natalie chooses to continue.

**IF THEN:** If the player frees the worker, the gate remains open on replay. If the player slips past, the route is quicker but misses the ally. If the player raises the light at dawn, all remaining shades retreat.

**Switch:** `HERO` Natalie.

### Level 36 Chapter Thirty-Six What Night Was Like in London

**Playable script:** London at night becomes a city of hidden routes, distant sirens, and competing lights. The mission is a multi-route infiltration.

**Rooms and encounters:**

- A Blackout Street: lantern pickups, cult patrols, and locked shutters.
- B Rooftop Route: jump and dodge across gaps; ranged enemies on chimneys.
- C Underground Station: trap room and secret resistance cache.
- D Cathedral Yard: prayer sound masks movement.
- E River Walk: protect a messenger under moonlit fire.
- H Night Ends: reach the safehouse before the city changes shift.

**IF THEN:** If the player keeps the lantern unlit, patrols are weaker but navigation is harder. If a trap is activated, open the side drain and spawn a pursuit wave. If the messenger survives, next level begins with the correct route.

**Switch:** `HERO` Wayward or Natalie depending on profile choice; recommended Wayward.

### Level 37 Chapter Thirty-Seven Put Not Your Trust in Earthly Armies

**Playable script:** The heroes confront the limits of human military force and defend a spiritual refuge while armies move outside.

**Rooms and encounters:**

- A Barracks Edge: soldiers and cultists collide; player must avoid friendly fire.
- B Earthly Army Gate: protect a retreating column.
- C Refuge Garden: light three lamps under siege.
- D Broken Cannon Road: environmental hazards and heavy enemies.
- E Inner Chapel: prayer scene with a defensive ring.
- H Trust Test: the heroes choose the living refuge over a battlefield trophy.

**IF THEN:** If the player saves the retreating column, the siege weakens. If the player chases the enemy general, the refuge loses supplies. If a lamp is extinguished, the final wave enters through a garden wall.

**Switch:** `PARTY`; allow Christian, Natalie, or Wayward as lead.

### Level 38 Chapter Thirty-Eight Natalie's Prayer

**Playable script:** Natalie prays while the world around her becomes an active spiritual conflict. The level alternates between stillness and sudden bursts of combat.

**Rooms and encounters:**

- A Prayer Cell: no combat; interact with the text and select a remembered line.
- B Echo Corridor: hostile whispers become projectiles.
- C Lothen Circle: maintain the light while enemies attempt to break the ring.
- D Empty Factory: Natalie crosses abandoned stations and finds a page.
- E Storm Window: defend a visible but unreachable companion.
- H Prayer Completed: return to the waking route with full Radiance.

**IF THEN:** If the player remains inside the circle, the whispers lose power. If the player leaves to rescue the distant figure, gain the rescue reward but lose a portion of Radiance. If the wrong remembered line is chosen, the corridor lengthens.

**Switch:** `HERO` Natalie; the prayer voice remains present regardless of combat.

### Level 39 Chapter Thirty-Nine The Plan of the Prince

**Playable script:** Wayward reveals a plan that joins the Crown, the Storm, and the scattered heroes. The level is a planning hub followed by a multi-stage raid.

**Rooms and encounters:**

- A War Room: map table, shared inventory, and optional hero conversation.
- B Route Preparation: choose a stealth or assault door.
- C Crown Fragment Vault: rotating shard puzzle with elite guards.
- D Storm Dock: defend the portal apparatus.
- E Plan in Motion: execute three objectives in any order.
- H Last Assembly: heroes agree to act despite uncertainty.

**IF THEN:** If the player prepares every hero, companions gain a coordinated finisher. If the player rushes the plan, the final door is open but the boss has more health. If a fragment is misaligned, the Storm route changes.

**Switch:** `PARTY`; player may change lead hero at the war room.

### Level 40 Chapter Forty The End of All Innocence

**Playable script:** Book One ends with the end of innocence and the campaign commits to the Crown's larger conflict. This is a long finale with three arenas and a story handoff.

**Rooms and encounters:**

- A Innocence Garden: beautiful space invaded by red sigils; protect three noncombatants.
- B Crown Road: all active heroes move through a large cross-world bridge.
- C Broken Cross Court: Peter's agents spawn from the cross's four arms.
- D Storm Mouth: fight while the portal tears open.
- E Choice Chamber: save the person, the relic, or the route first.
- F Collapse Run: timed escape with rotating geography.
- H Book Two Threshold: the Crown is not resolved; the party enters the next book.

**IF THEN:** If the player saves the person first, the next book grants a companion assist. If the relic is prioritized, later boss armor is lower. If the route is prioritized, the campaign is faster but misses one lore scene. No choice ends the campaign.

**Switch:** `PARTY` with cinematic seams between the four heroes; enemy-only moments use `ENEMY VIEW` Peter's remote command, never a full unrelated mission.

## Book Two The Dreadful King of Hell

## Book Two Prologue The Dark Lord Paimon and His Apostles

**Playable script:** Paimon works through Peter and addresses apostles who want power disguised as salvation. The player begins in `ENEMY VIEW`, then switches to the resistance's distant lamp.

**Rooms and encounters:**

- A Apostle Chamber: position candles and kneeling figures; no combat.
- B Peter's Sight: Paimon sees a vigil through another body; use the camera to locate its source.
- C Rain Tree Line: `ENEMY VIEW` cult hunters pursue a light.
- D Hidden Vigil: switch to a resistance scout and defend the candle.
- H Source of Light: Paimon orders the hunt.

**IF THEN:** If the player extinguishes the wrong candle, the cult gains a map. If the player protects the vigil, the next level opens a safer route. If the player refuses an apostle command, the scene uses a forced cinematic instead of a cruelty reward.

**Switch:** `ENEMY VIEW` Paimon/Peter, then `HERO` resistance scout.

### Level 41 Chapter One The Dreadful King Crowned

**Playable script:** Caiaphas observes how rulers lie beneath declarations while Peter is crowned. The level combines political stealth, ceremony defense, and a catastrophic district command.

**Rooms and encounters:**

- A Relay Archive: Caiaphas reads reports; enemy-view investigation tutorial.
- B Crown Procession: Wayward infiltrates the ceremony route.
- C Chapel Floor: stop a forced blessing without attacking kneeling civilians.
- D Western Relay: fight signal wardens and alter one message.
- E North Grade: rescue civilians from a false safety order.
- H Crowned Throne: Peter rises; cinematic transition into the next crisis.

**IF THEN:** If Caiaphas corrects one relay, later civilians escape. If the player leaves the report untouched, Peter's control is stronger. If the player breaks the crown display, the ceremony becomes a combat escape.

**Switch:** `ENEMY VIEW` Caiaphas, `HERO` Wayward/Christian, then `ENEMY VIEW` Peter.

### Level 42 Chapter Two A Vigil in the Eternal City

**Playable script:** Aseel and Kayfa protect the Eternal City while the veil dips. The level is the campaign's first fully defensive urban maze.

**Rooms and encounters:**

- A Great Lothen Square: lamps, wardens, and a visible veil; servants spawn at three anchors.
- B Jacaranda Gate: close outer footpaths; enemies arrive from river and pilgrim routes.
- C River Ward: Kayfa repairs a relay while Aseel holds a bridge.
- D Vigil Square: ceremony and civilian protection.
- E Veil Edge: look into the breach only through controlled visual flashes.
- H Eastern Footpath: open one narrow route to one traveler.

**IF THEN:** If the player opens both paths, the veil destabilizes. If one path is kept narrow, spawn fewer elites. If the player looks directly into the veil, the screen cuts to sound and the player returns with a debuff rather than graphic imagery.

**Switch:** `PARTY` Aseel/Kayfa; optional second controller.

### Level 43 Chapter Three A Celebration of Victory

**Playable script:** London celebrates survival while the heroes recognize the danger of declaring an ending. The level begins as a celebration and becomes a street defense.

**Rooms and encounters:**

- A Bishopsgate Street: celebratory traversal, food and item vendors.
- B Victory Square: optional speeches and lore objects.
- C Broken Windows: cult infiltrators spawn from upper floors.
- D Celebration Route: protect Amara and Wayward through crowds.
- E Dust and Fire: fight a coordinated attack without harming civilians.
- H Free Drinks: a short breathing scene and warning of the next fall.

**IF THEN:** If the player protects every speaker, the next level starts with warning time. If the player chases the attacker, a civilian rescue becomes a timed branch. If the player breaks a market stall, a vendor remembers it in the summary.

**Switch:** `PARTY` Wayward/Amara; no enemy-only sequence.

### Level 44 Chapter Four The Fall of Natalie

**Playable script:** The Storm answers Paimon's name, the ship is attacked, and Natalie is taken. The capture is shown through weather, silhouettes, and the sound of iron rather than explicit violence.

**Rooms and encounters:**

- A Ship Deck: Natalie fights through crown-shaped lightning.
- B Flooded Hold: rescue crew and secure the amulet.
- C Black Water Rails: enemies climb over both sides; the wheel must remain active.
- D Mast and Storm Eye: defend the mast while an unseen voice speaks.
- E Iron Corridor: `ENEMY VIEW` Paimon directs the final trap.
- H Captured: Natalie hears the final thank-you; cinematic fade.

**IF THEN:** If the wheel is protected, the ship's last route survives. If the player abandons the crew, the rescue is implied in sound but the next level loses an item. If the player breaks the amulet, it reforms in the cutscene and Paimon gains a stronger voice.

**Switch:** `HERO` Natalie, then `ENEMY VIEW` Paimon, then CINEMATIC capture.

### Level 45 Chapter Five Natalie in the Eternal City

**Playable script:** Natalie is imprisoned in the Eternal City and meets Aseel's guarded resistance. The mission is escape, trust, and a controlled walk through a city that does not know whether she is a danger.

**Rooms and encounters:**

- A Prison Cell: no combat; inspect food, rain, and the amulet.
- B Lime Corridor: stealth past wardens and open a service hatch.
- C Bread Room: choose whether to share information; no reward for cruelty.
- D Garden Prison: Aseel speaks through a barrier; gray flowers spawn shadow moths.
- E Gate of Choice: fight hunters or take the narrow pilgrim path.
- H Walk Away: Aseel leaves after Natalie chooses them over herself.

**IF THEN:** If Natalie shares the truth, Aseel grants a map. If she withholds it, the route is safer but trust is delayed. If the player attacks a warden who is not hostile, the city alarm activates.

**Switch:** `HERO` Natalie; `PARTY` after Aseel joins.

### Level 46 Chapter Six Christian in His Forced Delusion

**Playable script:** Christian wakes in a clean room and is told Natalie never existed. The level weaponizes familiar spaces and false evidence.

**Rooms and encounters:**

- A Clean Room: inspect ink, adhesive mark, and false medical notes.
- B White Corridor: faceless orderlies spawn only when Christian contradicts the signs.
- C False Home: memories of the Dominion are rearranged.
- D Natalie Archive: defend one wet line of ink while rooms erase themselves.
- E Delusion Court: fight copied versions of Christian.
- H Wet Ink: the words remain; Christian rejects the forced conclusion.

**IF THEN:** If the player touches the ink, the next room retains a true door. If the player follows the false medical route, the level loops once. If a copy is defeated, it dissolves into a sound cue rather than blood.

**Switch:** `HERO` Christian, with `DREAM` sections.

### Level 47 Chapter Seven A Walk Through the City

**Playable script:** Natalie walks through the Eternal City with Aseel and Saira while Kayfa measures the sigil. The level is a guided city traversal that can become a chase.

**Rooms and encounters:**

- A Rain Gate: stealth tutorial and map marker.
- B Warded Street: Kayfa's instrument clicks; choose open or closed route.
- C Market Steps: protect civilians from gray flowers.
- D Western Street: optional conversation and hidden map engraving.
- E Garden Route: enemy hunters arrive if the player is too loud.
- H Tiny Map: the amulet records one door.

**IF THEN:** If the player stays within Aseel's ward, hunters lose target lock. If the player breaks formation, the map is gained sooner but the chase begins. If the player restores a gray flower, the next city room is safer.

**Switch:** `PARTY` Natalie/Aseel; Kayfa is support.

### Level 48 Chapter Eight Aseel and Kayfa

**Playable script:** Aseel and Kayfa debate the veil, Parliament, and responsibility while Natalie enters a dangerous fold. This is the first level with a deliberate dialogue-to-dungeon transition.

**Rooms and encounters:**

- A Parliament Chamber: dialogue and lamp placement, no combat.
- B Ward Archive: Kayfa searches readings; relay constructs spawn if data is altered.
- C Great Lothen Undercroft: Aseel defends the core.
- D Eastern Footpath: one-traveler escort and ambush.
- E Fold Entrance: the threshold drags Aseel toward stone.
- H Test Chamber: Natalie enters alone; Aseel's voice remains over the scene.

**IF THEN:** If the player opens the eastern path exactly once, the test remains stable. If the path is opened twice, add a shadow duplicate. If the player enters before the Lothen is stabilized, the final room has a shorter timer.

**Switch:** `PARTY` Aseel/Kayfa, then `HERO` Natalie.

### Level 49 Chapter Nine A Dream of Our World

**Playable script:** Christian and Natalie share a lighter dream of Modern Earth before Paimon's uncertainty closes around them. The chapter is a hopeful traversal with a hostile dream ending.

**Rooms and encounters:**

- A Beach: no combat, seagull interaction, shared dialogue.
- B Boardwalk: optional food and memory objects.
- C Modern Street: Storm anomalies spawn behind ordinary pedestrians.
- D White Square: protect the dream's ordinary details.
- E Closing Horizon: Paimon's voice becomes a ranged hazard.
- H Country of Uncertainty: the square closes.

**IF THEN:** If the player preserves all ordinary objects, the dream lasts longer. If the player attacks an anomaly, it multiplies. If both heroes stand together at the closing horizon, they retain a shared memory.

**Switch:** `PARTY` Christian/Natalie, then DREAM `ENEMY VIEW` Paimon voice.

### Level 50 Chapter Ten Christian's Weakness

**Playable script:** Christian moves through a wet cavern where memory and medicine are indistinguishable. The level turns weakness into a resource decision.

**Rooms and encounters:**

- A Limestone Entry: low visibility and water hazards.
- B Burned Orange Chamber: healing item beside a dangerous memory.
- C Narrow Kneel: Christian must stand after stagger prompts while enemies circle.
- D Fallen Stone: Paimon's knife sound comes from behind the wall.
- E Weakness Gate: choose rest, light, or advance.
- H Stone Behind Them: the party continues while the sound follows.

**IF THEN:** If the player drinks the medicine, gain health but trigger a memory wave. If the player saves it, the next room grants a stronger recovery. If Christian kneels too long, the cave shifts but never produces a hard lock.

**Switch:** `HERO` Christian.

### Level 51 Chapter Eleven The Stalker in the Night

**Playable script:** The pilgrims' station has one door, wet footprints, and an unseen pursuer. This is a sound-driven survival level.

**Rooms and encounters:**

- A Station Room: barricade one door, collect lamp oil, and listen.
- B Wet Footprints: footprints appear in rooms the player just cleared.
- C Supply Alcove: health potion and optional courier note.
- D Burning Station: fire drives the party along two routes.
- E Outside Track: the stalker crosses the line in silhouette.
- H Run: Christian, Natalie, and Aseel flee before the shape can be identified.

**IF THEN:** If the player keeps the door closed, the stalker takes the roof route. If the door is opened, start the fire early. If the player follows the footprints, the level loops into a brief dream before returning.

**Switch:** `PARTY`; the stalker is never fully playable.

### Level 52 Chapter Twelve Natalie's Resistance

**Playable script:** Natalie refuses to let the rain and the amulet define her. The level is a resistance trial through red stone, ravine, and a music-box signal.

**Rooms and encounters:**

- A Rain Ravine: movement on slick stone; servants spawn from channels.
- B Resistance Marker: optional page and ally rescue.
- C Amulet Chamber: resist Paimon's offered certainty.
- D Red Bridge: platform combat with collapsing edges.
- E Music Box Door: activate four tones under attack.
- H Walter World-Bender: the music box opens the next story line.

**IF THEN:** If Natalie refuses every false command, unlock a Radiance upgrade. If she accepts one temporary command, the bridge is safe but the next room has a charm pulse. If the music box is activated out of order, a duplicate room appears.

**Switch:** `HERO` Natalie.

### Level 53 Chapter Thirteen The Rise of the World-Bender

**Playable script:** Walter first encounters knowledge as a timetable, then grows toward the ability to fold reality. This is a playable origin story with time-slice rooms.

**Rooms and encounters:**

- A Bethnal Green Stop: young Walter follows the timetable; no combat.
- B Newspaper Route: time repeats until the correct page is chosen.
- C Stone Lesson: Walter learns the first relation cut.
- D Older Chamber: alternate Walters spawn as hostile possibilities.
- E Refusal Room: Walter refuses an imposed identity.
- H Cracked Stone: the word remains and the stone breaks.

**IF THEN:** If the player follows the timetable exactly, Walter gains a shortcut. If the player reads ahead, enemies arrive earlier. If the player chooses the wrong Walter, the room restarts with a different warning.

**Switch:** `HERO` Walter; `DREAM` older-self sequences.

### Level 54 Chapter Fourteen Walter's Mad Quest for Knowledge

**Playable script:** Walter is allowed one page by Mr. Jenkins and pursues knowledge beyond permission. The level is a library heist with controlled obsession.

**Rooms and encounters:**

- A Jenkins's Desk: one-page interaction and timed reading.
- B Restricted Stack: shelves move when Walter copies nothing.
- C Page Without Promise: protect the page from knowledge-eating shadows.
- D Clock Stair: time pulses change enemy speed.
- E Music Box Archive: locate the next tone.
- H Stranded Memory: Walter wakes with knowledge displaced ahead of him.

**IF THEN:** If the player leaves the page when told, Jenkins opens a safer archive. If the player steals it, the chase begins but a forbidden spell unlocks. If the music box tone is missed, the next chapter starts in darkness.

**Switch:** `HERO` Walter.

### Level 55 Chapter Fifteen The Flight Through the Library

**Playable script:** Natalie, Aseel, and Walter escape a damaged book and run through a Library route that lasts minutes but feels like hours.

**Rooms and encounters:**

- A Released Book: party emerges with health loss and no clear map.
- B Silver Pulse Stacks: follow Aseel's orb through moving shelves.
- C Hunger Hall: resource scarcity, page beasts, and hidden water.
- D Six-Minute Bridge: timed traversal and collapsing relations.
- E Stone Key Route: Natalie carries the amulet while Walter folds obstacles.
- H Red Metal: Paimon learns part of the route.

**IF THEN:** If the player stays near the silver pulse, the map is stable. If the player splits the party, one member finds a shortcut but triggers a hunter. If Walter uses a blood-cost fold, record the cost in the summary.

**Switch:** `PARTY`, with Walter becoming playable at the first fold.

### Level 56 Chapter Sixteen The Music Box

**Playable script:** Aseel opens a threshold beneath a city that is beginning to argue about her. The music box becomes a level-scale navigation key.

**Rooms and encounters:**

- A Sealed Upper Door: officials outside, party inside.
- B Bell Tunnel: enemy sound reacts to the music box notes.
- C Threshold Workshop: Kayfa repairs the mechanism under pressure.
- D Layered City: route folds through three urban versions.
- E Box Chamber: defend the music box while each hero holds a different note.
- H Dark Continuation: someone hates the sound but holds on to it.

**IF THEN:** If all tones are played, the threshold opens cleanly. If one tone is skipped, the city version becomes hostile. If the player lets the officials enter, the party must escort them rather than fight them.

**Switch:** `PARTY` Aseel/Kayfa/Natalie/Walter.

### Level 57 Chapter Seventeen The House of Horrors

**Playable script:** Christian wakes to bread in a house that offers comfort as a trap. The level is a large false-home dungeon.

**Rooms and encounters:**

- A Kitchen: bread, butter, and a hidden health item; no enemies at first.
- B Family Hall: doors open to altered memories.
- C Bedroom Loop: enemies spawn when the player accepts false nostalgia.
- D Stair of Voices: Christian fights household silhouettes.
- E Throne Room: Peter's resisting hand is seen through water.
- H House Closing: escape before the comfort becomes ownership.

**IF THEN:** If Christian refuses the bread, the next route reveals a true wall. If he eats, recover health but trigger a charm wave. If the player breaks the dining table, the house changes its entrance.

**Switch:** `HERO` Christian, `ENEMY VIEW` Peter's hand for one short control beat.

### Level 58 Chapter Eighteen Ship-wrecked Soul Confronts the World-Bender

**Playable script:** Walter wakes upright in a hostile layered house and confronts Ship-wrecked Soul. Blood falling through floors is conveyed by red light and sound, not anatomy.

**Rooms and encounters:**

- A Upright Room: Walter's first fold combat.
- B Layered Floors: blood-light marks rooms below; enemies attack through relations.
- C Soul Gallery: dialogue duel and shifting cover.
- D Vertical Drop: protect the music box while descending.
- E Palm Line Bridge: every fold costs health; recovery items are placed at honest thresholds.
- H Confrontation: the Soul's position remains uncertain.

**IF THEN:** If the player spends too much health on folds, open a recovery route. If the player refuses to cut a living relation, the Soul gains distance but the story remains intact. If the music box is dropped, it rings from the next floor.

**Switch:** `HERO` Walter; `ENEMY VIEW` Ship-wrecked Soul only for the final stance transition.

### Level 59 Chapter Nineteen The Fellowship of Friends Deliberates

**Playable script:** Wayward, Simon, Dale, Amara, and the fellowship deliberate in a Victorian refuge before it burns room by room.

**Rooms and encounters:**

- A Drawing Room: conversation, map table, and companion choices.
- B Clock Study: Simon's intervals become timed doors.
- C Refuge Library: collect half a map while cult scouts infiltrate.
- D Hidden Kitchen: supplies and optional Amara route.
- E Fire Rooms: the refuge catches fire in a controlled escape sequence.
- H London Exit: carry half a map, four clock intervals, and a road remembered by a sword.

**IF THEN:** If the player finishes the deliberation before the fire reaches the map, preserve both halves. If the player rushes, choose which one to save. If Amara's exit count is followed, the escape has one fewer combat pocket.

**Switch:** `PARTY`, with Wayward as default; Amara becomes playable in the escape.

### Level 60 Chapter Twenty The Voice in the Dark

**Playable script:** Aseel walks a corridor whose doors repeat every seven paces. The voice in the dark asks what can read while it hurts.

**Rooms and encounters:**

- A Seven-Pace Corridor: doors and footprints, no enemies until the third turn.
- B Blind Door: Aseel's orb reveals one real latch.
- C Hurt Reading: protect a wounded reader while the voice speaks.
- D Repeating Latch: choose a door by sound rather than appearance.
- E First Turning Latch: enemies emerge from the opening.
- H Corridor Break: the fellowship sees the first real exit.

**IF THEN:** If the player counts exactly seven paces, the next door is stable. If the player opens every door, spawn a false Aseel. If the player protects the reader, the voice loses one question.

**Switch:** `HERO` Aseel.

### Level 61 Chapter Twenty-One Dreams and Memory

**Playable script:** Aseel, Christian, and the group run through dreams that remember injuries and play four notes in the walls.

**Rooms and encounters:**

- A Memory Camp: collect personal objects.
- B Moving Walls: four-note puzzle; failed notes spawn memory enemies.
- C Blood Trail: follow the already-betrayed route.
- D Fire Room: the first danger that does not pretend to be safe.
- E Shared Dream: rotate control between heroes at each remembered object.
- H Run Toward Fire: escape the House's false safety.

**IF THEN:** If the player chooses a memory shared by two heroes, grant co-op resilience. If a personal memory is chosen, the hero gains damage but loses health. If the four notes are played, the fire room has a clear exit.

**Switch:** `SWITCH` Aseel, Christian, Natalie, and Walter.

### Level 62 Chapter Twenty-Two The Resolve of the Fellowship

**Playable script:** In Saint Aldwyn's foundation, the fellowship resolves to act and fortifies the crypt while a raven carries the road to its King.

**Rooms and encounters:**

- A Service Tunnel: traversal under live tracks.
- B Saint Aldwyn's Foundation: recover relics and defend the crypt entrance.
- C Fortification Yard: place barricades, lamps, and traps.
- D Raven Route: protect the raven's launch point.
- E Crypt Defense: multiple enemy lines and a friendly-fire-free objective.
- H Resolve: Amara's brief laugh gives the party courage.

**IF THEN:** If the player fortifies all three entrances, the raven cannot be intercepted. If one remains open, spawn a second hunter group. If the player activates a trap, its sound warns the fellowship and changes the next wave's path.

**Switch:** `PARTY`, with Wayward, Aseel, Amara, and support heroes.

### Level 63 Chapter Twenty-Three The Battle in the Forest

**Playable script:** The forest feeds on direction. The heroes fight a burning landscape and a creature that carries Christian's sword deeper into the House.

**Rooms and encounters:**

- A Burning Oak: repeated landmark, fire lanes, and hound spawns.
- B Wrong Path: loop until the player follows the wounded tree's lean.
- C Forest Bridge: ranged enemies in canopy, health vial below.
- D Axe-Creature Clearing: miniboss with disarm mechanic.
- E Stolen Sword Track: chase the creature through changing terrain.
- H Deeper House: the creature escapes with the sword.

**IF THEN:** If the player marks each tree, the loop is shorter. If the axe-creature is disarmed, the sword is recovered temporarily. If Christian falls, Natalie carries the fire's sound and the route continues at the last mark.

**Switch:** `PARTY`; final chase switches to Christian.

### Level 64 Chapter Twenty-Four The Path of the Stone

**Playable script:** Stone's road crosses unfinished places: floating offices, black reeds, ruined churches, and a moving landscape. Stone becomes playable and the Lamp of Absences is introduced.

**Rooms and encounters:**

- A Floating Office: reveal absent floors; enemies spawn only on solid relations.
- B Black Reed Church: cut reeds and protect a prayer fragment.
- C Dune Crossing: sand shifts under the player's feet.
- D Stone Road: escort the stone through marching silhouettes.
- E Door of Relation: Stone opens the threshold.
- H Marching Behind: the landscape fills with footsteps.

**IF THEN:** If Stone reveals every absence, the party receives a safe bridge. If the player cuts a false floor, enemies fall into light and the player loses a lore fragment. If the Stone door is opened before the party is ready, start the marching pressure early.

**Switch:** `HERO` Stone; optional companion from the current profile.

### Level 65 Chapter Twenty-Five Tales Told by a Stone

**Playable script:** Stone's house has six chairs and six stories. The level is a conversation dungeon where every tale is a playable memory.

**Rooms and encounters:**

- A Six Chairs: choose where the party sits; no combat.
- B First Tale: short rescue arena.
- C Second Tale: shadow duel with a false ending.
- D Third and Fourth Tales: alternate routes with different items.
- E Fifth Tale: protect the Stone as it tells the cost of the road.
- H Sixth Chair: the road rearranges behind the heroes.

**IF THEN:** If the player listens to all six tales, the Stone reveals a shortcut. If the player interrupts a tale, a combat room replaces it. If the sixth chair remains empty, a hidden antagonist voice speaks.

**Switch:** `HERO` Stone, then `SWITCH` to memory protagonists for each tale.

### Level 66 Chapter Twenty-Six Whispering of an Eternal City

**Playable script:** The road begins when Natalie names its end. The heroes approach the Eternal City through reflections that smile and hush.

**Rooms and encounters:**

- A Wet Grass Road: no enemies; choose destination wording.
- B Low Trees: reflection patrols spawn when the player speaks the wrong name.
- C Eternal City Echo: Aseel's city appears as a layered map.
- D Whispering Gate: protect a route name from erasure.
- E Smiling Reflection: miniboss that mimics the active hero.
- H Finger to Lips: the reflection remains as a warning.

**IF THEN:** If the player names the city truthfully, open the shortest route. If the player uses a title instead, the city adds a loop. If the reflection is defeated without breaking the gate, unlock a secret replay room.

**Switch:** `PARTY` Natalie/Aseel; switch to the mimicked hero for the reflection duel.

### Level 67 Chapter Twenty-Seven The Castle of Horrors

**Playable script:** The castle entrance has seven doors and no entrance. This is a sprawling castle level built around false return routes, escalating rooms, and Ship-wrecked Soul's sharpening sound.

**Rooms and encounters:**

- A Seven Doors Hall: one true door revealed by Stone's lamp.
- B Painted Nursery: shadow toys and false safety.
- C Armor Gallery: elite suits activate when the player takes the wrong relic.
- D Garden Causeway: painted sky and flying page enemies.
- E Sharpening Corridor: sound-based stealth before the duel.
- F Book of Beginnings Chamber: defend the book and the party.
- H Castle Escape: the painted sky comes down in burning sheets.

**IF THEN:** If the player opens doors in the correct symbolic order, shorten the castle. If the player takes the strongest relic, activate the armor gallery. If the player hides from the sharpening sound, the next room begins with a surprise but no damage.

**Switch:** `PARTY`, with `ENEMY VIEW` Ship-wrecked Soul only during the sharpening cinematic.

### Level 68 Chapter Twenty-Eight The Lament of the Heroes

**Playable script:** The garden below the false dawn turns grief into a boss-like traversal. The heroes must carry one another through a collapsing painted world.

**Rooms and encounters:**

- A Painted Garden: protect a false sky anchor.
- B Cypress Walk: hostile birds and reflection soldiers.
- C Lament Court: each hero faces a silent memory.
- D Causeway Run: Paimon follows across the bridge.
- E Book Chase: the Book of Beginnings flies behind the fugitives.
- H Burning Sky: escape as the garden falls.

**IF THEN:** If the player comforts the downed hero before attacking, the next memory is shorter. If the player ignores a lament, the hero returns with a temporary debuff. If the book is touched, it opens a new route but calls more enemies.

**Switch:** `SWITCH` among the four heroes at each lament; no villain control except a two-second pursuit shot.

### Level 69 Chapter Twenty-Nine Katherine's Wager

**Playable script:** Katherine's feast begins before guests arrive and turns consent into the central mechanic. The player navigates a banquet where every offer has a hidden cost.

**Rooms and encounters:**

- A Empty Feast: inspect place settings and music-box reflections.
- B Guest Gallery: hostile guests appear when a bargain is accepted.
- C Wager Table: choose between relic, route, or memory.
- D Katherine's Mirror: duel a version of the active hero.
- E Furnace Door: the feast closes above the party.
- H Refusal: hear the warning not to let another define what was refused.

**IF THEN:** If the player refuses every bargain, the room becomes a direct combat route. If one bargain is accepted, gain its item and spawn its cost. If the player destroys the table, Katherine changes the wager to time.

**Switch:** `ENEMY VIEW` Katherine for the opening arrangement, then `PARTY` heroes.

### Level 70 Chapter Thirty The Furnace Above the Heroes

**Playable script:** The heroes fall past a furnace without entering it. Direction changes, gravity is unreliable, and the level is a vertical combat descent.

**Rooms and encounters:**

- A Inverted Fall: tutorial on directional movement and floating pickups.
- B Lava Ceiling: fire creatures spawn from above and below.
- C Golden Apple Route: optional relic and elite ambush.
- D Falling Shelves: ride debris through a vertical library.
- E Furnace Gate: protect the path while Caiaphas receives an order.
- H Outer Corridor: the order is amended; the heroes continue.

**IF THEN:** If the player grabs the golden apple, one hero gains a temporary shield and the enemies gain speed. If the player misses it, a recovery lamp appears. If the player falls outside the route, reset to the last stable shelf.

**Switch:** `PARTY`; `ENEMY VIEW` Caiaphas only for the order amendment.

### Level 71 Chapter Thirty-One The Serpent's Slumber

**Playable script:** A small world turns inside an instrument. The party explores it while a leviathan and Paimon's manifested body share one threat.

**Rooms and encounters:**

- A Copper Rings: rotate the instrument world.
- B Blue Cloud: aerial movement and small serpent enemies.
- C Green Continent: protect a tiny settlement represented through lights.
- D Needle Crossing: avoid relation needles that enter and emerge elsewhere.
- E Leviathan Lake: boss arena with three safe islands.
- H Closing Jaws: Paimon's laugh continues from the joined amulet.

**IF THEN:** If the player saves all island lights, the leviathan exposes its safe side. If a needle is touched, fold the player to the last island. If the player attacks Paimon's body directly, the leviathan phase begins sooner.

**Switch:** `PARTY`; Walter becomes lead for ring manipulation.

### Level 72 Chapter Thirty-Two A New Reality

**Playable script:** The front door opens onto cages of sleeping leviathans. The heroes must move through a reality that is now openly constructed and hostile.

**Rooms and encounters:**

- A Cage Cavern: reveal sleeping shapes with the Blue Lamp.
- B Copper Tower: disable dream machinery.
- C Chain Island: free one leviathan without waking the others.
- D False Home Door: return routes split the party.
- E Paimon Sightline: the enemy identifies the true door.
- H Run: Paimon says run and the party obeys.

**IF THEN:** If the player frees a leviathan, it opens a shortcut but adds a roar hazard. If the player disables every tower, the next chapter begins with one fewer loop. If the player wakes the wrong cage, use a silhouette chase rather than explicit creature violence.

**Switch:** `PARTY`, with Stone or Walter recommended.

### Level 73 Chapter Thirty-Three What Night Was Like at Home

**Playable script:** Every street returns the heroes to the house. Mara's sweater, an upstairs silhouette, and the broken radio become anchors for a looped neighborhood.

**Rooms and encounters:**

- A First Street: ordinary houses, one health potion, no enemies.
- B School Drainage: shadow children block the route; move by sound.
- C Mara's Mailbox: memory object and false route.
- D Repeated Yard: enemies spawn only after the player recognizes the loop.
- E Broken Radio: Walter repairs the signal while the ship's wheel turns.
- H Impossible Sky: the party reaches the starship route.

**IF THEN:** If the player follows the sweater, reach the true house. If the player follows the silhouette, repeat the street. If the radio is repaired, the ship wheel points to the correct stars.

**Switch:** `PARTY`; Walter playable in the radio room.

### Level 74 Chapter Thirty-Four The Ship Through the Stars

**Playable script:** Aseel's voice warns not to follow the stars. The heroes board a ship that occupies several worlds at once.

**Rooms and encounters:**

- A Star Deck: navigation hazards and sky enemies.
- B Mast Interior: protect the speaking tube.
- C Downward Stars: choose the dangerous route that leads down.
- D Layered Rigging: platform combat and falling sails.
- E Joined Amulet: enemies are drawn toward the rigging.
- H Fall to Katherine's Table: the party drops toward the next book's final chambers.

**IF THEN:** If the player follows Aseel's warning, the route is longer but safer. If the player follows the brightest star, an elite wave arrives. If the amulet is secured, the rigging holds long enough for the party to fall together.

**Switch:** `PARTY`, with Aseel voice-over and Walter as optional lead.

### Level 75 Chapter Thirty-Five What Dinner Was Like with Katherine

**Playable script:** Natalie falls through Katherine's table and the starship overlays the banquet. The level is an elegant combat set piece where objects are invitations and threats.

**Rooms and encounters:**

- A Banquet Table: fall through layered geometry; no damage from the fall.
- B Wine of Stars: collect three glasses as temporary magic wells.
- C Katherine's Guests: duel masked aristocratic echoes.
- D Rigging Hall: cut ship lines while avoiding the table's servants.
- E Dinner Conversation: dialogue and timed parry prompts.
- H Fractured Orb: Aseel sees the party through the glass.

**IF THEN:** If the player accepts a glass, gain magic and a memory hazard. If the player refuses, gain a clean route. If a guest is defeated by a finisher, show a cutaway silhouette and a table setting collapsing rather than gore.

**Switch:** `HERO` Natalie, then `SWITCH` to Aseel's distant orb view.

### Level 76 Chapter Thirty-Six The Map Room

**Playable script:** Aseel calls into a map room, Walter answers from several distances, and the tunnel opens on a bridge over fire. This is the campaign's navigation climax.

**Rooms and encounters:**

- A Map Room: rotate world maps, place hero markers, and choose a bridge.
- B Static Corridor: voices arrive from wrong distances.
- C Map Fold: enemies emerge from drawn roads.
- D Bridge Approach: fire below, ranged pressure above.
- E Invisible Figure: sound-based miniboss and false map markers.
- H Flaming Bridge: open the crossing to Aseel.

**IF THEN:** If the player marks the true route, the bridge is wide enough for the party. If a false map is selected, the bridge narrows. If the player follows the laughter, reveal a hidden item but spawn the unseen figure.

**Switch:** `SWITCH` Aseel through the orb to Walter in the corridor, then back to Aseel.

### Level 77 Chapter Thirty-Seven The Fellowship and Their Decision

**Playable script:** Wayward returns from Scotland with a route-poem and the fellowship decides who will enter the road. Modern Earth remains a meaningful base rather than a disposable backdrop.

**Rooms and encounters:**

- A Airport Arrival: protect Wayward's evidence and avoid hostile watchers.
- B Abbey Archive: search route-poem shelves.
- C Hospital Link: defend Amara's ordinary care from supernatural interference.
- D Fellowship Room: dialogue, map, and character selection.
- E Threshold Foundation: hold the opening while the chosen hero prepares.
- H Road Entry: Wayward steps through with the Father's Sword.

**IF THEN:** If the player saves the route-poem and protects Amara, the final level starts with full party support. If the player prioritizes the relic, the hospital loses power but the road opens faster. If the player refuses to choose, the game keeps the chapter incomplete and returns to the fellowship room.

**Switch:** `PARTY` Wayward/fellowship; final transition selects the player's chosen lead.

### Level 78 Chapter Thirty-Eight Walter and the Priest

**Playable script:** Walter reaches the flaming pool and meets the priest across a bridge that refuses his first step. This chapter is a tense crossing and conversation level; the priest's words remain the active objective while the geometry tests Walter's resolve.

**Rooms and encounters:**

- A Flaming Pool Bridge: place a focus shard on the near ledge, a healing potion halfway across, and a full lamp at Aseel's far ledge. Fire-serpents spawn beneath the bridge and ranged ash-servants spawn from the far wall.
- B Refusing Step: the bridge rejects Walter until the player identifies the correct relation between self and destination.
- C Priest's Ledge: Walter and the priest speak while the bridge geometry changes. Enemy waves spawn only if the player breaks the conversation seal.
- D Three Supports: stabilize three basalt anchors; each anchor opens one safe section of bridge.
- E Far Threshold: defend the priest's ledge while the route to Hell appears.
- H Open Road: the priest's words end with the way open for Wayward.

**IF THEN:** If the player crosses without attacking the bridge's guardians, Walter retains more health. If the player breaks the conversation seal, spawn a pressure wave and shorten the dialogue pause without removing any line. If all three anchors are stabilized, the next level begins with a light bridge.

**Switch:** `HERO` Walter, with the priest as speaker and objective anchor.

### Level 79 Chapter Thirty-Nine The Choice of Walter World-Bender

**Playable script:** Wayward arrives in Hell with the hospital band, Walter chooses whether to use the stone dagger, and the party reaches the threshold where a decision cannot be deferred. This is a split-objective level in which the player may prepare before committing the blood-cost cut.

**Rooms and encounters:**

- A Hell Arrival: place the Father's Sword checkpoint and a Crown fragment in opposite corners so the player must choose a route.
- B Hospital Band Road: Wayward fights through ash-servants while the ordinary band remains visible.
- C Dagger Preparation: Walter must stabilize three relations; recovery items are placed before the cut and none after it until the player commits.
- D Refusal Chamber: optional dialogue and a no-combat decision room.
- E Threshold Approach: enemy doors open in response to every unresolved relation.
- H The Cut: Walter drives the dagger down and the threshold screams.

**IF THEN:** If Walter uses the dagger immediately, he saves time but pays the full blood cost. If he refuses until three relations are stabilized, the cut is safer and the final arena loses a phase. If Wayward carries the Father's Sword through the Hell gate, the party gains a light bridge. If the player chooses to retreat, return to the preparation room with the story incomplete rather than creating a soft lock.

**Switch:** `HERO` Wayward on arrival, then `SWITCH` Walter for the choice and cut.

### Level 80 Chapter Forty The True Face of the Demon

**Playable script:** The final arena reveals Paimon through masks, voices, Peter's body, and the joined amulet. The heroes complete five linked actions: hold, reveal, cut, bind, and remember. The ending returns the party to a world that is not guaranteed safe but is freely chosen.

**Rooms and encounters:**

- A Demon Relation Chamber: spawn relation enemies from doors rather than explicit bodies. The player must identify the active voice.
- B Crown and Amulet Arena: Christian holds the line, Natalie reveals the false relation, Wayward cuts the binding, Aseel protects the circle, and Walter controls the threshold.
- C Voice Labyrinth: switch among available heroes at authored camera seams; each hero's magic school opens a different route.
- D Return Road: the threshold screams, the world opens, and the party moves through a collapsing route.
- E Home Without Guarantee: cinematic ending. Christian and Natalie choose one another freely; the final line remains intact. No combat occurs here.

**IF THEN:** If the player attacks Paimon's manifested body before completing the bind, the demon splits into voices. If the player completes hold, reveal, cut, bind, and remember in the intended sequence, the demon's true face is exposed through sound, shadow, and the reaction of every light rather than graphic transformation. If the player dies, show the match summary and return to the level retry screen. If the player exits the match, show the same summary without awarding completion. If the final arena is cleared, mark level 80 completed, unlock the full replay, and award the campaign ending plus post-campaign challenge modifiers.

**Switch:** `SWITCH` Christian, Natalie, Wayward, Aseel, and Walter at linked-objective seams, then free party control for the final bind. `ENEMY VIEW` is limited to Paimon's remote relation-control beats.

## Expanded chapter-by-chapter scene treatment

The room lists above are the mission skeletons. This treatment fills in the dramatic order so level design, combat, cinematics, and dialogue staging tell the same chapter rather than merely borrowing its nouns. Each numbered chapter below keeps its source chapter as the narrative spine. Combat is added in the spaces between source events—never by replacing a character's defining decision with a boss kill. The dialogue ledger remains authoritative: every scene cue calls for its full matching source passage, even when combat continues under it.

### Book One — scene order and playable beats

**Prologue — The Storm of Worlds.** Open on the tavern's fire, rain, and listening faces. The Bard-prophet's song is the first playable interaction; Thomas's alley approach becomes the first authored character handoff. Build tension through the river, the shutter, and a Storm glimpse, then return to the tavern for the warning and the suspended final image. The player does not fight a disposable wave during the warning.

**01 — A Demon from Our Past.** Stage Christian's routine under Dominion surveillance before the monument work reveals how the regime reshapes memory and public space. Hand off to Natalie's factory shift: pulp rollers, censored pages, a concealed signal, and the Lothen's shriek turn the room into an escape puzzle. Resolve on their separate returns home and the impossible sea-sound, preserving the chapter's uncertain ending.

**02 — Christian's Arrival Through the Fire and the Flames.** Begin with Christian's labor-camp memories and Natalie's free-city dream, then the council testimony and divided crown. Christian arrives through fire in the medieval council—not Barbelo. Wayward protects him, questions him in a smaller chamber and leads him through living London and the widow's cookshop. The added open-country witch hunt follows; only the defeated witch uses a personal seal to Barbelo. Return to Ruth's memorial and Christian's dreamless sleep in a clean bed. See the v0.13.0 implementation/production distinction in [Mission Two expansion](mission-two-expansion.md).

**03 — The Magic of the Storm.** Put Natalie at the helm as the ship crosses a sea whose waves reveal other worlds. The player steadies the vessel, reads the visions, and survives threats that climb from the water; ship handling and combat share one deck layout. The ship's route resolves into a royal welcome and the meeting with Bard-prophet, then ends with the firelit account that brings Christian and Natalie face to face.

**04 — A Reunion in Flesh and Blood.** Start at the public fire the morning after arrival. Keep the recognition scene playable as a slow approach, optional look interactions, and a guarded conversation; memories from the Storm appear as brief overlays, not flashback missions. A small route-defense encounter lets the pair act together without pretending they already trust one another. Close on the later separation of their Storm shores.

**05 — The Haze of Regret.** Bard-prophet walks a market that has been restored while its people have forgotten the cost. The player compares the altered street with memory traces, preserves evidence, and follows the note left by the thief. A pursuit through the council approach supplies combat, but the discovery of the missing amulet and Natalie's remembered incantation—not a victory screen—drives the Crown investigation forward.

**06 — The Prodigal Prince.** Wayward's Dominion-shaped Trenton dream begins as a familiar town under impossible banners. A siren synchronizes the workers; the player disrupts the procession and tests whether the dream can be trusted. The scene then turns inward: Ruth's memory, the shattered Crown, and Wayward's difficult exchange with Natalie and Bard-prophet are staged as a conversation the player must physically remain present for. End with the Crown carried toward Barbelo.

**07 — Entering the Library of Barbelo.** Reveal the Library through the grand door in a long, uninterrupted playable panorama. The party crosses bridges between shelves, solves a door-memory puzzle, and fights threats that spill from damaged books without treating the Library as a generic dungeon. Wayward's alienation grows amid the party's debate; the argument culminates in his departure and Natalie's grief. The final shot gives the empty aisle time to listen.

**08 — Natalie and Christian's Adventure.** Resume beside the fallen books after Wayward has left. Christian and Natalie search separately through rooms that rearrange around fear, then reconnect by following the lamp and each other's physical traces. The speaking-book encounter combines combat with a choice to listen or attack; Ship-wrecked Soul's appearance and the apple remain a disquieting exchange, not a trustworthy reward. End with the fading lamp and separate awakenings in North America.

**09 — A Tale of Two Lords.** Play the contrast between Peter's shadowed throne and the Teacher's table as two authored scene spaces. Peter's sequence is an `ENEMY VIEW` observation of how a room is arranged to hide a ruler; the Teacher's scene asks the player to move among people without coercion. Do not turn the two scenes into a simplistic duel: the level's combat is a short escape from the pressure surrounding the testimony, with the difference between the two forms of authority left intact.

**10 — That Glorious Day of Judgment.** Christian and Natalie enter the shared dream in the cave. Traverse the immense assembly on testimony paths; each island presents a life and a choice to protect a witness while symbolic accusations attack. The apostles approach Christian in sequence, each with their own readable staging and full dialogue cue. When the multitude recedes, return control to the pair in the cave and let their discussion carry the scene into the next journey.

**11 — Christian and Natalie Raise Their Lights.** Navigate the cave using the Sword of Isaiah and portable Lothen as distinct, finite light sources. When a junction darkens, one hero holds the route while the other marks it; the player swaps only at safe anchors. Cut to Christian's waking room and Natalie under factory inspection as parallel playable vignettes. The failed concealment and supervisor's alarm end the chapter on a concrete risk.

**12 — The Journey of Jonah.** Wayward searches the Library and touches a book that opens into Ruth's vision. Build that sequence as an interactive remembered world: the child, the Crown, and the danger of treating her as a tool. Shift to his meeting with Ship-wrecked Soul and let the sea journey play around their conversation, with the player free to inspect the ship but not skip the escalating questions. Preserve Wayward's suspicion and unresolved doubt at the end.

**13 — The Death of a Sacred Heart.** Christian wakes with the Teacher's words and moves through Trenton's hunger and religious coercion. Combat is defensive and brief: clear space for the hungry, protect a vulnerable person, and refuse the pressure to turn charity into punishment. Give the bread-sharing scene its own quiet room and full dialogue; no score timer runs there. Return to the damaged city at the close, with Christian still witnessing rather than claiming to have repaired it.

**14 — The Mirror of the Dark Mother.** Begin with Peter enthroned among followers, then let the mirror turn his private certainty into a sequence of witnessed memories. The player follows visions of Natalie, Wayward, and Bard-prophet; each can be traversed as a short combat vignette with the correct hero's spell vocabulary. The visions should reveal temptation and danger, not grant omniscient spoilers. End in the chamber's silence as Peter's influence feels closer.

**15 — The Flight from the Flames.** Open amid the Library fire. Bard-prophet crosses collapsing galleries, chooses which records can be carried, and fights only to clear paths for survivors; the burning books are not loot. Intercut Wayward's sea conversation with Ship-wrecked Soul as a slower, increasingly uncomfortable sequence. The offer concerning Ruth is framed through Wayward's recognition of its manipulation. Finish on the lightning transit that removes him from the water.

**16 — The Bright Prince's Arrival in Our World.** Wayward lands on wet West Virginia asphalt among stopped cars and must learn a world where traffic, shelter rules, phones, and paperwork are strange but not hostile. Build action from a road hazard and a brief cult pursuit, then let the shelter and soup scene restore scale. The modern-world tutorial stays diegetic; a room listing and Mr. Bell's card are found objects, and the chapter closes without a supernatural answer.

**17 — The Bard-prophet Awakens.** Bard-prophet sleeps beside the Magical Tree and follows its seven-note pattern through a dream route. Play the awakening as a precision traversal where the player must listen and test notes rather than attack every shadow. In parallel, Wayward walks a modern park with Natalie's accusation still unresolved. Preserve both characters' uncertainty; the final handoff points toward the amulet rather than declaring a revelation.

**18 — The Voice Inside the Amulet.** Follow the elderly woman from the unexplained parcel to the mirror and the voice that speaks through the amulet. This is a suspense level, not a combat power fantasy: use room sound, reflected movement, and the player's attempts to protect the child and preserve a refusal. Briefly switch to Peter's remote viewpoint only to show how the threat locates the household. End with the struggle beginning at the scale of a single word.

**19 — The Rising Incense of the Poem.** Alternate Christian's written account, Natalie's page and sparrow encounter, and the memory of Matthias. Each thread is a playable vignette with a distinct verb: record, protect, listen. A light combat set-piece can defend a doorway while a poem is completed, but damage never erases a line. The sparrow's departure leaves Natalie with a mission and a question rather than a new weapon.

**20 — The Mad Quest for the Crown.** Bard-prophet's centuries-long search is shown as a map that spans Cappadocia, old records, and a return to London. Use short time-jump traversals with consistent landmarks and changing architecture; each failed lead costs a resource or reveals a false assumption. The attic above the tavern is the culmination, not just another library room. Close as he steps into the waking city with his notes and the river below.

**21 — The Prince Sings.** Wayward learns the modern road through a long drive west, a flight, and the people he meets along the way. Keep the song event as the playable centerpiece: the player moves through the audience and recognizes that at least one singer is not free to stop. A focused rescue interrupts the performance without silencing it. The call to Father Kobby and the question about Scotland pull the story onward.

**22 — The Tragic End in the Dark.** The elderly woman's household, Peter's remembered childhood, and the neighbor's partial view form a restrained domestic tragedy. Let the player search family photographs and choose where to stand as the amulet's presence tightens. Peter is playable only for a short, disquieting `ENEMY VIEW` passage; control cannot make the harm celebratory or explicit. Use a cutaway, sound, and the neighbor's later memory to carry what the camera must not show.

**23 — The Light of the Lothen.** Natalie endures the factory shift and enters the manufactured peace offered by Ship-wrecked Soul. Make the Lothen's faint gold line a navigational mechanic, with the player deciding which sensations to trust. The false rest is warm and persuasive before its omissions become visible; do not telegraph the trap too early. Natalie wakes with the Lothen in hand and tests the remembered words against what she can verify.

**24 — A Sacred Homily.** Wayward enters Father Kobby's parish by the side door while reporters and frightened neighbors occupy the street. The homily plays in full as the player secures a safe route and protects the congregation from a targeted interruption. Let Wayward and the speaker share a quiet exchange after the threat passes. The boarding-pass note about grief is an interactable close-up, followed by the next ordinary act of shelter work.

**25 — The King of Hell Rises.** Begin with Wayward learning the apartment's ordinary controls; cross-cut to the liturgy that places the Eucharist and his earlier life in one memory. Paimon's rise is then conveyed through coordinated systems—screens, checkpoints, orders, and a shelter under pressure—not through rewarding the player for cruelty. In `ENEMY VIEW`, the player can issue commands or redirect resources but cannot attack civilians. End with Wayward carrying water and making exhausted children laugh.

**26 — The Prodigal Prince Rises.** Wayward enters a London damaged by fire and blocked roads. The route branches through an abandoned train, a burning street, and a shelter perimeter; rescue, navigation, and combat are interwoven. Ship-wrecked Soul's appeal to guilt follows a costly battle and must play without interruption. In parallel, Natalie chooses to travel despite fear. Their two departures form the chapter's emotional resolution.

**27 — The Wisdom of the Bard-prophet.** In Florence, Bard-prophet studies the library, grows old and young across time cuts, and accepts help from Ship-wrecked Soul. Let each return to the same gallery reveal one new detail in the relationship. A final subtle shadow cue contradicts the apparent warmth without erasing the genuine exchange. The chapter should leave players uneasy, not announce a betrayal before the characters can see it.

**28 — What Christian Saw Wide Awake in His Nightmare.** Christian's public-square vision begins with strangers and a wooden platform. The player moves among testimony fragments that cannot be made safe by defeating an enemy. After waking, preserve the conversation with Natalie and the fragile promise they make; then return to the table where Ship-wrecked Soul leaves the frost trace. The clue is available to inspect, but the heroes do not yet understand it.

**29 — The Wayward Prince Sets Out.** Move through a district declared liberated, where broken shop windows and food queues show that the conflict has not ended. Wayward investigates the platform and the people forced to sing, then acts to free the person whose performance is coerced. Fighting clears a route through cultists but cannot substitute for recognizing the coercion. Finish on the held musical note and Wayward's realization that the better world must know the singer as a person.

**30 — The Message of Father Kobby.** Kobby speaks to a thinned congregation while photographs mark the missing. Make the player escort listeners through a church and shelter route as the message continues in spatial audio. Cross-cut Bard-prophet's conversation with Ship-wrecked Soul, where supposed wisdom offers no certainty. Preserve the contrast between courage and certainty; the level ends with Bard-prophet's grief, not a solved riddle.

**31 — The Blessing of the Sparrow.** The sparrow's three notes interrupt Bard-prophet's demand for a grand answer. The player protects the damaged library and helps him guard the central pedestal as hostile figures approach. In modern London, Wayward handles messages and shelter logistics, showing his changed competence through small tasks. Let the two strands meet at the choice to defend a message without claiming ownership of it.

**32 — The Duel in the Library.** Attackers enter without warning; Bard-prophet catches the first blade and fights backward through the remaining windows toward the central pool. Build the duel as a readable escalation: hooked weapons, collapsing shelves, rain and wind, then a final spell that buckles the floor. Do not turn Ship-wrecked Soul's defeat into gore. End on the stunned, brief reprieve and the sense of a wounded body somewhere beyond the Library.

**33 — The Courage of the Bard-prophet.** Bard-prophet awakens bound in the reflective chamber. The room's camera refuses graphic close-ups; the player studies reflections, times the guard's movements, and uses a fallen instrument and key ring to escape. His injured leg changes traversal and makes every fight a choice. Carry the escape through the door and into the continuing storm; keep the distant uncertainty about his fate intact.

**34 — The Sword of the Father.** Wayward travels to Scotland with a small bag and modern documents, then approaches the chamber where the Father's Sword is set. Make the extraction a multi-step traversal and combat defense, with the blade's response shown through light and sound rather than a power explosion. Natalie's Dominion dream intercuts the sword's image in fragments. Her fear changes direction, but does not disappear.

**35 — A New Day for Natalie.** Natalie remembers the field she refused and chooses a next action without receiving a fresh command. Build the chapter around a worker's parable, the Lothen's painful but conscious awakening, and the ordinary labor of helping others. The player may defend the dormitory and carry supplies, but the central achievement is Natalie's deliberate acceptance of responsibility. End by acknowledging the tempting promise still at the edge of thought.

**36 — What Night Was Like in London.** Wayward crosses riot-torn London while cultists and frightened residents occupy the same streets. Keep combat lanes distinct from civilian paths; the player creates openings and escorts people rather than sweeping a city clean. The Father's Sword reacts to the hidden threat, and the phone supplies reports from distant allies. A quiet rooftop or shelter stop gives the chapter's title its human meaning before the next battle.

**37 — Put Not Your Trust in Earthly Armies.** Start with General Harrison overlooking the Utah desert battle, then switch to Wayward and the London refuge. The player protects retreat corridors and chooses where to spend limited support while the wider war continues beyond the playable edge. The chapter does not declare armies useless; it shows the limits of treating force as salvation. Resolve with a retreat that saves lives and messages arriving from the shelter network.

**38 — Natalie's Prayer.** Natalie wakes afraid for Wayward and prays in a small, quiet space. Keep the prayer uninterrupted; the player may look, breathe, and choose a remembered text without a timer or enemy interrupt. Afterward, the Lothen's light becomes an actionable signal. A brief stealth traversal takes her to the western line, where a pebble and blue fire redirect Wayward without taking his choice from him.

**39 — The Plan of the Prince.** Wayward studies the ritual lattice while Peter's servants close the circle. Turn the plan into a synchronized raid: inspect the unfinished western line, assign companions to separate anchors, and hold the approach while the ritual changes. A failure alters pressure but never removes the route. The Lothen signal lets the characters coordinate; conclude at Stonehenge with the forces withdrawn, not destroyed.

**40 — The End of All Innocence.** Natalie returns to the magical ship and confronts Ship-wrecked Soul, whose face can no longer contain the voice behind it. Let the player first try to navigate away, then defend the wheel and crew as the sea walls rise. The amulet's fall, Natalie's pursuit, and her capture are staged in one continuous sequence with a controlled cutaway. End at the iron closure and the voice from the amulet; do not falsely present this as the end of the larger conflict.

### Book Two — scene order and playable beats

**Book Two Prologue — The Dark Lord Paimon and His Apostles.** Open in the apostle chamber, where Paimon tests how his followers understand power. The player observes the ritual through Paimon's limited view, then cuts to the distant vigil and a resistance scout protecting a small flame. Build the first combat around concealment and escape. End on Paimon's order and the candle's surviving light, setting up the crowned Peter and the Eternal City's parallel response.

**41 — The Dreadful King Crowned.** Follow Caiaphas through reports, ceremony preparations, and the damage hidden beneath official language. Cross-cut Peter's coronation with Mara watching a young face beneath the crown. A short playable district crisis lets the player redirect a message or help evacuate a street as the western measuring stone cracks. The final image returns to Caiaphas and the casualty sheet; his omissions remain morally ambiguous, not a clean rebellion.

**42 — A Vigil in the Eternal City.** Move from the Brazilian rainforest at dusk to the city's warded approach. The dark candle and the children's pull toward the river turn the vigil into a rescue-and-defense mission. Aseel holds the front while Kayfa records what has been lost and prepares two possible maps. The final choice opens one guarded path; preserve the three memories in the register as the chapter's cost.

**43 — A Celebration of Victory.** Let London's survivors celebrate before the danger returns. The player walks among food, music, and stories, then investigates the black mirror and its irregular pulse. When the street attack begins, protect the crowd and carry the celebration's fragile objects through cover. The party's song resumes over rubble; the chapter closes on hard-won ordinary joy, not a claim that the war is finished.

**44 — The Fall of Natalie.** Natalie battles crown-shaped lightning on the ship as water climbs beside the hull. The player keeps the wheel and crew moving through deck, hold, and mast routes; Paimon's voice uses the ship's familiar spaces against her. During the struggle, the amulet strikes the deck and slides toward the hatch. The capture is a fast, non-graphic sequence ending with iron around her wrists and the voice beneath her shirt.

**45 — Natalie in the Eternal City.** Start in the rain-scented prison with bread, not a combat tutorial. Natalie learns the cell's routines, meets Saira, and tests how much the city can risk to help her. A stealth route through lime corridors leads into Aseel's guarded network. Let the escape be a team operation with alarms and controlled skirmishes; end at the threshold as the amulet points deeper into the city.

**46 — Christian in His Forced Delusion.** Christian wakes beneath clean sheets with the mark of an IV and an uncertain account of how he arrived. The hospital and the cavern overlap through repeated objects and scents. The player tests the memory against evidence while a forced comforting voice tries to make one explanation inevitable. Let Christian acknowledge harm without surrendering his capacity to choose; end on the handwritten diagram and the missing interval.

**47 — A Walk Through the City.** Natalie, Aseel, Saira, and Kayfa traverse the rainy Eternal City while the sigil and ward instrument redirect them. The player reads the city, avoids sealed streets, and helps Kayfa test which paths are real. Combat arrives when a false route closes around them; the gray flowers begin to regain color as the group resists the fold. The new map on Natalie's amulet points west.

**48 — Aseel and Kayfa.** Stage the sixteen representatives' debate as an interactive council scene where the player can inspect evidence but cannot vote away the danger. Aseel and Kayfa then repair the failing ward together. When the counterfeit crown appears in the rain, defend the boundary without pretending the figure is Peter in person. The fold pulls Aseel toward the stone passage; Natalie enters alone and hears the instruction to let Christian test her.

**49 — A Dream of Our World.** Begin with Christian and Natalie's ordinary beach memory: the gull, the stolen food, and their teasing establish a real relationship before the hospital returns. The player searches the remembered room for a path that is not a projection. At the hospital, the nurse's professional concern provides a human counterweight to the supernatural scene. End as the hospital folds to white light above the cavern and Christian doubts what he saved.

**50 — Christian's Weakness.** Christian and the party move through wet limestone and the smell of burned oranges. The player distinguishes real clues from Paimon's echo while a false voice mimics Christian's own. Aseel's map is useful but not infallible; the trap exposes both Christian's fear and Aseel's mistaken confidence. Resolve with the group revising its approach together rather than naming one character the sole source of truth.

**51 — The Stalker in the Night.** The pilgrim station appears safe until wet footprints, a single door, and the recurring stalker reveal the pursuit. Use a stealth-to-combat structure through volcanic halls, with the player protecting the injured and reading names worn into stone. Natalie faces the temptation to answer fear with a grand vow; the player can resist the stalker's bait and escape without a victory speech. End in flight before the shape can be identified.

**52 — Natalie's Resistance.** The rain climbs Barbelo's channels as Natalie and Aseel pursue the threshold. Aseel's injury makes the route a companion-protection mission; Natalie uses the Lothen and the environment to reveal safe stone. Ship-wrecked Soul's assault is a sharp boss encounter ending in his collision with the wall and dropped knife, not a gore beat. The London 1992 page opens the next world.

**53 — The Rise of the World-Bender.** Walter's life begins through the Number 8 bus timetable and the repeated, precise predictions around Bethnal Green Road. Make the opening an exploration puzzle in which knowledge is powerful but not yet trustworthy. When the delivery bracket turns an ordinary moment dangerous, protect people without treating the future as permission to control them. Walter's first contact with the stone is a world-fold set-piece that ends with the word “refuse” still his.

**54 — Walter's Mad Quest for Knowledge.** Walter negotiates with Father Michael over a page that is not a promise, teacher, or friend. The player explores the room under supervision, then chooses when to close the book and leave. The consequence is not a combat reward: the page's prediction unsettles Walter because the priest is not lying. A later incursion into the suspended chamber gives the level its action climax; end with the music box continuing in the dark.

**55 — The Flight Through the Library.** The damaged book releases the group after six minutes, but Walter's experience has lasted far longer. Run through the Library's joined timelines: Natalie counts the missing time, Walter navigates the cold, and Peter's vision expands over kneeling prisoners. The player alternates between escape combat and hiding evidence in the book's seams. The incomplete route escapes with the heroes—and Paimon learns enough to follow.

**56 — The Music Box.** Aseel opens a threshold beneath a city divided over her. The operation folds rainforest, battlefield, and Walter's suspended room together. Play a rescue through shifting geography: Aseel opens a way, Walter wakes and takes the dagger, and Natalie calls to him across a closing seam. The surviving war machines converge on the empty center. End on Paimon's near-triumphant laugh passing through the collapse.

**57 — The House of Horrors.** Christian wakes to the breakfast smell he imagined in the labor camp. Search the house for ordinary signs of welcome, then find the photograph, the child's drawing, and the yellow windows without doors. The apparent refuge turns into a looping combat space only after the player understands what is missing. Caiaphas's thread briefly shows an interruption he cannot explain. Close with Peter's one resisting finger moving against the throne.

**58 — Ship-wrecked Soul Confronts the World-Bender.** Walter sits in the white room with the straight-backed chair, white table, and no visible door. The encounter is a psychological duel built from choices, false exits, and controlled damage; Ship-wrecked Soul's sympathetic face remains distinct from the thrones beneath it. Walter recognizes the danger without accepting its framing. His escape with the music box leaves a trail of blood that lights rooms below, shown with restrained imagery.

**59 — The Fellowship of Friends Deliberates.** Wayward distrusts the Victorian drawing room and its coercive furniture. Let the team argue over the route and the risk to Amara; the player can inspect maps and clocks while each person makes a case. An old black instrument supplies the signal that breaks the stalemate. Then the whole fellowship runs into London carrying half a map, four clock intervals, and a road remembered by a sword.

**60 — The Voice in the Dark.** Aseel moves through a corridor with identical doors seven paces apart. Her orb cannot supply certainty; use sound, names, and the player's memory of the Great Lothen's maintenance room to orient the route. Ambushes appear behind doors but can be avoided or fought. Aseel names the dead she knows and admits what she does not. End when each door acquires the maintenance chamber's latch.

**61 — Dreams and Memory.** The group follows blood through the House as memories overlap and the route twists. Keep memory interactions playable: a character may approach or leave a memory, but cannot forcibly rewrite another person's choice. The player follows a survivor toward the fire because it is the first danger that does not pretend to be safe. End with the party running together, carrying both a wound and a clearer account of the threat.

**62 — The Resolve of the Fellowship.** At the demolished Saint Aldwyn's, Wayward's group turns an absent church into a temporary refuge. The raven steals a strip of the route; defend the crypt while companions fortify separate entrances. The fight establishes that the King can learn from what the fellowship reveals. End as the other half of the road leaves with the raven and the heroes begin preparing for pursuit.

**63 — The Battle in the Forest.** Christian and Natalie pass the same burning oak for the third time. The loop is a navigable combat puzzle: each return changes the flame, enemy position, and the evidence that the host is also the gate. Paimon's argument plays across the forest while the player protects the party and searches for the exit condition. They escape without the sword; the axe-creature carries it deeper into the House.

**64 — The Path of the Stone.** Stone leads across unfinished places: a suspended office, church reeds, and dunes that have not decided what they are. The player tests offered roads against three real flagstones and protects the group from marching shapes. Stone's lamp reveals that a way home can be real without being permanent. End at his red ordinary door and the hook beside it.

**65 — Tales Told by a Stone.** Gather the fellowship around the sixth chair and Stone's hanging blue lamp. The story-circle is a low-combat refuge where players can move, help with the kettle, and choose whose recollection to hear first; every account remains available. The conversation explains the danger of the stone without turning it into a simple cursed-item fetch quest. Leave with an explicit plan to retain it temporarily and openly.

**66 — Whispering of an Eternal City.** The road begins only when Natalie names its destination. Traverse wet grass and low trees as a false city overlays the route. When the reflection frame attacks, dodge across the real ground rather than striking glass blindly. The ambush ends with a counterfeit-crowned figure behind Kayfa in the eastern window, drawing the group toward the Castle.

**67 — The Castle of Horrors.** Seven doors occupy the entrance hall, but none is the entrance. The player tests doors, listens to the sharpening blade, and finds that some apparent choices need only partial consent. Combat rooms reuse familiar spaces with one wrong detail each. The strongest relic opens the armor gallery but increases pressure. End when the heroes hear Ship-wrecked Soul finish sharpening; escape remains possible without engaging in explicit violence.

**68 — The Lament of the Heroes.** The party enters a painted garden whose birds vanish against cracks in the sky. Carry the Book of Beginnings through a sequence of personal laments while the painted world peels away. Each hero can be comforted before the player advances; ignoring a lament changes support, not the story's truth. Paimon argues from the book's podium; the heroes reject his offered account and run as the sky burns down.

**69 — Katherine's Wager.** The feast begins before guests arrive. Navigate its Egyptian palace, banquet hall, and mirror rooms while Katherine turns every offer into a test of consent. Aseel refuses the frame of the wager; the player may accept a temporary boon but must see its cost. The table falls through reality into the furnace, with Walter reaching for the golden apple as it rolls past.

**70 — The Furnace Above the Heroes.** The party falls beside an inverted river of lava. Use air-control, handholds, and linked rescues to orient the group in a vertical set-piece. Natalie guides the wheel while companions catch one another; enemy attacks are brief and readable against the fall. Caiaphas changes one word on an order tablet, sending servants in sequence rather than together. The chapter closes on the cost of that small alteration.

**71 — The Serpent's Slumber.** Enter the plum-sized world inside the instrument and rotate its three copper rings around blue cloud and green continents. A needle or misplaced table can fold the party to another island. Natalie uses the vial marked for voluntary pain against the shell, awakening the face within. The leviathan swallows Paimon's manifested body, but his laugh continues from the joined amulet.

**72 — A New Reality.** The house door opens onto cages containing sleeping leviathans. The player traverses the cavern, chooses which locks to release, and disables copper towers without waking every creature. Each freed life offers a shortcut and adds a new roar hazard. The escape returns the party to a house whose windows all display Peter's face; the new reality is hostile and visibly constructed.

**73 — What Night Was Like at Home.** The party runs through repeating yards, fences, and a school drainage channel until Mara's green sweater and the upstairs silhouette reappear. The player must distinguish the real house from the looping street by repairing the radio and following the route it gives, not chasing the child-shaped decoy. Christian and Natalie speak the remembered Trisagion without using it to command the memory. Walter falls beside the radio with the dagger.

**74 — The Ship Through the Stars.** Board the starship as Aseel warns that the stars lead down. The player navigates rigging and deck while the ship overlaps several worlds; following the brightest star summons an elite wave, while the safer route takes longer. Secure the amulet and keep the party together through the fall. It remains caught high in shattered rigging, ringing Paimon's servants toward a ship between worlds.

**75 — What Dinner Was Like with Katherine.** Natalie falls through the banquet table as the starship overlays Katherine's room. Objects function as invitations and combat hazards; the player can refuse a glass or accept it and face its memory cost. Aseel sees a different party through the cracked surface, carrying the pale lamp without the amulet. End on that glimpse as a route clue, not an explanation that spoils later choices.

**76 — The Map Room.** Aseel calls through glass while servants climb the stairs. She and the distant party assemble a road from layered maps, fractured reflections, and remembered routes. Katherine's reflection briefly turns against Paimon, confirming that refusal remains possible. The level's final puzzle maps a bridge over fire; Walter drives the fractured dagger into the red light, and a matching wound opens along his forearm.

**77 — The Fellowship and Their Decision.** Wayward returns from Scotland with no relic and a hospital calling his name. In London, the fellowship weighs Amara's care against the route into danger. The player may prepare allies and protect the threshold but cannot turn Amara into a resource token. Simon, Dale, and the others hold the passage while Wayward enters; the seam closes to a scar behind him.

**78 — Walter and the Priest.** Walter crosses the narrow bridge above the flaming pool, where each road ends against his boot. The church memory appears on the other side; his younger self and the apple wait inside it while Christian and Natalie remain outside. The player crosses by confronting rather than erasing the memory. Walter refuses the false choice between guilt and innocence, then reaches Aseel's ledge as shadows turn toward the bridge.

**79 — The Choice of Walter World-Bender.** Wayward enters Hell wearing the hospital band. Walter prepares the cut while the others secure the ward, the medicine cart, and the route behind them. The player may stabilize three relationships before Walter uses the dagger; doing so makes the cut safer but cannot remove its cost. When Walter gives the signal, the heroes run because they choose the road. The wound reveals a boundary beneath Paimon's apparent skin.

**80 — The True Face of the Demon.** Begin at the joined threshold where Saint Aldwyn's, the Eternal City, and the roads through Hell meet. The final encounter is five linked verbs—hold, reveal, cut, bind, remember—not a damage race. Peter's body, the amulet, and the Scourge each expose a relation Paimon has tried to make inevitable. Walter's disappearance and the final freely chosen relationship remain unresolved in the precise ways the book leaves them; the ending offers safety for now, not a claim that every world is healed.

## Full scripted set-pieces

These sequences are the campaign's cinematic anchors. “SCRIPT CUE” means play the complete, ordered source passage from `campaign-dialogue-ledger.md` at the indicated beat. Dialogue is not summarized in the shipped script; the cue exists here to let production plan blocking and player control without duplicating the manuscript text in this outline. The camera should return control at each stated action seam, and every sequence must remain skippable after its first viewing.

### Tavern opening — Prologue, beats P0–P6

1. **Rain establishes the room.** Black screen carries rain, a door latch, and the tavern fire. Fade to a wide view of the medieval common room. The player has control as Bard-prophet; the only prompt is to approach the lute. No title splash interrupts the scene, and no hero-select UI appears.
2. **The song gathers witnesses.** The player performs a short, forgiving interaction on the lute. Each successful phrase draws one listener closer; a missed note does not fail the scene. Deliver the first source narration and dialogue as the room's attention changes. Optional interactions reveal the shutter, river-facing window, and a listener who recognizes the song.
3. **Thomas enters the rain.** The door opens on a cold gust. Hold the camera on the alley beyond the player's shoulder, then transfer control to Thomas only after the objective and role are clear. He follows the rain-marked street past the river steps; the player can inspect a Storm reflection but cannot change the fact of his approach.
4. **The warning returns to the tavern.** At the alley's threshold, lightning reveals the crossing worlds. Cut back to Bard-prophet in the same camera position from beat two. Play the full warning passage. Shutters strain, flames lean toward the river, and three momentary door-shapes form in the rain. They are visual foreshadowing, not enemies to farm.
5. **Suspended note.** The player may take one step toward the door. Sound falls away; the lute string continues to vibrate after the hand leaves it. End on the source's final image and title card. The next playable mission starts only after this transition; it does not replace or skip the tavern.

### Dominion work and the first Storm — Level 01, beats 1A–1H

1. **Work detail.** Spawn Christian among the Ontario laborers at shift change. A short traversal teaches attack, dodge, and interact using carts and tools as environmental objects. Supervisors patrol elevated lanes; the player can avoid them or interrupt a strike without turning workers into targets. Play the chapter's camp description and Christian's memory over these tasks.
2. **Monument scaffold.** The route opens onto the public monument under construction. Tomas carries the heavier load if the player refuses the unnecessary strike. Enforcers descend when a cart blocks the lane; the goal is to clear the scaffold and protect workers, not defeat the Dominion in one encounter. The monument remains standing at the scene's end.
3. **Natalie's shift.** Match-cut the rhythmic cart wheel to the pulp rollers. Switch at the camera seam to Natalie, whose task is to recover pages from the belt without exposing the hidden material. Inspecting the red-sigil inspection station reveals patrol timing. A jam creates the escape window; combat starts only after the Lothen sounds.
4. **Separate exits.** Christian returns to his room; Natalie leaves by a different route. The player gathers one page bundle or poem scrap, but no collectible can erase the source conversation. Each character hears the same distant surf from a different room. Close both scenes on the wave sound, then dissolve into the shared dream sea.
5. **Dream image.** Control alternates once between Christian and Natalie on separate, parallel strips of shore. Faceless silhouettes approach only as the Storm's threat becomes legible. The pair can fight or hold the Lothen light to make the shapes retreat. End with the fragments the books actually establish, not a fabricated boss or premature reunion.

### Library fire and the divided party — Levels 07–08 and 15

1. **Threshold reveal.** Four heroes approach the grand door together. The scale reveal is playable; the camera cranes only while control is paused at the door. When the Library opens, resume movement immediately and let the party choose between a broad stair, a shelf bridge, and a lower archive route. Each reaches the same first sanctuary.
2. **The argument.** Stage Wayward's departure as a complete conversation in the room it belongs to. The player can turn toward each speaker but cannot interrupt a source line with attacks. When Wayward leaves, track his footsteps until they vanish; return to Natalie only after the space is empty. Level 08 begins from that emotional remainder.
3. **Lost route.** Christian and Natalie follow the lamp through rearranging shelves. A book falls and seals the return route; optional reading changes the next room's enemy type, not the truth of the chapter. The speaking-book encounter offers listen/defend/strike responses. Ship-wrecked Soul's apple is a physical object, but the camera keeps the heroes' uncertainty visible.
4. **Fire takes the stacks.** For Level 15, begin with Bard-prophet already running. Fire advances as a readable front with safe lanes, collapsing bridges, and survivors calling from side galleries. The player can rescue people or carry selected records, never both everywhere. Each loss is registered by a visual shelf-marker rather than a gore image. The escape routes converge on the threshold out.
5. **Two departures.** Between collapsing stacks, intercut Wayward's sea conversation and the fire escape only at pauses in the action. The offer concerning Ruth is played in full; show the gap between what is said and what Wayward imagines. The sea catches rather than kills him. Lightning carries him away as Bard-prophet's fire route closes, separating the two threads cleanly.

### The elderly woman, Peter, and the cost of coercion — Levels 18 and 22

1. **Parcel and mirror.** Establish the elderly woman's ordinary room, family photographs, and the unopened space around the parcel. The player examines the wrapping and mirror before the voice begins. Use directional audio; no creature jumps at the camera. When the amulet answers, keep control but limit combat input so the player can decide whether to approach, withdraw, or protect the child's space.
2. **Refusal.** The source's refusal is the action beat. The player holds the interaction while pressure builds in the room's reflections. Paimon's voice answers; a light fails, then another. Do not transform the refusal into a damage check or require the player to repeat it. The word remains hers even if the player has not found every clue.
3. **Peter's passage.** In the later chapter, give Peter a brief `ENEMY VIEW` through the house. He can move toward a door, look at a photograph, or pause; he cannot attack or score points. The scene's danger is carried by framing and sound. On the final approach, cut to a still image or silhouette before the act, then let the neighbor's view and the altered room carry the aftermath.
4. **Aftermath and memory.** Return control to the witness outside the house. The player gathers a photograph or records what was heard. If the player finds the family treehouse image, Peter hesitates in the following cinematic, but the chapter's outcome is not reversed. Exit on the neighbor remembering a polite boy and the thunder without rain.

### Walter's rise and the music box — Levels 53–58

1. **Timetable.** Start in London, 1992. Walter can observe the bus stop and predict each arrival. Show the prediction as a pencil-marked route, not a clairvoyant HUD. The player tests one prediction against the street; when an ordinary delivery becomes dangerous, act to protect the people nearby.
2. **The stone answers.** The world folds sideways into the shop wall. Use one sharp, non-graphic impact, then let the player regain control among displaced objects and an impossible doorway. Walter remains suspicious of everyone who offers an explanation. His first power demonstration should solve an escape problem at personal cost, not reward curiosity with a new weapon.
3. **Page and priest.** In Level 54, the supervised page-reading is a quiet interaction with Father Michael nearby. The player can stop reading at any time. The page's prediction and the priest's truthful answer create the conflict; combat begins only when the suspended chamber intrudes. Walter reaches the music box but does not yet understand its use.
4. **Six minutes.** Level 55 opens with the damaged book releasing the party. Aseel counts six minutes while Walter remembers a much longer ordeal. Run the flight through shelves, memory spaces, and the widening Peter vision. During a safe alcove, let the player choose which evidence to hide. Paimon's partial discovery follows as a cost of the escape.
5. **Threshold collision.** In Level 56, Aseel opens the threshold; each activation joins two rooms and transfers one hazard. The player rotates between Aseel's route work, Natalie's defense, and Walter's recovery only at clear camera seams. Walter takes the dagger, lands badly, then moves under player control toward the exit. Natalie calls his name as the threshold closes; preserve that call through the impact.
6. **Confrontation in white.** Level 58 gives Walter and Ship-wrecked Soul a duel without a conventional health bar. Each phase presents a false account, a false exit, and one physical clue. The player survives by rejecting the offered frame and using the music box to orient the room. On escape, lights come on below as blood falls; use red reflected light, not bodily detail.

### Forest loop, the feast, and the fall — Levels 63 and 69–71

1. **Third tree.** In the forest, the first two returns establish the loop; only on the third does the player see how the burning oak changes. The axe-creature's route is audible through the trees. Search for the gate condition while protecting Christian and Natalie; damaging the tree merely adds smoke. Paimon's argument and the enemy wave peak together, then the trail turns toward the stolen sword.
2. **Feast begins early.** Katherine's banquet is already underway before a guest arrives. The player explores the Egyptian palace as servants arrange a table that grows without a visible end. Every offered seat, glass, and route has a readable cost. `SCRIPT CUE` plays Katherine's full wager and the party's answers; do not cut dialogue to make room for combat.
3. **The table falls.** The table drops through the room. Control transfers to free fall with Natalie calling the route, Walter reaching for the apple, and Aseel holding on to the others. Use timed handholds and companion assists. The apple is visible and can be caught, but failure does not kill the player or erase the chapter. The camera tracks the inverted lava river until the group catches a ledge.
4. **Caiaphas changes one word.** Cut away from the party only after the ledge is secure. In the outer corridor, Caiaphas edits the order tablet. Make the action small: one word is removed, another written, and the servants are sent in sequence. The consequence is a less catastrophic next encounter, not a morality meter declaring him redeemed.
5. **The instrument world.** In the next chapter, the party enters the tiny world, rotates copper rings, and follows the leviathan through linked islands. The voluntary-pain vial is used to awaken the face in the shell. Paimon's body is taken by the leviathan; his continuing laugh establishes that the threat persists through the amulet.

### The final three decisions — Levels 78–80

1. **Walter at the bridge.** Place the narrow bridge over the flaming pool in a fixed wide shot, then return control as Walter takes the first step. Each segment is a memory or road that ends at his boot. His younger self waits in the church memory beside the apple. Christian and Natalie remain visible but cannot cross for him. The player can listen, approach, or retreat; no timed prompt forces a confession.
2. **The cut.** Wayward enters Hell with the hospital band still on his wrist. Before the cut, the player can secure the medicine cart, stabilize the three relations, and open the route behind the party. Walter states the danger and signals the others. When he uses the dagger, the camera stays on the light and the reactions of the group; show the cost without explicit injury detail.
3. **Reveal and bind.** The final arena has no generic demon-health bar until the player has exposed the boundary beneath the Scourge. First hold the linked positions, then use the Lothen and lamp to reveal, then cut the borrowed boundary, then bind the joined amulet, then remember the people Paimon has tried to reduce to roles. Each verb has an enemy counteraction and a recoverable lane. Premature attacks split the voices and reset the current verb, not the whole level.
4. **After the face.** Paimon's true face is communicated through shadow, disrupted sound, the response of light, and each character's recognition—not grotesque transformation. Walter's disappearance remains a cost, not a collectible rescue. The survivors reach a temporarily safe place. The last exchange plays in full, retaining the book's freely chosen relationship and its uncertainty about the world's future. Only then show completion and the match summary.

## Replay, menu, and campaign flow

The Campaign menu has three layers:

1. `Campaign`: shows Book One and Book Two, completion state, recommended hero, score, and story recap.
2. `Chapter Select`: displays the 80 levels in two book columns. Locked chapters show their number and title but cannot be launched. Completed chapters can be replayed.
3. `Level Briefing`: shows objectives, available heroes, companion slots, collected lore, difficulty, and a Start button.

If the player presses Back during a level, the pause menu contains Resume, Settings, Codex, Exit Match, and Quit to Archive. Exit Match ends the current attempt and opens the final summary. Quit to Archive abandons the attempt immediately and never shows the match summary.

## Failure and branch policy

The story is not rewritten around a game-over. Branches change room pressure, optional dialogue, rewards, codex records, shortcuts, companion barks, and score. They do not remove the book's essential events or dialogue. A player can always complete the main chapter by fighting, rescuing, reading, or retreating through a valid route.

```text
IF an optional objective succeeds
THEN award its reward, record its dialogue consequence, and keep the main route open.
ELSE record the miss, use the authored fallback line, and continue without a soft lock.

IF a player chooses a morally harmful action that the story does not endorse
THEN show consequence, remove the reward that would glorify it, and use the next authored route.

IF an enemy-view sequence would require the player to perform gratuitous cruelty
THEN convert the action to a positioning, command, intimidation, or observation mechanic and present the harm through restrained sound and aftermath.
```

## Implementation handoff checklist

- Import the 80 chapter records and the dialogue ledger as script data.
- Add a campaign level registry with sequential unlock flags and replay metadata.
- Reuse the current hero IDs, magic schools, profile save keys, and shared progression.
- Add campaign-only room graphs, checkpoints, enemy compositions, boss rules, and scripted transitions without altering Horde Mode's endless loop.
- Add a story scene runner that supports voiced lines, subtitles, illustrated stills, camera anchors, sound-only transitions, and skippable first-view cinematics.
- Add character-switch seams and enemy-view HUD treatment.
- Add a campaign summary that reports chapter completion, kills, optional objectives, lore, Valor, time, damage, and newly unlocked levels.
- License every external sound, image, and music asset before it ships.
- Test every `IF THEN` branch for completion, retry, death, Exit Match, replay, and save/load.

