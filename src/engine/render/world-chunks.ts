import type { Mat4 } from '../math';
export interface WorldChunk { start: number; count: number; min: number[]; max: number[] }
/** One-time spatial packing. Original triangles/materials remain byte-identical;
 * large floors and storm waves have conservative bounds, never centroid-only bounds. */
export function packWorldChunks(data: Float32Array, count: number, cellSize = 32) {
  const buckets = new Map<string, { indices: number[]; min: number[]; max: number[] }>();
  for (let v = 0; v < count; v += 3) {
    const cx=(data[v*11]+data[(v+1)*11]+data[(v+2)*11])/3,
      cy=(data[v*11+1]+data[(v+1)*11+1]+data[(v+2)*11+1])/3,
      cz=(data[v*11+2]+data[(v+1)*11+2]+data[(v+2)*11+2])/3;
    const key=`${Math.floor(cx/cellSize)}:${Math.floor(cy/cellSize)}:${Math.floor(cz/cellSize)}`;
    let bucket=buckets.get(key); if(!bucket){bucket={indices:[],min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};buckets.set(key,bucket);}
    bucket.indices.push(v);
    for(let j=v;j<v+3;j++) for(let axis=0;axis<3;axis++) {
      const value=data[j*11+axis];bucket.min[axis]=Math.min(bucket.min[axis],value);bucket.max[axis]=Math.max(bucket.max[axis],value);
    }
    // The storm shader displaces Y beyond the authored flat water plane.
    if(data[v*11+10]===15){bucket.min[1]=Math.min(bucket.min[1],-16);bucket.max[1]=Math.max(bucket.max[1],16);}
  }
  const packed=new Float32Array(count*11), chunks:WorldChunk[]=[];let offset=0;
  for(const bucket of buckets.values()) {
    const start=offset;
    for(const v of bucket.indices){packed.set(data.subarray(v*11,(v+3)*11),offset*11);offset+=3;}
    chunks.push({start,count:offset-start,min:bucket.min,max:bucket.max});
  }
  return {data:packed,chunks};
}
/** Extract the six homogeneous clip planes once per camera. */
export function frustumPlanes(vp: Mat4) {
  const planes:number[][]=[];
  for(const axis of [0,1,2]) for(const sign of [-1,1]) planes.push([vp[3]+sign*vp[axis],vp[7]+sign*vp[axis+4],vp[11]+sign*vp[axis+8],vp[15]+sign*vp[axis+12]]);
  return planes;
}
export function chunkVisible(chunk: Pick<WorldChunk,'min'|'max'>, planes: readonly number[][]) {
  for(const p of planes) if(p[0]*(p[0]>=0?chunk.max[0]:chunk.min[0])+p[1]*(p[1]>=0?chunk.max[1]:chunk.min[1])+p[2]*(p[2]>=0?chunk.max[2]:chunk.min[2])+p[3]<-0.01)return false;
  return true;
}
