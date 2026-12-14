from collections import Counter
import json
from pathlib import Path
import re

import sympy as sp
from sympy.parsing.sympy_parser import parse_expr, standard_transformations, rationalize


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "custom-quiz-questions.txt"
SUPPLEMENT = ROOT / "custom-quiz-chapters-3-4.txt"
REFERENCE_BANK = ROOT / "custom-quiz-reference-3-4.txt"
TRANSFORM = standard_transformations + (rationalize,)
x, t, n, a, b, c, d = sp.symbols("x t n a b c d", real=True)


def limit(expr, var, point, direction="+-"):
    return sp.limit(expr, var, point, dir=direction)


def check(result, *residuals):
    if not all(sp.simplify(value) == 0 for value in residuals):
        raise ValueError(f"Nonzero residual: {residuals}")
    return result


NAMESPACE = {
    **{key: getattr(sp, key) for key in (
        "E", "oo", "pi", "sin", "cos", "tan", "asin", "acos", "atan", "exp", "log",
        "sqrt", "factorial", "solve", "sign", "series", "tanh", "cosh",
    )},
    "x": x, "t": t, "n": n, "a": a, "b": b, "c": c, "d": d,
    "L": limit, "D": sp.diff, "I": sp.integrate, "R": sp.Rational, "check": check,
    "len": len, "sum": sum, "max": max, "range": range,
}


def math(expression):
    # The expressions are repository-maintained test fixtures.
    return parse_expr(expression, local_dict=NAMESPACE, transformations=TRANSFORM)


def normalized(text):
    return re.sub(r"[\W_]+", "", text.lower())


def collect(source, explicit_kind=False):
    rows = []
    topic = ""
    for line in source.read_text(encoding="utf8").splitlines():
        if not line.strip():
            continue
        if line.startswith("@"):
            topic = line[1:]
            continue
        kind = None
        if explicit_kind:
            kind, line = line.split("|", 1)
            if kind not in {"choice", "fill", "written"}:
                raise ValueError(f"Invalid supplemental question type: {kind}")
        # An absolute value in TeX may contain pipes.
        level, title, rest = line.split("|", 2)
        chunks = re.split(r"\|(?![^$]*\$(?:[^$]*\$[^$]*\$)*[^$]*$)", rest)
        prompt, answer, solution, verify, *wrong = chunks
        rows.append(dict(topic=topic, level=int(level), title=title, prompt=prompt,
                         answer=answer, solution=solution, verify=verify, wrong=wrong, kind=kind))
    return rows


def main():
    original = collect(SOURCE)
    supplement = collect(SUPPLEMENT, explicit_kind=True)
    reference_bank = collect(REFERENCE_BANK, explicit_kind=True)
    rows = original + supplement + reference_bank
    note_path = ROOT.parent / "notes" / "calculus-exam-review-notes.md"
    notes = note_path.read_text(encoding="utf8")
    anchors = set(re.findall(r'<a name="([\w-]+)"></a>', notes))
    quotas = {}
    plan = (ROOT.parent / "docs" / "calculus" / "custom-quiz-plan.md").read_text(encoding="utf8")
    for match in re.finditer(r"\| ([a-z][\w-]+) \| (\d+) \| (\d+) \| (\d+) \|", plan):
        topic, *counts = match.groups()
        quotas[topic] = tuple(map(int, counts))
    from question_ids import identities
    resolve = identities("calculus")
    counts = Counter((row["topic"], row["level"]) for row in original)
    seen = set()
    issues = []
    bank = []
    for row in rows:
        topic, level, title = row["topic"], row["level"], row["title"]
        try:
            if topic not in anchors:
                raise ValueError("No corresponding notes anchor")
            if not row["solution"].strip():
                raise ValueError("Missing solution")
            key = normalized(row["prompt"])
            if key in seen:
                raise ValueError("Duplicate prompt")
            seen.add(key)
            row["id"] = resolve(row["prompt"])
            kind = row["kind"] or ("choice" if row["wrong"] else (
                "proof" if "证明" in row["prompt"] and row["prompt"].startswith(("证明", "构造", "设", "令", "若", "过", "对"))
                else "written" if title in {
                    "导数比振幅随靠近零点变大", "分段首项决定可导", "用差商辨别尖点阶数",
                    "变限积分与反函数的五阶导数", "积分尖点与单侧速度", "根据非零项求收敛半径",
                    "曲线两个分支上的截线数", "零点振荡经乘积变连续",
                }
                else "fill"
            ))
            if bool(row["wrong"]) != (kind == "choice"):
                raise ValueError("Only choice questions may have distractors")
            answer_text = row["answer"]
            numeric = re.fullmatch(r"[A-Za-z0-9_*/+()., -]+", answer_text)
            expected = math(answer_text) if numeric else None
            verified = math(row["verify"])
            if expected is not None and verified != expected and sp.simplify(verified - expected) != 0:
                raise ValueError(f"Expected {expected}, calculated {verified}")
            if expected is None and not isinstance(verified, (sp.Expr, int)):
                raise ValueError("The symbolic proof check did not yield an expression")
            options = []
            if kind == "choice":
                if expected is None:
                    raise ValueError("Choice requires a symbolic answer")
                distractors = [part.split(":", 1) for part in row["wrong"][0].split(";")]
                options = [(expected, "")] + [(math(value.strip()), reason) for value, reason in distractors]
                if len(options) != 4 or any(not reason.strip() for _, reason in options[1:]):
                    raise ValueError("Exactly three documented distractors required")
                for index, (value, _) in enumerate(options):
                    for previous, _ in options[:index]:
                        if value == previous or sp.simplify(value - previous) == 0:
                            raise ValueError("Equivalent choices")
            answer = "$" + sp.latex(expected) + "$" if expected is not None else row["answer"]
            bank.append({
                "id": row["id"], "topic": topic, "level": level, "title": title, "kind": kind,
                "prompt": row["prompt"], "answer": answer, "solution": row["solution"],
                "options": [{"text": "$" + sp.latex(value) + "$", "reason": reason} for value, reason in options],
            })
        except Exception as error:
            issues.append(f"{topic}/{title}: {error}")
    if len(quotas) != 32:
        issues.append("Missing quotas")
    for topic, expected in quotas.items():
        actual = tuple(counts[(topic, level)] for level in (1, 2, 3))
        if actual != expected:
            issues.append(f"{topic}: {actual} != {expected}")
    if len(original) != 150:
        issues.append(f"Expected 150 original questions, got {len(original)}")
    if Counter(row["kind"] for row in supplement) != {"choice": 10, "fill": 10, "written": 10}:
        issues.append("Expected 10 supplemental questions of each type")
    if Counter(row["kind"] for row in reference_bank) != {"choice": 40, "fill": 40, "written": 40}:
        issues.append("Expected 40 reference-based questions of each type")
    if issues:
        raise SystemExit("\n".join(issues))
    (ROOT / "custom-quiz-data.json").write_text(json.dumps(bank, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    print(f"{len(bank)} questions. Levels {dict(Counter(row['level'] for row in bank))}. "
          f"Types {dict(Counter(row['kind'] for row in bank))}. "
          "0 repeated prompts, 0 conflicting options, 0 empty solutions, 0 failed checks.")


if __name__ == "__main__":
    main()
