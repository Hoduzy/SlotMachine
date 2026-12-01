// ─────────────────────────────────────────────────────────────
//  릴 심볼 / 부적 아이콘 — 32x32 픽셀 캔버스로 절차적 생성
//  assets/images/... 에 png가 있으면 로드되는 즉시 그걸로 덮어쓴다.
//  (2단계에서 같은 캔버스를 Three.js CanvasTexture 로 재사용)
// ─────────────────────────────────────────────────────────────
import { ASSET_PATHS, loadImageAsset } from './assets.js';

export const ICON_SIZE = 32;
const S = ICON_SIZE;

function makeCanvas() {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  x.imageSmoothingEnabled = false;
  return [c, x];
}

// 작은 결정적 난수 (아이콘마다 같은 얼룩)
function hashRng(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
}

/** 안티앨리어싱 제거 + 거친 얼룩 노이즈 + 1px 어두운 외곽선 */
function grit(c, x, seed) {
  const d = x.getImageData(0, 0, S, S);
  const p = d.data;
  const rnd = hashRng(seed);
  for (let i = 0; i < p.length; i += 4) {
    if (p[i + 3] < 110) { p[i + 3] = 0; continue; }
    p[i + 3] = 255;
    const n = 0.78 + rnd() * 0.3;
    p[i] = Math.min(255, p[i] * n); p[i + 1] = Math.min(255, p[i + 1] * n); p[i + 2] = Math.min(255, p[i + 2] * n);
  }
  // 외곽선
  const solid = i => p[i + 3] === 255;
  const out = new Uint8Array(S * S);
  for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
    const i = (y * S + xx) * 4;
    if (solid(i)) continue;
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => {
      const nx = xx + dx, ny = y + dy;
      return nx >= 0 && ny >= 0 && nx < S && ny < S && solid((ny * S + nx) * 4) && !out[ny * S + nx];
    });
    if (nb) out[y * S + xx] = 1;
  }
  for (let k = 0; k < out.length; k++) if (out[k]) { const i = k * 4; p[i] = 18; p[i + 1] = 16; p[i + 2] = 14; p[i + 3] = 255; }
  x.putImageData(d, 0, 0);
}

const circle = (x, cx, cy, r, col) => { x.fillStyle = col; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); };
const ellipse = (x, cx, cy, rx, ry, rot, col) => { x.fillStyle = col; x.beginPath(); x.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2); x.fill(); };
const rect = (x, a, b, w, h, col) => { x.fillStyle = col; x.fillRect(a, b, w, h); };
const poly = (x, pts, col) => { x.fillStyle = col; x.beginPath(); x.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]); x.closePath(); x.fill(); };
const line = (x, pts, col, w) => { x.strokeStyle = col; x.lineWidth = w; x.lineCap = 'square'; x.beginPath(); x.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) x.lineTo(pts[i], pts[i + 1]); x.stroke(); };

// ── 릴 심볼 ─────────────────────────────────────────────────
export const SYMBOL_DRAW = {
  cherry(x) {
    line(x, [16, 4, 10, 18], '#4a3a1c', 2);
    line(x, [16, 4, 22, 19], '#4a3a1c', 2);
    ellipse(x, 19, 6, 5, 2, -0.4, '#4f5a2c');
    circle(x, 10, 22, 6, '#7e2418'); circle(x, 22, 22, 6, '#8c2a1c');
    rect(x, 7, 19, 2, 2, '#c07a5a'); rect(x, 19, 19, 2, 2, '#c07a5a');
  },
  lemon(x) {
    ellipse(x, 16, 17, 11, 8, -0.3, '#a8903a');
    circle(x, 6, 21, 2, '#a8903a'); circle(x, 26, 13, 2, '#a8903a');
    rect(x, 12, 12, 4, 2, '#d6c070');
  },
  bell(x) {
    poly(x, [16, 4, 22, 9, 24, 21, 27, 24, 5, 24, 8, 21, 10, 9], '#9a7428');
    rect(x, 15, 2, 2, 3, '#5a4418');
    circle(x, 16, 26, 3, '#5a4418');
    rect(x, 12, 10, 2, 9, '#d0a850');
  },
  gem(x) {
    poly(x, [9, 8, 23, 8, 28, 14, 16, 28, 4, 14], '#3f6a62');
    poly(x, [9, 8, 23, 8, 20, 14, 12, 14], '#6fa094');
    poly(x, [12, 14, 20, 14, 16, 28], '#2c4c46');
    rect(x, 11, 9, 3, 2, '#b8d8cc');
  },
  seven(x) {
    poly(x, [6, 5, 26, 5, 26, 10, 16, 28, 10, 28, 19, 11, 6, 11], '#c8561e');
    poly(x, [6, 5, 26, 5, 25, 7, 6, 7], '#e88a3a');
  },
  key(x) {
    circle(x, 9, 11, 6, '#8a6a30');
    circle(x, 9, 11, 2.5, 'rgba(0,0,0,0)');
    x.save(); x.globalCompositeOperation = 'destination-out'; circle(x, 9, 11, 2.5, '#000'); x.restore();
    line(x, [14, 15, 27, 27], '#8a6a30', 4);
    line(x, [22, 22, 18, 26], '#8a6a30', 3);
    line(x, [25, 25, 22, 29], '#8a6a30', 3);
  },
  skull(x) {
    ellipse(x, 16, 13, 11, 10, 0, '#bdb59c');
    rect(x, 10, 19, 12, 8, '#bdb59c');
    circle(x, 11, 13, 3.5, '#120e0c'); circle(x, 21, 13, 3.5, '#120e0c');
    poly(x, [16, 17, 14, 21, 18, 21], '#120e0c');
    for (let i = 0; i < 4; i++) rect(x, 11 + i * 3, 24, 1, 4, '#3a2e26');
    rect(x, 10, 6, 3, 2, '#e4dcc4');
  },
};

// ── 부적 ──────────────────────────────────────────────────
export const CHARM_DRAW = {
  rabbit(x) { // 토끼발
    line(x, [16, 3, 16, 9], '#7a6a3a', 2); circle(x, 16, 3, 2, '#9a8a5a');
    ellipse(x, 16, 19, 8, 11, 0, '#a89880');
    circle(x, 11, 28, 3, '#8a7a64'); circle(x, 16, 29, 3, '#8a7a64'); circle(x, 21, 28, 3, '#8a7a64');
  },
  eye(x) { // 유리 눈
    circle(x, 16, 16, 12, '#c8c4b4');
    circle(x, 18, 15, 6, '#3c5a52'); circle(x, 18, 15, 3, '#0c0c0c');
    rect(x, 19, 12, 2, 2, '#f0f0e0');
    line(x, [6, 22, 10, 20], '#7a2418', 1); line(x, [7, 11, 11, 13], '#7a2418', 1);
  },
  spoon(x) { // 휜 숟가락
    ellipse(x, 10, 9, 6, 8, 0.5, '#8c8a84');
    ellipse(x, 10, 9, 3, 5, 0.5, '#5c5a56');
    line(x, [13, 15, 18, 19, 17, 24, 25, 29], '#8c8a84', 3);
  },
  lottery(x) { // 구멍 난 복권
    poly(x, [3, 8, 29, 6, 29, 26, 3, 25], '#b4a070');
    for (let i = 0; i < 4; i++) rect(x, 6 + i * 6, 11, 4, 4, '#7a2a1c');
    rect(x, 6, 19, 18, 2, '#5a4a30');
    x.save(); x.globalCompositeOperation = 'destination-out'; circle(x, 22, 21, 3.5, '#000'); x.restore();
  },
  tooth(x) { // 썩은 이빨
    poly(x, [7, 6, 25, 6, 26, 15, 22, 29, 18, 19, 14, 19, 10, 29, 6, 15], '#bcb088');
    circle(x, 19, 10, 3, '#4a3418'); rect(x, 10, 17, 3, 3, '#6a5020');
  },
  voodoo(x) { // 부두 인형
    circle(x, 16, 8, 6, '#8a7450');
    rect(x, 10, 14, 12, 11, '#8a7450');
    line(x, [10, 16, 4, 20], '#8a7450', 3); line(x, [22, 16, 28, 20], '#8a7450', 3);
    line(x, [13, 25, 11, 30], '#8a7450', 3); line(x, [19, 25, 21, 30], '#8a7450', 3);
    line(x, [12, 6, 14, 8], '#100c0a', 1); line(x, [14, 6, 12, 8], '#100c0a', 1);
    line(x, [18, 6, 20, 8], '#100c0a', 1); line(x, [20, 6, 18, 8], '#100c0a', 1);
    line(x, [22, 12, 13, 19], '#9c9a94', 1); circle(x, 23, 11, 2, '#b8281c');
  },
  pocketwatch(x) { // 금 간 회중시계
    circle(x, 16, 5, 3, '#8a6a30');
    circle(x, 16, 18, 12, '#8a6a30'); circle(x, 16, 18, 9, '#c8c0a4');
    line(x, [16, 18, 16, 12], '#100c0a', 1); line(x, [16, 18, 20, 20], '#100c0a', 1);
    line(x, [9, 12, 13, 17, 11, 21, 15, 26], '#3a3028', 1);
  },
  card(x) { // 탄 카드
    poly(x, [6, 4, 26, 4, 26, 28, 6, 28], '#c4b89c');
    poly(x, [17, 28, 26, 19, 26, 28], '#18120e'); poly(x, [14, 28, 26, 16, 26, 19, 17, 28], '#5a2a14');
    poly(x, [16, 9, 20, 15, 16, 21, 12, 15], '#8c2418');
  },
  moth(x) { // 병 속 나방
    rect(x, 12, 2, 8, 4, '#5a4430');
    poly(x, [10, 6, 22, 6, 25, 10, 25, 29, 7, 29, 7, 10], '#4c5c58');
    poly(x, [16, 17, 9, 12, 9, 22], '#8c8068'); poly(x, [16, 17, 23, 12, 23, 22], '#8c8068');
    rect(x, 15, 13, 2, 9, '#3a3024');
    rect(x, 9, 9, 2, 14, '#8aa09c');
  },
  cap(x) { // 녹슨 병뚜껑
    const pts = [];
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, r = i % 2 ? 13 : 11; pts.push(16 + Math.cos(a) * r, 16 + Math.sin(a) * r); }
    poly(x, pts, '#7a3c20');
    circle(x, 16, 16, 8, '#9a5a30');
    circle(x, 12, 19, 3, '#5a2a14'); circle(x, 20, 12, 2, '#5a2a14');
  },
  wristwatch(x) { // 고장 난 손목시계
    rect(x, 11, 1, 10, 30, '#3a2a20');
    circle(x, 16, 16, 9, '#7c7a72'); circle(x, 16, 16, 7, '#b4ac94');
    line(x, [16, 16, 16, 11], '#100c0a', 1); line(x, [16, 16, 12, 19], '#100c0a', 1);
    line(x, [12, 11, 20, 21], '#e8e4d0', 1);
  },
  candle(x) { // 초 토막
    ellipse(x, 16, 7, 3, 5, 0, '#e07a28'); ellipse(x, 16, 8, 1.5, 3, 0, '#f0c060');
    rect(x, 15, 11, 2, 3, '#1a1410');
    rect(x, 10, 14, 12, 14, '#c8bc98');
    rect(x, 10, 14, 4, 6, '#e0d8bc'); rect(x, 19, 14, 3, 9, '#a89c7c');
    ellipse(x, 16, 29, 10, 2, 0, '#5a5048');
  },
};

function buildIcon(kind, id, drawers) {
  const [c, x] = makeCanvas();
  const draw = drawers[id];
  if (draw) draw(x);
  else { rect(x, 6, 6, 20, 20, '#555'); }
  grit(c, x, kind + id);
  c.dataset.source = 'procedural';
  // 파일 교체: 있으면 덮어씀
  loadImageAsset(ASSET_PATHS[kind](id)).then(img => {
    if (!img) return;
    x.clearRect(0, 0, S, S);
    x.drawImage(img, 0, 0, S, S);
    c.dataset.source = 'file';
    c.dispatchEvent(new Event('iconupdated'));
  });
  return c;
}

const cache = new Map();
function getIcon(kind, id, drawers) {
  const key = kind + ':' + id;
  if (!cache.has(key)) cache.set(key, buildIcon(kind, id, drawers));
  return cache.get(key);
}

/** 릴 심볼 아이콘 캔버스 (공유 인스턴스 — 그려서 쓸 것) */
export const getSymbolIcon = id => getIcon('symbol', id, SYMBOL_DRAW);
/** 부적 아이콘 캔버스 */
export const getCharmIcon = id => getIcon('charm', id, CHARM_DRAW);

/** 아이콘을 독립된 <canvas> 로 복사 (DOM 여러 곳에 쓸 때) */
export function iconElement(kind, id, scale = 2) {
  const src = kind === 'symbol' ? getSymbolIcon(id) : getCharmIcon(id);
  const c = document.createElement('canvas');
  c.width = c.height = S;
  c.style.width = c.style.height = S * scale + 'px';
  c.className = 'px';
  const x = c.getContext('2d');
  const paint = () => { x.clearRect(0, 0, S, S); x.drawImage(src, 0, 0); };
  paint();
  if (src.dataset.source !== 'file') src.addEventListener('iconupdated', paint, { once: true });
  return c;
}
