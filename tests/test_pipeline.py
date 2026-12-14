import unittest
from daily_screen import valid
from performance import evaluate
from scoring import analyze, normalize
from collect import item


class Pipeline(unittest.TestCase):
    def test_guard(self):
        self.assertFalse(valid("US", 7000, 7891, 13000))
        self.assertFalse(valid("KR", 0, 0, 0))
        self.assertTrue(valid("KR", 3500, 3600, 3900))

    def test_returns(self):
        r = {"results": {}}
        bars = [["a", 10, 12, 8, 11], ["b", 1, 1, 1, 1]]
        evaluate(r, bars, {}, ["a", "b"])
        self.assertEqual(r["results"]["1"]["ret"], 10)
        self.assertNotIn("5", r["results"])
        r = {"results": {}}
        evaluate(r, bars, {}, ["missing", "a"])
        self.assertNotIn("entry", r)

    def test_missing(self):
        r = item("US", "TEST", "test", "NYSE", True, "test")
        bars = [[str(i), i, i, i, i, 1000, i] for i in range(1, 90)]
        a = analyze(r, bars, {})
        a["facts"] = {"returnOnEquity": 1}
        normalize([a])
        self.assertEqual(a["level"], "기술")
        self.assertIsNone(a["scores"][3])
        self.assertIsNone(analyze(r, bars[:3], {})["score"])


class Safety(unittest.TestCase):
    def test_migration(self):
        from storage import save, read
        from daily_screen import merge
        import tempfile, os
        from contextlib import chdir

        with tempfile.TemporaryDirectory() as tmp, chdir(tmp):
            save(
                "data/latest.json",
                {
                    "updated_at": "2026-01-01",
                    "results": [{"market": "US", "ticker": "AAPL", "score": 42}],
                },
            )
            save("data/us/latest.json", {})
            save(
                "data/kr/latest.json",
                {
                    "updated_at": "2026-01-02",
                    "results": [{"market": "KR", "ticker": "005930", "score": 60}],
                },
            )
            merge()
            a = read("data/latest.json")
            self.assertEqual([x["ticker"] for x in a["results"]], ["005930", "AAPL"])
            self.assertEqual(a["updated_by_market"]["US"], "2026-01-01")

    def test_guard_risk(self):
        from storage import eligible

        r = {"score": 90, "scores": [None, [90, 90, 90, 80]]}
        self.assertFalse(eligible(r))
        r["scores"][1][-1] = 79.9
        self.assertTrue(eligible(r))
        self.assertFalse(eligible(dict(r, stale=True)))

    def test_calendar(self):
        import exchange_calendars as xc

        c = xc.get_calendar("XNYS")
        self.assertEqual(c.next_open("2026-07-03 00:00+00:00").hour, 13)
        self.assertEqual(c.next_open("2026-12-25 00:00+00:00").hour, 14)
        self.assertEqual(c.next_open("2026-12-25 00:00+00:00").day, 28)


class Listing(unittest.TestCase):
    def test_first_day(self):
        a = analyze(
            item("KR", "123456", "검증", "KOSPI", False, "검증"),
            [["2026-12-14", 10, 12, 9, 11, 50, None]],
            {},
        )
        normalize([a])
        self.assertIsNone(a["change"])
        self.assertIsNone(a["score"])
        self.assertEqual(a["level"], "보류")
