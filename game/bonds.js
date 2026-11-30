import * as T from '../vendor/three.module.min.js';
import {uid,partCenter} from './design.js';
import {partSolids} from './structure.js';
export const BOND_TYPES={
 glue:{name:'动物胶',stress:1_200_000,gap:.012,description:'贴合面胶合；适合窄缝，承载随胶合面积变化。'},
 mortise:{name:'榫卯',stress:4_000_000,gap:.04,description:'榫接承载模型，适合梁柱和骨架。'},
 peg:{name:'木销',stress:2_500_000,gap:.03,description:'销接承载模型，适合船板与肋骨。'},
 rope:{name:'绳扎',stress:700_000,gap:.12,description:'柔性材料的固定接合近似，承载较低。'},
 legacy:{name:'原有固定接合',stress:5_000_000,gap:.3,description:'保留旧版已有的接合强度。'}
};
const v=a=>new T.Vector3(...a),q=p=>new T.Quaternion().setFromEuler(new T.Euler(...p.rotation,'YZX'));
export function localAnchor(p,point){return v(point).sub(v(p.position)).applyQuaternion(q(p).invert()).divide(v(p.scale)).toArray();}
export function worldAnchor(p,anchor){return v(anchor).multiply(v(p.scale)).applyQuaternion(q(p)).add(v(p.position)).toArray();}
function supported(d,p,point,tolerance){return partSolids(p,d.hull).some(s=>s.planes.every(plane=>plane.normal.reduce((x,n,i)=>x+n*point[i],0)<=plane.offset+tolerance));}
const hullPart={id:'hull',position:[0,0,0],rotation:[0,0,0],scale:[1,1,1]};
const entity=(d,id)=>id==='hull'?(d.hull.enabled!==false?hullPart:null):d.parts.find(p=>p.id===id);
export function bondState(d,b){const a=entity(d,b.a),c=entity(d,b.b);if(!a||!c)return {active:false,reason:'部件缺失或船壳关闭',gap:Infinity};const pa=worldAnchor(a,b.anchorA),pb=worldAnchor(c,b.anchorB),gap=v(pa).distanceTo(v(pb)),t=BOND_TYPES[b.type];if(!t)return {active:false,reason:'结合方式无效',gap};if(gap>Math.max(.003,t.gap))return {active:false,reason:'结合面已离开',gap};if(b.type!=='legacy'&&(a.id!=='hull'&&!supported(d,a,pa,.008)||c.id!=='hull'&&!supported(d,c,pb,.008)))return {active:false,reason:'加工后接合位置已无材料',gap};return {active:true,reason:'已结合',gap,point:pa.map((x,i)=>(x+pb[i])/2)};}
export function bondComponents(d){const links=new Map(d.parts.map(p=>[p.id,[]]));for(const b of d.bonds||[])if(bondState(d,b).active){links.get(b.a)?.push(b.b);links.get(b.b)?.push(b.a);}const result=[],seen=new Set();for(const p of d.parts){if(seen.has(p.id))continue;const members=[],queue=[p.id];seen.add(p.id);while(queue.length){const id=queue.pop();members.push(id);for(const n of links.get(id)||[])if(!seen.has(n)){seen.add(n);queue.push(n);}}result.push(members);}return result;}
export function addBond(d,aId,bId,{type='glue',pointA,pointB,area=.015,strength}={}){const a=entity(d,aId),b=entity(d,bId);if(!a||!b||a===b||!BOND_TYPES[type])throw Error('请选择两个不同的结构');const pa=pointA||(aId==='hull'?[0,0,0]:partCenter(a,d.hull)),pb=pointB||(bId==='hull'?[0,0,0]:partCenter(b,d.hull)),bond={id:uid(),a:aId,b:bId,type,anchorA:localAnchor(a,pa),anchorB:localAnchor(b,pb),area:Math.max(.00001,area),strength:strength??Math.max(1,area*BOND_TYPES[type].stress/1000)};if(!Number.isFinite(bond.area)||bond.area>10000||!Number.isFinite(bond.strength)||bond.strength<1||bond.strength>1000000)throw Error('接合面积或承载力超出范围');if(type!=='legacy'){const state=bondState(d,bond);if(!state.active)throw Error(state.reason+'；请先用接合面对接工具贴合');}d.bonds??=[];const old=d.bonds.findIndex(x=>x.a===aId&&x.b===bId||x.a===bId&&x.b===aId);if(old>=0)d.bonds.splice(old,1);d.bonds.push(bond);d.bondMode=true;return bond;}
export function migrateBonds(d,graph){if(d.bondMode)return;d.bonds=[];for(const e of graph.edges)addBond(d,e.a,e.b,{type:'legacy',pointA:e.point,pointB:e.point,area:.03,strength:e.capacity/1000});d.bondMode=true;}
export function cleanBonds(d){const ids=new Set(['hull',...d.parts.map(p=>p.id)]);if(d.bonds)d.bonds=d.bonds.filter(b=>ids.has(b.a)&&ids.has(b.b));}
