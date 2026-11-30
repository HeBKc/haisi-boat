import test from 'node:test';
import assert from 'node:assert/strict';
import {copy, designStats, partMass, validateDesign} from '../game/design.js';
import {createLoftDesign, layLoft, loftPatterns} from '../game/loft-design.js';
import {addCutter} from '../game/milling.js';
import {inspectSeams, repairSeams} from '../game/seams.js';
import {SeaTrial} from '../game/simulation.js';
import {attachmentGraph} from '../game/structure.js';

const keys = d => loftPatterns(d.lines).map(p => p.key);
const board = (d, key) => d.parts.find(p => p.id === d.lines.placed[key]);
function shell() {
 const d = createLoftDesign();
 layLoft(d, d.lines, keys(d));
 return d;
}

test('control points change actual displacement; staged planking keeps already built timbers', () => {
 const original = shell(), d = createLoftDesign();
 d.lines.stations[2].points[4] = [1.81, 2.33];
 const plan = keys(d), missing = 'port-0';
 layLoft(d, d.lines, plan.filter(key => key !== missing));
 assert.equal(d.parts.length, 15);
 board(d, 'port-1').name = '自制左舷板';
 const existing = copy(d.parts);
 layLoft(d, d.lines, [missing]);
 assert.deepEqual(d.parts.slice(0, 15), existing);
 assert.throws(() => layLoft(d, d.lines, [missing]), /尚未铺设/);
 assert.deepEqual(validateDesign(d).lines, d.lines);
 assert.equal(d.hull.enabled, false);
 assert.equal(attachmentGraph(d).groups.length, 1);
 assert.ok(designStats(d).enclosedVolume > designStats(original).enclosedVolume);
 const p = board(d, missing), scaled = {...p, scale: [1.2, .8, .7]};
 assert.ok(Math.abs(partMass(scaled, d.hull) / partMass(p, d.hull) - 1.2 * .8 * .7) < 1e-8);
});

test('an opened longitudinal loft seam is located and its actual replacement material seals the space', () => {
 const d = shell();
 const initial = inspectSeams(d);
 assert.equal(initial.leaks.length, 0);
 assert.ok(initial.actual.volume > 32);
 board(d, 'port-1').position[2] -= .06;
 const result = inspectSeams(d);
 assert.ok(result.actual.volume < 2);
 assert.ok(result.potential.volume > 32);
 assert.ok(result.leaks.some(s => s.width > .04 && s.length > 9));
 repairSeams(d, result.leaks);
 assert.equal(inspectSeams(d).leaks.length, 0);
 assert.ok(inspectSeams(d).actual.volume > 32);
});

test('loft stock takes a physical opening and accepts a repair at that location', () => {
 const d = shell(), p = board(d, 'starboard-0');
 const local = p.wood.loft[4];
 const center = local[0].map((_, i) => local.reduce((sum, point) => sum + point[i] / 4, 0));
 const original = partMass(p, d.hull);
 addCutter(d, p.id, {kind: 'through', center, size: [.09, .32, .09]});
 assert.ok(partMass(p, d.hull) < original);
 const report = inspectSeams(d);
 assert.equal(report.leaks.length, 1);
 assert.equal(report.leaks[0].opening, true);
 assert.ok(report.leaks[0].area > .006);
 repairSeams(d, report.leaks);
 assert.equal(inspectSeams(d).leaks.length, 0);
});

test('whole-seam wood pins keep the initial loft shell together during still-water trial', () => {
 const d = shell(), trial = new SeaTrial(d, {wind: 0, wave: 0});
 assert.ok(d.bonds.every(b => b.type === 'peg'));
 for (let i = 0; i < 360; i++) trial.step(1 / 60);
 assert.equal(trial.groups.length, 1);
 assert.equal(trial.broken.size, 0);
 assert.equal(trial.metrics.water, 0);
 assert.ok(trial.metrics.freeboard > 1);
});

test('import rejects crossed stock rings and invalid station ordering', () => {
 const d = shell(), malformed = copy(d), ring = malformed.parts[0].wood.loft[4];
 [ring[1], ring[3]] = [ring[3], ring[1]];
 assert.throws(() => validateDesign(malformed), /交叉/);
 d.lines.stations[1].x = d.lines.stations[0].x;
 assert.throws(() => validateDesign(d), /纵向截面/);
});
