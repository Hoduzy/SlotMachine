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
  clover:     { name: '네잎 클로버 압화',   price: 20, desc: '항상 행운 +1' },
  palm:       { name: '뒤집힌 손바닥 부적', price: 25, desc: '라운드 마지막 스핀에 행운 +7' },
  redstone:   { name: '빨간 반짝이 돌',     price: 18, desc: '빨간 버튼으로 스핀하면 그 스핀에 행운 +4 (라운드당 1회)' },
  fakecoin:   { name: '가짜 동전',          price: 22, desc: '스핀마다 10% 확률로 행운 +4, 발동하면 남은 스핀 +1' },
  chili:      { name: '풋고추',             price: 15, desc: '스핀마다 15% 확률로 행운 +7. 9번 발동하면 시들어서 파괴' },
  horseshoe:  { name: '녹슨 편자',          price: 30, desc: '자발적 행운 확률 8% → 16%' },
  dice:       { name: '금 간 주사위',       price: 28, desc: '행운 심볼을 뽑을 때 세븐과 보석의 가중치 ×3' },
  cathair:    { name: '검은 고양이 털',     price: 12, desc: '행운 +3. 대신 해골 가중치 +2 (저주)' },
  candle:     { name: '초 토막',        price: 30, desc: '트랩도어가 열려도 한 번 살아남는다. 사용 후 파괴' },
};

export const CHARM_IDS = Object.keys(CHARMS);
