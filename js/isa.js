const baskets = [
  [
    "단기 금리",
    /KOFR금리|CD금리|머니마켓/,
    "단기 금리 흐름을 활용합니다.",
    "예금이 아니며 합성형은 거래 상대방 위험이 있습니다.",
  ],
  [
    "국내 국채",
    /국고?채(3|5|10)년|국고채단기/,
    "국채를 통해 주식과 다른 자산에 분산합니다.",
    "시장 금리가 오르면 채권 가격이 내릴 수 있습니다.",
  ],
  [
    "배당 주식",
    /배당/,
    "배당 관련 주식에 분산합니다.",
    "주가가 하락하거나 분배금이 줄어들 수 있습니다.",
  ],
  [
    "미국 대표지수",
    /미국(S&P500|나스닥100)(TR)?(\(H\))?$/i,
    "국내에 상장된 미국 주식 지수 상품입니다.",
    "미국 주가와 환율에 영향을 받습니다. 환헤지 여부를 확인하세요.",
  ],
];
function basketIndex(name) {
  if (
    /레버리지|인버스|곱버스|선물|커버드콜|타겟|혼합|채권액티브|[2-9]X|(-[1-9])|숏|데일리|미국.*국채|중국.*국채/i.test(
      name,
    )
  )
    return -1;
  return baskets.findIndex(([, re]) => re.test(name.replaceAll(" ", "")));
}
function isaGroups() {
  const p = state.KR,
    groups = baskets.map(() => []);
  for (const r of data.KR.results) {
    if (
      r.kind !== "ETF" ||
      r.market !== "KR" ||
      r.date !== data.KR.day ||
      !r.date ||
      r.halted ||
      r.watch ||
      r.stale ||
      r.lever ||
      r.inverse ||
      r.thin ||
      r.penny ||
      r.surge ||
      !r.volume ||
      r.score == null ||
      r.risk == null ||
      r.risk >= 80 ||
      !inRange(r, p, "risk") ||
      !inRange(r, p, "stable")
    )
      continue;
    const i = basketIndex(r.name);
    if (i >= 0) groups[i].push(r);
  }
  return groups.map((rows) =>
    rows.sort((a, b) => b.score - a.score || b.value - a.value),
  );
}
function isaCard(r, i) {
  const [title, , why, caution] = baskets[i];
  if (!r)
    return `<div class="pick"><b>${title}</b><p>조건에 맞는 상품이 없습니다.</p></div>`;
  const recommended = r.score >= 60;
  return `<div class="pick"><div class="row"><b>${title}</b>${star(r)}</div>
 <small class="${recommended ? "candidate" : ""}">${recommended ? "추천 후보" : "비교용 · 60점 미만"} · ${esc(r.ticker)}</small>
 <button class="link" data-detail="${esc(r.id)}">${esc(r.name)} ↗</button>
 <div class="row"><strong>${money(r.price, "KR")}</strong><span class="${tone(r.change)}">${pct(r.change_pct)}</span></div>
 <p>종합 <b>${point(r.score)}점</b> · 위험 ${risk(r.risk)} (${point(r.risk)})</p>
 <small>최근 20거래일 ${pct(r.return20_pct)} · ${esc(r.level)} 평가</small>
 <p>${why}</p><small>${caution}</small></div>`;
}
function isaView(preview = false) {
  const p = state.KR,
    groups = isaGroups();
  const selected =
    Number.isInteger(state.basket) && baskets[state.basket] ? state.basket : 0;
  const cards = preview
    ? groups.map((rows, i) => isaCard(rows[0], i)).join("")
    : groups[selected]
        .slice(0, 6)
        .map((r) => isaCard(r, selected))
        .join("");
  return `<section class="isa"><div class="row"><h2>ISA에서 살펴볼 ETF</h2>${preview ? '<button class="on" data-page="6">목적별 비교 →</button>' : '<button data-page="1">한국 주식 설정</button>'}</div>
 <small>중개형 ISA 기준 · 국내 상장 · ${esc(data.KR.day || "자료 대기")} · ${esc(p.profile || "균형형")} · ${esc(Object.keys(cfg.periods)[p.period ?? 1])}</small>
 ${
   preview
     ? ""
     : '<div class="bar">' +
       buttons(
         baskets.map((b) => b[0]),
         "basket",
         selected,
       ) +
       "</div>"
 }
 <div class="picks">${cards || "<p>조건에 맞는 ETF가 없습니다. 한국 주식의 위험도와 안정성 필터를 확인하세요.</p>"}</div>
 <small>${preview ? "목적별 1위" : "종합점수 순 최대 6개"} · 60점 이상만 추천 후보입니다. 위험도는 자체 모델 기준이며 원금 손실이 가능합니다.</small>
 <details><summary>어떻게 골랐나요?</summary>상품명으로 분류하고 한국 주식 탭의 성향·기간·위험도·안정성 조건을 적용합니다. 거래정지, 시세 지연, 저유동성, 급등, 레버리지·인버스 추정 상품과 위험도 80점 이상은 제외합니다. 보수와 추적오차 등 누락 지표가 있습니다. 주문 전 증권사에서 계좌별 매매 가능 여부와 상품설명서를 확인하세요. <a href="https://www.kbsec.com/go.able?linkcd=m05080009" target="_blank" rel="noopener noreferrer">중개형 ISA 안내</a></details></section>`;
}
let checkedAt;
function statusLine() {
  const line = $("#fresh");
  line.innerHTML = `<div><b>최근 종가 기준</b> · 한국 ${esc(data.KR.day || "기준일 미제공")} · 미국 ${esc(data.US.day || "기준일 미제공")}
 <small>${data.KR.results.length && data.US.results.length ? "게시 자료 확인" : "일부 시장 자료 없음"} ${date(checkedAt)} · 한국 시간 · 실시간 시세 제외</small></div>
 <div class="bar"><button id="simple" aria-pressed="${!state.expanded}">${state.expanded ? "간단히 보기" : "자세히 보기"}</button><button id="refresh">↻ 새로고침</button></div>`;
  document.body.classList.toggle("simple", !state.expanded);
}
