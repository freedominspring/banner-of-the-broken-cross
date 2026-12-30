const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('__BARBELO_DESKTOP__',{
  invoke:(command,args)=>ipcRenderer.invoke('game-command',command,args),
  subscribe:callback=>{const handler=(_event,message)=>callback(message);ipcRenderer.on('game-event',handler);return ()=>ipcRenderer.removeListener('game-event',handler);}
});
