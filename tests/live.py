import os, shutil, tempfile
from pathlib import Path
from collect import korea, usa, chart
from scoring import analyze, normalize
from storage import save, folder, history, now
from news import news


def sample():
    for load, keys, m in [
        (korea, ["005930.KS", "069500.KS", "247540.KQ"], "KR"),
        (usa, ["AAPL", "MSFT", "SPY"], "US"),
    ]:
        rows = load()
        print(
            load.__name__,
            len(rows),
            sum(x["kind"] == "ETF" for x in rows.values()),
            flush=True,
        )
        assert len(rows) > (2500 if load == korea else 7900)
        results = []
        feed = {}
        for key in keys:
            assert key in rows
            bars = chart(key)
            print(key, len(bars), bars[-1][0], flush=True)
            assert len(bars) > 200
            r = analyze(rows[key], bars, {})
            results.append(r)
            save(history(m, r["ticker"]), bars)
            if key == keys[0]:
                try:
                    articles = news(r)
                    print("뉴스", key, len(articles))
                    feed[r["ticker"]] = dict(items=articles, updated=now())
                except Exception:
                    print("뉴스 실패", key)
        normalize(results)
        assert all(r.get("score") != None for r in results)
        save(
            folder(m) / "latest.json",
            dict(
                results=results, updated_at=now(), day=bars[-1][0], fresh=3, universe=3
            ),
        )
        save(folder(m) / "news.json", feed)
    save(folder("US") / "fx.json", chart("KRW=X")[-2:])


if __name__ == "__main__":
    root = Path.cwd()
    with tempfile.TemporaryDirectory() as tmp:
        os.chdir(tmp)
        try:
            for site in ["preview", "MY-AI-STOCK-main"]:
                dest = Path(site)
                dest.mkdir()
                for d in ["js", "css", "config"]:
                    shutil.copytree(root / d, dest / d)
                shutil.copy(root / "index.html", dest)
            (Path("MY-AI-STOCK-main") / "data").mkdir()
            shutil.copy(root / "data/latest.json", "MY-AI-STOCK-main/data")
            for path in ("us", "kr"):
                dst = Path("MY-AI-STOCK-main/data") / path
                dst.mkdir()
                for name in ("latest", "performance", "fx", "news"):
                    save(
                        dst / (name + ".json"),
                        [] if name in ("fx", "performance") else {},
                    )
                    if name == "performance":
                        save(Path("preview/data") / path / "performance.json", [])
            os.chdir("preview")
            sample()
            os.chdir(tmp)
            if os.getenv("BROWSER_TEST"):
                from ui import verify

                verify()
        finally:
            os.chdir(root)
