import unittest
import numpy as np
from scoring import entry_analysis
from performance import evaluate

class Upgrade(unittest.TestCase):
    def test_timing(self):
        bars = [[str(i),100,110,90,100,100000,100] for i in range(252)]
        p = np.array([100.] * 252)
        t = entry_analysis({},bars,p,{"20":100,"50":100},50,1,20)
        self.assertEqual(t["position"]["60"]["position"],50)
        self.assertEqual(t["atr14"],20)
        self.assertEqual(set(t["position"]),{"20","60","120","252"})
        self.assertTrue(0 <= t["timing"] <= 100)
        self.assertIsNone(entry_analysis({"lever":True},bars,p,{},50,1,20))
        self.assertIsNone(entry_analysis({},bars[:20],p[:20],{},50,1,20))
    def test_outcomes(self):
        bars = [[str(i),100,120,90,110] for i in range(30)]
        r = {"results":{},"timing":{"levels":{"target1":115,"stop":95}}}
        evaluate(r,bars,{},[b[0] for b in bars])
        for n in (1,3,7,14,30):
            x=r["results"][str(n)]
            self.assertEqual(x["ret"],10)
            self.assertTrue(x["target_hit"])
            self.assertTrue(x["stop_hit"])
            self.assertLess(x["net_example"],x["ret"])
        old=dict(r["results"]["1"])
        evaluate(r,bars,{},[b[0] for b in bars])
        self.assertEqual(old,r["results"]["1"])
