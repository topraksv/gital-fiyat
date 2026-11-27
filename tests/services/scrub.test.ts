import { describe, expect, it } from 'vitest';
import { scrubPersonal } from '../../src/services/scrub.ts';

describe('diagnostics capture', () => {
  it('empties personal and session fields and replaces email addresses', () => {
    // Shapes found in the owner's 2026-11-23 capture (Trendyol, n11, Cimri), with made-up values.
    const page = `{"email":"ad.soyad@hotmail.com","address":"Mahalle/Semt:ÖRNEK MAH.","accessToken":"4372-abc","userId":123456,"title":"Kahve Makinesi"}
      <script>dl.user_customerid = 'C-99'; var x = {token: 'f00d'};</script> Destek: yardim@magaza.com`;
    const clean = scrubPersonal(page);
    expect(clean).not.toMatch(/ad\.soyad|ÖRNEK MAH|4372-abc|123456|C-99|f00d|yardim@magaza/);
    expect(clean).toContain('"title":"Kahve Makinesi"');
    expect(clean).toContain('"email":""');
    // An embedded state the readers parse stays valid JSON.
    expect(() => JSON.parse(clean.slice(0, clean.indexOf('}') + 1))).not.toThrow();
  });
});
