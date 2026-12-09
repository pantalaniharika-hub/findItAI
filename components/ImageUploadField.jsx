'use client';
import { useState } from 'react';
import { Camera, Loader2, UploadCloud, X } from 'lucide-react';
import { createClientOrNull } from '@/lib/supabase/client';
import { validateUploadFile } from '@/lib/sanitize';
import { cn } from '@/components/ui/primitives';

export function ImageUploadField({ required = false, label, helperText, onUploaded, }) {
    const [preview, setPreview] = useState(null);
    const [dragging, setDragging] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState(null);
    const handleFile = async (file) => {
        if (!file)
            return;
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
            const { data: { user }, } = await supabase.auth.getUser();
            if (!user)
                throw new Error('Please sign in first to upload an image.');
            const ext = file.name.split('.').pop()?.toLowerCase() ?? 'jpg';
            const path = `${user.id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
            const { error: upErr } = await supabase.storage
                .from('item-images')
                .upload(path, file, { cacheControl: '3600', upsert: false });
            if (upErr)
                throw new Error(upErr.message);
            const { data } = supabase.storage.from('item-images').getPublicUrl(path);
            setPreview(URL.createObjectURL(file));
            onUploaded({ publicUrl: data.publicUrl, path });
        }
        catch (err) {
            setError(err instanceof Error ? err.message : 'Image upload failed.');
            onUploaded(null);
        }
        finally {
            setUploading(false);
        }
    };
    const clearImage = () => {
        setPreview(null);
        setError(null);
        onUploaded(null);
    };
    return (<div className="space-y-2.5">
      <label className="block text-sm font-medium text-ink-primary">
        {label} {required && <span className="text-status-error">*</span>}
      </label>
      {helperText && <p className="text-xs text-ink-muted">{helperText}</p>}

      {preview ? (<div className="relative inline-block overflow-hidden rounded-card border border-line-subtle bg-surface-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt="Uploaded item preview" className="max-h-64 w-auto object-cover"/>
          <button type="button" onClick={clearImage} className="absolute right-2.5 top-2.5 rounded-full bg-ink-primary/80 p-1.5 text-white transition hover:bg-status-error" aria-label="Remove uploaded image">
            <X className="h-4 w-4"/>
          </button>
        </div>) : (<div className="space-y-3">
          <label onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
            }} onDragLeave={() => setDragging(false)} onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                handleFile(e.dataTransfer.files?.[0]);
            }} className={cn('flex cursor-pointer flex-col items-center justify-center rounded-card border-2 border-dashed px-6 py-10 text-center transition-colors', dragging
                ? 'border-brand-primary bg-brand-primary/5'
                : 'border-line-subtle bg-surface-canvas hover:border-brand-primary/60')}>
            {uploading ? (<Loader2 className="mb-3 h-8 w-8 animate-spin text-brand-primary"/>) : (<UploadCloud className="mb-3 h-8 w-8 text-brand-primary"/>)}
            <span className="text-sm font-semibold text-ink-primary">
              Drag &amp; drop your photo here, or click to browse
            </span>
            <span className="mt-1 text-xs text-ink-muted">
              JPEG, PNG, or WebP up to 5 MB
            </span>
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={uploading} onChange={(e) => handleFile(e.target.files?.[0])}/>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-control border border-line-subtle bg-surface-card px-4 py-2 text-xs font-semibold text-ink-secondary shadow-soft hover:bg-surface-muted">
            <Camera className="h-4 w-4 text-brand-accent"/>
            Take photo with camera
            <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" disabled={uploading} onChange={(e) => handleFile(e.target.files?.[0])}/>
          </label>
        </div>)}

      {error && <p className="text-xs font-medium text-status-error">{error}</p>}
    </div>);
}
