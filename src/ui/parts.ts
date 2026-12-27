import { h } from './dom.ts';
import { icon, type IconName } from './icons.ts';

/** The kit's parts (`parts.css`) as this panel builds them. */

type Attrs = Parameters<typeof h>[1];

export const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const ms = (name: string): number => parseFloat(token(name));
export const still = (): boolean => token('--k-still') === '1';

export function button(kind: string, label: string, onClick: () => void, ic: IconName | null = null, attrs: Attrs = {}): HTMLButtonElement {
  const el = h('button', { type: 'button', class: kind, ...attrs }, ic && icon(ic), h('span', {}, label));
  el.addEventListener('click', onClick);
  return el;
}

/** One choice of a few: Tab stops at the chosen one, and the arrows move the choice. */
export function radios<T extends string>(kind: string, item: string, label: string, options: readonly (readonly [T, ...(Node | string)[]])[], chosen: T, onPick: (value: T) => void): HTMLElement {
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
    onPick(options[at]![0]);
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

/**
 * Says over the foot what was just done, and leaves by itself; with `undo` it waits longer and takes it back. The
 * bar's own line keeps the time and stops under a pointer (`parts.css`); where motion is off there is no line, so the
 * seconds are counted here and shown.
 */
export function say(pile: HTMLElement, text: string, undo: (() => Promise<void>) | null = null): void {
  const hold = undo ? '--motion-undo-hold' : '--motion-notice-hold';
  const left = undo && still() ? h('small', { 'aria-hidden': 'true' }) : null;
  const leave = () => {
    clearInterval(clock);
    bar.dataset['leaving'] = '';
    void Promise.allSettled(bar.getAnimations().map((a) => a.finished)).then(() => bar.remove());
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
  pile.append(bar);
}

/** Draws `root` again and gives the keyboard back the control it stood on, which the drawing replaced. */
export function redraw(root: HTMLElement, draw: () => void): void {
  const controls = () => Array.from(root.querySelectorAll<HTMLElement>('a, button, input, summary'));
  const at = controls().indexOf(document.activeElement as HTMLElement);
  draw();
  if (at >= 0 && !root.contains(document.activeElement)) controls()[at]?.focus({ preventScroll: true });
}
