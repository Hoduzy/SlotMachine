// ─────────────────────────────────────────────────────────────
//  슬롯머신 — 코드로만 생성 (녹슨 검은 금속 캐비닛)
//  5x3 릴 화면 / 상단 7세그 LED (스핀, 코인) / 오른쪽 레버 /
//  경고 줄무늬 테두리 빨간 버튼 / 동전 트레이 / 보유 부적 명판 6칸
//
//  글자가 있는 면(릴 창, LED, 명판 아이콘)은 screenMat(알파 0 마스크)으로 만들어
//  후처리의 16색 팔레트/디더링을 건너뛰고 또렷하게 보이게 한다.
//  캔버스 크기와 글자 위치는 전부 정수 픽셀 격자에 맞춘다.
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { ROWS, COLS, SYMBOL_IDS } from '../config.js';
import { getSymbolIcon, getCharmIcon, ICON_SIZE } from '../icons.js';
import { mat, screenMat } from './ps1.js';
import { getTexture, canvasTexture } from './textures.js';
import { drawSegText, padNum, LED_ON, LED_BG, CREAM } from './led.js';
import { drawText, fitScale, frameRect } from './pixfont.js';

const CELL = 32, BORDER = 4;                       // 아이콘(32px)이 셀에 1:1 로 들어간다
export const SCREEN_W = COLS * CELL + BORDER * 2;  // 168
export const SCREEN_H = ROWS * CELL + BORDER * 2;  // 104
const PAPER = '#d9d4bd';
const DIM_ORANGE = '#8a4a10';

const rand = () => SYMBOL_IDS[Math.floor(Math.random() * SYMBOL_IDS.length)];

// ── 릴 화면 (캔버스) ────────────────────────────────────────
export class ReelScreen {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = SCREEN_W; this.canvas.height = SCREEN_H;
    this.ctx = this.canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.texture = canvasTexture(this.canvas);
    this.cols = [];
    for (let c = 0; c < COLS; c++) this.cols.push({ spinning: false, off: 0, speed: 0, syms: [rand(), rand(), rand(), rand()], bounce: 0 });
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
        col.off += col.speed * dt;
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
    for (let c = 0; c < COLS; c++) {
      const col = this.cols[c];
      const cx = BORDER + c * CELL;
      x.save();
      x.beginPath(); x.rect(cx, BORDER, CELL, ROWS * CELL); x.clip();
      x.fillStyle = PAPER; x.fillRect(cx, BORDER, CELL, ROWS * CELL);
      if (col.spinning) {
        x.globalAlpha = 0.85;
        for (let i = 0; i < 4; i++) x.drawImage(getSymbolIcon(col.syms[i]), cx, BORDER + (i - 1) * CELL + Math.round(col.off));
        x.globalAlpha = 1;
        x.fillStyle = 'rgba(20,18,14,.28)';
        for (let y = BORDER; y < BORDER + ROWS * CELL; y += 4) x.fillRect(cx, y, CELL, 1); // 모션 줄
      } else {
        const b = Math.round(col.bounce * Math.sin(this.t * 40));
        for (let r = 0; r < ROWS; r++) {
          const dim = this.hits && !this.hits.has(r + ',' + c);
          x.globalAlpha = dim ? 0.35 : 1;
          x.drawImage(getSymbolIcon(this.grid[r][c]), cx, BORDER + r * CELL + b);
        }
        x.globalAlpha = 1;
      }
      x.fillStyle = 'rgba(0,0,0,.35)';
      x.fillRect(cx, BORDER, CELL, 4); x.fillRect(cx, BORDER + ROWS * CELL - 4, CELL, 4);
      x.restore();
      x.fillStyle = '#060605'; x.fillRect(cx, BORDER, 1, ROWS * CELL);   // 릴 사이 틈
      // 강조 테두리 (3px, 정수 격자)
      for (let r = 0; r < ROWS; r++) {
        const key = r + ',' + c, y = BORDER + r * CELL;
        if (this.hits && this.hits.has(key) && blink) frameRect(x, cx, y, CELL, CELL, 3, LED_ON);
        if (this.skullHits && this.skullHits.has(key) && blink) frameRect(x, cx, y, CELL, CELL, 3, '#ff3a2a');
      }
      if (this.tenseCol === c && blink) frameRect(x, cx, BORDER, CELL, ROWS * CELL, 2, '#ff3a2a');
      if (c === 0 && this.peekCol && !col.spinning) frameRect(x, cx, BORDER, CELL, ROWS * CELL, 2, '#8ab8a8');
    }
    x.fillStyle = '#060605'; x.fillRect(BORDER + COLS * CELL - 1, BORDER, 1, ROWS * CELL);
  }

  drawOverlay(lines) {
    const x = this.ctx;
    x.fillStyle = LED_BG; x.fillRect(0, 0, SCREEN_W, SCREEN_H);
    frameRect(x, 0, 0, SCREEN_W, SCREEN_H, 2, DIM_ORANGE);
    const total = lines.length * 14 + (lines.length - 1) * 8;
    lines.forEach((l, i) => drawText(x, l, SCREEN_W / 2, Math.round((SCREEN_H - total) / 2) + i * 22, 2, i === 0 ? CREAM : LED_ON, 'center'));
  }

  /** 라운드 옵션 카드 2장 (위/아래). 카드마다 두 줄: "7 SPINS" / "+2¢" */
  drawChoose() {
    const x = this.ctx;
    const blink = Math.floor(this.t * 3) % 2 === 0;
    this.options.forEach((o, i) => {
      const bx = 2, by = 1 + i * 52, bw = 164, bh = 50;
      frameRect(x, bx, by, bw, bh, 2, blink ? LED_ON : DIM_ORANGE);
      drawText(x, `${o.spins} SPINS`, SCREEN_W / 2, by + 3, fitScale(`${o.spins} SPINS`, bw - 12, 3, 2), CREAM, 'center');
      const coins = `+${o.coins + o.capCoins}¢`;
      drawText(x, coins, SCREEN_W / 2, by + 26, fitScale(coins, bw - 12, 3, 2), LED_ON, 'center');
    });
  }
}

// ── LED (스핀 2자리 + 코인 5자리) ───────────────────────────
// 120x28 텍스처. 숫자 12x20, 세그먼트 두께 3px.
const LED_W = 120, LED_H = 28;
class MachineLED {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = LED_W; this.canvas.height = LED_H;
    this.ctx = this.canvas.getContext('2d');
    this.texture = canvasTexture(this.canvas);
    this.spins = 0; this.coins = 0; this.crazy = 0; this.t = 0;
    this.draw();
  }
  set(spins, coins) { if (spins !== this.spins || coins !== this.coins) { this.spins = spins; this.coins = coins; this.draw(); } }
  update(dt) { this.t += dt; if (this.crazy > 0) { this.crazy -= dt; this.draw(); } }
  draw() {
    const x = this.ctx;
    x.fillStyle = LED_BG; x.fillRect(0, 0, LED_W, LED_H);
    if (this.crazy > 0) {
      if (Math.floor(this.t * 14) % 2) {
        const r = () => String(Math.floor(Math.random() * 10));
        drawSegText(x, r() + r(), 6, 4, 12, 20, 3, 3);
        drawSegText(x, [r(), r(), r(), r(), r()].join(''), 44, 4, 12, 20, 3, 3);
      }
    } else {
      drawSegText(x, padNum(this.spins, 2), 6, 4, 12, 20, 3, 3);
      drawSegText(x, padNum(this.coins, 5), 44, 4, 12, 20, 3, 3);
    }
    x.fillStyle = '#3a2410'; x.fillRect(38, 3, 1, 22);
    this.texture.needsUpdate = true;
  }
}

function stripeTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d');
  for (let i = -32; i < 64; i += 8) {
    x.fillStyle = '#d8b02a'; x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 4, 0); x.lineTo(i + 4 - 32, 32); x.lineTo(i - 32, 32); x.fill();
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

  // 릴 화면 + 베젤 (screen 머티리얼)
  const screen = new ReelScreen();
  const sw = 0.7, sh = sw * SCREEN_H / SCREEN_W;
  const scr = add(new THREE.PlaneGeometry(sw, sh), screenMat(screen.texture), 0, 1.25, 0.148);
  scr.userData.action = 'screen';
  targets.push(scr);
  add(B(sw + 0.06, 0.03, 0.03), trim, 0, 1.25 + sh / 2 + 0.015, 0.15);
  add(B(sw + 0.06, 0.03, 0.03), trim, 0, 1.25 - sh / 2 - 0.015, 0.15);
  add(B(0.03, sh, 0.03), trim, -sw / 2 - 0.015, 1.25, 0.15);
  add(B(0.03, sh, 0.03), trim, sw / 2 + 0.015, 1.25, 0.15);

  // LED 헤더 (screen 머티리얼)
  const led = new MachineLED();
  add(new THREE.PlaneGeometry(0.76, 0.76 * LED_H / LED_W), screenMat(led.texture), 0, 1.8, 0.168);

  // 빨간 버튼 (경고 줄무늬 테두리)
  const stripes = mat({ map: stripeTexture() });
  const bezel = add(B(0.16, 0.02, 0.16), stripes, 0.2, 0.84, 0.15);
  const btnMat = mat({ color: 0xd02a1c, emissive: 0x200402 });
  const button = add(new THREE.CylinderGeometry(0.05, 0.055, 0.04, 10), btnMat, 0.2, 0.86, 0.15);
  button.userData.action = 'spin:button';
  bezel.userData.action = 'spin:button';
  targets.push(button, bezel);

  // 보유 부적 명판 6칸 (하부 캐비닛 정면) — 아이콘은 screen 머티리얼
  const plaques = [];
  const plaqueBg = mat({ map: getTexture('metal_olive'), color: 0x5a5a4a });
  for (let i = 0; i < 6; i++) {
    const px = -0.3 + i * 0.12;
    add(B(0.11, 0.11, 0.01), plaqueBg, px, 0.66, 0.282);
    const c = document.createElement('canvas'); c.width = c.height = ICON_SIZE;
    const tex = canvasTexture(c);
    const p = add(new THREE.PlaneGeometry(0.1, 0.1), screenMat(tex, { cut: true }), px, 0.66, 0.289);
    p.userData.action = 'charm:' + i;
    targets.push(p);
    plaques.push({ canvas: c, tex, mesh: p, id: null });
  }
  function setCharms(charms) {
    plaques.forEach((pl, i) => {
      const id = charms[i] ? charms[i].id : null;
      const x = pl.canvas.getContext('2d');
      x.clearRect(0, 0, ICON_SIZE, ICON_SIZE);
      if (id) x.drawImage(getCharmIcon(id), 0, 0);
      else { x.fillStyle = '#151612'; x.fillRect(8, 8, 16, 16); }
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
    // 레버: 당김 → 스프링 복귀
    if (lever.pulling > 0) { lever.pulling -= dt; lever.angle += (1.25 - lever.angle) * Math.min(1, dt * 30); }
    else { const k = 120, d = 9; lever.vel += (-k * lever.angle - d * lever.vel) * dt; lever.angle += lever.vel * dt; }
    leverPivot.rotation.x = lever.angle;
    // 버튼
    if (pressT > 0) { pressT -= dt; button.position.y = 0.845; } else button.position.y = 0.86;
    // 동전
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
