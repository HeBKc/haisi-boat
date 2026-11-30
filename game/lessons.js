import { makeRigSailer } from './rig-starter.js';
import { makeTimberSailer } from './timber-design.js';
import { historicalBoats, makeHistoricalHull } from './historical-boats.js';

export const lessons = [
  { id: 'bulkhead', title: '一道舱壁，两处空间', topic: '船内放样', summary: '沿船板放样、安装舱壁，再检查空间如何被分隔。' },
  { id: 'seam', title: '出海前找出漏缝', topic: '船底检修', summary: '定位可疑接缝，填入实际材料，再用检查确认修补。' },
  { id: 'flood', title: '相邻舱会进水吗', topic: '破损对照', summary: '先预测，再在相同外板破损下比较舱壁密封与连通。' },
  { id: 'wando', title: '贯梁与盲式桅槽', topic: '莞岛船木作', summary: '定位真实榫眼和底板盲槽，检查构造是否贯穿船壳。' },
];

export function makeLeakPractice() {
  const design = makeTimberSailer();
  design.name = '船底检修 · 漏缝练习舟';
  design.parts.find(part => part.name === '船底板 3').position[2] += .03;
  return design;
}

export function lessonStarter(id, loadInterior) {
  if (id === 'flood') return loadInterior();
  if (id === 'seam') return makeLeakPractice();
  if (id === 'wando') return makeHistoricalHull(historicalBoats.find(ship => ship.id === 'wando'));
  const design = makeRigSailer({ sailClearance: .42 });
  design.name = '船内放样 · 舱壁练习舟';
  return design;
}

export {lessonProgress,saveLesson} from './lesson-progress.js';
