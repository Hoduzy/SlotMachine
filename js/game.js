// ─────────────────────────────────────────────────────────────
//  게임 상태 머신 — 표시 계층(2D UI, 이후 3D 방)과 완전히 분리
//
//  phase 흐름:
//    choose ─(라운드 옵션 선택)→ spin ─(스핀 소진, endRound)→
//      · 1~2라운드 끝: shop → choose
//      · 3라운드 끝: "정산" 판정 (enterSettle)
//          - 이미 다 갚음            → phone → shop → choose (다음 기한)
//          - 입금+지갑 < 빚          → 바로 실패: (초 토막 있으면 생존 → shop) / gameover
//          - 입금+지갑 ≥ 빚          → settle (30초, ATM 입금 + 선반 이용, 레버 잠김)
//              · 입금으로 남은 빚 0   → phone
//              · 정산 중 구매로 지갑 < 남은 빚 → 즉시 실패 (위와 동일)
//              · 30초 초과           → ATM 이 강제로 빼감 + 벌금(남은 돈 20%) → phone
//
//  이벤트: change, spin, roundEnd, deadlinePassed, candleSaved, gameover,
//          settleStart, settlePaid, settleForced,
//          phoneAnswered, deal, buy, refresh, deposit, peek, roundStart
// ─────────────────────────────────────────────────────────────
import {
  ROWS, COLS, ROUND_OPTIONS, ROUNDS_PER_DEADLINE, baseDebt, MAX_CHARMS, SHOP_SLOTS,
  TICKETS_PER_DEADLINE, REFRESH_TICKETS, STOCK_TIER_WEIGHTS, PHONE_OFFERS, SAVE_VERSION, LUCK_MAX, LUCK_BASE_MAX, LUCK_VOLUNTARY, LUCK_VOLUNTARY_MIN, LUCK_VOLUNTARY_MAX, SETTLE_SECONDS, SETTLE_FINE, AGAIN_BASE, AGAIN_METRONOME, AGAIN_MULT, AGAIN_MAX,
} from './config.js';
import { CHARMS, CHARM_IDS, CHARMS_BY_TIER } from './charms.js';
import { DEALS, DEAL_MAP, dealText } from './deals.js';
import { defaultMods, buildWeights, rollGrid, applyLuck, evaluate, anticipation, skullChance } from './slot.js';

function freshDealMods() {
  return {
    symbolBonus: {}, weightBonus: {},
    spinBonus: 0, charmPriceAdd: 0, globalMult: 1,
    h3Bonus: 0, vShapeBonus: 0, jackpotBonus: 0,
    refreshBonus: 0, roundCoinBonus: 0, toothBonus: 0,
  };
}

function freshState() {
  return {
    version: SAVE_VERSION,
    phase: 'choose',
    deadline: 0,              // 0부터 (표시할 땐 +1)
    debt: baseDebt(0),
    deposited: 0,
    round: 1,                 // 현재 기한 안에서 1..3
    wallet: 0,
    spinsLeft: 0,
    roundOver: false,
    charms: [],               // [{ uid, id, bonus? }]
    nextUid: 1,
    tickets: 0,               // 부적을 사는 화폐 (기한 통과·라운드 옵션으로 얻고, 다음 기한으로 이월)
    freeRefresh: 0,           // 열쇠로 얻은 무료 새로고침권
    refreshFreeUsed: false,   // 이번 기한의 첫 무료 새로고침을 썼는가 (기한이 바뀌면 초기화)
    shop: null,               // { stock:[{id,price,sold}] } — price 는 티켓 장수
    eyeUses: 0,
    voodooUses: 0,
    peek: null,               // 유리 눈으로 미리 굴려둔 다음 그리드
    forced: null,             // 디버그용 강제 그리드
    forcedLuck: null,         // 디버그용: 다음 스핀의 행운을 이 값으로 고정
    luckBase: 0,              // 기본 행운 (라운드 시작 때 0~2, 그 라운드 동안 유지)
    mods: freshDealMods(),    // 전화 거래로 쌓인 영구 수정치
    deals: [],                // 받아들인 거래 id 목록
    phoneOffers: null,        // 전화 받았을 때 제시된 거래 id 3개
    settle: null,             // 정산 단계 { timeLeft } (phase === 'settle')
    lastResult: null,
    gameOverReason: null,
    stats: { spins: 0, totalWon: 0, biggestWin: 0, jackpots: 0, deadlinesCleared: 0, patternCounts: {} },
    log: [],
  };
}

const PHASES = ['choose', 'spin', 'shop', 'settle', 'phone'];
/** 저장 데이터가 이 버전에서 쓸 수 있는 모양인가 (아니면 조용히 버리고 새 게임) */
export function validateSave(sv) {
  try {
    if (!sv || typeof sv !== 'object' || sv.version !== SAVE_VERSION || !PHASES.includes(sv.phase)) return false;
    const num = (v, lo = 0, hi = 1e12) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
    if (!num(sv.deadline, 0, 1000) || !num(sv.debt, 1) || !num(sv.deposited) || !num(sv.round, 1, ROUNDS_PER_DEADLINE) || !num(sv.wallet) || !num(sv.spinsLeft, 0, 1000) || !num(sv.tickets, 0, 1e6)) return false;
    if (!Array.isArray(sv.charms) || sv.charms.length > 40 || !sv.charms.every(c => c && typeof c.id === 'string' && CHARMS[c.id])) return false;
    if (!Array.isArray(sv.deals) || !sv.deals.every(d => typeof d === 'string')) return false;
    if (sv.shop != null && !(Array.isArray(sv.shop.stock) && sv.shop.stock.every(it => it && CHARMS[it.id]))) return false;
    if (sv.phase === 'shop' && !sv.shop) return false;
    if (sv.phase === 'settle' && !(sv.settle && num(sv.settle.timeLeft, 0, 1e5))) return false;
    if (!sv.mods || typeof sv.mods !== 'object') return false;
    return true;
  } catch (e) { return false; }
}

export class Game {
  constructor({ rng = Math.random, luckRng = Math.random, storage = null } = {}) {
    this.rng = rng;
    this.luckRng = luckRng;     // 행운 관련 난수는 따로 (그리드 난수열을 건드리지 않게)
    this.storage = storage;
    this.listeners = {};
    this.state = null;
  }

  // ── 이벤트 ───────────────────────────────────────────────
  on(evt, fn) { (this.listeners[evt] ||= []).push(fn); return () => this.off(evt, fn); }
  off(evt, fn) { const l = this.listeners[evt]; if (l) this.listeners[evt] = l.filter(f => f !== fn); }
  emit(evt, data) {
    for (const fn of this.listeners[evt] || []) { try { fn(data); } catch (e) { console.error(e); } }
  }
  commit(evt, data) {
    this.save();
    if (evt) this.emit(evt, data);
    this.emit('change', this.state);
  }
  log(msg, kind = 'info') {
    this.state.log.push({ msg, kind });
    if (this.state.log.length > 60) this.state.log.splice(0, this.state.log.length - 60);
  }

  // ── 시작 / 저장 ──────────────────────────────────────────
  newGame() {
    this.state = freshState();
    this.log(`기한 1 시작. 빚 ${this.state.debt}코인.`, 'sys');
    this.commit('newGame');
  }
  loadState(saved) {
    if (!validateSave(saved)) return false;
    const base = freshState();
    this.state = { ...base, ...saved, mods: { ...base.mods, ...saved.mods }, stats: { ...base.stats, ...saved.stats, patternCounts: { ...(saved.stats && saved.stats.patternCounts) } }, peek: null, forced: null, forcedLuck: null };
    if (this.state.phase === 'settle') this.state.settle = { ...this.state.settle };
    if (this.state.shop && this.state.shop.stock) this.state.shop = { ...this.state.shop, stock: this.state.shop.stock.map(it => (it.sold || !CHARMS[it.id] ? it : { ...it, price: this.priceOf(it.id) })) };   // 부적 가격이 바뀌었으면 저장된 진열 가격도 지금 규칙으로 (효과는 원래 매번 CHARMS·computeMods 에서 계산)
    this.emit('change', this.state);
    return true;
  }
  /**
   * 스핀 연출 동안에는 결과를 저장하지 않는다 (연출을 보기 전에 앱을 닫고 다시 돌리는 되돌리기 꼼수 방지).
   * 대신 스핀 시작 때 "스핀 1회가 소모되고 당첨은 없는" 상태를 먼저 적어 두고, 연출이 끝난 뒤(endSpinHold) 진짜 상태를 저장한다.
   */
  beginSpinHold() {
    if (!this.storage || !this.state) return;
    const s = this.state, snap = JSON.parse(JSON.stringify(s));
    snap.spinsLeft = Math.max(0, snap.spinsLeft - 1); snap.peek = null; snap.lastResult = null; snap.forced = null; snap.forcedLuck = null;
    if (snap.spinsLeft === 0) snap.roundOver = true;
    this.storage.save(snap);
    this.hold = true;
  }
  endSpinHold() { this.hold = false; this.save(); }
  save() {
    if (!this.storage || !this.state || this.hold) return;
    if (this.state.phase === 'gameover') this.storage.clear();
    else this.storage.save(this.state);
  }

  // ── 부적 / 수정치 ────────────────────────────────────────
  count(id) { return this.state.charms.filter(c => c.id === id).length; }

  /** 부적 + 거래를 합친 최종 슬롯 수정치 */
  computeMods() {
    const d = this.state.mods;
    const n = id => this.count(id);
    const m = defaultMods();
    m.symbolBonus = { ...d.symbolBonus };
    m.symbolBonus.cherry = (m.symbolBonus.cherry || 0) + 2 * n('rabbit');
    m.weightBonus = { ...d.weightBonus };
    m.weightBonus.gem = (m.weightBonus.gem || 0) + 5 * n('moth');
    const pm = m.patternMult;
    pm.h += d.h3Bonus;                                   // 거래: 가로 배수 +1
    pm.hxl += 3 * n('card');                             // 탄 카드: 가로-XL 배수 +3
    pm.v += n('spoon');                                  // 휜 숟가락: 세로 배수 +1
    pm.zig += d.vShapeBonus; pm.zag += d.vShapeBonus;    // 거래: 지그·재그 배수 +3
    pm.jackpot = (pm.jackpot + d.jackpotBonus) * Math.pow(2, n('lottery'));   // 구멍 난 복권: 잭팟 패턴 배수 ×2
    m.globalMult = d.globalMult;
    m.toothPerSkull = 3 * n('tooth') + d.toothBonus;
    m.weightBonus.skull = (m.weightBonus.skull || 0) + 4 * n('cathair');             // 검은 고양이 털(저주): 해골 가중치 +4
    if (n('dice')) m.luckSymbolMult = { seven: Math.pow(3, n('dice')), gem: Math.pow(3, n('dice')) };   // 금 간 주사위
    return m;
  }
  weights() { return buildWeights(this.computeMods().weightBonus); }
  /** 이번 스핀에 해골 3개 이상(= 당첨 무효)이 나올 확률 — 부적/거래로 가중치가 바뀌면 같이 바뀐다 */
  bustChance() { return skullChance(this.weights()); }
  /** "다시!" 발동 확률: 녹슨 태엽이 있어야 하고, 태엽·메트로놈 개수만큼 누적 (최대 95%) */
  againChance() {
    const gears = this.count('gear');
    if (!gears) return 0;
    return Math.min(0.95, AGAIN_BASE * gears + AGAIN_METRONOME * this.count('metronome'));
  }

  addCharm(id) {
    if (this.state.charms.length >= MAX_CHARMS) return null;
    const c = { uid: this.state.nextUid++, id };
    if (id === 'cap') c.bonus = 2;
    this.state.charms.push(c);
    return c;
  }
  giveRandomCharm() {
    const id = CHARM_IDS[Math.floor(this.rng() * CHARM_IDS.length)];
    const c = this.addCharm(id);
    if (c) this.log(`공짜 부적: ${CHARMS[id].name}`, 'good');
    return c;
  }
  discardCharm(uid) {
    const i = this.state.charms.findIndex(c => c.uid === uid);
    if (i < 0) return false;
    const [c] = this.state.charms.splice(i, 1);
    this.log(`${CHARMS[c.id].name}을(를) 버렸다.`);
    this.commit('discard', c);
    return true;
  }

  // ── 라운드 ───────────────────────────────────────────────
  capIncome() { return this.state.charms.filter(c => c.id === 'cap').reduce((a, c) => a + (c.bonus || 0), 0); }
  baseSpinsFloor() { return Math.min(...ROUND_OPTIONS.map(o => o.spins)) + this.count('pocketwatch') + this.state.mods.spinBonus; }

  roundOptions() {
    const d = this.state.mods;
    return ROUND_OPTIONS.map(o => ({
      id: o.id,
      spins: Math.max(1, o.spins + this.count('pocketwatch') + d.spinBonus),
      coins: Math.max(0, (o.coins + d.roundCoinBonus) * Math.pow(2, this.count('wristwatch'))),
      tickets: o.tickets || 0,
      capCoins: this.capIncome(),
    }));
  }

  chooseRound(optionId) {
    const s = this.state;
    if (s.phase !== 'choose') return false;
    const opt = this.roundOptions().find(o => o.id === optionId);
    if (!opt) return false;
    s.spinsLeft = opt.spins;
    s.wallet += opt.coins + opt.capCoins;
    if (opt.tickets) this.addTickets(opt.tickets, 'round');
    s.luckBase = Math.floor(this.luckRng() * (LUCK_BASE_MAX + 1));          // 기본 행운 0~2, 이 라운드 동안 유지
    s.charms.forEach(c => { if (c.id === 'redstone') c.used = false; });    // 빨간 반짝이 돌: 라운드당 1회
    s.eyeUses = this.count('eye');
    s.voodooUses = this.count('voodoo');
    s.peek = null;
    s.roundOver = false;
    s.lastResult = null;
    s.phase = 'spin';
    this.log(`라운드 ${s.round}: 스핀 ${opt.spins}회, 코인 +${opt.coins + opt.capCoins}` + (opt.tickets ? `, 티켓 +${opt.tickets}` : ''), 'sys');
    this.commit('roundStart', opt);
    return true;
  }

  // ── 티켓 ────────────────────────────────────────────────
  /** 티켓 증감. source: 'round' | 'deadline' | 'buy' | 'refresh' (연출이 출처를 본다) */
  addTickets(n, source = 'round') {
    const s = this.state; const before = s.tickets;
    s.tickets = Math.max(0, s.tickets + n);
    this.emit('tickets', { delta: s.tickets - before, before, after: s.tickets, source });
  }

  // ── 행운 ────────────────────────────────────────────────
  /** 항상 발동하는 부적의 행운 (네잎 클로버 +1, 검은 고양이 털 +2) */
  alwaysLuck() { return this.count('clover') * 1 + this.count('cathair') * 2; }
  /** 레버를 당기기 전에 이미 확정된 행운 = 기본 + 항상 발동 부적 */
  confirmedLuck() { return Math.min(LUCK_MAX, (this.state ? this.state.luckBase : 0) + this.alwaysLuck()); }
  /** 자발적 행운 확률 (녹슨 편자 하나당 +8%p) */
  voluntaryChance() { return Math.min(1, LUCK_VOLUNTARY * (1 + this.count('horseshoe'))); }
  /**
   * 레버를 당긴 순간의 행운 계산. 확률형 부적과 자발적 행운을 여기서 굴린다.
   * source: 'lever' | 'button'.  반환 { base, always, extras:[{uid,id,add}], voluntary, total, withered:[uid], extraSpins }
   */
  rollLuck(source = 'lever') {
    const s = this.state, lr = this.luckRng;
    const base = s.luckBase, always = this.alwaysLuck();
    const extras = [], withered = []; let extraSpins = 0;
    for (const c of s.charms) {
      if (c.id === 'palm' && s.spinsLeft === 1) extras.push({ uid: c.uid, id: c.id, add: 7 });                         // 라운드 마지막 스핀
      else if (c.id === 'redstone' && source === 'button' && !c.used) { c.used = true; extras.push({ uid: c.uid, id: c.id, add: 4 }); }
      else if (c.id === 'fakecoin' && lr() < 0.10) { extras.push({ uid: c.uid, id: c.id, add: 4 }); extraSpins++; }
      else if (c.id === 'chili' && lr() < 0.15) {
        extras.push({ uid: c.uid, id: c.id, add: 7 }); c.fired = (c.fired || 0) + 1;
        if (c.fired >= 9) withered.push(c.uid);                                                                       // 9번 발동하면 시들어서 파괴
      }
    }
    let voluntary = 0;
    if (lr() < this.voluntaryChance()) voluntary = LUCK_VOLUNTARY_MIN + Math.floor(lr() * (LUCK_VOLUNTARY_MAX - LUCK_VOLUNTARY_MIN + 1));
    const total = Math.min(LUCK_MAX, base + always + extras.reduce((a, e) => a + e.add, 0) + voluntary);
    return { base, always, extras, voluntary, total, withered, extraSpins };
  }
  /** 디버그: 다음 스핀의 행운을 n 으로 고정 */
  forceNextLuck(n) { this.state.forcedLuck = n == null ? null : Math.max(0, Math.min(LUCK_MAX, Math.floor(n))); }

  // ── 스핀 ────────────────────────────────────────────────
  canSpin() { const s = this.state; return s.phase === 'spin' && s.spinsLeft > 0; }

  /** 유리 눈: 다음 스핀을 미리 굴려두고 1열만 공개 */
  usePeek() {
    const s = this.state;
    if (!this.canSpin() || s.eyeUses <= 0 || s.peek) return null;
    s.peek = s.forced || rollGrid(this.weights(), this.rng);
    s.forced = null;
    s.eyeUses--;
    const col = s.peek.map(row => row[0]);
    this.log(`유리 눈이 1열을 본다: ${col.join(', ')}`);
    this.commit('peek', col);
    return col;
  }
  peekColumn() { return this.state.peek ? this.state.peek.map(row => row[0]) : null; }

  /** 디버그/테스트용: 다음 스핀 결과 고정 */
  forceNextGrid(grid) { this.state.forced = grid.map(r => r.slice()); this.state.peek = null; }

  spin(source = 'lever') {
    const s = this.state;
    if (!this.canSpin()) return null;
    const mods0 = this.computeMods(), weights0 = buildWeights(mods0.weightBonus);
    // 행운: 강제 그리드(디버그)에는 적용하지 않는다. 강제 행운(forceNextLuck)이 있으면 그 값으로.
    let luck = null;
    if (s.forcedLuck != null) luck = { base: s.luckBase, always: this.alwaysLuck(), extras: [], voluntary: 0, total: s.forcedLuck, withered: [], extraSpins: 0, forced: true };
    else if (!s.forced) luck = this.rollLuck(source);
    const hadPeek = !!s.peek;
    let grid = s.peek || s.forced || rollGrid(weights0, this.rng);
    let luckInfo = null;
    if (luck && luck.total > 0) {
      const r = applyLuck(grid, luck.total, weights0, this.luckRng, { mult: mods0.luckSymbolMult, avoidCol0: hadPeek });
      grid = r.grid; luckInfo = { ...luck, symbol: r.symbol, cells: r.cells };
    } else if (luck) luckInfo = { ...luck, symbol: null, cells: [] };
    s.peek = null; s.forced = null; s.forcedLuck = null;
    s.spinsLeft--;
    if (luck && luck.extraSpins) { s.spinsLeft += luck.extraSpins; this.log(`가짜 동전: 남은 스핀 +${luck.extraSpins}`, 'good'); }
    if (luck && luck.withered.length) for (const uid of luck.withered) { const i = s.charms.findIndex(c => c.uid === uid); if (i >= 0) { s.charms.splice(i, 1); this.log('풋고추가 시들어서 부서졌다.', 'bad'); } }
    s.stats.spins++;

    const ev = evaluate(grid, this.computeMods());
    const walletBefore = s.wallet;
    let payout = ev.gross;
    let protectedByVoodoo = false;
    if (ev.bust) {
      if (s.voodooUses > 0 && ev.gross > 0) { s.voodooUses--; protectedByVoodoo = true; }
      else payout = 0;
    }
    // 평가 목록: [0] = 원래 평가, 이후 = "다시!" 재평가 (모든 당첨 패턴을 한 번 더, 이전보다 ×1.5)
    const allowed = !ev.bust || protectedByVoodoo;
    const evaluations = [{ k: 0, mult: 1, wins: ev.wins.map(w => ({ ...w, k: 0 })), total: ev.patternTotal }];
    const chance = this.againChance();
    if (allowed && ev.wins.length && chance > 0) {
      for (let k = 1; k <= AGAIN_MAX; k++) {
        if (!(this.rng() < chance)) break;
        const mult = Math.pow(AGAIN_MULT, k);
        const wins = ev.wins.map(w => ({ ...w, amount: Math.round(w.amount * mult), mult: w.mult, k, again: mult }));
        evaluations.push({ k, mult, wins, total: wins.reduce((a, w) => a + w.amount, 0) });
      }
    }
    const patternTotal = evaluations.reduce((a, e) => a + e.total, 0);
    if (allowed) payout = patternTotal + ev.toothBonus;
    let lost = 0;
    if (ev.halfLoss) { lost = Math.floor(s.wallet / 2); s.wallet -= lost; }
    s.wallet += payout;
    const keyTicket = ev.keyWin && payout > 0;
    if (keyTicket) s.freeRefresh++;

    s.stats.totalWon += payout;
    s.stats.biggestWin = Math.max(s.stats.biggestWin, payout);
    if (ev.jackpot && payout > 0) s.stats.jackpots++;
    if (allowed) for (const w of ev.wins) s.stats.patternCounts[w.type] = (s.stats.patternCounts[w.type] || 0) + 1;

    const result = {
      ...ev, wins: evaluations.flatMap(e => e.wins), baseWins: ev.wins, evaluations, againCount: evaluations.length - 1,
      patternTotal, gross: payout, payout, protectedByVoodoo, lost, keyTicket, walletBefore, walletAfter: s.wallet,
      anticipation: anticipation(grid), spinsLeft: s.spinsLeft, luck: luckInfo,
    };
    s.lastResult = result;
    if (s.spinsLeft === 0) s.roundOver = true;

    if (ev.bust && !protectedByVoodoo) this.log(`해골 ${ev.skulls}개. 당첨금이 사라졌다.`, 'bad');
    else if (protectedByVoodoo) this.log(`해골 ${ev.skulls}개… 부두 인형이 대신 찔렸다. +${payout}`, 'good');
    else if (payout > 0) this.log(`+${payout}코인 (${ev.wins.map(w => w.name).join(', ') || '이빨'})`, 'good');
    if (lost) this.log(`해골 ${ev.skulls}개! 지갑의 절반(${lost})을 잃었다.`, 'bad');
    if (keyTicket) this.log('열쇠 당첨: 무료 새로고침권 +1', 'good');
    if (evaluations.length > 1) this.log(`다시! ×${evaluations.length - 1} — 재평가 당첨금 누적`, 'good');

    this.commit('spin', result);
    return result;
  }

  // ── 라운드 / 기한 종료 ──────────────────────────────────
  endRound() {
    const s = this.state;
    if (s.phase !== 'spin' || s.spinsLeft > 0) return false;
    s.roundOver = false;
    this.emit('roundEnd', { round: s.round, deadline: s.deadline });
    if (s.round < ROUNDS_PER_DEADLINE) {
      s.round++;
      this.openShop();
      this.commit();
      return true;
    }
    // 3라운드 종료 → 바로 판정하지 않고 "정산 단계"로
    this.enterSettle();
    return true;
  }

  // ── 정산 단계 ────────────────────────────────────────────
  /** 남은 빚 (입금하지 않은 만큼) */
  owed() { const s = this.state; return Math.max(0, s.debt - s.deposited); }

  /**
   * 3라운드 종료 직후 호출. "ATM 에 이미 입금한 돈 + 지갑" 을 빚과 비교한다. (= 지갑 ≥ 남은 빚)
   *  · 이미 다 갚았음 → 바로 기한 통과
   *  · 합쳐도 모자람   → 기다리지 않고 바로 실패 (초 토막이 있으면 한 번 생존)
   *  · 충분함         → 정산 단계: SETTLE_SECONDS 초 안에 ATM 에 입금. 이 동안 선반 상점 이용 가능.
   */
  enterSettle() {
    const s = this.state;
    const owed = this.owed();
    if (owed === 0) { this.passDeadline('already'); return; }
    if (s.deposited + s.wallet < s.debt) { this.failDeadline('short'); return; }
    s.phase = 'settle';
    s.settle = { timeLeft: SETTLE_SECONDS, whole: SETTLE_SECONDS };
    s.shop = { stock: this.rollStock() };   // 정산 중에도 선반 이용 가능 (phase 는 그대로 settle)
    s.peek = null;
    this.log(`정산 단계: 남은 빚 ${owed}. ${SETTLE_SECONDS}초 안에 ATM에 입금해라.`, 'sys');
    this.commit('settleStart', { owed, wallet: s.wallet, seconds: SETTLE_SECONDS });
  }

  /** 정산 시간 흐름. 시간이 다 되면 ATM 이 강제로 빼간다. 남은 시간(초)을 돌려준다. */
  tickSettle(dt) {
    const s = this.state;
    if (!s || s.phase !== 'settle' || !s.settle) return 0;
    const before = Math.ceil(s.settle.timeLeft);
    s.settle.timeLeft = Math.max(0, s.settle.timeLeft - dt);
    if (s.settle.timeLeft <= 0) { this.forceSettle(); return 0; }
    if (Math.ceil(s.settle.timeLeft) !== before) this.save();           // 새로고침으로 시간을 되돌리지 못하게 초마다 저장
    return s.settle.timeLeft;
  }

  /** 시간 초과: 트랩도어 대신 ATM 이 지갑에서 남은 빚만큼 빼가고, 벌금으로 남은 돈의 20% 를 더 가져간다. */
  forceSettle() {
    const s = this.state;
    if (s.phase !== 'settle') return false;
    const owed = this.owed();
    s.wallet -= owed; s.deposited += owed;
    const fine = Math.floor(s.wallet * SETTLE_FINE);
    s.wallet -= fine;
    this.log(`시간 초과! ATM이 지갑에서 ${owed}을 빼갔다. 벌금 ${fine}.`, 'bad');
    this.emit('settleForced', { owed, fine, wallet: s.wallet });
    this.passDeadline('forced');
    return true;
  }

  /** 기한 통과 → 전화 */
  passDeadline(via) {
    const s = this.state;
    if (via === 'already') this.log(`기한 ${s.deadline + 1} 통과. 빚 ${s.debt} 상환 완료.`, 'good');
    else if (via === 'paid') this.log(`기한 ${s.deadline + 1} 통과. 정산 중 빚을 모두 입금했다.`, 'good');
    else this.log(`기한 ${s.deadline + 1} 강제 정산 완료.`, 'sys');
    s.stats.deadlinesCleared++;
    this.advanceDeadline();
    s.settle = null; s.shop = null;
    s.phase = 'phone';
    this.addTickets(TICKETS_PER_DEADLINE, 'deadline');          // 빚 완납 → 티켓 3장
    s.phoneOffers = null;
    this.commit('deadlinePassed', { deadline: s.deadline, via });
  }

  /** 갚을 방법이 없다 → 초 토막이 있으면 한 번 생존(부적 파괴), 없으면 트랩도어 게임오버. reason: short */
  failDeadline(reason = 'short') {
    const s = this.state;
    const wasSettle = s.phase === 'settle';
    const candle = s.charms.find(c => c.id === 'candle');
    if (candle) {
      s.charms = s.charms.filter(c => c !== candle);
      this.log('트랩도어가 열렸다… 초 토막이 타올라 다리를 붙잡았다. 초는 사라졌다.', 'bad');
      this.advanceDeadline();
      s.settle = null;
      this.openShop();
      this.commit('candleSaved', { deadline: s.deadline });
      return true;
    }
    s.settle = null; s.shop = null;
    s.phase = 'gameover';
    const why = { short: `입금 ${s.deposited} + 지갑 ${s.wallet} 으로는 남은 빚 ${Math.max(0, s.debt - s.deposited)} 을 갚을 수 없었다.` }[reason];
    s.gameOverReason = `기한 ${s.deadline + 1}: 빚 ${s.debt} 중 ${s.deposited}만 갚았다. ${why || ''}`.trim();
    this.log(wasSettle ? '정산 중 갚을 돈이 모자라졌다. 바닥이 열렸다.' : '바닥이 열렸다.', 'bad');
    this.recordBest();
    this.commit('gameover', { reason: s.gameOverReason, why: reason });
    return true;
  }

  advanceDeadline() {
    const s = this.state;
    s.deadline++;
    s.debt = baseDebt(s.deadline);
    s.deposited = 0;
    s.round = 1;
    s.refreshFreeUsed = false;                  // 기한마다 첫 새로고침 1회 무료
    for (const c of s.charms) if (c.id === 'cap') c.bonus = (c.bonus || 2) + 1;
  }

  recordBest() {
    if (!this.storage) return;
    const s = this.state;
    const prev = this.storage.loadBest() || { deadline: 0, biggestWin: 0 };
    this.storage.saveBest({
      deadline: Math.max(prev.deadline || 0, s.deadline + 1),
      biggestWin: Math.max(prev.biggestWin || 0, s.stats.biggestWin),
    });
  }

  /** 마지막 라운드인데 지갑+입금으로도 빚이 모자란 상태 (심장박동 연출용) */
  isDanger() {
    const s = this.state;
    return s.round === ROUNDS_PER_DEADLINE && (s.phase === 'spin' || s.phase === 'choose') && s.deposited + s.wallet < s.debt;
  }
  /** 탁자 LED "기한: x / 3" 의 x — 현재 기한에서 끝난 라운드 수 */
  roundsDone() {
    const s = this.state;
    if (s.phase === 'settle') return ROUNDS_PER_DEADLINE;
    return s.round - 1 + (s.phase === 'spin' && s.spinsLeft === 0 ? 1 : 0);
  }

  // ── ATM ────────────────────────────────────────────────
  depositable() { const s = this.state; return Math.max(0, Math.min(s.wallet, s.debt - s.deposited)); }
  deposit(amount) {
    const s = this.state;
    if (s.phase === 'gameover') return 0;
    const a = Math.max(0, Math.min(Math.floor(amount), this.depositable()));
    if (a <= 0) return 0;
    s.wallet -= a;
    s.deposited += a;
    this.log(`ATM 입금 ${a}. (${s.deposited} / ${s.debt})`);
    if (s.phase === 'settle' && s.deposited >= s.debt) {      // 남은 빚 0 → 카운트다운 정지, 영수증, 기한 통과 → 전화
      this.emit('settlePaid', { amount: a });
      this.passDeadline('paid');
      return a;
    }
    this.commit('deposit', a);
    return a;
  }

  // ── 상점 (가격은 전부 티켓) ──────────────────────────────
  priceOf(id) { return CHARMS[id].tickets + this.state.mods.charmPriceAdd; }
  /** 가격(티켓 장수)별 확률(35/30/20/10/5%)로 등급을 뽑고, 그 등급에서 부적 하나. 같은 부적은 한 진열에 한 번만 */
  rollStock() {
    const pools = CHARMS_BY_TIER.map(l => l.slice());
    const stock = [];
    for (let i = 0; i < SHOP_SLOTS; i++) {
      const tiers = pools.map((l, k) => (l.length ? k + 1 : 0)).filter(Boolean);
      if (!tiers.length) break;
      let r = this.rng() * tiers.reduce((a, t) => a + STOCK_TIER_WEIGHTS[t], 0), tier = tiers[tiers.length - 1];
      for (const t of tiers) { r -= STOCK_TIER_WEIGHTS[t]; if (r < 0) { tier = t; break; } }
      const pool = pools[tier - 1];
      const id = pool.splice(Math.floor(this.rng() * pool.length), 1)[0];
      stock.push({ id, price: this.priceOf(id), sold: false });
    }
    return stock;
  }
  openShop() {
    const s = this.state;
    s.shop = { stock: this.rollStock() };
    s.phase = 'shop';
  }
  /** 새로고침 안내: kind 'first'(기한 첫 1회 무료) | 'key'(열쇠 무료권) | 'pay'(티켓), cost 는 지불할 티켓 */
  refreshInfo() {
    const s = this.state;
    if (!s.refreshFreeUsed) return { kind: 'first', cost: 0, left: 1 };
    if (s.freeRefresh > 0) return { kind: 'key', cost: 0, left: s.freeRefresh };
    return { kind: 'pay', cost: REFRESH_TICKETS + s.mods.refreshBonus, left: 0 };
  }
  refreshPrice() { return this.refreshInfo().cost; }
  refreshShop() {
    const s = this.state;
    if (s.phase !== 'shop' && s.phase !== 'settle') return false;
    const info = this.refreshInfo();
    if (info.kind === 'first') { s.refreshFreeUsed = true; this.log('이번 기한 첫 새로고침 (무료).'); }
    else if (info.kind === 'key') { s.freeRefresh--; this.log('무료 새로고침권 사용.'); }
    else {
      if (s.tickets < info.cost) return false;
      this.addTickets(-info.cost, 'refresh');
      this.log(`선반 새로고침 -${info.cost}장`);
    }
    s.shop.stock = this.rollStock();
    this.commit('refresh');
    return true;
  }
  buy(index) {
    const s = this.state;
    if (s.phase !== 'shop' && s.phase !== 'settle') return false;
    const item = s.shop.stock[index];
    if (!item || item.sold || s.tickets < item.price || s.charms.length >= MAX_CHARMS) return false;
    this.addTickets(-item.price, 'buy');
    item.sold = true;
    this.addCharm(item.id);
    this.log(`${CHARMS[item.id].name} 구입 -${item.price}장`, 'good');
    this.commit('buy', item);
    return true;
  }
  leaveShop() {
    const s = this.state;
    if (s.phase !== 'shop') return false;
    s.shop = null;
    s.phase = 'choose';
    this.commit();
    return true;
  }

  // ── 전화 ────────────────────────────────────────────────
  answerPhone() {
    const s = this.state;
    if (s.phase !== 'phone') return null;
    if (!s.phoneOffers) {
      const pool = DEALS.filter(d => !d.can || d.can(this)).map(d => d.id);
      const offers = [];
      for (let i = 0; i < PHONE_OFFERS && pool.length; i++) offers.push(pool.splice(Math.floor(this.rng() * pool.length), 1)[0]);
      s.phoneOffers = offers;
      this.commit('phoneAnswered', offers);
    }
    return s.phoneOffers;
  }
  acceptDeal(index) {
    const s = this.state;
    if (s.phase !== 'phone' || !s.phoneOffers) return false;
    const deal = DEAL_MAP[s.phoneOffers[index]];
    if (!deal) return false;
    const text = dealText(deal, this);
    deal.apply(this);
    s.deals.push(deal.id);
    s.phoneOffers = null;
    this.log(`거래 성립: ${text.gain} / 대가: ${text.cost}`, 'sys');
    this.openShop();
    this.commit('deal', deal.id);
    return true;
  }
  hangUp() {
    const s = this.state;
    if (s.phase !== 'phone') return false;
    s.phoneOffers = null;
    this.log('전화를 끊었다.');
    this.openShop();
    this.commit('hangUp');
    return true;
  }
}

export { ROWS, COLS };
