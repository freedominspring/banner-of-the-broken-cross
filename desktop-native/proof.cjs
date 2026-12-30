// Development proof only: isolated storage, no updates or real save access.
const {app,BrowserWindow}=require('electron');
const koffi=require('koffi'); const path=require('node:path'); const fs=require('node:fs');
const output=path.join(__dirname,'build');
app.setPath('userData',path.join(output,`proof-profile-${process.pid}`));
process.on('uncaughtException',e=>{log({uncaught:e.stack});app.quit();});
process.on('unhandledRejection',e=>{log({rejection:String(e)});app.quit();});
app.commandLine.appendSwitch('force-color-profile','srgb');
const lib=koffi.load(path.join(output,'presenter.dll'));
const create=lib.func('void *presenter_create(uint64_t window)');
const paint=lib.func('int presenter_paint(void *instance, uint64_t shared_handle)');
const exclusive=lib.func('int presenter_exclusive(void *instance, int enabled)');
const state=lib.func('int presenter_is_exclusive(void *instance)');
const destroy=lib.func('void presenter_destroy(void *instance)');
const error=lib.func('const char *presenter_error()');
const createWindow=lib.func('uint64_t presenter_window()');
const getEvent=lib.func('int presenter_event(_Out_ uint32_t *message, _Out_ uint64_t *wp, _Out_ int64_t *lp)');
const width=lib.func('int presenter_width()'),height=lib.func('int presenter_height()');
const closeWindow=lib.func('void presenter_close_window()');
let host,source,presenter,frames=0,failures=0;
function log(value){fs.appendFileSync(path.join(output,'proof.log'),JSON.stringify(value)+'\n');}
app.whenReady().then(async()=>{
  log({starting:process.pid});host=createWindow();log({window:String(host),width:width(),height:height()}); presenter=create(host);log({created:!!presenter});
  if(!presenter) throw new Error(error());
  source=new BrowserWindow({show:false,width:1280,height:720,webPreferences:{offscreen:{useSharedTexture:true},backgroundThrottling:false,contextIsolation:true,nodeIntegration:false,sandbox:true}});
  source.webContents.setFrameRate(60);
  source.webContents.on('paint',(event)=>{
    const texture=event.texture; if(!texture)return;
    try{if(frames%300===0)log({size:texture.textureInfo.codedSize,host:[width(),height()]});const hr=paint(presenter,texture.textureInfo.handle.ntHandle.readBigUInt64LE());
      if(hr){failures++;if(failures<5)log({error:error(),hr,info:texture.textureInfo});}
      else frames++;
    }finally{texture.release();}
  });
  source.webContents.on('console-message',e=>{if(e.level==='error')log({console:e.message});});
  source.webContents.on('did-finish-load',()=>log({loaded:true}));
  const stop=()=>{source.destroy();destroy(presenter);closeWindow();app.quit();};
  setInterval(()=>{const m=[0],w=[0],l=[0]; while(getEvent(m,w,l)){
    const message=m[0],vk=Number(w[0]),packed=Number(l[0]);
    if(message===0x10){stop();return;}
    if(message===5){source.setContentSize(Math.max(1,width()),Math.max(1,height()));continue;}
    if(message===0x100||message===0x101){
    if(vk===0x7A&&message===0x100){const hr=exclusive(presenter,Number(!state(presenter)));log({exclusive:state(presenter),hr,error:hr?error():null});continue;}
    const key={13:'Enter',27:'Escape',32:'Space',37:'Left',38:'Up',39:'Right',40:'Down',8:'Backspace'}[vk]??String.fromCharCode(vk);
    source.webContents.sendInputEvent({type:message===0x100?'keyDown':'keyUp',keyCode:key});
    }
    const type={512:'mouseMove',513:'mouseDown',514:'mouseUp'}[message];
    if(type)source.webContents.sendInputEvent({type,x:(packed<<16)>>16,y:packed>>16,...(message!==512?{button:'left',clickCount:1}:{})});
  }},4);
  await source.loadURL('http://127.0.0.1:4173/');
  source.webContents.focus();
  setInterval(()=>log({frames,failures,exclusive:state(presenter)}),5000);
  if(process.argv.includes('--automated-proof'))setTimeout(async()=>{
    const hr=exclusive(presenter,1);log({exclusive:state(presenter),hr,error:hr?error():null});
    setTimeout(()=>{exclusive(presenter,0);log({exclusiveExited:!state(presenter)});stop();},3000);
  },12000);
}).catch(e=>{log({fatal:e.message});app.quit();});
