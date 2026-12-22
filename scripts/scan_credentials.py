"""Local preflight over versioned and new non-ignored files. Never print matches."""
import pathlib
import re
import subprocess
import sys

patterns = (
    rb"-----BEGIN (?:OPENSSH |RSA |EC |DSA |ENCRYPTED )?PRIVATE KEY-----",
    rb"\b(?:gh[pousr]_[a-zA-Z0-9]{36,}|github_pat_[a-zA-Z0-9_]{50,}|AKIA[A-Z0-9]{16})\b",
    rb"\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{30,}|xox[baprs]-[A-Za-z0-9-]{20,})\b",
    rb"(?i)(?:password|api[_-]?key|access[_-]?token|client[_-]?secret)\s*[:=]\s*['\"][\w./+=-]{20,}['\"]",
)
checks = [re.compile(expr) for expr in patterns]
paths = subprocess.check_output(["git","ls-files","-co","--exclude-standard","-z"]).split(b"\0")
hits, count = 0, 0
for name in paths:
    if not name:
        continue
    path = pathlib.Path(name.decode("utf8"))
    if path.is_symlink() or not path.is_file():
        continue
    count += 1
    data = path.read_bytes()
    if any(check.search(data) for check in checks):
        print("Review potential credential in", path)
        hits += 1
print("Files scanned:", count, "flagged:", hits)
sys.exit(bool(hits))
