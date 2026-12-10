#!/usr/bin/env bash
# runcheck.sh — for each check script (scripts/checks/*.js): reload the app,
# wait for it to mount, run the check, print a PASS/FAIL count plus the
# failures. Every check starts from a freshly loaded Home (a previous check's
# page/shell state must not leak into the next one).
# Usage: scripts/runcheck.sh appearance-tokens [topbar ...]
# Env:   VICEM_CDP=http://127.0.0.1:9224  (default 9222)
set -u
cd "$(dirname "$0")/.." || exit 1
for c in "$@"; do
  # the window's own viewport (cdp.py clears any --size override on exit, so
  # an earlier probe never sizes this run)
  # MSYS_NO_PATHCONV: Git Bash turns a bare `/` argument into its own root
  # (C:/Program Files/Git/) — the page only mounted by the SPA fallback's luck
  MSYS_NO_PATHCONV=1 python scripts/cdp.py --goto / --eval "(async()=>{const s=(ms)=>new Promise(r=>setTimeout(r,ms)); for(let i=0;i<150&&!(window.__vicem&&document.querySelector('.vm-topbar-item, .vm-nav-item'));i++) await s(100); await s(300); return 'mounted'})()" > /dev/null
  # --eval-file: cdp.py reads the script itself — as an argument it was
  # capped by the Windows command line (~32K chars, events.js outgrew it).
  # checklines.py parses the JSON the check returned: a message holding a
  # double quote would split into fragments under a plain grep.
  out=$(timeout 240 python scripts/cdp.py --eval-file "scripts/checks/$c.js" 2>&1 | python scripts/checklines.py)
  if [ -z "$out" ]; then echo "$c: NO OUTPUT (not mounted? check threw?)"; continue; fi
  echo "$c: $(echo "$out" | grep -c '^PASS') PASS $(echo "$out" | grep -c '^FAIL') FAIL $(echo "$out" | grep -c '^SKIP') SKIP"
  echo "$out" | grep -E '^(FAIL|SKIP)'
  # a check that returned nothing line-shaped (a traceback) shows its first lines
  if ! echo "$out" | grep -qE "^(PASS|FAIL|SKIP)"; then echo "$out" | head -14; fi
done
