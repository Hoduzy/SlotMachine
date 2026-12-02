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
  beep:    () => { tone(1000, { dur: 0.9, type: 'square', vol: 0.16 }); },                                              // "삐——"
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
