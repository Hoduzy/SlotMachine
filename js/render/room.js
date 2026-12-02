// ─────────────────────────────────────────────────────────────
//  지하 방 조립
//   좁은 방 3.6m x 2.4m x 2.4m — 전부 손 닿는 거리에 몰려 있다.
//   정면 벽(-Z): 슬롯머신(가운데) · 왼쪽에 붙은 ATM · 오른쪽에 붙은 철제 선반 · ATM 위 지급표
//   슬롯머신 앞 작은 탁자: 잡동사니 · LED 카운터 · 다이얼 전화기   /  발밑: 트랩도어
//  좌표: 플레이어 눈 (0, 1.3, 0.45) — js/views.js
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { CHARMS } from '../charms.js';
import { getCharmIcon, ICON_SIZE } from '../icons.js';
import { mat, screenMat, FLAG_CAP } from './ps1.js';
import { makeDisplay } from './display.js';
import { drawText, frameRect, textWidth } from './pixfont.js';
import { getTexture, canvasTexture } from './textures.js';
import { prop, material } from './models.js';
import { buildSlotMachine } from './machine.js';
import { buildPaytable } from './paytable.js';
import { drawSegTextLayers, padNum, LED_ON, LED_BG, LABEL } from './led.js';

export const ROOM = { w: 3.6, d: 2.4, h: 2.4 };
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
  const f = mesh(P(ROOM.w, ROOM.d), floor, 0, 0, 0, scene); f.rotation.x = -Math.PI / 2;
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
  decal('stain_drip', 1.0, 1.0, -0.55, 1.75, -HD + 0.002, 0);
  decal('stain_soot', 1.0, 0.9, 0.62, 2.0, -HD + 0.002, 0);
  decal('stain_mold', 0.9, 0.9, -HW + 0.002, 0.45, 0.1, Math.PI / 2);
  decal('stain_blot', 0.8, 0.8, HW - 0.002, 0.5, -0.5, -Math.PI / 2);
  decal('stain_drip', 1.4, 1.0, 0.4, 1.9, HD - 0.002, Math.PI);
  const fl = decal('stain_blot', 1.0, 1.0, 0.6, 0.003, 0.5, 0); fl.rotation.x = -Math.PI / 2;
  buildDetails(scene, decal);
}

// ── 벽 디테일: 배관 · 전선 · 녹물 · 낙서 · 영수증 ────────────────
function paperCanvas(w, h, draw, bg = '#b8aa80') {
  const [c, x] = textCanvas(w, h);
  x.fillStyle = bg; x.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h * 0.08; i++) { x.fillStyle = `rgba(70,50,24,${0.05 + Math.random() * 0.1})`; x.fillRect(Math.floor(Math.random() * w), Math.floor(Math.random() * h), 1, 1); }
  draw(x, w, h);
  return c;
}
function buildDetails(scene, decal) {
  const pipe = mat({ map: getTexture('metal_rust'), color: 0x7a6a5a });
  const dark = mat({ map: getTexture('metal_dark'), color: 0x3a3a34 });
  const wireM = mat({ color: 0x0c0c0a });
  const z = -HD + 0.07;
  // 가로 배관 두 줄 + 세로 배관 + 받침대
  const hp = (y, x0, x1, r) => { const m = mesh(new THREE.CylinderGeometry(r, r, x1 - x0, 7), pipe, (x0 + x1) / 2, y, z, scene); m.rotation.z = Math.PI / 2; return m; };
  hp(2.03, -HW, 0.55, 0.027);
  hp(1.93, 0.55, HW, 0.022);
  mesh(new THREE.CylinderGeometry(0.027, 0.027, ROOM.h - 2.03, 7), pipe, 0.55, 2.03 + (ROOM.h - 2.03) / 2, z, scene);      // 천장으로 올라가는 엘보
  for (const x of [-HW + 0.07, HW - 0.07]) mesh(new THREE.CylinderGeometry(0.035, 0.035, ROOM.h, 7), pipe, x, ROOM.h / 2, z, scene);
  for (const x of [-1.4, -0.7, 0.0, 0.55, 1.1, 1.5]) mesh(B(0.04, 0.09, 0.04), dark, x, x < 0.55 ? 2.03 : 1.93, z - 0.01, scene);
  // 처지는 전선 다발 (카테나리 곡선)
  const wire = (x0, y0, x1, y1, sag, zz, r = 0.007) => {
    const pts = []; for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector3(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t - Math.sin(Math.PI * t) * sag, zz)); }
    return mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, r, 4), wireM, 0, 0, 0, scene);
  };
  wire(-1.55, 2.0, -0.62, 2.0, 0.16, z + 0.03); wire(-1.55, 2.0, -0.62, 2.0, 0.22, z + 0.045, 0.006);
  wire(0.7, 1.9, 1.7, 1.9, 0.14, z + 0.03); wire(0.7, 1.9, 1.7, 1.9, 0.2, z + 0.05, 0.006);
  wire(-0.2, 2.03, 0.2, ROOM.h, 0.05, z + 0.04);                          // 천장에서 늘어진 선
  const hang = [new THREE.Vector3(-0.62, ROOM.h, z + 0.05), new THREE.Vector3(-0.58, 2.1, z + 0.07), new THREE.Vector3(-0.66, 1.98, z + 0.1), new THREE.Vector3(-0.6, 1.9, z + 0.13)];
  mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hang), 10, 0.01, 4), wireM, 0, 0, 0, scene);   // 끊어진 선 한 가닥
  mesh(B(0.02, 0.04, 0.02), mat({ color: 0xb88a30 }), -0.6, 1.88, z + 0.13, scene);                      // 구리선 끝
  // 녹물 자국: 배관/받침대 아래로 흘러내림
  for (const [x, y, w, h] of [[-0.7, 1.75, 0.35, 0.6], [0.0, 1.8, 0.4, 0.55], [1.1, 1.65, 0.4, 0.6], [-1.4, 1.7, 0.3, 0.5], [1.5, 1.6, 0.35, 0.55]]) decal('stain_drip', w, h, x, y, -HD + 0.003, 0);
  decal('stain_mold', 0.6, 0.5, -1.7, 0.35, -HD + 0.003, 0); decal('stain_blot', 0.5, 0.5, 1.72, 0.3, -HD + 0.003, 0);
  // 낙서 (영어/숫자/그림만) — 투명 캔버스 데칼
  const graffiti = (w, h, pw, ph, x, y, zz, ry, rot, draw) => {
    const [c, g] = textCanvas(w, h); draw(g, w, h);
    const m = mesh(new THREE.PlaneGeometry(pw, ph), mat({ map: canvasTexture(c), transparent: true, alphaTest: 0.3, polygonOffset: true, depthWrite: false }), x, y, zz, scene);
    m.rotation.y = ry; m.rotation.z = rot; return m;
  };
  const INK = '#1a0c08', RED = '#7a1a14';
  graffiti(96, 40, 0.5, 0.21, 1.2, 1.82, -HD + 0.004, 0, 0.04, (g, w) => { drawText(g, 'PAY OR FALL', w / 2, 4, 1, RED, 'center'); g.fillStyle = RED; g.fillRect(w / 2 - 28, 15, 56, 2); for (let i = 0; i < 5; i++) { g.fillRect(w / 2 - 6 + i, 22 + i, 13 - 2 * i, 1); } });
  graffiti(64, 40, 0.34, 0.21, -1.52, 1.1, -HD + 0.004, 0, -0.05, (g) => { g.fillStyle = INK; for (let k = 0; k < 7; k++) { const x0 = 4 + (k % 4) * 14, y0 = 6 + Math.floor(k / 4) * 16; for (let i = 0; i < (k < 6 ? 4 : 2); i++) g.fillRect(x0 + i * 3, y0, 1, 11); if (k < 6) for (let i = 0; i < 11; i++) g.fillRect(x0 + (i >> 1), y0 + 10 - i, 1, 1); } });
  graffiti(64, 48, 0.38, 0.29, HW - 0.004, 1.35, -0.55, -Math.PI / 2, 0.06, (g, w, h) => { g.fillStyle = RED; g.fillRect(12, 6, 24, 24); g.clearRect(14, 8, 20, 20); drawText(g, 'X X', 24, 14, 1, RED, 'center'); g.fillRect(16, 22, 16, 2); drawText(g, 'HELP', 32, 36, 1, RED, 'center'); });
  graffiti(64, 40, 0.4, 0.25, -HW + 0.004, 1.3, -0.35, Math.PI / 2, 0.03, (g, w) => { drawText(g, 'NO', w / 2, 6, 2, INK, 'center'); drawText(g, 'EXIT', w / 2, 24, 1, INK, 'center'); });
  // 벽에 붙은 오래된 영수증
  const receipt = (x, y, zz, ry, rot, lines, w = 36, h = 76) => {
    const c = paperCanvas(w, h, (g) => { drawText(g, lines[0], w / 2, 3, 1, '#2a1c10', 'center'); g.fillStyle = '#3a2a18'; for (let i = 0; i < w - 6; i += 3) g.fillRect(3 + i, 12, 2, 1); lines.slice(1).forEach((l, i) => drawText(g, l, 4, 16 + i * 9, 1, '#2a1c10')); for (let i = 0; i < w; i += 4) { g.clearRect(i, h - 2, 2, 2); } });
    const m = mesh(new THREE.PlaneGeometry(w / 380, h / 380), mat({ map: canvasTexture(c) }), x, y, zz, scene);
    m.rotation.y = ry; m.rotation.z = rot;
    const tape = mesh(new THREE.PlaneGeometry(0.035, 0.012), mat({ color: 0xb8a67a, transparent: true, opacity: 0.75, depthWrite: false }), x, y + h / 760, zz + (ry === 0 ? 0.002 : 0), scene);
    tape.rotation.y = ry; tape.rotation.z = rot + 0.2;
    return m;
  };
  receipt(-0.58, 2.0, -HD + 0.003, 0, 0.07, ['RECEIPT', 'DEBT  50', 'PAID   0', 'DUE   ??', 'THANK', 'YOU'], 36, 76);
  receipt(0.72, 1.98, -HD + 0.003, 0, -0.05, ['RECEIPT', 'CHERRY  2', 'LEMON   3', 'TOTAL   5'], 36, 60);
  receipt(1.68, 1.72, -HD + 0.003, 0, 0.1, ['NO REFUND', 'DEBT 120', 'PAID  0'], 36, 50);
  receipt(-1.74, 1.72, -HD + 0.003, 0, -0.09, ['OVERDUE', 'DEBT 300', 'DUE  NOW'], 36, 50);
  receipt(-HW + 0.003, 1.6, 0.35, Math.PI / 2, 0.05, ['RECEIPT', 'DEBT 800', 'PAID   0', 'FALL'], 36, 62);
  receipt(HW - 0.003, 1.62, 0.25, -Math.PI / 2, -0.06, ['PAST DUE', 'DEBT 2000', 'GOOD LUCK'], 36, 52);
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
// 화면/버튼은 2레이어: 배경(팔레트·디더링, 밝기 제한) + 숫자·라벨 획(후처리 제외). 한글 없음.
function buildATM(scene) {
  const g = new THREE.Group();
  g.position.set(-1.2, 0, -HD);                   // 슬롯머신 왼쪽에 바로 붙여서, 정면 벽에 걸려 있다
  g.rotation.y = 0;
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
      drawText(d.fg.ctx, lab, 22, 5, 2, enabled ? LABEL : '#5e5646', 'center');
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

  return {
    group: g, targets, keys,
    draw(remain, deposited, debt, roundsLeft) {
      const { bg, fg } = scr;
      scr.clear(LED_BG);
      frameRect(bg.ctx, 0, 0, 108, 88, 2, '#3a2410');
      drawText(fg.ctx, 'DEBT', 6, 5, 2, '#a8763c');
      drawSegTextLayers(bg.ctx, fg.ctx, padNum(remain, 5), 14, 22, 14, 22, 3, 3);   // 5자리 × 14 + 간격 → 82px
      drawText(fg.ctx, `${deposited}/${debt}`, 6, 49, 2, LED_ON);
      drawText(fg.ctx, 'ROUNDS', 6, 68, 2, '#a8763c');
      drawText(fg.ctx, String(roundsLeft), 6 + textWidth('ROUNDS ', 2) + 2, 68, 2, LED_ON);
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
  g.position.set(1.2, 0, -HD + 0.2);             // 슬롯머신 오른쪽에 바로 붙여서
  g.scale.setScalar(0.95);
  g.rotation.y = 0;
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
    return { mesh: m, canvas, ctx, tex, w, h };
  };

  // 진열 부적 4개: 아이콘(일반 조명 받는 평면) + 가격표
  // 정산 중 "사면 빚을 갚을 수 없게 되는" 부적 위에 띄우는 빨간 경고 표지 (후처리 제외로 쨍하게)
  const [wc, wx] = textCanvas(24, 24);
  for (let y = 2; y < 22; y++) { const hw = 1 + Math.floor((y - 2) * 0.55); wx.fillStyle = '#ff2a1a'; wx.fillRect(12 - hw, y, hw * 2, 1); }
  drawText(wx, '!', 12, 9, 2, '#1a0604', 'center');
  const warnTex = canvasTexture(wc);
  const items = [];
  for (let i = 0; i < 4; i++) {
    const ix = -0.45 + i * 0.3;
    const c = document.createElement('canvas'); c.width = c.height = ICON_SIZE;
    const tex = canvasTexture(c);
    const icon = mesh(new THREE.PlaneGeometry(0.2, 0.2), mat({ map: tex, alphaTest: 0.5 }), ix, 1.25, 0.02, g);
    const tag = flat(48, 20, 0.25, 0.25 * 20 / 48, ix, 1.03, 0.208);
    const stand = mesh(B(0.2, 0.01, 0.16), mat({ color: 0x2a2620 }), ix, 1.14, 0.02, g);
    icon.userData.action = tag.mesh.userData.action = stand.userData.action = 'shop:' + i;
    targets.push(icon, tag.mesh);
    const warn = mesh(new THREE.PlaneGeometry(0.11, 0.11), screenMat(warnTex, { cut: true }), ix, 1.48, 0.05, g);
    warn.visible = false;
    items.push({ icon, tex, c, tag, warn, baseY: 1.25 });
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
    n.ctx.fillStyle = bg; n.ctx.fillRect(0, 0, n.w, n.h);
    const total = lines.length * 14 + (lines.length - 1) * 4;
    lines.forEach((l, i) => drawText(n.ctx, l, n.w / 2, Math.round((n.h - total) / 2) + i * 18, 2, '#1d150f', 'center'));
    n.tex.needsUpdate = true;
  };

  // 닫힘 표시 (상점 단계가 아닐 때)
  const closed = flat(112, 28, 0.5, 0.125, 0, 1.38, 0.23, 0.04);
  closed.ctx.fillStyle = '#1a0a08'; closed.ctx.fillRect(0, 0, 112, 28);
  frameRect(closed.ctx, 0, 0, 112, 28, 2, '#6e2018');
  drawText(closed.ctx, 'CLOSED', 56, 4, 3, '#cc2a1d', 'center');
  closed.tex.needsUpdate = true;

  let t = 0;
  return {
    group: g, targets, items,
    render(state, game) {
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
        const risky = !!(s && !s.sold && settle && game.settleRisk(s.price));   // 사면 빚을 못 갚게 됨 → 빨간 경고
        it.warn.visible = risky;
        if (s) {
          const t2 = it.tag;
          t2.ctx.fillStyle = '#241a10'; t2.ctx.fillRect(0, 0, 48, 20);
          frameRect(t2.ctx, 0, 0, 48, 20, 1, '#4a3820');
          const afford = state.wallet >= s.price;
          drawText(t2.ctx, s.sold ? 'SOLD' : `${s.price}¢`, 24, 3, 2, s.sold ? '#cc2a1d' : risky ? '#ff4a3a' : afford ? '#c8b890' : '#8a4a3a', 'center');
          t2.tex.needsUpdate = true;
        }
      });
      if (open) writeNote(refreshNote, state.freeRefresh > 0 ? ['FREE', `x${state.freeRefresh}`] : ['ROLL', `${game.refreshPrice()}¢`], settle && state.freeRefresh <= 0 && game.settleRisk(game.refreshPrice()) ? '#b03020' : '#9a8a3c');
      else writeNote(refreshNote, state.freeRefresh > 0 ? ['FREE', `x${state.freeRefresh}`] : ['ROLL', '--'], '#7a6c30');
    },
    update(dt) {
      t += dt;
      items.forEach((it, i) => { it.icon.position.y = it.baseY + Math.sin(t * 2 + i) * 0.004; it.warn.position.y = 1.48 + Math.sin(t * 6) * 0.004; });
    },
  };
}

// ── 슬롯머신 앞 작은 탁자: 잡동사니 · LED 카운터 · 전화기 ─────────
function buildTable(scene) {
  const g = new THREE.Group();
  g.position.set(0, 0, -0.14);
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
  const ledBox = mesh(B(0.34, 0.1, 0.08), mat({ map: getTexture('metal_dark'), color: 0x2a2a28 }), 0.02, top + 0.05, -0.23, g);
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
      drawText(d.fg.ctx, 'TIME', 3, 4, 2, LABEL);
      drawSegTextLayers(d.bg.ctx, d.fg.ctx, String(Math.max(0, Math.min(99, sec))).padStart(2, '0'), 52, 2, 10, 18, 3, 3);
      d.flush();
    },
    setCounter(done, total) {
      d.clear(LED_BG);
      drawText(d.fg.ctx, 'DUE', 3, 4, 2, LABEL);
      drawSegTextLayers(d.bg.ctx, d.fg.ctx, `${done}`, 42, 2, 10, 18, 3, 3);
      drawText(d.fg.ctx, '/', 55, 4, 2, LED_ON);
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
  const bulbLight = new THREE.PointLight(0xffc890, 0.9, 2.4, 1.4);      // 탁자를 비추는 약한 따뜻한 빛
  bulbLight.position.set(0.3, 1.45, 0.1);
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
  const S = 0.7, cx = 0, cz = 0.2, y = ROOM.h;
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

// ── 트랩도어 (발밑, 코드로 생성) ───────────────────────────
function buildTrapdoor(scene) {
  const g = new THREE.Group();
  g.position.set(0, 0, 0.65);                       // 눈 아래 발밑
  scene.add(g);
  const plate = mat({ map: getTexture('floor_plate', [1, 1]), color: 0x8a8070 });
  const frameM = mat({ map: getTexture('metal_rust'), color: 0x6a5040 });
  const S = 1.0;
  // 아래 구멍 (열렸을 때 보이는 암흑)
  const pit = mesh(B(S, 0.02, S), mat({ basic: true, color: 0x000000 }), 0, -0.02, -0.05, g);
  // 프레임
  mesh(B(S + 0.08, 0.02, 0.04), frameM, 0, 0.006, -0.05 - S / 2 - 0.02, g);
  mesh(B(S + 0.08, 0.02, 0.04), frameM, 0, 0.006, -0.05 + S / 2 + 0.02, g);
  mesh(B(0.04, 0.02, S), frameM, -S / 2 - 0.02, 0.006, -0.05, g);
  mesh(B(0.04, 0.02, S), frameM, S / 2 + 0.02, 0.006, -0.05, g);
  // 두 짝 (경첩 = 좌우 바깥쪽)
  const leaves = [];
  for (const side of [-1, 1]) {
    const hinge = new THREE.Group();
    hinge.position.set(side * S / 2, 0.004, -0.05);
    g.add(hinge);
    const leaf = mesh(B(S / 2 - 0.005, 0.015, S - 0.01), plate, -side * (S / 4), 0, 0, hinge);
    mesh(B(0.12, 0.02, 0.03), frameM, -side * (S / 2 - 0.08), 0.012, 0, hinge); // 손잡이
    leaves.push({ hinge, side });
  }
  let open = 0, target = 0;
  return {
    group: g,
    setOpen(v) { target = v; },
    get openAmount() { return open; },
    update(dt) {
      open += (target - open) * Math.min(1, dt * (target > open ? 9 : 4));
      for (const l of leaves) l.hinge.rotation.z = l.side * -open * 1.75;
      pit.visible = open > 0.01;
    },
  };
}

// ── 구석 잡동사니 ──────────────────────────────────────────
function buildClutter(scene) {
  const add = (name, size, m, x, y, z, ry = 0, opt) => { const p = prop(name, size, m, opt); p.position.set(x, y, z); p.rotation.y = ry; scene.add(p); return p; };
  add('box01', 0.5, 'cardboard', -1.58, 0, -0.55, 0.3);          // 왼쪽 벽 쪽 쌓인 상자
  add('box02', 0.55, 'cardboard', -1.55, 0.5, -0.5, -0.2);
  add('trashbag', 0.5, 'bag', 1.55, 0, -0.35, 0.8);              // 선반 앞 쓰레기 봉투
  add('beercan', 0.13, 'rust', 0.9, 0, -0.25, 0).rotation.z = Math.PI / 2;
  add('beercan', 0.13, 'rust', -0.85, 0, -0.3, 0);
  const chair = add('chair', 0.95, 'olive', 0.15, 0, 1.0, Math.PI, { axis: 'y' });    // 플레이어 뒤 (시야 밖)
  return { chair };
}

/** 방 전체 생성 */
export function buildRoom(scene) {
  buildShell(scene);
  const light = buildLight(scene);
  const machine = buildSlotMachine();
  machine.group.position.set(0, 0, -HD + 0.27);
  machine.group.scale.setScalar(0.9);
  scene.add(machine.group);
  const atm = buildATM(scene);
  const shelf = buildShelf(scene);
  const table = buildTable(scene);
  const phone = buildPhone(scene, table.group, table.top);
  const paytable = buildPaytable(scene, new THREE.Vector3(-0.95, 1.9, -HD + 0.004));                  // 슬롯머신 바로 왼쪽 벽의 지급표 종이
  const trapdoor = buildTrapdoor(scene);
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
  return { light, machine, atm, shelf, phone, table, paytable, trapdoor, hatch, shaft, clutter, targets, focus, meshesFor };
}
