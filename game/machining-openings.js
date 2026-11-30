import {timberGeometry, scaledWood} from './timber-geometry.js';
import {solidComponents} from './milling-geometry.js';
import {partDimensions, makePart} from './design.js';
import {rotateVector} from './math.js';
import {cross, dot, unit} from './convex.js';
import {loftStock} from './loft-stock.js';

const toDesign = (part, point) => rotateVector(point, part.rotation)
 .map((x, i) => x + part.position[i]);

function contactPoint(removed, retained) {
 for (const solid of removed) {
  for (const face of solid.faces) {
   const center = [0, 1, 2].map(axis =>
    face.reduce((sum, id) => sum + solid.vertices[id][axis], 0) / face.length);
   if (retained.some(piece => piece.planes.every(p =>
     dot(center, p.normal) <= p.offset + 1e-7))) return center;
  }
 }
 return null;
}

function openingFrame(scaled, center, solids, size) {
 let normal = [0, 1, 0], u = [1, 0, 0], v = [0, 0, 1], thickness = size[1];
 if (scaled.loft) {
  if (scaled.loft.length === 2) {
   normal = [1, 0, 0];
   u = [0, 1, 0];
   thickness = size[0];
  } else {
   const x = center[0];
   const stock = loftStock(scaled.loft);
   const faces = stock.segments.filter(s => x >= s.min[0] && x <= s.max[0]).flatMap(s =>
    s.planes.filter((_, i) => s.kinds[i] === 'loft-outer'));
   const distance = p => Math.abs(dot(center, p.normal) - p.offset);
   const face = faces.reduce((near, p) => !near || distance(p) < distance(near) ? p : near, null);
   if (face) normal = face.normal;
   u = unit(u.map((n, i) => n - normal[0] * normal[i]));
   v = unit(cross(normal, u));
   const bay = Math.max(0, scaled.loft.findIndex(ring => ring[0][0] >= x) - 1);
   const rings = scaled.loft.slice(bay, bay + 2);
   const separation = rings.flatMap(ring => [0, 2].map(i =>
    Math.abs(dot(ring[i].map((a, k) => a - ring[i + 1][k]), normal))));
   thickness = separation.reduce((sum, t) => sum + t, 0) / separation.length;
  }
 }
 const projected = axis => {
  const coordinates = solids.flatMap(s => s.vertices.map(p => dot(p.map((a, i) => a - center[i]), axis)));
  return [Math.min(...coordinates), Math.max(...coordinates)];
 };
 const [u0, u1] = projected(u), [v0, v1] = projected(v);
 const length = Math.max(u1 - u0, v1 - v0), width = Math.min(u1 - u0, v1 - v0);
 const quad = [[u0, v0], [u0, v1], [u1, v1], [u1, v0]]
  .map(([a, b]) => center.map((value, i) => value + a * u[i] + b * v[i]));
 return {quad, normal, length, width, thickness};
}

// Match an opening to the wood removed by its cutters. A blind recess is
// rejected later by the water-path test if material still blocks either side.
export function machiningOpenings(design) {
 const result = [];
 for (const part of design.parts) {
  if (!['panel', 'beam'].includes(part.type) || !part.wood?.milling?.length) continue;
  const size = partDimensions(part, design.hull);
  const scaled = scaledWood(part), stock = timberGeometry(size, scaled);
  const removed = stock.removedSolids || [];
  for (const [index, ids] of solidComponents(removed).entries()) {
   const solids = ids.map(id => removed[id]);
   const volume = solids.reduce((sum, s) => sum + s.volume, 0);
   if (volume < 1e-8) continue;
   const contact = contactPoint(solids, stock.segments);
   if (!contact) continue;

   const center = [0, 1, 2].map(axis =>
    solids.reduce((sum, s) => sum + s.center[axis] * s.volume, 0) / volume);
   const {quad, normal, width, length, thickness} = openingFrame(scaled, center, solids, size);
   const patch = makePart('patch', part.position);
   patch.rotation = [...part.rotation];
   patch.name = ('加工开口补片 · ' + part.name).slice(0, 80);
   patch.density = 600;
   patch.color = '#af7f4c';
   patch.seal = {
    method: 'wood',
    solids: solids.map(s => ({
     vertices: s.vertices.map(v => [...v]),
     faces: s.faces.map(face => [...face])
    }))
   };
   result.push({
    id: 'opening-' + part.id + '-' + index,
    a: part.id,
    b: part.id,
    opening: true,
    repairable: solids.length <= 64,
    repairData: {part: patch, contacts: [{id: part.id, point: toDesign(part, contact)}]},
    width, length,
    area: volume / Math.max(.001, thickness),
    center: toDesign(part, center),
    segments: [{
     quad: quad.map(point => toDesign(part, point)), width, length, thickness,
     normal: rotateVector(normal, part.rotation)
    }]
   });
  }
 }
 return result;
}
