// 개발용: 패턴 판정 확인. node js/patterns_check.js   (브라우저 콘솔에서는 checkPatterns())
import { evaluate } from './slot.js';
const AB = { C: 'cherry', L: 'lemon', B: 'bell', G: 'gem', 7: 'seven', K: 'key', X: 'skull' };
const grid = s => s.trim().split('\n').map(l => l.trim().split(/\s+/).map(c => AB[c]));
export const CASES = [
  ['1) 한 줄 5개 → 가로-XL만', `C C C C C\nL B K L B\nB K L B K`, ['hxl']],
  ['2) 한 줄 4개 → 가로-L만', `L B K L B\nC C C C L\nB K L B K`, ['hl']],
  ['3) 한 줄 3개 → 가로만', `L B K L B\nB K L B K\nL C C C B`, ['h']],
  ['4) X자 대각 두 개 → 둘 다', `C L C B K\nL C L G 7\nC L C K B`, ['d', 'd']],
  ['5) 지상 모양 → 지상만', `L B C L B\nK C L C K\nC C C C C`, ['ground']],
  ['6) 15칸 같음 → 잭팟 + 안에 든 모든 패턴(잭팟 보너스: 포함 규칙 미적용)', `G G G G G\nG G G G G\nG G G G G`, 'ALL'],
];
export function runChecks(log = console.log) {
  let ok = true;
  for (const [name, g, want] of CASES) {
    const r = evaluate(grid(g));
    const got = r.wins.map(w => w.type);
    const pass = want === 'ALL' ? (r.jackpot && new Set(got).size === 11 && r.gross === 6 * 81) : JSON.stringify(got) === JSON.stringify(want);
    ok = ok && pass;
    log(`${pass ? 'OK  ' : 'FAIL'} ${name}  → ${r.wins.map(w => `${w.name}(×${w.mult}=${w.amount})`).join(', ') || '없음'}`);
  }
  return ok;
}
if (typeof process !== 'undefined' && process.argv && import.meta.url === `file://${process.argv[1]}`) process.exit(runChecks() ? 0 : 1);
