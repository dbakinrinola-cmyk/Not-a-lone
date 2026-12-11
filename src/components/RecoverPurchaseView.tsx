import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, Download, Mail, ShieldCheck, AlertCircle } from 'lucide-react';
import { downloadPdfFromApi } from '../utils/downloadPdf';
import type { VerifiedPurchaseResult } from '../types';

interface RecoverPurchaseViewProps {
  onReturnHome: () => void;
}

export const RecoverPurchaseView: React.FC<RecoverPurchaseViewProps> = ({ onReturnHome }) => {
  const [step, setStep] = useState<'email' | 'code' | 'unlocked'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unlockedData, setUnlockedData] = useState<VerifiedPurchaseResult | null>(null);

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setLoading(true);
    try {
      const res = await fetch('/api/recovery/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Could not initiate verification.');
        setLoading(false);
        return;
      }
      setMessage(
        data.message ||
          'If a confirmed purchase exists for this email address, a 6-digit verification code has been sent.'
      );
      setStep('code');
      setLoading(false);
    } catch {
      setError('Network error. Please try again.');
      setLoading(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/recovery/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), code: code.trim() }),
      });
      const data = (await res.json()) as VerifiedPurchaseResult & { error?: string };
      if (!res.ok || !data.verified) {
        setError(data.error || 'Verification failed. Check your code and try again.');
        setLoading(false);
        return;
      }
      setUnlockedData(data);
      setStep('unlocked');
      setLoading(false);
    } catch {
      setError('Network error. Please try again.');
      setLoading(false);
    }
  };

  return (
    <section className="mx-auto max-w-xl px-6 py-16 sm:py-20">
      <button
        type="button"
        onClick={onReturnHome}
        className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-[#525252] hover:text-[#171717] cursor-pointer"
      >
        <ArrowLeft className="h-4 w-4" />
        Return to Storefront
      </button>

      <div className="rounded-xl border border-[#E7E5E0] bg-white p-6 sm:p-10">
        <p className="text-xs font-semibold tracking-wider uppercase text-[#E85D04]">
          Purchase Recovery
        </p>
        <h1 className="mt-2 font-display text-3xl sm:text-4xl font-semibold text-[#171717]">
          Recover your ebook download
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#525252]">
          Previously purchased <strong>NOT ALONE</strong> and need a new download link? Verify your
          purchase email to generate a fresh, time-limited PDF download authorization.
        </p>

        {step === 'email' && (
          <form onSubmit={handleRequestCode} className="mt-7 space-y-4">
            <div>
              <label htmlFor="recover-email" className="block text-sm font-medium text-[#171717]">
                Purchase Email Address
              </label>
              <input
                id="recover-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 block w-full rounded-md border border-[#D4D2CC] bg-white px-3.5 py-2.5 text-sm text-[#171717] placeholder:text-[#A3A3A3] focus:border-[#E85D04] focus:outline-2 focus:outline-[#E85D04]/25"
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md bg-[#E85D04] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#D04E00] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Mail className="h-4 w-4" />
              {loading ? 'Sending Verification Code...' : 'Send Verification Code'}
            </button>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={handleVerifyCode} className="mt-7 space-y-4">
            {message && (
              <div className="rounded-md border border-[#E7E5E0] bg-[#FAFAF8] px-4 py-3 text-xs leading-relaxed text-[#525252]">
                {message}
              </div>
            )}

            <div>
              <label htmlFor="recover-code" className="block text-sm font-medium text-[#171717]">
                6-Digit Verification Code
              </label>
              <p className="mt-0.5 text-xs text-[#737373]">
                Sent to <span className="font-medium text-[#171717]">{email}</span>
              </p>
              <input
                id="recover-code"
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="mt-2 block w-full rounded-md border border-[#D4D2CC] bg-white px-3.5 py-2.5 font-mono text-lg tracking-[0.35em] text-[#171717] placeholder:text-[#A3A3A3] focus:border-[#E85D04] focus:outline-2 focus:outline-[#E85D04]/25"
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="submit"
                disabled={loading || code.length !== 6}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-md bg-[#E85D04] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#D04E00] disabled:opacity-60 transition-colors cursor-pointer"
              >
                <ShieldCheck className="h-4 w-4" />
                {loading ? 'Verifying...' : 'Verify & Unlock Download'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setStep('email');
                  setError(null);
                  setCode('');
                }}
                className="min-h-[44px] rounded-md border border-[#D4D2CC] px-4 py-2.5 text-sm font-medium text-[#171717] hover:bg-[#F3F1EC] cursor-pointer"
              >
                Change Email
              </button>
            </div>
          </form>
        )}

        {step === 'unlocked' && unlockedData && (
          <div className="mt-7 space-y-5">
            <div className="flex items-center gap-2 text-emerald-700">
              <CheckCircle2 className="h-5 w-5" />
              <span className="text-sm font-semibold">Purchase verified</span>
            </div>

            <div className="rounded-lg border border-[#E7E5E0] bg-[#FAFAF8] p-4 text-sm space-y-1.5">
              <p>
                <span className="text-[#737373]">Book:</span>{' '}
                <strong className="text-[#171717]">{unlockedData.book.title}</strong>
              </p>
              <p>
                <span className="text-[#737373]">Transaction Reference:</span>{' '}
                <span className="font-mono text-xs text-[#171717]">
                  {unlockedData.payment.reference}
                </span>
              </p>
              <p>
                <span className="text-[#737373]">Link valid until:</span>{' '}
                <span className="text-[#171717]">
                  {new Date(unlockedData.download.expiresAt).toLocaleString()}
                </span>
              </p>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="button"
              disabled={downloading}
              onClick={async () => {
                setDownloading(true);
                setError(null);
                try {
                  await downloadPdfFromApi(
                    `/api/downloads/${encodeURIComponent(unlockedData.download.token)}`,
                    'Not_Alone_-_Adebayo_Akinrinola.pdf'
                  );
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Unable to download PDF.');
                } finally {
                  setDownloading(false);
                }
              }}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-md bg-[#E85D04] px-6 py-3 text-sm font-semibold tracking-wide text-white hover:bg-[#D04E00] disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4" />
              {downloading ? 'DOWNLOADING PDF...' : 'DOWNLOAD YOUR BOOK'}
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
