// ─────────────────────────────────────────────────────────────
//  개발용 시뮬레이터 — 실제 Game 로직을 그대로 돌려서 밸런스를 확인한다.
//   브라우저 콘솔:  simulate()            → 첫 기한(빚 baseDebt(0)) 통과율 (7스핀 / 3스핀+코인 옵션, 각 1만 판)
//                  simulate(5000, 2)     → 판 수 / 기한 번호(0부터) 지정
//   터미널:        npm run sim  (또는 node tools/sim.mjs 10000)
//
//  정책: 3라운드 내내 같은 옵션을 고르고, 코인은 번 즉시 전부 ATM에 입금(해골 5개의 지갑 절반 손실을
//  피하는 최선책), 상점·부적 구매 없음. 3라운드가 끝났을 때 입금액 ≥ 빚이면 통과.
// ─────────────────────────────────────────────────────────────
import { Game } from './game.js';
import { ROUND_OPTIONS, ROUNDS_PER_DEADLINE, baseDebt } from './config.js';
import { rollGrid, applyLuck, evaluate, buildWeights, defaultMods } from './slot.js';

/** 시드 가능한 난수 (mulberry32) */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** 한 기한(3라운드)을 option 으로 끝까지 → { pass, deposited } */
export function playDeadline(game, optionId) {
  for (let r = 0; r < ROUNDS_PER_DEADLINE; r++) {
    if (game.state.phase === 'shop') game.leaveShop();
    game.chooseRound(optionId);
    game.deposit(Infinity);
    while (game.state.spinsLeft > 0) { game.spin(); game.deposit(Infinity); }
    game.endRound();
  }
  return { pass: game.state.phase !== 'gameover', deposited: game.state.phase === 'gameover' ? game.state.deposited : null };
}

/** 첫 기한(deadlineIndex 번째까지 이전 기한은 통과한 것으로 보고 빚만 맞춤)을 runs 번 */
export function simulateOption(optionId, runs = 10000, seed = 12345, deadlineIndex = 0) {
  const rng = mulberry32(seed);
  let pass = 0, sum = 0, got = [];
  for (let i = 0; i < runs; i++) {
    const g = new Game({ rng, luckRng: rng });
    g.newGame();
    g.state.deadline = deadlineIndex; g.state.debt = baseDebt(deadlineIndex);
    const res = playDeadline(g, optionId);
    if (res.pass) pass++;
    const earned = g.state.phase === 'gameover' ? g.state.deposited : g.state.stats.totalWon + ROUNDS_PER_DEADLINE * ROUND_OPTIONS.find(o => o.id === optionId).coins;
    got.push(earned); sum += earned;
  }
  got.sort((a, b) => a - b);
  return { option: optionId, runs, debt: baseDebt(deadlineIndex), passRate: pass / runs, meanCoins: sum / runs, medianCoins: got[Math.floor(runs / 2)], p10: got[Math.floor(runs * 0.1)], p90: got[Math.floor(runs * 0.9)] };
}

/** 두 옵션 모두 시뮬레이션해서 표로 출력 */
export function simulate(runs = 10000, deadlineIndex = 0, seed = 12345) {
  const rows = ROUND_OPTIONS.map(o => simulateOption(o.id, runs, seed, deadlineIndex));
  const table = rows.map(r => ({
    옵션: r.option === 'many' ? `${ROUND_OPTIONS[0].spins}스핀 +${ROUND_OPTIONS[0].coins}코인` : `${ROUND_OPTIONS[1].spins}스핀 +${ROUND_OPTIONS[1].coins}코인`,
    빚: r.debt, 판수: r.runs, '통과율': (r.passRate * 100).toFixed(1) + '%', '평균 코인': r.meanCoins.toFixed(1), '중앙값': r.medianCoins, 'P10~P90': `${r.p10}~${r.p90}`,
  }));
  if (typeof console !== 'undefined') (console.table ? console.table(table) : console.log(table));
  return rows;
}

/** 행운 고정 시뮬레이션: 행운 N 에서 스핀 runs 번의 평균 수익(해골 3개 이상이면 0). 콘솔: simulateLuck()  /  터미널: node tools/sim.mjs luck */
export function simulateLuck(levels = [0, 4, 8, 12, 15], runs = 10000, seed = 777) {
  const rng = mulberry32(seed), w = buildWeights(), m = defaultMods();
  const rows = levels.map(L => {
    let sum = 0, jp = 0;
    for (let i = 0; i < runs; i++) {
      const r = evaluate(applyLuck(rollGrid(w, rng), L, w, rng).grid, m);
      if (!r.bust) sum += r.gross;
      if (r.jackpot) jp++;
    }
    return { luck: L, mean: sum / runs, jackpotRate: jp / runs };
  });
  const table = rows.map(r => ({ 행운: r.luck, 스핀: runs, '평균 수익': r.mean.toFixed(2), '잭팟 비율': (r.jackpotRate * 100).toFixed(1) + '%' }));
  if (typeof console !== 'undefined') (console.table ? console.table(table) : console.log(table));
  return rows;
}

/**
 * 부적 하나 있을 때/없을 때 비교: 스핀 runs 번의 평균 수익과 해골 무효(3개 이상) 비율.
 * 실제 Game 의 행운 계산(기본 행운 0~2 + 항상 부적 + 자발적 행운)과 가중치·배수(computeMods)를 그대로 쓴다.
 * 콘솔: simulateCharm('cathair')  /  터미널: node tools/sim.mjs charm cathair
 */
export function simulateCharm(id = 'cathair', runs = 10000, seed = 4242) {
  const one = withCharm => {
    const rng = mulberry32(seed), g = new Game({ rng, luckRng: rng });
    g.newGame();
    if (withCharm) g.addCharm(id);
    const mods = g.computeMods(), w = buildWeights(mods.weightBonus);
    let sum = 0, bust = 0;
    for (let i = 0; i < runs; i++) {
      g.state.luckBase = Math.floor(rng() * 3);                       // 라운드마다 정해지는 기본 행운 0~2
      const L = g.rollLuck('lever').total;
      const r = evaluate(applyLuck(rollGrid(w, rng), L, w, rng).grid, mods);
      if (r.bust) bust++; else sum += r.gross;
    }
    return { mean: sum / runs, bustRate: bust / runs, skullChance: g.bustChance() };
  };
  const a = one(false), b = one(true);
  const rows = [{ 조건: '부적 없음', ...a }, { 조건: `${id} 1개`, ...b }];
  const table = rows.map(r => ({ 조건: r.조건, 스핀: runs, '평균 수익': r.mean.toFixed(2), '해골 무효 비율': (r.bustRate * 100).toFixed(2) + '%', 'LED 해골 확률': (r.skullChance * 100).toFixed(1) + '%' }));
  table.push({ 조건: '차이', 스핀: '', '평균 수익': ((b.mean / a.mean - 1) * 100).toFixed(1) + '%', '해골 무효 비율': ((b.bustRate - a.bustRate) * 100).toFixed(2) + '%p', 'LED 해골 확률': '' });
  if (typeof console !== 'undefined') (console.table ? console.table(table) : console.log(table));
  return { without: a, with: b, gain: b.mean / a.mean - 1 };
}
