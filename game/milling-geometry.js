// Timber and cutters share wood-local coordinates before the editor's scale.
import {clipConvex, dot, cross} from './convex.js';
import {rotateVector} from './math.js';

const cache = new WeakMap();
const sub = (a, b) => a.map((x, i) => x - b[i]);
const add = (a, b) => a.map((x, i) => x + b[i]);
const mul = (a, scale) => a.map(x => x * scale);
const isId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,90}$/.test(value);
const isVector = (value, min, max) =>
 Array.isArray(value) && value.length === 3 &&
 value.every(x => Number.isFinite(x) && x >= min && x <= max);

export function validateMilling(cuts) {
 if (!Array.isArray(cuts) || cuts.length > 24) throw Error('单根木料最多 24 个矩形加工区域');
 const ids = new Set();
 for (const cut of cuts) {
  if (!cut || cut.affineScale !== undefined || !isId(cut.id) || ids.has(cut.id) ||
      (cut.job !== undefined && !isId(cut.job)) ||
      !['pocket', 'through', 'groove', 'tenon'].includes(cut.kind) ||
      !isVector(cut.center, -1000, 1000) || !isVector(cut.size, .0001, 1000) ||
      (cut.rotation !== undefined && !isVector(cut.rotation, -100, 100))) {
   throw Error('加工区域参数无效');
  }
  if (cut.params !== undefined) {
   const p = cut.params;
   if (cut.kind !== 'tenon' || !p || ![-1, 1].includes(p.end) ||
       ![p.length, p.height, p.width].every(x => Number.isFinite(x) && x > 0) ||
       ![p.offsetY, p.offsetZ].every(Number.isFinite)) throw Error('榫头编辑参数无效');
  }
  ids.add(cut.id);
 }
}

function cutterPlanes(cut) {
 const scale = cut.affineScale || [1, 1, 1];
 const axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
  .map(axis => rotateVector(axis, cut.rotation || [0, 0, 0]));
 return axes.flatMap((axis, i) => [-1, 1].map(sign => {
  const raw = axis.map((x, k) => x * sign / scale[k]);
  const length = Math.hypot(...raw);
  return {
   normal: raw.map(x => x / length),
   offset: (dot(axis, cut.center) * sign + cut.size[i] / 2) / length
  };
 }));
}

// Each kept piece is outside the first cutter plane it fails. These pieces
// have disjoint interiors and the final inside piece is the removed material.
export function partition(solid, planes) {
 let inside = solid;
 const kept = [];
 for (const plane of planes) {
  if (!inside) break;
  const distances = inside.vertices.map(point => dot(point, plane.normal) - plane.offset);
  if (distances.every(value => value <= 1e-9)) continue;
  if (distances.every(value => value >= -1e-9)) {
   kept.push(inside);
   inside = null;
   break;
  }
  const outside = clipConvex(inside, mul(plane.normal, -1), -plane.offset, 'machining');
  if (outside) kept.push(outside);
  inside = clipConvex(inside, plane.normal, plane.offset, 'partition');
 }
 return {kept, removed: inside};
}

function clipPolygon(points, plane) {
 const result = [];
 for (let i = 0; i < points.length; i++) {
  const a = points[i], b = points[(i + 1) % points.length];
  const da = dot(a, plane.normal) - plane.offset;
  const db = dot(b, plane.normal) - plane.offset;
  if (da <= 1e-8) result.push(a);
  if ((da <= 0) !== (db <= 0)) result.push(add(a, mul(sub(b, a), da / (da - db))));
 }
 return result;
}

function faceArea(points) {
 let normal = [0, 0, 0];
 for (let i = 1; i < points.length - 1; i++) {
  normal = add(normal, cross(sub(points[i], points[0]), sub(points[i + 1], points[0])));
 }
 return Math.hypot(...normal) / 2;
}

function sharesFace(a, b) {
 for (let axis = 0; axis < 3; axis++) {
  if (a.min[axis] > b.max[axis] + 1e-7 || b.min[axis] > a.max[axis] + 1e-7) return false;
 }
 for (let f = 0; f < a.faces.length; f++) {
  const p = a.planes[f];
  if (!b.planes.some(q => dot(p.normal, q.normal) < -1 + 1e-6 &&
      Math.abs(p.offset + q.offset) < 1e-6)) continue;
  let polygon = a.faces[f].map(i => a.vertices[i]);
  for (const plane of b.planes) {
   polygon = clipPolygon(polygon, plane);
   if (polygon.length < 3) break;
  }
  if (faceArea(polygon) > 1e-9) return true;
 }
 return false;
}

export function solidComponents(solids) {
 const links = solids.map(() => []);
 for (let i = 0; i < solids.length; i++) {
  for (let j = i + 1; j < solids.length; j++) {
   if (!sharesFace(solids[i], solids[j])) continue;
   links[i].push(j);
   links[j].push(i);
  }
 }
 const groups = [];
 const visited = new Set();
 for (let i = 0; i < solids.length; i++) {
  if (visited.has(i)) continue;
  const component = [i];
  visited.add(i);
  for (let j = 0; j < component.length; j++) {
   for (const neighbor of links[component[j]]) {
    if (visited.has(neighbor)) continue;
    visited.add(neighbor);
    component.push(neighbor);
   }
  }
  groups.push(component);
 }
 return groups;
}

export function applyMilling(stock, cuts, size) {
 if (!cuts?.length) return stock;
 const key = JSON.stringify(cuts);
 const entries = cache.get(stock) || new Map();
 if (entries.has(key)) return entries.get(key);
 let segments = stock.segments;
 const removedSolids = [];
 for (const cut of cuts) {
  const planes = cutterPlanes(cut);
  const next = [];
  for (const solid of segments) {
   if (planes.some(plane => solid.vertices.every(v => dot(plane.normal, v) > plane.offset - 1e-9))) {
    next.push(solid);
    continue;
   }
   const {kept, removed} = partition(solid, planes);
   if (!removed) {
    next.push(solid);
    continue;
   }
   removedSolids.push(removed);
   for (const piece of kept) next.push({...piece, index: solid.index, clipped: true});
  }
  if (next.length > 256) throw Error('加工过于复杂，请减少孔槽数量');
  segments = next;
 }

 const volume = segments.reduce((sum, s) => sum + s.volume, 0);
 if (volume < 1e-8) throw Error('加工会移除整根木料，请减小刀具尺寸');
 if (solidComponents(segments).length > 1) throw Error('加工会完全锯断木料，请减小跨度或保留连接处');
 segments = segments.map(s => ({
  ...s, kinds: s.kinds.map(kind => kind.startsWith('internal-') ? 'partition' : kind), clipped: true
 }));

 const positions = [], indices = [], uv = [];
 for (const solid of segments) {
  for (let f = 0; f < solid.faces.length; f++) {
   if (solid.kinds[f] === 'loft-internal') continue;
   const face = solid.faces[f], start = positions.length / 3;
   const normal = solid.planes[f].normal;
   const axis = Math.abs(normal[1]) > Math.abs(normal[2]) ? 2 : 1;
   for (const id of face) {
    const point = solid.vertices[id];
    positions.push(...point);
    uv.push((point[0] / size[0] + .5) * 3, point[axis] / Math.max(.01, size[axis]));
   }
   for (let i = 1; i < face.length - 1; i++) indices.push(start, start + i, start + i + 1);
  }
 }
 const result = {
  segments, volume, positions, indices, uv, removedSolids,
  removedVolume: stock.volume - volume,
  center: [0, 1, 2].map(i => segments.reduce((sum, s) => sum + s.center[i] * s.volume, 0) / volume),
  second: Array.from({length: 9}, (_, i) => segments.reduce((sum, s) => sum + s.second[i], 0)),
  min: [0, 1, 2].map(i => Math.min(...segments.map(s => s.min[i]))),
  max: [0, 1, 2].map(i => Math.max(...segments.map(s => s.max[i]))),
  arcLength: stock.arcLength,
  milled: true
 };
 entries.set(key, result);
 if (entries.size > 32) entries.delete(entries.keys().next().value);
 cache.set(stock, entries);
 return result;
}
