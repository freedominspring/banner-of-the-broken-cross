// Save data (§21.13): one versioned profile in localStorage (also the Tauri webview's storage), with migration,
// corruption recovery (the bad blob is kept under a backup key) and export/import as a checksummed text code.
import { HERO_IDS, type HeroId } from '../data/heroes';
import type { Item, EquipSlot } from './loot';
import { emptyChallenges, type ChallengeState } from './challenges';
import { emptyLeaderboards, sanitizeLeaderboards, type Leaderboards } from './leaderboard';
import type { HuntSave } from '../mission-two-hunt';
import { defaultCombatLoadout, sanitizeCombatLoadout, type HeroCombatLoadout } from './combat-loadout';
import { sanitizeHealingXp } from '../healing';
import { sanitizeCarryCapacityTiers } from './carry-capacity';
import { campaignDefinition } from '../campaign';
import { emptyModeInventories, migrateModeInventories, type ModeInventories } from './mode-inventory';
import { hordeFirearmRule, type HordeFirearmsRule } from './horde-firearms';
export { hordeFirearmRule, type HordeFirearmsRule } from './horde-firearms';
export interface CampaignCheckpoint { scene: number; beat: number; hunt?: HuntSave; choices?: Record<string, string>; discoveries?: string[]; position?: [number, number]; party?: { charge: number; lit: boolean; carrying: boolean; following: boolean; dismissed: boolean }; [key: string]: unknown }
export const SAVE_KEY = 'barbelo.profile', BACKUP_KEY = 'barbelo.profile.bak', SAVE_VERSION = 4;
export const SAVE_SLOTS_KEY = 'barbelo.save-slots.v1', SAVE_SLOT_COUNT = 3;
export const slotBackupKey = (slot: number) => `barbelo.profile.slot-${slot + 1}.bak`;
export interface HeroAttributes { hp: number; magic: number; damage: number; speed: number }
export interface HeroProgress { level: number; xp: number; healingXp: number; marks: number; nodes: string[]; respecs: number; skin: string; attributes: HeroAttributes; attributePoints: number; silver: number; combatLoadout: HeroCombatLoadout }
export interface MarketState { tick: number; demand: Record<string, number>; listings: Listing[]; stock: Item[]; stockTick: number; day: string; daySales: number; hubSeconds: number }
export interface Listing { item: Item; ask: number; listedTick: number; bids: number[]; sold?: number }
export interface Profile {
  version: number; created: number; updated: number;
  /** `silver` is the legacy serialized name of profile-wide GOLD. Keeping this
   * key preserves old exports and the Archive economy without a lossy migration. */
  rank: number; xp: number; silver: number; dust: number; glass: number;
  carryCapacityTiers: number;
  /** Permanent first-entry rule for this save’s Horde runs. */
  hordeFirearms?: HordeFirearmsRule;
  heroes: Record<HeroId, HeroProgress>; arts: string[];
  stash: Item[]; equipped: Record<HeroId, Partial<Record<EquipSlot, string>>>;
  /** Legacy stash/equipped keys remain the Archive bank/loadout. Story storage
   * and persisted Horde carry are separate; hero Silver is Horde/Archive only. */
  inventory: ModeInventories;
  skins: string[]; market: MarketState;
  /** persistent belt: extra consumables carried into the next run (bought at the Farmers' Stalls) */
  belt: Record<string, number>;
  /** codex entries recorded across all runs (Salome's Desk) */ codex: string[]; challenges: ChallengeState;
  /** recruit heroes unlocked by Rank gate + trial (§6, §14.3) */ recruits: string[];
  stats: { runs: number; extractions: number; bestRound: number; kills: number; bestCombo: number; savedValor: number; revealedKills?: number; backstabs?: number; hordeExtractionClaims?: Partial<Record<HeroId, 5 | 10>> };
  /** v4: local leaderboards (§27.3) and a random id so entries can be told apart on a future online board */ leaderboards: Leaderboards; profileId: string;
  /** Walter's lock wheel set to PERSON at Cage Fourteen */ walterAsked?: boolean;
  /** §7 companions picked at the Bronze Doors (heroes; the one you play is skipped) */ companions?: HeroId[];
  /** §16 Omens picked at the Bronze Doors */ omens?: string[];
  /** §17.2 Map Secrets completed ('dispersed', 'strip_library') */ secrets?: string[];
  /** Weekly Pilgrimage: this week's best, and the week the next run is signed up for */ pilgrimage?: import('./pilgrimage').PilgrimageState; pilgrimNext?: string;
  /** §6 the recruitment set piece the next run opens with */ setPieceNext?: 'aseel_ledge';
  /** Campaign uses the same heroes. Milestone receipts only tune replay XP. */ campaign?: { completed: number[]; rewarded?: string[]; checkpoints?: Record<string, CampaignCheckpoint> };
  /** §13.3 Commissions on order */ commissions?: import('./commissions').Commission[];
  lastRun?: { xp: number; silver: number; rankUps: number; items: string[]; masteryUps: number };
}
const newProfileId = (now: number) => `p${now.toString(36)}${Math.floor(Math.random() * 36 ** 6).toString(36).padStart(6, '0')}`;
const hero = (id: HeroId): HeroProgress => ({ level: 1, xp: 0, healingXp: 0, marks: 1, nodes: [], respecs: 0, skin: 'default', attributes: { hp: 0, magic: 0, damage: 0, speed: 0 }, attributePoints: 0, silver: 0, combatLoadout: defaultCombatLoadout(id) });
export function newProfile(now = Date.now()): Profile {
  return { version: SAVE_VERSION, created: now, updated: now, rank: 1, xp: 0, silver: 250, dust: 0, glass: 0, carryCapacityTiers: 0,
    heroes: Object.fromEntries(HERO_IDS.map(h => [h, hero(h)])) as Record<HeroId, HeroProgress>, arts: [], stash: [], equipped: Object.fromEntries(HERO_IDS.map(h => [h, {}])) as Profile['equipped'],
    inventory: emptyModeInventories(), skins: [], belt: {}, codex: [], challenges: emptyChallenges(), recruits: [], market: { tick: 0, demand: {}, listings: [], stock: [], stockTick: -1, day: '', daySales: 0, hubSeconds: 0 },
    stats: { runs: 0, extractions: 0, bestRound: 0, kills: 0, bestCombo: 0, savedValor: 0 }, leaderboards: emptyLeaderboards(), profileId: newProfileId(now), campaign: { completed: [] } };
}
/** bring an older or partial profile up to the current shape (unknown fields are kept) */
export function migrate(raw: any): Profile {
  const base = newProfile(raw?.created ?? Date.now()); if (!raw || typeof raw !== 'object') return base;
  const p: any = { ...base, ...raw };
  if ((raw.version ?? 1) < 2) { p.skins = raw.skins ?? []; p.market = { ...base.market, ...(raw.market ?? {}) }; } // v1 had no market/skins
  p.heroes = { ...base.heroes }; for (const h of Object.keys(base.heroes) as HeroId[]) {
    p.heroes[h] = { ...hero(h), ...(raw.heroes?.[h] ?? {}) };
    p.heroes[h].attributes = { ...hero(h).attributes, ...(raw.heroes?.[h]?.attributes ?? {}) };
    p.heroes[h].combatLoadout = sanitizeCombatLoadout(h, raw.heroes?.[h]?.combatLoadout);
    p.heroes[h].healingXp = sanitizeHealingXp(p.heroes[h].healingXp);
    for (const k of ['hp', 'magic', 'damage', 'speed'] as const) p.heroes[h].attributes[k] = Number.isFinite(p.heroes[h].attributes[k]) ? Math.max(0, Math.floor(p.heroes[h].attributes[k])) : 0;
    p.heroes[h].attributePoints = Number.isFinite(p.heroes[h].attributePoints) ? Math.max(0, Math.floor(p.heroes[h].attributePoints)) : 0;
    p.heroes[h].silver = Number.isFinite(p.heroes[h].silver) ? Math.max(0, Math.floor(p.heroes[h].silver)) : 0;
  }
  p.equipped = { ...base.equipped, ...(raw.equipped ?? {}) }; p.market = { ...base.market, ...(p.market ?? {}) }; p.stats = { ...base.stats, ...(raw.stats ?? {}) }; p.belt = { ...(raw.belt ?? {}) };
  if (!Number.isSafeInteger(p.stats.savedValor) || p.stats.savedValor < 0) p.stats.savedValor = 0;
  // v0.28 paid a first-wave XP advance. Keep earned XP and retire the old debt.
  delete p.stats.firstRecordXpAdvance;
  const extractionClaims = p.stats.hordeExtractionClaims;
  if (extractionClaims && typeof extractionClaims === 'object') {
    p.stats.hordeExtractionClaims = Object.fromEntries(HERO_IDS.flatMap(hero => {
      const round = extractionClaims[hero];
      return round === 5 || round === 10 ? [[hero, round]] : [];
    }));
  } else delete p.stats.hordeExtractionClaims;
  for (const k of ['rank', 'xp', 'silver', 'dust', 'glass'] as const) if (!Number.isFinite(p[k]) || p[k] < 0) p[k] = base[k];
  p.rank = Math.max(1, Math.min(60, Math.floor(p.rank))); if (!Array.isArray(p.stash)) p.stash = []; if (!Array.isArray(p.arts)) p.arts = [];
  if (!Array.isArray(p.codex)) p.codex = []; if (!Array.isArray(p.recruits)) p.recruits = []; p.challenges = { ...emptyChallenges(), ...(raw.challenges ?? {}) };
  p.leaderboards = sanitizeLeaderboards(raw.leaderboards); if (typeof p.profileId !== 'string' || !p.profileId) p.profileId = base.profileId;
  if (!Array.isArray(p.companions)) p.companions = []; else p.companions = p.companions.filter((h: unknown) => typeof h === 'string' && (HERO_IDS as string[]).includes(h)).slice(0, 2);
  if (!Array.isArray(p.commissions)) p.commissions = [];
  if (!p.campaign || typeof p.campaign !== 'object') p.campaign = { completed: [] };
  else {
    const rawCampaign: unknown[] = Array.isArray(p.campaign.completed) ? p.campaign.completed as unknown[] : [];
    const ids = rawCampaign.filter((x): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 1 && x <= 80).map(x => Math.floor(x));
    const rewarded = Array.isArray(p.campaign.rewarded) ? p.campaign.rewarded.filter((x: unknown): x is string => typeof x === 'string' && x.length < 180).slice(0, 20000) : [];
    const checkpoints: Record<string, CampaignCheckpoint> = {};
    for (const id of Object.keys(p.campaign.checkpoints ?? {})) {
      const definition = campaignDefinition(Number(id));
      if (!definition || String(definition.id) !== id) continue;
      const c = p.campaign.checkpoints?.[id];
      if (!c || !Number.isInteger(c.scene) || c.scene < 0 || c.scene >= definition.stages.length || !Number.isInteger(c.beat) || c.beat < 0 || c.beat > 300) continue;
      // New missions can carry bounded JSON state without save.ts depending on
      // their simulation classes. Known checkpoint fields retain stricter rules.
      const extras = Object.fromEntries(Object.entries(c).filter(([key]) => !['scene', 'beat', 'hunt', 'choices', 'discoveries', 'position', 'party'].includes(key)).map(([key, value]) => [key, checkpointData(value)]).filter(([key, value]) => typeof key === 'string' && key.length < 180 && value !== undefined));
      checkpoints[id] = { ...extras, scene: c.scene, beat: c.beat };
      if (c.choices && typeof c.choices === 'object' && !Array.isArray(c.choices)) checkpoints[id].choices = Object.fromEntries(Object.entries(c.choices).filter(([key, value]) => key.length < 180 && typeof value === 'string' && value.length < 80).slice(0, 30)) as Record<string, string>;
      if (Array.isArray(c.discoveries)) checkpoints[id].discoveries = [...new Set<string>(c.discoveries.filter((value: unknown): value is string => typeof value === 'string' && value.length < 180))].slice(0, 200);
      if (Array.isArray(c.position) && c.position.length === 2 && c.position.every((value: unknown) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) < 10000)) checkpoints[id].position = [c.position[0], c.position[1]];
      if (c.party && Number.isFinite(c.party.charge) && ['lit', 'carrying', 'following', 'dismissed'].every(key => typeof c.party[key] === 'boolean')) checkpoints[id].party = { charge: Math.max(0, Math.min(100, c.party.charge)), lit: c.party.lit, carrying: c.party.carrying, following: c.party.following, dismissed: c.party.dismissed };
      const h = c.hunt;
      if (id === '2' && h && Array.isArray(h.cleared) && Array.isArray(h.actions) && Array.isArray(h.checkpoint) && h.checkpoint.length === 2 && h.checkpoint.every((n: unknown) => typeof n === 'number' && Number.isFinite(n)) && Math.abs(h.checkpoint[0]) < 390 && h.checkpoint[1] >= -10 && h.checkpoint[1] < 640) {
        checkpoints[id].hunt = {
          cleared: h.cleared.filter((v: unknown) => typeof v === 'string').slice(0, 20),
          actions: h.actions.filter((v: unknown) => typeof v === 'string').slice(0, 30),
          checkpoint: [h.checkpoint[0], h.checkpoint[1]], defeated: h.defeated === true,
          ...(['rescue', 'scout'].includes(h.choice) ? { choice: h.choice } : {}),
          ...(Array.isArray(h.villageGuards) ? { villageGuards: [...new Set<number>(h.villageGuards.filter((v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 16))].slice(0, 6) } : {}),
        };
      }
    }
    p.campaign = { completed: ids.filter((x, i, a) => a.indexOf(x) === i).sort((a, b) => a - b), ...(Array.isArray(p.campaign.rewarded) ? { rewarded: [...new Set(rewarded)] } : {}), ...(Object.keys(checkpoints).length ? { checkpoints } : {}) };
  }
  if (p.pilgrimage && (typeof p.pilgrimage.week !== 'string' || typeof p.pilgrimage.best !== 'number')) delete p.pilgrimage;
  if (!Array.isArray(p.secrets)) p.secrets = []; else p.secrets = p.secrets.filter((x: unknown) => typeof x === 'string');
  if (!Array.isArray(p.omens)) p.omens = []; else p.omens = p.omens.filter((x: unknown) => typeof x === 'string');
  p.carryCapacityTiers = sanitizeCarryCapacityTiers(raw.carryCapacityTiers);
  migrateModeInventories(p, raw.inventory);
  const hordeRule = hordeFirearmRule(p);
  if (hordeRule) p.hordeFirearms = hordeRule;
  else delete p.hordeFirearms;
  p.version = SAVE_VERSION; return p as Profile;
}

function checkpointData(value: unknown, depth = 0): unknown {
  if (depth > 8) return undefined;
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
  if (typeof value === 'string') return value.length <= 1000 ? value : undefined;
  if (Array.isArray(value)) return value.slice(0, 300).map(v => checkpointData(v, depth + 1)).filter(v => v !== undefined);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([key]) => key.length < 180 && !['__proto__', 'constructor', 'prototype'].includes(key)).slice(0, 100).map(([key, v]) => [key, checkpointData(v, depth + 1)]).filter(([, v]) => v !== undefined));
  return undefined;
}
type Store = Pick<Storage, 'getItem' | 'setItem'>;
const browserStore = (): Store | null => typeof localStorage !== 'undefined' ? localStorage : null;
export interface SaveSlots { version: 1; active: number; profiles: (Profile | null)[] }
type EncodedProfile = Pick<Profile, 'profileId' | 'hordeFirearms'> & { json: string };
interface EncodedSlots { text: string; active: number; profiles: (EncodedProfile | null)[] }
// Cache only immutable serialized data, never a mutable profile that a caller
// could change between saves. A different slot selection, import, restore or
// external writer invalidates this shortcut on the very next autosave.
const committedSlots = new WeakMap<Store, EncodedSlots>();
const encodeProfile = (p: Profile): EncodedProfile => ({
  profileId: p.profileId, hordeFirearms: p.hordeFirearms, json: JSON.stringify(p),
});
const validSlot = (slot: number) => Number.isInteger(slot) && slot >= 0 && slot < SAVE_SLOT_COUNT;

/** The slot record is authoritative. Read the original profile key only for
 * pre-slot saves or recovery from unreadable slot metadata. */
export function loadSaveSlots(s: Store | null = browserStore()): SaveSlots {
  const slots: SaveSlots = { version: 1, active: 0, profiles: Array.from({ length: SAVE_SLOT_COUNT }, () => null) };
  if (!s) return slots;
  const text = s.getItem(SAVE_SLOTS_KEY);
  if (text) {
    try {
      const raw = JSON.parse(text);
      if (raw.version !== 1 || !Array.isArray(raw.profiles)) throw new Error('Invalid save slots');
      slots.active = validSlot(raw.active) ? raw.active : 0;
      slots.profiles = slots.profiles.map((_, i) => storedProfile(raw.profiles[i], i));
      return slots;
    } catch { s.setItem(`${SAVE_SLOTS_KEY}.bak`, text); }
  }
  const legacy = s.getItem(SAVE_KEY);
  if (legacy) {
    try {
      const profile = storedProfile(JSON.parse(legacy), 0);
      if (!profile) throw new Error('Invalid profile');
      slots.active = 0;
      slots.profiles[0] = profile;
    } catch { s.setItem(BACKUP_KEY, legacy); }
  }
  return slots;
}

function storedProfile(raw: unknown, slot: number): Profile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const profile = raw as Partial<Profile>;
  if (typeof profile.profileId === 'string' && profile.profileId) return migrate(profile);
  // Pre-ID saves must retain the same identity until the first canonical write.
  return migrate({ ...profile, profileId: `legacy-${slot + 1}-${fnv(JSON.stringify(profile))}` });
}

function uniqueProfileSlot(slots: SaveSlots | EncodedSlots, profileId: string): number {
  const index = slots.profiles.findIndex(p => p?.profileId === profileId);
  return index >= 0 && !slots.profiles.some((p, i) => i !== index && p?.profileId === profileId) ? index : -1;
}

export function profileSaveSlot(profileId: string, s: Store | null = browserStore()): number | null {
  const index = uniqueProfileSlot(loadSaveSlots(s), profileId);
  return index < 0 ? null : index;
}

export class SaveSlotConflict extends Error {}

function writeSaveSlot(slots: SaveSlots | EncodedSlots, slot: number, p: Profile, s: Store | null) {
  const updated = p.updated;
  p.updated = Date.now();
  if (!s) return;
  let encoded: EncodedProfile;
  try {
    encoded = encodeProfile(p);
    const profiles = 'text' in slots ? slots.profiles.slice()
      : slots.profiles.map((other, i) => other && i !== slot ? encodeProfile(other) : null);
    profiles[slot] = encoded;
    // Only previously JSON-encoded fields and the validated slot index enter
    // this record. Each profile, including the legacy mirror, is encoded once.
    const text = `{"version":1,"active":${slots.active},"profiles":[${profiles.map(entry => entry?.json ?? 'null').join(',')}]}`;
    s.setItem(SAVE_SLOTS_KEY, text);
    committedSlots.set(s, { text, active: slots.active, profiles });
  }
  catch (error) { p.updated = updated; throw error; }
  if (slot === slots.active) {
    // Old readers can still use the mirror. A failed mirror write cannot undo
    // the committed slot record or cause callers to roll back successful saves.
    try { s.setItem(SAVE_KEY, encoded.json); } catch { /* canonical slot already saved */ }
  }
}

function replaceSlotWithBackup(slots: SaveSlots, slot: number, replacement: Profile, s: Store | null) {
  const current = slots.profiles[slot], key = slotBackupKey(slot);
  const priorBackup = current ? s?.getItem(key) : null;
  if (current) s?.setItem(key, JSON.stringify(current));
  try { writeSaveSlot(slots, slot, replacement, s); }
  catch (error) {
    // Keep an older recovery copy if the replacement itself did not commit.
    if (priorBackup != null) try { s?.setItem(key, priorBackup); } catch { /* current slot still holds the live profile */ }
    throw error;
  }
}

export function selectSaveSlot(slot: number, s: Store | null = browserStore()): Profile | null {
  if (!validSlot(slot)) return null;
  const slots = loadSaveSlots(s), p = slots.profiles[slot];
  if (!p) return null;
  slots.active = slot;
  writeSaveSlot(slots, slot, p, s);
  return p;
}

/** Only call after confirming replacement of an occupied slot. */
export function createSaveSlot(slot: number, s: Store | null = browserStore()): Profile {
  if (!validSlot(slot)) throw new Error('Invalid save slot');
  const slots = loadSaveSlots(s), p = newProfile();
  slots.active = slot;
  replaceSlotWithBackup(slots, slot, p, s);
  return p;
}

/** Create a profile for a co-op player without changing the active solo slot. */
export function createProfileInSlot(slot: number, s: Store | null = browserStore()): Profile {
  if (!validSlot(slot)) throw new Error('Invalid save slot');
  const slots = loadSaveSlots(s), p = newProfile();
  replaceSlotWithBackup(slots, slot, p, s);
  return p;
}

export function loadSlotBackup(slot: number, s: Store | null = browserStore()): Profile | null {
  if (!validSlot(slot)) return null;
  try { return storedProfile(JSON.parse(s?.getItem(slotBackupKey(slot)) ?? 'null'), slot); }
  catch { return null; }
}

function checkReplacementIdentity(slots: SaveSlots, slot: number, replacement: Profile) {
  if (slots.profiles.some((p, i) => i !== slot && p?.profileId === replacement.profileId)) {
    throw new SaveSlotConflict('This profile already belongs to another save slot. Load that slot to replace it.');
  }
}

export function restoreSlotBackup(slot: number, s: Store | null = browserStore()): Profile | null {
  const backup = loadSlotBackup(slot, s);
  if (!backup) return null;
  const slots = loadSaveSlots(s), current = slots.profiles[slot];
  checkReplacementIdentity(slots, slot, backup);
  // Swap the backup and current save; restoring is also recoverable.
  if (current?.profileId === backup.profileId && current.hordeFirearms) backup.hordeFirearms = current.hordeFirearms;
  slots.active = slot;
  replaceSlotWithBackup(slots, slot, backup, s);
  return backup;
}

/** Replace the reviewed destination without letting a foreign profile ID
 * route the import to a different slot. The destination must still be owned
 * by the profile that was open when the import was requested. */
export function importIntoSaveSlot(slot: number, expectedProfileId: string, imported: Profile, s: Store | null = browserStore()): Profile {
  if (!validSlot(slot)) throw new SaveSlotConflict('Choose a valid save slot before importing.');
  const slots = loadSaveSlots(s), current = slots.profiles[slot];
  if (!current || current.profileId !== expectedProfileId) {
    throw new SaveSlotConflict('That save slot changed. Reload the profile before importing.');
  }
  const replacement = migrate(structuredClone(imported));
  checkReplacementIdentity(slots, slot, replacement);
  if (current.profileId === replacement.profileId && current.hordeFirearms) replacement.hordeFirearms = current.hordeFirearms;
  replaceSlotWithBackup(slots, slot, replacement, s);
  return replacement;
}

export function loadProfile(s: Store | null = browserStore()): Profile {
  const slots = loadSaveSlots(s);
  return slots.profiles[slots.active] ?? newProfile();
}

export function saveProfile(p: Profile, s: Store | null = browserStore()) {
  const cached = s && committedSlots.get(s);
  const slots = cached && cached.text === s!.getItem(SAVE_SLOTS_KEY) ? cached : loadSaveSlots(s);
  const owner = uniqueProfileSlot(slots, p.profileId);
  if (owner < 0 && slots.profiles.some(Boolean)) {
    throw new SaveSlotConflict('This profile no longer has a unique save slot. Reload the save before continuing.');
  }
  const storedChoice = slots.profiles[owner]?.hordeFirearms;
  if (storedChoice) p.hordeFirearms = storedChoice;
  // A run belongs to its original slot even when another save is now selected.
  writeSaveSlot(slots, owner < 0 ? slots.active : owner, p, s);
}
/** The first acknowledged choice wins, including across stale loaded copies. */
export function chooseHordeFirearms(profile: Profile, choice: HordeFirearmsRule, persist: (p: Profile) => void = saveProfile): boolean {
  if (choice !== 'enabled' && choice !== 'disabled' || hordeFirearmRule(profile)) return false;
  profile.hordeFirearms = choice;
  try { persist(profile); }
  catch { delete profile.hordeFirearms; return false; }
  return profile.hordeFirearms === choice;
}
// export / import: base64 of the JSON with an FNV-1a checksum, so a mangled paste is rejected rather than half-loaded
const fnv = (t: string) => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
const b64e = (t: string) => { const u = new TextEncoder().encode(t); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const b64d = (t: string) => new TextDecoder().decode(Uint8Array.from(atob(t), c => c.charCodeAt(0)));
export function exportProfile(p: Profile): string { const j = JSON.stringify(p); return `BARBELO1.${fnv(j)}.${b64e(j)}`; }
export function importProfile(code: string): Profile | null {
  const m = /^BARBELO1\.([0-9a-z]+)\.([A-Za-z0-9+/=]+)$/.exec(code.trim()); if (!m) return null;
  try {
    const json = b64d(m[2]);
    if (fnv(json) !== m[1]) return null;
    const raw = JSON.parse(json);
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? migrate(raw) : null;
  } catch { return null; }
}
