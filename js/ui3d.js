// ─────────────────────────────────────────────────────────────
//  2단계 3D 화면 컨트롤러
//  - 의자에 앉은 1인칭: 드래그로 좌우(+약간 상하) 시점, 놓으면 가까운 방향으로 스냅
//  - 탭 = 레이캐스트로 방 안의 오브젝트 조작
//  - game.js 상태를 슬롯머신/ATM/선반/전화기/LED 에 반영
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { ROWS, COLS, SYMBOLS, ROUNDS_PER_DEADLINE, SYMBOL_IDS, SETTLE_URGENT } from './config.js';
import { CHARMS } from './charms.js';
import { DEAL_MAP, dealText } from './deals.js';
import { PS1Pipeline } from './render/ps1.js';
import { buildRoom } from './render/room.js';
import { particleSprites } from './render/machine.js';
import { fmtNum } from './render/pixfont.js';
import * as audio from './audio.js';
import { Director } from './intro.js';

const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const QUARTER = Math.PI / 2;
const EYE = new THREE.Vector3(0, 1.2, 0.3);
const DOLLY_FOCUS = new THREE.Vector3(0, 1.2, -0.85);   // 연출 단계에서 카메라가 다가가는 지점 (릴 창 앞)
const FACING = ['슬롯머신', 'ATM', '전화기', '선반'];   // yaw 0, +90(왼), 180, -90(오른)

export class UI3D {
  constructor(game, storage) {
    this.game = game;
    this.storage = storage;
    this.busy = false;
    this.display = null;
    this.phoneTalk = false;

    // 렌더러
    const canvas = $('#view');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.pipeline = new PS1Pipeline(this.renderer);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(60, 4 / 3, 0.12, 14);
    this.camera.rotation.order = 'YXZ';
    this.camera.position.copy(EYE);
    this.room = buildRoom(this.scene);
    this.machine = this.room.machine;
    this.screen = this.machine.screen;

    // 시점
    this.yaw = 0; this.pitch = 0; this.targetYaw = 0; this.targetPitch = 0; this.lockPitch = false;
    this.poses = [];
    this.shakeT = 0; this.shakeAmp = 0;
    this.fall = null;     // 게임오버 낙하 연출
    this.flick = { light: 1, t: 0, next: 2 };
    this.flash = { color: null, t: 0 };
    this.raycaster = new THREE.Raycaster();
    this.fx = { dolly: 0, dollyT: 0, tint: 0, tintT: 0, stars: 0, rate: 1.2, acc: 0 };   // 연출 단계 효과 (카메라 접근 / 앞판 노랗게 / 별)
    this.stage = { level: -1, ratio: 0, done: false };
    this.starList = [];
    this.flickRate = 1; this.tickAcc = 0; this.lastSettleSec = null; this._real = performance.now(); this._forced = null; this._refreshArm = 0;   // 정산 단계
    this.zoomed = false; this.zoomK = 0; this.zoomPose = null;     // 지급표 확대 시점
    this.hover = null; this.press = null; this.outlineKey = ''; this.outlineN = 0;
    this.cine = null; this.hintOverride = null;          // 타이틀·오프닝 연출 (js/intro.js)
    this.director = new Director(this, storage);

    this.bindInput();
    this.bindHud();
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
    this.resize();

    game.on('change', () => this.sync());
    game.on('deadlinePassed', d => {
      this.phoneTalk = false;
      if (d && d.via === 'paid') this.say('영수증이 출력된다. 빚을 모두 갚았다 — 뒤쪽 벽에서 전화가 울린다.', 'good');
      else if (d && d.via === 'forced' && this._forced) this.say(`삐— 시간 초과. ATM이 ${this._forced.owed}¢를 빼갔다. 벌금 ${this._forced.fine}¢. 뒤쪽 벽에서 전화가 울린다.`, 'bad');
      else this.say('…뒤쪽 벽에서 전화가 울린다.', 'sys');
    });
    game.on('settleStart', d => { this.lastSettleSec = null; this.tickAcc = 0; this.say(`정산 단계 — 남은 빚 ${d.owed}¢. ${d.seconds}초 안에 ATM에 입금해라.`, 'sys'); });
    game.on('settlePaid', () => { audio.play('receipt'); this.shake(0.012, 0.3); });
    game.on('settleForced', d => { this._forced = d; audio.play('beep'); this.shake(0.04, 0.7); this.redFlash(0.6); });
    game.on('candleSaved', () => this.candleScene());
    game.on('gameover', () => this.gameOverScene());
    game.on('roundStart', o => this.say(`라운드 ${game.state.round}. 스핀 ${o.spins}회. 레버를 당겨라.`));
    game.on('buy', item => this.say(`${CHARMS[item.id].name}을(를) 샀다. -${item.price}¢`, 'good'));

    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ── 크기 ────────────────────────────────────────────────
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.pipeline.setSize(w, h);
    this.camera.aspect = w / h;
    this.computePoses();
    this.computeZoomPose();
  }

  // ── 카메라 자동 프레이밍 ─────────────────────────────────
  // 각 시점(슬롯머신/ATM/전화기/선반)마다 오브젝트의 경계 상자(위쪽 LED ~ 아래 버튼)가
  // 화면 비율과 상관없이 여유 있게 들어오도록 카메라 위치와 시야각을 계산한다.
  // 시점 사이를 드래그로 돌 때는 가장 가까운 시점들의 포즈를 부드럽게 섞는다.
  computePoses() {
    const aspect = this.camera.aspect;
    const f0 = this.room.focus;
    const defs = [
      { obj: f0.machine, yaw: 0,                 y0: 0.5,  y1: 2.05, inset: 0.25, minHH: 0 },     // LED(위) ~ 빨간 버튼·명판(아래)
      { obj: f0.atm,     yaw: Math.PI / 2,       y0: 0.45, y1: 1.85, inset: 0,    minHH: 0 },     // 차양 ~ 키패드·투입구
      { obj: f0.phone,   yaw: Math.PI,           y0: 0.7,  y1: 1.4,  inset: 0,    minHH: 0.42 },
      { obj: f0.shelf,   yaw: -Math.PI / 2,      y0: 0.55, y1: 2.0,  inset: 0,    minHH: 0 },
    ];
    const MARGIN = 1.1, BASE_FOV = 60, LIMIT = 0.6, EYE_Y = 1.2;
    const t0 = Math.tan(THREE.MathUtils.degToRad(BASE_FOV) / 2);
    this.poses = defs.map(d => {
      d.obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(d.obj);
      box.min.y = Math.max(box.min.y, d.y0); box.max.y = Math.min(box.max.y, d.y1);
      const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
      const f = new THREE.Vector3(-Math.round(Math.sin(d.yaw)), 0, -Math.round(Math.cos(d.yaw))); // 카메라가 보는 방향 (축 정렬, 부동소수 오차 제거)
      const hw = (Math.abs(f.z) * sz.x + Math.abs(f.x) * sz.z) / 2;           // 화면 가로로 보이는 반폭
      const hd = (Math.abs(f.x) * sz.x + Math.abs(f.z) * sz.z) / 2 - d.inset; // 기준면까지의 반깊이
      const hh = Math.max(sz.y / 2, d.minHH);
      // 기본 시야각에서 필요한 거리, 방 안(±LIMIT)을 벗어나지 않게 제한
      let dmax = Infinity;
      for (const a of ['x', 'z']) if (f[a] !== 0) dmax = Math.min(dmax, LIMIT - (-f[a]) * c[a] - hd);
      const d0 = Math.max(hh * MARGIN / t0, hw * MARGIN / (t0 * aspect));
      const dist = THREE.MathUtils.clamp(d0, 0.7, Math.max(0.7, dmax));
      // 그 거리에서 높이·너비가 모두 들어오는 시야각 (거리가 모자라면 자동으로 넓어진다)
      const fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(Math.max(hh * MARGIN / dist, hw * MARGIN / (dist * aspect)))), 35, 100);
      const pos = new THREE.Vector3(c.x - f.x * (hd + dist), EYE_Y, c.z - f.z * (hd + dist));
      return { yaw: d.yaw, pos, fov, pitch: Math.atan2(c.y - EYE_Y, dist) };
    });
  }

  /** 지급표 앞으로 다가간 확대 포즈 (화면 비율이 바뀌면 다시 계산) */
  computeZoomPose() {
    const pt = this.room.paytable;
    pt.group.updateMatrixWorld(true);
    const c = pt.group.getWorldPosition(new THREE.Vector3());
    // 종이 텍스처(282행)가 저해상도 화면에서 정확히 1:1 픽셀이 되는 거리 — 글자 획이 겹치거나 빠지지 않는다.
    // 시야각을 좁게 잡아 원근 왜곡도 줄인다.
    const fov = 22, t = Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    const dist = (this.pipeline.lowH / 282 * 0.297 / 2) / t;
    this.zoomPose = { pos: new THREE.Vector3(c.x, c.y, c.z + 0.012 + dist), fov, yaw: 0, pitch: 0 };
  }
  enterZoom() { if (this.busy || this.fall) return; this.zoomed = true; this.hover = null; this.say('지급표 — 다시 탭하거나 좌우로 돌리면 돌아간다'); }
  exitZoom() { this.zoomed = false; }

  /** 연속 yaw 에서의 카메라 포즈 (가까운 시점일수록 가중치↑) */
  poseAt(yaw) {
    const out = { pos: new THREE.Vector3(), fov: 0, pitch: 0 };
    let wsum = 0;
    for (const p of this.poses) {
      let dy = (yaw - p.yaw) % (Math.PI * 2);
      if (dy > Math.PI) dy -= Math.PI * 2; else if (dy < -Math.PI) dy += Math.PI * 2;
      const w = Math.pow(Math.max(0, Math.cos(dy)), 2);
      if (w <= 0) continue;
      out.pos.addScaledVector(p.pos, w); out.fov += p.fov * w; out.pitch += p.pitch * w; wsum += w;
    }
    if (wsum > 0) { out.pos.multiplyScalar(1 / wsum); out.fov /= wsum; out.pitch /= wsum; }
    else { out.pos.copy(EYE); out.fov = 60; }
    return out;
  }

  // ── 입력: 드래그 = 시점, 탭 = 조작 ───────────────────────
  bindInput() {
    const c = this.renderer.domElement;
    let p = null;
    c.addEventListener('pointerdown', e => {
      if (p) return; // 멀티터치 무시
      p = { id: e.pointerId, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), drag: false, vx: 0, lt: performance.now() };
      c.setPointerCapture(e.pointerId);
      audio.unlock();
      this.press = this.pickAction(e.clientX, e.clientY);      // 손가락이 닿은 오브젝트는 노랗게 빛난다
    });
    c.addEventListener('pointermove', e => {
      if (!p && e.pointerType === 'mouse') { this.hover = this.pickAction(e.clientX, e.clientY); return; }   // 커서가 올라간 오브젝트
      if (!p || e.pointerId !== p.id) return;
      const dx = e.clientX - p.lx, dy = e.clientY - p.ly;
      if (!p.drag && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 10) { p.drag = true; this.press = null; this.exitZoom(); }
      if (p.drag && !this.fall && (!this.cine || this.cine.allowLook)) {
        const k = 2.4 / Math.max(window.innerWidth, 400);
        this.yaw += dx * k * 1.2;
        this.targetYaw = this.yaw;
        this.pitch = THREE.MathUtils.clamp(this.pitch + dy * k, -1.15, 0.55);
        this.targetPitch = this.pitch;
        const now = performance.now();
        p.vx = 0.7 * p.vx + 0.3 * (dx * k * 1.2) / Math.max(1, now - p.lt) * 1000;
        p.lt = now;
      }
      p.lx = e.clientX; p.ly = e.clientY;
    });
    c.addEventListener('pointerleave', () => { this.hover = null; });
    const end = e => {
      if (!p || e.pointerId !== p.id) return;
      this.press = null;
      if (!p.drag && performance.now() - p.t < 600) this.tap(e.clientX, e.clientY);
      else if (p.drag && (!this.cine || this.cine.allowLook)) {
        // 손을 떼면 가까운 방향으로 부드럽게 스냅 (빠르게 튕기면 다음 방향)
        const fling = THREE.MathUtils.clamp(p.vx * 0.18, -QUARTER * 0.9, QUARTER * 0.9);
        this.targetYaw = Math.round((this.yaw + fling) / QUARTER) * QUARTER;
        if (!this.lockPitch) this.targetPitch = 0;
      }
      p = null;
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', e => { this.press = null; if (p && p.drag) { this.targetYaw = Math.round(this.yaw / QUARTER) * QUARTER; if (!this.lockPitch) this.targetPitch = 0; } p = null; });
    window.addEventListener('keydown', e => {
      audio.unlock();
      if (e.code === 'Space') { e.preventDefault(); if (this.cine) { this.cine.onTap && this.cine.onTap(this.cine.kind === 'title' ? 'spin:lever' : null); return; } if (this.panelOpen()) return; this.doSpin('button'); }
      if (e.code === 'ArrowLeft') this.turn(1);
      if (e.code === 'ArrowRight') this.turn(-1);
    });
  }

  turn(dir) { if (this.cine && !this.cine.allowLook) return; this.exitZoom(); this.targetYaw = Math.round(this.targetYaw / QUARTER) * QUARTER + dir * QUARTER; this.targetPitch = 0; }
  facing() { const i = ((Math.round(this.targetYaw / QUARTER) % 4) + 4) % 4; return FACING[i]; }

  pickHit(cx, cy) {
    const ndc = new THREE.Vector2((cx / window.innerWidth) * 2 - 1, -(cy / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster.intersectObjects(this.room.targets, false).find(h => h.object.userData.action && h.object.visible) || null;
  }
  pickAction(cx, cy) { if (this.fall || this.panelOpen() || this.zoomed) return null; if (this.cine) { const h = this.pickHit(cx, cy); const a = h ? h.object.userData.action : null; return a && this.cine.ops.has(a) ? a : null; } const h = this.pickHit(cx, cy); return h ? h.object.userData.action : null; }

  tap(cx, cy) {
    if (this.cine) {                                       // 연출 중: 탭은 연출이 처리 (타이틀 레버/버튼, 전화, 대사 넘기기)
      const h = this.pickHit(cx, cy);
      if (this.cine.onTap) this.cine.onTap(h ? h.object.userData.action : null);
      return;
    }
    if (this.fall || this.panelOpen()) return;
    if (this.zoomed) { this.exitZoom(); return; }          // 확대 중에는 다시 탭하면 원래 시점으로
    const hit = this.pickHit(cx, cy);
    if (!hit) return;
    const a = hit.object.userData.action;
    if (a.startsWith('spin:')) this.doSpin(a.slice(5));
    else if (a === 'screen') this.tapScreen(hit.uv);
    else if (a.startsWith('atm:')) this.tapATM(a.slice(4));
    else if (a.startsWith('shop:')) this.tapShop(a.slice(5));
    else if (a.startsWith('charm:')) this.tapCharm(+a.slice(6));
    else if (a === 'phone') this.tapPhone();
    else if (a === 'rules') this.showRules();
    else if (a === 'paytable') this.enterZoom();
  }

  // ── 조작 ────────────────────────────────────────────────
  tapScreen(uv) {
    const g = this.game, s = g.state;
    if (this.busy) return;
    if (s.phase === 'choose') {
      const opts = g.roundOptions();
      g.chooseRound(opts[uv && uv.y < 0.5 ? 1 : 0].id);   // 위 카드 = 첫 옵션
    } else if (s.phase === 'spin' && s.peek) this.say('유리 눈이 본 1열이 화면에 걸려 있다.');
    else if (s.phase === 'shop') this.say('레버를 당기면 다음 라운드. 오른쪽 선반에서 부적을 살 수 있다.');
  }

  tapATM(key) {
    const g = this.game, s = g.state;
    if (this.busy) return;
    if (key === 'screen') {
      this.say(`남은 빚 ${Math.max(0, s.debt - s.deposited)}¢ · 기한까지 ${this.roundsLeft()}라운드 · 지갑 ${s.wallet}¢`);
      return;
    }
    this.room.atm.press('atm:' + key);
    const amt = g.deposit(key === 'all' ? Infinity : Number(key));
    if (amt > 0) { if (s.phase !== 'phone') this.say(`입금 ${amt}¢. 남은 빚 ${Math.max(0, s.debt - s.deposited)}¢`, 'good'); }   // 다 갚아 통과하면 영수증 메시지가 대신 나온다
    else if (s.deposited >= s.debt) this.say('이번 기한 빚은 다 갚았다.');
    else this.say('지갑이 비었다.', 'bad');
  }

  tapShop(what) {
    const g = this.game, s = g.state;
    if (this.busy) return;
    if (s.phase !== 'shop' && s.phase !== 'settle') { this.say('선반은 라운드 사이에만 열린다.'); return; }
    if (what === 'refresh') {
      // 정산 중 새로고침 비용 때문에 빚을 못 갚게 되면 한 번 더 탭해야 실행 (실수 방지)
      if (s.phase === 'settle' && s.freeRefresh <= 0 && g.settleRisk(g.refreshPrice()) && performance.now() > this._refreshArm) {
        this._refreshArm = performance.now() + 3000;
        this.say(`⚠ 새로고침 ${g.refreshPrice()}¢를 쓰면 빚을 갚을 수 없게 된다! 그래도 하려면 3초 안에 다시 탭.`, 'bad');
        return;
      }
      if (g.refreshShop()) this.say('선반을 뒤적였다. 새 물건이 나왔다.');
      else this.say(`새로고침 ${g.refreshPrice()}¢ — 돈이 모자란다.`, 'bad');
      return;
    }
    const i = +what;
    const item = s.shop.stock[i];
    if (!item) return;
    const c = CHARMS[item.id];
    if (item.sold) { this.say('이미 팔렸다.'); return; }
    const full = s.charms.length >= 6;
    const risk = g.settleRisk(item.price);          // 사면 지갑이 남은 빚 아래로 → 즉시 실패
    this.openPanel(body => {
      body.appendChild(el('h3', null, c.name));
      body.appendChild(el('p', null, c.desc));
      body.appendChild(el('p', 'muted', `가격 ${item.price}¢ · 지갑 ${s.wallet}¢ · 보유 ${s.charms.length}/6` + (g.count(item.id) ? ` · 이미 ${g.count(item.id)}개 (효과 중첩)` : '')));
      const row = el('div', 'row');
      if (risk) body.appendChild(el('p', 'bad', `⚠ 이 부적을 사면 지갑 ${s.wallet - item.price}¢ < 남은 빚 ${g.owed()}¢ — 빚을 갚을 수 없게 되어 즉시 게임오버!` + (g.count('candle') ? ' (초 토막이 한 번 막아 준다)' : '')));
      const buy = el('button', 'btn red', risk ? `구매 ${item.price}¢ (게임오버 위험)` : `구매 ${item.price}¢`);
      buy.disabled = s.wallet < item.price || full;
      buy.onclick = () => { this.closePanel(); g.buy(i); };
      row.append(buy, this.closeBtn());
      body.appendChild(row);
      if (full) body.appendChild(el('p', 'bad', '부적 자리가 꽉 찼다. 머신 앞 명판을 탭해 하나를 버릴 수 있다.'));
    });
  }

  tapCharm(i) {
    const g = this.game, s = g.state;
    const ch = s.charms[i];
    if (!ch || this.busy) return;
    const c = CHARMS[ch.id];
    this.openPanel(body => {
      body.appendChild(el('h3', null, c.name + (ch.id === 'cap' ? ` (+${ch.bonus})` : '')));
      body.appendChild(el('p', null, c.desc));
      const row = el('div', 'row');
      if (ch.id === 'eye') {
        const use = el('button', 'btn red', `1열 미리 보기 (${s.eyeUses}회)`);
        use.disabled = s.eyeUses <= 0 || !!s.peek || !g.canSpin();
        use.onclick = () => { this.closePanel(); const col = g.usePeek(); if (col) this.say('유리 눈이 다음 1열을 보여준다: ' + col.map(x => SYMBOLS[x].name).join(' · ')); };
        row.appendChild(use);
      }
      if (ch.id === 'voodoo') body.appendChild(el('p', 'muted', `이번 라운드 보호 ${s.voodooUses}회 남음`));
      const drop = el('button', 'btn', '버리기');
      drop.onclick = () => { if (confirm(`${c.name}을(를) 버릴까?`)) { this.closePanel(); g.discardCharm(ch.uid); } };
      row.append(drop, this.closeBtn());
      body.appendChild(row);
    });
  }

  tapPhone() {
    const g = this.game, s = g.state;
    if (s.phase !== 'phone') { this.say('수화기 너머로 아무 소리도 없다.'); return; }
    this.phoneTalk = true;
    const offers = g.answerPhone();
    this.room.phone.setRinging(false);
    this.openPanel(body => {
      body.classList.add('phone');
      const voice = el('p', 'voice');
      body.appendChild(voice);
      const list = el('div', 'deals');
      offers.forEach((id, i) => {
        const t = dealText(DEAL_MAP[id], g);
        const b = el('button', 'btn deal');
        b.innerHTML = `<b>${t.gain}</b><br><span class="bad">대신 ${t.cost}</span>`;
        b.onclick = () => { this.closePanel(); g.acceptDeal(i); this.say('…거래 성립…', 'sys'); };
        list.appendChild(b);
      });
      const hang = el('button', 'btn', '수화기를 내려놓는다');
      hang.onclick = () => { this.closePanel(); g.hangUp(); };
      list.style.visibility = hang.style.visibility = 'hidden';
      body.append(list, hang);
      this.typewrite(voice, '삐—  …빚을 갚았군…  착하지…  거래를 하자…  하나만… 골라…').then(() => {
        list.style.visibility = hang.style.visibility = '';
      });
    }, false);
  }

  // ── 스핀 연출 ────────────────────────────────────────────
  async doSpin(source = 'lever') {
    const g = this.game, s = g.state;
    if (this.cine || this.busy || this.fall || !s) return;
    if (s.phase === 'settle') { this.say('정산 중이다. 레버는 잠겼다. ATM에 입금해라.', 'bad'); return; }   // 레버·버튼 잠김 (애니메이션도 없음)
    if (source === 'button') this.machine.pressButton(); else this.machine.pullLever();
    if (s.phase === 'shop') { g.leaveShop(); return; }
    if (s.phase === 'choose') { this.say('먼저 슬롯머신 화면에서 라운드 옵션을 탭해 골라라.'); return; }
    if (s.phase === 'phone') { this.say('전화가 울리고 있다. 뒤를 봐라.'); return; }
    if (!g.canSpin()) return;
    this.busy = true;
    this.resetFx(); this.machine.led.clearTotal();
    audio.unlock(); audio.play('whoosh');
    this.targetYaw = Math.round(this.targetYaw / (Math.PI * 2)) * Math.PI * 2; // 머신 쪽으로
    await sleep(160);
    const peeked = !!s.peek;
    const res = g.spin();
    this.display = { wallet: res.walletBefore };
    this.sync();
    this.screen.peekCol = null;
    this.screen.tenseCol = -1;
    this.screen.startSpin(peeked);
    await sleep(520);
    for (let c = 0; c < COLS; c++) {
      if (c === 0 && peeked) continue;
      const last = c === COLS - 1;
      if (last && res.anticipation) {
        this.screen.setSlow(c);
        this.say('…', 'sys');
        await sleep(1500);
      }
      this.screen.stopColumn(c, res.grid.map(r => r[c]), last && res.anticipation);
      this.screen.tenseCol = -1;
      await sleep(last ? 260 : 190);
    }
    await this.presentResult(res);
    this.display = null;
    this.busy = false;
    this.sync();
    if (g.state.roundOver) {
      await sleep(700);
      this.say('스핀이 바닥났다.');
      await sleep(600);
      g.endRound();
    }
  }

  // ── 결과 연출 ────────────────────────────────────────────
  // 스핀이 멈추면 당첨 패턴을 하나씩 순서대로 보여준다(테두리 색·금색 도형·분홍 당첨금·파티클·효과음).
  // 패턴이 이어질수록 음높이가 오르고 표시 속도가 조금씩 빨라진다. "다시!" 가 발동하면 모든 패턴을 한 번 더.
  // 한 스핀의 누적 당첨금이 빚의 10/20/50/100% 를 넘으면 연출 단계가 오른다.
  async presentResult(res) {
    const g = this.game, s = g.state, reel = this.screen;
    const debt = Math.max(1, s.debt);
    const nullified = res.bust && !res.protectedByVoodoo;
    let cum = 0, idx = 0, shown = res.walletBefore;
    this.stage = { level: -1, ratio: 0, done: false };
    this.fx.rate = 1.2;

    if (!nullified) {
      for (const ev of res.evaluations) {
        if (ev.k > 0) await this.againBeat(ev.k);
        for (const w of ev.wins) {
          audio.play('pattern', { step: idx });
          reel.showShape(w); reel.addBorder(w); reel.popup('+' + fmtNum(w.amount));
          reel.spawnWin(w, 1 + Math.min(1, ev.k * 0.12));
          this.machine.spawnCoins(Math.min(6, 2 + Math.floor(w.amount / 25)));
          cum += w.amount; shown += w.amount; this.display.wallet = shown; this.updateHud();
          this.bumpStage(cum / debt);
          if (w.type === 'jackpot') this.jackpotScene();
          idx++;
          await sleep(Math.max(430, 820 * Math.pow(0.92, idx)));
        }
      }
    }
    reel.setAgain(0);
    if (res.toothBonus && !nullified) { this.say(`썩은 이빨 · 해골 ${res.skulls}개 = +${res.toothBonus}`); await sleep(500); }
    if (res.skulls >= 3) {
      reel.skullHits = new Set();
      res.grid.forEach((row, r) => row.forEach((sym, c) => { if (sym === 'skull') reel.skullHits.add(r + ',' + c); }));
      if (nullified) { this.redFlash(1.0); this.say(`해골 ${res.skulls}개. 당첨이 사라졌다.`, 'bad'); }
      else this.say(`해골 ${res.skulls}개… 부두 인형이 대신 찔렸다.`, 'good');
      await sleep(1000);
      reel.skullHits = null;
    }
    if (res.lost) {
      this.redFlash(1.2); this.shake(0.05, 0.5);
      this.say(`해골 ${res.skulls}개! 지갑의 절반 -${res.lost}¢`, 'bad');
      await sleep(700);
    }
    this.display.wallet = res.walletAfter; this.updateHud();
    if (res.payout >= 30 || res.jackpot) this.shake(0.025 + Math.min(0.05, res.payout / 4000), 0.6);
    // 연출이 끝난 뒤: 릴 창 중앙에 최종 합계(큰 주황 숫자), LED 에는 잠깐 "+합계"
    if (res.payout > 0) {
      reel.setTotal(res.payout); this.machine.led.showTotal(res.payout, 2.8);
      this.say(`+${fmtNum(res.payout)}¢` + (res.againCount ? ` (다시! ×${res.againCount})` : '') + (res.keyTicket ? ' · 열쇠: 무료 새로고침권 +1' : ''), 'good');
    } else if (!res.skulls || !nullified) this.say('꽝.');
    if (!this.stage.done) { this.fx.dollyT = 0; this.fx.tintT = 0; this.fx.stars = 0; this.fx.rate = 1.5; }
    await sleep(this.stage.level >= 0 ? 900 : 200);
    this.hideStageText();
  }

  /** "다시!" — 분홍 큰 글씨 + 그리드 가운데 반복 횟수 카운터, 모든 패턴 테두리를 지우고 다시 보여준다 */
  async againBeat(k) {
    this.screen.clearBorders(); this.screen.setAgain(k);
    audio.play('again', { step: k });
    const el = $('#againtext');
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
    setTimeout(() => el.classList.remove('show'), 750);
    await sleep(780);
  }

  static STAGE_TEXT = ['잭팟', '대단한 잭팟', '엄청난 잭팟', '굉장한 잭팟'];
  /** ratio = 이번 스핀 누적 당첨금 / 빚. 10% → 잭팟, 20% → 대단한, 50% → 엄청난, 100% → 굉장한(최종 단계) */
  bumpStage(ratio) {
    const st = this.stage;
    st.ratio = ratio;
    const level = ratio >= 1 ? 3 : ratio >= 0.5 ? 2 : ratio >= 0.2 ? 1 : ratio >= 0.1 ? 0 : -1;
    if (!st.done) this.fx.dollyT = 0.2 * Math.min(1, ratio);          // 카메라가 천천히 다가감 (최대 20%)
    if (level <= st.level) return;
    st.level = level;
    this.showStageText(UI3D.STAGE_TEXT[level]);
    audio.play('stage', { step: level });
    if (level >= 1 && !st.done) { this.fx.tintT = level / 3; this.fx.stars = [0, 8, 16, 30][level]; }
    if (level === 3) this.finalStage();
  }

  /** 최종 단계: 0.3초 샛노랗게 번쩍이고, 1초에 걸쳐 원래 어두운 방/카메라로 돌아온다 */
  finalStage() {
    this.stage.done = true;
    audio.play('flash');
    const el = $('#yflash');
    el.style.transition = 'none'; el.style.opacity = '1';
    clearTimeout(this._flashT);
    this._flashT = setTimeout(() => { el.style.transition = 'opacity 1s ease-out'; el.style.opacity = '0'; }, this.debugHoldFlash ? 1e9 : 300);
    this.shake(0.05, 0.8);
    this.fx.tintT = 0; this.fx.dollyT = 0; this.fx.stars = 0; this.fx.rate = 4;
  }

  showStageText(txt) {
    const el = $('#stagetext');
    el.textContent = txt;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  }
  hideStageText() { $('#stagetext').classList.remove('show'); }
  resetFx() {
    this.fx.dollyT = 0; this.fx.tintT = 0; this.fx.stars = 0; this.fx.rate = 3;
    this.hideStageText(); $('#againtext').classList.remove('show');
  }

  // ── 연출 ────────────────────────────────────────────────
  shake(amp, dur) { this.shakeAmp = Math.max(this.shakeAmp, amp); this.shakeT = Math.max(this.shakeT, dur); }
  redFlash(dur) { this.flash = { color: 'red', t: dur }; }
  jackpotScene() { this.flash = { color: 'orange', t: 2.2 }; this.machine.led.crazy = 2.5; this.shake(0.06, 1.0); }

  async candleScene() {
    this.say('바닥이 열린다— 초 토막이 타오르며 발목을 붙잡았다. 초는 재가 되었다.', 'bad');
    this.room.trapdoor.setOpen(0.35);
    this.shake(0.04, 0.6);
    await sleep(900);
    this.room.trapdoor.setOpen(0);
  }

  async gameOverScene() {
    this.busy = true;
    this.closePanel();
    this.lockPitch = true;
    this.targetPitch = -1.1;
    this.say('바닥이 열렸다.', 'bad');
    this.room.trapdoor.setOpen(1);
    this.shake(0.05, 0.8);
    await sleep(700);
    this.fall = { t: 0, v: 0 };
    await sleep(1800);
    audio.wind(0.15, 0.05); audio.wind(0.7, 0.5);        // 암전 속에서 오프닝과 같은 바람 소리가 잠깐 — 그리고 끊긴다
    await sleep(1300);
    audio.windStop(0.02);
    await sleep(500);
    this.busy = false;
    this.showGameOver();
  }

  // ── 상태 → 오브젝트 동기화 ──────────────────────────────
  roundsLeft() { const s = this.game.state; return s.phase === 'phone' ? ROUNDS_PER_DEADLINE : ROUNDS_PER_DEADLINE - this.game.roundsDone(); }

  sync() {
    const g = this.game, s = g.state;
    if (!s) return;
    const wallet = this.display ? this.display.wallet : s.wallet;
    this.machine.led.setSpins(s.spinsLeft);
    this.machine.led.setSkull(g.bustChance());          // 부적/거래로 가중치가 바뀌면 즉시 갱신
    this.machine.setCharms(s.charms);
    if (!this.busy && !this.cine) {
      if (s.phase === 'choose') this.screen.setMode('choose', g.roundOptions());
      else if (s.phase === 'shop') this.screen.setMode('shop', [`ROUND ${s.round - 1 || ROUNDS_PER_DEADLINE} DONE`, 'PULL LEVER']);
      else if (s.phase === 'settle') this.screen.setMode('shop', ['SETTLE', 'USE ATM']);
      else if (s.phase === 'phone') this.screen.setMode('phone');
      else if (s.phase === 'gameover') this.screen.setMode('dark');
      else this.screen.setMode('reels');
      if (s.phase === 'spin' && s.lastResult) this.screen.setGrid(s.lastResult.grid);
      if (s.peek) { this.screen.peekCol = true; for (let r = 0; r < ROWS; r++) this.screen.grid[r][0] = s.peek[r][0]; this.screen.dirty = true; }
      else this.screen.peekCol = null;
    }
    this.room.atm.draw(Math.max(0, s.debt - s.deposited), s.deposited, s.debt, this.roundsLeft());
    this.room.atm.setEnabled(s.phase !== 'gameover' && g.depositable() > 0);
    this.room.shelf.render(s, g);
    this.room.paytable.update(g.computeMods());          // 부적/거래로 값이 바뀌면 파란 볼펜으로 고쳐 쓴 지급표
    if (s.phase === 'settle' && s.settle) this.room.table.setCountdown(Math.ceil(s.settle.timeLeft));
    else { this.room.table.setCounter(g.roundsDone(), ROUNDS_PER_DEADLINE); this.lastSettleSec = null; }
    if (!this.cine) this.room.phone.setRinging(s.phase === 'phone' && !this.phoneTalk);
    if (s.phase !== 'gameover' && !this.fall) this.room.trapdoor.setOpen(0);
    this.danger = g.isDanger();
    this.updateHud();
    this.updateHint();
  }

  updateHud() {
    const s = this.game.state;
    if (!s) return;
    const wallet = this.display ? this.display.wallet : s.wallet;
    $('#hud-info').textContent = `기한 ${s.deadline + 1} · 라운드 ${Math.min(s.round, 3)}/3 · 빚 ${fmtNum(Math.max(0, s.debt - s.deposited))}¢ · 지갑 ${fmtNum(wallet)}¢`;
  }

  /** 상단 HTML 안내줄 — 3D 오브젝트에는 한글을 쓰지 않고 설명은 전부 여기에 */
  /** 게임 시작 안내를 잠깐 고정 */
  startHint(text) { this.hintOverride = { text, until: performance.now() + 7000 }; this.say(text); this.updateHint(); }
  updateHint() {
    if (this.cine) { $('#hint').textContent = this.cine.hint || ''; return; }
    if (this.hintOverride && performance.now() < this.hintOverride.until && this.game.state && this.game.state.phase === 'choose') { $('#hint').textContent = this.hintOverride.text; return; }
    this.hintOverride = null;
    const g = this.game, s = g.state;
    if (!s) return;
    const face = this.facing();
    if (this.zoomed) { $('#hint').textContent = '[지급표] 다시 탭하거나 좌우로 돌리면 원래 시점으로 · 파란 볼펜 = 부적/거래로 바뀐 값'; return; }
    const remain = Math.max(0, s.debt - s.deposited);
    let t = '';
    if (s.phase === 'settle' && s.settle) { $('#hint').textContent = `빚을 갚을 수 있다. ATM에 입금해라. · 남은 빚 ${fmtNum(remain)}¢ · 남은 시간 ${Math.ceil(s.settle.timeLeft)}초`; return; }
    if (face === '슬롯머신') {
      t = { choose: '화면의 위/아래 카드 중 하나를 탭해서 라운드를 시작', spin: `레버나 빨간 버튼 = 스핀 (남은 스핀 ${s.spinsLeft})`,
        shop: '라운드 종료 — 레버 = 다음 라운드 · 선반(오른쪽)에서 쇼핑', phone: '전화가 울린다 — 뒤쪽을 봐라' }[s.phase] || '';
    } else if (face === 'ATM') {
      t = `ATM — 남은 빚 ${remain}¢ · 기한까지 ${this.roundsLeft()}라운드 · 지갑 ${s.wallet}¢ · +1/+5/+10/ALL 키로 입금`;
    } else if (face === '선반') {
      t = s.phase === 'shop' ? `선반 — 부적을 탭해서 구매 · ROLL 쪽지 = 새로고침(${s.freeRefresh ? '무료권 ' + s.freeRefresh : g.refreshPrice() + '¢'}) · 지갑 ${s.wallet}¢`
        : '선반은 라운드 사이에만 열린다 (CLOSED)';
    } else {
      t = s.phase === 'phone' ? '전화가 울린다 — 전화기를 탭해서 받기' : '전화기는 조용하다';
    }
    $('#hint').textContent = `[${face}] ${t}`;
  }

  // ── 정산 단계: 30초 카운트다운 / 낮은 틱 / 마지막 10초 가속 + 형광등 ────
  updateSettle() {
    const now = performance.now();
    const real = Math.min(1, (now - this._real) / 1000);          // 실제 시간 (탭이 숨겨진 동안은 최대 1초씩만)
    this._real = now;
    const s = this.game.state;
    if (!s || s.phase !== 'settle' || !s.settle) { this.flickRate = 1; this.tickAcc = 0; return; }
    const left = this.game.tickSettle(real);
    if (this.game.state.phase !== 'settle') { this.flickRate = 1; return; }
    const urgent = left <= SETTLE_URGENT;
    this.flickRate = urgent ? 5 : 1;                               // 마지막 10초: 형광등이 더 자주 깜빡임
    const interval = left <= 3 ? 0.33 : urgent ? 0.5 : 1;          // 1초마다 낮은 틱 → 마지막 10초부터 빨라짐
    this.tickAcc += real;
    if (this.tickAcc >= interval || this.lastSettleSec === null) {
      this.tickAcc = 0; audio.play('tick', { urgent });
      (this.tickLog = this.tickLog || []).push(+left.toFixed(2)); if (this.tickLog.length > 80) this.tickLog.shift();   // 디버그: 틱이 울린 시점의 남은 시간
    }
    const sec = Math.ceil(left);
    if (sec !== this.lastSettleSec) { this.lastSettleSec = sec; this.room.table.setCountdown(sec); this.updateHint(); }
  }

  // ── 상호작용 강조 (노란 외곽선) ──────────────────────────
  /** 현재 조작 가능한 오브젝트들의 액션 이름 */
  operable() {
    if (this.cine) return new Set(this.cine.ops || []);
    const g = this.game, s = g.state, a = new Set();
    if (!s || this.busy || this.fall || this.panelOpen() || $('#screen').classList.contains('open')) return a;
    if (s.phase === 'settle') {                       // 레버·버튼 잠김(외곽선 없음), ATM 에만 노란 외곽선이 깜빡이며 입금을 유도
      if (Math.floor(this.clock.elapsedTime * 2.5) % 2 === 0) for (const k of ['1', '5', '10', 'all', 'screen']) a.add('atm:' + k);
      return a;
    }
    if (s.phase === 'spin' && g.canSpin()) { a.add('spin:lever'); a.add('spin:button'); }
    else if (s.phase === 'shop' && s.shop) {
      a.add('spin:lever'); a.add('spin:button'); a.add('shop:refresh');
      s.shop.stock.forEach((it, i) => { if (!it.sold) a.add('shop:' + i); });
    } else if (s.phase === 'choose') a.add('screen');
    if (s.phase !== 'gameover' && g.depositable() > 0) for (const k of ['1', '5', '10', 'all']) a.add('atm:' + k);
    if (s.phase === 'phone' && !this.phoneTalk) a.add('phone');
    if (!this.zoomed) a.add('paytable');                     // 지급표는 언제든 탭해서 확대할 수 있다
    return a;
  }
  updateOutline(force = false) {
    const acts = this.operable();
    if (this.hover) acts.add(this.hover);
    if (this.press) acts.add(this.press);
    if (this.game.state && this.game.state.phase === 'settle') for (const a of [...acts]) if (a.startsWith('spin:')) acts.delete(a);   // 잠긴 레버·버튼은 호버해도 외곽선 없음
    const key = [...acts].sort().join('|');
    if (!force && key === this.outlineKey) return;
    this.outlineKey = key;
    const meshes = [];
    for (const a of acts) meshes.push(...this.room.meshesFor(a));
    this.pipeline.setOutline(meshes);
  }

  // ── 화면 전체로 날아다니는 빨간 별 (연출 단계 ≥ 1) ─────────
  updateStars(dt) {
    const cv = $('#stars');
    const w = Math.ceil(window.innerWidth / 4), h = Math.ceil(window.innerHeight / 4);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const x = cv.getContext('2d');
    x.imageSmoothingEnabled = false;
    if (this.fx.stars > 0) {                       // 릴 창 중심에서 사방으로 발사
      this.fx.acc += this.fx.stars * dt;
      const o = this.machine.group.localToWorld(new THREE.Vector3(0, 1.25, 0.15)).project(this.camera);
      const sx = (o.x + 1) / 2 * w, sy = (1 - o.y) / 2 * h;
      while (this.fx.acc >= 1) {
        this.fx.acc -= 1;
        const a = Math.random() * Math.PI * 2, v = 40 + Math.random() * 130;
        this.starList.push({ x: sx, y: sy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, life: 0, max: 1.6 + Math.random() * 1.2 });
      }
    }
    if (!this.starList.length) { if (cv._dirty) { x.clearRect(0, 0, w, h); cv._dirty = false; } return; }
    x.clearRect(0, 0, w, h);
    cv._dirty = true;
    const star = particleSprites().star;
    this.starList = this.starList.filter(p => {
      p.life += dt; p.vy += 60 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.life > p.max || p.x < -8 || p.x > w + 8 || p.y > h + 8) return false;
      x.globalAlpha = Math.min(1, (p.max - p.life) * 2);
      x.drawImage(star, Math.round(p.x - 3), Math.round(p.y - 3));
      return true;
    });
    x.globalAlpha = 1;
  }

  // ── 프레임 ──────────────────────────────────────────────
  frame() {
    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;
    // 시점 보간
    this.yaw += (this.targetYaw - this.yaw) * Math.min(1, dt * 9);
    this.pitch += (this.targetPitch - this.pitch) * Math.min(1, dt * 6);
    const cine = this.cine;
    if (cine && cine.yaw != null) this.yaw = this.targetYaw = cine.yaw;
    if (cine && cine.pitch != null) this.pitch = this.targetPitch = cine.pitch;
    const pose = this.poseAt(this.yaw);
    this.zoomK += ((this.zoomed ? 1 : 0) - this.zoomK) * (1 - Math.exp(-dt * 7));
    if (Math.abs(this.zoomK - (this.zoomed ? 1 : 0)) < 0.002) this.zoomK = this.zoomed ? 1 : 0;
    const zk = this.zoomK;
    if (zk > 0 && this.zoomPose) {               // 지급표 확대: 위치·시야각·방향을 부드럽게 섞는다
      const zp = this.zoomPose;
      let dy = (zp.yaw - this.yaw) % (Math.PI * 2); if (dy > Math.PI) dy -= Math.PI * 2; else if (dy < -Math.PI) dy += Math.PI * 2;
      this.camera.rotation.set((this.pitch + pose.pitch) * (1 - zk) + zp.pitch * zk, this.yaw + dy * zk, 0);
      this.camera.position.copy(pose.pos).lerp(zp.pos, zk);
      this.camera.fov = pose.fov + (zp.fov - pose.fov) * zk;
    } else {
      this.camera.rotation.set(this.pitch + pose.pitch, this.yaw, 0);
      this.camera.position.copy(pose.pos);
      this.camera.fov = pose.fov;
    }
    if (cine && cine.cam) { const c = cine.cam; this.camera.position.copy(c.pos); this.camera.rotation.set(c.pitch, c.yaw, c.roll || 0); this.camera.fov = c.fov || 60; }   // 추락 장면 등 카메라 직접 지정
    this.camera.updateProjectionMatrix();     // 시야각·화면 비율 변경 즉시 반영
    // 연출 단계: 카메라가 슬롯머신 쪽으로 천천히 다가가고(최대 20%), 기계 앞판이 노랗게 물든다
    const fk = 1 - Math.exp(-dt * this.fx.rate);
    this.fx.dolly += (this.fx.dollyT - this.fx.dolly) * fk;
    this.fx.tint += (this.fx.tintT - this.fx.tint) * fk;
    if (this.fx.dolly > 0.0005) this.camera.position.lerp(DOLLY_FOCUS, this.fx.dolly * Math.max(0, Math.cos(this.yaw)));
    this.machine.setStage(this.fx.tint);
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const a = this.shakeAmp * Math.max(0, this.shakeT);
      this.camera.position.x += (Math.random() - 0.5) * a * 2;
      this.camera.position.y += (Math.random() - 0.5) * a * 2;
      if (this.shakeT <= 0) this.shakeAmp = 0;
    }
    if (this.fall) { // 해치 아래로 추락
      this.fall.t += dt; this.fall.v += 9 * dt;
      this.fallY = (this.fallY || 0) + this.fall.v * dt;
      this.camera.position.y -= this.fallY;
      this.camera.rotation.z = Math.sin(this.fall.t * 3) * 0.2;
      this.pipeline.uniforms.uFade.value = Math.min(1, this.fall.t / 1.4);
    }
    this.updateSettle();
    this.updateLight(dt, t);
    if ((this.frameN = (this.frameN || 0) + 1) % 30 === 0) this.updateOutline(true); else this.updateOutline();
    this.updateStars(dt);
    this.machine.update(dt);
    this.room.atm.update(dt);
    this.room.shelf.update(dt);
    this.room.phone.update(dt);
    this.room.trapdoor.update(dt);
    if (Math.round(t * 4) % 2 === 0) this.updateHint();
    this.pipeline.render(this.scene, this.camera, t);
  }

  updateLight(dt, t) {
    const L = this.room.light;
    if (this.cine) {                                 // 연출: 형광등·주변광을 연출이 직접 지정
      const c = this.cine;
      L.light.color.setHex(0xd8e4c4);
      L.light.intensity = L.base * c.light;
      L.tubeMat.color.setHex(c.light < 0.5 ? 0x1a1c18 : 0xd8e4c4);
      L.amb.intensity = 0.45 * c.amb;
      this.pipeline.setTint(0, 0, 0, 0);
      return;
    }
    L.amb.intensity = 0.45;
    const f = this.flick;
    f.t += dt;
    // 가끔 지직거리는 형광등
    if (f.t > f.next) { f.burst = 0.25 + Math.random() * 0.6; f.t = 0; f.next = (3 + Math.random() * 7) / this.flickRate; }
    let k = 1;
    if (f.burst > 0) { f.burst -= dt; k = Math.random() < 0.5 ? 0.15 : 1; }
    let color = 0xd8e4c4;
    let tint = 0;
    if (this.flash.t > 0) {
      this.flash.t -= dt;
      const on = Math.floor(t * 12) % 2 === 0;
      if (this.flash.color === 'red') { color = 0xff2a14; k = on ? 1.2 : 0.2; tint = on ? 0.18 : 0; this.pipeline.setTint(0.6, 0.04, 0.02, tint); }
      else { color = 0xff8a1e; k = on ? 1.8 : 0.6; tint = on ? 0.15 : 0.05; this.pipeline.setTint(1.0, 0.54, 0.12, tint); }
    } else if (this.danger) { // 심장박동 붉은 맥동
      const beat = Math.pow(Math.max(0, Math.sin(t * 5.4)), 12);
      this.pipeline.setTint(0.45, 0.02, 0.02, beat * 0.14);
    } else this.pipeline.setTint(0, 0, 0, 0);
    L.light.color.setHex(color);
    L.light.intensity = L.base * k;
    L.tubeMat.color.setHex(k < 0.5 ? 0x2a2c26 : color);
  }

  // ── HUD (자막, 패널, 화살표) ─────────────────────────────
  bindHud() {
    $('#nav-left').addEventListener('click', e => { e.preventDefault(); this.turn(1); });
    $('#nav-right').addEventListener('click', e => { e.preventDefault(); this.turn(-1); });
    $('#btn-help').addEventListener('click', e => { e.preventDefault(); this.showRules(); });
  }

  say(text, kind = '') {
    const s = $('#sub');
    s.textContent = text;
    s.className = 'sub show ' + kind;
    clearTimeout(this._subT);
    this._subT = setTimeout(() => s.classList.remove('show'), 4200);
  }

  panelOpen() { return $('#panel').classList.contains('open') || $('#screen').classList.contains('open'); }
  openPanel(fill, closable = true) {
    const p = $('#panel'), body = $('#panel-body');
    body.innerHTML = ''; body.className = 'card';
    fill(body);
    p.classList.add('open');
    const opened = performance.now();
    // 터치 탭 뒤에 따라오는 합성 click 이 배경에 떨어져 바로 닫히는 것 방지
    p.onclick = closable ? (e => { if (e.target === p && performance.now() - opened > 450) this.closePanel(); }) : null;
  }
  closePanel() { $('#panel').classList.remove('open'); }
  closeBtn() { const b = el('button', 'btn', '닫기'); b.onclick = () => this.closePanel(); return b; }

  async typewrite(node, text) {
    node.textContent = '';
    for (const ch of text) {
      node.textContent += Math.random() < 0.08 ? '▓' : ch;
      await sleep(ch === ' ' ? 70 : 40);
      if (node.textContent.endsWith('▓')) node.textContent = node.textContent.slice(0, -1) + ch;
    }
  }

  showRules() {
    const g = this.game, s = g.state;
    if (!s) return;
    const m = g.computeMods(), w = g.weights();
    const tw = SYMBOL_IDS.reduce((a, id) => a + w[id], 0);
    this.openPanel(body => {
      body.appendChild(el('h3', null, '구겨진 신문 — 이 기계의 규칙'));
      const rows = SYMBOL_IDS.map(id => `<tr><td>${SYMBOLS[id].name}</td><td>${SYMBOLS[id].value + (m.symbolBonus[id] || 0)}</td><td>${(w[id] / tw * 100).toFixed(1)}%</td></tr>`).join('');
      const div = el('div', 'rules');
      div.innerHTML = `<table><tr><th>심볼</th><th>가치</th><th>확률</th></tr>${rows}</table>
        <p>가로(한 줄 어디서든 이어지면) 3/4/5연속 ×${m.hMult[3]}/×${m.hMult[4]}/×${m.hMult[5]} · 세로 ×${m.vMult} · V/역V ×${m.vShapeMult} · 15칸 잭팟 ×${m.jackpotMult}</p>
        <p>전체 배수 ×${+m.globalMult.toFixed(3)} · 해골 3개↑ 당첨 무효 · 5개↑ 지갑 절반 · 해골당 +${m.toothPerSkull}</p>
        <p>빚 ${s.debt}¢ 중 ${s.deposited}¢ 입금 · 기한 ${s.deadline + 1} · 라운드 ${Math.min(s.round, 3)}/3</p>
        ${s.deals.length ? '<p>거래: ' + s.deals.map(id => { const t = dealText(DEAL_MAP[id], g); return `${t.gain} / <span class="bad">${t.cost}</span>`; }).join(' · ') + '</p>' : ''}
        <p class="muted">조작: 드래그로 둘러보기 · 레버/빨간 버튼 = 스핀 · ATM 키 = 입금 · 선반 부적 = 구매 · 머신 앞 명판 = 내 부적</p>`;
      body.appendChild(div);
      const log = el('div', 'log');
      s.log.slice(-10).reverse().forEach(e => log.appendChild(el('div', 'log-' + e.kind, e.msg)));
      body.appendChild(log);
      body.appendChild(this.closeBtn());
    });
  }

  /** 타이틀 화면 (3D 방 안: 어두운 방, 슬롯머신 화면만 희미하게) */
  showStart(hasSave) { this.director.showTitle(hasSave); }

  /** 게임오버: 추락 끝의 암전 위에 "GAME OVER" 와 도달한 기한. 다시 시작하면 짧은 오프닝 (다시 떨어져 온 것처럼) */
  showGameOver() {
    const s = this.game.state;
    const best = this.storage.loadBest();
    const sc = $('#screen'), body = $('#screen-body');
    body.innerHTML = '';
    sc.classList.add('gameover');
    body.appendChild(el('h1', 'go-title', 'GAME OVER'));
    body.appendChild(el('p', 'go-deadline', `기한 ${s.deadline + 1} 도달`));
    body.appendChild(el('p', 'muted small', s.gameOverReason || ''));
    const st = s.stats;
    body.appendChild(el('p', 'muted small', `넘긴 기한 ${st.deadlinesCleared} · 스핀 ${st.spins} · 총 획득 ${fmtNum(st.totalWon)} · 최대 당첨 ${fmtNum(st.biggestWin)} · 잭팟 ${st.jackpots}`));
    if (best) body.appendChild(el('p', 'muted small', `최고 기록: 기한 ${best.deadline} · 최대 당첨 ${fmtNum(best.biggestWin)}`));
    const b = el('button', 'btn big red', '다시 내려간다');
    b.onclick = () => {
      sc.classList.remove('open', 'gameover');
      this.fall = null; this.fallY = 0; this.lockPitch = false; this.targetPitch = this.pitch = 0; this.targetYaw = this.yaw = 0;
      this.camera.rotation.z = 0;
      this.room.trapdoor.setOpen(0);
      this.game.newGame();
      this.director.runIntro('short');               // 눈을 뜨는 장면부터
    };
    body.appendChild(b);
    sc.classList.add('open');
  }
}
