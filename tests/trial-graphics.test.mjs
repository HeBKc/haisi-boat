import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizePreferences} from '../game/preferences.js';
import {selectTrialGraphics} from '../game/trial-graphics.js';

test('a working trial configuration is kept without attempting a fallback',async()=>{
  const original=normalizePreferences({graphics:'auto',upscale:'quality',temporalTrial:true});
  const result=await selectTrialGraphics(original,true,settings=>{
    assert.equal(settings,original);
    return null;
  },()=>assert.fail('unexpected fallback'));
  assert.equal(result.settings,original);
  assert.equal(result.reason,undefined);
});

test('unavailable native temporal AA first falls back to WebGL at the same quality',async()=>{
  const original=normalizePreferences({graphics:'high',upscale:'nativeAA',temporalTrial:true,temporalEngine:'fsr3'});
  const result=await selectTrialGraphics(original,false,settings=>{
    if(settings.temporalTrial)return 'WebGPU unavailable';
    assert.equal(settings.upscale,'off');
    assert.equal(settings.graphics,'high');
    return null;
  },(reason,graphics)=>{
    assert.equal(reason,'WebGPU unavailable');
    assert.equal(graphics.level,'high');
  });
  assert.equal(result.settings.temporalTrial,false);
});

test('slow trial graphics drop costly overrides and keep the trial conditions',async()=>{
  const original=normalizePreferences({graphics:'ultra',scale:2,waterEffects:'ultra',shadow:'high',
    oceanModel:'spectrum',seaFetch:50000,seaDepth:30,physicsHz:120,timeOfDay:'night-sea'});
  const checked=[];
  const result=await selectTrialGraphics(original,false,(_settings,graphics)=>{
    checked.push([graphics.level,graphics.scale]);
    return graphics.level==='low'?null:'slow';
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
