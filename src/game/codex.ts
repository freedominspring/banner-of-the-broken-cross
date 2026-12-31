// Codex (§20/W8): entries from content/writing/codex.json unlocked by encounters, persisted in localStorage.
import codexJson from '../../content/writing/codex.json';
import { normalizeWriting } from './writing';
import { ZONES } from './map';
import type { SimEvent } from './types';
export interface CodexEntry { id: string; text: string; sourceRef?: string }
export let CODEX: CodexEntry[] = normalizeWriting(codexJson, 'codex').lines;
export function setCodex(raw: unknown) { CODEX = normalizeWriting(raw, 'codex').lines; return CODEX.length; }
const slug = (s: string) => s.toLowerCase().replace(/^the /, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
/** first id that exists in the current codex (v2 names, then v3-style slugs) */
function firstKnown(ids: string[]) { return ids.find(id => CODEX.some(e => e.id === id)); }
const ZONE_CODEX: Record<string, string> = { bw: 'codex_location_burned_wing', ts: 'codex_location_theological_stacks', pl: 'codex_location_paper_bird_loft', ch: 'codex_location_central_reading_hall', ek: 'codex_location_extinct_kingdoms_wing', bq: 'codex_location_banquet_hall', sb: 'codex_location_chamber_of_the_speaking_book', wr: 'codex_feature_crashed_sky_machine' };
export const codexTitle = (id: string) => id.replace(/^codex_(enemy|boss|location|feature|door)_/, '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
export const codexCategory = (id: string) => (id.match(/^codex_(enemy|boss|location|feature|door)_/)?.[1] ?? 'other');
const KEY = 'barbelo.codex.v1';
export class CodexBook {
  /** The historical device-wide notebook belongs to anonymous play. Personal
   * records already banked into a save remain there. Never guess their owner. */
  static forProfile(profile?: { codex: string[] }, practice = false) {
    const book = new CodexBook(profile || practice ? null : undefined);
    for (const id of profile?.codex ?? []) book.unlocked.add(id);
    return book;
  }
  unlocked = new Set<string>(); fresh: string[] = [];
  constructor(private store: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null) { try { for (const id of JSON.parse(store?.getItem(KEY) ?? '[]')) this.unlocked.add(id); } catch { /* */ } }
  unlock(id: string) { if (!CODEX.some(e => e.id === id) || this.unlocked.has(id)) return false; this.unlocked.add(id); this.fresh.push(id); try { this.store?.setItem(KEY, JSON.stringify([...this.unlocked])); } catch { /* */ } return true; }
  handle(ev: SimEvent) {
    if (ev.t === 'spawn') { const id = ev.id === 'masked_eight' ? firstKnown(['codex_boss_masked_eight']) : firstKnown(['codex_enemy_' + ev.id, 'codex_enemy_' + ev.id.replace(/_/g, '')]); if (id) this.unlock(id); }
    else if (ev.t === 'catalogue' && ev.stage === 'roll') this.unlock('codex_feature_paper_bird_catalogue');
    else if (ev.t === 'door') { const id = firstKnown(['codex_door_' + slug(ev.name), 'codex_door_' + ev.id.replace(/^d_/, '')]); if (id) this.unlock(id); }
  }
  enterZone(zoneId: string) { const z = ZONES.find(x => x.id === zoneId); const n = z ? slug(z.name) : ''; const id = firstKnown([ZONE_CODEX[zoneId] ?? '', 'codex_location_' + n, 'codex_location_' + n.split('_and_')[0], 'codex_location_' + zoneId]); if (id) this.unlock(id); }
  /** interactables (Font, Witness-Copy Desk, Scouting Slip, sky-machine) unlock feature entries when used or seen */
  feature(kind: string) { const id = firstKnown(['codex_feature_' + kind, 'codex_feature_' + slug(kind)]); if (id) this.unlock(id); }
  entries() { return CODEX.filter(e => this.unlocked.has(e.id)); }
}
