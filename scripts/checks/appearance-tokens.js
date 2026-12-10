// The token audit: grades/ribbons/on-accent/ambient/font sizes exist as
// tokens AND the default theme renders exactly as before.
(async () => {
  const cs = getComputedStyle(document.documentElement);
  const tok = (n) => cs.getPropertyValue(n).trim();
  // var() substitution leaves stray whitespace inside calc() — compare normalized
  const norm = (s) => s.replace(/\s+/g, ' ').trim();
  const t = (name, ok) => `${ok ? 'PASS' : 'FAIL'} ${name}`;
  // render a ribbon + microlabel + primary button and read their colors
  const host = document.createElement('div');
  host.innerHTML = '<span class="vm-ribbon vm-ribbon-legendary"></span><span class="vm-microlabel vm-microlabel-legendary"></span><button class="vm-btn vm-btn-primary"></button>';
  document.body.appendChild(host);
  const [ribbon, micro, btn] = host.children;
  const out = [
    t('grade tokens', ['#e5484d', '#ff8a5c', '#4ade80', '#b26bff'].every((h, i) => tok(['--grade-notorious', '--grade-rough', '--grade-good', '--grade-legendary'][i]).toLowerCase() === h)),
    t('on-ribbon tokens', tok('--on-ribbon-legendary') === '#fff' && tok('--on-ribbon-notorious') === '#2b080a'),
    t('on-accent + ambient tokens', tok('--on-accent') === '#fff' && tok('--ambient-a').includes('255, 61, 138') && tok('--ambient-b').includes('42, 212, 196')),
    t('font tokens', norm(tok('--text-scale')) === '1' && norm(tok('--fs-body')) === 'calc(13.5px * 1)' && norm(tok('--fs-3xs')) === 'calc(11px * 1)' && getComputedStyle(document.body).fontSize === '13.5px'),
    t('legendary ribbon unchanged', getComputedStyle(ribbon).backgroundColor === 'rgb(178, 107, 255)' && getComputedStyle(ribbon).color === 'rgb(255, 255, 255)'),
    t('legendary microlabel unchanged', getComputedStyle(micro).color === 'rgb(178, 107, 255)'),
    t('primary button uses on-accent', getComputedStyle(btn).color === 'rgb(255, 255, 255)'),
    t('no hardcoded grade hex left in stylesheets', await Promise.all(['/src/styles/global.css', '/src/styles/ui.css'].map((u) => fetch(u).then((r) => r.text()))).then((css) => !css.join('').match(/#(e5484d|ff8a5c|4ade80|b26bff|2b080a|241300|14161d|04211f)\b/))),
  ];
  host.remove();
  return out;
})()
