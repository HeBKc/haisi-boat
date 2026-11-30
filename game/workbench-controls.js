const $=selector=>document.querySelector(selector);

export function installWorkbenchControls({world,design,selectedParts,focus,cancelPlacement}){
  const placement=$('#build-placement');
  const repeat=$('#repeat-placement');
  const confirm=$('#confirm-placement');
  const placementStatus=$('#build-placement-status');
  const touch=matchMedia('(any-pointer: coarse)');
  repeat.onclick=()=>repeat.setAttribute('aria-pressed',String(!repeatPlacement()));
  confirm.onclick=()=>world.commitPlacement();
  $('#cancel-build-placement').onclick=cancelPlacement;
  function repeatPlacement(){return repeat.getAttribute('aria-pressed')==='true';}
  function placementStarted(name,repeating){
    $('#build-placement-title').textContent='放置 '+name;
    repeat.setAttribute('aria-pressed',String(repeating));
    confirm.hidden=!touch.matches;
    confirm.disabled=true;
    placementStatus.textContent=touch.matches?'点选落点查看预览':'点击场景放置 · Shift 连续放置';
    placement.hidden=false;
    syncSelection();
  }
  function placementPreview(valid){
    confirm.hidden=false;
    confirm.disabled=!valid;
    placementStatus.textContent=valid?'可重选落点，或确认放置':'此处没有落点，请点选船体或施工平面';
  }
  function placementCanceled(){
    placement.hidden=true;
    repeat.setAttribute('aria-pressed','false');
    syncSelection();
  }

  const search=$('#part-search'),tree=$('#part-tree'),searchStatus=$('#part-search-status');
  function filterTree(){
    const query=search.value.trim().toLocaleLowerCase();
    let matches=0;
    for(const row of tree.children){
      const label=row.querySelector('.part-tree-name')?.textContent??row.textContent;
      row.hidden=!!query&&!label.toLocaleLowerCase().includes(query);
      if(!row.hidden)matches++;
    }
    searchStatus.hidden=!query;
    if(query)searchStatus.textContent=matches?'找到 '+matches+' 项':'未找到构件';
  }
  search.addEventListener('input',filterTree);
  search.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&search.value){
      event.preventDefault();event.stopPropagation();search.value='';filterTree();
    }
  });
  new MutationObserver(filterTree).observe(tree,{childList:true});
  filterTree();

  const selection=document.createElement('section');
  selection.className='workbench-selection';
  selection.hidden=true;
  selection.setAttribute('aria-label','选中构件的快捷操作');
  selection.innerHTML=`
    <div class="selection-actions">
      <b class="selection-name"></b>
      <button type="button" data-selection="single" title="单独选中当前主件">单件</button>
      <button type="button" data-selection="focus" title="聚焦所选 (F)">聚焦</button>
      <button type="button" data-selection="nudge" aria-controls="selection-nudge" aria-expanded="false">微调</button>
      <button type="button" data-selection="dock">对接</button>
      <button type="button" data-selection="copy">复制</button>
    </div>
    <div id="selection-nudge" class="selection-nudge" hidden>
      <div class="nudge-options">
        <label>变换 <select id="nudge-mode" aria-label="微调方式"><option value="move">平移</option><option value="turn">旋转</option></select></label>
        <label>步长 <select id="nudge-step" aria-label="每次微调的距离"></select></label>
      </div>
      <div class="nudge-axes">${[['X','艏艉'],['Y','高度'],['Z','左右舷']].map(([axis,label],i)=>`
        <div><span>${axis} · ${label}</span>
          <button type="button" data-axis-step="${i}" data-direction="-1" aria-label="${axis} 负向微调">−</button>
          <button type="button" data-axis-step="${i}" data-direction="1" aria-label="${axis} 正向微调">+</button>
        </div>`).join('')}</div>
    </div>`;
  document.body.append(selection);
  const nudge=$('#selection-nudge'),mode=$('#nudge-mode'),step=$('#nudge-step');
  const nudgeToggle=selection.querySelector('[data-selection=nudge]');
  const single=selection.querySelector('[data-selection=single]');
  const selectedName=selection.querySelector('.selection-name');
  const placementHint=$('#placement-hint');
  const steps={move:.05,turn:5};
  let selectedKey='';
  function setStepChoices(){
    const rotation=mode.value==='turn';
    const unit=rotation?'°':' m';
    step.replaceChildren(...(rotation?[1,5,15,45,90]:[.01,.05,.1,.25,1]).map(value=>new Option(value+unit,value)));
    step.value=steps[mode.value];
    step.setAttribute('aria-label',rotation?'每次微调的角度':'每次微调的距离');
  }
  mode.onchange=setStepChoices;
  step.onchange=()=>{steps[mode.value]=Number(step.value);};
  setStepChoices();
  function setNudge(open){
    nudge.hidden=!open;
    nudgeToggle.setAttribute('aria-expanded',String(open));
  }
  function closeNudge(){
    if(nudge.hidden)return false;
    setNudge(false);return true;
  }
  const actions={
    focus,nudge:()=>setNudge(nudge.hidden&&!world.timberPart),
    single:()=>$('#edit-primary-alone')?.click(),
    dock:()=>$('#dock-tool').click(),copy:()=>$('#duplicate-assembly')?.click()
  };
  selection.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if(!button)return;
    if(button.dataset.selection){
      document.dispatchEvent(new Event('haisi-close-panels'));
      actions[button.dataset.selection]();
      return;
    }
    world.stepSelection(Number(button.dataset.axisStep),Number(button.dataset.direction)*Number(step.value),mode.value==='turn');
  });
  function syncSelection(){
    const ids=selectedParts();
    const key=ids.join('|');
    const visible=!!ids.length&&!world.trial&&!world.placeType&&placementHint.hidden;
    if(!visible||key!==selectedKey)closeNudge();
    selection.hidden=!visible;
    selectedKey=key;
    if(!visible)return;
    selectedName.textContent=ids.length>1?ids.length+' 件已选':design().parts.find(p=>p.id===ids[0]).name;
    single.hidden=ids.length<2;
    nudgeToggle.disabled=!!world.timberPart;
    if(nudgeToggle.disabled)closeNudge();
  }
  new MutationObserver(syncSelection).observe(placementHint,{attributes:true,attributeFilter:['hidden']});
  new MutationObserver(syncSelection).observe(document.body,{attributes:true,attributeFilter:['class']});
  world.events.timberEditChanged=syncSelection;
  syncSelection();
  return {placementStarted,placementPreview,placementCanceled,repeatPlacement,syncSelection,closeNudge,filterTree};
}
