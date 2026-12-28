import type { Message, ReadProductResponse, StartSearchResponse } from '../services/messages.ts';
import { readProductFromDocument } from '../sources/product-reader.ts';
import { h } from '../ui/dom.ts';
import { icon } from '../ui/icons.ts';

chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
  if (message.type !== 'read-product') return false;
  const product = readProductFromDocument(document, location.href);
  sendResponse({ listing: product?.listing ?? null, imageUrl: product?.image ?? null, pageUrl: location.href } satisfies ReadProductResponse);
  return false;
});

/**
 * The family's Amber written out, light and dark by the system: a shop's page has no kit stylesheet, and the content
 * script cannot read the look chosen in the panel. Solid, because glass over a shop's page would show the shop. Set
 * inside the root: on the host a shop's own rule for `*` that uses one of these names wins.
 */
const STYLE = `
  .wrap, .said { --surface:#FFFFFD; --text:#1B1F24; --quiet:#3D4550; --edge:#1422328E; --line:#1422321C; --mark:#A55335; }
  @media (prefers-color-scheme: dark) {
    .wrap, .said { --surface:#1B2127; --text:#F2F4F6; --quiet:#C2C9D1; --edge:#FFFFFF67; --line:#FFFFFF1A; --mark:#D88967; }
  }
  .wrap { display:flex; align-items:center; font:600 15px/20px system-ui,-apple-system,"Segoe UI",sans-serif; }
  button { border:0; background:none; color:var(--text); font:inherit; cursor:pointer; }
  button:focus-visible { outline:0; }
  .go { display:flex; align-items:center; gap:8px; height:44px; padding:0 16px 0 9px; border-radius:22px; background:var(--surface); box-shadow:inset 0 0 0 1px var(--edge); }
  .go img { width:26px; height:26px; }
  .x { display:grid; place-items:center; width:44px; height:44px; padding:0; color:var(--quiet); }
  .x svg { box-sizing:border-box; width:34px; height:34px; padding:9.5px; border-radius:17px; background:var(--surface); box-shadow:inset 0 0 0 1px var(--edge); }
  .go:hover, .x:hover svg { background:linear-gradient(var(--line), var(--line)), var(--surface); }
  .go:focus-visible, .x:focus-visible svg { outline:2px solid var(--mark); outline-offset:2px; }
  .said { position:absolute; right:0; bottom:52px; box-sizing:border-box; width:270px; padding:12px; border-radius:16px; background:var(--surface); color:var(--text); box-shadow:inset 0 0 0 1px var(--edge); font:400 13px/18px system-ui,-apple-system,"Segoe UI",sans-serif; }
  .said:empty { display:none; }
  @media (prefers-reduced-motion: no-preference) {
    .wrap { animation:in .42s cubic-bezier(.22,1,.36,1); }
    .said { animation:in .22s cubic-bezier(.22,1,.36,1); }
    .go, .x svg { transition:transform .12s; }
    .go:active, .x:active svg { transform:scale(.97); }
  }
  @keyframes in { from { opacity:0; transform:translateY(10px); } }`;

let host: HTMLElement | null = null;
let checkedUrl = '';
let dismissedUrl = '';

/** Shows the button only on pages with a single product that has a price. */
function refresh(): void {
  const product = readProductFromDocument(document, location.href);
  if (product?.price && location.href !== dismissedUrl) show();
  else hide();
}

function show(): void {
  if (host) return;
  host = document.createElement('div');
  host.style.cssText = 'position:fixed;right:20px;bottom:20px;z-index:2147483646;';
  const root = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = STYLE;
  const said = h('div', { class: 'said', role: 'status' });
  const logo = h('img', { src: chrome.runtime.getURL('icons/mark-48.png'), alt: '' });
  const go = h('button', { type: 'button', class: 'go', title: 'Bu ürünü diğer mağazalarda ara' }, logo, h('span', {}, 'Uygun Fiyatı Bul'));
  go.addEventListener('click', () => void startSearch(said));
  const close = h('button', { type: 'button', class: 'x', 'aria-label': 'Bu sayfada gizle', title: 'Bu sayfada gizle' }, icon('x'));
  close.addEventListener('click', () => {
    dismissedUrl = location.href;
    hide();
  });
  root.append(style, h('div', { class: 'wrap' }, go, close), said);
  document.documentElement.append(host);
}

function hide(): void {
  host?.remove();
  host = null;
}

async function startSearch(said: HTMLElement): Promise<void> {
  const product = readProductFromDocument(document, location.href);
  if (!product) return;
  const message: Message = { type: 'start-search', listing: product.listing, imageUrl: product.image, pageUrl: location.href };
  const response = (await chrome.runtime.sendMessage(message)) as StartSearchResponse | undefined;
  if (response?.opened) return;
  said.textContent = 'Arama hazır. Sonuçlar için araç çubuğundaki gital uygun fiyat simgesine tıkla.';
  setTimeout(() => said.replaceChildren(), 6000);
}

// Many stores change the URL without reloading the page; re-check shortly after each change.
function onUrl(): void {
  if (location.href === checkedUrl) return;
  checkedUrl = location.href;
  hide();
  for (const delay of [300, 1500, 4000]) setTimeout(refresh, delay);
}
onUrl();
navigation.addEventListener('navigatesuccess', onUrl);
