// 진입점 — 3D 방 (2단계). 2D 확인용 화면은 2d.html
import { Game, validateSave } from './game.js';
import { loadFonts } from './fonts.js';
import { Storage } from './storage.js';
import { UI3D } from './ui3d.js';
import { simulate, simulateLuck, simulateCharm } from './sim.js';
import { runChecks } from './patterns_check.js';

const game = new Game({ storage: Storage });
window.game = game; // 콘솔 디버그용
window.simulate = simulate;
window.simulateLuck = simulateLuck;   // 개발용: 행운 0/4/8/12/15 에서 평균 수익
window.simulateCharm = simulateCharm;  // 개발용: 부적 있을 때/없을 때 1만 스핀 평균 수익·해골 무효 비율 (기본 cathair)
window.forcePattern = (id, symbol, ratio) => window.ui && window.ui.forcePattern(id, symbol, ratio);   // 개발용: 패턴 하나 강제 발동 ('h' 'v' 'd' 'hl' 'hxl' 'zig' 'zag' 'ground' 'sky' 'eye' 'jackpot')
window.forceLuck = n => window.ui && window.ui.forceLuck(n);   // 개발용: 다음 스핀 행운을 n(0~15)으로 강제 (forceLuck(15) = 잭팟)
window.checkPatterns = () => runChecks(console.log);   // 개발용: 패턴 판정 6가지 확인
window.forceStage = n => window.ui && window.ui.forceStage(n);   // 개발용: 당첨 연출 단계 강제 발동 (0~5) // 개발용: simulate() → 첫 기한 통과율 1만 판 시뮬레이션 (콘솔 표로 출력)

// 폰트가 로드되기 전에 3D 텍스처에 글자를 그리면 기본 글꼴로 구워진다 → 먼저 기다린 뒤 방을 만든다
(async () => {
  await loadFonts();
  try {
    const ui = new UI3D(game, Storage);
    window.ui = ui;
    const saved = Storage.load();
    ui.showStart(validateSave(saved));
    if (saved && !validateSave(saved)) Storage.clear();       // 버전이 다르거나 깨진 저장은 조용히 버린다
  } catch (e) {
    console.error(e);
    document.getElementById('fallback').style.display = 'flex';
  }
})();
