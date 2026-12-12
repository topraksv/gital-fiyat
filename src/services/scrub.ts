/**
 * A page saved by the diagnostics capture leaves the browser as a file the owner shares and a test fixture
 * later carries in a public repository. Two kinds of value must not travel with it:
 * - the shopper: a signed-in store writes the account into its page (Trendyol put the email and district into
 *   its product page, and the IP and city into every page);
 * - credentials: stores ship their own client keys, tokens and even passwords in the page (Vatan's Google API
 *   key, Pazarama's `M2M_PASSWORD`).
 * Their values are emptied, so what a reader parses stays and neither who was signed in nor a key does.
 */

const PERSONAL_KEY =
  'e-?mail|first_?name|last_?name|full_?name|user_?name|phone(?:_?number)?|mobile|gsm|address|adres|birth_?date|' +
  'token|access_?token|refresh_?token|id_?token|session_?id|jwt|user_?id|customer_?id|user_customerid|member_?id|ip|client_?ip|asn|city';

const QUOTED = `(?:"(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*')`;

/** An opening quote, escaped too: state embedded in a script string writes `\"key\":\"…\"`, an attribute `&quot;`. */
const MARK = `(?:&quot;|\\\\?["'])`;

/** `"email": "…"`, `userId: 123`, `dl.user_customerid = '…'`: the key stays, the value is emptied. */
const PERSONAL_FIELD = new RegExp(
  `((?:${MARK})?)\\b(${PERSONAL_KEY})\\1(\\s*[:=]\\s*)(?:${QUOTED}|(${MARK})(?:(?!\\4).)*?\\4|\\d+)`,
  'gi',
);

/**
 * A field named like a credential (`apiKey`, `MIXPANEL_TOKEN`, `M2M_PASSWORD`, `vapidKey`, `key`, Amazon's
 * `P.declare('aapi-token-puis', …)`) holding a token-shaped value of 16 or more characters. Short values
 * (`"key": "price"`) are ordinary data and stay.
 */
const CREDENTIAL_FIELD =
  /((?:&quot;|\\?["'])?)([\w$-]*?(?:key|token|secret|password|passwd)(?:-[a-z]+)?)\1(\s*[:=,]\s*)(&quot;|\\?["'])[A-Za-z0-9_+/=.:@-]{16,}\4/gi;

/** A JSON Web Token anywhere: a session, whatever field holds it. */
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+/g;

/** A tag whose `name` or `id` is a credential's (Amazon's `anti-csrftoken-a2z`, a form's `csrfToken`, Magento's `form_key`). */
const CREDENTIAL_TAG = /<[a-z]+\b[^>]*?\b(?:name|id)\s*=\s*["'][^"']*(?:csrf|token|secret|password|key)[^"']*["'][^>]*>/gi;
/** Its value, in whichever attribute carries it. */
const TAG_VALUE = /(\b(?:content|value)\s*=\s*)(["'])[^"']{16,}\2/gi;

/** A credential in a link's query (Kitapyurdu's `s_token` on every product link). */
const QUERY_CREDENTIAL = /([?&](?:amp;)?[\w-]*(?:token|secret|key)=)[A-Za-z0-9_.%-]{16,}/gi;

const GOOGLE_API_KEY = /AIza[0-9A-Za-z_-]{35}/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;

export function scrubCapture(html: string): string {
  return html
    .replace(JWT, 'jwt-gizli')
    .replace(PERSONAL_FIELD, (_all, quote: string, key: string, colon: string, mark?: string) => `${quote}${key}${quote}${colon}${mark ? mark + mark : '""'}`)
    .replace(CREDENTIAL_FIELD, (_all, quote: string, key: string, colon: string, mark: string) => `${quote}${key}${quote}${colon}${mark}${mark}`)
    .replace(CREDENTIAL_TAG, (tag) => tag.replace(TAG_VALUE, '$1$2$2'))
    .replace(GOOGLE_API_KEY, 'AIza-gizli')
    .replace(QUERY_CREDENTIAL, '$1gizli')
    .replace(EMAIL, 'gizli@ornek.com');
}
