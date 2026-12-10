/**
 * The VI→arrow join signature — the brand's one animation, used on every
 * join affordance in the app. At rest: the letters VI in the wordmark's
 * typographic proportions. On host hover: the V's apex swings into the
 * chevron point and the I slides left, stretching into the closing edge —
 * landing exactly on the filled arrow's outline — then the fill arrives and
 * the glyph breathes.
 *
 * Driven by the HOST element carrying `vm-joinhost` (hover/focus-visible
 * triggers the CSS choreography). Skins: default recolors strokes + fill
 * into the shared sunset gradient (dark surfaces); add `vm-joinhost-solid`
 * alongside it on sunset surfaces (primary buttons, the row strip) where a
 * gradient glyph would disappear into the background — there it stays
 * currentColor.
 */
export function JoinGlyph() {
  return (
    <svg className="vm-vimark" viewBox="0 0 24 24" aria-hidden="true">
      {/* rest geometry is typographic; hover geometry (in ui.css) is the
          exact outline of the fill below — the letters draw the arrow */}
      <path className="vm-vi-v" d="M7 7.5 L11.2 16.75 L15.4 7.5" />
      <path className="vm-vi-i" d="M18.6 7.5 L18.6 16.75" />
      <path className="vm-vi-fill" d="M8.5 5.5 L8.5 18.5 L18.5 12 Z" />
    </svg>
  );
}
