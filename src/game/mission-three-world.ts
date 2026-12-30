import { Grid } from '../engine/grid';
import type { MeshBuilder } from '../engine/render/mesh';
import type { Arena, Mat, Prop, Zone } from './map';

type Rect = [number, number, number, number];
type Plan = { name: string; bounds: Rect; spawn: [number, number]; floor: Mat; color: [number, number, number]; areas: [string, Rect][]; landmarks: [string, number, number][] };
export const MISSION_THREE_PLANS = {
  'm3-ship-upper': { name: 'Storm Ship · Upper Deck', bounds: [-28,-54,28,60], spawn: [0,-38], floor: 2, color: [.3,.36,.45], areas: [['Stern and self-steering helm',[-22,-47,22,-16]],['Masts and service walks',[-22,-16,22,22]],['Forward hatch and bow',[-22,22,22,53]]], landmarks: [['Self-steering wheel',0,-28],['Mast fastening',-10,0],['Lower hatch',8,18],['Ship-wrecked Soul’s bow',0,44]] },
  'm3-ship-lower': { name: 'Storm Ship · Lower Deck', bounds: [-28,-50,28,52], spawn: [0,-38], floor: 2, color: [.33,.29,.24], areas: [['Aft ladder and cabin row',[-22,-43,22,4]],['Service grating and bilge',[-22,4,22,45]]], landmarks: [['Silent cabins',-14,-3],['Bilge wheel',14,20],['Hold stair',0,40]] },
  'm3-ship-hold': { name: 'Storm Ship · Cargo Hold', bounds: [-28,-42,28,42], spawn: [0,-30], floor: 2, color: [.28,.25,.22], areas: [['Lower cargo aisles',[-22,-35,22,35]]], landmarks: [['Return stair',0,-30],['Cargo crosswalk',0,15],['Chart locker',-14,24],['Cargo locker',14,24]] },
  'm3-research-quarter': { name: 'New York · Research Quarter', bounds: [-88,-104,88,104], spawn: [0,-84], floor: 13, color: [.38,.4,.41], areas: [['Workers’ road',[-78,-95,78,-48]],['Service roofs and sorting yard',[-78,-48,78,16]],['Storage loft and drainage archive',[-78,16,78,60]],['Factory approach',[-78,60,78,95]]], landmarks: [['Lothen shelter',-24,-62],['Banned-map loft',-58,28],['Drainage diary',52,38],['Record office approach',0,82]] },
  'm3-factory': { name: 'New York · Pulp Factory Records', bounds: [-88,-104,88,104], spawn: [0,-84], floor: 12, color: [.4,.41,.38], areas: [['Drain entrance and loading lanes',[-78,-95,78,-40]],['Service roofs and occupied drains',[-78,-40,78,20]],['Report stores',[-78,20,78,60]],['Factory office and service exit',[-78,60,78,95]]], landmarks: [['Blue-lit drain shelter',-32,-62],['Service roof',-55,3],['Occupied drain',51,-25],['Ontario cabinet',-43,38],['Overseas records',44,48],['Sorting office',-30,70],['Factory ledger',0,77],['Service exit',55,78]] },
  'm3-research-room': { name: 'Natalie’s Cot · Months of Research', bounds: [-24,-24,24,24], spawn: [0,-9], floor: 2, color: [.36,.32,.27], areas: [['Cot and unsorted records',[-18,-17,18,17]]], landmarks: [['Bundled reports',-8,5],['Window approach',16,8]] },
  'm3-basement': { name: 'New York · Reading and Context', bounds: [-46,-40,46,48], spawn: [0,-26], floor: 12, color: [.43,.42,.35], areas: [['Stair landing',[-14,-32,14,-10]],['Boilers, stores and reading circle',[-36,-10,36,39]]], landmarks: [['Dormant Lothen approach',0,17],['Reading table',0,14],['Copied page',-7,27],['Boiler service walk',-23,15]] },
  'm3-tavern': { name: 'London · A Night of Revelry', bounds: [-46,-42,46,48], spawn: [0,-23], floor: 2, color: [.5,.36,.22], areas: [['Great room',[-32,-33,32,34]],['Kitchen and side benches',[-40,-24,-32,30]],['Courtyard doorway',[32,-24,40,30]]], landmarks: [['Bard’s corner',-7,18],['Tavern entrance',0,-29],['Hearth approach',22,23],['Kitchen passage',-38,10]] },
  'm3-london': { name: 'London · Markets and Castle Hill', bounds: [-94,-124,94,124], spawn: [0,-108], floor: 1, color: [.52,.5,.4], areas: [['Tavern street',[-80,-116,80,-66]],['Market and riverside lanes',[-80,-66,80,18]],['Castle hill and workshops',[-80,18,80,79]],['Castle gate court',[-80,79,80,115]]], landmarks: [['Market crossing',0,-18],['Bakehouse',-49,-54],['Onion stall',47,-14],['Workshop',-51,31],['Castle gate',0,94]] },
  'm3-castle-hall': { name: 'Castle · Council and War Galleries', bounds: [-60,-54,60,62], spawn: [0,-37], floor: 7, color: [.58,.54,.44], areas: [['Arrival and stair hall',[-44,-45,44,-9]],['Alliance council',[-28,-9,28,46]],['Western casualty gallery',[-50,-9,-28,49]],['Eastern map gallery',[28,-9,50,49]],['Throne-side archive',[-50,46,50,54]]], landmarks: [['Assembly floor',0,18],['Throne',0,35],['Prepared invocation',8,31],['Casualty gallery',-39,21],['Map gallery',39,21]] },
  'm3-castle-study': { name: 'Castle · The Burden of Doubt', bounds: [-36,-30,36,34], spawn: [-3,-8], floor: 2, color: [.45,.39,.3], areas: [['Private study and adjoining passage',[-27,-22,27,25]]], landmarks: [['The folded invocation',-5,6],['Window above the city',21,14]] },
  'm3-castle-corridors': { name: 'Castle · Testimony and Unfamiliar Corridors', bounds: [-58,-68,58,70], spawn: [0,-55], floor: 1, color: [.52,.5,.44], areas: [['South gallery',[-44,-60,44,-27]],['Gallery of testimony',[-44,-27,8,8]],['East passage',[8,-27,44,49]],['Crossing passage',[-44,8,8,49]],['Daylight stair',[-44,49,44,62]]], landmarks: [['Testimony gallery',-29,-20],['Passage shadow',10,28],['Borrowed clothes',17,36],['Daylight stair',0,56]] },
  'm3-procession': { name: 'London · Candles and Icons', bounds: [-66,-102,66,92], spawn: [-9,-82], floor: 1, color: [.55,.52,.4], areas: [['Open street',[-48,-92,48,-36]],['Procession and side streets',[-48,-36,48,24]],['Chapel-side square',[-48,24,48,80]]], landmarks: [['A freely offered candle',0,-26],['Hymn crossing',0,3],['Chapel-side square',0,55],['Open chapel',-32,53]] },
  'm3-fire-square': { name: 'London · The Public Fire', bounds: [-52,-50,52,52], spawn: [-18,-31], floor: 1, color: [.52,.45,.33], areas: [['Sunset approach and public square',[-42,-42,42,43]]], landmarks: [['Western fire side',-7,10],['Eastern fire side',7,10],['Public fire approach',0,5],['Open way home',0,-30]] },
} satisfies Record<string, Plan>;
export type MissionThreeCellId = keyof typeof MISSION_THREE_PLANS;
const smooth = (t: number) => { t=Math.max(0,Math.min(1,t)); return t*t*(3-2*t); };
export function missionThreeHeight(id: MissionThreeCellId, x: number, z: number) {
  if(id==='m3-ship-upper') return 3 + 1.7*smooth((-z-16)/20) + .65*smooth((z-26)/16);
  if(id==='m3-ship-lower') return .8;
  if(id==='m3-ship-hold') return 0;
  if(id==='m3-research-quarter'||id==='m3-factory') return 4.2*smooth((-x-32)/14)*smooth((z+65)/35)*(1-smooth((z-55)/38)) - 1.4*smooth((x-29)/15)*smooth((z+62)/28)*(1-smooth((z-53)/35));
  if(id==='m3-london') return 6*smooth((z-10)/82);
  if(id==='m3-castle-hall') return 2*smooth((z+37)/25);
  return 0;
}

export function buildMissionThreeCell(id: MissionThreeCellId): Arena {
  const plan=MISSION_THREE_PLANS[id], [x0,z0,x1,z1]=plan.bounds, grid=new Grid(x0,z0,x1-x0,z1-z0), height=(x: number,z: number)=>missionThreeHeight(id,x,z);
  const zones: Zone[]=plan.areas.map(([name,rect],i)=>({id:`${id}-${i}`,name,rect:[...rect],floor:plan.floor,theme:name,light:[...plan.color]}));
  zones.forEach((zone,index)=>grid.fill(...zone.rect,i=>{grid.solid[i]=0;grid.navCost[i]=1;grid.zone[i]=index;}));
  const props: Prop[]=[];
  const box=(x: number,z: number,w: number,d: number,h: number,mat: Mat=1,solid=true)=>props.push({rect:[x-w/2,z-d/2,x+w/2,z+d/2],y0:height(x,z),h,mat,solid});
  const room=(x: number,z: number,w: number,d: number,h=5)=>{
    // Four generous doors make these buildings routes rather than decorative traps.
    for(const side of [-1,1]) {
      for(const offset of [-1,1]) {box(x+side*w/2,z+offset*(d/4+2),1,d/2-4,h,12);box(x+offset*(w/4+2),z+side*d/2,w/2-4,1,h,12);}
    }
  };
  if(id.startsWith('m3-ship')) {
    const rect=zones[0].rect, end=zones.at(-1)!.rect[3];
    for(const x of [-21,21]) box(x,(rect[1]+end)/2,1,end-rect[1],1.25,2);
    for(const z of [rect[1]+1,end-1])box(0,z,42,1,1.2,2);
    if(id==='m3-ship-upper') {box(0,0,2,2,20,2);box(0,24,1.4,1.4,15,2);box(0,-29,2,1,1.4,2);box(8,16,7,4,.25,2,false);}
    if(id==='m3-ship-lower') for(const z of [-25,-8,10,28])for(const x of [-13,13]) {room(x,z,12,13,3.6);box(x-3,z,2,5,.6,2);}
    if(id==='m3-ship-hold') for(const z of [-19,-5,9])for(const x of [-12,12])box(x,z,6,7,2.2,2);
  } else if(id==='m3-research-quarter'||id==='m3-factory') {
    for(const [x,z] of [[-56,33],[47,43],[-26,71],[25,-47]])room(x,z,27,25,6);
    for(const x of [-17,17])for(const z of [-52,-4,36])box(x,z,6,12,2.4,4);
    // Covers give actual sightline shelter; service slopes share their height
    // with collision, actors and the rendered elevated walk.
    for(const z of [-32,-8,20])for(const x of [-70,69])box(x,z,4,8,2,2);
    for(const x of [-74,74])box(x,0,2,180,7,12);
    box(0,83,9,2,1.1,2);box(12,75,2,2,6,12);
  } else if(id==='m3-london') {
    for(const z of [-88,-42,8,55])for(const x of [-54,54])room(x,z,26,30,8);
    for(const x of [-65,65])box(x,98,12,22,18,1);
    for(const x of [-22,22])box(x,94,28,2,12,1);
    box(-48,-48,8,3,1.1,2);box(47,-10,7,3,1.1,2);
  } else if(id==='m3-tavern') {
    for(const z of [-13,8,26])for(const x of [-20,20])box(x,z,7,3,.95,2);
    box(26,23,3,5,2,1);box(-35,12,3,9,1.1,2);
  } else if(id==='m3-basement') {
    box(0,20,8,2,.85,2);box(-28,15,6,6,4,4);
    for(const x of [-30,30])for(const z of [0,32])box(x,z,1,1,5,1);
    for(const x of [-22,22])box(x,32,8,4,1.4,2);
  } else if(id==='m3-castle-hall') {
    for(const x of [-25,25])for(const z of [-3,12,30,43])box(x,z,1.4,1.4,10,1);
    box(0,40,7,3,2,2);box(-39,25,9,3,1,2);box(39,25,9,3,1,2);
  } else if(id==='m3-castle-corridors') {
    box(4,-9,2,28,8,1);box(-15,16,36,2,8,1);box(-25,39,28,2,8,1);
  } else if(id==='m3-procession') {
    room(-32,53,24,33,8);box(-36,68,6,2,1.4,1);
    for(const z of [-63,-10,35])for(const x of [-43,43])box(x,z,3,10,1,1);
  } else if(id==='m3-fire-square') {
    box(0,10,6,6,.4,1);for(const x of [-28,28])box(x,15,8,2,.65,2);
  } else {box(-12,4,4,7,.6,2);box(12,9,7,3,1,2);}
  for(const p of props)if(p.solid!==false)grid.fill(...p.rect,i=>{grid.solid[i]=Math.max(grid.solid[i],(p.y0??0)+p.h);grid.navCost[i]=0;});
  const lights=plan.landmarks.map(([,x,z])=>({x,z,y:height(x,z)+3,color:(id.startsWith('m3-ship')?[.42,.64,.87]:id==='m3-factory'||id==='m3-research-quarter'?[.35,.65,.85]:[1,.77,.46]) as [number,number,number],radius:18,flicker:.06}));
  return {grid,zones,props,lights,doors:[],thresholds:[],interactables:[],startZone:id,startPos:[...plan.spawn],startYaw:0,backdrop:'none',campaignCell:id,campaignTheme:'mission-one',terrainHeight:height};
}

/** Dedicated ship/industrial/London scenery. All painted people are sprites;
 * props here are architecture, ordinary books, equipment, candles and icons. */
export function buildMissionThreeScenery(m: MeshBuilder, arena: Arena) {
  const id=arena.campaignCell as MissionThreeCellId, p=MISSION_THREE_PLANS[id], height=arena.terrainHeight!, wood=[.35,.23,.14], stone=[.48,.47,.42];
  const box=(x: number,y: number,z: number,w: number,h: number,d: number,c=wood,mat=2)=>m.box(x-w/2,y,z-d/2,x+w/2,y+h,z+d/2,c,mat);
  const ship=id.startsWith('m3-ship'), outdoor=['m3-london','m3-procession','m3-fire-square','m3-factory','m3-research-quarter'].includes(id);
  if(ship)for(let z=-180;z<180;z+=12)for(let x=-180;x<180;x+=12)m.floor(x,z,x+12,z+12,-7,[.08,.25,.35],15);
  for(const zone of arena.zones!)for(let z=zone.rect[1];z<zone.rect[3];z+=4)for(let x=zone.rect[0];x<zone.rect[2];x+=4){
    const xx=Math.min(x+4,zone.rect[2]),zz=Math.min(z+4,zone.rect[3]);
    m.quad([x,height(x,z),z],[x,height(x,zz),zz],[xx,height(xx,zz),zz],[xx,height(xx,z),z],[0,1,0],ship?wood:p.color,zone.floor);
  }
  for(const prop of arena.props)m.box(prop.rect[0],prop.y0??0,prop.rect[1],prop.rect[2],(prop.y0??0)+prop.h,prop.rect[3],prop.mat===2?wood:stone,prop.mat);
  if(!ship) {
    const g=arena.grid;
    for(let cz=0;cz<g.h;cz++){let run=-1;for(let cx=0;cx<=g.w;cx++){
      const edge=cx<g.w&&g.solid[g.idx(cx,cz)]>=9.5&&[[-1,0],[1,0],[0,-1],[0,1]].some(([dx,dz])=>g.inside(cx+dx,cz+dz)&&g.navCost[g.idx(cx+dx,cz+dz)]>0);
      if(edge&&run<0)run=cx;
      if(!edge&&run>=0){const x=g.x0+run,z=g.z0+cz,y=height(x,z);m.box(x,y,z,g.x0+cx,y+(outdoor?1.25:5.5),z+1,stone,12);run=-1;}
    }}
  }
  if(ship) {
    for(const x of [-22,22])for(let z=-42;z<43;z+=4)box(x,height(x,z)-3,z,1,3,4,[.2,.16,.13]);
    if(id==='m3-ship-upper') {
      // Helm spokes, transverse yards, two weathered sails, rigging and hatch.
      const y=height(0,-28)+1.8;
      for(let k=0;k<12;k++){const a=k*Math.PI/6,b=(k+1)*Math.PI/6;m.quad([Math.cos(a)*1.2,y+Math.sin(a)*1.2,-28],[Math.cos(a)*.95,y+Math.sin(a)*.95,-28],[Math.cos(b)*.95,y+Math.sin(b)*.95,-28],[Math.cos(b)*1.2,y+Math.sin(b)*1.2,-28],[0,0,1],[.57,.38,.19],2);}
      for(const z of [0,24]){box(0,16,z,34,.4,.5);m.quad([-15,16,z],[15,16,z],[12,8,z+1],[-12,8,z+1],[0,0,1],[.56,.57,.55],7);for(const x of [-20,20])m.quad([x,3,z-7],[x+.15,3,z-7],[.15,23,z],[0,23,z],[0,0,1],[.27,.25,.21],2);}
      box(8,height(8,18)+.02,18,6,.08,3,[.12,.15,.18]);
    } else {
      for(let z=-30;z<36;z+=9){box(0,height(0,z)+3.8,z,42,.4,.4);for(const x of [-20,20])box(x,height(x,z),z,.5,3.8,.5);}
      if(id==='m3-ship-hold')for(const x of [-14,14])box(x,height(x,24)+.2,27,5,1,2);
    }
  } else if(id==='m3-factory'||id==='m3-research-quarter') {
    for(const [x,z] of [[-56,33],[47,43],[-26,71],[25,-47]]) {
      const y=height(x,z);box(x,y+6,z,29,.35,27,[.29,.32,.33],4);
      for(const dx of [-10,10])for(const dz of [-9,9])box(x+dx,y+6.3,z+dz,1,2,1,[.22,.26,.28],4);
      for(let k=0;k<5;k++)box(x-8+k*4,y+3,z-12.8,2.3,1.6,.08,[.44,.58,.61],8);
    }
    for(const x of [-68,67])box(x,0,-69,4,24,4,[.3,.31,.31],12);
    for(let z=-50;z<70;z+=12){box(-67,8,z,2,.65,13,[.28,.32,.32],4);box(-62,0,z,.5,8,.5,[.25,.27,.27],4);}
    for(const [x,z] of [[-24,-62],[-32,-62],[60,30],[-60,38]])box(x,height(x,z)+2,z,.35,.65,.35,[.25,.7,1],9);
    for(const [,x,z] of p.landmarks.slice(1))box(x+2,height(x+2,z)+.05,z,.7,.04,.5,[.76,.69,.5],12);
  } else {
    if(outdoor)for(const z of [-68,-16,38])for(const x of [-56,56]) {
      const y=height(x,z);box(x,y+7,z,22,.35,25,[.31,.25,.2]);
      m.quad([x-12,y+7,z-13],[x,y+10,z-13],[x,y+10,z+13],[x-12,y+7,z+13],[-.5,.8,0],[.31,.22,.16],2);
      m.quad([x,y+10,z-13],[x+12,y+7,z-13],[x+12,y+7,z+13],[x,y+10,z+13],[.5,.8,0],[.27,.2,.15],2);
    }
    if(!outdoor){const [lx,lz,rx,rz]=p.areas[0][1];for(let z=lz+3;z<rz;z+=6)for(const x of [lx+.2,rx-.2])box(x,height(x,z),z,.5,5,.5);}
    if(id==='m3-basement') {for(const x of [-4,0,4])box(x,.9,20,1.5,.04,1,[.78,.7,.51],12);box(-27,4.2,15,2,.4,30,[.27,.3,.32],4);}
    if(id==='m3-research-room'||id==='m3-castle-study')for(let k=0;k<7;k++)box(-8+k*.45,.8,5,.5,.03,.7,[.76,.68,.48],12);
    if(id==='m3-tavern')for(const z of [-13,8,26])for(const x of [-20,20]){box(x,height(x,z)+1,z,.4,.5,.4,[.68,.53,.28],4);box(x-1,height(x,z)+1,z,.15,.55,.15,[1,.8,.46],9);}
    if(id==='m3-castle-hall')for(const x of [-39,39]) {box(x,3.05,25,7,.04,2,[.65,.56,.38],12);for(let k=0;k<5;k++)box(x-3+k*1.5,3.11,25,.7,.01,.4,[.35,.22,.17]);}
    if(id==='m3-procession') {
      // Nonfigurative cross panel on the icon stand; no procedural human faces.
      box(-35,1.4,65,2.4,3,.2,[.52,.38,.21],4);box(-35,1.8,64.85,.15,2.1,.05,[.86,.72,.37],4);box(-35,3.2,64.8,1.4,.15,.05,[.86,.72,.37],4);
      for(let k=0;k<6;k++)box(-39+k*.6,1.4,63,.12,.5,.12,[1,.79,.45],9);
    }
    if(id==='m3-fire-square')for(let k=0;k<9;k++){const a=k*Math.PI*2/9;box(Math.cos(a)*1.2,.4,10+Math.sin(a)*1.2,.4,.6,2,[.26,.15,.09]);box(Math.cos(a)*.7,.9,10+Math.sin(a)*.7,.18,1.3,.18,[1,.48,.13],9);}
  }
}
