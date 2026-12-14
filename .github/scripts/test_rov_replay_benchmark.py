import ast
import json
import re
import unittest
from pathlib import Path


SOURCE = Path(__file__).with_name("rov_replay_benchmark.py")
TREE = ast.parse(SOURCE.read_text(encoding="utf-8"))
FUNCTIONS = {
    "parse_time",
    "fmt_time",
    "confidence_score",
    "normalize_local_timestamp",
    "merge_events",
    "controlled_identity_aliases",
    "canonical_hero_name",
    "normalize_controlled_aliases",
    "validate_checkpoint_sequence",
    "targeted_recheck_prompt",
    "is_hero_victim",
    "collapse_same_time_checkpoints",
    "reconcile_event_ledger",
    "final_scoreboard_prompt",
    "has_confirmed_post_match_checkpoint",
    "checkpoint_conflict_prompt",
    "write_budget_state",
    "reserve_gemini_request",
    "is_gemini_quota_error",
}
CLASSES = {"GeminiStop", "GeminiBudgetExceeded", "GeminiQuotaExhausted"}
NODES = [
    node for node in TREE.body
    if (isinstance(node, ast.FunctionDef) and node.name in FUNCTIONS)
    or (isinstance(node, ast.ClassDef) and node.name in CLASSES)
]
from datetime import datetime
from zoneinfo import ZoneInfo
import os
from pathlib import Path
requests = None  # The AST-extracted unit tests inject a fake GitHub API client.

NAMESPACE = {
    "re": re, "json": json, "os": os, "Path": Path,
    "datetime": datetime, "ZoneInfo": ZoneInfo, "requests": requests,
    "GEMINI_REQUEST_LIMIT": 300,
    "GEMINI_BUDGET_VARIABLE": "GEMINI_BENCHMARK_REQUEST_BUDGET",
    "GEMINI_HERO_ALIASES": {"vokath": "Volkath"},
    "gemini_requests_reserved": 0,
    "NON_HERO_VICTIM_TOKENS": ("jungle monster", "monster", "minion", "tower", "abyssal dragon", "dark slayer", "infinite slayer", "god slayer", "spirit sentinel", "creep"),
}
exec(compile(ast.Module(body=NODES, type_ignores=[]), str(SOURCE), "exec"), NAMESPACE)


class ReplayAnalyzerLogicTests(unittest.TestCase):
    def test_gemini_daily_budget_stops_before_request_301(self):
        class FakeResponse:
            def __init__(self, status_code, payload):
                self.status_code = status_code
                self.payload = payload
            def json(self):
                return self.payload
            def raise_for_status(self):
                if self.status_code >= 400:
                    raise RuntimeError(f"HTTP {self.status_code}")

        class FakeRequests:
            def __init__(self, value):
                self.value = value
                self.patch_calls = 0
                self.patch_payload = None
            def get(self, *args, **kwargs):
                return FakeResponse(200, {"value": self.value})
            def patch(self, *args, **kwargs):
                self.patch_calls += 1
                self.patch_payload = kwargs["json"]
                self.value = kwargs["json"]["value"]
                return FakeResponse(200, {"value": self.value})

        from unittest.mock import patch
        period = datetime.now(ZoneInfo("America/Los_Angeles")).date().isoformat()
        fake = FakeRequests(f"{period}:299")
        NAMESPACE["requests"] = fake
        NAMESPACE["gemini_requests_reserved"] = 0
        try:
            with patch.dict(os.environ, {"GITHUB_TOKEN": "test-token", "GITHUB_REPOSITORY": "bearcarrot/rovlab"}):
                self.assertEqual(NAMESPACE["reserve_gemini_request"](), 300)
                with self.assertRaises(NAMESPACE["GeminiBudgetExceeded"]):
                    NAMESPACE["reserve_gemini_request"]()
            self.assertEqual(fake.patch_calls, 1)
            self.assertEqual(fake.patch_payload, {
                "name": "GEMINI_BENCHMARK_REQUEST_BUDGET",
                "value": f"{period}:300",
            })
            self.assertEqual(fake.value, f"{period}:300")
            self.assertEqual(NAMESPACE["gemini_requests_reserved"], 1)
        finally:
            Path("gemini-request-budget.json").unlink(missing_ok=True)

    def test_gemini_budget_guard_fails_closed_without_credentials(self):
        from unittest.mock import patch
        NAMESPACE["gemini_requests_reserved"] = 0
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaisesRegex(RuntimeError, "refusing to call Gemini"):
                NAMESPACE["reserve_gemini_request"]()

    def test_gemini_quota_errors_are_not_retryable(self):
        self.assertTrue(NAMESPACE["is_gemini_quota_error"](RuntimeError("429 RESOURCE_EXHAUSTED")))
        self.assertFalse(NAMESPACE["is_gemini_quota_error"](RuntimeError("503 UNAVAILABLE")))

    def test_parse_fractional_mm_ss_timestamp(self):
        self.assertEqual(NAMESPACE["parse_time"]("00:32.500"), 32.5)

    def test_parse_fractional_hh_mm_ss_timestamp(self):
        self.assertEqual(NAMESPACE["parse_time"]("01:02:03.250"), 3723.25)

    def test_normalize_fractional_clip_timestamp_to_original_video(self):
        event = {"video_time": "00:32.500"}
        NAMESPACE["normalize_local_timestamp"](event, 240)
        self.assertEqual(event["video_time"], "04:32")

    def test_merge_events_deduplicates_fractional_timestamps(self):
        events = [{
            "event_type": "KILL",
            "killer": "Mc",
            "victim": "Yue",
            "assistants": [],
            "video_time": "04:32",
            "confidence": "MEDIUM",
        }]
        NAMESPACE["merge_events"](events, [{
            "event_type": "KILL",
            "killer": "Mc",
            "victim": "Yue",
            "assistants": [],
            "video_time": "04:32.500",
            "confidence": "HIGH",
        }])
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["confidence"], "HIGH")

    def test_vokath_ocr_alias_resolves_to_canonical_volkath(self):
        self.assertEqual(NAMESPACE["canonical_hero_name"]("Vokath"), "Volkath")
        roster = [{"player_name": "PRO", "hero_name": "Vokath", "team": "blue"}]
        aliases = NAMESPACE["controlled_identity_aliases"]("PRO", "Volkath", roster)
        self.assertIn("pro", aliases)
        self.assertIn("volkath", aliases)
        self.assertIn("vokath", aliases)

    def test_duplicate_hero_names_are_not_player_aliases(self):
        roster = [
            {"player_name": "Mc", "hero_name": "Volkath", "team": "blue"},
            {"player_name": "Enemy", "hero_name": "Volkath", "team": "red"},
        ]
        aliases = NAMESPACE["controlled_identity_aliases"]("Mc", "Volkath", roster)
        self.assertEqual(aliases, {"mc"})
        event = {"killer": "Volkath", "victim": "Yue", "assistants": []}
        NAMESPACE["normalize_controlled_aliases"]([event], "Mc", "Volkath", roster)
        self.assertEqual(event["killer"], "Volkath")

    def test_unique_hero_can_be_used_as_a_safe_alias(self):
        roster = [{"player_name": "Mc", "hero_name": "Volkath", "team": "blue"}]
        aliases = NAMESPACE["controlled_identity_aliases"]("Mc", "Volkath", roster)
        self.assertEqual(aliases, {"mc", "volkath"})

    def test_objectives_are_not_counted_as_hero_kills(self):
        self.assertFalse(NAMESPACE["is_hero_victim"]("God Slayer"))
        self.assertFalse(NAMESPACE["is_hero_victim"]("Abyssal Dragon"))
        self.assertTrue(NAMESPACE["is_hero_victim"]("Yue"))

    def test_targeted_recheck_prompt_checks_assist_portraits(self):
        prompt = NAMESPACE["targeted_recheck_prompt"](
            "NC | PRO_ymjn52", "Volkath",
            {"kills": 2, "deaths": 1, "assists": 3},
            {"kills": 3, "deaths": 1, "assists": 5},
        )
        self.assertIn("participant portraits/icons", prompt)
        self.assertIn("hero portrait may identify an assistant", prompt)
        self.assertIn("Do not create a separate ASSIST event", prompt)
        self.assertIn("SCOREBOARD_DELTA alone cannot confirm", prompt)

    def test_checkpoint_identity_drift_is_reported(self):
        checkpoints = [
            {"video_time": "01:00", "controlled_player": "Mc",
             "controlled_player_kda": {"kills": 1, "deaths": 0, "assists": 0}},
            {"video_time": "02:00", "controlled_player": "Other",
             "controlled_player_kda": {"kills": 2, "deaths": 0, "assists": 1}},
        ]
        issues = NAMESPACE["validate_checkpoint_sequence"](checkpoints, "Mc", "match_1")
        self.assertIn("CONTROLLED_PLAYER_IDENTITY_DRIFT", [issue["code"] for issue in issues])

    def test_kda_counter_regression_is_reported(self):
        checkpoints = [
            {"video_time": "01:00", "controlled_player": "Mc",
             "controlled_player_kda": {"kills": 1, "deaths": 2, "assists": 3}},
            {"video_time": "02:00", "controlled_player": "Mc",
             "controlled_player_kda": {"kills": 2, "deaths": 0, "assists": 4}},
        ]
        issues = NAMESPACE["validate_checkpoint_sequence"](checkpoints, "Mc", "match_1")
        self.assertIn("KDA_COUNTER_REGRESSION", [issue["code"] for issue in issues])


    def test_regression_does_not_reset_trusted_kda_baseline(self):
        checkpoints = [
            {"video_time": "07:10", "controlled_player": "Mc",
             "controlled_player_kda": {"kills": 3, "deaths": 2, "assists": 2}},
            {"video_time": "08:18", "controlled_player": "Mc",
             "controlled_player_kda": {"kills": 4, "deaths": 2, "assists": 1}},
            {"video_time": "09:00", "controlled_player": "Mc",
             "controlled_player_kda": {"kills": 4, "deaths": 2, "assists": 2}},
        ]
        issues = NAMESPACE["validate_checkpoint_sequence"](checkpoints, "Mc", "match_1")
        regressions = [issue for issue in issues if issue["code"] == "KDA_COUNTER_REGRESSION"]
        outliers = [issue for issue in issues if issue["code"] == "KDA_CHECKPOINT_OCR_OUTLIER"]
        self.assertEqual(len(regressions), 0)
        self.assertEqual(len(outliers), 1)
        self.assertIn("08:18", outliers[0]["message"])
        self.assertEqual(checkpoints[1]["validation_status"], "REJECTED_OCR_OUTLIER")

    def test_invalid_negative_and_boolean_kda_are_rejected(self):
        checkpoints = [
            {"video_time": "01:00", "controlled_player": "Mc",
             "controlled_player_kda": {"kills": -1, "deaths": 0, "assists": 0}},
            {"video_time": "02:00", "controlled_player": "Mc",
             "controlled_player_kda": {"kills": True, "deaths": 0, "assists": 0}},
        ]
        issues = NAMESPACE["validate_checkpoint_sequence"](checkpoints, "Mc", "match_1")
        self.assertEqual(
            [issue["code"] for issue in issues],
            ["INVALID_KDA_CHECKPOINT", "INVALID_KDA_CHECKPOINT"],
        )

    def test_out_of_order_checkpoint_timestamp_is_rejected(self):
        checkpoints = [
            {"video_time": "02:00", "controlled_player": "Mc",
             "controlled_player_kda": {"kills": 1, "deaths": 0, "assists": 0}},
            {"video_time": "01:00", "controlled_player": "Mc",
             "controlled_player_kda": {"kills": 1, "deaths": 0, "assists": 0}},
        ]
        issues = NAMESPACE["validate_checkpoint_sequence"](checkpoints, "Mc", "match_1")
        self.assertIn("CHECKPOINT_TIMESTAMP_ORDER", [issue["code"] for issue in issues])


    def test_analyzer_uses_minimal_thinking_and_reserves_each_generation_call(self):
        source = SOURCE.read_text(encoding="utf-8")
        self.assertIn('thinking_config=types.ThinkingConfig(thinking_level="MINIMAL")', source)
        self.assertIn('"thinking_level": "MINIMAL"', source)
        self.assertIn("reserve_gemini_request()", source)
        self.assertIn("GEMINI_REQUEST_LIMIT = 300", source)
        self.assertNotIn('"429", "500"', source)

    def test_budget_is_reserved_before_clip_upload_and_cleanup_stops_at_cap(self):
        source = SOURCE.read_text(encoding="utf-8")
        reserve = source.index("reserve_gemini_request()\n    first_generation_reserved = True")
        upload = source.index("client.files.upload")
        self.assertLess(reserve, upload)
        self.assertIn("gemini_requests_reserved < GEMINI_REQUEST_LIMIT", source)

    def test_same_second_monotonic_kda_transition_is_not_false_conflict(self):
        checkpoints = [
            {"video_time": "05:27", "controlled_player_kda": {"kills": 3, "deaths": 0, "assists": 1}, "confidence": "HIGH"},
            {"video_time": "05:27", "controlled_player_kda": {"kills": 3, "deaths": 1, "assists": 1}, "confidence": "HIGH"},
        ]
        validation = {"conflicts": []}
        collapsed = NAMESPACE["collapse_same_time_checkpoints"](checkpoints, validation)
        self.assertEqual(len(collapsed), 1)
        self.assertEqual(collapsed[0]["controlled_player_kda"], {"kills": 3, "deaths": 1, "assists": 1})
        self.assertEqual(validation["conflicts"], [])
        self.assertEqual(len(validation["same_second_transitions"]), 1)

    def test_same_second_incomparable_kda_readings_remain_conflict(self):
        checkpoints = [
            {"video_time": "05:27", "controlled_player_kda": {"kills": 3, "deaths": 0, "assists": 1}, "confidence": "HIGH"},
            {"video_time": "05:27", "controlled_player_kda": {"kills": 2, "deaths": 1, "assists": 1}, "confidence": "HIGH"},
        ]
        validation = {"conflicts": []}
        NAMESPACE["collapse_same_time_checkpoints"](checkpoints, validation)
        self.assertEqual(len(validation["conflicts"]), 1)

    def test_targeted_prompt_distinguishes_killer_and_assistant_positions(self):
        prompt = NAMESPACE["targeted_recheck_prompt"](
            "MC | PRO_ymn52", "Volkath",
            {"kills": 9, "deaths": 6, "assists": 6},
            {"kills": 10, "deaths": 6, "assists": 9},
        )
        self.assertIn("Never promote an assistant portrait to killer", prompt)
        self.assertIn("primary attacker portrait/name in the killer slot", prompt)
    def test_same_team_ocr_roster_variants_resolve_to_one_controlled_identity(self):
        roster = [
            {"team": "Team 1 (Left)", "player_name": "PRO", "hero_name": "Volkath",
             "evidence_description": "Scoreboard shows player PRO playing Volkath."},
            {"team": "Blue", "player_name": "PRO [PRO]yn52", "hero_name": "Volkath",
             "evidence_description": "Scoreboard shows player name PRO [PRO]yn52 and hero Volkath on Blue team."},
            {"team": "Red", "player_name": "Enemy", "hero_name": "Yue"},
        ]
        aliases = NAMESPACE["controlled_identity_aliases"]("PRO", "Volkath", roster)
        self.assertIn("pro [pro]yn52", aliases)
        self.assertIn("volkath", aliases)

    def test_scoreboard_zero_kill_delta_demotes_conflicting_kill_claim(self):
        checkpoints = [
            {"video_time": "02:14", "controlled_player_kda": {"kills": 0, "deaths": 0, "assists": 0}},
            {"video_time": "02:46", "controlled_player_kda": {"kills": 0, "deaths": 0, "assists": 1}},
        ]
        events = [{"event_id": "e1", "video_time": "02:30", "event_type": "KILL",
                   "killer": "PRO", "victim": "Liliana", "assistants": [],
                   "evidence_type": "KILL_FEED", "attribution_status": "CONFIRMED"}]
        result = NAMESPACE["reconcile_event_ledger"](checkpoints, events, {"pro"}, "match_1")
        self.assertEqual(events[0]["attribution_status"], "PROBABLE")
        self.assertEqual(result["confirmed_events_accounted_for"]["kills"], 0)
        self.assertEqual(result["unattributed_kda_delta"]["assists"], 1)

    def test_scoreboard_only_confirmation_is_demoted(self):
        checkpoints = [
            {"video_time": "01:00", "controlled_player_kda": {"kills": 0, "deaths": 0, "assists": 0}},
            {"video_time": "02:00", "controlled_player_kda": {"kills": 0, "deaths": 1, "assists": 0}},
        ]
        events = [{"event_id": "e2", "video_time": "01:30", "event_type": "DEATH",
                   "killer": None, "victim": "PRO", "assistants": [],
                   "evidence_type": "SCOREBOARD_DELTA", "attribution_status": "CONFIRMED"}]
        result = NAMESPACE["reconcile_event_ledger"](checkpoints, events, {"pro"}, "match_1")
        self.assertEqual(events[0]["attribution_status"], "UNKNOWN")
        self.assertEqual(result["confirmed_events_accounted_for"]["deaths"], 0)
        self.assertEqual(result["unattributed_kda_delta"]["deaths"], 1)
    def test_same_second_reading_uses_next_checkpoint_as_upper_bound(self):
        checkpoints = [
            {"video_time": "04:46", "controlled_player": "PRO", "controlled_player_kda": {"kills": 1, "deaths": 0, "assists": 1}, "confidence": "HIGH"},
            {"video_time": "05:27", "controlled_player": "PRO", "controlled_player_kda": {"kills": 3, "deaths": 0, "assists": 1}, "confidence": "HIGH"},
            {"video_time": "05:27", "controlled_player": "PRO", "controlled_player_kda": {"kills": 3, "deaths": 2, "assists": 1}, "confidence": "HIGH"},
            {"video_time": "05:59", "controlled_player": "PRO", "controlled_player_kda": {"kills": 3, "deaths": 1, "assists": 1}, "confidence": "HIGH"},
        ]
        validation = {"conflicts": []}
        collapsed = NAMESPACE["collapse_same_time_checkpoints"](checkpoints, validation)
        chosen = next(item for item in collapsed if item["video_time"] == "05:27")
        self.assertEqual(chosen["controlled_player_kda"]["deaths"], 0)
        self.assertEqual(validation["conflicts"], [])

    def test_regressed_checkpoint_is_demoted_when_later_reading_recovers(self):
        checkpoints = [
            {"video_time": "12:04", "controlled_player": "PRO", "controlled_player_kda": {"kills": 8, "deaths": 4, "assists": 3}},
            {"video_time": "12:57", "controlled_player": "PRO", "controlled_player_kda": {"kills": 8, "deaths": 1, "assists": 3}},
            {"video_time": "13:11", "controlled_player": "PRO", "controlled_player_kda": {"kills": 8, "deaths": 1, "assists": 3}},
            {"video_time": "14:34", "controlled_player": "PRO", "controlled_player_kda": {"kills": 8, "deaths": 5, "assists": 6}},
        ]
        issues = NAMESPACE["validate_checkpoint_sequence"](checkpoints, "PRO", "match_1", {"pro"})
        self.assertEqual([issue["code"] for issue in issues], ["KDA_CHECKPOINT_OCR_OUTLIER", "KDA_CHECKPOINT_OCR_OUTLIER"])
        self.assertEqual(checkpoints[1]["validation_status"], "REJECTED_OCR_OUTLIER")
        self.assertEqual(checkpoints[2]["validation_status"], "REJECTED_OCR_OUTLIER")
    def test_final_scoreboard_prompt_requires_post_match_evidence(self):
        prompt = NAMESPACE["final_scoreboard_prompt"]("PRO_ymjn52", "Volkath")
        self.assertIn("final post-match result screen", prompt)
        self.assertIn("POST_MATCH only when the match has ended", prompt)
        self.assertIn("Kills, Deaths, Assists", prompt)

    def test_post_match_checkpoint_survives_identical_same_second_duplicate(self):
        checkpoints = [
            {"video_time": "17:26", "evidence": "SCOREBOARD",
             "controlled_player_kda": {"kills": 10, "deaths": 6, "assists": 9}, "confidence": "HIGH"},
            {"video_time": "17:26", "evidence": "POST_MATCH",
             "controlled_player_kda": {"kills": 10, "deaths": 6, "assists": 9}, "confidence": "HIGH"},
        ]
        collapsed = NAMESPACE["collapse_same_time_checkpoints"](checkpoints, {"conflicts": []})
        self.assertEqual(len(collapsed), 1)
        self.assertEqual(collapsed[0]["evidence"], "POST_MATCH")

    def test_missing_post_match_checkpoint_is_not_accepted(self):
        checkpoints = [{"controlled_player": "PRO", "evidence": "SCOREBOARD",
                        "controlled_player_kda": {"kills": 9, "deaths": 6, "assists": 6}}]
        self.assertFalse(NAMESPACE["has_confirmed_post_match_checkpoint"](checkpoints, {"pro"}))

    def test_verified_post_match_checkpoint_is_accepted(self):
        checkpoints = [{"controlled_player": "PRO", "evidence": "POST_MATCH",
                        "controlled_player_kda": {"kills": 10, "deaths": 6, "assists": 9}}]
        self.assertTrue(NAMESPACE["has_confirmed_post_match_checkpoint"](checkpoints, {"pro"}))
    def test_checkpoint_conflict_prompt_requires_visual_row_and_exact_columns(self):
        prompt = NAMESPACE["checkpoint_conflict_prompt"]("PRO", "Volkath", "05:27")
        self.assertIn("Read the exact controlled player's row", prompt)
        self.assertIn("Kills, Deaths, Assists", prompt)
        self.assertIn("Do not interpolate", prompt)

    def test_large_same_second_death_jump_requires_targeted_recheck(self):
        checkpoints = [
            {"video_time": "04:46", "controlled_player_kda": {"kills": 1, "deaths": 0, "assists": 1}, "confidence": "HIGH"},
            {"video_time": "05:27", "controlled_player_kda": {"kills": 3, "deaths": 0, "assists": 1}, "confidence": "HIGH"},
            {"video_time": "05:27", "controlled_player_kda": {"kills": 3, "deaths": 2, "assists": 1}, "confidence": "HIGH"},
            {"video_time": "05:59", "controlled_player_kda": {"kills": 3, "deaths": 2, "assists": 1}, "confidence": "HIGH"},
        ]
        validation = {"conflicts": []}
        NAMESPACE["collapse_same_time_checkpoints"](checkpoints, validation)
        self.assertEqual(len(validation["conflicts"]), 1)

    def test_verified_conflict_recheck_overrides_ambiguous_same_second_readings(self):
        checkpoints = [
            {"video_time": "05:27", "controlled_player_kda": {"kills": 3, "deaths": 0, "assists": 1}, "confidence": "HIGH"},
            {"video_time": "05:27", "controlled_player_kda": {"kills": 3, "deaths": 2, "assists": 1}, "confidence": "HIGH"},
            {"video_time": "05:27", "controlled_player_kda": {"kills": 3, "deaths": 1, "assists": 1}, "confidence": "HIGH", "evidence": "POST_MATCH", "recheck_verified": True},
        ]
        validation = {"conflicts": ["Same-second death readings at 05:27 differ by more than one; targeted visual recheck required."]}
        collapsed = NAMESPACE["collapse_same_time_checkpoints"](checkpoints, validation)
        self.assertEqual(len(collapsed), 1)
        self.assertEqual(collapsed[0]["controlled_player_kda"]["deaths"], 1)
        self.assertEqual(collapsed[0]["evidence"], "POST_MATCH")
        self.assertEqual(validation["conflicts"], [])

if __name__ == "__main__":
    unittest.main()
