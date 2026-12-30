import { describe, it, expect } from 'vitest';
import { BarkDirector, voDuration } from '../src/game/barks';
import { CodexBook, CODEX, codexTitle } from '../src/game/codex';
import { OrbitCamera } from '../src/game/render/camera';
import { buildArena } from '../src/game/map';
import { buildCampaignTavern } from '../src/game/map';
import { Grid } from '../src/engine/grid';
import { buildWorldMesh, buildDynamicMesh } from '../src/game/render/world-mesh';
import { aimDir } from '../src/game/guns';
import { emptyCommand } from '../src/game/types';

describe('barks', () => {
  it('round start picks a hero line; higher-priority speech waits instead of interrupting', () => {
    const lines: string[] = []; const b = new BarkDirector('christian', () => 0.1, x => lines.push(x.line.id));
    b.handle({ t: 'bark', trigger: 'round_start' }); expect(b.current?.line.id).toMatch(/^bark_christian_round_start/);
    expect(b.current!.dur).toBeCloseTo(voDuration(b.current!.line.text) + 0.8);
    b.update(0.1, 0.2); expect(b.current?.line.trigger).toBe('round_start'); expect(b.queue[0]?.line.trigger).toBe('low_health');
  });
  it('Masked Eight intro plays narrator then hero; jest maps to Wayward taunts', () => {
    const b = new BarkDirector('wayward', () => 0.1); b.handle({ t: 'bark', trigger: 'round_masked_eight' });
    expect(b.current?.speaker).toBe('narrator'); expect(b.queue[0]?.speaker).toBe('wayward');
    const w = new BarkDirector('wayward', () => 0.1); w.handle({ t: 'bark', trigger: 'jest', speaker: 'wayward' }); expect(w.current?.line.id).toMatch(/taunt_joke/);
  });
  it('kill barks respect cooldown', () => {
    const b = new BarkDirector('natalie', () => 0.01); for (let i = 0; i < 5; i++) b.handle({ t: 'enemyDeath', e: i, x: 0, z: 0, bodyless: false, id: 'orc_grunt' });
    expect(b.log.length).toBe(1);
  });
});
describe('codex', () => {
  it('unlocks on spawn and zone, persists, ignores unknown ids', () => {
    const mem = new Map<string, string>(); const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
    const c = new CodexBook(st); c.handle({ t: 'spawn', e: 1, id: 'orc_grunt' }); c.enterZone('bw'); c.handle({ t: 'spawn', e: 2, id: 'not_a_thing' });
    expect([...c.unlocked].sort()).toEqual(['codex_enemy_orc_grunt', 'codex_location_burned_wing']);
    expect(new CodexBook(st).unlocked.size).toBe(2); expect(codexTitle('codex_enemy_orc_grunt')).toBe('Orc Grunt'); expect(CODEX.length).toBeGreaterThan(40);
  });
});
describe('camera', () => {
  it('keeps near-vertical grid rays bounded and campaign camera positions finite', () => {
    const grid = new Grid(-24, -20, 48, 276);
    grid.solid.fill(0);
    expect(grid.raycast(-0.55, 4, -0.55 + Math.sin(Math.PI) * 4, 8, 1.5)).toBe(1);
    grid.solid[grid.idx(grid.cx(-0.55), grid.cz(6))] = 10;
    expect(grid.raycast(-0.55, 4, -0.55 + Math.sin(Math.PI) * 4, 8, 1.5)).toBeCloseTo(0.5, 5);

    const arena = buildCampaignTavern(); const cam = new OrbitCamera(); cam.yaw = Math.PI;
    for (let i = 0; i < 30; i++) cam.update(1 / 60, 0, 0, 3, arena.grid, { ads: 0, shoulderSide: 1, kick: { pitch: 0, yaw: 0 }, shake: [0, 0, 0], fovPunch: 0, aspect: 16 / 9 });
    expect(cam.eye.every(Number.isFinite)).toBe(true);
    expect(Math.abs(cam.eye[2])).toBeLessThan(30);
  });

  it('aim ray matches the camera forward (crosshair = shot direction) and collides with walls', () => {
    const a = buildArena(); const cam = new OrbitCamera(); cam.yaw = 0.7; cam.pitch = 0.3;
    cam.update(1 / 60, 0, 0, -20, a.grid, { ads: 0, shoulderSide: 1, kick: { pitch: 0.02, yaw: 0.01 }, shake: [0, 0, 0], fovPunch: 0, aspect: 16 / 9 });
    const c = emptyCommand(); c.camYaw = cam.aimYaw; c.camPitch = cam.aimPitch; const d = aimDir(c);
    for (let i = 0; i < 3; i++) expect(d[i]).toBeCloseTo(cam.fwd[i], 5);
    // backing into a wall pulls the boom in
    const near = new OrbitCamera(); near.yaw = Math.PI; for (let i = 0; i < 30; i++) near.update(1 / 60, 0, 0, -20, a.grid, { ads: 0, shoulderSide: 1, kick: { pitch: 0, yaw: 0 }, shake: [0, 0, 0], fovPunch: 0, aspect: 1.7 });
    expect(a.grid.solidAt(near.eye[0], near.eye[2])).toBeLessThan(9.5);
  });
});
describe('world mesh', () => {
  it('builds floors, merged walls and props; dynamic mesh shows closed doors and barricades', () => {
    const a = buildArena(); const m = buildWorldMesh(a); expect(m.count).toBeGreaterThan(5000); expect(m.count % 3).toBe(0); expect(m.data.length).toBe(m.count * 11);
    const d0 = buildDynamicMesh(a, 0).count; a.doors.forEach(d => { d.open = true; }); expect(buildDynamicMesh(a, 0).count).toBeLessThan(d0);
  });
});
import { normalizeWriting } from '../src/game/writing';
import { audioCredits } from '../src/game/ui/credits';
import audioManifest from '../assets/audio/audio-manifest.json';
describe('writing loaders are tolerant (v3-ready)', () => {
  it('accepts arrays or wrapped objects, skips bad entries, dedupes ids, normalizes case', () => {
    const r = normalizeWriting({ version: 3, lines: [{ id: 'a', text: 'x', speaker: 'Christian', trigger: 'ROUND_START', mood: 'new field' }, { id: 'b' }, 7, { id: 'a', line: 'y' }] });
    expect(r.lines.length).toBe(1); expect(r.lines[0].text).toBe('y'); expect(r.warnings.length).toBe(3);
    expect(normalizeWriting([{ id: 'c', text: 'z', speaker: 'Natalie' }]).lines[0].speaker).toBe('natalie');
    expect(normalizeWriting(null).lines).toEqual([]);
  });
});
describe('credits', () => {
  it('lists CC BY sources first with attribution', () => {
    const c = audioCredits(audioManifest as any); expect(c.length).toBeGreaterThan(20);
    expect(c.slice(0, 3).every(s => s.license.startsWith('CC-BY'))).toBe(true); expect(c.some(s => s.author.includes('Matthew Pablo'))).toBe(true);
  });
});
