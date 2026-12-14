import math, time, logging
from storage import *
from scoring import corporate, fund


def rotate(rows, count):
    ordered = sorted(rows, key=lambda x: x["ticker"])
    if not ordered:
        return []
    i = (datetime.now(timezone.utc).date().toordinal() * count) % len(rows)
    return rows[:10] + (ordered + ordered)[i : i + count]


def refresh(m, rows):
    import yfinance as yf

    logging.getLogger("yfinance").setLevel(logging.CRITICAL)
    path = folder(m) / "facts.json"
    cache = read(path, {})
    errors = 0
    for r in rotate(rows, 20):
        t = r["ticker"]
        if errors >= 4:
            break
        if time.time() - cache.get(t, {}).get("ts", 0) < 604800:
            continue
        try:
            asset = yf.Ticker(r["symbol"])
            info = asset.info
            etf = r["kind"] == "ETF"
            keys = (fund if etf else corporate) + ["marketCap"]
            facts = {
                k: info[k]
                for k in keys
                if isinstance(info.get(k), (int, float)) and math.isfinite(info[k])
            }
            if etf:
                if info.get("navPrice"):
                    facts["premium"] = abs(r["price"] / info["navPrice"] - 1)
                if info.get("category"):
                    facts["category"] = info["category"]
                try:
                    holdings = asset.funds_data.top_holdings["Holding Percent"]
                    top = float(holdings.sum())
                    if len(holdings) == 10 and 0 < top <= 1:
                        facts["diversity"] = 1 - top
                except Exception:
                    pass
            else:
                if info.get("industry"):
                    facts["sector"] = info["industry"]
                try:
                    df = asset.income_stmt
                    for field, k in [
                        ("Operating Income", "operatingGrowth"),
                        ("Diluted EPS", "epsGrowth"),
                    ]:
                        a, b = df.loc[field].iloc[:2]
                        if b > 0 and math.isfinite(a / b):
                            facts[k] = float(a / b - 1)
                except Exception:
                    pass
            if not facts:
                raise ValueError()
            cache[t] = dict(facts, ts=int(time.time()))
        except Exception:
            errors += 1
        time.sleep(0.4)
    save(path, cache)
    for r in rows:
        facts = cache.get(r["ticker"], {})
        if facts:
            r["facts"] = facts
            if facts.get("sector"):
                r["sector"] = facts["sector"]
            r["cap"] = facts.get("marketCap")
