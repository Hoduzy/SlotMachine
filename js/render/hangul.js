// ─────────────────────────────────────────────────────────────
//  한글 한 줄을 임계값으로 찍어서 픽셀 글자처럼 만든다 (도트 폰트에 한글이 없어서).
//  결과는 캐시되는 작은 캔버스 (글자색 + 바깥 1px 외곽선). 릴 화면의 패턴 이름 라벨용.
// ─────────────────────────────────────────────────────────────
const FONT = px => `bold ${px}px "Apple SD Gothic Neo","Malgun Gothic","Noto Sans CJK KR","Noto Sans KR",sans-serif`;
const cache = new Map();

export function hangulSprite(text, px, fill = '#ffb02e', edge = '#3a1200') {
  const key = text + '|' + px + '|' + fill + '|' + edge;
  if (cache.has(key)) return cache.get(key);
  const t = document.createElement('canvas'), tc = t.getContext('2d');
  tc.font = FONT(px);
  const w = Math.ceil(tc.measureText(text).width) + 2, h = px + 4;
  t.width = w; t.height = h;
  tc.font = FONT(px); tc.textBaseline = 'top'; tc.fillStyle = '#000'; tc.fillText(text, 1, 1);
  const d = tc.getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas'); out.width = w + 4; out.height = h + 4;
  const o = out.getContext('2d');
  const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 90;
  o.fillStyle = edge;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) o.fillRect(x + 2 + i, y + 2 + j, 1, 1);
  o.fillStyle = fill;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (on(x, y)) o.fillRect(x + 2, y + 2, 1, 1);
  cache.set(key, out);
  return out;
}
