'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, ArrowRight, Check, Lock } from 'lucide-react';
import { ITEM_CATEGORIES } from '@/lib/env';
import { createClientOrNull } from '@/lib/supabase/client';
import { ImageUploadField } from '@/components/ImageUploadField';
import { Button, Card, cn, useToast } from '@/components/ui/primitives';
const STEPS = [
    { id: 1, label: 'Photo' },
    { id: 2, label: 'Details' },
    { id: 3, label: 'Private info' },
];
export default function ReportLostPage() {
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
    const [lat, setLat] = useState('');
    const [lng, setLng] = useState('');
    const [eventTime, setEventTime] = useState(new Date().toISOString().slice(0, 16));
    const [privateDetails, setPrivateDetails] = useState('');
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
        if (step === 2) {
            if (title.trim().length < 2) {
                setError('Please enter an item title (at least 2 characters).');
                return;
            }
            if (description.trim().length < 8) {
                setError('Please enter a description (at least 8 characters).');
                return;
            }
            if (locationText.trim().length < 2) {
                setError('Please specify where you lost the item.');
                return;
            }
        }
        setStep((s) => Math.min(3, s + 1));
    };
    const handleSubmit = async (e) => {
        e.preventDefault();
        setError(null);
        if (privateDetails.trim().length < 5) {
            setError('Please provide private ownership details (at least 5 characters).');
            return;
        }
        setSubmitting(true);
        try {
            const res = await fetch('/api/items', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    type: 'lost',
                    title,
                    category,
                    description,
                    location_text: locationText,
                    lat: lat ? Number(lat) : null,
                    lng: lng ? Number(lng) : null,
                    event_time: eventTime,
                    image_url: image?.publicUrl ?? null,
                    image_path: image?.path ?? null,
                    private_details: privateDetails,
                }),
            });
            const json = await res.json();
            if (!res.ok)
                throw new Error(json.error || 'Failed to submit report.');
            if (json.pipelineError) {
                pushToast({
                    title: 'Report saved (AI pipeline notice)',
                    description: json.pipelineError,
                    type: 'info',
                });
            }
            else {
                pushToast({
                    title: `Lost report ${json.item.report_code} created`,
                    description: 'AI agents are analyzing and scanning for matches.',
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
          Report Lost Item
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Follow the three steps below to file a lost item report.
        </p>
      </div>

      {/* 3-Step Progress Indicator */}
      <nav aria-label="Progress" className="grid grid-cols-3 gap-2 sm:gap-3">
        {STEPS.map((s) => {
            const done = s.id < step;
            const active = s.id === step;
            return (<button key={s.id} type="button" onClick={() => s.id <= step && setStep(s.id)} className={cn('flex min-w-0 items-center gap-2 rounded-control border p-2.5 text-left transition sm:gap-2.5 sm:p-3', active
                    ? 'border-brand-primary bg-surface-card shadow-soft'
                    : done
                        ? 'border-status-success/40 bg-surface-card'
                        : 'border-line-subtle bg-surface-muted/60 opacity-75')}>
              <span className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold', active
                    ? 'bg-brand-primary text-white'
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
          {step === 1 && (<div className="space-y-4">
              <ImageUploadField label="Upload a photo (optional but encouraged)" helperText="Photos improve matching accuracy. You can skip this step if you do not have a photo." onUploaded={setImage}/>
            </div>)}

          {step === 2 && (<div className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="lost-title" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    Item title *
                  </label>
                  <input id="lost-title" required className="saas-input" placeholder="e.g., Sony WH-1000XM5 Headphones" value={title} onChange={(e) => setTitle(e.target.value)}/>
                </div>
                <div>
                  <label htmlFor="lost-cat" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    Category *
                  </label>
                  <select id="lost-cat" className="saas-input" value={category} onChange={(e) => setCategory(e.target.value)}>
                    {ITEM_CATEGORIES.map((c) => (<option key={c} value={c}>
                        {c}
                      </option>))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="lost-desc" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                  Public description *
                </label>
                <textarea id="lost-desc" required rows={3} className="saas-input" placeholder="Color, brand, carrying case, or external marks..." value={description} onChange={(e) => setDescription(e.target.value)}/>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="lost-loc" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    Location lost *
                  </label>
                  <input id="lost-loc" required className="saas-input" placeholder="e.g., Central Library, 3rd Floor" value={locationText} onChange={(e) => setLocationText(e.target.value)}/>
                </div>
                <div>
                  <label htmlFor="lost-time" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    Date &amp; time lost *
                  </label>
                  <input id="lost-time" type="datetime-local" required className="saas-input" value={eventTime} onChange={(e) => setEventTime(e.target.value)}/>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="lost-lat" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    Pin latitude (optional)
                  </label>
                  <input id="lost-lat" type="number" step="any" className="saas-input" placeholder="37.4275" value={lat} onChange={(e) => setLat(e.target.value)}/>
                </div>
                <div>
                  <label htmlFor="lost-lng" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                    Pin longitude (optional)
                  </label>
                  <input id="lost-lng" type="number" step="any" className="saas-input" placeholder="-122.1697" value={lng} onChange={(e) => setLng(e.target.value)}/>
                </div>
              </div>
            </div>)}

          {step === 3 && (<div className="space-y-4">
              <div className="rounded-card border border-brand-primary/25 bg-brand-primary/5 p-4">
                <div className="flex items-start gap-2.5">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary"/>
                  <div className="text-xs leading-relaxed text-ink-secondary">
                    <p className="font-semibold text-ink-primary">
                      Private section — never shown to others
                    </p>
                    <p className="mt-1">
                      These details are protected by PostgreSQL Row Level Security and are never
                      displayed to finders or other users. Only our server-side Verification Agent
                      uses them to generate ownership questions.
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="lost-private" className="mb-1.5 block text-xs font-medium text-ink-secondary">
                  Secret details only you would know *
                </label>
                <textarea id="lost-private" required rows={4} className="saas-input" placeholder="e.g., Lock screen wallpaper, items inside wallet, hidden scratch, engraving, or serial suffix..." value={privateDetails} onChange={(e) => setPrivateDetails(e.target.value)}/>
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
              </Button>) : (<Button type="submit" loading={submitting}>
                Submit Lost Report
              </Button>)}
          </div>
        </form>
      </Card>
    </div>);
}
