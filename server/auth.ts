import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getDb } from './db.ts';

// Ephemeral fallback secret in process memory if SESSION_SECRET is unset
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

export function getSessionSecret(): string {
  return process.env.SESSION_SECRET?.trim() || EPHEMERAL_SECRET;
}

function sha256Digest(input: string): Buffer {
  return crypto.createHash('sha256').update(input, 'utf8').digest();
}

export function hasEnvAdminPasscode(): boolean {
  return Boolean(process.env.ADMIN_PASSCODE?.trim());
}

export function isAdminSetupRequired(): boolean {
  if (hasEnvAdminPasscode()) {
    return false;
  }
  const db = getDb();
  const existing = db.prepare('SELECT id FROM admin_credentials WHERE id = 1').get();
  return !existing;
}

export function claimInitialAdminPassword(password: string): { ok: boolean; error?: string } {
  if (hasEnvAdminPasscode()) {
    return { ok: false, error: 'Admin passcode is managed via server environment.' };
  }
  if (!password || password.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' };
  }

  const db = getDb();
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');

  db.exec('BEGIN IMMEDIATE;');
  try {
    const existing = db.prepare('SELECT id FROM admin_credentials WHERE id = 1').get();
    if (existing) {
      db.exec('ROLLBACK;');
      return { ok: false, error: 'Admin account has already been initialized.' };
    }
    db.prepare(
      'INSERT INTO admin_credentials (id, password_hash, password_salt, created_at) VALUES (1, ?, ?, ?)'
    ).run(derived, salt, new Date().toISOString());
    db.exec('COMMIT;');
    return { ok: true };
  } catch (err) {
    db.exec('ROLLBACK;');
    return { ok: false, error: err instanceof Error ? err.message : 'Failed to initialize admin' };
  }
}

export function verifyAdminPassword(password: string): boolean {
  if (!password) {
    return false;
  }
  const envPasscode = process.env.ADMIN_PASSCODE?.trim();
  if (envPasscode) {
    return crypto.timingSafeEqual(sha256Digest(password), sha256Digest(envPasscode));
  }

  const db = getDb();
  const row = db
    .prepare('SELECT password_hash, password_salt FROM admin_credentials WHERE id = 1')
    .get() as { password_hash: string; password_salt: string } | undefined;

  if (!row) {
    return false;
  }

  const derived = crypto.scryptSync(password, row.password_salt, 64);
  const stored = Buffer.from(row.password_hash, 'hex');
  if (derived.length !== stored.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, stored);
}

export function issueAdminSessionToken(): { token: string; expiresAt: string } {
  const expiresAtMs = Date.now() + 24 * 60 * 60 * 1000;
  const payload = Buffer.from(
    JSON.stringify({ role: 'admin', exp: expiresAtMs, jti: crypto.randomBytes(12).toString('hex') }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');
  return {
    token: `${payload}.${sig}`,
    expiresAt: new Date(expiresAtMs).toISOString(),
  };
}

export function verifyAdminSessionToken(token: string | undefined): boolean {
  if (!token) {
    return false;
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return false;
  }
  const [payload, sig] = parts;
  if (!payload || !sig) {
    return false;
  }
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const bearer =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;

  if (!verifyAdminSessionToken(bearer)) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  next();
}
