import type { Message, ReadProductResponse, StartSearchResponse } from '../services/messages.ts';
import { readProductFromDocument } from '../sources/product-reader.ts';

chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
  if (message.type !== 'read-product') return false;
  const product = readProductFromDocument(document, location.href);
  sendResponse({ listing: product?.listing ?? null, imageUrl: product?.image ?? null, pageUrl: location.href } satisfies ReadProductResponse);
  return false;
});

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
  style.textContent = `
    .wrap { display:flex; align-items:center; gap:6px; font:600 13px/1 system-ui,-apple-system,"Segoe UI",sans-serif;
      animation: in .42s cubic-bezier(.22,1,.36,1) both; }
    @keyframes in { from { opacity:0; transform: translateY(10px) scale(.96); } to { opacity:1; transform:none; } }
    button { border:0; cursor:pointer; border-radius:999px; box-shadow:0 6px 22px rgba(9,7,6,.45); }
    .go { display:flex; align-items:center; gap:8px; background:#191512; color:#F2ECE6; padding:6px 14px 6px 6px;
      border:1px solid #473D36; transition: transform .17s cubic-bezier(.22,1,.36,1), background .17s; }
    .go:hover { background:#27211D; transform: translateY(-1px); }
    .go img { width:26px; height:26px; border-radius:50%; background:#F0ECE6; padding:2px; }
    .x { background:#191512; color:#BEB2A8; width:24px; height:24px; padding:0; font-size:14px; border:1px solid #473D36; }
    .toast { position:absolute; right:0; bottom:48px; width:270px; background:#191512; color:#E5DDD6; padding:10px 12px;
      border:1px solid #473D36; border-radius:10px; font:400 12px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;
      box-shadow:0 6px 22px rgba(9,7,6,.45); animation: in .22s ease both; }
    @media (prefers-reduced-motion: reduce) { .wrap, .toast { animation: none; } .go { transition: none; } }`;
  const wrap = document.createElement('div');
  wrap.className = 'wrap';
  const go = document.createElement('button');
  go.className = 'go';
  go.title = 'Bu ürünü diğer mağazalarda ara';
  const logo = document.createElement('img');
  logo.src = chrome.runtime.getURL('icons/mark-48.png');
  logo.alt = '';
  const label = document.createElement('span');
  label.textContent = 'Uygun fiyatı bul';
  go.append(logo, label);
  go.addEventListener('click', () => void startSearch(root));
  const close = document.createElement('button');
  close.className = 'x';
  close.textContent = '×';
  close.title = 'Bu sayfada gizle';
  close.addEventListener('click', () => {
    dismissedUrl = location.href;
    hide();
  });
  wrap.append(go, close);
  root.append(style, wrap);
  document.documentElement.append(host);
}

function hide(): void {
  host?.remove();
  host = null;
}

async function startSearch(root: ShadowRoot): Promise<void> {
  const product = readProductFromDocument(document, location.href);
  if (!product) return;
  const message: Message = { type: 'start-search', listing: product.listing, imageUrl: product.image, pageUrl: location.href };
  const response = (await chrome.runtime.sendMessage(message)) as StartSearchResponse | undefined;
  if (response?.opened) return;
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = 'Arama hazır. Sonuçlar için araç çubuğundaki gital uygun fiyat simgesine tıkla.';
  root.append(toast);
  setTimeout(() => toast.remove(), 6000);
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
