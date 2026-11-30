import {addBond, migrateBonds} from './bonds.js';
import {findBondContact} from './bond-contact.js';
import {copy, makeDesign, makePart, validateDesign} from './design.js';
import {defaultLines, sampleLines, validateLines} from './loft-lines.js';
import {loftStock} from './loft-stock.js';
import {attachmentGraph} from './structure.js';

const finishes = ['#74503b', '#926649', '#af8154', '#6f3c2d', '#be9b63', '#a67553'];
const sides = [['port', -1, '左舷'], ['starboard', 1, '右舷']];

function lining(points, thickness) {
 const full = [...points.slice(1).reverse().map(([y, z]) => [y, -z]), ...points];
 const normals = full.slice(1).map(([y, z], i) => {
  const dy = y - full[i][0], dz = z - full[i][1], length = Math.hypot(dy, dz);
  return [dz / length, -dy / length];
 });
 return full.slice(points.length - 1).map(([y, z], index) => {
  const i = index + points.length - 1, a = normals[i - 1], b = normals[i] || a;
  const divisor = 1 + a[0] * b[0] + a[1] * b[1];
  if (divisor < .2) throw Error('龙骨或舭角过尖，请拉开相邻控制点');
  return [y + thickness * (a[0] + b[0]) / divisor, index ? z + thickness * (a[1] + b[1]) / divisor : 0];
 });
}

function pattern(key, name, color, rings) {
 const points = rings.flat();
 const origin = [0, 1, 2].map(i => {
  const axis = points.map(p => p[i]);
  return (Math.min(...axis) + Math.max(...axis)) / 2;
 });
 const loft = rings.map(ring => ring.map(p => p.map((v, i) => v - origin[i])));
 const geometry = loftStock(loft);
 return {key, name, color, origin, loft, volume: geometry.volume};
}

export function loftPatterns(lines) {
 validateLines(lines);
 const sections = sampleLines(lines).map(s => ({...s, lining: lining(s.points, lines.thickness)}));
 const courses = sections[0].points.length - 1;
 const planks = [];
 for (const [id, sign, name] of sides) {
  for (let i = 0; i < courses; i++) {
   const rings = sections.map(({x, points, lining}) => [points[i], lining[i], points[i + 1], lining[i + 1]]
    .map(([y, z]) => [x, y, sign * z]));
   planks.push(pattern(id + '-' + i, name + ' · 第 ' + (i + 1) + ' 道板', finishes[i], rings));
  }
 }
 for (const [id, s, sign, name] of [['stern', sections[0], -1, '艉'], ['bow', sections.at(-1), 1, '艏']]) {
  const xs = [s.x, s.x + sign * lines.thickness].sort((a, b) => a - b);
  for (let i = 0; i < courses; i++) {
   // The first end board keeps a small flat at the very tip of the V.
   const rings = xs.map(x => [s.points[i], s.points[i + 1]].flatMap(([y, z]) =>
    [[x, y, -Math.max(.009, z)], [x, y, Math.max(.009, z)]]));
   planks.push(pattern(id + '-' + i, name + '封板 · 第 ' + (i + 1) + ' 道', finishes[i], rings));
  }
 }
 return planks;
}

export function createLoftDesign(lines = defaultLines()) {
 const d = makeDesign('empty');
 d.hull.enabled = false;
 d.name = '南风 · 放样船台';
 d.lines = {...copy(lines), placed: {}};
 return d;
}

function neighborKeys(key) {
 const [side, index] = key.split('-');
 const row = Number(index), neighbors = [`${side}-${row - 1}`, `${side}-${row + 1}`];
 if (side === 'port' || side === 'starboard') {
  neighbors.push(`bow-${row}`, `stern-${row}`, `bow-${row + 1}`, `stern-${row + 1}`);
  if (!row) neighbors.push(side === 'port' ? 'starboard-0' : 'port-0');
 } else {
  neighbors.push(`port-${row}`, `starboard-${row}`, `port-${row - 1}`, `starboard-${row - 1}`);
 }
 return neighbors;
}

// Lay selected patterns into an existing draft, without altering previously laid timber.
export function layLoft(d, lines, keys, method = 'peg') {
 if (d.hull.enabled !== false) throw Error('放样船板需要关闭参数化主船壳');
 const next = copy(d), available = loftPatterns(lines);
 const placed = Object.fromEntries(Object.entries(d.lines?.placed || {}).filter(([, id]) => d.parts.some(p => p.id === id)));
 const pending = available.filter(p => keys.includes(p.key) && !placed[p.key]);
 if (!pending.length) throw Error('请选择尚未铺设的船板');
 if (next.parts.length + pending.length > 300) throw Error('下料后超过 300 个部件上限');
 if (!next.bondMode) migrateBonds(next, attachmentGraph(next));
 for (const item of pending) {
  const p = makePart('panel', item.origin);
  p.name = item.name;
  p.color = item.color;
  p.wood = {bend: [0, 0], taper: [1, 1], loft: item.loft};
  placed[item.key] = p.id;
  next.parts.push(p);
 }
 if (method) {
  const seen = new Set();
  for (const {key} of pending) for (const neighbor of neighborKeys(key)) {
   const a = placed[key], b = placed[neighbor];
   if (!b) continue;
   const pair = [a, b].sort().join('|');
   if (seen.has(pair)) continue;
   seen.add(pair);
   const contact = findBondContact(next, a, b, method, {wholeSeam: true});
   const acrossCourses = Math.abs(Number(key.at(-1)) - Number(neighbor.at(-1))) === 1 &&
    key.split('-')[0] !== neighbor.split('-')[0];
   if (contact && (!acrossCourses || contact.area >= .01)) addBond(next, a, b, {...contact, type: method});
  }
 }
 next.lines = {...copy(lines), placed};
 next.hull.length = Math.max(6, lines.stations.at(-1).x - lines.stations[0].x);
 validateDesign(next);
 Object.assign(d, next);
 return pending.map(p => placed[p.key]);
}
