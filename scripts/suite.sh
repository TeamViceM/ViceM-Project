#!/usr/bin/env bash
# suite.sh — the whole check suite: every scripts/checks/*.js through runcheck.sh,
# then the pixel/pointer probes, then the leak audit. Headless 9224 only; reset the
# headless profile to defaults first.
# The suite runs on its OWN store (scripts/suitestore.py): the player's keys are set
# aside first and put back on exit — the checks reset keys and save default settings.
set -u
export VICEM_CDP="${VICEM_CDP:-http://127.0.0.1:9224}" VICEM_CDP_TIMEOUT=300 PYTHONIOENCODING=utf-8
python scripts/suitestore.py save || exit 1
trap 'python scripts/suitestore.py restore' EXIT
JS="masterlist runtime store-flush session connect connect-dialog partner-session creator-program creator-staff events events-live bumps-sim bumps bumps-persist bumps-sort bumps-ui friends identity achievements achievements-reload announcements news servers-card servers-lightbox topbar rail-fit progression profile badges server-cards"
bash scripts/runcheck.sh $JS "$@"
echo "--- probes"
for p in events-pixels friends-pixels identity-pixels achievements-pixels servers-lightbox-input; do
  # the FAIL/SKIP lines, then the summary — a probe's failures would scroll
  # away with its crops under a plain `tail -2`
  out=$(PYTHONIOENCODING=utf-8 MSYS_NO_PATHCONV=1 python "scripts/checks/$p.py" 2>&1)
  echo "$out" | grep -E "^(FAIL|SKIP)" || true
  echo "$out" | tail -1
done
echo "--- leak audit"
PYTHONIOENCODING=utf-8 python scripts/leakaudit.py 2>&1 | tail -4
