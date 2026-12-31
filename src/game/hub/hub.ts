// The walkable Threshold Archive. Same renderer, camera and sprites as a run, but no Sim: a light kinematic walker
// with grid collision, station prompts, NPCs, and station menus (stations.ts). Market time ticks while you're here.
import { STARTER_IDS } from '../data/heroes';
import type { AudioEngine, Bus } from '../../engine/audio';
import { Renderer, type SceneU } from '../../engine/render/renderer';
import { FramePacer } from '../../engine/render/graphics';
import { nearestLights } from '../../engine/render/light-selection';
import { SpriteLibrary } from '../../engine/render/sprites';
import { BrowserDevices } from '../../engine/input/devices';
import { InputMapper } from '../../engine/input/actions';
import { nativeAndroid } from '../../engine/native-android';
import { glyph } from '../../engine/input/glyphs';
import { OrbitCamera } from '../render/camera';
import { MenuPanel } from '../ui/menu';
import { openCharacterInventory } from '../ui/character-inventory';
import { createCurrencyHud } from '../ui/currency-hud';
import { openProfileMenu } from '../ui/profile-menu';
import { saveRecovery } from '../ui/profile-export';
import { archiveSaves } from '../ui/menu-save';
import { openSettings, loadOptions, saveOptions } from '../ui/settings';
import { ensureTheme, FONTS } from '../ui/theme';
import { HEROES, type HeroId } from '../data/heroes';
import { buildArchiveGrid, buildArchiveMesh, archiveLights, stationNear, STATIONS, ROOMS, type StationId } from './archive';
import { openStation } from './stations';
import { importIntoSaveSlot, profileSaveSlot, saveProfile, type Profile } from '../meta/save';
import { hubTime } from '../meta/market';
import { endCampaignSession, recoverHordeCarry, hordeCarryItems } from '../meta/character-inventory';
import { wardenXpToNext } from '../meta/progression';
import { SKINS, recolorPixels } from '../meta/skins';
import { ACCESSORY_SPRITE_IDS, equippedAccessoryLayers } from '../render/equipment-layers';
import { fittedClothingOptions } from '../render/clothing';
import { ARCHIVE_SPRITE_ACTIONS, archiveSpriteIds } from './sprite-loading';
export interface HubOptions { ui: HTMLElement; audio: AudioEngine; profile: Profile; back(): void; play(hero: HeroId, difficulty: 'pilgrim' | 'warden' | 'vigil' | 'legend', training?: boolean): void; welcome?: string }
const SCENE: SceneU = { sunDir: [0.3, 0.9, 0.2], sunCol: [0.35, 0.33, 0.32], skyCol: [0.22, 0.22, 0.26], groundCol: [0.12, 0.1, 0.08], fogCol: [0.06, 0.055, 0.06], fogDensity: 0.02, fogHeight: 7 };
const NPCS: { id: string; x: number; z: number; yaw: number }[] = [{ id: 'salome', x: 4.6, z: 18.4, yaw: Math.PI }, { id: 'kayfa', x: 12.4, z: -16.6, yaw: 0 }, { id: 'nicanor', x: -18.6, z: 7.4, yaw: Math.PI / 2 }, { id: 'copyist', x: 20.8, z: 5, yaw: -Math.PI / 2 }];
export function openHub(o: HubOptions): { close(): void } {
  ensureTheme(); const p = o.profile;
  const storySession = !!p.inventory?.session;
  endCampaignSession(p);
  const recovered = recoverHordeCarry(p, true);
  const canvas = document.getElementById('game') as HTMLCanvasElement; canvas.style.display = 'block';
  const r = new Renderer(canvas); const grid = buildArchiveGrid(); const mesh = buildArchiveMesh(grid); r.setWorld(new Float32Array(mesh.data), mesh.count); r.setDynamic(new Float32Array(0), 0);
  const sprites = new SpriteLibrary((src,baseOnly) => r.createTexture(src,false,baseOnly), tex => r.deleteTexture(tex)); r.characters = sprites;

  const opts = loadOptions(); const devices = new BrowserDevices(canvas);
  r.applyGraphics(opts.graphics, resolution => { opts.graphics.spriteResolution = resolution; saveOptions(opts); });
  const mapper = new InputMapper(opts.bindings, opts.input);
  Object.assign(mapper.settings, opts.input); for (const b of ['master', 'music', 'sfx', 'ui', 'vo', 'ambience'] as Bus[]) o.audio.busGain[b] = opts.audio[b]; o.audio.applyBusGains();
  const cam = new OrbitCamera(); Object.assign(cam.settings, opts.camera);
  const android = !!nativeAndroid();
  const followYaw = 0;
  let hero: HeroId = (Object.entries(p.heroes).sort((a, b) => b[1].level - a[1].level)[0]?.[0] as HeroId) ?? 'christian';
  const me = { x: 0, z: 9, yaw: followYaw, vx: 0, vz: 0, t: 0, anim: 'idle', dir: -1 };
  cam.snap(me.x, 0, me.z, followYaw);
  const ui = document.createElement('div'); ui.id = 'hub'; Object.assign(ui.style, { position: 'absolute', inset: '0', pointerEvents: 'none', fontFamily: FONTS.body }); o.ui.appendChild(ui);
  const currencyHud = createCurrencyHud(ui);
  const badge = document.createElement('div'); Object.assign(badge.style, { position: 'absolute', left: '18px', top: '14px', color: '#e8d6a8', textShadow: '0 1px 2px #000', fontSize: '15px' }); ui.appendChild(badge);
  const room = document.createElement('div'); Object.assign(room.style, { position: 'absolute', top: '16%', left: '50%', transform: 'translateX(-50%)', fontFamily: FONTS.title, letterSpacing: '.16em', textTransform: 'uppercase', color: '#e9d7a6', fontSize: '22px', textShadow: '0 2px 8px #000', opacity: '0', transition: 'opacity .6s' }); ui.appendChild(room);
  const prompt = document.createElement('div'); Object.assign(prompt.style, { position: 'absolute', bottom: '13%', left: '50%', transform: 'translateX(-50%)', background: 'rgba(16,9,4,.82)', border: '1px solid #8a6a32', borderRadius: '4px', padding: '6px 14px', color: '#efe0b8', fontSize: '17px', display: 'none', whiteSpace: 'nowrap' }); ui.appendChild(prompt);
  const hint = document.createElement('div'); hint.textContent = 'Loading Archive characters · P opens the menu'; Object.assign(hint.style, { position: 'absolute', bottom: '12px', left: '50%', transform: 'translateX(-50%)', color: '#b8a27a', fontSize: '13px', opacity: '.85' }); ui.appendChild(hint);
  const loading = document.createElement('div'); loading.id = 'archive-loading'; loading.setAttribute('role', 'status'); loading.setAttribute('aria-live', 'polite');
  Object.assign(loading.style, { position:'absolute',top:'45%',left:'50%',transform:'translateX(-50%)',maxWidth:'80%',textAlign:'center',padding:'16px 22px',background:'rgba(16,9,4,.92)',border:'1px solid #8a6a32',borderRadius:'6px',color:'#f5d9a0',fontSize:'20px',pointerEvents:'auto' });
  const loadingText = document.createElement('div'); loadingText.textContent = 'Preparing Archive characters…'; loading.appendChild(loadingText); ui.appendChild(loading);
  if (o.welcome) { const w = document.createElement('div'); w.id = 'hub-welcome'; w.textContent = o.welcome; Object.assign(w.style, { position: 'absolute', top: '24%', left: '50%', transform: 'translateX(-50%)', maxWidth: '70vw', textAlign: 'center', color: '#f3e3b6', fontSize: '18px', textShadow: '0 2px 6px #000', transition: 'opacity 1.2s' }); ui.appendChild(w); setTimeout(() => { w.style.opacity = '0'; }, 6000); }
  let menu: MenuPanel | null = null; let closed = false; let raf = 0; let last = performance.now(); let spriteTime = 0; let lastRoom = -2; let roomT = 0; let padStartPrev = !![...(navigator.getGamepads?.() ?? [])].find(x => x?.connected)?.buttons[9]?.pressed;
  let spriteFailure = false;
  let fps = 0, fpsSeconds = 0, fpsFrames = 0, lastBadge = '';
  const framePacer = new FramePacer();
  const staticLights = archiveLights();
  const releaseMouse = () => { devices.wantLock = false; devices.unlock(); };
  const resume = () => { menu = null; devices.wantLock = sprites.ready && !spriteFailure; padStartPrev = !![...(navigator.getGamepads?.() ?? [])].find(x => x?.connected)?.buttons[9]?.pressed; mapper.update(devices.poll(), 0); };
  const failSprites = (error: unknown) => {
    if(closed)return;
    spriteFailure = true; releaseMouse(); console.error(error); loading.id='sprite-load-error'; loading.setAttribute('role','alert');
    loadingText.textContent=`Archive character loading failed. ${String(error).slice(0,1600)}`;
    if(!loading.isConnected)ui.appendChild(loading);
    if(!loading.querySelector('button')) {
      const back=document.createElement('button');back.textContent='Return to title';back.style.marginTop='12px';
      back.onclick=()=>{if (close()) o.back();};loading.appendChild(back);
    }
    hint.textContent='Unable to load characters · P opens the menu';
  };
  const archiveIds=archiveSpriteIds(hero, NPCS.map(n=>n.id));
  void sprites.load('./sprites/manifest.json', archiveIds, {
    resolution:opts.graphics.spriteResolution,
    characters:archiveIds, animations:ARCHIVE_SPRITE_ACTIONS, attachments:ACCESSORY_SPRITE_IDS,
    onProgress:({loaded,total})=>{if(!closed)loadingText.textContent=`Loading Archive characters… ${total?Math.floor(loaded/total*100):0}% (${loaded}/${total} images)`;},
  }).then(() => {
    if (closed) return;
    for (const id of Object.keys(HEROES)) for (const anim of ['idle', 'run']) sprites.animation(sprites.get(id), anim, { unarmed: true });
    for (const npc of NPCS) sprites.animation(sprites.get(npc.id), 'talk', { unarmed: true });
    loading.remove();
    paintArchiveHint();
    devices.wantLock = !menu;
    o.audio.warmEffects();
  }).catch(failSprites);
  const paintArchiveHint = () => {
    hint.textContent = mapper.activeDevice === 'kbm'
      ? 'The Threshold Archive · walk to a station and interact · P menu · I inventory · O spellbook · L profile'
      : 'The Threshold Archive · Pause → Character Inventory';
  };
  mapper.onDeviceChange = () => { if (sprites.ready && !spriteFailure) paintArchiveHint(); };
  const glyphFor = (a: string) => glyph(mapper.bindings, a as never, mapper.activeDevice, mapper.padType);
  const saves = archiveSaves(() => saveProfile(p), retry => {
    releaseMouse();
    menu?.close();
    saveRecovery(o.ui, [p], retry, resume, panel => { menu = panel; }, id => o.audio.play(id));
  });
  const save = saves.save;
  const saveBeforeExit = () => save();
  const ctx = {
    ui: o.ui, audio: o.audio, profile: p, save, onClose: resume,
    play: (h: HeroId, d: 'pilgrim' | 'warden' | 'vigil' | 'legend', tr?: boolean) => { if (close()) o.play(h, d, tr); },
    profileSlot: () => profileSaveSlot(p.profileId),
    setMenu: (panel: MenuPanel) => { menu = panel; },
    replace: (q: Profile, slot: number) => {
      const imported = importIntoSaveSlot(slot, p.profileId, q);
      // Keep the references held by Archive menus and its launch callback, but
      // discard fields that belong only to the profile being replaced.
      for (const key of Object.keys(p)) if (!Object.hasOwn(imported, key)) Reflect.deleteProperty(p, key);
      Object.defineProperties(p, Object.getOwnPropertyDescriptors(imported));
    },
  };
  const open = (id: StationId) => { if (menu) return; releaseMouse(); o.audio.play('ui.open'); menu = openStation(id, ctx); };
  const pause = () => { if (menu) return; releaseMouse(); o.audio.play('ui.open'); const m = new MenuPanel(o.ui, { title: 'The Threshold Archive', id: 'hub-menu', sound: s => o.audio.play(s), onBack: () => { m.close(); resume(); }, tabs: [{ name: 'Menu', items: () => [
    { kind: 'button', id: 'resume', label: 'Resume', action: () => { m.close(); resume(); } },
    { kind: 'button', label: 'Character Inventory', action: () => { m.close(); menu = null; inventory(0, true); } },
    { kind: 'button', label: 'Spellbook / Combat Moves', action: () => { m.close(); menu = null; inventory(1, true); } },
    { kind: 'button', label: 'Character Level / Attributes', action: () => { m.close(); menu = null; inventory(3, true); } },
    { kind: 'button', label: 'Player Profile / Gold / Shared Inventory', action: () => { m.close(); menu = null; playerProfile(); } },
    { kind: 'choice', label: 'Walk the Archive as', get: () => hero, set: v => { hero = v as HeroId; }, options: (Object.keys(HEROES) as HeroId[]).filter(h => STARTER_IDS.includes(h) || p.recruits.includes(h)).map(h => ({ v: h, label: HEROES[h].name })) },
    { kind: 'button', label: 'Settings', action: () => { m.close(); menu = openSettings(o.ui, { opts, mapper, devices, audio: o.audio, apply: () => { r.applyGraphics(opts.graphics, resolution => { opts.graphics.spriteResolution = resolution; saveOptions(opts); }); Object.assign(mapper.settings, opts.input); mapper.bindings = opts.bindings; Object.assign(cam.settings, opts.camera); Object.assign(o.audio.busGain, opts.audio); o.audio.mono = opts.audio.mono; o.audio.applyBusGains(); }, onClose: () => { menu = null; pause(); } }); } },
    { kind: 'button', id: 'to-title', label: 'Return to the title', action: () => { m.close(); menu = null; if (close()) o.back(); } },
  ] }] }); menu = m; };
  const inventory = (initialTab = 0, fromPause = false) => {
    if (menu) return;
    releaseMouse();
    const onControllerBack = fromPause ? () => { menu?.close(); menu = null; pause(); } : undefined;
    menu = openCharacterInventory(o.ui, p, hero, [], undefined, save, () => { menu?.close(); resume(); },
      id => o.audio.play(id), initialTab, { mode: 'archive' }, undefined, undefined, { onControllerBack, glyphFor });
  };
  const playerProfile = () => { if (menu) return; releaseMouse(); menu = openProfileMenu(o.ui, p, save, () => { menu?.close(); resume(); }, id => o.audio.play(id), hero); };
  const onKey = (e: KeyboardEvent) => { if (closed || menu || e.repeat) return; if (e.code === 'KeyP') { e.preventDefault(); pause(); } if (e.code === 'KeyI') { e.preventDefault(); inventory(); } if (e.code === 'KeyO') { e.preventDefault(); inventory(1); } if (e.code === 'KeyL') { e.preventDefault(); playerProfile(); } };
  window.addEventListener('keydown', onKey);
  const g = window as any; g.__hub = { saveBeforeExit, sprites, renderer: r, profile: p, mapper, open, get near() { return stationNear(me.x, me.z)?.id ?? null; }, me, cam, stations: STATIONS, get menuOpen() { return !!menu; }, close: () => { if (saves.pending) return; menu?.close(); resume(); } };
  void o.audio.loop('music', 'music.hub', 2);
  const draw = (e: number, id: string, anim: string, yaw: number, x: number, z: number) => {
    const def = e === 0 ? SKINS.find(s => s.id === p.heroes[hero].skin) : undefined;
    const visualProfile = { stash: [...p.stash, ...hordeCarryItems(p, hero)], equipped: p.equipped };
    const pose = { unarmed: true, cameraFade: e === 0,
      ...(e===0?{layers:equippedAccessoryLayers(visualProfile,hero,sprites.chars.get(id),sprites.attachments,{unarmed:true})}:{}),
      ...(def ? { skin: def.id, recolor: (px: Uint8Array) => recolorPixels(px, def.recolor) } : {}) };
    sprites.actor(e, id, anim, yaw, x, 0, z, [1, 1, 1, 1], 0, 1, 0, e === 0 ? fittedClothingOptions(visualProfile,hero,id,pose) : pose);
    r.decals.push(x, 0.02, z, 0.55, 0, 0, 0, 0.7, 0, 0, 0, 0);
  };
  let moving = false;
  const followVelocity: [number, number] = [0, 0];
  const frame = (now: number) => {
    if (closed) return; raf = requestAnimationFrame(frame);
    if (!framePacer.shouldRender(now, opts.graphics.frameLimit)) return;
    fpsSeconds += (now - last) / 1000; fpsFrames++;
    if (fpsSeconds >= .5) { fps = fpsFrames / fpsSeconds; fpsSeconds = fpsFrames = 0; }
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const raw = devices.poll(); const padStart = !!raw.pad && (raw.pad.buttons[9] ?? 0) > 0.5; if (padStart && !padStartPrev && !menu) pause(); padStartPrev = padStart;
    if (!menu && sprites.ready && !spriteFailure) {
      spriteTime += dt;
      mapper.update(raw, dt);
      if (mapper.pressed('pause')) { pause(); return; }
      const recenter = mapper.get('lockOn');
      const recenterCamera = recenter.pressed && recenter.device === 'pad';
      if (recenterCamera) cam.recenterOrbit();
      const orbit = mapper.orbitLook(devices.pointerLocked, android);
      const turning = !recenterCamera && cam.orbitWithStick([-orbit[0], orbit[1]]);
      const [mx, my] = mapper.move;
      const movementYaw = cam.followInputYaw(mx, my, followYaw, turning);
      const sp = mapper.held('sprint') ? 7 : 4.6;
      const fx = Math.sin(movementYaw), fz = Math.cos(movementYaw);
      let vx = (fx * my - fz * mx) * sp, vz = (fz * my + fx * mx) * sp; const l = Math.hypot(mx, my); if (l > 1) { vx /= l; vz /= l; }
      me.vx += (vx - me.vx) * Math.min(1, dt * 12); me.vz += (vz - me.vz) * Math.min(1, dt * 12);
      const out = { x: 0, z: 0, hit: false }; grid.collide(me.x + me.vx * dt, me.z + me.vz * dt, 0.42, out);
      const dx = out.x - me.x, dz = out.z - me.z; me.x = out.x; me.z = out.z;
      followVelocity[0] = dt > 0 ? dx / dt : 0;
      followVelocity[1] = dt > 0 ? dz / dt : 0;
      moving = Math.hypot(dx, dz) > 1e-5;
      if (moving) me.yaw = Math.atan2(dx, dz);
      const st = stationNear(me.x, me.z);
      if (st) { prompt.style.display = 'block'; prompt.innerHTML = `<b style="font-family:${FONTS.title};color:#ffd98a">${glyphFor('interact')}</b> &nbsp;${st.verb} <span style="opacity:.7">— ${st.name}</span>`; if (mapper.pressed('interact')) open(st.id); }
      else prompt.style.display = 'none';
      if (hubTime(p, dt) > 0) save();
    } else {
      followVelocity[0] = followVelocity[1] = 0;
      me.vx = me.vz = 0;
      cam.followInputYaw(0, 0, followYaw);
      prompt.style.display = 'none';
    }
    const zi = grid.zoneAt(me.x, me.z); if (zi !== lastRoom && zi >= 0) { lastRoom = zi; room.textContent = ROOMS[zi].name; room.style.opacity = '1'; roomT = 2.2; } if ((roomT -= dt) <= 0) room.style.opacity = '0';
    const badgeText = `<span style="font-family:${FONTS.title};font-size:17px">Profile Level ${p.rank}</span> <span style="opacity:.75">· ${p.xp.toLocaleString('en-US')}/${wardenXpToNext(p.rank).toLocaleString('en-US')} XP</span>${opts.graphics.showFps ? ` · ${fps.toFixed(0)} FPS` : ''}`;
    if (badgeText !== lastBadge) { badge.innerHTML = lastBadge = badgeText; }
    currencyHud.update(!menu && sprites.ready && !spriteFailure ? { mode: 'archive', primary: { hero, profile: p } } : undefined);
    // render
    r.resize(); r.time += dt;
    const bounds = ROOMS[zi]?.rect;
    const constrained = !bounds || Math.min(bounds[2] - bounds[0], bounds[3] - bounds[1]) <= 7;
    cam.update(menu || !sprites.ready || spriteFailure ? 0 : dt, me.x, 0, me.z, grid, {
      ads: 0, shoulderSide: 1, kick: { pitch: 0, yaw: 0 }, shake: [0, 0, 0], fovPunch: 0, aspect: r.w / r.h,
      followYaw, follow: { velocity: followVelocity, constrained },
    });
    o.audio.updateListener(cam.eye[0], cam.eye[1], cam.eye[2], cam.fwd[0], cam.fwd[2]);
    const lights = staticLights.map(L => ({ ...L, i: L.i * (L.cr > 0.95 && L.cg < 0.7 ? 0.85 + 0.15 * Math.sin(r.time * 9 + L.x) : 1) })); lights.push({ x: me.x, y: 2.2, z: me.z, r: 6, cr: 1, cg: 0.85, cb: 0.6, i: 0.5 });
    r.lights=nearestLights(lights,me.x,me.z,opts.graphics.lights,false);
    r.beginSprites(); sprites.begin(spriteTime);
    if (sprites.ready && !spriteFailure) try {
      draw(0, hero, moving ? 'run' : 'idle', me.yaw, me.x, me.z);
      NPCS.forEach((n, i) => draw(100 + i, n.id, 'talk', n.yaw, n.x, n.z));
    } catch (error) { sprites.clear(); failSprites(error); }
    for (const s of STATIONS) { const near = stationNear(me.x, me.z)?.id === s.id; r.particles.push(s.x, 1.4 + Math.sin(r.time * 2 + s.x) * 0.1, s.z, near ? 0.45 : 0.25, 0.95, 0.78, 0.45, near ? 0.9 : 0.45, 0, 0, 0, 0); }
    for (let k = 0; k < Math.round(18*opts.fx.particles); k++) { const a = r.time * 0.05 + k * 2.1; r.particles.push(Math.sin(a * 1.3 + k) * 9, 3 + (k % 4), Math.cos(a + k * 0.7) * 9 + 4, 0.05, 1, 0.9, 0.7, 0.35, 0, 0, 0, 0); } // decorative dust only
    r.render(cam.vp, cam.eye, cam.right, cam.up, cam.fwd, SCENE); r.decals.count = 0; r.particles.count = 0; r.particlesAlpha.count = 0;
  };
  if (storySession || recovered.length) save();
  raf = requestAnimationFrame(frame);
  function close() {
    if (closed || !saveBeforeExit()) return false;
    closed = true; cancelAnimationFrame(raf); menu?.close(); menu = null;
    currencyHud.close(); sprites.dispose(); r.dispose(); devices.dispose();
    window.removeEventListener('keydown', onKey); ui.remove(); canvas.style.display = 'none'; delete g.__hub;
    return true;
  }
  return { close };
}
