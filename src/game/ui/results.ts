// Results screen: a parchment scroll with a big tier-letter rating and the kill / combo summary.
// Navigable by mouse, keyboard (←/→ or ↑/↓, Enter, Backspace) and controller (D-pad/stick, A, B); glyph prompts follow the device.
import { ensureTheme, addCorners, promptBar, padTypeOf, FONTS, type GlyphDevice } from './theme';
import { emberField } from './embers';
import { HEROES, type HeroId } from '../data/heroes';
import type { EndLevelReport } from '../meta/end-level-progression';
import { buildHordeDebrief, type HordeDebriefData } from './horde-debrief';

export interface RunSummary { campaign?: boolean; scenes?: number; replayPurse?: boolean; reason: 'dead' | 'extracted' | 'demoComplete' | string; hero: string; rounds: number; kills: number; meleeKills: number; gunKills: number; magicKills: number; finishers: number; perfectParries: number; perfectKills?: number; perfectBonusValor?: number; bestCombo: number; accuracy: number; valor: number; dmgDealt: number; dmgTaken: number; tierTime: number[] }
/** rating: weighted run score → S / A / B / C / D (pure; tested) */
export function rateRun(r: RunSummary): { letter: 'S' | 'A' | 'B' | 'C' | 'D'; score: number } {
  const total = Math.max(1, r.tierTime.reduce((a, b) => a + b, 0)); const highTier = (r.tierTime[2] + r.tierTime[3] * 1.5) / total;
  const score = r.rounds * 60 + r.kills * 4 + r.finishers * 10 + r.perfectParries * 12 + Math.min(r.bestCombo, 60) * 6 + r.accuracy * 1.5 + highTier * 300 + (r.reason === 'extracted' ? 250 : 0) - Math.min(300, r.dmgTaken / 20);
  const letter = score >= 1400 ? 'S' : score >= 950 ? 'A' : score >= 600 ? 'B' : score >= 300 ? 'C' : 'D';
  return { letter, score: Math.round(score) };
}
const LETTER_COLOR: Record<string, [string, string]> = { S: ['#fff6d8', '#ffcf5a'], A: ['#ffe9b0', '#d9a03a'], B: ['#e8d6a8', '#a8823a'], C: ['#d8c8a0', '#8a6a3a'], D: ['#c8b890', '#6a5030'] };

export interface BankedView { silverAdvanced?: number; gold?: number; difficultyGold?: number; enemySilver?: number; savedValor?: number;
  xpSources?: { run: number; floor: number; record: number; catchUp: number };
  signatureFeat?: string; extractionReward?: string; nextArt?: string; nextSkillTier?: number; pilgrimage?: { best: number; newBest: boolean; reward?: { silver: number; xp: number } }; commissions?: { name: string }[]; secrets?: string[]; xp: number; silver: number; rank: number; rankUps: number; mastery: number; masteryUps: number; items: { name: string; rarity: string; owner?: HeroId }[]; skins: string[]; challenges?: string[]; recruited?: string[]; record?: { rounds: number; xp: number; silver?: number; gold?: number };
  heroXp?: Record<string, number>;
  levels?: EndLevelReport;
  leaderboard?: { entryId: string; hero: string; score: number; rank: Record<string, number | null>; heroRank: Record<string, number | null>; best: Record<string, boolean>; heroBest: Record<string, boolean>; top: { id: string; hero: string; round: number; kills: number; score: number; difficulty: string; date: number }[] } }
const RAR_COL: Record<string, string> = { common: '#5a4a32', uncommon: '#2f7a2a', rare: '#2456a8', epic: '#6a2aa8', legendary: '#b0560a', mythic: '#a01a1a' };
export function openResults(parent: HTMLElement, r: RunSummary, buttons: { label: string; action: () => void }[], sound?: (id: string) => void, banked?: BankedView, horde?: { data: HordeDebriefData; animate: boolean; onFinish?: () => void }): { close(): void } {
  ensureTheme(); const { letter, score } = rateRun(r);
  const root = document.createElement('div'); root.className = 'menu bh-overlay'; root.id = 'results'; root.style.flexDirection = 'column';
  const cv = document.createElement('canvas'); Object.assign(cv.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none' }); root.appendChild(cv); const emb = emberField(cv, 36);
  const scroll = document.createElement('div'); Object.assign(scroll.style, { position: 'relative', width: 'min(760px, 92vw)', animation: 'bh-ink .7s cubic-bezier(.2,.7,.2,1)' });
  Object.assign(scroll.style, { maxHeight: '82vh', display: 'flex', flexDirection: 'column' });
  const rod = (top: boolean) => { const d = document.createElement('div'); Object.assign(d.style, { height: '26px', margin: top ? '0 -22px -8px' : '-8px -22px 0', borderRadius: '13px', background: 'linear-gradient(180deg,#6a4416,#c8a060 30%,#7a5020 55%,#3a2208)', boxShadow: '0 4px 10px rgba(0,0,0,.7)', position: 'relative', zIndex: '3' });
    for (const side of ['left', 'right']) { const k = document.createElement('div'); Object.assign(k.style, { position: 'absolute', top: '-5px', [side]: '-14px', width: '30px', height: '36px', borderRadius: '50%', background: 'radial-gradient(circle at 40% 35%,#f8e2a2,#b8863c 50%,#4a2e10)' }); d.appendChild(k); } return d; };
  const sheet = document.createElement('div'); sheet.className = 'bh-parch'; Object.assign(sheet.style, { flex: '1 1 auto', overflowY: 'auto', padding: '22px clamp(12px, 3vw, 38px) 18px', boxShadow: 'inset 0 18px 22px -12px rgba(60,30,8,.8), inset 0 0 28px rgba(80,40,10,.55)' });
  const head = document.createElement('div'); head.className = 'bh-title'; head.style.padding = '2px 0 0';
  if (r.campaign) head.textContent = r.reason === 'extracted' ? 'Mission complete' : 'Mission summary';
  else if (r.reason === 'abandoned') head.textContent = 'Match banked';
  else head.innerHTML = r.reason === 'extracted' ? '<span class="bh-init">E</span>xtracted through the Bronze Doors' : '<span class="bh-init">T</span>he Library Keeps You';
  const rule = document.createElement('div'); rule.className = 'bh-rule';
  const mid = document.createElement('div'); Object.assign(mid.style, { display: 'flex', gap: '30px', alignItems: 'center', justifyContent: 'center', margin: '4px 0 8px' });
  mid.style.flexWrap = 'wrap';
  const [c0, c1] = LETTER_COLOR[letter];
  const big = document.createElement('div'); big.id = 'results-tier'; big.textContent = letter; big.dataset.score = String(score);
  Object.assign(big.style, { fontFamily: FONTS.title, fontWeight: '900', fontSize: '150px', lineHeight: '1', padding: '0 18px', background: `linear-gradient(180deg, ${c0}, ${c1} 55%, #5a3410)`, WebkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent', filter: `drop-shadow(0 3px 0 #2a1406) drop-shadow(0 0 ${letter === 'S' ? 26 : 12}px rgba(255,150,40,.6))` });
  const ring = document.createElement('div'); Object.assign(ring.style, { position: 'relative', borderRadius: '50%', padding: '10px', boxShadow: 'inset 0 0 0 3px #8a6a32, inset 0 0 0 6px rgba(60,30,10,.25)', textAlign: 'center' }); ring.appendChild(big);
  const cap = document.createElement('div'); cap.textContent = 'Rating'; Object.assign(cap.style, { fontFamily: FONTS.fell, fontStyle: 'italic', color: '#5a3a1a', fontSize: '18px', marginTop: '-4px' }); ring.appendChild(cap);
  const stats = document.createElement('div'); stats.id = 'results-stats'; Object.assign(stats.style, { display: 'grid', gridTemplateColumns: 'auto auto', columnGap: '26px', rowGap: '3px', fontFamily: FONTS.body, fontSize: '19px', color: '#2b1a0c' });
  const row = (k: string, v: string, strong = false) => { const a = document.createElement('div'); a.textContent = k; a.style.fontFamily = FONTS.fell; a.style.color = '#6a3a14'; const b = document.createElement('div'); b.textContent = v; b.style.textAlign = 'right'; b.style.fontVariantNumeric = 'lining-nums tabular-nums'; if (strong) { b.style.fontWeight = '700'; b.style.fontSize = '22px'; } stats.append(a, b); };
  if (!r.campaign) row('Rounds survived', String(r.rounds), true);
  if (r.campaign && r.scenes !== undefined) row('Scenes reached', String(r.scenes), true);
  if (!horde) row('Total kills (this run)', r.kills.toLocaleString('en-US'), true);
  if (!horde?.data.heroes?.length) row('Melee · gun · magic kills', `${r.meleeKills} · ${r.gunKills} · ${r.magicKills}`);
  row('Best combo', `${r.bestCombo} hits`, true); row('Finishers', String(r.finishers)); row('Perfect parries', String(r.perfectParries)); row('Accuracy', `${r.accuracy}%`);
  row('Perfect kills · bonus Valor', `${r.perfectKills ?? 0} · +${(r.perfectBonusValor ?? 0).toLocaleString('en-US')}`);
  if (!r.campaign) row('Total Valor earned this match', r.valor.toLocaleString('en-US')); row('Damage dealt / taken', `${Math.round(r.dmgDealt).toLocaleString('en-US')} / ${Math.round(r.dmgTaken).toLocaleString('en-US')}`);
  mid.append(ring, stats);
  const btnRow = document.createElement('div'); Object.assign(btnRow.style, { display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '10px' });
  btnRow.style.flexWrap = 'wrap';
  const btns = buttons.map((b, i) => { const e = document.createElement('button'); e.type = 'button'; e.className = 'bh-row'; e.dataset.label = b.label; e.textContent = b.label; Object.assign(e.style, { fontFamily: FONTS.title, fontSize: '17px', letterSpacing: '.06em', justifyContent: 'center', minWidth: '150px' }); e.onmouseenter = () => { setDev('kbm'); focus(i); }; e.onclick = () => act(i); btnRow.appendChild(e); return e; });
  const bankEl = document.createElement('div'); bankEl.id = 'results-banked';
  if (banked) { Object.assign(bankEl.style, { borderTop: '1px solid rgba(90,58,26,.35)', margin: '4px 0 0', padding: '8px 0 0', fontFamily: FONTS.body, fontSize: '16px', color: '#2b1a0c', textAlign: 'center' });
    const loot = banked.items.length ? banked.items.map(i => `<span style="color:${RAR_COL[i.rarity] ?? '#2b1a0c'};font-weight:600">${i.name}</span> <small>(Owner: ${i.owner ? HEROES[i.owner]?.name ?? i.owner : 'Player Profile · shared'})</small>`).join(' · ') : '<i>no gear this time</i>';
    bankEl.innerHTML = `<b>+${banked.xp.toLocaleString('en-US')} XP</b> · Warden Rank ${banked.rank}${banked.rankUps ? ` <b style="color:#8a1a0e">(+${banked.rankUps})</b>` : ''} · Mastery ${banked.mastery}${banked.masteryUps ? ` <b style="color:#8a1a0e">(+${banked.masteryUps} Marks)</b>` : ''} · <b>+${banked.silver.toLocaleString('en-US')} ${r.replayPurse ? 'replay Silver · temporary' : r.campaign ? 'Campaign Silver' : 'Horde Silver'}</b>${banked.record?.rounds ? ` <b style="color:#8a1a0e">New best round! (+${banked.record.rounds} round${banked.record.rounds > 1 ? 's' : ''}: +${banked.record.xp.toLocaleString('en-US')} XP, ${banked.record.gold !== undefined ? `+${banked.record.gold} profile Gold` : `+${banked.record.silver ?? 0} Silver included`})</b>` : ''}<br><span style="font-family:${FONTS.fell};color:#6a3a14">Pack:</span> ${loot}${banked.skins.length ? `<br><b>New skin earned</b> at the Tailor's Alcove` : ''}${banked.challenges?.length ? `<br><span style="font-family:${FONTS.fell};color:#6a3a14">Notice Board:</span> ${banked.challenges.map(c => `★ ${c}`).join(' · ')} (claim at Parliament's Notice Board)` : ''}${banked.pilgrimage ? `<br><span style="font-family:${FONTS.fell};color:#6a3a14">Weekly Pilgrimage:</span> best round ${banked.pilgrimage.best}${banked.pilgrimage.newBest ? ' (new best this week)' : ''}${banked.pilgrimage.reward ? ` <b style="color:#8a1a0e">Contract fulfilled: +${banked.pilgrimage.reward.silver} Silver, +${banked.pilgrimage.reward.xp} XP</b>` : ''}` : ''}${banked.commissions?.length ? `<br><b>Commission delivered:</b> ${banked.commissions.map(i => i.name).join(', ')} (in your stash)` : ''}${banked.secrets?.length ? `<br><b style="color:#8a1a0e">Map Secret: ${banked.secrets.map(x => x === 'dispersed' ? 'Restoration by Dispersed Word' : "Caiaphas's Strip").join(', ')}</b>` : ''}${banked.recruited?.length ? `<br><b style="color:#8a1a0e">Recruitment Trial passed: ${banked.recruited.map(h => h[0].toUpperCase() + h.slice(1)).join(', ')} joins at the Bronze Doors</b>` : ''}`; }
  const lbEl = document.createElement('div'); lbEl.id = 'results-leaderboard';
  if (banked?.heroXp) {
    head.innerHTML = '<span class="bh-init">M</span>ission summary';

    if (banked.gold) {
      const gold = document.createElement('div'); gold.textContent = `Mission clear · +${banked.gold.toLocaleString('en-US')} profile Gold`; bankEl.append(gold);
    }
    bankEl.innerHTML += `<br>Character XP: ${Object.entries(banked.heroXp).map(([hero, xp]) => `${HEROES[hero as HeroId]?.name ?? hero} +${xp}`).join(' · ')}<br><i>XP already saved to each hero; no Horde round or leaderboard rewards.</i>`;
  }
  if (banked && !r.campaign) {
    const lines = [
      banked.enemySilver === undefined ? undefined : `Hero purse · ${banked.enemySilver} Silver collected in combat · ${banked.silver} Silver banked`,
      banked.gold ? `Account purse · +${banked.gold.toLocaleString('en-US')} Gold${banked.difficultyGold ? ` · ${banked.difficultyGold.toLocaleString('en-US')} difficulty bonus` : ' from new records'}` : undefined,
      banked.savedValor ? `Profile record · +${banked.savedValor.toLocaleString('en-US')} lifetime Horde Valor earned · record only` : undefined,
      banked.xpSources && `XP · ${banked.xpSources.run} waves and combat · ${banked.xpSources.floor} floor rewards · ${banked.xpSources.record} records`,
      banked.xpSources?.catchUp ? `+${banked.xpSources.catchUp} catch-up XP for this hero’s Mastery` : undefined,
      banked.extractionReward && `Bronze Doors commission delivered · ${banked.extractionReward}`,
      banked.signatureFeat && `Signature feat completed · ${banked.signatureFeat} · Equip a specialization in Combat Moves`,
      banked.nextSkillTier && `Next skill tier · Mastery ${banked.nextSkillTier}`,
      banked.nextArt && `Shared Art at the Archive · ${banked.nextArt}`,
    ];
    for (const text of lines) if (text) {
      const line = document.createElement('div'); line.textContent = text; bankEl.append(line);
    }
  }
  if (banked?.silverAdvanced) bankEl.innerHTML += `<br>${banked.silverAdvanced.toLocaleString('en-US')} Silver already delivered at checkpoints.`;
  if (banked?.pilgrimage?.reward) bankEl.innerHTML = bankEl.innerHTML.replace(`Contract fulfilled: +${banked.pilgrimage.reward.silver} Silver`, `Contract fulfilled: +${banked.pilgrimage.reward.silver} Gold`);
  if (banked) {
    const ownership = document.createElement('div'); ownership.id = 'results-ownership';
    ownership.textContent = r.replayPurse
      ? 'Replay purse closed. Temporary Silver and replay gear do not enter your ongoing story. Earned XP and eligible profile Gold stay with you.'
      : banked.heroXp
      ? 'Mission bonus and enemy Silver belong to the earning characters’ campaign purses. Campaign Silver and gear stay in the story and cannot be exchanged for Gold or funded from other modes. Character XP and levels remain shared; Valor does not carry over.'
      : `Match bonus Silver belongs to ${HEROES[r.hero as HeroId]?.name ?? r.hero}. Enemy Silver was already saved to its earning character. Horde Silver can be exchanged 1:1 for this profile’s Gold through I → Purse / Shop or L → Ownership & Currency. Carried gear returned to its owner’s Archive bank. Earned Valor adds to your lifetime record. The spendable Run Valor purse resets each match.`;
    bankEl.append(ownership);
  }
  const levelsEl = document.createElement('div'); levelsEl.id = 'results-level-ups';
  const levels = banked?.levels;
  if (levels) {
    Object.assign(levelsEl.style, { borderTop: '1px solid #8a6a3266', padding: '10px 0', color: '#5a3010', fontFamily: FONTS.body, textAlign: 'center' });
    const gains = levels.characters.filter(c => c.gained), ranks = levels.profiles.filter(p => p.gained);
    const headline = document.createElement('strong'); headline.textContent = gains.length || ranks.length ? 'Levels gained this match' : 'Character progression'; levelsEl.append(headline);
    for (const c of gains) { const line = document.createElement('div'); line.textContent = `${c.player} · ${HEROES[c.hero].name}: ${c.from} → ${c.level} (+${c.gained} level${c.gained === 1 ? '' : 's'})`; levelsEl.append(line); }
    for (const p of ranks) { const line = document.createElement('div'); line.textContent = `${p.player} · Profile Level: ${p.from} → ${p.level} (+${p.gained})`; levelsEl.append(line); }
    const points = levels.characters.reduce((n, c) => n + c.remaining, 0), instruction = document.createElement('div');
    instruction.id = 'results-training-status'; instruction.textContent = points ? `${points} unassigned attribute point${points === 1 ? '' : 's'} · ${r.campaign ? 'Training is required before continuing.' : 'Train now or keep them for the Archive.'}` : 'All character attribute points assigned. Pilgrim Marks remain available for skills.';
    levelsEl.append(instruction);
  }
  const lb = banked?.leaderboard;
  if (lb) { Object.assign(lbEl.style, { borderTop: '1px solid rgba(90,58,26,.35)', margin: '6px 0 0', padding: '6px 0 0', fontFamily: FONTS.body, fontSize: '15px', color: '#2b1a0c', textAlign: 'center' });
    const names: Record<string, string> = { round: 'Highest round', kills: 'Total kills', score: 'Score' }; const pb = (['round', 'kills', 'score'] as const).filter(b => lb.best[b]); const hpb = (['round', 'kills', 'score'] as const).filter(b => lb.heroBest[b] && !lb.best[b]);
    const banner = pb.length ? `<div id="results-pb" style="font-family:${FONTS.title};font-size:20px;color:#8a1a0e;letter-spacing:.05em;text-shadow:0 0 8px rgba(255,170,60,.6)">★ New personal best: ${pb.map(b => names[b]).join(', ')} ★</div>` : hpb.length ? `<div id="results-pb" style="font-family:${FONTS.title};font-size:18px;color:#8a1a0e">★ New best for this hero: ${hpb.map(b => names[b]).join(', ')}</div>` : '';
    const ranks = (['round', 'kills', 'score'] as const).map(b => `${names[b]} ${lb.rank[b] ? '#' + lb.rank[b] : '—'}`).join(' · ');
    const rowsHtml = lb.top.slice(0, 5).map((e, i) => `<tr style="${e.id === lb.entryId ? 'background:rgba(255,190,90,.35);font-weight:700' : ''}"><td>${i + 1}</td><td style="text-align:left">${e.hero}</td><td>${e.round}</td><td>${e.kills.toLocaleString('en-US')}</td><td>${e.score.toLocaleString('en-US')}</td><td>${e.difficulty}</td><td>${new Date(e.date).toISOString().slice(0, 10)}</td></tr>`).join('');
    lbEl.innerHTML = `${banner}<div>Leaderboard (all heroes): ${ranks} · Score ${lb.score.toLocaleString('en-US')}</div><table style="margin:4px auto 0;border-collapse:collapse;font-size:14px;font-variant-numeric:tabular-nums" cellpadding="2"><tr style="font-family:${FONTS.fell};color:#6a3a14"><th>#</th><th>Hero</th><th>Round</th><th>Kills</th><th>Score</th><th>Difficulty</th><th>Date</th></tr>${rowsHtml}</table>`; }
  const actions = document.createElement('div'); actions.className = 'bh-parch battle-actions';
  Object.assign(actions.style, { flex: '0 0 auto', padding: '0 12px 16px', borderTop: '1px solid #8a6a3266' }); actions.append(btnRow);
  // Keep training and banked rewards behind the tally. A skip consumes the
  // current action for all devices, including Back and the pause button.
  const reveal = () => {
    for (const block of [levelsEl, mid, bankEl, lbEl, actions]) {
      block.hidden = false; block.dataset.revealed = 'true';
    }
    mid.style.display = 'flex';
    focus(sel);
    horde?.onFinish?.();
  };
  const debrief = horde ? buildHordeDebrief(document, horde.data, sound, reveal) : undefined;
  if (debrief) {
    for (const block of [levelsEl, bankEl, lbEl, actions]) block.hidden = true;
    mid.style.display = 'none';
  }
  sheet.append(head, rule);
  if (debrief) sheet.append(debrief.root);
  sheet.append(levelsEl, mid, bankEl, lbEl);
  if (debrief) {
    const skip = debrief.root.querySelector('button')!;
    skip.style.minHeight = '44px';
    skip.setAttribute('aria-label', 'Finish tally and show earned rewards');
  }
  const topRod = rod(true), bottomRod = rod(false); topRod.style.flexShrink = bottomRod.style.flexShrink = '0';
  scroll.append(topRod, sheet, actions, bottomRod); addCorners(sheet, 29);
  const foot = document.createElement('div'); foot.className = 'bh-foot'; foot.style.position = 'relative'; foot.style.marginTop = '12px';
  root.append(scroll, foot); parent.appendChild(root);
  let sel = 0, dev: GlyphDevice = 'kbm', raf = 0, closed = false; const pad0 = [...(navigator.getGamepads?.() ?? [])].find(x => x?.connected); let prev = pad0?.buttons.map(b => b.pressed) ?? []; if (pad0) dev = padTypeOf(pad0.id);
  const paintFoot = () => { foot.innerHTML = promptBar(dev, false) + `<span style="margin-left:12px">${dev === 'kbm' ? 'Page Up/Down' : 'LB/RB'} · Scroll summary</span>`; }; const setDev = (d: GlyphDevice) => { if (d !== dev) { dev = d; paintFoot(); } };
  const focus = (i: number) => { if (i !== sel) sound?.('ui.hover'); sel = (i + btns.length) % btns.length; btns.forEach((b, j) => { b.classList.toggle('sel', j === sel); b.tabIndex = j === sel ? 0 : -1; });
    if (!actions.hidden) { btns[sel]?.focus({ preventScroll: true }); btns[sel]?.scrollIntoView({ block: 'nearest' }); } };
  const act = (i: number) => { if (closed || debrief?.skip()) return; sound?.('ui.confirm'); buttons[i].action(); };
  const onKey = (e: KeyboardEvent) => {
    if (closed) return; const c = e.code;
    if (!['ArrowRight', 'ArrowDown', 'KeyD', 'KeyS', 'Tab', 'ArrowLeft', 'ArrowUp', 'KeyA', 'KeyW', 'Enter', 'Space', 'Backspace', 'KeyP', 'PageUp', 'PageDown'].includes(c)) return;
    e.preventDefault(); e.stopImmediatePropagation(); setDev('kbm');
    if (c === 'PageUp' || c === 'PageDown') sheet.scrollTop += (c === 'PageUp' ? -1 : 1) * Math.max(120, sheet.clientHeight * .6);
    else if (c === 'Tab' && e.shiftKey) focus(sel - 1);
    else if (['ArrowRight', 'ArrowDown', 'KeyD', 'KeyS', 'Tab'].includes(c)) focus(sel + 1);
    else if (['ArrowLeft', 'ArrowUp', 'KeyA', 'KeyW'].includes(c)) focus(sel - 1);
    else if (!e.repeat) {
      if (c === 'Enter' || c === 'Space') { if (!debrief?.skip()) act(sel); }
      else act(btns.length - 1);
    }
  };
  let stick = 0;
  const poll = () => {
    if (closed) return;
    const p = [...(navigator.getGamepads?.() ?? [])].find(x => x?.connected);
    if (p) {
      const b = p.buttons.map(x => x.pressed), edge = (i: number) => b[i] && !prev[i];
      const [x = 0, y = 0] = p.axes;
      const axis = Math.abs(x) > Math.abs(y) ? x : y;
      const dir = Math.abs(axis) >= .6 ? Math.sign(axis) : Math.abs(axis) < .35 ? 0 : stick;
      if (dir || b.some((v, i) => v && !prev[i])) setDev(padTypeOf(p.id));
      if (edge(15) || edge(13) || (dir === 1 && stick !== dir)) focus(sel + 1);
      if (edge(14) || edge(12) || (dir === -1 && stick !== dir)) focus(sel - 1);
      if (edge(4)) sheet.scrollTop -= Math.max(120, sheet.clientHeight * .6);
      if (edge(5)) sheet.scrollTop += Math.max(120, sheet.clientHeight * .6);
      if (edge(0)) act(sel);
      else if (edge(1) || edge(9)) act(btns.length - 1);
      prev = b; stick = dir;
    }
    if (!closed) raf = requestAnimationFrame(poll);
  };
  focus(0); paintFoot(); window.addEventListener('keydown', onKey, true); raf = requestAnimationFrame(poll);
  debrief?.start(horde?.animate ?? false);
  if (actions.hidden) debrief?.root.querySelector('button')?.focus({preventScroll:true});
  return { close() { if (closed) return; closed = true; debrief?.close(); emb.stop(); cancelAnimationFrame(raf); window.removeEventListener('keydown', onKey, true); root.remove(); } };
}
