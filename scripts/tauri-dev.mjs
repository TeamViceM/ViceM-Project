#!/usr/bin/env node
// tauri-dev.mjs — `pnpm tauri:dev`: the ViceM window on the dev loop's home.
//
// The window hosts the WHOLE service in-process (crates/vicem-host behind one
// Tauri command), so vite's plugin must not start its own service beside it (one
// pipe name) — VICEM_NO_SERVE=1 says so. The home and the game folder come from
// apps/launcher/.env.local (VICEM_HOME, VICEM_GAME_DIR), the same file the dev
// loop reads, so the window finds the install, the pre-warm and the history.
//
//   pnpm tauri:dev                       the window
//   VICEM_WINDOW_CDP=1 pnpm tauri:dev    the window with its WebView on a
//                                        remote-debugging port (9226 by default,
//                                        VICEM_WINDOW_CDP_PORT to change), so
//                                        scripts/cdp.py can drive it:
//                                        VICEM_CDP=http://127.0.0.1:9226
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const env = { ...process.env, VICEM_NO_SERVE: '1' };

const envFile = join(here, '..', 'apps', 'launcher', '.env.local');
try {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m) continue;
    // an empty value in the file means "unset" (vite's convention); the real
    // environment wins over the file
    if (m[2] === '' || env[m[1]] !== undefined) continue;
    env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, '$2');
  }
} catch {
  console.warn('[tauri-dev] no apps/launcher/.env.local — the window uses %LOCALAPPDATA%\\ViceM');
}

if (env.VICEM_WINDOW_CDP === '1') {
  env.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = `--remote-debugging-port=${env.VICEM_WINDOW_CDP_PORT ?? 9226}`;
  console.info(`[tauri-dev] the WebView's remote debugging is on port ${env.VICEM_WINDOW_CDP_PORT ?? 9226}`);
}
if (!env.VICEM_HOME) console.warn('[tauri-dev] VICEM_HOME is not set — the window uses %LOCALAPPDATA%\\ViceM');

const child = spawn('pnpm exec tauri dev', { cwd: join(here, '..', 'apps', 'launcher'), stdio: 'inherit', env, shell: true });
child.on('exit', (code) => process.exit(code ?? 0));
