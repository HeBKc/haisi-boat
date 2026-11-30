import {modules,moduleGroups} from './module-catalog.js';
import {lessonProgress} from './lesson-progress.js';
const $=s=>document.querySelector(s);
let group='all';
function render(){
 const progress=new Set(lessonProgress());
 const query=$('#module-search').value.trim().toLowerCase();
 const visible=modules.filter(item=>(group==='all'||item.group===group)&&[item.title,item.summary,item.start].join(' ').toLowerCase().includes(query));
 const root=$('#module-list');root.replaceChildren();
 for(const [id,label] of moduleGroups){
  const entries=visible.filter(item=>item.group===id);
  if(!entries.length)continue;
  const section=document.createElement('section');section.className='module-group';
  const heading=document.createElement('h3');heading.textContent=label;section.append(heading);
  const grid=document.createElement('div');grid.className='module-grid';
  for(const item of entries){
   const a=document.createElement('a');a.href=item.href;a.className='module-card';a.dataset.module=item.id;
   const title=document.createElement('h4');title.textContent=item.title+(progress.has(item.id)?' · 已完成':'');
   const description=document.createElement('p');description.textContent=item.summary;
   const hint=document.createElement('small');hint.textContent=item.start;
   a.append(title,description,hint);grid.append(a);
  }
  section.append(grid);root.append(section);
 }
 $('#module-status').textContent=visible.length?'显示 '+visible.length+' 项学习内容':'没有找到相符内容，可以换个关键词。';
 for(const button of $('#module-filters').children)button.setAttribute('aria-pressed',String(button.dataset.group===group));
}
for(const [id,label] of [['all','全部'],...moduleGroups]){
 const button=document.createElement('button');button.textContent=label;button.dataset.group=id;
 button.onclick=()=>{group=id;render();};$('#module-filters').append(button);
}
$('#module-search').oninput=render;
function renderRecent(){
 $('#recent-list').replaceChildren();
 try{
 const recent=JSON.parse(localStorage.getItem('haisi-recent-modules')||'[]');
 for(const id of (Array.isArray(recent)?recent:[]).slice(0,4)){
  const item=modules.find(item=>item.id===id);if(!item)continue;
  const a=document.createElement('a');a.href=item.href;a.textContent=item.title;$('#recent-list').append(a);
 }
 }catch{}
 $('.recent').hidden=!$('#recent-list').children.length;
}
function refresh(){render();renderRecent();}
window.addEventListener('pageshow',refresh);
window.addEventListener('storage',event=>{if(['haisi-recent-modules','haisi-lessons-v1'].includes(event.key))refresh();});
refresh();
