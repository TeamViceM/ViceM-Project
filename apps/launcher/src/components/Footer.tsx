import { transport, transportName } from '../data/transport';
import { useServers } from '../data/serverCache';

export function Footer() {
  const servers = useServers(); // the polled list — 0 until the first poll lands
  // the service and where it is: the dev server over HTTP in the browser loop,
  // the whole service in-process in the window
  const service = transport.kind === 'tauri' ? 'ViceM' : 'vicem-masterlist';
  return (
    <footer className="vm-footer">
      <span className="vm-footer-live">
        <span className="vm-dot-live" /> {service} · {transportName}{servers.length > 0 ? ` · ${servers.length} servers` : ''}
      </span>
      <span>ViceM 0.1.0 · pre-alpha</span>
    </footer>
  );
}
