import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRigSailer} from '../game/rig-starter.js';
import {copy,partDimensions,validateDesign} from '../game/design.js';
import {installFitted,planFitted} from '../game/fitted-construction.js';
import {addCutter} from '../game/milling.js';
import {inspectSeams,repairSeams} from '../game/seams.js';
import {SeaTrial} from '../game/simulation.js';
import {timberVolume} from '../game/timber-volume.js';

test('fitting uses the transformed shell, and an invalid placement leaves the design intact',()=>{
 const design=makeRigSailer();
 const original=planFitted(design,{kind:'bulkhead',at:0});
 const width=parts=>parts.reduce((total,part)=>total+partDimensions(part,design.hull)[2],0);
 for(const part of design.parts){part.position[2]*=1.25;part.scale[2]*=1.25;}
 const wider=planFitted(design,{kind:'bulkhead',at:0});
 assert.ok(width(wider)>width(original)*1.2);
 const snapshot=copy(design);
 assert.throws(()=>installFitted(design,{kind:'bulkhead',at:40}),/截面/);
 assert.deepEqual(design,snapshot);
});

test('a fitted wall separates water until a real opening connects the chambers',()=>{
 const design=makeRigSailer();
 const wall=installFitted(design,{kind:'bulkhead',at:0});
 assert.equal(timberVolume(design).chambers.length,2);
 const piece=wall[3];
 addCutter(design,piece.id,{kind:'through',
  center:[.48-piece.position[1],piece.position[0],.15-piece.position[2]],size:[.10,.20,.08]});
 const report=inspectSeams(design);
 const opening=report.leaks.find(leak=>leak.opening&&leak.a===piece.id);
 assert.equal(opening?.kind,'internal');
 const trial=new SeaTrial(design,{wind:0,windAngle:0,wave:0});
 assert.equal(trial.seamTransfers.length,1);
 assert.equal(trial.seamHoles.length,0);
 const [source,destination]=trial.timber.chambers;
 trial.timberWater.set(source.id,4);
 for(let i=0;i<60;i++)trial.step(1/60);
 assert.ok(trial.timberWater.get(destination.id)>.005);
 assert.ok(Math.abs(trial.metrics.water-4)<1e-6);
 repairSeams(design,[opening]);
 assert.equal(inspectSeams(design).leaks.length,0);
 assert.equal(timberVolume(design).chambers.length,2);
});

test('the assembled deck closes both lower chambers and keeps its joints in a sea trial',()=>{
 const design=makeRigSailer({sailClearance:.42});
 installFitted(design,{kind:'frame',at:-3.2});
 installFitted(design,{kind:'bulkhead',at:0});
 installFitted(design,{kind:'deck',at:1.4});
 validateDesign(design);
 const report=inspectSeams(design);
 assert.equal(report.leaks.length,0);
 assert.equal(report.actual.chambers.filter(chamber=>!chamber.openTop).length,2);
 assert.equal(report.actual.chambers.filter(chamber=>chamber.openTop).length,2);
 const trial=new SeaTrial(design,{wind:9,windAngle:120,wave:.18});
 for(let i=0;i<480;i++)trial.step(1/60);
 assert.equal(trial.groups.length,1);
 assert.equal(trial.broken.size,0);
 assert.equal(trial.metrics.water,0);
 assert.ok(trial.metrics.speed>.5);
});
