#!/usr/bin/env python3
"""Barbelo Horde audio build: raw CC0/CC-BY sources -> trimmed, loudness-normalized OGG+MP3 + audio-manifest.json.
Run: AUDIO_SRC=/workspace/audio-src tools/audio/.venv/bin/python tools/audio/build_audio.py [--only prefix]"""
import glob, json, os, re, sys, hashlib
from concurrent.futures import ThreadPoolExecutor
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from audiolib import *
from sources import PACKS

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(REPO, 'assets', 'audio')
TARGET = {'sfx': -16.0, 'ui': -18.0, 'vo': -16.0, 'amb': -24.0, 'music': -18.0}

class S:
    """A source selector. pattern is a glob relative to the pack root (or omitted for single-file Freesound packs)."""
    def __init__(self, pack, pattern=None, n=None, pitch=1.0, seg=None, segargs=None, pick=None, start=None, dur=None,
                 filt=None, maxlen=None, sort=None, stereo=False, exclude=None):
        self.__dict__.update(locals()); del self.__dict__['self']
    def files(self):
        p = PACKS[self.pack]
        pat = self.pattern or p.get('file')
        fs = sorted(glob.glob(os.path.join(p['root'], pat)))
        fs = [f for f in fs if '__MACOSX' not in f]
        if self.exclude: fs = [f for f in fs if not re.search(self.exclude, os.path.basename(f))]
        if not fs: raise FileNotFoundError(f'{self.pack}: {pat}')
        return fs
    def clips(self):
        out = []
        for f in self.files():
            a = decode(f, mono=not self.stereo, start=self.start, dur=self.dur, pitch=self.pitch, filt=self.filt)
            if self.seg == 'split': cs = split_silence(a, **(self.segargs or {}))
            elif self.seg == 'onsets': cs = onsets(a, **(self.segargs or {}))
            else: cs = [a]
            out += [(c, os.path.relpath(f, PACKS[self.pack]['root'])) for c in cs]
        if self.sort == 'long': out.sort(key=lambda c: -len(c[0]))
        if self.sort == 'short': out.sort(key=lambda c: len(c[0]))
        if self.pick is not None: out = [out[i] for i in self.pick if i < len(out)]
        if self.n: out = spread(out, self.n)
        if self.maxlen:
            out = [(fades(c[:int(SR*self.maxlen)], fout=min(0.25, self.maxlen/3)) if len(c) > SR*self.maxlen else c, n) for c, n in out]
        return [(c, [(self.pack, n)]) for c, n in out]

class Mx:
    """Layered design: n variants, variant i takes clip (i + k*shift) of each layer. layers = [(S, offset_s, gain_db)]."""
    def __init__(self, layers, n=3, shift=1): self.layers, self.n, self.shift = layers, n, shift
    def clips(self):
        L = [(s.clips(), off, g) for s, off, g in self.layers]
        out = []
        for i in range(self.n):
            parts, cred = [], []
            for k, (cs, off, g) in enumerate(L):
                c, cr = cs[(i + k*self.shift) % len(cs)]
                parts.append((trim(c), off, g)); cred += cr
            out.append((mix(parts), cred))
        return out

def spread(xs, n):
    if len(xs) <= n: return xs
    idx = np.linspace(0, len(xs)-1, n).round().astype(int)
    return [xs[i] for i in idx]

def repitch(a, f):
    n = int(len(a)/f); x = np.linspace(0, len(a)-1, n)
    if a.ndim == 1: return np.interp(x, np.arange(len(a)), a).astype(np.float32)
    return np.stack([np.interp(x, np.arange(len(a)), a[:, c]) for c in range(2)], 1).astype(np.float32)

EVENTS = []
def E(eid, cat, srcs, vol=0.8, pv=0.05, kind='sfx', loop=False, minvar=0, maxn=10, spatial=True, maxVoices=None,
      cooldownMs=None, notrim=False, xf=None, bus=None, desc='', sim=''):
    EVENTS.append(dict(eid=eid, cat=cat, srcs=srcs, vol=vol, pv=pv, kind=kind, loop=loop, minvar=minvar, maxn=maxn,
                       spatial=spatial, maxVoices=maxVoices, cooldownMs=cooldownMs, notrim=notrim, xf=xf,
                       bus=bus or {'sfx': 'sfx', 'ui': 'ui', 'vo': 'vo', 'amb': 'ambience', 'music': 'music'}[kind], desc=desc, sim=sim))

# ---------------------------------------------------------------- MELEE
E('melee.swing.light', 'melee', [S('ad_swish', 'swish-*.wav'), S('ad_rpg', 'battle/swing*.wav'), S('starninjas_sword', 'sword.*.ogg', n=4)],
  vol=0.7, pv=0.08, maxn=14, desc='Light attack whoosh', sim="swing{heavy:false}")
E('melee.swing.heavy', 'melee', [S('pyrano_whoosh', 'whoosh2_0.wav', seg='split', pitch=0.85, maxlen=0.9), S('ad_swish', 'swish-[1-6].wav', pitch=0.78)],
  vol=0.8, pv=0.06, maxn=8, minvar=5, desc='Heavy attack whoosh', sim="swing{heavy:true}")
E('melee.swing.flame', 'melee', [Mx([(S('ad_swish', 'swish-*.wav', n=5), 0, 0), (S('rd_rpg80', 'spell_fire_0[1-5].ogg'), 0.0, -5)], n=5)],
  vol=0.75, pv=0.06, desc="Christian's ember-lit swing layer (play with melee.swing.* when flame>0)", sim="swing{hero:'christian',flame>0}")
E('melee.hit.flesh', 'melee', [Mx([(S('kenney_impact', 'impactPunch_heavy_00*.ogg'), 0, 0), (S('rd_rpg80', 'blade_0*.ogg'), 0, -5)], n=6),
                               S('kenney_rpg', 'knifeSlice*.ogg'), S('kenney_rpg', 'chop.ogg')],
  vol=0.85, pv=0.07, maxn=10, desc='Blade/blunt on flesh', sim="hit{mat:'flesh',source:'melee'}")
E('melee.hit.flesh.heavy', 'melee', [Mx([(S('kenney_impact', 'impactPunch_heavy_00*.ogg', pitch=0.82), 0, 0), (S('rd_bfh', 'bfh1_hit_0[1-6].ogg'), 0, -6),
                                        (S('rd_rpg80', 'blade_0*.ogg', pitch=0.9), 0, -8)], n=6)],
  vol=0.9, pv=0.05, desc='Heavy hit / crit on flesh', sim="hit{mat:'flesh',heavy|crit}")
E('melee.hit.armor', 'melee', [S('kenney_impact', 'impactPlate_medium_00*.ogg'), S('kenney_impact', 'impactPlate_heavy_00*.ogg'), S('kenney_impact', 'impactMetal_medium_00[0-2].ogg')],
  vol=0.8, pv=0.07, maxn=12, desc='Hit on armor / shieldbearer plate', sim="hit{mat:'metal'}")
E('melee.hit.smoke', 'melee', [Mx([(S('rd_water', 'splash_0[1-6].ogg'), 0, -2), (S('rd_100v2', 'sfx100v2_air_0*.ogg'), 0, -4)], n=6)],
  vol=0.75, pv=0.08, desc='Masked Servants: smoke & water, not flesh (§20)', sim="hit{mat:'smoke'}")
E('melee.hit.blocked', 'melee', [S('kenney_impact', 'impactWood_medium_00*.ogg'), S('kenney_impact', 'impactPlank_medium_00*.ogg')],
  vol=0.7, pv=0.07, maxn=8, desc='Player hit landed on an enemy guard', sim="hit{blocked:true}")
E('melee.parry', 'melee', [S('medieval_impacts', '*/*Blade on Blade.wav', seg='onsets', segargs=dict(minsep=0.4, tail=0.9, top=1), n=10), S('starninjas_clash', 'sword_clash.*.ogg', n=6)],
  vol=0.85, pv=0.05, maxn=14, desc='Parry clang', sim="parry{perfect:false}")
E('melee.parry.perfect', 'melee', [Mx([(S('starninjas_clash', 'sword_clash.[1-5].ogg'), 0, 0), (S('kenney_impact', 'impactBell_heavy_00*.ogg'), 0, -9),
                                      (S('kenney_impact', 'impactMetal_heavy_00*.ogg'), 0, -6)], n=5)],
  vol=0.95, pv=0.03, desc='Perfect parry: clang + bell ring', sim="parry{perfect:true}")
E('melee.block', 'melee', [Mx([(S('kenney_impact', 'impactWood_heavy_00*.ogg'), 0, 0), (S('rd_woodmetal', 'metal_hit_0*.ogg'), 0, -8)], n=6)],
  vol=0.8, pv=0.06, desc='Shield/weapon block', sim="block{broke:false}")
E('melee.block.break', 'melee', [S('rd_woodmetal', 'wood_breaking_0*.ogg'), S('rd_bfh', 'bfh1_wood_breaking_0*.ogg')],
  vol=0.9, pv=0.04, maxn=6, desc='Guard broken', sim="block{broke:true}")
E('melee.finisher', 'melee', [Mx([(S('pyrano_whoosh', 'whoosh2_0.wav', seg='split', pitch=0.8, maxlen=0.55), 0, -3), (S('kenney_impact', 'impactPunch_heavy_00*.ogg', pitch=0.7), 0.12, 0),
                                 (S('rd_bfh', 'bfh1_rock_breaking_0*.ogg'), 0.12, -7), (S('kenney_impact', 'impactBell_heavy_00*.ogg', pitch=0.6), 0.14, -12)], n=4)],
  vol=1.0, pv=0.02, spatial=False, desc='Finisher: whoosh + deep impact + crunch + bell tail', sim="finisher")
E('melee.draw', 'melee', [S('ad_rpg', 'battle/sword-unsheathe*.wav'), S('kenney_rpg', 'drawKnife*.ogg')],
  vol=0.6, pv=0.05, maxn=8, desc='Draw melee weapon', sim="draw{gun:false}")
E('player.dodge', 'player', [Mx([(S('kenney_rpg', 'cloth*.ogg'), 0, 0), (S('ad_swish', 'swish-1[0-3].wav', pitch=1.1), 0, -7)], n=4)],
  vol=0.6, pv=0.08, desc='Dodge roll', sim="dodge{perfect:false}")
E('player.dodge.perfect', 'player', [Mx([(S('kenney_rpg', 'cloth*.ogg'), 0, 0), (S('kenney_digital', 'phaseJump*.ogg'), 0, -9)], n=4)],
  vol=0.75, pv=0.04, spatial=False, desc='Perfect dodge (time-slow cue)', sim="dodge{perfect:true}")

# ---------------------------------------------------------------- GUNS
COMP = 'acompressor=threshold=-20dB:ratio=3:attack=2:release=90:makeup=2,alimiter=level_in=3:limit=0.5:attack=1:release=60:level=0'
G = dict(seg='onsets', filt=COMP)
E('gun.pistol.fire', 'guns', [S('firearm_lib', d + '/*.wav', **G, segargs=dict(minsep=0.3, tail=0.8, top=2), n=2) for d in ['1911', 'Walther PPQ', 'Bersa', 'Ruger Mark III']],
  vol=0.9, pv=0.04, maxn=8, maxVoices=6, desc='Dominion service pistol', sim="shot{sound:'pistol'}")
E('gun.rifle.fire', 'guns', [S('firearm_lib', d + '/*.wav', **G, segargs=dict(minsep=0.3, tail=1.1, top=2), n=2) for d in ['AR-15', 'Tikka', 'SKS', 'Savage 10 .300 Blackout']],
  vol=0.95, pv=0.03, maxn=8, maxVoices=6, desc='Magisterium carbine / rifles', sim="shot{sound:'rifle'}")
E('gun.smg.fire', 'guns', [S('firearm_lib', d + '/*.wav', **G, segargs=dict(minsep=0.07, tail=0.35, top=4), n=4) for d in ['Carl Gustav M45', 'PPSh']],
  vol=0.8, pv=0.04, maxn=8, maxVoices=8, desc='Ration SMG (auto)', sim="shot{sound:'smg', gun!='arc_repeater'}")
E('gun.lmg.fire', 'guns', [S('firearm_lib', 'AK-47/*.wav', **G, segargs=dict(minsep=0.08, tail=0.45, top=3), n=6, pitch=0.93)],
  vol=0.9, pv=0.03, maxn=6, maxVoices=8, desc='Heavy automatic', sim="shot{sound:'lmg'}")
E('gun.shotgun.fire', 'guns', [S('firearm_lib', d + '/*.wav', **G, segargs=dict(minsep=0.4, tail=1.2, top=2), n=2) for d in ['Mossberg', 'Nova', 'Model 12']],
  vol=1.0, pv=0.03, maxn=6, maxVoices=4, desc='Checkpoint shotgun', sim="shot{sound:'shotgun'}")
E('gun.blackpowder.fire', 'guns', [S('kurt_guns', 'Black Powder.wav', **G, segargs=dict(minsep=0.4, tail=1.4, top=4)),
                                    S('fs_593908', **G, segargs=dict(minsep=0.3, tail=1.2, top=2)), S('fs_244345', maxlen=1.6, filt=COMP), S('fs_675618', maxlen=1.8, filt=COMP)],
  vol=1.0, pv=0.03, maxn=8, maxVoices=4, desc='Remembered Muster black-powder boom (layer gun.blackpowder.smoke)', sim="shot{gun in REMEMBERED_MUSTER}")
E('gun.blackpowder.smoke', 'guns', [S('rd_100v2', 'sfx100v2_air_0*.ogg', pitch=0.7, filt='lowpass=f=5000')],
  vol=0.45, pv=0.06, minvar=4, desc='Smoke hiss tail after a black-powder shot', sim="(layer, +0.05 s)")
E('gun.blackpowder.cock', 'guns', [S('fs_656397', seg='split', segargs=dict(gap=0.08, minlen=0.04, rel=-28), n=6)],
  vol=0.7, pv=0.04, desc='Flintlock hammer cock / primer click', sim="reload{stage:'chamber'} for black powder")
E('gun.blackpowder.ramrod', 'guns', [S('fs_817931')], vol=0.7, pv=0.05, minvar=3, desc='Ramrod slide (muzzle-loader reload)', sim="reload{stage:'start'|'magin'} for black powder")
E('gun.energy.fire', 'guns', [Mx([(S('kenney_scifi', 'laserSmall_00*.ogg'), 0, 0), (S('kenney_digital', 'zap*.ogg'), 0, -7)], n=6)],
  vol=0.7, pv=0.05, maxVoices=8, desc='Sky-Wreck arc repeater: electric crackle', sim="shot{gun:'arc_repeater'}")
E('gun.zap', 'guns', [S('kenney_digital', 'zap[12].ogg'), S('kenney_digital', 'zapTwoTone*.ogg')], vol=0.6, pv=0.06, minvar=4, desc='Generic zap', sim="shot{sound:'zap'}")
E('gun.bow.fire', 'guns', [S('fs_394180'), S('fs_384919', dur=0.55), S('ad_swish', 'swish-[7-9].wav', pitch=1.25)],
  vol=0.75, pv=0.06, minvar=6, maxn=8, desc='Bow / crossbow release', sim="shot{sound:'bow', gun:'great_bow'}")
E('gun.bow.draw', 'guns', [S('fs_443817'), S('fs_443818')], vol=0.55, pv=0.05, minvar=3, desc='Bow draw creak', sim="draw{weapon:'great_bow'} / aim start")
E('gun.throw', 'guns', [S('ad_swish', 'swish-1[0-3].wav', pitch=1.3), S('kenney_rpg', 'cloth[12].ogg', pitch=1.2)],
  vol=0.6, pv=0.08, maxn=6, desc='Throwing knife / oil flask toss', sim="shot{sound:'bow', gun:'throwing_knives'|'oil_flasks'}")
E('gun.arrow.impact', 'guns', [S('fs_521552'), S('fs_534956', maxlen=0.7)], vol=0.7, pv=0.06, minvar=4, desc='Arrow/knife thunk', sim="hit{source:'gun'} for projectile weapons")
E('gun.reload.start', 'guns', [S('kenney_rpg', 'handleSmallLeather*.ogg'), S('kenney_rpg', 'beltHandle*.ogg')], vol=0.5, pv=0.05, maxn=4, desc='Reload begins (grip shift)', sim="reload{stage:'start'}")
E('gun.reload.magout', 'guns', [S('lfa_clicks', 'equipmentclicks.wav', seg='split', segargs=dict(gap=0.08, rel=-30), pick=[0, 1]), S('kenney_rpg', 'metalLatch.ogg'),
                                 S('springy_reload', 'assaultriflereload1_0.wav', seg='split', segargs=dict(gap=0.06, rel=-28), pick=[0])],
  vol=0.7, pv=0.04, minvar=4, desc='Magazine out', sim="reload{stage:'magout'}")
E('gun.reload.magin', 'guns', [S('springy_reload', 'gunreload1.wav', seg='split', segargs=dict(gap=0.06, rel=-28)), S('springy_reload', 'assaultriflereload1_0.wav', seg='split', segargs=dict(gap=0.06, rel=-28), pick=[1, 2]),
                                S('lfa_clicks', 'equipmentclicks.wav', seg='split', segargs=dict(gap=0.08, rel=-30), pick=[2, 3])],
  vol=0.75, pv=0.04, minvar=4, maxn=6, desc='Magazine seated', sim="reload{stage:'magin'}")
E('gun.reload.chamber', 'guns', [S('springy_reload', 'shotguncock_0.wav'), S('starninjas_reload', 'gun_reload.*.ogg')], vol=0.8, pv=0.03, minvar=4, desc='Chamber / rack / bolt', sim="reload{stage:'chamber'}")
E('gun.reload.shell', 'guns', [Mx([(S('kenney_rpg', 'metalClick.ogg', pitch=1.1), 0, 0), (S('kenney_impact', 'impactPlate_light_00*.ogg', pitch=1.3), 0, -10)], n=4)],
  vol=0.65, pv=0.06, desc='Shotgun shell inserted', sim="reload{stage:'shell'}")
E('gun.reload.vent', 'guns', [S('kenney_scifi', 'thrusterFire_00[0-2].ogg', maxlen=0.8), S('rd_100v2', 'sfx100v2_air_0[12].ogg')], vol=0.6, pv=0.05, desc='Energy weapon heat vent', sim="reload{stage:'vent'}")
E('gun.reload.overheat', 'guns', [Mx([(S('kenney_scifi', 'forceField_00*.ogg', pitch=0.7), 0, -3), (S('kenney_digital', 'phaserDown*.ogg'), 0, 0)], n=3)], vol=0.75, pv=0.03, desc='Overheat alarm', sim="reload{stage:'overheat'}")
E('gun.reload.active', 'guns', [Mx([(S('kenney_rpg', 'metalLatch.ogg'), 0, 0), (S('kenney_interface', 'confirmation_00*.ogg'), 0.02, -6)], n=3)], vol=0.8, pv=0.02, spatial=False, desc='Perfect active reload', sim="reload{stage:'active'}")
E('gun.reload.activeFail', 'guns', [Mx([(S('kenney_rpg', 'metalPot*.ogg'), 0, 0), (S('kenney_interface', 'error_00[1-3].ogg'), 0, -9)], n=3)], vol=0.7, pv=0.02, spatial=False, desc='Fumbled active reload', sim="reload{stage:'activeFail'}")
E('gun.casing', 'guns', [S('fs_210102', seg='split', segargs=dict(gap=0.15, rel=-32, minlen=0.05), n=10, maxlen=0.6)], vol=0.4, pv=0.08, maxn=10, cooldownMs=30, desc='Brass casing bounce (delay 0.25-0.45 s after shot)', sim="shot (non-shotgun firearms)")
E('gun.casing.shotgun', 'guns', [S('fs_773860', seg='split', segargs=dict(gap=0.12, rel=-32)), S('fs_773860', pitch=0.9)], vol=0.45, pv=0.06, minvar=4, desc='Plastic hull drop', sim="shot{sound:'shotgun'} / chamber")
E('gun.dryfire', 'guns', [S('kenney_rpg', 'metalClick.ogg', pitch=1.25), S('lfa_clicks', 'equipmentclicks.wav', seg='split', segargs=dict(gap=0.08, rel=-30), pick=[0, 2])],
  vol=0.7, pv=0.05, minvar=4, spatial=False, desc='Empty trigger click', sim="dryfire")
E('gun.draw', 'guns', [Mx([(S('kenney_rpg', 'beltHandle*.ogg'), 0, 0), (S('kenney_rpg', 'metalLatch.ogg'), 0.12, -3)], n=2),
                        Mx([(S('kenney_rpg', 'clothBelt*.ogg'), 0, 0), (S('springy_reload', 'shotguncock_0.wav', pitch=1.15), 0.15, -6)], n=2)],
  vol=0.75, pv=0.04, spatial=False, desc='Pick up / draw a gun: the satisfying "this is mine now" cue', sim="draw{gun:true}")
E('gun.lowammo', 'guns', [S('kenney_interface', 'tick_00*.ogg', pitch=1.2)], vol=0.4, pv=0.0, spatial=False, kind='ui', desc='Low-ammo ping (§20); play on shot when mag <= 25%', sim="shot{mag/magMax<=0.25}")
E('gun.hitmarker', 'guns', [S('kenney_interface', 'tick_00[12].ogg', pitch=1.5), S('kenney_interface', 'glass_00[1-2].ogg', pitch=1.4)], vol=0.35, pv=0.04, spatial=False, kind='ui', desc='Hit confirm tick', sim="hit{source:'gun'}")
E('gun.hitmarker.kill', 'guns', [S('kenney_interface', 'glass_00[3-6].ogg', pitch=1.2)], vol=0.45, pv=0.03, spatial=False, kind='ui', desc='Kill confirm', sim="hit{killed:true}")
E('gun.hitmarker.weak', 'guns', [S('kenney_interface', 'select_00[1-4].ogg', pitch=1.3)], vol=0.45, pv=0.03, spatial=False, kind='ui', desc='Weak-point / headshot confirm', sim="hit{weak:true}")

# ---------------------------------------------------------------- MAGIC
E('magic.cast.christian', 'magic', [S('rd_rpg80', 'spell_fire_0*.ogg')], vol=0.8, pv=0.06, maxn=7, desc="Christian's ember bolt cast (embers roar)", sim="cast{kind:'christian'}")
E('magic.cast.natalie', 'magic', [Mx([(S('kenney_impact', 'impactGlass_light_00*.ogg'), 0, 0), (S('kenney_scifi', 'forceField_00*.ogg', pitch=1.3), 0, -8)], n=5),
                                  S('kenney_interface', 'glass_00[4-6].ogg', pitch=0.9)],
  vol=0.75, pv=0.05, maxn=8, desc="Natalie's blue bolt cast (struck glass)", sim="cast{kind:'natalie'}")
E('magic.cast.wayward', 'magic', [Mx([(S('leohpaz_magic', '25_Wind_01.wav', maxlen=1.0), 0, -2), (S('ad_swish', 'swish-[1-4].wav'), 0, -2)], n=4)],
  vol=0.8, pv=0.06, desc="Wayward Prince's crescent cast", sim="cast{kind:'wayward'}")
E('magic.cast.alt_christian', 'magic', [Mx([(S('ad_swish', 'swish-[5-8].wav', pitch=0.75), 0, 0), (S('rd_bfh', 'bfh1_rock_falling_0[1-4].ogg', maxlen=0.4), 0, -8)], n=4)], vol=0.7, pv=0.06, desc='Rubble throw', sim="cast{kind:'alt_christian'}")
E('magic.cast.alt_wayward', 'magic', [Mx([(S('ad_swish', 'swish-[5-8].wav', pitch=0.9), 0, 0), (S('ad_rpg', 'inventory/bottle.wav'), 0, -6)], n=3)], vol=0.7, pv=0.06, desc='Tankard throw', sim="cast{kind:'alt_wayward'}")
E('magic.cast.alt_natalie', 'magic', [Mx([(S('kenney_scifi', 'lowFrequency_explosion_00*.ogg', pitch=1.3, maxlen=0.8), 0, -2), (S('kenney_impact', 'impactGlass_heavy_00*.ogg'), 0, -6)], n=3)], vol=0.85, pv=0.04, desc='Radiant palm blast', sim="cast{kind:'alt_natalie'}")
E('magic.travel.ember', 'magic', [S('antum_fire', 'fire-1.wav', pitch=1.15, filt='highpass=f=200')], kind='sfx', loop=True, notrim=True, xf=0.4, vol=0.5, pv=0.05, maxn=1, desc='Ember projectile travel loop', sim="(projectile kind 'ember' alive)")
E('magic.travel.bolt', 'magic', [S('fs_721812', dur=4, pitch=1.5, filt='highpass=f=180,lowpass=f=4000,tremolo=f=9:d=0.3')], loop=True, notrim=True, xf=0.4, vol=0.4, pv=0.05, maxn=1, desc='Blue bolt travel loop', sim="(projectile kind 'bolt' alive)")
E('magic.travel.crescent', 'magic', [S('sketch_wind', 'wind woosh loop.ogg', pitch=1.35)], loop=True, notrim=True, xf=0.3, vol=0.45, pv=0.05, maxn=1, desc='Crescent travel loop', sim="(projectile kind 'crescent' alive)")
E('magic.impact.ember', 'magic', [Mx([(S('leohpaz_magic', '04_Fire_explosion_04_medium.wav'), 0, 0), (S('rd_rpg80', 'spell_fire_0[4-7].ogg'), 0, -6)], n=2),
                                  S('rd_rpg80', 'spell_fire_0[1-3].ogg', pitch=0.75)], vol=0.85, pv=0.05, maxn=6, desc='Ember impact', sim="hit{source:'magic'} ember")
E('magic.impact.bolt', 'magic', [S('kenney_impact', 'impactGlass_medium_00*.ogg'), S('kenney_impact', 'impactGlass_heavy_00[0-2].ogg')], vol=0.8, pv=0.06, maxn=8, desc='Bolt impact (glass ring)', sim="hit{source:'magic'} bolt")
E('magic.impact.crescent', 'magic', [Mx([(S('kenney_impact', 'impactMetal_light_00*.ogg'), 0, 0), (S('leohpaz_magic', '13_Ice_explosion_01.wav', maxlen=1.2), 0, -8)], n=4)], vol=0.8, pv=0.05, desc='Crescent impact', sim="hit{source:'magic'} crescent")
E('magic.impact.rubble', 'magic', [S('rd_bfh', 'bfh1_rock_hit_01.ogg'), S('rd_bfh', 'bfh1_rock_breaking_0*.ogg')], vol=0.85, pv=0.06, minvar=4, desc='Rubble impact', sim="projectile 'rubble' hit")
E('magic.impact.tankard', 'magic', [S('rd_woodmetal', 'wood_hit_0[1-5].ogg'), S('rd_100', 'glass_0[1-3].ogg')], vol=0.75, pv=0.06, maxn=8, desc='Tankard bonk', sim="projectile 'tankard' hit")
E('magic.impact.palm', 'magic', [Mx([(S('kenney_impact', 'impactPunch_heavy_00*.ogg', pitch=0.7), 0, 0), (S('kenney_scifi', 'lowFrequency_explosion_00*.ogg', maxlen=0.7), 0, -6)], n=3)], vol=0.9, pv=0.04, desc='Radiant palm impact', sim="projectile 'palm' hit")
E('magic.hum.bluelight', 'magic', [S('fs_721812', filt='highpass=f=70,lowpass=f=2500'), S('fs_349696', filt='highpass=f=70,lowpass=f=1800', pitch=0.9)], loop=True, notrim=True, xf=1.0, vol=0.35, pv=0.0, maxn=2,
  desc='Blue-light hum loop (Natalie radiance, Lothen lamps, blue-lit props)', sim="(ambient emitter)")
E('magic.ability', 'magic', [S('leohpaz_magic', '45_Charge_05.wav', maxlen=2.5), S('rd_scifi', 'teleport_0*.ogg')], vol=0.85, pv=0.03, minvar=4, spatial=False, desc='Ability activation', sim="ability")
E('magic.ultimate', 'magic', [Mx([(S('leohpaz_magic', '45_Charge_05.wav'), 0, -2), (S('leohpaz_magic', '18_Thunder_02.wav'), 1.0, 0)], n=1), S('leohpaz_magic', '18_Thunder_02.wav', pitch=0.85)],
  vol=1.0, pv=0.0, spatial=False, desc='Ultimate activation', sim="ability (ultimate) + bark 'ultimate'")
E('magic.dispel', 'magic', [S('kenney_digital', 'phaserDown*.ogg')], vol=0.6, pv=0.04, desc='Projectile dispelled/eaten', sim="(crescent/ember eats a projectile)")
E('combat.explosion', 'magic', [S('rd_100', 'explosion.ogg'), S('kenney_scifi', 'explosionCrunch_00*.ogg'), S('rd_bang', 'bang_0[1-4].ogg')], vol=1.0, pv=0.05, maxn=8, desc='Explosion', sim="explosion")
E('combat.tier.up', 'magic', [S('kenney_digital', 'powerUp[1-4].ogg')], vol=0.5, pv=0.0, spatial=False, kind='ui', desc='Style/combo tier up', sim="tier{tier>0}")
E('combat.tier.reset', 'magic', [S('kenney_digital', 'lowDown.ogg')], vol=0.4, pv=0.0, spatial=False, kind='ui', minvar=1, desc='Tier spent/reset', sim="tier{tier:0}")

# ---------------------------------------------------------------- ENEMIES
E('orc.grunt', 'enemies', [S('rockk_orc', 'ORC GRUNT*.wav'), S('rockk_orc', 'ORC FIGHT*.wav'), S('rd_creature', 'grunt_0*.ogg', pitch=0.85), S('ad_rpg', 'NPC/ogre/*.wav')],
  vol=0.8, pv=0.08, maxn=16, kind='vo', maxVoices=4, cooldownMs=250, desc='Orc effort/attack vocal', sim="telegraph / enemy attack")
E('orc.roar', 'enemies', [S('rockk_orc', 'ORC GROWL*.wav'), S('rd_creature', 'roar_0*.ogg', pitch=0.85), S('rd_creature', 'troll_0*.ogg'), S('ad_rpg', 'NPC/giant/*.wav'), S('rd_rpg80', 'creature_roar_0*.ogg', pitch=0.9)],
  vol=0.85, pv=0.07, maxn=14, kind='vo', maxVoices=3, cooldownMs=600, desc='Orc roar (spawn/aggro)', sim="spawn{id:orc_*}")
E('orc.hurt', 'enemies', [S('baradari_monsters', 'pain*.wav'), S('rd_creature', 'hurt_0*.ogg', pitch=0.85), S('rd_rpg80', 'creature_hurt_0*.ogg'), S('ad_rpg', 'NPC/gutteral beast/mnstr[1-8].wav')],
  vol=0.8, pv=0.08, maxn=16, kind='vo', maxVoices=4, cooldownMs=120, desc='Orc pain', sim="hit{mat:'flesh'|'metal', killed:false}")
E('orc.death', 'enemies', [S('rockk_orc', 'ORC DIES.wav'), S('baradari_monsters', 'death*.wav'), S('rd_rpg80', 'creature_die_01.ogg'), S('ad_rpg', 'NPC/gutteral beast/mnstr1[0-5].wav')],
  vol=0.9, pv=0.07, maxn=12, kind='vo', maxVoices=4, desc='Orc death', sim="enemyDeath{id:orc_*}")
E('orc.laugh', 'enemies', [S('rockk_orc', 'ORC LAUGH.wav')], vol=0.8, pv=0.06, minvar=3, kind='vo', desc='Orc laugh (player down / taunt)', sim="playerDown")
E('orc.taunt', 'enemies', [S('rockk_orc', '*.wav', exclude=r'^ORC (GRUNT|GROWL|FIGHT|DIES|LAUGH)', maxlen=5.0)], vol=0.85, pv=0.03, maxn=20, kind='vo', cooldownMs=8000,
  desc='Orc commander voice lines (English). Optional: use sparingly, e.g. round start from an Orc Captain', sim="bark{trigger:'round_start'} (enemy side)")
E('orc.footstep', 'enemies', [S('kenney_rpg', 'footstep0*.ogg', pitch=0.8), S('kenney_impact', 'footstep_concrete_00*.ogg', pitch=0.8)], vol=0.45, pv=0.08, maxn=12, maxVoices=6, desc='Heavy orc footstep', sim="(animation event)")
E('hound.bark', 'enemies', [S('rd_creature', 'barking_0*.ogg', pitch=0.85), S('rd_creature', 'howl.ogg', pitch=0.9)], vol=0.8, pv=0.08, minvar=5, kind='vo', desc='Gray hound bark/howl', sim="spawn{id:'gray_hound'} / attack")
E('hound.hurt', 'enemies', [S('rd_creature', 'barking_0*.ogg', pitch=1.25, maxlen=0.4), S('rd_creature', 'hurt_0[1-3].ogg', pitch=1.3)], vol=0.75, pv=0.08, kind='vo', desc='Gray hound yelp', sim="hit / enemyDeath{id:'gray_hound'}")
E('cultist.vocal', 'enemies', [S('ad_rpg', 'NPC/shade/*.wav')], vol=0.7, pv=0.06, maxn=15, kind='vo', desc='Cultist invoker whisper/chant', sim="spawn / cast {id:'cultist_invoker'}")
E('servant.vocal', 'enemies', [S('rd_water', 'slime_0*.ogg'), S('rd_water', 'bubble_0*.ogg')], vol=0.6, pv=0.08, maxn=10, desc='Masked Servant gurgle (smoke & water)', sim="spawn / hit {id:'masked_servant'}")
E('servant.dissolve', 'enemies', [Mx([(S('rd_water', 'splash_1[0-5].ogg'), 0, 0), (S('rd_100v2', 'sfx100v2_air_0*.ogg', pitch=0.8), 0.05, -3)], n=4)], vol=0.8, pv=0.05, desc='Masked Servant death (collapses into smoke/water)', sim="enemyDeath{bodyless:true}")
E('enemy.telegraph.white', 'enemies', [S('kenney_interface', 'glass_001.ogg', pitch=1.3)], vol=0.5, pv=0.0, minvar=1, kind='ui', desc='Parryable attack tell', sim="telegraph{kind:'white'}")
E('enemy.telegraph.yellow', 'enemies', [S('kenney_interface', 'question_00[1-2].ogg', pitch=0.9)], vol=0.55, pv=0.0, kind='ui', desc='Block-only / grab tell', sim="telegraph{kind:'yellow'}")
E('enemy.telegraph.red', 'enemies', [Mx([(S('rd_100', 'gong_01.ogg', pitch=1.4, maxlen=0.9), 0, 0), (S('kenney_digital', 'lowDown.ogg'), 0, -8)], n=1)], vol=0.65, pv=0.0, kind='ui', desc='Unblockable tell: dodge!', sim="telegraph{kind:'red'}")

# ---------------------------------------------------------------- BOSS: THE MASKED EIGHT
E('boss.masked8.stinger.intro', 'boss', [Mx([(S('rd_100', 'gong_0[12].ogg', pitch=0.7), 0, 0), (S('kenney_scifi', 'lowFrequency_explosion_00*.ogg'), 0, -2),
                                             (S('stumpy_horn', 'theircoming3.ogg', pitch=0.75, maxlen=3.5), 0.25, -7)], n=2)],
  vol=1.0, pv=0.0, spatial=False, kind='music', desc='Masked Eight arrival stinger', sim="spawn{id:'masked_eight'}")
E('boss.masked8.stinger.phase', 'boss', [Mx([(S('kenney_impact', 'impactBell_heavy_00*.ogg', pitch=0.6), 0, 0), (S('kenney_scifi', 'lowFrequency_explosion_00*.ogg'), 0, -3),
                                             (S('rd_bfh', 'bfh1_glass_breaking_0*.ogg', pitch=0.8), 0, -9)], n=3)],
  vol=1.0, pv=0.0, spatial=False, kind='music', desc='Phase change / new mask stinger', sim="(boss phase change)")
E('boss.masked8.stinger.defeat', 'boss', [Mx([(S('fs_693774', dur=7, pitch=0.75), 0, 0), (S('rd_100', 'gong_02.ogg', pitch=0.8), 0, -6)], n=1),
                                          S('kenney_jingles', 'Hit jingles/jingles_HIT1[0-1].ogg')],
  vol=1.0, pv=0.0, spatial=False, kind='music', desc='Masked Eight defeated', sim="enemyDeath{id:'masked_eight'}")
E('boss.masked8.mask.shatter', 'boss', [Mx([(S('rd_bfh', 'bfh1_glass_breaking_0*.ogg'), 0, 0), (S('kenney_impact', 'impactPlate_heavy_00*.ogg', pitch=0.7), 0, -4)], n=4)],
  vol=0.95, pv=0.04, desc='A mask breaks', sim="(mask HP depleted)")
E('boss.masked8.vocal', 'boss', [S('rd_creature', 'monster_0*.ogg', pitch=0.72)], vol=0.9, pv=0.05, maxn=7, kind='vo', desc='Masked Eight vocal', sim="(boss attack)")
E('boss.masked8.roar', 'boss', [Mx([(S('rd_creature', 'roar_0*.ogg', pitch=0.65), 0, 0), (S('kenney_scifi', 'lowFrequency_explosion_00*.ogg'), 0, -9)], n=3)], vol=1.0, pv=0.03, kind='vo', desc='Masked Eight roar', sim="(boss enrage)")

# ---------------------------------------------------------------- DOORS & GATES
E('door.unlock', 'doors', [S('rd_100', 'key_open_0*.ogg'), S('rd_woodmetal', 'lock_open_01.ogg'), S('rd_rpg80', 'lock_0*.ogg'), S('rd_100v2', 'sfx100v2_lock_open_01.ogg')],
  vol=0.8, pv=0.04, maxn=8, desc='Lock/bolt released', sim="purchase{what:door} then door")
E('door.open.wood', 'doors', [S('kenney_rpg', 'doorOpen_*.ogg'), S('kenney_rpg', 'creak*.ogg'), S('rd_100', 'door_0[12].ogg'), S('rd_100', 'door_open.ogg'), S('rd_woodmetal', 'door_open_01.ogg')],
  vol=0.85, pv=0.04, maxn=8, desc='Wooden door opens', sim="door (wood)")
E('door.open.stone', 'doors', [Mx([(S('bonebrah_stone', 'stone_door.ogg', pitch=0.8), 0, 0), (S('rd_bfh', 'bfh1_rock_falling_0[1-3].ogg', pitch=0.7), 0.3, -9)], n=3), S('bonebrah_stone', 'stone_door.ogg')],
  vol=0.95, pv=0.03, desc='Heavy stone door grinds open', sim="door (stone)")
E('door.open.gate', 'doors', [Mx([(S('rd_rpg80', 'chain_0*.ogg'), 0, 0), (S('rd_rpg80', 'chain_0*.ogg', pitch=0.85), 0.35, -2), (S('rd_woodmetal', 'metal_slam_01.ogg', pitch=0.8), 0.9, 0),
                                  (S('rd_100', 'slam_0[1-3].ogg', pitch=0.75), 0.9, -6)], n=3)],
  vol=1.0, pv=0.02, desc='Iron gate / portcullis: chains then slam', sim="door (gate)")
E('door.slam', 'doors', [S('rd_woodmetal', 'wood_slam_0*.ogg'), S('rd_100', 'slam_0*.ogg')], vol=0.85, pv=0.05, maxn=8, desc='Heavy door/gate closes', sim="(door close)")
E('barricade.repair', 'doors', [S('rd_woodmetal', 'wood_hammer_0*.ogg'), S('rd_woodmetal', 'hammer_0*.ogg')], vol=0.75, pv=0.06, maxn=8, desc='Board hammered back', sim="barricade{repaired:true}")
E('barricade.break', 'doors', [S('rd_woodmetal', 'wood_breaking_0*.ogg', pitch=0.9), S('rd_woodmetal', 'wood_cracking_0*.ogg'), S('rd_bfh', 'bfh1_wood_breaking_0*.ogg', pitch=0.9)], vol=0.85, pv=0.06, maxn=8, desc='Board torn off', sim="barricade{repaired:false}")

# ---------------------------------------------------------------- ECONOMY / SHOPS
E('buy.purchase', 'economy', [Mx([(S('kenney_rpg', 'handleCoins*.ogg'), 0, 0), (S('spring_bell', 'pleasing-bell.wav'), 0.05, -5)], n=2),
                              Mx([(S('rd_rpg80', 'item_coins_0[1-2].ogg'), 0, 0), (S('spring_bell', 'pleasing-bell.wav', pitch=1.12), 0.05, -6)], n=2)],
  vol=0.8, pv=0.02, spatial=False, desc='Purchase chime (coins + bell)', sim="purchase")
E('buy.denied', 'economy', [S('kenney_interface', 'error_00[1-4].ogg')], vol=0.6, pv=0.0, spatial=False, kind='ui', desc='Not enough Valor / denied', sim="denied")
E('valor.gain', 'economy', [S('rd_rpg80', 'item_coins_0*.ogg', pitch=1.1), S('ad_rpg', 'inventory/coin*.wav')], vol=0.45, pv=0.1, maxn=7, spatial=False, kind='ui', cooldownMs=40, desc='Valor earned tick', sim="valor")
E('catalogue.roll', 'economy', [Mx([(S('fs_382654', seg='split', segargs=dict(gap=0.25, rel=-26, minlen=0.6), n=4, maxlen=2.4), 0, 0), (S('fs_561009', pitch=1.25), 0.1, -4)], n=4),
                                Mx([(S('kenney_casino', 'card-fan-*.ogg'), 0, 0), (S('antum_wings', 'wings_flap_large.ogg', pitch=1.7), 0.05, -5), (S('fs_468113'), 0.25, -4)], n=2)],
  vol=0.8, pv=0.04, desc='Paper-Bird Catalogue: a flock of paper birds flutters off to fetch a weapon', sim="catalogue{stage:'roll'}")
E('catalogue.reveal', 'economy', [Mx([(S('fs_543118', pitch=1.2), 0, 0), (S('kenney_jingles', 'Pizzicato jingles/jingles_PIZZI0[0-3].ogg'), 0.1, -4)], n=3)],
  vol=0.85, pv=0.0, desc='A paper bird returns with the weapon', sim="catalogue{stage:'reveal'}")
E('catalogue.wrong', 'economy', [Mx([(S('antum_wings', 'wings_flap_large.ogg', pitch=1.35), 0, 0), (S('kenney_interface', 'error_00[5-6].ogg'), 0.1, -6)], n=2)],
  vol=0.8, pv=0.0, desc='The bird flies off / refund', sim="catalogue{stage:'wrong'}")
E('catalogue.taken', 'economy', [S('kenney_casino', 'card-place-*.ogg'), S('kenney_rpg', 'bookPlace*.ogg')], vol=0.7, pv=0.05, maxn=6, desc='Weapon taken from the bird', sim="catalogue{stage:'taken'}")
E('font.temper', 'economy', [Mx([(S('fs_672776', dur=4.5), 0, 0), (S('rd_water', 'splash_0[1-5].ogg', pitch=0.85), 0.0, -4), (S('rd_water', 'loop_water_01.ogg', dur=3), 0.2, -12)], n=3),
                             Mx([(S('rd_100v2', 'sfx100v2_thunder_01.ogg'), 0, 0), (S('rd_water', 'splash_1[0-2].ogg'), 0.05, -4)], n=1)],
  vol=1.0, pv=0.02, desc='Storm-Tempering Font upgrade: thunder strikes the water', sim="purchase{what:font}")
E('font.idle', 'economy', [S('rd_water', 'loop_bubbles_1.ogg', stereo=True)], loop=True, notrim=True, xf=0.5, kind='amb', vol=0.5, pv=0.0, maxn=1, desc='Font water bubbling (spatial loop)', sim="(ambient emitter at Font)")
E('lamp.perk', 'economy', [Mx([(S('rd_rpg80', 'spell_fire_02.ogg'), 0, -6), (S('spring_bell', 'pleasing-bell.wav', pitch=0.9), 0.05, 0), (S('kenney_digital', 'powerUp[5-7].ogg'), 0.1, -12),
                               (S('fs_721812', dur=1.5, filt='lowpass=f=2000'), 0.0, -14)], n=3)],
  vol=0.9, pv=0.0, spatial=False, desc='Lothen Lamp relit: flame catch + bell + blue-light swell', sim="lamp")

# ---------------------------------------------------------------- ROUND / GAME FLOW
E('round.start', 'round', [S('stumpy_horn', 'theircoming*.ogg', maxlen=5.0), S('fs_720201', maxlen=5.0), S('fs_720202', maxlen=5.0), S('fs_720203', maxlen=5.0), S('fs_512490', maxlen=7.0)],
  vol=0.95, pv=0.0, spatial=False, maxn=6, desc='Orc war-horn (round start)', sim="roundStart")
E('round.end', 'round', [S('fs_693774', dur=7.0), S('fs_693774', dur=7.0, pitch=0.84)], vol=0.9, pv=0.0, spatial=False, desc="A single bell, the Eternal City's (round end)", sim="roundEnd")
E('round.special', 'round', [Mx([(S('fs_512490', maxlen=6.0, pitch=0.85), 0, 0), (S('rd_100', 'gong_01.ogg', pitch=0.75), 0.0, -6)], n=1)], vol=1.0, pv=0.0, spatial=False, desc='Special round horn', sim="roundStart{special!=null}")
E('pickup.health', 'pickups', [S('rd_rpg80', 'item_gem_0*.ogg'), S('ad_rpg', 'inventory/bottle.wav'), S('ad_rpg', 'inventory/bubble*.wav')], vol=0.7, pv=0.05, maxn=7, spatial=False, desc='Health pickup', sim="(pickup kind 'health')")
E('pickup.ammo', 'pickups', [S('ad_rpg', 'inventory/metal-small*.wav'), S('kenney_rpg', 'metalClick.ogg')], vol=0.7, pv=0.05, minvar=4, spatial=False, desc='Ammo pickup', sim="(pickup kind 'ammo')")
E('pickup.weapon', 'pickups', [S('ad_rpg', 'inventory/armor-light.wav'), S('ad_rpg', 'inventory/chainmail*.wav'), S('kenney_rpg', 'beltHandle*.ogg')], vol=0.75, pv=0.04, maxn=6, spatial=False, desc='Weapon pickup', sim="(pickup kind 'weapon')")
E('pickup.slip', 'pickups', [S('rd_100', 'paper_0*.ogg'), S('kenney_rpg', 'bookFlip*.ogg')], vol=0.7, pv=0.05, maxn=6, spatial=False, desc='Paper slip pickup', sim="(pickup kind 'slip')")
E('pickup.drop', 'pickups', [S('kenney_interface', 'drop_00*.ogg')], vol=0.5, pv=0.05, desc='Loot appears', sim="(pickup spawned)")

# ---------------------------------------------------------------- UI
E('ui.hover', 'ui', [S('kenney_ui', 'rollover*.ogg')], vol=0.35, pv=0.02, spatial=False, kind='ui', cooldownMs=30, desc='Focus moved / hover')
E('ui.click', 'ui', [S('kenney_ui', 'click*.ogg'), S('kenney_interface', 'click_00[1-3].ogg')], vol=0.5, pv=0.02, spatial=False, kind='ui', desc='Button press')
E('ui.confirm', 'ui', [S('kenney_interface', 'confirmation_00*.ogg')], vol=0.55, pv=0.0, spatial=False, kind='ui', desc='Confirm / accept')
E('ui.back', 'ui', [S('kenney_interface', 'back_00*.ogg')], vol=0.5, pv=0.0, spatial=False, kind='ui', desc='Back / cancel')
E('ui.error', 'ui', [S('kenney_interface', 'error_00[5-8].ogg')], vol=0.5, pv=0.0, spatial=False, kind='ui', desc='Invalid action')
E('ui.toggle', 'ui', [S('kenney_interface', 'toggle_00*.ogg'), S('kenney_interface', 'switch_00[1-3].ogg')], vol=0.45, pv=0.0, spatial=False, kind='ui', desc='Toggle / slider step')
E('ui.tab', 'ui', [S('kenney_interface', 'scroll_00*.ogg')], vol=0.45, pv=0.02, spatial=False, kind='ui', desc='Tab / page change')
E('ui.open', 'ui', [S('kenney_interface', 'open_00*.ogg'), S('kenney_interface', 'maximize_00[1-3].ogg')], vol=0.5, pv=0.0, spatial=False, kind='ui', desc='Menu open / pause')
E('ui.close', 'ui', [S('kenney_interface', 'close_00*.ogg'), S('kenney_interface', 'minimize_00[1-3].ogg')], vol=0.5, pv=0.0, spatial=False, kind='ui', desc='Menu close / resume')
E('ui.notify', 'ui', [S('kenney_interface', 'bong_001.ogg'), S('kenney_interface', 'pluck_00*.ogg')], vol=0.5, pv=0.0, spatial=False, kind='ui', desc='Message / objective', sim="message")
E('ui.notify.big', 'ui', [S('kenney_jingles', 'Hit jingles/jingles_HIT0[0-2].ogg')], vol=0.6, pv=0.0, spatial=False, kind='ui', desc='Big banner message', sim="message{kind:'big'}")
E('ui.prompt.device', 'ui', [S('kenney_interface', 'switch_00[4-7].ogg')], vol=0.3, pv=0.0, spatial=False, kind='ui', desc='Input device switched (glyph swap), very quiet')
E('ui.rebind', 'ui', [S('kenney_interface', 'select_00[5-8].ogg')], vol=0.5, pv=0.0, spatial=False, kind='ui', desc='Binding captured')

# ---------------------------------------------------------------- PLAYER
E('player.hurt', 'player', [S('qubodup_screams', '*.flac'), S('bard_grunts', 'death pain grunts.wav', seg='split', segargs=dict(gap=0.15, rel=-30), sort='short', n=8)],
  vol=0.8, pv=0.04, maxn=16, spatial=False, kind='vo', cooldownMs=250, desc='Player hurt (male heroes)', sim="hurt (hero christian|wayward)")
E('player.hurt.female', 'player', [S('nv_female', 'female_hurt_grunts_groans_1.ogg', seg='split', segargs=dict(gap=0.15, rel=-30))],
  vol=0.8, pv=0.03, maxn=10, minvar=6, spatial=False, kind='vo', cooldownMs=250, desc='Player hurt (Natalie)', sim="hurt (hero natalie)")
E('player.death', 'player', [S('bard_grunts', 'death pain grunts.wav', seg='split', segargs=dict(gap=0.15, rel=-30), sort='long', pick=[0, 1, 2, 3])],
  vol=0.9, pv=0.0, spatial=False, kind='vo', desc='Player downed/killed (male heroes)', sim="playerDown / runOver{reason:'dead'}")
E('player.death.female', 'player', [S('nv_female', 'female_hurt_grunts_groans_1.ogg', seg='split', segargs=dict(gap=0.15, rel=-30), sort='long', pick=[0, 1], pitch=0.95)],
  vol=0.9, pv=0.0, spatial=False, kind='vo', desc='Player downed/killed (Natalie)', sim="playerDown (natalie)")
E('player.down.impact', 'player', [S('kenney_impact', 'impactSoft_heavy_00*.ogg', pitch=0.8)], vol=0.85, pv=0.03, spatial=False, desc='Body hits floor', sim="playerDown")
E('player.revive', 'player', [Mx([(S('kenney_digital', 'powerUp[8-9].ogg'), 0, -6), (S('spring_bell', 'pleasing-bell.wav', pitch=0.8), 0.0, 0), (S('fs_721812', dur=2.0, filt='lowpass=f=2000'), 0, -14)], n=2)],
  vol=0.9, pv=0.0, spatial=False, desc='Revived (waking prayer-song cue placeholder)', sim="playerRevive")
E('player.lowhealth.heartbeat', 'player', [S('bart_heart', 'heartbeat_slow_0.wav'), S('fs_688735', dur=5)], loop=True, notrim=True, xf=0.02, vol=0.7, pv=0.0, maxn=2, spatial=False,
  desc='Low-health heartbeat loop (play below 35% HP; duck SFX bus)', sim="(player hp < 35%)")
E('player.lowhealth.heartbeatFast', 'player', [S('bart_heart', 'heartbeat_fast_0.wav')], loop=True, notrim=True, xf=0.02, vol=0.75, pv=0.0, maxn=1, spatial=False, desc='Critical-health heartbeat loop (<15%)', sim="(player hp < 15%)")
E('player.footstep.stone', 'player', [S('kenney_impact', 'footstep_concrete_00*.ogg')], vol=0.35, pv=0.06, desc='Footstep stone', sim="(anim event)")
E('player.footstep.wood', 'player', [S('kenney_impact', 'footstep_wood_00*.ogg'), S('rd_100v2', 'sfx100v2_footstep_wood_0*.ogg')], vol=0.35, pv=0.06, maxn=9, desc='Footstep wood (Library floors)', sim="(anim event)")
E('player.footstep.carpet', 'player', [S('kenney_impact', 'footstep_carpet_00*.ogg')], vol=0.3, pv=0.06, desc='Footstep carpet (reading hall)', sim="(anim event)")

# ---------------------------------------------------------------- AMBIENCE
E('amb.library', 'ambience', [S('fs_138259', stereo=True, filt='highpass=f=40')], kind='amb', loop=True, notrim=True, xf=3.0, vol=0.6, pv=0.0, maxn=1, spatial=False,
  desc='Library of Barbelo interior room tone (large hall)', sim="(map: library)")
E('amb.library.deep', 'ambience', [S('jagged_dungeon', 'dungeon_ambient_1.ogg', stereo=True)], kind='amb', loop=True, notrim=True, xf=3.0, vol=0.55, pv=0.0, maxn=1, spatial=False,
  desc='Deep stacks / Cage Fourteen undertone', sim="(zone: deep doors)")
E('amb.library.detail', 'ambience', [S('kenney_rpg', 'bookFlip*.ogg'), S('kenney_rpg', 'bookClose.ogg'), S('kenney_rpg', 'bookPlace*.ogg'), S('kenney_rpg', 'creak*.ogg'),
                                     S('rd_woodmetal', 'wood_squeak_0*.ogg'), S('rd_100', 'paper_0*.ogg')], vol=0.3, pv=0.08, maxn=16,
  desc='Random one-shots for the library (play every 6-20 s at random positions)', sim="(ambient scheduler)")
E('amb.fire', 'ambience', [S('pagdev_fire', 'fire.wav', stereo=True), S('antum_fire', 'fire-1.wav', stereo=True)], kind='amb', loop=True, notrim=True, xf=1.0, vol=0.7, pv=0.03, maxn=2,
  desc='Fire crackle loop (braziers, hearths, burning hazards)', sim="(emitter) / hazard{kind:'fire'}")
E('amb.wind', 'ambience', [S('ignasd_wind', 'Wind*.ogg', stereo=True), S('sketch_wind', 'wind woosh loop.ogg', stereo=True)], kind='amb', loop=True, notrim=True, xf=1.5, vol=0.5, pv=0.0, maxn=4, spatial=False,
  desc='Wind loop (high windows, Bronze Doors, outdoor maps)', sim="(map/zone)")
E('amb.water', 'ambience', [S('rd_water', 'loop_water_0*.ogg', stereo=True)], kind='amb', loop=True, notrim=True, xf=0.8, vol=0.5, pv=0.0, maxn=3, desc='Running water loop', sim="(emitter)")

# ---------------------------------------------------------------- MUSIC
E('music.combat', 'music', [S('cynic_battleA', 'battleThemeA.mp3', stereo=True)], kind='music', loop=True, notrim=True, vol=0.7, pv=0.0, maxn=1, spatial=False, desc='Combat loop (rounds)', sim="roundStart .. roundEnd")
E('music.boss', 'music', [S('cleyton_battle', 'CleytonRX - Battle RPG Theme Var.ogg', stereo=True)], kind='music', loop=True, notrim=True, vol=0.75, pv=0.0, maxn=1, spatial=False, desc='Boss loop', sim="masked_eight alive")
E('music.masked8', 'music', [S('pablo_amulet', 'The Dark Amulet.mp3', stereo=True)], kind='music', loop=True, notrim=True, vol=0.7, pv=0.0, maxn=1, spatial=False, desc='Masked Eight theme (alt boss / dread)', sim="(boss intro / Cage Fourteen)")
E('music.hub', 'music', [S('cesisco_choir', 'Fantasy Choir [12].mp3', stereo=True)], kind='music', loop=True, notrim=True, vol=0.6, pv=0.0, maxn=2, spatial=False, desc='Threshold Archive hub (choir). Not the hymn.', sim="(hub)")
E('music.library.calm', 'music', [S('kindland_tombs', 'Forgoten_tombs_1.mp3', stereo=True)], kind='music', loop=True, notrim=True, vol=0.55, pv=0.0, maxn=1, spatial=False, desc='Between rounds / exploring the stacks', sim="roundEnd .. roundStart")
E('music.stinger.runOver', 'music', [S('kenney_jingles', 'Steel jingles/jingles_STEEL0[0-1].ogg', stereo=True)], kind='music', vol=0.8, pv=0.0, spatial=False, desc='Run over (dead)', sim="runOver{reason:'dead'}")
E('music.stinger.extracted', 'music', [S('kenney_jingles', 'Pizzicato jingles/jingles_PIZZI1[0-1].ogg', stereo=True)], kind='music', vol=0.8, pv=0.0, spatial=False, desc='Extracted through the Bronze Doors', sim="runOver{reason:'extracted'|'demoComplete'}")

# ================================================================= BUILD
def slug(eid): return eid.replace('.', '_')

def build_event(ev):
    clips = []
    for s in ev['srcs']: clips += s.clips()
    if not clips: raise RuntimeError('no clips for ' + ev['eid'])
    if not ev['notrim']: clips = [(fades(trim(c)), cr) for c, cr in clips]
    if len(clips) > 1 and not ev['loop']:
        lv = [loudness(c)[1] for c, _ in clips]; top = max(lv)
        keep = [x for x, l in zip(clips, lv) if l >= top - 20]
        if len(keep) < len(clips): print(f"  {ev['eid']}: dropped {len(clips)-len(keep)} near-silent clip(s)")
        clips = keep
    base = list(clips); k = 0; facs = [0.94, 1.06, 0.89, 1.11, 0.97, 1.03]
    while len(clips) < ev['minvar'] and k < 24:
        c, cr = base[k % len(base)]; clips.append((repitch(c, facs[(k // len(base)) % len(facs)]), cr)); k += 1
    clips = spread(clips, ev['maxn'])
    for old in glob.glob(os.path.join(OUT, ev['cat'], f"{slug(ev['eid'])}_[0-9][0-9].*")): os.remove(old)
    files = []
    kind = ev['kind']; target = TARGET[kind]
    for i, (c, cr) in enumerate(clips):
        if ev['loop'] and ev['xf']: c = seamless_loop(c, ev['xf'])
        if kind in ('music', 'amb') and ev['loop']:
            c, meas, g = normalize(c, target, 'integrated')
        else:
            c, meas, g = normalize(c, target)
        rel = f"{ev['cat']}/{slug(ev['eid'])}_{i+1:02d}"
        encode(c, os.path.join(OUT, rel), music=(kind == 'music'))
        seen = []; credits = []
        for pk, fn in cr:
            if (pk, fn) in seen: continue
            seen.append((pk, fn)); P = PACKS[pk]
            credits.append(dict(sourceId=pk, sourceTitle=P['title'], sourceFile=fn, sourceUrl=P['url'], author=P['author'], license=P['lic'][0], licenseUrl=P['lic'][1]))
        files.append(dict(path=rel + '.ogg', fallback=rel + '.mp3', duration=round(len(c)/SR, 3), channels=1 if c.ndim == 1 else 2,
                          loudness=dict(target=target, measured=round(meas, 1), gainDb=round(g, 1)),
                          sourceUrl=credits[0]['sourceUrl'], author=credits[0]['author'], license=credits[0]['license'], licenseUrl=credits[0]['licenseUrl'],
                          credits=credits, layered=len(credits) > 1))
    out = dict(category=ev['cat'], bus=ev['bus'], files=files, volume=ev['vol'], pitchVariance=ev['pv'], loop=ev['loop'], spatial=ev['spatial'], description=ev['desc'])
    if ev['maxVoices']: out['maxVoices'] = ev['maxVoices']
    if ev['cooldownMs']: out['cooldownMs'] = ev['cooldownMs']
    if ev['sim']: out['simEvent'] = ev['sim']
    return ev['eid'], out

def main():
    only = sys.argv[sys.argv.index('--only')+1] if '--only' in sys.argv else None
    evs = [e for e in EVENTS if not only or e['eid'].startswith(only)]
    mpath = os.path.join(OUT, 'audio-manifest.json')
    old = json.load(open(mpath)) if (only and os.path.exists(mpath)) else {'events': {}}
    with ThreadPoolExecutor(max_workers=os.cpu_count()) as ex:
        results = dict(ex.map(build_event, evs))
    events = dict(old['events']); events.update(results)
    events = {e['eid']: events[e['eid']] for e in EVENTS if e['eid'] in events}
    used = {}
    for ev in events.values():
        for f in ev['files']:
            for c in f['credits']: used[c['sourceId']] = PACKS[c['sourceId']]
    manifest = {
        'version': 1, 'generator': 'tools/audio/build_audio.py', 'basePath': 'audio/', 'basePathNote': 'Relative to the page: vite publicDir is assets/, so assets/audio/x.ogg is served at ./audio/x.ogg',
        'formats': {'primary': 'ogg', 'fallback': 'mp3', 'note': 'Use .ogg (Vorbis) where supported; Safari/iOS < 17 fall back to the .mp3 at file.fallback.'},
        'sampleRate': SR,
        'loudness': {'sfxLufs': TARGET['sfx'], 'uiLufs': TARGET['ui'], 'voLufs': TARGET['vo'], 'ambienceLufs': TARGET['amb'], 'musicLufs': TARGET['music'], 'truePeakCeilingDb': -1.0,
                     'method': 'one-shots < 1.5 s normalized by max momentary loudness (EBU R128 M), longer clips and loops by integrated loudness'},
        'buses': {'master': 1.0, 'music': 0.7, 'sfx': 1.0, 'ui': 0.8, 'vo': 1.0, 'ambience': 0.8},
        'playback': {'pitchVariance': 'playbackRate = 1 + uniform(-pv, +pv)', 'variation': 'pick a random file, never the same as the previous one when files.length > 1'},
        'contentLicense': 'Audio files are third-party CC0 / CC-BY works (see per-file license); they are NOT covered by LICENSE-CONTENT (CC BY-NC). See CREDITS-AUDIO.md.',
        'sources': {k: dict(title=v['title'], author=v['author'], url=v['url'], license=v['lic'][0], licenseUrl=v['lic'][1]) for k, v in sorted(used.items())},
        'events': events,
    }
    json.dump(manifest, open(mpath, 'w'), indent=1)
    n = sum(len(e['files']) for e in events.values())
    print(f'events={len(events)} files={n}')

if __name__ == '__main__': main()
