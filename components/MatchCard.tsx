import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  HelpCircle,
  MapPin,
  Package,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Badge, Card, Progress, cn } from '@/components/ui/primitives';

export interface MatchItemSummary {
  id: string;
  report_code: string;
  title: string;
  category: string;
  description: string;
  image_url: string | null;
  location_text: string;
  kept_location?: string | null;
  event_time: string;
  vision_json?: { object_type?: string } | null;
  distinguishing_features?: string[];
  owner_id: string;
  status: string;
}

export interface MatchRecordView {
  id: string;
  score: number;
  status: string;
  explanation: string;
  mismatches?: string[];
  breakdown_json?: {
    semanticVisualSimilarity?: number;
    categoryCompatibility?: number;
    locationProximity?: number;
    timeProximity?: number;
    distinguishingFeatures?: number;
  };
  lost_item: MatchItemSummary;
  found_item: MatchItemSummary;
}

function CircularScoreRing({ score }: { score: number }) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, score));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
      <svg className="h-24 w-24 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="7"
          className="text-surface-muted"
        />
        <circle
          cx="40"
          cy="40"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="text-brand-primary transition-all duration-500"
        />
      </svg>
      <div className="absolute text-center">
        <span className="text-lg font-bold text-ink-primary">{Math.round(clamped)}%</span>
        <p className="text-[10px] font-medium text-ink-muted">Match</p>
      </div>
    </div>
  );
}

function getConfidenceMeta(score: number): {
  label: string;
  variant: 'success' | 'accent' | 'warning';
} {
  if (score >= 75) return { label: 'High Confidence', variant: 'success' };
  if (score >= 55) return { label: 'Medium Confidence', variant: 'accent' };
  return { label: 'Low Confidence', variant: 'warning' };
}

function buildWhyNotHigher(
  match: MatchRecordView,
  b: NonNullable<MatchRecordView['breakdown_json']>,
): string {
  const reasons: string[] = [];
  if (Array.isArray(match.mismatches) && match.mismatches.length > 0) {
    reasons.push(...match.mismatches.slice(0, 2));
  }
  if ((b.categoryCompatibility ?? 0) < 15) {
    reasons.push('Reported categories are not an identical match.');
  }
  if ((b.locationProximity ?? 0) < 10) {
    reasons.push('Locations differ or lack exact GPS overlap.');
  }
  if ((b.timeProximity ?? 0) < 10) {
    reasons.push('Noticeable time gap between lost and found timestamps.');
  }
  if ((b.distinguishingFeatures ?? 0) < 6) {
    reasons.push('Limited overlap in listed distinguishing features.');
  }
  if (!match.lost_item.image_url || !match.found_item.image_url) {
    reasons.push('One report has no photo, capping multimodal visual confirmation.');
  }
  const uniqueReasons = [...new Set(reasons)];
  if (uniqueReasons.length === 0) {
    return match.score >= 90
      ? 'Near-maximum alignment; only minor wording or timestamp differences keep it below 100%.'
      : 'Moderate text/visual confidence leaves room for manual verification before confirming.';
  }
  return uniqueReasons.slice(0, 3).join(' ');
}

function MatchCardBase({
  match,
  currentUserId,
}: {
  match: MatchRecordView;
  currentUserId: string;
}) {
  const isLostOwner = match.lost_item.owner_id === currentUserId;
  const isVerified = ['verified', 'handover_scheduled', 'returned', 'closed'].includes(
    match.status,
  );
  const b = match.breakdown_json ?? {};
  const confidence = getConfidenceMeta(Number(match.score ?? 0));

  const factors = [
    { label: 'Semantic & Visual Similarity', val: b.semanticVisualSimilarity ?? 0, max: 45 },
    { label: 'Category Compatibility', val: b.categoryCompatibility ?? 0, max: 15 },
    { label: 'Location Proximity', val: b.locationProximity ?? 0, max: 15 },
    { label: 'Time Proximity', val: b.timeProximity ?? 0, max: 15 },
    { label: 'Distinguishing Features', val: b.distinguishingFeatures ?? 0, max: 10 },
  ];

  const comparisonRows = [
    {
      label: 'Category',
      lostVal: match.lost_item.category,
      foundVal: match.found_item.category,
      aligned: (b.categoryCompatibility ?? 0) >= 15,
    },
    {
      label: 'Location',
      lostVal: match.lost_item.location_text,
      foundVal: match.found_item.location_text,
      aligned: (b.locationProximity ?? 0) >= 9,
    },
    {
      label: 'Event Time',
      lostVal: new Date(match.lost_item.event_time).toLocaleDateString(),
      foundVal: new Date(match.found_item.event_time).toLocaleDateString(),
      aligned: (b.timeProximity ?? 0) >= 10,
    },
    {
      label: 'Visual / Traits',
      lostVal:
        match.lost_item.vision_json?.object_type ||
        match.lost_item.distinguishing_features?.slice(0, 2).join(', ') ||
        (match.lost_item.image_url ? 'Photo uploaded' : 'Text only'),
      foundVal:
        match.found_item.vision_json?.object_type ||
        match.found_item.distinguishing_features?.slice(0, 2).join(', ') ||
        (match.found_item.image_url ? 'Photo uploaded' : 'Text only'),
      aligned: (b.semanticVisualSimilarity ?? 0) >= 28,
    },
  ];

  const whyNotHigher = buildWhyNotHigher(match, b);

  return (
    <Card className="p-6 transition hover:shadow-elevated">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-line-subtle pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="primary">{match.status.replace('_', ' ')}</Badge>
          <Badge variant={confidence.variant}>{confidence.label}</Badge>
          <span className="text-xs text-ink-muted">
            {match.lost_item.report_code} ↔ {match.found_item.report_code}
          </span>
        </div>

        <div>
          {isVerified ? (
            <Link
              href={`/handovers/${match.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-control bg-status-success px-4 text-xs font-semibold text-white shadow-soft"
            >
              <ShieldCheck className="h-4 w-4" />
              Coordinate Handover
            </Link>
          ) : isLostOwner ? (
            <Link
              href={`/verify/${match.id}`}
              className="inline-flex h-9 items-center gap-1.5 rounded-control bg-brand-primary px-4 text-xs font-semibold text-white shadow-soft hover:bg-brand-primaryHover"
            >
              <ShieldCheck className="h-4 w-4" />
              Verify Ownership
            </Link>
          ) : (
            <span className="text-xs font-medium text-ink-muted">Awaiting owner verification</span>
          )}
        </div>
      </div>

      <div className="mt-5 grid items-center gap-5 lg:grid-cols-12">
        <div className="rounded-card border border-line-subtle bg-surface-canvas p-4 lg:col-span-5">
          <Badge variant="primary" className="mb-3">
            Lost Item
          </Badge>
          <div className="flex items-start gap-3.5">
            {match.lost_item.image_url ? (
              <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-control bg-surface-muted">
                <Image
                  src={match.lost_item.image_url}
                  alt={match.lost_item.title}
                  fill
                  sizes="64px"
                  loading="lazy"
                  className="object-cover"
                />
              </div>
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-control bg-surface-muted text-ink-muted">
                <Package className="h-6 w-6" />
              </div>
            )}
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-ink-primary">
                {match.lost_item.title}
              </h3>
              <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
                <MapPin className="h-3.5 w-3.5 text-brand-primary" />
                {match.lost_item.location_text}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted">
                <Calendar className="h-3.5 w-3.5" />
                {new Date(match.lost_item.event_time).toLocaleDateString()}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center gap-1 lg:col-span-2">
          <CircularScoreRing score={match.score} />
        </div>

        <div className="rounded-card border border-line-subtle bg-surface-canvas p-4 lg:col-span-5">
          <Badge variant="accent" className="mb-3">
            Found Item
          </Badge>
          <div className="flex items-start gap-3.5">
            {match.found_item.image_url ? (
              <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-control bg-surface-muted">
                <Image
                  src={match.found_item.image_url}
                  alt={match.found_item.title}
                  fill
                  sizes="64px"
                  loading="lazy"
                  className="object-cover"
                />
              </div>
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-control bg-surface-muted text-ink-muted">
                <Package className="h-6 w-6" />
              </div>
            )}
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-ink-primary">
                {match.found_item.title}
              </h3>
              <p className="mt-1 flex items-center gap-1 text-xs text-ink-muted">
                <MapPin className="h-3.5 w-3.5 text-brand-accent" />
                {match.found_item.location_text}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted">
                <Calendar className="h-3.5 w-3.5" />
                {new Date(match.found_item.event_time).toLocaleDateString()}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {comparisonRows.map((row) => (
          <div
            key={row.label}
            className={cn(
              'rounded-control border p-3 text-xs',
              row.aligned
                ? 'border-status-success/30 bg-status-success/10'
                : 'border-status-warning/30 bg-status-warning/10',
            )}
          >
            <div className="flex items-center justify-between gap-1 font-semibold">
              <span className={row.aligned ? 'text-status-success' : 'text-status-warning'}>
                {row.label}
              </span>
              {row.aligned ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-status-success" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5 text-status-warning" />
              )}
            </div>
            <p className="mt-1 truncate text-ink-primary">Lost: {row.lostVal}</p>
            <p className="truncate text-ink-muted">Found: {row.foundVal}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 space-y-3">
        {factors.map((f) => (
          <div key={f.label} className="grid items-center gap-2 sm:grid-cols-12">
            <span className="text-xs font-medium text-ink-secondary sm:col-span-4">{f.label}</span>
            <div className="sm:col-span-6">
              <Progress value={f.val} max={f.max} />
            </div>
            <span className="text-right text-xs font-semibold text-ink-primary sm:col-span-2">
              {f.val} / {f.max}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-6 space-y-3 rounded-card border border-brand-primary/20 bg-brand-primary/5 p-4">
        <div className="flex items-start gap-2.5">
          <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary" />
          <div className="text-sm">
            <p className="font-semibold text-ink-primary">AI Match Explanation</p>
            <p className="mt-1 leading-relaxed text-ink-secondary">{match.explanation}</p>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-control border border-status-warning/25 bg-status-warning/10 p-3 text-xs text-status-warning">
          <HelpCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong>Why not a higher score?</strong> {whyNotHigher}
          </span>
        </div>
      </div>
    </Card>
  );
}

export const MatchCard = React.memo(MatchCardBase);
