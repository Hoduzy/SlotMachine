# 원본 큰 코인 이미지 → assets/sprites/coin.png (16x20) / coin_spin.png (68x20)
# 사용: python3 tools/make_coin_sprites.py <정지 원본> <회전 시트 원본>
import sys, numpy as np
from PIL import Image
PAL = [(0x2a,0x10,0x06),(0xc6,0x6a,0x14),(0xf5,0x96,0x1a),(0xfc,0xb2,0x40),(0xff,0xd2,0x78)]
def load(p):
    a = np.asarray(Image.open(p).convert('RGBA')).astype(float)
    solid = (a[...,3] >= 128) & ~((a[...,0] > 235) & (a[...,1] > 235) & (a[...,2] > 235))   # 흰색/투명 배경 제거 (가운데 구멍 포함)
    return a[..., :3], solid
def box_down(rgb, mask, w, h):
    """BOX(영역 평균) 축소. 불투명 픽셀만 색 평균, 덮임률 > 0.5 면 불투명."""
    H, W = mask.shape
    ys = np.linspace(0, H, h + 1); xs = np.linspace(0, W, w + 1)
    out = np.zeros((h, w, 4), np.uint8)
    for j in range(h):
        for i in range(w):
            y0, y1, x0, x1 = int(round(ys[j])), max(int(round(ys[j+1])), int(round(ys[j]))+1), int(round(xs[i])), max(int(round(xs[i+1])), int(round(xs[i]))+1)
            m = mask[y0:y1, x0:x1]
            if m.mean() <= 0.5: continue
            c = rgb[y0:y1, x0:x1][m].mean(0)
            k = int(np.argmin([sum((c[t] - p[t]) ** 2 for t in range(3)) for p in PAL]))   # 5색으로 맞춤
            out[j, i] = (*PAL[k], 255)
    return out
def bbox(mask):
    ys, xs = np.where(mask); return ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
def make_still(src, dst):
    rgb, m = load(src); y0, y1, x0, x1 = bbox(m)
    h = 20; w = max(1, round((x1 - x0) * h / (y1 - y0)))
    Image.fromarray(box_down(rgb[y0:y1, x0:x1], m[y0:y1, x0:x1], w, h), 'RGBA').save(dst); return (w, h)
def make_sheet(src, dst, cell=17, h=20):
    rgb, m = load(src); y0, y1, x0, x1 = bbox(m)
    cols = m.any(0); frames, i = [], 0
    while i < len(cols):                       # 빈 열을 기준으로 프레임 분리
        if cols[i]:
            j = i
            while j < len(cols) and cols[j]: j += 1
            frames.append((i, j)); i = j
        else: i += 1
    assert len(frames) == 4, f'프레임 {len(frames)}개 (4개 필요)'
    hmax = max(np.ptp(np.where(m[:, a:b].any(1))[0]) + 1 for a, b in frames)
    s = h / hmax; sheet = Image.new('RGBA', (cell * 4, h), (0, 0, 0, 0)); info = []
    for n, (a, b) in enumerate(frames):
        ry0, ry1, _, _ = bbox(m[:, a:b]); fw, fh = b - a, ry1 - ry0
        w, hh = max(1, round(fw * s)), max(1, round(fh * s))
        tile = Image.fromarray(box_down(rgb[ry0:ry1, a:b], m[ry0:ry1, a:b], w, hh), 'RGBA')
        sheet.paste(tile, (n * cell + (cell - w) // 2, (h - hh) // 2)); info.append((w, hh))
    sheet.save(dst); return info
if __name__ == '__main__':
    print('coin.png', make_still(sys.argv[1], 'assets/sprites/coin.png'))
    print('coin_spin.png 프레임', make_sheet(sys.argv[2], 'assets/sprites/coin_spin.png'))
