# ViceM — the partner hand-off

How a player joins your client's session from ViceM, with no shared code.
ViceM writes one small file; your in-game client reads it once at start and
may write one back. Two text files, nothing else.

## The folder

    %LOCALAPPDATA%\ViceM\partner\

The same whoever runs, whatever ViceM's own folders are. The environment
variable `VICEM_PARTNER_DIR` overrides it (both sides honour it — that is how
tests point at a scratch folder).

## session.txt — ViceM writes it, your client reads it at start

    v=1
    server=their-vps.example:30120
    code=K7QM2X
    name=Nova
    expires=2026-12-09T19:40:00Z

- Read it **once, when your client starts.** Split each line at the FIRST `=`.
- Skip keys you do not know — fields can be added without breaking you.
- `server` is always `host:port`, the port filled in. The transport is yours.
- `code` is the session code exactly as the player typed it. It may be empty
  (they connected to an address with no code). What it means on your server
  is yours: ViceM mints nothing and checks only its shape.
- `name` is the player's handle, for you to show.
- `expires` is UTC. Past it, ignore the file.
- `v` is the version; this is version 1. Refuse any other.

**ViceM deletes this file** the moment your client reports `in_session`, or
after ten minutes, or when the player leaves ViceM's side — so a stale file
never joins by accident on a later start. If the file is not there, the
player is not joining: stay as you are.

## status.txt — your client writes it, ViceM reads it (optional, once a second)

    v=1
    state=in_session
    players=2
    detail=

Write it with a temporary file and a rename, so a reader never sees half of
it. `state` is one of:

    connecting   you read the hand-off and are reaching the server
    connected    you reached the server, not the session yet
    in_session   in the session (send `players` with it)
    left         the player left (your last line — then stop writing)
    failed       you could not join (put the reason in `detail`)

ViceM treats five seconds of silence as "the game stopped reporting", so keep
writing once a second while the session lasts — it watches the file's write
time, so a file left as it is reads as silence, whatever it says. **Write it
only after you have read `session.txt`**: ViceM clears the file when the
player connects. Do not keep `status.txt` open between writes — on Windows a
program holding it open blocks the swap (write, close, wait a second).

## Try it

`read_session.c` and `read_session.lua` read the hand-off; `write_status.c`
and `write_status.lua` write a status. `try-it/build-and-run.cmd` compiles
and runs both readers against `sample/` (Windows; a C compiler and `lua` on
the PATH). Free to paste; no licence strings attached.

The order, end to end: the player types a code in ViceM → ViceM writes
`session.txt` → your client starts, reads it, joins → your client writes
`status.txt` → ViceM deletes `session.txt` and shows the session.
