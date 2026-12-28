import { PALETTE_IDS, THEMES, type Appearance, type PaletteId, type Theme } from '../data/appearance.ts';
import { CARD_PROGRAMS, type Memberships, type Settings } from '../data/settings.ts';
import { h } from './dom.ts';
import { pageHead } from './lists.ts';
import { button, notice, radios, worker } from './parts.ts';

/** The Settings screen: what makes a price the owner's first, the look after it, and what is rarely touched last. */

const THEME_NAME: Readonly<Record<Theme, string>> = { system: 'Sistem', light: 'Açık', dark: 'Koyu' };
const PALETTE_NAME: Readonly<Record<PaletteId, string>> = { clay: 'Amber', ocean: 'Petrol', sage: 'Adaçayı' };
const MEMBERSHIPS: readonly [keyof Memberships, string][] = [
  ['trendyolPlus', 'Trendyol Plus'],
  ['hepsiburadaPremium', 'Hepsiburada Premium'],
  ['amazonPrime', 'Amazon Prime'],
];
const ACCEPTED: readonly [keyof Settings['accept'], string][] = [
  ['ignoreColor', 'Renk farkı önemli değil'],
  ['ignoreSize', 'Beden, boy ve kesim farkı önemli değil'],
  ['acceptImporter', 'İthalatçı garantili olabilir'],
  ['acceptRefurbished', 'Yenilenmiş olabilir'],
];

interface SettingsShown {
  readonly settings: Settings;
  readonly look: Appearance;
  readonly sources: readonly { readonly id: string; readonly name: string; readonly experimental?: boolean | undefined }[];
  readonly verdicts: number;
  /** Under the browser's downloads: where a capture goes. */
  readonly folder: string;
}

interface SettingsActions {
  readonly onBack: () => void;
  readonly onChange: (settings: Settings) => void;
  /** `from` is the control a new theme or palette opens from. */
  readonly onLook: (chosen: Partial<Appearance>, from?: Element) => void;
  /** Each writes its files and answers where they are. */
  readonly onCapture: () => Promise<string>;
  readonly onExport: () => Promise<string>;
  readonly onBench: () => void;
}

const small = (text: string): HTMLElement => h('p', { class: 'small' }, text);
const pane = (...rows: HTMLElement[]): HTMLElement => h('div', { class: 'k-pane' }, h('div', { class: 'k-rows' }, ...rows));
const section = (title: string, ...children: (HTMLElement | null)[]): HTMLElement => h('section', {}, h('h2', { class: 'k-section' }, title), ...children);

function switchRow(label: string, on: boolean, detail: string | null = null): [HTMLElement, HTMLInputElement] {
  const box = h('input', { type: 'checkbox', role: 'switch', class: 'k-switch' });
  box.checked = on;
  return [h('label', { class: 'k-row' }, h('span', {}, label, detail && h('small', {}, detail)), box), box];
}

function checkCell(label: string, on: boolean, mark: string | null = null): [HTMLElement, HTMLInputElement] {
  const box = h('input', { type: 'checkbox', class: 'k-check' });
  box.checked = on;
  return [h('label', { class: 'check' }, box, h('span', {}, label, mark && h('span', { class: 'k-badge' }, mark))), box];
}

function numberRow(label: string, value: number, min: number, max: number): [HTMLElement, () => number] {
  const input = h('input', { type: 'number', min, max, value });
  return [
    h('label', { class: 'k-row' }, h('span', {}, label), h('span', { class: 'number k-field k-dense' }, input)),
    () => {
      const v = Math.min(max, Math.max(min, Math.round(Number(input.value) || 0)));
      input.value = String(v);
      return v;
    },
  ];
}

function lookSection(look: Appearance, onLook: SettingsActions['onLook']): HTMLElement {
  const swatch = (part: Readonly<Record<string, string>>) => h('span', { class: 'k-swatch', ...part }, h('i'), h('i'), h('i'), h('i'));
  const inScheme = (scheme: string) => swatch({ 'data-scheme': scheme });
  const themes = THEMES.map((theme) => [theme, ...(theme === 'system' ? ['light', 'dark'] : [theme]).map(inScheme), THEME_NAME[theme]] as const);
  const palettes = PALETTE_IDS.map((palette) => [palette, swatch({ 'data-palette': palette }), PALETTE_NAME[palette]] as const);
  const stopped = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [groundRow, ground] = switchRow('Canlı zemin', look.ground, stopped ? 'Sistemin hareket ayarı zemini durdurdu.' : null);
  const [flatRow, flat] = switchRow('Saydamlığı azalt', look.flat);
  ground.addEventListener('change', () => onLook({ ground: ground.checked }));
  flat.addEventListener('change', () => onLook({ flat: flat.checked }));
  // Where the system already draws every surface solid the switch would change nothing; what was chosen stays stored.
  const solid = matchMedia('(prefers-reduced-transparency: reduce)').matches;
  return section(
    'Görünüm',
    h(
      'div',
      { class: 'k-pane' },
      small('Tema'),
      radios('tiles', 'k-tile', 'Tema', themes, look.theme, (theme, el) => onLook({ theme }, el)),
      small('Renk Paleti'),
      radios('tiles', 'k-tile', 'Renk Paleti', palettes, look.palette, (palette, el) => onLook({ palette }, el)),
      h('div', { class: 'k-rows' }, groundRow, solid ? null : flatRow),
    ),
  );
}

export function renderSettings(el: HTMLElement, { settings, look, sources: all, verdicts, folder }: SettingsShown, a: SettingsActions): void {
  const members = MEMBERSHIPS.map(([key, label]) => [key, ...switchRow(label, settings.memberships[key])] as const);
  const cards = CARD_PROGRAMS.map((name) => [name, ...checkCell(name, settings.cards.includes(name))] as const);
  const accepted = ACCEPTED.map(([key, label]) => [key, ...switchRow(label, Boolean(settings.accept[key]))] as const);
  const sources = all.map((s) => [s.id, ...checkCell(s.name, !settings.disabledSources.includes(s.id), s.experimental ? 'deneysel' : null)] as const);
  const [queriesRow, queries] = numberRow('Kaynak başına sorgu', settings.queriesPerSource, 1, 3);
  const [verifyRow, verify] = numberRow('Mağazada doğrulanacak teklif', settings.verifyTop, 0, 10);
  const [expandRow, expand] = numberRow('Satıcıları ayrıca okunacak sayfa', settings.expandAggregates, 0, 5);
  const states = (rows: readonly (readonly [string, HTMLElement, HTMLInputElement])[]) => Object.fromEntries(rows.map(([key, , box]) => [key, box.checked]));
  const read = (): Settings => ({
    disabledSources: sources.filter(([, , box]) => !box.checked).map(([id]) => id),
    memberships: states(members) as unknown as Memberships,
    queriesPerSource: queries(),
    verifyTop: verify(),
    expandAggregates: expand(),
    cards: cards.filter(([, , box]) => box.checked).map(([name]) => name),
    accept: states(accepted),
  });
  // Every change is saved at once: there is no save button. A section listens for itself, so the look, which stands
  // between them and scores nothing, is heard by none of them.
  const saved = (one: HTMLElement): HTMLElement => {
    one.addEventListener('change', () => a.onChange(read()));
    return one;
  };
  const row = ([, one]: readonly [string, HTMLElement, HTMLInputElement]) => one;

  const answer = h('div');
  const work = (label: string, run: () => Promise<string>) =>
    worker('k-button', label, async () => {
      answer.replaceChildren(notice('Kaydediliyor…'));
      const text = await run().catch(() => null);
      answer.replaceChildren(text === null ? notice('Kaydedilemedi.', 'error') : notice(text));
      return text !== null;
    }, 'download');

  el.replaceChildren(
    ...pageHead('Ayarlar', a.onBack),
    h(
      'div',
      { class: 'settings' },
      saved(section('Üyelikler', pane(...members.map(row)), small('"Sana maliyeti" işaretli üyeliklerinin fiyatıyla hesaplanır; üyeliksiz fiyat kartta üstü çizili görünür.'))),
      saved(section('Kart programlarım', h('div', { class: 'k-pane grid' }, ...cards.map(row)), small('Yalnız program adı saklanır; kart numarası istenmez. Taksit üst sınırları BDDK kurallarına göre gösterilir.'))),
      saved(section('Kabul ettiklerim', pane(...accepted.map(row)), small('İşaretlediğin farklar puan düşürmez; teklif yine "Neden?" listesinde not olarak görünür.'))),
      lookSection(look, a.onLook),
      saved(section('Kaynaklar', h('div', { class: 'k-pane grid' }, ...sources.map(row)))),
      saved(section('Arama', pane(queriesRow, verifyRow, expandRow))),
      section(
        'Tanılama',
        h(
          'div',
          { class: 'k-pane stack' },
          work('Son Aramanın Sayfalarını Kaydet', a.onCapture),
          button('k-button', 'Test Modunu Aç', a.onBench, 'external'),
          work(`Düzeltmelerimi Dışa Aktar (${verdicts})`, a.onExport),
          answer,
        ),
        small(`Sayfalar yalnız bu bilgisayardaki İndirilenler/${folder} klasörüne kaydedilir; hiçbir yere gönderilmez.`),
      ),
    ),
  );
}
