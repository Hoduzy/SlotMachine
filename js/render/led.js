// 7세그먼트 LED 그리기 (캔버스). 슬롯머신 상단, ATM, 탁자 카운터에서 공용.
export const LED_ON = '#ff8a1e';
export const LED_OFF = '#2a1406';

const SEG = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc',
  '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': '', '_': 'd',
  'A': 'abcefg', 'E': 'adefg', 'P': 'abefg', 'S': 'afgcd', 'L': 'def', 'r': 'eg', 'n': 'ceg', 'o': 'cdeg', 'C': 'adef', 'b': 'cdefg', 'd': 'bcdeg', 't': 'defg', 'U': 'bcdef', 'H': 'bcefg',
};

/** 한 글자: 셀 (x,y,w,h), 두께 t */
export function drawSegChar(ctx, ch, x, y, w, h, t = 2, on = LED_ON, off = LED_OFF) {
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

export function drawSegText(ctx, str, x, y, w, h, gap = 2, t = 2, on, off) {
  for (let i = 0; i < str.length; i++) drawSegChar(ctx, str[i], x + i * (w + gap), y, w, h, t, on, off);
}

export const padNum = (n, w) => String(Math.max(0, Math.floor(n))).padStart(w, '0').slice(-w);
