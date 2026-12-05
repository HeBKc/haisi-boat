import * as T from 'three';
import {buildPart,disposeGroup} from './assets.js';
import {partDimensions,clamp} from './design.js';
import {scaledWood,timberControl,moveTimberControl,timberGeometry} from './timber-geometry.js';

export function installTimberEditor(world,api){
 const proxy=new T.Object3D();world.boat.add(proxy);let group=null,active='mid',timer;
 const ensure=p=>p.wood??={bend:[0,0],rake:[0,0],taper:[1,1]};
 const qFor=p=>new T.Quaternion().setFromEuler(new T.Euler(...p.rotation,'YZX'));
 const point=(p,handle)=>timberControl(p,partDimensions(p,api.design().hull),handle);
 const placed=(p,v)=>new T.Vector3(...v).applyQuaternion(qFor(p)).add(new T.Vector3(...p.position));
 const syncButton=()=>{const b=document.querySelector('#timber-edit-shape');if(b){b.classList.toggle('active',!!world.timberPart);b.textContent=world.timberPart?'完成曲线编辑 ✓':'拖动曲线控制点 ◇';}world.events.timberEditChanged?.();};
 function clear(){if(group)disposeGroup(group);group=null;world.timberPart=null;world.gizmo.showX=true;world.gizmo.setSpace('world');syncButton();}
 function rebuild(){if(group)disposeGroup(group);group=null;const p=api.design().parts.find(p=>p.id===world.timberPart);if(!p||world.trial)return;const size=partDimensions(p,api.design().hull),w=scaledWood(p);group=new T.Group();world.boat.add(group);
  const points=Array.from({length:33},(_,i)=>{const u=i/32,g=4*u*(1-u);return placed(p,[(u-.5)*size[0],w.bend[0]*g+w.rake[0]*(u-.5),w.bend[1]*g+w.rake[1]*(u-.5)]);});
  const line=new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:'#e5be72',depthTest:false,transparent:true,opacity:.85}));line.renderOrder=55;group.add(line);
  for(const handle of ['start','mid','end']){const sphere=new T.Mesh(new T.SphereGeometry(Math.max(.065,Math.min(.16,size[0]*.015)),10,7),new T.MeshBasicMaterial({color:handle===active?'#ffe0a1':'#c89b51',depthTest:false}));sphere.position.copy(placed(p,point(p,handle)));sphere.userData.woodHandle=handle;sphere.renderOrder=60;group.add(sphere);}
  proxy.position.copy(placed(p,point(p,active)));proxy.quaternion.copy(qFor(p));proxy.scale.set(1,1,1);world.outline.visible=false;world.gizmo.showX=false;world.gizmo.showY=true;world.gizmo.showZ=true;world.gizmo.setSpace('local');world.gizmo.setMode('translate');world.gizmo.attach(proxy);syncButton();
 }
 world.setTimberEdit=(id,handle='mid')=>{if(!id){clear();const p=world.partNodes.get(api.selection()?.id);if(p)world.gizmo.attach(p);return;}const p=api.design().parts.find(p=>p.id===id);if(!p||!['panel','beam'].includes(p.type))return;ensure(p);world.timberPart=id;active=handle;rebuild();};
 world.scheduleTimberStats=commit=>{clearTimeout(timer);timer=setTimeout(()=>{api.stats();if(commit)api.commit();},160);};
 world.updateTimberPart=p=>{const previous=world.partNodes.get(p.id);if(previous)disposeGroup(previous,world.shared);const replacement=buildPart(p,api.design().hull,world.m);world.boat.add(replacement);world.materialQuality.apply(replacement);world.partNodes.set(p.id,replacement);world.applySection();if(world.timberPart===p.id)rebuild();else world.select(api.selection());};
 const select=world.select.bind(world);world.select=ref=>{select(ref);if(world.timberPart){if(ref?.kind==='part'&&ref.id===world.timberPart)rebuild();else clear();}};
 const tool=world.setTool.bind(world);world.setTool=value=>{if(world.timberPart&&value!=='translate')world.setTimberEdit(null);tool(value);};
 const setTrial=world.setTrial.bind(world);
 world.setTrial=(trial,...args)=>{if(trial)clear();return setTrial(trial,...args);};
 const pick=world.pick.bind(world);world.pick=()=>{if(world.timberPart&&group&&!world.trial){world.boat.updateMatrixWorld(true);const hit=world.ray.intersectObjects(group.children,true).find(h=>h.object.userData.woodHandle);if(hit){active=hit.object.userData.woodHandle;rebuild();return;}}pick();};
 const transform=world.events.transform;world.events.transform=(ref,node)=>{if(node!==proxy){transform(ref,node);return;}const p=api.design().parts.find(p=>p.id===world.timberPart);if(!p)return;const wood=ensure(p);wood.rake??=[0,0];const local=node.position.clone().sub(new T.Vector3(...p.position)).applyQuaternion(qFor(p).invert()),old=point(p,active);
  const edit=moveTimberControl(p,partDimensions(p,api.design().hull),active,local.toArray()),shift=new T.Vector3(...edit.offset).applyQuaternion(qFor(p));try{timberGeometry(partDimensions(p,api.design().hull),scaledWood({...p,wood:edit.wood}));}catch(error){api.notice(error.message);rebuild();return;}p.position=p.position.map((v,i)=>clamp(v+shift.getComponent(i),-80,80));p.wood=edit.wood;
  world.updateTimberPart(p);
  for(const input of document.querySelectorAll('[data-wood-kind]')){const w=scaledWood(p),kind=input.dataset.woodKind,i=Number(input.dataset.woodIndex);input.value=(kind==='taper'?w.taper[i]*100:w[kind][i]).toFixed(2);}
  world.scheduleTimberStats();
 };
 const end=world.events.transformEnd;world.events.transformEnd=()=>{clearTimeout(timer);end();};return {rebuild};
}
