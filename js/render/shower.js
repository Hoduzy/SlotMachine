// ─────────────────────────────────────────────────────────────
//  잭팟 코인 쏟아짐 — 슬롯머신 릴 창 "안쪽에서만".
//   · 릴 창 위쪽 가장자리 바로 위에서 코인이 계속 생겨 중력으로 떨어지고, 아래쪽 가장자리를 지나면 사라진다 (바닥에 안 쌓임).
//   · 릴 화면 캔버스에 직접 그리고 릴 창 안쪽 사각형으로 클리핑한다 → 창 밖으로는 절대 그려지지 않는다.
//     (릴 텍스처는 팔레트·디더링 후처리에서 제외된 면이라 코인이 쨍한 주황 그대로 나온다)
//   · coin_spin 4프레임을 돌려 회전. 코인마다 크기(70~130%)·낙하 속도·회전 속도·좌우 흔들림이 다르고,
//     멀리 있는 듯한 작고 어두운 코인 ~ 가까운 크고 밝은 코인을 섞어 깊이감을 준다.
//   · 동시에 최대 200개. 한 장의 캔버스에 drawImage 만 쓴다.
// ─────────────────────────────────────────────────────────────
import { getCoinSheet, onCoinChange, FRAME_W, COIN_H, FRAMES } from '../coin.js';

export const SHOWER_STAGES = {            // 단계별 지속시간(초) / 초당 생성 수
  2: { dur: 2.5, rate: 40 },
  3: { dur: 3, rate: 70 },
  4: { dur: 4, rate: 100 },
  5: { dur: 5, rate: 130 },
};
export const SHOWER_MAX = 200;
const FADE_OUT = 0.5;                      // 끝날 때 0.5초에 걸쳐 줄어들며 멈춤
const BASE = 0.75;                         // 100% 크기 = 스프라이트의 0.75배 (13x15). 70%~130% 로 변동
const SHADES = [0, 0.16, 0.34];            // 가까움 → 멀리(어두움). 너무 어두우면 검은 칸에 묻혀서 약하게

let shadeSheets = null;
onCoinChange(() => { shadeSheets = null; });
function shades() {
  if (shadeSheets) return shadeSheets;
  const src = getCoinSheet();
  shadeSheets = SHADES.map(a => {
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(src, 0, 0);
    if (a > 0) { x.globalCompositeOperation = 'source-atop'; x.fillStyle = `rgba(20,6,0,${a})`; x.fillRect(0, 0, c.width, c.height); }
    return c;
  });
  return shadeSheets;
}

export class CoinShower {
  /** bounds = 릴 창 안쪽 사각형 { x0, y0, x1, y1 } (캔버스 픽셀) */
  constructor(bounds) {
    this.b = bounds; this.coins = []; this.remain = 0; this.rate = 0; this.acc = 0;
  }
  get active() { return this.remain > 0 || this.coins.length > 0; }
  /** 현재 초당 생성량 (끝 0.5초는 줄어든다) — 효과음 세기에도 쓴다 */
  get intensity() { return this.remain > 0 ? this.rate * Math.min(1, this.remain / FADE_OUT) : 0; }
  /** stage 2~5. 이미 진행 중이면 더 센 쪽으로 합친다 */
  start(stage) {
    const s = SHOWER_STAGES[Math.max(2, Math.min(5, stage))];
    this.rate = Math.max(this.rate, s.rate); this.remain = Math.max(this.remain, s.dur);
  }
  stop() { this.coins.length = 0; this.remain = 0; this.rate = 0; this.acc = 0; }
  spawn() {
    const { x0, x1, y0 } = this.b, z = Math.sqrt(Math.random());       // z: 0 멀리 ~ 1 가까이 (가까운 쪽이 더 많이)
    const size = 0.7 + 0.6 * z * (0.7 + 0.3 * Math.random()) + (Math.random() - 0.5) * 0.1;
    const s = Math.max(0.7, Math.min(1.3, size)) * BASE, w = Math.round(FRAME_W * s), h = Math.round(COIN_H * s);
    this.coins.push({
      x0: x0 - 3 + Math.random() * (x1 - x0 + 6), y: y0 - h / 2 - Math.random() * 8,
      vy: (60 + 70 * z) * (0.8 + 0.4 * Math.random()), g: 280 + 260 * z,
      amp: 1 + Math.random() * 5, sf: 3 + Math.random() * 6, ph: Math.random() * 6.28,
      spin: 6 + Math.random() * 10, f0: Math.floor(Math.random() * FRAMES), age: 0,
      w, h, shade: z < 0.5 ? 2 : z < 0.75 ? 1 : 0,
    });
  }
  update(dt) {
    if (this.remain > 0) {
      this.acc += this.intensity * dt;
      this.remain -= dt;
      while (this.acc >= 1) { this.acc -= 1; if (this.coins.length < SHOWER_MAX) this.spawn(); }
      if (this.remain <= 0) { this.remain = 0; this.rate = 0; this.acc = 0; }
    }
    const bottom = this.b.y1;
    for (const c of this.coins) { c.age += dt; c.vy += c.g * dt; c.y += c.vy * dt; }
    this.coins = this.coins.filter(c => c.y - c.h / 2 <= bottom);
  }
  /** ctx 는 릴 화면 캔버스. 창 안쪽으로 클리핑하고, 가까운(밝은) 코인이 위에 오도록 어두운 것부터 그린다 */
  draw(ctx) {
    if (!this.coins.length) return;
    const sheets = shades(), { x0, y0, x1, y1 } = this.b;
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, y0, x1 - x0, y1 - y0); ctx.clip();
    ctx.imageSmoothingEnabled = false;
    for (let sh = 2; sh >= 0; sh--) {
      for (const c of this.coins) {
        if (c.shade !== sh) continue;
        const f = (c.f0 + Math.floor(c.age * c.spin)) % FRAMES;
        const x = Math.round(c.x0 + Math.sin(c.age * c.sf + c.ph) * c.amp - c.w / 2);
        ctx.drawImage(sheets[sh], f * FRAME_W, 0, FRAME_W, COIN_H, x, Math.round(c.y - c.h / 2), c.w, c.h);
      }
    }
    ctx.restore();
  }
}
