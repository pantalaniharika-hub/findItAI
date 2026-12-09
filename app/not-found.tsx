import Link from 'next/link';
import { Card } from '@/components/ui/primitives';

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-md items-center px-4 py-12">
      <Card className="w-full p-8 text-center">
        <p className="text-xs font-bold uppercase tracking-wider text-brand-primary">404</p>
        <h1 className="mt-2 text-2xl font-bold text-ink-primary">Page Not Found</h1>
        <p className="mt-2 text-sm text-ink-muted">
          The requested report or route could not be located.
        </p>
        <Link
          href="/dashboard"
          className="mt-6 inline-flex h-10 items-center rounded-control bg-brand-primary px-5 text-sm font-semibold text-white"
        >
          Back to Dashboard
        </Link>
      </Card>
    </div>
  );
}
