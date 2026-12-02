// ─────────────────────────────────────────────────────────────
//  슬롯머신 — 코드로만 생성 (녹슨 검은 금속 캐비닛)
//  5x3 릴 화면 / 상단 7세그 LED (스핀, 코인) / 오른쪽 레버 /
//  경고 줄무늬 테두리 빨간 버튼 / 동전 트레이 / 보유 부적 명판 6칸
//
//  · 릴 창: 조명을 받는 머티리얼(형광등이 깜빡이면 같이 어두워짐) + 기계 내부의 희미한 주황 전구.
//    배경은 누렇게 바랜 거친 종이 질감, 열마다 위아래가 어두운 원통 그라데이션, 위에 유리 한 겹.
//    전부 팔레트·디더링을 거치고 최대 밝기는 LED 글자의 60% 로 제한된다(FLAG_CAP).
//  · LED 숫자의 "켜진 획"만 후처리 제외 (fg 레이어). 꺼진 획/배경은 일반 파이프라인.
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { ROWS, COLS, SYMBOL_IDS } from '../config.js';
import { getSymbolIcon, getCharmIcon, ICON_SIZE } from '../icons.js';
import { mat, ps1ify, FLAG_CAP } from './ps1.js';
import { getTexture, canvasTexture } from './textures.js';
import { drawSegTextLayers, padNum, LED_BG } from './led.js';
import { drawText, fitScale, frameRect } from './pixfont.js';
import { makeDisplay } from './display.js';

const CELL = 32, BORDER = 4;                       // 아이콘(32px)이 셀에 1:1 로 들어간다
export const SCREEN_W = COLS * CELL + BORDER * 2;  // 168
export const SCREEN_H = ROWS * CELL + BORDER * 2;  // 104
const PAPER = [140, 127, 99];                      // #8c7f63 누렇게 바랜 어두운 크림
const CARD_CREAM = '#cbbf9e', CARD_ORANGE = '#d9822b', CARD_FRAME = '#7a4a1c', CARD_FRAME_HI = '#a8662a';
const STRIP_H = CELL * 4;
const INK_GAIN = 1.75;           // 심볼은 종이보다 밝은 잉크로 찍혀 있다 (밝기 제한 안에서 대비를 만들기 위해)

const inkCache = new Map();
/** 아이콘 색을 gain 배로 밝힌 복사본 (외곽선은 여전히 어두움). 아이콘이 파일로 교체되면 다시 만든다. */
function inkIcon(id) {
  const src = getSymbolIcon(id);
  const key = id + src.dataset.source;
  let c = inkCache.get(key);
  if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = ICON_SIZE;
  const x = c.getContext('2d');
  x.drawImage(src, 0, 0);
  const d = x.getImageData(0, 0, ICON_SIZE, ICON_SIZE);
  for (let i = 0; i < d.data.length; i += 4) for (let k = 0; k < 3; k++) d.data[i + k] = Math.min(255, d.data[i + k] * INK_GAIN);
  x.putImageData(d, 0, 0);
  inkCache.set(key, c);
  return c;
}

const rand = () => SYMBOL_IDS[Math.floor(Math.random() * SYMBOL_IDS.length)];
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296); }
const rgb = (c, n = 0) => `rgb(${Math.max(0, Math.min(255, c[0] + n))},${Math.max(0, Math.min(255, c[1] + n))},${Math.max(0, Math.min(255, c[2] + n * 0.9))})`;

/** 릴 종이 띠(세로로 이어 붙는 32x128): 거친 픽셀 노이즈 + 얼룩 + 흘러내린 자국 */
function makePaperStrip() {
  const c = document.createElement('canvas');
  c.width = CELL; c.height = STRIP_H;
  const x = c.getContext('2d');
  const r = rng(11);
  x.fillStyle = rgb(PAPER); x.fillRect(0, 0, CELL, STRIP_H);
  for (let y = 0; y < STRIP_H; y += 2) for (let xx = 0; xx < CELL; xx += 2) { x.fillStyle = rgb(PAPER, (r() - 0.5) * 26); x.fillRect(xx, y, 2, 2); }
  for (let i = 0; i < 260; i++) { x.fillStyle = rgb(PAPER, (r() - 0.5) * 60); x.fillRect(Math.floor(r() * CELL), Math.floor(r() * STRIP_H), 1, 1); }
  for (let b = 0; b < 12; b++) {                         // 얼룩 (세로 방향으로 이어지게 두 번 그림)
    const bx = r() * CELL, by = r() * STRIP_H, br = 3 + r() * 7;
    for (let k = 0; k < 16; k++) {
      const ox = Math.floor(bx + (r() - 0.5) * br * 2), oy = Math.floor(by + (r() - 0.5) * br * 2);
      x.fillStyle = `rgba(74,58,36,${0.18 + r() * 0.28})`;
      x.fillRect(ox, ((oy % STRIP_H) + STRIP_H) % STRIP_H, 2, 2);
    }
  }
  for (let s = 0; s < 7; s++) { x.fillStyle = `rgba(60,46,28,${0.14 + r() * 0.16})`; x.fillRect(Math.floor(r() * CELL), Math.floor(r() * STRIP_H), 1 + Math.floor(r() * 2), 8 + Math.floor(r() * 22)); }
  return c;
}

/** 릴 창 위의 유리: 녹색 기가 도는 어두운 반사 + 긁힌 자국 + 먼지 얼룩 (정수 격자) */
function makeGlassTexture() {
  const c = document.createElement('canvas');
  c.width = SCREEN_W; c.height = SCREEN_H;
  const x = c.getContext('2d');
  const r = rng(23);
  x.fillStyle = 'rgba(16,34,26,0.20)'; x.fillRect(0, 0, SCREEN_W, SCREEN_H);          // 전체적으로 녹색 기
  for (let y = 0; y < SCREEN_H; y++) {                                                   // 비스듬한 반사 띠 두 줄
    x.fillStyle = 'rgba(96,128,110,0.10)'; x.fillRect(34 + Math.floor(y * 0.55), y, 16, 1);
    x.fillStyle = 'rgba(110,140,120,0.12)'; x.fillRect(58 + Math.floor(y * 0.55), y, 5, 1);
  }
  for (let y = 0; y < 14; y++) { x.fillStyle = `rgba(80,110,92,${0.12 - y * 0.008})`; x.fillRect(0, y, SCREEN_W, 1); }  // 위쪽 반사
  for (let i = 0; i < 16; i++) {                                                         // 긁힌 자국
    let sx = Math.floor(r() * SCREEN_W), sy = Math.floor(r() * SCREEN_H);
    const dx = r() < 0.5 ? 1 : -1, slope = (r() - 0.5) * 0.6, len = 8 + Math.floor(r() * 26);
    x.fillStyle = `rgba(196,204,184,${0.16 + r() * 0.16})`;
    for (let k = 0; k < len; k++) x.fillRect(sx + dx * k, Math.floor(sy + slope * k), 1, 1);
  }
  for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(200,190,160,${0.15 + r() * 0.2})`; x.fillRect(Math.floor(r() * SCREEN_W), Math.floor(r() * SCREEN_H), 1 + (r() < 0.3 ? 1 : 0), 1); }  // 먼지
  for (let b = 0; b < 7; b++) {                                                          // 손때 얼룩
    const bx = r() * SCREEN_W, by = r() * SCREEN_H;
    for (let k = 0; k < 14; k++) { x.fillStyle = 'rgba(150,140,110,0.07)'; x.fillRect(Math.floor(bx + (r() - 0.5) * 18), Math.floor(by + (r() - 0.5) * 12), 3, 2); }
  }
  return canvasTexture(c);
}

// ── 릴 화면 (캔버스) ────────────────────────────────────────
export class ReelScreen {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = SCREEN_W; this.canvas.height = SCREEN_H;
    this.ctx = this.canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.texture = canvasTexture(this.canvas);
    this.strip = makePaperStrip();
    this.cols = [];
    for (let c = 0; c < COLS; c++) this.cols.push({ spinning: false, off: 0, travel: c * 29, speed: 0, syms: [rand(), rand(), rand(), rand()], bounce: 0 });
    this.grid = [];
    for (let r = 0; r < ROWS; r++) this.grid.push(Array.from({ length: COLS }, () => rand()));
    this.hits = null;       // Set("r,c")
    this.skullHits = null;
    this.tenseCol = -1;
    this.peekCol = null;    // 유리 눈으로 본 1열
    this.mode = 'reels';    // reels | choose | shop | phone | dark
    this.options = null;
    this.message = null;
    this.t = 0;
    this.dirty = true;
  }

  setGrid(grid) { this.grid = grid.map(r => r.slice()); this.dirty = true; }
  setMode(mode, data) { this.mode = mode; if (mode === 'choose') this.options = data; if (mode === 'shop') this.message = data; this.dirty = true; }

  startSpin(skipFirst = false) {
    this.cols.forEach((c, i) => {
      if (skipFirst && i === 0) return;
      c.spinning = true; c.speed = 520 + Math.random() * 80; c.bounce = 0;
    });
    this.hits = this.skullHits = null;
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

  update(dt) {
    this.t += dt;
    let any = false;
    for (const col of this.cols) {
      if (col.spinning) {
        any = true;
        col.off += col.speed * dt; col.travel += col.speed * dt;
        while (col.off >= CELL) { col.off -= CELL; col.syms.unshift(rand()); col.syms.pop(); }
      } else if (col.bounce > 0.3) { col.bounce *= Math.pow(0.002, dt); any = true; }
      else col.bounce = 0;
    }
    if (any || this.hits || this.skullHits || this.tenseCol >= 0 || this.mode !== 'reels' || this.peekCol) this.dirty = true;
    if (this.dirty) { this.draw(); this.texture.needsUpdate = true; this.dirty = false; }
  }

  draw() {
    const x = this.ctx;
    x.fillStyle = LED_BG; x.fillRect(0, 0, SCREEN_W, SCREEN_H);
    if (this.mode === 'dark') return;
    if (this.mode === 'phone') { // 지직거리는 화면
      for (let i = 0; i < 300; i++) { x.fillStyle = Math.random() < 0.5 ? '#2a2c26' : '#111'; x.fillRect((Math.random() * SCREEN_W) | 0, (Math.random() * SCREEN_H) | 0, 4, 2); }
      return;
    }
    if (this.mode === 'choose' && this.options) return this.drawChoose();
    if (this.mode === 'shop') return this.drawOverlay(this.message || ['ROUND OVER', 'PULL LEVER']);

    const blink = Math.floor(this.t * 8) % 2 === 0;
    const H = ROWS * CELL;
    for (let c = 0; c < COLS; c++) {
      const col = this.cols[c];
      const cx = BORDER + c * CELL;
      x.save();
      x.beginPath(); x.rect(cx, BORDER, CELL, H); x.clip();
      // 낡은 종이 띠 (회전하는 동안은 같이 흐른다)
      const ph = Math.floor(col.travel) % STRIP_H;
      x.drawImage(this.strip, cx, BORDER - ph); x.drawImage(this.strip, cx, BORDER - ph + STRIP_H);
      if (col.spinning) {
        for (let i = 0; i < 4; i++) x.drawImage(inkIcon(col.syms[i]), cx, BORDER + (i - 1) * CELL + Math.round(col.off));
        x.fillStyle = 'rgba(20,14,8,.34)';
        for (let y = BORDER; y < BORDER + H; y += 4) x.fillRect(cx, y, CELL, 1); // 모션 줄
      } else {
        const b = Math.round(col.bounce * Math.sin(this.t * 40));
        for (let r = 0; r < ROWS; r++) {
          const dim = this.hits && !this.hits.has(r + ',' + c);
          x.globalAlpha = dim ? 0.3 : 1;
          x.drawImage(inkIcon(this.grid[r][c]), cx, BORDER + r * CELL + b);
        }
        x.globalAlpha = 1;
      }
      // 원통 느낌: 위아래 끝으로 갈수록 어두워지는 그라데이션 (한 줄씩 끊어서 → 디더링과 어울리게)
      for (let r = 0; r < H; r++) {
        const t = ((r + 0.5) / H) * 2 - 1;
        x.fillStyle = `rgba(8,6,4,${(Math.pow(Math.abs(t), 2.3) * 0.82).toFixed(3)})`;
        x.fillRect(cx, BORDER + r, CELL, 1);
      }
      x.restore();
      x.fillStyle = '#0c0907'; x.fillRect(cx, BORDER, 1, H);   // 릴 사이 틈
      for (let r = 0; r < ROWS; r++) {
        const key = r + ',' + c, y = BORDER + r * CELL;
        if (this.hits && this.hits.has(key) && blink) frameRect(x, cx, y, CELL, CELL, 3, CARD_FRAME_HI);
        if (this.skullHits && this.skullHits.has(key) && blink) frameRect(x, cx, y, CELL, CELL, 3, '#cc2a1d');
      }
      if (this.tenseCol === c && blink) frameRect(x, cx, BORDER, CELL, H, 2, '#cc2a1d');
      if (c === 0 && this.peekCol && !col.spinning) frameRect(x, cx, BORDER, CELL, H, 2, '#5a7a6e');
    }
    // 기계 안쪽 주황 전구: 위쪽 가운데가 조금 밝고 가장자리는 어둡게
    x.save();
    x.globalCompositeOperation = 'multiply';
    const g = x.createRadialGradient(SCREEN_W / 2, 5, 6, SCREEN_W / 2, 46, 112);
    g.addColorStop(0, '#fff0d4'); g.addColorStop(0.5, '#c2a888'); g.addColorStop(1, '#2e2820');
    x.fillStyle = g; x.fillRect(BORDER, BORDER, COLS * CELL, H);
    x.restore();
    x.fillStyle = '#0c0907'; x.fillRect(BORDER + COLS * CELL - 1, BORDER, 1, H);
  }

  drawOverlay(lines) {
    const x = this.ctx;
    x.fillStyle = LED_BG; x.fillRect(0, 0, SCREEN_W, SCREEN_H);
    frameRect(x, 0, 0, SCREEN_W, SCREEN_H, 2, CARD_FRAME);
    const total = lines.length * 14 + (lines.length - 1) * 8;
    lines.forEach((l, i) => drawText(x, l, SCREEN_W / 2, Math.round((SCREEN_H - total) / 2) + i * 22, 2, i === 0 ? CARD_CREAM : CARD_ORANGE, 'center'));
  }

  /** 라운드 옵션 카드 2장 (위/아래). 카드마다 두 줄: "7 SPINS" / "+2¢"  — 탁한 크림색 / 주황 */
  drawChoose() {
    const x = this.ctx;
    const blink = Math.floor(this.t * 3) % 2 === 0;
    this.options.forEach((o, i) => {
      const bx = 2, by = 1 + i * 52, bw = 164, bh = 50;
      frameRect(x, bx, by, bw, bh, 2, blink ? CARD_FRAME_HI : CARD_FRAME);
      drawText(x, `${o.spins} SPINS`, SCREEN_W / 2, by + 3, fitScale(`${o.spins} SPINS`, bw - 12, 3, 2), CARD_CREAM, 'center');
      const coins = `+${o.coins + o.capCoins}¢`;
      drawText(x, coins, SCREEN_W / 2, by + 26, fitScale(coins, bw - 12, 3, 2), CARD_ORANGE, 'center');
    });
  }
}

// ── LED (스핀 2자리 + 코인 5자리) ───────────────────────────
// 120x28. 숫자 12x20, 세그먼트 두께 3px. 켜진 획은 fg(후처리 제외), 꺼진 획/배경은 bg.
const LED_W = 120, LED_H = 28;
class MachineLED {
  constructor() {
    this.d = makeDisplay(LED_W, LED_H, 0.76, 0.76 * LED_H / LED_W);
    this.spins = 0; this.coins = 0; this.crazy = 0; this.t = 0;
    this.draw();
  }
  set(spins, coins) { if (spins !== this.spins || coins !== this.coins) { this.spins = spins; this.coins = coins; this.draw(); } }
  update(dt) { this.t += dt; if (this.crazy > 0) { this.crazy -= dt; this.draw(); } }
  draw() {
    const { bg, fg } = this.d;
    this.d.clear(LED_BG);
    const r = () => String(Math.floor(Math.random() * 10));
    const crazy = this.crazy > 0, blank = crazy && Math.floor(this.t * 14) % 2 === 0;
    const sp = crazy ? r() + r() : padNum(this.spins, 2);
    const co = crazy ? [r(), r(), r(), r(), r()].join('') : padNum(this.coins, 5);
    drawSegTextLayers(bg.ctx, fg.ctx, sp, 6, 4, 12, 20, 3, 3, blank);
    drawSegTextLayers(bg.ctx, fg.ctx, co, 44, 4, 12, 20, 3, 3, blank);
    bg.ctx.fillStyle = '#2a1a0e'; bg.ctx.fillRect(38, 3, 1, 22);
    this.d.flush();
  }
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
  const cab = mat({ map: getTexture('metal_dark', [2, 2]), color: 0x4a4844 });
  const cabSide = mat({ map: getTexture('metal_rust', [1, 2]), color: 0x6a5a50 });
  const trim = mat({ map: getTexture('metal_rust'), color: 0x9a7a60 });
  const black = mat({ color: 0x0c0c0b });
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // 하부 캐비닛 / 상부 몸체 / 헤더
  add(B(0.84, 0.8, 0.56), [cabSide, cabSide, cab, cab, cab, cab], 0, 0.4, 0);
  add(B(0.84, 0.88, 0.42), [cabSide, cabSide, cab, cab, cab, cab], 0, 1.24, -0.07);
  add(B(0.88, 0.24, 0.46), cab, 0, 1.8, -0.07);
  add(B(0.9, 0.03, 0.6), trim, 0, 0.815, 0.0);     // 선반 모서리
  add(B(0.9, 0.03, 0.48), trim, 0, 1.93, -0.07);

  // 릴 창: 조명 받는 머티리얼 (+ 내부 전구 느낌의 약한 자체 발광) — 방 조명이 깜빡이면 같이 어두워진다
  const screen = new ReelScreen();
  const sw = 0.7, sh = sw * SCREEN_H / SCREEN_W;
  const reelMat = mat({ map: screen.texture, emissive: 0xffffff, emissiveMap: screen.texture, flag: FLAG_CAP });
  reelMat.emissiveIntensity = 0.3;
  reelMat.color.setScalar(0.62);
  const scr = add(new THREE.PlaneGeometry(sw, sh), reelMat, 0, 1.25, 0.148);
  scr.userData.action = 'screen';
  targets.push(scr);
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
    add(B(0.13, 0.13, 0.008), frameM, px, 0.66, 0.28);
    add(B(0.116, 0.116, 0.008), recess, px, 0.66, 0.285);
    const c = document.createElement('canvas'); c.width = c.height = ICON_SIZE;
    const tex = canvasTexture(c);
    const m = mat({ map: tex, alphaTest: 0.5, emissive: 0xffffff, emissiveMap: tex, flag: FLAG_CAP });
    m.emissiveIntensity = 0.34; m.color.setScalar(0.8);
    const p = add(new THREE.PlaneGeometry(0.108, 0.108), m, px, 0.66, 0.291);
    p.userData.action = 'charm:' + i;
    targets.push(p);
    plaques.push({ canvas: c, tex, mesh: p, id: null });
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
    led.update(dt);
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

  return {
    group: g, targets, screen, led, glow, setCharms, spawnCoins, update,
    pullLever() { lever.pulling = 0.14; lever.vel = 0; },
    pressButton() { pressT = 0.15; },
    plaques,
  };
}

let _glass = null;
function getGlass() { return _glass || (_glass = makeGlassTexture()); }
