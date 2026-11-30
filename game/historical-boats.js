import { createLoftDesign, layLoft, loftPatterns } from './loft-design.js';
import { makeDesign, makePart, validateDesign } from './design.js';
import { addBond } from './bonds.js';
import { findBondContact } from './bond-contact.js';
import { installFitted } from './fitted-construction.js';
import { addCutter } from './milling.js';
import { loftStock } from './loft-stock.js';

export const historicalBoats = [
  {
    id:'houzhu', name:'泉州湾后渚港宋船 · 残体尺度示意',
    evidence:'1974 年发掘。馆方记录残长 24.20 米、残宽 9.15 米，12 道隔舱板分为 13 舱。',
    modelNote:'测绘报告第 46 页记载艉板内层嵌在主舷板之间、外层设舵杆槽，外侧有薄护板。本工序稿搭建双层艉板、外侧薄护板与舵杆槽。板厚、分材和槽的尺寸为教学估绘。',
    constructionSource:'https://museum.wa.gov.au/maritime-archaeology-db/sites/default/files/no._237_china_1997_report.pdf#page=55',
    source:'https://www.quanzhou.gov.cn/zfb/xxgk/zfxxgkzl/qzdt/qzyw/202402/t20240204_3002556.htm',
    length:24.2,beam:9.15,thickness:.14,
    sections:[[-1,.67,.31],[-.62,.21,.78],[-.17,0,1],[.32,.15,.89],[.69,.39,.60],[1,.88,.20]],
    rise:[0,.44,.93,1.53,2.23],width:[0,.49,.77,.94,1],
  },
  {
    id:'xiaobaijiao', name:'小白礁一号 · 残体尺度示意',
    evidence:'宁波博物馆记录为尖底木质海船，出水时残长约 20.35 米、残宽约 7.85 米。',
    modelNote:'本稿以残体长宽和尖底特征为约束，采用估绘的单层船板与端板。舱壁、帆装和原船接合细节尚未建模。',
    source:'https://www.nbmuseum.cn/attach/nbzq/2018-1.pdf',
    length:20.35,beam:7.85,thickness:.12,
    sections:[[-1,.61,.37],[-.66,.25,.73],[-.24,.04,.95],[.22,.05,1],[.66,.43,.60],[1,.93,.23]],
    rise:[0,.52,1.04,1.60,2.18],width:[0,.39,.70,.89,1],
  },
  {
    id:'penglai-one', name:'蓬莱一号古船 · 残体尺度示意',
    evidence:'1984 年出土，残长约 28.6 米、残宽约 5.6 米。船体狭长，头尖尾方，两端底部向上抬升。',
    modelNote:'本稿用估绘型线表现狭长、艉端较宽及底部上升的特征。端板、板厚和接合采用教学参数。',
    source:'https://www.cssn.cn/dfpd/djbd/202506/t20250619_5880159.shtml',
    length:28.6,beam:5.6,thickness:.11,
    sections:[[-1,.45,.71],[-.70,.20,.89],[-.25,0,1],[.25,.04,.89],[.66,.23,.61],[1,.69,.21]],
    rise:[0,.21,.44,.75,1.06],width:[0,.51,.76,.93,1],
  },
  {
    id:'shinan', name:'新安沉船 · 元代商船残体尺度示意',
    evidence:'韩国新安海域出水的元代商船，残体约长 28.4 米、宽 6.6 米。发掘报告记载 V 形横剖面、龙骨和七道舱壁。',
    modelNote:'本工序稿按残体长宽估绘单层下部船壳，配置七道舱壁。各舱壁站位、分材、板厚与接合参数为教学设定，实体龙骨和外覆护板尚未纳入。',
    constructionSource:'https://www.shipwreckasia.org/wp-content/uploads/Chapter1.pdf#page=3',
    source:'https://en.unesco.org/silkroad/sites/default/files/knowledge-bank-article/the_shinan_shipwreck_0.pdf',
    length:28.4,beam:6.6,thickness:.13,
    sections:[[-1,.50,.40],[-.64,.17,.80],[-.26,.02,.97],[.19,0,1],[.61,.26,.69],[1,.84,.23]],
    rise:[0,.46,.95,1.45,2.02],width:[0,.40,.71,.90,1],
  },
  {
    id:'wando', name:'莞岛沉船 · 高丽平底船残体尺度示意',
    evidence:'韩国国立海洋遗产研究所记录残体长约 7.3 米、宽约 3.4 米、深约 1.6 米，辨识出五列底板、舭部纵材和四道外板。',
    modelNote:'模型包含五列底板、L 形舭材、逐道外板、三处横向加固和两处盲式桅槽。桅槽尺寸取自测绘记录，各站位、贯梁榫眼和板厚为教学估绘，帆装尚未纳入。',
    constructionSource:'https://www.shipwreckasia.org/wp-content/uploads/Chapter5.pdf#page=8',
    source:'https://seamuse.go.kr/research/shipwreck_research/info/80',
    length:7.3,beam:3.4,thickness:.11,
  },
  {
    id:'zhangwan-two', name:'天津张湾二号明代沉船 · 平底河船示意',
    evidence:'馆方记录残船约长 12.66 米、底部最宽约 2.2 米，齐头齐尾、平底，艉略宽于艏。馆方根据船钉分布推测有八个舱。',
    modelNote:'八舱布局按推测搭建。舱壁站位与接合参数为教学设定。馆方另记录船底用类似白灰的材料和碎瓷片修补的痕迹。',
    source:'https://tjculture.museum.chaoxing.com/',
    length:12.66,beam:2.2,thickness:.10,flat:true,
  },
];

function joinFlatHull(d,method=()=> 'peg'){
  for(const [index,a] of d.parts.entries())for(const b of d.parts.slice(index+1)){
    const type=method(a,b);
    const contact=findBondContact(d,a.id,b.id,type,{wholeSeam:true});
    if(contact?.area>=.002)addBond(d,a.id,b.id,{...contact,type});
  }
  return validateDesign(d);
}

function makeCanalHull(ship){
  const d=makeDesign('empty');
  d.hull.enabled=false;
  d.hull.length=ship.length;
  d.name=ship.name;
  d.loadDistribution='shell-support';
  const end=ship.length/2,t=ship.thickness;
  // The museum reports the bottom width at the widest point. The bow
  // width, side height, plank divisions and stations here are estimates.
  const half=x=>ship.beam/2-.17*(x+end)/ship.length;
  function plank(name,x0,x1,y0,y1,limits){
    const part=makePart('panel',[(x0+x1)/2,(y0+y1)/2,0]);
    part.name=name;
    part.wood={bend:[0,0],taper:[1,1],loft:[x0,x1].map(x=>{
      const [z0,z1]=limits(x);
      return [[y0,z0],[y0,z1],[y1,z0],[y1,z1]].map(([y,z])=>[x-part.position[0],y-part.position[1],z]);
    })};
    d.parts.push(part);
  }
  for(let i=0;i<4;i++)plank('平底纵板 '+(i+1),-end,end,0,t,x=>[(-1+i/2)*half(x),(-.5+i/2)*half(x)]);
  for(let row=0;row<2;row++){
    const low=t+row*.39,high=low+.39;
    plank('左舷板 '+(row+1),-end,end,low,high,x=>[-half(x),-half(x)+t]);
    plank('右舷板 '+(row+1),-end,end,low,high,x=>[half(x)-t,half(x)]);
    plank('艉封板 '+(row+1),-end,-end+t,low,high,x=>[-half(x)+t,half(x)-t]);
    plank('艏封板 '+(row+1),end-t,end,low,high,x=>[-half(x)+t,half(x)-t]);
  }
  for(let i=1;i<8;i++){
    const at=-end+t+i*(ship.length-2*t)/8;
    plank('估绘隔舱板 '+i,at-t/2,at+t/2,t,.88,x=>[-half(x)+t,half(x)-t]);
  }
  return joinFlatHull(d);
}

function makeWandoHull(ship){
  const d=makeDesign('empty'), t=ship.thickness, end=ship.length/2;
  d.hull.enabled=false;d.hull.length=ship.length;
  d.name=ship.name;d.loadDistribution='shell-support';
  const length=end-t;
  // Stations taper the bottom, chine and each strake together to retain their common faces.
  const stations=[[-length,.50],[-length*.55,.86],[0,1],[length*.55,.86],[length,.42]];
  const mesh=(sections,profile)=>sections.map(([x,width])=>
    profile.map(([y,z])=>[x,y,z*width]));
  function addStock(name,profile,sections=stations){
    const p=makePart('panel',[0,0,0]);
    p.name=name;p.wood={bend:[0,0],taper:[1,1],loft:mesh(sections,profile)};
    d.parts.push(p);
  }
  function rectangle(y0,y1,z0,z1){
    return [[y0,z0],[y0,z1],[y1,z0],[y1,z1]];
  }
  const floorHalf=1.04,chineOuter=floorHalf+.18,chineInner=floorHalf+.07;
  for(let i=0;i<5;i++){
    const z0=(i/5*2-1)*floorHalf,z1=((i+1)/5*2-1)*floorHalf;
    addStock('纵向底板 · '+(i+1),rectangle(0,t,z0,z1));
  }
  const centerboard=d.parts[2];
  for(const x of [-.32,.32])addCutter(d,centerboard.id,{
    kind:'pocket',label:'中央底板桅槽',center:[x,t-.025,0],size:[.16,.05,.05],
  });
  const rows=[{y:t+.14,out:chineOuter,in:chineInner},...Array.from({length:4},(_,i)=>{
    const out=chineOuter+(ship.beam/2-chineOuter)*(i+1)/4;
    return {y:t+.14+(i+1)*(1.6-t-.14)/4,out,in:out-t};
  })];
  const mortisedPlanks=[];
  for(const [side,label] of [[-1,'左舷'],[1,'右舷']]){
    const mirror=profile=>profile.map(([y,z])=>[y,side*z]);
    const chine=makePart('patch',[0,0,0]);
    chine.name=label+' L 形舭部纵材';chine.color='#755037';
    chine.seal={method:'fitted',solids:[
      rectangle(0,t,floorHalf,chineOuter),
      rectangle(t,rows[0].y,chineInner,chineOuter)
    ].flatMap(profile=>loftStock(mesh(stations,mirror(profile))).segments.map(({vertices,faces})=>({vertices,faces})))};
    d.parts.push(chine);
    for(let i=1;i<rows.length;i++){
      const a=rows[i-1],b=rows[i];
      addStock(label+'外板 · '+i,mirror([[a.y,a.in],[a.y,a.out],[b.y,b.in],[b.y,b.out]]));
      if(i===3)mortisedPlanks.push({part:d.parts.at(-1),side});
    }
  }
  const low=[{y:0,out:chineOuter},...rows];
  for(const [x,width] of [stations[0],stations.at(-1)]){
    const sections=[[x,width],[Math.sign(x)*end,width]].sort((a,b)=>a[0]-b[0]);
    for(let i=1;i<low.length;i++){
      const a=low[i-1],b=low[i];
      addStock((x<0?'艉':'艏')+'补板 · '+i,[[a.y,-a.out],[a.y,a.out],[b.y,-b.out],[b.y,b.out]],sections);
    }
  }
  const beamIds=new Set();
  const y=(rows[2].y+rows[3].y)/2;
  for(const [index,x] of [-1.65,0,1.65].entries()){
    const width=1-Math.abs(x)/(length*.55)*.14;
    const shoulder=(rows[2].in+rows[3].in)/2*width-.06;
    const tip=shoulder+t+.15;
    const endWidth=.14,endHeight=.12;
    const beam=makePart('patch',[x,y,0]);
    beam.name='横向贯梁 · '+(index+1);beam.color='#725038';
    beam.seal={method:'fitted',solids:[
      {length:.24,height:.20,min:-shoulder,max:shoulder},
      {length:endWidth,height:endHeight,min:-tip,max:-shoulder},
      {length:endWidth,height:endHeight,min:shoulder,max:tip},
    ].flatMap(({length,height,min,max})=>loftStock(
      mesh([[-length/2,1],[length/2,1]],rectangle(-height/2,height/2,min,max))
    ).segments.map(({vertices,faces})=>({vertices,faces})))};
    for(const {part,side} of mortisedPlanks)addCutter(d,part.id,{
      kind:'through',label:'横梁贯穿榫眼',center:[x,y,side*(shoulder+t)],
      size:[endWidth,endHeight,.45],
    });
    d.parts.push(beam);beamIds.add(beam.id);
  }
  return joinFlatHull(d,(a,b)=>beamIds.has(a.id)||beamIds.has(b.id)?'mortise':'peg');
}

function addHouzhuTransom(design,lines){
  const thickness=.28;
  const transom=installFitted(design,{at:lines.stations[0].x+thickness/2,thickness,boards:2,trim:true});
  for(const [index,part] of transom.entries())part.name='艉板内层 · '+(index===0?'左材':'右材');

  // Keep the inner layer intact and leave wood behind the recess.
  const ids=new Set([0,1,2,3].map(row=>design.lines.placed['stern-'+row]));
  const affected=design.bonds.filter(bond=>ids.has(bond.a)||ids.has(bond.b));
  const recessWidth=.18,skinThickness=.025;
  const face=lines.stations[0].x-lines.thickness;
  const sheathing=[];
  for(const [row,id] of [...ids].entries()){
    const part=design.parts.find(part=>part.id===id);
    const aft=part.wood.loft[0];
    const strips=row?[[-1,'左'],[1,'右']]:[[0,'底']];
    for(const [side,label] of strips){
      const cover=makePart('panel',[face,part.position[1],0]);
      cover.name='艉部薄护板 · '+label+' '+(row+1);
      cover.color='#694832';
      cover.wood={bend:[0,0],taper:[1,1],loft:[0,skinThickness].map(x=>aft.map(([,y,z],index)=>{
        const edge=side===-1?index%2===1:index%2===0;
        return [x,y,side&&edge?side*recessWidth/2:z];
      }))};
      sheathing.push({cover,base:id});
    }
    part.wood.loft[0]=aft.map(([x,y,z])=>[x+skinThickness,y,z]);
    if(row)addCutter(design,id,{kind:'groove',label:'艉板舵杆槽',
      center:[face+.04-part.position[0],0,0],size:[.16,5,recessWidth]});
  }
  design.bonds=design.bonds.filter(bond=>!affected.includes(bond));
  for(const {a,b,type} of affected){
    const contact=findBondContact(design,a,b,type,{wholeSeam:true});
    if(contact?.area>=.002)addBond(design,a,b,{...contact,type});
  }
  for(const {cover,base} of sheathing){
    design.parts.push(cover);
    const contact=findBondContact(design,base,cover.id,'peg',{wholeSeam:true});
    if(!contact)throw Error('薄护板未贴合外层艉板');
    addBond(design,base,cover.id,{...contact,type:'peg'});
  }
  validateDesign(design);
}

export function restoreHistoricalSource(design){
  if(design.historicalSource===undefined&&design.hull.enabled===false){
    const ship=historicalBoats.find(ship=>ship.name===design.name);
    if(ship)design.historicalSource=ship.id;
  }
  return design;
}

export function makeHistoricalHull(ship){
  if(ship.id==='wando'||ship.flat){
    const design=ship.id==='wando'?makeWandoHull(ship):makeCanalHull(ship);
    design.historicalSource=ship.id;
    return design;
  }
  const lines={
    thickness:ship.thickness,
    stations:ship.sections.map(([station,keel,width])=>({
      x:station*(ship.length/2-ship.thickness),
      points:ship.rise.map((height,i)=>[keel+height,ship.beam*.5*width*ship.width[i]]),
    })),
  };
  const design=createLoftDesign(lines);
  design.name=ship.name;
  design.historicalSource=ship.id;
  design.loadDistribution='shell-support';
  layLoft(design,lines,loftPatterns(lines).map(row=>row.key));
  if(ship.id==='houzhu')addHouzhuTransom(design,lines);
  if(ship.id==='shinan'){
    const stations=[-9,-6,-3,.25,3,6,9];
    for(const [index,at] of stations.entries()){
      const wall=installFitted(design,{at,boards:index===0?3:2,thickness:.16,trim:true});
      for(const [member,part] of wall.entries())part.name='新安第 '+(index+1)+' 道舱壁 · '+(member+1);
    }
  }
  return design;
}
