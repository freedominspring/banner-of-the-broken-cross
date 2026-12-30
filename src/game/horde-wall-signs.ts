// Catalog-backed presentation only. Never change a purchase or save to draw a sign.
import type { Arena, Interactable } from './map';
import { floorOffer } from './horde-floor-content';
import { HORDE_LESSONS, lessonOnFloor } from './horde-lessons';
import { LAMPS, type LampId } from './data/lamps';
import { WEAPONS } from './data/weapons';
import type { Slot } from './meta/loot';
import type { ModKey } from './meta/mods';
import { HORDE_AMMO_STATION_NAME } from './horde-ammo';
import { FIREARM_STATION_NAME, FIREARM_STATION_REF } from './horde-firearm-upgrade';
import { fieldPerkForRef, INACTIVE_FIREARM_BENCH } from './horde-field-perks';

export type SignPoint = readonly [number, number];
export type SignPolygon = readonly SignPoint[];
export type SignInk = 'ivory' | 'brass' | 'accent';
export type SignShape = { points: SignPolygon; ink: SignInk };
export type HordePurchaseIcon = {
  /** Same purchase always has the same identity; never hash/randomize artwork. */
  key: string; label: string; glyph: string; badges: readonly string[];
};
const weaponGlyphs: Readonly<Record<string, string>> = {
  axe_haft: 'broken-haft', pilgrim_staff: 'pilgrim-staff', monument_sledge: 'sledge',
  orc_cleaver: 'cleaver', warden_sword: 'short-sword', bell_lance: 'bell-lance',
  iron_maul: 'spiked-maul', silver_blade: 'silver-blade', great_bow: 'great-bow',
  throwing_knives: 'throwing-knives', oil_flasks: 'oil-flasks', arc_repeater: 'arc-repeater',
  service_pistol: 'pistol', ration_smg: 'smg', checkpoint_shotgun: 'shotgun',
  magisterium_carbine: 'carbine', word_of_heat: 'fire-word', catalog_chains: 'chains', stone_dagger: 'stone-dagger',
};
const slotGlyphs: Record<Slot, string> = {
  body: 'coat', head: 'hood', hands: 'gloves', feet: 'boots', attunement: 'ring', relic: 'name-stone',
};
const benefitGlyphs: Partial<Record<ModKey, string>> = {
  hpMul: 'heart', staminaMul: 'stamina', resGain: 'resource', parryMs: 'parry',
  valorMul: 'coin', dmgMul: 'impact', meleeDmg: 'short-sword', magicDmg: 'magic',
  gunDmg: 'pistol', servantDmg: 'broken-chain',
};
const lampGlyphs: Record<LampId, string> = {
  ward: 'heart', veil: 'veil', haste: 'haste', waking: 'waking-song', bread: 'bread', eastern: 'coin', spark: 'lightning',
};

export function weaponPurchaseIcon(id: string, ammo = false): HordePurchaseIcon | null {
  const weapon = WEAPONS[id], glyph = weaponGlyphs[id];
  return weapon && glyph ? { key: `weapon:${id}${ammo ? ':ammo' : ''}`, label: weapon.name, glyph, badges: ammo ? ['ammo'] : [] } : null;
}
/** Static services deliberately show their service, not a falsely promised random weapon. */
export function hordePurchaseIcon(it: Interactable, floor: number): HordePurchaseIcon | null {
  if (it.kind === 'tower' && it.ref === 'signature-lesson') {
    const id = lessonOnFloor(floor);
    if (!id) return null;
    const badges = { wall_drill: 'impact', masons_grip: 'stamina', sap_circuit: 'resource', bilge_guard: 'heart',
      name_anchor: 'broken-chain', witness_timing: 'parry', orrery_lens: 'eye', quiet_pane: 'ammo', crown_tempo: 'short-sword' };
    return { key: `lesson:${id}`, label: HORDE_LESSONS[id].name, glyph: 'lesson', badges: [badges[id]] };
  }
  const offer = it.kind === 'tower' && (it.ref === 'stock' || it.ref?.startsWith('offer:'))
    ? floorOffer(floor, it.ref === 'stock' ? `offer:${floor}:gallery` : it.ref!) : undefined;
  if (offer) {
    const badges = [...new Set(offer.affixes.map(a => benefitGlyphs[a.id]).filter((g): g is string => !!g))];
    const equipment = /cloak/i.test(offer.name) ? 'cloak' : offer.slot === 'attunement' && /wrap/i.test(offer.name) ? 'crystal-wrap'
      : offer.slot === 'relic' && /token/i.test(offer.name) ? 'coin' : offer.slot === 'relic' && /seal/i.test(offer.name) ? 'seal' : slotGlyphs[offer.slot];
    return { key: `${offer.kind}:${equipment}:${offer.affixes.map(a => a.id).join(',')}`, label: offer.name,
      glyph: offer.kind === 'lesson' ? 'lesson' : equipment, badges };
  }
  const icon = (glyph: string, label: string, badges: readonly string[] = []): HordePurchaseIcon =>
    ({ key: `${it.kind}:${it.ref ?? glyph}`, label, glyph, badges });
  const perk = it.kind === 'tower' && fieldPerkForRef(it.ref);
  if (perk) return icon(perk.glyph, perk.name);
  switch (it.kind) {
    case 'rack': return weaponPurchaseIcon(it.ref ?? '');
    case 'lamp': { const id = it.ref as LampId, lamp = LAMPS[id]; return lamp ? icon(lampGlyphs[id], lamp.name, ['lamp']) : null; }
    case 'catalogue': return icon('paper-bird', 'Paper-Bird Catalogue: random weapon', ['random']);
    case 'font': return icon('anvil', 'Storm-Tempering Font', ['lightning']);
    case 'scouting': return icon('scouting', 'Scouting Slip', ['eye']);
    case 'witness_desk': return icon('copy-scroll', 'Witness-Copy Desk');
    case 'trap': return it.ref === 'chains' ? icon('chains', 'Catalog Chains')
      : it.ref === 'closes_ranks' ? icon('closing-ranks', 'The Library Closes Ranks')
      : it.ref === 'charred_shelves' ? icon('falling-shelves', 'Toppling Charred Shelves') : null;
    case 'tower': return it.ref === 'up' ? icon('up-stairs', 'Ascend') : it.ref === 'down' ? icon('down-stairs', 'Descend')
      : it.ref === FIREARM_STATION_REF ? icon('anvil', FIREARM_STATION_NAME, ['pistol'])
      : it.ref === INACTIVE_FIREARM_BENCH ? icon('anvil', FIREARM_STATION_NAME)
      : it.ref === 'ammo' ? icon('ammo', HORDE_AMMO_STATION_NAME, ['great-bow']) : null;
    case 'door': return icon('gate', 'Open room');
    default: return null;
  }
}

// Flat engraved silhouettes in the existing stone/brass style. Geometry is shared
// by the actual world plaques and Canvas cards, not separately maintained art.
const paths: Record<string, SignPolygon[]> = {};
const polygon = (glyph: string, points: SignPolygon) => (paths[glyph] ??= []).push(points);
const stroke = (glyph: string, a: SignPoint, b: SignPoint, width = .12) => {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]), u = (b[1] - a[1]) / length * width / 2, v = -(b[0] - a[0]) / length * width / 2;
  polygon(glyph, [[a[0] + u, a[1] + v], [b[0] + u, b[1] + v], [b[0] - u, b[1] - v], [a[0] - u, a[1] - v]]);
};
const line = (glyph: string, points: SignPolygon, width = .12) => { for (let i = 1; i < points.length; i++) stroke(glyph, points[i - 1], points[i], width); };
const rect = (glyph: string, x: number, y: number, w: number, h: number) => polygon(glyph, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
const ring = (glyph: string, x = 0, y = 0, radius = .5, width = .12, sides = 12) => {
  const p = Array.from({ length: sides + 1 }, (_, i): SignPoint => [x + Math.cos(i * Math.PI * 2 / sides) * radius, y + Math.sin(i * Math.PI * 2 / sides) * radius]); line(glyph, p, width);
};

// Each actual catalog weapon has an explicit, structurally distinct silhouette.
line('broken-haft', [[-.13, -.72], [.08, -.15], [-.04, -.02], [.15, .16], [.04, .3], [.23, .75]], .18);
line('pilgrim-staff', [[-.12, -.76], [-.12, .5], [0, .73], [.25, .73], [.36, .5]], .12); ring('pilgrim-staff', -.12, -.37, .12, .06, 8);
rect('sledge', -.07, -.76, .14, 1.15); rect('sledge', -.57, .3, 1.14, .4); rect('sledge', -.65, .34, .16, .32);
rect('spiked-maul', -.08, -.76, .16, 1.05); ring('spiked-maul', 0, .4, .29, .2, 8);
for (const a of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) stroke('spiked-maul', [Math.cos(a) * .32, .4 + Math.sin(a) * .32], [Math.cos(a) * .54, .4 + Math.sin(a) * .54], .12);
rect('cleaver', -.29, -.75, .17, .7); polygon('cleaver', [[-.29, -.05], [-.3, .72], [.5, .62], [.58, .03]]); rect('cleaver', -.46, -.1, .67, .12);
for (const glyph of ['short-sword', 'silver-blade']) {
  polygon(glyph, [[-.12, -.25], [-.12, .56], [0, .8], [.12, .56], [.12, -.25]]);
  rect(glyph, -.07, -.7, .14, .4); rect(glyph, -.38, -.32, .76, .12);
}
ring('silver-blade', 0, -.65, .18, .08, 6); line('silver-blade', [[-.32, .52], [-.47, .66], [-.32, .8]], .08);
rect('bell-lance', -.05, -.8, .1, 1.4); line('bell-lance', [[0, .62], [.36, .8], [.48, .57]], .12);
polygon('bell-lance', [[-.42, .35], [-.33, .6], [-.14, .6], [-.04, .35]]); rect('bell-lance', -.43, .27, .4, .1);
line('great-bow', [[-.35, -.74], [.1, -.5], [.29, 0], [.1, .5], [-.35, .74]], .13); stroke('great-bow', [-.35, -.74], [-.35, .74], .05); stroke('great-bow', [-.6, 0], [.63, 0], .08); polygon('great-bow', [[.45, .17], [.72, 0], [.45, -.17]]);
for (const x of [-.3, .24]) { polygon('throwing-knives', [[x - .07, -.2], [x - .07, .46], [x + .05, .75], [x + .16, .46], [x + .1, -.2]]); rect('throwing-knives', x - .14, -.28, .4, .1); rect('throwing-knives', x - .03, -.65, .12, .35); }
polygon('stone-dagger', [[-.16, -.13], [-.24, .26], [-.12, .64], [.17, .79], [.22, .16], [.06, -.2]]); rect('stone-dagger', -.1, -.7, .16, .47); stroke('stone-dagger', [-.25, -.23], [.29, -.17]);
for (const [x, y] of [[-.32, -.16], [.29, .04]]) { ring('oil-flasks', x, y, .28, .16, 10); rect('oil-flasks', x - .08, y + .26, .16, .3); rect('oil-flasks', x - .15, y + .5, .3, .09); }
// Distinct firearm profiles: pistol slide/grip, SMG magazine, long pump barrel,
// carbine shoulder stock/scope and Arc Repeater coils. No generic gun glyph.
rect('pistol', -.65, .1, 1.18, .23); polygon('pistol', [[-.4, .1], [-.13, .1], [-.29, -.61], [-.58, -.61]]); rect('pistol', -.16, -.12, .32, .09);
rect('smg', -.62, .17, 1.08, .25); rect('smg', .43, .23, .3, .11); rect('smg', -.04, -.49, .18, .67); polygon('smg', [[-.57, .18], [-.33, .18], [-.43, -.34], [-.67, -.34]]); rect('smg', -.42, .43, .42, .08);
stroke('shotgun', [-.58, .29], [.75, .29], .15); rect('shotgun', -.24, -.04, .67, .2); polygon('shotgun', [[-.3, .27], [-.75, .08], [-.75, -.26], [-.28, -.02]]); rect('shotgun', -.43, -.35, .12, .34);
rect('carbine', -.47, .1, .89, .21); stroke('carbine', [.37, .24], [.79, .24], .09); polygon('carbine', [[-.45, .25], [-.77, .29], [-.77, -.16], [-.43, -.06]]); rect('carbine', -.01, -.35, .19, .48); rect('carbine', -.19, .39, .42, .13); rect('carbine', -.35, -.31, .12, .34);
rect('arc-repeater', -.65, -.04, 1.18, .25); polygon('arc-repeater', [[-.56, -.03], [-.27, -.03], [-.4, -.53], [-.69, -.53]]);
for (const x of [-.17, .1, .37]) ring('arc-repeater', x, .27, .16, .08, 8);
line('arc-repeater', [[.62, .61], [.42, .35], [.67, .35], [.49, .01]], .1);
polygon('fire-word', [[-.5, -.6], [-.59, -.13], [-.19, .41], [-.2, .75], [.28, .28], [.39, .51], [.63, -.2], [.4, -.6]]); line('fire-word', [[-.27, -.3], [0, -.06], [.3, -.3]], .12);

polygon('heart', [[0, -.66], [-.65, .03], [-.62, .4], [-.32, .65], [0, .43], [.32, .65], [.62, .4], [.65, .03]]);
line('lightning', [[.1, .76], [-.45, .04], [.06, .04], [-.11, -.76], [.5, .19], [0, .19]], .16);
ring('coin', -.16, -.1, .43, .13, 12); ring('coin', .19, .2, .43, .13, 12); stroke('coin', [.19, -.06], [.19, .48], .1);
line('stamina', [[-.4, .7], [.4, .7], [-.32, -.65], [.4, -.65]], .15); line('stamina', [[.45, .7], [-.4, .7], [.32, -.65], [-.4, -.65]], .08);
line('resource', [[-.65, .45], [-.31, .51], [0, .36], [.31, .51], [.65, .45], [.65, -.45], [.31, -.36], [0, -.51], [-.31, -.36], [-.65, -.45], [-.65, .45]], .13); stroke('resource', [0, -.48], [0, .35], .08);
line('parry', [[-.55, .56], [0, .75], [.55, .56], [.44, -.19], [0, -.71], [-.44, -.19], [-.55, .56]], .14); stroke('parry', [0, .38], [0, -.32]); stroke('parry', [0, -.05], [.25, .12]);
polygon('impact', [[0, .8], [.18, .3], [.65, .54], [.36, .08], [.78, -.2], [.27, -.25], [.2, -.75], [-.1, -.32], [-.56, -.61], [-.34, -.09], [-.77, .2], [-.24, .21]]);
polygon('magic', [[0, .77], [.22, .18], [.71, -.01], [.22, -.21], [0, -.75], [-.22, -.21], [-.71, -.01], [-.22, .18]]); ring('magic', .58, .59, .12, .07, 6);
for (const y of [-.42, .06, .54]) { ring('chains', -.11, y, .22, .1, 8); ring('broken-chain', -.11, y, .22, .1, 8); }
line('broken-chain', [[-.53, -.04], [-.26, .07]], .13); line('broken-chain', [[.23, -.05], [.5, .05]], .13);
line('veil', [[-.65, .58], [-.3, .74], [.3, .74], [.65, .58], [.49, -.26], [0, -.67], [-.49, -.26], [-.65, .58]], .13); stroke('veil', [-.3, .16], [-.08, .12], .13); stroke('veil', [.08, .12], [.3, .16], .13);
line('haste', [[-.5, .63], [-.08, .08], [-.51, -.49]], .18); line('haste', [[.1, .63], [.52, .08], [.09, -.49]], .18); stroke('haste', [-.7, -.7], [.6, -.7], .08);
ring('waking-song', -.27, -.42, .2, .14, 10); stroke('waking-song', [-.08, -.44], [-.08, .52], .13); line('waking-song', [[-.08, .51], [.5, .7], [.5, .23]], .13); ring('waking-song', .32, -.03, .17, .13, 10);
line('bread', [[-.69, -.48], [-.69, .13], [-.48, .54], [0, .68], [.48, .54], [.69, .13], [.69, -.48], [-.69, -.48]], .17);
for (const x of [-.36, 0, .36]) stroke('bread', [x - .06, .1], [x + .06, .37], .1);
line('coat', [[-.23, .74], [-.67, .49], [-.48, -.03], [-.29, .12], [-.4, -.7], [.4, -.7], [.29, .12], [.48, -.03], [.67, .49], [.23, .74], [0, .51], [-.23, .74]], .14); stroke('coat', [0, .44], [0, -.61], .08);
line('hood', [[-.62, -.55], [-.51, .34], [0, .76], [.51, .34], [.62, -.55], [-.62, -.55]], .17); line('hood', [[-.29, -.23], [-.25, .24], [0, .45], [.25, .24], [.29, -.23]], .12);
for (const x of [-.48, .16]) { polygon('gloves', [[x, -.63], [x, .46], [x + .12, .64], [x + .24, .46], [x + .24, .09], [x + .39, .27], [x + .46, .14], [x + .28, -.21], [x + .28, -.63]]); }
for (const x of [-.55, .15]) { polygon('boots', [[x, .7], [x + .27, .7], [x + .27, -.2], [x + .47, -.39], [x + .47, -.65], [x, -.65]]); }
ring('ring', 0, -.15, .43, .17, 12); polygon('ring', [[-.24, .41], [0, .76], [.24, .41], [0, .17]]);
line('crystal-wrap', [[-.63, -.51], [-.63, .37], [-.31, .61], [.31, .61], [.63, .37], [.63, -.51], [-.63, -.51]], .13);
for (const y of [-.33, .02]) stroke('crystal-wrap', [-.6, y], [.6, y + .16], .12);
polygon('crystal-wrap', [[-.19, .36], [0, .77], [.19, .36], [0, .13]]);
line('cloak', [[-.22, .65], [-.68, -.67], [.68, -.67], [.22, .65], [-.22, .65]], .14); ring('cloak', 0, .57, .18, .1, 8);
ring('seal', 0, .15, .49, .15, 8); line('seal', [[-.29, -.27], [-.4, -.77], [0, -.52], [.4, -.77], [.29, -.27]], .15);
line('name-stone', [[-.54, -.54], [-.64, .2], [-.29, .66], [.38, .6], [.63, .1], [.4, -.62], [-.54, -.54]], .14); line('name-stone', [[-.25, -.3], [-.25, .28], [.26, -.3], [.26, .28]], .11);
line('lesson', [[-.65, -.56], [-.65, .52], [-.3, .61], [0, .41], [.3, .61], [.65, .52], [.65, -.56], [.3, -.45], [0, -.63], [-.3, -.45], [-.65, -.56]], .13); stroke('lesson', [0, -.6], [0, .4], .08);
polygon('paper-bird', [[-.76, .3], [-.22, .2], [-.5, .75], [.13, .38], [.54, .49], [.4, .25], [.77, .16], [.31, -.04], [.08, -.58], [-.18, -.22]]);
polygon('scouting', [[-.67, -.63], [-.67, .67], [.45, .67], [.67, .45], [.67, -.63]]); stroke('scouting', [-.4, -.35], [.4, -.35], .12);
line('eye', [[-.75, 0], [-.4, .36], [0, .49], [.4, .36], [.75, 0], [.4, -.36], [0, -.49], [-.4, -.36], [-.75, 0]], .13); ring('eye', 0, 0, .2, .13, 10);
line('copy-scroll', [[-.5, -.64], [-.5, .49], [-.31, .68], [.31, .68], [.5, .49], [.5, -.64], [-.5, -.64]], .13); line('copy-scroll', [[-.3, -.32], [.25, .32], [.42, .62]], .15); stroke('copy-scroll', [-.1, -.4], [.31, -.4], .08);
polygon('anvil', [[-.73, .3], [-.73, .6], [.25, .6], [.71, .43], [.32, .2], [.18, .2], [.18, -.18], [.51, -.5], [-.51, -.5], [-.18, -.18], [-.18, .3]]);
for (const x of [-.5, 0, .5]) { stroke('closing-ranks', [x, -.73], [x, .73], .14); } stroke('closing-ranks', [-.7, .26], [.7, .26]); stroke('closing-ranks', [-.7, -.26], [.7, -.26]);
for (const y of [-.46, -.02, .42]) { stroke('falling-shelves', [-.64, y + .16], [.61, y - .12], .17); } stroke('falling-shelves', [.29, .77], [.62, .58], .1);
line('gate', [[-.62, -.7], [-.62, .35], [-.34, .7], [.34, .7], [.62, .35], [.62, -.7]], .17); stroke('gate', [-.19, -.65], [-.19, .43]); stroke('gate', [.19, -.65], [.19, .43]);
for (const [glyph, direction] of [['up-stairs', 1], ['down-stairs', -1]] as const) {
  line(glyph, [[-.7, -.62], [-.25, -.62], [-.25, -.28], [.16, -.28], [.16, .08], [.61, .08]], .13);
  stroke(glyph, [.16, .4], [.16, .75 * direction], .12);
  line(glyph, [[-.12, .55 * direction], [.16, .8 * direction], [.44, .55 * direction]], .12);
}
rect('lamp', -.33, -.4, .66, .6); line('lamp', [[-.36, .19], [0, .64], [.36, .19]], .13); rect('lamp', -.43, -.59, .86, .13);
rect('ammo', -.47, -.59, .32, .93); polygon('ammo', [[-.47, .34], [-.31, .64], [-.15, .34]]); rect('ammo', .14, -.59, .32, .93); polygon('ammo', [[.14, .34], [.3, .64], [.46, .34]]);
ring('random', 0, 0, .69, .12, 4); for (const [x, y] of [[-.25, .25], [.25, -.25], [0, 0]]) ring('random', x, y, .055, .09, 6);

/** Engraved signs and the independent, legible benefit badges. */
export function purchaseIconShapes(icon: HordePurchaseIcon, includeGlyph = true): SignShape[] {
  const glyph = paths[icon.glyph];
  if (!glyph) throw new Error(`Missing purchase glyph: ${icon.glyph}`);
  const shapes = includeGlyph ? glyph.map(points => ({ points: points.map(([x, y]): SignPoint => [x * .8 - .08, y * .8 + .06]), ink: 'ivory' as SignInk })) : [];
  icon.badges.slice(0, 2).forEach((badge, i) => {
    const source = paths[badge]; if (!source) throw new Error(`Missing purchase benefit glyph: ${badge}`);
    const x = i ? -.58 : .59, y = -.57;
    shapes.push({ points: [[x - .32, y - .32], [x + .32, y - .32], [x + .32, y + .32], [x - .32, y + .32]], ink: 'brass' });
    source.forEach(points => shapes.push({ points: points.map(([u, v]): SignPoint => [x + u * .32, y + v * .32]), ink: 'accent' }));
  });
  return shapes;
}

export type HordeSignMount = { x: number; z: number; nx: number; nz: number; wall: boolean };
/** Only move visual geometry within the existing interaction reach. Never move
 * an authored purchase, alter collision or attach a sign to an opening door. */
export function hordeSignMount(arena: Arena, it: Interactable): HordeSignMount {
  const g = arena.grid, reach = Math.max(.2, Math.min(1.8, it.radius - .35));
  let best: HordeSignMount | undefined, nearest = Infinity;
  for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    for (let d = .125; d <= reach + .125; d += .125) {
      const x = it.x + dx * d, z = it.z + dz * d, cell = g.cellAt(x, z);
      if (cell < 0) break;
      if (g.tag[cell] >= 0) break;
      if (g.solid[cell] < 2.8) continue;
      const wallX = g.x0 + g.cx(x) + (dx < 0 ? 1 : 0), wallZ = g.z0 + g.cz(z) + (dz < 0 ? 1 : 0);
      const px = dx ? wallX - dx * .07 : it.x, pz = dz ? wallZ - dz * .07 : it.z;
      const distance = Math.hypot(px - it.x, pz - it.z);
      if (distance < nearest && distance <= reach) { nearest = distance; best = { x: px, z: pz, nx: -dx, nz: -dz, wall: true }; }
      break;
    }
  }
  // Interior desks/lesson stands keep their authored location, with a supported
  // enamel display instead of inventing a new colliding wall or moving a shop.
  return best ?? { x: it.x, z: it.z + .9, nx: 0, nz: -1, wall: false };
}
