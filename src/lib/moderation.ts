import crypto from 'crypto';

const URL_REGEX =
  /(https?:\/\/|www\.|[a-z0-9-]+\.(ro|com|net|org|eu|io|info|biz|xyz|top|site|online|click|link|ru|uk|de)\b)/i;

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/i;

// 13-digit Romanian CNP pattern (with optional spaces/dashes)
const CNP_CANDIDATE_REGEX = /\b([1-8]\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?:0[1-9]|[1-4]\d|5[0-2]|99)\d{4})\b/;

// Romanian & common profanity stems (normalized without diacritics)
const PROFANITY_LIST = [
  'pula',
  'pulii',
  'pizda',
  'muie',
  'fut',
  'futu',
  'fute',
  'futai',
  'cacat',
  'curva',
  'curve',
  'coaie',
  'sloboz',
  'dracu',
  'mortii',
  'matii',
  'ma-tii',
  'jegos',
  'jegosi',
  'nenorocit',
  'retardat',
  'handicapat',
  'boule',
  'proasta',
  'prostule',
  'idioti',
  'idiotule',
  'tampit',
  'dobitoc',
  'scroafa',
  'fuck',
  'shit',
  'bitch',
  'asshole',
];

function stripDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function isValidCnpChecksum(digits: string): boolean {
  if (!/^\d{13}$/.test(digits)) return false;
  const controlKey = '279146358279';
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(digits[i]) * Number(controlKey[i]);
  }
  const rem = sum % 11;
  const expected = rem === 10 ? 1 : rem;
  return expected === Number(digits[12]);
}

export interface CommentValidationResult {
  valid: boolean;
  sanitizedComment: string;
  error?: string;
}

export function validateAndFilterComment(rawComment: string): CommentValidationResult {
  if (typeof rawComment !== 'string') {
    return { valid: false, sanitizedComment: '', error: 'Comentariul este obligatoriu.' };
  }

  const normalized = rawComment.replace(/\s+/g, ' ').trim();

  if (normalized.length < 10) {
    return {
      valid: false,
      sanitizedComment: normalized,
      error: 'Comentariul trebuie să conțină cel puțin 10 caractere pentru a fi util comunității.',
    };
  }

  if (normalized.length > 500) {
    return {
      valid: false,
      sanitizedComment: normalized,
      error: 'Comentariul poate avea maximum 500 de caractere.',
    };
  }

  if (URL_REGEX.test(normalized)) {
    return {
      valid: false,
      sanitizedComment: normalized,
      error: 'Linkurile web și adresele URL nu sunt permise în comentarii.',
    };
  }

  if (EMAIL_REGEX.test(normalized)) {
    return {
      valid: false,
      sanitizedComment: normalized,
      error: 'Adresele de email nu sunt permise în comentarii (protecția datelor personale).',
    };
  }

  // Check for sequences resembling Romanian CNP (13 digits, even with spaces/hyphens)
  const compactDigits = normalized.replace(/[\s\-]+/g, '');
  const cnpMatch = compactDigits.match(CNP_CANDIDATE_REGEX);
  if (cnpMatch && (isValidCnpChecksum(cnpMatch[1]) || /^[1-8]\d{12}$/.test(cnpMatch[1]))) {
    return {
      valid: false,
      sanitizedComment: normalized,
      error: 'Nu sunt permise coduri numerice personale (CNP) sau serii de acte de identitate.',
    };
  }

  // Reject IBAN-like sequences (ROxx...)
  if (/\bRO\d{2}[A-Z]{4}[A-Z0-9]{16}\b/i.test(compactDigits)) {
    return {
      valid: false,
      sanitizedComment: normalized,
      error: 'Nu sunt permise coduri IBAN sau date bancare personale în comentarii.',
    };
  }

  const plain = stripDiacritics(normalized);
  for (const badWord of PROFANITY_LIST) {
    const escaped = badWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (regex.test(plain)) {
      return {
        valid: false,
        sanitizedComment: normalized,
        error: 'Comentariul conține limbaj vulgar sau licențios. Te rugăm să reformulezi civilizat.',
      };
    }
  }

  return { valid: true, sanitizedComment: normalized };
}

export interface TextValidationResult {
  valid: boolean;
  sanitized: string;
  error?: string;
}

export function slugifyRo(input: string): string {
  const clean = stripDiacritics(String(input || ''))
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return clean || 'discutie';
}

export function validateAuthorName(rawName: unknown): TextValidationResult {
  if (typeof rawName !== 'string') {
    return { valid: false, sanitized: '', error: 'Numele / pseudonimul este obligatoriu.' };
  }
  const normalized = rawName.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim();
  if (normalized.length < 2) {
    return { valid: false, sanitized: normalized, error: 'Pseudonimul trebuie să aibă cel puțin 2 caractere.' };
  }
  if (normalized.length > 35) {
    return { valid: false, sanitized: normalized, error: 'Pseudonimul poate avea maximum 35 de caractere.' };
  }
  if (URL_REGEX.test(normalized) || EMAIL_REGEX.test(normalized)) {
    return {
      valid: false,
      sanitized: normalized,
      error: 'Nu sunt permise linkuri sau adrese de email în pseudonim.',
    };
  }
  const plain = stripDiacritics(normalized);
  for (const badWord of PROFANITY_LIST) {
    const escaped = badWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (regex.test(plain)) {
      return {
        valid: false,
        sanitized: normalized,
        error: 'Te rugăm să alegi un pseudonim civilizat.',
      };
    }
  }
  return { valid: true, sanitized: normalized };
}

export function validateCommunityText(
  rawText: unknown,
  opts: { fieldLabel: string; minLen: number; maxLen: number; preserveNewlines?: boolean },
): TextValidationResult {
  if (typeof rawText !== 'string') {
    return { valid: false, sanitized: '', error: `${opts.fieldLabel} este obligatoriu.` };
  }

  let normalized = rawText.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\r\n?/g, '\n');
  if (opts.preserveNewlines) {
    normalized = normalized
      .split('\n')
      .map((line) => line.replace(/[ \t]+/g, ' ').trimEnd())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  } else {
    normalized = normalized.replace(/\s+/g, ' ').trim();
  }

  if (normalized.length < opts.minLen) {
    return {
      valid: false,
      sanitized: normalized,
      error: `${opts.fieldLabel} trebuie să conțină cel puțin ${opts.minLen} caractere.`,
    };
  }
  if (normalized.length > opts.maxLen) {
    return {
      valid: false,
      sanitized: normalized,
      error: `${opts.fieldLabel} poate avea maximum ${opts.maxLen} de caractere.`,
    };
  }
  if (URL_REGEX.test(normalized)) {
    return {
      valid: false,
      sanitized: normalized,
      error: `Linkurile web și adresele URL nu sunt permise în ${opts.fieldLabel.toLowerCase()}.`,
    };
  }
  if (EMAIL_REGEX.test(normalized)) {
    return {
      valid: false,
      sanitized: normalized,
      error: `Adresele de email nu sunt permise în ${opts.fieldLabel.toLowerCase()} (protecția datelor).`,
    };
  }

  const compactDigits = normalized.replace(/[\s\-]+/g, '');
  const cnpMatch = compactDigits.match(CNP_CANDIDATE_REGEX);
  if (cnpMatch && (isValidCnpChecksum(cnpMatch[1]) || /^[1-8]\d{12}$/.test(cnpMatch[1]))) {
    return {
      valid: false,
      sanitized: normalized,
      error: 'Nu sunt permise coduri numerice personale (CNP) sau serii de acte de identitate.',
    };
  }
  if (/\bRO\d{2}[A-Z]{4}[A-Z0-9]{16}\b/i.test(compactDigits)) {
    return {
      valid: false,
      sanitized: normalized,
      error: 'Nu sunt permise coduri IBAN sau date bancare personale.',
    };
  }

  const plain = stripDiacritics(normalized);
  for (const badWord of PROFANITY_LIST) {
    const escaped = badWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
    if (regex.test(plain)) {
      return {
        valid: false,
        sanitized: normalized,
        error: `${opts.fieldLabel} conține limbaj vulgar. Te rugăm să reformulezi civilizat.`,
      };
    }
  }

  return { valid: true, sanitized: normalized };
}

let cachedFallbackSalt: string | null = null;

export function hashIpAddress(ip: string): string {
  let salt = process.env['IP_HASH_SALT'];
  if (!salt || salt.length < 8) {
    if (!cachedFallbackSalt) {
      cachedFallbackSalt = crypto.randomBytes(32).toString('hex');
    }
    salt = cachedFallbackSalt;
  }
  return crypto.createHmac('sha256', salt).update(ip || 'unknown').digest('hex');
}

export function getClientIp(req: {
  ip?: string;
  headers: Record<string, string | string[] | undefined>;
}): string {
  if (process.env['TRUST_CLOUDFLARE'] === 'true') {
    const cfIp = req.headers['cf-connecting-ip'];
    if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim();
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) return realIp.trim();
  if (req.ip && req.ip.trim()) return req.ip.trim();
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return '127.0.0.1';
}
