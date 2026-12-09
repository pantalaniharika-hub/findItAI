'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, Sparkles } from 'lucide-react';
import { createClientOrNull } from '@/lib/supabase/client';
import { MatchCard, type MatchRecordView } from '@/components/MatchCard';
import { Card, EmptyState, Skeleton } from '@/components/ui/primitives';

export default function MatchesPage() {
  const [matches, setMatches] = useState<MatchRecordView[]>([]);
  const [userId, setUserId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClientOrNull();
    if (!supabase) {
      setError('Supabase environment variables are not configured.');
      setLoading(false);
      return;
    }

    supabase.auth.getUser().then(({ data, error: authErr }) => {
      if (authErr || !data.user) {
        window.location.href = '/login';
        return;
      }
      setUserId(data.user.id);
    });

    fetch('/api/matches')
      .then(async (r) => {
        if (r.status === 401) throw new Error('UNAUTH');
        const json = (await r.json()) as { matches?: MatchRecordView[]; error?: string };
        if (!r.ok) throw new Error(json.error || 'Failed to load matches.');
        return json.matches ?? [];
      })
      .then(setMatches)
      .catch((err) => {
        if (err instanceof Error && err.message === 'UNAUTH') {
          window.location.href = '/login';
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to fetch matches.');
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
          My Matches
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Ranked matches with confidence badges, attribute comparisons, and AI explanations.
        </p>
      </div>

      {error && (
        <Card className="flex items-start gap-2.5 border-status-error/30 bg-status-error/10 p-4 text-sm text-status-error">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </Card>
      )}

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      ) : matches.length === 0 && !error ? (
        <EmptyState
          icon={Sparkles}
          title="No matches found yet"
          description="When both a Lost and Found report align across pgvector embeddings and Gemini visual checks, ranked matches appear here."
          action={
            <Link
              href="/report/lost"
              className="inline-flex h-10 items-center rounded-control bg-brand-primary px-5 text-sm font-semibold text-white"
            >
              Report Lost Item
            </Link>
          }
        />
      ) : (
        <div className="space-y-6">
          {matches.map((m) => (
            <MatchCard key={m.id} match={m} currentUserId={userId} />
          ))}
        </div>
      )}
    </div>
  );
}
