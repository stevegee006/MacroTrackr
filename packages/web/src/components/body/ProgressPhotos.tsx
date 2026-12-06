'use client';

import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { todayString } from '@/lib/utils';
import { dateOnlyLabel } from '@/lib/dates';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { Trash2, X } from 'lucide-react';
import { compressImage } from '@/lib/image-utils';
import { getApiUrl, getAccessToken } from '@/lib/api-client';
import type { ProgressPhotoMeta } from '@macrotracker/shared';

// ─── Photos Tab ───────────────────────────────────────────────

function PhotoCard({ photo, onDelete, onView }: { photo: ProgressPhotoMeta; onDelete: (id: string) => void; onView: (url: string, photo: ProgressPhotoMeta) => void }) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadImage() {
      try {
        const res = await fetch(getApiUrl() + '/progress-photos/' + photo.id + '/image', {
          headers: { Authorization: 'Bearer ' + getAccessToken() },
        });
        if (!res.ok) throw new Error('Failed to load image');
        const blob = await res.blob();
        if (!cancelled) {
          setImageUrl(URL.createObjectURL(blob));
        }
      } catch {
        // silently fail
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadImage();
    return () => {
      cancelled = true;
    };
  }, [photo.id]);

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  return (
    <div className="rounded-lg border border-gray-200 dark:border-gray-700 overflow-hidden">
      <button
        type="button"
        onClick={() => imageUrl && onView(imageUrl, photo)}
        className="aspect-square w-full bg-gray-100 dark:bg-gray-800 flex items-center justify-center cursor-pointer"
        disabled={!imageUrl}
      >
        {loading ? (
          <Spinner />
        ) : imageUrl ? (
          <img src={imageUrl} alt="Progress" className="w-full h-full object-cover" />
        ) : (
          <p className="text-xs text-gray-600 dark:text-gray-300">Failed to load</p>
        )}
      </button>
      <div className="p-2">
        <p className="text-xs font-medium">{dateOnlyLabel(photo.takenAt)}</p>
        {photo.notes && (
          <p className="text-xs text-gray-600 dark:text-gray-300 truncate">{photo.notes}</p>
        )}
        {confirmDelete ? (
          <div className="flex gap-1 mt-1">
            <button
              onClick={() => onDelete(photo.id)}
              className="text-xs text-red-600 hover:underline"
            >
              Confirm
            </button>
            <button
              onClick={() => setConfirmDelete(false)}
              className="text-xs text-gray-500 hover:underline"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            onClick={() => setConfirmDelete(true)}
            className="flex h-11 w-11 items-center justify-center text-gray-600 hover:text-red-500 dark:text-gray-300 transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

export function PhotosTab() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [takenAt, setTakenAt] = useState(todayString());
  const [photoNotes, setPhotoNotes] = useState('');
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [lightbox, setLightbox] = useState<{ url: string; photo: ProgressPhotoMeta } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['progress-photos', page],
    queryFn: () =>
      apiFetch<{ data: ProgressPhotoMeta[]; meta: { page: number; totalPages: number } }>(
        `/progress-photos?page=${page}&limit=12`,
      ),
  });

  const uploadMutation = useMutation({
    mutationFn: (body: { takenAt: string; notes?: string; image: string }) =>
      apiFetch('/progress-photos', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['progress-photos'] });
      setImageBase64(null);
      setPhotoNotes('');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/progress-photos/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['progress-photos'] }),
  });

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    try {
      const base64 = await compressImage(file);
      setImageBase64(base64);
    } catch {
      // ignore
    } finally {
      setCompressing(false);
    }
  }

  function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!imageBase64) return;
    const body: { takenAt: string; notes?: string; image: string } = {
      takenAt,
      image: imageBase64,
    };
    if (photoNotes.trim()) body.notes = photoNotes.trim();
    uploadMutation.mutate(body);
  }

  const photos = data?.data ?? [];
  const totalPages = data?.meta?.totalPages ?? 1;

  if (isLoading) {
    return <div className="flex justify-center py-12"><Spinner /></div>;
  }

  return (
    <div className="space-y-6">
      {/* Upload form */}
      <Card>
        <form onSubmit={handleUpload} className="space-y-4">
          <h3 className="font-semibold">Upload Progress Photo</h3>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Photo</label>
            <input
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="block w-full text-sm text-gray-600 dark:text-gray-300 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-medium file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100 dark:file:bg-emerald-950 dark:file:text-emerald-300"
            />
            {compressing && <p className="text-xs text-gray-600 dark:text-gray-300 mt-1">Compressing image...</p>}
            {imageBase64 && !compressing && (
              <img src={imageBase64} alt="Preview" className="mt-2 h-32 rounded-lg object-cover" />
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">Date</label>
            <input
              type="date"
              value={takenAt}
              max={todayString()}
              onChange={(e) => setTakenAt(e.target.value)}
              className="block w-full rounded-lg border border-gray-300 px-3 py-2 text-sm shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:bg-gray-800 dark:border-gray-600 dark:text-gray-100 appearance-none [-webkit-appearance:none] [&::-webkit-date-and-time-value]:text-left"
            />
          </div>
          <Input
            label="Notes (optional)"
            value={photoNotes}
            onChange={(e) => setPhotoNotes(e.target.value)}
            placeholder="e.g. Front pose, morning"
          />
          <Button
            type="submit"
            isLoading={uploadMutation.isPending}
            disabled={!imageBase64 || compressing}
            className="w-full"
          >
            Upload Photo
          </Button>
          {uploadMutation.isSuccess && (
            <p className="text-sm text-emerald-600 text-center">Photo uploaded!</p>
          )}
          {uploadMutation.isError && (
            <p className="text-sm text-red-600 text-center">
              {(uploadMutation.error as any)?.message || 'Failed to upload photo'}
            </p>
          )}
        </form>
      </Card>

      {/* Gallery */}
      {photos.length > 0 ? (
        <div>
          <div className="grid grid-cols-2 gap-3">
            {photos.map((photo) => (
              <PhotoCard
                key={photo.id}
                photo={photo}
                onDelete={(id) => deleteMutation.mutate(id)}
                onView={(url, p) => setLightbox({ url, photo: p })}
              />
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-2 mt-4">
              <Button
                variant="outline"
                className="min-h-[44px]"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                Prev
              </Button>
              <span className="text-sm text-gray-600 dark:text-gray-300">
                {page} / {totalPages}
              </span>
              <Button
                variant="outline"
                className="min-h-[44px]"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      ) : (
        <Card>
          <p className="text-sm text-gray-600 dark:text-gray-300 text-center py-4">
            No progress photos yet. Upload your first one above!
          </p>
        </Card>
      )}

      {/* Lightbox modal */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightbox(null)}
        >
          <button
            onClick={() => setLightbox(null)}
            className="absolute top-4 right-4 text-white/80 hover:text-white z-10"
          >
            <X className="h-6 w-6" />
          </button>
          <div
            className="relative max-w-3xl max-h-[90vh] w-full flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightbox.url}
              alt="Progress photo"
              className="max-h-[80vh] w-auto rounded-lg object-contain"
            />
            <div className="mt-3 text-center text-sm text-white/80">
              <p className="font-medium">{dateOnlyLabel(lightbox.photo.takenAt)}</p>
              {lightbox.photo.notes && <p className="text-white/60">{lightbox.photo.notes}</p>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

