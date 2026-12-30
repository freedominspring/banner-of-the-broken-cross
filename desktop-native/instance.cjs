// Separate installations have separate storage. The primary save location and
// identity are deliberately unchanged; a damaged marker must not open it.
const fs=require('node:fs'),path=require('node:path');
function readInstance(appDirectory){
  const marker=path.resolve(appDirectory,'../../../install-instance.json');
  if(!fs.existsSync(marker))return 'primary';
  if(fs.statSync(marker).size>4096)throw new Error('Invalid installation identity');
  const value=JSON.parse(fs.readFileSync(marker,'utf8')).instanceId;
  if(typeof value!=='string'||!/^[a-z0-9][a-z0-9-]{0,63}$/.test(value))throw new Error('Invalid installation identity');
  return value;
}
function instanceStorage(localAppData,instanceId){
  if(!/^[a-z0-9][a-z0-9-]{0,63}$/.test(instanceId))throw new Error('Invalid installation identity');
  if(instanceId==='primary')return path.join(localAppData,'com.barbelo.horde','NativeDesktop');
  return path.join(localAppData,'com.barbelo.horde','Instances',instanceId,'NativeDesktop');
}
function nativeTestStorage(appDirectory,explicitRoot,pid,files=fs){
  if(!Number.isSafeInteger(pid)||pid<=0)throw new Error('Invalid native test process identity');
  if(explicitRoot!==undefined&&(!explicitRoot.trim()||!path.isAbsolute(explicitRoot)))throw new Error('Native test root must be an explicit absolute directory');
  const root=path.resolve(explicitRoot??require('node:os').tmpdir());
  const app=path.resolve(appDirectory),payload=path.basename(app)==='app'&&path.basename(path.dirname(app))==='resources'?path.resolve(app,'../..'):app;
  const rel=path.relative(payload,root);
  if(!rel||!rel.startsWith('..'+path.sep)&&rel!=='..'&&!path.isAbsolute(rel))throw new Error('Native test profiles must stay outside the packaged runtime');
  const same=(a,b)=>process.platform==='win32'?a.toLowerCase()===b.toLowerCase():a===b;
  if(!files.lstatSync(root).isDirectory()||!same(files.realpathSync(root),root))throw new Error('Native test root is missing or linked');
  const result=path.join(root,`banner-native-test-${pid}`);
  if(files.existsSync(result))throw new Error('Native test profile already exists; refusing to adopt or overwrite it');
  return result;
}
function setNativeUserData(app,data,test,files=fs){
  // The TEST caller obtained this fresh leaf from nativeTestStorage. Electron
  // requires it to exist before setPath. Nonrecursive creation refuses EEXIST
  // rather than adopting a leaf created between validation and startup.
  if(test)files.mkdirSync(data);
  app.setPath('userData',data);
}
module.exports={readInstance,instanceStorage,nativeTestStorage,setNativeUserData};
