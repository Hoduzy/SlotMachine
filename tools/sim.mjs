// node tools/sim.mjs [판수] [기한번호(0=첫 기한)]
import { simulate } from '../js/sim.js';
const runs = Number(process.argv[2]) || 10000, idx = Number(process.argv[3]) || 0;
simulate(runs, idx);
