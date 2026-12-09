import Link from 'next/link';
import {
  ArrowRight,
  Bell,
  Bot,
  CheckCircle2,
  Eye,
  FileSearch,
  Handshake,
  Lock,
  ScanSearch,
  ShieldCheck,
} from 'lucide-react';
import { Badge, Card } from '@/components/ui/primitives';

const HOW_IT_WORKS = [
  {
    step: '1',
    title: 'Report lost or found',
    description:
      'Upload a photo, location, and timestamp. Lost reports include a private section never shared with anyone else.',
  },
  {
    step: '2',
    title: 'AI agents analyze & match',
    description:
      'Six coordinated agents extract visual clues, embed descriptions in pgvector, and rank candidate matches with clear explanations.',
  },
  {
    step: '3',
    title: 'Verify privately & recover',
    description:
      'Claimants answer AI-generated ownership questions one at a time before unlocking a one-time QR handover.',
  },
];

const SIX_AGENTS = [
  {
    icon: Eye,
    name: 'Vision Agent',
    role: 'Inspects uploaded photos to detect object type, colours, material, brand, visible text, and unique marks.',
  },
  {
    icon: FileSearch,
    name: 'Item Analysis Agent',
    role: 'Combines image and text details into one canonical description and stores a 768-d pgvector embedding.',
  },
  {
    icon: ScanSearch,
    name: 'Matching Agent',
    role: 'Runs cosine similarity search, scores location/time/features, and compares top photos side-by-side.',
  },
  {
    icon: ShieldCheck,
    name: 'Verification Agent',
    role: 'Generates 3–5 non-leaking questions from private details and judges answers semantically (3-attempt lock).',
  },
  {
    icon: Bell,
    name: 'Notification Agent',
    role: 'Crafts privacy-safe alerts and delivers them via Supabase Realtime when Smart Watching finds a match.',
  },
  {
    icon: Handshake,
    name: 'Recovery Coordinator Agent',
    role: 'Suggests safe pickup spots and time slots, shares contacts post-verification, and validates one-time QR returns.',
  },
];

export default function LandingPage() {
  return (
    <div className="bg-surface-canvas">
      <section className="mx-auto max-w-6xl px-4 pb-20 pt-16 sm:px-6 lg:px-8 lg:pt-24">
        <div className="mx-auto max-w-3xl text-center">
          <Badge variant="primary" className="mb-6">
            AI-Powered Lost &amp; Found Platform
          </Badge>

          <h1 className="text-4xl font-bold tracking-tight text-ink-primary sm:text-5xl lg:text-6xl">
            Lost items. <span className="text-brand-primary">Found connections.</span>
          </h1>

          <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-ink-muted sm:text-lg">
            FindIt AI helps campuses, events, and public spaces reunite lost belongings with their
            owners using multimodal visual matching, private ownership verification, and safe
            handovers.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
            <Link
              href="/report/lost"
              className="inline-flex h-12 items-center gap-2 rounded-control bg-brand-primary px-6 text-sm font-semibold text-white shadow-soft transition hover:bg-brand-primaryHover"
            >
              Report Lost
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/report/found"
              className="inline-flex h-12 items-center gap-2 rounded-control border border-line-subtle bg-surface-card px-6 text-sm font-semibold text-ink-primary shadow-soft transition hover:bg-surface-muted"
            >
              Report Found
            </Link>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-xs font-medium text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-4 w-4 text-brand-primary" />
              Private clues isolated by RLS
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Bot className="h-4 w-4 text-brand-accent" />6 specialized Gemini agents
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-status-success" />
              One-time QR handovers
            </span>
          </div>
        </div>
      </section>

      <section
        id="how-it-works"
        className="scroll-mt-20 border-y border-line-subtle bg-surface-card py-20"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-primary">
              How it works
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-ink-primary sm:text-4xl">
              Three steps to bring belongings home
            </h2>
          </div>

          <div className="mt-12 grid gap-8 md:grid-cols-3">
            {HOW_IT_WORKS.map((item) => (
              <div
                key={item.step}
                className="rounded-card border border-line-subtle bg-surface-canvas p-7"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-control bg-brand-primary text-sm font-bold text-white">
                  {item.step}
                </div>
                <h3 className="mt-5 text-lg font-semibold text-ink-primary">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="agents" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-wider text-brand-accent">
            Multi-Agent Architecture
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-ink-primary sm:text-4xl">
            Six AI agents working behind every report
          </h2>
          <p className="mt-3 text-sm text-ink-muted">
            Every run is persisted in PostgreSQL and streamed live in the Agent Activity timeline.
          </p>
        </div>

        <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {SIX_AGENTS.map((agent) => {
            const Icon = agent.icon;
            return (
              <Card key={agent.name} className="p-6 transition hover:shadow-elevated">
                <div className="flex h-11 w-11 items-center justify-center rounded-control bg-brand-primary/10 text-brand-primary">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-ink-primary">{agent.name}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-muted">{agent.role}</p>
              </Card>
            );
          })}
        </div>
      </section>
    </div>
  );
}
