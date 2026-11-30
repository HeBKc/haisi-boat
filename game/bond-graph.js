import {bondState} from './bonds.js';
import {partMass,partDimensions} from './design.js';
// Keep redundant joints as real edges, so cutting one does not erase another path.
export function explicitGraph(d,{nodes,byId,boxes,candidates}){
 const raw=(d.bonds||[]).map(b=>({b,state:bondState(d,b)})).filter(x=>x.state.active),links=new Map(nodes.map(id=>[id,[]]));
 for(const {b} of raw){links.get(b.a)?.push(b.b);links.get(b.b)?.push(b.a);}
 const groups=[],parents=new Map(),depth=new Map(),seen=new Set(),starts=[...nodes].sort((a,b)=>a==='hull'?-1:b==='hull'?1:partMass(byId.get(b),d.hull)-partMass(byId.get(a),d.hull));
 for(const start of starts){if(seen.has(start))continue;const members=[],queue=[start];seen.add(start);depth.set(start,0);while(queue.length){const id=queue.shift();members.push(id);for(const next of links.get(id)||[])if(!seen.has(next)){seen.add(next);depth.set(next,depth.get(id)+1);parents.set(next,id);queue.push(next);}}groups.push(members);}
 const partOrder=new Map(nodes.map((id,index)=>[id,index]));
 const edges=raw.map(({b,state})=>{const reverse=depth.get(b.a)>depth.get(b.b)||depth.get(b.a)===depth.get(b.b)&&partOrder.get(b.a)>partOrder.get(b.b),a=reverse?b.b:b.a,c=reverse?b.a:b.b;return {id:b.id,a,b:c,type:b.type,capacity:b.strength*1000,radius:Math.max(.12,Math.sqrt(b.area/Math.PI)),point:state.point};});
 const score=g=>g.reduce((sum,id)=>{const p=byId.get(id);return p?sum+partDimensions(p,d.hull).reduce((v,x)=>v*x,1)*Math.max(1,1025-p.density):sum;},0),root=groups.find(g=>g.includes('hull'))||groups.slice().sort((a,b)=>score(b)-score(a))[0]||[];
 return {nodes,edges,groups,parents,candidates,root,loose:d.parts.filter(p=>!root.includes(p.id)).map(p=>p.id),collisions:[],inactiveBonds:(d.bonds||[]).filter(b=>!raw.some(x=>x.b===b)).map(b=>b.id)};
}
