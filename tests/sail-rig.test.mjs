import test from 'node:test';
import assert from 'node:assert/strict';
import {copy,designStats,makeDesign,makePart,partCenter,partMass,validateDesign} from '../game/design.js';
import {makeRigSailer} from '../game/rig-starter.js';
import {aeroForce,sailGeometry,validateSail} from '../game/sail-geometry.js';
import {SeaTrial} from '../game/simulation.js';
import {partSolids} from '../game/structure.js';

const flat={rows:[{y:0,luff:0,leech:4,camber:0,twist:0},{y:6,luff:0,leech:4,camber:0,twist:0}]};
const env={wind:9,windAngle:120,wave:.18};

test('sail outline drives cloth area, mass, center and real assembly faces',()=>{
 const d=makeDesign('empty'),p=makePart('sail',[0,2,0]);
 p.rig=copy(flat);d.parts.push(p);
 validateDesign(d);
 assert.ok(Math.abs(sailGeometry(p.rig).area-24)<1e-9);
 assert.deepEqual(partCenter(p,d.hull).map(x=>Math.round(x*100)),[200,500,0]);
 assert.ok(Math.abs(partMass(p,d.hull)-24*.18*p.density)<1e-9);
 assert.ok(Math.abs(designStats(d).sailArea-24)<1e-9);
 const geometry=sailGeometry(p.rig,[1.5,.5,2]);
 assert.ok(Math.abs(geometry.planArea-18)<1e-9);
 p.rig.rows[1].leech=.2;
 assert.ok(designStats(d).sailArea<13);
 assert.ok(partSolids(p,d.hull).filter(s=>s.min[1]>6).every(s=>s.max[0]<3));
 const malformed=copy(p.rig);malformed.rows[1].luff=5;
 assert.throws(()=>validateSail(malformed),/超出范围/);
 p.rig.rows[1].y=0;
 assert.throws(()=>validateDesign(d),/超出范围/);
});

test('apparent wind creates drag along its path and lift across it',()=>{
 const panel={area:3,camber:.08};
 assert.deepEqual(aeroForce(panel,[0,0,1],[0,0,0],2,1),[0,0,0]);
 assert.deepEqual(aeroForce(panel,[0,0,1],[0,0,9],2,0),[0,0,0]);
 const headOn=aeroForce(panel,[0,0,1],[0,0,9],2,1);
 assert.ok(headOn[2]>120&&Math.abs(headOn[0])<1e-9);
 const normal=[.5,0,Math.sqrt(.75)],trimmed=aeroForce(panel,normal,[-4.5,0,7.794],2,1);
 assert.ok(trimmed[0]>20);
 const mirrored=aeroForce(panel,[-normal[0],0,normal[2]],[-4.5,0,-7.794],2,1);
 assert.ok(Math.abs(mirrored[0]-trimmed[0])<1e-9&&Math.abs(mirrored[2]+trimmed[2])<1e-9);
});

test('individual trim changes the visible pose and applied load without moving the other sail',()=>{
 const d=makeRigSailer(),reference=new SeaTrial(d,env),trimmed=new SeaTrial(d,env);
 const [main,fore]=[...trimmed.rigs.keys()];
 trimmed.setSheet(main,-30);
 assert.notDeepEqual(trimmed.partPose(main).quaternion,reference.partPose(main).quaternion);
 assert.deepEqual(trimmed.partPose(fore),reference.partPose(fore));
 reference.step(1/60);trimmed.step(1/60);
 assert.ok(reference.metrics.sailLoads[main].drive>100);
 assert.ok(trimmed.metrics.sailLoads[main].drive<-200);
 assert.ok(Math.abs(trimmed.metrics.sailLoads[fore].drive-reference.metrics.sailLoads[fore].drive)<1e-6);
 assert.ok(trimmed.root.body.velocity.x<reference.root.body.velocity.x);
});

test('the loft-built two-sail starter moves in wind and remains a dry connected craft',()=>{
 const trial=new SeaTrial(makeRigSailer(),env);
 for(let i=0;i<480;i++)trial.step(1/60);
 assert.equal(trial.groups.length,1);
 assert.equal(trial.broken.size,0);
 assert.equal(trial.metrics.water,0);
 assert.ok(trial.metrics.distance>2);
 assert.ok(trial.metrics.speed>.8);
 assert.ok(trial.track.at(-1).sailLoads&&Object.keys(trial.track.at(-1).sailLoads).length===2);
});
