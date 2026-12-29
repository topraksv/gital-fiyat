import { decimal, MATERIAL_LABEL, parseTrPrice, planBasket, type ScoredOffer } from '../domain/index.ts';
import { basketLines, topOffer } from '../data/watch.ts';
import type { BasketItem, TrackedItem } from '../data/store.ts';
import { formatPrice, h, safeUrl, timeAgo } from './dom.ts';
import { droppedSince } from './filters.ts';
import { icon, type IconName } from './icons.ts';
import { button, emptyState, redraw, toggle } from './parts.ts';

const link = (url: string, text: string, cls = ''): HTMLElement => {
  const href = safeUrl(url);
  return href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer', class: `link ${cls}` }, text) : h('span', { class: cls }, text);
};

const small = (text: string, cls = ''): HTMLElement => h('p', { class: `small ${cls}` }, text);
const list = (rows: readonly HTMLElement[]): HTMLElement => h('div', { class: 'k-pane' }, h('ul', { class: 'k-rows' }, ...rows));

/** The way back over the title, and at its far end what the whole screen can be asked. */
export const pageHead = (title: string, onBack: () => void, extra: HTMLElement | null = null): HTMLElement[] => [
  h('div', { class: 'k-back' }, button('', 'Aramaya Dön', onBack), extra),
  h('h1', { class: 'k-title', tabindex: -1 }, title),
];

export interface TrackedActions {
  readonly onBack: () => void;
  readonly onSearch: (item: TrackedItem) => void;
  readonly onRemove: (item: TrackedItem) => void;
  /** The owner's own choices on an item, only those changed: the item drawn may be older than the one stored. */
  readonly onChange: (id: string, choices: Partial<Pick<TrackedItem, 'target' | 'notifyDrop' | 'notifyStock' | 'notifyStore'>>) => void;
  /** One button for every drawing: the check draws the screen again while it runs. */
  readonly checkNow: HTMLElement;
}

/** How far the price stands from the one struck out beside it, or else from the first one measured. */
function change(item: TrackedItem, from: number | null): HTMLElement | null {
  const since = from ?? item.history[0]?.best;
  if (since === undefined || item.best === null || since === item.best) return null;
  const diff = (item.best - since) / since;
  const percent = Math.abs(Math.round(diff * 100));
  const [tone, arrow, went] = diff < 0 ? ['success', '↓', 'düştü'] : ['error', '↑', 'arttı'];
  return h('span', { class: 'k-badge', 'data-tone': tone, role: 'img', 'aria-label': `yüzde ${percent || "1'den az"} ${went}` }, `${arrow} ${percent ? '' : '<'}%${percent || 1}`);
}

/** The drops this panel has played: every check draws the screen again, and a drop is news once. */
const played = new Set<string>();

/** `seen` is when this screen was last looked at: a price that fell since then says so, beside the one it fell from. */
export function renderTracked(el: HTMLElement, items: readonly TrackedItem[], a: TrackedActions, status: HTMLElement | null, seen: number | null): void {
  const rows = items.map((item) => {
    const target = h('input', { type: 'text', inputmode: 'decimal', placeholder: 'TL', 'aria-label': 'Hedef fiyat' });
    if (item.target !== null) target.value = formatPrice(item.target).replace(' TL', '');
    target.addEventListener('change', () => a.onChange(item.id, { target: parseTrPrice(target.value) }));
    const remind = (label: string, key: 'notifyDrop' | 'notifyStock' | 'notifyStore') => toggle(label, item[key], (on) => a.onChange(item.id, { [key]: on }));
    const best = topOffer(item.offers);
    const from = droppedSince(item, seen);
    const drop = `${item.id} ${from} ${item.best}`;
    const fresh = from !== null && !played.has(drop);
    if (fresh) played.add(drop);
    // What this note says stands in the price row: both prices and the store.
    const note = from !== null && item.lastNote?.startsWith('Fiyat düştü:') ? null : item.lastNote;
    return h(
      'li',
      { class: 'entry', 'data-id': item.id },
      h('h2', { class: 'name' }, item.title),
      h(
        'div',
        { class: fresh ? 'wrap dropped' : 'wrap' },
        h('span', { class: 'price' }, ...(from === null ? [] : [h('s', { class: 'was' }, formatPrice(from)), ' ']), h('span', {}, formatPrice(item.best))),
        change(item, from),
        best && link(best.url, best.store, 'small'),
      ),
      small([`${item.history.length} ölçüm`, `son kontrol ${item.lastLight ? timeAgo(new Date(item.lastLight).toISOString()) : '—'}`, note].filter(Boolean).join(' · ')),
      h('div', { class: 'wrap' }, h('span', { class: 'small' }, 'Hedef:'), h('span', { class: 'target k-field k-dense' }, target)),
      h(
        'div',
        { class: 'wrap' },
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
      ...pageHead('Takip ettiklerim', a.onBack, a.checkNow),
      ...(status ? [status] : []),
      ...(rows.length
        ? [list(rows), small('30 dakikada bir mağaza sayfalarındaki fiyat ve stok, 6 saatte bir tam arama. Edge kapalıyken de çalışması için: edge://settings/system → "Microsoft Edge kapatıldığında arka plan uzantılarına ve uygulamalarına devam et".')]
        : [emptyState('bell', 'Henüz takip ettiğin ürün yok. Bir aramada "Takip Et"e bas.')]),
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
      { class: 'entry', 'data-id': item.id },
      h('h2', { class: 'name' }, item.title),
      h(
        'div',
        { class: 'wrap' },
        step(`Azalt: ${item.title}`, 'minus', () => (item.quantity > 1 ? a.onQuantity(item, item.quantity - 1) : a.onRemove(item))),
        h('span', { class: 'price' }, item.quantity),
        step(`Artır: ${item.title}`, 'plus', () => a.onQuantity(item, item.quantity + 1)),
        small(`${item.offers.length} teklif`),
        button('trailing k-button k-dense', 'Yenile', () => a.onSearch(item), 'refresh', { 'aria-label': 'Fiyatları Yenile' }),
      ),
    ),
  );
  const line = (what: HTMLElement | string, amount: string) => h('li', { class: 'plan-line' }, what, h('span', {}, amount));
  const storeCards = plan.stores.map((store) =>
    list([
      h('li', { class: 'plan-line' }, h('h2', { class: 'line' }, icon('store'), store.store)),
      ...store.lines.map((l) => line(link(l.choice.url, `${l.quantity > 1 ? `${l.quantity} × ` : ''}${l.title}`), formatPrice(l.choice.price * l.quantity))),
      line('Kargo', store.shipping === 0 ? 'bedava ya da bilinmiyor' : formatPrice(store.shipping)),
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
          saving > 0.5 && small(`Tek tek en ucuzdan almaya göre ${formatPrice(saving)} daha az (aynı mağazadan alınanlar birlikte kargolanır)`, 'good'),
          plan.missing[0] && small(`Teklifi olmayan: ${plan.missing.join(', ')}`),
        ),
        ...storeCards,
        small('Fiyatlar son aramadan ya da son kontrolden; kargo eşikleri mağazadan mağazaya değişir. Satın almadan önce mağaza sayfasında kontrol et.'),
      ]
    : [emptyState('cart', 'Sepet boş. Bir aramada "Sepete Ekle"ye bas; birden çok üründe en ucuz mağaza dağılımını burada görürsün.')];
  redraw(el, () => el.replaceChildren(...pageHead('Sepetim', a.onBack), ...body));
}

export function renderCompare(el: HTMLElement, picked: readonly ScoredOffer[], onBack: () => void): void {
  const a = (s: ScoredOffer) => s.identity.attributes;
  const measure = (v: number | undefined, unit: string) => !!v && `${decimal(v)}${unit}`;
  const rows: [string, (s: ScoredOffer) => string | null | undefined][] = [
    ['Sana maliyeti', (s) => (s.netPrice === null ? null : formatPrice(s.netPrice))],
    ['Mağaza', (s) => s.offer.seller ?? s.offer.sourceName],
    ['Marka', (s) => s.identity.brand?.display],
    ['Tür', (s) => s.identity.productType?.label],
    ['Renk', (s) => s.identity.color?.raw],
    ['Hacim / kapasite', (s) => [measure(a(s).capacityLt, ' L'), measure(a(s).volumeMl, ' ml'), measure(a(s).capacityKg, ' kg'), measure(a(s).storageGb, ' GB')].filter(Boolean).join(', ')],
    ['Ölçü', (s) => decimal([a(s).dimensions && `${a(s).dimensions} cm`, measure(a(s).lengthCm, ' cm'), measure(a(s).screenInch, '"'), a(s).size].filter(Boolean).join(', '))],
    ['Malzeme', (s) => a(s).materials?.map((m) => MATERIAL_LABEL[m] ?? m).join(', ')],
    ['Özellik', (s) => Object.entries(a(s).specs ?? {}).map(([k, v]) => `${v} ${k}`).join(', ')],
    ['Garanti', (s) => ({ official: 'resmi', importer: 'ithalatçı', foreign: 'yurt dışı', none: 'yok', unknown: null })[s.identity.warranty]],
    ['Kargo', (s) => (s.offer.shipping === null ? null : s.offer.shipping === 0 ? 'bedava' : formatPrice(s.offer.shipping))],
  ];
  const table = h(
    'table',
    { class: 'compare-table' },
    h('thead', {}, h('tr', {}, h('td'), ...picked.map((s) => h('th', { scope: 'col' }, link(s.offer.url, s.offer.title))))),
    h('tbody', {}, ...rows.filter(([, value]) => picked.some(value)).map(([label, value]) => h('tr', {}, h('th', { scope: 'row' }, label), ...picked.map((s) => h('td', {}, value(s) || '–'))))),
  );
  el.replaceChildren(...pageHead('Karşılaştırma', onBack), h('div', { class: 'table-wrap k-pane', role: 'region', 'aria-label': 'Karşılaştırma tablosu', tabindex: 0 }, table));
}
