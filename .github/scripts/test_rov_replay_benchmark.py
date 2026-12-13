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
    "normalize_controlled_aliases",
    "validate_checkpoint_sequence",
    "targeted_recheck_prompt",
    "is_hero_victim",
    "collapse_same_time_checkpoints",
}
NODES = [
    node for node in TREE.body
    if isinstance(node, ast.FunctionDef) and node.name in FUNCTIONS
]
NAMESPACE = {"re": re, "json": json, "NON_HERO_VICTIM_TOKENS": ("jungle monster", "monster", "minion", "tower", "abyssal dragon", "dark slayer", "infinite slayer", "god slayer", "spirit sentinel", "creep")}
exec(compile(ast.Module(body=NODES, type_ignores=[]), str(SOURCE), "exec"), NAMESPACE)


class ReplayAnalyzerLogicTests(unittest.TestCase):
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
        self.assertEqual(len(regressions), 1)
        self.assertIn("assists decreased from 2 to 1", regressions[0]["message"])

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


    def test_analyzer_uses_minimal_thinking_to_match_playground_benchmark(self):
        source = SOURCE.read_text(encoding="utf-8")
        self.assertIn('thinking_config=types.ThinkingConfig(thinking_level="MINIMAL")', source)
        self.assertIn('"thinking_level": "MINIMAL"', source)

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
        self.assertIn("NEVER label the controlled player as killer", prompt)
        self.assertIn("primary attacker portrait/name in the killer slot", prompt)

if __name__ == "__main__":
    unittest.main()
