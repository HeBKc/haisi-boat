// Geometry-derived displacement for individually assembled timber. No hidden hull.
import {partSolids,attachmentGraph} from './structure.js';
const SEALING=new Set(['panel','beam','bulkhead','patch']);
const cache=new Map();
const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
const extent=b=>[0,1,2].map(i=>b.axes.reduce((v,a,k)=>v+Math.abs(a[i])*b.half[k],0));
const hash=s=>{let n=2166136261;for(const c of s)n=Math.imul(n^c.charCodeAt(0),16777619);return (n>>>0).toString(36);};

function supportBelow([x,y,z],solids,fallback){
 let top=-Infinity,owner=fallback;
 for(const solid of solids){
  if(x<solid.min[0]||x>solid.max[0]||z<solid.min[2]||z>solid.max[2]||solid.min[1]>y||solid.max[1]<=top)continue;
  let low=solid.min[1],high=Math.min(y,solid.max[1]);
  for(const {normal,offset} of solid.planes){
   const limit=offset-normal[0]*x-normal[2]*z;
   if(normal[1]>1e-9)high=Math.min(high,limit/normal[1]);
   else if(normal[1]<-1e-9)low=Math.max(low,limit/normal[1]);
   else if(limit< -1e-8){high=-Infinity;break;}
  }
  if(high>=low-1e-8&&high>top){top=high;owner=solid.id;}
 }
 return owner;
}

export function timberVolume(d,groups){
 if(d.hull.enabled!==false)return {chambers:[],grids:[],volume:0,cells:0,resolution:0};
 groups??=attachmentGraph(d).groups;
 const hasFittedDeck=d.parts.some(p=>p.construction==='deck'&&p.seal?.method==='fitted');
 const key=JSON.stringify([d.parts.filter(p=>SEALING.has(p.type)||hasFittedDeck&&p.type==='mast'),groups]);
 if(cache.has(key))return cache.get(key);
 const chambers=[],grids=[];let cells=0,resolution=0;
 for(const ids of groups){
  const parts=d.parts.filter(p=>ids.includes(p.id)&&SEALING.has(p.type));
  if(parts.length<4)continue;
  // A deck cut to the mast step is sealed by the mast passing through it.
  // Only include masts in a group with a fitted deck so that loose spars and
  // the historical benchmark keep their original hydraulic interpretation.
  const fittedDeck=parts.some(p=>p.construction==='deck'&&p.seal?.method==='fitted');
  const plugs=fittedDeck?d.parts.filter(p=>p.type==='mast'&&ids.includes(p.id)):[];
  const boxes=[...parts,...plugs].flatMap(p=>partSolids(p,d.hull));
  const bounds=[0,1,2].map(i=>[Math.min(...boxes.map(b=>b.center[i]-extent(b)[i])),Math.max(...boxes.map(b=>b.center[i]+extent(b)[i]))]);
  const size=bounds.map(([a,b])=>b-a),h=Math.max(.12,Math.ceil(Math.cbrt(size.reduce((v,x)=>v*(x+.5),1)/180000)*100)/100);
  const origin=bounds.map(([a])=>a-h*1.1),n=size.map(v=>Math.ceil(v/h)+3),[nx,ny,nz]=n,total=nx*ny*nz;
  if(total>300000||ny>2000)continue;
  const index=(x,y,z)=>x+nx*(z+nz*y),position=(x,y,z)=>[x,y,z].map((v,i)=>origin[i]+(v+.5)*h);
  const blocked=new Uint8Array(total),spill=new Int16Array(total).fill(32767);
  // Conservative cell/OBB overlap. Six separating axes, including every board normal.
  for(const b of boxes){const e=extent(b),range=[0,1,2].map(i=>[Math.max(0,Math.floor((b.center[i]-e[i]-origin[i])/h)),Math.min(n[i]-1,Math.floor((b.center[i]+e[i]-origin[i])/h))]);
   for(let y=range[1][0];y<=range[1][1];y++)for(let z=range[2][0];z<=range[2][1];z++)for(let x=range[0][0];x<=range[0][1];x++){
    const p=position(x,y,z);
    if(b.planes.every(plane=>dot(p,plane.normal)<=plane.offset+h*.5*plane.normal.reduce((s,v)=>s+Math.abs(v),0)-1e-5))blocked[index(x,y,z)]=1;
   }
  }
  // Priority flood: lowest water level that can reach each air cell from the sea.
  // Water may enter from sides/bottom and spill over an actual gunwale; no virtual lid.
  const buckets=Array.from({length:ny+1},()=>[]);
  const seed=(x,y,z)=>{const i=index(x,y,z);if(!blocked[i]&&spill[i]>y){spill[i]=y;buckets[y].push(i);}};
  for(let y=0;y<ny;y++){for(let x=0;x<nx;x++){seed(x,y,0);seed(x,y,nz-1);}for(let z=0;z<nz;z++){seed(0,y,z);seed(nx-1,y,z);}}
  for(let z=0;z<nz;z++)for(let x=0;x<nx;x++)seed(x,0,z);
  const neighbours=(i,fn)=>{const y=Math.floor(i/(nx*nz)),r=i-y*nx*nz,z=Math.floor(r/nx),x=r-z*nx;if(x)fn(i-1,y);if(x<nx-1)fn(i+1,y);if(z)fn(i-nx,y);if(z<nz-1)fn(i+nx,y);if(y)fn(i-nx*nz,y-1);if(y<ny-1)fn(i+nx*nz,y+1);};
  for(let level=0;level<ny;level++){const queue=buckets[level];for(let q=0;q<queue.length;q++){const i=queue[q];if(spill[i]!==level)continue;neighbours(i,(j,y)=>{const next=Math.max(level,y);if(!blocked[j]&&spill[j]>next){spill[j]=next;buckets[next].push(j);}});}}
  const seen=new Uint8Array(total),airMask=new Uint8Array(total),regions=[];
  for(let i=0;i<total;i++){
   const layer=Math.floor(i/(nx*nz));if(blocked[i]||seen[i]||spill[i]<=layer)continue;
   const queue=[i];seen[i]=1;let sum=[0,0,0],rim=Infinity;const bins=new Map(),rimCells=[];
   for(let q=0;q<queue.length;q++){const j=queue[q],y=Math.floor(j/(nx*nz)),r=j-y*nx*nz,z=Math.floor(r/nx),x=r-z*nx,p=position(x,y,z);sum=sum.map((v,k)=>v+p[k]);rim=Math.min(rim,spill[j]);
    const binKey=[Math.floor(x/4),Math.floor(y/2),Math.floor(z/4)].join(','),bin=bins.get(binKey)||{position:[0,0,0],count:0};bin.position=bin.position.map((v,k)=>v+p[k]);bin.count++;bins.set(binKey,bin);
    neighbours(j,(next,ly)=>{if(!blocked[next]&&!seen[next]&&spill[next]>ly){seen[next]=1;queue.push(next);}});
   }
   if(queue.length*h**3<.08)continue;
   const top=origin[1]+Math.min(rim,ny-1)*h,center=sum.map(v=>v/queue.length),owner=ids[0],id='timber-'+hash(parts.map(p=>p.id).sort().join('_'))+'-'+chambers.length;
   // Eight points around the cavity catch heel and trim causing over-topping.
   const airBounds=[0,2].map(axis=>{let lo=Infinity,hi=-Infinity;for(const j of queue){const y=Math.floor(j/(nx*nz)),r=j-y*nx*nz,z=Math.floor(r/nx),x=r-z*nx,v=position(x,y,z)[axis];lo=Math.min(lo,v);hi=Math.max(hi,v);}return [lo,hi];});
   for(const x of [airBounds[0][0],center[0],airBounds[0][1]])for(const z of [airBounds[1][0],airBounds[1][1]])rimCells.push([x,top,z]);
   const samples=[...bins.values()].map(b=>{
    const position=b.position.map(v=>v/b.count);
    return {position,volume:b.count*h**3,height:h*2,owner,cavity:id,support:supportBelow(position,boxes,owner)};
   });
   const airCells=new Set(queue),contains=p=>{const cell=p.map((v,i)=>Math.floor((v-origin[i])/h));return cell.every((v,i)=>v>=0&&v<n[i])&&airCells.has(index(...cell));},surface=[];for(const j of queue)airMask[j]=255;
   regions.push({id,cells:Uint32Array.from(queue)});
   for(const cell of queue){const y=Math.floor(cell/(nx*nz)),r=cell-y*nx*nz,z=Math.floor(r/nx),x=r-z*nx,p=position(x,y,z),coord=[x,y,z];for(let axis=0;axis<3;axis++)for(const sign of [-1,1]){const next=[...coord];next[axis]+=sign;if(next[axis]>=0&&next[axis]<n[axis]&&airCells.has(index(...next)))continue;const a=(axis+1)%3,b=(axis+2)%3,corners=[];for(const [u,v] of [[-1,-1],[1,-1],[-1,1],[1,1]]){const q=[...p];q[axis]+=sign*h/2;q[a]+=u*h/2;q[b]+=v*h/2;corners.push(q);}for(const k of [0,1,2,2,1,3])surface.push(...corners[k]);}}
   chambers.push({id,owner,members:[...ids],center,volume:queue.length*h**3,top,rim:rimCells,samples,resolution:h,openTop:rim<32767,contains,surface});
  }
  if(regions.length)grids.push({owner:ids[0],origin,n,resolution:h,data:airMask,blocked,regions});cells+=total;resolution=Math.max(resolution,h);
 }
 const value={chambers,grids,volume:chambers.reduce((v,c)=>v+c.volume,0),cells,resolution};cache.set(key,value);if(cache.size>8)cache.delete(cache.keys().next().value);return value;
}

// Visual sea exclusion includes solid cells bordering the dry space. This avoids
// the external sea appearing on top of thin boards and interior ribs. Physics
// continues to use only the protected air cells above.
export function timberSeaMask(grid){const {n:[nx,ny,nz],data,blocked}=grid,mask=new Uint8Array(data),stride=nx*nz;for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){let inside=false;for(let y=ny-1;y>=0;y--){const i=x+nx*z+stride*y;if(data[i])inside=true;else if(inside&&blocked[i])mask[i]=255;else inside=false;}}for(let y=0;y<ny;y++)for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){const i=x+nx*z+stride*y;if(mask[i]||!blocked[i])continue;if((x&&data[i-1])||(x<nx-1&&data[i+1])||(z&&data[i-nx])||(z<nz-1&&data[i+nx])||(y&&data[i-stride])||(y<ny-1&&data[i+stride]))mask[i]=255;}return mask;}
