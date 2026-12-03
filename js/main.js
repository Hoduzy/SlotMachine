// 진입점 — 3D 방 (2단계). 2D 확인용 화면은 2d.html
import { Game } from './game.js';
import { Storage } from './storage.js';
import { UI3D } from './ui3d.js';
import { simulate } from './sim.js';
import { runChecks } from './patterns_check.js';

const game = new Game({ storage: Storage });
window.game = game; // 콘솔 디버그용
window.simulate = simulate;
window.forcePattern = (id, symbol, ratio) => window.ui && window.ui.forcePattern(id, symbol, ratio);   // 개발용: 패턴 하나 강제 발동 ('h' 'v' 'd' 'hl' 'hxl' 'zig' 'zag' 'ground' 'sky' 'eye' 'jackpot')
window.checkPatterns = () => runChecks(console.log);   // 개발용: 패턴 판정 6가지 확인
window.forceStage = n => window.ui && window.ui.forceStage(n);   // 개발용: 당첨 연출 단계 강제 발동 (0~5) // 개발용: simulate() → 첫 기한 통과율 1만 판 시뮬레이션 (콘솔 표로 출력)

try {
  const ui = new UI3D(game, Storage);
  window.ui = ui;
  const saved = Storage.load();
  ui.showStart(!!(saved && saved.phase && saved.phase !== 'gameover'));
} catch (e) {
  console.error(e);
  document.getElementById('fallback').style.display = 'flex';
}
