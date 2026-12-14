"""Fetch just the CC0 notes used by the score. The game never needs the source samples."""
import concurrent.futures
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import urllib.parse

NOTES = json.loads(Path(__file__).with_name("notes.json").read_text())
REMOTE = "https://raw.githubusercontent.com/sgossner/VSCO-2-CE/440300901dfe9275fd84e0b7763af1f8443ae62e/"


def fetch(item):
    path, sha, local = item
    if not local.exists():
        data = subprocess.check_output(["curl", "--fail", "--silent", "--show-error", "--retry", "3",
                                        "--max-time", "50", REMOTE + urllib.parse.quote(path)])
    else:
        data = local.read_bytes()
    actual = hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()
    if actual != sha:
        raise ValueError(f"Unexpected sample contents for {path}")
    if not local.exists():
        local.write_bytes(data)


if __name__ == "__main__":
    root = Path(sys.argv[1])
    root.mkdir(exist_ok=True, parents=True)
    jobs = [(path, digest, root / f"{family}-{key}.wav")
            for family, pitches in NOTES.items() for key, (path, digest) in pitches.items()]
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        list(pool.map(fetch, jobs))
    print(f"Verified {len(jobs)} VSCO 2 Community Edition notes.")
