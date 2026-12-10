import { ConnectBox } from '../components/ConnectBox';

// The connect page: the box (an address, a join link or a session code — the
// reading lives in data/connect.ts) and, while a partner session is live, its
// line in the box's place. The box is the same component the Ctrl+D dialog holds.
export default function DirectConnect() {
  return (
    <div className="vm-page vm-page-center">
      <div className="vm-direct-card">
        <h1>Direct connect</h1>
        <p className="vm-direct-sub">A session code, a server address or a join link — no masterlist needed.</p>
        <ConnectBox autoFocus />
        <div className="vm-direct-note">
          A bare word is a <b>session code</b>; an address has a dot or a port (the port defaults to <b>30120</b> when
          left out). <kbd>Ctrl</kbd>+<kbd>D</kbd> opens this from anywhere.
        </div>
      </div>
    </div>
  );
}
