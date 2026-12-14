import json, gzip, os
from pathlib import Path
from datetime import datetime, timezone


def now():
    return datetime.now(timezone.utc).isoformat()


def read(path, default=None):
    p = Path(path)
    if not p.exists():
        return default
    return json.loads(
        gzip.decompress(p.read_bytes()) if p.suffix == ".gz" else p.read_bytes()
    )


def save(path, data):
    p = Path(path)
    p.parent.mkdir(exist_ok=True, parents=True)
    b = json.dumps(
        data, ensure_ascii=False, allow_nan=False, separators=(",", ":")
    ).encode()
    if p.suffix == ".gz":
        b = gzip.compress(b, compresslevel=5, mtime=0)
    if p.exists() and p.read_bytes() == b:
        return
    tmp = p.with_suffix(".tmp")
    tmp.write_bytes(b)
    os.replace(tmp, p)


def folder(m):
    return Path("data") / m.lower()


def history(m, t):
    return folder(m) / "history" / (t + ".json.gz")


def eligible(r):
    return (
        r.get("score") != None
        and r["score"] >= 60
        and r["scores"][1][3] < 80
        and not any(r.get(k) for k in ["halted", "watch", "stale"])
    )
