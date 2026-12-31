import type { TallyRow } from '../battle-tally';
import { HEROES } from '../data/heroes';
import { hordeKillRows, type HordeKillBreakdown, type HordeKillRow } from '../horde-kills';
import type { HordeReceiptCurrencies, HordeReceiptOwner, HordeRunReceiptView } from '../horde-run-receipt';
import './horde-debrief.css';

export interface DebriefEarning { label: string; amount: number }
export interface DebriefWave { wave: number; cleared: boolean; earnings: DebriefEarning[] }
export interface DebriefOwner { label: string; earnings: DebriefEarning[]; weapons: string[] }
export interface HordeDebriefData { heroes?: TallyRow[]; campaign?: boolean; kills: HordeKillRow[]; waves: DebriefWave[]; banked: DebriefOwner[] }
interface Tally { bar?: HTMLElement; scale?: number; node: HTMLElement; amount: number; current: number; delay: number; duration: number }
const number = new Intl.NumberFormat('en-US');

const CURRENCIES: Record<keyof HordeReceiptCurrencies, string> = {
  silver: 'Horde Silver', gold: 'Profile Gold', dust: 'Battle-Dust', glass: 'Storm Glass', marks: 'Pilgrim Marks', attributePoints: 'Attribute points',
};

const ownerLabel = (owner: HordeReceiptOwner) => `${owner.role === 'P1' ? 'You' : owner.role === 'P2' ? 'Partner' : 'Companion'} · ${HEROES[owner.hero].name}`;
function receiptEarnings(currencies: HordeReceiptCurrencies, owner?: HordeReceiptOwner): DebriefEarning[] {
  return (Object.keys(CURRENCIES) as (keyof HordeReceiptCurrencies)[]).flatMap(key => {
    const amount = currencies[key];
    const label = owner ? `${CURRENCIES[key]} · ${ownerLabel(owner)}` : CURRENCIES[key];
    return amount > 0 ? [{ label, amount }] : [];
  });
}

export function hordeDebriefData(kills: HordeKillBreakdown | undefined, receipt?: HordeRunReceiptView): HordeDebriefData {
  return {
    kills: hordeKillRows(kills),
    waves: (receipt?.waves ?? []).map(({ wave, cleared, valor, currencies }) => ({
      wave, cleared,
      earnings: [...(valor > 0 ? [{ label: 'Valor', amount: valor }] : []), ...currencies.flatMap(({ owner, amounts }) => receiptEarnings(amounts, owner.role === 'P1' && currencies.length === 1 ? undefined : owner))],
    })),
    banked: (receipt?.banked ?? []).map(({ owner, currencies, weapons }) => ({
      label: ownerLabel(owner), earnings: receiptEarnings(currencies),
      weapons: weapons.map(({ name, tier }) => tier > 0 ? `${name} · Temper ${tier}` : name),
    })),
  };
}

export function tallyNumber(amount: number, elapsed: number, duration: number): number {
  if (amount <= 0 || elapsed <= 0) return 0;
  if (elapsed >= duration) return amount;
  const fraction = elapsed / duration;
  return Math.min(amount, Math.floor((amount + 1) * (1 - (1 - fraction) ** 1.6)));
}

export function buildHordeDebrief(doc: Document, data: HordeDebriefData, sound?: (id: string) => void, onFinish?: () => void) {
  const create = <Tag extends keyof HTMLElementTagNameMap>(tag: Tag, className?: string, text?: string) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const root = create('section', 'horde-debrief');
  root.setAttribute('aria-label', data.campaign ? 'Campaign battle tally' : 'Horde battle tally');
  const view = doc.defaultView!;
  const counters: Tally[] = [];
  const art = create('header', 'horde-debrief__header');
  const heading = create('h3', undefined, 'Battle tally');
  const finishButton = create('button', 'horde-debrief__skip', 'Finish tally');
  finishButton.type = 'button';
  art.append(heading, finishButton);
  root.append(art);
  const count = (amount: number, delay: number, className = 'horde-debrief__amount', bar?: HTMLElement, scale = 1) => {
    const node = create('span', className, '0');
    node.dataset.target = String(amount);
    counters.push({ node, amount, bar, scale, current: 0, delay,
      duration: bar ? 1120 : 490 + Math.min(320, Math.sqrt(amount) * 13) });
    return node;
  };
  // Equal track lengths and a shared denominator make every column comparable.
  // Continuous transforms keep low counts moving smoothly between whole kills.
  const meter = (cell: HTMLTableCellElement, n: number, delay: number, maximum: number) => {
    const track = create('span', 'kill-meter'), fill = create('span');
    track.setAttribute('aria-hidden', 'true');
    track.append(fill);
    cell.append(count(n, delay, 'horde-debrief__amount', fill, maximum), track);
  };
  const heroes = data.heroes ?? [];
  const totals: string[] = [];
  const heroLabel = (row: TallyRow) => row.hero ? row.role + ' · ' + HEROES[row.hero].name : 'Arena';
  const sum = (row: TallyRow) => row.melee + row.ranged + row.magic + row.other;
  if (heroes.length) {
    const table = create('table', 'horde-debrief__heroes');
    const head = table.createTHead().insertRow();
    for (const label of ['Character', 'Melee', 'Ranged', 'Magic', 'Other', 'Total']) {
      const th = create('th', undefined, label); th.scope = 'col'; head.append(th);
    }
    const maximum = Math.max(1, ...heroes.map(sum));
    const body = table.createTBody();
    heroes.forEach((hero, i) => {
      const row = body.insertRow(), who = create('th', undefined, heroLabel(hero));
      who.scope = 'row'; row.append(who);
      const delay = 140 + Math.min(i, 5) * 85;
      [hero.melee, hero.ranged, hero.magic, hero.other, sum(hero)].forEach((n, col) => {
        const cell = row.insertCell();
        meter(cell, n, delay + col * 330, maximum);
      });
      totals.push(heroLabel(hero) + ' ' + number.format(sum(hero)));
    });
    root.append(table);
  }
  const roster = data.kills.filter(row => row.total > 0).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'en'));
  const total = heroes.length ? heroes.reduce((n, row) => n + sum(row), 0) : roster.reduce((n, row) => n + row.total, 0);
  const credited = heroes.length ? heroes.reduce((n, row) => n + (row.role === 'P1' ? sum(row) : 0), 0) : roster.reduce((n, row) => n + row.p1, 0);
  const showPartner = roster.some(row => row.p2 > 0), showOther = roster.some(row => row.other > 0);
  const breakdown = total !== credited || showPartner || showOther;
  const summary = create('div', 'horde-debrief__summary');
  const stat = (label: string, value: number) => {
    const box = create('div');
    box.append(create('span', 'horde-debrief__caption', label), count(value, heroes.length ? 1460 : 0, 'horde-debrief__total'));
    return box;
  };
  summary.append(stat('Kills credited to you', credited));
  if (breakdown) summary.append(stat('All enemies defeated', total));
  root.append(summary);
  if (roster.length) {
    const table = create('table', 'horde-debrief__roster');
    const head = create('thead'), headings = create('tr'), body = create('tbody');
    for (const label of ['Enemy defeated', 'You', ...(showPartner ? ['Partner'] : []), ...(showOther ? ['Allies / arena'] : [])]) {
      const cell = create('th', undefined, label); cell.scope = 'col'; headings.append(cell);
    }
    head.append(headings);
    const maximum = Math.max(1, ...roster.flatMap(row => [row.p1, row.p2, row.other]));
    roster.forEach((entry, i) => {
      const row = create('tr'); row.dataset.enemy = entry.id;
      const label = create('th', undefined, entry.name); label.scope = 'row'; row.append(label);
      const delay = i * Math.min(95, 810 / Math.max(1, roster.length - 1));
      for (const scored of [entry.p1, ...(showPartner ? [entry.p2] : []), ...(showOther ? [entry.other] : [])]) {
        const cell = create('td'); meter(cell, scored, delay, maximum); row.append(cell);
      }
      body.append(row);
    });
    table.append(head, body); root.append(table);
  } else if (!total) root.append(create('p', 'horde-debrief__empty', 'No enemies defeated in this run.'));

  const putEarnings = (target: HTMLElement, earnings: DebriefEarning[], delay: number) => {
    const list = create('ul', 'horde-debrief__earnings');
    for (const { label, amount } of earnings) {
      const row = create('li'); row.append(create('span', undefined, label), count(amount, (heroes.length ? 1600 : 0) + delay)); list.append(row);
    }
    target.append(list);
    if (!earnings.length) target.append(create('span', 'horde-debrief__empty', 'No earnings'));
  };
  if (data.waves.length) {
    root.append(create('h4', undefined, 'Earnings by wave'));
    const waves = create('ol', 'horde-debrief__waves');
    data.waves.forEach((wave, i) => {
      const row = create('li');
      const name = wave.wave ? `Wave ${wave.wave}${wave.cleared ? '' : ' · unfinished'}` : 'Before Wave 1';
      row.append(create('strong', undefined, name));
      putEarnings(row, wave.earnings, 400 + i * Math.min(55, 720 / data.waves.length));
      waves.append(row);
    });
    root.append(waves);
  }
  if (data.banked.length) {
    root.append(create('h4', undefined, 'Banked after the run'));
    for (const owner of data.banked) {
      const block = create('div', 'horde-debrief__banked');
      block.append(create('strong', undefined, owner.label));
      if (owner.earnings.length) putEarnings(block, owner.earnings, 750);
      const weapons = create('ul', 'horde-debrief__weapons');
      block.append(create('span', 'horde-debrief__caption', 'Weapons returned to the Archive'));
      for (const weapon of owner.weapons) weapons.append(create('li', undefined, weapon));
      if (owner.weapons.length) block.append(weapons);
      else block.append(create('p', 'horde-debrief__empty', 'No carried weapons'));
      root.append(block);
    }
  }
  let frame = 0, running = false, lastTick = -Infinity;
  const active = counters.filter(tally => tally.amount > 0);
  const duration = active.reduce((end, tally) => Math.max(end, tally.delay + tally.duration), 0);
  const captions = create('span', 'horde-debrief__status');
  captions.setAttribute('role', 'status');
  root.append(captions);
  const write = (tally: Tally, value: number) => {
    if (value === tally.current) return false;
    tally.current = value; tally.node.textContent = number.format(value);
    if (value === tally.amount) tally.node.dataset.counted = 'true';
    return true;
  };
  const finish = (withSound: boolean) => {
    if (frame) view.cancelAnimationFrame(frame);
    running = false; frame = 0;
    for (const tally of counters) {
      write(tally, tally.amount);
      if (tally.bar) tally.bar.style.transform = 'scaleX(' + tally.amount / tally.scale! + ')';
    }
    root.setAttribute('aria-busy', 'false');
    finishButton.hidden = true;
    captions.textContent = totals.length ? 'Tally complete. ' + totals.join(', ') : `Tally complete. ${number.format(credited)} ${credited === 1 ? 'kill' : 'kills'} credited to you.`;
    if (withSound) sound?.('ui.tally.complete');
    onFinish?.();
  };
  const skip = () => {
    if (!running) return false;
    finish(false);
    return true;
  };
  finishButton.addEventListener('click', skip);
  return {
    root,
    start(animateTally: boolean) {
      if (running) return;
      if (!animateTally || !duration || view.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { finish(false); return; }
      const started = view.performance.now();
      root.setAttribute('aria-busy', 'true');
      running = true;
      const animate = (now: number) => {
        const elapsed = now - started;
        if (elapsed >= duration) { finish(true); return; }
        let changed = false;
        for (const tally of active) {
          const local = elapsed - tally.delay;
          if (local < 0 || tally.current === tally.amount) continue;
          if (tally.bar) {
            const progress = 1 - (1 - Math.min(local / tally.duration, 1)) ** 2;
            tally.bar.style.transform = 'scaleX(' + progress * tally.amount / tally.scale! + ')';
            changed = write(tally, Math.floor(tally.amount * progress)) || changed;
          } else changed = write(tally, tallyNumber(tally.amount, local, tally.duration)) || changed;
        }
        if (changed && now - lastTick >= 92) {
          lastTick = now;
          const beat = elapsed / duration;
          sound?.(beat < .34 ? 'ui.tally.tick.low' : beat < .69 ? 'ui.tally.tick.mid' : 'ui.tally.tick.high');
        }
        frame = view.requestAnimationFrame(animate);
      };
      frame = view.requestAnimationFrame(animate);
    },
    skip,
    close() { if (frame) view.cancelAnimationFrame(frame); running = false; frame = 0; },
  };
}
