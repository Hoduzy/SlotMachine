// ─────────────────────────────────────────────────────────────
//  슬롯머신 — 코드로만 생성 (녹슨 검은 금속 캐비닛)
//  5x3 릴 화면 / 상단 7세그 LED (왼쪽 남은 스핀, 오른쪽 해골 확률) / 오른쪽 레버 /
//  경고 줄무늬 테두리 빨간 버튼 / 동전 트레이 / 보유 부적 명판 6칸
//
//  · 릴 창: 칸 배경은 거의 검정(#0b0706 + 아주 약한 적갈색 노이즈), 심볼은 채도 높은 32x32 픽셀 아트.
//    릴 창 전체가 조명 영향 없는 자체 발광 면이며 후처리의 팔레트·디더링에서 제외된다(색이 쨍하게 유지).
//    굵은 주황 테두리가 그리드를 감싼다.
//  · 당첨 연출(패턴 테두리색 / 금색 도형 / 분홍 당첨금 / "다시!" 카운터 / 쌓이는 파티클)이 전부
//    이 캔버스 안에서 정수 픽셀 격자로 그려진다.
//  · LED 숫자의 "켜진 획"만 후처리 제외 (fg 레이어). 꺼진 획/배경은 일반 파이프라인.
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { ROWS, COLS, SYMBOL_IDS } from '../config.js';
import { getSymbolIcon, getCharmIcon, ICON_SIZE } from '../icons.js';
import { mat, ps1ify, screenMat, FLAG_CAP } from './ps1.js';
import { getTexture, canvasTexture } from './textures.js';
import { drawSegCharLayers, drawSegTextLayers, padNum, LED_ON, LED_BG, LABEL } from './led.js';
import { drawText, drawTextOutlined, fitScale, frameRect, fmtNum, textWidth } from './pixfont.js';
import { makeDisplay } from './display.js';
import { drawCoin, coinWidth } from '../coin.js';
import { CoinShower } from './shower.js';

const CELL = 32, BORDER = 4;                       // 아이콘(32px)이 셀에 1:1 로 들어간다
export const SCREEN_W = COLS * CELL + BORDER * 2;  // 168
export const SCREEN_H = ROWS * CELL + BORDER * 2;  // 104
const GX0 = BORDER, GY0 = BORDER, GX1 = BORDER + COLS * CELL, GY1 = BORDER + ROWS * CELL;   // 그리드 안쪽 영역
const CELL_BG = '#0b0706';
const FRAME_ORANGE = '#ff8a1e';
const CARD_CREAM = '#cbbf9e', CARD_ORANGE = '#d9822b', CARD_FRAME = '#a85a14', CARD_FRAME_HI = '#ff8a1e';
const POP_RED = '#e8231c', POP_OUT = '#ffb02e', WIN_ORANGE = '#ff7a1a', WIN_GLOW = '#c4161c';

// 패턴 종류는 색이 아니라 테두리 두께와 깜빡임 속도로 구분한다 (색은 전부 주황 + 안쪽 빨간 빛)
export const PATTERN_STYLE = {
  h: { t: 2, hz: 2 }, v: { t: 2, hz: 3 }, d: { t: 2, hz: 4 }, hl: { t: 3, hz: 3 }, hxl: { t: 3, hz: 4.5 },
  zig: { t: 3, hz: 6 }, zag: { t: 3, hz: 6.5 }, ground: { t: 4, hz: 8 }, sky: { t: 4, hz: 8.5 }, eye: { t: 4, hz: 10 }, jackpot: { t: 5, hz: 11 },
};
export const patternStyle = type => PATTERN_STYLE[type] || PATTERN_STYLE.h;
const SYMBOL_COLOR = { cherry: '#e8222c', lemon: '#ffe22e', bell: '#ffc41c', gem: '#20c8ee', seven: '#ff3a2c', key: '#ffb81c', skull: '#f4f4e6' };
const MAX_PARTICLES = 400;

const rand = () => SYMBOL_IDS[Math.floor(Math.random() * SYMBOL_IDS.length)];
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296); }

/** 칸 배경: 거의 검정 + 아주 약한 적갈색 노이즈 (크림/흰색 없음) */
function makeCellNoise() {
  const c = document.createElement('canvas');
  c.width = COLS * CELL; c.height = ROWS * CELL;
  const x = c.getContext('2d');
  const r = rng(5);
  x.fillStyle = CELL_BG; x.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < c.width * c.height * 0.3; i++) {
    x.fillStyle = `rgb(${15 + Math.floor(r() * 13)},${6 + Math.floor(r() * 4)},${6 + Math.floor(r() * 4)})`;
    x.fillRect(Math.floor(r() * c.width), Math.floor(r() * c.height), 1, 1);
  }
  return c;
}

/** 릴 창 위의 유리: 아주 옅은 녹색 기 + 긁힌 자국 + 먼지 (심볼 색을 가리지 않게 약하게) */
function makeGlassTexture() {
  const c = document.createElement('canvas');
  c.width = SCREEN_W; c.height = SCREEN_H;
  const x = c.getContext('2d');
  const r = rng(23);
  x.fillStyle = 'rgba(16,40,28,0.08)'; x.fillRect(0, 0, SCREEN_W, SCREEN_H);
  for (let y = 0; y < SCREEN_H; y++) {
    x.fillStyle = 'rgba(96,128,110,0.07)'; x.fillRect(34 + Math.floor(y * 0.55), y, 14, 1);
    x.fillStyle = 'rgba(110,140,120,0.08)'; x.fillRect(58 + Math.floor(y * 0.55), y, 4, 1);
  }
  for (let i = 0; i < 14; i++) {
    let sx = Math.floor(r() * SCREEN_W), sy = Math.floor(r() * SCREEN_H);
    const dx = r() < 0.5 ? 1 : -1, slope = (r() - 0.5) * 0.6, len = 8 + Math.floor(r() * 24);
    x.fillStyle = `rgba(196,204,184,${0.12 + r() * 0.12})`;
    for (let k = 0; k < len; k++) x.fillRect(sx + dx * k, Math.floor(sy + slope * k), 1, 1);
  }
  for (let i = 0; i < 50; i++) { x.fillStyle = `rgba(200,190,160,${0.12 + r() * 0.16})`; x.fillRect(Math.floor(r() * SCREEN_W), Math.floor(r() * SCREEN_H), 1 + (r() < 0.3 ? 1 : 0), 1); }
  return canvasTexture(c);
}

// ── 파티클 스프라이트 (정수 픽셀) ───────────────────────────
function sprite(rows, colors) {
  const c = document.createElement('canvas');
  c.width = rows[0].length; c.height = rows.length;
  const x = c.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((ch, xx) => { if (colors[ch]) { x.fillStyle = colors[ch]; x.fillRect(xx, y, 1, 1); } }));
  return c;
}
let _sprites = null;
export function particleSprites() {
  if (_sprites) return _sprites;
  _sprites = {
    coin: sprite(['.###.', '#yyy#', '#yoy#', '#yyy#', '.###.'], { '#': '#c88a0c', y: '#ffd23a', o: '#b86e08' }),
    star: sprite(['...#...', '..###..', '#######', '.#####.', '..###..', '.##.##.', '.#...#.'], { '#': '#e8202a' }),
  };
  const sx = _sprites.star.getContext('2d');
  sx.fillStyle = '#ff8a8a'; sx.fillRect(3, 2, 1, 2);
  return _sprites;
}

// ── 릴 창 위의 효과 레이어 (투명 캔버스) ─────────────────────
// 릴 텍스처(심볼·테두리)를 건드리지 않고 그 위에 겹쳐 그린다.
class FxLayer {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = SCREEN_W; this.canvas.height = SCREEN_H;
    this.ctx = this.canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.texture = canvasTexture(this.canvas);
    this.popups = []; this.againN = 0; this.total = null; this.dirty = true;
  }
  popup(text, cell) {
    const [r, c] = cell || [1, 2];
    this.popups.push({ text, x: GX0 + c * CELL + CELL / 2, y: GY0 + r * CELL + CELL / 2, t: 0, dur: 0.8 });
    if (this.popups.length > 10) this.popups.shift();
  }
  setAgain(n) { this.againN = n; this.dirty = true; }
  setTotal(n) { this.total = n > 0 ? fmtNum(n) : null; this.dirty = true; }
  clear() { this.popups.length = 0; this.againN = 0; this.total = null; this.dirty = true; }
  update(dt) {
    if (this.visible === false) { if (!this.hidden) { this.ctx.clearRect(0, 0, SCREEN_W, SCREEN_H); this.texture.needsUpdate = true; this.hidden = true; } return; }
    this.hidden = false;
    for (const p of this.popups) p.t += dt;
    const had = this.popups.length;
    this.popups = this.popups.filter(p => p.t < p.dur);
    const active = this.popups.length || this.againN || this.total;
    if (active || this.dirty || had !== this.popups.length) { this.draw(); this.texture.needsUpdate = true; this.dirty = !!active; }
  }
  draw() {
    const x = this.ctx;
    x.clearRect(0, 0, SCREEN_W, SCREEN_H);
    // 다시! 반복 횟수 (그리드 가운데, 작은 숫자 카운터)
    if (this.againN > 0) {
      const bx = SCREEN_W / 2 - 11, by = SCREEN_H / 2 - 11;
      x.fillStyle = CELL_BG; x.fillRect(bx, by, 22, 22);
      frameRect(x, bx, by, 22, 22, 2, WIN_ORANGE);
      drawText(x, String(this.againN), SCREEN_W / 2, by + 5, 1, POP_RED, 'center');
    }
    // 이번 스핀 최종 합계: 주황 숫자 + 코인 아이콘
    if (this.total) {
      const s = fitScale(this.total, 112, 2, 1), tw = textWidth(this.total, s), cw = coinWidth(12 * s), gap = 2 * s;
      const x0 = Math.round(SCREEN_W / 2 - (tw + gap + cw) / 2), y0 = SCREEN_H / 2 - 6 * s;
      drawTextOutlined(x, this.total, x0, y0, s, FRAME_ORANGE, '#3a1200', 'left', 2);
      drawCoin(x, x0 + tw + gap, y0 + 2 * s, 12 * s);
    }
    // 당첨금 팝업: 빨강 글자 + 두꺼운 주황·노랑 외곽선 + 검은 그림자. 패턴 가운데 칸 위에서 위로 떠오르며 사라진다
    for (const p of this.popups) {
      const k = p.t / p.dur;
      x.globalAlpha = k < 0.55 ? 1 : 1 - (k - 0.55) / 0.45;
      const s = 1, px = Math.round(p.x), py = Math.round(p.y - 20 * k - 6);
      drawTextOutlined(x, p.text, px + 1, py + 3, s, '#000', '#000', 'center', 2);       // 그림자
      drawTextOutlined(x, p.text, px, py, s, POP_RED, POP_OUT, 'center', 2);
    }
    x.globalAlpha = 1;
  }
}

// ── 릴 화면 (캔버스) ────────────────────────────────────────
export class ReelScreen {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = SCREEN_W; this.canvas.height = SCREEN_H;
    this.ctx = this.canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.texture = canvasTexture(this.canvas);
    // 글자 전용 2배 해상도 레이어 (라운드 옵션 카드·안내 문구). 유리 반사보다 앞에 놓여 반사 줄무늬가 글자 위를 지나가지 않는다
    this.hi = document.createElement('canvas'); this.hi.width = SCREEN_W * 2; this.hi.height = SCREEN_H * 2;
    this.hctx = this.hi.getContext('2d'); this.hctx.imageSmoothingEnabled = false;
    this.hiTex = canvasTexture(this.hi); this.hiUsed = false;
    this.noise = makeCellNoise();
    this.cols = [];
    for (let c = 0; c < COLS; c++) this.cols.push({ spinning: false, off: 0, speed: 0, syms: [rand(), rand(), rand(), rand()], bounce: 0 });
    this.grid = [];
    for (let r = 0; r < ROWS; r++) this.grid.push(Array.from({ length: COLS }, () => rand()));
    this.skullHits = null; this.redTint = 0;
    this.pulse = false; this.chase = 0;
    this.tenseCol = -1;
    this.peekCol = null;    // 유리 눈으로 본 1열
    this.mode = 'reels';    // reels | choose | shop | phone | dark
    this.options = null;
    this.message = null;
    // 당첨 연출 상태
    this.cellBorders = new Map();   // "r,c" -> [색...]
    this.shape = null;              // { canvas, t, dur }
    this.fx = new FxLayer();        // 당첨금 팝업 · 다시! 카운터 · 최종 합계 — 릴 텍스처와 별도의 위 레이어 (칸의 심볼은 절대 바뀌지 않는다)
    this.shower = new CoinShower({ x0: GX0, y0: GY0, x1: GX1, y1: GY1 });   // 잭팟 코인 쏟아짐 (릴 창 안쪽에서만)
    this.luckT = new Map();         // "r,c" -> 남은 시간 (행운으로 덮어쓴 칸이 0.15초 살짝 밝아짐)
    this.t = 0;
    this.dirty = true;
  }

  /** 행운으로 바뀐 칸: 멈추는 순간 0.15초만 살짝 밝아진다 (주황 테두리 없음 — 당첨 표시와 구분) */
  luckFlash(cells) { for (const [r, c] of cells) this.luckT.set(r + ',' + c, 0.15); this.dirty = true; }

  setGrid(grid) { this.grid = grid.map(r => r.slice()); this.dirty = true; }
  setMode(mode, data) { if (mode !== 'reels' && mode !== this.mode) this.fx.clear(); this.mode = mode; if (mode === 'choose') this.options = data; if (mode === 'shop') this.message = data; this.dirty = true; }

  startSpin(skipFirst = false) {
    this.cols.forEach((c, i) => {
      if (skipFirst && i === 0) return;
      c.spinning = true; c.speed = 520 + Math.random() * 80; c.bounce = 0;
    });
    this.clearFx();
    this.dirty = true;
  }
  stopColumn(c, symbols, slow = false) {
    const col = this.cols[c];
    col.spinning = false;
    col.bounce = slow ? 14 : 9;
    for (let r = 0; r < ROWS; r++) this.grid[r][c] = symbols[r];
    this.dirty = true;
  }
  setSlow(c) { this.cols[c].speed = 150; this.tenseCol = c; }

  // ── 당첨 연출 API ────────────────────────────────────────
  clearFx() { this.luckT.clear(); this.pulse = false; this.chase = 0; this.cellBorders.clear(); this.shape = null; this.fx.clear(); this.skullHits = null; this.shower.stop(); }
  startShower(stage) { this.shower.start(stage); this.dirty = true; }
  clearBorders() { this.cellBorders.clear(); this.shape = null; }
  setAgain(n) { this.fx.setAgain(n); }
  setTotal(n) { this.fx.setTotal(n); }

  /** 패턴 테두리: 해당 칸에 그 패턴 색의 테두리를 남긴다 (겹치면 안쪽으로 한 겹씩) */
  addBorder(win) {
    for (const [r, c] of win.cells) { const k = r + ',' + c; const l = this.cellBorders.get(k) || []; l.push(win.type); this.cellBorders.set(k, l); }
    this.dirty = true;
  }

  /** 패턴 모양을 따라 이어진 반투명 금색 도형 (0.4초). 정수 픽셀 집합으로 한 번만 그려 둔다. */
  showShape(win, dur = 0.4) {
    const W = SCREEN_W, set = new Set();
    const add = (x, y) => { if (x >= 0 && y >= 0 && x < W && y < SCREEN_H) set.add(y * W + x); };
    const thick = (x0, y0, x1, y1, t) => {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1;
      for (let i = 0; i <= n; i++) {
        const px = Math.round(x0 + (x1 - x0) * i / n), py = Math.round(y0 + (y1 - y0) * i / n);
        for (let dy = 0; dy < t; dy++) for (let dx = 0; dx < t; dx++) add(px - (t >> 1) + dx, py - (t >> 1) + dy);
      }
    };
    const pts = win.cells.map(([r, c]) => [GX0 + c * CELL + CELL / 2, GY0 + r * CELL + CELL / 2]);
    if (win.type === 'jackpot') {
      for (let y = GY0; y < GY1; y++) for (let x = GX0; x < GX1; x++) add(x, y);
      thick(GX0, GY0, GX1 - 1, GY1 - 1, 6); thick(GX1 - 1, GY0, GX0, GY1 - 1, 6);
    } else {
      // 패턴 모양 그대로: 칸마다 마디 + 서로 붙어 있는(가로·세로·대각 이웃) 칸 사이를 굵게 이어서 하나의 도형으로
      const t = win.cells.length >= 8 ? 8 : 12;
      for (let i = 0; i < win.cells.length; i++) for (let j = i + 1; j < win.cells.length; j++) {
        const dr = Math.abs(win.cells[i][0] - win.cells[j][0]), dc = Math.abs(win.cells[i][1] - win.cells[j][1]);
        if (dr <= 1 && dc <= 1) thick(pts[i][0], pts[i][1], pts[j][0], pts[j][1], t);
      }
      for (const [px, py] of pts) thick(px, py, px, py, t + 8);        // 칸마다 마디(마름모 느낌)
    }
    const c = document.createElement('canvas'); c.width = W; c.height = SCREEN_H;
    const x = c.getContext('2d');
    x.fillStyle = 'rgba(255,122,26,0.5)';
    for (const k of set) x.fillRect(k % W, Math.floor(k / W), 1, 1);
    this.shape = { canvas: c, t: 0, dur };
    this.dirty = true;
  }

  /** 분홍 굵은 숫자 + 어두운 빨강 외곽선, 그리드 중앙 근처에서 떠올랐다 사라진다 */
  /** 당첨금 숫자: 해당 패턴의 가운데 칸(cell = [행, 열]) 위에 떠 있는 별도 레이어로, 0.8초 동안 위로 떠오르며 사라진다 */
  popup(text, cell) { this.fx.popup(text, cell); }

  /** 칸(행,열) 중심의 월드 좌표 — 파티클이 그 칸에서 튀어나오게 */
  cellCanvasPos(r, c) { return [GX0 + c * CELL + CELL / 2, GY0 + r * CELL + CELL / 2]; }

  update(dt) {
    this.t += dt;
    let any = false;
    for (let ci = 0; ci < this.cols.length; ci++) {
      const col = this.cols[ci];
      if (col.spinning) {
        any = true;
        col.off += col.speed * dt;
        while (col.off >= CELL) { col.off -= CELL; col.syms.unshift(rand()); col.syms.pop(); if (this.onTick) this.onTick(ci, col.speed < 300); }
      } else if (col.bounce > 0.3) { col.bounce *= Math.pow(0.002, dt); any = true; }
      else col.bounce = 0;
    }
    if (this.luckT.size) { for (const [k, v] of this.luckT) { if (v - dt <= 0) this.luckT.delete(k); else this.luckT.set(k, v - dt); } any = true; }
    if (this.shape) { this.shape.t += dt; if (this.shape.t >= this.shape.dur) this.shape = null; any = true; }
    this.shower.update(dt); if (this.shower.active) any = true;
    this.fx.update(dt);
    this.fx.visible = this.mode === 'reels';
    if (this.redTint > 0) { this.redTint = Math.max(0, this.redTint - dt * 0.8); any = true; }
    if (any || this.skullHits || this.tenseCol >= 0 || this.mode !== 'reels' || this.peekCol || this.cellBorders.size || this.chase > 0) this.dirty = true;
    if (this.dirty) { this.draw(); this.texture.needsUpdate = true; this.dirty = false; }
  }

  draw() {
    const x = this.ctx;
    x.fillStyle = CELL_BG; x.fillRect(0, 0, SCREEN_W, SCREEN_H);
    const usesHi = (this.mode === 'choose' && this.options) || this.mode === 'shop';
    if (usesHi || this.hiUsed) { this.hctx.clearRect(0, 0, this.hi.width, this.hi.height); this.hiTex.needsUpdate = true; this.hiUsed = usesHi; }
    if (this.mode === 'dark') return;
    if (this.mode === 'phone') { // 지직거리는 화면
      for (let i = 0; i < 300; i++) { x.fillStyle = Math.random() < 0.5 ? '#2a2c26' : '#111'; x.fillRect((Math.random() * SCREEN_W) | 0, (Math.random() * SCREEN_H) | 0, 4, 2); }
      return;
    }
    if (this.mode === 'title') { this.drawTitle(); this.drawFrame(); return; }
    if (this.mode === 'choose' && this.options) { this.drawChoose(); this.drawFrame(); return; }
    if (this.mode === 'shop') { this.drawOverlay(this.message || ['ROUND OVER', 'PULL LEVER']); this.drawFrame(); return; }

    const blink = Math.floor(this.t * 8) % 2 === 0;
    const H = ROWS * CELL;
    x.drawImage(this.noise, GX0, GY0);
    x.fillStyle = '#1c0d0a';                                               // 칸 구분선 (어두운 적갈색)
    for (let c = 1; c < COLS; c++) x.fillRect(GX0 + c * CELL - 1, GY0, 1, H);
    for (let r = 1; r < ROWS; r++) x.fillRect(GX0, GY0 + r * CELL - 1, COLS * CELL, 1);
    for (let c = 0; c < COLS; c++) {
      const col = this.cols[c];
      const cx = GX0 + c * CELL;
      x.save();
      x.beginPath(); x.rect(cx, GY0, CELL, H); x.clip();
      if (col.spinning) {
        for (let i = 0; i < 4; i++) x.drawImage(getSymbolIcon(col.syms[i]), cx, GY0 + (i - 1) * CELL + Math.round(col.off));
        x.fillStyle = 'rgba(11,7,6,.4)';
        for (let y = GY0; y < GY0 + H; y += 4) x.fillRect(cx, y, CELL, 1);   // 모션 줄
      } else {
        const b = Math.round(col.bounce * Math.sin(this.t * 40));
        for (let r = 0; r < ROWS; r++) {
          const img = getSymbolIcon(this.grid[r][c]);
          if (this.pulse && this.cellBorders.has(r + ',' + c)) {                    // 1단계: 당첨 칸이 두근거리듯 커졌다 작아짐 (심볼은 그대로, 크기만)
            const sc = 1 + 0.14 * Math.max(0, Math.sin(this.t * 11)), d = CELL * sc;
            x.drawImage(img, cx - (d - CELL) / 2, GY0 + r * CELL + b - (d - CELL) / 2, d, d);
          } else x.drawImage(img, cx, GY0 + r * CELL + b);
        }
      }
      x.restore();
      if (this.luckT.size && !col.spinning) for (let r = 0; r < ROWS; r++) {
        const lt = this.luckT.get(r + ',' + c);
        if (lt) { x.save(); x.globalCompositeOperation = 'lighter'; x.fillStyle = `rgba(255,236,210,${(0.1 + 0.3 * lt / 0.15).toFixed(3)})`; x.fillRect(cx, GY0 + r * CELL, CELL, CELL); x.restore(); }
      }
      for (let r = 0; r < ROWS; r++) if (this.skullHits && this.skullHits.has(r + ',' + c) && blink) frameRect(x, cx, GY0 + r * CELL, CELL, CELL, 3, '#ff2a1a');
      if (this.tenseCol === c && blink) frameRect(x, cx, GY0, CELL, H, 2, '#ff2a1a');
      if (c === 0 && this.peekCol && !col.spinning) frameRect(x, cx, GY0, CELL, H, 2, '#5ad0b8');
    }
    if (this.redTint > 0.01 && this.mode === 'reels') { x.save(); x.fillStyle = `rgba(190,8,0,${(0.3 * this.redTint).toFixed(3)})`; x.fillRect(GX0, GY0, GX1 - GX0, GY1 - GY0); x.restore(); }   // 해골 3개↑: 릴이 붉게
    if (this.mode === 'reels') this.shower.draw(x);                              // 잭팟 코인: 심볼 위, 테두리·팝업·큰 글씨 아래 (릴 창 안쪽으로만 클리핑)
    // 패턴 테두리: 주황 + 칸 안쪽 가장자리의 빨간 은은한 빛. 종류별 두께·깜빡임 속도가 다르다 (겹치면 안쪽으로)
    for (const [k, types] of this.cellBorders) {
      const [r, c] = k.split(',').map(Number);
      let o = 0;
      types.slice(0, 3).forEach(type => {
        const st = patternStyle(type);
        const on = Math.sin(this.t * st.hz * Math.PI * 2) > -0.35;
        const X = GX0 + c * CELL + o, Y = GY0 + r * CELL + o, S = CELL - o * 2;
        if (on) {
          frameRect(x, X, Y, S, S, st.t, WIN_ORANGE);
          x.globalAlpha = 0.55; frameRect(x, X + st.t, Y + st.t, S - st.t * 2, S - st.t * 2, 2, WIN_GLOW);
          x.globalAlpha = 0.25; frameRect(x, X + st.t + 2, Y + st.t + 2, S - st.t * 2 - 4, S - st.t * 2 - 4, 1, WIN_GLOW); x.globalAlpha = 1;
        }
        o += st.t + 1;
      });
    }
    // 패턴 모양 (반투명 금색, 0.4초)
    if (this.shape) {
      const k = this.shape.t / this.shape.dur;
      x.globalAlpha = k < 0.8 ? 1 : (1 - k) / 0.2;
      x.drawImage(this.shape.canvas, 0, 0);
      x.globalAlpha = 1;
    }
    this.drawFrame();
  }

  /** 타이틀: 릴 화면 전체에 주황 픽셀 글자 "ROCK BOTTOM", 아래 "PULL TO START" 천천히 깜빡임 */
  drawTitle() {
    const x = this.ctx;
    x.drawImage(this.noise, GX0, GY0);
    drawTextOutlined(x, 'ROCK', SCREEN_W / 2, 10, 2, FRAME_ORANGE, '#3a1200', 'center', 1);
    drawTextOutlined(x, 'BOTTOM', SCREEN_W / 2, 40, 2, FRAME_ORANGE, '#3a1200', 'center', 1);
    const k = 0.5 + 0.5 * Math.sin(this.t * 2.2);              // 천천히 깜빡임 (밝음 ↔ 어두움)
    if (k > 0.25) drawText(x, 'PULL TO START', SCREEN_W / 2, 68, 1, k > 0.6 ? '#d9822b' : '#7a3c10', 'center');
    if (this.bestText) drawText(x, this.bestText, SCREEN_W / 2, 83, 1, '#a8641c', 'center');
  }

  /** 그리드를 감싸는 굵은 주황 테두리 */
  drawFrame() {
    const x = this.ctx;
    frameRect(x, 0, 0, SCREEN_W, SCREEN_H, BORDER, FRAME_ORANGE);
    frameRect(x, 0, 0, SCREEN_W, SCREEN_H, 1, '#c4600e');
    if (this.chase > 0 && this.mode === 'reels') {                                  // 2단계~: 테두리를 따라 도는 작은 전구들 (체이스 라이트)
      const pts = [];
      for (let px = 6; px < SCREEN_W - 6; px += 6) { pts.push([px, 1]); }
      for (let py = 6; py < SCREEN_H - 6; py += 6) { pts.push([SCREEN_W - 3, py]); }
      for (let px = SCREEN_W - 6; px > 6; px -= 6) { pts.push([px, SCREEN_H - 3]); }
      for (let py = SCREEN_H - 6; py > 6; py -= 6) { pts.push([1, py]); }
      const head = Math.floor(this.t * this.chase);
      pts.forEach(([px, py], i) => { const lit = (((i - head) % 4) + 4) % 4 === 0; x.fillStyle = lit ? '#fff4b8' : '#7a2c08'; x.fillRect(px - 1, py, lit ? 3 : 2, lit ? 3 : 2); });
    }
  }

  /** 안내 문구 (2배 레이어, 48px → 화면에서 약 1.6 텍셀/폰트 픽셀) */
  drawOverlay(lines) {
    const x = this.hctx, W = this.hi.width, H = this.hi.height;
    const ss = lines.map(l => fitScale(l, W - 32, 3, 2));
    const hs = ss.map(s => 12 * s), gap = 16, total = hs.reduce((a, h) => a + h, 0) + gap * (lines.length - 1);
    let y = Math.round((H - total) / 2) - 2 * ss[0];
    lines.forEach((l, i) => { drawText(x, l, W / 2, y, ss[i], i === 0 ? CARD_CREAM : CARD_ORANGE, 'center'); y += hs[i] + gap; });
  }

  /** 라운드 옵션 카드 2장 (위/아래) — 2배 레이어. 1줄 "7 SPINS" 64px(카드 폭의 약 70%), 2줄 "+2[코인]  +2[티켓]" 48px, 아이콘은 글자 높이에 맞춤.
   *  이 레이어의 1텍셀 ≈ 저해상도 화면 0.47px 이라, 폰트 1px 이 화면 1px 이상이 되도록 48px 이상만 쓴다 */
  drawChoose() {
    const x = this.hctx, W = this.hi.width;
    const blink = Math.floor(this.t * 3) % 2 === 0;
    this.options.forEach((o, i) => {
      const bx = 12, by = 4 + i * 100, bw = W - 24, bh = 98;
      frameRect(x, bx, by, bw, bh, 4, blink ? CARD_FRAME_HI : CARD_FRAME);
      const head = `${o.spins} SPINS`;
      drawText(x, head, W / 2, by + 2, fitScale(head, bw - 24, 4, 3), CARD_CREAM, 'center');
      const coins = `+${o.coins + o.capCoins}¢`, tk = o.tickets ? `+${o.tickets}¤` : null;
      const sc = fitScale(tk ? coins + '  ' + tk : coins, bw - 24, 3, 2);
      const wc = textWidth(coins, sc), wt = tk ? textWidth(tk, sc) : 0, gap = tk ? 12 * sc : 0;
      const px = Math.round(W / 2 - (wc + gap + wt) / 2), ty = by + 52;
      drawText(x, coins, px, ty, sc, CARD_ORANGE);
      if (tk) drawText(x, tk, px + wc + gap, ty, sc, '#8ae070');
    });
  }
}

// ── LED ─────────────────────────────────────────────────────
// 120x28. 왼쪽: 남은 스핀(2자리, 12x20) / 오른쪽: 해골 아이콘 + "이번 스핀에 해골 3개 이상일 확률" 소수점 한 자리 %.
// 켜진 획은 fg(후처리 제외), 꺼진 획/배경은 bg. 스핀 합계가 나오면 잠깐 "+합계"로 바뀐다.
const LED_W = 120, LED_H = 28;
const SKULL_ICON = ['..########..', '.##########.', '############', '##..####..##', '##..####..##', '############', '.####..####.', '..########..', '...#.##.#...', '...#.##.#...'];
const numWidth = str => [...str].reduce((a, ch) => a + (ch === '.' || ch === ',' ? 3 : 10) + 3, -3);
class MachineLED {
  constructor() {
    this.d = makeDisplay(LED_W, LED_H, 0.76, 0.76 * LED_H / LED_W);
    this.spins = 0; this.pct = 0; this.total = null; this.totalT = 0; this.crazy = 0; this.t = 0; this.test = false; this.blink = 0;
    this.draw();
  }
  /** 전원: 꺼지면 발광 획을 숨김 */
  setPower(on) { this.d.meshes[1].visible = on; }
  /** 부팅 테스트: 7자리 전부 '8' */
  setTest(on) { this.test = on; this.draw(); }
  setSpins(n) { if (n !== this.spins) { this.spins = n; this.draw(); } }
  /** 타이틀: 최고 기록 "BEST 4 / 12,345" (왼쪽 2자리 = 도달한 기한, 오른쪽 = 최대 단일 스핀 당첨) — null 이면 평소 표시 */
  setBest(b) { this.best = b && b.deadline ? { deadline: Math.min(99, b.deadline), win: Math.min(99999, Math.max(0, Math.round(b.biggestWin || 0))) } : null; this.draw(); }
  /** chance: 0..1. 소수점 한 자리 % 로 반올림해서 바뀔 때만 다시 그린다 */
  setSkull(chance) { const v = Math.min(99.9, Math.round(chance * 1000) / 10); if (v !== this.pct) { this.pct = v; this.draw(); } }
  clearTotal() { if (this.total != null) { this.total = null; this.totalT = 0; this.draw(); } }
  showTotal(n, sec = 2.5) { this.total = Math.min(99999, Math.round(n)); this.totalT = sec; this.draw(); }
  update(dt) {
    this.t += dt;
    if (this.totalT > 0) { this.totalT -= dt; if (this.totalT <= 0) { this.total = null; this.draw(); } }
    if (this.crazy > 0) { this.crazy -= dt; this.draw(); }
    if (this.blink > 0) { this.blink -= dt; this.draw(); if (this.blink <= 0) this.draw(); }      // 1단계: LED 숫자 깜빡임
  }
  draw() {
    const { bg, fg } = this.d;
    this.d.clear(LED_BG);
    const r = () => String(Math.floor(Math.random() * 10));
    const crazy = this.crazy > 0, blank = (crazy && Math.floor(this.t * 14) % 2 === 0) || (this.blink > 0 && Math.floor(this.t * 8) % 2 === 0);
    if (this.test) {                                           // 부팅: "8888888"
      drawSegTextLayers(bg.ctx, fg.ctx, '88', 6, 4, 12, 20, 3, 3);
      drawSegTextLayers(bg.ctx, fg.ctx, '88888', 44, 4, 12, 20, 3, 3);
      this.d.flush();
      return;
    }
    drawSegTextLayers(bg.ctx, fg.ctx, crazy ? r() + r() : padNum(this.best ? this.best.deadline : this.spins, 2), 6, 4, 12, 20, 3, 3, blank);
    bg.ctx.fillStyle = '#2a1a0e'; bg.ctx.fillRect(36, 3, 1, 22);
    const drawNum = (str, right) => {
      let cx = right - numWidth(str);
      for (const ch of str) {
        if (ch === '.' || ch === ',') { if (!blank) { fg.ctx.fillStyle = LED_ON; fg.ctx.fillRect(cx, 21, 3, 3); if (ch === ',') fg.ctx.fillRect(cx - 1, 24, 2, 2); } cx += 6; }
        else { drawSegCharLayers(bg.ctx, fg.ctx, blank ? ' ' : ch, cx, 4, 10, 20, 3); cx += 13; }
      }
    };
    if (this.best) {                                           // 타이틀 BEST
      drawNum(String(this.best.win).replace(/\B(?=(\d{3})+(?!\d))/g, ','), 114);
    } else if (this.total != null) {                                  // "+합계" + 코인 아이콘
      const str = crazy ? r() + r() + r() : String(this.total);
      const right = 96;
      const px = Math.max(40, right - numWidth(str) - 13);        // "+" 는 숫자 바로 앞에
      fg.ctx.fillStyle = LED_ON; fg.ctx.fillRect(px, 13, 9, 3); fg.ctx.fillRect(px + 3, 10, 3, 9);
      drawNum(str, right);
      drawCoin(fg.ctx, 100, 4, 20);
    } else {                                                   // 해골 아이콘 + 확률
      fg.ctx.fillStyle = LED_ON;
      SKULL_ICON.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') fg.ctx.fillRect(40 + x, 8 + y, 1, 1); }));
      drawNum(crazy ? r() + r() + '.' + r() : this.pct.toFixed(1), 105);
      if (!blank) drawText(fg.ctx, '%', 108, 8, 1, LED_ON);
    }
    this.d.flush();
  }
}

// ── LUCK 칸 ─────────────────────────────────────────────────
// 88x24. "LUCK" 라벨 + 2자리 7세그. 레버 전엔 확정 행운(기본+상시 부적), 당길 때 확률 부적·자발적 행운이 확정되면 빠르게 카운트업하며 반짝인다.
class LuckLED {
  constructor() {
    this.d = makeDisplay(88, 24, 0.34, 0.34 * 24 / 88);
    this.value = 0; this.target = 0; this.acc = 0; this.step = 0.06; this.spark = 0; this.t = 0; this.onTick = null; this.draw();
  }
  setPower(on) { this.d.meshes[1].visible = on; }
  /** 즉시 표시 */
  setValue(n) { n = Math.max(0, Math.min(15, Math.round(n))); this.target = n; if (n !== this.value) { this.value = n; this.draw(); } }
  /** 현재 값에서 n 까지 한 칸씩 빠르게 올린다 (오르는 동안 반짝) */
  countTo(n, step = 0.06) { this.target = Math.max(0, Math.min(15, Math.round(n))); this.step = step; this.spark = Math.max(this.spark, 0.5); }
  sparkle(sec = 0.5) { this.spark = Math.max(this.spark, sec); }
  get counting() { return this.value !== this.target; }
  update(dt) {
    this.t += dt;
    let redraw = false;
    if (this.value !== this.target) {
      this.acc += dt;
      while (this.acc >= this.step && this.value !== this.target) { this.acc -= this.step; this.value += Math.sign(this.target - this.value); redraw = true; if (this.onTick) this.onTick(this.value); }
      this.spark = Math.max(this.spark, 0.25);
    }
    if (this.spark > 0) { this.spark -= dt; redraw = true; }
    if (redraw) this.draw();
  }
  draw() {
    const { bg, fg } = this.d;
    this.d.clear(LED_BG);
    drawText(bg.ctx, 'LUCK', 4, 6, 1, LABEL);
    const hot = this.spark > 0 && Math.floor(this.t * 20) % 3 === 0;
    drawSegTextLayers(bg.ctx, fg.ctx, padNum(this.value, 2), 56, 3, 12, 18, 3, 3, hot);
    if (this.spark > 0) {                                      // 반짝이는 점들
      for (let i = 0; i < 7; i++) {
        fg.ctx.fillStyle = Math.random() < 0.5 ? '#ffd060' : LED_ON;
        const x = 52 + Math.floor(Math.random() * 34), y = 1 + Math.floor(Math.random() * 22);
        fg.ctx.fillRect(x, y, 1 + (Math.random() < 0.3 ? 1 : 0), 1);
      }
    }
    this.d.flush();
  }
}

let _orange = null;
function orangeTex() {                       // 부적 명판 번쩍임용 단색 (후처리 제외라 주황이 그대로 보인다)
  if (_orange) return _orange;
  const c = document.createElement('canvas'); c.width = c.height = 1;
  c.getContext('2d').fillStyle = '#ff7a1a'; c.getContext('2d').fillRect(0, 0, 1, 1);
  return (_orange = canvasTexture(c));
}

function stripeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d');
  for (let i = -32; i < 64; i += 8) {
    x.fillStyle = '#b8922a'; x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 4, 0); x.lineTo(i + 4 - 32, 32); x.lineTo(i - 32, 32); x.fill();
    x.fillStyle = '#111'; x.beginPath(); x.moveTo(i + 4, 0); x.lineTo(i + 8, 0); x.lineTo(i + 8 - 32, 32); x.lineTo(i + 4 - 32, 32); x.fill();
  }
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ── 조립 ───────────────────────────────────────────────────
export function buildSlotMachine() {
  const g = new THREE.Group();
  g.name = 'slotmachine';
  const targets = [];
  const cab = mat({ map: getTexture('metal_dark', [2, 2]), color: 0x4a4844, stage: true });
  const cabSide = mat({ map: getTexture('metal_rust', [1, 2]), color: 0x6a5a50, stage: true });
  const trim = mat({ map: getTexture('metal_rust'), color: 0x9a7a60, stage: true });
  const black = mat({ color: 0x0c0c0b });
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // 하부 캐비닛 / 상부 몸체 / 헤더
  add(B(0.84, 0.8, 0.56), [cabSide, cabSide, cab, cab, cab, cab], 0, 0.4, 0);
  add(B(0.84, 0.88, 0.42), [cabSide, cabSide, cab, cab, cab, cab], 0, 1.24, -0.07);
  add(B(0.88, 0.24, 0.46), cab, 0, 1.8, -0.07);
  add(B(0.9, 0.03, 0.6), trim, 0, 0.815, 0.0);     // 선반 모서리
  add(B(0.9, 0.03, 0.48), trim, 0, 1.93, -0.07);

  // 릴 창: 조명 영향을 받지 않는 자체 발광 면, 후처리(팔레트·디더링) 제외 → 심볼 색이 쨍하게 유지된다
  const screen = new ReelScreen();
  const sw = 0.7, sh = sw * SCREEN_H / SCREEN_W;
  const scr = add(new THREE.PlaneGeometry(sw, sh), screenMat(screen.texture), 0, 1.25, 0.148);
  scr.userData.action = 'screen';
  targets.push(scr);
  add(new THREE.PlaneGeometry(sw, sh), screenMat(screen.fx.texture, { cut: true }), 0, 1.25, 0.152);
  add(new THREE.PlaneGeometry(sw, sh), screenMat(screen.hiTex, { cut: true }), 0, 1.25, 0.156);       // 2배 글자 레이어 (유리 앞)     // 효과 레이어(당첨금 팝업 등): 릴 위에 겹침
  // 유리 한 겹 (색만 섞고 렌더 타깃의 마커 알파는 건드리지 않는다)
  const glassMat = ps1ify(new THREE.MeshBasicMaterial({
    map: getGlass(), transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  }));
  add(new THREE.PlaneGeometry(sw, sh), glassMat, 0, 1.25, 0.154);
  add(B(sw + 0.06, 0.03, 0.03), trim, 0, 1.25 + sh / 2 + 0.015, 0.15);
  add(B(sw + 0.06, 0.03, 0.03), trim, 0, 1.25 - sh / 2 - 0.015, 0.15);
  add(B(0.03, sh, 0.03), trim, -sw / 2 - 0.015, 1.25, 0.15);
  add(B(0.03, sh, 0.03), trim, sw / 2 + 0.015, 1.25, 0.15);

  // LED 헤더
  const led = new MachineLED();
  led.d.group.position.set(0, 1.8, 0.168);
  g.add(led.d.group);
  const luck = new LuckLED();
  luck.d.group.position.set(0, 1.585, 0.146);
  g.add(luck.d.group);

  // 빨간 버튼 (경고 줄무늬 테두리)
  const stripes = mat({ map: stripeTexture() });
  const bezel = add(B(0.16, 0.02, 0.16), stripes, 0.2, 0.84, 0.15);
  const btnMat = mat({ color: 0xd02a1c, emissive: 0x200402 });
  const button = add(new THREE.CylinderGeometry(0.05, 0.055, 0.04, 10), btnMat, 0.2, 0.86, 0.15);
  button.userData.action = 'spin:button';
  bezel.userData.action = 'spin:button';
  targets.push(button, bezel);

  // 보유 부적 명판 6칸: 슬롯 안쪽은 어둡고, 아이콘은 위에서 비추는 약한 빛만 받는다 (아래로 갈수록 어둡게)
  const plaques = [];
  const recess = mat({ color: 0x0e0c09 });
  const frameM = mat({ map: getTexture('metal_olive'), color: 0x3a3a30 });
  for (let i = 0; i < 6; i++) {
    const px = -0.325 + i * 0.13;
    add(B(0.12, 0.12, 0.008), frameM, px, 0.985, 0.146);
    add(B(0.108, 0.108, 0.008), recess, px, 0.985, 0.15);
    const c = document.createElement('canvas'); c.width = c.height = ICON_SIZE;
    const tex = canvasTexture(c);
    const m = mat({ map: tex, alphaTest: 0.5, emissive: 0xffffff, emissiveMap: tex, flag: FLAG_CAP });
    m.emissiveIntensity = 0.34; m.color.setScalar(0.8);
    const p = add(new THREE.PlaneGeometry(0.1, 0.1), m, px, 0.985, 0.156);
    p.userData.action = 'charm:' + i;
    targets.push(p);
    const glow = add(new THREE.PlaneGeometry(0.11, 0.11), screenMat(orangeTex()), px, 0.985, 0.1552);
    glow.visible = false;
    plaques.push({ canvas: c, tex, mesh: p, id: null, glow, flash: 0 });
  }
  function setCharms(charms) {
    plaques.forEach((pl, i) => {
      const id = charms[i] ? charms[i].id : null;
      const x = pl.canvas.getContext('2d');
      x.clearRect(0, 0, ICON_SIZE, ICON_SIZE);
      if (id) {
        x.drawImage(getCharmIcon(id), 0, 0);
        x.globalCompositeOperation = 'source-atop';             // 위에서 비추는 약한 빛: 위 밝고 아래 어둡게
        for (let y = 0; y < ICON_SIZE; y++) { x.fillStyle = `rgba(6,4,2,${(0.05 + (y / ICON_SIZE) * 0.62).toFixed(3)})`; x.fillRect(0, y, ICON_SIZE, 1); }
        x.globalCompositeOperation = 'source-over';
      }
      pl.tex.needsUpdate = true;
      pl.id = id;
    });
  }

  // 동전 트레이
  add(B(0.5, 0.04, 0.16), trim, 0, 0.14, 0.34);
  add(B(0.5, 0.12, 0.02), trim, 0, 0.19, 0.42);
  add(B(0.02, 0.12, 0.16), trim, -0.25, 0.19, 0.34);
  add(B(0.02, 0.12, 0.16), trim, 0.25, 0.19, 0.34);
  add(B(0.3, 0.14, 0.02), black, 0, 0.3, 0.282);  // 배출구

  // 레버
  const leverPivot = new THREE.Group();
  leverPivot.position.set(0.47, 1.05, -0.02);
  g.add(leverPivot);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.06, 8), trim);
  hub.rotation.z = Math.PI / 2;
  leverPivot.add(hub);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.42, 6), mat({ map: getTexture('metal_dark'), color: 0xa0a098 }));
  arm.position.set(0.04, 0.21, 0);
  leverPivot.add(arm);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), mat({ color: 0xd02a1c, emissive: 0x1a0302 }));
  ball.position.set(0.04, 0.44, 0);
  leverPivot.add(ball);
  arm.userData.action = ball.userData.action = 'spin:lever';
  targets.push(arm, ball);
  const lever = { angle: 0, vel: 0, pulling: 0 };

  // 화면 불빛
  const glow = new THREE.PointLight(0xffa860, 0.5, 2.2, 1.5);
  glow.position.set(0, 1.3, 0.45);
  g.add(glow);

  // 동전 파티클
  const coins = [];
  const coinGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.005, 6);
  const coinMat = mat({ color: 0xc89a3a, emissive: 0x1a1000 });
  function spawnCoins(n) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(coinGeo, coinMat);
      m.position.set((Math.random() - 0.5) * 0.2, 0.3, 0.3);
      m.userData.v = new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.2 + Math.random() * 0.3, 0.3 + Math.random() * 0.3);
      m.userData.delay = i * 0.03;
      m.userData.life = 2.2;
      m.rotation.set(Math.random() * 3, 0, Math.random() * 3);
      m.visible = false;
      g.add(m);
      coins.push(m);
    }
  }

  let pressT = 0;
  function update(dt) {
    screen.update(dt);
    led.update(dt); luck.update(dt);
    for (const pl of plaques) if (pl.flash > 0) { pl.flash -= dt; pl.glow.visible = pl.flash > 0 && (pl.flash > 0.12 ? Math.floor(pl.flash * 14) % 4 !== 3 : false); }
    if (lever.pulling > 0) { lever.pulling -= dt; lever.angle += (1.25 - lever.angle) * Math.min(1, dt * 30); }
    else { const k = 120, d = 9; lever.vel += (-k * lever.angle - d * lever.vel) * dt; lever.angle += lever.vel * dt; }
    leverPivot.rotation.x = lever.angle;
    if (pressT > 0) { pressT -= dt; button.position.y = 0.845; } else button.position.y = 0.86;
    for (let i = coins.length - 1; i >= 0; i--) {
      const m = coins[i];
      if (m.userData.delay > 0) { m.userData.delay -= dt; continue; }
      m.visible = true;
      const v = m.userData.v;
      v.y -= 3.5 * dt;
      m.position.addScaledVector(v, dt);
      if (m.position.y < 0.17 && m.position.z > 0.27) { m.position.y = 0.17; v.multiplyScalar(0.3); v.y = Math.abs(v.y) * 0.3; }
      m.position.x = Math.max(-0.23, Math.min(0.23, m.position.x));
      m.position.z = Math.min(0.4, m.position.z);
      m.rotation.x += dt * 8;
      if ((m.userData.life -= dt) < 0) { g.remove(m); coins.splice(i, 1); }
    }
  }

  // 빨간 버튼 위 작은 LED 명판: 저장된 진행이 있으면 "CONTINUE"
  const cont = makeDisplay(104, 20, 0.32, 0.32 * 20 / 104);
  cont.group.position.set(0.19, 0.925, 0.142);
  g.add(cont.group);
  cont.setAction('spin:button');
  targets.push(...cont.meshes);
  cont.group.visible = false;
  function setContinue(on) {
    cont.group.visible = on;
    if (!on) return;
    cont.clear(LED_BG);
    drawText(cont.fg.ctx, 'CONTINUE', 52, 4, 1, LED_ON, 'center');
    cont.flush();
  }
  const setScreenGain = v => { scr.material.uniforms.uGain.value = v; };

  const cabBase = cab.color.clone(), sideBase = cabSide.color.clone(), trimBase = trim.color.clone(), YEL = new THREE.Color(0xffc21a);
  /** t: 0..1 — 기계 앞판이 샛노란 주황(#ffc21a)으로 빛나는 정도. 0.5 이상이면 팔레트·디더링을 끄고 쨍하게(setStageBypass) */
  function setStage(t) {
    const flat = t > 0.35;                                  // 어두운 금속 텍스처가 색을 죽이므로 켜질 땐 텍스처를 빼고 단색 발광
    for (const [mt, base, k] of [[cab, cabBase, 1], [cabSide, sideBase, 0.95], [trim, trimBase, 0.95]]) {
      if (mt.userData.map0 === undefined) mt.userData.map0 = mt.map;
      const want = flat ? null : mt.userData.map0;
      if (mt.map !== want) { mt.map = want; mt.needsUpdate = true; }
      mt.color.copy(base).lerp(YEL, Math.min(1, t * k * 1.1)); mt.emissive.copy(YEL).multiplyScalar(0.85 * t);
    }
  }
  /** 칸(행,열) 중심의 월드 좌표 */
  function cellWorld(r, c) {
    const [px, py] = screen.cellCanvasPos(r, c);
    return g.localToWorld(new THREE.Vector3((px / SCREEN_W - 0.5) * sw, 1.25 + (0.5 - py / SCREEN_H) * sh, 0.16));
  }

  return {
    group: g, targets, screen, led, luck, glow, setCharms, spawnCoins, update, setStage, setContinue, setScreenGain, cellWorld,
    pullLever() { lever.pulling = 0.14; lever.vel = 0; },
    pressButton() { pressT = 0.15; },
    flashPlaque(i, sec = 0.8) { if (plaques[i]) plaques[i].flash = sec; },
    plaqueWorld(i) { return g.localToWorld(new THREE.Vector3(-0.325 + i * 0.13, 0.985 + 0.07, 0.16)); },
    luckWorld() { return g.localToWorld(new THREE.Vector3(0.1, 1.585, 0.16)); },
    leverWorld() { return g.localToWorld(new THREE.Vector3(0.47, 1.25, 0.12)); },
    plaques,
  };
}

let _glass = null;
function getGlass() { return _glass || (_glass = makeGlassTexture()); }
