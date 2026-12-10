import nodemailer from 'nodemailer';
import { getDb } from './db.ts';

export function isSmtpConfigured(): boolean {
  return Boolean(
    process.env.SMTP_HOST?.trim() &&
      process.env.SMTP_USER?.trim() &&
      process.env.SMTP_PASS?.trim()
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createTransport() {
  const host = process.env.SMTP_HOST?.trim();
  const port = Number.parseInt(process.env.SMTP_PORT || '587', 10) || 587;
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();

  if (!host || !user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });
}

function logEmailAttempt(params: {
  recipient: string;
  subject: string;
  emailType: 'purchase_confirmation' | 'recovery_verification';
  reference: string | null;
  status: 'sent' | 'smtp_unconfigured' | 'failed';
  errorMessage: string | null;
  bodyPreview: string;
}) {
  const db = getDb();
  db.prepare(`
    INSERT INTO email_logs (
      recipient, subject, email_type, reference, status, error_message, body_preview, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.recipient,
    params.subject,
    params.emailType,
    params.reference,
    params.status,
    params.errorMessage,
    params.bodyPreview,
    new Date().toISOString()
  );
}

export interface PurchaseConfirmationEmailInput {
  to: string;
  bookTitle: string;
  author: string;
  amountFormatted: string;
  reference: string;
  downloadPageUrl: string;
  directDownloadUrl: string;
  recoveryUrl: string;
  ttlHours: number;
  expiresAtIso: string;
}

export async function sendPurchaseConfirmationEmail(
  input: PurchaseConfirmationEmailInput
): Promise<{ status: 'sent' | 'smtp_unconfigured' | 'failed'; error?: string }> {
  const subject = `Your copy of ${input.bookTitle} by ${input.author} (${input.reference})`;
  const expiresReadable = new Date(input.expiresAtIso).toUTCString();

  const textBody = [
    `Thank you for purchasing ${input.bookTitle} by ${input.author}.`,
    '',
    'ORDER DETAILS',
    `Book Title: ${input.bookTitle}`,
    `Author: ${input.author}`,
    `Amount Paid: ${input.amountFormatted}`,
    `Transaction Reference: ${input.reference}`,
    '',
    'SECURE PDF DOWNLOAD LINK',
    `Download Page: ${input.downloadPageUrl}`,
    `Direct PDF Download: ${input.directDownloadUrl}`,
    '',
    'DOWNLOAD INSTRUCTIONS',
    `1. Click the secure link above to save the complete 54-page PDF directly to your device.`,
    `2. This download authorization expires in ${input.ttlHours} hours (${expiresReadable}).`,
    `3. Save the PDF file to your phone, tablet, or computer for offline reading.`,
    `4. If your link expires later, recover your purchase anytime with your email at: ${input.recoveryUrl}`,
  ].join('\n');

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 580px; margin: 0 auto; padding: 32px 24px; color: #171717; background-color: #FAFAF8;">
      <p style="font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: #E85D04; margin: 0 0 8px 0;">Purchase Confirmed</p>
      <h1 style="font-family: Georgia, serif; font-size: 28px; margin: 0 0 12px 0; color: #171717;">${escapeHtml(input.bookTitle)}</h1>
      <p style="font-size: 15px; line-height: 1.6; color: #404040; margin: 0 0 24px 0;">
        Thank you for your purchase. Your payment has been verified and your secure PDF copy is ready for download.
      </p>
      <div style="background: #FFFFFF; border: 1px solid #E5E5E0; border-radius: 8px; padding: 20px; margin-bottom: 24px;">
        <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
          <tr><td style="padding: 6px 0; color: #737373;">Book Title</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">${escapeHtml(input.bookTitle)}</td></tr>
          <tr><td style="padding: 6px 0; color: #737373;">Author</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">${escapeHtml(input.author)}</td></tr>
          <tr><td style="padding: 6px 0; color: #737373;">Amount Paid</td><td style="padding: 6px 0; text-align: right; font-weight: 600;">${escapeHtml(input.amountFormatted)}</td></tr>
          <tr><td style="padding: 6px 0; color: #737373;">Transaction Reference</td><td style="padding: 6px 0; text-align: right; font-family: monospace;">${escapeHtml(input.reference)}</td></tr>
        </table>
      </div>
      <div style="margin-bottom: 24px;">
        <a href="${escapeHtml(input.downloadPageUrl)}" style="display: inline-block; background-color: #E85D04; color: #FFFFFF; text-decoration: none; font-weight: 600; font-size: 14px; padding: 14px 28px; border-radius: 6px;">
          DOWNLOAD YOUR BOOK
        </a>
      </div>
      <div style="font-size: 13px; line-height: 1.6; color: #525252; border-top: 1px solid #E5E5E0; padding-top: 18px;">
        <p style="margin: 0 0 8px 0; font-weight: 600; color: #171717;">Download Instructions</p>
        <p style="margin: 0 0 6px 0;">• Click <strong>DOWNLOAD YOUR BOOK</strong> above (or open <a href="${escapeHtml(input.directDownloadUrl)}" style="color: #E85D04;">this direct PDF link</a>) to save the PDF file to your device.</p>
        <p style="margin: 0 0 6px 0;">• For your security, this download link expires in <strong>${input.ttlHours} hours</strong> (${escapeHtml(expiresReadable)}).</p>
        <p style="margin: 0;">• Need a new link later? Recover your purchase anytime via email verification at <a href="${escapeHtml(input.recoveryUrl)}" style="color: #E85D04;">${escapeHtml(input.recoveryUrl)}</a>.</p>
      </div>
    </div>
  `;

  const transport = createTransport();
  if (!transport) {
    logEmailAttempt({
      recipient: input.to,
      subject,
      emailType: 'purchase_confirmation',
      reference: input.reference,
      status: 'smtp_unconfigured',
      errorMessage: 'SMTP environment variables not configured',
      bodyPreview: textBody,
    });
    return { status: 'smtp_unconfigured' };
  }

  try {
    const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim() || 'no-reply@notalonebook.com';
    await transport.sendMail({
      from,
      to: input.to,
      subject,
      text: textBody,
      html: htmlBody,
    });
    logEmailAttempt({
      recipient: input.to,
      subject,
      emailType: 'purchase_confirmation',
      reference: input.reference,
      status: 'sent',
      errorMessage: null,
      bodyPreview: textBody,
    });
    return { status: 'sent' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown SMTP error';
    logEmailAttempt({
      recipient: input.to,
      subject,
      emailType: 'purchase_confirmation',
      reference: input.reference,
      status: 'failed',
      errorMessage: message,
      bodyPreview: textBody,
    });
    return { status: 'failed', error: message };
  }
}

export async function sendRecoveryVerificationEmail(params: {
  to: string;
  bookTitle: string;
  code: string;
}): Promise<{ status: 'sent' | 'smtp_unconfigured' | 'failed'; error?: string }> {
  const subject = `Your verification code to download ${params.bookTitle}`;
  const textBody = [
    `Use this 6-digit verification code to recover your purchase of ${params.bookTitle}:`,
    '',
    `Verification Code: ${params.code}`,
    '',
    'This code expires in 15 minutes. If you did not request purchase recovery, you can safely ignore this email.',
  ].join('\n');

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 32px 24px; color: #171717; background-color: #FAFAF8;">
      <p style="font-size: 12px; letter-spacing: 0.08em; text-transform: uppercase; color: #E85D04; margin: 0 0 8px 0;">Purchase Recovery</p>
      <h2 style="font-family: Georgia, serif; font-size: 24px; margin: 0 0 12px 0;">Verify your email address</h2>
      <p style="font-size: 15px; line-height: 1.6; color: #404040; margin: 0 0 20px 0;">
        Enter the verification code below to generate a fresh secure download link for <strong>${escapeHtml(params.bookTitle)}</strong>.
      </p>
      <div style="background: #FFFFFF; border: 1px solid #E5E5E0; border-radius: 8px; padding: 20px; text-align: center; margin-bottom: 20px;">
        <span style="font-family: monospace; font-size: 32px; font-weight: 700; letter-spacing: 0.25em; color: #171717;">${escapeHtml(params.code)}</span>
      </div>
      <p style="font-size: 13px; color: #737373; margin: 0;">This code expires in 15 minutes.</p>
    </div>
  `;

  const transport = createTransport();
  if (!transport) {
    logEmailAttempt({
      recipient: params.to,
      subject,
      emailType: 'recovery_verification',
      reference: null,
      status: 'smtp_unconfigured',
      errorMessage: 'SMTP environment variables not configured',
      bodyPreview: 'Verification code email prepared (SMTP not configured).',
    });
    return { status: 'smtp_unconfigured' };
  }

  try {
    const from = process.env.SMTP_FROM?.trim() || process.env.SMTP_USER?.trim() || 'no-reply@notalonebook.com';
    await transport.sendMail({
      from,
      to: params.to,
      subject,
      text: textBody,
      html: htmlBody,
    });
    logEmailAttempt({
      recipient: params.to,
      subject,
      emailType: 'recovery_verification',
      reference: null,
      status: 'sent',
      errorMessage: null,
      bodyPreview: 'Verification code email delivered.',
    });
    return { status: 'sent' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown SMTP error';
    logEmailAttempt({
      recipient: params.to,
      subject,
      emailType: 'recovery_verification',
      reference: null,
      status: 'failed',
      errorMessage: message,
      bodyPreview: 'Verification code email failed.',
    });
    return { status: 'failed', error: message };
  }
}
