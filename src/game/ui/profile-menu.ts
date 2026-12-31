import type { Profile } from '../meta/save';
import { modeInventoriesForRendering } from '../meta/mode-inventory';
import { HEROES, HERO_IDS, STARTER_IDS, type HeroId } from '../data/heroes';
import { affixText } from '../meta/loot';
import { MAX_RANK, masteryCap, wardenXpToNext, UNLOCKS, RECRUITS } from '../meta/progression';
import { artIcon, gearIcon, supplyIcon } from './ability-icons';
import { ARTS, canBuyArt } from '../meta/skills';
import { artShopPreview, type ShopPreviewContext } from '../shop-previews';
import { SKINS, skinUnlocked } from '../meta/skins';
import { CONSUMABLES, type ConsumableId } from '../data/consumables';
import { MenuPanel, type Item, type MenuOpts } from './menu';
import { itemOwner, ownershipGuide, silverExchange } from './ownership';
import { commitMenuTransaction, type MenuSave } from './menu-save';
import { hordeRuleStatus } from './horde-firearms-choice';
import { CAMPAIGN_MISSIONS } from '../campaign';

const savedValorFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const playableMissions = CAMPAIGN_MISSIONS.filter(mission => mission.developed);
const plannedMissionCount = CAMPAIGN_MISSIONS.length - playableMissions.length;

/** Player-wide progression. Character-owned gear is never part of the shared
 * stash, and character Silver is never spent on profile-wide purchases. */
interface ProfileMenuInput extends Pick<MenuOpts, 'ownerLabel' | 'padIndex' | 'excludePadIndex'> {
  campaign?: boolean;
  onControllerBack?: () => void;
  valor?: { name: string; amount: number };
}
export function openProfileMenu(parent: HTMLElement, p: Profile, save: MenuSave, close: () => void, sound: (id: string) => void,
  activeHero: HeroId = 'christian', previewStats?: () => ShopPreviewContext, input: ProfileMenuInput = {}): MenuPanel {
  let panel: MenuPanel;
  let exchangeHero = HERO_IDS.includes(activeHero) ? activeHero : 'christian';
  let failedArt: string | undefined;
  const balances = (hero: HeroId) => {
    const data = input.campaign ? modeInventoriesForRendering(p) : p.inventory;
    const story = data.campaign[hero];
    const silver = input.campaign ? story?.silver : story?.canonicalSilver;
    const scope = data !== p.inventory ? ' (guest)' : input.campaign && data.session?.replay ? ' (replay)' : '';
    return `${p.heroes[hero].silver.toLocaleString('en-US')} Horde Silver · ${(silver ?? 0).toLocaleString('en-US')} Campaign Silver${scope}`;
  };
  const exchange = silverExchange(p, save, () => { panel.refresh(); paintSummary(); }, sound);
  const returnItem = (): Item => ({ kind: 'button', label: 'Back', action: close });
  const roster = () => HERO_IDS.filter(hero => STARTER_IDS.includes(hero) || p.recruits.includes(hero));
  // Deduplicate before splitting by ownership so one saved UID has one home.
  const stored = () => { const seen = new Set<string>(); return p.stash.filter(it => { if (seen.has(it.uid)) return false; seen.add(it.uid); return true; }); };
  const overview = (): Item[] => {
    const heroes = roster(), savedCompletions = new Set(p.campaign?.completed ?? []);
    const completed = playableMissions.filter(mission => savedCompletions.has(mission.id));
    const next = UNLOCKS.find(u => u.available && u.rank > p.rank);
    return [
      { kind: 'text', label: `Profile Level ${p.rank} · Warden Rank`, body: p.rank >= MAX_RANK ? 'Maximum Profile Level reached.' : `${p.xp} / ${wardenXpToNext(p.rank)} XP · ${Math.max(0, wardenXpToNext(p.rank) - p.xp)} XP to Warden Rank ${p.rank + 1}. Campaign and Horde advance this same profile.` },
      { kind: 'text', label: `${p.silver} profile Gold`, body: 'PLAYER-OWNED: shared by all characters in this profile, not other player profiles. Spend Gold on Wardens’ Arts and Archive goods. Silver, character-earned gear, character levels, attributes and Pilgrim Marks are separate for each character.' },
      { kind: 'button', id: 'profile-exchange', label: 'Ownership & Currency · exchange character Silver → profile Gold', action: () => panel.setTab(4) },
      { kind: 'button', id: 'profile-arts', label: 'Wardens’ Arts · improve every character', action: () => panel.setTab(2) },
      { kind: 'text', label: 'Your progress', body: `${heroes.length} playable characters · ${ARTS.filter(a => p.arts.includes(a.id)).length} / ${ARTS.length} Wardens’ Arts · character Mastery cap ${masteryCap(p.rank)} · ${SKINS.filter(s => skinUnlocked(s, p.heroes[s.hero].level, p.skins)).length} earned appearances` },
      { kind: 'text', label: 'Campaign', body: `${completed.length} / ${playableMissions.length} playable missions completed${completed.length ? ` · ${completed.map(mission => `Mission ${String(mission.id).padStart(2, '0')}`).join(', ')}` : ''}. Completed missions remain replayable.${plannedMissionCount ? ` ${plannedMissionCount} planned missions are not yet playable.` : ''}` },
      { kind: 'text', label: 'Horde records', body: `${p.stats.runs} runs · ${p.stats.extractions} extractions · best round ${p.stats.bestRound} · ${p.stats.kills} kills · best combo ${p.stats.bestCombo}` },
      hordeRuleStatus(p),
      { kind: 'text', label: 'Archive collections', body: `${p.dust} Battle-Dust · ${p.glass} Storm Glass · ${p.codex.length} Codex entries · ${new Set(p.secrets ?? []).size} map secrets completed` },
      { kind: 'text', label: next ? `Next milestone · Warden Rank ${next.rank}` : 'All rank milestones reached', body: next ? UNLOCKS.filter(u => u.available && u.rank === next.rank).map(u => u.label).join(' · ') : 'Recruitment trials and character training may still remain.' },
      { kind: 'button', label: 'Unlocks · rank milestones and recruitment', action: () => panel.setTab(3) },
      { kind: 'button', id: 'profile-inventory', label: 'Shared Inventory · gear and collections', action: () => panel.setTab(1) },
      returnItem(),
    ];
  };
  const inventory = (): Item[] => {
    const items = stored(), shared = items.filter(it => !it.owner);
    const belt = Object.entries(p.belt).filter(([, count]) => Number.isFinite(count) && count > 0);
    const appearances = SKINS.filter(s => skinUnlocked(s, p.heroes[s.hero].level, p.skins));
    return [
      { kind: 'text', label: `Shared Inventory · ${shared.length} shared gear items`, body: 'Unowned legacy gear and unowned Archive purchases are shared across characters. Equip or sell them from a compatible character’s Inventory. Character-owned rewards stay in their owner’s Inventory.' },
      returnItem(),
      { kind: 'text', label: 'Shared belt supplies', body: 'Extra consumables purchased at the Farmers’ Stalls for a future run. This is the profile reserve; your current run’s belt is tracked separately.' },
      ...belt.map(([id, count]): Item => { const good = CONSUMABLES[id as ConsumableId]; return { kind: 'text', icon: supplyIcon(id), label: `${good?.name ?? id} × ${count}`, body: good?.desc ?? 'Saved profile supply' }; }),
      ...(!belt.length ? [{ kind: 'text' as const, label: 'No reserve supplies', body: 'Visit the Farmers’ Stalls in the Archive to buy extra belt supplies with profile Gold.' }] : []),
      { kind: 'text', label: 'Shared gear and accessories', body: `${shared.filter(it => it.slot === 'relic').length} relics · ${shared.filter(it => it.slot === 'attunement').length} attunements · unlimited storage` },
      ...(!shared.length ? [{ kind: 'text' as const, label: 'No shared gear', body: 'Character-owned rewards are listed only in their owner’s Inventory.' }] : []),
      ...shared.map((it): Item => {
        const equippedBy = HERO_IDS.filter(hero => Object.values(p.equipped[hero]).includes(it.uid));
        return { kind: 'text', icon: gearIcon(it), label: `${it.name}${it.campaign?.essential ? ' · CAMPAIGN STORY ITEM' : ''}`, body: [
          itemOwner(it), `${it.slot} · ${it.rarity}${it.level ? ` · upgrade +${it.level}` : ''}`,
          ...it.affixes.map(a => affixText(a, it.level)),
          it.hero && `Attuned to ${HEROES[it.hero].name}`, it.campaign && `Mission ${it.campaign.mission} reward`,
          equippedBy.length && `Equipped by ${equippedBy.map(hero => HEROES[hero].name).join(', ')}`,
        ].filter(Boolean).join(' · ') };
      }),
      { kind: 'text', label: `Earned appearances · ${appearances.length}`, body: 'Profile collection unlocked through each character’s Mastery or map secrets. Appearance selection stays at the Archive.' },
      ...appearances.map((skin): Item => ({ kind: 'text', label: `${skin.name} · ${HEROES[skin.hero].name}`, body: skin.source })),
      ...(!appearances.length ? [{ kind: 'text' as const, label: 'No earned appearances yet', body: 'Train your characters and explore map secrets to grow this collection.' }] : []),
    ];
  };
  const arts = (): Item[] => [
    { kind: 'text', label: `Wardens’ Arts · ${p.silver} Gold`, body: 'Permanent profile-wide improvements for every character in Campaign and Horde. Purchases use profile Gold and the existing Warden Rank and prerequisite gates.' },
    ...ARTS.flatMap(a => {
      const owned = p.arts.includes(a.id), gate = canBuyArt(p.arts, a.id, p.rank, p.silver);
      const preview = artShopPreview(p, activeHero, a, owned ? undefined : previewStats?.());
      return [
        { kind: 'text' as const, icon: artIcon(a.id), label: a.name, body: `${a.desc} · Warden Rank ${a.rank}${a.requires ? ` · Prerequisite: ${ARTS.find(other => other.id === a.requires)!.name}` : ''}${owned ? ' · Learned for all characters' : !gate.ok ? ` · Requires ${gate.why}` : ''}${preview ? ' · ' + preview : ''}` },
        { kind: 'button' as const, id: `profile-art-${a.id}`, label: `${owned ? '✓ Learned' : 'Learn'} · ${a.name}${owned ? '' : ` · ${a.silver} Gold`}`,
          detail: failedArt === a.id ? 'Could not save this Art. Your Gold was restored. Try again.' : undefined,
          disabled: owned || !gate.ok, action: () => {
          if (!canBuyArt(p.arts, a.id, p.rank, p.silver).ok) return;
          const gold = p.silver;
          p.silver -= a.silver; p.arts.push(a.id); failedArt = undefined;
          try { commitMenuTransaction(save); }
          catch {
            p.silver = gold; p.arts.pop(); failedArt = a.id; sound('ui.error');
          }
          panel.refresh(); paintSummary();
        } },
      ];
    }),
    returnItem(),
  ];
  const unlocks = (): Item[] => [
    { kind: 'text', label: `Warden Rank ${p.rank} · shared progression`, body: 'Rank opens systems and recruitment trials. Recruits also require their trial; unfinished arenas remain coming soon at every rank.' },
    returnItem(),
    ...UNLOCKS.map((u): Item => {
      const recruit = u.kind === 'hero' ? RECRUITS.find(r => `hero_${r.hero}` === u.id) : undefined;
      const state = !u.available ? 'Coming soon' : recruit && p.recruits.includes(recruit.hero) ? 'Recruited' : p.rank < u.rank ? 'Locked' : recruit ? 'Trial available' : 'Unlocked';
      return { kind: 'text', label: `${state} · ${u.label}`, body: `Warden Rank ${u.rank}${recruit ? ` · ${recruit.trial}${recruit.progress ? ` · ${recruit.progress(p)}` : ''}${recruit.proxy ? ` · ${recruit.proxy}` : ''}` : ''}${u.kind === 'pack' ? ' · Legacy carry-pack milestone; item storage is unlimited' : ''}` };
    }),
    { kind: 'text', label: 'Characters · progression and owned inventory overview', body: 'Read-only stored-item totals for each playable character. These items belong to that character and are excluded from Shared Inventory; the counts below exclude unowned legacy gear and items carried in the current run.' },
    ...roster().map((hero): Item => {
      const h = p.heroes[hero], owned = stored().filter(it => it.owner === hero);
      const equipped = owned.filter(it => Object.values(p.equipped[hero]).includes(it.uid)).length;
      return { kind: 'text', label: HEROES[hero].name, body: `Character Level ${h.level} · ${h.xp} XP · ${h.attributePoints} training points · ${h.marks} Pilgrim Marks · ${balances(hero)} · ${owned.length} owned items (${equipped} equipped)` };
    }),
  ];
  const currencies = (): Item[] => [
    { kind: 'text', label: `Lifetime Horde Valor · ${savedValorFormat.format(p.stats.savedValor)}`, body: 'This profile record includes Valor you spent in completed runs. Only current run Valor can be spent.' },
    { kind: 'text', label: 'Choose whose Horde Silver to exchange', body: 'Only Horde Silver can become profile Gold. Campaign Silver stays in the story. Changing the source leaves your active character unchanged.' },
    { kind: 'choice', label: 'Silver source character', get: () => exchangeHero, set: value => { if (HERO_IDS.includes(value as HeroId)) exchangeHero = value as HeroId; }, options: HERO_IDS.map(hero => ({ v: hero, label: `${HEROES[hero].name} · ${p.heroes[hero].silver} Horde Silver` })) },
    ...exchange(exchangeHero), returnItem(), ...ownershipGuide(),
  ];
  const { ownerLabel, padIndex, excludePadIndex } = input;
  panel = new MenuPanel(parent, { title: 'Player Profile', id: 'profile-menu', wide: true, sound, ownerLabel, padIndex, excludePadIndex,
    browseRows: true, onBack: controller => (controller && input.onControllerBack ? input.onControllerBack : close)(), tabs: [
    { name: 'Profile Level', items: overview }, { name: 'Shared Inventory', items: inventory },
    { name: 'Wardens’ Arts', items: arts }, { name: 'Unlocks / Progression', items: unlocks },
    { name: 'Ownership & Currency', items: currencies },
  ] });
  const doc = panel.root.ownerDocument, style = doc.createElement('style');
  style.textContent = `
    #profile-menu .bh-panel { box-sizing: border-box; }
    #profile-menu .bh-title { font-size: clamp(20px, 2.5vw, 28px); }
    #profile-menu .profile-summary { display: flex; flex-wrap: wrap; gap: 12px; margin: 4px 24px 12px; }
    #profile-menu .profile-summary > div { flex: 1 1 210px; padding: 10px 16px; border: 1px solid #8a6a3266; border-radius: 4px; background: #fff5d333; }
    #profile-menu .profile-summary strong { display: block; font-size: 22px; color: #34200f; }
    #profile-menu .profile-summary small { display: block; font-size: 15px; line-height: 1.4; color: #51361d; }
    #profile-menu .profile-summary progress { display: block; width: 100%; height: 7px; margin-top: 7px; accent-color: #86491b; }
    #profile-menu .profile-character-wallet { margin: 0 12px 6px; text-align: center; color: #332010; font-size: 16px; font-weight: 600; }
    #profile-menu .bh-row.text { gap: 3px; margin-top: 7px; border-top: 1px solid #8a6a322b; }
    #profile-menu .bh-row { overflow-wrap: anywhere; }
    #profile-menu .bh-tab { font-size: 13px; letter-spacing: .04em; }
    @media (max-width: 600px) {
      #profile-menu .profile-summary { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); margin: 4px 12px 8px; gap: 6px; }
      #profile-menu .profile-summary > div { min-width: 0; padding: 8px; }
      #profile-menu .profile-summary strong { font-size: 18px; }
      #profile-menu .profile-summary small { font-size: 13px; }
      #profile-menu .bh-tabs { gap: 2px; padding: 2px 8px 4px; }
      #profile-menu .bh-tab { font-size: 11px; padding: 4px 6px; }
      #profile-menu .bh-body { padding: 4px 10px 10px; }
      #profile-menu .bh-row { padding: 6px 10px; font-size: 17px; }
      #profile-menu .bh-row:not(.text) { flex-direction: column; align-items: flex-start; gap: 4px; }
      #profile-menu .bh-row .l, #profile-menu .bh-row .v { min-width: 0; max-width: 100%; white-space: normal; overflow-wrap: break-word; }
    }
    @media (max-height: 600px) { #profile-menu .bh-title { padding: 8px 24px 4px; } #profile-menu .profile-summary { margin-bottom: 4px; gap: 4px; } #profile-menu .profile-summary > div { padding: 4px 12px; } #profile-menu .profile-summary strong { font-size: 18px; } }
    @media (max-height: 500px) {
      #profile-menu .profile-summary { display: flex; flex-wrap: nowrap; margin: 0 8px; }
      #profile-menu .profile-summary > div { padding: 2px 4px; }
      #profile-menu .profile-summary small, #profile-menu .profile-summary progress { display: none; }
      #profile-menu .profile-summary strong, #profile-menu .profile-character-wallet { font-size: 14px; }
      #profile-menu .profile-character-wallet { margin: 3px 8px; }
      #profile-menu .bh-rule { display: none; }
    }
  `;
  const summary = doc.createElement('div'); summary.className = 'profile-summary';
  const levelCard = doc.createElement('div'), level = doc.createElement('strong'), xp = doc.createElement('small'), meter = doc.createElement('progress');
  const purseCard = doc.createElement('div'), gold = doc.createElement('strong'), detail = doc.createElement('small');
  levelCard.append(level, xp, meter); purseCard.append(gold, detail); summary.append(levelCard, purseCard);
  const character = doc.createElement('div'); character.className = 'profile-character-wallet';
  character.setAttribute('aria-live', 'polite');
  panel.root.append(style); panel.root.querySelector('.bh-tabs')?.before(summary, character);
  function paintSummary() {
    level.textContent = `Profile Level ${p.rank} · Warden Rank`;
    xp.textContent = p.rank >= MAX_RANK ? 'Maximum Warden Rank reached' : `${p.xp} / ${wardenXpToNext(p.rank)} XP to the next rank`;
    meter.max = wardenXpToNext(p.rank); meter.value = p.rank >= MAX_RANK ? meter.max : Math.min(p.xp, meter.max);
    meter.setAttribute('aria-label', 'Profile level progress');
    gold.textContent = `${p.silver.toLocaleString('en-US')} Gold · Profile`;
    detail.textContent = 'Shared by every character on this save';
    const run = input.valor ? ` · ${input.valor.amount.toLocaleString('en-US')} ${input.valor.name}` : '';
    character.textContent = `${HEROES[activeHero].name} · ${balances(activeHero)}${run}`;
  }
  paintSummary();
  return panel;
}
