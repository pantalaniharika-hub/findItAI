'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, Bell, Check } from 'lucide-react';
import { createClientOrNull } from '@/lib/supabase/client';
import { Badge, Button, Card, EmptyState, Skeleton, useToast } from '@/components/ui/primitives';

interface NotifRow {
  id: string;
  type: string;
  title: string;
  message: string;
  link: string | null;
  email_sent: boolean;
  is_read: boolean;
  created_at: string;
}

export default function NotificationsPage() {
  const { pushToast } = useToast();
  const [items, setItems] = useState<NotifRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch('/api/notifications')
      .then(async (r) => {
        if (r.status === 401) throw new Error('UNAUTH');
        const json = (await r.json()) as { notifications?: NotifRow[]; error?: string };
        if (!r.ok) throw new Error(json.error || 'Failed to load notifications.');
        return json.notifications ?? [];
      })
      .then((rows) => {
        setItems(rows);
        setError(null);
      })
      .catch((err) => {
        if (err instanceof Error && err.message === 'UNAUTH') {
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
    if (!supabase) return;

    const ch = supabase
      .channel(`page-notifications-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [load]);

  const markRead = async (id: string) => {
    try {
      const res = await fetch('/api/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Could not update notification.');
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
    } catch (err) {
      pushToast({
        title: 'Failed to mark read',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      });
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
            Notifications
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Realtime alerts for matches, verifications, and handover updates
          </p>
        </div>
        <Badge variant="accent">Realtime</Badge>
      </div>

      {error && (
        <Card className="flex items-start gap-2.5 border-status-error/30 bg-status-error/10 p-4 text-sm text-status-error">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </Card>
      )}

      {loading ? (
        <div className="space-y-3">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : items.length === 0 && !error ? (
        <EmptyState
          icon={Bell}
          title="All caught up"
          description="You will receive real-time alerts here whenever Smart Watching finds a match, verification passes, or a handover updates."
        />
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <Card
              key={n.id}
              className={`flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center ${
                n.is_read ? 'opacity-75' : 'border-brand-primary/35'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Badge variant={n.is_read ? 'neutral' : 'primary'}>
                    {n.type.replace('_', ' ')}
                  </Badge>
                  <span className="text-xs text-ink-muted">
                    {new Date(n.created_at).toLocaleString()}
                  </span>
                </div>
                <h2 className="mt-1.5 text-sm font-semibold text-ink-primary">{n.title}</h2>
                <p className="mt-0.5 text-xs text-ink-muted">{n.message}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {n.link && (
                  <Link
                    href={n.link}
                    className="inline-flex h-9 items-center rounded-control bg-brand-primary px-3 text-xs font-semibold text-white"
                  >
                    Open →
                  </Link>
                )}
                {!n.is_read && (
                  <Button size="sm" variant="outline" onClick={() => markRead(n.id)}>
                    <Check className="h-3.5 w-3.5" />
                    Mark read
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
