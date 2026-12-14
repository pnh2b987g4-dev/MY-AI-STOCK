from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright
import sys

url = "http://127.0.0.1:8430/"
if "--published" in sys.argv:
    url = "https://pnh2b987g4-dev.github.io/MY-AI-STOCK/"
else:
    server = ThreadingHTTPServer(("127.0.0.1", 8430), SimpleHTTPRequestHandler)
    Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 390, "height": 844})
    errors = []
    requests = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on(
        "request",
        lambda r: requests.append(r.url) if "data/kr/latest.json?" in r.url else None,
    )
    page.goto(url)
    page.wait_for_selector(".pick .link")
    print(page.locator(".pick .link").all_text_contents())
    assert page.locator(".pick").count() == 4
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    page.click('nav [data-page="6"]')
    page.click('[data-basket="2"]')
    page.wait_for_selector(".pick .link")
    page.click(".pick .link")
    page.wait_for_selector("canvas")
    page.click("#close")
    page.click("#refresh")
    page.wait_for_selector('[data-basket="2"].on')
    page.reload()
    page.wait_for_selector('[data-basket="2"].on')
    print("새로고침 확인", requests)
    assert len(set(requests)) == 3
    page.click('nav [data-page="1"]')
    assert not page.locator("tbody td:nth-child(5)").first.is_visible()
    page.click("#simple")
    assert page.locator("tbody td:nth-child(5)").first.is_visible()
    page.set_viewport_size({"width": 1440, "height": 900})
    page.click('nav [data-page="6"]')
    for i in range(4):
        page.click(f'[data-basket="{i}"]')
        print(page.locator(".pick .link").all_text_contents())
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert not errors, errors
    browser.close()
