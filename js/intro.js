// ─────────────────────────────────────────────────────────────
//  타이틀 화면 + 오프닝 연출 (전부 3D 방 안에서, 기존 PS1 파이프라인 그대로)
//
//  ui.cine 가 있으면 UI3D 는 연출 모드:
//    cam      { pos, yaw, pitch, roll, fov } — 카메라 직접 지정 (추락 장면)
//    yaw/pitch 숫자면 의자 시점의 방향을 고정
//    light    형광등 밝기 0..1 / amb 주변광 0..1 / noFlicker 무작위 깜빡임 끄기
//    allowLook 드래그·화살표로 둘러보기 허용 / ops 노란 외곽선을 줄 액션들 / onTap(action) 탭 처리
//    hint     위쪽 안내줄 문구
//
//  오프닝(full, 약 30초): 1 암전+바람 → 2 수직갱 추락 → 3 쿵+정적+삐 → 4 눈 뜨기 → 5 형광등 →
//    6 기계 부팅 → 7 천장 해치 닫힘 → 8 전화 울림 → 9 통화 대사 → 10 정면 복귀, 게임 시작
//  짧은 오프닝(short): 4번부터, 대사는 첫 줄과 마지막 줄만. 오프닝을 한 번 끝까지 보면 다음부터 short.
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import * as audio from './audio.js';
import { SYMBOL_IDS, ROWS, COLS } from './config.js';
import { SHAFT_X } from './render/room.js';
import { VIEWS } from './views.js';

const ABORT = Symbol('abort');
const $ = s => document.querySelector(s);
const ease = k => k * k * (3 - 2 * k);

export const PHONE_LINES = [
  '일어났군.',
  '넌 빚을 졌다. 그래서 여기로 떨어졌지.',
  '기한마다 정해진 돈을 ATM에 넣어라. 기계는 저기 있다.',
  '못 갚으면, 더 아래로 떨어진다.',
  '바닥은 생각보다 깊다.',
];

export class Director {
  constructor(ui, storage) {
    this.ui = ui;
    this.storage = storage;
    this.tok = null;
    this.waiter = null;            // 탭 대기 { resolve, reject }
    this.ringTimer = null;
    this.timeScale = 1;            // 개발/캡처용: 연출 시간 배율 (1 = 정상)
    this.bindSkip();
  }
  get room() { return this.ui.room; }

  // ── 공통 ────────────────────────────────────────────────
  /** 기계들의 발광 화면 전원 (LED, 탁자 카운터, ATM, 지급표 잉크, 전화기 쪽 전구) */
  power(on) {
    const r = this.room;
    r.machine.led.setPower(on);
    r.table.setPower(on);
    r.atm.setPower(on);
    r.paytable.meshes[1].visible = on;
    r.phone.bulbLight.intensity = on ? 1.1 : 0;
  }
  setFade(v) { this.ui.pipeline.uniforms.uFade.value = v; }
  setBlur(px) { $('#view').style.filter = px > 0.05 ? `blur(${px.toFixed(2)}px)` : ''; }
  /** 눈꺼풀: 0 = 감음, 1 = 완전히 뜸 */
  setLids(k) {
    const h = ((1 - k) * 50).toFixed(2) + '%';
    $('#lid-top').style.height = h; $('#lid-bot').style.height = h;
  }
  /** 안내는 화면 아래 가운데 한 곳 — 연출 중 필요한 안내는 sticky 로 띄운다 */
  hint(text) { if (text) this.ui.say(text, 'guide', true); else this.ui.clearSay(); }
  showSkip(on) { $('#skip').classList.toggle('show', on); }

  wait(ms) {
    const tok = this.tok;
    return new Promise((res, rej) => setTimeout(() => (tok.dead ? rej(ABORT) : res()), ms * this.timeScale));
  }
  tween(ms, fn) {
    const tok = this.tok;
    return new Promise((res, rej) => {
      const t0 = performance.now();
      const f = () => {
        if (tok.dead) return rej(ABORT);
        const k = Math.min(1, (performance.now() - t0) / (ms * this.timeScale));
        fn(k);
        if (k < 1) requestAnimationFrame(f); else res();
      };
      f();
    });
  }
  /** 탭을 기다린다 (accept(action) 이 true 인 탭만) */
  waitTap(accept = () => true) {
    return new Promise((resolve, reject) => { this.waiter = { resolve, reject, accept }; });
  }
  onTap(action) {
    const w = this.waiter;
    if (w && w.accept(action)) { this.waiter = null; w.resolve(action); }
  }

  // ── 타이틀 ──────────────────────────────────────────────
  showTitle(hasSave) {
    const ui = this.ui;
    this.hasSave = hasSave;
    ui.cine = {
      kind: 'title', light: 0, amb: 0.08, noFlicker: true, allowLook: false, hint: '',
      ops: new Set(['spin:lever', ...(hasSave ? ['spin:button'] : [])]),
      onTap: a => this.titleTap(a),
    };
    document.body.classList.add('cine');
    ui.lockPitch = false; ui.setView('front', true);
    this.setFade(0); this.setBlur(0); this.setLids(1);
    this.power(false);
    this.room.hatch.setOpen(0);
    this.room.phone.setRinging(false);
    ui.screen.clearFx(); ui.particles.clear();
    ui.screen.setMode('title');
    ui.machine.setScreenGain(0.72);                 // 희미하게
    ui.machine.setContinue(hasSave);
    const best = this.storage.loadBest();
    ui.screen.bestText = best && best.deadline ? `BEST ${best.deadline} / ${String(Math.round(best.biggestWin || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}` : null;
    ui.machine.led.setBest(best);                    // 최고 기록: 전원이 꺼진 방에서 LED 만 희미하게 "BEST 4 / 12,345"
    if (best && best.deadline) ui.machine.led.setPower(true);
    ui.updateOutline(true);
  }

  async titleTap(action) {
    if (this.starting) return;
    if (action === 'spin:lever') {
      this.starting = true;
      const ui = this.ui;
      ui.cine.ops = new Set();
      ui.machine.pullLever();
      audio.unlock(); audio.play('whoosh');
      // 릴이 한 번 돌다가 화면이 꺼진다
      ui.screen.setMode('reels');
      ui.screen.startSpin();
      await new Promise(r => setTimeout(r, 900));
      for (let c = 0; c < COLS; c++) {
        ui.screen.stopColumn(c, Array.from({ length: ROWS }, () => SYMBOL_IDS[Math.floor(Math.random() * 6)]));
        audio.play('click');
        await new Promise(r => setTimeout(r, 120));
      }
      await new Promise(r => setTimeout(r, 450));
      ui.screen.setMode('dark'); audio.play('click');
      ui.machine.setContinue(false); ui.machine.led.setBest(null);
      this.starting = false;
      ui.game.newGame();
      this.runIntro(this.storage.introSeen() ? 'short' : 'full');
    } else if (action === 'spin:button' && this.hasSave) {
      this.continueSave();
    }
  }

  /** 이어하기: 오프닝 없이 저장된 지점부터 */
  continueSave() {
    const ui = this.ui;
    ui.machine.pressButton(); ui.machine.led.setBest(null);
    audio.unlock(); audio.play('boot', { step: 2 });
    if (!ui.game.loadState(this.storage.load())) { ui.game.newGame(); this.runIntro(this.storage.introSeen() ? 'short' : 'full'); return; }
    this.room.hatch.setOpen(0);
    this.endCine();
    ui.say('다시 그 방이다. 하던 곳부터.');
    ui.afterLoad();
  }

  // ── 오프닝 ──────────────────────────────────────────────
  async runIntro(kind = 'full') {
    const ui = this.ui, room = this.room, g = ui.game;
    if (this.tok) this.tok.dead = true;
    const tok = this.tok = { dead: false, kind };
    this.kind = kind;
    const sp = kind === 'short' ? 0.6 : 1;           // 짧은 오프닝은 4~7번도 빨리
    ui.cine = { kind: 'intro', light: 0, amb: 0, noFlicker: true, allowLook: false, ops: new Set(), hint: '', onTap: a => this.onTap(a) };
    document.body.classList.add('cine');
    ui.closePanel(); ui.resetFx();
    ui.screen.setMode('dark'); ui.machine.setScreenGain(1); ui.machine.setContinue(false); ui.machine.led.setBest(null);
    this.power(false);
    room.hatch.setOpen(1);
    room.phone.setRinging(false);
    room.trapdoor.setOpen(0);
    this.setBlur(0); this.setLids(1);
    this.showSkip(true);
    try {
      if (kind === 'full') {
        // 1. 완전한 암전 (2초), 멀리서 바람이 휘몰아치며 점점 커짐
        this.setFade(1);
        audio.wind(0.12, 0.05); audio.wind(0.55, 2);
        await this.wait(2000);

        // 2. 수직갱 추락 (1.5초): 콘크리트 벽이 화면 위에서 아래로 스쳐 지나간다 (몸이 뒤집혀 떨어지는 중)
        const sh = room.shaft;
        sh.group.visible = true;
        const cam = { pos: new THREE.Vector3(SHAFT_X, sh.height - 4, 0), yaw: 0, pitch: 0.15, roll: Math.PI, fov: 78 };
        ui.cine.cam = cam;
        this.setFade(0);
        audio.wind(1, 0.4);
        ui.shake(0.05, 1.7);
        await this.tween(1500, k => {
          cam.pos.y = sh.height - 4 - (sh.height - 14) * (0.35 * k + 0.65 * k * k);
          cam.roll = Math.PI + Math.sin(k * 17) * 0.18;
          cam.yaw = k * 1.4;
          cam.pos.x = SHAFT_X + Math.sin(k * 9) * 0.12;
        });

        // 3. 쿵 — 암전, 흔들림, 3초 정적 속 낮은 삐—
        sh.group.visible = false;
        ui.cine.cam = null;
        this.setFade(1);
        audio.windStop(0.02);
        audio.play('thud');
        ui.shake(0.09, 0.7);
        audio.tinnitus(3.4);
        await this.wait(3000);
      }

      // 4. 눈을 뜬다: 의자에 앉아 고개를 숙인 시점, 눈꺼풀이 두 번 깜빡이다 열리고 흐릿함이 걷힌다
      ui.cine.yaw = 0; ui.cine.pitch = -0.95;
      ui.cine.light = 0; ui.cine.amb = 0.16;
      this.setLids(0); this.setBlur(9);
      this.setFade(0);
      await this.wait(400 * sp);
      await this.tween(380, k => this.setLids(0.32 * ease(k)));
      await this.tween(240, k => this.setLids(0.32 * (1 - k)));
      await this.wait(420 * sp);
      await this.tween(420, k => this.setLids(0.58 * ease(k)));
      await this.tween(200, k => this.setLids(0.58 - 0.5 * k));
      await this.wait(260 * sp);
      const lift = this.tween(2800 * sp, k => { ui.cine.pitch = -0.95 * (1 - ease(k)); });
      await this.tween(700, k => this.setLids(0.08 + 0.92 * ease(k)));
      await this.tween(2000, k => this.setBlur(9 * (1 - k)));            // 2초에 걸쳐 초점이 맞는다
      await lift;

      // 5. 천장 형광등이 지직거리며 세 번 깜빡인 뒤 켜짐
      await this.wait(500 * sp);
      for (let i = 0; i < 3; i++) {
        ui.cine.light = 0.9; audio.play('buzz');
        await this.wait(70 + i * 40);
        ui.cine.light = 0;
        await this.wait((380 - i * 80) * sp);
      }
      ui.cine.light = 1; audio.play('buzz');
      await this.tween(500, k => { ui.cine.amb = 0.16 + 0.84 * k; });

      // 6. 기계 부팅: 슬롯머신 LED "8888888" → "0", 탁자 카운터, ATM 화면 차례로. ATM 에 첫 빚이 깜빡임
      await this.wait(500 * sp);
      room.machine.led.setTest(true); room.machine.led.setPower(true); audio.play('boot', { step: 0 });
      await this.wait(800 * sp);
      room.machine.led.setTest(false); audio.play('click');
      ui.screen.setMode('choose', g.roundOptions());
      await this.wait(450 * sp);
      room.table.setPower(true); audio.play('boot', { step: 1 });
      await this.wait(350 * sp);
      // 왼쪽(약 38°) ATM 쪽으로 고개를 돌리면 화면이 켜지고 첫 빚(baseDebt(0))이 깜빡인다
      await this.tween(800 * sp, k => { ui.cine.yaw = VIEWS.left.yaw * ease(k); });
      room.atm.setPower(true); audio.play('boot', { step: 2 });
      room.atm.blink(2.6);
      room.paytable.meshes[1].visible = true; room.phone.bulbLight.intensity = 1.1;
      await this.wait(1800 * sp);
      await this.tween(800 * sp, k => { ui.cine.yaw = VIEWS.left.yaw * (1 - ease(k)); });

      // 7. 천장을 올려다본다: 방금 떨어진 해치가 덜컥 닫힌다. 다시 정면
      await this.tween(1000 * sp, k => { ui.cine.pitch = 1.35 * ease(k); });
      await this.wait(350 * sp);
      await this.tween(220, k => room.hatch.setOpen(1 - k * k));
      audio.play('clank'); ui.shake(0.05, 0.45);
      await this.wait(700 * sp);
      await this.tween(900 * sp, k => { ui.cine.pitch = 1.35 * (1 - ease(k)); });

      // 8. 탁자 위 전화기가 울린다 — 둘러보기 허용, 뒤쪽 버튼 깜빡임, 전화기에 노란 외곽선
      ui.cine.pitch = null; ui.cine.yaw = null;
      ui.cine.allowLook = true;
      ui.cine.ops = new Set(['phone']);
      room.phone.setRinging(true);
      audio.play('ring');
      this.ringTimer = setInterval(() => audio.play('ring'), 2200);
      this.hint('전화를 받아라.');
      document.body.classList.add('cine-look');
      const navT = setInterval(() => { const b = ui.view !== 'back'; $('#nav-left').classList.toggle('blink', b); $('#nav-right').classList.toggle('blink', b); }, 200);   // 전화기는 뒤쪽 — 어느 쪽으로 돌려도 닿는다
      const reHint = setInterval(() => this.hint('전화를 받아라.'), 7000);      // 안내는 3초 뒤 흐려지므로 가끔 다시 띄운다
      try { await this.waitTap(a => a === 'phone'); } finally { clearInterval(navT); clearInterval(reHint); $('#nav-left').classList.remove('blink'); $('#nav-right').classList.remove('blink'); }
      clearInterval(this.ringTimer); this.ringTimer = null;

      // 9. 통화: 변조된 웅웅거림 + 한 글자씩 타이핑(글자마다 삐). 탭하면 다음 대사
      room.phone.setRinging(false);
      ui.cine.ops = new Set(); ui.cine.allowLook = false;
      document.body.classList.remove('cine-look');
      ui.cine.yaw = Math.round(ui.yaw / (Math.PI * 2)) * Math.PI * 2 + Math.PI;   // 뒤쪽(전화기) 고정
      ui.cine.pitch = 0;
      this.hint('');
      audio.play('pickup');
      await this.wait(500);
      audio.hum(true);
      const lines = kind === 'full' ? PHONE_LINES : [PHONE_LINES[0], PHONE_LINES[PHONE_LINES.length - 1]];
      const box = $('#dialog'), txt = $('#dialog-text');
      box.classList.add('show');
      for (const line of lines) {
        await this.typeLine(txt, line);
        $('#dialog-next').classList.add('show');
        await this.waitTap();
        $('#dialog-next').classList.remove('show');
        audio.play('click');
      }
      box.classList.remove('show');
      audio.hum(false);
      audio.play('hangup');                              // "뚝" + 통화 종료음
      await this.wait(1900);

      // 10. 정면 슬롯머신으로 복귀, 게임 시작
      ui.cine.yaw = null; ui.cine.pitch = null;
      ui.setView('front');
      await this.wait(700);
      this.storage.markIntroSeen();                      // 끝까지 봤다 → 다음부터 짧은 오프닝
      this.endCine();
      ui.startHint('라운드 1. 슬롯머신 화면에서 하나를 골라라.');
    } catch (e) {
      if (e !== ABORT) throw e;
    }
  }

  /** 한 글자씩 타이핑 (글자마다 짧은 삐). 타이핑 중 탭하면 그 줄을 바로 다 보여준다 */
  async typeLine(node, text) {
    node.textContent = '';
    let full = false;
    this.waiter = { accept: () => true, resolve: () => { full = true; }, reject: () => {} };
    for (const ch of text) {
      if (this.tok.dead) throw ABORT;
      if (full) { node.textContent = text; break; }
      node.textContent += ch;
      if (ch !== ' ' && ch !== '.' && ch !== ',') audio.play('voice');
      await this.wait(ch === ' ' ? 60 : ch === '.' || ch === ',' ? 260 : 75);
    }
    node.textContent = text;
    this.waiter = null;
  }

  /** 오프닝 종료 → 일반 게임 */
  endCine() {
    const ui = this.ui;
    ui.cine = null;
    this.showSkip(false);
    document.body.classList.remove('cine', 'cine-look');
    $('#dialog').classList.remove('show');
    $('#nav-left').classList.remove('blink'); $('#nav-right').classList.remove('blink');
    if (this.ringTimer) { clearInterval(this.ringTimer); this.ringTimer = null; }
    this.setFade(0); this.setBlur(0); this.setLids(1);
    this.power(true);
    this.room.shaft.group.visible = false;
    ui.machine.setScreenGain(1); ui.machine.setContinue(false);
    ui.lockPitch = false; ui.setView('front', true);
    ui.sync();
    ui.updateOutline(true);
  }

  // ── 건너뛰기: 길게 누르면(1초) 전화 대사가 끝난 상태로 ──────
  skip() {
    if (!this.ui.cine || this.ui.cine.kind !== 'intro') return;
    if (this.tok) this.tok.dead = true;
    if (this.waiter) { const w = this.waiter; this.waiter = null; try { w.reject(ABORT); } catch (e) { /* 무시 */ } }
    audio.stopAll();
    audio.play('hangup');
    const ui = this.ui;
    this.room.hatch.setOpen(0);
    this.room.phone.setRinging(false);
    this.endCine();
    ui.startHint('라운드 1. 슬롯머신 화면에서 하나를 골라라.');
  }

  bindSkip() {
    const btn = $('#skip'), fill = $('#skip-fill');
    let t0 = 0, raf = 0;
    const stop = () => { cancelAnimationFrame(raf); raf = 0; fill.style.width = '0%'; };
    const loop = () => {
      const k = Math.min(1, (performance.now() - t0) / 1000);
      fill.style.width = (k * 100).toFixed(1) + '%';
      if (k >= 1) { stop(); this.skip(); return; }
      raf = requestAnimationFrame(loop);
    };
    btn.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); audio.unlock(); t0 = performance.now(); if (!raf) raf = requestAnimationFrame(loop); });
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) btn.addEventListener(ev, stop);
    btn.addEventListener('contextmenu', e => e.preventDefault());
  }
}
