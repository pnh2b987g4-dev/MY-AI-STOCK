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
