export type PhoneNumberType = 'mobil' | 'fix' | 'telverde' | 'scurt' | 'special';

export interface PrefixCountyEntry {
  code2: string; // e.g. '021'
  code3: string; // e.g. '031'
  county: string;
  city: string;
  region: string;
  lat: number;
  lng: number;
}

export interface PhoneGeoLocation {
  lat: number;
  lng: number;
  zoom: number;
  radiusMeters: number;
  precision: 'judet' | 'national';
  label: string;
  region: string | null;
  accuracyNote: string;
}

export interface MobileOperatorEntry {
  prefix: string; // 3-digit or 4-digit prefix
  operator: string;
  networkNote: string;
}

export interface SpecialPrefixEntry {
  prefix: string;
  type: PhoneNumberType;
  label: string;
  description: string;
}

export interface ParsedRomanianPhone {
  canonical: string;
  display: string;
  international: string;
  numberType: PhoneNumberType;
  typeLabel: string;
  county: string | null;
  operator: string | null;
  portabilityNote: string | null;
  prefixUsed: string;
  location: PhoneGeoLocation;
  isValid: boolean;
}

/**
 * Dicționar complet al prefixelor geografice din România (toate cele 41 de județe + București & Ilfov)
 * cu coordonate geografice pentru locatorul pe hartă.
 * 02xx = rețea fixă istorică (Orange Romania Communications / fost Romtelecom)
 * 03xx = rețele fixe alternative (Digi, Vodafone, Orange, etc.)
 */
export const ROMANIA_COUNTY_PREFIXES: PrefixCountyEntry[] = [
  { code2: '021', code3: '031', county: 'București / Ilfov', city: 'București', region: 'Muntenia', lat: 44.4268, lng: 26.1025 },
  { code2: '0230', code3: '0330', county: 'Suceava', city: 'Suceava', region: 'Moldova', lat: 47.6635, lng: 26.2732 },
  { code2: '0231', code3: '0331', county: 'Botoșani', city: 'Botoșani', region: 'Moldova', lat: 47.7486, lng: 26.6694 },
  { code2: '0232', code3: '0332', county: 'Iași', city: 'Iași', region: 'Moldova', lat: 47.1585, lng: 27.6014 },
  { code2: '0233', code3: '0333', county: 'Neamț', city: 'Piatra Neamț', region: 'Moldova', lat: 46.9275, lng: 26.3708 },
  { code2: '0234', code3: '0334', county: 'Bacău', city: 'Bacău', region: 'Moldova', lat: 46.5670, lng: 26.9146 },
  { code2: '0235', code3: '0335', county: 'Vaslui', city: 'Vaslui', region: 'Moldova', lat: 46.6407, lng: 27.7276 },
  { code2: '0236', code3: '0336', county: 'Galați', city: 'Galați', region: 'Moldova', lat: 45.4353, lng: 28.0080 },
  { code2: '0237', code3: '0337', county: 'Vrancea', city: 'Focșani', region: 'Moldova', lat: 45.6967, lng: 27.1833 },
  { code2: '0238', code3: '0338', county: 'Buzău', city: 'Buzău', region: 'Muntenia', lat: 45.1500, lng: 26.8333 },
  { code2: '0239', code3: '0339', county: 'Brăila', city: 'Brăila', region: 'Muntenia', lat: 45.2692, lng: 27.9575 },
  { code2: '0240', code3: '0340', county: 'Tulcea', city: 'Tulcea', region: 'Dobrogea', lat: 45.1787, lng: 28.8050 },
  { code2: '0241', code3: '0341', county: 'Constanța', city: 'Constanța', region: 'Dobrogea', lat: 44.1598, lng: 28.6348 },
  { code2: '0242', code3: '0342', county: 'Călărași', city: 'Călărași', region: 'Muntenia', lat: 44.2051, lng: 27.3136 },
  { code2: '0243', code3: '0343', county: 'Ialomița', city: 'Slobozia', region: 'Muntenia', lat: 44.5640, lng: 27.3663 },
  { code2: '0244', code3: '0344', county: 'Prahova', city: 'Ploiești', region: 'Muntenia', lat: 44.9462, lng: 26.0254 },
  { code2: '0245', code3: '0345', county: 'Dâmbovița', city: 'Târgoviște', region: 'Muntenia', lat: 44.9254, lng: 25.4567 },
  { code2: '0246', code3: '0346', county: 'Giurgiu', city: 'Giurgiu', region: 'Muntenia', lat: 43.9037, lng: 25.9699 },
  { code2: '0247', code3: '0347', county: 'Teleorman', city: 'Alexandria', region: 'Muntenia', lat: 43.9708, lng: 25.3314 },
  { code2: '0248', code3: '0348', county: 'Argeș', city: 'Pitești', region: 'Muntenia', lat: 44.8565, lng: 24.8692 },
  { code2: '0249', code3: '0349', county: 'Olt', city: 'Slatina', region: 'Oltenia', lat: 44.4304, lng: 24.3633 },
  { code2: '0250', code3: '0350', county: 'Vâlcea', city: 'Râmnicu Vâlcea', region: 'Oltenia', lat: 45.0997, lng: 24.3693 },
  { code2: '0251', code3: '0351', county: 'Dolj', city: 'Craiova', region: 'Oltenia', lat: 44.3302, lng: 23.7949 },
  { code2: '0252', code3: '0352', county: 'Mehedinți', city: 'Drobeta-Turnu Severin', region: 'Oltenia', lat: 44.6369, lng: 22.6597 },
  { code2: '0253', code3: '0353', county: 'Gorj', city: 'Târgu Jiu', region: 'Oltenia', lat: 45.0314, lng: 23.2689 },
  { code2: '0254', code3: '0354', county: 'Hunedoara', city: 'Deva', region: 'Transilvania', lat: 45.8833, lng: 22.9000 },
  { code2: '0255', code3: '0355', county: 'Caraș-Severin', city: 'Reșița', region: 'Banat', lat: 45.2999, lng: 21.8891 },
  { code2: '0256', code3: '0356', county: 'Timiș', city: 'Timișoara', region: 'Banat', lat: 45.7489, lng: 21.2087 },
  { code2: '0257', code3: '0357', county: 'Arad', city: 'Arad', region: 'Crișana', lat: 46.1866, lng: 21.3123 },
  { code2: '0258', code3: '0358', county: 'Alba', city: 'Alba Iulia', region: 'Transilvania', lat: 46.0733, lng: 23.5805 },
  { code2: '0259', code3: '0359', county: 'Bihor', city: 'Oradea', region: 'Crișana', lat: 47.0465, lng: 21.9189 },
  { code2: '0260', code3: '0360', county: 'Sălaj', city: 'Zalău', region: 'Transilvania', lat: 47.1815, lng: 23.0574 },
  { code2: '0261', code3: '0361', county: 'Satu Mare', city: 'Satu Mare', region: 'Maramureș', lat: 47.7926, lng: 22.8856 },
  { code2: '0262', code3: '0362', county: 'Maramureș', city: 'Baia Mare', region: 'Maramureș', lat: 47.6567, lng: 23.5850 },
  { code2: '0263', code3: '0363', county: 'Bistrița-Năsăud', city: 'Bistrița', region: 'Transilvania', lat: 47.1325, lng: 24.5001 },
  { code2: '0264', code3: '0364', county: 'Cluj', city: 'Cluj-Napoca', region: 'Transilvania', lat: 46.7712, lng: 23.6236 },
  { code2: '0265', code3: '0365', county: 'Mureș', city: 'Târgu Mureș', region: 'Transilvania', lat: 46.5386, lng: 24.5579 },
  { code2: '0266', code3: '0366', county: 'Harghita', city: 'Miercurea Ciuc', region: 'Transilvania', lat: 46.3595, lng: 25.8016 },
  { code2: '0267', code3: '0367', county: 'Covasna', city: 'Sfântu Gheorghe', region: 'Transilvania', lat: 45.8636, lng: 25.7875 },
  { code2: '0268', code3: '0368', county: 'Brașov', city: 'Brașov', region: 'Transilvania', lat: 45.6579, lng: 25.6012 },
  { code2: '0269', code3: '0369', county: 'Sibiu', city: 'Sibiu', region: 'Transilvania', lat: 45.7983, lng: 24.1256 },
];

/**
 * Prefixe mobile alocate ANCOM pe operatori inițiali.
 */
export const ROMANIA_MOBILE_PREFIXES: MobileOperatorEntry[] = [
  { prefix: '0700', operator: 'Orange / MVNO', networkNote: 'Alocare mobilă / MVNO (posibil portat în altă rețea)' },
  { prefix: '0701', operator: 'Lycamobile / MVNO', networkNote: 'Operator virtual mobil (posibil portat în altă rețea)' },
  { prefix: '0711', operator: 'Orange / Telekom Mobile', networkNote: 'Rețea mobilă națională (posibil portat în altă rețea)' },
  { prefix: '0712', operator: 'Orange România', networkNote: 'Rețea mobilă națională (posibil portat în altă rețea)' },
  { prefix: '071', operator: 'Rețea Mobilă România', networkNote: 'Alocare mobilă națională 071x (posibil portat în altă rețea)' },
  { prefix: '072', operator: 'Vodafone România', networkNote: 'Prefix istoric Vodafone (posibil portat în altă rețea)' },
  { prefix: '073', operator: 'Vodafone România', networkNote: 'Prefix Vodafone România (posibil portat în altă rețea)' },
  { prefix: '074', operator: 'Orange România', networkNote: 'Prefix istoric Orange (posibil portat în altă rețea)' },
  { prefix: '075', operator: 'Orange România', networkNote: 'Prefix Orange România (posibil portat în altă rețea)' },
  { prefix: '076', operator: 'Telekom Mobile (fost Cosmote)', networkNote: 'Prefix Telekom / Cosmote (posibil portat în altă rețea)' },
  { prefix: '077', operator: 'Digi Mobil (RCS & RDS)', networkNote: 'Prefix Digi Mobil (posibil portat în altă rețea)' },
  { prefix: '078', operator: 'Telekom Mobile / Zapp', networkNote: 'Prefix Telekom Mobile (posibil portat în altă rețea)' },
  { prefix: '0790', operator: 'Vodafone România', networkNote: 'Prefix Vodafone (posibil portat în altă rețea)' },
  { prefix: '0791', operator: 'Vodafone România', networkNote: 'Prefix Vodafone (posibil portat în altă rețea)' },
  { prefix: '0799', operator: 'Vodafone România', networkNote: 'Prefix Vodafone (posibil portat în altă rețea)' },
  { prefix: '079', operator: 'Rețea Mobilă România', networkNote: 'Alocare mobilă națională (posibil portat în altă rețea)' },
];

export const ROMANIA_SPECIAL_PREFIXES: SpecialPrefixEntry[] = [
  {
    prefix: '037',
    type: 'fix',
    label: 'Fix independent de locație (VoIP / Call-Center)',
    description: 'Numere non-geografice utilizate frecvent de companii, bănci, curieri și centre de apel din întreaga țară.',
  },
  {
    prefix: '0800',
    type: 'telverde',
    label: 'TelVerde (Apel gratuit)',
    description: 'Număr cu apelare gratuită din rețelele naționale (suport clienți, instituții, servicii).',
  },
  {
    prefix: '0801',
    type: 'telverde',
    label: 'Număr cu cost partajat',
    description: 'Apelantul suportă tariful unui apel național standard, restul fiind acoperit de beneficiar.',
  },
  {
    prefix: '0802',
    type: 'special',
    label: 'Servicii cu acces special',
    description: 'Numere dedicate serviciilor de informare sau acces personal.',
  },
  {
    prefix: '0806',
    type: 'special',
    label: 'Servicii bancare / carduri virtuale',
    description: 'Prefix utilizat pentru servicii de acces sau sisteme automate.',
  },
  {
    prefix: '0807',
    type: 'special',
    label: 'Servicii acces special',
    description: 'Prefix non-geografic destinat serviciilor de comunicații.',
  },
  {
    prefix: '0900',
    type: 'special',
    label: 'Număr cu tarif special (Suprataxă)',
    description: 'Servicii cu valoare adăugată taxate peste tariful standard.',
  },
  {
    prefix: '0903',
    type: 'special',
    label: 'Tarif special (Concursuri / Informații)',
    description: 'Număr cu suprataxă pentru servicii de informare și concursuri.',
  },
  {
    prefix: '0906',
    type: 'special',
    label: 'Tarif special (Divertisment)',
    description: 'Număr cu suprataxă pentru servicii de divertisment.',
  },
];

const COUNTY_BY_PREFIX = new Map<string, PrefixCountyEntry>();
for (const entry of ROMANIA_COUNTY_PREFIXES) {
  COUNTY_BY_PREFIX.set(entry.code2, entry);
  COUNTY_BY_PREFIX.set(entry.code3, entry);
}

const KNOWN_SHORT_CODES: Record<string, string> = {
  '112': 'Serviciul Național Unic pentru Apeluri de Urgență',
  '116111': 'Telefonul Copilului (linie europeană gratuită)',
  '116000': 'Linia europeană pentru copii dispăruți',
  '118800': 'Serviciu de informații telefonice',
  '118932': 'Serviciu de informații telefonice',
  '1234': 'Serviciu Relații Clienți / Operator Telekom',
  '1911': 'Serviciu clienți / Număr scurt național',
  '1930': 'Serviciu clienți / Număr scurt național',
  '1951': 'Serviciu clienți / Număr scurt național',
  '300': 'Serviciu Relații Clienți Orange',
  '222': 'Serviciu Relații Clienți Vodafone',
};

/**
 * Curăță și normalizează un număr introdus în orice format uzual din România:
 * ex: "+40 722 123 456", "0040722123456", "0722-123-456", "(021) 229.12.34", "40312291234", "1234"
 */
export function normalizeRomanianPhone(rawInput: string): string | null {
  if (!rawInput || typeof rawInput !== 'string') return null;

  let cleaned = rawInput.trim();
  // Remove common visual separators
  cleaned = cleaned.replace(/[\s\-().\/]+/g, '');

  // Handle +40 / 0040 / 40 prefixes for Romanian numbers
  if (cleaned.startsWith('+40')) {
    cleaned = '0' + cleaned.slice(3);
  } else if (cleaned.startsWith('0040')) {
    cleaned = '0' + cleaned.slice(4);
  } else if (
    cleaned.startsWith('40') &&
    ((cleaned.length === 11 && /^40[23789]/.test(cleaned)) ||
      (cleaned.length === 8 && /^40219\d{3}$/.test(cleaned)))
  ) {
    cleaned = '0' + cleaned.slice(2);
  } else if (cleaned.startsWith('+')) {
    // Reject non-Romanian or malformed international prefixes beyond digits
    return null;
  }

  // Keep digits only
  if (!/^\d+$/.test(cleaned)) {
    return null;
  }

  // Standard 10-digit Romanian national numbers (02x, 03x, 07x, 08x, 09x)
  if (/^0[23789]\d{8}$/.test(cleaned)) {
    return cleaned;
  }

  // Bucharest 7-digit short fixed numbers (021 9xxx, e.g. call centers, couriers, clinics)
  if (/^0219\d{3}$/.test(cleaned)) {
    return cleaned;
  }

  // Romanian 9-digit missing leading zero (e.g. 722123456, 312291234, 212345678)
  if (/^[23789]\d{8}$/.test(cleaned)) {
    return '0' + cleaned;
  }

  // Bucharest 6-digit missing leading zero (219xxx -> 0219xxx)
  if (/^219\d{3}$/.test(cleaned)) {
    return '0' + cleaned;
  }

  // Short numbers (3 to 6 digits, e.g., 112, 300, 1234, 19xx, 116111)
  if (/^[1-9]\d{2,5}$/.test(cleaned)) {
    return cleaned;
  }

  return null;
}

export function formatRomanianPhone(canonical: string): string {
  if (canonical.length === 10) {
    if (canonical.startsWith('021') || canonical.startsWith('031')) {
      return `${canonical.slice(0, 3)} ${canonical.slice(3, 6)} ${canonical.slice(6, 10)}`;
    }
    return `${canonical.slice(0, 4)} ${canonical.slice(4, 7)} ${canonical.slice(7, 10)}`;
  }
  if (canonical.length === 7 && canonical.startsWith('021')) {
    return `${canonical.slice(0, 3)} ${canonical.slice(3, 7)}`;
  }
  return canonical;
}

export function formatInternationalPhone(canonical: string): string {
  if ((canonical.length === 10 || canonical.length === 7) && canonical.startsWith('0')) {
    return `+40 ${formatRomanianPhone(canonical).slice(1)}`;
  }
  return canonical;
}

export function getTypeLabel(type: PhoneNumberType): string {
  switch (type) {
    case 'mobil':
      return 'Mobil';
    case 'fix':
      return 'Fix';
    case 'telverde':
      return 'TelVerde';
    case 'scurt':
      return 'Număr scurt';
    case 'special':
      return 'Tarif special';
  }
}

const ROMANIA_NATIONAL_LOCATION: PhoneGeoLocation = {
  lat: 45.9432,
  lng: 24.9668,
  zoom: 6,
  radiusMeters: 240000,
  precision: 'national',
  label: 'România (acoperire națională)',
  region: 'Național',
  accuracyNote:
    'Numerele mobile, VoIP și scurte au acoperire națională conform ANCOM; localizarea pe hartă indică zona de rețea (fără urmărire GPS privată).',
};

function buildCountyLocation(entry: PrefixCountyEntry): PhoneGeoLocation {
  return {
    lat: entry.lat,
    lng: entry.lng,
    zoom: 10,
    radiusMeters: entry.code2 === '021' ? 18000 : 24000,
    precision: 'judet',
    label: `${entry.city}, jud. ${entry.county}`,
    region: entry.region,
    accuracyNote: `Localizare geografică determinată din prefixul fix ANCOM (${entry.code2} / ${entry.code3}) pentru județul ${entry.county}.`,
  };
}

export function getCountyCoordinatesByName(countyName: string): PrefixCountyEntry | null {
  const norm = countyName.trim().toLowerCase();
  return ROMANIA_COUNTY_PREFIXES.find((c) => c.county.toLowerCase() === norm) ?? null;
}

export function parseRomanianPhone(rawInput: string): ParsedRomanianPhone | null {
  const canonical = normalizeRomanianPhone(rawInput);
  if (!canonical) return null;

  const display = formatRomanianPhone(canonical);
  const international = formatInternationalPhone(canonical);

  // Short codes (3-6 digits)
  if (canonical.length <= 6) {
    return {
      canonical,
      display,
      international,
      numberType: 'scurt',
      typeLabel: getTypeLabel('scurt'),
      county: null,
      operator: KNOWN_SHORT_CODES[canonical] ?? 'Număr scurt național (servicii / call-center)',
      portabilityNote: null,
      prefixUsed: canonical.slice(0, 3),
      location: {
        ...ROMANIA_NATIONAL_LOCATION,
        label: 'România – Serviciu național',
      },
      isValid: true,
    };
  }

  // Mobile 07x
  if (canonical.startsWith('07')) {
    const match4 = ROMANIA_MOBILE_PREFIXES.find((m) => m.prefix.length === 4 && canonical.startsWith(m.prefix));
    const match3 = ROMANIA_MOBILE_PREFIXES.find((m) => m.prefix.length === 3 && canonical.startsWith(m.prefix));
    const found = match4 ?? match3;
    const operatorName = found ? found.operator : 'Operator mobil România';
    return {
      canonical,
      display,
      international,
      numberType: 'mobil',
      typeLabel: getTypeLabel('mobil'),
      county: null,
      operator: operatorName,
      portabilityNote: 'Rețea inițială conform prefixului – numărul poate fi portat în altă rețea.',
      prefixUsed: found ? found.prefix : canonical.slice(0, 3),
      location: {
        ...ROMANIA_NATIONAL_LOCATION,
        label: `România – Rețea mobilă (${operatorName})`,
      },
      isValid: true,
    };
  }

  // TelVerde & Special 08x / 09x
  if (canonical.startsWith('08') || canonical.startsWith('09')) {
    const match = ROMANIA_SPECIAL_PREFIXES.find((s) => canonical.startsWith(s.prefix));
    const numType: PhoneNumberType = match ? match.type : canonical.startsWith('0800') ? 'telverde' : 'special';
    return {
      canonical,
      display,
      international,
      numberType: numType,
      typeLabel: getTypeLabel(numType),
      county: null,
      operator: match ? match.label : 'Serviciu non-geografic România',
      portabilityNote: null,
      prefixUsed: match ? match.prefix : canonical.slice(0, 4),
      location: {
        ...ROMANIA_NATIONAL_LOCATION,
        label: 'România – Număr non-geografic',
      },
      isValid: true,
    };
  }

  // Location-independent fixed VoIP 037x
  if (canonical.startsWith('037')) {
    return {
      canonical,
      display,
      international,
      numberType: 'fix',
      typeLabel: 'Fix (VoIP / Național)',
      county: 'Național (independent de locație)',
      operator: 'Rețea fixă alternativă / VoIP / Call-Center',
      portabilityNote: 'Prefixul 037x nu indică un județ specific; este folosit frecvent de companii.',
      prefixUsed: '037',
      location: {
        ...ROMANIA_NATIONAL_LOCATION,
        label: 'România – VoIP / Call-Center (037x)',
      },
      isValid: true,
    };
  }

  // Geographic fixed 021 / 031 (Bucharest & Ilfov, including 7-digit 021 9xxx short fixed numbers)
  const prefix3 = canonical.slice(0, 3);
  if (prefix3 === '021' || prefix3 === '031') {
    const entry = COUNTY_BY_PREFIX.get(prefix3)!;
    const isBucharestShort = canonical.length === 7 && canonical.startsWith('0219');
    return {
      canonical,
      display,
      international,
      numberType: 'fix',
      typeLabel: isBucharestShort ? 'Fix scurt (București)' : getTypeLabel('fix'),
      county: entry.county,
      operator: isBucharestShort
        ? 'Număr scurt fix București (call-center / servicii)'
        : prefix3 === '021'
          ? 'Rețea fixă istorică (Orange Communications / fost Romtelecom)'
          : 'Rețea fixă alternativă (Digi, Vodafone, Orange, etc.)',
      portabilityNote: 'Număr geografic fix (posibil portat între operatori de telefonie fixă).',
      prefixUsed: prefix3,
      location: buildCountyLocation(entry),
      isValid: true,
    };
  }

  // Geographic fixed 02xx / 03xx (4-digit county prefixes)
  const prefix4 = canonical.slice(0, 4);
  const countyEntry = COUNTY_BY_PREFIX.get(prefix4);
  if (countyEntry) {
    return {
      canonical,
      display,
      international,
      numberType: 'fix',
      typeLabel: getTypeLabel('fix'),
      county: countyEntry.county,
      operator: prefix4.startsWith('02')
        ? 'Rețea fixă istorică (Orange Communications / fost Romtelecom)'
        : 'Rețea fixă alternativă (Digi, Vodafone, Orange, etc.)',
      portabilityNote: 'Număr geografic fix (posibil portat între operatori de telefonie fixă).',
      prefixUsed: prefix4,
      location: buildCountyLocation(countyEntry),
      isValid: true,
    };
  }

  // Other valid 02x / 03x fallback
  return {
    canonical,
    display,
    international,
    numberType: 'fix',
    typeLabel: getTypeLabel('fix'),
    county: 'România',
    operator: canonical.startsWith('02') ? 'Rețea fixă națională (02x)' : 'Rețea fixă alternativă (03x)',
    portabilityNote: null,
    prefixUsed: canonical.slice(0, 4),
    location: ROMANIA_NATIONAL_LOCATION,
    isValid: true,
  };
}
