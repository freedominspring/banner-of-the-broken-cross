// Integrate explicitly human-approved clean-body policies; NEVER approves them.
// No browser, marker extraction, legacy cleanup, plan/combined receipt edit,
// runtime PNG/manifest write, atlas packing, or source/registration overwrite.
// node scripts/integrate-reviewed-clean-bodies.mjs --policy-dir <directory>
//   [--ids comma,separated] [--dry-run] [--receipt <art-source receipt.json>]
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync,mkdirSync,existsSync,realpathSync} from 'node:fs';
import {resolve,relative,dirname,join} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {reviewedCleanBody,registrationGeometryHash} from './extract-sprite-grips.mjs';
import {decodePNG} from './pack-modular-weapons.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const base='art-source/directional-sprites';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const read=file=>JSON.parse(readFileSync(resolve(root,file),'utf8').replace(/^\uFEFF/,''));
const bytes=file=>readFileSync(resolve(root,file));
const repoPath=file=>relative(root,resolve(root,file)).replaceAll('\\','/');
function permittedOutput(file){
 const p=repoPath(file);
 assert(p.startsWith(base+'/')&&!p.includes('../'),'Integration output must remain in directional art-source');
 // Do not permit a symlink to turn a narrowly scoped output into another tree.
 let parent=dirname(resolve(root,p));
 while(!existsSync(parent))parent=dirname(parent);
 assert(!relative(resolve(root,base),realpathSync(parent)).startsWith('..'),'Output parent leaves directional art-source');
 return p;
}
function checkPadding(original,output,pad){
 assert.equal(output.width,original.width+2*pad);assert.equal(output.height,original.height+2*pad);
 for(let y=0;y<original.height;y++)assert(output.rgba.subarray(((y+pad)*output.width+pad)*4,((y+pad)*output.width+pad+original.width)*4)
  .equals(original.rgba.subarray(y*original.width*4,(y+1)*original.width*4)),'Clean-body painted/alpha pixels changed');
 if(pad)for(let y=0;y<output.height;y++)for(let x=0;x<output.width;x++)if(x<pad||y<pad||x>=output.width-pad||y>=output.height-pad)
  assert.equal(output.rgba.readUInt32LE((y*output.width+x)*4),0,'Packing padding must be fully transparent RGBA zero');
}
function edgeDiagnostics(image,cells){
 const results=[];
 for(const c of cells){
  const [x,y,w,h]=c.sourceRect;let ink=0;
  for(let xx=x;xx<x+w;xx++)for(const yy of [y,y+h-1])if(image.rgba[(yy*image.width+xx)*4+3]>16)ink++;
  for(let yy=y+1;yy<y+h-1;yy++)for(const xx of [x,x+w-1])if(image.rgba[(yy*image.width+xx)*4+3]>16)ink++;
  if(ink)results.push({row:c.row,sourceColumn:c.column,alphaAbove16OnOriginalCellEdge:ink});
 }
 return results;
}
export function integratePolicy(policy,policyPath,job){
 assert.equal(policy.approved,true,'Integration requires explicit human policy approval');
 assert.equal(policy.humanApproval?.scope,'ALL96-runtime-cells','Full runtime-cell approval required');
 assert.equal(policy.humanApproval?.approvedBy,'MAIN','Missing explicit MAIN approval receipt');
 assert.equal(policy.reviewedRuntimeCells,96);
 assert.equal(policy.character,job.character);assert.equal(job.columns,12);assert.equal(job.rows,8);
 const registrationPath=policy.registration;
 assert.equal(hash(bytes(registrationPath)),policy.originalRegistrationSha256,'Original registration changed');
 const registration=read(registrationPath),source=bytes(registration.source),parent=bytes(policy.parentImage),body=bytes(policy.bodyImage);
 assert.equal(hash(source),registration.sourceSha256,'Original marker image changed');
 assert.equal(policy.originalSource,registration.source);
 const map=Array(job.columns);
 for(const clip of job.clips)for(let i=0;i<clip.frames;i++)map[clip.startColumn+i]=clip.sourceColumns?.[i]??clip.startColumn+i;
 assert(map.every(Number.isInteger)&&new Set(map).size===12,'Invalid selected source-column mapping');
 assert.deepEqual(policy.runtimeColumnMap,map,'Selected authored column map changed');
 const selected=policy.cells.filter(c=>map.includes(c.column));
 assert.equal(selected.length,96);assert.equal(new Set(selected.map(c=>c.row+','+c.column)).size,96);
 for(let row=0;row<8;row++)assert.equal(selected.filter(c=>c.row===row).length,12);
 for(const c of registration.cells){
  const reviewed=policy.cells.find(p=>p.row===c.row&&p.column===c.column);assert(reviewed);
  assert.deepEqual(reviewed.sourceRect,c.sourceRect,'Policy silently rewrote original source pixels');
  if(c.hidden)assert.equal(reviewed.action,'hidden','Original hidden held palm must not be substituted');
  if(!map.includes(c.column))assert.equal(reviewed.action,'hidden','Unused authored source columns cannot gain runtime anchors');
 }
 const expectedPadding=['hooded_servant','masked_eight_owl','shadow_binder'].includes(policy.character)?2:0;
 assert.equal(policy.padding,expectedPadding,'Padding is 0 normally or 2 once for the three explicitly reviewed outer-edge contours');
 const result=reviewedCleanBody(policy,{source,parent,body,registration});
 const raw=decodePNG(body),output=decodePNG(result.png);
 checkPadding(raw,output,expectedPadding);
 if(!expectedPadding)assert(result.png.equals(body),'Unpadded PNG must be copied byte-for-byte');
 assert.deepEqual(result.rawCells,registration.cells,'Original marker registration provenance changed');
 assert.deepEqual(result.cells.map(c=>c.sourceRect),registration.cells.map(c=>c.sourceRect));
 assert.deepEqual(result.sourceToPackingOffset,[expectedPadding,expectedPadding]);
 const asset=permittedOutput(base+'/modular-bodies/reviewed-clean/'+policy.character+'-clean-body-'+policy.actualbodyHash.slice(0,12)+'.png');
 const registrationOut=asset.replace(/\.png$/,'.json');
 assert.notEqual(resolve(root,asset),resolve(root,registration.asset));
 assert.notEqual(resolve(root,registrationOut),resolve(root,registrationPath));
 const {png,...replacement}=result;
 const selectedFinal=result.cells.filter(c=>map.includes(c.column));
 const structural={passed:true,sourceGeometryHashUnchanged:registrationGeometryHash(registration)===policy.geometryHash,
  authoredSourceColumns:registration.columns,authoredSourceRows:registration.rows,selectedRuntimeCells:96,runtimeColumnMap:map,
  originalSourceRectsUnchanged:true,originalMarkerRawCellsUnchanged:true,coordinateSpace:'Original un-padded source PNG pixels',
  sourceToPackingOffset:result.sourceToPackingOffset,paddingApplications:expectedPadding?1:0,innerRGBAExact:true,
  originalWidth:raw.width,originalHeight:raw.height,outputWidth:output.width,outputHeight:output.height,
  sourceScalingApplied:1,translationOnly:[expectedPadding,expectedPadding],legacyCleanupApplied:false,
  actualPackerRun:false,finalPixelFitPreflightRequired:true,
  originalCellEdgeDiagnostics:edgeDiagnostics(raw,selectedFinal),
  note:'Structural/coordinate compatibility only. Actual final-source gutter/edge/pivot/physical-size packer gates remain mandatory; edge observations are not waived or approved by this integration.'};
 const metadata={...registration,...replacement,asset,sha256:hash(png),source:registration.source,sourceSha256:hash(source),
  originalRegistration:registrationPath,originalRegistrationSha256:policy.originalRegistrationSha256,
  originalRegisteredAsset:registration.asset,originalRegisteredAssetSha256:registration.sha256,
  originalMarkerCleanupProvenance:registration.cleanup??null,removed:0,cleanup:null,missing:[],
  cleanBodyPolicy:repoPath(policyPath),cleanBodyPolicyHash:hash(bytes(policyPath)),
  sourceHash:policy.sourceHash,parentHash:policy.parentHash,actualbodyHash:policy.actualbodyHash,
  review:policy.review,humanApproval:policy.humanApproval,reviewedRuntimeCells:96,
  method:'Explicit ALL96 human-reviewed clean-body replacement using immutable original registration. PNG copied exactly (or native RGBA padded 2px once for explicitly reviewed outer contours). No marker extraction, legacy cleanup, repaint, alpha rematte, pose rescaling, direction synthesis or sourceRect rewriting.',
  packingCompatibility:structural};
 const record={character:policy.character,jobId:job.id,policy:repoPath(policyPath),policySha256:metadata.cleanBodyPolicyHash,
  asset,assetSha256:metadata.sha256,gripRegistration:registrationOut,originalRegistration:registrationPath,
  originalRegistrationSha256:policy.originalRegistrationSha256,sourceHash:policy.sourceHash,parentHash:policy.parentHash,
  actualbodyHash:policy.actualbodyHash,geometryHash:policy.geometryHash,padding:expectedPadding,
  sourceToPackingOffset:result.sourceToPackingOffset,outputWidth:output.width,outputHeight:output.height,
  reviewedRuntimeCells:96,visiblePrimary:selectedFinal.filter(c=>!c.hidden).length,
  hiddenPrimary:selectedFinal.filter(c=>c.hidden).length,newHumanHidden:selected.filter(c=>c.action==='hidden'&&!c.originalHidden).length,
  independentSecondary:selectedFinal.reduce((n,c)=>n+(c.gripCandidates?.length??0),0),
  withheldSecondary:selected.reduce((n,c)=>n+(c.withheldSecondaryProposals?.length??0),0),
  packingCompatibility:structural,originalHiddenPreserved:true,approved:true,runtimeInstalled:false,
  receiptRedirectProposal:{id:job.id,asset,gripRegistration:registrationOut,cleanBodyPolicy:repoPath(policyPath),
   reviewedSha256:metadata.sha256,reviewStatus:'approved',cleanBodyApproved:true}};
 return {png,metadata,record};
}
export function main(args=process.argv.slice(2)){
 const value=key=>{const at=args.indexOf(key);return at<0?undefined:args[at+1];};
 const directory=value('--policy-dir');assert(directory,'Use --policy-dir with explicit approved policies');
 const ids=value('--ids')?.split(',').filter(Boolean),dryRun=args.includes('--dry-run');
 const receipt=permittedOutput(value('--receipt')??base+'/npc-clean-body-integration.json');
 const files=readdirSync(resolve(root,directory)).filter(f=>f.endsWith('.json')).map(f=>join(directory,f));
 const policies=files.map(file=>({file,policy:read(file)})).filter(({policy})=>!ids||ids.includes(policy.character));
 assert(policies.length,'No policies selected');assert.equal(new Set(policies.map(p=>p.policy.character)).size,policies.length);
 if(ids)assert.deepEqual(policies.map(p=>p.policy.character).sort(),ids.slice().sort(),'Missing selected policy');
 const plan=read(base+'/generation-plan.json'),results=[];
 // Validate the COMPLETE selected batch before creating an integration artifact.
 for(const {file,policy} of policies){
  const job=plan.jobs.find(j=>j.id===policy.character+'-combat');assert(job,'Missing current combat job');
  const result=integratePolicy(policy,file,job);results.push(result);
 }
 const report={schema:'reviewed-clean-body-integration-v1',generatedAt:new Date().toISOString(),dryRun,
  approvedIdentities:results.length,approvedRuntimeCells:results.length*96,
  newHumanHidden:results.reduce((n,r)=>n+r.record.newHumanHidden,0),
  legacyCleanupApplications:0,originalRegistrationWrites:0,originalSourceWrites:0,
  planWrites:0,combinedReceiptWrites:0,runtimeManifestWrites:0,runtimePNGWrites:0,packingRuns:0,
  receiptRedirectsApplied:false,finalPackerPixelFitRequired:true,records:results.map(r=>r.record)};
 if(!dryRun){
  for(const {png,metadata,record} of results){
   mkdirSync(dirname(resolve(root,record.asset)),{recursive:true});
   writeFileSync(resolve(root,record.asset),png);
   writeFileSync(resolve(root,record.gripRegistration),JSON.stringify(metadata,null,2)+'\n');
   record.gripRegistrationSha256=hash(bytes(record.gripRegistration));
   assert.equal(hash(bytes(record.asset)),record.assetSha256);
  }
  mkdirSync(dirname(resolve(root,receipt)),{recursive:true});writeFileSync(resolve(root,receipt),JSON.stringify(report,null,2)+'\n');
 }
 console.log(JSON.stringify({dryRun,receipt,receiptSha256:dryRun?null:hash(bytes(receipt)),
  approvedIdentities:report.approvedIdentities,approvedRuntimeCells:report.approvedRuntimeCells,newHumanHidden:report.newHumanHidden,
  structuralCompatibilityPassed:results.length,finalPackerPixelFitRequired:true,
  sourceEdgeObservationCells:results.reduce((n,r)=>n+r.record.packingCompatibility.originalCellEdgeDiagnostics.length,0)}));
 return report;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main();
