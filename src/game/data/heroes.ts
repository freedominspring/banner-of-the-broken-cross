// §5 starter heroes. Timings are seconds; dmg is multiplier of weapon base.
export type HeroId = 'christian' | 'wayward' | 'natalie' | 'edmund' | 'bard' | 'aseel' | 'kayfa' | 'stone' | 'amara' | 'walter';
export interface AttackDef {
  name: string; startup: number; active: number; recovery: number; dmg: number;
  range: number; arc: number; knock: number; hitstop: number; lunge: number;
  guardBreak?: boolean; knockdown?: boolean; stun?: number; launch?: boolean; kind: 'light' | 'heavy' | 'combo';
  wave?: boolean; // Natalie force wave (ranged cone push)
  cost?: number; // Radiance cost for heavy casts (v0.6: casts are rare and heavy)
}
export interface HeroDef {
  id: HeroId; name: string; title: string; role: string; hp: number; speed: number; color: [number, number, number]; accent: [number, number, number];
  signature: string; resource: 'focus' | 'radiance'; resourceMax: number; critChance: number;
  lights: AttackDef[]; heavy: AttackDef; combos: Record<string, AttackDef>;
  ranged: { name: string; ammo: number; costRes?: number };
  abilities: [{ name: string; cost: number; desc: string }, { name: string; cost: number; desc: string }];
  ultimate: { name: string; desc: string }; passive: { name: string; desc: string };
  difficulty: number; blurb: string;
}
const L = (name: string, startup: number, active: number, recovery: number, dmg: number, range: number, arc: number, knock = 0.6, lunge = 2.5, extra: Partial<AttackDef> = {}): AttackDef =>
  ({ name, startup, active, recovery, dmg, range, arc, knock, hitstop: 0.04, lunge, kind: 'light', ...extra });
const H = (name: string, startup: number, active: number, recovery: number, dmg: number, range: number, arc: number, knock = 2.2, lunge = 3, extra: Partial<AttackDef> = {}): AttackDef =>
  ({ name, startup, active, recovery, dmg, range, arc, knock, hitstop: 0.08, lunge, kind: 'heavy', ...extra });

export const HEROES: Record<HeroId, HeroDef> = {
  christian: {
    id: 'christian', name: 'Christian Ehrlichman', title: 'The Witness', role: 'Warrior / Anchor', hp: 150, speed: 5.0,
    color: [0.62, 0.32, 0.18], accent: [1.0, 0.55, 0.15], signature: 'Sword of Isaiah', resource: 'focus', resourceMax: 100, critChance: 0.08,
    lights: [L('Slash', 0.12, 0.08, 0.22, 1.0, 2.4, 110), L('Backhand', 0.11, 0.08, 0.22, 1.0, 2.4, 110), L('Rising Cut', 0.12, 0.08, 0.24, 1.1, 2.5, 100), L('Twin Arc', 0.13, 0.09, 0.26, 1.15, 2.6, 140), L('Witness Thrust', 0.16, 0.1, 0.38, 1.6, 3.0, 70, 2.0, 4, { hitstop: 0.06 })],
    heavy: H('Overhead', 0.38, 0.12, 0.42, 2.4, 2.8, 100, 2.5, 2.5, { guardBreak: true }),
    combos: {
      LLH: H('Monument Haul', 0.24, 0.12, 0.4, 1.8, 2.4, 120, 3.0, 6, { stun: 1.5, guardBreak: true }),
      HH: H('Hold the Rope', 0.34, 0.12, 0.5, 3.0, 3.0, 140, 2.5, 2, { knockdown: true, hitstop: 0.1 }),
    },
    ranged: { name: 'Hurled Rubble', ammo: 6 },
    abilities: [{ name: 'Devour the Spell', cost: 30, desc: '3s stance: absorb hostile magic (and friendly casts within 4m), +1 flame stage per spell' }, { name: 'Anchor the Path', cost: 35, desc: 'Plant a Storm-anchor; recast within 20s to snap back leaving a fire trail' }],
    ultimate: { name: 'Hold the Narrow Passage', desc: '10s: max flame, 360° cleaves, consumes every enemy projectile within 6m' }, // v0.6 §26.15 rename
    passive: { name: 'Concentration Flame', desc: 'Flame grows with unbroken combos (5 stages), shrinks when hit' },
    difficulty: 1, blurb: 'A laborer from the monument works who wields the Sword of Isaiah. Holds chokepoints, eats cultist magic.',
  },
  wayward: {
    id: 'wayward', name: 'Wayward Prince', title: 'The Prodigal Prince', role: 'Duelist / Parry-Reflect', hp: 120, speed: 6.0,
    color: [0.2, 0.3, 0.7], accent: [0.8, 0.12, 0.15], signature: "The Father's Sword", resource: 'focus', resourceMax: 100, critChance: 0.22,
    lights: [L('Thrust', 0.09, 0.07, 0.18, 0.85, 2.6, 60), L('Lunge', 0.09, 0.07, 0.18, 0.85, 2.7, 60, 0.5, 3), L('Flick', 0.08, 0.07, 0.18, 0.9, 2.6, 80), L('Fencer\'s Lunge', 0.1, 0.08, 0.3, 1.5, 3.1, 50, 1.2, 4.5, { hitstop: 0.05 }), L('Flourish', 0.12, 0.1, 0.3, 1.2, 2.6, 160)],
    heavy: H('Royal Cleave', 0.32, 0.1, 0.38, 2.1, 2.7, 110, 2.0, 3, { guardBreak: true }),
    combos: {
      LLLL: L('Lightning Fencer', 0.07, 0.06, 0.28, 1.8, 3.2, 50, 1.5, 5, { hitstop: 0.06 }),
      SH: H('Jousting Lunge', 0.15, 0.3, 0.35, 2.2, 2.0, 90, 2.5, 26, { knockdown: true }),
    },
    ranged: { name: 'Tavern Toss', ammo: 8 },
    abilities: [{ name: 'A Jest for the Occasion', cost: 25, desc: 'Taunt: enemies in 10m target you 4s; each dodge/parry +10 Valor' }, { name: 'Break the Spell', cost: 35, desc: 'Cone strike that dispels shields & spells (costs 5% HP)' }],
    ultimate: { name: 'The Remembered Road', desc: 'Plant the sword: an 8s line of light enemies cannot cross' },
    passive: { name: 'Deflect & Grief', desc: 'Perfect parries reflect magic. Grief fills when hurt: spend as Wrath (ability 2 while full) ' },
    difficulty: 2, blurb: 'An exiled medieval prince in a three-fabric coat. Duels elites, reflects casters, farms Valor.',
  },
  natalie: {
    id: 'natalie', name: 'Natalie Gabler', title: 'The Reader', role: 'Mage-Swordswoman / Precision Control', hp: 120 /* v0.9 balance: 105 → 120 (CEO-approved, playtest report) */, speed: 5.2,
    color: [0.85, 0.35, 0.15], accent: [0.35, 0.65, 1.0], signature: "Blue Light & the Reader's Edge", resource: 'radiance', resourceMax: 150, critChance: 0.1,
    // v0.6 §26.17: a short sword. Reader's Edge (L-L-L) is quick, plain and economical
    lights: [L('Edge: Cut', 0.09, 0.07, 0.2, 0.9, 2.3, 90, 0.6), L('Edge: Return', 0.09, 0.07, 0.2, 0.9, 2.3, 90, 0.6), L("Reader's Edge", 0.1, 0.08, 0.26, 1.15, 2.5, 70, 0.9, 3)],
    heavy: H('Force Shove', 0.3, 0.1, 0.4, 1.6, 3.2, 90, 4.5, 1, {}),
    combos: {
      LLH: H('Sheet of Force', 0.26, 0.12, 0.45, 1.8, 7.0, 70, 7.0, 0, { wave: true, stun: 0.8, cost: 35 }),
    },
    ranged: { name: 'Thread of Blue Light / Palm Burst', ammo: 0, costRes: 15 },
    abilities: [{ name: 'Lothen Circle', cost: 40, desc: '6m circle, 6s: reveals bindings; enemies inside lose you and their spells fizzle; casting it raises a 45-point Radiance Ward' }, { name: 'Fire in the Hand', cost: 30, desc: 'Cone of fire with Burn. Self-burn 4% HP within 3m of hide/wing enemies' }],
    ultimate: { name: 'Until My Dying Breath', desc: '10s rally: +30% damage, immune to fear, charm and voice; downed companions revive' }, // v0.6 §26.17: a rally, no reveal
    passive: { name: 'Radiance & Overload', desc: 'Casting above 100 Radiance overloads (+50% power, costs 2% HP, never below half health)' },
    difficulty: 3, blurb: 'A book-pulp factory worker who rescues forbidden pages. Blue light answers her. Controls waves.',
  },
  // §6 #4 recruit: Edmund, the former Magisterium priest turned mechanic [B1 ch5, ch13] (NOT Edmund of the Eastern Line).
  edmund: {
    id: 'edmund', name: 'Edmund', title: 'The Mechanic', role: 'Wrench-and-Maul Bruiser / Repair', hp: 165, speed: 4.8,
    color: [0.36, 0.3, 0.26], accent: [0.95, 0.7, 0.3], signature: 'Maul and Wrench', resource: 'focus', resourceMax: 100, critChance: 0.06,
    lights: [L('Wrench Swing', 0.14, 0.09, 0.26, 1.05, 2.4, 120, 1.0), L('Backhand Wrench', 0.13, 0.09, 0.26, 1.05, 2.4, 120, 1.0), L('Maul Hook', 0.16, 0.1, 0.32, 1.35, 2.6, 110, 1.6, 2.5, { hitstop: 0.06 })],
    heavy: H('Maul Drop', 0.42, 0.12, 0.46, 2.7, 2.7, 110, 3.0, 2, { guardBreak: true, knockdown: true, hitstop: 0.1 }),
    combos: {
      LLH: H('Torque Throw', 0.26, 0.12, 0.42, 2.0, 2.6, 140, 3.5, 4, { stun: 1.4 }),
      HH: H('Repentance', 0.4, 0.14, 0.55, 3.2, 3.2, 360, 3.0, 0, { knockdown: true, hitstop: 0.12 }),
    },
    ranged: { name: 'Rivet Sparks / Thrown Wrench', ammo: 0, costRes: 10 },
    abilities: [{ name: 'Field Repair', cost: 25, desc: 'Restore 3 segments of the nearest barricade within 8m (heals 15% HP if none needs it)' }, { name: 'Shop-Floor Slam', cost: 30, desc: 'Ground slam: 4m knockdown ring' }],
    ultimate: { name: 'The List of Names', desc: '10s: every barricade within 14m is rebuilt and you take half damage' },
    passive: { name: 'Repair & Repent', desc: 'Repairs barricades 3× faster. +1% damage reduction per round survived without a barricade falling (max 15%)' },
    difficulty: 1, blurb: 'A former Magisterium priest who left for the workshop. Holds doors, mends them, and keeps a list of names.',
  },
  // ---- §6 recruits #5–#10. Kits follow the §6 verbs and the §7 projectile table; numbers are [TUNING].
  bard: {
    id: 'bard', name: 'The Bard-prophet', title: 'Protector of the Realm', role: 'Arcane Swordsman', hp: 125, speed: 5.6,
    color: [0.45, 0.2, 0.5], accent: [0.6, 0.8, 1.0], signature: 'Sword and Spoken Words', resource: 'focus', resourceMax: 100, critChance: 0.14,
    lights: [L('Drawn Sword', 0.1, 0.08, 0.2, 0.95, 2.5, 100), L('Return Cut', 0.1, 0.08, 0.2, 0.95, 2.5, 100), L('Scholar\'s Lunge', 0.11, 0.08, 0.24, 1.1, 2.8, 70, 0.8, 3.5), L('Lightning Edge', 0.12, 0.09, 0.3, 1.4, 2.8, 120, 1.2, 3, { hitstop: 0.06 })],
    heavy: H('Word Upon the Blade', 0.34, 0.1, 0.4, 2.2, 2.8, 110, 2.2, 3, { guardBreak: true }),
    combos: { LLH: H('Heat Line', 0.24, 0.12, 0.42, 1.9, 3.2, 120, 2.6, 4, { stun: 0.8 }), HH: H('Ranks Closing', 0.36, 0.12, 0.5, 2.8, 3.0, 200, 3.0, 2, { knockdown: true }) },
    ranged: { name: 'Lightning Down the Blade / Word of Heat', ammo: 0, costRes: 10 },
    abilities: [{ name: 'Superhuman Speed', cost: 25, desc: '4s burst: +60% speed, lightning fires twice' }, { name: 'The Hidden Plate', cost: 30, desc: 'A ward over the heart absorbs 60 damage' }],
    ultimate: { name: "Speaks the Library's Name", desc: 'Shelves close ranks: catalog chains bind two enemies for 6s and lightning cuts strike everything within 6m' },
    passive: { name: 'Words & Haste', desc: 'Every third light strike sends lightning down the blade into one more enemy' },
    difficulty: 2, blurb: 'A protector and scholar of the Arcane Arts who duels with a sword and spoken words of heat and lightning.',
  },
  aseel: {
    id: 'aseel', name: 'Aseel', title: 'Steward of the Eternal City', role: 'Defender / Earth Control', hp: 155, speed: 5.0,
    color: [0.3, 0.22, 0.4], accent: [0.75, 0.55, 1.0], signature: 'Short Sword and Silver Orb', resource: 'focus', resourceMax: 100, critChance: 0.08,
    lights: [L('Steward\'s Cut', 0.1, 0.08, 0.22, 1.0, 2.3, 100), L('Guard Turn', 0.1, 0.08, 0.22, 1.0, 2.3, 100), L('Crystal Cross Bash', 0.14, 0.09, 0.3, 1.3, 2.2, 120, 2.2, 2, { stun: 0.5 })],
    heavy: H('Splitting Fist', 0.38, 0.12, 0.45, 2.4, 3.0, 140, 3.2, 1, { knockdown: true, guardBreak: true }),
    combos: { LLH: H('Fissure Line', 0.3, 0.14, 0.45, 2.0, 5.0, 40, 2.0, 0, { wave: true, knockdown: true }), HH: H('Basalt Ledge', 0.4, 0.12, 0.5, 2.6, 3.0, 360, 3.5, 0, { stun: 1.0 }) },
    ranged: { name: 'Silver Orb Shot / Splitting Fist line', ammo: 0, costRes: 14 },
    abilities: [{ name: 'Splitting Fist', cost: 30, desc: 'Ground slam opens a fissure: enemies in a 6m cone are thrown down' }, { name: 'The Wardens Hold', cost: 25, desc: 'Ward of 50 + every enemy within 10m turns on you' }],
    ultimate: { name: 'The Third Is Your Steward', desc: '10s: take 40% less damage and every hit marks the wound' },
    passive: { name: 'Measured Wounds', desc: 'The Silver Orb marks the wound: marked enemies show HP and take +25% damage from her' },
    difficulty: 1, blurb: 'The Steward of the Eternal City, whose wardens are her guards. Holds the line and splits the ground under Orcs.',
  },
  kayfa: {
    id: 'kayfa', name: 'Kayfa', title: 'Engineer of the Great Lothen', role: 'Lamp-Engineer / Deployables', hp: 135, speed: 5.1,
    color: [0.4, 0.35, 0.2], accent: [0.6, 0.85, 1.0], signature: 'Hand Lamp and Relay Wards', resource: 'focus', resourceMax: 100, critChance: 0.06,
    lights: [L('Lamp-Hook Swipe', 0.11, 0.08, 0.24, 0.85, 2.3, 110), L('Spanner Return', 0.11, 0.08, 0.24, 0.85, 2.3, 110), L('Arc Jolt', 0.13, 0.09, 0.3, 1.1, 2.4, 120, 1.4, 2, { stun: 0.4 })],
    heavy: H('Overcharge', 0.34, 0.1, 0.42, 1.8, 3.4, 100, 2.6, 1, {}),
    combos: { LLH: H('Relay Burst', 0.28, 0.12, 0.45, 1.6, 6.0, 70, 5.0, 0, { wave: true, stun: 0.6 }), HH: H('Lothen Flash', 0.36, 0.12, 0.5, 2.2, 3.2, 360, 3.0, 0, { stun: 1.0 }) },
    ranged: { name: 'Relay Beam / Relay Lamp', ammo: 0, costRes: 3 },
    abilities: [{ name: 'Relay Ward', cost: 30, desc: 'Deploy a lamp-ward (max 3) that zaps enemies within 7m for 20s' }, { name: 'The Fold', cost: 25, desc: 'A ninety-heartbeat fold: step 9m through space' }],
    ultimate: { name: 'Ninety Heartbeats', desc: '10s: every ward fires twice as fast and the beam costs nothing' },
    passive: { name: 'Relay Engineer', desc: 'The beam ramps up the longer it stays on one target' },
    difficulty: 2, blurb: 'The engineer who keeps the Great Lothen burning. Builds a lit perimeter and holds it with relay wards.',
  },
  stone: {
    id: 'stone', name: 'Stone', title: 'Storyteller of the Blue Lamp', role: 'Revealer / Support Swordsman', hp: 135, speed: 5.0,
    color: [0.3, 0.32, 0.4], accent: [0.35, 0.55, 1.0], signature: 'Sword and the Lamp of Absences', resource: 'focus', resourceMax: 100, critChance: 0.12,
    lights: [L('Old Cut', 0.11, 0.08, 0.22, 1.0, 2.4, 100), L('Second Telling', 0.11, 0.08, 0.22, 1.0, 2.4, 100), L('Black-Line Cut', 0.13, 0.09, 0.3, 1.35, 2.6, 60, 1.0, 3, { hitstop: 0.06 })],
    heavy: H('The Ending', 0.36, 0.12, 0.42, 2.5, 2.8, 90, 2.2, 3, { guardBreak: true }),
    combos: { LLH: H('Told Twice', 0.26, 0.12, 0.44, 2.0, 2.8, 120, 2.6, 3, { stun: 1.0 }), HH: H('Absence', 0.38, 0.12, 0.5, 3.0, 3.0, 140, 3.0, 2, { knockdown: true }) },
    ranged: { name: 'Lamp Glints / Blue Flare', ammo: 0, costRes: 12 },
    abilities: [{ name: 'Cut the Black Line', cost: 30, desc: 'A lunge cut: triple damage to a revealed enemy' }, { name: 'Lamp of Absences', cost: 30, desc: 'Reveal and slow every enemy within 9m for 6s' }],
    ultimate: { name: 'The Story of the Blue Lamp', desc: '10s: everything within 14m is revealed and every hit on a revealed enemy is a critical' },
    passive: { name: 'Absences Shown', desc: 'Revealed enemies ("black lines") take +50% damage from his sword' },
    difficulty: 2, blurb: 'An old storyteller whose blue lamp shows absences wearing the expectation of matter, and the black lines his sword cuts.',
  },
  amara: {
    id: 'amara', name: 'Amara', title: 'Who Counted Exits', role: 'Infiltrator / Crit Assassin', hp: 140, speed: 6.0,
    color: [0.15, 0.15, 0.18], accent: [0.6, 0.6, 0.7], signature: 'Knife and the Black Shard', resource: 'focus', resourceMax: 100, critChance: 0.25,
    lights: [L('Quick Knife', 0.08, 0.06, 0.16, 0.8, 2.1, 80), L('Under the Guard', 0.08, 0.06, 0.16, 0.8, 2.1, 80), L('Kidney Strike', 0.09, 0.07, 0.2, 1.0, 2.2, 60), L('Open the Exit', 0.1, 0.08, 0.28, 1.5, 2.4, 50, 0.8, 4, { hitstop: 0.06 })],
    heavy: H('Through the Gap', 0.3, 0.1, 0.36, 2.0, 2.6, 60, 1.6, 5, {}),
    combos: { LLLL: L('Every Exit', 0.07, 0.06, 0.26, 1.8, 2.6, 60, 1.2, 5, { hitstop: 0.06 }), HH: H('Black Shard Drive', 0.32, 0.1, 0.42, 2.6, 2.6, 60, 2.0, 4, { stun: 0.6 }) },
    ranged: { name: 'Black Shard / Smoke Step', ammo: 0, costRes: 15 },
    abilities: [{ name: 'Count the Exits', cost: 25, desc: '4s stealth: enemies lose you; the next hit deals double damage' }, { name: 'The Black Shard', cost: 20, desc: 'Mark the nearest enemy for the whole fight: +30% damage taken' }],
    ultimate: { name: 'Every Exit Counted', desc: '8s: stealth, and every hit is a critical backstab' },
    passive: { name: 'Count the Exits', desc: 'A perfect dodge cloaks her. Backstabs deal +60% and execute non-elites below 40% HP' },
    difficulty: 3, blurb: 'A relief volunteer who counted exits and carries a black shard. Fights from behind and in the gaps.',
  },
  walter: {
    id: 'walter', name: 'Walter World-Bender', title: 'Folder of Thresholds', role: 'Space-Bender / High-Risk Caster', hp: 105, speed: 5.2,
    color: [0.2, 0.25, 0.3], accent: [0.85, 0.6, 1.0], signature: 'The Stone Dagger', resource: 'focus', resourceMax: 100, critChance: 0.1,
    lights: [L('Stone Dagger', 0.09, 0.07, 0.2, 0.85, 2.2, 90), L('Cut the Relation', 0.09, 0.07, 0.2, 0.9, 2.2, 90), L('Fold Strike', 0.12, 0.08, 0.28, 1.2, 2.4, 100, 3.5, 2)],
    heavy: H('Folded Floor', 0.34, 0.12, 0.42, 1.9, 3.2, 140, 4.5, 0, { knockdown: true }),
    combos: { LLH: H('Thresholds Crossed', 0.26, 0.12, 0.44, 1.8, 6.5, 70, 6.0, 0, { wave: true, stun: 0.8 }), HH: H('Inside Out', 0.38, 0.12, 0.5, 2.6, 3.2, 360, 5.0, 0, { knockdown: true }) },
    ranged: { name: 'Fold Bolt / Fold Self', ammo: 0, costRes: 15 },
    abilities: [{ name: 'Fold the Threshold', cost: 30, desc: 'Fold space: every enemy within 9m is pulled to a point 3m in front of you' }, { name: 'The Stone Dagger', cost: 20, desc: 'Cut every chain and binding within 6m (and his palm: 3% HP)' }],
    ultimate: { name: 'Unfold', desc: '10s: space pushes every enemy within 7m away; Fold Bolts cost no Focus or blood' },
    passive: { name: 'A Matching Line', desc: 'Folding costs blood: Fold Bolts cost 1% HP, the dagger 3%' },
    difficulty: 3, blurb: 'The adult Walter, who folds space between thresholds. Every cut costs him a matching line across his palm.',
  },
};
export const HERO_IDS: HeroId[] = ['christian', 'wayward', 'natalie', 'edmund', 'bard', 'aseel', 'kayfa', 'stone', 'amara', 'walter'];
/** the three starters (§5); recruits (§6) join through the unlock table + a Recruitment Trial */
export const STARTER_IDS: HeroId[] = ['christian', 'wayward', 'natalie'];
export const RECRUIT_IDS: HeroId[] = ['edmund', 'bard', 'aseel', 'kayfa', 'stone', 'amara', 'walter'];
