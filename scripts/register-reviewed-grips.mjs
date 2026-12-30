// Human-reviewed source-pixel registrations. No artwork is painted or moved.
// Coordinates refer to the actual rectangles shown in the missing-grip gallery.
// A null entry means the HELD palm is occluded by the torso/cape, not that the
// other visible, empty hand should receive a floating substitute weapon.
import {readFileSync,writeFileSync} from 'node:fs';
const base='art-source/directional-sprites';
const missing=JSON.parse(readFileSync('screenshots/directional-review/modular-grips/missing.json','utf8'));
const reviewed=[
 ['amara',2,0,null],['amara',2,3,null],['bard',4,8,[34,50,3.02]],
 ['bead_thrower',3,2,null],['bead_thrower',3,3,[36,26,-.91]],['bead_thrower',7,3,[86,20,-.91]],
 ['borrowed_courier',0,7,[18,18,-2.8]],['borrowed_courier',3,1,[61,29,-.4]],
 ['edmund',3,2,null],['edmund',4,8,[87,37,.12]],
 ['hooded_servant',3,2,null],['hooded_servant',3,4,[32,48,3.1]],
 ['hooded_servant',4,2,null],['hooded_servant',4,8,null],
 ['hook_blade',0,1,[78,73,1.5]],['hook_blade',3,2,null],['kayfa',4,2,[14,36,-2.6]],
 ['masked_eight',0,0,[43,54,1.3]],['masked_eight',0,5,[43,55,1.1]],['masked_eight',0,6,[43,44,-.7]],
 ['masked_eight',3,2,null],['masked_eight',4,2,[89,41,.25]],
 ['masked_eight_boar',3,2,[7,62,2.85]],['masked_eight_boar',4,8,[64,42,-.7]],
 ['masked_eight_bull',0,6,[84,56,-.2]],['masked_eight_bull',3,2,null],['masked_eight_bull',3,5,null],
 ['masked_eight_hare',3,2,null],['masked_eight_hare',3,4,null],['masked_eight_hare',3,5,null],
 ['masked_eight_owl',3,2,null],['masked_eight_ram',3,2,null],
 ['masked_eight_raven',3,2,null],['masked_eight_raven',3,5,null],['masked_eight_serpent',3,2,[84,44,-.4]],
 ['natalie',3,1,[81,47,-.15]],['natalie',3,2,[85,42,0]],['natalie',3,4,[85,42,0]],
 ['natalie',4,1,[84,45,-.12]],['natalie',4,2,[85,44,.16]],['natalie',4,4,[84,42,-.1]],
 ['natalie',4,5,[84,44,.18]],['natalie',4,8,[88,45,-.03]],
 ['orc_brute',3,2,null],['orc_brute',3,5,null],['orc_brute',4,2,null],
 ['orc_shieldbearer',3,5,[85,28,-.1]],['orc_spearman',0,5,[65,59,.5]],
 ['orc_spearman',1,8,[43,42,2.6]],['orc_spearman',4,7,[86,22,-1.57]],['orc_spearman',5,2,[90,54,.8]],
 ['shadow_binder',3,2,null],['shadow_binder',3,5,null],['walter',3,5,null],
 ['wayward',3,5,[85,30,-.35]],['wayward',7,1,[56,57,-.3]],['wayward',7,2,[57,57,.3]],
];
if(missing.length!==reviewed.length)throw Error('Review gallery changed; re-inspect before registration');
const groups=new Map();
for(const [id,row,column,point] of reviewed){
 const cell=missing.find(m=>m.id===id&&m.row===row&&m.column===column);
 if(!cell)throw Error('Review address changed: '+id+'/'+row+'/'+column);
 const existing=groups.get(id)??{sourceSha256:cell.sourceSha256,
  review:'Main personally inspected all five native source-pixel missing-grip galleries on 2026-10-09. Visible palms and the actual direction batons were registered in their own source pixels; rear held hands completely hidden by torsos/capes are explicitly occluded rather than replaced by the visible empty hand. No body drawing, pose synthesis, mirroring or rescaling.',cells:[]};
 if(existing.sourceSha256!==cell.sourceSha256)throw Error('Identity source mismatch');
 const [x,y,w,h]=cell.sourceRect;
 if(point&&(point[0]<0||point[0]>=w||point[1]<0||point[1]>=h))throw Error('Outside reviewed source palm');
 existing.cells.push(point?{row,column,grip:[x+point[0],y+point[1]],rotation:point[2],behind:row>=3&&row<=5}:{row,column,hidden:true});
 groups.set(id,existing);
}
for(const [id,registration] of groups)writeFileSync(base+'/'+id+'-grip-overrides.json',JSON.stringify(registration,null,2)+'\n');
console.log(JSON.stringify({characters:groups.size,cells:reviewed.length,visible:reviewed.filter(r=>r[3]).length,occluded:reviewed.filter(r=>!r[3]).length}));
