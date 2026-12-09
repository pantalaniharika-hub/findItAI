'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, ArrowRight, Check } from 'lucide-react';
import { ITEM_CATEGORIES } from '@/lib/env';
import { createClientOrNull } from '@/lib/supabase/client';
import { ImageUploadField } from '@/components/ImageUploadField';
import { Button, Card, cn, useToast } from '@/components/ui/primitives';
const STEPS = [
    { id: 1, label: 'Photo' },
    { id: 2, label: 'Details' },
    { id: 3, label: 'Where kept' },
];
export default function ReportFoundPage() {
    const router = useRouter();
    const { pushToast } = useToast();
    const [step, setStep] = useState(1);
    const [authReady, setAuthReady] = useState(false);
    const [signedIn, setSignedIn] = useState(false);
    const [image, setImage] = useState(null);
    const [title, setTitle] = useState('');
    const [category, setCategory] = useState('Electronics');
    const [description, setDescription] = useState('');
    const [locationText, setLocationText] = useState('');
    const [keptLocation, setKeptLocation] = useState('');
    const [eventTime, setEventTime] = useState(new Date().toISOString().slice(0, 16));
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState(null);
    useEffect(() => {
        const supabase = createClientOrNull();
        if (!supabase) {
            setError('Supabase environment variables are not configured.');
            setAuthReady(true);
            return;
        }
        supabase.auth.getUser().then(({ data }) => {
            setSignedIn(Boolean(data.user));
            setAuthReady(true);
        });
    }, []);
    const handleNext = () => {
        setError(null);
        if (step === 1 && !image) {
            setError('A photo upload is required for Found Item reports.');
            return;
        }
        if (step === 2) {
            if (title.trim().length < 2) {
                setError('Please enter an item title.');
                return;
            }
            if (description.trim().length < 8) {
                setError('Please provide a description (at least 8 characters).');
                return;
            }
        }
        setStep((s) => Math.min(3, s + 1));
    };
    const handleSubmit = async (e) => {
        e.preventDefault();
        setError(null);
        if (!image) {
            setError('A photo upload is required for Found Item reports.');
            return;
        }
        if (locationText.trim().length < 2 || keptLocation.trim().length < 2) {
            setError('Please enter both where it was found and where it is currently kept.');
            return;
        }
        setSubmitting(true);
        try {
            const res = await fetch('/api/items', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    type: 'found',
                    title,
                    category,
                    description,
                    location_text: locationText,
                    kept_location: keptLocation,
                    event_time: eventTime,
                    image_url: image.publicUrl,
                    image_path: image.path,
                }),
            });
            const json = await res.json();
            if (!res.ok)
                throw new Error(json.error || 'Failed to submit found report.');
            if (json.pipelineError) {
                pushToast({
                    title: 'Found report saved (AI pipeline notice)',
                    description: json.pipelineError,
                    type: 'info',
                });
            }
            else {
                pushToast({
                    title: `Found report ${json.item.report_code} logged`,
                    description: 'AI agents are analyzing and matching your report.',
                    type: 'success',
                });
            }
            router.push(`/items/${json.item.id}`);
        }
        catch (err) {
            const msg = err instanceof Error ? err.message : 'Submission error.';
            setError(msg);
            pushToast({ title: 'Submission failed', description: msg, type: 'error' });
        }
        finally {
            setSubmitting(false);
        }
    };
    return (<div className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
          Report Found Item
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Upload a clear photo and share where the item is safely stored.
        </p>
      </div>

      {/* 3-Step Progress Indicator */}
      <nav aria-label="Progress" className="grid grid-cols-3 gap-2 sm:gap-3">
        {STEPS.map((s) => {
            const done = s.id < step;
            const active = s.id === step;
            return (<button key={s.id} type="button" onClick={() => s.id <= step && setStep(s.id)} className={cn('flex min-w-0 items-center gap-2 rounded-control border p-2.5 text-left transition sm:gap-2.5 sm:p-3', active
                    ? 'border-brand-accent bg-surface-card shadow-soft'
                    : done
                        ? 'border-status-success/40 bg-surface-card'
                        : 'border-line-subtle bg-surface-muted/60 opacity-75')}>
              <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold', active
                    ? 'bg-brand-accent text-white'
                    : done
                        ? 'bg-status-success text-white'
                        : 'bg-surface-muted text-ink-muted')}>
                {done ? <Check className="h-3.5 w-3.5"/> : s.id}
              </span>
              <span className="truncate text-xs font-semibold text-ink-primary">{s.label}</span>
            </button>);
        })}
      </nav>

      {authReady && !signedIn && (<Card className="flex flex-wrap items-center justify-between gap-3 border-status-warning/30 bg-status-warning/10 p-4 text-xs text-status-warning">
          <span className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0"/>
            Please sign in before uploading photos or submitting a report.
          </span>
          <Link href="/login" className="font-semibold underline">
            Sign In →
          </Link>
        </Card>)}

      {error && (<Card className="flex items-start gap-2.5 border-status-error/30 bg-status-error/10 p-4 text-sm text-status-error">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0"/>
          <span>{error}</span>
        </Card>)}

      <Card className="p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-6">
          {step === 1 && (<ImageUploadField required label="Photo of found item" helperText="Required for Vision Agent inspection. Avoid showing sensitive card numbers or private contents." onUploaded={setImage}/>)}

          {step === 2 && (<div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="found-title" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    Item title *
                  </label>
                  <input id="found-title" required className="saas-input" placeholder="e.g., Navy Sony Headphones in Zip Case" value={title} onChange={(e) => setTitle(e.target.value)}/>
                </div>
                <div>
                  <label htmlFor="found-cat" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    Category *
                  </label>
                  <select id="found-cat" className="saas-input" value={category} onChange={(e) => setCategory(e.target.value)}>
                    {ITEM_CATEGORIES.map((c) => (<option key={c} value={c}>
                        {c}
                      </option>))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="found-desc" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                  Outer description *
                </label>
                <textarea id="found-desc" required rows={4} className="saas-input" placeholder="Describe visible colour, material, brand, or outer condition..." value={description} onChange={(e) => setDescription(e.target.value)}/>
              </div>
            </div>)}

          {step === 3 && (<div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="found-loc" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    Where found *
                  </label>
                  <input id="found-loc" required className="saas-input" placeholder="e.g., Engineering Atrium Cafe" value={locationText} onChange={(e) => setLocationText(e.target.value)}/>
                </div>
                <div>
                  <label htmlFor="found-time" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    When found *
                  </label>
                  <input id="found-time" type="datetime-local" required className="saas-input" value={eventTime} onChange={(e) => setEventTime(e.target.value)}/>
                </div>
              </div>

              <div>
                <label htmlFor="found-kept" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                  Where the item is currently kept *
                </label>
                <input id="found-kept" required className="saas-input" placeholder="e.g., Security desk, Block A" value={keptLocation} onChange={(e) => setKeptLocation(e.target.value)}/>
              </div>
            </div>)}

          <div className="flex items-center justify-between border-t border-line-subtle pt-5">
            <Button type="button" variant="outline" disabled={step === 1} onClick={() => setStep((s) => Math.max(1, s - 1))}>
              <ArrowLeft className="h-4 w-4"/>
              Back
            </Button>

            {step < 3 ? (<Button type="button" onClick={handleNext}>
                Continue
                <ArrowRight className="h-4 w-4"/>
              </Button>) : (<Button type="submit" variant="secondary" loading={submitting}>
                Submit Found Report
              </Button>)}
          </div>
        </form>
      </Card>
    </div>);
}
