// ─────────────────────────────────────────────────────────────
//  효과음 — assets/sounds/<이름>.mp3 가 있으면 그걸 쓰고, 없으면 Web Audio 로 합성한다.
//  브라우저 정책상 첫 사용자 입력(탭/키)에서 unlock() 을 불러야 소리가 난다.
//  (3단계에서 배경음·심장박동 등을 여기에 더한다)
// ─────────────────────────────────────────────────────────────
import { ASSET_PATHS } from './assets.js';

let ctx = null, master = null;
const buffers = new Map();     // name -> AudioBuffer | null(파일 없음)
const loading = new Set();

export function unlock() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.45;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
  } catch (e) { /* 소리가 없어도 게임은 계속 */ }
}

// 펜타토닉 음계 — 패턴이 이어질수록 한 음씩 올라간다 (2옥타브까지)
const PENTA = [0, 2, 4, 7, 9];
export const stepToSemitone = step => { const s = Math.max(0, Math.floor(step)); return PENTA[s % 5] + 12 * Math.floor(s / 5); };
const hz = semi => 440 * Math.pow(2, (semi - 9) / 12);   // 0 = 도(C4)

function tone(freq, { dur = 0.12, type = 'square', vol = 0.18, delay = 0, slide = 0 } = {}) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.03);
}

// 합성 버전 (파일이 없을 때)
const clinkT = [], showerT = [];
const SYNTH = {
  pattern: ({ step = 0 }) => { const f = hz(stepToSemitone(step)) * 2; tone(f, { dur: 0.14, vol: 0.2 }); tone(f * 2, { dur: 0.08, type: 'triangle', vol: 0.08, delay: 0.02 }); },
  coin:    ({ step = 0 }) => { const f = 1200 + step * 90; tone(f, { dur: 0.06, type: 'square', vol: 0.08 }); tone(f * 1.5, { dur: 0.1, type: 'square', vol: 0.08, delay: 0.05 }); },
  again:   ({ step = 0 }) => { const f = hz(stepToSemitone(step + 2)); tone(f, { dur: 0.1, vol: 0.2 }); tone(f * 1.5, { dur: 0.1, vol: 0.2, delay: 0.09 }); tone(f * 2, { dur: 0.22, vol: 0.22, delay: 0.18 }); },
  stage:   ({ step = 0 }) => { const f = hz(stepToSemitone(step * 2)) ; [1, 1.25, 1.5, 2].forEach((m, i) => tone(f * m, { dur: 0.2, type: 'sawtooth', vol: 0.12, delay: i * 0.07 })); },
  flash:   () => { tone(220, { dur: 0.5, type: 'sawtooth', vol: 0.2, slide: 4 }); tone(880, { dur: 0.3, type: 'square', vol: 0.12 }); },
  tick:    ({ urgent }) => { tone(urgent ? 260 : 150, { dur: 0.05, type: 'triangle', vol: 0.24 }); tone(urgent ? 130 : 75, { dur: 0.07, type: 'sine', vol: 0.2 }); },          // 낮은 틱
  receipt: () => {                                   // ATM 영수증: 도트 프린터가 드르륵 + 마지막 땡
    for (let i = 0; i < 16; i++) tone(1500 + (i % 3) * 330, { dur: 0.022, type: 'square', vol: 0.05, delay: i * 0.04 });
    tone(1760, { dur: 0.3, type: 'sine', vol: 0.12, delay: 0.7 });
  },
  thud:    () => {                                   // "쿵" — 둔탁한 충돌
    tone(70, { dur: 0.6, type: 'sine', vol: 0.6, slide: 0.4 }); tone(140, { dur: 0.25, type: 'triangle', vol: 0.35, slide: 0.3 });
    noiseBurst(0.35, 500, 0.5);
  },
  buzz:    () => { tone(118, { dur: 0.14, type: 'sawtooth', vol: 0.12 }); tone(236, { dur: 0.06, type: 'square', vol: 0.06, delay: 0.02 }); noiseBurst(0.04, 3000, 0.15); },   // 형광등 지직
  zzit:    () => { tone(90, { dur: 0.22, type: 'sawtooth', vol: 0.16, slide: 1.8 }); tone(1400, { dur: 0.05, type: 'square', vol: 0.09, delay: 0.03 }); tone(900, { dur: 0.05, type: 'square', vol: 0.08, delay: 0.09 }); noiseBurst(0.18, 4200, 0.28); },   // 지직 (자발적 행운)
  luckup:  ({ step = 0 }) => { const f = 880 * Math.pow(2, step * 2 / 12); tone(f, { dur: 0.07, type: 'square', vol: 0.07 }); tone(f * 2, { dur: 0.08, type: 'triangle', vol: 0.06, delay: 0.05 }); },
  tik:     ({ step = 0 }) => { noiseBurst(0.035, 2200, 0.35); tone(1500 + step * 120, { dur: 0.03, type: 'square', vol: 0.1 }); tone(300, { dur: 0.05, type: 'square', vol: 0.12, delay: 0.015 }); },   // 티켓 한 장 "틱"
  tkget:   ({ step = 0 }) => { const f = 1040 * Math.pow(2, step * 3 / 12); tone(f, { dur: 0.07, type: 'square', vol: 0.08 }); tone(f * 1.5, { dur: 0.1, type: 'triangle', vol: 0.07, delay: 0.05 }); },   // 티켓이 지갑 숫자에 도착
  click:   () => { noiseBurst(0.03, 2500, 0.3); tone(900, { dur: 0.02, type: 'square', vol: 0.08 }); },
  boot:    ({ step = 0 }) => { const f = 660 * Math.pow(2, step * 4 / 12); tone(f, { dur: 0.09, type: 'square', vol: 0.12 }); tone(f * 1.5, { dur: 0.12, type: 'square', vol: 0.1, delay: 0.09 }); },
  clank:   () => { noiseBurst(0.25, 700, 0.6); tone(90, { dur: 0.3, type: 'square', vol: 0.25, slide: 0.6 }); tone(180, { dur: 0.15, type: 'square', vol: 0.15, delay: 0.05 }); },   // 해치 덜컥
  ring:    () => { for (let i = 0; i < 24; i++) tone(i % 2 ? 1250 : 1580, { dur: 0.045, type: 'square', vol: 0.07, delay: i * 0.045 }); },   // 따르르릉
  voice:   () => { const f = 95 + Math.random() * 45; tone(f, { dur: 0.06, type: 'square', vol: 0.11, slide: 0.85 }); tone(f * 2.02, { dur: 0.04, type: 'sawtooth', vol: 0.04 }); },   // 글자마다 낮은 변조음
  pickup:  () => { noiseBurst(0.05, 1800, 0.3); tone(350, { dur: 0.08, type: 'square', vol: 0.08, delay: 0.04 }); },
  hangup:  () => {                                   // "뚝" + 통화 종료음
    noiseBurst(0.04, 1200, 0.5); tone(160, { dur: 0.05, type: 'square', vol: 0.2 });
    for (let i = 0; i < 3; i++) { tone(480, { dur: 0.25, type: 'sine', vol: 0.1, delay: 0.5 + i * 0.5 }); tone(620, { dur: 0.25, type: 'sine', vol: 0.1, delay: 0.5 + i * 0.5 }); }
  },
  beep:    () => { tone(1000, { dur: 0.9, type: 'square', vol: 0.16 }); },                                              // "삐——"
  clink:   () => {                                   // 짤랑 — 초당 최대 15번, 음높이 랜덤
    const now = performance.now(); while (clinkT.length && now - clinkT[0] > 1000) clinkT.shift();
    if (clinkT.length >= 15) return; clinkT.push(now);
    const f = 1500 + Math.random() * 1300; tone(f, { dur: 0.07, type: 'square', vol: 0.05 }); tone(f * 1.5, { dur: 0.1, type: 'triangle', vol: 0.05, delay: 0.03 });
  },
  shower:  () => {                                   // 코인 쏟아짐 — 짧은 짤랑을 이어서. 자체 제한 초당 24번, 음높이 랜덤
    const now = performance.now(); while (showerT.length && now - showerT[0] > 1000) showerT.shift();
    if (showerT.length >= 24) return; showerT.push(now);
    const f = 1800 + Math.random() * 2600; tone(f, { dur: 0.045, type: 'triangle', vol: 0.03 });
    if (Math.random() < 0.3) tone(f * 1.5, { dur: 0.06, type: 'square', vol: 0.015, delay: 0.015 });
  },
  tick2:   ({ step = 0 }) => { tone(500 + step * 70, { dur: 0.035, type: 'square', vol: 0.09 }); },        // 카운트업 틱: 점점 높아짐
  whoosh:  () => { tone(500, { dur: 0.35, type: 'sawtooth', vol: 0.05, slide: 0.2 }); },
};

function playBuffer(buf, step) {
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = Math.pow(2, stepToSemitone(step) / 12);
  src.connect(master); src.start();
}

/** 효과음 재생. 파일(assets/sounds/<name>.mp3)이 있으면 그걸, 없으면 합성. opts.step = 음높이 단계 */
export function play(name, opts = {}) {
  if (!ctx) return;
  try {
    if (buffers.has(name)) {
      const b = buffers.get(name);
      if (b) return playBuffer(b, opts.step || 0);
    } else if (!loading.has(name)) {
      loading.add(name);
      fetch(ASSET_PATHS.sound(name))
        .then(r => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then(ab => ctx.decodeAudioData(ab))
        .then(b => buffers.set(name, b))
        .catch(() => buffers.set(name, null));
    }
    (SYNTH[name] || (() => {}))(opts);
  } catch (e) { /* 무시 */ }
}

// ── 지속음 (바람 / 귀 먹먹한 삐 / 변조된 웅웅거림) ──────────────
let noiseBuf = null;
function noise() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}
function noiseBurst(dur, freq, vol) {
  if (!ctx) return;
  const t0 = ctx.currentTime;
  const src = ctx.createBufferSource(); src.buffer = noise();
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t0); src.stop(t0 + dur + 0.05);
}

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

/** 멀리서 휘몰아치는 바람 — level 0..1 까지 sec 초에 걸쳐 */
export function wind(level, sec = 1) {
  if (!ctx) return;
  try {
    if (!loops.wind) {
      const src = ctx.createBufferSource(); src.buffer = noise(); src.loop = true;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.9;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.35;
      const lfoG = ctx.createGain(); lfoG.gain.value = 260;
      lfo.connect(lfoG); lfoG.connect(bp.frequency);
      const g = ctx.createGain(); g.gain.value = 0;
      src.connect(bp); bp.connect(g); g.connect(master);
      src.start(); lfo.start();
      loops.wind = { gain: g, nodes: [src, lfo], bp };
    }
    loops.wind.bp.Q.value = 0.9 - level * 0.5;
    setLoopLevel('wind', level * 1.1, sec);
  } catch (e) { /* 무시 */ }
}
export const windStop = (fade = 0.05) => stopLoop('wind', fade);

/** 귀가 먹먹한 낮은 삐— (충돌 직후) */
export function tinnitus(sec = 3) {
  if (!ctx) return;
  try {
    stopLoop('tinnitus', 0.01);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 720;
    const g = ctx.createGain(); const t0 = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.06, t0 + 0.4); g.gain.linearRampToValueAtTime(0.0001, t0 + sec);
    o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + sec + 0.1);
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
    o.connect(lp); lp.connect(g); g.connect(master);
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
    o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(master);
    o.start(); o2.start();
    loops.luckhum = { gain: g, nodes: [o, o2] };
    setLoopLevel('luckhum', 0.09, 0.5);
  } catch (e) { /* 무시 */ }
}

/** 건너뛰기 등: 지속음 전부 정지 */
export function stopAll() { Object.keys(loops).forEach(k => stopLoop(k, 0.05)); }
