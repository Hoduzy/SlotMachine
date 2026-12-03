// 폰트 로딩 — 외부 CDN 없이 저장소 안의 파일만 쓴다.
//  · 둥근모꼴(assets/fonts/DungGeunMo.woff2|woff) 은 index.html 의 @font-face 로 선언
//  · Neo둥근모(assets/fonts/NeoDunggeunmo.woff2|woff) 는 파일이 있을 때만(assets/manifest.json 기준) @font-face 를 추가해 fallback 으로 쓴다
//  · 3D 텍스처에 글자를 굽기 전에 반드시 document.fonts.load 로 기다린다 (아니면 기본 글꼴로 구워진다)
import { hasAsset } from './assets.js';

const SAMPLE = '가나다라마바사 남은 스핀 수 0123456789 ABCXYZ abcxyz +-×/:.,%!?';

export async function loadFonts(timeoutMs = 6000) {
  try {
    if (typeof document === 'undefined' || !document.fonts) return false;
    for (const ext of ['woff2', 'woff']) {
      const path = `assets/fonts/NeoDunggeunmo.${ext}`;
      if (await hasAsset(path)) {
        const old = [...document.fonts].some(f => f.family.replace(/"/g, '') === 'NeoDunggeunmo');
        if (!old) document.fonts.add(new FontFace('NeoDunggeunmo', `url(${path})`));
        break;
      }
    }
    const job = Promise.all([
      document.fonts.load('16px "DungGeunMo"', SAMPLE),
      document.fonts.load('32px "DungGeunMo"', SAMPLE),
      document.fonts.load('16px "NeoDunggeunmo"', SAMPLE).catch(() => {}),
    ]).then(() => document.fonts.ready).then(() => true);
    return await Promise.race([job, new Promise(r => setTimeout(() => r(false), timeoutMs))]);
  } catch (e) { return false; }
}
