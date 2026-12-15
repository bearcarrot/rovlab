import ast
import json
import re
import unittest
from pathlib import Path

SOURCE = Path(__file__).with_name("rov_youtube_full_analysis.py")
TREE = ast.parse(SOURCE.read_text(encoding="utf-8"))
NAMES = {"build_video_input", "parse_json_response", "merge_additional_events", "dedupe_json_items", "parse_video_seconds", "build_checkpoint_gap_intervals", "reconcile_scoreboard_deltas", "apply_event_audit", "apply_event_verdicts", "validate_replay_analysis"}
NODES = [node for node in TREE.body if isinstance(node, ast.FunctionDef) and node.name in NAMES]
NAMESPACE = {"json": json, "re": re}
exec(compile(ast.Module(body=NODES, type_ignores=[]), str(SOURCE), "exec"), NAMESPACE)


class YouTubeReplayValidationTests(unittest.TestCase):
    def test_direct_youtube_video_input_uses_static_two_fps(self):
        video = NAMESPACE["build_video_input"]("https://youtu.be/example")
        self.assertEqual(video["uri"], "https://youtu.be/example")
        self.assertEqual(video["processing"], {"type": "static", "fps": 2.0})

    def test_video_input_supports_clipped_frame_only_audit(self):
        video = NAMESPACE["build_video_input"](
            "https://youtu.be/example", fps=4.0, start_offset="120s",
            end_offset="150s", content_layers=["frames"]
        )
        self.assertEqual(video["processing"], {
            "type": "static", "fps": 4.0, "start_offset": "120s",
            "end_offset": "150s", "content_layers": ["frames"]
        })

    def test_video_input_rejects_out_of_range_fps(self):
        with self.assertRaises(ValueError):
            NAMESPACE["build_video_input"]("https://youtu.be/example", 25)

    def test_parse_json_response_accepts_markdown_fenced_json(self):
        result = NAMESPACE["parse_json_response"]('```json\n{"additional_events": [], "limitations": []}\n```')
        self.assertEqual(result, {"additional_events": [], "limitations": []})

    def test_event_verdicts_reject_only_high_confidence_and_downgrade_unresolved(self):
        existing = [
            {"video_time": "01:00", "victim": "A", "controlled_player_role": "KILLER",
             "attribution_status": "CONFIRMED", "evidence": "Old evidence"},
            {"video_time": "02:00", "victim": "B", "controlled_player_role": "VICTIM",
             "attribution_status": "CONFIRMED", "evidence": "Old evidence"},
            {"video_time": "03:00", "victim": "C", "controlled_player_role": "ASSISTANT",
             "attribution_status": "CONFIRMED", "evidence": "Old evidence"},
        ]
        audit = {"event_verdicts": [
            {"video_time": "01:00", "victim": "A", "controlled_player_role": "KILLER",
             "verdict": "REJECT", "confidence": "HIGH", "evidence": "Another hero is the killer."},
            {"video_time": "02:00", "victim": "B", "controlled_player_role": "VICTIM",
             "verdict": "UNRESOLVED", "confidence": "LOW", "evidence": "Portrait unreadable."},
            {"video_time": "03:00", "victim": "C", "controlled_player_role": "ASSISTANT",
             "verdict": "REJECT", "confidence": "LOW", "evidence": "Not clear."},
        ]}
        result = NAMESPACE["apply_event_verdicts"](existing, audit)
        self.assertEqual(len(result), 2)
        self.assertEqual(result[0]["attribution_status"], "UNKNOWN")
        self.assertEqual(result[1]["attribution_status"], "CONFIRMED")

    def test_scoreboard_deltas_complete_ledger_without_inventing_opponents(self):
        data = {
            "analysis_status": "partial",
            "final_scoreboard": {
                "video_time": "04:00", "kills": 2, "deaths": 1, "assists": 2,
                "evidence_type": "POST_MATCH",
            },
            "scoreboard_checkpoints": [
                {"video_time": "01:00", "kills": 1, "deaths": 0, "assists": 0},
                {"video_time": "02:00", "kills": 2, "deaths": 1, "assists": 2},
            ],
            "events": [
                {"video_time": "00:50", "victim": "A", "controlled_player_role": "KILLER",
                 "attribution_status": "CONFIRMED"},
                {"video_time": "01:30", "victim": "B", "controlled_player_role": "KILLER",
                 "attribution_status": "CONFIRMED"},
                {"video_time": "01:45", "victim": "Volkath", "controlled_player_role": "VICTIM",
                 "attribution_status": "CONFIRMED"},
            ],
            "limitations": ["All intervals reconciled successfully."],
        }
        added = NAMESPACE["reconcile_scoreboard_deltas"](data)
        self.assertEqual(len(added), 1)
        self.assertEqual(added[0]["count"], 2)
        self.assertEqual(added[0]["controlled_player_role"], "ASSISTANT")
        self.assertIsNone(added[0]["victim"])
        self.assertEqual(added[0]["time_window"], ["01:00", "02:00"])
        self.assertNotIn("All intervals reconciled successfully.", data["limitations"])
        validation = NAMESPACE["validate_replay_analysis"](data)
        self.assertEqual(validation["status"], "COMPLETE")
        self.assertEqual(validation["confirmed_event_counts"], {"kills": 2, "deaths": 1, "assists": 2})
        self.assertEqual(validation["checkpoint_interval_mismatches"], [])

    def test_scoreboard_delta_downgrades_overcount_without_deleting_detail(self):
        data = {
            "final_scoreboard": {
                "video_time": "02:00", "kills": 0, "deaths": 0, "assists": 0,
                "evidence_type": "POST_MATCH",
            },
            "scoreboard_checkpoints": [
                {"video_time": "01:00", "kills": 0, "deaths": 0, "assists": 0},
            ],
            "events": [
                {"video_time": "00:30", "victim": "A", "controlled_player_role": "KILLER",
                 "attribution_status": "CONFIRMED"},
            ],
        }
        NAMESPACE["reconcile_scoreboard_deltas"](data)
        self.assertEqual(data["events"][0]["attribution_status"], "UNKNOWN")
        overcount_validation = NAMESPACE["validate_replay_analysis"](data)
        self.assertEqual(overcount_validation["status"], "COMPLETE")
        self.assertFalse(overcount_validation["event_details_complete"])

    def test_validator_rejects_confirmed_event_overcount(self):
        data = {
            "final_scoreboard": {
                "video_time": "02:00", "kills": 0, "deaths": 0, "assists": 0,
                "evidence_type": "POST_MATCH",
            },
            "scoreboard_checkpoints": [
                {"video_time": "02:00", "kills": 0, "deaths": 0, "assists": 0},
            ],
            "events": [
                {"video_time": "01:00", "controlled_player_role": "KILLER",
                 "attribution_status": "CONFIRMED"},
            ],
        }
        result = NAMESPACE["validate_replay_analysis"](data)
        self.assertEqual(result["status"], "PARTIAL")
        self.assertFalse(result["event_ledger_complete"])
        self.assertEqual(result["unattributed_kda"]["kills"], -1)

    def test_replay_final_kda_10_6_9_reconciles_with_checkpoint_aggregates(self):
        data = {
            "final_scoreboard": {
                "video_time": "17:30", "kills": 10, "deaths": 6, "assists": 9,
                "evidence_type": "POST_MATCH",
            },
            "scoreboard_checkpoints": [
                {"video_time": "10:12", "kills": 5, "deaths": 3, "assists": 1},
                {"video_time": "12:06", "kills": 7, "deaths": 4, "assists": 1},
                {"video_time": "12:50", "kills": 8, "deaths": 5, "assists": 3},
                {"video_time": "13:30", "kills": 8, "deaths": 5, "assists": 3},
                {"video_time": "14:04", "kills": 8, "deaths": 5, "assists": 6},
                {"video_time": "15:29", "kills": 9, "deaths": 6, "assists": 6},
                {"video_time": "17:30", "kills": 10, "deaths": 6, "assists": 9},
            ],
            "events": [
                {"video_time": "11:20", "victim": "Unknown A", "controlled_player_role": "ASSISTANT",
                 "attribution_status": "UNKNOWN"},
                {"video_time": "11:25", "victim": "Unknown B", "controlled_player_role": "KILLER",
                 "attribution_status": "UNKNOWN"},
                {"video_time": "11:30", "victim": "Unknown C", "controlled_player_role": "VICTIM",
                 "attribution_status": "UNKNOWN"},
                {"video_time": "11:38", "victim": "Yorn", "controlled_player_role": "KILLER",
                 "attribution_status": "CONFIRMED"},
                {"video_time": "11:42", "victim": "Edras", "controlled_player_role": "KILLER",
                 "attribution_status": "CONFIRMED"},
                {"video_time": "12:49", "victim": "Volkath", "controlled_player_role": "VICTIM",
                 "attribution_status": "CONFIRMED"},
                {"video_time": "15:13", "victim": "Edras", "controlled_player_role": "KILLER",
                 "attribution_status": "CONFIRMED"},
                {"video_time": "15:14", "victim": "Volkath", "controlled_player_role": "VICTIM",
                 "attribution_status": "CONFIRMED"},
            ],
            "limitations": ["All KDA increments for the controlled player are fully accounted for by confirmed events in the first-pass event ledger."],
        }
        additions = NAMESPACE["reconcile_scoreboard_deltas"](data)
        validation = NAMESPACE["validate_replay_analysis"](data, {"kills": 10, "deaths": 6, "assists": 9})
        self.assertGreater(len(additions), 0)
        self.assertTrue(validation["expected_final_kda_matches"])
        self.assertEqual(validation["status"], "COMPLETE")
        self.assertFalse(validation["event_details_complete"])
        self.assertEqual(validation["unresolved_event_count"], 3)
        self.assertEqual(validation["confirmed_event_counts"], {"kills": 10, "deaths": 6, "assists": 9})
        self.assertEqual(validation["unattributed_kda"], {"kills": 0, "deaths": 0, "assists": 0})
        self.assertEqual(validation["checkpoint_interval_mismatches"], [])
        self.assertEqual(validation["event_ledger_precision"], "MIXED_EXACT_EVENTS_AND_SCOREBOARD_INTERVAL_DELTAS")
        self.assertEqual(validation["event_count"], 28)
        self.assertEqual(validation["confirmed_event_count"], 25)
        self.assertTrue(any("scoreboard-bounded aggregate" in item for item in data["limitations"]))

    def test_independent_ground_truth_blocks_wrong_final_scoreboard(self):
        data = {
            "final_scoreboard": {
                "video_time": "17:30", "kills": 9, "deaths": 6, "assists": 6,
                "evidence_type": "POST_MATCH",
            },
            "scoreboard_checkpoints": [
                {"video_time": "17:30", "kills": 9, "deaths": 6, "assists": 6},
            ],
            "events": [
                {"video_time": "01:00", "controlled_player_role": "KILLER", "count": 9,
                 "attribution_status": "SCOREBOARD_CONFIRMED"},
                {"video_time": "01:00", "controlled_player_role": "VICTIM", "count": 6,
                 "attribution_status": "SCOREBOARD_CONFIRMED"},
                {"video_time": "01:00", "controlled_player_role": "ASSISTANT", "count": 6,
                 "attribution_status": "SCOREBOARD_CONFIRMED"},
            ],
        }
        result = NAMESPACE["validate_replay_analysis"](
            data, {"kills": 10, "deaths": 6, "assists": 9}
        )
        self.assertEqual(result["status"], "PARTIAL")
        self.assertFalse(result["expected_final_kda_matches"])
        self.assertIn("independently supplied benchmark ground truth", result["notes"][0])

    def test_dedupe_json_items_supports_objects_and_strings(self):
        values = ["unreadable portrait", {"interval": "10:00-11:00", "missing": {"assists": 1}},
                  "unreadable portrait", {"missing": {"assists": 1}, "interval": "10:00-11:00"}]
        result = NAMESPACE["dedupe_json_items"](values)
        self.assertEqual(len(result), 2)

    def test_checkpoint_interval_audit_finds_missing_and_overcounted_roles(self):
        data = {
            "final_scoreboard": {"video_time": "03:00", "kills": 1, "deaths": 0, "assists": 1},
            "scoreboard_checkpoints": [
                {"video_time": "01:00", "kills": 0, "deaths": 0, "assists": 1},
                {"video_time": "02:00", "kills": 1, "deaths": 0, "assists": 1},
            ],
            "events": [
                {"video_time": "01:30", "victim": "A", "controlled_player_role": "KILLER",
                 "attribution_status": "CONFIRMED"},
                {"video_time": "02:30", "victim": "C", "controlled_player_role": "KILLER",
                 "attribution_status": "CONFIRMED"},
            ],
        }
        gaps = NAMESPACE["build_checkpoint_gap_intervals"](data)
        self.assertEqual(len(gaps), 2)
        self.assertEqual(gaps[0]["gap_positive_missing_negative_overcount"]["assists"], 1)
        self.assertEqual(gaps[1]["gap_positive_missing_negative_overcount"]["kills"], -1)
        self.assertEqual(gaps[1]["gap_positive_missing_negative_overcount"]["assists"], 0)

    def test_regressed_checkpoint_does_not_reset_reconciliation_baseline(self):
        data = {
            "final_scoreboard": {"video_time": "03:00", "kills": 5, "deaths": 3, "assists": 1},
            "scoreboard_checkpoints": [
                {"video_time": "01:00", "kills": 3, "deaths": 3, "assists": 1},
                {"video_time": "02:00", "kills": 4, "deaths": 2, "assists": 1},
                {"video_time": "03:00", "kills": 5, "deaths": 3, "assists": 1},
            ],
            "events": [
                {"video_time": "02:30", "victim": "Volkath",
                 "controlled_player_role": "VICTIM", "attribution_status": "CONFIRMED"},
            ],
        }
        gaps = NAMESPACE["build_checkpoint_gap_intervals"](data)
        regression = next(item for item in gaps if item.get("issue") == "SCOREBOARD_REGRESSION")
        later = next(item for item in gaps if item.get("interval") == [60.0, 180.0])
        self.assertEqual(regression["interval"], [60.0, 120.0])
        self.assertEqual(later["expected_delta"], {"kills": 2, "deaths": 0, "assists": 0})
        self.assertEqual(later["observed_confirmed_events"]["deaths"], 1)
        self.assertEqual(later["gap_positive_missing_negative_overcount"]["deaths"], -1)

    def test_audit_rejects_only_high_confidence_visual_misattribution(self):
        existing = [
            {"video_time": "01:00", "victim": "A", "controlled_player_role": "KILLER"},
            {"video_time": "02:00", "victim": "B", "controlled_player_role": "ASSISTANT"},
        ]
        audit = {
            "rejected_events": [
                {"video_time": "01:00", "victim": "A", "controlled_player_role": "KILLER",
                 "confidence": "HIGH", "evidence": "The killer portrait is another hero."},
                {"video_time": "02:00", "victim": "B", "controlled_player_role": "ASSISTANT",
                 "confidence": "LOW", "evidence": "Unclear portrait."},
            ],
            "additional_events": [],
        }
        kept = NAMESPACE["apply_event_audit"](existing, audit)
        self.assertEqual(len(kept), 1)
        self.assertEqual(kept[0]["victim"], "B")

    def test_complete_requires_post_match_checkpoint_and_all_event_roles(self):
        data = {
            "final_scoreboard": {
                "kills": 2, "deaths": 1, "assists": 1, "evidence_type": "POST_MATCH"
            },
            "scoreboard_checkpoints": [{"kills": 2, "deaths": 1, "assists": 1}],
            "events": [
                {"controlled_player_role": "KILLER", "attribution_status": "CONFIRMED"},
                {"controlled_player_role": "KILLER", "attribution_status": "CONFIRMED"},
                {"controlled_player_role": "VICTIM", "attribution_status": "CONFIRMED"},
                {"controlled_player_role": "ASSISTANT", "attribution_status": "CONFIRMED"},
            ],
        }
        result = NAMESPACE["validate_replay_analysis"](data)
        self.assertEqual(result["status"], "COMPLETE")
        self.assertEqual(result["unattributed_kda"], {"kills": 0, "deaths": 0, "assists": 0})

    def test_missing_event_roles_keep_ledger_partial(self):
        data = {
            "final_scoreboard": {
                "kills": 3, "deaths": 2, "assists": 4, "evidence_type": "POST_MATCH"
            },
            "scoreboard_checkpoints": [{"kills": 3, "deaths": 2, "assists": 4}],
            "events": [
                {"controlled_player_role": "KILLER", "attribution_status": "CONFIRMED"},
                {"controlled_player_role": "VICTIM", "attribution_status": "CONFIRMED"},
                {"controlled_player_role": "ASSISTANT", "attribution_status": "CONFIRMED"},
            ],
        }
        result = NAMESPACE["validate_replay_analysis"](data)
        self.assertEqual(result["status"], "PARTIAL")
        self.assertEqual(result["unattributed_kda"], {"kills": 2, "deaths": 1, "assists": 3})

    def test_post_match_evidence_must_be_explicit(self):
        data = {
            "final_scoreboard": {"kills": 0, "deaths": 0, "assists": 0, "evidence": "Final scoreboard"},
            "scoreboard_checkpoints": [{"kills": 0, "deaths": 0, "assists": 0}],
            "events": [],
        }
        result = NAMESPACE["validate_replay_analysis"](data)
        self.assertEqual(result["status"], "PARTIAL")
        self.assertFalse(result["final_post_match_kda_confirmed"])

    def test_merge_deduplicates_first_pass_events(self):
        first = [{"video_time": "01:00", "victim": "Yue", "controlled_player_role": "KILLER"}]
        extra = [
            {"video_time": "01:00", "victim": "Yue", "controlled_player_role": "KILLER"},
            {"video_time": "02:00", "victim": "Yorn", "controlled_player_role": "ASSISTANT"},
        ]
        merged = NAMESPACE["merge_additional_events"](first, extra)
        self.assertEqual(len(merged), 2)
        self.assertEqual(merged[1]["victim"], "Yorn")


if __name__ == "__main__":
    unittest.main()
