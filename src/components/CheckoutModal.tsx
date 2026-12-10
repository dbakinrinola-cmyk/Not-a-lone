import React, { useState } from 'react';
import { Lock, ArrowRight, X, AlertCircle } from 'lucide-react';
import bookCoverImg from '../assets/images/book-cover.png';
import type { BookPublicInfo } from '../types';

interface CheckoutModalProps {
  book: BookPublicInfo;
  isOpen: boolean;
  onClose: () => void;
}

export const CheckoutModal: React.FC<CheckoutModalProps> = ({ book, isOpen, onClose }) => {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [redirectUrl, setRedirectUrl] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Please enter a valid email address to receive your download link.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/payments/initialize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: trimmed }),
      });

      const data = (await response.json()) as {
        authorizationUrl?: string;
        reference?: string;
        error?: string;
      };

      if (!response.ok || !data.authorizationUrl) {
        setError(data.error || 'Unable to start Paystack checkout. Please try again.');
        setSubmitting(false);
        return;
      }

      setRedirectUrl(data.authorizationUrl);
      window.location.assign(data.authorizationUrl);
    } catch {
      setError('Network error while connecting to checkout. Please try again.');
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
    >
      <div className="relative w-full max-w-lg rounded-xl border border-[#E7E5E0] bg-white p-6 sm:p-8 shadow-xl">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close checkout"
          className="absolute right-4 top-4 inline-flex h-10 w-10 items-center justify-center rounded-md text-[#737373] hover:bg-[#F3F1EC] hover:text-[#171717] transition-colors cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>

        <p className="text-xs font-medium tracking-wider uppercase text-[#E85D04]">
          One-Time Digital Purchase
        </p>
        <h2
          id="checkout-modal-title"
          className="mt-1 font-display text-3xl font-semibold text-[#171717]"
        >
          Complete your order
        </h2>

        <div className="mt-5 flex items-center gap-4 rounded-lg border border-[#E7E5E0] bg-[#FAFAF8] p-4">
          <img
            src={bookCoverImg}
            alt={`${book.title} cover`}
            referrerPolicy="no-referrer"
            className="h-20 w-14 shrink-0 rounded border border-[#E7E5E0] object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="font-display text-xl font-semibold text-[#171717] truncate">
              {book.title}
            </p>
            <p className="text-xs text-[#525252] truncate">{book.author}</p>
            <p className="mt-1 text-xs text-[#737373]">
              {book.pageCount}-Page PDF · Instant Secure Download
            </p>
          </div>
          <div className="text-right shrink-0">
            <p className="text-lg font-bold text-[#171717] tabular-nums">
              ₦{book.priceNgn.toLocaleString('en-NG')}
            </p>
            <p className="text-[11px] text-[#737373]">NGN · Once</p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="checkout-email"
              className="block text-sm font-medium text-[#171717]"
            >
              Email address for delivery &amp; receipt
            </label>
            <p className="mt-0.5 text-xs text-[#737373]">
              Your confirmation receipt and secure PDF download link will be sent to this address.
            </p>
            <input
              id="checkout-email"
              type="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="mt-2 block w-full rounded-md border border-[#D4D2CC] bg-white px-3.5 py-2.5 text-sm text-[#171717] placeholder:text-[#A3A3A3] focus:border-[#E85D04] focus:outline-2 focus:outline-[#E85D04]/25"
            />
          </div>

          {error && (
            <div className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {redirectUrl ? (
            <div className="rounded-md border border-[#E7E5E0] bg-[#FAFAF8] p-4 text-center">
              <p className="text-sm font-medium text-[#171717]">
                Redirecting to Paystack checkout...
              </p>
              <a
                href={redirectUrl}
                target="_top"
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#E85D04] underline underline-offset-4"
              >
                Continue to Paystack if not redirected
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>
          ) : (
            <button
              type="submit"
              disabled={submitting}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-md bg-[#E85D04] px-5 py-3 text-sm font-semibold text-white hover:bg-[#D04E00] disabled:opacity-60 transition-colors cursor-pointer tabular-nums"
            >
              <Lock className="h-4 w-4" />
              {submitting
                ? 'Initializing Paystack...'
                : `Proceed to Paystack – ₦${book.priceNgn.toLocaleString('en-NG')}`}
            </button>
          )}

          <p className="text-center text-xs text-[#737373]">
            Secured by Paystack · One-time payment · No recurring charges
          </p>
        </form>
      </div>
    </div>
  );
};
