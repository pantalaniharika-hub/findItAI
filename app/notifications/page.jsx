'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, Bell, Check } from 'lucide-react';
import { createClientOrNull } from '@/lib/supabase/client';
import { Badge, Button, Card, EmptyState, Skeleton, useToast } from '@/components/ui/primitives';
export default function NotificationsPage() {
    const { pushToast } = useToast();
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const load = useCallback(() => {
        fetch('/api/notifications')
            .then(async (r) => {
            if (r.status === 401)
                throw new Error('UNAUTH');
            const json = await r.json();
            if (!r.ok)
                throw new Error(json.error || 'Failed to load notifications.');
            return (json.notifications ?? []);
        })
            .then((rows) => {
            setItems(rows);
            setError(null);
        })
            .catch((err) => {
            if (err.message === 'UNAUTH') {
                window.location.href = '/login';
                return;
            }
            setError(err instanceof Error ? err.message : 'Unable to load notifications.');
        })
            .finally(() => setLoading(false));
    }, []);
    useEffect(() => {
        load();
        const supabase = createClientOrNull();
        if (!supabase)
            return;
        const ch = supabase
            .channel(`page-notifications-${crypto.randomUUID()}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, load)
            .subscribe();
        return () => {
            supabase.removeChannel(ch);
        };
    }, [load]);
    const markRead = async (id) => {
        try {
            const res = await fetch('/api/notifications', {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id }),
            });
            const json = await res.json();
            if (!res.ok)
                throw new Error(json.error || 'Could not update notification.');
            setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
        }
        catch (err) {
            pushToast({
                title: 'Failed to mark read',
                description: err instanceof Error ? err.message : 'Error',
                type: 'error',
            });
        }
    };
    return (<div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
            Notifications
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Realtime alerts and Resend email notifications
          </p>
        </div>
        <Badge variant="accent">Realtime</Badge>
      </div>

      {error && (<Card className="flex items-start gap-2.5 border-status-error/30 bg-status-error/10 p-4 text-sm text-status-error">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/>
          <span>{error}</span>
        </Card>)}

      {loading ? (<div className="space-y-3">
          <Skeleton className="h-24 w-full"/>
          <Skeleton className="h-24 w-full"/>
          <Skeleton className="h-24 w-full"/>
        </div>) : items.length === 0 && !error ? (<EmptyState icon={Bell} title="You're all caught up" description="Notifications appear here whenever a match, verification update, or handover event occurs."/>) : (<div className="space-y-3">
          {items.map((n) => (<Card key={n.id} className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  {!n.is_read && <span className="h-2 w-2 rounded-full bg-brand-primary"/>}
                  <Badge variant="primary">{n.type.replace('_', ' ')}</Badge>
                  {n.email_sent && <Badge variant="success">Email sent</Badge>}
                </div>
                <h2 className="mt-2 text-base font-semibold text-ink-primary">{n.title}</h2>
                <p className="mt-1 text-xs text-ink-muted">{n.message}</p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                {n.link && (<Link href={n.link} className="text-xs font-semibold text-brand-primary hover:underline">
                    Open
                  </Link>)}
                {!n.is_read && (<Button size="sm" variant="outline" onClick={() => markRead(n.id)}>
                    <Check className="h-3.5 w-3.5"/>
                    Mark read
                  </Button>)}
              </div>
            </Card>))}
        </div>)}
    </div>);
}
