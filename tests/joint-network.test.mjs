import test from 'node:test';
import assert from 'node:assert/strict';
import { jointNetwork } from '../game/joint-network.js';

const edge=(a,b,capacity=1000)=>({a,b,capacity});
const wrench=(force,moment=0)=>[force,0,0,0,0,moment];

test('parallel load paths share a force and conserve the wrench at each node',()=>{
  const ids=['A','B','C','D'];
  const edges=[edge('A','B'),edge('B','D'),edge('A','C'),edge('C','D')];
  const loads=jointNetwork(ids,edges,[1,1,1,1])([wrench(100,60),wrench(0),wrench(0),wrench(-100,-60)]);
  for(const {load} of loads){
    assert.ok(Math.abs(load[0]-50)<1e-10);
    assert.ok(Math.abs(load[5]-30)<1e-10);
  }
  const surviving=jointNetwork(ids,edges.slice(0,3),[1,1,1,1])([wrench(100),wrench(0),wrench(0),wrench(-100)]);
  assert.ok(Math.abs(surviving[0].load[0]-100)<1e-10);
  assert.ok(Math.abs(surviving[1].load[0]-100)<1e-10);
  assert.ok(Math.abs(surviving[2].load[0])<1e-10);
});

test('uniform mass-proportional acceleration introduces no fictitious joint force',()=>{
  const solve=jointNetwork(['A','B'],[edge('A','B')],[1,3]);
  assert.deepEqual(solve([wrench(10),wrench(30)])[0].load,wrench(0));
});
