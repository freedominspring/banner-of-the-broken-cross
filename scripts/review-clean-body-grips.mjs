// Read-only fresh-palm review. Writes ONLY ignored diagnostic PNGs/worksheets.
// Usage: --id christian [--parent exact-immediate-parent.png] [--proposal review.json] [--all-poses]
// --overview-only --proposal review.json: two compact 48-pose anchor pages.
// Or: --all [--exclude wayward]. No watching, registration or runtime mutation.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,readdirSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,relative} from 'node:path';
import {chromium} from 'playwright';
import {decodePNG} from './pack-modular-weapons.mjs';
import {cleanBodyReviewDraft,proposeCleanPalm} from './extract-sprite-grips.mjs';

const args=process.argv.slice(2),arg=name=>{const i=args.indexOf(name);return i<0?undefined:args[i+1];};
const id=arg('--id'),all=args.includes('--all'),exclude=new Set((arg('--exclude')??'').split(',').filter(Boolean));
assert.ok(Boolean(id)!==all,'Choose exactly --id <character> or --all');
assert.ok(!all || !arg('--parent'),'An immediate parent belongs to one candidate; use --id');
assert.ok(!all || !arg('--proposal'),'A palm proposal belongs to one candidate; use --id');
assert.ok(!args.includes('--propose') || id,'Generate bounded hand proposals with --id only');
assert.ok(!args.includes('--overview-only') || arg('--proposal'),'Compact overview needs an explicit current proposal');
const base='art-source/directional-sprites',read=p=>JSON.parse(readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const receipts=read(base+'/generated-files.json'),folder=base+'/hand-repaired';
const artwork=existsSync(base+'/clean-hand-artwork.json')?read(base+'/clean-hand-artwork.json'):null;
const files=readdirSync(folder).filter(f=>f.endsWith('-clean-hands-v0170.png')
  && (!id||f===id+'-clean-hands-v0170.png') && !exclude.has(f.split('-clean-hands-')[0]));
assert.ok(files.length,'No copied clean-body candidates match');
const browser=await chromium.launch({channel:'msedge',headless:true});
try {
  const page=await browser.newPage();
  for(const file of files) {
    const character=file.split('-clean-hands-')[0],receipt=receipts.files.find(r=>r.id===character+'-combat'&&r.selected);
    assert.ok(receipt?.gripRegistration,character+': missing ORIGINAL grip registration');
    const registration=read(receipt.gripRegistration),source=readFileSync(registration.source),bodyImage=folder+'/'+file,body=readFileSync(bodyImage);
    const provenance=artwork?.records.filter(r=>r.character===character&&r.selected!==false)??[];
    assert.ok(provenance.length<=1,'Ambiguous selected clean-body provenance: '+character);
    const record=provenance[0];
    if(record)assert.equal(record.bodyImage,bodyImage,'Artwork provenance names a different candidate');
    const parentImage=arg('--parent')??record?.parentImage,parent=parentImage?readFileSync(parentImage):undefined;
    const draft=cleanBodyReviewDraft({source,parent,body,registration,bodyImage,parentImage});
    let proposal=arg('--proposal')?read(arg('--proposal')):undefined;
    if(proposal)for(const field of ['sourceHash','actualbodyHash','geometryHash','padding'])assert.equal(proposal[field],draft[field],'Stale proposal '+field);
    if(proposal&&parent)assert.equal(proposal.parentHash,draft.parentHash,'Stale proposal parentHash');
    const out='screenshots/directional-review/clean-body-grips/'+character+'-'+draft.actualbodyHash.slice(0,12)+'-'+draft.geometryHash.slice(0,8);
    mkdirSync(out,{recursive:true});
    const policyPath=out+'/review-policy.json';
    if(!existsSync(policyPath))writeFileSync(policyPath,JSON.stringify(draft,null,2)+'\n');
    const image=decodePNG(body),hist=Array(256).fill(0);
    for(let i=3;i<image.rgba.length;i+=4)hist[image.rgba[i]]++;
    if(args.includes('--propose')) {
      assert.ok(!proposal,'Choose --propose or --proposal, not both');
      const palette=character==='kayfa'?'blue':'warm';
      const cells=registration.cells.map(c=>{
        const flags=[],primary=c.hidden?null:proposeCleanPalm(image,c.grip,c.sourceRect,palette);
        const review={row:c.row,column:c.column,action:c.hidden?'hidden':primary?'override':'pending',secondary:[],
          review:'UNAPPROVED proposal: bounded local hand candidate, original intended pose axis. Main visual hand/angle/depth approval required.'};
        if(c.hidden)flags.push('confirm-original-held-hand-occlusion');
        else if(!primary)flags.push('no-painted-palm-candidate-within-14px');
        else Object.assign(review,{grip:primary.grip,handBounds:primary.handBounds,rotation:c.rotation,
          behind:c.behind??(c.row>=3&&c.row<=5),proposalMethod:primary.method,proposalShift:primary.shift});
        if(primary)flags.push(...primary.flags);
        const size=Math.min(c.sourceRect[2],c.sourceRect[3]);
        const independent=(c.gripCandidates??[]).map((p,index)=>({...p,index})).filter(p=>!c.hidden&&p.weight>=2&&p.batonWeight>=3
          &&p.distance<=size*.3&&Math.hypot(p.grip[0]-c.grip[0],p.grip[1]-c.grip[1])>=Math.max(4,size*.1)
          &&Math.abs(Math.atan2(Math.sin(p.rotation-c.rotation),Math.cos(p.rotation-c.rotation)))>=.35);
        if(independent.length>1)flags.push('ambiguous-original-secondary-evidence');
        if(primary&&independent.length===1) {
          const evidence=independent[0],secondary=proposeCleanPalm(image,evidence.grip,c.sourceRect,character==='walter'?'purple':palette);
          if(!secondary)flags.push('secondary-palm-not-visible-in-local-palette');
          else if(Math.hypot(primary.grip[0]-secondary.grip[0],primary.grip[1]-secondary.grip[1])<Math.max(4,size*.1))flags.push('secondary-not-independent-after-repair');
          else { review.secondary.push({originalCandidate:evidence.index,grip:secondary.grip,handBounds:secondary.handBounds,rotation:evidence.rotation,
            proposalMethod:secondary.method,proposalShift:secondary.shift});flags.push(...secondary.flags.map(f=>'secondary-'+f),'confirm-independent-secondary-hand'); }
        }
        return {...review,proposalFlags:flags};
      });
      proposal={...draft,cells,proposalOnly:true,review:'UNAPPROVED bounded local hand proposals. Colour candidates and original pose axes need human anatomical/attachment approval.',
        proposalMethod:'Euclidean <=14 original-source pixels, alpha>=96, reviewed hero palette; nearest patch centroid <=3px; local bounds <=5px. No source-pixel mutation or whole-body scan.',
        rotationMethod:'Original authored action axis retained as a tentative pose direction, not inferred from RGB. Review against repaired pose/weapon fit.',
        secondaryMethod:'Only unique independent original palm+baton evidence; new candidate must remain separated. No primary duplication.',
        needsParentProvenance:!draft.parentHash};
      writeFileSync(out+'/agent-proposal.json',JSON.stringify(proposal,null,2)+'\n');
      writeFileSync(out+'/flagged-shifts.json',JSON.stringify(cells.filter(c=>c.proposalFlags.length||c.proposalShift>4),null,2)+'\n');
    }
    const pages=[];
    const groups=args.includes('--overview-only')?[0,4].map(start=>({name:'anchor-overview-'+(start===0?'S-NW':'N-SE'),compact:true,
      cells:registration.cells.filter(c=>c.row>=start&&c.row<start+4).sort((a,b)=>a.row-b.row||a.column-b.column)})):
      [0,4].map(start=>({name:'contacts-'+(start===0?'S-NW':'N-SE'),
      cells:registration.cells.filter(c=>c.row>=start&&c.row<start+4&&[1,4,7].includes(c.column))}));
    const flagged=proposal?.cells.filter(c=>c.action==='pending'||c.proposalShift>8||c.proposalFlags?.some(f=>
      !['confirm-original-held-hand-occlusion','confirm-independent-secondary-hand'].includes(f)))??[];
    if(!args.includes('--overview-only'))for(let i=0;i<flagged.length;i+=12)groups.push({name:'flagged-shifts-'+(1+i/12),
      cells:flagged.slice(i,i+12).map(c=>registration.cells.find(g=>g.row===c.row&&g.column===c.column))});
    if(!args.includes('--overview-only')&&args.includes('--all-poses'))for(let row=0;row<registration.rows;row++)groups.push({name:'all-poses-'+row,
      cells:registration.cells.filter(c=>c.row===row)});
    for(const group of groups) {
      const png=await page.evaluate(async({character,original,clean,cells,hash,proposed,compact,recordedReviews,approvalPending,approved})=>{
        const load=async src=>{const image=new Image();image.src=src;await image.decode();return image;};
        const [raw,body]=await Promise.all([load(original),load(clean)]);
        if(compact) {
          const canvas=document.createElement('canvas');canvas.width=2160;canvas.height=88+Math.ceil(cells.length/12)*238;
          const ctx=canvas.getContext('2d');ctx.fillStyle='#292929';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=false;
          ctx.fillStyle='white';ctx.font='20px sans-serif';ctx.fillText(character+' / '+hash+' / '+cells.length+' repaired poses / '+recordedReviews+'/96 anchor reviews recorded / '+
            (approved?'APPROVED POLICY, NOT INTEGRATED':'OVERALL APPROVAL PENDING'),12,27);
          ctx.font='14px sans-serif';ctx.fillText('Green P = primary; blue S = independent offhand; line = tentative authored axis. Coordinates are ORIGINAL pixels, before selected-layout padding.',12,50);
          ctx.fillText('Flags: L shift>8px; B broad colour; T tiny patch; M missing palm; O offhand unresolved; I offhand review; H hidden; G approval gate. Orange = review flag.',12,72);
          const codes=flags=>[...new Set((flags??[]).map(f=>f.includes('large-hand-shift')?'L':f.includes('broad-colour')?'B':
            f.includes('small-visible')?'T':f.includes('no-painted-palm')?'M':f.includes('secondary-palm-not-visible')||f.includes('ambiguous')||f.includes('secondary-not-independent')?'O':
            f==='confirm-independent-secondary-hand'?'I':f==='confirm-original-held-hand-occlusion'?'H':'!'))].join(' ');
          for(let i=0;i<cells.length;i++) {
            const c=cells[i],fresh=proposed?.find(p=>p.row===c.row&&p.column===c.column),x=i%12*180,y=88+Math.floor(i/12)*238;
            const gated=approvalPending?.some(g=>g.row===c.row&&g.column===c.column),flags=[codes(fresh?.proposalFlags),...(gated?['G']:[])].filter(Boolean).join(' '),
              missing=fresh?.action==='pending',hidden=fresh?.action==='hidden',
              needsReview=gated||missing||fresh?.proposalShift>8||fresh?.proposalFlags?.some(f=>f!=='confirm-original-held-hand-occlusion');
            ctx.strokeStyle=missing?'#ff7777':needsReview?'#ffbd66':'#777';ctx.lineWidth=needsReview?2:1;ctx.strokeRect(x+1,y+1,178,236);
            ctx.fillStyle='white';ctx.font='14px monospace';ctx.fillText('R'+c.row+' C'+c.column+' '+['S','SW','W','NW','N','NE','E','SE'][c.row],x+7,y+19);
            const [cx,cy,cw,ch]=c.sourceRect,scale=Math.min(154/cw,151/ch),dx=x+13+(154-cw*scale)/2,dy=y+27+(151-ch*scale)/2;
            ctx.drawImage(body,...c.sourceRect,dx,dy,cw*scale,ch*scale);
            const anchor=(hand,color,label)=>{
              const px=dx+(hand.grip[0]-cx)*scale,py=dy+(hand.grip[1]-cy)*scale;
              ctx.strokeStyle=color;ctx.lineWidth=1.3;ctx.beginPath();ctx.arc(px,py,3.5,0,Math.PI*2);ctx.moveTo(px,py);ctx.lineTo(px+13*Math.cos(hand.rotation),py+13*Math.sin(hand.rotation));ctx.stroke();
              ctx.fillStyle=color;ctx.font='10px monospace';ctx.fillText(label,px+4,py-3);
            };
            if(!hidden&&fresh?.grip)anchor(fresh,'#53ff8b','P');
            for(const s of fresh?.secondary??[])anchor(s,'#88bbff','S');
            if(missing&&c.grip){ctx.strokeStyle='#ffe45c';const px=dx+(c.grip[0]-cx)*scale,py=dy+(c.grip[1]-cy)*scale;ctx.strokeRect(px-3,py-3,6,6);}
            ctx.font='11px monospace';ctx.fillStyle=missing?'#ff9999':hidden?'#ffc87d':'#53ff8b';
            ctx.fillText(hidden?'HELD HAND HIDDEN':missing?'NO PALM PROPOSAL':'P '+fresh.grip.join(',')+' '+Math.round(fresh.rotation*180/Math.PI)+'deg'+(fresh.behind?' B':''),x+7,y+191);
            ctx.fillStyle='#88bbff';if(fresh?.secondary?.length)ctx.fillText('S '+fresh.secondary.map(s=>s.grip.join(',')).join(' / '),x+7,y+207);
            ctx.fillStyle='#ffbd66';ctx.fillText('Flags '+(flags||'-')+(fresh?.proposalShift>4?' d'+fresh.proposalShift.toFixed(1):''),x+7,y+225);
          }
          return canvas.toDataURL('image/png').split(',')[1];
        }
        const canvas=document.createElement('canvas');canvas.width=1440;canvas.height=76+Math.ceil(cells.length/3)*316;
        const ctx=canvas.getContext('2d');ctx.fillStyle='#303030';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingEnabled=false;
        ctx.fillStyle='white';ctx.font='18px sans-serif';ctx.fillText(character+' / '+hash+' / ORIGINAL reference beside NEW hands / NOT APPROVED',10,24);
        ctx.font='13px sans-serif';ctx.fillText('Yellow crosses are OLD coordinates, not retained anchors. Zooms are old-landmark neighborhoods, NOT inferred new hand bounds.',10,45);
        const crop=(image,rect,x,y,w,h)=>{
          const scale=Math.min(w/rect[2],h/rect[3]);
          ctx.drawImage(image,...rect,x+(w-rect[2]*scale)/2,y+(h-rect[3]*scale)/2,rect[2]*scale,rect[3]*scale);
          return {x:x+(w-rect[2]*scale)/2,y:y+(h-rect[3]*scale)/2,scale};
        };
        const cross=(point,rect,draw,color='#ffe45c')=>{
          const x=draw.x+(point[0]-rect[0])*draw.scale,y=draw.y+(point[1]-rect[1])*draw.scale;
          ctx.strokeStyle=color;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x-4,y);ctx.lineTo(x+4,y);ctx.moveTo(x,y-4);ctx.lineTo(x,y+4);ctx.stroke();
        };
        for(let i=0;i<cells.length;i++) {
          const c=cells[i],x=i%3*480,y=64+Math.floor(i/3)*316;
          const fresh=proposed?.find(p=>p.row===c.row&&p.column===c.column);
          ctx.fillStyle='#fff';ctx.font='16px sans-serif';ctx.fillText('R'+c.row+' C'+c.column+' '+['S','SW','W','NW','N','NE','E','SE'][c.row],x+8,y+19);
          ctx.font='12px sans-serif';ctx.fillText('source rect '+c.sourceRect.join(','),x+8,y+37);
          const a=crop(raw,c.sourceRect,x+4,y+50,116,196),b=crop(body,c.sourceRect,x+126,y+50,116,196);
          ctx.fillText('original',x+8,y+263);ctx.fillText('clean candidate',x+128,y+263);
          const points=c.hidden?[]:[c.grip,...(c.gripCandidates??[]).map(g=>g.grip)].filter(Boolean);
          const independent=points.filter((p,n)=>points.findIndex(q=>Math.hypot(p[0]-q[0],p[1]-q[1])<4)===n);
          for(const p of independent){cross(p,c.sourceRect,a);cross(p,c.sourceRect,b);}
          if(fresh?.grip){cross(fresh.grip,c.sourceRect,b,'#53ff8b');
            const fx=b.x+(fresh.grip[0]-c.sourceRect[0])*b.scale,fy=b.y+(fresh.grip[1]-c.sourceRect[1])*b.scale;
            ctx.strokeStyle='#53ff8b';ctx.beginPath();ctx.moveTo(fx,fy);ctx.lineTo(fx+14*Math.cos(fresh.rotation),fy+14*Math.sin(fresh.rotation));ctx.stroke();}
          for(let n=0;n<Math.min(2,independent.length);n++) {
            const p=independent[n],center=n===0&&fresh?.grip?fresh.grip:p,[cx,cy,cw,ch]=c.sourceRect,
              left=Math.max(0,cx,Math.floor(center[0])-20),top=Math.max(0,cy,Math.floor(center[1])-20),
              rect=[left,top,Math.min(40,raw.width-left,cx+cw-left),Math.min(40,raw.height-top,cy+ch-top)];
            const za=crop(raw,rect,x+252,y+50+n*112,108,92),zb=crop(body,rect,x+364,y+50+n*112,108,92);
            cross(p,rect,za);cross(p,rect,zb);ctx.fillText((n?'old secondary':'old primary')+' neighborhood '+rect[0]+','+rect[1],x+252,y+151+n*112);
            const proposedHand=n===0?fresh:fresh?.secondary?.find(s=>c.gripCandidates?.[s.originalCandidate]?.grip?.every((v,k)=>Math.abs(v-p[k])<4));
            if(proposedHand?.grip){cross(proposedHand.grip,rect,zb,'#53ff8b');const [bx,by,bw,bh]=proposedHand.handBounds;
              ctx.strokeStyle='#53ff8b';ctx.strokeRect(zb.x+(bx-rect[0])*zb.scale,zb.y+(by-rect[1])*zb.scale,bw*zb.scale,bh*zb.scale);}
          }
          ctx.fillStyle=c.hidden?'#ffc87d':'#ddd';
          ctx.fillText(c.hidden?'Original HELD palm hidden: fresh review required.':'Old grip '+c.grip?.map(v=>v.toFixed(1)).join(',')+'; fresh review required.',x+8,y+285);
          if(fresh?.grip){ctx.fillStyle='#53ff8b';ctx.fillText('PROPOSED '+fresh.grip.join(',')+'; angle/secondary need main review',x+8,y+304);}
          ctx.strokeStyle='#777';ctx.strokeRect(x,y,478,314);
        }
        return canvas.toDataURL('image/png').split(',')[1];
      },{character,original:'data:image/png;base64,'+source.toString('base64'),clean:'data:image/png;base64,'+body.toString('base64'),
        cells:group.cells,hash:draft.actualbodyHash.slice(0,12),proposed:proposal?.cells,compact:!!group.compact,
        recordedReviews:proposal?.approvedCells??(proposal?.approved?proposal.cells.length:0),approvalPending:proposal?.approvalPending??[],approved:proposal?.approved===true});
      const path=out+'/'+(proposal?'proposed-':'')+group.name+'.png';writeFileSync(path,Buffer.from(png,'base64'));pages.push(path);
    }
    if(args.includes('--overview-only'))writeFileSync(out+'/anchor-overview-flags.json',JSON.stringify({approved:false,
      actualbodyHash:draft.actualbodyHash,geometryHash:draft.geometryHash,padding:draft.padding,
      correctionTarget:arg('--proposal'),coordinateSpace:'Original source pixels; do not add packing padding to these coordinates.',
      reviewedScope:proposal.review,recordedReviews:proposal.approvedCells??(proposal.approved?proposal.cells.length:0),approvalPending:proposal.approvalPending??[],
      cells:proposal.cells.filter(c=>c.proposalFlags?.length||c.proposalShift>4||proposal.approvalPending?.some(g=>g.row===c.row&&g.column===c.column)).map(c=>({row:c.row,column:c.column,
        action:c.action,grip:c.grip,handBounds:c.handBounds,rotation:c.rotation,behind:c.behind,shift:c.proposalShift,
        secondary:c.secondary,flags:c.proposalFlags}))},null,2)+'\n');
    const report={schema:'fresh-clean-body-review-v1',character,approved:false,source:registration.source,registration:receipt.gripRegistration,
      sourceHash:draft.sourceHash,parentHash:draft.parentHash,actualbodyHash:draft.actualbodyHash,geometryHash:draft.geometryHash,
      width:image.width,height:image.height,alphaZero:hist[0],alpha1to8:hist.slice(1,9).reduce((a,b)=>a+b,0),alphaOpaque:hist[255],
      policyPath,proposalPath:proposal?(arg('--proposal')??out+'/agent-proposal.json'):undefined,pages,
      packingPadding:draft.padding,policyApproved:proposal?.approved===true,reviewedCells:proposal?.approvedCells??(proposal?.approved?proposal.cells.length:0),
      pendingCells:draft.cells.length-(proposal?.approvedCells??(proposal?.approved?proposal.cells.length:0)),approvalPending:proposal?.approvalPending??[],runtimeWrites:0,
      originalReferences:registration.cells.map(c=>({row:c.row,column:c.column,sourceRect:c.sourceRect,hidden:!!c.hidden,
        originalGrip:c.grip,originalRotation:c.rotation,originalCandidates:c.gripCandidates}))};
    writeFileSync(out+'/report.json',JSON.stringify(report,null,2)+'\n');
    console.log(JSON.stringify({character,bodyHash:draft.actualbodyHash,pages:pages.length,pendingCells:report.pendingCells,policyApproved:report.policyApproved,
      parentPending:!draft.parentHash,report:relative(process.cwd(),resolve(out+'/report.json')).replaceAll('\\','/')}));
  }
} finally { await browser.close(); }
