// node tools/sim.mjs [판수] [기한번호]   |   node tools/sim.mjs luck [판수]  (행운별 평균 수익)   |   node tools/sim.mjs charm [부적id] [스핀수]
import { simulate, simulateLuck, simulateCharm } from '../js/sim.js';
if (process.argv[2] === 'charm') { simulateCharm(process.argv[3] || 'cathair', Number(process.argv[4]) || 10000); process.exit(0); }
if (process.argv[2] === 'luck') { simulateLuck([0, 4, 8, 12, 15], Number(process.argv[3]) || 10000); process.exit(0); }
const runs = Number(process.argv[2]) || 10000, idx = Number(process.argv[3]) || 0;
simulate(runs, idx);
