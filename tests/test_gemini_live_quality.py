import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from gemini_live_quality import validate_response

CONTEXT = {
    "our_team": [{"hero":"Omen"},{"hero":"Zephys"}],
    "enemy_team": [{"hero":"Riktor"},{"hero":"Krixi"}],
    "heroes": [
        {"hero":"Omen","name_th":"โอเมน","team":"our_team","lanes":["slayer"]},
        {"hero":"Zephys","team":"our_team","lanes":["jungle"]},
        {"hero":"Riktor","name_th":"ริคเตอร์","team":"enemy_team","lanes":["slayer"]},
    ],
}

def good():
    return {
        "advantage":"insufficient_data","confidence":"low",
        "verdict_reason":["ข้อมูลสกิลยังไม่ครบ จึงยังสรุปความได้เปรียบไม่ได้"],
        "strengths":["Omen ใช้สกิล 1 ดึงศัตรูและเปิดจังหวะให้ทีมได้"],
        "risks":["Riktor มีสกิลที่เปลี่ยนผลตามพื้นที่"],
        "combos":[],
        "counterplay":["เว้นระยะจาก Riktor และรอให้เขาใช้สกิล 2 ก่อนเข้าปะทะ"],
        "game_plan":{"early":"Omen เน้นยืนเลนและสะสมค่าติดตัว","mid":"Zephys มองหาจังหวะเข้าถึงแนวหลัง","late":"รอข้อมูลทีมให้ครบก่อนกำหนดจังหวะไฟต์"},
        "data_gaps":["ยังไม่มีข้อมูลสกิลของฮีโร่บางตัว"],
    }

class QualityValidationTests(unittest.TestCase):
    def test_accepts_grounded_thai_response(self):
        self.assertEqual(validate_response(good(), CONTEXT), [])

    def test_rejects_english_only_response(self):
        response = good()
        response["strengths"] = ["Omen has strong damage and mobility."]
        response["verdict_reason"] = ["The team data is incomplete."]
        response["risks"] = ["Riktor has strong terrain control."]
        response["counterplay"] = ["Wait for his second skill."]
        response["game_plan"] = {"early":"Farm safely","mid":"Group for objectives","late":"Protect the carry"}
        response["data_gaps"] = ["Missing hero skills"]
        self.assertIn("not_thai_dominant", validate_response(response, CONTEXT))

    def test_rejects_enemy_hero_in_our_combo(self):
        response = good()
        response["combos"] = ["Omen + Riktor เปิดคอมโบควบคุมศัตรู"]
        self.assertIn("enemy_hero_in_our_combos", validate_response(response, CONTEXT))

    def test_rejects_enemy_hero_as_our_strength(self):
        response = good()
        response["strengths"] = ["Riktor ใช้สกิล 2 ป้องกันทีมเราได้"]
        self.assertIn("enemy_hero_in_our_strengths", validate_response(response, CONTEXT))

    def test_rejects_missing_required_field_and_wrong_types(self):
        response = good()
        del response["data_gaps"]
        self.assertTrue(any(x.startswith("missing_fields:") for x in validate_response(response, CONTEXT)))
        response = good()
        response["combos"] = "ไม่มีคอมโบ"
        self.assertIn("invalid_array:combos", validate_response(response, CONTEXT))

    def test_rejects_high_confidence_when_data_is_insufficient(self):
        response = good()
        response["confidence"] = "high"
        self.assertIn("insufficient_data_requires_low_confidence", validate_response(response, CONTEXT))

    def test_requires_data_gaps_when_verdict_is_insufficient(self):
        response = good()
        response["data_gaps"] = []
        self.assertIn("insufficient_data_requires_data_gaps", validate_response(response, CONTEXT))

    def test_rejects_unsupported_intensity_claim(self):
        response = good()
        response["strengths"] = ["Omen มีความคล่องตัวสูงจากสกิลของเขา"]
        self.assertIn("unsupported_intensity_claim", validate_response(response, CONTEXT))

    def test_rejects_combo_with_only_one_ally(self):
        response = good()
        response["combos"] = ["Omen ใช้สกิล 3 เปิดจังหวะ"]
        self.assertIn("combo_missing_two_our_heroes", validate_response(response, CONTEXT))

    def test_rejects_non_jungler_assigned_to_farm_jungle(self):
        response = good()
        response["game_plan"]["early"] = "Omen ฟาร์มป่าเพื่อเร่งเลเวล"
        self.assertIn("non_jungler_assigned_jungle_farm", validate_response(response, CONTEXT))

if __name__ == "__main__":
    unittest.main()
