'use client';

import type React from 'react';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowLeft, ArrowRight, Check, Lock } from 'lucide-react';
import { ITEM_CATEGORIES, type ItemCategory } from '@/lib/config/constants';
import { createClientOrNull } from '@/lib/supabase/client';
import { ImageUploadField, type UploadedImageInfo } from '@/components/ImageUploadField';
import { Button, Card, cn, useToast } from '@/components/ui/primitives';

/**
 * Shared 3-step Lost / Found Item reporting wizard used by both `/report/lost` and `/report/found`.
 */
export function ReportItemForm({ mode }: { mode: 'lost' | 'found' }) {
  const isLost = mode === 'lost';
  const router = useRouter();
  const { pushToast } = useToast();

  const [step, setStep] = useState(1);
  const [authReady, setAuthReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [image, setImage] = useState<UploadedImageInfo | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ItemCategory>('Electronics');
  const [description, setDescription] = useState('');
  const [locationText, setLocationText] = useState('');
  const [keptLocation, setKeptLocation] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [eventTime, setEventTime] = useState(new Date().toISOString().slice(0, 16));
  const [privateDetails, setPrivateDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const steps = [
    { id: 1, label: 'Photo' },
    { id: 2, label: 'Details' },
    { id: 3, label: isLost ? 'Private info' : 'Handover info' },
  ];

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
    if (step === 1 && !isLost && !image) {
      setError('Please upload a clear photo of the found item.');
      return;
    }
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
        setError(`Please specify where you ${isLost ? 'lost' : 'found'} the item.`);
        return;
      }
    }
    setStep((s) => Math.min(3, s + 1));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (isLost && privateDetails.trim().length < 5) {
      setError('Please provide private ownership details (at least 5 characters).');
      return;
    }
    if (!isLost && keptLocation.trim().length < 2) {
      setError('Please specify where the item is currently kept for handover.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: mode,
          title,
          category,
          description,
          location_text: locationText,
          kept_location: isLost ? null : keptLocation,
          lat: lat ? Number(lat) : null,
          lng: lng ? Number(lng) : null,
          event_time: eventTime,
          image_url: image?.publicUrl ?? null,
          image_path: image?.path ?? null,
          private_details: isLost ? privateDetails : null,
        }),
      });
      const json = (await res.json()) as {
        error?: string;
        pipelineError?: string | null;
        item: { id: string; report_code: string };
      };
      if (!res.ok) throw new Error(json.error || 'Failed to submit report.');

      if (json.pipelineError) {
        pushToast({
          title: 'Report saved (AI pipeline notice)',
          description: json.pipelineError,
          type: 'info',
        });
      } else {
        pushToast({
          title: `${isLost ? 'Lost' : 'Found'} report ${json.item.report_code} created`,
          description: 'AI agents are analyzing and scanning open reports.',
          type: 'success',
        });
      }
      router.push(`/items/${json.item.id}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Submission error.';
      setError(msg);
      pushToast({ title: 'Submission failed', description: msg, type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
          {isLost ? 'Report Lost Item' : 'Report Found Item'}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          {isLost
            ? 'Three simple steps. Your private details are encrypted and never shown to others.'
            : 'Upload a photo and note where the item is safely kept so our AI agents can locate its owner.'}
        </p>
      </div>

      {authReady && !signedIn && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-status-warning/30 bg-status-warning/10 p-4 text-xs text-status-warning">
          <span>Please sign in to save reports and upload photos.</span>
          <Link href="/login" className="font-semibold underline">
            Sign in →
          </Link>
        </Card>
      )}

      {/* Step Progress Indicator */}
      <div className="grid grid-cols-3 gap-3">
        {steps.map((s) => {
          const done = step > s.id;
          const active = step === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => (s.id < step ? setStep(s.id) : undefined)}
              className={cn(
                'flex items-center gap-2.5 rounded-control border px-3.5 py-2.5 text-left transition',
                active
                  ? 'border-brand-primary bg-brand-primary/10 text-brand-primary'
                  : done
                    ? 'border-status-success/40 bg-status-success/10 text-status-success'
                    : 'border-line-subtle bg-surface-card text-ink-muted',
              )}
            >
              <span
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                  active
                    ? 'bg-brand-primary text-white'
                    : done
                      ? 'bg-status-success text-white'
                      : 'bg-surface-muted text-ink-muted',
                )}
              >
                {done ? <Check className="h-3.5 w-3.5" /> : s.id}
              </span>
              <span className="truncate text-xs font-semibold">{s.label}</span>
            </button>
          );
        })}
      </div>

      <Card className="p-6 sm:p-8">
        <form onSubmit={handleSubmit} className="space-y-6">
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-control border border-status-error/30 bg-status-error/10 p-3.5 text-xs text-status-error"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <ImageUploadField
                required={!isLost}
                label={isLost ? 'Item Photo (Optional, recommended)' : 'Item Photo (Required)'}
                helperText="Photos are resized to 1280px max before upload for fast Vision Agent analysis."
                onUploaded={setImage}
              />
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <label
                  htmlFor="report-title"
                  className="mb-1.5 block text-sm font-medium text-ink-primary"
                >
                  Item Title
                </label>
                <input
                  id="report-title"
                  required
                  className="saas-input"
                  placeholder={
                    isLost
                      ? 'e.g., Navy Sony WH-1000XM5 Headphones'
                      : 'e.g., Silver MacBook Charger with USB-C Cable'
                  }
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="report-cat"
                    className="mb-1.5 block text-sm font-medium text-ink-primary"
                  >
                    Category
                  </label>
                  <select
                    id="report-cat"
                    className="saas-input"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ItemCategory)}
                  >
                    {ITEM_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="report-time"
                    className="mb-1.5 block text-sm font-medium text-ink-primary"
                  >
                    {isLost ? 'Date & Time Lost' : 'Date & Time Found'}
                  </label>
                  <input
                    id="report-time"
                    type="datetime-local"
                    required
                    className="saas-input"
                    value={eventTime}
                    onChange={(e) => setEventTime(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="report-desc"
                  className="mb-1.5 block text-sm font-medium text-ink-primary"
                >
                  Public Description
                </label>
                <textarea
                  id="report-desc"
                  rows={3}
                  required
                  className="saas-input"
                  placeholder="Describe colour, brand, material, or visible condition..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              <div>
                <label
                  htmlFor="report-loc"
                  className="mb-1.5 block text-sm font-medium text-ink-primary"
                >
                  {isLost ? 'Last Seen Location' : 'Location Found'}
                </label>
                <input
                  id="report-loc"
                  required
                  className="saas-input"
                  placeholder={
                    isLost
                      ? 'e.g., Engineering Library 2nd Floor'
                      : 'e.g., Central Cafeteria Table 4'
                  }
                  value={locationText}
                  onChange={(e) => setLocationText(e.target.value)}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="report-lat"
                    className="mb-1.5 block text-xs font-medium text-ink-muted"
                  >
                    Latitude (optional)
                  </label>
                  <input
                    id="report-lat"
                    type="number"
                    step="any"
                    className="saas-input"
                    placeholder="12.9716"
                    value={lat}
                    onChange={(e) => setLat(e.target.value)}
                  />
                </div>
                <div>
                  <label
                    htmlFor="report-lng"
                    className="mb-1.5 block text-xs font-medium text-ink-muted"
                  >
                    Longitude (optional)
                  </label>
                  <input
                    id="report-lng"
                    type="number"
                    step="any"
                    className="saas-input"
                    placeholder="77.5946"
                    value={lng}
                    onChange={(e) => setLng(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {step === 3 &&
            (isLost ? (
              <div className="space-y-4">
                <div className="flex items-start gap-2.5 rounded-control border border-brand-accent/30 bg-brand-accent/5 p-3.5 text-xs text-ink-secondary">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-brand-accent" />
                  <span>
                    <strong>Strictly private:</strong> These details are stored in an isolated
                    RLS-protected table and are never shown to finders or anyone else. Our
                    Verification Agent uses them to ask private proof-of-ownership questions.
                  </span>
                </div>

                <div>
                  <label
                    htmlFor="report-priv"
                    className="mb-1.5 block text-sm font-medium text-ink-primary"
                  >
                    Private Ownership Clues
                  </label>
                  <textarea
                    id="report-priv"
                    rows={4}
                    required
                    className="saas-input"
                    placeholder="e.g., Lock screen wallpaper, scratch near hinge, engraved initials, sticker inside pocket..."
                    value={privateDetails}
                    onChange={(e) => setPrivateDetails(e.target.value)}
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="report-kept"
                    className="mb-1.5 block text-sm font-medium text-ink-primary"
                  >
                    Where is the item currently kept?
                  </label>
                  <input
                    id="report-kept"
                    required
                    className="saas-input"
                    placeholder="e.g., Security Desk, Block A Main Entrance"
                    value={keptLocation}
                    onChange={(e) => setKeptLocation(e.target.value)}
                  />
                  <p className="mt-1.5 text-xs text-ink-muted">
                    Shared only after ownership verification passes so the Recovery Agent can
                    propose safe handover options.
                  </p>
                </div>
              </div>
            ))}

          <div className="flex items-center justify-between border-t border-line-subtle pt-5">
            <Button
              type="button"
              variant="outline"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </Button>

            {step < 3 ? (
              <Button type="button" onClick={handleNext}>
                Continue
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button type="submit" loading={submitting}>
                {isLost ? 'Submit Lost Report' : 'Submit Found Report'}
              </Button>
            )}
          </div>
        </form>
      </Card>
    </div>
  );
}
