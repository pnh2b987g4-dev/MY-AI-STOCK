const factsLabels = {
  marketCap: "시가총액",
  diversity: "상위 10개 외 보유 비중",
  totalAssets: "순자산",
  netExpenseRatio: "보수율",
  category: "분류",
  premium: "괴리율 절댓값",
  revenueGrowth: "매출 성장률",
  earningsGrowth: "이익 성장률",
  operatingMargins: "영업이익률",
  returnOnEquity: "자기자본이익률",
  returnOnAssets: "총자산이익률",
  freeCashflow: "잉여현금흐름",
  debtToEquity: "부채비율",
  currentRatio: "유동비율",
  epsGrowth: "주당순이익 성장률",
  operatingGrowth: "영업이익 성장률",
  dividendYield: "배당수익률",
};
const reasons = [
  "이동평균 상회와 정배열 각 20점, MACD 양수와 거래량 비율 각 15점, 상승일 비중 20점, 양의 수익률 10점에서 과열을 감점합니다.",
  "과거 두 기간 수익률, 시장 초과수익률과 변동성 대비 수익률에 업종 내 재무 순위를 혼합합니다.",
  "거래 발생일 비율, 평균가 이상 일수, 20일 상승 구간과 시장 하락기 방어력을 평균한 뒤 재무 순위를 반영합니다.",
  "연 변동성 × 0.6 + 낙폭 절댓값 × 0.55 + 하락 변동성 × 0.3에 베타, 급변, 유동성, 과열, 상품 구조, 재무 위험을 더합니다.",
];
function detail(r) {
  const id = ++token,
    m = r.market,
    p = state[m],
    w = weights(p);
  const text = (o) =>
    Object.entries(o || {})
      .map(([k, v]) => esc(k) + "일 " + num(v))
      .join(" · ") || "자료 없음";
  const technical = `<p>이동평균 ${text(r.ma)}</p><p>과거 수익률(%) ${text(r.returns)}</p><p>시장 대비(%p) ${esc(r.index)} · ${text(r.excess)}</p>
 RSI ${num(r.rsi14)} · MACD ${num(r.macd)} · ${esc(r.cross)} · 볼린저밴드 ${r.band?.map((n) => num(n)).join(" ~ ") || "—"} · 지지 / 저항 ${num(r.support)} / ${num(r.resistance)} · 변동성 ${pct(r.volatility_pct)} · 하락 변동성 ${pct(r.downside)} · 최대 낙폭 ${pct(r.mdd)} · 베타 ${num(r.beta)} · 거래량 ${num(r.volume)} · 거래대금 추정 ${money(r.value, m)} · 거래량 배율 ${num(r.volumeRatio)} · 하락기 방어 ${pct(r.defense)}`;
  const facts =
    Object.entries(r.facts || {})
      .filter(([k]) => Object.hasOwn(factsLabels, k))
      .map(
        ([k, v]) =>
          factsLabels[k] +
          " " +
          (typeof v === "string"
            ? esc(v)
            : [
                  "marketCap",
                  "totalAssets",
                  "freeCashflow",
                  "debtToEquity",
                  "currentRatio",
                  "dividendYield",
                ].includes(k)
              ? num(v)
              : pct(v * 100)) +
          (r.ranks?.[k] != null ? " (상대점수 " + point(r.ranks[k]) + ")" : ""),
      )
      .join(" · ") || "자료 없음";
  $("article").innerHTML =
    `<small>${esc(r.exchange || m)} · ${esc(r.ticker)} · ${esc(r.date || "가격 기준일 미제공")}</small><h1>${esc(r.name)} ${star(r)}</h1><strong>${money(r.price, m)}</strong> <span class="${tone(r.change)}">${num(r.change)} (${pct(r.change_pct)})</span> ${m === "US" && fx ? "약 " + money(r.price * fx, "KR") : ""}
 <section><div class="bar"><div class="gauge" style="--pct:${r.score || 0}%"><b>${point(r.score)}</b></div><div>종합 ${grade(r.score)}<small>${esc(p.profile || "균형형")} · ${esc(Object.keys(cfg.periods)[p.period ?? 1])}</small>${r.legacy != null ? "이전 점수 " + point(r.legacy) : ""}</div></div>
 ${labels
   .map((s, i) => {
     const v = [r.rec, r.profit, r.stable, r.risk][i];
     return `<details><summary>${s} ${point(v)} · ${w[i]}% ${i === 3 ? "역점수" : ""}<progress value="${v || 0}" max="100" style="${i === 3 ? "accent-color:#da4954" : ""}"></progress></summary>${reasons[i]}<small>${i === 0 ? technical : facts}</small></details>`;
   })
   .join("")}${explain(r)}<p>${fitSummary(r)}</p></section>
 <section id="graph">차트 로딩 중…</section><section><h2>기술적 분석</h2>${technical}<small>${esc(r.source)} · ${esc(r.priceSource)} · ${r.adjusted ? "지표는 조정 종가" : "조정 미확인"} · 차트는 공급원 일봉</small><h2>${r.kind === "ETF" ? "ETF 정보" : "재무 분석"}</h2>${esc(r.sector)} ${facts}<small>수집 ${r.facts?.ts ? date(r.facts.ts * 1000) : "미수집"} · 비교군 3개 미만이면 재무 순위 미반영</small></section>
 <section><h2>관련 뉴스</h2><div id="feed">로딩 중…</div></section><section id="calc"></section>`;
  const modal = $("dialog");
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  calculator(r);
  const root = "data/" + m.toLowerCase() + "/";
  if (!r.date) $("#graph").textContent = "기존 데이터에 일봉이 없습니다.";
  else
    json(root + "history/" + encodeURIComponent(r.ticker) + ".json.gz")
      .then((b) => {
        if (token === id) chart(b);
      })
      .catch(() => {
        if (token === id)
          $("#graph").textContent = "일봉 자료를 불러올 수 없습니다.";
      });
  json(root + "news.json")
    .then((n) => {
      if (token === id) {
        $("#feed").innerHTML = newsBlock(n[r.ticker]);
        if (m === "US") translateTitles($("#feed"));
      }
    })
    .catch((e) => {
      if (token === id)
        $("#feed").textContent =
          e.message === "404" ? "뉴스 수집 대기" : "뉴스 로드 실패";
    });
}
function settings() {
  return `<h1>설정</h1><section><button id="export">관심 종목과 설정 내보내기</button> <label>가져오기 <input type="file" id="import" accept=".json"></label></section>
 <section><h2>분석 기준 · 모델 ${esc(cfg.version)}</h2>추천도 + 수익성 + 안정성 + (100 − 위험도)의 가중합입니다. 각 점수는 0~100점으로 제한합니다.
 ${Object.entries(cfg.profiles)
   .map(([k, v]) => "<p>" + k + " · " + v.join(" / ") + "%</p>")
   .join("")}
 ${Object.entries(cfg.periods)
   .map(
     ([k, v], i) =>
       "<p>" +
       k +
       " · 이동평균 " +
       v.slice(0, 2).join("/") +
       "일 · 수익률 " +
       v.slice(2).join("/") +
       "일 · 비교 가능한 재무 지표 비중 " +
       num(cfg.financeWeights[i] * 100) +
       "%</p>",
   )
   .join("")}
 ${reasons.map((x, i) => "<h3>" + labels[i] + "</h3>" + x).join("")}
 <p>충족률은 네 기간과 주식 11개 또는 ETF 5개 자료 중 확보한 항목의 비율입니다. 시세만 있으면 기술 평가로 구분합니다. 80점 이상 위험 종목은 일반 추천에서 제외합니다.</p>
 <p>한국투자증권 · KRX KIND · Nasdaq Trader · 야후 파이낸스 · 구글 뉴스 검색. 한국 08:30 / 16:30, 미국 07:30 / 22:00 한국 시간 예약. 실제 완료 시각은 홈에서 확인하세요.</p>
 <p>이전 점수는 구형 추세 모델입니다. 새 점수와 직접 비교할 수 없습니다. 과거 자료와 일부 재무 정보만 사용하며 상장폐지와 거래정지 반영이 지연될 수 있습니다.</p><button data-page="4">추천 성과 확인</button></section>`;
}
async function performanceView(id) {
  const m = state.m;
  main.innerHTML = `<h1>추천 성과</h1><div class="bar">${buttons(["한국", "미국"], "perf", markets.indexOf(m))}${select("days", "거래일", opts([1, 5, 10, 20, 60]), state[m].days || 5)}</div><p>균형형 단기 · 기록 후 첫 정규장 시가부터 해당 거래일 종가까지 · 세금, 비용, 환율, 배당 제외 · 미확정은 집계 제외</p><section id="report">로딩 중…</section>`;
  try {
    const records = await json("data/" + m.toLowerCase() + "/performance.json");
    if (id !== token) return;
    const n = state[m].days || 5;
    $("#report").innerHTML =
      ["완전", "부분", "기술"]
        .map((l) => {
          const rows = records.filter((r) => r.level === l).reverse(),
            done = rows.map((r) => r.results[n]).filter(Boolean),
            a = done.map((r) => r.ret).sort((x, y) => x - y),
            i = Math.floor(a.length / 2);
          if (!rows.length) return "";
          return `<h2>${l} 평가 · 확정 ${a.length}건</h2>${a.length ? `상승 ${pct((100 * a.filter((x) => x > 0).length) / a.length)} · 하락 ${pct((100 * a.filter((x) => x < 0).length) / a.length)} · 평균 ${pct(avg(a))} · 중앙값 ${pct(a.length % 2 ? a[i] : (a[i] + a[i - 1]) / 2)} · 최고 ${pct(a.at(-1))} · 최저 ${pct(a[0])} · 최대 낙폭 ${pct(Math.min(...done.map((r) => r.mdd)))}` : ""}${rows
            .map(
              (r) =>
                `<p>${date(r.time)} · ${r.rank}위 ${esc(r.name)} · ${point(r.score)}점 · 기준 ${money(r.price, m)} · 진입 ${money(r.entry, m)} · ${
                  r.results[n]
                    ? pct(r.results[n].ret) +
                      " · 초과 " +
                      esc(
                        Object.entries(r.results[n].excess)
                          .map(([k, v]) => k + " " + num(v) + "%p")
                          .join(" / "),
                      )
                    : "평가 진행 중"
                }</p>`,
            )
            .join("")}`;
        })
        .join("") || "기록 대기 중";
  } catch (e) {
    if (id === token)
      $("#report").textContent =
        e.message === "404" ? "기록 대기 중" : "성과 자료 로드 실패";
  }
}
function render() {
  const id = ++token,
    m = state.m,
    p = state[m];
  document.body.classList.toggle("dark", !!state.dark);
  $("nav").innerHTML = buttons(pages, "page", state.page);
  save();
  statusLine();
  if (state.page === 6) main.innerHTML = isaView();
  if (state.page === 0) main.innerHTML = isaView(true) + home();
  if ([1, 2].includes(state.page)) {
    main.innerHTML =
      "<h1>" +
      pages[state.page] +
      "</h1>" +
      stats(m) +
      '<div class="grid">' +
      Object.entries(data[m].indices || {})
        .map(([k, b]) => tile(esc(k), b))
        .join("") +
      (m === "US" ? tile("원/달러", fxBars) : "") +
      "</div>" +
      controls(m, p) +
      '<section id="results"></section>';
    list();
    $("#filters").ontoggle = (e) => {
      p.open = e.target.open;
      save();
    };
  }
  if (state.page === 3) {
    const rows = Object.keys(state.stars)
      .map((k) => all[k])
      .filter(
        (r) => r && (!state.watch || r.market === markets[state.watch - 1]),
      );
    main.innerHTML = `<h1>관심 종목</h1><div class="bar">${buttons(["전체", "한국", "미국"], "watch", state.watch || 0)}</div><section>${table(rows, 0, true)}${Object.keys(
      state.stars,
    )
      .filter((k) => !all[k])
      .map((k) => "<p>자료 없음 " + esc(k) + star({ id: k }) + "</p>")
      .join("")}</section>`;
  }
  if (state.page === 4) performanceView(id);
  if (state.page === 5) main.innerHTML = settings();
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("button,[data-detail]");
  if (!b || !cfg) return;
  const d = b.dataset,
    p = state[state.m];
  if (b.id === "refresh") {
    b.disabled = true;
    b.textContent = "확인 중…";
    location.reload();
    return;
  }
  if (b.id === "simple") {
    state.expanded = !state.expanded;
    save();
    statusLine();
    return;
  }
  if (d.basket != null) {
    state.basket = +d.basket;
    render();
    return;
  }
  if (b.id === "close") return $("dialog").close();
  if (b.id === "theme") {
    state.dark = !state.dark;
    document.body.classList.toggle("dark", state.dark);
    save();
    return;
  }
  if (d.detail) return detail(all[d.detail]);
  if (d.star) {
    const r = all[d.star];
    if (state.stars[d.star]) delete state.stars[d.star];
    else
      state.stars[d.star] = {
        price: r.price,
        score: r.score,
        risk: r.risk,
        time: Date.now(),
      };
    document.querySelectorAll("[data-star]").forEach((x) => {
      if (x.dataset.star === d.star)
        x.textContent = state.stars[d.star] ? "★" : "☆";
    });
    save();
    if (state.page === 3 && !$("dialog").open) render();
    return;
  }
  if (d.step) {
    pageNo += Number(d.step);
    list();
    return;
  }
  if (b.id === "export") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([JSON.stringify(state)], { type: "application/json" }),
    );
    a.download = "MY-AI-STOCK.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return;
  }
  if (d.page != null) {
    state.page = +d.page;
    if ([1, 2].includes(state.page)) state.m = markets[state.page - 1];
  } else if (d.watch != null) state.watch = +d.watch;
  else if (d.perf != null) state.m = markets[+d.perf];
  else if (d.quick != null)
    p.quick = p.quick === +d.quick + 1 ? 0 : +d.quick + 1;
  else if (d.rankkr != null) state.KR.rank = +d.rankkr;
  else if (d.rankus != null) state.US.rank = +d.rankus;
  else if (b.id === "reset") {
    for (const k of Object.keys(p))
      if (!/^(profile|period|w[0-3])$/.test(k)) delete p[k];
  } else return;
  pageNo = 1;
  render();
});
$("dialog").onclose = () => {
  if (state.page === 3) render();
};
let timer;
main.oninput = async (e) => {
  const el = e.target,
    k = el.dataset.key;
  if (el.id === "import") {
    try {
      state = validate(JSON.parse(await el.files[0].text()));
      markets.forEach(score);
      render();
    } catch {
      alert("설정 파일을 확인하세요.");
    }
    return;
  }
  if (!k) return;
  const p = state[state.m];
  p[k] = el.type === "checkbox" ? el.checked : el.value;
  save();
  pageNo = 1;
  clearTimeout(timer);
  if (["period", "profile", "days"].includes(k) || /^w\d$/.test(k)) {
    score(state.m);
    render();
    main.querySelector('[data-key="' + k + '"]')?.focus();
    return;
  }
  if ($("#results"))
    timer = setTimeout(
      () => {
        if ($("#results")) list();
      },
      k === "q" ? 180 : 0,
    );
};
async function start() {
  cfg = await json("config/scoring.json");
  let old;
  await Promise.all(
    markets.map(async (m) => {
      try {
        const a = await json("data/" + m.toLowerCase() + "/latest.json");
        if (
          !Array.isArray(a.results) ||
          !a.results.length ||
          a.results.some(
            (r) =>
              !r ||
              r.market !== m ||
              typeof r.ticker !== "string" ||
              typeof r.name !== "string" ||
              !(r.price > 0),
          )
        )
          throw Error();
        data[m] = a;
      } catch {
        old ??= json("data/latest.json").catch(() => ({}));
        const a = await old;
        data[m] = {
          fallback: true,
          updated_at: a.updated_by_market?.[m] || a.updated_at,
          results: (Array.isArray(a.results) ? a.results : []).filter(
            (r) => r?.market === m && r.price > 0 && typeof r.name === "string",
          ),
        };
      }
      for (const r of data[m].results) {
        if (!r.scores && r.score != null) {
          r.legacy = r.score;
          r.level = "이전";
        }
        r.id = m + ":" + r.ticker;
        all[r.id] = r;
      }
      score(m);
    }),
  );
  fxBars = await json("data/us/fx.json").catch(() => null);
  fx = fxBars?.at(-1)?.[4];
  checkedAt = Date.now();
  render();
}
start().catch(() => {
  main.innerHTML =
    "<section>분석 데이터를 읽을 수 없습니다. 연결을 확인하고 새로고침해 주세요.</section>";
});
