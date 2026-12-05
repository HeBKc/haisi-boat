import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePreferences} from '../game/preferences.js';
import {initialTrialGraphics,requestsTemporalTrial,selectTrialGraphics,trialGraphicsStep} from '../game/trial-graphics.js';

test('native-resolution WebGPU works with the compatible algorithm',()=>{
  const settings=normalizePreferences({temporalTrial:true,temporalEngine:'pmndrs',upscale:'nativeAA'});
  assert.equal(requestsTemporalTrial(settings),true);
  assert.equal(requestsTemporalTrial({...settings,upscale:'off'}),false);
  assert.equal(requestsTemporalTrial({...settings,temporalTrial:false}),false);
});

test('a working trial configuration is kept without attempting a fallback',async()=>{
  const original=normalizePreferences({graphics:'auto',upscale:'quality',temporalTrial:true});
  const result=await selectTrialGraphics(original,true,settings=>{
    assert.equal(settings,original);
    return null;
  },()=>assert.fail('unexpected fallback'));
  assert.equal(result.settings,original);
  assert.equal(result.reason,undefined);
});

test('a drawable WebGL starting frame keeps the requested WebGPU settings',async()=>{
  const original=normalizePreferences({graphics:'high',upscale:'nativeAA',temporalTrial:true,temporalEngine:'fsr3'});
  const result=await selectTrialGraphics(original,false,(settings,graphics)=>{
    assert.equal(settings,original);
    assert.equal(graphics.upscaleRatio,1);
    return null;
  },()=>assert.fail('unexpected fallback'));
  assert.equal(result.settings,original);
});

test('a drawing error drops costly overrides and keeps the trial conditions',async()=>{
  const original=normalizePreferences({graphics:'ultra',scale:2,waterEffects:'ultra',shadow:'high',
    oceanModel:'spectrum',seaFetch:50000,seaDepth:30,physicsHz:120,timeOfDay:'night-sea'});
  const checked=[];
  const result=await selectTrialGraphics(original,false,(_settings,graphics)=>{
    checked.push([graphics.level,graphics.scale]);
    return graphics.level==='low'?null:'drawing error';
  },()=>{});
  assert.deepEqual(checked,[['ultra',2],['ultra',1.65],['high',1.25],['standard',1],['low',.5]]);
  assert.equal(normalizePreferences(result.settings).scale,.5);
  assert.equal(result.settings.fps,30);
  assert.equal(result.settings.effects,false);
  for(const key of ['oceanModel','seaFetch','seaDepth','physicsHz','timeOfDay'])
    assert.equal(result.settings[key],original[key]);
});

test('a failed minimum configuration prevents launch',async()=>{
  const original=normalizePreferences({graphics:'low',fps:30,effects:false,scale:.5});
  let checks=0;
  const result=await selectTrialGraphics(original,false,()=>{
    checks++;
    return 'render failed';
  },()=>assert.fail('repeated equivalent check'));
  assert.deepEqual(result,{settings:null,reason:'render failed'});
  assert.equal(checks,1);
});

test('the final failure reports the lowest WebGL configuration error',async()=>{
  const original=normalizePreferences({graphics:'standard'});
  const result=await selectTrialGraphics(original,false,(_settings,graphics)=>
    graphics.level==='low'?'device lost':'shader error',()=>{});
  assert.deepEqual(result,{settings:null,reason:'device lost'});
});

test('desktop high and manually heavy low presets start cheaply without changing sailing preferences',()=>{
  for(const config of [{graphics:'auto'},{graphics:'low',scale:2,refraction:'on'}]){
    const original=normalizePreferences({...config,temporalTrial:true,temporalEngine:'fsr3',upscale:'nativeAA',
      oceanModel:'spectrum',seaDepth:30,colorGrade:'aces'});
    const startup=initialTrialGraphics(original,false);
    assert.equal(startup.graphics,'low');
    assert.equal(startup.scale,.5);
    assert.equal(startup.refraction,'auto');
    assert.equal(startup.effects,false);
    for(const key of ['oceanModel','seaDepth','colorGrade','temporalTrial','temporalEngine','upscale'])
      assert.equal(startup[key],original[key]);
    assert.equal(trialGraphicsStep(original,'standard').graphics,'standard');
  }
  const low=normalizePreferences({graphics:'low'});
  assert.equal(initialTrialGraphics(low,false),low);
});
