// ─────────────────────────────────────────────────────────────
//  슬롯 엔진 — 순수 함수 (DOM/Three.js 의존 없음, node 테스트 가능)
//  grid[row][col], row 0 = 위, col 0 = 왼쪽
// ─────────────────────────────────────────────────────────────
import { ROWS, COLS, SYMBOLS, SYMBOL_IDS, SKULL_BUST, SKULL_HALF, LUCK_MAX } from './config.js';
import { PATTERNS } from './patterns.js';

/** 기본 수정치 (부적/거래 없음) */
export function defaultMods() {
  return {
    symbolBonus: {},              // { cherry: +2, ... }
    weightBonus: {},              // { gem: +5, ... }
    patternMult: Object.fromEntries(PATTERNS.map(p => [p.id, p.mult])),   // { h: 1, v: 1, ..., jackpot: 10 } — 부적/거래가 여기를 고친다
    globalMult: 1,
    luckSymbolMult: {},            // 금 간 주사위: { seven: 3, gem: 3 } — 행운 심볼을 뽑을 때 가중치 배수
    toothPerSkull: 0,
  };
}

export function buildWeights(weightBonus = {}) {
  const w = {};
  for (const id of SYMBOL_IDS) w[id] = Math.max(0, SYMBOLS[id].weight + (weightBonus[id] || 0));
  return w;
}

export function rollSymbol(weights, rng = Math.random) {
  let total = 0;
  for (const id of SYMBOL_IDS) total += weights[id];
  let r = rng() * total;
  for (const id of SYMBOL_IDS) {
    r -= weights[id];
    if (r < 0) return id;
  }
  return SYMBOL_IDS[SYMBOL_IDS.length - 1];
}

export function rollGrid(weights, rng = Math.random) {
  const g = [];
  for (let r = 0; r < ROWS; r++) {
    const row = [];
    for (let c = 0; c < COLS; c++) row.push(rollSymbol(weights, rng));
    g.push(row);
  }
  return g;
}

/**
 * 행운 적용: 이미 굴린 15칸 중 무작위 luck 칸을 "행운 심볼" 하나로 덮어쓴다.
 *  · 행운 심볼 = 해골을 뺀 심볼 중에서 기존 가중치로 하나 (금 간 주사위는 mult 로 가중치 배수)
 *  · 원래 그 심볼이던 칸이 섞여 있으면 같은 심볼이 luck 개보다 많아질 수 있다.
 *  · 덮어쓴 칸은 해골이 될 수 없다. luck 15 면 15칸이 전부 같아져서 잭팟.
 *  · avoidCol0: 유리 눈으로 1열을 미리 보여 준 스핀은 1열을 건드리지 않는다 (가능한 만큼)
 * 반환: { grid(새 배열), symbol, cells: [[r,c]...] }
 */
export function applyLuck(grid, luck, weights, rng = Math.random, { mult = {}, avoidCol0 = false } = {}) {
  const n = Math.max(0, Math.min(LUCK_MAX, Math.floor(luck)));
  const out = grid.map(r => r.slice());
  if (n <= 0) return { grid: out, symbol: null, cells: [] };
  const w = { ...weights, skull: 0 };
  for (const id of Object.keys(mult)) if (id !== 'skull' && w[id] != null) w[id] *= mult[id];
  const symbol = rollSymbol(w, rng);
  let pool = [];
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) pool.push([r, c]);
  if (avoidCol0 && n <= ROWS * (COLS - 1)) pool = pool.filter(([, c]) => c !== 0);
  const cells = [];
  for (let i = 0; i < n; i++) {                               // 부분 피셔–예이츠
    const j = i + Math.floor(rng() * (pool.length - i));
    [pool[i], pool[j]] = [pool[j], pool[i]];
    cells.push(pool[i]);
  }
  for (const [r, c] of cells) out[r][c] = symbol;
  return { grid: out, symbol, cells };
}

export function symbolValue(sym, mods) {
  return SYMBOLS[sym].value + ((mods.symbolBonus && mods.symbolBonus[sym]) || 0);
}

/**
 * 그리드 평가. 해골 무효화/지갑 절반 등 "상태"가 필요한 처리는 game.js 에서.
 *  1) 패턴 표(patterns.js) 순서대로, 같은 패턴 안에서는 위치 순서(왼쪽→오른쪽, 위→아래)대로 모든 위치를 검사한다.
 *  2) 그 칸들 전체가 같은 심볼의 "더 높은 패턴"(표에서 아래쪽) 안에 완전히 들어 있으면 낮은 쪽은 버린다.
 *     서로 포함 관계가 아니면 전부 계산한다 (X자 대각 두 개, 가로 줄 + 세로 줄 등).
 *  반환되는 wins 는 연출 순서(표 순서)대로. 당첨금 = 심볼 가치 × 패턴 배수 × 전체 배수.
 */
export function evaluate(grid, mods = defaultMods()) {
  const found = [];
  PATTERNS.forEach((p, pi) => {
    for (const cells of p.placements) {
      const s = grid[cells[0][0]][cells[0][1]];
      if (s === 'skull') continue;
      if (cells.every(([r, c]) => grid[r][c] === s)) found.push({ pi, p, cells, symbol: s, set: new Set(cells.map(([r, c]) => r * COLS + c)) });
    }
  });
  // 잭팟(15칸 전부 같음)이면 포함 규칙을 쓰지 않고, 그 안에 들어 있는 모든 패턴(모든 위치)을 전부 계산해서 더한다.
  const isJackpot = found.some(m => m.p.id === 'jackpot');
  const kept = isJackpot ? found : found.filter(m => !found.some(o => o.pi > m.pi && o.symbol === m.symbol && m.cells.every(([r, c]) => o.set.has(r * COLS + c))));

  const wins = [];
  for (const m of kept) {
    const mult = (mods.patternMult && mods.patternMult[m.p.id]) != null ? mods.patternMult[m.p.id] : m.p.mult;
    const value = symbolValue(m.symbol, mods);
    const amount = Math.round(value * mult * mods.globalMult);
    if (amount <= 0) continue; // 가치 0 심볼(해골)은 당첨으로 치지 않음
    wins.push({ type: m.p.id, name: m.p.name, tier: m.p.tier, symbol: m.symbol, cells: m.cells.map(x => x.slice()), mult, value, amount });
  }
  const jackpot = wins.some(w => w.type === 'jackpot');

  let skulls = 0;
  for (const row of grid) for (const s of row) if (s === 'skull') skulls++;

  const patternTotal = wins.reduce((a, w) => a + w.amount, 0);
  const toothBonus = skulls * (mods.toothPerSkull || 0);

  return {
    grid,
    wins,
    skulls,
    patternTotal,
    toothBonus,
    gross: patternTotal + toothBonus,
    bust: skulls >= SKULL_BUST,
    halfLoss: skulls >= SKULL_HALF,
    keyWin: wins.some(w => w.symbol === 'key'),
    jackpot,
  };
}

/** 이번 스핀에 해골이 threshold 개 이상 뜰 확률 (칸마다 독립, 이항분포). weights 는 buildWeights() 결과 */
export function skullChance(weights, cells = ROWS * COLS, threshold = SKULL_BUST) {
  let total = 0;
  for (const id of SYMBOL_IDS) total += weights[id];
  const p = total > 0 ? weights.skull / total : 0;
  let below = 0, coef = 1;                       // P(X < threshold)
  for (let i = 0; i < threshold; i++) {
    below += coef * Math.pow(p, i) * Math.pow(1 - p, cells - i);
    coef = coef * (cells - i) / (i + 1);
  }
  return Math.max(0, Math.min(1, 1 - below));
}

/**
 * 마지막 열(5열)이 멈추기 전, 당첨 가능성이 있는가? (긴장 연출용)
 * 1~4열만 보고 판단: 마지막 열 칸을 포함하는 어떤 패턴 위치에서 1~4열 쪽 칸이 2개 이상이고 전부 같은 심볼이거나,
 * 이미 1~4열만으로 완성된 패턴이 있거나, 해골 2개 이상(불길함)
 */
export function anticipation(grid) {
  const last = COLS - 1;
  for (const p of PATTERNS) {
    for (const cells of p.placements) {
      const pre = cells.filter(([, c]) => c < last);
      if (!pre.length) continue;
      const s = grid[pre[0][0]][pre[0][1]];
      if (s === 'skull' || !pre.every(([r, c]) => grid[r][c] === s)) continue;
      if (pre.length === cells.length || pre.length >= 2) return true;
    }
  }
  let skulls = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < last; c++) if (grid[r][c] === 'skull') skulls++;
  return skulls >= 2;
}
