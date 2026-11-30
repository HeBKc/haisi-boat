import { partSolids, solidGap } from './structure.js';
import { bondState } from './bonds.js';
import { polyhedron } from './convex.js';
import { partition } from './milling-geometry.js';

const structure = new Set(['panel','beam','bulkhead','patch','mast','rudder','float','sail']);
const axes=[0,1,2];

export function checkAssembly(design,tolerance=.001){
  const members=design.parts.filter(p=>structure.has(p.type)).map(part=>{
    const solids=partSolids(part,design.hull);
    return {
      id:part.id,solids,
      min:axes.map(i=>solids.reduce((v,s)=>Math.min(v,s.min[i]),Infinity)),
      max:axes.map(i=>solids.reduce((v,s)=>Math.max(v,s.max[i]),-Infinity)),
    };
  }).sort((a,b)=>a.min[0]-b.min[0]);
  const overlap=(a,b)=>axes.every(i=>Math.min(a.max[i],b.max[i])-Math.max(a.min[i],b.min[i])>tolerance);
  const penetrations=[];
  let checks=0,truncated=false;
  scan: for(let i=0;i<members.length;i++){
    const a=members[i];
    for(let j=i+1;j<members.length;j++){
      const b=members[j];
      if(b.min[0]>=a.max[0]-tolerance)break;
      if(!overlap(a,b))continue;
      let depth=tolerance,point;
      for(const x of a.solids)for(const y of b.solids){
        if(!overlap(x,y))continue;
        if(++checks>20000){truncated=true;break scan;}
        const candidate=-solidGap(x,y);
        if(candidate<=depth)continue;
        const stock=polyhedron(x.vertices,x.faces,x.kinds);
        const intersection=stock&&partition(stock,y.planes).removed;
        if(!intersection||intersection.volume<=1e-8)continue;
        depth=candidate;
        point=intersection.center;
      }
      if(point)penetrations.push({a:a.id,b:b.id,depth,point});
    }
  }
  const inactive=[];
  for(const bond of design.bonds||[]){
    const state=bondState(design,bond);
    if(!state.active)inactive.push({a:bond.a,b:bond.b,reason:state.reason});
  }
  return {penetrations:penetrations.sort((a,b)=>b.depth-a.depth),inactive,memberCount:members.length,truncated};
}
