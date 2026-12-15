import json, math, statistics as st
from pathlib import Path
from bisect import bisect_left, bisect_right
import numpy as np

CFG = json.loads(
    (Path(__file__).resolve().parents[1] / "config/scoring.json").read_text()
)


def clip(x):
    return math.floor(float(min(100, max(0, x))) * 10 + 0.5 + 1e-9) / 10


def total(s, w):
    if None in s:
        return None
    a, b, c, d = s
    return clip(sum(x * y for x, y in zip((a, b, c, 100 - d), w)) / 100)


def ema(p, n):
    v = p[0]
    for x in p[1:]:
        v += (x - v) * 2 / (n + 1)
    return v


def entry_analysis(row, bars, p, moving, rsi, volume_ratio, risk):
    """Price-location study based on observed OHLC, not an order or probability."""
    if len(bars) < 60 or any(row.get(k) for k in ("halted", "watch", "lever", "inverse")):
        return None
    if not all(np.isfinite(x[1:6]).all() and x[4] > 0 for x in bars[-60:]):
        return None
    latest = float(bars[-1][4])
    zones = {}
    for days in (20, 60, 120, 252):
        if len(bars) < days:
            continue
        recent = bars[-days:]
        low = min(float(x[3]) for x in recent)
        high = max(float(x[2]) for x in recent)
        zones[str(days)] = {
            "low": round(low, 5),
            "high": round(high, 5),
            "position": round(max(0, min(100, 100 * (latest - low) / (high - low))), 1)
            if high > low else None,
        }
    if not zones.get("60") or zones["60"]["position"] is None:
        return None
    # True range measures daily volatility without forecasting direction.
    ranges = [
        max(float(bars[i][2]) - float(bars[i][3]),
            abs(float(bars[i][2]) - float(bars[i - 1][4])),
            abs(float(bars[i][3]) - float(bars[i - 1][4])))
        for i in range(len(bars) - 14, len(bars))
    ]
    atr = float(st.mean(ranges))
    if not math.isfinite(atr) or atr <= 0:
        return None
    loc = zones["60"]
    pos = loc["position"]
    upside = max(0, loc["high"] - latest)
    downside = max(0, latest - loc["low"])
    rr = upside / downside if downside > 0 and upside > 0 else None
    # Compare prices and averages on the same unadjusted basis for timing.
    raw20 = st.mean(float(b[4]) for b in bars[-20:])
    raw50 = st.mean(float(b[4]) for b in bars[-50:])
    trend = latest >= raw20 and raw20 > raw50
    # The last 10 points represent known risk flags; news is deliberately unscored
    # because headline sentiment is not a verified numeric causal signal.
    factors = [
        25 if trend else 12.5 if latest >= raw20 else 0,
        20 if 20 <= pos <= 60 else 10 if pos < 80 else 0,
        15 if rsi is not None and 35 <= rsi <= 60 else
        7.5 if rsi is not None and 25 <= rsi < 70 else 0,
        15 if volume_ratio >= 1 and not row.get("thin") else
        7.5 if volume_ratio >= 0.5 and not row.get("thin") else 0,
        15 if rr is not None and rr >= 2 else 7.5 if rr is not None and rr >= 1 else 0,
        0 if risk >= 80 or row.get("thin") or row.get("penny") else 5 if risk >= 60 else 10,
    ]
    timing = clip(sum(factors))
    if pos >= 90:
        timing = min(timing, 45)
    if risk >= 80 or row.get("thin"):
        timing = min(timing, 35)
    levels = None
    if upside > 0 and downside > 0 and loc["low"] > 0:
        levels = {
            "buy1": round(max(loc["low"], latest - 0.5 * atr), 5),
            "buy2": round(max(loc["low"], latest - atr), 5),
            "target1": round(min(loc["high"], latest + atr), 5),
            "target2": round(loc["high"], 5),
            "stop": round(max(0, loc["low"] - 0.5 * atr), 5),
        }
    return {
        "position": zones,
        "atr14": round(atr, 5),
        "timing": timing,
        "timingFactors": factors,
        "levels": levels,
        "rewardRisk": round(rr, 2) if rr is not None else None,
        "confidence": "높음" if len(bars) >= 252 and risk < 60
                      else "보통" if len(bars) >= 120 else "낮음",
        "method": "60거래일 지지·저항과 ATR14을 활용한 가상 가격 관찰 구간",
        "newsScored": False,
        "trainingOnly": True,
    }


def analyze(row, bars, benchmark):
    day, o, h, l, last, v, _ = bars[-1]
    if len(bars) == 1:
        return dict(
            row,
            date=day,
            price=last,
            volume=v,
            value=round(v * last),
            previous_price=None,
            change=None,
            change_pct=None,
            signal="보류",
            score=None,
        )
    prev = bars[-2][4]
    r = dict(
        row,
        date=day,
        price=last,
        previous_price=prev,
        change=round(last - prev, 5),
        change_pct=round(100 * (last / prev - 1), 3),
        volume=v,
        value=round(v * last),
        score=None,
        signal="보류",
    )
    r["penny"] = last < (1000 if row["market"] == "KR" else 1)
    if len(bars) < 60:
        return r
    bars = bars[-253:]
    adjusted = all(x[6] for x in bars)
    p = np.array([x[6 if adjusted else 4] for x in bars], float)
    vol = np.array([x[5] for x in bars], float)
    ret = np.diff(p) / p[:-1]
    ma = {
        str(n): round(float(p[-n:].mean()), 4)
        for n in [5, 10, 20, 50, 120, 200]
        if n <= len(p)
    }
    returns = {
        str(n): round(float(100 * (p[-1] / p[-n - 1] - 1)), 3)
        for n in (1, 5, 20, 60, 120, 252)
        if len(p) > n
    }
    delta = np.diff(p[-15:])
    rsi = (
        round(float(100 * delta.clip(0).sum() / abs(delta).sum()), 1)
        if abs(delta).sum()
        else None
    )
    sd = float(np.std(p[-20:]))
    mdd = float(100 * min(p / np.maximum.accumulate(p) - 1))
    sigma = float(np.std(ret) * 1587.45)
    downside = float(np.sqrt(np.mean(ret.clip(max=0) ** 2)) * 1587.45)
    ratio = float(vol[-5:].mean() / vol[-20:].mean()) if vol[-20:].sum() else 0
    macd = ema(p, 12) - ema(p, 26)
    gap = ma["20"] - ma["50"]
    prior = p[-21:-1].mean() - p[-51:-1].mean()
    paired = [
        (ret[i - 1], benchmark[bars[i][0]] / benchmark[bars[i - 1][0]] - 1)
        for i in range(1, len(p))
        if bars[i][0] in benchmark and bars[i - 1][0] in benchmark
    ]
    beta = defense = None
    if len(paired) >= 40:
        a, b = np.array(paired).T
        if np.var(b) > 0:
            beta = round(float(np.cov(a, b, ddof=0)[0, 1] / np.var(b)), 2)
        if (b < 0).any():
            defense = clip(100 * np.mean(a[b < 0] >= b[b < 0]))
    excess = {}
    for n, x in returns.items():
        start = bars[-int(n) - 1][0]
        if start in benchmark and day in benchmark:
            excess[n] = round(x - 100 * (benchmark[day] / benchmark[start] - 1), 2)
    thin = bool(
        vol[-20:].mean() < 10000
        or np.mean(p[-20:] * vol[-20:])
        < (100000000 if row["market"] == "KR" else 100000)
    )
    surge = returns["5"] >= 25
    risk = clip(
        0.6 * sigma
        + 0.55 * abs(mdd)
        + 0.3 * downside
        + max(0, (beta or 0) - 1) * 8
        + max(0, max(abs(ret[-5:])) * 100 - 5)
        + 15 * thin
        + 15 * r["penny"]
        + 10 * surge
        + 20 * row["lever"]
        + 15 * row["inverse"]
        + max(0, (rsi or 0) - 70) * 0.5
    )
    stability = [
        100 * np.mean(vol > 0),
        100 * np.mean(p >= np.mean(p)),
        100 * np.mean([p[-i] >= p[-i - 20] for i in range(1, len(p) - 20, 20)]),
    ]
    if defense is not None:
        stability.append(defense)
    stable = clip(st.mean(stability))
    entry_row = dict(row, thin=thin, penny=r['penny'])
    timing = entry_analysis(entry_row, bars, p, ma, rsi, ratio, risk)
    signals = []
    for short, long, n, m in CFG["periods"].values():
        if (
            str(m) not in returns
            or str(long) not in ma
            or not vol[-20:].sum()
            or sigma == 0
        ):
            signals.append(None)
            continue
        a, b = ma[str(short)], ma[str(long)]
        hot = (
            max(0, (rsi or 0) - 70)
            + max(0, returns["5"] - 15)
            + 10 * (p[-1] > ma["20"] + 2 * sd)
        )
        rec = clip(
            20 * (p[-1] > a)
            + 20 * (a > b)
            + 15 * (macd > 0)
            + 15 * min(1, ratio)
            + 20 * np.mean(ret[-short:] > 0)
            + 10 * (returns[str(n)] > 0)
            - hot
        )
        perf = clip(
            50
            + returns[str(n)] * 0.7
            + returns[str(m)] * 0.5
            + excess.get(str(m), 0) * 0.4
            + 10 * returns[str(m)] / sigma
        )
        signals.append([rec, perf, stable, risk])
    return dict(
        r,
        adjusted=adjusted,
        ma=ma,
        sma20=ma["20"],
        sma50=ma["50"],
        returns=returns,
        return20_pct=returns["20"],
        volatility_pct=round(sigma, 2),
        downside=round(downside, 2),
        mdd=round(mdd, 2),
        beta=beta,
        defense=defense,
        excess=excess,
        rsi14=rsi,
        macd=round(float(macd), 3),
        volumeRatio=round(ratio, 2),
        band=[round(ma["20"] + k * sd, 3) for k in (-2, 2)],
        support=float(min(p[-20:])),
        resistance=float(max(p[-20:])),
        cross=(
            "골든크로스"
            if gap > 0 >= prior
            else "데드크로스" if gap < 0 <= prior else "교차 없음"
        ),
        thin=thin,
        surge=surge,
        raw=signals,
        timing=timing,
    )


corporate = [
    "revenueGrowth",
    "earningsGrowth",
    "operatingMargins",
    "returnOnEquity",
    "returnOnAssets",
    "freeCashflow",
    "debtToEquity",
    "currentRatio",
    "epsGrowth",
    "operatingGrowth",
    "dividendYield",
]
fund = ["totalAssets", "netExpenseRatio", "premium", "diversity", "trackingError"]


def normalize(rows):
    groups = {}
    for r in rows:
        etf = r["kind"] == "ETF"
        fields = fund if etf else corporate
        f = r.get("facts", {})
        r["coverage"] = round(
            100
            * (
                sum(f.get(k) != None for k in fields)
                + sum(bool(x) for x in r.get("raw", []))
            )
            / (len(fields) + 4)
        )
        r["level"] = (
            "완전"
            if r["coverage"] == 100
            else "부분" if any(f.get(k) != None for k in fields) else "기술"
        )
        if not any(r.get("raw", [])):
            r["level"] = "보류"
            continue
        key = (
            r["market"],
            r["kind"],
            (f.get("category") or "ETF") if etf else r.get("sector"),
        )
        groups.setdefault(key, []).append(r)
    for (_, kind, sector), group in groups.items():
        etf = kind == "ETF"
        fields = fund if etf else corporate
        samples = {
            k: sorted(r["facts"][k] for r in group if r.get("facts", {}).get(k) != None)
            for k in fields
        }
        for r in group:
            ranks = {}
            for k, values in samples.items():
                v = r.get("facts", {}).get(k)
                if not sector or v == None or len(values) < 3:
                    continue
                rank = (
                    50
                    * (bisect_left(values, v) + bisect_right(values, v))
                    / len(values)
                )
                ranks[k] = (
                    100 - rank
                    if k
                    in ["debtToEquity", "netExpenseRatio", "premium", "trackingError"]
                    else rank
                )
            r["ranks"] = {k: clip(v) for k, v in ranks.items()}
            if r["level"] == "완전" and len(ranks) < len(fields):
                r["level"] = "부분"
            r["scores"] = []
            for s, w in zip(r.pop("raw"), CFG["financeWeights"]):
                if not s:
                    r["scores"].append(None)
                    continue
                a, b, c, d = s
                for keys, target in [
                    (fields[1:3] if etf else fields[:5] + fields[8:10], "b"),
                    (fields if etf else fields[5:8] + fields[10:], "c"),
                ]:
                    vals = [ranks[k] for k in keys if k in ranks]
                    if vals:
                        if target == "b":
                            b = clip(b * (1 - w) + st.mean(vals) * w)
                        else:
                            c = clip(c * (1 - w) + st.mean(vals) * w)
                for k in (
                    ["trackingError", "premium"]
                    if etf
                    else ["debtToEquity", "earningsGrowth"]
                ):
                    if k in ranks:
                        d = clip(d + max(0, 50 - ranks[k]) * 0.15)
                r["scores"].append([a, b, c, d])
            if r["scores"][1]:
                r["score"] = total(r["scores"][1], CFG["profiles"]["균형형"])
                r["signal"] = (
                    "상승 추세"
                    if r["scores"][1][0] >= 70
                    else "주의" if r["scores"][1][0] < 45 else "중립"
                )
