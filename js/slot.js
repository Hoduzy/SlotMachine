// ─────────────────────────────────────────────────────────────
//  슬롯 엔진 — 순수 함수 (DOM/Three.js 의존 없음, node 테스트 가능)
//  grid[row][col], row 0 = 위, col 0 = 왼쪽
// ─────────────────────────────────────────────────────────────
import { ROWS, COLS, SYMBOLS, SYMBOL_IDS, PATTERN_MULT, VSHAPES, SKULL_BUST, SKULL_HALF } from './config.js';

/** 기본 수정치 (부적/거래 없음) */
export function defaultMods() {
  return {
    symbolBonus: {},              // { cherry: +2, ... }
    weightBonus: {},              // { gem: +5, ... }
    hMult: { 3: PATTERN_MULT.h3, 4: PATTERN_MULT.h4, 5: PATTERN_MULT.h5 },
    vMult: PATTERN_MULT.vertical,
    vShapeMult: PATTERN_MULT.vshape,
    jackpotMult: PATTERN_MULT.jackpot,
    globalMult: 1,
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

export function symbolValue(sym, mods) {
  return SYMBOLS[sym].value + ((mods.symbolBonus && mods.symbolBonus[sym]) || 0);
}

/**
 * 그리드 평가. 해골 무효화/지갑 절반 등 "상태"가 필요한 처리는 game.js 에서.
 * 반환되는 wins 는 연출 순서(가로 → 세로 → V → 잭팟)대로 정렬됨.
 */
export function evaluate(grid, mods = defaultMods()) {
  const wins = [];
  const push = (type, name, symbol, cells, mult) => {
    const value = symbolValue(symbol, mods);
    const amount = Math.round(value * mult * mods.globalMult);
    if (amount <= 0) return; // 가치 0 심볼(해골)은 당첨으로 치지 않음
    wins.push({ type, name, symbol, cells, mult, value, amount });
  };

  // 가로: 한 줄 안에서 어디서든 같은 심볼이 3칸 이상 이어지면 인정. 연속 구간마다 따로 계산한다.
  for (let r = 0; r < ROWS; r++) {
    let c = 0;
    while (c < COLS) {
      const s = grid[r][c];
      let n = 1;
      while (c + n < COLS && grid[r][c + n] === s) n++;
      if (s !== 'skull' && n >= 3) {
        const cells = [];
        for (let k = 0; k < n; k++) cells.push([r, c + k]);
        push('h' + n, `가로 ${r + 1}줄 ${n}연속`, s, cells, mods.hMult[n]);
      }
      c += n;
    }
  }
  // 세로
  for (let c = 0; c < COLS; c++) {
    const s = grid[0][c];
    if (s === 'skull') continue;
    if (grid[1][c] === s && grid[2][c] === s) {
      push('vertical', `세로 ${c + 1}열`, s, [[0, c], [1, c], [2, c]], mods.vMult);
    }
  }
  // V / 역V
  for (const v of VSHAPES) {
    const s = grid[v.cells[0][0]][v.cells[0][1]];
    if (s === 'skull') continue;
    if (v.cells.every(([r, c]) => grid[r][c] === s)) {
      push('vshape', v.name, s, v.cells.map(x => x.slice()), mods.vShapeMult);
    }
  }
  // 잭팟
  const first = grid[0][0];
  let jackpot = false;
  if (first !== 'skull' && grid.every(row => row.every(s => s === first))) {
    const cells = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) cells.push([r, c]);
    jackpot = true;
    push('jackpot', '잭팟', first, cells, mods.jackpotMult);
  }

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
 * 1~4열만 보고 판단: 가로 4연속, V/역V 앞 4칸 일치, 잭팟 직전, 해골 2개 이상(불길함)
 */
export function anticipation(grid) {
  const last = COLS - 1;
  for (let r = 0; r < ROWS; r++) {
    const g = grid[r];
    // 1~4열만 보고: 이미 3연속이 있거나, 3~4열이 같아서 5열이 맞으면 3연속 이상이 되는 경우
    const same = (a, b) => g[a] !== 'skull' && g[a] === g[b];
    if ((same(0, 1) && same(1, 2)) || (same(1, 2) && same(2, 3)) || same(2, 3)) return true;
  }
  for (const v of VSHAPES) {
    const pre = v.cells.filter(([, c]) => c < last);
    const s = grid[pre[0][0]][pre[0][1]];
    if (s !== 'skull' && pre.every(([r, c]) => grid[r][c] === s)) return true;
  }
  let skulls = 0;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < last; c++) if (grid[r][c] === 'skull') skulls++;
  return skulls >= 2;
}
