// ─────────────────────────────────────────────────────────────
//  지하 방 조립
//   방 한가운데 의자(눈 0,1.3,0)에서 90도씩 고개를 돌려 네 방향의 기계를 본다.
//   정면(-Z) 슬롯머신 + 그 옆 벽 지급표 / 왼쪽(-X) ATM / 오른쪽(+X) 부적 선반 / 뒤(+Z) 탁자: 전화기·잡동사니·DUE LED
//   모서리 벽: 배관·전선·녹물·낙서·영수증 / 발밑: 바닥에 뚫린 구멍 + 트랩도어, 그 아래 수직 갱도와 용암 / 천장: 해치
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { CHARMS } from '../charms.js';
import { baseDebt } from '../config.js';
import { getCharmIcon, ICON_SIZE } from '../icons.js';
import { mat, screenMat, FLAG_CAP } from './ps1.js';
import { getTicketStill, onTicketChange, TICKET_W, TICKET_H } from '../ticket.js';
import { makeDisplay } from './display.js';
import { drawText, frameRect, textWidth } from './pixfont.js';
import { getTexture, canvasTexture } from './textures.js';
import { prop, material } from './models.js';
import { buildSlotMachine } from './machine.js';
import { buildPaytable } from './paytable.js';
import { drawSegTextLayers, padNum, LED_ON, LED_BG, LABEL } from './led.js';

export const ROOM = { w: 3.4, d: 3.4, h: 2.4 };      // 정사각형 — 한가운데 의자, 네 벽에 기계 하나씩
const HW = ROOM.w / 2, HD = ROOM.d / 2;

const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
function mesh(geo, m, x = 0, y = 0, z = 0, parent) { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); if (parent) parent.add(o); return o; }

function textCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return [c, x]; }

// ── 벽/바닥/천장 ───────────────────────────────────────────
function buildShell(scene) {
  const wall = mat({ map: getTexture('wall_concrete', [3, 2]) });
  const wall2 = mat({ map: getTexture('wall_grime', [3, 2]) });
  const floor = mat({ map: getTexture('floor_concrete', [4, 4]) });
  const ceil = mat({ map: getTexture('ceiling_concrete', [3, 3]), color: 0x9a9a90 });
  const P = (w, h) => new THREE.PlaneGeometry(w, h, 4, 3);
  buildFloor(scene, floor);
  const c = mesh(P(ROOM.w, ROOM.d), ceil, 0, ROOM.h, 0, scene); c.rotation.x = Math.PI / 2;
  mesh(P(ROOM.w, ROOM.h), wall, 0, ROOM.h / 2, -HD, scene);
  const back = mesh(P(ROOM.w, ROOM.h), wall2, 0, ROOM.h / 2, HD, scene); back.rotation.y = Math.PI;
  const l = mesh(P(ROOM.d, ROOM.h), wall2, -HW, ROOM.h / 2, 0, scene); l.rotation.y = Math.PI / 2;
  const r = mesh(P(ROOM.d, ROOM.h), wall, HW, ROOM.h / 2, 0, scene); r.rotation.y = -Math.PI / 2;
  // 걸레받이 / 파이프
  const pipe = mat({ map: getTexture('metal_rust'), color: 0x7a6a5a });
  const p1 = mesh(new THREE.CylinderGeometry(0.04, 0.04, ROOM.w, 6), pipe, 0, 2.2, -HD + 0.08, scene); p1.rotation.z = Math.PI / 2;
  const p2 = mesh(new THREE.CylinderGeometry(0.03, 0.03, ROOM.h, 6), pipe, HW - 0.1, ROOM.h / 2, HD - 0.1, scene);
  // 얼룩 데칼
  const decal = (tex, w, h, x, y, z, ry) => {
    const m = mat({ map: getTexture(tex), transparent: true, alphaTest: 0.08, polygonOffset: true, depthWrite: false });
    const d = mesh(new THREE.PlaneGeometry(w, h), m, x, y, z, scene); d.rotation.y = ry; return d;
  };
  const fl = decal('stain_blot', 0.8, 0.8, 1.05, 0.003, 1.0, 0); fl.rotation.x = -Math.PI / 2;
  // 네 벽 모두에 디테일 (앞 벽 좌표계를 90도씩 돌려 붙인다)
  for (let k = 0; k < 4; k++) {
    const wg = new THREE.Group(); wg.rotation.y = k * Math.PI / 2; scene.add(wg);
    const wdecal = (tex, w, h, x, y, z, ry) => {
      const m = mat({ map: getTexture(tex), transparent: true, alphaTest: 0.08, polygonOffset: true, depthWrite: false });
      const d = mesh(new THREE.PlaneGeometry(w, h), m, x, y, z, wg); d.rotation.y = ry; return d;
    };
    buildDetails(wg, wdecal, k);
  }
}

// ── 벽 디테일: 배관 · 전선 · 녹물 · 낙서 · 영수증 ────────────────
function paperCanvas(w, h, draw, bg = '#b8aa80') {
  const [c, x] = textCanvas(w, h);
  x.fillStyle = bg; x.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h * 0.08; i++) { x.fillStyle = `rgba(70,50,24,${0.05 + Math.random() * 0.1})`; x.fillRect(Math.floor(Math.random() * w), Math.floor(Math.random() * h), 1, 1); }
  draw(x, w, h);
  return c;
}
function buildDetails(scene, decal, k = 0) {
  const pipe = mat({ map: getTexture('metal_rust'), color: 0x7a6a5a });
  const dark = mat({ map: getTexture('metal_dark'), color: 0x3a3a34 });
  const wireM = mat({ color: 0x0c0c0a });
  const z = -HD + 0.07, mir = k % 2 ? -1 : 1;
  // 가로 배관 두 줄(기계 위로 지나감) + 모서리 세로 배관 + 받침대
  const hp = (y, x0, x1, r) => { const m = mesh(new THREE.CylinderGeometry(r, r, x1 - x0, 7), pipe, (x0 + x1) / 2, y, z, scene); m.rotation.z = Math.PI / 2; return m; };
  hp(2.06, -HW, HW, 0.027); hp(1.95 + (k % 3) * 0.03, mir * 0.3, mir * HW, 0.021);
  for (const x of [-HW + 0.07, HW - 0.07]) mesh(new THREE.CylinderGeometry(0.035, 0.035, ROOM.h, 7), pipe, x, ROOM.h / 2, z, scene);
  for (const x of [-1.5, -0.9, -0.3, 0.3, 0.9, 1.5]) mesh(B(0.04, 0.09, 0.04), dark, x, 2.06, z - 0.01, scene);
  // 처지는 전선 다발 (모서리 쪽)
  const wire = (x0, y0, x1, y1, sag, zz, r = 0.007) => {
    const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector3(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - Math.sin(Math.PI * t) * sag, zz)); }
    return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, r, 4), wireM, 0, 0, 0, scene);
  };
  wire(-1.62, 2.02, -0.85, 2.02, 0.17, z + 0.03); wire(-1.62, 2.02, -0.85, 2.02, 0.25, z + 0.045, 0.006);
  wire(0.85, 2.02, 1.62, 2.02, 0.15, z + 0.03); wire(0.85, 2.02, 1.62, 2.02, 0.22, z + 0.05, 0.006);
  const hang = [new THREE.Vector3(mir * 1.2, ROOM.h, z + 0.05), new THREE.Vector3(mir * 1.16, 2.15, z + 0.07), new THREE.Vector3(mir * 1.25, 2.0, z + 0.1), new THREE.Vector3(mir * 1.19, 1.9, z + 0.13)];
  mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hang), 10, 0.01, 4), wireM, 0, 0, 0, scene);    // 끊어진 선 한 가닥
  mesh(B(0.02, 0.04, 0.02), mat({ color: 0xb88a30 }), mir * 1.19, 1.88, z + 0.13, scene);                   // 구리선 끝
  // 녹물 자국 (모서리·배관 아래)
  for (const [x, y, w, h] of [[-1.3, 1.7, 0.4, 0.7], [1.25, 1.65, 0.4, 0.7], [-0.95, 1.8, 0.3, 0.5], [0.98, 1.8, 0.3, 0.5]]) decal('stain_drip', w, h, x, y, -HD + 0.003, 0);
  decal('stain_mold', 0.7, 0.6, -1.5, 0.4, -HD + 0.003, 0); decal('stain_blot', 0.6, 0.6, 1.5, 0.35, -HD + 0.003, 0);
  // 낙서 (영어/숫자/그림만)
  const graffiti = (w, h, pw, ph, x, y, rot, draw) => {
    const [c, g] = textCanvas(w, h); draw(g, w, h);
    const m = mesh(new THREE.PlaneGeometry(pw, ph), mat({ map: canvasTexture(c), transparent: true, alphaTest: 0.3, polygonOffset: true, depthWrite: false }), x, y, -HD + 0.004, scene);
    m.rotation.z = rot; return m;
  };
  const INK = '#1a0c08', RED = '#7a1a14';
  const sets = [
    () => graffiti(96, 40, 0.5, 0.21, mir * 1.2, 1.35, 0.04, (g, w) => { drawText(g, 'PAY OR FALL', w / 2, 3, 1, RED, 'center'); g.fillStyle = RED; g.fillRect(w / 2 - 28, 15, 56, 2); for (let i = 0; i < 5; i++) g.fillRect(w / 2 - 6 + i, 22 + i, 13 - 2 * i, 1); }),
    () => graffiti(64, 40, 0.4, 0.25, mir * 1.3, 1.2, 0.03, (g, w) => { drawText(g, 'NO', w / 2, 1, 2, INK, 'center'); drawText(g, 'EXIT', w / 2, 27, 1, INK, 'center'); }),
    () => graffiti(64, 40, 0.34, 0.21, mir * 1.15, 1.25, -0.05, (g) => { g.fillStyle = INK; for (let q = 0; q < 7; q++) { const x0 = 4 + (q % 4) * 14, y0 = 6 + Math.floor(q / 4) * 16; for (let i = 0; i < (q < 6 ? 4 : 2); i++) g.fillRect(x0 + i * 3, y0, 1, 11); if (q < 6) for (let i = 0; i < 11; i++) g.fillRect(x0 + (i >> 1), y0 + 10 - i, 1, 1); } }),
    () => graffiti(64, 48, 0.38, 0.29, mir * 1.25, 1.3, 0.06, (g) => { g.fillStyle = RED; g.fillRect(12, 6, 24, 24); g.clearRect(14, 8, 20, 20); drawText(g, 'XX', 24, 11, 1, RED, 'center'); g.fillRect(16, 25, 16, 2); drawText(g, 'HELP', 32, 34, 1, RED, 'center'); }),
  ];
  sets[k % 4]();
  // 벽에 붙은 오래된 영수증
  const RF = 80 / 36;                                                           // 16px 글자가 들어가도록 캔버스를 2.2배 키웠다 (월드 크기는 그대로)
  const receipt = (x, y, rot, lines) => {
    const w = 80, h = Math.round((14 + lines.length * 9 + 16) * RF), ph = h / RF;
    const c = paperCanvas(w, h, (g) => { drawText(g, lines[0], w / 2, 6, 1, '#2a1c10', 'center'); g.fillStyle = '#3a2a18'; for (let i = 0; i < w - 12; i += 6) g.fillRect(6 + i, 26, 4, 2); lines.slice(1).forEach((l, i) => drawText(g, l, 4, 34 + i * 20, 1, '#2a1c10')); for (let i = 0; i < w; i += 8) g.clearRect(i, h - 4, 4, 4); });
    const m = mesh(new THREE.PlaneGeometry(w / RF / 380, ph / 380), mat({ map: canvasTexture(c) }), x, y, -HD + 0.003, scene);
    m.rotation.z = rot;
    const tape = mesh(new THREE.PlaneGeometry(0.035, 0.012), mat({ color: 0xb8a67a, transparent: true, opacity: 0.75, depthWrite: false }), x, y + ph / 760, -HD + 0.005, scene);
    tape.rotation.z = rot + 0.2;
  };
  const D = i => String(baseDebt(i));
  const rc = [['RECEIPT', 'DEBT ' + D(0), 'PAID 0', 'DUE ??', 'THANK', 'YOU'], ['RECEIPT', 'CHERRY 2', 'LEMON 3', 'TOTAL 5'], ['NO REFUND', 'DEBT ' + D(1), 'PAID 0'], ['OVERDUE', 'DEBT ' + D(2), 'DUE NOW'], ['PAST DUE', 'DEBT ' + D(4), 'GOOD LUCK']];
  receipt(-mir * 1.05, 1.55, 0.07, rc[k % 5]);
  receipt(mir * 1.62, 1.6, -0.08, rc[(k + 2) % 5], 36, 14 + rc[(k + 2) % 5].length * 9 + 16);
  receipt(-mir * 1.62, 1.1, 0.05, rc[(k + 3) % 5], 36, 14 + rc[(k + 3) % 5].length * 9 + 16);
}

// ── 천장 형광등 ────────────────────────────────────────────
function buildLight(scene) {
  const fixture = prop('fluorescent', 1.2, 'olive');
  fixture.position.set(0, ROOM.h - 0.35, -0.25);
  scene.add(fixture);
  const wireM = mat({ color: 0x151512 });
  mesh(B(0.01, 0.3, 0.01), wireM, -0.5, ROOM.h - 0.15, -0.25, scene);
  mesh(B(0.01, 0.3, 0.01), wireM, 0.5, ROOM.h - 0.15, -0.25, scene);
  // 발광 튜브 (형광등 모델과 별개로 깜빡임 제어)
  const tubeMat = mat({ basic: true, color: 0xdfe8cf });
  const tube = mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.05, 6), tubeMat, 0, ROOM.h - 0.37, -0.22, scene);
  tube.rotation.z = Math.PI / 2;
  const light = new THREE.PointLight(0xd8e4c4, 2.7, 7, 1.1);
  light.position.set(0, ROOM.h - 0.5, -0.2);
  scene.add(light);
  const amb = new THREE.HemisphereLight(0x6a7460, 0x201810, 0.45);
  scene.add(amb);
  return { light, tube, tubeMat, amb, base: 2.7 };
}

// ── ATM (왼쪽 벽, 코드로 생성) ──────────────────────────────
// 화면/버튼은 2레이어: 배경(팔레트·디더링, 밝기 제한) + 숫자·라벨 획(후처리 제외).
function buildATM(scene) {
  const g = new THREE.Group();
  g.position.set(-HW, 0, 0);                      // 왼쪽 벽 (앞면이 방 안쪽 +X 를 향함)
  g.rotation.y = Math.PI / 2;
  scene.add(g);
  const targets = [];
  const body = mat({ map: getTexture('metal_olive', [1, 2]), color: 0x8a8c78 });
  const dark = mat({ map: getTexture('metal_dark'), color: 0x3a3a34 });
  mesh(B(1.0, 1.5, 0.08), mat({ map: getTexture('metal_corrugated', [2, 3]), color: 0x6a6a60 }), 0, 1.0, 0.04, g); // 벽 프레임
  mesh(B(0.78, 1.2, 0.34), body, 0, 1.1, 0.17, g);
  mesh(B(0.82, 0.06, 0.42), dark, 0, 1.73, 0.2, g);    // 차양
  // 화면 108x88
  const scr = makeDisplay(108, 88, 0.5, 0.5 * 88 / 108);
  scr.group.position.set(0, 1.36, 0.352);
  scr.setAction('atm:screen');
  g.add(scr.group);
  targets.push(...scr.meshes);
  mesh(B(0.56, 0.47, 0.02), dark, 0, 1.36, 0.338, g);

  // 키패드 (+1 +5 +10 ALL) — 큰 버튼. 입금 가능하면 테두리가 주황빛으로 은은하게 숨 쉰다.
  const labels = ['+1', '+5', '+10', 'ALL'];
  const keys = [], kd = [];
  labels.forEach((lab, i) => {
    const k = mesh(B(0.22, 0.12, 0.03), dark, -0.125 + (i % 2) * 0.25, i < 2 ? 1.05 : 0.91, 0.355, g);
    const d = makeDisplay(44, 24, 0.22, 0.12);
    d.group.position.z = 0.0155;
    k.add(d.group);
    const action = 'atm:' + (i === 3 ? 'all' : lab.slice(1));
    k.userData.action = action; d.setAction(action);
    k.userData.baseZ = 0.355;
    targets.push(k, ...d.meshes); keys.push(k); kd.push({ d, lab });
  });
  let enabled = false, phase = 0, pressed = null, pressT = 0, t = 0, power = true, blinkT = 0;
  function drawKeys() {
    kd.forEach(({ d, lab }, i) => {
      d.clear(i === 3 ? '#2e120e' : '#1a1712');
      frameRect(d.bg.ctx, 0, 0, 44, 24, 2, enabled ? (phase ? '#b5651f' : '#8a4c1a') : '#2e281e');   // 주황 테두리 (밝기 제한 안에서 숨 쉼)
      if (enabled) frameRect(d.bg.ctx, 2, 2, 40, 20, 1, phase ? '#5a3010' : '#3a2010');
      drawText(d.fg.ctx, lab, 22, 6, 1, enabled ? LABEL : '#5e5646', 'center');
      d.flush();
    });
  }
  drawKeys();

  // 카드/지폐 투입구
  mesh(B(0.34, 0.025, 0.02), mat({ color: 0x050505 }), 0, 0.78, 0.35, g);
  mesh(B(0.26, 0.08, 0.03), dark, 0, 0.67, 0.35, g);
  const glow = new THREE.PointLight(0xffb070, 0.3, 1.6, 1.5);
  glow.position.set(0, 1.35, 0.6);
  g.add(glow);

  // 티켓 출력: 아래 슬롯에서 한 장씩 "틱" 하고 밀려 나온다 (일정 간격) → 모두 나오면 하나씩 떠나간다(화면 쪽에서 왼쪽 위 숫자로 날려 보냄)
  const tkTex = canvasTexture(getTicketStill()); onTicketChange(() => { tkTex.needsUpdate = true; });
  const tkMat = screenMat(tkTex, { cut: true });
  const prints = []; let printCb = null, printT = 0, printN = 0, flyBase = 0;
  return {
    group: g, targets, keys,
    /** n 장 출력. cb.onTick(i) 장마다 / cb.onFly(i, worldPos) 떠나보낼 때 */
    printTickets(n, cb) {
      this.clearPrints(); printCb = cb; printT = 0; printN = n; flyBase = (n - 1) * 0.55 + 0.3 + 0.45;
      for (let i = 0; i < n; i++) {
        const geo = new THREE.PlaneGeometry(0.2, 0.2 * TICKET_H / TICKET_W); geo.translate(0, -0.2 * TICKET_H / TICKET_W / 2, 0);   // 윗변이 슬롯
        const m = new THREE.Mesh(geo, tkMat); m.position.set((i - (n - 1) / 2) * 0.05, 0.715 - i * 0.004, 0.378 + i * 0.002); m.rotation.z = (i - (n - 1) / 2) * 0.05; m.userData.bx = m.position.x; m.scale.y = 0.001; m.visible = false; g.add(m);
        prints.push({ m, started: false, flown: false });
      }
    },
    clearPrints() { prints.forEach(p => g.remove(p.m)); prints.length = 0; printCb = null; },
    draw(remain, deposited, debt, roundsLeft) {
      const { bg, fg } = scr;
      scr.clear(LED_BG);
      frameRect(bg.ctx, 0, 0, 108, 88, 2, '#3a2410');
      drawText(fg.ctx, 'DEBT ¢', 6, 6, 1, '#a8763c');
      drawSegTextLayers(bg.ctx, fg.ctx, padNum(remain, 5), 14, 22, 14, 22, 3, 3);   // 5자리 × 14 + 간격 → 82px
      drawText(fg.ctx, `${deposited}/${debt}`, 6, 50, 1, LED_ON);
      drawText(fg.ctx, 'ROUNDS', 6, 68, 1, '#a8763c');
      drawText(fg.ctx, String(roundsLeft), 6 + textWidth('ROUNDS ', 1) + 2, 68, 1, LED_ON);
      scr.flush();
    },
    setEnabled(v) { if (v !== enabled) { enabled = v; drawKeys(); } },
    /** 전원: 꺼지면 글자 획(발광 레이어)을 숨긴다 — 화면이 꺼진 것처럼 */
    setPower(on) { power = on; scr.meshes[1].visible = on; kd.forEach(({ d }) => { d.meshes[1].visible = on; }); },
    /** 빚 숫자 깜빡임 (오프닝에서 첫 빚 표시) */
    blink(sec) { blinkT = sec; },
    press(action) { pressed = keys.find(k => k.userData.action === action); pressT = 0.15; },
    update(dt) {
      t += dt;
      if (prints.length) {
        printT += dt;
        prints.forEach((p, i) => {
          const k = printT - i * 0.55;
          if (k >= 0 && !p.started) { p.started = true; p.m.visible = true; printCb && printCb.onTick && printCb.onTick(i); }
          if (p.started && !p.flown) { p.m.scale.y = Math.max(0.001, Math.min(1, k / 0.28)); p.m.position.y = 0.715 - i * 0.004 - Math.max(0, k - 0.28) * 0.01; }
          if (!p.flown && printT >= flyBase + i * 0.16) { p.flown = true; const w = p.m.getWorldPosition(new THREE.Vector3()); w.y -= 0.03; p.m.visible = false; printCb && printCb.onFly && printCb.onFly(i, w); }
        });
        if (prints.every(p => p.flown)) this.clearPrints();
      }
      const ph = enabled ? Math.floor(t * 1.5) % 2 : 0;
      if (ph !== phase) { phase = ph; drawKeys(); }
      if (blinkT > 0) { blinkT -= dt; scr.meshes[1].visible = power && (blinkT <= 0 || Math.floor(t * 4) % 2 === 0); }
      for (const k of keys) k.position.z = k === pressed && pressT > 0 ? k.userData.baseZ - 0.015 : k.userData.baseZ;
      if (pressT > 0) pressT -= dt;
    },
  };
}

// ── 선반 상점 (오른쪽 벽, 코드로 생성) ──────────────────────
// 가격표/포스트잇/CLOSED 는 일반 파이프라인(팔레트·디더링) + 밝기 제한. 숫자·짧은 영어만.
function buildShelf(scene) {
  const g = new THREE.Group();
  g.position.set(HW - 0.2, 0, 0);                 // 오른쪽 벽 (앞면이 방 안쪽 -X 를 향함)
  g.scale.setScalar(0.95);
  g.rotation.y = -Math.PI / 2;
  scene.add(g);
  const targets = [];
  const steel = mat({ map: getTexture('metal_peeling'), color: 0x8a8678 });
  const board = mat({ map: getTexture('metal_rust', [3, 1]), color: 0x8a7a68 });
  for (const [x, z] of [[-0.72, 0.18], [0.72, 0.18], [-0.72, -0.18], [0.72, -0.18]]) mesh(B(0.04, 1.9, 0.04), steel, x, 0.95, z, g);
  for (const y of [0.25, 0.7, 1.12, 1.55, 1.88]) mesh(B(1.5, 0.025, 0.4), board, 0, y, 0, g);

  // 아래 칸: 잡동사니
  const b1 = prop('box02', 0.5, 'cardboard'); b1.position.set(-0.3, 0.262, 0); b1.scale.setScalar(0.75); g.add(b1);
  const can = prop('beercan', 0.14, 'rust'); can.position.set(0.35, 0.7125, 0.05); g.add(can);

  // 평면 하나짜리 화면 (배경 레이어만) — 팔레트·디더링 + 밝기 제한
  const flat = (w, h, pw, ph, x, y, z, rot = 0) => {
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d'); ctx.imageSmoothingEnabled = false;
    const tex = canvasTexture(canvas);
    const m = mesh(new THREE.PlaneGeometry(pw, ph), mat({ basic: true, map: tex, flag: FLAG_CAP }), x, y, z, g);
    m.rotation.z = rot;
    // 글자·코인 아이콘은 별도 레이어(팔레트·디더링 제외, 쨍하게)
    const fc = document.createElement('canvas'); fc.width = w; fc.height = h;
    const fctx = fc.getContext('2d'); fctx.imageSmoothingEnabled = false;
    const ftex = canvasTexture(fc);
    const fm = mesh(new THREE.PlaneGeometry(pw, ph), screenMat(ftex, { cut: true, snapOff: true }), 0, 0, 0.003, m);
    return { mesh: m, canvas, ctx, tex, w, h, fg: fctx, ftex, fmesh: fm };
  };

  // 진열 부적 4개: 아이콘(일반 조명 받는 평면) + 가격표
  const items = [];
  for (let i = 0; i < 4; i++) {
    const ix = -0.45 + i * 0.3;
    const c = document.createElement('canvas'); c.width = c.height = ICON_SIZE;
    const tex = canvasTexture(c);
    const icon = mesh(new THREE.PlaneGeometry(0.2, 0.2), mat({ map: tex, alphaTest: 0.5 }), ix, 1.25, 0.02, g);
    const tag = flat(64, 24, 0.27, 0.27 * 24 / 64, ix, 1.03, 0.208);
    const stand = mesh(B(0.2, 0.01, 0.16), mat({ color: 0x2a2620 }), ix, 1.14, 0.02, g);
    icon.userData.action = tag.mesh.userData.action = stand.userData.action = 'shop:' + i;
    targets.push(icon, tag.mesh);
    items.push({ icon, tex, c, tag, baseY: 1.25, poorT: 0, redraw: null });
  }

  // 포스트잇 (기둥에 붙은 낙서)
  const refreshNote = flat(60, 40, 0.24, 0.16, 0.58, 1.46, 0.205, -0.05);
  refreshNote.mesh.userData.action = 'shop:refresh';
  targets.push(refreshNote.mesh);
  const doodle = flat(40, 40, 0.16, 0.16, 0.68, 0.98, 0.205, 0.12);
  {
    const { ctx, tex } = doodle;
    ctx.fillStyle = '#9a8a3c'; ctx.fillRect(0, 0, 40, 40);
    frameRect(ctx, 8, 6, 24, 24, 2, '#2a1c06');
    ctx.fillStyle = '#2a1c06';
    for (let k = 0; k < 5; k++) { ctx.fillRect(12 + k, 12 + k, 2, 2); ctx.fillRect(24 - k, 12 + k, 2, 2); } // X 눈
    ctx.fillRect(14, 24, 12, 2); ctx.fillRect(18, 32, 4, 4);
    tex.needsUpdate = true;
  }
  const writeNote = (n, lines, bg = '#9a8a3c') => {
    n.ctx.fillStyle = bg; n.ctx.fillRect(0, 0, n.w, n.h); n.tex.needsUpdate = true;
    const total = lines.length * 12 + (lines.length - 1) * 4;
    n.fg.clearRect(0, 0, n.w, n.h);
    lines.forEach((l, i) => drawText(n.fg, l, n.w / 2, Math.round((n.h - total) / 2) + i * 16, 1, '#1d150f', 'center'));
    n.ftex.needsUpdate = true;
  };

  // 닫힘 표시 (상점 단계가 아닐 때)
  const closed = flat(112, 28, 0.5, 0.125, 0, 1.38, 0.23, 0.04);
  closed.ctx.fillStyle = '#1a0a08'; closed.ctx.fillRect(0, 0, 112, 28);
  frameRect(closed.ctx, 0, 0, 112, 28, 2, '#6e2018');
  drawText(closed.ctx, 'CLOSED', 56, 2, 2, '#cc2a1d', 'center');
  closed.tex.needsUpdate = true;

  let t = 0;
  return {
    group: g, targets, items,
    /** 티켓이 모자라 못 사는 부적: 그 칸의 가격이 잠깐 빨갛게 깜빡 */
    flashPoor(i) { const it = items[i]; if (it) { it.poorT = 0.6; it.redraw = () => this.render(this._st, this._g); } },
    render(state, game) {
      this._st = state; this._g = game;
      const settle = state.phase === 'settle';
      const open = (state.phase === 'shop' || settle) && state.shop;     // 정산 중에도 선반 이용 가능
      closed.mesh.visible = !open;
      items.forEach((it, i) => {
        const s = open ? state.shop.stock[i] : null;
        const x = it.c.getContext('2d');
        x.clearRect(0, 0, ICON_SIZE, ICON_SIZE);
        if (s && !s.sold) x.drawImage(getCharmIcon(s.id), 0, 0);
        it.tex.needsUpdate = true;
        it.icon.visible = !!(s && !s.sold);
        it.tag.mesh.visible = !!s;
        if (s) {
          const t2 = it.tag;
          t2.ctx.fillStyle = '#241a10'; t2.ctx.fillRect(0, 0, 64, 24);
          frameRect(t2.ctx, 0, 0, 64, 24, 1, '#4a3820');
          t2.fg.clearRect(0, 0, 64, 24);
          const afford = state.tickets >= s.price;
          const flash = !s.sold && !afford && it.poorT > 0 && Math.floor(it.poorT * 10) % 2 === 0;    // 티켓이 모자란 부적을 탭하면 가격이 빨갛게 깜빡임
          drawText(t2.fg, s.sold ? 'SOLD' : `${s.price}¤`, 32, 6, 1, s.sold ? '#e02a1c' : flash ? '#ff2a1a' : afford ? '#e8d8b0' : '#c04830', 'center');   // 숫자 + 티켓 아이콘 (팔레트 제외)
          t2.ftex.needsUpdate = true;
          t2.tex.needsUpdate = true;
        }
      });
      const ri = game.refreshInfo();
      const rl = ri.kind === 'pay' ? ['ROLL', `${ri.cost}¤`] : ri.kind === 'key' ? ['FREE', `x${ri.left}`] : ['ROLL', 'FREE'];     // 기한 첫 1회 무료 → "FREE"
      if (open) writeNote(refreshNote, rl, ri.kind === 'pay' && state.tickets < ri.cost ? '#a04a30' : '#9a8a3c');
      else writeNote(refreshNote, ri.kind === 'pay' ? ['ROLL', '--'] : rl, '#7a6c30');
    },
    update(dt) {
      t += dt;
      items.forEach((it, i) => { it.icon.position.y = it.baseY + Math.sin(t * 2 + i) * 0.004; if (it.poorT > 0) { it.poorT -= dt; it.redraw && it.redraw(); } });
    },
  };
}

// ── 슬롯머신 앞 작은 탁자: 잡동사니 · LED 카운터 · 전화기 ─────────
function buildTable(scene) {
  const g = new THREE.Group();
  g.position.set(0, 0, HD - 0.42);                // 뒤쪽 벽 앞 (앞면이 방 안쪽 -Z 를 향함)
  g.rotation.y = Math.PI;
  scene.add(g);
  const targets = [];
  const table = prop('table', 0.72, 'wood', { axis: 'y' });
  table.scale.set(0.8, 1, 0.55);
  g.add(table);
  const top = 0.72;
  // 꽁초 가득한 재떨이
  const ash = prop('ashtray', 0.17, 'ash'); ash.position.set(-0.33, top, -0.13); g.add(ash);
  for (let i = 0; i < 7; i++) {
    const c = prop('cigarette', 0.07, 'cig');
    c.position.set(-0.33 + Math.cos(i * 2.4) * 0.04, top + 0.02, -0.13 + Math.sin(i * 2.4) * 0.04);
    c.rotation.set(Math.PI / 2 - 0.3, i * 1.3, 0.2);
    g.add(c);
  }
  // 주황 약통
  const pill = prop('pillbottle', 0.12, m => (/cap|lid/i.test(m.name) ? 'pillCap' : 'pill'), { axis: 'y' });
  pill.position.set(-0.2, top, 0.1); g.add(pill);
  const pill2 = prop('pillbottle', 0.12, 'pill', { axis: 'y' });
  pill2.position.set(-0.24, top + 0.035, -0.02); pill2.rotation.z = Math.PI / 2; pill2.rotation.y = 0.6; g.add(pill2);
  // 금 간 커피잔
  const mug = prop('coffeemug', 0.13, 'ceramic'); mug.position.set(-0.37, top, 0.12); mug.rotation.y = 2.2; g.add(mug);
  const crack = mesh(B(0.002, 0.07, 0.004), mat({ color: 0x1a1410 }), -0.37 + 0.04, top + 0.05, 0.12 + 0.03, g); crack.rotation.set(0, 0.6, 0.3);
  // 구겨진 신문 (탭 → 규칙)
  const paper = prop('newspaper', 0.34, 'paper'); paper.position.set(-0.04, top + 0.003, 0.06); paper.rotation.y = 0.3;
  g.add(paper);
  const paperHit = mesh(B(0.3, 0.05, 0.22), mat({ basic: true, transparent: true }), -0.04, top + 0.02, 0.06, g);
  paperHit.material.opacity = 0; paperHit.material.depthWrite = false;
  paperHit.userData.action = 'rules';
  targets.push(paperHit);
  // 주황 LED 카운터  "DUE 0/3"  (80x22, 7세그 두께 3px). 켜진 획만 후처리 제외. 얼굴이 위를 향해 기울어 아래로 내려다볼 때 잘 보인다.
  const ledBox = mesh(B(0.34, 0.1, 0.08), mat({ map: getTexture('metal_dark'), color: 0x2a2a28 }), -0.12, top + 0.05, -0.2, g);
  ledBox.rotation.set(-0.55, 0, 0);
  const d = makeDisplay(80, 22, 0.3, 0.3 * 22 / 80, { lift: 0.004 });
  d.group.position.z = 0.044;
  ledBox.add(d.group);
  return {
    group: g, targets, top,
    setPower(on) { d.meshes[1].visible = on; },
    /** 정산 단계: "TIME 29" 30초 카운트다운 */
    setCountdown(sec) {
      d.clear(LED_BG);
      drawText(d.fg.ctx, 'TIME', 3, 5, 1, LABEL);
      drawSegTextLayers(d.bg.ctx, d.fg.ctx, String(Math.max(0, Math.min(99, sec))).padStart(2, '0'), 52, 2, 10, 18, 3, 3);
      d.flush();
    },
    setCounter(done, total) {
      d.clear(LED_BG);
      drawText(d.fg.ctx, 'DUE', 3, 5, 1, LABEL);
      drawSegTextLayers(d.bg.ctx, d.fg.ctx, `${done}`, 42, 2, 10, 18, 3, 3);
      drawText(d.fg.ctx, '/', 54, 5, 1, LED_ON);
      drawSegTextLayers(d.bg.ctx, d.fg.ctx, `${total}`, 68, 2, 10, 18, 3, 3);
      d.flush();
    },
  };
}

// ── 다이얼 전화기 (탁자 위) ────────────────────────────────
function buildPhone(scene, tableGroup, top) {
  const phone = prop('phone', 0.32, 'blackMetal');
  const baseY = top + 0.004;
  phone.position.set(0.27, baseY, 0.04);
  tableGroup.add(phone);
  // 꼬불 전화선이 탁자 뒤로 늘어짐
  const cordM = mat({ color: 0x141412 });
  const cord = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 4), cordM, 0.42, top - 0.2, 0.05, tableGroup);
  cord.rotation.z = 0.05;
  // 탭 영역 (모델과 무관하게 넉넉히)
  const hit = mesh(B(0.34, 0.2, 0.3), mat({ basic: true, transparent: true }), 0.27, top + 0.09, 0.04, tableGroup);   // 실제 전화기 크기에 가깝게
  hit.material.opacity = 0; hit.material.depthWrite = false;
  hit.userData.action = 'phone';
  const bulbLight = new THREE.PointLight(0xffc890, 1.7, 2.6, 1.3);      // 탁자를 비추는 약한 따뜻한 빛
  bulbLight.position.set(0, 1.55, HD - 0.95);
  scene.add(bulbLight);
  let ring = 0, t = 0;
  return {
    group: tableGroup, targets: [hit], prop: phone, bulbLight,
    setRinging(on) { ring = on ? 1 : 0; },
    update(dt) {
      t += dt;
      if (ring) {
        const burst = (t % 2.2) < 1.2; // 따르르릉 — 쉼
        phone.rotation.z = burst ? Math.sin(t * 70) * 0.04 : 0;
        phone.position.y = baseY + (burst ? Math.abs(Math.sin(t * 70)) * 0.008 : 0);
      } else { phone.rotation.z = 0; phone.position.y = baseY; }
    },
  };
}

// ── 천장 해치 (오프닝: 떨어져 들어온 구멍. 처음엔 열려 있다가 덜컥 닫힌다) ──
function buildCeilingHatch(scene) {
  const S = 0.7, cx = 0, cz = 0, y = ROOM.h;
  const g = new THREE.Group();
  scene.add(g);
  const frameM = mat({ map: getTexture('metal_rust'), color: 0x6a5040 });
  const plate = mat({ map: getTexture('floor_plate'), color: 0x7a7064 });
  // 구멍(열렸을 때 보이는 암흑)
  const hole = mesh(new THREE.PlaneGeometry(S, S), mat({ basic: true, color: 0x000000 }), cx, y - 0.002, cz, g);
  hole.rotation.x = Math.PI / 2;
  // 테두리
  mesh(B(S + 0.08, 0.03, 0.04), frameM, cx, y - 0.015, cz - S / 2 - 0.02, g);
  mesh(B(S + 0.08, 0.03, 0.04), frameM, cx, y - 0.015, cz + S / 2 + 0.02, g);
  mesh(B(0.04, 0.03, S), frameM, cx - S / 2 - 0.02, y - 0.015, cz, g);
  mesh(B(0.04, 0.03, S), frameM, cx + S / 2 + 0.02, y - 0.015, cz, g);
  // 문짝: 왼쪽 경첩, 열리면 아래로 늘어진다
  const hinge = new THREE.Group();
  hinge.position.set(cx - S / 2, y - 0.012, cz);
  g.add(hinge);
  mesh(B(S - 0.01, 0.02, S - 0.01), plate, S / 2, 0, 0, hinge);
  mesh(B(0.04, 0.03, 0.14), frameM, S - 0.08, -0.02, 0, hinge);      // 손잡이
  let open = 0;
  const apply = () => { hinge.rotation.z = -1.62 * open; hole.visible = open > 0.01; };
  apply();
  return { group: g, setOpen(v) { open = v; apply(); }, get open() { return open; } };
}

// ── 추락 수직갱 (오프닝 2번: 방에서 멀리 떨어진 곳의 콘크리트 통로) ──
export const SHAFT_X = 30;
function buildShaft(scene) {
  const g = new THREE.Group();
  g.position.set(SHAFT_X, 0, 0);
  g.visible = false;
  scene.add(g);
  const H = 80, W = 1.1;
  const wall = mat({ basic: true, map: getTexture('wall_concrete', [1, 40]), color: 0x8a8a7c });
  const wall2 = mat({ basic: true, map: getTexture('wall_grime', [1, 40]), color: 0x7a7a6c });
  const P = () => new THREE.PlaneGeometry(W, H, 1, 40);
  const a = mesh(P(), wall, 0, H / 2, -W / 2, g);
  const b = mesh(P(), wall2, 0, H / 2, W / 2, g); b.rotation.y = Math.PI;
  const c = mesh(P(), wall2, -W / 2, H / 2, 0, g); c.rotation.y = Math.PI / 2;
  const d = mesh(P(), wall, W / 2, H / 2, 0, g); d.rotation.y = -Math.PI / 2;
  // 철근·배관 몇 개 (속도감)
  const rebar = mat({ basic: true, color: 0x3a2a20 });
  for (let i = 0; i < 26; i++) { const r = mesh(B(0.04, 0.04, W), rebar, (i % 2 ? 1 : -1) * (W / 2 - 0.03), 4 + i * 2.9, 0, g); r.rotation.y = (i % 3) * 0.6; }
  return { group: g, height: H };
}

// ── 바닥 · 트랩도어 · 수직 갱도 · 용암 ─────────────────────────
//  바닥은 두께 SLAB 의 콘크리트 판 4조각으로, 의자 밑(방 한가운데)에 HOLE 크기의 진짜 사각 구멍이 뚫려 있다.
//  구멍에는 해치 문짝 2개가 끼워져 있고(윗면 = 바닥 면), 그 아래로 깊이 약 30 의 수직 갱도, 맨 밑에 용암.
//  용암·불빛·불티는 전부 월드 좌표에 고정된 오브젝트다 (카메라를 따라다니지 않는다).
export const HOLE = 1.0;                 // 구멍 한 변
export const SLAB = 0.3;                 // 바닥 두께
const SHAFT_HW = 0.6;                    // 갱도 반폭 (구멍보다 살짝 넓어서, 열린 문짝이 바닥판 밑에 매달린다)
export const LAVA_Y = -30;               // 용암 표면 높이 (월드 고정)

function pixCanvas(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
  const img = x.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let i = 0; i < w; i++) { const [r, g, b, a = 255] = fn(i, y); const k = (y * w + i) * 4; img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = a; }
  x.putImageData(img, 0, 0);
  return [c, x];
}
const rnd = (a, b) => a + Math.random() * (b - a);
function wrapTex(c, rx = 1, ry = 1) { const t = canvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); return t; }
/** 굵은 값 노이즈 (cell 픽셀 격자, 부드럽게 보간) */
function valueNoise(w, h, cell) {
  const gw = Math.ceil(w / cell) + 1, gh = Math.ceil(h / cell) + 1, g = [];
  for (let i = 0; i < gw * gh; i++) g.push(Math.random());
  const at = (x, y) => g[(y % gh) * gw + (x % gw)];
  return (x, y) => {
    const fx = x / cell, fy = y / cell, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx, b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
    return a + (b - a) * sy;
  };
}

/** 구멍 단면: 위쪽 녹슨 철 앵글 테두리 + 아래 콘크리트 (32x16, 위가 바닥 면) */
function rimTexture() {
  const [c, x] = pixCanvas(32, 16, (i, y) => {
    if (y < 4) { const n = rnd(-26, 26); return [112 + n, 58 + n * 0.6, 30 + n * 0.3]; }
    const n = rnd(-16, 16); return [78 + n, 80 + n, 70 + n];
  });
  x.fillStyle = '#2a140a'; x.fillRect(0, 4, 32, 1);
  x.fillStyle = '#c87a3a'; for (let i = 3; i < 32; i += 8) x.fillRect(i, 1, 1, 1);           // 리벳
  x.fillStyle = 'rgba(70,30,12,.55)'; for (let i = 0; i < 6; i++) x.fillRect(Math.floor(rnd(0, 32)), 5, 1, Math.floor(rnd(3, 10)));   // 녹물
  return wrapTex(c);
}

/** 갱도 벽: 녹슨 철판 + 콘크리트, 리벳, 녹물, 경고 줄무늬 한 줄 (64x256 = 폭 1.2 x 높이 4) */
function shaftTexture() {
  const nz = valueNoise(64, 256, 16);
  const [c, x] = pixCanvas(64, 256, (i, y) => { const n = rnd(-14, 14) + (nz(i, y) - 0.5) * 30; return [74 + n, 76 + n, 66 + n * 0.9]; });
  // 철판 패널
  const plates = [[0, 8, 30, 70], [34, 30, 30, 56], [4, 150, 40, 60], [44, 176, 20, 80], [0, 220, 26, 36], [28, 96, 36, 20]];
  for (const [px, py, pw, ph] of plates) {
    for (let y = py; y < py + ph; y++) for (let i = px; i < px + pw; i++) {
      const n = rnd(-22, 22) + (nz(i + 7, y + 3) - 0.5) * 50;
      x.fillStyle = `rgb(${110 + n | 0},${58 + n * 0.55 | 0},${32 + n * 0.3 | 0})`; x.fillRect(i, y % 256, 1, 1);
    }
    x.fillStyle = '#22120a'; x.fillRect(px, py, pw, 1); x.fillRect(px, py + ph - 1, pw, 1); x.fillRect(px, py, 1, ph); x.fillRect(px + pw - 1, py, 1, ph);
    x.fillStyle = '#d08848'; for (let i = px + 3; i < px + pw - 2; i += 6) { x.fillRect(i, py + 2, 1, 1); x.fillRect(i, py + ph - 3, 1, 1); }
  }
  // 녹물 줄기
  for (let k = 0; k < 22; k++) { x.fillStyle = `rgba(60,26,10,${rnd(0.2, 0.5)})`; x.fillRect(Math.floor(rnd(0, 64)), Math.floor(rnd(0, 256)), 1, Math.floor(rnd(8, 40))); }
  // 경고 줄무늬 (노랑/검정 사선)
  for (let y = 118; y < 134; y++) for (let i = 0; i < 64; i++) { x.fillStyle = (((i + y) >> 3) & 1) ? '#c89a1c' : '#16120c'; x.fillRect(i, y, 1, 1); }
  x.fillStyle = '#22120a'; x.fillRect(0, 117, 64, 1); x.fillRect(0, 134, 64, 1);
  return wrapTex(c);
}

/** 용암: 주황·빨강·노랑 픽셀 노이즈 (흐르는 바탕) + 검붉은 굳은 껍질 (반대로 흐름) */
function lavaTextures() {
  const n1 = valueNoise(32, 32, 8), n2 = valueNoise(32, 32, 4);
  const [a] = pixCanvas(32, 32, (i, y) => {
    const v = n1(i, y) * 0.65 + n2(i, y) * 0.35 + rnd(-0.08, 0.08);
    return v > 0.68 ? [255, 214, 70] : v > 0.5 ? [255, 138, 30] : v > 0.34 ? [214, 60, 20] : [130, 26, 12];
  });
  const n3 = valueNoise(32, 32, 8);
  const [b] = pixCanvas(32, 32, (i, y) => { const v = n3(i, y) + rnd(-0.05, 0.05); return v < 0.3 ? [40, 10, 6, 255] : v < 0.36 ? [90, 20, 8, 255] : [0, 0, 0, 0]; });
  return [wrapTex(a, 2, 2), wrapTex(b, 1.5, 1.5)];
}

// 바닥: 구멍 둘레 4조각 (윗면 UV 는 월드 좌표 기준이라 원래 한 장짜리 바닥과 같은 무늬)
function buildFloor(scene, floorMat) {
  const H = HOLE / 2;
  const rim = mat({ map: rimTexture(), color: 0xb0a898 });
  const under = mat({ map: getTexture('wall_concrete'), color: 0x6a6a60 });
  const slab = (x0, x1, z0, z1) => {
    const geo = new THREE.BoxGeometry(x1 - x0, SLAB, z1 - z0);
    geo.translate((x0 + x1) / 2, -SLAB / 2, (z0 + z1) / 2);
    const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (n.getY(i) > 0.5) uv.setXY(i, (x + HW) / ROOM.w, 1 - (z + HD) / ROOM.d);
      else if (n.getY(i) < -0.5) uv.setXY(i, x, z);
      else uv.setXY(i, (Math.abs(n.getX(i)) > 0.5 ? z : x) * 2, (y + SLAB) / SLAB);
    }
    return mesh(geo, [rim, rim, floorMat, under, rim, rim], 0, 0, 0, scene);
  };
  slab(-HW, HW, -HD, -H); slab(-HW, HW, H, HD);          // 앞·뒤 (전체 폭)
  slab(-HW, -H, -H, H); slab(H, HW, -H, H);              // 좌·우 (구멍 옆)
  // 구멍 둘레 녹슨 철 테두리 (바닥 면과 같은 높이)
  const frameM = mat({ map: getTexture('metal_rust'), color: 0xd09a70, polygonOffset: true });
  const strip = (w, d, x, z) => { const m = mesh(new THREE.PlaneGeometry(w, d), frameM, x, 0.001, z, scene); m.rotation.x = -Math.PI / 2; };
  strip(HOLE + 0.12, 0.06, 0, -H - 0.03); strip(HOLE + 0.12, 0.06, 0, H + 0.03);
  strip(0.06, HOLE, -H - 0.03, 0); strip(0.06, HOLE, H + 0.03, 0);
}

// ── 트랩도어: 구멍에 끼워진 문짝 2개. 경첩은 구멍 좌우 가장자리, 아래로 90도 넘게 젖혀진 뒤 매달려 흔들리다 멈춘다 ──
const HINGE_IN = 0.06, LEAF_T = 0.03, OPEN_REST = Math.PI / 2, OPEN_STOP = 1.67;   // 열림: 수직(90°)에서 쉬고, 최대 약 96°에서 바닥판 단면에 부딪힌다
function buildTrapdoor(scene) {
  const g = new THREE.Group();
  scene.add(g);
  const H = HOLE / 2, L = H - HINGE_IN;
  const top = mat({ map: getTexture('floor_plate', [1, 1]), color: 0xffffff });
  const bottom = mat({ map: getTexture('metal_dark'), color: 0x5a5650 });
  const edge = mat({ map: getTexture('metal_rust'), color: 0x6a5040 });
  const frameM = mat({ map: getTexture('metal_rust'), color: 0x7a5a44 });
  const dark = mat({ color: 0x14120e, polygonOffset: true });
  const leaves = [];
  for (const side of [-1, 1]) {
    // 경첩 쪽 철 프레임 (구멍 안쪽 HINGE_IN 폭, 윗면 = 바닥 면)
    mesh(B(HINGE_IN, 0.05, HOLE), frameM, side * (H - HINGE_IN / 2), -0.025, 0, g);
    const knuckle = mesh(new THREE.CylinderGeometry(0.016, 0.016, HOLE - 0.1, 6), edge, side * L, -0.012, 0, g); knuckle.rotation.x = Math.PI / 2;
    const hinge = new THREE.Group();
    hinge.position.set(side * L, 0, 0);
    g.add(hinge);
    mesh(B(L, LEAF_T, HOLE - 0.006), [edge, edge, top, bottom, edge, edge], -side * L / 2, -LEAF_T / 2, 0, hinge);
    const seam = mesh(new THREE.PlaneGeometry(0.012, HOLE - 0.006), dark, -side * (L - 0.006), 0.001, 0, hinge); seam.rotation.x = -Math.PI / 2;   // 두 문짝이 맞닿는 틈
    const grip = mesh(new THREE.PlaneGeometry(0.1, 0.035), dark, -side * (L - 0.07), 0.001, 0, hinge); grip.rotation.x = -Math.PI / 2;   // 손잡이 홈
    for (const z of [-0.36, 0.36]) mesh(B(0.12, 0.006, 0.03), edge, -side * 0.06, 0.001, z, hinge);       // 경첩 날개판
    leaves.push({ hinge, side });
  }
  let a = 0, w = 0, target = 0;
  const apply = () => { for (const l of leaves) l.hinge.rotation.z = l.side * a; };
  return {
    group: g,
    /** v: 0 닫힘 … 1 완전히 열림(매달림). instant 면 즉시 */
    setOpen(v, instant = false) { target = v * OPEN_REST; if (instant) { a = target; w = 0; apply(); } },
    get openAmount() { return a / OPEN_REST; },
    update(dt) {
      const steps = Math.ceil(dt / 0.008), h = dt / steps;
      for (let i = 0; i < steps; i++) {
        if (target > a + 1e-4 || a > 1e-4) {
          const K = target > 0.5 ? 70 : 120, C = target > 0.5 ? 2.4 : 22;         // 열릴 땐 중력처럼 덜컥 젖혀지고(감쇠 약), 닫힐 땐 그냥 닫힌다
          w += (K * (target - a) - C * w) * h;
          a += w * h;
          if (a > OPEN_STOP) { a = OPEN_STOP; w = -w * 0.45; }                    // 바닥판 단면에 부딪혀 튕긴다
          if (a < 0) { a = 0; w = 0; }
        }
      }
      apply();
    },
  };
}

// ── 수직 갱도 + 용암 + 불티 + 함께 떨어지는 의자 ──────────────
function buildPit(scene) {
  const g = new THREE.Group();
  scene.add(g);
  const top = -SLAB, bot = LAVA_Y - 0.6, Hh = top - bot, W = SHAFT_HW * 2;
  const wallTex = shaftTexture(); wallTex.repeat.set(1, Hh / 4);
  const wallM = mat({ map: wallTex, color: 0xb4ae9e, emissive: 0x6a665c, emissiveMap: wallTex });   // 아주 약한 자체 밝기 (빛이 없어도 벽이 지나가는 게 보이게)
  const P = () => new THREE.PlaneGeometry(W, Hh, 1, Math.round(Hh));
  const cy = (top + bot) / 2;
  const w0 = mesh(P(), wallM, 0, cy, -SHAFT_HW, g);
  const w1 = mesh(P(), wallM, 0, cy, SHAFT_HW, g); w1.rotation.y = Math.PI;
  const w2 = mesh(P(), wallM, -SHAFT_HW, cy, 0, g); w2.rotation.y = Math.PI / 2;
  const w3 = mesh(P(), wallM, SHAFT_HW, cy, 0, g); w3.rotation.y = -Math.PI / 2;
  w1.material = w2.material = w3.material = wallM;
  // 배관: 모서리 세로 배관 2줄 + 군데군데 가로 배관·철골 띠 (떨어질 때 위로 휙휙 지나간다)
  const pipe = mat({ map: getTexture('metal_rust'), color: 0x8a6a50 });
  const steel = mat({ map: getTexture('metal_dark'), color: 0x6a645a });
  for (const [x, z, r] of [[-SHAFT_HW + 0.07, -SHAFT_HW + 0.07, 0.04], [SHAFT_HW - 0.06, SHAFT_HW - 0.08, 0.03]]) mesh(new THREE.CylinderGeometry(r, r, Hh, 6), pipe, x, cy, z, g);
  for (let i = 0, y = -1.6; y > LAVA_Y + 1.5; i++, y -= 2.3 + (i % 3) * 0.4) {
    const k = i % 4, ry = k * Math.PI / 2;
    const holder = new THREE.Group(); holder.position.y = y; holder.rotation.y = ry; g.add(holder);
    if (i % 2 === 0) { const p = mesh(new THREE.CylinderGeometry(0.03, 0.03, W, 6), pipe, 0, 0, -SHAFT_HW + 0.05, holder); p.rotation.z = Math.PI / 2; }
    else mesh(B(W, 0.07, 0.05), steel, 0, 0, -SHAFT_HW + 0.025, holder);
    if (i % 3 === 1) mesh(B(0.08, 0.16, 0.12), steel, (i % 2 ? 0.3 : -0.3), -0.05, -SHAFT_HW + 0.06, holder);     // 배관 받침
  }
  // 용암 (자체 발광 · 조명/안개 무시 · 월드 고정)
  const [lt, ct] = lavaTextures();
  //  알파 0 = "빛나는 픽셀" 마커: 후처리의 팔레트·밝기 제한을 건너뛰고 주변으로 번진다 (LED 글자와 같은 경로)
  const lavaM = new THREE.ShaderMaterial({
    uniforms: { map: { value: lt }, crust: { value: ct }, uOff: { value: new THREE.Vector4() }, uGain: { value: 1 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform sampler2D crust; uniform vec4 uOff; uniform float uGain; varying vec2 vUv;
      void main() {
        vec3 c = texture2D(map, vUv * 2.0 + uOff.xy).rgb;
        vec4 k = texture2D(crust, vUv * 1.5 + uOff.zw);
        if (k.a > 0.5) c = k.rgb;
        gl_FragColor = vec4(c * uGain, 0.0);
      }`,
    blending: THREE.NoBlending,
  });
  const lava = mesh(new THREE.PlaneGeometry(W + 0.2, W + 0.2), lavaM, 0, LAVA_Y, 0, g); lava.rotation.x = -Math.PI / 2;
  // 아래에서 올라오는 주황 불빛: 갱도 벽 아랫부분만 붉게 (위로 갈수록 사라짐)
  const light = new THREE.PointLight(0xff5a18, 9, 15, 1.1);
  light.position.set(0, LAVA_Y + 0.8, 0);
  g.add(light);
  // 불티: 아래에서 위로 떠오른다
  const N = 110, pos = new Float32Array(N * 3), spd = new Float32Array(N), ph = new Float32Array(N);
  const seed = (i, anywhere) => {
    pos[i * 3] = rnd(-0.5, 0.5); pos[i * 3 + 2] = rnd(-0.5, 0.5);
    pos[i * 3 + 1] = anywhere ? rnd(LAVA_Y, -1) : LAVA_Y + rnd(0, 0.5);
    spd[i] = rnd(1.2, 3.5); ph[i] = rnd(0, 6.28);
  };
  for (let i = 0; i < N; i++) seed(i, true);
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const bri = new Float32Array(N); for (let i = 0; i < N; i++) bri[i] = rnd(0.5, 1);
  eg.setAttribute('bri', new THREE.BufferAttribute(bri, 1));
  const embers = new THREE.Points(eg, new THREE.ShaderMaterial({         // 1~3 픽셀 크기의 빛나는 점 (가까울수록 크게)
    vertexShader: 'attribute float bri; varying float vB; void main() { vB = bri; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(2.4 / max(0.05, -mv.z), 1.0, 3.0); }',
    fragmentShader: 'varying float vB; void main() { gl_FragColor = vec4(mix(vec3(0.85, 0.22, 0.03), vec3(1.0, 0.62, 0.12), vB), 0.0); }',
    blending: THREE.NoBlending,
  }));
  embers.frustumCulled = false;
  g.add(embers);
  // 의자: 평소엔 시점을 가려서 안 그리고, 게임오버 때만 보인다. 해치가 열리면 같이 떨어진다
  const chair = prop('chair', 0.92, 'olive');
  chair.position.set(0, 0, 0.16); chair.visible = false;
  scene.add(chair);
  const cs = { on: false, v: 0, w: 0, drift: 0 };
  let t = 0, active = false;
  return {
    group: g, lava, light, chair,
    /** 게임오버 연출 중에만 불티를 움직인다 */
    setActive(on) { active = on; },
    showChair(on) { chair.visible = on; if (!on) { cs.on = false; chair.position.set(0, 0, 0.16); chair.rotation.set(0, 0, 0); } },
    dropChair() { cs.on = true; cs.v = 0; cs.w = rnd(2.5, 3.5); cs.drift = rnd(-0.12, 0.12); },
    update(dt) {
      t += dt;
      lavaM.uniforms.uOff.value.set((t * 0.11) % 1, (t * 0.05) % 1, (-t * 0.07 + 1) % 1, (t * 0.03) % 1);   // 용암이 흐른다 (껍질은 반대로)
      lavaM.uniforms.uGain.value = 0.92 + Math.sin(t * 5.1) * 0.06;
      light.intensity = 9 + Math.sin(t * 7.3) * 0.8 + Math.sin(t * 13.1) * 0.5;
      if (active) {
        for (let i = 0; i < N; i++) {
          pos[i * 3 + 1] += spd[i] * dt;
          pos[i * 3] += Math.sin(t * 2 + ph[i]) * 0.12 * dt;
          if (pos[i * 3 + 1] > -0.6) seed(i, false);
        }
        eg.attributes.position.needsUpdate = true;
      }
      if (cs.on) {
        cs.v += 15 * dt;
        chair.position.y -= cs.v * dt;
        chair.position.x += cs.drift * dt; chair.position.z += (0 - chair.position.z) * Math.min(1, dt * 1.5);
        chair.rotation.x += cs.w * dt; chair.rotation.z += cs.w * 0.4 * dt;
        if (chair.position.y < LAVA_Y + 0.2) { cs.on = false; chair.visible = false; }   // 용암에 삼켜진다
      }
    },
  };
}

// ── 구석 잡동사니 ──────────────────────────────────────────
function buildClutter(scene) {
  const add = (name, size, m, x, y, z, ry = 0, opt) => { const p = prop(name, size, m, opt); p.position.set(x, y, z); p.rotation.y = ry; scene.add(p); return p; };
  add('box01', 0.5, 'cardboard', -1.45, 0, -1.4, 0.3);            // 모서리마다 쌓인 잡동사니
  add('box02', 0.55, 'cardboard', -1.44, 0.5, -1.38, -0.2);
  add('trashbag', 0.5, 'bag', 1.42, 0, -1.38, 0.8);
  add('box02', 0.5, 'cardboard', 1.45, 0, 1.4, 0.5);
  add('trashbag', 0.45, 'bag', -1.42, 0, 1.4, 2.0);
  add('beercan', 0.13, 'rust', 1.0, 0, -1.2, 0).rotation.z = Math.PI / 2;
  add('beercan', 0.13, 'rust', -1.1, 0, 1.0, 0);
  return {};                                                       // (플레이어 의자는 시점을 가리므로 그리지 않는다)
}

/** 방 전체 생성 */
export function buildRoom(scene) {
  buildShell(scene);
  const light = buildLight(scene);
  const machine = buildSlotMachine();
  machine.group.position.set(0, 0, -1.38);          // 눈에서 화면까지 약 1.25m
  machine.group.scale.setScalar(0.9);
  scene.add(machine.group);
  const atm = buildATM(scene);
  const shelf = buildShelf(scene);
  const table = buildTable(scene);
  const phone = buildPhone(scene, table.group, table.top);
  const paytable = buildPaytable(scene, new THREE.Vector3(-0.78, 1.42, -HD + 0.004));                  // 슬롯머신 바로 옆(왼쪽) 벽의 지급표 종이
  const trapdoor = buildTrapdoor(scene);
  const pit = buildPit(scene);
  const hatch = buildCeilingHatch(scene);
  const shaft = buildShaft(scene);
  const clutter = buildClutter(scene);
  scene.fog = new THREE.Fog(0x0a0b09, 2.2, 5.5);
  scene.background = new THREE.Color(0x0a0b09);
  const targets = [...machine.targets, ...atm.targets, ...shelf.targets, ...phone.targets, ...table.targets, ...paytable.targets];
  /** 상호작용 외곽선: 액션 이름 → 외곽선을 그릴 메시들 (전화기는 보이지 않는 판정 상자 대신 실제 모델) */
  const meshesFor = action => {
    if (action === 'phone') { const out = []; phone.prop.traverse(o => { if (o.isMesh && o.visible) out.push(o); }); return out; }
    return targets.filter(t => t.userData.action === action && t.visible);
  };
  const focus = { machine: machine.group, atm: atm.group, phone: phone.group, shelf: shelf.group };
  return { light, machine, atm, shelf, phone, table, paytable, trapdoor, pit, hatch, shaft, clutter, targets, focus, meshesFor };
}
