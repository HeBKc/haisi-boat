import {copy, clamp, History} from './design.js';
import {createLoftDesign, layLoft, loftPatterns} from './loft-design.js';
import {drawLoft, drawLoftPerspective, loftFrames} from './loft-drawings.js';
import {defaultLines, interpolateStation, MAX_LOFT_COURSES, MAX_LOFT_STATIONS} from './loft-lines.js';

const views = [['plan', '01', '半宽俯视', '拉动金点改半宽与站位', '640 230'],
 ['side', '02', '纵向侧视', '拉动金点改艏艉升高与舷弧', '640 215'],
 ['body', '03', '横剖面', '拉动右侧节点调整各道板线', '400 272']];
const groups = [['port', '左舷'], ['starboard', '右舷'], ['stern', '艉封'], ['bow', '艏封']];
const formatted = value => value.toFixed(2);
const rounded = value => Math.round(value * 100) / 100;

export function installLoftDesk(api, startOpen) {
 const button = document.createElement('button');
 button.id = 'open-loft';
 button.textContent = '型线';
 button.title = '打开型线放样台，拖动截面控制点';
 document.querySelector('.view-tools').append(button);

 const desk = document.createElement('dialog');
 desk.id = 'loft-desk';
 desk.setAttribute('aria-labelledby', 'loft-title');
 desk.innerHTML = `
  <header class="loft-heading"><div><p>海丝造船坊 <span>／</span> LINES PLAN</p>
    <h2 id="loft-title">型线放样台</h2></div>
   <div class="loft-metrics" id="loft-metrics"></div>
   <button class="loft-close" id="loft-close" aria-label="关闭型线放样台">×</button>
  </header>
  <nav id="loft-tabs" aria-label="手机放样视图">
   <button data-loft-tab="plan">俯视</button><button data-loft-tab="side">侧视</button>
   <button data-loft-tab="body">横剖</button><button data-loft-tab="preview">板带</button>
  </nav>
  <div class="loft-workbench">
   <div class="loft-longitudinal">${views.slice(0, 2).map(card).join('')}</div>
   <div class="loft-detail">
    ${card(views[2])}
    <section class="loft-card loft-perspective" data-loft-card="preview"><header><span>04</span><h3>板带预览</h3><small>点选单块板带</small></header>
     <svg id="loft-preview" viewBox="0 0 400 135" aria-label="船板放样预览"></svg>
     <div id="loft-patterns" class="loft-patterns" aria-label="待铺板带"></div>
    </section>
   </div>
  </div>
  <div class="loft-editbar">
   <label>站位 <select id="loft-station" aria-label="编辑站位"></select></label>
   <label>节点 <select id="loft-level" aria-label="编辑节点"></select></label>
   <label>纵向 X <input type="number" step=".05" id="loft-x" aria-label="站位 X（米）"></label>
   <label>高度 Y <input type="number" step=".05" id="loft-y" aria-label="节点高度 Y（米）"></label>
   <label>半宽 Z <input type="number" step=".05" id="loft-z" aria-label="节点半宽 Z（米）"></label>
   <label>板厚 <input type="number" step=".005" id="loft-thickness" aria-label="船板厚度（米）"></label>
  </div>
  <div class="loft-commands">
   <div><button id="loft-insert">＋ 插入站位</button><button id="loft-remove">－ 删除站位</button>
   <button id="loft-divide">＋ 分一道板</button><button id="loft-merge">－ 合一道板</button></div>
   <div><button id="loft-undo" aria-label="撤销改线">↶</button><button id="loft-redo" aria-label="重做改线">↷</button></div>
  </div>
  <footer class="loft-footer">
   <p id="loft-status" aria-live="polite"></p>
   <div><label class="loft-attach">铺板接合 <select id="loft-connect" aria-label="放样板接合方式"><option value="peg">木销</option><option value="glue">动物胶</option><option value="">手工接合</option></select></label>
    <button id="loft-all">切换全选</button><button id="loft-save">保存型线</button>
    <button id="loft-build">下料并铺设</button></div>
  </footer>`;
 document.body.append(desk);
 const find = id => desk.querySelector('#loft-' + id);
 const drawings = Object.fromEntries(views.map(([view]) => [view, find('view-' + view)]));
 let draft, history, frames, station, level, checked, placed, drag, queuedFrame = 0, patterns;

 function card([id, index, title, tip, size]) {
  return `<section class="loft-card" data-loft-card="${id}"><header><span>${index}</span><h3>${title}</h3><small>${tip}</small></header>
   <svg id="loft-view-${id}" viewBox="0 0 ${size}" aria-label="${title}"></svg></section>`;
 }

 function open() {
  if (api.trial() || desk.open) return;
  const d = api.design();
  draft = copy(d.lines || defaultLines());
  history = new History(draft);
  station = Math.floor(draft.stations.length / 2);
  level = draft.stations[0].points.length - 1;
  placed = Object.fromEntries(Object.entries(draft.placed || {}).filter(([, id]) => d.parts.some(p => p.id === id)));
  checked = new Set();
  showView('body');
  desk.showModal();
  api.world.draftViewOpen = true;
  render();
  checked = new Set(patterns.filter(p => !placed[p.key]).map(p => p.key));
  render();
 }

 function render(controls = true) {
  const stations = draft.stations, count = stations[0].points.length, hasStock = Object.keys(placed).length > 0;
  station = clamp(station, 0, stations.length - 1);
  level = clamp(level, 0, count - 1);
  frames = drag?.frames || loftFrames(draft);
  const projection = drawLoft(draft, station, level, frames);
  for (const [view, svg] of Object.entries(drawings)) svg.innerHTML = projection[view];
  find('preview').innerHTML = drawLoftPerspective(draft, placed, checked);
  let error = '';
  try { patterns = loftPatterns(draft); } catch (err) { patterns = []; error = err.message; }
  const active = patterns.filter(p => checked.has(p.key) && !placed[p.key]);
  const length = stations.at(-1).x - stations[0].x;
  const breadth = 2 * Math.max(...stations.flatMap(s => s.points.map(p => p[1])));
  const volume = active.reduce((sum, p) => sum + p.volume, 0);
  find('metrics').innerHTML = [[formatted(length) + ' m', '放样长'], [formatted(breadth) + ' m', '最大宽'],
   [active.length + ' 块', '待铺船板'], [formatted(volume) + ' m³', '待用木料']].map(([v, k]) =>
   `<div><b>${v}</b><small>${k}</small></div>`).join('');
  const message = find('status');
  message.classList.toggle('invalid', !!error);
  message.textContent = error || (hasStock ? '已铺船板保留加工后的形状。选中缺件可按当前型线补铺。' :
   api.design().parts.length ? '下料后另建船壳蓝图，当前作品收入本机蓝图库。' : '先拉动金色节点，再选择板带下料。尺寸单位为米。');
  find('build').disabled = !active.length;
  find('save').disabled = !!error;
  if (!controls) return;

  const s = stations[station];
  find('station').replaceChildren(...stations.map((v, i) => new Option(
   `${String(i + 1).padStart(2, '0')} · ${i === 0 ? '艉' : i === stations.length - 1 ? '艏' : formatted(v.x) + ' m'}`, i)));
  find('station').value = station;
  find('level').replaceChildren(...s.points.map((_, i) => new Option(i === 0 ? '龙骨' : i === count - 1 ? '舷缘' : `第 ${i} 道板线`, i)));
  find('level').value = level;
  find('x').value = formatted(s.x);
  find('y').value = formatted(s.points[level][0]);
  find('z').value = formatted(s.points[level][1]);
  find('z').disabled = level === 0;
  find('thickness').value = draft.thickness.toFixed(3);
  find('remove').disabled = stations.length <= 3 || station === 0 || station === stations.length - 1;
  find('insert').disabled = stations.length >= MAX_LOFT_STATIONS;
  find('divide').disabled = hasStock || count > MAX_LOFT_COURSES;
  find('merge').disabled = hasStock || count <= 3 || level === 0 || level === count - 1;
  find('undo').disabled = !history.past.length;
  find('redo').disabled = !history.future.length;
  find('patterns').innerHTML = groups.map(([group, label]) => `<div><b>${label}</b>${s.points.slice(1).map((_, i) => {
   const key = `${group}-${i}`, ready = checked.has(key) && !placed[key];
   return `<button type="button" data-loft-key="${key}" aria-label="${label}第 ${i + 1} 道板${placed[key] ? '，已铺设' : ''}" aria-pressed="${ready}" ${placed[key] ? 'disabled' : ''}>${placed[key] ? '✓' : i + 1}</button>`;
  }).join('')}</div>`).join('');
 }

 function record() {
  history.commit(draft);
  render();
 }

 function updatePoint(x, y, z) {
  const s = draft.stations[station], {points} = s;
  if (Number.isFinite(x)) {
   const minimum = station > 0 ? draft.stations[station - 1].x + .25 : -22;
   const maximum = station < draft.stations.length - 1 ? draft.stations[station + 1].x - .25 : 22;
   const end = draft.stations.at(-1).x, start = draft.stations[0].x;
   s.x = rounded(clamp(x, station === draft.stations.length - 1 ? Math.max(minimum, start + 3) : minimum,
    station === 0 ? Math.min(maximum, end - 3) : maximum));
  }
  if (Number.isFinite(y)) points[level][0] = rounded(clamp(y, level > 0 ? points[level - 1][0] + .12 : -2,
   level < points.length - 1 ? points[level + 1][0] - .12 : 8));
  if (level && Number.isFinite(z)) points[level][1] = rounded(clamp(z, .08, 8));
 }

 function togglePattern(key) {
  if (!key || placed[key]) return;
  if (checked.has(key)) checked.delete(key);
  else checked.add(key);
  render();
 }

 function showView(view) {
  for (const tab of find('tabs').querySelectorAll('button')) tab.setAttribute('aria-pressed', tab.dataset.loftTab === view);
  for (const card of desk.querySelectorAll('[data-loft-card]')) card.classList.toggle('mobile-current', card.dataset.loftCard === view);
 }

 for (const [view, svg] of Object.entries(drawings)) {
  const pointer = (event, frame) => {
   const position = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
   return frame.unproject(position.x, position.y);
  };
  svg.addEventListener('pointerdown', event => {
   const handle = event.target.closest('[data-loft-station]');
   if (!handle || event.button !== 0 || drag) return;
   station = Number(handle.dataset.loftStation);
   level = Number(handle.dataset.loftLevel);
   const s = draft.stations[station], [y, z] = s.points[level];
   const actual = view === 'body' ? [z, y] : view === 'side' ? [s.x, y] : [s.x, z];
   const start = pointer(event, frames[view]);
   drag = {id: event.pointerId, frames, offset: actual.map((v, i) => v - start[i]), previous: copy(draft)};
   svg.setPointerCapture(event.pointerId);
   event.preventDefault();
   render(false);
  });
  svg.addEventListener('pointermove', event => {
   if (event.pointerId !== drag?.id) return;
   const [a, b] = pointer(event, drag.frames[view]).map((v, i) => v + drag.offset[i]);
   if (view === 'body') updatePoint(undefined, b, a);
   else if (view === 'side') updatePoint(a, b);
   else updatePoint(a, undefined, b);
   if (!queuedFrame) queuedFrame = requestAnimationFrame(() => { queuedFrame = 0; if (drag) render(false); });
  });
  const finish = event => {
   if (event.pointerId !== drag?.id) return;
   if (event.type === 'pointercancel') draft = drag.previous;
   drag = null;
   record();
  };
  svg.addEventListener('pointerup', finish);
  svg.addEventListener('pointercancel', finish);
  svg.addEventListener('lostpointercapture', finish);
 }

 function changeCourse(divide) {
  const index = Math.min(level, draft.stations[0].points.length - 2);
  for (const {points} of draft.stations) {
   if (divide) points.splice(index + 1, 0, points[index].map((v, i) => (v + points[index + 1][i]) / 2));
   else points.splice(level, 1);
  }
  if (divide) {
   level = index + 1;
   const row = draft.stations[0].points.length - 2;
   for (const [group] of groups) checked.add(`${group}-${row}`);
  }
  record();
 }

 button.onclick = open;
 find('tabs').onclick = event => { if (event.target.dataset.loftTab) showView(event.target.dataset.loftTab); };
 desk.addEventListener('close', () => {
  drag = null;
  api.world.draftViewOpen = false;
 });
 find('close').onclick = () => desk.close();
 find('station').onchange = event => { station = Number(event.target.value); render(); };
 find('level').onchange = event => { level = Number(event.target.value); render(); };
 find('x').onchange = event => { updatePoint(event.target.valueAsNumber); record(); };
 find('y').onchange = event => { updatePoint(undefined, event.target.valueAsNumber); record(); };
 find('z').onchange = event => { updatePoint(undefined, undefined, event.target.valueAsNumber); record(); };
 find('thickness').onchange = event => {
  if (Number.isFinite(event.target.valueAsNumber)) draft.thickness = clamp(event.target.valueAsNumber, .045, .25);
  record();
 };
 find('insert').onclick = () => {
  const i = Math.min(station, draft.stations.length - 2);
  if (draft.stations[i + 1].x - draft.stations[i].x < .5) { find('status').textContent = '当前两站间距不足 0.50 m'; return; }
  draft.stations.splice(i + 1, 0, interpolateStation(draft.stations, i));
  station = i + 1;
  record();
 };
 find('remove').onclick = () => { draft.stations.splice(station--, 1); record(); };
 find('divide').onclick = () => {
  const index = Math.min(level, draft.stations[0].points.length - 2);
  if (draft.stations.some(s => s.points[index + 1][0] - s.points[index][0] < .24 - 1e-8)) {
   find('status').textContent = '板线间高差至少 0.24 m 才能分板'; return;
  }
  changeCourse(true);
 };
 find('merge').onclick = () => changeCourse(false);
 find('undo').onclick = () => { draft = history.undo() || draft; render(); };
 find('redo').onclick = () => { draft = history.redo() || draft; render(); };
 find('preview').onclick = event => togglePattern(event.target.dataset.loftPattern);
 find('patterns').onclick = event => togglePattern(event.target.dataset.loftKey);
 find('all').onclick = () => {
  const remaining = patterns.filter(p => !placed[p.key]).map(p => p.key);
  checked = new Set(remaining.every(key => checked.has(key)) ? [] : remaining);
  render();
 };
 find('save').onclick = () => {
  api.design().lines = {...copy(draft), placed: {...placed}};
  api.commit();
  desk.close();
  api.notice('型线已保存到当前蓝图。');
 };
 find('build').onclick = () => {
  const d = api.design();
  const useCurrent = d.hull.enabled === false && (!d.parts.length || Object.keys(placed).length);
  const target = useCurrent ? d : createLoftDesign(draft);
  try {
   const ids = layLoft(target, draft, [...checked], find('connect').value);
   desk.close();
   if (useCurrent) { api.world.setTimberEdit(null); api.refresh(); api.world.cameraView('perspective'); }
   else api.load(target);
   api.notice(`已铺设 ${ids.length} 块放样船板。可在船坞试航或单独加工。`);
  } catch (error) { find('status').textContent = error.message; }
 };
 if (startOpen) open();
}
