'use client';
import { useEffect } from 'react';
import Link from 'next/link';
import { AlertCircle, RotateCcw } from 'lucide-react';
import { Button, Card } from '@/components/ui/primitives';
export default function AppError({ error, reset, }) {
    useEffect(() => {
        console.error('FindIt AI error boundary:', error);
    }, [error]);
    return (<div className="mx-auto flex min-h-[60vh] max-w-lg items-center px-4 py-12">
      <Card className="w-full p-8 text-center">
        <AlertCircle className="mx-auto mb-3 h-10 w-10 text-status-error"/>
        <h2 className="text-xl font-bold text-ink-primary">Something went wrong</h2>
        <p className="mt-2 text-sm text-ink-muted">
          {error.message || 'An unexpected error occurred while rendering this page.'}
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Button onClick={reset}>
            <RotateCcw className="h-4 w-4"/>
            Try Again
          </Button>
          <Link href="/" className="inline-flex h-10 items-center rounded-control border border-line-subtle bg-surface-card px-4 text-sm font-semibold text-ink-primary">
            Go Home
          </Link>
        </div>
      </Card>
    </div>);
}
