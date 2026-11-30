import {addBond,localAnchor} from './bonds.js';
import {findBondContact} from './bond-contact.js';
import {makePart,validateDesign} from './design.js';
import {createLoftDesign,layLoft,loftPatterns} from './loft-design.js';
import {defaultSail} from './sail-geometry.js';
import {partSolids} from './structure.js';
import {polyhedron} from './convex.js';
import {partition} from './milling-geometry.js';

export function makeRigSailer({sailClearance=0}={}){
 const d=createLoftDesign();
 d.name='南风 · 双桅试航舟';
 layLoft(d,d.lines,loftPatterns(d.lines).map(p=>p.key));
 const find=key=>d.parts.find(p=>p.id===d.lines.placed[key]);
 const add=(type,name,position,scale,color)=>{
  const p=makePart(type,position);
  Object.assign(p,{name,scale,color});
  d.parts.push(p);
  return p;
 };
 function pin(a,b){
  const contact=findBondContact(d,a.id,b.id,'peg');
  if(!contact)throw Error(`试航样船的 ${a.name} 与 ${b.name} 未贴合`);
  addBond(d,a.id,b.id,{...contact,type:'peg'});
 }
 function fitSeat(seat,boards){
  let pieces=partSolids(seat,d.hull).map(s=>polyhedron(s.vertices,s.faces));
  for(const board of boards)for(const cutter of partSolids(board,d.hull)){
   pieces=pieces.flatMap(p=>{
    if(p.min.some((low,i)=>low>=cutter.max[i]-1e-6||p.max[i]<=cutter.min[i]+1e-6))return [p];
    const {kept,removed}=partition(p,cutter.planes);
    return removed?.volume>1e-10?kept:[p];
   });
  }
  seat.seal={method:'fitted',solids:pieces.map(p=>({vertices:p.vertices.map(v=>localAnchor(seat,v)),faces:p.faces}))};
  seat.type='patch';
 }
 for(const setup of [
  {x:-1.94,name:'主',seat:.22,span:2.28,mast:7.45,sail:[.61,.66,.71],color:'#e9c999'},
  {x:2.0,name:'前',seat:.24,span:2.00,mast:6.45,sail:[.53,.46,.64],color:'#c19469'}
 ]){
  const {x,name,seat,span}=setup;
  const step=add('beam',name+'桅横梁',[x,seat,0],[span/4,.9,1.4],'#6e4c33');
  step.rotation[1]=Math.PI/2;
  const boards=['port','starboard'].flatMap(side=>[0,1].map(i=>find(side+'-'+i)));
  fitSeat(step,boards);
  for(const side of ['port','starboard'])pin(step,find(side+'-0'));
  const mast=add('mast',name+'桅',[x,seat+.216,0],[.86,setup.mast/10,.86],'#6f4e38');
  pin(mast,step);
  const sail=add('sail',name+'帆',[x,2.74+sailClearance,0],setup.sail,setup.color);
  sail.rig={...defaultSail(),clearance:.445};
  const [sx,sy,sz]=sail.position;
  addBond(d,mast.id,sail.id,{type:'rope',pointA:[sx+.162,sy,sz],pointB:[sx+.445*sail.scale[0],sy,sz],area:.055});
 }
 const rudder=add('rudder','艉部转舵',[-6.03,-.48,0],[.60,.84,.65],'#553d2b');
 rudder.rotation[1]=Math.PI/2;
 for(const [y,row] of [[.78,0],[1.07,1],[1.34,2]]){
  const bracket=add('beam','舵承 · '+(row+1),[-5.42625,y-.035,0],[.2325/4,.07/.24,.14/.24],'#544433');
  pin(bracket,find('stern-'+row));
  pin(rudder,bracket);
 }
 return validateDesign(d);
}
