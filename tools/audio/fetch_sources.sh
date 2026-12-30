#!/usr/bin/env bash
# Re-download the raw audio sources used by build_audio.py into $AUDIO_SRC (default /workspace/audio-src).
# Raw sources are NOT committed (≈600 MB). Licenses were verified 2026-10-03; re-verify if a page changed.
set -euo pipefail
S=${AUDIO_SRC:-/workspace/audio-src}; mkdir -p "$S/oga/x" "$S/fs"; cd "$S"
for p in rpg-audio impact-sounds interface-sounds sci-fi-sounds digital-audio ui-audio casino-audio music-jingles; do
  u=$(curl -sL "https://kenney.nl/assets/$p" | grep -oE 'https://kenney.nl/media/pages/assets/[^"]+\.zip' | head -1)
  curl -sL -o "$p.zip" "$u"; mkdir -p "$p"; unzip -qo "$p.zip" -d "$p"
done
cd oga; B=https://opengameart.org/sites/default/files
for f in "Prepared%20SFX%20Library.7z" "22%20Magnum.wav" "22%20Pistol.wav" "Black%20Powder.wav" assaultriflereload1_0.wav gunreload1.wav shotguncock_0.wav \
  gun_reload_-_starninjas.zip equipmentclicks.wav sword_-_starninjas_1.zip sword_clash_-_starninjas_0.zip swishes.zip "melee%20sounds.zip" \
  medieval_sfx_weapon_on_weapon_1_of_2.7z medieval_sfx_weapon_on_weapon_2_of_2.7z theircoming.ogg theircoming3.ogg heartbeat_fast_0.wav heartbeat_slow_0.wav \
  fire-1.wav fire.wav wind.zip "wind%20woosh%20loop.ogg" dungeon_ambient_1.ogg 80-CC0-creature-SFX_0.zip rpg_sound_pack.zip 100-CC0-SFX_0.zip sfx_100_v2.zip \
  100-CC0-wood-metal-SFX.zip sfx_breaking_and_falling.zip water-splash-slime-sfx.zip sci-fi-sfx.zip 80-CC0-RPG-SFX_0.zip 25-CC0-bang-sfx.zip \
  8_rpg_battle_magic_sfx_free_samples.zip slightscreams.7z "death%20pain%20grunts.wav" female_hurt_grunts_groans_1.ogg wings_flap_large.zip dragonflap.wav \
  stone_door.ogg all_orc_commander_audio_files_0.zip whoosh2_0.wav pleasing-bell.wav michelbaradari-monsters.7z battleThemeA.mp3 \
  "CleytonRX%20-%20Battle%20RPG%20Theme%20Var.ogg" "Fantasy%20Choir%201.mp3" "Fantasy%20Choir%202.mp3" Forgoten_tombs_1.mp3 "The%20Dark%20Amulet.mp3"; do
  out=$(python3 -c "import urllib.parse,sys;print(urllib.parse.unquote(sys.argv[1]))" "$f"); [ -f "$out" ] || curl -sfL -o "$out" "$B/$f"
done
for z in *.zip; do mkdir -p "x/${z%.zip}"; unzip -qo "$z" -d "x/${z%.zip}"; done
[ -x ../venv/bin/python ] || { python3 -m venv ../venv; ../venv/bin/pip -q install numpy soundfile py7zr; }
for z in *.7z; do mkdir -p "x/${z%.7z}"; ../venv/bin/python -c "import py7zr,sys;py7zr.SevenZipFile(sys.argv[1]).extractall(sys.argv[2])" "$z" "x/${z%.7z}"; done
cd ../fs
# Freesound CC0 sounds: HQ previews + scraped metadata (license must be CC0, checked by sources.py)
for p in Ali_6868/sounds/384919 saturdaysoundguy/sounds/394180 checholio/sounds/443817 checholio/sounds/443818 omerbhatti34/sounds/521552 \
  JoeDinesSound/sounds/534956 Palaniru/sounds/720201 Palaniru/sounds/720202 Palaniru/sounds/720203 DeVern/sounds/512490 GrayJoy/sounds/210102 \
  MrGungus/sounds/773860 Kmarz1/sounds/593908 Willlewis/sounds/244345 craigsmith/sounds/675618 N3pomuk/sounds/656397 jriches1/sounds/817931 \
  DaniloSFX/sounds/672776 bbrocer/sounds/382654 Aquafeniz/sounds/468113 TurboFool/sounds/561009 Clusman/sounds/543118 Hupguy/sounds/138259 \
  Mikes-MultiMedia/sounds/349696 chungus43A/sounds/721812 JakobGille/sounds/693774 Cloud-10/sounds/688735; do
  id=${p##*/}; u=${p%%/*}; h=$(curl -sL -A "Mozilla/5.0" "https://freesound.org/people/$p/")
  t=$(echo "$h" | grep -oE '<title>[^<]+' | sed 's/<title>Freesound - //;s/ by [^ ]*$//'); lic=$(echo "$h" | grep -oE 'creativecommons.org/[a-z/.0-9]+' | sort -u | head -1)
  pv=$(echo "$h" | grep -oE 'https://cdn.freesound.org/previews/[^"]+-hq\.mp3' | head -1); curl -sfL -o "fs_$id.mp3" "$pv"
  python3 -c "import json,sys,html;i,u,t,l,pv,pg=sys.argv[1:];json.dump(dict(id=i,author=u,title=html.unescape(t),license='CC0-1.0' if 'zero' in l else l,licenseUrl='https://'+l,preview=pv,url=pg),open(f'fs_{i}.json','w'),indent=1)" \
    "$id" "$u" "$t" "$lic" "$pv" "https://freesound.org/people/$p/"
done
echo "sources ready in $S"
