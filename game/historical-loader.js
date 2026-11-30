import {designStats, validateDesign} from './design.js';
import {historicalBoats, makeHistoricalHull} from './historical-boats.js';

self.onmessage = ({data: id}) => {
  try {
    const ship = historicalBoats.find(ship => ship.id === id);
    if (!ship) throw Error('找不到这艘考古船的蓝图。');
    const design = validateDesign(makeHistoricalHull(ship));
    self.postMessage({design, stats: designStats(design)});
  } catch (error) {
    self.postMessage({error: error.message});
  }
};
