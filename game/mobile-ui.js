// Responsive shell. Existing editor controls keep their handlers and design data.
const $=s=>document.querySelector(s);
export function installMobileUI({world,trial,notice}){
 const body=document.body,media=matchMedia('(max-width: 700px), (max-width: 1100px) and (pointer: coarse), (max-width: 1000px) and (max-height: 500px)');
 let panel='',mobile=false,immersive=false,lastSea=false;
 const make=(tag,cls,html)=>{const el=document.createElement(tag);el.className=cls;el.innerHTML=html;return el;};
 const topbar=$('.topbar');
 const fullscreen=make('button','fullscreen-button','<span aria-hidden="true">⛶</span>');fullscreen.id='fullscreen';
 const density=make('button','mobile-only mobile-density','<span aria-hidden="true">紧凑</span>');density.id='mobile-density';density.setAttribute('aria-label','紧凑控件');
 const menu=make('button','mobile-only mobile-project-toggle','<span aria-hidden="true">☰</span>');menu.id='mobile-project-toggle';menu.setAttribute('aria-label','蓝图与项目菜单');menu.setAttribute('aria-controls','project-actions');topbar.append(density,fullscreen,menu);$('.project-actions').id='project-actions';
 const project=make('label','mobile-only mobile-project-name','蓝图名称<input id="mobile-design-name" aria-label="手机蓝图名称" maxlength="40">');$('.project-actions').prepend(project);$('#mobile-design-name').oninput=e=>{const source=$('#design-name');source.value=e.target.value;source.dispatchEvent(new Event('input',{bubbles:true}));};
 const about=make('button','mobile-only mobile-about','ⓘ <span>模型与计算说明</span>');$('.project-actions').append(about);about.onclick=()=>$('#settings-open').click();
 const rail=make('nav','mobile-only mobile-rail','<button data-mobile-panel="library" aria-controls="left-panel"><b aria-hidden="true">▤</b><span id="mobile-library-label">部件</span></button><button data-mobile-panel="inspector" aria-controls="inspector"><b aria-hidden="true">☷</b><span>参数</span></button><button data-mobile-panel="view" aria-controls="view-tools"><b aria-hidden="true">◉</b><span>视角</span></button>');rail.id='mobile-panels';rail.setAttribute('aria-label','船坞面板');body.append(rail);const check=make('button','mobile-check','<b aria-hidden="true">✓</b><span>检查</span>');check.id='mobile-preflight';check.setAttribute('aria-label','检查板缝与内部空间');rail.append(check);check.onclick=()=>$('#preflight-check').click();$('.view-tools').id='view-tools';
 const panels=make('button','mobile-only mobile-panels-toggle','<span>▤ 面板</span>');panels.id='mobile-panels-toggle';panels.setAttribute('aria-controls',rail.id);topbar.prepend(panels);
 const libraryHeading=make('div','mobile-only mobile-sheet-heading','<span id="mobile-sheet-title">部件与设计结构</span><button aria-label="收起部件面板">⌄</button>');$('#left-panel').prepend(libraryHeading);
 const inspectorClose=make('button','mobile-only mobile-close','⌄');inspectorClose.setAttribute('aria-label','收起参数面板');$('.inspector-heading').append(inspectorClose);
 const editor=$('#editor-tools');
 const extra=make('div','editor-more','');extra.id='mobile-extra-tools';extra.append(...editor.children);editor.append(extra);
 $('#undo').setAttribute('aria-label','撤销');$('#redo').setAttribute('aria-label','重做');
 const more=make('button','mobile-only mobile-more-tools','<span aria-hidden="true">✥</span> 编辑');more.id='mobile-more-tools';more.setAttribute('aria-label','建造工具');more.setAttribute('aria-controls',extra.id);editor.append(more);
 const seaExtra=make('div','mobile-trial-extra','');seaExtra.id='mobile-sea-extra';for(const el of [...$('#trial-actions').children])if(!['return-dock','pause-trial'].includes(el.id))seaExtra.append(el);$('#trial-actions').append(seaExtra);
 const seaMore=make('button','mobile-only mobile-sea-more','⋯ 工具');seaMore.id='mobile-sea-more';seaMore.setAttribute('aria-controls','mobile-sea-extra');$('#trial-actions').append(seaMore);
 const helm=make('section','mobile-only mobile-helm','<button id="mobile-helm-toggle" aria-expanded="false" aria-controls="mobile-helm-inputs">操舵 <span aria-hidden="true">⌃</span></button><div id="mobile-helm-inputs"><label>帆力 <output id="mobile-throttle-value">0%</output><input id="mobile-throttle" aria-label="手机帆力与油门" type="range" min="0" max="1" step=".01" value="0"></label><label>舵角 <output id="mobile-rudder-value">0°</output><input id="mobile-rudder" aria-label="手机舵角" type="range" min="-1" max="1" step=".01" value="0"></label><button id="mobile-rudder-center">舵回正</button></div>');body.append(helm);
 const targets={library:$('#left-panel'),inspector:$('#inspector'),view:$('.view-tools'),project:$('.project-actions'),tools:extra,sea:seaExtra,helm:$('#mobile-helm-inputs')};
 let compact=false;
 try{compact=localStorage.getItem('haisi-mobile-density')==='compact';}catch{}
 function syncDensity(){body.dataset.mobileDensity=compact?'compact':'standard';density.setAttribute('aria-pressed',String(compact));density.title=compact?'切换到标准控件':'切换到紧凑控件';}
 syncDensity();
 density.onclick=()=>{compact=!compact;syncDensity();close();try{localStorage.setItem('haisi-mobile-density',body.dataset.mobileDensity);}catch{}};
 function close(){panel='';render();}
 function toggle(value){panel=panel===value?'':value;if(panel==='project'){$('#mobile-design-name').value=$('#design-name').value;$('#mobile-design-name').disabled=$('#design-name').disabled;}render();}
 const panelButtons={project:menu,tools:more,sea:seaMore,helm:$('#mobile-helm-toggle'),panels};
 for(const button of rail.querySelectorAll('[data-mobile-panel]'))panelButtons[button.dataset.mobilePanel]=button;
 function render(){
  body.dataset.mobilePanel=mobile?panel:'';
  for(const [key,button] of Object.entries(panelButtons))button.setAttribute('aria-expanded',String(panel===key));
  for(const [key,node] of Object.entries(targets))node.inert=mobile&&panel!==key;
  rail.inert=mobile&&(compact||immersive)&&panel!=='panels';
  panelButtons.helm.querySelector('span').textContent=panel==='helm'?'⌄':'⌃';
 }
 document.addEventListener('haisi-close-panels',close);document.addEventListener('haisi-open-panel',e=>{if(mobile&&Object.hasOwn(targets,e.detail)){panel=e.detail;render();}});
 for(const [key,button] of Object.entries(panelButtons))button.onclick=()=>toggle(key);
 libraryHeading.querySelector('button').onclick=close;inspectorClose.onclick=close;
 $('#part-palette').addEventListener('click',e=>{if(mobile&&e.target.closest('.part-card'))close();});
 $('#part-tree').addEventListener('click',e=>{if(mobile&&e.target.closest('[data-entity]')){panel='inspector';render();}});$('#select-hull').addEventListener('click',()=>{if(mobile){panel='inspector';render();}});
 $('.project-actions').addEventListener('click',e=>{if(mobile&&e.target.closest('button'))close();});
 $('.view-tools').addEventListener('click',e=>{if(mobile&&e.target.closest('[data-camera],#focus'))close();});
 extra.addEventListener('click',e=>{if(mobile&&e.target.closest('button'))close();});seaExtra.addEventListener('click',e=>{if(mobile&&e.target.closest('button'))close();});
 document.addEventListener('pointerdown',e=>{if(mobile&&panel&&e.target===world.renderer.domElement){close();e.stopPropagation();e.preventDefault();}},true);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel){close();}});
 const folded=new Map();
 function prepareSections(){for(const heading of $('#inspector-content').querySelectorAll('.inspect-section h3')){const key=heading.firstChild?.textContent?.trim()||heading.textContent;const sync=()=>{const collapsed=folded.get(key)===true;heading.setAttribute('aria-expanded',String(!collapsed));for(let el=heading.nextElementSibling;el&&el.tagName!=='H3';el=el.nextElementSibling)el.classList.toggle('mobile-fold-hidden',collapsed);};if(!heading.dataset.mobileFold){heading.dataset.mobileFold='true';heading.tabIndex=mobile?0:-1;if(mobile)heading.setAttribute('role','button');const fold=()=>{if(!mobile)return;folded.set(key,!folded.get(key));sync();};heading.addEventListener('click',fold);heading.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();fold();}});}sync();}}
 new MutationObserver(prepareSections).observe($('#inspector-content'),{childList:true,subtree:true});prepareSections();
 const setSource=(source,value)=>{const input=$('#'+source);if(input){input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}));}};
 const sheet=make('label','mobile-sheet','帆角 <output id="mobile-sheet-value">—</output><input id="mobile-sheet-angle" aria-label="手机调帆角度" type="range" min="-85" max="85" step="1">');
 sheet.hidden=true;$('#mobile-rudder-center').before(sheet);
 const sheetInput=$('#mobile-sheet-angle'),sheetOutput=$('#mobile-sheet-value');
 sheetInput.oninput=e=>setSource('sheet-angle',e.target.value);
 function syncSheet(){
  const source=$('#sheet-angle');sheet.hidden=!source||!trial();
  if(sheet.hidden)return;
  if(document.activeElement!==sheetInput)sheetInput.value=source.value;
  sheetOutput.textContent=$('#sheet-angle-value').textContent;
 }
 $('#mobile-throttle').oninput=e=>setSource('throttle',e.target.value);$('#mobile-rudder').oninput=e=>setSource('rudder',e.target.value);$('#mobile-rudder-center').onclick=()=>setSource('rudder',0);
 function updateMode(){const sea=body.classList.contains('sea-mode');if(sea!==lastSea){lastSea=sea;close();$('#mobile-library-label').textContent=sea?'海况':'部件';$('#mobile-sheet-title').textContent=sea?'航行与海况设置':'部件与设计结构';}const t=trial();if(t){for(const [id,value] of [['throttle',t.throttle],['rudder',t.rudder]]){const input=$('#mobile-'+id);if(document.activeElement!==input)input.value=value;}$('#mobile-throttle-value').textContent=Math.round(t.throttle*100)+'%';$('#mobile-rudder-value').textContent=Math.round(t.rudder*31.5)+'°';}}
 new MutationObserver(updateMode).observe(body,{attributes:true,attributeFilter:['class']});
 let uiTime=0;const frame=world.events.frame;world.events.frame=dt=>{frame?.(dt);uiTime+=dt;if(mobile&&trial()&&uiTime>.1){uiTime=0;updateMode();syncSheet();}};
 let lastPortrait=innerHeight>innerWidth;
 function resize(){mobile=media.matches;body.classList.toggle('mobile-layout',mobile);panel='';render();for(const h of document.querySelectorAll('[data-mobile-fold]')){h.tabIndex=mobile?0:-1;if(mobile)h.setAttribute('role','button');else h.removeAttribute('role');}world.setQuality(world.qualitySettings,mobile);world.gizmo.setSize(mobile?1:.82);world.resize();world.cameraView(world.view||'perspective');}
 media.addEventListener('change',resize);resize();
 window.addEventListener('resize',()=>{const portrait=innerHeight>innerWidth;if(mobile&&lastPortrait!==portrait){lastPortrait=portrait;world.resize();world.cameraView(world.view||'perspective');}});
 const fullElement=()=>document.fullscreenElement||document.webkitFullscreenElement;
 function fullChanged(){
  const full=!!fullElement();
  if(full)immersive=false;
  body.classList.toggle('immersive-mode',immersive);
  fullscreen.firstElementChild.textContent=full||immersive?'↙':'⛶';
  fullscreen.title=full?'退出全屏':immersive?'退出沉浸模式':'进入全屏';
  fullscreen.setAttribute('aria-label',fullscreen.title);
  fullscreen.setAttribute('aria-pressed',String(full||immersive));
  render();requestAnimationFrame(()=>world.resize());
 }
 function enterImmersive(){immersive=true;fullChanged();notice('当前浏览器限制系统全屏，已切换到沉浸布局。');}
 fullscreen.onclick=async()=>{
  close();
  if(fullElement()){
   try{await (document.exitFullscreen||document.webkitExitFullscreen).call(document);}catch{notice('请用浏览器的全屏退出操作。');}
  }else if(immersive){immersive=false;}
  else{
   const root=document.documentElement;
   const request=root.requestFullscreen||root.webkitRequestFullscreen;
   if(!request){enterImmersive();return;}
   try{await request.call(root);}catch{enterImmersive();return;}
  }
  fullChanged();
 };
 document.addEventListener('fullscreenchange',fullChanged);document.addEventListener('webkitfullscreenchange',fullChanged);
 window.visualViewport?.addEventListener('resize',()=>world.resize());fullChanged();
 return {close};
}
