// ─────────────────────────────────────────────────────────────
//  텍스처: assets/textures/<name>.png 가 있으면 그걸, 없으면 절차적 노이즈 캔버스.
//  모든 텍스처는 NearestFilter, 128px 이하.
// ─────────────────────────────────────────────────────────────
import * as THREE from 'three';
import { loadImageAsset } from '../assets.js';

const SZ = 64;

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296);
}

/** 거친 픽셀 노이즈 캔버스. base=[r,g,b], 얼룩·긁힘 옵션 */
function noiseCanvas(seed, base, { vary = 28, blotches = 0, blotchCol = [0, 0, 0], scratches = 0, scratchCol = [200, 200, 190], streaks = 0, alpha = false } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = SZ;
  const x = c.getContext('2d');
  const r = rng(seed);
  const img = x.createImageData(SZ, SZ);
  const p = img.data;
  // 2옥타브 값 노이즈
  const coarse = [];
  for (let i = 0; i < 64; i++) coarse.push(r());
  for (let y = 0; y < SZ; y++) for (let xx = 0; xx < SZ; xx++) {
    const cv = coarse[((y >> 3) * 8 + (xx >> 3)) % 64];
    const n = (r() - 0.5) * vary + (cv - 0.5) * vary * 1.2;
    const i = (y * SZ + xx) * 4;
    p[i] = base[0] + n; p[i + 1] = base[1] + n; p[i + 2] = base[2] + n * 0.9; p[i + 3] = alpha ? 0 : 255;
  }
  x.putImageData(img, 0, 0);
  for (let b = 0; b < blotches; b++) {
    x.fillStyle = `rgba(${blotchCol.join(',')},${0.15 + r() * 0.35})`;
    const bx = r() * SZ, by = r() * SZ, br = 3 + r() * 10;
    for (let k = 0; k < 14; k++) x.fillRect(Math.floor(bx + (r() - 0.5) * br * 2), Math.floor(by + (r() - 0.5) * br * 2), 1 + Math.floor(r() * 4), 1 + Math.floor(r() * 4));
  }
  for (let s = 0; s < streaks; s++) { // 흘러내린 자국
    x.fillStyle = `rgba(${blotchCol.join(',')},${0.12 + r() * 0.2})`;
    const sx = Math.floor(r() * SZ), len = 8 + r() * 40;
    x.fillRect(sx, Math.floor(r() * 10), 1 + Math.floor(r() * 2), len);
  }
  for (let s = 0; s < scratches; s++) {
    x.fillStyle = `rgba(${scratchCol.join(',')},0.35)`;
    let sx = r() * SZ, sy = r() * SZ;
    const dx = (r() - 0.5) * 2, dy = (r() - 0.5) * 0.6;
    for (let k = 0; k < 6 + r() * 14; k++) { x.fillRect(Math.floor(sx), Math.floor(sy), 1, 1); sx += dx; sy += dy; }
  }
  return c;
}

function blotCanvas(seed, col) {
  const c = document.createElement('canvas');
  c.width = c.height = SZ;
  const x = c.getContext('2d');
  const r = rng(seed);
  for (let k = 0; k < 260; k++) {
    const a = r() * Math.PI * 2, d = Math.pow(r(), 0.7) * 26;
    x.fillStyle = `rgba(${col.join(',')},${0.2 + r() * 0.5})`;
    x.fillRect(Math.floor(32 + Math.cos(a) * d), Math.floor(32 + Math.sin(a) * d * 0.8 + (r() < 0.2 ? r() * 20 : 0)), 2, 2);
  }
  return c;
}

/** 절차적 대체 텍스처 — assets/textures 파일명과 같은 키 */
export const PROCEDURAL = {
  wall_concrete:   () => noiseCanvas(1, [92, 98, 82], { blotches: 10, blotchCol: [40, 44, 30], streaks: 10 }),
  wall_grime:      () => noiseCanvas(2, [66, 62, 52], { blotches: 16, blotchCol: [30, 26, 20], streaks: 14 }),
  ceiling_concrete:() => noiseCanvas(3, [110, 110, 104], { vary: 22, blotches: 6, blotchCol: [50, 50, 40] }),
  floor_concrete:  () => noiseCanvas(4, [84, 92, 76], { blotches: 14, blotchCol: [36, 30, 22], scratches: 6 }),
  floor_plate:     () => { const c = noiseCanvas(5, [70, 64, 56], { blotches: 10, blotchCol: [110, 50, 24] }); const x = c.getContext('2d'); x.fillStyle = 'rgba(20,18,14,.6)'; for (let y = 0; y < SZ; y += 8) for (let i = 0; i < SZ; i += 8) x.fillRect(i + ((y / 8) % 2) * 4, y, 3, 1); return c; },
  metal_rust:      () => noiseCanvas(6, [104, 62, 38], { vary: 40, blotches: 18, blotchCol: [50, 24, 12], scratches: 8 }),
  metal_dark:      () => noiseCanvas(7, [56, 54, 50], { vary: 18, blotches: 14, blotchCol: [100, 48, 22], scratches: 14 }),
  metal_olive:     () => noiseCanvas(8, [86, 90, 66], { vary: 22, blotches: 10, blotchCol: [90, 46, 20], scratches: 8 }),
  metal_corrugated:() => { const c = noiseCanvas(9, [96, 94, 86], { vary: 20, blotches: 8, blotchCol: [100, 50, 20] }); const x = c.getContext('2d'); x.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < SZ; i += 4) x.fillRect(i, 0, 1, SZ); return c; },
  metal_peeling:   () => noiseCanvas(10, [120, 116, 100], { vary: 30, blotches: 30, blotchCol: [110, 40, 20] }),
  wood_stained:    () => { const c = noiseCanvas(11, [120, 84, 52], { vary: 22, blotches: 8, blotchCol: [40, 24, 12] }); const x = c.getContext('2d'); x.fillStyle = 'rgba(40,24,10,.25)'; for (let i = 0; i < SZ; i += 3) x.fillRect(0, i + (i % 7), SZ, 1); return c; },
  paper_old:       () => noiseCanvas(12, [200, 192, 164], { vary: 18, blotches: 6, blotchCol: [120, 96, 50] }),
  grime_green:     () => noiseCanvas(13, [70, 74, 44], { vary: 30, blotches: 10, blotchCol: [30, 30, 16] }),
  stain_blot:      () => blotCanvas(14, [40, 16, 10]),
  stain_mold:      () => blotCanvas(15, [60, 66, 36]),
  stain_drip:      () => { const c = document.createElement('canvas'); c.width = c.height = SZ; const x = c.getContext('2d'); const r = rng(16); for (let i = 0; i < 22; i++) { x.fillStyle = `rgba(30,22,14,${0.2 + r() * 0.4})`; x.fillRect(Math.floor(r() * SZ), 0, 1 + Math.floor(r() * 3), Math.floor(10 + r() * 40)); } return c; },
  stain_soot:      () => blotCanvas(17, [14, 12, 10]),
};

const cache = new Map();

/**
 * 텍스처 가져오기 (즉시 반환, 파일이 있으면 로드되는 대로 교체)
 * @param {string} name  assets/textures/<name>.png
 * @param {[number,number]} repeat
 */
export function getTexture(name, repeat = [1, 1]) {
  const key = name + ':' + repeat.join('x');
  if (cache.has(key)) return cache.get(key);
  const gen = PROCEDURAL[name] || PROCEDURAL.metal_dark;
  const t = new THREE.CanvasTexture(gen());
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.colorSpace = THREE.SRGBColorSpace;
  t.userData.source = 'procedural';
  loadImageAsset(`assets/textures/${name}.png`).then(img => {
    if (!img) return;
    t.image = img;
    t.userData.source = 'file';
    t.dispose();              // 크기가 다른 이미지로 바뀌므로 GPU 텍스처를 새로 할당
    t.needsUpdate = true;
  });
  cache.set(key, t);
  return t;
}

/** 캔버스(LED, 화면, 아이콘 등)를 PS1용 텍스처로 */
export function canvasTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
