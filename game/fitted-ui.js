import * as T from 'three';
import {buildPart,disposeGroup} from './assets.js';
import {partMass} from './design.js';
import {fittedBounds,planFitted,installFitted} from './fitted-construction.js';

const $=selector=>document.querySelector(selector);
const signature=d=>JSON.stringify([d.hull,d.parts,d.lines?.placed]);

export function installFittedEditor(api){
 const {world}=api;
 const proxy=new T.Object3D();world.boat.add(proxy);
 const button=document.createElement('button');button.id='open-fitted';button.textContent='内构';
 button.title='按实际船板贴合肋骨、舱壁与甲板';$('.view-tools').append(button);
 let panel=null,ghost=null,bounds=null,timer=0,drawnDesign='',busy=false;
 const field=id=>panel?.querySelector('#fit-'+id);
 const isOpen=()=>panel?.isConnected&&!world.trial;
 const settings=()=>({kind:field('kind').value==='trimmed-frame'?'frame':field('kind').value,
  trim:field('kind').value==='trimmed-frame',at:field('at').valueAsNumber,
  thickness:field('thickness').valueAsNumber,boards:field('boards').valueAsNumber,depth:field('depth').valueAsNumber});

 function clearGhost(){
  if(ghost)disposeGroup(ghost,world.shared);
  ghost=null;
 }
 function close(){
  clearTimeout(timer);clearGhost();
  if(world.gizmo.object===proxy){
   world.gizmo.detach();world.gizmo.showX=world.gizmo.showY=world.gizmo.showZ=true;
   world.gizmo.setTranslationSnap(world.snap?.25:null);
  }
  panel?.remove();panel=null;
 }
 function positionHandle(){
  if(!isOpen())return;
  const {kind,at}=settings(),deck=kind==='deck';
  if(!Number.isFinite(at))return;
  proxy.position.set(...bounds.center);proxy.position.setComponent(deck?1:0,at);
  proxy.quaternion.identity();proxy.scale.set(1,1,1);
  world.gizmo.showX=!deck;world.gizmo.showY=deck;world.gizmo.showZ=false;
  world.gizmo.setSpace('local');world.gizmo.setMode('translate');world.gizmo.setTranslationSnap(world.snap?.05:null);
  world.gizmo.attach(proxy);world.outline.visible=false;
 }
 function preview(){
  if(!isOpen()||busy)return;
  const dragging=world.gizmo.object===proxy;
  clearGhost();field('apply').disabled=true;
  try{
   const d=api.design(),parts=planFitted(d,settings());drawnDesign=signature(d);
   ghost=new T.Group();world.boat.add(ghost);
   for(const p of parts){
    const mesh=buildPart(p,d.hull,world.m);
    mesh.traverse(object=>{if(!object.isMesh)return;object.material.transparent=true;
     object.material.opacity=.56;object.material.depthWrite=false;object.material.depthTest=false;object.renderOrder=65;});
    ghost.add(mesh);
   }
   const mass=parts.reduce((sum,p)=>sum+partMass(p,d.hull),0);
   field('summary').textContent=`${parts.length} 件实际木料 · ${mass.toFixed(1)} kg`;
   field('summary').classList.remove('fit-error');field('apply').disabled=false;
   if(dragging)positionHandle();
  }catch(error){field('summary').textContent=error.message;field('summary').classList.add('fit-error');}
 }
 function schedule(){clearTimeout(timer);timer=setTimeout(preview,100);}
 function changeKind(){
  const deck=field('kind').value==='deck',frame=settings().kind==='frame';
  const axis=deck?1:0,min=bounds.min[axis]+.2,max=bounds.max[axis]-.2;
  const value=deck?bounds.min[1]+(bounds.max[1]-bounds.min[1])*.53:bounds.center[0];
  field('at').value=value.toFixed(3);field('position').value=value;
  for(const input of [field('at'),field('position')]){input.min=min;input.max=max;}
  field('position-name').textContent=deck?'甲板高度 Y · m':'纵向位置 X · m';
  field('boards-label').hidden=frame;field('depth-label').hidden=!frame;
  preview();
 }
 function open(){
  if(world.trial||busy)return;
  close();
  try{bounds=fittedBounds(api.design());}catch(error){api.notice(error.message);return;}
  world.cancelPlace();world.setTimberEdit?.(null);
  api.select({kind:'hull'});
  panel=document.createElement('section');panel.className='inspect-section fitted-inspector';panel.id='fitted-inspector';
  panel.innerHTML=`<h3>船内放样 <small>跟随当前实体截面</small></h3>
   <p class="inspector-note">拖动放样面或输入位置，预览与船板贴合的材料。</p>
   <label class="field">结构<select id="fit-kind" aria-label="内部结构类型"><option value="frame">贴合肋骨</option><option value="trimmed-frame">切削肋骨（按实体船板）</option><option value="bulkhead">水密舱壁</option><option value="deck">随形甲板</option></select></label>
   <label class="field"><span id="fit-position-name"></span><input id="fit-at" aria-label="内部结构位置（米）" type="number" step=".05"></label>
   <input id="fit-position" aria-label="滑动内部结构位置" type="range" step=".02">
   <div class="fit-tools"><button id="fit-drag">拖动放样面 ◇</button><button id="fit-close">收起</button></div>
   <label class="field">板厚／肋厚 m<input id="fit-thickness" aria-label="内构厚度（米）" type="number" min=".05" max=".3" step=".01" value=".12"></label>
   <label class="field" id="fit-boards-label">板条数量<input id="fit-boards" aria-label="内构板条数量" type="number" min="1" max="16" step="1" value="6"></label>
   <label class="field" id="fit-depth-label">肋材进深 m<input id="fit-depth" aria-label="肋材进深（米）" type="number" min=".08" max=".4" step=".01" value=".16"></label>
   <p id="fit-summary" class="fit-summary" aria-live="polite"></p>
   <button id="fit-apply" class="primary-small">制作并木销接合</button>`;
  $('#inspector-content').prepend(panel);$('#inspector-content').scrollTop=0;
  if(document.body.dataset.lesson==='bulkhead'){
   const hint=document.createElement('p');
   hint.className='lesson-panel-tip';
   hint.textContent='本关选「水密舱壁」，保留默认纵向位置。确认预览贴住船板后，制作并木销接合。';
   panel.querySelector('h3').after(hint);
  }
  field('kind').onchange=changeKind;
  field('at').oninput=()=>{field('position').value=field('at').value;schedule();};
  field('position').oninput=()=>{field('at').value=field('position').value;schedule();};
  for(const id of ['thickness','boards','depth'])field(id).oninput=schedule;
  field('drag').onclick=positionHandle;field('close').onclick=()=>{close();world.select(api.selection());};
  field('apply').onclick=()=>{
   if(busy||drawnDesign!==signature(api.design())){schedule();return;}
   const target=panel,design=api.design(),options=settings();
   busy=true;field('apply').disabled=true;field('summary').textContent='正在制作材料并检查接合…';
   requestAnimationFrame(()=>setTimeout(()=>{
    if(!isOpen()||panel!==target||api.design()!==design){busy=false;return;}
    try{
     const added=installFitted(design,options);
     close();api.refresh();document.dispatchEvent(new CustomEvent('haisi-fitted-installed',{detail:{kind:options.kind,parts:added}}));api.notice(`已安装 ${added.length} 件内构材料，可检查分舱或继续开孔加工。`);
    }catch(error){field('summary').textContent=error.message;field('apply').disabled=false;}
    finally{busy=false;}
   },0));
  };
  changeKind();document.dispatchEvent(new CustomEvent('haisi-open-panel',{detail:'inspector'}));
 }
 button.onclick=open;
 const transform=world.events.transform,start=world.events.transformStart,end=world.events.transformEnd;
 world.events.transformStart=()=>{if(world.gizmo.object!==proxy){close();start?.();}};
 world.events.transform=(ref,node)=>{
  if(node!==proxy)return transform(ref,node);
  if(!isOpen())return;
  const axis=settings().kind==='deck'?1:0;
  const value=Math.max(Number(field('at').min),Math.min(Number(field('at').max),node.position.getComponent(axis)));
  field('at').value=value.toFixed(3);field('position').value=value;schedule();
 };
 world.events.transformEnd=()=>{if(world.gizmo.object===proxy){preview();return;}end?.();};
 const cancel=world.cancelPlace.bind(world);world.cancelPlace=()=>{close();cancel();};
 const select=world.select.bind(world);world.select=ref=>{if(isOpen())close();select(ref);};
 const tool=world.setTool.bind(world);world.setTool=value=>{close();tool(value);};
 new MutationObserver(()=>{if(panel&&!panel.isConnected)close();}).observe($('#inspector-content'),{childList:true});
 const setTrial=world.setTrial.bind(world);
 world.setTrial=(trial,...args)=>{close();button.disabled=Boolean(trial);return setTrial(trial,...args);};
}
