import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from evaluate_gemini_live_suite import evaluate

def result(advantage="insufficient_data", confidence="low"):
    return {"ok": True, "response": {"advantage": advantage, "confidence": confidence}}

class SuiteEvaluationTests(unittest.TestCase):
    def test_accepts_stable_baseline_side_swap_and_sparse_case(self):
        summary = evaluate(
            result(), result(),
            result("insufficient_data", "low"),
            result("insufficient_data", "low"),
        )
        self.assertTrue(summary["ok"])

    def test_rejects_unstable_baseline_verdict(self):
        summary = evaluate(
            result("our_team", "medium"), result("enemy_team", "medium"),
            result("enemy_team", "medium"), result("insufficient_data", "low"),
        )
        self.assertIn("baseline_verdict_not_stable", summary["errors"])

    def test_rejects_wrong_side_swap(self):
        summary = evaluate(
            result("our_team", "medium"), result("our_team", "medium"),
            result("our_team", "medium"), result("insufficient_data", "low"),
        )
        self.assertIn("side_swap_verdict_not_consistent", summary["errors"])

    def test_rejects_nonconservative_sparse_case(self):
        summary = evaluate(
            result(), result(),
            result("insufficient_data", "low"),
            result("even", "medium"),
        )
        self.assertIn("sparse_case_not_conservative", summary["errors"])

if __name__ == "__main__":
    unittest.main()
