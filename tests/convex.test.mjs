import test from 'node:test';
import assert from 'node:assert/strict';
import {polyhedron,clipConvex,convexSamples,dot} from '../game/convex.js';
import {TIMBER_FACES} from '../game/timber-geometry.js';
const box=()=>polyhedron([[-2,0,-1],[-2,1,-1],[-2,1,1],[-2,0,1],[2,0,-1],[2,1,-1],[2,1,1],[2,0,1]],TIMBER_FACES);
test('polyhedron mass moments reproduce an independently known rectangular stock',()=>{const p=box();assert.ok(Math.abs(p.volume-8)<1e-9);assert.ok(p.center.every((v,i)=>Math.abs(v-[0,.5,0][i])<1e-9));assert.ok(Math.abs(p.second[0]/8-4/3)<1e-9);assert.ok(Math.abs(p.second[4]/8-1/3)<1e-9);});
test('an oblique cut removes a known triangular prism and produces outward cut faces',()=>{const p=clipConvex(box(),[-1,0,1],1,'start-cut');assert.ok(Math.abs(p.volume-6)<1e-9);for(const plane of p.planes)for(const v of p.vertices)assert.ok(dot(plane.normal,v)-plane.offset<1e-8);assert.ok(p.kinds.includes('start-cut'));assert.ok(p.center[0]>0);});
test('convex sampling conserves exact clipped material volume',()=>{const p=clipConvex(box(),[1,1,.3],1.3);assert.ok(Math.abs(convexSamples(p).reduce((v,s)=>v+s.volume,0)-p.volume)<1e-9);assert.equal(clipConvex(box(),[1,0,0],-3),null);});
