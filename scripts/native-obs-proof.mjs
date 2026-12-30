// Disposable portable OBS fixture: hard-link installed binaries, never copy/use real settings.
import {readdirSync,mkdirSync,linkSync,copyFileSync,existsSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';import {randomUUID} from 'node:crypto';
const installed='C:/Program Files/obs-studio',root=resolve(import.meta.dirname,'../desktop-native/build/obs-proof');
function links(source,target){mkdirSync(target,{recursive:true});for(const e of readdirSync(source,{withFileTypes:true})){
  const src=join(source,e.name),dest=join(target,e.name);if(e.isDirectory())links(src,dest);else if(e.isFile()&&!existsSync(dest)){try{linkSync(src,dest);}catch{copyFileSync(src,dest);}}
}}
links(join(installed,'bin'),join(root,'bin'));links(join(installed,'data'),join(root,'data'));links(join(installed,'obs-plugins'),join(root,'obs-plugins'));
const config=join(root,'config/obs-studio');mkdirSync(join(config,'basic/scenes'),{recursive:true});mkdirSync(join(config,'basic/profiles/NativeProof'),{recursive:true});
writeFileSync(join(config,'global.ini'),'[General]\nFirstRun=true\n[Basic]\nProfile=Native Proof\nProfileDir=NativeProof\nSceneCollection=Native Capture Proof\nSceneCollectionFile=NativeProof\nConfigOnNewProfile=false\n');
writeFileSync(join(config,'user.ini'),'[General]\nFirstRun=true\n[Basic]\nProfile=Native Proof\nProfileDir=NativeProof\nSceneCollection=Native Capture Proof\nSceneCollectionFile=NativeProof\nConfigOnNewProfile=false\n');
writeFileSync(join(config,'basic/profiles/NativeProof/basic.ini'),'[General]\nName=Native Proof\n[Video]\nBaseCX=1280\nBaseCY=720\nOutputCX=1280\nOutputCY=720\nFPSType=0\nFPSCommon=60\n[Audio]\nSampleRate=48000\nChannelSetup=Stereo\n');
const uuid=randomUUID(),sceneUUID=randomUUID(),name='Native D3D11 Game Capture';
writeFileSync(join(config,'basic/scenes/NativeProof.json'),JSON.stringify({name:'Native Capture Proof',current_scene:'Proof',current_program_scene:'Proof',scene_order:[{name:'Proof'}],sources:[
 {name,uuid,id:'game_capture',versioned_id:'game_capture',settings:{capture_mode:'window',window:'Banner of the Broken Cross:BrokenCrossNativeD3D11:broken-cross-native.exe',priority:2,anti_cheat_hook:true,capture_cursor:false},mixers:0,enabled:true},
 {name:'Proof',uuid:sceneUUID,id:'scene',versioned_id:'scene',settings:{items:[{name,source_uuid:uuid,id:1,visible:true,locked:false,rot:0,pos:{x:0,y:0},scale:{x:1,y:1},align:5,bounds_type:2,bounds:{x:1280,y:720},crop_left:0,crop_top:0,crop_right:0,crop_bottom:0}],id_counter:1},mixers:0,enabled:true}
]},null,2));
console.log(join(root,'bin/64bit/obs64.exe'));
