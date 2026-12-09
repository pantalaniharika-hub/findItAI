'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowLeft, Calendar, Lock, MapPin, Package, RotateCw, Sparkles } from 'lucide-react';
import { AgentActivityTimeline, type AgentRunRow } from '@/components/AgentActivityTimeline';
import { Badge, Button, Card, Skeleton, useToast } from '@/components/ui/primitives';

interface ItemDetailPayload {
  item: {
    id: string;
    report_code: string;
    type: 'lost' | 'found';
    status: string;
    category: string;
    title: string;
    description: string;
    canonical_description: string | null;
    image_url: string | null;
    location_text: string;
    kept_location: string | null;
    event_time: string;
  };
  agentRuns: AgentRunRow[];
  ownPrivateDetails: string | null;
  isOwner: boolean;
}

export default function ItemDetailPage() {
  const params = useParams<{ id: string }>();
  const { pushToast } = useToast();

  const [data, setData] = useState<ItemDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!params.id) return;
    setLoading(true);
    fetch(`/api/items/${params.id}`)
      .then(async (r) => {
        if (r.status === 401) throw new Error('UNAUTH');
        const json = (await r.json()) as ItemDetailPayload & { error?: string };
        if (!r.ok) throw new Error(json.error || 'Failed to load item');
        return json;
      })
      .then(setData)
      .catch((err) => {
        if (err instanceof Error && err.message === 'UNAUTH') {
          window.location.href = '/login';
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to load report.');
      })
      .finally(() => setLoading(false));
  }, [params.id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleRerunPipeline = async () => {
    if (!params.id) return;
    setAnalyzing(true);
    try {
      const res = await fetch(`/api/items/${params.id}/analyze`, { method: 'POST' });
      const json = (await res.json()) as {
        error?: string;
        result?: { matchResult?: { matchesPersisted?: number } };
      };
      if (!res.ok) throw new Error(json.error || 'Pipeline execution failed');
      pushToast({
        title: 'AI Pipeline Completed',
        description: `Matches found: ${json.result?.matchResult?.matchesPersisted ?? 0}`,
        type: 'success',
      });
      load();
    } catch (err) {
      pushToast({
        title: 'Pipeline failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      });
    } finally {
      setAnalyzing(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <Card className="p-6 text-center text-sm text-status-error">
          {error ?? 'Report not found.'}
        </Card>
      </div>
    );
  }

  const { item, agentRuns, ownPrivateDetails, isOwner } = data;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Dashboard
      </Link>

      <Card className="p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line-subtle pb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={item.type === 'lost' ? 'primary' : 'accent'}>
                {item.type === 'lost' ? 'Lost' : 'Found'}
              </Badge>
              <span className="text-xs font-medium text-ink-muted">{item.report_code}</span>
              <Badge variant="success">{item.status.replace('_', ' ')}</Badge>
            </div>
            <h1 className="mt-2.5 text-2xl font-bold text-ink-primary sm:text-3xl">{item.title}</h1>
            <p className="mt-1 text-sm font-medium text-brand-primary">{item.category}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/matches"
              className="inline-flex h-10 items-center gap-1.5 rounded-control border border-line-subtle bg-surface-card px-4 text-xs font-semibold text-ink-primary hover:bg-surface-muted"
            >
              <Sparkles className="h-4 w-4 text-brand-accent" />
              View Matches
            </Link>
            {isOwner && (
              <Button onClick={handleRerunPipeline} loading={analyzing}>
                <RotateCw className="h-4 w-4" />
                Run AI Pipeline
              </Button>
            )}
          </div>
        </div>

        {item.status === 'open' && (
          <div className="mt-5 flex items-start gap-2.5 rounded-control border border-brand-accent/25 bg-brand-accent/5 p-3.5 text-xs text-ink-secondary">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-brand-accent" />
            <span>
              <strong>Smart Watching Active:</strong> No match crossed threshold yet, so this report
              remains open and will automatically match and notify you when a new{' '}
              {item.type === 'lost' ? 'found' : 'lost'} report arrives.
            </span>
          </div>
        )}

        <div className="mt-6 grid gap-6 md:grid-cols-12">
          <div className="md:col-span-5">
            {item.image_url ? (
              <div className="relative h-64 w-full overflow-hidden rounded-card border border-line-subtle bg-surface-muted">
                <Image
                  src={item.image_url}
                  alt={item.title}
                  fill
                  sizes="(max-width: 768px) 100vw, 400px"
                  loading="lazy"
                  className="object-cover"
                />
              </div>
            ) : (
              <div className="flex h-56 items-center justify-center rounded-card border border-line-subtle bg-surface-muted text-ink-muted">
                <Package className="h-10 w-10" />
              </div>
            )}
          </div>

          <div className="space-y-4 md:col-span-7">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                Description
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-secondary">{item.description}</p>
            </div>

            {item.canonical_description && (
              <div className="rounded-control border border-brand-primary/20 bg-brand-primary/5 p-4">
                <p className="text-xs font-semibold text-brand-primary">Canonical AI Summary</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                  {item.canonical_description}
                </p>
              </div>
            )}

            <div className="space-y-2 text-xs text-ink-muted">
              <p className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-brand-primary" />
                Location: <span className="font-medium text-ink-primary">{item.location_text}</span>
              </p>
              {item.kept_location && (
                <p className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-brand-accent" />
                  Currently kept at:{' '}
                  <span className="font-medium text-ink-primary">{item.kept_location}</span>
                </p>
              )}
              <p className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-ink-muted" />
                {new Date(item.event_time).toLocaleString()}
              </p>
            </div>

            {item.type === 'lost' && (
              <div className="rounded-control border border-line-subtle bg-surface-canvas p-4 text-xs">
                <p className="flex items-center gap-1.5 font-semibold text-ink-primary">
                  <Lock className="h-3.5 w-3.5 text-brand-primary" />
                  Private Ownership Details
                </p>
                <p className="mt-1 text-ink-muted">
                  {isOwner && ownPrivateDetails
                    ? ownPrivateDetails
                    : 'Protected by Row Level Security — only visible to the submitting owner.'}
                </p>
              </div>
            )}
          </div>
        </div>
      </Card>

      <AgentActivityTimeline itemId={item.id} initialRuns={agentRuns} />
    </div>
  );
}
