import {clamp,copy,History} from './design.js';
import {defaultSail,interpolateSailRow,MAX_SAIL_ROWS,sailGeometry,validateSail} from './sail-geometry.js';

const f=(v,d=2)=>v.toFixed(d);
const points=coords=>coords.map(p=>p.map(v=>f(v,2)).join(',')).join(' ');
const labels=[['y','高度 Y · m'],['luff','前缘 X · m'],['leech','后缘 X · m'],['camber','相对弧深 · %'],['twist','帆骨扭角 · °']];

function sailFrame(rig,scale){
 const min=Math.min(0,...rig.rows.map(r=>r.luff))*scale[0];
 const max=Math.max(...rig.rows.map(r=>r.leech))*scale[0],height=(rig.rows.at(-1).y+(rig.headRise||0))*scale[1];
 const ratio=Math.min(432/Math.max(.2,max-min),276/height),ox=280-(max+min)/2*ratio,oy=319;
 const project=(x,y)=>[ox+x*ratio,oy-y*ratio];
 const toLocal=(x,y)=>[(x-ox)/ratio/scale[0],(oy-y)/ratio/scale[1]];
 const tick=[.05,.1,.25,.5,1,2,5,10,20].find(step=>step*ratio>=35)||50;
 const mark=(start,end,draw)=>{
  let svg='';for(let n=Math.ceil(start/tick);n<=Math.floor(end/tick);n++)svg+=draw(n*tick);return svg;
 };
 const grid=mark(min-1,max+1,x=>{const [px]=project(x,0);return `<line x1="${px}" y1="24" x2="${px}" y2="321"/><text x="${px}" y="341" text-anchor="middle">${+f(x)}</text>`;})+
  mark(0,height,y=>{const [,py]=project(0,y);return `<line x1="34" y1="${py}" x2="526" y2="${py}"/><text x="28" y="${py+4}" text-anchor="end">${+f(y)}</text>`;});
 return {project,toLocal,grid:`<g class="sail-grid">${grid}</g>`};
}

function sailPattern(rig,scale,frame,selected,geometry){
 const {project,grid}=frame,height=rig.rows.at(-1).y;
 const rows=rig.rows.map(row=>['luff','leech'].map((key,end)=>project(row[key]*scale[0],
  (row.y+end*(rig.headRise||0)*(row.y/height)**2)*scale[1])));
 const strips=rows.slice(1).map((r,i)=>`<polygon class="sail-fabric tone-${i%3}" points="${points([...rows[i],...r.slice().reverse()])}"/>`).join('');
 const edges=[0,1].map(edge=>`<polyline class="sail-hem" points="${points(rows.map(r=>r[edge]))}"/>`).join('');
 const center=project(geometry.center[0]-(rig.clearance||0)*scale[0],geometry.center[1]);
 const handles=rows.map((r,i)=>`<line class="sail-batten${i===selected?' selected':''}" x1="${r[0][0]}" y1="${r[0][1]}" x2="${r[1][0]}" y2="${r[1][1]}"/>`+
  r.map(([x,y],edge)=>`<circle cx="${x}" cy="${y}" r="${i===selected?6:4.5}" class="sail-handle${i===selected?' selected':''}" data-sail-row="${i}" data-sail-edge="${edge?'leech':'luff'}"/>`).join('')).join('');
 return grid+strips+edges+handles+`<g class="sail-centroid" transform="translate(${center})"><circle r="8"/><path d="M-12 0H12M0-12V12"/><title>布面重心</title></g>`;
}

function sailRelief(geometry,selected){
 const transform=([x,y,z])=>[.92*x+.7*z,-y+.28*z-.12*x];
 const grid=geometry.battens.map(row=>row.map(transform)),flat=grid.flat();
 const lo=[0,1].map(i=>Math.min(...flat.map(p=>p[i]))),hi=[0,1].map(i=>Math.max(...flat.map(p=>p[i])));
 const k=Math.min(236/Math.max(.01,hi[0]-lo[0]),160/Math.max(.01,hi[1]-lo[1]));
 const scaled=grid.map(row=>row.map(p=>p.map((v,i)=>(v-(lo[i]+hi[i])/2)*k+[148,100][i])));
 return scaled.slice(1).map((row,i)=>`<polygon class="sail-fabric tone-${i%3}" points="${points([...scaled[i],...row.slice().reverse()])}"/>`).join('')+
  scaled.map((row,i)=>`<polyline class="sail-batten${i===selected?' selected':''}" points="${points(row)}"/>`).join('');
}

function sailProfile(geometry,row){
 const profile=geometry.battens[row].map(([x,,z])=>[x,z]);
 const min=Math.min(...profile.map(p=>p[0])),max=Math.max(...profile.map(p=>p[0]));
 const k=225/Math.max(.02,max-min),cx=(min+max)/2,cz=(profile[0][1]+profile.at(-1)[1])/2;
 const range=Math.max(...profile.map(p=>Math.abs(p[1]-cz))),zScale=Math.min(k,34/Math.max(.01,range));
 const shape=profile.map(([x,z])=>[148+(x-cx)*k,48-zScale*(z-cz)]);
 const [start,end]=[shape[0],shape.at(-1)];
 return `<line class="sail-chord" x1="${start[0]}" y1="${start[1]}" x2="${end[0]}" y2="${end[1]}"/><polyline class="sail-batten selected" points="${points(shape)}"/>`;
}

export function installSailEditor(api){
 const desk=document.createElement('dialog');
 desk.id='sail-desk';desk.setAttribute('aria-labelledby','sail-title');
 desk.innerHTML=`
  <header class="sail-heading"><div><p>海丝造船坊 ／ SAIL LOFT</p><h2 id="sail-title">帆作台</h2><small id="sail-part-name"></small></div>
   <div id="sail-metrics" class="sail-metrics"></div><button id="sail-close" aria-label="关闭帆作台">×</button></header>
  <div class="sail-workspace">
   <section class="sail-card"><header><span>01</span><h3>帆面放样</h3><small>拖动前缘或后缘金点</small></header>
    <svg id="sail-pattern" viewBox="0 0 560 355" aria-label="可拖动的帆面放样图"></svg></section>
   <section class="sail-card sail-section-card"><header><span>02</span><h3>立体预览</h3><small>高亮当前帆骨</small></header>
    <svg id="sail-relief" viewBox="0 0 296 194" aria-label="帆布立体预览"></svg>
    <header><span>03</span><h3>帆骨剖面</h3><small>实线为弧面</small></header>
    <svg id="sail-profile" viewBox="0 0 296 95" aria-label="帆骨弧深与扭角"></svg></section>
  </div>
  <div class="sail-fields"><label>帆骨<select id="sail-row" aria-label="选择帆骨"></select></label>
   ${labels.map(([key,label])=>`<label>${label}<input id="sail-${key}" aria-label="${label}" type="number" step="${key==='twist'||key==='camber'?1:.05}"></label>`).join('')}
  </div>
  <footer class="sail-actions"><div><button id="sail-insert">＋ 插入帆骨</button><button id="sail-remove">－ 删除帆骨</button>
   <button id="sail-undo" aria-label="撤销帆型">↶</button><button id="sail-redo" aria-label="重做帆型">↷</button></div>
   <span id="sail-note" aria-live="polite">帆脚前角是转轴。每道帆骨可设置独立的弧深和扭角。</span>
   <button id="sail-apply">应用帆型</button></footer>`;
 document.body.append(desk);
 const find=id=>desk.querySelector('#sail-'+id),drawing=find('pattern');
 let p,draft,selected,history,frame,drag,pendingFrame=0;

 function open(part){
  if(api.trial()||desk.open)return;
  p=part;draft=copy(p.rig||defaultSail());history=new History(draft);selected=1;
  find('part-name').textContent=p.name;
  desk.showModal();api.world.draftViewOpen=true;render();
 }

 function render(controls=true){
  const {rows}=draft,scale=p.scale;
  selected=clamp(selected,0,rows.length-1);
  frame=drag?.frame||sailFrame(draft,scale);
  const g=sailGeometry(draft,scale);
  drawing.innerHTML=sailPattern(draft,scale,frame,selected,g);
  find('relief').innerHTML=sailRelief(g,selected);
  find('profile').innerHTML=sailProfile(g,selected);
  find('metrics').innerHTML=[[f(g.planArea)+' m²','受风面积'],[f(g.area)+' m²','布面面积'],[f(g.center[1])+' m','布面重心高']]
   .map(([value,label])=>`<div><b>${value}</b><small>${label}</small></div>`).join('');
  if(!controls)return;
  const row=rows[selected];
  find('row').replaceChildren(...rows.map((v,i)=>new Option(i===0?'帆脚':i===rows.length-1?'帆顶':`第 ${i+1} 道`,i)));
  find('row').value=selected;
  for(const [key] of labels){
   const input=find(key);
   input.value=f(row[key]*(key==='y'?scale[1]:key==='luff'||key==='leech'?scale[0]:key==='camber'?100:1));
   input.disabled=selected===0&&(key==='y'||key==='luff');
  }
  find('insert').disabled=rows.length>=MAX_SAIL_ROWS;
  find('remove').disabled=rows.length<=2||selected===0;
  find('undo').disabled=!history.past.length;find('redo').disabled=!history.future.length;
 }

 function update(key,value){
  if(!Number.isFinite(value))return;
  const rows=draft.rows,row=rows[selected];
  const limits={y:[(rows[selected-1]?.y??-.12)+.12,(rows[selected+1]?.y??20.12)-.12],
   luff:[-6,Math.min(12,row.leech-.08)],leech:[row.luff+.08,22],camber:[0,.24],twist:[-35,35]};
  if(selected===0&&(key==='y'||key==='luff'))return;
  row[key]=clamp(Math.round(value*1000)/1000,...limits[key]);
 }
 function record(){history.commit(draft);render();}
 function point(event,view){
  const local=new DOMPoint(event.clientX,event.clientY).matrixTransform(drawing.getScreenCTM().inverse());
  return view.toLocal(local.x,local.y);
 }
 drawing.addEventListener('pointerdown',event=>{
  const handle=event.target.closest('[data-sail-row]');
  if(!handle||event.button!==0||drag)return;
  selected=Number(handle.dataset.sailRow);const edge=handle.dataset.sailEdge;
  const origin=point(event,frame),row=draft.rows[selected];
  drag={id:event.pointerId,frame,edge,shift:[row[edge]-origin[0],row.y-origin[1]],before:copy(draft)};
  drawing.setPointerCapture(event.pointerId);event.preventDefault();render(false);
 });
 drawing.addEventListener('pointermove',event=>{
  if(event.pointerId!==drag?.id)return;
  const [x,y]=point(event,drag.frame).map((v,i)=>v+drag.shift[i]);
  update(drag.edge,x);update('y',y);
  if(!pendingFrame)pendingFrame=requestAnimationFrame(()=>{pendingFrame=0;if(drag)render(false);});
 });
 const finish=event=>{
  if(event.pointerId!==drag?.id)return;
  if(event.type==='pointercancel')draft=drag.before;
  drag=null;record();
 };
 for(const event of ['pointerup','pointercancel','lostpointercapture'])drawing.addEventListener(event,finish);
 desk.addEventListener('close',()=>{api.world.draftViewOpen=false;drag=null;});
 find('close').onclick=()=>desk.close();
 find('row').onchange=event=>{selected=Number(event.target.value);render();};
 for(const [key] of labels){
  const input=find(key);
  input.oninput=()=>{
   const units=key==='y'?p.scale[1]:key==='luff'||key==='leech'?p.scale[0]:key==='camber'?100:1;
   update(key,input.valueAsNumber/units);render(false);
  };
  input.onchange=record;
 }
 find('insert').onclick=()=>{
  const index=Math.min(selected,draft.rows.length-2),a=draft.rows[index],b=draft.rows[index+1];
  if(b.y-a.y<.24-1e-8){find('note').textContent='当前两道帆骨间距不足，先拉开再插入。';return;}
  draft.rows.splice(index+1,0,interpolateSailRow(a,b,.5));selected=index+1;record();
 };
 find('remove').onclick=()=>{draft.rows.splice(selected--,1);record();};
 find('undo').onclick=()=>{draft=history.undo()||draft;render();};
 find('redo').onclick=()=>{draft=history.redo()||draft;render();};
 find('apply').onclick=()=>{
  try{validateSail(draft);}catch(error){find('note').textContent=error.message;return;}
  p.rig=copy(draft);desk.close();api.refresh();api.notice('帆型已应用。海试时可单独调整这面帆的帆角。');
 };

 const panel=document.querySelector('#inspector-content');
 function inspect(){
  if(api.trial()||panel.querySelector('#sail-inspector'))return;
  const part=api.design().parts.find(item=>item.id===api.selection()?.id&&item.type==='sail');
  if(!part)return;
  const section=document.createElement('section');section.className='inspect-section';section.id='sail-inspector';
  const description=part.rig?`${part.rig.rows.length} 道帆骨 · ${f(sailGeometry(part.rig,part.scale).planArea)} m² · 海试独立调帆`:'可从硬帆轮廓开始，拖动各段帆骨，改变实际受风面积与受力位置。';
  section.innerHTML=`<h3>帆装 <small>帆型与受力</small></h3><p class="inspector-note">${description}</p><button id="open-sail" class="primary-small">打开帆作台 ↗</button>`;
  panel.insertBefore(section,panel.querySelector('.inspect-section'));section.querySelector('button').onclick=()=>open(part);
 }
 new MutationObserver(inspect).observe(panel,{childList:true});inspect();
}
