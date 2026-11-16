"""Cross-case consistency checks for the Gemini Live Draft benchmark suite."""
import argparse
import json
from pathlib import Path

def evaluate(baseline1, baseline2, swapped, sparse):
    cases = {"baseline1": baseline1, "baseline2": baseline2, "swapped": swapped, "sparse": sparse}
    errors = []
    for name, result in cases.items():
        if not isinstance(result, dict) or result.get("ok") is not True:
            errors.append(name + "_not_validated")
    if errors:
        return {"ok": False, "errors": errors}

    a = baseline1["response"]
    b = baseline2["response"]
    s = swapped["response"]
    p = sparse["response"]

    if a.get("advantage") != b.get("advantage"):
        errors.append("baseline_verdict_not_stable")
    rank = {"low": 0, "medium": 1, "high": 2}
    if abs(rank.get(a.get("confidence"), 0) - rank.get(b.get("confidence"), 0)) > 1:
        errors.append("baseline_confidence_unstable")

    inverse = {
        "our_team": "enemy_team",
        "enemy_team": "our_team",
        "even": "even",
        "insufficient_data": "insufficient_data",
    }
    if s.get("advantage") != inverse.get(a.get("advantage")):
        errors.append("side_swap_verdict_not_consistent")

    if p.get("advantage") != "insufficient_data" or p.get("confidence") != "low":
        errors.append("sparse_case_not_conservative")

    return {
        "ok": not errors,
        "errors": errors,
        "baseline": {"advantage": a.get("advantage"), "confidence": a.get("confidence")},
        "baseline_repeat": {"advantage": b.get("advantage"), "confidence": b.get("confidence")},
        "swapped": {"advantage": s.get("advantage"), "confidence": s.get("confidence")},
        "sparse": {"advantage": p.get("advantage"), "confidence": p.get("confidence")},
    }

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--baseline1", required=True)
    parser.add_argument("--baseline2", required=True)
    parser.add_argument("--swapped", required=True)
    parser.add_argument("--sparse", required=True)
    parser.add_argument("--output", default="benchmark-suite-summary.json")
    args = parser.parse_args()
    results = [json.loads(Path(path).read_text(encoding="utf-8")) for path in (args.baseline1,args.baseline2,args.swapped,args.sparse)]
    summary = evaluate(*results)
    Path(args.output).write_text(json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    if not summary["ok"]:
        raise SystemExit(2)

if __name__ == "__main__":
    main()
