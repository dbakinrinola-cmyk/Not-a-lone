import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const ROOT_DIR = process.cwd();
export const STORAGE_DIR = path.resolve(ROOT_DIR, 'storage');
export const PRIVATE_STORAGE_DIR = path.resolve(STORAGE_DIR, 'private');
export const DEFAULT_PDF_STORAGE_NAME = 'Not_Alone_-_Adebayo_Akinrinola.pdf';
export const FIXED_PRICE_NGN = 0;
export const FIXED_PRICE_KOBO = 0;
export const FIXED_CURRENCY = 'NGN';

export interface BookSettings {
  id: number;
  title: string;
  subtitle: string;
  author: string;
  isbn: string;
  publisher: string;
  publicationDate: string;
  pageCount: number;
  priceNgn: number;
  currency: string;
  description: string;
  downloadTtlHours: number;
  activePdfFilename: string;
  activePdfStorageName: string;
  activePdfSizeBytes: number;
  activePdfSha256: string;
  activePdfUpdatedAt: string;
}

export interface PaymentRecord {
  id: number;
  reference: string;
  email: string;
  amount_kobo: number;
  currency: string;
  status: 'pending' | 'success' | 'failed';
  paystack_transaction_id: string | null;
  paystack_status: string | null;
  gateway_response: string | null;
  channel: string | null;
  paid_at: string | null;
  verified_at: string | null;
  confirmation_email_sent: number;
  created_at: string;
  updated_at: string;
}

export interface DownloadTokenRecord {
  id: number;
  token_hash: string;
  payment_id: number;
  reference: string;
  email: string;
  expires_at: string;
  revoked: number;
  download_count: number;
  last_downloaded_at: string | null;
  created_at: string;
}

export interface DownloadLogRecord {
  id: number;
  token_id: number | null;
  payment_id: number | null;
  reference: string | null;
  email: string | null;
  outcome: 'completed' | 'expired' | 'revoked' | 'invalid' | 'unpaid' | 'file_missing';
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface EmailLogRecord {
  id: number;
  recipient: string;
  subject: string;
  email_type: 'purchase_confirmation' | 'recovery_verification';
  reference: string | null;
  status: 'sent' | 'smtp_unconfigured' | 'failed';
  error_message: string | null;
  body_preview: string | null;
  created_at: string;
}

export function resolvePrivatePdfPath(storageName: string): string {
  const safeName = path.basename(storageName);
  const resolved = path.resolve(PRIVATE_STORAGE_DIR, safeName);
  if (!resolved.startsWith(PRIVATE_STORAGE_DIR + path.sep)) {
    throw new Error('Invalid storage path outside private directory');
  }
  return resolved;
}

export function computeFileDigest(filePath: string): { sizeBytes: number; sha256: string } {
  const buf = fs.readFileSync(filePath);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  return { sizeBytes: buf.length, sha256 };
}

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) {
    return dbInstance;
  }

  fs.mkdirSync(PRIVATE_STORAGE_DIR, { recursive: true });

  // Safety check: if the uploaded PDF ever exists in public/assets/aistudio, move it into private storage
  const legacyPublicPdf = path.resolve(
    ROOT_DIR,
    'public',
    'assets',
    'aistudio',
    'Not_Alone_-_Adebayo_Akinrinola-1_5b49ad22.pdf'
  );
  const targetDefaultPdf = resolvePrivatePdfPath(DEFAULT_PDF_STORAGE_NAME);
  if (fs.existsSync(legacyPublicPdf)) {
    if (!fs.existsSync(targetDefaultPdf)) {
      fs.copyFileSync(legacyPublicPdf, targetDefaultPdf);
    }
    fs.unlinkSync(legacyPublicPdf);
  }

  const dbPath = process.env.SQLITE_DB_PATH
    ? path.resolve(process.env.SQLITE_DB_PATH)
    : path.resolve(STORAGE_DIR, 'not_alone.db');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS book_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      author TEXT NOT NULL,
      isbn TEXT NOT NULL,
      publisher TEXT NOT NULL,
      publication_date TEXT NOT NULL,
      page_count INTEGER NOT NULL,
      price_ngn INTEGER NOT NULL,
      currency TEXT NOT NULL,
      description TEXT NOT NULL,
      download_ttl_hours INTEGER NOT NULL,
      active_pdf_filename TEXT NOT NULL,
      active_pdf_storage_name TEXT NOT NULL,
      active_pdf_size_bytes INTEGER NOT NULL,
      active_pdf_sha256 TEXT NOT NULL,
      active_pdf_updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reference TEXT UNIQUE NOT NULL,
      email TEXT NOT NULL,
      amount_kobo INTEGER NOT NULL,
      currency TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('pending', 'success', 'failed')),
      paystack_transaction_id TEXT,
      paystack_status TEXT,
      gateway_response TEXT,
      channel TEXT,
      paid_at TEXT,
      verified_at TEXT,
      confirmation_email_sent INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_payments_email ON payments(LOWER(email));
    CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);

    CREATE TABLE IF NOT EXISTS download_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT UNIQUE NOT NULL,
      payment_id INTEGER NOT NULL REFERENCES payments(id),
      reference TEXT NOT NULL,
      email TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked INTEGER NOT NULL DEFAULT 0,
      download_count INTEGER NOT NULL DEFAULT 0,
      last_downloaded_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_download_tokens_payment_id ON download_tokens(payment_id);

    CREATE TABLE IF NOT EXISTS download_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_id INTEGER,
      payment_id INTEGER,
      reference TEXT,
      email TEXT,
      outcome TEXT NOT NULL CHECK (outcome IN ('completed', 'expired', 'revoked', 'invalid', 'unpaid', 'file_missing')),
      ip_address TEXT,
      user_agent TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS recovery_codes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_recovery_codes_email ON recovery_codes(LOWER(email));

    CREATE TABLE IF NOT EXISTS email_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient TEXT NOT NULL,
      subject TEXT NOT NULL,
      email_type TEXT NOT NULL CHECK (email_type IN ('purchase_confirmation', 'recovery_verification')),
      reference TEXT,
      status TEXT NOT NULL CHECK (status IN ('sent', 'smtp_unconfigured', 'failed')),
      error_message TEXT,
      body_preview TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_credentials (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const existingBook = db.prepare('SELECT id FROM book_settings WHERE id = 1').get();
  if (!existingBook) {
    let sizeBytes = 0;
    let sha256 = '';
    if (fs.existsSync(targetDefaultPdf)) {
      const digest = computeFileDigest(targetDefaultPdf);
      sizeBytes = digest.sizeBytes;
      sha256 = digest.sha256;
    }
    const defaultTtl = Math.max(
      1,
      Math.min(720, Number.parseInt(process.env.DOWNLOAD_LINK_TTL_HOURS || '24', 10) || 24)
    );
    const defaultDescription =
      'It is not the will of God for anyone to live in depression. God has provided a way out of depression through His word and the Holy Spirit. In these troubled times, it is important to learn how to deal with depression and loneliness in God’s own way.\n\nAcross twelve candid, scripture-grounded chapters, Adebayo Akinrinola examines loneliness in a hyper-connected world, emotional imprisonment, navigating single life and grief, drawing strength from the Joy of the Lord and the Holy Spirit, the healing power of sincere human connection, and knowing when to seek wise professional help.';

    db.prepare(`
      INSERT INTO book_settings (
        id, title, subtitle, author, isbn, publisher, publication_date, page_count,
        price_ngn, currency, description, download_ttl_hours,
        active_pdf_filename, active_pdf_storage_name, active_pdf_size_bytes, active_pdf_sha256, active_pdf_updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      1,
      'NOT ALONE',
      'Dealing with loneliness. Overcoming depression.',
      'Adebayo Akinrinola',
      '978-3-7487-6964-4',
      'BookRix GmbH & Co. KG',
      'December 27th, 2020',
      54,
      FIXED_PRICE_NGN,
      FIXED_CURRENCY,
      defaultDescription,
      defaultTtl,
      'Not_Alone_-_Adebayo_Akinrinola.pdf',
      DEFAULT_PDF_STORAGE_NAME,
      sizeBytes,
      sha256,
      new Date().toISOString()
    );
  } else {
    db.prepare('UPDATE book_settings SET price_ngn = 0 WHERE id = 1').run();
  }

  dbInstance = db;
  return db;
}

export function getBookSettings(): BookSettings {
  const db = getDb();
  const row = db.prepare('SELECT * FROM book_settings WHERE id = 1').get() as Record<string, unknown>;
  return {
    id: Number(row.id),
    title: String(row.title),
    subtitle: String(row.subtitle),
    author: String(row.author),
    isbn: String(row.isbn),
    publisher: String(row.publisher),
    publicationDate: String(row.publication_date),
    pageCount: Number(row.page_count),
    priceNgn: FIXED_PRICE_NGN,
    currency: FIXED_CURRENCY,
    description: String(row.description),
    downloadTtlHours: Number(row.download_ttl_hours),
    activePdfFilename: String(row.active_pdf_filename),
    activePdfStorageName: String(row.active_pdf_storage_name),
    activePdfSizeBytes: Number(row.active_pdf_size_bytes),
    activePdfSha256: String(row.active_pdf_sha256),
    activePdfUpdatedAt: String(row.active_pdf_updated_at),
  };
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}
