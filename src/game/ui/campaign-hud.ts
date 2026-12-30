import type { Hud } from './hud';
import type { CampaignSim } from '../campaign-sim';
import type { Mat4 } from '../../engine/math';
import { worldToScreen } from '../render/camera';
import { HEROES } from '../data/heroes';
import { resource } from '../player';
import { activeWindow } from '../guns';
import { CONSUMABLES } from '../data/consumables';
import { drawPortraitCluster, TIER_COLORS, perfectModeLabel } from './hud-ornaments';
import { drawObjectiveHud } from './objective-guidance';
import { campaignHudLayout } from './campaign-hud-layout';
import { FONTS } from './theme';
import { masteryXpToNext, MAX_MASTERY } from '../meta/progression';

export function wrappedHudText(g: CanvasRenderingContext2D, text: string, width: number, count = 2) {
  const lines: string[] = []; let line = '';
  for (const word of text.split(/\s+/)) {
    if (line && g.measureText(`${line} ${word}`).width > width) { lines.push(line); line = word; }
    else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  if (lines.length > count) {
    lines.length = count; let last = lines[count - 1];
    while (last.length && g.measureText(last + '…').width > width) last = last.slice(0, -1);
    lines[count - 1] = last + '…';
  }
  return lines;
}

/** Campaign has its own edge-only presentation; the Horde scoreboard, tall
 * perfection gauge, large objective card and central prompt do not stack here. */
export function drawCampaignHud(hud: Hud, sim: CampaignSim, vp: Mat4, W: number, H: number, scale: number) {
  const g = hud.g, layout = campaignHudLayout(W, H, scale, !!hud.objectiveViews), { S, pad } = layout;
  const p = sim.player, a = sim.playerActor, hero = HEROES[p.hero], res = resource(p);
  const combat = sim.aliveEnemies().length > 0, vision = sim.vision.active, antagonist = sim.storyScene.viewpoint === 'antagonist';
  const line = (text: string, x: number, y: number, size = 13, col = '#eee1c1', align: CanvasTextAlign = 'left') => {
    g.font = `600 ${Math.round(size * S)}px ${FONTS.body}`; g.textAlign = align; g.fillStyle = col;
    g.shadowColor = '#000'; g.shadowBlur = 4 * S; g.fillText(text, x, y); g.shadowBlur = 0;
  };
  const bar = (x: number, y: number, width: number, f: number, col: string) => {
    g.fillStyle = 'rgba(0,0,0,.65)'; g.fillRect(x, y, width, 4 * S); g.fillStyle = col; g.fillRect(x, y, width * Math.max(0, Math.min(1, f)), 4 * S);
  };
  hud.cv.dataset.presentation = 'campaign-compact';
  hud.cv.dataset.storyIdentity = sim.storyScene.playerModel ?? p.hero;
  const perfectLabel = perfectModeLabel(sim.perfectRemaining()); hud.cv.dataset.perfectMode = perfectLabel;
  if (antagonist) {
    line('ASH WITCH · LAST SEAL', pad, 30 * S, 14, '#dbb5ed');
    line('Wounded · reach the private seal', pad, 50 * S, 12, '#c9bfd5');
  } else if (!vision) {
    const hp = a.hp / a.maxHp; hud.hpChip = Math.max(hp, (hud.hpChip ?? hp) - .4 * hud.drawDelta);
    drawPortraitCluster(g, 52 * S, 52 * S, S * .56, { hp, chip: hud.hpChip, stamina: p.stamina / 100, res: res / (hero.resource === 'focus' ? p.focusMax : p.radianceMax), resCol: '#91bde8', low: hp < .35, time: sim.time, img: hud.portrait(p.hero), initial: hero.name[0], hurt: hud.vignette });
    g.font = `600 ${14 * S}px ${FONTS.body}`;
    line(wrappedHudText(g, hero.name, 240 * S, 1)[0], 98 * S, 32 * S, 14);
    line(`${Math.ceil(a.hp)}/${a.maxHp} HP · ${Math.ceil(res)} ${hero.resource}`, 98 * S, 51 * S, 12, hp < .35 ? '#ff9b80' : '#c9d8e3');
    line(`Level ${sim.opts.heroLevel}${combat ? ` · ${TIER_COLORS[p.tier].name}` : ''}`, 98 * S, 69 * S, 12, '#d3bc87');
    if (combat) bar(98 * S, 76 * S, 150 * S, p.meter / 450, TIER_COLORS[p.tier].core);
    if (perfectLabel) line(perfectLabel, 98 * S, 90 * S, 11, '#ffe08a');
  } else {
    line('CHRISTIAN · VISION', pad, 30 * S, 13);
    line(sim.vision.swimming ? 'Storm of the Worlds' : 'The rising water', pad, 50 * S, 12, '#c3d8e3');
  }
  const R = W - pad, y = layout.headerY;
  const profile = sim.rewards.profile, mastery = profile.heroes[p.hero];
  const nextMastery = mastery.level >= MAX_MASTERY ? 'Mastery max' : `${mastery.xp.toLocaleString('en-US')} / ${masteryXpToNext(mastery.level).toLocaleString('en-US')} XP`;
  line(`M${String(hud.campaign?.id ?? 1).padStart(2, '0')} · ${nextMastery}`, R, y, 12, '#cbb88e', 'right');
  if (combat) line(`${sim.enemiesLeft()} attackers`, R, y + 19 * S, 12, '#edb095', 'right');
  const p2 = sim.companions.find(c => c.human && !c.spectator);
  const p2Perfect = p2 && perfectModeLabel(sim.perfectRemaining(p2.hero, p2.slot));
  hud.cv.dataset.p2PerfectMode = p2Perfect || '';
  if (p2 && !vision) line(`P2 · ${p2Perfect || `${TIER_COLORS[p2.tier].name} · ${Math.round(p2.meter)}/450`}`, W / 2 + pad, 82 * S, 11, p2Perfect ? '#ffe08a' : '#c5b89b');
  if (combat && !vision && !antagonist) {
    hero.abilities.forEach((ab, i) => line(`${hud.glyphFor(i ? 'ability2' : 'ability1')} · ${ab.name}`, pad, (100 + i * 18) * S, 12, res >= ab.cost && !sim.silenced() ? '#e6d7b5' : '#938c7d'));
    if (p.tier >= 3) line(`${hud.glyphFor('ultimate')} · ${hero.ultimate.name}`, pad, 136 * S, 12, '#ffe197');
    if (sim.silenced()) line('SILENCED', pad + 220 * S, 100 * S, 12, '#c5a3ff');
    const beltY = (p.tier >= 3 ? 161 : 143) * S;
    p.belt.forEach((slot, i) => { const key = hud.belt[i] || (i === p.beltSel ? hud.beltUse : ''); const short = CONSUMABLES[slot.id].name.split(' ').map(s => s[0]).join(''); line(`${key} ${short} ×${slot.n}`, pad + i * 68 * S, beltY, 11, slot.n ? i === p.beltSel ? '#ffe4a8' : '#c5b89b' : '#817968'); });
    if (hud.beltCycle) line(`${hud.beltCycle} belt`, pad, beltY + 17 * S, 11, '#c5b89b');
    if (hud.combo >= 3) line(`${hud.combo} hit combo`, R, y + 60 * S, 16, '#ffdda1', 'right');
    const gun = p.mode === 'gun' ? p.spoils[p.gunSlot]?.gun : undefined;
    if (gun) {
      line(`${gun.def.name} · ${gun.mag}/${gun.reserve}`, R, y + 82 * S, 13, '#e0d8c8', 'right');
      if (gun.reloadT > 0) {
        const x = R - 170 * S, yy = y + 92 * S, f = 1 - gun.reloadT / gun.reloadDur;
        bar(x, yy, 170 * S, f, '#e5d7ad'); const [lo, hi] = activeWindow(sim, p, gun);
        g.fillStyle = gun.activeTried ? '#777' : '#79c6e9'; g.fillRect(x + lo * 170 * S, yy - 2 * S, (hi - lo) * 170 * S, 8 * S);
        line(`${hud.glyphFor('reload')} · Active reload`, R, yy + 22 * S, 11, '#d4c6a8', 'right');
      }
      if (gun.heat > 0) bar(R - 170 * S, y + 122 * S, 170 * S, gun.heat, gun.overheat > 0 ? '#ef6955' : '#e8b070');
    }
  }
  if (sim.party.active && !vision) {
    const party = sim.party, x = layout.party.x, y = layout.party.y;
    const hidden = party.lit && party.concealed(sim.playerTf.x, sim.playerTf.z);
    line(`LOTHEN · ${!party.lit ? 'DARK' : hidden ? 'HIDDEN' : 'EXPOSED'} · ${Math.ceil(party.charge)}%`, x, y, 12, hidden ? '#b6dff6' : '#f0af8f');
    bar(x, y + 7 * S, layout.party.w, party.charge / 100, party.charge < 25 ? '#e9a274' : '#9dc9eb');
    line(`Friends ${party.friends.filter(f => f.concealed).length}/4 hidden · Suspicion ${Math.ceil(party.suspicion)}%`, x, y + 28 * S, 11, '#d1d7d8');
    line(`${hud.glyphFor('block')} + hold ${hud.glyphFor('interact')} · light${party.shelter ? ' · recharging' : ''}`, x, y + 45 * S, 11, '#c5bb9f');
  }
  drawObjectiveHud(g, sim, hud.objectiveGuidance, vp, hud.camYaw, W, H, S, { map: hud.glyphFor('map'), confirm: hud.storyConfirm }, hud.objectiveViews);
  const navigation = hud.objectiveGuidance?.objective.target?.kind === 'place' && !combat;
  let noticeY = navigation ? layout.notices.y + 18 * S : y + (combat ? 160 : 62) * S;
  for (const notice of hud.toasts.slice(-2)) {
    g.save(); g.globalAlpha = Math.min(1, notice.t * 4, (3.2 - notice.t) * 2);
    g.font = `${Math.round(12 * S)}px ${FONTS.body}`;
    for (const text of wrappedHudText(g, notice.text, layout.notices.w)) { line(text, layout.notices.x, noticeY, 12, notice.kind === 'warn' ? '#ffb099' : '#e4d1a2'); noticeY += 17 * S; }
    noticeY += 7 * S; g.restore();
  }
  for (const c of sim.companions) {
    const a = sim.world.get(c.e, 'actor'), t = sim.world.get(c.e, 'tf'); if (!a || !t || c.state === 'out' || c.spectator) continue;
    const view = hud.objectiveViews?.[0], [x, y, visible] = worldToScreen(vp, t.x, t.y + a.height + .35, t.z, view?.width ?? W, H);
    if (visible && c.state === 'downed') line(`${hud.glyphFor('interact')} REVIVE ${Math.ceil(c.downT)}`, x, y, 13, '#ffa783', 'center');
    else if (visible && a.hp < a.maxHp) bar(x - 22 * S, y, 44 * S, a.hp / a.maxHp, '#88ce8d');
  }
  if (p.pingT > 0) { const [x, y, visible] = worldToScreen(vp, p.pingX, 2.6, p.pingZ, W, H); if (visible) line('◇', x, y, 24, '#ffb65b', 'center'); }
  hud.drawRadials(W, H, S);
  if (hud.debug) line(`${hud.fps.toFixed(0)} fps`, pad, H - 12 * S, 11, '#9f9');
}
