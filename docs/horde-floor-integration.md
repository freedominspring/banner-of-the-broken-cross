# Horde floors: integration handoff

The floor implementation does not change `client.ts`, save/inventory/meta code,
Campaign, platform code or art. It does not bump a version or commit. Existing
custom actor sprites and the procedural world mesh remain the visual sources.

## Simulation and travel

`HordeTowerSim` keeps the six-second opening and 22-second automatic breaks.
Stair purchases still require cleared rounds 1/3/6/10 and 1250/2500/4500/7000
Valor. A purchased mouth stays collision-open in combat and intermission, and
walking into it starts the physical U-shaped flight without another hold/payment.
Human co-op still gathers and reaches the same landing; AI follows the real
route. Arrival/cancellation never relocates a hero or refunds the stair purchase.
There is no wave transition that closes the Speaking Book room or pushes heroes
out of it.

Pending Catalogue deliveries do not block travel. Their paid reservation, ready
stock and remaining timer stay in the originating floor runtime; the timer pauses
on a flight and on other floors, then resumes on return. A full-carry/refunded
offer may wait indefinitely without trapping the character. Only a genuine
active tempering channel blocks travel; releasing Interact cancels it with the
existing full refund. Obsolete channels are cancelled/refunded once, never
applied to a weapon after crossing.

While the simulation is still on a floor, its unsupported stair corridors are
temporarily collision-solid for that physics frame. This is not a visible gate
or a round-based closure: purchased mouths remain open and walking to a ready
landing starts the normal physical flight. If a downed companion or separated
co-op partner prevents crossing, both bodies remain on the deck instead of
walking in midair. Original grid/navigation values are restored in a finally
block before rendering; a newly purchased mouth retains its unlocked state.

During combat crossings the director, attacks and projectile lifetime continue.
Intermission countdown pauses after stepping onto the flight and resumes its
remaining time at either landing. The pressure table remains symmetric by depth:
1/1.5/2.25/3.25/4.5 damage and 1/1.5/2.1/2.9/4 rewards. During a crossing it switches
from the source to destination at the turning landing (progress 34).

Living enemies, pickups and projectiles keep their entity IDs and world Y across
arrival/return. Inactive storeys preserve their own entity/runtime state until
revisited; they do not attack through another floor. The wave director counts
living enemies across all storeys, so changing floors cannot erase a losing wave
or claim a free clear. `floorEnemyCount(floor)` can disclose enemies left on a
previous floor. Combat queries and straggler herding stay scoped to the active
floor, while director/boss accounting sees the complete host.

Use `entityFloor(entity)` and `isEntityOnVisibleFloor(entity)` when selecting
actors/projectiles/pickups for rendering: the world now retains entities on floors
outside the composed pair. Continue using their actual transform Y; never rebase
camera commands or teleport bodies. Each floor keeps its own catalogue, traps,
secrets, set pieces, hazards, tether and fire-front state.

## Parent renderer wiring (required)

1. In `render/world-mesh.ts`, replace the old Horde loop that draws stair bars
   with `towerStairFrames(m, a, activeX)` from `render/horde-tower.ts`. Keep the
   existing local-to-world Y translation. The helper uses
   `towerStairGateClosed(a, direction)`, backed by the shared purchased-floor set.
   Collision is already fixed, but the old bars remain visually misleading until
   this replacement is made. Preserve the current static paired-floor composition.
   Include stair unlock state in any dynamic-mesh cache key.
2. Draw `towerFloorHazards(m, floorArena, sim.time)` for visible floors, translating
   by `floor * FLOOR_HEIGHT` if using a separate local mesh. These animated warning
   and active meshes must refresh with time, rather than being cached as permanent
   structural geometry. The simulation applies at most one damage pulse per
   second per actor, multiplied by the disclosed incoming floor pressure.
3. Call `drawHordeWallDisplays(ctx, sim, project, { origin })` once per viewport.
   `project(x,y,z)` takes world coordinates and returns `{x,y,visible}` or `null`;
   supply each player's actual camera projection and viewport coordinate system.
   For P2, pass P2's transform as `origin`. Reject occluded/behind-camera points in
   the projection adapter. Default display range is seven world metres. Each
   placard includes its full item/service name, exact effect, numeric Valor price,
   and affordability, owned/unlocked, prerequisite, cooldown or capacity state.
   `drawHordeWallDisplay` is the single-placard primitive.
4. Map/HUD inspection can call `sim.wallDisplays()` or
   `hordeInteractionDisplay(sim, interactable, floorArena)`. This covers all room
   offers, doors, stairs, weapon racks and ammo, catalogue, Font, lamps, traps,
   Scouting Slip and Witness-Copy Desk. Trap prices include the Eastern discount;
   ammo and Font prices track the currently owned/held weapon. Blocked stair/room
   offers still disclose their prices. `promptCost` remains authoritative for
   held interaction; the simulation adds the number and currency to paid legacy
   prompt text. Rank/cooldown/owned views whose existing prompt uses cost zero can
   use the display helper to disclose the underlying service price as well.

## Inventory transaction hooks

Construct with `new HordeTowerSim({ ...options, floorPurchaseHooks })`, or assign
`sim.floorPurchaseHooks` after constructing the run. The production adapter now
exists in `src/game/horde-floor-inventory.ts` and uses the inventory worker's real
typed `HordeSession`, `pickupGuard` and `acceptHordePickup` APIs:

```ts
import { createHordeFloorPurchaseHooks } from '../horde-floor-inventory';

// profile/session come from the parent's existing canonical Horde run setup.
sim.floorPurchaseHooks = createHordeFloorPurchaseHooks(profile, session,
  (acceptedProfile, item, request) => saveAcceptedProfile(acceptedProfile));
sim.pack = session.items;
sim.packMax = session.capacity;
```

`saveAcceptedProfile` is the parent's persistence callback, not a new inventory
API. The adapter binds the exact profile ID, hero and stable run ID, rejects stale
or training sessions and never redirects an item to another player. It reads the
inventory API's capacity policy rather than duplicating 8/12/16 thresholds.
Equipped items already count in `session.items`. The parent's central `Sim`
pickup integration still owns all ordinary drops and round/contract chests.

The hooks are synchronous. No item is generated or charged if the initial
capacity check fails. The simulation reserves the exact raw Valor price once,
then calls insertion. Rejected insertion or an exception returns that reservation
without reward multipliers, purchase events, stock consumption or auto-salvage.
Callback re-entry and stale repeated prompts cannot purchase twice. Insertion
must be atomic: returning false/throwing after an external mutation cannot be
rolled back by the simulation. Do not use asynchronous callbacks.

The optional `onItemCommitted(item, request)` notification runs after insertion,
Valor spending and room claim have committed. Persist there. If persistence
throws, the purchase remains charged and claimed with its inserted item, and the
simulation emits a retry message; it never refunds an already delivered item.

These hooks cover fixed permanent room equipment and free floor caches/vault
rewards. Without explicit floor hooks, the simulation now consumes the central
`onInventoryPickup` typed `'accepted' | 'full' | 'ignored'` result directly. It
refunds a rejected floor purchase without calling `bankLoot`'s ground-drop fallback:
otherwise refunding and retaining stock while spawning its item would manufacture
free repeatable gear. Without either integration, fallback delivery uses the run
pack and its `packMax` guard. Ordinary floor enemy loot uses `bankLoot(item, owner)`
when central inventory routing is installed, preserving captured P2 profile tokens.
Lessons do
not need carry space. Weapon racks/legacy loot retain their existing delivery
paths; connect any additional inventory restrictions in the parent's existing
weapon/drop handlers. A successful hooked delivery still emits `loot` for visual
feedback; the item is already inserted, so do not insert it a second time when
handling that event or include it again in end-of-run banking.

`purchaseFloorOffer(offerId)` is the public guarded purchase method. Room access,
the floor clear, intermission, price, capacity and once-per-run claims are all
rechecked at execution. Free cache claims also remain unconsumed while full.
Displaying an offer does not reserve it or guarantee later capacity.

After rebuilding loadout bonuses from gear/skills, use
`sim.withFloorLessons(baseMods)` exactly once to retain run-only lessons. It returns
a fresh bonus object and does not mutate `baseMods`. Parent loadout refreshes that
replace `opts.persistentBonus` must incorporate this helper to retain lessons.
Current lesson gains are exposed as `lessonGains`.

## Content and bounds

`horde-floor-content.ts` defines nine distinct architectural identities, weapon
rack pairs, floor specialties, 108 uniquely named room offers, and the fixed
affixes used to construct equipment. Gear is Rare with exact advertised affixes;
it does not roll a larger advertised bonus or a random unique effect. Gear still
uses the normal equipment slots and existing Forge upgrade rules. Each offer is
sold once per room per run; returning does not refresh it. Source stock has no
refund/resale-for-Valor path.

The floor specialties are +16% all damage, +20% health, +18% resource gain, +16%
stamina, +8% Valor, +18ms parry, +18% magic, +20% firearm and +22% melee in floor
order -4..4. Other rooms have different useful armor/support stats. Every room
also contains one once-only secret paying bounded XP after that floor's clear.
Run lessons cap their combined contribution at +40ms parry, +30% resource gain,
and +15% Valor across all nine floors; no payment is taken after a cap. A purchase
near a cap displays its smaller actual gain before payment.

`horde-floor-layout.ts` authors corner cuts, cover, pools/columns/root alcoves,
cloisters/orbits/glass baffles/solar shapes and small avoidable hazards while
preserving the common door progression graph and landmark approaches. All 108
rooms remain reachable after opening their doors. The threshold keeps original
story props/secrets and weapons; other floors replace copied prop/rack dressing.
No new NPC identity, manifest entry or source art is required.

The helper reports existing Catalogue/Font prices and refund rules; it does not
rewrite legacy weapon service handling. The parent should keep a single guarded
transaction owner for any new forge/bank UI to avoid double refunds or reward
scaled refunds.

## Verification

`tests/horde-floor-content.test.ts` covers every adjacent combat stair pair, human
co-op motion, director/projectile/entity preservation, unlocked walk-in travel,
gate helpers, depth danger, unique catalogs and collision/mesh layouts, all-room
content, hazard telegraphs, price coverage and atomic capacity/rollback cases.
Existing `horde-tower`, `horde-stairs-mesh`, `horde-projectiles`, `objectives` and
`companions` regressions are also run. Parent should verify GPU/controller/co-op
labels and animated hazards after the renderer adapters above are connected.
`tests/horde-floor-inventory.test.ts` exercises real 8/12/16-slot sessions,
equipped-item counting, bank deposits followed by purchase, stale/wrong-owner
session rejection, single insertion and persistence-observer failures.
