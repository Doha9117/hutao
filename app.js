(() => {
'use strict';
const C = window.CORE, CFG = window.CONFIG || {};
const app = document.getElementById('app'), live = document.getElementById('live');
const Q = new URLSearchParams(location.search);
const FAST = Q.get('fast') === '1'; // 시험 전용: 실험 시 사용 금지
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches && !FAST;
const DUR = FAST ? 50 : REDUCED ? 400 : 2400; // 기본 모션 2.4초(기준 1.2초 x 2)
document.documentElement.style.setProperty('--k', FAST ? 0.05 / 1.2 : 2);

const K = { S: 'gx_state', Q: 'gx_queue' };
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
let S = store.get(K.S);
if (S && S.step === 'pre') S.step = 'intro'; // 사전 설문 제거 전 기록 호환
const save = () => store.set(K.S, S);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2) + '00000000');

// ---------- 서버 전송 (오프라인 큐) ----------
function emit(type, payload) {
  const q = store.get(K.Q) || [];
  q.push({ client_id: uid(), participant_no: S.no, grp: S.grp, type, payload, client_time: new Date().toISOString() });
  store.set(K.Q, q);
}
// Apps Script는 사전 요청(preflight)을 처리하지 못하므로 text/plain으로 보낸다
async function api(body, ms) {
  if (!CFG.SCRIPT_URL) throw new Error('no config');
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(CFG.SCRIPT_URL, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error);
    return j.data;
  } finally { clearTimeout(t); }
}
let flushing = false;
async function flush() {
  const q = (store.get(K.Q) || []).slice(0, 100);
  if (flushing || !CFG.SCRIPT_URL || !q.length) return;
  flushing = true;
  try {
    await api({ action: 'insert', events: q }, 30000);
    const sent = new Set(q.map((e) => e.client_id));
    store.set(K.Q, (store.get(K.Q) || []).filter((e) => !sent.has(e.client_id)));
  } catch (e) { /* 조용히 재시도 */ } finally { flushing = false; }
}
setInterval(flush, 5000);
addEventListener('online', flush);

// 뒤로가기 차단
history.pushState(null, '', location.href);
addEventListener('popstate', () => history.pushState(null, '', location.href));

// ---------- 화면 조각 ----------
const scale = (name, lo, hi) => `<div class="scale" role="radiogroup">${[1, 2, 3, 4, 5].map((i) => `<label><input type="radio" name="${name}" value="${i}" required><span>${i}</span></label>`).join('')}</div><div class="ends"><span>${lo}</span><span>${hi}</span></div>`;
const choices = (name, items) => `<div class="opts" role="radiogroup">${items.map(([v, t]) => `<label><input type="radio" name="${name}" value="${v}" required><span>${t}</span></label>`).join('')}</div>`;
const G = { top: { name: '최고', icon: '★' }, rare: { name: '희귀', icon: '◆' }, normal: { name: '일반', icon: '●' } };
const LO = '전혀 아니다', HI = '매우 그렇다';
const idline = () => (S ? `<div class="idline">내 번호: <b>${S.no}</b></div>` : '');

function resultHTML(batch) {
  const cnt = { top: 0, rare: 0, normal: 0 };
  batch.forEach((g) => cnt[g]++);
  const best = cnt.top ? 'top' : cnt.rare ? 'rare' : 'normal';
  return `<span class="ricon" aria-hidden="true">${G[best].icon}</span><b class="rname">${G[best].name} 등급</b>
    <span class="rsub">최고 ${cnt.top} · 희귀 ${cnt.rare} · 일반 ${cnt.normal}</span>${cnt.top ? `<span class="rbonus">보너스 +${C.BONUS * cnt.top}점</span>` : ''}`;
}
const bestOf = (b) => (b.includes('top') ? 'top' : b.includes('rare') ? 'rare' : b.length ? 'normal' : 'none');
const chips = (b) => b.map((g) => `<li class="chip ${g}"><span aria-hidden="true">${G[g].icon}</span> ${G[g].name}</li>`).join('');

const CAPSULE = `<svg viewBox="0 0 120 120" width="120" height="120" aria-hidden="true"><g class="cap-bottom"><path d="M20 60h80a40 40 0 0 1-80 0z" fill="#1d3fc4"/></g><g class="cap-top"><path d="M20 60a40 40 0 0 1 80 0z" fill="#c2410c"/></g><rect x="20" y="57" width="80" height="6" fill="#fff"/></svg>`;

const views = {
  start: () => `<h1>뽑기 체험</h1>
    <form data-form="start" class="card" novalidate>
      <label class="q" for="nick">별명을 입력해 주세요</label>
      <p class="note">실명은 쓰지 마세요. (1~10자)</p>
      <input id="nick" name="nick" type="text" maxlength="10" autocomplete="off" autocapitalize="off" spellcheck="false">
      <p class="err" role="alert"></p>
      <button class="btn primary">시작하기</button>
    </form>`,

  intro: () => `<h1>안내</h1>
    <p class="lead">지금부터 간단한 뽑기 프로그램을 체험해 보는 실험을 할 거예요. 약 15분 걸립니다.</p>
    <ul class="infos">
      <li class="card"><b>포인트</b>1,000포인트로 시작하고, 뽑기 1회에 10포인트가 들어요. 버튼을 한 번 누르면 10회를 한꺼번에 뽑아요.</li>
      <li class="card"><b>보너스</b>최고 등급을 뽑으면 보너스 150점을 받아요.</li>
      <li class="card"><b>최종 점수와 순위</b>최종 점수는 남은 포인트 + 최고 등급 보너스이고, 참가자 전원의 점수로 순위를 매겨 마지막에 알려 드려요. 상위 3명에게는 작은 간식이 있어요.</li>
      <li class="card"><b>처음 40회</b>처음 40회는 체험 구간이라 꼭 뽑아야 점수가 인정되고, 그 뒤에는 몇 번을 더 뽑든 언제 그만두든 자유예요.</li>
      <li class="card"><b>개인정보</b>실명은 기록하지 않고, 별명과 자동으로 정해진 번호로만 처리해요.</li>
    </ul>
    <button class="btn primary" data-act="intro">시작할게요</button>`,

  play() {
    const pend = S.n === C.FORCED && !S.midDone, free = S.n >= C.FORCED && S.midDone;
    const batch = S.hist.slice(-C.BATCH), best = bestOf(batch);
    const slot = S.grp === 'A'
      ? `<div class="gauge-slot"><div class="gl">확정까지 <b>${C.GAUGE_MAX - S.gauge}회</b> 남음</div><div class="track"><i style="width:${(S.gauge / C.GAUGE_MAX) * 100}%"></i></div></div>`
      : '<div class="gauge-slot"></div>';
    return `<div class="statusbar"><div><small>남은 포인트</small><b id="pts">${S.points}</b></div><div><small>뽑은 횟수</small><b id="cnt">${S.n}</b></div></div>
      ${slot}
      <div class="stage grade-${best}${batch.length ? ' done' : ''}${REDUCED ? ' reduced' : ''}" id="stage">
        <div class="capsule">${CAPSULE}</div>
        <div class="rcard"><div class="face front" aria-hidden="true">?</div><div class="face back" id="rback">${batch.length ? resultHTML(batch) : ''}</div></div>
        <div class="sparks" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
      </div>
      <p class="note center" id="hint">${batch.length ? '' : '[10회 뽑기]를 눌러 시작하세요'}</p>
      <ul class="chips" id="chips" aria-label="최근 결과">${chips(batch)}</ul>
      <p class="note center">${free ? '자유 구간: 계속하거나 그만둘 수 있어요.' : `체험 구간: 40회까지는 꼭 뽑아야 해요. (${Math.max(0, C.FORCED - S.n)}회 남음)`}</p>
      <div class="actions">
        <button class="btn primary" data-act="pull" id="pullBtn" ${pend ? 'disabled' : ''}>10회 뽑기 (100포인트)</button>
        ${free ? '<button class="btn secondary" data-act="quit" id="quitBtn">그만하기</button>' : ''}
      </div>
      ${pend ? `<div class="modal" role="dialog" aria-modal="true"><form data-form="mid" data-gate>
        <p><b>잠깐, 현재 상태에 대해 간단히 답해 주세요. 답변은 점수에 영향을 주지 않아요.</b></p>
        <label class="q">지금 그만두면 지금까지 쓴 포인트가 아깝다</label>${scale('regret', LO, HI)}
        <label class="q">계속하는 가장 큰 이유</label>${choices('reason', [[1, '① 이미 쓴 게 아까워서'], [2, '② 곧 나올 것 같아서'], [3, '③ 순위를 올리고 싶어서'], [4, '④ 재미있어서']])}
        <button class="btn primary" disabled>제출</button></form></div>` : ''}`;
  },

  end: () => `<h1>끝났어요</h1>
    <div class="card center"><p>수고하셨어요!</p>
      <p>남은 포인트 <b>${S.points}</b> + 최고 등급 보너스 <b>${C.BONUS * S.tops}</b></p>
      <p>최종 점수</p><div class="num">${C.score(S.points, S.tops)}점</div></div>
    <div class="card center idcard"><p>내 번호</p><div class="num">${S.no}</div><p>데이터를 지우고 싶으면 이 번호를 알려 주세요.</p></div>
    <button class="btn primary" data-act="toPost">다음</button>`,

  post: () => `<h1>마지막 질문</h1><form data-form="post" data-gate class="card">
    <label class="q">50회를 뽑았고 확정까지 30회가 남았다면 계속할까요?</label>${scale('s50', '절대 안 한다', '꼭 한다')}
    <label class="q">10회를 뽑았고 확정까지 30회가 남았다면 계속할까요?</label>${scale('s10', '절대 안 한다', '꼭 한다')}
    <label class="q">최고 등급이 얼마나 갖고 싶었나요?</label>${scale('want', '전혀', '매우 많이')}
    <label class="q">지금 후회하는 정도는?</label>${scale('regret', '전혀 없다', '매우 크다')}
    <label class="q">전체적인 만족도는?</label>${scale('sat', '매우 불만족', '매우 만족')}
    <button class="btn primary" disabled>제출</button></form>`,

  reveal: () => `<h1>참여해 주셔서 감사합니다</h1><div class="card"><p>이 실험은 사람들이 이미 쓴 돈 때문에 계속 쓰게 되는 심리(매몰비용)가 뽑기 시스템에 따라 달라지는지를 알아보는 거예요. 처음에 목적을 말씀드리지 않은 건 알면 행동이 달라질 수 있기 때문이에요. 뽑기 결과는 실제 확률이 아니라 미리 정해 둔 순서대로 나왔어요. 여러분의 선택이 부족해서 나온 결과가 아니에요. 원하시면 오늘 데이터를 지워 드릴 수 있어요.</p></div>`
};

function render() {
  app.innerHTML = idline() + views[S ? S.step : 'start']();
  window.scrollTo(0, 0);
}

// ---------- 뽑기 ----------
function markEnd(reason) {
  S.step = 'end'; S.endReason = reason; save();
  emit('quit', { reason });
  flush();
}
let busy = false;
function doPull() {
  if (busy || !S || S.step !== 'play' || S.n >= C.MAX || S.points <= 0) return;
  if (S.n === C.FORCED && !S.midDone) return;
  busy = true;
  // 결과는 누르는 순간 확정·저장한다. 이후 모션은 연출일 뿐이다.
  for (let i = 0; i < C.BATCH && S.n < C.MAX && S.points > 0; i++) {
    const r = C.pull(S.grp, S, S.rolls[S.n]);
    S.n = r.n; S.points = r.points; S.gauge = r.gauge; S.tops = r.tops; S.hist.push(r.grade);
    if (r.grade === 'top' && !S.firstTop) S.firstTop = r.n;
    emit('pull', { n: r.n, grade: r.grade, points: r.points, gauge: r.gauge });
  }
  const over = S.n >= C.MAX ? '100회' : S.points <= 0 ? '포인트 소진' : null;
  if (over) markEnd(over); else save();
  flush();

  const batch = S.hist.slice(-C.BATCH), best = bestOf(batch);
  document.getElementById('pts').textContent = S.points;
  document.getElementById('cnt').textContent = S.n;
  document.getElementById('pullBtn').disabled = true;
  const qb = document.getElementById('quitBtn'); if (qb) qb.disabled = true;
  const stage = document.getElementById('stage');
  document.getElementById('hint').textContent = '';
  stage.classList.remove('done', 'go', 'grade-none', 'grade-top', 'grade-rare', 'grade-normal');
  document.getElementById('rback').innerHTML = resultHTML(batch);
  void stage.offsetWidth;
  stage.classList.add('go', 'grade-' + best);
  setTimeout(() => {
    busy = false;
    const cnt = (g) => batch.filter((x) => x === g).length;
    live.textContent = `10회 결과: 최고 ${cnt('top')}개, 희귀 ${cnt('rare')}개, 일반 ${cnt('normal')}개. 남은 포인트 ${S.points}.`;
    render();
  }, DUR);
}

const acts = {
  intro() { S.step = 'play'; save(); render(); },
  pull: doPull,
  quit() {
    if (busy || S.step !== 'play' || !(S.n >= C.FORCED && S.midDone)) return;
    if (confirm('정말 그만할까요?')) { markEnd('자유 종료'); render(); }
  },
  toPost() { S.step = 'post'; save(); render(); }
};

const forms = {
  async start(fd, form) {
    const raw = String(fd.get('nick') || ''), nick = raw.trim();
    const err = form.querySelector('.err'), btn = form.querySelector('button');
    if (!nick) { err.textContent = raw ? '공백만 입력할 수 없어요.' : '별명을 입력해 주세요.'; return; }
    if ([...nick].length > 10) { err.textContent = '10자 이하로 입력해 주세요.'; return; }
    btn.disabled = true; err.textContent = '';
    const g = Q.get('group'), forced = /^[ab]$/i.test(g || '') ? g.toUpperCase() : null;
    // 서버가 번호와 집단을 정해 준다. 실패하면 이 기기에서 임시로 정한다(오프라인 대비).
    const cid = uid(), ct = new Date().toISOString();
    let res = null;
    for (let i = 0; i < 2 && !res; i++) {
      try {
        const r = await api({ action: 'join', client_id: cid, nickname: nick, group: forced, client_time: ct }, 8000);
        if (r && Number.isInteger(r.no) && (r.grp === 'A' || r.grp === 'B')) res = r;
      } catch (e) {}
    }
    const no = res ? res.no : 1000 + Math.floor(Math.random() * 9000);
    const grp = res ? res.grp : forced || (Math.random() < 0.5 ? 'A' : 'B');
    // 난수를 미리 뽑아 저장 → 새로고침해도 결과가 바뀌지 않음
    S = { v: 2, no, grp, nick, step: 'intro', n: 0, points: C.START, gauge: 0, tops: 0, firstTop: null, hist: [], midDone: false, rolls: Array.from({ length: C.MAX }, Math.random) };
    save();
    if (!res) emit('register', { nickname: nick });
    flush();
    render();
  },
  mid(fd) {
    if (S.midDone || S.n !== C.FORCED) return;
    S.midDone = true; save();
    emit('mid_question', { regret: +fd.get('regret'), reason: +fd.get('reason'), at: new Date().toISOString() });
    flush();
    render();
  },
  post(fd) {
    if (S.step !== 'post') return;
    emit('post_survey', { s50: +fd.get('s50'), s10: +fd.get('s10'), want: +fd.get('want'), regret: +fd.get('regret'), satisfaction: +fd.get('sat') });
    emit('finish', { total: S.n, extra: Math.max(0, S.n - C.FORCED), tops: S.tops, first_top: S.firstTop, score: C.score(S.points, S.tops) });
    S.step = 'reveal'; save(); flush(); render();
  }
};

app.addEventListener('submit', (e) => { e.preventDefault(); const f = forms[e.target.dataset.form]; if (f) f(new FormData(e.target), e.target); });
app.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && acts[b.dataset.act]) acts[b.dataset.act](); });
// 모든 문항에 답해야 [제출]이 켜진다
app.addEventListener('change', (e) => { const f = e.target.closest('form[data-gate]'); if (f) f.querySelector('button').disabled = !f.checkValidity(); });

render();
flush();
})();
