export interface NativeDesktopBridge {
  invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>;
  subscribe(callback: (message: { type: string; locked?: boolean; dx?: number; dy?: number; pads?: ({index:number;values:number[]}|null)[] }) => void): () => void;
}
export function xinputGamepad(index:number,values:number[]) {
  const bits=[0x1000,0x2000,0x4000,0x8000,0x100,0x200,0,0,0x20,0x10,0x40,0x80,1,2,4,8,0];
  const buttons=bits.map((mask,i)=>{const value=i===6?values[2]/255:i===7?values[3]/255:(values[1]&mask)?1:0;return {value,pressed:value>.5,touched:value>0};});
  const axis=(n:number)=>Math.max(-1,Math.min(1,n/32767));
  return {id:`Xbox Controller ${index+1} (native XInput)`,index,connected:true,mapping:'standard',timestamp:values[0],buttons,axes:[axis(values[4]),-axis(values[5]),axis(values[6]),-axis(values[7])],vibrationActuator:{type:'dual-rumble',playEffect:(_effect:string,args:{duration:number;strongMagnitude:number;weakMagnitude:number})=>nativeDesktop()?.invoke('native_rumble',{index,duration:args.duration,strong:args.strongMagnitude,weak:args.weakMagnitude})}} as unknown as Gamepad;
}
export function nativeDesktop(): NativeDesktopBridge | undefined { return (window as Window & { __BARBELO_DESKTOP__?: NativeDesktopBridge }).__BARBELO_DESKTOP__; }
/** Initialize before any menus load options or create a profile. Never overwrite native saves. */
export async function initializeNativeDesktop() {
  const bridge=nativeDesktop();if(!bridge)return;
  if(!localStorage.getItem('barbelo.native-migration.v1')) {
    const entries=await bridge.invoke<Record<string,string>>('native_migration');
    const occupied=!!localStorage.getItem('barbelo.save-slots.v1')||!!localStorage.getItem('barbelo.profile');
    if(!occupied)for(const [key,value]of Object.entries(entries))if(key.startsWith('barbelo.')&&localStorage.getItem(key)===null)localStorage.setItem(key,value);
    localStorage.setItem('barbelo.native-migration.v1','complete');
  }
  let pads:(Gamepad|null)[]=[];
  const browserPads=navigator.getGamepads?.bind(navigator);
  try{Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>{const existing=browserPads?.()??[];return existing.some(p=>p?.connected)?existing:pads;}});}catch{/* Keep Chromium input on browsers that disallow overriding. */}
  bridge.subscribe(message=>{
    if(message.type==='pads')pads=(message.pads??[]).map(p=>p?xinputGamepad(p.index,p.values):null);
    if(message.type==='display')window.dispatchEvent(new Event('barbelo-displaychange'));
    if(message.type==='mouse')window.dispatchEvent(new CustomEvent('barbelo-native-mouse',{detail:message}));
    if(message.type==='lock')window.dispatchEvent(new CustomEvent('barbelo-native-lock',{detail:!!message.locked}));
    if(message.type==='blur'||message.type==='focus')window.dispatchEvent(new Event(message.type));
  });
}
