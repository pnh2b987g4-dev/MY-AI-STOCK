
import json
import os
from datetime import datetime, timezone

import pandas as pd
import yfinance as yf


def load_symbols():
    symbols = []
    seen = set()

    # 미국 주식: Nasdaq Trader
    try:
        url = "https://www.nasdaqtrader.com/dynamic/SymDir/nasdaqtraded.txt"
        df = pd.read_csv(url, sep="|")
        df = df[df["Test Issue"] == "N"]

        for _, row in df.iterrows():
            sym = str(row.get("NASDAQ Symbol", "")).strip()
            name = str(row.get("Security Name", "")).strip()

            if not sym or sym == "nan":
                continue

            if sym.endswith(("W", "U", "R")):
                continue

            ticker = sym.replace(".", "-")

            if ticker not in seen:
                symbols.append(("US", ticker, name))
                seen.add(ticker)

    except Exception as e:
        print("US universe unavailable:", repr(e))

    print("US symbols loaded:", len(symbols))
    return symbols



def score_history(hist):
    close = hist["Close"].dropna()

    if len(close) < 60:
        return None

    last = float(close.iloc[-1])
    previous = float(close.iloc[-2])

    # 현재 가격 및 전일 대비 변동
    change = last - previous
    change_pct = (change / previous * 100) if previous != 0 else 0

    sma20 = float(close.tail(20).mean())
    sma50 = float(close.tail(50).mean())

    ret20 = float(close.iloc[-1] / close.iloc[-21] - 1)

    volatility = float(
        close.pct_change().tail(20).std() * (252 ** 0.5)
    )

    # RSI 14
    delta = close.diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)

    avg_gain = gain.rolling(14).mean().iloc[-1]
    avg_loss = loss.rolling(14).mean().iloc[-1]

    if pd.isna(avg_gain) or pd.isna(avg_loss):
        rsi = None
    elif avg_loss == 0:
        rsi = 100.0
    else:
        rs = avg_gain / avg_loss
        rsi = round(100 - (100 / (1 + rs)), 1)

    score = 50
    score += 15 if last > sma20 else -10
    score += 15 if sma20 > sma50 else -10
    score += max(-10, min(10, ret20 * 100))
    score -= min(15, volatility * 15)

    score = max(0, min(100, round(score, 1)))

    signal = (
        "상승 추세" if score >= 70
        else ("중립" if score >= 45 else "주의")
    )

    return {
        "score": score,
        "signal": signal,
        "price": round(last, 2),
        "previous_price": round(previous, 2),
        "change": round(change, 2),
        "change_pct": round(change_pct, 2),
        "sma20": round(sma20, 2),
        "sma50": round(sma50, 2),
        "return20_pct": round(ret20 * 100, 2),
        "volatility_pct": round(volatility * 100, 2),
        "rsi14": rsi
    }




def main():
    universe = load_symbols()
    results = []

    for start in range(0, len(universe), 40):
        batch = universe[start:start + 40]
        tickers = [x[1] for x in batch]

        try:
            data = yf.download(
                tickers,
                period="6mo",
                interval="1d",
                group_by="ticker",
                auto_adjust=True,
                progress=False,
                threads=True
            )

            
            for market, ticker, name in batch:
                try:
                    hist = data[ticker] if len(tickers) > 1 else data
                    scored = score_history(hist)

                    if scored:
                        results.append({
                            "market": "US",
                            "ticker": ticker,
                            "name": name,
                            **scored
                        })

                except Exception as e:
                    print(f"Skipping {ticker}: {e}")

        except Exception as e:
            print("Download batch failed:", repr(e))


    results.sort(key=lambda x: x["score"], reverse=True)

    out = {
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "count": len(results),
        "kr_count": 0,
        "us_count": len(results),
        "results": results
    }

    os.makedirs("data", exist_ok=True)

    with open("data/latest.json", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)

    print(f"Saved {len(results)} US symbols")


if __name__ == "__main__":
    main()
