"""Pin the original v2.0.0 bindings. Extend this list only after reviewing a migration."""
import hashlib
import json
from pathlib import Path
from question_ids import identities

WEB = Path(__file__).parent
BASELINE = {
    "calculus": "617c642eb0559b9041a18a437aff00ee1b5153e5dfa1fbc029d4a65b0353a5c0",
    "linalg": "4fa74080c492652667bddf58e1bdc5181d3f24f92ac3b6e91bd49ac20d1f1889"
}


def baseline_id(course, key):
    if course == "linalg":
        return key in {f"LA-{i:03d}" for i in range(1,101)}
    return key in ORIGINAL_CALCULUS_IDS


ORIGINAL_CALCULUS_IDS = set((WEB / "calculus-v2.ids").read_text().splitlines())
for course, name in [("calculus", "custom-quiz-data"), ("linalg", "linalg-custom-quiz-data")]:
    rows = json.loads((WEB / f"{course}-ids.json").read_text())
    original = "\n".join(f"{k}:{v}" for k,v in sorted(rows.items()) if baseline_id(course,k))
    if hashlib.sha256(original.encode()).hexdigest() != BASELINE[course]:
        raise SystemExit(f"{course} v2 identity changed; review retirement or migration first")
    bank = json.loads((WEB / f"{name}.json").read_text(encoding="utf8"))
    resolve = identities(course)
    for question in reversed(bank):
        if resolve(question["prompt"]) != question["id"]:
            raise SystemExit("Mismatched old question "+question["id"])
    print(course, len(bank), "identities preserved after reordering")
