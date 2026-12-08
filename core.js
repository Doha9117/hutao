// 게임 규칙 + 통계 (브라우저와 tests/sim.js가 같이 사용)
(function (root) {
  const C = { BATCH: 10, START: 1000, COST: 10, MAX: 100, FORCED: 40, SAFE: 60, TOP_P: 0.01, GAUGE_MAX: 80, BONUS: 150 };

  // 일반/희귀 순서: 10회마다 희귀. 두 집단 동일.
  C.baseGrade = (n) => (n % 10 === 0 ? 'rare' : 'normal');

  // st: {n, points, gauge, tops}; roll: 0~1 난수. 최고 등급은 해당 회차의 기본 등급을 대체한다.
  C.pull = (grp, st, roll) => {
    const n = st.n + 1, g = st.gauge + 1;
    const top = (n > C.SAFE && roll < C.TOP_P) || (grp === 'A' && g >= C.GAUGE_MAX);
    return { n, grade: top ? 'top' : C.baseGrade(n), points: st.points - C.COST, gauge: top ? 0 : g, tops: st.tops + (top ? 1 : 0) };
  };
  C.score = (points, tops) => points + C.BONUS * tops;

  // ---- 통계 ----
  C.mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
  C.median = (a) => {
    if (!a.length) return NaN;
    const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  C.max = (a) => (a.length ? Math.max(...a) : NaN);

  function lgamma(x) {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = x, t = x + 5.5, s = 1.000000000190015;
    t -= (x + 0.5) * Math.log(t);
    for (let j = 0; j < 6; j++) s += c[j] / ++y;
    return -t + Math.log((2.5066282746310005 * s) / x);
  }
  function betacf(a, b, x) {
    const FP = 1e-300, qab = a + b, qap = a + 1, qam = a - 1;
    let c = 1, d = 1 - (qab * x) / qap;
    if (Math.abs(d) < FP) d = FP;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m;
      let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < FP) d = FP;
      c = 1 + aa / c; if (Math.abs(c) < FP) c = FP;
      d = 1 / d; h *= d * c;
      aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < FP) d = FP;
      c = 1 + aa / c; if (Math.abs(c) < FP) c = FP;
      d = 1 / d;
      const del = d * c; h *= del;
      if (Math.abs(del - 1) < 3e-12) break;
    }
    return h;
  }
  function ibeta(x, a, b) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
  }
  C.tTwoSidedP = (t, df) => ibeta(df / (df + t * t), df / 2, 0.5);

  // Welch t-검정 (양측). 표본 2개 미만이거나 분산이 0이면 null
  C.welch = (a, b) => {
    if (a.length < 2 || b.length < 2) return null;
    const va = variance(a), vb = variance(b);
    const se2 = va / a.length + vb / b.length;
    if (!(se2 > 0)) return null;
    const t = (C.mean(a) - C.mean(b)) / Math.sqrt(se2);
    const df = (se2 * se2) / ((va / a.length) ** 2 / (a.length - 1) + (vb / b.length) ** 2 / (b.length - 1));
    return { t, df, p: C.tTwoSidedP(t, df) };
  };
  function variance(a) { const m = C.mean(a); return a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1); }

  if (typeof module !== 'undefined') module.exports = C; else root.CORE = C;
})(typeof window !== 'undefined' ? window : globalThis);
