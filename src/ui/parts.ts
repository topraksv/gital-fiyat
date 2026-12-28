import { h } from './dom.ts';
import { icon, type IconName } from './icons.ts';

/** The kit's parts (`parts.css`) as this panel builds them. */

type Attrs = Parameters<typeof h>[1];

const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const ms = (name: string): number => parseFloat(token(name));
export const still = (): boolean => token('--k-still') === '1';

export function button(kind: string, label: string, onClick: () => void, ic: IconName | null = null, attrs: Attrs = {}): HTMLButtonElement {
  const el = h('button', { type: 'button', class: kind, ...attrs }, ic && icon(ic), h('span', {}, label));
  el.addEventListener('click', onClick);
  return el;
}

/** A button whose work is waited for: it turns while `run` goes, and wears the tick for a while once that answers true. */
export function worker(kind: string, label: string, run: () => Promise<boolean>, ic: IconName): HTMLButtonElement {
  const el = button(kind, label, () => {
    // The kit shuts the pointer out meanwhile; a key would still press it.
    if (el.matches('[aria-busy="true"], [data-done]')) return;
    el.setAttribute('aria-busy', 'true');
    void run()
      .then((worked) => {
        if (!worked) return;
        el.dataset['done'] = '';
        setTimeout(() => delete el.dataset['done'], ms('--button-work-done-hold'));
      })
      .finally(() => el.setAttribute('aria-busy', 'false'));
  }, ic, { 'aria-busy': 'false' });
  return el;
}

/** Takes a part off the page once what it plays is over. */
const removeAfter = (el: HTMLElement, playing: readonly Animation[]): void => void Promise.allSettled(playing.map((a) => a.finished)).then(() => el.remove());

/** The light a press leaves on a button, at the pointer. */
export function light(el: HTMLElement, x: number, y: number): void {
  const box = el.getBoundingClientRect();
  const spot = h('i', { class: 'k-light' });
  spot.style.setProperty('--k-x', `${x - box.left - el.clientLeft}px`);
  spot.style.setProperty('--k-y', `${y - box.top - el.clientTop}px`);
  el.append(spot);
  removeAfter(spot, spot.getAnimations({ subtree: true }));
}

/** One choice of a few: Tab stops at the chosen one, and the arrows move the choice. */
export function radios<T extends string>(kind: string, item: string, label: string, options: readonly (readonly [T, ...(Node | string)[]])[], chosen: T, onPick: (value: T, el: HTMLElement) => void): HTMLElement {
  const items = options.map(([, ...shown]) => h('button', { type: 'button', role: 'radio', class: item }, ...shown));
  let at = options.findIndex(([value]) => value === chosen);
  const mark = () =>
    items.forEach((el, i) => {
      el.setAttribute('aria-checked', String(i === at));
      el.tabIndex = i === at ? 0 : -1;
    });
  const pick = (next: number) => {
    at = next;
    mark();
    onPick(options[at]![0], items[at]!);
  };
  items.forEach((el, i) => el.addEventListener('click', () => pick(i)));
  mark();
  const group = h('div', { class: kind, role: 'radiogroup', 'aria-label': label }, ...items);
  group.addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    pick((at + step + items.length) % items.length);
    items[at]!.focus();
  });
  return group;
}

/** A filter or a reminder that is on or off; the tick shows with it, so the state is not colour alone. */
export function toggle(label: string, on: boolean, onToggle: (on: boolean) => void): HTMLButtonElement {
  const el = button('k-chip toggle', label, () => {
    const next = el.getAttribute('aria-pressed') !== 'true';
    el.setAttribute('aria-pressed', String(next));
    onToggle(next);
  }, 'check', { 'aria-pressed': String(on) });
  return el;
}

/** What the panel answers in place. On a card of its own: on the bare ground its words fall under the contrast floor. */
export function notice(text: string, tone: 'error' | 'warning' | null = null, action: HTMLElement | null = null): HTMLElement {
  const said = h('div', { class: 'k-notice', role: tone === 'error' ? 'alert' : 'status', 'data-tone': tone }, icon(tone ? 'alert' : 'info'), h('span', {}, text), action);
  return h('div', { class: 'notice k-pane' }, said);
}

/** Nothing to list: the first sentence is the heading, the rest says what to do. */
export function emptyState(ic: IconName, text: string): HTMLElement {
  const [, title = text, hint = null] = /^(.+?)\.(?: (.+))?$/.exec(text) ?? [];
  return h('div', { class: 'k-empty' }, h('span', {}, icon(ic)), h('h2', {}, title), hint && h('p', {}, hint));
}

/** Closes the bar that puts a thing back. One for each: of two, the older would put it back over the newer. */
const undoOf = new Map<string, () => void>();

/**
 * Says over the foot what was just done, and leaves by itself; with `undo` it waits longer and takes it back. The
 * bar's own line keeps the time and stops under a pointer (`parts.css`); where motion is off there is no line, so the
 * seconds are counted here and shown. `of` names what `undo` puts back.
 */
export function say(pile: HTMLElement, text: string, undo: (() => Promise<void>) | null = null, of = ''): void {
  const hold = undo ? '--motion-undo-hold' : '--motion-notice-hold';
  const left = undo && still() ? h('small', { 'aria-hidden': 'true' }) : null;
  const leave = () => {
    clearInterval(clock);
    bar.dataset['leaving'] = '';
    removeAfter(bar, bar.getAnimations());
  };
  const bar = h('div', { class: 'k-undo' }, h('span', {}, text), left, undo && button('k-button', 'Geri Al', () => {
    leave();
    void undo();
  }));
  bar.style.setProperty('--k-left', `var(${hold})`);
  bar.addEventListener('animationend', (e) => e.animationName === 'k-drain' && leave());
  let seconds = Math.ceil(ms(hold) / 1000);
  const count = () => {
    if (left) left.textContent = `${seconds} sn`;
  };
  const clock = still()
    ? setInterval(() => {
        if (bar.matches(':hover, :focus-within')) return;
        seconds -= 1;
        count();
        if (seconds <= 0) leave();
      }, 1000)
    : undefined;
  count();
  if (undo) {
    undoOf.get(of)?.();
    undoOf.set(of, leave);
  }
  pile.append(bar);
}

const controls = (root: HTMLElement): HTMLElement[] => Array.from(root.querySelectorAll<HTMLElement>('h1, a, button, input, summary'));

/**
 * Draws `root` again and gives the keyboard back the control it stood on, which the drawing replaced. In a list that is
 * the same row's; with that row gone the next one's, or the one's before it, and with no row left the heading.
 */
export function redraw(root: HTMLElement, draw: () => void): void {
  const held = document.activeElement as HTMLElement;
  const row = held?.closest<HTMLElement>('[data-id]');
  const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-id]'));
  const near = row ? [...rows.slice(rows.indexOf(row)), ...rows.slice(0, rows.indexOf(row)).reverse()] : [];
  const at = controls(row ?? root).indexOf(held);
  // From the row's end: the store's link, which stands before the others, is not in every row.
  const place = row ? at - controls(row).length : at;
  draw();
  if (at < 0 || root.contains(document.activeElement)) return;
  const now = near.map((one) => root.querySelector<HTMLElement>(`[data-id="${CSS.escape(one.dataset['id']!)}"]`)).find(Boolean);
  (row && !now ? root.querySelector('h1') : controls(now ?? root).at(place))?.focus({ preventScroll: true });
}

/** Slides each node from the top it had to where it stands now. */
export function slide(before: readonly (readonly [HTMLElement, number])[]): void {
  const move = { duration: ms('--motion-standard'), easing: token('--motion-web-ease') };
  for (const [node, top] of before) {
    const delta = node.isConnected ? top - node.getBoundingClientRect().top : 0;
    if (Math.abs(delta) >= 2) node.animate([{ transform: `translateY(${delta}px)` }, { transform: 'none' }], move);
  }
}

/**
 * Draws a list again after `items` changed. A row that is no longer one of them fades first, where it stands; then what
 * was under it closes the gap. Every row is a new element at each drawing, so `data-id` says which is which.
 */
export function closeGap(root: HTMLElement, items: readonly { readonly id: string }[], draw: () => void): void {
  const places = () => new Map(Array.from(root.querySelectorAll<HTMLElement>('[data-id]'), (row) => [row.dataset['id'], [row, row.getBoundingClientRect()] as const]));
  const gone = [...places()].filter(([id]) => !items.some((x) => x.id === id));
  if (still() || !gone.length) return draw();
  for (const [, [row]] of gone) {
    // The focus waits in its row for the drawing to take it on (`redraw`).
    row.inert = !row.contains(document.activeElement);
    row.dataset['leaving'] = '';
  }
  setTimeout(() => {
    const before = places();
    draw();
    const after = places();
    const moved = [...after].flatMap(([id, [row]]) => (before.has(id) ? [[row, before.get(id)![1].top] as const] : []));
    const last = [...after.values()].at(-1);
    if (last) {
      // What follows the list goes up with its foot.
      const by = [...before.values()].at(-1)![1].bottom - last[1].bottom;
      for (let next = last[0].closest('.k-pane')!.nextElementSibling; next; next = next.nextElementSibling) moved.push([next as HTMLElement, next.getBoundingClientRect().top + by]);
    }
    slide(moved);
  }, ms('--motion-feedback'));
}
