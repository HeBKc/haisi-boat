import {cross, dot, polyhedron, unit} from './convex.js';
import {prismFromTriangle} from './patch-geometry.js';

export const MAX_SAIL_ROWS = 14;
export const SAIL_THICKNESS = .06;
const axes = [0, 1, 2], unitScale = [1, 1, 1];
const add = (a, b) => a.map((v, i) => v + b[i]);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const mul = (v, k) => v.map(x => x * k);
const mix = (a, b, t) => a + (b - a) * t;
const cache = new Map();
const contactCache = new WeakMap();

export function defaultSail() {
 const rows=[
  {y:0,luff:0,leech:5.42,camber:.061,twist:0},
  {y:1.45,luff:.05,leech:5.60,camber:.082,twist:2},
  {y:3.3,luff:.11,leech:5.4,camber:.096,twist:5},
  {y:5.0,luff:.16,leech:4.84,camber:.084,twist:8},
  {y:6.1,luff:.18,leech:3.91,camber:.066,twist:11},
  {y:7,luff:.20,leech:2.05,camber:.043,twist:14},
 ];
 const battens=[rows[0]];
 for(let i=1;i<rows.length;i++)battens.push(interpolateSailRow(rows[i-1],rows[i],.5),rows[i]);
 return {rows:battens,headRise:1.04};
}

export function validateSail(rig) {
 if (!rig || !Array.isArray(rig.rows) || rig.rows.length < 2 || rig.rows.length > MAX_SAIL_ROWS ||
     (rig.face !== undefined && ![-1, 1].includes(rig.face))) throw Error(`帆型需要 2–${MAX_SAIL_ROWS} 道帆骨`);
 const within = (x, a, b) => Number.isFinite(x) && x >= a && x <= b;
 if(rig.headRise!==undefined&&!within(rig.headRise,0,2.5))throw Error('帆顶扬角超出范围');
 if(rig.clearance!==undefined&&!within(rig.clearance,0,1.5))throw Error('帆面离桅距离超出范围');
 let y = -.12;
 for (const row of rig.rows) {
  if (!row || !within(row.y, 0, 20) || row.y - y < .12 - 1e-8 ||
      !within(row.luff, -6, 12) || !within(row.leech, -5.92, 22) || row.leech - row.luff < .08 - 1e-8 ||
      !within(row.camber, 0, .24) || !within(row.twist, -35, 35)) throw Error('帆骨位置、弧深或扭角超出范围');
  y = row.y;
 }
 if (rig.rows[0].y !== 0 || rig.rows[0].luff !== 0) throw Error('首道帆骨的前角固定为帆的转轴');
 return rig;
}

export function interpolateSailRow(a, b, t) {
 return {y: mix(a.y, b.y, t), luff: mix(a.luff, b.luff, t), leech: mix(a.leech, b.leech, t),
  camber: mix(a.camber, b.camber, t), twist: mix(a.twist, b.twist, t)};
}

export function sailPoint(row, u, scale = unitScale, face = 1) {
 const chord = row.leech - row.luff;
 const depth = row.camber * Math.sin(Math.PI * u);
 const angle = row.twist * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
 return [(row.luff + chord * (u * c + depth * s)) * scale[0], row.y * scale[1],
  face * chord * (depth * c - u * s) * scale[2]];
}

export function rigSailPoint(rig,row,u,scale=unitScale){
 const point=sailPoint(row,u,scale,rig.face);
 point[0]+=(rig.clearance||0)*scale[0];
 point[1]+=(rig.headRise||0)*u*(row.y/rig.rows.at(-1).y)**2*scale[1];
 return point;
}

function triangle(a, b, c) {
 const normal = cross(sub(b, a), sub(c, a));
 return {area: Math.hypot(...normal) / 2, normal, center: mul(add(add(a, b), c), 1 / 3)};
}

export function sailGeometry(rig, scale = unitScale) {
 const key = JSON.stringify([rig, scale]);
 if (cache.has(key)) return cache.get(key);
 const {rows} = rig, resolution = 14, height = rows.at(-1).y;
 const sections = [rows[0]], positions = [], uv = [], indices = [], panels = [];
 for (let i = 1; i < rows.length; i++) {
  const a = rows[i - 1], b = rows[i];
  for (const t of [1 / 3, 2 / 3, 1]) sections.push(interpolateSailRow(a, b, t));
 }
 const at = (row, u) => rigSailPoint(rig, row, u, scale);
 const grid = sections.map(row => Array.from({length: resolution + 1}, (_, i) => at(row, i / resolution)));
 grid.forEach((row, j) => row.forEach((p, i) => { positions.push(...p); uv.push(i / resolution, sections[j].y / height); }));
 let area = 0, center = [0, 0, 0];
 for (let j = 0; j < grid.length - 1; j++) for (let i = 0; i < resolution; i++) {
  const offset = j * (resolution + 1) + i, next = offset + resolution + 1;
  indices.push(offset, offset + 1, next, offset + 1, next + 1, next);
  for (const [a, b, c] of [[grid[j][i], grid[j][i + 1], grid[j + 1][i]], [grid[j][i + 1], grid[j + 1][i + 1], grid[j + 1][i]]]) {
   const patch = triangle(a, b, c);
   area += patch.area;
   center = add(center, mul(patch.center, patch.area));
  }
 }
 for (let j = 1; j < sections.length; j++) {
  const a = sections[j - 1], b = sections[j], low = grid[j - 1], high = grid[j];
  const first = triangle(low[0], low.at(-1), high[0]), second = triangle(low.at(-1), high.at(-1), high[0]);
  panels.push({area: first.area + second.area, normal: unit(add(first.normal, second.normal)),
   center: at(interpolateSailRow(a, b, .5), .35), camber: Math.min(.35,(a.camber + b.camber) / 2 * scale[2] / scale[0])});
 }
 const thickness = SAIL_THICKNESS * scale[2];
 const min = axes.map(i => Math.min(...grid.flat().map(p => p[i])) - (i === 2 ? thickness / 2 : 0));
 const max = axes.map(i => Math.max(...grid.flat().map(p => p[i])) + (i === 2 ? thickness / 2 : 0));
 const planArea = panels.reduce((sum, p) => sum + p.area, 0);
 const result = {positions, uv, indices, area, planArea, min, max, center: mul(center, 1 / area), panels,
  aspect: ((height+(rig.headRise||0))*scale[1]) ** 2 / planArea,
  battens: rows.map(row => Array.from({length: resolution + 1}, (_, i) => at(row, i / resolution))),
  hems: [grid.map(row => row[0]), grid.map(row => row.at(-1))], thickness};
 cache.set(key, result);
 if (cache.size > 96) cache.delete(cache.keys().next().value);
 return result;
}

// Thin cloth panels supply assembly contact faces, while the sail can turn freely in sea trial.
export function sailContactSolids(geometry) {
 if (contactCache.has(geometry)) return contactCache.get(geometry);
 const {battens, thickness} = geometry, solids = [];
 for (let i = 1; i < battens.length; i++) {
  const a = battens[i - 1], b = battens[i];
  for (const [j, k] of [[0, 5], [5, 10], [10, 14]]) for (const tri of [[a[j], a[k], b[j]], [a[k], b[k], b[j]]]) {
   const prism = prismFromTriangle(tri, unit(triangle(...tri).normal), thickness);
   if (prism) solids.push(polyhedron(prism.vertices, prism.faces));
  }
 }
 contactCache.set(geometry, solids);
 return solids;
}

export function aeroForce(panel, normal, apparentWind, aspect, exposed) {
 const speed = Math.hypot(...apparentWind);
 if (speed < .001 || exposed <= 0) return [0, 0, 0];
 const flow = mul(apparentWind, 1 / speed);
 const projection = Math.max(-1, Math.min(1, dot(flow, normal)));
 const sin = Math.abs(projection), cos = Math.sqrt(1 - sin ** 2);
 const stall = 1 - .55 * sin ** 2;
 const cl = 2.2 * sin * cos * stall * (1 + 1.8 * panel.camber) * aspect / (aspect + 1.7);
 const cd = .035 + .92 * sin ** 2 + cl ** 2 / (Math.PI * Math.max(.35, aspect) * .78);
 const liftDirection = mul(unit(sub(normal, mul(flow, projection))), Math.sign(projection));
 const q = .5 * 1.225 * speed ** 2 * panel.area * exposed;
 return mul(add(mul(liftDirection, cl), mul(flow, cd)), q);
}
