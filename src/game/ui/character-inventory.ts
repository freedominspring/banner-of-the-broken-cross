import { gearIcon, glyphIcon, heroIcon, skillIcon, spellIcon } from './ability-icons';
import { hordeFirearmRule, type Profile } from '../meta/save';
import { isFirearm } from '../data/weapons';
import type { HeroId, AttackDef } from '../data/heroes';
import { HEROES } from '../data/heroes';
import { meleeDurationMs } from '../combat-timing';
import type { Item as Gear, EquipSlot } from '../meta/loot';
import { baseValue, affixText, EQUIP_SLOTS } from '../meta/loot';
import { characterItems, equipCharacterItem, equipCharacterWeapon, campaignInventory, campaignSaleWarning, characterSaleValue, sellCharacterItem, hordeGoods, campaignGoods, buyCampaignItem, buyHordeItem, equipmentFor, characterSilver, archiveBankItems, hordeCarryItems, hordeCarryCapacity, withdrawArchiveItem, depositHordeItem, beginHordeRun, modeInventories, hordeRunReceipt, type InventoryContext, type TransferResult } from '../meta/character-inventory';
import { itemOwner, ownershipGuide, silverExchange } from './ownership';
import { saveCharacterAction } from './character-transactions';
import { commitMenuTransaction, type MenuSave } from './menu-save';
import { MenuPanel, type Item, type MenuOpts } from './menu';
import { InventoryBrowser } from './inventory-browser';
import { buyCarryCapacity, carryCapacity, carryCapacityUpgrade } from '../meta/carry-capacity';
import { campaignCarryCount, campaignCarryFull } from '../meta/mode-inventory';
import { masteryXpToNext, MAX_MASTERY } from '../meta/progression';
import { nodesFor, canBuy, branchNames } from '../meta/skills';
import { runMods } from '../meta/loadout';
import { gearShopPreview } from '../shop-previews';
import { signatureFor, type HeroSpecialization } from '../meta/hero-specializations';
import { EXECUTION_REQUIRED_KILLS, EXECUTION_UNLOCK_LEVELS } from '../execution';
import { spellCatalogFor, signatureFeatProgress, equipSpecialization, combatMoveCatalogFor, combatLoadoutFor, canEquipSpell, equipSpell, canLearnSpell, learnSpell, spellCostLabel, canBuyCombatMove, buyCombatMove, canEquipCombatMove, equipCombatMove } from '../meta/combat-loadout';
import { MAGIC_SCHOOLS, HERO_MAGIC_SCHOOLS, magicLevelMultiplier } from '../data/magic';
import { arcanaSpellPoints } from '../data/spell-variants';
import { healingCastsToNextRank, healingFraction, healingRank, healingResource } from '../healing';

export const CAMPAIGN_SHOPS = [
  { cell: 'tavern', name: 'The traveling merchant', x: 7, z: 3, radius: 8 },
  { cell: 'ontario', name: 'The workers’ barter corner', x: -35, z: 139, radius: 8 },
  { cell: 'basement', name: 'The machinist’s supply cache', x: -26, z: 175, radius: 8 },
  { cell: 'm2-medieval-city', name: 'London market', x: -15, z: 23, radius: 8 },
  { cell: 'm2-marches', name: 'Gate stores', x: -12, z: 14, radius: 8 },
  { cell: 'm2-marches', name: 'Refugee trader', x: -165, z: 148, radius: 8 },
  { cell: 'm3-london', name: 'London Bakehouse', x: -49, z: -54, radius: 8 },
  { cell: 'm3-london', name: 'London onion seller', x: 47, z: -14, radius: 8 },
  { cell: 'm3-tavern', name: 'The tavern merchant', x: -16, z: -10, radius: 8 },
];

const SLOT_NAMES: Record<EquipSlot, string> = { attunement: 'Attunement', head: 'Head', body: 'Body', hands: 'Hands', feet: 'Feet', relic1: 'Relic 1', relic2: 'Relic 2' };
const TRAINING_TAB = 3;
export const CHARACTER_PURSE_TAB = 5;
export const ARCHIVE_BANK_TAB = 6;

function attackDescription(a: AttackDef) {
  return [
    `${a.dmg}× weapon damage`, `${a.range} m reach`,
    `${Math.round(a.startup * 1000)} ms wind-up · ${Math.round(a.recovery * 1000)} ms recovery`,
    a.guardBreak && 'Breaks guard', a.knockdown && 'Knocks down', a.launch && 'Launches',
    a.stun && `${a.stun} s stun`, a.wave && 'Force wave', a.cost && `${a.cost} Radiance`,
  ].filter(Boolean).join(' · ');
}

/** Tab indices: Inventory 0, Spellbook 1, Combat Moves 2, Training 3, Skills 4, Purse 5, Horde Archive Bank 6. */
export interface CharacterWeaponActions { equip(uid: string, slot: 0 | 1): boolean; unequip(uid: string): boolean }
export interface CharacterBankActions { withdraw(uid: string): TransferResult; deposit(uid: string): TransferResult }
interface CharacterMenuInput extends Pick<MenuOpts, 'padIndex' | 'excludePadIndex' | 'ownerLabel'> {
  glyphFor?: (action: string) => string;
  onControllerBack?: () => void;
  onCommitted?: () => void;
  valor?: { name: string; amount: number };
}
export function openCharacterInventory(parent: HTMLElement, p: Profile, hero: HeroId, pack: Gear[], shop: string | undefined, save: MenuSave, close: () => void, sound: (id: string) => void, initialTab: number = 0, context: InventoryContext = { mode: 'archive' }, weapons?: CharacterWeaponActions, bank?: CharacterBankActions, input?: CharacterMenuInput): MenuPanel {
  let panel: MenuPanel, pendingSale: string | null = null;
  let capacityNotice = '';
  type Button = Extract<Item, { kind: 'button' }>;
  const def = HEROES[hero];
  // Snapshot even legacy Horde callers without runId. Never adopt a later run.
  const bankRunId = context.mode === 'horde' ? context.runId ?? p.inventory?.horde[hero]?.runId : undefined;
  const bankRunItems = context.mode === 'horde' ? p.inventory?.horde[hero]?.items : undefined;
  const bankCarry = () => {
    const carry = modeInventories(p).horde[hero];
    return !context.training && carry && (context.mode === 'archive' || !!bankRunId && carry.runId === bankRunId && carry.items === bankRunItems && (!carry.started || !!bank))
      && !hordeRunReceipt(p, hero, carry.runId) ? carry : undefined;
  };
  let actionNotice = '';
  const changed = (alreadySaved = false) => {
    actionNotice = '';
    if (alreadySaved && input?.onCommitted) input.onCommitted(); else save();
    panel.refresh(); paintSummary();
  };
  const performAction = (run: () => boolean, alreadySaved: boolean) => {
    try {
      if (run()) { changed(alreadySaved); return; }
      actionNotice = 'This action is no longer available. Check the item and its location.';
    } catch {
      actionNotice = 'Could not save this change. Check available storage and try again.';
    }
    sound('ui.error'); panel.refresh(); paintSummary();
  };
  let purchaseNotice = '';
  const receipt = (): Item[] => purchaseNotice ? [{ kind: 'text', label: 'Transaction', body: purchaseNotice }] : [];
  const purchase = (apply: () => boolean, trade?: { sold?: Gear }) => {
    const result = saveCharacterAction(p, hero, save, apply, trade && { ...trade, pack, context });
    purchaseNotice = result === 'failed' ? 'Could not save. Your items, balances and progress were restored. Please try again.'
      : result === 'unavailable' ? 'This action is no longer available. Check your balance and requirements.' : '';
    actionNotice = trade?.sold ? purchaseNotice : '';
    if (purchaseNotice) sound('ui.error');
    else sound(trade ? (trade.sold ? 'ui.silver' : 'ui.loot') : 'ui.purchase');
    panel.refresh(); paintSummary();
  };
  const sell = (sold: Gear, confirmed = false) => purchase(() => sellCharacterItem(p, hero, sold.uid, confirmed, pack, context), { sold });
  const exchange = silverExchange(p, save, () => { panel.refresh(); paintSummary(); }, sound, context.mode);
  const loadout = () => equipmentFor(p, hero, context.mode);
  const accessible = () => characterItems(p, hero, pack, context);
  const returnItem = (): Button => ({ kind: 'button', label: 'Return to game', action: close });
  const trainingLink = (): Button => ({ kind: 'button', id: 'character-training', label: `Training · ${p.heroes[hero].attributePoints} attribute points available`, action: () => panel.setTab(TRAINING_TAB) });
  const firearmReason = (item: Gear) => !item.weapon || !isFirearm(item.weapon.id) ? undefined
    : context.noHordeFirearms || hordeFirearmRule(p) === 'disabled' ? 'Firearms are disabled for this Horde run.'
    : context.mode === 'archive' ? 'Firearms stay in the bank at spawn. Withdraw and hold during a Standard Horde run.' : undefined;
  const trainingReason = context.training ? 'Gear changes are unavailable in training.' : undefined;
  const attunementReason = (it: Gear) => it.hero && it.hero !== hero ? `Only ${HEROES[it.hero]?.name ?? it.hero} can equip this item.` : undefined;
  const equippedSlots = (uid: string) => EQUIP_SLOTS.filter(slot => loadout()[slot] === uid);
  const transfer = (it: Gear, direction: 'withdraw' | 'deposit'): Button => {
    const reason = trainingReason ?? (it.owner && it.owner !== hero ? 'This belongs to another character.'
      : context.mode === 'horde' && !bankCarry() ? 'No active run.'
      : direction === 'withdraw' ? firearmReason(it) ?? attunementReason(it)
        ?? (hordeCarryItems(p, hero).length >= hordeCarryCapacity(p, hero) ? 'Carry full. Deposit an item first.' : undefined)
      : undefined);
    return {
      kind: 'button', id: `bank-transfer-${it.uid}`,
      label: `${direction === 'deposit' ? 'Deposit in Archive bank' : context.mode === 'horde' ? 'Withdraw from Archive bank' : 'Carry into Horde'} · ${it.name}`,
      hint: reason, disabled: !!reason,
      action: () => {
        if (reason || context.mode === 'campaign') return;
        performAction(() => {
          if (context.mode === 'archive' && !modeInventories(p).horde[hero]) beginHordeRun(p, hero, { withdraw: [] });
          const carry = bankCarry();
          if (!carry) return false;
          if (bank) return bank[direction](it.uid).ok;
          return (direction === 'deposit' ? depositHordeItem : withdrawArchiveItem)(p, hero, it.uid, carry.runId).ok;
        }, !!bank);
      },
    };
  };
  const equip = (uid: string, slot?: EquipSlot) => {
    const it = accessible().find(item => item.uid === uid);
    if (!it || it.hero && it.hero !== hero) return;
    // Preserve the original Archive-only pack signature for older callers.
    // Explicit Horde callers retain equipped items in counted carry storage.
    if (context.mode === 'archive' && pack.includes(it) && !hordeCarryItems(p, hero).includes(it)) { pack.splice(pack.indexOf(it), 1); if (!p.stash.some(x => x.uid === it.uid)) p.stash.push(it); }
    if (equipCharacterItem(p, hero, it, slot, context, pack)) changed();
  };
  const capacityAction = (): Button[] => {
    const offer = carryCapacityUpgrade(p);
    return context.training || !offer ? [] : [{
      kind: 'button', id: 'carry-capacity-upgrade', label: `Add ${offer.slots} carry slots · ${offer.cost.toLocaleString()} Gold`,
      detail: `Permanent in both modes · ${p.silver.toLocaleString()} Profile Gold · ${p.silver < offer.cost ? 'need ' + (offer.cost - p.silver) + ' more' : (p.silver - offer.cost).toLocaleString() + ' left after purchase'}`, disabled: p.silver < offer.cost,
      action: () => {
        if (!buyCarryCapacity(p, () => commitMenuTransaction(save))) { capacityNotice = 'Could not save the upgrade. No Gold was spent.'; sound('ui.error'); }
        else capacityNotice = `Carry capacity is now ${carryCapacity(p).toLocaleString()} per character.`;
        panel.refresh(); paintSummary();
      },
    }];
  };
  const progression = () => `Carry grows by 10 slots per Warden Rank. Gold upgrades apply to both modes for this profile.${capacityNotice ? ' ' + capacityNotice : ''}`;
  const carriedCount = () => `${hordeCarryItems(p, hero).length.toLocaleString()} / ${hordeCarryCapacity(p, hero).toLocaleString()} carried items`;
  const equippedEntries = (items: Gear[], place?: (it: Gear) => string | undefined) => {
    const equipment = new Set(Object.values(loadout()));
    return items.map(item => ({ item, equipped: equipment.has(item.uid) || item.weapon?.heldSlot !== undefined, place: place?.(item) }));
  };
  const itemText = (it: Gear, place?: string) => [
    actionNotice,
    it.recovery && `Recovered item. Repaired ${it.recovery.fields}. The original record is preserved in your profile export.`,
    `${it.weapon ? 'Weapon' : it.slot} · ${it.rarity} · item level ${it.ilvl}${it.level ? ` · upgrade +${it.level}` : ''}`,
    ...it.affixes.map(a => affixText(a, it.level)), it.campaign && `Mission ${it.campaign.mission} reward`,
    it.campaign?.essential && 'Campaign story item', itemOwner(it), place, !it.owner && 'Legacy shared storage · one item',
    ...equippedSlots(it.uid).map(slot => `Equipped · ${SLOT_NAMES[slot]}`),
    it.hero && it.hero !== hero && `Attuned to ${HEROES[it.hero]?.name ?? it.hero}`,
    it.weapon && `Actual weapon · condition ${it.weapon.durability}% · tier ${it.weapon.tier}${it.weapon.gun ? ` · magazine ${it.weapon.gun.mag}, reserve ${it.weapon.gun.reserve}` : ''}${it.weapon.heldSlot !== undefined ? ` · held slot ${it.weapon.heldSlot + 1}` : ''}`,
  ].filter(Boolean).join(' · ');
  const cancelSale = () => {
    if (!pendingSale) return false;
    pendingSale = null; panel.refresh();
    return true;
  };
  const inventory = new InventoryBrowser({
    sound, cancel: cancelSale, locations: context.mode === 'archive',
    entries: () => {
      const carry = new Set(hordeCarryItems(p, hero).map(it => it.uid));
      return equippedEntries(accessible(), context.mode === 'archive' ? it => carry.has(it.uid) ? 'Carried' : 'Banked' : undefined);
    },
    summary: () => ({
      title: context.mode === 'campaign' ? `${campaignCarryCount(p, hero, context.point).toLocaleString()} / ${carryCapacity(p).toLocaleString()} retained · Campaign`
        : context.mode === 'horde' ? carriedCount() : `${archiveBankItems(p, hero).length.toLocaleString()} banked · ${carriedCount()}`,
      text: (context.mode === 'campaign' ? 'Equipped and later-story gear count. This grid shows gear available at the current story point. Campaign gear and Silver stay in Campaign.'
        : context.mode === 'horde' ? 'Equipped items count. Carried gear returns to your Archive bank on death, extraction or exit.'
        : 'Archive storage is unlimited. Withdraw into Horde carry or deposit items here. Equipped items count toward Horde carry.')
        + ' ' + progression() + (shop ? ` Trading at ${shop}.` : ''),
      actions: [
        trainingLink(),
        ...(context.mode === 'horde' ? [{ kind: 'button' as const, id: 'character-archive-bank', label: 'Archive Bank', action: () => panel.setTab(ARCHIVE_BANK_TAB) }] : []),
        { kind: 'button', id: 'character-exchange', label: context.mode === 'campaign' ? 'Campaign Silver · Purse / Shop' : 'Silver → Profile Gold · Purse / Shop', action: () => panel.setTab(CHARACTER_PURSE_TAB) },
        ...capacityAction(), returnItem(),
      ],
    }),
    detail: ({ item: it, place, equipped }) => {
      const warning = pendingSale === it.uid ? campaignSaleWarning(it) : undefined;
      const value = shop ? characterSaleValue(p, hero, it, context) : 0;
      if (warning) return {
        text: warning,
        actions: [
          { kind: 'button', label: 'Keep the item', action: cancelSale },
          { kind: 'button', label: `Sell anyway · ${value} Silver`, action: () => {
            if (pendingSale !== it.uid) return;
            pendingSale = null;
            if (shop) sell(it, true); else panel.refresh();
          } },
        ],
      };
      const reason = trainingReason ?? attunementReason(it);
      const weaponReason = reason ?? firearmReason(it) ?? (context.mode === 'campaign' ? 'Story weapons follow the current scene.'
        : it.weapon && it.weapon.durability <= 0 ? 'Repair this weapon in the Archive first.' : undefined);
      const actions: Button[] = it.weapon ? ([0, 1] as const).map(heldSlot => ({
        kind: 'button', id: `weapon-equip-${it.uid}-${heldSlot}`, label: `Hold ${it.name} · weapon slot ${heldSlot + 1}`,
        hint: weaponReason, disabled: !!weaponReason,
        action: () => { if (!weaponReason) performAction(() => weapons ? weapons.equip(it.uid, heldSlot) : equipCharacterWeapon(p, hero, it.uid, heldSlot, context), !!weapons); },
      })) : [{ kind: 'button', label: `Equip ${it.name}`, hint: reason, disabled: !!reason, action: () => equip(it.uid) }];
      if (it.slot === 'relic' && !it.weapon) actions.push({ kind: 'button', label: `Equip ${it.name} in relic slot 2`, hint: reason, disabled: !!reason, action: () => equip(it.uid, 'relic2') });
      if (equipped) actions.push({
        kind: 'button', label: `Unequip ${it.name}`, hint: trainingReason, disabled: context.training, action: () => {
          if (context.training) return;
          if (it.weapon && weapons) { performAction(() => weapons.unequip(it.uid), true); return; }
          if (it.weapon) delete it.weapon.heldSlot;
          for (const slot of equippedSlots(it.uid)) delete loadout()[slot];
          changed();
        },
      });
      if (context.mode !== 'campaign') actions.push(transfer(it, hordeCarryItems(p, hero).includes(it) ? 'deposit' : 'withdraw'));
      if (shop && it.rarity === 'mythic') actions.push({
        kind: 'button', label: 'Mythic · auction only', disabled: true, hint: 'Vendors cannot buy Mythic gear. List banked Horde gear at the Drift-Market.', action: () => {},
      });
      else if (shop) actions.push({
        disabled: !!context.training, hint: trainingReason ?? (context.mode === 'campaign' ? 'Pays Campaign Silver.' : 'Pays Horde Silver.'),
        kind: 'button', label: `Sell ${it.name} · ${value} Silver${value === 0 ? ' · no remaining story sale credit' : ''}`,
        action: () => {
          const current = accessible().find(item => item.uid === it.uid);
          if (!current) return;
          if (campaignSaleWarning(current)) { pendingSale = current.uid; panel.refresh(); }
          else sell(current);
        },
      });
      return { text: itemText(it, place), actions };
    },
  });
  const archiveBank = new InventoryBrowser({
    sound, locations: true,
    entries: () => [
      ...equippedEntries(archiveBankItems(p, hero), () => 'Banked'),
      ...equippedEntries(hordeCarryItems(p, hero).filter(it => !it.campaign && (!it.owner || it.owner === hero)), () => 'Carried'),
    ],
    summary: () => ({
      title: `${archiveBankItems(p, hero).length.toLocaleString()} banked · ${carriedCount()}`,
      text: 'Archive storage is unlimited. Depositing unequips the item. Campaign possessions stay in Campaign.'
        + (!bankCarry() ? context.training ? ' Transfers are unavailable in training.' : ' The Horde run is no longer active.' : '') + ' ' + progression(),
      actions: [{ kind: 'button', label: 'Inventory · equip carried gear', action: () => panel.setTab(0) }, ...capacityAction(), returnItem()],
    }),
    detail: ({ item, place }) => ({ text: itemText(item, place), actions: [transfer(item, place === 'Carried' ? 'deposit' : 'withdraw')] }),
  });
  const spellbook = (): Item[] => {
    const spells = spellCatalogFor(hero), loadout = combatLoadoutFor(p, hero), school = MAGIC_SCHOOLS[HERO_MAGIC_SCHOOLS[hero]];
    const resource = def.resource === 'radiance' ? 'Radiance' : 'Focus';
    const progress = p.heroes[hero], arcana = arcanaSpellPoints(progress.attributes.magic);
    const healing = healingResource(hero), castsLeft = healingCastsToNextRank(progress.healingXp);
    return [
      ...receipt(),
      { kind: 'text', label: school.name, body: `${school.description} Mastery ${progress.level} · ${(magicLevelMultiplier(progress.level) * 100).toFixed(2)}% school power. Assign an equipped spell to the other slot to swap the pair.` },
      { kind: 'text', label: 'Equipped spells', body: `Main: ${spells.find(s => s.id === loadout.spells.main)!.name} · Alternate: ${spells.find(s => s.id === loadout.spells.alternate)!.name}` },
      { kind: 'text', icon: glyphIcon('heart'), label: `Healing · Rank ${healingRank(progress.healingXp)}`, body: `Select Healing in the Arms & Magic wheel, then use the main cast button. Restore up to ${(100 * healingFraction(progress.healingXp)).toFixed(1)}% of your maximum health for ${healing.cost} ${healing.name}. A completed cast trains Healing even at full health. ${castsLeft ? `${castsLeft} paid ${castsLeft === 1 ? 'cast' : 'casts'} to the next rank.` : 'Maximum Healing rank reached.'}` },
      { kind: 'text', label: `${resource} capacity · ${def.resourceMax + (def.resource === 'radiance' ? 15 : 10) * progress.attributes.magic}`, body: `Arcana: ${arcana}% lower spell costs and ${arcana * 2}% longer eligible marks and burns. Caps are 10% and 20%. Charged Thread, defenses and immunity keep their authored timings.` },
      ...(hero === 'natalie' ? [{ kind: 'text' as const, icon: glyphIcon('chains'), label: 'Blue Chain', body: 'Hit the same enemy with Thread of Blue Light or Seeker Spark and Palm Burst or Fire in the Hand, alternating between the two groups within four seconds. The follow-up deals 20% more damage and returns up to 12 Radiance. Radiance can return once every two seconds.' }] : []),
      ...spells.flatMap((spell): Item[] => {
        const learned = !spell.mastery || loadout.ownedSpells?.includes(spell.id);
        const selected = loadout.spells.main === spell.id ? 'MAIN' : loadout.spells.alternate === spell.id ? 'ALTERNATE' : learned ? 'Learned' : `Mastery ${spell.mastery!.level}`;
        const learn = canLearnSpell(p, hero, spell.id);
        const costs = spell.mastery?.marks;
        const choice = costs ? `Learn · ${costs} Pilgrim ${costs === 1 ? 'Mark' : 'Marks'}` : 'Claim mastery feat spell';
        return [
          { kind: 'text', icon: spellIcon(spell), label: `${spell.name} · ${selected}`, body: `${spellCostLabel(spell, arcana)}${spell.mastery ? ` · ${spell.mastery.cooldown}s cooldown` : ''}. ${spell.description}` },
          ...(!learned ? [{ kind: 'button' as const, id: `spell-learn-${spell.id}`, label: `${choice} · ${spell.name}`, hint: learn.why, disabled: !learn.ok, action: () => { purchase(() => learnSpell(p, hero, spell.id)); } }]
            : (['main', 'alternate'] as const).map(slot => {
              const equip = canEquipSpell(p, hero, slot, spell.id);
              return { kind: 'button' as const, id: `spell-${slot}-${spell.id}`, label: `Assign ${spell.name} to ${slot === 'main' ? 'Main' : 'Alternate'}`, hint: equip.why, disabled: loadout.spells[slot] === spell.id || !equip.ok, action: () => { if (combatLoadoutFor(p, hero).spells[slot] !== spell.id && equipSpell(p, hero, slot, spell.id)) changed(); } };
            })),
        ];
      }),
      ...def.abilities.map((a, i): Item => ({ kind: 'text', icon: heroIcon(hero, i ? 2 : 1), label: `Ability ${i + 1} · ${a.name}`, body: `${a.cost} ${resource} · ${a.desc}` })),
      { kind: 'text', icon: heroIcon(hero, 3), label: `Ultimate · ${def.ultimate.name}`, body: def.ultimate.desc },
      { kind: 'text', icon: heroIcon(hero, 4), label: `Passive · ${def.passive.name}`, body: def.passive.desc },
      trainingLink(), returnItem(),
    ];
  };
  const sequenceHint = (sequence: string) => Array.from(sequence, key => {
    const [label, action] = key === 'L' ? ['Light','attackLight'] : key === 'H' ? ['Heavy','attackHeavy'] : ['Sprint','sprint'];
    const button = input?.glyphFor?.(action);
    return button && button !== label ? label + ' (' + button + ')' : label;
  }).join(' → ');
  const combat = (): Item[] => {
    const moves = combatMoveCatalogFor(hero), loadout = combatLoadoutFor(p, hero);
    const feat = signatureFeatProgress(p, hero), signature = signatureFor(hero);
    const canChangeSpecialization = feat.complete && context.mode === 'archive' && !context.training;
    const specializations = (['power', 'utility'] as const).map((choice: HeroSpecialization): Item => {
      const option = signature.options[choice], active = loadout.specialization === choice;
      return {
        kind: 'button', icon: glyphIcon(choice === 'power' ? 'fire-word' : 'seal'), id: `specialization-${choice}`, label: `${active ? '✓ Equipped' : 'Equip'} · ${option.name}`,
        detail: option.description, disabled: active || !canChangeSpecialization,
        action: () => { if (canChangeSpecialization && equipSpecialization(p, hero, choice)) changed(); },
      };
    });
    return [
      ...receipt(),
      { kind: 'text', label: `Equipped technique · ${moves.find(m => m.id === loadout.move)!.name}`, body: `${p.heroes[hero].marks} Pilgrim Marks · one active technique. Learning grants ownership; equip a learned technique to use its bonus. Low stamina falls back to the native attack.` },
      { kind: 'text', label: 'Committed techniques', body: 'Committed Heavy: Character Level 3, 1 Mark, +12% damage / +4 stamina. Committed combos: Character Level 5, 2 Marks, +15% damage / +6 stamina. Bonuses apply only to the equipped technique’s sequence.' },
      { kind: 'text', icon: glyphIcon('silver-blade'), label: 'Riposte', body: 'Follow a perfect parry with a melee attack while the defender is open.' },
      ...(hero === 'wayward' ? [{ kind: 'text' as const, icon: glyphIcon('pistol'), label: 'Flank Shot', body: 'Shoot an exposed weak point from the flank or rear while at least 2.5 m away for 20% more damage.' }] : []),
      { kind: 'text', label: `Signature feat · ${feat.complete ? 'Complete' : `${feat.count}/${feat.goal}`}`,
        body: `${feat.label}. Earn it in Horde, then equip one specialization in the Archive at no cost. Recovery and control effects can trigger once every three seconds.` },
      ...specializations,
      ...moves.flatMap(move => {
        const owned = move.cost === 0 || loadout.ownedMoves.includes(move.id), active = loadout.move === move.id;
        const buyGate = canBuyCombatMove(p, hero, move.id), equipGate = canEquipCombatMove(p, hero, move.id);
        return [
          { kind: 'text' as const, icon: move.sequence === 'H' ? glyphIcon('sledge') : move.id.endsWith(':form') ? heroIcon(hero,0) : glyphIcon(move.sequence ? 'silver-blade' : 'lesson'), label: `${move.name}${active ? ' · EQUIPPED' : owned ? ' · LEARNED' : ''}`, body: `${move.sequence ? sequenceHint(move.sequence) + ' · ' : ''}${move.description}${!owned && !buyGate.ok ? ` · Requires ${buyGate.why}` : owned && !equipGate.ok ? ` · Requires ${equipGate.why}` : ''}` },
          ...(!owned ? [{ kind: 'button' as const, id: `move-buy-${move.id}`, label: `Learn ${move.name} · ${move.cost} Marks`, detail: `${sequenceHint(move.sequence)} · ${p.heroes[hero].marks} Marks · ${buyGate.ok ? (p.heroes[hero].marks - move.cost) + ' left after learning' : buyGate.why}`, disabled: !buyGate.ok, action: () => { purchase(() => buyCombatMove(p, hero, move.id)); } }] : []),
          { kind: 'button' as const, id: `move-equip-${move.id}`, label: `${active ? '✓ Equipped' : 'Equip'} · ${move.name}`, disabled: active || !equipGate.ok, action: () => { if (combatLoadoutFor(p, hero).move !== move.id && equipCombatMove(p, hero, move.id)) changed(); } },
        ];
      }),
      { kind: 'text', label: def.signature, body: 'Native attacks · L = light · H = heavy · S = sprint. Use your current control bindings for these sequences.' },
      ...def.lights.map((a, i): Item => ({ kind: 'text', icon: heroIcon(hero, 0), label: `Light ${i + 1} · ${a.name}`, body: attackDescription(a) })),
      { kind: 'text', icon: glyphIcon('sledge'), label: `Heavy · ${def.heavy.name}`, body: attackDescription(def.heavy) },
      ...Object.entries(def.combos).map(([sequence, a]): Item => ({ kind: 'text', icon: glyphIcon('silver-blade'), label: `${sequence.split('').join(' → ')} · ${a.name}`, body: attackDescription(a) })),
      trainingLink(), returnItem(),
    ];
  };
  const training = (): Item[] => {
    const h = p.heroes[hero];
    const { mods } = runMods(p, hero, context);
    const attributes = h.attributes;
    const loadoutHealth = (points: number) => Math.round(def.hp * mods.hpMul * (1 + .08 * points));
    const focus = (points: number) => (def.resource === 'focus' ? def.resourceMax : 100) + 10 * points;
    const radiance = (points: number) => (def.resource === 'radiance' ? def.resourceMax : 150) + 15 * points;
    const damage = (points: number) => (100 * mods.dmgMul * (1 + .05 * points)).toFixed(1);
    const speed = (points: number) => (def.speed * (1 + .04 * points)).toFixed(2);
    const meleePreview = (attack: AttackDef) => `${attack.name} ${meleeDurationMs(attack, attributes.speed)} → ${meleeDurationMs(attack, attributes.speed + 1)} ms`;
    const preview = {
      hp: `Base loadout HP ${loadoutHealth(attributes.hp)} → ${loadoutHealth(attributes.hp + 1)} before starting or active bonuses`,
      magic: `Focus ${focus(attributes.magic)} → ${focus(attributes.magic + 1)} · Radiance ${radiance(attributes.magic)} → ${radiance(attributes.magic + 1)}`,
      damage: `Global damage multiplier ${damage(attributes.damage)}% → ${damage(attributes.damage + 1)}% before source and target bonuses`,
      speed: `Base movement ${speed(attributes.speed)} → ${speed(attributes.speed + 1)} m/s · ${meleePreview(def.lights[0])} · ${meleePreview(def.heavy)} · signature base timing`,
    };
    return [
      ...receipt(),
      { kind: 'text', label: `Character Level ${h.level} · Mastery`, body: h.level >= MAX_MASTERY ? 'Maximum character level 30 reached.' : `${h.xp} / ${masteryXpToNext(h.level)} XP · ${Math.max(0, masteryXpToNext(h.level) - h.xp)} XP to the next character level. Mastery grows with this character’s play up to level ${MAX_MASTERY}.` },
      { kind: 'text', label: `${h.attributePoints} attribute points · ${h.marks} Pilgrim Marks`, body: 'Every character level earns one attribute point and one Mark. Attributes and learned skills apply in Campaign and Horde. Horde XP is banked when the match ends.' },
      { kind: 'text', label: 'Your training boosts', body: `Vitality +${h.attributes.hp * 8}% health · Arcana +${h.attributes.magic * 10} Focus / +${h.attributes.magic * 15} Radiance · Might +${h.attributes.damage * 5}% damage · Agility +${h.attributes.speed * 4}% movement and faster melee startup and recovery through six points.` },
      ...(['hp', 'magic', 'damage', 'speed'] as const).map(key => ({ kind: 'button' as const, id: `attribute-${key}`, label: `${({ hp: 'Vitality · +8% health', magic: 'Arcana · +10 Focus / +15 Radiance', damage: 'Might · +5% damage', speed: 'Agility · +4% speed' })[key]} · trained ${h.attributes[key]}`, hint: `${preview[key]} · costs 1 point`, disabled: h.attributePoints <= 0, action: () => { purchase(() => { if (h.attributePoints <= 0) return false; h.attributePoints--; h.attributes[key]++; return true; }); } })),
      { kind: 'button', label: 'Spend Pilgrim Marks · Skills', action: () => panel.setTab(4) },
      returnItem(),
    ];
  };
  const compareShopItem = (good: ReturnType<typeof hordeGoods>[number]) => {
    const slots: EquipSlot[] = good.slot === 'relic' ? ['relic1', 'relic2'] : [good.slot];
    const items = accessible(), gear = loadout();
    const equipped = slots.map(slot => {
      const worn = items.find(item => item.uid === gear[slot]);
      if (!worn) return 'empty slot';
      const stats = worn.affixes.map(affix => affixText(affix, worn.level)).join(' · ');
      return stats ? `${worn.name} (${stats})` : worn.name;
    });
    const gains = good.affixes.map(affix => affixText(affix)).join(' · ');
    const preview = gearShopPreview(p, hero, good, context);
    return { hint: `${gains} when equipped · currently ${equipped.join(' / ')}`, detail: preview || `${gains} when equipped` };
  };
  const temporaryPurse = (): Item[] => {
    if (context.mode !== 'campaign') return [];
    const data = modeInventories(p), ongoing = data.campaign[hero].canonicalSilver;
    if (data !== p.inventory) return [{
      kind: 'text', label: 'Guest purse · temporary',
      body: `Your guest Silver and equipment last for this visit. Your solo Campaign balance remains ${ongoing} Silver.`,
    }];
    return data.session?.replay ? [{
      kind: 'text', label: 'Replay purse · temporary',
      body: `Continue restores this attempt’s purse. Your ongoing Campaign balance remains ${ongoing} Silver. Replay purchases cannot be sold later to fund the ongoing story.`,
    }] : [];
  };
  const economy = (): Item[] => [
    ...receipt(),
    ...(context.training ? [{ kind: 'text' as const, label: 'Training', body: 'Currency exchanges are unavailable in training.' }] : exchange(hero)),
    ...temporaryPurse(),
    ...(shop && context.mode !== 'archive' ? [
      { kind: 'text' as const, label: shop, body: 'Purchases belong to this character and appear in Inventory.' },
      ...(context.mode === 'campaign' ? campaignGoods(context.point?.mission ?? campaignInventory(p, hero).point?.mission ?? 1) : hordeGoods(hero)).map((g): Button => {
        const campaign = context.mode === 'campaign', wallet = campaign ? 'Campaign Silver' : 'Horde Silver';
        const balance = characterSilver(p, hero, context.mode), preview = compareShopItem(g);
        const full = campaign ? campaignCarryFull(p, hero, context.point) : hordeCarryItems(p, hero).length >= hordeCarryCapacity(p, hero);
        const reason = context.training ? 'Purchases are unavailable in training.' : full ? 'Carry full. Make room before buying.'
          : balance < g.price ? `Need ${g.price - balance} more ${wallet}.` : '';
        return {
          kind: 'button', icon: gearIcon(g), label: `Buy ${g.name} · ${g.price} Silver`, hint: preview.hint,
          detail: `${reason || `${wallet} · ${balance} → ${balance - g.price}`} · ${preview.detail}`, disabled: !!reason,
          action: () => { if (!reason) purchase(() => campaign ? buyCampaignItem(p, hero, g.id, context.point) : buyHordeItem(p, hero, g.id, context), {}); },
        };
      }),
      { kind: 'button' as const, label: 'Inventory · equip or sell items', action: () => panel.setTab(0) },
    ] : [{ kind: 'text' as const, label: 'No shop nearby', body: context.mode === 'campaign' ? 'Visit a Campaign merchant to buy or sell for this character’s Campaign Silver.' : 'Spend Horde Silver in the Archive’s Character Supplies tab or at a Library quartermaster. Shared Archive stock uses profile Gold.' }]),
    returnItem(), ...ownershipGuide(),
  ];
  const skills = (): Item[] => {
    const h = p.heroes[hero], nodes = nodesFor(hero);
    return [
      ...receipt(),
      { kind: 'text', icon: glyphIcon('stone-dagger'), label: 'Melee execution', body: `${h.level >= EXECUTION_UNLOCK_LEVELS[hero] ? 'Unlocked' : `Unlocks at Mastery ${EXECUTION_UNLOCK_LEVELS[hero]}`} · ${EXECUTION_REQUIRED_KILLS} personal kills without taking damage charge one execution. A tempered melee weapon can finish more enemies.` },
      { kind: 'text', label: `${h.marks} Pilgrim Marks · Mastery ${h.level}`, body: 'Learn character skills here or at the Archive’s Wardens’ Gallery. Each character level awards one Mark. Higher tiers require character Mastery and a node in the preceding tier. Choose one capstone.' },
      ...branchNames(hero).flatMap((branch, index) => [
        { kind: 'text' as const, label: branch, body: `${nodes.filter(n => n.branch === index && h.nodes.includes(n.id)).length} skills learned in this branch` },
        ...nodes.filter(n => n.branch === index).flatMap(n => {
          const owned = h.nodes.includes(n.id), gate = canBuy(hero, h.nodes, n.id, h.level, h.marks);
          return [
            { kind: 'text' as const, icon: skillIcon(n), label: `${n.tier === 5 ? 'Capstone' : `Tier ${n.tier}`} · ${n.name}`, body: `${n.desc}${owned ? ' · Learned' : !gate.ok ? ` · Requires ${gate.why}` : ''}` },
            { kind: 'button' as const, id: `character-skill-${n.id}`, label: `${owned ? '✓ Learned' : 'Learn'} · ${n.name}${owned ? '' : ` · ${n.cost} Marks`}`, disabled: owned || !gate.ok, action: () => { purchase(() => { if (!canBuy(hero, h.nodes, n.id, h.level, h.marks).ok) return false; h.marks -= n.cost; h.nodes.push(n.id); return true; }); } },
          ];
        }),
      ]),
      trainingLink(), returnItem(),
    ];
  };
  panel = new MenuPanel(parent, {
    title: `${def.name} · Character`, id: 'character-inventory', wide: true, browseRows: true, sound, ...input,
    onBack: controller => { if (!cancelSale()) (controller && input?.onControllerBack ? input.onControllerBack : close)(); },
    tabs: [{ name: 'Inventory', items: () => [], content: inventory }, { name: 'Spellbook', items: spellbook }, { name: 'Combat Moves', items: combat }, { name: 'Character Level / Training', items: training }, { name: 'Skills', items: skills }, { name: 'Purse / Shop', items: economy }, ...(context.mode === 'horde' ? [{ name: 'Archive Bank', items: () => [], content: archiveBank }] : [])],
  });

  // The summary remains visible while the selected page scrolls. Styling is scoped
  // to this panel; navigation and controller prompts belong to MenuPanel.
  const doc = panel.root.ownerDocument, style = doc.createElement('style');
  style.textContent = `
    #character-inventory .bh-panel { box-sizing: border-box; }
    #character-inventory .bh-title { font-size: clamp(18px, 2.5vw, 26px); }
    #character-inventory .character-summary { display: flex; flex-wrap: wrap; gap: 12px; margin: 4px 24px 12px; }
    #character-inventory .character-summary > div { flex: 1 1 210px; padding: 10px 16px; border: 1px solid #8a6a3266; border-radius: 4px; background: #fff5d333; }
    #character-inventory .character-summary strong { display: block; font-size: 22px; color: #34200f; }
    #character-inventory .character-summary small { display: block; font-size: 15px; line-height: 1.4; color: #51361d; }
    #character-inventory .character-summary progress { display: block; width: 100%; height: 7px; margin-top: 7px; accent-color: #86491b; }
    #character-inventory .bh-tab { font-size: 12px; padding: 6px 10px; letter-spacing: .04em; }
    #character-inventory .bh-row.text { gap: 3px; margin-top: 7px; border-top: 1px solid #8a6a322b; }
    #character-inventory .bh-row { overflow-wrap: anywhere; }
    @media (max-width: 600px) {
      #character-inventory .character-summary { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); margin: 4px 12px 8px; gap: 6px; }
      #character-inventory .character-summary > div { min-width: 0; padding: 8px; }
      #character-inventory .character-summary strong { font-size: 18px; }
      #character-inventory .character-summary small { font-size: 13px; }
      #character-inventory .bh-tabs { gap: 2px; padding: 2px 8px 4px; }
      #character-inventory .bh-tab { font-size: 11px; padding: 4px 6px; }
      #character-inventory .bh-body { padding: 4px 10px 10px; }
      #character-inventory .bh-row { padding: 6px 10px; font-size: 17px; overflow-wrap: break-word; }
    }
    @media (max-height: 600px) { #character-inventory .bh-title { padding: 8px 24px 4px; } #character-inventory .character-summary { margin-bottom: 4px; gap: 4px; } #character-inventory .character-summary > div { padding: 4px 12px; } #character-inventory .character-summary strong { font-size: 18px; } }
    #character-inventory .character-summary > .character-wallet { flex-grow: 3; font-variant-numeric: tabular-nums; }
    #character-inventory .character-wallet strong { font-size: clamp(14px, 1.55vw, 18px); line-height: 1.3; text-wrap: balance; }
    @media (max-height: 500px) and (orientation: landscape) {
      #character-inventory .character-summary { display: block; margin: 0 8px 3px; }
      #character-inventory .character-summary > :first-child, #character-inventory .character-wallet small { display: none; }
      #character-inventory .character-summary > .character-wallet { padding: 2px 4px; text-align: center; }
      #character-inventory .character-wallet strong { font-size: clamp(12px, 2.2vw, 15px); }
    }
  `;
  const summary = doc.createElement('div'); summary.className = 'character-summary';
  const levelCard = doc.createElement('div'), level = doc.createElement('strong'), xp = doc.createElement('small'), meter = doc.createElement('progress');
  const purseCard = doc.createElement('div'), silver = doc.createElement('strong'), detail = doc.createElement('small');
  purseCard.className = 'character-wallet'; purseCard.setAttribute('aria-live', 'polite');
  levelCard.append(level, xp, meter); purseCard.append(silver, detail); summary.append(levelCard, purseCard);
  panel.root.append(style); panel.root.querySelector('.bh-tabs')?.before(summary);
  panel.root.setAttribute('role', 'dialog'); panel.root.setAttribute('aria-label', [input?.ownerLabel, `${def.name} character menu`].filter(Boolean).join(' · '));
  function paintSummary() {
    const h = p.heroes[hero], capped = h.level >= MAX_MASTERY;
    level.textContent = `Character Level ${h.level}`;
    xp.textContent = capped ? 'Maximum Mastery reached' : `${h.xp} / ${masteryXpToNext(h.level)} XP · ${h.attributePoints} training points`;
    meter.max = masteryXpToNext(h.level); meter.value = capped ? meter.max : Math.min(h.xp, meter.max);
    meter.setAttribute('aria-label', `${def.name} character level progress`);
    const active = context.mode === 'campaign', data = active ? modeInventories(p) : p.inventory;
    const story = data.campaign[hero], ongoing = story.canonicalSilver;
    const scope = !active ? '' : data !== p.inventory ? ' (guest)' : data.session?.replay ? ' (replay)' : '';
    const valor = input?.valor;
    silver.textContent = [
      `${h.silver.toLocaleString('en-US')} Horde Silver`,
      `${(active ? story.silver : ongoing).toLocaleString('en-US')} Campaign Silver${scope}`,
      `${p.silver.toLocaleString('en-US')} Profile Gold`,
      valor ? `${valor.amount.toLocaleString('en-US')} ${valor.name}` : context.mode === 'archive' ? 'No active run' : '',
    ].filter(Boolean).join(' · ');
    detail.textContent = `${def.name} · ${h.marks} Pilgrim ${h.marks === 1 ? 'Mark' : 'Marks'}` + (scope ? ` · Ongoing Campaign balance · ${ongoing} Silver` : ' · Silver belongs to this character.');
  }
  paintSummary();
  if (Number.isInteger(initialTab) && initialTab >= 0 && initialTab < (context.mode === 'horde' ? 7 : 6) && initialTab !== 0) panel.setTab(initialTab);
  return panel;
}
