import io
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch

import news
from requests import HTTPError, Response


class NewsSummary(unittest.TestCase):
    def test_attempts_and_skips(self):
        for codes, summary, completed in [
            ([], "0/0 tickers succeeded, 0 skipped", True),
            ([200, 200], "2/2 tickers succeeded, 0 skipped", True),
            ([403, 200], "0/1 tickers succeeded, 1 skipped", False),
            ([200, 429, 200], "1/2 tickers succeeded, 1 skipped", False),
            ([500, 200], "1/2 tickers succeeded, 0 skipped", True),
        ]:
            with self.subTest(codes=codes):
                rows = [{"ticker": str(i)} for i in range(len(codes))]
                outcomes = []
                for code in codes:
                    response = Response()
                    response.status_code = code
                    outcomes.append([] if code == 200 else HTTPError(response=response))
                with (
                    patch.object(news, "read", side_effect=[{}, {"results": rows}, {}]),
                    patch.object(news, "save"),
                    patch.object(news.time, "sleep"),
                    patch.object(news, "news", side_effect=outcomes) as fetch,
                    redirect_stdout(io.StringIO()) as output,
                ):
                    self.assertEqual(news.update("KR"), completed)
                self.assertIn(summary, output.getvalue())
                self.assertEqual(fetch.call_count, len(codes) if completed else len(codes) - 1)
