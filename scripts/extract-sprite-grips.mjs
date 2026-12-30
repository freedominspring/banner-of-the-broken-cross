// Standard compositing: extract explicitly authored flat-color registration
// marks, then remove their alpha. Never guesses a missing hand or paints a pose.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { decodePNG, encodePNG } from './pack-modular-weapons.mjs';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

export function registrationGeometryHash(registration) {
  const { width, height, columns, rows } = registration;
  const cells = registration.cells.map(c => [c.row, c.column, ...c.sourceRect]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  return sha256(JSON.stringify({ width, height, columns, rows, cells }));
}

// This is the existing selected-layout transform, not a new cleanup margin.
// Reviewed source pixels/hand coordinates stay in the ORIGINAL raster space.
function registrationPadding(registration) {
  const offset=registration.sourceToPackingOffset??[0,0];
  assert.ok(Array.isArray(offset)&&offset.length===2&&[0,2].includes(offset[0])&&offset[1]===offset[0],
    'Unsupported original packing offset');
  return offset[0];
}

/** A review worksheet, never an approval or automatic hand registration. */
export function cleanBodyReviewDraft({ source, parent, body, registration, bodyImage, parentImage }) {
  assert.equal(sha256(source), registration.sourceSha256, 'Review must use the immutable original registration source');
  const image = decodePNG(body);
  assert.equal(image.width, registration.width, 'Clean body source width changed');
  assert.equal(image.height, registration.height, 'Clean body source height changed');
  let transparent = false;
  for (let i=3;i<image.rgba.length;i+=4) if(image.rgba[i]===0) { transparent=true;break; }
  assert.ok(transparent, 'Review candidate needs genuine transparency');
  assert.ok(typeof bodyImage==='string' && bodyImage, 'Review candidate needs its exact source path');
  assert.ok(parent===undefined || typeof parentImage==='string' && parentImage, 'Immediate parent needs its exact source path');
  return { schema:'reviewed-clean-body-v1', approved:false, review:'', sourceHash:sha256(source),
    parentHash:parent===undefined?null:sha256(parent), actualbodyHash:sha256(body),
    geometryHash:registrationGeometryHash(registration), padding:registrationPadding(registration), bodyImage, parentImage:parentImage??null,
    cells:registration.cells.map(c=>({row:c.row,column:c.column,action:'pending',review:'',secondary:[]})) };
}

/** Local coordinate PROPOSAL only. Palette membership is not anatomy approval.
 * Never alters source pixels; caller must visually review hands/pose/occlusion. */
export function proposeCleanPalm(image, reference, rect, palette='warm', radius=14) {
  assert.ok(['warm','blue','purple'].includes(palette) && radius>0 && radius<=16,'Invalid bounded palm search');
  const [cx,cy,cw,ch]=rect,[gx,gy]=reference,points=[];
  const matches=(x,y)=>{
    const i=(y*image.width+x)*4,r=image.rgba[i],g=image.rgba[i+1],b=image.rgba[i+2],a=image.rgba[i+3];
    return a>=96 && (palette==='warm'?r>=45&&r-g>=12&&g-b>=5:
      palette==='blue'?b>=45&&b>=r*1.1&&b>=g*.9&&g>=r*1.03:
      b>=50&&b>=g*1.15&&r>=g*1.05);
  };
  for(let y=Math.max(0,cy,Math.floor(gy-radius));y<Math.min(image.height,cy+ch,Math.ceil(gy+radius)+1);y++)
    for(let x=Math.max(0,cx,Math.floor(gx-radius));x<Math.min(image.width,cx+cw,Math.ceil(gx+radius)+1);x++)
      if(Math.hypot(x-gx,y-gy)<=radius&&matches(x,y))points.push([x,y]);
  if(!points.length)return null;
  const distance=p=>(p[0]-gx)**2+(p[1]-gy)**2;
  points.sort((a,b)=>distance(a)-distance(b));
  const seed=points[0],local=points.filter(p=>Math.hypot(p[0]-seed[0],p[1]-seed[1])<=3),
    mean=local.reduce((m,p)=>[m[0]+p[0]/local.length,m[1]+p[1]/local.length],[0,0]);
  local.sort((a,b)=>(a[0]-mean[0])**2+(a[1]-mean[1])**2-(b[0]-mean[0])**2-(b[1]-mean[1])**2);
  const grip=local[0],patch=points.filter(p=>Math.hypot(p[0]-grip[0],p[1]-grip[1])<=5),
    left=Math.min(...patch.map(p=>p[0])),top=Math.min(...patch.map(p=>p[1])),
    right=Math.max(...patch.map(p=>p[0])),bottom=Math.max(...patch.map(p=>p[1])),shift=Math.hypot(grip[0]-gx,grip[1]-gy);
  return {grip:grip.slice(),handBounds:[left,top,right-left+1,bottom-top+1],shift,
    method:'bounded-nearest-'+palette+'-candidate-v1',radius,matchingPixels:points.length,
    flags:[...(shift>8?['large-hand-shift']:[]),...(local.length<5?['small-visible-patch']:[]),
      ...(points.length>180?['broad-colour-region-needs-anatomy-review']:[])]};
}

/** Replacement happens ONLY after original marker registration. The reviewed
 * clean PNG keeps the selected packing geometry: no border normally, or the
 * existing 2px source/layout offset ONCE. It is never passed through a color
 * mask. Human reviews, not color heuristics, bind hands. */
export function reviewedCleanBody(policy, { source, parent, body, registration }) {
  assert.equal(policy?.schema, 'reviewed-clean-body-v1', 'Unsupported clean-body policy');
  assert.equal(policy.approved, true, 'Clean body needs human approval');
  assert.ok(policy.approvalPending===undefined || Array.isArray(policy.approvalPending)&&policy.approvalPending.length===0,
    'Pending clean-body approval gates');
  assert.ok(typeof policy.review === 'string' && policy.review.length > 20, 'Clean body needs a human review note');
  for (const [key, bytes] of [['sourceHash',source],['parentHash',parent],['actualbodyHash',body]]) {
    assert.match(policy[key] ?? '', /^[a-f0-9]{64}$/, 'Missing clean-body ' + key);
    assert.equal(policy[key], sha256(bytes), 'Clean-body ' + key + ' mismatch');
  }
  assert.equal(policy.geometryHash, registrationGeometryHash(registration), 'Original source geometry changed');
  const originalPad=registrationPadding(registration);
  let pad=originalPad;
  // A finite, separately reviewed outer contour may need a NEW transparent
  // margin. Never alter the immutable original registration to pretend it had
  // that margin, and never allow arbitrary/double padding through this path.
  if(policy.outerPaddingReview!==undefined) {
    const review=policy.outerPaddingReview;
    assert.equal(policy.character,'shadow_binder','Unreviewed outer-padding identity');
    assert.equal(review.approvedBy,'MAIN','Outer padding needs main visual review');
    assert.equal(review.actualbodyHash,policy.actualbodyHash,'Outer-padding body hash mismatch');
    assert.equal(originalPad,0,'Outer padding must be applied once from an unpadded source');
    assert.equal(review.padding,2,'Only the reviewed two-pixel transparent margin');
    assert.ok(typeof review.evidence==='string'&&review.evidence.length>20,'Missing outer-contour evidence');
    pad=2;
  }
  assert.equal(policy.padding, pad, 'Original packing padding changed');
  const image = decodePNG(body);
  assert.equal(image.width, registration.width, 'Clean body source width changed');
  assert.equal(image.height, registration.height, 'Clean body source height changed');
  let transparent = false;
  for (let i=3;i<image.rgba.length;i+=4) if(image.rgba[i]===0) { transparent=true;break; }
  assert.ok(transparent, 'Clean body must already have genuine transparency; never copy/rematte original alpha');
  assert.ok(Array.isArray(policy.cells), 'Clean body needs explicit per-cell hand reviews');
  const keys = new Set();
  for (const review of policy.cells) {
    const key = review.row + '/' + review.column;
    assert.ok(Number.isInteger(review.row) && Number.isInteger(review.column) && !keys.has(key), 'Duplicate/invalid clean-body review cell');
    assert.ok(registration.cells.some(c=>c.row===review.row&&c.column===review.column), 'Unknown clean-body review cell');
    keys.add(key);
  }
  const hand = (grip, rotation, bounds, rect) => {
    assert.ok(Array.isArray(grip)&&grip.length===2&&grip.every(Number.isFinite)&&Number.isFinite(rotation), 'Invalid reviewed palm/angle');
    assert.ok(Array.isArray(bounds)&&bounds.length===4&&bounds.every(Number.isInteger), 'Reviewed palm needs explicit hand bounds');
    const [x,y,w,h]=bounds,[cx,cy,cw,ch]=rect;
    assert.ok(w>0&&h>0&&x>=cx&&y>=cy&&x+w<=cx+cw&&y+h<=cy+ch, 'Reviewed hand bounds outside source cell');
    assert.ok(grip[0]>=x&&grip[0]<x+w&&grip[1]>=y&&grip[1]<y+h, 'Reviewed grip outside hand bounds');
    const px=Math.floor(grip[0]),py=Math.floor(grip[1]);
    assert.ok(image.rgba[(py*image.width+px)*4+3]>16, 'Reviewed grip is on transparent background, not the new hand');
  };
  const cells = registration.cells.map(original => {
    const [cx,cy,cw,ch]=original.sourceRect;
    let painted=false;
    for(let y=cy;y<cy+ch&&!painted;y++)for(let x=cx;x<cx+cw;x++)if(image.rgba[(y*image.width+x)*4+3]>16){painted=true;break;}
    assert.ok(painted,'Clean body source cell is empty');
    const review=policy.cells.find(r=>r.row===original.row&&r.column===original.column);
    assert.ok(review && typeof review.review==='string' && review.review.length>10, 'Missing fresh human hand review');
    assert.ok(['retain','override','hidden'].includes(review.action), 'Invalid human hand review action');
    assert.ok(Array.isArray(review.secondary), 'Secondary hands must be explicitly reviewed or hidden with []');
    const cell=structuredClone(original);
    delete cell.gripCandidates;
    if(review.action==='hidden') {
      assert.equal(review.secondary.length,0,'Hidden held hand cannot supply a substitute offhand');
      delete cell.grip;delete cell.rotation;cell.hidden=true;cell.valid=true;
    } else {
      if(review.action==='retain')assert.ok(original.valid&&!original.hidden,'Cannot retain an unregistered/hidden original palm');
      const grip=review.action==='retain'?original.grip:review.grip;
      const rotation=review.action==='retain'?original.rotation:review.rotation;
      hand(grip,rotation,review.handBounds,original.sourceRect);
      cell.grip=grip.slice();cell.rotation=rotation;cell.hidden=false;cell.valid=true;
      if(review.behind!==undefined) { assert.equal(typeof review.behind,'boolean','Invalid reviewed depth');cell.behind=review.behind; }
      // Secondary evidence must come from a genuinely authored ORIGINAL palm,
      // not invented pixel weights. A new reviewed coordinate/angle is allowed.
      const used=new Set();
      cell.gripCandidates=review.secondary.map(secondary=>{
        assert.ok(Number.isInteger(secondary.originalCandidate)&&!used.has(secondary.originalCandidate),'Invalid/duplicate original secondary evidence');
        used.add(secondary.originalCandidate);
        const evidence=original.gripCandidates?.[secondary.originalCandidate];
        assert.ok(evidence&&original.grip&&Math.hypot(evidence.grip[0]-original.grip[0],evidence.grip[1]-original.grip[1])>=4,'Secondary lacks independent authored original hand');
        const point=secondary.grip??evidence.grip,angle=secondary.rotation??evidence.rotation;
        hand(point,angle,secondary.handBounds,original.sourceRect);
        assert.ok(Math.hypot(point[0]-grip[0],point[1]-grip[1])>=4,'Never duplicate the primary hand');
        return {...structuredClone(evidence),grip:point.slice(),rotation:angle};
      });
    }
    cell.registration='Human-reviewed clean-body hand: '+review.action;
    return cell;
  });
  let png=Buffer.from(body),outputWidth=image.width,outputHeight=image.height;
  if(pad) {
    const padded={width:image.width+pad*2,height:image.height+pad*2,
      rgba:Buffer.alloc((image.width+pad*2)*(image.height+pad*2)*4)};
    for(let y=0;y<image.height;y++)image.rgba.copy(padded.rgba,((y+pad)*padded.width+pad)*4,y*image.width*4,(y+1)*image.width*4);
    png=encodePNG(padded);outputWidth=padded.width;outputHeight=padded.height;
  }
  return { png, cells, rawCells:structuredClone(registration.cells), sourceToPackingOffset:[pad,pad],
    outputWidth,outputHeight,
    bodyReplacement:{sourceHash:policy.sourceHash,parentHash:policy.parentHash,actualbodyHash:policy.actualbodyHash,
      geometryHash:policy.geometryHash,padding:pad,review:policy.review,bodyImage:policy.bodyImage,parentImage:policy.parentImage} };
}

/** Pure alpha-removal mask. ORIGINAL bright marker pixels are the only seeds;
 * shaded fringe never becomes another seed. Radius is Euclidean source pixels,
 * clipped to optional cleanup domains (the whole raster by default), never
 * inferred from tight body/packing crops. No RGB/geometry/source data mutation.
 * Self-contained so exactly this implementation can run in the canvas page. */
export function gripCleanupMask(p, width, height, sourceRects = [[0, 0, width, height]]) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || p.length !== width * height * 4)
    throw Error('Invalid source raster for marker cleanup');
  const radius = 3, mask = new Uint8Array(width * height), core = new Uint8Array(width * height), groups = [];
  // Keep the registration detector's original STRICT predicates unchanged.
  const cyan = i => p[i + 3] > 16 && p[i] < 120 && p[i + 1] > 180 && p[i + 2] > 180
    && p[i + 1] > p[i] * 1.4 && p[i + 2] > p[i] * 1.4 && p[i + 1] > p[i + 2] * .7;
  const magenta = i => p[i + 3] > 16 && p[i] > 190 && p[i + 1] < 100 && p[i + 2] > 170;
  const color = i => {
    const r = p[i], g = p[i + 1], b = p[i + 2], max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    const hue = d === 0 ? NaN : ((max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
    return { hue, saturation: max ? d / max : 0, brightness: max };
  };
  for (const rect of sourceRects) {
    if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isInteger) || rect[2] < 1 || rect[3] < 1)
      throw Error('Invalid actual source-cell cleanup rectangle');
    const x0 = Math.max(0, rect[0]), y0 = Math.max(0, rect[1]), x1 = Math.min(width, rect[0] + rect[2]), y1 = Math.min(height, rect[1] + rect[3]);
    const seeds = [];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const at = y * width + x, i = at * 4, kind = cyan(i) ? 1 : magenta(i) ? 2 : 0;
      if (kind) { core[at] = kind; mask[at] = kind; seeds.push({ x, y, kind, ...color(i) }); }
    }
    groups.push({ x0, y0, x1, y1, seeds });
  }
  // Complete the original-seed scan BEFORE examining neighbors. No mask pixel
  // or dark fringe can cause chained dilation or cross an explicit domain.
  for (const { x0, y0, x1, y1, seeds } of groups) for (const seed of seeds)
    for (let dy = -radius; dy <= radius; dy++) for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > radius * radius) continue;
      const x = seed.x + dx, y = seed.y + dy;
      if (x < x0 || x >= x1 || y < y0 || y >= y1) continue;
      const at = y * width + x, i = at * 4;
      if (core[at] || mask[at] || p[i + 3] === 0) continue;
      const candidate = color(i), diff = Math.abs(candidate.hue - seed.hue);
      // Restrict shaded/antialiased pixels to saturated marker hue, not nearby
      // blue/purple material, skin, black/neutral shading or brighter paint.
      const markerHue = seed.kind === 1 ? Math.abs(candidate.hue - 180) <= 20 : Math.abs(candidate.hue - 300) <= 14;
      if (markerHue && Math.min(diff, 360 - diff) <= 12 && candidate.saturation >= .55
        && candidate.brightness <= seed.brightness) mask[at] = seed.kind;
    }
  const counts = { radius, cyanCore: 0, magentaCore: 0, cyanFringe: 0, magentaFringe: 0, removed: 0 };
  for (let at = 0; at < mask.length; at++) if (mask[at]) {
    counts.removed++;
    if (core[at]) counts[core[at] === 1 ? 'cyanCore' : 'magentaCore']++;
    else counts[mask[at] === 1 ? 'cyanFringe' : 'magentaFringe']++;
  }
  return { mask, counts };
}

export function gripCleanupSelfTest() {
  const width = 16, height = 12, pixels = new Uint8Array(width * height * 4);
  const put = (x, y, rgba) => pixels.set(rgba, (y * width + x) * 4);
  put(4, 4, [0, 240, 240, 255]); put(11, 4, [240, 0, 240, 255]);
  for (const [x, y, rgba] of [[5,4,[6,80,80,255]],[6,4,[2,32,32,96]],[7,4,[0,15,15,8]],
    [10,4,[80,6,80,255]],[9,4,[32,2,32,96]],[8,4,[15,0,15,8]]]) put(x,y,rgba);
  const protectedPixels = [[4,5,[20,45,95,255]], [11,5,[60,20,90,255]], [4,3,[173,112,76,255]],
    [11,3,[224,179,142,255]], [4,6,[24,24,24,255]], [11,6,[0,0,0,255]],
    [4,8,[4,65,65,255]], [11,8,[65,4,65,255]]];
  for (const [x,y,rgba] of protectedPixels) put(x,y,rgba);
  const original = pixels.slice(), { mask, counts } = gripCleanupMask(pixels,width,height);
  assert.deepEqual(counts,{radius:3,cyanCore:1,magentaCore:1,cyanFringe:3,magentaFringe:3,removed:8});
  assert.deepEqual(pixels,original,'Mask builder must not modify original source RGBA');
  for (const [x,y] of protectedPixels) assert.equal(mask[y*width+x],0,'Protected clothing/skin/face/shading/far fringe');
  const cleaned = pixels.slice();for(let at=0;at<mask.length;at++)if(mask[at])cleaned[at*4+3]=0;
  for(let i=0;i<pixels.length;i++)if(i%4!==3 || !mask[Math.floor(i/4)])assert.equal(cleaned[i],pixels[i]);
  return counts;
}

async function main(args) {
if(args.includes('--self-test')) { console.log(JSON.stringify({selfTest:'passed',...gripCleanupSelfTest(),bitmapWrites:0}));return; }
const input=args[0];
assert.ok(input, 'node scripts/extract-sprite-grips.mjs <AI-body.png> [columns=12] [rows=8]');
const columns=Number(args[1]??12),rows=Number(args[2]??8);
const hideUnregisteredReactions=args.includes('--hide-unregistered-reactions');
const source=readFileSync(input),hash=b=>createHash('sha256').update(b).digest('hex');
const cleanBodyAt=args.indexOf('--clean-body-policy');
const cleanBodyPolicy=cleanBodyAt<0?null:JSON.parse(readFileSync(args[cleanBodyAt+1],'utf8').replace(/^\uFEFF/,''));
let cleanBodyBytes,parentBytes;
if(cleanBodyPolicy) {
  assert.equal(cleanBodyPolicy.approved,true,'Clean body needs human approval');
  cleanBodyBytes=readFileSync(cleanBodyPolicy.bodyImage);parentBytes=readFileSync(cleanBodyPolicy.parentImage);
  assert.equal(cleanBodyPolicy.sourceHash,hash(source),'Clean-body sourceHash mismatch');
  assert.equal(cleanBodyPolicy.parentHash,hash(parentBytes),'Clean-body parentHash mismatch');
  assert.equal(cleanBodyPolicy.actualbodyHash,hash(cleanBodyBytes),'Clean-body actualbodyHash mismatch');
}
const overrideAt=args.indexOf('--overrides');
const overrides=overrideAt<0?null:JSON.parse(readFileSync(args[overrideAt+1],'utf8'));
const layoutAt=args.indexOf('--layout'),jobAt=args.indexOf('--job');
const layout=layoutAt<0?null:JSON.parse(readFileSync(args[layoutAt+1],'utf8').replace(/^\uFEFF/,''));
const layoutImage=layout?.images?.find(r=>r.id===args[jobAt+1]);
const layoutCells=layoutImage?.sources?.[0]?.cells ?? layout?.cells;
const rects=layoutCells?.map(c=>({row:c.row,column:c.column,rect:c.gridRect??c.sourceRect,selected:c.selected!==false&&!c.excluded}));
const sourceMap=layoutImage?.layout?.sourceColumnMap;
const hiddenColumns=(Array.isArray(sourceMap)?sourceMap:sourceMap?.value)?.slice(9)??[9,10,11];
const layoutSize=layoutImage?[layoutImage.sourceWidth,layoutImage.sourceHeight]:null;
if(layout)assert.ok(rects?.length===columns*rows,'Actual source layout must cover every authored row/column');
if(overrides) {
  assert.equal(overrides.sourceSha256,hash(source),'Manual registrations belong to a different source image');
  assert.ok(typeof overrides.review==='string'&&overrides.review.length>20,'Manual registrations require a human review note');
  for(const a of overrides.cells) {
    assert.ok(Number.isInteger(a.row)&&a.row>=0&&a.row<rows&&Number.isInteger(a.column)&&a.column>=0&&a.column<columns);
    assert.ok(a.hidden===true||(a.grip?.length===2&&a.grip.every(Number.isFinite)&&Number.isFinite(a.rotation)));
  }
}
const browser=await chromium.launch({channel:'msedge'});
try {
  const page=await browser.newPage();
  await page.addScriptTag({content:'globalThis.gripCleanupMask='+gripCleanupMask.toString()+';'});
  const result=await page.evaluate(async ({source,columns,rows,overrides,hideUnregisteredReactions,rects,hiddenColumns,layoutSize})=>{
    const image=new Image();image.src='data:image/png;base64,'+source;await image.decode();
    const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
    const pad=layoutSize?(layoutSize[0]-c.width)/2:0;
    if(pad && !(pad===2&&layoutSize[1]-c.height===4))throw Error('Unsupported source/layout coordinate transform');
    const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);
    const data=ctx.getImageData(0,0,c.width,c.height),p=data.data;
    // Deliberately exclude ordinary dark-blue sleeves/cuffs. A permissive
    // blue hue test can average a real hand dot with painted clothing pixels.
    const cyan=(i,loose=false)=>p[i+3]>16&&p[i]<(loose?150:120)&&p[i+1]>(loose?160:180)&&p[i+2]>180&&p[i+1]>p[i]*1.4&&p[i+2]>p[i]*1.4&&p[i+1]>p[i+2]*.7;
    const magenta=(i,loose=false)=>p[i+3]>16&&p[i]>(loose?150:190)&&p[i+1]<(loose?140:100)&&p[i+2]>(loose?140:170);
    const cells=[],missing=[];let removed=0;
    for(let row=0;row<rows;row++)for(let column=0;column<columns;column++) {
      const layoutRect=rects?.find(r=>r.row===row&&r.column===column)?.rect;
      const rect=layoutRect?[layoutRect[0]-pad,layoutRect[1]-pad,layoutRect[2],layoutRect[3]]:null;
      const x0=Math.max(0,rect?.[0]??Math.round(column*c.width/columns)),x1=Math.min(c.width,rect?rect[0]+rect[2]:Math.round((column+1)*c.width/columns));
      const y0=Math.max(0,rect?.[1]??Math.round(row*c.height/rows)),y1=Math.min(c.height,rect?rect[1]+rect[3]:Math.round((row+1)*c.height/rows));
      if(rects?.find(r=>r.row===row&&r.column===column)?.selected===false){cells.push({row,column,valid:true,hidden:true,registration:'Unselected authored source cell; no runtime hand required',sourceRect:[x0,y0,x1-x0,y1-y0]});continue;}
      let sx=0,sy=0,sw=0,mx=0,my=0,mw=0,cyanPixels=0,magentaPixels=0;
      const dots=[],batons=[];
      for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++) {
        const i=(y*c.width+x)*4,w=p[i+3]/255;
        if(cyan(i)){sx+=x*w;sy+=y*w;sw+=w;cyanPixels++;dots.push([x,y,w]);}
        if(magenta(i)){mx+=x*w;my+=y*w;mw+=w;magentaPixels++;batons.push([x,y,w]);}
      }
      // Several AI poses mark both hands. Never average two palms into a
      // floating "grip" between them. Pair connected dots with their nearest
      // separate direction baton and keep the secondary authored hand too.
      const components=points=>{
        const remaining=new Map(points.map(v=>[v[1]*c.width+v[0],v])),out=[];
        while(remaining.size){const [key,first]=remaining.entries().next().value;remaining.delete(key);const queue=[first];
          for(let n=0;n<queue.length;n++){const [x,y]=queue[n];for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const at=(y+dy)*c.width+x+dx,q=remaining.get(at);if(q){remaining.delete(at);queue.push(q);}}}
          const weight=queue.reduce((n,v)=>n+v[2],0);if(weight>.25)out.push({points:queue,weight,x:queue.reduce((n,v)=>n+v[0]*v[2],0)/weight,y:queue.reduce((n,v)=>n+v[1]*v[2],0)/weight});
        }return out;
      };
      const dotGroups=components(dots),batonGroups=components(batons),candidates=[];
      for(const dot of dotGroups){
        const nearby=batonGroups.map(baton=>({baton,distance:Math.min(...baton.points.map(v=>(v[0]-dot.x)**2+(v[1]-dot.y)**2))})).sort((a,b)=>a.distance-b.distance);
        const pair=nearby[0];if(!pair)continue;
        candidates.push({grip:[dot.x,dot.y],rotation:Math.atan2(pair.baton.y-dot.y,pair.baton.x-dot.x),distance:Math.sqrt(pair.distance),weight:dot.weight,batonWeight:pair.baton.weight});
      }
      candidates.sort((a,b)=>a.distance-b.distance||b.batonWeight-a.batonWeight||b.weight-a.weight);
      const manual=overrides?.cells.find(a=>a.row===row&&a.column===column);
      if(manual) {
        if(manual.hidden===true) cells.push({row,column,valid:true,hidden:true,registration:'human-reviewed intentionally hidden equipment',sourceRect:[x0,y0,x1-x0,y1-y0]});
        else {
          if(!(manual.grip[0]>=x0&&manual.grip[0]<x1&&manual.grip[1]>=y0&&manual.grip[1]<y1)) throw Error(`Manual grip outside R${row}C${column}`);
          cells.push({row,column,valid:true,grip:manual.grip,rotation:manual.rotation,behind:manual.behind??(row>=3&&row<=5),registration:'human-reviewed source hand',sourceRect:[x0,y0,x1-x0,y1-y0]});
        }
        continue;
      }
      if(sw<.25||mw<.25) {
        if(hideUnregisteredReactions&&hiddenColumns.includes(column))cells.push({row,column,valid:true,hidden:true,registration:'Held equipment hidden during hit/falling reaction with no complete source grip marker',sourceRect:[x0,y0,x1-x0,y1-y0]});
        else {missing.push({row,column,cyanPixels,magentaPixels});cells.push({row,column,valid:false,sourceRect:[x0,y0,x1-x0,y1-y0]});}
        continue;
      }
      const primary=candidates[0];
      if(!primary||primary.distance>20){
        if(hideUnregisteredReactions&&hiddenColumns.includes(column))cells.push({row,column,valid:true,hidden:true,registration:'Incomplete/remote marker pair hidden during floor-rest or hit reaction',sourceRect:[x0,y0,x1-x0,y1-y0]});
        else{missing.push({row,column,cyanPixels,magentaPixels,reason:'No nearby separate authored dot/baton pair'});cells.push({row,column,valid:false,sourceRect:[x0,y0,x1-x0,y1-y0]});}
        continue;
      }
      cells.push({row,column,valid:true,grip:primary.grip,rotation:primary.rotation,gripCandidates:candidates,cyanPixels,magentaPixels,registration:'Nearest connected authored palm-dot/direction-baton pair; disconnected palms never averaged',sourceRect:[x0,y0,x1-x0,y1-y0],behind:row>=3&&row<=5});
    }
    // Registration/packing rectangles can exclude authored batons outside the
    // body silhouette. Restore whole-raster STRICT core clearing; fringe still
    // reaches only 3 pixels from original seeds, with unchanged hue limits.
    const cleanup=globalThis.gripCleanupMask(p,c.width,c.height);
    for(let at=0;at<cleanup.mask.length;at++)if(cleanup.mask[at]){p[at*4+3]=0;removed++;}
    ctx.putImageData(data,0,0);
    const preview=document.createElement('canvas');preview.width=1024;preview.height=Math.ceil(missing.length/4)*290;
    const v=preview.getContext('2d');v.fillStyle='#202731';v.fillRect(0,0,preview.width,preview.height);v.imageSmoothingEnabled=false;
    missing.forEach((cell,n)=>{
      const x=(n%4)*256,y=Math.floor(n/4)*290,sx=Math.round(cell.column*c.width/columns),sy=Math.round(cell.row*c.height/rows),sw=Math.round(c.width/columns),sh=Math.round(c.height/rows);
      v.drawImage(image,sx,sy,sw,sh,x,y,256,256);v.strokeStyle='#60708080';v.font='10px sans-serif';v.fillStyle='#e9e9e9';
      for(let k=0;k<=sw;k+=16){v.beginPath();v.moveTo(x+k*256/sw,y);v.lineTo(x+k*256/sw,y+256);v.stroke();v.fillText(String(k),x+k*256/sw+1,y+11);}
      for(let k=0;k<=sh;k+=16){v.beginPath();v.moveTo(x,y+k*256/sh);v.lineTo(x+256,y+k*256/sh);v.stroke();v.fillText(String(k),x+1,y+k*256/sh+11);}
      v.font='12px sans-serif';v.fillText(`R${cell.row} C${cell.column} origin ${sx},${sy}`,x+4,y+273);
    });
    return {png:c.toDataURL('image/png').split(',')[1],preview:missing.length?preview.toDataURL('image/png').split(',')[1]:null,width:c.width,height:c.height,columns,rows,cells,missing,removed,cleanup:cleanup.counts,sourceToPackingOffset:[pad,pad]};
  },{source:source.toString('base64'),columns,rows,overrides,hideUnregisteredReactions,rects,hiddenColumns,layoutSize});
  const folder='art-source/directional-sprites/modular-bodies';mkdirSync(folder,{recursive:true});
  let png=Buffer.from(result.png,'base64');
  if(cleanBodyPolicy) {
    const replacement=reviewedCleanBody(cleanBodyPolicy,{source,parent:parentBytes,body:cleanBodyBytes,registration:result});
    png=replacement.png;const {png:_,...reviewed}=replacement;Object.assign(result,reviewed);
    result.missing=result.cells.filter(c=>!c.valid);
  }
  const asset=folder+'/'+basename(input);writeFileSync(asset,png);
  if(result.preview)writeFileSync(asset.replace(/\.png$/,'-missing-grips.png'),Buffer.from(result.preview,'base64'));
  const {png:_,preview:__,...metadata}=result;
  const report={version:1,source:input,sourceSha256:hash(source),asset,sha256:hash(png),layout:layoutAt<0?null:args[layoutAt+1],overrides:overrideAt<0?null:args[overrideAt+1],review:overrides?.review,method:'Authored cyan grip dot and magenta direction baton; whole-raster alpha-only removal of original STRICT bright cores and hue-constrained shaded fringe within 3 Euclidean source pixels of those original cores, independent of body/packing crops. Missing markers fail the registration gate unless the actual source hand is registered by human review; no synthesized poses/hand positions.',...metadata};
  if(cleanBodyPolicy) {
    Object.assign(report,{sourceHash:cleanBodyPolicy.sourceHash,parentHash:cleanBodyPolicy.parentHash,actualbodyHash:cleanBodyPolicy.actualbodyHash,cleanBodyPolicy:args[cleanBodyAt+1],cleanBodyPolicyHash:hash(readFileSync(args[cleanBodyAt+1]))});
    report.method='ORIGINAL marker registration preserved in rawCells; final hands explicitly reviewed against a hash-guarded clean-body replacement. Clean-body RGBA copied losslessly with the existing selected-layout sourceToPackingOffset (0px normally, 2px only for an already-padded recipe); no additional border, color cleanup, recoloring or inferred hands on the replacement.';
  }
  writeFileSync(asset.replace(/\.png$/,'.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({asset,width:report.width,height:report.height,registered:report.cells.filter(c=>c.valid).length,required:columns*rows,missing:report.missing,removed:report.removed,cleanup:report.cleanup}));
  if(report.missing.length)process.exitCode=1;
} finally {await browser.close();}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main(process.argv.slice(2));
