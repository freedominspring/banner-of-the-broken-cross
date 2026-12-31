const {app,BrowserWindow,protocol,net,ipcMain,dialog,shell}=require('electron');
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const koffi=require('koffi'),{readLegacy,exportProfileFile,saveBeforeClose}=require('./migration.cjs'),{keyName,signed16,mousePoint}=require('./keys.cjs');
const {readInstance,instanceStorage,nativeTestStorage,setNativeUserData}=require('./instance.cjs');
const test=process.argv.includes('--native-test'),instanceId=test?'primary':readInstance(__dirname),data=test?nativeTestStorage(__dirname,process.env.BARBELO_NATIVE_TEST_ROOT,process.pid):instanceStorage(process.env.LOCALAPPDATA,instanceId);
app.setName('Banner of the Broken Cross');app.setAppUserModelId(instanceId==='primary'?'com.barbelo.horde':'com.barbelo.horde.'+instanceId);setNativeUserData(app,data,test);
if(!test&&!app.requestSingleInstanceLock())app.exit(0);
protocol.registerSchemesAsPrivileged([{scheme:'game',privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true}}]);
app.commandLine.appendSwitch('force-color-profile','srgb');
const lib=koffi.load(path.join(__dirname,fs.existsSync(path.join(__dirname,'presenter.dll'))?'presenter.dll':'build/presenter.dll'));
const native=Object.fromEntries([
 ['window','uint64_t presenter_window()'],['create','void *presenter_create(uint64_t window)'],
 ['paint','int presenter_paint(void *instance, uint64_t shared_handle)'],['exclusive','int presenter_exclusive(void *instance, int enabled)'],
 ['isExclusive','int presenter_is_exclusive(void *instance)'],['destroy','void presenter_destroy(void *instance)'],
 ['error','const char *presenter_error()'],['events','int presenter_event(_Out_ uint32_t *message, _Out_ uint64_t *wp, _Out_ int64_t *lp)'],
 ['width','int presenter_width()'],['height','int presenter_height()'],['dpi','double presenter_dpi()'],
 ['focus','void presenter_focus()'],
 ['size','void presenter_size(int width, int height)'],['borderless','void presenter_borderless(int enabled)'],
 ['pointer','int presenter_pointer(int enabled)'],['close','void presenter_close_window()'],
 ['rumble','void presenter_rumble(int index, int strong, int weak)']
].map(([name,signature])=>[name,lib.func(signature)]));
native.pad=lib.func('presenter_pad','int',['int',koffi.out(koffi.pointer(koffi.array('int32_t',8)))]);
let source,presenter,mode='windowed',timer,rollbackTimer,stopping=false,locked=false,frames=0,errors=0,legacy={};const modifiers=new Set();
let padTick=0,lastPads='',frameRate=30;const rumbleTimers=new Map();
const mouseTypes={512:['mouseMove'],513:['mouseDown','left'],514:['mouseUp','left'],516:['mouseDown','right'],517:['mouseUp','right'],519:['mouseDown','middle'],520:['mouseUp','middle']};
let minimized=false,paintMaxMs=0,paintOverBudget=0,paintCount=0;
if(!test)fs.mkdirSync(data,{recursive:true});
const log=value=>fs.appendFileSync(path.join(data,'native-renderer.log'),JSON.stringify({time:Date.now(),...value})+'\n');
log({startup:true,version:app.getVersion(),instanceId});
function status(){const actualMode=mode==='exclusive'&&!native.isExclusive(presenter)?'windowed':mode;return {mode:actualMode,width:native.width(),height:native.height(),native:true,exclusiveSupported:true};}
function unlock(){locked=false;native.pointer(0);if(source&&!source.isDestroyed())source.webContents.send('game-event',{type:'lock',locked:false});}
function resize(){if(!source||source.isDestroyed()||native.width()<=0||native.height()<=0)return;const dpi=native.dpi();source.setContentSize(Math.max(1,Math.round(native.width()/dpi)),Math.max(1,Math.round(native.height()/dpi)));source.webContents.invalidate();}
function setMode(next){
  if(!['windowed','borderless','exclusive'].includes(next))throw new Error('Unsupported display mode');
  if(next===mode&&status().mode===next){native.focus();return status();}
  unlock();const current=mode;if(current==='exclusive'){const hr=native.exclusive(presenter,0);if(hr)throw new Error(native.error());}
  if(current==='borderless')native.borderless(0);
  mode='windowed';
  if(next==='borderless'){native.borderless(1);mode=next;}
  if(next==='exclusive'){native.focus();const hr=native.exclusive(presenter,1);if(hr){const message=native.error();native.exclusive(presenter,0);resize();throw new Error(message);}if(!native.isExclusive(presenter))throw new Error('The driver refused exclusive fullscreen');mode=next;}
  resize();native.focus();source.webContents.send('game-event',{type:'display'});log({display:status()});return status();
}
let savingOnClose=false,exportingProfile=false;
async function stop(rendererGone=false){
  if(stopping||(!rendererGone&&(savingOnClose||exportingProfile)))return;
  // Keep the render and input loops alive until the page confirms its save.
  // A renderer crash is different: no page survives to ask or recover in.
  if(!rendererGone&&source&&!source.isDestroyed()){
    savingOnClose=true;
    try{
      unlock();
      const saved=await source.webContents.executeJavaScript('('+saveBeforeClose.toString()+')()');
      if(stopping)return;
      if(saved!==true)throw new Error('Save refused');
      source.webContents.session.flushStorageData();
    }catch{
      if(stopping)return;
      try{setMode('windowed');}catch{/* The existing window can still recover. */}
      dialog.showErrorBox('Banner of the Broken Cross — save incomplete',
        'The game could not confirm your save. The window is staying open. Check disk space and try again, or export your profile to a new text file.');
      native.focus();
      return;
    }finally{savingOnClose=false;}
  }
  stopping=true;clearInterval(timer);unlock();
  clearTimeout(rollbackTimer);
  for(let i=0;i<4;i++){clearTimeout(rumbleTimers.get(i));native.rumble(i,0,0);}
  if(source&&!source.isDestroyed())source.destroy();
  if(presenter){native.destroy(presenter);presenter=null;}native.close();app.quit();
}
function input(){
  if(stopping)return;
  if(!source||source.isDestroyed()){void stop();return;}
  if(++padTick%4===0){const pads=Array.from({length:4},(_,index)=>{const values=Array(8).fill(0);return native.pad(index,values)?{index,values}:null;});const signature=JSON.stringify(pads);
    if(signature!==lastPads){lastPads=signature;source.webContents.send('game-event',{type:'pads',pads});}}
  const m=[0],w=[0],l=[0];let count=0;while(count++<256&&native.events(m,w,l)){
  const msg=m[0],vk=Number(w[0]),lp=Number(l[0]);if(msg===16){void stop();return;}
  if(msg===5||msg===736){
    if(msg===5&&minimized!==(vk===1)){minimized=vk===1;source.webContents.setFrameRate(minimized?5:frameRate);}
    resize();continue;
  }
  if(msg===8){unlock();modifiers.clear();source.webContents.send('game-event',{type:'blur'});continue;}
  if(msg===7){source.webContents.send('game-event',{type:'focus'});continue;}
  if(msg===255){if(locked)source.webContents.send('game-event',{type:'mouse',dx:Number(BigInt.asIntN(64,BigInt(w[0]))),dy:lp});continue;}
  if([256,257,260,261].includes(msg)){
    const down=msg===256||msg===260,key=keyName(vk);if(!key)continue;
    if(['Shift','Control','Alt'].includes(key))down?modifiers.add(key.toLowerCase()):modifiers.delete(key.toLowerCase());
    if(vk===122){if(down&&!(lp&0x40000000))try{setMode(status().mode==='windowed'?'exclusive':'windowed');}catch(e){log({displayError:e.message});}continue;}
    if(vk===27&&down){unlock();if(status().mode!=='windowed')try{setMode('windowed');}catch(e){log({displayError:e.message});}}
    source.webContents.sendInputEvent({type:down?'keyDown':'keyUp',keyCode:key,modifiers:[...modifiers,...(down&&(lp&0x40000000)?['isAutoRepeat']:[])]});continue;
  }
  if(msg===258){source.webContents.sendInputEvent({type:'char',keyCode:String.fromCharCode(vk),modifiers:[...modifiers]});continue;}
  if(mouseTypes[msg]){const [type,button]=mouseTypes[msg];source.webContents.sendInputEvent({type,...mousePoint(lp,native.dpi()),...(button?{button,clickCount:1}:{}),modifiers:[...modifiers]});}
  if(msg===522){source.webContents.sendInputEvent({type:'mouseWheel',...mousePoint(lp,native.dpi()),deltaY:signed16(vk>>16),deltaX:0,canScroll:true,modifiers:[...modifiers]});}
}}
ipcMain.handle('game-command',async(event,command,args={})=>{
  if(event.sender!==source?.webContents||!event.senderFrame?.url.startsWith('game://local/'))throw new Error('Untrusted renderer command');
  if(command==='game_display')return status();
  if(command==='export_profile'){
    if(event.senderFrame!==source.webContents.mainFrame||savingOnClose||stopping||exportingProfile)
      throw new Error('Profile export is not available right now.');
    exportingProfile=true;
    try{
      unlock();
      if(status().mode==='exclusive')setMode('windowed');
      return await exportProfileFile(args?.code,dialog);
    }finally{exportingProfile=false;if(!stopping)native.focus();}
  }
  if(command==='open_credit_link'){
    if(args.link==='book')return shell.openExternal('https://www.amazon.com/dp/1951298144');
    if(args.link==='publisher')return shell.openExternal('https://melodiumhouse.com/');
    throw new Error('Unknown credits link');
  }
  if(command==='set_game_frame_limit'){
    if(![0,30,60,120].includes(args.limit))throw new Error('Unsupported frame limit');
    const next=args.limit||120;
    if(next!==frameRate){frameRate=next;if(!minimized)source.webContents.setFrameRate(frameRate);}
    return frameRate;
  }
  if(command==='set_game_display'){
    clearTimeout(rollbackTimer);const previous=status().mode,result=setMode(args.mode);
    if(args.preview)rollbackTimer=setTimeout(()=>{if(!stopping)try{setMode(previous);}catch(e){log({rollbackError:e.message});}},15000);
    return result;
  }
  if(command==='confirm_game_display'){clearTimeout(rollbackTimer);return status();}
  if(command==='game_fullscreen')return status().mode!=='windowed';
  if(command==='set_game_fullscreen')return setMode(args.fullscreen?'exclusive':'windowed').mode!=='windowed';
  if(command==='set_game_window_size'){if(status().mode!=='windowed')throw new Error('Choose Windowed before changing window size');
    if(!['1024x600','1280x720','1600x900','1920x1080','2560x1440'].includes(args.size))throw new Error('Unsupported window size');
    const [w,h]=args.size.split('x').map(Number),dpi=native.dpi();native.size(Math.round(w*dpi),Math.round(h*dpi));resize();return status();}
  if(command==='native_pointer_lock'){
    locked=!!native.pointer(args.enabled?1:0);
    if(args.enabled&&!locked)log({mouseCaptureError:native.error()});
    source.webContents.send('game-event',{type:'lock',locked});
    return locked;
  }
  if(command==='native_migration')return legacy;
  if(command==='native_rumble'){
    const index=args.index;if(!Number.isInteger(index)||index<0||index>3)throw new Error('Invalid controller');
    const strength=(value)=>Math.round(Math.max(0,Math.min(1,Number(value)||0))*65535),duration=Math.max(0,Math.min(5000,Number(args.duration)||0));
    clearTimeout(rumbleTimers.get(index));native.rumble(index,strength(args.strong),strength(args.weak));rumbleTimers.set(index,setTimeout(()=>native.rumble(index,0,0),duration));return true;
  }
  throw new Error('Unknown game command');
});
app.whenReady().then(async()=>{
  log({initializing:true});
  const assets=path.resolve(__dirname,fs.existsSync(path.join(__dirname,'dist'))?'dist':'../dist');
  protocol.handle('game',request=>{
    const url=new URL(request.url);if(url.hostname!=='local')return new Response('Denied',{status:403});
    let name;try{name=decodeURIComponent(url.pathname);}catch{return new Response('Bad path',{status:400});}
    const file=path.resolve(assets,'.'+(name==='/'?'/index.html':name));if(!file.startsWith(assets+path.sep))return new Response('Denied',{status:403});
    return net.fetch(pathToFileURL(file).toString());
  });
  if(!test&&instanceId==='primary')legacy=await readLegacy(path.join(process.env.LOCALAPPDATA,'com.barbelo.horde','EBWebView','Default','Local Storage','leveldb'),path.join(data,'migration'));
  const hwnd=native.window();log({windowCreated:!!hwnd});presenter=native.create(hwnd);if(!presenter)throw new Error(native.error());log({deviceCreated:true});
  const dpi=native.dpi();source=new BrowserWindow({show:false,width:Math.round(native.width()/dpi),height:Math.round(native.height()/dpi),webPreferences:{preload:path.join(__dirname,'preload.cjs'),offscreen:{useSharedTexture:true},backgroundThrottling:false,contextIsolation:true,nodeIntegration:false,sandbox:true}});
  source.webContents.setFrameRate(frameRate);source.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  source.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith('game://local/'))event.preventDefault();});
  source.webContents.on('paint',event=>{const texture=event.texture;if(!texture)return;if(stopping||native.width()<=0||native.height()<=0){texture.release();return;}
    try{
      const start=performance.now(),hr=native.paint(presenter,texture.textureInfo.handle.ntHandle.readBigUInt64LE());
      const elapsed=performance.now()-start;
      paintCount++;paintMaxMs=Math.max(elapsed,paintMaxMs);
      if(elapsed>1000/frameRate)paintOverBudget++;
      if(hr){errors++;if(errors<5)log({paintError:native.error()});}else frames++;
    }
    finally{texture.release();}
  });
  source.webContents.on('render-process-gone',(_event,details)=>{log({rendererGone:details.reason});void stop(true);});
  source.webContents.on('console-message',e=>{if(e.level==='error')log({console:e.message});});
  timer=setInterval(input,4);await source.loadURL('game://local/');source.webContents.focus();native.focus();
  log({ready:true,display:status()});setInterval(()=>{
    if(stopping)return;
    // Wall time inside native.paint includes shared-frame synchronization and vsync.
    log({frames,errors,display:status(),frameRate,paintCount,paintOverBudget,paintMaxMs:Math.round(paintMaxMs*100)/100});
    paintCount=paintOverBudget=paintMaxMs=0;
  },10000);
  app.on('second-instance',()=>native.focus());
}).catch(error=>{log({fatal:error.stack});dialog.showErrorBox('Banner of the Broken Cross — native renderer',error.message);void stop();});
app.on('before-quit',event=>{if(!stopping){event.preventDefault();void stop();}});
app.on('window-all-closed',()=>void stop());
