from collect import korea, usa, chart
for load, keys in [(korea,['005930.KS','069500.KS','247540.KQ']),(usa,['AAPL','MSFT','SPY'])]:
    rows=load()
    print(load.__name__,len(rows),sum(x['kind']=='ETF' for x in rows.values()),flush=True)
    assert len(rows)>(2500 if load==korea else 7900)
    for key in keys:
        assert key in rows
        bars=chart(key)
        print(key,len(bars),bars[-1][0],flush=True)
        assert len(bars)>200
