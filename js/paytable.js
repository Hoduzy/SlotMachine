// ─────────────────────────────────────────────────────────────
//  지급표 데이터 — 게임 데이터(config.js)와 현재 부적/거래 효과(mods)에서 자동으로 만든다.
//  수치를 바꾸면 벽의 지급표 종이도 같이 바뀐다. (그리는 쪽은 render/paytable.js)
//   base = 인쇄된 원래 값 (config), now = 현재 효과가 반영된 값. 둘이 다르면 종이에 파란 볼펜으로 고쳐 쓴다.
// ─────────────────────────────────────────────────────────────
import { SYMBOLS, SYMBOL_IDS, PATTERN_MULT, VSHAPES, ROWS, COLS, SKULL_BUST } from './config.js';

const row = (r, c0, c1) => { const a = []; for (let c = c0; c <= c1; c++) a.push([r, c]); return a; };
const all = () => { const a = []; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) a.push([r, c]); return a; };

/** 패턴 5종 + 가로 3단계 = 7줄. cells 는 그림에서 검게 칠할 칸 */
export function patternDefs() {
  const mid = Math.floor(ROWS / 2);
  return [
    { id: 'h3', label: '3 IN ROW', cells: row(mid, 1, 3), base: PATTERN_MULT.h3, now: m => m.hMult[3] },
    { id: 'h4', label: '4 IN ROW', cells: row(mid, 0, 3), base: PATTERN_MULT.h4, now: m => m.hMult[4] },
    { id: 'h5', label: '5 IN ROW', cells: row(mid, 0, 4), base: PATTERN_MULT.h5, now: m => m.hMult[5] },
    { id: 'vertical', label: '3 IN COL', cells: [0, 1, 2].map(r => [r, Math.floor(COLS / 2)]), base: PATTERN_MULT.vertical, now: m => m.vMult },
    { id: 'v', label: 'V SHAPE', cells: VSHAPES[0].cells, base: PATTERN_MULT.vshape, now: m => m.vShapeMult },
    { id: 'iv', label: 'INVERTED V', cells: VSHAPES[1].cells, base: PATTERN_MULT.vshape, now: m => m.vShapeMult },
    { id: 'jackpot', label: 'ALL 15', cells: all(), base: PATTERN_MULT.jackpot, now: m => m.jackpotMult },
  ];
}

/** mods = game.computeMods() 결과 */
export function buildPaytableData(mods) {
  return {
    symbols: SYMBOL_IDS.map(id => ({ id, base: SYMBOLS[id].value, now: SYMBOLS[id].value + ((mods.symbolBonus && mods.symbolBonus[id]) || 0) })),
    patterns: patternDefs().map(d => ({ id: d.id, label: d.label, cells: d.cells, base: d.base, now: Math.round(d.now(mods) * 100) / 100 })),
    skullBust: SKULL_BUST,
    global: Math.round((mods.globalMult || 1) * 100) / 100,
    rows: ROWS, cols: COLS,
  };
}
