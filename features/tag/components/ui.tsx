/**
 * CRM Tag Saúde — blocos visuais compartilhados pelas telas da Fase 2.
 * Estética sóbria: neutros (branco/grafite), acentos discretos.
 */
import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export const inputClass =
  'w-full rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900/60 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500/40 disabled:opacity-60';

export const labelClass = 'block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1';

export const btnPrimary =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-primary-600 hover:bg-primary-500 px-4 py-2 text-sm font-semibold text-white shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed';

export const btnSecondary =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-white/5 hover:bg-slate-50 dark:hover:bg-white/10 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 transition disabled:opacity-50 disabled:cursor-not-allowed';

export const btnLink =
  'inline-flex items-center gap-1 text-xs font-semibold text-primary-600 dark:text-primary-400 hover:underline disabled:opacity-50';

export const thClass =
  'px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 whitespace-nowrap';
export const tdClass = 'px-4 py-3 text-sm text-slate-700 dark:text-slate-200 align-top';

export function TagPage({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-3xl font-bold font-display tracking-tight text-slate-900 dark:text-white">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

export function Card({
  title,
  icon: Icon,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: string;
  icon?: React.ElementType;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={cn(
        'rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] shadow-sm',
        className
      )}
    >
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-slate-100 dark:border-white/5">
          <div className="flex items-center gap-2">
            {Icon && <Icon className="h-4 w-4 text-slate-400" />}
            {title && <h2 className="text-sm font-semibold text-slate-900 dark:text-white">{title}</h2>}
          </div>
          {actions && <div className="flex items-center gap-2 print:hidden">{actions}</div>}
        </div>
      )}
      <div className={cn('p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

export type Tone = 'neutral' | 'positive' | 'warning' | 'negative' | 'accent';

const toneText: Record<Tone, string> = {
  neutral: 'text-slate-900 dark:text-white',
  positive: 'text-emerald-600 dark:text-emerald-400',
  warning: 'text-amber-600 dark:text-amber-400',
  negative: 'text-rose-600 dark:text-rose-400',
  accent: 'text-primary-600 dark:text-primary-400',
};

export function Kpi({ label, value, hint, tone = 'neutral' }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: Tone }) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-white/[0.03] px-4 py-3">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{label}</div>
      <div className={cn('mt-1 text-2xl font-bold tabular-nums', toneText[tone])}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{hint}</div>}
    </div>
  );
}

const badgeTone: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300',
  positive: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300',
  warning: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300',
  negative: 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300',
  accent: 'bg-primary-50 text-primary-700 dark:bg-primary-500/10 dark:text-primary-300',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap', badgeTone[tone])}>
      {children}
    </span>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border-2 border-dashed border-slate-200 dark:border-white/10 px-6 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
      {children}
    </div>
  );
}

export function Loading({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-10 justify-center text-sm text-slate-500">
      <Loader2 className="h-4 w-4 animate-spin" /> {label}
    </div>
  );
}

export function Notice({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: Tone }) {
  return <div className={cn('rounded-lg px-3 py-2 text-xs', badgeTone[tone])}>{children}</div>;
}

export function Tabs<T extends string>({
  value,
  onChange,
  items,
}: {
  value: T;
  onChange: (v: T) => void;
  items: { id: T; label: string; count?: number }[];
}) {
  return (
    <div role="tablist" className="flex flex-wrap gap-1 border-b border-slate-200 dark:border-white/10 print:hidden">
      {items.map((it) => (
        <button
          key={it.id}
          role="tab"
          type="button"
          aria-selected={value === it.id}
          onClick={() => onChange(it.id)}
          className={cn(
            '-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold transition',
            value === it.id
              ? 'border-primary-500 text-primary-600 dark:text-white'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          )}
        >
          {it.label}
          {typeof it.count === 'number' && (
            <span className="ml-2 rounded-full bg-slate-100 dark:bg-white/10 px-1.5 text-[11px]">{it.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

/** Bloqueia a tela para perfis sem acesso (a proteção real está no banco). */
export function NoAccess({ message = 'Esta área é restrita ao seu perfil.' }: { message?: string }) {
  return (
    <div className="max-w-xl mx-auto px-6 py-20 text-center">
      <h1 className="text-xl font-semibold text-slate-900 dark:text-white">Acesso restrito</h1>
      <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{message}</p>
    </div>
  );
}
