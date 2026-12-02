import * as T from 'three';
import {createWebGLRenderer,renderStartupMessage} from './webgl-startup.js';
import {OrbitControls} from '../vendor/OrbitControls.js';
import {GLTFLoader} from '../vendor/GLTFLoader.js';
import {cargoItems,cargoSources} from './cargo-data.js';

const $=s=>document.querySelector(s);
let selected=cargoItems[0],group,renderer,controls,selection=0;
const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,1,.01,40);
const loader=new GLTFLoader(),models=new Map();
const host=$('#cargo-world');
const controlsList=$('#cargo-list');
const status=$('#view-status'),exportButton=$('#export-model');
for(const item of cargoItems){
 const button=document.createElement('button');button.textContent=item.name;button.dataset.item=item.id;
 button.onclick=()=>select(item);controlsList.append(button);
}
const sourceMarkup=source=>`<div class="source"><a href="${source.url}" target="_blank" rel="noopener noreferrer">${source.title} ↗</a><small>${source.kind}</small><p>${source.note}</p></div>`;
$('#cargo-sources').innerHTML=cargoSources.map(sourceMarkup).join('');
$('#about-open').onclick=()=>$('#about').showModal();
$('#about .close').onclick=()=>$('#about').close();
function lathe(profile,material){
 const curve=new T.SplineCurve(profile.map(([x,y])=>new T.Vector2(x/10,y/10)));
 const geo=new T.LatheGeometry(curve.getPoints(profile.length*5),128);
 const mesh=new T.Mesh(geo,material);mesh.castShadow=true;mesh.receiveShadow=true;return mesh;
}
function makeSaucer(item){
 const model=new T.Group();
 const glaze=new T.MeshPhysicalMaterial({color:item.color,roughness:.32,metalness:0,
  clearcoat:.75,clearcoatRoughness:.22,side:T.DoubleSide});
 model.add(lathe(item.profile,glaze));
 const foot=new T.Mesh(new T.TorusGeometry(.22,.014,8,96),
  new T.MeshStandardMaterial({color:'#af9e7b',roughness:.88}));
 foot.rotation.x=Math.PI/2;foot.position.y=.008;model.add(foot);
 return model;
}

async function loadModel(item){
 const model=new T.Group();
 if(item.model){
  const url=new URL('./art/citong/'+item.model,import.meta.url);
  const {scene:asset}=await loader.loadAsync(url.href);
  asset.rotation.x=item.rotationX??0;
  const bounds=new T.Box3().setFromObject(asset,true);
  const extent=bounds.getSize(new T.Vector3())[item.scaleTo.axis];
  if(!(extent>0))throw new Error('Ceramic model has empty bounds');
  const scale=item.scaleTo.cm/(10*extent);
  const center=bounds.getCenter(new T.Vector3());
  model.scale.setScalar(scale);
  model.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale);
  asset.traverse(node=>{
   if(node.isMesh)node.castShadow=node.receiveShadow=true;
  });
  model.add(asset);
 }else{
  model.add(makeSaucer(item));
 }
 model.name=item.id;
 model.userData.bounds=new T.Box3().setFromObject(model,true).getSize(new T.Vector3());
 return model;
}

function modelFor(item){
 if(!models.has(item.id)){
  const loading=loadModel(item).catch(error=>{
   models.delete(item.id);
   throw error;
  });
  models.set(item.id,loading);
 }
 return models.get(item.id);
}

function setView(view='perspective'){
 if(!controls||!group)return;
 const {x,y,z}=group.userData.bounds;
 const common=$('#same-scale').checked;
 const radius=common?1.1:Math.max(.48,x/2,y/2,z/2);
 const distance=radius*(camera.aspect<1?4.25/camera.aspect:4);
 controls.target.set(0,common?.62:y/2,0);
 camera.up.set(0,1,0);
 const offsets={perspective:[distance*.65,distance*.6,distance],top:[0,distance,.001],bottom:[0,-distance,.001],side:[distance,.16,0]};
 camera.position.copy(controls.target).add(new T.Vector3(...offsets[view]));controls.update();
 status.textContent=({top:'俯看上方纹饰与器口',bottom:'翻看器底与足部',side:'侧看器身轮廓',perspective:'拖动旋转 · 滚轮或双指缩放'})[view];
}
async function select(item){
 const request=++selection;
 selected=item;
 for(const button of controlsList.children){button.classList.toggle('active',button.dataset.item===item.id);button.setAttribute('aria-pressed',String(button.dataset.item===item.id));}
 $('#cargo-info').innerHTML=`<h2>${item.name}</h2><span class="english">${item.en}</span><p class="size">${item.size}</p><p>${item.intro}</p><h3>观察器物</h3><p>${item.observe}</p><details><summary>模型与尺寸依据</summary><p>${item.basis}</p></details><details><summary>${item.question}</summary><p>${item.answer}</p></details><h3>文献与器型参考</h3>${item.sources.map(id=>{const s=cargoSources.find(s=>s.id===id);return `<a href="${s.url}" target="_blank" rel="noopener noreferrer">${s.title} ↗</a>`;}).join('')}`;
 if(!renderer)return;
 if(group)scene.remove(group);
 group=null;
 exportButton.disabled=true;
 status.textContent='正在加载三维模型…';
 try{
  const model=await modelFor(item);
  if(request!==selection)return;
  group=model;
  scene.add(group);
  exportButton.disabled=false;
  setView();
 }catch(error){
  if(request!==selection)return;
  console.error(error);
  status.textContent='模型加载失败，点击当前器物可重试。';
 }
}
for(const button of document.querySelectorAll('[data-view]'))button.onclick=()=>setView(button.dataset.view);
$('#same-scale').onchange=()=>setView();
$('#rotate').onclick=()=>{
 if(!controls)return;controls.autoRotate=!controls.autoRotate;$('#rotate').setAttribute('aria-pressed',String(controls.autoRotate));
};
exportButton.onclick=()=>{
 if(!group)return;
 group.updateMatrixWorld(true);const rows=['# Tek Sing educational reconstruction','# Coordinates in decimetres. See in-app source and estimation notes.'];
  let base=1,uvBase=1;
 group.traverse(node=>{
  if(!node.isMesh)return;
  const geometry=node.geometry,p=geometry.attributes.position,uv=geometry.attributes.uv,index=geometry.index;
  rows.push('o '+node.uuid);
  for(let i=0;i<p.count;i++){const point=new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(node.matrixWorld);rows.push('v '+point.toArray().join(' '));}
  if(uv)for(let i=0;i<p.count;i++)rows.push('vt '+uv.getX(i)+' '+uv.getY(i));
  const face=i=>{
   const n=index?index.getX(i):i;
   return uv?`${base+n}/${uvBase+n}`:String(base+n);
  };
  for(let i=0;i<(index?index.count:p.count);i+=3)rows.push('f '+[face(i),face(i+1),face(i+2)].join(' '));
  base+=p.count;
  if(uv)uvBase+=p.count;
 });
 const url=URL.createObjectURL(new Blob([rows.join('\n')],{type:'text/plain'})),a=document.createElement('a');
 a.href=url;a.download='tek-sing-'+selected.id+'.obj';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 status.textContent='已导出器形与 UV。';
};
try{
 renderer=createWebGLRenderer({alpha:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.7));
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
 renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
 host.append(renderer.domElement);controls=new OrbitControls(camera,renderer.domElement);
 controls.enableDamping=true;controls.minDistance=.6;controls.maxDistance=9;controls.autoRotateSpeed=.7;
 scene.add(new T.HemisphereLight('#d9edff','#807966',2));
 for(const [position,power,color] of [[[3,5,4],4,'#fff1d8'],[[-4,2,1],2.5,'#c2ddff'],[[0,4,-4],3,'#ffffff']]){
  const light=new T.DirectionalLight(color,power);light.position.set(...position);scene.add(light);
  if(power===4){light.castShadow=true;light.shadow.mapSize.set(1024,1024);Object.assign(light.shadow.camera,{left:-3,right:3,top:3,bottom:-3,near:.1,far:15});light.shadow.normalBias=.008;}
 }
 const plinth=new T.Mesh(new T.CylinderGeometry(1.3,1.35,.12,96),new T.MeshStandardMaterial({color:'#43545a',roughness:.8}));
 plinth.position.y=-.11;plinth.receiveShadow=true;scene.add(plinth);
 // A fixed ten-centimetre ruler gives a stable scale reference.
 const rule=new T.Group();
 for(let i=0;i<=10;i++){
  const line=new T.Mesh(new T.BoxGeometry(.009,.004,i%5===0?.08:.04),new T.MeshBasicMaterial({color:'#d4c29c'}));
  line.position.set((i-5)/10,-.046,1.08);rule.add(line);
 }
 scene.add(rule);
 new ResizeObserver(()=>{
  const w=host.clientWidth,h=host.clientHeight;
  renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();
  setView();
 }).observe(host);
 select(selected);
 let last=0;
 const draw=time=>{
  requestAnimationFrame(draw);
  if(document.hidden||time-last<1000/45)return;
  last=time;controls.update();plinth.visible=camera.position.y>=0;rule.visible=plinth.visible;
  renderer.render(scene,camera);
 };
 requestAnimationFrame(draw);
}catch(error){
 console.error(error);select(selected);$('#view-status').textContent=renderStartupMessage('货物馆',error);
}
