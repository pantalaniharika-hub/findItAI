'use client';
import React, { createContext, useCallback, useContext, useState } from 'react';
import { clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { AlertCircle, CheckCircle2, Info, Loader2, X } from 'lucide-react';

export function cn(...inputs) {
    return twMerge(clsx(inputs));
}

export const Button = React.forwardRef(({ variant = 'primary', size = 'md', loading, disabled, className, children, ...props }, ref) => {
    const variants = {
        primary: 'bg-brand-primary text-white shadow-soft hover:bg-brand-primaryHover',
        secondary: 'bg-brand-accent text-white shadow-soft hover:opacity-95',
        outline: 'border border-line-subtle bg-surface-card text-ink-primary hover:bg-surface-muted',
        ghost: 'text-ink-secondary hover:bg-surface-muted hover:text-ink-primary',
        danger: 'border border-status-error/30 bg-status-error/10 text-status-error hover:bg-status-error/20',
    };
    const sizes = {
        sm: 'h-9 px-3.5 text-xs rounded-control',
        md: 'h-10 px-4 text-sm rounded-control',
        lg: 'h-12 px-6 text-sm rounded-control',
    };
    return (<button ref={ref} disabled={disabled || loading} className={cn('inline-flex items-center justify-center gap-2 font-semibold transition-all duration-150 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-50', variants[variant], sizes[size], className)} {...props}>
        {loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true"/>}
        {children}
      </button>);
});
Button.displayName = 'Button';

export function Card({ className, children, ...props }) {
    return (<div className={cn('saas-card', className)} {...props}>
      {children}
    </div>);
}

export function Badge({ variant = 'neutral', className, children, }) {
    const styles = {
        primary: 'border-brand-primary/25 bg-brand-primary/10 text-brand-primary',
        accent: 'border-brand-accent/25 bg-brand-accent/10 text-brand-accent',
        success: 'border-status-success/25 bg-status-success/10 text-status-success',
        warning: 'border-status-warning/25 bg-status-warning/10 text-status-warning',
        error: 'border-status-error/25 bg-status-error/10 text-status-error',
        neutral: 'border-line-subtle bg-surface-muted text-ink-secondary',
    };
    return (<span className={cn('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium', styles[variant], className)}>
      {children}
    </span>);
}

export function Progress({ value, max = 100, className }) {
    const pct = Math.min(100, Math.max(0, (value / max) * 100));
    return (<div className={cn('h-2 w-full overflow-hidden rounded-full bg-surface-muted', className)}>
      <div className="h-full rounded-full bg-brand-primary transition-all duration-300" style={{ width: `${pct}%` }}/>
    </div>);
}

export function Skeleton({ className }) {
    return (<div className={cn('animate-pulse rounded-card bg-surface-muted', className)} aria-hidden="true"/>);
}

export function EmptyState({ icon: Icon, title, description, action, }) {
    return (<Card className="flex flex-col items-center justify-center p-12 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-primary/10 text-brand-primary">
        <Icon className="h-7 w-7"/>
      </div>
      <h3 className="text-lg font-semibold text-ink-primary">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-ink-muted">{description}</p>
      {action && <div className="mt-6">{action}</div>}
    </Card>);
}
const ToastContext = createContext(null);

export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([]);
    const dismiss = useCallback((id) => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
    }, []);
    const pushToast = useCallback((t) => {
        const id = crypto.randomUUID();
        setToasts((prev) => [...prev.slice(-3), { ...t, id }]);
        setTimeout(() => dismiss(id), 4500);
    }, [dismiss]);
    return (<ToastContext.Provider value={{ pushToast }}>
      {children}
      <div className="pointer-events-none fixed bottom-20 right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:bottom-4 sm:px-0" aria-live="polite">
        {toasts.map((t) => {
            const Icon = t.type === 'success' ? CheckCircle2 : t.type === 'error' ? AlertCircle : Info;
            return (<div key={t.id} className="saas-card pointer-events-auto flex items-start gap-3 p-4 shadow-elevated">
              <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', t.type === 'success'
                    ? 'text-status-success'
                    : t.type === 'error'
                        ? 'text-status-error'
                        : 'text-brand-primary')}/>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-ink-primary">{t.title}</p>
                {t.description && (<p className="mt-0.5 text-xs text-ink-muted">{t.description}</p>)}
              </div>
              <button type="button" onClick={() => dismiss(t.id)} className="text-ink-muted hover:text-ink-primary" aria-label="Close notification">
                <X className="h-4 w-4"/>
              </button>
            </div>);
        })}
      </div>
    </ToastContext.Provider>);
}

export function useToast() {
    const ctx = useContext(ToastContext);
    if (!ctx)
        throw new Error('useToast must be used within ToastProvider');
    return ctx;
}
