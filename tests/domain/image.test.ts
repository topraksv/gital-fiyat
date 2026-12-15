import { describe, expect, it } from 'vitest';
import { fingerprintFromRgba, hashSimilarity } from '../../src/domain/image/fingerprint.ts';

/** A white canvas with a colored shape drawn by `paint(x, y)` (scaled to the canvas size). */
function canvas(size: number, paint: (x: number, y: number) => [number, number, number] | null): Uint8ClampedArray {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const c = paint(x / size, y / size) ?? [255, 255, 255];
      data.set([...c, 255], (y * size + x) * 4);
    }
  }
  return data;
}

// An umbrella-like shape: a dome with a pole.
const umbrella =
  (color: [number, number, number]) =>
  (x: number, y: number): [number, number, number] | null => {
    const dome = y > 0.2 && y < 0.45 && (x - 0.5) ** 2 + ((y - 0.45) * 1.6) ** 2 < 0.12;
    const pole = Math.abs(x - 0.5) < 0.02 && y >= 0.45 && y < 0.9;
    return dome ? color : pole ? [90, 90, 90] : null;
  };

// A rug-like shape: a long rectangle.
const rug = (x: number, y: number): [number, number, number] | null => (x > 0.35 && x < 0.65 && y > 0.05 && y < 0.95 ? [200, 180, 140] : null);

describe('image fingerprint', () => {
  it('gives the same hash to the same picture at another size and position', () => {
    const a = fingerprintFromRgba(canvas(64, umbrella([30, 90, 200])), 64, 64);
    const b = fingerprintFromRgba(canvas(48, (x, y) => umbrella([30, 90, 200])(x * 1.1 - 0.05, y * 1.1 - 0.05)), 48, 48);
    expect(a && b && hashSimilarity(a.hash, b.hash)).toBeGreaterThanOrEqual(0.9);
  });

  it('tells different shapes apart', () => {
    const a = fingerprintFromRgba(canvas(64, umbrella([30, 90, 200])), 64, 64);
    const b = fingerprintFromRgba(canvas(64, rug), 64, 64);
    expect(a && b && hashSimilarity(a.hash, b.hash)).toBeLessThan(0.9);
  });

  it('reads the dominant product color', () => {
    expect(fingerprintFromRgba(canvas(64, umbrella([30, 90, 200])), 64, 64)?.color).toBe('blue');
    expect(fingerprintFromRgba(canvas(64, rug), 64, 64)?.color).toBe('beige');
    expect(fingerprintFromRgba(canvas(64, umbrella([4, 4, 4])), 64, 64)?.color).toBe('black');
  });

  it('has no similarity for a missing or a different-length hash', () => {
    expect([hashSimilarity(null, 'ab'), hashSimilarity('ab', 'abc'), hashSimilarity('ab', 'ab'), hashSimilarity('ab', 'ba')]).toEqual([null, null, 1, 0.75]);
  });

  it('returns null for a blank image', () => {
    expect(fingerprintFromRgba(canvas(32, () => null), 32, 32)).toBeNull();
  });
});
