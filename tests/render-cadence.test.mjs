import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultPreferences,effectiveGraphics,nextRenderTime,normalizePreferences} from '../game/preferences.js';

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
  assert.equal(mobile.ambientOcclusion,'standard');
  assert.equal(mobile.materialDetail,'hd');
  const manual=effectiveGraphics(normalizePreferences({graphics:'low',ambientOcclusion:'standard',materialDetail:'relief'}),true);
  assert.equal(manual.ambientOcclusion,'standard');
  assert.equal(manual.materialDetail,'relief');
});
