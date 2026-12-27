import { decimal, MATERIAL_LABEL, parseTrPrice, planBasket, type ScoredOffer } from '../domain/index.ts';
import { basketLines, topOffer } from '../data/watch.ts';
import type { BasketItem, TrackedItem } from '../data/store.ts';
import { formatPrice, h, safeUrl, timeAgo } from './dom.ts';
import { droppedSince } from './filters.ts';
import { icon, type IconName } from './icons.ts';
import { button, emptyState, redraw, toggle } from './parts.ts';

/** Tracked products, the basket and the comparison table: the panel's other screens. */

const link = (url: string, text: string, cls = ''): HTMLElement => {
  const href = safeUrl(url);
  return href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer', class: `link ${cls}` }, text) : h('span', { class: cls }, text);
};

const small = (text: string, cls = ''): HTMLElement => h('p', { class: `small ${cls}` }, text);
const list = (rows: readonly HTMLElement[]): HTMLElement => h('div', { class: 'k-pane' }, h('ul', { class: 'k-rows' }, ...rows));

/** The way back over the title, and at its far end what the whole screen can be asked. */
export const pageHead = (title: string, onBack: () => void, extra: HTMLElement | null = null): HTMLElement[] => [
  h('div', { class: 'k-back' }, button('', 'Aramaya Dön', onBack), extra),
  h('h1', { class: 'k-title' }, title),
];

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
  return h('span', { class: 'k-badge', 'data-tone': diff < 0 ? 'success' : 'error' }, `${diff < 0 ? '↓' : '↑'} %${Math.abs(Math.round(diff * 100))}`);
}

/** `seen` is when this screen was last looked at: a price that fell since then says so. */
export function renderTracked(el: HTMLElement, items: readonly TrackedItem[], a: TrackedActions, status: HTMLElement | null, seen: number | null): void {
  const rows = items.map((item) => {
    const target = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'Hedef TL', 'aria-label': 'Hedef fiyat' });
    if (item.target !== null) target.value = String(item.target);
    target.addEventListener('change', () => a.onChange(item.id, { target: parseTrPrice(target.value) }));
    const remind = (label: string, key: 'notifyDrop' | 'notifyStock' | 'notifyStore') => toggle(label, item[key], (on) => a.onChange(item.id, { [key]: on }));
    const best = topOffer(item.offers);
    return h(
      'li',
      { class: 'entry' },
      h('h2', { class: 'name' }, item.title),
      h(
        'div',
        { class: 'wrap' },
        h('span', { class: 'price' }, formatPrice(item.best)),
        change(item),
        item.best !== null && droppedSince(item.history, seen) ? h('span', { class: 'k-badge', 'data-tone': 'success' }, 'Fiyat düştü') : null,
        best && link(best.url, best.store, 'small'),
      ),
      small([`${item.history.length} ölçüm`, `son kontrol ${item.lastLight ? timeAgo(new Date(item.lastLight).toISOString()) : '—'}`, item.lastNote].filter(Boolean).join(' · ')),
      h(
        'div',
        { class: 'wrap' },
        h('span', { class: 'target k-field k-dense' }, target),
        h('span', { class: 'small' }, 'Bildir:'),
        remind('Düşünce', 'notifyDrop'),
        remind('Stok', 'notifyStock'),
        remind('Mağaza değişince', 'notifyStore'),
      ),
      h('div', { class: 'wrap' }, button('k-button k-dense', 'Yeniden Ara', () => a.onSearch(item), 'search'), button('k-button k-dense k-danger', 'Bırak', () => a.onRemove(item), 'trash')),
    );
  });
  redraw(el, () =>
    el.replaceChildren(
      ...pageHead('Takip ettiklerim', a.onBack, button('k-button k-dense', 'Şimdi Kontrol Et', a.onCheckNow, 'refresh')),
      ...(status ? [status] : []),
      rows.length ? list(rows) : emptyState('bell', 'Henüz takip ettiğin ürün yok. Bir aramada "Takip Et"e bas.'),
      small('30 dakikada bir mağaza sayfalarındaki fiyat ve stok, 6 saatte bir tam arama. Edge kapalıyken de çalışması için: edge://settings/system → "Microsoft Edge kapatıldığında arka plan uzantılarına ve uygulamalarına devam et".'),
    ),
  );
}

interface BasketActions {
  readonly onBack: () => void;
  readonly onQuantity: (item: BasketItem, quantity: number) => void;
  readonly onRemove: (item: BasketItem) => void;
  readonly onSearch: (item: BasketItem) => void;
}

export function renderBasket(el: HTMLElement, items: readonly BasketItem[], a: BasketActions): void {
  const plan = planBasket(basketLines(items));
  const step = (label: string, ic: IconName, onClick: () => void) => {
    const el = h('button', { type: 'button', class: 'k-icon-button', 'aria-label': label }, icon(ic));
    el.addEventListener('click', onClick);
    return el;
  };
  const itemRows = items.map((item) =>
    h(
      'li',
      { class: 'entry' },
      h('h2', { class: 'name' }, item.title),
      small(`${item.offers.length} teklif`),
      h(
        'div',
        { class: 'wrap' },
        step(`Azalt: ${item.title}`, 'minus', () => (item.quantity > 1 ? a.onQuantity(item, item.quantity - 1) : a.onRemove(item))),
        h('span', { class: 'price' }, item.quantity),
        step(`Artır: ${item.title}`, 'plus', () => a.onQuantity(item, item.quantity + 1)),
        button('trailing k-button k-dense', 'Fiyatları Yenile', () => a.onSearch(item), 'refresh'),
      ),
    ),
  );
  const line = (cls: string, what: HTMLElement | string, amount: string) => h('li', { class: `plan-line ${cls}` }, what, h('span', {}, amount));
  const storeCards = plan.stores.map((store) =>
    list([
      h('li', { class: 'plan-line name' }, h('h2', { class: 'name line' }, icon('store'), store.store)),
      ...store.lines.map((l) => line('', link(l.choice.url, `${l.quantity > 1 ? `${l.quantity} × ` : ''}${l.title}`), formatPrice(l.choice.price * l.quantity))),
      line('small', 'Kargo', store.shipping === 0 ? 'bedava ya da bilinmiyor' : formatPrice(store.shipping)),
    ]),
  );
  const saving = plan.oneByOne - plan.total;
  const body = items.length
    ? [
        list(itemRows),
        h(
          'section',
          { class: 'entry k-pane' },
          small('En uygun dağılım', 'strong'),
          h('p', { class: 'amount' }, formatPrice(plan.total)),
          saving > 0.5 ? small(`Tek tek en ucuzdan almaya göre ${formatPrice(saving)} daha az (aynı mağazadan alınanlar birlikte kargolanır)`, 'good') : null,
          plan.missing.length ? small(`Teklifi olmayan: ${plan.missing.join(', ')}`) : null,
        ),
        ...storeCards,
        small('Fiyatlar son aramadan ya da son kontrolden; kargo eşikleri mağazadan mağazaya değişir. Satın almadan önce mağaza sayfasında kontrol et.'),
      ]
    : [emptyState('cart', 'Sepet boş. Bir aramada "Sepete Ekle"ye bas; birden çok üründe en ucuz mağaza dağılımını burada görürsün.')];
  redraw(el, () => el.replaceChildren(...pageHead('Sepetim', a.onBack), ...body));
}

/** Side-by-side table of the offers the owner picked with "Karşılaştır". */
export function renderCompare(el: HTMLElement, picked: readonly ScoredOffer[], onBack: () => void): void {
  const a = (s: ScoredOffer) => s.identity.attributes;
  const measure = (v: number | undefined, unit: string) => !!v && `${decimal(v)}${unit}`;
  const rows: [string, (s: ScoredOffer) => string][] = [
    ['Sana maliyeti', (s) => (s.netPrice === null ? '–' : formatPrice(s.netPrice))],
    ['Mağaza', (s) => s.offer.seller ?? s.offer.sourceName],
    ['Marka', (s) => s.identity.brand?.display ?? '–'],
    ['Tür', (s) => s.identity.productType?.label ?? '–'],
    ['Renk', (s) => s.identity.color?.raw ?? '–'],
    ['Hacim / kapasite', (s) => [measure(a(s).capacityLt, ' L'), measure(a(s).volumeMl, ' ml'), measure(a(s).capacityKg, ' kg'), measure(a(s).storageGb, ' GB')].filter(Boolean).join(', ') || '–'],
    ['Ölçü', (s) => decimal([a(s).dimensions && `${a(s).dimensions} cm`, measure(a(s).lengthCm, ' cm'), measure(a(s).screenInch, '"'), a(s).size].filter(Boolean).join(', ')) || '–'],
    ['Malzeme', (s) => a(s).materials?.map((m) => MATERIAL_LABEL[m] ?? m).join(', ') || '–'],
    ['Özellik', (s) => Object.entries(a(s).specs ?? {}).map(([k, v]) => `${v} ${k}`).join(', ') || '–'],
    ['Garanti', (s) => ({ official: 'resmi', importer: 'ithalatçı', foreign: 'yurt dışı', none: 'yok', unknown: '–' })[s.identity.warranty]],
    ['Kargo', (s) => (s.offer.shipping === null ? '–' : s.offer.shipping === 0 ? 'bedava' : formatPrice(s.offer.shipping))],
  ];
  const table = h(
    'table',
    { class: 'compare-table' },
    h('thead', {}, h('tr', {}, h('td'), ...picked.map((s) => h('th', { scope: 'col' }, link(s.offer.url, s.offer.title))))),
    h('tbody', {}, ...rows.map(([label, value]) => h('tr', {}, h('th', { scope: 'row' }, label), ...picked.map((s) => h('td', {}, value(s)))))),
  );
  el.replaceChildren(...pageHead('Karşılaştırma', onBack), h('div', { class: 'table-wrap k-pane', role: 'region', 'aria-label': 'Karşılaştırma tablosu', tabindex: 0 }, table));
}
