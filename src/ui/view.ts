import { BAND_LABEL, type Band, type Condition, type ScoredOffer, type Warranty } from '../domain/index.ts';
import type { Memberships } from '../data/settings.ts';
import type { PricePoint } from '../data/store.ts';
import { formatPrice, h, safeUrl, timeAgo } from './dom.ts';
import { icon, ring, setRing, type IconName } from './icons.ts';
import type { SearchPhase, SearchSnapshot, SourceStatus } from '../services/search.ts';

export type Tab = Exclude<Band, 'unrelated'>;
export const TABS: readonly Tab[] = ['same', 'near', 'similar', 'weak'];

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

export interface HeroExtras {
  /** Earlier searches for this product (oldest first). */
  readonly history: readonly PricePoint[];
  readonly installment: string;
  readonly tracked: boolean;
  readonly inBasket: boolean;
  readonly onTrack: () => void;
  readonly onBasket: () => void;
}

export interface ProgressExtras {
  /** Sources whose reader failed in the last searches. */
  readonly broken: readonly string[];
  readonly onCapture: () => void;
}

const TAB_SHORT: Readonly<Record<Tab, string>> = {
  same: 'Birebir aynı',
  near: 'Neredeyse',
  similar: 'Benzer',
  weak: 'Az benzer',
};

const TAB_HINT: Readonly<Record<Tab, string>> = {
  same: 'Aradığın ürünün kendisi. En ucuzu en üstte.',
  near: 'Aynı ürün; renk, beden, kapasite, garanti ya da durum farkı var veya model doğrulanamadı.',
  similar: 'Aynı cins, yakın fiyatlı başka ürünler: yerine geçebilir. En yakın 20 tanesi, benzerliğe göre sıralı.',
  weak: 'Bu ürünün aksesuarları, çok farklı fiyatlı aynı cins ürünler ve yakın türler; en yakın 12 tanesi.',
};

const PHASE_LABEL: Readonly<Record<SearchPhase, string>> = {
  search: 'Mağazalar taranıyor',
  expand: 'Karşılaştırma sitelerindeki satıcılar okunuyor',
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
      h('li', {}, icon('sparkle'), h('span', {}, 'Her teklifte benzerlik oranı ve "Neden?" açıklaması var.')),
    ),
  );
  el.hidden = false;
}

export function renderReference(el: HTMLElement, s: SearchSnapshot): void {
  const r = s.reference;
  // Rebuilt only when it changes: a new image element on every update would flicker.
  const signature = JSON.stringify([r.title, r.brand?.display, r.productType?.id, r.color?.raw, s.request.imageUrl, s.queries.map((q) => q.text)]);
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
  el.replaceChildren(
    thumb(s.request.imageUrl),
    h(
      'div',
      {},
      h('div', { class: 'eyebrow' }, 'Aranan ürün'),
      h('div', { class: 'ref-title' }, r.title),
      h('div', { class: 'chips' }, ...chips.map(([text, kind]) => h('span', { class: `chip ${kind}` }, text))),
      h('div', { class: 'queries' }, 'Sorgular: ', s.queries.map((q) => `“${q.text}”`).join(' · ')),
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

const seconds = (ms: number | null): string => (ms === null ? '–' : `${(ms / 1000).toFixed(1).replace('.', ',')} sn`);

export function renderProgress(el: HTMLElement, s: SearchSnapshot, extras: ProgressExtras | null = null): void {
  const active = s.sources.filter((x) => x.state !== 'disabled');
  const finished = active.filter((x) => x.state !== 'waiting' && x.state !== 'running').length;
  const [from, to] = PHASE_SHARE[s.phase];
  const share = s.phase === 'search' && active.length ? from + (to - from) * (finished / active.length) : s.phase === 'done' ? 1 : from;
  const running = s.phase !== 'done';
  el.className = `progress${running ? ' running' : ''}`;

  let fill = el.querySelector<HTMLElement>('.bar-fill');
  if (!fill) {
    fill = h('div', { class: 'bar-fill' });
    el.replaceChildren(h('div', { class: 'progress-head' }), h('div', { class: 'bar' }, fill), h('div', { class: 'sources' }), h('div', { class: 'aggregates' }));
  }
  fill.style.width = `${Math.round(share * 100)}%`;
  const head = el.querySelector<HTMLElement>('.progress-head');
  const t = s.timings;
  head?.replaceChildren(
    h('span', {}, `${PHASE_LABEL[s.phase]}${running ? '…' : ''}`),
    running
      ? h('span', {}, h('b', {}, String(finished)), ` / ${active.length} kaynak`)
      : h('span', { title: 'İlk teklif · ilk birebir aynı teklif · toplam' }, `ilk sonuç ${seconds(t?.firstOffer ?? null)} · toplam ${seconds(t?.done ?? null)}`),
  );
  let warning = el.querySelector<HTMLElement>('.health');
  const broken = extras?.broken ?? [];
  if (broken.length) {
    const names = broken.map((id) => s.sources.find((x) => x.id === id)?.name ?? id).join(', ');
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
    const chips = s.sources.map((src) => {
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
  const aggregates = el.querySelector<HTMLElement>('.aggregates');
  if (aggregates) {
    aggregates.replaceChildren(
      ...(s.aggregatePages.length
        ? [
            'Satıcıları okunan: ',
            ...s.aggregatePages.flatMap((p, i) => {
              const href = safeUrl(p.url);
              const label = `${p.title.split(':')[0]}${p.sellerCount ? ` · ${p.sellerCount} satıcı` : ''}`;
              const attrs = { href, target: '_blank', rel: 'noopener noreferrer', title: p.title };
              return [i ? ', ' : '', href ? h('a', attrs, label) : label];
            }),
          ]
        : []),
    );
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
  if (price === null || (!earlier.length && !storeBadge)) return storeBadge ? h('div', { class: 'verdict good' }, icon('check', 13), storeBadge) : null;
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

/** A tiny line chart of earlier best prices. */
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
  const same = results.filter((s) => s.match.band === 'same' && s.netPrice !== null && !s.suspicious);
  const pool = same.length ? same : results.filter((s) => s.match.band === 'near' && s.netPrice !== null && !s.suspicious);
  const best = pool[0];
  if (!best || best.netPrice === null) {
    el.hidden = !done;
    if (el.dataset['signature'] !== 'empty') {
      el.dataset['signature'] = 'empty';
      el.replaceChildren(h('div', { class: 'eyebrow' }, 'En uygun'), h('p', { class: 'hero-empty' }, 'Birebir aynı ürün bulunamadı. Benzer ürünlere göz at.'));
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
    h('div', { class: 'eyebrow' }, icon('sparkle', 13), same.length ? 'Sana maliyeti · birebir aynı' : 'En yakın seçenek · neredeyse aynı'),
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

export function renderTabs(el: HTMLElement, results: readonly ScoredOffer[], active: Tab, onSelect: (tab: Tab) => void): void {
  const count = (tab: Tab) => results.filter((s) => s.match.band === tab).length;
  let indicator = el.querySelector<HTMLElement>('.tab-indicator');
  if (!indicator) {
    indicator = h('span', { class: 'tab-indicator', 'aria-hidden': 'true' });
    el.style.position = 'sticky';
  }
  const buttons = TABS.map((tab) => {
    const b = h(
      'button',
      { type: 'button', role: 'tab', class: `tab band-${tab}`, 'aria-selected': String(tab === active), title: BAND_LABEL[tab] },
      h('span', { class: 'count' }, count(tab)),
      TAB_SHORT[tab],
    );
    b.addEventListener('click', () => onSelect(tab));
    return b;
  });
  el.replaceChildren(indicator, ...buttons);
  const index = TABS.indexOf(active);
  requestAnimationFrame(() => {
    const width = (el.clientWidth - 6) / TABS.length;
    indicator.style.width = `${width}px`;
    indicator.style.transform = `translateX(${index * width}px)`;
  });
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
 * Cards are created once per offer and updated in place: the entrance and ring animations run once, an
 * open "Neden?" stays open, and a card that moves in the ranking slides to its new place.
 */
const cards = new Map<string, { el: HTMLElement; signature: string }>();
const PAGE = 40;
let shown = PAGE;

/** A new search: every card is new. */
export function resetCards(): void {
  cards.clear();
  shown = PAGE;
}

/** Another tab: cards already shown keep their state (no replayed animation); the list starts short. */
export function resetPaging(): void {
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

/** Sub-headings of the "Neredeyse aynı" tab: an option difference, or a match the titles cannot confirm. */
const NEAR_GROUPS = {
  variant: h('h3', { class: 'subhead' }, 'Aynı ürün, farklı seçenek', h('small', {}, 'renk, beden, hacim, garanti ya da durum farkı')),
  unconfirmed: h('h3', { class: 'subhead' }, 'Muhtemelen aynı', h('small', {}, 'başlıklar uyuyor ama marka ya da model doğrulanamadı')),
};

export function renderResults(
  el: HTMLElement,
  results: readonly ScoredOffer[],
  tab: Tab,
  done: boolean,
  memberships: Memberships,
  onMore?: () => void,
  actions?: CardActions,
): void {
  const inTab = results.filter((s) => s.match.band === tab);
  // "Neredeyse aynı": confirmed option differences first, unconfirmed matches after them.
  const all = tab === 'near' ? [...inTab.filter((s) => s.match.relation !== 'unconfirmed'), ...inTab.filter((s) => s.match.relation === 'unconfirmed')] : inTab;
  if (all.length === 0) {
    if (!done && results.length === 0) renderSkeleton(el);
    else el.replaceChildren(h('p', { class: 'empty' }, done ? 'Bu grupta sonuç yok.' : 'Sonuçlar geliyor…'));
    return;
  }
  const list = all.slice(0, shown);
  const hint = el.querySelector<HTMLElement>(':scope > .hint') ?? h('p', { class: 'hint' });
  const hidden = results.filter((s) => s.match.band === 'unrelated').length;
  hint.textContent = tab === 'weak' && hidden ? `${TAB_HINT[tab]} Başka cins ya da çok uzak bulunan ${hidden} sonuç gösterilmiyor.` : TAB_HINT[tab];

  // FLIP: remember where the visible cards are, place them, then slide them from there.
  const before = new Map<HTMLElement, number>();
  if (!reducedMotion()) {
    for (const child of Array.from(el.children)) {
      if (child instanceof HTMLElement && child.classList.contains('offer')) before.set(child, child.getBoundingClientRect().top);
    }
  }

  let fresh = 0;
  const nodes = list.map((s) => {
    const signature = JSON.stringify([s.match.score, s.match.band, s.netPrice, s.offer.price, s.offer.verified, s.offer.inStock, s.offer.title, s.suspicious, s.match.reasons.map((r) => r.text), s.offer.imageUrl, actions?.verdictOf(s), actions?.isCompared(s.offer.id)]);
    const cached = cards.get(s.offer.id);
    if (cached && cached.signature === signature) return cached.el;
    if (cached) {
      updateCard(cached.el, s, memberships, actions);
      cached.signature = signature;
      return cached.el;
    }
    const card = offerCard(s, memberships, actions);
    card.classList.add('enter');
    card.style.setProperty('--delay', `${Math.min(fresh++ * 35, 350)}ms`);
    card.addEventListener('animationend', () => card.classList.remove('enter'), { once: true });
    cards.set(s.offer.id, { el: card, signature });
    return card;
  });

  const more =
    all.length > list.length
      ? (() => {
          const button = h('button', { type: 'button', class: 'button ghost more' }, `${all.length - list.length} sonuç daha göster`);
          button.addEventListener('click', () => {
            shown += PAGE;
            onMore?.();
          });
          return button;
        })()
      : null;
  // Sub-headings between the two groups of "Neredeyse aynı".
  const withHeads: HTMLElement[] = [];
  if (tab === 'near') {
    const firstUnconfirmed = list.findIndex((s) => s.match.relation === 'unconfirmed');
    nodes.forEach((node, i) => {
      if (i === 0 && firstUnconfirmed !== 0) withHeads.push(NEAR_GROUPS.variant);
      if (i === firstUnconfirmed) withHeads.push(NEAR_GROUPS.unconfirmed);
      withHeads.push(node);
    });
  } else withHeads.push(...nodes);
  reconcile(el, [hint, ...withHeads, ...(more ? [more] : [])]);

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

/** Refreshes a card's content, keeping its ring (it slides to the new score) and an open "Neden?". */
function updateCard(el: HTMLElement, s: ScoredOffer, memberships: Memberships, actions?: CardActions): void {
  const next = offerCard(s, memberships, actions);
  const oldRing = el.querySelector<SVGSVGElement>('svg.ring');
  const newRing = next.querySelector<SVGSVGElement>('svg.ring');
  if (oldRing && newRing) {
    setRing(oldRing, s.match.score);
    newRing.replaceWith(oldRing);
  }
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

const ELECTRONICS = new Set(['phone', 'tablet', 'laptop', 'desktop', 'wearable', 'console', 'camera']);

function offerCard(s: ScoredOffer, memberships: Memberships, actions?: CardActions): HTMLElement {
  const o = s.offer;
  const href = safeUrl(o.url);
  const cost = s.cost;
  const badges: [string, string, IconName?][] = [];
  const w = WARRANTY_BADGE[s.identity.warranty];
  if (w) badges.push([w[0], w[1], 'shield']);
  else if (ELECTRONICS.has(s.identity.category ?? '') && s.match.reasons.some((r) => r.code === 'warranty-unknown')) badges.push(['Garanti yazmıyor', 'warn', 'shield']);
  const c = CONDITION_BADGE[s.identity.condition];
  if (c) badges.push([c[0], c[1]]);
  if (s.suspicious) badges.push(['Şüpheli ucuz', 'bad', 'alert']);
  if (s.identity.sponsored) badges.push(['Sponsorlu', '']);
  if (o.verified) badges.push(['Mağazada doğrulandı', 'good', 'check']);
  if (o.listing.groupConfirmed) badges.push([`${o.listing.groupConfirmed} eşleştirdi`, 'good']);
  if (o.inStock === false) badges.push(['Stokta yok', 'bad']);
  if (o.sellerCount) badges.push([`${o.sellerCount} satıcı`, '', 'store']);
  for (const tag of (o.tags ?? []).slice(0, 2)) badges.push([tag, /düşük fiyat|resmi/i.test(tag) ? 'good' : '', /taksit/i.test(tag) ? 'tag' : undefined]);
  if (s.match.sameProduct && s.match.confidence === 'low') badges.push(['Bilgi eksik', 'warn']);

  const meta = [o.seller, o.sourceKind === 'aggregator' && o.seller ? `${o.sourceName} üzerinden` : o.sourceName, o.deliveryText, timeAgo(o.updatedAt)]
    .filter(Boolean)
    .join(' · ');
  // The price shown is what the owner pays; the public price stays visible when a membership lowers it.
  const listPrice = o.price ?? o.memberPrice;
  const shownPrice = cost?.total ?? listPrice;
  const sub = cost ? cost.notes.filter((n) => n !== 'kargo bilinmiyor').join(' · ') : '';
  const hasMember = o.memberPrice !== null && hasMembership(o.memberProgram, memberships);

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
    { class: `offer band-${s.match.band}${s.suspicious ? ' suspicious' : ''}` },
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
        h(
          'div',
          { class: `sim band-${s.match.band}`, title: `Benzerlik %${s.match.score} · ${BAND_LABEL[s.match.band]}`, 'aria-label': `Benzerlik yüzde ${s.match.score}` },
          ring(s.match.score),
          h('span', { class: 'sim-value' }, `%${s.match.score}`),
        ),
      ),
      href ? h('a', { class: 'title', href, target: '_blank', rel: 'noopener noreferrer', title: o.title }, o.title) : h('span', { class: 'title' }, o.title),
      h('div', { class: 'meta' }, icon('store', 13), meta),
      badges.length ? h('div', { class: 'badges' }, ...badges.map(([text, tone, ic]) => h('span', { class: `badge ${tone}` }, ic ? icon(ic, 12) : null, text))) : null,
      h(
        'div',
        { class: 'card-foot' },
        h(
          'details',
          { class: 'why' },
          h('summary', {}, `Neden %${s.match.score}?`, icon('chevron', 14)),
          h(
            'ul',
            {},
            ...s.match.reasons.map((r) =>
              h(
                'li',
                { class: r.tone },
                icon(r.tone === 'good' ? 'check' : r.tone === 'bad' ? 'minus' : 'info', 13),
                h('span', {}, r.text),
                r.delta ? h('span', { class: 'delta' }, `${r.delta}`) : null,
              ),
            ),
          ),
        ),
        actions ? h('div', { class: 'card-actions' }, verdictButton('same', 'Aynı', 'check'), verdictButton('different', 'Farklı', 'x'), compare) : null,
      ),
    ),
  );
}
