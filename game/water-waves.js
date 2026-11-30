import { spectralHeight } from './spectral-ocean.js';

const standard = [
  [.16, .07, 1.15, .58], [-.12, .27, 1.65, .28], [.47, .35, 2.1, .14],
];
// Wavenumber, angle from the wind, relative height. Frequency uses deep-water dispersion.
const spectrum = [
  [.14, -.16, .34], [.21, .32, .23], [.32, -.55, .16], [.46, .75, .11],
  [.73, -.85, .075], [1.08, .13, .055], [1.63, 1.1, .03],
];
const cache = new WeakMap();
const noTerms=Object.freeze([]);

export function waveTerms(environment) {
  if(environment.oceanModel==='spectrum')return noTerms;
  if (environment.waterModel !== 'fine') return standard;
  const angle = environment.windAngle || 0;
  const current = cache.get(environment);
  if (current?.angle === angle) return current.terms;
  const heading = angle * Math.PI / 180;
  const terms = spectrum.map(([number, spread, weight]) => [
    number * Math.cos(heading + spread), number * Math.sin(heading + spread),
    Math.sqrt(9.81 * number), weight,
  ]);
  cache.set(environment, { angle, terms });
  return terms;
}

export function wave(x, z, time, environment) {
  if(environment.oceanModel==='spectrum')return spectralHeight(environment,x,z,time);
  if(environment.wave===0)return 0;
  if (environment.waterModel !== 'fine') {
    return environment.wave * (.58 * Math.sin(x*.16+z*.07-time*1.15) +
      .28 * Math.sin(z*.27-x*.12-time*1.65) + .14 * Math.sin(x*.47+z*.35-time*2.1));
  }
  let height = 0;
  for (const [kx, kz, frequency, weight] of waveTerms(environment)) {
    height += weight * Math.sin(kx * x + kz * z - frequency * time);
  }
  return environment.wave * height;
}

export function openingFlow(area, outside, inside, height, fine) {
  const rate = difference => Math.sign(difference) * Math.sqrt(19.62 * Math.abs(difference));
  if (!fine) return .62 * area * rate(Math.max(0, outside - height) - Math.max(0, inside - height));
  const offset = Math.sqrt(area / Math.PI) * .65;
  const strip = y => rate(Math.max(0, outside - y) - Math.max(0, inside - y));
  return .62 * area * (.23 * strip(height - offset) + .54 * strip(height) + .23 * strip(height + offset));
}

// Integrate a rectangular opening across its vertical extent.
export function rangedOpeningFlow(area, outside, inside, bottom, top) {
  if(outside===inside)return 0;
  if(top-bottom<1e-7)return openingFlow(area,outside,inside,bottom,false);
  const high=Math.max(outside,inside),low=Math.min(outside,inside);
  const submerged=Math.max(0,Math.min(top,low)-bottom);
  const start=Math.max(bottom,low),end=Math.min(top,high);
  const partial=end>start?2/3*((high-start)**1.5-(high-end)**1.5):0;
  const full=submerged>0?submerged*Math.sqrt(high-low):0;
  return Math.sign(outside-inside)*.62*area*Math.sqrt(19.62)*(full+partial)/(top-bottom);
}
