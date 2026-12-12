import json, os
from datetime import datetime, timezone
import pandas as pd
import yfinance as yf

def load_symbols():
    symbols=[]
    # KRX listing data through pykrx
    try:
        from pykrx import stock
        today=datetime.now().strftime("%Y%m%d")
        for market in ("KOSPI","KOSDAQ","KONEX"):
            for code in stock.get_market_ticker_list(today, market=market):
                name=stock.get_market_ticker_name(code)
                symbols.append(("KR",code+".KS",name))
    except Exception as e:
        print("KR universe unavailable:",e)
    # Nasdaq Trader directory: useful US universe seed, not a complete guarantee.
    try:
        url="https://www nasdaqtrader.com/dynamic/SymDir/nasdaqtraded.txt".replace(" ","")
        df=pd.read_csv(url,sep="|")
        df=df[df["Test Issue"]=="N"]
        for _,r in df.iterrows():
            sym=str(r.get("NASDAQ Symbol","")).strip()
            name=str(r.get("Security Name","")).strip()
            if sym and sym!="nan" and not sym.endswith(("W","U","R")):
                symbols.append(("US",sym,name))
    except Exception as e:
        print("US universe unavailable:",e)
    return symbols

def score_history(hist):
    close=hist["Close"].dropna()
    if len(close)<60: return None
    last=float(close.iloc[-1]); sma20=float(close.tail(20).mean()); sma50=float(close.tail(50).mean())
    ret20=float(close.iloc[-1]/close.iloc[-21]-1)
    vol=float(close.pct_change().tail(20).std()*(252**0.5))
    score=50
    score += 15 if last>sma20 else -10
    score += 15 if sma20>sma50 else -10
    score += max(-10,min(10,ret20*100))
    score -= min(15,vol*15)
    score=max(0,min(100,round(score,1)))
    signal="상승 추세" if score>=70 else ("중립" if score>=45 else "주의")
    return score,signal

def main():
    universe=load_symbols()
    results=[]
    # Limit each batch to reduce provider throttling; this is a free-data prototype.
    for start in range(0,len(universe),40):
        batch=universe[start:start+40]
        tickers=[x[1] for x in batch]
        try:
            data=yf.download(tickers,period="6mo",interval="1d",group_by="ticker",
                             auto_adjust=True,progress=False,threads=True)
            for market,ticker,name in batch:
                try:
                    hist=data[ticker] if len(tickers)>1 else data
                    scored=score_history(hist)
                    if scored:
                        score,signal=scored
                        results.append({"market":market,"ticker":ticker,"name":name,
                                        "score":score,"signal":signal})
                except Exception: pass
        except Exception as e: print("Download batch failed:",e)
    results.sort(key=lambda x:x["score"],reverse=True)
    kr=sum(1 for x in results if x["market"]=="KR")
    us=sum(1 for x in results if x["market"]=="US")
    out={"updated_at":datetime.now(timezone.utc).isoformat(),"count":len(results),
         "kr_count":kr,"us_count":us,"results":results}
    os.makedirs("data",exist_ok=True)
    with open("data/latest.json","w",encoding="utf-8") as f: json.dump(out,f,ensure_ascii=False,indent=2)
    print(f"Saved {len(results)} symbols (KR={kr}, US={us})")

if __name__=="__main__": main()
