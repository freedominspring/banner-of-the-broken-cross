import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type Server } from 'node:http';
import { readFileSync } from 'node:fs';
import { transformSync } from 'rolldown/utils';

// Isolated real DOM/CSS fixture: no game renderer, art, Android build or emulator.
let server: Server, browser: Browser, page: Page, origin: string;
beforeAll(async () => {
  // Serve only the production input modules, not an asset/archive-scanning dev server.
  const compile = (name: string) => transformSync(`${name}.ts`, readFileSync(new URL(`../src/engine/input/${name}.ts`, import.meta.url), 'utf8'), {
    lang: 'ts', target: 'es2022',
  }).code.replace(/from ['"]\.\/(mobile-input|touch-visibility)['"]/g, "from './$1.js'").replace(/import ['"]\.\/touch-controls\.css['"];?/g, '');
  const modules = new Map(['mobile-input', 'touch-visibility', 'touch-controls'].map(name => [`/${name}.js`, compile(name)]));
  server = createServer((request, response) => { const code = modules.get(request.url ?? ''); response.writeHead(code ? 200 : 404, { 'Content-Type': 'text/javascript' }); response.end(code ?? ''); });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve)); const address = server.address(); if (!address || typeof address === 'string') throw new Error('No input fixture port');
  origin = `http://127.0.0.1:${address.port}`; browser = await chromium.launch({ headless: true, channel: process.platform === 'win32' ? 'msedge' : undefined });
}, 30000);
afterAll(async () => { await browser?.close(); if (server) await new Promise<void>((resolve, reject) => { server.close(error => error ? reject(error) : resolve()); server.closeAllConnections(); }); });
beforeEach(async () => {
  page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  const css = readFileSync(new URL('../src/engine/input/touch-controls.css', import.meta.url), 'utf8');
  await page.route('**/mobile-input-fixture', route => route.fulfill({ contentType: 'text/html', body: `<!doctype html><style>body{margin:0}canvas{position:fixed;inset:0;width:100%;height:100%}${css}</style><canvas id="canvas"></canvas><script type="module">
    import { TouchControls } from '/touch-controls.js';
    import { touchInput } from '/mobile-input.js';
    const captures = new Map();
    Element.prototype.setPointerCapture = function(id){ captures.set(id,this); };
    Element.prototype.hasPointerCapture = function(id){ return captures.get(id) === this; };
    Element.prototype.releasePointerCapture = function(id){ if(captures.get(id)===this)captures.delete(id); };
    window.requestAnimationFrame = () => 1; window.cancelAnimationFrame = () => {};
    let pads = []; Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>pads});
    window.__game = { sim: { player: { mode: 'melee' } }, mapper: { activeDevice: 'touch' } };
    let controls = new TouchControls(document.querySelector('canvas')); controls.frame(0);
    window.fixture = { controls, touchInput, captures, advance: t => controls.frame(t),
      setPads: next => { pads = next; window.dispatchEvent(new Event(next.some(p=>p?.connected)?'gamepadconnected':'gamepaddisconnected')); },
      recreate: () => { controls.dispose(); controls = new TouchControls(document.querySelector('canvas')); window.fixture.controls=controls; },
      event: (selector,type,id,x=0,y=0) => document.querySelector(selector).dispatchEvent(new PointerEvent(type,{pointerId:id,clientX:x,clientY:y,pointerType:'touch',bubbles:true,cancelable:true})) };
  </script>` }));
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message));
  page.on('requestfailed', request => errors.push(`${request.url()}: ${request.failure()?.errorText}`));
  await page.goto(`${origin}/mobile-input-fixture`, { timeout: 10000, waitUntil: 'commit' });
  // Fixture RAF is deliberately manual; Playwright must poll on a timer.
  await page.waitForFunction(() => !!(window as any).fixture, undefined, { polling: 25, timeout: 5000 }).catch(() => { throw new Error(`Input fixture did not load: ${errors.join('; ')}`); });
}, 20000);
afterEach(async () => { await page?.close(); });

describe('touch overlay lifecycle and handedness', () => {
  it('Android menu rows, tabs and Back remain at least 44px touch targets', async () => {
    const sizes = await page.evaluate(() => {
      document.documentElement.classList.add('barbelo-android');
      const panel = document.createElement('div'); panel.className = 'bh-panel';
      for (const name of ['bh-row', 'bh-tab', 'mobile-menu-back']) {
        const button = document.createElement('div'); button.className = name;
        button.textContent = name; button.style.fontSize = '11px'; button.style.padding = '4px 6px';
        panel.append(button);
      }
      document.body.append(panel);
      return [...panel.children].map(child => ({ name: child.className, height: child.getBoundingClientRect().height, width: child.getBoundingClientRect().width }));
    });
    for (const target of sizes) { expect(target.height, target.name).toBeGreaterThanOrEqual(44); expect(target.width, target.name).toBeGreaterThanOrEqual(44); }
  });
  it.each([false, true])('floating stick follows the finger and thumb dx in screen coordinates (left=%s)', async leftHanded => {
    const result = await page.evaluate(left => {
      const f = (window as any).fixture; window.dispatchEvent(new CustomEvent('barbelo-touch-options', { detail: { ...f.controls.options, leftHanded: left, scale: 1.45 } }));
      const x = left ? 740 : 110, y = 235; f.event('canvas', 'pointerdown', 1, x, y);
      const stick = document.querySelector('.mobile-stick')!.getBoundingClientRect(); f.event('canvas', 'pointermove', 1, x + 16, y - 10);
      return { center: [stick.x + stick.width / 2, stick.y + stick.height / 2], x, y, move: f.touchInput.poll().move, thumb: (document.querySelector('.mobile-thumb') as HTMLElement).style.transform, root: getComputedStyle(f.controls.root).transform };
    }, leftHanded);
    // CSS layout rounds fractional centers to 1/64px.
    expect(result.center[0]).toBeCloseTo(result.x, 1); expect(result.center[1]).toBeCloseTo(result.y, 1); expect(result.move[0]).toBeGreaterThan(0); expect(result.move[1]).toBeGreaterThan(0);
    expect(result.thumb).toContain('16px'); expect(result.root).toBe('none');
  });
  it('keeps a shared button held until the final finger releases, and cancels pending taps', async () => {
    const result = await page.evaluate(() => {
      const f = (window as any).fixture; f.event('.block', 'pointerdown', 1); f.event('.block', 'pointerdown', 2); f.touchInput.poll();
      f.event('.block', 'pointerup', 1); const stillHeld = document.querySelector('.block')!.classList.contains('held'), first = f.touchInput.poll();
      f.event('.block', 'pointercancel', 2); f.event('.attack', 'pointerdown', 3); f.event('.attack', 'pointercancel', 3);
      return { stillHeld, first, after: f.touchInput.poll(), styleHeld: document.querySelector('.block')!.classList.contains('held') };
    });
    expect(result.stillHeld).toBe(true); expect(result.first.actions.block).toBe(1); expect(result.after.actions).toEqual({}); expect(result.styleHeld).toBe(false);
  });
  it('capture loss cancels that pointer and tap without releasing another finger', async () => {
    const result = await page.evaluate(() => {
      const f = (window as any).fixture; f.event('.attack', 'pointerdown', 1); f.event('.block', 'pointerdown', 2);
      f.event('.attack', 'lostpointercapture', 1); f.event('.attack', 'pointermove', 1, 30, 30);
      return { snapshot: f.touchInput.poll(), captures: [...f.captures.keys()], attackHeld: document.querySelector('.attack')!.classList.contains('held') };
    });
    expect(result.snapshot.actions).toEqual({ block: 1 }); expect(result.snapshot.look).toEqual([0, 0]); expect(result.captures).toEqual([2]); expect(result.attackHeld).toBe(false);
  });
  it('retains normal short taps and pulses autoattack without requiring a release', async () => {
    const result = await page.evaluate(() => {
      const f = (window as any).fixture; f.event('.dodge', 'pointerdown', 1); f.event('.dodge', 'pointerup', 1); const tap = f.touchInput.poll();
      f.event('.attack', 'pointerdown', 2); const initial = f.touchInput.poll(), start = f.controls.lastRepeat;
      f.advance(start + 239); const waiting = f.touchInput.poll(); f.advance(start + 241); const repeated = f.touchInput.poll();
      return { tap, initial, waiting, repeated };
    });
    expect(result.tap.presses).toContain('dodge'); expect(result.initial.presses).toContain('attackLight'); expect(result.waiting.presses).not.toContain('attackLight'); expect(result.repeated.presses).toContain('attackLight');
  });
  it('pressing Menu clears attack first, and closing the menu never resumes that finger', async () => {
    const result = await page.evaluate(async () => {
      const f = (window as any).fixture; f.event('.attack', 'pointerdown', 1); f.event('.pause', 'pointerdown', 2); const pause = f.touchInput.poll();
      const menu = document.createElement('div'); menu.className = 'menu'; document.body.append(menu); await Promise.resolve();
      menu.remove(); await Promise.resolve(); f.advance(performance.now() + 1000); f.event('.attack', 'pointermove', 1, 10, 10);
      return { pause, after: f.touchInput.poll(), attackHeld: document.querySelector('.attack')!.classList.contains('held') };
    });
    expect(result.pause.actions).toEqual({ pause: 1 }); expect(result.after.actions).toEqual({}); expect(result.after.look).toEqual([0, 0]); expect(result.attackHeld).toBe(false);
  });
  it('even a menu that opens and closes between frames discards queued attacks', async () => {
    const result = await page.evaluate(async () => {
      const f = (window as any).fixture; f.event('.attack', 'pointerdown', 1);
      const menu = document.createElement('div'); menu.className = 'menu'; document.body.append(menu); menu.remove(); await Promise.resolve();
      f.advance(10000); return f.touchInput.poll();
    });
    expect(result.actions).toEqual({});
  });
  it.each(['map','coop'])('hides/suspends during %s overlay without resuming old fingers on close', async overlay => {
    const result = await page.evaluate(async overlay => {
      const f = (window as any).fixture; f.event('.attack', 'pointerdown', 1); f.event('canvas', 'pointerdown', 2, 100, 250); f.event('canvas', 'pointermove', 2, 120, 230);
      const map = document.createElement('div'); if(overlay==='map')map.id = 'map-overlay';else map.className='coop-picker'; document.body.append(map); await Promise.resolve(); f.advance(1000);
      const hidden = !!f.controls.root.hidden; f.touchInput.pulse('attackLight'); f.touchInput.setMove(1, 1); const blocked = f.touchInput.poll();
      map.remove(); await Promise.resolve(); f.advance(2000); f.event('.attack', 'pointermove', 1, 10, 10); f.event('canvas', 'pointermove', 2, 150, 200);
      return { hidden, blocked, after: f.touchInput.poll(), visible: !f.controls.root.hidden };
    },overlay);
    expect(result.hidden).toBe(true); expect(result.blocked.actions).toEqual({}); expect(result.blocked.move).toEqual([0, 0]);
    expect(result.after.actions).toEqual({}); expect(result.after.move).toEqual([0, 0]); expect(result.visible).toBe(true);
  });
  it('a brief map overlay also cancels pending input before the next rendered frame', async () => {
    const result = await page.evaluate(async () => {
      const f = (window as any).fixture; f.event('.attack', 'pointerdown', 1);
      const map = document.createElement('div'); map.id = 'map-overlay'; document.body.append(map); map.remove(); await Promise.resolve();
      return f.touchInput.poll();
    });
    expect(result.actions).toEqual({});
  });
  it.each(['blur', 'pagehide', 'pageshow', 'visibilitychange', 'resume', 'pause'])("%s clears holds, captures, look, joystick and autoattack", async type => {
    const result = await page.evaluate(type => {
      const f = (window as any).fixture; f.event('.attack', 'pointerdown', 1); f.event('canvas', 'pointerdown', 2, 100, 250); f.event('canvas', 'pointermove', 2, 120, 230); f.touchInput.addLook(.4, .5);
      if (type === 'resume' || type === 'pause') window.dispatchEvent(new CustomEvent('barbelo-mobile-lifecycle', { detail: { paused: type === 'pause' } }));
      else (type === 'visibilitychange' ? document : window).dispatchEvent(new Event(type));
      f.event('canvas', 'pointermove', 2, 140, 210); f.advance(10000); return { ...f.touchInput.poll(), captures: f.captures.size };
    }, type);
    expect(result.actions).toEqual({}); expect(result.move).toEqual([0, 0]); expect(result.look).toEqual([0, 0]); expect(result.captures).toBe(0);
  });
  it('connection minimizes before pad activity, clears holds and keeps explicit re-show usable', async () => {
    const result = await page.evaluate(() => {
      const f = (window as any).fixture; f.event('.attack', 'pointerdown', 1);
      f.setPads([{index:0,id:'Xbox (045e:028e)',connected:true}]); f.advance(10000);
      const minimized = f.controls.root.classList.contains('minimized'), cleared = f.touchInput.poll();
      const label = document.querySelector('.mobile-touch-toggle')!.textContent;
      f.event('canvas', 'pointerdown', 2, 100, 250); f.event('canvas', 'pointermove', 2, 112, 250); const blocked = f.touchInput.poll();
      f.event('.mobile-touch-toggle', 'pointerdown', 3); f.advance(20000);
      f.event('canvas', 'pointerdown', 4, 100, 250); f.event('canvas', 'pointermove', 4, 112, 250);
      return { minimized, cleared, label, blocked, resumed: f.touchInput.poll(), shown: !f.controls.root.classList.contains('minimized') };
    });
    expect(result.minimized).toBe(true); expect(result.cleared.actions).toEqual({}); expect(result.label).toBe('Show Touch Controls');
    expect(result.blocked.move).toEqual([0,0]); expect(result.shown).toBe(true); expect(result.resumed.move[0]).toBeGreaterThan(0);
  });
  it('starts minimized with an idle Xbox connected and retains the toggle through Archive/More', async () => {
    const result = await page.evaluate(() => {
      const f = (window as any).fixture; f.setPads([{index:0,id:'Xbox',connected:true}]); f.recreate();
      const atLaunch = f.controls.root.classList.contains('minimized');
      const toggle = document.querySelector<HTMLElement>('.mobile-touch-toggle')!;
      f.event('.mobile-touch-toggle','pointerdown',1); f.event('.more','pointerdown',2);
      const withMore = toggle.getClientRects().length > 0;
      (window as any).__hub={}; delete (window as any).__game; f.advance(2000);
      return {atLaunch,withMore,inArchive:toggle.getClientRects().length>0,shown:!f.controls.root.classList.contains('minimized')};
    });
    expect(result).toEqual({atLaunch:true,withMore:true,inArchive:true,shown:true});
  });
  it('keeps a manual choice on same-device resume, restores on disconnect and refreshes silently missed events', async () => {
    const result = await page.evaluate(() => {
      const f = (window as any).fixture, pad = {index:0,id:'Xbox',connected:true}; f.setPads([pad]);
      document.querySelector('.mobile-touch-toggle')!.dispatchEvent(new MouseEvent('click',{detail:0,bubbles:true}));
      window.dispatchEvent(new CustomEvent('barbelo-mobile-lifecycle',{detail:{paused:true}}));
      const pausedHidden=!!f.controls.root.hidden;
      window.dispatchEvent(new CustomEvent('barbelo-mobile-lifecycle',{detail:{paused:false}})); f.advance(50000);
      const resumedShown=!f.controls.root.classList.contains('minimized');
      f.setPads([]); const restored=!f.controls.root.classList.contains('minimized'), toggleHidden=(document.querySelector('.mobile-touch-toggle') as HTMLElement).hidden;
      // A lifecycle refresh must enumerate current state even without hotplug events.
      Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
      window.dispatchEvent(new Event('pageshow'));
      return {pausedHidden,resumedShown,restored,toggleHidden,reconnectedMinimized:f.controls.root.classList.contains('minimized')};
    });
    expect(result).toEqual({pausedHidden:true,resumedShown:true,restored:true,toggleHidden:true,reconnectedMinimized:true});
  });
  it('honors saved controller visibility and manual hide without auto-reopening on canvas input', async () => {
    const result = await page.evaluate(() => {
      const f = (window as any).fixture; window.dispatchEvent(new CustomEvent('barbelo-touch-options',{detail:{...f.controls.options,showWithController:true}}));
      f.setPads([{index:0,id:'Xbox',connected:true}]); const optionShown=!f.controls.root.classList.contains('minimized');
      f.event('.mobile-touch-toggle','pointerdown',1); f.event('canvas','pointerdown',2,100,250); f.advance(10000);
      const manuallyHidden=f.controls.root.classList.contains('minimized');
      window.dispatchEvent(new CustomEvent('barbelo-touch-options',{detail:{...f.controls.options,opacity:.8}}));
      return {optionShown,manuallyHidden,stillHidden:f.controls.root.classList.contains('minimized'),actions:f.touchInput.poll().actions};
    });
    expect(result).toEqual({optionShown:true,manuallyHidden:true,stillHidden:true,actions:{}});
  });
  it('disposal clears captures and input, disconnects observers, and removes the overlay', async () => {
    const result = await page.evaluate(() => {
      const f = (window as any).fixture; f.event('.attack', 'pointerdown', 1); f.event('canvas', 'pointerdown', 2, 100, 250);
      f.controls.dispose(); f.touchInput.hold('attackLight', 3); window.dispatchEvent(new Event('pageshow'));
      return { snapshot: f.touchInput.poll(), captures: f.captures.size, root: !!document.querySelector('#mobile-controls'), instance: !!(window as any).__BARBELO_TOUCH__ };
    });
    expect(result.snapshot.actions).toEqual({}); expect(result.snapshot.move).toEqual([0, 0]); expect(result.captures).toBe(0); expect(result.root).toBe(false); expect(result.instance).toBe(false);
  });
  it('the More panel supports a keyboard/assistive click without a duplicate pointer toggle', async () => {
    const result = await page.evaluate(() => {
      const f = (window as any).fixture, more = document.querySelector('.more')!;
      more.dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true })); const keyboardOpened = !document.querySelector<HTMLElement>('.mobile-extras')!.hidden;
      f.event('.more', 'pointerdown', 1); more.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
      return { keyboardOpened, pointerClosed: !!document.querySelector<HTMLElement>('.mobile-extras')!.hidden };
    });
    expect(result).toEqual({ keyboardOpened: true, pointerClosed: true });
  });
});

describe('physical mobile hit rectangles', () => {
  const cases = [{ width: 568, height: 320 }, { width: 640, height: 360 }, { width: 667, height: 375 }, { width: 844, height: 390 }, { width: 915, height: 412 }]
    .flatMap(size => [.75, 1, 1.45].flatMap(scale => [false, true].map(leftHanded => ({ ...size, scale, leftHanded }))));
  it.each(cases)('keeps ≥44px targets separated and inside safe insets at $width×$height, scale $scale, left=$leftHanded', async options => {
    await page.setViewportSize({ width: options.width, height: options.height });
    const result = await page.evaluate(options => {
      const f = (window as any).fixture; const style = document.documentElement.style;
      style.setProperty('--mobile-safe-top', '24px'); style.setProperty('--mobile-safe-bottom', '20px'); style.setProperty('--mobile-safe-right', '28px'); style.setProperty('--mobile-safe-left', '0px');
      window.dispatchEvent(new CustomEvent('barbelo-touch-options', { detail: { ...f.controls.options, ...options } }));
      return [...document.querySelectorAll<HTMLButtonElement>('#mobile-controls button')].filter(b => b.getClientRects().length).map(b => ({ name: b.textContent, x: b.getBoundingClientRect().x, y: b.getBoundingClientRect().y, w: b.getBoundingClientRect().width, h: b.getBoundingClientRect().height }));
    }, options);
    for (const button of result) { expect(button.w, button.name!).toBeGreaterThanOrEqual(43.99); expect(button.h, button.name!).toBeGreaterThanOrEqual(43.99); expect(button.x).toBeGreaterThanOrEqual(0); expect(button.y).toBeGreaterThanOrEqual(24); expect(button.x + button.w).toBeLessThanOrEqual(options.width - 28 + .02); expect(button.y + button.h).toBeLessThanOrEqual(options.height - 20 + .02); }
    for (let i = 0; i < result.length; i++) for (const other of result.slice(i + 1)) {
      const a = result[i], overlap = a.x < other.x + other.w - .1 && a.x + a.w > other.x + .1 && a.y < other.y + other.h - .1 && a.y + a.h > other.y + .1;
      expect(overlap, `${a.name}/${other.name}`).toBe(false);
    }
  });
  it('keeps expanded actions readable and physically at least 44px without mirrored text', async () => {
    await page.setViewportSize({ width: 568, height: 320 });
    const buttons = await page.evaluate(() => {
      const f = (window as any).fixture; window.dispatchEvent(new CustomEvent('barbelo-touch-options', { detail: { ...f.controls.options, scale: 1.45, leftHanded: true } })); f.event('.more', 'pointerdown', 1);
      const panel = document.querySelector('.mobile-extras')!.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>('.mobile-button.extra')].map(b => { const r = b.getBoundingClientRect(); return { w: r.width, h: Math.min(r.bottom, panel.bottom) - Math.max(r.top, panel.top), transform: getComputedStyle(b).transform }; });
    });
    for (const button of buttons) { expect(button.w).toBeGreaterThanOrEqual(44); expect(button.h).toBeGreaterThanOrEqual(43.99); expect(button.transform).toBe('none'); }
  });
  it.each([false,true])('controller toggle remains a reachable non-overlapping 44px target (left=%s)', async leftHanded => {
    await page.setViewportSize({width:568,height:320});
    const result=await page.evaluate(left=>{
      const f=(window as any).fixture;
      document.documentElement.style.setProperty('--mobile-safe-top','24px'); document.documentElement.style.setProperty('--mobile-safe-left','12px');
      window.dispatchEvent(new CustomEvent('barbelo-touch-options',{detail:{...f.controls.options,leftHanded:left,scale:1.45}}));
      f.setPads([{index:0,id:'Xbox',connected:true}]); f.event('.mobile-touch-toggle','pointerdown',1);
      const rect=(selector:string)=>{const r=document.querySelector(selector)!.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,w:r.width,h:r.height};};
      return {toggle:rect('.mobile-touch-toggle'),others:['.pause','.map','.sprint'].map(rect)};
    },leftHanded);
    expect(result.toggle.w).toBeGreaterThanOrEqual(44); expect(result.toggle.h).toBeGreaterThanOrEqual(44);
    expect(result.toggle.x).toBeGreaterThanOrEqual(12); expect(result.toggle.y).toBeGreaterThanOrEqual(24);
    expect(result.toggle.right).toBeLessThanOrEqual(568); expect(result.toggle.bottom).toBeLessThanOrEqual(320);
    for(const b of result.others) expect(result.toggle.x<b.right&&result.toggle.right>b.x&&result.toggle.y<b.bottom&&result.toggle.bottom>b.y).toBe(false);
  });
});
