// Integrate reviewed, mechanically packed AI artwork. Never synthesize views.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const json = p => JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const path = 'assets/sprites/manifest.json', manifest = json(path);
// Existing unique story/swimming clips may rely on the OLD character viewport.
// Retain their explicit pixel metrics as well as physical height/root pivot.
// HEAD also makes a repeat integration repair-safe after a viewport changed.
const previous = JSON.parse(execFileSync('git',['show','HEAD:assets/sprites/manifest.json'],{encoding:'utf8',maxBuffer:32*1024*1024}));
const models = json('assets/models/manifest.json');
const plan = json('art-source/directional-sprites/generation-plan.json');
const packing = json('art-source/directional-sprites/packing-report.json');
const receipts = json('art-source/directional-sprites/generated-files.json');
const strict = process.argv.includes('--require-all');
const dirs = ['S','SW','W','NW','N','NE','E','SE'];
const heroes = new Set(['christian','wayward','natalie','edmund','kayfa','bard','aseel','stone','amara','walter']);
const story = ['talk','interact','repair','reach','roll','cough','pour','offer','apple','knead','measure','ladle','write','injured','sit','mourn','direct','gate_lift'];
const ids = Object.keys(models.characters);
if (packing.schema !== 'directional-sprite-packing-v1') throw Error('Unknown directional packing report');
if (ids.length !== 90 || ids.some(id => !manifest.characters[id])) throw Error('Roster identity mismatch');
const exceptions=new Set((plan.userApprovedArtworkExceptions??[]).map(e=>e.character));
if (strict && plan.jobs.some(j => !exceptions.has(j.character)&&!packing.images.some(r => r.id === j.id))) throw Error('Directional artwork is incomplete');
let count = 0;
for (const rec of packing.images) {
  if(exceptions.has(rec.character))continue;
  const job = plan.jobs.find(j => j.id === rec.id), c = manifest.characters[rec.character];
  if (!job || job.character !== rec.character || !c) throw Error('Unknown packed identity ' + rec.id);
  const receipt = receipts.files.findLast(r => r.id === rec.id && r.selected);
  if (!receipt || receipt.reviewStatus !== 'approved') throw Error('Artwork has not passed visual review: ' + rec.id);
  const bytes = readFileSync('assets/sprites/' + rec.image);
  if (createHash('sha256').update(bytes).digest('hex') !== rec.sha256) throw Error('Packed source changed: ' + rec.id);
  if (rec.layout.rows !== 8 || rec.layout.directionOrder.join() !== dirs.join() || rec.cells.length !== rec.layout.columns * 8) throw Error('Incomplete actual eight-view art: ' + rec.id);
  if (!(rec.normalizedIdleBodyHeight > .2 && rec.normalizedIdleBodyHeight < 1)) throw Error('Invalid body-height calibration: ' + rec.id);
  // Preserve legacy clip draw metrics before changing the identity's viewport.
  // This keeps swimming, gestures and compatible equipment from changing size.
  for (const [name,a] of Object.entries(c.animations)) {
    const old=previous.characters[rec.character], oldClip=old?.animations[name];
    const sameLegacy=oldClip?.image===a.image;
    a.frameWidth ??= sameLegacy?(oldClip.frameWidth??old.frameWidth):c.frameWidth;
    a.frameHeight ??= sameLegacy?(oldClip.frameHeight??old.frameHeight):c.frameHeight;
    a.worldHeight ??= sameLegacy?(oldClip.worldHeight??old.worldHeight):c.worldHeight;
    a.pivot ??= sameLegacy?(oldClip.pivot??old.pivot):c.pivot;
  }
  const worldHeight = models.characters[rec.character].height / rec.normalizedIdleBodyHeight;
  const stride = models.characters[rec.character].rig === 'hound' ? 2.25
    : models.characters[rec.character].rig === 'serpent' ? 4
    : models.characters[rec.character].rig === 'bird' ? .75
    : models.characters[rec.character].rig === 'instrument' ? .6
    : (heroes.has(rec.character) ? 2.8 : c.animations.light1 ? 2.5 : 1.55) * models.characters[rec.character].height / 2.2;
  const contacts = models.characters[rec.character].rig === 'hound' ? [0,.25,.5,.75]
    : ['serpent','bird','instrument'].includes(models.characters[rec.character].rig) ? [0] : [0,.5];
  c.directionOrder = dirs; c.mirror = false; c.animationAliases ??= {};
  for (const clip of rec.layout.clips) {
    const a = { image: rec.image, frames: clip.frames, frameWidth: rec.frameWidth, frameHeight: rec.frameHeight,
      sourceColumn: clip.startColumn, directions: 8, mirrorFacing: false,
      fps: clip.name === 'idle' ? 3 : clip.name === 'run' ? 10 : 8,
      loop: !!clip.loop, worldHeight, pivot: rec.pivot,
      ...(clip.hitFrame !== undefined ? { hitFrame: clip.hitFrame } : {}),
      ...(clip.name === 'run' ? { strideLength: stride, footContacts: contacts } : {}) };
    c.animations[clip.name] = a; delete c.animationAliases[clip.name];
    if (['idle','run','talk'].includes(clip.name) || rec.kind==='combat') {
      // Same identity, same authored pose and direction in peaceful scenes.
      c.animations[clip.name + '_unarmed'] = { ...a }; delete c.animationAliases[clip.name + '_unarmed'];
    }
  }
  if (rec.kind === 'locomotion') {
    c.worldHeight = worldHeight; c.pivot = rec.pivot; c.frameWidth = rec.frameWidth; c.frameHeight = rec.frameHeight;
    c.strideLength = stride; c.footContacts = contacts;
    c.animationAliases.ready = 'idle'; c.animationAliases.ready_unarmed = 'idle_unarmed';
    if (rec.layout.clips.some(a => a.name === 'talk')) {
      for (const action of story) {
        if (!c.animations[action] || ['talk','interact','repair'].includes(action)) c.animationAliases[action] = 'talk_unarmed';
      }
    }
    // Padded legacy equipment viewports inherit physical gait, not image height.
    for (const [name, a] of Object.entries(c.animations)) if (/^run(?:_|$)/.test(name)) { a.strideLength = stride; a.footContacts = contacts; }
  }
  if (rec.kind === 'combat') {
    const combatAliases={ light2: 'light1', light3: 'light1', light4: 'light1', light5: 'light1',
      attack: 'light1', cast: 'ranged', ability1: 'ranged', ability2: 'ranged', ultimate: 'ranged',
      parry: 'block', knockback: 'hit', downed: 'hit', finisher: 'heavy', charge: 'heavy', font: 'ranged' };
    Object.assign(c.animationAliases,combatAliases,Object.fromEntries(Object.entries(combatAliases).map(([a,b])=>[a+'_unarmed',b+'_unarmed'])));
  }
  c.provenance ??= {};
  c.provenance.directionalSprites ??= { generator: 'Built-in ChatGPT Images',
    modelVersion: 'Not exposed by the built-in tool', seed: 'Not exposed',
    plan: 'art-source/directional-sprites/generation-plan.json',
    sources: 'art-source/directional-sprites/generated-files.json',
    packing: 'art-source/directional-sprites/packing-report.json',
    artwork: 'New painted artwork based on the best existing painted identity; neutral archived mannequin references are layout guides only, never runtime artwork.', jobs: [] };
  const done = c.provenance.directionalSprites.jobs;
  if (!done.includes(rec.id)) done.push(rec.id);
  count++;
}
manifest.directionalRelease = plan.release;
writeFileSync(path, JSON.stringify(manifest, null, 2) + '\n');
console.log(`Integrated ${count} visually approved directional atlases; ${packing.pendingJobs.length} planned jobs pending.`);
