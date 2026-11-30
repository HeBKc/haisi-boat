import { lessons, saveLesson } from './lessons.js';
import { conditions } from '../research/flood-comparison.js';

const $ = selector => document.querySelector(selector);
const button = (action, label) => `<button type="button" data-lesson-action="${action}">${label}</button>`;
const liters = value => Math.round(value).toLocaleString('zh-CN');
const survey='https://museum.wa.gov.au/maritime-archaeology-db/sites/default/files/no._237_china_1997_report.pdf';
const craft='https://ich.unesco.org/en/USL/watertight-bulkhead-technology-of-chinese-junks-00321';
const historicalNotes={
  bulkhead:{text:'后渚港宋船的测绘记载了舱壁、肋骨及铁制连接件。本关的木销接合是练习用工序。',url:survey,label:'考古测绘 · 第 45–46 页'},
  seam:{text:'福建传承工艺记录了船板搭接，以及用苎麻、石灰和桐油填缝。本关以实体补片简化填缝工序。',url:craft,label:'联合国教科文组织 · 工艺资料'},
  flood:{text:'后渚港宋船部分舱壁的近龙骨处记录有流水孔。本关的开闭状态和破口尺寸为对照条件。',url:survey,label:'考古测绘 · 第 45 页'},
  wando:{text:'发掘研究记载莞岛船横梁的矩形梁端，以及中央底板上两处深约 50 毫米的桅槽。本关的贯梁站位和榫眼尺寸为教学估绘。',url:'https://www.shipwreckasia.org/wp-content/uploads/Chapter5.pdf#page=8',label:'莞岛船构造记录'},
};

export function installLessonUI(id, api) {
  const chapter = lessons.find(entry => entry.id === id);
  const next = lessons[lessons.indexOf(chapter) + 1];
  const hud = document.createElement('details');
  hud.className = 'lesson-hud';
  hud.open = true;
  hud.innerHTML = `<summary><span>${chapter.title}</span><small id="lesson-status"></small></summary>
    <div class="lesson-body" id="lesson-body"></div>`;
  document.body.append(hud);
  const body = $('#lesson-body'), status = $('#lesson-status');
  const results = {};
  let step = 0, fitted = [], patches = [], prediction = '', feedback = '', evidence = '', mode = '', lastSecond = -1;
  let wandoSeen = false;
  let wandoOpeningsObserved = false;
  const finishAt = id === 'flood' ? 4 : ['seam','wando'].includes(id) ? 3 : 2;

  function complete() {
    step = finishAt;
    saveLesson(id);
    document.dispatchEvent(new Event('haisi-close-panels'));
    render();
  }

  function advance() {
    step += 1;
    render();
  }

  function showInspector() {
    document.dispatchEvent(new CustomEvent('haisi-open-panel', { detail: 'inspector' }));
    $('#inspector-content').scrollTop = 0;
  }

  function render() {
    const steps = id === 'flood' ? 4 : finishAt;
    status.textContent = step === finishAt ? '已完成' : `${step + 1} / ${steps}`;
    let heading, description, actions = '';
    if (step === finishAt) {
      heading = '任务完成';
      description = evidence;
      actions = next ? `<a href="?lesson=${next.id}">下一关 · ${next.title}</a>` + button('inspector', '查看检查报告') :
        '<a href="./?play=1">去自由船坞</a><a class="lesson-study" href="./research/index.html">查看试验记录</a>';
      if(id==='wando'){
        description += ' 点击「拆除中部贯梁」，用「复查船壳」找出两舷露出的榫眼，再点击「撤销拆梁」并复查。';
        actions = button('wando-focus-beam', '定位中部贯梁') +
          button('inspector', '打开构件检查面板') + button('check', '复查船壳') + actions;
        if(api.hasParts([api.wandoBeam]))actions=button('wando-remove','拆除中部贯梁')+actions;
        if(wandoOpeningsObserved&&!api.hasParts([api.wandoBeam]))actions=button('wando-undo','撤销拆梁')+actions;
      }
    } else if (id === 'bulkhead') {
      [heading, description, actions] = [
        ['按船形制作舱壁', '打开船内放样，选择「水密舱壁」。保留默认位置，观察预览如何贴合船板，再点「制作并木销接合」。', button('fitted', '打开船内放样')],
        ['检查分隔出的空间', '点击检查，数一数舱壁两侧的围合空间。在检查列表中用「定位」查看每一处。', button('check', '检查内部空间')],
      ][step];
    } else if (id === 'seam') {
      [heading, description, actions] = [
        ['下水前检查船底', '这艘练习舟的船底板出现了偏移。用检查工具找出缝隙，并留意检查前后的围合空间。', button('check', '检查漏缝')],
        ['定位漏水接缝', '在检查报告的接缝列表点击「定位」。视角会移向板缝，用橙红色标记显示它的位置。', button('inspector', '打开检查报告')],
        ['填补接缝并复查', '在刚才的接缝条目中点击「填缝」。工具会加上实体补片并胶合，随后自动复查。', button('inspector', '打开填缝工具') + button('check', '重新检查')],
      ][step];
    } else if (id === 'wando') {
      if (step === 0) {
        heading = '观察两舷的贯梁';
        description = '定位中部贯梁，观察缩窄的梁端伸进哪里。';
        actions = button('wando-focus-beam', '定位梁端');
        if(wandoSeen)actions += button('wando-beam-correct', '伸进两舷外板的榫眼') + button('wando-beam-wrong', '只搁在船底上');
      } else if (step === 1) {
        heading = '观察中央底板的桅槽';
        description = '定位底板中的矩形桅槽，观察槽底。';
        actions = button('wando-focus-slot', '定位桅槽');
        if(wandoSeen)actions += button('wando-slot-correct', '槽底仍有木料') + button('wando-slot-wrong', '槽贯穿了底板');
      } else {
        heading = '用几何检查核对观察';
        description = '运行试航前检查，确认贯梁仍与两舷接合，桅槽没有形成穿底漏口。';
        actions = button('check', '检查装配和漏缝');
      }
    } else if (step === 0) {
      heading = '先作预测';
      description = '左舷水线下的外板破损。如果底部有一个连通口，水可能进入哪些舱？';
      actions = button('predict-source', '只有破损舱') + button('predict-both', '破损舱和相邻舱');
    } else if (step <= 2) {
      heading = step === 1 ? '试验一 · 舱间密封' : '试验二 · 舱间连通';
      description = step === 1 ? '使用同一艘双舱船、相同破口和静水条件，记录 16 秒后的两舱进水量。拖动视角可从剖面观察标出的破口和水面。' :
        '保留相同的外板破口，打开舱间连通口。比较相邻舱的进水量。';
      actions = mode ? '<div class="lesson-observation" id="lesson-observation"></div>' :
        button(step === 1 ? 'sealed' : 'connected', '开始 16 秒试验');
    } else {
      heading = '解释观察结果';
      description = '同样的外板破损，为什么第二次试验中相邻舱也进了水？';
      actions = button('reason-passage', '水通过舱间连通口流入') + button('reason-hole', '第二次的外板破口更大');
    }
    body.innerHTML = `<h2>${heading}</h2><p>${description}</p>
      ${id === 'flood' && results.sealed ? comparisonTable(results) : ''}
      <p class="lesson-feedback" role="status" ${feedback ? '' : 'hidden'}>${feedback}</p>
      <div class="lesson-actions">${actions}</div>
      ${step===finishAt?'<p class="lesson-panel-tip">'+historicalNotes[id].text+' <a href="'+historicalNotes[id].url+'" target="_blank" rel="noopener noreferrer">'+historicalNotes[id].label+'</a></p>':''}
      <a class="lesson-restart" href="?lesson=${id}">重新练习</a>`;
  }

  function update() {
    if (!mode) return;
    const sample = api.readComparison();
    if (!sample) return;
    if (sample.done) {
      results[mode] = sample;
      mode = '';
      advance();
      return;
    }
    const second = Math.floor(sample.second);
    const panel = $('#lesson-observation');
    if (!panel || (second === lastSecond && sample.paused === (panel.dataset.paused === 'true'))) return;
    lastSecond = second;
    panel.dataset.paused = String(sample.paused);
    panel.innerHTML = `<progress max="${conditions.duration}" value="${sample.second}" aria-label="试验进度"></progress>
      <span>${second} / ${conditions.duration} 秒</span>
      <p>破损舱 ${liters(sample.sourceL)} L · 相邻舱 ${liters(sample.neighborL)} L</p>
      ${sample.paused ? button('resume', '继续试验') : ''}`;
  }

  hud.addEventListener('click', event => {
    const action = event.target.closest('[data-lesson-action]')?.dataset.lessonAction;
    if (action === 'fitted') $('#open-fitted').click();
    if (action === 'check') $('#preflight-check').click();
    if (action === 'inspector') showInspector();
    if (id === 'wando' && action?.startsWith('wando-')) {
      if(action==='wando-remove'){
        feedback=api.removeWandoBeam()?'中部贯梁已移除。点击「复查船壳」，找出露出的榫眼。':'无法拆除中部贯梁，请重新练习。';
        render();
      }else if(action==='wando-undo'){
        feedback=api.undoWandoRemoval()?'已撤销拆梁，点击「复查船壳」验证榫眼。':'拆梁后还有其他修改，请按顺序撤销或重新练习。';
        render();
      }else if(action==='wando-focus-beam'||action==='wando-focus-slot'){
        wandoSeen=api.focusWandoDetail(action.endsWith('beam')?'beam':'slot');
        feedback=wandoSeen?(step===finishAt?'已选中中部贯梁。可以观察梁端，再使用「拆除中部贯梁」。':''):'找不到对应构件，请重新练习。';
        render();
      }else if(wandoSeen&&(action==='wando-beam-correct'||action==='wando-slot-correct')){
        wandoSeen=false;feedback='';advance();
      }else if(wandoSeen){
        feedback=step===0?'再看外板开孔，缩窄的梁端穿进了矩形榫眼。':'再看槽底，木材上只切出了一个凹槽。';
        render();
      }
      return;
    }
    if (action?.startsWith('predict-')) {
      prediction = action === 'predict-both' ? '破损舱和相邻舱' : '只有破损舱';
      feedback = '先记下预测，等两次试验后再核对。';
      advance();
    }
    if ((action === 'sealed' || action === 'connected') && api.startComparison(action)) {
      mode = action;
      feedback = '';
      lastSecond = -1;
      render();
      update();
    }
    if (action === 'resume') { api.resumeComparison(); update(); }
    if (action === 'reason-hole') {
      feedback = '两次外板破口的面积和位置相同。再看哪项舱内条件发生了变化。';
      const message = body.querySelector('.lesson-feedback');
      message.hidden = false;
      message.textContent = feedback;
    }
    if (action === 'reason-passage') {
      evidence = `你预测「${prediction}」。本次相邻舱在密封时进水 ${liters(results.sealed.neighborL)} L，连通时进水 ${liters(results.connected.neighborL)} L。舱壁密封可以把进水限制在破损舱。`;
      feedback = '';
      complete();
    }
  });

  if (id === 'bulkhead') document.addEventListener('haisi-fitted-installed', ({ detail }) => {
    if (detail.kind !== 'bulkhead' || step === finishAt) return;
    fitted = detail.parts.map(part => part.id);
    feedback = `已放样并接合 ${fitted.length} 件舱壁材料。`;
    document.dispatchEvent(new Event('haisi-close-panels'));
    if (step === 0) advance();
  });
  if (id === 'seam') {
    document.addEventListener('haisi-seam-focused', () => {
      if (step === 1) { feedback = '已定位。打开报告可对同一条接缝进行修补。'; advance(); }
    });
    document.addEventListener('haisi-seams-repaired', ({ detail }) => {
      patches.push(...detail.map(part => part.id));
      if (step === 1 && detail.length) advance();
    });
  }
  document.addEventListener('haisi-preflight-result', ({ detail: report }) => {
    if(id==='wando'&&step===finishAt){
      const openings=report.leaks.filter(leak=>leak.kind==='hull'&&leak.opening&&Math.abs(leak.center[0])<.12);
      const beamPresent=api.hasParts([api.wandoBeam]);
      if(report.truncated){
        feedback='扫描未完成，请重新检查。';
      }else if(!beamPresent&&report.leaks.length===2&&openings.length===2&&api.wandoShoulders.length===2&&
         api.wandoShoulders.every(id=>openings.some(leak=>leak.a===id))){
        wandoOpeningsObserved=true;
        feedback='找到了两处贯穿开口，左右舷各一处。请撤销拆除，再复查船壳。';
      }else if(beamPresent&&wandoOpeningsObserved&&!report.leaks.length&&!report.assembly.inactive.length){
        wandoOpeningsObserved=false;
        feedback='对照完成。贯梁恢复接合后，两处开口均已消失。';
      }else{
        feedback=beamPresent?'要观察榫眼，请先拆除中部贯梁，再运行检查。':'当前结果与拆梁练习不同，请查看检查报告。';
      }
      render();
    }
    if (id === 'wando' && step === 2) {
      const {assembly,actual,leaks,truncated}=report;
      if(api.hasParts(fitted)&&!truncated&&!assembly.truncated&&!assembly.penetrations.length&&
         !assembly.inactive.length&&!leaks.length&&actual.chambers.some(chamber=>chamber.openTop)){
        evidence='扫描未发现实体重叠、失效接合或可疑漏缝。贯梁两端与舷板咬合，底板桅槽留有槽底。';
        feedback='';complete();
      }else{
        feedback='当前构造与练习蓝图有差异。查看检查报告，或重新练习。';
        render();
      }
    }
    if (id === 'bulkhead' && step === 1) {
      if (api.hasParts(fitted) && report.actual.chambers.length >= 2) {
        evidence = `检查得到 ${report.actual.chambers.length} 处围合空间。青色区域仍有上方开口，海水漫过低舷口时也可能流入。`;
        feedback = '';
        complete();
      } else {
        feedback = '需要安装贴合船体的舱壁，并通过检查得到至少两处分隔空间。';
        if (!api.hasParts(fitted)) step = 0;
        render();
      }
    }
    if (id === 'seam' && step === 0 && report.leaks.some(seam => seam.repairable !== false)) {
      feedback = `发现 ${report.leaks.length} 处可疑接缝。`;
      advance();
    }
    if (id === 'seam' && step === 2 && api.hasParts(patches) && !report.leaks.length && report.actual.volume > 0) {
      evidence = `复查未发现扫描范围内的漏缝，测得 ${report.actual.volume.toFixed(2)} m³ 围合空间。补片封住板间进水通道，小缝即使没有改变空间读数，也可能在水下漏水。`;
      feedback = '';
      complete();
    }
  });

  if(id==='wando')fitted=api.wandoParts;
  render();
  return { update };
}

function comparisonTable(results) {
  return `<table class="lesson-results"><thead><tr><th scope="col">16 秒后</th><th scope="col">破损舱</th><th scope="col">相邻舱</th></tr></thead>
    <tbody>${Object.entries(results).map(([mode, sample]) => `<tr><th scope="row">${mode === 'sealed' ? '密封' : '连通'}</th>
      <td>${liters(sample.sourceL)} L</td><td>${liters(sample.neighborL)} L</td></tr>`).join('')}</tbody></table>`;
}
