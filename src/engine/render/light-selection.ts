import type { LightU } from './renderer';
/** Stable top-k selection: score each lamp once, instead of sorting the whole
 * sprawling arena with repeated distance/intensity calculations every frame. */
export function nearestLights(lights:readonly LightU[],x:number,z:number,count:number,weighted=true) {
  const selected:LightU[]=[],scores:number[]=[];
  for(const light of lights) {
    const score=((light.x-x)**2+(light.z-z)**2)/(weighted?light.i+.1:1);
    let at=selected.length;
    while(at>0 && score<scores[at-1])at--;
    if(at>=count)continue;
    selected.splice(at,0,light);scores.splice(at,0,score);
    if(selected.length>count){selected.pop();scores.pop();}
  }
  return selected;
}
