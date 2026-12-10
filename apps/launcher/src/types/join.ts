// Join-flow state machine — defined NOW (Steam's 16-state download enum is
// the discipline being copied: no vague "Loading…", every state named and
// shown). The mock rehearses the full chain on Join; the real backend slots
// into the same enum later.

export type JoinState =
  | 'idle'
  | 'authenticating'
  | 'checkingAssets'
  | 'downloading'
  | 'patching'
  | 'loading'
  | 'connected'
  | 'failed';

export const JOIN_STATE_LABEL: Record<JoinState, string> = {
  idle: 'Join server',
  authenticating: 'Authenticating…',
  checkingAssets: 'Checking assets…',
  downloading: 'Downloading assets…',
  patching: 'Patching…',
  loading: 'Loading world…',
  connected: 'Connected — enjoy Vice',
  failed: 'Failed — retry',
};
