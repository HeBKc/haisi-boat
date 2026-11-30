import {currentModule,modules} from './module-catalog.js';
try{
 const id=currentModule(location);
 if(modules.some(item=>item.id===id)){
  const recent=JSON.parse(localStorage.getItem('haisi-recent-modules')||'[]');
  localStorage.setItem('haisi-recent-modules',JSON.stringify([id,...(Array.isArray(recent)?recent:[]).filter(item=>item!==id)].slice(0,6)));
 }
}catch{}
