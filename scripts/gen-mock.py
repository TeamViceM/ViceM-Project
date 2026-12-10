"""gen-mock.py — writes the Rust side's seed JSON from the TS seeds, so the
two sides share one truth by construction. Needs vite on 1420 and a browser
to evaluate in (the seed modules import React hooks and localStorage, which
Node cannot run): the headless 9224, or VICEM_CDP=… .
    python scripts/gen-mock.py
Writes crates/vicem-core/src/mock/{servers,events,players,news,friends,presence}.json.
Run it again whenever a seed changes (mockServers / eventSeeds / mockPlayers /
mockAchievements); the Rust side embeds the files at build time."""
import json, os, sys, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.stdout.reconfigure(encoding="utf-8")
from cdp import pick_page, CDP  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "crates", "vicem-core", "src", "mock")
os.makedirs(OUT, exist_ok=True)
cdp = CDP(pick_page()["webSocketDebuggerUrl"])


def ev(expr):
    r = cdp.cmd("Runtime.evaluate", expression=expr, returnByValue=True, awaitPromise=True)
    if "exceptionDetails" in r:
        raise SystemExit(r["exceptionDetails"])
    return r["result"].get("value")


cdp.cmd("Page.navigate", url="http://localhost:1420/")
time.sleep(2.5)
# the live modules — Vite serves them; the page's own instances are the truth
DUMP = r"""(async () => {
  const s = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await s(100);
  const servers = await import('/src/data/mockServers.ts');
  const events = await import('/src/data/eventSeeds.ts');
  const posts = await import('/src/data/postSeeds.ts');
  const players = await import('/src/data/mockPlayers.ts');
  const community = await import('/src/data/community.ts');
  // per-poll fields are the service's to stamp — never seeded
  const strip = (list) => list.map(({ playerHistory, events: _e, owner: _o, ...rest }) => rest);
  const roster = players.buildRoster(servers.MOCK_SERVERS, community.seededComments);
  return {
    servers: strip(servers.MOCK_SERVERS),
    events: events.SEEDS,
    posts: posts.POST_SEEDS,
    players: roster,
    news: servers.MOCK_NEWS,
    friends: players.SEED_FRIENDS,
    presence: players.SEED_PRESENCE,
  };
})()"""
data = ev(DUMP)
for name in ("servers", "events", "posts", "players", "news", "friends", "presence"):
    with open(os.path.join(OUT, f"{name}.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(data[name], f, indent=2, ensure_ascii=False)
        f.write("\n")
print(f"wrote {OUT}: " + ", ".join(f"{n}={len(data[n])}" for n in ("servers", "events", "posts", "players", "news", "friends", "presence")))
