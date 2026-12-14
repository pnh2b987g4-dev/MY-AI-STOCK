from email.utils import parsedate_to_datetime
from urllib.parse import urlencode, urlsplit
import re, time, xml.etree.ElementTree as ET
from collect import get
from storage import *
from fundamentals import rotate


PRIORITY = {"005930": "삼성전자", "003490": "대한항공", "000660": "SK하이닉스",
            "AAPL": "애플", "NVDA": "엔비디아", "TSLA": "테슬라"}


def news(r):
    kr = r["market"] == "KR"
    name = re.split(r" - | Inc\b| Corporation\b| Co\.|,| Common Stock", r["name"])[
        0
    ].strip()
    if len(name) < 2:
        name = r["name"]
    if r["ticker"] in PRIORITY:
        name = PRIORITY[r["ticker"]]
        kr = True
    lang = "ko" if kr else "en"
    country = "KR" if kr else "US"
    params = urlencode(
        dict(
            q='"' + name + '" ' + ("" if kr else "stock") + " when:7d",
            hl=lang,
            gl=country,
            ceid=country + ":" + lang,
        )
    )
    rss = ET.fromstring(get("https://news.google.com/rss/search?" + params).content)
    if rss.find("channel") is None:
        raise ValueError()
    out = []
    seen = set()
    for x in rss.findall(".//item"):
        title = x.findtext("title", "").rsplit(" - ", 1)[0]
        key = re.sub(r"\W", "", title.lower())
        url = x.findtext("link", "")
        at = parsedate_to_datetime(x.findtext("pubDate"))
        if (
            name.casefold() not in title.casefold()
            or (name == "대한항공" and re.search("배구|포토|스파이크|세트 승|V리그|블로킹", title))
            or key in seen
            or urlsplit(url).scheme not in ["http", "https"]
            or not 0 <= time.time() - at.timestamp() < 604800
        ):
            continue
        seen.add(key)
        pos = re.search(r"상승|호실적|급등|흑자|surge|rises|beats|gains", title, re.I)
        neg = re.search(
            r"하락|적자|급락|소송|falls|drops|loss|lawsuit|misses", title, re.I
        )
        factor = next(
            (
                label
                for pattern, label in [
                    ("실적|매출|earnings|revenue", "실적"),
                    ("소송|lawsuit", "소송"),
                    ("배당|dividend", "배당"),
                    ("금리|rates", "금리"),
                ]
                if re.search(pattern, title, re.I)
            ),
            "",
        )
        out.append(
            dict(
                title=title,
                url=url,
                at=at.isoformat(),
                source=x.findtext("source", ""),
                factor=factor,
                sentiment=(
                    "긍정" if pos and not neg else "부정" if neg and not pos else "중립"
                ),
            )
        )
    return sorted(out, key=lambda a: a["at"], reverse=True)[:5]


def update(m):
    path = folder(m) / "news.json"
    cache = read(path, {})
    rows = read(folder(m) / "latest.json", {}).get("results", [])
    if not rows:
        rows = [a for a in read(folder(m).parent / "latest.json", {}).get("results", [])
                if a["market"] == m]
    selected = [a for a in rows if a["ticker"] in PRIORITY]
    selected += [a for a in rows if a.get("scores") and eligible(a)][:10]
    selected += rotate(rows, 30)[10:]
    for r in {a["ticker"]: a for a in selected}.values():
        t = r["ticker"]
        try:
            cache[t] = dict(items=news(r), updated=now())
        except Exception:
            cache.setdefault(t, {})["failed"] = now()
        time.sleep(1)
    if rows:
        save(path, cache)


if __name__ == "__main__":
    for m in ("KR", "US"):
        update(m)

