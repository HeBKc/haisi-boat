import {cross, dot, unit} from './convex.js';
import {rotateVector} from './math.js';

const sub = (a, b) => a.map((x, i) => x - b[i]);
const lerp = (a, b, t = .5) => a.map((x, i) => x + (b[i] - x) * t);

function edge(part, start, end, inside) {
 const [ao, ai] = start, [bo, bi] = end;
 const a = lerp(ao, ai), b = lerp(bo, bi), tangent = sub(b, a);
 const through = sub(lerp(ai, bi), lerp(ao, bo));
 const normal = unit(cross(tangent, through));
 const thickness = Math.hypot(...through), distance2 = dot(tangent, tangent);
 if (distance2 < .0004 || thickness < .001 || Math.hypot(...normal) < .9) return null;
 const outward = dot(normal, sub(inside, lerp(a, b))) > 0 ? normal.map(x => -x) : normal;
 return {a, b, normal: outward, thickness, part: part.id, spans(point) {
  const t = Math.min(1, Math.max(0, dot(sub(point, a), tangent) / distance2));
  // The shared stock face uses the same diagonal as the convex decomposition.
  const diagonal = lerp(ao, bi, t);
  return [[lerp(ao, bo, t), diagonal], [diagonal, lerp(ai, bi, t)]];
 }};
}

export function loftBoundaries(part) {
 const rings = part.wood.loft.map(ring => ring.map(point =>
  rotateVector(point.map((x, i) => x * part.scale[i]), part.rotation).map((x, i) => x + part.position[i])));
 const edges = [];
 const add = (a, b, inside) => { const boundary = edge(part, a, b, inside); if (boundary) edges.push(boundary); };
 if (rings.length === 2) {
  // End boards run across the transom and have their thickness along X.
  const across = i => rings.map(ring => ring[i]);
  for (const i of [0, 2]) add(across(i), across(i + 1), lerp(...across(2 - i)));
  for (const i of [0, 1]) add(across(i), across(i + 2), lerp(...across(1 - i)));
 } else {
  for (let j = 0; j < rings.length - 1; j++) {
   const a = rings[j], b = rings[j + 1];
   for (const i of [0, 2]) add(a.slice(i, i + 2), b.slice(i, i + 2), lerp(a[2 - i], b[2 - i]));
  }
  for (const [end, next] of [[rings[0], rings[1]], [rings.at(-1), rings.at(-2)]]) {
   add(end.slice(0, 2), end.slice(2), lerp(next[0], next[2]));
  }
 }
 return edges;
}
