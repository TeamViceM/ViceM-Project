/** Boot splash — the homage to FiveM's 500×129 updater window, but Vice. */
export function Splash() {
  return (
    <div className="vm-splash" aria-hidden="true">
      <div className="vm-splash-scan" />
      <div className="vm-splash-inner">
        <div className="vm-splash-word">VICEM</div>
        <div className="vm-splash-bar">
          <div className="vm-splash-fill" />
        </div>
        <div className="vm-splash-caption">preparing vice · pre-alpha</div>
      </div>
    </div>
  );
}
