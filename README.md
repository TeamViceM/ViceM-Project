# ViceM

A launcher for GTA VI multiplayer, built interface-first: the whole experience
exists and runs today against a local mock service, so a real backend slots in
behind one seam instead of being scrambled together on launch day.

ViceM is an independent community project, not affiliated with Rockstar Games.
It contains no code taken from any GPL project.

## Live showcase (preview)
https://www.youtube.com/watch?v=I1jo9uPKFog

## What is here

    apps/launcher/            the interface — React 18 + TypeScript (Vite)
      src-tauri/              the desktop window (Tauri 2; needs a Rust toolchain)
    crates/
      vicem-core              the game-agnostic heart: the wire types and the mock brain
      vicem-host              the whole service behind one router (axum)
      vicem-masterlist        serves that router over HTTP
      vicem-runtime           the compat-layer runtime: catalog, build, launch, telemetry
      vicem-sixm              ViceM's plugin inside the game process
      vicem-world             the read-only map-query service
    partner/session-handoff/  the join-by-code contract, with reference readers in C and Lua
    scripts/                  the check suite and the development tools

## Run it

    cd apps/launcher
    pnpm install
    pnpm dev          # the interface at http://localhost:1420, with the service behind it

Local configuration: copy `apps/launcher/.env.example` to `.env.local` (which is
never committed) and fill in the two paths. Without it the launcher uses
`%LOCALAPPDATA%\ViceM` and asks for the game folder in Settings.

## Where the real backend goes

The interface talks to exactly one module — `apps/launcher/src/data/dataSource.ts`
(the `DataSource` interface, and `creatorBackend` beside it). Today a local Rust
service answers behind it. To go live, implement the same calls against the real
backend and change nothing else: no screen changes.

### The routes the interface already calls

    GET    /health                         { ok: true }
    GET    /v1/status                      the service as it sees itself
    GET    /v1/servers                     the masterlist
    POST   /v1/servers/query               open a query; read it with
    GET    /v1/servers/query/{id}          batches as servers answer; close it with
    DELETE /v1/servers/query/{id}
    POST   /v1/servers/ping                one server's ping
    GET    /v1/news                        the platform's posts
    GET    /v1/players/{id}                the record behind a player reference
    POST   /v1/presence                    who is where, by ids
    GET    /v1/runtime                     the runtime manager's status
    POST   /v1/runtime/*                  install, preflight, launch, stop, build, pre-warm
    POST   /v1/session/handshake|beat|leave  a game session's life
    GET    /v1/sessions                    every session the server knows
    GET    /v1/partner/session             the partner hand-off (join by code)
    POST   /v1/partner/join|leave
    GET    /v1/store   PUT|DELETE /v1/store/{key}   the player's own settings

The wire is camelCase JSON; the TypeScript types in `apps/launcher/src/types/`
are the contract, mirrored field for field by the Rust structs in `vicem-core`.

### The creator program — the contract to implement

`apps/launcher/src/data/creatorBackend.ts` is the hand-off: one interface of
twelve calls (apply, withdraw, review, search players, grant a creator, the
creator's servers), each documented with its request and its answer, and — at the
top of the file — the list of what only a real backend can decide: identity, the
real hours and bans, who may review, name and address uniqueness, rate limits,
what a deleted server keeps. The file holds the mock implementation too: replace
it with yours.

Four things the file does not say:

- **Where it plugs in.** `dataSource.ts` builds the one instance
  (`localCreatorBackend(...)` today). Yours takes its place there; no screen
  talks to the mock directly.
- **A listing that was just created has no facts yet.** The form supplies the
  name, category, address, player cap, language, tags, the owner's bullets and
  rules — nothing measured. `players`, `ping`, `uptime30d`, `hoursPlayed30d` and
  `downloadMb` are zero, and `region` is empty: the screens print "new" and `—`
  for those and print no region. The masterlist fills them the first time it
  asks the server.
- **The seam's local merge goes with the mock.** In `dataSource.ts`, the block
  under the comment "Servers created on this device" adds what was created in
  this launcher to what the service answers — the list, a query's last batch,
  the shared cache, the owners' records. A real backend's list already holds
  those servers: delete that block together with the mock — and with it the
  `seedCreatorApplications()` line in `seedStores` (`dataSource.ts`, called at
  boot from `main.tsx`), which is the mock's three waiting applications.
- **Who is asking, and who is staff.** The mock keeps one local profile, and
  every call of the contract is "as the signed-in player". `isStaff` and the
  "view as" row at the foot of the Create page exist in development builds
  only; in a release build the role comes from the account.

## What is a mock today

- the masterlist and its live numbers (a local simulation)
- sessions and presence
- the player's own stores (a file under the launcher's home)
- the creator program (the launcher's own storage)

Everything the interface shows as a fact is a fact; everything that is simulated
is labelled as mock in the interface itself.

## The checks

    scripts/suite.sh      # every check, the pixel probes and the layout audit
                          # (a headless Chrome on port 9224; see scripts/runcheck.sh)

Each check is one file under `scripts/checks/` and prints PASS/FAIL lines.

## Licence

AGPL-3.0-or-later. ViceM is free software: you can redistribute it and/or
modify it under the terms of the GNU Affero General Public License as published
by the Free Software Foundation, either version 3 of the License, or (at your
option) any later version. The licence is `LICENSE` at the root; the manifests
carry the same identifier.

It covers everything in this repository, `partner/session-handoff/` included.

What that means here: anyone who runs a modified copy — offered as a network
service too — gives its users its source, and anything derived from this code
carries the same licence. That includes a backend built on the crates here: one
that is meant to stay closed is written fresh against the contracts, not
derived from them.

Not covered by it, each under its own terms: the dependencies; the fonts in
`apps/launcher/public/fonts` (Inter and Outfit, SIL Open Font License 1.1); and
the showcase placeholders (next section).

The program comes with no warranty; the licence says so in full.

## Third-party material

The showcase pictures are placeholders (see `apps/launcher/public/showcase/README.md`
for each one's source and licence). Replace them with real server media before
any public build.
