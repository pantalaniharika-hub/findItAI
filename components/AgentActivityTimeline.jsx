'use client';
import { useEffect, useState } from 'react';
import { Bell, Bot, CheckCircle2, Clock, Eye, FileSearch, Handshake, Loader2, ScanSearch, ShieldCheck, XCircle, } from 'lucide-react';
import { createClientOrNull } from '@/lib/supabase/client';
import { Badge, Card, cn } from '@/components/ui/primitives';
const AGENT_ICONS = {
    'Vision Agent': Eye,
    'Item Analysis Agent': FileSearch,
    'Matching Agent': ScanSearch,
    'Verification Agent': ShieldCheck,
    'Notification Agent': Bell,
    'Recovery Coordinator Agent': Handshake,
};

function summarizeOutput(output) {
    if (!output)
        return 'Waiting for structured output...';
    if (typeof output.canonical_description === 'string')
        return output.canonical_description;
    if (typeof output.object_type === 'string') {
        const colors = Array.isArray(output.colours) ? output.colours.join(', ') : '';
        return `Detected ${output.object_type}${colors ? ` (${colors})` : ''}`;
    }
    if (typeof output.matchesPersisted === 'number') {
        return `Evaluated ${output.candidatesEvaluated ?? 0} candidate(s); persisted ${output.matchesPersisted} match(es).`;
    }
    if (typeof output.summary === 'string')
        return output.summary;
    if (typeof output.proposedLocation === 'string') {
        return `Proposed handover at ${output.proposedLocation}`;
    }
    if (typeof output.notificationId === 'string') {
        return `In-app notification queued (${output.emailSent ? 'email sent' : 'email skipped'}).`;
    }
    return Object.entries(output)
        .slice(0, 3)
        .map(([k, v]) => `${k}: ${String(v)}`)
        .join(' · ');
}

export function AgentActivityTimeline({ itemId, initialRuns, }) {
    const [runs, setRuns] = useState(initialRuns);
    useEffect(() => {
        setRuns(initialRuns);
    }, [initialRuns]);
    useEffect(() => {
        const supabase = createClientOrNull();
        if (!supabase)
            return;
        const channel = supabase
            .channel(`agent-runs-${itemId}-${crypto.randomUUID()}`)
            .on('postgres_changes', {
            event: '*',
            schema: 'public',
            table: 'agent_runs',
            filter: `item_id=eq.${itemId}`,
        }, async () => {
            const { data } = await supabase
                .from('agent_runs')
                .select('*')
                .eq('item_id', itemId)
                .order('created_at', { ascending: true });
            if (data)
                setRuns(data);
        })
            .subscribe();
        return () => {
            supabase.removeChannel(channel);
        };
    }, [itemId]);
    return (<Card className="p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-ink-primary">Agent Activity</h2>
          <p className="text-xs text-ink-muted">
            Live execution timeline powered by Supabase Realtime
          </p>
        </div>
        <Badge variant="accent">Realtime</Badge>
      </div>

      {runs.length === 0 ? (<div className="flex items-center gap-2.5 rounded-control border border-dashed border-line-subtle p-6 text-sm text-ink-muted">
          <Clock className="h-4 w-4 text-brand-primary"/>
          No agent executions logged for this report yet.
        </div>) : (<div className="relative space-y-6 pl-8 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-line-subtle">
          {runs.map((run) => {
                const AgentIcon = AGENT_ICONS[run.agent_name] ?? Bot;
                const isRunning = run.status === 'running';
                const isDone = run.status === 'completed';
                return (<div key={run.id} className="relative">
                {/* Timeline Icon Node */}
                <div className={cn('absolute -left-8 top-0.5 flex h-8 w-8 items-center justify-center rounded-full border bg-surface-card', isRunning
                        ? 'animate-pulse border-brand-primary text-brand-primary shadow-soft'
                        : isDone
                            ? 'border-status-success/40 text-status-success'
                            : 'border-status-error/40 text-status-error')}>
                  {isRunning ? (<Loader2 className="h-4 w-4 animate-spin"/>) : (<AgentIcon className="h-4 w-4"/>)}
                </div>

                <div className="rounded-control border border-line-subtle bg-surface-canvas p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-ink-primary">
                        {run.agent_name}
                      </span>
                      <Badge variant={isDone ? 'success' : isRunning ? 'primary' : 'error'}>
                        {isDone && <CheckCircle2 className="h-3 w-3"/>}
                        {isRunning && <Loader2 className="h-3 w-3 animate-spin"/>}
                        {run.status === 'failed' && <XCircle className="h-3 w-3"/>}
                        {isDone ? 'done' : run.status}
                      </Badge>
                    </div>

                    {typeof run.duration_ms === 'number' && (<span className="text-xs font-medium text-ink-muted">
                        {run.duration_ms} ms
                      </span>)}
                  </div>

                  {run.error_message ? (<p className="mt-2 rounded-control bg-status-error/10 px-3 py-2 text-xs text-status-error">
                      {run.error_message}
                    </p>) : (<p className="mt-2 text-xs leading-relaxed text-ink-secondary">
                      {summarizeOutput(run.output)}
                    </p>)}
                </div>
              </div>);
            })}
        </div>)}
    </Card>);
}
