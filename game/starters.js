import {makeCurvedBoat} from './timber-design.js';
import {attachmentGraph} from './structure.js';
import {migrateBonds} from './bonds.js';
export function enableJoinery(d){if(!d.bondMode)migrateBonds(d,attachmentGraph(d));return d;}
export function makeJoineryBoat(){const d=makeCurvedBoat();d.name='曲木 · 手工接合海丝舟';return enableJoinery(d);}
