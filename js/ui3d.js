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
import { coinify } from './coin.js';
import * as audio from './audio.js';
import { Director } from './intro.js';
import { EYE, VIEWS, VIEW_NAMES, VIEW_TURN, FILL } from './views.js';

const $ = s => document.querySelector(s);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) { if (String(text).includes('¢')) e.innerHTML = coinify(text); else e.textContent = text; } return e; };   // '¢' 는 코인 아이콘으로
const DOLLY_FOCUS = new THREE.Vector3(0, 1.22, -0.8);   // 연출 단계에서 카메라가 다가가는 지점 (릴 창 앞)
const ease = k => k * k * (3 - 2 * k);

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
    this.viewIdx = 0; this.yaw = 0; this.pitch = 0; this.anim = null; this.dragOff = { yaw: 0, pitch: 0 }; this.lockPitch = false;   // 시점: 90도씩 한 바퀴 (viewIdx 는 계속 늘고 줄 수 있다), 0.35초 고개 돌리기
    this.poses = []; this.timeScale = 1;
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
      if (d && d.via === 'paid') this.say('영수증이 출력된다. 빚을 모두 갚았다 — 전화가 울린다.', 'good');
      else if (d && d.via === 'forced' && this._forced) this.say(`삐— 시간 초과. ATM이 ${this._forced.owed}¢를 빼갔다. 벌금 ${this._forced.fine}¢. 전화가 울린다.`, 'bad');
      else this.say('전화가 울린다. 탁자 위 전화기를 받아라.', 'sys');
    });
    game.on('settleStart', d => { this.lastSettleSec = null; this.tickAcc = 0; this.say(`빚을 갚을 수 있다. ATM에 입금해라. (남은 빚 ${d.owed}¢)`, 'sys'); });
    game.on('settlePaid', () => { audio.play('receipt'); this.shake(0.012, 0.3); });
    game.on('settleForced', d => { this._forced = d; audio.play('beep'); this.shake(0.04, 0.7); this.redFlash(0.6); });
    game.on('candleSaved', () => this.candleScene());
    game.on('gameover', () => this.gameOverScene());
    game.on('roundStart', o => this.say(`라운드 ${game.state.round}. 레버나 빨간 버튼으로 스핀.`));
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

  /** 네 시점의 pitch / fov: 기계(주요 부분)가 화면 세로의 FILL(70%) 를 채우도록, 기계 크기와 눈까지의 거리로 계산 (화면 비율이 바뀌면 다시) */
  computePoses() {
    const f = this.room.focus, aspect = this.camera.aspect;
    const defs = [['front', f.machine, 0.76, 1.74, 0.8], ['left', f.atm, 0.5, 1.76, 0.5], ['back', f.phone, 0.55, 0.98, 0.75], ['right', f.shelf, 0.35, 1.72, 1.2]];   // [이름, 그룹, y 하한, y 상한, 가로로 꼭 보여줄 반폭(m)]
    this.poses = defs.map(([name, obj, y0, y1, hw]) => {
      obj.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(obj);
      box.min.y = Math.max(box.min.y, y0); box.max.y = Math.min(box.max.y, y1);
      const c = box.getCenter(new THREE.Vector3());
      const d = Math.max(0.5, Math.hypot(c.x - EYE.x, c.z - EYE.z) - 0.1);
      const hh = (box.max.y - box.min.y) / 2;
      let fov = THREE.MathUtils.radToDeg(2 * Math.atan(hh / (FILL * d)));
      const fovW = THREE.MathUtils.radToDeg(2 * Math.atan(hw / d / aspect));          // 세로 화면에서도 가로 hw(m) 가 들어오게
      fov = THREE.MathUtils.clamp(Math.max(fov, fovW), 40, 80);
      return { yaw: VIEWS[name].yaw, pitch: THREE.MathUtils.clamp(Math.atan2(c.y - EYE.y, d), -0.6, 0.2), fov };
    });
  }

  /** 연속 yaw 에서의 카메라 pitch/fov — 가까운 시점일수록 가중치↑ (정확히 시점 각도면 그 시점 값) */
  poseAt(yaw) {
    let wsum = 0, pitch = 0, fov = 0;
    for (const p of this.poses) {
      let dy = (yaw - p.yaw) % (Math.PI * 2);
      if (dy > Math.PI) dy -= Math.PI * 2; else if (dy < -Math.PI) dy += Math.PI * 2;
      const w = Math.pow(Math.max(0, Math.cos(dy)), 2);
      pitch += p.pitch * w; fov += p.fov * w; wsum += w;
    }
    return wsum > 0 ? { pitch: pitch / wsum, fov: fov / wsum } : { pitch: 0, fov: 55 };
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

  // ── 시점: 방 한가운데에서 90도씩 고개를 돌린다 (앞 → 왼쪽 → 뒤 → 오른쪽 → 앞 … 계속 한 바퀴) ──
  get view() { return VIEW_NAMES[((this.viewIdx % 4) + 4) % 4]; }
  /** idx: 목표 시점 번호(제한 없음). 현재 각도에서 0.35초 만에 부드럽게 */
  goIndex(idx, instant = false) {
    if (this.lockPitch) return;
    this.exitZoom(); this.closeCard();
    this.viewIdx = idx;
    const to = { yaw: idx * Math.PI / 2, pitch: 0 };
    this.dragOff = { yaw: 0, pitch: 0 };
    if (instant) { this.yaw = to.yaw; this.pitch = 0; this.anim = null; return; }
    this.anim = { t: 0, dur: VIEW_TURN, from: { yaw: this.yaw, pitch: this.pitch }, to };
  }
  setView(name, instant = false) {
    const i = VIEW_NAMES.indexOf(name); if (i < 0) return;
    const cur = Math.round(this.yaw / (Math.PI / 2));
    this.goIndex(i + 4 * Math.round((cur - i) / 4), instant);        // 가장 가까운 같은 방향
  }
  /** dir > 0: 왼쪽으로 90도, dir < 0: 오른쪽으로 90도 */
  turn(dir) {
    if (this.cine && !this.cine.allowLook) return;
    this.goIndex(this.viewIdx + dir);
  }
  facing() { return VIEWS[this.view].name; }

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
      if (p.drag && !this.fall && !this.lockPitch && (!this.cine || this.cine.allowLook)) {
        const k = 2.4 / Math.max(window.innerWidth, 400);
        const d = this.dragOff;
        d.yaw = THREE.MathUtils.clamp(d.yaw + dx * k * 1.2, -0.9, 0.9);
        d.pitch = THREE.MathUtils.clamp(d.pitch + dy * k, -0.9, 0.6);
        this.anim = null;                                  // 드래그 중에는 전환 애니메이션을 끈다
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
      else if (p.drag && (!this.cine || this.cine.allowLook)) this.releaseDrag(p.vx);
      p = null;
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', e => { this.press = null; if (p && p.drag) this.releaseDrag(0); p = null; });
    window.addEventListener('keydown', e => {
      audio.unlock();
      if (e.code === 'Space') { e.preventDefault(); if (this.cine) { this.cine.onTap && this.cine.onTap(this.cine.kind === 'title' ? 'spin:lever' : null); return; } if (this.panelOpen()) return; this.doSpin('button'); }
      if (e.code === 'ArrowLeft') this.turn(1);
      if (e.code === 'ArrowRight') this.turn(-1);
    });
  }

  /** 드래그를 놓으면: 지금 바라보는 방향에서 가장 가까운 90도 시점(살짝 튕기면 그 방향)으로 0.35초 만에 스냅 */
  releaseDrag(vx = 0) {
    const d = this.dragOff;
    const yaw = this.yaw + d.yaw + THREE.MathUtils.clamp(vx * 0.12, -0.5, 0.5);
    this.yaw += d.yaw; this.pitch += d.pitch; d.yaw = 0; d.pitch = 0;
    this.viewIdx = NaN; this.goIndex(Math.round(yaw / (Math.PI / 2)));
  }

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
    if (item.sold) { this.say('이미 팔렸다.'); return; }
    // 처음 탭하면 구매하지 않고 설명 카드. 같은 부적을 한 번 더 탭하면 구매
    if (this.card && this.card.kind === 'shop' && this.card.index === i) { this.buyFromCard(); return; }
    this.openCard({ kind: 'shop', index: i, id: item.id });
  }

  tapCharm(i) {
    const g = this.game, s = g.state;
    const ch = s.charms[i];
    if (!ch || this.busy) return;
    this.openCard({ kind: 'owned', uid: ch.uid, id: ch.id });
  }

  // ── 설명 카드: 화면 아래쪽의 낡은 종이 쪽지 ───────────────
  openCard(c) {
    this.card = c;
    document.body.classList.add('card-open');
    this.renderCard();
  }
  closeCard() {
    if (!this.card) return;
    this.card = null;
    $('#card').classList.remove('open');
    document.body.classList.remove('card-open');
  }
  buyFromCard() {
    const c = this.card, g = this.game, s = g.state;
    if (!c || c.kind !== 'shop') return;
    const item = s.shop && s.shop.stock[c.index];
    if (!item || item.sold) { this.closeCard(); return; }
    if (s.wallet < item.price || s.charms.length >= 6) { this.flashPrice(); return; }     // 돈이 모자라면 가격이 빨갛게 깜빡이고 구매 불가
    this.closeCard();
    g.buy(c.index);
  }
  flashPrice() {
    const p = $('#card-price');
    p.classList.remove('flash'); void p.offsetWidth; p.classList.add('flash');
    audio.play('click');
  }
  renderCard() {
    const c = this.card; if (!c) return;
    const g = this.game, s = g.state, def = CHARMS[c.id];
    const box = $('#card');
    const own = c.kind === 'owned' ? s.charms.find(x => x.uid === c.uid) : null;
    if (c.kind === 'owned' && !own) { this.closeCard(); return; }
    const item = c.kind === 'shop' ? (s.shop && s.shop.stock[c.index]) : null;
    if (c.kind === 'shop' && (!item || item.sold || (s.phase !== 'shop' && s.phase !== 'settle'))) { this.closeCard(); return; }
    $('#card-name').textContent = def.name + (own && own.id === 'cap' ? ` (+${own.bonus})` : '');
    $('#card-desc').textContent = def.desc;
    const price = $('#card-price');
    const acts = $('#card-actions'); acts.innerHTML = '';
    const note = $('#card-note'); note.textContent = ''; note.className = '';
    if (item) {
      const afford = s.wallet >= item.price, full = s.charms.length >= 6;
      price.innerHTML = coinify(`${item.price}¢`);
      price.className = afford ? '' : 'poor';
      const risk = g.settleRisk(item.price);
      const buy = el('button', 'cbtn buy', risk ? 'BUY ⚠' : 'BUY');
      buy.disabled = !afford || full;
      buy.onclick = () => this.buyFromCard();
      acts.appendChild(buy);
      if (!afford) note.innerHTML = coinify(`지갑 ${s.wallet}¢ — 돈이 모자란다`);
      else if (full) note.textContent = '부적 자리가 꽉 찼다 (머신 아래 부적 칸에서 버릴 수 있다)';
      else if (risk) { note.innerHTML = coinify(`⚠ 사면 지갑 ${s.wallet - item.price}¢ < 남은 빚 ${g.owed()}¢ — 즉시 게임오버` + (g.count('candle') ? ' (초 토막이 한 번 막아 준다)' : '')); note.className = 'bad'; }
      else if (g.count(item.id)) note.textContent = `이미 ${g.count(item.id)}개 보유 — 효과가 중첩된다`;
    } else {
      price.textContent = '보유 중'; price.className = 'own';
      if (own.id === 'eye') {
        const use = el('button', 'cbtn', `사용 (${s.eyeUses})`);
        use.disabled = s.eyeUses <= 0 || !!s.peek || !g.canSpin();
        use.onclick = () => { this.closeCard(); const col = g.usePeek(); if (col) this.say('유리 눈이 다음 1열을 보여준다: ' + col.map(x => SYMBOLS[x].name).join(' · ')); };
        acts.appendChild(use);
      }
      if (own.id === 'voodoo') note.textContent = `이번 라운드 보호 ${s.voodooUses}회 남음`;
      const drop = el('button', 'cbtn', '버리기');
      drop.onclick = () => { if (confirm(`${def.name}을(를) 버릴까?`)) { this.closeCard(); g.discardCharm(own.uid); } };
      acts.appendChild(drop);
    }
    const x = el('button', 'cbtn close', '✕'); x.setAttribute('aria-label', '닫기');
    x.onclick = () => this.closeCard();
    acts.appendChild(x);
    box.classList.add('open');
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
    if (this.view !== 'front') this.setView('front');                        // 머신 쪽으로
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
          reel.showShape(w); reel.addBorder(w); reel.popup('+' + fmtNum(w.amount), w.cells[Math.floor(w.cells.length / 2)]);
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
      this.hideStageText();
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
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); this.placeOverlays();
    setTimeout(() => el.classList.remove('show'), 750);
    await sleep(780);
  }

  static STAGE_TEXT = ['잭팟', '대단한 잭팟', '엄청난 잭팟', '굉장한 잭팟'];
  /** ratio = 이번 스핀 누적 당첨금 / 빚. 10% → 잭팟, 20% → 대단한, 50% → 엄청난, 100% → 굉장한(최종 단계) */
  bumpStage(ratio) {
    const st = this.stage;
    st.ratio = ratio;
    const level = ratio >= 2 ? 3 : ratio >= 1 ? 2 : ratio >= 0.5 ? 1 : ratio >= 0.2 ? 0 : -1;   // 빚의 20% 잭팟 / 50% 대단한 / 100% 엄청난 / 200% 굉장한
    if (!st.done && level >= 0) this.fx.dollyT = 0.2 * Math.min(1, ratio / 2);          // 카메라가 천천히 다가감 (최대 20%)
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

  /** 큰 글씨(잭팟 단계 / 다시!)를 릴 창 가운데에 겹쳐 놓는다 (위쪽 LED 를 가리지 않는다) — 매 프레임 화면 좌표로 투영 */
  placeOverlays() {
    const st = $('#stagetext'), ag = $('#againtext');
    if (!st.classList.contains('show') && !ag.classList.contains('show')) return;
    const m = this.machine.group, W = window.innerWidth, H = window.innerHeight;
    const pt = (x, y) => { const v = m.localToWorld(new THREE.Vector3(x, y, 0.16)).project(this.camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; };
    const [cx, cy] = pt(0, 1.25), [lx] = pt(-0.35, 1.25), [rx] = pt(0.35, 1.25), [, ty] = pt(0, 1.25 + 0.2), [, by] = pt(0, 1.25 - 0.2);
    const rw = Math.abs(rx - lx), rh = Math.abs(by - ty) / 0.4 * 0.42;
    st.style.left = cx + 'px'; st.style.top = cy + 'px'; st.style.fontSize = Math.max(22, rw / 6.6) + 'px';          // 릴 창 한가운데에 겹침
    ag.style.left = cx + 'px'; ag.style.top = (cy - rh * 0.22) + 'px'; ag.style.fontSize = Math.max(26, rw / 4.8) + 'px';
  }
  showStageText(txt) {
    const el = $('#stagetext');
    el.textContent = txt;
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); this.placeOverlays();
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
    this.dragOff = { yaw: 0, pitch: 0 }; this.setView('front', true); this.lockPitch = false;
    this.anim = { t: 0, dur: 0.8, from: { yaw: this.yaw, pitch: this.pitch }, to: { yaw: 0, pitch: -1.35 } };   // 발밑 해치를 내려다본다
    this.lockPitch = true;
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
    this.announce();
    if (this.card) this.renderCard();
  }

  /** 왼쪽 위 금액(쉼표 + 코인 아이콘, 증감 연출) / 남은 스핀 수 / 위 가운데 기한·라운드·빚 */
  updateHud() {
    const s = this.game.state;
    if (!s) return;
    const wallet = this.display ? this.display.wallet : s.wallet;
    $('#hud-info').innerHTML = `기한 ${s.deadline + 1} · 라운드 ${Math.min(s.round, 3)}/3 · 빚 ${fmtNum(Math.max(0, s.debt - s.deposited))}<span class="coin"></span>`;
    this.setMoney(wallet);
    const n = $('#hm-spins-n');
    if (n.textContent !== String(s.spinsLeft)) n.textContent = s.spinsLeft;      // 슬롯머신 LED 와 항상 같은 값(둘 다 state.spinsLeft)
    n.classList.toggle('low', s.spinsLeft <= 1 && (s.phase === 'spin' || s.phase === 'choose'));
  }
  setMoney(v) {
    if (this.moneyTarget === undefined) { this.moneyShown = v; this.moneyTarget = v; $('#hm-num').textContent = fmtNum(v); return; }
    if (v === this.moneyTarget) return;
    const up = v > this.moneyTarget; this.moneyTarget = v;
    const w = $('#hm-wallet'); w.classList.remove('up', 'down'); void w.offsetWidth; w.classList.add(up ? 'up' : 'down');       // 늘면 커졌다 돌아오며 코인 반짝 / 줄면 빨갛게 깜빡
  }
  tickMoney(dt) {
    if (this.moneyTarget === undefined || this.moneyShown === this.moneyTarget) return;
    const diff = this.moneyTarget - this.moneyShown;
    const step = Math.sign(diff) * Math.max(1, Math.abs(diff) * Math.min(1, dt * 9));      // 빠르게 카운트업/다운
    this.moneyShown = Math.abs(diff) <= Math.abs(step) ? this.moneyTarget : this.moneyShown + step;
    $('#hm-num').textContent = fmtNum(Math.round(this.moneyShown));
  }

  /** 상단 HTML 안내줄 — 3D 오브젝트에는 한글을 쓰지 않고 설명은 전부 여기에 */
  /** 지금 할 일 안내 — 화면 아래 가운데 한 곳, 상황(phase)이 바뀔 때 한 번만. LED 에 이미 나오는 정보(남은 스핀, 해골 확률)는 쓰지 않는다 */
  announce() {
    const s = this.game.state;
    if (!s || this.cine) return;
    const key = s.phase === 'choose' ? 'choose' + s.round : s.phase === 'shop' ? 'shop' + s.round : s.phase;
    if (key === this.lastGuide) return;
    this.lastGuide = key;
    if (this.busy) return;
    const text = { choose: '슬롯머신 화면에서 하나를 골라라.', shop: '선반에서 쇼핑하거나, 레버를 당겨 다음 라운드로.' }[s.phase];
    if (text) this.say(text, 'guide');
  }
  startHint(text) { this.say(text, 'guide'); this.lastGuide = 'choose' + this.game.state.round; }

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
    if (sec !== this.lastSettleSec) { this.lastSettleSec = sec; this.room.table.setCountdown(sec); }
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
    const cine = this.cine;
    // 시점: 0.35초 고개 돌리기 (연출 중에는 연출이 각도를 직접 지정)
    if (this.anim) {
      const a = this.anim; a.t += dt;
      const e = ease(Math.min(1, a.t / a.dur));
      this.yaw = a.from.yaw + (a.to.yaw - a.from.yaw) * e;
      this.pitch = a.from.pitch + (a.to.pitch - a.from.pitch) * e;
      if (a.t >= a.dur) this.anim = null;
    }
    if (cine && cine.yaw != null) { this.yaw = cine.yaw; this.anim = null; }
    if (cine && cine.pitch != null) { this.pitch = cine.pitch; this.anim = null; }
    const yaw = this.yaw + this.dragOff.yaw, pose = this.poseAt(yaw), pitch = pose.pitch + this.pitch + this.dragOff.pitch, baseFov = pose.fov;
    this.zoomK += ((this.zoomed ? 1 : 0) - this.zoomK) * (1 - Math.exp(-dt * 7));
    if (Math.abs(this.zoomK - (this.zoomed ? 1 : 0)) < 0.002) this.zoomK = this.zoomed ? 1 : 0;
    const zk = this.zoomK;
    if (zk > 0 && this.zoomPose) {               // 지급표 확대: 위치·시야각·방향을 부드럽게 섞는다
      const zp = this.zoomPose;
      this.camera.rotation.set(pitch * (1 - zk) + zp.pitch * zk, yaw * (1 - zk), 0);
      this.camera.position.copy(EYE).lerp(zp.pos, zk);
      this.camera.fov = baseFov + (zp.fov - baseFov) * zk;
    } else {
      this.camera.rotation.set(pitch, yaw, 0);
      this.camera.position.copy(EYE);
      this.camera.fov = baseFov;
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
    this.tickMoney(dt);
    this.placeOverlays();
    this.updateLight(dt, t);
    if ((this.frameN = (this.frameN || 0) + 1) % 30 === 0) this.updateOutline(true); else this.updateOutline();
    this.updateStars(dt);
    this.machine.update(dt);
    this.room.atm.update(dt);
    this.room.shelf.update(dt);
    this.room.phone.update(dt);
    this.room.trapdoor.update(dt);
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

  /** 화면 아래 가운데 한 곳에만 쓰는 안내/알림 문구. 새 문구가 생길 때 보였다가 3초 뒤 흐려진다 (sticky 면 clearSay 까지 유지) */
  say(text, kind = '', sticky = false) {
    const s = $('#sub');
    s.innerHTML = coinify(text);
    s.className = 'sub show ' + kind;
    clearTimeout(this._subT);
    if (!sticky) this._subT = setTimeout(() => s.classList.remove('show'), 3000);
  }
  clearSay() { clearTimeout(this._subT); $('#sub').classList.remove('show'); }

  panelOpen() { return $('#panel').classList.contains('open') || $('#screen').classList.contains('open'); }   // (설명 카드는 모달이 아니다)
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
      this.fall = null; this.fallY = 0; this.lockPitch = false; this.setView('front', true);
      this.camera.rotation.z = 0;
      this.room.trapdoor.setOpen(0);
      this.game.newGame();
      this.director.runIntro('short');               // 눈을 뜨는 장면부터
    };
    body.appendChild(b);
    sc.classList.add('open');
  }
}
