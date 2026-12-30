// Map / landmarks overlay (M; controller View/Select hold 0.4 s, Touchpad hold on PlayStation). Zones, doors (open or
// price), the player and the current ping. Closes with M, P, Backspace, B, Start, View or any confirm.
import { CAMPAIGN_CELLS } from '../campaign-cells';
import type { Sim } from '../sim';
import { ObjectiveNavigator } from '../objectives';
import { drawObjectiveMap } from './objective-guidance';
import { floorLabel, floorSpecialty, towerPressure, stairCost, stairRound } from '../horde-tower-map';
import type { HordeTowerSim } from '../horde-tower';
import type { CampaignSim } from '../campaign-sim';
import { HEROES } from '../data/heroes';
import { masteryXpToNext } from '../meta/progression';
import { characterSilver } from '../meta/character-inventory';
import { isTouchEnvironment } from '../../engine/input/mobile-input';
import { campaignDefinition } from '../campaign';
export function openMap(parent: HTMLElement, sim: Sim, onClose: () => void, glyphs: { map: string; back: string }, notices: readonly string[] = []) {
  const root = document.createElement('div'); root.id = 'map-overlay';
  Object.assign(root.style, { position: 'absolute', inset: '0', zIndex: '25', background: 'rgba(6,5,4,0.86)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column' });
  const title = document.createElement('div'); title.textContent = sim.arena.campaignCell ? CAMPAIGN_CELLS[sim.arena.campaignCell].name : 'The Library of Barbelo'; Object.assign(title.style, { font: '28px Cinzel, Georgia, serif', color: '#e8d6a8', letterSpacing: '0.12em', marginBottom: '8px' });
  const cv = document.createElement('canvas'); cv.width = 760; cv.height = 760; Object.assign(cv.style, { width: 'min(66vh, 90vw)', height: 'min(66vh, 90vw)', background: '#141c20', borderRadius: '6px', boxShadow: '0 0 0 6px #3a2814, 0 0 0 8px #a98a4a' });
  const guidance = new ObjectiveNavigator().update(sim);
  const objective = document.createElement('div'); objective.id = 'map-objective';
  objective.textContent = guidance ? `${guidance.objective.title} — ${guidance.blocked ? 'Route blocked: check locked doors.' : guidance.objective.instruction}` : 'Explore the area';
  Object.assign(objective.style, { color: '#ffd36b', font: '17px Georgia,serif', maxWidth: '88vw', textAlign: 'center', margin: '0 0 14px' });
  const campaign = 'storyBeat' in sim;
  const foot = document.createElement('div'); foot.textContent = `${campaign ? 'Gold diamond + dotted route: objective · ' : '↑ / ↓: stairs · $: shop · ◆: rune · ✦: cache · '}blue: you · red: locked door · ${glyphs.map} / ${glyphs.back} close`; Object.assign(foot.style, { font: '16px "EB Garamond", Georgia, serif', color: '#b8a27a', marginTop: '10px', maxWidth: '90vw', textAlign: 'center' });
  root.append(title); if (campaign) root.append(objective); root.append(cv, foot); parent.appendChild(root);
  let journal: HTMLDivElement | undefined;
  if ('storyBeat' in sim) {
    const story = sim as CampaignSim, hero = HEROES[sim.player.hero], progress = story.rewards.profile.heroes[sim.player.hero];
    journal = document.createElement('div'); journal.id = 'campaign-journal'; journal.tabIndex = 0; journal.setAttribute('aria-label', 'Campaign journal');
    Object.assign(journal.style, { position: 'absolute', right: '2vw', top: '18vh', width: '22vw', maxHeight: '62vh', overflowY: 'auto', boxSizing: 'border-box', padding: '12px', background: '#11110fee', color: '#e4d6ba', font: '14px/1.4 Georgia,serif', pointerEvents: 'auto' });
    const add = (text: string) => { const p = document.createElement('p'); p.textContent = text; journal!.append(p); };
    add(`${hero.name} · Level ${progress.level} · ${progress.xp}/${masteryXpToNext(progress.level)} XP · ${characterSilver(story.rewards.profile,sim.player.hero,'campaign')} Campaign Silver`);
    add(`Mission ${String(story.missionId).padStart(2,'0')} · Scene ${story.storySceneIndex + 1}/${campaignDefinition(story.missionId)?.stages.length ?? 1} · ${sim.kills} kills · ${sim.stats.valorEarned} Valor earned`);
    add(story.vision.active ? story.vision.stage.text : `${story.storyBeat.speaker}: ${story.storyBeat.text}`);
    add(`Skills: ${hero.abilities.map(a => `${a.name} (${a.cost})`).join(' · ')} · Ultimate: ${hero.ultimate.name}`);
    if (story.party.active) add('Lothen: keep all four friends inside its lit circle. Blue-lit shelters recharge the light; attacks expose the party.');
    if (notices.length) { add('RECENT NOTICES'); for (const notice of [...notices].reverse()) add(notice); }
    root.append(journal); foot.textContent += ' · ↑ / ↓ scroll journal';
  }
  if ('floorState' in sim) {
    const tower = sim as HordeTowerSim; title.textContent = tower.stair ? `${floorLabel(tower.stair.from)} ↔ ${floorLabel(tower.stair.to)} · staircase` : floorLabel(tower.floor);
    const floors = document.createElement('div'); floors.id = 'horde-floor-map';
    Object.assign(floors.style, { position: 'absolute', left: '2vw', top: '18vh', width: '23vw', maxHeight: '65vh', overflow: 'auto', color: '#eedcaa', font: '13px Georgia,serif', background: '#141019ee', padding: '10px' });
    for (let f = 4; f >= -4; f--) {
      const row = document.createElement('p'), pr = towerPressure(f), specialty = floorSpecialty(f);
      row.textContent = `${f === tower.floor ? '► ' : ''}${floorLabel(f)} — both damage x${pr.damage} · reward x${pr.reward} · ${tower.unlocked.has(f) ? 'UNLOCKED' : `round ${stairRound(f)} + ${stairCost(f)} Valor`} · ${tower.floors.has(f) ? 'visited' : 'unexplored'} · ${specialty.advantage}. ${specialty.room}: ${specialty.stock} (${specialty.cost} Valor${tower.floors.get(f)?.claimed.has('floor-stock') ? ', purchased' : ', after a floor clear'}).`;
      const remaining=tower.floorEnemyCount(f);if(remaining)row.textContent+=` ${remaining} foes remain on this floor.`;
      row.style.color = f === tower.floor ? '#ffd36b' : Math.abs(f) >= 3 ? '#efa38f' : '#c5bca8'; floors.appendChild(row);
    }
    const note = document.createElement('p'); note.textContent = 'Stair gates are on the north edge of the starting wing. Walk north along one flight, across the turning landing, then south into the next floor; reverse the same route to return. Both players must reach the same landing. Rounds start automatically; steps pause the remaining countdown and landings resume it. The map pauses the game.'; floors.append(note);
    if (tower.hordeFieldPerks) {
      const legend = document.createElement('p'); legend.textContent = '◇ Field perk · Learn once with your own Valor. Lasts this run.';
      legend.style.color = '#9de1d2'; floors.append(legend);
    }
    root.append(floors);
  }
  const mapSim: Sim = sim.arena.sourceGrid ? Object.assign(Object.create(sim), { arena: { ...sim.arena, grid: sim.arena.sourceGrid } }) : sim;
  drawObjectiveMap(cv.getContext('2d')!, mapSim, guidance, 0, 0, 760, true);
  if ('floorState' in sim) {
    const g = cv.getContext('2d')!, grid = sim.arena.grid, scale = 740 / Math.max(grid.w, grid.h);
    const px = (x: number) => 380 + (x - (grid.x0 + grid.w / 2)) * scale;
    const pz = (z: number) => 380 + (z - (grid.z0 + grid.h / 2)) * scale;
    g.save(); g.strokeStyle = '#9ba5bd'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(px(8), pz(-24)); g.lineTo(px(8), pz(-54)); g.lineTo(px(-8), pz(-54)); g.lineTo(px(-8), pz(-24)); g.stroke();
    g.fillStyle = '#d9dfeb'; g.font = '14px Georgia,serif'; g.textAlign = 'center'; g.fillText('STAIR TURN', px(0), pz(-58)); g.restore();
  }
  let raf = 0; const prev = [...(navigator.getGamepads?.() ?? [])].find(x => x?.connected)?.buttons.map(b => b.pressed) ?? [];
  let closed = false;
  const close = () => { if (closed) return; closed = true; cancelAnimationFrame(raf); window.removeEventListener('keydown', onKey, true); root.remove(); onClose(); };
  if (isTouchEnvironment()) {
    const back=document.createElement('button'); back.id='map-touch-close'; back.textContent='Back to game';
    Object.assign(back.style,{position:'absolute',right:'max(12px,var(--mobile-safe-right,0px))',top:'max(8px,var(--mobile-safe-top,0px))',minHeight:'44px',padding:'8px 16px',font:'16px Georgia',zIndex:'2'});
    back.onclick=close;root.append(back);title.style.fontSize='19px';
    for(const panel of [journal,root.querySelector<HTMLElement>('#horde-floor-map')])if(panel) {panel.style.width='28vw';panel.style.fontSize='12px';panel.style.top='22vh';panel.style.maxHeight='58vh';}
  }
  const onKey = (e: KeyboardEvent) => { if (journal && ['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); journal.scrollTop += (e.code.endsWith('Down') ? 1 : -1) * (e.code.startsWith('Page') ? 200 : 48); return; } if (['KeyM', 'KeyP', 'Backspace', 'Enter'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) close(); } };
  let scrollT = 0;
  const poll = () => { if (closed) return; const pad = [...(navigator.getGamepads?.() ?? [])].find(x => x?.connected); if (pad) { const b = pad.buttons.map(x => x.pressed); if ([1, 8, 17, 0, 9].some(i => b[i] && !prev[i])) { close(); return; } if (journal && performance.now() - scrollT > 140 && (b[12] || b[13])) { journal.scrollTop += b[13] ? 48 : -48; scrollT = performance.now(); } b.forEach((v, i) => prev[i] = v); } raf = requestAnimationFrame(poll); };
  window.addEventListener('keydown', onKey, true); raf = requestAnimationFrame(poll); return { close };
}
