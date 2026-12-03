# 소리 파일 (선택)

이 폴더에 아래 이름의 `.mp3` 또는 `.ogg` 를 넣으면 합성음 대신 자동으로 쓴다 (없으면 Web Audio 합성음).
넣은 뒤 `npm run manifest` 로 `assets/manifest.json` 을 다시 만들고, `assets/CREDITS.md` 에 출처·라이선스를 적는다.

`lever` `reel_spin` `reel_stop` `win_small` `win_pattern` `jackpot` `coin` `coin_rain` `skull` `ticket`
`phone_ring` `phone_voice` `atm_beep` `atm_receipt` `shop_buy` `trapdoor` `ambience_hum` `fluorescent_buzz` `heartbeat` `wind`

- `ambience_hum`, `fluorescent_buzz`, `wind` 는 이음매 없는 반복 소리여야 한다.
- 나머지는 짧은 원샷. 음높이(연속 패턴마다 반음 상승)는 재생 속도로 맞춘다.
