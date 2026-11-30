const $=id=>document.getElementById(id);
const signed=n=>`${n>0?'+':''}${n.toFixed(2)} kN`;

export function installTrimControls(panel,trial){
 if(!trial.rigs.size)return;
 const controls=document.createElement('section');controls.id='trim-panel';controls.className='trial-environment';
 controls.innerHTML=`
  <h3 class="side-title">调帆与相对风</h3>
  <label class="field">调帆对象<select id="trim-target" aria-label="调帆对象"></select></label>
  <label class="field" for="sheet-angle">帆角 <output id="sheet-angle-value">—</output></label>
  <input id="sheet-angle" aria-label="调帆角度" type="range" min="-85" max="85" step="1">
  <div class="sail-force-display">
   <svg viewBox="0 0 94 82" aria-label="相对风和帆力的俯视方向">
    <defs><marker id="sail-arrow-wind" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#89c0c4"/></marker>
     <marker id="sail-arrow-load" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#e8b978"/></marker></defs>
    <circle cx="47" cy="43" r="33" fill="none" stroke="#9fb6ac3f"/><path d="M47 14Q60 32 56 62Q47 69 38 62Q34 32 47 14Z" fill="#466257" stroke="#91a995"/>
    <text x="47" y="9" text-anchor="middle" fill="#bed0bf" font-size="8">艏</text>
    <line id="sail-wind-vector" x1="47" y1="43" stroke="#89c0c4" stroke-width="2" marker-end="url(#sail-arrow-wind)"/>
    <line id="sail-load-vector" x1="47" y1="43" stroke="#e8b978" stroke-width="2" marker-end="url(#sail-arrow-load)"/>
   </svg>
   <dl><div><dt>相对风</dt><dd id="sail-wind-speed">—</dd></div><div><dt>沿艏推进</dt><dd id="sail-drive">—</dd></div><div><dt>向右舷侧推</dt><dd id="sail-side">—</dd></div></dl>
  </div>`;
 panel.querySelector('.trial-environment').before(controls);
 const target=$('trim-target'),angle=$('sheet-angle');
 target.add(new Option('所有可调帆','all'));
 for(const [id] of trial.rigs)target.add(new Option(trial.partsById.get(id).name,id));
 target.onchange=()=>{angle.value=selectedRigs(trial)[0].sheet;paintTrimControls(trial);};
 angle.value=selectedRigs(trial)[0].sheet;
 angle.oninput=()=>{trial.setSheet(target.value,angle.valueAsNumber);paintTrimControls(trial);};
 paintTrimControls(trial);
}

function selectedRigs(trial){
 const target=$('trim-target').value;
 return target==='all'?[...trial.rigs.values()]:[trial.rigs.get(target)];
}

export function paintTrimControls(trial){
 if(!trial.rigs.size||!$('trim-target'))return;
 const rigs=selectedRigs(trial),sheet=rigs[0].sheet;
 $('sheet-angle-value').textContent=rigs.some(r=>r.sheet!==sheet)?'各帆独立':`${sheet>0?'+':''}${sheet}°`;
 const loads=rigs.map(r=>r.load).filter(Boolean);
 if(!loads.length)return;
 const drive=loads.reduce((sum,r)=>sum+r.drive,0),side=loads.reduce((sum,r)=>sum+r.side,0);
 const wind=loads.reduce((sum,r)=>sum+r.wind,0)/loads.length;
 $('sail-drive').textContent=signed(drive/1000);$('sail-side').textContent=signed(side/1000);
 $('sail-wind-speed').textContent=`${wind.toFixed(1)} m/s`;
 const flow=[0,1].map(i=>loads.reduce((sum,r)=>sum+r.flow[i],0)/loads.length);
 function arrow(id,forward,right,gain){
  const node=$(id),magnitude=Math.hypot(forward,right);
  node.style.visibility=magnitude>1e-4?'visible':'hidden';
  const length=Math.min(32,magnitude*gain)/Math.max(.0001,magnitude);
  node.setAttribute('x2',47+right*length);node.setAttribute('y2',43-forward*length);
 }
 arrow('sail-wind-vector',...flow,3.6);
 arrow('sail-load-vector',drive,side,.075);
}
