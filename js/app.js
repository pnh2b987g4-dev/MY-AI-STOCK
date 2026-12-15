const pages = [
    "홈",
    "한국 주식",
    "미국 주식",
    "관심 종목",
    "추천 성과",
    "설정",
    "ISA ETF",
    "내 포트폴리오",
    "AI 추천",
    "주식 첫걸음",
  ],
  markets = ["KR", "US"],
  main = $("main");
const defaults = () => ({
  page: 0,
  m: "KR",
  KR: {},
  US: {},
  stars: {},
  dark: false,
});
let state = defaults(),
  cfg,
  fx,
  fxBars,
  data = {},
  all = {},
  pageNo = 1,
  token = 0;
function validate(a) {
  if (
    !a ||
    !markets.includes(a.m) ||
    !pages[a.page] ||
    !Number.isInteger(a.page) ||
    !a.stars ||
    typeof a.stars !== "object" ||
    Array.isArray(a.stars)
  )
    throw Error();
  for (const m of markets) {
    const p = a[m];
    if (p?.q != null && typeof p.q !== "string") throw Error();
    if (p?.period != null && !["0", "1", "2", "3"].includes(String(p.period)))
      throw Error();
    if (p?.days != null && ![1, 3, 5, 7, 10, 14, 20, 30, 60].includes(+p.days)) throw Error();
    if (
      p?.quick != null &&
      (!Number.isInteger(p.quick) || p.quick < 0 || p.quick > 8)
    )
      throw Error();
    if (
      p?.rank != null &&
      (!Number.isInteger(p.rank) || p.rank < 0 || p.rank > 6)
    )
      throw Error();
    if (
      !p ||
      typeof p !== "object" ||
      Array.isArray(p) ||
      Object.values(p).some(
        (x) => !["string", "boolean", "number"].includes(typeof x),
      )
    )
      throw Error();
  }
  for (const [id, v] of Object.entries(a.stars))
    if (!/^(KR|US):[\w.-]+$/.test(id) || !v || typeof v !== "object")
      throw Error();
  return a;
}
try {
  state = validate(JSON.parse(localStorage.getItem("stock2")));
} catch {}
function save() {
  try {
    localStorage.setItem("stock2", JSON.stringify(state));
  } catch {
    main.insertAdjacentText("afterbegin", "브라우저 저장 실패");
  }
}
function buttons(names, key, index) {
  return names
    .map(
      (s, i) =>
        `<button data-${key}="${i}" class="${i === index ? "on" : ""}">${esc(s)}</button>`,
    )
    .join("");
}
function select(k, n, options, v) {
  return `<label>${n}<select data-key="${k}">${Object.entries(options)
    .map(
      ([key, text]) =>
        `<option value="${esc(key)}" ${String(v) === key ? "selected" : ""}>${esc(text)}</option>`,
    )
    .join("")}</select></label>`;
}
const opts = (a) => Object.fromEntries(a.map((k) => [k, k]));
const rangeFields = {
  price: "가격",
  score: "종합점수",
  rec: "추천도",
  profit: "수익성",
  risk: "위험도",
  stable: "안정성",
  change_pct: "등락률",
  volume: "거래량",
  value: "거래대금",
  cap: "시가총액",
};
const sortFields = {
  score: "종합점수",
  rec: "추천도",
  profit: "수익성",
  risk: "위험도",
  stable: "안정성",
  price: "가격",
  change_pct: "등락률",
  change: "등락액",
  volume: "거래량",
  value: "거래대금",
  cap: "시가총액",
  name: "종목명",
  ticker: "티커",
  date: "기준일",
  legacy: "이전 점수",
};
const quick = [
  "안정적인 종목",
  "단기 상승 후보",
  "저위험 종목",
  "고수익 후보",
  "배당주",
  "ETF",
  "80점 이상",
  "90점 이상",
];
const quickTests = [
  (r) => r.stable >= 75,
  (r) => r.return20_pct > 0 && r.rec >= 65,
  (r) => r.risk != null && r.risk <= 40,
  (r) => r.profit >= 75,
  (r) => r.facts?.dividendYield > 0,
  (r) => r.kind === "ETF",
  (r) => r.score >= 80,
  (r) => r.score >= 90,
];
function weights(p) {
  return cfg.profiles[p.profile || "균형형"] instanceof Array
    ? cfg.profiles[p.profile || "균형형"]
    : labels.map((_, i) =>
        p["w" + i] === ""
          ? NaN
          : Number(p["w" + i] ?? cfg.profiles["균형형"][i]),
      );
}
function score(m) {
  const p = state[m],
    w = weights(p);
  for (const r of data[m].results) {
    const v = r.scores?.[p.period ?? 1];
    [r.rec, r.profit, r.stable, r.risk] = v || [null, null, null, null];
    r.score = weighted(v, w);
    if (r.scores)
      r.signal = !v
        ? "보류"
        : r.rec >= 70
          ? "상승 추세"
          : r.rec < 45
            ? "주의"
            : "중립";
  }
}
function compare(k, asc) {
  return (a, b) =>
    a[k] == null
      ? b[k] == null
        ? 0
        : 1
      : b[k] == null
        ? -1
        : (asc ? 1 : -1) *
          (typeof a[k] === "string"
            ? a[k].localeCompare(b[k], "ko")
            : a[k] - b[k]);
}
function inRange(r, p, k) {
  for (const prefix of ["min", "max"]) {
    const v = p[prefix + k];
    if (
      v != null &&
      v !== "" &&
      (r[k] == null || (prefix === "min" ? r[k] < +v : r[k] > +v))
    )
      return false;
  }
  return true;
}
function filter(r, p) {
  if (
    p.q &&
    !(r.name + " " + r.ticker).toLowerCase().includes(p.q.trim().toLowerCase())
  )
    return false;
  if (
    ["exchange", "sector", "kind", "signal", "level"].some(
      (k) => p[k] && r[k] !== p[k],
    )
  )
    return false;
  if (
    ["lever", "inverse", "penny", "halted"].some((k) => p["no" + k] && r[k]) ||
    (p.full && r.level !== "완전")
  )
    return false;
  return (
    (!p.quick || quickTests[+p.quick - 1]?.(r)) &&
    Object.keys(rangeFields).every((k) => inRange(r, p, k))
  );
}
function preferences(p) {
  const custom = p.profile === "직접 설정";
  return `<div class="bar">${select("profile", "투자 성향", opts([...Object.keys(cfg.profiles), "직접 설정"]), p.profile || "균형형")}${select("period", "투자 기간", Object.keys(cfg.periods), p.period ?? 1)}${custom ? labels.map((s, i) => `<label>${s} %<input style="width:85px" type="number" min="0" max="100" data-key="w${i}" value="${esc(p["w" + i] ?? cfg.profiles["균형형"][i])}"></label>`).join("") : ""}</div>${weighted([1, 1, 1, 1], weights(p)) == null ? '<p class="up">가중치는 0 이상이며 합계가 100이어야 합니다.</p>' : ""}`;
}
function controls(m, p) {
  let rows = data[m].results;
  return (
    preferences(p) +
    `<div class="bar"><input type="search" aria-label="종목 검색" placeholder="종목명 또는 티커 검색" data-key="q" value="${esc(p.q)}">${select("sort", "정렬", sortFields, p.sort)}${select("asc", "방향", ["내림차순", "오름차순"], p.asc)}${select("size", "표시 개수", { 50: 50, 100: 100, 200: 200, all: "전체" }, p.size)}<button id="reset">필터 초기화</button></div>
 <div class="bar">${buttons(quick, "quick", +p.quick - 1)}</div><details id="filters" ${p.open ? "open" : ""}><summary>상세 필터</summary><div class="grid">${Object.entries(
   {
     exchange: "거래소",
     sector: "업종",
     kind: "유형",
     signal: "신호",
     level: "평가",
   },
 )
   .map(([k, n]) =>
     select(
       k,
       n,
       {
         "": "전체",
         ...opts([...new Set(rows.map((r) => r[k]).filter(Boolean))].sort()),
       },
       p[k],
     ),
   )
   .join("")}
 ${Object.entries(rangeFields)
   .map(([k, n]) =>
     ["min", "max"]
       .map(
         (a) =>
           `<label>${n} ${a === "min" ? "최소" : "최대"}<input type="number" step="any" data-key="${a + k}" value="${esc(p[a + k])}"></label>`,
       )
       .join(""),
   )
   .join("")}</div><div class="bar">${Object.entries({
   nolever: "레버리지 제외",
   noinverse: "인버스 제외",
   nopenny: "초저가 제외",
   nohalted: "거래정지 제외",
   full: "완전 평가만",
 })
   .map(
     ([k, n]) =>
       `<label><input type="checkbox" style="display:inline;width:auto" data-key="${k}" ${p[k] ? "checked" : ""}> ${n}</label>`,
   )
   .join("")}</div></details>`
  );
}
function star(r) {
  return `<button class="star" aria-label="관심 종목 전환" data-star="${esc(r.id)}">${state.stars[r.id] ? "★" : "☆"}</button>`;
}
function table(rows, start = 0, watch = false) {
  const titles = [
    "순위",
    "종목 / 거래소",
    "최근 종가",
    "전일 대비",
    "추천도",
    "수익성",
    "위험도",
    "안정성",
    "종합 · 등급",
    "기준일",
  ];
  if (!rows.length)
    return '<p class="muted">조건을 충족하는 종목이 없습니다.</p>';
  return `<table><thead><tr>${titles.map((x) => "<th>" + x + "</th>").join("")}</tr></thead><tbody>${rows
    .map((r, i) => {
      const s = state.stars[r.id];
      const cells = [
        start + i + 1,
        star(r) +
          `<button class="link" data-detail="${esc(r.id)}"><b>${esc(r.name)}</b></button><small>${esc(r.ticker)} · ${esc(r.exchange || r.market)} · ${esc(r.kind)} · ${esc(r.level)} ${r.stale ? "갱신 지연" : ""} ${r.halted ? "거래정지" : ""}</small>` +
          (watch
            ? `<small>등록 ${money(s.price, r.market)} → ${pct((r.price / s.price - 1) * 100)} · 당시 점수 ${point(s.score)} · 위험도 변화 ${s.risk != null && r.risk != null ? point(r.risk - s.risk) : "—"} · 뉴스는 상세보기</small>`
            : ""),
        money(r.price, r.market) +
          (r.market === "US" && fx
            ? "<small>" + money(fx * r.price, "KR") + "</small>"
            : ""),
        `<span class="${tone(r.change)}">${num(r.change)}<br>${pct(r.change_pct)}</span>`,
        point(r.rec),
        point(r.profit),
        `<span style="color:${r.risk >= 80 ? "#ed3944" : r.risk > 60 ? "#df8034" : "inherit"}">${point(r.risk)}</span>`,
        point(r.stable),
        r.legacy != null
          ? "이전 " + point(r.legacy)
          : point(r.score) + " " + grade(r.score),
        esc(r.date || "미제공") +
          (r.delta != null
            ? "<small>점수 변화 " + point(r.delta) + "</small>"
            : ""),
      ];
      return `<tr data-detail="${esc(r.id)}">${cells.map((v, j) => `<td data-label="${titles[j]}">${v}</td>`).join("")}</tr>`;
    })
    .join("")}</tbody></table>`;
}
function list() {
  const p = state[state.m],
    rows = data[state.m].results
      .filter((r) => filter(r, p))
      .sort(
        compare(
          (p.sort == null || p.sort === "score") && data[state.m].fallback
            ? "legacy"
            : Object.hasOwn(sortFields, p.sort)
              ? p.sort
              : "score",
          p.asc === "1",
        ),
      );
  const n =
    p.size === "all"
      ? rows.length || 1
      : [50, 100, 200].includes(+p.size)
        ? +p.size
        : 50;
  const pages = Math.ceil(rows.length / n) || 1;
  pageNo = Math.min(pages, Math.max(1, pageNo));
  const i = (pageNo - 1) * n;
  $("#results").innerHTML =
    `<div class="row"><b>${num(rows.length)}개 종목</b><div><button data-step="-1">이전</button> ${pageNo} / ${pages} <button data-step="1">다음</button></div></div>${table(rows.slice(i, i + n), i)}`;
}
function stats(m) {
  const a = data[m],
    rows = a.results.filter((r) => !r.stale),
    values = rows.filter((r) => r.score != null);
  const stats = {
    "수집 종목": num(rows.length),
    "상승 / 하락 / 보합": [1, -1, 0]
      .map((s) =>
        num(
          rows.filter((r) => r.change != null && Math.sign(r.change) === s)
            .length,
        ),
      )
      .join(" / "),
    "80점 이상": values.length
      ? num(values.filter((r) => r.score >= 80).length)
      : "—",
    "평균 위험 / 안정":
      point(avg(values.map((r) => r.risk))) +
      " / " +
      point(avg(values.map((r) => r.stable))),
    "수집 성공률": pct((a.fresh / a.universe) * 100),
  };
  return `<div class="hero"><div class="grid">${Object.entries(stats)
    .map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`)
    .join(
      "",
    )}</div><small>가격 기준 ${esc(a.day || "미제공")} · 마지막 성공 ${rows.length ? date(a.updated_at) : "기록 없음"} · 한국 시간 ${a.fallback ? " · 이전 데이터 사용" : ""}</small></div>`;
}
function tile(k, b) {
  const a = b?.at(-1),
    p = b?.at(-2),
    d = a && p ? a[4] - p[4] : null;
  return `<div class="tile">${k}<b>${num(a?.[4])}</b><span class="${tone(d)}">${num(d)} ${pct(d == null ? null : (d / p[4]) * 100)}</span><small>${esc(a?.[0] || "수집 대기")}</small></div>`;
}
function home() {
  const idx = { ...data.KR.indices, ...data.US.indices, "원/달러": fxBars };
  return (
    `<h1>시장 한눈에 보기</h1><div class="grid">${["KOSPI", "KOSDAQ", "NASDAQ", "S&P 500", "다우존스", "원/달러"].map((k) => tile(k, idx[k])).join("")}</div>` +
    markets
      .map((m, i) => {
        const p = state[m],
          rows = data[m].results;
        const j = +p.rank || 0,
          keys = [
            "score",
            "profit",
            "stable",
            "risk",
            "return20_pct",
            "profit",
            "delta",
          ],
          k = keys[j];
        const candidates = rows
          .filter(
            (r) =>
              !r.stale &&
              !r.halted &&
              !r.watch &&
              r.score != null &&
              r[k] != null &&
              inRange(r, p, "risk") &&
              inRange(r, p, "stable") &&
              (j === 5 ? r.risk >= 80 : r.risk < 80) &&
              [
                r.score >= 60,
                r.profit >= 70,
                r.stable >= 70,
                r.risk <= 40,
                r.return20_pct > 0 && r.rec >= 60,
                r.profit >= 70,
                r.delta > 0,
              ][j],
          )
          .sort(compare(k, j === 3));
        return `<h2>${pages[i + 1]} · ${num(rows.length)}개</h2>${stats(m)}<section><div class="bar">${buttons(["오늘의 추천", "수익성", "안정성", "저위험", "단기 상승", "고위험 고수익", "점수 상승"], "rank" + m.toLowerCase(), j)}</div><small>${esc(p.profile || "균형형")} · ${esc(Object.keys(cfg.periods)[p.period ?? 1])} · 평가별 상위 10개 · 점수 변화는 균형형 단기 기준</small>${
          ["완전", "부분", "기술"]
            .map((l) => {
              const a = candidates.filter((r) => r.level === l);
              return a.length
                ? "<h3>" + l + " 평가</h3>" + table(a.slice(0, 10))
                : "";
            })
            .join("") || "<p>조건을 충족하는 종목이 없습니다.</p>"
        }</section>`;
      })
      .join("")
  );
}
