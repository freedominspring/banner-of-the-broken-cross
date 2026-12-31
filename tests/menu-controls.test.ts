import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultBindings, InputMapper, type RawInput } from '../src/engine/input/actions';
import { defaultOptions, loadOptions } from '../src/game/ui/settings';
import { MenuPanel } from '../src/game/ui/menu';
vi.mock('../src/game/ui/theme', () => ({ ensureTheme() {}, addCorners() {}, illuminated: (s: string) => s, promptBar: () => 'Backspace', padTypeOf: () => 'xbox' }));

class Element {
  children: Element[] = []; parent?: Element; style: any = {}; dataset: any = {}; className = ''; textContent = ''; id = ''; offsetWidth = 0;
  classList = { add() {}, remove() {}, toggle() {} };
  set innerHTML(_: string) { this.children = []; }
  append(...elements: Element[]) { elements.forEach(e => this.appendChild(e)); }
  appendChild(e: Element) { e.parent = this; this.children.push(e); return e; }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(e => e !== this); }
  scrollIntoView() {} addEventListener() {} focus() {} setAttribute() {}
}
let frames: Map<number, FrameRequestCallback>, serial: number, parent: HTMLElement, events: EventTarget;
const press = (code: string, repeat = false) => { const e = new Event('keydown', { cancelable: true }); Object.assign(e, { code, repeat }); events.dispatchEvent(e); return e; };
beforeEach(() => {
  frames = new Map(); serial = 0; parent = new Element() as unknown as HTMLElement; events = new EventTarget();
  vi.stubGlobal('window', events); vi.stubGlobal('document', { createElement: () => new Element() });
  vi.stubGlobal('navigator', { getGamepads: () => [] });
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { frames.set(++serial, cb); return serial; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});
afterEach(() => vi.unstubAllGlobals());

describe('modal ownership and consumed input', () => {
  it('renders purchase details as text before any tap in touch menus', () => {
    vi.stubGlobal('navigator', { userAgent: 'Android', getGamepads: () => [] });
    const action = vi.fn();
    const panel = new MenuPanel(parent, { title: 'Shop', tabs: [{ name: 'Shop', items: () => [
      { kind: 'button', id: 'boots', label: 'Buy Boots · 65 Silver', detail: 'Recover 50 stamina 1.67s → 1.54s', action, disabled: true },
    ] }] });
    const descendants = (node: Element): Element[] => [node, ...node.children.flatMap(descendants)];
    const row = descendants(panel.root as unknown as Element).find(node => node.dataset.id === 'boots')!;
    expect(descendants(row).find(node => node.className === 'bh-detail')?.textContent).toBe('Recover 50 stamina 1.67s → 1.54s');
    expect(action).not.toHaveBeenCalled();
    press('Enter');
    expect(action).not.toHaveBeenCalled();
    panel.close();
  });
  it('disabled display choices cannot change during a fullscreen confirmation', () => {
    const change=vi.fn();const panel=new MenuPanel(parent,{title:'Display',tabs:[{name:'Graphics',items:()=>[{kind:'choice',label:'Display mode',get:()=> 'windowed',set:change,disabled:true,options:[{v:'windowed',label:'Windowed'},{v:'exclusive',label:'Exclusive'}]}]}]});
    press('Enter');press('ArrowRight');press('ArrowLeft');expect(change).not.toHaveBeenCalled();panel.close();
  });
  it('replacing a menu disposes its DOM, listener and controller poll', () => {
    const stale = vi.fn(), active = vi.fn();
    const first = new MenuPanel(parent, { title: 'Old', tabs: [{ name: 'Old', items: () => [] }], onBack: stale });
    const second = new MenuPanel(parent, { title: 'New', tabs: [{ name: 'New', items: () => [] }], onBack: active });
    expect(first.closed).toBe(true); expect((parent as any).children).toHaveLength(1); expect(frames.size).toBe(1);
    press('Backspace'); expect(stale).not.toHaveBeenCalled(); expect(active).toHaveBeenCalledOnce(); second.close();
  });
  it('a close/back press cannot reach another same-window listener or new menu', () => {
    const reopen = vi.fn(), successorBack = vi.fn(); let successor: MenuPanel;
    const first = new MenuPanel(parent, { title: 'Guide', tabs: [{ name: 'Guide', items: () => [] }], onBack: () => {
      first.close(); successor = new MenuPanel(parent, { title: 'Pause', tabs: [{ name: 'Pause', items: () => [] }], onBack: successorBack });
    } });
    events.addEventListener('keydown', reopen); press('KeyP');
    expect(first.closed).toBe(true); expect(reopen).not.toHaveBeenCalled(); expect(successorBack).not.toHaveBeenCalled(); expect((parent as any).children).toHaveLength(1); successor!.close();
  });
  it('does not act on repeated confirm/back and leaves Escape to fullscreen', () => {
    const back = vi.fn(), action = vi.fn();
    const m = new MenuPanel(parent, { title: 'Pause', tabs: [{ name: 'Pause', items: () => [{ kind: 'button', label: 'Resume', action }] }], onBack: back });
    press('Backspace', true); press('KeyP', true); press('Enter', true); expect(back).not.toHaveBeenCalled(); expect(action).not.toHaveBeenCalled();
    expect(press('Escape').defaultPrevented).toBe(false); expect(back).not.toHaveBeenCalled(); m.close();
  });
  it('preserves Start held on entry, then accepts a fresh Start as back once', () => {
    const pad = { index: 0, connected: true, id: 'Xbox', axes: [0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 9 })) };
    vi.stubGlobal('navigator', { getGamepads: () => [pad] }); const back = vi.fn();
    const m = new MenuPanel(parent, { title: 'Pause', tabs: [{ name: 'Pause', items: () => [] }], onBack: () => { back(); m.close(); } });
    const tick = () => { const next = [...frames.entries()][0]; frames.delete(next[0]); next[1](0); };
    tick(); expect(back).not.toHaveBeenCalled(); pad.buttons[9].pressed = false; tick(); pad.buttons[9].pressed = true; tick(); expect(back).toHaveBeenCalledOnce(); expect(frames.size).toBe(0);
  });
});
describe('fullscreen-safe defaults and existing options', () => {
  it('P pauses, Backspace goes back, Escape has neither action', () => {
    const m = new InputMapper(); const raw = (code: string): RawInput => ({ keys: new Set([code]), mouseButtons: new Set(), mouseDx: 0, mouseDy: 0, wheel: 0, pad: null, kbmActivity: true });
    m.update(raw('Escape'), .016); expect(m.pressed('pause')).toBe(false); expect(m.pressed('uiBack')).toBe(false);
    m.update(raw('KeyP'), .016); expect(m.pressed('pause')).toBe(true); m.update(raw('Backspace'), .016); expect(m.pressed('uiBack')).toBe(true);
  });
  it('migrates reserved old keys while preserving custom attacks and camera settings', () => {
    const old = defaultOptions(); old.bindings.pause.kbm.unshift({ type: 'key', code: 'Escape' }); old.bindings.uiBack.kbm.unshift({ type: 'key', code: 'Escape' });
    old.bindings.attackLight.kbm = [{ type: 'key', code: 'KeyU' }]; old.camera.fov = 88;
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(old) }); const loaded = loadOptions();
    expect(loaded.bindings.pause).toEqual(defaultBindings().pause); expect(loaded.bindings.uiBack).toEqual(defaultBindings().uiBack);
    expect(loaded.bindings.attackLight).toEqual(old.bindings.attackLight); expect(loaded.camera.fov).toBe(88);
  });
});
