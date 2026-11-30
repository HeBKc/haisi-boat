import * as T from 'three';
import {box,cylinder,tube,mesh} from './assets.js';
import {citongMaterials} from './citong-materials.js';
import {bankHeight,batchCitong} from './citong-geometry.js';
import {buildHull,keelSpliceView} from './citong-hulls.js';
import {buildWorkshops} from './citong-workshops.js';
import {forgeBenchPosition} from './citong-forge.js';
import {addCitongSmoke,buildBank,buildRiver} from './citong-river.js';
import {buildCraftsmen} from './citong-craftsmen.js';
import {timberStacks} from './citong-timber-yard.js';
import {placeCitongAsset} from './citong-imported-assets.js';

export const harborTools=[
 ['axe','斧头','粗加工','劈削原木、修整大料。'],['adze','掘斧（锛）','粗加工','横向刃口用于削平和挖削曲面。'],
 ['saw','框锯','开料','张紧的锯条用于分割木料。'],['plane','木刨','精加工','刨平板面和修整接合边。'],
 ['chisel','凿仔','榫卯','开凿榫眼与槽口。'],['drill','木钻','接合','转动钻杆预制连接孔。'],
 ['ink','墨斗','放样','墨线牵出后弹印长直线。'],['square','曲尺','放样','检查直角、转移尺寸。'],
 ['mallet','木槌','装配','敲击凿柄与调整木件位置。'],['hammer','铁锤','接合','敲钉或配合钉送使用。'],
 ['punch','钉送','接合','将钉头送入木料内部。'],['puller','钉拔','拆修','利用杠杆拔出旧钉。'],
 ['hook','勾钉','固定','钩住并暂时固定待加工的木料。'],['scraper','刮刀','修整','刮削局部凸起与旧填料。'],
 ['caulk','艌缝刀','艌缝','将纤维填料送入船板接缝。'],['spatula','灰刮板','艌缝','涂抹、刮平接缝填料。'],
 ['winch','绞盘','搬运','绳索缠绕卷筒，借长柄增加力臂。'],['block','滑车','吊装','绳索沿滑轮导向；组合滑车分担提升力。'],
 ['roller','下水滚木','下水','船体支架沿滚木移动，减小滑动阻力。'],['clamp','木作夹具','固定','用楔块夹紧待接合木件。']
];

export function buildHarbor(parent,m,assets,addPool){
 const root=new T.Group();
 root.name='刺桐港 · 晋江北岸船场';
 parent.add(root);
 const materials=citongMaterials();
 buildBank(root,materials,addPool);
 buildHull(root,materials);
 const {fire,smoke}=buildWorkshops(root,materials,addPool,assets);
 const craftsmen=buildCraftsmen(root,materials,assets);
 const animateRiver=buildRiver(root,materials);
 const animateSmoke=addCitongSmoke(root,smoke);
 const targets=new Map();
 // A ground-level collection of reference tools on two rough timber benches.
 const display={...m,wood:materials.fresh,dark:materials.dark,metal:materials.iron,
  rope:materials.hemp,deck:materials.aged,black:materials.black};
 for(let i=0;i<harborTools.length;i++){
  const [id]=harborTools[i];
  const tool=id==='winch'&&assets.winch?new T.Group():buildTool(id,display);
  if(id==='winch'&&assets.winch)placeCitongAsset(tool,assets.winch,{name:'木绞盘',at:[0,0,0],size:.68,axis:'x'});
  const row=Math.floor(i/10),column=i%10;
  const x=-49.2+column*1.24,z=-10-row*2.9,y=bankHeight(x,z)+.86;
  tool.name=harborTools[i][1];
  tool.position.set(x,y,z);
  tool.rotation.y=(i%3-1)*.16;
  root.add(tool);targets.set(id,tool);
  box(root,[1.2,.14,1.22],[x,y-.07,z],display.deck);
  if(column%2===0)for(const dz of [-.47,.47])
   box(root,[.13,.8,.13],[x,y-.47,z+dz],display.dark);
 }
 root.updateWorldMatrix(true,true);
 for(const target of targets.values()){
  target.userData.focusBounds=new T.Box3().setFromObject(target);
  const [x,y,z]=target.getWorldPosition(new T.Vector3()).toArray();
  target.userData.focusPosition=[x+.95,y+.81,z+1.45];
 }
 batchCitong(root,24);
 const workerDetails=[];
 root.traverse(node=>{if(node.isLOD)workerDetails.push(node);});
 const cameras={
  overview:{label:'船场全景',target:[-10,4.55,-13],position:[52,17.5,-38]},
  slipways:{label:'船台与舱隔',target:[-11.5,4.46,-13.5],position:[5.6,13.5,-5.8]},
  shell:{label:'多层船板与铁钉',target:[-9.82,4.04,-8.93],position:[-6.53,5.94,-6.45]},
  keel:{label:'龙骨与船台楔块',target:[.8,1.56,-10.3],position:[7.8,4.2,-4.3]},
  keelsplice:{label:'主龙骨与尾龙骨接榫',target:keelSpliceView,
   position:[keelSpliceView[0]+1.62,keelSpliceView[1]+.73,keelSpliceView[2]+.94]},
  maststep:{label:'舱底桅座',target:[-13.5,2.32,-11.42],position:[-11.25,4.63,-11.87]},
  mastpartner:{label:'舱壁与桅夹',target:[-13.45,4.98,-11.36],position:[-9.5,8.85,-8.75]},
  sterncastle:{label:'艉楼木构',target:[-13.34,7.25,-21.42],position:[-7.81,9.61,-18.47]},
  sawpit:{label:'坑锯开料',target:[-33.5,2.55,-22.6],position:[-28.23,5.58,-19.32]},
  sawdetail:{label:'锯框与锯口',target:[-33.5,3.15,-22.61],position:[-31.52,4.09,-21.50]},
  forge:{label:'锻炉与鼓风囊',target:[-21.96,3.56,-32.53],position:[-17.75,5.54,-30.65]},
  bellows:{label:'皮风囊与送风管',target:[-20.68,3.39,-33.39],position:[-18.63,4.81,-34.06]},
  smith:{label:'铁砧与锻工',target:[-23.90,3.53,-31.15],position:[-20.77,4.37,-31.51]},
  anvilface:{label:'砧面与红热钉坯',target:[-23.48,3.54,-31.17],position:[-22.57,4.04,-30.46]},
  forgeworks:{label:'船钉与木工锛',target:forgeBenchPosition,
   position:[forgeBenchPosition[0]+.71,forgeBenchPosition[1]+1.07,forgeBenchPosition[2]+1.08]},
  caulking:{label:'艌料与放样案',target:[-9.05,3.43,-31.68],position:[-10.75,4.69,-29.25]},
  oilwood:{label:'桐油与木面',target:[-7.36,3.64,-31.64],position:[-6.82,4.26,-30.66]},
  caulkwork:{label:'船侧艌缝',target:[-9.28,4.04,-11.62],position:[-7.62,4.79,-9.05]},
  yard:{label:'原木与晾板架',target:[10.2,3.1,-28.5],position:[19.3,8.2,-16.1]},
  ...Object.fromEntries(timberStacks.map(({id,name,x,z})=>[id,{label:name,target:[x,3.56,z+1],position:[x+2.3,5.18,z+7.2]}])),
  stickers:{label:'晾板与隔条',target:[6.4,2.95,-23.2],position:[10.9,4.6,-20.4]},
  ropes:{label:'料场麻绳',target:[9.57,1.93,-20.54],position:[10.81,2.96,-18.50]},
  hauling:{label:'两人肩抬杉木',target:[7.15,2.65,-16.05],position:[11.45,4.08,-12.65]},
  yardroute:{label:'运料道与排水痕',target:[8.71,2.41,-19.27],position:[19.05,8.49,-11.82]},
  meal:{label:'水槽和陶瓷食器',target:[-1.65,2.88,-32.11],position:[-.70,3.71,-30.23]},
  drydock:{label:'木闸干坞',target:[20,.3,-4],position:[34,12,-12]},
  dockgate:{label:'闸门与坞底水线',target:[20,-.10,4.9],position:[24.4,2.7,-2.6]},
  dockbank:{label:'坞门与护岸',target:[25.62,.31,5.99],position:[29.65,2.7,9.3]},
  tideflat:{label:'潮滩与浅水',target:[31.68,.14,1.76],position:[34.25,1.50,-.35]},
  shrine:{label:'船场香龛',target:[19,3.52,-23.7],position:[20.62,4.70,-20.01]},
  river:{label:'栈桥与港湾',target:[22,1.1,18],position:[42,9,-8]},
  estuary:{label:'晨雾中的晋江',target:[-31,5.6,63],position:[27,6.9,4.0]},
  fleet:{label:'江面福船与竹篷',target:[-22,5.2,54],position:[-39.6,10.15,36.9]},
  fishing:{label:'渔舟的橹与帆',target:[-49,2.85,31],position:[-58.55,5.18,21.15]},
 };
 return {root,targets,cameras,craftsmen,prepareView(camera){
  camera.updateMatrixWorld();
  for(const lod of workerDetails)lod.update(camera);
 },update(seconds){
  animateRiver(seconds);
  animateSmoke(seconds);
  fire.intensity=9.5+Math.sin(seconds*11)*1.4+Math.sin(seconds*17)*.85;
 }};
}

function buildTool(id,m){
 const g=new T.Group();
 const handle=(length=.65)=>cylinder(g,.026,.032,length,[0,length/2,0],m.wood,10);
 const iron=(size,pos,rot)=>{const node=box(g,size,pos,m.metal);if(rot)node.rotation.set(...rot);return node;};
 switch(id){
  case 'axe':case 'adze':
   handle(.8);iron([.30,.12,.045],[.12,.68,0],id==='adze'?[0,Math.PI/2,0]:null);
   iron([.32,.05,.016],[.15,.61,0]);break;
  case 'saw':
   for(const x of [-.45,.45])box(g,[.045,.6,.055],[x,.3,0],m.wood);
   box(g,[.94,.035,.035],[0,.38,0],m.dark);
   tube(g,[[-.44,.58,0],[.44,.58,0]],.007,m.rope);
   iron([.92,.06,.008],[0,.06,0]);
   for(let i=0;i<30;i++)iron([.014,.02,.009],[-.43+i*.03,.025,0],[0,0,.45]);
   break;
  case 'plane':
   box(g,[.43,.11,.11],[0,.065,0],m.wood);iron([.06,.11,.075],[0,.14,0],[0,0,-.3]);
   cylinder(g,.014,.014,.35,[0,.13,0],m.dark).rotation.z=Math.PI/2;break;
  case 'drill':
   iron([.013,.26,.013],[0,.13,0]);handle(.55);
   box(g,[.36,.03,.04],[.14,.4,0],m.wood);cylinder(g,.03,.035,.16,[.30,.47,0],m.dark);break;
  case 'ink':
   box(g,[.30,.08,.13],[0,.05,0],m.dark);
   mesh(new T.TorusGeometry(.055,.009,8,20),m.brass,g,[-.075,.10,0],[-Math.PI/2,0,0]);
   tube(g,[[.1,.09,0],[.5,.015,.06]],.002,m.black);
   iron([.008,.025,.01],[.5,.018,.06]);break;
  case 'square':
   box(g,[.45,.014,.04],[0,.02,0],m.wood);box(g,[.04,.014,.28],[-.20,.02,.12],m.wood);
   for(let i=0;i<20;i++)iron([.002,.002,.012],[-.18+i*.02,.028,0]);break;
  case 'mallet':case 'hammer':
   handle(.4);box(g,id==='mallet'?[.23,.12,.12]:[.17,.07,.07],[0,.37,0],id==='mallet'?m.dark:m.metal);break;
  case 'chisel':case 'punch':case 'caulk':
   handle(.24);iron([id==='punch'?.012:.037,.22,.008],[0,-.06,0]);break;
  case 'puller':
   iron([.025,.45,.02],[0,.23,0]);iron([.12,.025,.025],[.045,.46,0],[0,0,-.3]);break;
  case 'hook':
   tube(g,[[0,0,0],[0,.20,0],[.03,.24,0],[.10,.24,0],[.12,.18,0]],.014,m.metal);break;
  case 'scraper':case 'spatula':
   handle(.22);iron([.14,.14,.007],[0,-.04,0]);break;
  case 'winch':
   for(const x of [-.36,.36])box(g,[.15,.35,.36],[x,.18,0],m.dark);
   cylinder(g,.12,.12,.7,[0,.3,0],m.wood,16).rotation.z=Math.PI/2;
   for(let i=0;i<11;i++)mesh(new T.TorusGeometry(.13,.009,5,24),m.rope,g,[-.2+i*.04,.3,0],[0,Math.PI/2,0]);
   box(g,[.025,.5,.025],[.4,.35,0],m.wood);break;
  case 'block':
   for(const z of [-.045,.045])box(g,[.18,.27,.025],[0,.16,z],m.wood);
   mesh(new T.TorusGeometry(.08,.022,8,24),m.dark,g,[0,.16,0]);
   tube(g,[[-.08,.15,0],[-.09,.6,0]],.008,m.rope);
   tube(g,[[.08,.15,0],[.09,.6,0]],.008,m.rope);break;
  case 'roller':
   for(const z of [-.25,0,.25])cylinder(g,.07,.07,1.1,[0,.08,z],m.wood,14).rotation.z=Math.PI/2;break;
  case 'clamp':
   for(const z of [-.16,.16])box(g,[.7,.045,.06],[0,.04,z],m.wood);
   for(const x of [-.3,.3])box(g,[.04,.3,.38],[x,.15,0],m.dark);
   box(g,[.2,.05,.27],[.17,.11,0],m.wood).rotation.z=.13;break;
 }
 g.traverse(node=>{if(node.isMesh){node.castShadow=true;node.receiveShadow=true;}});
 return g;
}
