// ─────────────────────────────────────────────────────────────
//  지급표 데이터 — 게임 데이터(config.js)와 현재 부적/거래 효과(mods)에서 자동으로 만든다.
//  수치를 바꾸면 벽의 지급표 종이도 같이 바뀐다. (그리는 쪽은 render/paytable.js)
//   base = 인쇄된 원래 값 (config), now = 현재 효과가 반영된 값. 둘이 다르면 종이에 파란 볼펜으로 고쳐 쓴다.
// ─────────────────────────────────────────────────────────────
import { SYMBOLS, SYMBOL_IDS, ROWS, COLS, SKULL_BUST } from './config.js';
import { PATTERNS } from './patterns.js';
import { buildWeights, skullChance } from './slot.js';

/** 지급표의 패턴 줄 — 패턴 데이터 표(patterns.js)에서 그대로. cells 는 그림에서 검게 칠할 칸 (대표 모양) */
export function patternDefs() {
  return PATTERNS.map(p => ({ id: p.id, label: p.name, cells: p.cells, base: p.mult, now: m => (m.patternMult && m.patternMult[p.id] != null ? m.patternMult[p.id] : p.mult) }));
}

/** 규칙 요약 한 줄 (신문/2D 화면용) */
export function patternSummary(m) {
  return PATTERNS.map(p => `${p.name} ×${(m.patternMult && m.patternMult[p.id] != null) ? m.patternMult[p.id] : p.mult}`).join(' · ');
}

/** mods = game.computeMods() 결과 */
export function buildPaytableData(mods) {
  return {
    symbols: SYMBOL_IDS.map(id => ({ id, base: SYMBOLS[id].value, now: SYMBOLS[id].value + ((mods.symbolBonus && mods.symbolBonus[id]) || 0) })),
    patterns: patternDefs().map(d => ({ id: d.id, label: d.label, cells: d.cells, base: d.base, now: Math.round(d.now(mods) * 100) / 100 })),
    skullBust: SKULL_BUST,
    skullPct: { base: Math.round(skullChance(buildWeights()) * 1000) / 10, now: Math.round(skullChance(buildWeights(mods.weightBonus || {})) * 1000) / 10 },   // 해골 3개 이상 확률(%) — 슬롯머신 LED 와 같은 계산
    global: Math.round((mods.globalMult || 1) * 100) / 100,
    rows: ROWS, cols: COLS,
  };
}
