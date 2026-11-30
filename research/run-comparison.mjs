import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { conditions, createComparisonTrial, sampleComparison } from './flood-comparison.js';

const file = await readFile(new URL('../examples/interior-nanfeng.json', import.meta.url));
const design = JSON.parse(file);
const scenarios = {};
let outsidePoint;
const stepsPerSecond = Math.round(1 / conditions.step);
for (const mode of ['intact', 'sealed', 'connected']) {
  const run = createComparisonTrial(design, mode);
  outsidePoint = run.outsidePoint;
  const samples = [sampleComparison(run)];
  for (let tick = 1; tick <= conditions.duration * stepsPerSecond; tick++) {
    run.trial.step(conditions.step);
    if (tick % stepsPerSecond === 0) samples.push(sampleComparison(run));
  }
  assert.ok(samples.every(sample => sample.broken === 0));
  scenarios[mode] = samples;
  console.error(mode, samples.at(-1));
}
const last = mode => scenarios[mode].at(-1);
assert.deepEqual(scenarios.sealed[0], scenarios.connected[0]);
assert.ok(scenarios.intact.every(sample => sample.totalL < .001));
assert.ok(last('sealed').sourceL > 0);
assert.ok(scenarios.sealed.every(sample => sample.neighborL < .001));
assert.ok(last('connected').neighborL >= 5, '相邻舱进水量应达到最低可观察值 5 升');
console.log(JSON.stringify({ blueprintSha256: createHash('sha256').update(file).digest('hex'), conditions, outsidePoint, scenarios }, null, 2));
