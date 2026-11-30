export const MAX_LOFT_STATIONS = 9;
export const MAX_LOFT_COURSES = 6;

export function defaultLines() {
 return {
  thickness: .11,
  stations: [
   {x: -5.2, points: [[.64, 0], [.87, .38], [1.14, .57], [1.48, .68], [1.92, .74]]},
   {x: -3.05, points: [[.18, 0], [.38, 1.02], [.72, 1.45], [1.15, 1.67], [1.70, 1.76]]},
   {x: -.50, points: [[0, 0], [.22, 1.32], [.57, 1.80], [1.06, 2.06], [1.69, 2.12]]},
   {x: 2.65, points: [[.14, 0], [.38, 1.03], [.70, 1.46], [1.23, 1.70], [1.87, 1.79]]},
   {x: 5.2, points: [[.91, 0], [1.18, .24], [1.52, .37], [2.02, .43], [2.54, .51]]}
  ]
 };
}

export function validateLines(lines) {
 const finite = (x, min, max) => Number.isFinite(x) && x >= min && x <= max;
 const stations = lines?.stations, levels = stations?.[0]?.points?.length;
 if (!Array.isArray(stations) || stations.length < 3 || stations.length > MAX_LOFT_STATIONS ||
     !Number.isInteger(levels) || levels < 3 || levels > MAX_LOFT_COURSES + 1 ||
     !finite(lines.thickness, .045, .25)) throw Error('型线截面、板带数量或厚度超出范围');
 for (let i = 0; i < stations.length; i++) {
  const s = stations[i];
  if (!finite(s?.x, -22, 22) || (i > 0 && s.x - stations[i - 1].x < .25 - 1e-8) ||
      !Array.isArray(s.points) || s.points.length !== levels) throw Error('纵向截面至少间隔 0.25 m');
  for (let j = 0; j < levels; j++) {
   const p = s.points[j];
   if (!Array.isArray(p) || p.length !== 2 || !finite(p[0], -2, 8) ||
       (j === 0 ? p[1] !== 0 : !finite(p[1], .08, 8) || p[0] - s.points[j - 1][0] < .12 - 1e-8)) {
    throw Error('横剖面控制点须自龙骨向上排列，高差至少 0.12 m');
   }
  }
 }
 if (stations.at(-1).x - stations[0].x < 3) throw Error('放样船壳至少长 3 m');
 if (lines.placed !== undefined && (!lines.placed || typeof lines.placed !== 'object' || Array.isArray(lines.placed) ||
     Object.entries(lines.placed).length > 24 || Object.entries(lines.placed).some(([key, id]) =>
      !/^(port|starboard|stern|bow)-[0-5]$/.test(key) || typeof id !== 'string' || !/^[\w-]{1,90}$/.test(id)))) {
  throw Error('放样船板记录无效');
 }
 return lines;
}

function between(stations, left, level, axis, t) {
 const a = stations[left], b = stations[left + 1], span = b.x - a.x;
 const y = a.points[level][axis], z = b.points[level][axis], m = (z - y) / span;
 const slope = (other, current) => {
  if (!other) return m;
  const distance = current.x - other.x;
  const adjacent = (current.points[level][axis] - other.points[level][axis]) / distance;
  return adjacent * m > 0 ? (Math.abs(distance) + span) / (Math.abs(distance) / adjacent + span / m) : 0;
 };
 const m0 = slope(stations[left - 1], a), m1 = slope(stations[left + 2], b);
 const t2 = t * t, t3 = t2 * t;
 return (2 * t3 - 3 * t2 + 1) * y + (t3 - 2 * t2 + t) * span * m0 +
  (-2 * t3 + 3 * t2) * z + (t3 - t2) * span * m1;
}

export function interpolateStation(stations, left, t = .5) {
 const a = stations[left], b = stations[left + 1];
 const points = a.points.map((_, i) => [0, 1].map(axis => between(stations, left, i, axis, t)));
 // A common linear interpolation keeps the section ordered at very tight chines.
 const ordered = points.every((p, i) => !i || p[0] - points[i - 1][0] >= .12 - 1e-8);
 return {x: a.x * (1 - t) + b.x * t, points: ordered ? points :
  a.points.map((p, i) => p.map((v, j) => v * (1 - t) + b.points[i][j] * t))};
}

export function sampleLines(lines) {
 return lines.stations.flatMap((s, i, all) => i === all.length - 1 ? [s] : [s, interpolateStation(all, i)]);
}
