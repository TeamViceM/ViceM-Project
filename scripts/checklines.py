"""checklines.py — turn cdp.py's JSON output into one line per check result.

A check returns a list of strings (PASS/FAIL/SKIP + message); cdp.py prints it
JSON-encoded. Grepping the quoted strings out of that would split a message
holding a double quote into fragments, and the summary line would read
"1 onRow 1 pipsBefore". Parsing the JSON keeps every line whole. Anything that is
not JSON (a traceback, a bare string) is passed through unchanged.
"""
import json
import sys

sys.stdout.reconfigure(encoding="utf-8")
text = sys.stdin.read()
try:
    data = json.loads(text)
except ValueError:
    sys.stdout.write(text)
    sys.exit(0)
if isinstance(data, list):
    for line in data:
        print(line if isinstance(line, str) else json.dumps(line))
elif isinstance(data, dict):
    for k, v in data.items():
        print(f"{k}: {v}")
else:
    print(data)
