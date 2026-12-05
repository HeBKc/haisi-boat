import './module-history.js';
import {renderStartupMessage} from './webgl-startup.js';
import {historicalTrials} from './historical-trials.js';
import {historicalBoats,restoreHistoricalSource} from './historical-boats.js';
import {lessons,lessonStarter} from './lessons.js';
import {installGameMenu} from './menu-ui.js';
import {installLessonUI} from './lesson-ui.js';
import {loadPreferences,storePreferences,wavePreferences} from './preferences.js';
import {showTrialSetup,paintWaveControl} from './trial-setup.js';
import {trialQualityLabel} from './trial-graphics.js';
import {openProjectStorage} from './project-storage.js';
import {conditions,createComparisonTrial,sampleComparison} from '../research/flood-comparison.js';
import {makeJoineryLesson} from './milling-starters.js';
import {createLoftDesign} from './loft-design.js';
import {installLoftDesk} from './loft-ui.js';
import {installSailEditor} from './sail-editor.js';
import {installTrimControls,paintTrimControls} from './sail-trim-ui.js';
import {makeRigSailer} from './rig-starter.js';
import {defaultSail} from './sail-geometry.js';
import {installFittedEditor} from './fitted-ui.js';
import {makeJoineryBoat,enableJoinery} from './starters.js';
import {installMobileUI} from './mobile-ui.js';
import {installWorkbenchControls} from './workbench-controls.js';
import {cleanGroups} from './assemblies.js';
import {addBond,bondState,worldAnchor} from './bonds.js';
import {timberScale} from './timber-geometry.js';
import {makeTimberSailer,makeCurvedBoat} from './timber-design.js';
import {installConstruction} from './construction-ui.js';
import {CATALOG,categoryNames,makeDesign,makeCutter,makePart,copy,clamp,uid,section,designStats,partDimensions,partMass,History,validateDesign,compartments} from './design.js';
import {SeaTrial} from './simulation.js';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)],esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const f=(v,n=1)=>Number.isFinite(v)?(Math.abs(v)<.5*10**-n?0:v).toFixed(n):'—';
const entry=new URLSearchParams(location.search),workshop=entry.get('workshop');
const lessonId=lessons.find(chapter=>chapter.id===entry.get('lesson'))?.id;
const storage={interior:'haisi-interior-v10',rig:'haisi-rig-v9',loft:'haisi-loft-v8',woodshop:'haisi-woodshop-v7',joinery:'haisi-joinery-v6',curved:'haisi-curved-v5',timber:'haisi-timber-v4'};
const qaKey=['loft','rig','interior'].includes(workshop)?storage[workshop]:'haisi-sandbox-v2';
const freeBuild=!lessonId&&!workshop;
const buildLocation=freeBuild?'刺桐港前 · 自由船坞':'刺桐港外 · 造船船坞';
$('#location-title').textContent=buildLocation;
const STORE_KEY=lessonId?'haisi-lesson-'+lessonId:entry.has('qa')?qaKey+'-qa':(Object.hasOwn(storage,workshop)?storage[workshop]:'haisi-sandbox-v2');
if(STORE_KEY.endsWith('-qa'))document.title+=' · 隔离验证';
let design,saved=[],reports=[],lessonSeed,lessonUI,comparison;
let settings=loadPreferences(),trialStep=1/60,trialBudget=24;
const projectStorage=lessonId?null:await openProjectStorage(STORE_KEY);
if(projectStorage?.writable===false)$('#save-state').textContent='存档暂不可写，可导出备份';
function readBlueprint(data){
 try{return restoreHistoricalSource(validateDesign(data));}catch{return null;}
}
if(projectStorage)try{
 const s=projectStorage.read();
 if(s){
  saved=Array.isArray(s.saved)?s.saved.slice(-20).map(readBlueprint).filter(Boolean):[];
  design=readBlueprint(s.current)??(saved.length?copy(saved.at(-1)):null);
  reports=Array.isArray(s.reports)?s.reports.slice(-30):[];
 }
}catch{}
async function interiorStarter(){
 const response=await fetch(new URL('../examples/interior-fitted-nanfeng.json',import.meta.url));
 if(!response.ok)throw Error('无法读取分舱试航蓝图');
 return validateDesign(await response.json());
}
if(lessonId){
 document.body.dataset.lesson=lessonId;
 try{lessonSeed=await lessonStarter(lessonId,interiorStarter);design=copy(lessonSeed);}
 catch(error){notice(error.message);}
}
if(!design&&workshop==='interior'){
 try{design=await interiorStarter();}
 catch(error){design=makeRigSailer();notice(error.message);}
}
design??=workshop==='rig'||workshop===null?makeRigSailer():workshop==='loft'?createLoftDesign():workshop==='woodshop'?makeJoineryLesson(.9):workshop==='joinery'?makeJoineryBoat():workshop==='curved'?makeCurvedBoat():makeTimberSailer();
let constructionUI,workbenchControls;
let history=new History(design),selection={kind:'hull'},category='structure',world,stats=designStats(design),trial=null,tool='translate',mirror=false,shape=false,speed=1,accumulator=0,paint=0,hullDirty=false,statsDirty=false;
const env={wind:9,windAngle:120,wave:.25},keys=new Set();
function updateWaveSettings(){
 const waves=wavePreferences(settings);
 if(trial&&!comparison)Object.assign(trial.environment,waves,{seaDepth:trial.seaDepth});
 if(trial&&!comparison)paintWaveControl($('#wave'),$('#wave-value'),$('#wave-note'),trial.environment);
}
function focusWandoDetail(kind){
 const stock=lessonSeed?.parts.find(part=>part.name===(kind==='beam'?'横向贯梁 · 2':'纵向底板 · 3'));
 const part=design.parts.find(part=>part.id===stock?.id);
 if(!part)return false;
 let point,offset;
 if(kind==='beam'){
  const contacts=design.bonds.filter(bond=>bond.type==='mortise'&&[bond.a,bond.b].includes(part.id));
  point=contacts.map(bond=>bondState(design,bond)).find(state=>state.active&&state.point[2]>0)?.point;
  offset=[1.4,1.25,1.55];
 }else{
  const cut=part.wood?.milling?.find(cut=>cut.kind==='pocket');
  if(cut)point=worldAnchor(part,cut.center);
  offset=[.35,.75,.28];
 }
 if(!point)return false;
 document.dispatchEvent(new Event('haisi-close-panels'));
 select({kind:'part',id:part.id});
 world.boat.updateMatrixWorld(true);
 const center=world.boat.localToWorld(world.controls.target.clone().set(...point));
 world.controls.target.copy(center);
 world.controls.minDistance=.45;
 world.camera.position.copy(center).add(center.clone().set(...offset));
 world.controls.update();
 return true;
}

function notice(text,duration=3500){$('#notice').textContent=text;$('#notice').classList.add('visible');clearTimeout(notice.timer);notice.timer=setTimeout(()=>$('#notice').classList.remove('visible'),duration);}
let saveRevision=0;
async function persist(){
 if(!projectStorage)return false;
 clearTimeout(persist.timer);persist.timer=null;
 const revision=++saveRevision;
 try{
  await projectStorage.write({current:design,saved,reports});
  if(revision===saveRevision)$('#save-state').textContent='已自动保存到本机';
  return true;
 }catch{
  if(revision===saveRevision)$('#save-state').textContent='保存失败，请导出备份';
  return false;
 }
}
function dirty(){
 if(!projectStorage)return;
 ++saveRevision;
 $('#save-state').textContent='正在保存…';
 clearTimeout(persist.timer);persist.timer=setTimeout(persist,350);
}
function commit(){history.commit(design);dirty();$('#undo').disabled=!history.past.length;$('#redo').disabled=!history.future.length;}
let statsBlueprint;
function statsUpdate(){displayStats(designStats(design));}
function displayStats(prepared){statsBlueprint=JSON.stringify(design);stats=prepared;if(world){world.stats=stats;world.cgMarker.position.set(...stats.cg);}$('#stat-mass').textContent=f(stats.mass/1000)+' t';$('#stat-draft').textContent=f(stats.draft,2)+' m';$('#stat-gm').textContent=f(stats.gm,2)+' m';$('#stat-gm').style.color=stats.gm<.15?'#e7a070':'';$('#stat-sail').textContent=f(stats.sailArea)+' m²';$('#part-count').textContent=design.parts.length;constructionUI?.update();}
function refreshed(){world?.setDesign(design);world?.select(selection);statsUpdate();tree();inspect();$('#design-name').value=design.name;commit();}
function select(ref){selection=ref||{kind:'hull'};world?.cancelPlace();$('#placement-hint').hidden=true;world?.select(selection);inspect();tree();}
function icon(type){const shapes={mast:'<path d="M28 6v39m-2-35h5l2 35h-9Z"/><path d="M27 10 8 43m23-33 18 33M6 45h47"/>',sail:'<path d="M14 6v40m1-37 24 4 8 30-32-2Z"/><path d="m15 17 26 3m-26 6 28 3m-28 6 30 2"/>',rudder:'<path d="M30 4v45M20 14h18v30H20Z"/><path d="M20 22h18m-18 13h18"/>',wall:'<path d="m9 11 36 0v30Q25 50 9 41Z"/><path d="M14 12v31m9-31v33m9-33v32m9-32v30"/>',beam:'<path d="m5 29 38-14 10 5-38 16Zm0 0v8l10 6v-7m0 7 38-15v-8"/>',panel:'<path d="m5 23 34-12 17 18-35 13Z"/><path d="m14 20 17 18m-6-22 16 18m-24 8v4l37-14v-3"/>',cabin:'<path d="m9 26 6-14h28l9 13ZM15 26v19h30V26Z"/><path d="M21 30h6v7h-6Zm15 1h6v8h-6Zm-6 3v11"/>',crate:'<path d="m10 15 29-5 13 13v23l-29 6-13-13Zm0 0 13 14 29-6M23 29v23"/><path d="m27 29 20 15m-19 4 19-22"/>',barrel:'<path d="M18 9q10-7 20 0l3 33q-13 10-26 0Zm0 0q10 7 20 0M16 19q13 8 23 0M16 36q13 7 25 0"/>',ballast:'<path d="m8 30 8-16 26-5 12 26-15 11-24-1Z"/><path d="m16 14 15 16 11-21M31 30l8 16M8 30l23 0 23 5"/>',lantern:'<path d="M23 11h16l4 8-4 23H23l-4-23 4-8Zm2 7h12M26 41l-2-18m12 18 2-18M27 11V6h8v5"/>',pump:'<path d="M23 16h14v29H23Zm-6 29h26M30 16V7h17v10m-17 9h15"/>',engine:'<path d="m17 18 24-3v25l-24-3ZM10 28h38"/><ellipse cx="11" cy="28" rx="4" ry="18"/><path d="M22 38v7h20"/>'};return `<svg viewBox="0 0 62 56" aria-hidden="true">${shapes[type]||shapes.beam}</svg>`;}
function palette(){const cats=['structure','rig','payload','utility'];$('#categories').innerHTML=cats.map(c=>`<button data-category="${c}" class="${category===c?'active':''}">${{structure:'结构',rig:'桅帆',payload:'载荷',utility:'设备'}[c]}</button>`).join('');$('#part-palette').innerHTML=CATALOG.filter(p=>p.category===category&&!p.hidden).map(p=>`<button class="part-card" data-place="${p.type}" title="${p.description}">${icon(p.icon)}<span>${p.name}</span><small>+</small></button>`).join('');$$('[data-category]').forEach(b=>b.onclick=()=>{category=b.dataset.category;palette();});$$('[data-place]').forEach(b=>b.onclick=()=>startPlace(b.dataset.place));}
function tree(){
 const tree=$('#part-tree'),scroll=tree.scrollTop,focused=tree.contains(document.activeElement)?document.activeElement.dataset.entity:null;
 const icons={sail:'◩',mast:'╽',bulkhead:'▥',cargo:'◇',cabin:'⌂',rudder:'┥',ballast:'⬡'};
 tree.innerHTML=`<button data-entity="hull" class="${selection?.kind==='hull'?'active':''}"><span class="tree-icon">▱</span><span class="part-tree-name">${design.hull.enabled===false?'木料装配':'参数化船体'}</span><small>${design.hull.enabled===false?design.parts.length+' 件':f(design.hull.length,0)+' m'}</small></button>`+
  design.parts.map((p,i)=>`<button data-entity="${esc(p.id)}" class="${selection?.id===p.id?'active':''}"><span class="tree-icon">${icons[p.type]||'⊞'}</span><span class="part-tree-name">${esc(p.name)}</span><small>${String(i+1).padStart(2,'0')}</small></button>`).join('');
 for(const row of tree.querySelectorAll('[data-entity]')){
  row.onclick=()=>select(row.dataset.entity==='hull'?{kind:'hull'}:{kind:'part',id:row.dataset.entity});
  if(focused&&focused===row.dataset.entity)row.focus({preventScroll:true});
 }
 workbenchControls?.filterTree();
 tree.scrollTop=scroll;
}
const num=(id,label,value,min,max,step=.1)=>`<label class="field">${label}<input type="number" id="${id}" value="${f(value,step<.1?2:1)}" min="${min}" max="${max}" step="${step}"></label>`;
function statsHTML(){return `<div class="summary-grid"><div><small>总质量</small><b>${f(stats.mass/1000)} <em>t</em></b></div><div><small>可用浮力</small><b>${f((stats.maxDisplacement-stats.mass)/1000,0)} <em>t</em></b></div><div><small>最低干舷</small><b>${f(stats.freeboard,2)} <em>m</em></b></div><div><small>重心高度</small><b>${f(stats.cg[1],2)} <em>m</em></b></div></div>${stats.gm<.15?'<p class="warning-line">初稳性较低。尝试增加船宽、降低上层重量或把压载放低，实际海试仍可能倾覆。</p>':''}`;}
function inspect(){workbenchControls?.syncSelection();if(trial){trialInspector();return;}const panel=$('#inspector-content');
 if(selection?.kind==='part'){
  const p=design.parts.find(p=>p.id===selection.id);if(!p){selection={kind:'hull'};inspect();return;}const t=CATALOG.find(t=>t.type===p.type),dims=partDimensions(p,design.hull);
  panel.innerHTML=`<p class="entity-eyebrow">${categoryNames[t.category]} / COMPONENT</p><h2 class="entity-title">${esc(p.name)}</h2><p class="entity-description">${t.description}</p>${p.type==='lantern'?'<label class="field checkbox"><input id="part-lamp" type="checkbox" '+(p.lightOn!==false?'checked':'')+'>点亮此船灯</label>':''}<label class="field">部件名称<input id="part-name" maxlength="30" value="${esc(p.name)}" style="width:115px"></label><div class="inspect-section"><h3>位置 <small>m / 船体坐标</small></h3>${axes('position',p.position)}<h3 style="margin-top:17px">旋转 <small>°</small></h3>${axes('rotation',p.rotation.map(v=>v*180/Math.PI))}<h3 style="margin-top:17px">缩放 <small>三轴独立</small></h3>${axes('scale',p.scale)}</div><div class="inspect-section"><h3>材料与质量 <small>实时参与计算</small></h3>${num('part-density','等效密度 kg/m³',p.density,0,12000,10)}<label class="field">表面颜色<input type="color" id="part-color" value="${p.color}"></label><div class="field"><span>尺寸 m</span><span id="part-dims">${dims.map(v=>f(v,2)).join(' × ')}</span></div><div class="field"><span>部件质量</span><output id="part-mass">${f(partMass(p,design.hull)/1000,2)} t</output></div></div><div class="inspector-actions"><button id="duplicate">复制 Ctrl+D</button><button id="mirror-part">镜像副本</button><button class="danger" id="delete-part">删除 Del</button></div><p class="inspector-note">G 移动 / R 旋转 / S 缩放。直接拖动场景中的彩色坐标轴；关闭吸附可连续调整。</p>`;
  const lamp=$('#part-lamp');if(lamp)lamp.onchange=()=>{p.lightOn=lamp.checked;commit();};
  $$('[data-axis]').forEach(input=>{input.oninput=()=>{let v=Number(input.value);if(!Number.isFinite(v))return;const prop=input.dataset.axis,i=Number(input.dataset.i);if(prop==='scale')v=timberScale(p,i,v);else if(prop==='position')v=clamp(v,-80,80);else v=v*Math.PI/180;p[prop][i]=v;world.setDesign(design);statsUpdate();$('#part-mass').textContent=f(partMass(p,design.hull)/1000,2)+' t';$('#part-dims').textContent=partDimensions(p,design.hull).map(v=>f(v,2)).join(' × ');dirty();};input.onchange=()=>{commit();};});
  $('#part-name').onchange=e=>{p.name=e.target.value||t.name;commit();tree();};$('#part-density').oninput=e=>{p.density=clamp(Number(e.target.value)||0,0,12000);statsUpdate();$('#part-mass').textContent=f(partMass(p,design.hull)/1000,2)+' t';dirty();};$('#part-density').onchange=commit;$('#part-color').oninput=e=>{p.color=e.target.value;world.setDesign(design);dirty();};$('#part-color').onchange=commit;$('#duplicate').onclick=()=>duplicate(false);$('#mirror-part').onclick=()=>duplicate(true);$('#delete-part').onclick=deleteSelected;return;
 }
 const historical=historicalBoats.find(ship=>ship.id===design.historicalSource);
 if(historical&&design.hull.enabled===false){
  panel.innerHTML=`<h2 class="entity-title">${esc(design.name)}</h2>${statsHTML()}
   <section class="inspect-section"><h3>蓝图参考船型</h3>
   <p>${esc(historical.name)}</p><p>${esc(historical.evidence)}</p>
   <p>${esc(historical.modelNote)}</p>
   <a href="${historical.source}" target="_blank" rel="noopener noreferrer">查阅考古出处 ↗</a>
   ${historical.constructionSource?`<p><a href="${historical.constructionSource}" target="_blank" rel="noopener noreferrer">查看构造测绘 ↗</a></p>`:''}
   <p class="inspector-note">当前设计的构件和数值可能随编辑而改变。</p></section>`;
  return;
 }
 const h=design.hull,s=selection?.kind==='station'?h.stations.find(s=>s.id===selection.id):null;
 panel.innerHTML=`<p class="entity-eyebrow">PROCEDURAL HULL / 船型设计</p><h2 class="entity-title">${s?'船型截面 S'+String(h.stations.indexOf(s)+1).padStart(2,'0'):'一艘船，无数种可能'}</h2><p class="entity-description">${s?'拖动金色控制点改变轮廓。上缘点控制宽度与舷高，底部点控制龙骨线。':'通过截面决定船的轮廓。宽度、龙骨线、舷高与舭部曲率共同决定排水和稳性。'}</p>${s?'':statsHTML()}<div class="inspect-section"><h3>整体尺寸与材料 <small>参数化建模</small></h3>${num('hull-length','船体长度 m',h.length,6,60,.25)}${num('hull-thickness','船板厚度 m',h.thickness,.03,.6,.01)}${num('hull-density','木材密度 kg/m³',h.density,100,2000,10)}<label class="field checkbox"><input id="hull-deck" type="checkbox" ${h.deck?'checked':''}>生成完整甲板</label></div><div class="inspect-section"><h3>船型截面 <small>${h.stations.length} 个控制截面</small></h3><div class="station-list">${h.stations.map((ss,i)=>`<button data-station="${ss.id}" class="${ss.id===s?.id?'active':''}" title="距艉 ${f(ss.u*100,0)}%">S${String(i+1).padStart(2,'0')}</button>`).join('')}</div></div>${s?`<div class="inspect-section"><h3>当前截面 <small>左右舷对称</small></h3>${num('station-u','纵向位置 %',s.u*100,0,100,.1)}${num('station-width','船宽 m',s.width,.1,24,.1)}${num('station-keel','龙骨高度 m',s.keel,-2,s.sheer-.3,.1)}${num('station-sheer','舷缘高度 m',s.sheer,s.keel+.3,12,.1)}${num('station-flare','舭部曲率',s.flare,.2,2,.05)}<div class="inspector-actions"><button id="add-station">插入截面</button><button id="remove-station" class="danger" ${s.u===0||s.u===1||h.stations.length<=3?'disabled':''}>删除截面</button></div></div>`:'<button class="primary-small" id="start-shape">进入船型雕塑模式 ◇</button><button class="primary-small" id="add-station">增加控制截面 ＋</button>'}<p class="inspector-note">数值使用教学设定。自由改变船型并不保证它能稳定漂浮；把设计放进海里检验。</p>`;
 for(const [id,key,min,max] of [['hull-length','length',6,60],['hull-thickness','thickness',.03,.6],['hull-density','density',100,2000]])bindNumber(id,v=>{h[key]=clamp(v,min,max);});$('#hull-deck').onchange=e=>{h.deck=e.target.checked;refreshed();};
 $$('[data-station]').forEach(b=>b.onclick=()=>{shape=true;world.setShape(true);$('#shape-mode').classList.add('active');select({kind:'station',id:b.dataset.station,handle:'side'});});$('#start-shape')?.addEventListener('click',()=>{setShape(true);select({kind:'station',id:h.stations[Math.floor(h.stations.length/2)].id,handle:'side'});});$('#add-station').onclick=addStation;
 if(s){for(const [id,key,min,max] of [['station-width','width',.1,24],['station-keel','keel',-2,s.sheer-.3],['station-sheer','sheer',s.keel+.3,12],['station-flare','flare',.2,2]])bindNumber(id,v=>{s[key]=clamp(v,min,max);});$('#station-u').disabled=s.u===0||s.u===1;bindNumber('station-u',v=>{const i=h.stations.indexOf(s);if(i>0&&i<h.stations.length-1)s.u=clamp(v/100,h.stations[i-1].u+.01,h.stations[i+1].u-.01);});$('#remove-station').onclick=()=>{h.stations=h.stations.filter(v=>v!==s);selection={kind:'hull'};refreshed();};}
}
function axes(prop,values){return `<div class="axis-inputs">${values.map((v,i)=>`<label>${['X','Y','Z'][i]}<input aria-label="${{position:'位置',rotation:'旋转',scale:'缩放'}[prop]} ${['X','Y','Z'][i]}" type="number" data-axis="${prop}" data-i="${i}" value="${f(v,2)}" step="${prop==='rotation'?5:.1}"></label>`).join('')}</div>`;}
function bindNumber(id,change){const el=$('#'+id);el.oninput=()=>{if(!Number.isFinite(el.valueAsNumber))return;change(el.valueAsNumber);world.setDesign(design);statsUpdate();commit();};el.onchange=()=>{commit();};}
function addStation(){if(design.hull.stations.length>=24){notice('最多 24 个控制截面。');return;}const h=design.hull,list=h.stations;let i=selection?.kind==='station'?list.findIndex(s=>s.id===selection.id):-1;if(i<0||i===list.length-1||list[i+1].u-list[i].u<.025){let gap=0;for(let j=0;j<list.length-1;j++)if(list[j+1].u-list[j].u>gap){gap=list[j+1].u-list[j].u;i=j;}}const u=(list[i].u+list[i+1].u)/2,values=section(h,(u-.5)*h.length),s={id:uid(),u,...values};list.splice(i+1,0,s);shape=true;selection={kind:'station',id:s.id,handle:'side'};world.setShape(true);$('#shape-mode').classList.add('active');refreshed();}
function setShape(value){shape=value;world.setShape(value);$('#shape-mode').classList.toggle('active',value);if(value){notice('选择金色截面点，再拖动坐标轴。亦可在右侧精确编辑。');}else if(selection?.kind==='station')select({kind:'hull'});}
function startPlace(type,repeating=false){
 if(trial)return;
 if(design.parts.length>=300){notice('当前蓝图达到 300 个部件上限。');return;}
 world.setTimberEdit?.(null);
 world.startPlace(type);
 workbenchControls.placementStarted(CATALOG.find(part=>part.type===type).name,repeating);
 for(const button of $$('[data-place]'))button.classList.toggle('active',button.dataset.place===type);
}
function canceledPlacement(){
 workbenchControls?.placementCanceled();
 for(const button of $$('[data-place]'))button.classList.remove('active');
}
function focusSelection(){
 world?.focus(constructionUI?.selectedParts());
}
function cancelPlace(){
 if(!world)return;
 const editing=!trial&&(!!world.placeType||!$('#placement-hint').hidden);
 if(trial){world.damageTool=false;$('#damage-tool').classList.remove('active');}
 world.cancelPlace();$('#placement-hint').hidden=true;
 if(editing)world.select(selection);
 workbenchControls?.syncSelection();
}
function placed(type,pos,shift,support){
 const mirrored=mirror&&Math.abs(pos[2])>.1;
 if(design.parts.length+(mirrored?2:1)>300){notice('已达到 300 个部件上限。');cancelPlace();return;}
 const repeating=workbenchControls.repeatPlacement();
 const p=makePart(type,pos.map(v=>clamp(v,-80,80)));
 if(type==='sail')p.rig=defaultSail();
 design.parts.push(p);
 let mounted=false;
 if(type==='lantern'&&support){
  if(!design.bondMode){p.attachTo=support;mounted=true;}
  else if((design.bonds?.length??0)<2000){
   try{addBond(design,support,p.id,{pointA:p.position,pointB:p.position,area:.018});mounted=true;}catch{}
  }
 }
 if(mirrored){
  const other=copy(p);
  other.id=uid();other.position[2]*=-1;other.rotation[0]*=-1;other.rotation[1]*=-1;
  if(other.rig)other.rig.face=-1;
  design.parts.push(other);
 }
 selection={kind:'part',id:p.id};refreshed();
 if((shift||repeating)&&design.parts.length<300)startPlace(type,repeating);
 notice('已放置 '+p.name+'。'+(type==='lantern'&&design.bondMode?(mounted?'已固定到所选部件。':'可用接合工具将船灯固定在船上。'):''));
}
function duplicate(reflect){const p=design.parts.find(p=>p.id===selection?.id);if(!p||trial)return;if(design.parts.length>=300){notice('已达到 300 个部件上限。');return;}const q=copy(p);q.id=uid();q.name=(p.name+' 副本').slice(0,80);if(reflect){q.position[2]*=-1;q.rotation[0]*=-1;q.rotation[1]*=-1;if(q.rig)q.rig.face=-(q.rig.face??1);if(q.wood){if(q.wood.loft)for(const ring of q.wood.loft)for(const point of ring)point[2]*=-1;q.wood.bend[1]*=-1;if(q.wood.rake)q.wood.rake[1]*=-1;if(q.wood.milling)for(const c of q.wood.milling){c.center[2]*=-1;if(c.params)c.params.offsetZ*=-1;if(c.rotation){c.rotation[0]*=-1;c.rotation[1]*=-1;}}if(q.wood.cut){q.wood.cut[1]*=-1;q.wood.cut[3]*=-1;}}if(q.seal)for(const solid of q.seal.solids){for(const v of solid.vertices)v[2]*=-1;for(const f of solid.faces)f.reverse();}}else q.position[0]+=.75;design.parts.push(q);selection={kind:'part',id:q.id};refreshed();}
function deleteSelected(){if(trial||selection?.kind!=='part')return;design.parts=design.parts.filter(p=>p.id!==selection.id);for(const p of design.parts)if(p.attachTo===selection.id)p.attachTo='auto';cleanGroups(design);selection={kind:'hull'};refreshed();notice('部件已移除，可按 Ctrl+Z 撤销。');}
function undo(redo=false){if(trial)return;const d=redo?history.redo():history.undo();if(!d)return;design=d;if(selection?.kind!=='part'||!design.parts.some(p=>p.id===selection.id))selection={kind:'hull'};world.setDesign(design);world.select(selection);statsUpdate();tree();inspect();$('#design-name').value=design.name;dirty();$('#undo').disabled=!history.past.length;$('#redo').disabled=!history.future.length;}
function transform(ref,node){if(trial)return;if(ref.kind==='part'){const p=design.parts.find(p=>p.id===ref.id);p.position=node.position.toArray().map(v=>clamp(v,-80,80));p.rotation=[node.rotation.x,node.rotation.y,node.rotation.z];p.scale=node.scale.toArray().map((v,i)=>timberScale(p,i,v));node.scale.set(...p.scale);}else if(ref.kind==='station'){const h=design.hull,s=h.stations.find(s=>s.id===ref.id),i=h.stations.indexOf(s);if(i>0&&i<h.stations.length-1)s.u=clamp(node.position.x/h.length+.5,h.stations[i-1].u+.01,h.stations[i+1].u-.01);if(ref.handle==='bottom')s.keel=clamp(node.position.y,-2,s.sheer-.3);else{s.width=clamp(Math.abs(node.position.z)*2,.1,24);s.sheer=clamp(node.position.y,s.keel+.3,12);}hullDirty=true;}statsDirty=true;dirty();}
function transformEnd(){
 if(!selection)return;
 hullDirty=false;statsDirty=false;
 world.setDesign(design);statsUpdate();inspect();tree();commit();
}
function download(name,text,mime='application/json'){const url=URL.createObjectURL(new Blob([text],{type:mime})),a=document.createElement('a');a.download=name;a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);}
async function saveBlueprint(silent=false){
 const i=saved.findIndex(d=>d.id===design.id);
 if(i<0)saved.push(copy(design));else saved[i]=copy(design);
 saved=saved.slice(-20);
 if(silent)return;
 notice(await persist()?'蓝图已保存，可从蓝图库载入。':'本机保存失败，请导出蓝图备份。');
}
function modal(html){$('#dialog-content').innerHTML=html;$('#dialog').showModal();if(trial){trial.paused=true;$('#pause-trial').textContent='▷ 继续';}}
$('#close-dialog').onclick=()=>$('#dialog').close();$('#dialog').addEventListener('click',e=>{if(e.target===$('#dialog')){const r=$('#dialog').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)$('#dialog').close();}});
function loadDesign(d,preparedStats){
 const next=restoreHistoricalSource(validateDesign(d)),joinery=entry.get('workshop')==='joinery';
 if(trial)endTrial(false);
 saveBlueprint(true);design=next;
 if(joinery)enableJoinery(design);
 history=new History(design);selection={kind:'hull'};
 world.setDesign(design);world.select(selection);world.cameraView('perspective');
 if(preparedStats&&!joinery)displayStats(preparedStats);else statsUpdate();
 tree();inspect();$('#design-name').value=design.name;persist();$('#dialog').close();
}
function loadHistoricalBlueprint(button){
 const dialog=$('#dialog'),content=$('#dialog-content');
 const controls=[...content.querySelectorAll('button:not(:disabled)')];
 content.querySelector('.historical-load-status')?.remove();
 const status=document.createElement('p');
 status.className='historical-load-status';
 status.setAttribute('role','status');
 status.textContent='正在生成船体和计算船舶参数。关闭蓝图库可取消。';
 button.after(status);
 for(const control of controls)control.disabled=true;
 let worker;
 function finish(error,result){
  worker?.terminate();
  dialog.removeEventListener('close',cancel);
  for(const control of controls)control.disabled=false;
  if(!dialog.open||!content.contains(button)){status.remove();return;}
  if(result&&!error)try{loadDesign(result.design,result.stats);}catch(cause){error=cause.message;}
  if(error){status.textContent=error;button.focus();}
  else status.remove();
 }
 function cancel(){finish();}
 dialog.addEventListener('close',cancel,{once:true});
 try{
  worker=new Worker(new URL('./historical-loader.js',import.meta.url),{type:'module'});
  worker.onmessage=({data})=>finish(data.error,data);
  worker.onerror=()=>finish('无法加载考古蓝图，请重新打开蓝图库后重试。');
  worker.onmessageerror=()=>finish('无法读取考古蓝图，请重试。');
  worker.postMessage(button.dataset.history);
 }catch(error){finish(error.message);}
}

function historicalVerification(ship){
 const result=historicalTrials.rows[ship.id];
 if(!result)return '';
 const conditions={calm:'静水',beam:'侧风 5 m/s、浪幅 0.12 m'};
 return '<details><summary>试航与几何记录</summary>'+
  '<p>初始几何 · '+result.parts+' 件主体 · '+result.penetrations+' 对实体重叠 · '+result.inactive+' 条失效接合 · '+result.leaks+' 处可疑漏缝'+(result.truncated?'（扫描未完）':'')+'</p>'+
  Object.entries(result.runs).map(([id,run])=>'<p>'+conditions[id]+' · '+run.seconds+' 秒<br>'+
   (run.finite?('断接 '+run.broken+' · 峰值进水 '+f(run.peakWater,3)+' m³ · 最低干舷 '+f(run.minFreeboard,2)+' m · 最大横倾 '+f(run.peakHeel,2)+'°'):'计算异常')+'</p>'+
   (run.overloads?.length?'<ul>'+run.overloads.map(event=>'<li>'+f(event.seconds,2)+' 秒，'+esc(event.parts.join(' ↔ '))+'</li>').join('')+'</ul>':'')).join('')+
  '<p>使用默认构造、空载和无主动破损的教学模拟。</p></details>';
}
function blueprints(){
 const templates=[
  ['interior','panel','南风 · 分舱试航舟','随形甲板、肋骨与两个封闭舱。'],
  ['rig','sail','南风 · 双桅试航舟','放样船壳与两面可独立调节的帆。'],
  ['junk','sail','远洋商船','虚构样船，配双桅、舱壁和低位压载。'],
  ['empty','panel','空白船型','保留参数化船壳，从零装配。'],
  ['cutter','rudder','轻型快船','短而窄的单桅样船。'],
 ];
 modal(`<div class="library-heading"><h2>蓝图库</h2>
  <div class="library-actions"><button id="import-blueprint">导入 JSON</button><button id="modal-export">导出当前</button></div>
 </div>
 <div class="library-tabs" aria-label="蓝图库分类">
  <button data-library="templates" aria-pressed="true" aria-controls="library-templates">建造起点</button>
  <button data-library="history" aria-pressed="false" aria-controls="library-history">考古船型</button>
  <button data-library="saved" aria-pressed="false" aria-controls="library-saved">本机蓝图 <small>${saved.length} / 20</small></button>
 </div>
 <section id="library-templates" aria-label="建造起点">
  <div class="blueprint-grid">${templates.map(([id,shape,name,description])=>`
    <button class="blueprint-card" data-template="${id}">${icon(shape)}<b>${name}</b><span>${description}</span></button>`).join('')}</div>
 </section>
 <section id="library-history" aria-label="考古船型" hidden>
  <p class="library-note">按考古记录的残体尺度制作的可编辑工序稿。型线、未保存的部位及多数接合参数为教学估绘。</p>
  <div class="blueprint-grid historical-grid">${historicalBoats.map(ship=>`
   <article class="historical-blueprint">
    <button class="blueprint-card" data-history="${ship.id}"><b>${ship.name}</b></button>
    <p>${ship.evidence} <a href="${ship.source}" target="_blank" rel="noopener noreferrer">考古出处 ↗</a></p>
    <details><summary>建模依据与范围</summary><p>${ship.modelNote}
     ${ship.constructionSource?`<a href="${ship.constructionSource}" target="_blank" rel="noopener noreferrer">构造测绘 ↗</a>`:''}</p></details>
    ${historicalVerification(ship)}
   </article>`).join('')}</div>
 </section>
 <section id="library-saved" aria-label="本机蓝图" hidden>${saved.map(d=>`
  <div class="saved-blueprint"><b>${esc(d.name)}</b><small>${d.parts.length} 件 · ${f(d.hull.length,0)} m</small><button data-load="${esc(d.id)}">载入 →</button></div>`).join('')
  ||'<p class="library-note">点击「保存」，将当前设计存入本机蓝图库。</p>'}</section>`);
 const tabs=$$('#dialog-content [data-library]');
 for(const tab of tabs)tab.onclick=()=>{
  for(const item of tabs){
   const active=item===tab;
   item.setAttribute('aria-pressed',String(active));
   document.getElementById(item.getAttribute('aria-controls')).hidden=!active;
  }
 };
 document.querySelectorAll('[data-history]').forEach(button=>button.onclick=()=>loadHistoricalBlueprint(button));
 document.querySelectorAll('[data-template]').forEach(b=>b.onclick=async()=>{if(b.dataset.template==='interior'){try{loadDesign(await interiorStarter());}catch(error){notice(error.message);}return;}if(b.dataset.template==='rig'){loadDesign(makeRigSailer());return;}const d=b.dataset.template==='cutter'?makeCutter():makeDesign(b.dataset.template==='empty'?'empty':'junk');loadDesign(d);});$$('[data-load]').forEach(b=>b.onclick=()=>loadDesign(saved.find(d=>d.id===b.dataset.load)));$('#import-blueprint').onclick=()=>$('#import-file').click();$('#modal-export').onclick=exportDesign;
}
function exportDesign(){download('haisi-'+design.name.replace(/[^\p{L}\p{N}]+/gu,'-')+'.json',JSON.stringify(design,null,2));notice('蓝图已导出，可在其他设备导入继续建造。');}
$('#import-file').onchange=async e=>{const file=e.target.files[0];if(!file)return;try{if(file.size>32*1024*1024)throw Error('蓝图文件不得超过 32 MiB');const d=validateDesign(JSON.parse(await file.text()));loadDesign(d);notice('已载入 '+d.name);}catch(err){notice('无法导入：'+err.message);}e.target.value='';};
let preparingTrial=false;
function startTrial(){
 if(!world||trial||preparingTrial||lessonId){
  if(lessonId)notice('请按教学任务中的步骤继续。');
  return;
 }
 showTrialSetup({modal,settings,environment:env,onLaunch:(next,weather)=>{
  settings={...settings,...next};storePreferences(settings);Object.assign(env,weather);updateWaveSettings();
  launchPreparedTrial();
 }});
}
async function launchPreparedTrial(){
 if(!world||trial||preparingTrial||lessonId)return;
 preparingTrial=true;
 const requestedDesign=design,requestedSettings=settings;
 const buttons=[$('#launch'),$('#mode-sail')],status=$('#side-status'),dialog=$('#dialog');
 const states=buttons.map(button=>button.disabled),previous=status.textContent;
 const controller=new AbortController();
 const cancel=()=>{if(!dialog.open)controller.abort();};
 for(const button of buttons){button.disabled=true;button.setAttribute('aria-busy','true');}
 status.textContent='正在准备试航…';
 modal('<h2>正在准备试航</h2><p id="trial-check-status" role="status">正在计算浮力、舱室和结构接合…</p>');
 const progress=$('#trial-check-status');
 const paintProgress=()=>new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
 dialog.addEventListener('close',cancel);
 try{
  await paintProgress();
  controller.signal.throwIfAborted();
  const prepared=statsBlueprint===JSON.stringify(design)?stats:undefined;
  const next=new SeaTrial(design,{...env,...wavePreferences(settings)},prepared);
  document.body.classList.add('sea-mode');
  world.temporalComparison=false;
  progress.textContent='正在绘制试航画面…';
  const result=await world.prepareTrialGraphics(next,settings,(_reason,graphics,backend)=>{
   progress.textContent=backend==='webgpu'?'正在尝试绘制 WebGPU 首帧。':
    '正在用「'+trialQualityLabel(graphics)+'」画质重试 WebGL 画面。';
   return paintProgress();
  },controller.signal);
  controller.signal.throwIfAborted();
  if(!result.settings)throw Error(result.reason);
  settings=result.requestedSettings??result.settings;
  const fallback=result.recovered?'图形设备已恢复，本次使用流畅画质。':
    result.webgpu?'本次使用 WebGPU 进入试航。':
    result.reason?'原画质绘制失败，本次使用「'+trialQualityLabel(world.graphics)+'」。':
    result.settings!==settings?'已进入试航，正在根据当前设备调节画质。':'';
  dialog.close();
  beginTrial(next,fallback);
 }catch(error){
  if(!trial){
   document.body.classList.remove('sea-mode');
   if(world.trial){world.releaseTemporalTrial();world.setTrial(null,requestedSettings);}
   status.textContent=previous;
  }
  if(controller.signal.aborted)notice('已取消启航。');
  else{if(dialog.open)dialog.close();notice('无法启动试航：'+error.message,6500);}
 }finally{
  dialog.removeEventListener('close',cancel);
  preparingTrial=false;
  buttons.forEach((button,index)=>{
   if(design===requestedDesign)button.disabled=states[index];
   button.removeAttribute('aria-busy');
  });
 }
}
function updateNightButtons(){
 const night=$('#trial-night'),lights=$('#trial-lights');
 night.hidden=Boolean(comparison);
 night.setAttribute('aria-pressed',String(Boolean(world.night)));
 night.textContent=world.night?'☀ 切回白天':'☾ 夜间行船';
 lights.hidden=!design.parts.some(part=>part.type==='lantern');
 lights.setAttribute('aria-pressed',String(settings.boatLights));
 lights.textContent=settings.boatLights?'关闭船灯':'点亮船灯';
}
function beginTrial(next,fallback){
 cancelPlace();
 world.temporalComparison=Boolean(comparison);
 if(world.trial!==next)world.setTrial(next);
 trial=next;
 trialStep=comparison?conditions.step:1/settings.physicsHz;
 trialBudget=comparison?24:settings.maxSteps;
 speed=comparison?1:settings.speed;document.body.classList.add('sea-mode');accumulator=0;updateNightButtons();world.showCG=false;$('#cg-toggle').classList.remove('active');$('#build-palette').hidden=true;$('#sail-controls').hidden=false;$('#editor-tools').hidden=true;$('#sea-hud').hidden=false;$('#trial-actions').hidden=false;$('#launch').hidden=true;$('#mode-build').classList.remove('active');$('#mode-sail').classList.add('active');$('#location-title').textContent='刺桐港外 · 自由海试';$('#location-subtitle').textContent='风帆 · 波浪 · 舵力 · 浮力 · 进水';$('#side-status').textContent='海试进行中';$('#design-name').disabled=true;renderTrialControls();trialInspector();paintTrial();if(fallback)notice(fallback,6500);else if(!comparison)notice(document.body.classList.contains('mobile-layout')?'已下水。左下操舵面板可调整帆力和舵角；点击标题可收起。':'已下水。W/S 调整帆力与油门，A/D 操舵；点击“制造破损”后点选船壳。');}
function endTrial(showReport=true){if(!trial)return;const s=trial,report={time:new Date().toISOString(),name:design.name,duration:s.time,peakHeel:s.peakHeel,environment:copy(s.environment),waterDepth:s.seaDepth,metrics:copy(s.metrics),sheets:Object.fromEntries([...s.rigs].map(([id,rig])=>[id,rig.sheet])),design:copy(design)};if(!comparison){reports.push(report);reports=reports.slice(-30);}comparison=null;trial=null;document.body.classList.remove('sea-mode');world.setTrial(null,settings);$('#build-palette').hidden=false;$('#sail-controls').hidden=true;$('#editor-tools').hidden=false;$('#sea-hud').hidden=true;$('#trial-actions').hidden=true;$('#launch').hidden=false;$('#mode-build').classList.add('active');$('#mode-sail').classList.remove('active');$('#location-title').textContent=buildLocation;$('#location-subtitle').textContent='自由建造 / 无固定拼装顺序';$('#side-status').textContent='可编辑 · 本地计算';$('#design-name').disabled=false;world.damageTool=false;$('#placement-hint').hidden=true;$('#damage-tool').classList.remove('active');selection={kind:'hull'};world.select(selection);statsUpdate();inspect();persist();if(showReport)modal(`<p class="entity-eyebrow">SEA TRIAL REPORT</p><h2>把这一次发现，带回船坞。</h2><p>${esc(design.name)} · 实际计算时间 ${f(s.time,0)} s</p><table class="modal-table"><tr><th>航行距离</th><td>${f(s.metrics.distance)} m</td><th>最终航速</th><td>${f(s.metrics.speed)} kn</td></tr><tr><th>最大横倾</th><td>${f(s.peakHeel)}°</td><th>最终进水</th><td>${f(s.metrics.water,2)} m³</td></tr></table><p>${s.peakHeel>25?'船体发生明显倾斜。检查重心与帆面侧向作用，增加船宽或低位压载，再做一次对照。':s.metrics.water>1?'进水已影响浮态。尝试新增完整舱壁或舱底泵，比较同样破损后的进水范围。':'现在可以改变一个设计因素：船型、帆面、压载或货物位置，然后再次试航。'}</p><button class="primary-small" id="report-export">导出本次完整海试数据 ↓</button>`);if(showReport)$('#report-export').onclick=()=>download('haisi-trial.json',JSON.stringify({...report,track:s.track,holes:s.holes},null,2));}
function renderTrialControls(){$('#sail-controls').innerHTML=`<h2>航行控制</h2><label class="field">帆力 / 油门 <output id="throttle-value">${f(trial.throttle*100,0)}%</output></label><input aria-label="帆力和油门" id="throttle" type="range" min="0" max="1" value="${trial.throttle}" step=".01" style="width:100%"><label class="field">舵角 <output id="rudder-value">0°</output></label><input aria-label="舵角" id="rudder" type="range" min="-1" max="1" value="0" step=".01" style="width:100%"><p class="trial-controls-hint">W / S 帆力与油门<br>A / D 左右操舵 · X 回正<br>空格 暂停 · 拖动环绕观察</p><div class="trial-environment"><h3 class="side-title">海况与试验条件</h3><label class="field">风速 m/s <output id="wind-value">${env.wind}</output></label><input id="wind" aria-label="风速" type="range" min="0" max="60" step=".5" value="${env.wind}" style="width:100%"><label class="field">风向 ° <output id="wind-angle-value">${env.windAngle}</output></label><input id="wind-angle" aria-label="风向" type="range" min="0" max="360" step="5" value="${env.windAngle}" style="width:100%"><p class="inspector-note">本次水深 ${trial.seaDepth} m · 下次启航可更换水域</p><label class="field">手动浪幅 m <output id="wave-value">${env.wave}</output></label><input id="wave" aria-label="浪幅" type="range" min="0" max="1.8" step=".05" value="${env.wave}" style="width:100%"><p id="wave-note" class="inspector-note" aria-live="polite"></p><label class="field">计算倍率<select id="trial-speed" aria-label="计算倍率"><option value="0.5">0.5×</option><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></label><label class="field">破口面积 m²<input id="hole-area" aria-label="破口面积" type="number" min=".01" max="2" step=".01" value=".08" style="width:65px"></label></div><div class="mission"><h3>第一段远航</h3><p id="mission-description">驶离船坞 200 m，并让船体保持漂浮。远处的黄色浮标指向试航水域。</p><div class="progress"><span id="mission-progress" style="width:0%"></span></div></div>`;
 $('#throttle').oninput=e=>{trial.throttle=Number(e.target.value);$('#throttle-value').textContent=f(trial.throttle*100,0)+'%';};$('#rudder').oninput=e=>{trial.rudder=Number(e.target.value);$('#rudder-value').textContent=f(trial.rudder*31.5,0)+'°';};for(const [id,key,out] of [['wind','wind','wind-value'],['wind-angle','windAngle','wind-angle-value'],['wave','wave','wave-value']])$('#'+id).oninput=e=>{env[key]=Number(e.target.value);trial.environment[key]=env[key];updateWaveSettings();if(key!=='wave')$('#'+out).textContent=env[key];};$('#trial-speed').value=speed;$('#trial-speed').onchange=e=>speed=Number(e.target.value);installTrimControls($('#sail-controls'),trial);paintWaveControl($('#wave'),$('#wave-value'),$('#wave-note'),trial.environment);
}
function trialInspector(){$('#inspector-content').innerHTML=`${[['trial-time','海试时间','s'],['trial-heel','横倾','°'],['trial-trim','纵倾','°'],['trial-freeboard','最低干舷','m'],['trial-water','总进水量','m³'],['trial-mass','当前总质量','t']].map(([id,name,unit])=>`<div class="trial-metric" id="${id}"><span>${name}</span><b>0 <small>${unit}</small></b></div>`).join('')}<div class="inspect-section"><h3>舱室进水 <small>${design.hull.enabled===false?'由实际船板围合':'由已放置舱壁自动划分'}</small></h3><div class="hold-bars">${trial.water.map((_,i)=>`<div title="${i+1}号舱"><span id="waterbar-${i}" style="height:0%"></span><small>${i+1}</small></div>`).join('')}</div><p class="inspector-note" id="flood-info">尚无破损。</p><p class="warning-line">破损工具：直接点击可见船壳创建破口。完整舱壁限制传播；悬空、偏移或缩小的舱壁会留下连通面积。修补只关闭破口，已进入的水仍需排出。</p></div><div class="secondary-row"><button class="mini-button" id="trial-cutaway">查看舱内剖面</button><button class="mini-button" id="restart-sea">重新下水</button></div>`;$('#trial-cutaway').onclick=()=>$('#cutaway').click();$('#restart-sea').onclick=()=>{endTrial(false);startTrial();};}
function paintTrial(){if(!trial)return;paintTrimControls(trial);constructionUI?.trialUpdate();const m=trial.metrics;$('#hud-speed').textContent=f(m.speed);$('#hud-heading').textContent=String(Math.round(m.heading||0)%360).padStart(3,'0');$('#hud-distance').textContent=f(m.distance,0);for(const [id,value,unit] of [['trial-time',trial.time,'s'],['trial-heel',m.heel,'°'],['trial-trim',m.trim,'°'],['trial-freeboard',m.freeboard,'m'],['trial-water',m.water,'m³'],['trial-mass',m.mass/1000,'t']]){if(!$('#'+id))continue;$('#'+id+' b').innerHTML=f(value,id==='trial-time'?0:1)+` <small>${unit}</small>`;$('#'+id).classList.toggle('alert',id==='trial-freeboard'?value<.2:id==='trial-heel'?Math.abs(value)>20:false);}trial.water.forEach((v,i)=>$('#waterbar-'+i).style.height=f(v/Math.max(.001,trial.comp.bays[i].capacity)*100,1)+'%');$('#flood-info').textContent=`${(trial.holes.length+trial.floatHoles.length+trial.timberHoles.length+(trial.seamHoles?.length||0))} 处破口 · ${(trial.water.filter(v=>v>.05).length+[...trial.timberWater.values()].filter(v=>v>.05).length)} 个舱区进水`;$('#mission-progress').style.width=Math.min(100,m.distance/2)+'%';if(!trial.design.parts.some(p=>['sail','engine'].includes(p.type)))$('#mission-description').textContent='当前没有帆装或推进设备，可检验漂浮与结构。返回船坞添加桅帆与船舵后，再做航行试验。';if(m.distance>=200)$('#mission-description').textContent='已完成第一段远航。继续驶向更远浮标，或带着记录返回船坞改装。';if(trial.sunk)$('#flood-info').textContent='船体已沉没。返回船坞检查载荷、密封与稳性。';}
function comparisonComplete(){
 return comparison&&trial.time>=conditions.duration-conditions.step/2;
}
function startComparison(mode){
 try{
  if(!lessonSeed)throw Error('练习蓝图未加载，请重新练习。');
  const next=createComparisonTrial(lessonSeed,mode);
  if(trial)endTrial(false);
  comparison=next;
  beginTrial(next.trial);
  world.cutaway=true;
  $('#cutaway').classList.add('active');
  world.applySection();
  world.cameraView('perspective');
  $('#location-title').textContent='分舱进水对照';
  $('#location-subtitle').textContent=mode==='sealed'?'舱间密封':'舱间连通';
  return true;
 }catch(error){notice('试验无法启动 · '+error.message);return false;}
}
function readComparison(){
 if(!comparison)return null;
 return {...sampleComparison(comparison),done:comparisonComplete(),paused:trial.paused};
}
function frame(dt){
 paint+=dt;
 if(hullDirty&&paint>.08){hullDirty=false;world.updateHull();}
 if(statsDirty&&paint>.1){statsDirty=false;statsUpdate();}
 if(trial&&!trial.paused){
  if(!comparison){
   if(keys.has('w'))trial.throttle=clamp(trial.throttle+dt*.3,0,1);
   if(keys.has('s'))trial.throttle=clamp(trial.throttle-dt*.3,0,1);
   if(keys.has('a'))trial.rudder=clamp(trial.rudder-dt*1.2,-1,1);
   if(keys.has('d'))trial.rudder=clamp(trial.rudder+dt*1.2,-1,1);
  }
  accumulator=Math.min(accumulator+dt*speed,trialStep*trialBudget);
  const deadline=performance.now()+1000/world.graphics.fps*.5;
  while(accumulator+1e-10>=trialStep){
   trial.step(trialStep);accumulator-=trialStep;
   if(comparisonComplete()){trial.paused=true;accumulator=0;break;}
   if(performance.now()>=deadline)break;
  }
 }
 if(paint>.15){
  if(trial){
   if(!comparison){
    $('#throttle').value=trial.throttle;$('#rudder').value=trial.rudder;
    $('#throttle-value').textContent=f(trial.throttle*100,0)+'%';
    $('#rudder-value').textContent=f(trial.rudder*31.5,0)+'°';
   }
   paintTrial();
  }
  lessonUI?.update();
  paint=0;
 }
}
function help(){modal(`<p class="entity-eyebrow">SHIPWRIGHT MANUAL</p><h2>你的设计，没有规定答案。</h2><h3>0 · 逐板、逐梁建造</h3><p>点击“编辑船体”，选择“曲木海丝舟”“曲线肋骨起点”或“空船坞”。选中梁或板，在右侧“木料加工”输入实际尺寸，输入弧高、端点差和两端宽度，或点击“拖动曲线控制点”，拖动局部 Y / Z 轴加工。用“沿宽度铺板”匹配收窄后的相邻边。点击“检查”查看围合空间和可疑漏缝；拆掉底板后再补上，观察排水体积变化。平底舟起点没有帆装，需要自行添加桅帆和舵，或先做静水试验。</p><h3>1 · 改变船型</h3><p>点击工具栏“船型”，点选金色截面控制点，再拖动三轴。或在右侧选择 S01… 截面，直接输入宽度、舷高、龙骨高度与曲率。可插入或删除中间截面。</p><h3>2 · 自由装配</h3><p>在部件库选择构件，鼠标点击场景即可放置。触屏先点场景预览，再按“确认放置”。打开“连续放置”可反复添加同类构件，键盘也可按住 Shift。选中构件后可用快捷栏聚焦、微调、对接和复制。键盘可用 <code>G</code> 移动、<code>R</code> 旋转、<code>S</code> 缩放。可在右侧输入精确数值、材质密度和颜色。<code>Ctrl+D</code> 复制，<code>Delete</code> 删除，<code>Ctrl+Z / Y</code> 撤销与重做。镜像开关沿船体中线放置副本。</p><h3>3 · 下水试航</h3><p>风帆面积和安装位置影响推进与力矩，舵依赖水流产生转向。<code>W / S</code> 帆力/油门，<code>A / D</code> 舵角，<code>X</code> 回正，<code>空格</code> 暂停。可改变风速、风向与波浪，直接点击船壳施加破损。剖面视图可以观察实际舱区进水。</p><h3>4 · 把设计留下来</h3><p>修改自动保存在本机。点击“保存”存入蓝图库；可导出 JSON 并在另一设备导入。返回船坞会保留建造设计，并提供本次航行记录。</p><p>蓝图库提供自由设计与考古船型工序稿。考古卡片会注明出土记录、教学估绘范围和模拟试航条件。</p>`);}
function about(){modal('<p class="entity-eyebrow">SANDBOX 0.13 / 频谱海浪</p><h2>每块船板，决定它如何漂浮。</h2><p>木作模式以玩家实际放置的板和梁检查围合空间。开口船舱的最低舷口来自几何溢流计算；缺底板、明显板缝和脱离的船板会打开排水空间。木料自身仍有浮力。</p><p>连接形成复合刚体，Cannon 物理引擎处理转动、碰撞和冲量。过载或切断会移除对应接合。剩余接合无法维持连通时，分离的结构成为独立刚体。破口进水、舷口溢流和积水重量参与海试。</p><h3>当前近似</h3><p>内部空间采用约 0.12 m 起的自适应体素，额外的接缝扫描检查相邻板边约 1–750 mm 的开口。复杂交叉和大面积缺板可能需要人工检查。支持曲木、端部斜切、接合面对接、明确接合记录与实体填缝补片。矩形榫头、卯眼和槽由实际木材切削形成，接合采用刚性承载近似。水动力、材料和接合承载均为游戏近似。</p><p>考古船型采用有出处的残体尺度及部分构造记录，供教学观察与对照试验。旧版保留在 <a href="./legacy.html" target="_blank">科普体验入口 ↗</a>。</p>');}

$('#help').onclick=help;$('#settings-open').onclick=about;$('#blueprints').onclick=blueprints;$('#save-design').onclick=()=>saveBlueprint();$('#export-design').onclick=exportDesign;$('#select-hull').onclick=()=>select({kind:'hull'});$('#design-name').oninput=$('#design-name').onchange=e=>{design.name=e.target.value.trim()||'未命名设计';commit();};$('#cancel-place').onclick=cancelPlace;$('#shape-mode').onclick=()=>{if(!trial)setShape(!shape);};$('#snap-mode').onclick=e=>{const b=e.currentTarget;b.classList.toggle('active');world.setSnap(b.classList.contains('active'));};$('#mirror-mode').onclick=e=>{mirror=!mirror;e.currentTarget.classList.toggle('active',mirror);notice(mirror?'已开启左右舷镜像放置。':'已关闭镜像。');};$$('[data-tool]').forEach(b=>b.onclick=()=>{tool=b.dataset.tool;world.setTool(tool);$$('[data-tool]').forEach(bb=>bb.classList.toggle('active',bb===b));});$$('[data-camera]').forEach(b=>b.onclick=()=>{world.cameraView(b.dataset.camera);$$('[data-camera]').forEach(bb=>bb.classList.toggle('active',bb===b));});$('#cutaway').onclick=e=>{world.cutaway=!world.cutaway;e.currentTarget.classList.toggle('active',world.cutaway);world.applySection();};$('#cg-toggle').onclick=e=>{world.showCG=!world.showCG;e.currentTarget.classList.toggle('active',world.showCG);};$('#focus').onclick=focusSelection;$('#undo').onclick=()=>undo();$('#redo').onclick=()=>undo(true);$('#launch').onclick=startTrial;$('#mode-sail').onclick=startTrial;$('#mode-build').onclick=()=>endTrial();$('#return-dock').onclick=()=>endTrial();$('#pause-trial').onclick=()=>{if(!trial)return;trial.paused=!trial.paused;$('#pause-trial').textContent=trial.paused?'▷ 继续':'Ⅱ 暂停';};$('#damage-tool').onclick=e=>{world.damageTool=!world.damageTool;world.renderer.domElement.style.cursor=world.damageTool?'crosshair':'';$('#placement-hint').hidden=!world.damageTool;e.currentTarget.classList.toggle('active',world.damageTool);notice(world.damageTool?'点击船壳任意位置创建破损；水线下的破损会进水。':'已关闭破损工具。');};$('#repair').onclick=()=>{trial.repair();notice(trial.seamHoles.length?'已修补人为破口；几何板缝需返回船坞填补。舱内积水保留。':'已修补所有破口；舱内积水保留。安装舱底泵可排水。');};$('#export-trial').onclick=()=>download('haisi-trial.json',JSON.stringify({design,environment:trial.environment,time:trial.time,sheets:Object.fromEntries([...trial.rigs].map(([id,rig])=>[id,rig.sheet])),metrics:trial.metrics,holes:trial.holes,track:trial.track,events:trial.events,floatHoles:trial.floatHoles,floatWater:Object.fromEntries(trial.floatWater),timberHoles:trial.timberHoles,timberWater:Object.fromEntries(trial.timberWater),timberChambers:trial.timber.chambers.map(({samples,contains,surface,...c})=>c)},null,2));
window.addEventListener('keydown',event=>{
 const target=event.target;
 if(!world||event.defaultPrevented||event.isComposing||target.closest?.('input,select,textarea,[contenteditable=true]')||document.querySelector('dialog[open]'))return;
 const key=event.key.toLowerCase(),command=event.ctrlKey||event.metaKey;
 if(key==='escape'){
  if(!workbenchControls?.closeNudge())cancelPlace();
  return;
 }
 if(lessonId==='flood'||event.altKey)return;
 if(trial){
  if(command)return;
  keys.add(key);
  if(key===' '&&!target.closest?.('button,a,summary')){
   event.preventDefault();
   if(!event.repeat)$('#pause-trial').click();
  }
  if(key==='x'){trial.rudder=0;$('#rudder').value=0;}
  return;
 }
 if(command){
  const shortcuts={z:()=>undo(event.shiftKey),y:()=>undo(true),d:()=>duplicate(false)};
  if(Object.hasOwn(shortcuts,key)){
   event.preventDefault();
   if(!event.repeat)shortcuts[key]();
  }
  return;
 }
 if(event.repeat)return;
 if(key==='delete'||key==='backspace'){event.preventDefault();deleteSelected();}
 else if(['g','r','s'].includes(key))$(`[data-tool="${{g:'translate',r:'rotate',s:'scale'}[key]}"]`).click();
 else if(key==='f')focusSelection();
});
window.addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
window.addEventListener('blur',()=>keys.clear());
document.addEventListener('visibilitychange',()=>{if(document.hidden&&persist.timer)persist();if(document.hidden&&trial){trial.paused=true;$('#pause-trial').textContent='▷ 继续';keys.clear();}});
window.addEventListener('beforeunload',()=>{if(persist.timer)persist();});
const workbenchTabs=$$('.workbench-tabs button');
for(const tab of workbenchTabs)tab.onclick=()=>{
 for(const item of workbenchTabs){
  const active=item===tab;
  item.setAttribute('aria-pressed',String(active));
  document.getElementById(item.getAttribute('aria-controls')).hidden=!active;
 }
};
function organizeViewTools(){
 const toolbar=$('.view-tools');
 const extra=document.createElement('div');
 extra.className='view-advanced';extra.id='view-advanced';
 const toggle=document.createElement('button');
 toggle.type='button';toggle.className='view-advanced-toggle';toggle.textContent='更多工具';
 toggle.setAttribute('aria-controls',extra.id);
 const setOpen=open=>toggle.setAttribute('aria-expanded',String(open));
 setOpen(false);
 const primary='[data-camera]:not([data-camera=sun]),#cutaway,#focus,#preflight-check';
 extra.append(...[...toolbar.querySelectorAll('button,a')].filter(button=>!button.matches(primary)));
 toolbar.append(toggle,extra);
 toggle.onclick=()=>setOpen(toggle.getAttribute('aria-expanded')!=='true');
 document.addEventListener('pointerdown',event=>{if(!toolbar.contains(event.target))setOpen(false);});
 toolbar.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&toggle.getAttribute('aria-expanded')==='true'){
   setOpen(false);toggle.focus();event.stopPropagation();
  }
 });
}
palette();tree();displayStats(stats);$('#design-name').value=design.name;inspect();
try{
const [{ShipWorld},site]=await Promise.all([
 import('./world.js'),
 freeBuild?import('./citong-build-site.js').catch(error=>{
  console.warn('刺桐港背景加载失败，使用基础船坞。',error);
  return null;
 }):null,
]);
world=new ShipWorld($('#world'),{graphicsRecovered:next=>{settings=next;keys.clear();accumulator=0;notice('画面已恢复。本次使用流畅画质，可在设置中调整。',6000);},select,place:placed,placePreview:valid=>workbenchControls.placementPreview(valid),placeCancel:canceledPlacement,transform,transformEnd,frame,damagePreview:info=>{if(!trial||!world.damageTool)return;$('#placement-hint').hidden=false;$('#placement-title').textContent=$('#damage-kind')?.value==='cut'?'点击部件切断一处接合':$('#damage-kind')?.value==='impact'?'点击部件施加实际冲量':info?(info.depth>0?'水下 '+f(info.depth,2)+' m · 破损后可进水':'水线上 '+f(-info.depth,2)+' m · 当前无水头'):'移动到船体上选择落点';$('#placement-hint span').textContent=$('#damage-kind')?.value==='cut'?'点击目标断开连接 · Esc 取消':$('#damage-kind')?.value==='impact'?'点击目标施加冲量 · Esc 取消':'点击施加破损 · 破口面积 '+f(Number($('#hole-area').value),2)+' m²';},damage:(local,owner='hull',point)=>{if(!trial)return;const mode=$('#damage-kind')?.value||'hole';if(mode==='cut'){notice(trial.cut(owner)?'已切断一处接合；结构是否分离取决于剩余连接。':'该位置没有可以切断的父连接。');}else if(mode==='impact'){const impulse=clamp(Number($('#impact-size')?.value)||25,1,200)*1000,eye=world.camera.position.toArray(),direction=(point||trial.world(local,owner)).map((v,i)=>v-eye[i]);trial.impact(owner,local,impulse,direction);notice('已施加 '+f(impulse/1000,0)+' kN·s 撞击冲量。');}else{const p=design.parts.find(p=>p.id===owner);if(owner!=='hull'&&p?.type!=='float'&&!(p&&['panel','beam','bulkhead'].includes(p.type)&&trial.timber.chambers.some(c=>c.members.includes(owner)))){notice('该构件没有围合的船舱；可使用撞击或切断连接工具。');return;}const area=clamp(Number($('#hole-area').value)||.08,.01,2);trial.hole(local,area,owner);notice('已添加 '+f(area,2)+' m² 破损。');}}},{buildSite:site?.makeCitongBuildSite});world.setQuality(settings);world.stats=stats;world.setDesign(design);world.select(selection);world.cameraView('perspective');constructionUI=installConstruction({world,select,design:()=>design,trial:()=>trial,selection:()=>selection,refresh:refreshed,stats:statsUpdate,load:loadDesign,commit,notice,storageKey:STORE_KEY});installMobileUI({world,trial:()=>trial,notice});
const harborLink=document.createElement('a');
harborLink.href='./harbor.html';harborLink.className='harbor-portal';harborLink.textContent='港口与工具 ↗';
$('.view-tools').append(harborLink);
workbenchControls=installWorkbenchControls({world,design:()=>design,selectedParts:constructionUI.selectedParts,focus:focusSelection,cancelPlacement:cancelPlace});installFittedEditor({world,design:()=>design,trial:()=>trial,selection:()=>selection,select,refresh:refreshed,notice});installSailEditor({world,design:()=>design,trial:()=>trial,selection:()=>selection,refresh:refreshed,notice});installLoftDesk({world,design:()=>design,trial:()=>trial,refresh:refreshed,load:loadDesign,commit,notice},workshop==='loft'&&!design.parts.length);if(lessonId){
 $('#save-state').textContent='教学练习 · 独立蓝图';
 const wandoBeam=lessonId==='wando'?lessonSeed?.parts.find(part=>part.name==='横向贯梁 · 2'):null;
 const wandoShoulders=wandoBeam?lessonSeed.bonds.filter(bond=>bond.type==='mortise'&&
  [bond.a,bond.b].includes(wandoBeam.id)).map(bond=>bond.a===wandoBeam.id?bond.b:bond.a):[];
 lessonUI=installLessonUI(lessonId,{startComparison,readComparison,
  resumeComparison(){if(comparison&&!comparisonComplete())trial.paused=false;},
  hasParts:ids=>ids.length>0&&ids.every(id=>design.parts.some(part=>part.id===id)),
  focusWandoDetail,
  wandoParts:lessonId==='wando'?(lessonSeed?.parts.map(part=>part.id)??[]):[],
  wandoBeam:wandoBeam?.id,wandoShoulders,
  removeWandoBeam(){
   if(trial||!wandoBeam||!design.parts.some(part=>part.id===wandoBeam.id))return false;
   select({kind:'part',id:wandoBeam.id});
   deleteSelected();
   return true;
  },
  undoWandoRemoval(){
   if(!wandoBeam||design.parts.some(part=>part.id===wandoBeam.id)||!history.past.length)return false;
   const previous=JSON.parse(history.past.at(-1));
   if(previous.id!==design.id||!previous.parts.some(part=>part.id===wandoBeam.id))return false;
   undo();
   return true;
  },
 });
}
organizeViewTools();
updateWaveSettings();
let resumeFromMenu;
function applyPreferences(next){
 settings=next;storePreferences(next);world.setQuality(next);updateWaveSettings();
 document.body.classList.toggle('night-interface',next.nightInterface);
 updateNightButtons();
}
document.body.classList.toggle('night-interface',settings.nightInterface);
$('#trial-night').onclick=()=>applyPreferences({...settings,timeOfDay:world.night?'day':'night-sea'});
$('#trial-lights').onclick=()=>applyPreferences({...settings,boatLights:!settings.boatLights});
const menu=installGameMenu({lesson:lessonId,inTrial:()=>!!trial,settings:()=>settings,upscaleSupported:()=>world.upscaler.supported,
 graphics:()=>world.graphics,
 temporalFailed:engine=>world.unavailableTemporalEngines?.has(engine),
 usesTemporalGraphics:()=>world.temporalTrial?.canvas.hidden===false,temporalStatus(){
 if(!settings.temporalTrial||settings.upscale==='off')return '';
 if(world.temporalTrial?.canvas.hidden===false)
  return world.temporalTrial.engine===settings.temporalEngine?'当前试航使用 WebGPU 时域渲染。':'当前试航使用 WebGPU 兼容算法。';
 const unavailable=world.unavailableTemporalEngines;
 if(unavailable?.has(settings.temporalEngine)){
  if(settings.upscale==='nativeAA')return '所选算法无法绘制，本次使用 WebGL 原生分辨率。';
  if(unavailable.has('pmndrs'))return 'WebGPU 时域算法启动失败，本次使用 WebGL 画面。';
  return '所选算法无法绘制，正在尝试 WebGPU 兼容算法。';
 }
 if(world.canUseTemporalTrial())return '正在准备 WebGPU 画面，完成后会自动切换。';
 return '';
},apply(next){
 applyPreferences(next);
},beforeOpen(){
 keys.clear();
 document.dispatchEvent(new Event('haisi-close-panels'));
 resumeFromMenu=trial&&!comparison&&!trial.paused?trial:null;
 if(trial){trial.paused=true;$('#pause-trial').textContent='▷ 继续';lessonUI?.update();}
},afterClose(){
 if(resumeFromMenu&&trial===resumeFromMenu&&!document.hidden&&!$('#dialog').open){
  trial.paused=false;$('#pause-trial').textContent='Ⅱ 暂停';
 }
 resumeFromMenu=null;
},blueprints});
$('#undo').disabled=!history.past.length;$('#redo').disabled=!history.future.length;
if(!lessonId&&!workshop&&!entry.has('qa')&&!entry.has('play'))menu.open();
$('#loading').remove();}catch(err){console.error(err);$('#loading p').textContent=renderStartupMessage('三维船坞',err);}
