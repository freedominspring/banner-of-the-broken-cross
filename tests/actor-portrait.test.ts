import {describe,it,expect} from 'vitest';
import {actorPortraitPath} from '../src/game/render/actor-portrait';
describe('cover-faithful portrait routing',()=>{
 it('uses current painted identities only for Christian and Natalie',()=>{
  expect(actorPortraitPath('christian')).toBe('./sprites/portraits/christian.png');
  expect(actorPortraitPath('natalie')).toBe('./sprites/portraits/natalie.png');
  for(const id of ['wayward','edmund','bard','aseel','kayfa','stone','amara','walter'])expect(actorPortraitPath(id)).toBe(`./models/portraits/${id}.png`);
 });
});
