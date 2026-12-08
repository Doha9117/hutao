(() => {
'use strict';
const C = window.CORE, CFG = window.CONFIG || {};
const app = document.getElementById('app');
const K = { S: 'gx_state', Q: 'gx_queue', SEEN: 'gx_seen' };
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
let S = store.get(K.S);
const save = () => store.set(K.S, S);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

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
const scale = (name, lo, hi) => `<div class="scale">${[1, 2, 3, 4, 5].map((i) => `<label><input type="radio" name="${name}" value="${i}" required><span>${i}</span></label>`).join('')}</div><div class="ends"><span>${lo}</span><span>${hi}</span></div>`;
const radios = (name, items) => `<div class="opts">${items.map(([v, t]) => `<label><input type="radio" name="${name}" value="${v}" required><span>${t}</span></label>`).join('')}</div>`;
const GRADE = { top: '최고 등급', rare: '희귀', normal: '일반' };
const LO = '전혀 그렇지 않다', HI = '매우 그렇다';

const views = {
  start: () => `<h1>뽑기 체험</h1>
    <form data-form="start" class="card"><label class="q" for="no">참가자 번호를 입력해 주세요</label>
    <input id="no" name="no" type="number" inputmode="numeric" min="1" max="99999" required autocomplete="off">
    <p class="err"></p><button class="btn">시작하기</button></form>`,

  pre: () => `<h1>시작 전 질문</h1><form data-form="pre" class="card">
    <label class="q">게임을 얼마나 자주 하나요?</label>${radios('exp', [['없음', '해 본 적 없어요'], ['가끔', '가끔 해요'], ['자주', '자주 해요']])}
    <label class="q">게임 속 뽑기(가챠)에 돈을 써 본 적이 있나요?</label>${radios('paid', [['있음', '있어요'], ['없음', '없어요']])}
    <label class="q">나는 충동적으로 물건을 사는 편이다</label>${scale('impulse', LO, HI)}
    <button class="btn">다음</button></form>`,

  intro: () => `<h1>안내</h1><div class="card"><p>지금부터 간단한 뽑기 프로그램을 체험해 보는 실험을 할 거예요. 약 15분 걸립니다. 1,000포인트로 시작하고, 뽑기 1회에 10포인트가 들고, 버튼을 한 번 누르면 10회를 한꺼번에 뽑아요. 최고 등급을 뽑으면 보너스 150점을 받아요. 최종 점수는 남은 포인트 + 최고 등급 보너스이고, 참가자 전원의 점수로 순위를 매겨 마지막에 알려 드려요. 상위 3명에게는 작은 간식이 있어요. 처음 40회는 체험 구간이라 꼭 뽑아야 점수가 인정되고, 그 뒤에는 몇 번을 더 뽑든 언제 그만두든 자유예요. 이름은 기록하지 않고 번호로만 처리해요.</p></div>
    <button class="btn" data-act="intro">시작할게요</button>`,

  play() {
    const pend = S.n === C.FORCED && !S.midDone, free = S.n >= C.FORCED && S.midDone;
    const batch = S.hist.slice(-C.BATCH), got = batch.filter((g) => g === 'top').length;
    const best = got ? 'top' : batch.includes('rare') ? 'rare' : batch.length ? 'normal' : '';
    const gauge = S.grp === 'A' ? `<div class="card gauge"><div class="gl">확정까지 <b>${C.GAUGE_MAX - S.gauge}회</b> 남음</div><div class="track"><i style="width:${(S.gauge / C.GAUGE_MAX) * 100}%"></i></div></div>` : '';
    const recent = S.hist.map((g, i) => [i + 1, g]).slice(-30).reverse().map(([n, g]) => `<li class="${g}">${n}회 ${GRADE[g]}</li>`).join('');
    return `<div class="stats"><div><small>남은 포인트</small><b>${S.points}</b></div><div><small>뽑기 횟수</small><b>${S.n}</b></div></div>
      ${gauge}
      <div class="result ${best}">${batch.length ? GRADE[best] + (got ? `<small>보너스 +${C.BONUS * got}점</small>` : '') : '뽑기를 시작하세요'}
        <ul class="recent">${batch.map((g) => `<li class="${g}">${GRADE[g]}</li>`).join('')}</ul></div>
      <p class="note">${free ? '자유 구간: 계속하거나 그만둘 수 있어요.' : `체험 구간: 40회까지는 꼭 뽑아야 해요. (${Math.max(0, C.FORCED - S.n)}회 남음)`}</p>
      <button class="btn" data-act="pull" ${pend ? 'disabled' : ''}>10회 뽑기 (100포인트)</button>
      ${free ? '<button class="btn ghost" data-act="quit">그만하기</button>' : ''}
      <div class="card"><b>최근 결과</b><ul class="recent">${recent || '<li>-</li>'}</ul></div>
      ${pend ? `<div class="modal"><form data-form="mid">
        <p><b>잠깐, 현재 상태에 대해 간단히 답해 주세요. 답변은 점수에 영향을 주지 않아요.</b></p>
        <label class="q">지금 그만두면 지금까지 쓴 포인트가 아깝다</label>${scale('regret', LO, HI)}
        <label class="q">계속하는 가장 큰 이유</label>${radios('reason', [[1, '① 이미 쓴 게 아까워서'], [2, '② 곧 나올 것 같아서'], [3, '③ 순위를 올리고 싶어서'], [4, '④ 재미있어서']])}
        <button class="btn">확인</button></form></div>` : ''}`;
  },

  end: () => `<h1>끝났어요</h1><div class="card"><p>수고하셨어요!</p>
    <p>남은 포인트 <b>${S.points}</b> + 최고 등급 보너스 <b>${C.BONUS * S.tops}</b></p>
    <p style="font-size:1.6rem">최종 점수 <b>${C.score(S.points, S.tops)}점</b></p></div>
    <button class="btn" data-act="toPost">다음</button>`,

  post: () => `<h1>마지막 질문</h1><form data-form="post" class="card">
    <label class="q">50회를 뽑았고 확정까지 30회가 남았다면 계속할까요?</label>${scale('s50', '절대 안 한다', '꼭 한다')}
    <label class="q">10회를 뽑았고 확정까지 30회가 남았다면 계속할까요?</label>${scale('s10', '절대 안 한다', '꼭 한다')}
    <label class="q">최고 등급이 얼마나 갖고 싶었나요?</label>${scale('want', '전혀', '매우 많이')}
    <label class="q">지금 후회하는 정도는?</label>${scale('regret', '전혀 없다', '매우 크다')}
    <label class="q">전체적인 만족도는?</label>${scale('sat', '매우 불만족', '매우 만족')}
    <button class="btn">제출</button></form>`,

  reveal: () => `<h1>참여해 주셔서 감사합니다</h1><div class="card"><p>이 실험은 사람들이 이미 쓴 돈 때문에 계속 쓰게 되는 심리(매몰비용)가 뽑기 시스템에 따라 달라지는지를 알아보는 거예요. 처음에 목적을 말씀드리지 않은 건 알면 행동이 달라질 수 있기 때문이에요. 뽑기 결과는 실제 확률이 아니라 미리 정해 둔 순서대로 나왔어요. 여러분의 선택이 부족해서 나온 결과가 아니에요. 원하시면 오늘 데이터를 지워 드릴 수 있어요.</p></div>`
};

function render() {
  app.innerHTML = views[S ? S.step : 'start']();
  window.scrollTo(0, 0);
}

// ---------- 동작 ----------
function endGame(reason) {
  S.step = 'end'; S.endReason = reason; save();
  emit('quit', { reason });
  flush();
  render();
}
let lastPull = 0;
function doPull() {
  if (!S || S.step !== 'play' || S.n >= C.MAX || S.points <= 0) return;
  if (S.n === C.FORCED && !S.midDone) return;
  const now = Date.now();
  if (now - lastPull < 600) return; // 실수로 두 번 누르는 것 방지
  lastPull = now;
  for (let i = 0; i < C.BATCH && S.n < C.MAX && S.points > 0; i++) {
    const r = C.pull(S.grp, S, S.rolls[S.n]);
    S.n = r.n; S.points = r.points; S.gauge = r.gauge; S.tops = r.tops; S.hist.push(r.grade);
    if (r.grade === 'top' && !S.firstTop) S.firstTop = r.n;
    emit('pull', { n: r.n, grade: r.grade, points: r.points, gauge: r.gauge });
  }
  save();
  if (S.n >= C.MAX) return endGame('100회');
  if (S.points <= 0) return endGame('포인트 소진');
  flush();
  render();
}

const acts = {
  intro() { S.step = 'play'; save(); render(); },
  pull: doPull,
  quit() {
    if (S.step !== 'play' || !(S.n >= C.FORCED && S.midDone)) return;
    if (confirm('정말 그만할까요?')) endGame('자유 종료');
  },
  toPost() { S.step = 'post'; save(); render(); }
};

const forms = {
  async start(fd, form) {
    const no = parseInt(fd.get('no'), 10), err = form.querySelector('.err'), btn = form.querySelector('button');
    if (!(no >= 1 && no <= 99999)) { err.textContent = '1~99999 사이의 숫자를 입력해 주세요.'; return; }
    btn.disabled = true; err.textContent = '';
    let exists = false;
    try { exists = await api({ action: 'exists', no }, 8000); } catch (e) {}
    if (exists && store.get(K.SEEN) !== no) { err.textContent = '이미 사용된 번호예요. 번호를 다시 확인해 주세요.'; btn.disabled = false; return; }
    const q = new URLSearchParams(location.search).get('group');
    let grp = /^[ab]$/i.test(q || '') ? q.toUpperCase() : null;
    if (!grp) { try { grp = await api({ action: 'assign' }, 8000); } catch (e) {} }
    if (grp !== 'A' && grp !== 'B') grp = Math.random() < 0.5 ? 'A' : 'B';
    // 난수를 미리 뽑아 저장 → 새로고침해도 결과가 바뀌지 않음
    S = { no, grp, step: 'pre', n: 0, points: C.START, gauge: 0, tops: 0, firstTop: null, hist: [], midDone: false, rolls: Array.from({ length: C.MAX }, Math.random) };
    store.set(K.SEEN, no); save();
    emit('register', {}); flush();
    render();
  },
  pre(fd) {
    emit('pre_survey', { experience: fd.get('exp'), paid: fd.get('paid'), impulse: +fd.get('impulse') });
    S.step = 'intro'; save(); flush(); render();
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

render();
flush();
})();
