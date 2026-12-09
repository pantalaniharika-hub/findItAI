import Link from 'next/link';
import { Search } from 'lucide-react';

export function BrandLogo({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2.5 focus-visible:outline-none">
      <div className="flex h-9 w-9 items-center justify-center rounded-control bg-brand-primary text-white shadow-soft">
        <Search className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" />
      </div>
      <div className="flex flex-col leading-none">
        <span className="text-base font-bold tracking-tight text-ink-primary">
          FindIt <span className="text-brand-primary">AI</span>
        </span>
        <span className="text-[10px] font-medium text-ink-muted">Lost &amp; Found Detective</span>
      </div>
    </Link>
  );
}
