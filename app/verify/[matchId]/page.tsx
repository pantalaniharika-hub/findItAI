'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Lock,
  ShieldCheck,
} from 'lucide-react';
import { Badge, Button, Card, Progress, Skeleton, useToast } from '@/components/ui/primitives';

interface VerificationAuditEntry {
  timestamp: string;
  event: string;
  attempt: number;
  status: string;
  summary?: string;
}

interface VerificationState {
  id: string;
  match_id: string;
  questions: Array<{ id: string; prompt: string }>;
  attempts: number;
  max_attempts: number;
  locked: boolean;
  status: string;
  last_result: {
    passed?: boolean;
    summary?: string;
    lockUntil?: string | null;
    auditLog?: VerificationAuditEntry[];
  } | null;
}

export default function VerifyMatchPage() {
  const params = useParams<{ matchId: string }>();
  const router = useRouter();
  const { pushToast } = useToast();

  const [vr, setVr] = useState<VerificationState | null>(null);
  const [itemTitle, setItemTitle] = useState('');
  const [stepIdx, setStepIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!params.matchId) return;
    setLoading(true);
    fetch(`/api/verifications/${params.matchId}`)
      .then(async (r) => {
        if (r.status === 401) throw new Error('UNAUTH');
        const json = (await r.json()) as {
          verification: VerificationState;
          match?: { lost_item?: { title?: string } };
          error?: string;
        };
        if (!r.ok) throw new Error(json.error || 'Failed to load verification');
        setVr(json.verification);
        setItemTitle(json.match?.lost_item?.title ?? 'Matched Item');
      })
      .catch((err) => {
        if (err instanceof Error && err.message === 'UNAUTH') {
          window.location.href = '/login';
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to load verification.');
      })
      .finally(() => setLoading(false));
  }, [params.matchId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmitAll = async () => {
    if (!vr) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload = vr.questions.map((q) => ({
        questionId: q.id,
        answer: answers[q.id] ?? '',
      }));
      const res = await fetch(`/api/verifications/${params.matchId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers: payload }),
      });
      const json = (await res.json()) as {
        verification: VerificationState;
        passed: boolean;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || 'Evaluation failed');
      setVr(json.verification);
      if (json.passed) {
        pushToast({
          title: 'Ownership verified!',
          description: 'Opening handover coordination.',
          type: 'success',
        });
        router.push(`/handovers/${params.matchId}`);
      } else {
        setStepIdx(0);
        pushToast({
          title: 'Verification did not pass',
          description: json.verification.locked
            ? '3 attempts used. Temporary 30-minute lock activated.'
            : `Attempt ${json.verification.attempts} of ${json.verification.max_attempts} used.`,
          type: 'error',
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (error || !vr) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <Card className="p-6 text-center text-sm text-status-error">
          {error ?? 'Verification unavailable.'}
        </Card>
      </div>
    );
  }

  const currentQ = vr.questions[stepIdx];
  const totalQ = vr.questions.length;
  const auditLog = Array.isArray(vr.last_result?.auditLog) ? vr.last_result.auditLog : [];
  const lockUntil = vr.last_result?.lockUntil;
  const minsRemaining = lockUntil
    ? Math.max(1, Math.ceil((Date.parse(lockUntil) - Date.now()) / 60000))
    : 30;

  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 py-8 sm:px-6">
      <Link
        href="/matches"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-ink-primary"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to My Matches
      </Link>

      <Card className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line-subtle pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-primary">
              Ownership Verification
            </p>
            <h1 className="mt-1 text-xl font-bold text-ink-primary">{itemTitle}</h1>
          </div>
          <Badge variant={vr.locked ? 'error' : vr.status === 'passed' ? 'success' : 'neutral'}>
            Attempt {vr.attempts}/{vr.max_attempts}
          </Badge>
        </div>

        <div className="mt-5 flex items-start gap-2.5 rounded-control border border-brand-accent/25 bg-brand-accent/5 p-3.5 text-xs text-ink-secondary">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-brand-accent" />
          <span>
            <strong>Zero-leak privacy:</strong> Your private ownership clues and verification
            answers stay isolated by Row Level Security on the server and are never exposed to the
            finder.
          </span>
        </div>

        {vr.status === 'passed' ? (
          <div className="mt-8 space-y-4 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-status-success" />
            <p className="text-lg font-semibold text-ink-primary">Ownership Verified</p>
            <p className="text-xs text-ink-muted">{vr.last_result?.summary}</p>
            <Link
              href={`/handovers/${vr.match_id}`}
              className="inline-flex h-10 items-center gap-2 rounded-control bg-status-success px-5 text-sm font-semibold text-white"
            >
              <ShieldCheck className="h-4 w-4" />
              Proceed to Handover
            </Link>
          </div>
        ) : vr.locked ? (
          <div className="mt-6 space-y-3 rounded-card border border-status-error/30 bg-status-error/10 p-5 text-center">
            <AlertTriangle className="mx-auto h-8 w-8 text-status-error" />
            <h2 className="text-base font-semibold text-status-error">
              Temporary 30-minute lock active (3 attempts used)
            </h2>
            <p className="text-xs text-ink-muted">
              Try again in approximately <strong>{minsRemaining} minute(s)</strong>
              {lockUntil ? ` (until ${new Date(lockUntil).toLocaleTimeString()})` : ''}, or contact
              institution staff for manual review. Expected answers are never disclosed.
            </p>
          </div>
        ) : currentQ ? (
          <div className="mt-6 space-y-5">
            {vr.last_result && !vr.last_result.passed && vr.attempts > 0 && (
              <div className="rounded-control border border-status-warning/30 bg-status-warning/10 p-3 text-xs text-status-warning">
                {vr.last_result.summary}
              </div>
            )}

            <div>
              <div className="mb-2 flex justify-between text-xs font-medium text-ink-muted">
                <span>
                  Question {stepIdx + 1} of {totalQ}
                </span>
                <span>{Math.round(((stepIdx + 1) / totalQ) * 100)}%</span>
              </div>
              <Progress value={stepIdx + 1} max={totalQ} />
            </div>

            <div>
              <label
                htmlFor="verify-answer"
                className="block text-base font-semibold text-ink-primary"
              >
                {currentQ.prompt}
              </label>
              <textarea
                id="verify-answer"
                rows={4}
                className="saas-input mt-3"
                placeholder="Type your private answer..."
                value={answers[currentQ.id] ?? ''}
                onChange={(e) => setAnswers((prev) => ({ ...prev, [currentQ.id]: e.target.value }))}
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={stepIdx === 0}
                onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              >
                <ArrowLeft className="h-4 w-4" />
                Previous
              </Button>

              {stepIdx < totalQ - 1 ? (
                <Button
                  type="button"
                  disabled={!answers[currentQ.id]?.trim()}
                  onClick={() => setStepIdx((i) => i + 1)}
                >
                  Next
                  <ArrowRight className="h-4 w-4" />
                </Button>
              ) : (
                <Button
                  type="button"
                  loading={submitting}
                  disabled={!answers[currentQ.id]?.trim()}
                  onClick={handleSubmitAll}
                >
                  Submit &amp; Verify
                </Button>
              )}
            </div>
          </div>
        ) : null}
      </Card>

      {auditLog.length > 0 && (
        <Card className="p-5">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-primary">
            <Clock className="h-4 w-4 text-brand-primary" />
            Verification Audit Log
          </h2>
          <div className="mt-3 space-y-2">
            {auditLog.map((entry, idx) => (
              <div
                key={`${entry.timestamp}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-line-subtle bg-surface-canvas px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-ink-primary">
                    {entry.event.replace(/_/g, ' ')}
                  </span>
                  {entry.summary && <p className="mt-0.5 text-ink-muted">{entry.summary}</p>}
                </div>
                <span className="text-[11px] text-ink-muted">
                  {new Date(entry.timestamp).toLocaleTimeString()}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
