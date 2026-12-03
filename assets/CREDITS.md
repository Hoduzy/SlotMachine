# 에셋 출처 및 라이선스

이 폴더의 외부 에셋은 아래 두 팩에서 골라 정리한 것이다. 원본 zip(`assets/raw/`)은 저장소에 올리지 않는다.
여기에 없는 것(슬롯머신, ATM, LED, 트랩도어, 선반, 릴 심볼·부적 아이콘, 모든 소리)은 전부 코드로 생성한다.

---

## 1. Low Poly 3D PSX Horror Game Asset Pack — Room Assets (v01_03)

- 제작: **Ajay Karat | Devil's Work.shop** — http://devilswork.shop/
- 배포처: https://devilsworkshop.itch.io/low-poly-3d-psx-horror-game-asset-pack
- 라이선스: Devil's Work.shop 상용 에셋 라이선스 (팩에 포함된 `license.txt`)
  - 허용: 게임·인터랙티브 콘텐츠 제작에 상업적 포함 자유롭게 사용, 수정 가능
  - 금지: **에셋 자체를 에셋으로 재배포하는 것** (단독이든 묶음이든, 수정했더라도, 무료라도)
  - 크레딧 표기는 필수 아님(권장)
  - **공개 저장소·GitHub Pages 로 모델(`.glb`)을 그대로 공개하는 것은 프로젝트 소유자가 제작자에게 허용을 받았음** (프로젝트 소유자 확인. 허용 내용의 원문 기록은 이 저장소에 없음)
- 원본에는 텍스처가 없고 형상(UV 포함)만 있어서, 게임에서 아래 텍스처 팩의 이미지를 입혀 사용한다.

| 게임 파일 (`assets/models/`) | 원본 파일 | 처리 |
|---|---|---|
| `table.glb` | `GLB/Table02/Table02.glb` | 그대로 복사 |
| `chair.glb` | `GLB/Chair/Chair.glb` | 그대로 복사 |
| `ashtray.glb` | `GLB/Ashtray/Ashtray.glb` | 그대로 복사 |
| `cigarette.glb` | `GLB/CigretteUnlit/CigretteUnlit.glb` | 그대로 복사 |
| `pillbottle.glb` | `GLB/PillBottle01/PillBottle01.glb` | 그대로 복사 |
| `coffeemug.glb` | `GLB/CoffeeMug/CoffeeMug.glb` | 그대로 복사 |
| `newspaper.glb` | `GLB/Newspaper/Newspaper.glb` | 그대로 복사 |
| `phone.glb` | `GLB/Telephone/Telephone.glb` | 그대로 복사 |
| `bulb.glb` | `GLB/Bulb/Bulb.glb` | 그대로 복사 |
| `fluorescent.glb` | `GLB/CeliningLight02/CeliningLight.001.glb` | 그대로 복사 |
| `box01.glb` | `GLB/CardboardBox01/CardboardBox01.glb` | 그대로 복사 |
| `box02.glb` | `GLB/CardboardBox02/CardboardBox02.glb` | 그대로 복사 |
| `trashbag.glb` | `GLB/TrashBag01/TrashBag01.glb` | 그대로 복사 |
| `beercan.glb` | `GLB/BeerCan/BeerCan.glb` | 그대로 복사 |

팩에 이미 `.glb`가 들어 있어 FBX/OBJ 변환은 필요 없었다.

## 2. Horror Texture Pack 128x128 — Screaming Brain Studios

- 제작: **Screaming Brain Studios**
- 라이선스: **CC0 1.0 (퍼블릭 도메인)** — https://creativecommons.org/publicdomain/zero/1.0/
  제한 없음, 크레딧 불필요.

| 게임 파일 (`assets/textures/`) | 원본 파일 (`128x128/...`) |
|---|---|
| `wall_concrete.png` | `Wall/Horror_Wall_13-128x128.png` |
| `wall_grime.png` | `Wall/Horror_Wall_14-128x128.png` |
| `ceiling_concrete.png` | `Stone/Horror_Stone_12-128x128.png` |
| `floor_concrete.png` | `Floor/Horror_Floor_01-128x128.png` |
| `floor_plate.png` | `Floor/Horror_Floor_09-128x128.png` (트랩도어) |
| `metal_rust.png` | `Metal/Horror_Metal_09-128x128.png` |
| `metal_dark.png` | `Metal/Horror_Metal_02-128x128.png` |
| `metal_olive.png` | `Metal/Horror_Metal_12-128x128.png` |
| `metal_corrugated.png` | `Metal/Horror_Metal_05-128x128.png` |
| `metal_peeling.png` | `Metal/Horror_Metal_14-128x128.png` |
| `wood_stained.png` | `Wall/Horror_Wall_05-128x128.png` |
| `paper_old.png` | `Wall/Horror_Wall_02-128x128.png` |
| `grime_green.png` | `Misc/Horror_Misc_01-128x128.png` |
| `stain_blot.png` | `Stains/Horror_Stain_01-128x128.png` |
| `stain_mold.png` | `Stains/Horror_Stain_04-128x128.png` |
| `stain_drip.png` | `Stains/Horror_Stain_10-128x128.png` |
| `stain_soot.png` | `Stains/Horror_Stain_13-128x128.png` |

모두 원본이 128x128이라 크기 변경 없이 PNG로 다시 저장했다.

---

## 쓰지 않은 것
- 무기류(도끼, 총, 칼, 톱 등), 가구 대형품(침대, 소파, 옷장 등), 문·벽 유닛, 전자제품(TV, VCR, 라디오) — 방 구성에 맞지 않아 제외
- 텍스처 팩의 Brick/Stone 대부분, 철망·격자 계열 — 제외
- `.url` 바로가기, `FBX/`, `OBJ/`(+`.mtl`) 폴더 — GLB로 충분해서 제외
- 실행 파일·엔진 프로젝트·데모 파일은 두 팩에 없었다

---

## 동전 스프라이트 (사용자 제공)
- `sprites/coin.png` (16x20), `sprites/coin_spin.png` (68x20, 17px 4프레임): 사용자가 올린 `IMG_1308.png`, `IMG_1313.png`를 `tools/make_coin_sprites.py`로 박스 축소·5색 팔레트·이진 알파 변환한 것.
- 원본은 `originals/coin_still_original.png`, `originals/coin_spin_original.png`로 보관.

---

## 소리 (`assets/sounds/`)
- 현재 **외부 소리 파일은 하나도 쓰지 않는다.** 모든 소리는 `js/audio.js` 가 Web Audio 로 합성한다 (저작권 문제 없음).
- `assets/sounds/<이름>.mp3` 또는 `.ogg` 를 넣고 `npm run manifest` 를 돌리면 그 이름의 합성음을 대신 쓴다. 파일을 넣게 되면 **여기에 출처와 라이선스를 반드시 적을 것.**

## 아이콘 (`assets/icons/`, `apple-touch-icon.png`)
- 이 프로젝트에서 직접 그린 픽셀 슬롯머신 아이콘 (Pillow 로 생성). 외부 소스 없음.

## 폰트 (`assets/fonts/`)

- 둥근모꼴 - 김중태, 퍼블릭 도메인 (`DungGeunMo.woff`, `.woff2`. 웹폰트 변환본은 https://github.com/projectnoonnu/noonfonts_six 에서 받음)
- Neo둥근모 - neodgm 프로젝트, 라이선스는 저장소의 LICENSE 파일 기준 (https://github.com/neodgm/neodgm, 라이선스 사본: `LICENSE-NeoDunggeunmo.txt`). 대체(폴백) 폰트이며, 웹폰트 파일(`NeoDunggeunmo.woff2`)은 아직 저장소에 없다. 올리면 자동으로 쓰인다.

## 코드 / 라이브러리
- **three.js r160** — MIT License. 빌드 없이 CDN(jsdelivr)에서 불러온다 (저장소에 포함하지 않음).
- 릴 심볼·부적 아이콘, 슬롯머신·ATM·선반·LED·트랩도어 모델, 폰트(5×7 픽셀 폰트)는 모두 코드로 생성한 것이다.

---

## 라이선스가 확실하지 않은 파일 (공개 전 확인 필요)
1. `assets/models/*.glb` 14개 (Devil's Work.shop 팩) — 팩 라이선스는 "에셋 재배포 금지"다. 공개 저장소 / GitHub Pages 로 모델 파일이 그대로 내려가는 것은 **제작자 구두 허용**을 받았다고 프로젝트 소유자가 확인했지만, 이를 증명하는 **서면 기록이 저장소에 없다.** 허용 메일/메시지를 따로 보관해 둘 것.
2. `assets/sprites/coin.png`, `assets/sprites/coin_spin.png` 및 `assets/originals/*` — 프로젝트 소유자가 제공한 이미지(`IMG_1308.png`, `IMG_1313.png`)를 가공한 것이다. 원본의 제작자/출처/라이선스를 이 저장소에서는 **확인할 수 없다.** 직접 만든 것이 아니라면 교체하거나 출처를 확인할 것.
3. `assets/textures/*` (CC0) 는 문제 없음. 위 1·2 외에 불확실한 파일은 없다.
