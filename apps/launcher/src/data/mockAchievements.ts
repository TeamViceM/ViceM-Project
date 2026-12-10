// Owner-published achievements, in each owner's voice — only rules the
// launcher can see (sessions here, a review here, an RSVP). Seven servers
// have something to award; the rest publish none and show no block.
import type { Achievement } from '../types/achievement';

export const SEED_ACHIEVEMENTS: Record<string, Achievement[]> = {
  'keys-racing': [
    { id: 'first-race', name: 'First race', description: 'Join a race night', icon: 'play', palette: 1, rule: { kind: 'sessions', n: 1 } },
    { id: 'podium-regular', name: 'Podium regular', description: 'Race here 3 times', icon: 'trophy', palette: 4, rule: { kind: 'sessions', n: 3 } },
    { id: 'stewards-pick', name: "Steward's pick", description: 'Review the league', icon: 'comment', palette: 9, rule: { kind: 'review' } },
    { id: 'season-veteran', name: 'Season veteran', description: 'RSVP to a season event', icon: 'clock', palette: 2, rule: { kind: 'events', n: 1 } },
  ],
  'kelly-cnr': [
    { id: 'first-shift', name: 'First shift', description: 'Join the county once', icon: 'play', palette: 5, rule: { kind: 'sessions', n: 1 } },
    { id: 'beat-cop', name: 'Beat cop', description: 'Patrol here 3 times', icon: 'star', palette: 0, rule: { kind: 'sessions', n: 3 } },
    { id: 'court-officer', name: 'Court officer', description: 'Review the county', icon: 'comment', palette: 3, rule: { kind: 'review' } },
  ],
  'vice-nights': [
    { id: 'citizen', name: 'Citizen', description: 'Pass the whitelist and join', icon: 'play', palette: 3, rule: { kind: 'sessions', n: 1 } },
    { id: 'local-face', name: 'Local face', description: 'Play here 3 nights', icon: 'star', palette: 6, rule: { kind: 'sessions', n: 3 } },
    { id: 'property-owner', name: 'Property owner', description: 'Review the city', icon: 'comment', palette: 11, rule: { kind: 'review' } },
  ],
  'leonida-life': [
    { id: 'first-day', name: 'First day', description: 'Start a life here', icon: 'play', palette: 7, rule: { kind: 'sessions', n: 1 } },
    { id: 'established', name: 'Established', description: 'Live here 3 sessions', icon: 'star', palette: 10, rule: { kind: 'sessions', n: 3 } },
    { id: 'landowner', name: 'Landowner', description: 'Review the life', icon: 'comment', palette: 8, rule: { kind: 'review' } },
  ],
  'port-gellhorn-milsim': [
    { id: 'first-op', name: 'First op', description: 'Deploy once', icon: 'play', palette: 2, rule: { kind: 'sessions', n: 1 } },
    { id: 'veteran', name: 'Veteran', description: 'Deploy 3 times', icon: 'trophy', palette: 1, rule: { kind: 'sessions', n: 3 } },
    { id: 'after-action', name: 'After-action', description: 'Review the unit', icon: 'comment', palette: 5, rule: { kind: 'review' } },
    { id: 'ops-night', name: 'Ops night', description: 'RSVP to an operation', icon: 'clock', palette: 0, rule: { kind: 'events', n: 1 } },
  ],
  'vice-drift': [
    { id: 'first-run', name: 'First run', description: 'Slide the industrial district once', icon: 'play', palette: 9, rule: { kind: 'sessions', n: 1 } },
    { id: 'tandem-night', name: 'Tandem night', description: 'Drive here 3 nights', icon: 'star', palette: 4, rule: { kind: 'sessions', n: 3 } },
    { id: 'build-showcase', name: 'Build showcase', description: 'Review the crew', icon: 'comment', palette: 0, rule: { kind: 'review' } },
  ],
  grassrivers: [
    { id: 'first-night', name: 'First night', description: 'Survive a night in the wetlands', icon: 'play', palette: 6, rule: { kind: 'sessions', n: 1 } },
    { id: 'survivor', name: 'Survivor', description: 'Survive 3 nights', icon: 'trophy', palette: 7, rule: { kind: 'sessions', n: 3 } },
    { id: 'hurricane', name: 'Hurricane', description: 'RSVP to a hurricane weekend', icon: 'clock', palette: 3, rule: { kind: 'events', n: 1 } },
    { id: 'camp-builder', name: 'Camp builder', description: 'Review the server', icon: 'comment', palette: 2, rule: { kind: 'review' } },
  ],
};
