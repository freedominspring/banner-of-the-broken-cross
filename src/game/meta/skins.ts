// Skins (§15): every skin is earned in play. Recolours are palette swaps of the locked sprite palette: pixels in the
// costume's hue band are remapped (hue / saturation / lightness), skin tones and outlines are left alone.
import type { HeroId } from '../data/heroes';
export interface Recolor { from: [number, number]; hue: number; sat: number; light: number }
export interface SkinDef { id: string; hero: HeroId; name: string; source: string; mastery?: number; recolor: Recolor[] }
export const SKINS: SkinDef[] = [
  { id: 'christian_ash', hero: 'christian', name: 'Ash-Stained Laborer', source: 'Mastery 5', mastery: 5, recolor: [{ from: [345, 40], hue: 30, sat: 0.35, light: 0.8 }] },
  { id: 'christian_storm', hero: 'christian', name: 'Storm-Soaked', source: 'Mastery 15', mastery: 15, recolor: [{ from: [345, 40], hue: 215, sat: 0.6, light: 0.85 }] },
  { id: 'christian_forge', hero: 'christian', name: 'Monument Works Soot', source: 'Mastery 25', mastery: 25, recolor: [{ from: [345, 40], hue: 0, sat: 0.1, light: 0.55 }] },
  { id: 'christian_pilgrim', hero: 'christian', name: 'Pilgrim of the Eternal City', source: 'Mastery 30', mastery: 30, recolor: [{ from: [345, 40], hue: 45, sat: 0.9, light: 1.25 }] },
  { id: 'wayward_three', hero: 'wayward', name: 'Three-Fabric Coat', source: 'Mastery 5', mastery: 5, recolor: [{ from: [190, 260], hue: 95, sat: 0.6, light: 0.9 }] },
  { id: 'wayward_dusk', hero: 'wayward', name: 'Banquet Dusk', source: 'Mastery 15', mastery: 15, recolor: [{ from: [190, 260], hue: 280, sat: 0.7, light: 0.85 }, { from: [345, 20], hue: 40, sat: 0.8, light: 1.0 }] },
  { id: 'wayward_mourning', hero: 'wayward', name: 'Mourning Colours', source: 'Mastery 25', mastery: 25, recolor: [{ from: [190, 260], hue: 0, sat: 0.05, light: 0.45 }, { from: [345, 20], hue: 0, sat: 0.1, light: 0.6 }] },
  { id: 'wayward_restored', hero: 'wayward', name: 'Prince Restored', source: 'Mastery 30', mastery: 30, recolor: [{ from: [190, 260], hue: 48, sat: 0.85, light: 1.2 }, { from: [345, 20], hue: 0, sat: 1.0, light: 0.8 }] },
  { id: 'natalie_scarf', hero: 'natalie', name: 'Factory Scarf', source: 'Mastery 5', mastery: 5, recolor: [{ from: [90, 170], hue: 20, sat: 0.55, light: 0.85 }] },
  { id: 'natalie_wanderer', hero: 'natalie', name: 'Library Wanderer', source: 'Mastery 15', mastery: 15, recolor: [{ from: [90, 170], hue: 215, sat: 0.6, light: 0.9 }] },
  { id: 'natalie_ink', hero: 'natalie', name: 'Inkwell', source: 'Mastery 25', mastery: 25, recolor: [{ from: [90, 170], hue: 250, sat: 0.25, light: 0.5 }] },
  { id: 'natalie_reader', hero: 'natalie', name: 'Reader of the Forbidden Stacks', source: 'Mastery 30', mastery: 30, recolor: [{ from: [90, 170], hue: 200, sat: 0.9, light: 1.25 }] },
  // §17.2 Map Secret reward (granted by bankRun when "Restoration by Dispersed Word" is completed)
  { id: 'bard_dispersed', hero: 'bard', name: 'The Dispersed Word', source: 'Map Secret: Restoration by Dispersed Word', recolor: [{ from: [180, 280], hue: 45, sat: 0.8, light: 1.15 }] },
];
export const skinsFor = (h: HeroId) => SKINS.filter(s => s.hero === h);
export const skinUnlocked = (s: SkinDef, masteryLevel: number, owned: string[]) => owned.includes(s.id) || (s.mastery !== undefined && masteryLevel >= s.mastery);
const inBand = (h: number, [a, b]: [number, number]) => (a <= b ? h >= a && h <= b : h >= a || h <= b);
function rgb2hsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2; if (mx === mn) return [0, 0, l];
  const d = mx - mn; const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, s, l];
}
function hsl2rgb(h: number, s: number, l: number): [number, number, number] {
  const f = (n: number) => { const k = (n + h / 30) % 12; const a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)];
}
/** palette swap in place on RGBA pixels: costume pixels (saturated enough, inside a hue band) move to the new hue */
export function recolorPixels(px: Uint8ClampedArray | Uint8Array, rules: Recolor[]) {
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 8) continue; const [h, s, l] = rgb2hsl(px[i], px[i + 1], px[i + 2]); if (s < 0.18 || l < 0.08 || l > 0.92) continue;
    const r = rules.find(q => inBand(h, q.from)); if (!r) continue; const [nr, ng, nb] = hsl2rgb(r.hue, Math.min(1, s * r.sat), Math.min(0.95, l * r.light)); px[i] = nr; px[i + 1] = ng; px[i + 2] = nb;
  }
}
