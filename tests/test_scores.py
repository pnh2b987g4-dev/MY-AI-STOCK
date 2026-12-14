import unittest
from scoring import CFG, total


class Scores(unittest.TestCase):
    def test_weights(self):
        for w in CFG["profiles"].values():
            self.assertEqual(sum(w), 100)
            self.assertEqual(total([100, 100, 100, 0], w), 100)
            self.assertEqual(total([0, 0, 0, 100], w), 0)
            self.assertEqual(total([0, 0, 0, 0], w), w[-1])
            self.assertIsNone(total([0, None, 20, 0], w))
