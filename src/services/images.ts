import { fingerprintFromRgba, type ImageFingerprint } from '../domain/index.ts';
import { TIMEOUT_MS } from './fetcher.ts';

const SIZE = 64;
const cache = new Map<string, Promise<ImageFingerprint | null>>();

/**
 * Fingerprint (difference hash + dominant color) of an image URL. The image is drawn, aspect kept, on
 * a white 64×64 canvas; the core trims the background before hashing. Results are cached per URL.
 */
export function imageFingerprint(url: string): Promise<ImageFingerprint | null> {
  let pending = cache.get(url);
  if (!pending) {
    pending = compute(url).catch(() => null);
    cache.set(url, pending);
  }
  return pending;
}

async function compute(url: string): Promise<ImageFingerprint | null> {
  const res = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) return null;
  const bitmap = await createImageBitmap(await res.blob());
  const scale = Math.min(SIZE / bitmap.width, SIZE / bitmap.height);
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.drawImage(bitmap, Math.floor((SIZE - w) / 2), Math.floor((SIZE - h) / 2), w, h);
  bitmap.close();
  return fingerprintFromRgba(ctx.getImageData(0, 0, SIZE, SIZE).data, SIZE, SIZE);
}
