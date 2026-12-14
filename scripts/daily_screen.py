import sys, time, threading, tempfile
from concurrent.futures import ThreadPoolExecutor
from collections import Counter
import exchange_calendars as xc
from collect import korea, usa, chart, domestic_chart
from storage import *
from scoring import analyze, normalize
from performance import record
from fundamentals import refresh

INDEX = {
    "KR": {"KOSPI": "^KS11", "KOSDAQ": "^KQ11"},
    "US": {"S&P 500": "^GSPC", "NASDAQ": "^IXIC", "다우존스": "^DJI"},
}


def valid(m, count, old, size):
    return count >= max(2000 if m == "KR" else 6500, old * 0.92, size * 0.55)


def run(m):
    started = now()
    root = folder(m)
    cal = xc.get_calendar("XKRX" if m == "KR" else "XNYS")
    day = str(cal.previous_close(started).date())
    old = read(root / "latest.json", {})
    legacy = read("data/latest.json", {})
    before = old.get("results") or [
        r for r in legacy.get("results", []) if r["market"] == m
    ]
    if old.get("day") == day and not os.getenv("FORCE"):
        print(m, "최근 확정 거래일 분석 완료", day)
        return
    symbols = (korea if m == "KR" else usa)()
    if not valid(m, len(symbols), len(before), len(symbols)):
        raise ValueError("목록 급감")
    if m == "KR" and sum(x["kind"] == "ETF" for x in symbols.values()) < 500:
        raise ValueError("ETF 목록 누락")
    indices = read(root / "bench.json", {})
    for name, t in INDEX[m].items():
        try:
            b = [x for x in chart(t) if x[0] <= day]
            if len(b) > 60:
                indices[name] = b
        except Exception:
            print("지수 유지", name)
    bench = {k: {x[0]: x[4] for x in b} for k, b in indices.items()}
    if m == "US":
        try:
            save(root / "fx.json", chart("KRW=X")[-2:])
        except Exception:
            print("환율 유지")
    prior = {r["ticker"]: r for r in before}
    deadline = time.monotonic() + 2100

    limited = threading.Event()
    domestic_limited = threading.Event()
    print(m, day, "목록", len(symbols), flush=True)

    def collect(t):
        if time.monotonic() > deadline:
            return
        a = symbols[t]
        code = a["ticker"]
        try:
            cached = read(history(m, code), [])
            a["priceSource"] = prior.get(code, {}).get("priceSource", "야후 파이낸스")
            if cached and cached[-1][0] == day:
                bars = cached
            else:
                if limited.is_set() and m != "KR":
                    return "호출 제한"
                if a["priceSource"] != "야후 파이낸스":
                    cached = []
                try:
                    if limited.is_set():
                        raise ValueError()
                    recent = chart(t, "1mo" if cached else "5y")
                    a["priceSource"] = "야후 파이낸스"
                    if m == "KR" and recent[-1][0] < day and not a.get("halted"):
                        raise ValueError()
                except Exception as exc:
                    if getattr(getattr(exc, "response", None), "status_code", 0) == 429:
                        limited.set()
                    if m != "KR" or domestic_limited.is_set():
                        raise
                    try:
                        recent = domestic_chart(t)
                    except Exception as fallback:
                        if (
                            getattr(
                                getattr(fallback, "response", None), "status_code", 0
                            )
                            == 429
                        ):
                            domestic_limited.set()
                        raise
                    a["priceSource"] = "네이버 금융"
                    cached = []
                if cached:
                    overlaps = {x[0]: x for x in recent}
                    last = cached[-1]
                    if last[0] not in overlaps or overlaps[last[0]][4:] != last[4:]:
                        recent = chart(t)
                    else:
                        recent = [x for x in cached if x[0] < recent[0][0]] + recent
                bars = [x for x in recent if x[0] <= day][-1265:]
            if (
                m == "KR"
                and not cached
                and len(bars) < 60
                and a["priceSource"] == "야후 파이낸스"
                and not domestic_limited.is_set()
            ):
                try:
                    alternative = [b for b in domestic_chart(t) if b[0] <= day]
                    if len(alternative) > len(bars) and (
                        not bars or alternative[-1][0] >= bars[-1][0]
                    ):
                        bars = alternative
                        a["priceSource"] = "네이버 금융"
                except Exception as err:
                    if getattr(getattr(err, "response", None), "status_code", 0) == 429:
                        domestic_limited.set()
            if not bars or bars[-1][0] < prior.get(code, {}).get("date", ""):
                return
            if bars[-1][0] != day:
                a["stale"] = True
            index = (
                a["exchange"]
                if a["exchange"] in bench
                else ("KOSPI" if m == "KR" else "S&P 500")
            )
            r = analyze(dict(a, symbol=t, index=index), bars, bench.get(index, {}))
            json.dumps(r, allow_nan=False)
            save(Path(stage) / (code + ".json.gz"), bars)
            return r
        except Exception as e:
            return type(e).__name__

    with tempfile.TemporaryDirectory(dir="data") as stage:
        rows = []
        failures = Counter()
        with ThreadPoolExecutor(max_workers=8) as pool:
            for i, result in enumerate(pool.map(collect, symbols), 1):
                if i % 500 == 0:
                    print("진행", i, "성공", len(rows), "실패", failures, flush=True)
                if isinstance(result, dict):
                    rows.append(result)
                else:
                    failures[result] += 1
        print(m, "목록", len(symbols), "시세", len(rows), "실패", failures)
        fresh = sum(not r.get("stale") for r in rows)
        if not valid(m, fresh, len(before), len(symbols)):
            raise ValueError("시세 급감")
        rows.sort(
            key=lambda r: prior.get(r["ticker"], {}).get("score") or 0, reverse=True
        )
        if not any(r.get("date") == day for r in rows):
            raise ValueError("거래일 누락")
        refresh(m, rows)
        normalize([r for r in rows if not r.get("stale")])
        for r in rows:
            if r.get("stale"):
                r.pop("raw", None)
                r.update(level="보류", score=None, signal="보류")
        current = {r["ticker"] for r in rows}
        listed = {a["ticker"] for a in symbols.values()}
        for r in rows:
            prev = prior.get(r["ticker"], {})
            if prev.get("scores") and prev.get("score") != None and r["score"] != None:
                r["delta"] = (
                    round(r["score"] - prev["score"], 1)
                    if prev.get("date") != day
                    else prev.get("delta")
                )
        rows.extend(
            dict(r, stale=True) for t, r in prior.items() if t in listed - current
        )
        rows.sort(key=lambda r: r.get("score") or 0, reverse=True)
        at = now()
        snapshot = dict(
            day=day,
            started=started,
            scheduled=os.getenv("SCHEDULE"),
            updated_at=at,
            universe=len(symbols),
            fresh=fresh,
            results=rows,
            indices={k: b[-2:] for k, b in indices.items()},
        )
        json.dumps(snapshot, allow_nan=False)
        (root / "history").mkdir(parents=True, exist_ok=True)
        for p in Path(stage).iterdir():
            os.replace(p, root / "history" / p.name)
        save(root / "bench.json", indices)
        record(m, rows, at)
        save(root / "latest.json", snapshot)
        merge()


def merge():
    data = read("data/latest.json", {})
    rows = []
    dates = {}
    for m in INDEX:
        a = read(folder(m) / "latest.json", {})
        rows.extend(
            a.get("results") or [r for r in data.get("results", []) if r["market"] == m]
        )
        dates[m] = a.get(
            "updated_at",
            data.get("updated_by_market", {}).get(m, data.get("updated_at")),
        )
    rows.sort(key=lambda x: x.get("score") or 0, reverse=True)
    kr = sum(x["market"] == "KR" for x in rows)
    keys = "market ticker name exchange price previous_price change change_pct score signal sma20 sma50 return20_pct volatility_pct rsi14".split()
    save(
        "data/latest.json",
        dict(
            updated_at=max(filter(bool, dates.values())),
            updated_by_market=dates,
            count=len(rows),
            kr_count=kr,
            us_count=len(rows) - kr,
            results=[{k: x.get(k) for k in keys} for x in rows],
        ),
    )


if __name__ == "__main__":
    errors = []
    for m in sys.argv[1:] or INDEX:
        try:
            run(m)
        except Exception as e:
            print(m, type(e).__name__, "기존 데이터 유지")
            errors.append(m)
    if errors:
        sys.exit(1)
