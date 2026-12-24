export function isTurnstileEnabled(): boolean {
  return Boolean(
    process.env['TURNSTILE_SITE_KEY']?.trim() && process.env['TURNSTILE_SECRET_KEY']?.trim(),
  );
}

export function getTurnstileSiteKey(): string {
  return process.env['TURNSTILE_SITE_KEY']?.trim() || '';
}

export async function verifyTurnstileToken(token: string | undefined, remoteIp: string): Promise<boolean> {
  if (!isTurnstileEnabled()) {
    return true;
  }

  if (!token || typeof token !== 'string' || !token.trim()) {
    return false;
  }

  try {
    const body = new URLSearchParams();
    body.set('secret', process.env['TURNSTILE_SECRET_KEY']!.trim());
    body.set('response', token.trim());
    if (remoteIp) body.set('remoteip', remoteIp);

    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });

    if (!response.ok) return false;
    const data = (await response.json()) as { success?: boolean };
    return Boolean(data.success);
  } catch (error) {
    console.error('Turnstile verification error:', error);
    return false;
  }
}
