const $ = (s) => document.querySelector(s),
  esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
const num = (n, d = 2) =>
  Number.isFinite(n)
    ? n.toLocaleString("ko-KR", { maximumFractionDigits: d })
    : "—";
const point = (n) => (Number.isFinite(n) ? n.toFixed(1) : "—");
const pct = (n) =>
  Number.isFinite(n) ? (n > 0 ? "+" : "") + num(n) + "%" : "—";
const tone = (n) => (n > 0 ? "up" : n < 0 ? "down" : "muted");
const date = (s) =>
  s ? new Date(s).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" }) : "—";
const money = (n, m) =>
  n == null ? "—" : m === "KR" ? num(n, 0) + "원" : "$" + num(n, n < 1 ? 5 : 2);
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const labels = ["추천도", "수익성", "안정성", "위험도"];
const risk = (n) =>
  n == null
    ? "평가 보류"
    : n <= 20
      ? "매우 낮음"
      : n <= 40
        ? "낮음"
        : n <= 60
          ? "보통"
          : n < 80
            ? "높음"
            : "매우 높음";
function grade(n) {
  if (n == null) return "보류";
  const i = [90, 80, 70, 60, 50, 0].findIndex((v) => n >= v);
  return `<span class="badge" style="--grade:${["#065034", "#118257", "#2662cf", "#ac8300", "#c36204", "#c03745"][i]}" title="${["최우선 관심", "적극 관심", "관심", "중립", "주의", "평가 부진"][i]}">${"SABCDF"[i]}</span>`;
}
function weighted(v, w) {
  if (
    !v ||
    !w ||
    w.length !== 4 ||
    w.some((x) => !Number.isFinite(x) || x < 0) ||
    w.reduce((a, b) => a + b, 0) !== 100 ||
    v.length !== 4 ||
    !v.every(Number.isFinite)
  )
    return null;
  return (
    Math.round(
      1e-9 + v.reduce((a, x, i) => a + (i === 3 ? 100 - x : x) * w[i], 0) / 10,
    ) / 10
  );
}
async function json(path) {
  const res = await fetch(path + "?v=" + Date.now(), { cache: "no-store" });
  if (!res.ok) throw Error(res.status);
  if (path.endsWith(".gz")) {
    const b = await res.arrayBuffer();
    if (new Uint8Array(b)[0] === 31)
      return new Response(
        new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip")),
      ).json();
    return JSON.parse(new TextDecoder().decode(b));
  }
  return res.json();
}
function calc(a, p, g, l, f, c) {
  if (
    ![a, p, g, l, f, c].every(Number.isFinite) ||
    Math.min(a, p, f) <= 0 ||
    Math.min(g, l, c) < 0 ||
    l > 100
  )
    return null;
  const q = Math.floor(a / (p * f * (1 + c / 100))),
    cost = q * p * f,
    used = cost * (1 + c / 100),
    high = cost * (1 + g / 100),
    low = cost * (1 - l / 100);
  return [
    q,
    cost,
    a - used,
    high,
    high - used,
    low,
    low - used,
    p * (1 + g / 100),
    p * (1 - l / 100),
  ];
}
function calculator(r) {
  const form = $("#calc");
  form.innerHTML = `<h2>투자금 계산기</h2><small>직접 입력한 가정으로 계산합니다. 매수 수수료만 반영하며 미래 수익 예측이 아닙니다.</small><div class="grid">${["투자금(원)", "매수가(" + (r.market === "US" ? "달러" : "원") + ")", "목표 수익률(%)", "허용 손실률(%)", "환율(원)", "매수 수수료(%)"].map((k, i) => `<label>${k}<input type="number" min="0" step="any" value="${["", r.price, "", "", r.market === "US" ? (fx ?? "") : 1, 0][i]}" ${i === 4 && r.market === "KR" ? "readonly" : ""}></label>`).join("")}</div><p></p>`;
  form.oninput = () => {
    const result = calc(
      ...Array.from(form.querySelectorAll("input"), (x) => x.valueAsNumber),
    );
    form.querySelector("p").innerHTML = result
      ? [
          "수량",
          "매수액",
          "잔액",
          "목표 평가액",
          "예상 손익",
          "손실 기준 평가액",
          "예상 손실액",
          "목표가",
          "손실 기준가",
        ]
          .map(
            (k, i) =>
              k +
              " " +
              (i === 0
                ? num(result[i]) + "주"
                : money(result[i], i > 6 ? r.market : "KR")),
          )
          .join(" · ")
      : "금액과 비율을 확인해 주세요.";
  };
}
function chart(bars) {
  let period = 21,
    candle = false;
  function draw() {
    const a = bars.slice(-period),
      lo = Math.min(...a.map((x) => x[3])),
      hi = Math.max(...a.map((x) => x[2])),
      max = Math.max(1, ...a.map((x) => x[5]));
    $("#graph").innerHTML =
      `<div class="bar">${[5, 21, 63, 126, 252, 756, 1260].map((n, i) => `<button data-days="${n}" class="${n === period ? "on" : ""}">${["5일", "1개월", "3개월", "6개월", "1년", "3년", "5년"][i]}</button>`).join("")}<button id="type">${candle ? "선형" : "캔들"} 전환</button></div><small>${a[0][0]} ~ ${a.at(-1)[0]} · ${a.length}거래일 · 종가 기준 ${pct((a.at(-1)[4] / a[0][4] - 1) * 100)} · 최고 ${num(hi)} · 최저 ${num(lo)}</small><canvas></canvas><small>파랑 종가 또는 등락 캔들 · 주황 20일 평균 · 하단 거래량</small>`;
    const canvas = $("canvas"),
      ctx = canvas.getContext("2d"),
      w = (canvas.width = canvas.clientWidth * 2);
    canvas.height = 540;
    const dx = w / a.length,
      y = (p) => 395 - (370 * (p - lo)) / (hi - lo || 1);
    function line(fn, color) {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = 3;
      a.forEach((b, i) => {
        const n = fn(b, i);
        if (n != null) ctx.lineTo(dx * (i + 0.5), y(n));
      });
      ctx.stroke();
    }
    a.forEach((b, i) => {
      const x = dx * (i + 0.5);
      ctx.fillStyle = "#86a9de";
      ctx.fillRect(x - dx * 0.35, 530, dx * 0.7, (-105 * b[5]) / max);
      if (candle) {
        ctx.fillStyle = b[4] >= b[1] ? "#dc4357" : "#3177df";
        ctx.fillRect(x, y(b[2]), 1, y(b[3]) - y(b[2]));
        ctx.fillRect(x - dx * 0.35, y(b[1]), dx * 0.7, y(b[4]) - y(b[1]) || 1);
      }
    });
    if (!candle) line((b) => b[4], "#3372ed");
    line((b, i) => {
      const end = bars.length - a.length + i + 1;
      return end < 20 ? null : avg(bars.slice(end - 20, end).map((b) => b[4]));
    }, "#db8c19");
    $("#graph").onclick = (e) => {
      if (e.target.dataset.days) period = +e.target.dataset.days;
      else if (e.target.id === "type") candle = !candle;
      else return;
      draw();
    };
  }
  draw();
}
function newsBlock(n) {
  if (!n) return "아직 수집하지 않았습니다.";
  return (
    (n.failed ? "수집 실패 · 이전 자료 표시 " : "") +
    "<small>제목 기반 분석 · 기업명 일치 · 점수 미반영 · 갱신 " +
    date(n.updated) +
    "</small>" +
    ((n.items || [])
      .filter((x) => /^https?:\/\//i.test(x.url))
      .map(
        (x) =>
          `<p><span class="${esc(x.sentiment)}">${esc(x.sentiment)}</span> <a target="_blank" rel="noopener noreferrer" href="${esc(x.url)}">${esc(x.title)}</a><small>${esc(x.source)} · ${date(x.at)} · ${esc(x.factor || "영향 요인 미확인")}</small></p>`,
      )
      .join("") || (n.failed ? "" : "관련 뉴스가 없습니다."))
  );
}
function explain(r) {
  const pos = [],
    neg = [];
  if (r.ma) {
    (r.ma[20] > r.ma[50] ? pos : neg).push(
      "20일 평균이 50일 평균 " + (r.ma[20] > r.ma[50] ? "위" : "이하"),
    );
    if (r.volumeRatio > 1)
      pos.push("최근 5일 평균 거래량이 20일의 " + r.volumeRatio + "배");
    if (r.excess?.[20] > 0)
      pos.push("시장 대비 20일 초과수익률 " + pct(r.excess[20]));
    if (r.facts?.operatingGrowth > 0) pos.push("영업이익 증가");
    if (r.rsi14 >= 70) neg.push("RSI 과매수 구간");
    if (r.rsi14 != null && r.rsi14 <= 30) neg.push("RSI 과매도 구간");
  }
  for (const [k, v] of Object.entries({
    penny: "초저가",
    thin: "낮은 유동성",
    surge: "5일 급등",
    halted: "거래정지",
    watch: "관리·상장 위험 확인 필요",
    stale: "갱신 실패 · 과거 자료",
    lever: "레버리지 추정",
    inverse: "인버스 추정",
  }))
    if (r[k]) neg.push(v);
  if (r.lever || r.inverse)
    neg.push(
      "일일 배율을 추종하는 상품은 복리 효과로 장기 성과가 지수 누적 등락의 단순 배율과 달라질 수 있습니다.",
    );
  return `<h2>규칙 기반 자동 분석</h2>${esc(r.signal)} · 20거래일 수익률 ${pct(r.return20_pct)} · 위험도 ${risk(r.risk)}<h3>긍정 요인</h3>${pos.join(" · ") || "확인된 근거 없음"}<h3>주의사항</h3>${neg.join(" · ") || "추가 경고 없음"}<small>${esc(r.level)} 평가 · 충족률 ${num(r.coverage)}% · 누락된 지표는 반영하지 않습니다. 충족률은 상승 확률과 무관합니다.</small>`;
}

// 기기에 이미 설치된 번역 모델만 사용한다.
async function translateTitles(feed) {
  if (!feed.querySelector("a") || !globalThis.Translator) return;
  const options = { sourceLanguage: "en", targetLanguage: "ko" };
  let translator;
  try {
    if ((await Translator.availability(options)) !== "available") return;
    translator = await Translator.create(options);
    for (const link of feed.querySelectorAll("a")) {
      if (!feed.isConnected) break;
      const title = await translator.translate(link.textContent);
      const line = document.createElement("small");
      line.textContent = "기기 번역 · " + title;
      link.after(line);
    }
  } catch {
    // 번역을 지원하지 않는 브라우저에서는 원제만 표시한다.
  } finally {
    translator?.destroy();
  }
}

function fitSummary(r) {
  if (
    !r.scores ||
    r.halted ||
    r.stale ||
    r.watch ||
    r.risk == null ||
    r.risk >= 80
  )
    return "성향·기간 비교 보류";
  const best = (items) =>
    items.filter(([, v]) => v != null).sort((a, b) => b[1] - a[1])[0];
  const profile = best(
    Object.entries(cfg.profiles).map(([k, w]) => [
      k,
      weighted([r.rec, r.profit, r.stable, r.risk], w),
    ]),
  );
  const duration = best(
    Object.keys(cfg.periods).map((k, i) => [
      k,
      weighted(r.scores[i], weights(state[r.market])),
    ]),
  );
  if (!profile || !duration) return "성향·기간 비교 보류";
  return (
    "현재 기간에서 점수가 가장 높은 성향은 " +
    esc(profile[0]) +
    "(" +
    point(profile[1]) +
    ")입니다. 선택한 성향에서는 " +
    esc(duration[0]) +
    "(" +
    point(duration[1]) +
    ") 점수가 가장 높습니다."
  );
}
