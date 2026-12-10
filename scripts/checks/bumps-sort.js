// The Servers page, Discover tab (the check navigates there itself, so it runs
// through runcheck.sh from Home like every other check):
//   bash scripts/runcheck.sh bumps-sort
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (let i = 0; i < 150 && !(window.__vicem && document.querySelector('.vm-topbar-item, .vm-nav-item')); i++) await sleep(100);
  [...document.querySelectorAll('.vm-topbar-item, .vm-nav-item')].find((x) => x.title === 'Servers').click();
  let sel;
  for (let i = 0; i < 50 && !(sel = document.querySelector('.vm-servers-toolbar select.vm-select')); i++) await sleep(100);
  if (!sel) return ['FAIL the Servers toolbar never appeared'];
  const opts = [...sel.options].map((o) => o.value);
  if (!opts.includes('bumps')) return ['FAIL no bumps sort option'];
  sel.value = 'bumps';
  sel.dispatchEvent(new Event('change', { bubbles: true }));
  await new Promise((r) => setTimeout(r, 600));
  const names = [...document.querySelectorAll('.vm-srv-row .vm-srv-name-text')].map((e) => e.textContent);
  const marks = [...document.querySelectorAll('.vm-srv-row .vm-bump-mark')].map((e) => e.textContent);
  return [
    `${names[0] === 'Port Gellhorn MilSim' ? 'PASS' : 'FAIL'} sorts by 24h bumps (first: ${names[0]})`,
    `${marks.length >= 8 && marks.length <= 11 ? 'PASS' : 'FAIL'} marked rows: ${marks.length} (${marks.join(' ')})`,
  ];
})()
