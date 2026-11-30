import * as T from '../vendor/three.module.min.js';
import {partFaces} from './assemblies.js';
import {partSolids} from './structure.js';
import {BOND_TYPES} from './bonds.js';
import {polyhedron,clipConvex,cross} from './convex.js';
const v=a=>new T.Vector3(...a),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),area=p=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0];},0)/2;
function clip(subject,boundary){let result=subject;if(area(boundary)<0)boundary=[...boundary].reverse();for(let i=0;i<boundary.length;i++){const a=boundary[i],b=boundary[(i+1)%boundary.length],side=p=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]),next=[];for(let j=0;j<result.length;j++){const p=result[j],q=result[(j+1)%result.length],dp=side(p),dq=side(q);if(dp>=-1e-9)next.push(p);if((dp>=0)!==(dq>=0)){const t=dp/(dp-dq);next.push(p.map((x,k)=>x+(q[k]-x)*t));}}result=next;if(!result.length)break;}return result;}
export function faceContact(a,b,tolerance=.012){if(dot(a.normal,b.normal)>-.98)return null;const n=v(a.normal),u=v(a.tangent),w=new T.Vector3().crossVectors(n,u).normalize(),origin=v(a.center),project=p=>{const r=v(p).sub(origin);return [r.dot(u),r.dot(w)];},overlap=clip(a.vertices.map(project),b.vertices.map(project));if(overlap.length<3)return null;const overlapArea=Math.abs(area(overlap));if(overlapArea<1e-6)return null;let centroid=[0,0],signed=0;for(let i=0;i<overlap.length;i++){const p=overlap[i],q=overlap[(i+1)%overlap.length],cross=p[0]*q[1]-q[0]*p[1];signed+=cross;centroid=centroid.map((x,k)=>x+(p[k]+q[k])*cross);}centroid=centroid.map(x=>x/(3*signed));const pa=origin.addScaledVector(u,centroid[0]).addScaledVector(w,centroid[1]),gap=v(b.normal).dot(v(b.center).sub(pa))/v(b.normal).dot(n);if(Math.abs(gap)>tolerance+1e-7)return null;return {a:a.part,b:b.part,pointA:pa.toArray(),pointB:pa.clone().addScaledVector(n,gap).toArray(),area:overlapArea,gap:Math.abs(gap),normal:a.normal};}
export function findBondContact(d,aId,bId,type='glue',{wholeSeam=false}={}){
 const a=d.parts.find(p=>p.id===aId),b=d.parts.find(p=>p.id===bId);if(!a||!b||a===b)return null;const tolerance=BOND_TYPES[type]?.gap??.012;let best=null;
 const gapLimit=wholeSeam?1e-6:tolerance;
 const exterior=p=>partFaces(p,d.hull).filter(f=>f.kind!=='loft-internal').map(face=>{
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(const vertex of face.vertices)for(let i=0;i<3;i++){
   min[i]=Math.min(min[i],vertex[i]);
   max[i]=Math.max(max[i],vertex[i]);
  }
  return {face,min,max};
 });
 const padding=gapLimit+1e-7;
 const seam=[],facesB=exterior(b);
 for(const x of exterior(a))for(const y of facesB){
  // Any accepted pair has one point on each polygon, separated by at most the gap.
  if(x.min[0]>y.max[0]+padding||y.min[0]>x.max[0]+padding||
     x.min[1]>y.max[1]+padding||y.min[1]>x.max[1]+padding||
     x.min[2]>y.max[2]+padding||y.min[2]>x.max[2]+padding)continue;
  const c=faceContact(x.face,y.face,gapLimit);
  if(c&&(!best||c.area>best.area))best=c;
  if(c&&wholeSeam)seam.push(c);
 }
 if(wholeSeam){
  if(!seam.length)return null;
  const area=seam.reduce((sum,c)=>sum+c.area,0);
  const center=[0,1,2].map(i=>seam.reduce((sum,c)=>sum+c.pointA[i]*c.area,0)/area);
  const distance=c=>Math.hypot(...c.pointA.map((x,i)=>x-center[i]));
  // A centroid of twisted faces can sit outside the actual wood. Use a real face anchor.
  const anchor=seam.reduce((closest,c)=>distance(c)<distance(closest)?c:closest,best);
  return {...anchor,area};
 }
 if(best||!['mortise','peg'].includes(type))return best;
 // Embedded timber may be joined by a peg or by the rigid mortise approximation.
 for(const x of partSolids(a,d.hull))for(const y of partSolids(b,d.hull)){if([0,1,2].some(i=>x.min[i]>y.max[i]||y.min[i]>x.max[i]))continue;let solid=polyhedron(x.vertices,x.faces);for(const p of y.planes){solid=solid&&clipConvex(solid,p.normal,p.offset,'joint');if(!solid)break;}if(solid?.volume>1e-7){const dims=solid.max.map((x,i)=>x-solid.min[i]).sort((a,b)=>a-b);return {a:aId,b:bId,pointA:solid.center,pointB:solid.center,area:Math.max(.00001,dims[0]*dims[1]),gap:0,embedded:true,normal:[0,1,0]};}}
 return null;
}

export function embeddedFaceContact(part,other,hull,solids){
 let totalArea=0;
 let anchor=null;
 let largestArea=0;
 for(const face of partFaces(part,hull)){
  if(face.kind==='loft-internal'||face.kind==='partition')continue;
  const {vertices}=face;
  const bounds=[0,1,2].map(axis=>{
   const coordinates=vertices.map(p=>p[axis]);
   return [Math.min(...coordinates),Math.max(...coordinates)];
  });
  for(const solid of solids){
   if(bounds.some(([lo,hi],axis)=>hi<solid.min[axis]||lo>solid.max[axis]))continue;
   let polygon=vertices;
   for(const plane of solid.planes){
    // Clipping to the interior avoids counting shared tetrahedron faces twice.
    const inside=point=>dot(plane.normal,point)-plane.offset+1e-7;
    const clipped=[];
    for(let i=0;i<polygon.length;i++){
     const a=polygon[i],b=polygon[(i+1)%polygon.length],da=inside(a),db=inside(b);
     if(da<=0)clipped.push(a);
     if((da<=0)!==(db<=0))clipped.push(a.map((x,j)=>x+(b[j]-x)*da/(da-db)));
    }
    polygon=clipped;
    if(polygon.length<3)break;
   }
   if(polygon.length<3)continue;
   let patchArea=0;
   const origin=polygon[0];
   for(let i=1;i<polygon.length-1;i++){
    const a=polygon[i].map((x,j)=>x-origin[j]),b=polygon[i+1].map((x,j)=>x-origin[j]);
    patchArea+=Math.hypot(...cross(a,b))/2;
   }
   totalArea+=patchArea;
   if(patchArea>largestArea){
    largestArea=patchArea;
    anchor=origin.map((_,i)=>polygon.reduce((sum,p)=>sum+p[i],0)/polygon.length);
   }
  }
 }
 return anchor?{a:part.id,b:other.id,pointA:anchor,pointB:anchor,area:totalArea,gap:0}:null;
}
