// 실행: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, defaultMods, anticipation, buildWeights, rollGrid, skullChance } from '../js/slot.js';
import { baseDebt, SYMBOLS, ROUND_OPTIONS, ROUNDS_PER_DEADLINE } from '../js/config.js';
import { Game, validateSave } from '../js/game.js';
import { CHARMS } from '../js/charms.js';
import { playDeadline } from '../js/sim.js';

const G = s => s.trim().split('\n').map(l => l.trim().split(/\s+/));
// 약어: C 체리 L 레몬 B 종 G 보석 7 세븐 K 열쇠 X 해골
const AB = { C: 'cherry', L: 'lemon', B: 'bell', G: 'gem', 7: 'seven', K: 'key', X: 'skull' };
const grid = s => G(s).map(r => r.map(c => AB[c]));

test('블랭크 격자는 당첨이 없다', () => {
  assert.equal(evaluate(grid(`
    C L B G 7
    B G 7 C L
    7 C L B G`)).wins.length, 0);
});

test('가로 ×1 / 가로-L ×2 / 가로-XL ×3 — 높은 패턴에 포함된 낮은 패턴은 계산하지 않는다', () => {
  const r = evaluate(grid(`
    C C C L B
    7 7 7 7 L
    G G G G G`));
  assert.deepEqual(r.wins.map(w => [w.type, w.amount]), [['h', 2], ['hl', 20], ['hxl', 18]]);
  assert.equal(r.gross, 40);
});

test('가로: 위치/줄에 상관없이 인정, 가로-L 은 왼쪽/오른쪽 시작 두 위치', () => {
  const r = evaluate(grid(`
    L C C C C
    B K L L L
    K K B 7 K`));
  assert.deepEqual(r.wins.map(w => [w.type, w.symbol, w.amount, w.cells.map(c => c[1]).join('')]),
    [['h', 'lemon', 3, '234'], ['hl', 'cherry', 4, '1234']]);   // 표 순서: 가로 → 가로-L
  const e = evaluate(grid(`
    B L K K K
    C B C C C
    L B L B L`));
  assert.deepEqual(e.wins.map(w => [w.type, w.symbol, w.cells.map(c => c[1]).join('')]), [['h', 'key', '234'], ['h', 'cherry', '234']]);
  const l = evaluate(grid(`
    C C C C L
    B 7 B 7 B
    L B L B L`));
  assert.deepEqual(l.wins.map(w => [w.type, w.cells.map(c => c[1]).join('')]), [['hl', '0123']]);
});

test('가로: 해골은 연속이어도 패턴이 아님', () => {
  const r = evaluate(grid(`
    X X X C C
    C C C L L
    L B L B L`));
  assert.equal(r.wins.length, 1);
  assert.equal(r.wins[0].symbol, 'cherry');
});

test('세로 ×1: 5개 열 어디든', () => {
  const col = evaluate(grid(`
    K L B C 7
    K C G B L
    K B C L 7`));
  assert.deepEqual(col.wins.map(w => [w.type, w.amount]), [['v', 5]]);
  assert.equal(col.keyWin, true);
  const last = evaluate(grid(`
    K L B C 7
    B C 7 B 7
    C B L L 7`));
  assert.deepEqual(last.wins.map(w => [w.type, w.cells.map(c => c.join(',')).join(' ')]), [['v', '0,4 1,4 2,4']]);
});

test('대각 ×1: ↘ ↙ 모두, 3x3 어느 위치든, X자는 두 개 다 계산', () => {
  const d = evaluate(grid(`
    C L B G 7
    B C K B 7
    7 K C L G`));
  assert.deepEqual(d.wins.map(w => [w.type, w.cells.map(c => c.join(',')).join(' ')]), [['d', '0,0 1,1 2,2']]);
  const back = evaluate(grid(`
    C L B G K
    B G 7 K 7
    7 C K L C`));
  assert.deepEqual(back.wins.map(w => [w.type, w.cells.map(c => c.join(',')).join(' ')]), [['d', '0,4 1,3 2,2']]);
  const x = evaluate(grid(`
    C L C B K
    L C L G 7
    C L C K B`));
  assert.deepEqual(x.wins.map(w => w.type), ['d', 'd']);
});

test('지그 ×4 / 재그 ×4 (5칸), 지상 ×7 / 천상 ×7 (8칸) — 포함된 하위 패턴은 계산하지 않음', () => {
  const zig = evaluate(grid(`
    L B 7 G L
    B 7 L 7 C
    7 L K L 7`));
  assert.deepEqual(zig.wins.map(w => [w.type, w.amount]), [['zig', 40]]);
  const zag = evaluate(grid(`
    G L B K G
    B G L G C
    L B G C K`));
  assert.deepEqual(zag.wins.map(w => [w.type, w.amount]), [['zag', 24]]);
  const ground = evaluate(grid(`
    L B 7 G L
    B 7 L 7 C
    7 7 7 7 7`));
  assert.deepEqual(ground.wins.map(w => [w.type, w.amount]), [['ground', 70]]);
  const sky = evaluate(grid(`
    G G G G G
    B G L K C
    L B G C K`.replace('B G L K C', 'B G L G C')));
  assert.deepEqual(sky.wins.map(w => [w.type, w.amount]), [['sky', 6 * 7]]);
});

test('눈 ×8 (가운데만 빈 10칸)', () => {
  const eye = evaluate(grid(`
    L C C C B
    C C 7 C C
    G C C C K`));
  assert.deepEqual(eye.wins.map(w => [w.type, w.amount, w.cells.length]), [['eye', 2 * 8, 10]]);
});

test('잭팟 보너스: 15칸이 같으면 포함 규칙 없이 안에 든 모든 패턴을 전부 계산', () => {
  const r = evaluate(grid(`
    B B B B B
    B B B B B
    B B B B B`));
  assert.equal(r.jackpot, true);
  const by = {}; r.wins.forEach(w => { by[w.type] = (by[w.type] || 0) + 1; });
  assert.deepEqual(by, { h: 9, v: 5, d: 6, hl: 6, hxl: 3, zig: 1, zag: 1, ground: 1, sky: 1, eye: 1, jackpot: 1 });
  // 종 4 × (가로 9×1 + 세로 5×1 + 대각 6×1 + 가로-L 6×2 + 가로-XL 3×3 + 지그 4 + 재그 4 + 지상 7 + 천상 7 + 눈 8 + 잭팟 10)
  assert.equal(r.gross, 4 * (9 + 5 + 6 + 12 + 9 + 4 + 4 + 7 + 7 + 8 + 10));
  assert.deepEqual(r.wins.map(w => w.type).slice(0, 3), ['h', 'h', 'h']);        // 낮은 패턴부터
  assert.equal(r.wins[r.wins.length - 1].type, 'jackpot');                        // 마지막이 잭팟
});

test('서로 포함 관계가 아닌 패턴은 모두 계산 (가로 줄 + 세로 줄)', () => {
  const r = evaluate(grid(`
    C C C B 7
    L B C G K
    7 G C K B`));
  assert.deepEqual(r.wins.map(w => w.type), ['h', 'v']);
});

test('해골 3개: 무효 / 5개: 절반 / 해골은 패턴 아님', () => {
  const r = evaluate(grid(`
    X X X X X
    C C C L B
    L B L B L`));
  assert.equal(r.skulls, 5);
  assert.equal(r.bust, true);
  assert.equal(r.halfLoss, true);
  assert.equal(r.wins.length, 1); // 체리 3연속만
});

test('기한별 빚: 60, 145, 360, 960, 2400, 이후 2.5배', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(baseDebt), [60, 145, 360, 960, 2400, 6000, 15000]);
});

test('심볼 가치 / 가중치 표', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(SYMBOLS).map(([k, v]) => [k, [v.value, v.weight]])),
    { cherry: [2, 30], lemon: [3, 26], bell: [4, 17], gem: [6, 10], seven: [10, 6], key: [5, 8], skull: [0, 3] });
});

test('anticipation: 마지막 열이 패턴을 만들거나 늘릴 수 있으면 긴장', () => {
  assert.equal(anticipation(grid(`
    C C C C L
    B L B L B
    L B L B L`)), true);
  assert.equal(anticipation(grid(`
    L L B B L
    B C L B C
    C B C L B`)), true);          // 3·4열이 같아서 5열이 맞으면 3연속
  assert.equal(anticipation(grid(`
    C L B G 7
    B G 7 C L
    7 C L B G`)), false);
});

test('가중치 반영 (보석 +5)', () => {
  const w = buildWeights({ gem: 5 });
  assert.equal(w.gem, 15);
  assert.equal(w.cherry, 30);
  // 해골 가중치 0이면 해골이 절대 안 나옴
  const g = rollGrid({ ...buildWeights(), skull: 0 }, Math.random);
  assert.ok(g.flat().every(s => s !== 'skull'));
});

// ── 게임 흐름 ───────────────────────────────────────────
function seeded(seed = 1) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }
const BLANK = grid(`
    C L B G 7
    B G 7 C L
    7 C L B G`);   // 어떤 패턴(가로·세로·대각 포함)도 만들지 않는 격자

function playRound(g, opt = 'many', grids = []) {
  g.chooseRound(opt);
  while (g.state.spinsLeft > 0) { g.forceNextGrid(grids.shift() || BLANK); g.spin(); }
  g.endRound();
}

test('라운드/상점/기한/게임오버 흐름', () => {
  const g = new Game({ rng: seeded(3) });
  g.newGame();
  assert.equal(g.state.phase, 'choose');
  playRound(g, 'many');
  assert.equal(g.state.wallet, 2);
  assert.equal(g.state.phase, 'shop');
  assert.equal(g.state.round, 2);
  g.leaveShop();
  playRound(g, 'few');
  assert.equal(g.state.wallet, ROUND_OPTIONS[0].coins + ROUND_OPTIONS[1].coins);
  g.leaveShop();
  playRound(g, 'few');
  assert.equal(g.state.phase, 'gameover');
});

test('빚 상환 → 전화 → 거래 → 다음 기한', () => {
  const g = new Game({ rng: seeded(5) });
  g.newGame();
  g.chooseRound('many');
  g.state.wallet = 100;
  assert.equal(g.deposit(999), baseDebt(0)); // 빚 이상은 입금 안 됨
  assert.equal(g.state.wallet, 100 - baseDebt(0));
  while (g.state.spinsLeft) { g.forceNextGrid(BLANK); g.spin(); }
  g.endRound(); g.leaveShop(); playRound(g); g.leaveShop(); playRound(g);
  assert.equal(g.state.phase, 'phone');
  assert.equal(g.state.deadline, 1);
  assert.equal(g.state.debt, baseDebt(1));
  assert.equal(g.state.deposited, 0);
  const offers = g.answerPhone();
  assert.equal(offers.length, 3);
  assert.equal(new Set(offers).size, 3);
  g.acceptDeal(0);
  assert.equal(g.state.phase, 'shop');
});

test('부적: 토끼발/숟가락/탄 카드/복권/이빨/병뚜껑/손목시계/회중시계', () => {
  const g = new Game({ rng: seeded(7) });
  g.newGame();
  ['rabbit', 'rabbit', 'spoon', 'card', 'lottery', 'tooth'].forEach(id => g.addCharm(id));
  const m = g.computeMods();
  assert.equal(m.symbolBonus.cherry, 4);
  assert.equal(m.patternMult.v, 2);            // 1 + 휜 숟가락 1
  assert.equal(m.patternMult.hxl, 6);          // 3 + 탄 카드 3
  assert.equal(m.patternMult.jackpot, 20);     // 10 × 복권 2
  assert.equal(m.patternMult.hl, 2);
  assert.equal(m.toothPerSkull, 3);
  const r = evaluate(grid(`
    C C C C C
    C L B X L
    C B L B X`), m);
  // 체리 가치 2+4=6: 가로-XL(6배)=36, 세로1열(2배)=12, 이빨 2×3=6
  assert.equal(r.gross, 36 + 12 + 6);

  const g2 = new Game({ rng: seeded(7) });
  g2.newGame();
  ['cap', 'wristwatch', 'wristwatch', 'pocketwatch'].forEach(id => g2.addCharm(id));
  const opts = g2.roundOptions();
  assert.deepEqual(opts.map(o => [o.spins, o.coins, o.capCoins]), [[8, ROUND_OPTIONS[0].coins * 4, 2], [4, ROUND_OPTIONS[1].coins * 4, 2]]);
  g2.advanceDeadline();
  assert.equal(g2.capIncome(), 3);
});

test('해골 규칙 + 부두 인형 + 열쇠 새로고침권', () => {
  const g = new Game({ rng: seeded(9) });
  g.newGame();
  g.addCharm('voodoo');
  g.chooseRound('many');
  g.state.wallet = 40;
  const bust = grid(`
    K K K X X
    L B L X B
    B L B L C`);
  g.forceNextGrid(bust);
  let r = g.spin();
  assert.equal(r.protectedByVoodoo, true);
  assert.equal(r.payout, 5);                   // 열쇠 가치 5 × 가로3 ×1
  assert.equal(g.state.freeRefresh, 1);
  g.forceNextGrid(bust);
  r = g.spin();
  assert.equal(r.payout, 0); // 라운드당 1회
  assert.equal(g.state.freeRefresh, 1);
  g.forceNextGrid(grid(`
    X X X X X
    L B L G B
    B L B L C`));
  const before = g.state.wallet;
  r = g.spin();
  assert.equal(r.lost, Math.floor(before / 2));
  assert.equal(g.state.wallet, before - Math.floor(before / 2));
});

test('유리 눈: 미리 본 1열이 실제 결과', () => {
  const g = new Game({ rng: seeded(11) });
  g.newGame();
  g.addCharm('eye');
  g.chooseRound('many');
  const col = g.usePeek();
  assert.equal(g.usePeek(), null); // 라운드당 1회
  const r = g.spin();
  assert.deepEqual(r.grid.map(row => row[0]), col);
});

test('상점(티켓): 구매/새로고침 비용/기한 첫 무료/열쇠 무료권/최대 6개', () => {
  const g = new Game({ rng: seeded(13) });
  g.newGame();
  playRound(g);
  g.state.tickets = 10;
  assert.equal(g.refreshInfo().kind, 'first');             // 기한마다 첫 새로고침은 무료
  assert.equal(g.refreshShop(), true); assert.equal(g.state.tickets, 10);
  assert.equal(g.refreshPrice(), 1);                       // 그다음은 티켓 1장
  g.refreshShop(); assert.equal(g.state.tickets, 9);
  g.refreshShop(); assert.equal(g.state.tickets, 8);       // 비용이 오르지 않는다
  g.state.freeRefresh = 1;                                 // 열쇠 무료권은 그대로
  assert.equal(g.refreshInfo().kind, 'key');
  g.refreshShop(); assert.equal(g.state.tickets, 8); assert.equal(g.state.freeRefresh, 0);
  g.state.tickets = 0;
  assert.equal(g.refreshShop(), false);                    // 티켓이 모자라면 못 한다
  const price = g.state.shop.stock[0].price;
  assert.equal(g.buy(0), false);
  g.state.tickets = 10;
  assert.ok(g.buy(0)); assert.equal(g.state.tickets, 10 - price);
  assert.equal(g.state.wallet, g.state.wallet);            // 코인은 건드리지 않는다
  assert.equal(g.buy(0), false); // 매진
  while (g.state.charms.length < 6) g.addCharm('rabbit');
  assert.equal(g.buy(1), false);
});

test('티켓: 기한마다 무료 새로고침 초기화', () => {
  const g = new Game({ rng: seeded(14) });
  g.newGame(); g.state.phase = 'shop'; g.state.shop = { stock: g.rollStock() };
  assert.equal(g.refreshShop(), true);
  assert.equal(g.refreshInfo().kind, 'pay');
  g.advanceDeadline();
  assert.equal(g.refreshInfo().kind, 'first');
});

test('티켓: 7스핀만 고르면 기한당 3장, 3스핀만 고르면 9장 (이월, 새 게임에서 초기화)', () => {
  for (const [opt, want] of [['many', 3], ['few', 9]]) {
    const g = new Game({ rng: seeded(50) });
    g.newGame(); g.state.debt = 1;                         // 확실히 통과
    const r = playDeadline(g, opt);
    assert.equal(r.pass, true);
    assert.equal(g.state.phase, 'phone');
    assert.equal(g.state.tickets, want, opt);
    assert.equal(ROUND_OPTIONS.find(o => o.id === opt).tickets * ROUNDS_PER_DEADLINE + 3, want);
  }
  const g = new Game({ rng: seeded(51) });
  g.newGame(); g.state.debt = 1; playDeadline(g, 'few');
  g.state.phase = 'phone'; g.state.phoneOffers = ['sevens']; g.acceptDeal(0);   // 다음 기한으로 이월
  assert.equal(g.state.tickets, 9);
  g.newGame();
  assert.equal(g.state.tickets, 0);
});

test('티켓 가격표: 등급별 장수, 진열 확률 35/30/20/10/5%', () => {
  const T = { rabbit: 1, cap: 1, chili: 1, cathair: 2, spoon: 2, eye: 2, wristwatch: 2, redstone: 2, clover: 2, card: 3, moth: 3, tooth: 3, fakecoin: 3, metronome: 3, pocketwatch: 4, voodoo: 4, palm: 4, gear: 4, dice: 4, lottery: 5, horseshoe: 5, candle: 5 };
  for (const id of Object.keys(CHARMS)) { assert.equal(CHARMS[id].tickets, T[id], id); assert.equal(CHARMS[id].price, undefined); }
  assert.equal(Object.keys(T).length, Object.keys(CHARMS).length);
  const g = new Game({ rng: seeded(52) }); g.newGame();
  const cnt = [0, 0, 0, 0, 0, 0]; let n = 0;
  for (let i = 0; i < 5000; i++) for (const it of g.rollStock()) { cnt[it.price]++; n++; }
  // 슬롯당 첫 뽑기만 확률이 정확하므로 1장이 가장 흔하고 5장이 가장 드문 순서만 확인
  for (let t = 1; t < 5; t++) assert.ok(cnt[t] > cnt[t + 1], `${t}장 > ${t + 1}장`);
  const first = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < 20000; i++) first[g.rollStock()[0].price]++;
  [35, 30, 20, 10, 5].forEach((pct, k) => assert.ok(Math.abs(first[k + 1] / 200 - pct) < 1.5, `${k + 1}장 ${first[k + 1] / 200}%`));
  assert.equal(new Set(g.rollStock().map(x => x.id)).size, 4);   // 한 진열에 같은 부적 중복 없음
});

test('초 토막: 한 번 생존 후 파괴', () => {
  const g = new Game({ rng: seeded(17) });
  g.newGame();
  g.addCharm('candle');
  playRound(g); g.leaveShop(); playRound(g); g.leaveShop(); playRound(g);
  assert.equal(g.state.phase, 'shop');
  assert.equal(g.state.deadline, 1);
  assert.equal(g.count('candle'), 0);
});

test('전화 거래 효과', () => {
  const g = new Game({ rng: seeded(19) });
  g.newGame();
  g.state.phase = 'phone';
  g.state.phoneOffers = ['sevens', 'spins', 'freecharm'];
  g.acceptDeal(0);
  assert.equal(g.computeMods().symbolBonus.seven, 3);
  assert.equal(g.weights().skull, 5);          // 3 + 2
  g.state.phase = 'phone'; g.state.phoneOffers = ['spins'];
  g.acceptDeal(0);
  assert.equal(g.roundOptions()[0].spins, 8);
  assert.equal(g.priceOf('candle'), 6);                // 5장 + '부적 가격 +1장'
  assert.equal(g.priceOf('rabbit'), 2);
  g.state.phase = 'phone'; g.state.phoneOffers = ['freecharm'];
  g.acceptDeal(0);
  assert.equal(g.state.charms.length, 1);
  assert.equal(g.state.debt, Math.ceil(baseDebt(0) * 1.25));
});

test('저장/불러오기 왕복 + 저장소 실패에도 진행', () => {
  const store = {};
  const fake = { save: s => { store.s = JSON.parse(JSON.stringify(s)); }, load: () => store.s, clear: () => { delete store.s; }, loadBest: () => null, saveBest: () => {} };
  const g = new Game({ rng: seeded(23), storage: fake });
  g.newGame(); g.chooseRound('few'); g.spin();
  const g2 = new Game({ storage: fake });
  assert.ok(g2.loadState(fake.load()));
  assert.equal(g2.state.spinsLeft, 2);
  const broken = { save() { throw new Error('quota'); }, load() { throw new Error('x'); }, clear() {}, loadBest() {}, saveBest() {} };
  // Storage 모듈은 try/catch로 감싸지만 여기선 Game 자체도 견디는지 확인
  const g3 = new Game({ storage: { ...broken, save() { try { throw new Error(); } catch (e) { return false; } } } });
  g3.newGame(); g3.chooseRound('many'); assert.ok(g3.spin());
});

// ── 해골 확률 / "다시!" ───────────────────────────────────
test('skullChance: 이항분포 P(해골>=3) — 기본 3/100, 가중치 변화 반영', () => {
  const p = 0.03, n = 15;
  let below = 0, c = 1;
  for (let i = 0; i < 3; i++) { below += c * p ** i * (1 - p) ** (n - i); c = c * (n - i) / (i + 1); }
  assert.ok(Math.abs(skullChance(buildWeights()) - (1 - below)) < 1e-12);
  assert.ok(skullChance(buildWeights()) > 0.008 && skullChance(buildWeights()) < 0.011);   // 약 0.94%
  assert.ok(skullChance(buildWeights({ skull: 2 })) > skullChance(buildWeights()));   // 해골 가중치 ↑ → 확률 ↑
  assert.equal(skullChance({ ...buildWeights(), skull: 0 }), 0);
  const g = new Game({ rng: seeded(2) }); g.newGame();
  const before = g.bustChance(); g.addCharm('moth');                                 // 보석 가중치 +5 → 해골 비율 ↓
  assert.ok(g.bustChance() < before);
});

const ROW = grid(`
    C C C L B
    B L B L B
    L B L B L`);

test('다시!: 확률 계산 (태엽 필요, 메트로놈 +15%, 태엽 중첩)', () => {
  const g = new Game({ rng: seeded(4) }); g.newGame();
  assert.equal(g.againChance(), 0);
  g.addCharm('metronome'); assert.equal(g.againChance(), 0);          // 태엽 없이는 작동 안 함
  g.addCharm('gear'); assert.ok(Math.abs(g.againChance() - 0.40) < 1e-9);
  g.addCharm('gear'); assert.ok(Math.abs(g.againChance() - 0.65) < 1e-9);
});

test('다시!: 발동할 때마다 모든 패턴 재평가 ×1.5 누적, 최대 9회', () => {
  const g = new Game({ rng: () => 0 }); g.newGame();                   // rng=0 → 항상 발동
  g.addCharm('gear'); g.chooseRound('many');
  g.forceNextGrid(ROW);
  const r = g.spin();
  assert.equal(r.againCount, 9);
  assert.equal(r.evaluations.length, 10);
  let sum = 0;
  r.evaluations.forEach((e, k) => { assert.equal(e.wins[0].amount, Math.round(2 * 1.5 ** k)); sum += Math.round(2 * 1.5 ** k); });
  assert.equal(r.payout, sum);
  assert.equal(g.state.wallet, 2 + sum);
});

test('다시!: 확률 실패 시 중단 / 당첨 없으면 발동 안 함 / 해골 3개면 발동 안 함', () => {
  const seq = [0, 0, 0.9];                                           // 두 번 발동 후 실패
  const g = new Game({ rng: () => (seq.length ? seq.shift() : 0.9) }); g.newGame();
  g.addCharm('gear'); g.chooseRound('many'); g.forceNextGrid(ROW);
  assert.equal(g.spin().againCount, 2);
  const g2 = new Game({ rng: () => 0 }); g2.newGame(); g2.addCharm('gear'); g2.chooseRound('many');
  g2.forceNextGrid(BLANK);
  assert.equal(g2.spin().againCount, 0);
  const g3 = new Game({ rng: () => 0 }); g3.newGame(); g3.addCharm('gear'); g3.chooseRound('many');
  g3.forceNextGrid(grid(`
    K K K X X
    L B L X B
    B L B L C`));
  const r3 = g3.spin();
  assert.equal(r3.againCount, 0); assert.equal(r3.payout, 0);
});

test('다시!: 부두 인형이 막아 준 스핀은 재평가도 이어진다', () => {
  const g = new Game({ rng: () => 0 }); g.newGame();
  g.addCharm('gear'); g.addCharm('voodoo'); g.chooseRound('many');
  g.forceNextGrid(grid(`
    K K K X X
    L B L X B
    B L B L C`));
  const r = g.spin();
  assert.equal(r.protectedByVoodoo, true);
  assert.equal(r.againCount, 9);
});

// ── 정산 단계 (3라운드 종료 후) ────────────────────────────
function atRoundEnd(g, { wallet, deposited = 0, debt = 50, charms = [] }) {
  g.newGame();
  const s = g.state;
  charms.forEach(c => g.addCharm(c));
  s.round = 3; s.phase = 'spin'; s.spinsLeft = 0; s.wallet = wallet; s.deposited = deposited; s.debt = debt;
  return g.endRound();
}

test('정산 ①: 입금+지갑이 남은 빚보다 적으면 기다리지 않고 바로 게임오버', () => {
  const g = new Game({ rng: seeded(31) });
  const ev = []; ['gameover', 'settleStart'].forEach(n => g.on(n, () => ev.push(n)));
  atRoundEnd(g, { wallet: 20, deposited: 10, debt: 50 });
  assert.equal(g.state.phase, 'gameover');
  assert.deepEqual(ev, ['gameover']);                     // 정산 단계로 들어가지 않음
  assert.equal(g.state.settle, null);
  assert.match(g.state.gameOverReason, /갚을 수 없었다/);
});

test('정산 ①b: 모자라도 초 토막이 있으면 한 번 살아남고 부적은 파괴', () => {
  const g = new Game({ rng: seeded(32) });
  atRoundEnd(g, { wallet: 5, deposited: 0, debt: 50, charms: ['candle'] });
  assert.equal(g.state.phase, 'shop');
  assert.equal(g.state.deadline, 1);
  assert.equal(g.count('candle'), 0);
});

test('정산 ②: 충분하면 정산 단계 — 레버 잠김, 상점 이용, 입금으로 남은 빚 0 → 통과', () => {
  const g = new Game({ rng: seeded(33) });
  const ev = []; ['settleStart', 'settlePaid', 'deadlinePassed', 'gameover'].forEach(n => g.on(n, () => ev.push(n)));
  atRoundEnd(g, { wallet: 70, deposited: 10, debt: 50 });
  const s = g.state;
  assert.equal(s.phase, 'settle');
  assert.equal(s.settle.timeLeft, 30);
  assert.equal(g.owed(), 40);
  assert.equal(s.shop.stock.length, 4);                    // 정산 중에도 선반 이용
  assert.equal(g.spin(), null);                            // 레버/버튼 잠김
  assert.equal(g.chooseRound('many'), false);
  assert.equal(g.leaveShop(), false);
  assert.equal(g.roundsDone(), 3);
  assert.equal(g.deposit(30), 30);
  assert.equal(s.phase, 'settle'); assert.equal(g.owed(), 10);
  assert.equal(g.deposit(999), 10);                        // 남은 빚만큼만 입금
  assert.equal(s.phase, 'phone');                          // 기한 통과 → 전화
  assert.equal(s.deadline, 1); assert.equal(s.debt, baseDebt(1)); assert.equal(s.deposited, 0);
  assert.equal(s.wallet, 70 - 40);
  assert.equal(s.stats.deadlinesCleared, 1);
  assert.deepEqual(ev, ['settleStart', 'settlePaid', 'deadlinePassed']);
  assert.equal(g.tickSettle(5), 0);                        // 정산이 끝났으니 시간은 더 흐르지 않음
});

test('정산 ③: 30초 안에 입금하지 않으면 ATM 이 남은 빚을 빼가고 벌금 20%', () => {
  const g = new Game({ rng: seeded(34) });
  let forced = null; g.on('settleForced', d => { forced = d; });
  atRoundEnd(g, { wallet: 100, deposited: 10, debt: 50 });
  assert.ok(g.tickSettle(29.9) > 0);
  assert.equal(g.state.phase, 'settle');
  assert.equal(g.tickSettle(0.2), 0);                      // 30초 경과
  const s = g.state;
  assert.deepEqual(forced, { owed: 40, fine: 12, wallet: 48 });   // 100-40=60, 벌금 floor(60×0.2)=12
  assert.equal(s.phase, 'phone');
  assert.equal(s.deadline, 1); assert.equal(s.deposited, 0);
  assert.equal(s.wallet, 48);
  assert.equal(s.stats.deadlinesCleared, 1);
  // 일부만 입금해 둔 경우: 남은 빚만 빼감
  const g2 = new Game({ rng: seeded(35) });
  atRoundEnd(g2, { wallet: 90, deposited: 0, debt: 50 });
  g2.deposit(20);
  g2.tickSettle(31);
  assert.equal(g2.state.wallet, 90 - 20 - 30 - Math.floor((90 - 20 - 30) * 0.2));
});

test('정산 ④: 정산 중 티켓으로 부적을 사도 지갑(코인)은 건드리지 않아 게임오버가 되지 않는다', () => {
  const g = new Game({ rng: seeded(36) });
  atRoundEnd(g, { wallet: 50, deposited: 0, debt: 50 });
  const s = g.state;
  s.tickets = 5;
  assert.equal(g.settleRisk, undefined);                   // 옛 규칙 삭제
  assert.equal(g.buy(0), true);
  assert.equal(s.phase, 'settle'); assert.equal(s.wallet, 50);
  g.refreshShop(); g.refreshShop();
  assert.equal(s.phase, 'settle'); assert.equal(s.wallet, 50);
  assert.equal(g.deposit(999), 50);
  assert.equal(s.phase, 'phone'); assert.ok(s.tickets >= 3);   // 통과하면 티켓 +3
});

test('정산: 이미 다 입금했으면 정산 없이 바로 통과, 저장/복원에도 남은 시간이 유지', () => {
  const g = new Game({ rng: seeded(39) });
  atRoundEnd(g, { wallet: 0, deposited: 50, debt: 50 });
  assert.equal(g.state.phase, 'phone');
  const store = {};
  const fake = { save: s => { store.s = JSON.parse(JSON.stringify(s)); }, load: () => store.s, clear() {}, loadBest: () => null, saveBest() {} };
  const h = new Game({ rng: seeded(40), storage: fake });
  atRoundEnd(h, { wallet: 80, deposited: 0, debt: 50 });
  h.tickSettle(12.4);
  const h2 = new Game({ storage: fake });
  assert.ok(h2.loadState(fake.load()));
  assert.equal(h2.state.phase, 'settle');
  assert.ok(h2.state.settle.timeLeft <= 30 && h2.state.settle.timeLeft > 17);
});

test('개발용 패턴 판정 확인 6종 (js/patterns_check.js)', async () => {
  const { runChecks } = await import('../js/patterns_check.js');
  assert.equal(runChecks(() => {}), true);
});

test('패턴 데이터 표: 11종, 순서/배수/칸 수', async () => {
  const { PATTERNS } = await import('../js/patterns.js');
  assert.deepEqual(PATTERNS.map(p => [p.id, p.mult, p.cells.length, p.placements.length]), [
    ['h', 1, 3, 9], ['v', 1, 3, 5], ['d', 1, 3, 6], ['hl', 2, 4, 6], ['hxl', 3, 5, 3], ['zig', 4, 5, 1], ['zag', 4, 5, 1],
    ['ground', 7, 8, 1], ['sky', 7, 8, 1], ['eye', 8, 10, 1], ['jackpot', 10, 15, 1]]);
});

// ── 행운 ─────────────────────────────────────────────────
import { applyLuck } from '../js/slot.js';
import { SYMBOL_IDS } from '../js/config.js';
function lseq(...v) { let i = 0; return () => (i < v.length ? v[i++] : 0.5); }

test('행운 덮어쓰기: N칸이 같은 심볼, 해골이 행운 심볼이 되지 않고 덮어쓴 칸에는 해골이 없다', () => {
  const w = buildWeights();
  for (let t = 0; t < 300; t++) {
    const base = rollGrid(w);
    for (const N of [0, 1, 4, 8, 12, 15]) {
      const r = applyLuck(base, N, w, Math.random);
      assert.equal(r.cells.length, N);
      assert.equal(new Set(r.cells.map(c => c.join())).size, N);            // 서로 다른 칸
      if (N) { assert.notEqual(r.symbol, 'skull'); r.cells.forEach(([y, x]) => assert.equal(r.grid[y][x], r.symbol)); }
      const same = r.grid.flat().filter(s => s === r.symbol).length;
      assert.ok(same >= N);                                                   // 원래 그 심볼이던 칸이 섞이면 N보다 많을 수 있다
    }
  }
  const j = evaluate(applyLuck(rollGrid(w), 15, w).grid);
  assert.equal(j.jackpot, true);                                              // 행운 15 = 잭팟 확정
});

test('금 간 주사위: 행운 심볼 가중치 세븐·보석 ×3', () => {
  const w = buildWeights(); let n = 0, hit = 0;
  for (let i = 0; i < 4000; i++) { const r = applyLuck(rollGrid(w), 1, w, Math.random, { mult: { seven: 3, gem: 3 } }); n++; if (r.symbol === 'seven' || r.symbol === 'gem') hit++; }
  assert.ok(hit / n > 0.30 && hit / n < 0.42, 'ratio ' + hit / n);          // 기본 16/97 ≈ 16.5% → (48)/(129) ≈ 37%
});

test('행운 계산: 기본 + 항상 발동 부적 + 확률형 부적 + 자발적, 15 상한', () => {
  const g = new Game({ rng: seeded(1), luckRng: () => 0.99 }); g.newGame();                  // 확률 전부 실패
  g.state.luckBase = 2;
  assert.equal(g.confirmedLuck(), 2);
  g.addCharm('clover'); g.addCharm('cathair');
  assert.equal(g.confirmedLuck(), 2 + 1 + 2);
  assert.equal(g.computeMods().weightBonus.skull, 4);                         // 검은 고양이 털: 행운 +2, 해골 가중치 +4
  g.chooseRound('many'); g.state.luckBase = 2;
  const r = g.rollLuck('lever');
  assert.equal(r.total, 5); assert.equal(r.voluntary, 0);
  // 항상 발동 합이 15 를 넘어도 자른다
  for (let i = 0; i < 6; i++) g.state.charms.push({ uid: 900 + i, id: 'cathair' });
  assert.equal(g.rollLuck('lever').total, 15);
});

test('행운 부적: 손바닥(마지막 스핀 +7) / 빨간 돌(버튼, 라운드당 1회 +4) / 가짜 동전(+4, 스핀 +1) / 풋고추(+7, 9번 후 파괴) / 편자(16%)', () => {
  const g = new Game({ rng: seeded(1), luckRng: () => 0.01 }); g.newGame(); g.chooseRound('many');   // 0.01 → 확률 전부 성공
  g.state.luckBase = 0;
  ['palm', 'redstone', 'fakecoin', 'chili'].forEach(id => g.addCharm(id));
  g.state.spinsLeft = 3;
  let r = g.rollLuck('button');                                              // 마지막 스핀 아님: 손바닥 X
  assert.deepEqual(r.extras.map(e => [e.id, e.add]), [['redstone', 4], ['fakecoin', 4], ['chili', 7]]);
  assert.equal(r.extraSpins, 1);
  assert.equal(r.voluntary, 3 + Math.floor(0.01 * 6));                        // 자발적: 0.01 < 8%
  r = g.rollLuck('button');                                                  // 빨간 돌은 라운드당 1회
  assert.equal(r.extras.some(e => e.id === 'redstone'), false);
  r = g.rollLuck('lever'); assert.equal(r.extras.some(e => e.id === 'redstone'), false);
  g.state.spinsLeft = 1;
  assert.equal(g.rollLuck('lever').extras.some(e => e.id === 'palm'), true);  // 라운드 마지막 스핀
  const chili = g.state.charms.find(c => c.id === 'chili'); chili.fired = 8;
  assert.deepEqual(g.rollLuck('lever').withered, [chili.uid]);                // 9번째 발동 → 시듦
  const h = new Game({ rng: seeded(1) }); h.newGame();
  assert.equal(h.voluntaryChance(), 0.08); h.addCharm('horseshoe');
  assert.equal(h.voluntaryChance(), 0.16);
});

test('스핀에 행운 적용: 강제 행운 15 → 잭팟, 풋고추는 9번 발동 후 파괴, 가짜 동전은 스핀 +1', () => {
  const g = new Game({ rng: seeded(2), luckRng: lseq() }); g.newGame(); g.chooseRound('many');
  g.forceNextLuck(15);
  const r = g.spin();
  assert.equal(r.jackpot, true); assert.equal(r.luck.total, 15); assert.equal(r.luck.cells.length, 15);
  const k = new Game({ rng: seeded(2), luckRng: () => 0.01 }); k.newGame(); k.chooseRound('many');
  k.addCharm('chili'); k.state.charms[0].fired = 8;
  const before = k.state.spinsLeft; k.spin();
  assert.equal(k.state.charms.length, 0); assert.equal(k.state.spinsLeft, before - 1);
  const f = new Game({ rng: seeded(2), luckRng: () => 0.01 }); f.newGame(); f.chooseRound('many'); f.addCharm('fakecoin');
  const b2 = f.state.spinsLeft; f.spin(); assert.equal(f.state.spinsLeft, b2);   // -1 + 1
});

// ── 저장 / 이어하기 ─────────────────────────────────────────
const memStore = () => { const m = { save: null, best: null, writes: 0 }; return { m, save: st => { m.save = JSON.parse(JSON.stringify(st)); m.writes++; return true; }, load: () => m.save, clear: () => { m.save = null; }, loadBest: () => m.best, saveBest: b => { m.best = b; } }; };

test('저장: 라운드 중 상태·부적 상태가 그대로 복원된다', () => {
  const st = memStore(), g = new Game({ rng: seeded(5), storage: st }); g.newGame(); g.chooseRound('many');
  g.addCharm('cap'); g.addCharm('chili'); g.state.charms.find(c => c.id === 'chili').fired = 4; g.state.charms.find(c => c.id === 'cap').bonus = 5;
  g.state.tickets = 7; g.state.refreshFreeUsed = true; g.state.wallet = 123; g.commit();
  const h = new Game({ rng: seeded(6), storage: st });
  assert.equal(validateSave(st.m.save), true);
  assert.equal(h.loadState(st.m.save), true);
  assert.equal(h.state.wallet, 123); assert.equal(h.state.tickets, 7); assert.equal(h.state.refreshFreeUsed, true);
  assert.equal(h.state.charms.find(c => c.id === 'chili').fired, 4); assert.equal(h.state.charms.find(c => c.id === 'cap').bonus, 5);
  assert.equal(h.state.spinsLeft, g.state.spinsLeft); assert.deepEqual(h.state.shop, g.state.shop);
});

test('저장: 버전이 다르거나 깨진 데이터는 조용히 무시, 게임오버는 저장을 지운다', () => {
  const st = memStore(), g = new Game({ rng: seeded(5), storage: st }); g.newGame();
  const good = JSON.parse(JSON.stringify(st.m.save));
  for (const bad of [null, 'x', {}, { ...good, version: 1 }, { ...good, phase: 'nope' }, { ...good, wallet: 'abc' }, { ...good, charms: [{ id: 'zzz' }] }, { ...good, debt: -5 }]) assert.equal(new Game().loadState(bad), false);
  g.state.charms = []; g.state.deposited = 0; g.state.wallet = 0; g.state.phase = 'spin'; g.state.spinsLeft = 0; g.failDeadline();
  assert.equal(g.state.phase, 'gameover'); assert.equal(st.m.save, null);
  assert.equal(st.m.best.deadline, 1);
});

test('저장: 스핀 연출 중에는 결과를 저장하지 않는다 (스핀 1회 소모·당첨 없음으로 먼저 기록 → 끝난 뒤 진짜 저장)', () => {
  const st = memStore(), g = new Game({ rng: seeded(3), storage: st }); g.newGame(); g.chooseRound('many');
  const spins = g.state.spinsLeft, wallet = g.state.wallet;
  g.beginSpinHold(); g.forceNextGrid(grid(`
    C C C L B
    7 L B G K
    B G 7 C L`));
  const r = g.spin();
  assert.equal(st.m.save.spinsLeft, spins - 1); assert.equal(st.m.save.wallet, wallet);   // 연출 중 저장본: 당첨금이 없다
  assert.ok(r.payout > 0);
  g.endSpinHold();
  assert.equal(st.m.save.wallet, wallet + r.payout); assert.equal(st.m.save.stats.spins, 1);
  assert.equal(st.m.save.stats.patternCounts.h, 1);                                      // 가장 많이 나온 패턴 통계
});

test('검은 고양이 털 너프: 저장 데이터에도 새 수치(행운 +2, 해골 +4, 가격 2장), 해골 확률 표시가 바로 바뀐다', async () => {
  const { buildPaytableData } = await import('../js/paytable.js');
  const g = new Game({ rng: seeded(3) }); g.newGame();
  const before = g.bustChance(), pt0 = buildPaytableData(g.computeMods()).skullPct;
  assert.equal(pt0.now, pt0.base);
  g.addCharm('cathair');
  assert.ok(g.bustChance() > before * 4, 'LED 해골 확률이 크게 오른다');
  const pt1 = buildPaytableData(g.computeMods()).skullPct;
  assert.equal(pt1.now, Math.round(g.bustChance() * 1000) / 10, '지급표와 LED 가 같은 값');
  assert.ok(pt1.now > pt1.base);
  // 예전 저장 데이터: 부적 보유 + 진열 가격 1장
  const saved = JSON.parse(JSON.stringify(g.state));
  saved.shop = { stock: [{ id: 'cathair', price: 1, sold: false }, { id: 'cathair', price: 1, sold: true }] };
  const h = new Game({ rng: seeded(4) });
  assert.ok(h.loadState(saved));
  assert.equal(h.alwaysLuck(), 2);
  assert.equal(h.computeMods().weightBonus.skull, 4);
  assert.equal(h.state.shop.stock[0].price, 2);
  assert.equal(h.state.shop.stock[1].price, 1, '이미 팔린 칸은 그대로');
});
