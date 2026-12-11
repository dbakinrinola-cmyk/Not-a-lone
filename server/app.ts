import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import multer from 'multer';
import {
  claimInitialAdminPassword,
  getSessionSecret,
  hasEnvAdminPasscode,
  isAdminSetupRequired,
  issueAdminSessionToken,
  requireAdmin,
  verifyAdminPassword,
  verifyAdminSessionToken,
} from './auth.ts';
import {
  computeFileDigest,
  DEFAULT_PDF_STORAGE_NAME,
  FIXED_CURRENCY,
  FIXED_PRICE_KOBO,
  FIXED_PRICE_NGN,
  getBookSettings,
  getDb,
  hashToken,
  PRIVATE_STORAGE_DIR,
  resolvePrivatePdfPath,
  type DownloadLogRecord,
  type DownloadTokenRecord,
  type EmailLogRecord,
  type PaymentRecord,
} from './db.ts';
import {
  isSmtpConfigured,
  sendPurchaseConfirmationEmail,
  sendRecoveryVerificationEmail,
} from './mailer.ts';
import {
  initializePaystackTransaction,
  isPaystackConfigured,
  verifyPaystackTransaction,
  verifyPaystackWebhookSignature,
} from './paystack.ts';

const CHAPTERS = [
  { number: 1, title: 'Loneliness', page: 1 },
  { number: 2, title: 'In the Midst of a Crowd', page: 5 },
  { number: 3, title: 'Joseph, a Slave in a Strange Land', page: 9 },
  { number: 4, title: 'Emotional Imprisonment', page: 14 },
  { number: 5, title: 'Dealing With Single Life', page: 18 },
  { number: 6, title: 'The Holy Spirit', page: 22 },
  { number: 7, title: 'Depression', page: 25 },
  { number: 8, title: 'The Joy of the Lord', page: 32 },
  { number: 9, title: 'Power of a Hug', page: 35 },
  { number: 10, title: 'Dealing With a Loss', page: 38 },
  { number: 11, title: 'Seek Professional Help', page: 41 },
  { number: 12, title: "God Won't Let You Give Up", page: 43 },
];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function getBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const proto =
    (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim() ||
    req.protocol ||
    'http';
  const host =
    (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() ||
    req.get('host') ||
    'localhost:3000';
  return `${proto}://${host}`;
}

function createDownloadTokenForPayment(payment: PaymentRecord, ttlHours: number): {
  rawToken: string;
  expiresAt: string;
} {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlHours * 60 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO download_tokens (
      token_hash, payment_id, reference, email, expires_at, revoked, download_count, created_at
    ) VALUES (?, ?, ?, ?, ?, 0, 0, ?)
  `).run(tokenHash, payment.id, payment.reference, payment.email, expiresAt, now.toISOString());

  return { rawToken, expiresAt };
}

function logDownloadAttempt(params: {
  tokenId: number | null;
  paymentId: number | null;
  reference: string | null;
  email: string | null;
  outcome: DownloadLogRecord['outcome'];
  req: Request;
}) {
  const db = getDb();
  const ip =
    (params.req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() ||
    params.req.ip ||
    null;
  const userAgent = params.req.get('user-agent')?.slice(0, 300) || null;
  db.prepare(`
    INSERT INTO download_logs (
      token_id, payment_id, reference, email, outcome, ip_address, user_agent, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.tokenId,
    params.paymentId,
    params.reference,
    params.email,
    params.outcome,
    ip,
    userAgent,
    new Date().toISOString()
  );
}

function hashRecoveryCode(email: string, code: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`${normalizeEmail(email)}:${code.trim()}`)
    .digest('hex');
}

interface ConfirmResult {
  payment: PaymentRecord;
  newlyConfirmed: boolean;
}

function recordVerifiedSuccessPayment(params: {
  reference: string;
  email: string;
  amountKobo: number;
  currency: string;
  paystackTransactionId: string | null;
  paystackStatus: string;
  gatewayResponse: string | null;
  channel: string | null;
  paidAt: string | null;
}): ConfirmResult {
  if (params.amountKobo !== FIXED_PRICE_KOBO) {
    throw new Error(
      `Invalid payment amount: expected ${FIXED_PRICE_KOBO} kobo, received ${params.amountKobo}`
    );
  }
  if (params.currency.toUpperCase() !== FIXED_CURRENCY) {
    throw new Error(
      `Invalid payment currency: expected ${FIXED_CURRENCY}, received ${params.currency}`
    );
  }

  const db = getDb();
  const nowIso = new Date().toISOString();

  db.exec('BEGIN IMMEDIATE;');
  try {
    const existing = db
      .prepare('SELECT * FROM payments WHERE reference = ?')
      .get(params.reference) as PaymentRecord | undefined;

    if (existing) {
      if (existing.status === 'success') {
        db.exec('COMMIT;');
        return { payment: existing, newlyConfirmed: false };
      }

      db.prepare(`
        UPDATE payments
        SET status = 'success',
            paystack_transaction_id = ?,
            paystack_status = ?,
            gateway_response = ?,
            channel = ?,
            paid_at = ?,
            verified_at = ?,
            updated_at = ?
        WHERE id = ?
      `).run(
        params.paystackTransactionId,
        params.paystackStatus,
        params.gatewayResponse,
        params.channel,
        params.paidAt || nowIso,
        nowIso,
        nowIso,
        existing.id
      );

      const updated = db
        .prepare('SELECT * FROM payments WHERE id = ?')
        .get(existing.id) as unknown as PaymentRecord;
      db.exec('COMMIT;');
      return { payment: updated, newlyConfirmed: true };
    }

    // In case webhook arrives before local row (unlikely, but safe if reference came from our Paystack init)
    const normalizedEmail = normalizeEmail(params.email);
    const info = db.prepare(`
      INSERT INTO payments (
        reference, email, amount_kobo, currency, status,
        paystack_transaction_id, paystack_status, gateway_response, channel,
        paid_at, verified_at, confirmation_email_sent, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'success', ?, ?, ?, ?, ?, ?, 0, ?, ?)
    `).run(
      params.reference,
      normalizedEmail,
      params.amountKobo,
      FIXED_CURRENCY,
      params.paystackTransactionId,
      params.paystackStatus,
      params.gatewayResponse,
      params.channel,
      params.paidAt || nowIso,
      nowIso,
      nowIso,
      nowIso
    );

    const inserted = db
      .prepare('SELECT * FROM payments WHERE id = ?')
      .get(Number(info.lastInsertRowid)) as unknown as PaymentRecord;
    db.exec('COMMIT;');
    return { payment: inserted, newlyConfirmed: true };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

async function issueDownloadAndEmailIfNeeded(
  payment: PaymentRecord,
  baseUrl: string
): Promise<{
  rawToken: string;
  expiresAt: string;
  ttlHours: number;
  emailStatus: string;
}> {
  const db = getDb();
  const book = getBookSettings();
  const ttlHours = book.downloadTtlHours;
  const { rawToken, expiresAt } = createDownloadTokenForPayment(payment, ttlHours);

  let emailStatus = payment.confirmation_email_sent ? 'already_sent' : 'pending';

  if (!payment.confirmation_email_sent) {
    // Atomically claim the email dispatch lock to avoid duplicate emails from concurrent webhook + callback
    const lockResult = db
      .prepare(
        'UPDATE payments SET confirmation_email_sent = 1, updated_at = ? WHERE id = ? AND confirmation_email_sent = 0'
      )
      .run(new Date().toISOString(), payment.id);

    if (lockResult.changes > 0) {
      const dispatch = await sendPurchaseConfirmationEmail({
        to: payment.email,
        bookTitle: book.title,
        author: book.author,
        amountFormatted: `₦${FIXED_PRICE_NGN.toLocaleString('en-NG')} ${FIXED_CURRENCY}`,
        reference: payment.reference,
        downloadPageUrl: `${baseUrl}/download/${rawToken}`,
        directDownloadUrl: `${baseUrl}/api/downloads/${rawToken}`,
        recoveryUrl: `${baseUrl}/recover`,
        ttlHours,
        expiresAtIso: expiresAt,
      });
      emailStatus = dispatch.status;
      if (dispatch.status === 'failed') {
        // Allow retry if SMTP transiently failed
        db.prepare('UPDATE payments SET confirmation_email_sent = 0 WHERE id = ?').run(payment.id);
      }
    } else {
      emailStatus = 'already_sent';
    }
  }

  return { rawToken, expiresAt, ttlHours, emailStatus };
}

export function createApp() {
  const app = express();
  app.set('trust proxy', true);

  // Security headers compatible with AI Studio iframe
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Never expose private PDFs through unrestricted URLs
  app.use('/storage', (_req, res) => {
    res.status(403).json({ error: 'Direct access to private files is forbidden.' });
  });
  app.use((req, res, next) => {
    if (
      req.path.toLowerCase().endsWith('.pdf') &&
      !req.path.startsWith('/api/downloads/') &&
      !req.path.startsWith('/api/ebook/') &&
      !req.path.startsWith('/api/admin/ebook/download')
    ) {
      res.status(403).json({ error: 'Direct PDF access is forbidden.' });
      return;
    }
    next();
  });

  // Paystack webhook MUST read raw Buffer before express.json() for accurate HMAC-SHA512 verification
  app.post(
    '/api/webhooks/paystack',
    express.raw({ type: 'application/json', limit: '2mb' }),
    async (req: Request, res: Response) => {
      try {
        const signature = req.headers['x-paystack-signature'] as string | undefined;
        const rawBody = Buffer.isBuffer(req.body)
          ? req.body
          : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || ''));

        if (!verifyPaystackWebhookSignature(rawBody, signature)) {
          res.status(401).json({ error: 'Invalid Paystack webhook signature.' });
          return;
        }

        const event = JSON.parse(rawBody.toString('utf8')) as {
          event?: string;
          data?: {
            id?: number | string;
            reference?: string;
            amount?: number;
            currency?: string;
            status?: string;
            gateway_response?: string;
            channel?: string;
            paid_at?: string;
            customer?: { email?: string };
          };
        };

        const eventName = event.event;
        const data = event.data;

        if (!data?.reference) {
          res.status(400).json({ error: 'Missing transaction reference in webhook payload.' });
          return;
        }

        const db = getDb();

        if (eventName === 'charge.success') {
          if (data.status !== 'success') {
            res.status(200).json({ received: true, ignored: 'status_not_success' });
            return;
          }

          const amountKobo = Number(data.amount);
          const currency = String(data.currency || '').toUpperCase();
          if (amountKobo !== FIXED_PRICE_KOBO || currency !== FIXED_CURRENCY) {
            db.prepare(`
              UPDATE payments
              SET status = 'failed',
                  paystack_transaction_id = ?,
                  paystack_status = ?,
                  gateway_response = ?,
                  updated_at = ?
              WHERE reference = ? AND status != 'success'
            `).run(
              data.id ? String(data.id) : null,
              String(data.status || 'invalid_amount_or_currency'),
              `Rejected webhook: expected ${FIXED_PRICE_KOBO} ${FIXED_CURRENCY}, got ${amountKobo} ${currency}`,
              new Date().toISOString(),
              data.reference
            );
            res.status(200).json({ received: true, rejected: 'amount_or_currency_mismatch' });
            return;
          }

          const customerEmail = data.customer?.email || '';
          const { payment, newlyConfirmed } = recordVerifiedSuccessPayment({
            reference: data.reference,
            email: customerEmail,
            amountKobo,
            currency,
            paystackTransactionId: data.id ? String(data.id) : null,
            paystackStatus: String(data.status),
            gatewayResponse: data.gateway_response || 'Approved',
            channel: data.channel || null,
            paidAt: data.paid_at || null,
          });

          if (newlyConfirmed || !payment.confirmation_email_sent) {
            await issueDownloadAndEmailIfNeeded(payment, getBaseUrl(req));
          }

          res.status(200).json({ received: true, status: 'confirmed' });
          return;
        }

        if (eventName === 'charge.failed') {
          db.prepare(`
            UPDATE payments
            SET status = 'failed',
                paystack_transaction_id = ?,
                paystack_status = ?,
                gateway_response = ?,
                updated_at = ?
            WHERE reference = ? AND status = 'pending'
          `).run(
            data.id ? String(data.id) : null,
            String(data.status || 'failed'),
            data.gateway_response || 'Payment failed',
            new Date().toISOString(),
            data.reference
          );
          res.status(200).json({ received: true, status: 'failed_recorded' });
          return;
        }

        res.status(200).json({ received: true });
      } catch (err) {
        console.error('Webhook processing error:', err);
        res.status(500).json({ error: 'Webhook processing error.' });
      }
    }
  );

  app.use(express.json({ limit: '2mb' }));

  // Initialize database on app creation
  getDb();

  // --- Public Storefront Book Info ---
  app.get('/api/book', (_req: Request, res: Response) => {
    const book = getBookSettings();
    res.json({
      title: book.title,
      subtitle: book.subtitle,
      author: book.author,
      isbn: book.isbn,
      publisher: book.publisher,
      publicationDate: book.publicationDate,
      pageCount: book.pageCount,
      priceNgn: 0,
      isFree: true,
      currency: FIXED_CURRENCY,
      description: book.description,
      downloadTtlHours: book.downloadTtlHours,
      fileSizeBytes: book.activePdfSizeBytes,
      chapters: CHAPTERS,
      paystackConfigured: isPaystackConfigured(),
      smtpConfigured: isSmtpConfigured(),
    });
  });

  // --- Free Direct PDF Download (Attachment Only, Logged) ---
  app.get(['/api/ebook/download', '/api/ebook/Not_Alone_-_Adebayo_Akinrinola.pdf'], (req: Request, res: Response) => {
    const book = getBookSettings();
    let pdfPath: string;
    try {
      pdfPath = resolvePrivatePdfPath(book.activePdfStorageName);
    } catch {
      logDownloadAttempt({
        tokenId: null,
        paymentId: null,
        reference: 'FREE_DOWNLOAD',
        email: null,
        outcome: 'file_missing',
        req,
      });
      res.status(500).json({ error: 'Ebook file path error.' });
      return;
    }

    if (!fs.existsSync(pdfPath)) {
      logDownloadAttempt({
        tokenId: null,
        paymentId: null,
        reference: 'FREE_DOWNLOAD',
        email: null,
        outcome: 'file_missing',
        req,
      });
      res.status(404).json({ error: 'Ebook PDF file could not be located on the server.' });
      return;
    }

    logDownloadAttempt({
      tokenId: null,
      paymentId: null,
      reference: 'FREE_DOWNLOAD',
      email: 'free-reader',
      outcome: 'completed',
      req,
    });

    const downloadName = path.basename(book.activePdfFilename).replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(pdfPath);
  });

  // --- Paystack Checkout Initialization ---
  app.post('/api/payments/initialize', async (req: Request, res: Response) => {
    try {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
      const email = normalizeEmail(rawEmail);

      if (!EMAIL_REGEX.test(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      if (!isPaystackConfigured()) {
        res.status(503).json({
          code: 'PAYSTACK_NOT_CONFIGURED',
          error:
            'Paystack checkout is not configured yet. Please set PAYSTACK_SECRET_KEY in the server environment secrets.',
        });
        return;
      }

      const book = getBookSettings();
      const reference = `NA-${Date.now()}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
      const nowIso = new Date().toISOString();
      const db = getDb();

      db.prepare(`
        INSERT INTO payments (
          reference, email, amount_kobo, currency, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'pending', ?, ?)
      `).run(reference, email, FIXED_PRICE_KOBO, FIXED_CURRENCY, nowIso, nowIso);

      const baseUrl = getBaseUrl(req);
      const callbackUrl = `${baseUrl}/?reference=${encodeURIComponent(reference)}`;

      const initData = await initializePaystackTransaction({
        email,
        amountKobo: FIXED_PRICE_KOBO,
        currency: FIXED_CURRENCY,
        reference,
        callbackUrl,
        metadata: {
          book_title: book.title,
          author: book.author,
          isbn: book.isbn,
          custom_fields: [
            { display_name: 'Book', variable_name: 'book', value: book.title },
            { display_name: 'Author', variable_name: 'author', value: book.author },
          ],
        },
      });

      res.json({
        reference,
        authorizationUrl: initData.authorization_url,
        accessCode: initData.access_code,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not initialize Paystack checkout.';
      res.status(502).json({ error: msg });
    }
  });

  // --- Paystack Server-Side Verification ---
  async function handleVerifyTransaction(req: Request, res: Response) {
    try {
      const reference = String(
        req.query.reference || req.body?.reference || ''
      ).trim();

      if (!reference || reference.length > 120) {
        res.status(400).json({ error: 'A valid transaction reference is required.' });
        return;
      }

      const db = getDb();
      const existing = db
        .prepare('SELECT * FROM payments WHERE reference = ?')
        .get(reference) as PaymentRecord | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Payment reference was not found.' });
        return;
      }

      const book = getBookSettings();
      const baseUrl = getBaseUrl(req);

      // If already verified by webhook or earlier verify call, do not double-process
      if (existing.status === 'success') {
        const issued = await issueDownloadAndEmailIfNeeded(existing, baseUrl);
        res.json({
          verified: true,
          alreadyProcessed: true,
          payment: {
            reference: existing.reference,
            email: existing.email,
            amountNgn: FIXED_PRICE_NGN,
            currency: existing.currency,
            status: existing.status,
            paidAt: existing.paid_at,
            channel: existing.channel,
          },
          book: {
            title: book.title,
            subtitle: book.subtitle,
            author: book.author,
            isbn: book.isbn,
            pageCount: book.pageCount,
          },
          download: {
            token: issued.rawToken,
            expiresAt: issued.expiresAt,
            ttlHours: issued.ttlHours,
          },
          emailStatus: issued.emailStatus,
        });
        return;
      }

      if (!isPaystackConfigured()) {
        res.status(503).json({
          code: 'PAYSTACK_NOT_CONFIGURED',
          error: 'Paystack secret key is not configured on the server.',
        });
        return;
      }

      const tx = await verifyPaystackTransaction(reference);

      // Validate reference, status, exact amount, and currency
      if (tx.reference !== existing.reference) {
        res.status(400).json({ error: 'Transaction reference mismatch.' });
        return;
      }

      if (tx.status !== 'success') {
        db.prepare(`
          UPDATE payments
          SET status = 'failed',
              paystack_transaction_id = ?,
              paystack_status = ?,
              gateway_response = ?,
              channel = ?,
              updated_at = ?
          WHERE id = ? AND status != 'success'
        `).run(
          tx.id ? String(tx.id) : null,
          tx.status,
          tx.gateway_response || 'Transaction was not successful',
          tx.channel || null,
          new Date().toISOString(),
          existing.id
        );
        res.status(402).json({
          verified: false,
          status: 'failed',
          error: tx.gateway_response || `Payment status is "${tx.status}".`,
        });
        return;
      }

      if (Number(tx.amount) !== FIXED_PRICE_KOBO || String(tx.currency).toUpperCase() !== FIXED_CURRENCY) {
        db.prepare(`
          UPDATE payments
          SET status = 'failed',
              paystack_transaction_id = ?,
              paystack_status = 'amount_currency_mismatch',
              gateway_response = ?,
              updated_at = ?
          WHERE id = ? AND status != 'success'
        `).run(
          tx.id ? String(tx.id) : null,
          `Expected ${FIXED_PRICE_KOBO} ${FIXED_CURRENCY}, received ${tx.amount} ${tx.currency}`,
          new Date().toISOString(),
          existing.id
        );
        res.status(400).json({
          verified: false,
          status: 'failed',
          error: 'Paid amount or currency does not match ₦7,500 NGN.',
        });
        return;
      }

      const { payment } = recordVerifiedSuccessPayment({
        reference: existing.reference,
        email: existing.email,
        amountKobo: Number(tx.amount),
        currency: String(tx.currency).toUpperCase(),
        paystackTransactionId: tx.id ? String(tx.id) : null,
        paystackStatus: tx.status,
        gatewayResponse: tx.gateway_response || 'Approved',
        channel: tx.channel || null,
        paidAt: tx.paid_at || null,
      });

      const issued = await issueDownloadAndEmailIfNeeded(payment, baseUrl);

      res.json({
        verified: true,
        alreadyProcessed: false,
        payment: {
          reference: payment.reference,
          email: payment.email,
          amountNgn: FIXED_PRICE_NGN,
          currency: payment.currency,
          status: payment.status,
          paidAt: payment.paid_at,
          channel: payment.channel,
        },
        book: {
          title: book.title,
          subtitle: book.subtitle,
          author: book.author,
          isbn: book.isbn,
          pageCount: book.pageCount,
        },
        download: {
          token: issued.rawToken,
          expiresAt: issued.expiresAt,
          ttlHours: issued.ttlHours,
        },
        emailStatus: issued.emailStatus,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to verify transaction.';
      res.status(502).json({ error: msg });
    }
  }

  app.get('/api/payments/verify', handleVerifyTransaction);
  app.post('/api/payments/verify', handleVerifyTransaction);

  // --- Secure Download Token Metadata (NO PDF content) ---
  app.get('/api/downloads/:token/info', (req: Request, res: Response) => {
    const rawToken = String(req.params.token || '').trim();
    if (!rawToken || rawToken.length < 32) {
      res.status(404).json({ valid: false, reason: 'invalid' });
      return;
    }

    const db = getDb();
    const tokenHash = hashToken(rawToken);
    const row = db
      .prepare(`
        SELECT dt.*, p.status AS payment_status, p.amount_kobo, p.currency, p.paid_at
        FROM download_tokens dt
        JOIN payments p ON p.id = dt.payment_id
        WHERE dt.token_hash = ?
      `)
      .get(tokenHash) as
      | (DownloadTokenRecord & {
          payment_status: string;
          amount_kobo: number;
          currency: string;
          paid_at: string | null;
        })
      | undefined;

    if (!row) {
      res.status(404).json({ valid: false, reason: 'invalid' });
      return;
    }

    const book = getBookSettings();
    const expired = Date.now() >= Date.parse(row.expires_at);
    const paid =
      row.payment_status === 'success' &&
      row.amount_kobo === FIXED_PRICE_KOBO &&
      row.currency === FIXED_CURRENCY;

    const valid = !row.revoked && !expired && paid;

    res.json({
      valid,
      reason: !paid ? 'unpaid' : row.revoked ? 'revoked' : expired ? 'expired' : 'ok',
      expiresAt: row.expires_at,
      downloadCount: row.download_count,
      reference: row.reference,
      paidAt: row.paid_at,
      book: {
        title: book.title,
        subtitle: book.subtitle,
        author: book.author,
        isbn: book.isbn,
        pageCount: book.pageCount,
        fileSizeBytes: book.activePdfSizeBytes,
      },
    });
  });

  // --- Secure Download File Delivery (Strict Attachment Only) ---
  app.get('/api/downloads/:token', (req: Request, res: Response) => {
    const rawToken = String(req.params.token || '').trim();
    if (!rawToken || rawToken.length < 32) {
      logDownloadAttempt({
        tokenId: null,
        paymentId: null,
        reference: null,
        email: null,
        outcome: 'invalid',
        req,
      });
      res.status(403).json({ error: 'Invalid or unauthorized download link.' });
      return;
    }

    const db = getDb();
    const tokenHash = hashToken(rawToken);
    const row = db
      .prepare(`
        SELECT dt.*, p.status AS payment_status, p.amount_kobo, p.currency
        FROM download_tokens dt
        JOIN payments p ON p.id = dt.payment_id
        WHERE dt.token_hash = ?
      `)
      .get(tokenHash) as
      | (DownloadTokenRecord & {
          payment_status: string;
          amount_kobo: number;
          currency: string;
        })
      | undefined;

    if (!row) {
      logDownloadAttempt({
        tokenId: null,
        paymentId: null,
        reference: null,
        email: null,
        outcome: 'invalid',
        req,
      });
      res.status(403).json({ error: 'Invalid or unauthorized download link.' });
      return;
    }

    if (
      row.payment_status !== 'success' ||
      row.amount_kobo !== FIXED_PRICE_KOBO ||
      row.currency !== FIXED_CURRENCY
    ) {
      logDownloadAttempt({
        tokenId: row.id,
        paymentId: row.payment_id,
        reference: row.reference,
        email: row.email,
        outcome: 'unpaid',
        req,
      });
      res.status(403).json({ error: 'Payment has not been verified for this download.' });
      return;
    }

    if (row.revoked) {
      logDownloadAttempt({
        tokenId: row.id,
        paymentId: row.payment_id,
        reference: row.reference,
        email: row.email,
        outcome: 'revoked',
        req,
      });
      res.status(403).json({ error: 'This download link has been revoked.' });
      return;
    }

    if (Date.now() >= Date.parse(row.expires_at)) {
      logDownloadAttempt({
        tokenId: row.id,
        paymentId: row.payment_id,
        reference: row.reference,
        email: row.email,
        outcome: 'expired',
        req,
      });
      res.status(410).json({
        error: 'This download link has expired. Please recover your purchase via email verification.',
      });
      return;
    }

    const book = getBookSettings();
    let pdfPath: string;
    try {
      pdfPath = resolvePrivatePdfPath(book.activePdfStorageName);
    } catch {
      logDownloadAttempt({
        tokenId: row.id,
        paymentId: row.payment_id,
        reference: row.reference,
        email: row.email,
        outcome: 'file_missing',
        req,
      });
      res.status(500).json({ error: 'Ebook file path error.' });
      return;
    }

    if (!fs.existsSync(pdfPath)) {
      logDownloadAttempt({
        tokenId: row.id,
        paymentId: row.payment_id,
        reference: row.reference,
        email: row.email,
        outcome: 'file_missing',
        req,
      });
      res.status(404).json({ error: 'Ebook PDF file could not be located on the server.' });
      return;
    }

    const nowIso = new Date().toISOString();
    db.prepare(`
      UPDATE download_tokens
      SET download_count = download_count + 1, last_downloaded_at = ?
      WHERE id = ?
    `).run(nowIso, row.id);

    logDownloadAttempt({
      tokenId: row.id,
      paymentId: row.payment_id,
      reference: row.reference,
      email: row.email,
      outcome: 'completed',
      req,
    });

    const downloadName = path.basename(book.activePdfFilename).replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(pdfPath);
  });

  // --- Purchase Recovery via Email Verification ---
  app.post('/api/recovery/request', async (req: Request, res: Response) => {
    try {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
      const email = normalizeEmail(rawEmail);

      if (!EMAIL_REGEX.test(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      const db = getDb();
      const confirmedPurchase = db
        .prepare(`
          SELECT * FROM payments
          WHERE LOWER(email) = ? AND status = 'success' AND amount_kobo = ? AND currency = ?
          ORDER BY id DESC LIMIT 1
        `)
        .get(email, FIXED_PRICE_KOBO, FIXED_CURRENCY) as PaymentRecord | undefined;

      // Always return the same public message to prevent email enumeration
      const genericResponse = {
        ok: true,
        smtpConfigured: isSmtpConfigured(),
        message:
          'If a confirmed purchase exists for this email address, a 6-digit verification code has been sent.',
      };

      if (!confirmedPurchase) {
        res.json(genericResponse);
        return;
      }

      const code = String(crypto.randomInt(100000, 1000000));
      const codeHash = hashRecoveryCode(email, code);
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();

      db.prepare('UPDATE recovery_codes SET used = 1 WHERE LOWER(email) = ? AND used = 0').run(email);
      db.prepare(`
        INSERT INTO recovery_codes (email, code_hash, expires_at, attempts, used, created_at)
        VALUES (?, ?, ?, 0, 0, ?)
      `).run(email, codeHash, expiresAt, now.toISOString());

      const book = getBookSettings();
      await sendRecoveryVerificationEmail({
        to: email,
        bookTitle: book.title,
        code,
      });

      res.json(genericResponse);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to send verification code.',
      });
    }
  });

  app.post('/api/recovery/verify', (req: Request, res: Response) => {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
    const rawCode = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    const email = normalizeEmail(rawEmail);

    if (!EMAIL_REGEX.test(email) || !/^\d{6}$/.test(rawCode)) {
      res.status(400).json({ error: 'Please provide your email and the 6-digit verification code.' });
      return;
    }

    const db = getDb();
    const record = db
      .prepare(`
        SELECT * FROM recovery_codes
        WHERE LOWER(email) = ? AND used = 0
        ORDER BY id DESC LIMIT 1
      `)
      .get(email) as
      | {
          id: number;
          email: string;
          code_hash: string;
          expires_at: string;
          attempts: number;
          used: number;
        }
      | undefined;

    if (!record) {
      res.status(400).json({ error: 'No active verification code found. Please request a new code.' });
      return;
    }

    if (record.attempts >= 5) {
      db.prepare('UPDATE recovery_codes SET used = 1 WHERE id = ?').run(record.id);
      res.status(429).json({ error: 'Too many failed attempts. Please request a new verification code.' });
      return;
    }

    if (Date.now() >= Date.parse(record.expires_at)) {
      db.prepare('UPDATE recovery_codes SET used = 1 WHERE id = ?').run(record.id);
      res.status(410).json({ error: 'Verification code expired. Please request a new code.' });
      return;
    }

    const expectedHash = Buffer.from(record.code_hash, 'hex');
    const candidateHash = Buffer.from(hashRecoveryCode(email, rawCode), 'hex');

    if (
      expectedHash.length !== candidateHash.length ||
      !crypto.timingSafeEqual(expectedHash, candidateHash)
    ) {
      db.prepare('UPDATE recovery_codes SET attempts = attempts + 1 WHERE id = ?').run(record.id);
      res.status(401).json({ error: 'Incorrect verification code. Please check your email and try again.' });
      return;
    }

    db.prepare('UPDATE recovery_codes SET used = 1 WHERE id = ?').run(record.id);

    const payment = db
      .prepare(`
        SELECT * FROM payments
        WHERE LOWER(email) = ? AND status = 'success' AND amount_kobo = ? AND currency = ?
        ORDER BY id DESC LIMIT 1
      `)
      .get(email, FIXED_PRICE_KOBO, FIXED_CURRENCY) as PaymentRecord | undefined;

    if (!payment) {
      res.status(404).json({ error: 'No confirmed purchase found for this email.' });
      return;
    }

    const book = getBookSettings();
    const { rawToken, expiresAt } = createDownloadTokenForPayment(payment, book.downloadTtlHours);

    res.json({
      verified: true,
      payment: {
        reference: payment.reference,
        email: payment.email,
        amountNgn: FIXED_PRICE_NGN,
        currency: payment.currency,
        paidAt: payment.paid_at,
      },
      book: {
        title: book.title,
        subtitle: book.subtitle,
        author: book.author,
        isbn: book.isbn,
        pageCount: book.pageCount,
      },
      download: {
        token: rawToken,
        expiresAt,
        ttlHours: book.downloadTtlHours,
      },
    });
  });

  // --- Admin Auth Routes ---
  app.get('/api/admin/auth/status', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    const bearer =
      authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;

    res.json({
      authenticated: verifyAdminSessionToken(bearer),
      requiresSetup: isAdminSetupRequired(),
      envManaged: hasEnvAdminPasscode(),
    });
  });

  app.post('/api/admin/auth/setup', (req: Request, res: Response) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = claimInitialAdminPassword(password);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const session = issueAdminSessionToken();
    res.json({ token: session.token, expiresAt: session.expiresAt });
  });

  app.post('/api/admin/auth/login', (req: Request, res: Response) => {
    if (isAdminSetupRequired()) {
      res.status(409).json({
        requiresSetup: true,
        error: 'Admin password has not been configured yet. Complete initial setup first.',
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!verifyAdminPassword(password)) {
      res.status(401).json({ error: 'Invalid admin password.' });
      return;
    }

    const session = issueAdminSessionToken();
    res.json({ token: session.token, expiresAt: session.expiresAt });
  });

  // --- Protected Admin Dashboard APIs ---
  app.get('/api/admin/overview', requireAdmin, (_req: Request, res: Response) => {
    const db = getDb();
    const book = getBookSettings();

    const payments = db
      .prepare('SELECT * FROM payments ORDER BY id DESC LIMIT 500')
      .all() as unknown as PaymentRecord[];

    const tokens = db
      .prepare('SELECT * FROM download_tokens ORDER BY id DESC LIMIT 500')
      .all() as unknown as DownloadTokenRecord[];

    const downloadLogs = db
      .prepare('SELECT * FROM download_logs ORDER BY id DESC LIMIT 500')
      .all() as unknown as DownloadLogRecord[];

    const emailLogs = db
      .prepare('SELECT * FROM email_logs ORDER BY id DESC LIMIT 200')
      .all() as unknown as EmailLogRecord[];

    const successfulPayments = payments.filter((p) => p.status === 'success');
    const failedPayments = payments.filter((p) => p.status === 'failed');
    const pendingPayments = payments.filter((p) => p.status === 'pending');

    const totalSales = successfulPayments.length;
    const totalRevenueNgn = successfulPayments.reduce(
      (sum, p) => sum + Math.round(p.amount_kobo / 100),
      0
    );

    const totalDownloads = downloadLogs.filter((d) => d.outcome === 'completed').length;
    const nowMs = Date.now();
    const activeTokensCount = tokens.filter(
      (t) => !t.revoked && Date.parse(t.expires_at) > nowMs
    ).length;

    const latestTokenByPayment = new Map<number, DownloadTokenRecord>();
    for (const t of tokens) {
      if (!latestTokenByPayment.has(t.payment_id)) {
        latestTokenByPayment.set(t.payment_id, t);
      }
    }

    res.json({
      metrics: {
        totalSales,
        totalRevenueNgn,
        successfulCount: successfulPayments.length,
        failedCount: failedPayments.length,
        pendingCount: pendingPayments.length,
        totalDownloads,
        activeTokensCount,
      },
      book,
      payments: payments.map((p) => {
        const latestToken = latestTokenByPayment.get(p.id);
        return {
          ...p,
          amountNgn: Math.round(p.amount_kobo / 100),
          latestToken: latestToken
            ? {
                id: latestToken.id,
                expiresAt: latestToken.expires_at,
                revoked: Boolean(latestToken.revoked),
                downloadCount: latestToken.download_count,
                lastDownloadedAt: latestToken.last_downloaded_at,
              }
            : null,
        };
      }),
      tokens: tokens.map((t) => ({
        id: t.id,
        paymentId: t.payment_id,
        reference: t.reference,
        email: t.email,
        expiresAt: t.expires_at,
        revoked: Boolean(t.revoked),
        expired: Date.parse(t.expires_at) <= nowMs,
        downloadCount: t.download_count,
        lastDownloadedAt: t.last_downloaded_at,
        createdAt: t.created_at,
      })),
      downloadLogs,
      emailLogs,
      configStatus: {
        paystackConfigured: isPaystackConfigured(),
        smtpConfigured: isSmtpConfigured(),
        envManagedAdmin: hasEnvAdminPasscode(),
      },
    });
  });

  app.put('/api/admin/book', requireAdmin, (req: Request, res: Response) => {
    const body = req.body || {};
    const title = String(body.title || '').trim();
    const subtitle = String(body.subtitle || '').trim();
    const author = String(body.author || '').trim();
    const isbn = String(body.isbn || '').trim();
    const publisher = String(body.publisher || '').trim();
    const publicationDate = String(body.publicationDate || '').trim();
    const pageCount = Number.parseInt(String(body.pageCount || '54'), 10);
    const description = String(body.description || '').trim();
    const downloadTtlHours = Number.parseInt(String(body.downloadTtlHours || '24'), 10);

    if (!title || !subtitle || !author || !isbn || !description) {
      res.status(400).json({ error: 'Title, subtitle, author, ISBN, and description are required.' });
      return;
    }
    if (!Number.isFinite(pageCount) || pageCount < 1 || pageCount > 5000) {
      res.status(400).json({ error: 'Page count must be between 1 and 5000.' });
      return;
    }
    if (!Number.isFinite(downloadTtlHours) || downloadTtlHours < 1 || downloadTtlHours > 720) {
      res.status(400).json({ error: 'Download link expiry must be between 1 and 720 hours.' });
      return;
    }

    const db = getDb();
    db.prepare(`
      UPDATE book_settings
      SET title = ?,
          subtitle = ?,
          author = ?,
          isbn = ?,
          publisher = ?,
          publication_date = ?,
          page_count = ?,
          description = ?,
          download_ttl_hours = ?
      WHERE id = 1
    `).run(
      title,
      subtitle,
      author,
      isbn,
      publisher || 'BookRix GmbH & Co. KG',
      publicationDate || 'December 27th, 2020',
      pageCount,
      description,
      downloadTtlHours
    );

    res.json({ ok: true, book: getBookSettings() });
  });

  const pdfUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 50 * 1024 * 1024 },
  });

  app.post(
    '/api/admin/ebook/upload',
    requireAdmin,
    pdfUpload.single('pdf'),
    (req: Request, res: Response) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No PDF file was uploaded.' });
        return;
      }

      const isPdfMime = file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf');
      const hasPdfMagic = file.buffer.subarray(0, 5).toString('ascii') === '%PDF-';
      if (!isPdfMime || !hasPdfMagic) {
        res.status(400).json({ error: 'Uploaded file must be a valid PDF document.' });
        return;
      }

      const currentBook = getBookSettings();
      const newStorageName = `ebook-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.pdf`;
      const targetPath = resolvePrivatePdfPath(newStorageName);
      fs.writeFileSync(targetPath, file.buffer);

      const digest = computeFileDigest(targetPath);
      const displayFilename = path
        .basename(file.originalname || 'Not_Alone_-_Adebayo_Akinrinola.pdf')
        .replace(/[^a-zA-Z0-9._-]/g, '_');

      const db = getDb();
      db.prepare(`
        UPDATE book_settings
        SET active_pdf_filename = ?,
            active_pdf_storage_name = ?,
            active_pdf_size_bytes = ?,
            active_pdf_sha256 = ?,
            active_pdf_updated_at = ?
        WHERE id = 1
      `).run(
        displayFilename,
        newStorageName,
        digest.sizeBytes,
        digest.sha256,
        new Date().toISOString()
      );

      // Remove previous uploaded replacement (keep original default PDF intact as fallback)
      if (
        currentBook.activePdfStorageName !== DEFAULT_PDF_STORAGE_NAME &&
        currentBook.activePdfStorageName !== newStorageName
      ) {
        try {
          const oldPath = resolvePrivatePdfPath(currentBook.activePdfStorageName);
          if (fs.existsSync(oldPath)) {
            fs.unlinkSync(oldPath);
          }
        } catch {
          // ignore cleanup failure
        }
      }

      res.json({ ok: true, book: getBookSettings() });
    }
  );

  app.get('/api/admin/ebook/download', requireAdmin, (_req: Request, res: Response) => {
    const book = getBookSettings();
    const pdfPath = resolvePrivatePdfPath(book.activePdfStorageName);
    if (!fs.existsSync(pdfPath)) {
      res.status(404).json({ error: 'Active PDF file not found.' });
      return;
    }
    const downloadName = path.basename(book.activePdfFilename).replace(/[^a-zA-Z0-9._-]/g, '_');
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.sendFile(pdfPath);
  });

  app.post('/api/admin/payments/:reference/verify', requireAdmin, async (req: Request, res: Response) => {
    req.query.reference = req.params.reference;
    await handleVerifyTransaction(req, res);
  });

  app.post(
    '/api/admin/payments/:reference/reissue-token',
    requireAdmin,
    async (req: Request, res: Response) => {
      const reference = String(req.params.reference || '').trim();
      const resendEmail = Boolean(req.body?.resendEmail);
      const db = getDb();
      const payment = db
        .prepare('SELECT * FROM payments WHERE reference = ?')
        .get(reference) as PaymentRecord | undefined;

      if (!payment || payment.status !== 'success') {
        res.status(400).json({ error: 'Only confirmed successful payments can receive download links.' });
        return;
      }

      const book = getBookSettings();
      const { rawToken, expiresAt } = createDownloadTokenForPayment(payment, book.downloadTtlHours);

      let emailStatus: string | null = null;
      if (resendEmail) {
        const baseUrl = getBaseUrl(req);
        const dispatch = await sendPurchaseConfirmationEmail({
          to: payment.email,
          bookTitle: book.title,
          author: book.author,
          amountFormatted: `₦${FIXED_PRICE_NGN.toLocaleString('en-NG')} ${FIXED_CURRENCY}`,
          reference: payment.reference,
          downloadPageUrl: `${baseUrl}/download/${rawToken}`,
          directDownloadUrl: `${baseUrl}/api/downloads/${rawToken}`,
          recoveryUrl: `${baseUrl}/recover`,
          ttlHours: book.downloadTtlHours,
          expiresAtIso: expiresAt,
        });
        emailStatus = dispatch.status;
      }

      res.json({
        ok: true,
        downloadUrl: `/download/${rawToken}`,
        expiresAt,
        emailStatus,
      });
    }
  );

  app.post('/api/admin/tokens/:id/revoke', requireAdmin, (req: Request, res: Response) => {
    const tokenId = Number.parseInt(String(req.params.id || ''), 10);
    if (!Number.isFinite(tokenId)) {
      res.status(400).json({ error: 'Invalid token ID.' });
      return;
    }
    const db = getDb();
    db.prepare('UPDATE download_tokens SET revoked = 1 WHERE id = ?').run(tokenId);
    res.json({ ok: true });
  });

  return app;
}
