import {cross, dot, polyhedron} from './convex.js';

const axes = [0, 1, 2];
const subtract = (a, b) => a.map((x, i) => x - b[i]);
const tetraFaces = [[1, 2, 3], [0, 3, 2], [0, 1, 3], [0, 2, 1]];
// Consistent diagonals on all shared faces, even across two twisted planks.
const tetrahedra = [[4, 2, 1], [4, 1, 2], [2, 4, 1], [2, 1, 4], [1, 4, 2], [1, 2, 4]]
 .map(([a, b], i) => ({corners: [0, a, a + b, 7], parity: [1, -1, -1, 1, 1, -1][i]}));
const cache = new Map();

export function loftDimensions(rings) {
 const points = rings.flat();
 return axes.map(i => {
  const coordinates = points.map(p => p[i]);
  return Math.max(...coordinates) - Math.min(...coordinates);
 });
}

export function validateLoftStock(rings) {
 if (!Array.isArray(rings) || rings.length < 2 || rings.length > 17) throw Error('船板放样截面数量无效');
 let x = -Infinity;
 for (const ring of rings) {
  if (!Array.isArray(ring) || ring.length !== 4 || !ring.every(p => Array.isArray(p) && p.length === 3 &&
      p.every(v => Number.isFinite(v) && Math.abs(v) <= 60) && Math.abs(p[0] - ring[0][0]) < 1e-8) ||
      ring[0][0] - x < .000001) throw Error('船板放样截面坐标无效');
  x = ring[0][0];
 }
 loftStock(rings);
}

function faceKind(corners, bay, count) {
 if (corners.every(i => !(i & 4))) return bay === 0 ? 'start' : 'loft-internal';
 if (corners.every(i => i & 4)) return bay === count - 1 ? 'end' : 'loft-internal';
 if (corners.every(i => !(i & 2))) return 'loft-low';
 if (corners.every(i => i & 2)) return 'loft-high';
 if (corners.every(i => !(i & 1))) return 'loft-outer';
 if (corners.every(i => i & 1)) return 'loft-lining';
 return 'loft-internal';
}

function appendMesh(solid, positions, indices, uv, width) {
 for (let i = 0; i < solid.faces.length; i++) {
  if (solid.kinds[i] === 'loft-internal') continue;
  const face = solid.faces[i], start = positions.length / 3;
  const across = Math.abs(solid.planes[i].normal[1]) < .65 ? 1 : 2;
  for (const id of face) {
   const p = solid.vertices[id];
   positions.push(...p);
   uv.push(p[0] / 1.6, p[across] / width);
  }
  indices.push(start, start + 1, start + 2);
 }
}

// Ring order is lower outside / lower inside / upper outside / upper inside.
export function loftStock(rings) {
 const key = JSON.stringify(rings);
 if (cache.has(key)) return cache.get(key);
 const segments = [], positions = [], indices = [], uv = [];
 const count = rings.length - 1;
 let arcLength = 0, orientation;
 for (let bay = 0; bay < count; bay++) {
  const a = rings[bay], b = rings[bay + 1], cell = [...a, ...b];
  arcLength += Math.hypot(...axes.map(i => cell.reduce((sum, p, j) => sum + p[i] * (j < 4 ? -.25 : .25), 0)));
  const width = Math.max(.04, Math.hypot(...subtract(a[2], a[0])));
  for (const {corners, parity} of tetrahedra) {
   const vertices = corners.map(i => cell[i]);
   const [base, p, q, r] = vertices;
   const signed = dot(subtract(p, base), cross(subtract(q, base), subtract(r, base)));
   const sense = Math.sign(signed) * parity;
   orientation ??= sense;
   if (!sense || sense !== orientation || Math.abs(signed) < 1e-9) {
    throw Error('船板厚度与型线在此处交叉，请减薄或拉开截面控制点');
   }
   const faces = signed > 0 ? tetraFaces : tetraFaces.map(f => [...f].reverse());
   const kinds = faces.map(f => faceKind(f.map(i => corners[i]), bay, count));
   const solid = polyhedron(vertices, faces, kinds);
   segments.push({...solid, clipped: true, index: bay});
   appendMesh(solid, positions, indices, uv, width);
  }
 }
 const volume = segments.reduce((sum, s) => sum + s.volume, 0);
 const result = {
  segments, positions, indices, uv, arcLength, volume,
  center: axes.map(i => segments.reduce((sum, s) => sum + s.center[i] * s.volume, 0) / volume),
  second: Array.from({length: 9}, (_, i) => segments.reduce((sum, s) => sum + s.second[i], 0)),
  min: axes.map(i => Math.min(...segments.map(s => s.min[i]))),
  max: axes.map(i => Math.max(...segments.map(s => s.max[i])))
 };
 cache.set(key, result);
 if (cache.size > 160) cache.delete(cache.keys().next().value);
 return result;
}
