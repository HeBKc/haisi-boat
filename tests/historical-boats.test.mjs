import test from 'node:test';
import assert from 'node:assert/strict';
import { historicalBoats, makeHistoricalHull } from '../game/historical-boats.js';
import { attachmentGraph, partSolids, solidGap } from '../game/structure.js';
import { bondState, cleanBonds } from '../game/bonds.js';
import { inspectSeams } from '../game/seams.js';
import { timberVolume } from '../game/timber-volume.js';
import { SeaTrial } from '../game/simulation.js';
import { installFitted } from '../game/fitted-construction.js';
import { checkAssembly } from '../game/assembly-check.js';
import { validateDesign } from '../game/design.js';

for (const ship of historicalBoats) test(ship.id + ' shell matches documented bounds and joins without penetration', () => {
  const design=makeHistoricalHull(ship);
  const parts=design.parts.map(p=>partSolids(p,design.hull));
  const solids=parts.flat();
  const extent=axis=>Math.max(...solids.map(s=>s.max[axis]))-Math.min(...solids.map(s=>s.min[axis]));
  assert.ok(Math.abs(extent(0)-ship.length)<1e-6);
  assert.ok(Math.abs(extent(2)-ship.beam)<1e-6);
  assert.equal(attachmentGraph(design).groups.length,1);
  assert.ok(design.bonds.every(bond=>bondState(design,bond).active));
  for(let i=0;i<parts.length;i++)for(let j=i+1;j<parts.length;j++){
    for(const a of parts[i])for(const b of parts[j]){
      if(a.min.some((v,k)=>v>b.max[k]||b.min[k]>a.max[k]))continue;
      assert.ok(solidGap(a,b)>=-1e-6,design.parts[i].name+' / '+design.parts[j].name);
    }
  }
});

test('assembly inspection locates embedded frames and invalidated joints',()=>{
  const ship=historicalBoats[0];
  const design=makeHistoricalHull(ship);
  assert.deepEqual(checkAssembly(design).penetrations,[]);
  const fitted=installFitted(design,{kind:'frame',at:(12/13-.5)*ship.length,thickness:.12,depth:.28});
  const ids=new Set(fitted.map(p=>p.id));
  const report=checkAssembly(design);
  assert.ok(report.penetrations.some(row=>row.depth>.01&&(ids.has(row.a)||ids.has(row.b))));
  assert.deepEqual(report.inactive,[]);
  const fixed=design.parts.find(part=>part.id===fitted[0].id);
  fixed.position[1]+=1;
  assert.ok(checkAssembly(design).inactive.some(row=>row.a===fixed.id||row.b===fixed.id));
});

test('Houzhu inner transom stays attached across serialization and initial loading',()=>{
  const design=validateDesign(JSON.parse(JSON.stringify(makeHistoricalHull(historicalBoats[0]))));
  const covers=design.parts.filter(part=>part.name.startsWith('艉部薄护板'));
  assert.equal(covers.length,7);
  for(const cover of covers)assert.ok(design.bonds.some(bond=>bond.b===cover.id&&bondState(design,bond).active));
  const face=design.lines.stations[0].x-design.lines.thickness;
  for(const row of [1,2,3]){
    const outer=design.parts.find(part=>part.id===design.lines.placed['stern-'+row]);
    const solids=partSolids(outer,design.hull);
    const woodAt=(x,z)=>solids.some(solid=>solid.planes.every(({normal,offset})=>
      normal[0]*x+normal[1]*outer.position[1]+normal[2]*z<=offset+1e-8));
    assert.equal(woodAt(face+.04,0),false);
    assert.equal(woodAt(face+.04,.14),true);
    assert.equal(woodAt(face+.13,0),true);
  }
  const inner=design.parts.filter(part=>part.name.startsWith('艉板内层'));
  assert.equal(inner.length,2);
  const names=new Map(design.parts.map(part=>[part.id,part.name]));
  for(const timber of inner){
    const neighbors=design.bonds.flatMap(bond=>bond.a===timber.id?[bond.b]:bond.b===timber.id?[bond.a]:[]).map(id=>names.get(id));
    assert.ok(neighbors.some(name=>name.includes('舷 · 第 1 道板')));
    assert.ok(neighbors.some(name=>name.startsWith('艉封板')));
  }
  const trial=new SeaTrial(design,{wind:0,windAngle:90,wave:0});
  for(let i=0;i<60;i++)trial.step(1/60);
  assert.equal(trial.broken.size,0);
  assert.equal(trial.groups.length,1);
  assert.equal(trial.metrics.water,0);
});

test('trimmed Houzhu frames fit the shell and keep valid contacts across export',()=>{
  const ship=historicalBoats[0];
  for(const at of [0,(12/13-.5)*ship.length]){
    const design=makeHistoricalHull(ship);
    const frames=installFitted(design,{kind:'frame',at,thickness:.12,depth:.28,trim:true});
    assert.equal(frames.length,3);
    const loaded=validateDesign(JSON.parse(JSON.stringify(design)));
    const result=checkAssembly(loaded);
    assert.equal(result.truncated,false);
    assert.deepEqual(result.penetrations,[]);
    assert.deepEqual(result.inactive,[]);
    assert.equal(attachmentGraph(loaded).groups.length,1);
  }
});

test('historical hull trial is invariant under renaming part and joint IDs',()=>{
  const ship=historicalBoats.find(row=>row.id==='xiaobaijiao');
  const design=makeHistoricalHull(ship);
  const renamed=structuredClone(design);
  const ids=new Map(renamed.parts.map((part,i)=>[part.id,String(999-i)]));
  for(const part of renamed.parts)part.id=ids.get(part.id);
  for(const [i,bond] of renamed.bonds.entries()){
    bond.id='renamed-'+i;
    bond.a=ids.get(bond.a);
    bond.b=ids.get(bond.b);
  }
  for(const key of Object.keys(renamed.lines.placed))renamed.lines.placed[key]=ids.get(renamed.lines.placed[key]);
  const run=blueprint=>{
    const s=new SeaTrial(blueprint,{wind:0,windAngle:0,wave:0});
    for(let i=0;i<180;i++)s.step(1/60);
    return {position:s.position,water:s.metrics.water,broken:s.graph.edges.map(edge=>s.broken.has(edge.id))};
  };
  const baseline=run(design);
  assert.deepEqual(baseline,run(renamed));
  assert.ok(baseline.broken.length>0);
  assert.ok(baseline.broken.every(failed=>!failed));
  assert.equal(baseline.water,0);
});

test('Xiaobaijiao displacement samples identify multiple supporting shell planks',()=>{
  const ship=historicalBoats.find(row=>row.id==='xiaobaijiao');
  const design=makeHistoricalHull(ship);
  const samples=timberVolume(design).chambers.flatMap(chamber=>chamber.samples);
  const shell=new Set(design.parts.map(part=>part.id));
  assert.ok(new Set(samples.map(sample=>sample.support)).size>3);
  assert.ok(samples.every(sample=>shell.has(sample.support)));
});

test('Shinan seven fitted bulkheads make eight physical holds',()=>{
  const ship=historicalBoats.find(ship=>ship.id==='shinan');
  const design=validateDesign(JSON.parse(JSON.stringify(makeHistoricalHull(ship))));
  const trial=new SeaTrial(design,{wind:0,windAngle:90,wave:0});
  const holds=trial.timber.chambers;
  assert.equal(holds.length,8);
  assert.ok(holds.every(hold=>hold.openTop));
  const stations=[-Infinity,-9,-6,-3,.25,3,6,9,Infinity];
  for(let i=1;i<stations.length;i++)assert.equal(
    holds.filter(hold=>hold.center[0]>stations[i-1]&&hold.center[0]<stations[i]).length,1
  );
});

test('Wando has five flat bottom strakes and two fitted L-shaped chines',()=>{
  const design=makeHistoricalHull(historicalBoats.find(ship=>ship.id==='wando'));
  const bottom=design.parts.filter(part=>part.name.startsWith('纵向底板'));
  const chines=design.parts.filter(part=>part.name.includes('L 形舭部纵材'));
  assert.equal(bottom.length,5);
  assert.equal(chines.length,2);
  const beams=design.parts.filter(part=>part.name.startsWith('横向贯梁'));
  assert.equal(beams.length,3);
  for(const beam of beams){
    const linked=design.bonds.filter(bond=>bond.type==='mortise'&&[bond.a,bond.b].includes(beam.id));
    assert.equal(linked.length,2);
    assert.ok(linked.every(bond=>bondState(design,bond).active));
  }
  assert.deepEqual(bottom[2].wood.milling.map(cut=>[cut.kind,cut.size]),[
    ['pocket',[.16,.05,.05]],['pocket',[.16,.05,.05]],
  ]);
  assert.ok(bottom.every(part=>Math.min(...partSolids(part,design.hull).map(solid=>solid.min[1]))===0));
  const centerSolids=partSolids(bottom[2],design.hull);
  for(const cut of bottom[2].wood.milling){
    const [x,y,z]=cut.center;
    const contains=height=>centerSolids.some(solid=>solid.planes.every(({normal,offset})=>
      normal[0]*x+normal[1]*height+normal[2]*z<=offset+1e-8));
    assert.equal(contains(y),false);
    assert.equal(contains(y-.04),true);
  }
  for(const chine of chines){
    assert.ok(design.bonds.some(bond=>[bond.a,bond.b].includes(chine.id)
      && bottom.some(part=>[bond.a,bond.b].includes(part.id))));
  }
  const trial=new SeaTrial(design,{wind:0,windAngle:90,wave:0});
  assert.equal(trial.timber.chambers.length,1);
  assert.equal(trial.timber.chambers[0].openTop,true);
  assert.equal(inspectSeams(design).leaks.length,0);
  design.parts=design.parts.filter(part=>part.id!==beams[1].id);
  cleanBonds(design);
  const {leaks}=inspectSeams(design);
  assert.equal(leaks.length,2);
  assert.ok(leaks.every(leak=>leak.kind==='hull'&&leak.opening));
  assert.ok(leaks[0].center[2]*leaks[1].center[2]<0);
  const opened=new SeaTrial(design,{wind:0,windAngle:90,wave:0});
  assert.equal(opened.seamHoles.length,2);
  assert.ok(opened.seamHoles.every(hole=>opened.world(hole.local,hole.owner)[1]>0));
  opened.step(1/60);
  assert.equal(opened.metrics.water,0);
  // Prescribe a lower pose to isolate water head at the openings.
  const apertureBottom=Math.min(...opened.seamHoles.flatMap(hole=>
    hole.aperture.map(point=>opened.world(point,hole.owner)[1])));
  opened.root.body.position.y-=apertureBottom+.015;
  assert.ok(opened.seamHoles.every(hole=>opened.world(hole.local,hole.owner)[1]>0));
  opened.step(1/60);
  assert.ok(opened.metrics.water>0);
});

test('Zhangwan canal boat retains eight open bays and a continuous flat bottom in trial',()=>{
  const design=makeHistoricalHull(historicalBoats.find(row=>row.id==='zhangwan-two'));
  const bottom=design.parts.filter(part=>part.name.startsWith('平底纵板'));
  assert.equal(bottom.length,4);
  assert.ok(bottom.flatMap(part=>partSolids(part,design.hull)).every(solid=>Math.abs(solid.min[1])<1e-8));
  const trial=new SeaTrial(design,{wind:0,windAngle:0,wave:0});
  assert.equal(trial.timber.chambers.length,8);
  assert.ok(trial.timber.chambers.every(chamber=>chamber.openTop));
  for(let i=0;i<600;i++)trial.step(1/60);
  assert.equal(trial.broken.size,0);
  assert.equal(trial.groups.length,1);
  assert.equal(trial.metrics.water,0);
  const side=design.parts.find(part=>part.name==='左舷板 1');
  const station=-2,outer=-(1.1-.17*(station+6.33)/12.66);
  const breach=[station,.106,outer];
  assert.ok(trial.world(breach,side.id)[1]<0);
  assert.equal(trial.hole(breach,.045,side.id),true);
  for(let i=0;i<600;i++)trial.step(1/60);
  const wet=[...trial.timberWater.values()].filter(volume=>volume>1e-4);
  assert.equal(wet.length,1);
  assert.ok(wet[0]>.01);
  assert.equal(trial.broken.size,0);
});

