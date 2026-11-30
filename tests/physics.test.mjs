import test from 'node:test';
import assert from 'node:assert/strict';
import { PARAMS,CAPACITIES,defaultConfig,solve,stepFlood,simulate,judge,cargoPosition } from '../src/physics.js';
test('symmetric loading balances; displacement matches mass',()=>{
 const c=defaultConfig(),s=solve(c);assert.ok(Math.abs(s.heelDeg)<1e-6);assert.ok(Math.abs(s.trimDeg)<1e-6);assert.ok(Math.abs(s.displacement*PARAMS.density-s.mass)<.1);assert.ok(s.freeboard>0);
});
test('adding mass increases draft; raising cargo raises CG',()=>{
 const c=defaultConfig(),empty=solve({...c,cargo:[]}),full=solve(c),high=solve({...c,cargo:c.cargo.map(v=>({...v,high:true}))});assert.ok(full.draft>empty.draft);assert.ok(high.cg.y>full.cg.y);assert.equal(full.mass,high.mass);
});
test('moving identical cargo to either side reverses heel',()=>{
 const c=defaultConfig(),right=solve({...c,cargo:c.cargo.map(v=>({...v,side:1}))}),left=solve({...c,cargo:c.cargo.map(v=>({...v,side:-1}))});assert.ok(right.heelDeg>5);assert.ok(left.heelDeg<-5);assert.ok(Math.abs(right.heelDeg+left.heelDeg)<1e-6);assert.equal(right.mass,left.mass);
});
test('render and simulation share unambiguous cargo positions',()=>{
 const c=defaultConfig();c.cargo[1].side=-1;const a=cargoPosition(c.cargo[0],c.cargo),b=cargoPosition(c.cargo[1],c.cargo);assert.notEqual(a.x,b.x);assert.ok(Math.abs((a.x+b.x)/2+6)<1e-10);
});
test('an intact hull admits no water',()=>{
 const c={...defaultConfig(),holeArea:0,walls:Array(5).fill(false)};const s=simulate(c,10);assert.equal(s.waterVolume,0);assert.equal(s.mass,solve(c).mass);
});
test('sealed boundaries contain flooding; opening them spreads it',()=>{
 const c=defaultConfig(),sealed=simulate(c),open=simulate({...c,walls:Array(5).fill(false)});assert.equal(sealed.flooded,1);assert.equal(open.flooded,6);assert.ok(open.waterVolume>sealed.waterVolume);assert.ok(open.draft>sealed.draft);
 for(let i=0;i<6;i++){assert.ok(sealed.water[i]>=0&&sealed.water[i]<=CAPACITIES[i]);assert.ok(open.water[i]>=0&&open.water[i]<=CAPACITIES[i]);}
 assert.ok(Math.abs(sealed.mass-(112000+sealed.waterVolume*1025))<1e-6);assert.ok(judge('damage',sealed,120));assert.equal(judge('damage',open,120),false);
});
test('inter-compartment transfer conserves water when there is no opening',()=>{
 const c={...defaultConfig(),holeArea:0,walls:Array(5).fill(false)},water=[0,0,3,0,0,0],next=stepFlood(c,water,.2);assert.ok(Math.abs(next.reduce((a,b)=>a+b,0)-3)<1e-9);assert.ok(next.every((v,i)=>v>=0&&v<=CAPACITIES[i]));
});
test('half time step gives comparable sealed flooding',()=>{
 const c=defaultConfig(),a=simulate(c,30,.2),b=simulate(c,30,.1);assert.ok(Math.abs(a.waterVolume-b.waterVolume)<.2);assert.ok(Math.abs(a.draft-b.draft)<.01);
});
test('task targets reject empty cargo, incomplete trials, excessive trim',()=>{
 const c=defaultConfig(),s=solve(c);assert.equal(judge('launch',solve({...c,cargo:[]}),12),false);assert.equal(judge('balance',s,12,false),false);assert.equal(judge('damage',s,119),false);assert.equal(judge('damage',{...s,flooded:1,trimDeg:11},120),false);
});
