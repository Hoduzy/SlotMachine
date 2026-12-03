// ─────────────────────────────────────────────────────────────
//  1단계 2D 화면 — 규칙 검증용. 게임 로직은 전부 game.js 에 있고
//  이 파일은 state 를 그리고 입력을 game 메서드로 넘기기만 한다.
//  (2단계에서 3D 방이 이 파일을 대체)
// ─────────────────────────────────────────────────────────────
import { ROWS, COLS, SYMBOLS, SYMBOL_IDS, ROUNDS_PER_DEADLINE, MAX_CHARMS, baseDebt } from './config.js';
import { CHARMS, CHARM_IDS } from './charms.js';
import { DEAL_MAP, dealText } from './deals.js';
import { patternSummary } from './paytable.js';
import { getSymbolIcon, iconElement, ICON_SIZE } from './icons.js';

const $ = sel => document.querySelector(sel);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const pad = (n, w) => String(Math.max(0, Math.floor(n))).padStart(w, '0');

export class UI2D {
  constructor(game, storage) {
    this.game = game;
    this.storage = storage;
    this.busy = false;
    this.display = null;          // 연출 중 덮어쓸 표시값 { wallet }
    this.phoneStage = 'ring';     // ring | talk
    this.cells = [];
    this.buildReels();
    this.bindStatic();
    game.on('change', () => { if (!this.busy) this.render(); });
    game.on('deadlinePassed', () => { this.phoneStage = 'ring'; });
    game.on('roundStart', () => { $('#win-readout').textContent = ''; $('#win-total').textContent = ''; });
    game.on('candleSaved', () => this.toast('초 토막이 대신 타버렸다. 살아남았다.', 'bad'));
    game.on('gameover', () => this.flash('red', 900));
    game.on('settleForced', d => this.toast(`삐— 시간 초과. ATM이 ${d.owed}을 빼갔다. 벌금 ${d.fine}.`, 'bad'));
    // 정산 단계(30초): 2D 화면에서도 시간이 흐르게
    setInterval(() => { if (game.state && game.state.phase === 'settle') game.tickSettle(0.5); }, 500);
    if (location.hash.includes('debug')) this.buildDebug();
  }

  // ── 초기 구성 ─────────────────────────────────────────────
  buildReels() {
    const wrap = $('#reels');
    wrap.innerHTML = '';
    for (let r = 0; r < ROWS; r++) {
      this.cells[r] = [];
      for (let c = 0; c < COLS; c++) {
        const cell = el('div', 'cell');
        const cv = document.createElement('canvas');
        cv.width = cv.height = ICON_SIZE;
        cv.className = 'px';
        cell.appendChild(cv);
        wrap.appendChild(cell);
        this.cells[r][c] = { cell, ctx: cv.getContext('2d'), sym: null };
        this.setCell(r, c, SYMBOL_IDS[(r * 2 + c) % 6]);
      }
    }
  }
  setCell(r, c, sym) {
    const o = this.cells[r][c];
    o.sym = sym;
    o.ctx.clearRect(0, 0, ICON_SIZE, ICON_SIZE);
    if (sym) o.ctx.drawImage(getSymbolIcon(sym), 0, 0);
  }

  bindStatic() {
    const tap = (sel, fn) => $(sel).addEventListener('click', e => { e.preventDefault(); fn(); });
    tap('#btn-spin', () => this.doSpin());
    tap('#btn-eye', () => { if (!this.busy && this.game.usePeek()) this.render(); });
    tap('#btn-refresh', () => { if (!this.busy) this.game.refreshShop(); });
    tap('#btn-leave', () => { if (!this.busy) this.game.leaveShop(); });
    document.querySelectorAll('[data-dep]').forEach(b => b.addEventListener('click', e => {
      e.preventDefault();
      if (this.busy) return;
      const v = b.dataset.dep;
      this.game.deposit(v === 'all' ? Infinity : Number(v));
    }));
    // 키보드: 스페이스 = 레버
    window.addEventListener('keydown', e => { if (e.code === 'Space' && !$('#modal').classList.contains('open')) { e.preventDefault(); this.doSpin(); } });
  }

  // ── 렌더 ─────────────────────────────────────────────────
  render() {
    const g = this.game, s = g.state;
    if (!s) return;
    const wallet = this.display ? this.display.wallet : s.wallet;

    // 상단
    $('#hud-deadline').textContent = `기한 ${s.deadline + 1}`;
    $('#hud-round').textContent = s.phase === 'phone' ? '—' : `라운드 ${Math.min(s.round, ROUNDS_PER_DEADLINE)} / ${ROUNDS_PER_DEADLINE}`;
    $('#table-led').textContent = `기한: ${g.roundsDone()} / ${ROUNDS_PER_DEADLINE}`;
    document.body.classList.toggle('danger', g.isDanger());

    // 슬롯머신 LED
    $('#led-spins').textContent = pad(s.spinsLeft, 2);
    $('#led-coins').textContent = pad(wallet, 5);
    $('#tickets-readout').textContent = String(s.tickets);
    if (!this.busy) $('#luck-readout').textContent = `LUCK ${g.confirmedLuck()}`;      // 레버 전: 확정 행운(기본 + 상시 부적)

    // 버튼 / 라운드 선택
    const spinBox = $('#spin-controls'), chooseBox = $('#choose-box'), shopNote = $('#shop-note');
    spinBox.hidden = s.phase !== 'spin';
    chooseBox.hidden = s.phase !== 'choose';
    shopNote.hidden = s.phase !== 'shop' && s.phase !== 'settle';
    if (s.phase === 'settle' && s.settle) shopNote.innerHTML = `<p class="bad">정산 — 빚을 갚을 수 있다. ATM에 입금해라. 남은 시간 ${Math.ceil(s.settle.timeLeft)}초 · 남은 빚 ${g.owed()}</p>`;
    $('#btn-spin').disabled = this.busy || !g.canSpin();
    const eye = $('#btn-eye');
    eye.hidden = g.count('eye') === 0;
    eye.disabled = this.busy || s.eyeUses <= 0 || !!s.peek || !g.canSpin();
    eye.textContent = `유리 눈 (${s.eyeUses})`;
    $('#voodoo-info').textContent = g.count('voodoo') ? `부두 인형 보호 ${s.voodooUses}회 남음` : '';
    if (s.phase === 'choose') this.renderChoose();

    // 유리 눈으로 본 1열 표시
    for (let r = 0; r < ROWS; r++) this.cells[r][0].cell.classList.toggle('peeked', !!s.peek);
    if (s.peek && !this.busy) for (let r = 0; r < ROWS; r++) this.setCell(r, 0, s.peek[r][0]);

    // ATM
    const remain = Math.max(0, s.debt - s.deposited);
    $('#atm-debt').textContent = remain;
    $('#atm-total').textContent = `${s.deposited} / ${s.debt}`;
    const roundsLeft = s.phase === 'phone' ? ROUNDS_PER_DEADLINE : ROUNDS_PER_DEADLINE - g.roundsDone();
    $('#atm-rounds').textContent = roundsLeft;
    $('#atm-next').textContent = baseDebt(s.deadline + 1);
    const canDep = !this.busy && g.depositable() > 0;
    document.querySelectorAll('[data-dep]').forEach(b => {
      b.disabled = !canDep || (b.dataset.dep !== 'all' && Number(b.dataset.dep) > g.depositable());
    });

    // 선반
    this.renderShop();
    this.renderCharms();
    this.renderRules();
    this.renderLog();
    this.renderModal();
  }

  renderChoose() {
    const g = this.game, s = g.state;
    const box = $('#choose-options');
    box.innerHTML = '';
    $('#choose-title').textContent = `라운드 ${s.round} — 하나를 고른다`;
    for (const o of g.roundOptions()) {
      const b = el('button', 'btn big');
      const cap = o.capCoins ? ` (+병뚜껑 ${o.capCoins})` : '';
      b.innerHTML = `<b>스핀 ${o.spins}회</b><br>코인 +${o.coins}${cap}` + (o.tickets ? `<br>티켓 +${o.tickets}장` : '');
      b.addEventListener('click', e => { e.preventDefault(); if (!this.busy) g.chooseRound(o.id); });
      box.appendChild(b);
    }
  }

  renderShop() {
    const g = this.game, s = g.state;
    const open = s.phase === 'shop' || s.phase === 'settle';
    $('#shelf').classList.toggle('closed', !open);
    const list = $('#shop-items');
    list.innerHTML = '';
    if (!open) {
      list.appendChild(el('p', 'muted', '선반은 라운드 사이에만 열린다.'));
    } else {
      s.shop.stock.forEach((item, i) => {
        const c = CHARMS[item.id];
        const card = el('div', 'item' + (item.sold ? ' sold' : ''));
        card.appendChild(iconElement('charm', item.id, 2));
        const info = el('div', 'item-info');
        info.appendChild(el('b', null, c.name));
        info.appendChild(el('small', null, c.desc));
        card.appendChild(info);
        const btn = el('button', 'btn', item.sold ? '팔림' : `${item.price}장`);
        btn.disabled = item.sold || s.tickets < item.price || s.charms.length >= MAX_CHARMS || this.busy;
        btn.addEventListener('click', e => { e.preventDefault(); g.buy(i); });
        card.appendChild(btn);
        list.appendChild(card);
      });
    }
    const rb = $('#btn-refresh');
    rb.hidden = !open; $('#btn-leave').hidden = s.phase !== 'shop';
    if (open) {
      const ri = g.refreshInfo();
      rb.textContent = ri.kind === 'first' ? '새로고침 (이번 기한 첫 1회 무료)' : ri.kind === 'key' ? `새로고침 (무료권 ${ri.left})` : `새로고침 ${ri.cost}장`;
      rb.disabled = ri.kind === 'pay' && s.tickets < ri.cost;
    }
    $('#free-refresh').textContent = s.freeRefresh ? `무료 새로고침권 ${s.freeRefresh}` : '';
  }

  renderCharms() {
    const g = this.game, s = g.state;
    const box = $('#charms');
    box.innerHTML = '';
    for (let i = 0; i < MAX_CHARMS; i++) {
      const c = s.charms[i];
      const slot = el('div', 'charm-slot' + (c ? '' : ' empty'));
      if (c) {
        slot.appendChild(iconElement('charm', c.id, 1.5));
        const name = CHARMS[c.id].name + (c.id === 'cap' ? ` +${c.bonus}` : '');
        slot.appendChild(el('span', null, name));
        slot.title = CHARMS[c.id].desc;
        const x = el('button', 'x', '×');
        x.title = '버리기';
        x.addEventListener('click', e => {
          e.preventDefault(); e.stopPropagation();
          if (!this.busy && confirm(`${CHARMS[c.id].name}을(를) 버릴까?`)) g.discardCharm(c.uid);
        });
        slot.appendChild(x);
        slot.addEventListener('click', () => this.toast(`${CHARMS[c.id].name}: ${CHARMS[c.id].desc}`));
      }
      box.appendChild(slot);
    }
    $('#charm-count').textContent = `${s.charms.length} / ${MAX_CHARMS}`;
  }

  renderRules() {
    const g = this.game, s = g.state;
    const m = g.computeMods(), w = g.weights();
    const totalW = SYMBOL_IDS.reduce((a, id) => a + w[id], 0);
    const rows = SYMBOL_IDS.map(id => {
      const v = SYMBOLS[id].value + (m.symbolBonus[id] || 0);
      return `<tr><td>${SYMBOLS[id].name}</td><td>${v}</td><td>${w[id]}</td><td>${(w[id] / totalW * 100).toFixed(1)}%</td></tr>`;
    }).join('');
    const deals = s.deals.map(id => { const t = dealText(DEAL_MAP[id], g); return `<li>${t.gain} / <span class="bad">${t.cost}</span></li>`; }).join('');
    $('#rules').innerHTML = `
      <table><tr><th>심볼</th><th>가치</th><th>가중치</th><th>확률</th></tr>${rows}</table>
      <p>${patternSummary(m)}</p>
      <p>전체 배수 ×${+m.globalMult.toFixed(3)} · 해골당 +${m.toothPerSkull} · 부적 가격 +${s.mods.charmPriceAdd}장</p>
      ${deals ? `<p>받아들인 거래:</p><ul>${deals}</ul>` : ''}`;
  }

  renderLog() {
    const box = $('#log');
    const entries = this.game.state.log.slice(-14).reverse();
    box.innerHTML = '';
    for (const e of entries) box.appendChild(el('div', 'log-' + e.kind, e.msg));
  }

  // ── 모달: 시작 / 전화 / 게임오버 ─────────────────────────
  renderModal() {
    const s = this.game.state;
    const m = $('#modal'), body = $('#modal-body');
    if (s.phase === 'phone') {
      m.classList.add('open');
      if (this.phoneStage === 'ring' && !s.phoneOffers) this.renderRing(body);
      else this.renderDeals(body);
    } else if (s.phase === 'gameover') {
      m.classList.add('open');
      this.renderGameOver(body);
    } else if (!this.startShown) {
      m.classList.remove('open');
    }
  }

  renderRing(body) {
    body.innerHTML = '';
    body.appendChild(el('div', 'ring', '☎ 따르르르릉…'));
    body.appendChild(el('p', null, `기한 ${this.game.state.deadline}을(를) 넘겼다. 뒤쪽 벽의 다이얼 전화기가 울린다.`));
    const row = el('div', 'row');
    const a = el('button', 'btn big', '받는다');
    a.addEventListener('click', e => { e.preventDefault(); this.phoneStage = 'talk'; this.game.answerPhone(); this.render(); });
    const h = el('button', 'btn', '무시한다');
    h.addEventListener('click', e => { e.preventDefault(); this.game.hangUp(); });
    row.append(a, h);
    body.appendChild(row);
  }

  renderDeals(body) {
    const g = this.game;
    const offers = g.answerPhone() || [];
    if (body.dataset.offers === offers.join(',')) return; // 타자 연출 중복 방지
    body.dataset.offers = offers.join(',');
    body.innerHTML = '';
    const voice = el('p', 'voice');
    body.appendChild(voice);
    const row = el('div', 'deals');
    offers.forEach((id, i) => {
      const t = dealText(DEAL_MAP[id], g);
      const b = el('button', 'btn deal');
      b.innerHTML = `<b>${t.gain}</b><br><span class="bad">대신 ${t.cost}</span>`;
      b.addEventListener('click', e => { e.preventDefault(); delete body.dataset.offers; g.acceptDeal(i); });
      row.appendChild(b);
    });
    const h = el('button', 'btn', '수화기를 내려놓는다');
    h.addEventListener('click', e => { e.preventDefault(); delete body.dataset.offers; g.hangUp(); });
    row.style.visibility = 'hidden'; h.style.visibility = 'hidden';
    body.append(row, h);
    this.typewrite(voice, '…빚을 갚았군…  착하지…  거래를 하자… 하나만… 골라…').then(() => {
      row.style.visibility = ''; h.style.visibility = '';
    });
  }

  async typewrite(node, text) {
    node.textContent = '';
    for (const ch of text) {
      node.textContent += Math.random() < 0.06 ? '▓' : ch;
      await sleep(ch === ' ' ? 60 : 35);
      if (node.textContent.endsWith('▓')) node.textContent = node.textContent.slice(0, -1) + ch;
    }
  }

  renderGameOver(body) {
    const s = this.game.state;
    const best = this.storage.loadBest();
    body.innerHTML = '';
    body.appendChild(el('h2', 'bad', '바닥이 열렸다.'));
    body.appendChild(el('p', null, s.gameOverReason || ''));
    const st = s.stats;
    body.appendChild(el('p', 'muted', `넘긴 기한 ${st.deadlinesCleared} · 스핀 ${st.spins} · 총 획득 ${st.totalWon} · 최대 당첨 ${st.biggestWin} · 잭팟 ${st.jackpots}`));
    if (best) body.appendChild(el('p', 'muted', `최고 기록: 기한 ${best.deadline} 도달 · 최대 당첨 ${best.biggestWin}`));
    const b = el('button', 'btn big', '다시 내려간다');
    b.addEventListener('click', e => { e.preventDefault(); this.game.newGame(); });
    body.appendChild(b);
  }

  showStart(hasSave) {
    this.startShown = true;
    const m = $('#modal'), body = $('#modal-body');
    m.classList.add('open');
    body.innerHTML = '';
    body.appendChild(el('h1', 'title', 'ROCK BOTTOM'));
    body.appendChild(el('p', null, '좁은 지하 방. 슬롯머신 하나, ATM 하나, 바닥엔 해치.'));
    body.appendChild(el('p', 'muted', '3라운드마다 빚을 갚아라. 못 갚으면 바닥이 열린다.'));
    const row = el('div', 'row');
    const close = () => { this.startShown = false; m.classList.remove('open'); this.render(); };
    if (hasSave) {
      const c = el('button', 'btn big', '이어하기');
      c.addEventListener('click', e => { e.preventDefault(); if (this.game.loadState(this.storage.load())) close(); else { this.game.newGame(); close(); } });
      row.appendChild(c);
    }
    const n = el('button', 'btn big', hasSave ? '새 게임' : '시작');
    n.addEventListener('click', e => { e.preventDefault(); this.game.newGame(); close(); });
    row.appendChild(n);
    body.appendChild(row);
  }

  // ── 스핀 연출 ─────────────────────────────────────────────
  async doSpin() {
    const g = this.game;
    if (this.busy || !g.canSpin()) return;
    this.busy = true;
    const peeked = !!g.state.peek;
    const res = g.spin();
    this.display = { wallet: res.walletBefore };
    this.render();
    if (res.luck) $('#luck-readout').textContent = `LUCK ${res.luck.total}` + (res.luck.voluntary ? ` (자발적 +${res.luck.voluntary})` : '') + (res.luck.extras.length ? ` (부적 ${res.luck.extras.map(e => '+' + e.add).join(' ')})` : '');
    $('#win-readout').textContent = '';
    for (const row of this.cells) for (const o of row) o.cell.classList.remove('hit', 'dim', 'tense', 'peeked');

    // 레버
    const lever = $('#btn-spin');
    lever.classList.add('pulled');
    setTimeout(() => lever.classList.remove('pulled'), 260);

    await this.animateReels(res, peeked);
    await this.showWins(res);

    this.display = null;
    this.busy = false;
    this.render();
    if (g.state.roundOver) {
      await sleep(600);
      $('#win-readout').textContent = '스핀이 바닥났다.';
      await sleep(500);
      g.endRound();
    }
  }

  animateReels(res, peeked) {
    return new Promise(resolve => {
      const stopped = Array(COLS).fill(false);
      if (peeked) stopped[0] = true;
      const t0 = performance.now();
      const stopAt = [];
      for (let c = 0; c < COLS; c++) stopAt[c] = 380 + c * 230;
      if (res.anticipation) stopAt[COLS - 1] += 1200;
      let tick = 0;
      const step = () => {
        const t = performance.now() - t0;
        tick++;
        for (let c = 0; c < COLS; c++) {
          if (stopped[c]) continue;
          if (t >= stopAt[c]) {
            stopped[c] = true;
            for (let r = 0; r < ROWS; r++) { this.setCell(r, c, res.grid[r][c]); this.cells[r][c].cell.classList.remove('tense'); }
            continue;
          }
          if (tick % 2 === 0) for (let r = 0; r < ROWS; r++) this.setCell(r, c, SYMBOL_IDS[Math.floor(Math.random() * SYMBOL_IDS.length)]);
          if (res.anticipation && c === COLS - 1 && stopped[COLS - 2]) for (let r = 0; r < ROWS; r++) this.cells[r][c].cell.classList.add('tense');
        }
        if (stopped.every(Boolean)) resolve();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  async showWins(res) {
    const readout = $('#win-readout');
    const nullified = res.bust && !res.protectedByVoodoo;
    let shown = 0;
    const per = Math.max(260, Math.min(650, 2600 / Math.max(1, res.wins.length)));

    if (res.wins.length) for (const row of this.cells) for (const o of row) o.cell.classList.add('dim');
    for (let i = 0; i < res.wins.length; i++) {
      const w = res.wins[i];
      for (const row of this.cells) for (const o of row) o.cell.classList.remove('hit');
      for (const [r, c] of w.cells) { const o = this.cells[r][c]; o.cell.classList.remove('dim'); o.cell.classList.add('hit'); }
      readout.className = 'readout pitch' + Math.min(i, 6);
      const from = shown; shown += w.amount;
      const gm = this.game.state.mods.globalMult;
      readout.textContent = `${w.name} · ${SYMBOLS[w.symbol].name} ${w.value} × ${w.mult}${gm !== 1 ? ' × ' + (+gm.toFixed(2)) : ''} = +${w.amount}`;
      await this.countUp($('#win-total'), from, shown, per * 0.6);
      await sleep(per * 0.4);
      if (w.type === 'jackpot') { document.body.classList.add('jackpot'); this.flash('orange', 1400); setTimeout(() => document.body.classList.remove('jackpot'), 1600); }
    }
    for (const row of this.cells) for (const o of row) o.cell.classList.remove('hit', 'dim');

    if (res.toothBonus) {
      readout.textContent = `썩은 이빨 · 해골 ${res.skulls}개 = +${res.toothBonus}`;
      await this.countUp($('#win-total'), shown, shown + res.toothBonus, 300);
      shown += res.toothBonus;
      await sleep(300);
    }
    if (res.skulls >= 3) {
      for (const row of this.cells) for (const o of row) if (o.sym === 'skull') o.cell.classList.add('hit');
      if (nullified) {
        this.flash('red', 700);
        readout.className = 'readout bad';
        readout.textContent = `해골 ${res.skulls}개. 당첨 무효.`;
        await sleep(400);
        await this.countUp($('#win-total'), shown, 0, 300);
      } else {
        readout.className = 'readout good';
        readout.textContent = `해골 ${res.skulls}개… 부두 인형이 대신 찔렸다.`;
      }
      await sleep(600);
    }
    if (res.lost) {
      this.flash('red', 700);
      this.shake();
      readout.className = 'readout bad';
      readout.textContent = `해골 ${res.skulls}개! 지갑 절반 -${res.lost}`;
      await this.countUp($('#led-coins'), res.walletBefore, res.walletBefore - res.lost, 500, 5);
      this.display.wallet = res.walletBefore - res.lost;
      await sleep(500);
    }
    if (res.payout >= 30 || res.jackpot) this.shake();
    if (res.payout > 0) {
      await this.countUp($('#led-coins'), this.display.wallet, res.walletAfter, 500, 5);
      this.coins(Math.min(30, 3 + Math.floor(res.payout / 4)));
    }
    readout.className = 'readout';
    const parts = [];
    if (res.payout > 0) parts.push(`+${res.payout}코인`);
    else if (!res.skulls || !nullified) parts.push('꽝');
    if (res.keyTicket) parts.push('열쇠: 무료 새로고침권 +1');
    if (parts.length) readout.textContent = parts.join(' · ') + (nullified ? ' (해골)' : '');
    $('#win-total').textContent = res.payout;
  }

  countUp(node, from, to, ms, width = 0) {
    return new Promise(resolve => {
      const t0 = performance.now();
      const f = () => {
        const k = Math.min(1, (performance.now() - t0) / ms);
        const v = Math.round(from + (to - from) * k);
        node.textContent = width ? pad(v, width) : v;
        if (k < 1) requestAnimationFrame(f); else resolve();
      };
      f();
    });
  }

  // ── 소소한 효과 ──────────────────────────────────────────
  flash(color, ms) {
    const f = $('#flash');
    f.className = 'flash ' + color;
    clearTimeout(this._flashT);
    this._flashT = setTimeout(() => { f.className = 'flash'; }, ms);
  }
  shake() {
    const m = $('#machine');
    m.classList.remove('shake'); void m.offsetWidth; m.classList.add('shake');
  }
  coins(n) {
    const tray = $('#tray');
    for (let i = 0; i < n; i++) {
      const c = el('i', 'coin');
      c.style.left = 10 + Math.random() * 80 + '%';
      c.style.animationDelay = i * 40 + 'ms';
      tray.appendChild(c);
      setTimeout(() => c.remove(), 1400 + i * 40);
    }
  }
  toast(msg, kind = '') {
    const t = el('div', 'toast ' + kind, msg);
    $('#toasts').appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  // ── 디버그 (#debug) ──────────────────────────────────────
  buildDebug() {
    const g = this.game;
    const box = $('#debug');
    box.hidden = false;
    const A = { C: 'cherry', L: 'lemon', B: 'bell', G: 'gem', 7: 'seven', K: 'key', X: 'skull' };
    const parse = s => s.split('/').map(r => r.split('').map(ch => A[ch]));
    const presets = {
      '잭팟(종)': 'BBBBB/BBBBB/BBBBB',
      'V자 세븐': '7LBL7/C7L7B/LB7CL',
      '가로4 + 긴장': 'CCCCL/BLBLB/LBLBL',
      '세로 열쇠': 'KLBCL/KCLBB/KBCLL',
      '해골3': 'GGGXX/LBLXB/BLBLC',
      '해골5': 'XXXXX/LBLGB/BLBLC',
    };
    const add = (label, fn) => { const b = el('button', 'btn small', label); b.addEventListener('click', e => { e.preventDefault(); fn(); this.render(); }); box.appendChild(b); };
    add('+50¢', () => { g.state.wallet += 50; g.commit(); });
    for (const [k, v] of Object.entries(presets)) add('다음: ' + k, () => { g.forceNextGrid(parse(v)); this.toast('다음 스핀 고정: ' + k); });
    const sel = el('select');
    CHARM_IDS.forEach(id => sel.appendChild(Object.assign(el('option', null, CHARMS[id].name), { value: id })));
    box.appendChild(sel);
    add('부적 추가', () => { g.addCharm(sel.value); g.commit(); });
    add('남은 스핀 1', () => { if (g.state.phase === 'spin') { g.state.spinsLeft = 1; g.commit(); } });
  }
}
