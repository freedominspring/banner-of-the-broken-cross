// M2 economy: Copy Hall Exchange (vendors, demand, buyback cap, daily soft cap, Drift-Market), run banking, skins.
import { describe, it, expect } from 'vitest';
import { Rng } from '../src/engine/math';
import { newProfile } from '../src/game/meta/save';
import { rollItem, RARITY_ORDER } from '../src/game/meta/loot';
import { sellItem, sellPrice, price, vendorStock, buyItem, listItem, marketTick, hubTime, DAILY_CAP, vendorMaxRarity, canSell } from '../src/game/meta/market';
import { bankRun } from '../src/game/meta/rewards';
import { auctionQuote } from '../src/game/meta/market';
import { sellCharacterItem, characterSaleValue, exchangeSilver } from '../src/game/meta/character-inventory';
import { grantCharacterXp } from '../src/game/meta/progression';
import { recolorPixels, SKINS, skinUnlocked } from '../src/game/meta/skins';
const prof = (rank = 5) => { const p = newProfile(); p.rank = rank; return p; };
describe('Copy Hall Exchange', () => {
  it('protects Mythic equipment from both vendors and sells it at a positive auction price', () => {
    const p = prof(40), item = rollItem(new Rng(44), 50, { rank: 40, exactRarity: 'mythic' });
    p.silver = 100000; item.owner = 'christian'; p.stash.push(item);
    expect(sellPrice(p, item)).toBe(0); expect(sellItem(p, item.uid)).toBe(0);
    expect(characterSaleValue(p, 'christian', item)).toBe(0);
    expect(sellCharacterItem(p, 'christian', item.uid, true)).toBe(false);
    for (const ask of [0, 0.1, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) expect(listItem(p, item.uid, ask)).toBe(false);
    expect(p.stash).toEqual([item]); expect(p.silver).toBe(100000);
    const { ask, fee, payout } = auctionQuote(p, item);
    expect(ask).toBeGreaterThan(1); expect(listItem(p, item.uid, ask)).toBe(true);
    expect(p.silver).toBe(100000 - fee);
    for (let i = 0; i < 500 && p.market.listings.length; ++i) if (marketTick(p).sold.length) break;
    expect(p.silver).toBe(100000 - fee + payout);
  });
  it('rejects an exchange that would round away Gold', () => {
    const p = prof(); p.heroes.christian.silver = 45; p.silver = Number.MAX_SAFE_INTEGER;
    expect(exchangeSilver(p, 'christian', 10)).toBe(false);
    expect(p.heroes.christian.silver).toBe(45); expect(p.silver).toBe(Number.MAX_SAFE_INTEGER);
  });
  it('vendors buy at price and pay 25% (35% at Rank 30); selling gluts demand, ticks recover it', () => {
    const p = prof(5); const it = rollItem(new Rng(1), 20, { min: 'rare', slot: 'body' }); p.stash.push(it);
    const full = price(p, it); expect(sellPrice(p, it)).toBe(Math.round(full * 0.25)); const p30 = prof(30); expect(sellPrice(p30, it)).toBe(Math.round(price(p30, it) * 0.35));
    const got = sellItem(p, it.uid); expect(got).toBeGreaterThan(0); expect(p.stash.length).toBe(0); expect(p.market.demand.body).toBeCloseTo(0.97);
    marketTick(p); expect(p.market.demand.body).toBeCloseTo(0.99); marketTick(p); expect(p.market.demand.body).toBeCloseTo(1);
    expect(canSell(prof(4))).toBe(false);
  });
  it('halves Common/Uncommon buyback after 50 sales a day', () => {
    const p = prof(5); const now = Date.UTC(2026, 9, 4); for (let i = 0; i < DAILY_CAP; i++) { const it = rollItem(new Rng(i + 10), 5); it.rarity = 'common'; it.affixes = []; p.stash.push(it); sellItem(p, it.uid, now); }
    const c = rollItem(new Rng(999), 5); c.rarity = 'common'; c.affixes = []; p.market.demand = {}; const full = Math.round(price(p, c) * 0.25); expect(sellPrice(p, c, now)).toBe(Math.max(1, Math.round(price(p, c) * 0.25 * 0.5))); expect(full).toBeGreaterThan(0);
  });
  it('vendor stock respects the marketplace tier and buying spends Silver', () => {
    const p = prof(5); const s = vendorStock(p); expect(s.length).toBeGreaterThan(8); for (const it of s) expect(RARITY_ORDER.indexOf(it.rarity)).toBeLessThanOrEqual(RARITY_ORDER.indexOf(vendorMaxRarity(5)));
    p.silver = 1e6; const it = s[0]; expect(buyItem(p, it.uid)).toBe(true); expect(p.stash).toContain(it); expect(p.silver).toBeLessThan(1e6);
  });
  it('Drift-Market: listing fee now, bids over ticks, 10% tax on sale; gated at Rank 10', () => {
    const p = prof(9); const it = rollItem(new Rng(4), 20, { min: 'rare' }); p.stash.push(it); expect(listItem(p, it.uid, 10)).toBe(false);
    p.rank = 10; const s0 = p.silver; expect(listItem(p, it.uid, 10)).toBe(true); expect(p.silver).toBe(s0 - 1);
    let sold = 0; for (let i = 0; i < 6 && !sold; i++) sold = marketTick(p).sold.length; expect(sold).toBe(1); expect(p.silver).toBe(s0 - 1 + 9);
    expect(hubTime(p, 1250)).toBe(2);
  });
});
describe('banking a run', () => {
  it('awards XP, rank-ups, Mastery Marks, Silver, the Pack and Battle-Dust', () => {
    const p = newProfile(); const pack = [rollItem(new Rng(1), 25)]; const b = bankRun(p, { hero: 'natalie', rounds: 10, kills: 120, extracted: true, difficulty: 'warden', bestCombo: 22, pack, salvaged: 2 });
    expect(b.xp).toBeGreaterThan(3000); expect(b.rankUps).toBeGreaterThanOrEqual(2); expect(p.rank).toBe(1 + b.rankUps); expect(p.heroes.natalie.marks).toBe(1 + b.masteryUps); expect(p.stash).toContain(pack[0]); expect(p.dust).toBe(16);
    expect(p.stats.extractions).toBe(1); expect(p.stats.bestCombo).toBe(22); expect(p.market.tick).toBe(1);
  });
  it('lets the played hero reach deeper Mastery independent of account rank', () => {
    const p = newProfile();
    grantCharacterXp(p, 'wayward', 40_000);
    expect(p.heroes.wayward.level).toBeGreaterThan(5 + Math.floor(p.rank / 2));
    expect(p.heroes.natalie.level).toBe(1);
  });
});
describe('skins', () => {
  it('recolours only costume hues and unlocks by Mastery', () => {
    const px = new Uint8ClampedArray([200, 40, 40, 255, 230, 190, 160, 255, 10, 10, 10, 255]); // red coat, skin tone, outline
    recolorPixels(px, [{ from: [345, 20], hue: 215, sat: 1, light: 1 }]); expect(px[2]).toBeGreaterThan(px[0]); expect([px[4], px[5], px[6]]).toEqual([230, 190, 160]); expect([px[8], px[9], px[10]]).toEqual([10, 10, 10]);
    expect(SKINS.filter(s => s.hero === 'christian').length).toBe(4); expect(skinUnlocked(SKINS[0], 4, [])).toBe(false); expect(skinUnlocked(SKINS[0], 5, [])).toBe(true);
  });
});
