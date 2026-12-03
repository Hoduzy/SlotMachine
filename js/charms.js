// ─────────────────────────────────────────────────────────────
//  부적 정의. 같은 부적을 여러 개 가지면 효과가 중첩된다.
//  (효과 계산 자체는 game.js 의 computeMods / 라운드 처리에서)
//  tickets: 상점 가격(티켓 장수 1~5). 코인 가격은 없다.
// ─────────────────────────────────────────────────────────────

export const CHARMS = {
  rabbit:     { name: '토끼발',         tickets: 1, desc: '체리 가치 +2' },
  eye:        { name: '유리 눈',        tickets: 2, desc: '스핀 전에 1열을 미리 본다. 라운드당 1회' },
  spoon:      { name: '휜 숟가락',      tickets: 2, desc: '세로 패턴 배수 +1' },
  lottery:    { name: '구멍 난 복권',   tickets: 5, desc: '잭팟 배수 ×2' },
  tooth:      { name: '썩은 이빨',      tickets: 3, desc: '해골 1개당 코인 +3. 해골 3개 규칙은 그대로' },
  voodoo:     { name: '부두 인형',      tickets: 4, desc: '해골 3개↑ 당첨 무효를 막는다. 라운드당 1회' },
  pocketwatch:{ name: '금 간 회중시계', tickets: 4, desc: '라운드마다 스핀 +1' },
  card:       { name: '탄 카드',        tickets: 3, desc: '가로-XL 배수 +3' },
  moth:       { name: '병 속 나방',     tickets: 3, desc: '보석 가중치 +5' },
  cap:        { name: '녹슨 병뚜껑',    tickets: 1, desc: '라운드마다 코인 +2. 기한을 넘길 때마다 +1' },
  wristwatch: { name: '고장 난 손목시계', tickets: 2, desc: '라운드 시작 코인 ×2' },
  gear:       { name: '녹슨 태엽',     tickets: 4, desc: '스핀이 끝나면 25% 확률로 "다시!". 당첨 패턴을 한 번 더 평가한다 (×1.5씩, 최대 9회)' },
  metronome:  { name: '금 간 메트로놈', tickets: 3, desc: '"다시!" 확률 +15%. 녹슨 태엽이 있어야 한다' },
  clover:     { name: '네잎 클로버 압화',   tickets: 2, desc: '행운 +1. 항상' },
  palm:       { name: '뒤집힌 손바닥 부적', tickets: 4, desc: '라운드 마지막 스핀 행운 +7' },
  redstone:   { name: '빨간 반짝이 돌',     tickets: 2, desc: '빨간 버튼 스핀 행운 +4. 라운드당 1회' },
  fakecoin:   { name: '가짜 동전',          tickets: 3, desc: '스핀마다 10% 확률로 행운 +4, 스핀 +1' },
  chili:      { name: '풋고추',             tickets: 1, desc: '스핀마다 15% 확률로 행운 +7. 9번 쓰면 시들어 부서진다' },
  horseshoe:  { name: '녹슨 편자',          tickets: 5, desc: '자발적 행운 확률 8% → 16%' },
  dice:       { name: '금 간 주사위',       tickets: 4, desc: '행운 심볼 선택 시 세븐·보석 가중치 ×3' },
  cathair:    { name: '검은 고양이 털',     tickets: 2, desc: '행운 +2. 대신 해골이 훨씬 자주 나온다.' },
  candle:     { name: '초 토막',        tickets: 5, desc: '트랩도어에서 한 번 살아남는다. 쓰면 사라진다' },
};

export const CHARM_IDS = Object.keys(CHARMS);

export const CHARMS_BY_TIER = [1, 2, 3, 4, 5].map(t => CHARM_IDS.filter(id => CHARMS[id].tickets === t));
