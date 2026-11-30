import {makeDesign, makePart} from './design.js';
import {addTenon, addCutter} from './milling.js';

export function makeJoineryLesson(separation = 0) {
 const design = makeDesign('empty');
 design.hull.enabled = false;
 design.name = '木工练习 · 榫头与盲卯';
 design.bondMode = true;
 design.bonds = [];

 const tenon = makePart('beam', [.6 - separation, 0, 0]);
 tenon.name = '开榫方木';
 tenon.scale = [1, 4, 4];
 tenon.color = '#996d43';
 const receiver = makePart('beam', [4, 0, 0]);
 receiver.name = '带盲卯方木';
 receiver.scale = [1, 4, 4];
 receiver.color = '#bb935e';
 design.parts = [tenon, receiver];
 addTenon(design, tenon.id, {end: 1, length: .6, height: .48, width: .48});
 addCutter(design, receiver.id, {
  kind: 'pocket', center: [-1.7, .48, 0], size: [.62, .5, .5], label: '端面盲卯'
 });
 return design;
}
