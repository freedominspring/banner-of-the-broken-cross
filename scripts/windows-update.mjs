// Only the verified public setup owns install actions and owned-file policy.
import {existsSync,lstatSync,readFileSync,realpathSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {browserReleaseVersion,compareVersions as compare} from './windows-browser-sync.mjs';
import {installedPrimary} from './windows-installations.mjs';
import {latestNames,sha256,taggedSource} from './release-artifacts.mjs';
export async function verifiedUpdateSetup(latest,receipt,args){
  const fromZip=receipt.setup?.file===latestNames.zip;
  if(fromZip&&(args.length!==2||args[0]!=='--setup-dir'||!args[1])){
    throw Error('Extract the complete latest Setup ZIP on D, then pass its extracted directory with --setup-dir.');
  }
  if(!fromZip&&(args.length||receipt.setup?.file&&receipt.setup.file!==latestNames.setup)){
    throw Error('The standalone Setup updater takes no arguments and requires a matching release receipt.');
  }
  const archive=join(latest,fromZip?latestNames.zip:latestNames.setup);
  if(!existsSync(archive)||!lstatSync(archive).isFile()||receipt.setup?.sha256!==await sha256(archive)){
    throw Error('Latest Setup file does not match its release SHA-256.');
  }
  const upgradeArgs=['/S','/MODE=upgrade'];
  if(!fromZip)return {installer:archive,upgradeArgs};
  const directory=resolve(args[1]);
  if(!/^D:/i.test(directory)||!existsSync(directory)||!lstatSync(directory).isDirectory()
    ||realpathSync(directory).toLowerCase()!==directory.toLowerCase()){
    throw Error('Setup directory must be the actual extracted location on D.');
  }
  const installer=join(directory,latestNames.setup);
  if(!existsSync(installer)||!lstatSync(installer).isFile()||receipt.setupInstallerSha256!==await sha256(installer)){
    throw Error('Extracted Setup EXE does not match the qualified installer SHA-256.');
  }
  return {installer,upgradeArgs:[...upgradeArgs,'/SOURCE=0']};
}

async function updateWindows(){
  const root=resolve(import.meta.dirname,'..'),version=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version;
  if(process.platform!=='win32'){console.log('Installed-copy update requires Windows.');return;}
  const latest=join(root,'releases','latest');
  const receipt=JSON.parse(readFileSync(join(latest,'release-manifest.json'),'utf8')),source=taggedSource(root,version);
  if(receipt.product!=='Banner of the Broken Cross'||receipt.version!==version||receipt.sourceCommit!==source.commit){
    throw Error('Latest Setup release does not match the current annotated version.');
  }
  const {installer,upgradeArgs}=await verifiedUpdateSetup(latest,receipt,process.argv.slice(2));
  const before=installedPrimary();
  if(before.browser){
    const folder=join(before.browser.installRoot,'Browser Version');
    if(!existsSync(join(folder,'index.html'))||!existsSync(join(folder,'start-browser.cmd')))before.browser=null;
    else before.browser.version=browserReleaseVersion(folder)??before.browser.version;
  }
  for(const installed of [before.desktop,before.browser])if(installed?.version&&compare(installed.version,version)>0)throw Error('Primary installation is newer; refusing a downgrade. Secondary copies are left unchanged.');
  if(!before.desktop&&!before.browser){console.log('No primary installation detected; no copy was installed or modified.');return;}
  const needsUpdate=[before.desktop,before.browser].some(component=>component&&(!component.version||compare(component.version,version)<0));
  if(needsUpdate){
    console.log(`Upgrading the registered primary installation to v${version}; saves and separate copies are preserved.`);
    execFileSync(installer,upgradeArgs,{stdio:'inherit',windowsHide:true});
  }
  const after=installedPrimary();
  if(before.desktop&&after.desktop?.version!==version)throw Error('Installed primary desktop version did not verify');
  if(before.browser&&(!after.browser||browserReleaseVersion(join(after.browser.installRoot,'Browser Version'))!==version||after.browser.installRoot!==before.browser.installRoot))throw Error('Installed primary browser version/location did not verify');
  console.log(`Primary installed components verified at v${version}; separate installations were not changed.`);
}

if(import.meta.main)await updateWindows();
