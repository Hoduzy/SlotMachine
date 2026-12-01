# ROCK BOTTOM

지하 방에 갇혀 슬롯머신으로 빚을 갚는 1인칭 공포 로그라이크 (브라우저용).

**현재: 1단계** — 2D 화면에서 규칙 전체(슬롯·패턴·해골·부적·상점·ATM·기한·전화 거래·저장)가 동작.

## 실행
ES 모듈을 쓰므로 `index.html`을 더블클릭(file://)하면 안 되고 로컬 서버가 필요합니다.
```
python3 -m http.server 8000     # → http://localhost:8000
```
- `http://localhost:8000/#debug` : 다음 스핀 고정(잭팟·V·해골 등), +50코인, 부적 추가 버튼
- 스페이스바 = 레버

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
| `js/ui2d.js` | 1단계 2D 화면 (2단계에서 3D로 교체) |

## 에셋 교체
아래 경로에 파일을 넣으면 코드로 만든 것 대신 그 파일을 씁니다 (없으면 자동으로 코드 생성본 사용).
```
assets/images/symbols/cherry.png  lemon / bell / gem / seven / key / skull
assets/images/charms/<id>.png     rabbit eye spoon lottery tooth voodoo pocketwatch card moth cap wristwatch candle
assets/models/*.glb               (2단계)
assets/sounds/*.mp3               (3단계)
```

## GitHub Pages 배포
1. 이 저장소를 GitHub에 push (index.html이 저장소 루트에 있어야 함).
2. 저장소 **Settings → Pages**.
3. **Source: Deploy from a branch**, Branch: 배포할 브랜치(예: `main`), 폴더 `/ (root)` → **Save**.
4. 1~2분 뒤 `https://<사용자명>.github.io/<저장소명>/` 에서 실행. 아이패드 Safari에서도 같은 주소로 접속.
   (공유 → 홈 화면에 추가하면 전체 화면 앱처럼 실행됨)

빌드 과정이 없으므로 push할 때마다 자동으로 갱신됩니다. 모든 경로가 상대 경로라 하위 폴더 주소에서도 동작합니다.
