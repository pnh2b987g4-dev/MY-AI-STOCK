import io
import json
import os
from datetime import datetime, timezone

import pandas as pd
import requests
import yfinance as yf


def load_us_symbols(seen):
    symbols = []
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
            key = ("US", ticker)

            if key not in seen:
                symbols.append(("US", ticker, name, "NASDAQ/NYSE"))
                seen.add(key)

    except Exception as e:
        print("US universe unavailable:", repr(e))

    print("US symbols loaded:", len(symbols))
    return symbols


def load_kr_symbols(seen):
    symbols = []
    headers = {"User-Agent": "Mozilla/5.0"}

    # KRX 상장법인 목록(CSV 다운로드 엔드포인트)
    url = "https://kind.krx.co.kr/corpgeneral/corpList.do?method=download&searchType=13"

    try:
        resp = requests.get(url, headers=headers, timeout=30)
        resp.raise_for_status()

        tables = pd.read_html(io.BytesIO(resp.content), header=0)
        if not tables:
            raise ValueError("KRX 상장 목록 테이블을 찾을 수 없습니다.")

        df = tables[0]

        for _, row in df.iterrows():
            raw_code = str(row.get("종목코드", "")).strip()
            name = str(row.get("회사명", "")).strip()
            market_type = str(row.get("시장구분", "")).strip()

            if not raw_code or raw_code == "nan" or not name or name == "nan":
                continue

            code = raw_code.zfill(6)
            if not code.isdigit():
                continue

            if "유가" in market_type or "코스피" in market_type or "KOSPI" in market_type.upper():
                exchange = "KOSPI"
                yf_ticker = f"{code}.KS"
            elif "코스닥" in market_type or "KOSDAQ" in market_type.upper():
                exchange = "KOSDAQ"
                yf_ticker = f"{code}.KQ"
            else:
                continue

            key = ("KR", yf_ticker)
            if key not in seen:
                # 프런트엔드 검색·표시 편의를 위해 display_ticker로 6자리 코드 활용 가능
                symbols.append(("KR", yf_ticker, name, exchange, code))
                seen.add(key)

    except Exception as e:
        print("KR universe unavailable:", repr(e))

    print("KR symbols loaded:", len(symbols))
    return symbols


def score_history(hist, market="US"):
    if hist is None or hist.empty or "Close" not in hist:
        return None

    close = hist["Close"].dropna()
    if len(close) < 60:
        return None

    last = float(close.iloc[-1])
    previous = float(close.iloc[-2])

    change = last - previous
    change_pct = (change / previous * 100) if previous != 0 else 0.0

    sma20 = float(close.tail(20).mean())
    sma50 = float(close.tail(50).mean())

    ret20 = float(close.iloc[-1] / close.iloc[-21] - 1)
    volatility = float(close.pct_change().tail(20).std() * (252 ** 0.5))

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

    score = 50.0
    score += 15 if last > sma20 else -10
    score += 15 if sma20 > sma50 else -10
    score += max(-10.0, min(10.0, ret20 * 100))
    score -= min(15.0, volatility * 15)

    score = max(0.0, min(100.0, round(score, 1)))

    signal = (
        "상승 추세" if score >= 70
        else ("중립" if score >= 45 else "주의")
    )

    if market == "KR":
        return {
            "score": score,
            "signal": signal,
            "price": int(round(last)),
            "previous_price": int(round(previous)),
            "change": int(round(change)),
            "change_pct": round(change_pct, 2),
            "sma20": round(sma20, 1),
            "sma50": round(sma50, 1),
            "return20_pct": round(ret20 * 100, 2),
            "volatility_pct": round(volatility * 100, 2),
            "rsi14": rsi
        }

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


def extract_symbol_hist(data, ticker, single_ticker):
    if single_ticker:
        return data
