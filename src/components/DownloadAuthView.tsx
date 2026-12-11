import React, { useEffect, useState } from 'react';
import { Download, AlertCircle, Clock, ArrowLeft } from 'lucide-react';
import bookCoverImg from '../assets/images/book-cover.png';
import { downloadPdfFromApi } from '../utils/downloadPdf';
import type { DownloadTokenInfo } from '../types';

interface DownloadAuthViewProps {
  token: string;
  onRecover: () => void;
  onReturnHome: () => void;
}

export const DownloadAuthView: React.FC<DownloadAuthViewProps> = ({
  token,
  onRecover,
  onReturnHome,
}) => {
  const [loading, setLoading] = useState(true);
  const [info, setInfo] = useState<DownloadTokenInfo | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [dlError, setDlError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/downloads/${encodeURIComponent(token)}/info`)
      .then((res) => res.json())
      .then((data: DownloadTokenInfo) => {
        if (active) {
          setInfo(data);
          setLoading(false);
        }
      })
      .catch(() => {
        if (active) {
          setInfo({ valid: false, reason: 'invalid' });
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  const handleDownload = async () => {
    setDownloading(true);
    setDlError(null);
    try {
      await downloadPdfFromApi(
        `/api/downloads/${encodeURIComponent(token)}`,
        'Not_Alone_-_Adebayo_Akinrinola.pdf'
      );
    } catch (err) {
      setDlError(err instanceof Error ? err.message : 'Unable to download PDF.');
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <section className="mx-auto max-w-xl px-6 py-20 text-center">
        <div className="rounded-xl border border-[#E7E5E0] bg-white p-10">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#E7E5E0] border-t-[#E85D04]" />
          <p className="mt-4 text-sm text-[#525252]">Checking download authorization...</p>
        </div>
      </section>
    );
  }

  if (!info?.valid || !info.book) {
    const reasonMessage =
      info?.reason === 'expired'
        ? 'This secure download link has expired for your protection.'
        : info?.reason === 'revoked'
        ? 'This download link has been revoked.'
        : 'This download link is invalid or unauthorized.';

    return (
      <section className="mx-auto max-w-xl px-6 py-20">
        <div className="rounded-xl border border-[#E7E5E0] bg-white p-8">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-6 w-6 shrink-0 text-[#E85D04] mt-0.5" />
            <div>
              <h1 className="font-display text-3xl font-semibold text-[#171717]">
                Download link unavailable
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-[#525252]">{reasonMessage}</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={onRecover}
                  className="inline-flex min-h-[42px] items-center rounded-md bg-[#E85D04] px-5 py-2 text-sm font-semibold text-white hover:bg-[#D04E00] cursor-pointer"
                >
                  Recover Your Purchase
                </button>
                <button
                  type="button"
                  onClick={onReturnHome}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-md border border-[#D4D2CC] px-4 py-2 text-sm font-medium text-[#171717] hover:bg-[#F3F1EC] cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4" />
                  Storefront
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const sizeMb = (info.book.fileSizeBytes / (1024 * 1024)).toFixed(2);
  const expiresLabel = info.expiresAt
    ? new Date(info.expiresAt).toLocaleString(undefined, {
        dateStyle: 'medium',
        timeStyle: 'short',
      })
    : '';

  return (
    <section className="mx-auto max-w-2xl px-6 py-16">
      <div className="rounded-xl border border-[#E7E5E0] bg-white p-6 sm:p-10">
        <p className="text-xs font-semibold tracking-wider uppercase text-[#E85D04]">
          Authorized Digital Download
        </p>
        <h1 className="mt-2 font-display text-4xl font-semibold text-[#171717]">
          {info.book.title}
        </h1>
        <p className="mt-1 text-sm text-[#525252]">
          {info.book.subtitle} · By {info.book.author}
        </p>

        <div className="mt-6 flex items-center gap-5 border-y border-[#E7E5E0] py-6">
          <img
            src={bookCoverImg}
            alt={info.book.title}
            referrerPolicy="no-referrer"
            className="h-32 w-24 shrink-0 rounded border border-[#E7E5E0] object-cover"
          />
          <div className="space-y-1.5 text-sm text-[#525252]">
            <p>
              <span className="text-[#737373]">Format:</span> PDF ({info.book.pageCount} pages,{' '}
              <span className="tabular-nums">{sizeMb} MB</span>)
            </p>
            <p>
              <span className="text-[#737373]">ISBN:</span>{' '}
              <span className="font-mono text-xs text-[#171717]">{info.book.isbn}</span>
            </p>
            {info.reference && (
              <p>
                <span className="text-[#737373]">Reference:</span>{' '}
                <span className="font-mono text-xs text-[#171717]">{info.reference}</span>
              </p>
            )}
          </div>
        </div>

        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#D4D2CC] px-4 py-2 text-sm font-medium text-[#171717] hover:bg-[#F3F1EC] cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Storefront
          </button>
        </div>

        {dlError && (
          <p className="mt-4 text-xs text-red-700">{dlError}</p>
        )}

        {expiresLabel && (
          <p className="mt-5 flex items-center gap-2 text-xs text-[#737373]">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            Link valid until {expiresLabel}. File downloads directly as a PDF attachment for offline reading.
          </p>
        )}
      </div>
    </section>
  );
};
