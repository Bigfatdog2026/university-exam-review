"""Published identities are independent of source order and display titles."""
from pathlib import Path
import hashlib
import json


def identities(course):
    registry = Path(__file__).with_name(course + "-ids.json")
    rows = json.loads(registry.read_text(encoding="utf8"), object_pairs_hook=list)
    by_digest = {digest: key for key, digest in rows if digest != "retired"}
    if len(dict(rows)) != len(rows) or len(by_digest) != sum(v != "retired" for _, v in rows):
        raise ValueError("Duplicate ID or prompt fingerprint")

    def resolve(prompt):
        digest = hashlib.sha256(prompt.encode()).hexdigest()
        if digest not in by_digest:
            raise ValueError(f"Unregistered prompt {digest}. Review the ID before publishing.")
        return by_digest[digest]

    return resolve
