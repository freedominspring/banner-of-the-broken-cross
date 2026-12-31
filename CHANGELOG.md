# Banner of the Broken Cross — Release History

## [0.33.15] - 2026-12-31

- Follow each hero’s melee, ranged, magic, other and total kills on filling meters before assigning points in Horde and Campaign. The bars share a scale so players can compare contributions. Skip the tally with one press or use reduced motion. Skipping never changes the payout.
- Learn one new three-hit finisher per hero. Open Character → Combat Moves at hero level 5, spend two Pilgrim Marks, then equip the move. The last hit costs eight stamina. Try the sequence free in Training.
- See Horde and Campaign Silver for the active character, Gold for the profile and Valor for the current run. Identify the source purse before exchanging Silver. Review fees, proceeds and equipped gear before a market sale.
- Keep each co-op menu tied to the correct player. Navigate filters, long lists, tabs and disabled rows with a controller. Return from an item action to the grid. Use touch controls on short screens and read names alongside the painted gear and ability icons.
- Restore a reversible purchase or sale if saving fails. Keep Mission Two hunt rewards in Campaign and prevent duplicate credit on replay. Preserve original data when repairing missing gear labels, invalid rarities and unusable bonuses in older saves.
- Add sound effects for inventory pages, loot, currency, purchases, finishers and the rising kill tally. Existing volume controls apply.
- Checked the shared game with TypeScript, focused gameplay and browser tests, sprite and voice validation, and Android unit tests. Physical Android and Windows controller playthroughs remain outstanding. Export your profile before updating.

## [0.33.14] - 2026-12-30

- Windows and Android prepare opening Horde routes, likely enemy textures and the voice index during loading. Prepare small enemy sheets between waves when a frame has time to spare. Reuse sprite layers, spatial buckets and pursuit routes while barricades remain closed, and reduce repeated HUD and weapon checks.
- Fix a pathfinding stall caused by rounding the same route cost differently during comparison and storage. Reuse the field while the player stays in one cell and rebuild when doors, stairs or barricades change. Skip redundant checks for enemies already in striking range.
- Keep Continue available after legacy demo endings and grant permanent chapter Gold only on full extraction. Restore player commands and floor state after an interrupted split-screen step. Limit the campaign companion wheel to its five supported orders.
- Batch combat rewards once per affected profile each tick. Keep permanent payout protection while compacting older run details. Save campaign completion, checkpoint removal and rewards together.
- Keep progress available for retry or export when saving fails. Export a complete profile to text and review a file before importing. Keep the Codex personal to each profile and leave training discoveries out of saves.
- Load required artwork before consuming belt supplies or contracts. Fix intercepted arrows dealing damage, late hits after the Ash Witch falls, and cancelled reinforcements returning after a reload.
- Refresh both players’ controls after a reset and restore the previous sprite resolution if a change fails. Native Windows scrolling follows the mouse at display scale.
- Add a public contributor guide, a focused test command for clean clones and platform build notes. Development and test servers leave production model output alone.

## [0.33.13] - 2026-12-30

- Prepare Windows and Android for public distribution. Remove private metadata from portraits and voice records while preserving the artwork and all 816 voice lines.

## [0.33.12] - 2026-12-10

- Restore the original v0.14.0 animated Leviathan models in both Mission 1 Storm visions. The three serpents keep their original positions, scale, and rising motion.
- Use the same serpent mesh, materials, and skeletal animation on Windows and Android. The swimmers and the Horde serpent-mask enemy still use their existing sprites.

## [0.33.11] - 2026-12-09

- Lower 3D resolution temporarily when combat frames stay slow and recover the selected resolution between fights. Adaptive combat resolution can be turned off in Graphics. HUD and menu resolution remain fixed.
- Reduce crowd navigation work in Horde by testing route clearance without resolving a collision at each sample. Enemy routes, collision response, attack timing, and wave sizes follow the same rules.
- Submit more visible enemy bodies and equipment in each graphics draw while preserving their draw order. Reuse character-facing work and attachment groups across split-screen cameras.
- Reduce repeated pixel work on opaque character sprites. Preserve texture filtering, tight atlas edges, and the dither used for character fades and concealment.
- Batch overlapping spells that share an atlas wherever they are adjacent in depth order. Preserve spell visibility, timing, and blend order in both split-screen views.

## [0.33.10] - 2026-12-06

- Put Character Inventory directly below Resume in Pause and show the controller route in the Archive.
- Show controller focus when inventory opens. Navigate partial rows without skipping items. Confirm a tile to enter its actions, then use Back to return to the tile. Back from an inventory opened through Pause returns to Pause.
- Change inventory categories and sorting in either direction. Use shoulders to switch tabs and triggers to turn inventory pages.
- Keep directional repeat consistent across refresh rates and give one direction priority per input poll. Keep a disconnected Player 2's inventory private and return control to the host's Pause menu.
- Generate the Android launcher artwork from the Windows desktop icon.
- Keep the Campaign dialogue volume adjustments and restore the build check for the recorded voice catalog.

## [0.33.9] - 2026-12-06

- Raise quiet recordings using their verified signal measurements and available peak headroom.
- Keep required Campaign dialogue clear in wide shots and lower music, ambience, and effects while it plays.
- Keep spatial barks, pause and resume, and the saved Voice and Master settings working.
- Includes the save, input, performance, Run Valor, and source-delivery fixes from v0.33.7 and v0.33.8.

## [0.33.8] - 2026-12-06

- Ship the save, input, Run Valor, frame-rate and source-bundling updates listed under v0.33.7.
- Correct the release tooling types so the full source build can verify the ZIP and portable download names.

## [0.33.7] - 2026-12-06

- Prevent autosaves from overwriting a slot now owned by a different profile. Restore interrupted saves from the authoritative slot data.
- Import a profile in the Archive with an explicit destination and a replacement review. Keep a recovery export and reject duplicate profiles before writing.
- Adjust Settings with touch, keyboard, or a controller. Cancel rebinding with Escape, Controller Start, or the on-screen button. Disconnecting a controller also cancels recording.
- Count all three developed Campaign missions in the profile. Give Run Valor a larger, clearer readout in Horde.
- Load menu sounds first and warm gameplay sounds in the background in small batches. Reuse the Campaign arena mesh across frames during animated scenes and avoid redundant enemy scans during drawing.
- Make native Windows mouse capture check window focus and capture success. Combine adjacent raw mouse deltas before sending them to the game.
- Include and validate complete matching Windows and Android source in the itch.io delivery ZIP.

## [0.33.6] - 2026-12-05

- Click the game to capture the mouse. Look around while walking or fighting in the Archive, Horde and Campaign. Mouse sensitivity and inversion apply in third-person free look. Firearms keep their first-person view and aiming controls.
- Pause, inventory, profile and Archive stations release the cursor. Clicking the game after closing the menu captures it again.
- The browser captures the pointer before requesting fullscreen on the first play click. Right-stick camera control remains available, including in local split-screen.

## [0.33.5] - 2026-12-04

- Build Windows and Android from the same source version, carrying forward the Horde content and camera and control fixes from the 0.33.x updates.
- Android uses a new signing identity and a separate install. Earlier Android installs and their saves remain in place. Use BARBELO1 export/import to move a profile to the new app.
- Android packaging verifies the signed application's ID, version and launch activity before staging the APK. Windows and Android candidates record their own verification results.

## [0.33.4] - 2026-12-02

- Android touch look defaults to normal on both axes, including existing touch settings without an explicit inversion preference. The LOOK stick and swipe look use the same direction settings in third person and while aiming.
- Settings → Touch offers separate horizontal and vertical inversion switches. Touch choices are saved independently of mouse and controller settings, and camera inversion does not change radial-menu gestures. The Controls tab exposes both mouse and controller axes.

## [0.33.3] - 2026-12-02

- Ships the Android dual-stick camera and touch layout from v0.33.2, which was tagged for testing and held from release.
- Compact Horde offers can move along the top or bottom edge to clear touch controls and the currency HUD. When there is room for only a narrow strip, the offer still shows the exact Valor price at full size. Purchase prompts clear during aiming and stay out of the central play area.

## [0.33.2] - 2026-12-02

- Android restores independent movement and camera sticks. Movement uses the current view direction, and rotating the camera no longer depends on which way the character faces. Small thumb movements turn gently, full stick deflection turns quickly, and releasing the stick stops the turn. Swipe look and sensitivity settings remain available.
- Touch aim and first-person firearm look use the same controls. Stowing a firearm keeps the chosen horizontal view. The Android layout groups combat and utility buttons around the two sticks, mirrors for left-handed play, and gives the ammo readout room around the controls.
- Android Horde shows one compact offer for the active purchase target instead of stacking multiple purchase cards and a centered price prompt. The offer shows the item, its price and the interaction. Windows and browser use their existing camera and purchase layouts.

## [0.33.1] - 2026-12-02

- In the Android app, the third-person camera follows each character's horizontal facing during normal Horde, Campaign, Training and Archive play. Walls pull the camera closer without turning it, and a held movement gesture keeps its world direction as the character turns.
- Right-stick look still steers weapon aim, and touchscreen aiming and first-person firearm look remain available. Stowing a firearm returns to the character-facing camera. Authored scenes retain their framing. Windows and browser camera controls are unchanged.

## [0.33.0] - 2026-12-02

### Horde rules

- Choose Standard or No Firearms before a save’s first Horde run. Both choices are permanent for that save. Saves with earlier Horde activity use Standard rules. Campaign and Training can be played before making the choice.
- No Firearms keeps the five firearms out of starting kits, purchases, drops, Archive withdrawals and combat. Bows, crossbows, thrown weapons and projectile spells remain available.
- Firearm racks offer five run-long personal perks in No Firearms. Witness’s Edge adds 12% melee damage, Pilgrim’s Second Wind adds 15% stamina recovery, Gatekeeper’s Padding reduces direct damage by 10%, Patient Guard adds 25 ms to the parry windows, and Foundation Anchor reduces knockback by 25%.
- Each hero purchases each perk once across the tower using their own run Valor. Local partners and AI use their own balances. A No Firearms save can join a No Firearms host. Standard guests can join that host and use its run rules for the session.

### Release downloads

- Resume Android release builds with a new production signing identity and a separate verified private backup. Windows ZIP, combined Setup EXE and signed Android APK use stable filenames in OneDrive Releases.

## [0.32.3] - 2026-12-02

- Verify split-screen purchase prices and currency totals at high DPI

## [0.32.2] - 2026-12-02

- Finalize the touch ammo layout for the Windows production build

## [0.32.1] - 2026-12-02

- Move the first-person ammo count away from visible touch controls, including the left-handed layout.
- Give each player’s currency totals and nearby Horde purchase previews separate screen space in compact split-screen.

## [0.32.0] - 2026-12-02

### Horde rooms

- Give all 108 rooms across the nine Horde floors their own generated wall material. Stone, timber, plaster, glass and metal details repeat across actual wall surfaces and use the room’s lighting and fog.
- Add room-specific trim, recesses and other shallow architectural details along the walls.

### Firearm controls and sound

- Draw any of the five firearms to switch to eye level. Free look responds to mouse, right stick and touch swipes. Stow the gun to return to the third-person camera. Each local player controls their own view, and the reticle follows their own aim and recoil.
- Render the game’s firearm models in first person with hands, a hip-fire stance, aim-down-sights motion and reloads driven by the weapon state. Magazine exchanges, chambering, shotgun shell loading and pumping, and Arc Repeater venting have separate animations.
- Reload with R on keyboard, X or Square on controller, or the dedicated Reload button in touch Gun mode. At a purchase prompt, hold the controller button to interact.
- Give the service pistol, SMG, carbine and shotgun distinct reports and fallback audio, with a different attack, body and tail for each.
- Start each fresh Horde run with firearms in the owner’s Archive, including a manually prepared firearm. After spawning, buy a firearm from a rack or withdraw an owned one during the run. Firearms retain their condition, ammo and temper when banked.

### Firearm upgrades

- Equip a firearm and hold Interact at the Powderwright’s Bench, available on every Horde floor. The four tiers cost 4,000, 7,500, 12,000 and 18,000 run Valor. Each buyer spends their own balance, and each physical weapon advances independently.
- Each upgrade increases damage and refills ammunition or vents the Arc Repeater. Tier IV reaches 4.8× base damage before other combat bonuses. The station keeps previous temper tiers and adds firearm Tier IV. Tier upgrades stay on the weapon when it returns to the Archive.

## [0.31.0] - 2026-12-01

### Inventory and progression

- Start each player with space for 1,000 carried gear items in Horde and Campaign, including equipped gear. Campaign quest essentials remain available if a pack is full.
- Add 10 gear slots per Warden Rank after Rank 1. The five permanent upgrades add 100 slots each and cost 200, 400, 800, 1,400 and 2,400 profile Gold. Both modes use the profile’s expanded limit.
- Browse illustrated item cards with search, category filters and sorting. View item stats and actions from a selected card using mouse, keyboard, controller or touch.

### Difficulty rewards

- Boost Horde floor XP, record XP and record Gold on Vigil and Legend alongside the existing run XP and banked Silver multipliers. Keep Pilgrim’s first-wave advancement. Every cleared wave pays 4 additional profile Gold on Warden, 10 on Vigil and 24 on Legend, including repeat clears.
- Campaign Warden pays 20% more XP and Campaign Silver than Pilgrim, and Vigil pays 50% more. Clearing a chapter earns up to 100, 120 or 150 profile Gold respectively. A harder clear pays any remaining difference.

### Horde gates and pursuit

- Place Horde wave enemies only where their collision size permits a route to a living player. Large enemies can use narrow openings and approach barricades before breaking them. Enemies route around walls and wait for a real opening at locked doors.
- Put each annex room’s actual name on its gate. Thick gates can be unlocked from their accessible side, including the Pilgrim Supply Room from Banquet Hall.

### Audio

- Play a short rising bell and breath sound when Mending Light completes, including paid practice casts and casts by the second local player. Interrupted casts stay silent.

## [0.30.0] - 2026-12-01

### Combat and movement

- Keep short attack, dodge, fire and reload inputs queued for the next eligible simulation tick. Use the same timing rules for both players. A landed melee strike opens an earlier defensive cancel, while a miss commits the attacker to more recovery.
- Make Agility speed up melee startup and recovery through its first six points, alongside its movement benefit. Show a timing preview in the attribute trainer so players can compare upgrades before spending a point.
- Use a 75 ms sprint-to-fire transition and preserve a recent trigger press through brief weapon swaps or reloads. Keep distinct controls for semi-automatic shots, automatic fire, timed reloads and interrupted shell loading. Carbine bursts follow the shooter’s own aim in split-screen.
- Give each player their own hit and kill markers. Weak-point hits, armor contacts and final blows use distinct feedback, including for hits that land after the shot or spell was cast.
- Charge Melee Execution with five personal kills without taking damage. Christian unlocks it at Mastery 5, with other heroes unlocking at their own Mastery levels. Use N by default, B + Y on controller, or More → Execute on touch to strike one nearby target, plus one per melee temper tier. Each target takes a separate animated hit and scripted bosses stay outside the execution chain.

### Run Valor and companions

- Give each human player and AI companion a separate Run Valor purse. Personal actions credit their owner, shared awards divide one fixed payout, and purchases debit the buyer’s balance. Human players can contribute toward the same stair gate.
- Drop one shared ammunition pickup on each Horde enemy death, including special waves and bosses. Pickups supply the selected firearm or bow. The 650 Run Valor station on every floor refills all carried ammo weapons for its buyer.
- Show each player’s spendable Run Valor and their profile’s Saved Valor in their own Horde HUD. Save qualifying earnings to the player who earned them at settlement. Companion spending stays within the current run.
- Let companions explore on their own and use their Run Valor for training or optional doors between waves. Use the companion radial to switch between Explore and Follow, issue tactical orders, and toggle autonomous door buying.

### The nine-floor Library

- Let co-op players fight on different floors during the same wave. Each player can take an unlocked staircase independently. Enemies can pursue the party up and down, and combat on the steps uses the lower adjacent floor’s damage and reward multipliers. The next-wave countdown continues while players travel.
- Give enemies floor-aware routes to players and stair entrances. Pursuers walk around blocked lanes at normal speed and recalculate after doors or barricades change. A repair waits if an enemy is inside the opening.
- Give each floor a signature enemy with its own attack or counter. The roster includes the Ash Sentry, Keystone Breaker, Root Tender, Drowned Ember-Seer, Margin Hound, Vow Lancer, Astral Bow-Warden, Glass-Chain Cantor and Crown Standard-Bearer. Read marked attack lanes, break guards or interrupt windups to create openings. The debrief records each signature enemy by name. Hound Night and the Masked Eight keep their authored rosters.
- Add a signature passive wall buy in every arrival wing after its first clear. Wall Drill strengthens the next heavy attack’s stagger after a perfect parry, Mason’s Grip restores stamina on a guard break, and Sap Circuit restores resource when you follow a spell mark with melee. Bilge Guard, Name Anchor, Witness Timing and Crown Tempo offer different defensive payoffs. Orrery Lens rewards a precise follow-up after casting, and Quiet Pane rewards a timed reload.
- Show the price, trigger, duration and cooldown of each signature lesson. Keep two active lessons per participant for the run, and name the lesson a third purchase would replace before charging Valor.

- Slow ordinary enemy health growth after Wave 10 and trim late ordinary incoming damage on the deepest floors. Early waves, Hound Night and the Masked Eight retain their previous curves.

### Spellbook and progression

- Make the Spellbook’s equipped main and alternate spells agree with the cast buttons and spell readouts for both players. Show the selected spell’s resource cost and readiness in each viewport.
- Add twelve learnable mastery spells for Christian, Natalie and Edmund. Christian gains guard-breaking flame and short wards, Natalie gains precision, reveal and protection options, and Edmund gains projectile screens and barricade wards. Learn spells at Mastery 5, 9 and 14 with Pilgrim Marks, then earn each school’s Mastery 20 spell by completing its signature feat.
- Give every hero Mending Light and keep their original offensive spell available from the wheel. The Healing option is separate from Destruction and both local players have their own wheel.
- Raise the casting hand for 0.55 seconds using the hero’s existing sprite animation. The healing effect follows the animated hand. Interrupting the cast prevents payment, healing and practice credit.
- Train Healing with every completed paid cast, including at full health. Mending Light restores 10% of max health at rank 1 and caps at 18% at rank 10. It costs 20 Focus or 35 Radiance and has a 1.1-second repeat interval.
- Add passive health recovery for living heroes. It starts at 0.020% of max health per second with no Arcana and reaches 0.250% at ten points. It does not revive defeated heroes.
- Give Arcana a bounded effect on eligible spell costs and on selected marks and burns. Those effects cap at 10% lower cost and 20% longer duration.

### Credits

- Add buttons in the in-game Credits for Joseph Leo Hickey III’s *The Banner of the Broken Cross & the Storm of the Worlds* on Amazon and for MelodiumHouse.com. The Game tab credits the books to their author, Joseph Leo Hickey III.

### Windows release

- Put COPYRIGHT-AND-SHARING.txt, LICENSE-CONTENT and the related notices in the Windows installation folders. Credits names the files.
- The standalone setup installs the native game and local browser component. The portable itch ZIP launches the game directly and carries matching tagged source with these patch notes.
- Source verification passed 593 PC regression tests and six portable ZIP integrity tests.


## [0.29.7] - 2026-12-01

- Show Saved Valor alongside Run or Party Valor in Horde and record it on each profile at settlement. The total records actual earnings and starts at zero on older saves.

## [0.29.6] - 2026-12-02

- Package the stable Windows downloads for itch.io

## [0.29.5] - 2026-12-01

- Restore right-stick camera orbit for each controller in Horde, playable Campaign scenes, and the Archive. The chosen view holds when the stick is released, including after controller aim.
- Keep movement lead, combat framing, and wall clearance at the chosen angle. Deliberate turns steer held movement while automatic turns preserve its direction.
- Recenter the Archive camera with the controller’s Lock-on binding. Keep radial selection, scripted shots, and local co-op camera input isolated.

## [0.29.4] - 2026-11-30

- Stop lingering gameplay buzz when a run ends or returns to the menu. Low-health heartbeat uses one controlled loop, and late-loading music and ambience cannot restart after their scene ends.

## [0.29.3] - 2026-11-29

- Animate Horde results with enemy-by-enemy kill counts, individual co-op credit, and original tally sounds. The tally can be skipped and respects reduced motion.
- Track credited kills by enemy and hero on the local Archive leaderboard across Horde runs. Existing leaderboard totals remain readable.
- Show currency earnings by wave, the final banking payout, and the actual weapons returned to each hero’s Archive bank.

## [0.29.2] - 2026-11-29

- Improve automatic camera framing and obstacle recovery
- Lead movement, widen the view for nearby fights, and ease around persistent wall obstructions. Keep the camera calmer on stairs and the world direction of a held movement gesture steady.
- Add original generated Horde wall purchase artwork, larger exact Valor prices, and readable affordability and availability states.
- Show run Valor and profile and character currency totals in the gameplay HUD across modes.

## [0.29.1] - 2026-11-27

- Use a steady follow camera until deliberate aim
- Keep movement screen-relative in Horde, Campaign, and the Archive with a centered view that follows position. In combat, hold Aim to steer the view with a mouse, right stick, or touch, then release to return to normal framing.
- Keep each co-op camera independent, keep weapon and companion radials steerable, and hide the aiming reticle outside aim.

## [0.29.0] - 2026-11-27

- Rebalance Horde routes, equipment spending, and hero progression
- Rebuild the Masked Eight rematches in staged groups with bounded reinforcement pressure, and offer optional stair routes with advance threat previews and named rewards.
- Make Bronze Doors milestones deliver targeted Uncommon and Rare equipment. Preserve ordinary run banking and credit qualifying co-op players for their own progress.
- Award fixed per-wave record XP and shared Gold. Keep ordinary Horde Silver in the hero purse and display both payouts, catch-up XP, and upgrade targets at the end of the match.
- Make Mastery independent of Warden Rank, gate skill tiers by character level, and let Horde players bank unspent attributes. Add one permanent feat and two exclusive specializations for each playable hero.
- Show the exact starting loadout, allow safe swap or salvage for full carry, and expand hero Silver stock, targeted commissions, and meaningful Archive Forge services.

## [0.28.2] - 2026-11-25

- Make combat and shop information equivalent on touch
- Put purchase and upgrade comparisons directly in shop rows so touch players can see them before buying.
- Display the input that actually triggers a finisher, including touch taps and remapped controller buttons.
- Use one shared gameplay build for the Android source and Windows runtime.

## [0.28.1] - 2026-11-25

- Complete co-op combat rewards and make purchase gains measurable
- Apply shared combat progression defaults to human guests. Let Player 2 execute finishers and receive the healing, skill effects and rewards from their own loadout.
- Give Natalie Blue Chain and the Wayward Prince Flank Shot. Add a distinct visual and sound when a riposte lands, with technique guidance in the Spellbook and Combat Moves.
- Show changes in timed reloads, stamina recovery and estimated rounds or arrows needed against a named reference enemy in shop and upgrade comparisons.
- Extend automated Tower progression checks to later waves, more seeds, difficulty settings and equipped solo and co-op profiles. Let PC build and installer tests use relocated Visual C++ and NSIS tool paths.

## [0.28.0] - 2026-11-25

- Improve combat, progression, and economy across Horde and Campaign
- Bring the first permanent Horde upgrade forward, make starter purchases and equipped gear comparisons readable, show the Bronze Doors bonus, and qualify market and commission progress through actual play.
- Smooth ordinary enemy durability after round ten and give waves distinct threat compositions. Fix the Masked Eight health and phase accounting, apply one wave-clear heal, and keep the co-op revive clock running on stairs.
- Reward clean combat with bounded contact payouts and bonuses for guard breaks, parries, finishers, and Perfect chains. Correct Natalie’s Overload, Great-Bow weak points, shotgun feedback, damage contact, and split-screen defense, attributes, and feedback.
- Preserve paid Campaign equipment across scene changes. Add early usable story favors, chapter shop choices, spendable Silver and Mastery feedback, checkpoint Silver, and Campaign difficulty choices with authored enemy strength.
- Keep guest Campaign progress separate from solo saves, credit Horde guests for connected play, and retain paid and unresolved encounter state across Continue. Update chapter availability and run summaries.
- Add focused regression tests and a reproducible balance matrix for the shipped Tower, covering fresh and trained solo and co-op profiles.

## [0.27.2] - 2026-10-26

- Keep complete Windows source in a verified ZIP companion with optional installation; preserve installer size and ownership safety.

## [0.27.1] - 2026-10-26

- October 26 PC/source turn: qualify the Windows icon update with actual PC runtime, purchase, voice, installer and extracted-source rebuild checks. Android is held by the later October 25 instruction. Include the unchanged released Android v0.27.0 APK and its original matching source as separately versioned preservation components; the Android work described below remains pending source, not a newly built or tested APK.
- Replace the installer ownership and browser-launch script hosts with compiled Windows helpers. Keep strict per-instance manifests, hash checks, cloud-tag/reparse guards, modified-file/source retention and loopback browser origins without changing or bypassing execution policy. Deliver setup and complete matching source in a full ZIP under the current A15/A16 rules.

- Personal release explicitly requested with remaining gameplay, visual, emulator/device and full runtime tests deferred by the user; these checks are unperformed, not passed. Preserve production signing/package identity, source/asset hashes and save-safe installer ownership checks. The exact instruction and v0.27.1-only scope are in `docs/release-decisions/v0.27.1.json`.

- Replace generic Horde wallbuy panels with distinct catalog-backed weapon, equipment, lamp/benefit and service signs across all nine floors. Preserve purchase positions, costs, availability, collision, inputs and saved progression; display the actual current ammo refill, Witness-Copy weapon and ready Catalogue result on purchase cards.
- Apply the standing Android controller/touch policy: minimize on controller connection, retain a reachable Show/Hide Touch Controls button and manual choice, restore touch after the final disconnect, and refresh native controller state on launch/resume without changing save keys or package/signing identity.
- Make production Android signing existing-key-only, with an explicit canonical private-directory reference for isolated build contexts and exact public-certificate verification. Missing material refuses release packaging rather than creating a new identity; keys/passwords are not copied into setup/source payloads.
- Add explicit offline Android build/temp/tool paths and existing debug-key references for isolated validation. Keep Tauri's bundling-tool cache in its local target directory; these controls do not waive storage, download, resource or actual runtime gates.
- Keep native QA profiles in fresh temporary/explicit test roots outside the generated runtime, without changing primary or separate-copy production storage paths.

## [0.27.0] - 2026-10-16

- Add 816 fixed-cast compressed recordings covering 823 dialogue occurrences for Missions 1–3, visions, intro and Horde barks, including twelve original Orc combat lines. Recordings use the approved isolated Apache-2.0 VoxCPM2 model and new synthetic references, without changing audiobook audio/profiles.
- Recorded dialogue uses real-audio story gates, pause/resume, bounded lazy decoding and vertical/mono distance attenuation. Missing audio offers actionable recovery; movement, pause and exit remain available.
- Preserve exact source text and hash-bound evidence: 810 automated transcript/signal passes plus six individually user-approved listening decisions. Original failed recognizer results remain unchanged; all-cast acting/accent and fixed-reference listening auditions are not claimed.
- Add actual compressed-speech runtime checks for the shared frontend, packaged native desktop and Android, alongside the normal installer, save-preservation and signed-release gates.
- Keep a failed Horde cue available for explicit retry after its subtitle expires; replay through normal bark ownership so the old queue timer cannot cut it off. Retry never interrupts another active line and does not revive departed actors or an exited scene.
- Development safeguards: serialize Banner voice generation and Android emulator checks, recheck available RAM while holding the shared lock, and close owned voice workers on startup failures. These source-tool changes do not claim a Windows-wide memory repair or a completed game release.
- Add resumable compressed-speech QA with independent, locally pinned recognition; reject stale text/reference hashes, missing speech and excessive transcript errors without claiming an unperformed listening review. Dependency preparation uses bounded concurrency and longer timeouts for large wheels.
- Allow bounded, model-free compression/signal preparation of completed takes while heavier jobs await memory. Preserve accepted compressed hashes and keep transcript/release approval separate; normal synthesis and ASR memory gates are unchanged.

## [0.26.2] - 2026-10-14

- Fix literal template fields in the packaged desktop installer
- Use NSIS product/publisher constants for default folders and registry keys, and the pinned Tauri template's doubled separator before resource fields. A single separator escaped Handlebars interpolation in the actual bundled child, despite the earlier manually rendered fixtures passing; the real upgrade safely refused its occupied folder.
- Validate Tauri's actual generated NSIS source before publishing and exercise its rendered control flow with isolated tiny payloads. Preserve all existing install-ownership, source opt-in, separate-copy and uninstall protections.
- The refused v0.26.1 upgrade left all 8,633 original payload files and 775 previously recorded saved-data files unchanged. Voice generation remains pending at the user's request; no voice engine or model has been installed for this task.
- At the user's explicit request, defer Android emulator testing for v0.26.2 only. Its signed APK remains runtime-untested; retain native unit/signature checks, verify unchanged runtime sources against v0.26.1, and keep the normal runtime-QA requirement for later releases.

## [0.26.1] - 2026-10-14

- Recognize safe OneDrive cloud placeholders without allowing redirected installer paths
- Read actual CLOUD_0..F filesystem tags without following their target; keep junctions, symbolic links and unknown tags blocked. Allow ordinary OneDrive Desktop shortcut audits without changing cloud settings or touching unrelated files.
- Bind the path guard's compiler references to absolute loaded .NET framework assemblies, avoiding NSIS's native System.dll name collision in its temporary plugin directory. Regression-check both 32-bit and 64-bit Windows PowerShell against that real plugin context; refused preflight attempts do not copy game files.
- Stop setup without copying if its maintenance or optional-source dialog cannot be created; do not silently skip a required choice page. The earlier unexpected page advancement was not traced to a source-level trigger, so actual interactive-page inspection remains required.
- Use native device screenshots for Android QA and acknowledge the first immersive tutorial before attaching to the WebView. Preserve all touch/controller/offline/update assertions and the 3 GB emulator preflight.
- Fix Android save durability with a synchronous app-private native mirror for game keys. Import existing WebView profiles/settings once without clearing them; retain native saves over stale mirrors and reject failed writes. Strengthen in-place APK-update QA with a fresh per-run nonce and an actual profile comparison, after the first candidate failed its latest-write check. Windows/browser storage is unchanged.

## [0.26.0] - 2026-10-14

- Add Archive Bank to the paused Horde menu and character inventory for both players. Deposit carried gear or withdraw banked gear without leaving the match; respect each character’s carry limit, ownership, Campaign separation, and current run. Synchronize firearm condition/ammo, refresh equipped bonuses, and reject stale sessions without duplicating items.
- Correct Christian’s front-facing heavy wind-up/charge artwork: remove its third arm, register the two overhead palms, and retain the independent flaming sword. Preserve the other 95 combat poses, all other characters, and attack/contact timing. Original AI sources, edit prompt and scoped packing receipt remain recorded.
- Replace loose coat/hood accessory icons with garment-masked, body-fitted material variants for equipped body clothing. Leathers, cloaks, patchwork coats and robes alter the actual animated costume while protecting faces/hair/skin. These are fitted material changes, not full alternate outfit silhouettes; unsupported headwear is not represented by a floating collar icon. Preserve approved paired limb accessories and actual equipped-item stats.
- Bound lazy outfit texture caching, release unused variants, and retain Lowest sprite detail as the default. Rebuild shared Windows/browser/Android assets from the same version; Android runtime validation remains required for this release.
- Fix Horde stair travel incorrectly blocked by pending Catalogue stock, including full-carry/refunded offers. Keep paid deliveries and their timers on the original floor while crossing; refund obsolete tempering channels once without applying their upgrade. Temporarily protect unsupported stair corridors during floor physics so both players stop at the landing when a genuine channel/downed companion/co-op prerequisite prevents crossing. Purchased stairs remain open across automatic waves; preserve physical travel, countdowns, entities, prices and depth damage.
- Apply the 2026-10-14 installer policy: explicit upgrade/separate-copy/uninstall choices, optional developer source, instance-isolated storage and conservative owned-file removal. Publish verified stable latest Windows/Android filenames and matching OneDrive copies; record source commit and asset hashes without retaining a new full package per version.
- Repair Android system Back delivery using the Android 13+ callback and older-device fallback. Keep debug controller QA separate from activity-resume input resets; exercise real offline touch, controller packets and normally saved in-place update storage without misreporting abrupt-power-loss coverage.

## [0.25.0] - 2026-10-12

- Fix gameplay door/purchase prompts: the HUD renders their authoritative Valor cost even when legacy interaction text omits it. Preserve prices, prerequisites, affordability colors and hold-to-purchase controls.
- Keep Mission Three's temporary plain factory knife on Natalie's consistent sprite body, and block unauthored Horde starter consumables from its story-only kit.
- Fix Mission Three minimap/full-map rendering when a new scene has no supplemental discovery list; keep its authored objectives and routes visible instead of stopping the frame loop.
- Separate Campaign gear and Silver, add Archive banks and bounded Horde loadouts, expand tower rooms and Mission Three, and introduce the shared Android port with touch and controller controls.
- Give each Campaign hero their own story-scoped equipment and Silver wallet. Preserve all legacy Silver in Horde/Archive and existing profile Gold. Continue restores the current attempt; earlier/completed mission replays cannot increase or erase future wallets. Essential items retained after replay return at their proper story point; an authored reward cannot repeatedly pay Silver through resale.
- Add unlimited character-owned Archive banks and 8/12/16-slot Horde carry, including equipped gear and actual weapons. Persist weapon selection, ammunition and temper state without free refills; bank all participants' gear once on death, extraction or exit. Full bags leave drops and purchased stock intact without charging or auto-salvaging.
- Keep purchased physical stairs open during rounds and intermissions, retain enemies and projectiles on their floors, and resume the remaining automatic countdown after stair travel. Add nine distinct architectural identities, floor specialties, 108 room offers, bounded lessons, secrets and hazards; show exact Valor prices on wall placards, prompts and the map.
- Add Chapter Three's sixteen-stage campaign mission across fourteen independent worlds, preserving all source paragraphs, scheduled cast, quiet book scenes, factory combat/escape branches, portable Lothen concealment and the first Blue Light encounter. Keep undeveloped Missions 4–80 locked; add disabled Exploration RPG Mode marked Coming soon.
- Add the offline Android 10+ APK from the same source/build/version, optimized configurable multitouch controls, native gamepad slots, hardware Back and background-pause safety. Retain one private signing key for in-place APK updates; require matching Android QA before publishing future releases.
- Android emulator/device testing for this release is explicitly deferred by the user; the signed APK is marked runtime-untested rather than given a fabricated pass. Native compilation, controller unit tests and signature checks still apply. Keep Player Two's spell-charge controller independent from the newly persistent firearm controller.
- Add the original noncombat Ship-wrecked Soul's consistent AI-authored eight-view idle, walk and talk sprites with modular metadata and smaller texture variants. Preserve all existing characters and the immutable 90-model archive. Reduce repeated Horde hazard mesh uploads and nearby wall-label clutter without changing combat timing.

## [0.24.0] - 2026-10-11

- Natural sprite movement and adjustable sprite texture resolution
- Add wrap-safe visual turns, restrained acceleration/braking/strafe lean and planted-root idle breathing to the complete roster. Body and modular equipment share each view's presentation transform; logical aim, footsteps, authored combat/contact clocks, rolls and scripted actions remain unchanged.
- Add independent Lowest (quarter-size), Low (half-size) and Original sprite texture resolution, defaulting missing/new settings to Lowest while preserving all other saved preferences. Load actual smaller source images and clothing masks, preserve source-coordinate UVs and joint registrations, switch active textures transactionally without restarting a match, and surface loading/errors in Graphics.
- Support genuinely authored 16/32-view clips, independent camera/count hysteresis and mixed-view body/equipment registration. Current released art remains eight-view: rejected/inconsistent AI angle studies are recorded separately, not mislabeled as additional directions or substituted into gameplay.
- Preserve full-detail artwork, the 3D archive, saves, inventory/progression and mode boundaries. Require source-bound, checked sprite-resolution variants before every build; regenerate only changed variants in future updates.

## [0.23.4] - 2026-10-10

- Low-end performance audit, fullscreen startup and clean graphics menu
- Remove recording-software instructions from the in-game Graphics menu; retain working native fullscreen/windowed modes and the existing desktop renderer.
- Fresh/reset graphics use Lowest: aspect-preserving 480×270 budget at 16:9, crisp sprites, simplified scenery, four lights, no decorative effects, and 30 FPS. Preserve saved custom settings and offer all higher presets live; keep HUD/menu resolution, authored poses, combat timing, spell silhouettes, hazard telegraphs, campaign guidance and coin rewards.
- Default fresh desktop startup to borderless fullscreen, remember confirmed display choices, retain preview rollback, and request browser fullscreen only on Start/click. No forced reset of profiles or saved choices.
- Cull exact per-camera rotated sprite/equipment quads before lazy texture uploads; keep large edge-crossing props and shared movement/facing state. Defer unused pixel-quality mipmaps until filtering is raised. Select only the required nearest lamps, disable redundant multisampling/framebuffer preservation, pace the native compositor to the selected cap, yield during slow GPU fences, and avoid resizing/repainting title ember canvases every refresh.
- Run strict asset/gameplay, real WebGL culling/settings, low-end comparative diagnostics and packaged native tests; rebuild both installers and patch detected installed copies in place. No artwork, progression, currency, save-schema or gameplay-rule changes.

## [0.23.3] - 2026-10-10

- Fix browser-build typing for Archive loading regression tests
- Preserve the v0.23.2 Archive startup fix and its immutable source history; v0.23.3 is the packaged release. Keep Node filesystem helpers locally typed in the new regression tests, matching the browser-oriented test configuration without changing production globals or dependencies.
- Rebuild both installers and patch the installed desktop/browser copies in place. No additional gameplay, artwork or save changes.

## [0.23.2] - 2026-10-10

- Fix Archive character startup with scoped sprite loading and visible progress
- Decode only the Archive's 13 identities and idle/walking/dialogue clips, plus their declared equipment and inventory accents (63 source images instead of the 424-image full roster). Preserve every selectable hero, eight-view artwork, skins and equipment; Horde and Campaign retain complete gameplay loading.
- Show a visible image-count/percentage status until the player and NPCs are ready. Keep a clear error and Return to title recovery path for genuine failures.
- Abort pending manifest/image work when leaving a scene, prevent disposed libraries from being repopulated, and suppress cancellation-only missing-character errors. Keep real missing-artwork validation strict, with scoped-loading, progress and cancellation regressions plus browser/native Archive startup checks.
- Preserve saves, progression, currency, combat and all artwork. Rebuild both Windows installers and patch installed versions in place.

## [0.23.1] - 2026-10-10

- Align Christian and Natalie sprites with the book cover
- Redraw only Christian and Natalie: matching eight-view idle/walking/dialogue, attacks, blocking/casting, hit/fall, six-pose rolls and Storm swimming/struggling/recovery. Christian wears cream sleeves and a dark olive waistcoat with swept-back brown hair; Natalie wears a blue dress with loose auburn hair. Retain all other 88 actors and the complete 3D archive unchanged.
- Keep weapons independent of their bodies, register equipment to their newly painted hands and roll-specific storage points, and rebuild conservative skin/hair-safe clothing masks. Give Christian's signature sword a golden-orange flaming blade without changing weapon stats or equipped-item ownership.
- Match their HUD and hero-selection portraits to the new painted idle identities; leave all archived model portraits and other heroes untouched.
- Preserve animation/contact clocks, distance-driven walking, per-camera facing, peaceful story clips, save compatibility, combat, progression and both mode boundaries. Record immutable ChatGPT Images sources, actual prompts, alpha-only cleanup, source transforms and independent visual/regression evidence; rebuild both installers and patch detected installed copies in place.

## [0.23.0] - 2026-10-10

- Native Direct3D desktop presentation, OBS Game Capture and explicit exclusive fullscreen/windowed display modes
- Present the shared Vite game and complete HUD/menus through a native Win32 Direct3D11 swapchain, importing Electron offscreen GPU textures without CPU readback. Keep the browser engine, gameplay, painted sprites and equipment unchanged.
- Add Windowed, Borderless Fullscreen and genuine DXGI Exclusive Fullscreen controls, window sizing, F11 toggle and a 15-second Keep/Revert safety preview. Escape leaves fullscreen/mouse capture; P remains Pause. Preserve raw mouse look, keyboard/text/menu input and Xbox/co-op input with XInput fallback and rumble.
- Retain the installed launcher/application identity and in-place update flow. Migrate legacy WebView2 save keys once from a disposable LevelDB snapshot; never modify the original save files or overwrite an occupied native profile. Package the required runtime and license notices with both Windows installers.

## [0.22.0] - 2026-10-10

- Add campaign restart and continue choices; ground witch-hunt enemies and combat on terrain
- Mission selection now opens a single keyboard/controller/mouse launch panel. Continue resumes an unfinished attempt; Start from beginning replaces only that mission's checkpoint and preserves earned progression, inventory, currencies and completed replay seals. Keep Missions 03–80 locked.
- Autosave both missions' scene/beat, selected branches, discoveries and position. Restore completed story actions and Natalie's Lothen state; retain the hunt's safe checkpoints, cleared encounters, choices and gate actions. Ending an unfinished attempt preserves it; mission completion clears its checkpoint.
- Ground witch-hunt squads, bosses and reinforcements at spawn and after movement/knockback. Align projectiles, muzzle origins and hurtboxes with actor elevations, allow walking below zero terrain, and settle potion drops on local ground without changing Horde's floor-local wrapper.
- Add launch/checkpoint/terrain regressions and real browser save/reload coverage; retain the complete painted-sprite roster and model archive. Rebuild both Windows installers and patch detected desktop/browser copies in place.

## [0.21.1] - 2026-10-10

- Fix Horde projectile and firearm aiming on upper and lower library floors
- Convert both players' world-space camera eyes into the same floor-local frame as combat during each simulation tick, then restore public commands. Preserve camera smoothing, NaN muzzle fallback, projectile/impact world elevations, stair travel, reflection, damage scaling and Campaign behavior.
- Add all-nine-floor regression coverage for every hero's projectile launch, real camera pitches, precise non-homing damage, firearms, Player Two's equipped native Thread, command reuse and exception-safe height restoration; add a production-browser check that traverses the actual stairs and verifies spells, gunfire and impact elevations.

## [0.21.0] - 2026-10-10

- Add live graphics controls and reduce rendering overhead
- Add a persistent Graphics tab to title/Archive/gameplay Settings: aspect-preserving render-resolution budgets through 4K, 50–150% scaling, retro/smooth/enhanced sprite filtering, 4/8/16-light quality, effects density, 30/60/120 FPS limits, FPS display, presets and reset. Apply changes without restarting the match or blurring the native-resolution menus/HUD.
- Toggle real native-window fullscreen through scoped Tauri commands and browser fullscreen through the Fullscreen API; report refusal, track actual display state, retain P/Backspace menu ownership and never force a fullscreen request on startup.
- Spatially cull immutable world triangles per camera with conservative bounds for giant floors and displaced storm water; cache shader locations/light arrays and unchanged doors/planks/stock/stair geometry, move price pulses into the shader, reuse dynamic GPU allocations, skip zero-contribution lamp calculations and dispose old renderer resources on mode changes. Preserve all sprites, eight viewpoints, joint layers, animation/contact timing, story scripting, enemies, rewards and save keys.
- Add focused graphics/lifecycle tests, live menu/fullscreen/resizing/persistence checks, exact same-frame culled-versus-reference GPU pixel comparisons and a repeatable warmed benchmark. Software-GPU measurements show reduced submitted work, not a reliable hardware-FPS prediction; retain original default image quality and let players select performance settings.
- Keep co-op camera facing caches stable when resolution changes, and make health chips/bar timeouts use elapsed presentation time rather than assuming 60 draws per second. Native Escape exits fullscreen without navigating or duplicating a gameplay menu.
- Pace frame limits independently of monitor refresh divisors (including 144/165/240 Hz), apply cap changes immediately and discard rendering catch-up debt after stalls without changing the simulation clock.

## [0.20.0] - 2026-10-10

- Show animated silver coin bursts when characters earn Silver
- Replace text-only enemy Silver notifications with cool metallic, spinning coin bursts, short upward arcs, glints, exact amounts and named earning characters in both modes. Credit the purse immediately as before; the coins are visual receipts, not pickups, and never award currency twice.
- Reproject and clip effects independently for both co-op cameras, retain captured reward ownership and actual floor elevations, show off-screen earnings only to the owning player, aggregate nearby simultaneous awards and bound the effect budget. Freeze coin time while paused and clear it when cells change.
- Show character shop-sale earnings after saving, without playing a Silver effect for purchases, exchanges or profile Gold. Preserve all currency rates, payouts, save keys, gameplay and artwork; keep the new roll-source receipts byte-for-byte portable through Git checkouts.

## [0.19.2] - 2026-10-10

- Keep painted character identities consistent through dodge rolls
- Replace legacy/model-derived rolling bodies for all ten heroes and both rolling Masked Eight identities with matching ChatGPT Images artwork: six authored poses in eight genuine views (576 cells). Preserve canonical faces, costumes and personal props; retain all old artwork and 3D archives.
- Calibrate standing recovery to each character's physical height, ground the roll poses without per-pose resizing, stow modular weapons against the rolling body, and use conservative pose-aware garment masks. Keep roll movement, stamina cost, duration, invulnerability, campaign/Horde boundaries, progression and saves unchanged.
- Record immutable AI sources/prompts, alpha-only cleanup, missing-direction repair strips and packing transforms. Add full-roster roll-resolution, old-art rejection, calibration and timing regressions plus actual GPU roll/equipment review.

## [0.19.1] - 2026-10-10

- Clarify player versus character ownership and Silver-to-Gold exchange
- Label the owner of gear in Character Inventory, Shared Inventory, the Archive combined ledger/shops and match rewards. Distinguish profile-wide Gold/collections, each character’s Silver/progression/loadout, and temporary match Valor.
- Add Player Profile’s Ownership & Currency page with a source-character selector, one-way 1:1 Silver exchange, explicit source/destination balances and saved receipts. Link it from Profile and Character Inventory; preserve existing page indices, prices, save keys and ownership rules.
- Explain Archive Gold sales versus campaign/quartermaster Silver sales, lack of reverse currency or character-item transfers, and independent co-op profiles. Restore both balances if an exchange cannot be saved.
- Keep the source character named on every exchange button, compact narrow-screen character/profile summaries, and wrap the currency selector safely. Run menu and all-roster GPU checks against the production build using isolated, source-compiled diagnostic helpers.

## [0.19.0] - 2026-10-10

- Require end-of-match attribute allocation and announce each earned character and profile level
- Show exact per-character and per-profile level gains, including all Campaign story roles, rewarded Horde companions and co-op profiles. Play one distinct rising chime per earned level, without replaying the sequence after training.
- Require every participating character's unspent attribute points to be assigned before retry, Archive or Title navigation. Save each choice immediately, prevent Back/P/controller B/Start bypasses, retain optional Pilgrim Marks and roll back a failed save.
- Route Quit through end-of-match rewards and mandatory training without granting an extraction bonus. Preserve uninterrupted automatic Horde waves, existing XP curves/caps, currencies, save schema and sprite/model assets.

## [0.18.0] - 2026-10-10

- Fullscreen-safe single-owner menus, character spell and combat loadouts, and separate profile progression inventory
- Fix retained Horde guide panels, map/pause overlap, held-key repeats and controller Start reopening a just-closed menu. Reserve Escape for native fullscreen/pointer lock; P pauses and Backspace goes back, preserving custom gameplay bindings.
- Add in-game Character Inventory, Spellbook, Combat Moves and linked attribute/skill training, plus a separate Player Profile menu with Gold, shared inventory, Warden Rank, Arts and unlocks. Preserve the existing Silver/Gold/Valor economy, Mastery/Rank XP curves and save/export identity.
- Persist per-character native spell assignments and one level-gated, Mark-purchased committed technique with bounded damage/stamina trade-offs. Refresh current combat loadouts without refilling health or cooldowns; preserve original moves, campaign character switching and split-screen ownership.

## [0.17.1] - 2026-10-09

- Fix Archive mouse-camera capture on entry and after menus
- Release the cursor while Archive menus are open and show a click-to-capture reminder when needed; preserve controller look controls.
- Add real-browser mouse-camera regression coverage and allow the unchanged-art test to read the enlarged sprite manifest without overflowing its output buffer.

## [0.17.0] - 2026-10-09

- Eight-direction painted actors and modular equipment
- Integrate 126 new AI-painted locomotion/combat atlases for 89 identities, with true eight-view artwork, reviewed source repairs, consistent peaceful poses, and preserved special story/swimming animations. Retain all Orc Grunt artwork temporarily by explicit user choice.
- Drive footsteps from collision-resolved travel, including backward movement and physical stairs; keep blocked feet planted and preserve gait during gear changes, pause, hitstop and independent split-screen camera rendering.
- Add modular capability metadata for all 90 actors, 63 independent weapon layers and eight accessory assets. Register combat grips and occluded palms explicitly; protect character identity when changing weapons, prevent duplicate baked signature props, and use each co-op character's own inventory.
- Repair all 32 humanoid combat sources with marker-free AI-painted hands, review every combat pose, and register equipment against the new painted palms rather than inheriting obsolete annotation coordinates. Preserve immutable originals and approved occlusion decisions.
- Use reviewed garment masks for colour variants without recolouring faces, skin or hair. Clothing currently uses limited accessory accents, not arbitrary replacement outfits; paired boots/bracers remain hidden until independently authored limb tracks exist. Item statistics and saves are unchanged.
- Preserve the complete 211-file 3D archive and licensing. Keep prompts, source hashes, packing provenance and reproducible visual checks; rebuild both update-aware Windows installers and patch detected older local components after release verification.

## [0.16.1] - 2026-10-09

- Fix signature-weapon charge animation crashes
- Resolve Christian and Wayward's default-weapon charge to their own authored heavy windup, held before the strike until release. Reuse their ranged spell gesture for casting/font actions where no separate legacy cast sheet exists; never substitute another identity or idle art.
- Cover the actual production player-state mapping for all ten heroes, assert that resolved clips are nonempty, and exercise default signature animations alongside equipped weapons in real-browser checks. Preserve dedicated charge sheets, contact timing, pause, hitstop, saves and gameplay balance.
- Rebuild both update-aware Windows installers and patch detected older desktop/browser copies, including the previously built v0.16.0 spell/Perfect/currency update.

## [0.16.0] - 2026-10-09

- Unique animated spell sprites, fixed 30-second Perfect scoring, and guaranteed currency ownership
- Add fifty individually illustrated six-frame spell/ability/ultimate effects across all ten heroes, with moving cores, impacts and persistent loops. Preserve transparent artwork, fog, depth, low-effects readability and independent split-screen views. Retain source images, prompts and generation receipts.
- Entering Perfect starts a fixed 30-second gameplay timer. Subsequent credited kills are Perfect and award 50% extra kill Valor, rounded after existing multipliers. Show separate player timers, kill confirmations and match-summary totals; hits, ultimates and further kills cannot shorten or refresh the window.
- Guarantee positive character-owned Silver on every enemy death, once only, with existing conversion to profile-wide Gold. Preserve the originating hero/profile for delayed projectiles, lingering fire, companion kills and Campaign XP, including co-op disconnects and slot reuse.
- Preserve existing saves, combat balance and mode boundaries. Rebuild both update-aware Windows installers, inspect their upgrade screen, and patch detected older local installations.

## [0.15.0] - 2026-10-08

- Restore custom animated sprites, preserve the complete 3D archive, and connect Horde library floors with walkable stairs
- Cover all 90 world identities with explicit custom sheets; retain eight-direction AI-painted combat, add ChatGPT Images enemy/creature and peaceful NPC animation, separate Storm swimming, and aligned model-derived equipment sprite layers. Preserve hitstop, contact phases, skins, co-op facing and story identities.
- Catalogue every retained mesh, attachment, material, source and skeletal action with hashes and a pinned historical revision, without duplicating the 3D library.
- Replace floor relocation with reversible physical stair flights and shared co-op landings at continuous elevations. Retain automatic waves, floor state and countdowns; disclose unique floor stock, room locks and danger before purchase.
- Keep unused 3D meshes out of new runtime packages while retaining the source archive, portraits and licenses. Rebuild both Windows installers and patch detected older local installations without replacing saves.

## [0.14.0] - 2026-10-08

- Rebuild the complete cast with grounded textured Blender models
- Replace all 90 character/NPC/creature meshes and 14 equipment exports: fitted anatomical faces/hands, recessed eyes, shaped hair, tailored costumes, layered armor, distinct animal masks, nonhuman predator/sea-monster anatomy, feathered bird and engraved Lothen.
- Add a shared UV material/skin/hair atlas, alpha-cut hair and subtle textured surface relief, backward-compatible B3D version 2 decoding, stride-aware earned-skin tinting and texture teardown. Preserve skeletons, action libraries, combat contact timing, saves, progression, co-op and mode boundaries.
- Identify hidden equipment by nonzero weapon weights, preventing unarmed scenes from hiding fully weighted faces/clothes and preserving the earned-cloth skin channel; add asset and GPU-layout regressions.
- Retain CC0 source licenses/hashes and original material-image provenance; keep one editable Blender library and incremental Git/release backups. Rebuild browser/native installers and patch detected installed copies.

## [0.13.1] - 2026-10-08

- Fix Mission Two co-op story staging and antagonist HUD
- Keep Player Two joined as a spectator during Mission Two's solo story viewpoints, untargetable and unable to move/attack; restore Wayward control during the hunt. Keep the authored Prince visible in council/chamber/memorial performances and replace him only during co-op fighting.
- Follow the main story actor with the spectator camera/guidance, hide the non-present companion model/health marker, and show Ash Witch's identity during her private escape without Christian's portrait, levels or abilities. Preserve saves, Horde companion behavior and existing Mission One co-op.
- Add co-op viewpoint regressions and real-browser join/role/HUD checks; rebuild both installers and patch detected installed versions.

## [0.13.0] - 2026-10-08

- Build playable Mission Two and scene-specific campaign NPC performances
- Give every playable prologue/Mission One cast placement a scene-local routine with collision-aware movement and real existing Blender gestures. Prioritize authored moves, Lothen formation, speaking roles and peaceful sermon staging; reset schedules per cell, preserve pause and keep duplicate watchmen independent. Correct council actors standing in furniture.
- Preserve Chapter Two’s complete text/dialogue through fourteen scenes, nine new independent cells, automatic viewpoints, in-engine performances and an 800 × 670 m medieval hunt. Add alternate ward/signal routes, finite encounters, exclusive rewards, shops, a three-phase Ash Witch fight and playable private escape. Restore the source memorial/dreamless-night ending and distinguish the hunt from book events.
- Add twenty-two Blender identities and fourteen story actions without replacing existing combat bakes. Add campaign resume checkpoints, preserve reward receipts on completion, unlock Mission Two after Mission One and keep Missions 03–80 locked. Player Two replaces Wayward’s AI in the authored role.
- Preserve Horde automatic rounds, shared rewards/inventory, authored campaign companions and controller support. Rebuild browser/desktop installers, verify upgrades and patch detected local installs.

## [0.12.3] - 2026-10-08

- Restore automatic Horde rounds and keep Campaign objective guidance out of Horde
- Restore the original six-second opening and 22-second between-round automatic countdowns. Remove the wave bell; relabel the optional pause-menu shortcut as Skip round countdown. Display the countdown even when beginner reminders are hidden, and resume its remaining time after stair arrival/cancellation without resetting it.
- Restrict objective selection, cards, gold map routes, floating arrows, target highlights and split-screen guidance to Campaign. Remove Horde's pinned exploration goals and objective-map card; preserve ordinary landmarks, optional contracts/secrets, nine floors, door/stair purchases, treasure, currencies, inventory and character progression.
- Add regressions for automatic successive rounds on every floor, no-input round one, stair countdown preservation, stale-guide rejection, actual browser countdowns/map/treasure/banking and split-screen mode boundaries. Rebuild both installers and patch detected installed copies.

## [0.12.2] - 2026-10-08

- Improve Blender sword guards and combat animation weight
- Re-bake the shared Blender actions at 60 Hz with relaxed low sword guards, a separate combat-ready stance, grounded footwork, distinct strike arcs, torso weight transfer, follow-through and immediate hit reactions. Preserve gun carry poses and use the equipped melee weapon's animation style.
- Shorten melee pose transitions so fast attacks reach their contact pose on time; align trails with the active swing without changing damage, attack windows, progression or controller inputs.
- Verify existing impact sounds through actual decoded audio, hit-event playback and measured output; leave audio implementation/assets unchanged. Add pose, grip, foot-plant, weapon-style and sound-mapping regressions plus before/after in-game captures.
- Preserve the editable Blender meshes and identities with an animation-only re-bake workflow. Rebuild the update-aware Windows installers and patch detected installed copies.

## [0.12.1] - 2026-10-08

- Reduce campaign HUD obstruction and award Valor for story objectives
- Give Campaign its own compact corner HUD, smaller navigation-only minimap, restrained gold arrows and edge notifications. Remove the duplicated central continue prompt and Horde scoreboard; keep combat skills, belt, ammo/reload and Lothen status available when relevant.
- Dock dialogue at the bottom edge; page long passages with the existing keyboard/controller continue input without skipping story actions or dropping text. Keep subtitle size/background options and expose full dialogue, progress, skills and recent notices in the map journal with keyboard/controller scrolling.
- Award run-local Valor alongside quest/discovery/encounter/scene/mission XP, using twice the base XP and the existing 25% replay rule. Preserve the single shared enemy-kill payout and existing Silver/Gold/progression systems.
- Correct double-applied HUD display scaling on high-DPI screens; add layout, dialogue, reward and browser regressions. Rebuild the update-aware installers and patch detected installed copies.

## [0.12.0] - 2026-10-08

- Replace character sprites with Blender-authored rigged 3D models and synchronized combat animation
- Add 68 original modeled identities, including every playable hero, enemy, campaign/Archive NPC, eight animal masks, quadruped hound, Lothen and articulated Leviathan. Keep one editable Blender source library and shared skeletal action data.
- Add 32 actions per archetype, five visible combo strikes, weighted cape motion, hit/knockback/death poses, swim/reach/dialogue actions, 14 equipped-weapon meshes, gun/reload poses and model-rendered portraits.
- Synchronize strikes, trails and whooshes with authoritative attack windows and haste; preserve buffered combos, cancel rules, hit-stop, earned skins, existing AI effectiveness, campaign scripting and progression. P2 melee damage now occurs after its wind-up.
- Add depth-correct WebGL skinning, pose cross-fades, per-view camera fade and culling, bounded asset loading with visible failures, and full roster/rig/timing/browser regressions. Share identical assets in browser and desktop; retain upgrade-aware installers and installed-copy patching.
- Omit retired character sheets from new packages while retaining original source art/history; replace procedural Storm people/monsters with the same modeled identities used elsewhere.

## [0.11.2] - 2026-10-08

- Make downloaded installers offer safe in-place updates and preserve installed components
- Detect legacy/current desktop and browser installations, default to updating only installed components, keep their existing paths, and offer Modify / repair separately. Preserve profiles, settings and shortcuts; reject downgrades and surface failed child updates.
- Replace the desktop installer's uninstall-first upgrade page with an explicit in-place Update option. Pass `/UPDATE` for automatic and combined-installer desktop upgrades.
- Record browser release metadata, preserve asset timestamps for installer updates, and use content-aware copying for development's local browser patches. Add 50 real-NSIS sandbox checks to every release plus version/copy/policy unit regressions.
- Persist the installer update contract in AGENTS.md and docs/versioning.md for future releases.

## [0.11.1] - 2026-10-08

- Fix split-screen joins replacing the AI companion slot without duplicating party members
- Keep the same P2 slot across disconnect/rejoin, preserve the other legitimately unlocked AI slot and retain stable enemy/Duo Strike targeting order.
- Preserve the replaced companion's position, health percentage, downed state and cooldowns; reconnecting cannot heal or revive the party. Cancel selection safely when the joining controller disconnects.
- Add automated slot-replacement regressions and an Xbox profile-picker browser smoke covering zero, one and two AI companions and repeated joins.

## [0.11.0] - 2026-10-08

- Expand Horde into a nine-floor library with stairs, danger tiers, treasure contracts and progression guidance
- Add eight upper/lower storeys, two new purchasable annexes per floor, controllable 12-metre staircases and run-persistent door/treasure state: 108 rooms across nine floors.
- Scale both player and enemy damage by vertical distance only, up to x4.5; show a nine-tick danger meter, destination warnings, exact rewards and a full floor overview.
- Increase Valor, positive character-owned enemy Silver, permanent gear drops and shared-hero XP. Add seeded floor contracts/host traits, four caches and a three-rune Rare vault per floor, plus six animated enemy variants. Prevent stair/revisit farming and keep co-op ownership.
- Add a library quartermaster, 90-second exploration breaks, a wave bell/manual-start option, pinned gold-route objectives, beginner reminders and a complete field guide. Improve XP/attribute explanations and expose the existing gated hero skill tree in shared Inventory.
- Preserve Campaign/practice separation, original floor-zero secrets, saves, controllers, unlimited inventory, currencies and death/Exit Match summaries. Build matching Windows/browser installers and patch detected local installations.

## [0.10.0] - 2026-10-07

- Stage Christian’s flooding room, playable Storm visions and towering sea serpents.
- Seal only the dream copy of his barracks room; show water entering both windows, rising around him and extinguishing the candle before a black transition. Preserve his normal room exit and exploration objectives.
- Add a separate, navigable Storm of the Worlds cell with buoyant swimming, animated offshore swells, rain, lightning, glimpses of other worlds and three immense armored, fanged sea serpents inspired by the novel’s island-sized backs and towering scale.
- Return the first vision to the peaceful hillside and all eight Beatitudes. Stage another dream after the Ontario work scene, where Christian and Natalie swim toward one another and are separated by the Storm before her New York section begins.
- Keep gold objective/map guidance, shared Christian XP, human co-op, pause-safe timing and reduced-flash settings. Swimming does not require combat, consume resources or impose drowning deaths. Generate original procedural water, thunder and monster sound effects.
- Verify both vision routes in the browser, ground-level mission completion and the existing controller/menu/Horde flow; build matching Windows/browser installers and patch detected installations without touching saved profiles.

## [0.9.0] - 2026-10-07

- Expand Mission One, Lothen stealth escort, shared character inventory and Silver-to-Gold economy
- Expand all seven independent campaign cells with connected gardens, canals, rail courts, archive galleries, pumping yards and a factory escape route; add discoveries, bounded fights and three mutually exclusive item-reward choices without removing original story dialogue.
- Give Natalie four collision-aware story followers and a carried/placed Lothen with animated glasswork, filaments, concealment, patrol suspicion, finite search parties, recoverable charge and safe reading time. Xbox RB + hold X / keyboard Block + Interact switches the light.
- Award action, exploration, combat and scene XP immediately to the actual story hero using the same Horde progression, attributes and equipment. Replayed milestones pay 25%; campaign scene numbers no longer synthesize Horde records, contracts or leaderboard rewards.
- Add unlimited character inventory, training, equipment, campaign shops and explicit replay warnings before essential keepsake sales, listings or salvage. All enemy deaths award statistically rolled positive character Silver; convert it 1:1 into shared Gold. Preserve old shared balances as Gold and existing BARBELO1 exports.
- Preserve separate human co-op purses and route Player Two's loot to their own profile. Verify ground movement, branch reachability, save migration, currency conservation, inventory safeguards, controller switching and both game modes.

## [0.8.0] - 2026-10-07

- Add clear objective guidance with route maps, floating arrows and gold destination highlights
- Add a live campaign minimap and collision-accurate full map with dotted gold routes, current task instructions, arrival state and device-appropriate confirmation hints.
- Route around walls and through actual doorways; track speaking NPCs and live encounter targets, and ground gold circles, lighting and motes on hillside terrain.
- Share guidance with active Horde side objectives/extraction; preserve story gates, dialogue, saves and controls. Correct collapsed circular decals so destination and combat rings render at their proper size.
- Add camera-correct split-screen objective arrows and Player 2 map markers; retain no-map challenge rules and buffer quick campaign confirmations until a simulation tick consumes them.

## [0.7.0] - 2026-10-07

- Isolate and expand all seven campaign scene worlds with location-specific scenery and terrain
- Replace scene geometry, collision, navigation, lighting and transient effects under each black-screen transition; retain story dialogue, hero progression and co-op.
- Add connected courtyards, service rooms, galleries, rail yards, tunnels and coastal meadows; remove Library-only shelves, abyss fog and drifting pages from campaign.
- Make Christian walk on the visible hillside and preserve his clear barracks exit; correct obstructed council/basement camera views and fit the map to the active cell.
- Verify all seven scenes with ground-movement regressions and browser captures; automatically patch detected browser installations alongside desktop installations.

## [0.6.5] - 2026-10-07

- Clear Christian's blocked barracks doorway and verify all objectives on foot

## [0.6.4] - 2026-10-07

- Fix Christian’s barracks window objective

## [0.6.3] - 2026-10-06

- Expand campaign exploration and AI-generated NPC art

## [0.6.2] - 2026-10-06

- Disable profile AI companions in campaign mode

## [0.6.1] - 2026-10-06

- Deepen campaign mission environments and stage the Beatitudes hillside

## [0.6.0] - 2026-10-06

- Rebuild Prologue and Chapter One as scripted campaign scenes

## [0.5.2] - 2026-10-06

- Expand book-faithful campaign scripts

## [0.5.1] - 2026-10-06

- Separate campaign tavern scene and story-driven heroes

## [0.5.0] - 2026-10-06

- Add deduplicated release and source backups

## [0.4.6] - 2026-10-06

- Update smoke coverage for playable Campaign Mode

## [0.4.5] - 2026-10-06

- Separate campaign simulation from Horde Mode

## [0.4.4] - 2026-10-06

- Add playable campaign prologue and chapter map

## [0.4.3] - 2026-10-06

- Add combined 80-level campaign design

## [0.4.2] - 2026-10-06

- Show match summary only at run end

## [0.4.1] - 2026-10-06

- Add automatic installed desktop patching

## [0.4.0] - 2026-10-06

- Add second-controller split-screen co-op with independent profiles and cameras.
- Add a Two Towers-inspired per-round match summary with melee, gun and magic kill counts, Valor scoring, and finishers/parries.
- Add one attribute point after each cleared round: Vitality, Arcana, Might or Agility persist per character and scale health, resources, damage and movement.
- Make run item carry unlimited while preserving the existing main-area selling flow.
- Give the opening round a forgiving onboarding curve: common enemies are defeated by one hero hit and heroes begin with 25% more health; later round scaling remains progressive.

## [0.3.0] - 2026-10-06

- Add mirrored Windows desktop and combined installer release workflow

## [0.2.3] - 2026-10-05

- add mastery-scaled magic schools

## [0.2.2] - 2026-10-05

- style health pickups as classic red potions

## [0.2.1] - 2026-10-05

- balance enemy healing draught drops

## [0.2.0] - 2026-10-05

- Added the console-style Press Start title screen and New Game / Load Game / Options menu.
- Added three independent autosave slots, migrated the existing profile to Slot 1, and retained recoverable backups when replacing a save.
- Added Horde Mode selection, preserving the complete Threshold Archive, and a locked Campaign Mode awaiting Mission 1.
- Kept all settings, key/controller rebinding, intro replay, credits, profile import/export, training, loadouts, progression and leaderboards accessible.
- Disposed menu and Archive input handlers during navigation; prevented held Start/A from leaking into the next screen.
- Synchronized browser and desktop release metadata and installed Git hooks requiring a version bump and release note on every commit, with automatic annotated tags.

## [0.1.0] - 2026-10-05

- Checkpointed the existing playable build, including the menu/game lifecycle fixes, Xbox A-button fix, enemy knockback and AI attack-animation upgrades.
- Preserved the imported project's earlier Git history; this tag begins the strictly numbered release history.
