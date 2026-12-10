"""logstats.py — read a victory run log the way vicem-runtime's parser will.

Strips the tracing colours and prints the numbers the telemetry parser
extracts: the WARN/ERROR counts, the memory peaks, the fps range, the
texture queue, the pipeline waits, the story-load marker, the exit line.
Used to pin the parser tests to the real logs and to read a run by hand.

    python scripts/logstats.py D:/path/to/run.log
"""
import re
import sys

ANSI = re.compile(r'\x1b\[[0-9;]*m')
FPS = re.compile(r'(\d+\.\d+) fps, (\d+\.\d+) ms/frame')
WAIT = re.compile(r'waited_ms=(\d+)')


def ints(lines, pattern):
    out = []
    for line in lines:
        m = re.search(pattern, line)
        if m:
            out.append(int(m.group(1)))
    return out


def main(path):
    lines = [ANSI.sub('', l.rstrip('\n')) for l in open(path, encoding='utf-8', errors='replace')]
    mem = [l for l in lines if 'memory now:' in l]
    pm = [l for l in lines if 'process memory:' in l]
    tq = [l for l in lines if 'textures picked by index, the queue:' in l]
    fps = [FPS.search(l) for l in lines]
    fps = [m for m in fps if m]
    exits = [l for l in lines if re.fullmatch(r'exit=\d+', l)]
    mods = [l for l in lines if 'Mod ' in l and ' loaded (' in l]
    print(path, 'lines', len(lines))
    print('  WARN', sum(' WARN ' in l for l in lines),
          'ERROR', sum(' ERROR ' in l for l in lines),
          'first-chance', sum('first-chance exception' in l for l in lines),
          'device lost', sum('device lost' in l for l in lines))
    print('  exit', exits[-1] if exits else None,
          'story-load files', sum(('story000' in l or 'shared_minigame000' in l) for l in lines),
          'dstorage opens', sum('dstorage: file opened' in l for l in lines),
          'mod lines', len(mods))
    for m in mods:
        print('   ', m.split(' ', 1)[1][:120])
    print('  card used max', max(ints(mem, r"card's own (\d+) MB"), default=None),
          'budget', max(ints(mem, r'budget of (\d+) MB'), default=None),
          'shared max', max(ints(mem, r'shared with the card (\d+) MB'), default=None),
          'committed max', max(ints(mem, r'committed (\d+) MB'), default=None))
    print('  private max', max(ints(pm, r'process memory: (\d+) MB private'), default=None),
          'resident max', max(ints(pm, r'\((\d+) MB in memory\)'), default=None),
          'pc free min', min(ints(pm, r'the PC has (\d+) MB free'), default=None))
    if fps:
        print('  fps lines', len(fps), 'min', min(float(m.group(1)) for m in fps),
              'max', max(float(m.group(1)) for m in fps),
              'frame ms max', max(float(m.group(2)) for m in fps))
    print('  texture slots max', max(ints(tq, r'queue: (\d+) slots'), default=None),
          'due max', max(ints(tq, r'(\d+) of them due'), default=None))
    w = [int(m.group(1)) for l in lines for m in [WAIT.search(l)] if m]
    print('  pipeline waits', len(w), 'max ms', max(w) if w else None)


if __name__ == '__main__':
    for p in sys.argv[1:]:
        main(p)
