/**
 * A page saved by the diagnostics capture leaves the browser as a file the owner shares and a test fixture
 * later carries; a signed-in store writes the shopper into its own page (Trendyol put the account's email
 * and district into its product page). Values of personal and session fields are emptied and any email
 * address is replaced, so what a reader parses stays and who was signed in does not.
 */

const PERSONAL_KEY =
  'e-?mail|first_?name|last_?name|full_?name|user_?name|phone(?:_?number)?|mobile|gsm|address|adres|birth_?date|' +
  'token|access_?token|refresh_?token|id_?token|session_?id|jwt|user_?id|customer_?id|user_customerid|member_?id';

/** `"email": "…"`, `'token': '…'`, `userId: 123`, `dl.user_customerid = '…'`: the key stays, the value is emptied. */
const PERSONAL_FIELD = new RegExp(`(["']?)\\b(${PERSONAL_KEY})\\1(\\s*[:=]\\s*)(?:"(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|\\d+)`, 'gi');
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

export function scrubPersonal(html: string): string {
  return html.replace(PERSONAL_FIELD, (_all, quote: string, key: string, colon: string) => `${quote}${key}${quote}${colon}""`).replace(EMAIL, 'gizli@ornek.com');
}
