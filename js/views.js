const aliases = {
 "KR:005930":"Samsung Electronics", "KR:003490":"Korean Air",
 "KR:000660":"SK hynix", "US:AAPL":"애플", "US:NVDA":"엔비디아",
 "US:TSLA":"테슬라", "US:MSFT":"마이크로소프트", "US:AMZN":"아마존",
 "US:GOOG":"구글", "US:GOOGL":"구글", "US:META":"메타"
};
function plainSummary(r){
 const move = v => !Number.isFinite(v)?"자료가 부족해요":v===0?"변화가 없었어요":
   num(Math.abs(v))+"% "+(v>0?"올랐어요":"내렸어요");
 const month = r.returns?.[20] ?? r.return20_pct;
 const gap = r.excess?.[20];
 const relative = Number.isFinite(gap)&&gap!==0?
   " 같은 기간 "+esc(r.index||"시장")+"보다 수익률이 "+num(Math.abs(gap))+"%포인트 "+(gap>0?"높았어요.":"낮았어요."):"";
 const caution = r.halted?"거래 정지 표시가 있습니다. 거래소 공지를 확인하세요.":
   r.watch?"시장 경보 대상입니다. 거래소 공지를 확인하세요.":
   month>0?"최근에 올랐어도 좋은 소식이 이미 가격에 반영됐다면 더 오르지 않을 수 있어요.":
   month<0?"가격이 내려도 기업의 이익까지 줄었다면 주식이 저렴해졌다고 볼 수 없어요.":
   "기업이 실제로 얼마나 벌었는지는 주가만으로 알 수 없어요.";
 return `<section><h2>한눈에 보는 주가</h2>
 <p>직전 거래일 대비 ${move(r.change_pct)}. 최근 20거래일 동안은 ${move(month)}.${relative}</p>
 <p><b>주의할 점</b> · ${caution}</p>
 <small>종합점수는 상승 확률이 아니며 뉴스는 점수에 포함되지 않아요.</small></section>`;
}
function storyGuide(title,r){
 const rules=[
 [/검토|추진|의혹|논란/,"확정된 사실과 계획을 구분하세요. 공식 발표 전에는 예상한 효과가 사라질 수 있어요."],
 [/목표주가|목표가/,"증권사가 예상한 가격이에요. 실제로 그 가격에 거래되거나 수익이 보장되는 건 아니에요."],
 [/합병|통합|아시아나/,"겹치는 노선을 줄이면 비용을 아낄 수 있지만, 항공기와 인력을 통합하는 비용이 먼저 들 수 있어요."],
 [/HBM|파운드리|반도체|양산/i,"생산을 늘려도 고객 주문과 판매 가격이 뒷받침돼야 실제 이익이 늘어요."],
 [/실적|매출|영업이익|earnings/i,"매출은 팔린 금액이고 영업이익은 비용을 뺀 돈이에요. 매출만 늘고 이익은 줄 수 있어요."],
 [/자사주/,"회사가 자기 주식을 사면 매수 수요가 늘어요. 매입이 끝나면 그 효과가 약해질 수 있어요."],
 [/수출|규제|제재/,"판매할 수 있는 시장이 줄어들면 매출이 줄 수 있어요. 적용 범위와 시행일이 중요해요."],
 [/배당|dividend/i,"배당은 주주에게 나눠주는 돈이에요. 주가 하락 폭이 배당금보다 크면 손실이 날 수 있어요."]
 ];
 return rules.find(([re])=>re.test(title))?.[1] ||
 (r.id==="KR:003490"?"승객이 늘어도 운임이 낮아지거나 항공유 값이 오르면 남는 돈은 줄 수 있어요.":
 "이 제목만으로 회사의 이익이 늘거나 줄지는 알기 어려워요.");
}
function showStories(r, n) {
  const feed = $("#feed");
  const asOf = Date.now();
  const publishedAt = (item) => Date.parse(item?.at);
  const seen = new Set();
  const list = (Array.isArray(n?.items) ? n.items : [])
    .filter((item) => typeof item?.title === "string" && item.title.trim() &&
      /^https:\/\//i.test(item.url) && asOf - publishedAt(item) >= 0 &&
      asOf - publishedAt(item) < 7 * 86400000)
    .sort((a, b) => publishedAt(b) - publishedAt(a))
    .filter((item) => {
      const key = item.title.trim().toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const status = n?.failed
    ? list.length ? "최근 수집에 실패해 이전에 저장한 기사를 보여줘요." : "뉴스를 불러오지 못했어요."
    : !n ? "아직 이 종목의 뉴스를 수집하지 않았어요."
    : !list.length ? "최근 7일 내 수집된 기사가 없어요." : "최근 7일 · 최신순";
  feed.innerHTML = `<small>${status}${n?.updated ? " · 마지막 수집 " + date(n.updated) + " (한국 시간)" : ""}</small>
  ${list.length ? `<ul class="stock-news-list">${list.map((item) => `
    <li class="stock-news-item">
      <a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">
        <b>${esc(item.title)}</b><span class="stock-news-arrow" aria-hidden="true">↗</span>
      </a>
      <small>${esc(item.source || "출처 미표기")} · ${date(item.at)}</small>
    </li>`).join("")}</ul>` : ""}`;
  if (r.market === "US" && list.length && !/[가-힣]/.test(list[0].title)) translateTitles(feed);
}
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

function scoreNotes(r, period) {
  const [short, long, recent, longer] = period || [];
  const a = r.ma?.[short], b = r.ma?.[long];
  const trend = Number.isFinite(a) && Number.isFinite(b)
    ? `최근 ${short}일 평균 주가가 ${long}일 평균보다 ${a > b ? "높아요" : a < b ? "낮아요" : "높지 않아요"}`
    : "";
  const momentum = Number.isFinite(r.macd)
    ? r.macd > 0 ? "상승 추세 지표가 플러스예요" : "상승 추세 지표가 플러스는 아니에요"
    : "";
  const returns = [...new Set([recent, longer])]
    .filter((n) => n && Number.isFinite(r.returns?.[n]))
    .map((n) => `${n}거래일 ${pct(r.returns[n])}`);
  const factors = [];
  const add = (points, description) => {
    if (Number.isFinite(points) && points > 0) factors.push([points, description]);
  };
  add(0.6 * (r.volatility_pct ?? NaN), `연환산 변동성 ${num(r.volatility_pct)}%`);
  add(0.55 * Math.abs(r.mdd ?? NaN), `과거 고점 대비 최대 하락 폭 ${num(Math.abs(r.mdd ?? NaN))}%`);
  add(0.3 * (r.downside ?? NaN), `하락 시 변동성 ${num(r.downside)}%`);
  add(r.thin ? 15 : 0, "거래량·거래대금 부족");
  add(r.penny ? 15 : 0, "낮은 주가");
  add(r.surge ? 10 : 0, "최근 5거래일 급등");
  add(r.lever ? 20 : 0, "레버리지 상품");
  add(r.inverse ? 15 : 0, "인버스 상품");
  const riskFactors = factors.sort((a, b) => b[0] - a[0]).slice(0, 2).map((x) => x[1]);
  return [
    [trend, momentum].filter(Boolean).join(" · "),
    returns.length ? "과거 주가 수익률: " + returns.join(" · ") : "",
    Number.isFinite(r.defense)
      ? `시장 하락일 중 ${num(r.defense, 1)}%에서 이 종목 수익률이 시장과 같거나 더 높았어요`
      : "거래가 꾸준했는지, 가격 흐름이 얼마나 안정적이었는지를 봐요",
    riskFactors.length ? "위험도에 반영된 요인: " + riskFactors.join(" · ") : "",
  ].map((note, i) => {
    const value = [r.rec, r.profit, r.stable, r.risk][i];
    if (!Number.isFinite(value)) return "자료가 부족해 이 점수는 계산하지 않았어요.";
    return note || "이 점수에 해당하는 상세 지표가 표시되지 않아요.";
  });
}

function detail(r) {
  const id = ++token,
    m = r.market,
    p = state[m],
    w = weights(p);
  const notes = scoreNotes(r, Object.values(cfg.periods)[p.period ?? 1]);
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
 <section class="stock-news"><h2>종목 뉴스</h2><div id="feed" aria-live="polite">뉴스 불러오는 중…</div></section>
 ${plainSummary(r)}
 ${timingPanel(r)}
 ${holdingPanel(r)}
 <section><div class="bar"><div class="gauge" style="--pct:${r.score || 0}%"><b>${point(r.score)}</b></div><div>종합 ${grade(r.score)}<small>${esc(p.profile || "균형형")} · ${esc(Object.keys(cfg.periods)[p.period ?? 1])}</small>${r.legacy != null ? "이전 점수 " + point(r.legacy) : ""}</div></div>
 ${labels
   .map((s, i) => {
     const v = [r.rec, r.profit, r.stable, r.risk][i];
     return `<details><summary>${s} ${point(v)} · ${w[i]}% ${i === 3 ? "역점수" : ""}<small>${esc(notes[i])}</small><progress value="${v || 0}" max="100" style="${i === 3 ? "accent-color:#da4954" : ""}"></progress></summary>${reasons[i]}<small>${i === 0 ? technical : facts}</small></details>`;
   })
   .join("")}${explain(r)}<p>${fitSummary(r)}</p></section>
 <section id="graph">차트 로딩 중…</section><section><h2>기술적 분석</h2>${technical}<small>${esc(r.source)} · ${esc(r.priceSource)} · ${r.adjusted ? "지표는 조정 종가" : "조정 미확인"} · 차트는 공급원 일봉</small><h2>${r.kind === "ETF" ? "ETF 정보" : "재무 분석"}</h2>${esc(r.sector)} ${facts}<small>수집 ${r.facts?.ts ? date(r.facts.ts * 1000) : "미수집"} · 비교군 3개 미만이면 재무 순위 미반영</small></section>
<section id="calc"></section>`;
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
    .then(n=>{ if(token===id) showStories(r,n[r.ticker]); })
    .catch(()=>{ if(token===id) showStories(r,{failed:true}); });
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
  main.innerHTML = `<h1>추천 성과</h1><div class="bar">${buttons(["한국", "미국"], "perf", markets.indexOf(m))}${select("days", "거래일", opts([1, 3, 5, 7, 10, 14, 20, 30, 60]), state[m].days || 5)}</div><p>균형형 단기 · 기록 후 첫 정규장 시가부터 해당 거래일 종가까지 · 기본 수익률은 세금, 비용, 환율, 배당 제외 · 미확정은 집계 제외 · 비용 예시는 매수/매도 각각 0.1% 가정</p><section id="report">로딩 중…</section>`;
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
          const losses=a.filter(x=>x<0), net=done.map(x=>x.net_example).filter(Number.isFinite), targets=done.filter(x=>typeof x.target_hit==="boolean"), stops=done.filter(x=>typeof x.stop_hit==="boolean");
          const extra=`<p>전체 기록 ${rows.length}건 · 평균 손실 ${losses.length?pct(avg(losses)):"—"} · 비용 반영 예시 ${net.length?pct(avg(net)):"—"} · 목표 관찰 도달 ${targets.length?pct(100*targets.filter(x=>x.target_hit).length/targets.length):"—"} · 손절 관찰 도달 ${stops.length?pct(100*stops.filter(x=>x.stop_hit).length/stops.length):"—"}</p><small>일봉 내 두 기준에 모두 도달한 경우 순서는 알 수 없으며 실제 체결 성과가 아닙니다.</small>`;
          return `<h2>${l} 평가 · 확정 ${a.length}건</h2>${extra}${a.length ? `상승 ${pct((100 * a.filter((x) => x > 0).length) / a.length)} · 하락 ${pct((100 * a.filter((x) => x < 0).length) / a.length)} · 평균 ${pct(avg(a))} · 중앙값 ${pct(a.length % 2 ? a[i] : (a[i] + a[i - 1]) / 2)} · 최고 ${pct(a.at(-1))} · 최저 ${pct(a[0])} · 최대 낙폭 ${pct(Math.min(...done.map((r) => r.mdd)))}` : ""}${rows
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
  if (state.page === 7) main.innerHTML = portfolioPage();
  if (state.page === 8) main.innerHTML = timingPage();
  if (state.page === 9) main.innerHTML = beginnerPage();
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
        if(aliases[r.id]) r.name += " · "+aliases[r.id];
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
