'use client';

import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useParams } from 'next/navigation';
import {
  Camera,
  CheckCircle2,
  Copy,
  MapPin,
  MessageSquare,
  QrCode,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { createClientOrNull } from '@/lib/supabase/client';
import { Badge, Button, Card, Skeleton, useToast } from '@/components/ui/primitives';

const QrCodeBox = dynamic(() => import('@/components/QrCodeBox').then((mod) => mod.QrCodeBox), {
  ssr: false,
  loading: () => <Skeleton className="h-44 w-44" />,
});

interface ContactProfile {
  full_name: string | null;
  email: string;
}

interface HandoverPayload {
  roleSide: 'lost' | 'found';
  qrCode: string | null;
  qrRedeemed: boolean;
  contacts: {
    owner: ContactProfile | null;
    finder: ContactProfile | null;
  };
  match: {
    id: string;
    status: string;
    lost_item: { title: string; report_code: string };
    found_item: { title: string; report_code: string; kept_location: string | null };
  };
  handover: {
    id: string;
    method: 'pickup' | 'chat';
    location: string;
    scheduled_at: string | null;
    suggested_slots: string[];
    chat_messages: Array<{ id: string; senderRole: string; text: string; sentAt: string }>;
    lost_side_confirmed: boolean;
    found_side_confirmed: boolean;
    status: string;
  } | null;
}

interface BarcodeDetectorCtor {
  new (options: { formats: string[] }): {
    detect(image: HTMLVideoElement): Promise<Array<{ rawValue?: string }>>;
  };
}

export default function HandoverPage() {
  const params = useParams<{ matchId: string }>();
  const { pushToast } = useToast();

  const [data, setData] = useState<HandoverPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [method, setMethod] = useState<'pickup' | 'chat'>('pickup');
  const [location, setLocation] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [chatText, setChatText] = useState('');
  const [qrInput, setQrInput] = useState('');
  const [scanningCamera, setScanningCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    const qrParam = new URLSearchParams(window.location.search).get('qr');
    if (qrParam) setQrInput(qrParam);
  }, []);

  const load = useCallback(() => {
    if (!params.matchId) return;
    fetch(`/api/handovers/${params.matchId}`)
      .then(async (r) => {
        if (r.status === 401) throw new Error('UNAUTH');
        const json = (await r.json()) as HandoverPayload & { error?: string };
        if (!r.ok) throw new Error(json.error || 'Failed to load handover');
        return json;
      })
      .then((payload) => {
        setData(payload);
        if (payload.handover) {
          setMethod(payload.handover.method);
          setLocation(payload.handover.location);
          if (payload.handover.scheduled_at) {
            setScheduledAt(payload.handover.scheduled_at.slice(0, 16));
          }
        }
      })
      .catch((err) => {
        if (err instanceof Error && err.message === 'UNAUTH') {
          window.location.href = '/login';
          return;
        }
        setError(err instanceof Error ? err.message : 'Unable to load handover.');
      })
      .finally(() => setLoading(false));
  }, [params.matchId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!params.matchId) return;
    const supabase = createClientOrNull();
    if (!supabase) return;

    const channel = supabase
      .channel(`handover-${params.matchId}-${crypto.randomUUID()}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'handovers',
          filter: `match_id=eq.${params.matchId}`,
        },
        () => load(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [params.matchId, load]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanningCamera(false);
  };

  const redeemQrCode = async (codeValue: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/handovers/${params.matchId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'redeem_qr', qrCode: codeValue }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'QR verification failed');
      pushToast({
        title: 'One-time QR verified!',
        description: 'Item handover confirmed and marked as Returned.',
        type: 'success',
      });
      stopCamera();
      load();
    } catch (err) {
      pushToast({
        title: 'QR scan rejected',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleStartCameraScan = async () => {
    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor })
      .BarcodeDetector;
    if (typeof window === 'undefined' || !Detector || !navigator.mediaDevices) {
      pushToast({
        title: 'Camera QR scanner unavailable in this browser',
        description: 'Enter or paste the FINDIT-QR code from the owner directly below.',
        type: 'error',
      });
      return;
    }
    try {
      setScanningCamera(true);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      const detector = new Detector({ formats: ['qr_code'] });
      const scanLoop = async () => {
        if (!streamRef.current || !videoRef.current) return;
        try {
          const codes = await detector.detect(videoRef.current);
          if (codes.length > 0 && codes[0].rawValue) {
            const foundVal = codes[0].rawValue;
            setQrInput(foundVal);
            await redeemQrCode(foundVal);
            return;
          }
        } catch {
          // Ignore single frame detection miss
        }
        if (streamRef.current) requestAnimationFrame(scanLoop);
      };
      requestAnimationFrame(scanLoop);
    } catch {
      stopCamera();
      pushToast({
        title: 'Unable to access camera',
        description: 'Please allow camera permission or enter the one-time code manually.',
        type: 'error',
      });
    }
  };

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(`/api/handovers/${params.matchId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'schedule',
          method,
          location,
          scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
        }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Failed to schedule handover');
      pushToast({ title: 'Handover schedule updated', type: 'success' });
      load();
    } catch (err) {
      pushToast({
        title: 'Schedule update failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatText.trim()) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/handovers/${params.matchId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'chat', message: chatText }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Failed to send message');
      setChatText('');
      load();
    } catch (err) {
      pushToast({
        title: 'Message failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/handovers/${params.matchId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'confirm' }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error || 'Confirmation failed');
      pushToast({ title: 'Return confirmed from your side', type: 'success' });
      load();
    } catch (err) {
      pushToast({
        title: 'Confirmation failed',
        description: err instanceof Error ? err.message : 'Error',
        type: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
        <Skeleton className="h-80 w-full" />
      </div>
    );
  }

  if (error || !data || !data.handover) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12">
        <Card className="p-6 text-center text-sm text-status-error">
          {error ?? 'Handover record not available.'}
        </Card>
      </div>
    );
  }

  const { handover, contacts, match, roleSide, qrCode, qrRedeemed } = data;
  const userConfirmed =
    roleSide === 'lost' ? handover.lost_side_confirmed : handover.found_side_confirmed;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle pb-4">
          <div>
            <Badge variant={handover.status === 'returned' ? 'success' : 'accent'}>
              Status: {handover.status}
            </Badge>
            <h1 className="mt-2 text-2xl font-bold text-ink-primary">
              Handover Coordination · {match.lost_item.title}
            </h1>
          </div>

          <Button
            variant={userConfirmed ? 'outline' : 'primary'}
            disabled={userConfirmed || busy}
            onClick={handleConfirm}
          >
            <CheckCircle2 className="h-4 w-4" />
            {userConfirmed ? 'You Confirmed Return' : 'Confirm Item Returned'}
          </Button>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="rounded-control border border-status-success/25 bg-status-success/5 p-4 text-xs">
            <p className="flex items-center gap-1.5 font-semibold text-status-success">
              <ShieldCheck className="h-4 w-4" />
              Verified Contact Details
            </p>
            <p className="mt-1.5 text-ink-primary">
              Owner: {contacts.owner?.full_name} ({contacts.owner?.email})
            </p>
            <p className="mt-0.5 text-ink-primary">
              Finder: {contacts.finder?.full_name} ({contacts.finder?.email})
            </p>
          </div>

          <div className="rounded-control border border-line-subtle bg-surface-canvas p-4 text-xs">
            <p className="font-semibold text-ink-primary">Dual-Side Confirmation</p>
            <p className="mt-1.5 text-ink-muted">
              Owner confirmed: {handover.lost_side_confirmed ? 'Yes' : 'Pending'}
            </p>
            <p className="mt-0.5 text-ink-muted">
              Finder confirmed: {handover.found_side_confirmed ? 'Yes' : 'Pending'}
            </p>
          </div>
        </div>
      </Card>

      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-ink-primary">
            <QrCode className="h-5 w-5 text-brand-primary" />
            One-Time QR Return Confirmation
          </h2>
          <Badge variant={qrRedeemed ? 'success' : 'primary'}>
            {qrRedeemed ? 'Redeemed · Returned' : 'Single-Use Code'}
          </Badge>
        </div>

        {qrRedeemed ? (
          <div className="mt-4 flex items-center gap-2.5 rounded-control border border-status-success/30 bg-status-success/10 p-4 text-sm text-status-success">
            <CheckCircle2 className="h-5 w-5 shrink-0" />
            <span>
              One-time QR handover code verified. Item return is permanently recorded and this code
              can no longer be reused.
            </span>
          </div>
        ) : roleSide === 'lost' && qrCode ? (
          <div className="mt-4 flex flex-col items-center gap-6 sm:flex-row sm:items-start">
            <QrCodeBox value={qrCode} />
            <div className="space-y-3 text-sm">
              <p className="text-ink-secondary">
                Show this one-time QR code to the item holder when you pick up your item. Once they
                scan or enter it, the return is confirmed and the code expires immediately.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code className="rounded-control border border-line-subtle bg-surface-canvas px-3 py-1.5 font-mono text-xs font-semibold text-brand-primary">
                  {qrCode}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(qrCode);
                    pushToast({ title: 'QR code copied', type: 'success' });
                  }}
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy Code
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-ink-secondary">
              As the item holder, scan the owner&apos;s one-time QR code at meetup (or enter the{' '}
              <code>FINDIT-QR-...</code> code shown on their screen) to complete the return.
            </p>

            {scanningCamera && (
              <div className="space-y-2">
                <video
                  ref={videoRef}
                  className="h-56 w-full max-w-sm rounded-control border border-line-subtle bg-black object-cover"
                  muted
                  playsInline
                />
                <Button type="button" variant="outline" size="sm" onClick={stopCamera}>
                  Stop Camera
                </Button>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                redeemQrCode(qrInput);
              }}
              className="flex flex-wrap items-center gap-2.5"
            >
              <input
                aria-label="One-time QR handover code"
                className="saas-input max-w-xs font-mono text-xs uppercase"
                placeholder="FINDIT-QR-XXXXXXXXXXXX"
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                required
              />
              <Button type="submit" loading={busy}>
                <CheckCircle2 className="h-4 w-4" />
                Verify QR &amp; Complete Return
              </Button>
              {!scanningCamera && (
                <Button type="button" variant="outline" onClick={handleStartCameraScan}>
                  <Camera className="h-4 w-4" />
                  Scan with Camera
                </Button>
              )}
            </form>
          </div>
        )}
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="p-6">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-ink-primary">
            <MapPin className="h-4 w-4 text-brand-primary" />
            Handover Arrangement
          </h2>
          <form onSubmit={handleSchedule} className="mt-4 space-y-4">
            <div>
              <label
                htmlFor="ho-method"
                className="mb-1.5 block text-xs font-medium text-ink-secondary"
              >
                Method
              </label>
              <select
                id="ho-method"
                className="saas-input"
                value={method}
                onChange={(e) => setMethod(e.target.value as 'pickup' | 'chat')}
              >
                <option value="pickup">Pickup at stated safe location</option>
                <option value="chat">Coordinate via in-app chat</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="ho-loc"
                className="mb-1.5 block text-xs font-medium text-ink-secondary"
              >
                Location
              </label>
              <input
                id="ho-loc"
                className="saas-input"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
              />
            </div>
            <div>
              <label
                htmlFor="ho-time"
                className="mb-1.5 block text-xs font-medium text-ink-secondary"
              >
                Time slot
              </label>
              <input
                id="ho-time"
                type="datetime-local"
                className="saas-input"
                value={scheduledAt}
                onChange={(e) => setScheduledAt(e.target.value)}
              />
              {handover.suggested_slots?.length > 0 && (
                <p className="mt-1.5 text-xs text-ink-muted">
                  Suggested: {handover.suggested_slots.join(' · ')}
                </p>
              )}
            </div>
            <Button type="submit" loading={busy}>
              Save Schedule
            </Button>
          </form>
        </Card>

        <Card className="flex flex-col justify-between p-6">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-semibold text-ink-primary">
              <MessageSquare className="h-4 w-4 text-brand-accent" />
              Secure In-App Chat
            </h2>
            <div className="mt-4 max-h-60 space-y-2 overflow-y-auto rounded-control border border-line-subtle bg-surface-canvas p-3">
              {handover.chat_messages.length === 0 ? (
                <p className="text-xs text-ink-muted">No messages yet.</p>
              ) : (
                handover.chat_messages.map((m) => (
                  <div key={m.id} className="rounded-control bg-brand-primary/10 p-2.5 text-xs">
                    <span className="font-semibold uppercase text-brand-primary">
                      {m.senderRole}:{' '}
                    </span>
                    <span className="text-ink-primary">{m.text}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <form onSubmit={handleSendChat} className="mt-4 flex gap-2">
            <input
              aria-label="Chat message"
              className="saas-input"
              placeholder="Coordinate pickup details..."
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
            />
            <Button type="submit" loading={busy} aria-label="Send message">
              <Send className="h-4 w-4" />
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
