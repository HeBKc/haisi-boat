// Shared solid geometry for curved and tapered timber. Units are local metres.
// The cross sections remain parallel. Every segment is a convex, planar-faced solid.
import {applyMilling} from './milling-geometry.js';
import {clipConvex,polyhedron,dot as dot3} from './convex.js';
import {loftStock} from './loft-stock.js';
export const TIMBER_FACES=[[0,3,2,1],[4,5,6,7],[0,4,7,3],[1,2,6,5],[0,1,5,4],[3,7,6,2]];
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const cache=new Map();
export const isTimber=p=>['beam','panel'].includes(p.type);
export const hasTimberShape=p=>isTimber(p)&&p.wood&&(p.wood.loft||(p.wood.bend||[0,0]).some(v=>Math.abs(v)>1e-8)||(p.wood.rake||[0,0]).some(v=>Math.abs(v)>1e-8)||(p.wood.cut||[0,0,0,0]).some(v=>Math.abs(v)>1e-8)||(p.wood.taper||[1,1]).some(v=>Math.abs(v-1)>1e-8)||p.wood.milling?.length>0);
export const scaledWood=p=>({bend:(p.wood?.bend||[0,0]).map((v,i)=>v*p.scale[i+1]),rake:(p.wood?.rake||[0,0]).map((v,i)=>v*p.scale[i+1]),taper:p.wood?.taper||[1,1],cut:(p.wood?.cut||[0,0,0,0]).map((v,i)=>v*p.scale[0]/p.scale[i%2+1]),milling:(p.wood?.milling||[]).map(c=>({...structuredClone(c),affineScale:[...p.scale]})),loft:p.wood?.loft?.map(ring=>ring.map(point=>point.map((v,i)=>v*p.scale[i])))});
export function timberScale(p,axis,value){let max=12;if(isTimber(p)&&p.wood&&axis>0){const shape=Math.max(Math.abs(p.wood.bend?.[axis-1]||0),Math.abs(p.wood.rake?.[axis-1]||0));if(shape)max=Math.min(max,20/shape);}return Math.max(.05,Math.min(max,value));}
export function timberRepeat(p,size,axis,sign=1){const wood={bend:[...(p.wood?.bend||[0,0])],rake:[...(p.wood?.rake||[0,0])],taper:[...(p.wood?.taper||[1,1])],cut:[...(p.wood?.cut||[0,0,0,0])],milling:structuredClone(p.wood?.milling||[])},offset=[0,0,0];if(axis===2){const [a,b]=wood.taper,mean=(a+b)/2,baseWidth=size[2]/p.scale[2];offset[2]=sign*size[2]*mean;wood.bend[1]+=sign*baseWidth*(1-mean);wood.rake[1]+=sign*baseWidth*(b-a);}else if(axis===0){offset[0]=size[0]*sign;offset[1]=wood.rake[0]*p.scale[1]*sign;offset[2]=wood.rake[1]*p.scale[2]*sign;}else offset[1]=size[1]*sign;return {wood,offset};}
export function timberControl(p,size,handle){const w=scaledWood(p);return handle==='mid'?[0,...w.bend]:handle==='end'?[size[0]/2,w.rake[0]/2,w.rake[1]/2]:[-size[0]/2,-w.rake[0]/2,-w.rake[1]/2];}
export function moveTimberControl(p,size,handle,target){const wood={bend:[...(p.wood?.bend||[0,0])],rake:[...(p.wood?.rake||[0,0])],taper:[...(p.wood?.taper||[1,1])],cut:[...(p.wood?.cut||[0,0,0,0])],milling:structuredClone(p.wood?.milling||[])},limit=v=>Math.max(-20,Math.min(20,v)),offset=[0,0,0];if(handle==='mid')wood.bend=[limit(target[1])/p.scale[1],limit(target[2])/p.scale[2]];else{const sign=handle==='end'?1:-1,old=timberControl(p,size,handle),before=scaledWood(p).rake,next=before.map((v,i)=>limit(v+sign*(target[i+1]-old[i+1])));next.forEach((v,i)=>offset[i+1]=(v-before[i])*sign/2);wood.rake=next.map((v,i)=>v/p.scale[i+1]);}return {wood,offset};}

function uncutGeometry(size,wood={}){
 const bend=wood.bend||[0,0],rake=wood.rake||[0,0],taper=wood.taper||[1,1],key=JSON.stringify([size,bend,rake,taper]);if(cache.has(key))return cache.get(key);
 const [length,thickness,width]=size,count=bend.some(v=>Math.abs(v)>1e-8)||rake.some(v=>Math.abs(v)>1e-8)||taper.some(v=>Math.abs(v-1)>1e-8)?16:1;
 const profile=u=>{const q=4*u*(1-u),ratio=taper[0]*(1-u)+taper[1]*u+q*(1-(taper[0]+taper[1])/2);return {x:(u-.5)*length,y:bend[0]*q+rake[0]*(u-.5),z:bend[1]*q+rake[1]*(u-.5),width:width*ratio};};
 const sections=Array.from({length:count+1},(_,i)=>{const p=profile(i/count);return [[p.x,p.y,p.z-p.width/2],[p.x,p.y+thickness,p.z-p.width/2],[p.x,p.y+thickness,p.z+p.width/2],[p.x,p.y,p.z+p.width/2]];});
 const segments=[];let volume=0,first=[0,0,0],second=Array(9).fill(0),arcLength=0;
 for(let i=0;i<count;i++){
  const vertices=[...sections[i],...sections[i+1]],planes=TIMBER_FACES.map(face=>{const n=cross(sub(vertices[face[1]],vertices[face[0]]),sub(vertices[face[2]],vertices[face[0]])),norm=Math.hypot(...n),normal=n.map(v=>v/norm);return {normal,offset:dot(normal,vertices[face[0]])};});
  const a=profile(i/count),b=profile((i+1)/count),dx=b.x-a.x,vol=dx*thickness*(a.width+b.width)/2,alpha=(a.width+2*b.width)/(3*(a.width+b.width)),center=[a.x+dx*alpha,a.y+(b.y-a.y)*alpha+thickness/2,a.z+(b.z-a.z)*alpha];
  const min=[0,1,2].map(k=>Math.min(...vertices.map(v=>v[k]))),max=[0,1,2].map(k=>Math.max(...vertices.map(v=>v[k])));
  const raw=Array(9).fill(0);for(const [t,weight] of [[0,1],[.5,4],[1,1]]){const w=a.width+(b.width-a.width)*t,p=[a.x+dx*t,a.y+(b.y-a.y)*t+thickness/2,a.z+(b.z-a.z)*t],dv=dx/6*thickness*w*weight;for(let j=0;j<3;j++)for(let k=0;k<3;k++)raw[j*3+k]+=dv*(p[j]*p[k]+(j===k?(j===1?thickness**2/12:j===2?w**2/12:0):0));}
  segments.push({vertices,faces:TIMBER_FACES,kinds:[i===0?'start':'internal-start',i===count-1?'end':'internal-end','bottom','top','left','right'],index:i,planes,volume:vol,center,min,max,second:raw});volume+=vol;first=first.map((v,k)=>v+center[k]*vol);second=second.map((v,k)=>v+raw[k]);arcLength+=Math.hypot(dx,b.y-a.y,b.z-a.z);
 }
 const positions=[],indices=[],uv=[];
 // Separate side strips keep sharp timber corners and smooth longitudinal curves.
 for(const [a,b] of [[0,1],[1,2],[2,3],[3,0]]){const start=positions.length/3;sections.forEach((s,i)=>{positions.push(...s[a],...s[b]);uv.push(i/count*3,0,i/count*3,1);});for(let i=0;i<count;i++){const j=start+i*2;indices.push(j,j+1,j+2,j+1,j+3,j+2);}}
 for(const [section,face] of [[sections[0],[0,3,2,1]],[sections.at(-1),[0,1,2,3]]]){const j=positions.length/3;for(const i of face)positions.push(...section[i]);uv.push(0,0,1,0,1,1,0,1);indices.push(j,j+1,j+2,j,j+2,j+3);}
 const vertices=sections.flat(),min=[0,1,2].map(k=>Math.min(...vertices.map(v=>v[k]))),max=[0,1,2].map(k=>Math.max(...vertices.map(v=>v[k])));
 const result={segments,positions,indices,uv,volume,center:first.map(v=>v/volume),second,arcLength,min,max};cache.set(key,result);if(cache.size>160)cache.delete(cache.keys().next().value);return result;
}

const cutCache=new Map();
function beveledGeometry(size,wood={}){
 const stock=uncutGeometry(size,wood),cut=wood.cut||[0,0,0,0];if(!cut.some(v=>Math.abs(v)>1e-10))return stock;
 const key=JSON.stringify([size,wood]);if(cutCache.has(key))return cutCache.get(key);
 const [L,T,W]=size,bend=wood.bend||[0,0],rake=wood.rake||[0,0],taper=wood.taper||[1,1];
 const depth=(Math.abs(cut[0])+Math.abs(cut[2]))*(T+2*Math.abs(bend[0])+Math.abs(rake[0]))+(Math.abs(cut[1])+Math.abs(cut[3]))*(W*Math.max(1,...taper)+2*Math.abs(bend[1])+Math.abs(rake[1]));
 if(!Number.isFinite(depth)||depth>L*.8)throw Error('斜切过深，请减小切角、弧高或木料宽度');
 const planes=[0,1].map(end=>{const sy=cut[end*2],sz=cut[end*2+1],y=(end?1:-1)*rake[0]/2+T/2,z=(end?1:-1)*rake[1]/2,margin=(Math.abs(sy)*T+Math.abs(sz)*W*taper[end])/2;return end?{normal:[1,-sy,-sz],offset:L/2-margin-sy*y-sz*z,kind:'cut-end'}:{normal:[-1,sy,sz],offset:L/2-margin+sy*y+sz*z,kind:'cut-start'};});
 const segments=[];let arcLength=0;
 for(const original of stock.segments){let s=original;for(const p of planes){if(s)s=clipConvex(s,p.normal,p.offset,p.kind);}if(s){s={...s,index:original.index};segments.push(s);}
  const average=v=>v.reduce((a,p)=>a.map((x,i)=>x+p[i]/v.length),[0,0,0]),a=average(original.vertices.slice(0,4)),b=average(original.vertices.slice(4)),delta=b.map((v,i)=>v-a[i]);let lo=0,hi=1;for(const p of planes){const da=dot3(p.normal,a)-p.offset,db=dot3(p.normal,b)-p.offset;if(da>0&&db>0){hi=-1;break;}if((da>0)!==(db>0)){const t=da/(da-db);if(da>0)lo=Math.max(lo,t);else hi=Math.min(hi,t);}}if(hi>lo)arcLength+=Math.hypot(...delta)*(hi-lo);
 }
 const volume=segments.reduce((v,s)=>v+s.volume,0);if(volume<1e-10)throw Error('切削后没有足够的木料');
 const center=[0,1,2].map(i=>segments.reduce((v,s)=>v+s.center[i]*s.volume,0)/volume),second=Array.from({length:9},(_,i)=>segments.reduce((v,s)=>v+s.second[i],0)),positions=[],indices=[],uv=[],present=new Set(segments.map(s=>s.index));
 for(const s of segments)s.faces.forEach((face,f)=>{const kind=s.kinds[f];if(kind==='internal-start'&&present.has(s.index-1)||kind==='internal-end'&&present.has(s.index+1))return;const start=positions.length/3,normal=s.planes[f].normal,axis=Math.abs(normal[1])>Math.abs(normal[2])?2:1;for(const index of face){const p=s.vertices[index];positions.push(...p);uv.push((p[0]/L+.5)*3,p[axis]/(axis===1?T:W));}for(let i=1;i<face.length-1;i++)indices.push(start,start+i,start+i+1);});
 const result={segments,positions,indices,uv,volume,center,second,arcLength,min:[0,1,2].map(i=>Math.min(...segments.map(s=>s.min[i]))),max:[0,1,2].map(i=>Math.max(...segments.map(s=>s.max[i])))};cutCache.set(key,result);if(cutCache.size>80)cutCache.delete(cutCache.keys().next().value);return result;
}

export function timberGeometry(size,wood={}){return applyMilling(wood.loft?loftStock(wood.loft):beveledGeometry(size,wood),wood.milling,size);}
