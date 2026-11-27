// Shows how two titles are read and compared, for debugging the matcher.
//
//   npm run pair -- "Aranan başlık" "Aday başlık"
import { compareIdentities, extractIdentity, type Identity } from '../../src/domain/index.ts';

const [a, b] = process.argv.slice(2);
if (!a || !b) {
  console.error('Kullanım: npm run pair -- "aranan" "aday"');
  process.exit(1);
}

const show = (label: string, id: Identity) => {
  console.log(`${label}: ${id.title}`);
  console.log(`  marka ${id.brand ? `${id.brand.display} (${id.brand.source})` : '-'} | tür ${id.productType?.id ?? '-'} | aksesuar ${id.isAccessory}`);
  console.log(`  model ${id.keyTokens.join(' ') || '-'} | ek ${id.extraKeys.join(' ') || '-'} | numara ${id.digitTokens.join(' ') || '-'} | ayırt ${id.discriminators.join(' ') || '-'}`);
  console.log(`  içerik ${id.contentTokens.join(' ')} | kuyruk ${id.tailTokens.join(' ') || '-'} | kod ${id.longCodes.join(' ') || '-'}`);
  console.log(`  özellik ${JSON.stringify(id.attributes)} | renk ${id.color?.raw ?? '-'}`);
};
const ra = extractIdentity({ title: a });
const rb = extractIdentity({ title: b });
show('A', ra);
show('B', rb);
const m = compareIdentities(ra, rb);
console.log(`\n%${m.score} ${m.band} ${m.relation} aynı=${m.sameProduct}`);
for (const r of m.reasons) console.log(`  ${r.tone === 'good' ? '+' : r.tone === 'bad' ? '-' : '·'} ${r.text}${r.delta ? ` (${r.delta})` : ''}`);
