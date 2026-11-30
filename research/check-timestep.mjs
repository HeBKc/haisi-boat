import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { conditions, createComparisonTrial, sampleComparison } from './flood-comparison.js';

const scenario = process.argv[2];
assert.ok(['sealed', 'connected'].includes(scenario), '指定 sealed 或 connected');

const file = await readFile(new URL('../examples/interior-nanfeng.json', import.meta.url));
const baseline = JSON.parse(await readFile(new URL('./comparison-results-v1.json', import.meta.url), 'utf8'));
assert.equal(createHash('sha256').update(file).digest('hex'), baseline.blueprintSha256);
assert.deepEqual(conditions, baseline.conditions);

const run = createComparisonTrial(JSON.parse(file), scenario);
const refinedStep = conditions.step / 2;
const stepsPerSecond = Math.round(1 / refinedStep);
const samples = [sampleComparison(run)];
for (let tick = 1; tick <= conditions.duration * stepsPerSecond; tick++) {
  run.trial.step(refinedStep);
  if (tick % stepsPerSecond === 0) samples.push(sampleComparison(run));
}
assert.ok(samples.every(sample => sample.broken === 0));
assert.ok(samples.every(sample => Math.abs(sample.totalL - sample.sourceL - sample.neighborL) < 1e-7));
const original = baseline.scenarios[scenario];
assert.deepEqual(samples.map(sample => sample.second), original.map(sample => sample.second));
assert.deepEqual(samples[0], original[0]);

const volumes = ['sourceL', 'neighborL', 'totalL'];
const end = Object.fromEntries(volumes.map(key => {
  const standardL = original.at(-1)[key];
  const refinedL = samples.at(-1)[key];
  return [key, {
    standardL, refinedL, deltaL: refinedL - standardL,
    maxAbsoluteDeltaL: Math.max(...samples.map((sample, index) => Math.abs(sample[key] - original[index][key]))),
  }];
}));
if (scenario === 'sealed') assert.ok(samples.every(sample => sample.neighborL < .001));
else assert.ok(end.neighborL.refinedL > 5);
console.log(JSON.stringify({ scenario, steps: [conditions.step, refinedStep], blueprintSha256: baseline.blueprintSha256, end, samples }, null, 2));
