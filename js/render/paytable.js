// ─────────────────────────────────────────────────────────────
//  벽 지급표 — 슬롯머신 왼쪽 벽에 테이프로 붙인, 누렇게 바랜 A4 종이 한 장 (3D 평면)
//   · 종이: 살짝 구겨져 휘어 있고 한쪽 귀퉁이가 들려 있다. 얼룩/접힌 자국. 일반 파이프라인(팔레트·디더링)을 거친다.
//   · 잉크: 옛날 프린터 느낌의 검은 픽셀 글자·아이콘. 글자 "획"만 후처리 제외(LED 처럼 읽히게).
//   · 내용은 js/paytable.js 가 게임 데이터에서 만든다. 부적/거래로 값이 바뀌면 원래 숫자에 파란 볼펜으로 줄을
//     긋고 옆에 새 숫자를 손글씨처럼 써넣는다.
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { SYMBOLS } from '../config.js';
import { getSymbolIcon } from '../icons.js';
import { mat, screenMat } from './ps1.js';
import { canvasTexture } from './textures.js';
import { drawText, frameRect, textWidth } from './pixfont.js';
import { buildPaytableData } from '../paytable.js';

export const PAPER_W = 0.27, PAPER_H = 0.372;          // 패턴 11종이 들어가도록 A4 보다 크고 세로로 긴 종이 (m)
export const PAPER_ROWS = 354;                           // 종이 텍스처 행 수
const CW = 256, CH = PAPER_ROWS;                              // 캔버스 (텍스처 밀도 ≈ 950 texel/m)
const INK = '#16110a', INK_FAINT = '#4e432c', RED = '#b4161b', BLUE = '#2646d0';
const M = 8;

function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296); }

// ── 종이 질감 (배경 레이어) ──────────────────────────────────
function makePaperCanvas() {
  const c = document.createElement('canvas'); c.width = CW; c.height = CH;
  const x = c.getContext('2d', { willReadFrequently: true });
  const r = rng(77);
  const base = [176, 160, 114];                               // 누렇게 바랜 종이
  x.fillStyle = `rgb(${base})`; x.fillRect(0, 0, CW, CH);
  for (let y = 0; y < CH; y += 2) for (let xx = 0; xx < CW; xx += 2) { const n = (r() - 0.5) * 18; x.fillStyle = `rgb(${base[0] + n},${base[1] + n},${base[2] + n * 0.8})`; x.fillRect(xx, y, 2, 2); }
  for (let i = 0; i < 700; i++) { const n = (r() - 0.5) * 50; x.fillStyle = `rgb(${base[0] + n},${base[1] + n},${base[2] + n * 0.8})`; x.fillRect(Math.floor(r() * CW), Math.floor(r() * CH), 1, 1); }
  // 얼룩: 갈색 번짐 여러 개 + 커피 자국 고리
  for (let b = 0; b < 9; b++) {
    const bx = r() * CW, by = r() * CH, br = 8 + r() * 22;
    for (let k = 0; k < 40; k++) { x.fillStyle = `rgba(96,70,36,${0.06 + r() * 0.1})`; x.fillRect(Math.floor(bx + (r() - 0.5) * br * 2), Math.floor(by + (r() - 0.5) * br * 2), 2 + Math.floor(r() * 4), 2 + Math.floor(r() * 3)); }
  }
  const cx = 198, cy = 292, cr = 19;                           // 커피잔 자국
  for (let a = 0; a < 360; a += 3) { const px = Math.round(cx + Math.cos(a * Math.PI / 180) * cr), py = Math.round(cy + Math.sin(a * Math.PI / 180) * cr * 0.92); x.fillStyle = `rgba(92,60,28,${0.22 + 0.2 * Math.sin(a * 0.07)})`; x.fillRect(px, py, 2, 2); }
  for (let i = 0; i < 30; i++) { x.fillStyle = 'rgba(80,52,24,0.25)'; x.fillRect(Math.floor(cx + (r() - 0.5) * 34), Math.floor(cy + (r() - 0.5) * 30), 1 + Math.floor(r() * 2), 1); }
  // 가장자리 그을음/닳음
  for (let i = 0; i < CW; i++) for (let k = 0; k < 5; k++) { const a = 0.18 - k * 0.035; x.fillStyle = `rgba(70,50,26,${a})`; x.fillRect(i, k, 1, 1); x.fillRect(i, CH - 1 - k, 1, 1); }
  for (let j = 0; j < CH; j++) for (let k = 0; k < 5; k++) { const a = 0.18 - k * 0.035; x.fillStyle = `rgba(70,50,26,${a})`; x.fillRect(k, j, 1, 1); x.fillRect(CW - 1 - k, j, 1, 1); }
  // 접힌 자국: 3단 접기(가로 두 줄) + 세로 한 줄. 어두운 선 + 바로 옆 밝은 선
  const crease = (x0, y0, x1, y1) => {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    for (let i = 0; i <= n; i++) {
      const px = Math.round(x0 + (x1 - x0) * i / n), py = Math.round(y0 + (y1 - y0) * i / n);
      if (r() < 0.93) { x.fillStyle = 'rgba(80,58,30,0.5)'; x.fillRect(px, py, 1, 1); }
      x.fillStyle = 'rgba(228,214,166,0.4)'; x.fillRect(px + (x0 === x1 ? 1 : 0), py + (x0 === x1 ? 0 : 1), 1, 1);
    }
  };
  crease(0, 118, CW, 119); crease(0, 236, CW, 235); crease(128, 0, 129, CH);
  return c;
}

// ── 아이콘을 옛날 프린터 느낌(하프톤)의 1비트 16x16 으로 ──────────
function halftone(src, color) {
  const out = document.createElement('canvas'); out.width = out.height = 16;
  const o = out.getContext('2d'); o.fillStyle = color;
  const rb = document.createElement('canvas'); rb.width = rb.height = 32;
  const rx = rb.getContext('2d', { willReadFrequently: true }); rx.drawImage(src, 0, 0);
  const d = rx.getImageData(0, 0, 32, 32).data;
  for (let by = 0; by < 16; by++) for (let bx = 0; bx < 16; bx++) {
    let a = 0, l = 0, dark = 0;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      const k = ((by * 2 + j) * 32 + bx * 2 + i) * 4;
      if (d[k + 3] > 128) { const lum = 0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2]; a++; l += lum; if (lum < 60) dark++; }
    }
    if (!a) continue;
    l /= a;
    const ink = dark > 0 || l < 110 || (l < 170 && ((bx + by) & 1) === 0) || (l < 225 && (bx & 1) === 0 && (by & 1) === 0);
    if (ink) o.fillRect(bx, by, 1, 1);
  }
  return out;
}

// ── 한글 한 줄을 임계값으로 찍어서 픽셀 글자처럼 (한글 도트 폰트가 없어서) ──
function drawPixelKorean(ctx, text, x, y, size, color) {
  const t = document.createElement('canvas');
  const font = `bold ${size}px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR","Noto Sans KR",sans-serif`;
  const tc = t.getContext('2d', { willReadFrequently: true });
  tc.font = font;
  const w = Math.ceil(tc.measureText(text).width) + 2;
  t.width = w; t.height = size + 4;
  tc.font = font; tc.textBaseline = 'top'; tc.fillStyle = '#000';
  tc.fillText(text, 1, 1);
  const d = tc.getImageData(0, 0, w, t.height).data;
  ctx.fillStyle = color;
  for (let j = 0; j < t.height; j++) for (let i = 0; i < w; i++) if (d[(j * w + i) * 4 + 3] > 90) ctx.fillRect(x + i, y + j, 1, 1);
  return w;
}

// ── 파란 볼펜: 줄 긋기 + 손글씨 숫자 ────────────────────────────
function strike(ctx, x, y, w, h) {
  ctx.fillStyle = BLUE;
  const n = w + 6;
  for (let i = 0; i <= n; i++) { const px = x - 3 + i, py = Math.round(y + h - 1 - (h - 2) * i / n + Math.sin(i * 0.9) * 0.6); ctx.fillRect(px, py, 1, 2); }
}
function handwrite(ctx, str, x, y, s) {
  let cx = x;
  [...String(str)].forEach((ch, i) => {
    const dy = ((i * 7 + 2) % 3) - 1, dx = (i * 5) % 2;
    drawText(ctx, ch, cx + dx, y + dy, s, BLUE);
    cx += (ch === '.' ? 3 : 6) * s - (i % 2);
  });
  ctx.fillStyle = BLUE;                                          // 밑줄 (살짝 출렁)
  for (let i = 0; i < cx - x; i++) ctx.fillRect(x + i, y + 7 * s + 2 + ((i >> 3) & 1), 1, 1);
  return cx - x;
}
const fmt = n => (Number.isInteger(n) ? String(n) : String(+n.toFixed(2)));

/** 값 하나를 그린다: 인쇄된 원래 값, 바뀌었으면 줄 긋고 옆에 새 값 */
function drawValue(ctx, prefix, base, now, x, y, color = INK, compact = false) {
  const printed = prefix + fmt(base);
  const changed = Math.abs(now - base) > 1e-9;
  if (changed && compact) {                                       // 칸이 좁은 곳: 원래 값은 작게(줄 그음), 새 값은 크게 손글씨
    const w = drawText(ctx, printed, x, y + 6, 1, color);
    strike(ctx, x, y + 6, w, 7);
    handwrite(ctx, prefix + fmt(now), x + w + 4, y - 1, 2);
    return w;
  }
  const w = drawText(ctx, printed, x, y, 2, color);
  if (changed) { strike(ctx, x, y, w, 14); handwrite(ctx, prefix + fmt(now), x + w + 6, y - 1, 2); }
  return w;
}

/** 잉크 레이어 전체를 그린다 */
export function drawInk(ctx, data) {
  ctx.clearRect(0, 0, CW, CH);
  drawText(ctx, 'PAYTABLE', M, 9, 3, INK);
  ctx.fillStyle = INK; ctx.fillRect(M, 34, CW - 2 * M, 2);
  if (data.global !== 1) handwrite(ctx, '\u00d7' + fmt(data.global), CW - M - 36, 14, 1);

  // 심볼 (해골 제외 6개는 2열 3줄)
  const syms = data.symbols.filter(s => s.id !== 'skull');
  syms.forEach((s, i) => {
    const x0 = M + (i % 2) * 120, y0 = 42 + Math.floor(i / 2) * 20;
    ctx.drawImage(halftone(getSymbolIcon(s.id), INK), x0, y0);
    drawValue(ctx, '', s.base, s.now, x0 + 22, y0 + 1);
  });
  // 해골: 빨간 잉크 "0 / 3개 이상 = 무효"
  const sk = data.symbols.find(s => s.id === 'skull');
  const sy = 42 + 3 * 20;
  ctx.drawImage(halftone(getSymbolIcon('skull'), RED), M, sy);
  drawPixelKorean(ctx, `${fmt(sk.base)} / ${data.skullBust}개 이상 = 무효`, M + 22, sy + 2, 12, RED);
  ctx.fillStyle = INK_FAINT; for (let x = M; x < CW - M; x += 4) ctx.fillRect(x, 120, 2, 1);

  // 패턴 11종: 5x3 격자 그림(해당 칸 검게) + "×4" 배수. 두 줄(열)로 나눠 6행 x 2열. 내용은 패턴 데이터 표에서 자동으로
  const COLW = (CW - 2 * M) / 2, ROWH = 23, TOP = 130;
  data.patterns.forEach((p, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const gx = M + col * COLW + (col ? 4 : 0), y0 = TOP + row * ROWH;
    const set = new Set(p.cells.map(([r, c]) => r + ',' + c));
    for (let r = 0; r < data.rows; r++) for (let c = 0; c < data.cols; c++) {
      if (set.has(r + ',' + c)) { ctx.fillStyle = INK; ctx.fillRect(gx + c * 6, y0 + r * 6, 5, 5); }
      else frameRect(ctx, gx + c * 6, y0 + r * 6, 5, 5, 1, INK_FAINT);
    }
    drawValue(ctx, '\u00d7', p.base, p.now, gx + 29 + 7, y0 + 2, INK, true);
  });
  const fy = TOP + 6 * ROWH + 2;
  ctx.fillStyle = INK_FAINT; for (let x = M; x < CW - M; x += 4) ctx.fillRect(x, fy, 2, 1);
  drawPixelKorean(ctx, '당첨금 = 심볼 가치 \u00d7 패턴 배수', M, fy + 5, 12, INK);
  drawPixelKorean(ctx, '높은 패턴에 포함된 낮은 패턴은 계산하지 않음', M, fy + 21, 12, INK);
  {                                                                         // 행운 규칙 한 줄: 종이 폭에 맞게 글자 크기를 줄여서
    const line = 'LUCK N = 같은 심볼 최소 N칸 / LUCK 15 = 잭팟', mc = document.createElement('canvas').getContext('2d');
    let size = 12;
    for (; size > 8; size--) { mc.font = `bold ${size}px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR","Noto Sans KR",sans-serif`; if (mc.measureText(line).width + 2 <= CW - 2 * M) break; }
    drawPixelKorean(ctx, line, M, fy + 37, size, INK);
  }

  // 인쇄가 고르지 않은 느낌: 잉크 픽셀 일부를 옅게
  const img = ctx.getImageData(0, 0, CW, CH), d = img.data, r = rng(3);
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 0 && d[i] < 40 && d[i + 2] < 40 && r() < 0.07) { d[i] = 70; d[i + 1] = 58; d[i + 2] = 38; }
  ctx.putImageData(img, 0, 0);
}

// ── 3D: 휘고 구겨지고 한쪽 귀퉁이가 들린 종이 ─────────────────
const Z0 = 0.003;
export function paperZ(u, v) {                       // u: 0 왼쪽 → 1 오른쪽, v: 0 아래 → 1 위
  let z = Z0 + 0.005 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v);                       // 가운데가 살짝 부풀음
  z += 0.0014 * Math.sin(u * 11 + v * 5) * Math.sin(v * 9 - u * 3);                          // 구김
  z -= 0.0012 * Math.exp(-Math.pow((v - 1 / 3) / 0.012, 2)) + 0.0012 * Math.exp(-Math.pow((v - 2 / 3) / 0.012, 2)); // 접힌 골
  const t = Math.max(0, Math.min(1, (u + (1 - v) - 1.3) / 0.7));                            // 오른쪽 아래 귀퉁이 들림
  z += 0.04 * t * t;
  return Math.max(0.0012, z);
}
function makeGeometry(lift = 0) {
  const g = new THREE.PlaneGeometry(PAPER_W, PAPER_H, 14, 20);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, paperZ(p.getX(i) / PAPER_W + 0.5, p.getY(i) / PAPER_H + 0.5) + lift);
  g.computeVertexNormals();
  return g;
}

export function buildPaytable(scene, pos = new THREE.Vector3(-0.8, 1.45, -1.5)) {
  const group = new THREE.Group();
  group.position.copy(pos);
  scene.add(group);
  const paper = makePaperCanvas();
  const paperTex = canvasTexture(paper);
  const inkCanvas = document.createElement('canvas'); inkCanvas.width = CW; inkCanvas.height = CH;
  const ictx = inkCanvas.getContext('2d', { willReadFrequently: true }); ictx.imageSmoothingEnabled = false;
  const inkTex = canvasTexture(inkCanvas);

  // 종이: 조명을 받되 약한 자체 발광으로 방 안에서 읽히게
  const paperMat = mat({ map: paperTex, emissive: 0xffffff, emissiveMap: paperTex, noSnap: true });   // 종이는 정점 떨림 없이 (글자가 일그러지지 않게)
  paperMat.emissiveIntensity = 0.28; paperMat.color.setScalar(0.85);
  const bgMesh = new THREE.Mesh(makeGeometry(0), paperMat);
  const fgMesh = new THREE.Mesh(makeGeometry(0.0022), screenMat(inkTex, { cut: true, snapOff: true }));
  bgMesh.userData.action = fgMesh.userData.action = 'paytable';
  group.add(bgMesh, fgMesh);

  // 테이프 네 귀퉁이 (오른쪽 아래는 들려서 떨어져 가는 중)
  const tapeMat = mat({ color: 0xb8a67a, transparent: true, opacity: 0.72, depthWrite: false });
  const corners = [[-1, 1, 0.78], [1, 1, -0.78], [-1, -1, -0.78], [1, -1, 0.78]];
  corners.forEach(([sx, sy, rot], i) => {
    const u = sx > 0 ? 1 : 0, v = sy > 0 ? 1 : 0;
    const tape = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.02), tapeMat);
    tape.position.set(sx * (PAPER_W / 2 - 0.006), sy * (PAPER_H / 2 - 0.006), paperZ(u, v) + 0.0035);
    tape.rotation.z = rot;
    if (i === 3) { tape.rotation.x = -0.55; tape.position.z += 0.012; tape.position.x -= 0.004; }   // 들린 귀퉁이의 테이프
    group.add(tape);
  });

  let sig = '';
  return {
    group, targets: [bgMesh, fgMesh], meshes: [bgMesh, fgMesh],
    /** mods = game.computeMods(). 값이 바뀐 경우에만 잉크 레이어를 다시 그린다 */
    update(mods) {
      const data = buildPaytableData(mods);
      const s = JSON.stringify([data.symbols.map(x => x.now), data.patterns.map(x => x.now), data.global]);
      if (s === sig) return;
      sig = s;
      drawInk(ictx, data);
      inkTex.needsUpdate = true;
    },
    inkCanvas,
  };
}
