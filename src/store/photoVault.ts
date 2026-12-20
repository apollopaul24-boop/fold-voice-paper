import { useEffect, useState } from 'react';

// Offline-first IndexedDB photo vault for N05 magazine covers & inline editorial photos.
// Images are compressed client-side (<=1600px, JPEG/WebP) and never uploaded anywhere.

const DB_NAME = 'fold_photo_vault_v1';
const STORE_NAME = 'photos';

const memoryUrlCache = new Map<string, string>();
const memoryBlobCache = new Map<string, Blob>();

function openPhotoVault(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function makePhotoId(prefix = 'img'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Compress an uploaded image File into a crisp, lightweight offline Blob (max edge 1600px).
 */
export async function compressImageFile(file: File | Blob, maxEdge = 1600, quality = 0.84): Promise<Blob> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return file;
  }

  return new Promise<Blob>((resolve) => {
    const objUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        let w = img.naturalWidth || img.width;
        let h = img.naturalHeight || img.height;
        if (w <= 0 || h <= 0) {
          URL.revokeObjectURL(objUrl);
          resolve(file);
          return;
        }
        const scale = Math.min(1, maxEdge / Math.max(w, h));
        w = Math.max(1, Math.round(w * scale));
        h = Math.max(1, Math.round(h * scale));

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objUrl);
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (compressed) => {
            URL.revokeObjectURL(objUrl);
            resolve(compressed && compressed.size > 0 ? compressed : file);
          },
          'image/jpeg',
          quality
        );
      } catch {
        URL.revokeObjectURL(objUrl);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve(file);
    };
    img.src = objUrl;
  });
}

export async function savePhotoBlob(id: string, blob: Blob): Promise<string> {
  memoryBlobCache.set(id, blob);
  const existing = memoryUrlCache.get(id);
  if (existing) {
    URL.revokeObjectURL(existing);
  }
  const url = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : '';
  if (url) memoryUrlCache.set(id, url);

  try {
    const db = await openPhotoVault();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(blob, id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Fallback gracefully to in-memory cache in restricted browsing contexts
  }

  return url;
}

export async function saveCompressedPhoto(file: File | Blob, prefix = 'img'): Promise<{ id: string; url: string }> {
  const id = makePhotoId(prefix);
  const compressed = await compressImageFile(file);
  const url = await savePhotoBlob(id, compressed);
  return { id, url };
}

export async function getPhotoBlob(id: string): Promise<Blob | null> {
  const cached = memoryBlobCache.get(id);
  if (cached) return cached;
  try {
    const db = await openPhotoVault();
    const blob = await new Promise<Blob | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve((req.result as Blob | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
    if (blob) memoryBlobCache.set(id, blob);
    return blob;
  } catch {
    return null;
  }
}

export async function getPhotoUrl(id: string): Promise<string | null> {
  const cached = memoryUrlCache.get(id);
  if (cached) return cached;
  const blob = await getPhotoBlob(id);
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  memoryUrlCache.set(id, url);
  return url;
}

export async function deletePhotoBlob(id: string): Promise<void> {
  memoryBlobCache.delete(id);
  const existing = memoryUrlCache.get(id);
  if (existing) {
    URL.revokeObjectURL(existing);
    memoryUrlCache.delete(id);
  }
  try {
    const db = await openPhotoVault();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Graceful no-op
  }
}

/**
 * Subscribe cleanly to a single stored photo's ObjectURL with memory caching.
 */
export function usePhotoUrl(photoId?: string): string | null {
  const [url, setUrl] = useState<string | null>(() => (photoId ? memoryUrlCache.get(photoId) ?? null : null));

  useEffect(() => {
    if (!photoId) {
      setUrl(null);
      return;
    }
    const cached = memoryUrlCache.get(photoId);
    if (cached) {
      setUrl(cached);
      return;
    }
    let alive = true;
    getPhotoUrl(photoId).then((resolved) => {
      if (alive) setUrl(resolved);
    });
    return () => {
      alive = false;
    };
  }, [photoId]);

  return url;
}

/**
 * Subscribe cleanly to an ordered list of photo IDs -> map of { [id]: objectUrl }.
 */
export function usePhotoUrls(photoIds?: string[]): Record<string, string> {
  const key = (photoIds ?? []).join(',');
  const [map, setMap] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const id of photoIds ?? []) {
      const u = memoryUrlCache.get(id);
      if (u) init[id] = u;
    }
    return init;
  });

  useEffect(() => {
    const ids = key ? key.split(',').filter(Boolean) : [];
    if (ids.length === 0) {
      setMap({});
      return;
    }
    let alive = true;
    Promise.all(ids.map(async (id) => [id, await getPhotoUrl(id)] as const)).then((pairs) => {
      if (!alive) return;
      const next: Record<string, string> = {};
      for (const [id, u] of pairs) {
        if (u) next[id] = u;
      }
      setMap(next);
    });
    return () => {
      alive = false;
    };
  }, [key]);

  return map;
}
