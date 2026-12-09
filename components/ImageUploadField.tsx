'use client';

import { useState } from 'react';
import Image from 'next/image';
import { Camera, Loader2, UploadCloud, X } from 'lucide-react';
import { IMAGE_CONFIG } from '@/lib/config/constants';
import { createClientOrNull } from '@/lib/supabase/client';
import { validateUploadFile } from '@/lib/sanitize';
import { cn } from '@/components/ui/primitives';

export interface UploadedImageInfo {
  publicUrl: string;
  path: string;
}

/**
 * Compresses and resizes a user image in the browser (`maxDimension = 1280px`, quality `0.8`)
 * using HTMLCanvasElement before uploading to Supabase Storage & sending to Gemini Vision.
 */
async function compressImageInBrowser(
  file: File,
): Promise<{ blob: Blob; ext: string; mime: string }> {
  if (typeof window === 'undefined' || !file.type.startsWith('image/')) {
    return { blob: file, ext: 'jpg', mime: file.type };
  }
  return new Promise((resolve) => {
    const img = new window.Image();
    const objUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      const maxDim = IMAGE_CONFIG.maxDimensionPx;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ blob: file, ext: 'jpg', mime: file.type });
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);

      // Prefer WebP for best compression, fall back cleanly to JPEG
      canvas.toBlob(
        (webpBlob) => {
          if (webpBlob && webpBlob.size < file.size) {
            resolve({ blob: webpBlob, ext: 'webp', mime: 'image/webp' });
            return;
          }
          canvas.toBlob(
            (jpegBlob) => {
              if (jpegBlob && jpegBlob.size < file.size) {
                resolve({ blob: jpegBlob, ext: 'jpg', mime: 'image/jpeg' });
                return;
              }
              const origExt = file.name.split('.').pop()?.toLowerCase() ?? 'jpg';
              resolve({ blob: file, ext: origExt, mime: file.type });
            },
            'image/jpeg',
            IMAGE_CONFIG.compressionQuality,
          );
        },
        'image/webp',
        IMAGE_CONFIG.compressionQuality,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve({ blob: file, ext: 'jpg', mime: file.type });
    };
    img.src = objUrl;
  });
}

export function ImageUploadField({
  required = false,
  label,
  helperText,
  onUploaded,
}: {
  required?: boolean;
  label: string;
  helperText?: string;
  onUploaded: (info: UploadedImageInfo | null) => void;
}) {
  const [preview, setPreview] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file?: File) => {
    if (!file) return;
    setError(null);

    const check = validateUploadFile(file);
    if (!check.valid) {
      setError(check.error ?? 'Invalid image file.');
      return;
    }

    const supabase = createClientOrNull();
    if (!supabase) {
      setError('Supabase environment variables are not configured.');
      return;
    }

    setUploading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error('Please sign in first to upload an image.');

      const compressed = await compressImageInBrowser(file);
      const path = `${user.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${compressed.ext}`;
      const { error: upErr } = await supabase.storage
        .from('item-images')
        .upload(path, compressed.blob, {
          contentType: compressed.mime,
          cacheControl: '3600',
          upsert: false,
        });
      if (upErr) throw new Error(upErr.message);

      const { data } = supabase.storage.from('item-images').getPublicUrl(path);
      setPreview(data.publicUrl);
      onUploaded({ publicUrl: data.publicUrl, path });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
      onUploaded(null);
    } finally {
      setUploading(false);
    }
  };

  const clearImage = () => {
    setPreview(null);
    setError(null);
    onUploaded(null);
  };

  return (
    <div className="space-y-2.5">
      <label className="block text-sm font-medium text-ink-primary">
        {label} {required && <span className="text-status-error">*</span>}
      </label>
      {helperText && <p className="text-xs text-ink-muted">{helperText}</p>}

      {preview ? (
        <div className="relative inline-block h-56 w-72 overflow-hidden rounded-card border border-line-subtle bg-surface-muted">
          <Image
            src={preview}
            alt="Uploaded item preview"
            fill
            sizes="288px"
            loading="lazy"
            className="object-cover"
          />
          <button
            type="button"
            onClick={clearImage}
            className="absolute right-2.5 top-2.5 rounded-full bg-ink-primary/80 p-1.5 text-white transition hover:bg-status-error"
            aria-label="Remove uploaded image"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              handleFile(e.dataTransfer.files?.[0]);
            }}
            className={cn(
              'flex cursor-pointer flex-col items-center justify-center rounded-card border-2 border-dashed px-6 py-10 text-center transition-colors',
              dragging
                ? 'border-brand-primary bg-brand-primary/5'
                : 'border-line-subtle bg-surface-canvas hover:border-brand-primary/60',
            )}
          >
            {uploading ? (
              <Loader2 className="mb-3 h-8 w-8 animate-spin text-brand-primary" />
            ) : (
              <UploadCloud className="mb-3 h-8 w-8 text-brand-primary" />
            )}
            <span className="text-sm font-semibold text-ink-primary">
              Drag &amp; drop your photo here, or click to browse
            </span>
            <span className="mt-1 text-xs text-ink-muted">
              Auto-resized to max 1280px WebP/JPEG (up to 5 MB)
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              disabled={uploading}
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-control border border-line-subtle bg-surface-card px-4 py-2 text-xs font-semibold text-ink-secondary shadow-soft hover:bg-surface-muted">
            <Camera className="h-4 w-4 text-brand-accent" />
            Take photo with camera
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              className="sr-only"
              disabled={uploading}
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
          </label>
        </div>
      )}

      {error && <p className="text-xs font-medium text-status-error">{error}</p>}
    </div>
  );
}
