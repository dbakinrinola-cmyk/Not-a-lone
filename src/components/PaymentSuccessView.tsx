import React, { useEffect, useState } from 'react';
import { CheckCircle2, Download, AlertCircle, ArrowLeft, Clock, Mail } from 'lucide-react';
import bookCoverImg from '../assets/images/book-cover.png';
import { downloadPdfFromApi } from '../utils/downloadPdf';
import type { VerifiedPurchaseResult } from '../types';

interface PaymentSuccessViewProps {
  reference: string;
  onReturnHome: () => void;
  onRecover: () => void;
}

export const PaymentSuccessView: React.FC<PaymentSuccessViewProps> = ({
  reference,
  onReturnHome,
  onRecover,
}) => {
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState<VerifiedPurchaseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    const verify = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(
          `/api/payments/verify?reference=${encodeURIComponent(reference)}`
        );
        const data = (await res.json()) as VerifiedPurchaseResult & { error?: string };
        if (!active) return;

        if (!res.ok || !data.verified) {
          setError(data.error || 'Payment verification was unsuccessful.');
          setLoading(false);
          return;
        }
        setResult(data);
        setLoading(false);
      } catch {
        if (!active) return;
        setError('Unable to reach server to verify your payment. Please refresh to retry.');
        setLoading(false);
      }
    };
    verify();
    return () => {
      active = false;
    };
  }, [reference]);

  if (loading) {
    return (
      <section className="mx-auto max-w-2xl px-6 py-20 text-center">
        <div className="rounded-xl border border-[#E7E5E0] bg-white p-10">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#E7E5E0] border-t-[#E85D04]" />
          <h1 className="mt-5 font-display text-3xl font-semibold text-[#171717]">
            Verifying your payment
          </h1>
          <p className="mt-2 text-sm text-[#525252]">
            Confirming transaction <span className="font-mono">{reference}</span> with Paystack...
          </p>
        </div>
      </section>
    );
  }

  if (error || !result) {
    return (
      <section className="mx-auto max-w-xl px-6 py-20">
        <div className="rounded-xl border border-red-200 bg-white p-8">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-6 w-6 shrink-0 text-red-600 mt-0.5" />
            <div>
              <h1 className="font-display text-3xl font-semibold text-[#171717]">
                Payment not confirmed
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#525252]">
                {error || 'Your Paystack transaction could not be confirmed.'}
              </p>
              <p className="mt-2 font-mono text-xs text-[#737373]">
                Reference: {reference}
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={onReturnHome}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-md bg-[#171717] px-4 py-2 text-sm font-medium text-white hover:bg-[#333333] cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Return to Store
                </button>
                <button
                  type="button"
                  onClick={onRecover}
                  className="inline-flex min-h-[42px] items-center rounded-md border border-[#D4D2CC] px-4 py-2 text-sm font-medium text-[#171717] hover:bg-[#F3F1EC] cursor-pointer"
                >
                  Recover Existing Purchase
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const downloadHref = `/api/downloads/${encodeURIComponent(result.download.token)}`;
  const expiresLabel = new Date(result.download.expiresAt).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadPdfFromApi(downloadHref, 'Not_Alone_-_Adebayo_Akinrinola.pdf');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download PDF.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <section className="mx-auto max-w-3xl px-6 py-14 sm:py-20">
      <div className="rounded-xl border border-[#E7E5E0] bg-white p-6 sm:p-10">
        <div className="flex items-center gap-2.5 text-emerald-700">
          <CheckCircle2 className="h-5 w-5" />
          <span className="text-xs font-semibold tracking-wider uppercase">
            Payment Verified · Order Confirmed
          </span>
        </div>

        <h1 className="mt-3 font-display text-4xl font-semibold text-[#171717]">
          Your copy of {result.book.title} is ready
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#525252]">
          Thank you for purchasing <strong className="text-[#171717]">{result.book.title}</strong> by{' '}
          {result.book.author}. Use the secure download button below to save the complete{' '}
          {result.book.pageCount}-page PDF file to your device.
        </p>

        <div className="mt-8 grid gap-6 border-y border-[#E7E5E0] py-6 sm:grid-cols-[112px_1fr] sm:items-center">
          <img
            src={bookCoverImg}
            alt={result.book.title}
            referrerPolicy="no-referrer"
            className="h-40 w-28 rounded border border-[#E7E5E0] object-cover"
          />
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-[#737373]">Book Title</dt>
              <dd className="mt-0.5 font-semibold text-[#171717]">{result.book.title}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#737373]">Author</dt>
              <dd className="mt-0.5 font-semibold text-[#171717]">{result.book.author}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#737373]">Amount Paid</dt>
              <dd className="mt-0.5 font-semibold text-[#171717] tabular-nums">
                ₦{result.payment.amountNgn.toLocaleString('en-NG')} {result.payment.currency}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#737373]">Transaction Reference</dt>
              <dd className="mt-0.5 font-mono text-xs text-[#171717] break-all">
                {result.payment.reference}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#737373]">Delivered To</dt>
              <dd className="mt-0.5 text-[#171717] break-all">{result.payment.email}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#737373]">ISBN</dt>
              <dd className="mt-0.5 font-mono text-xs text-[#171717]">{result.book.isbn}</dd>
            </div>
          </dl>
        </div>

        <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownload}
            className="inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-md bg-[#E85D04] px-7 py-3 text-sm font-semibold tracking-wide text-white hover:bg-[#D04E00] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Download className="h-4 w-4" />
            {downloading ? 'DOWNLOADING PDF...' : 'DOWNLOAD YOUR BOOK'}
          </button>

          <button
            type="button"
            onClick={onReturnHome}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#D4D2CC] px-4 py-2 text-sm font-medium text-[#171717] hover:bg-[#F3F1EC] transition-colors cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Storefront
          </button>
        </div>

        <div className="mt-6 space-y-2 rounded-lg bg-[#FAFAF8] border border-[#E7E5E0] p-4 text-xs text-[#525252]">
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 text-[#737373] shrink-0" />
            <span>
              Security link expires in <strong>{result.download.ttlHours} hours</strong> ({expiresLabel}).
              If it expires later, you can recover your download anytime via email verification.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Mail className="h-3.5 w-3.5 text-[#737373] shrink-0" />
            <span>
              {result.emailStatus === 'sent' || result.emailStatus === 'already_sent'
                ? `A confirmation email with your receipt and download instructions has been sent to ${result.payment.email}.`
                : `Your receipt for ${result.payment.email} is active above. Save your PDF file directly to your device.`}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
