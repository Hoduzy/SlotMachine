// ─────────────────────────────────────────────────────────────
//  티켓 아이콘 (부적을 사는 화폐)
//   assets/sprites/ticket.png  42x20  주황 티켓 + 초록 네잎클로버, 배경 투명
//  파일이 없으면 같은 모양(어두운 갈색 외곽선, 양옆이 오목한 주황 티켓, 가운데 초록 네잎클로버)을 코드로 그려서 대체한다.
//  NearestFilter / 정수 배율만. 후처리(팔레트·디더링)에서 제외되는 곳(HTML, fg 레이어, 화면 텍스처)에서만 쓴다.
//  텍스트 안에서는 '¤' 가 티켓 아이콘.
// ─────────────────────────────────────────────────────────────
import { ASSET_PATHS, loadImageAsset } from './assets.js';

export const TICKET_W = 42, TICKET_H = 20;
const OUT = '#2a1006', DARK = '#c66a14', MID = '#f5961a', LIGHT = '#fcb240', CUT = '#8a4208';
const G_OUT = '#14501e', G_DARK = '#2c8a3a', G_MID = '#46b84e', G_LIGHT = '#8ae070';

function drawFallback(c) {
  const x = c.getContext('2d');
  x.clearRect(0, 0, TICKET_W, TICKET_H);
  const R = 3.6, cy = (TICKET_H - 1) / 2;
  // 티켓 몸통: 양옆 가운데가 반원으로 오목하게 파였다
  const inside = (px, py) => px >= 1 && px <= TICKET_W - 2 && py >= 1 && py <= TICKET_H - 2
    && Math.hypot(px - 0.5, py - cy) > R && Math.hypot(px - (TICKET_W - 0.5), py - cy) > R;
  const px = (X, Y, col) => { x.fillStyle = col; x.fillRect(X, Y, 1, 1); };
  for (let Y = 0; Y < TICKET_H; Y++) for (let X = 0; X < TICKET_W; X++) {
    if (inside(X, Y)) { px(X, Y, Y <= 3 ? LIGHT : Y >= TICKET_H - 5 ? DARK : MID); continue; }
    const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inside(X + dx, Y + dy));
    if (edge) px(X, Y, OUT);
  }
  for (let Y = 3; Y <= TICKET_H - 4; Y += 2) { px(8, Y, CUT); px(TICKET_W - 9, Y, CUT); }   // 점선 절취선
  // 네잎클로버 (11x11): 하트 모양 잎 네 장 + 줄기
  const ox = 15, oy = 5, leaves = [[3.2, 3.2], [7.4, 3.2], [3.2, 7.4], [7.4, 7.4]];
  const fill = new Set();
  for (let Y = 0; Y < 11; Y++) for (let X = 0; X < 11; X++) if (leaves.some(([lx, ly]) => Math.hypot(X - lx, Y - ly) <= 2.9)) fill.add(X + ',' + Y);
  for (let k = 0; k < 5; k++) fill.add((8 + k) + ',' + (8 + k));
  for (let Y = -1; Y <= 12; Y++) for (let X = -1; X <= 13; X++) {
    if (fill.has(X + ',' + Y)) continue;
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => fill.has((X + dx) + ',' + (Y + dy)))) px(ox + X, oy + Y, G_OUT);
  }
  fill.forEach(k => { const [X, Y] = k.split(',').map(Number); px(ox + X, oy + Y, (X + Y < 7 && X < 6) ? G_LIGHT : (X + Y > 11 ? G_DARK : G_MID)); });
  px(ox + 5, oy + 5, G_DARK);
}

const still = document.createElement('canvas'); still.width = TICKET_W; still.height = TICKET_H;
drawFallback(still);
const listeners = new Set();
let urlCache = null;
function fire() { urlCache = null; listeners.forEach(f => { try { f(); } catch (e) { /* 무시 */ } }); applyCssVar(); }
loadImageAsset(ASSET_PATHS.sprite('ticket')).then(img => {
  if (!img) return;
  still.width = img.width; still.height = img.height;                      // 파일 크기대로 (NearestFilter 로만 확대)
  const x = still.getContext('2d'); x.imageSmoothingEnabled = false; x.clearRect(0, 0, still.width, still.height); x.drawImage(img, 0, 0);
  still.dataset.source = 'file'; fire();
});

export const getTicketStill = () => still;
export const onTicketChange = f => { listeners.add(f); return () => listeners.delete(f); };
export const ticketDataURL = () => urlCache || (urlCache = still.toDataURL());
export function applyCssVar() { try { document.documentElement.style.setProperty('--ticket-url', `url(${ticketDataURL()})`); } catch (e) { /* 무시 */ } }
applyCssVar();

export const ticketWidth = h => Math.max(1, Math.round(still.width * h / still.height));
/** 캔버스에 티켓 아이콘 (높이 h 로 nearest 확대/축소). 오른쪽 끝 x 를 돌려준다 */
export function drawTicket(ctx, x, y, h = TICKET_H) {
  const w = ticketWidth(h), was = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
  ctx.drawImage(still, x, y, w, h); ctx.imageSmoothingEnabled = was;
  return x + w;
}

/** HTML 문장 안의 '¤' 를 티켓 아이콘으로 (그리고 '¢' 는 코인 아이콘) — 안전한 innerHTML */
export const ticketify = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/¤/g, '<span class="tk"></span>').replace(/¢/g, '<span class="coin"></span>');
