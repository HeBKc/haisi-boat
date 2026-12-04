import test from 'node:test';
import assert from 'node:assert/strict';
import {openProjectStorage} from '../game/project-storage.js';

function mockGlobal(t,name,value){
 const original=Object.getOwnPropertyDescriptor(globalThis,name);
 Object.defineProperty(globalThis,name,{value,configurable:true});
 t.after(()=>{if(original)Object.defineProperty(globalThis,name,original);else delete globalThis[name];});
}

test('a blocked IndexedDB open can read the legacy copy without overwriting it',async t=>{
 const request={};
 mockGlobal(t,'indexedDB',{open:()=>request});
 mockGlobal(t,'localStorage',{
  getItem:()=>JSON.stringify({current:'legacy'}),
  setItem:()=>assert.fail('The legacy copy must be preserved'),
 });
 const pending=openProjectStorage('project');
 request.onblocked();
 const storage=await pending;
 assert.deepEqual(storage.read(),{current:'legacy'});
 assert.throws(()=>storage.write({current:'new'}),/本机存档暂不可用/);
 let closed=false;
 request.result={close:()=>{closed=true;}};
 request.onsuccess();
 assert(closed);
});

test('an unreadable IndexedDB record leaves both storage copies intact',async t=>{
 const request={},read={};
 let closed=false;
 mockGlobal(t,'indexedDB',{open:()=>request});
 mockGlobal(t,'localStorage',{
  getItem:()=>JSON.stringify({current:'legacy'}),
  setItem:()=>assert.fail('An unreadable record must not trigger a legacy save'),
 });
 const pending=openProjectStorage('project');
 request.result={
  transaction:()=>({objectStore:()=>({get:()=>read})}),
  close:()=>{closed=true;},
 };
 request.onsuccess();
 await Promise.resolve();
 read.error=new Error('read failed');
 read.onerror();
 const storage=await pending;
 assert(closed);
 assert.deepEqual(storage.read(),{current:'legacy'});
 assert.throws(()=>storage.write({current:'new'}),/read failed/);
});
