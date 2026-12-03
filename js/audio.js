// ─────────────────────────────────────────────────────────────
//  오디오 매니저 — 게임의 모든 소리는 여기서 나간다.
//
//  · 채널 3개: sfx(효과음) / music(배경음) / ui(UI음). 채널별 볼륨 + 음소거 (설정은 localStorage 에 저장, 실패해도 무시)
//  · 소리 파일: assets/sounds/<이름>.mp3 (또는 .ogg) 가 있으면 이름으로 자동 연결, 없으면 Web Audio 합성음.
//      (정적 호스팅은 폴더 목록을 못 줘서 assets/manifest.json 에 적힌 파일만 찾는다 → 파일 추가 뒤 `npm run manifest`)
//      lever reel_spin reel_stop win_small win_pattern jackpot coin coin_rain skull ticket phone_ring phone_voice
//      atm_beep atm_receipt shop_buy trapdoor ambience_hum fluorescent_buzz heartbeat wind
//  · 브라우저 정책: 첫 터치/키 입력에서 AudioContext 를 깨운다 (아이패드는 touchend 에서). 앱이 백그라운드로 가면 멈추고 돌아오면 재개.
//  · 동시에 울리는 소리 수를 제한하고(공통 컴프레서 포함) 같은 소리의 연타 간격도 제한해서 찢어지지 않게.
//  · 배경음: 낮은 웅웅거림 + 형광등 지직거림이 항상 깔리고, 기계별로 방향(좌우 패닝)·바라보는 방향 가중치를 준다.
//    마지막 라운드에 빚이 모자라면 배경음이 점점 낮아지고 심장박동이 남은 스핀 수에 맞춰 빨라진다.
// ─────────────────────────────────────────────────────────────
import { ASSET_PATHS, hasAsset } from './assets.js';

export const CHANNELS = ['sfx', 'music', 'ui'];
export const SOUND_NAMES = ['lever', 'reel_spin', 'reel_stop', 'win_small', 'win_pattern', 'jackpot', 'coin', 'coin_rain', 'skull', 'ticket',
  'phone_ring', 'phone_voice', 'atm_beep', 'atm_receipt', 'shop_buy', 'trapdoor', 'ambience_hum', 'fluorescent_buzz', 'heartbeat', 'wind'];

// ── 설정 (localStorage) ─────────────────────────────────────
const SETTINGS_KEY = 'rockbottom.audio.v1';
const settings = { sfx: 0.8, music: 0.6, ui: 0.7, muted: false };
try {
  const raw = typeof localStorage !== 'undefined' && localStorage.getItem(SETTINGS_KEY);
  if (raw) {
    const j = JSON.parse(raw);
    for (const k of CHANNELS) if (typeof j[k] === 'number' && j[k] >= 0 && j[k] <= 1) settings[k] = j[k];
    if (typeof j.muted === 'boolean') settings.muted = j.muted;
  }
} catch (e) { /* 설정을 못 읽어도 기본값으로 */ }
function persist() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch (e) { /* 무시 */ } }
export const getSettings = () => ({ ...settings });

// ── 컨텍스트 / 채널 ─────────────────────────────────────────
let ctx = null, master = null;
const chan = {};
let bus = null, forcePlay = false, live = 0;
const MAX_LIVE = 34;                         // 동시에 울리는 발음 수 상한 (넘으면 새 효과음은 건너뜀. 중요한 소리는 force)

function applyVolumes(sec = 0.05) {
  if (!ctx) return;
  for (const k of CHANNELS) chan[k].gain.setTargetAtTime(settings.muted ? 0 : settings[k] * settings[k], ctx.currentTime, sec);
}
export function setVolume(channel, v) { if (!CHANNELS.includes(channel)) return; settings[channel] = Math.max(0, Math.min(1, v)); persist(); applyVolumes(); }
export function setMuted(m) { settings.muted = !!m; persist(); applyVolumes(); }

function build() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  master = ctx.createGain(); master.gain.value = 0.5;
  const comp = ctx.createDynamicsCompressor();            // 겹쳐도 찢어지지 않게
  comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.2;
  master.connect(comp); comp.connect(ctx.destination);
  for (const k of CHANNELS) { chan[k] = ctx.createGain(); chan[k].connect(master); }
  applyVolumes(0.01);
  return true;
}

let preloaded = false;
/** 첫 사용자 입력에서 부른다 (여러 번 불러도 안전). 컨텍스트를 만들거나 깨우고, 소리 파일을 찾아 불러온다 */
export function unlock() {
  try {
    if (!ctx && !build()) return;
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume();
    if (!preloaded) { preloaded = true; preloadFiles(); }
    if (wantAmbience && !ambienceNodes) startAmbience();
  } catch (e) { /* 소리가 없어도 게임은 계속 */ }
}
export const isRunning = () => !!ctx && ctx.state === 'running';

// 아이패드: 첫 터치(touchend)·클릭·키 입력에서 깨운다. 타이틀의 첫 탭이 그 입력.
if (typeof window !== 'undefined') {
  for (const e of ['touchend', 'pointerup', 'click', 'keydown']) window.addEventListener(e, () => { if (!ctx || ctx.state !== 'running') unlock(); }, { capture: true, passive: true });
}
// 앱 전환·화면 끄기: 백그라운드에서는 소리를 멈추고, 돌아오면 다시 재생
if (typeof document !== 'undefined') {
  const hide = () => { if (ctx && ctx.state === 'running') ctx.suspend(); };
  const show = () => { if (ctx && !document.hidden) ctx.resume(); };
  document.addEventListener('visibilitychange', () => (document.hidden ? hide() : show()));
  window.addEventListener('pagehide', hide);
  window.addEventListener('pageshow', show);
}

// ── 소리 파일 (있으면 합성 대신 사용) ───────────────────────
const buffers = new Map();
async function preloadFiles() {
  for (const name of SOUND_NAMES) {
    for (const path of [ASSET_PATHS.sound(name), ASSET_PATHS.soundOgg(name)]) {
      try {
        if (!(await hasAsset(path))) continue;
        const r = await fetch(path); if (!r.ok) continue;
        buffers.set(name, await ctx.decodeAudioData(await r.arrayBuffer()));
        break;
      } catch (e) { /* 깨진 파일은 합성으로 */ }
    }
  }
  if (wantAmbience) { stopAmbience(); startAmbience(); }      // 파일이 있으면 앰비언스도 파일로 바꿔서
}

// ── 합성 도구 ───────────────────────────────────────────────
// 펜타토닉 음계 (카운트업·행운 등 짧은 효과)
const PENTA = [0, 2, 4, 7, 9];
export const stepToSemitone = step => { const s = Math.max(0, Math.floor(step)); return PENTA[s % 5] + 12 * Math.floor(s / 5); };
const hz = semi => 440 * Math.pow(2, (semi - 9) / 12);   // 0 = 도(C4)

function out() { return bus || chan.sfx; }
function tone(freq, { dur = 0.12, type = 'square', vol = 0.18, delay = 0, slide = 0 } = {}) {
  if (!ctx || (live >= MAX_LIVE && !forcePlay)) return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(25, freq * slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(out());
  live++; o.onended = () => { live--; };
  o.start(t0); o.stop(t0 + dur + 0.03);
}
let noiseBuf = null;
function noise() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}
function noiseBurst(dur, freq, vol, { delay = 0, type = 'lowpass' } = {}) {
  if (!ctx || (live >= MAX_LIVE && !forcePlay)) return;
  const t0 = ctx.currentTime + delay;
  const src = ctx.createBufferSource(); src.buffer = noise();
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f); f.connect(g); g.connect(out());
  live++; src.onended = () => { live--; };
  src.start(t0, Math.random()); src.stop(t0 + dur + 0.05);
}

/** 화음: 등급(tier)이 높을수록 음이 많고 두꺼워진다. semi = 으뜸음의 반음 높이 (같은 스핀에서 패턴이 이어질수록 +1) */
const CHORDS = {
  1: [0, 7],
  2: [0, 4, 7],
  3: [0, 4, 7, 12],
  4: [0, 4, 7, 12, 16],
  5: [0, 4, 7, 12, 16, 19, 24],
  6: [0, 4, 7, 12, 16, 19, 24, 28],
};
function chord(semi, tier, { dur = 0.26 } = {}) {
  const iv = CHORDS[Math.max(1, Math.min(6, tier))];
  const root = hz(12 + semi);
  const v = 0.2 / Math.sqrt(iv.length);
  iv.forEach((n, i) => {
    tone(root * Math.pow(2, n / 12), { dur: dur + i * 0.015, type: i % 2 ? 'triangle' : 'square', vol: v, delay: i * 0.012 });
  });
  if (tier >= 4) tone(root / 2, { dur: dur + 0.12, type: 'sawtooth', vol: 0.12, slide: 0.98 });         // 아래를 받쳐 두껍게
  if (tier >= 5) { tone(root / 4, { dur: dur + 0.3, type: 'sine', vol: 0.3 }); noiseBurst(0.18, 5000, 0.08, { type: 'highpass' }); }
}

// 합성 버전 (파일이 없을 때)
const clinkT = [], showerT = [];
const SYNTH = {
  // 슬롯머신
  lever:       () => { noiseBurst(0.09, 1800, 0.35); tone(130, { dur: 0.16, type: 'square', vol: 0.2, slide: 0.5 }); tone(65, { dur: 0.22, type: 'sine', vol: 0.3, slide: 0.6 }); tone(240, { dur: 0.05, type: 'square', vol: 0.12, delay: 0.14 }); noiseBurst(0.05, 2600, 0.3, { delay: 0.14 }); },
  reel_spin:   () => { tone(280 + Math.random() * 90, { dur: 0.02, type: 'square', vol: 0.045 }); noiseBurst(0.012, 3200, 0.1); },
  reel_stop:   ({ step = 0 }) => { tone(95 - step * 5, { dur: 0.24, type: 'sine', vol: 0.5, slide: 0.5 }); tone(190 - step * 8, { dur: 0.1, type: 'triangle', vol: 0.22, slide: 0.6 }); noiseBurst(0.1, 700, 0.4); },
  win_small:   ({ tier = 1, step = 0 }) => chord(step, tier, { dur: 0.2 }),
  win_pattern: ({ tier = 3, step = 0 }) => chord(step, Math.max(3, tier), { dur: 0.3 }),
  jackpot:     () => {
    [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => tone(hz(12 + n), { dur: 0.22, type: 'square', vol: 0.13, delay: i * 0.07 }));
    chord(0, 6, { dur: 1.1 }); tone(55, { dur: 1.2, type: 'sine', vol: 0.5, slide: 0.7 }); noiseBurst(0.9, 6000, 0.14, { type: 'highpass' });
  },
  coin:        ({ step = 0 }) => { const f = 1200 + step * 90; tone(f, { dur: 0.06, type: 'square', vol: 0.08 }); tone(f * 1.5, { dur: 0.1, type: 'square', vol: 0.08, delay: 0.05 }); },
  coin_rain:   () => {                                   // 코인 쏟아짐 — 짧은 짤랑을 이어서. 초당 24번 제한
    const now = performance.now(); while (showerT.length && now - showerT[0] > 1000) showerT.shift();
    if (showerT.length >= 24) return; showerT.push(now);
    const f = 1800 + Math.random() * 2600; tone(f, { dur: 0.045, type: 'triangle', vol: 0.03 });
    if (Math.random() < 0.3) tone(f * 1.5, { dur: 0.06, type: 'square', vol: 0.015, delay: 0.015 });
  },
  skull:       ({ count = 3 }) => {                      // 낮은 불협화음 (해골 3개 이상). 5개 이상이면 더 낮고 길게
    const low = count >= 5;
    [[130.8, 1], [138.6, 1], [185, 1.0], [196, 0.9]].forEach(([f, k]) => tone(f * (low ? 0.5 : 1), { dur: low ? 1.3 : 0.8, type: 'sawtooth', vol: 0.13 * k, slide: 0.9 }));
    tone(low ? 41 : 55, { dur: low ? 1.4 : 0.9, type: 'sine', vol: 0.45, slide: 0.7 }); noiseBurst(low ? 0.8 : 0.4, 500, 0.3);
  },
  ticket:      ({ step = 0 }) => { noiseBurst(0.035, 2200, 0.35); tone(1500 + step * 120, { dur: 0.03, type: 'square', vol: 0.1 }); tone(300, { dur: 0.05, type: 'square', vol: 0.12, delay: 0.015 }); },   // 티켓 한 장 "틱"
  shop_buy:    () => { noiseBurst(0.06, 2400, 0.3); tone(180, { dur: 0.08, type: 'square', vol: 0.2, slide: 0.5 }); tone(1040, { dur: 0.08, type: 'square', vol: 0.1, delay: 0.07 }); tone(1560, { dur: 0.22, type: 'triangle', vol: 0.12, delay: 0.14 }); },
  // 전화 / ATM
  phone_ring:  () => { for (let i = 0; i < 24; i++) tone(i % 2 ? 1250 : 1580, { dur: 0.045, type: 'square', vol: 0.07, delay: i * 0.045 }); },
  phone_voice: () => { const f = 95 + Math.random() * 45; tone(f, { dur: 0.06, type: 'square', vol: 0.11, slide: 0.85 }); tone(f * 2.02, { dur: 0.04, type: 'sawtooth', vol: 0.04 }); },
  atm_beep:    () => { tone(1000, { dur: 0.9, type: 'square', vol: 0.16 }); },
  atm_receipt: () => {                                   // 도트 프린터가 드르륵 + 마지막 땡
    for (let i = 0; i < 16; i++) tone(1500 + (i % 3) * 330, { dur: 0.022, type: 'square', vol: 0.05, delay: i * 0.04 });
    tone(1760, { dur: 0.3, type: 'sine', vol: 0.12, delay: 0.7 });
  },
  // 방
  trapdoor:    ({ phase = 'latch' }) => {
    if (phase === 'latch') {                             // 금속 걸쇠가 풀리는 소리
      noiseBurst(0.05, 7000, 0.5, { type: 'highpass' }); tone(2000, { dur: 0.03, type: 'square', vol: 0.14 });
      tone(240, { dur: 0.14, type: 'square', vol: 0.22, slide: 0.35, delay: 0.05 }); tone(95, { dur: 0.3, type: 'square', vol: 0.3, slide: 0.6, delay: 0.1 }); noiseBurst(0.25, 900, 0.5, { delay: 0.1 });
    } else {                                             // 해치가 아래로 열린다
      tone(70, { dur: 0.8, type: 'sawtooth', vol: 0.22, slide: 0.55 }); noiseBurst(0.6, 420, 0.5); tone(46, { dur: 0.9, type: 'sine', vol: 0.5, slide: 0.7 });
    }
  },
  fluorescent_buzz: () => { noiseBurst(0.1, 5200, 0.18, { type: 'highpass' }); tone(100, { dur: 0.14, type: 'sawtooth', vol: 0.12 }); tone(200 + Math.random() * 40, { dur: 0.06, type: 'square', vol: 0.06, delay: 0.02 }); },
  heartbeat:   ({ vol = 1 }) => { tone(58, { dur: 0.13, type: 'sine', vol: 0.6 * vol, slide: 0.6 }); tone(50, { dur: 0.14, type: 'sine', vol: 0.42 * vol, slide: 0.6, delay: 0.17 }); noiseBurst(0.06, 220, 0.2 * vol); },
  // UI·기타
  again:   ({ step = 0 }) => { const f = hz(stepToSemitone(step + 2)); tone(f, { dur: 0.1, vol: 0.2 }); tone(f * 1.5, { dur: 0.1, vol: 0.2, delay: 0.09 }); tone(f * 2, { dur: 0.22, vol: 0.22, delay: 0.18 }); },
  stage:   ({ step = 0 }) => { const f = hz(stepToSemitone(step * 2)); [1, 1.25, 1.5, 2].forEach((m, i) => tone(f * m, { dur: 0.2, type: 'sawtooth', vol: 0.12, delay: i * 0.07 })); },
  flash:   () => { tone(220, { dur: 0.5, type: 'sawtooth', vol: 0.2, slide: 4 }); tone(880, { dur: 0.3, type: 'square', vol: 0.12 }); },
  tick:    ({ urgent }) => { tone(urgent ? 260 : 150, { dur: 0.05, type: 'triangle', vol: 0.24 }); tone(urgent ? 130 : 75, { dur: 0.07, type: 'sine', vol: 0.2 }); },
  thud:    () => { tone(70, { dur: 0.6, type: 'sine', vol: 0.6, slide: 0.4 }); tone(140, { dur: 0.25, type: 'triangle', vol: 0.35, slide: 0.3 }); noiseBurst(0.35, 500, 0.5); },
  buzz:    () => { tone(118, { dur: 0.14, type: 'sawtooth', vol: 0.12 }); tone(236, { dur: 0.06, type: 'square', vol: 0.06, delay: 0.02 }); noiseBurst(0.04, 3000, 0.15); },
  zzit:    () => { tone(90, { dur: 0.22, type: 'sawtooth', vol: 0.16, slide: 1.8 }); tone(1400, { dur: 0.05, type: 'square', vol: 0.09, delay: 0.03 }); tone(900, { dur: 0.05, type: 'square', vol: 0.08, delay: 0.09 }); noiseBurst(0.18, 4200, 0.28); },
  luckup:  ({ step = 0 }) => { const f = 880 * Math.pow(2, step * 2 / 12); tone(f, { dur: 0.07, type: 'square', vol: 0.07 }); tone(f * 2, { dur: 0.08, type: 'triangle', vol: 0.06, delay: 0.05 }); },
  tkget:   ({ step = 0 }) => { const f = 1040 * Math.pow(2, step * 3 / 12); tone(f, { dur: 0.07, type: 'square', vol: 0.08 }); tone(f * 1.5, { dur: 0.1, type: 'triangle', vol: 0.07, delay: 0.05 }); },
  click:   () => { noiseBurst(0.03, 2500, 0.3); tone(900, { dur: 0.02, type: 'square', vol: 0.08 }); },
  boot:    ({ step = 0 }) => { const f = 660 * Math.pow(2, step * 4 / 12); tone(f, { dur: 0.09, type: 'square', vol: 0.12 }); tone(f * 1.5, { dur: 0.12, type: 'square', vol: 0.1, delay: 0.09 }); },
  clank:   () => { noiseBurst(0.25, 700, 0.6); tone(90, { dur: 0.3, type: 'square', vol: 0.25, slide: 0.6 }); tone(180, { dur: 0.15, type: 'square', vol: 0.15, delay: 0.05 }); },
  pickup:  () => { noiseBurst(0.05, 1800, 0.3); tone(350, { dur: 0.08, type: 'square', vol: 0.08, delay: 0.04 }); },
  hangup:  () => {
    noiseBurst(0.04, 1200, 0.5); tone(160, { dur: 0.05, type: 'square', vol: 0.2 });
    for (let i = 0; i < 3; i++) { tone(480, { dur: 0.25, type: 'sine', vol: 0.1, delay: 0.5 + i * 0.5 }); tone(620, { dur: 0.25, type: 'sine', vol: 0.1, delay: 0.5 + i * 0.5 }); }
  },
  clink:   () => {                                       // 짤랑 — 초당 최대 15번, 음높이 랜덤
    const now = performance.now(); while (clinkT.length && now - clinkT[0] > 1000) clinkT.shift();
    if (clinkT.length >= 15) return; clinkT.push(now);
    const f = 1500 + Math.random() * 1300; tone(f, { dur: 0.07, type: 'square', vol: 0.05 }); tone(f * 1.5, { dur: 0.1, type: 'triangle', vol: 0.05, delay: 0.03 });
  },
  tick2:   ({ step = 0 }) => { tone(500 + step * 70, { dur: 0.035, type: 'square', vol: 0.09 }); },
  whoosh:  () => { tone(500, { dur: 0.35, type: 'sawtooth', vol: 0.05, slide: 0.2 }); },
};
// 예전 이름 → 새 이름
const ALIAS = { pattern: 'win_pattern', shower: 'coin_rain', receipt: 'atm_receipt', beep: 'atm_beep', ring: 'phone_ring', voice: 'phone_voice', tik: 'ticket' };
const CHANNEL_OF = { click: 'ui', tick2: 'ui', luckup: 'ui', tkget: 'ui', boot: 'ui', whoosh: 'ui', shop_buy: 'ui', heartbeat: 'music' };
const PRIORITY = new Set(['jackpot', 'skull', 'trapdoor', 'reel_stop', 'lever', 'atm_beep', 'phone_ring']);   // 동시 발음이 많아도 건너뛰지 않는 소리
const MIN_GAP = { reel_spin: 45, coin: 30, coin_rain: 30, clink: 25, click: 30, phone_voice: 25, tick2: 20, fluorescent_buzz: 60, heartbeat: 150 };   // 같은 소리 연타 간격(ms)
const lastAt = {};

function playBuffer(buf, opts) {
  if (live >= MAX_LIVE && !forcePlay) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const semi = opts.semi != null ? opts.semi : stepToSemitone(opts.step || 0);
  src.playbackRate.value = Math.pow(2, semi / 12);
  src.connect(out()); live++; src.onended = () => { live--; }; src.start();
}

/** 효과음 재생. opts: step(음높이 단계) · tier(패턴 등급) · count(해골 수) · phase … 파일이 있으면 파일, 없으면 합성 */
export function play(name, opts = {}) {
  if (!ctx || ctx.state !== 'running' || settings.muted) return;
  name = ALIAS[name] || name;
  const now = performance.now(), gap = MIN_GAP[name] != null ? MIN_GAP[name] : 15;
  if (now - (lastAt[name] || 0) < gap) return;
  lastAt[name] = now;
  bus = chan[CHANNEL_OF[name] || 'sfx']; forcePlay = PRIORITY.has(name);
  try {
    const b = buffers.get(name);
    if (b) playBuffer(b, opts); else (SYNTH[name] || (() => {}))(opts);
  } catch (e) { /* 무시 */ } finally { bus = null; forcePlay = false; }
}

// ── 지속음 ──────────────────────────────────────────────────
const loops = {};
function stopLoop(name, fade = 0.05) {
  const l = loops[name];
  if (!l || !ctx) return;
  const t0 = ctx.currentTime;
  try {
    l.gain.gain.cancelScheduledValues(t0);
    l.gain.gain.setValueAtTime(l.gain.gain.value, t0);
    l.gain.gain.linearRampToValueAtTime(0, t0 + Math.max(0.01, fade));
    l.nodes.forEach(n => { try { n.stop(t0 + fade + 0.05); } catch (e) { /* 무시 */ } });
  } catch (e) { /* 무시 */ }
  delete loops[name];
}
function setLoopLevel(name, level, sec) {
  const l = loops[name];
  if (!l) return;
  const t0 = ctx.currentTime;
  l.gain.gain.cancelScheduledValues(t0);
  l.gain.gain.setValueAtTime(l.gain.gain.value, t0);
  l.gain.gain.linearRampToValueAtTime(level, t0 + Math.max(0.01, sec));
}
const loopOut = k => (k === 'wind' || k === 'hum' || k === 'luckhum' ? chan.music : chan.sfx);

/** 멀리서 휘몰아치는 바람 — level 0..1 까지 sec 초에 걸쳐 (wind.mp3 가 있으면 그걸 반복) */
export function wind(level, sec = 1) {
  if (!ctx) return;
  try {
    if (!loops.wind) {
      const g = ctx.createGain(); g.gain.value = 0;
      let nodes, bp = null;
      if (buffers.get('wind')) {
        const src = ctx.createBufferSource(); src.buffer = buffers.get('wind'); src.loop = true; src.connect(g); src.start(); nodes = [src];
      } else {
        const src = ctx.createBufferSource(); src.buffer = noise(); src.loop = true;
        bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.9;
        const lfo = ctx.createOscillator(); lfo.frequency.value = 0.35;
        const lfoG = ctx.createGain(); lfoG.gain.value = 260;
        lfo.connect(lfoG); lfoG.connect(bp.frequency);
        src.connect(bp); bp.connect(g); src.start(); lfo.start(); nodes = [src, lfo];
      }
      g.connect(loopOut('wind'));
      loops.wind = { gain: g, nodes, bp };
    }
    if (loops.wind.bp) loops.wind.bp.Q.value = 0.9 - level * 0.5;
    setLoopLevel('wind', level * 1.1, sec);
  } catch (e) { /* 무시 */ }
}
export const windStop = (fade = 0.05) => stopLoop('wind', fade);

/** 용암이 끓는 소리: 낮게 웅웅거리는 노이즈 + 불규칙하게 터지는 거품. level 0..1 까지 sec 초에 걸쳐 */
export function boil(level, sec = 0.2) {
  if (!ctx) return;
  try {
    if (!loops.boil) {
      const g = ctx.createGain(); g.gain.value = 0;
      const src = ctx.createBufferSource(); src.buffer = noise(); src.loop = true;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 3;
      const am = ctx.createGain(); am.gain.value = 0.6;                          // 거품: 두 LFO 로 진폭을 불규칙하게 흔든다
      const l1 = ctx.createOscillator(); l1.type = 'square'; l1.frequency.value = 6.3;
      const l2 = ctx.createOscillator(); l2.type = 'sawtooth'; l2.frequency.value = 9.7;
      const lg = ctx.createGain(); lg.gain.value = 0.35;
      l1.connect(lg); l2.connect(lg); lg.connect(am.gain);
      src.connect(lp); lp.connect(am); am.connect(g); g.connect(chan.sfx);
      src.start(); l1.start(); l2.start();
      loops.boil = { gain: g, nodes: [src, l1, l2] };
    }
    setLoopLevel('boil', level * 1.4, sec);
  } catch (e) { /* 무시 */ }
}
export const boilStop = (fade = 0.05) => stopLoop('boil', fade);

/** 모든 소리를 즉시 끊는다 (지속음·앰비언스·이미 울리는 효과음까지). restore() 로 되돌린다 */
export function cutAll() {
  stopAll(); stopLoop('tinnitus', 0.01); ambience(false);
  if (ctx && master) { const t0 = ctx.currentTime; master.gain.cancelScheduledValues(t0); master.gain.setValueAtTime(0, t0); }
}
export function restore() {
  if (ctx && master) { const t0 = ctx.currentTime; master.gain.cancelScheduledValues(t0); master.gain.setValueAtTime(0.5, t0); }
}

/** 귀가 먹먹한 낮은 삐— (충돌 직후) */
export function tinnitus(sec = 3) {
  if (!ctx) return;
  try {
    stopLoop('tinnitus', 0.01);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 720;
    const g = ctx.createGain(); const t0 = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.06, t0 + 0.4); g.gain.linearRampToValueAtTime(0.0001, t0 + sec);
    o.connect(g); g.connect(chan.sfx); o.start(t0); o.stop(t0 + sec + 0.1);
    loops.tinnitus = { gain: g, nodes: [o] };
  } catch (e) { /* 무시 */ }
}
export const tinnitusStop = () => stopLoop('tinnitus', 0.05);

/** 전화 너머의 낮게 웅웅거리는 변조음 */
export function hum(on) {
  if (!ctx) return;
  try {
    if (!on) return stopLoop('hum', 0.3);
    if (loops.hum) return;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 62;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
    const trem = ctx.createOscillator(); trem.frequency.value = 5.5;
    const tg = ctx.createGain(); tg.gain.value = 0.03;
    const g = ctx.createGain(); g.gain.value = 0;
    const vib = ctx.createOscillator(); vib.frequency.value = 0.7;
    const vg = ctx.createGain(); vg.gain.value = 6;
    vib.connect(vg); vg.connect(o.frequency);
    trem.connect(tg); tg.connect(g.gain);
    o.connect(lp); lp.connect(g); g.connect(loopOut('hum'));
    o.start(); trem.start(); vib.start();
    loops.hum = { gain: g, nodes: [o, trem, vib] };
    setLoopLevel('hum', 0.07, 0.4);
  } catch (e) { /* 무시 */ }
}

/** 행운 10 이상 스핀 동안 기계에서 나는 낮은 웅웅 소리 */
export function luckHum(on) {
  if (!ctx) return;
  try {
    if (!on) return stopLoop('luckhum', 0.4);
    if (loops.luckhum) return;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 48;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 96.7;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240;
    const g = ctx.createGain(); g.gain.value = 0;
    o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(loopOut('luckhum'));
    o.start(); o2.start();
    loops.luckhum = { gain: g, nodes: [o, o2] };
    setLoopLevel('luckhum', 0.09, 0.5);
  } catch (e) { /* 무시 */ }
}

// ── 배경음: 기계마다 방향이 있는 웅웅거림 + 형광등 지직거림 ──────────
let wantAmbience = true, ambienceNodes = null;
let sourcePos = { machine: [0, 1.2, -1.4], atm: [-2, 1.2, 0], shelf: [2, 1.2, 0], phone: [0, 1, 2], light: [0, 2.6, 0] };
let listener = { x: 0, y: 1.3, z: 0, yaw: 0 };
const tension = { target: 0, cur: 0, spins: 7, beatT: 0 };

export function setSources(p) { sourcePos = { ...sourcePos, ...p }; if (ambienceNodes) for (const s of ambienceNodes.srcs) s.panner && setPannerPos(s.panner, sourcePos[s.key]); }
function setPannerPos(p, [x, y, z]) { try { if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z); } catch (e) { /* 무시 */ } }

/** 카메라 위치/방향(yaw, 라디안)을 알려 준다 — 매 프레임 불러도 된다 */
export function setListener(x, y, z, yaw) {
  listener = { x, y, z, yaw };
  if (!ctx) return;
  try {
    const L = ctx.listener, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    if (L.positionX) {
      L.positionX.value = x; L.positionY.value = y; L.positionZ.value = z;
      L.forwardX.value = fx; L.forwardY.value = 0; L.forwardZ.value = fz; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else { L.setPosition(x, y, z); L.setOrientation(fx, 0, fz, 0, 1, 0); }
  } catch (e) { /* 무시 */ }
}

function startAmbience() {
  if (!ctx || ambienceNodes) return;
  try {
    const nodes = [], srcs = [];
    const mkPanner = key => {
      const p = ctx.createPanner(); p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = 1; p.rolloffFactor = 0.5;
      setPannerPos(p, sourcePos[key]); return p;
    };
    const lowpass = f => { const l = ctx.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = f; return l; };
    const humBuf = buffers.get('ambience_hum'), buzzBuf = buffers.get('fluorescent_buzz');
    // 기계 셋 (슬롯머신 / ATM / 선반): 낮은 웅웅 + 약간 다른 박자
    const defs = [['machine', 55, 0.34, 220], ['atm', 50.6, 0.26, 200], ['shelf', 41, 0.12, 150], ['phone', 47, 0.08, 150]];
    const hums = [];
    for (const [key, f, base, cut] of defs) {
      const g = ctx.createGain(); g.gain.value = 0;
      const p = mkPanner(key);
      let o;
      if (humBuf) { o = ctx.createBufferSource(); o.buffer = humBuf; o.loop = true; o.playbackRate.value = f / 55; o.connect(g); }
      else {
        o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f;
        const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2.01;
        const g2 = ctx.createGain(); g2.gain.value = 0.35; o2.connect(g2);
        const lp = lowpass(cut); o.connect(lp); g2.connect(lp); lp.connect(g); o2.start(); nodes.push(o2); hums.push({ o, o2, lp, f, cut });
      }
      g.connect(p); p.connect(chan.music); o.start(); nodes.push(o);
      srcs.push({ key, gain: g, panner: p, base, cur: 0 });
    }
    // 형광등: 얇은 120Hz 웅 + 고음 지직거리는 잡음, 느리게 떨림
    const lg = ctx.createGain(); lg.gain.value = 0; const lpan = mkPanner('light');
    if (buzzBuf) { const s = ctx.createBufferSource(); s.buffer = buzzBuf; s.loop = true; s.connect(lg); s.start(); nodes.push(s); }
    else {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 120;
      const bl = lowpass(900); o.connect(bl);
      const n = ctx.createBufferSource(); n.buffer = noise(); n.loop = true;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4200;
      const ng = ctx.createGain(); ng.gain.value = 0.25; n.connect(hp); hp.connect(ng);
      const am = ctx.createOscillator(); am.frequency.value = 7.3; const amg = ctx.createGain(); amg.gain.value = 0.12;
      am.connect(amg); amg.connect(lg.gain);
      bl.connect(lg); ng.connect(lg); o.start(); n.start(); am.start(); nodes.push(o, n, am);
    }
    lg.connect(lpan); lpan.connect(chan.music);
    srcs.push({ key: 'light', gain: lg, panner: lpan, base: 0.07, cur: 0 });
    ambienceNodes = { nodes, srcs, hums };
  } catch (e) { ambienceNodes = null; }
}
function stopAmbience() {
  if (!ambienceNodes) return;
  const t0 = ctx.currentTime;
  for (const s of ambienceNodes.srcs) { try { s.gain.gain.cancelScheduledValues(t0); s.gain.gain.setTargetAtTime(0, t0, 0.1); } catch (e) { /* 무시 */ } }
  const nodes = ambienceNodes.nodes; setTimeout(() => nodes.forEach(n => { try { n.stop(); } catch (e) { /* 무시 */ } }), 600);
  ambienceNodes = null;
}
/** 배경음 켜기/끄기 (기본 켜짐) */
export function ambience(on) { wantAmbience = on; if (!ctx) return; if (on) startAmbience(); else stopAmbience(); }

/**
 * 긴장 상태: level 0..1 (마지막 라운드에 빚이 모자라면 1), spinsLeft(남은 스핀). 배경음이 점점 낮아지고 심장박동이 남은 스핀 수에 맞춰 빨라진다.
 */
export function setTension(level, spinsLeft = 7) { tension.target = Math.max(0, Math.min(1, level)); tension.spins = Math.max(1, spinsLeft); }
export const getTension = () => tension.cur;

/** 매 프레임 (dt 초): 바라보는 방향 가중치, 긴장에 따른 배경음 변화, 심장박동 */
export function update(dt) {
  if (!ctx || ctx.state !== 'running') return;
  const t0 = ctx.currentTime;
  tension.cur += (tension.target - tension.cur) * Math.min(1, dt * (tension.target > tension.cur ? 0.25 : 0.8));     // 올라갈 땐 천천히 ("점점")
  const tn = tension.cur;
  if (ambienceNodes) {
    const fx = -Math.sin(listener.yaw), fz = -Math.cos(listener.yaw);
    for (const s of ambienceNodes.srcs) {
      const [px, , pz] = sourcePos[s.key], dx = px - listener.x, dz = pz - listener.z, len = Math.hypot(dx, dz) || 1;
      const face = Math.max(0, (fx * dx + fz * dz) / len);                   // 바라보는 쪽일수록 조금 더 크게
      const target = s.base * (0.62 + 0.7 * face) * (1 - 0.45 * tn) * (s.key === 'light' ? 1 + tn * 0.5 : 1);
      s.gain.gain.setTargetAtTime(target, t0, 0.15);
    }
    for (const h of ambienceNodes.hums) {                                      // 긴장하면 음이 점점 처진다
      h.o.frequency.setTargetAtTime(h.f * (1 - 0.38 * tn), t0, 0.4); h.o2.frequency.setTargetAtTime(h.f * 2.01 * (1 - 0.38 * tn), t0, 0.4); h.lp.frequency.setTargetAtTime(h.cut * (1 - 0.5 * tn), t0, 0.4);
    }
  }
  if (tension.target > 0.05 || tn > 0.08) {                                    // 심장박동: 남은 스핀이 적을수록 빠르게
    tension.beatT -= dt;
    if (tension.beatT <= 0) {
      const urgency = 1 - Math.min(1, (tension.spins - 1) / 6);               // 7스핀 이상 0 … 1스핀 1
      tension.beatT = 1.05 - 0.6 * urgency;
      play('heartbeat', { vol: Math.min(1, tn * 1.2) });
    }
  } else tension.beatT = 0;
}

/** 건너뛰기 등: 지속음 전부 정지 (배경음은 유지) */
export function stopAll() { Object.keys(loops).forEach(k => stopLoop(k, 0.05)); }
