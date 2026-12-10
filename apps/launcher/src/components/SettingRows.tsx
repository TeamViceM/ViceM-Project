// The Settings grammar every section shares: a card with a titled row of
// label + hint on the left, the control on the right.

import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export function Row({ label, hint, stack, children }: { label: string; hint?: string; stack?: boolean; children: ReactNode }) {
  return (
    <div className={`vm-setting-row${stack ? ' vm-setting-stack' : ''}`}>
      <div className="vm-setting-label">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </div>
      <div className="vm-setting-ctrl">{children}</div>
    </div>
  );
}

export function Card({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  return (
    <section className="vm-card">
      <h2 className="vm-card-title">
        <Icon name={icon} size={15} /> {title}
      </h2>
      {children}
    </section>
  );
}
