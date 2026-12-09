import Link from 'next/link';
import { AlertTriangle, Calendar, MapPin, Package, ShieldCheck, Sparkles, } from 'lucide-react';
import { Badge, Card, Progress } from '@/components/ui/primitives';

function CircularScoreRing({ score }) {
    const radius = 34;
    const circumference = 2 * Math.PI * radius;
    const clamped = Math.min(100, Math.max(0, score));
    const offset = circumference - (clamped / 100) * circumference;
    return (<div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
      <svg className="h-24 w-24 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
        <circle cx="40" cy="40" r={radius} fill="none" stroke="currentColor" strokeWidth="7" className="text-surface-muted"/>
        <circle cx="40" cy="40" r={radius} fill="none" stroke="currentColor" strokeWidth="7" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={offset} className="text-brand-primary transition-all duration-500"/>
      </svg>
      <div className="absolute text-center">
        <span className="text-lg font-bold text-ink-primary">{Math.round(clamped)}%</span>
        <p className="text-[10px] font-medium text-ink-muted">Match</p>
      </div>
    </div>);
}

export function MatchCard({ match, currentUserId, }) {
    const isLostOwner = match.lost_item.owner_id === currentUserId;
    const isVerified = ['verified', 'handover_scheduled', 'returned', 'closed'].includes(match.status);
    const factors = [
        { label: 'Semantic & Visual Similarity', val: match.breakdown_json?.semanticVisualSimilarity ?? 0, max: 45 },
        { label: 'Category Compatibility', val: match.breakdown_json?.categoryCompatibility ?? 0, max: 15 },
        { label: 'Location Proximity', val: match.breakdown_json?.locationProximity ?? 0, max: 15 },
        { label: 'Time Proximity', val: match.breakdown_json?.timeProximity ?? 0, max: 15 },
        { label: 'Distinguishing Features', val: match.breakdown_json?.distinguishingFeatures ?? 0, max: 10 },
    ];
    return (<Card className="p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line-subtle pb-4">
        <div className="flex items-center gap-2">
          <Badge variant="primary">{match.status.replace('_', ' ')}</Badge>
          <span className="text-xs text-ink-muted">
            {match.lost_item.report_code} ↔ {match.found_item.report_code}
          </span>
        </div>

        <div>
          {isVerified ? (<Link href={`/handovers/${match.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-control bg-status-success px-4 text-xs font-semibold text-white shadow-soft">
              <ShieldCheck className="h-4 w-4"/>
              Coordinate Handover
            </Link>) : isLostOwner ? (<Link href={`/verify/${match.id}`} className="inline-flex h-9 items-center gap-1.5 rounded-control bg-brand-primary px-4 text-xs font-semibold text-white shadow-soft hover:bg-brand-primaryHover">
              <ShieldCheck className="h-4 w-4"/>
              Verify Ownership
            </Link>) : (<span className="text-xs font-medium text-ink-muted">
              Awaiting owner verification
            </span>)}
        </div>
      </div>

      {/* Side-by-side cards + Circular Score Indicator */}
      <div className="mt-5 grid items-center gap-5 lg:grid-cols-12">
        <div className="rounded-card border border-line-subtle bg-surface-canvas p-4 lg:col-span-5">
          <Badge variant="primary" className="mb-3">Lost Item</Badge>
          <div className="flex items-start gap-3.5">
            {match.lost_item.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={match.lost_item.image_url} alt={match.lost_item.title} className="h-16 w-16 shrink-0 rounded-control object-cover"/>) : (<div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-control bg-surface-muted text-ink-muted">
                <Package className="h-6 w-6"/>
              </div>)}
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-ink-primary">
                {match.lost_item.title}
              </h3>
              <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
                <MapPin className="h-3.5 w-3.5 text-brand-primary"/>
                {match.lost_item.location_text}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted">
                <Calendar className="h-3.5 w-3.5"/>
                {new Date(match.lost_item.event_time).toLocaleDateString()}
              </p>
            </div>
          </div>
        </div>

        <div className="flex justify-center lg:col-span-2">
          <CircularScoreRing score={match.score}/>
        </div>

        <div className="rounded-card border border-line-subtle bg-surface-canvas p-4 lg:col-span-5">
          <Badge variant="accent" className="mb-3">Found Item</Badge>
          <div className="flex items-start gap-3.5">
            {match.found_item.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={match.found_item.image_url} alt={match.found_item.title} className="h-16 w-16 shrink-0 rounded-control object-cover"/>) : (<div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-control bg-surface-muted text-ink-muted">
                <Package className="h-6 w-6"/>
              </div>)}
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-ink-primary">
                {match.found_item.title}
              </h3>
              <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
                <MapPin className="h-3.5 w-3.5 text-brand-accent"/>
                {match.found_item.location_text}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted">
                <Calendar className="h-3.5 w-3.5"/>
                {new Date(match.found_item.event_time).toLocaleDateString()}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Horizontal Scoring Factor Bars */}
      <div className="mt-6 space-y-3">
        {factors.map((f) => (<div key={f.label} className="grid items-center gap-2 sm:grid-cols-12">
            <span className="text-xs font-medium text-ink-secondary sm:col-span-4">{f.label}</span>
            <div className="sm:col-span-6">
              <Progress value={f.val} max={f.max}/>
            </div>
            <span className="text-right text-xs font-semibold text-ink-primary sm:col-span-2">
              {f.val} / {f.max}
            </span>
          </div>))}
      </div>

      {/* Highlighted AI Explanation Callout */}
      <div className="mt-6 rounded-card border border-brand-primary/20 bg-brand-primary/5 p-4">
        <div className="flex items-start gap-2.5">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary"/>
          <div className="text-sm">
            <p className="font-semibold text-ink-primary">AI Match Explanation</p>
            <p className="mt-1 leading-relaxed text-ink-secondary">{match.explanation}</p>
          </div>
        </div>

        {Array.isArray(match.mismatches) && match.mismatches.length > 0 && (<div className="mt-3 flex items-start gap-2 rounded-control border border-status-warning/25 bg-status-warning/10 p-3 text-xs text-status-warning">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/>
            <span>
              <strong>Discrepancies:</strong> {match.mismatches.join(' · ')}
            </span>
          </div>)}
      </div>
    </Card>);
}
