import type { HeroId } from './data/heroes';
import { sanitizeCarriedWeapon } from './meta/carried-weapons';
import type { Item } from './meta/loot';

export interface HordeReceiptOwner {
  profileId: string;
  hero: HeroId;
  role: 'P1' | 'P2' | 'Companion';
}
export interface HordeReceiptCurrencies {
  silver: number;
  gold: number;
  dust: number;
  glass: number;
  marks: number;
  attributePoints: number;
}
export interface HordeBankedWeapon {
  uid: string;
  weaponId: string;
  name: string;
  tier: number;
}
export interface HordeBankedGold {
  newRecords?: number;
  difficulty?: number;
  pilgrimage?: number;
  market?: number;
}
export interface HordeWaveIncome {
  wave: number;
  started: boolean;
  cleared: boolean;
  /** Gross party Valor after active reward modifiers. Does not bank. */
  valor: number;
  currencies: { owner: HordeReceiptOwner; amounts: HordeReceiptCurrencies }[];
}
export interface HordeSettlement {
  owner: HordeReceiptOwner;
  currencies: HordeReceiptCurrencies;
  goldBreakdown: HordeBankedGold;
  weapons: HordeBankedWeapon[];
}
export interface HordeRunReceiptView {
  waves: HordeWaveIncome[];
  banked: HordeSettlement[];
}

const blankCurrencies = (): HordeReceiptCurrencies => ({ silver: 0, gold: 0, dust: 0, glass: 0, marks: 0, attributePoints: 0 });
const earnings = (amount: number | undefined) => typeof amount === 'number' && Number.isSafeInteger(amount) && amount > 0 ? amount : 0;
function addCurrencies(target: HordeReceiptCurrencies, amounts: Partial<HordeReceiptCurrencies>) {
  for (const key of Object.keys(target) as (keyof HordeReceiptCurrencies)[]) target[key] += earnings(amounts[key]);
}
const hasIncome = (amounts: Partial<HordeReceiptCurrencies>) => Object.values(amounts).some(n => earnings(n) > 0);
const ownerKey = ({ profileId, hero }: HordeReceiptOwner) => JSON.stringify([profileId, hero]);
type Wave = Omit<HordeWaveIncome, 'currencies'> & {
  currencies: Map<string, HordeWaveIncome['currencies'][number]>;
};

function bankedWeapon(item: Item, owner: HordeReceiptOwner): HordeBankedWeapon | undefined {
  if (item.owner !== owner.hero || item.campaign || item.slot !== 'attunement') return;
  const weapon = sanitizeCarriedWeapon(item.weapon);
  if (weapon) return { uid: item.uid, weaponId: weapon.id, name: item.name, tier: weapon.tier };
}

/** Run-local display data. Only committed gameplay transactions should call these methods. */
export class HordeRunReceipt {
  private waves = new Map<number, Wave>();
  private settlements = new Map<string, HordeSettlement>();
  private archived = new Map<string, Map<string, HordeBankedWeapon>>();

  private wave(number: number) {
    let row = this.waves.get(number);
    if (!row) {
      row = { wave: number, started: false, cleared: false, valor: 0, currencies: new Map() };
      this.waves.set(number, row);
    }
    return row;
  }

  startWave(wave: number) {
    if (Number.isSafeInteger(wave) && wave > 0) this.wave(wave).started = true;
  }

  finishWave(wave: number) {
    if (Number.isSafeInteger(wave) && wave > 0) {
      const row = this.wave(wave);
      row.started = row.cleared = true;
    }
  }

  earnValor(wave: number, amount: number) {
    const value = earnings(amount);
    if (Number.isSafeInteger(wave) && wave >= 0 && value) this.wave(wave).valor += value;
  }

  /** Typically enemy or sale Silver and salvage material paid during play. */
  earn(wave: number, owner: HordeReceiptOwner, amounts: Partial<HordeReceiptCurrencies>) {
    if (!Number.isSafeInteger(wave) || wave < 0 || !hasIncome(amounts)) return;
    const rows = this.wave(wave).currencies, key = ownerKey(owner);
    let row = rows.get(key);
    if (!row) {
      row = { owner: { ...owner }, amounts: blankCurrencies() };
      rows.set(key, row);
    }
    addCurrencies(row.amounts, amounts);
  }

  /** A withdrawn weapon no longer belongs to the manual deposits left in the Archive. */
  archiveWeaponTransfer(owner: HordeReceiptOwner, item: Item, direction: 'withdraw' | 'deposit') {
    const key = ownerKey(owner), existing = this.archived.get(key);
    if (direction === 'withdraw') {
      existing?.delete(item.uid);
      return;
    }
    const weapon = bankedWeapon(item, owner);
    if (!weapon) return;
    if (existing) existing.set(item.uid, weapon);
    else this.archived.set(key, new Map([[item.uid, weapon]]));
  }

  /** Record the settlement once per owner. Run record Gold has no per-wave wallet credit. */
  bank(owner: HordeReceiptOwner, currency: Partial<HordeReceiptCurrencies>, deposited: readonly Item[] = [], goldBreakdown: HordeBankedGold = {}) {
    const key = ownerKey(owner);
    if (this.settlements.has(key)) return;
    const weapons = new Map(this.archived.get(key));
    for (const item of deposited) {
      const weapon = bankedWeapon(item, owner);
      if (weapon) weapons.set(weapon.uid, weapon);
    }
    const currencies = blankCurrencies();
    addCurrencies(currencies, currency);
    this.settlements.set(key, { owner: { ...owner }, currencies, goldBreakdown: { ...goldBreakdown }, weapons: [...weapons.values()] });
  }

  snapshot(): HordeRunReceiptView {
    const waves = [...this.waves.values()].sort((a, b) => a.wave - b.wave).map(({ currencies, ...row }) => ({
      ...row, currencies: [...currencies.values()].map(({ owner, amounts }) => ({ owner: { ...owner }, amounts: { ...amounts } })),
    }));
    const banked = [...this.settlements.values()].map(({ owner, currencies, goldBreakdown, weapons }) => ({
      owner: { ...owner }, currencies: { ...currencies }, goldBreakdown: { ...goldBreakdown }, weapons: weapons.map(weapon => ({ ...weapon })),
    }));
    return { waves, banked };
  }
}
