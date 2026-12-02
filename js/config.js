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

// 패턴 기본 배수
export const PATTERN_MULT = {
  h3: 1,        // 가로: 한 줄 안에서 어디든 같은 심볼 3연속
  h4: 3,        // 4연속
  h5: 6,        // 5연속
  vertical: 2,  // 세로 한 열 3개
  vshape: 6,    // V / 역V
  jackpot: 30,  // 15칸 전부
};

// V자: 위 왼끝 → 가운데 아래 → 위 오른끝  /  역V자는 그 반대
export const VSHAPES = [
  { id: 'v',  name: 'V자',  cells: [[0, 0], [1, 1], [2, 2], [1, 3], [0, 4]] },
  { id: 'iv', name: '역V자', cells: [[2, 0], [1, 1], [0, 2], [1, 3], [2, 4]] },
];

export const SKULL_BUST = 3;   // 이 개수 이상이면 그 스핀 당첨금 0
export const SKULL_HALF = 5;   // 이 개수 이상이면 지갑 절반 손실

export const ROUNDS_PER_DEADLINE = 3;

export const ROUND_OPTIONS = [
  { id: 'many', spins: 7, coins: 2 },
  { id: 'few',  spins: 3, coins: 8 },
];

// 기한별 빚
export const BASE_DEBTS = [50, 120, 300, 800, 2000];
export const DEBT_GROWTH = 2.5;
export function baseDebt(index) {
  if (index < BASE_DEBTS.length) return BASE_DEBTS[index];
  const extra = index - BASE_DEBTS.length + 1;
  return Math.round(BASE_DEBTS[BASE_DEBTS.length - 1] * Math.pow(DEBT_GROWTH, extra));
}

export const MAX_CHARMS = 6;
export const SHOP_SLOTS = 4;
export const REFRESH_BASE = 3;   // 새로고침 기본 비용 (상점 방문마다 초기화, 할 때마다 +1)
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

export const SAVE_VERSION = 1;
