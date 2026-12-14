import csv, io, re, zipfile, time, threading
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
import pandas as pd
import requests

local = threading.local()


def get(url):
    if not hasattr(local, "session"):
        local.session = requests.Session()
        local.session.headers["User-Agent"] = "Mozilla/5.0 MY-AI-STOCK/2"
    for attempt in range(3):
        try:
            r = local.session.get(url, timeout=12)
            if r.status_code in (404, 429, 403):
                return r.raise_for_status()
            r.raise_for_status()
            if r.content:
                return r
        except requests.HTTPError as e:
            if e.response.status_code < 500:
                raise
        except requests.RequestException:
            pass
        time.sleep(2**attempt)
    raise ValueError("응답 실패")


def item(m, t, name, exchange, etf, source, **kw):
    return dict(
        market=m,
        ticker=t,
        name=name,
        exchange=exchange,
        kind="ETF" if etf else "주식",
        source=source,
        lever=bool(re.search(r"레버리지|leverag|ultra|[2-4]x", name, re.I)),
        inverse=bool(re.search(r"인버스|inverse|bear|ultrashort|short\b", name, re.I)),
        **kw,
    )


def korea():
    rows = {}
    for board, suffix, width, halt in [
        ("KOSPI", "KS", 227, 60),
        ("KOSDAQ", "KQ", 221, 55),
    ]:
        try:
            z = zipfile.ZipFile(
                io.BytesIO(
                    get(
                        f"https://new.real.download.dws.co.kr/common/master/{board.lower()}_code.mst.zip"
                    ).content
                )
            )
            for line in z.read(z.namelist()[0]).splitlines():
                flag = line[-width:]
                t = line[:9].decode().strip()
                if flag[:2] not in (
                    b"ST",
                    b"EF",
                    b"RT",
                    b"DR",
                    b"IF",
                    b"MF",
                    b"PF",
                    b"FS",
                ) or not re.fullmatch("[A-Z0-9]{6}", t):
                    continue
                rows[t + "." + suffix] = item(
                    "KR",
                    t,
                    line[21:-width].decode("cp949").strip(),
                    board,
                    flag[:2] == b"EF",
                    "한국투자증권",
                    halted=flag[halt : halt + 1] == b"Y",
                    watch=flag[halt + 2 : halt + 3] == b"Y",
                )
        except Exception as e:
            print(board, type(e).__name__)
        try:
            url = (
                "https://kind.krx.co.kr/corpgeneral/corpList.do?method=download&searchType=13&marketType="
                + ("stockMkt" if suffix == "KS" else "kosdaqMkt")
            )
            for a in pd.read_html(
                io.StringIO(get(url).content.decode("cp949")),
                converters={"종목코드": str},
            )[0].to_dict("records"):
                t = str(a["종목코드"]).zfill(6)
                if not re.fullmatch("[0-9A-Z]{6}", t):
                    continue
                key = t + "." + suffix
                row = rows.setdefault(
                    key, item("KR", t, a["회사명"], board, False, "KRX KIND")
                )
                if pd.notna(a.get("업종")):
                    row["sector"] = a["업종"]
        except Exception as e:
            print("KIND", type(e).__name__)
    return rows


def usa():
    rows = {}
    for f in ("nasdaqtraded", "nasdaqlisted", "otherlisted"):
        if f == "nasdaqlisted" and len(rows) > 7000:
            break
        try:
            for a in csv.DictReader(
                get("https://www.nasdaqtrader.com/dynamic/SymDir/" + f + ".txt")
                .content.decode()
                .splitlines(),
                delimiter="|",
            ):
                if a.get("Test Issue") != "N":
                    continue
                t = (
                    (
                        a.get("NASDAQ Symbol")
                        or a.get("Symbol")
                        or a.get("ACT Symbol", "")
                    )
                    .strip()
                    .replace(".", "-")
                )
                if not re.fullmatch("[A-Za-z0-9-]+", t):
                    continue
                ex = a.get("Listing Exchange", a.get("Exchange", "Q"))
                rows[t] = item(
                    "US",
                    t,
                    a["Security Name"],
                    {
                        "Q": "NASDAQ",
                        "N": "NYSE",
                        "A": "AMEX",
                        "P": "NYSE Arca",
                        "Z": "Cboe",
                        "V": "IEX",
                    }.get(ex, ex),
                    a.get("ETF") == "Y",
                    "Nasdaq Trader",
                    watch=a.get("Financial Status", "").strip()
                    in ("D", "E", "H", "J", "K"),
                )
        except Exception as e:
            print(f, type(e).__name__)
    return rows


def chart(t, period="5y"):
    for host in ("query1", "query2"):
        try:
            obj = get(
                f"https://{host}.finance.yahoo.com/v8/finance/chart/{t}?range={period}&interval=1d"
            ).json()["chart"]["result"][0]
            q = obj["indicators"]["quote"][0]
            zone = ZoneInfo(obj["meta"]["exchangeTimezoneName"])
            adj = obj["indicators"].get("adjclose", [{}])[0].get("adjclose", [])
            bars = {}
            for i, ts in enumerate(obj["timestamp"]):
                day = datetime.fromtimestamp(ts, zone).date().isoformat()
                values = [q[k][i] for k in ("open", "high", "low", "close", "volume")]
                if (
                    None in values
                    or min(values[:4]) <= 0
                    or values[4] < 0
                    or values[1] < max(values[0], values[2], values[3])
                    or values[2] > min(values[0], values[3])
                ):
                    continue
                bars[day] = [
                    day,
                    *[round(x, 5) for x in values],
                    (
                        round(adj[i], 6)
                        if len(adj) > i and adj[i] and adj[i] > 0
                        else None
                    ),
                ]
            if bars:
                return sorted(bars.values())
        except requests.HTTPError as e:
            if e.response.status_code == 429:
                raise
        except Exception:
            pass
    raise ValueError("시세 누락")


def domestic_chart(t):
    code = t.split(".")[0]
    content = get(
        "https://fchart.stock.naver.com/sise.nhn?symbol="
        + code
        + "&timeframe=day&count=1260&requestType=0"
    ).content
    bars = {}
    for value in re.findall(rb'<item data="([0-9|]+)"', content):
        date, *quotes = value.decode().split("|")
        if len(quotes) != 5:
            continue
        o, h, l, c, v = map(int, quotes)
        if not 0 < l <= min(o, c) <= max(o, c) <= h:
            continue
        d = datetime.strptime(date, "%Y%m%d").date().isoformat()
        bars[d] = [d, o, h, l, c, v, None]
    return sorted(bars.values())
