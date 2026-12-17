import {
  quotable,
  type ModelRow,
  type Band,
  type Condition,
  type ScoredOffer,
  type SearchPhase,
  type SearchSnapshot,
  type SourceStatus,
  type Warranty,
} from '../domain/index.ts';
import type { Memberships } from '../data/settings.ts';
import type { PricePoint } from '../data/store.ts';
import { formatPrice, h, safeUrl, timeAgo } from './dom.ts';
import { icon, type IconName } from './icons.ts';

export interface Filters {
  readonly warranty: 'all' | 'official' | 'no-importer';
  readonly hideSponsored: boolean;
  readonly onlyNew: boolean;
}

export const DEFAULT_FILTERS: Filters = { warranty: 'all', hideSponsored: false, onlyNew: false };

export type Verdict = 'same' | 'different';

/** What a card can do besides opening the store. */
export interface CardActions {
  readonly verdictOf: (s: ScoredOffer) => Verdict | null;
  readonly onVerdict: (s: ScoredOffer, verdict: Verdict | null) => void;
  readonly isCompared: (id: string) => boolean;
  readonly onCompare: (s: ScoredOffer, on: boolean) => void;
}

interface HeroExtras {
  /** Earlier searches for this product (oldest first). */
  readonly history: readonly PricePoint[];
  readonly installment: string;
  readonly tracked: boolean;
  readonly inBasket: boolean;
  readonly onTrack: () => void;
  readonly onBasket: () => void;
}

interface ProgressExtras {
  /** Sources whose reader failed in the last searches. */
  readonly broken: readonly string[];
  readonly onCapture: () => void;
}

/**
 * One list, in three groups (docs/SPEC.md 9.2). "Farklı" puts a listing among the other models, where the owner
 * can take the verdict back.
 */
const GROUPS: readonly { readonly title: string; readonly hint: string; readonly bands: readonly Band[] }[] = [
  { title: 'Aynı', hint: 'Aradığın ürünün kendisi; en ucuzu en üstte.', bands: ['same'] },
  { title: 'Benzer', hint: 'Aynı ürünün başka seçeneği: renk, beden, kapasite, garanti ya da durum farkı.', bands: ['near'] },
  { title: 'Başka modeller', hint: 'Aynı markanın aynı cins başka modelleri.', bands: ['similar', 'weak'] },
];

const listed = (s: ScoredOffer): boolean => GROUPS.some((g) => g.bands.includes(s.match.band));

/** Why the list is empty: "not sold" is said only when no store hid, filtered or failed to give a listing. */
export function emptyText(all: readonly ScoredOffer[], sources: readonly Pick<SourceStatus, 'state'>[]): string {
  if (all.some(listed)) return 'Seçili filtreye uyan ilan yok; filtreyi kaldırınca görünürler.';
  if (all.length) return `${all.length} ilan bulundu ama hiçbiri bu ürünle ilgili görünmüyor.`;
  const tried = sources.filter((s) => s.state !== 'disabled');
  if (tried.length && tried.every((s) => s.state === 'error' || s.state === 'blocked')) return 'Mağazalara ulaşılamadı. Bağlantını kontrol edip yeniden ara.';
  return 'Bu ürün mağazalarda bulunamadı.';
}

const PHASE_LABEL: Readonly<Record<SearchPhase, string>> = {
  search: 'Mağazalar taranıyor',
  expand: 'Satıcılar okunuyor',
  images: 'Ürün görselleri karşılaştırılıyor',
  verify: 'En iyi teklifler mağaza sayfasında doğrulanıyor',
  done: 'Tamamlandı',
};

const WARRANTY_BADGE: Readonly<Record<Warranty, [string, string] | null>> = {
  official: ['Resmi garanti', 'good'],
  importer: ['İthalatçı garantili', 'warn'],
  foreign: ['Yurt dışı ürünü', 'warn'],
  none: ['Garantisiz', 'bad'],
  unknown: null,
};

const CONDITION_BADGE: Readonly<Record<Condition, [string, string] | null>> = {
  new: null,
  refurbished: ['Yenilenmiş', 'warn'],
  display: ['Teşhir', 'warn'],
  used: ['İkinci el', 'bad'],
};

const STATE_ICON: Readonly<Record<SourceStatus['state'], IconName>> = {
  waiting: 'minus',
  running: 'refresh',
  ok: 'check',
  empty: 'minus',
  blocked: 'x',
  error: 'alert',
  disabled: 'minus',
};

const STATE_LABEL: Readonly<Record<SourceStatus['state'], string>> = {
  waiting: 'bekliyor',
  running: 'taranıyor',
  ok: 'tamam',
  empty: 'sonuç yok',
  blocked: 'erişim engellendi',
  error: 'hata',
  disabled: 'kapalı',
};

export function filterResults(results: readonly ScoredOffer[], f: Filters): ScoredOffer[] {
  return results.filter((s) => {
    if (f.hideSponsored && s.identity.sponsored) return false;
    if (f.onlyNew && s.identity.condition !== 'new') return false;
    if (f.warranty === 'official' && s.identity.warranty !== 'official') return false;
    if (f.warranty === 'no-importer' && s.identity.warranty === 'importer') return false;
    return true;
  });
}

function thumb(url: string | null | undefined): HTMLElement {
  const src = url ? safeUrl(url) : null;
  const box = h('div', { class: 'thumb' });
  if (src) {
    const img = h('img', { src, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', () => img.replaceWith(icon('image', 20)));
    box.append(img);
  } else {
    box.append(icon('image', 20));
  }
  return box;
}

export function renderWelcome(el: HTMLElement, notice: string | null): void {
  el.replaceChildren(
    h('img', { src: 'icons/mark-96.png', alt: '' }),
    h('h1', {}, 'En uygun fiyatı bulalım'),
    h('p', {}, 'Bir ürün sayfasındayken simgeye tıkla; ürünü tanır, mağazaları tarar ve aynısını benzerlerinden ayırır.'),
    ...(notice ? [h('p', { class: 'notice' }, notice)] : []),
    h(
      'ul',
      {},
      h('li', {}, icon('target'), h('span', {}, 'Ürün sayfasında simgeye ya da sayfadaki ', h('b', {}, 'Uygun fiyatı bul'), ' düğmesine bas.')),
      h('li', {}, icon('search'), h('span', {}, 'Ya da ürünün adını, model kodunu veya linkini yukarıya yaz.')),
      h('li', {}, icon('sparkle'), h('span', {}, 'Sonuçlar Aynı, Benzer ve Başka modeller diye ayrılır; her ilanın "Neden?" açıklaması var.')),
    ),
  );
  el.hidden = false;
}

export function renderReference(el: HTMLElement, s: SearchSnapshot, onBack: (() => void) | null = null): void {
  const r = s.reference;
  // Rebuilt only when it changes: a new image element on every update would flicker.
  const signature = JSON.stringify([r.title, r.brand?.display, r.productType?.id, r.color?.raw, s.request.imageUrl, onBack !== null]);
  if (el.dataset['signature'] === signature && !el.hidden) return;
  el.dataset['signature'] = signature;
  const storage = r.attributes.storageGb;
  const chips: [string, string][] = [
    ...(r.productType ? ([[r.productType.label, 'type']] as [string, string][]) : []),
    ...([
      r.brand?.display,
      storage ? (storage >= 1024 ? `${storage / 1024} TB` : `${storage} GB`) : null,
      r.attributes.dimensions ? `${r.attributes.dimensions} cm` : null,
      r.color?.raw,
      WARRANTY_BADGE[r.warranty]?.[0],
      CONDITION_BADGE[r.condition]?.[0],
    ]
      .filter((c): c is string => Boolean(c))
      .map((c) => [c, ''] as [string, string])),
  ];
  const button = onBack ? h('button', { type: 'button', class: 'button ghost' }, icon('back', 14), 'Modellere dön') : null;
  if (button && onBack) button.addEventListener('click', onBack);
  const back = button ? h('div', { class: 'ref-back' }, button) : null;
  el.replaceChildren(
    thumb(s.request.imageUrl),
    h(
      'div',
      {},
      h('div', { class: 'eyebrow' }, 'Aranan ürün'),
      h('div', { class: 'ref-title' }, r.title),
      h('div', { class: 'chips' }, ...chips.map(([text, kind]) => h('span', { class: `chip ${kind}` }, text))),
      back,
    ),
  );
  el.hidden = false;
}

const PHASE_SHARE: Readonly<Record<SearchPhase, [number, number]>> = {
  search: [0, 0.7],
  expand: [0.7, 0.8],
  images: [0.8, 0.9],
  verify: [0.9, 1],
  done: [1, 1],
};

export function renderProgress(el: HTMLElement, s: SearchSnapshot, extras: ProgressExtras | null = null): void {
  // An aggregator is asked only to find stores' offers: the owner sees the stores alone.
  const shown = s.sources.filter((x) => !x.background);
  const active = shown.filter((x) => x.state !== 'disabled');
  const finished = active.filter((x) => x.state !== 'waiting' && x.state !== 'running').length;
  const [from, to] = PHASE_SHARE[s.phase];
  const share = s.phase === 'search' && active.length ? from + (to - from) * (finished / active.length) : s.phase === 'done' ? 1 : from;
  const running = s.phase !== 'done';
  el.className = `progress${running ? ' running' : ''}`;

  let fill = el.querySelector<HTMLElement>('.bar-fill');
  if (!fill) {
    fill = h('div', { class: 'bar-fill' });
    el.replaceChildren(h('div', { class: 'progress-head' }), h('div', { class: 'bar' }, fill), h('div', { class: 'sources' }));
  }
  fill.style.width = `${Math.round(share * 100)}%`;
  const head = el.querySelector<HTMLElement>('.progress-head');
  head?.replaceChildren(
    h('span', {}, `${PHASE_LABEL[s.phase]}${running ? '…' : ''}`),
    ...(running ? [h('span', {}, h('b', {}, String(finished)), ` / ${active.length} kaynak`)] : []),
  );
  let warning = el.querySelector<HTMLElement>('.health');
  const broken = (extras?.broken ?? []).filter((id) => shown.some((x) => x.id === id));
  if (broken.length) {
    const names = broken.map((id) => shown.find((x) => x.id === id)?.name ?? id).join(', ');
    const signature = names;
    if (!warning) {
      warning = h('div', { class: 'health' });
      el.append(warning);
    }
    if (warning.dataset['signature'] !== signature) {
      warning.dataset['signature'] = signature;
      const button = h('button', { type: 'button', class: 'button ghost' }, icon('download', 13), 'Tanılama kaydı al');
      button.addEventListener('click', () => extras?.onCapture());
      warning.replaceChildren(
        icon('alert', 14),
        h('span', {}, `${names} son 3 aramada sayfayı açtı ama sonuç okuyamadı. Sayfa yapısı değişmiş olabilir.`),
        button,
      );
    }
  } else warning?.remove();
  // One chip per source, changed only when its state or count changes (its icon pops once then).
  const sources = el.querySelector<HTMLElement>('.sources');
  if (sources) {
    const chips = shown.map((src) => {
      const signature = `${src.state}|${src.count}`;
      let chip = sources.querySelector<HTMLElement>(`[data-source="${src.id}"]`);
      if (chip && chip.dataset['signature'] === signature) return chip;
      const fresh = !chip;
      chip ??= h('span', { 'data-source': src.id });
      chip.dataset['signature'] = signature;
      chip.className = `source state-${src.state}${fresh ? '' : ' changed'}`;
      chip.title = `${src.name}: ${STATE_LABEL[src.state]}${src.detail ? ` (${src.detail})` : ''}${src.experimental ? ' · deneysel okuyucu' : ''}`;
      chip.replaceChildren(icon(STATE_ICON[src.state], 13), src.name, ...(src.state === 'ok' ? [h('b', {}, String(src.count))] : []));
      return chip;
    });
    reconcile(sources, chips);
  }
  el.hidden = false;
}

let shownBest: number | null = null;

/** Counts a figure up (or down) to its new value, like the helix "figure" motion (900 ms). */
function countTo(el: HTMLElement, from: number | null, to: number): void {
  if (from === null || from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    el.textContent = formatPrice(to).replace(' TL', '');
    return;
  }
  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / 900);
    const eased = 1 - (1 - t) ** 3;
    el.textContent = formatPrice(Math.round(from + (to - from) * eased)).replace(' TL', '');
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

const shortDate = (at: number): string => new Date(at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });

/** "Bu fiyat iyi mi?": the price against the owner's earlier searches and the store's own badge. */
function priceVerdict(best: ScoredOffer, history: readonly PricePoint[]): HTMLElement | null {
  const price = best.netPrice;
  const storeBadge = best.offer.tags?.find((t) => /düşük fiyat/i.test(t));
  const earlier = history.filter((p) => Date.now() - p.at > 36e5);
  if (price === null || !earlier.length) return storeBadge ? h('div', { class: 'verdict good' }, icon('check', 13), storeBadge) : null;
  const lowest = earlier.reduce((a, b) => (b.best < a.best ? b : a), earlier[0] as PricePoint);
  const average = earlier.reduce((s, p) => s + p.best, 0) / earlier.length;
  const diff = (price - lowest.best) / lowest.best;
  if (price <= lowest.best) {
    return h('div', { class: 'verdict good' }, icon('check', 13), `Takip ettiğin en düşük fiyat (önceki en düşük ${formatPrice(lowest.best)}, ${shortDate(lowest.at)})`);
  }
  if (price < average) {
    return h('div', { class: 'verdict' }, icon('info', 13), `Ortalamanın altında; en düşüğü ${formatPrice(lowest.best)} (${shortDate(lowest.at)}), %${Math.round(diff * 100)} yukarıda`);
  }
  return h('div', { class: 'verdict warn' }, icon('alert', 13), `Önceki aramalardan pahalı: en düşüğü ${formatPrice(lowest.best)} (${shortDate(lowest.at)}), %${Math.round(diff * 100)} yukarıda. Takibe alıp bekleyebilirsin.`);
}

function sparkline(points: readonly PricePoint[], current: number | null): HTMLElement | null {
  const values = [...points.map((p) => p.best), ...(current !== null ? [current] : [])];
  if (values.length < 3) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 120;
  const hgt = 28;
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * w).toFixed(1)},${(hgt - 3 - ((v - min) / span) * (hgt - 6)).toFixed(1)}`).join(' ');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${hgt}`);
  svg.setAttribute('class', 'spark');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  svg.append(path);
  const box = h('div', { class: 'spark-box', title: `Son ${values.length} ölçüm: en düşük ${formatPrice(min)}, en yüksek ${formatPrice(max)}` });
  box.append(svg);
  return box;
}

export function renderHero(el: HTMLElement, results: readonly ScoredOffer[], done: boolean, extras: HeroExtras | null = null): void {
  const pool = quotable(results);
  const same = pool.filter((s) => s.match.band === 'same');
  const best = pool[0];
  if (!best || best.netPrice === null) {
    // With nothing listed, "look at similar listings" points at an empty list.
    el.hidden = !done || !results.some(listed);
    if (el.dataset['signature'] !== 'empty') {
      el.dataset['signature'] = 'empty';
      el.replaceChildren(h('div', { class: 'eyebrow' }, 'En uygun'), h('p', { class: 'hero-empty' }, 'Aynı ürün bulunamadı. Benzer ilanlara göz at.'));
    }
    shownBest = null;
    return;
  }
  const signature = JSON.stringify([best.offer.id, best.netPrice, pool.length, same.length > 0, extras?.history.length, extras?.tracked, extras?.inBasket, done]);
  if (el.dataset['signature'] === signature && !el.hidden) return;
  el.dataset['signature'] = signature;
  const prices = pool.map((s) => s.netPrice as number);
  const highest = Math.max(...prices);
  const saving = highest - best.netPrice;
  const href = safeUrl(best.offer.url);
  const priceValue = h('span', {});
  const cta = href
    ? h('a', { class: 'button primary', href, target: '_blank', rel: 'noopener noreferrer' }, 'Mağazaya git', icon('external', 14))
    : null;
  const track = extras
    ? (() => {
        const b = h('button', { type: 'button', class: `button ghost${extras.tracked ? ' on' : ''}`, 'aria-pressed': String(extras.tracked) }, icon('bell', 14), extras.tracked ? 'Takipte' : 'Takip et');
        b.addEventListener('click', extras.onTrack);
        return b;
      })()
    : null;
  const basket = extras
    ? (() => {
        const b = h('button', { type: 'button', class: `button ghost${extras.inBasket ? ' on' : ''}`, 'aria-pressed': String(extras.inBasket) }, icon('cart', 14), extras.inBasket ? 'Sepette' : 'Sepete ekle');
        b.addEventListener('click', extras.onBasket);
        return b;
      })()
    : null;
  const children: (HTMLElement | null)[] = [
    h('div', { class: 'eyebrow' }, icon('sparkle', 13), same.length ? 'Sana maliyeti · aynı ürün' : 'En yakın seçenek · benzer'),
    h('div', { class: 'hero-row' }, h('div', { class: 'hero-price' }, priceValue, h('small', {}, 'TL')), extras ? sparkline(extras.history, best.netPrice) : null),
    h('div', { class: 'hero-store' }, [best.offer.seller, best.offer.sellerCount === null ? best.offer.sourceName : null].filter(Boolean).join(' · ')),
    best.cost?.notes.length ? h('div', { class: 'hero-sub' }, best.cost.notes.join(' · ')) : null,
    extras ? priceVerdict(best, extras.history) : null,
    h(
      'div',
      { class: 'hero-note' },
      saving > 0 ? h('span', { class: 'saving' }, `En pahalıdan ${formatPrice(saving)} ucuz`) : null,
      h('span', { class: 'chip' }, `${pool.length} teklif`),
      extras?.installment ? h('span', { class: 'chip' }, extras.installment) : null,
    ),
    h('div', { class: 'hero-actions' }, cta, track, basket),
  ];
  el.replaceChildren(...children.filter((c): c is HTMLElement => c !== null));
  countTo(priceValue, shownBest, best.netPrice);
  shownBest = best.netPrice;
  el.hidden = false;
}

export function renderFilters(el: HTMLElement, filters: Filters, onChange: (f: Filters) => void): void {
  const warranty = h(
    'select',
    { 'aria-label': 'Garanti' },
    h('option', { value: 'all' }, 'Tüm garantiler'),
    h('option', { value: 'no-importer' }, 'İthalatçı hariç'),
    h('option', { value: 'official' }, 'Yalnız resmi garanti'),
  );
  warranty.value = filters.warranty;
  warranty.addEventListener('change', () => onChange({ ...filters, warranty: warranty.value as Filters['warranty'] }));
  const toggle = (label: string, key: 'hideSponsored' | 'onlyNew') => {
    const box = h('input', { type: 'checkbox' });
    box.checked = filters[key];
    box.addEventListener('change', () => onChange({ ...filters, [key]: box.checked }));
    return h('label', { class: 'check' }, box, label);
  };
  el.replaceChildren(warranty, toggle('Sponsorluları gizle', 'hideSponsored'), toggle('Yalnız sıfır', 'onlyNew'));
}

export function renderSkeleton(el: HTMLElement): void {
  const sk = () =>
    h('div', { class: 'skeleton' }, h('div', { class: 'sk media' }), h('div', {}, h('div', { class: 'sk line', style: 'width:45%' }), h('div', { class: 'sk line', style: 'width:90%' }), h('div', { class: 'sk line', style: 'width:60%' })));
  el.replaceChildren(sk(), sk(), sk());
}

/**
 * Typed text: the models the stores sell under it, most stores first; one opens that model's exact search.
 * `partial` rows come from the offers found so far (or from a search that stopped): they may still change, so
 * no count is claimed for them.
 */
export function renderModels(el: HTMLElement, s: SearchSnapshot, rows: readonly ModelRow[], partial: boolean, onPick: (row: ModelRow) => void): void {
  if (partial && !rows.length && s.phase !== 'done') {
    if (el.dataset['signature'] !== 'waiting') renderSkeleton(el);
    el.dataset['signature'] = 'waiting';
    return;
  }
  const signature = `${partial ? 'partial' : 'final'}|${rows.map((r) => `${r.representative.offer.id}:${r.cheapest.netPrice}`).join('|') || 'none'}`;
  if (el.dataset['signature'] === signature) return;
  el.dataset['signature'] = signature;
  if (!rows.length) {
    el.replaceChildren(h('p', { class: 'empty' }, 'Bu yazıyla satılan bir model bulamadım. Daha belirgin yaz: ürünün türünü ("buharlı temizleyici") ya da markasını ve modelini ("Karcher SC 3").'));
    return;
  }
  el.replaceChildren(
    h(
      'h3',
      { class: 'subhead' },
      h('span', {}, 'Bulunan modeller', partial ? null : h('b', {}, ` ${rows.length}`)),
      h('small', {}, partial && s.phase !== 'done' ? `${PHASE_LABEL[s.phase]}… Liste değişebilir; birine dokunabilirsin.` : 'En çok mağazada satılanlar üstte. Birine dokun, o modelin bütün fiyatlarını arayayım.'),
    ),
    ...rows.map((r) => {
      const button = h(
        'button',
        { type: 'button', class: 'offer model' },
        thumb(r.representative.offer.imageUrl ?? r.cheapest.offer.imageUrl),
        h(
          'div',
          { class: 'offer-body' },
          h('div', { class: 'price' }, h('small', {}, 'en ucuz '), formatPrice(r.cheapest.netPrice)),
          h('span', { class: 'title' }, r.title),
          h('div', { class: 'meta' }, icon('store', 13), `${r.stores} mağazada · ${r.offers} ilan`),
        ),
      );
      button.addEventListener('click', () => onPick(r));
      return button;
    }),
  );
}

/**
 * Cards are created once per offer and updated in place: the entrance animation runs once, an open "Neden?"
 * stays open, and a card that moves in the ranking slides to its new place.
 */
const cards = new Map<string, { el: HTMLElement; signature: string }>();
const PAGE = 40;
let shown = PAGE;

/** A new search: every card is new. */
export function resetCards(): void {
  cards.clear();
  shown = PAGE;
}

/** Puts `nodes` into `parent` in order, moving only what is out of place. */
function reconcile(parent: HTMLElement, nodes: readonly HTMLElement[]): void {
  nodes.forEach((node, i) => {
    const current = parent.children[i];
    if (current !== node) parent.insertBefore(node, current ?? null);
  });
  while (parent.children.length > nodes.length) parent.lastElementChild?.remove();
}

const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A group's heading, made once so the list moves only what changed. */
const heads = new Map<string, HTMLElement>();
function groupHead(title: string, hint: string, count: number): HTMLElement {
  let head = heads.get(title);
  if (!head) {
    head = h('h3', { class: 'subhead' });
    heads.set(title, head);
  }
  const signature = `${count}`;
  if (head.dataset['signature'] !== signature) {
    head.dataset['signature'] = signature;
    head.replaceChildren(h('span', {}, title, h('b', {}, ` ${count}`)), h('small', {}, hint));
  }
  return head;
}

export function renderResults(
  el: HTMLElement,
  results: readonly ScoredOffer[],
  done: boolean,
  empty: string,
  memberships: Memberships,
  onMore?: () => void,
  actions?: CardActions,
): void {
  delete el.dataset['signature'];
  const groups = GROUPS.map((g) => ({ ...g, offers: results.filter((s) => g.bands.includes(s.match.band)) })).filter((g) => g.offers.length);
  const all = groups.flatMap((g) => g.offers);
  if (all.length === 0) {
    if (!done && results.length === 0) renderSkeleton(el);
    else el.replaceChildren(h('p', { class: 'empty' }, done ? empty : 'Sonuçlar geliyor…'));
    return;
  }
  const list = new Set(all.slice(0, shown));

  // FLIP: remember where the visible cards are, place them, then slide them from there.
  const before = new Map<HTMLElement, number>();
  if (!reducedMotion()) {
    for (const child of Array.from(el.children)) {
      if (child instanceof HTMLElement && child.classList.contains('offer')) before.set(child, child.getBoundingClientRect().top);
    }
  }

  let fresh = 0;
  const card = (s: ScoredOffer): HTMLElement => {
    const signature = JSON.stringify([s.match.band, s.netPrice, s.offer.price, s.offer.verified, s.offer.inStock, s.offer.title, s.match.reasons.map((r) => r.text), s.offer.imageUrl, actions?.verdictOf(s), actions?.isCompared(s.offer.id)]);
    const cached = cards.get(s.offer.id);
    if (cached && cached.signature === signature) return cached.el;
    if (cached) {
      updateCard(cached.el, s, memberships, actions);
      cached.signature = signature;
      return cached.el;
    }
    const made = offerCard(s, memberships, actions);
    made.classList.add('enter');
    made.style.setProperty('--delay', `${Math.min(fresh++ * 35, 350)}ms`);
    made.addEventListener('animationend', () => made.classList.remove('enter'), { once: true });
    cards.set(s.offer.id, { el: made, signature });
    return made;
  };
  const nodes = groups.flatMap((g) => {
    const shownHere = g.offers.filter((s) => list.has(s));
    return shownHere.length ? [groupHead(g.title, g.hint, g.offers.length), ...shownHere.map(card)] : [];
  });

  const more =
    all.length > list.size
      ? (() => {
          const button = h('button', { type: 'button', class: 'button ghost more' }, `${all.length - list.size} sonuç daha göster`);
          button.addEventListener('click', () => {
            shown += PAGE;
            onMore?.();
          });
          return button;
        })()
      : null;
  // The owner sees that far results were left out, not the results.
  const hidden = results.filter((s) => s.match.band === 'unrelated').length;
  const note = done && hidden && !more ? h('p', { class: 'hint' }, `Başka ürün, parça ya da aksesuar olan ${hidden} ilan gösterilmiyor.`) : null;
  reconcile(el, [...nodes, ...(more ? [more] : []), ...(note ? [note] : [])]);

  for (const [node, top] of before) {
    if (!node.isConnected) continue;
    const delta = top - node.getBoundingClientRect().top;
    if (Math.abs(delta) < 2) continue;
    node.classList.remove('moving');
    node.style.transform = `translateY(${delta}px)`;
    requestAnimationFrame(() => {
      node.classList.add('moving');
      node.style.transform = '';
      node.addEventListener('transitionend', () => node.classList.remove('moving'), { once: true });
    });
  }
}

/** Refreshes a card's content, keeping its image and an open "Neden?". */
function updateCard(el: HTMLElement, s: ScoredOffer, memberships: Memberships, actions?: CardActions): void {
  const next = offerCard(s, memberships, actions);
  const wasOpen = el.querySelector('details')?.open ?? false;
  if (wasOpen) next.querySelector('details')?.setAttribute('open', '');
  const oldThumb = el.querySelector('.thumb');
  const newThumb = next.querySelector('.thumb');
  if (oldThumb && newThumb && oldThumb.querySelector('img')?.getAttribute('src') === newThumb.querySelector('img')?.getAttribute('src')) {
    newThumb.replaceWith(oldThumb);
  }
  el.replaceChildren(...Array.from(next.childNodes));
  el.className = next.className;
}

function hasMembership(program: string | null, m: Memberships): boolean {
  if (!program) return false;
  if (/plus/i.test(program)) return m.trendyolPlus;
  if (/premium/i.test(program)) return m.hepsiburadaPremium;
  if (/prime/i.test(program)) return m.amazonPrime;
  return false;
}

function offerCard(s: ScoredOffer, memberships: Memberships, actions?: CardActions): HTMLElement {
  const o = s.offer;
  const href = safeUrl(o.url);
  const cost = s.cost;
  const badges: [string, string, IconName?][] = [];
  const w = WARRANTY_BADGE[s.identity.warranty];
  if (w) badges.push([w[0], w[1], 'shield']);
  const c = CONDITION_BADGE[s.identity.condition];
  if (c) badges.push([c[0], c[1]]);
  if (s.identity.sponsored) badges.push(['Sponsorlu', '']);
  if (o.verified) badges.push(['Mağazada doğrulandı', 'good', 'check']);
  if (o.inStock === false) badges.push(['Stokta yok', 'bad']);
  for (const tag of (o.tags ?? []).slice(0, 2)) badges.push([tag, /düşük fiyat|resmi/i.test(tag) ? 'good' : '', /taksit/i.test(tag) ? 'tag' : undefined]);
  // An option the listing leaves out: still the product, but not sure enough to be its price (docs/MATCHING.md §4).
  if (s.match.band === 'same') for (const r of s.match.reasons.filter((x) => x.code.endsWith('-unstated'))) badges.push([r.text, 'warn']);

  const meta = [o.seller, o.sourceName, o.deliveryText, timeAgo(o.updatedAt)]
    .filter(Boolean)
    .join(' · ');
  // The price shown is what the owner pays; the public price stays visible when a membership lowers it.
  const listPrice = o.price ?? o.memberPrice;
  const shownPrice = cost?.total ?? listPrice;
  const sub = cost ? cost.notes.filter((n) => n !== 'kargo bilinmiyor').join(' · ') : '';
  const hasMember = o.memberPrice !== null && hasMembership(o.memberProgram, memberships);

  // What sets it apart from the product searched for, as gital writes it: the first reason against it.
  const difference = s.match.band === 'same' ? null : (s.match.reasons.find((r) => r.tone === 'bad')?.text ?? null);
  const verdict = actions?.verdictOf(s) ?? null;
  const verdictButton = (value: Verdict, label: string, ic: IconName) => {
    const b = h('button', { type: 'button', class: `chip-button${verdict === value ? ' on' : ''}`, 'aria-pressed': String(verdict === value), title: value === 'same' ? 'Bu ilan aradığım ürünün aynısı' : 'Bu ilan başka bir ürün' }, icon(ic, 12), label);
    b.addEventListener('click', () => actions?.onVerdict(s, verdict === value ? null : value));
    return b;
  };
  const compare = actions
    ? (() => {
        const box = h('input', { type: 'checkbox' });
        box.checked = actions.isCompared(o.id);
        box.addEventListener('change', () => actions.onCompare(s, box.checked));
        return h('label', { class: 'compare-check' }, box, 'Karşılaştır');
      })()
    : null;

  return h(
    'article',
    { class: `offer band-${s.match.band}` },
    thumb(o.imageUrl),
    h(
      'div',
      { class: 'offer-body' },
      h(
        'div',
        { class: 'offer-head' },
        h(
          'div',
          {},
          h('div', { class: 'price' }, formatPrice(shownPrice), cost && listPrice !== null && cost.price !== listPrice ? h('s', { class: 'list-price' }, formatPrice(listPrice)) : null),
          sub ? h('div', { class: 'price-sub' }, icon('truck', 13), sub) : null,
          !cost?.program && hasMember ? h('div', { class: 'member' }, `${o.memberProgram} ile ${formatPrice(o.memberPrice)}`) : null,
        ),
      ),
      href ? h('a', { class: 'title', href, target: '_blank', rel: 'noopener noreferrer', title: o.title }, o.title) : h('span', { class: 'title' }, o.title),
      difference ? h('div', { class: 'difference' }, difference) : null,
      h('div', { class: 'meta' }, icon('store', 13), meta),
      badges.length ? h('div', { class: 'badges' }, ...badges.map(([text, tone, ic]) => h('span', { class: `badge ${tone}` }, ic ? icon(ic, 12) : null, text))) : null,
      h(
        'div',
        { class: 'card-foot' },
        h(
          'details',
          { class: 'why' },
          h('summary', {}, 'Neden?', icon('chevron', 14)),
          h(
            'ul',
            {},
            ...s.match.reasons.map((r) =>
              h(
                'li',
                { class: r.tone },
                icon(r.tone === 'good' ? 'check' : r.tone === 'bad' ? 'minus' : 'info', 13),
                h('span', {}, r.text),
              ),
            ),
          ),
        ),
        actions ? h('div', { class: 'card-actions' }, verdictButton('same', 'Aynı', 'check'), verdictButton('different', 'Farklı', 'x'), compare) : null,
      ),
    ),
  );
}
