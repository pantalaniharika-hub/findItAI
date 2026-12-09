'use client';

import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Clock, MapPin, Shield, TrendingUp } from 'lucide-react';
import { Badge, Card, Progress, Skeleton, useToast } from '@/components/ui/primitives';

interface AdminPayload {
  stats: {
    totalReports: number;
    lostCount: number;
    foundCount: number;
    totalMatches: number;
    returnedCount: number;
    returnRate: number;
    avgRecoveryHours: number | null;
    topCategories: Array<{ category: string; count: number; pct: number }>;
    topLocations: Array<{ location: string; count: number; pct: number }>;
  };
  matches: Array<{
    id: string;
    score: number;
    status: string;
    lost_item?: { title?: string } | null;
    found_item?: { title?: string } | null;
  }>;
}

export default function AdminPage() {
  const { pushToast } = useToast();
  const [data, setData] = useState<AdminPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setLoading(true);
    fetch('/api/admin')
      .then(async (r) => {
        if (r.status === 401) throw new Error('UNAUTH');
        const json = (await r.json()) as AdminPayload & { error?: string };
        if (!r.ok) throw new Error(json.error || 'Admin access denied');
        return json;
      })
      .then(setData)
      .catch((err) => {
        if (err instanceof Error && err.message === 'UNAUTH') {
          window.location.href = '/login';
          return;
        }
        setError(err instanceof Error ? err.message : 'Admin access denied.');
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleOverride = async (matchId: string, status: string) => {
    const res = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matchId, status }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      pushToast({ title: 'Override failed', description: json.error, type: 'error' });
      return;
    }
    pushToast({ title: `Match updated to ${status}`, type: 'success' });
    load();
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <Card className="p-6 text-center text-sm text-status-error">
          {error ?? 'Forbidden — staff admin access required.'}
        </Card>
      </div>
    );
  }

  const { stats } = data;
  const maxCatCount = Math.max(1, ...(stats.topCategories ?? []).map((c) => c.count));
  const maxLocCount = Math.max(1, ...(stats.topLocations ?? []).map((l) => l.count));

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-control bg-brand-primary/10 text-brand-primary">
          <Shield className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
            Staff Admin &amp; Analytics
          </h1>
          <p className="text-sm text-ink-muted">
            Real-time recovery metrics, category/location hotspots, and manual dispute overrides.
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="p-5">
          <p className="text-xs font-medium text-ink-muted">Total Reports</p>
          <p className="mt-2 text-3xl font-bold text-ink-primary">{stats.totalReports}</p>
          <p className="mt-1 text-[11px] text-ink-muted">
            {stats.lostCount} lost · {stats.foundCount} found
          </p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-medium text-ink-muted">AI Matches</p>
          <p className="mt-2 text-3xl font-bold text-brand-primary">{stats.totalMatches}</p>
          <p className="mt-1 text-[11px] text-ink-muted">Candidate pairs</p>
        </Card>

        <Card className="p-5">
          <p className="text-xs font-medium text-ink-muted">Returned</p>
          <p className="mt-2 text-3xl font-bold text-status-success">{stats.returnedCount}</p>
          <p className="mt-1 text-[11px] text-ink-muted">Confirmed recoveries</p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-ink-muted">Return Rate</p>
            <TrendingUp className="h-4 w-4 text-status-success" />
          </div>
          <p className="mt-2 text-3xl font-bold text-status-success">{stats.returnRate}%</p>
          <Progress value={stats.returnRate} max={100} className="mt-2" />
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-ink-muted">Avg Recovery Time</p>
            <Clock className="h-4 w-4 text-brand-accent" />
          </div>
          <p className="mt-2 text-3xl font-bold text-ink-primary">
            {stats.avgRecoveryHours === null ? '—' : `${stats.avgRecoveryHours}h`}
          </p>
          <p className="mt-1 text-[11px] text-ink-muted">
            {stats.avgRecoveryHours === null ? 'No returns yet' : 'Across completed cases'}
          </p>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink-primary">
            <BarChart3 className="h-4 w-4 text-brand-primary" />
            Top Categories
          </h2>
          {stats.topCategories.length === 0 ? (
            <p className="mt-4 text-xs text-ink-muted">No reports submitted yet.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {stats.topCategories.map((row) => (
                <div key={row.category} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-ink-primary">{row.category}</span>
                    <span className="text-ink-muted">
                      {row.count} ({row.pct}%)
                    </span>
                  </div>
                  <Progress value={row.count} max={maxCatCount} />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold text-ink-primary">
            <MapPin className="h-4 w-4 text-brand-accent" />
            Top Campus / Space Locations
          </h2>
          {stats.topLocations.length === 0 ? (
            <p className="mt-4 text-xs text-ink-muted">No location data recorded yet.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {stats.topLocations.map((row) => (
                <div key={row.location} className="space-y-1">
                  <div className="flex justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-ink-primary">{row.location}</span>
                    <span className="shrink-0 text-ink-muted">
                      {row.count} ({row.pct}%)
                    </span>
                  </div>
                  <Progress value={row.count} max={maxLocCount} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <Card className="p-6">
        <h2 className="mb-4 text-lg font-semibold text-ink-primary">
          Matches &amp; Manual Overrides
        </h2>
        {data.matches.length === 0 ? (
          <p className="text-xs text-ink-muted">No candidate matches recorded yet.</p>
        ) : (
          <div className="space-y-3">
            {data.matches.map((m) => (
              <div
                key={m.id}
                className="flex flex-col justify-between gap-3 rounded-control border border-line-subtle bg-surface-canvas p-4 sm:flex-row sm:items-center"
              >
                <div>
                  <p className="text-sm font-semibold text-ink-primary">
                    {m.lost_item?.title} ↔ {m.found_item?.title}
                  </p>
                  <div className="mt-1 flex items-center gap-2 text-xs text-ink-muted">
                    <span>Score: {m.score}%</span>
                    <Badge variant="primary">{m.status}</Badge>
                  </div>
                </div>
                <select
                  aria-label="Manual status override"
                  value={m.status}
                  onChange={(e) => handleOverride(m.id, e.target.value)}
                  className="saas-input w-48 py-1.5 text-xs"
                >
                  <option value="candidate">candidate</option>
                  <option value="verifying">verifying</option>
                  <option value="verified">verified (override)</option>
                  <option value="rejected">rejected</option>
                  <option value="returned">returned</option>
                  <option value="closed">closed</option>
                </select>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
