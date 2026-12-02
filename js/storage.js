// localStorage 래퍼 — 어떤 실패(사파리 프라이빗 모드, 용량 초과, 파싱 오류)도 게임을 멈추지 않는다.
const SAVE_KEY = 'rockbottom.save.v1';
const BEST_KEY = 'rockbottom.best.v1';
const INTRO_KEY = 'rockbottom.introSeen.v1';

function ls() {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch (e) { return null; }
}

export const Storage = {
  save(state) {
    try { const s = ls(); if (!s) return false; s.setItem(SAVE_KEY, JSON.stringify(state)); return true; }
    catch (e) { return false; }
  },
  load() {
    try { const s = ls(); if (!s) return null; const raw = s.getItem(SAVE_KEY); return raw ? JSON.parse(raw) : null; }
    catch (e) { return null; }
  },
  clear() {
    try { const s = ls(); if (s) s.removeItem(SAVE_KEY); } catch (e) { /* 무시 */ }
  },
  /** 오프닝을 끝까지 본 적이 있는가 (실패하면 false → 긴 오프닝) */
  introSeen() {
    try { const s = ls(); return !!(s && s.getItem(INTRO_KEY) === '1'); } catch (e) { return false; }
  },
  markIntroSeen() {
    try { const s = ls(); if (s) s.setItem(INTRO_KEY, '1'); } catch (e) { /* 무시 */ }
  },
  loadBest() {
    try { const s = ls(); const raw = s && s.getItem(BEST_KEY); return raw ? JSON.parse(raw) : null; }
    catch (e) { return null; }
  },
  saveBest(best) {
    try { const s = ls(); if (s) s.setItem(BEST_KEY, JSON.stringify(best)); } catch (e) { /* 무시 */ }
  },
};
