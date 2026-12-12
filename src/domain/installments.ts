import type { CategoryId } from './identity/types.ts';

/**
 * Maximum credit card installments by category (BDDK, from 1 October 2026, as Turkcell's blog summarised it
 * on 2026-11-02). Kept by hand. Null: no installments with a credit card.
 */
export function maxInstallments(category: CategoryId | null, price: number | null, refurbished: boolean): number | null {
  switch (category) {
    case 'phone':
      return refurbished ? 12 : null;
    case 'beauty':
    case 'office':
      return null;
    case 'tablet':
      return 6;
    case 'tv':
      return price !== null && price < 5000 ? 9 : 4;
    case 'laptop':
    case 'desktop':
      return 12;
    case 'monitor':
    case 'audio':
    case 'wearable':
    case 'console':
    case 'camera':
    case 'computer-parts':
      return 4;
    case 'large-appliance':
    case 'small-appliance':
    case 'furniture':
      return 9;
    case 'jewelry':
      return 3;
    default:
      return 12;
  }
}

export function installmentText(category: CategoryId | null, price: number | null, refurbished: boolean): string {
  const n = maxInstallments(category, price, refurbished);
  if (n === null) return category === 'phone' ? 'Sıfır telefonda kredi kartına taksit yok (BDDK)' : 'Bu kategoride kredi kartına taksit yok (BDDK)';
  return `Kredi kartıyla en çok ${n} taksit (BDDK)`;
}
