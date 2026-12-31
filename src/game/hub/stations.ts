// Station menus of the Threshold Archive. Every action edits the profile and saves at once; menus re-render in place.
import { currentPilgrimage, pilgrimageState, canPilgrimage, PILGRIMAGE_RANK, PILGRIMAGE_REWARD } from '../meta/pilgrimage';
import { canCommission, orderCommission, commissionSlots, COMMISSION_FEES, COMMISSION_RANK, COMMISSION_RUNS, COMMISSION_MAX, type CommissionRarity } from '../meta/commissions';
import { MenuPanel, type Item, type Tab } from '../ui/menu';
import type { AudioEngine } from '../../engine/audio';
import { HEROES, HERO_IDS, STARTER_IDS, type HeroId } from '../data/heroes';
import { isFirearm } from '../data/weapons';
import type { Profile } from '../meta/save';
import { openProfileExport } from '../ui/profile-export';
import { hordeFirearmRule } from '../meta/save';
import { openProfileImport } from '../ui/profile-import';
import { hordeRulePrompt, hordeRuleStatus } from '../ui/horde-firearms-choice';
import { RECRUITS, UNLOCKS, wardenXpToNext, masteryXpToNext, masteryCap, masterySkillTiers, forgeMaxLevel, isUnlocked, hordeRewardMultiplier, hordeDifficultyGold } from '../meta/progression';
import { RARITIES, EQUIP_SLOTS, slotOf, affixText, nextGearUpgrade, upgradeMul, upgradeCost, rerollCost, rerollAffix, salvageYield, UNIQUES, type Item as Gear, type EquipSlot } from '../meta/loot';
import { VENDORS, BELT_GOODS, vendorStock, buyItem, sellItem, sellPrice, price, auctionQuote, listItem, cancelListing, canSell, canAuction, buyBelt, unequip, demandOf } from '../meta/market';
import { artIcon, gearIcon, skillIcon, supplyIcon } from '../ui/ability-icons';
import { nodesFor, branchNames, canBuy, ARTS, canBuyArt, respecCost, nodeById } from '../meta/skills';
import { ATTRIBUTE_CHOICES, retrainAttributes } from '../meta/end-level-progression';
import { skinsFor, skinUnlocked } from '../meta/skins';
import { equippedItems, runMods } from '../meta/loadout';
import { MOD_LABEL, type ModKey } from '../meta/mods';
import { Rng } from '../../engine/math';
import { CODEX, codexTitle, codexCategory } from '../codex';
import { activeChallenges, rotate, claim, isComplete, type Challenge } from '../meta/challenges';
import type { StationId } from './archive';
import { careerHordeKills, LB_BOARDS, view as lbView } from '../meta/leaderboard';
import { hordeKillRows } from '../horde-kills';
import { companionSlots, DUO_STRIKES } from '../companions';
import { OMENS, omenTiers, sanitizeOmens, omenMul } from '../meta/omens';
import { campaignSaleWarning, hordeGoods, buyHordeItem, archiveWeaponServices, serviceArchiveWeapon, planHordeCarry, characterItems, modeInventories, archiveBankItems, hordeCarryItems, hordeCarryCapacity, beginHordeRun, withdrawArchiveItem, depositHordeItem, equipCharacterItem, equipCharacterWeapon } from '../meta/character-inventory';
import { itemOwner, ownershipGuide, saveSilverExchange, allSilverButtons, surplusButton } from '../ui/ownership';
import { saveMarketAction } from '../ui/character-transactions';
import { commitMenuTransaction, type MenuSave } from '../ui/menu-save';
import { artShopPreview, gearShopPreview, gearUpgradePreview, archiveWeaponTemperPreview } from '../shop-previews';
export interface StationCtx {
  ui: HTMLElement; audio: AudioEngine; profile: Profile; save: MenuSave; onClose(): void;
  play(hero: HeroId, difficulty: 'pilgrim' | 'warden' | 'vigil' | 'legend', training?: boolean): void;
  profileSlot?(): number | null;
  setMenu?(panel: MenuPanel): void;
  replace(p: Profile, slot: number): void;
}
const gearLabel = (it: Gear) => `${it.name}${it.level ? ` +${it.level}` : ''} · ${RARITIES[it.rarity].name} · ${itemOwner(it)}${it.weapon?.heldSlot !== undefined ? ` · Held ${it.weapon.heldSlot + 1}` : ''}`;
const gearHint = (it: Gear) => [`${it.slot} · ilvl ${it.ilvl}`, ...it.affixes.map(a => affixText(a, it.level)), ...(it.unique ? [UNIQUES.find(u => u.id === it.unique)?.text ?? ''] : [])].join(' · ');
const carryPreview = (items: readonly Gear[]) => {
  const held = items.filter(item => item.weapon?.heldSlot !== undefined);
  const other = items.filter(item => item.weapon?.heldSlot === undefined).slice(0, 4);
  const preview = [...held, ...other].slice(0, 4);
  return preview.map(item => item.name).join(', ') + (items.length > preview.length ? ` + ${items.length - preview.length} more` : '');
};
const rng = () => new Rng((Date.now() & 0xffffff) ^ 0x9e37);
let heroSel: HeroId = 'christian';
/** recruits of the open profile (set by openStation) so hero pickers only list who has joined */
let recruitsSeen: string[] = [];
const heroChoice = (m: () => MenuPanel | null): Item => ({ kind: 'choice', label: 'Hero', get: () => heroSel, set: v => { heroSel = v as HeroId; m()?.refresh(); }, options: HERO_IDS.filter(h => STARTER_IDS.includes(h) || recruitsSeen.includes(h)).map(h => ({ v: h, label: HEROES[h].name })) });
export function openStation(id: StationId, c: StationCtx): MenuPanel {
  const p = c.profile; let m: MenuPanel | null = null; const self = () => m; recruitsSeen = p.recruits;
  modeInventories(p);
  if (!STARTER_IDS.includes(heroSel) && !p.recruits.includes(heroSel)) heroSel = 'christian';
  let pendingRemoval: Gear | undefined;
  // Keep Cancel under the original selection. A held controller button must
  // never confirm the sale or destruction of a Mythic on refresh.
  const guardRemoval = (item: Gear, button: Extract<Item, { kind: 'button' }>): Item[] => {
    const warning = campaignSaleWarning(item) ?? (item.rarity === 'mythic' ? 'Mythic equipment · check before giving up this item.' : '');
    if (!warning) return [button];
    if (pendingRemoval !== item) return [{ ...button, action: () => {
      if (!button.disabled && p.stash.includes(item)) { pendingRemoval = item; m?.refresh(); }
    } }];
    return [
      { kind: 'button', label: `Keep ${item.name}`, hint: warning, action: () => { pendingRemoval = undefined; m?.refresh(); } },
      { ...button, label: `Confirm · ${button.label}`, action: () => {
        if (pendingRemoval !== item || !p.stash.includes(item) || button.disabled) return;
        pendingRemoval = undefined; button.action();
      } },
    ];
  };
  const costPreview = (amount: number, currency: 'profile Gold' | 'Horde Silver' = 'profile Gold') => {
    const balance = currency === 'profile Gold' ? p.silver : p.heroes[heroSel].silver;
    return balance < amount ? `Need ${amount - balance} more ${currency}` : `${currency} · ${balance} → ${balance - amount}`;
  };
  let marketNotice = '';
  const trade = (apply: () => boolean, sound = 'ui.purchase') => () => {
    const result = saveMarketAction(p, heroSel, c.save, apply);
    marketNotice = result === 'failed' ? 'Could not save this trade. Items and balances were restored. Please try again.'
      : result === 'unavailable' ? 'Trade unavailable. Check your balance and the current price.' : '';
    c.audio.play(marketNotice ? 'ui.error' : sound); m?.refresh();
  };
  const act = (fn: () => boolean | void, ok = 'ui.confirm') => () => { const r = fn(); c.audio.play(r === false ? 'ui.back' : ok); c.save(); m?.refresh(); };
  const wallet = () => `Profile Gold ${p.silver.toLocaleString('en-US')} · shared Battle-Dust ${p.dust} · shared Storm Glass ${p.glass}`;
  let exchangeNotice = '';
  const convert = (hero: HeroId, amount: number) => {
    const result = saveSilverExchange(p, hero, amount, c.save);
    exchangeNotice = result === 'saved' ? `${HEROES[hero].name} paid ${amount} Horde Silver. Profile Gold increased to ${p.silver}.`
      : result === 'failed' ? 'Could not save the exchange. Both balances were restored. Please try again.' : 'Exchange unavailable. Nothing was transferred.';
    c.audio.play(result === 'saved' ? 'ui.gold' : 'ui.error');
    m?.refresh();
  };
  const allSilver = allSilverButtons(p, convert, () => m?.refresh());
  const open = (title: string, tabs: Tab[], wide = true, navigateBack?: () => boolean) => {
    m = new MenuPanel(c.ui, { title, id: `station-${id}`, wide, browseRows: id === 'exchange' || id === 'vault' || id === 'kit', sound: s => c.audio.play(s),
      tabs: tabs.map(tab => ({ ...tab, items: () => marketNotice ? [{ kind: 'text', label: 'Trade', body: marketNotice }, ...tab.items()] : tab.items() })),
      onBack: () => {
        if (pendingRemoval) { pendingRemoval = undefined; m?.refresh(); return; }
        if (!navigateBack?.()) { m?.close(); c.onClose(); }
      } });
    return m;
  };
  switch (id) {
    case 'doors': {
      let diff: 'pilgrim' | 'warden' | 'vigil' | 'legend' = 'warden';
      let confirmLaunch: HeroId | undefined;
      let rulePrompt: ReturnType<typeof hordeRulePrompt> | undefined;
      const launch = (hero: HeroId) => { m?.close(); c.play(hero, diff); };
      const chooseRulesAndLaunch = (hero: HeroId) => {
        if (hordeFirearmRule(p)) { launch(hero); return; }
        const redraw = () => m?.setTab(0);
        rulePrompt = hordeRulePrompt(p, () => commitMenuTransaction(c.save), () => launch(hero), () => { rulePrompt = undefined; redraw(); }, redraw, id => c.audio.play(id));
        redraw();
      };
      return open('The Bronze Doors', [{ name: 'Step Through', items: () => {
        if (rulePrompt) return rulePrompt.items();
        if (confirmLaunch) {
          const hero = confirmLaunch, plan = planHordeCarry(p, hero);
          return [
            { kind: 'text', label: `${HEROES[hero].name}’s carry is full`, body: `Taking ${carryPreview(plan.items)}. Left in the Archive: ${plan.leftBehind.map(item => item.name).join(', ') || 'nothing'}. You can return to the Kit Chest to change your loadout.` },
            { kind: 'button', id: 'go-accept-carry', label: 'Start with this carry', action: () => chooseRulesAndLaunch(hero) },
            { kind: 'button', id: 'go-cancel-carry', label: 'Back to the Bronze Doors', action: () => { confirmLaunch = undefined; m?.refresh(); } },
          ];
        }
        return [
        { kind: 'text', label: 'Every run begins in the Library of Barbelo', body: hordeFirearmRule(p) === 'disabled' ? 'Archivist Salome lifts the city-side bar. Watch for the wall upgrades exclusive to No Firearms runs.' : 'Archivist Salome lifts the city-side bar. Standard Horde firearms stay in your Archive until a run has started. Buy one at a rack or withdraw one through Inventory during the run.' },
        hordeRuleStatus(p),
        ...HERO_IDS.filter(h => STARTER_IDS.includes(h) || p.recruits.includes(h)).map((h): Item => {
          const plan = planHordeCarry(p, h);
          return { kind: 'button', id: `go-${h}`, label: `${HEROES[h].name}, ${HEROES[h].title}`, hint: `Mastery ${p.heroes[h].level} · ${p.heroes[h].marks} Marks`,
            detail: `Starts with ${carryPreview(plan.items) || 'signature kit'} · ${plan.available}/${plan.capacity} spaces free${plan.leftBehind.length ? ` · Archive: ${plan.leftBehind.map(item => item.name).join(', ')}` : ''}`,
            action: () => { if (planHordeCarry(p, h).leftBehind.length) { confirmLaunch = h; m?.refresh(); } else chooseRulesAndLaunch(h); } };
        }),
        ...RECRUITS.filter(r => !p.recruits.includes(r.hero)).map((r): Item => ({ kind: 'button', id: `locked-${r.hero}`, label: `🔒 ${r.name}`, hint: p.rank < r.rank ? `Requires Warden Rank ${r.rank}` : `Recruitment Trial: ${r.trial}${r.progress ? ` (${r.progress(p)})` : ''}${r.proxy ? ` · ${r.proxy}` : ''}`, disabled: true, action: () => {} })),
        { kind: 'text', label: 'Arena', body: 'The Library of Barbelo (the eleven zones of the Burned Wing to the Open Stacks)' },
        ...UNLOCKS.filter(u => u.kind === 'arena' && !u.available).map((u): Item => ({ kind: 'button', id: `arena-${u.id}`, label: `🔒 ${u.label}`, hint: `Coming soon · not in this build${p.rank < u.rank ? ` (Warden Rank ${u.rank})` : ''}`, disabled: true, action: () => {} })),
        ...(p.rank >= 16 && !p.recruits.includes('aseel') ? [{ kind: 'choice' as const, label: 'Run', get: () => (p.setPieceNext ?? 'endless'), set: (v: string) => { if (v === 'aseel_ledge') p.setPieceNext = 'aseel_ledge'; else delete p.setPieceNext; c.save(); }, options: [{ v: 'endless', label: 'Endless' }, { v: 'aseel_ledge', label: "Aseel's Last Stand (trial)" }] }] : []),
        ...companionItems(p, () => c.save()),
        { kind: 'choice', label: 'Difficulty', get: () => diff, set: v => { diff = v as typeof diff; }, options: [{ v: 'pilgrim', label: 'Pilgrim' }, { v: 'warden', label: 'Warden' }, ...(isUnlocked('diff_vigil', p.rank) ? [{ v: 'vigil', label: 'Vigil' }] : []), ...(isUnlocked('diff_legend', p.rank) ? [{ v: 'legend', label: 'Legend' }] : [])] },
        { kind: 'text', label: 'Difficulty rewards', body: `Run XP and banked Horde Silver ×${hordeRewardMultiplier(diff)} · floor XP and new-record rewards ×${Math.max(1, hordeRewardMultiplier(diff))}${hordeDifficultyGold(diff, 1) ? ` · +${hordeDifficultyGold(diff, 1)} profile Gold per wave cleared` : ''}` },
        { kind: 'text', label: 'Omens', body: omenTiers(p.rank) ? `${sanitizeOmens(p.omens, p.rank).length ? sanitizeOmens(p.omens, p.rank).map(id => OMENS.find(o => o.id === id)!.name).join(' · ') : 'None taken'} · rewards ×${omenMul(sanitizeOmens(p.omens, p.rank)).toFixed(2)} (see the Omens tab)` : 'Omens open at Warden Rank 15.' },
      ]; } }, { name: 'Omens', items: () => omenItems(p, () => c.save()) }], false, () => {
        if (!rulePrompt) return false;
        rulePrompt.back(); return true;
      });
    }
    case 'kit': return open('Kit Chest', [
      { name: 'Loadout', items: () => [heroChoice(self), ...EQUIP_SLOTS.map((s): Item => { const uid = p.equipped[heroSel][s]; const it = [...archiveBankItems(p, heroSel), ...hordeCarryItems(p, heroSel)].find(x => x.uid === uid);
        return { kind: 'button', label: `${s}: ${it ? gearLabel(it) : '(empty)'}`, hint: it ? gearHint(it) : 'Press to cycle what fits', action: act(() => cycleEquip(p, heroSel, s)) }; }),
        { kind: 'text', label: 'Run bonuses', body: modSummary(p, heroSel) }] },
      { name: 'Stash', items: () => [heroChoice(self), { kind: 'text', label: `${archiveBankItems(p, heroSel).length} stored items · unlimited Archive bank`, body: `${wallet()}. This character’s bank plus unclaimed legacy storage. Withdrawing claims one item for this character. Campaign equipment stays in Campaign. Firearms return to the bank when a new Horde run starts.` },
        ...archiveBankItems(p, heroSel).map((it): Item => {
          const reason = it.weapon && isFirearm(it.weapon.id)
            ? hordeFirearmRule(p) === 'disabled' ? 'Firearms are disabled for this profile.' : 'Withdraw during a Standard Horde run. Firearms stay banked at spawn.'
            : it.hero && it.hero !== heroSel ? `Attuned to ${HEROES[it.hero]?.name ?? it.hero}.`
            : hordeCarryItems(p, heroSel).length >= hordeCarryCapacity(p, heroSel) ? 'Carry full. Deposit an item first.' : undefined;
          return { kind: 'button', id: `withdraw-${it.uid}`, icon: gearIcon(it), label: `Withdraw · ${gearLabel(it)}`, hint: reason ?? `${gearHint(it)} · Horde carry ${hordeCarryItems(p, heroSel).length}/${hordeCarryCapacity(p, heroSel)}`, disabled: !!reason,
            action: act(() => {
              if (reason) return false;
              if (!modeInventories(p).horde[heroSel]) beginHordeRun(p, heroSel, { withdraw: [] });
              return withdrawArchiveItem(p, heroSel, it.uid).ok;
            }) };
        }),
        ...(!archiveBankItems(p, heroSel).length ? [{ kind: 'text' as const, label: 'The bank is empty', body: 'All carried equipment comes home on death, extraction or exit. No carry overflow is destroyed.' }] : []),
      ] },
      { name: 'Horde carry', items: () => [heroChoice(self), { kind: 'text', label: `${hordeCarryItems(p, heroSel).length} / ${hordeCarryCapacity(p, heroSel)} carried items`, body: 'Equipped items count toward capacity. Deposit items to make space. These items leave the bank while carried and all return exactly once when the run ends.' },
        ...hordeCarryItems(p, heroSel).flatMap((it): Item[] => [
          ...(it.weapon ? ([0, 1] as const).map((slot): Item => {
            const reason = isFirearm(it.weapon!.id) ? 'Firearms stay banked until a Standard Horde run begins.'
              : it.weapon!.durability <= 0 ? 'Deposit and repair this weapon first.'
              : it.hero && it.hero !== heroSel ? `Attuned to ${HEROES[it.hero]?.name ?? it.hero}.` : undefined;
            return { kind: 'button', id: `carry-hold-${it.uid}-${slot}`, label: `Hold in slot ${slot + 1} · ${gearLabel(it)}`,
              hint: reason, disabled: !!reason || it.weapon!.heldSlot === slot,
              action: act(() => !reason && equipCharacterWeapon(p, heroSel, it.uid, slot, { mode: 'horde' })) };
          }) : [{ kind: 'button' as const, id: `carry-equip-${it.uid}`, label: `Equip · ${gearLabel(it)}`, hint: gearHint(it), disabled: !!it.hero && it.hero !== heroSel, action: act(() => equipCharacterItem(p, heroSel, it, undefined, { mode: 'horde' })) }]),
          { kind: 'button', id: `deposit-${it.uid}`, label: `Deposit · ${gearLabel(it)}`, hint: 'Return this item to its Archive bank; equipped items are unequipped', action: act(() => depositHordeItem(p, heroSel, it.uid).ok) },
        ]),
      ] },
      { name: 'Character purses', items: () => [
        { kind: 'text', label: wallet(), body: 'One-way exchange: 1 Horde Silver = 1 profile Gold, no fee. Campaign Silver is separate and cannot be exchanged or funded from Gold. Each button spends only the named character’s Horde / Archive purse.' },
        ...(exchangeNotice ? [{ kind: 'text' as const, label: 'Exchange receipt', body: exchangeNotice }] : []),
        ...HERO_IDS.map(h => surplusButton(p, h, convert, true)),
        ...HERO_IDS.flatMap(h => allSilver(h, true)),
        ...ownershipGuide(),
      ] },
      { name: 'Belt', items: () => [{ kind: 'text', label: 'Carried into the next run', body: BELT_GOODS.map(g => `${g.name}: ${p.belt[g.id] ?? 0}`).join('\n') + "\nBuy more at the Farmers' Stalls in the Copy Hall." }] },
    ]);
    case 'salome': {
      let importError = '';
      const openImport = () => {
        const slot = c.profileSlot?.();
        if (slot == null) {
          importError = 'This profile has no unique save slot. Load or start a save from the title, then try again.';
          m?.refresh();
          return;
        }
        const finish = () => {
          const panel = openStation('salome', c);
          panel.setTab(3);
          c.setMenu?.(panel);
        };
        const panel = openProfileImport(c.ui, slot, q => c.replace(q, slot), finish, id => c.audio.play(id));
        c.setMenu?.(panel);
      };
      return open("Archivist Salome's Desk", [
        { name: 'Records', items: () => [{ kind: 'text', label: `Warden Rank ${p.rank}`, body: `${p.xp.toLocaleString('en-US')} / ${wardenXpToNext(p.rank).toLocaleString('en-US')} XP to Rank ${p.rank + 1}\nMastery cap ${masteryCap(p.rank)}\n${HERO_IDS.filter(h => STARTER_IDS.includes(h) || p.recruits.includes(h)).map(h => `${HEROES[h].name}: Mastery ${p.heroes[h].level} (${p.heroes[h].xp}/${masteryXpToNext(p.heroes[h].level)}), ${p.heroes[h].marks} Marks`).join('\n')}` },
          { kind: 'text', label: 'The ledger of runs', body: `Runs ${p.stats.runs} · Extractions ${p.stats.extractions} · Best round ${p.stats.bestRound} · Kills ${p.stats.kills.toLocaleString('en-US')} · Best combo ${p.stats.bestCombo}\n${wallet()}` }] },
        { name: 'Codex', items: () => { const known = new Set(p.codex); const es = CODEX.filter(e => known.has(e.id));
          return [{ kind: 'text', label: `The Codex · ${es.length} of ${CODEX.length} recorded`, body: 'Salome copies every entry you bring back from the Library.' },
            ...(['enemy', 'boss', 'location', 'feature', 'door'] as const).flatMap((cat): Item[] => { const xs = es.filter(e => codexCategory(e.id) === cat); return xs.length ? [{ kind: 'text', label: `${cat[0].toUpperCase()}${cat.slice(1)}s (${xs.length}/${CODEX.filter(e => codexCategory(e.id) === cat).length})`, body: xs.map(e => `${codexTitle(e.id)}: ${e.text}`).join('\n\n') }] : []; })]; } },
        { name: 'Unlocks', items: () => UNLOCKS.map((u): Item => ({ kind: 'text', label: `${p.rank >= u.rank ? '✓' : '·'} Rank ${u.rank}: ${u.label}`, body: u.available ? undefined : u.kind === 'arena' ? 'Coming soon: this arena is not in this build' : 'Not in this build yet' })) },
        { name: 'Profile', items: () => [
          { kind: 'button', id: 'profile-export', label: 'Export profile code', hint: 'Copy the complete code or save a text file', action: () => {
            const finish = () => { const panel = openStation('salome', c); panel.setTab(3); c.setMenu?.(panel); };
            const panel = openProfileExport(c.ui, p, finish, id => c.audio.play(id));
            c.setMenu?.(panel);
          } },
          { kind: 'button', id: 'profile-import', label: 'Import profile code', hint: 'Review before replacing this save slot', action: openImport },
          ...(importError ? [{ kind: 'text' as const, label: 'Import unavailable', body: importError }] : []),
        ] },
      ]);
    }
    case 'board': { rotate(p.challenges); c.save();
      const row = (ch: Challenge): Item => { const v = p.challenges.progress[ch.id] ?? 0; const done = isComplete(p.challenges, ch); const got = p.challenges.claimed.includes(ch.id);
        if (ch.signatureFeat) return { kind: 'text', label: `${ch.label} · ${Math.min(v, ch.goal)}/${ch.goal}`, body: done ? 'Specializations unlocked in Combat Moves.' : 'Completing this feat unlocks two choices in Combat Moves.' };
        return { kind: 'button', id: `ch-${ch.id}`, label: `${got ? '✓ ' : done ? '★ ' : ''}${ch.label} — ${Math.min(v, ch.goal)}/${ch.goal}`, hint: got ? 'Claimed' : `${ch.silver} Gold · ${ch.xp} XP${done ? ' · press to claim' : ''}`, disabled: !done || got, action: act(() => claim(p, ch.id), 'ui.purchase') }; };
      const act2 = activeChallenges(p.challenges);
      return open("Parliament's Notice Board", [
      { name: 'Daily', items: () => [{ kind: 'text', label: `Posted for ${p.challenges.day}`, body: 'Three a day, the same for every Warden. Progress counts from the runs you bank.' }, ...act2.filter(x => x.kind === 'daily').map(row)] },
      { name: 'Parliament Contracts', items: () => [{ kind: 'text', label: `Week ${p.challenges.week}`, body: 'Larger goals; they come down when the week turns.' }, ...act2.filter(x => x.kind === 'weekly').map(row)] },
      { name: 'Hero Tracks', items: () => act2.filter(x => x.kind === 'hero').map(row) },
      { name: 'Notices', items: () => [
      { kind: 'text', label: 'Standing challenges', body: [['Survive round 10', p.stats.bestRound >= 10], ['Extract through the Bronze Doors', p.stats.extractions > 0], ['A 25-hit combo', p.stats.bestCombo >= 25], ['500 kills across all runs', p.stats.kills >= 500]].map(([t, d]) => `${d ? '✓' : '·'} ${t}`).join('\n') },
    ] },
      { name: 'Weekly Pilgrimage', items: () => { const pg = currentPilgrimage(); const st = pilgrimageState(p, pg.week);
        if (!canPilgrimage(p)) return [{ kind: 'text', label: 'Weekly Pilgrimage', body: `Posted at Warden Rank ${PILGRIMAGE_RANK}: one seeded run a week, fixed Omens, the same road for every Warden.` }];
        return [{ kind: 'text', label: `${pg.name} · week ${pg.week}`, body: `Seed ${pg.seed} · Vigil · Omens: ${pg.omens.map(id => OMENS.find(o => o.id === id)!.name).join(' and ')} (rewards ×${omenMul(pg.omens).toFixed(2)}).\nContract: reach round ${pg.goal}${st.rewarded ? ' ✓ fulfilled' : ` for ${PILGRIMAGE_REWARD.silver} Gold and ${PILGRIMAGE_REWARD.xp} XP`}.\nThis week: best round ${st.best} · ${st.attempts} attempt${st.attempts === 1 ? '' : 's'}.` },
          ...HERO_IDS.filter(h => STARTER_IDS.includes(h) || p.recruits.includes(h)).map((h): Item => ({ kind: 'button', id: `pilgrim-${h}`, label: `Walk the Pilgrimage as ${HEROES[h].name}`, hint: 'Through the Bronze Doors with this week’s seed and Omens (your companions come too)', action: () => { p.pilgrimNext = pg.week; c.save(); m?.close(); c.play(h, pg.difficulty); } }))]; } },
    ]); }
    case 'wardrobe': return open("The Tailor's Alcove", [{ name: 'Skins', items: () => [heroChoice(self),
      { kind: 'button', label: `${p.heroes[heroSel].skin === 'default' ? '● ' : ''}Default`, action: act(() => { p.heroes[heroSel].skin = 'default'; }) },
      ...skinsFor(heroSel).map((s): Item => { const ok = skinUnlocked(s, p.heroes[heroSel].level, p.skins); return { kind: 'button', label: `${p.heroes[heroSel].skin === s.id ? '● ' : ''}${s.name}`, hint: ok ? 'Palette of the locked sprite' : `Earned at ${s.source}`, disabled: !ok, action: act(() => { p.heroes[heroSel].skin = s.id; }) }; })] }], false);
    case 'exchange': return open('The Copy Hall Exchange', [
      { name: 'Vendors', items: () => [heroChoice(self), { kind: 'text', label: wallet(), body: `Purchases go to ${HEROES[heroSel].name}’s Archive bank.` }, ...VENDORS.filter(v => v.slots.length).map((v): Item => ({ kind: 'text', label: v.name, body: v.blurb })),
        ...vendorStock(p).map((it): Item => {
          const preview = !it.hero || it.hero === heroSel ? gearShopPreview(p, heroSel, it) : '';
          const amount = price(p, it);
          return { kind: 'button', label: `${it.name} · ${RARITIES[it.rarity].name} — ${amount} Gold`,
            hint: gearHint(it), detail: `${costPreview(amount)} · ${HEROES[heroSel].name} · ${preview || gearHint(it)}`,
            disabled: p.silver < amount, action: trade(() => buyItem(p, it.uid, heroSel)) };
        })] },
      { name: 'Character Supplies', items: () => [heroChoice(self), { kind: 'text', label: `${HEROES[heroSel].name} · ${p.heroes[heroSel].silver} Horde Silver`, body: 'Personal equipment goes into this hero’s Archive bank. See Kayfa for weapon upkeep.' },
        ...hordeGoods(heroSel).map((good): Item => ({ kind: 'button', id: `horde-supply-${good.id}`, label: `${good.name} — ${good.price} Silver`, detail: `${costPreview(good.price, 'Horde Silver')} · ${gearShopPreview(p, heroSel, good) || good.affixes.map(a => affixText(a)).join(' · ')}`, disabled: p.heroes[heroSel].silver < good.price, action: trade(() => buyHordeItem(p, heroSel, good.id, { mode: 'archive' })) }))] },
      { name: 'Sell', items: () => !canSell(p) ? [{ kind: 'text', label: 'Vendors buy only, for now', body: 'Selling opens at Warden Rank 5 (Marketplace Tier 1).' }] : [{ kind: 'text', label: wallet(), body: 'Archive sales pay this Player Profile in Gold, even when the item belongs to a character. The named owner loses the item; no character Silver is awarded. Vendors pay 25% of price (35% at Rank 30). Each sale lowers demand for that slot; it recovers with every market tick.' },
        ...p.stash.map((it): Item => it.rarity === 'mythic'
          ? { kind: 'button', icon: gearIcon(it), label: `${gearLabel(it)} — Mythic · auction only`, disabled: true, hint: 'List at the Drift-Market from Rank 10.', action: () => {} }
          : { kind: 'button', icon: gearIcon(it), label: `${gearLabel(it)} — ${sellPrice(p, it)} Gold`, hint: `${gearHint(it)} · demand ×${demandOf(p, it.slot).toFixed(2)}`, action: trade(() => sellItem(p, it.uid, Date.now(), true) > 0, 'ui.gold') })] },
      { name: 'Drift-Market', items: () => !canAuction(p) ? [{ kind: 'text', label: 'The Drift-Market board', body: 'Auctions open at Warden Rank 10. Listing fee 5%, sale tax 10%; NPC traders bid after a run with a cleared wave or at least five kills, or every ten minutes in the Archive.' }] : [
        { kind: 'text', label: wallet(), body: 'Pay 5% now to list. A 10% tax applies when the item sells. Cancelling returns the item and forfeits the fee.' },
        ...p.market.listings.map((l): Item => ({ kind: 'button', label: `${l.sold !== undefined ? 'SOLD' : 'Cancel listing'} · ${gearLabel(l.item)} — ${l.ask} Gold`, hint: l.bids.length ? `Bids · ${l.bids.join(', ')}` : 'No bids yet', disabled: l.sold !== undefined, action: trade(() => cancelListing(p, l.item.uid), 'ui.confirm') })),
        ...p.stash.flatMap(it => {
          const { ask, fee, payout } = auctionQuote(p, it);
          return guardRemoval(it, {
            kind: 'button', icon: gearIcon(it), label: `List ${gearLabel(it)} at ${ask} Gold`,
            detail: `${p.silver < fee ? 'Need ' + (fee - p.silver) + ' more Gold. ' : ''}Fee now · ${fee} Gold. Receive ${payout} Gold if sold after tax.`,
            hint: gearHint(it), disabled: p.silver < fee,
            action: trade(() => listItem(p, it.uid, ask, true)),
          });
        })] },
      { name: 'Commissions', items: () => {
        const orders = p.commissions ?? [];
        const out: Item[] = [heroChoice(self), { kind: 'text', label: wallet(), body: `Rare orders open at Rank ${COMMISSION_RANK.rare}. Clear at least two waves or fulfill a Tower contract in ${COMMISSION_RUNS} runs with the chosen hero. Up to ${COMMISSION_MAX} orders at a time.` },
          ...orders.map((order): Item => ({ kind: 'text', label: `On order: ${order.rarity} ${order.slot}`, body: `${order.hero ? HEROES[order.hero]?.name ?? order.hero : 'Any hero'} · ${order.runsLeft} qualifying runs remaining` }))];
        for (const rarity of Object.keys(COMMISSION_FEES) as CommissionRarity[]) for (const slot of commissionSlots(rarity)) {
          const fee = COMMISSION_FEES[rarity], unlocked = canCommission(p, rarity);
          out.push({ kind: 'button', id: `comm-${rarity}-${slot}`, label: `Commission ${rarity} ${slot} — ${fee} Gold`,
            detail: !unlocked ? `Opens at Warden Rank ${COMMISSION_RANK[rarity]}` : orders.length >= COMMISSION_MAX ? 'Finish a commission first.' : `${costPreview(fee)} · Delivered to ${HEROES[heroSel].name}’s Archive`,
            disabled: !unlocked || p.silver < fee || orders.length >= COMMISSION_MAX, action: trade(() => orderCommission(p, slot, rarity, heroSel)) });
        }
        return out;
      } },
      { name: "Farmers' Stalls", items: () => [{ kind: 'text', label: wallet() }, ...BELT_GOODS.map((g): Item => ({ kind: 'button', icon: supplyIcon(g.id), label: `${g.name} — ${g.silver} Gold`, detail: `${costPreview(g.silver)} · ${p.belt[g.id] ?? 0} in reserve`, disabled: p.silver < g.silver, action: trade(() => buyBelt(p, g.id, p.belt)) }))] },
    ]);
    case 'vault': return open("Kayfa's Lamp Vault", [{ name: 'Forge', items: () => {
      const max = forgeMaxLevel(p.rank);
      const head: Item = { kind: 'text', label: wallet(), body: 'Forge equipment to +3 at Rank 3, +6 at Rank 8 and +10 at Rank 15. Banked weapons use temper tiers. Repair and resupply cost the owner’s Silver.' };
      return [head, ...p.stash.flatMap((it): Item[] => {
        if (it.campaign) return [];
        const rows: Item[] = [];
        const next = nextGearUpgrade(it, max);
        if (next !== undefined) {
          const cost = upgradeCost(it, next);
          const wearer = HERO_IDS.find(hero => (!it.owner || it.owner === hero) && (!it.hero || it.hero === hero) && Object.values(p.equipped[hero]).includes(it.uid));
          const preview = wearer ? gearUpgradePreview(p, wearer, it, next) : '';
          const strength = (level: number) => `${Math.round(upgradeMul(level) * 100)}%`;
          rows.push({ kind: 'button', id: `upgrade-${it.uid}`, icon: gearIcon(it), label: `Upgrade ${gearLabel(it)} to +${next} — ${cost.silver} Gold, ${cost.dust} Dust`, hint: gearHint(it),
            detail: [`Affix strength ${strength(it.level)} → ${strength(next)}`, preview].filter(Boolean).join(' · '), disabled: p.silver < cost.silver || p.dust < cost.dust,
            action: act(() => { if (nextGearUpgrade(it, forgeMaxLevel(p.rank)) !== next || p.silver < cost.silver || p.dust < cost.dust || !p.stash.includes(it)) return false; p.silver -= cost.silver; p.dust -= cost.dust; it.level = next; }) });
        }
        if (it.weapon && it.owner) {
          const owner = it.owner, weapon = it.weapon, services = archiveWeaponServices(p, owner, it.uid);
          if (services?.temper) {
            const cost = services.temper, tier = weapon.tier;
            rows.push({ kind: 'button', id: `temper-${it.uid}`, label: `Temper ${it.name} to Tier ${tier + 1} — ${cost.gold} Gold, ${cost.dust} Dust`,
              detail: [archiveWeaponTemperPreview(p, owner, it), p.rank < cost.rank ? `Rank ${cost.rank} required` : '', weapon.durability <= 0 ? 'Repair this weapon first' : ''].filter(Boolean).join(' · '),
              disabled: p.rank < cost.rank || p.silver < cost.gold || p.dust < cost.dust || weapon.durability <= 0, action: act(() => it.weapon?.tier === tier && serviceArchiveWeapon(p, owner, it.uid, 'temper')) });
          }
          if (services?.repair) rows.push({ kind: 'button', id: `repair-${it.uid}`, label: `Repair ${it.name} — ${services.repair} Silver`, detail: `${HEROES[owner].name} · Condition ${Math.round(weapon.durability)} → 100`, disabled: p.heroes[owner].silver < services.repair, action: act(() => serviceArchiveWeapon(p, owner, it.uid, 'repair')) });
          if (services?.resupply) rows.push({ kind: 'button', id: `resupply-${it.uid}`, label: `Resupply ${it.name} — ${services.resupply} Silver`, detail: `${HEROES[owner].name} · Reserve ${weapon.gun!.reserve} → ${services.reserve}`, disabled: p.heroes[owner].silver < services.resupply, action: act(() => serviceArchiveWeapon(p, owner, it.uid, 'resupply')) });
        }
        if (max) rows.push(...guardRemoval(it, {
          kind: 'button', label: `Salvage ${it.name}`, hint: 'Destroys this item for Battle-Dust and sometimes Storm Glass.',
          action: act(() => {
            if (!p.stash.includes(it)) return false;
            const y = salvageYield(it, rng()); p.dust += y.dust; p.glass += y.glass; p.stash = p.stash.filter(x => x !== it); unequip(p, it.uid);
          }),
        }));
        if (isUnlocked('forge_reroll', p.rank) && !it.weapon) for (const [index, affix] of it.affixes.entries()) {
          if (it.locked !== undefined && it.locked !== index) continue;
          const cost = rerollCost(it);
          rows.push({ kind: 'button', label: `Reroll ${affixText(affix, it.level)} — ${cost.silver} Gold, ${cost.glass} Glass`, detail: it.locked === undefined ? 'This selects which affix can be rerolled later.' : 'Rerolls the selected affix.',
            disabled: p.silver < cost.silver || p.glass < cost.glass, action: act(() => { if (p.silver < cost.silver || p.glass < cost.glass || !p.stash.includes(it) || !rerollAffix(rng(), it, index)) return false; p.silver -= cost.silver; p.glass -= cost.glass; }) });
        }
        return rows;
      })];
    } }]);
    case 'cage': return open('Cage Fourteen, aisle nine', [{ name: 'The Copper Cages', items: () => [
      { kind: 'text', label: 'Brother Nicanor', body: '"Fourteen holds what the Library sent back. A Barbelo witness-copy: the same book, written from the other side of the doors. Read it here, not out there."' },
      { kind: 'text', label: 'The catalog circle', body: 'Copper letters ring the floor before the cage. They answer to a name, not a key.' },
      { kind: 'text', label: "Walter's lock-wheel", body: p.recruits.includes('walter') ? 'The wheel rests on P-E-R-S-O-N. Walter walks the Archive now, by his own choice.' : p.rank < 30 ? 'A six-letter wheel. It will not turn before Warden Rank 30.' : p.walterAsked ? `The wheel reads PERSON. Walter waits for the Library to give up its secret (Restoration by Dispersed Word ${(p.secrets ?? []).includes('dispersed') ? '✓' : 'not yet'}) and for you to reach round 20 (best so far: ${p.stats.bestRound}).` : 'The wheel can spell two words. Nicanor watches which one you choose.' },
      ...(p.rank >= 30 && !p.walterAsked && !p.recruits.includes('walter') ? [{ kind: 'button' as const, id: 'wheel-person', label: 'Turn the wheel to PERSON and ask him', hint: 'Walter joins if he wants to: the Library secret and round 20 are the proof he asks for', action: act(() => { p.walterAsked = true; if (RECRUITS.find(r => r.hero === 'walter')!.check({}, p)) p.recruits.push('walter'); }) },
        { kind: 'button' as const, id: 'wheel-weapon', label: 'Turn the wheel to the other word', hint: 'Nicanor shakes his head', action: act(() => { window.alert('Nicanor stops your hand. "No one names him that. Ask him, or leave the wheel alone."'); return false; }) }] : []),
    ] }], false);
    case 'gallery': return open("The Wardens' Gallery", [
      { name: 'Training', items: () => [heroChoice(self), { kind: 'text', label: `${HEROES[heroSel].name}: the forms`, body: [`Lights: ${HEROES[heroSel].lights.map(a => a.name).join(' → ')}`, `Heavy: ${HEROES[heroSel].heavy.name}`,
          ...Object.entries(HEROES[heroSel].combos).map(([k, a]) => `${k.split('').map(x => x === 'L' ? 'Light' : x === 'H' ? 'Heavy' : x === 'S' ? 'Sprint' : x).join(' · ')}: ${a.name}`),
          `Abilities: ${HEROES[heroSel].abilities.map(a => `${a.name} (${a.desc})`).join('; ')}`, `Ultimate: ${HEROES[heroSel].ultimate.name}`, `Passive: ${HEROES[heroSel].passive.name}: ${HEROES[heroSel].passive.desc}`].join('\n') },
        { kind: 'text', label: 'Read, answer, follow through', body: 'Time a block just before a parryable strike. The golden opening invites an interact riposte. Use a charged heavy against a raised guard, then follow the stagger with a light chain. Move as soon as a red windup starts.' },
        { kind: 'button', id: 'train-go', label: 'Practice in the stacks', hint: 'A training run with your current kit: you cannot fall, and nothing is banked', action: () => { m?.close(); c.play(heroSel, 'pilgrim', true); } }] },
      ...[0, 1, 2].map((b): Tab => ({ name: `Branch ${b + 1}`, items: () => [heroChoice(self), { kind: 'text', label: branchNames(heroSel)[b], body: `${p.heroes[heroSel].marks} Pilgrim Marks · Tiers open at Mastery ${masterySkillTiers.slice(0, 4).join(' / ')}` },
        ...nodesFor(heroSel).filter(n => n.branch === b && n.tier < 5).map((n): Item => nodeItem(p, heroSel, n.id, act)) ] })),
      { name: 'Capstone', items: () => [heroChoice(self), { kind: 'text', label: `Choose one (Mastery ${masterySkillTiers[4]}, 5 Marks)`, body: 'Requires a Tier 4 node.' }, ...nodesFor(heroSel).filter(n => n.tier === 5).map((n): Item => nodeItem(p, heroSel, n.id, act))] },
      { name: "Wardens' Arts", items: () => [heroChoice(self), { kind: 'text', label: 'Shared by every hero, paid in Gold', body: wallet() }, ...ARTS.map((a): Item => { const own = p.arts.includes(a.id); const ok = canBuyArt(p.arts, a.id, p.rank, p.silver);
        const preview = artShopPreview(p, heroSel, a);
        return { kind: 'button', icon: artIcon(a.id), label: `${own ? '✓ ' : ''}${a.name} — ${own ? 'learned' : `${a.silver} Gold`}`, hint: `${a.desc}${!own && !ok.ok ? ` · needs ${ok.why}` : ''}`, detail: preview || undefined, disabled: own || !ok.ok, action: act(() => { p.silver -= a.silver; p.arts.push(a.id); }) }; })] },
    ]);
    case 'leaderboard': {
      let who: HeroId | 'all' = 'all';
      const heroFilter = (): Item => ({ kind: 'choice', label: 'Heroes', get: () => who, set: v => { who = v as HeroId | 'all'; }, options: [
        { v: 'all', label: 'All heroes' }, ...HERO_IDS.filter(h => STARTER_IDS.includes(h) || p.recruits.includes(h)).map(h => ({ v: h, label: HEROES[h].name })),
      ] });
      const last = p.leaderboards.boards.score.reduce((a, e) => e.date > (a?.date ?? -1) ? e : a,
        undefined as undefined | typeof p.leaderboards.boards.score[number])?.id;
      const tabs = LB_BOARDS.map(({ id, label }): Tab => ({ name: label, items: () => {
        const entries = lbView(p.leaderboards, id, who);
        return [heroFilter(),
          { kind: 'text', label: `${label} · ${who === 'all' ? 'all heroes' : HEROES[who].name} · top ${entries.length}`, body: entries.length ? '★ Personal best · ◆ Latest run · Local profile' : 'No ranked runs banked yet.' },
          ...entries.map((entry, i): Item => {
            const roster = hordeKillRows(entry.enemyKills).filter(row => row.total > 0).sort((a, b) => b.total - a.total);
            const detail = roster.map(row => `${row.name} ×${row.total.toLocaleString('en-US')}`).join(' · ');
            const difficulty = entry.difficulty || 'Unknown difficulty';
            const date = new Date(entry.date);
            const run = [HEROES[entry.hero]?.name ?? entry.hero, difficulty.charAt(0).toUpperCase() + difficulty.slice(1),
              Number.isFinite(date.getTime()) ? date.toISOString().slice(0, 10) : '', entry.extracted ? 'extracted' : ''].filter(Boolean).join(' · ');
            return { kind: 'text', label: `${i === 0 ? '★ ' : ''}${entry.id === last ? '◆ ' : ''}#${i + 1} · Round ${entry.round} · ${entry.kills.toLocaleString('en-US')} ${entry.kills === 1 ? 'kill' : 'kills'} · ${entry.score.toLocaleString('en-US')} score`, body: detail ? `${run} · ${detail}` : run };
          }),
        ];
      } }));
      tabs.push({ name: 'Career kills', items: () => {
        const rows = careerHordeKills(p.leaderboards, who).filter(row => row.total > 0);
        rows.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'en'));
        const total = rows.reduce((n, row) => n + row.total, 0);
        return [heroFilter(), { kind: 'text', label: `${total.toLocaleString('en-US')} credited ${total === 1 ? 'kill' : 'kills'}`, body: 'Enemy records accumulate on this profile from v0.29.3 onward.' },
          ...rows.map((row, i): Item => ({ kind: 'text', label: `#${i + 1} · ${row.name} · ${row.total.toLocaleString('en-US')} ${row.total === 1 ? 'kill' : 'kills'}` }))];
      } });
      return open('The Leaderboard', tabs);
    }
    case 'infirmary': {
      let confirmHero: HeroId | undefined;
      return open('The Infirmary', [{ name: 'Skills', items: () => [heroChoice(self), (() => { const hp = p.heroes[heroSel]; const cost = respecCost(hp.respecs); const spent = hp.nodes.reduce((s, id) => s + (nodeById(id) as { cost?: number })?.cost! || 0, 0);
        return { kind: 'button' as const, label: `Forget ${hp.nodes.length} nodes (${spent} Marks back) — ${cost ? `${cost} Gold` : 'free the first time'}`, disabled: !hp.nodes.length || p.silver < cost, action: act(() => { p.silver -= cost; hp.marks += spent; hp.nodes = []; hp.respecs++; }) }; })()] },
      { name: 'Attributes', items: () => {
        const hero = p.heroes[heroSel];
        const spent = ATTRIBUTE_CHOICES.reduce((sum, { key }) => sum + hero.attributes[key], 0);
        return [heroChoice(self), { kind: 'text', label: `${hero.attributePoints} available · ${spent} assigned`, body: ATTRIBUTE_CHOICES.map(({ key, name }) => `${name} ${hero.attributes[key]}`).join(' · ') },
          confirmHero === heroSel
            ? { kind: 'button', id: 'attributes-reset-confirm', label: `Confirm refund of ${spent} points`, disabled: !spent, action: act(() => { retrainAttributes(hero); confirmHero = undefined; }) }
            : { kind: 'button', id: 'attributes-reset', label: 'Retrain attributes · Free', hint: 'Refund assigned points to spend again in Character Training.', disabled: !spent, action: () => { confirmHero = heroSel; m?.refresh(); } },
          ...(confirmHero === heroSel ? [{ kind: 'button' as const, label: 'Cancel retraining', action: () => { confirmHero = undefined; m?.refresh(); } }] : [])];
      } }], false);
    }
  }
}
/** §16 Omens: run modifiers that stack for reward (Tier I at Rank 15, Tier II at Rank 45). Hardcore Pilgrim is one of them, strictly opt-in. */
function omenItems(p: Profile, save: () => void): Item[] {
  const t = omenTiers(p.rank); if (!t) return [{ kind: 'text', label: 'Omens open at Warden Rank 15', body: 'Run modifiers that stack for reward, the Hardcore Pilgrim mode among them.' }];
  const cur = () => sanitizeOmens(p.omens, p.rank);
  return [{ kind: 'text', label: `Rewards ×${omenMul(cur()).toFixed(2)} · ${cur().length} taken`, body: 'Each Omen adds its bonus to XP, Silver and the leaderboard score. A Tier II Omen replaces its Tier I form.' },
    ...OMENS.filter(o => o.tier <= t).map((o): Item => ({ kind: 'toggle', label: `${o.name} (+${Math.round(o.reward * 100)}%)`, hint: o.desc, get: () => cur().includes(o.id),
      set: v => { const xs = new Set(cur()); if (v) { xs.add(o.id); if (o.base) xs.delete(o.base); for (const q of OMENS) if (q.base === o.id) xs.delete(q.id); } else xs.delete(o.id); p.omens = [...xs]; save(); } }))];
}
/** §7 companion picks at the Bronze Doors: slot 1 at Rank 2, slot 2 (and Duo Strikes) at Rank 12 */
function companionItems(p: Profile, save: () => void): Item[] {
  const open = companionSlots(p.rank); const heroes = HERO_IDS.filter(h => STARTER_IDS.includes(h) || p.recruits.includes(h)); p.companions ??= [];
  const pairs = Object.entries(DUO_STRIKES).map(([k, n]) => `${k.split('+').map(h => HEROES[h as HeroId].name.split(' ')[0]).join(' + ')}: ${n}`).join(' · ');
  const out: Item[] = [{ kind: 'text', label: 'Companions', body: open ? `Up to ${open} AI companion${open > 1 ? 's' : ''} (you skip whoever you play). Each one: −10% XP and Silver, +10% enemies. Solo earns the Lone Vigil, +25%. Command them with the companion radial.${open > 1 ? ` Duo Strikes: ${pairs}.` : ' Slot 2 and Duo Strikes open at Warden Rank 12.'}` : 'The first companion slot opens at Warden Rank 2.' }];
  for (let i = 0; i < open; i++) out.push({ kind: 'choice', label: `Companion ${i + 1}`, get: () => p.companions![i] ?? 'none', set: v => { const c = p.companions!; if (v === 'none') c.splice(i, 1); else { c[i] = v as HeroId; } p.companions = c.filter((x, j, a) => !!x && a.indexOf(x) === j).slice(0, 2); save(); },
    options: [{ v: 'none', label: 'None (Lone Vigil)' }, ...heroes.map(h => ({ v: h, label: `${HEROES[h].name} · Mastery ${p.heroes[h].level}` }))] });
  return out;
}
function nodeItem(p: Profile, h: HeroId, id: string, act: (fn: () => boolean | void) => () => void): Item {
  const n = nodeById(id)! as ReturnType<typeof nodesFor>[number]; const own = p.heroes[h].nodes.includes(id); const ok = canBuy(h, p.heroes[h].nodes, id, p.heroes[h].level, p.heroes[h].marks);
  return { kind: 'button', icon: skillIcon(n), label: `${own ? '✓ ' : ''}T${n.tier === 5 ? 'C' : n.tier} ${n.name} — ${own ? 'learned' : `${n.cost} Mark${n.cost > 1 ? 's' : ''}`}`, hint: `${n.desc}${!own && !ok.ok ? ` · needs ${ok.why}` : ''}`, disabled: own || !ok.ok, action: act(() => { p.heroes[h].marks -= n.cost; p.heroes[h].nodes.push(id); }) };
}
function cycleEquip(p: Profile, h: HeroId, s: EquipSlot): boolean {
  const fits = characterItems(p, h).filter(it => !it.weapon && it.slot === slotOf(s) && (!it.hero || it.hero === h) && !Object.entries(p.equipped[h]).some(([k, v]) => v === it.uid && k !== s));
  const cur = p.equipped[h][s]; const i = fits.findIndex(x => x.uid === cur); const next = fits[i + 1];
  if (next) return equipCharacterItem(p, h, next, s, { mode: hordeCarryItems(p, h).includes(next) ? 'horde' : 'archive' });
  delete p.equipped[h][s]; return true;
}
function modSummary(p: Profile, h: HeroId): string {
  const { mods, flags } = runMods(p, h); const lines: string[] = [];
  for (const k of Object.keys(MOD_LABEL) as ModKey[]) { const base = ['hpMul', 'dmgMul', 'valorMul', 'resGain', 'staminaMul'].includes(k) ? 1 : 0; const v = (mods[k] as number) - base; if (Math.abs(v) > 1e-6) lines.push(MOD_LABEL[k](v)); }
  for (const u of mods.uniques) lines.push(UNIQUES.find(x => x.id === u)?.name ?? u); for (const f of flags) lines.push(f.replace(/_/g, ' '));
  return lines.join('\n') || 'No bonuses yet: equip gear, learn nodes in the Wardens\' Gallery.';
}
