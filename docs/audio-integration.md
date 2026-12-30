# Audio integration guide

Mending Light plays an original rising bell and soft breath cue when a paid cast completes. The SFX cue also confirms full-health practice, works for both local players, and stops with the run.

The shipped Web Audio engine also owns two original synthesized end-of-match events: `ui.levelUp` (a rising C-based triad per character level) and `ui.profileLevelUp` (a lower F-based triad per profile level). These use the existing UI volume/master buses, require no external asset or license, and are sequenced from actual run-level deltas rather than XP receipt counts. The sequence continues into mandatory attribute training, does not repeat when the summary reopens, and cancels on run teardown.

Owner: audio lead. Status: assets + manifest delivered; **no engine code yet** (there was no Web Audio module in `src/` when this was written, so the engine worker owns the player; this doc is the contract).

- Assets: `assets/audio/<category>/<eventId with dots as underscores>_<NN>.ogg` (e.g. `guns/gun_pistol_fire_03.ogg`) (+ `.mp3` fallback with the same stem)
- Manifest: `assets/audio/audio-manifest.json` (generated; do not hand-edit, rebuild instead)
- Credits: `assets/audio/CREDITS-AUDIO.md` (ships with the game; link it from the Credits screen)
- Pipeline: `tools/audio/fetch_sources.sh` (raw downloads, not committed) then `tools/audio/build_audio.py` then `tools/audio/gen_credits.py`

Vite serves `assets/` as `publicDir`, so at runtime the manifest is at `./audio/audio-manifest.json` and a file `path` resolves to `./audio/<path>` (`manifest.basePath` = `"audio/"`).

## 1. Manifest format

```ts
interface AudioManifest {
  version: 1;
  basePath: string;                      // "audio/" (relative to page)
  formats: { primary: 'ogg'; fallback: 'mp3' };
  sampleRate: 48000;
  loudness: { sfxLufs: -16; uiLufs: -18; voLufs: -16; ambienceLufs: -24; musicLufs: -18; truePeakCeilingDb: -1 };
  buses: Record<'master' | 'music' | 'sfx' | 'ui' | 'vo' | 'ambience', number>;  // default bus gains
  sources: Record<string, { title: string; author: string; url: string; license: string; licenseUrl: string }>;
  events: Record<string, AudioEvent>;
}
interface AudioEvent {
  category: string;          // folder: melee, guns, magic, enemies, boss, doors, economy, round, pickups, ui, player, ambience, music
  bus: 'sfx' | 'ui' | 'vo' | 'ambience' | 'music';
  files: AudioFile[];        // variations; pick one at random per play
  volume: number;            // 0..1 linear gain for this event (applied on top of bus gain)
  pitchVariance: number;     // e.g. 0.06 => playbackRate in [0.94, 1.06]
  loop: boolean;             // true => seamless loop asset; only named and attached playback repeats it
  spatial: boolean;          // true => route through a PannerNode at the event position (x,y,z from the SimEvent)
  maxVoices?: number;        // cap simultaneous instances (steal oldest)
  cooldownMs?: number;       // ignore re-triggers inside this window
  description: string;
  simEvent?: string;         // which SimEvent (src/game/types.ts) should trigger it, informal
}
interface AudioFile {
  path: string;              // "guns/gun_pistol_fire_03.ogg"
  fallback: string;          // "guns/gun_pistol_fire_03.mp3"
  duration: number;          // seconds
  channels: 1 | 2;           // SFX are mono (for panning), ambience/music stereo
  loudness: { target: number; measured: number; gainDb: number };
  sourceUrl: string; author: string; license: string; licenseUrl: string;   // primary source
  credits: { sourceId: string; sourceTitle: string; sourceFile: string; sourceUrl: string; author: string; license: string; licenseUrl: string }[];
  layered: boolean;          // true => file is a mix of several sources (all listed in credits)
}
```

## 2. Playback rules (what "feels right")

1. **Format pick:** `new Audio().canPlayType('audio/ogg; codecs="vorbis"')` → use `path`, else `fallback`. Decode with `AudioContext.decodeAudioData`.
2. **Unlock:** create/resume the `AudioContext` on the first `pointerdown`/`keydown`/gamepad button (browser autoplay policy). Gamepad-only players: resume on the first button press seen in the Gamepad poll.
3. **Variation:** random file, but never the same file twice in a row when `files.length > 1`. Apply `playbackRate = 1 + (Math.random()*2-1) * pitchVariance`.
4. **Graph:** `source → eventGain(volume) → [panner if spatial] → busGain → master → compressor (DynamicsCompressor, threshold -10 dB, ratio 4) → destination`.
5. **Spatial:** `PannerNode` with `panningModel 'HRTF'` (fallback `'equalpower'`), `distanceModel 'inverse'`, `refDistance 2`, `maxDistance 40`, `rolloffFactor 1.2`. Listener = camera position/orientation each frame. UI, music, stingers, and player-self sounds have `spatial: false`.
6. **Voices:** honor `maxVoices` (steal the oldest) and `cooldownMs`. Global SFX voice cap ≈ 48.
7. **Preload:** decode everything except `music.*` at boot (non-music OGG ≈ 10.5 MB; music ≈ 15 MB OGG). Stream music via `<audio>` + `MediaElementAudioSourceNode`, or decode lazily on hub/round entry.
8. **Ducking:** while `player.lowhealth.*` plays, duck `music` by -6 dB and low-pass `sfx` at ~2.5 kHz; on `boss.masked8.stinger.*` and `round.start`, duck music -8 dB for the stinger's duration.
9. **Options menu:** expose Master / Music / SFX / Voice / UI / Ambience sliders mapped to bus gains (persist in settings). Add a "Mono audio" toggle (set `panner` off) for accessibility.
10. **Hitstop:** fire impact sounds at the moment of contact, *not* after hitstop ends.

## 3. Layering recipes

- **Melee hit** (§20 whoosh + impact + material + vocal): on `swing` play `melee.swing.light|heavy` (+ `melee.swing.flame` for Christian when `flame > 0`). On `hit` play by `mat`: `flesh` → `melee.hit.flesh` (`.heavy` if `heavy || crit`), `metal` → `melee.hit.armor`, `smoke` → `melee.hit.smoke`; `blocked` → `melee.hit.blocked`. Then the enemy vocal: `orc.hurt` (or `hound.hurt`, `servant.vocal`, `cultist.vocal`, `boss.masked8.vocal`) at 60% chance with its cooldown.
- **Gunshot** (§20 mechanical + body + low-end + tail + low-ammo ping): on `shot` play `gun.<family>.fire` (pistol/rifle/smg/lmg/shotgun; `arc_repeater` → `gun.energy.fire`; black-powder guns → `gun.blackpowder.fire` + `gun.blackpowder.smoke` 50 ms later). Pistol, SMG, rifle and shotgun use separate recordings, family-specific tone shaping, and matching synthesized reports when a file is unavailable. For the player's own shots add a 60-120 Hz low-shelf +4 dB ("player-only sweetener") and skip spatialization. Schedule `gun.casing` (or `gun.casing.shotgun`) 0.25-0.45 s later at the player's feet. If `mag / magMax <= 0.25`, also play `gun.lowammo`. On `hit{source:'gun'}` play `gun.hitmarker` (`.weak` if `weak`, `.kill` if `killed`).
- **Picking up a gun must feel good:** on `draw{gun:true, first:true}` play `gun.draw` then `gun.reload.chamber` 0.18 s later, and a tiny camera kick. On later swaps play only `gun.draw`.
- **Reload** (`reload.stage`): `start` → `gun.reload.start`, `magout` → `gun.reload.magout`, `magin` → `gun.reload.magin`, `chamber` → `gun.reload.chamber`, `shell` → `gun.reload.shell`, `vent` → `gun.reload.vent`, `overheat` → `gun.reload.overheat`, `active` → `gun.reload.active`, `activeFail` → `gun.reload.activeFail`. Black-powder guns: use `gun.blackpowder.ramrod` for start/magin and `gun.blackpowder.cock` for chamber.
- **Magic** (cast + travel loop + impact): `cast{kind}` → `magic.cast.<hero>` / `magic.cast.alt_<hero>`; while the projectile lives, attach `magic.travel.ember|bolt|crescent` as a looping spatial source following it (fade out 80 ms on death); on hit → `magic.impact.ember|bolt|crescent|rubble|tankard|palm`.
- **Paper-Bird Catalogue:** `roll` → `catalogue.roll` (2 s flutter), `reveal` → `catalogue.reveal`, `wrong` → `catalogue.wrong`, `taken` → `catalogue.taken`.
- **Storm-Tempering Font:** play `font.idle` as a spatial loop at the Font; on an upgrade purchase → `font.temper` (thunder + water). Also `buy.purchase`.
- **Lothen Lamps:** `lamp` → `lamp.perk`; lit lamps can carry a quiet `magic.hum.bluelight` loop (volume ×0.5).
- **Doors:** on purchase of a door → `door.unlock`, then on `door` → `door.open.wood|stone|gate` by door material (add a `material` field to door data; default `stone` for the Library's vault doors, `wood` for stacks doors, `gate` for Cage Fourteen).

## 4. Music state machine

`hub` (music.hub) → run start → `music.library.calm` → `roundStart` → crossfade 1.5 s to `music.combat` → `roundEnd` → `round.end` bell, crossfade 4 s back to `music.library.calm`. Masked Eight spawn → `boss.masked8.stinger.intro` then `music.boss` (or `music.masked8` on Cage Fourteen). Boss death → `boss.masked8.stinger.defeat`. `runOver{dead}` → stop music, `music.stinger.runOver`; `runOver{extracted}` → `music.stinger.extracted`.
Faith rule (§20/§23): *Let All Mortal Flesh Keep Silence* is **not** in this pack; it must be recorded/arranged in-house and used only in reverent, non-combat moments. `music.hub` is a wordless fantasy choir, not the hymn.

## 5. SimEvent → eventId map

| SimEvent (`src/game/types.ts`) | eventId(s) |
|---|---|
| `swing` | `melee.swing.light` / `melee.swing.heavy` (+ `melee.swing.flame`) |
| `hit` | `melee.hit.*` by `mat`/`heavy`/`blocked`; `gun.hitmarker*`; `magic.impact.*`; enemy vocal |
| `parry` | `melee.parry` / `melee.parry.perfect` |
| `block` | `melee.block` / `melee.block.break` |
| `dodge` | `player.dodge` / `player.dodge.perfect` |
| `hurt` | `player.hurt` (Christian, Wayward) / `player.hurt.female` (Natalie) |
| `shot` | `gun.<sound>.fire`, `gun.energy.fire`, `gun.blackpowder.*`, `gun.bow.fire`, `gun.throw`, `gun.casing*`, `gun.lowammo` (`sound:'magic'` → nothing extra; `cast` covers it) |
| `reload` | `gun.reload.<stage>` |
| `dryfire` | `gun.dryfire` |
| `draw` | `melee.draw` / `gun.draw` (+ `gun.reload.chamber` on first pickup) / `gun.bow.draw` |
| `cast` | `magic.cast.<kind>` |
| `telegraph` | `enemy.telegraph.white|yellow|red` |
| `enemyDeath` | `orc.death`, `hound.hurt`, `servant.dissolve` (`bodyless`), `boss.masked8.stinger.defeat` |
| `spawn` | `orc.roar`, `hound.bark`, `cultist.vocal`, `servant.vocal`, `boss.masked8.stinger.intro` |
| `roundStart` | `round.start` (`round.special` if `special`) |
| `roundEnd` | `round.end` |
| `valor` | `valor.gain` |
| `purchase` | `buy.purchase` (+ `door.unlock` / `font.temper` by `what`) |
| `denied` | `buy.denied` |
| `door` | `door.open.*` |
| `message` | `ui.notify` / `ui.notify.big` |
| `tier` | `combat.tier.up` / `combat.tier.reset` |
| `explosion` | `combat.explosion` |
| `finisher` | `melee.finisher` |
| `ability` | `magic.ability` / `magic.ultimate` |
| `barricade` | `barricade.repair` / `barricade.break` |
| `catalogue` | `catalogue.<stage>` |
| `lamp` | `lamp.perk` |
| `playerDown` | `player.death` / `player.death.female` + `player.down.impact` + `orc.laugh` |
| `playerRevive` | `player.revive` |
| `runOver` | `music.stinger.runOver` / `music.stinger.extracted` |
| (HP < 35% / < 15%) | `player.lowhealth.heartbeat` / `player.lowhealth.heartbeatFast` |
| (map ambience) | `amb.library`, `amb.library.deep` and zone beds use named slots. `amb.library.detail` plays one-shot details every 6–20 s. |
| (menus) | `ui.hover`, `ui.click`, `ui.confirm`, `ui.back`, `ui.error`, `ui.toggle`, `ui.tab`, `ui.open`, `ui.close`, `ui.rebind`, `ui.prompt.device` |

## 6. Rebuilding / adding sounds

1. `tools/audio/fetch_sources.sh` (one time; needs network; ~600 MB to `/workspace/audio-src`).
2. Add a source to `tools/audio/sources.py` with its **verified** license (CC0 or CC-BY only; never NC/ND/SA/GPL/unknown, nothing ripped from games/films).
3. Add or edit an `E(...)` line in `tools/audio/build_audio.py`. `S(pack, glob, pitch=, seg='split'|'onsets', maxlen=, filt=)` selects sources; `Mx([(S, offset_s, gain_db), ...], n=)` layers them.
4. `AUDIO_SRC=/workspace/audio-src /workspace/audio-src/venv/bin/python tools/audio/build_audio.py [--only <prefix>]`, then `python3 tools/audio/gen_credits.py`.

Loudness: one-shots under 1.5 s are normalized by max momentary loudness, longer clips and loops by integrated loudness, with a -1 dBTP soft ceiling. Very peaky sounds (gunshots, short clicks) are allowed to land up to ~8 dB under target rather than be crushed; use `volume` to rebalance in the mix.

## 7. Event list (generated)

| eventId | files | bus | loop | spatial | vol | pitch± | description |
|---|---|---|---|---|---|---|---|
| `melee.swing.light` | 14 | sfx |  | yes | 0.7 | 0.08 | Light attack whoosh |
| `melee.swing.heavy` | 7 | sfx |  | yes | 0.8 | 0.06 | Heavy attack whoosh |
| `melee.swing.flame` | 5 | sfx |  | yes | 0.75 | 0.06 | Christian's ember-lit swing layer (play with melee.swing.* when flame>0) |
| `melee.hit.flesh` | 9 | sfx |  | yes | 0.85 | 0.07 | Blade/blunt on flesh |
| `melee.hit.flesh.heavy` | 6 | sfx |  | yes | 0.9 | 0.05 | Heavy hit / crit on flesh |
| `melee.hit.armor` | 12 | sfx |  | yes | 0.8 | 0.07 | Hit on armor / shieldbearer plate |
| `melee.hit.smoke` | 6 | sfx |  | yes | 0.75 | 0.08 | Masked Servants: smoke & water, not flesh (§20) |
| `melee.hit.blocked` | 8 | sfx |  | yes | 0.7 | 0.07 | Player hit landed on an enemy guard |
| `melee.parry` | 7 | sfx |  | yes | 0.85 | 0.05 | Parry clang |
| `melee.parry.perfect` | 5 | sfx |  | yes | 0.95 | 0.03 | Perfect parry: clang + bell ring |
| `melee.block` | 6 | sfx |  | yes | 0.8 | 0.06 | Shield/weapon block |
| `melee.block.break` | 6 | sfx |  | yes | 0.9 | 0.04 | Guard broken |
| `melee.finisher` | 4 | sfx |  |  | 1.0 | 0.02 | Finisher: whoosh + deep impact + crunch + bell tail |
| `melee.draw` | 5 | sfx |  | yes | 0.6 | 0.05 | Draw melee weapon |
| `player.dodge` | 4 | sfx |  | yes | 0.6 | 0.08 | Dodge roll |
| `player.dodge.perfect` | 4 | sfx |  |  | 0.75 | 0.04 | Perfect dodge (time-slow cue) |
| `gun.pistol.fire` | 8 | sfx |  | yes | 0.9 | 0.04 | Dominion service pistol |
| `gun.rifle.fire` | 8 | sfx |  | yes | 0.95 | 0.03 | Magisterium carbine / rifles |
| `gun.smg.fire` | 8 | sfx |  | yes | 0.8 | 0.04 | Ration SMG (auto) |
| `gun.lmg.fire` | 6 | sfx |  | yes | 0.9 | 0.03 | Heavy automatic |
| `gun.shotgun.fire` | 6 | sfx |  | yes | 1.0 | 0.03 | Checkpoint shotgun |
| `gun.blackpowder.fire` | 8 | sfx |  | yes | 1.0 | 0.03 | Remembered Muster black-powder boom (layer gun.blackpowder.smoke) |
| `gun.blackpowder.smoke` | 4 | sfx |  | yes | 0.45 | 0.06 | Smoke hiss tail after a black-powder shot |
| `gun.blackpowder.cock` | 6 | sfx |  | yes | 0.7 | 0.04 | Flintlock hammer cock / primer click |
| `gun.blackpowder.ramrod` | 3 | sfx |  | yes | 0.7 | 0.05 | Ramrod slide (muzzle-loader reload) |
| `gun.energy.fire` | 6 | sfx |  | yes | 0.7 | 0.05 | Sky-Wreck arc repeater: electric crackle |
| `gun.zap` | 4 | sfx |  | yes | 0.6 | 0.06 | Generic zap |
| `gun.bow.fire` | 6 | sfx |  | yes | 0.75 | 0.06 | Bow / crossbow release |
| `gun.bow.draw` | 3 | sfx |  | yes | 0.55 | 0.05 | Bow draw creak |
| `gun.throw` | 6 | sfx |  | yes | 0.6 | 0.08 | Throwing knife / oil flask toss |
| `gun.arrow.impact` | 4 | sfx |  | yes | 0.7 | 0.06 | Arrow/knife thunk |
| `gun.reload.start` | 4 | sfx |  | yes | 0.5 | 0.05 | Reload begins (grip shift) |
| `gun.reload.magout` | 4 | sfx |  | yes | 0.7 | 0.04 | Magazine out |
| `gun.reload.magin` | 6 | sfx |  | yes | 0.75 | 0.04 | Magazine seated |
| `gun.reload.chamber` | 4 | sfx |  | yes | 0.8 | 0.03 | Chamber / rack / bolt |
| `gun.reload.shell` | 4 | sfx |  | yes | 0.65 | 0.06 | Shotgun shell inserted |
| `gun.reload.vent` | 5 | sfx |  | yes | 0.6 | 0.05 | Energy weapon heat vent |
| `gun.reload.overheat` | 3 | sfx |  | yes | 0.75 | 0.03 | Overheat alarm |
| `gun.reload.active` | 3 | sfx |  |  | 0.8 | 0.02 | Perfect active reload |
| `gun.reload.activeFail` | 3 | sfx |  |  | 0.7 | 0.02 | Fumbled active reload |
| `gun.casing` | 8 | sfx |  | yes | 0.4 | 0.08 | Brass casing bounce (delay 0.25-0.45 s after shot) |
| `gun.casing.shotgun` | 4 | sfx |  | yes | 0.45 | 0.06 | Plastic hull drop |
| `gun.dryfire` | 4 | sfx |  |  | 0.7 | 0.05 | Empty trigger click |
| `gun.draw` | 4 | sfx |  |  | 0.75 | 0.04 | Pick up / draw a gun: the satisfying "this is mine now" cue |
| `gun.lowammo` | 3 | ui |  |  | 0.4 | 0.0 | Low-ammo ping (§20); play on shot when mag <= 25% |
| `gun.hitmarker` | 4 | ui |  |  | 0.35 | 0.04 | Hit confirm tick |
| `gun.hitmarker.kill` | 4 | ui |  |  | 0.45 | 0.03 | Kill confirm |
| `gun.hitmarker.weak` | 4 | ui |  |  | 0.45 | 0.03 | Weak-point / headshot confirm |
| `magic.cast.christian` | 7 | sfx |  | yes | 0.8 | 0.06 | Christian's ember bolt cast (embers roar) |
| `magic.cast.natalie` | 8 | sfx |  | yes | 0.75 | 0.05 | Natalie's blue bolt cast (struck glass) |
| `magic.cast.wayward` | 4 | sfx |  | yes | 0.8 | 0.06 | Wayward Prince's crescent cast |
| `magic.cast.alt_christian` | 4 | sfx |  | yes | 0.7 | 0.06 | Rubble throw |
| `magic.cast.alt_wayward` | 3 | sfx |  | yes | 0.7 | 0.06 | Tankard throw |
| `magic.cast.alt_natalie` | 3 | sfx |  | yes | 0.85 | 0.04 | Radiant palm blast |
| `magic.travel.ember` | 1 | sfx | yes | yes | 0.5 | 0.05 | Ember projectile travel loop |
| `magic.travel.bolt` | 1 | sfx | yes | yes | 0.4 | 0.05 | Blue bolt travel loop |
| `magic.travel.crescent` | 1 | sfx | yes | yes | 0.45 | 0.05 | Crescent travel loop |
| `magic.impact.ember` | 5 | sfx |  | yes | 0.85 | 0.05 | Ember impact |
| `magic.impact.bolt` | 8 | sfx |  | yes | 0.8 | 0.06 | Bolt impact (glass ring) |
| `magic.impact.crescent` | 4 | sfx |  | yes | 0.8 | 0.05 | Crescent impact |
| `magic.impact.rubble` | 4 | sfx |  | yes | 0.85 | 0.06 | Rubble impact |
| `magic.impact.tankard` | 8 | sfx |  | yes | 0.75 | 0.06 | Tankard bonk |
| `magic.impact.palm` | 3 | sfx |  | yes | 0.9 | 0.04 | Radiant palm impact |
| `magic.hum.bluelight` | 2 | sfx | yes | yes | 0.35 | 0.0 | Blue-light hum loop (Natalie radiance, Lothen lamps, blue-lit props) |
| `magic.ability` | 4 | sfx |  |  | 0.85 | 0.03 | Ability activation |
| `magic.ultimate` | 2 | sfx |  |  | 1.0 | 0.0 | Ultimate activation |
| `magic.dispel` | 3 | sfx |  | yes | 0.6 | 0.04 | Projectile dispelled/eaten |
| `combat.explosion` | 8 | sfx |  | yes | 1.0 | 0.05 | Explosion |
| `combat.tier.up` | 4 | ui |  |  | 0.5 | 0.0 | Style/combo tier up |
| `combat.tier.reset` | 1 | ui |  |  | 0.4 | 0.0 | Tier spent/reset |
| `orc.grunt` | 16 | vo |  | yes | 0.8 | 0.08 | Orc effort/attack vocal |
| `orc.roar` | 14 | vo |  | yes | 0.85 | 0.07 | Orc roar (spawn/aggro) |
| `orc.hurt` | 16 | vo |  | yes | 0.8 | 0.08 | Orc pain |
| `orc.death` | 12 | vo |  | yes | 0.9 | 0.07 | Orc death |
| `orc.laugh` | 3 | vo |  | yes | 0.8 | 0.06 | Orc laugh (player down / taunt) |
| `orc.taunt` | 14 | vo |  | yes | 0.85 | 0.03 | Orc commander voice lines (English). Optional: use sparingly, e.g. round start from an Orc Captain |
| `orc.footstep` | 12 | sfx |  | yes | 0.45 | 0.08 | Heavy orc footstep |
| `hound.bark` | 5 | vo |  | yes | 0.8 | 0.08 | Gray hound bark/howl |
| `hound.hurt` | 5 | vo |  | yes | 0.75 | 0.08 | Gray hound yelp |
| `cultist.vocal` | 15 | vo |  | yes | 0.7 | 0.06 | Cultist invoker whisper/chant |
| `servant.vocal` | 10 | sfx |  | yes | 0.6 | 0.08 | Masked Servant gurgle (smoke & water) |
| `servant.dissolve` | 4 | sfx |  | yes | 0.8 | 0.05 | Masked Servant death (collapses into smoke/water) |
| `enemy.telegraph.white` | 1 | ui |  | yes | 0.5 | 0.0 | Parryable attack tell |
| `enemy.telegraph.yellow` | 2 | ui |  | yes | 0.55 | 0.0 | Block-only / grab tell |
| `enemy.telegraph.red` | 1 | ui |  | yes | 0.65 | 0.0 | Unblockable tell: dodge! |
| `boss.masked8.stinger.intro` | 2 | music |  |  | 1.0 | 0.0 | Masked Eight arrival stinger |
| `boss.masked8.stinger.phase` | 3 | music |  |  | 1.0 | 0.0 | Phase change / new mask stinger |
| `boss.masked8.stinger.defeat` | 3 | music |  |  | 1.0 | 0.0 | Masked Eight defeated |
| `boss.masked8.mask.shatter` | 4 | sfx |  | yes | 0.95 | 0.04 | A mask breaks |
| `boss.masked8.vocal` | 7 | vo |  | yes | 0.9 | 0.05 | Masked Eight vocal |
| `boss.masked8.roar` | 3 | vo |  | yes | 1.0 | 0.03 | Masked Eight roar |
| `door.unlock` | 7 | sfx |  | yes | 0.8 | 0.04 | Lock/bolt released |
| `door.open.wood` | 8 | sfx |  | yes | 0.85 | 0.04 | Wooden door opens |
| `door.open.stone` | 4 | sfx |  | yes | 0.95 | 0.03 | Heavy stone door grinds open |
| `door.open.gate` | 3 | sfx |  | yes | 1.0 | 0.02 | Iron gate / portcullis: chains then slam |
| `door.slam` | 8 | sfx |  | yes | 0.85 | 0.05 | Heavy door/gate closes |
| `barricade.repair` | 6 | sfx |  | yes | 0.75 | 0.06 | Board hammered back |
| `barricade.break` | 8 | sfx |  | yes | 0.85 | 0.06 | Board torn off |
| `buy.purchase` | 4 | sfx |  |  | 0.8 | 0.02 | Purchase chime (coins + bell) |
| `buy.denied` | 4 | ui |  |  | 0.6 | 0.0 | Not enough Valor / denied |
| `valor.gain` | 7 | ui |  |  | 0.45 | 0.1 | Valor earned tick |
| `catalogue.roll` | 6 | sfx |  | yes | 0.8 | 0.04 | Paper-Bird Catalogue: a flock of paper birds flutters off to fetch a weapon |
| `catalogue.reveal` | 3 | sfx |  | yes | 0.85 | 0.0 | A paper bird returns with the weapon |
| `catalogue.wrong` | 2 | sfx |  | yes | 0.8 | 0.0 | The bird flies off / refund |
| `catalogue.taken` | 6 | sfx |  | yes | 0.7 | 0.05 | Weapon taken from the bird |
| `font.temper` | 4 | sfx |  | yes | 1.0 | 0.02 | Storm-Tempering Font upgrade: thunder strikes the water |
| `font.idle` | 1 | ambience | yes | yes | 0.5 | 0.0 | Font water bubbling (spatial loop) |
| `lamp.perk` | 3 | sfx |  |  | 0.9 | 0.0 | Lothen Lamp relit: flame catch + bell + blue-light swell |
| `round.start` | 6 | sfx |  |  | 0.95 | 0.0 | Orc war-horn (round start) |
| `round.end` | 2 | sfx |  |  | 0.9 | 0.0 | A single bell, the Eternal City's (round end) |
| `round.special` | 1 | sfx |  |  | 1.0 | 0.0 | Special round horn |
| `pickup.health` | 7 | sfx |  |  | 0.7 | 0.05 | Health pickup |
| `pickup.ammo` | 4 | sfx |  |  | 0.7 | 0.05 | Ammo pickup |
| `pickup.weapon` | 5 | sfx |  |  | 0.75 | 0.04 | Weapon pickup |
| `pickup.slip` | 6 | sfx |  |  | 0.7 | 0.05 | Paper slip pickup |
| `pickup.drop` | 4 | sfx |  | yes | 0.5 | 0.05 | Loot appears |
| `ui.hover` | 6 | ui |  |  | 0.35 | 0.02 | Focus moved / hover |
| `ui.click` | 8 | ui |  |  | 0.5 | 0.02 | Button press |
| `ui.confirm` | 4 | ui |  |  | 0.55 | 0.0 | Confirm / accept |
| `ui.back` | 4 | ui |  |  | 0.5 | 0.0 | Back / cancel |
| `ui.error` | 4 | ui |  |  | 0.5 | 0.0 | Invalid action |
| `ui.toggle` | 7 | ui |  |  | 0.45 | 0.0 | Toggle / slider step |
| `ui.tab` | 5 | ui |  |  | 0.45 | 0.02 | Tab / page change |
| `ui.open` | 7 | ui |  |  | 0.5 | 0.0 | Menu open / pause |
| `ui.close` | 7 | ui |  |  | 0.5 | 0.0 | Menu close / resume |
| `ui.notify` | 3 | ui |  |  | 0.5 | 0.0 | Message / objective |
| `ui.notify.big` | 3 | ui |  |  | 0.6 | 0.0 | Big banner message |
| `ui.prompt.device` | 4 | ui |  |  | 0.3 | 0.0 | Input device switched (glyph swap), very quiet |
| `ui.rebind` | 4 | ui |  |  | 0.5 | 0.0 | Binding captured |
| `player.hurt` | 16 | vo |  |  | 0.8 | 0.04 | Player hurt (male heroes) |
| `player.hurt.female` | 7 | vo |  |  | 0.8 | 0.03 | Player hurt (Natalie) |
| `player.death` | 4 | vo |  |  | 0.9 | 0.0 | Player downed/killed (male heroes) |
| `player.death.female` | 2 | vo |  |  | 0.9 | 0.0 | Player downed/killed (Natalie) |
| `player.down.impact` | 5 | sfx |  |  | 0.85 | 0.03 | Body hits floor |
| `player.revive` | 2 | sfx |  |  | 0.9 | 0.0 | Revived (waking prayer-song cue placeholder) |
| `player.lowhealth.heartbeat` | 2 | sfx | yes |  | 0.7 | 0.0 | Low-health heartbeat loop (play below 35% HP; duck SFX bus) |
| `player.lowhealth.heartbeatFast` | 1 | sfx | yes |  | 0.75 | 0.0 | Critical-health heartbeat loop (<15%) |
| `player.footstep.stone` | 5 | sfx |  | yes | 0.35 | 0.06 | Footstep stone |
| `player.footstep.wood` | 9 | sfx |  | yes | 0.35 | 0.06 | Footstep wood (Library floors) |
| `player.footstep.carpet` | 5 | sfx |  | yes | 0.3 | 0.06 | Footstep carpet (reading hall) |
| `amb.library` | 1 | ambience | yes |  | 0.6 | 0.0 | Library of Barbelo interior room tone (large hall) |
| `amb.library.deep` | 1 | ambience | yes |  | 0.55 | 0.0 | Deep stacks / Cage Fourteen undertone |
| `amb.library.detail` | 16 | sfx |  | yes | 0.3 | 0.08 | Random one-shots for the library (play every 6-20 s at random positions) |
| `amb.fire` | 2 | ambience | yes | yes | 0.7 | 0.03 | Fire crackle loop (braziers, hearths, burning hazards) |
| `amb.wind` | 4 | ambience | yes |  | 0.5 | 0.0 | Wind loop (high windows, Bronze Doors, outdoor maps) |
| `amb.water` | 3 | ambience | yes | yes | 0.5 | 0.0 | Running water loop |
| `music.combat` | 1 | music | yes |  | 0.7 | 0.0 | Combat loop (rounds) |
| `music.boss` | 1 | music | yes |  | 0.75 | 0.0 | Boss loop |
| `music.masked8` | 1 | music | yes |  | 0.7 | 0.0 | Masked Eight theme (alt boss / dread) |
| `music.hub` | 2 | music | yes |  | 0.6 | 0.0 | Threshold Archive hub (choir). Not the hymn. |
| `music.library.calm` | 1 | music | yes |  | 0.55 | 0.0 | Between rounds / exploring the stacks |
| `music.stinger.runOver` | 2 | music |  |  | 0.8 | 0.0 | Run over (dead) |
| `music.stinger.extracted` | 2 | music |  |  | 0.8 | 0.0 | Extracted through the Bronze Doors |
