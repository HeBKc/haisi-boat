import './module-history.js';
import * as T from 'three';
import {createWebGLRenderer,renderStartupMessage} from './webgl-startup.js';
import {OrbitControls} from '../vendor/OrbitControls.js';
import {materials} from './assets.js';
import {buildHarbor,harborTools} from './harbor-scene.js';
import {citongEvidence} from './citong-evidence.js';
import {AmbientOcclusion} from './ambient-occlusion.js';
import {configureShader} from './material-quality.js';
import {applyIronFinish,applyTimberFinish,sootMasonry,tidalMud} from './citong-materials.js';
import {applyRiverMist,citongReflection,citongSun} from './citong-atmosphere.js';
import {makeRetainedWater} from './citong-drydock.js';
import {loadCitongAssets} from './citong-imported-assets.js';
import {applyShedLight,shadowFraming} from './citong-lighting.js';
import {buildCitongWater} from './citong-water.js';
import {SpatialUpscaler,bindUpscaleSelect} from './spatial-upscaler.js';
import {loadPreferences,effectiveGraphics,upscaleModes} from './preferences.js';
import {setSkyPanorama} from './sky-panorama.js';
import {SunShafts} from './sunlight.js';

const $=selector=>document.querySelector(selector);
const host=$('#harbor-world');
const loading=$('#harbor-loading');
const narrow=matchMedia('(pointer:coarse)').matches;
const skyDirection=new T.Vector3(...citongSun).normalize();
const mistColor=new T.Color('#a7b0ae');
const mistUniforms={time:{value:0},lightDirection:{value:skyDirection},mistColor:{value:mistColor},mistRiverOffset:{value:0}};
const areaDetails={
  overview:'比较两条船台上的建造进度。拖动环视，滚轮或双指缩放。',
  slipways:'主船的十二道舱壁分出十三舱。一侧仍露出肋骨和错开收尾的几层船板。',
  shell:'观察施工侧错开的板端。浅色端面露出船板的厚度，分层的接缝互相错开，铁钉把板层钉合。还有几枚钉尚未敲平。',
  keel:'枕木托住两道纵向滑木，横撑和垫块把龙骨托高。左右木楔抵住龙骨侧边，使它在加装船板前保持稳固。',
  keelsplice:'从船台侧面观察，颜色较深的是尾龙骨，浅色的是主龙骨。两段在斜切面和台阶处咬合，接头下方的垫块承托龙骨。',
  maststep:'第六舱的主桅座靠近龙骨，顶部的凹槽承托桅脚。第一舱另设头桅座。',
  mastpartner:'桅杆穿过上方横梁之间的夹口，向下落入舱底桅座。相邻的隔舱板由横向木板拼成。',
  sterncastle:'沿台阶走到抬高的艉部甲板。艉楼一侧只铺了部分顶板，能看到立柱、横梁和椽条。',
  sawpit:'木料由坑口两端的木架托住。上锯手站在木料上，下锯手站在坑底，两人握住同一副框锯。',
  sawdetail:'跟着木面上的墨线找到锯口。锯条沿木纹把木料锯开，木框两侧从木料外通过。',
  forge:'顺着皮风囊的短管看向炭床。炉口较低，工匠可以在炉边取出铁坯，转身放到铁砧上锻打。',
  bellows:'两块木板之间是折叠的皮囊。观察木板边缘的固定点，以及从风囊伸入炉壁的送风管。',
  smith:'锻工一手用火钳把红热的钉坯按在砧面上，另一手举锤。木墩将铁砧抬到便于敲打的高度。',
  anvilface:'近看铁砧上用于敲打的平面、反复锻打留下的细痕，以及火钳下的红热钉坯。',
  forgeworks:'案上摆着船钉、单独的锛头和装柄后的木锛。木锛的宽刃横对木柄，便于修整船材与板面。',
  caulking:'托盘里是散开的苎麻纤维，小罐盛桐油，陶碗盛石灰。旁边的木工用曲尺和墨线划出下料线。',
  oilwood:'两块样板使用相同的木纹，初始视角右侧是桐油处理后的木板。转动视角，对照两块木板的反光。',
  caulkwork:'艌缝刀抵住两板接缝，木槌将纤维压实。对照近处外露的细丝与已经填实的接缝。',
  yard:'杉、松、樟木分堆。靠近端面，能看到年轮和木料干燥后留下的裂纹。',
  fir:'杉木堆展示较细长的原木和浅色边材。端面细纹为教学估绘。',
  pine:'松木堆展示马尾松一类的造船用材。南海Ⅰ号的部分舷板和舱壁板经鉴定为马尾松。',
  camphor:'樟木堆展示较粗的原木。南海Ⅰ号的桅夹、舵承座等构件经鉴定为香樟。',
  stickers:'每层船板之间垫横向隔条，板与板之间也留缝。底座抬离潮湿地面。',
  ropes:'木料旁的麻绳由三股拧成。近处的绳头散开，能看到从绳股脱出的细纤维。',
  hauling:'两名工匠前后站位，用肩膀共同承托长木料。',
  yardroute:'颜色较浅的土路从晾板架旁通往船台，两名工匠正沿路抬木。右侧的低洼处留有沿坡流下的雨水痕迹。',
  meal:'水槽旁摆放竹篮、陶瓷执壶、碗和盘，供工匠歇脚用餐。',
  drydock:'两扇木闸合拢后，坞内积水低于江面。较高的淤泥露出水面，低洼处仍有积水。',
  dockgate:'从坞内看木闸的门轴、横撑和水痕。水线沿坞底起伏，浅处可透过水面看到泥纹。',
  dockbank:'从江侧看闸门与护岸。门轴立柱旁的短板接入夯土岸肩，水线附近的木料可见潮痕。',
  tideflat:'退潮后，低处留下浅水，较高的泥面露出。转动视角，可对照水面的倒影与浅滩下的泥纹。',
  shrine:'船场香龛以鲁班与妈祖表现木作与航海的民间信仰。',
  river:'小舟在栈桥旁随波轻晃，系缆随船调整弧度。江面上还停着单桅渔船和收帆的双桅福船。',
  estuary:'从低处看晋江。晨雾遮住远船的下半部，低处的阳光在微波上形成断续的金色反光。',
  fleet:'查看福船较宽的艉部、艉舵和曲面的竹篷。展开的帆由横向帆骨撑住，斜拉索接到船舷。',
  fishing:'单桅渔舟的船体比货船窄。船内可以看到横坐板、靠舷放置的橹和盘起的网绳。',
};
const areaGroups=[
 ['船场',['overview','yardroute']],
 ['船体与船台',['slipways','shell','keel','keelsplice','maststep','mastpartner','sterncastle','caulkwork']],
 ['工棚与料场',['sawpit','sawdetail','forge','bellows','smith','anvilface','forgeworks','caulking','oilwood',
  'yard','fir','pine','camphor','stickers','ropes','hauling','meal','shrine']],
 ['干坞与晋江',['drydock','dockgate','dockbank','tideflat','river','estuary','fleet','fishing']],
];

function prepareContactShadows(renderer,scene,harbor,ao,sky,river,retainedWater){
  ao.configure(narrow?'off':'standard');
  const materials=new Set();
  const moving=[];
  harbor.root.traverse(node=>{
    if(node.material?.isMeshStandardMaterial)materials.add(node.material);
    if(node.userData.citongFloating||node.userData.dynamic&&node.material?.transparent)moving.push(node);
  });
  const reflection=citongReflection();
  for(const material of materials){
    configureShader(material,ao,!narrow&&material.userData.timberRelief?material.roughnessMap:null);
    if(material.name==='Citong tidal mud')tidalMud(material);
    applyRiverMist(material,mistUniforms);
    if(!material.transparent)applyShedLight(material);
    if(material.userData.timberFinish)applyTimberFinish(material);
    if(material.userData.forgedIron||material.userData.citongSkyReflection){
      material.envMap=reflection;
    }
    if(material.userData.forgedIron)applyIronFinish(material);
    if(material.userData.forgeSoot)sootMasonry(material);
  }
  if(!ao.enabled)return ()=>{};
  const size=new T.Vector2();
  const view=new T.Matrix4(), projection=new T.Matrix4();
  const depth=new T.WebGLRenderTarget(1,1,{depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)});
  const depthMaterial=new T.MeshDepthMaterial({colorWrite:false,side:T.DoubleSide});
  const excluded=[sky,river,retainedWater,...moving];
  return (camera,renderSize)=>{
    camera.updateMatrixWorld();
    size.copy(renderSize);
    const scale=Math.min(.52,720/Math.max(size.x,size.y));
    const width=Math.max(1,Math.round(size.x*scale)),height=Math.max(1,Math.round(size.y*scale));
    const sameScreen=ao.uniforms.contactAOScreen.value.equals(size);
    if(sameScreen&&view.equals(camera.matrixWorld)&&projection.equals(camera.projectionMatrix))return;
    depth.setSize(width,height);
    const visible=excluded.filter(node=>node.visible);
    for(const node of visible)node.visible=false;
    const override=scene.overrideMaterial;
    scene.overrideMaterial=depthMaterial;
    try{
      renderer.setRenderTarget(depth);
      renderer.render(scene,camera);
    }finally{
      scene.overrideMaterial=override;
      for(const node of visible)node.visible=true;
      renderer.setRenderTarget(null);
    }
    ao.render(renderer,camera,depth,size);
    view.copy(camera.matrixWorld);
    projection.copy(camera.projectionMatrix);
  };
}

async function init(){
  const scene=new T.Scene();
  scene.background=new T.Color('#c3b88f');
  const renderer=createWebGLRenderer();
  renderer.setPixelRatio(Math.min(devicePixelRatio,narrow?1.25:1.6));
  const upscaler=new SpatialUpscaler(renderer);
  renderer.shadowMap.enabled=true;
  renderer.shadowMap.type=T.PCFShadowMap;
  // Moving river objects do not cast into the static shipyard shadow map.
  renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.needsUpdate=true;
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.05;
  host.append(renderer.domElement);
  const camera=new T.PerspectiveCamera(44,1,.18,3600);
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.minDistance=.34;
  controls.maxDistance=220;
  controls.maxPolarAngle=Math.PI*.495;
  controls.enableDamping=true;
  const fill=new T.HemisphereLight('#c6d9ef','#6d5c4f',1.74);
  const sun=new T.DirectionalLight('#ffd0a0',3.45);
  sun.target.position.set(-6,0,-7);
  sun.position.copy(skyDirection).multiplyScalar(110).add(sun.target.position);
  sun.castShadow=true;
  sun.shadow.mapSize.set(narrow?1024:2048,narrow?1024:2048);
  sun.shadow.radius=1.6;
  const updateSun=shadowFraming(renderer,sun,skyDirection,narrow?'touch':'desktop');
  scene.add(fill,sun,sun.target);
  const ao=new AmbientOcclusion();
  const backdrop=buildCitongWater(scene,ao,mistUniforms,{mobile:narrow});
  const {sky,river,retainedWater,uniforms:riverUniforms}=backdrop;
  const shafts=new SunShafts(sky.material.uniforms);
  let graphics;
  const assets=await loadCitongAssets();
  const pools=makeRetainedWater(retainedWater,river,riverUniforms);
  const harbor=buildHarbor(scene,materials(),assets,pools.add);
  pools.mount();
  const updateContactShadows=prepareContactShadows(renderer,scene,harbor,ao,sky,river,retainedWater);
  const cameras=harbor.cameras??{overview:{label:'船场全景',target:[-8,2,-6],position:[34,19,36]}};

  const dialog=$('.harbor-guide');
  const areas=$('#harbor-areas');
  const jumping=$('#harbor-tools');
  const areaName=$('#harbor-area');
  const description=$('#harbor-description');
  const collapse=$('#harbor-collapse');
  const panelControls=$('#harbor-controls');
  function setPanelOpen(open){
    panelControls.hidden=!open;
    collapse.textContent=open?'收起':'导览';
    collapse.setAttribute('aria-expanded',String(open));
  }
  collapse.hidden=false;
  collapse.onclick=()=>setPanelOpen(panelControls.hidden);
  setPanelOpen(!narrow);
  function focus(position,target,label,copy){
    controls.target.fromArray(target);
    camera.position.fromArray(position);
    controls.update();
    updateSun(camera,controls.target);
    areaName.textContent=label;
    description.textContent=copy;
  }
  for(const [label,ids] of areaGroups){
    const group=document.createElement('optgroup');
    group.label=label;
    for(const id of ids)group.append(new Option(cameras[id].label,id));
    areas.append(group);
  }
  const activeTool=new Option('正在观察工具','tool');
  activeTool.disabled=true;activeTool.hidden=true;areas.add(activeTool);
  areas.onchange=()=>{
    const view=cameras[areas.value];
    if(view)focus(view.position,view.target,view.label,areaDetails[areas.value]??areaDetails.overview);
  };
  areas.value='overview';areas.onchange();areas.disabled=false;
  $('.harbor-tool-list').innerHTML=harborTools.map(([id,name,step,detail])=>
    `<button type="button" data-harbor-tool="${id}"><strong>${name}</strong><small>${step}</small><span>${detail}</span></button>`).join('');
  $('#harbor-evidence').innerHTML=citongEvidence;
  jumping.disabled=false;
  jumping.onclick=()=>dialog.showModal();
  for(const [id,name,step,detail] of harborTools){
    const button=dialog.querySelector(`[data-harbor-tool="${id}"]`);
    const tool=harbor.targets.get(id);
    if(!tool){button.disabled=true;continue;}
    button.onclick=()=>{
      const bounds=tool.userData.focusBounds??new T.Box3().setFromObject(tool);
      const center=bounds.getCenter(new T.Vector3());
      const distance=Math.max(.7,bounds.getSize(new T.Vector3()).length()*1.18);
      const position=tool.userData.focusPosition??center.clone().add(new T.Vector3(.7,.5,1).multiplyScalar(distance)).toArray();
      focus(position,center.toArray(),name,`${step} · ${detail}`);
      areas.value='tool';
      dialog.close();
    };
  }
  const fullscreen=$('#harbor-fullscreen');
  if(document.fullscreenEnabled){
    fullscreen.hidden=false;
    fullscreen.onclick=async()=>{
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    };
    document.addEventListener('fullscreenchange',()=>{fullscreen.textContent=document.fullscreenElement?'退出全屏':'全屏';});
  }
  const resize=mode=>{
    camera.aspect=host.clientWidth/Math.max(1,host.clientHeight);
    // Recover some horizontal framing in portrait without changing the orbit.
    camera.zoom=Math.min(1,Math.max(.62,camera.aspect/.76));
    camera.updateProjectionMatrix();
    renderer.setSize(host.clientWidth,host.clientHeight,false);
    graphics=effectiveGraphics(loadPreferences(),narrow);
    setSkyPanorama(riverUniforms,graphics.panorama);
    shafts.configure(graphics.shafts,sun.color);
    upscaler.resize(upscaleModes[mode].ratio,graphics);
    const divisor=upscaler.input?upscaleModes[mode].ratio:1;
    backdrop.resize(host.clientWidth/divisor,host.clientHeight/divisor);
  };
  const applyUpscale=bindUpscaleSelect($('#harbor-upscale'),upscaler,resize);
  new ResizeObserver(applyUpscale).observe(host);
  let last=0;
  renderer.setAnimationLoop(now=>{
    if(document.hidden||dialog.open||now-last<(narrow?31:15))return;
    last=now;
    riverUniforms.time.value=now/1000;
    controls.update();
    updateSun(camera,controls.target);
    harbor.update?.(now/1000);
    harbor.prepareView(camera);
    updateContactShadows(camera,upscaler.renderSize);
    river.userData.surfaceTarget=upscaler.input??null;
    renderer.setRenderTarget(river.userData.surfaceTarget);
    renderer.render(scene,camera);
    upscaler.present(camera,skyDirection,now/1000,true,riverUniforms,shafts);
    loading.hidden=true;
  });
  if(new URLSearchParams(location.search).has('qa'))window.harborPreview={harbor,scene,renderer,camera,controls,upscaler};
}

init().catch(error=>{
  console.error(error);
  loading.textContent=renderStartupMessage('船场',error);
});
