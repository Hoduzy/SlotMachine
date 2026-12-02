// ─────────────────────────────────────────────────────────────
//  코인 스프라이트 (화폐 아이콘 + 회전 파티클)
//   assets/sprites/coin.png       16x20  정지 앞면 (화폐 단위 아이콘)
//   assets/sprites/coin_spin.png  68x20  17px 칸 4프레임: 앞면 → 비스듬 → 옆면 → 반대쪽 비스듬
//  파일이 없으면 같은 모양(어두운 갈색 외곽선, 주황 각진 원, 가운데 세로 막대)을 코드로 그려서 대체한다.
//  전부 NearestFilter / 정수 좌표. 후처리(팔레트·디더링)에서 제외되는 곳에서만 쓴다.
// ─────────────────────────────────────────────────────────────
import { ASSET_PATHS, loadImageAsset } from './assets.js';

export const COIN_W = 16, COIN_H = 20, FRAME_W = 17, FRAMES = 4;
const C = { o: '#2a1006', d: '#c66a14', m: '#f5961a', l: '#fcb240', h: '#ffd278' };

// 코드로 그린 대체: assets/sprites 의 변환본과 똑같은 도트 (o 외곽선 / d 어두운 주황 / m 주황 / l 밝은 주황 / h 하이라이트)
const STILL = [
  '.......oo.......',
  '.......mm.......',
  '...oooomdoooo...',
  '..omllllmmmmdo..',
  '.odlmmmmmmmmmdo.',
  'odldooommooodmdo',
  'olmo...dd...ommo',
  'ommo...dd...ommo',
  'ommo...dd...ommo',
  'ommo...dd...omdo',
  'ommo...dd...omdo',
  'ommo...dd...omdo',
  'ommo...dd...omdo',
  'odmdo.oddo.odddo',
  '.ommdddmmdddddo.',
  '.odmmmmmmmmmdoo.',
  '..ooooomdooooo..',
  '......oddo......',
  '.......dd.......',
  '.......oo.......'
];
const SHEET = [
  '.......ooo.............oooo..............ooo..............oooo......',
  '.......mdo.............dloo.............oddo..............oold......',
  '...oooomdoooo..........dmoooo...........oooo............oooomd......',
  '..omllllmmmmdo.......ddmmmmdoo..........oddo...........oodmmmmdd....',
  '.odlmmmmmmmmmdo.....ommmmmmmddo.........ollo..........oddmmmmmmmo...',
  'odldoooddooodmdo...ommodmodmmooo........ollo..........oodmdomdommo..',
  'olmo..oddo..ommo...dmooomoodmddo........ollo.........oddmdoomdoomd..',
  'ommo...ddo..ommo...ddo.omooomddo........ommo.........oddmooomd.odd..',
  'ommo...ddo..omdo...ddo.omooomddo........ommo.........oddmooomd.odd..',
  'ommo...ddo..omdo...ddo.omooomodo........ommo.........oddmooomd.odd..',
  'ommo...ddo..omdo...ddo.omooomddo........ommo.........oddmooomd.odd..',
  'ommo...ddo..omdo...ddo.omooomddo........ommo.........oddmooomd.odd..',
  'ommoo.oddo.oomdo...ddo.omooomddo........ommo.........oddmooomd.odd..',
  'odmmdddmddddddoo...dmdoomooddodo........oddo.........oddmdoomdoodd..',
  '.odmmmmmmmmmdoo....omdddmddmdooo........oddo.........ooddmddmdddmo..',
  '..oddddmddddoo......ommmmmmddoo.........oddo..........oodmmmmmmmo...',
  '......oddo...........ddddddddo..........oddo...........odddddddd....',
  '.......ddo.............odoooo...........oooo............oooodd......',
  '.......ooo.............odoo.............oddo..............oodo......',
  '.......................oooo..............ooo..............oooo......'
];
function paint(rows) {
  const c = document.createElement('canvas'); c.width = rows[0].length; c.height = rows.length;
  const x = c.getContext('2d');
  rows.forEach((r, y) => [...r].forEach((ch, xx) => { if (C[ch]) { x.fillStyle = C[ch]; x.fillRect(xx, y, 1, 1); } }));
  return c;
}
const fallbackStill = () => paint(STILL), fallbackSheet = () => paint(SHEET);

const still = fallbackStill(), sheet = fallbackSheet();
const listeners = new Set();
let urlCache = null;
function fire() { urlCache = null; listeners.forEach(f => { try { f(); } catch (e) { /* 무시 */ } }); applyCssVar(); }
function load(name, canvas) {
  loadImageAsset(ASSET_PATHS.sprite(name)).then(img => {
    if (!img) return;
    canvas.width = img.width; canvas.height = img.height;               // 파일 크기대로 (NearestFilter 로만 확대)
    const x = canvas.getContext('2d'); x.imageSmoothingEnabled = false; x.clearRect(0, 0, canvas.width, canvas.height); x.drawImage(img, 0, 0);
    canvas.dataset.source = 'file'; fire();
  });
}
load('coin', still); load('coin_spin', sheet);

export const getCoinStill = () => still;
export const getCoinSheet = () => sheet;
export const onCoinChange = f => { listeners.add(f); return () => listeners.delete(f); };
export function coinDataURL() { return urlCache || (urlCache = still.toDataURL()); }
export function applyCssVar() { try { document.documentElement.style.setProperty('--coin-url', `url(${coinDataURL()})`); } catch (e) { /* 무시 */ } }
applyCssVar();

/** 캔버스에 화폐 아이콘 (높이 h 로 nearest 확대/축소, 폭은 비율대로). 오른쪽 끝 x 를 돌려준다 */
export function drawCoin(ctx, x, y, h = COIN_H) {
  const w = Math.max(1, Math.round(still.width * h / still.height));
  const was = ctx.imageSmoothingEnabled; ctx.imageSmoothingEnabled = false;
  ctx.drawImage(still, x, y, w, h); ctx.imageSmoothingEnabled = was;
  return x + w;
}
export const coinWidth = h => Math.max(1, Math.round(still.width * h / still.height));

/** HTML 문장 안의 '¢' 를 코인 아이콘으로 바꾼 안전한 innerHTML */
export const coinify = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/¢/g, '<span class="coin"></span>');
