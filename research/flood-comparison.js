import { SeaTrial } from '../game/simulation.js';

export const conditions = Object.freeze({
  wind: 0, windAngle: 0, wave: 0, step: 1 / 60,
  duration: 16, outsideArea: .055, passageArea: .04,
  breachStation: -1.775,
  passagePoint: Object.freeze([0, .36, .15]),
});

// A conceptual hydraulic passage with a closed/open boundary. The same
// blueprint is used for both conditions, including all the dry mass.
export function createComparisonTrial(design, mode) {
  if (!['intact', 'sealed', 'connected'].includes(mode)) throw Error('未知试验条件');
  const { wind, windAngle, wave, breachStation, outsideArea, passagePoint, passageArea } = conditions;
  const trial = new SeaTrial(design, { wind, windAngle, wave });
  const chambers = trial.timber.chambers.filter(chamber => !chamber.openTop)
    .sort((a, b) => a.center[0] - b.center[0]);
  if (chambers.length !== 2 || trial.seamHoles.length || trial.seamTransfers.length) {
    throw Error('试验蓝图应有两个未连通且无外漏的封闭舱');
  }
  const [source, neighbor] = chambers;
  const owner = design.lines.placed['port-0'];
  const plank = design.parts.find(part => part.id === owner);
  const ring = plank.wood.loft.find(([point]) => Math.abs(point[0] - breachStation) < 1e-6);
  if (!ring) throw Error('未找到指定的外板破损站位');
  // The lower and upper exterior vertices share an exterior edge at this station.
  const outsidePoint = ring[0].map((coordinate, axis) => (coordinate + ring[2][axis]) / 2 + plank.position[axis]);
  if (mode !== 'intact') {
    if (!trial.hole(outsidePoint, outsideArea, owner) || trial.timberHoles[0].cavity !== source.id) {
      throw Error('外板破损未定位到目标舱');
    }
    if (trial.world(outsidePoint, owner)[1] >= 0) throw Error('外板破损超出初始静水面');
  }
  if (mode === 'connected') {
    if (!source.contains([-.3, ...passagePoint.slice(1)]) || !neighbor.contains([.3, ...passagePoint.slice(1)])) {
      throw Error('连通口两侧未对准两个下层舱');
    }
    trial.seamTransfers.push({ a: source.id, b: neighbor.id, local: passagePoint, owner: source.owner, area: passageArea });
  }
  return { trial, source, neighbor, outsidePoint };
}

export function sampleComparison({ trial, source, neighbor }) {
  return {
    second: Math.round(trial.time * 1e6) / 1e6,
    sourceL: (trial.timberWater.get(source.id) || 0) * 1000,
    neighborL: (trial.timberWater.get(neighbor.id) || 0) * 1000,
    totalL: trial.metrics.water * 1000,
    massKg: trial.metrics.mass,
    buoyancyN: trial.metrics.buoyancy,
    heelDeg: trial.metrics.heel,
    trimDeg: trial.metrics.trim,
    broken: trial.broken.size,
  };
}
