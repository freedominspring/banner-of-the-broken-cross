import { ROOM_WALL_ATLAS } from '../../engine/render/shaders';

/** Atlas rows run from Unwritten (-4) to Crown (+4). Each row follows HORDE_ROOM_IDS. */
export function roomWallMaterial(floor: number, zoneIndex: number): number | undefined {
  const { firstMaterial, columns, rows } = ROOM_WALL_ATLAS;
  const row = floor + Math.floor(rows / 2);
  if (!Number.isInteger(row) || row < 0 || row >= rows
    || !Number.isInteger(zoneIndex) || zoneIndex < 0 || zoneIndex >= columns) return;
  return firstMaterial + row * columns + zoneIndex;
}
