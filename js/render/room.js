// ─────────────────────────────────────────────────────────────
//  지하 방 조립
//   정면(-Z) 슬롯머신 · 왼쪽(-X) 벽 ATM · 오른쪽(+X) 철제 선반 상점
//   뒤쪽(+Z) 다이얼 전화기 · 머신 옆 탁자 잡동사니 · 발밑 트랩도어
//  좌표: 플레이어 눈 (0, 1.15, 0.15), 방 3m x 3m x 2.4m
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { CHARMS } from '../charms.js';
import { getCharmIcon, ICON_SIZE } from '../icons.js';
import { mat, screenMat } from './ps1.js';
import { drawText, frameRect } from './pixfont.js';
import { getTexture, canvasTexture } from './textures.js';
import { prop, material } from './models.js';
import { buildSlotMachine } from './machine.js';
import { drawSegText, padNum, LED_ON, LED_BG, CREAM } from './led.js';

export const ROOM = { w: 3, d: 3, h: 2.4 };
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
  decal('stain_drip', 1.2, 1.1, -0.9, 1.85, -HD + 0.002, 0);
  decal('stain_soot', 1.0, 0.9, 0.95, 2.0, -HD + 0.002, 0);
  decal('stain_mold', 0.9, 0.9, -HW + 0.002, 0.4, 0.9, Math.PI / 2);
  decal('stain_blot', 0.7, 0.7, HW - 0.002, 0.5, -1.0, -Math.PI / 2);
  decal('stain_drip', 1.4, 1.0, 0.4, 1.9, HD - 0.002, Math.PI);
  const fl = decal('stain_blot', 1.0, 1.0, 0.9, 0.003, 0.7, 0); fl.rotation.x = -Math.PI / 2;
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
  const light = new THREE.PointLight(0xd8e4c4, 3.2, 7, 1.1);
  light.position.set(0, ROOM.h - 0.5, -0.2);
  scene.add(light);
  const amb = new THREE.HemisphereLight(0x6a7460, 0x201810, 0.55);
  scene.add(amb);
  return { light, tube, tubeMat, amb, base: 3.2 };
}

// ── ATM (왼쪽 벽, 코드로 생성) ──────────────────────────────
// 화면/버튼 라벨은 screen 머티리얼 + 픽셀 폰트. 한글 없음.
function buildATM(scene) {
  const g = new THREE.Group();
  g.position.set(-HW, 0, 0.3);
  g.rotation.y = Math.PI / 2; // 정면이 +X(방 안쪽)를 향함
  scene.add(g);
  const targets = [];
  const body = mat({ map: getTexture('metal_olive', [1, 2]), color: 0x8a8c78 });
  const dark = mat({ map: getTexture('metal_dark'), color: 0x3a3a34 });
  mesh(B(1.0, 1.5, 0.08), mat({ map: getTexture('metal_corrugated', [2, 3]), color: 0x6a6a60 }), 0, 1.0, 0.04, g); // 벽 프레임
  mesh(B(0.78, 1.2, 0.34), body, 0, 1.1, 0.17, g);
  mesh(B(0.82, 0.06, 0.42), dark, 0, 1.73, 0.2, g);    // 차양
  // 화면 108x88
  const [sc, sx] = textCanvas(108, 88);
  const stex = canvasTexture(sc);
  const scr = mesh(new THREE.PlaneGeometry(0.5, 0.5 * 88 / 108), screenMat(stex), 0, 1.36, 0.352, g);
  scr.userData.action = 'atm:screen';
  targets.push(scr);
  mesh(B(0.56, 0.47, 0.02), dark, 0, 1.36, 0.338, g);

  // 키패드 (+1 +5 +10 ALL) — 크게, 라벨은 밝은 크림색, 입금 가능하면 테두리가 주황으로 약하게 빛남
  const labels = ['+1', '+5', '+10', 'ALL'];
  const keys = [], kc = [];
  labels.forEach((lab, i) => {
    const [cv, cx] = textCanvas(44, 24);
    const tex = canvasTexture(cv);
    const k = mesh(B(0.22, 0.12, 0.03), [dark, dark, dark, dark, screenMat(tex), dark],
      -0.125 + (i % 2) * 0.25, i < 2 ? 1.05 : 0.91, 0.355, g);
    k.userData.action = 'atm:' + (i === 3 ? 'all' : lab.slice(1));
    k.userData.baseZ = 0.355;
    targets.push(k); keys.push(k);
    kc.push({ cv, cx, tex, lab });
  });
  let enabled = false, phase = 0, pressed = null, pressT = 0, t = 0;
  function drawKeys() {
    kc.forEach(({ cx, tex, lab }, i) => {
      cx.fillStyle = i === 3 ? '#3a120d' : '#1a1712';
      cx.fillRect(0, 0, 44, 24);
      frameRect(cx, 0, 0, 44, 24, 2, enabled ? (phase ? LED_ON : '#c4701a') : '#3a3326');
      if (enabled) frameRect(cx, 2, 2, 40, 20, 1, phase ? '#6a3a0c' : '#3a2008'); // 안쪽 은은한 빛
      drawText(cx, lab, 22, 5, 2, enabled ? CREAM : '#8a8470', 'center');
      tex.needsUpdate = true;
    });
  }
  drawKeys();

  // 카드/지폐 투입구
  mesh(B(0.34, 0.025, 0.02), mat({ color: 0x050505 }), 0, 0.78, 0.35, g);
  mesh(B(0.26, 0.08, 0.03), dark, 0, 0.67, 0.35, g);
  const glow = new THREE.PointLight(0xffb070, 0.35, 1.6, 1.5);
  glow.position.set(0, 1.35, 0.6);
  g.add(glow);

  return {
    group: g, targets,
    draw(remain, deposited, debt, roundsLeft) {
      sx.fillStyle = LED_BG; sx.fillRect(0, 0, 108, 88);
      frameRect(sx, 0, 0, 108, 88, 2, '#5a3008');
      drawText(sx, 'DEBT', 6, 5, 2, CREAM);
      const digits = padNum(remain, 5);
      drawSegText(sx, digits, 14, 22, 14, 22, 3, 3);   // 5자리 × 14 + 간격 → 82px
      drawText(sx, `${deposited}/${debt}`, 6, 49, 2, CREAM);
      drawText(sx, `ROUNDS ${roundsLeft}`, 6, 68, 2, LED_ON);
      stex.needsUpdate = true;
    },
    setEnabled(v) { if (v !== enabled) { enabled = v; drawKeys(); } },
    press(action) { pressed = keys.find(k => k.userData.action === action); pressT = 0.15; },
    update(dt) {
      t += dt;
      const ph = enabled ? Math.floor(t * 1.5) % 2 : 0;
      if (ph !== phase) { phase = ph; drawKeys(); }
      for (const k of keys) k.position.z = k === pressed && pressT > 0 ? k.userData.baseZ - 0.015 : k.userData.baseZ;
      if (pressT > 0) pressT -= dt;
    },
  };
}

// ── 선반 상점 (오른쪽 벽, 코드로 생성) ──────────────────────
// 가격표/포스트잇/CLOSED 는 screen 머티리얼 + 픽셀 폰트(숫자·짧은 영어만).
function buildShelf(scene) {
  const g = new THREE.Group();
  g.position.set(HW - 0.24, 0, 0.3);
  g.rotation.y = -Math.PI / 2; // 앞면이 -X(플레이어 쪽)
  scene.add(g);
  const targets = [];
  const steel = mat({ map: getTexture('metal_peeling'), color: 0x8a8678 });
  const board = mat({ map: getTexture('metal_rust', [3, 1]), color: 0x8a7a68 });
  for (const [x, z] of [[-0.72, 0.18], [0.72, 0.18], [-0.72, -0.18], [0.72, -0.18]]) mesh(B(0.04, 1.9, 0.04), steel, x, 0.95, z, g);
  for (const y of [0.25, 0.7, 1.12, 1.55, 1.88]) mesh(B(1.5, 0.025, 0.4), board, 0, y, 0, g);

  // 아래 칸: 잡동사니
  const b1 = prop('box02', 0.5, 'cardboard'); b1.position.set(-0.3, 0.262, 0); b1.scale.setScalar(0.75); g.add(b1);
  const can = prop('beercan', 0.14, 'rust'); can.position.set(0.35, 0.7125, 0.05); g.add(can);

  // 진열 부적 4개 (눈높이 칸): 아이콘 + 가격표
  const items = [];
  for (let i = 0; i < 4; i++) {
    const ix = -0.45 + i * 0.3;
    const c = document.createElement('canvas'); c.width = c.height = ICON_SIZE;
    const tex = canvasTexture(c);
    const icon = mesh(new THREE.PlaneGeometry(0.2, 0.2), screenMat(tex, { cut: true }), ix, 1.25, 0.02, g);
    const [pc, px] = textCanvas(48, 20);
    const ptex = canvasTexture(pc);
    const tag = mesh(new THREE.PlaneGeometry(0.29, 0.29 * 20 / 48), screenMat(ptex), ix, 1.03, 0.208, g);
    const stand = mesh(B(0.2, 0.01, 0.16), mat({ color: 0x2a2620 }), ix, 1.14, 0.02, g);
    icon.userData.action = tag.userData.action = stand.userData.action = 'shop:' + i;
    targets.push(icon, tag);
    items.push({ icon, tex, c, tag, ptex, px, pc, baseY: 1.25 });
  }

  // 포스트잇 (기둥에 붙은 낙서)
  const postit = (w, h, cw, ch, x, y, rot) => {
    const [cv, cx] = textCanvas(cw, ch);
    const t = canvasTexture(cv);
    const m = mesh(new THREE.PlaneGeometry(w, h), screenMat(t), x, y, 0.205, g);
    m.rotation.z = rot;
    return { mesh: m, cv, cx, t, cw, ch };
  };
  const refreshNote = postit(0.27, 0.18, 60, 40, -0.72, 1.36, 0.06);
  refreshNote.mesh.userData.action = 'shop:refresh';
  targets.push(refreshNote.mesh);
  const hintNote = postit(0.27, 0.18, 60, 40, 0.72, 1.44, -0.08);
  const doodle = postit(0.18, 0.18, 40, 40, 0.72, 0.98, 0.12);
  {
    const { cx, t } = doodle;
    cx.fillStyle = '#e8d060'; cx.fillRect(0, 0, 40, 40);
    frameRect(cx, 8, 6, 24, 24, 2, '#3a2a10');
    cx.fillStyle = '#3a2a10';
    for (let k = 0; k < 5; k++) { cx.fillRect(12 + k, 12 + k, 2, 2); cx.fillRect(24 - k, 12 + k, 2, 2); } // X 눈
    cx.fillRect(14, 24, 12, 2);
    cx.fillRect(18, 32, 4, 4);
    t.needsUpdate = true;
  }
  const writeNote = (n, lines, bg = '#e8d060') => {
    n.cx.fillStyle = bg; n.cx.fillRect(0, 0, n.cw, n.ch);
    const total = lines.length * 14 + (lines.length - 1) * 4;
    lines.forEach((l, i) => drawText(n.cx, l, n.cw / 2, Math.round((n.ch - total) / 2) + i * 18, 2, '#2a1c06', 'center'));
    n.t.needsUpdate = true;
  };

  // 닫힘 표시 (상점 단계가 아닐 때)
  const [cc, cx2] = textCanvas(112, 28);
  cx2.fillStyle = '#1a0a08'; cx2.fillRect(0, 0, 112, 28);
  frameRect(cx2, 0, 0, 112, 28, 2, '#8a2018');
  drawText(cx2, 'CLOSED', 56, 3 + 1, 3, '#ff4a3a', 'center');
  const closed = mesh(new THREE.PlaneGeometry(0.5, 0.125), screenMat(canvasTexture(cc)), 0, 1.38, 0.23, g);
  closed.rotation.z = 0.04;

  let t = 0;
  return {
    group: g, targets,
    render(state, game) {
      const open = state.phase === 'shop' && state.shop;
      closed.visible = !open;
      items.forEach((it, i) => {
        const s = open ? state.shop.stock[i] : null;
        const x = it.c.getContext('2d');
        x.clearRect(0, 0, ICON_SIZE, ICON_SIZE);
        if (s && !s.sold) x.drawImage(getCharmIcon(s.id), 0, 0);
        it.tex.needsUpdate = true;
        it.icon.visible = !!(s && !s.sold);
        it.tag.visible = !!s;
        if (s) {
          it.px.fillStyle = '#e6dcc0'; it.px.fillRect(0, 0, 48, 20);
          frameRect(it.px, 0, 0, 48, 20, 1, '#8a7a58');
          const afford = state.wallet >= s.price;
          drawText(it.px, s.sold ? 'SOLD' : `${s.price}¢`, 24, 3, 2, s.sold ? '#b02a1c' : afford ? '#1a1410' : '#a0301c', 'center');
          it.ptex.needsUpdate = true;
        }
      });
      if (open) writeNote(refreshNote, state.freeRefresh > 0 ? ['FREE', `x${state.freeRefresh}`] : ['ROLL', `${game.refreshPrice()}¢`]);
      else writeNote(refreshNote, state.freeRefresh > 0 ? ['FREE', `x${state.freeRefresh}`] : ['ROLL', '--'], '#c8b448');
      writeNote(hintNote, open ? ['PULL', 'LEVER'] : ['PAY', 'UP'], '#e0c850');
    },
    update(dt) {
      t += dt;
      items.forEach((it, i) => { it.icon.position.y = it.baseY + Math.sin(t * 2 + i) * 0.004; });
    },
  };
}

// ── 전화기 (뒤쪽 벽) ───────────────────────────────────────
function buildPhone(scene) {
  const g = new THREE.Group();
  g.position.set(0.3, 0, HD - 0.18);
  g.rotation.y = Math.PI; // 앞면이 -Z(방 안쪽)
  scene.add(g);
  const wood = material('wood');
  mesh(B(0.5, 0.04, 0.3), wood, 0, 1.0, 0.03, g);                    // 벽 선반
  mesh(B(0.04, 0.2, 0.04), wood, -0.2, 0.9, 0.13, g).rotation.x = 0.6;
  mesh(B(0.04, 0.2, 0.04), wood, 0.2, 0.9, 0.13, g).rotation.x = 0.6;
  const phone = prop('phone', 0.36, 'blackMetal');
  phone.position.set(0, 1.02, 0.03);
  g.add(phone);
  // 꼬불 전화선
  const cordM = mat({ color: 0x141412 });
  const cord = mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.0, 4), cordM, 0.22, 0.52, 0.17, g);
  cord.rotation.z = 0.05;
  // 탭 영역 (모델과 무관하게 넉넉히)
  const hit = mesh(B(0.5, 0.35, 0.4), mat({ basic: true, transparent: true }), 0, 1.18, 0.03, g);
  hit.material.opacity = 0; hit.material.depthWrite = false;
  hit.userData.action = 'phone';
  const bulb = prop('bulb', 0.15, 'glass');
  bulb.position.set(0.35, 1.75, HD - 0.55);
  bulb.rotation.z = Math.PI;
  scene.add(bulb);
  mesh(B(0.006, 0.5, 0.006), cordM, 0.35, 2.15, HD - 0.55, scene);
  const bulbLight = new THREE.PointLight(0xffc890, 1.1, 2.6, 1.4);
  bulbLight.position.set(0.35, 1.7, HD - 0.7);
  scene.add(bulbLight);
  let ring = 0, t = 0;
  return {
    group: g, targets: [hit],
    setRinging(on) { ring = on ? 1 : 0; },
    update(dt) {
      t += dt;
      if (ring) {
        const burst = (t % 2.2) < 1.2; // 따르르릉 — 쉼
        phone.rotation.z = burst ? Math.sin(t * 70) * 0.04 : 0;
        phone.position.y = 1.02 + (burst ? Math.abs(Math.sin(t * 70)) * 0.01 : 0);
      } else { phone.rotation.z = 0; phone.position.y = 1.02; }
    },
  };
}

// ── 탁자 + 잡동사니 + LED 카운터 ────────────────────────────
function buildTable(scene) {
  const g = new THREE.Group();
  g.position.set(-0.74, 0, -0.95);
  scene.add(g);
  const targets = [];
  const table = prop('table', 0.72, 'wood', { axis: 'y' });
  table.scale.set(0.55, 1, 0.55);
  g.add(table);
  const top = 0.72;
  // 꽁초 가득한 재떨이
  const ash = prop('ashtray', 0.17, 'ash'); ash.position.set(-0.08, top, 0.12); g.add(ash);
  for (let i = 0; i < 7; i++) {
    const c = prop('cigarette', 0.07, 'cig');
    c.position.set(-0.08 + Math.cos(i * 2.4) * 0.04, top + 0.02, 0.12 + Math.sin(i * 2.4) * 0.04);
    c.rotation.set(Math.PI / 2 - 0.3, i * 1.3, 0.2);
    g.add(c);
  }
  // 주황 약통
  const pill = prop('pillbottle', 0.12, m => (/cap|lid/i.test(m.name) ? 'pillCap' : 'pill'), { axis: 'y' });
  pill.position.set(0.14, top, 0.05); g.add(pill);
  const pill2 = prop('pillbottle', 0.12, 'pill', { axis: 'y' });
  pill2.position.set(0.05, top + 0.035, -0.12); pill2.rotation.z = Math.PI / 2; pill2.rotation.y = 0.6; g.add(pill2);
  // 금 간 커피잔
  const mug = prop('coffeemug', 0.13, 'ceramic'); mug.position.set(-0.15, top, -0.1); mug.rotation.y = 2.2; g.add(mug);
  const crack = mesh(B(0.002, 0.07, 0.004), mat({ color: 0x1a1410 }), -0.15 + 0.04, top + 0.05, -0.1 + 0.03, g); crack.rotation.set(0, 0.6, 0.3);
  // 구겨진 신문 (탭 → 규칙)
  const paper = prop('newspaper', 0.36, 'paper'); paper.position.set(0.02, top + 0.003, 0.0); paper.rotation.y = 0.5;
  g.add(paper);
  const paperHit = mesh(B(0.3, 0.05, 0.22), mat({ basic: true, transparent: true }), 0.02, top + 0.02, 0.0, g);
  paperHit.material.opacity = 0; paperHit.material.depthWrite = false;
  paperHit.userData.action = 'rules';
  targets.push(paperHit);
  // 주황 LED 카운터  "DUE 0/3"  (80x22 텍스처, 숫자 세그먼트 두께 3px)
  const ledBox = mesh(B(0.34, 0.1, 0.08), mat({ map: getTexture('metal_dark'), color: 0x2a2a28 }), 0.16, top + 0.05, 0.19, g);
  ledBox.rotation.set(-0.2, 0.5, 0, 'YXZ');
  const [lc, lx] = textCanvas(80, 22);
  const ltex = canvasTexture(lc);
  mesh(new THREE.PlaneGeometry(0.3, 0.3 * 22 / 80), screenMat(ltex), 0, 0, 0.052, ledBox);
  return {
    group: g, targets,
    setCounter(done, total) {
      lx.fillStyle = LED_BG; lx.fillRect(0, 0, 80, 22);
      drawText(lx, 'DUE', 3, 4, 2, CREAM);
      drawSegText(lx, `${done}`, 42, 2, 10, 18, 3, 3);
      drawText(lx, '/', 55, 4, 2, LED_ON);
      drawSegText(lx, `${total}`, 68, 2, 10, 18, 3, 3);
      ltex.needsUpdate = true;
    },
  };
}

// ── 트랩도어 (발밑, 코드로 생성) ───────────────────────────
function buildTrapdoor(scene) {
  const g = new THREE.Group();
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
  add('box01', 0.55, 'cardboard', -1.15, 0, 1.15, 0.3);
  add('box02', 0.6, 'cardboard', -1.1, 0.54, 1.12, -0.2);
  add('trashbag', 0.6, 'bag', 1.15, 0, 1.15, 0.8);
  add('beercan', 0.13, 'rust', 0.85, 0, 0.95, 0, {}).rotation.z = Math.PI / 2;
  add('beercan', 0.13, 'rust', -0.95, 0, 0.55, 0);
  const chair = add('chair', 0.95, 'olive', -0.55, 0, 0.95, Math.PI + 0.5, { axis: 'y' });
  return { chair };
}

/** 방 전체 생성 */
export function buildRoom(scene) {
  buildShell(scene);
  const light = buildLight(scene);
  const machine = buildSlotMachine();
  machine.group.position.set(0, 0, -HD + 0.5);
  machine.group.scale.setScalar(0.9);
  scene.add(machine.group);
  const atm = buildATM(scene);
  const shelf = buildShelf(scene);
  const phone = buildPhone(scene);
  const table = buildTable(scene);
  const trapdoor = buildTrapdoor(scene);
  const clutter = buildClutter(scene);
  scene.fog = new THREE.Fog(0x0a0b09, 2.2, 5.5);
  scene.background = new THREE.Color(0x0a0b09);
  const targets = [...machine.targets, ...atm.targets, ...shelf.targets, ...phone.targets, ...table.targets];
  const focus = { machine: machine.group, atm: atm.group, phone: phone.group, shelf: shelf.group };
  return { light, machine, atm, shelf, phone, table, trapdoor, clutter, targets, focus };
}
