// Authored multi-view sprite selection. More views require real artwork; never
// fabricate intermediate views by mirroring or relabeling eight existing rows.
import { wrapAngle } from '../math';
export const DIRS = ['S', 'SW', 'W', 'NW', 'N', 'NE', 'E', 'SE'] as const;
export type Dir = typeof DIRS[number];
export const DIRS_16 = ['S','SSW','SW','WSW','W','WNW','NW','NNW','N','NNE','NE','ENE','E','ESE','SE','SSE'] as const;
export const DIRS_32: readonly string[] = DIRS_16.flatMap(name => [name, `${name}+11.25`]);
export function directionOrder(count: number): readonly string[] {
  if(count===8)return DIRS;
  if(count===16)return DIRS_16;
  if(count===32)return DIRS_32;
  throw new Error('Unsupported authored sprite view count: '+count);
}
export function viewCount(rows: number) { return rows===16 || rows===32 ? rows : 8; }
/** Signed gait playback keeps logical facing (including aim/lock-on) intact.
 * A small side-on dead band prevents alternating forward/backward footfalls. */
export function gaitDirection(yaw: number, dx: number, dz: number, previous: 1 | -1 = 1): 1 | -1 {
  const distance = Math.hypot(dx, dz);
  if (distance < 1e-5) return previous;
  const forward = (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / distance;
  return forward < -.2 ? -1 : forward > .2 ? 1 : previous;
}
/** raw direction index for an entity facing `yaw` seen from a camera with yaw `camYaw` (both: 0 = +Z, atan2(x, z)). */
export function dirIndex(yaw: number, camYaw: number, count = 8): number {
  directionOrder(count);
  const rel = wrapAngle(yaw - camYaw); // 0 = facing away from camera (N), ±π = facing camera (S)
  return (((Math.round((Math.PI - rel) / (Math.PI*2/count)) % count) + count) % count);
}
/** with hysteresis: keep `prev` until the angle leaves prev's sector by more than `hyst` radians (default 5°). */
export function dirIndexHyst(yaw: number, camYaw: number, prev: number, hyst = (5 * Math.PI) / 180, count = 8): number {
  const raw = dirIndex(yaw, camYaw, count); if (prev < 0 || prev>=count || raw === prev) return raw;
  const step=Math.PI*2/count;
  const rel = wrapAngle(yaw - camYaw); const center = Math.PI - prev * step; // rel value at the center of prev's sector
  const d = Math.abs(wrapAngle(rel - center));
  return d <= step / 2 + hyst*8/count ? prev : raw;
}
/** map a direction index to a sheet row given an override order and mirroring (returns [row, flipX]). */
export function rowFor(idx: number, order: readonly string[] = DIRS, mirror = false, rows = 8, indexCount = 8): [number, boolean] {
  if (rows === 1) return [0, false];
  const count=viewCount(rows), mapped=((Math.round(idx*count/indexCount)%count)+count)%count;
  let name: string = directionOrder(count)[mapped]; let flip = false;
  if (mirror && (name === 'NE' || name === 'E' || name === 'SE')) { name = name === 'NE' ? 'NW' : name === 'E' ? 'W' : 'SW'; flip = true; }
  const r = order.indexOf(name); return [r < 0 ? 0 : r, flip];
}
