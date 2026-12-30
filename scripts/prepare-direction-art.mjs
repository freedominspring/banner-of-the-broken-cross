// Reference selection and transparent contact-sheet extraction only. New
// painted pixels are produced separately by the built-in image tool.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { chromium } from 'playwright';
const root = 'art-source/directional-sprites';
mkdirSync(root + '/references', { recursive: true });
const sprites = JSON.parse(readFileSync('assets/sprites/manifest.json', 'utf8'));
const models = JSON.parse(readFileSync('assets/models/manifest.json', 'utf8'));
const descriptions = {};
for (const name of ['generation-plan', 'enemy-generation-plan', 'special-generation-plan', 'witch-generation-plan', 'councilor-generation-plan']) {
  const file = `art-source/sprite-refresh/${name}.json`;
  if (!existsSync(file)) continue;
  for (const j of JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')).jobs) {
    for (const c of j.characters ?? []) descriptions[c.id] = c.description;
  }
}
const heroes = new Set(['christian','wayward','natalie','edmund','kayfa','bard','aseel','stone','amara','walter']);
const promptFor = (j) => `Use case: identity-preserve. Asset type: production transparent retro action-RPG animation atlas.
Input Image 1 is the CANONICAL CHARACTER DESIGN reference, not a layout template. Create brand-new directional artwork of the SAME ${j.character.replaceAll('_', ' ')}. ${j.description} Preserve the exact reference face, age, hair, clothing, accessories, palette, silhouette, species and proportions. Improve hand-painted fabric/leather/metal detail to polished early-2000s console fantasy quality; not a mannequin, chibi, voxel or live 3D model. ${heroes.has(j.character) ? 'Peaceful unarmed poses: weapons sheathed, relaxed natural hands, retain signature satchels, cloak and lamp where present.' : 'Retain the reference props/weapons naturally in the hands, with no newly added weapons.'}
EXACT production layout: EXACTLY TEN equal columns and EIGHT equal rows, 80 separate full-body sprites, generous transparent gutters between every cell. Truly transparent RGBA background, no text, labels, grids, scene, floor, cast shadows or borders. Same body scale and centered root/foot baseline in every cell. No cut-off heads, feet, tails, wings, hair or props. Fixed moderately elevated gameplay camera. Rotate the SAME character around the vertical axis; do not change camera elevation.
Eight rows strictly in this order: 1 FRONT facing viewer S; 2 FRONT-LEFT three-quarter SW; 3 LEFT PROFILE W; 4 BACK-LEFT three-quarter NW; 5 FULL BACK facing away N; 6 BACK-RIGHT three-quarter NE; 7 RIGHT PROFILE E; 8 FRONT-RIGHT three-quarter SE. Back rows must show the BACK, without a face; profiles one eye. Each direction must be genuinely different, not a repeated front view or all mirrored three-quarter views. Anatomy and garment design remain identical around the body.
Within EACH row: columns1-2 two relaxed standing/breathing idle poses; columns3-8 six consecutive DIFFERENT in-place ${j.rig === 'hound' ? 'four-legged WALK/TROT gait poses, with anatomically correct alternating diagonal paw contacts, flexing joints and a consistent tail' : j.rig === 'bird' ? 'bird flight/flapping poses, wings rising/upstroke/downstroke, same beak/body/tail' : j.rig === 'serpent' ? 'swimming sea-serpent undulation poses, sweeping tail and subtly rolling coiled torso, same head and fins' : j.rig === 'instrument' ? 'subtly floating lantern sway poses, preserved glass/cage geometry and pulsing inner light' : 'natural WALK cycle poses, alternating heel contacts and passing feet, bent knees and counter-swinging arms with restrained cloth movement'}; columns9-10 ${j.rig === 'humanoid' ? 'two distinct quiet conversation/work gestures: hand beginning to open and hand gently explaining. No attack.' : 'two distinct alert/reactive poses, same species/object, no transformation.'}
Walking contact phases: column3 first foot contact, column6 opposite foot contact. No world translation across cells, skating, inconsistent limbs, costume changes or duplicates. Full body and all props stay inside each cell with transparent margin. Same face and identity in all EIGHTY frames. Layout correctness is essential for direct in-game use.`;
const jobs = Object.entries(sprites.characters).map(([id, c]) => {
  const peaceful = c.animations.idle_unarmed ?? c.animations.idle;
  const image = peaceful.image;
  const fw = peaceful.frameWidth ?? c.frameWidth, fh = peaceful.frameHeight ?? c.frameHeight;
  const rect = peaceful.frameRects?.[0]?.[0] ?? [(peaceful.sourceColumn ?? 0) * fw, (peaceful.sourceRow ?? 0) * fh, fw, fh];
  const j = { id: id + '-locomotion', character: id, kind: 'locomotion', columns: 10, rows: 8,
    reference: `${root}/references/${id}.png`, originalReference: `assets/sprites/${image}`, referenceRect: rect,
    description: descriptions[id] ?? `The exact original ${id.replaceAll('_', ' ')} character in the reference.`,
    rig: models.characters[id].rig, actorHeight: models.characters[id].height,
    clips: [{ name: 'idle', startColumn: 0, frames: 2, loop: true },
      { name: 'run', startColumn: 2, frames: 6, loop: true }, { name: 'talk', startColumn: 8, frames: 2, loop: true }] };
  j.prompt = promptFor(j);
  if (j.rig === 'humanoid') {
    j.guide = `${root}/guides/locomotion.png`;
    j.prompt += '\nInput Image 2 is a NEUTRAL MANNEQUIN DIRECTION/GRID GUIDE ONLY. Match its EXACT 10-column by 8-row cell layout and the body rotation direction of each row, including the back-right row6. Do NOT copy its face, outfit, material or stiff poses: use Image1 for the painted character design, natural hands and beautiful artwork. Each row must remain present; no omitted last row, blank row, or duplicated camera angle.';
  }
  // Two older packed references have clipped body fragments. Use the fully
  // authored original with an explicit identity-group selection instead.
  if (id === 'disciple_andrew' || id === 'disciple_james') {
    j.reference = 'art-source/sprite-refresh/noncombat-08-v0.15.0.png';
    j.prompt += `\nReference-sheet identity selection: the input has FOUR people in groups of THREE rows. Use ONLY the ${id === 'disciple_andrew' ? 'THIRD group, rust-brown tunic and green wrap, rows7-9' : 'FOURTH group, ochre tunic and brown mantle, rows10-12'}. Ignore the other people entirely; do not reproduce the reference layout/background.`;
  }
  return j;
});
const locomotionJobs = [...jobs];
for (const movement of locomotionJobs) {
  const c = sprites.characters[movement.character];
  if (!c.animations.light1) continue;
  const weapon = models.characters[movement.character].weapon;
  const j = { ...movement, id: movement.character + '-combat', kind: 'combat', columns: 12,
    guide: movement.rig === 'humanoid' ? `${root}/guides/combat.png` : undefined,
    clips: [{ name: 'light1', startColumn: 0, frames: 3, loop: false, hitFrame: 1 },
      { name: 'heavy', startColumn: 3, frames: 3, loop: false, hitFrame: 1 },
      { name: 'ranged', startColumn: 6, frames: 2, loop: false, hitFrame: 1 },
      { name: 'block', startColumn: 8, frames: 1, loop: true },
      { name: 'hit', startColumn: 9, frames: 1, loop: false },
      { name: 'death', startColumn: 10, frames: 2, loop: false }] };
  j.prompt = `Use case: identity-preserve. Production hand-painted retro fantasy ACTION sprite atlas. Input1 is the exact canonical painted ${j.character.replaceAll('_',' ')} identity. ${j.description} Keep the identical face, hair, beard, age, physique, costume, colors, accessories, species and scale in all action poses. This is NOT a different costume or character. Detailed painterly early-2000s console action-RPG shading, not voxel/chibi or a plain model render. ${weapon !== 'none' ? `Draw the character's signature ${weapon === 'flame' ? 'long flaming orange sword' : weapon === 'short' ? 'short sword' : weapon === 'knives' ? 'paired curved knives' : weapon} wielded with believable hand grips, elbow/shoulder rotation and planted feet.` : 'Use the creature/object anatomy from the reference, no invented human body or weapon.'}
Exact layout: TWELVE equal columns, EIGHT equal rows, 96 full-subject cells. True transparent RGBA, no background, floor, cast shadow, text, labels, grid or borders. Generous transparent gutters. Consistent body scale and root/foot placement; feet and weapons never clipped. Same fixed moderately elevated gameplay viewpoint. Each row is the same character rotated: row1 FRONT/S, row2 FRONT-LEFT/SW, row3 LEFT PROFILE/W, row4 BACK-LEFT/NW, row5 FULL BACK/N, row6 BACK-RIGHT/NE, row7 RIGHT PROFILE/E, row8 FRONT-RIGHT/SE. Show the back in rear views, not a face. Eight genuinely authored rotations, no omitted row or repeated front view.
In EVERY row columns1-3 are THREE connected LIGHT ATTACK poses: anticipation/weapon windup, powerful contact at mid swing, recovery/follow-through. Columns4-6 are THREE different HEAVY ATTACK poses: deeper whole-body windup, forceful sweeping/slamming contact, follow-through and regaining balance. Columns7-8 are TWO spell/ranged gestures: gathering/aiming, releasing magic/projectile; never include detached projectile-only cells, body stays visible. Column9 braced natural BLOCK/GUARD. Column10 recoiling HIT reaction with readable body weight. Columns11-12 TWO DEATH poses: falling/kneeling then completely down, no gore or blood. ${j.rig !== 'humanoid' ? 'Translate the actions into appropriate animal/creature bites, tail/wing strikes, flinches and collapse; for the Lothen lantern use surge/pulse, dim and inert rather than human gestures.' : 'Stable anatomy, natural hip/shoulder counterrotation, a coherent same-side weapon grip. No extra arms/weapons or changing clothing.'}
${j.guide ? 'Input2 is ONLY the neutral pose/grid guide, NOT a design reference. Follow its precise 12-column/8-row direction layout, but paint the Input1 character and signature weapon, not the mannequin. Keep every row present.' : ''}`;
  jobs.push(j);
}
const browser = await chromium.launch({ channel: process.platform === 'win32' ? 'msedge' : undefined });
try {
  const page = await browser.newPage();
  await page.goto(process.argv[2] ?? 'http://127.0.0.1:5178/');
  for (const j of locomotionJobs) {
    const source = readFileSync(j.originalReference).toString('base64');
    const png = await page.evaluate(async ({ source, rect }) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + source; await img.decode();
      const c = document.createElement('canvas'); c.width = c.height = 256;
      c.getContext('2d').drawImage(img, ...rect, 0, 0, 256, 256);
      return c.toDataURL('image/png').split(',')[1];
    }, { source, rect: j.referenceRect });
    writeFileSync(`${root}/references/${j.character}.png`, Buffer.from(png, 'base64'));
  }
  for (let offset = 0; offset < locomotionJobs.length; offset += 15) {
    const batch = locomotionJobs.slice(offset, offset + 15).map(j => ({ id: j.character, png: readFileSync(j.reference).toString('base64') }));
    const png = await page.evaluate(async batch => {
      const c = document.createElement('canvas'); c.width = 1280; c.height = 840;
      const g = c.getContext('2d'); g.fillStyle = '#25272c'; g.fillRect(0, 0, c.width, c.height);
      for (const [i, item] of batch.entries()) {
        const im = new Image(); im.src = 'data:image/png;base64,' + item.png; await im.decode();
        const x = i % 5 * 256, y = Math.floor(i / 5) * 280;
        g.drawImage(im, x, y); g.fillStyle = '#ffffff'; g.font = '16px sans-serif'; g.fillText(item.id, x + 5, y + 273);
      }
      return c.toDataURL('image/png').split(',')[1];
    }, batch);
    writeFileSync(`${root}/reference-overview-${offset / 15 + 1}.png`, Buffer.from(png, 'base64'));
  }
} finally { await browser.close(); }
writeFileSync(root + '/generation-plan.json', JSON.stringify({ version: 1, release: '0.17.0',
  generator: 'Built-in ChatGPT Images; model version and seed not exposed',
  directionOrder: ['S','SW','W','NW','N','NE','E','SE'], jobs }, null, 2) + '\n');
console.log(`Prepared ${jobs.length} exact-identity references and six inspection contact sheets.`);
