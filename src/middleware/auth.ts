import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import { getAdminSetting, setAdminSettingIfAbsent, upsertAdminSetting } from '../db/queries.ts';

export interface AdminAuthRequest extends Request {
  adminIdentity?: {
    method: 'secret' | 'session' | 'basic';
    email?: string;
    username?: string;
  };
}

const SESSION_COOKIE_NAME = 'cms_admin_session';
const ADMIN_HASH_SETTING_KEY = 'admin_password_hash';
const ADMIN_USER_SETTING_KEY = 'admin_username';
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

// Ephemeral in-memory signing secret fallback (never persisted or put in .env.example)
const SESSION_SECRET =
  process.env['ADMIN_SESSION_SECRET']?.trim() || crypto.randomBytes(32).toString('hex');

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  const derivedHex = crypto.scryptSync(password, salt, 64).toString('hex');
  return safeEqual(derivedHex, expectedHex);
}

export async function getConfiguredAdminUsername(): Promise<string> {
  const dbUser = (await getAdminSetting(ADMIN_USER_SETTING_KEY))?.trim();
  if (dbUser && dbUser.length >= 2) {
    return dbUser;
  }
  return process.env['ADMIN_USER']?.trim() || 'admin';
}

export async function getPasswordAuthState(): Promise<{
  envConfigured: boolean;
  claimedInDb: boolean;
  needsFirstRunClaim: boolean;
  adminUser: string;
}> {
  const [dbHash, adminUser] = await Promise.all([
    getAdminSetting(ADMIN_HASH_SETTING_KEY),
    getConfiguredAdminUsername(),
  ]);
  const claimedInDb = Boolean(dbHash);
  const envPass = process.env['ADMIN_PASSWORD']?.trim();
  const envConfigured = Boolean(envPass && envPass.length > 0);
  return {
    envConfigured,
    claimedInDb,
    needsFirstRunClaim: !claimedInDb && !envConfigured,
    adminUser,
  };
}

export async function verifyAdminPassword(password: string): Promise<boolean> {
  if (!password) return false;
  const dbHash = await getAdminSetting(ADMIN_HASH_SETTING_KEY);
  if (dbHash) {
    return verifyPasswordScrypt(password, dbHash);
  }
  const envPass = process.env['ADMIN_PASSWORD']?.trim();
  if (envPass && envPass.length > 0) {
    return safeEqual(password, envPass);
  }
  return false;
}

export async function changeAdminCredentials(params: {
  currentPassword: string;
  newPassword?: string;
  newUsername?: string;
}): Promise<{ ok: boolean; username?: string; error?: string }> {
  if (!(await verifyAdminPassword(params.currentPassword))) {
    return { ok: false, error: 'Parola curentă este incorectă.' };
  }

  const nextUser = typeof params.newUsername === 'string' ? params.newUsername.trim() : '';
  const nextPass = typeof params.newPassword === 'string' ? params.newPassword : '';

  if (!nextUser && !nextPass) {
    return { ok: false, error: 'Introdu o parolă nouă sau un nume de utilizator nou.' };
  }

  if (nextUser && !/^[a-zA-Z0-9._-]{2,40}$/.test(nextUser)) {
    return {
      ok: false,
      error: 'Utilizatorul poate conține între 2 și 40 caractere (litere, cifre, ., _, -).',
    };
  }

  if (nextPass && (nextPass.length < 8 || nextPass.length > 128)) {
    return { ok: false, error: 'Parola nouă trebuie să aibă între 8 și 128 de caractere.' };
  }

  if (nextUser) {
    await upsertAdminSetting(ADMIN_USER_SETTING_KEY, nextUser);
  }
  if (nextPass) {
    await upsertAdminSetting(ADMIN_HASH_SETTING_KEY, hashPasswordScrypt(nextPass));
  }

  const finalUsername = nextUser || (await getConfiguredAdminUsername());
  return { ok: true, username: finalUsername };
}

export async function claimInitialAdminPassword(password: string): Promise<{ ok: boolean; error?: string }> {
  const state = await getPasswordAuthState();
  if (state.envConfigured) {
    return { ok: false, error: 'Parola de administrare este deja configurată prin variabila ADMIN_PASSWORD.' };
  }
  if (state.claimedInDb) {
    return { ok: false, error: 'Parola inițială de administrare a fost deja configurată.' };
  }
  if (password.length < 8) {
    return { ok: false, error: 'Parola trebuie să aibă cel puțin 8 caractere.' };
  }
  const hashed = hashPasswordScrypt(password);
  const saved = await setAdminSettingIfAbsent(ADMIN_HASH_SETTING_KEY, hashed);
  if (!saved) {
    return { ok: false, error: 'Parola inițială de administrare a fost deja configurată.' };
  }
  return { ok: true };
}

function signSessionToken(username: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({ u: username, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifySessionToken(token: string): { u: string; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (!safeEqual(sig, expectedSig)) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      u: string;
      exp: number;
    };
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) return null;
    return decoded;
  } catch {
    return null;
  }
}

function isHttpsRequest(req: Request): boolean {
  const forwardedProto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim().toLowerCase();
  if (forwardedProto === 'https') return true;
  if (forwardedProto === 'http') return false;
  if (req.secure) return true;
  return (process.env['APP_URL'] || '').trim().toLowerCase().startsWith('https://');
}

export function setAdminSessionCookie(req: Request, res: Response, username: string) {
  const token = signSessionToken(username);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttpsRequest(req),
    sameSite: 'lax',
    maxAge: SESSION_TTL_SECONDS * 1000,
    path: '/',
  });
}

export function clearAdminSessionCookie(req: Request, res: Response) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: isHttpsRequest(req),
    sameSite: 'lax',
    path: '/',
  });
}

function hasValidCsrfCheck(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
    return true;
  }
  const origin = req.headers['origin'];
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      return originHost === host;
    } catch {
      return false;
    }
  }
  return false;
}

export const requireAdmin = async (
  req: AdminAuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  // 1. x-admin-secret Header (timing-safe comparison against ADMIN_API_SECRET)
  const rawSecretHeader = req.headers['x-admin-secret'];
  const headerSecret = Array.isArray(rawSecretHeader) ? rawSecretHeader[0] : rawSecretHeader;
  if (typeof headerSecret === 'string' && headerSecret.trim().length > 0) {
    const configuredSecret = process.env['ADMIN_API_SECRET']?.trim();
    if (
      configuredSecret &&
      configuredSecret.length >= 16 &&
      safeEqual(headerSecret.trim(), configuredSecret)
    ) {
      req.adminIdentity = { method: 'secret', username: 'api-secret' };
      next();
      return;
    }
    res.status(401).json({ error: 'Cheie x-admin-secret invalidă.' });
    return;
  }

  const authHeader = req.headers.authorization;

  // 2. HTTP Basic Auth (for VPS scripts / curl / classic browser login)
  if (authHeader && authHeader.startsWith('Basic ')) {
    try {
      const decoded = Buffer.from(authHeader.slice('Basic '.length).trim(), 'base64').toString('utf8');
      const sep = decoded.indexOf(':');
      if (sep !== -1) {
        const username = decoded.slice(0, sep);
        const password = decoded.slice(sep + 1);
        const expectedUser = await getConfiguredAdminUsername();
        if (safeEqual(username, expectedUser) && (await verifyAdminPassword(password))) {
          req.adminIdentity = { method: 'basic', username };
          next();
          return;
        }
      }
    } catch {
      // fall through
    }
    res.status(401).json({ error: 'Credențiale de administrare invalide.' });
    return;
  }

  // 3. Signed HttpOnly Admin Session Cookie
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    if (!hasValidCsrfCheck(req)) {
      res.status(403).json({ error: 'Verificarea originii cererii a eșuat.' });
      return;
    }
    const session = verifySessionToken(cookieToken);
    if (session) {
      req.adminIdentity = { method: 'session', username: session.u };
      next();
      return;
    }
  }

  res.status(401).json({ error: 'Autentificare necesară pentru panoul de administrare.' });
};
