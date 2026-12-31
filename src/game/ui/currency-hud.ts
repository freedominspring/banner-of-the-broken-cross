import { HEROES, type HeroId } from '../data/heroes';
import { modeInventories } from '../meta/mode-inventory';
import type { Profile } from '../meta/save';
import './currency-hud.css';

export type CurrencyHudMode = 'horde' | 'campaign' | 'training' | 'archive';
export interface CurrencyHudPlayer { hero: HeroId; profile?: Profile | null }
export interface CurrencyHudState {
  mode: CurrencyHudMode;
  valor?: number;
  guestValor?: number;
  primary: CurrencyHudPlayer;
  guest?: CurrencyHudPlayer;
  split?: boolean;
}

const CHARACTER_BALANCES = {
  'horde-silver': 'Horde Silver',
  'campaign-silver': 'Campaign Silver',
  'pilgrim-marks': 'Pilgrim Marks',
  'attribute-points': 'Attribute points',
} as const;
const PROFILE_BALANCES = {
  gold: 'Gold',
  'battle-dust': 'Battle-Dust',
  'storm-glass': 'Storm Glass',
} as const;
const SAVED_VALOR = { id: 'saved-valor', label: 'Lifetime Horde Valor earned' } as const;
type CurrencyId = 'valor' | typeof SAVED_VALOR.id | keyof typeof CHARACTER_BALANCES | keyof typeof PROFILE_BALANCES;
interface CurrencyBalance { id: CurrencyId; label: string; amount: number }
interface CurrencyWallet {
  name: string;
  savedValor?: CurrencyBalance;
  character: CurrencyBalance[];
  profile: CurrencyBalance[];
}

function walletFor({ hero, profile }: CurrencyHudPlayer, mode: CurrencyHudMode): CurrencyWallet | undefined {
  if (!profile) return;
  const progress = profile.heroes[hero];
  const inStory = mode === 'campaign';
  // The live Campaign wallet can belong to a scoped replay or guest visit.
  // Outside Campaign, only its ongoing balance follows the character here.
  const inventory = inStory ? modeInventories(profile) : profile.inventory;
  const story = inventory?.campaign[hero];
  const replay = inStory && !!inventory.session?.replay;
  return {
    name: HEROES[hero].name,
    savedValor: mode === 'horde' ? { ...SAVED_VALOR, amount: profile.stats.savedValor } : undefined,
    character: [
      { id: 'horde-silver', label: CHARACTER_BALANCES['horde-silver'], amount: progress.silver },
      { id: 'campaign-silver', label: replay ? 'Campaign Silver (replay)' : CHARACTER_BALANCES['campaign-silver'], amount: (inStory ? story?.silver : story?.canonicalSilver) ?? 0 },
      { id: 'pilgrim-marks', label: CHARACTER_BALANCES['pilgrim-marks'], amount: progress.marks },
      { id: 'attribute-points', label: CHARACTER_BALANCES['attribute-points'], amount: progress.attributePoints },
    ],
    profile: [
      // The compatibility save key is still named silver. Its currency is Gold.
      { id: 'gold', label: PROFILE_BALANCES.gold, amount: profile.silver },
      { id: 'battle-dust', label: PROFILE_BALANCES['battle-dust'], amount: profile.dust },
      { id: 'storm-glass', label: PROFILE_BALANCES['storm-glass'], amount: profile.glass },
    ],
  };
}

export function currencyHudBalances(state: CurrencyHudState) {
  const { mode, split, primary, guest, valor, guestValor } = state;
  const run: CurrencyBalance | undefined = mode === 'archive' || valor === undefined ? undefined
    : { id: 'valor', label: mode === 'training' ? 'Practice Valor' : split && guestValor === undefined ? 'Party Valor' : 'Run Valor', amount: valor };
  const guestRun: CurrencyBalance | undefined = mode === 'horde' && guestValor !== undefined ? { id: 'valor', label: 'Run Valor', amount: guestValor } : undefined;
  return { run, guestRun, primary: walletFor(primary, mode), guest: split && guest ? walletFor(guest, mode) : undefined };
}

const balanceFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

function makeBalance(doc: Document, id: CurrencyId, label: string) {
  const element = doc.createElement('div'), term = doc.createElement('dt'), amount = doc.createElement('dd');
  element.dataset.currency = id;
  term.textContent = label;
  element.append(term, amount);
  let lastAmount: number | undefined;
  return {
    element,
    update(balance: CurrencyBalance) {
      if (term.textContent !== balance.label) term.textContent = balance.label;
      if (lastAmount !== balance.amount) {
        lastAmount = balance.amount;
        amount.textContent = balanceFormat.format(balance.amount);
      }
    },
  };
}

function makeWallet(doc: Document, player: 'primary' | 'guest') {
  const element = doc.createElement('section');
  element.className = 'currency-hud__wallet';
  element.dataset.player = player;
  const header = doc.createElement('div'), ownerHeading = doc.createElement('span');
  header.className = 'currency-hud__header';
  ownerHeading.className = 'currency-hud__owner';
  header.append(ownerHeading);
  element.append(header);
  const cells = new Map<CurrencyId, ReturnType<typeof makeBalance>>();
  const group = (parent: HTMLElement, title: string, balances: Partial<Record<CurrencyId, string>>) => {
    const section = doc.createElement('div'), list = doc.createElement('dl');
    section.className = 'currency-hud__line';
    if (title) {
      const heading = doc.createElement('span');
      heading.className = 'currency-hud__owner';
      heading.textContent = title;
      section.append(heading);
    }
    for (const [id, label] of Object.entries(balances) as [CurrencyId, string][]) {
      const cell = makeBalance(doc, id, label);
      cells.set(id, cell);
      list.append(cell.element);
    }
    section.append(list);
    parent.append(section);
    return section;
  };
  const savedValor = { [SAVED_VALOR.id]: SAVED_VALOR.label };
  const valor = group(header, '', { valor: 'Run Valor', ...savedValor });
  const runCell = cells.get('valor'), savedCell = cells.get(SAVED_VALOR.id)!;
  const character = group(element, '', CHARACTER_BALANCES);
  const account = group(element, 'Profile', PROFILE_BALANCES);

  return {
    element,
    update(wallet: CurrencyWallet | undefined, split: boolean, run?: CurrencyBalance) {
      valor.hidden = !run && !wallet?.savedValor;
      if (runCell) runCell.element.hidden = !run;
      if (run) runCell?.update(run);
      savedCell.element.hidden = !wallet?.savedValor;
      if (wallet?.savedValor) savedCell.update(wallet.savedValor);
      ownerHeading.hidden = character.hidden = account.hidden = !wallet;
      element.hidden = !wallet && !run;
      if (!wallet) return;
      const owner = `${split ? player === 'guest' ? 'P2 · ' : 'P1 · ' : ''}${wallet.name}`;
      if (ownerHeading.textContent !== owner) {
        ownerHeading.textContent = owner;
        element.setAttribute('aria-label', `${owner} balances`);
      }
      for (const balance of wallet.character) cells.get(balance.id)?.update(balance);
      for (const balance of wallet.profile) cells.get(balance.id)?.update(balance);
    },
  };
}

/** Read-only, live display. A missing guest never falls back to the host's balances. */
export function createCurrencyHud(parent: HTMLElement) {
  const doc = parent.ownerDocument, element = doc.createElement('aside');
  element.className = 'currency-hud';
  element.setAttribute('aria-label', 'Currency balances');
  element.hidden = true;
  const primary = makeWallet(doc, 'primary'), guest = makeWallet(doc, 'guest');
  element.append(primary.element);
  parent.append(element);
  return {
    update(state?: CurrencyHudState) {
      element.hidden = !state;
      if (!state) return;
      if (element.dataset.mode !== state.mode) element.dataset.mode = state.mode;
      const split = !!state.split;
      if (element.dataset.split !== String(split)) element.dataset.split = String(split);
      const balances = currencyHudBalances(state);
      primary.update(balances.primary, split, balances.run);
      if (balances.guest) {
        guest.update(balances.guest, split, balances.guestRun);
        if (guest.element.parentElement !== element) element.append(guest.element);
      } else guest.element.remove();
    },
    walletBounds() {
      return [primary.element, guest.element].filter(wallet => wallet.parentElement === element && !element.hidden && !wallet.hidden)
        .map(wallet => wallet.getBoundingClientRect()).filter(rect => rect.width > 0 && rect.height > 0);
    },
    close() { element.remove(); },
  };
}
