"""Deterministic quality gates for Gemini Live Draft benchmark (stdlib only)."""
import re

REQUIRED = ["advantage","confidence","verdict_reason","strengths","risks","combos","counterplay","game_plan","data_gaps"]
ARRAY_FIELDS = ["verdict_reason","strengths","risks","combos","counterplay","data_gaps"]
VALID_ADVANTAGE = {"our_team","enemy_team","even","insufficient_data"}
VALID_CONFIDENCE = {"high","medium","low"}

def _team_names(context, key):
    raw = context.get(key, [])
    names = []
    if isinstance(raw, list):
        for item in raw:
            if isinstance(item, str):
                names.append(item)
            elif isinstance(item, dict):
                for field in ("hero", "name", "name_th"):
                    if isinstance(item.get(field), str):
                        names.append(item[field])
    heroes = context.get("heroes", [])
    if isinstance(heroes, list):
        for hero in heroes:
            if isinstance(hero, dict) and hero.get("team") == key:
                for field in ("hero", "name", "name_th"):
                    if isinstance(hero.get(field), str):
                        names.append(hero[field])
    return list(dict.fromkeys(n for n in names if n))

def _contains_name(text, name):
    if not name:
        return False
    if re.search(r"[A-Za-z]", name):
        return bool(re.search(r"(?<![A-Za-z0-9])" + re.escape(name) + r"(?![A-Za-z0-9])", text, re.I))
    return name in text

def validate_response(response, context):
    errors = []
    if not isinstance(response, dict):
        return ["function_arguments_not_object"]
    missing = [k for k in REQUIRED if k not in response]
    if missing:
        return ["missing_fields:" + ",".join(missing)]
    if response.get("advantage") not in VALID_ADVANTAGE:
        errors.append("invalid_advantage_enum")
    if response.get("confidence") not in VALID_CONFIDENCE:
        errors.append("invalid_confidence_enum")
    if response.get("advantage") == "insufficient_data" and response.get("confidence") != "low":
        errors.append("insufficient_data_requires_low_confidence")
    if response.get("advantage") == "insufficient_data" and isinstance(response.get("data_gaps"), list) and not response["data_gaps"]:
        errors.append("insufficient_data_requires_data_gaps")
    for field in ARRAY_FIELDS:
        value = response.get(field)
        if not isinstance(value, list) or any(not isinstance(x, str) or not x.strip() for x in value):
            errors.append("invalid_array:" + field)
    plan = response.get("game_plan")
    if not isinstance(plan, dict) or any(not isinstance(plan.get(k), str) or not plan[k].strip() for k in ("early","mid","late")):
        errors.append("invalid_game_plan")
        plan = {}
    prose = []
    for field in ARRAY_FIELDS:
        value = response.get(field)
        if isinstance(value, list):
            prose.extend(value)
    prose.extend(plan.values())
    joined = " ".join(x for x in prose if isinstance(x, str))
    thai_count = len(re.findall(r"[\u0E00-\u0E7F]", joined))
    latin_count = len(re.findall(r"[A-Za-z]", joined))
    if thai_count < 12 or thai_count / max(1, thai_count + latin_count) < 0.18:
        errors.append("not_thai_dominant")
    intensity_claim = re.compile(r"(?:ดาเมจ|ความเสียหาย|ความคล่องตัว|ความทนทาน|พลังโจมตี|ระยะเวลา|คูลดาวน์)[^。]{0,14}(?:สูง|มาก|นาน|รุนแรง|หนัก)|(?:high damage|very high|very strong|long duration|massive damage)", re.I)
    if intensity_claim.search(joined):
        errors.append("unsupported_intensity_claim")
    enemies = _team_names(context, "enemy_team")
    ours = _team_names(context, "our_team")
    combos = response.get("combos") if isinstance(response.get("combos"), list) else []
    strengths = response.get("strengths") if isinstance(response.get("strengths"), list) else []
    if any(isinstance(x, str) and any(_contains_name(x, n) for n in enemies) for x in combos):
        errors.append("enemy_hero_in_our_combos")
    if any(isinstance(x, str) and sum(_contains_name(x, n) for n in ours) < 2 for x in combos):
        errors.append("combo_missing_two_our_heroes")
    if any(isinstance(x, str) and any(_contains_name(x, n) for n in enemies) for x in strengths):
        errors.append("enemy_hero_in_our_strengths")
    plan_text = " ".join(str(plan.get(k, "")) for k in ("early", "mid", "late")) if isinstance(plan, dict) else ""
    own_plan_text = " ".join(strengths) + " " + plan_text
    if ours and not any(_contains_name(own_plan_text, n) for n in ours):
        errors.append("no_our_hero_grounding")
    heroes = context.get("heroes", [])
    jungle_farm = re.compile(r"(?:ฟาร์ม|เคลียร์)\s*(?:ป่า|Jungle)|Jungle\s*(?:farm|clear)", re.I)
    if isinstance(heroes, list):
        for hero in heroes:
            if not isinstance(hero, dict):
                continue
            name = hero.get("hero") or hero.get("name") or ""
            lanes = hero.get("lanes") or ([hero.get("lane")] if hero.get("lane") else [])
            if name and lanes and "jungle" not in [str(lane).lower() for lane in lanes]:
                if any(_contains_name(line, name) and jungle_farm.search(line) for line in prose):
                    errors.append("non_jungler_assigned_jungle_farm")
                    break
    return list(dict.fromkeys(errors))
