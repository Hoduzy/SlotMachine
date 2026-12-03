// ─────────────────────────────────────────────────────────────
//  부적 정의. 같은 부적을 여러 개 가지면 효과가 중첩된다.
//  (효과 계산 자체는 game.js 의 computeMods / 라운드 처리에서)
// ─────────────────────────────────────────────────────────────

export const CHARMS = {
  rabbit:     { name: '토끼발',         price: 6,  desc: '체리 가치 +2' },
  eye:        { name: '유리 눈',        price: 10, desc: '스핀 전에 1열 결과를 미리 본다 (라운드당 1회)' },
  spoon:      { name: '휜 숟가락',      price: 12, desc: '세로 패턴 배수 +1' },
  lottery:    { name: '구멍 난 복권',   price: 15, desc: '잭팟 패턴(15칸) 배수 ×2' },
  tooth:      { name: '썩은 이빨',      price: 8,  desc: '해골 1개당 코인 +3 (해골 3개 규칙은 그대로)' },
  voodoo:     { name: '부두 인형',      price: 18, desc: '해골이 3개 이상 떠도 라운드당 1회 당첨금 보호' },
  pocketwatch:{ name: '금 간 회중시계', price: 20, desc: '라운드마다 스핀 +1' },
  card:       { name: '탄 카드',        price: 14, desc: '가로-XL(한 줄 5칸) 배수 +3' },
  moth:       { name: '병 속 나방',     price: 12, desc: '보석 가중치 +5' },
  cap:        { name: '녹슨 병뚜껑',    price: 10, desc: '라운드마다 코인 +2. 기한을 넘길 때마다 효과 +1' },
  wristwatch: { name: '고장 난 손목시계', price: 16, desc: '라운드 시작 보너스 코인 ×2' },
  gear:       { name: '녹슨 태엽',     price: 20, desc: '스핀 평가가 끝나면 25% 확률로 "다시!" — 모든 당첨 패턴을 한 번 더 평가(당첨금 ×1.5씩, 연쇄 최대 9회)' },
  metronome:  { name: '금 간 메트로놈', price: 12, desc: '"다시!" 발동 확률 +15% (녹슨 태엽이 있어야 작동)' },
  candle:     { name: '초 토막',        price: 30, desc: '트랩도어가 열려도 한 번 살아남는다. 사용 후 파괴' },
};

export const CHARM_IDS = Object.keys(CHARMS);
