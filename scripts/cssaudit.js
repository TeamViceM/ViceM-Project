#!/usr/bin/env node
// cssaudit.js — list CSS declarations by selector pattern, one rule per line:
//   node scripts/cssaudit.js "<selector regex>" "<prop regex>" [file...]
// e.g. node scripts/cssaudit.js "vm-carousel|vm-cover" "color|background|border|fill|stroke"
// Used for theme sweeps: which rules carry theme tokens onto fixed surfaces.
const fs = require('fs');
const path = require('path');
// postcss is a transitive dep (vite's) — pnpm keeps it in the store, not hoisted
const launcher = path.join(__dirname, '../apps/launcher/node_modules');
const store = fs.readdirSync(path.join(launcher, '.pnpm')).find((d) => d.startsWith('postcss@'));
const postcss = require(path.join(launcher, '.pnpm', store, 'node_modules/postcss'));

const [selRe, propRe, ...files] = process.argv.slice(2);
if (!selRe || !propRe) {
  console.error('usage: cssaudit.js "<selector regex>" "<prop regex>" [file...]');
  process.exit(1);
}
const sel = new RegExp(selRe);
const prop = new RegExp(propRe);
const defaults = ['tokens', 'themes', 'global', 'ui'].map((f) => path.join(__dirname, '../apps/launcher/src/styles', `${f}.css`));

for (const file of files.length ? files : defaults) {
  const root = postcss.parse(fs.readFileSync(file, 'utf8'), { from: file });
  root.walkRules((rule) => {
    if (!sel.test(rule.selector)) return;
    const decls = [];
    rule.walkDecls((d) => {
      if (prop.test(d.prop)) decls.push(`${d.prop}: ${d.value.replace(/\s+/g, ' ')}`);
    });
    if (!decls.length) return;
    const at = rule.parent.type === 'atrule' ? `@${rule.parent.name} ${rule.parent.params} ` : '';
    console.log(`${path.basename(file)}:${rule.source.start.line} ${at}${rule.selector.replace(/\s+/g, ' ')} { ${decls.join('; ')} }`);
  });
}
