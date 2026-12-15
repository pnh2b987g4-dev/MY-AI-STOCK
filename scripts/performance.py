from datetime import datetime
import exchange_calendars as xc
from storage import *
from scoring import CFG


def record(m, rows, at):
    path = folder(m) / "performance.json"
    records = read(path, [])
    fresh = [r["date"] for r in rows if not r.get("stale") and r.get("date")]
    if not fresh:
        return
    day = max(fresh)
    if any(r["date"] == day for r in records):
        return
    for level in ("완전", "부분", "기술"):
        picks = [
            r for r in rows if eligible(r) and r["level"] == level and r["date"] == day
            and (r.get("timing") or {}).get("timing", 0) >= 70
            and ((r.get("timing") or {}).get("rewardRisk") or 0) >= 1.5
            and not any(r.get(k) for k in ("lever", "inverse", "thin", "penny"))
        ][:10]
        for i, r in enumerate(picks):
            records.append(
                dict(
                    date=day,
                    time=at,
                    market=m,
                    level=level,
                    name=r["name"],
                    ticker=r["ticker"],
                    price=r["price"],
                    source=r.get("priceSource"),
                    score=r["score"],
                    scores=r["scores"][1],
                    profile="균형형",
                    period="단기",
                    rank=i + 1,
                    version=CFG["version"],
                    timing=r.get("timing"),
                    results={},
                )
            )
    save(path, records)


def evaluate(r, bars, indices, days):
    by = {b[0]: b for b in bars}
    if not days or days[0] not in by:
        return
    entry = by[days[0]][1]
    r.update(entry=entry, start=days[0])
    for n in [1, 3, 5, 7, 10, 14, 20, 30, 60]:
        if (
            str(n) in r["results"]
            or len(days) < n
            or not all(d in by for d in days[:n])
        ):
            continue
        end = days[n - 1]
        prices = [entry] + [by[d][4] for d in days[:n]]
        ret = (prices[-1] / entry - 1) * 100
        excess = {
            k: round(ret - (a[end][4] / a[days[0]][1] - 1) * 100, 3)
            for k, a in indices.items()
            if days[0] in a and end in a
        }
        r["results"][str(n)] = dict(
            ret=round(ret, 3),
            mdd=round(
                100 * min(p / max(prices[: i + 1]) - 1 for i, p in enumerate(prices)), 3
            ),
            excess=excess,
            net_example=round(100 * ((prices[-1] * 0.999) / (entry * 1.001) - 1), 3),
            cost_assumption="0.1% each side, illustrative, excludes taxes and FX",
            target_hit=(any(by[d][2] >= r["timing"]["levels"]["target1"] for d in days[:n])
                        if (r.get("timing") or {}).get("levels") else None),
            stop_hit=(any(by[d][3] <= r["timing"]["levels"]["stop"] for d in days[:n])
                      if (r.get("timing") or {}).get("levels") else None),
        )


def update(m):
    path = folder(m) / "performance.json"
    records = read(path, [])
    if not records:
        return
    cal = xc.get_calendar("XKRX" if m == "KR" else "XNYS")
    indices = {
        k: {b[0]: b for b in a} for k, a in read(folder(m) / "bench.json", {}).items()
    }
    sources = {
        r["ticker"]: r.get("priceSource")
        for r in read(folder(m) / "latest.json", {}).get("results", [])
    }
    for r in records:
        if r.get("source") != sources.get(r["ticker"]):
            continue
        if all(str(n) in r["results"] for n in (1, 3, 5, 7, 10, 14, 20, 30, 60)):
            continue
        start = cal.next_open(r["time"]).date()
        end = cal.previous_close(now()).date()
        if end < start:
            continue
        days = [str(x.date()) for x in cal.sessions_in_range(start, end)[:60]]
        evaluate(r, read(history(m, r["ticker"]), []), indices, days)
    save(path, records)


if __name__ == "__main__":
    for m in ["KR", "US"]:
        update(m)
