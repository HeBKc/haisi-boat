import {sampleLines} from './loft-lines.js';

const fmt = value => Number(value.toFixed(2));
const points = list => list.map(p => p.map(fmt).join(',')).join(' ');
const path = (list, classes, closed = false) =>
 `<polyline class="${classes}" points="${points(closed ? [...list, list[0]] : list)}"/>`;
const dot = ([x, y], station, level, active) =>
 `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${active ? 6 : 4}" class="loft-handle${active ? ' active' : ''}" data-loft-station="${station}" data-loft-level="${level}"/>`;

function grid(min, max, spacing, draw) {
 let result = '';
 for (let v = Math.ceil(min / spacing) * spacing; v <= max + 1e-8; v += spacing) result += draw(v);
 return result;
}

function projection(width, height, minX, maxX, minY, maxY, equal = false) {
 const rangeX = maxX - minX, rangeY = maxY - minY;
 let sx = (width - 62) / rangeX, sy = (height - 48) / rangeY;
 if (equal) sx = sy = Math.min(sx, sy);
 const ox = width / 2 - (minX + maxX) / 2 * sx;
 const oy = height / 2 + (minY + maxY) / 2 * sy;
 const project = (x, y) => [ox + x * sx, oy - y * sy];
 const unproject = (x, y) => [(x - ox) / sx, (oy - y) / sy];
 const spacing = scale => [ .25, .5, 1, 2, 5, 10 ].find(n => n * scale >= 24) || 20;
 const backdrop = grid(minX, maxX, spacing(sx), x => {
  const [px] = project(x, 0);
  return `<line x1="${px}" x2="${px}" y1="12" y2="${height - 22}"/><text x="${px}" y="${height - 8}" text-anchor="middle">${fmt(x)}</text>`;
 }) + grid(minY, maxY, spacing(sy), y => {
  const [, py] = project(0, y);
  return `<line class="${Math.abs(y) < 1e-8 ? 'datum' : ''}" x1="30" x2="${width - 12}" y1="${py}" y2="${py}"/><text x="24" y="${py + 3}" text-anchor="end">${fmt(y)}</text>`;
 });
 return {project, unproject, backdrop: `<g class="loft-grid">${backdrop}</g>`};
}

export function loftFrames(lines) {
 const {stations} = lines, left = stations[0].x, right = stations.at(-1).x;
 const profile = stations.flatMap(s => s.points), span = right - left;
 const y0 = Math.min(0, ...profile.map(p => p[0])), y1 = Math.max(...profile.map(p => p[0]));
 const beam = Math.max(...profile.map(p => p[1]));
 const padding = span * .075;
 return {
  plan: projection(640, 230, left - padding, right + padding, -beam * 1.2, beam * 1.2),
  side: projection(640, 215, left - padding, right + padding, y0 - .32, y1 + .55),
  body: projection(400, 272, -beam * 1.18, beam * 1.18, y0 - .35, y1 + .38, true)
 };
}

export function drawLoft(lines, station, level, frames) {
 const {stations} = lines, sampled = sampleLines(lines), top = stations[0].points.length - 1;
 const longitudinal = (view, axis) => {
  const {project, backdrop} = frames[view];
  const curve = (n, sign = 1) => sampled.map(s => project(s.x, s.points[n][axis] * sign));
  const outline = [...curve(top), ...(view === 'plan' ? curve(top, -1) : curve(0)).reverse()];
  const courseLines = stations[0].points.map((_, i) => path(curve(i), i === level ? 'selected-line' : 'loft-line') +
   (view === 'plan' && i > 0 ? path(curve(i, -1), 'loft-line reflected') : '')).join('');
  const stationLines = stations.map((s, i) => path(view === 'plan' ?
   [project(s.x, -s.points[top][1]), project(s.x, s.points[top][1])] :
   [project(s.x, s.points[0][0]), project(s.x, s.points[top][0])], i === station ? 'loft-station current' : 'loft-station')).join('');
  const handles = stations.map((s, i) => {
   const visible = i === station ? s.points.map((_, j) => j) : [top];
   return visible.map(j => dot(project(s.x, s.points[j][axis]), i, j, i === station && j === level)).join('');
  }).join('');
  return backdrop + path(outline, 'loft-fill', true) + stationLines + courseLines + handles;
 };

 const {project, backdrop} = frames.body;
 const crossSection = (s, sign) => s.points.map(([y, z]) => project(z * sign, y));
 const selected = stations[station], starboard = crossSection(selected, 1), port = crossSection(selected, -1);
 const outline = [...port.reverse(), ...starboard.slice(1)];
 const others = stations.map((s, i) => i === station ? '' :
  path(crossSection(s, -1).reverse().concat(crossSection(s, 1).slice(1)), 'loft-station reflected')).join('');
 const body = backdrop + path(outline, 'loft-fill', true) + others + path(outline, 'selected-line') +
  starboard.map((p, j) => dot(p, station, j, j === level)).join('');
 return {plan: longitudinal('plan', 1), side: longitudinal('side', 0), body};
}

export function drawLoftPerspective(lines, placed, selection) {
 const sampled = sampleLines(lines), profiles = [], courseCount = sampled[0].points.length - 1;
 const project = ([x, y, z]) => [.93 * x + .55 * z, -.18 * x + .28 * z - .98 * y];
 for (const [side, sign] of [['port', -1], ['starboard', 1]]) for (let i = 0; i < courseCount; i++) {
  for (let j = 0; j < sampled.length - 1; j++) {
   const a = sampled[j], b = sampled[j + 1];
   const corners = [[a, i], [b, i], [b, i + 1], [a, i + 1]].map(([s, row]) => [s.x, s.points[row][0], s.points[row][1] * sign]);
   profiles.push({corners, key: `${side}-${i}`, row: i, shade: sign < 0 ? .48 : 1});
  }
 }
 for (const [side, end] of [['stern', sampled[0]], ['bow', sampled.at(-1)]]) for (let i = 0; i < courseCount; i++) {
  const corners = [[i, -1], [i, 1], [i + 1, 1], [i + 1, -1]].map(([row, sign]) => [end.x, end.points[row][0], end.points[row][1] * sign]);
  profiles.push({corners, key: `${side}-${i}`, row: i, shade: side === 'bow' ? .64 : .84});
 }
 const flat = profiles.flatMap(p => p.corners.map(project));
 const bound = i => flat.reduce(([lo, hi], p) => [Math.min(lo, p[i]), Math.max(hi, p[i])], [Infinity, -Infinity]);
 const [left, right] = bound(0), [top, bottom] = bound(1);
 const scale = Math.min(348 / (right - left), 117 / (bottom - top));
 const inView = p => project(p).map((v, i) => (v - (i ? (top + bottom) / 2 : (left + right) / 2)) * scale + (i ? 68 : 200));
 const depth = ({corners}) => corners.reduce((sum, [x, y, z]) => sum - .5 * x + .3 * y + z, 0);
 return profiles.sort((a, b) => depth(a) - depth(b)).map(({corners, key, row, shade}) =>
  `<polygon points="${points(corners.map(inView))}" data-loft-pattern="${key}" class="loft-preview-board${placed[key] ? ' laid' : ''}${selection.has(key) ? ' queued' : ''}" style="--shade:${shade};--hue:${28 + row * 5}"/>`).join('');
}
