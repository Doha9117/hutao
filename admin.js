(() => {
'use strict';
const C = window.CORE, CFG = window.CONFIG || {};
const $ = (s) => document.querySelector(s);
const COL = { A: '#2563eb', B: '#ea580c' };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f1 = (x) => (Number.isFinite(x) ? (Math.round(x * 100) / 100).toString() : '-');
let PW = '', EV = [], P = [], charts = [];

if (!CFG.SCRIPT_URL) { $('#lerr').textContent = 'config.js에 SCRIPT_URL을 채워 주세요.'; return; }
async function api(body) {
  const r = await fetch(CFG.SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...body, password: PW }) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error);
  return j.data;
}

$('#lf').addEventListener('submit', async (e) => {
  e.preventDefault();
  PW = $('#pw').value;
  $('#lerr').textContent = '확인 중...';
  try { await api({ action: 'login' }); } catch (x) { $('#lerr').textContent = '로그인 실패: ' + x.message; return; }
  $('#pw').value = ''; $('#lerr').textContent = '';
  await enter();
});
$('#logout').onclick = () => location.reload();

async function enter() {
  $('#login').hidden = true; $('#dash').hidden = false; $('#logout').hidden = false;
  links();
  await load();
}

async function load() {
  try { EV = await api({ action: 'list' }); } catch (x) { alert('불러오기 실패: ' + x.message); return; }
  P = build(EV);
  $('#meta').textContent = `이벤트 ${EV.length}개 · 참가자 ${P.length}명 · ${new Date().toLocaleTimeString()}`;
  renderAll();
}
$('#reload').onclick = load;

// ---------- 로그 -> 참가자 요약 ----------
function build(events) {
  const by = {};
  events.forEach((e) => (by[e.participant_no] ||= []).push(e));
  return Object.entries(by).map(([no, es]) => {
    es.sort((a, b) => new Date(a.client_time || a.created_at) - new Date(b.client_time || b.created_at));
    const last = (t) => [...es].reverse().find((e) => e.type === t)?.payload;
    const reg = es.find((e) => e.type === 'register');
    // 같은 회차 중복 기록은 첫 번째만 사용
    const pm = new Map();
    es.filter((e) => e.type === 'pull').forEach((e) => { if (!pm.has(e.payload.n)) pm.set(e.payload.n, e.payload); });
    const pulls = [...pm.values()].sort((a, b) => a.n - b.n);
    const tops = pulls.filter((p) => p.grade === 'top');
    const total = pulls.length ? pulls[pulls.length - 1].n : 0;
    const points = pulls.length ? pulls[pulls.length - 1].points : 1000;
    const mid = last('mid_question') || {}, post = last('post_survey') || {}, fin = last('finish'), quit = last('quit') || {};
    return {
      no: +no, nick: reg?.payload?.nickname || '', grp: (reg || es[0]).grp, done: !!fin, total, extra: Math.max(0, total - C.FORCED),
      tops: tops.length, firstTop: tops.length ? tops[0].n : null, score: C.score(points, tops.length),
      regret40: mid.regret, reason: mid.reason, s50: post.s50, s10: post.s10, want: post.want, regretPost: post.regret, sat: post.satisfaction,
      quit: quit.reason
    };
  }).sort((a, b) => a.no - b.no);
}

// ---------- 화면 ----------
const done = (g) => P.filter((p) => p.done && p.grp === g);
const vals = (g, k) => done(g).map((p) => p[k]).filter((x) => Number.isFinite(x));

function renderAll() {
  $('#ptable').innerHTML = `<tr><th>번호</th><th>닉네임</th><th>집단</th><th>상태</th><th>총 뽑기</th><th>추가 뽑기</th><th>최종 점수</th></tr>` +
    P.map((p) => `<tr><td>${p.no}</td><td>${esc(p.nick)}</td><td>${p.grp}</td><td>${p.done ? '완료' : '진행 중'}</td><td>${p.total}</td><td>${p.extra}</td><td>${p.score}</td></tr>`).join('');

  const M = [['총 뽑기', 'total'], ['추가 뽑기', 'extra'], ['최종 점수', 'score'], ['40회 "아깝다"', 'regret40']];
  let h = `<tr><th>지표</th>${['A', 'B'].map((g) => `<th>${g} 평균</th><th>${g} 중앙값</th><th>${g} 최댓값</th>`).join('')}</tr>`;
  h += `<tr><td>인원(완료)</td><td colspan="3">${done('A').length}</td><td colspan="3">${done('B').length}</td></tr>`;
  M.forEach(([name, k]) => {
    h += `<tr><td>${name}</td>${['A', 'B'].map((g) => { const v = vals(g, k); return `<td>${f1(C.mean(v))}</td><td>${f1(C.median(v))}</td><td>${f1(C.max(v))}</td>`; }).join('')}</tr>`;
  });
  const stop = (g) => { const d = done(g); return d.length ? Math.round((d.filter((p) => p.total === C.FORCED).length / d.length) * 100) + '%' : '-'; };
  h += `<tr><td>40회에서 멈춘 비율</td><td colspan="3">${stop('A')}</td><td colspan="3">${stop('B')}</td></tr>`;
  $('#summary').innerHTML = h;

  const t = (k, name) => { const r = C.welch(vals('A', k), vals('B', k)); return `<p>${name}: ${r ? `t=${f1(r.t)}, df=${f1(r.df)}, <b>p=${r.p.toFixed(4)}</b>` : '계산 불가(표본 부족 또는 분산 0)'}</p>`; };
  $('#tests').innerHTML = t('extra', '추가 뽑기 A vs B') + t('regret40', '40회 "아깝다" 점수 A vs B');

  charts.forEach((c) => c.destroy()); charts = [];
  const mk = (id, cfg) => charts.push(new Chart($(id), cfg));
  const G = ['A', 'B'];
  mk('#c1', { type: 'bar', data: { labels: ['A', 'B'], datasets: [{ label: '평균 추가 뽑기', data: G.map((g) => C.mean(vals(g, 'extra'))), backgroundColor: G.map((g) => COL[g]) }] }, options: { plugins: { title: { display: true, text: '집단별 평균 추가 뽑기' }, legend: { display: false } }, scales: { y: { beginAtZero: true } } } });
  const jit = () => (Math.random() - 0.5) * 0.25;
  mk('#c2', { type: 'scatter', data: { datasets: G.map((g) => ({ label: g, backgroundColor: COL[g], data: done(g).filter((p) => Number.isFinite(p.regret40)).map((p) => ({ x: p.regret40 + jit(), y: p.extra })) })) }, options: { plugins: { title: { display: true, text: '"아깝다" 점수 vs 추가 뽑기 (x는 겹침 방지로 살짝 흩뜨림)' } }, scales: { x: { min: 0.5, max: 5.5, title: { display: true, text: '아깝다(1~5)' } }, y: { beginAtZero: true, title: { display: true, text: '추가 뽑기' } } } } });
  const pct = (g, r) => { const v = done(g).filter((p) => p.reason); return v.length ? (v.filter((p) => p.reason === r).length / v.length) * 100 : 0; };
  mk('#c3', { type: 'bar', data: { labels: ['① 아까워서', '② 곧 나올 것 같아서', '③ 순위', '④ 재미'], datasets: G.map((g) => ({ label: g, backgroundColor: COL[g], data: [1, 2, 3, 4].map((r) => pct(g, r)) })) }, options: { plugins: { title: { display: true, text: '계속하는 이유 비율(%)' } }, scales: { y: { beginAtZero: true, max: 100 } } } });
  mk('#c4', { type: 'bar', data: { labels: ['50회 뽑은 뒤 계속?', '10회 뽑은 뒤 계속?'], datasets: G.map((g) => ({ label: g, backgroundColor: COL[g], data: [C.mean(vals(g, 's50')), C.mean(vals(g, 's10'))] })) }, options: { plugins: { title: { display: true, text: '시나리오 점수 평균(1~5)' } }, scales: { y: { beginAtZero: true, max: 5 } } } });

  renderRank();
}

function renderRank() {
  let rows = [...P].filter((p) => !$('#doneOnly').checked || p.done).sort((a, b) => b.score - a.score);
  let rank = 0;
  $('#rank').innerHTML = `<tr><th>순위</th><th>번호</th><th>닉네임</th><th>집단</th><th>점수</th><th>상태</th></tr>` +
    rows.map((p, i) => { if (i === 0 || p.score !== rows[i - 1].score) rank = i + 1; return `<tr><td>${rank}</td><td>${p.no}</td><td>${esc(p.nick)}</td><td>${p.grp}</td><td>${p.score}</td><td>${p.done ? '완료' : '진행 중'}</td></tr>`; }).join('');
}
$('#doneOnly').onchange = renderRank;

// ---------- 링크 / QR ----------
function links() {
  const base = location.href.replace(/admin\.html.*$/, '').replace(/[?#].*$/, '') + 'index.html';
  $('#links').innerHTML = '';
  [['A', base + '?group=A'], ['B', base + '?group=B'], ['자동 배정', base]].forEach(([n, url]) => {
    const d = document.createElement('div');
    d.innerHTML = `<b>${esc(n)}</b><div class="linkrow">${esc(url)}</div><button class="btn">링크 복사</button><div class="qr"></div>`;
    d.querySelector('button').onclick = async (e) => { try { await navigator.clipboard.writeText(url); e.target.textContent = '복사됨'; } catch (x) { prompt('복사하세요', url); } };
    new QRCode(d.querySelector('.qr'), { text: url, width: 140, height: 140 });
    $('#links').appendChild(d);
  });
}

// ---------- CSV ----------
// 엑셀이 수식으로 해석하지 않도록 =,+,-,@ 로 시작하는 글자는 앞에 '를 붙인다
const csvCell = (v) => { let s = v == null ? '' : String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function download(name, header, rows) {
  const text = '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.download = name; a.click();
}
$('#csvP').onclick = () => download('participants.csv',
  ['번호', '닉네임', '집단', '상태', '총뽑기', '추가뽑기', '최고등급수', '첫최고등급회차', '최종점수', '40회_아깝다', '계속이유', '시나리오50', '시나리오10', '최고등급갈망', '후회', '만족', '종료사유'],
  P.map((p) => [p.no, p.nick, p.grp, p.done ? '완료' : '진행 중', p.total, p.extra, p.tops, p.firstTop, p.score, p.regret40, p.reason, p.s50, p.s10, p.want, p.regretPost, p.sat, p.quit]));
$('#csvL').onclick = () => download('events.csv',
  ['client_id', 'participant_no', 'grp', 'type', 'client_time', 'created_at', 'payload'],
  EV.map((e) => [e.client_id, e.participant_no, e.grp, e.type, e.client_time, e.created_at, JSON.stringify(e.payload)]));

// ---------- 삭제 ----------
$('#delOne').onclick = async () => {
  const no = parseInt($('#delNo').value, 10);
  if (!(no >= 1)) return alert('번호를 입력하세요.');
  if (!confirm(`참가자 ${no}번의 모든 기록을 삭제할까요? 되돌릴 수 없습니다.`)) return;
  try { await api({ action: 'delete', no }); } catch (x) { return alert('삭제 실패: ' + x.message); }
  await load();
};
$('#delAll').onclick = async () => {
  if (!confirm('모든 참가자의 모든 기록을 삭제합니다. 계속할까요?')) return;
  if (!confirm('정말입니다. 되돌릴 수 없어요. 먼저 CSV를 받아 두셨나요? 삭제를 진행합니다.')) return;
  try { await api({ action: 'delete', all: true }); } catch (x) { return alert('삭제 실패: ' + x.message); }
  await load();
};
})();
