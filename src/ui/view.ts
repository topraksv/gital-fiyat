import {
  decimal,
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
import { listed, type Filters } from './filters.ts';
import { icon, type IconName } from './icons.ts';
import { button, emptyState, ms, notice, radios, redraw, still, toggle, token } from './parts.ts';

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

const PHASE_LABEL: Readonly<Record<SearchPhase, string>> = {
  search: 'Mağazalar taranıyor',
  expand: 'Satıcılar okunuyor',
  images: 'Ürün görselleri karşılaştırılıyor',
  verify: 'En iyi teklifler mağaza sayfasında doğrulanıyor',
  done: 'Tamamlandı',
};

type Tone = 'success' | 'warning' | 'error' | null;

const WARRANTY_BADGE: Readonly<Record<Warranty, [string, Tone] | null>> = {
  official: ['Resmi garanti', 'success'],
  importer: ['İthalatçı garantili', 'warning'],
  foreign: ['Yurt dışı ürünü', 'warning'],
  none: ['Garantisiz', 'error'],
  unknown: null,
};

const CONDITION_BADGE: Readonly<Record<Condition, [string, Tone] | null>> = {
  new: null,
  refurbished: ['Yenilenmiş', 'warning'],
  display: ['Teşhir', 'warning'],
  used: ['İkinci el', 'error'],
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

const badge = (text: string, tone: Tone = null, ic: IconName | null = null): HTMLElement => h('span', { class: 'k-badge', 'data-tone': tone }, ic && icon(ic), text);
const small = (text: string, tone = '', ic: IconName | null = null): HTMLElement => h('p', { class: `small ${tone}` }, ic && icon(ic), text);

function thumb(url: string | null | undefined): HTMLElement {
  const src = url ? safeUrl(url) : null;
  if (!src) return h('span', { class: 'thumb' }, icon('image'));
  const img = h('img', { src, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
  img.addEventListener('error', () => img.replaceWith(icon('image')));
  return h('span', { class: 'thumb' }, img);
}

export function renderWelcome(el: HTMLElement, said: string | null): void {
  const step = (ic: IconName, ...text: (Node | string)[]) => h('li', { class: 'k-row how' }, h('span', { class: 'tile' }, icon(ic)), h('p', {}, ...text));
  el.replaceChildren(
    h('img', { src: 'icons/icon-128.png', alt: '' }),
    h('h1', {}, 'En uygun fiyatı bulalım'),
    h('p', {}, 'Bir ürün sayfasındayken simgeye tıkla; ürünü tanır, mağazaları tarar ve aynısını benzerlerinden ayırır.'),
    ...(said ? [notice(said)] : []),
    h(
      'div',
      { class: 'k-pane' },
      h(
        'ul',
        { class: 'k-rows' },
        step('target', 'Ürün sayfasında simgeye ya da sayfadaki ', h('b', {}, 'Uygun Fiyatı Bul'), ' düğmesine bas.'),
        step('search', 'Ya da ürünün adını, model kodunu veya linkini yukarıya yaz.'),
        step('sparkle', 'Sonuçlar Aynı, Benzer ve Başka modeller diye ayrılır; her ilanın "Neden?" açıklaması var.'),
      ),
    ),
  );
  el.hidden = false;
}

export function renderReference(el: HTMLElement, s: SearchSnapshot, onBack: (() => void) | null): void {
  const r = s.reference;
  // Rebuilt only when it changes: a new image element on every update would flicker.
  const signature = JSON.stringify([r.title, r.brand?.display, r.productType?.id, r.color?.raw, s.request.imageUrl, onBack !== null]);
  if (el.dataset['signature'] === signature && !el.hidden) return;
  el.dataset['signature'] = signature;
  const storage = r.attributes.storageGb;
  const facts = [
    r.productType?.label,
    r.brand?.display,
    storage ? (storage >= 1024 ? `${storage / 1024} TB` : `${storage} GB`) : null,
    r.attributes.dimensions ? `${decimal(r.attributes.dimensions)} cm` : null,
    r.color?.raw,
    WARRANTY_BADGE[r.warranty]?.[0],
    CONDITION_BADGE[r.condition]?.[0],
  ].filter((fact): fact is string => Boolean(fact));
  el.replaceChildren(
    thumb(s.request.imageUrl),
    h(
      'div',
      {},
      small('Aranan ürün', 'strong'),
      h('h1', {}, r.title),
      h('div', { class: 'badges' }, ...facts.map((fact) => badge(fact))),
      onBack && button('k-button k-dense', 'Modellere Dön', onBack, 'back'),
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

export function renderProgress(el: HTMLElement, s: SearchSnapshot, extras: ProgressExtras): void {
  // An aggregator is asked only to find stores' offers: the owner sees the stores alone.
  const shown = s.sources.filter((x) => !x.background);
  const active = shown.filter((x) => x.state !== 'disabled');
  const finished = active.filter((x) => x.state !== 'waiting' && x.state !== 'running').length;
  const [from, to] = PHASE_SHARE[s.phase];
  const share = s.phase === 'search' && active.length ? from + (to - from) * (finished / active.length) : from;
  const running = s.phase !== 'done';

  if (!el.firstElementChild) {
    el.append(
      h('div', { class: 'progress-head small' }, h('span', { role: 'status' }), h('span')),
      h('div', { class: 'k-progress', role: 'progressbar', 'aria-label': 'Arama' }),
      h('ul', { class: 'badges' }),
    );
  }
  const [head, bar, sources, warned] = Array.from(el.children) as [HTMLElement, HTMLElement, HTMLElement, HTMLElement?];
  setText(head.firstElementChild!, `${PHASE_LABEL[s.phase]}${running ? '…' : ''}`);
  setText(head.lastElementChild!, running ? `${finished} / ${active.length} kaynak` : '');
  bar.style.setProperty('--k-value', String(share));
  bar.setAttribute('aria-valuenow', String(Math.round(share * 100)));

  const broken = shown.filter((x) => extras.broken.includes(x.id)).map((x) => x.name).join(', ');
  if (broken && warned?.dataset['signature'] !== broken) {
    const warning = notice(`${broken} son 3 aramada sayfayı açtı ama sonuç okuyamadı. Sayfa yapısı değişmiş olabilir.`, 'warning', button('k-button k-dense', 'Tanılama Kaydı Al', extras.onCapture, 'download'));
    warning.dataset['signature'] = broken;
    warned?.remove();
    el.append(warning);
  } else if (!broken) warned?.remove();

  // One chip per source, changed only when its state or count changes (its icon pops once then).
  const chips = shown.map((src) => {
    const signature = `${src.state}|${src.count}`;
    let chip = sources.querySelector<HTMLElement>(`[data-source="${src.id}"]`);
    if (chip?.dataset['signature'] === signature) return chip;
    const changed = chip ? ' changed' : '';
    chip ??= h('li', { 'data-source': src.id });
    chip.dataset['signature'] = signature;
    chip.className = `k-badge source ${src.state}${changed}`;
    chip.title = `${src.name}: ${STATE_LABEL[src.state]}${src.detail ? ` (${src.detail})` : ''}${src.experimental ? ' · deneysel okuyucu' : ''}`;
    chip.setAttribute('aria-label', src.state === 'ok' ? `${chip.title}, ${src.count} ilan` : chip.title);
    chip.replaceChildren(icon(STATE_ICON[src.state]), src.name, src.state === 'ok' ? ` ${src.count}` : '');
    return chip;
  });
  reconcile(sources, chips);
  el.hidden = false;
}

/** A line that says what it said before is left alone: a live region would read it again. */
function setText(el: Element, text: string): void {
  if (el.textContent !== text) el.textContent = text;
}

let shownBest: number | null = null;

/** Counts a figure up (or down) to its new value, as the family's figures do. */
function countTo(el: HTMLElement, from: number | null, to: number): void {
  const show = (value: number) => {
    el.textContent = formatPrice(value).replace(' TL', '');
  };
  if (from === null || from === to || still()) {
    show(to);
    return;
  }
  const start = performance.now();
  const length = ms('--motion-figure');
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / length);
    show(t < 1 ? Math.round(from + (to - from) * (1 - (1 - t) ** 3)) : to);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

const shortDate = (at: number): string => new Date(at).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' });

/** "Bu fiyat iyi mi?": the price against the owner's earlier searches and the store's own badge. */
function priceVerdict(best: ScoredOffer, history: readonly PricePoint[]): HTMLElement | null {
  const price = best.netPrice;
  const line = (tone: string, ic: IconName, text: string) => h('p', { class: `line small ${tone}` }, icon(ic), h('span', {}, text));
  const storeBadge = best.offer.tags?.find((t) => /düşük fiyat/i.test(t));
  const earlier = history.filter((p) => Date.now() - p.at > 36e5);
  if (price === null || !earlier.length) return storeBadge ? line('good', 'check', storeBadge) : null;
  const lowest = earlier.reduce((a, b) => (b.best < a.best ? b : a), earlier[0] as PricePoint);
  const average = earlier.reduce((s, p) => s + p.best, 0) / earlier.length;
  const diff = (price - lowest.best) / lowest.best;
  if (price <= lowest.best) {
    return line('good', 'check', `Takip ettiğin en düşük fiyat (önceki en düşük ${formatPrice(lowest.best)}, ${shortDate(lowest.at)})`);
  }
  if (price < average) {
    return line('', 'info', `Ortalamanın altında; en düşüğü ${formatPrice(lowest.best)} (${shortDate(lowest.at)}), %${Math.round(diff * 100)} yukarıda`);
  }
  return line('warn', 'alert', `Önceki aramalardan pahalı: en düşüğü ${formatPrice(lowest.best)} (${shortDate(lowest.at)}), %${Math.round(diff * 100)} yukarıda. Takibe alıp bekleyebilirsin.`);
}

function sparkline(points: readonly PricePoint[], current: number): SVGSVGElement | null {
  const values = [...points.map((p) => p.best), current];
  if (values.length < 3) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 120;
  const hgt = 28;
  const d = values.map((v, i) => `${i ? 'L' : 'M'}${((i / (values.length - 1)) * w).toFixed(1)},${(hgt - 3 - ((v - min) / span) * (hgt - 6)).toFixed(1)}`).join(' ');
  const said = `Son ${values.length} ölçüm: en düşük ${formatPrice(min)}, en yüksek ${formatPrice(max)}`;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [name, value] of Object.entries({ viewBox: `0 0 ${w} ${hgt}`, class: 'spark', role: 'img', 'aria-label': said })) svg.setAttribute(name, value);
  const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
  title.textContent = said;
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  svg.append(title, path);
  return svg;
}

export function renderHero(el: HTMLElement, results: readonly ScoredOffer[], done: boolean, extras: HeroExtras): void {
  const pool = quotable(results);
  const best = pool[0];
  if (!best || best.netPrice === null) {
    // With nothing listed, "look at similar listings" points at an empty list.
    el.hidden = !done || !results.some(listed);
    if (el.dataset['signature'] !== 'empty') {
      el.dataset['signature'] = 'empty';
      el.replaceChildren(small('En uygun', 'strong'), h('p', {}, 'Aynı ürün bulunamadı. Benzer ilanlara göz at.'));
    }
    shownBest = null;
    return;
  }
  const price = best.netPrice;
  const same = pool.some((s) => s.match.band === 'same');
  const signature = JSON.stringify([best.offer.id, price, pool.length, same, extras.history.length, extras.tracked, extras.inBasket, done]);
  if (el.dataset['signature'] === signature && !el.hidden) return;
  el.dataset['signature'] = signature;
  const saving = Math.max(...pool.map((s) => s.netPrice as number)) - price;
  const href = safeUrl(best.offer.url);
  const figure = h('span');
  const kept = (on: boolean, off: string, now: string, ic: IconName, onClick: () => void) => button('k-button', on ? now : off, onClick, on ? 'check' : ic, { 'aria-pressed': String(on) });
  const children: (HTMLElement | null)[] = [
    small(same ? 'Sana maliyeti · aynı ürün' : 'En yakın seçenek · benzer', 'strong', 'sparkle'),
    h('div', { class: 'hero-price' }, h('p', { class: 'amount' }, figure, h('small', {}, 'TL')), sparkline(extras.history, price)),
    h('p', {}, [best.offer.seller, best.offer.sellerCount === null ? best.offer.sourceName : null].filter(Boolean).join(' · ')),
    best.cost?.notes.length ? small(best.cost.notes.join(' · ')) : null,
    priceVerdict(best, extras.history),
    h(
      'div',
      { class: 'badges' },
      saving > 0 ? badge(`En pahalıdan ${formatPrice(saving)} ucuz`, 'success') : null,
      badge(`${pool.length} teklif`),
      extras.installment ? badge(extras.installment) : null,
    ),
    h(
      'div',
      { class: 'wrap' },
      href ? h('a', { class: 'k-button k-primary', href, target: '_blank', rel: 'noopener noreferrer' }, h('span', {}, 'Mağazaya Git'), icon('external')) : null,
      kept(extras.tracked, 'Takip Et', 'Takipte', 'bell', extras.onTrack),
      kept(extras.inBasket, 'Sepete Ekle', 'Sepette', 'cart', extras.onBasket),
    ),
  ];
  redraw(el, () => el.replaceChildren(...children.filter((c) => c !== null)));
  countTo(figure, shownBest, price);
  shownBest = price;
  el.hidden = false;
}

const WARRANTIES: readonly [Filters['warranty'], string][] = [['all', 'Tümü'], ['no-importer', 'İthalatçısız'], ['official', 'Yalnız resmi']];

/** Built once: each control keeps what was chosen, so the keyboard stays where it is. */
export function renderFilters(el: HTMLElement, filters: Filters, onChange: (f: Filters) => void): void {
  let chosen = filters;
  const change = (part: Partial<Filters>) => onChange((chosen = { ...chosen, ...part }));
  el.replaceChildren(
    small('Garanti', 'strong'),
    radios('k-segmented', '', 'Garanti', WARRANTIES, filters.warranty, (warranty) => change({ warranty })),
    h(
      'div',
      { class: 'wrap' },
      toggle('Sponsorluları Gizle', filters.hideSponsored, (hideSponsored) => change({ hideSponsored })),
      toggle('Yalnız Sıfır', filters.onlyNew, (onlyNew) => change({ onlyNew })),
    ),
  );
}

/** Left alone where it already waits: its first moments are unseen, and would start over with every update. */
export function renderSkeleton(el: HTMLElement): void {
  if (el.querySelector('.k-skeleton')) return;
  const card = () => h('div', { class: 'k-skeleton', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
  el.replaceChildren(h('div', {}, card(), card(), card()));
}

/**
 * Typed text: the models the stores sell under it, most stores first; one opens that model's exact search.
 * `partial` rows come from the offers found so far (or from a search that stopped): they may still change, so
 * no count is claimed for them.
 */
export function renderModels(el: HTMLElement, s: SearchSnapshot, rows: readonly ModelRow[], partial: boolean, onPick: (row: ModelRow) => void): void {
  if (partial && !rows.length && s.phase !== 'done') {
    el.dataset['signature'] = 'waiting';
    renderSkeleton(el);
    return;
  }
  const signature = `${partial ? 'partial' : 'final'}|${rows.map((r) => `${r.representative.offer.id}:${r.cheapest.netPrice}`).join('|') || 'none'}`;
  if (el.dataset['signature'] === signature) return;
  el.dataset['signature'] = signature;
  if (!rows.length) {
    el.replaceChildren(emptyState('search', 'Bu yazıyla satılan bir model bulamadım. Daha belirgin yaz: ürünün türünü ("buharlı temizleyici") ya da markasını ve modelini ("Karcher SC 3").'));
    return;
  }
  const row = (r: ModelRow) => {
    const pick = h(
      'button',
      { type: 'button', class: 'k-row model' },
      thumb(r.representative.offer.imageUrl ?? r.cheapest.offer.imageUrl),
      h('span', {}, r.title, h('small', {}, `${r.stores} mağazada · ${r.offers} ilan`)),
      h('b', {}, h('small', {}, 'en ucuz'), formatPrice(r.cheapest.netPrice)),
    );
    pick.addEventListener('click', () => onPick(r));
    return h('li', {}, pick);
  };
  redraw(el, () =>
    el.replaceChildren(
      h(
        'section',
        {},
        h(
          'div',
          { class: 'group-head' },
          h('h2', {}, 'Bulunan modeller'),
          partial ? null : h('span', { class: 'small strong' }, rows.length),
          small(partial && s.phase !== 'done' ? `${PHASE_LABEL[s.phase]}… Liste değişebilir; birine dokunabilirsin.` : 'En çok mağazada satılanlar üstte. Birine dokun, o modelin bütün fiyatlarını arayayım.'),
        ),
        h('div', { class: 'k-pane' }, h('ul', { class: 'k-rows' }, ...rows.map(row))),
      ),
    ),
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

interface Group {
  readonly el: HTMLElement;
  readonly count: HTMLElement;
  readonly list: HTMLElement;
}

/** A group's heading and list, made once so that a render moves only what changed. */
const made = new Map<string, Group>();
function groupOf(title: string, hint: string): Group {
  const kept = made.get(title);
  if (kept) return kept;
  const count = h('span', { class: 'small strong' });
  const list = h('ul', { class: 'k-rows' });
  const el = h('section', {}, h('div', { class: 'group-head' }, h('h2', {}, title), count, small(hint)), h('div', { class: 'k-pane' }, list));
  const group = { el, count, list };
  made.set(title, group);
  return group;
}

interface ResultsExtras {
  /** What the list says when it is empty, and whether the owner's own filter emptied it. */
  readonly empty: string;
  readonly filtered: boolean;
  readonly memberships: Memberships;
  readonly onMore: () => void;
  readonly actions: CardActions;
}

export function renderResults(el: HTMLElement, results: readonly ScoredOffer[], done: boolean, extras: ResultsExtras): void {
  delete el.dataset['signature'];
  const groups = GROUPS.map((g) => ({ ...g, offers: results.filter((s) => g.bands.includes(s.match.band)) })).filter((g) => g.offers.length);
  const all = groups.flatMap((g) => g.offers);
  if (all.length === 0) {
    if (!done && results.length === 0) renderSkeleton(el);
    else if (!done) el.replaceChildren(small('Sonuçlar geliyor…'));
    else el.replaceChildren(extras.filtered ? small(extras.empty) : emptyState('search', extras.empty));
    return;
  }
  // A card that moves takes the keyboard with it.
  redraw(document.activeElement?.closest<HTMLElement>('.offer') ?? el, () => placeCards(el, groups, all, results, done, extras));
}

function placeCards(
  el: HTMLElement,
  groups: readonly { readonly title: string; readonly hint: string; readonly offers: readonly ScoredOffer[] }[],
  all: readonly ScoredOffer[],
  results: readonly ScoredOffer[],
  done: boolean,
  { memberships, onMore, actions }: ResultsExtras,
): void {
  const list = new Set(all.slice(0, shown));

  // FLIP: remember where the visible cards are, in whichever group, place them, then slide them from there.
  const before = still() ? [] : Array.from(el.querySelectorAll<HTMLElement>('.offer'), (card) => [card, card.getBoundingClientRect().top] as const);

  let fresh = 0;
  const card = (s: ScoredOffer): HTMLElement => {
    const signature = JSON.stringify([s.match.band, s.netPrice, s.offer.price, s.offer.verified, s.offer.inStock, s.offer.title, s.match.reasons.map((r) => r.text), s.offer.imageUrl, actions.verdictOf(s), actions.isCompared(s.offer.id)]);
    const cached = cards.get(s.offer.id);
    if (cached && cached.signature === signature) return cached.el;
    if (cached) {
      updateCard(cached.el, s, memberships, actions);
      cached.signature = signature;
      return cached.el;
    }
    const added = offerCard(s, memberships, actions);
    added.classList.add('enter');
    added.style.setProperty('--delay', `${Math.min(fresh++ * 35, 350)}ms`);
    added.addEventListener('animationend', () => added.classList.remove('enter'), { once: true });
    cards.set(s.offer.id, { el: added, signature });
    return added;
  };
  const nodes = groups.flatMap((g) => {
    const offers = g.offers.filter((s) => list.has(s));
    if (!offers.length) return [];
    const group = groupOf(g.title, g.hint);
    setText(group.count, String(g.offers.length));
    reconcile(group.list, offers.map(card));
    return [group.el];
  });

  const more =
    all.length > list.size
      ? button('k-button', `${all.length - list.size} Sonuç Daha Göster`, () => {
          shown += PAGE;
          onMore();
        })
      : null;
  // The owner sees that far results were left out, not the results.
  const hidden = results.filter((s) => s.match.band === 'unrelated').length;
  const note = done && hidden && !more ? small(`Başka ürün, parça ya da aksesuar olan ${hidden} ilan gösterilmiyor.`) : null;
  reconcile(el, [...nodes, ...(more ? [more] : []), ...(note ? [note] : [])]);

  const move = { duration: ms('--motion-standard'), easing: token('--motion-web-ease') };
  for (const [node, top] of before) {
    const delta = node.isConnected ? top - node.getBoundingClientRect().top : 0;
    if (Math.abs(delta) >= 2) node.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], move);
  }
}

/** Refreshes a card's content, keeping its image and an open "Neden?". */
function updateCard(el: HTMLElement, s: ScoredOffer, memberships: Memberships, actions: CardActions): void {
  const next = offerCard(s, memberships, actions);
  next.querySelector('details')!.open = el.querySelector('details')!.open;
  const oldThumb = el.querySelector('.thumb')!;
  const newThumb = next.querySelector('.thumb')!;
  if (oldThumb.querySelector('img')?.getAttribute('src') === newThumb.querySelector('img')?.getAttribute('src')) newThumb.replaceWith(oldThumb);
  el.replaceChildren(...Array.from(next.childNodes));
}

function hasMembership(program: string | null, m: Memberships): boolean {
  if (!program) return false;
  if (/plus/i.test(program)) return m.trendyolPlus;
  if (/premium/i.test(program)) return m.hepsiburadaPremium;
  if (/prime/i.test(program)) return m.amazonPrime;
  return false;
}

function offerCard(s: ScoredOffer, memberships: Memberships, actions: CardActions): HTMLElement {
  const o = s.offer;
  const href = safeUrl(o.url);
  const cost = s.cost;
  const badges: Parameters<typeof badge>[] = [];
  const w = WARRANTY_BADGE[s.identity.warranty];
  if (w) badges.push([...w, 'shield']);
  const c = CONDITION_BADGE[s.identity.condition];
  if (c) badges.push(c);
  if (s.identity.sponsored) badges.push(['Sponsorlu']);
  if (o.verified) badges.push(['Mağazada doğrulandı', 'success', 'check']);
  if (o.inStock === false) badges.push(['Stokta yok', 'error']);
  for (const tag of (o.tags ?? []).slice(0, 2)) badges.push([tag, /düşük fiyat|resmi/i.test(tag) ? 'success' : null, /taksit/i.test(tag) ? 'tag' : null]);
  // An option the listing leaves out: still the product, but not sure enough to be its price (docs/MATCHING.md §4).
  if (s.match.band === 'same') for (const r of s.match.reasons.filter((x) => x.code.endsWith('-unstated'))) badges.push([r.text, 'warning']);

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
  const verdict = actions.verdictOf(s);
  const chip = (label: string, said: string, ic: IconName, on: boolean, onClick: () => void) => button('k-chip', label, onClick, ic, { 'aria-pressed': String(on), 'aria-label': `${label}: ${said}`, title: said });
  const judge = (value: Verdict, label: string, said: string, ic: IconName) => chip(label, said, ic, verdict === value, () => actions.onVerdict(s, verdict === value ? null : value));
  const compared = actions.isCompared(o.id);

  return h(
    'li',
    { class: 'offer' },
    thumb(o.imageUrl),
    h(
      'div',
      { class: 'offer-body' },
      h('p', { class: 'price' }, formatPrice(shownPrice), cost && listPrice !== null && cost.price !== listPrice ? h('s', {}, formatPrice(listPrice)) : null),
      sub && small(sub, '', 'truck'),
      !cost?.program && hasMember ? small(`${o.memberProgram} ile ${formatPrice(o.memberPrice)}`) : null,
      href ? h('a', { class: 'link', href, target: '_blank', rel: 'noopener noreferrer' }, o.title) : h('p', {}, o.title),
      difference && small(difference, 'warn'),
      small(meta, '', 'store'),
      badges.length ? h('div', { class: 'badges' }, ...badges.map((b) => badge(...b))) : null,
    ),
    h(
      'div',
      { class: 'offer-foot wrap' },
      h(
        'details',
        { class: 'why' },
        h('summary', {}, 'Neden?', icon('chevron')),
        h('ul', {}, ...s.match.reasons.map((r) => h('li', { class: `line small ${r.tone}` }, icon(r.tone === 'good' ? 'check' : r.tone === 'bad' ? 'minus' : 'info'), h('span', {}, r.text)))),
      ),
      h(
        'div',
        { class: 'wrap' },
        judge('same', 'Aynı', 'bu ilan aradığım ürünün aynısı', 'check'),
        judge('different', 'Farklı', 'bu ilan başka bir ürün', 'x'),
        chip('Karşılaştır', 'öbür seçtiklerinle yan yana koy', compared ? 'check' : 'plus', compared, () => actions.onCompare(s, !compared)),
      ),
    ),
  );
}
