import test from 'node:test';
import assert from 'node:assert/strict';
import {applyGraphicsPreset,defaultPreferences,effectiveGraphics,nextRenderTime,normalizePreferences} from '../game/preferences.js';
import {probeTemporalGraphics,requestTemporalDevice} from '../game/graphics-capabilities.js';

test('render deadlines hold their cadence with display jitter',()=>{
  for(const [refresh,cap] of [[60,60],[60,30],[90,60],[144,60]]){
    let deadline,rendered=0;
    for(let i=0;i<refresh*10;i++){
      const next=nextRenderTime(i*1000/refresh+Math.sin(i)*.55,deadline,cap);
      if(next!==null){deadline=next;rendered++;}
    }
    assert.ok(Math.abs(rendered-cap*10)<=1);
  }
  assert.ok(nextRenderTime(1000,16,60)>1000);
});

test('low graphics reaches 60 FPS by default and honors a manual 30 FPS limit',()=>{
  const settings={...defaultPreferences,graphics:'low'};
  assert.equal(effectiveGraphics(settings,true).fps,60);
  assert.equal(effectiveGraphics({...settings,fps:30},true).fps,30);
});

test('saved presets keep expensive surface effects off on the low-quality render path',()=>{
  const low=effectiveGraphics(normalizePreferences({graphics:'low'}),false);
  assert.equal(low.ambientOcclusion,'off');
  assert.equal(low.materialDetail,'basic');
  const desktop=effectiveGraphics(normalizePreferences({graphics:'ultra'}),false);
  assert.equal(desktop.ambientOcclusion,'high');
  assert.equal(desktop.materialDetail,'relief');
  const mobile=effectiveGraphics(normalizePreferences({graphics:'ultra'}),true);
  assert.equal(mobile.ambientOcclusion,'high');
  assert.equal(mobile.materialDetail,'relief');
  assert.equal(mobile.globalIllumination,'cinematic');
  assert.equal(mobile.optics,true);
  const manual=effectiveGraphics(normalizePreferences({graphics:'low',ambientOcclusion:'standard',materialDetail:'relief'}),true);
  assert.equal(manual.ambientOcclusion,'standard');
  assert.equal(manual.materialDetail,'relief');
});

test('mobile presets replace manual graphics overrides and preserve sailing settings',()=>{
  const previous=normalizePreferences({graphics:'low',scale:.75,waterEffects:'low',giStrength:2,
    globalIllumination:'off',timeOfDay:'night-sea',nightInterface:true,boatLights:false,physicsHz:120});
  const next=applyGraphicsPreset(previous,'ultra'),graphics=effectiveGraphics(next,true);
  assert.equal(graphics.scale,1.65);
  assert.equal(graphics.water.segments,320);
  assert.equal(graphics.giStrength,1);
  assert.equal(graphics.globalIllumination,'cinematic');
  assert.equal(next.timeOfDay,'night-sea');
  assert.equal(next.nightInterface,true);
  assert.equal(next.boatLights,false);
  assert.equal(next.physicsHz,120);
  assert.equal(normalizePreferences({diffuseBounce:true}).globalIllumination,'standard');
});

test('FSR choices depend on both device feature and per-stage storage textures',async()=>{
  for(const [storage,filterable,expected] of [[4,true,[false,false]],[5,true,[true,false]],
    [6,true,[true,true]],[8,false,[false,false]]]){
    const adapter={features:new Set(filterable?['float32-filterable']:[]),limits:{maxStorageTexturesPerShaderStage:storage}};
    assert.deepEqual(await probeTemporalGraphics({requestAdapter:async()=>adapter}),
      {pmndrs:true,fsr2:expected[0],fsr3:expected[1]});
  }
  assert.deepEqual(await probeTemporalGraphics(null),{pmndrs:false,fsr2:false,fsr3:false});
});

test('high-end mobile enhancements follow presets and their optical dependencies',()=>{
  const mobile=options=>effectiveGraphics(normalizePreferences(options),true);
  assert.equal(mobile({graphics:'standard'}).edgeAA,false);
  assert.equal(mobile({graphics:'high'}).edgeAA,true);
  assert.equal(mobile({graphics:'ultra'}).waterCaustics,true);
  assert.equal(mobile({graphics:'ultra'}).softReflections,true);
  assert.equal(mobile({graphics:'ultra',refraction:'off'}).waterCaustics,false);
  assert.equal(mobile({graphics:'ultra',lighting:'standard'}).softReflections,false);
  assert.equal(mobile({graphics:'low',lighting:'optical',softReflections:'on'}).softReflections,true);
  assert.equal(applyGraphicsPreset(normalizePreferences({edgeAA:'off'}),'high').edgeAA,'auto');
});

test('WebGPU can start on a core adapter without a compatibility profile',async()=>{
  const device={};
  const adapter={
    features:new Set(['core-features-and-limits','float32-filterable']),
    limits:{maxStorageTexturesPerShaderStage:4},
    requestDevice:async descriptor=>{
      assert.deepEqual(descriptor.requiredFeatures,['core-features-and-limits','float32-filterable']);
      return device;
    },
  };
  const gpu={requestAdapter:async options=>options.featureLevel==='compatibility'?null:adapter};
  assert.deepEqual(await probeTemporalGraphics(gpu),{pmndrs:true,fsr2:false,fsr3:false});
  assert.equal(await requestTemporalDevice(gpu,'high-performance'),device);
});

test('WebGPU retries with default power preference after device creation fails',async()=>{
  const device={},calls=[];
  const gpu={requestAdapter:async options=>{
    calls.push(options);
    return {features:new Set(),requestDevice:async()=>{
      if(options.powerPreference)throw Error('preferred adapter failed');
      return device;
    }};
  }};
  assert.equal(await requestTemporalDevice(gpu,'high-performance'),device);
  assert.deepEqual(calls,[{powerPreference:'high-performance'},{}]);
});
