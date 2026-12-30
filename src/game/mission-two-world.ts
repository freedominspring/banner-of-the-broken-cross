import { Grid } from '../engine/grid';
import type { Arena, Mat, Prop, Zone } from './map';
import type { MeshBuilder } from '../engine/render/mesh';

export const MISSION_TWO_PLANS = {
  'm2-modern-city': { name: 'A Free City · 2017', bounds: [-45, -45, 45, 55], spawn: [0, -25], floor: 3, color: [.45, .52, .57], areas: [['The free street', [-32, -35, 32, 45]]], landmarks: [['Coffee shop', 0, 35]] },
  'm2-coffee-shop': { name: 'The Coffee Shop', bounds: [-22, -22, 22, 22], spawn: [0, -12], floor: 2, color: [.52, .4, .29], areas: [['The window tables', [-17, -17, 17, 17]]], landmarks: [['Window table', -9, 3], ['Counter', 8, 9]] },
  'm2-dream-room': { name: 'The Divided Crown', bounds: [-20, -20, 20, 25], spawn: [0, 0], floor: 6, color: [.19, .17, .24], areas: [['A room between dreams', [-14, -15, 14, 20]]], landmarks: [['The divided crown', 0, 8]] },
  'm2-guest-room': { name: 'London · The Smaller Chamber', bounds: [-22, -22, 22, 22], spawn: [-2, -2], floor: 7, color: [.6, .55, .42], areas: [['The smaller chamber', [-16, -16, 16, 16]]], landmarks: [['Basin', 8, 7], ['Field-facing window', -9, 7], ['Clean bed', -7, 3]] },
  'm2-medieval-city': { name: 'London · Wounded and Alive', bounds: [-70, -65, 70, 65], spawn: [0, -45], floor: 1, color: [.56, .51, .38], areas: [['Roofers’ lane', [-48, -54, 48, -8]], ['Market street', [-48, -8, 48, 52]]], landmarks: [['Roofers', -15, -14], ['Bakehouse', 16, 2], ['Onion stall', -15, 23], ['Cookshop', 0, 40]] },
  'm2-cookshop': { name: 'The Widow’s Cookshop', bounds: [-25, -23, 25, 24], spawn: [0, -12], floor: 2, color: [.5, .36, .23], areas: [['The common pot', [-19, -17, 19, 18]]], landmarks: [['Stew hearth', -3, 6]] },
  'm2-marches': { name: 'The Wounded Country', bounds: [-400, -20, 400, 650], spawn: [0, 5], floor: 11, color: [.38, .5, .3], areas: [['South gate', [-90, -15, 90, 70]], ['Burnt orchard', [-85, 70, 85, 180]], ['Refugee farm', [-215, 110, -100, 220]], ['River ford', [85, 100, 210, 225]], ['Broken mill', [195, 185, 315, 285]], ['Occupied village', [-85, 220, 85, 355]], ['Chapel grove', [-240, 260, -110, 390]], ['Old watchtower', [85, 285, 185, 405]], ['Ridge and bridge', [210, 320, 345, 440]], ['Black pine wood', [-150, 365, 90, 520]], ['Quarry siege yard', [145, 430, 310, 555]], ['Ruined abbey', [-65, 520, 120, 645]]], landmarks: [['South gate', 0, 5], ['Burnt orchard', 0, 110], ['Refugee granary', -150, 160], ['River ford', 145, 170], ['Broken mill ward', 245, 225], ['Village bell', 20, 290], ['Chapel spring', -175, 325], ['Watchtower beacon', 130, 345], ['Ridge scout', 285, 390], ['Black pine clearing', -30, 440], ['Quarry ward winch', 220, 495], ['Abbey entrance', 30, 550], ['Witch’s court', 30, 600]] },
  'm2-witch-passage': { name: 'The Witch’s Private Passage', bounds: [-30, -30, 30, 55], spawn: [0, -15], floor: 6, color: [.2, .18, .27], areas: [['The collapsing passage', [-12, -25, 12, 45]]], landmarks: [['The one-use seal', 0, 25]] },
  'm2-memorial': { name: 'London · The Names of the Dead', bounds: [-45, -40, 45, 40], spawn: [0, -25], floor: 1, color: [.52, .49, .42], areas: [['The memorial walk', [-32, -32, 32, 32]]], landmarks: [['Ruth’s name', -3, 4]] },
} as const;
export type MissionTwoCellId = keyof typeof MISSION_TWO_PLANS;
export function marchesHeight(x: number, z: number) { return 1.8 * Math.sin(x / 105) * Math.sin(z / 130) + Math.max(0, Math.min(1, (z - 340) / 210)) * 3; }

export function buildMissionTwoCell(id: MissionTwoCellId): Arena {
  const p = MISSION_TWO_PLANS[id], [x0, z0, x1, z1] = p.bounds, grid = new Grid(x0, z0, x1 - x0, z1 - z0);
  const open = id === 'm2-marches', height = open ? marchesHeight : () => 0;
  const zones: Zone[] = p.areas.map(([name, rect], i) => ({ id: `${id}-${i}`, name, rect: [...rect], floor: p.floor, theme: name, light: [...p.color] }));
  if (open) grid.fill(x0 + 5, z0 + 5, x1 - 5, z1 - 5, i => { grid.solid[i] = 0; grid.navCost[i] = 1; grid.zone[i] = 0; });
  for (const [index, z] of zones.entries()) grid.fill(...z.rect, i => { grid.solid[i] = 0; grid.navCost[i] = 1; grid.zone[i] = index; });
  const props: Prop[] = [];
  const box = (x: number, z: number, w: number, d: number, h: number, mat: Mat = 1, solid = true, color?: [number, number, number]) => props.push({ rect: [x - w / 2, z - d / 2, x + w / 2, z + d / 2], y0: height(x, z), h, mat, solid, color });
  const house = (x: number, z: number, w = 13, d = 13, h = 7) => {
    box(x - w / 2, z, 1, d, h, 12); box(x + w / 2, z, 1, d, h, 12); box(x, z + d / 2, w, 1, h, 12);
    box(x - w / 3, z - d / 2, w / 3, 1, h, 12); box(x + w / 3, z - d / 2, w / 3, 1, h, 12);
    box(x, z, w, d, .15, 2, false);
  };
  if (open) {
    // The open country is independent of every library/campaign interior.
    for (const [x, z] of [[-25, 112], [28, 126], [-168, 170], [-133, 183], [245, 242], [-30, 270], [45, 264], [-40, 320], [47, 326], [-190, 338]]) house(x, z);
    for (const [x, z] of [[130, 365], [0, 535], [70, 535]]) { box(x, z, 12, 12, 16, 1); box(x, z, 17, 17, 1, 1, false); }
    // Abbey walls have two broad, physically clear approaches and a cloister loop.
    box(-36, 582, 2, 116, 9); box(96, 582, 2, 116, 9); box(30, 639, 132, 2, 9);
    box(-11, 550, 47, 2, 9); box(71, 550, 47, 2, 9);
    for (const [x, z] of [[0, 590], [60, 590], [0, 619], [60, 619]]) box(x, z, 3, 3, 7);
    for (const [x, z] of [[226, 485], [248, 505], [187, 474]]) box(x, z, 13, 8, 4, 1);
    // Named interactable scenery never sits directly on its objective socket.
    box(20, 298, 4, 4, 12, 2); box(245, 232, 7, 3, 3, 4); box(220, 502, 8, 4, 2, 4);
    for (let i = 0; i < 84; i++) {
      const x = -355 + ((i * 137) % 710), z = 48 + ((i * 83) % 555);
      // Keep corridors, combat sockets and central landmarks clear.
      if (p.landmarks.some(([, lx, lz]) => Math.hypot(x - lx, z - lz) < 24)) continue;
      box(x, z, 2, 2, 6 + i % 5, 2);
    }
  } else if (id === 'm2-modern-city' || id === 'm2-medieval-city') {
    for (const z of [-29, -3, 25]) { house(-29, z, 16, 21, id === 'm2-modern-city' ? 14 : 8); house(29, z, 16, 21, id === 'm2-modern-city' ? 14 : 8); }
    if (id === 'm2-medieval-city') { box(-19, 23, 5, 2, 1, 2); box(20, 2, 5, 2, 1, 2); box(-18, -14, 2, 5, 3, 2); }
  } else if (id === 'm2-guest-room') {
    box(-8, 7, 4, 4, .7, 2); box(9, 9, 3, 2, 1, 1); box(-7, 3, 4, 2, .6, 2); box(4, 5, 2, 2, .7, 2);
  } else if (id === 'm2-coffee-shop' || id === 'm2-cookshop') {
    box(10, 12, 10, 3, 1.2, 2); for (const x of [-11, 10]) for (const z of [-7, 4]) box(x, z, 3, 2, .9, 2);
    if (id === 'm2-cookshop') box(-5, 8, 4, 3, 1.4, 1);
  } else if (id === 'm2-memorial') box(0, 9, 24, 1, 6, 1);
  else if (id === 'm2-dream-room') { box(-5, 11, 4, 2, .6, 2); box(5, 11, 4, 2, .6, 2); }
  for (const prop of props) if (prop.solid !== false) grid.fill(...prop.rect, i => { grid.solid[i] = prop.h + (prop.y0 ?? 0); grid.navCost[i] = 0; });
  const lights = open ? [{ x: 30, z: 600, y: 6, color: [1, .35, .1] as [number, number, number], radius: 45 }] : [{ x: 0, z: 0, y: 4, color: [1, .8, .58] as [number, number, number], radius: 24 }];
  return { grid, zones, props, lights, doors: [], thresholds: [], interactables: [], startZone: id, startPos: [...p.spawn], startYaw: 0, backdrop: 'none', campaignTheme: 'mission-two', campaignCell: id, terrainHeight: open ? marchesHeight : undefined };
}

export function buildMissionTwoScenery(m: MeshBuilder, a: Arena) {
  const id = a.campaignCell as MissionTwoCellId, p = MISSION_TWO_PLANS[id], [x0, z0, x1, z1] = p.bounds, h = a.terrainHeight ?? (() => 0);
  const country = id === 'm2-marches';
  const floor = country ? [.32, .44, .22] : [...p.color];
  if (country) {
    for (let z = z0; z < z1; z += 8) for (let x = x0; x < x1; x += 8) m.quad([x, h(x, z), z], [x, h(x, z + 8), z + 8], [x + 8, h(x + 8, z + 8), z + 8], [x + 8, h(x + 8, z), z], [0, 1, 0], floor, 11);
    // Broad dirt approaches join every major district; scenery supplies scale
    // while navigation remains a continuous, walkable world.
    for (const [, x, z] of p.landmarks) m.floor(x - 12, z - 12, x + 12, z + 12, h(x, z) + .035, [.4, .35, .23], 13);
    for (let x = 97; x < 207; x += 5) for (let z = 110; z < 185; z += 5) m.quad([x, h(x,z)+.025,z], [x,h(x,z+5)+.025,z+5], [x+5,h(x+5,z+5)+.025,z+5], [x+5,h(x+5,z)+.025,z], [0,1,0], [.22,.37,.41], 8);
  } else for (const zone of a.zones!) m.floor(...zone.rect, 0, floor, zone.floor);
  for (const prop of a.props) m.box(prop.rect[0], prop.y0 ?? 0, prop.rect[1], prop.rect[2], (prop.y0 ?? 0) + prop.h, prop.rect[3], prop.color ?? (prop.mat === 2 ? [.32, .21, .13] : prop.mat === 12 ? [.54, .49, .38] : [.42, .43, .38]), prop.mat);
  const cone = (x: number, z: number, y: number, radius: number, top: number, color: number[]) => {
    for (let k = 0; k < 7; k++) { const aa = k * Math.PI * 2 / 7, bb = (k + 1) * Math.PI * 2 / 7;
      m.quad([x + Math.cos(aa) * radius, y, z + Math.sin(aa) * radius], [x, top, z], [x, top, z], [x + Math.cos(bb) * radius, y, z + Math.sin(bb) * radius], [Math.cos(aa), .5, Math.sin(aa)], color, 11); }
  };
  const box = (x: number, y: number, z: number, w: number, d: number, height: number, color: number[], mat = 2) => m.box(x-w/2,y,z-d/2,x+w/2,y+height,z+d/2,color,mat);
  const roof = (x: number, z: number, w: number, d: number, y: number, color = [.29,.21,.15]) => {
    m.quad([x-w/2,y,z-d/2],[x-w/2,y,z+d/2],[x,y+3,z+d/2],[x,y+3,z-d/2],[-.5,.8,0],color,2);
    m.quad([x,y+3,z-d/2],[x,y+3,z+d/2],[x+w/2,y,z+d/2],[x+w/2,y,z-d/2],[.5,.8,0],color,2);
    for (const dx of [-w/2,w/2]) for (let zz = -d/2; zz <= d/2; zz += 4) box(x+dx,y-4,z+zz,.3,.3,4,[.2,.14,.09]);
  };
  const crate = (x: number,z: number,y: number) => { box(x,y,z,1.5,1.5,1.3,[.43,.32,.19]); for (const xx of [-.55,.55]) box(x+xx,y,z,.12,1.56,1.3,[.22,.2,.15],4); };
  const cart = (x: number,z: number) => {
    const y=h(x,z);box(x,y+.65,z,3,5,.35,[.35,.24,.13]);
    for(const side of [-1,1]) {box(x+side*1.4,y+1,z,.2,5,.7,[.39,.28,.17]);for(const zz of [-1.6,1.6])box(x+side*1.6,y+.15,z+zz,.2,1.15,1.15,[.21,.18,.13]);}
    crate(x,z,y+1);crate(x,z+1.6,y+1);
  };
  if (country || ['m2-medieval-city','m2-modern-city'].includes(id)) {
    const houses = country ? [[-25,112],[28,126],[-168,170],[-133,183],[245,242],[-30,270],[45,264],[-40,320],[47,326],[-190,338]] : [-29,-3,25].flatMap(z=>[[-29,z],[29,z]]);
    for (const [x,z] of houses) { const hh=id==='m2-modern-city'?14:country?7:8,w=country?13:16,d=country?13:21;
      roof(x,z,w+2,d+2,h(x,z)+hh,id==='m2-modern-city'?[.32,.36,.4]:[.29,.21,.15]);
      for(const xx of [-w*.32,w*.32]) {box(x+xx,h(x,z)+2.3,z-d/2-.56,2,.06,2,[.17,.25,.27],8);box(x+xx,h(x,z)+2.3,z-d/2-.6,.15,.1,2,[.74,.63,.44]);}
      box(x+w*.3,h(x,z)+hh,z+d*.2,1.4,1.4,3,[.4,.38,.32],1);
    }
  }
  if (country) {
    const paths: [number,number,number,number][] = [[0,5,0,110],[0,110,-150,160],[0,110,145,170],[145,170,245,225],[0,110,20,290],[20,290,-175,325],[20,290,130,345],[130,345,285,390],[20,290,-30,440],[-30,440,30,550],[130,345,220,495],[220,495,30,550]];
    for(const [ax,az,bx,bz] of paths) {const length=Math.hypot(bx-ax,bz-az),nx=(bz-az)/length*3,nz=-(bx-ax)/length*3;for(let k=0;k<length;k+=6){const f=k/length,g=Math.min(1,(k+6)/length),x=ax+(bx-ax)*f,z=az+(bz-az)*f,xx=ax+(bx-ax)*g,zz=az+(bz-az)*g;m.quad([x-nx,h(x-nx,z-nz)+.05,z-nz],[xx-nx,h(xx-nx,zz-nz)+.05,zz-nz],[xx+nx,h(xx+nx,zz+nz)+.05,zz+nz],[x+nx,h(x+nx,z+nz)+.05,z+nz],[0,1,0],[.38,.32,.22],13);}}
    for(const [x,z] of [[8,105],[-160,148],[20,282],[210,488]])cart(x,z);
    // Broken mill wheel, bell frame, quarry gantry and cloister buttresses.
    box(250,h(250,246)+1,246,1,12,12,[.28,.22,.14]);box(250,h(250,246)+5,246,2,13,.4,[.63,.51,.29]);
    for(const x of [15,25])box(x,h(x,298),298,.6,.6,14,[.23,.17,.11]);box(20,h(20,298)+13,298,12,.7,.7,[.25,.18,.12]);box(20,h(20,298)+10,298,1.7,1.7,2,[.59,.43,.17],4);
    for(const x of [215,225])box(x,h(x,502),502,.6,.6,8,[.32,.25,.17]);box(220,h(220,502)+7.4,502,13,.7,.7,[.3,.23,.15]);
    for(let z=560;z<635;z+=12)for(const x of [-34,94])box(x,h(x,z),z,4,4,11,[.39,.4,.34],1);
    for (const prop of a.props.filter(p => p.mat === 2 && p.h > 5)) { const x = (prop.rect[0] + prop.rect[2]) / 2, z = (prop.rect[1] + prop.rect[3]) / 2; cone(x, z, h(x, z) + prop.h * .45, 5, h(x, z) + prop.h + 5, [.16, .26, .15]); }
    for (let i = 0; i < 900; i++) { const x = -375 + (i * 191 % 750), z = 30 + (i * 127 % 600), y = h(x, z); m.quad([x - .2, y, z], [x - .1, y + .7, z], [x + .1, y + .8, z], [x + .25, y, z], [0, 0, 1], [.4, .46, .25], 11); }
    // A distant abbey roof and mountains are geometry, never library shelves.
    for (const x of [-500, -330, 360, 520]) cone(x, 780, -8, 160, 190 + (Math.abs(x) % 40), [.25, .29, .3]);
  } else if (!['m2-modern-city', 'm2-medieval-city', 'm2-memorial'].includes(id)) {
    const [lx, lz, rx, rz] = a.zones![0].rect;
    m.quad([lx,5,lz],[rx,5,lz],[rx,5,rz],[lx,5,rz],[0,-1,0],[.22,.18,.14],2);
    m.box(lx - 1, 0, lz, lx, 5, rz, [.42, .4, .34], 12); m.box(rx, 0, lz, rx + 1, 5, rz, [.42, .4, .34], 12); m.box(lx, 0, rz, rx, 5, rz + 1, [.42, .4, .34], 12);
    // Wide near-side doorway: the rendering matches the open collision grid.
    m.box(lx, 0, lz - 1, -3, 5, lz, [.42, .4, .34], 12); m.box(3, 0, lz - 1, rx, 5, lz, [.42, .4, .34], 12);
    for(let x=lx+2;x<rx;x+=4) {box(x,4.6,(lz+rz)/2,.24,rz-lz,.3,[.28,.2,.13]);box(x,1.5,rz-.04,1.8,.06,2,[.25,.36,.41],8);box(x,1.5,rz-.08,.12,.12,2,[.64,.56,.4]);}
    for(let z=lz+2;z<rz;z+=3) {box(lx+.12,0,z,.25,.3,4.6,[.3,.23,.15]);box(rx-.12,0,z,.25,.3,4.6,[.3,.23,.15]);}
    if(id==='m2-coffee-shop'||id==='m2-cookshop') {
      for(const x of [-11,10])for(const z of [-7,4]) {for(const dz of [-2,2]) {box(x,.5,z+dz,1.1,1.1,.15,[.34,.23,.14]);box(x,0,z+dz,.13,.13,.5,[.29,.2,.13]);}for(const dx of [-.7,.7])box(x+dx,.91,z,.2,.2,.2,[.75,.68,.51]);}
      for(let k=0;k<8;k++)box(7+k*.7,1.21,12,.25,.25,.4,[.7,.65,.53]);
      if(id==='m2-cookshop') {box(-5,1.42,8,2,2,.6,[.15,.17,.16],4);box(-5,.4,7,2,.5,.8,[.86,.36,.08],9);}
    }
    if(id==='m2-guest-room') {box(-7,.63,3,3.8,1.9,.13,[.85,.83,.72],7);box(-8,.78,3,1,1.7,.17,[.91,.89,.81],7);box(9,1.03,9,1,1,.25,[.65,.66,.6]);box(-8,.73,7,.3,.3,.35,[.6,.23,.08]);}
    if(id==='m2-witch-passage')for(let z=-20;z<40;z+=7){box(-10,0,z,1,1,8,[.27,.26,.29],1);box(10,0,z,1,1,8,[.27,.26,.29],1);box(0,7.5,z,21,1,.5,[.3,.28,.33],1);}
  } else if(id==='m2-memorial') {
    for(let row=0;row<6;row++)for(let col=0;col<15;col++)box(-11+col*1.5,.7+row*.7,8.46,.85,.04,.08,[.75,.68,.5],4);
    for(const x of [-20,20]){box(x,0,0,7,2,.7,[.37,.3,.22]);cone(x,15,0,5,14,[.2,.3,.18]);}
  }
  if(id==='m2-medieval-city') {cart(8,30);for(let k=0;k<12;k++){box(-18+k*.5,1.05,23,.4,.4,.3,[.62,.46,.24]);box(18+k*.4,1.05,2,.35,.4,.25,[.76,.57,.28]);}box(-15,2,-14,8,.4,.4,[.4,.28,.15]);}
}
