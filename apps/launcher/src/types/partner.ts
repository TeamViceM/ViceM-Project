// A partner session — the hand-off ViceM wrote for someone else's in-game client.
// Mirrors vicem-core's `PartnerSession` field for field.
export type PartnerState = 'waiting' | 'connecting' | 'inSession' | 'left' | 'failed' | 'stopped' | 'expired';

export interface PartnerSession {
  state: PartnerState;
  /** As typed — empty for an address-only connect. */
  code: string;
  /** `host:port`, the port filled in. */
  server: string;
  name: string;
  players: number;
  sinceMs: number;
  expiresMs: number;
  inSessionMs: number | null;
  lastStatusMs: number | null;
  detail: string | null;
}

/** Still waiting for the partner, or with it: the hand-off is live. */
export const partnerLive = (s: PartnerSession | null): s is PartnerSession =>
  !!s && (s.state === 'waiting' || s.state === 'connecting' || s.state === 'inSession');

/** Ended in a way the player can try again from. */
export const partnerRetryable = (s: PartnerSession | null): boolean =>
  !!s && (s.state === 'left' || s.state === 'failed' || s.state === 'stopped' || s.state === 'expired');
