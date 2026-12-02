// 진입점. 1단계: 2D 화면. (2단계에서 3D 방 렌더러로 교체)
import { Game } from './game.js';
import { Storage } from './storage.js';
import { UI2D } from './ui2d.js';

const game = new Game({ storage: Storage });
const ui = new UI2D(game, Storage);

const saved = Storage.load();
ui.showStart(!!(saved && saved.phase && saved.phase !== 'gameover'));

window.game = game; // 콘솔 디버그용
