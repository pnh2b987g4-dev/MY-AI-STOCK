from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
import time


def verify():
    server = ThreadingHTTPServer(("127.0.0.1", 8423), SimpleHTTPRequestHandler)
    Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as pw:
        b = pw.chromium.launch(headless=True)
        p = b.new_page(viewport=dict(width=390, height=844))
        p.set_default_timeout(4500)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.on(
            "console",
            lambda e: print("console", e.text[:80]) if e.type == "error" else None,
        )

        def click(s):
            p.locator(s).first.click()

        def field(k):
            return p.locator('[data-key="' + k + '"]')

        def fill(k, v):
            field(k).fill(v)
            p.wait_for_timeout(300)

        def rows():
            return p.locator("tbody tr").count()

        for path in ("preview", "MY-AI-STOCK-main"):
            start = time.monotonic()
            p.goto("http://127.0.0.1:8423/" + path + "/")
            p.wait_for_selector("h1")
            print(path, "home", time.monotonic() - start)
            click('[data-page="2"]')
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
            print("width", p.evaluate("document.documentElement.scrollWidth"), rows())
            fill("q", "AAPL")
            assert rows() == 1
            if not field("minprice").is_visible():
                click("#filters summary")
            fill("minprice", "100000")
            assert not rows()
            fill("minprice", "")
            assert rows() == 1
            if path != "preview":
                continue
            assert len(p.locator("tbody tr").all()) == 1
            fill("minscore", "99")
            assert rows() == 0
            fill("minscore", "")
            click(".star")
            p.reload()
            p.wait_for_selector(".star")
            assert p.locator(".star").first.inner_text() == "★"
            click(".link")
            p.wait_for_selector("canvas")
            click("#type")
            click('[data-days="1260"]')
            p.wait_for_function(
                "!document.querySelector('#feed').textContent.includes('로딩')"
            )
            print("news", p.locator("#feed a").count())
            for i, v in [(0, "1000000"), (2, "10"), (3, "5")]:
                p.locator("#calc input").nth(i).fill(v)
            print(p.locator("#calc p").inner_text())
            click("#close")
            click("#reset")
            for k in (
                field("sort").locator("option").evaluate_all("a=>a.map(x=>x.value)")
            ):
                field("sort").select_option(k)
                for v in ["1", "0"]:
                    field("asc").select_option(v)
                    p.wait_for_timeout(30)
                    assert rows() == 3
            field("profile").select_option("공격형")
            field("period").select_option("3")
            click('[data-page="1"]')
            fill("q", "삼성")
            assert rows() == 1
            click("#theme")
            assert p.locator("body.dark").count()
            click('[data-page="3"]')
            assert rows() == 1
            click('[data-page="4"]')
            click('[data-page="5"]')
            p.set_viewport_size(dict(width=1440, height=900))
        assert not errors, errors
        b.close()
    server.shutdown()
