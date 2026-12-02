// 7세그먼트 LED 그리기 (캔버스). 슬롯머신 상단, ATM, 탁자 카운터에서 공용.
// 꺼진 세그먼트는 거의 보이지 않을 만큼만 어둡게 칠해서 "8" 처럼 겹쳐 보이지 않게 한다.
export const LED_ON = '#ff9a2e';
export const LED_OFF = '#140a05';
export const LED_BG = '#0a0806';
export const CREAM = '#f2e6c8';

const SEG = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc',
  '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': '', '_': 'd',
};

/** 한 글자: 셀 (x,y,w,h), 세그먼트 두께 t (기본 3px) — 전부 정수 좌표 */
export function drawSegChar(ctx, ch, x, y, w, h, t = 3, on = LED_ON, off = LED_OFF) {
  const lit = SEG[ch] ?? '';
  const hh = Math.floor(h / 2);
  const segs = {
    a: [x + t, y, w - 2 * t, t],
    b: [x + w - t, y + t, t, hh - t],
    c: [x + w - t, y + hh + 1, t, hh - t - 1],
    d: [x + t, y + h - t, w - 2 * t, t],
    e: [x, y + hh + 1, t, hh - t - 1],
    f: [x, y + t, t, hh - t],
    g: [x + t, y + hh - Math.floor(t / 2), w - 2 * t, t],
  };
  for (const k of 'abcdefg') {
    ctx.fillStyle = lit.includes(k) ? on : off;
    const [a, b, c, d] = segs[k];
    ctx.fillRect(a, b, c, d);
  }
}

export function drawSegText(ctx, str, x, y, w, h, gap = 3, t = 3, on, off) {
  for (let i = 0; i < str.length; i++) drawSegChar(ctx, str[i], x + i * (w + gap), y, w, h, t, on, off);
}

export const padNum = (n, w) => String(Math.max(0, Math.floor(n))).padStart(w, '0').slice(-w);
