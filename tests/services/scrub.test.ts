import { describe, expect, it } from 'vitest';
import { scrubCapture } from '../../src/services/scrub.ts';

describe('diagnostics capture', () => {
  it('empties personal and session fields and replaces email addresses', () => {
    // Shapes found in the owner's 2026-11-23 capture (Trendyol, n11, Cimri), with made-up values.
    const page = `{"email":"ad.soyad@hotmail.com","address":"Mahalle/Semt:ÖRNEK MAH.","accessToken":"4372-abc","userId":123456,"ip":"203.0.113.7","city":"Ankara","title":"Kahve Makinesi"}
      <script>dl.user_customerid = 'C-99'; var x = {token: 'f00d'};</script> Destek: yardim@magaza.com`;
    const clean = scrubCapture(page);
    expect(clean).not.toMatch(/ad\.soyad|ÖRNEK MAH|4372-abc|123456|C-99|f00d|yardim@magaza|203\.0|Ankara/);
    expect(clean).toContain('"title":"Kahve Makinesi"');
    expect(clean).toContain('"email":""');
    // An embedded state the readers parse stays valid JSON.
    expect(() => JSON.parse(clean.slice(0, clean.indexOf('}') + 1))).not.toThrow();
  });

  it('empties the credentials a store ships in its page and keeps ordinary keys', () => {
    // Shapes found in the Vatan, MediaMarkt, Pazarama and PttAVM pages. The values are made up and built here,
    // so this file carries nothing shaped like a key for a secret scanner to report.
    const token = (n: number) => 'Ab9'.repeat(Math.ceil(n / 3)).slice(0, n);
    const googleKey = ['AIza', token(35)].join('');
    const jwt = ['eyJ' + token(20), 'eyJ' + token(30), token(43)].join('.');
    const page = `vapidKey: '${token(55)}' {"loadbeeAPIKey":"${token(32)}","MIXPANEL_TOKEN":"${token(32)}",
      "M2M_PASSWORD":"${token(36)}","key":"price","sortKey":"asc"} src="https://maps.googleapis.com/maps/api/js?key=${googleKey}"
      self.push("{\\"key\\":\\"${token(40)}\\",\\"email\\":\\"ad.soyad@hotmail.com\\",\\"session\\":\\"${jwt}\\"}")`;
    const clean = scrubCapture(page);
    expect(clean).not.toContain(token(16));
    expect(clean).not.toContain('ad.soyad');
    expect(clean).toContain('"key":"price"');
    expect(clean).toContain('"sortKey":"asc"');
    const tags = scrubCapture(`<meta name="anti-csrftoken-a2z" content="${token(48)}"><input type="hidden" value='${token(40)}' id="csrfToken"><meta name="title" content="${token(20)}">`);
    expect(tags).not.toContain(token(40));
    expect(tags).toContain('content=""');
    expect(tags).toContain(`content="${token(20)}"`);
    // Gürgençler's Magento form key and Kitapyurdu's token on every product link.
    const form = scrubCapture(`<input name="form_key" type="hidden" value="${token(16)}"><a href="/kitap/a/1.html?filter_name=x&amp;s_token=${token(64)}&amp;s_time=1">`);
    expect(form).not.toContain(token(16));
    expect(form).toContain('s_token=gizli&amp;s_time=1');
    // Amazon writes its state into an attribute, quoted as &quot;, with an @ in the value.
    const attribute = scrubCapture(`data-a-state="{&quot;csrfToken&quot;:&quot;1@${token(40)}&quot;,&quot;key&quot;:&quot;price&quot;}"`);
    expect(attribute).not.toContain(token(16));
    expect(attribute).toContain('&quot;key&quot;:&quot;price&quot;');
    expect(scrubCapture(`P.declare('aapi-token-puis', "1@${token(40)}");`)).not.toContain(token(16));
  });
});
