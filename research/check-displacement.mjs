import assert from 'node:assert/strict';
import { makeDesign, makePart, partDimensions } from '../game/design.js';
import { SeaTrial } from '../game/simulation.js';

const results = [];
for (const density of [110, 300]) {
  const design = makeDesign('empty');
  design.hull.enabled = false;
  const box = makePart('float', [0, 0, 0]);
  box.density = density;
  design.parts = [box];
  const trial = new SeaTrial(design, { wind: 0, windAngle: 0, wave: 0 });
  const [length, height, width] = partDimensions(box, design.hull);
  const massKg = length * height * width * density;
  const expectedM3 = massKg / 1025;
  const expectedDraftM = expectedM3 / (length * width);
  for (let tick = 0; tick < 600; tick++) trial.step(1 / 60);
  const simulatedDraftM = -trial.world(box.position, box.id)[1];
  const simulatedM3 = trial.metrics.buoyancy / (1025 * 9.81);
  const errorM3 = simulatedM3 - expectedM3;
  const { heel: heelDeg, trim: trimDeg } = trial.metrics;
  assert.ok(Math.abs(errorM3 / expectedM3) < .01);
  assert.ok(Math.abs(simulatedDraftM - expectedDraftM) < .005);
  assert.ok(Math.abs(heelDeg) < .1 && Math.abs(trimDeg) < .1);
  results.push({ density, length, width, height, massKg, expectedM3, simulatedM3, errorM3, expectedDraftM, simulatedDraftM, heelDeg, trimDeg });
}
assert.ok(results[1].simulatedDraftM > results[0].simulatedDraftM);
console.log(JSON.stringify(results, null, 2));
