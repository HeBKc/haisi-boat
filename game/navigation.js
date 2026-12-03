import * as T from 'three';
import {renderStartupMessage} from './webgl-startup.js';
import {addSeaBeacon,updateSeaBeacons} from './sea-beacons.js';
import {ShipWorld} from './world.js';
import {makeDesign,makePart,designStats,section} from './design.js';
import {loadPreferences,storePreferences} from './preferences.js';
import {NavigationVoyage,project,unproject,chartBounds,start,destination,measurement} from './navigation-model.js';
import {NavigationDepth,navigationEnvironment,meanNavigationWind} from './navigation-environment.js';
import {spectralHeight} from './spectral-ocean.js';
import {bindUpscaleSelect} from './spatial-upscaler.js';
import {loadChartCoast,drawChartCoast,chartSourceText} from './navigation-chart.js';

const $=selector=>document.querySelector(selector);
const rad=Math.PI/180,scale=12;
let voyage=new NavigationVoyage(),tool='measure',measurePoints=[],review=false,world;
let mapTransform,uiTime=0,finished=false;
const keys=new Set(),chart=$('#nav-chart'),context=chart.getContext('2d');
const hours=seconds=>{
 const minutes=Math.floor(seconds/60);
 return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
};
const feedback=text=>{$('#nav-feedback').textContent=text;};
const seaEnvironment=navigationEnvironment(),depthSampler=new NavigationDepth();
let preferences=loadPreferences();
const navigationBeacons=[];
let nightNavigation=preferences.timeOfDay!=='day';
function applyNavigationGraphics(){
 world.isNavigation=true;
 world.setQuality({...preferences,timeOfDay:nightNavigation?'night':'day',seaMist:preferences.seaMist==='auto'?'on':preferences.seaMist,boatLights:nightNavigation&&preferences.boatLights});
 document.body.classList.toggle('night-navigation',nightNavigation);
 const toggle=$('#nav-night');
 toggle.setAttribute('aria-pressed',String(nightNavigation));
 toggle.textContent=nightNavigation?'白天':'夜航';
}
let depthPending=false,depthAt=null;
const visualWavePosition={x:0,z:0};
const seaStatus=document.createElement('p');seaStatus.id='nav-sea-environment';
$('#nav-current').after(seaStatus);
seaStatus.textContent='FFT 海面 · 正在读取离线海底地形…';
const seaHelp=document.createElement('p');
seaHelp.textContent='海面统一使用有限水深 FFT。风为练习期间固定的平均风：来自 035°、8 m/s，不含瞬时阵风；这是教学设定，并非实时气象。水深读取现代 ETOPO1 海底地形近似值，不作为航行依据。海浪按实际秒运行，不随航海钟加速。';
$('.chart-body details').append(seaHelp);
const chartCredit=document.createElement('p');chartCredit.id='nav-chart-source';
chartCredit.textContent=chartSourceText+'。本图只显示局部自然岸线，不绘制行政或国界，不是航海图。';
chart.after(chartCredit);
function updateDepth(){
 if(depthPending||depthAt&&Math.hypot(voyage.east-depthAt.east,voyage.north-depthAt.north)<.5)return;
 const point={east:voyage.east,north:voyage.north};depthPending=true;
 depthSampler.sample(unproject(point)).then(sample=>{
  depthAt=point;seaEnvironment.seaDepth=sample.depth;
  seaStatus.textContent='FFT 海面 · 水深约 '+sample.depth+' m · '+sample.source+' · 平均风 '+meanNavigationWind.speed+' m/s';
 }).catch(()=>{depthAt=point;seaEnvironment.seaDepth=30;seaStatus.textContent='FFT 海面 · 海底地形读取失败，回退教学水深 30 m · 平均风 8 m/s';})
 .finally(()=>{depthPending=false;});
}
const launch=document.createElement('button');
launch.id='nav-start';launch.textContent='启航';$('.helm').prepend(launch);
const northWest=project({lat:chartBounds.north,lon:chartBounds.west});
const southEast=project({lat:chartBounds.south,lon:chartBounds.east});

function drawChart(){
 const box=chart.getBoundingClientRect(),width=box.width,height=box.height;
 if(!width||!height)return;
 const ratio=Math.min(devicePixelRatio,2);
 chart.width=Math.round(width*ratio);chart.height=Math.round(height*ratio);
 context.setTransform(ratio,0,0,ratio,0,0);
 const padding=28;
 const s=Math.min((width-padding*2)/(southEast.east-northWest.east),(height-padding*2)/(northWest.north-southEast.north));
 const left=(width-(southEast.east-northWest.east)*s)/2,top=(height-(northWest.north-southEast.north)*s)/2;
 mapTransform={s,left,top};
 const xy=p=>[left+(p.east-northWest.east)*s,top+(northWest.north-p.north)*s];
 context.fillStyle='#193d49';context.fillRect(0,0,width,height);
 context.font='11px sans-serif';context.lineWidth=1;
 for(let lat=23;lat<=chartBounds.north;lat+=.5){
  const [x,y]=xy(project({lat,lon:chartBounds.west}));
  context.strokeStyle='#76979d30';context.beginPath();context.moveTo(left,y);context.lineTo(width-left,y);context.stroke();
  context.fillStyle='#a7bcc0';context.fillText(lat.toFixed(1)+'°N',2,y-3);
 }
 for(let lon=118.5;lon<=120.5;lon+=.5){
  const [x,y]=xy(project({lat:chartBounds.north,lon}));
  context.strokeStyle='#76979d30';context.beginPath();context.moveTo(x,top);context.lineTo(x,height-top);context.stroke();
  context.fillStyle='#a7bcc0';context.fillText(lon.toFixed(1)+'°E',x-16,height-7);
 }
 drawChartCoast(context,xy,project,{left,top,width:width-left*2,height:height-top*2});
 function dot(point,label,color){
  const [x,y]=xy(point);context.fillStyle=color;context.beginPath();context.arc(x,y,4,0,Math.PI*2);context.fill();
  if(label){context.font='12px sans-serif';context.fillText(label,x+7,y-7);}
 }
 dot(start,'泉州外海 · 起点','#f2d48c');
 dot(destination,'澎湖列岛 · 会合区','#f2d48c');
 const [tx,ty]=xy(destination);
 context.strokeStyle='#f2d48c';context.beginPath();context.arc(tx,ty,2*s,0,Math.PI*2);context.stroke();
 context.fillStyle='#d0d5bc';context.fillText('中国大陆（福建）',left+6,top+15);
 const islandLabel=xy(project({lat:23.8,lon:120.36}));
 context.fillText('中国台湾岛',Math.min(width-left-68,islandLabel[0]),islandLabel[1]);
 context.fillStyle='#eff3e7';context.fillText('↑ N',width-42,23);
 context.fillRect(width-30-20*s,37,20*s,2);context.fillText('20 海里',width-30-20*s,33);
 if(measurePoints.length){
  measurePoints.forEach(p=>dot(p,'','#f4dfad'));
  if(measurePoints.length===2){
   context.strokeStyle='#f4dfad';context.setLineDash([5,4]);context.beginPath();
   context.moveTo(...xy(measurePoints[0]));context.lineTo(...xy(measurePoints[1]));context.stroke();context.setLineDash([]);
  }
 }
 for(const mark of voyage.marks)dot(mark,'','#80d3f2');
 if(review){
  context.strokeStyle='#f2cc72';context.lineWidth=2;context.beginPath();
  voyage.track.forEach((point,i)=>i?context.lineTo(...xy(point)):context.moveTo(...xy(point)));
  context.stroke();
  dot(voyage,'终点','#fff3cc');
 }
}
chart.addEventListener('pointerdown',event=>{
 if(!mapTransform)return;
 const box=chart.getBoundingClientRect(),{s,left,top}=mapTransform;
 const point={east:northWest.east+(event.clientX-box.left-left)/s,north:northWest.north-(event.clientY-box.top-top)/s};
 const geo=unproject(point);
 if(geo.lat>chartBounds.north||geo.lat<chartBounds.south||geo.lon<chartBounds.west||geo.lon>chartBounds.east)return;
 if(tool==='mark'){
  if(voyage.state!=='sailing'){feedback('启航后可记录推测船位。');return;}
  voyage.mark(point,$('#nav-note').value);
  const row=document.createElement('li');
  row.textContent=hours(voyage.time)+' · 推测 '+geo.lat.toFixed(2)+'°N '+geo.lon.toFixed(2)+'°E '+$('#nav-note').value;
  $('#nav-log').append(row);$('#nav-note').value='';
  feedback('推测船位已记录，到港后可以比较误差。');
 }else{
  if(measurePoints.length===2)measurePoints=[];
  measurePoints.push(point);
  if(measurePoints.length===2){
   const result=measurement(...measurePoints);
   $('#nav-measurement').textContent='方位 '+result.bearing.toFixed(0)+'° · 距离 '+result.distance.toFixed(1)+' 海里';
  }
 }
 drawChart();
});
for(const name of ['measure','mark'])$('#nav-'+name).onclick=()=>{
 tool=name;
 for(const key of ['measure','mark'])$('#nav-'+key).setAttribute('aria-pressed',String(key===name));
};
function refreshInstruments(){
 $('#nav-compass').textContent=String(Math.round(voyage.heading)%360).padStart(3,'0')+'°';
 $('#nav-speed').textContent=voyage.speed.toFixed(1)+' kn';
 $('#nav-clock').textContent=hours(voyage.time);
 $('#nav-power').value=voyage.power;$('#nav-power-label').textContent=Math.round(voyage.power*100)+'%';
 $('#nav-rudder').value=voyage.rudder;$('#nav-rudder-label').textContent=Math.round(voyage.rudder*30)+'°';
 $('#nav-pause').disabled=voyage.state!=='sailing';
 $('#nav-pause').textContent=voyage.state==='ready'?'待启航':voyage.state!=='sailing'?'已结束':voyage.paused?'继续':'暂停';
}
function showReport(){
 finished=true;review=true;drawChart();
 $('#nav-result-title').textContent=voyage.state==='arrived'?'抵达澎湖会合区':'本次航行结束';
 const errors=voyage.marks.map(mark=>mark.error);
 $('#nav-result').textContent='航海用时 '+hours(voyage.time)+'，记录 '+errors.length+' 次推测船位。'+
  (errors.length?'平均位置误差 '+(errors.reduce((a,b)=>a+b,0)/errors.length).toFixed(1)+' 海里。':'下次可以每隔一段航程在海图上记录船位。')+
  '本次海流向 '+measurement({east:0,north:0},voyage.current).bearing.toFixed(0)+'°，流速 '+Math.hypot(voyage.current.east,voyage.current.north).toFixed(2)+' kn。船首向与对地航迹受海流影响，需要分段重新估计。';
 $('#nav-report').showModal();refreshInstruments();
}
function restart(){
 voyage=new NavigationVoyage($('#nav-mode').value);finished=false;review=false;measurePoints=[];
 visualWavePosition.x=visualWavePosition.z=0;depthAt=null;
 $('#nav-log').replaceChildren();$('#nav-measurement').textContent='点选海图上的起点与终点';
 $('#nav-current').textContent='收帆至 5% 以下，观察漂浮物可估计流向。';
 launch.disabled=false;launch.hidden=false;
 keys.clear();feedback('');drawChart();refreshInstruments();
 if(!$('#nav-intro').open)$('#nav-intro').showModal();
}
$('#nav-prepare').onclick=()=>{
 voyage=new NavigationVoyage($('#nav-mode').value);
 $('#nav-intro').close();feedback('量图后点击“启航”。');
 $('#nav-task').textContent=voyage.mode==='guided'?'先量取起点与澎湖的方位，再用罗盘保持所选航向。按测速计与航海钟估计航程。':'独立挑战。自行量图、推算船位并根据观测修正航向。';
 refreshInstruments();drawChart();
};
launch.onclick=()=>{
 voyage.begin();launch.hidden=true;feedback(voyage.mode==='guided'?'A/D 或舵角滑块改变航向，X 回正。舵回正后会保持当前船首向。':'已启航。');
 refreshInstruments();
};
$('#nav-power').oninput=e=>{voyage.power=Number(e.target.value);refreshInstruments();};
$('#nav-rudder').oninput=e=>{voyage.rudder=Number(e.target.value);refreshInstruments();};
$('#nav-center').onclick=()=>{voyage.rudder=0;refreshInstruments();};
$('#nav-pause').onclick=()=>{
 if(voyage.state!=='sailing')return;
 voyage.paused=!voyage.paused;keys.clear();refreshInstruments();
};
$('#nav-restart').onclick=restart;
$('#nav-retry').onclick=()=>{$('#nav-report').close();restart();};
$('#nav-review').onclick=()=>{$('#nav-report').close();$('.chart-panel').open=true;drawChart();};
$('#nav-observe').onclick=()=>{
 if(voyage.state!=='sailing'||voyage.power>.05){feedback('启航后先收帆至 5% 以下，再观察漂流。');return;}
 voyage.observed=true;
 $('#nav-current').textContent='漂流观测 · 向 '+measurement({east:0,north:0},voyage.current).bearing.toFixed(0)+'° · '+Math.hypot(voyage.current.east,voyage.current.north).toFixed(2)+' kn。可把这段漂移加入航位推算。';
};
document.addEventListener('keydown',event=>{
 if(event.target.closest('input,select,textarea,button')||document.querySelector('dialog[open]'))return;
 const key=event.key.toLowerCase();
 if(['w','a','s','d','x',' '].includes(key))event.preventDefault();
 if(key===' '&&!event.repeat)$('#nav-pause').click();
 else if(key==='x')$('#nav-center').click();
 else keys.add(key);
});
document.addEventListener('keyup',event=>keys.delete(event.key.toLowerCase()));
window.addEventListener('blur',()=>keys.clear());
document.addEventListener('visibilitychange',()=>{if(document.hidden){keys.clear();voyage.paused=true;refreshInstruments();}});
new ResizeObserver(drawChart).observe(chart);
$('.chart-panel').addEventListener('toggle',drawChart);
loadChartCoast().then(drawChart).catch(error=>feedback(error.message));

try{
 world=new ShipWorld($('#world'),{frame:dt=>{
  if(voyage.state==='sailing'&&!voyage.paused){
   if(keys.has('w'))voyage.power=Math.min(1,voyage.power+dt*.3);
   if(keys.has('s'))voyage.power=Math.max(0,voyage.power-dt*.3);
   if(keys.has('a'))voyage.rudder=Math.max(-1,voyage.rudder-dt);
   if(keys.has('d'))voyage.rudder=Math.min(1,voyage.rudder+dt);
   let time=dt*Number($('#nav-rate').value);
   while(time>0){const step=Math.min(3,time);voyage.step(step);time-=step;}
  }
  if(world){
   const angle=(90-voyage.heading)*rad;
   updateDepth();
   // The clock accelerates route planning, while local waves and the vessel's
   // motion through those waves remain at real seconds and metres.
   if(voyage.state==='sailing'&&!voyage.paused){
    visualWavePosition.x+=(voyage.speed*Math.sin(voyage.heading*rad)+voyage.current.east)*.514444*dt;
    visualWavePosition.z-=(voyage.speed*Math.cos(voyage.heading*rad)+voyage.current.north)*.514444*dt;
   }
   const {x,z}=visualWavePosition,time=world.elapsed;
   world.water.uniforms.waveOffset.value.set(x,z);
   world.water.navigationSpeed=voyage.state==='sailing'&&!voyage.paused?voyage.speed*.514444:0;
   const height=spectralHeight(seaEnvironment,x,z,time);
   const fore=spectralHeight(seaEnvironment,x+3*Math.cos(angle),z-3*Math.sin(angle),time);
   const aft=spectralHeight(seaEnvironment,x-3*Math.cos(angle),z+3*Math.sin(angle),time);
   const left=spectralHeight(seaEnvironment,x+2*Math.sin(angle),z+2*Math.cos(angle),time);
   const right=spectralHeight(seaEnvironment,x-2*Math.sin(angle),z-2*Math.cos(angle),time);
   world.boat.position.set(0,-world.stats.draft+height,0);
   world.boat.rotation.set(Math.atan2(left-right,4)*.65,angle,Math.atan2(fore-aft,6)*.65,'YZX');
   world.boat.updateMatrixWorld(true);
   world.water.shared.hullInverse.value.copy(world.boat.matrixWorld).invert();
   const delta={east:destination.east-voyage.east,north:destination.north-voyage.north};
   port.visible=Math.hypot(delta.east,delta.north)<=8;
   port.position.set(delta.east*scale,0,-delta.north*scale);
   updateSeaBeacons(navigationBeacons,world.night,world.graphics.localSeaMist,world.elapsed);
   world.sun.target.position.set(0,0,0);world.sun.position.copy(world.lightOffset);
  }
  if(voyage.state!=='ready'&&voyage.state!=='sailing'&&!finished)showReport();
  uiTime+=dt;if(uiTime>.15){uiTime=0;refreshInstruments();}
 }});
 const design=makeDesign();
 design.parts=design.parts.filter(part=>['mast','sail','rudder'].includes(part.type)||part.name==='艉舵承');
 design.parts.push(makePart('lantern',[-3,section(design.hull,-3).sheer,1.1]));
 world.stats=designStats(design);
 const waterPreset=$('#nav-water-preset');
 waterPreset.value=preferences.waterEffects;
 waterPreset.onchange=()=>{
  preferences={...preferences,waterEffects:waterPreset.value};
  storePreferences(preferences);
  applyNavigationGraphics();
 };
 bindUpscaleSelect($('#nav-upscale'),world.upscaler,upscale=>{
  preferences={...preferences,upscale};
  applyNavigationGraphics();
 });
 $('#nav-night').onclick=()=>{nightNavigation=!nightNavigation;applyNavigationGraphics();};
 world.water.dockEnvironment=seaEnvironment;
 world.setDesign(design);
 world.dock.visible=false;world.land.visible=false;world.gizmo.detach();
 for(const node of world.scene.children)if(node.isGroup&&node!==world.boat&&node!==world.water.surfaces)node.visible=false;
 for(const node of world.scene.children)if(node.isMesh&&node!==world.sky&&node!==world.water.ocean)node.visible=false;
 world.water.reset({design});
 world.controls.target.set(0,3,0);world.camera.position.set(-25,13,20);
 world.controls.minDistance=13;world.controls.maxDistance=45;world.controls.maxPolarAngle=1.45;
 world.camera.far=3000;world.camera.updateProjectionMatrix();
 world.scene.fog.density=.0008;world.controls.update();
 applyNavigationGraphics();
 $('#nav-loading').remove();restart();
}catch(error){
 console.error(error);$('#nav-loading').textContent=renderStartupMessage('航海场景',error);
}
const port=new T.Group();
if(world){
 const stone=new T.MeshStandardMaterial({color:'#66806a',roughness:1});
 const mound=new T.Mesh(new T.ConeGeometry(17,9,7),stone);mound.position.y=1;port.add(mound);
 const tower=new T.Mesh(new T.CylinderGeometry(.8,1.2,7,8),new T.MeshStandardMaterial({color:'#cfc1a1'}));
 tower.position.y=6;port.add(tower);
 const roof=new T.Mesh(new T.ConeGeometry(1.6,1.5,6),new T.MeshStandardMaterial({color:'#8a5032'}));
 roof.position.y=10;port.add(roof);
 navigationBeacons.push(...[[-18,0,7,12],[21,0,-5,10],[5,0,24,8]].map(([x,y,z,h],i)=>addSeaBeacon(port,x,y,z,h,i*2.1)));
 port.visible=false;world.scene.add(port);
}
