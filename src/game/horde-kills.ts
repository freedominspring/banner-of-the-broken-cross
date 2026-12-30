import { ENEMIES, MASKS, type EnemyId, type MaskId } from './data/enemies';
import type { Enemy } from './types';
import { HORDE_SPECIALISTS, type HordeSpecialistId } from './horde-specialists';

const HORDE_ENEMY_VARIANTS = {
  orc_archer: { id: 'astral_bow_warden', name: 'Astral Bow-Warden' },
  shadow_binder: { id: 'glass_chain_cantor', name: 'Glass-Chain Cantor' },
  orc_spearman: { id: 'high_gallery_lancer', name: 'High Gallery Lancer' },
  gray_hound: { id: 'deep_archive_hound', name: 'Deep-Archive Hound' },
  hook_blade: { id: 'ossuary_reaper', name: 'Ossuary Reaper' },
  cultist_invoker: { id: 'drowned_ember_seer', name: 'Drowned Ember-Seer' },
} as const;

type Variant = typeof HORDE_ENEMY_VARIANTS[keyof typeof HORDE_ENEMY_VARIANTS];
export type HordeEnemyId = EnemyId | Variant['id'] | HordeSpecialistId | `mask:${MaskId}`;
const variants: Partial<Record<EnemyId, Variant>> = HORDE_ENEMY_VARIANTS;
const names = Object.fromEntries([
  ...Object.values(ENEMIES).map(({ id, name }) => [id, name]),
  ...Object.values(HORDE_ENEMY_VARIANTS).map(({ id, name }) => [id, name]),
  ...Object.entries(HORDE_SPECIALISTS).map(([id, { name }]) => [id, name]),
  ...Object.entries(MASKS).map(([id, { name }]) => [`mask:${id}`, `The Masked Eight · ${name}`]),
]) as Record<HordeEnemyId, string>;

export const HORDE_ENEMY_IDS = Object.keys(names) as HordeEnemyId[];
export const hordeEnemyLabel = (id: HordeEnemyId) => names[id];
export const hordeEnemyVariant = (id: EnemyId) => variants[id];

export function hordeEnemyId(enemy: Pick<Enemy, 'def' | 'mask' | 'hordeSpecialist'>): HordeEnemyId {
  const { id, name } = enemy.def;
  if (id === 'masked_eight' && enemy.mask) return `mask:${enemy.mask}`;
  if (enemy.hordeSpecialist) return enemy.hordeSpecialist;
  const variant = variants[id];
  return variant?.name === name ? variant.id : id;
}

export type HordeKillCredit = 'p1' | 'p2' | 'other';
type KillBucket = [p1: number, p2: number, other: number];
export type HordeKillBreakdown = Partial<Record<HordeEnemyId, KillBucket>>;
export type HordeEnemyKillCounts = Partial<Record<HordeEnemyId, number>>;
export interface HordeKillRow {
  id: HordeEnemyId;
  name: string;
  total: number;
  p1: number;
  p2: number;
  other: number;
}

const bucketIndex: Record<HordeKillCredit, number> = { p1: 0, p2: 1, other: 2 };
const boundedCount = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0;
const object = (raw: unknown): Record<string, unknown> | undefined => raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : undefined;

export function noteHordeKill(kills: HordeKillBreakdown, id: HordeEnemyId, credit: HordeKillCredit) {
  const bucket = kills[id] ??= [0, 0, 0];
  const index = bucketIndex[credit];
  bucket[index] = Math.min(Number.MAX_SAFE_INTEGER, bucket[index] + 1);
  return bucket[0] + bucket[1] + bucket[2];
}

export function hordeKillRows(kills?: HordeKillBreakdown): HordeKillRow[] {
  return HORDE_ENEMY_IDS.map(id => {
    const [p1, p2, other] = kills?.[id] ?? [0, 0, 0];
    return { id, name: hordeEnemyLabel(id), total: p1 + p2 + other, p1, p2, other };
  });
}

export function sanitizeHordeKillBreakdown(raw: unknown): HordeKillBreakdown {
  const source = object(raw), result: HordeKillBreakdown = {};
  if (!source) return result;
  for (const id of HORDE_ENEMY_IDS) {
    const entry = source[id];
    if (!Array.isArray(entry) || entry.length !== 3) continue;
    const bucket: KillBucket = [boundedCount(entry[0]), boundedCount(entry[1]), boundedCount(entry[2])];
    if (bucket.some(Boolean)) result[id] = bucket;
  }
  return result;
}

export function sanitizeHordeEnemyKillCounts(raw: unknown): HordeEnemyKillCounts {
  const source = object(raw), result: HordeEnemyKillCounts = {};
  if (!source) return result;
  for (const id of HORDE_ENEMY_IDS) {
    const amount = boundedCount(source[id]);
    if (amount) result[id] = amount;
  }
  return result;
}
