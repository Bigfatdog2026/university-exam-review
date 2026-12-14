"""Verify authored questions and export the static bank."""
import ast
from collections import Counter
from itertools import combinations
import json
from pathlib import Path
import re

import sympy as sp

WEB = Path(__file__).resolve().parent
LEVEL3 = set("1.3 1.5 1.6 2.3 2.4 2.6 3.4 4.2 4.3 4.5 5.1 5.2 6.1 6.2 7.2 7.4 7.5 8.2 9.5 9.6".split())
t, x, y, z, a, b, c, d, n = sp.symbols("t x y z a b c d n", real=True)
M = sp.ImmutableMatrix


def spectrum(matrix):
    return tuple(sorted(matrix.eigenvals(multiple=True), key=sp.default_sort_key))


def inertia(matrix):
    values = spectrum(matrix)
    if any(value.is_real is not True or value.is_zero is None for value in values):
        raise ValueError("undetermined inertia")
    return sum(value.is_positive is True for value in values), sum(value.is_negative is True for value in values), sum(value == 0 for value in values)


def solve_system(matrix, rhs):
    answer, params = matrix.gauss_jordan_solve(rhs)
    return answer.subs(dict(zip(params, (t, x, y, z))))


def equality(left, right):
    if isinstance(left, sp.MatrixBase) or isinstance(right, sp.MatrixBase):
        return (isinstance(left, sp.MatrixBase) and isinstance(right, sp.MatrixBase) and left.shape == right.shape
                and all(equality(a, b) for a, b in zip(left, right)))
    if isinstance(left, (tuple, sp.Tuple)) or isinstance(right, (tuple, sp.Tuple)):
        return (isinstance(left, (tuple, sp.Tuple)) and isinstance(right, (tuple, sp.Tuple))
                and len(left) == len(right) and all(equality(a, b) for a, b in zip(left, right)))
    if isinstance(left, sp.Set) or isinstance(right, sp.Set):
        return isinstance(left, sp.Set) and isinstance(right, sp.Set) and left.symmetric_difference(right) == sp.S.EmptySet
    return sp.simplify(left - right) == 0


def cert(value, *pairs):
    if not pairs or not all(equality(left, right) for left, right in pairs):
        raise ValueError("symbolic identity or counterexample check failed")
    return value


def polynomial(matrix):
    poly = matrix.charpoly(t)
    return poly.as_expr().subs(poly.gen, t)


ENV = {
    "M": M, "V": lambda *values: M(values), "I": sp.eye, "J": sp.ones, "O": sp.zeros,
    "D": lambda A: A.det(), "inv": lambda A: A.inv(), "adj": lambda A: A.adjugate(),
    "rk": lambda A: A.rank(), "T": lambda A: A.T, "dot": lambda u, v: u.dot(v),
    "cross": lambda u, v: u.cross(v), "diag": sp.diag, "rref": lambda A: A.rref()[0],
    "ns": lambda A: tuple(A.nullspace()), "lin": solve_system, "first": lambda items: items[0], "slicevec": lambda A,j,k: A[:k, j],
    "orth": lambda *u: tuple(sp.GramSchmidt(u)), "norm": lambda u: sp.sqrt(u.dot(u)),
    "spc": spectrum, "posneg": inertia, "poly": polynomial,
    "roots": lambda expr: tuple(sorted(sp.solve(expr, t), key=sp.default_sort_key)),
    "coef": lambda expr, symbol, k: sp.expand(expr).coeff(symbol, k),
    "diff": sp.diff, "at": lambda expr, symbol, value: expr.subs(symbol, value),
    "tr": sp.trace, "sqrt": sp.sqrt, "R": sp.Rational, "factor": sp.factor,
    "simp": sp.simplify, "cert": cert, "F": sp.FiniteSet, "iv": sp.Interval.open,
    "oo": sp.oo, "t": t, "x": x, "y": y, "z": z, "a": a, "b": b, "c": c, "d": d, "n": n,
}


def expression(source):
    tree = ast.parse(source, mode="eval")
    nodes = (ast.Expression, ast.Call, ast.Name, ast.Load, ast.Constant, ast.List, ast.Tuple,
             ast.Subscript, ast.Starred, ast.BinOp, ast.UnaryOp, ast.Add, ast.Sub, ast.Mult, ast.Div, ast.Pow, ast.USub, ast.UAdd)
    for node in ast.walk(tree):
        if not isinstance(node, nodes) or isinstance(node, ast.Name) and node.id not in ENV:
            raise ValueError(f"unsupported expression: {source}")
        if isinstance(node, ast.Constant) and type(node.value) is not int:
            raise ValueError(f"use exact integers and rationals: {source}")
    return eval(compile(tree, "<authored answer certificate>", "eval"), {"__builtins__": {}}, ENV)


def latex(value):
    return sp.latex(value, mat_str="pmatrix", mat_delim="")


def main():
    notes = (WEB.parent / "notes/linear-algebra-review.md").read_text(encoding="utf8")
    topics = {section: anchor for anchor, section in re.findall(r'<a id="([\w-]+)"></a>\s*\n\s*### ([1-9]\.\d+)\s', notes)}
    expected_quotas = Counter((section, level) for section in topics for level in (1, 2, 3)
                              if level != 3 or section in LEVEL3)
    rows, seen, quota, errors = [], set(), Counter(), []
    from question_ids import identities
    resolve = identities("linalg")
    for line_number, line in enumerate((WEB / "linalg-questions.txt").read_text(encoding="utf-8-sig").splitlines(), 1):
        if not line or line.startswith("#"):
            continue
        try:
            section, level, kind, title, prompt, steps, expected, verification, *wrong = line.split("¦")
            level = int(level)
            if kind not in {"choice", "fill", "written", "proof"} or (section, level) not in expected_quotas:
                raise ValueError("invalid question classification")
            key = re.sub(r"\s+", "", prompt)
            if not prompt.strip() or key in seen:
                raise ValueError("empty or duplicated prompt")
            if not title.strip() or len(steps.split(" / ")) < 2 or any(not step.strip() for step in steps.split(" / ")):
                raise ValueError("missing title or stepwise solution")
            target = expression(expected)
            actual = expression(verification)
            if expected.strip() == verification.strip() or not equality(target, actual):
                raise ValueError(f"answer {target}, computed {actual}")
            options = []
            if kind == "choice":
                distractors = [part.split("~", 1) for part in wrong]
                if len(distractors) != 3 or any(not reason.strip() for _, reason in distractors):
                    raise ValueError("expected three explained distractors")
                values = [(target, "")] + [(expression(expr), reason) for expr, reason in distractors]
                if any(equality(left, right) for (left, _), (right, _) in combinations(values, 2)):
                    raise ValueError("equivalent options")
                options = [{"text": "$" + latex(value) + "$", "reason": reason} for value, reason in values]
            elif wrong:
                raise ValueError("unexpected distractors")
            rows.append(dict(id=resolve(prompt), section=section, topic=topics[section], conceptId=topics[section],
                             level=level, kind=kind, title=title, prompt=prompt, answer="$" + latex(target) + "$",
                             solution="\n\n".join(f"{i}. {step}" for i, step in enumerate(steps.split(" / "), 1)),
                             options=options))
            quota[section, level] += 1
            seen.add(key)
        except Exception as exc:
            errors.append(f"Line {line_number}: {exc}")
    if quota != expected_quotas:
        errors.append(f"Missing quotas: {expected_quotas - quota}; excess: {quota - expected_quotas}")
    if len(rows) != 100:
        errors.append(f"Expected 100 questions; verified {len(rows)}")
    if errors:
        raise SystemExit("\n".join(errors))
    (WEB / "linalg-custom-quiz-data.json").write_text(json.dumps(rows, ensure_ascii=False, indent=2) + "\n", encoding="utf8")
    print(f"100/100 verified. Levels {dict(sorted(Counter(q['level'] for q in rows).items()))}. "
          f"Types {dict(Counter(q['kind'] for q in rows))}. "
          "0 duplicate prompts, 0 equivalent options, 0 empty solutions, 0 failed checks.")


if __name__ == "__main__":
    main()
