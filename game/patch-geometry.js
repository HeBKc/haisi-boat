import {polyhedron,convexSamples} from './convex.js';
const cache=new Map();
export function validatePatch(p){
 const solids=p.seal?.solids;if(p.type!=='patch'||!Array.isArray(solids)||!solids.length||solids.length>(p.seal.method==='fitted'?256:64))throw Error('补片实体无效');
 for(const s of solids){if(!Array.isArray(s.vertices)||s.vertices.length<4||s.vertices.length>64||!s.vertices.every(v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<=80))||!Array.isArray(s.faces)||s.faces.length<4||s.faces.length>64||!s.faces.every(f=>Array.isArray(f)&&f.length>=3&&f.length<=64&&new Set(f).size===f.length&&f.every(i=>Number.isInteger(i)&&i>=0&&i<s.vertices.length)))throw Error('补片顶点或面无效');const edges=new Map();for(const f of s.faces)for(let i=0;i<f.length;i++){const a=f[i],b=f[(i+1)%f.length],key=[a,b].sort((x,y)=>x-y).join(':'),e=edges.get(key)||[0,0];e[0]++;e[1]+=a<b?1:-1;edges.set(key,e);}if([...edges.values()].some(([count,balance])=>count!==2||balance!==0))throw Error('补片表面未闭合');const g=polyhedron(s.vertices,s.faces);if(!g||!Number.isFinite(g.volume)||g.planes.some(p=>Math.hypot(...p.normal)<.99||s.vertices.some(v=>v.reduce((n,x,i)=>n+x*p.normal[i],0)>p.offset+1e-7)))throw Error('补片必须是外向闭合凸实体');}
 return patchGeometry(p);
}
export function patchGeometry(p,scaled=true){
 const scale=scaled?p.scale:[1,1,1],key=JSON.stringify([p.seal,scale]);if(cache.has(key))return cache.get(key);
 const segments=p.seal.solids.map(s=>{const g=polyhedron(s.vertices.map(v=>v.map((x,i)=>x*scale[i])),s.faces,s.faces.map(()=> 'patch'));if(!g)throw Error('补片体积无效');g.clipped=true;return g;}),volume=segments.reduce((n,s)=>n+s.volume,0),center=[0,1,2].map(i=>segments.reduce((n,s)=>n+s.volume*s.center[i],0)/volume),second=Array.from({length:9},(_,i)=>segments.reduce((n,s)=>n+s.second[i],0)),min=[0,1,2].map(i=>Math.min(...segments.map(s=>s.min[i]))),max=[0,1,2].map(i=>Math.max(...segments.map(s=>s.max[i]))),positions=[],indices=[],uv=[];
 for(const s of segments)for(const f of s.faces){const start=positions.length/3;for(const i of f){positions.push(...s.vertices[i]);uv.push(s.vertices[i][0],s.vertices[i][2]);}for(let i=1;i<f.length-1;i++)indices.push(start,start+i,start+i+1);}
 const value={segments,volume,center,second,min,max,positions,indices,uv};cache.set(key,value);if(cache.size>100)cache.delete(cache.keys().next().value);return value;
}
// The repair is a compound of two triangular prisms, retaining a twisted seam.
export function prismFromTriangle(triangle,normal,thickness){const half=normal.map(x=>x*thickness/2),vertices=[...triangle.map(p=>p.map((x,i)=>x-half[i])),...triangle.map(p=>p.map((x,i)=>x+half[i]))],faces=[[0,2,1],[3,4,5],[0,1,4,3],[1,2,5,4],[2,0,3,5]];let solid=polyhedron(vertices,faces);if(!solid){for(const f of faces)f.reverse();solid=polyhedron(vertices,faces);}return solid?{vertices,faces}:null;}
