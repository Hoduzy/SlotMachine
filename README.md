# ROCK BOTTOM

지하 방에 갇혀 슬롯머신으로 빚을 갚는 1인칭 공포 로그라이크 (브라우저용).

**현재: 2단계** — PS1 스타일 3D 방에서 플레이. (1단계 2D 규칙 확인 화면은 `2d.html`)

## 조작 (마우스 / 터치 공통)
- **드래그**: 좌우로 둘러보기 (손을 떼면 가까운 방향으로 스냅, 빠르게 튕기면 다음 방향). 위아래로 끌면 발밑 해치도 볼 수 있다. 화면 양옆 ◀ ▶ 버튼·키보드 ←/→ 도 가능
- **정면 슬롯머신**: 라운드 시작 시 화면의 위/아래 카드 중 하나를 탭 → 레버(빨간 공) 또는 빨간 버튼 = 스핀 (스페이스바도 가능). 상점 단계에서 레버 = 다음 라운드
- **머신 아래 명판 6칸**: 내 부적. 탭하면 설명 / 유리 눈 사용 / 버리기
- **왼쪽 ATM**: +1 / +5 / +10 / ALL 키로 입금
- **오른쪽 선반**: 라운드 사이에 부적 탭 → 구매. 왼쪽 기둥 포스트잇 = 새로고침
- **뒤쪽 전화기**: 기한을 넘기면 울린다. 탭해서 받기
- **탁자 위 신문** 또는 오른쪽 위 `?`: 현재 규칙·확률·거래·기록

## 실행
ES 모듈을 쓰므로 `index.html`을 더블클릭(file://)하면 안 되고 로컬 서버가 필요합니다.
```
python3 -m http.server 8000     # → http://localhost:8000
```
- `http://localhost:8000/2d.html#debug` : 2D 규칙 확인 화면 + 디버그 버튼 (다음 스핀 고정, +50코인, 부적 추가)
- 3D 화면에서는 브라우저 콘솔에서 `game`, `ui` 객체로 상태 확인 가능
- 스페이스바 = 레버

## 연출 요약 (3D)
- **릴 창**: 칸 배경은 거의 검정, 심볼은 채도 높은 32x32 픽셀 아트(자체 발광, 팔레트·디더링 제외), 굵은 주황 테두리.
- **LED**: 왼쪽 남은 스핀 / 오른쪽 해골 아이콘 + "이번 스핀에 해골 3개 이상일 확률(%)". 부적·거래로 가중치가 바뀌면 즉시 갱신. (지갑 코인은 상단 HTML 줄에 표시)
- **당첨 평가**: 패턴을 하나씩 — 가로 노랑 / 세로 하늘색 / V·역V 분홍 / 잭팟 흰색 테두리 + 0.4초 금색 도형 + 분홍 당첨금 팝업 + 쌓이는 파티클(최대 400개). 이어질수록 음높이↑ 속도↑.
- **다시!**: 부적 `녹슨 태엽`(25%, 중첩) / `금 간 메트로놈`(+15%) — 평가 후 확률로 모든 패턴을 한 번 더 평가, 재평가마다 당첨금 ×1.5 누적, 연쇄 최대 9회.
- **연출 단계**: 한 스핀 누적 당첨금이 빚의 10/20/50/100% 를 넘으면 `잭팟` → `대단한` → `엄청난` → `굉장한 잭팟`. 카메라 접근(최대 20%), 앞판 노랗게, 빨간 별이 화면 전체로. 최종 단계는 0.3초 샛노란 번쩍임 후 1초에 걸쳐 원위치.
- **상호작용 강조**: 레버·빨간 버튼·선반 부적·ATM·전화기는 커서/손가락이 올라가거나 지금 조작 가능하면 노란(#ffd23a) 외곽선이 빛난다.

## 밸런스 / 지급표
- 수치는 전부 `js/config.js` (심볼 가치·가중치, 패턴 배수, 기한별 빚). 벽의 **지급표 종이**는 이 데이터와 현재 부적/거래 효과에서 자동으로 그려지고, 값이 바뀌면 파란 볼펜으로 고쳐 쓴 모양이 된다. 지급표를 탭하면 확대된다.
- 가로 패턴은 한 줄 안에서 어디서든 같은 심볼이 3칸 이상 이어지면 인정(3연속 ×1, 4연속 ×3, 5연속 ×6). 세로 ×2, V/역V ×6, 전체 ×30.
- **통과율 시뮬레이션**: 실제 게임 로직으로 첫 기한(빚 50)을 1만 판 돌려 본다.
  - 터미널: `npm run sim` (판 수·기한 번호는 `node tools/sim.mjs 10000 0`)
  - 브라우저 콘솔(3D 화면): `simulate()` / `simulate(5000, 1)`
  - 정책: 3라운드 내내 같은 옵션, 번 코인은 즉시 ATM 입금, 상점 구매 없음.

## 테스트
```
node --test tests/*.test.mjs     # 또는 npm test
```

## 구조
| 파일 | 역할 |
|---|---|
| `js/config.js` | 심볼 가치/가중치, 패턴 배수, 빚 테이블 등 모든 숫자 |
| `js/charms.js` | 부적 12종 정의 |
| `js/deals.js` | 전화 거래 12종 |
| `js/slot.js` | 그리드 생성·패턴 판정 (순수 함수) |
| `js/game.js` | 게임 상태 머신 (라운드/상점/ATM/기한/전화) + 이벤트 |
| `js/storage.js` | localStorage (모든 실패를 try/catch로 무시) |
| `js/assets.js`, `js/icons.js` | 에셋 교체 구조 + 절차적 픽셀 아이콘 |
| `js/ui2d.js` | 1단계 2D 화면 (`2d.html`) |
| `js/ui3d.js` | 3D 화면 컨트롤러: 시점 드래그, 탭 레이캐스트, 스핀 연출, 자막/패널 |
| `js/render/ps1.js` | 저해상도(짧은 변 360px) 렌더 타깃 + 정점 스내핑 + 16색 팔레트·Bayer 디더·노이즈·비네팅. 알파 마커 3단계: 일반 / 화면 요소(최대 밝기 = LED 글자의 60%) / 글자 획(팔레트·디더링 제외) |
| `js/render/display.js` | 2레이어 디스플레이: 배경(팔레트·디더링) + 글자 획(후처리 제외, LED/ATM 숫자·버튼 라벨만) |
| `js/audio.js` | 효과음 (assets/sounds/*.mp3 가 있으면 사용, 없으면 Web Audio 합성) |
| `js/paytable.js` · `js/render/paytable.js` | 지급표 데이터(게임 데이터에서 자동 생성) / 벽에 붙은 구겨진 A4 종이 + 잉크 글자 |
| `js/sim.js` | 개발용 통과율 시뮬레이터 |
| `js/render/pixfont.js` | 5x7 비트맵 픽셀 폰트 (3D 안의 글자는 전부 이걸로, 한글 없음) |
| `js/icons.js` | 릴 심볼·부적 32x32 픽셀 아트 (색 3~4개 + 1px 갈색 외곽선). `assets/images/` 에 png 가 있으면 그걸로 교체 |
| `js/render/textures.js` | 텍스처 로더 (파일 → 없으면 절차적 노이즈), NearestFilter |
| `js/render/models.js` | 소품 GLB 로더 (파일 → 없으면 코드 도형), 크기 자동 맞춤 |
| `js/render/machine.js` | 슬롯머신 (코드 전용): 릴 화면, LED, 레버, 버튼, 트레이, 부적 명판 |
| `js/render/room.js` | 방·형광등·ATM·선반·전화기·탁자·트랩도어 배치 |
| `js/render/led.js` | 7세그먼트 LED 그리기 |

## 에셋 교체
아래 경로에 파일을 넣으면 코드로 만든 것 대신 그 파일을 씁니다 (없으면 자동으로 코드 생성본 사용).
```
assets/images/symbols/cherry.png  lemon / bell / gem / seven / key / skull
assets/images/charms/<id>.png     rabbit eye spoon lottery tooth voodoo pocketwatch card moth cap wristwatch candle
assets/models/<table|chair|ashtray|cigarette|pillbottle|coffeemug|newspaper|phone|bulb|fluorescent|box01|box02|trashbag|beercan>.glb
assets/textures/<wall_concrete|floor_concrete|metal_rust|...>.png   (목록은 js/render/textures.js 의 PROCEDURAL)
assets/sounds/<pattern|coin|again|stage|flash|whoosh>.mp3   (없으면 합성음)
```

파일을 지우면 자동으로 코드 생성본으로 돌아갑니다. 출처·라이선스는 `assets/CREDITS.md`.

## GitHub Pages 배포
1. 이 저장소를 GitHub에 push (index.html이 저장소 루트에 있어야 함).
2. 저장소 **Settings → Pages**.
3. **Source: Deploy from a branch**, Branch: 배포할 브랜치(예: `main`), 폴더 `/ (root)` → **Save**.
4. 1~2분 뒤 `https://<사용자명>.github.io/<저장소명>/` 에서 실행. 아이패드 Safari에서도 같은 주소로 접속.
   (공유 → 홈 화면에 추가하면 전체 화면 앱처럼 실행됨)

빌드 과정이 없으므로 push할 때마다 자동으로 갱신됩니다. 모든 경로가 상대 경로라 하위 폴더 주소에서도 동작합니다.
