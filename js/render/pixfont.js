// ─────────────────────────────────────────────────
//  3D 텍스처 안의 글자: 둥근모꼴(DungGeunMo) 픽셀 폰트 — 5x7 비트맵 폰트를 대체했다.
//  · 글자 크기는 16px 의 정수배만 쓴다. s = 배수 (s=1 → 16px, s=2 → 32px). 16px 격자에 맞아야 또렷하다.
//  · 위치는 정수 픽셀, 베이스라인도 정수. 캔버스 글자는 항상 imageSmoothingEnabled = false 상태에서 그린다.
//  · '¢' = 코인 아이콘(coin.png), '¤' = 티켓 아이콘(ticket.png) — 글자 높이에 맞춰 nearest 로 그린다.
//  · 폰트가 로드되기 전에 만든 텍스처는 기본 글꼴로 구워지므로, main.js 가 fonts.js 의 loadFonts() 를 기다린 뒤에 게임을 시작한다.
// ─────────────────────────────────────────────────
import { getCoinStill, coinWidth } from '../coin.js';
import { getTicketStill, ticketWidth } from '../ticket.js';

export const UNIT = 16;                         // 폰트 기준 크기(px)
export const FAMILY = '"DungGeunMo", "NeoDunggeunmo", monospace';
export const BOLD_SMALL = true;
const HANGUL = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/;
const bold = (p, s) => BOLD_SMALL && s === 1 && !HANGUL.test(p);          // 16px 영문·숫자는 획을 2px 로 (아래 설명)
const ASCENT = 13;                              // 16px 에서 베이스라인까지 (hhea ascent 130/160 × 16)
export const GLYPH_H = 12;                      // 16px 에서 글자(대문자/한글) 대략 높이 — 레이아웃용
const iconH = s => 12 * s;
const iconAdv = (kind, s) => (kind === '¢' ? coinWidth(iconH(s)) : ticketWidth(iconH(s))) + s;

let mctx = null;
function measure() { return mctx || (mctx = document.createElement('canvas').getContext('2d')); }
const fontOf = s => `${UNIT * s}px ${FAMILY}`;
const parts = str => String(str).split(/([¢¤])/).filter(p => p !== '');

export function textWidth(str, s = 1) {
  const m = measure(); m.font = fontOf(s);
  let w = 0;
  for (const p of parts(str)) w += p === '¢' || p === '¤' ? iconAdv(p, s) : Math.round(m.measureText(p).width) + (bold(p, s) ? 1 : 0);
  return w;
}

/** 정수 배수 s 로 텍스트 그리기. 글자 높이 ≈ 12*s px. align: left | center | right (x 기준). y = 글자 윗선 */
export function drawText(ctx, str, x, y, s = 1, color = '#f2e6c8', align = 'left') {
  str = String(str).replace(/×/g, 'x');
  const w = textWidth(str, s);
  let px = Math.round(x) - (align === 'center' ? Math.floor(w / 2) : align === 'right' ? w : 0);
  const py = Math.round(y);
  const was = { font: ctx.font, base: ctx.textBaseline, al: ctx.textAlign, sm: ctx.imageSmoothingEnabled };
  ctx.font = fontOf(s); ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = color;
  const m = measure(); m.font = fontOf(s);
  for (const p of parts(str)) {
    if (p === '¢' || p === '¤') {
      const h = iconH(s), iw = p === '¢' ? coinWidth(h) : ticketWidth(h);
      ctx.drawImage(p === '¢' ? getCoinStill() : getTicketStill(), px, py + 2 * s, iw, h);
      px += iw + s;
    } else {
      ctx.fillText(p, px, py + ASCENT * s - 1 * s);
      if (bold(p, s)) {                                   // 16px 영문·숫자는 획이 1px 라 저해상도 화면(텍스처 ≈ 1:1)에서 가로획이 사라진다 → 4방향으로 찍어 2px 획으로. 한글은 획이 촘촘해 그대로.
        const by = py + ASCENT * s - 1 * s;
        ctx.fillText(p, px + 1, by); ctx.fillText(p, px, by + 1); ctx.fillText(p, px + 1, by + 1);
      }
      px += Math.round(m.measureText(p).width) + (bold(p, s) ? 1 : 0);
    }
  }
  ctx.font = was.font; ctx.textBaseline = was.base; ctx.textAlign = was.al; ctx.imageSmoothingEnabled = was.sm;
  return w;
}

/** 폭에 맞는 가장 큰 배수 (min..max) */
export function fitScale(str, maxWidth, max = 2, min = 1) {
  for (let s = max; s > min; s--) if (textWidth(str, s) <= maxWidth) return s;
  return min;
}

/** 픽셀 격자에 딱 맞는 테두리 (t = 두께) */
export function frameRect(ctx, X, Y, W, H, t, color) {
  ctx.fillStyle = color;
  ctx.fillRect(X, Y, W, t); ctx.fillRect(X, Y + H - t, W, t);
  ctx.fillRect(X, Y, t, H); ctx.fillRect(X + W - t, Y, t, H);
}

/** 외곽선 텍스트 (굵은 숫자용): outline 색으로 t px 번진 뒤 fill 로 덮는다 */
export function drawTextOutlined(ctx, str, x, y, s, fill, outline, align = 'left', t = 1) {
  for (let dy = -t; dy <= t; dy++) for (let dx = -t; dx <= t; dx++) if (dx || dy) drawText(ctx, str, x + dx, y + dy, s, outline, align);
  return drawText(ctx, str, x, y, s, fill, align);
}

/** 천 단위 쉼표: 1234567 → "1,234,567" */
export const fmtNum = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
