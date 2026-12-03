// ─────────────────────────────────────────────────────────────
//  ROCK BOTTOM — 게임 상수 / 규칙 테이블
//  (밸런스 조정은 이 파일만 고치면 됨)
// ─────────────────────────────────────────────────────────────

export const ROWS = 3;
export const COLS = 5;

// 심볼: 기본 가치 / 출현 가중치  (지급표 벽 종이는 이 표에서 자동으로 그려진다)
export const SYMBOLS = {
  cherry: { name: '체리', value: 2, weight: 30 },
  lemon:  { name: '레몬', value: 3, weight: 26 },
  bell:   { name: '종',   value: 4, weight: 17 },
  gem:    { name: '보석', value: 6, weight: 10 },
  seven:  { name: '세븐', value: 10, weight: 6 },
  key:    { name: '열쇠', value: 5, weight: 8 },
  skull:  { name: '해골', value: 0, weight: 3 },
};
export const SYMBOL_IDS = Object.keys(SYMBOLS);

// 패턴 정의(모양·배수·등급)는 patterns.js 의 데이터 표 하나에서 관리한다.

// 행운(LUCK): 0~15 정수. 스핀마다 (기본 + 부적 + 자발적)을 더해 15로 자른다.
export const LUCK_MAX = 15;
export const LUCK_BASE_MAX = 2;          // 기본 행운: 라운드 시작 때 0~2 무작위, 그 라운드 동안 유지
export const LUCK_VOLUNTARY = 0.08;      // 레버를 당길 때마다 8% 로 자발적 행운 발동 (녹슨 편자 하나당 +8%p)
export const LUCK_VOLUNTARY_MIN = 3, LUCK_VOLUNTARY_MAX = 8;   // 발동하면 이번 스핀에만 +3~+8

export const SKULL_BUST = 3;   // 이 개수 이상이면 그 스핀 당첨금 0
export const SKULL_HALF = 5;   // 이 개수 이상이면 지갑 절반 손실

export const ROUNDS_PER_DEADLINE = 3;

export const ROUND_OPTIONS = [
  { id: 'many', spins: 7, coins: 2, tickets: 0 },
  { id: 'few',  spins: 3, coins: 10, tickets: 2 },
];

// 기한별 빚
export const BASE_DEBTS = [60, 145, 360, 960, 2400];
export const DEBT_GROWTH = 2.5;
export function baseDebt(index) {
  if (index < BASE_DEBTS.length) return BASE_DEBTS[index];
  const extra = index - BASE_DEBTS.length + 1;
  return Math.round(BASE_DEBTS[BASE_DEBTS.length - 1] * Math.pow(DEBT_GROWTH, extra));
}

export const MAX_CHARMS = 6;
export const SHOP_SLOTS = 4;
// 티켓: 부적을 사는 화폐 (코인은 빚을 갚는 데만 쓴다). 기한을 넘기면 TICKETS_PER_DEADLINE 장, 라운드 옵션에 따라 추가. 다음 기한으로 이월.
export const TICKETS_PER_DEADLINE = 3;
export const REFRESH_TICKETS = 1;        // 선반 새로고침 비용 (기한마다 첫 1회는 무료)
export const STOCK_TIER_WEIGHTS = { 1: 35, 2: 30, 3: 20, 4: 10, 5: 5 };   // 선반 진열 확률: 부적 가격(티켓 수)별. 비싼 부적일수록 드물다
export const PHONE_OFFERS = 3;

// "다시!" 재평가 (녹슨 태엽 / 금 간 메트로놈)
export const AGAIN_BASE = 0.25;     // 녹슨 태엽 1개당 발동 확률
export const AGAIN_METRONOME = 0.15; // 금 간 메트로놈 1개당 +15%
export const AGAIN_MULT = 1.5;      // 재평가마다 당첨금 ×1.5 (이전 평가 대비, 누적)
export const AGAIN_MAX = 9;         // 연쇄 최대 9회

// 정산 단계 (3라운드 종료 후, 입금액+지갑이 남은 빚 이상일 때만)
export const SETTLE_SECONDS = 30;   // 입금할 수 있는 시간
export const SETTLE_URGENT = 10;    // 남은 시간이 이 이하면 틱이 빨라지고 형광등이 더 자주 깜빡임
export const SETTLE_FINE = 0.2;     // 시간 초과 강제 입금 뒤, 지갑에 남은 돈의 20% 를 벌금으로

export const SAVE_VERSION = 2;
