'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle2,
  FilePlus2,
  FolderOpen,
  LogOut,
  Package,
  PackageCheck,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { createClientOrNull } from '@/lib/supabase/client';
import {
  Badge,
  type BadgeVariant,
  Button,
  Card,
  EmptyState,
  Skeleton,
} from '@/components/ui/primitives';

interface AuthUserSummary {
  name: string;
  email: string;
  avatarUrl: string | null;
}

interface DashboardItem {
  id: string;
  report_code: string;
  type: 'lost' | 'found';
  status: string;
  category: string;
  title: string;
  image_url: string | null;
  location_text: string;
  event_time: string;
}

const STATUS_BADGE: Record<string, { label: string; variant: BadgeVariant }> = {
  open: { label: 'Open · Smart Watching', variant: 'primary' },
  match_found: { label: 'Match Found', variant: 'accent' },
  verifying: { label: 'Verifying', variant: 'warning' },
  verified: { label: 'Verified', variant: 'success' },
  handover_scheduled: { label: 'Handover Scheduled', variant: 'accent' },
  returned: { label: 'Returned', variant: 'success' },
  closed: { label: 'Closed', variant: 'neutral' },
};

export default function DashboardPage() {
  const router = useRouter();
  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [items, setItems] = useState<DashboardItem[]>([]);
  const [matchCount, setMatchCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const supabase = createClientOrNull();
    if (!supabase) {
      router.replace('/login?error=supabase_not_configured');
      return;
    }

    let active = true;

    async function loadDashboard() {
      if (!supabase) return;
      const { data: userData, error: authErr } = await supabase.auth.getUser();
      if (!active) return;

      if (authErr || !userData.user) {
        router.replace('/login');
        return;
      }

      const u = userData.user;
      const { data: profile } = await supabase
        .from('profiles')
        .select('full_name, avatar_url, email')
        .eq('id', u.id)
        .maybeSingle();

      if (!active) return;
      setAuthUser({
        name:
          (profile?.full_name as string | undefined) ||
          (u.user_metadata?.full_name as string | undefined) ||
          (u.user_metadata?.name as string | undefined) ||
          u.email?.split('@')[0] ||
          'FindIt User',
        email: (profile?.email as string | undefined) || u.email || '',
        avatarUrl:
          (profile?.avatar_url as string | undefined) ||
          (u.user_metadata?.avatar_url as string | undefined) ||
          (u.user_metadata?.picture as string | undefined) ||
          null,
      });

      try {
        const [itemsRes, matchesRes] = await Promise.all([
          fetch('/api/items?mine=true'),
          fetch('/api/matches'),
        ]);
        if (itemsRes.ok) {
          const j = (await itemsRes.json()) as { items?: DashboardItem[] };
          if (active) setItems(j.items ?? []);
        }
        if (matchesRes.ok) {
          const mj = (await matchesRes.json()) as { matches?: unknown[] };
          if (active) setMatchCount((mj.matches ?? []).length);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load dashboard reports.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadDashboard();
    return () => {
      active = false;
    };
  }, [router]);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      const supabase = createClientOrNull();
      if (supabase) await supabase.auth.signOut();
      router.replace('/login');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign out failed.');
      setSigningOut(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <Skeleton className="h-24 w-full" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  const activeReports = items.filter((i) => !['returned', 'closed'].includes(i.status)).length;
  const pendingVerification = items.filter((i) =>
    ['match_found', 'verifying'].includes(i.status),
  ).length;
  const returnedCount = items.filter((i) => ['returned', 'closed'].includes(i.status)).length;

  const summaryCards = [
    {
      label: 'Active reports',
      value: activeReports,
      icon: FolderOpen,
      tone: 'text-brand-primary bg-brand-primary/10',
    },
    {
      label: 'Matches found',
      value: matchCount,
      icon: Sparkles,
      tone: 'text-brand-accent bg-brand-accent/10',
    },
    {
      label: 'Pending verification',
      value: pendingVerification,
      icon: ShieldCheck,
      tone: 'text-status-warning bg-status-warning/10',
    },
    {
      label: 'Returned',
      value: returnedCount,
      icon: CheckCircle2,
      tone: 'text-status-success bg-status-success/10',
    },
  ];

  const initials = (authUser?.name || authUser?.email || 'U').slice(0, 2).toUpperCase();

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      {authUser && (
        <Card className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            {authUser.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={authUser.avatarUrl}
                alt={authUser.name}
                className="h-14 w-14 rounded-full border border-line-subtle object-cover"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-primary text-base font-bold text-white">
                {initials}
              </div>
            )}
            <div>
              <h1 className="text-xl font-bold text-ink-primary sm:text-2xl">{authUser.name}</h1>
              <p className="text-sm text-ink-muted">{authUser.email}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/report/lost"
              className="inline-flex h-10 items-center gap-2 rounded-control bg-brand-primary px-4 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-primaryHover"
            >
              <FilePlus2 className="h-4 w-4" />
              Report Lost
            </Link>
            <Link
              href="/report/found"
              className="inline-flex h-10 items-center gap-2 rounded-control border border-line-subtle bg-surface-card px-4 text-sm font-semibold text-ink-primary shadow-soft transition hover:bg-surface-muted"
            >
              <PackageCheck className="h-4 w-4" />
              Report Found
            </Link>
            <Button variant="danger" onClick={handleSignOut} loading={signingOut}>
              <LogOut className="h-4 w-4" />
              Sign out
            </Button>
          </div>
        </Card>
      )}

      {error && (
        <Card className="flex items-start gap-2.5 border-status-error/30 bg-status-error/10 p-4 text-sm text-status-error">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </Card>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label} className="p-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-ink-muted">{card.label}</span>
                <div
                  className={`flex h-9 w-9 items-center justify-center rounded-control ${card.tone}`}
                >
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <p className="mt-3 text-3xl font-bold text-ink-primary">{card.value}</p>
            </Card>
          );
        })}
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-ink-primary">My Reports</h2>
          <Link
            href="/matches"
            className="text-xs font-semibold text-brand-primary hover:underline"
          >
            View Matches →
          </Link>
        </div>

        {items.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No reports yet"
            description="Create a Lost or Found item report to launch our six-agent AI detective pipeline."
            action={
              <Link
                href="/report/lost"
                className="inline-flex h-10 items-center gap-2 rounded-control bg-brand-primary px-5 text-sm font-semibold text-white"
              >
                Report Lost Item
              </Link>
            }
          />
        ) : (
          <div className="grid gap-4">
            {items.map((item) => {
              const badge = STATUS_BADGE[item.status] ?? {
                label: item.status,
                variant: 'neutral' as BadgeVariant,
              };
              return (
                <Link key={item.id} href={`/items/${item.id}`}>
                  <Card className="flex flex-col justify-between gap-4 p-4 transition hover:shadow-elevated sm:flex-row sm:items-center">
                    <div className="flex items-center gap-4">
                      {item.image_url ? (
                        <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-control border border-line-subtle bg-surface-muted">
                          <Image
                            src={item.image_url}
                            alt={item.title}
                            fill
                            sizes="56px"
                            loading="lazy"
                            className="object-cover"
                          />
                        </div>
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-control bg-surface-muted text-ink-muted">
                          <Package className="h-6 w-6" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant={item.type === 'lost' ? 'primary' : 'accent'}>
                            {item.type === 'lost' ? 'Lost' : 'Found'}
                          </Badge>
                          <span className="text-xs font-medium text-ink-muted">
                            {item.report_code}
                          </span>
                        </div>
                        <h3 className="mt-1 truncate text-sm font-semibold text-ink-primary">
                          {item.title}
                        </h3>
                        <p className="truncate text-xs text-ink-muted">
                          {item.category} · {item.location_text}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <Badge variant={badge.variant}>{badge.label}</Badge>
                      <span className="text-xs font-medium text-brand-primary">Details →</span>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
