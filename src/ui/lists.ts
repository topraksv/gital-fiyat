import { MATERIAL_LABEL, planBasket, type BasketLine, type ScoredOffer } from '../domain/index.ts';
import type { BasketItem, TrackedItem } from '../data/store.ts';
import { formatPrice, h, safeUrl, timeAgo } from './dom.ts';
import { icon } from './icons.ts';

/** Tracked products, the basket and the comparison table: the panel's other screens. */

const link = (url: string, text: string, cls = ''): HTMLElement => {
  const href = safeUrl(url);
  return href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer', class: cls }, text) : h('span', { class: cls }, text);
};

const head = (title: string, onBack: () => void, extra: HTMLElement | null = null): HTMLElement => {
  const back = h('button', { type: 'button', class: 'button ghost' }, icon('back', 14), 'Aramaya dön');
  back.addEventListener('click', onBack);
  return h('div', { class: 'list-head' }, h('h2', {}, title), ...(extra ? [extra] : []), back);
};

export interface TrackedActions {
  readonly onBack: () => void;
  readonly onSearch: (item: TrackedItem) => void;
  readonly onRemove: (item: TrackedItem) => void;
  /** The owner's own choices on an item, only those changed: the item drawn may be older than the one stored. */
  readonly onChange: (id: string, choices: Partial<Pick<TrackedItem, 'target' | 'notifyDrop' | 'notifyStock' | 'notifyStore'>>) => void;
  readonly onCheckNow: () => void;
}

function change(item: TrackedItem): HTMLElement | null {
  const first = item.history[0]?.best;
  if (first === undefined || item.best === null || first === item.best) return null;
  const diff = (item.best - first) / first;
  return h('span', { class: `delta-chip ${diff < 0 ? 'down' : 'up'}` }, `${diff < 0 ? '↓' : '↑'} %${Math.abs(Math.round(diff * 100))}`);
}

export function renderTracked(el: HTMLElement, items: readonly TrackedItem[], a: TrackedActions, status: string): void {
  const check = h('button', { type: 'button', class: 'button' }, icon('refresh', 14), 'Şimdi kontrol et');
  check.addEventListener('click', a.onCheckNow);
  const rows = items.map((item) => {
    const target = h('input', { type: 'number', min: '0', step: '1', placeholder: 'Hedef TL', 'aria-label': 'Hedef fiyat' });
    if (item.target !== null) target.value = String(item.target);
    target.addEventListener('change', () => a.onChange(item.id, { target: target.value ? Number(target.value) : null }));
    const toggle = (label: string, key: 'notifyDrop' | 'notifyStock' | 'notifyStore') => {
      const box = h('input', { type: 'checkbox' });
      box.checked = item[key];
      box.addEventListener('change', () => a.onChange(item.id, { [key]: box.checked }));
      return h('label', { class: 'check' }, box, label);
    };
    const search = h('button', { type: 'button', class: 'button ghost' }, icon('search', 13), 'Yeniden ara');
    search.addEventListener('click', () => a.onSearch(item));
    const remove = h('button', { type: 'button', class: 'button ghost danger' }, icon('trash', 13), 'Bırak');
    remove.addEventListener('click', () => a.onRemove(item));
    const best = [...item.offers].sort((x, y) => (x.cost ?? Infinity) - (y.cost ?? Infinity))[0];
    return h(
      'article',
      { class: 'list-card' },
      h('div', { class: 'list-title' }, item.title),
      h(
        'div',
        { class: 'list-price' },
        h('b', {}, item.best === null ? '–' : formatPrice(item.best)),
        change(item),
        best ? link(best.url, item.bestStore ?? best.store, 'muted') : null,
      ),
      h(
        'div',
        { class: 'muted small' },
        `${item.history.length} ölçüm · son kontrol ${item.lastLight ? timeAgo(new Date(item.lastLight).toISOString()) : '—'}`,
        item.lastNote ? ` · ${item.lastNote}` : '',
      ),
      h('div', { class: 'list-controls' }, target, toggle('Düşünce', 'notifyDrop'), toggle('Stok', 'notifyStock'), toggle('Mağaza değişince', 'notifyStore')),
      h('div', { class: 'list-actions' }, search, remove),
    );
  });
  el.replaceChildren(
    head('Takip ettiklerim', a.onBack, check),
    h(
      'p',
      { class: 'note' },
      '30 dakikada bir mağaza sayfalarındaki fiyat ve stok, 6 saatte bir tam arama. Edge kapalıyken de çalışması için: edge://settings/system → "Microsoft Edge kapatıldığında arka plan uzantılarına ve uygulamalarına devam et".',
    ),
    ...(status ? [h('p', { class: 'note strong' }, status)] : []),
    ...(rows.length ? rows : [h('p', { class: 'empty' }, 'Henüz takip ettiğin ürün yok. Bir aramada "Takip et"e bas.')]),
  );
}

export interface BasketActions {
  readonly onBack: () => void;
  readonly onQuantity: (item: BasketItem, quantity: number) => void;
  readonly onRemove: (item: BasketItem) => void;
  readonly onSearch: (item: BasketItem) => void;
}

export function renderBasket(el: HTMLElement, items: readonly BasketItem[], a: BasketActions): void {
  const lines: BasketLine[] = items.map((item) => ({
    itemId: item.id,
    title: item.title,
    quantity: item.quantity,
    choices: item.offers
      .filter((o) => o.cost !== null && o.inStock !== false)
      .map((o) => ({ offerId: o.id, store: o.store, title: o.title, url: o.url, price: (o.cost ?? 0) - (o.shipping ?? 0), shipping: o.shipping })),
  }));
  const plan = planBasket(lines);
  const itemRows = items.map((item) => {
    const minus = h('button', { type: 'button', class: 'icon-button small', 'aria-label': 'Azalt' }, icon('minus', 13));
    const plus = h('button', { type: 'button', class: 'icon-button small', 'aria-label': 'Artır' }, icon('plus', 13));
    minus.addEventListener('click', () => (item.quantity > 1 ? a.onQuantity(item, item.quantity - 1) : a.onRemove(item)));
    plus.addEventListener('click', () => a.onQuantity(item, item.quantity + 1));
    const search = h('button', { type: 'button', class: 'button ghost' }, icon('refresh', 13), 'Fiyatları yenile');
    search.addEventListener('click', () => a.onSearch(item));
    return h(
      'div',
      { class: 'basket-item' },
      h('div', { class: 'list-title' }, item.title),
      h('div', { class: 'qty' }, minus, h('b', {}, String(item.quantity)), plus, h('span', { class: 'muted small' }, `${item.offers.length} teklif`), search),
    );
  });
  const storeCards = plan.stores.map((store) =>
    h(
      'article',
      { class: 'list-card' },
      h('div', { class: 'list-title' }, icon('store', 14), store.store),
      ...store.lines.map((l) =>
        h('div', { class: 'plan-line' }, link(l.choice.url, `${l.quantity > 1 ? `${l.quantity} × ` : ''}${l.title}`), h('span', {}, formatPrice(l.choice.price * l.quantity))),
      ),
      h('div', { class: 'plan-line muted' }, h('span', {}, 'Kargo'), h('span', {}, store.shipping === 0 ? 'bedava ya da bilinmiyor' : formatPrice(store.shipping))),
    ),
  );
  const saving = plan.oneByOne - plan.total;
  el.replaceChildren(
    head('Sepetim', a.onBack),
    ...(items.length
      ? [
          ...itemRows,
          h(
            'div',
            { class: 'plan-total' },
            h('div', {}, 'En uygun dağılım'),
            h('div', { class: 'hero-price' }, formatPrice(plan.total)),
            saving > 0.5 ? h('span', { class: 'saving' }, `Tek tek en ucuzdan almaya göre ${formatPrice(saving)} daha az (aynı mağazadan alınanlar birlikte kargolanır)`) : null,
            plan.missing.length ? h('p', { class: 'note' }, `Teklifi olmayan: ${plan.missing.join(', ')}`) : null,
          ),
          ...storeCards,
          h('p', { class: 'note' }, 'Fiyatlar son aramadan; kargo eşikleri mağazadan mağazaya değişir. Satın almadan önce mağaza sayfasında kontrol et.'),
        ]
      : [h('p', { class: 'empty' }, 'Sepet boş. Bir aramada "Sepete ekle"ye bas; birden çok üründe en ucuz mağaza dağılımını burada görürsün.')]),
  );
}

/** Side-by-side table of the offers the owner picked with "Karşılaştır". */
export function renderCompare(el: HTMLElement, picked: readonly ScoredOffer[], onClose: () => void): void {
  const close = h('button', { type: 'button', class: 'button ghost' }, icon('x', 14), 'Kapat');
  close.addEventListener('click', onClose);
  const a = (s: ScoredOffer) => s.identity.attributes;
  const rows: [string, (s: ScoredOffer) => string][] = [
    ['Sana maliyeti', (s) => (s.netPrice === null ? '–' : formatPrice(s.netPrice))],
    ['Mağaza', (s) => s.offer.seller ?? s.offer.sourceName],
    ['Marka', (s) => s.identity.brand?.display ?? '–'],
    ['Tür', (s) => s.identity.productType?.label ?? '–'],
    ['Renk', (s) => s.identity.color?.raw ?? '–'],
    ['Hacim / kapasite', (s) => [a(s).capacityLt && `${a(s).capacityLt} L`, a(s).volumeMl && `${a(s).volumeMl} ml`, a(s).capacityKg && `${a(s).capacityKg} kg`, a(s).storageGb && `${a(s).storageGb} GB`].filter(Boolean).join(', ') || '–'],
    ['Ölçü', (s) => [a(s).dimensions && `${a(s).dimensions} cm`, a(s).lengthCm && `${a(s).lengthCm} cm`, a(s).screenInch && `${a(s).screenInch}"`, a(s).size].filter(Boolean).join(', ') || '–'],
    ['Malzeme', (s) => a(s).materials?.map((m) => MATERIAL_LABEL[m] ?? m).join(', ') || '–'],
    ['Özellik', (s) => Object.entries(a(s).specs ?? {}).map(([k, v]) => `${v} ${k}`).join(', ') || '–'],
    ['Garanti', (s) => ({ official: 'resmi', importer: 'ithalatçı', foreign: 'yurt dışı', none: 'yok', unknown: '–' })[s.identity.warranty]],
    ['Kargo', (s) => (s.offer.shipping === null ? '–' : s.offer.shipping === 0 ? 'bedava' : formatPrice(s.offer.shipping))],
  ];
  const table = h(
    'table',
    { class: 'compare-table' },
    h('thead', {}, h('tr', {}, h('th', {}), ...picked.map((s) => h('th', {}, link(s.offer.url, s.offer.title.slice(0, 60)))))),
    h('tbody', {}, ...rows.map(([label, value]) => h('tr', {}, h('th', {}, label), ...picked.map((s) => h('td', {}, value(s)))))),
  );
  el.replaceChildren(h('div', { class: 'list-head' }, h('h2', {}, 'Karşılaştırma'), close), h('div', { class: 'table-wrap' }, table));
}
