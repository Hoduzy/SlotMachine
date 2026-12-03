// ─────────────────────────────────────────────────────────────
//  5x7 비트맵 도트 폰트 — 3D 화면 텍스처 안의 글자는 전부 이걸로 그린다.
//  정수 배율 + 정수 좌표만 사용하므로 반 픽셀 번짐이 없다. (한글 없음: 영어/숫자/기호만)
// ─────────────────────────────────────────────────────────────
const RAW = {
  A: '.###./#...#/#...#/#####/#...#/#...#/#...#',
  B: '####./#...#/#...#/####./#...#/#...#/####.',
  C: '.###./#...#/#..../#..../#..../#...#/.###.',
  D: '####./#...#/#...#/#...#/#...#/#...#/####.',
  E: '#####/#..../#..../####./#..../#..../#####',
  F: '#####/#..../#..../####./#..../#..../#....',
  G: '.###./#...#/#..../#.###/#...#/#...#/.###.',
  H: '#...#/#...#/#...#/#####/#...#/#...#/#...#',
  I: '.###./..#../..#../..#../..#../..#../.###.',
  J: '..###/...#./...#./...#./...#./#..#./.##..',
  K: '#...#/#..#./#.#../##.../#.#../#..#./#...#',
  L: '#..../#..../#..../#..../#..../#..../#####',
  M: '#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#',
  N: '#...#/##..#/#.#.#/#..##/#...#/#...#/#...#',
  O: '.###./#...#/#...#/#...#/#...#/#...#/.###.',
  P: '####./#...#/#...#/####./#..../#..../#....',
  Q: '.###./#...#/#...#/#...#/#.#.#/#..#./.##.#',
  R: '####./#...#/#...#/####./#.#../#..#./#...#',
  S: '.####/#..../#..../.###./....#/....#/####.',
  T: '#####/..#../..#../..#../..#../..#../..#..',
  U: '#...#/#...#/#...#/#...#/#...#/#...#/.###.',
  V: '#...#/#...#/#...#/#...#/#...#/.#.#./..#..',
  W: '#...#/#...#/#...#/#.#.#/#.#.#/##.##/#...#',
  X: '#...#/#...#/.#.#./..#../.#.#./#...#/#...#',
  Y: '#...#/#...#/.#.#./..#../..#../..#../..#..',
  Z: '#####/....#/...#./..#../.#.../#..../#####',
  0: '.###./#...#/#..##/#.#.#/##..#/#...#/.###.',
  1: '..#../.##../..#../..#../..#../..#../.###.',
  2: '.###./#...#/....#/...#./..#../.#.../#####',
  3: '#####/...#./..#../...#./....#/#...#/.###.',
  4: '...#./..##./.#.#./#..#./#####/...#./...#.',
  5: '#####/#..../####./....#/....#/#...#/.###.',
  6: '..##./.#.../#..../####./#...#/#...#/.###.',
  7: '#####/....#/...#./..#../.#.../.#.../.#...',
  8: '.###./#...#/#...#/.###./#...#/#...#/.###.',
  9: '.###./#...#/#...#/.####/....#/...#./.##..',
  '+': '...../..#../..#../#####/..#../..#../.....',
  '-': '...../...../...../#####/...../...../.....',
  '/': '....#/....#/...#./..#../.#.../#..../#....',
  ':': '...../.##../.##../...../.##../.##../.....',
  '.': '...../...../...../...../...../.##../.##..',
  x: '...../#...#/.#.#./..#../.#.#./#...#/.....',
  '?': '.###./#...#/....#/...#./..#../...../..#..',
  '!': '..#../..#../..#../..#../..#../...../..#..',
  '=': '...../...../#####/...../#####/...../.....',
  '<': '...#./..#../.#.../#..../.#.../..#../...#.',
  '>': '.#.../..#../...#./....#/...#./..#../.#...',
  ',': '...../...../...../...../.##../..#../.#...',
  '%': '##..#/##.#./...#./..#../.#.../.#.##/#..##',
};
import { getCoinStill, coinWidth } from '../coin.js';
import { getTicketStill, ticketWidth } from '../ticket.js';
const GLYPH = {};
for (const k of Object.keys(RAW)) GLYPH[k] = RAW[k].split('/');

export const GLYPH_H = 7;
const adv = ch => (ch === ' ' ? 3 : 6);
// '¢' = 코인 아이콘(coin.png): 글자 높이(7*s)에 맞춰 nearest 로 그린다. 파일이 바뀌어도 같은 방식.
const coinAdv = s => coinWidth(7 * s) + s;
// '¤' = 티켓 아이콘(ticket.png 42x20): 글자 높이(7*s)에 맞춰 nearest 로
const tkAdv = s => ticketWidth(7 * s) + s;

export function textWidth(str, s = 1) {
  let w = 0;
  for (const ch of String(str).toUpperCase()) w += ch === '¢' ? coinAdv(s) : ch === '¤' ? tkAdv(s) : adv(ch) * s;
  return Math.max(0, w - s);
}

/** 정수 배율 s 로 텍스트 그리기. 글자 높이 = 7*s px. align: left | center | right (x 기준) */
export function drawText(ctx, str, x, y, s = 2, color = '#f2e6c8', align = 'left') {
  str = String(str).toUpperCase().replace('×', 'x');   // × 는 작은 곱셈 글리프
  const w = textWidth(str, s);
  let px = Math.round(x) - (align === 'center' ? Math.floor(w / 2) : align === 'right' ? w : 0);
  const py = Math.round(y);
  ctx.fillStyle = color;
  for (const ch of str) {
    if (ch === ' ') { px += 3 * s; continue; }
    if (ch === '¢') { const h = 7 * s, w = coinWidth(h), was = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false; ctx.drawImage(getCoinStill(), px, py, w, h); ctx.imageSmoothingEnabled = was; px += coinAdv(s); continue; }
    if (ch === '¤') { const h = 7 * s, w = ticketWidth(h), was = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false; ctx.drawImage(getTicketStill(), px, py, w, h); ctx.imageSmoothingEnabled = was; px += tkAdv(s); continue; }
    const g = GLYPH[ch] || GLYPH['?'];
    for (let r = 0; r < 7; r++) for (let c = 0; c < 5; c++) if (g[r][c] === '#') ctx.fillRect(px + c * s, py + r * s, s, s);
    px += 6 * s;
  }
  return w;
}

/** 폭에 맞는 가장 큰 배율 (min..max) */
export function fitScale(str, maxWidth, max = 4, min = 2) {
  for (let s = max; s > min; s--) if (textWidth(str, s) <= maxWidth) return s;
  return min;
}

/** 픽셀 격자에 딱 맞는 테두리 (t = 두께) */
export function frameRect(ctx, X, Y, W, H, t, color) {
  ctx.fillStyle = color;
  ctx.fillRect(X, Y, W, t); ctx.fillRect(X, Y + H - t, W, t);
  ctx.fillRect(X, Y, t, H); ctx.fillRect(X + W - t, Y, t, H);
}

/** 외곽선 텍스트 (굵은 숫자용): outline 색으로 t px 번진 뒤 fill 로 덮는다. 굵게 하려면 bold=true */
export function drawTextOutlined(ctx, str, x, y, s, fill, outline, align = 'left', t = 1, bold = false) {
  for (let dy = -t; dy <= t; dy++) for (let dx = -t; dx <= t; dx++) {
    if (dx || dy) drawText(ctx, str, x + dx, y + dy, s, outline, align);
    if (bold && (dx || dy)) drawText(ctx, str, x + dx + 1, y + dy, s, outline, align);
  }
  if (bold) drawText(ctx, str, x + 1, y, s, fill, align);
  return drawText(ctx, str, x, y, s, fill, align);
}

/** 천 단위 쉼표: 1234567 → "1,234,567" */
export const fmtNum = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
