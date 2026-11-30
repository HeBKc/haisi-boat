import {maxWindSpeed,significantWaveHeight} from './spectral-ocean.js';

export const trialDepths=[[8,'浅水试验区 · 8 m'],[30,'近岸试验区 · 30 m'],[100,'港外试验区 · 100 m'],[300,'深水试验区 · 300 m'],[1000,'大洋试验区 · 1,000 m']];
const options=(values,current)=>values.map(([value,label])=>`<option value="${value}" ${value===current?'selected':''}>${label}</option>`).join('');

export function paintWaveControl(input,output,note,environment){
  if(!input)return;
  const fft=environment.oceanModel==='spectrum';
  input.disabled=fft;
  input.setAttribute('aria-describedby',note.id);
  output.textContent=fft?'自动':Number(environment.wave).toFixed(2);
  note.textContent=fft?`FFT 自动海况 · 预计有效波高 Hs ${significantWaveHeight(environment).toFixed(2)} m。风速决定能量，风向决定传播方向；手动浪幅不参与计算。`:'常规模式：手动设置相对平均海面的浪幅。';
}

export function showTrialSetup({modal,settings,environment,onLaunch}){
  modal(`<p class="entity-eyebrow">FREE SEA TRIAL</p><h2>选择下水水域与海况</h2>
  <form id="trial-setup" class="trial-setup">
   <label class="field">水深位置<select id="launch-depth" name="seaDepth">${options(trialDepths,settings.seaDepth)}</select></label>
   <p class="inspector-note">所选水深用于海底碰撞与海浪计算，本次海试保持固定。水域为教学试验预设，岸线景观不代表实测航道。</p>
   <label class="field">海浪模型<select name="oceanModel" id="launch-model">${options([['classic','常规 · 手动浪幅'],['spectrum','JONSWAP · FFT · 风驱动']],settings.oceanModel)}</select></label>
   <label class="field">风速 m/s <output id="launch-wind-value">${environment.wind}</output></label>
   <input id="launch-wind" name="wind" aria-label="启航风速" type="range" min="0" max="${maxWindSpeed}" step=".5" value="${environment.wind}">
   <label class="field">风向 ° <output id="launch-angle-value">${environment.windAngle}</output></label>
   <input id="launch-angle" name="windAngle" aria-label="启航风向" type="range" min="0" max="360" step="5" value="${environment.windAngle}">
   <div id="launch-fft"><label class="field">沿风向风区长度<select name="seaFetch" id="launch-fetch">${options([[3000,'3 km'],[12000,'12 km'],[50000,'50 km'],[120000,'120 km']],settings.seaFetch)}</select></label></div>
   <label class="field">手动浪幅 m <output id="launch-wave-value"></output></label>
   <input id="launch-wave" name="wave" aria-label="启航浪幅" type="range" min="0" max="1.8" step=".05" value="${environment.wave}">
   <p id="launch-wave-note" class="inspector-note" aria-live="polite"></p>
   <p class="inspector-note">风速可达 60 m/s（216 km/h）。高风速海况可能导致倾覆或结构破坏。有效波高为统计量，个别海浪会更高。</p>
   <div class="secondary-row"><button type="button" class="mini-button" id="cancel-launch">继续建造</button><button type="submit" class="primary-small" id="confirm-launch">确认启航 →</button></div>
  </form>`);
  const form=document.getElementById('trial-setup');
  const read=()=>Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,key==='oceanModel'?value:Number(value)]));
  // Disabled range controls are absent from FormData; retain the manual setting.
  const readEnvironment=()=>({...environment,...settings,...read(),wave:Number(form.elements.wave.value)});
  const paint=()=>{
    const env=readEnvironment();
    document.getElementById('launch-wind-value').textContent=env.wind;
    document.getElementById('launch-angle-value').textContent=env.windAngle;
    document.getElementById('launch-fft').hidden=env.oceanModel!=='spectrum';
    paintWaveControl(form.elements.wave,document.getElementById('launch-wave-value'),document.getElementById('launch-wave-note'),env);
  };
  form.oninput=paint;form.onchange=paint;paint();
  document.getElementById('cancel-launch').onclick=()=>form.closest('dialog').close();
  form.onsubmit=event=>{
    event.preventDefault();
    const next=readEnvironment();form.closest('dialog').close();
    onLaunch({seaDepth:next.seaDepth,oceanModel:next.oceanModel,seaFetch:next.seaFetch},
      {wind:next.wind,windAngle:next.windAngle,wave:next.wave});
  };
}
