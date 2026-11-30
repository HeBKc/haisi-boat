import * as T from 'three';
import {buildPart, disposeGroup} from './assets.js';
import {copy, partDimensions} from './design.js';
import {timberGeometry, scaledWood} from './timber-geometry.js';
import {addCutter, addTenon, removeMillingJob} from './milling.js';
import {makeJoineryLesson} from './milling-starters.js';

const quaternion = rotation => new T.Quaternion().setFromEuler(new T.Euler(...rotation, 'YZX'));
const cutterNames = {pocket: '盲卯／凹槽', through: '矩形通孔', groove: '长槽'};

export function installMillingEditor(api) {
 const {world} = api;
 const proxy = new T.Object3D();
 world.boat.add(proxy);
 let state = null;
 let group = null;

 function clear() {
  if (!state) return;
  const previous = state;
  state = null;
  if (group) disposeGroup(group, world.shared);
  group = null;
  const source = world.partNodes.get(previous.id);
  if (source) source.visible = previous.sourceVisible;
  document.querySelector('#milling-drag')?.classList.remove('active');
  if (world.gizmo.object === proxy) {
   world.gizmo.detach();
   world.gizmo.setTranslationSnap(world.snap ? .25 : null);
   world.select(api.selection());
  } else {
   world.outline.visible = previous.outlineVisible;
  }
 }

 function attachCutter(part, cutter) {
  const orientation = quaternion(part.rotation);
  proxy.position.set(...cutter.center.map((value, axis) => value * part.scale[axis]));
  proxy.position.applyQuaternion(orientation).add(new T.Vector3(...part.position));
  proxy.quaternion.copy(orientation);
  proxy.scale.set(1, 1, 1);
  world.gizmo.showX = world.gizmo.showY = world.gizmo.showZ = true;
  world.gizmo.setSpace('local');
  world.gizmo.setMode('translate');
  world.gizmo.setTranslationSnap(world.snap ? .01 : null);
  world.gizmo.attach(proxy);
 }

 world.previewMilling = (original, candidate, cutters, onMove) => {
  if (state && state.id !== original.id) clear();
  if (group) disposeGroup(group, world.shared);
  const source = world.partNodes.get(original.id);
  state = {
   id: original.id,
   cutters,
   onMove,
   sourceVisible: state?.sourceVisible ?? source?.visible ?? true,
   outlineVisible: state?.outlineVisible ?? world.outline.visible
  };

  group = new T.Group();
  world.boat.add(group);
  const mesh = buildPart(candidate, api.design().hull, world.m);
  mesh.updateMatrix();
  group.add(mesh);
  if (source) source.visible = false;
  world.outline.visible = false;

  for (const cutter of cutters) {
   const wire = new T.Mesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshBasicMaterial({color: '#f1aa73', wireframe: true, transparent: true, opacity: .65, depthTest: false})
   );
   const pose = new T.Matrix4().compose(
    new T.Vector3(...cutter.center),
    quaternion(cutter.rotation || [0, 0, 0]),
    new T.Vector3(...cutter.size)
   );
   wire.matrixAutoUpdate = false;
   wire.matrix.copy(mesh.matrix).multiply(pose);
   wire.renderOrder = 67;
   group.add(wire);
  }
  if (world.gizmo.object === proxy && cutters.length === 1) attachCutter(original, cutters[0]);
 };

 world.clearMillingPreview = clear;
 world.dragMilling = () => {
  if (state?.cutters.length !== 1) return;
  const part = api.design().parts.find(p => p.id === state.id);
  if (!part) return;
  world.setTimberEdit?.(null);
  attachCutter(part, state.cutters[0]);
  document.querySelector('#milling-drag')?.classList.add('active');
 };

 const transform = world.events.transform;
 world.events.transform = (ref, node) => {
  if (node !== proxy || !state) return transform(ref, node);
  const part = api.design().parts.find(p => p.id === state.id);
  if (!part) return;
  const center = node.position.clone().sub(new T.Vector3(...part.position));
  center.applyQuaternion(quaternion(part.rotation).invert());
  state.onMove(center.toArray());
 };
 const start = world.events.transformStart;
 world.events.transformStart = () => {
  if (world.gizmo.object === proxy) return;
  clear();
  start?.();
 };
 const end = world.events.transformEnd;
 world.events.transformEnd = () => {
  if (world.gizmo.object !== proxy) end?.();
 };

 const timber = world.setTimberEdit.bind(world);
 world.setTimberEdit = (id, handle) => {
  if (id) clear();
  timber(id, handle);
 };
 const select = world.select.bind(world);
 world.select = ref => {
  if (state && ref?.id !== state.id) clear();
  select(ref);
 };
 const tool = world.setTool.bind(world);
 world.setTool = value => {
  if (value !== 'translate') clear();
  tool(value);
 };
 const snap = world.setSnap.bind(world);
 world.setSnap = value => {
  snap(value);
  if (world.gizmo.object === proxy) world.gizmo.setTranslationSnap(value ? .01 : null);
 };
 const cancel = world.cancelPlace.bind(world);
 world.cancelPlace = () => {
  clear();
  cancel();
 };
}

export function installMillingControls(api, part, parent) {
 const detail = document.createElement('details');
 detail.className = 'wood-milling';
 detail.id = 'wood-milling-editor';
 const fields = (names, key, prefix = '') => names.map((name, index) =>
  '<label>' + name + ' m<input aria-label="' + prefix + name +
  '" data-' + key + '="' + index + '" type="number" step="0.01"></label>'
 ).join('');
 detail.innerHTML = [
  '<summary>实体木工 <small>榫头 · 卯眼 · 槽</small></summary>',
  '<label class="field">加工类型<select id="milling-kind" aria-label="加工类型">',
  '<option value="pocket">盲卯／凹槽</option><option value="through">矩形通孔</option>',
  '<option value="groove">长槽</option>' + (part.wood?.loft ? '' : '<option value="tenon">端部榫头</option>') + '</select></label>',
  '<div id="milling-box-form"><p class="inspector-note">刀具中心与尺寸使用木料的局部坐标，单位为米。</p>',
  '<div class="wood-parameters">' + fields(['中心 X', '中心 Y', '中心 Z', '尺寸 X', '尺寸 Y', '尺寸 Z'], 'mill-field', '刀具') + '</div></div>',
  '<div id="milling-tenon-form" hidden><label class="field">加工端<select id="tenon-end">',
  '<option value="1">X＋端</option><option value="-1">X−端</option></select></label>',
  '<div class="wood-parameters">' + fields(['榫长 X', '榫高 Y', '榫宽 Z', '偏移 Y', '偏移 Z'], 'tenon-field') + '</div></div>',
  '<p id="milling-status" class="inspector-note" role="status">应用加工后，切削记录会写入蓝图。</p>',
  '<div class="milling-actions"><button id="milling-preview">预览加工</button><button id="milling-drag">拖动刀具</button>',
  '<button id="milling-apply">应用加工</button><button id="milling-cancel">取消预览</button></div>',
  '<div id="milling-jobs"></div>',
  '<p class="inspector-note">孔槽会改变质量、碰撞和接合位置。加工区域随木料缩放。请保留足够木材，让部件保持连通。</p>',
  '<button id="milling-lesson" class="mini-button">打开开榫练习台 ↗</button>'
 ].join('');
 parent.append(detail);
 const find = selector => detail.querySelector(selector);
 const boxFields = [...detail.querySelectorAll('[data-mill-field]')];
 const tenonFields = [...detail.querySelectorAll('[data-tenon-field]')];
 const write = (inputs, values) => values.forEach((value, i) => {
  inputs[i].value = value.toFixed(3);
 });
 const kind = find('#milling-kind');
 const status = find('#milling-status');
 const apply = find('#milling-apply');
 let edit = null;
 let timer;

 function defaults() {
  const [length, thickness, width] = partDimensions(part, api.design().hull);
  const through = kind.value === 'through';
  const groove = kind.value === 'groove';
  write(boxFields, [
   0, thickness * (through ? .5 : .9), 0,
   groove ? length * .65 : Math.min(length * .18, width * .6),
   through ? thickness + .02 : thickness * .4,
   width * (groove ? .2 : .45)
  ]);
  write(tenonFields, [length * .2, thickness * .5, width * .5, 0, 0]);
 }

 function updateForm() {
  const tenon = kind.value === 'tenon';
  find('#milling-box-form').hidden = tenon;
  find('#milling-tenon-form').hidden = !tenon;
  find('#milling-drag').disabled = tenon;
  apply.textContent = edit ? '更新加工' : '应用加工';
 }

 function prepare() {
  const design = api.design();
  const next = copy(part);
  const draft = {...design, parts: design.parts.map(p => p.id === next.id ? next : p)};
  const mode = kind.value;
  let result;
  if (mode === 'tenon') {
   const [length, height, width, offsetY, offsetZ] = tenonFields.map(input => input.valueAsNumber);
   result = addTenon(draft, next.id, {
    end: Number(find('#tenon-end').value), length, height, width, offsetY, offsetZ, editJob: edit
   });
  } else {
   const values = boxFields.map(input => input.valueAsNumber);
   result = addCutter(draft, next.id, {
    kind: mode, center: values.slice(0, 3), size: values.slice(3), label: cutterNames[mode], editId: edit
   });
  }
  const cuts = next.wood.milling.filter(c => mode === 'tenon' ? c.job === result.job : c.id === result.cutter.id);
  return {next, cuts, removedVolume: result.removedVolume};
 }

 function cancelPreview() {
  clearTimeout(timer);
  api.world.clearMillingPreview();
 }

 function preview() {
  clearTimeout(timer);
  if (!detail.isConnected || !detail.open || detail.closest('[hidden]') ||
      api.trial() || api.selection()?.id !== part.id) return false;
  try {
   const {next, cuts, removedVolume} = prepare();
   if (api.world.timberPart) api.world.setTimberEdit(null);
   api.world.previewMilling(part, next, cuts, center => {
    write(boxFields.slice(0, 3), center);
    preview();
   });
   const geometry = timberGeometry(partDimensions(next, api.design().hull), scaledWood(next));
   const action = removedVolume < 0 ? '恢复' : '移除';
   status.textContent = '保留 ' + geometry.volume.toFixed(4) + ' m³ · 本次' + action + ' ' +
    Math.abs(removedVolume * part.density).toFixed(2) + ' kg 木材';
   apply.disabled = false;
   return true;
  } catch (error) {
   api.world.clearMillingPreview();
   status.textContent = error.message;
   apply.disabled = true;
   return false;
  }
 }

 function editJob(cutter) {
  cancelPreview();
  kind.value = cutter.kind;
  edit = cutter.kind === 'tenon' ? cutter.job : cutter.id;
  if (cutter.kind === 'tenon') {
   const p = cutter.params;
   find('#tenon-end').value = p.end;
   write(tenonFields, [p.length, p.height, p.width, p.offsetY, p.offsetZ]
    .map((value, i) => value * part.scale[[0, 1, 2, 1, 2][i]]));
  } else {
   write(boxFields, [...cutter.center, ...cutter.size].map((value, i) => value * part.scale[i % 3]));
  }
  updateForm();
  preview();
 }

 const jobs = new Map();
 for (const cut of part.wood?.milling || []) {
  const id = cut.job || cut.id;
  if (!jobs.has(id)) jobs.set(id, cut);
 }
 for (const [id, cut] of jobs) {
  const row = document.createElement('article');
  const label = document.createElement('span');
  label.textContent = cut.kind === 'tenon' ? (cut.params?.end === -1 ? 'X−' : 'X＋') + '端榫头' :
   cut.label || cutterNames[cut.kind];
  const editButton = document.createElement('button');
  editButton.dataset.editMill = cut.id;
  editButton.textContent = '编辑';
  editButton.disabled = cut.kind === 'tenon' && !cut.params;
  editButton.onclick = () => editJob(cut);
  const remove = document.createElement('button');
  remove.textContent = '移除';
  remove.onclick = () => {
   try {
    cancelPreview();
    removeMillingJob(api.design(), part.id, id);
    api.refresh();
   } catch (error) {
    api.notice(error.message);
   }
  };
  row.append(label, editButton, remove);
  find('#milling-jobs').append(row);
 }

 kind.onchange = () => {
  cancelPreview();
  edit = null;
  defaults();
  updateForm();
  preview();
 };
 for (const input of [...boxFields, ...tenonFields, find('#tenon-end')]) {
  input.oninput = () => {
   clearTimeout(timer);
   timer = setTimeout(preview, 100);
  };
 }
 find('#milling-preview').onclick = preview;
 find('#milling-drag').onclick = () => {
  if (preview()) api.world.dragMilling();
 };
 find('#milling-cancel').onclick = () => {
  cancelPreview();
  status.textContent = '已收起加工预览。';
 };
 apply.onclick = () => {
  try {
   const {next} = prepare();
   cancelPreview();
   Object.assign(part, next);
   api.refresh();
   api.notice('已保存加工，质量、碰撞和水密计算已更新。');
  } catch (error) {
   api.notice(error.message);
  }
 };
 detail.addEventListener('toggle', () => {
  if (!detail.open && detail.isConnected && api.selection()?.id === part.id) cancelPreview();
 });
 detail.addEventListener('keydown', event => {
  if (event.key === 'Escape') cancelPreview();
 });
 find('#milling-lesson').onclick = () => {
  cancelPreview();
  api.load(makeJoineryLesson());
 };
 defaults();
 updateForm();
}
