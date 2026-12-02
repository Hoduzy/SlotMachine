// ─────────────────────────────────────────────────────────────
//  슬롯머신 — 코드로만 생성 (녹슨 검은 금속 캐비닛)
//  5x3 릴 화면 / 상단 7세그 LED (스핀, 코인) / 오른쪽 레버 /
//  경고 줄무늬 테두리 빨간 버튼 / 동전 트레이 / 보유 부적 명판 6칸
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { ROWS, COLS, SYMBOL_IDS } from '../config.js';
import { CHARMS } from '../charms.js';
import { getSymbolIcon, getCharmIcon, ICON_SIZE } from '../icons.js';
import { mat } from './ps1.js';
import { getTexture, canvasTexture } from './textures.js';
import { drawSegText, padNum, LED_ON } from './led.js';

const CELL = 36, BORDER = 6;
export const SCREEN_W = COLS * CELL + BORDER * 2;   // 192
export const SCREEN_H = ROWS * CELL + BORDER * 2;   // 120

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
    x.fillStyle = '#0c0d0b'; x.fillRect(0, 0, SCREEN_W, SCREEN_H);
    if (this.mode === 'dark') return;
    if (this.mode === 'phone') { // 지직거리는 화면
      for (let i = 0; i < 400; i++) { x.fillStyle = Math.random() < 0.5 ? '#2a2c26' : '#111'; x.fillRect(Math.random() * SCREEN_W | 0, Math.random() * SCREEN_H | 0, 3, 1); }
      return;
    }
    const blink = Math.floor(this.t * 8) % 2 === 0;
    for (let c = 0; c < COLS; c++) {
      const col = this.cols[c];
      const cx = BORDER + c * CELL;
      x.save();
      x.beginPath(); x.rect(cx, BORDER, CELL, ROWS * CELL); x.clip();
      x.fillStyle = '#d9d4bd'; x.fillRect(cx + 1, BORDER, CELL - 2, ROWS * CELL); // 릴 종이
      if (col.spinning) {
        for (let i = 0; i < 4; i++) {
          const y = BORDER + (i - 1) * CELL + col.off;
          x.globalAlpha = 0.85;
          x.drawImage(getSymbolIcon(col.syms[i]), cx + 2, Math.round(y) + 2);
        }
        x.globalAlpha = 1;
        x.fillStyle = 'rgba(20,18,14,.25)';
        for (let y = BORDER; y < BORDER + ROWS * CELL; y += 3) x.fillRect(cx, y, CELL, 1); // 모션 줄
      } else {
        const b = Math.round(col.bounce * Math.sin(this.t * 40));
        for (let r = 0; r < ROWS; r++) {
          const key = r + ',' + c;
          const dim = this.hits && !this.hits.has(key);
          x.globalAlpha = dim ? 0.35 : 1;
          x.drawImage(getSymbolIcon(this.grid[r][c]), cx + 2, BORDER + r * CELL + 2 + b);
        }
        x.globalAlpha = 1;
      }
      // 릴 그림자 (곡면 느낌)
      x.fillStyle = 'rgba(0,0,0,.35)';
      x.fillRect(cx, BORDER, CELL, 5); x.fillRect(cx, BORDER + ROWS * CELL - 5, CELL, 5);
      x.restore();
      // 칸 테두리 강조
      for (let r = 0; r < ROWS; r++) {
        const key = r + ',' + c;
        const y = BORDER + r * CELL;
        if (this.hits && this.hits.has(key) && blink) { x.strokeStyle = LED_ON; x.lineWidth = 3; x.strokeRect(cx + 1.5, y + 1.5, CELL - 3, CELL - 3); }
        if (this.skullHits && this.skullHits.has(key) && blink) { x.strokeStyle = '#cc2a1d'; x.lineWidth = 3; x.strokeRect(cx + 1.5, y + 1.5, CELL - 3, CELL - 3); }
      }
      if (this.tenseCol === c && blink) { x.strokeStyle = '#cc2a1d'; x.lineWidth = 2; x.strokeRect(cx + 1, BORDER + 1, CELL - 2, ROWS * CELL - 2); }
      if (c === 0 && this.peekCol && !col.spinning) { x.strokeStyle = '#6a8a80'; x.setLineDash([3, 3]); x.lineWidth = 2; x.strokeRect(cx + 1, BORDER + 1, CELL - 2, ROWS * CELL - 2); x.setLineDash([]); }
      x.fillStyle = '#060605'; x.fillRect(cx, BORDER, 1, ROWS * CELL); // 릴 사이 틈
    }
    if (this.mode === 'choose' && this.options) this.drawChoose();
    if (this.mode === 'shop') this.drawOverlayText(this.message || ['라운드 종료', '레버 → 다음 라운드']);
  }

  drawOverlayText(lines) {
    const x = this.ctx;
    x.fillStyle = 'rgba(8,9,7,.82)'; x.fillRect(0, 0, SCREEN_W, SCREEN_H);
    x.fillStyle = LED_ON; x.font = 'bold 13px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
    lines.forEach((l, i) => x.fillText(l, SCREEN_W / 2, SCREEN_H / 2 + (i - (lines.length - 1) / 2) * 20));
  }

  drawChoose() {
    const x = this.ctx;
    x.fillStyle = 'rgba(8,9,7,.88)'; x.fillRect(0, 0, SCREEN_W, SCREEN_H);
    const blink = Math.floor(this.t * 3) % 2 === 0;
    this.options.forEach((o, i) => {
      const bx = 6 + i * 92, by = 18, bw = 88, bh = 96;
      x.strokeStyle = blink ? LED_ON : '#7a4010'; x.lineWidth = 2; x.strokeRect(bx + 1, by + 1, bw - 2, bh - 2);
      x.fillStyle = LED_ON; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = 'bold 12px monospace'; x.fillText('SPIN', bx + bw / 2, by + 16);
      x.font = 'bold 30px monospace'; x.fillText(String(o.spins), bx + bw / 2, by + 42);
      x.font = 'bold 13px monospace'; x.fillText(`+${o.coins + o.capCoins}¢`, bx + bw / 2, by + 74);
    });
    x.fillStyle = '#b9b9a0'; x.font = '10px monospace'; x.textAlign = 'center';
    x.fillText('TAP ONE', SCREEN_W / 2, 9);
  }
}

// ── LED (스핀 2자리 + 코인 5자리) ───────────────────────────
class MachineLED {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 112; this.canvas.height = 24;
    this.ctx = this.canvas.getContext('2d');
    this.texture = canvasTexture(this.canvas);
    this.spins = 0; this.coins = 0; this.crazy = 0; this.t = 0;
    this.draw();
  }
  set(spins, coins) { if (spins !== this.spins || coins !== this.coins) { this.spins = spins; this.coins = coins; this.draw(); } }
  update(dt) { this.t += dt; if (this.crazy > 0) { this.crazy -= dt; this.draw(); } }
  draw() {
    const x = this.ctx;
    x.fillStyle = '#000'; x.fillRect(0, 0, 112, 24);
    if (this.crazy > 0 && Math.floor(this.t * 14) % 2) {
      const r = () => String(Math.floor(Math.random() * 10));
      drawSegText(x, r() + r(), 4, 3, 10, 18, 2, 2);
      drawSegText(x, '88888'.replace(/8/g, r), 44, 3, 10, 18, 2, 2);
    } else if (this.crazy > 0) {
      x.fillStyle = '#000'; x.fillRect(0, 0, 112, 24);
    } else {
      drawSegText(x, padNum(this.spins, 2), 4, 3, 10, 18, 2, 2);
      drawSegText(x, padNum(this.coins, 5), 44, 3, 10, 18, 2, 2);
    }
    x.fillStyle = '#3a2410'; x.fillRect(34, 2, 1, 20);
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

  // 릴 화면 + 베젤
  const screen = new ReelScreen();
  const sw = 0.68, sh = sw * SCREEN_H / SCREEN_W;
  const scr = add(new THREE.PlaneGeometry(sw, sh), mat({ basic: true, map: screen.texture }), 0, 1.25, 0.142);
  scr.userData.action = 'screen';
  targets.push(scr);
  add(B(sw + 0.06, 0.03, 0.03), trim, 0, 1.25 + sh / 2 + 0.015, 0.15);
  add(B(sw + 0.06, 0.03, 0.03), trim, 0, 1.25 - sh / 2 - 0.015, 0.15);
  add(B(0.03, sh, 0.03), trim, -sw / 2 - 0.015, 1.25, 0.15);
  add(B(0.03, sh, 0.03), trim, sw / 2 + 0.015, 1.25, 0.15);

  // LED 헤더
  const led = new MachineLED();
  add(new THREE.PlaneGeometry(0.62, 0.62 * 24 / 112), mat({ basic: true, map: led.texture }), 0, 1.8, 0.162);

  // 빨간 버튼 (경고 줄무늬 테두리)
  const stripes = mat({ map: stripeTexture() });
  const bezel = add(B(0.16, 0.02, 0.16), stripes, 0.2, 0.84, 0.15);
  const btnMat = mat({ color: 0xd02a1c, emissive: 0x200402 });
  const button = add(new THREE.CylinderGeometry(0.05, 0.055, 0.04, 10), btnMat, 0.2, 0.86, 0.15);
  button.userData.action = 'spin:button';
  bezel.userData.action = 'spin:button';
  targets.push(button, bezel);

  // 보유 부적 명판 6칸 (하부 캐비닛 정면)
  const plaques = [];
  const plaqueBg = mat({ map: getTexture('metal_olive'), color: 0x5a5a4a });
  for (let i = 0; i < 6; i++) {
    const px = -0.3 + i * 0.12;
    add(B(0.11, 0.11, 0.01), plaqueBg, px, 0.66, 0.282);
    const c = document.createElement('canvas'); c.width = c.height = ICON_SIZE;
    const tex = canvasTexture(c);
    const m = mat({ basic: true, map: tex, transparent: true, alphaTest: 0.5 });
    const p = add(new THREE.PlaneGeometry(0.1, 0.1), m, px, 0.66, 0.289);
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
      else { x.fillStyle = '#151612'; x.fillRect(6, 6, 20, 20); }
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
