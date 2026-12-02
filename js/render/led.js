// 7세그먼트 LED 그리기 (캔버스). 슬롯머신 상단, ATM, 탁자 카운터에서 공용.
// 켜진 획은 "글자 레이어"(후처리 제외), 꺼진 획은 "배경 레이어"(팔레트·디더링 대상)에 따로 그린다.
export const LED_ON = '#e08a2c';      // 탁한 주황 — 방에서 가장 밝은 요소
export const LED_OFF = '#2a1a0e';     // 거의 안 보이는 어두운 갈색
export const LED_BG = '#0a0806';
export const LABEL = '#8a7a5c';       // 라벨 글자색: LED 보다 어둡게
export const CREAM = LABEL;

const SEG = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc',
  '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': '', '_': 'd',
};

/** 세그먼트 7개의 사각형 (x,y,w,h) — 전부 정수 좌표, 두께 t (기본 3px) */
function segRects(x, y, w, h, t) {
  const hh = Math.floor(h / 2);
  return {
    a: [x + t, y, w - 2 * t, t],
    b: [x + w - t, y + t, t, hh - t],
    c: [x + w - t, y + hh + 1, t, hh - t - 1],
    d: [x + t, y + h - t, w - 2 * t, t],
    e: [x, y + hh + 1, t, hh - t - 1],
    f: [x, y + t, t, hh - t],
    g: [x + t, y + hh - Math.floor(t / 2), w - 2 * t, t],
  };
}

/** 한 글자를 두 레이어로: 꺼진 획 → bg, 켜진 획 → fg */
export function drawSegCharLayers(bg, fg, ch, x, y, w, h, t = 3) {
  const lit = SEG[ch] ?? '';
  const r = segRects(x, y, w, h, t);
  for (const k of 'abcdefg') {
    const [a, b, c, d] = r[k];
    if (lit.includes(k)) { fg.fillStyle = LED_ON; fg.fillRect(a, b, c, d); }
    else { bg.fillStyle = LED_OFF; bg.fillRect(a, b, c, d); }
  }
}

/** 문자열. blank=true 면 켜진 획 없이 꺼진 획만 (깜빡임용) */
export function drawSegTextLayers(bg, fg, str, x, y, w, h, gap = 3, t = 3, blank = false) {
  for (let i = 0; i < str.length; i++) drawSegCharLayers(bg, fg, blank ? ' ' : str[i], x + i * (w + gap), y, w, h, t);
}

export const padNum = (n, w) => String(Math.max(0, Math.floor(n))).padStart(w, '0').slice(-w);
