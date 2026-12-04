import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateDesign } from '../game/design.js';
import { timberVolume } from '../game/timber-volume.js';
import { buildWaterAtlas, oceanAxis, oceanBoundary, liquidBoundary, waterAtlasChannels } from '../game/water-geometry.js';
import { openingFlow, rangedOpeningFlow, wave, waveTerms } from '../game/water-waves.js';
import { floodTimber, timberSurface, transferSeams } from '../game/timber-flood.js';
import { spectralFrame, spectralHeight, spectralSampler, spectralSize, significantWaveHeight, maxWindSpeed } from '../game/spectral-ocean.js';
import {NavigationDepth,navigationEnvironment,terrariumHeight,meanNavigationWind} from '../game/navigation-environment.js';
import {NavigationVoyage} from '../game/navigation-model.js';

test('navigation uses one mean wind and preserves negative DEM bathymetry',()=>{
 const environment=navigationEnvironment(),voyage=new NavigationVoyage();
 assert.equal(environment.oceanModel,'spectrum');
 assert.equal(environment.wind,meanNavigationWind.speed);
 assert.equal(voyage.windSpeed,environment.wind);
 assert.equal(voyage.windFrom,meanNavigationWind.from);
 const pixels=new Uint8ClampedArray(256*256*4);
 for(const [x,y,height] of [[0,0,-80],[1,0,-100],[0,1,-120],[1,1,-140]]){
  const value=height+32768,i=(y*256+x)*4;pixels[i]=Math.floor(value/256);pixels[i+1]=value%256;
 }
 assert.equal(terrariumHeight(pixels,.5,.5),-110);
});

test('a failed navigation DEM manifest can be retrieved on the next lookup',async t=>{
 let requests=0;
 t.mock.method(globalThis,'fetch',async()=>++requests===1?{ok:false}:{ok:true,json:async()=>({tiles:[]})});
 const sampler=new NavigationDepth();
 await assert.rejects(sampler.sample({lat:0,lon:0}),/DEM manifest/);
 assert.equal((await sampler.sample({lat:0,lon:0})).depth,30);
 assert.equal(requests,2);
});

test('navigation uses a lower resolution DEM when the detailed tile fails',async t=>{
 const sampler=new NavigationDepth();
 const pixels=new Uint8ClampedArray(256*256*4);
 for(let i=0;i<pixels.length;i+=4){pixels[i]=127;pixels[i+1]=216;}
 sampler.manifest=Promise.resolve({tiles:[
  {file:'detail.webp',z:12,x:2048,y:2048},
  {file:'coarse.webp',z:10,x:512,y:512},
 ]});
 sampler.cache.set('coarse.webp',Promise.resolve(pixels));
 t.mock.method(globalThis,'fetch',async()=>({ok:false}));
 const result=await sampler.sample({lat:0,lon:0});
 assert.equal(result.depth,40);
 assert.equal(await sampler.cache.get('detail.webp'),null);
});

test('extending the ocean to 45 km retains visible middle-distance wave geometry',()=>{
 for(const segments of [96,176,240,360]){
  const axis=oceanAxis(segments,45000),positive=axis.filter(x=>x>26&&x<900);
  assert.ok(Math.abs(axis.at(-1)-45000)<1e-8);
  assert.ok(positive.length>=10);
  assert.ok(axis.every((x,i)=>!i||x>axis[i-1]));
 }
});

test('an FFT physics step reuses the same wave samples as point queries',()=>{
  const environment={oceanModel:'spectrum',wave:.4,wind:9,windAngle:120,seaFetch:12000,seaDepth:30};
  const time=1.031,sample=spectralSampler(environment,time);
  for(const [x,z] of [[0,0],[-7.1,1.3],[4.2,-6.1]])assert.equal(sample(x,z),spectralHeight(environment,x,z,time));
});

test('a rectangular opening integrates partial wetting and reverses with the water head',()=>{
  const area=.1, depth=.25;
  const expected=.62*area*Math.sqrt(19.62)*2/3*depth**1.5;
  const flow=rangedOpeningFlow(area,depth,-Infinity,0,1);
  assert.ok(Math.abs(flow-expected)<1e-12);
  assert.equal(rangedOpeningFlow(area,-Infinity,depth,0,1),-flow);
  assert.equal(rangedOpeningFlow(area,-Infinity,-Infinity,0,1),0);
  assert.equal(rangedOpeningFlow(area,depth,depth,0,1),0);
});

function atlasSample(atlas,field,[x,y,z],channel=0){
  const column=y%field.columns*field.n[0]+x;
  const row=field.offset+Math.floor(y/field.columns)*field.n[2]+z;
  return atlas.data[(row*atlas.width+column)*waterAtlasChannels+channel]/255;
}

// Match the shader's bilinear slice samples and interpolation between slices.
function fieldAt(atlas, field, point) {
  const p=point.map((value,i)=>(value-field.origin[i])/field.resolution-.5);
  if(p.some((value,i)=>value<0||value>field.n[i]-1))return 0;
  const first=p.map(Math.floor),fraction=p.map((value,i)=>value-first[i]);
  let value=0;
  for(const y of [0,1])for(const z of [0,1])for(const x of [0,1]){
    const [px,py,pz]=[x,y,z].map((v,i)=>Math.min(field.n[i]-1,first[i]+v));
    const weight=[x,y,z].reduce((w,v,i)=>w*(v?fraction[i]:1-fraction[i]),1);
    value+=weight*atlasSample(atlas,field,[px,py,pz]);
  }
  return value;
}

test('continuous sea boundary reaches the timber shell without a dry border',()=>{
  const design=validateDesign(JSON.parse(readFileSync(new URL('../examples/interior-nanfeng.json',import.meta.url))));
  const {grids,chambers}=timberVolume(design);
  const atlas=buildWaterAtlas(grids,2048),[sea]=atlas.sea;
  assert.equal(atlas.chambers.size,4);
  for(const [x,insideBoard,outsideBoard] of [[-3,1.2,1.37],[-1,1.65,1.79],[2,1.35,1.54],[3,.96,1.14]]){
    const sample=z=>fieldAt(atlas,sea,[x,.641,z]);
    assert.ok(sample(insideBoard)>oceanBoundary);
    assert.ok(sample(outsideBoard)<oceanBoundary);
    assert.ok(Math.abs(sample(insideBoard+.001)-sample(insideBoard))<.015);
  }
  const [left,right]=chambers.filter(chamber=>!chamber.openTop);
  const leftField=atlas.chambers.get(left.id);
  assert.ok(fieldAt(atlas,leftField,left.center)>liquidBoundary);
  assert.equal(fieldAt(atlas,leftField,right.center),0);
});

test('smoothed sea edges retain raw coverage below the rim without clipping above it',()=>{
  const n=[5,5,5],resolution=.12,origin=[0,0,0];
  const protectedAir=new Uint8Array(125),blocked=new Uint8Array(125);
  for(let z=1;z<4;z++)for(let x=1;x<4;x++){
    protectedAir[x+5*(z+5*2)]=255;
    blocked[x+5*(z+5)]=1;
  }
  const cells=Uint32Array.from(protectedAir.keys()).filter(i=>protectedAir[i]);
  const atlas=buildWaterAtlas([{owner:'hull',n,resolution,origin,data:protectedAir,blocked,regions:[{id:'bay',cells}]}],1024);
  const [sea]=atlas.sea;
  const point=y=>[2.5*resolution,y*resolution,2.5*resolution];
  const belowRim=point(2.9),aboveRim=point(3.1);
  assert.ok(fieldAt(atlas,sea,belowRim)<oceanBoundary);
  assert.equal(atlasSample(atlas,sea,belowRim.map(v=>Math.floor(v/resolution)),1),1);
  assert.ok(fieldAt(atlas,sea,aboveRim)<oceanBoundary);
  assert.equal(atlasSample(atlas,sea,aboveRim.map(v=>Math.floor(v/resolution)),1),0);
  assert.equal(atlasSample(atlas,sea,[2,1,2],1),0);
  assert.equal(atlasSample(atlas,atlas.chambers.get('bay'),[2,2,2],1),0);
  assert.equal(protectedAir[62],255);
});

test('wave mesh keeps a dense, seamless grid near the vessel',()=>{
  for(const segments of [96,176,240,360]){
    const axis=oceanAxis(segments);
    assert.equal(axis.length,segments+1);
    assert.equal(axis[0],-900);
    assert.equal(axis.at(-1),900);
    assert.equal(axis[segments/2],0);
    assert.ok(axis.every((x,i)=>!i||x>axis[i-1]));
    assert.ok(axis[segments/2+1]<.85);
  }
});

test('fine sea uses wind direction and a partially submerged opening passes water',()=>{
  const environment={waterModel:'fine',windAngle:0,wave:.45};
  const original=waveTerms(environment);
  assert.equal(original.length,7);
  assert.equal(waveTerms(environment),original);
  const height=wave(6,3,1,environment);
  environment.windAngle=90;
  assert.notEqual(wave(6,3,1,environment),height);
  assert.equal(openingFlow(.08,0,-1,.05,false),0);
  assert.ok(openingFlow(.08,0,-1,.05,true)>0);
  assert.equal(openingFlow(.08,0,-1,1,true),0);
  assert.equal(openingFlow(.08,.3,.3,0,true),0);
});

test('slosh responds to acceleration and transfer conserves the combined volume',()=>{
  const samples=[-1,0,1].map(x=>({position:[x,.5,0],volume:1,height:1}));
  const chamber=id=>({id,owner:'body',center:[0,.5,0],volume:3,samples,openTop:false});
  const group={body:{velocity:{x:0,z:0}}};
  const trial={
    world:point=>point,designPoint:point=>point,design:{parts:[]},
    time:0,environment:{waterModel:'fine',wave:0},
    timber:{chambers:[chamber('a'),chamber('b')]},timberHoles:[],
    timberWater:new Map([['a',1.3],['b',.3]]),partGroup:new Map([['body',group]]),
    seamTransfers:[{a:'a',b:'b',owner:'body',local:[0,.10,0],area:.1}],
  };
  const dt=1/60;
  floodTimber(trial,dt);
  const still=trial.timberLiquids.get('a');
  assert.equal(timberSurface(still,-1,0),timberSurface(still,1,0));
  for(let i=0;i<40;i++){
    group.body.velocity.x+=dt*2;
    floodTimber(trial,dt);
    transferSeams(trial,dt);
  }
  const moving=trial.timberLiquids.get('a');
  assert.ok(timberSurface(moving,-1,0)>timberSurface(moving,1,0)+.05);
  assert.ok(Math.abs(trial.timberWater.get('a')+trial.timberWater.get('b')-1.6)<1e-10);
  assert.ok(trial.timberWater.get('b')>.3);
});

test('inverse FFT produces a deterministic real water field with zero mean',()=>{
  const environment={oceanModel:'spectrum',wave:.5,wind:9,windAngle:65,seaFetch:12000,seaDepth:30};
  const time=.8,frame=spectralFrame(environment,time);
  assert.equal(frame.bands.length,2);
  for(const band of frame.bands){
    assert.equal(band.first.length,spectralSize**2);
    const sum=band.first.reduce((value,height)=>value+height,0);
    assert.ok(Math.abs(sum/band.first.length)<1e-7);
    assert.ok(band.imag.every(value=>Math.abs(value*frame.scale)<1e-8));
  }
  const coordinates=[[4,8],[-2.5,3],[-140,-12],[26,-7]];
  const samples=coordinates.map(([x,z])=>wave(x,z,time,environment));
  assert.deepEqual(coordinates.map(([x,z])=>wave(x,z,time,{...environment})),samples);
  assert.ok(Math.max(...samples)-Math.min(...samples)>.03);
  // Phase warping also breaks the old common tile repetition distance.
  const repeat=160*47;
  assert.ok(coordinates.some(([x,z],i)=>Math.abs(wave(x+repeat,z,time,environment)-samples[i])>.01));
  for(const waveAmplitude of [0,.25,1,1.8])for(const waterModel of ['standard','fine']){
    const env={...environment,wave:waveAmplitude,waterModel};
    assert.deepEqual(coordinates.map(([x,z])=>wave(x,z,time,env)),samples);
    assert.deepEqual(waveTerms(env),[]);
  }
});

test('FFT energy is driven by wind and fetch, calm at zero wind and limited by depth',()=>{
  const env={oceanModel:'spectrum',wind:9,windAngle:65,seaFetch:12000,seaDepth:100,wave:1.8};
  assert.equal(maxWindSpeed,60);
  let previous=0;
  for(const wind of [3,9,20,30,45,60]){
    const current={...env,wind},height=significantWaveHeight(current),frame=spectralFrame(current,1);
    assert.ok(height>previous);previous=height;
    const variance=frame.bands.reduce((sum,band)=>sum+band.energy,0)*frame.scale**2;
    assert.ok(Math.abs(4*Math.sqrt(variance)-height)<1e-9);
    assert.ok(frame.bands.every(b=>b.first.every(Number.isFinite)));
  }
  assert.ok(significantWaveHeight({...env,seaFetch:50000})>significantWaveHeight(env));
  assert.ok(significantWaveHeight({...env,wind:60,seaDepth:8})<=4.4);
  assert.equal(significantWaveHeight({...env,wind:100}),significantWaveHeight({...env,wind:60}));
  for(const time of [0,.1,8])assert.equal(wave(4,-3,time,{...env,wind:0}),0);
  const mutable={...env};const original=wave(4,8,.8,mutable);
  mutable.oceanModel='classic';mutable.wave=.9;assert.equal(waveTerms(mutable).length,3);
  mutable.oceanModel='spectrum';assert.equal(wave(4,8,.8,mutable),original);
});

test('FFT blends across update boundaries and responds to wind, fetch and depth',()=>{
  const environment={oceanModel:'spectrum',wind:9,windAngle:65,seaFetch:12000,seaDepth:30,wave:.5};
  const x=-11,z=3,t=17/24;
  const a=wave(x,z,t-1e-7,environment),b=wave(x,z,t+1e-7,environment);
  assert.ok(Math.abs(a-b)<1e-5);
  const profile=env=>Array.from({length:12},(_,i)=>wave(x+i*2,z,t,env));
  const base=profile(environment);
  for(const changes of [{windAngle:150},{wind:15},{seaDepth:8},{seaFetch:50000}]){
    const sample=profile({...environment,...changes});
    assert.ok(sample.some((height,i)=>Math.abs(height-base[i])>.002));
  }
});
