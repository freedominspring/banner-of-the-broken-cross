// Lightweight ECS: generational entity ids + sparse-set component stores + cached queries.
export type Entity = number;
const INDEX_BITS = 20, INDEX_MASK = (1 << INDEX_BITS) - 1;
export const entityIndex = (e: Entity) => (e >>> 0) & INDEX_MASK;
export const entityGen = (e: Entity) => e >>> INDEX_BITS;

export class SparseSet<T> {
  dense: T[] = []; entities: Entity[] = []; private sparse = new Map<number, number>();
  version = 0;
  has(e: Entity) { return this.sparse.has(entityIndex(e)) && this.entities[this.sparse.get(entityIndex(e))!] === e; }
  get(e: Entity): T | undefined { const i = this.sparse.get(entityIndex(e)); return i !== undefined && this.entities[i] === e ? this.dense[i] : undefined; }
  set(e: Entity, v: T) {
    const i = this.sparse.get(entityIndex(e));
    if (i !== undefined && this.entities[i] === e) { this.dense[i] = v; return v; }
    this.sparse.set(entityIndex(e), this.dense.length); this.dense.push(v); this.entities.push(e); this.version++; return v;
  }
  delete(e: Entity) {
    const idx = entityIndex(e); const i = this.sparse.get(idx);
    if (i === undefined || this.entities[i] !== e) return false;
    const last = this.dense.length - 1;
    if (i !== last) { this.dense[i] = this.dense[last]; this.entities[i] = this.entities[last]; this.sparse.set(entityIndex(this.entities[i]), i); }
    this.dense.pop(); this.entities.pop(); this.sparse.delete(idx); this.version++; return true;
  }
  get size() { return this.dense.length; }
}

export class World<C extends Record<string, unknown>> {
  private gens: number[] = []; private free: number[] = []; alive = new Set<Entity>();
  stores: { [K in keyof C]: SparseSet<C[K]> };
  private qcache = new Map<string, { versions: number[]; list: Entity[] }>();
  private pendingDestroy = new Set<Entity>();
  constructor(keys: (keyof C)[]) {
    this.stores = {} as any;
    for (const k of keys) (this.stores as any)[k] = new SparseSet();
  }
  create(): Entity {
    let idx: number;
    if (this.free.length) idx = this.free.pop()!; else { idx = this.gens.length; this.gens.push(0); }
    const e = (((this.gens[idx] << INDEX_BITS) | idx) >>> 0); this.alive.add(e); return e;
  }
  isAlive(e: Entity) { return this.alive.has(e); }
  add<K extends keyof C>(e: Entity, k: K, v: C[K]): C[K] { return this.stores[k].set(e, v); }
  get<K extends keyof C>(e: Entity, k: K): C[K] | undefined { return this.stores[k].get(e); }
  has<K extends keyof C>(e: Entity, k: K) { return this.stores[k].has(e); }
  remove<K extends keyof C>(e: Entity, k: K) { this.stores[k].delete(e); }
  /** deferred destroy: applied at flush() so systems can iterate safely */
  destroy(e: Entity) { if (this.alive.has(e)) this.pendingDestroy.add(e); }
  /** A cached query still includes these entities until the current phase ends. */
  isPendingDestroy(e: Entity) { return this.pendingDestroy.has(e); }
  flush() {
    if (!this.pendingDestroy.size) return;
    for (const e of this.pendingDestroy) {
      if (!this.alive.has(e)) continue;
      for (const k in this.stores) this.stores[k].delete(e);
      this.alive.delete(e); const idx = entityIndex(e); this.gens[idx] = (this.gens[idx] + 1) & 0xfff; this.free.push(idx);
    }
    this.pendingDestroy.clear();
  }
  /** entities having all listed components (cached; invalidated by store versions) */
  query(...keys: (keyof C)[]): readonly Entity[] {
    const id = keys.join('|'); const versions = keys.map(k => this.stores[k].version);
    const c = this.qcache.get(id);
    if (c && c.versions.every((v, i) => v === versions[i])) return c.list;
    let smallest = this.stores[keys[0]];
    for (const k of keys) if (this.stores[k].size < smallest.size) smallest = this.stores[k];
    const list = smallest.entities.filter(e => keys.every(k => this.stores[k].has(e)));
    this.qcache.set(id, { versions, list }); return list;
  }
}

/** Phased system scheduler (Input → PreSim → AI → Combat → Physics → PostSim). */
export type Phase = 'input' | 'presim' | 'ai' | 'combat' | 'physics' | 'postsim';
export const PHASES: Phase[] = ['input', 'presim', 'ai', 'combat', 'physics', 'postsim'];
export class Scheduler<Ctx> {
  private systems: { phase: Phase; name: string; fn: (ctx: Ctx, dt: number) => void }[] = [];
  timings: Record<string, number> = {};
  add(phase: Phase, name: string, fn: (ctx: Ctx, dt: number) => void) { this.systems.push({ phase, name, fn }); this.systems.sort((a, b) => PHASES.indexOf(a.phase) - PHASES.indexOf(b.phase)); }
  run(ctx: Ctx, dt: number) { for (const s of this.systems) s.fn(ctx, dt); }
}
