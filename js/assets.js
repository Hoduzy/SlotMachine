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
  soundOgg: name => `assets/sounds/${name}.ogg`,
};

// 정적 호스팅(GitHub Pages)은 폴더 목록을 못 주고, 없는 파일을 요청하면 콘솔에 404 가 남는다.
// 그래서 assets/manifest.json(= `npm run manifest` 로 생성) 에 있는 파일만 요청한다. 매니페스트가 없으면 예전처럼 시도한다.
let manifest = null;
export const manifestReady = (typeof fetch === 'undefined' ? Promise.resolve() : fetch('assets/manifest.json')
  .then(r => (r.ok ? r.json() : null)).then(j => { if (j && Array.isArray(j.files)) manifest = new Set(j.files); }).catch(() => {}));
/** 이 경로의 에셋 파일이 있는가 (매니페스트를 못 읽었으면 true — 그냥 시도) */
export async function hasAsset(path) { await manifestReady; return !manifest || manifest.has(path); }

const imageCache = new Map();

/** 이미지가 있으면 HTMLImageElement, 없으면 null 로 resolve (절대 reject 안 함) */
export function loadImageAsset(path) {
  if (imageCache.has(path)) return imageCache.get(path);
  const p = hasAsset(path).then(ok => (!ok ? null : new Promise(resolve => {
    try {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = path;
    } catch (e) { resolve(null); }
  })));
  imageCache.set(path, p);
  return p;
}
