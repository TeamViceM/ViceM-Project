// The store's write-through (data/storage.ts): the cache at once, the file
// right after — and a second write to the SAME key made while the first is on
// its way must land too, the later one last. (A pass deleted its key from the
// queue whatever was queued there: the newer write left with the older one and
// never reached the file — it was there until the next reload, then gone.)
// Headless 9224 ONLY; it writes one key of its own and removes it.
(async () => {
  const v = window.__vicem;
  const out = [];
  try {
    const KEY = 'vicem.check.store-flush';
    // what a reload would see: the whole-store read the boot hydrates from
    const file = async () => {
      const all = await v.wire.get('/v1/store');
      return all && KEY in all ? JSON.stringify(all[KEY]) : 'absent';
    };
    await v.store.remove(KEY);
    await v.store.settled();
    for (let round = 1; round <= 4; round++) {
      v.store.put(KEY, { n: round * 10 });
      v.store.put(KEY, { n: round * 10 + 1 });
      await v.store.settled();
      out.push(`${(await file()) === JSON.stringify({ n: round * 10 + 1 }) ? 'PASS' : 'FAIL'} two writes to one key, the second on the first's heels — the file holds the later one (round ${round}: ${await file()})`);
    }
    v.store.put(KEY, { n: 1 });
    v.store.remove(KEY);
    await v.store.settled();
    out.push(`${(await file()) === 'absent' ? 'PASS' : 'FAIL'} a remove on a write's heels — the key is gone from the file (${await file()})`);
    v.store.remove(KEY);
    v.store.put(KEY, { n: 2 });
    await v.store.settled();
    out.push(`${(await file()) === JSON.stringify({ n: 2 }) ? 'PASS' : 'FAIL'} a write on a remove's heels — the file holds the write (${await file()})`);
  } catch (e) {
    out.push(`FAIL the check threw: ${e instanceof Error ? e.message : String(e)}`);
  } finally {
    await v.store.remove('vicem.check.store-flush');
    await v.store.settled();
  }
  return out;
})()
