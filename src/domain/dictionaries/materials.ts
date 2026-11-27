/**
 * Materials that tell two otherwise similar listings apart: a metal and a plastic detergent box are
 * different products. Folded phrases → family; a family's parent covers it ("çelik" is a "metal").
 */
export const MATERIAL_PHRASES: Readonly<Record<string, string>> = {
  plastik: 'plastic',
  akrilik: 'acrylic',
  metal: 'metal',
  celik: 'steel',
  'paslanmaz celik': 'steel',
  paslanmaz: 'steel',
  inox: 'steel',
  aluminyum: 'aluminium',
  dokum: 'cast-iron',
  titanyum: 'titanium',
  ahsap: 'wood',
  'masif ahsap': 'wood',
  mdf: 'wood',
  sunta: 'wood',
  bambu: 'bamboo',
  cam: 'glass',
  seramik: 'ceramic',
  porselen: 'porcelain',
  granit: 'granite',
  mermer: 'marble',
  silikon: 'silicone',
  kaucuk: 'rubber',
  kumas: 'fabric',
  'hakiki deri': 'leather',
  deri: 'leather',
  'suni deri': 'faux-leather',
  suet: 'suede',
  pamuk: 'cotton',
  pamuklu: 'cotton',
  polyester: 'polyester',
  yun: 'wool',
  keten: 'linen',
  kadife: 'velvet',
  saten: 'satin',
  ipek: 'silk',
  hasir: 'wicker',
  rattan: 'wicker',
  ranforce: 'cotton',
  penye: 'cotton',
  pike: 'cotton',
  flanel: 'flannel',
  polar: 'fleece',
  mikrofiber: 'microfiber',
  denim: 'denim',
  viskon: 'viscose',
  kasmir: 'cashmere',
};

export const MATERIAL_PARENT: Readonly<Record<string, string>> = {
  steel: 'metal',
  aluminium: 'metal',
  'cast-iron': 'metal',
  titanium: 'metal',
  porcelain: 'ceramic',
  bamboo: 'wood',
};

export const MATERIAL_LABEL: Readonly<Record<string, string>> = {
  plastic: 'plastik', acrylic: 'akrilik', metal: 'metal', steel: 'çelik', aluminium: 'alüminyum', 'cast-iron': 'döküm',
  titanium: 'titanyum', wood: 'ahşap', bamboo: 'bambu', glass: 'cam', ceramic: 'seramik', porcelain: 'porselen',
  granite: 'granit', marble: 'mermer', silicone: 'silikon', rubber: 'kauçuk', fabric: 'kumaş', leather: 'deri',
  'faux-leather': 'suni deri', suede: 'süet', cotton: 'pamuk', polyester: 'polyester', wool: 'yün', linen: 'keten',
  velvet: 'kadife', satin: 'saten', silk: 'ipek', wicker: 'hasır', flannel: 'flanel', fleece: 'polar',
  microfiber: 'mikrofiber', denim: 'denim', viscose: 'viskon', cashmere: 'kaşmir',
};

/**
 * A material followed by one of these words describes a part, not the product: "cam kapaklı tencere"
 * is a pot with a glass lid, "deri kordonlu saat" a watch with a leather strap.
 */
export const PART_WORDS: readonly string[] = [
  'kapak', 'kapakli', 'kapagi', 'sap', 'sapli', 'sapi', 'kulp', 'kulplu', 'tutacak', 'tutacakli', 'kordon', 'kordonlu',
  'kayis', 'kayisli', 'kasa', 'kasali', 'taban', 'tabanli', 'ayak', 'ayakli', 'astar', 'astarli', 'fircali', 'firca',
  'fircasi', 'hazne', 'hazneli', 'pedal', 'pedalli', 'cerceve', 'cerceveli', 'kilif', 'kilifli', 'detay', 'detayli',
  'klozet',
];
