import {copy, uid, partDimensions, validateDesign} from './design.js';
import {timberGeometry, scaledWood} from './timber-geometry.js';

const woodOf = part => part.wood ??= {bend: [0, 0], rake: [0, 0], taper: [1, 1]};
const geometry = (part, hull) => timberGeometry(partDimensions(part, hull), scaledWood(part));

function timber(design, id) {
 const part = design.parts.find(p => p.id === id);
 if (!part || !['beam', 'panel'].includes(part.type)) throw Error('请选择一根木梁或一块船板');
 return part;
}

function replace(design, part, next) {
 validateDesign({...design, parts: design.parts.map(p => p.id === part.id ? next : p)});
 Object.assign(part, next);
 return part;
}

export function addCutter(design, id, {
 center, size, kind = 'pocket', label = '矩形孔槽', editId
} = {}) {
 if (!Array.isArray(center) || !Array.isArray(size) || center.length !== 3 || size.length !== 3 ||
     !center.every(Number.isFinite) || !size.every(x => Number.isFinite(x) && x >= .001)) {
  throw Error('加工坐标和尺寸无效');
 }
 const part = timber(design, id);
 const next = copy(part);
 const wood = woodOf(next);
 const previous = wood.milling?.find(c => c.id === editId);
 if (editId && !previous) throw Error('该加工记录已不存在');
 const cutter = {
  id: previous?.id || uid(),
  job: previous?.job || uid(),
  kind,
  label: String(label).slice(0, 80),
  center: center.map((value, i) => value / part.scale[i]),
  size: size.map((value, i) => value / part.scale[i])
 };
 if (previous?.rotation) cutter.rotation = [...previous.rotation];
 wood.milling = [...(wood.milling || []).filter(c => c.id !== editId), cutter];

 const removedVolume = geometry(part, design.hull).volume - geometry(next, design.hull).volume;
 if (!editId && removedVolume < 1e-9) throw Error('刀具没有切到新的木料，请调整位置或深度');
 replace(design, part, next);
 return {part, cutter, removedVolume};
}

export function addTenon(design, id, {
 end = 1, length, height, width, offsetY = 0, offsetZ = 0, editJob
} = {}) {
 const part = timber(design, id);
 if (part.wood?.loft) throw Error('放样船板可开孔槽，端榫请使用梁材');
 const size = partDimensions(part, design.hull);
 const [stockLength, thickness, stockWidth] = size;
 const sign = end < 0 ? -1 : 1;
 const scaled = scaledWood(part);
 const endWidth = stockWidth * scaled.taper[sign > 0 ? 1 : 0];
 if (![length, height, width, offsetY, offsetZ].every(Number.isFinite) ||
     length < .001 || length > stockLength * .75 ||
     height < .001 || height >= thickness || width < .001 || width >= endWidth ||
     Math.abs(offsetY) + height / 2 > thickness / 2 ||
     Math.abs(offsetZ) + width / 2 > endWidth / 2) {
  throw Error('榫头必须小于端部截面，榫长不得超过木料长度的 75%');
 }

 const next = copy(part);
 const wood = woodOf(next);
 if (editJob && !wood.milling?.some(c => c.job === editJob && c.kind === 'tenon')) {
  throw Error('该榫头加工记录已不存在');
 }
 const stock = timberGeometry(size, {...scaled, milling: []});
 const centerY = sign * scaled.rake[0] / 2 + thickness / 2 + offsetY;
 const centerZ = sign * scaled.rake[1] / 2 + offsetZ;
 const lowY = centerY - height / 2, highY = centerY + height / 2;
 const lowZ = centerZ - width / 2, highZ = centerZ + width / 2;
 const job = editJob || uid();
 const pad = .002;
 const x = sign * (stockLength / 2 - length / 2 + pad / 2);
 const params = {
  end: sign, length: length / part.scale[0], height: height / part.scale[1],
  width: width / part.scale[2], offsetY: offsetY / part.scale[1], offsetZ: offsetZ / part.scale[2]
 };
 const cuts = [];
 function shoulder(label, y0, y1, z0, z1) {
  if (y1 - y0 < 1e-7 || z1 - z0 < 1e-7) return;
  cuts.push({
   id: uid(), job, kind: 'tenon', label: (sign > 0 ? 'X＋' : 'X−') + '榫头 · ' + label,
   params: {...params},
   center: [x, (y0 + y1) / 2, (z0 + z1) / 2].map((value, i) => value / part.scale[i]),
   size: [length + pad, y1 - y0, z1 - z0].map((value, i) => value / part.scale[i])
  });
 }

 const minZ = stock.min[2] - pad, maxZ = stock.max[2] + pad;
 shoulder('下肩', stock.min[1] - pad, lowY, minZ, maxZ);
 shoulder('上肩', highY, stock.max[1] + pad, minZ, maxZ);
 shoulder('左肩', lowY, highY, minZ, lowZ);
 shoulder('右肩', lowY, highY, highZ, maxZ);
 wood.milling = [...(wood.milling || []).filter(c => (c.job || c.id) !== editJob), ...cuts];

 const removedVolume = geometry(part, design.hull).volume - geometry(next, design.hull).volume;
 if (!editJob && removedVolume < 1e-9) throw Error('榫头区域没有可切削的木材');
 replace(design, part, next);
 return {part, job, removedVolume};
}

export function removeMillingJob(design, id, job) {
 const part = timber(design, id);
 const next = copy(part);
 if (next.wood?.milling) {
  next.wood.milling = next.wood.milling.filter(c => (c.job || c.id) !== job && c.id !== job);
  if (!next.wood.milling.length) delete next.wood.milling;
 }
 return replace(design, part, next);
}
