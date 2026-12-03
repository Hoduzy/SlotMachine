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
import { patternSummary } from './paytable.js';
import { PATTERN_MAP } from './patterns.js';
import { evaluate } from './slot.js';
import { PS1Pipeline } from './render/ps1.js';
import { buildRoom, LAVA_Y } from './render/room.js';
import { PAPER_ROWS, PAPER_H } from './render/paytable.js';
import { ParticleLayer } from './render/particles.js';
import { setStageBypass } from './render/ps1.js';
import { fmtNum } from './render/pixfont.js';
import { ticketify as coinify } from './ticket.js';        // '¢' 코인 / '¤' 티켓 아이콘으로 바꾸는 안전한 innerHTML
import * as audio from './audio.js';
import { Director } from './intro.js';
import { iconElement } from './icons.js';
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
    this.particles = new ParticleLayer(this.pipeline); this.pipeline.overlay = this.particles;       // 화면 맨 앞 코인/불꽃 파티클 레이어
    this.camera = new THREE.PerspectiveCamera(60, 4 / 3, 0.12, 14);
    this.camera.rotation.order = 'YXZ';
    this.camera.position.copy(EYE);
    this.room = buildRoom(this.scene);
    this.machine = this.room.machine;
    this.screen = this.machine.screen;
    this.screen.onTick = (c, slow) => { if (this.busy) audio.play(slow ? 'tick2' : 'reel_spin', { step: slow ? 6 : 0 }); };
    audio.setSources({ machine: [0, 1.2, -1.38], atm: [-1.7, 1.2, 0], shelf: [1.7, 1.2, 0], phone: [0, 1, 1.7], light: [0, 2.3, 0] });
    this.redBlink = 0;

    // 시점
    this.viewIdx = 0; this.yaw = 0; this.pitch = 0; this.anim = null; this.dragOff = { yaw: 0, pitch: 0 }; this.lockPitch = false;   // 시점: 90도씩 한 바퀴 (viewIdx 는 계속 늘고 줄 수 있다), 0.35초 고개 돌리기
    this.poses = []; this.timeScale = 1;
    this.shakeT = 0; this.shakeAmp = 0;
    this.fall = null;     // 게임오버 낙하 연출
    this.flick = { light: 1, t: 0, next: 2 };
    this.flash = { color: null, t: 0 };
    this.raycaster = new THREE.Raycaster();
    this.fx = { dolly: 0, dollyT: 0, tint: 0, tintT: 0, room: 0, roomT: 0, rate: 1.2 };   // 연출 단계 효과 (카메라 접근 / 앞판 노랗게 / 방 주황빛)
    this.fountain = 0; this.beatT = null; this._fountainAcc = 0;
    this.stage = { level: 0, ratio: 0, done: false };
    this.flickRate = 1; this.tickAcc = 0; this.lastSettleSec = null; this._real = performance.now(); this._forced = null; this._refreshArm = 0;   // 정산 단계
    this.tkShown = null;      // 티켓이 ATM 에서 날아오는 동안 HUD 에 보여 줄 값 (null 이면 실제 보유량)
    this.charmView = null; this.luckBusy = false; this.heat = 0; this.heatOn = false;      // 행운 연출: 스핀 직전 부적 목록 / 열기 왜곡
    this.zoomed = false; this.zoomK = 0; this.zoomPose = null;     // 지급표 확대 시점
    this.hover = null; this.press = null; this.outlineKey = ''; this.outlineN = 0;
    this.cine = null; this.hintOverride = null;          // 타이틀·오프닝 연출 (js/intro.js)
    this.director = new Director(this, storage);

    this.bindInput();
    this.bindHud();
    window.addEventListener('resize', () => this.resize());
    this.guardInput();
    this.perf = { acc: 0, n: 0, bad: 0, low: false, cool: 0 };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { this.clock.getDelta(); this.perf.acc = 0; this.perf.n = 0; this.resize(); } });   // 돌아오면 멈춰 있던 시간을 건너뛰고 화면을 다시 맞춘다
    window.addEventListener('pageshow', () => this.resize());
    window.addEventListener('orientationchange', () => setTimeout(() => this.resize(), 200));
    this.resize();

    game.on('change', () => this.sync());
    game.on('deadlinePassed', d => {
      this.phoneTalk = false;
      if (d && d.via === 'paid') this.say('영수증이 출력된다. 빚을 모두 갚았다. 전화가 울린다.', 'good');
      else if (d && d.via === 'forced' && this._forced) this.say(`삐—. 시간 초과. ATM이 ${this._forced.owed}¢를 빼갔다. 벌금 ${this._forced.fine}¢. 전화가 울린다.`, 'bad');
      else this.say('전화가 울린다. 탁자 위 전화기를 받아라.', 'sys');
    });
    game.on('settleStart', d => { this.lastSettleSec = null; this.tickAcc = 0; this.say(`정산이다. ATM에 입금해라. 남은 빚 ${d.owed}¢.`, 'sys'); });
    game.on('settlePaid', () => { audio.play('atm_receipt'); this.shake(0.012, 0.3); });
    game.on('settleForced', d => { this._forced = d; audio.play('atm_beep'); this.shake(0.04, 0.7); this.redFlash(0.6); });
    game.on('candleSaved', () => this.candleScene());
    game.on('gameover', () => this.gameOverScene());
    game.on('roundStart', o => this.say(`라운드 ${game.state.round}. 레버나 빨간 버튼으로 스핀.`));
    game.on('buy', item => this.say(`${CHARMS[item.id].name}을(를) 샀다. -${item.price}¤`, 'good'));
    game.on('tickets', d => {                                     // 티켓 증감: 기한 통과는 ATM 에서 출력 → 날아가서 HUD 에 합쳐진다 / 그 밖엔 바로 반영
      if (d.source === 'deadline' && d.delta > 0) { this.tkShown = d.before; this.ticketPrint(d.delta); }
      else if (d.delta > 0) { this.tkShown = null; this.tkBounce(true); audio.play('tkget'); }
      else if (d.delta < 0) { this.tkShown = null; this.tkBounce(false); }
    });

    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  /** 플레이 중 브라우저 기본 동작 차단: 더블탭/핀치 줌, 길게 눌러 메뉴, 글자 선택, 당겨서 새로고침 */
  guardInput() {
    const stop = e => e.preventDefault();
    for (const t of ['gesturestart', 'gesturechange', 'gestureend', 'contextmenu', 'selectstart', 'dragstart']) document.addEventListener(t, stop, { passive: false });
    let lastEnd = 0;
    document.addEventListener('touchend', e => {                    // 사파리의 더블탭 확대
      const now = Date.now();
      if (now - lastEnd < 300 && e.target.closest && !e.target.closest('input,button,#panel,#screen')) e.preventDefault();
      lastEnd = now;
    }, { passive: false });
    document.addEventListener('touchmove', e => { if (e.touches.length > 1 || (e.target.id === 'view')) e.preventDefault(); }, { passive: false });   // 핀치 / 맨 위에서 당겨 새로고침
  }
  /** 프레임이 계속 떨어지면 (평균 < 40fps 가 3초 연속) 저사양 모드: 파티클 수와 내부 렌더 해상도를 한 단계 낮춘다 */
  watchPerf(rawDt) {
    const P = this.perf;
    if (document.hidden || rawDt > 0.5) return;                      // 백그라운드/탭 전환 직후의 긴 프레임은 무시
    P.acc += rawDt; P.n++;
    if (P.acc < 1.5) return;
    const fps = P.n / P.acc; P.acc = 0; P.n = 0;
    this.fps = fps;
    if (P.low) return;
    P.bad = fps < 40 ? P.bad + 1 : 0;
    if (P.bad >= 2) { this.setLowSpec(true); }
  }
  setLowSpec(on) {
    this.perf.low = on; this.perf.bad = 0;
    this.pipeline.setLowSpec(on); this.particles.setLowSpec(on);
    if (on) console.info('[perf] 저사양 모드');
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
    // 종이 텍스처(PAPER_ROWS 행)가 저해상도 화면에서 정확히 1:1 픽셀이 되는 거리 — 글자 획이 겹치거나 빠지지 않는다.
    // 시야각을 좁게 잡아 원근 왜곡도 줄인다.
    const fov = 22, t = Math.tan(THREE.MathUtils.degToRad(fov) / 2);
    const dist = (this.pipeline.lowH / PAPER_ROWS * PAPER_H / 2) / t;
    this.zoomPose = { pos: new THREE.Vector3(c.x, c.y, c.z + 0.012 + dist), fov, yaw: 0, pitch: 0 };
  }
  enterZoom() { if (this.busy || this.fall) return; this.zoomed = true; this.hover = null; this.say('지급표. 다시 탭하면 돌아간다.'); }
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
    else if (s.phase === 'shop') this.say('레버를 당기면 다음 라운드. 부적은 오른쪽 선반에서 산다.');
  }

  tapATM(key) {
    const g = this.game, s = g.state;
    if (this.busy) return;
    if (key === 'screen') {
      this.say(`남은 빚 ${Math.max(0, s.debt - s.deposited)}¢. 기한까지 ${this.roundsLeft()}라운드. 지갑 ${s.wallet}¢.`);
      return;
    }
    this.room.atm.press('atm:' + key);
    const amt = g.deposit(key === 'all' ? Infinity : Number(key));
    if (amt > 0) { if (s.phase !== 'phone') this.say(`입금 ${amt}¢. 남은 빚 ${Math.max(0, s.debt - s.deposited)}¢.`, 'good'); }   // 다 갚아 통과하면 영수증 메시지가 대신 나온다
    else if (s.deposited >= s.debt) this.say('이번 기한 빚은 다 갚았다.');
    else this.say('지갑이 비었다.', 'bad');
  }

  tapShop(what) {
    const g = this.game, s = g.state;
    if (this.busy) return;
    if (s.phase !== 'shop' && s.phase !== 'settle') { this.say('선반은 라운드 사이에만 열린다.'); return; }
    if (what === 'refresh') {
      const info = g.refreshInfo();
      if (g.refreshShop()) this.say(info.kind === 'pay' ? `선반을 뒤적였다. -${info.cost}¤.` : '선반을 뒤적였다. 무료.');
      else { this.say(`티켓이 모자란다. 새로고침 ${info.cost}¤.`, 'bad'); this.tkBounce(false); }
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
    if (s.tickets < item.price || s.charms.length >= 6) { this.flashPrice(c.index); return; }     // 티켓이 모자라면 가격이 빨갛게 깜빡이고 구매 불가
    this.closeCard();
    g.buy(c.index);
  }
  flashPrice(index) {
    const p = $('#card-price');
    p.classList.remove('flash'); void p.offsetWidth; p.classList.add('flash');
    if (index != null) this.room.shelf.flashPoor(index);       // 선반의 가격표도 같이 깜빡
    this.tkBounce(false);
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
      const afford = s.tickets >= item.price, full = s.charms.length >= 6;
      price.innerHTML = coinify(`${item.price}¤`);
      price.className = afford ? '' : 'poor';
      const buy = el('button', 'cbtn buy', 'BUY');
      buy.disabled = !afford || full;
      buy.onclick = () => this.buyFromCard();
      acts.appendChild(buy);
      if (!afford) note.innerHTML = coinify(`보유 티켓 ${s.tickets}¤ — 티켓이 모자란다`);
      else if (full) note.textContent = '부적 자리가 꽉 찼다 (머신 아래 부적 칸에서 버릴 수 있다)';
      else if (g.count(item.id)) note.textContent = `이미 ${g.count(item.id)}개 보유 — 효과가 중첩된다`;
    } else {
      price.textContent = '보유 중'; price.className = 'own';
      if (own.id === 'eye') {
        const use = el('button', 'cbtn', `사용 (${s.eyeUses})`);
        use.disabled = s.eyeUses <= 0 || !!s.peek || !g.canSpin();
        use.onclick = () => { this.closeCard(); const col = g.usePeek(); if (col) this.say('유리 눈이 다음 1열을 보여준다. ' + col.map(x => SYMBOLS[x].name).join(' · ')); };
        acts.appendChild(use);
      }
      if (own.id === 'voodoo') note.textContent = `이번 라운드 보호 ${s.voodooUses}회 남음`;
      const drop = el('button', 'cbtn', '버리기');
      drop.onclick = () => { if (confirm(`${def.name}을(를) 버릴까?`)) { this.closeCard(); g.discardCharm(own.uid); } };
      acts.appendChild(drop);
    }
    const x = el('button', 'cbtn close', 'X'); x.setAttribute('aria-label', '닫기');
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
        b.onclick = () => { this.closePanel(); g.acceptDeal(i); this.say('거래 성립.', 'sys'); };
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
    try { await this._doSpin(source); } finally { if (this.game.hold) this.game.endSpinHold(); }
  }
  async _doSpin(source) {
    const g = this.game, s = g.state;
    if (this.cine || this.busy || this.fall || !s) return;
    if (s.phase === 'settle') { this.say('정산 중이다. 레버는 잠겼다. ATM에 입금해라.', 'bad'); return; }   // 레버·버튼 잠김 (애니메이션도 없음)
    if (source === 'button') this.machine.pressButton(); else this.machine.pullLever();
    if (s.phase === 'shop') { g.leaveShop(); return; }
    if (s.phase === 'choose') { this.say('슬롯머신 화면에서 라운드를 골라라.'); return; }
    if (s.phase === 'phone') { this.say('전화가 울리고 있다. 뒤를 봐라.'); return; }
    if (!g.canSpin()) return;
    this.busy = true;
    this.resetFx(); this.machine.led.clearTotal();
    audio.unlock(); audio.play('lever');
    if (this.view !== 'front') this.setView('front');                        // 머신 쪽으로
    await sleep(160);
    const peeked = !!s.peek;
    const preCharms = s.charms.map(c => ({ ...c }));                      // 스핀 중 부서지는 부적(풋고추)도 연출 끝까지 명판에 보이게
    this.charmView = preCharms; this.luckBusy = true;
    this.machine.luck.setValue(g.confirmedLuck());
    g.beginSpinHold();
    const res = g.spin(source);
    this.display = { wallet: res.walletBefore };
    this.sync();
    this.screen.peekCol = null;
    this.screen.tenseCol = -1;
    this.screen.startSpin(peeked);
    const L = res.luck;
    this.heatOn = !!L && L.total >= 10; if (this.heatOn) audio.luckHum(true);
    const t0 = performance.now();
    if (L) await this.luckReveal(L, preCharms);
    await sleep(Math.max(0, 520 - (performance.now() - t0)));
    for (let c = 0; c < COLS; c++) {
      if (c === 0 && peeked) continue;
      const last = c === COLS - 1;
      if (last && res.anticipation) {
        this.screen.setSlow(c);
        this.say('…', 'sys');
        await sleep(1500);
      }
      this.screen.stopColumn(c, res.grid.map(r => r[c]), last && res.anticipation);
      audio.play('reel_stop', { step: c });
      if (L && L.cells.length) this.screen.luckFlash(L.cells.filter(([, cc]) => cc === c));      // 행운으로 덮어쓴 칸: 멈출 때 0.15초 살짝 밝게
      this.screen.tenseCol = -1;
      await sleep(last ? 260 : 190);
    }
    this.heatOn = false; audio.luckHum(false);
    this.charmView = null; this.luckBusy = false;
    await this.presentResult(res);
    this.display = null;
    g.endSpinHold();                                  // 연출이 끝난 뒤에야 결과를 저장한다
    this.busy = false;
    this.sync();
    if (g.state.roundOver) {
      await sleep(700);
      this.say('스핀이 바닥났다.');
      await sleep(600);
      g.endRound();
    }
  }

  /** 월드 좌표 → 화면 픽셀 */
  worldToScreen(v) { this.camera.updateMatrixWorld(true); const p = v.clone().project(this.camera); return [(p.x + 1) / 2 * window.innerWidth, (1 - p.y) / 2 * window.innerHeight]; }
  /** "+N" 숫자가 월드 위치에서 떠올랐다 사라진다 (행운이 오르는 것을 보여주는 팝업) */
  luckPop(text, world) {
    const [x, y] = this.worldToScreen(world);
    const d = el('div', 'luckpop', text); d.style.left = x + 'px'; d.style.top = y + 'px';
    document.body.appendChild(d); setTimeout(() => d.remove(), 900);
  }
  /**
   * 레버를 당긴 직후: 자발적 행운(8%) → 확률형 부적 순서로 확정을 보여준다.
   * LUCK 숫자가 빠르게 올라가며 반짝이고, 발동한 부적 명판은 주황으로 번쩍 + "+N" 팝업. 자발적이면 레버·기계에서 주황 불꽃 + "지직".
   */
  async luckReveal(L, pre) {
    const m = this.machine, led = m.luck;
    let cur = Math.min(15, L.base + L.always);
    led.setValue(cur);
    if (L.voluntary) {
      audio.play('zzit');
      const org = [this.worldToScreen(m.leverWorld()), this.worldToScreen(m.luckWorld()), ...this.cellsToScreen([[0, 0], [0, 4], [1, 2], [2, 0], [2, 4]])];
      this.particles.sparks(org, 70, 1.2);
      setTimeout(() => this.particles.sparks(org, 40, 1), 120);
      this.screenFlash('#ff8a1e', 0.16, 0.02, 0.2);
      this.luckPop('+' + L.voluntary, m.luckWorld());
      cur = Math.min(15, cur + L.voluntary); led.countTo(cur, 0.05);
      await sleep(340);
    }
    let k = 0;
    for (const e of L.extras) {
      const idx = pre.findIndex(c => c.uid === e.uid);
      if (idx >= 0) { m.flashPlaque(idx, 0.9); this.luckPop('+' + e.add, m.plaqueWorld(idx)); }
      audio.play('luckup', { step: k++ });
      cur = Math.min(15, cur + e.add); led.countTo(cur, 0.05);
      await sleep(300);
    }
    if (led.counting || led.value !== L.total) led.countTo(L.total, 0.04);
    for (let i = 0; i < 20 && led.counting; i++) await sleep(40);
    if (L.withered && L.withered.length) this.say('풋고추가 시들어서 부서졌다.', 'bad');
    if (L.extraSpins) this.say(`가짜 동전이 굴러 나왔다. 남은 스핀 +${L.extraSpins}`, 'good');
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
    this.stage = { level: 0, ratio: 0, done: false };
    this.fx.rate = 1.5;

    if (!nullified) {
      for (const ev of res.evaluations) {
        if (ev.k > 0) await this.againBeat(ev.k);
        const rapidSet = ev.wins.length > 1 && ev.wins.some(w => w.type === 'jackpot');       // 잭팟 보너스: 낮은 패턴은 종류별로 묶어 빠르게, 잭팟은 마지막에
        const beatList = rapidSet ? this.groupRapid(ev.wins) : ev.wins;
        for (const w of beatList) {
          const rapid = !!w._all;
          // 패턴 하나: 음(뒤로 갈수록 높아짐) → 테두리 번쩍 + 반투명 주황 도형 + 칸 위에 이름 → 잠시 뒤 당첨금이 떠오름
          const tier = w.tier || 1, anchor = this.patternAnchor(w.cells);
          if (w.type === 'jackpot') audio.play('jackpot');
          else audio.play(tier <= 2 ? 'win_small' : 'win_pattern', { step: idx, tier });
          if (rapid) { for (const x of w._all) reel.addBorder(x); } else { reel.showShape(w, 0.55); reel.addBorder(w); }
          // 코인 파티클(화면 아래로 떨어지는 쪽): 뒤쪽 패턴일수록 크게 — 지그·재그 20개, 지상·천상·눈 40개 + 약한 흔들림. 나머지는 당첨금 비례(5~19, 잭팟은 5~250)
          const prop = 5 + 150 * w.amount / debt;
          const count = tier === 4 ? 20 : tier === 5 ? 40 : tier === 6 ? prop : Math.min(19, prop);
          this.particles.burst(this.cellsToScreen(w.cells), count, 1 + Math.min(0.6, w.amount / debt) + (tier >= 4 ? 0.2 : 0));
          if (tier === 5) this.shake(0.012, 0.35);
          this.clink(Math.min(4, 1 + Math.floor(w.amount / debt * 8) + (tier >= 4 ? 1 : 0)));
          await sleep(rapid ? 70 : tier === 5 ? 340 : 230);
          reel.popup('+' + fmtNum(w.amount), anchor);
          cum += w.amount; shown += w.amount; this.display.wallet = shown; this.updateHud();
          await this.bumpStage(cum / debt);
          if (w.type === 'jackpot') this.jackpotScene();
          idx++;
          await sleep(rapid ? 110 : Math.max(360, 700 * Math.pow(0.92, idx)) * (this.stage.level >= 4 ? 0.8 : 1));   // 이어질수록 간격이 조금씩 짧아진다
        }
      }
    }
    reel.setAgain(0);
    if (res.toothBonus && !nullified) { this.say(`썩은 이빨. 해골 ${res.skulls}개, +${res.toothBonus}.`); await sleep(500); }
    if (res.skulls >= 3) {
      reel.skullHits = new Set();
      res.grid.forEach((row, r) => row.forEach((sym, c) => { if (sym === 'skull') reel.skullHits.add(r + ',' + c); }));
      audio.play('skull', { count: res.skulls }); this.skullFx(res.skulls);
      if (nullified) { this.redFlash(1.0); this.say(`해골 ${res.skulls}개. 당첨이 사라졌다.`, 'bad'); }
      else this.say(`해골 ${res.skulls}개. 부두 인형이 대신 찔렸다.`, 'good');
      await sleep(1000);
      reel.skullHits = null;
    }
    if (res.lost) {
      this.redFlash(1.2); this.shake(0.05, 0.5);
      this.say(`해골 ${res.skulls}개. 지갑의 절반 -${res.lost}¢.`, 'bad');
      // 지갑 반토막: 숫자가 줄어드는 카운트다운 + 코인이 화면 아래로 쏟아져 나간다
      const from = this.display.wallet, to = res.walletAfter, t0 = performance.now(), dur = 1100;
      for (;;) {
        const k = Math.min(1, (performance.now() - t0) / dur);
        this.display.wallet = Math.round(from + (to - from) * k); this.updateHud();
        if (Math.random() < 0.6) this.particles.rain(5 + Math.floor(k * 4));
        if (Math.random() < 0.3) audio.play('coin_rain');
        if (k >= 1) break;
        await sleep(60);
      }
    }
    this.display.wallet = res.walletAfter; this.updateHud();
    if (res.payout >= 30 || res.jackpot) this.shake(0.025 + Math.min(0.05, res.payout / 4000), 0.6);
    if (res.payout > 0) {
      // 4단계~: 당첨금이 빠르게 카운트업되며 틱 소리가 점점 빨라지고 높아진다
      if (this.stage.level >= 4) await this.countUpTotal(res.payout);
      this.endStageFx();                                         // 연출이 끝나면 1초에 걸쳐 원래의 어두운 방으로
      this.hideStageText();
      reel.setTotal(res.payout); this.machine.led.showTotal(res.payout, 2.8);   // 릴 창 가운데에 최종 합계(주황 숫자 + 코인)
      this.say(`+${fmtNum(res.payout)}¢` + (res.againCount ? ` (다시! ×${res.againCount})` : '') + (res.keyTicket ? ' · 열쇠: 무료 새로고침권 +1' : ''), 'good');
    } else { this.endStageFx(); if (!res.skulls || !nullified) this.say('꽝.'); }
    await sleep(this.stage.level >= 2 ? 1000 : 250);
    this.hideStageText();
  }

  /** 같은 종류 패턴을 하나로 묶는다 (낮은 티어부터, 잭팟은 맨 마지막). 묶음의 cells 는 합집합, amount 는 합계 */
  groupRapid(wins) {
    const jack = wins.filter(w => w.type === 'jackpot'), rest = wins.filter(w => w.type !== 'jackpot');
    const by = new Map();
    for (const w of rest) { if (!by.has(w.type)) by.set(w.type, []); by.get(w.type).push(w); }
    const groups = [...by.values()].sort((a, b) => (a[0].tier || 1) - (b[0].tier || 1)).map(list => {
      const seen = new Set(), cells = [];
      for (const w of list) for (const c of w.cells) { const k = c[0] + ',' + c[1]; if (!seen.has(k)) { seen.add(k); cells.push(c); } }
      return { ...list[0], cells, amount: list.reduce((a, w) => a + w.amount, 0), _all: list };
    });
    return [...groups, ...jack];
  }

  /** "다시!" — 큰 글씨 + 그리드 가운데 반복 횟수 카운터, 모든 패턴 테두리를 지우고 다시 보여준다 */
  async againBeat(k) {
    this.screen.clearBorders(); this.screen.setAgain(k);
    audio.play('again', { step: k });
    const el = $('#againtext');
    el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); this.placeOverlays();
    setTimeout(() => el.classList.remove('show'), 750);
    await sleep(780);
  }

  // ── 당첨 크기별 연출 단계: 한 스핀 누적 당첨금 / 현재 빚 ──────────────────
  //  0 (<10%) 테두리·숫자 팝업·코인 몇 개 / 1 (≥10%) 두근거림·LED 깜빡·코인 ~20 / 2 (≥20%, 잭팟) 체이스 라이트·큰 글씨·약한 흔들림·코인 60
  //  3 (≥50%, 대단한) 앞판 #ffc21a·빠른 체이스·글씨 색 번갈음+빛줄기·벽 주황빛·코인 분수 150 / 4 (≥100%, 엄청난) 박자 번쩍·글자 웨이브·카운트업·코인 비·펀치 줌
  //  5 (≥200%, 굉장한) 위 전부 + 0.5초 슬로모션 정적 → 노란 번쩍임 + 코인 250 폭발
  static STAGE_TEXT = { 2: '잭팟', 3: '대단한 잭팟', 4: '엄청난 잭팟', 5: '굉장한 잭팟' };
  static stageOf(ratio) { return ratio >= 2 ? 5 : ratio >= 1 ? 4 : ratio >= 0.5 ? 3 : ratio >= 0.2 ? 2 : ratio >= 0.1 ? 1 : 0; }
  async bumpStage(ratio) {
    const st = this.stage; st.ratio = ratio;
    const to = UI3D.stageOf(ratio);
    for (let n = st.level + 1; n <= to; n++) { st.level = n; await this.applyStage(n); }
    if (st.level >= 2) this.stageTextStyle();
  }
  async applyStage(n, forced = false) {
    const m = this.machine, reel = this.screen, ctr = [[this.cellsToScreen([[1, 2]])[0]]][0];
    const burst = (cnt, pw = 1.1) => this.particles.burst(this.cellsToScreen([[0, 1], [1, 2], [2, 3], [1, 0], [1, 4]]), cnt, pw);
    if (n >= 1) audio.play('stage', { step: Math.max(0, n - 1) });
    if (n >= 2) reel.startShower(n);                                          // 2단계~: 릴 창 안에서 코인이 쏟아진다 (양·시간은 단계별)
    if (n === 1) { reel.pulse = true; m.led.blink = 1e9; burst(20); }
    if (n === 2) {
      reel.chase = 14; setStageBypass(true); this.fx.dollyT = 0.04; this.fx.rate = 3;
      this.showStageText(UI3D.STAGE_TEXT[2]); this.shake(0.012, 0.5); burst(60, 1.2);
      $('#hud-money').classList.add('jack'); this.clink(5);
    }
    if (n === 3) {
      reel.chase = 30; this.fx.tintT = 1; this.fx.roomT = 1; this.fx.dollyT = 0.1; this.fountain = 150; this.fx.rate = 6;
      this.showStageText(UI3D.STAGE_TEXT[3]); this.shake(0.02, 0.6);
    }
    if (n === 4) {
      this.fx.dollyT = 0.3; this.fx.rate = 9;                                 // 펀치 줌 (곧 약간 풀린다)
      setTimeout(() => { if (this.stage.level >= 4) { this.fx.dollyT = 0.2; this.fx.rate = 2; } }, 380);
      this.showStageText(UI3D.STAGE_TEXT[4]); this.shake(0.03, 0.7);
      this.particles.rain(100); this.startBeat();
    }
    if (n === 5) {
      this.showStageText(UI3D.STAGE_TEXT[5]);
      this.timeScale = 0.12; await sleep(500); this.timeScale = 1;           // 0.5초 슬로모션 — 정적이 흐른 뒤
      this.screenFlash('#ffe11a', 1, 0.3, 1.0);                               // 화면 전체가 노랗게 터지듯 번쩍
      audio.play('flash'); this.shake(0.06, 0.9); this.particles.burst(this.cellsToScreen([[0, 0], [0, 1], [0, 2], [0, 3], [0, 4], [1, 2], [2, 2]]), 250, 1.5);
      this.clink(8);
    }
  }
  /** 큰 글씨 스타일: 3단계~ 빨강↔노랑 번갈음 + 빛줄기, 4단계~ 글자 웨이브 */
  stageTextStyle() {
    const el = $('#stagetext'), L = this.stage.level;
    el.classList.toggle('flash', L >= 3); el.classList.toggle('shine', L >= 3); el.classList.toggle('wave', L >= 4);
  }
  startBeat() {
    if (this.beatT) return;
    let i = 0;
    this.beatT = setInterval(() => { this.screenFlash(i++ % 2 ? '#ff8a1e' : '#ffb02e', 0.28, 0.02, 0.22); audio.play('click'); }, 300);   // 박자에 맞춰 번쩍
  }
  /** 전체 화면 색 번쩍: 색, 시작 투명도, 유지(초), 사라지는 시간(초) */
  screenFlash(color, a, hold, fade) {
    const el = $('#yflash');
    el.style.transition = 'none'; el.style.background = color; el.style.opacity = String(a);
    clearTimeout(this._flashT);
    this._flashT = setTimeout(() => { el.style.transition = `opacity ${fade}s ease-out`; el.style.opacity = '0'; }, Math.max(16, hold * 1000));
  }
  /** 연출 종료: 1초에 걸쳐 원래의 어두운 방과 카메라로 돌아온다 */
  endStageFx() {
    this.fx.tintT = 0; this.fx.roomT = 0; this.fx.dollyT = 0; this.fx.rate = 3;   // rate 3 ≈ 1초에 걸쳐
    this.fountain = 0; if (this.beatT) { clearInterval(this.beatT); this.beatT = null; }
    this.screen.pulse = false; this.screen.chase = 0; this.machine.led.blink = 0;
    $('#hud-money').classList.remove('jack');
    setTimeout(() => { if (this.fx.tint < 0.05) setStageBypass(false); }, 1100);
  }
  async countUpTotal(total) {
    const dur = Math.min(2200, 900 + String(total).length * 120), t0 = performance.now(); let nextTick = 0, n = 0;
    for (;;) {
      const el = performance.now() - t0, k = Math.min(1, el / dur);
      this.screen.setTotal(Math.max(1, Math.round(total * k * k)));
      if (el >= nextTick) { audio.play('tick2', { step: Math.floor(k * 14) }); nextTick = el + Math.max(30, 140 * (1 - k)); n++; }
      if (k >= 1) break;
      await sleep(16);
    }
  }
  /** 파티클 짤랑 소리 (audio 쪽에서 초당 15회로 제한, 음높이 랜덤) */
  clink(n = 1) { for (let i = 0; i < n; i++) audio.play('clink'); }
  /** 개발용: 연출 단계 n(0~5)을 강제로 발동. 콘솔에서 forceStage(5). 빚을 조정해 실제 스핀 결과가 그 단계가 되게 한다 */
  forceStage(n = 5) {
    const g = this.game, s = g.state; if (!s) return;
    if (this.view !== 'front') this.setView('front', true);
    const A = (...r) => r;
    const small = [['cherry', 'cherry', 'cherry', 'lemon', 'bell'], ['lemon', 'bell', 'key', 'gem', 'lemon'], ['bell', 'lemon', 'gem', 'bell', 'key']];       // 체리 가로 3연속 (+2)
    const mid = [['lemon', 'bell', 'key', 'gem', 'lemon'], ['gem', 'gem', 'gem', 'cherry', 'bell'], ['bell', 'lemon', 'cherry', 'bell', 'lemon']];          // 보석 가로 3연속 (+6)
    const full = Array.from({ length: 3 }, () => Array(5).fill('gem'));                                                                                    // 15칸 잭팟 (보석 6 × 10 = 60)
    const ratio = [0.02, 0.12, 0.25, 0.6, 1.2, 2.6][Math.max(0, Math.min(5, n))];
    const grid = n === 0 ? small : n === 1 ? mid : full;
    const pay = evaluate(grid, g.computeMods()).gross;                                                             // 실제 당첨금 — 빚을 이 값/비율로 맞춘다
    s.charms = s.charms.filter(c => c.id !== 'gear'); s.phase = 'spin'; s.spinsLeft = Math.max(2, s.spinsLeft); s.roundOver = false;
    s.debt = Math.max(1, Math.round(pay / ratio)); s.deposited = 0; s.wallet = Math.max(s.wallet, 10);
    g.forceNextGrid(grid); g.commit();
    return this.doSpin('button');
  }

  /** 개발용: 다음 스핀의 행운을 n(0~15)으로 강제하고 스핀. 콘솔에서 forceLuck(15) = 잭팟 */
  forceLuck(n = 15) {
    const g = this.game, s = g.state; if (!s) return;
    if (this.view !== 'front') this.setView('front', true);
    s.charms = s.charms.filter(c => c.id !== 'gear'); s.phase = 'spin'; s.spinsLeft = Math.max(2, s.spinsLeft); s.roundOver = false;
    s.deposited = 0; s.wallet = Math.max(s.wallet, 10); s.debt = Math.max(s.debt, 400);
    g.forceNextLuck(n); g.commit();
    return this.doSpin('lever');
  }

  /** 개발용: 패턴 하나를 강제로 발동 (콘솔에서 forcePattern('ground') / forcePattern('ground', 'seven', 2) 는 빚 대비 200% → 5단계). id: h v d hl hxl zig zag ground sky eye jackpot */
  forcePattern(id = 'ground', symbol = 'seven', ratio = 0.05) {
    const g = this.game, s = g.state, p = PATTERN_MAP[id]; if (!s || !p) return;
    if (this.view !== 'front') this.setView('front', true);
    const FILL = [['cherry', 'lemon', 'bell', 'gem', 'key'], ['bell', 'gem', 'key', 'cherry', 'lemon'], ['key', 'cherry', 'lemon', 'bell', 'gem']];   // 어떤 패턴도 안 만드는 바탕
    const grid = FILL.map(r => r.slice());
    for (const [r, c] of p.cells) grid[r][c] = symbol;
    s.charms = s.charms.filter(c => c.id !== 'gear'); s.phase = 'spin'; s.spinsLeft = Math.max(2, s.spinsLeft); s.roundOver = false;
    s.deposited = 0; s.wallet = Math.max(s.wallet, 10);
    s.debt = Math.max(1, Math.round(evaluate(grid, g.computeMods()).gross / ratio));                         // ratio = 당첨금/빚 (기본 5% → 0단계, 패턴 연출만 보인다)
    g.forceNextGrid(grid); g.commit();
    return this.doSpin('button');
  }

  /** 칸(행,열) 목록 → 화면 픽셀 좌표 */
  cellsToScreen(cells) {
    this.camera.updateMatrixWorld(true);
    const W = window.innerWidth, H = window.innerHeight;
    return cells.map(([r, c]) => { const v = this.machine.cellWorld(r, c).project(this.camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; });
  }

  /** 큰 글씨(잭팟 단계 / 다시!)를 릴 창 가운데에 겹쳐 놓는다 (위쪽 LED 를 가리지 않는다) — 매 프레임 화면 좌표로 투영 */
  placeOverlays() {
    const st = $('#stagetext'), ag = $('#againtext');
    if (!st.classList.contains('show') && !ag.classList.contains('show')) return;
    const m = this.machine.group, W = window.innerWidth, H = window.innerHeight;
    const pt = (x, y) => { const v = m.localToWorld(new THREE.Vector3(x, y, 0.16)).project(this.camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; };
    const [cx, cy] = pt(0, 1.25), [lx] = pt(-0.35, 1.25), [rx] = pt(0.35, 1.25), [, ty] = pt(0, 1.25 + 0.2), [, by] = pt(0, 1.25 - 0.2);
    const rw = Math.abs(rx - lx), rh = Math.abs(by - ty) / 0.4 * 0.42;
    st.style.left = cx + 'px'; st.style.top = cy + 'px'; const q = v => Math.max(32, Math.round(v / 16) * 16), sz = q(rw / (st.textContent.length > 5 ? 8.2 : 6.6)); st.style.fontSize = sz + 'px'; st.style.setProperty('--u', sz / 16 + 'px');
    ag.style.left = cx + 'px'; ag.style.top = (cy - rh * 0.22) + 'px'; const az = q(rw / 4.8); ag.style.fontSize = az + 'px'; ag.style.setProperty('--u', az / 16 + 'px');
  }
  showStageText(txt) {
    const el = $('#stagetext');
    el.innerHTML = [...txt].map((ch, i) => ch === ' ' ? '<span style="--i:' + i + '">&nbsp;</span>' : `<span style="--i:${i}" data-c="${ch}">${ch}</span>`).join('');   // 글자마다 따로 (웨이브/빛줄기)
    el.classList.remove('show', 'flash', 'shine', 'wave'); void el.offsetWidth; el.classList.add('show'); this.placeOverlays();
  }
  hideStageText() { $('#stagetext').classList.remove('show', 'flash', 'shine', 'wave'); }
  resetFx() {
    this.fx.dollyT = 0; this.fx.tintT = 0; this.fx.roomT = 0; this.fx.rate = 3; this.fountain = 0; this.timeScale = 1;
    if (this.beatT) { clearInterval(this.beatT); this.beatT = null; }
    this.screen.pulse = false; this.screen.chase = 0; this.machine.led.blink = 0; this.particles.clear();
    $('#hud-money').classList.remove('jack'); setStageBypass(false);
    this.hideStageText(); $('#againtext').classList.remove('show');
  }

  // ── 연출 ────────────────────────────────────────────────
  shake(amp, dur) { this.shakeAmp = Math.max(this.shakeAmp, amp); this.shakeT = Math.max(this.shakeT, dur); }
  redFlash(dur) { this.flash = { color: 'red', t: dur }; }
  /** 해골 3개↑: 짧은 화면 흔들림 + 릴이 붉게. 3개면 형광등이 한 번 붉게 깜빡. 5개↑는 지갑 반토막 연출(presentResult)이 이어진다 */
  skullFx(n) {
    this.shake(n >= 5 ? 0.035 : 0.02, n >= 5 ? 0.6 : 0.35);
    this.screen.redTint = 1; this.screen.dirty = true;
    if (n < 5) this.redBlink = 0.16;
  }
  jackpotScene() { this.flash = { color: 'orange', t: 2.2 }; this.machine.led.crazy = 2.5; this.shake(0.06, 1.0); this.screen.startShower(Math.max(2, this.stage.level)); }
  /** 패턴 칸들의 중심 (행, 열 — 소수). 팝업·이름 라벨이 뜨는 자리 */
  patternAnchor(cells) {
    const n = cells.length;
    return [cells.reduce((a, x) => a + x[0], 0) / n, cells.reduce((a, x) => a + x[1], 0) / n];
  }

  async candleScene() {
    this.say('바닥이 열린다. 초 토막이 타오르며 발목을 붙잡았다. 초는 재가 되었다.', 'bad');
    this.room.trapdoor.setOpen(0.35);
    this.shake(0.04, 0.6);
    await sleep(900);
    this.room.trapdoor.setOpen(0);
  }

  /**
   * 게임오버 (바닥의 진짜 구멍 → 수직 갱도 → 용암)
   *  1. 걸쇠 풀리는 소리 → 0.5초 정적 → 해치 문짝이 아래로 젖혀지며 열리고, 의자가 먼저 떨어진다
   *  2. 0.3초 동안 고개를 숙여 구멍 아래를 본다 (멀리 작은 주황빛 용암)
   *  3~6. 구멍 중심으로 수직 낙하: 중력 가속(약 2초), 시선은 계속 용암, 흔들림·시야각 확대, 바람/끓는 소리
   *  7. 용암 표면 약 1 위에서 주황 0.1초 번쩍 → 암전, 모든 소리 컷 → 1초 정적 → GAME OVER
   */
  async gameOverScene() {
    this.busy = true;
    this.closePanel();
    this.dragOff = { yaw: 0, pitch: 0 }; this.lockPitch = true; this.anim = null; this.zoomed = false;
    const pit = this.room.pit;
    pit.showChair(true);                                  // 시선 아래(화면 밖)에 의자가 원래 있던 자리
    audio.stopAll(); audio.setTension(0, 7);
    audio.play('trapdoor', { phase: 'latch' });          // 1. 금속 걸쇠가 풀린다
    await sleep(350);
    await sleep(500);                                    //    0.5초의 정적
    this.room.trapdoor.setOpen(1);                       //    해치가 아래로 열린다
    audio.play('trapdoor', { phase: 'open' });
    pit.dropChair(); pit.setActive(true);
    this.shake(0.03, 0.4);
    document.body.classList.add('falling');
    const yaw0 = this.yaw + this.dragOff.yaw, pitch0 = this.poseAt(yaw0).pitch + this.pitch;
    this.fall = { phase: 'look', t: 0, yaw: yaw0, pitch0, log: 0, done: false };
    this.camera.far = 40; this.camera.updateProjectionMatrix();
    this._fog = this._fog || { color: this.scene.fog.color.clone(), near: this.scene.fog.near, far: this.scene.fog.far };
    for (let i = 0; i < 400 && !this.fall.done; i++) await sleep(25);       // 프레임이 느려도 연출 시간(fall.t) 기준으로 끝난다
    await sleep(1000);                                   // 7. 1초 정적
    audio.restore();
    this.busy = false;
    this.showGameOver();
  }

  /** 낙하 연출 한 프레임. 카메라 위치·각도·시야각을 직접 지정한다 (용암·갱도는 월드 고정, 카메라만 움직인다) */
  updateFall(dt) {
    const f = this.fall, cam = this.camera, EYE_Y = EYE.y;
    const LOOK = 0.3, HOLD = 0.25, DROP = 2.0, DOWN = -Math.PI / 2 + 0.03;
    const endY = LAVA_Y + 1, g = 2 * (EYE_Y - endY) / (DROP * DROP);      // 2초에 용암 1 위까지 떨어지는 중력 가속도
    f.t += dt;
    let y = EYE_Y, pitch = DOWN, roll = 0, fov = this.poseAt(f.yaw).fov, sx = 0, sz = 0, v = 0;
    if (f.phase === 'look') {                            // 2. 고개를 숙인다 (0.3초) → 잠깐 멈춰 구멍 아래를 본다
      const k = Math.min(1, f.t / LOOK);
      pitch = f.pitch0 + (DOWN - f.pitch0) * ease(k);
      if (f.t >= LOOK + HOLD) { f.phase = 'drop'; f.t = 0; f.fov0 = fov; audio.wind(0.08, 0.05); }
    } else if (f.phase === 'drop') {                     // 3~6. 수직 낙하
      const t = Math.min(f.t, DROP), k = t / DROP;
      y = EYE_Y - 0.5 * g * t * t; v = g * t;
      const sp = v / (g * DROP);                         // 속도 0..1
      fov = f.fov0 + (100 - f.fov0) * Math.pow(k, 1.4);  // 시야각이 서서히 넓어진다
      const amp = 0.004 + 0.03 * sp;                      // 점점 심해지는 흔들림 (구멍 중심 근처에서만)
      sx = (Math.random() - 0.5) * amp * 2; sz = (Math.random() - 0.5) * amp * 2;
      roll = Math.sin(f.t * 9) * 0.05 * sp + (Math.random() - 0.5) * 0.02 * sp;
      pitch = DOWN + (Math.random() - 0.5) * 0.03 * sp;
      const dist = y - LAVA_Y;
      if ((f.audT = (f.audT || 0) - dt) <= 0) {          // 바람은 속도에, 끓는 소리는 용암까지 거리에 맞춰
        f.audT = 0.08;
        audio.wind(0.1 + 0.9 * sp, 0.1);
        audio.boil(Math.max(0, Math.min(1, 1 - (dist - 1) / 14)) ** 1.5, 0.1);
      }
      // 안개: 내려갈수록 검붉게, 멀리까지 (용암 빛이 벽을 물들이는 게 보이게)
      const fg = this.scene.fog; fg.near = 2 + 4 * k; fg.far = 16 + 10 * k; fg.color.setRGB(0.04 + 0.1 * k * k, 0.03 + 0.01 * k, 0.025);
      if (f.t >= f.log) { f.log += 0.4; console.log(`[fall] t=${f.t.toFixed(2)}s camY=${y.toFixed(2)} lavaY=${LAVA_Y} dist=${dist.toFixed(2)} v=${v.toFixed(1)}`); }
      if (f.t >= DROP) {                                 // 7. 닿는다: 주황 0.1초 번쩍 → 암전, 모든 소리 컷
        console.log(`[fall] hit camY=${y.toFixed(2)} dist=${dist.toFixed(2)}`);
        f.phase = 'hit'; f.t = 0;
        audio.cutAll();
        this.screenFlash('#ff8a1e', 1, 0.1, 0.01);
      }
    } else {                                             // 번쩍 뒤 암전
      y = endY; fov = 100;
      if (f.t >= 0.1 && !f.done) { this.pipeline.uniforms.uFade.value = 1; $('#yflash').style.opacity = '0'; f.done = true; }
    }
    cam.position.set(EYE.x + sx, y, EYE.z + sz);
    cam.rotation.set(pitch, f.yaw, roll);
    cam.fov = fov; cam.updateProjectionMatrix();
  }

  /** 게임오버 연출 뒤 방을 원래대로 (다시 하기) */
  resetFall() {
    this.fall = null; this.lockPitch = false;
    this.camera.far = 14; this.camera.updateProjectionMatrix();
    if (this._fog) { this.scene.fog.color.copy(this._fog.color); this.scene.fog.near = this._fog.near; this.scene.fog.far = this._fog.far; }
    this.room.trapdoor.setOpen(0, true);
    this.room.pit.showChair(false); this.room.pit.setActive(false);
    audio.boilStop(0.01); audio.restore(); audio.ambience(true);
  }

  // ── 상태 → 오브젝트 동기화 ──────────────────────────────
  roundsLeft() { const s = this.game.state; return s.phase === 'phone' ? ROUNDS_PER_DEADLINE : ROUNDS_PER_DEADLINE - this.game.roundsDone(); }

  sync() {
    const g = this.game, s = g.state;
    if (!s) return;
    const wallet = this.display ? this.display.wallet : s.wallet;
    this.machine.led.setSpins(s.spinsLeft);
    this.machine.led.setSkull(g.bustChance());          // 부적/거래로 가중치가 바뀌면 즉시 갱신
    this.machine.setCharms(this.charmView || s.charms);
    if (!this.luckBusy) this.machine.luck.setValue(g.confirmedLuck());          // 레버 전: 확정 행운(기본 + 상시 부적)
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
    audio.setTension(this.danger ? 1 : 0, s.spinsLeft);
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
    $('#hm-tk-n').textContent = this.tkShown != null ? this.tkShown : s.tickets;
    const n = $('#hm-spins-n');
    if (n.textContent !== String(s.spinsLeft)) n.textContent = s.spinsLeft;      // 슬롯머신 LED 와 항상 같은 값(둘 다 state.spinsLeft)
    n.classList.toggle('low', s.spinsLeft <= 1 && (s.phase === 'spin' || s.phase === 'choose'));
  }
  /** 티켓 아이콘: 얻으면 튕기며 반짝, 쓰거나 모자라면 잠깐 빨갛게 깜빡 */
  tkBounce(up) {
    const w = $('#hm-tickets'); w.classList.remove('up', 'down'); void w.offsetWidth; w.classList.add(up ? 'up' : 'down');
  }
  /** 기한 통과: ATM 슬롯에서 티켓이 한 장씩 "틱" 나오고, 모두 나오면 하나씩 왼쪽 위 숫자로 날아간다 */
  ticketPrint(n) {
    let left = n, got = 0;
    const done = () => { this.tkShown = null; this.updateHud(); };
    this.room.atm.printTickets(n, {
      onTick: i => audio.play('ticket', { step: i }),
      onFly: (i, world) => {
        let [x, y] = this.worldToScreen(world);
        const W = window.innerWidth, H = window.innerHeight;
        if (!(x > 0 && x < W && y > 0 && y < H)) { x = W * 0.5; y = H * 0.72; }          // ATM 이 시야 밖이면 화면 아래 가운데에서
        const tgt = $('#hm-tk').getBoundingClientRect();
        const f = document.createElement('div'); f.className = 'flytk';
        f.style.left = x + 'px'; f.style.top = y + 'px';
        document.body.appendChild(f);
        const dx = tgt.left + tgt.width / 2 - x, dy = tgt.top + tgt.height / 2 - y;
        const a = f.animate([
          { transform: 'translate(-50%,-50%) scale(1)', offset: 0 },
          { transform: `translate(calc(-50% + ${dx * 0.25}px), calc(-50% - 60px)) scale(1.2) rotate(-8deg)`, offset: 0.3 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.55)`, offset: 1 },
        ], { duration: 650, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' });
        a.onfinish = () => {
          f.remove(); got++; this.tkShown = (this.tkShown != null ? this.tkShown : this.game.state.tickets - left) + 1;
          audio.play('tkget', { step: got - 1 }); this.tkBounce(true); this.updateHud();
          if (--left <= 0) done();
        };
      },
    });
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

  // ── 프레임 ──────────────────────────────────────────────
  frame() {
    const rawDt = this.clock.getDelta();
    this.watchPerf(rawDt);
    const dt = Math.min(0.05, rawDt) * this.timeScale;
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
    this.fx.room += (this.fx.roomT - this.fx.room) * fk;
    if (this.fx.dolly > 0.0005) this.camera.position.lerp(DOLLY_FOCUS, this.fx.dolly * Math.max(0, Math.cos(this.yaw)));
    this.machine.setStage(this.fx.tint);
    if (this.shakeT > 0) {
      this.shakeT -= dt;
      const a = this.shakeAmp * Math.max(0, this.shakeT);
      this.camera.position.x += (Math.random() - 0.5) * a * 2;
      this.camera.position.y += (Math.random() - 0.5) * a * 2;
      if (this.shakeT <= 0) this.shakeAmp = 0;
    }
    if (this.fall) this.updateFall(dt);
    this.updateSettle();
    this.tickMoney(dt);
    this.placeOverlays();
    this.updateLight(dt, t);
    if ((this.frameN = (this.frameN || 0) + 1) % 30 === 0) this.updateOutline(true); else this.updateOutline();
    this.particles.update(dt);
    if (this.fountain > 0) { this._fountainAcc += dt; while (this._fountainAcc > 0.045 && this.fountain > 0) { this._fountainAcc -= 0.045; const n = Math.min(this.fountain, 4); this.fountain -= n; this.particles.burst(this.cellsToScreen([[1, 1], [1, 2], [1, 3]]), n, 1.1); if (Math.random() < 0.4) this.clink(1); } }
    this.machine.update(dt);
    audio.setListener(this.camera.position.x, this.camera.position.y, this.camera.position.z, this.camera.rotation.y); audio.update(dt);
    {                                                                         // 행운 10+ : 기계 주변 열기 왜곡 (스핀 동안만, 부드럽게 켜고 끔)
      this.heat += ((this.heatOn ? 1 : 0) - this.heat) * Math.min(1, dt * 4);
      if (this.heat > 0.01) { const [hx, hy] = this.worldToScreen(this.machine.group.localToWorld(new THREE.Vector3(0, 1.2, 0.15))); this.pipeline.setHeat(this.heat, hx / window.innerWidth, 1 - hy / window.innerHeight, 0.42); }
      else this.pipeline.setHeat(0);
    }
    {                                                                         // 코인 쏟아지는 소리: 연출 동안 이어서, 음높이 랜덤, 초당 최대 개수 제한
      const inten = this.screen.shower.intensity;
      this.showerSnd = (this.showerSnd || 0) - dt;
      if (inten > 0 && this.showerSnd <= 0) { audio.play('coin_rain'); this.showerSnd = 1 / Math.min(22, 7 + inten * 0.12); }
    }
    this.room.atm.update(dt);
    this.room.shelf.update(dt);
    this.room.phone.update(dt);
    this.room.trapdoor.update(dt);
    this.room.pit.update(dt);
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
    if (f.t > f.next) { f.burst = 0.25 + Math.random() * 0.6; f.t = 0; f.next = (3 + Math.random() * 7) / (this.flickRate * (this.danger ? 2.2 : 1)); audio.play('fluorescent_buzz'); }
    let k = 1;
    if (this.redBlink > 0) { this.redBlink -= dt; this.pipeline.setTint(0.6, 0.04, 0.02, 0.2); L.light.color.setHex(0xff2a14); L.light.intensity = L.base * 1.3; L.tubeMat.color.setHex(0xff2a14); return; }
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
    } else if (this.fx.room > 0.01) { this.pipeline.setTint(1.0, 0.56, 0.14, 0.16 * this.fx.room); color = 0xffa040; k *= 1 + 0.3 * this.fx.room; }   // 3단계~: 방 벽도 주황빛
    else this.pipeline.setTint(0, 0, 0, 0);
    L.light.color.setHex(color);
    L.light.intensity = L.base * k;
    L.tubeMat.color.setHex(k < 0.5 ? 0x2a2c26 : color);
  }

  // ── HUD (자막, 패널, 화살표) ─────────────────────────────
  bindHud() {
    $('#nav-left').addEventListener('click', e => { e.preventDefault(); this.turn(1); });
    $('#nav-right').addEventListener('click', e => { e.preventDefault(); this.turn(-1); });
    $('#btn-help').addEventListener('click', e => { e.preventDefault(); this.showRules(); });
    $('#btn-gear').addEventListener('click', e => { e.preventDefault(); audio.unlock(); this.showSettings(); });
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

  /** 설정: 효과음·배경음·UI음 볼륨 + 전체 음소거 + 크레딧 */
  showSettings() {
    this.openPanel(body => {
      body.appendChild(el('h3', null, '설정'));
      const st = audio.getSettings();
      const mk = (key, label) => {
        const row = el('label', 'vol'), n = el('b', null, Math.round(st[key] * 100) + '%');
        const r = el('input'); r.type = 'range'; r.min = 0; r.max = 100; r.step = 5; r.value = Math.round(st[key] * 100);
        r.addEventListener('input', () => { audio.setVolume(key, r.value / 100); n.textContent = r.value + '%'; });
        r.addEventListener('change', () => audio.play(key === 'ui' ? 'click' : key === 'music' ? 'fluorescent_buzz' : 'coin'));
        row.append(el('span', null, label), r, n); body.appendChild(row);
      };
      mk('sfx', '효과음'); mk('music', '배경음'); mk('ui', 'UI음');
      const mute = el('button', 'btn', st.muted ? '음소거 해제' : '전체 음소거');
      mute.addEventListener('click', () => { const m = !audio.getSettings().muted; audio.setMuted(m); mute.textContent = m ? '음소거 해제' : '전체 음소거'; });
      const cr = el('button', 'btn', 'CREDITS');
      cr.addEventListener('click', () => this.showCredits());
      const row = el('div', 'btnrow'); row.append(mute, cr); body.appendChild(row);
      body.appendChild(this.closeBtn());
    });
  }
  showCredits() {
    this.openPanel(body => {
      body.appendChild(el('h3', null, 'CREDITS'));
      const d = el('div', 'credits'); d.textContent = '불러오는 중…'; body.appendChild(d);
      fetch('assets/CREDITS.md').then(r => (r.ok ? r.text() : Promise.reject())).then(t => {
        d.innerHTML = '';
        for (const line of t.split('\n')) {
          if (/^#+\s/.test(line)) d.appendChild(el('h4', null, line.replace(/^#+\s*/, '')));
          else if (line.trim()) d.appendChild(el('div', null, line.replace(/[*`]/g, '')));
        }
      }).catch(() => { d.textContent = 'assets/CREDITS.md 를 볼 수 없다.'; });
      const back = el('button', 'btn', '뒤로'); back.addEventListener('click', () => this.showSettings());
      body.appendChild(back); body.appendChild(this.closeBtn());
    });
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
        <p>${patternSummary(m)}</p><p>높은 패턴에 포함된 낮은 패턴은 계산하지 않는다.</p>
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
  /** 이어하기 직후: 스핀이 바닥난 채 저장돼 있으면 라운드를 마무리한다 */
  async afterLoad() {
    const g = this.game, s = g.state;
    this.sync();
    if (s.phase === 'spin' && s.roundOver && s.spinsLeft === 0) { await sleep(1200); if (g.state === s && s.roundOver) { this.say('스핀이 바닥났다.'); await sleep(600); g.endRound(); } }
  }
  showStart(hasSave) { this.director.showTitle(hasSave); }

  /** 게임오버: 추락 끝의 암전 위에 "GAME OVER" 와 도달한 기한. 다시 시작하면 짧은 오프닝 (다시 떨어져 온 것처럼) */
  /** 게임오버 기록 화면: LED 전광판 스타일 기록 + 깜빡이는 PULL TO RETRY */
  showGameOver() {
    const s = this.game.state, st = s.stats;
    const best = this.storage.loadBest();
    const sc = $('#screen'), body = $('#screen-body');
    body.innerHTML = '';
    sc.classList.add('gameover');
    body.appendChild(el('h1', 'go-title', 'GAME OVER'));
    const top = Object.entries(st.patternCounts || {}).sort((a, b) => b[1] - a[1])[0];
    const fits = [];
    const row = (label, value, coin) => {                 // 값 칸: 숫자 → 간격 → 코인 아이콘 (flex, 겹치지 않음)
      const r = el('div', 'led-row'); const v = el('span', 'led-v');
      v.appendChild(el('span', 'led-n', value)); if (coin) v.appendChild(el('i', 'coin'));
      r.append(el('span', 'led-l', label), v); body.appendChild(r); fits.push(v); return r;
    };
    row('REACHED', `DEADLINE ${s.deadline + 1}`);
    row('TOTAL EARNED', fmtNum(st.totalWon), true);
    row('BEST SPIN', fmtNum(st.biggestWin), true);
    row('TOP PATTERN', top ? `${PATTERN_MAP[top[0]] ? PATTERN_MAP[top[0]].name : top[0]} ×${top[1]}` : '—');
    const ch = el('div', 'led-row led-charms');
    ch.appendChild(el('span', 'led-l', 'CHARMS'));
    const box = el('span', 'led-icons');
    if (s.charms.length) for (const c of s.charms) { const i = iconElement('charm', c.id, 1); i.title = CHARMS[c.id] ? CHARMS[c.id].name : c.id; box.appendChild(i); }
    else box.appendChild(el('span', 'led-v', '—'));
    ch.appendChild(box); body.appendChild(ch);
    if (best) body.appendChild(el('p', 'go-best', `BEST  ${best.deadline} / ${fmtNum(best.biggestWin)}`));
    const retry = el('div', 'go-retry', 'PULL TO RETRY');
    body.appendChild(retry);
    sc.classList.add('open');
    for (const v of fits) if (v.scrollWidth > v.clientWidth + 1) v.style.fontSize = '16px';    // 자리수가 많으면 칸 안에 들어오게 한 단계(16px) 줄인다
    sc.onclick = null;
    const opened = performance.now();
    const go = e => {
      if (e) e.preventDefault();
      if (performance.now() - opened < 900 || this._retrying) return;
      this._retrying = true;
      audio.unlock(); audio.play('lever');
      retry.classList.add('pulled');
      setTimeout(() => {
        sc.classList.remove('open', 'gameover'); sc.onclick = null; this._retrying = false; document.body.classList.remove('falling');
        this.resetFall(); this.setView('front', true);
        this.camera.rotation.z = 0; this.pitch = 0; this.anim = null;
        this.game.newGame();
        this.director.runIntro('short');               // 눈을 뜨는 장면부터
      }, 450);
    };
    sc.onclick = go;
  }
}
