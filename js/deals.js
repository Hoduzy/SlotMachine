// ─────────────────────────────────────────────────────────────
//  전화 거래 — 기한을 넘길 때마다 3개 제시, 하나 선택 (또는 끊기)
//  gain / cost 는 문자열 또는 (game) => 문자열
//  apply(game) 가 실제 효과. state.mods(영구 수정치)를 건드린다.
// ─────────────────────────────────────────────────────────────
import { MAX_CHARMS } from './config.js';

export const DEALS = [
  {
    id: 'sevens',
    gain: '모든 세븐 가치 +3', cost: '해골 가중치 +2',
    apply(g) { const m = g.state.mods; m.symbolBonus.seven = (m.symbolBonus.seven || 0) + 3; m.weightBonus.skull = (m.weightBonus.skull || 0) + 2; },
  },
  {
    id: 'spins',
    gain: '스핀이 라운드마다 +1', cost: '상점 가격 +20%',
    apply(g) { const m = g.state.mods; m.spinBonus += 1; m.shopPriceMult *= 1.2; },
  },
  {
    id: 'freecharm',
    gain: '부적 하나를 공짜로', cost: '이번 빚 +25%',
    can: g => g.state.charms.length < MAX_CHARMS,
    apply(g) { g.giveRandomCharm(); g.state.debt = Math.ceil(g.state.debt * 1.25); },
  },
  {
    id: 'greed',
    gain: '모든 패턴 당첨금 ×1.5', cost: '스핀이 라운드마다 -1',
    can: g => g.baseSpinsFloor() > 1,
    apply(g) { const m = g.state.mods; m.globalMult *= 1.5; m.spinBonus -= 1; },
  },
  {
    id: 'fruit',
    gain: '체리·레몬 가치 +1', cost: '새로고침 비용 +2',
    apply(g) { const m = g.state.mods; m.symbolBonus.cherry = (m.symbolBonus.cherry || 0) + 1; m.symbolBonus.lemon = (m.symbolBonus.lemon || 0) + 1; m.refreshBonus += 2; },
  },
  {
    id: 'lines',
    gain: '가로 패턴 배수 +1', cost: '해골 가중치 +3',
    apply(g) { const m = g.state.mods; m.h3Bonus += 1; m.weightBonus.skull = (m.weightBonus.skull || 0) + 3; },
  },
  {
    id: 'cash',
    gain: g => `지금 바로 코인 +${cashAmount(g)}`, cost: '이번 빚 +15%',
    apply(g) { g.state.wallet += cashAmount(g); g.state.debt = Math.ceil(g.state.debt * 1.15); },
  },
  {
    id: 'shapes',
    gain: '지그·재그 패턴 배수 +3', cost: '상점 가격 +15%',
    apply(g) { const m = g.state.mods; m.vShapeBonus += 3; m.shopPriceMult *= 1.15; },
  },
  {
    id: 'bigjack',
    gain: '잭팟 배수 +10', cost: '세븐 가중치 -3',
    apply(g) { const m = g.state.mods; m.jackpotBonus += 10; m.weightBonus.seven = (m.weightBonus.seven || 0) - 3; },
  },
  {
    id: 'gems',
    gain: '보석 가중치 +4', cost: '라운드 시작 코인 -1',
    apply(g) { const m = g.state.mods; m.weightBonus.gem = (m.weightBonus.gem || 0) + 4; m.roundCoinBonus -= 1; },
  },
  {
    id: 'bones',
    gain: '해골 1개당 코인 +1', cost: '해골 가중치 +2',
    apply(g) { const m = g.state.mods; m.toothBonus += 1; m.weightBonus.skull = (m.weightBonus.skull || 0) + 2; },
  },
  {
    id: 'keys',
    gain: '열쇠 가치 +3', cost: '레몬 가중치 +6',
    apply(g) { const m = g.state.mods; m.symbolBonus.key = (m.symbolBonus.key || 0) + 3; m.weightBonus.lemon = (m.weightBonus.lemon || 0) + 6; },
  },
];

export const DEAL_MAP = Object.fromEntries(DEALS.map(d => [d.id, d]));

function cashAmount(g) { return 10 * (g.state.deadline + 1); }

export function dealText(deal, g) {
  const t = v => (typeof v === 'function' ? v(g) : v);
  return { gain: t(deal.gain), cost: t(deal.cost) };
}
