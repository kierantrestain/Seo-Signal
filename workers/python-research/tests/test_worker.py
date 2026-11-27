import unittest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from worker import compute_sample_size_per_arm, extract_main_content, score_citation_prominence


class TestPythonResearchWorker(unittest.TestCase):
    def test_extract_main_content_strips_boilerplate(self):
        html = """
        <html><body>
          <nav>Home About Contact</nav>
          <main><h1>CCTV Drain Survey</h1><p>Surveys cost £150 to £350 in the UK.</p></main>
          <script>alert('ignore me')</script>
          <footer>Copyright 2026</footer>
        </body></html>
        """
        res = extract_main_content(html)
        self.assertIn("CCTV Drain Survey", res["text"])
        self.assertNotIn("alert", res["text"])
        self.assertNotIn("Copyright", res["text"])
        self.assertGreaterEqual(res["word_count"], 8)

    def test_compute_sample_size_per_arm(self):
        plan = compute_sample_size_per_arm(0.20, 0.15)
        self.assertGreater(plan["required_queries_per_arm"], 100)
        self.assertEqual(plan["total_queries_both_arms"], plan["required_queries_per_arm"] * 2)

    def test_score_citation_prominence(self):
        ranked = score_citation_prominence(
            "cctv drain survey cost",
            [
                {"id": "weak", "domain": "other.example", "text": "Contact us today for home repairs."},
                {
                    "id": "strong",
                    "domain": "swdr.co.uk",
                    "text": "CCTV drain survey cost in the UK ranges from £150 to £350 with WRc report.",
                },
            ],
        )
        self.assertEqual(ranked[0]["id"], "strong")
        self.assertEqual(ranked[0]["data_origin"], "simulated")


if __name__ == "__main__":
    unittest.main()
