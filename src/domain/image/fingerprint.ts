/**
 * Image signals without AI, computed from raw RGBA pixels (the extension decodes and downsizes the
 * image; this module is pure so it can be tested anywhere):
 * - a 64-bit difference hash (dHash) of the product after trimming the plain background, so the hash
 *   describes the product's shape rather than the white studio backdrop;
 * - the color family of the product pixels, when one family clearly dominates.
 * Hashes find the same photo reused by different sellers. They are only a confirming signal: product
 * shots on white backgrounds can look alike, so a close hash never makes two listings the same alone.
 */

export interface ImageFingerprint {
  /** 16 hex characters. */
  readonly hash: string;
  /** Color family ("blue") or null when no family dominates. */
  readonly color: string | null;
}

/** Reference colors per family (sRGB); nearest in Lab space wins. */
const FAMILY_RGB: readonly (readonly [string, number, number, number])[] = [
  ['black', 25, 25, 28],
  ['white', 245, 245, 242],
  ['gray', 128, 128, 130],
  ['silver', 192, 192, 196],
  ['gold', 212, 175, 105],
  ['blue', 45, 95, 190],
  ['navy', 30, 40, 80],
  ['turquoise', 60, 190, 190],
  ['green', 60, 140, 70],
  ['khaki', 125, 125, 80],
  ['red', 200, 40, 40],
  ['burgundy', 110, 25, 40],
  ['orange', 230, 120, 40],
  ['yellow', 235, 205, 50],
  ['pink', 235, 150, 180],
  ['purple', 130, 70, 160],
  ['brown', 120, 75, 45],
  ['beige', 215, 195, 160],
];

function toLab(r: number, g: number, b: number): [number, number, number] {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

const FAMILY_LAB = FAMILY_RGB.map(([name, r, g, b]) => [name, toLab(r, g, b)] as const);

function nearestFamily(r: number, g: number, b: number): string {
  const [l, a, bb] = toLab(r, g, b);
  let best = 'gray';
  let bestDistance = Infinity;
  for (const [name, [l2, a2, b2]] of FAMILY_LAB) {
    const d = (l - l2) ** 2 + (a - a2) ** 2 + (bb - b2) ** 2;
    if (d < bestDistance) {
      bestDistance = d;
      best = name;
    }
  }
  return best;
}

/** A pixel that belongs to a plain light background (white, off-white, light gray). */
const isBackground = (r: number, g: number, b: number): boolean =>
  r > 235 && g > 235 && b > 235 && Math.max(r, g, b) - Math.min(r, g, b) < 12;

/**
 * Fingerprint from RGBA pixels (row-major, width × height). Expects a small image (about 64×64).
 * Returns null for images that are blank after trimming.
 */
export function fingerprintFromRgba(data: ArrayLike<number>, width: number, height: number): ImageFingerprint | null {
  const px = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return [data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0, data[i + 3] ?? 255] as const;
  };
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = px(x, y);
      if (a < 16 || isBackground(r, g, b)) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0 || maxX - minX < 2 || maxY - minY < 2) return null;

  // Grayscale 9×8 grid over the trimmed box, by box averaging.
  const gw = 9;
  const gh = 8;
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  const gray: number[] = [];
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const x0 = minX + Math.floor((w * gx) / gw);
      const x1 = Math.min(maxX + 1, Math.max(x0 + 1, minX + Math.floor((w * (gx + 1)) / gw)));
      const y0 = minY + Math.floor((h * gy) / gh);
      const y1 = Math.min(maxY + 1, Math.max(y0 + 1, minY + Math.floor((h * (gy + 1)) / gh)));
      let sum = 0;
      let n = 0;
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const [r, g, b, a] = px(x, y);
          const alpha = a / 255;
          sum += (0.299 * r + 0.587 * g + 0.114 * b) * alpha + 255 * (1 - alpha);
          n++;
        }
      }
      gray.push(n ? sum / n : 255);
    }
  }
  let bits = '';
  for (let y = 0; y < gh; y++) {
    for (let x = 0; x < gw - 1; x++) bits += (gray[y * gw + x] ?? 0) > (gray[y * gw + x + 1] ?? 0) ? '1' : '0';
  }
  let hash = '';
  for (let i = 0; i < 64; i += 4) hash += parseInt(bits.slice(i, i + 4), 2).toString(16);

  // Color: vote of product pixels by family; a family needs 45% of the votes to count.
  const votes = new Map<string, number>();
  let total = 0;
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const [r, g, b, a] = px(x, y);
      if (a < 128 || isBackground(r, g, b)) continue;
      const family = nearestFamily(r, g, b);
      votes.set(family, (votes.get(family) ?? 0) + 1);
      total++;
    }
  }
  let color: string | null = null;
  for (const [family, count] of votes) if (count / total >= 0.45) color = family;
  return { hash, color };
}

/** Similarity of two hashes, 0-1 (1 = identical). Null when either is missing. */
export function hashSimilarity(a: string | null, b: string | null): number | null {
  if (!a || !b || a.length !== b.length) return null;
  let bits = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i] ?? '0', 16) ^ parseInt(b[i] ?? '0', 16);
    while (x) {
      bits += x & 1;
      x >>= 1;
    }
  }
  return 1 - bits / (a.length * 4);
}
