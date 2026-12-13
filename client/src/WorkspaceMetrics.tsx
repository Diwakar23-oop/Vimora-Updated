import React, { type ReactNode } from 'react';
import { AlertTriangle, CircleDollarSign, Clock, Package, ShoppingBag, Users, Wallet } from 'lucide-react';

const icons = [Package, Users, ShoppingBag, Wallet, CircleDollarSign, Clock, AlertTriangle];
const tones = ['gold', 'green', 'blue', 'violet', 'green', 'gold', 'red'];

export function WorkspaceHeading({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return <header className="adm-page-head">
    <div><h1>{title}</h1>{subtitle && <p className="adm-subtitle">{subtitle}</p>}</div>
    {actions && <div className="adm-page-actions">{actions}</div>}
  </header>;
}

export function WorkspaceStats({ metrics }: { metrics: [string, ReactNode][] }) {
  return <section className="adm-stat-grid" aria-label="Key metrics">
    {metrics.map(([label, value], index) => {
      const Icon = icons[index % icons.length];
      return <article className={'adm-stat tone-' + tones[index % tones.length]} key={label}>
        <div className="adm-stat-icon"><Icon size={20} aria-hidden="true" /></div>
        <div className="adm-stat-copy"><span>{label}</span><strong>{value ?? '—'}</strong></div>
      </article>;
    })}
  </section>;
}
