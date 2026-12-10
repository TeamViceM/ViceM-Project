import { useRef, useState } from 'react';
import { connectPartner, usePartner } from '../data/partner';
import {
  loadCodeServer,
  loadRecentAddrs,
  loadRecentCodes,
  readTarget,
  rememberAddr,
  rememberCode,
  saveCodeServer,
} from '../data/connect';
import { partnerLive } from '../types/partner';
import { Icon } from './Icon';
import { JoinGlyph } from './JoinGlyph';
import { PartnerLine } from './PartnerLine';

/**
 * The connect box — ONE component for the Direct Connect page and the Ctrl+D
 * dialog, so the two cannot drift. It reads an address, a join link or a session
 * code by shape (`readTarget`); while a partner session is live its line takes
 * the box's place, and after it ends the box is back under the line.
 *
 * The code server's question opens UNDER the box while the player is still
 * typing a first code, so it never takes the focus by itself (an `autoFocus`
 * there pulled the cursor out of the box after one character): Enter or the
 * Connect button hands it the focus, and Save hands it back.
 */
export function ConnectBox({
  autoFocus = false,
  placeholder = 'A code, play.example.com:30120, or vicem://join/…',
}: {
  autoFocus?: boolean;
  /** The dialog is the small one: its box is too narrow for the page's examples. */
  placeholder?: string;
}) {
  const [text, setText] = useState('');
  const [touched, setTouched] = useState(false);
  const [codeServer, setCodeServer] = useState(loadCodeServer);
  const [serverText, setServerText] = useState('');
  // the answer that was tried and refused — the question's error is about THAT
  const [askTried, setAskTried] = useState<string | null>(null);
  const [recents, setRecents] = useState(() => ({ codes: loadRecentCodes(), addrs: loadRecentAddrs() }));
  const { session, error, act } = usePartner();
  const boxRef = useRef<HTMLInputElement>(null);
  const askRef = useRef<HTMLInputElement>(null);

  const target = readTarget(text);
  // a code needs a server to go to: asked once, inline, then remembered
  const asking = target.kind === 'code' && !codeServer;
  const server = target.kind === 'address' ? target.server : codeServer;
  const serverTarget = readTarget(serverText);
  // refused only once tried: a new answer clears it by itself
  const askRefused = asking && askTried === serverText && serverTarget.kind !== 'address';

  const go = async () => {
    if (target.kind === 'invalid') {
      setTouched(true);
      return;
    }
    if (asking) {
      // the code is good; where codes go is the open question — it takes the cursor
      setAskTried(serverText);
      askRef.current?.focus();
      return;
    }
    const code = target.kind === 'code' ? target.code : '';
    const made = await act(() => connectPartner({ code, server }));
    if (!made) return; // the refusal is in `error`, under the box
    setRecents((r) => (target.kind === 'code' ? { ...r, codes: rememberCode(r.codes, code, server) } : { ...r, addrs: rememberAddr(r.addrs, server) }));
    setText('');
    setTouched(false);
  };

  const saveServer = () => {
    if (serverTarget.kind !== 'address') {
      setAskTried(serverText);
      return;
    }
    saveCodeServer(serverTarget.server);
    setCodeServer(serverTarget.server);
    setServerText('');
    setTouched(false);
    boxRef.current?.focus(); // back to the code that was waiting for its server
  };

  /** A recent chip refills the box; it goes wherever codes go now. */
  const use = (value: string) => {
    setText(value);
    setTouched(false);
  };

  if (partnerLive(session)) return <PartnerLine session={session} />;

  return (
    <>
      {session && <PartnerLine session={session} />}
      <div className={`vm-direct-input${touched && target.kind === 'invalid' ? ' err' : ''}`}>
        <Icon name="bolt" size={16} />
        <input
          ref={boxRef}
          autoFocus={autoFocus}
          placeholder={placeholder}
          aria-label="A code or a server address"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setTouched(true);
          }}
          onKeyDown={(e) => {
            // Enter connects; while the box is asking where codes go, Enter answers that first
            if (e.key === 'Enter') void go();
          }}
        />
        <button type="button" className="vm-btn vm-btn-primary vm-joinhost vm-joinhost-solid" onClick={() => void go()}>
          <JoinGlyph /> Connect
        </button>
      </div>
      {touched && target.kind === 'invalid' && (
        <div className="vm-direct-err">
          <Icon name="x" size={12} /> That doesn't look like a code or a server address.
        </div>
      )}
      {target.kind === 'address' && (
        <div className="vm-direct-ok">
          <Icon name="check" size={12} /> Connects to {target.server}
        </div>
      )}
      {asking && (
        <div className="vm-direct-ask">
          <span>Codes need a server — where do they go?</span>
          <input
            ref={askRef}
            placeholder="host:port"
            aria-label="The server codes go to"
            value={serverText}
            onChange={(e) => setServerText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveServer();
            }}
          />
          <button type="button" className="vm-btn vm-btn-ghost vm-btn-sm" onClick={saveServer}>
            Save
          </button>
        </div>
      )}
      {askRefused && (
        <div className="vm-direct-err">
          <Icon name="x" size={12} /> That doesn't look like a server address.
        </div>
      )}
      {target.kind === 'code' && !asking && (
        <div className="vm-direct-ok">
          <Icon name="check" size={12} /> Joins with code {target.code} · on {codeServer}
        </div>
      )}
      {recents.codes.length + recents.addrs.length > 0 && (
        <div className="vm-direct-recents">
          <div className="vm-detail-label">Recent</div>
          <div className="vm-direct-chips">
            {recents.codes.map((r) => (
              <button key={`${r.code}@${r.server}`} type="button" className="vm-chip vm-chip-btn" title={`Last used on ${r.server}`} onClick={() => use(r.code)}>
                <Icon name="bolt" size={11} /> {r.code}
              </button>
            ))}
            {recents.addrs.map((r) => (
              <button key={r} type="button" className="vm-chip vm-chip-btn" onClick={() => use(r)}>
                <Icon name="clock" size={11} /> {r}
              </button>
            ))}
          </div>
        </div>
      )}
      {error && (
        <div className="vm-direct-err">
          <Icon name="x" size={12} /> {error}
        </div>
      )}
    </>
  );
}
