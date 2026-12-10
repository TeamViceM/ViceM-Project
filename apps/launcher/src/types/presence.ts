// Where a player is right now — the live slice behind the seam. Mirrored by
// vicem-core::Presence (camelCase over the wire). Never a field on Player:
// records are cached for the page's life, presence is a channel.

export interface Presence {
  id: string;
  /** Absent = offline. */
  serverId?: string;
  /** When they landed on that server — on the wire because the backend has
   *  it; nothing prints it in v1. */
  since: string;
  /** ViceM's plugin is alive inside their game process (the sessions brain).
   *  In the menus there is no serverId: in-game alone still means online. */
  inGame?: true;
}
