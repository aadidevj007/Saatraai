import { createHmac, timingSafeEqual } from 'node:crypto';

const ADMIN_SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const INSECURE_ADMIN_SECRET = 'changeme-set-ADMIN_SECRET-in-env';
const ADMIN_SECRET_TEMPLATE = 'generate-a-long-random-hex-string';

export function isAdminSecretConfigured(secret: string | undefined): secret is string {
  const normalized = secret?.trim();
  return Boolean(
    normalized &&
    normalized.length >= 32 &&
    normalized !== INSECURE_ADMIN_SECRET &&
    normalized !== ADMIN_SECRET_TEMPLATE,
  );
}

export function signAdminToken(username: string, secret: string): string {
  const payload = `${username}:${Date.now()}`;
  const signature = createHmac('sha256', secret).update(payload).digest('hex');
  return Buffer.from(`${payload}:${signature}`).toString('base64url');
}

export function verifyAdminToken(token: string, secret: string | undefined): boolean {
  if (!token || !isAdminSecretConfigured(secret)) return false;

  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const signatureSeparator = decoded.lastIndexOf(':');
    if (signatureSeparator <= 0) return false;

    const payload = decoded.slice(0, signatureSeparator);
    const suppliedSignature = decoded.slice(signatureSeparator + 1);
    if (!/^[a-f0-9]{64}$/i.test(suppliedSignature)) return false;

    const payloadSeparator = payload.lastIndexOf(':');
    if (payloadSeparator <= 0) return false;
    const username = payload.slice(0, payloadSeparator);
    const issuedAt = Number(payload.slice(payloadSeparator + 1));
    const now = Date.now();
    if (!username || !Number.isSafeInteger(issuedAt) || issuedAt <= 0 || issuedAt > now) return false;
    if (now - issuedAt >= ADMIN_SESSION_TTL_MS) return false;

    const expectedSignature = createHmac('sha256', secret).update(payload).digest();
    const actualSignature = Buffer.from(suppliedSignature, 'hex');
    return actualSignature.length === expectedSignature.length && timingSafeEqual(actualSignature, expectedSignature);
  } catch {
    return false;
  }
}
