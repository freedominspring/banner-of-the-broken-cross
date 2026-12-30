// Real compiled loopback server; synthetic owned fixture, no default-browser launch.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createServer} from 'node:net';
import {request} from 'node:http';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {buildBrowserLauncher} from './install-ownership-build.mjs';
const root=resolve(import.meta.dirname,'..'),exe=buildBrowserLauncher(),fixture=mkdtempSync(join(tmpdir(),'banner-browser-test-'));
const socket=createServer();await new Promise(r=>socket.listen(0,'127.0.0.1',r));const port=socket.address().port;await new Promise(r=>socket.close(r));
if(port<49152)throw Error('Test requires an ephemeral secondary port');
writeFileSync(join(fixture,'browser-instance.json'),JSON.stringify({instanceId:'qa-browser',port}));
writeFileSync(join(fixture,'version.json'),JSON.stringify({product:'Banner of the Broken Cross',version:'0.27.1'}));
writeFileSync(join(fixture,'index.html'),'<title>Owned loopback test</title>');
mkdirSync(join(fixture,'assets'));
// A binary response must be exact, including non-text values and large chunks.
const binary=Buffer.alloc(180000);for(let i=0;i<binary.length;i++)binary[i]=i%251;writeFileSync(join(fixture,'assets/test.ogg'),binary);
writeFileSync(join(fixture,'assets/test.js'),'export const valid = true;');
const get=(path,method='GET')=>new Promise((res,rej)=>{const q=request({host:'127.0.0.1',port,path,method},r=>{const chunks=[];r.on('data',c=>chunks.push(c));r.on('end',()=>res({code:r.statusCode,headers:r.headers,body:Buffer.concat(chunks)}));});q.setTimeout(5000,()=>q.destroy(Error('HTTP timeout')));q.on('error',rej);q.end();});
const child=spawn(exe,['--serve',fixture],{env:{...process.env,BANNER_BROWSER_TEST:'1'},stdio:['pipe','pipe','pipe'],windowsHide:true});let stderr='';child.stderr.on('data',c=>stderr+=c);const exited=new Promise(r=>child.once('exit',(code,signal)=>r({code,signal})));
let checks=0;const pass=label=>{checks++;console.log('PASS '+label);};
try {
  let response;for(let i=0;i<30;i++){try{response=await get('/');break;}catch{await new Promise(r=>setTimeout(r,100));}}
  assert.equal(response?.code,200);assert.match(response.body.toString(),/Owned loopback test/);pass('Real server starts at the secondary registered loopback port');
  const expected=createHash('sha256').update(fixture.toLowerCase()+'\nqa-browser\n0.27.1').digest('hex');assert.equal(response.headers['x-banner-root'],expected);pass('Server identity binds exact installation root, instance and version');
  const js=await get('/assets/test.js?cache=1');assert.equal(js.code,200);assert.match(js.headers['content-type'],/javascript/);pass('JavaScript MIME and query handling allow real module loading');
  const responses=await Promise.all(Array.from({length:8},()=>get('/assets/test.ogg')));for(const r of responses){assert.equal(r.code,200);assert.deepEqual(r.body,binary);assert.equal(r.headers['content-type'],'audio/ogg');}pass('Concurrent binary audio responses preserve every byte');
  const head=await get('/assets/test.ogg','HEAD');assert.equal(head.body.length,0);assert.equal(Number(head.headers['content-length']),binary.length);pass('HEAD returns exact length without body');
  assert.equal((await get('/missing')).code,404);assert.equal((await get('/assets/')).code,404);pass('Missing paths and directory listings are refused');
  for(const path of ['/%2e%2e/outside','/%2e%2e%5coutside','/C:%5coutside'])assert.equal((await get(path)).code,403);pass('Encoded traversal, separators and drive paths cannot escape runtime root');
  assert.equal((await get('/','POST')).code,400);pass('Write requests are refused');assert.equal(stderr,'');
} finally {child.stdin.end('\n');const result=await exited;assert.deepEqual(result,{code:0,signal:null});}
const receipt={passed:true,checks,fixture,defaultBrowserOpened:false,syntheticProfile:true};writeFileSync(join(fixture,'smoke.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
