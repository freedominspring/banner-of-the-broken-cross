import { describe, expect, it } from 'vitest';
import { HordeRunReceipt, type HordeReceiptOwner } from '../src/game/horde-run-receipt';
import { createWeaponItem } from '../src/game/meta/carried-weapons';
import type { Item } from '../src/game/meta/loot';

const primary: HordeReceiptOwner = { profileId: 'host-profile', hero: 'christian', role: 'P1' };
const guest: HordeReceiptOwner = { profileId: 'guest-profile', hero: 'christian', role: 'P2' };
const companion: HordeReceiptOwner = { profileId: 'host-profile', hero: 'natalie', role: 'Companion' };

describe('Horde run receipt', () => {
  it('keeps exact earned party Valor and separate hero purses for cleared and partial waves', () => {
    const receipt = new HordeRunReceipt();
    receipt.earnValor(0, 20);
    receipt.startWave(1);
    receipt.earnValor(1, 152);
    receipt.earn(1, primary, { silver: 9 });
    receipt.earn(1, companion, { silver: 7 });
    receipt.earnValor(1, -50);
    receipt.finishWave(1);
    receipt.earnValor(1, 100);
    receipt.startWave(2);
    receipt.startWave(2);
    receipt.earnValor(2, 77);
    receipt.earn(2, primary, { silver: 11 });
    receipt.earn(2, guest, { silver: 6, dust: 8, glass: 1 });
    receipt.earn(2, guest, { silver: 4 });
    receipt.earn(2, guest, { silver: -50, gold: NaN });
    const { waves } = receipt.snapshot();
    expect(waves.map(({ wave, started, cleared, valor }) => [wave, started, cleared, valor])).toEqual([
      [0, false, false, 20], [1, true, true, 252], [2, true, false, 77],
    ]);
    expect(waves[1].currencies).toMatchObject([
      { owner: primary, amounts: { silver: 9 } }, { owner: companion, amounts: { silver: 7 } },
    ]);
    expect(waves[2].currencies).toMatchObject([
      { owner: primary, amounts: { silver: 11 } }, { owner: guest, amounts: { silver: 10, dust: 8, glass: 1, gold: 0 } },
    ]);
    expect(waves[0].currencies).toEqual([]);
  });

  it('uses actual archived weapon entries and records settlement currencies once per owner', () => {
    const receipt = new HordeRunReceipt();
    const deposited = createWeaponItem('service_pistol', guest.hero, { uid: 'actual-gun', tier: 2 })!;
    const duplicate = createWeaponItem('service_pistol', guest.hero, { uid: 'actual-gun', tier: 2 })!;
    const manuallyDeposited = createWeaponItem('axe_haft', guest.hero, { uid: 'actual-axe', tier: 1 })!;
    const withdrawn = createWeaponItem('great_bow', guest.hero, { uid: 'still-carried' })!;
    const wrongOwner = createWeaponItem('service_pistol', 'natalie', { uid: 'different-owner' })!;
    const temporary = createWeaponItem('service_pistol', guest.hero, { uid: 'campaign-kit', campaign: { mission: 1, reward: 'test', essential: false } })!;
    const dummy: Item = { uid: 'not-a-weapon', name: 'A gun-shaped trinket', owner: guest.hero, slot: 'attunement', rarity: 'uncommon', ilvl: 1, affixes: [], level: 0, rerolls: 0 };
    receipt.archiveWeaponTransfer(guest, manuallyDeposited, 'deposit');
    receipt.archiveWeaponTransfer(guest, withdrawn, 'deposit');
    receipt.archiveWeaponTransfer(guest, withdrawn, 'withdraw');
    receipt.earn(4, guest, { silver: 19 });
    receipt.finishWave(4);
    receipt.bank(guest, { silver: 80, gold: 120, marks: 2 }, [deposited, duplicate, wrongOwner, temporary, dummy], { newRecords: 120 });
    receipt.bank(guest, { silver: 80, gold: 120, marks: 2 }, [deposited]);
    receipt.bank(primary, { silver: 100, gold: 110 }, [], { newRecords: 60, market: 50 });
    const result = receipt.snapshot();
    expect(result.waves[0].currencies[0].amounts).toMatchObject({ silver: 19, gold: 0, marks: 0 });
    expect(result.banked).toMatchObject([
      {
        owner: guest, currencies: { silver: 80, gold: 120, marks: 2 }, goldBreakdown: { newRecords: 120 },
        weapons: [{ uid: 'actual-axe', weaponId: 'axe_haft', tier: 1 }, { uid: 'actual-gun', weaponId: 'service_pistol', tier: 2 }],
      },
      { owner: primary, currencies: { silver: 100, gold: 110 }, goldBreakdown: { newRecords: 60, market: 50 }, weapons: [] },
    ]);
  });

  it('keeps a gear-only return and leaves detached snapshots safe to render later', () => {
    const receipt = new HordeRunReceipt();
    receipt.startWave(7);
    receipt.earn(7, guest, { silver: 2 });
    const axe = createWeaponItem('axe_haft', guest.hero, { uid: 'departed-guest-axe', tier: 3 })!;
    receipt.bank(guest, {}, [axe]);
    receipt.bank(primary, {});
    const snapshot = receipt.snapshot();
    snapshot.waves[0].currencies[0].amounts.silver = 999;
    snapshot.banked[0].weapons[0].tier = 0;
    axe.weapon!.tier = 0;
    const latest = receipt.snapshot();
    expect(latest.waves[0].currencies[0].amounts.silver).toBe(2);
    expect(latest.banked[0]).toMatchObject({ owner: guest, weapons: [{ uid: axe.uid, tier: 3 }] });
    expect(latest.banked[1]).toMatchObject({ owner: primary, currencies: { silver: 0, gold: 0 }, weapons: [] });
  });
});
