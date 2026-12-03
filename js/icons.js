// ─────────────────────────────────────────────────────────────
//  릴 심볼 / 부적 아이콘 — 32x32 픽셀 아트 (안티앨리어싱 없음)
//   · 정수 격자 위에서 도형을 채워 그리고, 색은 아이콘당 3~4색(채도 낮고 더러운 톤)
//   · 바깥쪽에 어두운 갈색 1px 외곽선, 먼지 같은 얼룩 픽셀을 결정적으로 흩뿌림
//   · assets/images/... 에 png 가 있으면 로드되는 즉시 그걸로 덮어쓴다
// ─────────────────────────────────────────────────────────────
import { ASSET_PATHS, loadImageAsset } from './assets.js';

export const ICON_SIZE = 32;
const S = ICON_SIZE;
const OUTLINE = '#1d120c';

const hex = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const hash = (x, y, seed) => { let h = (Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(seed + 7, 2246822519)) >>> 0; h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** 색 인덱스 격자: 0 투명, 1..4 채움색, 5 외곽선 */
class Grid {
  constructor() { this.p = new Uint8Array(S * S); }
  px(x, y, c) { x = Math.floor(x); y = Math.floor(y); if (x >= 0 && y >= 0 && x < S && y < S) this.p[y * S + x] = c; }
  at(x, y) { return x < 0 || y < 0 || x >= S || y >= S ? 0 : this.p[y * S + x]; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c); }
  ellipse(cx, cy, rx, ry, c) {
    for (let y = Math.floor(cy - ry - 1); y <= Math.ceil(cy + ry + 1); y++) for (let x = Math.floor(cx - rx - 1); x <= Math.ceil(cx + rx + 1); x++)
      if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) this.px(x, y, c);
  }
  poly(pts, c) {
    const n = pts.length / 2;
    for (let y = 0; y < S; y++) {
      const yc = y + 0.5, xs = [];
      for (let i = 0; i < n; i++) {
        const x0 = pts[2 * i], y0 = pts[2 * i + 1], x1 = pts[2 * ((i + 1) % n)], y1 = pts[2 * ((i + 1) % n) + 1];
        if ((y0 <= yc && y1 > yc) || (y1 <= yc && y0 > yc)) xs.push(x0 + (yc - y0) * (x1 - x0) / (y1 - y0));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.ceil(xs[k] - 0.5); x <= Math.floor(xs[k + 1] - 0.5); x++) this.px(x, y, c);
    }
  }
  line(x0, y0, x1, y1, c, t = 1) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.rect(x0 - Math.floor((t - 1) / 2), y0 - Math.floor((t - 1) / 2), t, t, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  }
  /** 색 from 인 픽셀 중 조건을 만족하는 것만 to 로 (음영/하이라이트) */
  recolor(from, to, pred) { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (this.p[y * S + x] === from && pred(x, y)) this.p[y * S + x] = to; }
}

/** 격자 → 캔버스: 얼룩 → 외곽선 → 팔레트 적용 */
function renderGrid(g, pal, seed, dirt = 0.07) {
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (g.p[y * S + x] === 1 && hash(x, y, seed) < dirt) g.p[y * S + x] = 2;  // 먼지 얼룩
  const out = [];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++)
    if (g.p[y * S + x] === 0 && (g.at(x + 1, y) || g.at(x - 1, y) || g.at(x, y + 1) || g.at(x, y - 1)) ) out.push(y * S + x);
  for (const i of out) g.p[i] = 5;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  const img = x.createImageData(S, S);
  const cols = [null, ...pal.slice(0, 4).map(hex), hex(OUTLINE)];
  for (let i = 0; i < S * S; i++) {
    const k = g.p[i];
    if (!k || !cols[k]) continue;
    img.data[i * 4] = cols[k][0]; img.data[i * 4 + 1] = cols[k][1]; img.data[i * 4 + 2] = cols[k][2]; img.data[i * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return c;
}

// 각 아이콘: [채움색 1..4, 그리기 함수]. 1=기본 2=그늘 3=하이라이트 4=포인트
// 릴 심볼은 채도 높고 쨍하게(자체 발광 + 후처리 제외), 부적은 낮은 채도의 더러운 톤.
export const SYMBOL_ART = {
  cherry: [['#e8222c', '#8c0e1e', '#ff8080', '#32a02c'], g => {
    g.line(11, 16, 17, 6, 4, 2); g.line(22, 17, 17, 6, 4, 2);
    g.poly([17, 6, 24, 3, 28, 6, 22, 9], 4);
    g.ellipse(10, 23, 6, 6, 1); g.ellipse(22, 24, 6, 6, 1);
    g.recolor(1, 2, (x, y) => (x < 16 ? (x - 10) + (y - 23) > 4 : (x - 22) + (y - 24) > 4));
    g.rect(7, 20, 2, 2, 3); g.rect(19, 21, 2, 2, 3);
  }],
  lemon: [['#ffe22e', '#c89a0c', '#fff59c', '#2ea830'], g => {
    g.ellipse(16, 17, 11, 8, 1);
    g.poly([3, 17, 7, 14, 7, 20], 1); g.poly([29, 17, 25, 14, 25, 20], 1);
    g.poly([22, 8, 27, 5, 27, 9], 4);
    g.recolor(1, 2, (x, y) => y > 19 || x > 26);
    g.rect(10, 12, 4, 2, 3); g.rect(9, 14, 2, 1, 3);
  }],
  bell: [['#ffc41c', '#c27a06', '#ffe888', '#6a3c10'], g => {
    g.ellipse(16, 4, 2, 2, 2);
    g.ellipse(16, 13, 8, 9, 1);
    g.poly([8, 13, 24, 13, 25, 22, 28, 25, 28, 27, 4, 27, 4, 25, 7, 22], 1);
    g.rect(4, 25, 24, 2, 2);
    g.ellipse(16, 28, 3, 2, 4);
    g.recolor(1, 2, (x, y) => x > 19 && y < 25);
    g.rect(11, 9, 2, 9, 3);
  }],
  gem: [['#20c8ee', '#0c68a0', '#a8f2ff', '#4a98f4'], g => {
    g.poly([9, 7, 23, 7, 29, 13, 16, 28, 3, 13], 1);
    g.poly([11, 7, 21, 7, 24, 13, 8, 13], 3);
    g.poly([16, 13, 29, 13, 16, 28], 2);
    g.poly([3, 13, 8, 13, 16, 28], 4);
    g.rect(12, 8, 3, 2, 1);
  }],
  seven: [['#ff3a2c', '#a8141c', '#ff9c6c', '#4a0a10'], g => {
    g.rect(6, 5, 20, 5, 1);
    g.poly([26, 9, 18, 9, 9, 28, 16, 28], 1);
    g.recolor(1, 2, (x, y) => (y >= 8 && y <= 9) || (y > 10 && x + y * 0.4 > 26));
    g.rect(7, 5, 18, 1, 3); g.line(18, 11, 12, 23, 3, 1);
  }],
  key: [['#ffb81c', '#b86c06', '#fff08c', '#5a3408'], g => {
    g.ellipse(9, 10, 7, 7, 1); g.ellipse(9, 10, 3, 3, 0);
    g.line(13, 14, 26, 27, 1, 4);
    g.line(23, 22, 19, 26, 1, 3); g.line(27, 26, 23, 30, 1, 3);
    g.recolor(1, 2, (x, y) => (x - 9) + (y - 10) > 6 && x < 15 || (x > 15 && (x + y) % 5 === 0));
    g.rect(5, 6, 3, 2, 3);
  }],
  skull: [['#f4f4e6', '#a6a6c0', '#ffffff', '#1a1024'], g => {
    g.ellipse(16, 13, 11, 10, 1);
    g.poly([9, 19, 23, 19, 22, 28, 10, 28], 1);
    g.ellipse(11, 14, 3, 3, 4); g.ellipse(21, 14, 3, 3, 4);
    g.poly([16, 18, 14, 22, 18, 22], 4);
    for (const tx of [12, 15, 18, 21]) g.rect(tx, 24, 1, 4, 2);
    g.recolor(1, 2, (x, y) => x > 23);
    g.rect(9, 7, 4, 2, 3);
  }],
};

export const CHARM_ART = {
  rabbit: [['#8a7a62', '#5e5242', '#b0a086', '#6a6a62'], g => {   // 토끼발
    g.line(16, 2, 16, 8, 4, 1); g.ellipse(16, 3, 2, 2, 4);
    g.ellipse(16, 18, 7, 10, 1);
    g.ellipse(10, 28, 3, 3, 1); g.ellipse(16, 29, 3, 3, 1); g.ellipse(22, 28, 3, 3, 1);
    g.recolor(1, 2, x => x > 18);
    g.rect(12, 12, 2, 5, 3); g.rect(9, 30, 2, 1, 4); g.rect(15, 31, 2, 1, 4); g.rect(21, 30, 2, 1, 4);
  }],
  eye: [['#b0a88e', '#3c5a52', '#14100c', '#7a2e26'], g => {      // 유리 눈
    g.ellipse(16, 16, 12, 12, 1);
    g.ellipse(18, 15, 6, 6, 2); g.ellipse(18, 15, 3, 3, 3);
    g.line(5, 20, 9, 18, 4, 1); g.line(6, 11, 10, 13, 4, 1); g.line(24, 23, 27, 20, 4, 1);
    g.rect(19, 12, 2, 2, 1);
  }],
  spoon: [['#8c8a80', '#5e5c54', '#b4b2a4', '#3c3a34'], g => {    // 휜 숟가락
    g.ellipse(10, 9, 6, 8, 1);
    g.line(12, 15, 16, 19, 1, 3); g.line(16, 19, 15, 24, 1, 3); g.line(15, 24, 24, 29, 1, 3);
    g.ellipse(10, 10, 3, 5, 2);
    g.rect(7, 4, 2, 4, 3);
  }],
  lottery: [['#8a7e58', '#6a3a22', '#4a4030', '#a09068'], g => {  // 구멍 난 복권
    g.poly([3, 8, 29, 6, 29, 26, 3, 25], 1);
    for (let i = 0; i < 4; i++) g.rect(6 + i * 6, 11, 4, 4, 2);
    g.rect(6, 19, 18, 2, 3); g.rect(4, 9, 24, 1, 4);
    g.ellipse(22, 21, 4, 4, 0);
  }],
  tooth: [['#a89c78', '#6e6444', '#4a3818', '#c0b490'], g => {    // 썩은 이빨
    g.poly([7, 6, 25, 6, 26, 15, 22, 29, 18, 19, 14, 19, 10, 29, 6, 15], 1);
    g.recolor(1, 2, x => x > 20);
    g.ellipse(19, 10, 3, 3, 3); g.rect(10, 17, 3, 3, 3);
    g.rect(9, 8, 3, 4, 4);
  }],
  voodoo: [['#8a7450', '#5a4a30', '#2a2018', '#8a2a20'], g => {   // 부두 인형
    g.ellipse(16, 8, 6, 6, 1); g.rect(10, 14, 12, 11, 1);
    g.line(10, 16, 4, 21, 1, 3); g.line(22, 16, 28, 21, 1, 3);
    g.line(13, 25, 11, 30, 1, 3); g.line(19, 25, 21, 30, 1, 3);
    g.recolor(1, 2, x => x > 19);
    g.rect(12, 7, 2, 2, 3); g.rect(18, 7, 2, 2, 3); g.rect(13, 11, 6, 1, 3);
    g.rect(22, 11, 3, 3, 4); g.line(22, 13, 16, 19, 3, 1);
  }],
  pocketwatch: [['#8a6a2c', '#5c4620', '#a8a08a', '#14100c'], g => {   // 금 간 회중시계
    g.rect(14, 1, 4, 4, 1); g.ellipse(16, 18, 12, 12, 1);
    g.ellipse(16, 18, 9, 9, 3);
    g.line(16, 18, 16, 11, 4, 1); g.line(16, 18, 20, 20, 4, 1);
    g.line(9, 13, 14, 16, 2, 1); g.line(14, 16, 12, 22, 2, 1); g.line(12, 22, 15, 26, 2, 1);
    g.recolor(1, 2, (x, y) => x + y > 38);
  }],
  card: [['#8c8266', '#5a3a28', '#2a2018', '#7a2e26'], g => {      // 탄 카드
    g.rect(6, 3, 20, 26, 1);
    g.poly([26, 15, 26, 29, 8, 29, 14, 24, 20, 20, 23, 16], 2);
    g.poly([26, 19, 26, 29, 12, 29, 18, 24, 22, 20], 3);
    g.ellipse(13, 11, 3, 3, 4); g.ellipse(19, 11, 3, 3, 4); g.poly([10, 12, 22, 12, 16, 20], 4);
  }],
  moth: [['#4c5c58', '#34423e', '#8a7e62', '#3a3024'], g => {      // 병 속 나방
    g.rect(11, 2, 10, 4, 2);
    g.poly([9, 6, 23, 6, 26, 10, 26, 29, 6, 29, 6, 10], 1);
    g.poly([16, 16, 8, 11, 7, 20], 3); g.poly([16, 16, 24, 11, 25, 20], 3);
    g.rect(15, 12, 2, 9, 4);
    g.recolor(1, 2, x => x > 22);
  }],
  cap: [['#7a3c20', '#4e2614', '#9a5a30', '#3a1c0e'], g => {       // 녹슨 병뚜껑
    const pts = [];
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, r = i % 2 ? 14 : 12; pts.push(16 + Math.cos(a) * r, 16 + Math.sin(a) * r); }
    g.poly(pts, 1); g.ellipse(16, 16, 8, 8, 3);
    g.recolor(3, 1, (x, y) => (x - 16) + (y - 16) > 6);
    g.ellipse(12, 19, 2, 2, 2); g.rect(19, 12, 2, 2, 2);
  }],
  wristwatch: [['#4a3828', '#7c7a70', '#a89e84', '#14100c'], g => { // 고장 난 손목시계
    g.rect(11, 0, 10, 32, 1);
    g.ellipse(16, 16, 9, 9, 2); g.ellipse(16, 16, 7, 7, 3);
    g.line(16, 16, 16, 11, 4, 1); g.line(16, 16, 12, 19, 4, 1);
    g.line(12, 11, 20, 21, 2, 1);
    g.rect(15, 3, 2, 3, 2); g.rect(15, 26, 2, 3, 2);
  }],
  gear: [['#8a4a22', '#5a2c14', '#b87438', '#3a2a20'], g => {      // 녹슨 태엽 (톱니 + 감는 열쇠)
    const pts = [];
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = i % 2 ? 11 : 14; pts.push(15 + Math.cos(a) * r, 16 + Math.sin(a) * r); }
    g.poly(pts, 1); g.ellipse(15, 16, 8, 8, 2); g.ellipse(15, 16, 6, 6, 1); g.ellipse(15, 16, 2, 2, 0);
    g.recolor(1, 2, (x, y) => (x - 15) + (y - 16) > 8);
    g.rect(27, 14, 4, 4, 4); g.rect(25, 15, 3, 2, 4);
    g.rect(10, 9, 3, 3, 3); g.rect(18, 20, 2, 2, 3);
  }],
  metronome: [['#8a5a30', '#4e3018', '#c8a04a', '#1d120c'], g => {   // 금 간 메트로놈
    g.poly([9, 29, 23, 29, 19, 4, 13, 4], 1);
    g.recolor(1, 2, x => x > 17);
    g.line(16, 25, 23, 6, 3, 1); g.rect(20, 10, 5, 3, 3);
    g.rect(12, 27, 9, 2, 3);
    g.line(13, 12, 15, 17, 4, 1); g.line(15, 17, 13, 22, 4, 1);
  }],
  clover: [['#4c9a44', '#2a6228', '#9ad870', '#d8c890'], g => {     // 네잎 클로버 압화
    g.ellipse(11, 11, 6, 6, 1); g.ellipse(21, 11, 6, 6, 1); g.ellipse(11, 21, 6, 6, 1); g.ellipse(21, 21, 6, 6, 1); g.ellipse(16, 16, 3, 3, 1);
    g.recolor(1, 2, (x, y) => x + y > 34 || x > 24);
    g.line(16, 16, 9, 9, 3, 1); g.line(16, 16, 23, 9, 3, 1); g.line(16, 16, 9, 23, 3, 1); g.line(16, 16, 23, 23, 3, 1);
    g.line(17, 22, 20, 31, 4, 2);
  }],
  palm: [['#8a6a48', '#5e4630', '#c8b080', '#9a2a20'], g => {       // 뒤집힌 손바닥 부적
    g.poly([5, 3, 27, 3, 27, 29, 5, 29], 1); g.recolor(1, 2, x => x > 22);
    g.rect(7, 5, 18, 1, 3);
    g.ellipse(16, 12, 7, 6, 3);                                       // 손바닥
    for (let i = 0; i < 5; i++) g.line(10 + i * 3, 16, 9 + i * 3 + (i - 2), 26, 3, 2);   // 아래로 뻗은 손가락 (뒤집힘)
    g.ellipse(16, 12, 3, 2, 4); g.ellipse(16, 12, 1, 1, 2);            // 손바닥의 붉은 눈
  }],
  redstone: [['#c42a2a', '#7a1414', '#ff8a7a', '#2a0808'], g => {   // 빨간 반짝이 돌
    g.poly([8, 10, 16, 4, 25, 9, 27, 20, 19, 28, 9, 25, 4, 17], 1);
    g.poly([16, 4, 25, 9, 27, 20, 16, 16], 2); g.poly([27, 20, 19, 28, 16, 16], 2);
    g.line(9, 11, 15, 7, 3, 1); g.line(8, 17, 8, 20, 3, 1);
    g.rect(21, 6, 1, 4, 3); g.rect(19, 8, 5, 1, 3);                   // 반짝이는 십자
    g.rect(5, 26, 1, 3, 3); g.rect(4, 27, 3, 1, 3);
  }],
  fakecoin: [['#a08c4a', '#6c5c2a', '#d8cc88', '#3c3010'], g => {   // 가짜 동전
    g.ellipse(16, 16, 12, 12, 1); g.ellipse(16, 16, 9, 9, 2); g.ellipse(16, 16, 8, 8, 1);
    g.recolor(1, 2, (x, y) => x + y > 34);
    g.rect(12, 10, 8, 2, 4); g.rect(18, 12, 2, 3, 4); g.rect(14, 15, 5, 2, 4); g.rect(14, 17, 2, 3, 4); g.rect(14, 22, 3, 2, 4);   // "?"
    g.line(8, 7, 11, 12, 4, 1); g.line(11, 12, 9, 16, 4, 1);          // 금
  }],
  chili: [['#4cae3c', '#2a6a22', '#a0e870', '#6a4a22'], g => {      // 풋고추
    g.poly([8, 9, 14, 6, 22, 11, 27, 21, 28, 29, 22, 26, 14, 19, 8, 14], 1);
    g.recolor(1, 2, (x, y) => y > x * 0.55 + 9);
    g.line(11, 9, 22, 15, 3, 1);
    g.rect(4, 4, 6, 3, 4); g.rect(6, 6, 3, 4, 4); g.rect(3, 3, 2, 2, 4);
  }],
  horseshoe: [['#8a5a30', '#5a3418', '#b88850', '#1c1208'], g => {  // 녹슨 편자
    g.ellipse(16, 16, 12, 13, 1); g.ellipse(16, 18, 7, 9, 0); g.rect(9, 22, 14, 11, 0);
    g.recolor(1, 2, (x, y) => x + y > 36 || y > 26);
    for (const [x, y] of [[6, 11], [8, 7], [24, 11], [22, 7], [5, 17], [26, 17]]) g.rect(x, y, 2, 2, 4);
    g.rect(14, 4, 4, 2, 3); g.rect(10, 6, 3, 1, 3);
  }],
  dice: [['#d8c070', '#9a7e30', '#fff0b0', '#3a2a08'], g => {       // 금 간 주사위
    g.rect(5, 5, 22, 22, 1); g.recolor(1, 2, x => x > 21); g.rect(5, 5, 22, 1, 3);
    for (const [x, y] of [[9, 9], [20, 9], [14, 14], [9, 20], [20, 20]]) g.rect(x, y, 3, 3, 4);
    g.line(15, 5, 12, 12, 4, 1); g.line(12, 12, 17, 18, 4, 1); g.line(17, 18, 14, 27, 4, 1);
  }],
  cathair: [['#2c2c34', '#14141a', '#6e6e80', '#a09068'], g => {    // 검은 고양이 털
    for (let i = 0; i < 9; i++) { const a = (-70 + i * 17) * Math.PI / 180; g.line(16, 24, Math.round(16 + Math.sin(a) * 15), Math.round(24 - Math.cos(a) * 20), 1, 2); }
    g.recolor(1, 2, (x, y) => x > 17 && y < 20);
    g.line(15, 8, 13, 14, 3, 1); g.line(21, 10, 22, 15, 3, 1);
    g.rect(12, 22, 8, 3, 4); g.rect(13, 25, 2, 4, 4); g.rect(17, 25, 2, 3, 4);   // 묶은 끈
  }],
  candle: [['#a89c78', '#78704e', '#c8742a', '#4a4438'], g => {    // 초 토막
    g.poly([16, 3, 19, 8, 16, 11, 13, 8], 3);
    g.rect(15, 11, 2, 3, 4);
    g.rect(9, 14, 14, 12, 1); g.ellipse(16, 14, 7, 2, 1);
    g.recolor(1, 2, x => x > 18); g.rect(21, 16, 2, 6, 2);
    g.rect(6, 27, 20, 3, 4);
  }],
};

const SEEDS = {};
function buildIcon(kind, id, art) {
  const [pal, draw] = art[id] || [['#555555', '#333333', '#777777', '#222222'], g => g.rect(8, 8, 16, 16, 1)];
  const g = new Grid();
  draw(g);
  SEEDS[kind + id] = SEEDS[kind + id] ?? [...(kind + id)].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) % 9973;
  const c = renderGrid(g, pal, SEEDS[kind + id], kind === 'symbol' ? 0 : 0.07);   // 심볼은 또렷하게(얼룩 없음)
  c.dataset.source = 'procedural';
  const x = c.getContext('2d');
  // 파일 교체: 있으면 덮어씀 (정수 격자 그대로, 보간 없음)
  loadImageAsset(ASSET_PATHS[kind](id)).then(img => {
    if (!img) return;
    x.clearRect(0, 0, S, S);
    x.imageSmoothingEnabled = false;
    x.drawImage(img, 0, 0, S, S);
    c.dataset.source = 'file';
    c.dispatchEvent(new Event('iconupdated'));
  });
  return c;
}

const cache = new Map();
function getIcon(kind, id, art) {
  const key = kind + ':' + id;
  if (!cache.has(key)) cache.set(key, buildIcon(kind, id, art));
  return cache.get(key);
}

/** 릴 심볼 아이콘 캔버스 (공유 인스턴스 — 그려서 쓸 것) */
export const getSymbolIcon = id => getIcon('symbol', id, SYMBOL_ART);
/** 부적 아이콘 캔버스 */
export const getCharmIcon = id => getIcon('charm', id, CHARM_ART);

/** 아이콘을 독립된 <canvas> 로 복사 (2D 화면 DOM 용) */
export function iconElement(kind, id, scale = 2) {
  const src = kind === 'symbol' ? getSymbolIcon(id) : getCharmIcon(id);
  const c = document.createElement('canvas');
  c.width = c.height = S;
  c.style.width = c.style.height = Math.round(S * scale) + 'px';
  c.className = 'px';
  const x = c.getContext('2d');
  const paint = () => { x.clearRect(0, 0, S, S); x.drawImage(src, 0, 0); };
  paint();
  if (src.dataset.source !== 'file') src.addEventListener('iconupdated', paint, { once: true });
  return c;
}
