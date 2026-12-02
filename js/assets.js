// ─────────────────────────────────────────────────────────────
//  에셋 교체 구조
//  assets/ 폴더에 같은 이름의 파일이 있으면 그걸 쓰고, 없으면 코드로 만든 걸 쓴다.
//
//    assets/images/symbols/<cherry|lemon|bell|gem|seven|key|skull>.png
//    assets/images/charms/<charm id>.png      (charms.js 의 키 이름)
//    assets/models/<slotmachine|shelf|atm|phone|clutter...>.glb   (2단계)
//    assets/sounds/<이름>.mp3                                       (3단계)
// ─────────────────────────────────────────────────────────────

export const ASSET_PATHS = {
  symbol: id => `assets/images/symbols/${id}.png`,
  charm: id => `assets/images/charms/${id}.png`,
  sprite: name => `assets/sprites/${name}.png`,
  model: name => `assets/models/${name}.glb`,
  sound: name => `assets/sounds/${name}.mp3`,
};

const imageCache = new Map();

/** 이미지가 있으면 HTMLImageElement, 없으면 null 로 resolve (절대 reject 안 함) */
export function loadImageAsset(path) {
  if (imageCache.has(path)) return imageCache.get(path);
  const p = new Promise(resolve => {
    try {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = path;
    } catch (e) { resolve(null); }
  });
  imageCache.set(path, p);
  return p;
}
