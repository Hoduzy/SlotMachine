// ─────────────────────────────────────────────────────────────
//  당첨 패턴 데이터 테이블 — 판정(slot.js), 연출(ui3d/machine), 벽 지급표(paytable.js)가 전부 이 표 하나를 쓴다.
//  릴은 5열 3행. cells = 같은 심볼이어야 하는 칸 [행, 열] 목록(대표 모양).
//   slide:  'free'  → 모양만 맞으면 3x5 안 어디든 인정 (가능한 모든 위치를 미리 펼쳐 둔다)
//           'fixed' → 5열 전체를 쓰는 모양이라 위치 고정
//   mirror: true → 좌우로 뒤집은 모양도 인정 (대각 ↘ ↙)
//  표의 순서가 곧 판정·연출 순서이고 "높은 패턴"의 기준이다(아래쪽일수록 높다).
//   어떤 당첨 칸 전체가 같은 심볼의 더 높은 패턴 안에 완전히 들어 있으면 낮은 쪽은 계산하지 않는다(slot.js).
//  tier = 연출 등급: 1 가로·세로·대각 / 2 가로-L / 3 가로-XL / 4 지그·재그 / 5 지상·천상·눈 / 6 잭팟
// ─────────────────────────────────────────────────────────────
import { ROWS, COLS } from './config.js';

const g = rows => { const a = []; rows.forEach((s, r) => [...s].forEach((ch, c) => { if (ch === '■') a.push([r, c]); })); return a; };
const all = () => { const a = []; for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) a.push([r, c]); return a; };

export const PATTERNS = [
  { id: 'h',       name: '가로',   mult: 1,  tier: 1, slide: 'free',  cells: g(['■■■']) },
  { id: 'v',       name: '세로',   mult: 1,  tier: 1, slide: 'free',  cells: g(['■', '■', '■']) },
  { id: 'd',       name: '대각',   mult: 1,  tier: 1, slide: 'free',  mirror: true, cells: g(['■..', '.■.', '..■']) },
  { id: 'hl',      name: '가로-L',  mult: 2,  tier: 2, slide: 'free',  cells: g(['■■■■']) },
  { id: 'hxl',     name: '가로-XL', mult: 3,  tier: 3, slide: 'free',  cells: g(['■■■■■']) },
  { id: 'zig',     name: '지그',   mult: 4,  tier: 4, slide: 'fixed', cells: g(['..■..', '.■.■.', '■...■']) },
  { id: 'zag',     name: '재그',   mult: 4,  tier: 4, slide: 'fixed', cells: g(['■...■', '.■.■.', '..■..']) },
  { id: 'ground',  name: '지상',   mult: 7,  tier: 5, slide: 'fixed', cells: g(['..■..', '.■.■.', '■■■■■']) },
  { id: 'sky',     name: '천상',   mult: 7,  tier: 5, slide: 'fixed', cells: g(['■■■■■', '.■.■.', '..■..']) },
  { id: 'eye',     name: '눈',     mult: 8,  tier: 5, slide: 'fixed', cells: g(['.■■■.', '■■.■■', '.■■■.']) },
  { id: 'jackpot', name: '잭팟',   mult: 10, tier: 6, slide: 'fixed', cells: all() },
];
export const PATTERN_MAP = Object.fromEntries(PATTERNS.map((p, i) => [p.id, { ...p, index: i }]));
export const PATTERN_IDS = PATTERNS.map(p => p.id);

/** 대표 모양 → 인정되는 모든 위치(왼쪽→오른쪽, 위→아래 순). 각 위치는 [행, 열] 목록 */
function expand(p) {
  const shapes = [p.cells];
  if (p.mirror) { const mc = Math.max(...p.cells.map(x => x[1])); shapes.push(p.cells.map(([r, c]) => [r, mc - c])); }
  if (p.slide === 'fixed') return shapes.map(s => s.map(x => x.slice()));
  const out = [];
  for (const s of shapes) {
    const mr = Math.max(...s.map(x => x[0])), mc = Math.max(...s.map(x => x[1]));
    for (let dr = 0; dr + mr < ROWS; dr++) for (let dc = 0; dc + mc < COLS; dc++) out.push(s.map(([r, c]) => [r + dr, c + dc]));
  }
  const key = cs => Math.min(...cs.map(x => x[0])) * 100 + Math.min(...cs.map(x => x[1]));
  return out.map((cs, i) => ({ cs, i })).sort((a, b) => key(a.cs) - key(b.cs) || a.i - b.i).map(o => o.cs);   // 안정 정렬: 줄(위→아래) → 열(왼쪽→오른쪽), 같으면 ↘ 가 ↙ 보다 먼저
}
for (const p of PATTERNS) p.placements = expand(p);
