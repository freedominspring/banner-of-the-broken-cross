# Barbelo Horde: in-game writing v3.1 (Library of Barbelo, doc v0.6)

Writer deliverable for W8 (Lore & Narrative). Sources: `/workspace/game-design/horde-mode-design-doc.md` **v0.6** (incl. the §26 changelog), `/workspace/barbelo-horde/docs/bindings.md`, and the two novels: **`ab29b6.txt` = Book 1, *The Storm of the Worlds*** (`B1`) and **`eaebe9.txt` = Book 2, *The Dreadful King of Hell*** (`B2`). The sources are confidential and stay on the box. Not committed to git.

## Approval status

Per the design doc (§2.2, §24.2) the book quotations, codex text and barks are author-approved. The six Masked Eight masks **owl, wolf, ram, serpent, raven and boar** are **invented for the game (not from the books) and were personally approved by the author, Tiny Tim, on Oct 4, 2026** (v3.1). Doc v0.6 §9.2 lists all eight masks as game-defined `[INVENTED]`.

## ID stability (silent VO placeholders)

Every line ID gets a silent placeholder clip `vo/<line_id>.ogg` (doc §20). So: **no surviving line was renamed.** Edited lines keep their IDs. Removed lines are **retired** (listed below, never reused). New lines get new IDs. A few codex IDs keep legacy names after their entry moved (e.g. `codex_location_burned_wing` now describes Ember-Rain Hollow). The *moved* table maps them.

## Files and counts (v2 → v3)

| File | v2 | v3.1 | Contents |
|---|---|---|---|
| `barks.json` | 121 | 198 | 101 v2 combat barks + 77 new (ultimates, Turn Aside / Send Back / Consumed / Disarm, Christian's devour / summon-fail / last stand, Natalie's Strike the Line / thread / self-burn, Scouting Slip, Witness-Copy Desk, extraction, Font relight, servant host spawn/kill, Masked Eight sky-machine crash) + 20 Wayward taunt jokes |
| `codex.json` | 53 | 72 | 23 enemies (incl. 4 servant host), 2 bosses + 8 masks, 10 Library zones, 6 features/traps, 12 doors/gates, 11 hub entries |
| `loading.json` | 70 | 107 (v3: 106) | 52 verbatim book quotes (`type: "quote"`, was 40) + 55 tips (`type: "tip"`, was 30; 54 in v3, +1 in v3.1) |

Schema unchanged: arrays of `{id, speaker?, trigger?, text, sourceRef?}`; `loading.json` adds `type`. New bark triggers: `ultimate`, `turn_aside`, `send_back`, `consumed`, `disarm`, `devour_friendly_cast`, `summon_strike_fail`, `last_stand`, `strike_the_line`, `thread_sever`, `fire_self_burn`, `buy_scouting_slip`, `shop_witness_copy_desk`, `extract`, `font_relight`, `spawn_hooded_servant`, `kill_hooded_servant`, `spawn_hook_blade_elite`, `shadow_chain_bound`, `spawn_bead_thrower`, `boss_phase_sky_machine_crash`. Engineering owns the trigger mapping.

**Validation (v3.1):** all three JSON files parse; IDs unique; keys follow the schema; no retired ID reused; no v3 ID dropped. Coverage: 72 doc items (23 enemies, 2 bosses, 8 masks, 10 zones, 12 doors/gates, 6 features/traps, 11 hub items) all have a codex entry. Quotes: 144 quote spans checked against the books (every inline "…" in barks/codex/tips, plus the whole text of every loading quote), 0 failures. Every tip cites a doc section.

## ID changes (v3 → v3.1)

**1 added, 15 changed, 0 moved, 0 retired.**

| file | id | change |
|---|---|---|
| codex.json | `codex_enemy_cultist_ritualist` | changed: sourceRef, text |
| codex.json | `codex_enemy_hooded_servant` | changed: sourceRef, text |
| codex.json | `codex_enemy_hook_blade_elite` | changed: sourceRef, text |
| codex.json | `codex_enemy_shadow_chain_binder` | changed: sourceRef, text |
| codex.json | `codex_enemy_bead_thrower` | changed: sourceRef, text |
| codex.json | `codex_boss_masked_eight_mask_owl` | changed: sourceRef |
| codex.json | `codex_boss_masked_eight_mask_wolf` | changed: sourceRef |
| codex.json | `codex_boss_masked_eight_mask_ram` | changed: sourceRef |
| codex.json | `codex_boss_masked_eight_mask_serpent` | changed: sourceRef |
| codex.json | `codex_boss_masked_eight_mask_raven` | changed: sourceRef |
| codex.json | `codex_boss_masked_eight_mask_boar` | changed: sourceRef |
| codex.json | `codex_feature_scouting_slip` | changed: sourceRef, text |
| loading.json | `loading_tip_codex` | changed: sourceRef, text |
| loading.json | `loading_tip_scouting_slip` | changed: sourceRef, text |
| loading.json | `loading_tip_ritual_douse` | changed: sourceRef, text |
| loading.json | `loading_tip_wayward_consumed` | added |

## ID changes (v2 → v3)

Summary: **134 added, 30 changed, 8 moved, 2 retired.**

### Retired (do not reuse)

| file | id | reason |
|---|---|---|
| codex.json | `codex_feature_vision_pool` | Vision Pool removed in doc v0.6 (§11.1, §26 item 10). Replaced by new `codex_feature_scouting_slip`. |
| codex.json | `codex_feature_confiscation_aisle` | Confiscation Aisle gun room gone: the Dominion Armory is now the Sky-Machine Wreck's cargo (in `codex_feature_crashed_sky_machine`), and the hub cage has no guns (§13.1). |

### Moved (ID kept, entry relocated or repurposed)

| file | id | from → to |
|---|---|---|
| codex.json | `codex_location_bronze_doors_landing` | Bronze Doors landing → **Burned Wing Threshold** (the START zone; same place, the Barbelo side of the doors) |
| codex.json | `codex_location_burned_wing` | Burned Wing zone (crash and gun room) → **Ember-Rain Hollow**, "the deep burned wing" (same B2 ch12 text; crash and guns moved out) |
| codex.json | `codex_feature_crashed_sky_machine` | Burned Wing feature → **Sky-Machine Wreck** zone (Dominion Armory cargo) |
| codex.json | `codex_door_burned_wing` | 1,500 Burned Wing door → **Ember-Rain Hollow door** (2,000 + Catalogue Slip) |
| codex.json | `codex_door_storm_ward_threshold` | Storm-ward Threshold (Burned Wing) → **Grand Door** (Extinct Kingdoms Wing, Rank 6 exit to Arena 2; same function, renamed by the doc) |
| codex.json | `codex_location_cage_fourteen` | Library location → **hub**: Cage Fourteen, aisle nine (Threshold Archive) |
| codex.json | `codex_feature_archivist_salome_counter` | Library mid-run counter → **hub**: Archivist Salome's Desk (codex, lore, Map Secrets, Vault) |
| codex.json | `codex_door_cage_fourteen` | 2,500 Library door → **hub**: the cage-fourteen lock-wheel (PERSON) recruitment vignette |

### Changed (ID kept, fields edited)

| file | id | fields |
|---|---|---|
| barks.json | `bark_natalie_boss_intro_masked_eight_03` | text |
| barks.json | `bark_narrator_boss_intro_masked_eight_01` | text |
| codex.json | `codex_enemy_orc_banner_dragger` | sourceRef, text |
| codex.json | `codex_enemy_cultist_invoker` | text |
| codex.json | `codex_enemy_cultist_ritualist` | sourceRef, text |
| codex.json | `codex_enemy_echo` | sourceRef, text |
| codex.json | `codex_boss_masked_eight` | sourceRef, text |
| codex.json | `codex_location_central_reading_hall` | sourceRef, text |
| codex.json | `codex_location_extinct_kingdoms_wing` | sourceRef, text |
| codex.json | `codex_location_paper_bird_loft` | sourceRef, text |
| codex.json | `codex_location_chamber_of_the_speaking_book` | sourceRef, text |
| codex.json | `codex_feature_storm_tempering_font` | sourceRef, text |
| codex.json | `codex_feature_paper_bird_catalogue` | sourceRef, text |
| codex.json | `codex_door_bronze_doors` | sourceRef, text |
| codex.json | `codex_door_extinct_kingdoms_wing` | text |
| codex.json | `codex_door_paper_bird_loft` | sourceRef, text |
| codex.json | `codex_door_banquet_hall` | sourceRef, text |
| codex.json | `codex_door_chamber_of_the_speaking_book` | sourceRef, text |
| loading.json | `loading_salome_bells` | trigger |
| loading.json | `loading_there_is_no_three` | trigger |
| loading.json | `loading_tip_pad_melee` | text |
| loading.json | `loading_tip_dodge` | text |
| loading.json | `loading_tip_hold_to_buy` | sourceRef, text |
| loading.json | `loading_tip_perfect_parry` | text |
| loading.json | `loading_tip_wayward_reflect` | text |
| loading.json | `loading_tip_catalogue_slip` | text |
| loading.json | `loading_tip_bronze_doors_extract` | text |
| loading.json | `loading_tip_font_exposed` | text |
| loading.json | `loading_tip_font_tiers` | text |
| loading.json | `loading_tip_guns_deep` | text |

### Added

| file | id |
|---|---|
| barks.json | `bark_narrator_boss_phase_sky_machine_crash_01` |
| barks.json | `bark_narrator_boss_phase_sky_machine_crash_02` |
| barks.json | `bark_narrator_boss_phase_sky_machine_crash_03` |
| barks.json | `bark_christian_boss_phase_sky_machine_crash_01` |
| barks.json | `bark_christian_boss_phase_sky_machine_crash_02` |
| barks.json | `bark_wayward_boss_phase_sky_machine_crash_01` |
| barks.json | `bark_wayward_boss_phase_sky_machine_crash_02` |
| barks.json | `bark_natalie_boss_phase_sky_machine_crash_01` |
| barks.json | `bark_natalie_boss_phase_sky_machine_crash_02` |
| barks.json | `bark_christian_ultimate_01` |
| barks.json | `bark_christian_ultimate_02` |
| barks.json | `bark_christian_ultimate_03` |
| barks.json | `bark_christian_devour_friendly_cast_01` |
| barks.json | `bark_christian_devour_friendly_cast_02` |
| barks.json | `bark_christian_summon_strike_fail_01` |
| barks.json | `bark_christian_summon_strike_fail_02` |
| barks.json | `bark_christian_last_stand_01` |
| barks.json | `bark_christian_last_stand_02` |
| barks.json | `bark_wayward_ultimate_01` |
| barks.json | `bark_wayward_ultimate_02` |
| barks.json | `bark_wayward_ultimate_03` |
| barks.json | `bark_wayward_turn_aside_01` |
| barks.json | `bark_wayward_turn_aside_02` |
| barks.json | `bark_wayward_turn_aside_03` |
| barks.json | `bark_wayward_send_back_01` |
| barks.json | `bark_wayward_send_back_02` |
| barks.json | `bark_wayward_send_back_03` |
| barks.json | `bark_wayward_consumed_01` |
| barks.json | `bark_wayward_consumed_02` |
| barks.json | `bark_wayward_disarm_01` |
| barks.json | `bark_wayward_disarm_02` |
| barks.json | `bark_natalie_ultimate_01` |
| barks.json | `bark_natalie_ultimate_02` |
| barks.json | `bark_natalie_ultimate_03` |
| barks.json | `bark_natalie_strike_the_line_01` |
| barks.json | `bark_natalie_strike_the_line_02` |
| barks.json | `bark_natalie_strike_the_line_03` |
| barks.json | `bark_natalie_thread_sever_01` |
| barks.json | `bark_natalie_thread_sever_02` |
| barks.json | `bark_natalie_fire_self_burn_01` |
| barks.json | `bark_natalie_fire_self_burn_02` |
| barks.json | `bark_christian_buy_scouting_slip_01` |
| barks.json | `bark_christian_buy_scouting_slip_02` |
| barks.json | `bark_wayward_buy_scouting_slip_01` |
| barks.json | `bark_wayward_buy_scouting_slip_02` |
| barks.json | `bark_natalie_buy_scouting_slip_01` |
| barks.json | `bark_natalie_buy_scouting_slip_02` |
| barks.json | `bark_christian_shop_witness_copy_desk_01` |
| barks.json | `bark_christian_shop_witness_copy_desk_02` |
| barks.json | `bark_wayward_shop_witness_copy_desk_01` |
| barks.json | `bark_wayward_shop_witness_copy_desk_02` |
| barks.json | `bark_natalie_shop_witness_copy_desk_01` |
| barks.json | `bark_natalie_shop_witness_copy_desk_02` |
| barks.json | `bark_christian_extract_01` |
| barks.json | `bark_christian_extract_02` |
| barks.json | `bark_wayward_extract_01` |
| barks.json | `bark_wayward_extract_02` |
| barks.json | `bark_natalie_extract_01` |
| barks.json | `bark_natalie_extract_02` |
| barks.json | `bark_christian_font_relight_01` |
| barks.json | `bark_wayward_font_relight_01` |
| barks.json | `bark_natalie_font_relight_01` |
| barks.json | `bark_christian_spawn_hooded_servant_01` |
| barks.json | `bark_wayward_spawn_hooded_servant_01` |
| barks.json | `bark_natalie_spawn_hooded_servant_01` |
| barks.json | `bark_christian_kill_hooded_servant_01` |
| barks.json | `bark_wayward_kill_hooded_servant_01` |
| barks.json | `bark_natalie_kill_hooded_servant_01` |
| barks.json | `bark_christian_spawn_hook_blade_elite_01` |
| barks.json | `bark_wayward_spawn_hook_blade_elite_01` |
| barks.json | `bark_natalie_spawn_hook_blade_elite_01` |
| barks.json | `bark_christian_shadow_chain_bound_01` |
| barks.json | `bark_wayward_shadow_chain_bound_01` |
| barks.json | `bark_natalie_shadow_chain_bound_01` |
| barks.json | `bark_christian_spawn_bead_thrower_01` |
| barks.json | `bark_wayward_spawn_bead_thrower_01` |
| barks.json | `bark_natalie_spawn_bead_thrower_01` |
| codex.json | `codex_enemy_hooded_servant` |
| codex.json | `codex_enemy_hook_blade_elite` |
| codex.json | `codex_enemy_shadow_chain_binder` |
| codex.json | `codex_enemy_bead_thrower` |
| codex.json | `codex_location_open_stacks` |
| codex.json | `codex_feature_scouting_slip` |
| codex.json | `codex_feature_witness_copy_desk` |
| codex.json | `codex_feature_library_closes_ranks` |
| codex.json | `codex_feature_toppling_charred_shelves` |
| codex.json | `codex_door_central_reading_hall` |
| codex.json | `codex_door_open_stacks` |
| codex.json | `codex_door_sky_machine_wreck` |
| codex.json | `codex_door_book_carved_pillars` |
| codex.json | `codex_hub_threshold_archive` |
| codex.json | `codex_hub_bronze_doors` |
| codex.json | `codex_hub_kayfa_lamp_vault` |
| codex.json | `codex_hub_copy_hall_exchange` |
| codex.json | `codex_hub_wardens_gallery` |
| codex.json | `codex_hub_infirmary` |
| codex.json | `codex_hub_parliament_notice_board` |
| codex.json | `codex_hub_wardrobe` |
| loading.json | `loading_narrow_passage` |
| loading.json | `loading_hooked_blade` |
| loading.json | `loading_false_future` |
| loading.json | `loading_chain_tightened` |
| loading.json | `loading_one_bird_too_late` |
| loading.json | `loading_ranks_closing` |
| loading.json | `loading_only_for_shelter` |
| loading.json | `loading_command_and_permission` |
| loading.json | `loading_borrowed_shadow` |
| loading.json | `loading_angled_blade` |
| loading.json | `loading_line_joining_hand` |
| loading.json | `loading_book_spared_flames` |
| loading.json | `loading_tip_jump` |
| loading.json | `loading_tip_codex` |
| loading.json | `loading_tip_repair` |
| loading.json | `loading_tip_revive` |
| loading.json | `loading_tip_scouting_slip` |
| loading.json | `loading_tip_witness_copy_desk` |
| loading.json | `loading_tip_font_relight` |
| loading.json | `loading_tip_sanctum` |
| loading.json | `loading_tip_wayward_disarm` |
| loading.json | `loading_tip_natalie_radiance` |
| loading.json | `loading_tip_natalie_thread` |
| loading.json | `loading_tip_natalie_self_burn` |
| loading.json | `loading_tip_natalie_rally` |
| loading.json | `loading_tip_christian_summon` |
| loading.json | `loading_tip_christian_devour` |
| loading.json | `loading_tip_christian_last_stand` |
| loading.json | `loading_tip_two_factions` |
| loading.json | `loading_tip_hooded_robe` |
| loading.json | `loading_tip_hook_blade` |
| loading.json | `loading_tip_shadow_chain` |
| loading.json | `loading_tip_bead_thrower` |
| loading.json | `loading_tip_echo_tells` |
| loading.json | `loading_tip_banner_cleanse` |
| loading.json | `loading_tip_ritual_douse` |

## Masked Eight masks

| id | origin | status |
|---|---|---|
| `codex_boss_masked_eight_mask_hare` | Role from design doc §9.2. Books name no species (doc v0.6 marks all eight game-defined) | Covered by doc approval |
| `codex_boss_masked_eight_mask_bull` | Role from design doc §9.2. Books name no species (doc v0.6 marks all eight game-defined) | Covered by doc approval |
| `codex_boss_masked_eight_mask_owl` | **Invented for the game, not from the books** | **Approved by the author (Tiny Tim), Oct 4, 2026** |
| `codex_boss_masked_eight_mask_wolf` | **Invented for the game, not from the books** | **Approved by the author (Tiny Tim), Oct 4, 2026** |
| `codex_boss_masked_eight_mask_ram` | **Invented for the game, not from the books** | **Approved by the author (Tiny Tim), Oct 4, 2026** |
| `codex_boss_masked_eight_mask_serpent` | **Invented for the game, not from the books** | **Approved by the author (Tiny Tim), Oct 4, 2026** |
| `codex_boss_masked_eight_mask_raven` | **Invented for the game, not from the books** | **Approved by the author (Tiny Tim), Oct 4, 2026** |
| `codex_boss_masked_eight_mask_boar` | **Invented for the game, not from the books** | **Approved by the author (Tiny Tim), Oct 4, 2026** |

Mask texts are unchanged since v2; in v3.1 only the six invented masks' sourceRefs changed (approval recorded). The fight now happens in the Open Stacks with pincer AI and the 50% sky-machine crash; that is described in `codex_boss_masked_eight` and the barks, not in the mask entries.

## §23 faith rules: how this content complies

- **The Teacher / Christ, apostles, Saint Michael, angels:** none appears in any bark, taunt, tip or loading quote. The Speaking Book's words appear once, as a codex excerpt (`codex_location_chamber_of_the_speaking_book`).
- **Speaking Book sanctum:** the codex and `loading_tip_sanctum` describe a quiet room that opens between rounds, with no combat, shop, Font, buffs or purchases. The Book is "only witnessed". The Font is now always placed in Ember-Rain Hollow. The Vision Pool (a paid preview beside the Book) is retired.
- **Servant host (new):** framed as counterfeit and corrupted. Hooded Servants are smoke wearing a robe that "belongs to no order and keeps no rule"; nobody was ever inside. Bead-Throwers throw *glass eye-beads of false prophecy* (B1 ch32), stamped underfoot; they are never strung, counted, held or prayed with, and no line compares them to devotional objects. No monk/friar/cowl/rosary vocabulary is used (validator scans for it).
- **Wrath vs. mercy (Wayward):** Turn Aside is the default and its barks protect others. Every Send Back bark voices the cost ("The arm.", "That cost me.", "the scar opens"). Consumed barks are horror at hitting allies, not triumph. Disarm barks offer an exit ("Go home").
- **Christian's last stand:** written as a last lunge, not a revive ("One more step. One more cut."; "Remembered or not. Here.", echoing letting go of the demand to be remembered).
- **Natalie's ultimate:** a rally ("Get up. All of you."), no reveal or providence claim.
- **Walter / PERSON wheel:** the hub vignette quotes the book's four wheel words but doesn't name Walter, and no line calls a person a weapon (§26 item 22).
- **Prayer, hymns, sacraments, Crown, Ruth, Peter:** unchanged from v2: none used as mechanics, items or punchlines. Tavern Toss is not referenced; the two ale-adjacent taunts (10, 17) are not drunk gags.
- **Gore / Teen, non-canon:** no gore; servants are smoke and bindings; no line places the heroes in the books' timeline.

## Barks

| id | speaker | trigger | text |
|---|---|---|---|
| `bark_christian_round_start_01` | christian | round_start | Same line. Same stones. Hold. |
| `bark_christian_round_start_02` | christian | round_start | Mark the turns. Nobody separates without a route. |
| `bark_christian_round_start_03` | christian | round_start | They keep coming. So do we. |
| `bark_christian_round_start_04` | christian | round_start | Summon it. Don't panic it. |
| `bark_christian_round_start_05` | christian | round_start | Backs to the shelves. Make them come to us. |
| `bark_christian_low_health_01` | christian | low_health | Flame's shortening. Focus. |
| `bark_christian_low_health_02` | christian | low_health | Bleeding. Still standing. |
| `bark_christian_low_health_03` | christian | low_health | Not yet. Not to them. |
| `bark_christian_low_health_04` | christian | low_health | I won't surrender to the demon. |
| `bark_christian_low_health_05` | christian | low_health | Bread later. Fight now. |
| `bark_christian_kill_01` | christian | kill | Down. |
| `bark_christian_kill_02` | christian | kill | One less. |
| `bark_christian_kill_03` | christian | kill | Monument stones weighed more. |
| `bark_christian_kill_04` | christian | kill | Smoke. Not a body. |
| `bark_christian_kill_05` | christian | kill | Next. |
| `bark_christian_buy_01` | christian | buy | Heavier than camp tools. Better balanced. |
| `bark_christian_buy_02` | christian | buy | Spend it. Valor's no use in a pocket. |
| `bark_christian_buy_03` | christian | buy | A tool won't make us free. It'll keep us alive. |
| `bark_christian_buy_04` | christian | buy | Lamp's lit. Keep it lit. |
| `bark_christian_buy_05` | christian | buy | Good. Now hold. |
| `bark_christian_door_open_01` | christian | door_open | Open. Tie a strip at the turn. |
| `bark_christian_door_open_02` | christian | door_open | New ground, new thresholds. Watch both. |
| `bark_christian_door_open_03` | christian | door_open | Through. Stay in sight. |
| `bark_christian_door_open_04` | christian | door_open | Remember the way back. |
| `bark_christian_door_open_05` | christian | door_open | It's open. They'll use it too. |
| `bark_christian_boss_intro_masked_eight_01` | christian | boss_intro_masked_eight | Eight. Count them. Keep counting. |
| `bark_christian_boss_intro_masked_eight_02` | christian | boss_intro_masked_eight | Masks. Whatever's under them isn't a face. |
| `bark_christian_boss_intro_masked_eight_03` | christian | boss_intro_masked_eight | Spread the cuts. Drop one, the rest get worse. |
| `bark_christian_boss_intro_masked_eight_04` | christian | boss_intro_masked_eight | They hunted a scholar through these stacks. Let them try us. |
| `bark_christian_boss_intro_ship_wrecked_soul_01` | christian | boss_intro_ship_wrecked_soul | Don't eat anything he offers. |
| `bark_christian_boss_intro_ship_wrecked_soul_02` | christian | boss_intro_ship_wrecked_soul | True words. That doesn't make him good. |
| `bark_christian_boss_intro_ship_wrecked_soul_03` | christian | boss_intro_ship_wrecked_soul | Some guide. |
| `bark_wayward_round_start_01` | wayward | round_start | Another round! I'd call for ale, but the barman is an Orc. |
| `bark_wayward_round_start_02` | wayward | round_start | Gentlemen of the horde, and I use both words loosely. |
| `bark_wayward_round_start_03` | wayward | round_start | The most disappointing royal court in three worlds, and still they want an audience. |
| `bark_wayward_round_start_04` | wayward | round_start | Steel up, friends. History is watching, and history gossips. |
| `bark_wayward_round_start_05` | wayward | round_start | Shall we? I stand by my chronology. |
| `bark_wayward_low_health_01` | wayward | low_health | I've been swallowed by a serpent. This is merely rude. |
| `bark_wayward_low_health_02` | wayward | low_health | A small hole. A dramatic hole, but small. |
| `bark_wayward_low_health_03` | wayward | low_health | Grief's rising. It doesn't get to choose for me. |
| `bark_wayward_low_health_04` | wayward | low_health | Could have been worse. Could have been shark-bait. |
| `bark_wayward_low_health_05` | wayward | low_health | Someone fetch my dignity. It's under that Orc. |
| `bark_wayward_kill_01` | wayward | kill | My compliments to your armorer. All six eras of him. |
| `bark_wayward_kill_02` | wayward | kill | And that, my friend, is called a riposte. |
| `bark_wayward_kill_03` | wayward | kill | It's done. Lower the blade. |
| `bark_wayward_kill_04` | wayward | kill | Poor manners, dying mid-sentence. |
| `bark_wayward_kill_05` | wayward | kill | That's one. Applause may resume. |
| `bark_wayward_buy_01` | wayward | buy | A tool whose principal defect is its enthusiasm. |
| `bark_wayward_buy_02` | wayward | buy | Charge it to my father. He'll adore that. |
| `bark_wayward_buy_03` | wayward | buy | At last, something in this library I can afford. |
| `bark_wayward_buy_04` | wayward | buy | Fine craftsmanship. Dreadful return policy. |
| `bark_wayward_buy_05` | wayward | buy | Sold, to the exiled gentleman with excellent taste. |
| `bark_wayward_door_open_01` | wayward | door_open | Ah, a door. The only thing in Barbelo honest enough to call itself an exit. |
| `bark_wayward_door_open_02` | wayward | door_open | After you. No, truly, I insist. Orcs first. |
| `bark_wayward_door_open_03` | wayward | door_open | I see the plan has achieved its promised simplicity. |
| `bark_wayward_door_open_04` | wayward | door_open | Mind the step. And the shelf. And whatever lives on the shelf. |
| `bark_wayward_door_open_05` | wayward | door_open | Every door here leads somewhere. Pity it's so rarely somewhere better. |
| `bark_wayward_boss_intro_masked_eight_01` | wayward | boss_intro_masked_eight | Eight masks and not one decent face among them. |
| `bark_wayward_boss_intro_masked_eight_02` | wayward | boss_intro_masked_eight | A hare, a bull... is this an ambush or a menagerie? |
| `bark_wayward_boss_intro_masked_eight_03` | wayward | boss_intro_masked_eight | Strike them evenly, friends. Favoritism makes them furious. |
| `bark_wayward_boss_intro_masked_eight_04` | wayward | boss_intro_masked_eight | Prophecy from a masked assassin mid-swing deserves poor manners. |
| `bark_wayward_boss_intro_ship_wrecked_soul_01` | wayward | boss_intro_ship_wrecked_soul | My rescuer! Still tying knots from my father's fleet? |
| `bark_wayward_boss_intro_ship_wrecked_soul_02` | wayward | boss_intro_ship_wrecked_soul | A man who knows my dead before we meet? I leave by the nearest exit. |
| `bark_wayward_boss_intro_ship_wrecked_soul_03` | wayward | boss_intro_ship_wrecked_soul | Keep your apples. I've seen what they do in water. |
| `bark_natalie_round_start_01` | natalie | round_start | Until my dying breath. Let's go. |
| `bark_natalie_round_start_02` | natalie | round_start | Books, wake up. We have company. |
| `bark_natalie_round_start_03` | natalie | round_start | Watch the thresholds, not the voices. |
| `bark_natalie_round_start_04` | natalie | round_start | They want obedience without judgment. They get neither. |
| `bark_natalie_round_start_05` | natalie | round_start | Page by page. Hold the hall. |
| `bark_natalie_low_health_01` | natalie | low_health | Can't... breathe... still here. |
| `bark_natalie_low_health_02` | natalie | low_health | The Lothen's shrieking. I need cover! |
| `bark_natalie_low_health_03` | natalie | low_health | Too much light. Not enough blood. |
| `bark_natalie_low_health_04` | natalie | low_health | Don't decide for me. I'm getting up. |
| `bark_natalie_low_health_05` | natalie | low_health | My voice will not be silenced. |
| `bark_natalie_kill_01` | natalie | kill | Back to the dark with you. |
| `bark_natalie_kill_02` | natalie | kill | Binding cut. |
| `bark_natalie_kill_03` | natalie | kill | Watch me. |
| `bark_natalie_kill_04` | natalie | kill | Shelved. |
| `bark_natalie_kill_05` | natalie | kill | Read that. |
| `bark_natalie_buy_01` | natalie | buy | A few minutes where nothing decides for me. Worth it. |
| `bark_natalie_buy_02` | natalie | buy | Rescued from the pulp. |
| `bark_natalie_buy_03` | natalie | buy | Paid. And no priest writing down what I touched. |
| `bark_natalie_buy_04` | natalie | buy | It answers me. Let's see what it shows. |
| `bark_natalie_buy_05` | natalie | buy | Fine. Mine now. |
| `bark_natalie_door_open_01` | natalie | door_open | The books are whispering on the other side. |
| `bark_natalie_door_open_02` | natalie | door_open | Left after the statue, right where it smells of rain. |
| `bark_natalie_door_open_03` | natalie | door_open | Something in there is reading us back. |
| `bark_natalie_door_open_04` | natalie | door_open | New aisle, new liars. Compare everything. |
| `bark_natalie_door_open_05` | natalie | door_open | It's open. Don't look for the ceiling. |
| `bark_natalie_boss_intro_masked_eight_01` | natalie | boss_intro_masked_eight | Eight masks. Light shows the bindings. Watch me. |
| `bark_natalie_boss_intro_masked_eight_02` | natalie | boss_intro_masked_eight | Corrupted creatures in black armor. Nobody's under there. |
| `bark_natalie_boss_intro_masked_eight_03` | natalie | boss_intro_masked_eight | They always split. Watch both flanks, not just the masks. |
| `bark_natalie_boss_intro_masked_eight_04` | natalie | boss_intro_masked_eight | You don't get this library. |
| `bark_natalie_boss_intro_ship_wrecked_soul_01` | natalie | boss_intro_ship_wrecked_soul | You. Your apples tasted ordinary. That was the trick. |
| `bark_natalie_boss_intro_ship_wrecked_soul_02` | natalie | boss_intro_ship_wrecked_soul | Your shadow points away from the light. |
| `bark_natalie_boss_intro_ship_wrecked_soul_03` | natalie | boss_intro_ship_wrecked_soul | I'm ready to decide what I do. Not what you're owed. |
| `bark_narrator_boss_intro_masked_eight_01` | narrator | boss_intro_masked_eight | The Open Stacks fall silent. Somewhere in the dark, a golden goblet slides across the floor. |
| `bark_narrator_boss_intro_masked_eight_02` | narrator | boss_intro_masked_eight | Eight figures walk out of the darkness: armored, robed almost wholly in black, wearing terrible animal masks of corrupted creatures. |
| `bark_narrator_boss_intro_masked_eight_03` | narrator | boss_intro_masked_eight | They close from both sides. They have a method, and they mean for no one to leave this place alive. |
| `bark_narrator_boss_intro_masked_eight_04` | narrator | boss_intro_masked_eight | THE MASKED EIGHT. Servants of the Dreadful King. Not bodies. Strike the bindings. |
| `bark_narrator_boss_intro_masked_eight_05` | narrator | boss_intro_masked_eight | The hare-mask quickens. The bull-mask sets its guard. Fell one, and the others grow fiercer. |
| `bark_narrator_boss_phase_sky_machine_crash_01` | narrator | boss_phase_sky_machine_crash | Above the stacks, one of the great flying machines tilts and falls. |
| `bark_narrator_boss_phase_sky_machine_crash_02` | narrator | boss_phase_sky_machine_crash | It strikes the Library. The grand bookshelf tumbles down, and fire floods the aisles. |
| `bark_narrator_boss_phase_sky_machine_crash_03` | narrator | boss_phase_sky_machine_crash | Run, and keep fighting. They are still coming from both sides. |
| `bark_christian_boss_phase_sky_machine_crash_01` | christian | boss_phase_sky_machine_crash | Down! Then move! |
| `bark_christian_boss_phase_sky_machine_crash_02` | christian | boss_phase_sky_machine_crash | Fire's coming. Keep cutting. |
| `bark_wayward_boss_phase_sky_machine_crash_01` | wayward | boss_phase_sky_machine_crash | Who parked that there? |
| `bark_wayward_boss_phase_sky_machine_crash_02` | wayward | boss_phase_sky_machine_crash | The ceiling has opinions! Run! |
| `bark_natalie_boss_phase_sky_machine_crash_01` | natalie | boss_phase_sky_machine_crash | The shelf's coming down. Move! |
| `bark_natalie_boss_phase_sky_machine_crash_02` | natalie | boss_phase_sky_machine_crash | Stay ahead of the fire. Don't lose them. |
| `bark_christian_ultimate_01` | christian | ultimate | Narrow passage. Nothing gets through. |
| `bark_christian_ultimate_02` | christian | ultimate | Behind me. All of you. |
| `bark_christian_ultimate_03` | christian | ultimate | Hold the passage. |
| `bark_christian_devour_friendly_cast_01` | christian | devour_friendly_cast | Sorry. The sword ate that. |
| `bark_christian_devour_friendly_cast_02` | christian | devour_friendly_cast | Step back. It's hungry. |
| `bark_christian_summon_strike_fail_01` | christian | summon_strike_fail | Not in a panic. Breathe. |
| `bark_christian_summon_strike_fail_02` | christian | summon_strike_fail | It won't come. Steady first. |
| `bark_christian_last_stand_01` | christian | last_stand | Remembered or not. Here. |
| `bark_christian_last_stand_02` | christian | last_stand | One more step. One more cut. |
| `bark_wayward_ultimate_01` | wayward | ultimate | My father's road. Stay on our side of it. |
| `bark_wayward_ultimate_02` | wayward | ultimate | No one crosses. Not on foot, not by magic. |
| `bark_wayward_ultimate_03` | wayward | ultimate | Hold, old sword. Just this road. |
| `bark_wayward_turn_aside_01` | wayward | turn_aside | Not back at you. Up and away. |
| `bark_wayward_turn_aside_02` | wayward | turn_aside | Into the wall, where it can't hurt anyone. |
| `bark_wayward_turn_aside_03` | wayward | turn_aside | Nobody gets hit today. Well. Nobody else. |
| `bark_wayward_send_back_01` | wayward | send_back | Return to sender... ah. The arm. |
| `bark_wayward_send_back_02` | wayward | send_back | There. Yours. That cost me. |
| `bark_wayward_send_back_03` | wayward | send_back | Back to you, and the scar opens. Worth it? Ask me later. |
| `bark_wayward_consumed_01` | wayward | consumed | I'm hitting my own people. Stop. Stop. |
| `bark_wayward_consumed_02` | wayward | consumed | This anger isn't mine to keep. Let it go. |
| `bark_wayward_disarm_01` | wayward | disarm | I'll take that. You won't need it. |
| `bark_wayward_disarm_02` | wayward | disarm | Your sword, sir. Go home. |
| `bark_natalie_ultimate_01` | natalie | ultimate | Until my dying breath! With me! |
| `bark_natalie_ultimate_02` | natalie | ultimate | Get up. All of you. We're not done. |
| `bark_natalie_ultimate_03` | natalie | ultimate | Their voices don't get you. Not now. |
| `bark_natalie_strike_the_line_01` | natalie | strike_the_line | There's the line. Cut. |
| `bark_natalie_strike_the_line_02` | natalie | strike_the_line | Not the body. The binding. |
| `bark_natalie_strike_the_line_03` | natalie | strike_the_line | Hand and darkness. Apart. |
| `bark_natalie_thread_sever_01` | natalie | thread_sever | Thread's through. Tether's gone. |
| `bark_natalie_thread_sever_02` | natalie | thread_sever | Chain cut. |
| `bark_natalie_fire_self_burn_01` | natalie | fire_self_burn | Ah! Hold on. Hold on. |
| `bark_natalie_fire_self_burn_02` | natalie | fire_self_burn | It's in my hand. I'm not letting go. |
| `bark_christian_buy_scouting_slip_01` | christian | buy_scouting_slip | Bird's off. We'll know. |
| `bark_christian_buy_scouting_slip_02` | christian | buy_scouting_slip | Tell us what's coming. |
| `bark_wayward_buy_scouting_slip_01` | wayward | buy_scouting_slip | Fly, little bird! Bring gossip. |
| `bark_wayward_buy_scouting_slip_02` | wayward | buy_scouting_slip | Five hundred Valor for a paper bird. Cheaper than a herald. |
| `bark_natalie_buy_scouting_slip_01` | natalie | buy_scouting_slip | Next round's name. Let's read it. |
| `bark_natalie_buy_scouting_slip_02` | natalie | buy_scouting_slip | Right century this time, please. |
| `bark_christian_shop_witness_copy_desk_01` | christian | shop_witness_copy_desk | Twice the price. Still worth it. |
| `bark_christian_shop_witness_copy_desk_02` | christian | shop_witness_copy_desk | Pay him. Don't ask. |
| `bark_wayward_shop_witness_copy_desk_01` | wayward | shop_witness_copy_desk | Double price! The custodian and I would get on. |
| `bark_wayward_shop_witness_copy_desk_02` | wayward | shop_witness_copy_desk | Does he ever speak? I like him already. |
| `bark_natalie_shop_witness_copy_desk_01` | natalie | shop_witness_copy_desk | That book survived the fire. I'm not touching it. |
| `bark_natalie_shop_witness_copy_desk_02` | natalie | shop_witness_copy_desk | Pay and go. Let it keep its clasps. |
| `bark_christian_extract_01` | christian | extract | Doors are open. We go. |
| `bark_christian_extract_02` | christian | extract | Take what we carry. Leave. |
| `bark_wayward_extract_01` | wayward | extract | Exit, stage left, with the loot. |
| `bark_wayward_extract_02` | wayward | extract | A tactical departure! My favorite kind. |
| `bark_natalie_extract_01` | natalie | extract | Out. Now. Before the aisles move. |
| `bark_natalie_extract_02` | natalie | extract | Salome's holding the door. Go. |
| `bark_christian_font_relight_01` | christian | font_relight | Three breaths. Keep them off me. |
| `bark_wayward_font_relight_01` | wayward | font_relight | Count to three for me, friends. Out loud, if you love me. |
| `bark_natalie_font_relight_01` | natalie | font_relight | Three seconds. Don't let them reach the basin. |
| `bark_christian_spawn_hooded_servant_01` | christian | spawn_hooded_servant | Robes. Smoke inside. |
| `bark_wayward_spawn_hooded_servant_01` | wayward | spawn_hooded_servant | Ah, the robed gentlemen. Nobody home, as usual. |
| `bark_natalie_spawn_hooded_servant_01` | natalie | spawn_hooded_servant | Hooded ones. Shred the robes or they feed the rest. |
| `bark_christian_kill_hooded_servant_01` | christian | kill_hooded_servant | Robe's cut. Nothing left. |
| `bark_wayward_kill_hooded_servant_01` | wayward | kill_hooded_servant | And the cloak goes to the tailor, in strips. |
| `bark_natalie_kill_hooded_servant_01` | natalie | kill_hooded_servant | Robe shredded. Nobody's getting taller. |
| `bark_christian_spawn_hook_blade_elite_01` | christian | spawn_hook_blade_elite | Hook-blade. It's going for the tables. |
| `bark_wayward_spawn_hook_blade_elite_01` | wayward | spawn_hook_blade_elite | That fellow wants the books, not me. I'm wounded. |
| `bark_natalie_spawn_hook_blade_elite_01` | natalie | spawn_hook_blade_elite | Hook-blade! Guard the records! |
| `bark_christian_shadow_chain_bound_01` | christian | shadow_chain_bound | Chain. Walk into it. |
| `bark_wayward_shadow_chain_bound_01` | wayward | shadow_chain_bound | Chained! Very well, I'll come closer, then. |
| `bark_natalie_shadow_chain_bound_01` | natalie | shadow_chain_bound | It's binding my casts. Go toward it. |
| `bark_christian_spawn_bead_thrower_01` | christian | spawn_bead_thrower | Beads. Lies. Step on them. |
| `bark_wayward_spawn_bead_thrower_01` | wayward | spawn_bead_thrower | Fortune-telling mid-fight? Poor manners. |
| `bark_natalie_spawn_bead_thrower_01` | natalie | spawn_bead_thrower | Those futures are fake. Stomp the beads. |
| `wayward_taunt_joke_01` | wayward | taunt_jokes | Over here! I'm told I have a very punchable face. Mostly by my father. |
| `wayward_taunt_joke_02` | wayward | taunt_jokes | Come, come! I've faced better armor at a costume ball. |
| `wayward_taunt_joke_03` | wayward | taunt_jokes | Your armor is a triumph. Six centuries and not one tailor. |
| `wayward_taunt_joke_04` | wayward | taunt_jokes | I'd surrender, but I seem to have misplaced the paperwork. |
| `wayward_taunt_joke_05` | wayward | taunt_jokes | Fear not, I'll go easy on you. I always do. It's a dreadful habit. |
| `wayward_taunt_joke_06` | wayward | taunt_jokes | This way, gentlemen! The prince is receiving visitors, and he has nothing to offer but steel. |
| `wayward_taunt_joke_07` | wayward | taunt_jokes | A sea serpent swallowed me once. Frankly, you're a step down. |
| `wayward_taunt_joke_08` | wayward | taunt_jokes | Please, form an orderly queue. I'm exiled, not unreasonable. |
| `wayward_taunt_joke_09` | wayward | taunt_jokes | My father banished me for being insufferable. Allow me to demonstrate. |
| `wayward_taunt_joke_10` | wayward | taunt_jokes | Is that a war cry, or did the ale disagree with you? |
| `wayward_taunt_joke_11` | wayward | taunt_jokes | I've been insulted by finer swords and better grammar. |
| `wayward_taunt_joke_12` | wayward | taunt_jokes | Yield now and I'll mention you kindly in my memoirs. It's a very short chapter. |
| `wayward_taunt_joke_13` | wayward | taunt_jokes | Do your worst! I'm told my worst is already behind me. |
| `wayward_taunt_joke_14` | wayward | taunt_jokes | Come along! I promise to stop the moment you do. |
| `wayward_taunt_joke_15` | wayward | taunt_jokes | Put down the cleaver and walk away. No? Then dance with me. |
| `wayward_taunt_joke_16` | wayward | taunt_jokes | I'd tell you a joke about Orcs, but you'd only bring forty friends to hear it. |
| `wayward_taunt_joke_17` | wayward | taunt_jokes | I've lost a kingdom, a father and a perfectly good tankard. You'll find me hard to frighten. |
| `wayward_taunt_joke_18` | wayward | taunt_jokes | Behold, the finest swordsman in three worlds! Two of them didn't vote. |
| `wayward_taunt_joke_19` | wayward | taunt_jokes | Bring your masks! I collect them. Not literally. Mostly. |
| `wayward_taunt_joke_20` | wayward | taunt_jokes | Laugh with me, friends. It's that or weep, and I've wept enough for one lifetime. |

## Codex (index)

| id | sourceRef |
|---|---|
| `codex_enemy_orc_grunt` | eaebe9.txt:L10856 (B2 ch40); ab29b6.txt:L2205 (B1 ch14) |
| `codex_enemy_orc_shieldbearer` | [EXTRAPOLATED] subtype invented per design doc §8.2/§23.1; based on the Orc line of swords and spears at eaebe9.txt:L10856 (B2 ch40) |
| `codex_enemy_orc_spearman` | [EXTRAPOLATED] per design doc §8.2 'three spears' (B2 ch40); behavior invented |
| `codex_enemy_orc_archer` | eaebe9.txt:L10856 (B2 ch40) |
| `codex_enemy_orc_banner_dragger` | eaebe9.txt:L10856 (B2 ch40); buff-cleanse aura per design doc v0.6 §8.2, §26 item 12 |
| `codex_enemy_cultist_invoker` | ab29b6.txt:L2839 (B1 ch26) |
| `codex_enemy_cultist_ritualist` | ab29b6.txt:L2837 (B1 ch26); douse interrupt per design doc v0.6 §9.1 (Cultist Rite), §26 item 12; hold-Interact douse per Chief of Staff ruling, Oct 4, 2026 |
| `codex_enemy_masked_servant` | ab29b6.txt:L1967 (B1 ch12); ab29b6.txt:L3167 (B1 ch32) |
| `codex_enemy_winged_servant` | eaebe9.txt:L2860 (B2 ch12); eaebe9.txt:L2922 (B2 ch12) |
| `codex_enemy_gray_hound` | eaebe9.txt:L5930 (B2 ch23) |
| `codex_enemy_skeleton` | eaebe9.txt:L5930 (B2 ch23); eaebe9.txt:L5932 (B2 ch23) |
| `codex_enemy_axe_creature` | eaebe9.txt:L5898 (B2 ch23); eaebe9.txt:L5910 (B2 ch23) |
| `codex_enemy_giant_spider` | eaebe9.txt:L7416 (B2 ch27); Library placement extrapolated (non-canon horde mode) |
| `codex_enemy_borrowed_courier` | eaebe9.txt:L2772 (B2 ch11); eaebe9.txt:L2778 (B2 ch11) |
| `codex_enemy_iron_masked_servant` | eaebe9.txt:L7330 (B2 ch27); eaebe9.txt:L9440 (B2 ch35) |
| `codex_enemy_white_shelled_servant` | eaebe9.txt:L8468 (B2 ch31); eaebe9.txt:L8574 (B2 ch31); freeing mechanic per §8.2/§23 |
| `codex_enemy_magisterium_veiled_officer` | ab29b6.txt:L331 (B1 ch1); counterfeit framing per §23 |
| `codex_enemy_wraith_standard_bearer` | eaebe9.txt:L7438 (B2 ch27); eaebe9.txt:L9480 (B2 ch35); eaebe9.txt:L7484 (B2 ch27) |
| `codex_enemy_echo` | eaebe9.txt:L2512 (B2 ch10); eaebe9.txt:L4004 (B2 ch15); eaebe9.txt:L2552 (B2 ch10); imperative-bark and wrong-way-shadow tells, no magic reveal, per design doc v0.6 §8.2, §26 item 12 |
| `codex_enemy_hooded_servant` | ab29b6.txt:L3167 (B1 ch32); ab29b6.txt:L3169 (B1 ch32); robe-shred rule per design doc v0.6 §8.2; [FAITH RULE: FINAL, §23] counterfeit, not a religious habit; ab29b6.txt:L3169 (B1 ch32); master per Chief of Staff ruling, Oct 4, 2026 |
| `codex_enemy_hook_blade_elite` | ab29b6.txt:L3149 (B1 ch31); ab29b6.txt:L3163 (B1 ch32); ab29b6.txt:L3163 (B1 ch32); guard break and record targeting per design doc v0.6 §8.2; ab29b6.txt:L3169 (B1 ch32); master per Chief of Staff ruling, Oct 4, 2026 |
| `codex_enemy_shadow_chain_binder` | ab29b6.txt:L3193 (B1 ch32); ab29b6.txt:L3195 (B1 ch32); silence and move-toward escape per design doc v0.6 §8.2; ab29b6.txt:L3169 (B1 ch32); master per Chief of Staff ruling, Oct 4, 2026; ab29b6.txt:L3197 (B1 ch32) |
| `codex_enemy_bead_thrower` | ab29b6.txt:L3165 (B1 ch32); ab29b6.txt:L3165 (B1 ch32); fake hazards and allies, stomp to clear, per design doc v0.6 §8.2; [FAITH RULE: FINAL, §23] glass eye-beads of false prophecy, never strung or counted; ab29b6.txt:L3169 (B1 ch32); master per Chief of Staff ruling, Oct 4, 2026; ab29b6.txt:L3175 (B1 ch32) |
| `codex_boss_masked_eight` | ab29b6.txt:L1967 (B1 ch12); ab29b6.txt:L1967 (B1 ch12); [EXTRAPOLATED] Open Stacks arena, pincer AI, mask roles, shared HP and the 50% sky-machine crash per design doc v0.6 §9.2, §11.1; 'servants, not bodies' from eaebe9.txt:L5900 (B2 ch23) |
| `codex_boss_ship_wrecked_soul_projection` | ab29b6.txt:L1645 (B1 ch8); ab29b6.txt:L1681 (B1 ch8); ab29b6.txt:L1685 (B1 ch8) |
| `codex_boss_masked_eight_mask_hare` | [DESIGN DOC §9.2] mask role named in the doc ('hare = speed, bull = guard'); the books name no mask species (ab29b6.txt:L1967 (B1 ch12)); visual details [INVENTED FOR THE GAME] |
| `codex_boss_masked_eight_mask_bull` | [DESIGN DOC §9.2] mask role named in the doc ('hare = speed, bull = guard'); the books name no mask species (ab29b6.txt:L1967 (B1 ch12)); visual details [INVENTED FOR THE GAME] |
| `codex_boss_masked_eight_mask_owl` | [INVENTED FOR THE GAME, NOT FROM THE BOOKS; APPROVED BY THE AUTHOR (Tiny Tim), Oct 4, 2026] mask 'owl' (slow, ranged) is defined in src/game/data/enemies.ts MASKS and listed as game-defined in design doc v0.6 §9.2; not named in the books; masked figures per ab29b6.txt:L1967 (B1 ch12); smoke beneath the mask per ab29b6.txt:L3167 (B1 ch32) |
| `codex_boss_masked_eight_mask_wolf` | [INVENTED FOR THE GAME, NOT FROM THE BOOKS; APPROVED BY THE AUTHOR (Tiny Tim), Oct 4, 2026] mask 'wolf' (fast, hard-hitting melee) is defined in src/game/data/enemies.ts MASKS and listed as game-defined in design doc v0.6 §9.2; not named in the books; masked figures per ab29b6.txt:L1967 (B1 ch12); smoke beneath the mask per ab29b6.txt:L3167 (B1 ch32) |
| `codex_boss_masked_eight_mask_ram` | [INVENTED FOR THE GAME, NOT FROM THE BOOKS; APPROVED BY THE AUTHOR (Tiny Tim), Oct 4, 2026] mask 'ram' (guarding, heavy melee) is defined in src/game/data/enemies.ts MASKS and listed as game-defined in design doc v0.6 §9.2; not named in the books; masked figures per ab29b6.txt:L1967 (B1 ch12); smoke beneath the mask per ab29b6.txt:L3167 (B1 ch32) |
| `codex_boss_masked_eight_mask_serpent` | [INVENTED FOR THE GAME, NOT FROM THE BOOKS; APPROVED BY THE AUTHOR (Tiny Tim), Oct 4, 2026] mask 'serpent' (ranged) is defined in src/game/data/enemies.ts MASKS and listed as game-defined in design doc v0.6 §9.2; not named in the books; masked figures per ab29b6.txt:L1967 (B1 ch12); smoke beneath the mask per ab29b6.txt:L3167 (B1 ch32) |
| `codex_boss_masked_eight_mask_raven` | [INVENTED FOR THE GAME, NOT FROM THE BOOKS; APPROVED BY THE AUTHOR (Tiny Tim), Oct 4, 2026] mask 'raven' (fast, ranged) is defined in src/game/data/enemies.ts MASKS and listed as game-defined in design doc v0.6 §9.2; not named in the books; masked figures per ab29b6.txt:L1967 (B1 ch12); smoke beneath the mask per ab29b6.txt:L3167 (B1 ch32) |
| `codex_boss_masked_eight_mask_boar` | [INVENTED FOR THE GAME, NOT FROM THE BOOKS; APPROVED BY THE AUTHOR (Tiny Tim), Oct 4, 2026] mask 'boar' (heaviest melee damage) is defined in src/game/data/enemies.ts MASKS and listed as game-defined in design doc v0.6 §9.2; not named in the books; masked figures per ab29b6.txt:L1967 (B1 ch12); smoke beneath the mask per ab29b6.txt:L3167 (B1 ch32) |
| `codex_location_bronze_doors_landing` | eaebe9.txt:L3758 (B2 ch15); start zone per design doc v0.6 §11.1; framing per §2.1 (non-canon horde premise) |
| `codex_location_central_reading_hall` | ab29b6.txt:L1401 (B1 ch7); ab29b6.txt:L1409 (B1 ch7); ab29b6.txt:L1413 (B1 ch7); quiet door per design doc v0.6 §11.1 |
| `codex_location_theological_stacks` | ab29b6.txt:L1439 (B1 ch7); ab29b6.txt:L1429 (B1 ch7) |
| `codex_location_extinct_kingdoms_wing` | ab29b6.txt:L1439 (B1 ch7); statues per design doc §11.1 [EXTRAPOLATED]; Grand Door per design doc v0.6 §11.1 |
| `codex_location_paper_bird_loft` | ab29b6.txt:L1439 (B1 ch7); Catalogue Slip and Scouting Slip per design doc v0.6 §11.1 |
| `codex_location_banquet_hall` | ab29b6.txt:L1639 (B1 ch8); ab29b6.txt:L1641 (B1 ch8) |
| `codex_location_burned_wing` | eaebe9.txt:L2960 (B2 ch12); eaebe9.txt:L2998 (B2 ch12); zone contents per design doc v0.6 §11.1 |
| `codex_location_chamber_of_the_speaking_book` | ab29b6.txt:L1479 (B1 ch7); quiet sanctum per design doc v0.6 §11.1; [FAITH RULE: FINAL, §23] Speaking Book non-interactive; codex excerpt only |
| `codex_location_open_stacks` | ab29b6.txt:L1965 (B1 ch12); [INVENTED] Arc Repeater turret origin; arena and desk per design doc v0.6 §11.1 |
| `codex_feature_storm_tempering_font` | ab29b6.txt:L1187 (B1 ch5); Font, relight step and placement per design doc v0.6 §10.5, §11.1 |
| `codex_feature_paper_bird_catalogue` | ab29b6.txt:L1439 (B1 ch7); mystery-box mechanic per design doc §10.4; relocation desk 2 per design doc v0.6 §11.1 |
| `codex_feature_crashed_sky_machine` | ab29b6.txt:L1267 (B1 ch6); ab29b6.txt:L1967 (B1 ch12); [INVENTED] Dominion Armory cargo per design doc v0.6 §10.9, §11.1 |
| `codex_feature_scouting_slip` | ab29b6.txt:L1439 (B1 ch7); Scouting Slip (replaces the Vision Pool) per design doc v0.6 §11.1, §26 item 10; once per round per Chief of Staff ruling, Oct 4, 2026 |
| `codex_feature_witness_copy_desk` | eaebe9.txt:L2998 (B2 ch12); eaebe9.txt:L3004 (B2 ch12); [INVENTED] custodian, 2x price and Kayfa's Silver Blade per design doc v0.6 §11.1, §26 item 9 |
| `codex_feature_library_closes_ranks` | ab29b6.txt:L3185 (B1 ch32); ab29b6.txt:L3187 (B1 ch32); trap per design doc v0.6 §10.8 (no crush, intact Library only) |
| `codex_feature_toppling_charred_shelves` | eaebe9.txt:L2960 (B2 ch12); trap per design doc v0.6 §10.8 (Burned Wing only) |
| `codex_door_bronze_doors` | eaebe9.txt:L3768 (B2 ch15); eaebe9.txt:L3788 (B2 ch15); extraction at the start zone per design doc v0.6 §9, §11.1 |
| `codex_door_theological_stacks` | ab29b6.txt:L1439 (B1 ch7); cost per design doc §11.1 |
| `codex_door_extinct_kingdoms_wing` | ab29b6.txt:L1439 (B1 ch7); cost per design doc §11.1 |
| `codex_door_paper_bird_loft` | ab29b6.txt:L1439 (B1 ch7); cost per design doc §11.1; Scouting Slip per design doc v0.6 §11.1 |
| `codex_door_banquet_hall` | ab29b6.txt:L1639 (B1 ch8); cost and adjacency per design doc v0.6 §11.1 |
| `codex_door_burned_wing` | eaebe9.txt:L2960 (B2 ch12); cost and Catalogue Slip requirement per design doc v0.6 §11.1 |
| `codex_door_chamber_of_the_speaking_book` | ab29b6.txt:L1475 (B1 ch7); intermission-only quiet door per design doc v0.6 §11.1; [FAITH RULE: FINAL, §23] |
| `codex_door_storm_ward_threshold` | ab29b6.txt:L1399 (B1 ch7); ab29b6.txt:L2317 (B1 ch15); Grand Door (replaces the Storm-ward Threshold), Rank gate per design doc v0.6 §11.1 |
| `codex_door_central_reading_hall` | ab29b6.txt:L1413 (B1 ch7); cost per design doc v0.6 §11.1 |
| `codex_door_open_stacks` | ab29b6.txt:L1967 (B1 ch12); cost per design doc v0.6 §11.1 |
| `codex_door_sky_machine_wreck` | ab29b6.txt:L1267 (B1 ch6); cost per design doc v0.6 §11.1 |
| `codex_door_book_carved_pillars` | eaebe9.txt:L2918 (B2 ch12); Rank gate per design doc v0.6 §11.1 |
| `codex_location_cage_fourteen` | eaebe9.txt:L3816 (B2 ch15); eaebe9.txt:L3836 (B2 ch15); moved to the hub per design doc v0.6 §13.1, §26 item 9 |
| `codex_feature_archivist_salome_counter` | eaebe9.txt:L3794 (B2 ch15); eaebe9.txt:L3838 (B2 ch15); Salome's Desk moved to the hub per design doc v0.6 §13.1, §26 item 9 |
| `codex_door_cage_fourteen` | eaebe9.txt:L4026 (B2 ch15); recruitment lock-wheel vignette moved to the hub per design doc v0.6 §6, §13.1 |
| `codex_hub_threshold_archive` | eaebe9.txt:L3814 (B2 ch15); hub per design doc v0.6 §13.1 |
| `codex_hub_bronze_doors` | eaebe9.txt:L3758 (B2 ch15); run launcher per design doc v0.6 §13.1 |
| `codex_hub_kayfa_lamp_vault` | eaebe9.txt:L514 (B2 ch2); [INVENTED] vault location; forge per design doc v0.6 §13.1 |
| `codex_hub_copy_hall_exchange` | [INVENTED] marketplace per design doc v0.6 §13.1 |
| `codex_hub_wardens_gallery` | [INVENTED] training per design doc v0.6 §13.1 |
| `codex_hub_infirmary` | respec per design doc v0.6 §13.1 (the city clinic, B2 ch40) |
| `codex_hub_parliament_notice_board` | challenge board per design doc v0.6 §13.1 (Parliament, B2 ch8) |
| `codex_hub_wardrobe` | [INVENTED] skins per design doc v0.6 §13.1; coat per §19 look sheet (B1 ch1, ch6) |
| `codex_enemy_orc_brute` | [INVENTED] the Orc Brute is a game-original heavy (design doc v0.8 §27.1 #9); first written by the build team, voice pass by the writer (Oct 4, 2026); quote from ab29b6.txt:L2205 (B1 ch14) |
| `codex_feature_dispersed_word` | [INVENTED] Map Secret text per design doc §17.2 ("Restoration by Dispersed Word"); quotes from ab29b6.txt:L1463 (B1 ch7) |
| `codex_feature_caiaphas_strip` | [INVENTED] framing; the five names follow design doc §17.2; quotes from ab29b6.txt:L2289 (B1 ch14) and ab29b6.txt:L2291 (B1 ch14) |

## Loading screens

| id | type | speaker | trigger | text | sourceRef |
|---|---|---|---|---|---|
| `loading_storm_of_the_worlds` | quote | bard_prophet | loading_general | Its waves broke upon no coast. Its lightning opened doors. | ab29b6.txt:L287 (B1 Prologue) |
| `loading_dying_breath` | quote | natalie | loading_hero_natalie | I will resist that Dreadful King of Hell, until my dying breath. | ab29b6.txt:L1409 (B1 ch7) |
| `loading_voice_never_silenced` | quote | natalie | loading_hero_natalie | There will come a time when my voice will be heard, it will never be silenced | ab29b6.txt:L1409 (B1 ch7) |
| `loading_library_weather` | quote | narration | loading_arena_library | The Library possessed its own weather. | ab29b6.txt:L1439 (B1 ch7) |
| `loading_theological_current` | quote | narration | loading_arena_library | A cold current moved through theological shelves; the section devoted to extinct kingdoms smelled of rain on stone. | ab29b6.txt:L1439 (B1 ch7) |
| `loading_paper_birds` | quote | narration | loading_arena_library | Paper birds carried slips from distant desks, occasionally delivering a citation to the wrong century. | ab29b6.txt:L1439 (B1 ch7) |
| `loading_library_not_oracle` | quote | bard_prophet | loading_arena_library | A library is not an oracle. It is a multitude of witnesses, including liars, fools, saints, and frightened people who wrote before understanding what they had seen. We compare. | ab29b6.txt:L1429 (B1 ch7) |
| `loading_page_turned` | quote | narration | loading_arena_library | Dust continued descending through the shafts of light. Somewhere beyond sight, a page turned. | ab29b6.txt:L1413 (B1 ch7) |
| `loading_stand_by_chronology` | quote | wayward | loading_hero_wayward | I stand by my chronology. | ab29b6.txt:L1435 (B1 ch7) |
| `loading_leave_a_route` | quote | christian | loading_hero_christian | We do not separate without leaving a route. | ab29b6.txt:L1425 (B1 ch7) |
| `loading_deliberate_summons` | quote | wayward | loading_hero_christian | It answers a deliberate summons, not panic | ab29b6.txt:L935 (B1 ch4) |
| `loading_weapon_not_freedom` | quote | wayward | loading_hero_christian | It will not make you free, Christian. A weapon cannot do that. | ab29b6.txt:L935 (B1 ch4) |
| `loading_jokes_truth_near` | quote | natalie | loading_hero_wayward | He jokes when the truth gets near him | ab29b6.txt:L877 (B1 ch4) |
| `loading_two_disasters` | quote | wayward | loading_hero_wayward | I must repair two disasters: the future of the worlds and the condition of this cup. I shall begin with the one that has ale. | ab29b6.txt:L875 (B1 ch4) |
| `loading_promised_simplicity` | quote | wayward | loading_hero_wayward | I see the plan has achieved its promised simplicity. | ab29b6.txt:L1017 (B1 ch4) |
| `loading_exits_mostly_water` | quote | wayward | loading_hero_wayward | Unfortunately, your exits are mostly water. | ab29b6.txt:L2341 (B1 ch15) |
| `loading_gift_when_afraid` | quote | bard_prophet | loading_hero_natalie | Learn what your gift does when you are afraid, angry, praised, or certain that you alone are right. | ab29b6.txt:L895 (B1 ch4) |
| `loading_falsehood_one_word` | quote | bard_prophet | loading_general | Falsehood rarely replaces an entire world at once. It changes one word whose consequences arrive several lines later. | ab29b6.txt:L917 (B1 ch4) |
| `loading_lothen_few_minutes` | quote | natalie | loading_hero_natalie | It gives me a few minutes in which another power cannot decide what I am doing. | ab29b6.txt:L1709 (B1 ch8) |
| `loading_mercy_leaving_a_road` | quote | christian | loading_hero_christian | It is leaving him a road by which he may do something other than repeat it. | ab29b6.txt:L1715 (B1 ch8) |
| `loading_unexamined_rebellion` | quote | christian | loading_hero_christian | And unexamined rebellion can become obedience to the first voice that flatters it. | ab29b6.txt:L1671 (B1 ch8) |
| `loading_lived_memory` | quote | narration | loading_general | Barbelo yielded to lived memory more readily than abstract mastery. | ab29b6.txt:L1335 (B1 ch6) |
| `loading_become_the_pages` | quote | natalie | loading_hero_natalie | If every page is taken, we will become the pages. | ab29b6.txt:L549 (B1 ch1) |
| `loading_patient_host` | quote | ship_wrecked_soul | loading_arena_library | In Barbelo, lost people travel in circles. A patient host needs only to wait at the table. | ab29b6.txt:L1645 (B1 ch8) |
| `loading_accuracy_without_love` | quote | bard_prophet | loading_general | Accuracy without love is the knowledge of an executioner | ab29b6.txt:L3177 (B1 ch32) |
| `loading_poor_manners` | quote | narration | loading_general | Prophecy offered by an enemy in the middle of a sword stroke deserved, at minimum, poor manners. | ab29b6.txt:L3165 (B1 ch32) |
| `loading_burned_wing` | quote | narration | loading_arena_library | Half the roof had fallen. Rain from no visible sky hissed on buried coals. Shelves that once rose four stories ended in charred spears. | eaebe9.txt:L2960 (B2 ch12) |
| `loading_bronze_doors` | quote | narration | loading_arena_library | Beyond the burned wing stood two bronze doors, each taller than a house. | eaebe9.txt:L3758 (B2 ch15) |
| `loading_salome_bells` | quote | salome | loading_general | If the aisles move, ring once. If a book speaks in the voice of someone you love, ring twice. | eaebe9.txt:L3838 (B2 ch15) |
| `loading_there_is_no_three` | quote | salome | loading_general | There is no three. Counting beyond what we established is one of the ways the collection enlarges a rule. | eaebe9.txt:L3842 (B2 ch15) |
| `loading_not_bodies` | quote | aseel | loading_general | Not bodies. Strike the bindings. | eaebe9.txt:L5900 (B2 ch23) |
| `loading_where_light_fails` | quote | aseel | loading_general | Where the light fails. | eaebe9.txt:L5904 (B2 ch23) |
| `loading_no_common_history` | quote | narration | loading_general | Their armor carried no common history. | eaebe9.txt:L10856 (B2 ch40) |
| `loading_watch_me` | quote | natalie | loading_hero_natalie | Watch me | eaebe9.txt:L2886 (B2 ch12) |
| `loading_decide_what_i_do` | quote | natalie | loading_hero_natalie | I am ready to decide what I do | eaebe9.txt:L2898 (B2 ch12) |
| `loading_test_it_knows` | quote | christian | loading_hero_christian | Because it wants a test it already knows how to pass. | eaebe9.txt:L2512 (B2 ch10) |
| `loading_never_so_certain` | quote | natalie | loading_hero_christian | Christian has never sounded so certain in his life. | eaebe9.txt:L2516 (B2 ch10) |
| `loading_we_stay_in_sight` | quote | christian | loading_hero_christian | We stay in sight. | eaebe9.txt:L3822 (B2 ch15) |
| `loading_father_sword_road` | quote | narration | loading_hero_wayward | His father's sword was not strong enough to overpower the demon. It did not need to be. | eaebe9.txt:L10576 (B2 ch40) |
| `loading_sovereign_responsibility` | quote | aseel | loading_general | You do not become sovereign merely because responsibility hurts. | eaebe9.txt:L10878 (B2 ch40) |
| `loading_narrow_passage` | quote | narration | loading_hero_christian | Christian's Sword of Isaiah held the narrow passage while Natalie drove sparks beneath the attackers' armor. | ab29b6.txt:L1337 (B1 ch6) |
| `loading_hooked_blade` | quote | narration | loading_arena_library | The central figure carried a sword shaped to catch and break another blade. | ab29b6.txt:L3149 (B1 ch31) |
| `loading_false_future` | quote | narration | loading_arena_library | One servant flung glass beads across the floor. Each bead opened into an eye that showed a different false future | ab29b6.txt:L3165 (B1 ch32) |
| `loading_chain_tightened` | quote | narration | loading_arena_library | The chain around his casting arm tightened each time he resisted. | ab29b6.txt:L3195 (B1 ch32) |
| `loading_one_bird_too_late` | quote | bard_prophet | loading_arena_library | You arrived one bird too late. | ab29b6.txt:L3155 (B1 ch31) |
| `loading_ranks_closing` | quote | narration | loading_arena_library | Shelves shifted like ranks closing around a breach. | ab29b6.txt:L3185 (B1 ch32) |
| `loading_only_for_shelter` | quote | narration | loading_arena_library | He asked the room only for shelter. | ab29b6.txt:L3187 (B1 ch32) |
| `loading_command_and_permission` | quote | narration | loading_general | Paimon had learned the distinction between command and permission and now counterfeited both. | eaebe9.txt:L4004 (B2 ch15) |
| `loading_borrowed_shadow` | quote | narration | loading_general | The projection had no shadow there. It had only borrowed theirs. | eaebe9.txt:L2552 (B2 ch10) |
| `loading_angled_blade` | quote | narration | loading_hero_wayward | He angled the blade upward so the force broke against an empty office facade instead of returning into the caster or the crowd. | ab29b6.txt:L2839 (B1 ch26) |
| `loading_line_joining_hand` | quote | narration | loading_hero_natalie | Natalie drove a blade of white force into the shadow, not at the sailor's body but at the line joining hand and darkness. | eaebe9.txt:L956 (B2 ch4) |
| `loading_book_spared_flames` | quote | aseel | loading_arena_library | Perhaps the book spared the flames. | eaebe9.txt:L3004 (B2 ch12) |
| `loading_tip_kbm_parry_block` | tip |  | loading_tip | Mouse & keyboard: tap Left Shift to parry, or hold it to block. Mouse 4 does the same. | design doc §22.2 |
| `loading_tip_pad_parry_block` | tip |  | loading_tip | Controller: tap RB / R1 to parry, or hold it to block. | design doc §22.3 |
| `loading_tip_kbm_melee` | tip |  | loading_tip | Mouse & keyboard: in Melee mode, Left Mouse is a light attack and Right Mouse is a heavy attack. Hold Right Mouse to charge the heavy. | design doc §22.2 |
| `loading_tip_pad_melee` | tip |  | loading_tip | Controller: X / □ is a light attack and Y / △ is a heavy attack. Hold the heavy to charge it. At a prompt, hold X / □ to interact instead. | design doc §22.3 |
| `loading_tip_kbm_modes` | tip |  | loading_tip | Mouse & keyboard: the mouse wheel cycles Melee → Gun → Magic. Tap Q to quick-swap to your last ranged weapon, or hold Q for the weapon radial. | design doc §22.2, §4.10 |
| `loading_tip_kbm_aim_fire` | tip |  | loading_tip | Mouse & keyboard: in Gun or Magic mode, hold Right Mouse to aim over the shoulder and press Left Mouse to fire. Middle Mouse is alt-fire. | design doc §22.2 |
| `loading_tip_pad_aim_fire` | tip |  | loading_tip | Controller: hold LT / L2 to aim and press RT / R2 to fire, at any time. While you aim, Y / △ is alt-fire and X / □ reloads. | design doc §22.3 |
| `loading_tip_pad_cycle_ranged` | tip |  | loading_tip | Controller: tap D-pad ↑ to cycle Gun A → Gun B → Magic. Hold it to open the weapon radial. | design doc §22.3 |
| `loading_tip_dodge` | tip |  | loading_tip | Dodge with Left Alt or B / ○. The roll is invulnerable for 0.25s, and a dodge within 100 ms of a hit briefly slows time. | design doc §4.4, §22.2–22.3 |
| `loading_tip_hold_to_buy` | tip |  | loading_tip | Hold E or X / □ for 0.4s to buy doors, weapons and Lamps, and to repair barricades. The hold prevents accidental purchases. | design doc §22.2–22.3, §18 |
| `loading_tip_abilities_ultimate` | tip |  | loading_tip | Abilities are 1 and 2 on keyboard, or LB+X and LB+Y on controller. Your ultimate (T, or LB+RB) is only available at the Perfect Valor tier. | design doc §22.2–22.3, §4.6 |
| `loading_tip_lock_on` | tip |  | loading_tip | Soft lock-on is always on. Tab or R3 hard-locks a target, and magic then tracks it fully, at 10% less damage. | design doc §22.6, §4.12 |
| `loading_tip_active_reload` | tip |  | loading_tip | Reload with R, or X / □ while aiming. Press again inside the sweet spot to reload instantly and gain +10% damage for that magazine. Missing the window costs 0.4s. | design doc §4.11, §22.2–22.3 |
| `loading_tip_perfect_parry` | tip |  | loading_tip | A perfect parry lands 0–150 ms before the hit. It staggers the enemy for 1.2s, grants Focus and opens a riposte: tap Interact (E or X / □) for an instant crit. | design doc §4.4 |
| `loading_tip_late_parry` | tip |  | loading_tip | Parried a little late? Between 150 and 300 ms you still get a full block with no stamina cost. | design doc §4.4 |
| `loading_tip_red_flash` | tip |  | loading_tip | A red flash means an unblockable attack. Don't parry it. Dodge it. | design doc §4.4, §4.9 |
| `loading_tip_wayward_reflect` | tip |  | loading_tip | Wayward Prince's perfect parry against magic is a choice. By default he turns it aside, shielding allies and building Mercy. Hold the parry to send it back at the caster: that builds Wrath, but costs 5% HP and slows his attacks for a second. | design doc §5.2 |
| `loading_tip_block_stamina` | tip |  | loading_tip | Blocking covers the front 120° and costs stamina with every hit. Run out of stamina and your guard breaks. | design doc §4.4 |
| `loading_tip_doors_thresholds` | tip |  | loading_tip | Doors stay open for the rest of the run, but each one adds one or two new spawn thresholds. Open the map deliberately. | design doc §11 |
| `loading_tip_catalogue_slip` | tip |  | loading_tip | Ember-Rain Hollow takes more than Valor. Pick up the free Catalogue Slip in the Paper-Bird Loft (once per run) and deliver it to the door. | design doc §11.1 |
| `loading_tip_door_or_lamp` | tip |  | loading_tip | By round 10 you'll earn enough Valor to open a door or relight a Lamp each round, but not both. Choose. | design doc Appendix A |
| `loading_tip_bronze_doors_extract` | tip |  | loading_tip | The Bronze Doors at your back reopen after every boss round. That's your chance to extract with what you found. | design doc §9, §11.1 |
| `loading_tip_font_exposed` | tip |  | loading_tip | The Storm-Tempering Font is in Ember-Rain Hollow. Hold Interact to pay. Tempering takes 5 seconds and leaves you exposed, so clear the room first. | design doc §10.5, §11.1 |
| `loading_tip_font_tiers` | tip |  | loading_tip | Font tiers cost 5,000, 10,000 and 15,000 Valor, and your signature weapon can be tempered too. The Font appears from Warden Rank 4. Tier III unlocks at Rank 18 and ends with a relight step. | design doc §10.5, §14.3 |
| `loading_tip_font_extract` | tip |  | loading_tip | Extract holding a Font-tempered Spoil and it becomes a permanent item with rolled affixes. | design doc §10.2 |
| `loading_tip_lamps_lost` | tip |  | loading_tip | You can hold 4 Lothen Lamps, or 5 from Warden Rank 18. If you go down, you lose them all. | design doc §10.6 |
| `loading_tip_lamps_officer` | tip |  | loading_tip | A Lamp has gone dark? A Magisterium Veiled Officer is preaching nearby. Interrupt his sermon to bring it back. | design doc §10.6 |
| `loading_tip_guns_deep` | tip |  | loading_tip | Guns are found only behind the deeper doors: the Arc Repeater in the Open Stacks and the Dominion Armory in the Sky-Machine Wreck. You can't bring a gun into a run. | design doc §10.9, §11.1 |
| `loading_tip_guns_handling_rank` | tip |  | loading_tip | Any rank can use any gun. Warden Rank and the Gunnery tree raise Handling (steadier aim, less recoil, faster reloads), not raw damage. | design doc §10.10 |
| `loading_tip_weak_spots` | tip |  | loading_tip | A yellow hit marker means a weak spot: heads, mask eyeholes, wraith joints, revealed bindings. Controller aim assist snaps to centre mass, never to weak spots. | design doc §4.11, §22.6 |
| `loading_tip_jump` | tip |  | loading_tip | Jump with Space or A / ✕. It's a short hop over tables, rubble and barricade gaps. A light attack in the air becomes a downward strike, and jumping widens gun bloom. | design doc §22.2–22.3, §4.11 |
| `loading_tip_codex` | tip |  | loading_tip | Open the Codex with B on keyboard or View / Select on controller, in gameplay or in menus. On keyboard, J is still the alternate light attack. | design doc §22.2; controller button per Chief of Staff ruling, Oct 4, 2026 |
| `loading_tip_repair` | tip |  | loading_tip | Hold E or X / □ to repair rubble barricades. Each repaired segment earns Valor, up to 400 a round. | design doc §10.1, §10.8, §22.2–22.3 |
| `loading_tip_revive` | tip |  | loading_tip | A companion who goes down has 30 seconds. Hold Interact (E or X / □) for 3 seconds to revive them. | design doc §7 |
| `loading_tip_scouting_slip` | tip |  | loading_tip | In the Paper-Bird Loft, hold Interact (E or X / □) at the desk and pay 500 Valor for a Scouting Slip, once per round. A paper bird comes back with the name of the next special round. | design doc §11.1; once per round per Chief of Staff ruling, Oct 4, 2026 |
| `loading_tip_witness_copy_desk` | tip |  | loading_tip | The Witness-Copy Desk in Ember-Rain Hollow sells rare spoils at twice the price. Kayfa's Silver Blade is always on offer. | design doc §11.1 |
| `loading_tip_font_relight` | tip |  | loading_tip | Tier III tempering ends with a relight: hold Interact at the Font for 3 seconds while 4 enemies spawn. Damage won't break it. Letting go or going down cancels it, with a full refund. | design doc §10.5 |
| `loading_tip_sanctum` | tip |  | loading_tip | The Chamber of the Speaking Book opens only between rounds. It's a quiet room: no shop, no Font, no fighting. | design doc §11.1, §23 |
| `loading_tip_wayward_disarm` | tip |  | loading_tip | Wayward Prince: after a perfect parry, hold Interact to disarm the enemy instead of striking. It fills Mercy. | design doc §5.2 |
| `loading_tip_wayward_consumed` | tip |  | loading_tip | Wayward Prince: stay at max Wrath for 5 seconds, or Send Back 3 spells within 10 seconds, and he becomes Consumed. Returned spells splash your companions and earn no Valor. Turn Aside to stay in control. | design doc §5.2, §26 item 16; trigger thresholds per Chief of Staff ruling, Oct 4, 2026 |
| `loading_tip_natalie_radiance` | tip |  | loading_tip | Natalie runs on Radiance (max 150). Sword hits and perfect dodges charge it. Casting above 100 overloads the spell for +50% power and costs 2% HP. | design doc §5.3 |
| `loading_tip_natalie_thread` | tip |  | loading_tip | Natalie's Thread of Blue Light is slow but exact. Hit a revealed binding or tether and it severs it. Hold to charge one seeking thread. | design doc §4.12, §5.3 |
| `loading_tip_natalie_self_burn` | tip |  | loading_tip | Fire in the Hand burns Natalie too (4% HP) if she casts it within 3m of hide or winged enemies. | design doc §5.3 |
| `loading_tip_natalie_rally` | tip |  | loading_tip | Natalie's ultimate is a rally: 10 seconds of +30% damage and immunity to fear, charm and voice effects for allies, and downed companions get up instantly. | design doc §5.3 |
| `loading_tip_christian_summon` | tip |  | loading_tip | Christian's Summon Strike fails if he was hit in the last half-second or is below 25% HP. The sword answers a deliberate summons, not panic. | design doc §5.1 |
| `loading_tip_christian_devour` | tip |  | loading_tip | Devour the Spell also eats friendly casts within 4m. Warn your companions before you use it. | design doc §5.1 |
| `loading_tip_christian_last_stand` | tip |  | loading_tip | Christian's Witness tree has a once-per-run last stand: on lethal damage he makes one final lunge, then goes down. It isn't a revive. | design doc §5.1 |
| `loading_tip_two_factions` | tip |  | loading_tip | In the Library, the servant host and the Orc warbands split each round. They take turns leading, and they never fight each other. | design doc §8.3, §11.1 |
| `loading_tip_hooded_robe` | tip |  | loading_tip | When a Hooded Servant falls, shred its empty robe with one more hit or a heavy. Otherwise its smoke makes the servants nearby 20% stronger. | design doc §8.2 |
| `loading_tip_hook_blade` | tip |  | loading_tip | Hook-Blade Elites break your guard and go for the reading tables and the codex lectern. Intercept them before they reach the records. | design doc §8.2 |
| `loading_tip_shadow_chain` | tip |  | loading_tip | Chained by a Shadow-Chain Binder? You can't cast. Move toward the binder to break free. Pulling away only tightens the chain. | design doc §8.2 |
| `loading_tip_bead_thrower` | tip |  | loading_tip | Bead-Throwers show hazards and allies that aren't there. Stomp the beads with a heavy attack, or ignore them. | design doc §8.2 |
| `loading_tip_echo_tells` | tip |  | loading_tip | An Echo gives orders, like come here now or hurry, and its shadow points the wrong way. No spell will expose it. Refuse it for bonus Valor. | design doc §8.2, §9.1 |
| `loading_tip_banner_cleanse` | tip |  | loading_tip | An Orc Banner-Dragger's aura strips your buffs. Kill it first. | design doc §8.2 |
| `loading_tip_ritual_douse` | tip |  | loading_tip | Cultist Rite: hold Interact (E or X / □) at a water barrel or hose to douse a ritual circle and break it without a fight. | design doc §9.1; hold-Interact douse per Chief of Staff ruling, Oct 4, 2026 |

## Changelog

### v3.1 (Oct 4, 2026)

- **Codex index:** added the three entries from `85af21d` (voice pass `aed788e`): `codex_enemy_orc_brute`, `codex_feature_dispersed_word` and `codex_feature_caiaphas_strip`. `codex.json` now holds 75 entries. The Caiaphas's Strip line now quotes the book exactly: "though he did not know whether she breathed" (ab29b6.txt:L2289, B1 ch14).
- **Masks approved:** Tiny Tim personally approved owl, wolf, ram, serpent, raven and boar on Oct 4, 2026. Their sourceRefs now read "invented for the game, not from the books; approved by the author", and the old review-status wording is gone from the files and the README. Mask texts unchanged.
- **Chief of Staff rulings applied:** doc §22 wins on bindings (radial tips `loading_tip_kbm_modes` and `loading_tip_pad_cycle_ranged` kept as-is). The servant host answers Ship-wrecked Soul: the Hooded Servant, Hook-Blade Elite, Shadow-Chain Binder and Bead-Thrower codex entries now name him (cited to ab29b6.txt:L3169 and nearby lines). Scouting Slip is once per round (codex + tip). Dousing a ritual circle is hold Interact at water (tip + Ritualist codex). Consumed triggers after 5s at max Wrath or 3 Send Backs within 10s (new tip `loading_tip_wayward_consumed`). Controller Codex is View / Select (`loading_tip_codex` revised).
- No IDs moved or retired; all edits kept their IDs.

### v3 (Oct 4, 2026), for design doc v0.6

- **Layout:** runs start in the Burned Wing Threshold with the Bronze Doors at your back (extraction). 8 purchasable doors: Theological Stacks 750, Paper-Bird Loft 1,000, Central Reading Hall 1,000, Extinct Kingdoms 1,250, Banquet Hall 1,250, Open Stacks 1,500, Ember-Rain Hollow 2,000 + Catalogue Slip, Sky-Machine Wreck 2,500. Plus the Speaking Book quiet door, the Grand Door (Rank 6) and the Book-Carved Pillars (Rank 14). Costs and adjacency follow the §11.1 flowchart.
- **Hub:** Cage Fourteen, the lock-wheel vignette and Salome moved to the Threshold Archive (IDs kept). New entries for the other hub locations (Threshold Archive, Bronze Doors city side, Kayfa's Lamp Vault, Copy Hall Exchange, Wardens' Gallery, Infirmary, Parliament's Notice Board, Wardrobe).
- **Vision Pool retired → Scouting Slip** (codex, barks, tip). **Witness-Copy Desk** added (codex, barks, tip). Confiscation Aisle retired; Dominion Armory lives in the Sky-Machine Wreck.
- **Servant host:** codex for Hooded Servant, Hook-Blade Elite, Shadow-Chain Binder, Bead-Thrower (all quoting B1 ch31–32), plus spawn/kill barks, tips and 6 new loading quotes.
- **Masked Eight:** Open Stacks arena, pincer AI, 50% sky-machine crash and fire front in codex and narration; new crash-phase narrator + hero barks. Narrator intro 01 and Natalie intro 03 edited (the pool is no longer in the boss arena).
- **Enemy tweaks:** Banner-Dragger cleanse aura; Ritualist douse; Echo tells (imperatives, wrong-way shadow, no magic reveal); Invoker text now says "turn it aside".
- **Hero kits:** new barks for all three ultimates (incl. Hold the Narrow Passage), Wayward's Turn Aside / Send Back / Consumed / Disarm, Christian's friendly-cast devour, summon fail and last stand, Natalie's Strike the Line, Thread sever and Fire in the Hand self-burn. Tips for Radiance, the Thread, the rally, Summon Strike, Devour and the last stand.
- **Bindings / tips:** Jump Space / A·✕ (new tip), Dodge Left Alt / B·○, Interact E / X·□ hold 0.4s for purchases, repairs, Font and Scouting Slip (tap for riposte), Codex B (new tip), companion revive hold 3s (new tip). Font tip moved to Ember-Rain Hollow; relight step defined (new tip). Guns tip updated. All entries keep `type`.
- **Loading quotes:** +12 (servant host, Hold the Narrow Passage, Turn Aside, Strike the Line, Echo command/shadow, the clasped book). Salome's two quotes retriggered from `loading_arena_library` to `loading_general` because she's now in the hub.

### v2 (Oct 3, 2026)
- 8 mask codex entries (6 invented for the game; author approval recorded in v3.1), 20 Wayward taunt jokes, 30 tips, `type` field on loading entries.

### v1 (Oct 3, 2026)
- Initial barks (101), codex (45) and loading quotes (40).

## Open questions / doc gaps (v3)

1. **§26 engine note is stale:** it says `docs/bindings.md` doesn't exist, but it does.
2. **bindings.md vs doc §22.2–22.3 (ruled: doc §22 wins, v3.1):** bindings.md has no weapon radial (hold Q / hold D-pad ↑), no Ultimate alt (1+2), only one consumable key (3) vs four in the doc's action list, no companion radial or ping, and lists D-pad ↓ as "Consumable"; it adds Pause alt P. Tips `loading_tip_kbm_modes` and `loading_tip_pad_cycle_ranged` still mention the radial, per the doc. Per the ruling the tips keep the radial; bindings.md should be brought in line with §22.
3. **Whose servants? (ruled, v3.1):** they answer Ship-wrecked Soul, as in B1 ch32 (ab29b6.txt:L3169), and the codex now names him. Doc §8.2/§11.1 still call them "Paimon's servants" and should be updated to match.
4. **Legacy ID names:** to keep VO keys stable, some codex IDs no longer match their subject (`codex_location_burned_wing` = Ember-Rain Hollow, `codex_door_storm_ward_threshold` = Grand Door, `codex_feature_crashed_sky_machine` = Sky-Machine Wreck zone, `codex_feature_archivist_salome_counter` = Salome's Desk). If engineering prefers name-matching IDs, retire and re-add instead.
5. **"From either side":** in §11.1 both the Central Reading Hall (from the Stacks or the Loft) and the Open Stacks (from Extinct Kingdoms or the Banquet Hall) are reachable from two rooms. The Banquet Hall is now reachable only from the Central Reading Hall (it was "from either side" in v2), and Extinct Kingdoms went from 1,000 to 1,250.
6. **Witness-Copy naming:** the doc ties the desk to the clasped book of B2 ch12, but "witness-copy" in the books is Nicanor's term (B2 ch15) for a Barbelo copy of a folio. Harmless, but the codex leans on the ch12 book.
7. **Resolved by ruling (v3.1), not yet in the doc:** Scouting Slip once per round; douse = hold Interact at water; Consumed after 5s at max Wrath or 3 Send Backs in 10s; controller Codex = View / Select (doc §22.3 says n/a, and bindings.md has no entry). The PlayStation name for View / Select (Create) wasn't specified, so the tip says only View / Select.
8. **Stale doc text:** §4.3 still mentions the "Training Grounds" (lines 77, 143, 196) and "goblins" (line 198), and §5.2 says the Jest jokes are in "Appendix B" (they're in `barks.json`).
9. **Hooded Servant citation:** the doc's quote "No human face beneath it, only smoke" is a trimmed form of B1 ch32 L3167. The codex quotes the full sentence.
10. **Ship-wrecked Soul intro barks** and codex unchanged (he can still appear in the Banquet Hall per §11.1).
