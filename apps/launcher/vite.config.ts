import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Port 1420 matches src-tauri/tauri.conf.json devUrl, so the same dev server
// serves both the browser loop and (later) the Tauri shell.

const SERVE_URL = process.env.VICEM_SERVE_URL ?? 'http://127.0.0.1:8901';
const SERVE_HEALTH_TIMEOUT_MS = 240_000;
const ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** The service belongs to the Vite PROCESS, not to one evaluation of this
 *  config: a restart re-runs this module and configures the new server BEFORE
 *  the old one closes (and the old one kills its child only then). The owner
 *  lives on globalThis so a new instance can take the old child over. */
type Owned = { child?: ChildProcess; extra: string[]; kill: () => void };
const owners = globalThis as unknown as { __vicemServe?: Owned };

/**
 * The spine's dev transport: the browser loop runs on the Rust masterlist
 * service (crates/vicem-masterlist), so Vite starts it — `cargo run -p
 * vicem-masterlist -- --dev` in the workspace root, waited in by polling
 * /health (first build: minutes; after: seconds), killed with Vite. A service
 * already on the port is used as is; VICEM_NO_SERVE=1 never starts one. One
 * that dies is started again — kill it by hand to rebuild the brain without
 * restarting Vite. The runtime manager's home and game folder come from
 * apps/launcher/.env.local (VICEM_HOME, VICEM_GAME_DIR) — per machine, never
 * in the repo.
 */
function vicemServe(): Plugin {
  const owned: Owned = {
    extra: [],
    kill: () => {
      const c = owned.child;
      if (!c) return;
      owned.child = undefined; // first: the exit handler must not respawn it
      // Windows: cargo.exe runs the service as a grandchild — killing the
      // child alone leaves vicem-masterlist.exe on the port. The tree, by pid.
      if (process.platform === 'win32' && c.pid !== undefined) {
        spawnSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        c.kill();
      }
    },
  };
  const start = () => {
    const c = spawn('cargo', ['run', '-p', 'vicem-masterlist', '--', '--dev', ...owned.extra], { cwd: ROOT, stdio: 'inherit' });
    owned.child = c;
    c.on('exit', (code) => {
      if (owned.child !== c) return; // we killed it
      owned.child = undefined;
      console.warn(`[vicem-serve] the masterlist service exited with ${code} — starting it again in 2 s`);
      setTimeout(start, 2000);
    });
  };
  const up = async () => {
    try {
      return (await fetch(`${SERVE_URL}/health`)).ok;
    } catch {
      return false; // not yet
    }
  };
  /** ViceM's plugin (crates/vicem-sixm) is built here and placed in the home's
   *  plugin folder, where the launch installs it into the game's mods folder — so a
   *  change to the plugin reaches the next game start with no by-hand copy (warm:
   *  seconds). VICEM_NO_PLUGIN=1 skips it. */
  const placePlugin = (home: string | undefined) => {
    if (process.env.VICEM_NO_PLUGIN === '1') return;
    const t0 = Date.now();
    const built = spawnSync('cargo', ['build', '-p', 'vicem-sixm', '--release'], { cwd: ROOT, stdio: 'inherit' });
    if (built.status !== 0) {
      console.warn('[vicem-serve] the plugin DLL did not build — the game will load whichever is in the home');
      return;
    }
    const dir = join(home ?? join(process.env.LOCALAPPDATA ?? '', 'ViceM'), 'plugin');
    mkdirSync(dir, { recursive: true });
    copyFileSync(join(ROOT, 'target', 'release', 'vicem_sixm.dll'), join(dir, 'vicem-sixm.dll'));
    console.info(`[vicem-serve] plugin DLL placed in ${dir} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  };
  return {
    name: 'vicem-serve',
    apply: 'serve',
    async configureServer(server) {
      if (process.env.VICEM_NO_SERVE === '1') return;
      owners.__vicemServe?.kill(); // a restart: the service is ours to replace
      owners.__vicemServe = owned;
      server.httpServer?.once('close', owned.kill); // a no-op once taken over
      process.once('exit', owned.kill);
      process.once('SIGINT', () => {
        owned.kill();
        process.exit(130);
      });
      process.once('SIGTERM', () => {
        owned.kill();
        process.exit(143);
      });
      const env = loadEnv(server.config.mode, server.config.root, 'VICEM_');
      placePlugin(env.VICEM_HOME);
      if (await up()) {
        console.info(`[vicem-serve] using the masterlist service already on ${SERVE_URL}`);
        return;
      }
      owned.extra = [
        ...(env.VICEM_HOME ? ['--home', env.VICEM_HOME] : []),
        ...(env.VICEM_GAME_DIR ? ['--game-dir', env.VICEM_GAME_DIR] : []),
      ];
      start();
      const t0 = Date.now();
      while (!(await up())) {
        if (Date.now() - t0 > SERVE_HEALTH_TIMEOUT_MS) {
          owned.kill();
          throw new Error(`[vicem-serve] the masterlist service did not come up on ${SERVE_URL} in 4 minutes — run \`cargo run -p vicem-masterlist -- --dev\` by hand to see why`);
        }
        await new Promise((r) => setTimeout(r, 500));
      }
      console.info(`[vicem-serve] masterlist service up on ${SERVE_URL} after ${Math.round((Date.now() - t0) / 1000)} s`);
    },
  };
}

export default defineConfig({
  plugins: [react(), vicemServe()],
  server: { port: 1420, strictPort: true },
  define: { 'import.meta.env.VITE_VICEM_SERVE': JSON.stringify(SERVE_URL) },
  build: { target: 'es2022' },
});
