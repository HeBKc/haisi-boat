import { timberSeaMask } from './timber-volume.js';

const fieldIndex = (x,y,z,nx,nz) => x + nx * (z + nz*y);
const neighbours = [[-1,0,0],[1,0,0],[0,-1,0],[0,1,0],[0,0,-1],[0,0,1]];
export const oceanBoundary = .65;
export const liquidBoundary = .36;
export const waterAtlasChannels = 2;

function paddedRegion(grid, region) {
  const [nx,,nz] = grid.n;
  const coordinates = index => [index % nx, Math.floor(index / (nx*nz)), Math.floor(index / nx) % nz];
  const min = grid.n.map(() => Infinity), max = grid.n.map(() => -Infinity);
  for (const index of region.cells) {
    const p = coordinates(index);
    for (let axis=0; axis<3; axis++) {
      min[axis] = Math.min(min[axis],p[axis]-2);
      max[axis] = Math.max(max[axis],p[axis]+2);
    }
  }
  const dims = max.map((v,i) => v - min[i] + 1);
  const data = new Uint8Array(dims[0] * dims[1] * dims[2]);
  for (const index of region.cells) {
    const p=coordinates(index);
    const local=p.map((v,i)=>v-min[i]);
    data[fieldIndex(...local,dims[0],dims[2])]=255;
    for(const direction of neighbours){
      const at=p.map((v,i)=>v+direction[i]);
      if(!at.every((v,i)=>v>=0&&v<grid.n[i])||!grid.blocked[fieldIndex(...at,nx,nz)])continue;
      const boundary=at.map((v,i)=>v-min[i]);
      data[fieldIndex(...boundary,dims[0],dims[2])]=96;
    }
  }
  return { id:region.id, owner:grid.owner, n:dims, data, resolution:grid.resolution,
    origin:grid.origin.map((v,i) => v+min[i]*grid.resolution) };
}

// Reconstruct continuous boundaries from cells without inventing new chambers.
// A separable kernel suppresses staircase corners before GPU interpolation.
function smoothField(field) {
  const [nx,ny,nz] = field.n;
  let source=field.data, target=new Uint8Array(source.length);
  for (const [axis,stride] of [[0,1],[1,nx*nz],[2,nx]]) {
    for (let y=0; y<ny; y++) for (let z=0; z<nz; z++) for (let x=0; x<nx; x++) {
      const i=fieldIndex(x,y,z,nx,nz), position=axis===0?x:axis===1?y:z;
      const before=position>0?source[i-stride]:0;
      const after=position+1<field.n[axis]?source[i+stride]:0;
      target[i]=Math.round((before+6*source[i]+after)/8);
    }
    // The source mask may be shared with the physics cache.
    if (source===field.data){
      source=target;
      target=new Uint8Array(source.length);
    }else [source,target]=[target,source];
  }
  return { ...field, data:source };
}

export function buildWaterAtlas(grids, maxSize) {
  const sea = [], chambers = new Map();
  const fields = [];
  for (const grid of grids.slice(0,8)) {
    const shell=timberSeaMask(grid);
    // Air defines the protected area. Shell cells only extend the transition
    // into the boards, where the visible hull occludes the sea intersection.
    const data=shell.map((value,i)=>grid.data[i]?255:value?173:0);
    const ocean = smoothField({ owner:grid.owner, n:grid.n, origin:grid.origin,
      resolution:grid.resolution, data, protectedAir:grid.data });
    sea.push(ocean);
    fields.push(ocean);
  }
  // Ocean masks have priority when a large custom blueprint exceeds the GPU limit.
  for (const grid of grids.slice(0,8)) for (const region of grid.regions) fields.push(smoothField(paddedRegion(grid,region)));
  const width=Math.min(maxSize,Math.max(1024,...fields.map(field=>field.n[0])));
  let height=0;
  const used=[];
  for (const field of fields) {
    const [nx,ny,nz]=field.n, columns=Math.floor(width/nx);
    if(!columns)continue;
    const rows=Math.ceil(ny/columns)*nz;
    if(height+rows>maxSize)continue;
    field.offset=height;
    field.columns=columns;
    height+=rows;
    used.push(field);
    if (field.id) chambers.set(field.id,field);
  }
  height=Math.max(1,height);
  const data=new Uint8Array(width*height*waterAtlasChannels);
  for (const field of used) {
    const [nx,ny,nz]=field.n;
    for (let y=0; y<ny; y++) {
      const column=y%field.columns, row=field.offset+Math.floor(y/field.columns)*nz;
      for (let z=0; z<nz; z++) {
        const source=fieldIndex(0,y,z,nx,nz);
        const target=((row+z)*width+column*nx)*waterAtlasChannels;
        for(let x=0;x<nx;x++){
          data[target+x*waterAtlasChannels]=field.data[source+x];
          // Only the sea field needs the unsmoothed protected-air channel.
          data[target+x*waterAtlasChannels+1]=field.protectedAir?.[source+x]??0;
        }
      }
    }
    delete field.data;
    delete field.protectedAir;
  }
  return { width, height, data, sea:sea.filter(field=>field.columns), chambers };
}

// Concentrate the wave mesh around the vessel instead of spreading all
// subdivisions across the horizon. Index connectivity stays unchanged.
export function oceanAxis(segments,spread=900,{nearFraction=.68,middleRange=900}={}) {
  const half=segments/2, near=Math.floor(half*nearFraction), inner=26;
  return Array.from({length:segments+1},(_,i)=>{
    const step=Math.abs(i-half);
    const t=(step-near)/(half-near);
    // Reserve most outer vertices for the visible middle distance. Only the
    // final strip stretches to the horizon; extending the world must not
    // stretch every crest immediately outside the vessel.
    const outer=spread>middleRange?(t<=.78?inner+(middleRange-inner)*(t/.78)**2:
      middleRange+(spread-middleRange)*((t-.78)/.22)**2.5):inner+(spread-inner)*t**2.5;
    const distance=step<=near?inner*step/near:outer;
    return (i<half?-1:1)*distance;
  });
}
