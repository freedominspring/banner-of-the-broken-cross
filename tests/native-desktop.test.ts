import {describe,it,expect,vi,afterEach} from 'vitest';
// Dynamic Node imports keep the shared browser tsconfig free of Node globals.
const {createRequire}=await import('node:'+'module') as {createRequire(url:string):(name:string)=>any};
const {mkdtempSync,rmSync,readdirSync,readFileSync}=await import('node:'+'fs') as {
  mkdtempSync(prefix:string):string; rmSync(path:string,options:{recursive:boolean;force:boolean}):void;
  readdirSync(path:string):string[]; readFileSync(path:string):Uint8Array;
};
const {tmpdir}=await import('node:'+'os') as {tmpdir():string};
const {join,dirname,resolve,basename}=await import('node:'+'path') as {join(...parts:string[]):string;dirname(path:string):string;resolve(path:string):string;basename(path:string):string};
const {createHash}=await import('node:'+'crypto') as {createHash(name:string):{update(data:Uint8Array):{digest(encoding:string):string}}};
const {Buffer}=await import('node:'+'buffer') as {Buffer:{from(value:string|number[],encoding?:string):Uint8Array;concat(values:Uint8Array[]):Uint8Array}};
import {gameDisplay,setGameDisplay,setGameWindowSize,confirmGameDisplay} from '../src/engine/render/graphics';
import {initializeNativeDesktop,xinputGamepad} from '../src/engine/native-desktop';
import {BrowserDevices} from '../src/engine/input/devices';
const require=createRequire(import.meta.url),{decodeStorage,decodeEntry,readLegacy}=require('../desktop-native/migration.cjs'),{keyName,signed16}=require('../desktop-native/keys.cjs'),{ClassicLevel}=require('classic-level');
afterEach(()=>vi.unstubAllGlobals());
const encoded=(value:string,wide=false)=>Buffer.concat([Buffer.from([wide?0:1]),Buffer.from(value,wide?'utf16le':'latin1')]);
const key=(name:string,origin='http://tauri.localhost')=>Buffer.concat([Buffer.from(`_${origin}\0`),encoded(name)]);
describe('native desktop save migration',()=>{
  it('decodes Chromium narrow/wide strings and scopes records to our legacy origin and keyspace',()=>{
    expect(decodeStorage(encoded('Natalie · π',true))).toBe('Natalie · π');expect(decodeEntry(key('barbelo.profile'),encoded('{}'))).toEqual(['barbelo.profile','{}']);
    expect(decodeEntry(key('password'),encoded('no'))).toBeNull();expect(decodeEntry(key('barbelo.profile','https://other.local'),encoded('{}'))).toBeNull();expect(()=>decodeStorage(Buffer.from([9]))).toThrow();
  });
  it('opens only a disposable snapshot, preserves the original byte-for-byte and retains one receipt',async()=>{
    const root=mkdtempSync(join(tmpdir(),'barbelo-native-migration-')),folder=join(root,'legacy'),backup=join(root,'backup');
    try{const db=new ClassicLevel(folder,{keyEncoding:'buffer',valueEncoding:'buffer'});await db.put(key('barbelo.profile'),encoded('{"rank":7}'));await db.put(key('barbelo.options.v1'),encoded('{"audio":{}}',true));await db.close();
      const hashes=()=>readdirSync(folder).sort().map(n=>[n,createHash('sha256').update(readFileSync(join(folder,n))).digest('hex')]);const before=hashes();
      expect(await readLegacy(folder,backup)).toEqual({'barbelo.profile':'{"rank":7}','barbelo.options.v1':'{"audio":{}}'});expect(hashes()).toEqual(before);
      expect(readdirSync(backup)).toEqual(['legacy-localstorage.json']);expect(await readLegacy(folder,backup)).toHaveProperty('barbelo.profile');
    }finally{if(dirname(resolve(root))!==resolve(tmpdir())||!basename(root).startsWith('barbelo-native-migration-'))throw new Error('Unsafe test cleanup');rmSync(root,{recursive:true,force:true});}
  });
  it('initializes migrated profiles before menu load but never overwrites an occupied native profile',async()=>{
    for(const occupied of [false,true]){const entries=new Map<string,string>(occupied?[['barbelo.profile','existing']]:[]),invoke=vi.fn(async()=>({'barbelo.profile':'legacy','barbelo.options.v1':'options','unrelated':'blocked'}));
      vi.stubGlobal('window',{__BARBELO_DESKTOP__:{invoke,subscribe:vi.fn()}});vi.stubGlobal('navigator',{});vi.stubGlobal('localStorage',{getItem:(k:string)=>entries.get(k)??null,setItem:(k:string,v:string)=>entries.set(k,v)});
      await initializeNativeDesktop();expect(entries.get('barbelo.profile')).toBe(occupied?'existing':'legacy');expect(entries.has('unrelated')).toBe(false);expect(entries.get('barbelo.native-migration.v1')).toBe('complete');}
  });
});
describe('native display controls',()=>{
  it('uses raw native mouse deltas once, not raw plus DOM movement',()=>{
    const target=Object.assign(new EventTarget(),{__BARBELO_DESKTOP__:{invoke:vi.fn(async()=>false)}});
    vi.stubGlobal('window',target);vi.stubGlobal('document',new EventTarget());vi.stubGlobal('navigator',{getGamepads:()=>[]});
    const device=new BrowserDevices({} as HTMLCanvasElement);device.pointerLocked=true;
    target.dispatchEvent(Object.assign(new Event('mousemove'),{movementX:100,movementY:200}));
    target.dispatchEvent(Object.assign(new Event('barbelo-native-mouse'),{detail:{dx:7,dy:-9}}));
    const input=device.poll();expect(input.mouseDx).toBe(7);expect(input.mouseDy).toBe(-9);expect(device.poll().mouseDx).toBe(0);device.dispose();
  });
  it('requests and verifies real native modes, preview safety and window sizing',async()=>{
    const display={mode:'exclusive',native:true,exclusiveSupported:true,width:1920,height:1080};const invoke=vi.fn(async()=>display),window=Object.assign(new EventTarget(),{__BARBELO_DESKTOP__:{invoke}});vi.stubGlobal('window',window);
    expect(await gameDisplay()).toEqual(display);expect(await setGameDisplay('exclusive',true)).toEqual(display);expect(invoke).toHaveBeenCalledWith('set_game_display',{mode:'exclusive',preview:true});
    await confirmGameDisplay();expect(invoke).toHaveBeenCalledWith('confirm_game_display');await setGameWindowSize('1280x720');expect(invoke).toHaveBeenCalledWith('set_game_window_size',{size:'1280x720'});
    await expect(setGameWindowSize('bad' as any)).rejects.toThrow('Unsupported');
  });
  it('does not pretend the browser has exclusive fullscreen or native window sizing',async()=>{
    vi.stubGlobal('window',{});await expect(setGameDisplay('exclusive')).rejects.toThrow('native Direct3D');await expect(setGameWindowSize('1280x720')).rejects.toThrow('Browser window');
  });
  it('maps native key codes, function keys and signed mouse coordinates without using Escape as Pause',()=>{
    expect(keyName(80)).toBe('P');expect(keyName(27)).toBe('Escape');expect(keyName(122)).toBe('F11');expect(keyName(40)).toBe('Down');expect(keyName(255)).toBeNull();expect(signed16(65535)).toBe(-1);
  });
  it('preserves standard Xbox buttons, separate player indices, axes and native rumble',async()=>{
    const invoke=vi.fn(async()=>true);vi.stubGlobal('window',{__BARBELO_DESKTOP__:{invoke}});
    const pad=xinputGamepad(1,[7,0x1000|0x10,255,0,32767,-32768,0,0]);
    expect(pad.index).toBe(1);expect(pad.mapping).toBe('standard');expect(pad.buttons[0].pressed).toBe(true);expect(pad.buttons[9].pressed).toBe(true);expect(pad.buttons[6].value).toBe(1);expect(pad.buttons[7].pressed).toBe(false);expect(pad.axes).toEqual([1,1,0,-0]);
    await pad.vibrationActuator?.playEffect('dual-rumble',{duration:200,strongMagnitude:.5,weakMagnitude:.2});expect(invoke).toHaveBeenCalledWith('native_rumble',{index:1,duration:200,strong:.5,weak:.2});
  });
});
