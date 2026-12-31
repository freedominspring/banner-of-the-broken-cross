// SimEvent → audio eventId mapping (docs/audio-integration.md §3–5), the music state machine (§4),
// low-health heartbeat, ambience one-shots, and per-event volume rebalancing.
import type { AudioEngine } from '../engine/audio';
import type { SimEvent } from './types';
import type { Sim } from './sim';
import { ENEMIES } from './data/enemies';
import { WEAPONS } from './data/weapons';

/** per-event volume rebalance on top of the manifest (quiet gunshots up, clicks/hover down) */
export const VOLUME_OVERRIDES: Record<string, number> = {
  'gun.smg.fire': 1.35, 'gun.pistol.fire': 1.15, 'gun.energy.fire': 1.2, 'gun.lmg.fire': 1.15, 'gun.rifle.fire': 1.1, 'gun.bow.fire': 1.1,
  'gun.hitmarker': 1.3, 'gun.hitmarker.weak': 1.3, 'gun.hitmarker.kill': 1.25, 'gun.lowammo': 1.4, 'gun.reload.start': 1.2, 'gun.bow.draw': 1.3,
  'gun.casing': 0.7, 'gun.casing.shotgun': 0.7, 'gun.dryfire': 1.1,
  'ui.click': 0.6, 'ui.hover': 0.5, 'ui.back': 0.7, 'ui.tab': 0.7, 'ui.toggle': 0.7, 'ui.prompt.device': 0.6, 'valor.gain': 0.55,
};

const VOCAL: Record<string, string> = { orc: 'orc.hurt', hound: 'hound.hurt', servant: 'servant.vocal', cultist: 'cultist.vocal', boss: 'boss.masked8.vocal' };
function enemyVoice(id: string) { if (id === 'gray_hound') return 'hound'; if (id === 'masked_eight') return 'boss'; if (id === 'cultist_invoker') return 'cultist'; return ENEMIES[id as keyof typeof ENEMIES]?.faction === 'servant' ? 'servant' : 'orc'; }
function gunFamily(gun: string): string | null {
  if (gun.startsWith('magic_')) return null; const w = WEAPONS[gun]; const sound: string = w?.gun?.sound ?? ''; const proj: string = (w?.gun as { projectile?: string } | undefined)?.projectile ?? '';
  if (gun === 'arc_repeater') return 'gun.energy.fire';
  if (proj === 'knife' || proj === 'oil' || /knives|oil/.test(gun)) return 'gun.throw';
  if (sound === 'bow' || proj === 'arrow') return 'gun.bow.fire';
  if (sound === 'magic') return 'gun.zap';
  const fam: Record<string, string> = { pistol: 'gun.pistol.fire', smg: 'gun.smg.fire', shotgun: 'gun.shotgun.fire', rifle: 'gun.rifle.fire', lmg: 'gun.lmg.fire', blackpowder: 'gun.blackpowder.fire' };
  return fam[sound] ?? 'gun.pistol.fire';
}

export type MusicState = 'none' | 'hub' | 'calm' | 'combat' | 'boss' | 'over';
export class AudioDirector {
  music: MusicState = 'none'; private lowHpT = 0; private ambT = 8; private vocalCd = 0; private blueChainCd = 0;
  private stopped = false; private heartbeat: string | null = null;
  /** every eventId requested (for tests / debug overlay) */
  log: string[] = [];
  constructor(public a: AudioEngine) { Object.assign(a.volumeOverride, VOLUME_OVERRIDES); }
  private p(id: string, o: Parameters<AudioEngine['play']>[1] = {}) { this.log.push(id); if (this.log.length > 400) this.log.splice(0, 200); this.a.play(id, { ...o, scope: this }); }
  setMusic(s: MusicState) {
    if (s === this.music) return; this.music = s;
    const id = s === 'hub' ? 'music.hub' : s === 'calm' ? 'music.library.calm' : s === 'combat' ? 'music.combat' : s === 'boss' ? 'music.boss' : null;
    void this.a.loop('music', id, s === 'calm' ? 4 : 1.5);
  }
  startRun(campaign = false) { this.setMusic('calm'); void this.a.loop('amb', campaign ? null : 'amb.library', 2); }
  handle(ev: SimEvent, sim: Sim) {
    if (this.stopped || this.music === 'over') return;
    const hero = sim.player.hero;
    switch (ev.t) {
      case 'visionSound': this.p(`vision.${ev.kind}`); break;
      case 'swing': this.p(ev.heavy ? 'melee.swing.heavy' : 'melee.swing.light'); if (ev.hero === 'christian' && ev.flame > 0) this.p('melee.swing.flame'); break;
      case 'hit': {
        const at = { x: ev.x, y: ev.y, z: ev.z };
        if (ev.blocked) this.p('melee.hit.blocked', at);
        else if (ev.source === 'melee' || ev.source === 'other') this.p(ev.mat === 'flesh' ? (ev.heavy || ev.crit ? 'melee.hit.flesh.heavy' : 'melee.hit.flesh') : ev.mat === 'metal' ? 'melee.hit.armor' : 'melee.hit.smoke', at);
        if (ev.feedback && (ev.source === 'gun' || ev.source === 'magic')) {
          const split = sim.companions.some(c => c.human && !c.spectator);
          this.p(ev.killed ? 'gun.hitmarker.kill' : ev.weak || ev.crit ? 'gun.hitmarker.weak' : 'gun.hitmarker',
            split ? { stereoPan: ev.feedback.seat === 'guest' ? 0.75 : -0.75 } : {});
        }
        if (!ev.killed && this.vocalCd <= 0 && Math.random() < 0.6) { this.vocalCd = 0.35; const near = sim.enemiesNear(ev.x, ev.z, 1.2)[0]; const id = near !== undefined ? sim.world.get(near, 'enemy')?.def.id ?? 'orc_grunt' : 'orc_grunt'; this.p(VOCAL[enemyVoice(id)], at); }
        break;
      }
      case 'parry': this.p(ev.perfect ? 'melee.parry.perfect' : 'melee.parry'); break;
      case 'block': this.p(ev.broke ? 'melee.block.break' : 'melee.block'); break;
      case 'dodge': this.p(ev.perfect ? 'player.dodge.perfect' : 'player.dodge'); break;
      case 'hurt': {
        const hurtHero = sim.companions.find(c => c.slot === ev.companionSlot)?.hero ?? hero;
        this.p(hurtHero === 'natalie' ? 'player.hurt.female' : 'player.hurt'); break;
      }
      case 'shot': {
        const fam = gunFamily(ev.gun); if (!fam) break; this.p(fam, { sweeten: true });
        if (fam === 'gun.blackpowder.fire') this.p('gun.blackpowder.smoke', { delay: 0.05 });
        if (fam !== 'gun.bow.fire' && fam !== 'gun.throw' && fam !== 'gun.energy.fire') this.p(/shotgun/.test(ev.gun) ? 'gun.casing.shotgun' : 'gun.casing', { delay: 0.25 + Math.random() * 0.2, x: ev.ox, y: ev.oy, z: ev.oz });
        if (ev.magMax > 0 && ev.mag / ev.magMax <= 0.25) this.p('gun.lowammo');
        break;
      }
      case 'reload': {
        const bp = WEAPONS[ev.gun]?.gun?.sound === ('blackpowder' as string) || /musket|blunderbuss|flintlock|matchlock/.test(ev.gun);
        this.p(bp && (ev.stage === 'start' || ev.stage === 'magin') ? 'gun.blackpowder.ramrod' : bp && ev.stage === 'chamber' ? 'gun.blackpowder.cock' : 'gun.reload.' + ev.stage); break;
      }
      case 'dryfire': this.p('gun.dryfire'); break;
      case 'draw': if (ev.gun) { const bow = /bow/.test(ev.weapon); this.p(bow ? 'gun.bow.draw' : 'gun.draw'); if (ev.first && !bow) this.p('gun.reload.chamber', { delay: 0.18 }); } else this.p('melee.draw'); break;
      case 'cast': {
        const k = ev.kind; const at = { x: ev.x, y: ev.y, z: ev.z };
        if (k === 'healing') this.p('magic.cast.healing');
        else if (k === 'christian' || k === 'wayward' || k === 'natalie' || k === 'natalie_seeker') this.p('magic.cast.' + (k === 'natalie_seeker' ? 'natalie' : k));
        else if (k.startsWith('alt_')) this.p('magic.cast.' + k);
        else if (k.startsWith('impact_')) { const m = k.slice(7); const map: Record<string, string> = { ember: 'ember', bolt: 'bolt', thread: 'bolt', seeker: 'bolt', crescent: 'crescent', rubble: 'rubble', tankard: 'tankard', palm: 'palm', arrow: 'arrow' };
          if (map[m] === 'arrow') this.p('gun.arrow.impact', at); else if (map[m]) this.p('magic.impact.' + map[m], at); }
        else if (k === 'fizzle' || k === 'break' || k === 'devour') this.p('magic.dispel', at);
        else if (k.startsWith('enemy_')) this.p(k === 'enemy_sphere' ? 'cultist.vocal' : k === 'enemy_chain' || k === 'enemy_bead' ? 'servant.vocal' : 'gun.bow.fire', at);
        else if (k === 'robe_smoke' || k === 'robe_shred') this.p('servant.dissolve', at);
        else if (k === 'sheet' || k === 'fire') this.p('magic.cast.alt_natalie', at);
        break;
      }
      case 'telegraph': { const t = sim.world.get(ev.e, 'tf'); this.p('enemy.telegraph.' + ev.kind, t ? { x: t.x, y: 1.5, z: t.z } : {}); break; }
      case 'enemyDeath': { const at = { x: ev.x, y: 1, z: ev.z };
        if (ev.id === 'masked_eight') this.p('boss.masked8.mask.shatter', at); else if (ev.id === 'gray_hound') this.p('hound.hurt', at); else if (ev.bodyless) this.p('servant.dissolve', at); else this.p('orc.death', at);
        if (ev.id === 'masked_eight' && sim.bossAlive <= 0) { this.p('boss.masked8.stinger.defeat'); this.a.duck('music', 8, 3); }
        break; }
      case 'spawn': { const v = enemyVoice(ev.id); const t = sim.world.get(ev.e, 'tf'); const at = t ? { x: t.x, y: 1.5, z: t.z } : {};
        if (ev.id === 'masked_eight') { if (sim.spawned === 0) { this.p('boss.masked8.stinger.intro'); this.a.duck('music', 8, 3); this.setMusic('boss'); } }
        else if (Math.random() < 0.3) this.p(v === 'orc' ? 'orc.roar' : v === 'hound' ? 'hound.bark' : v === 'cultist' ? 'cultist.vocal' : 'servant.vocal', at);
        break; }
      case 'roundStart': this.p(ev.special ? 'round.special' : 'round.start'); this.a.duck('music', 8, 2.5); this.setMusic(ev.special === 'masked_eight' ? 'boss' : 'combat'); break;
      case 'roundEnd': this.p('round.end'); this.setMusic('calm'); break;
      case 'silver': if (ev.amount > 0) this.p('ui.silver'); break;
      case 'loot': this.p('ui.loot'); break;
      case 'valor': if (ev.amount >= 50) this.p('valor.gain'); break;
      case 'purchase': this.p('buy.purchase'); if (/Temper|Tempered|Lothen-Lit|Storm/.test(ev.what)) this.p('font.temper'); if (sim.arena.doors.some(d => d.name === ev.what)) this.p('door.unlock'); break;
      case 'denied': this.p('buy.denied'); break;
      case 'door': this.p(ev.open ? 'door.open.' + ev.material : 'door.slam'); break;
      case 'message': this.p(ev.cue ?? (ev.kind === 'big' ? 'ui.notify.big' : 'ui.notify')); break;
      case 'tier': this.p(ev.tier > 0 ? 'combat.tier.up' : 'combat.tier.reset'); break;
      case 'explosion': this.p('combat.explosion', { x: ev.x, y: 0.5, z: ev.z }); break;
      case 'finisher': if (!ev.riposte) this.p('melee.finisher'); break;
      case 'riposte': {
        const at = { x: ev.x, y: ev.y, z: ev.z };
        this.p('melee.block.break', { ...at, rate: 1.25 });
        this.p('melee.finisher', { ...at, volume: 0.8, delay: 0.06 });
        break;
      }
      case 'heroTechnique': {
        const at = { x: ev.x, y: ev.y, z: ev.z };
        if (ev.kind === 'blue_chain') {
          if (this.blueChainCd <= 0) this.p('magic.cast.alt_natalie', { ...at, rate: 1.2, volume: 0.75 });
          this.blueChainCd = 0.15;
        } else this.p('gun.hitmarker.weak', { ...at, rate: 1.35, volume: 0.6, delay: 0.04 });
        break;
      }
      case 'ability': this.p(ev.name === sim.heroDef().ultimate.name ? 'magic.ultimate' : 'magic.ability'); break;
      case 'barricade': { const th = sim.arena.thresholds[ev.ti]; const at = th ? { x: th.inner[0], y: 1, z: th.inner[1] } : {}; this.p(ev.repaired ? 'barricade.repair' : 'barricade.break', at); break; }
      case 'catalogue': this.p('catalogue.' + ev.stage, { x: ev.x, y: 1, z: ev.z }); break;
      case 'lamp': this.p('lamp.perk'); break;
      case 'playerDown': this.p(hero === 'natalie' ? 'player.death.female' : 'player.death'); this.p('player.down.impact'); this.p('orc.laugh', { delay: 0.8 }); break;
      case 'playerRevive': this.p('player.revive'); break;
      case 'runOver': this.finish(ev.reason); break;
      default: break;
    }
  }
  private bed: string | null = null; private live = new Set<string>();
  private stopEffects() {
    this.a.stopSounds(this);
    for (const slot of ['amb', 'amb2', 'heartbeat']) void this.a.loop(slot, null, 0);
    for (const key of this.live) this.a.detach(key, 0);
    this.live.clear();
    this.bed = null;
    if (this.heartbeat) this.a.sfxLowpass(false);
    this.heartbeat = null;
  }
  private finish(reason: NonNullable<Sim['outcome']>) {
    if (this.music === 'over') return;
    this.music = 'over';
    this.stopEffects();
    void this.a.loop('music', null, 0.5);
    this.p(reason === 'dead' ? 'music.stinger.runOver' : 'music.stinger.extracted');
  }
  stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.stopEffects();
    void this.a.loop('music', null, 0);
  }
  /** Per-frame heartbeat, ambience and cooldowns. */
  update(dt: number, sim: Sim) {
    if (this.stopped) return;
    if (sim.phase === 'over') { if (sim.outcome) this.finish(sim.outcome); return; }
    this.vocalCd -= dt; this.blueChainCd -= dt; const a = sim.playerActor; const f = a.hp / a.maxHp;
    const low = f > 0 && f < 0.35;
    const heartbeat = low ? (f < 0.15 ? 'player.lowhealth.heartbeatFast' : 'player.lowhealth.heartbeat') : null;
    if (heartbeat !== this.heartbeat) {
      if (low !== !!this.heartbeat) this.a.sfxLowpass(low);
      this.heartbeat = heartbeat;
      this.lowHpT = 0;
      void this.a.loop('heartbeat', heartbeat, 0.08);
    }
    this.lowHpT -= dt;
    if (low && this.lowHpT <= 0) { this.lowHpT = f < 0.15 ? 0.55 : 0.9; this.a.duck('music', 6, 1); }
    // spatial loops: magic projectile travel, Font idle, lit lamps, zone ambience beds
    const want = new Set<string>();
    for (const e of sim.world.query('proj')) { const pr = sim.world.get(e, 'proj')!; const t = sim.world.get(e, 'tf')!; if (pr.team !== 0) continue;
      const loop = pr.kind === 'ember' ? 'magic.travel.ember' : pr.kind === 'crescent' ? 'magic.travel.crescent' : pr.kind === 'bolt' || pr.kind === 'thread' || pr.kind === 'seeker' ? 'magic.travel.bolt' : null;
      if (!loop) continue; const k = 'proj' + e; want.add(k); this.a.attach(k, loop, t.x, t.y, t.z); }
    for (const it of sim.interactables) {
      if (it.kind === 'font') { want.add('font'); this.a.attach('font', 'font.idle', it.x, 1, it.z); }
      if (it.kind === 'lamp' && sim.player.lamps.includes(it.ref as never)) { const k = 'lamp' + it.id; want.add(k); this.a.attach(k, 'magic.hum.bluelight', it.x, 1.5, it.z, 0.5); }
    }
    const zid = sim.zones[sim.arena.grid.zoneAt(sim.playerTf.x, sim.playerTf.z)]?.id ?? '';
    const vision = sim.arena.campaignCell === 'storm' || sim.arena.campaignCell === 'dream-room';
    const bed = vision ? 'amb.water' : zid === 'bw' || zid === 'eh' || (zid === 'os' && sim.fireFront) ? 'amb.fire' : zid === 'wr' ? 'amb.wind' : zid === 'ch' ? 'amb.water' : zid === 'ts' || zid === 'os' ? 'amb.library.deep' : null;
    if (bed !== this.bed) { this.bed = bed; void this.a.loop('amb2', bed, 2); }
    for (const k of this.live) if (!want.has(k)) this.a.detach(k); this.live = want;
    this.ambT -= dt; if (this.ambT <= 0) { this.ambT = vision ? 4 : 6 + Math.random() * 14; this.p(vision ? 'vision.water' : sim.arena.campaignCell ? 'amb.wind' : 'amb.library.detail', { volume: 0.6 }); }
  }
}
