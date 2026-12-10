/** Days since an ISO date, rounded, minimum 1 — "3 days old" never reads "0". */
export function ageDays(iso: string): number {
  return Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 86400000));
}
