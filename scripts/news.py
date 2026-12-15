from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import urlencode, urlsplit
import re, time, xml.etree.ElementTree as ET
from requests import HTTPError
from collect import get
from storage import *


PRIORITY = {"005930": "삼성전자", "003490": "대한항공", "000660": "SK하이닉스",
            "200710": "에이디테크놀로지",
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
        try:
            at = parsedate_to_datetime(x.findtext("pubDate", ""))
            if at.tzinfo is None:
                continue
            at = at.astimezone(timezone.utc)
        except (TypeError, ValueError, OverflowError):
            continue
        if (
            name.casefold() not in title.casefold()
            or (name == "대한항공" and re.search("배구|포토|스파이크|세트 승|V리그|블로킹", title))
            or key in seen
            or urlsplit(url).scheme != "https"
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


def select_rows(rows, cache, rotation_limit=30):
    """Keep key stocks current, then rotate the least recently attempted names."""
    fixed = [r for r in rows if r["ticker"] in PRIORITY]
    fixed += [r for r in rows if len(r.get("scores") or []) > 1 and r["scores"][1] and eligible(r)][:10]
    excluded = {r["ticker"] for r in fixed}

    def age_key(r):
        entry = cache.get(r["ticker"], {})
        values = (entry.get("updated", ""), entry.get("failed", ""))
        return max(x or "" for x in values), r["ticker"]

    candidates = sorted((r for r in rows if r["ticker"] not in excluded), key=age_key)
    return list({r["ticker"]: r for r in fixed + candidates[:rotation_limit]}.values())


def update(m):
    path = folder(m) / "news.json"
    cache = read(path, {})
    rows = read(folder(m) / "latest.json", {}).get("results", [])
    if not rows:
        rows = [a for a in read(folder(m).parent / "latest.json", {}).get("results", [])
                if a["market"] == m]
    selected = select_rows(rows, cache)
    attempted = 0
    success = 0
    blocked = False
    for attempted, r in enumerate(selected, start=1):
        t = r["ticker"]
        try:
            cache[t] = dict(items=news(r), updated=now())
            success += 1
        except HTTPError as exc:
            cache.setdefault(t, {})["failed"] = now()
            if exc.response is not None and exc.response.status_code in (403, 429):
                print(f"{m} news source returned HTTP {exc.response.status_code}; stopping", flush=True)
                blocked = True
                break
        except Exception:
            cache.setdefault(t, {})["failed"] = now()
        time.sleep(1)
    if rows:
        save(path, cache)
    print(f"{m} news: {success}/{attempted} tickers succeeded, {len(selected) - attempted} skipped", flush=True)
    return not blocked


if __name__ == "__main__":
    for m in ("KR", "US"):
        if not update(m):
            break

