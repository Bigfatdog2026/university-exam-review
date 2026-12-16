"""Pack a single static build. Fail closed on missing files or browser tests."""
from functools import partial
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
import json
import os
from pathlib import Path
import subprocess
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SITE = ROOT / "web/site"
TESTS = {
    "verify.cjs": "visited: 671",
    "verify-loading.cjs": "Loading and interaction budgets passed",
    "verify-header.cjs": "Theme, navigation and backup round trip OK",
    "verify-c.cjs": "Clipboard round trips passed: 68",
    "verify-review.cjs": "Review checks passed:",
}


def manifest(folder):
    return {p.relative_to(folder).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in sorted(folder.rglob("*")) if p.is_file()}


class SiteHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def browser_checks(base):
    print("Checking", base, flush=True)
    env = dict(os.environ, SITE_URL=base)
    for test, marker in TESTS.items():
        script = ROOT / "web/learning" / test
        if not script.is_file():
            raise SystemExit(f"Missing test: {test}")
        run = subprocess.run(["node", str(script)], env=env, stdout=subprocess.PIPE,
                             text=True, encoding="utf8", timeout=180)
        print(run.stdout, flush=True)
        if run.returncode:
            raise SystemExit(f"{test} browser or test process failed ({run.returncode})")
        if not run.stdout.strip():
            raise SystemExit(f"{test} produced no output")
        if marker not in run.stdout or "SKIP" in run.stdout.upper():
            raise SystemExit(f"{test} skipped or did not complete the expected checks")


def main():
    subprocess.run(['node', str(ROOT / 'web/check-split.cjs')], check=True)
    before = manifest(SITE)
    chunks = json.loads((SITE / "perf-manifest.json").read_text(encoding="utf8"))
    for name, chunk in chunks.items():
        if before.get(chunk["file"]) != chunk["sha256"]:
            raise SystemExit("Content hash mismatch for " + name)
    for course in ["calculus", "linalg"]:
        for kind, budget in [("directory", 45_000), ("search", 150_000), ("quiz", 30_000)]:
            name = course + "-" + kind
            size = chunks[name]["gzip"]
            print(name, size, "/", budget, "gzip bytes")
            if size > budget:
                raise SystemExit(name + " exceeded its compressed asset budget")
    if not {"index.html", "learn.html", ".nojekyll", "c/index.html", "c-toolchain.js"} <= before.keys():
        raise SystemExit("Missing site build")
    if any(name.endswith("sync.js") for name in before):
        raise SystemExit("Sync is disabled in static builds")
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        archive = Path(tmp) / "review-offline.zip"
        extracted = Path(tmp) / "offline" / "university-exam-review"
        with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED) as bundle:
            for name in before:
                bundle.write(SITE / name, name)
        print('Offline zip bytes', archive.stat().st_size, flush=True)
        if archive.stat().st_size > 25_054_363 * 1.05:
            raise SystemExit('Offline ZIP exceeds local pre-split build by over 5%, review asset duplication')
        with zipfile.ZipFile(archive) as bundle:
            bundle.extractall(extracted)
        if manifest(extracted) != before:
            raise SystemExit("Extracted file hashes differ")
        browser_checks(extracted.as_uri()+"/")
        # Same directory depth as GitHub Pages. Root-relative URLs must fail.
        handler = partial(SiteHandler, directory=str(extracted.parent))
        with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            thread = Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                browser_checks(f"http://127.0.0.1:{server.server_port}/{extracted.name}/")
            finally:
                server.shutdown()
                thread.join()
        if manifest(SITE) != before:
            raise SystemExit("Static build changed during testing")
        archive.replace(ROOT / archive.name)
        (ROOT / "review-sha256.json").write_text(json.dumps(before, indent=2), encoding="utf8")
        print("Verified", len(before), "files against extracted offline ZIP")


if __name__ == "__main__":
    main()
