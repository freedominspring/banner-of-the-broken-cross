"""Source registry: every pack/file we pull audio from, with verified license info.
Raw downloads live OUTSIDE the repo in $AUDIO_SRC (default /workspace/audio-src); see fetch notes in docs/audio-integration.md."""
import glob, json, os
SRC = os.environ.get('AUDIO_SRC', '/workspace/audio-src')
CC0 = ('CC0-1.0', 'https://creativecommons.org/publicdomain/zero/1.0/')
BY3 = ('CC-BY-3.0', 'https://creativecommons.org/licenses/by/3.0/')
BY4 = ('CC-BY-4.0', 'https://creativecommons.org/licenses/by/4.0/')
O = SRC + '/oga'; X = O + '/x'

def kenney(slug, title):
    return dict(root=f'{SRC}/{slug}/Audio', title=f'Kenney {title}', author='Kenney (kenney.nl)', url=f'https://kenney.nl/assets/{slug}', lic=CC0)
def oga(root, slug, title, author, lic=CC0):
    return dict(root=root, title=title, author=author, url=f'https://opengameart.org/content/{slug}', lic=lic)

PACKS = {
 'kenney_rpg': kenney('rpg-audio', 'RPG Audio'),
 'kenney_impact': kenney('impact-sounds', 'Impact Sounds'),
 'kenney_interface': kenney('interface-sounds', 'Interface Sounds'),
 'kenney_scifi': kenney('sci-fi-sounds', 'Sci-fi Sounds'),
 'kenney_digital': kenney('digital-audio', 'Digital Audio'),
 'kenney_ui': kenney('ui-audio', 'UI Audio'),
 'kenney_casino': kenney('casino-audio', 'Casino Audio'),
 'kenney_jingles': kenney('music-jingles', 'Music Jingles'),
 'rd_100': oga(X+'/100-CC0-SFX_0', '100-cc0-sfx', '100 CC0 SFX', 'rubberduck'),
 'rd_100v2': oga(X+'/sfx_100_v2', '100-cc0-sfx-2', '100 CC0 SFX #2', 'rubberduck'),
 'rd_woodmetal': oga(X+'/100-CC0-wood-metal-SFX', '100-cc0-metal-and-wood-sfx', '100 CC0 metal and wood SFX', 'rubberduck'),
 'rd_bang': oga(X+'/25-CC0-bang-sfx', '25-cc0-bang-firework-sfx', '25 CC0 bang / firework SFX', 'rubberduck'),
 'rd_rpg80': oga(X+'/80-CC0-RPG-SFX_0', '80-cc0-rpg-sfx', '80 CC0 RPG SFX', 'rubberduck'),
 'rd_creature': oga(X+'/80-CC0-creature-SFX_0', '80-cc0-creature-sfx', '80 CC0 creature SFX', 'rubberduck'),
 'rd_bfh': oga(X+'/sfx_breaking_and_falling', '75-cc0-breaking-falling-hit-sfx', '75 CC0 breaking/falling/hit SFX', 'rubberduck'),
 'rd_water': oga(X+'/water-splash-slime-sfx', '40-cc0-water-splash-slime-sfx', '40 CC0 water/splash/slime SFX', 'rubberduck'),
 'rd_scifi': oga(X+'/sci-fi-sfx', '50-cc0-sci-fi-sfx', '50 CC0 Sci-Fi SFX', 'rubberduck'),
 'firearm_lib': oga(X+'/Prepared SFX Library/Prepared SFX Library', 'the-free-firearm-sound-library', 'The Free Firearm Sound Library', 'Ben Jaszczak et al. (submitted by MedicineStorm)'),
 'kurt_guns': oga(O, 'gunshots', 'Gunshots', 'kurt'),
 'springy_reload': oga(O, 'gun-reload-sounds', 'Gun Reload Sounds', 'SpringySpringo'),
 'starninjas_reload': oga(X+'/gun_reload_-_starninjas', '2-gun-reloads', '2 Gun Reloads', 'StarNinjas'),
 'lfa_clicks': oga(O, 'equipment-clicks-ii', 'Equipment Clicks II', 'LFA'),
 'starninjas_sword': oga(X+'/sword_-_starninjas_1/sword - StarNinjas', '20-sword-sound-effects-attacks-and-clashes', '20 Sword Sound Effects (attacks)', 'StarNinjas'),
 'starninjas_clash': oga(X+'/sword_clash_-_starninjas_0', '20-sword-sound-effects-attacks-and-clashes', '20 Sword Sound Effects (clashes)', 'StarNinjas'),
 'ad_swish': oga(X+'/swishes/swishes', 'swishes-sound-pack', 'Swishes Sound Pack', 'artisticdude'),
 'ad_rpg': oga(X+'/rpg_sound_pack/RPG Sound Pack', 'rpg-sound-pack', 'RPG Sound Pack', 'artisticdude'),
 'remaxim_melee': oga(X+'/melee sounds/melee sounds', '3-melee-sounds', '3 Melee Sounds', 'remaxim'),
 'medieval_impacts': oga(X, 'medieval-sound-effects-weapon-impacts', 'Medieval Sound Effects: Weapon Impacts', 'Ben Jaszczak & Brian Nelson (submitted by MedicineStorm)'),
 'stumpy_horn': oga(O, 'their-coming-generic-horn-sound', "They're Coming (generic horn sound)", 'StumpyStrust'),
 'bart_heart': oga(O, 'heartbeat-sounds', 'Heartbeat Sounds', 'bart'),
 'antum_fire': oga(O, 'fire-crackling', 'Fire Crackling', 'AntumDeluge'),
 'pagdev_fire': oga(O, 'fireplace-sound-loop', 'Fireplace Sound Loop', 'PagDev'),
 'ignasd_wind': oga(X+'/wind/wind', 'wind', 'Wind', 'IgnasD'),
 'sketch_wind': oga(O, 'wind-whoosh-loop', 'Wind Whoosh Loop', 'SketchMan3'),
 'jagged_dungeon': oga(O, 'loopable-dungeon-ambience', 'Loopable Dungeon Ambience', 'JaggedStone'),
 'jerimee_thunder': oga(O, 'thunder', 'Thunder', 'Jerimee', BY3),
 'qubodup_screams': oga(X+'/slightscreams', '15-vocal-male-strainhurtpainjump-sounds', '15 vocal male strain/hurt/pain/jump sounds', 'qubodup'),
 'bard_grunts': oga(O, 'grunts-male-death-and-pain', 'Grunts: Male Death and Pain', 'thebardofblasphemy'),
 'nv_female': oga(O, 'female-hurt-grunts-groans', 'Female Hurt Grunts & Groans', 'Nocturnal_Vanguard'),
 'antum_wings': oga(X+'/wings_flap_large', 'large-wings-flap', 'Large Wings Flap', 'AntumDeluge'),
 'vishwa_flap': oga(O, 'dragon-flap-0', 'Dragon Flap', 'VishwaJai'),
 'bonebrah_stone': oga(O, 'stone-door', 'Stone Door', 'bonebrah'),
 'rockk_orc': oga(X+'/all_orc_commander_audio_files_0', 'orc-voice', 'Orc Voice (orc commander)', 'Tim Rockk'),
 'baradari_monsters': oga(X+'/michelbaradari-monsters/monster', '15-monster-gruntpaindeath-sounds', '15 monster grunt/pain/death sounds', 'Michel Baradari (submitted by qubodup)', BY3),
 'pyrano_whoosh': oga(O, 'air-whoosh', 'Air Whoosh', 'pyranostudios'),
 'spring_bell': oga(O, 'pleasing-bell-sound-effect', 'Pleasing Bell Sound Effect', 'Spring Spring'),
 'leohpaz_magic': oga(X+'/8_rpg_battle_magic_sfx_free_samples', '8-magic-attacks', '8 Magic Attacks (RPG Battle Magic SFX free samples)', 'leohpaz', BY4),
 # music
 'cynic_battleA': oga(O, 'battle-theme-a', 'Battle Theme A', 'cynicmusic'),
 'cleyton_battle': oga(O, 'boss-battle-theme', 'Boss Battle Theme (Battle RPG Theme Var.)', 'CleytonKauffman'),
 'cesisco_choir': oga(O, 'fantasy-choir-3-orchestral-pieces', 'Fantasy Choir (3 orchestral pieces)', 'cesisco'),
 'kindland_tombs': oga(O, 'forgoten-tomb-ambience', 'Forgotten Tomb Ambience', 'kindland'),
 'pablo_amulet': oga(O, 'the-dark-amulet-dark-mage-theme', 'The Dark Amulet (dark mage theme)', 'Matthew Pablo (www.matthewpablo.com)', BY3),
}
# Freesound files (HQ previews of CC0 sounds; metadata scraped from each sound page at download time)
for j in glob.glob(SRC + '/fs/fs_*.json'):
    m = json.load(open(j))
    assert m['license'] == 'CC0-1.0', j
    PACKS['fs_' + m['id']] = dict(root=SRC + '/fs', title=m['title'], author=m['author'] + ' (Freesound)', url=m['url'], lic=CC0, file=f"fs_{m['id']}.mp3")
